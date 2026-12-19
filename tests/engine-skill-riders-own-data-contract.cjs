'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const { inspectShieldLedger } = require('../src/core/shield_ledger.js');

function fighter({ id, side, className = 'Paladin', hp = 100000, resource = 25,
  advancedResourceName = side === 'ally' ? 'Focus' : 'Oath' }) {
  return api.effects.makeCombatant({
    id, side, class: className,
    maxHP: 100000, hp, shield: 0,
    attackCore: 1600, attackEquipment: 320,
    defenseCore: 500, defenseEquipment: 100,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, resource, resourceMax: 100,
    advancedResourceName,
    tokens: 100, tokensMax: 100, chaosMarks: 0
  });
}

function makeExchange(skillName, riders, skillRecord = { name: skillName, riders }) {
  const attacker = fighter({ id: 'skill-rider-attacker', side: 'ally', className: 'Assassin' });
  const defender = fighter({ id: 'skill-rider-defender', side: 'enemy' });
  const before = structuredClone([attacker, defender]);
  return {
    attacker,
    defender,
    before,
    run() {
      return api.engine.resolveAttack({
        attacker,
        defender,
        skill: skillRecord,
        eventKey: 'skill-riders-own-data-contract',
        rng: new api.triggers.RandomStream(55801),
        combatants: [attacker, defender],
        procConfig: [],
        riderOutcomes: {},
        resourceTransition: null
      });
    },
    assertUnchanged(message) {
      assert.deepEqual([attacker, defender], before, message);
    }
  };
}

function expectInvalid(exchange, field, message = 'caller-supplied skill rider input must fail before mutation') {
  assert.throws(
    () => exchange.run(),
    error => error.code === 'STRATEGY_SKILL_RIDERS_INVALID'
      && error.field === field
      && error.message === 'Skill rider ' + field + ' must be an own data value of its catalog type'
  );
  exchange.assertUnchanged(message);
}

// getSkill() computes these three convenience flags before returning its
// skill record. They must be included in the same pre-getSkill snapshot.
for (const field of ['noBarBonus', 'pierce', 'fullBarMultiplier']) {
  let getterCalls = 0;
  const riders = {};
  Object.defineProperty(riders, field, {
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('caller-controlled early rider getter');
    }
  });
  const exchange = makeExchange('Slash', riders);
  expectInvalid(exchange, field);
  assert.equal(getterCalls, 0, field + ' must not be read by getSkill before snapshot');
}

// The riders container itself is also required to be an own data property.
// Otherwise getSkill's object spread would invoke this accessor before the
// nested snapshot could validate it.
{
  let getterCalls = 0;
  const skillRecord = { name: 'Death Mark' };
  Object.defineProperty(skillRecord, 'riders', {
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('caller-controlled skill.riders getter');
    }
  });
  const exchange = makeExchange('Death Mark', undefined, skillRecord);
  expectInvalid(exchange, 'riders');
  assert.equal(getterCalls, 0, 'skill.riders accessors must not be invoked');
}

// A revoked Proxy can throw from Array.isArray itself. Normalize that
// reflection failure into the same fixed rider-container refusal.
{
  const revocable = Proxy.revocable({}, {});
  revocable.revoke();
  const exchange = makeExchange('Slash', revocable.proxy);
  assert.throws(
    () => exchange.run(),
    error => error.code === 'STRATEGY_SKILL_RIDERS_INVALID'
      && error.field === 'riders'
  );
  exchange.assertUnchanged();
}

// The final post-hit path used to reread this field from the original caller
// object after the primary hit. Descriptor validation must not invoke its getter.
{
  let getterCalls = 0;
  const riders = {};
  Object.defineProperty(riders, 'applyNextCasterActionMark', {
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('caller-controlled late rider getter');
    }
  });
  const exchange = makeExchange('Death Mark', riders);
  expectInvalid(exchange, 'applyNextCasterActionMark');
  assert.equal(getterCalls, 0, 'own rider accessors must never be invoked');
}

// An inherited supported field is not a source observation. The prototype
// getter must not run while the Engine checks for inherited values.
{
  let getterCalls = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'poisonAllEnemiesTurns', {
    get() {
      getterCalls += 1;
      throw new Error('caller-controlled inherited rider getter');
    }
  });
  const exchange = makeExchange('Poison Bloom', Object.create(prototype));
  expectInvalid(exchange, 'poisonAllEnemiesTurns');
  assert.equal(getterCalls, 0, 'inherited rider accessors must never be invoked');
}

// Object-valued payloads are rejected as data, without coercing caller hooks.
{
  let coercions = 0;
  const rate = {
    [Symbol.toPrimitive]() {
      coercions += 1;
      throw new Error('caller-controlled rider coercion');
    },
    toString() {
      coercions += 1;
      throw new Error('caller-controlled rider stringification');
    }
  };
  const exchange = makeExchange('Black Sky Volley', { rainRate: rate });
  expectInvalid(exchange, 'rainRate');
  assert.equal(coercions, 0, 'object rider values must be rejected without coercion');
}

// The Proxy descriptor reflection trap may execute, but its exception is
// normalized to the fixed field contract before participant mutation.
{
  const trappedFields = [];
  const proxy = new Proxy({}, {
    getOwnPropertyDescriptor(_target, key) {
      trappedFields.push(key);
      if (key === 'bonusWhenBuffRemoved') throw new Error('caller-controlled proxy descriptor trap');
      return undefined;
    }
  });
  const exchange = makeExchange('Slash', proxy);
  expectInvalid(exchange, 'bonusWhenBuffRemoved');
  assert.deepEqual(
    trappedFields,
    ['noBarBonus', 'pierce', 'fullBarMultiplier', 'bonusWhenBuffRemoved'],
    'early getSkill snapshot validates its derived flags before the requested late rider'
  );
}

// The has-reflection path is separately guarded when an own descriptor is
// absent and a Proxy reports inherited-property presence.
{
  let descriptorCalls = 0;
  let hasCalls = 0;
  const proxy = new Proxy({}, {
    getOwnPropertyDescriptor() {
      descriptorCalls += 1;
      return undefined;
    },
    has(_target, key) {
      hasCalls += 1;
      if (key === 'applyNextCasterActionMark') throw new Error('caller-controlled proxy has trap');
      return false;
    }
  });
  const exchange = makeExchange('Death Mark', proxy);
  expectInvalid(exchange, 'applyNextCasterActionMark');
  assert.equal(descriptorCalls, 31);
  assert.equal(hasCalls, 31);
}

