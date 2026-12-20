'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function fighter(id, side) {
  return api.effects.makeCombatant({
    id,
    side,
    class: 'Warrior',
    hp: 100,
    maxHP: 100,
    shield: 12,
    tokens: 40,
    tokensMax: 40,
    resource: 0,
    resourceMax: 100,
    attackCore: 100,
    attackEquipment: 20,
    petAttackContribution: 0,
    defenseCore: 50,
    defenseEquipment: 10,
    petDefenseContribution: 0,
    petDefenseRaw: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    stunTurns: 0,
    chaosMarks: 0
  });
}

function resolve(attacker, defender, skillName = 'Slash') {
  return api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: skillName },
    rng: new api.triggers.RandomStream(90172),
    eventKey: 'combat-stat-own-data-contract',
    procConfig: [],
    combatants: [attacker, defender]
  });
}

// Inherited-state probes must not touch the Engine-branded Aegis participant
// boundary. These ordinary plain combatants retain normal combat fields but
// carry no Aegis ledger or private ownership brand.
function plainNoAegisFighter(id, side) {
  const unit = { ...fighter(id, side) };
  for (const key of Object.keys(unit)) {
    if (key.startsWith('aegis')) delete unit[key];
  }
  return unit;
}

function unchangedState(attacker, defender) {
  return {
    attacker: {
      hp: attacker.hp,
      shield: attacker.shield,
      resource: attacker.resource,
      tokens: attacker.tokens
    },
    defender: {
      hp: defender.hp,
      shield: defender.shield,
      resource: defender.resource,
      tokens: defender.tokens
    }
  };
}

function expectInvalidStat({ role, field, value, reason = 'invalid_value', accessor = false }) {
  const attacker = fighter('combat-stat-attacker', 'ally');
  const defender = fighter('combat-stat-defender', 'enemy');
  const unit = role === 'attacker' ? attacker : defender;
  let getterCalls = 0;
  if (accessor) {
    Object.defineProperty(unit, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        return 100;
      }
    });
  } else {
    unit[field] = value;
  }
  const before = unchangedState(attacker, defender);
  let failure;
  try {
    resolve(attacker, defender);
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, role + '.' + field + ' must be rejected before arithmetic');
  assert.equal(failure.code, 'STRATEGY_COMBAT_STAT_INPUT_INVALID');
  assert.equal(failure.role, role);
  assert.equal(failure.field, field);
  assert.equal(failure.reason, reason);
  assert.equal(getterCalls, 0, role + '.' + field + ' accessor must never execute');
  assert.deepEqual(unchangedState(attacker, defender), before,
    role + '.' + field + ' rejection must precede participant mutation');
  if (!accessor) assert.strictEqual(unit[field], value,
    role + '.' + field + ' source value must remain untouched');
}

for (const testCase of [
  { role: 'attacker', field: 'attackCore', value: '100' },
  { role: 'attacker', field: 'attackEquipment', value: Number.POSITIVE_INFINITY },
  { role: 'attacker', field: 'petAttackContribution', value: false },
  { role: 'attacker', field: 'defenseCore', value: new Number(50) }, // eslint-disable-line no-new-wrappers
  { role: 'defender', field: 'defenseCore', value: '50' },
  { role: 'defender', field: 'defenseEquipment', value: Number.NaN },
  { role: 'defender', field: 'petDefenseContribution', value: '' },
  { role: 'defender', field: 'petDefenseRaw', value: Number.NEGATIVE_INFINITY }
]) {
  expectInvalidStat(testCase);
}

{
  let coercionCalls = 0;
  const coercible = {
    valueOf() {
      coercionCalls += 1;
      return 100;
    },
    toString() {
      coercionCalls += 1;
      return '100';
    }
  };
  expectInvalidStat({
    role: 'attacker',
    field: 'attackCore',
    value: coercible
  });
  assert.equal(coercionCalls, 0,
    'combat stat validation must reject coercion-capable objects without invoking them');
}

expectInvalidStat({
  role: 'attacker',
  field: 'attackCore',
  value: undefined,
  reason: 'own_accessor',
  accessor: true
});

