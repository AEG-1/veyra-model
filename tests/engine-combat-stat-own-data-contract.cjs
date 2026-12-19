'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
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

function resolve(attacker, defender) {
  return api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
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


// Isolate the first attack so the rider intrinsic baseline is initialized only
// after the realm is deliberately poisoned. The Engine module itself is loaded
// first, retaining its captured Number.isFinite; the later guard sees the
// settled poisoned realm, allowing this test to isolate the captured numeric
// validator from the separate in-process integrity-mutation regression.
{
  const childScript = [
    "const assert = require('node:assert/strict');",
    "const api = require('./dist/veyra-headless-runtime-r508.cjs');",
    "const resolveAttack = api.engine.resolveAttack;",
    "const RandomStream = api.triggers.RandomStream;",
    "const makeCombatant = api.effects.makeCombatant;",
    "const attacker = makeCombatant({ id: 'child-poisoned-finite-attacker', side: 'ally', class: 'Warrior', hp: 100, maxHP: 100, shield: 0, attackCore: Infinity, attackEquipment: 0, petAttackContribution: 0, defenseCore: 10, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0, tokens: 40, tokensMax: 40, resource: 0, resourceMax: 100, critChance: 0, critMultiplier: 1 });",
    "const defender = makeCombatant({ id: 'child-poisoned-finite-defender', side: 'enemy', class: 'Warrior', hp: 100, maxHP: 100, shield: 0, attackCore: 100, attackEquipment: 0, petAttackContribution: 0, defenseCore: 10, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0, tokens: 40, tokensMax: 40, resource: 0, resourceMax: 100, critChance: 0, critMultiplier: 1 });",
    "const before = structuredClone([attacker, defender]);",
    "const finiteDescriptor = Object.getOwnPropertyDescriptor(Number, 'isFinite');",
    "Object.defineProperty(Number, 'isFinite', { ...finiteDescriptor, value: () => true });",
    "let failure = null;",
    "try { resolveAttack({ attacker, defender, skill: { name: 'Slash' }, rng: new RandomStream(90172), eventKey: 'child-prepoisoned-number-finite', procConfig: [], combatants: [attacker, defender] }); } catch (error) { failure = error; }",
    "finally { Object.defineProperty(Number, 'isFinite', finiteDescriptor); }",
    "assert.ok(failure, 'the captured Number.isFinite must reject an infinite damage stat');",
    "assert.equal(failure.code, 'STRATEGY_COMBAT_STAT_INPUT_INVALID');",
    "assert.equal(failure.role, 'attacker');",
    "assert.equal(failure.field, 'attackCore');",
    "assert.equal(failure.reason, 'invalid_value');",
    "assert.deepEqual([attacker, defender], before, 'invalid damage-stat input must not mutate either participant');"
  ].join("\\n");
  const child = spawnSync(process.execPath, ['-e', childScript], {
    cwd: process.cwd(), encoding: 'utf8'
  });
  assert.equal(child.status, 0,
    'fresh-process captured Number.isFinite contract failed: ' + (child.stderr || child.stdout || child.error?.message || 'unknown child failure'));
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

// The same-realm Number.isFinite method is mutable. The attack snapshot
// integrity guard rejects this changed intrinsic before formula/stat work;
// it must not continue with an untrusted realm or mutate either combatant.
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
    assert.ok(failure, 'an altered same-realm intrinsic must reject the attack snapshot');
    assert.equal(failure.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
    assert.equal(failure.field, 'combatant');
    assert.equal(failure.reason, 'intrinsic_mutation');
    assert.equal(Object.hasOwn(failure, 'code'), true);
    assert.equal(Object.hasOwn(failure, 'field'), true);
    assert.deepEqual(unchangedState(attacker, defender), before,
      'intrinsic mutation must be detected before combatant mutation');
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
  const attacker = plainNoAegisFighter('combat-stat-inherited-attacker', 'ally');
  const defender = plainNoAegisFighter('combat-stat-inherited-defender', 'enemy');
  const originalPrototype = Object.getPrototypeOf(attacker);
  const inheritedPrototype = Object.create(originalPrototype);
  let inheritedGetterCalls = 0;
  Object.defineProperty(inheritedPrototype, 'attackCore', useAccessor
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
  delete attacker.attackCore;
  Object.setPrototypeOf(attacker, inheritedPrototype);
  const before = unchangedState(attacker, defender);
  let failure;
  try {
    resolve(attacker, defender);
  } catch (error) {
    failure = error;
  } finally {
    Object.setPrototypeOf(attacker, originalPrototype);
  }
  assert.ok(failure, 'inherited attackCore must not be used as observed combatant state');
  assert.equal(failure.code, 'STRATEGY_COMBAT_STAT_INPUT_INVALID');
  assert.equal(failure.role, 'attacker');
  assert.equal(failure.field, 'attackCore');
  assert.equal(failure.reason, 'inherited_value');
  assert.equal(inheritedGetterCalls, 0, 'inherited stat getter must never execute');
  assert.deepEqual(unchangedState(attacker, defender), before,
    'inherited stat rejection must precede participant mutation');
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

console.log('Combat stat own-data contract passed: malformed numeric channels reject before coercion or participant mutation; missing/null defaults remain compatible.');