// Fireball keeps its established source-specific rate diagnostic rather than
// leaking this boundary's generic rider code.
{
  const riders = {};
  Object.defineProperty(riders, 'splashRate', {
    enumerable: true,
    get() {
      throw new Error('caller-controlled Fireball rate getter');
    }
  });
  const exchange = makeExchange('Fireball', riders);
  assert.throws(
    () => exchange.run(),
    error => error.code === 'STRATEGY_FIREBALL_SPLASH_RATE_INVALID'
      && error.field === 'splashRate'
      && error.message === 'Fireball splashRate must be an own data property'
  );
  exchange.assertUnchanged();
}

// Finite own-data catalog values still drive the real post-hit mark consumer.
{
  const exchange = makeExchange('Death Mark', { applyNextCasterActionMark: 0.25 });
  const result = exchange.run();
  assert.ok(result && Array.isArray(result.riderEvents));
  const mark = exchange.defender.targetMarks.find(row => row.applierId === exchange.attacker.id);
  assert.ok(mark);
  assert.equal(mark.multiplier, 1.25);
  assert.equal(mark.turns, 1);
  assert.equal(mark.source, 'Death Mark');
}

// Unknown, unconsumed extension keys remain ignored. The snapshot deliberately
// covers only fields this Engine entry point reads.
{
  let ignoredGetterCalls = 0;
  const riders = { applyNextCasterActionMark: 0.25 };
  Object.defineProperty(riders, 'futureUnconsumedField', {
    enumerable: true,
    get() {
      ignoredGetterCalls += 1;
      throw new Error('unconsumed extension field must remain ignored');
    }
  });
  const exchange = makeExchange('Death Mark', riders);
  exchange.run();
  assert.equal(ignoredGetterCalls, 0);
  assert.equal(exchange.defender.targetMarks[0].multiplier, 1.25);
}


function descriptorSnapshot(unit) {
  return Reflect.ownKeys(unit).map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(unit, key);
    return Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? [key, 'data', descriptor.enumerable, descriptor.writable,
        descriptor.configurable, structuredClone(descriptor.value)]
      : [key, 'accessor', descriptor.enumerable, descriptor.configurable,
        descriptor.get, descriptor.set];
  });
}

// armorPenBuff contributes to every attack's penetration formula, not only
// Runic/Runebound shield actions. It must therefore cross the same own-data
// snapshot boundary on ordinary actions before any caller getter can execute.
{
  const attacker = fighter({
    id: 'armor-penetration-attacker',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'armor-penetration-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  let getterCalls = 0;
  Object.defineProperty(attacker, 'armorPenBuff', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      defender.hp = 1;
      return 0.13;
    }
  });
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];

  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey: 'armor-penetration-own-data-getter',
    rng: new api.triggers.RandomStream(55831),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.unitId === attacker.id
    && error.field === 'armorPenBuff'
    && error.reason === 'own_accessor');
  assert.equal(getterCalls, 0,
    'ordinary attack resolution must not invoke the caller-owned armorPenBuff getter');
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before,
    'the failed formula preflight must leave both combatants and all descriptors unchanged');
}

// The detached Back Stab base and Party AP aggregate must combine
// through the real ordinary attack formula, not only the scalar helper.
{
  const attacker = fighter({
    id: 'party-ap-backstab-formula-attacker',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'party-ap-backstab-formula-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  attacker.backStabPenetration = 0.20;
  attacker.armorPenBuff = 0.13;
  defender.poisoned = false;
  defender.poisonTurns = 0;

  const result = api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Back Stab' },
    eventKey: 'party-ap-backstab-formula-consumer',
    rng: new api.triggers.RandomStream(55835),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  });

  assert.ok(Math.abs(result.armor.penetration - 0.33) < 1e-12,
    'the own-data Back Stab base must add to the Party AP aggregate');
}

// Every caller-supplied attack modifier is a numeric formula operand.
// Reject primitive strings before any multiplication/addition can coerce them
// or silently substitute a default through || / ??.
for (const field of [
  'armorPenBuff',
  'outgoingMultiplier',
  'outgoingSkillMultiplier',
  'barMultiplier',
  'globalDamageMultiplier',
  'postGlobalTargetMultiplier',
  'targetGuardMultiplier',
  'retaliationPostGlobalMultiplier'
]) {
  const attacker = fighter({
    id: 'string-attack-modifier-' + field,
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'string-attack-modifier-target-' + field,
    side: 'enemy',
    className: 'Warrior'
  });
  const modifiers = { [field]: '0.1' };
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    modifiers,
    eventKey: 'string-attack-modifier-' + field,
    rng: new api.triggers.RandomStream(55837),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_ATTACK_MODIFIERS_INVALID'
    && error.field === 'modifiers.' + field);
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before,
    'invalid caller modifier ' + field + ' must be rejected before participant mutation');
}

// Present finite numbers remain accepted, and explicit null retains the
// existing field-specific zero/neutral fallback semantics.
{
  const attacker = fighter({
    id: 'finite-attack-modifier-control',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'finite-attack-modifier-control-target',
    side: 'enemy',
    className: 'Warrior'
  });
  const result = api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    modifiers: {
      armorPenBuff: 0.1,
      outgoingMultiplier: 1,
      outgoingSkillMultiplier: 1,
      barMultiplier: 1,
      globalDamageMultiplier: 0.5,
      postGlobalTargetMultiplier: 1,
      targetGuardMultiplier: 1,
      retaliationPostGlobalMultiplier: 1
    },
    eventKey: 'finite-attack-modifier-control',
    rng: new api.triggers.RandomStream(55838),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  });
  assert.ok(result && typeof result === 'object');
  const nullDefaults = api.engine.resolveAttack({
    attacker: fighter({ id: 'null-attack-modifier-control', side: 'ally', className: 'Assassin' }),
    defender: fighter({ id: 'null-attack-modifier-control-target', side: 'enemy', className: 'Warrior' }),
    skill: { name: 'Slash' },
    modifiers: {
      armorPenBuff: null,
      outgoingMultiplier: null,
      outgoingSkillMultiplier: null,
      barMultiplier: null,
      globalDamageMultiplier: null,
      postGlobalTargetMultiplier: null,
      targetGuardMultiplier: null,
      retaliationPostGlobalMultiplier: null
    },
    eventKey: 'null-attack-modifier-control',
    rng: new api.triggers.RandomStream(55839),
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  });
  assert.ok(nullDefaults && typeof nullDefaults === 'object');
}