// The same-realm Number.isFinite method is mutable. The Engine must use its
// captured intrinsic when validating the raw damage-stat snapshot.
{
  const originalIsFinite = Object.getOwnPropertyDescriptor(Number, 'isFinite');
  let failure;
  try {
    Object.defineProperty(Number, 'isFinite', {
      ...originalIsFinite,
      value: () => true
    });
    const attacker = fighter('combat-stat-poisoned-finite-attacker', 'ally');
    const defender = fighter('combat-stat-poisoned-finite-defender', 'enemy');
    attacker.attackCore = Number.POSITIVE_INFINITY;
    const before = unchangedState(attacker, defender);
    try {
      resolve(attacker, defender);
    } catch (error) {
      failure = error;
    }
    assert.ok(failure, 'poisoned Number.isFinite must not admit an infinite attackCore');
    assert.equal(failure.code, 'STRATEGY_COMBAT_STAT_INPUT_INVALID');
    assert.equal(failure.role, 'attacker');
    assert.equal(failure.field, 'attackCore');
    assert.equal(failure.reason, 'invalid_value');
    assert.deepEqual(unchangedState(attacker, defender), before);
  } finally {
    Object.defineProperty(Number, 'isFinite', originalIsFinite);
  }
}

{
  let coercionCalls = 0;
  const coercibleTargetDefense = {
    valueOf() {
      coercionCalls += 1;
      return 50;
    }
  };
  expectInvalidStat({
    role: 'defender',
    field: 'petDefenseRaw',
    value: coercibleTargetDefense
  });
  assert.equal(coercionCalls, 0,
    'target raw pet-defense objects must be rejected without invoking valueOf');
}

function expectInheritedStatRejected(useAccessor) {
  const originalPrototypeDescriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'attackCore');
  assert.equal(originalPrototypeDescriptor, undefined,
    'the test requires an unmodified Object.prototype.attackCore slot');
  let inheritedGetterCalls = 0;
  try {
    Object.defineProperty(Object.prototype, 'attackCore', useAccessor
      ? {
        get() {
          inheritedGetterCalls += 1;
          return 100;
        },
        enumerable: false,
        configurable: true
      }
      : {
        value: 100,
        enumerable: false,
        writable: true,
        configurable: true
      });
    const attacker = plainNoAegisFighter('combat-stat-inherited-attacker', 'ally');
    const defender = plainNoAegisFighter('combat-stat-inherited-defender', 'enemy');
    delete attacker.attackCore;
    const before = unchangedState(attacker, defender);
    let failure;
    try {
      resolve(attacker, defender);
    } catch (error) {
      failure = error;
    }
    assert.ok(failure, 'inherited attackCore must not be used as observed combatant state');
    assert.equal(failure.code, 'STRATEGY_COMBAT_STAT_INPUT_INVALID');
    assert.equal(failure.role, 'attacker');
    assert.equal(failure.field, 'attackCore');
    assert.equal(failure.reason, 'inherited_value');
    assert.equal(inheritedGetterCalls, 0, 'inherited stat getter must never execute');
    assert.deepEqual(unchangedState(attacker, defender), before,
      'inherited stat rejection must precede participant mutation');
  } finally {
    if (originalPrototypeDescriptor) {
      Object.defineProperty(Object.prototype, 'attackCore', originalPrototypeDescriptor);
    } else {
      delete Object.prototype.attackCore;
    }
  }
}

expectInheritedStatRejected(false);
expectInheritedStatRejected(true);