// Replacing the page-realm descriptor helper after the Engine module has
// captured its intrinsic baseline is rejected by the shared attack-snapshot
// integrity guard, before caller modifier validation begins.
{
  const attacker = fighter({
    id: 'poisoned-descriptor-attack-modifier',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'poisoned-descriptor-attack-modifier-target',
    side: 'enemy',
    className: 'Warrior'
  });
  const modifiers = { barMultiplier: '0.5' };
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];
  const originalDescriptor = Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor');
  let failure;
  try {
    Object.defineProperty(Object, 'getOwnPropertyDescriptor', {
      ...originalDescriptor,
      value(target, key) {
        const descriptor = Reflect.apply(originalDescriptor.value, Object, [target, key]);
        if (target === modifiers && key === 'barMultiplier' && descriptor) {
          return { ...descriptor, value: 1 };
        }
        return descriptor;
      }
    });
    try {
      api.engine.resolveAttack({
        attacker,
        defender,
        skill: { name: 'Slash' },
        modifiers,
        eventKey: 'poisoned-descriptor-attack-modifier',
        rng: new api.triggers.RandomStream(55840),
        combatants: [attacker, defender],
        procConfig: [],
        riderOutcomes: {},
        resourceTransition: null
      });
    } catch (error) {
      failure = error;
    }
  } finally {
    Object.defineProperty(Object, 'getOwnPropertyDescriptor', originalDescriptor);
  }
  assert.ok(failure, 'same-realm descriptor poisoning must fail closed');
  assert.equal(failure.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID',
    'the shared attack-snapshot integrity guard rejects the poisoned intrinsic first');
  assert.equal(failure.reason, 'intrinsic_mutation',
    'the retained regression must assert the earlier integrity boundary, not a later rider parse error');
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before,
    'the earlier intrinsic guard must not change either combatant');
}

// A later caller-owned Proxy descriptor callback can mutate an earlier
// captured modifier. The Engine must reject the split read set before formula
// arithmetic rather than combining values from different source snapshots.
{
  const attacker = fighter({
    id: 'modifier-read-set-drift-attacker',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'modifier-read-set-drift-target',
    side: 'enemy',
    className: 'Warrior'
  });
  const backing = {
    armorPenBuff: 0,
    outgoingMultiplier: 1,
    outgoingSkillMultiplier: 1,
    barMultiplier: 1,
    globalDamageMultiplier: 1,
    postGlobalTargetMultiplier: 1,
    targetGuardMultiplier: 1,
    retaliationPostGlobalMultiplier: 1
  };
  let mutatedEarlierModifier = false;
  const modifiers = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'targetGuardMultiplier' && !mutatedEarlierModifier) {
        mutatedEarlierModifier = true;
        const descriptor = Reflect.getOwnPropertyDescriptor(target, 'outgoingMultiplier');
        Reflect.defineProperty(target, 'outgoingMultiplier', {
          ...descriptor,
          value: 2
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];
  let failure;
  try {
    api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      modifiers,
      eventKey: 'modifier-read-set-drift',
      rng: new api.triggers.RandomStream(55841),
      combatants: [attacker, defender],
      procConfig: [],
      riderOutcomes: {},
      resourceTransition: null
    });
  } catch (error) {
    failure = error;
  }
  assert.equal(mutatedEarlierModifier, true,
    'the later targetGuardMultiplier descriptor callback must mutate the earlier modifier');
  assert.ok(failure, 'split caller modifier snapshots must fail closed');
  assert.equal(failure.code, 'STRATEGY_ATTACK_MODIFIERS_INVALID');
  assert.equal(failure.field, 'modifiers.outgoingMultiplier');
  assert.equal(backing.outgoingMultiplier, 2,
    'only the deliberate caller Proxy callback may mutate its modifier source');
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before,
    'read-set drift must reject before participant mutation');
}

// An earlier modifier's descriptor callback during the reverse
// confirmation can mutate a later field that was already checked in reverse.
// The forward sweep must catch that opposite-direction drift.
{
  const attacker = fighter({
    id: 'modifier-reverse-confirmation-drift-attacker',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'modifier-reverse-confirmation-drift-target',
    side: 'enemy',
    className: 'Warrior'
  });
  const backing = {
    armorPenBuff: 0,
    outgoingMultiplier: 1,
    outgoingSkillMultiplier: 1,
    barMultiplier: 1,
    globalDamageMultiplier: 1,
    postGlobalTargetMultiplier: 1,
    targetGuardMultiplier: 1,
    retaliationPostGlobalMultiplier: 1
  };
  let targetGuardDescriptorReads = 0;
  const modifiers = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'targetGuardMultiplier') {
        targetGuardDescriptorReads += 1;
        if (targetGuardDescriptorReads === 2) {
          const descriptor = Reflect.getOwnPropertyDescriptor(target, 'retaliationPostGlobalMultiplier');
          Reflect.defineProperty(target, 'retaliationPostGlobalMultiplier', {
            ...descriptor,
            value: 2
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];
  let failure;
  try {
    api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      modifiers,
      eventKey: 'modifier-reverse-confirmation-drift',
      rng: new api.triggers.RandomStream(55842),
      combatants: [attacker, defender],
      procConfig: [],
      riderOutcomes: {},
      resourceTransition: null
    });
  } catch (error) {
    failure = error;
  }
  assert.equal(targetGuardDescriptorReads, 3,
    'the source Proxy must run on capture, reverse confirmation and forward confirmation');
  assert.ok(failure, 'reverse-confirmation modifier drift must fail closed');
  assert.equal(failure.code, 'STRATEGY_ATTACK_MODIFIERS_INVALID');
  assert.equal(failure.field, 'modifiers.retaliationPostGlobalMultiplier');
  assert.equal(backing.retaliationPostGlobalMultiplier, 2,
    'only the deliberate caller Proxy callback may mutate its modifier source');
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before,
    'the forward confirmation must reject after the reverse callback without Engine mutation');
}

// Penetration fields retain their established shield-ledger input
// contract, but present values still must be primitive finite numbers.
for (const [field, value] of [
  ['armorPenBuff', '0.25'],
  ['backStabPenetration', Number.NaN]
]) {
  const attacker = fighter({
    id: 'invalid-' + field,
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'invalid-penetration-target',
    side: 'enemy',
    className: 'Warrior'
  });
  attacker[field] = value;
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: field === 'backStabPenetration' ? 'Back Stab' : 'Slash' },
    eventKey: 'invalid-penetration-' + field,
    rng: new api.triggers.RandomStream(55833),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.unitId === attacker.id
    && error.field === field
    && error.reason === 'invalid_value');
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before,
    field + ' must fail before any participant or descriptor mutation');
}

// The same-realm Number.isFinite method is mutable. Penetration inputs
// must still reject infinities under the captured Engine predicate, while
// preserving their established shield-ledger error contract.
{
  const attacker = fighter({
    id: 'poisoned-number-is-finite-armor-penetration',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'poisoned-number-is-finite-armor-target',
    side: 'enemy',
    className: 'Warrior'
  });
  attacker.armorPenBuff = Number.POSITIVE_INFINITY;
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];
  const originalFinite = Object.getOwnPropertyDescriptor(Number, 'isFinite');
  let failure;
  try {
    Object.defineProperty(Number, 'isFinite', {
      ...originalFinite,
      value: () => true
    });
    try {
      api.engine.resolveAttack({
        attacker,
        defender,
        skill: { name: 'Slash' },
        eventKey: 'poisoned-number-is-finite-armor-penetration',
        rng: new api.triggers.RandomStream(55836),
        combatants: [attacker, defender],
        procConfig: [],
        riderOutcomes: {},
        resourceTransition: null
      });
    } catch (error) {
      failure = error;
    }
  } finally {
    Object.defineProperty(Number, 'isFinite', originalFinite);
  }
  assert.ok(failure, 'poisoned Number.isFinite must not admit infinite armorPenBuff');
  assert.equal(failure.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
  assert.equal(failure.unitId, attacker.id);
  assert.equal(failure.field, 'armorPenBuff');
  assert.equal(failure.reason, 'invalid_value');
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before,
    'invalid penetration must not mutate either combatant');
}

// Back Stab's source-owned base is a separate input to the same
// penetration scalar and must cross the same own-data boundary.
{
  const attacker = fighter({
    id: 'backstab-penetration-attacker',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'backstab-penetration-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  let getterCalls = 0;
  Object.defineProperty(attacker, 'backStabPenetration', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      defender.hp = 1;
      return 0.20;
    }
  });
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];

  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Back Stab' },
    eventKey: 'backstab-penetration-own-data-getter',
    rng: new api.triggers.RandomStream(55834),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.unitId === attacker.id
    && error.field === 'backStabPenetration'
    && error.reason === 'own_accessor');
  assert.equal(getterCalls, 0);
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before);
}

// A data property with a coercion-capable object is not a numeric combat stat.
// Reject it without valueOf/Symbol.toPrimitive and without entering the exchange.
{
  const attacker = fighter({
    id: 'armor-penetration-coercion-attacker',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'armor-penetration-coercion-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  let coercionCalls = 0;
  const hostileValue = {
    valueOf() { coercionCalls += 1; return 0.13; },
    [Symbol.toPrimitive]() { coercionCalls += 1; return 0.13; }
  };
  attacker.armorPenBuff = hostileValue;
  const attackerHp = attacker.hp;
  const defenderHp = defender.hp;

  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey: 'armor-penetration-no-coercion',
    rng: new api.triggers.RandomStream(55832),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.unitId === attacker.id
    && error.field === 'armorPenBuff'
    && error.reason === 'invalid_value');
  assert.equal(coercionCalls, 0);
  assert.equal(attacker.armorPenBuff, hostileValue);
  assert.equal(attacker.hp, attackerHp);
  assert.equal(defender.hp, defenderHp);
}

// The same descriptor snapshot is used by the ordinary attack formula: a
// Party AP aggregate is added to the attack's effective penetration scalar.
{
  const attacker = fighter({
    id: 'party-ap-formula-attacker',
    side: 'ally',
    className: 'Assassin'
  });
  const defender = fighter({
    id: 'party-ap-formula-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  attacker.armorPenBuff = 0.13;

  const result = api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey: 'party-ap-formula-consumer',
    rng: new api.triggers.RandomStream(55833),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  });

  assert.equal(result.armor.penetration, 0.13,
    'the descriptor-snapshotted Party AP aggregate must feed the ordinary Engine attack formula');
}

// Runic Momentum consumes the same validated resource-name contract as
// Focus scaling and Native R182 admission. A null secondary alias cannot let
// the first populated Runic Energy alias activate the shield rider; conflicting
// names are invalid rather than a precedence choice.
{
  const attacker = fighter({
    id: 'runic-null-secondary-name-attacker',
    side: 'ally',
    className: 'Magic Knight',
    resource: 100,
    advancedResourceName: 'Runic Energy'
  });
  attacker.advanced_resource_name = null;
  const defender = fighter({
    id: 'runic-null-secondary-name-defender',
    side: 'enemy',
    className: 'Warrior',
    critChance: 0
  });
  const result = api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Power Slash' },
    eventKey: 'runic-null-secondary-resource-name',
    rng: new api.triggers.RandomStream(55815),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  });
  assert.equal(result.riderEvents.some(row => row.effect === 'runic_momentum_shield'), false,
    'an unknown Runic name must not activate Runic Momentum through nullish alias precedence');
  assert.equal(attacker.runicMomentumLayer, null,
    'the unverified resource identity must not create a Runic shield layer');
}
{
  const attacker = fighter({
    id: 'runic-conflicting-name-attacker',
    side: 'ally',
    className: 'Magic Knight',
    resource: 100,
    advancedResourceName: 'Runic Energy'
  });
  attacker.advanced_resource_name = 'Rage';
  const defender = fighter({
    id: 'runic-conflicting-name-defender',
    side: 'enemy',
    className: 'Warrior',
    critChance: 0
  });
  const before = structuredClone([attacker, defender]);
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Power Slash' },
    eventKey: 'runic-conflicting-resource-name',
    rng: new api.triggers.RandomStream(55816),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'RESOURCE_STATE_ALIAS_CONFLICT',
  'conflicting Runic/Rage aliases must not activate a resource-specific rider');
  assert.deepEqual([attacker, defender], before,
    'resource identity conflicts reject before Runic formula mutations');
}