// The final field in the reverse descriptor sweep can mutate a field that
// was already checked earlier in that sweep. A final forward confirmation
// must catch the drift before the captured values are published.
{
  const attacker = plainNoAegisFighter('combat-stat-reverse-sweep-drift-attacker', 'ally');
  const defender = plainNoAegisFighter('combat-stat-reverse-sweep-drift-defender', 'enemy');
  const before = unchangedState(attacker, defender);
  let attackCoreDescriptorReads = 0;
  const attackerProxy = new Proxy(attacker, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'attackCore') {
        attackCoreDescriptorReads += 1;
        if (attackCoreDescriptorReads === 2) {
          // attackCore is the final field in the reverse sweep. Mutate
          // petDefenseContribution after that earlier field was already
          // confirmed by the reverse pass.
          Reflect.defineProperty(target, 'petDefenseContribution', {
            value: 5
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let failure;
  try {
    resolve(attackerProxy, defender);
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, 'reverse-sweep descriptor callback drift must be detected');
  assert.equal(failure.code, 'STRATEGY_COMBAT_STAT_INPUT_INVALID');
  assert.equal(failure.role, 'attacker');
  assert.equal(failure.field, 'petDefenseContribution');
  assert.equal(failure.reason, 'source_changed');
  assert.equal(attackCoreDescriptorReads, 3,
    'the final forward confirmation must re-read attackCore after the reverse sweep');
  assert.equal(attacker.petDefenseContribution, 5,
    'only the hostile descriptor callback may alter its source stat');
  assert.deepEqual(unchangedState(attacker, defender), before,
    'descriptor callback drift must be rejected before participant mutation');
}

{
  const originalPrototypeDescriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'attackCore');
  assert.equal(originalPrototypeDescriptor, undefined);
  const attacker = plainNoAegisFighter('combat-stat-mutated-inherited-attacker', 'ally');
  const defender = plainNoAegisFighter('combat-stat-mutated-inherited-defender', 'enemy');
  delete attacker.attackCore;
  const before = unchangedState(attacker, defender);
  let descriptorCallbacks = 0;
  const attackerProxy = new Proxy(attacker, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'attackEquipment') {
        descriptorCallbacks += 1;
        Object.defineProperty(Object.prototype, 'attackCore', {
          value: 100,
          enumerable: false,
          writable: true,
          configurable: true
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let failure;
  try {
    resolve(attackerProxy, defender);
  } catch (error) {
    failure = error;
  } finally {
    if (originalPrototypeDescriptor) {
      Object.defineProperty(Object.prototype, 'attackCore', originalPrototypeDescriptor);
    } else {
      delete Object.prototype.attackCore;
    }
  }
  assert.ok(failure, 'a later descriptor callback must not add a previously absent inherited damage stat');
  assert.equal(failure.code, 'STRATEGY_COMBAT_STAT_INPUT_INVALID');
  assert.equal(failure.role, 'attacker');
  assert.equal(failure.field, 'attackCore');
  assert.equal(failure.reason, 'inherited_value');
  assert.equal(descriptorCallbacks, 2,
    'the legacy attack probe and the damage-stat own-data snapshot each inspect attackEquipment');
  assert.deepEqual(unchangedState(attacker, defender), before,
    'inherited read-set drift must be rejected before participant mutation');
}

{
  const attacker = fighter('combat-stat-null-default-attacker', 'ally');
  const defender = fighter('combat-stat-null-default-defender', 'enemy');
  delete attacker.attackCore;
  attacker.attackEquipment = null;
  attacker.armorPenBuff = null;
  delete attacker.backStabPenetration;
  defender.defenseCore = null;
  delete defender.defenseEquipment;
  defender.petDefenseRaw = null;
  const result = resolve(attacker, defender);
  assert.ok(result && typeof result === 'object',
    'missing/null channels retain the existing zero-default behavior');
}

// A branded Engine-owned empty Aegis ledger is a true no-op for an
// unrelated applier action. It must not require complete recipient HP/maxHP
// proof when no link can be advanced. A caller-replaced empty array is not
// the private Engine-owned ledger and must still fail closed.
{
  const empty = fighter('aegis-empty-ledger-no-maxhp', 'enemy');
  delete empty.maxHP;
  assert.deepEqual(
    api.effects.advanceApplierAction([empty], 'unrelated-applier'),
    [],
    'an exact Engine-owned empty ledger has no Aegis action to advance'
  );
  assert.equal(Object.hasOwn(empty, 'maxHP'), false,
    'a no-op empty-ledger expiry must not synthesize a maxHP field');

  const accessorVacant = fighter('aegis-empty-ledger-slot-vacant-accessor', 'enemy');
  let slotVacantGetterCalls = 0;
  Object.defineProperty(accessorVacant, 'slotVacant', {
    configurable: true,
    enumerable: true,
    get() {
      slotVacantGetterCalls += 1;
      return false;
    }
  });
  assert.throws(
    () => api.effects.advanceApplierAction([accessorVacant], 'unrelated-applier'),
    error => error?.code === 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED',
    'an accessor-backed optional slotVacant field must not be treated as absent'
  );
  assert.equal(slotVacantGetterCalls, 0,
    'the empty-ledger no-op preflight must never invoke slotVacant accessors');

  const replaced = fighter('aegis-replaced-empty-ledger', 'enemy');
  Object.defineProperty(replaced, 'aegisProtections', {
    value: [], writable: true, enumerable: true, configurable: true
  });
  assert.throws(
    () => api.effects.advanceApplierAction([replaced], 'unrelated-applier'),
    error => error?.code === 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED',
    'an unbranded replacement array must not be mistaken for an empty Engine ledger'
  );
}

// The recursive combatant snapshot must not dispatch through Map/String
// intrinsics that same-realm Proxy reflection can replace mid-walk. Poison at
// the first shared-reference own descriptor, after the fallback has allocated
// its memo and indexed the root. The second reference forces a memo hit while
// the intrinsics are poisoned; restore at the final maxHP descriptor.
{
  const attacker = plainNoAegisFighter('final-wish-map-poison-attacker', 'ally');
  const defender = plainNoAegisFighter('final-wish-map-poison-defender', 'enemy');
  api.effects.addPoison(defender, 2);
  const shared = { nested: [1, 2, 3] };
  Object.defineProperty(defender, 'snapshotMemoSharedA', {
    configurable: true, enumerable: true, writable: true, value: shared
  });
  Object.defineProperty(defender, 'snapshotMemoSharedB', {
    configurable: true, enumerable: true, writable: true, value: shared
  });
  let maxHPGetterCalls = 0;
  Object.defineProperty(defender, 'maxHP', {
    configurable: true,
    enumerable: true,
    get() {
      maxHPGetterCalls += 1;
      return 100;
    }
  });

  const originalMapDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Map');
  const originalStringDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'String');
  const originalMapConstructor = originalMapDescriptor.value;
  const mapMethodDescriptors = {
    has: Object.getOwnPropertyDescriptor(originalMapConstructor.prototype, 'has'),
    get: Object.getOwnPropertyDescriptor(originalMapConstructor.prototype, 'get'),
    set: Object.getOwnPropertyDescriptor(originalMapConstructor.prototype, 'set')
  };
  const poisonCalls = { constructor: 0, has: 0, get: 0, set: 0, string: 0 };
  let poisoned = false;
  let poisonInstalledFromDescriptor = false;
  let restoredDuringSnapshot = false;

  const restoreIntrinsics = () => {
    if (!poisoned) return;
    Object.defineProperty(globalThis, 'Map', originalMapDescriptor);
    Object.defineProperty(globalThis, 'String', originalStringDescriptor);
    Object.defineProperty(originalMapConstructor.prototype, 'has', mapMethodDescriptors.has);
    Object.defineProperty(originalMapConstructor.prototype, 'get', mapMethodDescriptors.get);
    Object.defineProperty(originalMapConstructor.prototype, 'set', mapMethodDescriptors.set);
    poisoned = false;
    restoredDuringSnapshot = true;
  };

  const poisonIntrinsics = () => {
    poisoned = true;
    poisonInstalledFromDescriptor = true;
    Object.defineProperty(globalThis, 'Map', {
      ...originalMapDescriptor,
      value: function PoisonedMapConstructor() {
        poisonCalls.constructor += 1;
        throw new Error('snapshot fallback must use its captured Map constructor');
      }
    });
    for (const method of ['has', 'get', 'set']) {
      Object.defineProperty(originalMapConstructor.prototype, method, {
        ...mapMethodDescriptors[method],
        value() {
          poisonCalls[method] += 1;
          throw new Error('snapshot fallback must use captured Map.' + method);
        }
      });
    }
    Object.defineProperty(globalThis, 'String', {
      ...originalStringDescriptor,
      value() {
        poisonCalls.string += 1;
        throw new Error('snapshot fallback must use its captured String constructor');
      }
    });
  };

  const proxy = new Proxy(defender, {
    ownKeys(target) {
      const keys = Reflect.ownKeys(target);
      const first = ['snapshotMemoSharedA', 'snapshotMemoSharedB'];
      const ordered = first.filter(key => keys.includes(key));
      for (let index = keys.length - 1; index >= 0; index -= 1) {
        if (first.includes(keys[index]) || keys[index] === 'maxHP') keys.splice(index, 1);
      }
      if (Reflect.ownKeys(target).includes('maxHP')) keys.push('maxHP');
      return ordered.concat(keys);
    },
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'snapshotMemoSharedA' && !poisoned) poisonIntrinsics();
      if (key === 'maxHP' && poisoned) restoreIntrinsics();
      return descriptor;
    }
  });

  const before = unchangedState(attacker, defender);
  let failure;
  try {
    resolve(attacker, proxy, 'Final Wish');
  } catch (error) {
    failure = error;
  } finally {
    restoreIntrinsics();
  }

  assert.ok(failure, 'a poisoned Final Wish recipient maxHP must still reject');
  assert.equal(failure.code, 'STRATEGY_COMBAT_STAT_INPUT_INVALID');
  assert.equal(failure.role, 'defender');
  assert.equal(failure.field, 'maxHP');
  assert.equal(failure.reason, 'own_accessor');
  assert.equal(maxHPGetterCalls, 0,
    'the descriptor-only snapshot never invokes the poisoned maxHP accessor');
  assert.equal(poisonInstalledFromDescriptor, true,
    'Map and String are poisoned from a caller-controlled own-data descriptor trap');
  assert.equal(restoredDuringSnapshot, true,
    'all poisoned globals are restored inside the final descriptor callback');
  assert.deepEqual(poisonCalls, { constructor: 0, has: 0, get: 0, set: 0, string: 0 },
    'no fallback graph operation dispatches through page-replaced Map/String intrinsics');
  assert.deepEqual(unchangedState(attacker, defender), before,
    'intrinsic poisoning rejects before any combat participant mutation');
}

// Final Wish's post-hit Poison burst must bind maxHP before any preview or
// live damage. An accessor is rejected at the combat-stat boundary without
// executing its getter or allowing the primary attack to partially commit.
{
  const attacker = fighter('final-wish-maxhp-attacker', 'ally');
  const defender = fighter('final-wish-maxhp-defender', 'enemy');
  api.effects.addPoison(defender, 2);
  let maxHPGetterCalls = 0;
  Object.defineProperty(defender, 'maxHP', {
    configurable: true,
    enumerable: true,
    get() {
      maxHPGetterCalls += 1;
      return 100;
    }
  });
  const before = unchangedState(attacker, defender);
  let failure;
  try {
    resolve(attacker, defender, 'Final Wish');
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, 'Final Wish must reject an accessor-backed recipient maxHP');
  assert.equal(failure.code, 'STRATEGY_COMBAT_STAT_INPUT_INVALID',
    failure.message + '; cause=' + failure.cause?.name + ': ' + failure.cause?.message);
  assert.equal(failure.role, 'defender');
  assert.equal(failure.field, 'maxHP');
  assert.equal(failure.reason, 'own_accessor');
  assert.equal(maxHPGetterCalls, 0,
    'Final Wish must use own-data maxHP without executing the accessor');
  assert.deepEqual(unchangedState(attacker, defender), before,
    'invalid Final Wish maxHP must reject before primary or post-hit participant mutation');
}

// Final Wish remains a conditional Poison burst. A clean target has no
// maxHP dependency for this rider, so an absent own-data maxHP must not block
// the primary attack or manufacture a burst.
{
  const attacker = plainNoAegisFighter('final-wish-clean-target-attacker', 'ally');
  const defender = plainNoAegisFighter('final-wish-clean-target-no-maxhp', 'enemy');
  attacker.attackCore = 100;
  const hpBefore = defender.hp;
  delete defender.maxHP;
  assert.equal(Object.hasOwn(defender, 'maxHP'), false);
  const result = resolve(attacker, defender, 'Final Wish');
  assert.equal(result.skillRiders.postHit, 'final_wish_burst',
    'Final Wish must retain its catalogue-driven post-hit rider on the resolved Engine skill');
  const burst = result.riderEvents.find(event =>
    event && event.triggered === false && event.reason === 'target_not_poisoned');
  assert.ok(burst, 'Final Wish retains its post-hit rider receipt for the clean target');
  assert.equal(burst.triggered, false);
  assert.equal(burst.reason, 'target_not_poisoned');
  assert.ok(defender.hp < hpBefore,
    'the normal primary attack still resolves when no Poison burst is eligible');
  assert.equal(Object.hasOwn(defender, 'maxHP'), false,
    'the no-op Final Wish path does not synthesize or require an own maxHP field');
}

// An evaded Final Wish returns before requiring the poisoned target's
// maxHP, preserving the existing no-burst behavior for absent optional data.
{
  const attacker = plainNoAegisFighter('final-wish-evaded-attacker', 'ally');
  const defender = plainNoAegisFighter('final-wish-evaded-poisoned-no-maxhp', 'enemy');
  api.effects.addPoison(defender, 2);
  defender.class = 'Assassin';
  defender.evadeChance = 1;
  delete defender.maxHP;
  assert.equal(Object.hasOwn(defender, 'maxHP'), false);
  const result = resolve(attacker, defender, 'Final Wish');
  const burst = result.riderEvents.find(event =>
    event && event.triggered === false && event.reason === 'attack_evaded');
  assert.ok(burst, 'Final Wish retains its post-hit rider receipt for an evaded attack');
  assert.equal(burst.triggered, false);
  assert.equal(burst.reason, 'attack_evaded');
  assert.equal(result.damage.target.dealt, 0,
    'an evaded Final Wish must not apply primary damage');
  assert.equal(Object.hasOwn(defender, 'maxHP'), false,
    'evasion must return before requiring an own maxHP field');
}

// A valid own-data maxHP is shared by the preview and committed Final Wish
// burst, preserving the existing 2%-of-recipient-maxHP damage formula.
{
  const attacker = fighter('final-wish-snapshot-attacker', 'ally');
  const defender = fighter('final-wish-snapshot-defender', 'enemy');
  attacker.attackCore = 100;
  defender.hp = 10000;
  defender.maxHP = 10000;
  api.effects.addPoison(defender, 2);
  const result = resolve(attacker, defender, 'Final Wish');
  const burst = result.riderEvents.find(event =>
    event && event.source === 'Final Wish' && event.tag === 'poison_burst');
  assert.ok(burst && burst.triggered, 'poisoned Final Wish must retain its post-hit burst');
  assert.equal(burst.input, 200,
    'the burst amount must remain 2% of the captured own-data maxHP');
  assert.equal(defender.hp, burst.hpAfter,
    'the post-hit burst must be present in the committed recipient HP result');
}

// The same opaque maxHP capability drives the Engine's Final Wish Aegis
// split; the recipient and protector shares are both derived from 2% of the
// captured pre-hit recipient maxHP, not from a later ambient read or caller
// supplied numeric option.
{
  const attacker = fighter('final-wish-aegis-attacker', 'ally');
  const defender = fighter('final-wish-aegis-recipient', 'enemy');
  const protector = fighter('final-wish-aegis-protector', 'enemy');
  attacker.attackCore = 100;
  defender.hp = 10000;
  defender.maxHP = 10000;
  protector.hp = 10000;
  protector.maxHP = 10000;
  api.effects.addPoison(defender, 2);
  api.effects.applyAegisProtectionToRecipients([defender], protector);
  const result = api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Final Wish' },
    rng: new api.triggers.RandomStream(90172),
    eventKey: 'final-wish-maxhp-aegis-capability',
    procConfig: [],
    combatants: [attacker, defender, protector],
    riderOutcomes: {},
    resourceTransition: null
  });
  const burst = result.riderEvents.find(event =>
    event && event.source === 'Final Wish' && event.tag === 'poison_burst');
  assert.ok(burst?.triggered, 'poisoned Final Wish must execute through the Engine Aegis recipient path');
  assert.equal(burst.input, 200,
    'the Aegis split uses 2% of the Effects-issued pre-hit maxHP snapshot');
  assert.equal(burst.aegisPostHitDisposition, 'split_recipient_floor_protector_remainder');
  assert.equal(burst.aegisRedirect.recipientShare, 100);
  assert.equal(burst.aegisRedirect.protectorShare, 100);
  assert.equal(burst.aegisRedirect.recipientResult.dealt, 100);
  assert.equal(burst.aegisRedirect.protectorResult.dealt, 100);
  assert.equal(burst.aegisRedirect.dealtTotal, 200);
  assert.equal(burst.aegisRedirect.wastedDamage, 0);
}

// Direct callers of the exported Effects helper receive the same own-data
// boundary as Engine callers; a recipient maxHP accessor is never executed.
{
  const defender = fighter('final-wish-direct-api-accessor', 'enemy');
  api.effects.addPoison(defender, 2);
  let getterCalls = 0;
  Object.defineProperty(defender, 'maxHP', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('direct Final Wish must not execute maxHP accessors');
    }
  });
  const beforeHp = Object.getOwnPropertyDescriptor(defender, 'hp');
  assert.throws(() => api.effects.finalWishBurst(defender), error =>
    error?.code === 'STRATEGY_FINAL_WISH_STATE_INVALID'
      && error.field === 'maxHP' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.deepEqual(Object.getOwnPropertyDescriptor(defender, 'hp'), beforeHp);
  assert.equal(defender.poisonTurns, 2);
}