// Revoked Aegis arrays and throwing row descriptors must be normalized by
// the Engine snapshot boundary, not leaked as raw Proxy reflection exceptions.
{
  const attacker = fighter({
    id: 'runic-revoked-aegis-array-attacker',
    side: 'ally',
    className: 'Magic Knight',
    resource: 100,
    advancedResourceName: 'Runic Energy'
  });
  delete attacker.advancedResourceName;
  // The shared fighter fixture starts with an own empty ledger. Remove it so
  // the prototype-installed ledger below is genuinely inherited.
  delete attacker.aegisProtections;
  const defender = fighter({
    id: 'runic-revoked-aegis-array-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  let revokedDuringValidation = false;
  const revoked = Proxy.revocable([], {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (key === 'length' && !revokedDuringValidation) {
        // The canonical validator has already accepted Array.isArray(proxy).
        // Revoke during its empty-ledger length read so the detached snapshot
        // must normalize its own subsequent Array.isArray reflection failure.
        revokedDuringValidation = true;
        revoked.revoke();
      }
      return value;
    }
  });
  attacker.aegisProtections = revoked.proxy;
  const attackerBefore = {
    hp: attacker.hp, shield: attacker.shield, resource: attacker.resource, alive: attacker.alive
  };
  const defenderBefore = structuredClone(defender);
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Power Slash' },
    eventKey: 'runic-revoked-aegis-array',
    rng: new api.triggers.RandomStream(55820),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.field === 'aegisProtections'
    && error.reason === 'reflection_failure',
  'a revoked Aegis array must fail through the typed shield-ledger snapshot boundary');
  assert.deepEqual({
    hp: attacker.hp, shield: attacker.shield, resource: attacker.resource, alive: attacker.alive
  }, attackerBefore, 'revoked Aegis input must not mutate the attacker');
  assert.deepEqual(defender, defenderBefore, 'revoked Aegis input must not mutate the defender');
  assert.equal(revokedDuringValidation, true,
    'the source validator must reach the array length before the snapshot sees a revoked Proxy');
  assert.equal(Object.getOwnPropertyDescriptor(attacker, 'aegisProtections').value, revoked.proxy,
    'the original revoked source reference remains untouched');
}

{
  const attacker = fighter({
    id: 'runic-aegis-row-trap-attacker',
    side: 'ally',
    className: 'Magic Knight',
    resource: 100,
    advancedResourceName: 'Runic Energy'
  });
  delete attacker.advancedResourceName;
  const defender = fighter({
    id: 'runic-aegis-row-trap-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  const row = {
    protectorId: 'runic-aegis-row-trap-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  };
  const rowBefore = structuredClone(row);
  let actionsDescriptorReads = 0;
  const trappedRow = new Proxy(row, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'actionsRemaining') {
        actionsDescriptorReads += 1;
        if (actionsDescriptorReads === 2) {
          throw new Error('Aegis row descriptor trap during detached snapshot');
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  attacker.aegisProtections = [trappedRow];
  const attackerBefore = {
    hp: attacker.hp, shield: attacker.shield, resource: attacker.resource, alive: attacker.alive
  };
  const defenderBefore = structuredClone(defender);
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Power Slash' },
    eventKey: 'runic-aegis-row-descriptor-trap',
    rng: new api.triggers.RandomStream(55821),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.field === 'aegisProtections[0].actionsRemaining'
    && error.reason === 'reflection_failure',
  'a row descriptor trap must be normalized to the typed shield-ledger snapshot error');
  assert.equal(actionsDescriptorReads, 2,
    'the first descriptor read belongs to canonical validation and the second to detachment');
  assert.deepEqual({
    hp: attacker.hp, shield: attacker.shield, resource: attacker.resource, alive: attacker.alive
  }, attackerBefore, 'a row descriptor trap must not mutate the attacker');
  assert.deepEqual(defender, defenderBefore, 'a row descriptor trap must not mutate the defender');
  assert.deepEqual(row, rowBefore, 'a row descriptor trap must not mutate the source link');
}

// An inherited Aegis recipient ledger is not equivalent to an absent ledger.
// The unknown-Runic fallback must invoke the canonical validator before it
// creates its detached continuation projection, otherwise the inherited link
// silently disappears from the preview's overlap check.
{
  const attacker = fighter({
    id: 'runic-inherited-aegis-attacker',
    side: 'ally',
    className: 'Magic Knight',
    resource: 100,
    advancedResourceName: 'Runic Energy'
  });
  delete attacker.advancedResourceName;
  const defender = fighter({
    id: 'runic-inherited-aegis-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  const inheritedLinks = [{
    protectorId: 'runic-inherited-aegis-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  }];
  const inheritedPrototype = Object.create(Object.getPrototypeOf(attacker));
  Object.defineProperty(inheritedPrototype, 'aegisProtections', {
    value: inheritedLinks,
    enumerable: true,
    writable: false,
    configurable: false
  });
  // makeCombatant() always owns an empty default ledger. Remove that shadowing
  // own property so the inherited-ledger validator path is actually exercised.
  delete attacker.aegisProtections;
  Object.setPrototypeOf(attacker, inheritedPrototype);
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Power Slash' },
    eventKey: 'runic-inherited-aegis-ledger-rejection',
    rng: new api.triggers.RandomStream(55819),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_AEGIS_STATE_INVALID',
  'an inherited recipient-protection ledger must remain unresolved rather than disappear from the no-Runic preview');
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before,
    'rejecting inherited recipient-protection state must leave attacker and defender unchanged');
  assert.deepEqual(inheritedPrototype.aegisProtections, inheritedLinks,
    'the inherited source ledger remains unchanged');
}

// The unknown-Runic fallback still snapshots Aegis recipient links through
// the canonical own-data boundary. A revoked array must become a typed shield
// ledger failure, not a raw revoked-Proxy exception or an absent-link fallback.
{
  const attacker = fighter({
    id: 'runic-revoked-aegis-array-attacker',
    side: 'ally',
    className: 'Magic Knight',
    resource: 100,
    advancedResourceName: 'Runic Energy'
  });
  delete attacker.advancedResourceName;
  const defender = fighter({
    id: 'runic-revoked-aegis-array-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  let revokedDuringValidation = false;
  const revokedLedger = Proxy.revocable([], {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (key === 'length' && !revokedDuringValidation) {
        // The canonical validator has already confirmed Array.isArray(proxy).
        // Revoke while it reads the empty ledger length so the later detached
        // snapshot exercises its own Array.isArray reflection guard.
        revokedDuringValidation = true;
        revokedLedger.revoke();
      }
      return value;
    }
  });
  attacker.aegisProtections = revokedLedger.proxy;
  const actorHp = attacker.hp;
  const actorResource = attacker.resource;
  const defenderHp = defender.hp;
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Power Slash' },
    eventKey: 'runic-revoked-aegis-ledger-reflection',
    rng: new api.triggers.RandomStream(55820),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.field === 'aegisProtections'
    && error.reason === 'reflection_failure'
    && error.unitId === attacker.id,
  'a revoked Aegis array must use the typed shield-ledger reflection boundary');
  assert.equal(attacker.hp, actorHp);
  assert.equal(attacker.resource, actorResource);
  assert.equal(defender.hp, defenderHp);
  assert.equal(revokedDuringValidation, true,
    'the canonical validator must reach the length read before the array becomes revoked');
  assert.equal(attacker.aegisProtections, revokedLedger.proxy,
    'the rejected source ledger remains installed and unchanged');
}

// The canonical Aegis validator reads each row first; the continuation
// snapshot then reads it again. Throw only on that second own-data descriptor
// read to exercise snapshotAttackAegisProtectionRows()'s row-field catch.
{
  const attacker = fighter({
    id: 'runic-aegis-row-descriptor-attacker',
    side: 'ally',
    className: 'Magic Knight',
    resource: 100,
    advancedResourceName: 'Runic Energy'
  });
  delete attacker.advancedResourceName;
  const defender = fighter({
    id: 'runic-aegis-row-descriptor-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  const rowTarget = {
    protectorId: 'runic-aegis-row-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  };
  let protectorDescriptorReads = 0;
  const rowProxy = new Proxy(rowTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'protectorId') {
        protectorDescriptorReads += 1;
        if (protectorDescriptorReads === 2) {
          throw new Error('caller-controlled Aegis row descriptor trap');
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const ledger = [rowProxy];
  attacker.aegisProtections = ledger;
  const actorHp = attacker.hp;
  const actorResource = attacker.resource;
  const defenderHp = defender.hp;
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Power Slash' },
    eventKey: 'runic-aegis-row-descriptor-reflection',
    rng: new api.triggers.RandomStream(55821),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.field === 'aegisProtections[0].protectorId'
    && error.reason === 'reflection_failure'
    && error.unitId === attacker.id,
  'a row-field reflection failure must use the typed shield-ledger error');
  assert.equal(protectorDescriptorReads, 2,
    'the canonical validator and continuation snapshot each read the row descriptor once');
  assert.equal(attacker.hp, actorHp);
  assert.equal(attacker.resource, actorResource);
  assert.equal(defender.hp, defenderHp);
  assert.equal(attacker.aegisProtections, ledger,
    'the rejected source ledger remains unchanged');
  assert.equal(attacker.aegisProtections[0], rowProxy);
}

// The Aegis row must be reconciled as one descriptor read set. During the
// detached snapshot, reading a later lifetime field changes the next reported
// protectorId descriptor to another valid identity. The snapshot must reject
// that read-set drift before any participant formula or mutation.
{
  const attacker = fighter({
    id: 'runic-aegis-row-readset-drift-attacker',
    side: 'ally',
    className: 'Magic Knight',
    resource: 100,
    advancedResourceName: 'Runic Energy'
  });
  delete attacker.advancedResourceName;
  const defender = fighter({
    id: 'runic-aegis-row-readset-drift-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  const row = {
    protectorId: 'runic-aegis-original-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  };
  const rowBefore = { ...row };
  let protectorDescriptorReads = 0;
  let actionsDescriptorReads = 0;
  let substituteProtectorOnRecheck = false;
  const rowProxy = new Proxy(row, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'protectorId') {
        protectorDescriptorReads += 1;
        if (substituteProtectorOnRecheck && descriptor) {
          return { ...descriptor, value: 'runic-aegis-substituted-protector' };
        }
      }
      if (key === 'actionsRemaining') {
        actionsDescriptorReads += 1;
        if (actionsDescriptorReads === 2) {
          // The canonical validation read is first; this second read belongs
          // to the detached snapshot, after it captured protectorId.
          substituteProtectorOnRecheck = true;
        }
      }
      return descriptor;
    }
  });
  attacker.aegisProtections = [rowProxy];
  const before = {
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    attackerResource: attacker.resource,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  };
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Power Slash' },
    eventKey: 'runic-aegis-row-readset-drift',
    rng: new api.triggers.RandomStream(55822),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.field === 'aegisProtections[0].protectorId'
    && error.reason === 'read_set_changed'
    && error.unitId === attacker.id,
  'a valid-looking Aegis protector identity substitution must fail the captured row read set');
  assert.equal(actionsDescriptorReads, 2,
    'the mutation arm must occur from the later row field during detached snapshot');
  assert.equal(protectorDescriptorReads, 3,
    'the row read set must reconfirm protectorId after all snapshot callbacks');
  assert.deepEqual(row, rowBefore,
    'the hostile descriptor trap changes only its reported descriptor, not the source row');
  assert.deepEqual({
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    attackerResource: attacker.resource,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  }, before, 'read-set drift must be rejected before either participant mutates');
  assert.equal(attacker.aegisProtections[0], rowProxy,
    'the original caller-owned Aegis row remains installed');
}

// A third-party Aegis roster participant must bind its identity through
// own data before preview deduplication or cloning. An accessor-backed bystander
// ID must not execute a caller callback before the Engine rejects the graph.
{
  const attacker = fighter({
    id: 'aegis-preview-identity-attacker',
    side: 'ally',
    className: 'Warrior'
  });
  const defender = fighter({
    id: 'aegis-preview-identity-defender',
    side: 'enemy',
    className: 'Warrior'
  });
  const bystander = fighter({
    id: 'aegis-preview-identity-bystander',
    side: 'ally',
    className: 'Paladin'
  });
  const row = {
    protectorId: attacker.id,
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  };
  bystander.aegisProtections = [row];
  const before = {
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    defenderHp: defender.hp,
    defenderShield: defender.shield,
    bystanderHp: bystander.hp,
    bystanderShield: bystander.shield,
    bystanderAegis: bystander.aegisProtections,
    row
  };
  let idGetterCalls = 0;
  Object.defineProperty(bystander, 'id', {
    enumerable: true,
    configurable: true,
    get() {
      idGetterCalls += 1;
      bystander.hp = 1;
      attacker.shield = 999;
      return 'forged-aegis-preview-identity';
    }
  });
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey: 'aegis-preview-third-party-identity-own-data',
    rng: new api.triggers.RandomStream(55823),
    combatants: [attacker, defender, bystander],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.field === 'id'
    && error.reason === 'own_accessor',
  'the third-party Aegis preview participant must reject an accessor-backed ID at its first identity snapshot');
  assert.equal(idGetterCalls, 0,
    'the bystander identity getter must never run during deduplication or clone preparation');
  assert.equal(attacker.hp, before.attackerHp);
  assert.equal(attacker.shield, before.attackerShield,
    'the hostile bystander getter must not mutate the attacker');
  assert.equal(defender.hp, before.defenderHp);
  assert.equal(defender.shield, before.defenderShield);
  assert.equal(bystander.hp, before.bystanderHp);
  assert.equal(bystander.shield, before.bystanderShield);
  assert.strictEqual(bystander.aegisProtections, before.bystanderAegis,
    'the caller-owned Aegis ledger must remain installed and unchanged');
  assert.strictEqual(bystander.aegisProtections[0], before.row);
}

// A Magic Knight's full-meter Runic check must bind identity to the numeric
// meter from the original actor, not the already-copied attacker probe. When
// the resource alias changes during that combined read, suppress only Runic
// Momentum and continue the ordinary action from a detached own-data preview.
{
  const attacker = fighter({
    id: 'runic-original-actor-resource-readset-race',
    side: 'ally',
    className: 'Magic Knight',
    resource: 100,
    advancedResourceName: 'Runic Energy'
  });
  const defender = fighter({
    id: 'runic-original-actor-resource-readset-race-target',
    side: 'enemy',
    className: 'Warrior',
    critChance: 0
  });
  let resourceDescriptorReads = 0;
  let changedIdentity = false;
  let result = null;
  let failure = null;
  const proxiedAttacker = new Proxy(attacker, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'resource') {
        resourceDescriptorReads += 1;
        if (resourceDescriptorReads === 2) {
          changedIdentity = true;
          const nameDescriptor = Reflect.getOwnPropertyDescriptor(target, 'advancedResourceName');
          Reflect.defineProperty(target, 'advancedResourceName', { ...nameDescriptor, value: 'Rage' });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    result = api.engine.resolveAttack({
      attacker: proxiedAttacker,
      defender,
      skill: { name: 'Power Slash' },
      eventKey: 'runic-original-actor-resource-readset-race',
      rng: new api.triggers.RandomStream(55817),
      combatants: [proxiedAttacker, defender],
      procConfig: [],
      riderOutcomes: {},
      resourceTransition: null
    });
  } catch (error) {
    failure = error;
  } finally {
    // Restore the deliberate page-side mutation before inspecting the result.
    attacker.advancedResourceName = 'Runic Energy';
  }
  assert.equal(changedIdentity, true,
    'the original-actor resource descriptor callback must change identity during Runic qualification');
  assert.ok(resourceDescriptorReads >= 2,
    'the Runic decision must re-read the original actor after the detached probe snapshot');
  assert.equal(failure, null,
    'unknown Runic identity suppresses the optional rider but must not reject an otherwise-valid Power Slash');
  assert.ok(result && result.damage && Number.isFinite(result.damage.targetPreCrit),
    'the ordinary Power Slash must complete through its detached attacker projection');
  assert.equal(result.riderEvents.some(row => row.effect === 'runic_momentum_shield'), false,
    'a mixed Runic Energy/Rage snapshot must not grant the Runic Momentum shield');
  assert.equal(attacker.runicMomentumLayer, null,
    'an unknown Runic identity cannot create a shield layer');
}

// Direct Runic and Runebound actions must establish the descriptor-safe ledger
// boundary before legacy residual checks inspect typed shield sources. The
// Runic case also uses a resource transition, whose preview must not spread the
// full combatant and invoke unrelated shield-ledger getters.
for (const row of [
  {
    label: 'Runic Momentum',
    skillName: 'Power Slash',
    resource: 100,
    advancedResourceName: 'Runic Energy',
    resourceTransition: { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true }
  },
  {
    label: 'Runebound Slash',
    skillName: 'Runebound Slash',
    resource: 25,
    advancedResourceName: 'Focus',
    resourceTransition: null
  }
]) {
  const attacker = fighter({
    id: 'shield-engine-entry-attacker-' + row.label,
    side: 'ally',
    className: 'Magic Knight',
    resource: row.resource,
    advancedResourceName: row.advancedResourceName
  });
  const defender = fighter({
    id: 'shield-engine-entry-defender-' + row.label,
    side: 'enemy',
    className: 'Warrior'
  });
  let getterCalls = 0;
  const hostileGetter = function () {
    getterCalls += 1;
    defender.hp = 1;
    attacker.shield = 1000;
    return null;
  };
  Object.defineProperty(attacker, 'radiantGuardShieldLayer', {
    configurable: true,
    enumerable: true,
    get: hostileGetter
  });
  const before = [descriptorSnapshot(attacker), descriptorSnapshot(defender)];
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: row.skillName },
    eventKey: 'shield-engine-entry-own-accessor-' + row.label,
    rng: new api.triggers.RandomStream(row.label === 'Runic Momentum' ? 55811 : 55812),
    combatants: [attacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: row.resourceTransition
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.unitId === attacker.id
    && error.field === 'radiantGuardShieldLayer'
    && error.reason === 'own_accessor',
  row.label + ' resolveAttack must reject its own shield-ledger accessor before a legacy layer read');
  assert.equal(getterCalls, 0,
    row.label + ' resolveAttack must not execute the own shield-ledger getter');
  assert.deepEqual([descriptorSnapshot(attacker), descriptorSnapshot(defender)], before,
    row.label + ' resolveAttack must leave the full attacker/defender descriptors and state unchanged');
}

// Runic/Runebound formula paths must use their descriptor-captured attacker
// view all the way through formula validation. A valid outer Proxy allows
// own-descriptor reads but rejects ordinary Get and ownKeys operations.
for (const row of [
  {
    label: 'Runic Momentum',
    skillName: 'Power Slash',
    resource: 100,
    advancedResourceName: 'Runic Energy',
    layerField: 'runicMomentumLayer',
    residualCode: 'STRATEGY_RUNIC_MOMENTUM_RESIDUAL_EXPIRY_UNRESOLVED',
    resourceTransition: { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true },
    layer: id => ({
      remaining: 100,
      grantedTotal: 100,
      applierId: id,
      expiryClock: 'unresolved_at_recipient_owner_turn_start'
    })
  },
  {
    label: 'Runebound Slash',
    skillName: 'Runebound Slash',
    resource: 25,
    advancedResourceName: 'Focus',
    layerField: 'runeboundSlashLayer',
    residualCode: 'STRATEGY_RUNEBOUND_SLASH_RESIDUAL_EXPIRY_UNRESOLVED',
    resourceTransition: null,
    layer: id => ({
      remaining: 100,
      grantedTotal: 100,
      applierId: id,
      expiryClock: 'unresolved_at_recipient_owner_turn_start'
    })
  }
]) {
  const attackerId = 'shield-engine-proxy-attacker-' + row.label;
  const rawAttacker = fighter({
    id: attackerId,
    side: 'ally',
    className: 'Magic Knight',
    resource: row.resource,
    advancedResourceName: row.advancedResourceName
  });
  const defender = fighter({
    id: 'shield-engine-proxy-defender-' + row.label,
    side: 'enemy',
    className: 'Warrior'
  });
  rawAttacker.shield = 100;
  rawAttacker[row.layerField] = row.layer(attackerId);
  let getTrapCalls = 0;
  let ownKeysTrapCalls = 0;
  let descriptorTrapCalls = 0;
  const attackerProxy = new Proxy(rawAttacker, {
    get(_target, property) {
      getTrapCalls += 1;
      throw new Error('unexpected pre-commit attacker [[Get]]: ' + String(property));
    },
    ownKeys() {
      ownKeysTrapCalls += 1;
      throw new Error('unexpected pre-commit attacker [[OwnPropertyKeys]]');
    },
    getOwnPropertyDescriptor(target, property) {
      descriptorTrapCalls += 1;
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  const before = [descriptorSnapshot(rawAttacker), descriptorSnapshot(defender)];
  assert.throws(() => api.engine.resolveAttack({
    attacker: attackerProxy,
    defender,
    skill: { name: row.skillName },
    eventKey: 'shield-engine-entry-proxy-' + row.label,
    rng: new api.triggers.RandomStream(row.label === 'Runic Momentum' ? 55813 : 55814),
    combatants: [attackerProxy, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: row.resourceTransition
  }), error => error.code === row.residualCode
    && error.unitId === attackerId,
  row.label + ' must reject the unresolved existing source layer from the detached formula state');
  assert.ok(descriptorTrapCalls > 0,
    row.label + ' must read the input only through own data descriptors');
  assert.equal(getTrapCalls, 0,
    row.label + ' must not perform any ordinary read through the original attacker Proxy');
  assert.equal(ownKeysTrapCalls, 0,
    row.label + ' must not spread/enumerate the original attacker Proxy');
  assert.deepEqual([descriptorSnapshot(rawAttacker), descriptorSnapshot(defender)], before,
    row.label + ' preflight must not mutate the original attacker or defender');
}


// Ragnarok Cleave scales its outgoing skill lane from pre-cost HP, forces
// the primary critical hit, then charges 10% max HP. The HP debit must not
// feed back into the damage ramp for the same exchange.
{
  function resolveRagnarok(hp, id) {
    const attacker = fighter({
      id: id + '-attacker', side: 'ally', className: 'Assassin', hp
    });
    attacker.critMultiplier = 2;
    const defender = fighter({ id: id + '-defender', side: 'enemy' });
    // Keep the normal retaliation path; the HP assertion below separates it
    // from the earlier Ragnarok rider debit.
    const result = api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Ragnarok Cleave' },
      eventKey: 'ragnarok-pre-cost-hp-ramp-' + id,
      rng: new api.triggers.RandomStream(55821),
      combatants: [attacker, defender],
      procConfig: [],
      riderOutcomes: {},
      resourceTransition: null
    });
    return { attacker, result };
  }

  const fullHealth = resolveRagnarok(100000, 'full');
  const halfHealth = resolveRagnarok(50000, 'half');
  assert.equal(fullHealth.result.damage.targetCrit.triggered, true,
    'Ragnarok Cleave must force its primary critical hit even when critChance is zero');
  assert.equal(halfHealth.result.damage.targetCrit.triggered, true);
  assert.ok(fullHealth.result.damage.targetPreCrit > 0);
  assert.ok(halfHealth.result.damage.targetPreCrit > fullHealth.result.damage.targetPreCrit,
    'the half-health pre-cost ramp must increase primary pre-critical damage');
  const rampRatio = halfHealth.result.damage.targetPreCrit / fullHealth.result.damage.targetPreCrit;
  assert.ok(Math.abs(rampRatio - 1.5) < 0.001,
    '50% current HP applies the captured 1.5x pre-cost ramp relative to full HP');
  for (const [hpBeforeCost, exchange] of [
    [100000, fullHealth],
    [50000, halfHealth]
  ]) {
    assert.equal(exchange.result.ragnarokHpCost, 10000,
      'Ragnarok Cleave charges 10% of max HP independent of current HP');
    const costEvent = exchange.result.riderEvents.find(row =>
      row.effect === 'ragnarok_hp_cost');
    assert.ok(costEvent, 'the HP debit must remain visible in the rider event trace');
    assert.equal(costEvent.hpCost, 10000);
    assert.equal(costEvent.hpBeforeCost, hpBeforeCost,
      'the debit trace records event-time HP before applying the cost');
    assert.equal(exchange.attacker.hp,
      hpBeforeCost - costEvent.hpCost - exchange.result.damage.retaliation.dealt,
      'final HP reflects the rider debit followed by the separate exchange retaliation');
  }
}

// A dead actor must not enter any attack path. In particular, Ragnarok's
// non-lethal HP-cost floor must never turn a dead actor into a 1-HP attacker.
{
  const deadAttacker = fighter({
    id: 'dead-ragnarok-attacker', side: 'ally', className: 'Assassin', hp: 0
  });
  const defender = fighter({ id: 'dead-ragnarok-defender', side: 'enemy' });
  assert.equal(deadAttacker.alive, false);
  const before = structuredClone([deadAttacker, defender]);
  assert.throws(() => api.engine.resolveAttack({
    attacker: deadAttacker,
    defender,
    skill: { name: 'Ragnarok Cleave' },
    eventKey: 'ragnarok-dead-actor-rejection',
    rng: new api.triggers.RandomStream(55822),
    combatants: [deadAttacker, defender],
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error && error.code === 'ACTION_ACTOR_NOT_ALIVE');
  assert.deepEqual([deadAttacker, defender], before,
    'rejecting a dead actor must preserve its HP/alive state and the target before any mutation');
}

// Shield-ledger projection can follow Engine-owned Proxy descriptor reads.
// Its generic remainder clamp must use the intrinsic captured at module load,
// not a Math.max replaced by the caller while a layer is being inspected.
{
  const originalMax = Math.max;
  let poisoned = false;
  let report = null;
  let failure = null;
  const proxy = new Proxy({ id: 'shield-max-intrinsic', shield: 100 }, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'oathShieldLayer' && !poisoned) {
        poisoned = true;
        Math.max = function () {
          throw new Error('poisoned Math.max during shield ledger inspection');
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  try {
    report = inspectShieldLedger(proxy);
  } catch (error) {
    failure = error;
  } finally {
    Math.max = originalMax;
  }
  assert.equal(poisoned, true,
    'a shield-layer descriptor trap must replace ambient Math.max during inspection');
  assert.equal(failure, null,
    'shield ledger inspection must use its module-captured Math.max after the proxy trap');
  assert.equal(report.aggregate, 100);
  assert.equal(report.trackedTotal, 0);
  assert.equal(report.genericRemaining, 100);
  assert.equal(report.reconciled, true);
}

console.log('Engine skill-rider own-data snapshot contract passed: late own/inherited accessors, coercion objects and Proxy reflection exceptions reject before mutation; Fireball diagnostics, valid catalog marks and ignored extension keys remain compatible');