// A direct own-data Effects call keeps the 2%-maxHP formula and ignores shield.
{
  const defender = fighter('final-wish-direct-api-own-data', 'enemy');
  defender.hp = 10000;
  defender.maxHP = 10000;
  defender.shield = 10;
  api.effects.addPoison(defender, 2);
  // A caller-supplied numeric property is ignored; the public Effects API
  // always takes its own descriptor-bound maxHP snapshot.
  const event = api.effects.finalWishBurst(defender, { maxHPValue: 1 });
  assert.equal(event.input, 200);
  assert.equal(event.dealt, 200);
  assert.equal(defender.hp, 9800);
  assert.equal(defender.shield, 10);
}

// Effects-issued Final Wish capabilities are opaque, bound to the exact target,
// single-use, and reconciled against the original own-data descriptor.
{
  const defender = fighter('final-wish-capability-target', 'enemy');
  defender.maxHP = 1000;
  const capability = api.effects.captureFinalWishMaxHPSnapshot(defender);
  assert.equal(typeof capability, 'object');
  assert.equal(Object.getPrototypeOf(capability), null);
  assert.equal(Object.isFrozen(capability), true);
  assert.throws(() => api.effects.consumeFinalWishMaxHPSnapshot(
    fighter('final-wish-wrong-capability-target', 'enemy'), capability
  ), error => error?.code === 'STRATEGY_FINAL_WISH_STATE_INVALID'
    && error.reason === 'snapshot_capability_invalid',
  'a capability cannot be replayed against a different recipient');
  assert.equal(api.effects.consumeFinalWishMaxHPSnapshot(defender, capability), 1000);
  assert.throws(() => api.effects.consumeFinalWishMaxHPSnapshot(defender, capability),
    error => error?.code === 'STRATEGY_FINAL_WISH_STATE_INVALID'
      && error.reason === 'snapshot_capability_invalid',
    'the capability is consumed exactly once');
  assert.throws(() => api.effects.consumeFinalWishMaxHPSnapshot(defender, {}),
    error => error?.code === 'STRATEGY_FINAL_WISH_STATE_INVALID'
      && error.reason === 'snapshot_capability_invalid',
    'a caller cannot forge a plain-object snapshot capability');
}

// If maxHP changes after Effects issues the capability, consumption rejects
// before an Engine transaction can begin with a stale post-hit amount.
{
  const defender = fighter('final-wish-capability-drift-target', 'enemy');
  defender.maxHP = 1000;
  const capability = api.effects.captureFinalWishMaxHPSnapshot(defender);
  Object.defineProperty(defender, 'maxHP', {
    value: 2000, enumerable: true, writable: true, configurable: true
  });
  assert.throws(() => api.effects.consumeFinalWishMaxHPSnapshot(defender, capability),
    error => error?.code === 'STRATEGY_FINAL_WISH_STATE_INVALID'
      && error.reason === 'source_changed',
    'descriptor drift invalidates the stale capability');
  assert.equal(defender.maxHP, 2000,
    'the caller published maxHP change remains untouched by the failed capability consume');
  assert.throws(() => api.effects.consumeFinalWishMaxHPSnapshot(defender, capability),
    error => error?.code === 'STRATEGY_FINAL_WISH_STATE_INVALID'
      && error.reason === 'snapshot_capability_invalid',
    'a drifted capability is discarded and cannot be retried');
}

console.log('Combat stat own-data contract passed: malformed numeric channels reject before coercion or participant mutation; missing/null defaults remain compatible.');
