'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const testObjectDefineProperty = Object.defineProperty;
const testObjectGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const { getSkill } = global.__require('src/core/skill_rules.js');

function fighter(id, side) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
}

function runAttack(
  riderOutcomes, skillName = 'Slash', skillOverride = null, procConfig = []
) {
  const attacker = fighter('rider-outcome-attacker', 'ally');
  const defender = fighter('rider-outcome-defender', 'enemy');
  const before = structuredClone([attacker, defender]);
  try {
    const result = api.engine.resolveAttack({
      attacker,
      defender,
      skill: skillOverride || { name: skillName },
      eventKey: 'rider-outcome-own-data-contract',
      rng: new api.triggers.RandomStream(55481),
      procConfig,
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes
    });
    return { attacker, defender, before, result, error: null };
  } catch (error) {
    return { attacker, defender, before, result: null, error };
  }
}

function expectSnapshotRejection(label, riderOutcomes, readCount = () => 0, expectedIntegrityField = null) {
  const result = runAttack(riderOutcomes);
  assert.ok(result.error, label + ': malformed outcome graph must be rejected');
  assert.equal(result.error.code, 'STRATEGY_RIDER_OUTCOMES_INVALID',
    label + ': all unsafe object shapes use the fixed rider-outcome contract code');
  assert.equal(result.error.message,
    'riderOutcomes must be a bounded JSON-like own-data record/array graph',
    label + ': caller-controlled values are not reflected in the rejection message');
  if (expectedIntegrityField !== null) {
    assert.equal(result.error.integrityField, expectedIntegrityField,
      label + ': error exposes only the Engine-authored failing path');
  }
  assert.equal(readCount(), 0, label + ': accessors must never be invoked');
  assert.deepEqual([result.attacker, result.defender], result.before,
    label + ': rejection must occur before any exchange participant mutates');
}

// Ordinary Slash modifier evaluation must use descriptor-snapshotted effect
// rows. A caller Proxy whose [[Get]] returns a different live effect list must
// not change attacker, defender, outgoing, critical or damage-taken modifiers.
{
  const makePair = prefix => {
    const attacker = fighter(prefix + '-attacker', 'ally');
    const defender = fighter(prefix + '-defender', 'enemy');
    attacker.effects = [{ key: 'attack_core', turns: 2, multiplier: 0.5 }];
    defender.effects = [{ key: 'defense_core', turns: 2, multiplier: 0.75 }];
    return { attacker, defender };
  };
  const plain = makePair('effects-modifier-plain');
  const expected = api.engine.resolveAttack({
    attacker: plain.attacker,
    defender: plain.defender,
    skill: { name: 'Slash' },
    eventKey: 'effects-modifier-snapshot-control',
    rng: new api.triggers.RandomStream(55491),
    procConfig: [],
    combatants: [plain.attacker, plain.defender],
    resourceTransition: null,
    riderOutcomes: {}
  });

  const source = makePair('effects-modifier-proxy-read');
  const originalAttackerRows = source.attacker.effects;
  const originalDefenderRows = source.defender.effects;
  const fakeAttackerEffect = { key: 'attack_core', turns: 2, multiplier: 4 };
  const fakeDefenderEffect = { key: 'defense_core', turns: 2, multiplier: 0.1 };
  let attackerEffectRowGetCalls = 0;
  let defenderEffectRowGetCalls = 0;
  const attackerEffects = new Proxy(originalAttackerRows, {
    get(target, field, receiver) {
      if (field === '0') {
        attackerEffectRowGetCalls += 1;
        return fakeAttackerEffect;
      }
      return Reflect.get(target, field, receiver);
    }
  });
  const defenderEffects = new Proxy(originalDefenderRows, {
    get(target, field, receiver) {
      if (field === '0') {
        defenderEffectRowGetCalls += 1;
        return fakeDefenderEffect;
      }
      return Reflect.get(target, field, receiver);
    }
  });
  // Keep the Engine-owned combatants themselves ordinary and cloneable. The
  // adversarial surface is the nested caller-owned effect array, which the
  // modifier snapshot must inspect only through own descriptors.
  source.attacker.effects = attackerEffects;
  source.defender.effects = defenderEffects;
  const actual = api.engine.resolveAttack({
    attacker: source.attacker,
    defender: source.defender,
    skill: { name: 'Slash' },
    eventKey: 'effects-modifier-snapshot-proxy',
    rng: new api.triggers.RandomStream(55491),
    procConfig: [],
    combatants: [source.attacker, source.defender],
    resourceTransition: null,
    riderOutcomes: {}
  });

  assert.equal(attackerEffectRowGetCalls, 0,
    'ordinary attacker modifier evaluation never reads a caller effect row through [[Get]]');
  assert.equal(defenderEffectRowGetCalls, 0,
    'ordinary defender modifier evaluation never reads a caller effect row through [[Get]]');
  assert.equal(actual.damage.target.dealt, expected.damage.target.dealt,
    'attacker and defender modifiers come from the descriptor-backed effect rows rather than Proxy [[Get]] alternatives');
  assert.equal(actual.damage.retaliation.dealt, expected.damage.retaliation.dealt,
    'retaliation formula also consumes detached defender modifier rows');
  // The owner-action clock may publish new effect arrays as it consumes
  // timed rows. Compare the post-action rows with the plain control instead
  // of requiring Proxy-array reference identity after a legitimate clock write.
  assert.deepEqual(source.attacker.effects, plain.attacker.effects,
    'attacker effect rows after the action match the ordinary descriptor-snapshot control');
  assert.deepEqual(source.defender.effects, plain.defender.effects,
    'defender effect rows after the action match the ordinary descriptor-snapshot control');
}

// Later effect-row descriptor callbacks must not change an earlier row after
// it has already been copied. The entire nested read set is reconfirmed before
// any detached modifier input can reach formula evaluation.
{
  const attacker = fighter('effects-modifier-cross-row-attacker', 'ally');
  const defender = fighter('effects-modifier-cross-row-defender', 'enemy');
  const firstRow = { key: 'attack_core', turns: 2, multiplier: 0.5 };
  const secondRowTarget = { key: 'unused_effect', turns: 2 };
  let mutationPublished = false;
  let laterRowDescriptorCalls = 0;
  const secondRow = new Proxy(secondRowTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'key' && !mutationPublished) {
        mutationPublished = true;
        laterRowDescriptorCalls += 1;
        Object.defineProperty(firstRow, 'multiplier', {
          value: 4, enumerable: true, writable: true, configurable: true
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  attacker.effects = [firstRow, secondRow];
  const before = {
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  };
  let failure = null;
  try {
    api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'effects-modifier-cross-row-snapshot-drift',
      rng: new api.triggers.RandomStream(55495),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, 'a later effect-row descriptor callback must not publish a mixed detached snapshot');
  assert.equal(failure.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
  assert.equal(failure.field, 'effects[0].multiplier');
  assert.equal(failure.reason, 'read_set_changed');
  assert.equal(laterRowDescriptorCalls, 1,
    'the later row callback must run once during the initial descriptor capture');
  assert.equal(firstRow.multiplier, 4,
    'the caller-published row mutation is preserved rather than rolled back as Engine-owned state');
  assert.deepEqual({
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  }, before, 'mixed modifier snapshots reject before either participant mutates');
}

// A descriptor callback while copying ordinary Slash effect rows must not
// poison Array#filter and then reach the shared Effects modifier helper.
{
  const attacker = fighter('effects-modifier-intrinsic-poison-attacker', 'ally');
  const defender = fighter('effects-modifier-intrinsic-poison-defender', 'enemy');
  const before = {
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  };
  const originalFilter = testObjectGetOwnPropertyDescriptor(Array.prototype, 'filter');
  let effectRowDescriptorCalls = 0;
  let poisonedFilterCalls = 0;
  const effects = new Proxy([{ key: 'attack_core', turns: 2, multiplier: 0.5 }], {
    getOwnPropertyDescriptor(target, field) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, field);
      if (field === '0' && effectRowDescriptorCalls === 0) {
        effectRowDescriptorCalls += 1;
        testObjectDefineProperty(Array.prototype, 'filter', {
          ...originalFilter,
          value: function (...args) {
            poisonedFilterCalls += 1;
            return Reflect.apply(originalFilter.value, this, args);
          }
        });
      }
      return descriptor;
    }
  });
  attacker.effects = effects;
  let failure = null;
  try {
    api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'effects-modifier-intrinsic-poison',
      rng: new api.triggers.RandomStream(55493),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } catch (error) {
    failure = error;
  } finally {
    testObjectDefineProperty(Array.prototype, 'filter', originalFilter);
  }
  assert.ok(failure, 'an effect-row descriptor callback that poisons Array#filter must fail closed');
  assert.equal(failure.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
  assert.equal(failure.field, 'effects');
  assert.equal(failure.reason, 'intrinsic_mutation');
  assert.equal(effectRowDescriptorCalls, 1,
    'the callback must occur while the modifier snapshot copies the first effect row');
  assert.equal(poisonedFilterCalls, 0,
    'the poisoned Array#filter replacement must never run after the descriptor callback');
  assert.deepEqual({
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  }, before, 'the intrinsic-mutation rejection precedes all attack participant mutation');
}

// Accessor-backed modifier sources are rejected at the shared snapshot
// boundary without invoking the getter or mutating either participant.
{
  const attacker = fighter('effects-modifier-accessor-attacker', 'ally');
  const defender = fighter('effects-modifier-accessor-defender', 'enemy');
  const before = structuredClone([attacker, defender]);
  let getterCalls = 0;
  Object.defineProperty(attacker, 'effects', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('attacker effects getter must not execute');
    }
  });
  const beforeWithAccessor = Object.getOwnPropertyDescriptor(attacker, 'effects');
  let failure = null;
  try {
    api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'effects-modifier-accessor',
      rng: new api.triggers.RandomStream(55492),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, 'an accessor-backed modifier list must fail closed');
  assert.equal(failure.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
  assert.equal(failure.field, 'effects');
  assert.equal(failure.reason, 'own_accessor');
  assert.equal(getterCalls, 0, 'the modifier snapshot must never invoke effects accessors');
  assert.deepEqual(Object.getOwnPropertyDescriptor(attacker, 'effects'), beforeWithAccessor,
    'the failed snapshot preserves the original accessor descriptor without invoking it');
  assert.deepEqual(defender, before[1],
    'the rejected modifier snapshot must leave the other participant unchanged');
}

{
  let getterReads = 0;
  const outcomes = {};
  Object.defineProperty(outcomes, 'radiantGuardReduction', {
    enumerable: true,
    get() {
      getterReads += 1;
      throw new Error('private top-level rider outcome getter');
    }
  });
  expectSnapshotRejection('own top-level accessor', outcomes, () => getterReads, 'riderOutcomes.entries[0]');
}

{
  let getterReads = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'aegisProtection', {
    get() {
      getterReads += 1;
      throw new Error('private inherited rider outcome getter');
    }
  });
  expectSnapshotRejection('inherited supported outcome', Object.create(prototype), () => getterReads, 'riderOutcomes.prototype');
}

{
  let getterReads = 0;
  const nested = { reductionPct: 30 };
  Object.defineProperty(nested, 'recipientId', {
    enumerable: true,
    get() {
      getterReads += 1;
      throw new Error('private nested rider outcome getter');
    }
  });
  expectSnapshotRejection('nested record accessor', { radiantGuardReduction: nested }, () => getterReads, 'riderOutcomes.entries[0].entries[1]');
}

{
  let getterReads = 0;
  const recipientIds = new Array(1);
  Object.defineProperty(recipientIds, '0', {
    enumerable: true,
    configurable: true,
    get() {
      getterReads += 1;
      throw new Error('private recipient array getter');
    }
  });
  expectSnapshotRejection('nested array-slot accessor', {
    divineBarrierShield: { recipientIds }
  }, () => getterReads);
}

{
  expectSnapshotRejection('sparse recipient array', {
    divineBarrierShield: { recipientIds: new Array(1) }
  });
}

{
  const outcomes = {};
  Object.defineProperty(outcomes, 'aegisProtection', {
    configurable: true,
    enumerable: false,
    value: null
  });
  expectSnapshotRejection('non-enumerable hidden outcome', outcomes);
}

{
  const outcomes = { radiantGuardReduction: { recipientId: 'ally-1', reductionPct: 30 } };
  outcomes[Symbol('private-outcome')] = true;
  expectSnapshotRejection('symbol outcome key', outcomes);
}

{
  const outcomes = {};
  outcomes.radiantGuardReduction = outcomes;
  expectSnapshotRejection('cyclic outcome graph', outcomes);
}

{
  let nested = { value: true };
  for (let index = 0; index < 10; index += 1) nested = { next: nested };
  expectSnapshotRejection('excessive nesting', { futureOutcome: nested });
}

{
  expectSnapshotRejection('over-limit individual string value', {
    futureOutcome: { value: 'x'.repeat(8193) }
  });
}
{
  expectSnapshotRejection('over-limit cumulative string data', {
    futureOutcome: {
      first: 'a'.repeat(6000),
      second: 'b'.repeat(6000),
      third: 'c'.repeat(6000)
    }
  });
}
{
  const oversizedKey = 'k'.repeat(257);
  expectSnapshotRejection('over-limit property key', {
    futureOutcome: { [oversizedKey]: true }
  });
}

{
  expectSnapshotRejection('nested undefined value', {
    futureOutcome: { amount: undefined }
  });
  for (const [label, value] of [
    ['NaN', NaN],
    ['positive infinity', Infinity],
    ['negative infinity', -Infinity]
  ]) {
    expectSnapshotRejection('non-finite numeric value: ' + label, {
      futureOutcome: { amount: value }
    });
  }
}

// Reflection on a Proxy can execute traps; that behavior cannot be made
// getter-free. A thrown reflection trap must nevertheless collapse to the
// same fixed input error, before any exchange participant mutates.
{
  let reflectionTrapCalls = 0;
  const proxy = new Proxy({}, {
    getPrototypeOf() {
      reflectionTrapCalls += 1;
      throw new Error('caller-controlled prototype trap');
    }
  });
  expectSnapshotRejection('proxy prototype reflection exception', proxy);
  assert.equal(reflectionTrapCalls, 1,
    'prototype reflection traps are not generically suppressible or detectable');
}
{
  let reflectionTrapCalls = 0;
  const proxy = new Proxy({}, {
    ownKeys() {
      reflectionTrapCalls += 1;
      throw new Error('caller-controlled ownKeys trap');
    }
  });
  expectSnapshotRejection('proxy ownKeys reflection exception', proxy);
  assert.equal(reflectionTrapCalls, 1);
}
{
  let reflectionTrapCalls = 0;
  const proxy = new Proxy({ radiantGuardReduction: null }, {
    getOwnPropertyDescriptor(target, key) {
      reflectionTrapCalls += 1;
      throw new Error('caller-controlled descriptor trap');
    }
  });
  expectSnapshotRejection('proxy descriptor reflection exception', proxy);
  assert.equal(reflectionTrapCalls, 1);
}

// A caller-owned Proxy trap can poison the same-realm intrinsics that
// resolveAttack uses immediately after this descriptor snapshot. Reject the
// graph before Array#filter, Object.keys or participant iterators can alter
// outcome validation or combatant selection.
function expectIntrinsicPoisonRejection(label, target, key, makePoison) {
  let poisonCalls = 0;
  const originalDescriptor = Object.getOwnPropertyDescriptor(target, key);
  const replacement = makePoison(() => { poisonCalls += 1; });
  const outcomes = new Proxy({ unsupportedOutcome: { observed: true } }, {
    ownKeys(inner) {
      testObjectDefineProperty(target, key, { ...originalDescriptor, value: replacement });
      return Reflect.ownKeys(inner);
    }
  });
  let result;
  try {
    result = runAttack(outcomes);
  } finally {
    testObjectDefineProperty(target, key, originalDescriptor);
  }
  assert.equal(result.error?.code, 'STRATEGY_RIDER_OUTCOMES_INVALID',
    label + ': a trap that changes same-realm intrinsics must fail closed');
  assert.equal(poisonCalls, 0,
    label + ': no poisoned intrinsic may run after the caller Proxy trap');
  assert.deepEqual([result.attacker, result.defender], result.before,
    label + ': intrinsic tampering must be rejected before combatants mutate');
}

expectIntrinsicPoisonRejection('Array.prototype.filter', Array.prototype, 'filter',
  onCall => function () { onCall(); return []; });
expectIntrinsicPoisonRejection('Array.prototype iterator', Array.prototype, Symbol.iterator,
  onCall => function () { onCall(); return { next: () => ({ done: true }) }; });
expectIntrinsicPoisonRejection('Object.keys', Object, 'keys',
  onCall => function () { onCall(); return []; });
expectIntrinsicPoisonRejection('global TypeError constructor', globalThis, 'TypeError',
  onCall => function () { onCall(); return {}; });
expectIntrinsicPoisonRejection('Object.defineProperty', Object, 'defineProperty',
  onCall => function () { onCall(); return {}; });
expectIntrinsicPoisonRejection('Object.freeze', Object, 'freeze',
  onCall => function (value) { onCall(); return value; });

// The two Engine paths added to this branch deliberately freeze snapshots
// after caller descriptor callbacks. Exercise those exact call sites: the
// original realm Object.freeze is poisoned from a procConfig descriptor trap
// and from a skill-rider descriptor trap. The Engine must use its captured
// intrinsic, then reject the changed realm before either participant mutates.
function expectCapturedFreezeAfterDescriptor(label, buildResult) {
  const originalFreezeDescriptor = testObjectGetOwnPropertyDescriptor(Object, 'freeze');
  let poisonCalls = 0;
  let descriptorTrapCalls = 0;
  let poisonInstalled = false;
  const installPoison = () => {
    if (poisonInstalled) return;
    poisonInstalled = true;
    testObjectDefineProperty(Object, 'freeze', {
      ...originalFreezeDescriptor,
      value() {
        poisonCalls += 1;
        throw new Error('poisoned ambient Object.freeze must never execute');
      }
    });
  };
  let result;
  try {
    result = buildResult(installPoison, () => { descriptorTrapCalls += 1; });
  } finally {
    testObjectDefineProperty(Object, 'freeze', originalFreezeDescriptor);
  }
  assert.ok(result.error, label + ': intrinsic drift must reject the attack');
  assert.equal(result.error.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID',
    label + ': the shared Engine intrinsic guard must report its typed snapshot rejection');
  assert.equal(result.error.reason, 'intrinsic_mutation',
    label + ': the reason must identify the caller-triggered intrinsic replacement');
  assert.equal(poisonInstalled, true,
    label + ': the caller descriptor callback must poison Object.freeze');
  assert.equal(descriptorTrapCalls > 0, true,
    label + ': the intended descriptor callback must be reached');
  assert.equal(poisonCalls, 0,
    label + ': no Engine operation may invoke the poisoned ambient Object.freeze');
  assert.deepEqual([result.attacker, result.defender], result.before,
    label + ': intrinsic mutation must be rejected before participant mutation');
  assert.deepEqual(
    testObjectGetOwnPropertyDescriptor(Object, 'freeze'),
    originalFreezeDescriptor,
    label + ': the original global descriptor is restored exactly'
  );
}

// snapshotStatusProcConfig() projects each proc record and freezes both the
// per-record snapshot and the resulting list after reading event inputs.
{
  expectCapturedFreezeAfterDescriptor('procConfig descriptor Proxy', (installPoison, countTrap) => {
    // Warm the skill catalogue outside the poisoned interval; the assertions
    // below isolate snapshotStatusProcConfig() and its post-callback freeze.
    getSkill('Slash');
    let trapped = false;
    const proc = new Proxy({
      effect: 'poison',
      name: 'Poison',
      chance: 0,
      recipient: 'defender',
      duration: 3
    }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'duration') {
          countTrap();
          if (!trapped) {
            trapped = true;
            installPoison();
          }
        }
        return testObjectGetOwnPropertyDescriptor(target, key);
      }
    });
    return runAttack({}, 'Slash', null, [proc]);
  });
}

// snapshotSkillRiders() freezes the detached rider contract after capturing
// each declared field. The first own-descriptor callback replaces the ambient
// freeze but must not intercept the Engine's final snapshot operation.
{
  expectCapturedFreezeAfterDescriptor('skill-riders descriptor Proxy', (installPoison, countTrap) => {
    // The shared skill-book cache must already be populated so its initial
    // data freeze does not mask the Engine snapshot freeze under test.
    getSkill('Slash');
    let trapped = false;
    const riders = new Proxy({ bonusWhenBuffRemoved: 0.5 }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'noBarBonus') {
          countTrap();
          if (!trapped) {
            trapped = true;
            installPoison();
          }
        }
        return testObjectGetOwnPropertyDescriptor(target, key);
      }
    });
    return runAttack({}, 'Slash', { name: 'Slash', riders });
  });
}

// Caller-owned Proxy traps can add inherited numeric-index setters before
// the snapshotter builds its temporary arrays. Materialization must define
// each own slot explicitly rather than dispatching through Array.prototype.
{
  let poisonCalls = 0;
  const originalZeroDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayLengthDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'length');
  const outcomes = new Proxy({ nestedArray: [1, { flag: true }], unsupportedOutcome: { observed: true } }, {
    ownKeys(target) {
      testObjectDefineProperty(Array.prototype, '0', {
        configurable: true,
        enumerable: false,
        set(_value) { poisonCalls += 1; }
      });
      return Reflect.ownKeys(target);
    }
  });
  let result;
  try {
    result = runAttack(outcomes);
  } finally {
    if (originalZeroDescriptor) {
      testObjectDefineProperty(Array.prototype, '0', originalZeroDescriptor);
    } else {
      delete Array.prototype[0];
    }
    testObjectDefineProperty(Array.prototype, 'length', originalArrayLengthDescriptor);
  }
  assert.equal(result.error?.code, 'STRATEGY_RIDER_OUTCOMES_INVALID',
    'a caller trap that installs an Array.prototype index setter must fail closed');
  assert.equal(poisonCalls, 0,
    'rider snapshot temporary arrays must not dispatch through inherited numeric-index setters');
  assert.deepEqual([result.attacker, result.defender], result.before,
    'an inherited index setter must not mutate combatants during rider snapshotting');
}

// The top-level attack boundary must establish its intrinsic baseline
// before any caller-owned skill/proc callback can run. snapshotSkillOverrides()
// executes before riderOutcomes is snapshotted; a skill Proxy that poisons an
// Array method there must still be rejected before the later rider validator.
{
  let poisonCalls = 0;
  const originalFilterDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'filter');
  const skill = new Proxy({ name: 'Slash' }, {
    ownKeys(target) {
      testObjectDefineProperty(Array.prototype, 'filter', {
        ...originalFilterDescriptor,
        value: function () { poisonCalls += 1; return []; }
      });
      return Reflect.ownKeys(target);
    }
  });
  let result;
  try {
    result = runAttack({}, 'Slash', skill);
  } finally {
    testObjectDefineProperty(Array.prototype, 'filter', originalFilterDescriptor);
  }
  assert.equal(result.error?.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID',
    'the shared attack-snapshot integrity guard rejects a skill Proxy intrinsic mutation before rider snapshotting');
  assert.equal(poisonCalls, 0,
    'no poisoned intrinsic may run after the earlier skill Proxy callback');
  assert.deepEqual([result.attacker, result.defender], result.before,
    'an earlier skill callback must be rejected before combatants mutate');
}

// A skill Proxy can poison Object.defineProperties during descriptor
// inspection. Skill snapshot materialization must use the module-captured
// intrinsic, then the rider boundary must detect the constructor mutation.
{
  let poisonCalls = 0;
  const originalDefinePropertiesDescriptor = Object.getOwnPropertyDescriptor(Object, 'defineProperties');
  const skill = new Proxy({ name: 'Slash' }, {
    ownKeys(target) {
      testObjectDefineProperty(Object, 'defineProperties', {
        ...originalDefinePropertiesDescriptor,
        value: function () { poisonCalls += 1; return {}; }
      });
      return Reflect.ownKeys(target);
    }
  });
  let result;
  try {
    result = runAttack({}, 'Slash', skill);
  } finally {
    testObjectDefineProperty(Object, 'defineProperties', originalDefinePropertiesDescriptor);
  }
  assert.equal(result.error?.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID',
    'the shared attack-snapshot integrity guard rejects skill-constructor intrinsic mutation');
  assert.equal(poisonCalls, 0,
    'the poisoned Object.defineProperties intrinsic must not run during skill snapshot materialization');
  assert.deepEqual([result.attacker, result.defender], result.before,
    'constructor mutation must be rejected before combatants mutate');
}

// The integrity sweep must not call Symbol.prototype.description while
// rendering diagnostic keys: a caller-owned Proxy trap can poison that getter
// before the sweep inspects symbol-keyed intrinsic descriptors.
{
  let poisonCalls = 0;
  const originalDescription = Object.getOwnPropertyDescriptor(Symbol.prototype, 'description');
  const outcomes = new Proxy({ unsupportedOutcome: { observed: true } }, {
    ownKeys(target) {
      testObjectDefineProperty(Symbol.prototype, 'description', {
        ...originalDescription,
        get() {
          poisonCalls += 1;
          return 'caller-controlled-symbol-description';
        }
      });
      return Reflect.ownKeys(target);
    }
  });
  let result;
  try {
    result = runAttack(outcomes);
  } finally {
    testObjectDefineProperty(Symbol.prototype, 'description', originalDescription);
  }
  assert.equal(result.error?.code, 'STRATEGY_RIDER_OUTCOMES_INVALID',
    'a caller trap that replaces Symbol.prototype.description must fail closed');
  assert.equal(poisonCalls, 0,
    'the integrity sweep must not execute the poisoned Symbol.prototype.description getter');
  assert.deepEqual([result.attacker, result.defender], result.before,
    'Symbol prototype mutation must be rejected before combatants mutate');
}

// Deeply frozen ordinary records and arrays are valid snapshot inputs. The
// immutable graph reaches the existing semantic key validator unchanged.
{
  const nestedRows = Object.freeze([Object.freeze({ flag: true })]);
  const nestedOutcome = Object.freeze({ nestedRows });
  const outcomes = Object.freeze({ futureOutcome: nestedOutcome });
  const before = structuredClone(outcomes);
  const result = runAttack(outcomes);
  assert.equal(result.error?.code, 'STRATEGY_RIDER_OUTCOME_UNSUPPORTED',
    'a well-formed frozen graph reaches the existing unsupported-outcome validator');
  assert.deepEqual(outcomes, before,
    'snapshotting leaves caller-owned frozen records and arrays unchanged');
  assert.strictEqual(outcomes.futureOutcome, nestedOutcome);
  assert.strictEqual(outcomes.futureOutcome.nestedRows, nestedRows);
}

{
  expectSnapshotRejection('top-level array', []);
  expectSnapshotRejection('null outcome container', null);
  expectSnapshotRejection('primitive outcome container', 'private-outcome');
}

{
  const outcomes = Object.freeze(Object.create(null));
  const result = runAttack(outcomes);
  assert.equal(result.error, null,
    'a frozen null-prototype own-data record remains a valid empty outcome set');
  assert.ok(result.result.damage.target.dealt > 0,
    'the immutable empty outcome snapshot preserves the ordinary Engine attack path');
}

{
  const result = runAttack({ radiantGuardReduction: { recipientId: 'not-the-actor', reductionPct: 30 } });
  assert.equal(result.error?.code, 'STRATEGY_RADIANT_GUARD_REDUCTION_OUTCOME_UNRESOLVED',
    'valid own-data values continue through the existing semantic outcome validator');
  assert.deepEqual([result.attacker, result.defender], result.before,
    'semantic outcome rejection also remains fail-before-mutation');
}

{
  const result = runAttack({ unknownOutcome: { flag: true } });
  assert.equal(result.error?.code, 'STRATEGY_RIDER_OUTCOME_UNSUPPORTED',
    'a well-formed but unsupported outcome retains the existing unsupported-key disposition');
  assert.deepEqual([result.attacker, result.defender], result.before);
}

// A native adapter may need to project a nested rider outcome (for example,
// Aegis recipients) before calling resolveAttack. Export the same bounded
// snapshotter used by resolveAttack and brand its deeply frozen result so the
// Engine reuses that exact detached graph instead of reflecting the caller's
// Proxy independently a second time.
{
  const snapshotRiderOutcomes = api.engine.snapshotRiderOutcomes;
  assert.equal(typeof snapshotRiderOutcomes, 'function',
    'the Engine must expose its canonical rider-outcome snapshot boundary to adapters');
  const reads = {
    rootOwnKeys: 0, rootDescriptors: 0,
    aegisOwnKeys: 0, aegisDescriptors: 0,
    recipientOwnKeys: 0, recipientDescriptors: 0
  };
  const observe = (value, prefix) => new Proxy(value, {
    ownKeys(target) {
      reads[prefix + 'OwnKeys'] += 1;
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(target, key) {
      reads[prefix + 'Descriptors'] += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const recipientIds = observe(['native-aegis-recipient'], 'recipient');
  const aegisProtection = observe({
    protectorId: 'native-aegis-protector',
    recipientIds
  }, 'aegis');
  const callerOutcomes = observe({ aegisProtection }, 'root');
  const detached = snapshotRiderOutcomes(callerOutcomes);
  assert.deepEqual(detached.aegisProtection.recipientIds, ['native-aegis-recipient']);
  assert.equal(detached.aegisProtection.protectorId, 'native-aegis-protector');
  assert.equal(Object.isFrozen(detached), true);
  assert.equal(Object.isFrozen(detached.aegisProtection), true);
  assert.equal(Object.isFrozen(detached.aegisProtection.recipientIds), true);
  assert.equal(Object.getPrototypeOf(detached), null,
    'the public snapshot must be the Engine-owned null-prototype data projection');
  const readsAfterSnapshot = { ...reads };
  assert.strictEqual(snapshotRiderOutcomes(detached), detached,
    'a previously validated snapshot must be reused by identity');
  assert.deepEqual(reads, readsAfterSnapshot,
    'reusing a branded snapshot must not reflect any caller-owned Proxy again');

  const forged = Object.freeze(Object.assign(Object.create(null), {
    aegisProtection: Object.freeze({
      protectorId: 'native-aegis-protector',
      recipientIds: Object.freeze(['native-aegis-recipient'])
    })
  }));
  const detachedForged = snapshotRiderOutcomes(forged);
  assert.notStrictEqual(detachedForged, forged,
    'a frozen caller object must not forge the private Engine snapshot capability');
  assert.equal(detachedForged.aegisProtection.protectorId, 'native-aegis-protector',
    'unbranded but otherwise valid own-data records retain nested semantic values');
  assert.deepEqual(detachedForged.aegisProtection.recipientIds, ['native-aegis-recipient'],
    'unbranded but otherwise valid own-data records retain nested array contents');
  assert.equal(Object.getPrototypeOf(detachedForged.aegisProtection), null,
    'every copied record is normalized to a null-prototype object');
  assert.equal(Object.isFrozen(detachedForged), true,
    'the canonical snapshot remains immutable regardless of caller input mutability');

  // Dangerous-looking property names are ordinary JSON data keys here. The
  // null-prototype destination plus own defineProperty copies them as data
  // without invoking the legacy __proto__ setter or changing snapshot ancestry.
  const specialKeys = Object.create(null);
  Object.defineProperty(specialKeys, '__proto__', {
    value: { retained: true }, enumerable: true, configurable: true, writable: true
  });
  Object.defineProperty(specialKeys, 'constructor', {
    value: 'observed-constructor-key', enumerable: true, configurable: true, writable: true
  });
  Object.defineProperty(specialKeys, 'prototype', {
    value: ['observed-prototype-key'], enumerable: true, configurable: true, writable: true
  });
  const specialKeySnapshot = snapshotRiderOutcomes(specialKeys);
  assert.equal(Object.getPrototypeOf(specialKeySnapshot), null);
  assert.equal(Object.getOwnPropertyDescriptor(specialKeySnapshot, '__proto__').value.retained, true,
    '__proto__ remains an ordinary own data key, not a prototype mutation');
  assert.equal(Object.getOwnPropertyDescriptor(specialKeySnapshot, 'constructor').value,
    'observed-constructor-key');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(specialKeySnapshot, 'prototype').value,
    ['observed-prototype-key']
  );
  assert.equal(Object.isFrozen(specialKeySnapshot), true);
}

// The Native transition must validate the enclosing action's riderOutcomes
// field before cloning or resolving an attack. A nested Engine snapshot cannot
// protect a caller accessor reached while evaluating action.riderOutcomes.
{
  const nativeTransition = api.nativeTransition.createNativeActionTransition();
  function makeNativeCombatant(id, side) {
    const unit = fighter(id, side);
    Object.assign(unit, {
      petAttackContribution: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      tokens: 0,
      tokensMax: 100
    });
    return unit;
  }
  function makeNativeAttackAction(actorId, targetId, prototype = Object.prototype) {
    return Object.assign(Object.create(prototype), {
      actorId,
      targetId,
      skill: { name: 'Slash', kind: 'atk', family: 'std' },
      turnBonus: 0,
      resourceTransition: null,
      tokenTransition: {
        cost: 0,
        gain: 0,
        max: 100,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      },
      modifiers: {},
      procConfig: [],
      procCatalogComplete: true,
      eventKey: 'native-rider-outcome-own-data-contract'
    });
  }
  function snapshotOwnDescriptorShape(value) {
    if (value === null || typeof value !== 'object') return value;
    const array = Array.isArray(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const output = array ? [] : {};
    for (const key of Reflect.ownKeys(descriptors)) {
      if (array && key === 'length') continue;
      if (typeof key !== 'string') continue;
      const descriptor = descriptors[key];
      if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        output[key] = snapshotOwnDescriptorShape(descriptor.value);
      } else {
        output[key] = { __descriptorShape: 'accessor' };
      }
    }
    return output;
  }

  function snapshotNativeRosterWithoutSourceFieldStates(roster) {
    return roster.map(unit => {
      const descriptors = Object.getOwnPropertyDescriptors(unit);
      const output = Object.create(null);
      for (const key of Reflect.ownKeys(descriptors)) {
        if (key === 'sourceFieldStates' || typeof key !== 'string') continue;
        const descriptor = descriptors[key];
        output[key] = Object.prototype.hasOwnProperty.call(descriptor, 'value')
          ? snapshotOwnDescriptorShape(descriptor.value)
          : { __descriptorShape: 'accessor' };
      }
      return output;
    });
  }

  function assertNativeOutcomeRejected(label, action, expectedReason, getterCount, actor, defender) {
    const roster = [actor, defender];
    const before = snapshotOwnDescriptorShape(roster);
    assert.throws(() => nativeTransition(roster, action, {
      rng: new api.triggers.RandomStream(55814),
      eventKey: 'native-rider-outcome-own-data-contract'
    }), error => error.code === 'STRATEGY_NATIVE_ACTION_RIDER_OUTCOMES_INVALID'
      && error.reason === expectedReason,
    label + ': Native must reject unsafe action outcome bindings before attack resolution');
    assert.equal(getterCount(), 0, label + ': Native must inspect descriptors without invoking getters');
    assert.deepEqual(snapshotOwnDescriptorShape(roster), before,
      label + ': rejected action outcome bindings must not mutate the caller roster');
  }

  function makeStatusTags(unit) {
    return {
      chaosMarks: unit.chaosMarks === 0 ? 'number_zero' : 'number_positive',
      stunTurns: unit.stunTurns === 0 ? 'number_zero' : 'number_positive',
      burnTurns: unit.burnTurns === 0 ? 'number_zero' : 'number_positive',
      burnDamagePenaltyActive: unit.burnDamagePenaltyActive ? 'boolean_true' : 'boolean_false',
      burnActionPending: unit.burnActionPending ? 'boolean_true' : 'boolean_false'
    };
  }
  function assertNativeMechanicRejected(label, roster, action, expectedField, expectedReason, getterCount = () => 0) {
    const before = snapshotOwnDescriptorShape(roster);
    assert.throws(() => nativeTransition(roster, action, {
      rng: new api.triggers.RandomStream(55818),
      eventKey: 'native-mechanic-state-preflight'
    }), error => error.code === 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID'
      && error.field === expectedField && error.reason === expectedReason,
    label + ': Native must reject unknown or incoherent mechanic state before cloning');
    assert.equal(getterCount(), 0, label + ': invalid mechanic descriptors must not execute accessors');
    assert.deepEqual(snapshotOwnDescriptorShape(roster), before,
      label + ': mechanic-state rejection must precede any participant mutation');
  }

  // Source-bound Stun/Burn values are consumed by Native Engine transitions.
  // Validate own typed data and any accompanying R246 knownness sidecar before
  // structuredClone can execute accessors or silently drop inherited fields.
  {
    const actor = makeNativeCombatant('native-mechanic-accessor-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-accessor-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    let getterReads = 0;
    Object.defineProperty(defender, 'stunTurns', {
      configurable: true,
      enumerable: true,
      get() { getterReads += 1; return 0; }
    });
    assertNativeMechanicRejected('Stun own accessor', [actor, defender], action,
      'stunTurns', 'accessor_or_non_enumerable', () => getterReads);
  }

  {
    const actor = makeNativeCombatant('native-mechanic-inherited-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-inherited-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    delete defender.burnTurns;
    let getterReads = 0;
    const prototype = Object.create(Object.getPrototypeOf(defender));
    Object.defineProperty(prototype, 'burnTurns', {
      configurable: true,
      get() { getterReads += 1; return 0; }
    });
    Object.setPrototypeOf(defender, prototype);
    assertNativeMechanicRejected('Burn inherited clock', [actor, defender], action,
      'burnTurns', 'inherited', () => getterReads);
  }

  {
    const actor = makeNativeCombatant('native-mechanic-unknown-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-unknown-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    delete defender.stunTurns;
    const roster = [actor, defender];
    const before = snapshotOwnDescriptorShape(roster);
    assert.throws(() => nativeTransition(roster, action, {
      rng: new api.triggers.RandomStream(55820),
      eventKey: 'native-mechanic-unknown-stun'
    }), error => error.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'missing_own_data',
    'the maintained Engine must fail closed when an attack requires a defender Stun counter that is genuinely unknown');
    assert.equal(Object.prototype.hasOwnProperty.call(defender, 'stunTurns'), false,
      'Native must not materialize an unknown Stun counter as zero');
    assert.deepEqual(snapshotOwnDescriptorShape(roster), before,
      'an unknown Engine-required Stun counter must not mutate the caller roster');
  }

  {
    const actor = makeNativeCombatant('native-mechanic-source-mismatch-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-source-mismatch-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    defender.sourceFieldStates = makeStatusTags(defender);
    defender.stunTurns = 1;
    assertNativeMechanicRejected('R246 Stun source mismatch', [actor, defender], action,
      'stunTurns', 'source_state_mismatch');
  }

  {
    const actor = makeNativeCombatant('native-mechanic-chaos-mismatch-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-chaos-mismatch-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    defender.sourceFieldStates = makeStatusTags(defender);
    defender.chaosMarks = 1;
    assertNativeMechanicRejected('R246 chaos source mismatch', [actor, defender], action,
      'chaosMarks', 'source_state_mismatch');
  }

  {
    const actor = makeNativeCombatant('native-mechanic-sidecar-accessor-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-sidecar-accessor-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    let getterReads = 0;
    const sourceFieldStates = makeStatusTags(defender);
    Object.defineProperty(sourceFieldStates, 'burnActionPending', {
      configurable: true,
      enumerable: true,
      get() { getterReads += 1; return 'boolean_false'; }
    });
    defender.sourceFieldStates = sourceFieldStates;
    assertNativeMechanicRejected('R246 source tag accessor', [actor, defender], action,
      'sourceFieldStates', 'invalid_member', () => getterReads);
  }

  {
    const actor = makeNativeCombatant('native-mechanic-unknown-sidecar-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-unknown-sidecar-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    const roster = [actor, defender];
    const sourceFieldStates = {
      ...makeStatusTags(defender),
      unregisteredSourceTag: 'absent'
    };
    // Establish the no-mutation baseline before adding the descriptor-counting
    // Proxy so test-side reflection does not count as Native consumer activity.
    defender.sourceFieldStates = sourceFieldStates;
    const before = snapshotNativeRosterWithoutSourceFieldStates(roster);
    let descriptorReads = 0;
    let endsWithPoisonCalls = 0;
    let endsWithPoisonInstalled = false;
    const originalEndsWithDescriptor = Object.getOwnPropertyDescriptor(String.prototype, 'endsWith');
    Object.defineProperty(defender, 'sourceFieldStates', {
      value: new Proxy(sourceFieldStates, {
        getOwnPropertyDescriptor(target, key) {
          descriptorReads += 1;
          return Reflect.getOwnPropertyDescriptor(target, key);
        }
      }),
      configurable: true,
      enumerable: true,
      writable: true
    });
    const hostileDefender = new Proxy(defender, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'sourceFieldStates' && !endsWithPoisonInstalled) {
          endsWithPoisonInstalled = true;
          Object.defineProperty(String.prototype, 'endsWith', {
            ...originalEndsWithDescriptor,
            value() {
              endsWithPoisonCalls += 1;
              throw new Error('Native source snapshot must not call page String.prototype.endsWith');
            }
          });
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    try {
      assert.throws(() => nativeTransition([actor, hostileDefender], action, {
        rng: new api.triggers.RandomStream(55819),
        eventKey: 'native-mechanic-unregistered-source-tag'
      }), error => error.code === 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID'
        && error.field === 'sourceFieldStates' && error.reason === 'unknown_member',
      'an unregistered in-cap source tag must be rejected at the Native consumer boundary');
      assert.equal(endsWithPoisonInstalled, true,
        'the caller descriptor trap must poison endsWith before recursive Native snapshot dispatch');
      assert.equal(endsWithPoisonCalls, 0,
        'Native snapshot suffix checks must not dispatch to page String.prototype.endsWith');
      assert.equal(descriptorReads, 0,
        'Native must reject an unregistered tag before per-key descriptor reads');
    } finally {
      Object.defineProperty(String.prototype, 'endsWith', originalEndsWithDescriptor);
    }
    Object.defineProperty(defender, 'sourceFieldStates', {
      value: sourceFieldStates,
      configurable: true,
      enumerable: true,
      writable: true
    });
    assert.deepEqual(snapshotNativeRosterWithoutSourceFieldStates(roster), before,
      'unregistered source-tag rejection must leave the caller roster unchanged');
  }

  // The maintained R244 Native producer can emit exactly 32 tags across the
  // core ledger, Poison/Bleed, Revive, Stun/Burn, Taunt and role-applicable
  // combat-profile fields. The boundary accepts that maximum but rejects a
  // larger ownKeys report before fetching any per-key descriptor.
  {
    const actor = makeNativeCombatant('native-mechanic-max-sidecar-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-max-sidecar-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    const sourceFieldStates = makeStatusTags(defender);
    const r244SourceFieldNames = [
      'hp', 'hp_max', 'shield', 'tokens', 'tokens_max',
      'advanced_resource', 'advanced_resource_max', 'advanced_resource_name',
      'advanced_class_name', 'role',
      'poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns',
      'reviveShieldAmount', 'reviveShieldTurns',
      'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource',
      'attack_core_effective', 'equipment_attack', 'pet_attack_contribution',
      'defense_core_effective', 'equipment_defense',
      'pet_defense_contribution', 'pet_defense_raw_total', 'alive'
    ];
    for (let index = 0; index < r244SourceFieldNames.length; index += 1) {
      sourceFieldStates[r244SourceFieldNames[index]] = 'absent';
    }
    assert.equal(Object.keys(sourceFieldStates).length, 32,
      'the positive boundary canary must use the exact 27 R244 tags outside the five R246 mechanic tags');
    defender.sourceFieldStates = sourceFieldStates;
    const result = nativeTransition([actor, defender], action, {
      rng: new api.triggers.RandomStream(55821),
      eventKey: 'native-mechanic-max-sidecar'
    });
    assert.equal(result.events.length, 1,
      'the exact R244 producer maximum must pass source-field-state validation');
  }

  {
    const actor = makeNativeCombatant('native-mechanic-oversized-sidecar-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-oversized-sidecar-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    const roster = [actor, defender];
    const before = snapshotNativeRosterWithoutSourceFieldStates(roster);
    const oversizedKeys = Array.from({ length: 33 }, (_, index) => 'reported-field-' + index);
    let ownKeysCalls = 0;
    let descriptorReads = 0;
    const sourceFieldStates = new Proxy(Object.create(null), {
      ownKeys() {
        ownKeysCalls += 1;
        return oversizedKeys;
      },
      getOwnPropertyDescriptor() {
        descriptorReads += 1;
        return { configurable: true, enumerable: true, writable: false, value: 'absent' };
      }
    });
    Object.defineProperty(defender, 'sourceFieldStates', {
      value: sourceFieldStates,
      configurable: true,
      enumerable: true,
      writable: true
    });
    assert.throws(() => nativeTransition(roster, action, {
      rng: new api.triggers.RandomStream(55822),
      eventKey: 'native-mechanic-oversized-sidecar'
    }), error => error.code === 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID'
      && error.field === 'sourceFieldStates' && error.reason === 'too_many_members',
    'oversized Proxy ownKeys output must be rejected at the fixed Native consumer boundary');
    assert.equal(ownKeysCalls, 1, 'Native must preflight the key list exactly once');
    assert.equal(descriptorReads, 0,
      'an oversized ownKeys result must be rejected before any per-key descriptor trap');
    assert.strictEqual(defender.sourceFieldStates, sourceFieldStates,
      'the rejected sidecar remains caller-owned and is not replaced or mutated');
    assert.deepEqual(snapshotNativeRosterWithoutSourceFieldStates(roster), before,
      'oversized sidecar rejection must precede any combatant mutation');
  }

  // Bound the outer caller-owned combatant reflection before any
  // per-key descriptor read, independently of the nested 32-key sidecar cap.
  {
    const actor = makeNativeCombatant('native-mechanic-oversized-combatant-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-oversized-combatant-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    const beforeActor = structuredClone(actor);
    let ownKeysCalls = 0;
    let descriptorReads = 0;
    const oversizedActor = new Proxy(actor, {
      ownKeys(target) {
        ownKeysCalls += 1;
        return [
          ...Reflect.ownKeys(target),
          ...Array.from({ length: 129 }, (_, index) => 'native-extra-key-' + index)
        ];
      },
      getOwnPropertyDescriptor(target, key) {
        descriptorReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    assert.throws(() => nativeTransition([oversizedActor, defender], action, {
      rng: new api.triggers.RandomStream(55823),
      eventKey: 'native-mechanic-oversized-combatant'
    }), error => error.code === 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID'
      && error.field === 'roster' && error.reason === 'too_many_members',
    'an oversized outer combatant ownKeys result must fail at the Native boundary');
    assert.equal(ownKeysCalls, 1, 'the outer combatant key list must be captured once');
    assert.equal(descriptorReads, 0,
      'oversized outer combatant keys must be rejected before any descriptor trap');
    assert.deepEqual(actor, beforeActor,
      'outer reflection rejection must precede participant mutation');
  }

  // Plain and null-prototype combatant records remain supported by the
  // bounded field-only descriptor projection.
  {
    const actor = Object.assign(
      Object.create(null),
      makeNativeCombatant('native-mechanic-null-prototype-attacker', 'ally')
    );
    const defender = makeNativeCombatant('native-mechanic-null-prototype-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    const result = nativeTransition([actor, defender], action, {
      rng: new api.triggers.RandomStream(55824),
      eventKey: 'native-mechanic-null-prototype'
    });
    assert.equal(result.events.length, 1,
      'a null-prototype combatant with own mechanic data must remain admissible');
  }

  {
    const actor = makeNativeCombatant('native-mechanic-incoherent-burn-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-incoherent-burn-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    defender.burnTurns = 0;
    defender.burnDamagePenaltyActive = true;
    defender.burnActionPending = false;
    assertNativeMechanicRejected('zero-clock active Burn penalty', [actor, defender], action,
      'burnDamagePenaltyActive', 'inconsistent_burn_lifecycle_tuple');
  }

  {
    const actor = makeNativeCombatant('native-mechanic-pending-long-attacker', 'ally');
    const defender = makeNativeCombatant('native-mechanic-pending-long-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    defender.burnTurns = 2;
    defender.burnDamagePenaltyActive = true;
    defender.burnActionPending = true;
    assertNativeMechanicRejected('pending Burn with multiple turns remaining',
      [actor, defender], action, 'burnActionPending', 'inconsistent_burn_lifecycle_tuple');
  }

  // These Engine-valid Burn states must remain admissible: a zero-clock
  // pending final action (penalty already cleared), a live penalty with a
  // pending final action, and a cleansed positive clock.
  for (const [label, state] of [
    ['terminal-pending', { burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: true }],
    ['live-pending', { burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: true }],
    ['cleansed-clock', { burnTurns: 2, burnDamagePenaltyActive: false, burnActionPending: false }]
  ]) {
    const actor = makeNativeCombatant('native-mechanic-valid-attacker-' + label, 'ally');
    const defender = makeNativeCombatant('native-mechanic-valid-defender-' + label, 'enemy');
    Object.assign(defender, state);
    const action = makeNativeAttackAction(actor.id, defender.id);
    const result = nativeTransition([actor, defender], action, {
      rng: new api.triggers.RandomStream(55819),
      eventKey: 'native-mechanic-valid-' + label
    });
    assert.equal(result.events.length, 1, label + ': valid Engine Burn state must continue through Native');
  }


  {
    const actor = makeNativeCombatant('native-rider-accessor-attacker', 'ally');
    const defender = makeNativeCombatant('native-rider-accessor-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    let getterReads = 0;
    Object.defineProperty(action, 'riderOutcomes', {
      enumerable: true,
      configurable: true,
      get() {
        getterReads += 1;
        actor.shield = 9000;
        return {};
      }
    });
    assertNativeOutcomeRejected('own action accessor', action, 'own_accessor',
      () => getterReads, actor, defender);
  }

  {
    const actor = makeNativeCombatant('native-rider-inherited-attacker', 'ally');
    const defender = makeNativeCombatant('native-rider-inherited-defender', 'enemy');
    let getterReads = 0;
    const prototype = {};
    Object.defineProperty(prototype, 'riderOutcomes', {
      configurable: true,
      get() {
        getterReads += 1;
        actor.shield = 9000;
        return {};
      }
    });
    const action = makeNativeAttackAction(actor.id, defender.id, prototype);
    assertNativeOutcomeRejected('inherited action accessor', action, 'inherited',
      () => getterReads, actor, defender);
  }

  {
    const actor = makeNativeCombatant('native-rider-valid-attacker', 'ally');
    const defender = makeNativeCombatant('native-rider-valid-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    Object.defineProperty(action, 'riderOutcomes', {
      value: Object.freeze({}),
      enumerable: true,
      configurable: false,
      writable: false
    });
    const result = nativeTransition([actor, defender], action, {
      rng: new api.triggers.RandomStream(55815),
      eventKey: 'native-rider-outcome-own-data-contract'
    });
    assert.equal(result.events.length, 1);
    assert.equal(result.events[0].type, 'action_resolved',
      'an own-data outcome record continues through the maintained Native attack path');
    assert.equal(result.events[0].skill, 'Slash');
    assert.equal(result.events[0].targetId, defender.id);
    assert.equal(result.afterState.length, 2,
      'the ordinary Native attack path returns the full detached roster');
  }

  // Aegis consumes one Engine-branded graph for both participant projection
  // and attack resolution. A stateful descriptor Proxy changes the recipient
  // ID on repeated reads, so any second reflection must be observable here.
  {
    const actor = makeNativeCombatant('native-aegis-protector', 'ally');
    const recipientA = makeNativeCombatant('native-aegis-recipient-a', 'ally');
    const recipientB = makeNativeCombatant('native-aegis-recipient-b', 'ally');
    const defender = makeNativeCombatant('native-aegis-defender', 'enemy');
    const roster = [actor, recipientA, recipientB, defender];
    for (const [unit, position] of [
      [actor, 1], [recipientA, 2], [recipientB, 3], [defender, 1]
    ]) {
      Object.assign(unit, {
        class: 'Paladin',
        position,
        resource: 0,
        resourceMax: 100,
        advancedResourceName: 'Oath',
        aegisProtections: []
      });
    }
    actor.tokens = 100;
    actor.tokensMax = 100;
    const action = makeNativeAttackAction(actor.id, defender.id);
    action.skill = getSkill('Aegis Intervention');
    action.turnBonus = 1;
    action.tokenTransition = {
      cost: 6, gain: 0, max: 100,
      costPhase: 'before_action', gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    };
    action.resourceTransition = {
      gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
    };
    let recipientSlotDescriptorReads = 0;
    const recipientIds = new Proxy([recipientA.id], {
      getOwnPropertyDescriptor(target, key) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        if (key !== '0' || !descriptor) return descriptor;
        recipientSlotDescriptorReads += 1;
        return {
          ...descriptor,
          value: recipientSlotDescriptorReads === 1 ? recipientA.id : recipientB.id
        };
      }
    });
    action.riderOutcomes = { aegisProtection: { recipientIds } };
    const before = structuredClone(roster);
    const nativeResult = nativeTransition(roster, action, {
      rng: new api.triggers.RandomStream(55816),
      eventKey: 'native-aegis-single-rider-snapshot'
    });
    assert.equal(recipientSlotDescriptorReads, 1,
      'Native and the Engine must never reread a caller-owned recipient slot');
    const afterById = new Map(nativeResult.afterState.map(unit => [String(unit.id), unit]));
    assert.equal(afterById.get(recipientA.id).aegisProtections.length, 1,
      'Aegis participant projection and Engine resolution must use the same first snapshot recipient');
    assert.equal(afterById.get(recipientB.id).aegisProtections.length, 0,
      'a later stateful descriptor value must not redirect the Engine outcome');
    assert.deepEqual(roster, before,
      'the single-snapshot Native path mutates only its detached committed roster');
  }

  // Throwing nested Proxy reflection is normalized at the Engine boundary,
  // before Native clones or mutates the source roster.
  {
    const actor = makeNativeCombatant('native-aegis-throwing-protector', 'ally');
    const defender = makeNativeCombatant('native-aegis-throwing-defender', 'enemy');
    const action = makeNativeAttackAction(actor.id, defender.id);
    let nestedDescriptorTrapCalls = 0;
    const throwingAegis = new Proxy({ recipientIds: ['native-aegis-recipient'] }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'recipientIds') {
          nestedDescriptorTrapCalls += 1;
          throw new Error('caller-controlled nested rider descriptor trap');
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    action.riderOutcomes = { aegisProtection: throwingAegis };
    const roster = [actor, defender];
    const before = structuredClone(roster);
    assert.throws(() => nativeTransition(roster, action, {
      rng: new api.triggers.RandomStream(55817),
      eventKey: 'native-rider-outcome-nested-proxy-rejection'
    }), error => error.code === 'STRATEGY_RIDER_OUTCOMES_INVALID'
      && error.message === 'riderOutcomes must be a bounded JSON-like own-data record/array graph',
    'a throwing nested descriptor Proxy must use the Engine-owned stable rejection boundary');
    assert.equal(nestedDescriptorTrapCalls, 1,
      'Native must reflect the nested caller-owned descriptor only inside the Engine snapshot');
    assert.deepEqual(roster, before,
      'a nested rider outcome reflection failure must occur before any caller roster mutation');
  }
}

// Focus scaling consumes the numeric resource value in two separate crit
// channels. Bind that value to the explicit Focus identity before the Engine
// uses it; a different or unknown resource must not be treated as Focus.
function runFocusScalingAttack(resourceNameFields) {
  const attacker = fighter('deadeye-focus-attacker', 'ally');
  const defender = fighter('deadeye-focus-defender', 'enemy');
  Object.assign(attacker, {
    class: 'Archer',
    resource: 50,
    resourceMax: 100,
    critChance: 0,
    critMultiplier: 1
  }, resourceNameFields);
  const before = structuredClone([attacker, defender]);
  try {
    const result = api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Deadeye Release' },
      eventKey: 'deadeye-focus-resource-identity',
      rng: new api.triggers.RandomStream(87534),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
    return { attacker, defender, before, result, error: null };
  } catch (error) {
    return { attacker, defender, before, result: null, error };
  }
}

{
  const focus = runFocusScalingAttack({ advancedResourceName: 'Focus' });
  assert.equal(focus.error, null,
    'the documented Deadeye Release/Focus pair remains resolvable');
  assert.ok(focus.result, 'the Focus-scaled attack returns a deterministic Engine result');
}
for (const resourceName of ['Rage', 'Grace', 'Zeal']) {
  const wrongResource = runFocusScalingAttack({ advancedResourceName: resourceName });
  assert.equal(wrongResource.error?.code, 'STRATEGY_SKILL_RIDER_RESOURCE_MISMATCH',
    resourceName + ' must not drive the Focus-scaled crit formula');
  assert.deepEqual([wrongResource.attacker, wrongResource.defender], wrongResource.before,
    'a resource identity mismatch rejects before any exchange mutation');
}
{
  const unknownResource = runFocusScalingAttack({});
  assert.equal(unknownResource.error?.code, 'RESOURCE_STATE_UNKNOWN',
    'a numeric balance without an explicit resource name is not Focus evidence');
  assert.deepEqual([unknownResource.attacker, unknownResource.defender], unknownResource.before,
    'missing resource identity rejects before any exchange mutation');
}
{
  const conflictingAliases = runFocusScalingAttack({
    advancedResourceName: 'Focus',
    advanced_resource_name: 'Rage'
  });
  assert.equal(conflictingAliases.error?.code, 'RESOURCE_STATE_ALIAS_CONFLICT',
    'conflicting resource-name aliases cannot be resolved by precedence');
  assert.deepEqual([conflictingAliases.attacker, conflictingAliases.defender], conflictingAliases.before,
    'conflicting aliases reject before any exchange mutation');
}

// The Engine's initial detached attacker probe must not combine the old Focus
// descriptor with a later Rage meter. The second read of the original actor's
// resource descriptor happens in the combined identity+meter helper; mutate
// the backing actor at that boundary so read-set revalidation must reject it.
{
  const attacker = fighter('deadeye-focus-resource-readset-race', 'ally');
  Object.assign(attacker, {
    class: 'Archer',
    resource: 50,
    resourceMax: 100,
    advancedResourceName: 'Focus',
    critChance: 0,
    critMultiplier: 1
  });
  const defender = fighter('deadeye-focus-resource-readset-race-target', 'enemy');
  const before = structuredClone([attacker, defender]);
  let resourceDescriptorReads = 0;
  let changedIdentity = false;
  const proxiedAttacker = new Proxy(attacker, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'resource') {
        resourceDescriptorReads += 1;
        if (resourceDescriptorReads === 2) {
          changedIdentity = true;
          const nameDescriptor = Reflect.getOwnPropertyDescriptor(target, 'advancedResourceName');
          Reflect.defineProperty(target, 'advancedResourceName', { ...nameDescriptor, value: 'Rage' });
          const resourceDescriptor = Reflect.getOwnPropertyDescriptor(target, 'resource');
          Reflect.defineProperty(target, 'resource', { ...resourceDescriptor, value: 100 });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let failure = null;
  try {
    api.engine.resolveAttack({
      attacker: proxiedAttacker,
      defender,
      skill: { name: 'Deadeye Release' },
      eventKey: 'deadeye-focus-resource-readset-race',
      rng: new api.triggers.RandomStream(87536),
      procConfig: [],
      combatants: [proxiedAttacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } catch (error) {
    failure = error;
  } finally {
    // Restore the test's simulated page-side change before checking that the
    // Engine itself did not mutate either participant.
    attacker.advancedResourceName = 'Focus';
    attacker.resource = 50;
  }
  assert.equal(changedIdentity, true,
    'the source Proxy must change resource identity during the combined numeric descriptor read');
  assert.equal(failure?.code, 'RESOURCE_STATE_UNKNOWN',
    'an identity change during original-attacker snapshotting must reject Focus scaling');
  assert.deepEqual([attacker, defender], before,
    'a mixed Focus/Rage descriptor snapshot must fail before participant mutation');
}

// A caller-controlled skill descriptor callback can poison inherited Error
// metadata setters before the later Focus identity rejection. Both known-wrong
// and unavailable resource names must keep their typed diagnostics as own data.
function runFocusScalingAttackAfterPoisonedErrorPrototype(resourceNameFields) {
  const attacker = fighter('deadeye-focus-poisoned-error-attacker', 'ally');
  const defender = fighter('deadeye-focus-poisoned-error-defender', 'enemy');
  Object.assign(attacker, {
    class: 'Archer',
    resource: 50,
    resourceMax: 100,
    critChance: 0,
    critMultiplier: 1
  }, resourceNameFields);
  const before = structuredClone([attacker, defender]);
  const fields = ['code', 'skill', 'resourceName', 'unknownFields'];
  const originalDescriptors = Object.create(null);
  const setterCalls = { code: 0, skill: 0, resourceName: 0, unknownFields: 0 };
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  let poisoned = false;
  let failure = null;
  const skillTarget = { name: 'Deadeye Release' };
  const poisonErrorPrototype = () => {
    if (poisoned) return;
    poisoned = true;
    for (const field of fields) {
      originalDescriptors[field] = nativeGetOwn(Error.prototype, field);
      testObjectDefineProperty(Error.prototype, field, {
        configurable: true,
        set() { setterCalls[field] += 1; }
      });
    }
  };
  const hostileSkill = new Proxy(skillTarget, {
    ownKeys(target) {
      poisonErrorPrototype();
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(target, key) {
      poisonErrorPrototype();
      return nativeGetOwn(target, key);
    }
  });
  try {
    api.engine.resolveAttack({
      attacker,
      defender,
      skill: hostileSkill,
      eventKey: 'deadeye-focus-poisoned-error-metadata',
      rng: new api.triggers.RandomStream(87535),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } catch (error) {
    failure = error;
  } finally {
    for (const field of fields) {
      const descriptor = originalDescriptors[field];
      if (descriptor) testObjectDefineProperty(Error.prototype, field, descriptor);
      else delete Error.prototype[field];
    }
  }
  assert.equal(poisoned, true,
    'the skill own-descriptor snapshot must poison inherited Error metadata before Focus validation');
  assert.deepEqual(setterCalls, {
    code: 0, skill: 0, resourceName: 0, unknownFields: 0
  }, 'Focus validation must not assign diagnostics through caller-installed inherited setters');
  assert.deepEqual([attacker, defender], before,
    'the resource-identity rejection must occur before any exchange participant mutates');
  return failure;
}

{
  const wrong = runFocusScalingAttackAfterPoisonedErrorPrototype({
    advancedResourceName: 'Rage'
  });
  assert.ok(wrong instanceof TypeError);
  assert.equal(wrong.code, 'STRATEGY_SKILL_RIDER_RESOURCE_MISMATCH');
  assert.equal(wrong.skill, 'Deadeye Release');
  assert.equal(wrong.resourceName, 'Rage');
  for (const field of ['code', 'skill', 'resourceName']) {
    const descriptor = Object.getOwnPropertyDescriptor(wrong, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'Focus mismatch ' + field + ' must be own data');
    assert.equal(descriptor.value, wrong[field]);
  }
}

{
  const unknown = runFocusScalingAttackAfterPoisonedErrorPrototype({});
  assert.ok(unknown instanceof RangeError);
  assert.equal(unknown.code, 'RESOURCE_STATE_UNKNOWN');
  const codeDescriptor = Object.getOwnPropertyDescriptor(unknown, 'code');
  const fieldsDescriptor = Object.getOwnPropertyDescriptor(unknown, 'unknownFields');
  assert.ok(codeDescriptor && Object.prototype.hasOwnProperty.call(codeDescriptor, 'value'),
    'unknown resource code must remain own data after skill descriptor callbacks');
  assert.ok(fieldsDescriptor && Object.prototype.hasOwnProperty.call(fieldsDescriptor, 'value'),
    'unknown resource fields must remain own data after skill descriptor callbacks');
  assert.deepEqual(unknown.unknownFields, ['advancedResourceName'],
    'an entirely absent identity reports the canonical resource-name input as unknown');
}

// A successful identity-dependent action must also use the numeric value
// from the same original-actor snapshot as the Focus name. Change the actor's
// meter after the detached probe has captured 50 but during the caller-owned
// skill descriptor snapshot; the result must match a normal 75-point Focus
// attack, proving the crit channels do not consume the stale probe value.
{
  const eventKey = 'deadeye-focus-atomic-meter-value';
  const seed = 87537;
  function resolveDeadeye(resource, skill = { name: 'Deadeye Release' }) {
    const attacker = fighter('deadeye-focus-atomic-value-attacker', 'ally');
    Object.assign(attacker, {
      class: 'Archer',
      resource,
      resourceMax: 100,
      advancedResourceName: 'Focus',
      critChance: 0,
      critMultiplier: 1
    });
    const defender = fighter('deadeye-focus-atomic-value-defender', 'enemy');
    const result = api.engine.resolveAttack({
      attacker,
      defender,
      skill,
      eventKey,
      rng: new api.triggers.RandomStream(seed),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
    return { result, attacker, defender };
  }

  const expected = resolveDeadeye(75);
  const attacker = fighter('deadeye-focus-atomic-value-attacker', 'ally');
  Object.assign(attacker, {
    class: 'Archer',
    resource: 50,
    resourceMax: 100,
    advancedResourceName: 'Focus',
    critChance: 0,
    critMultiplier: 1
  });
  let changedAfterProbe = false;
  const skillTarget = { name: 'Deadeye Release' };
  const skillProxy = new Proxy(skillTarget, {
    ownKeys(target) {
      assert.equal(attacker.resource, 50,
        'the detached probe is built before the skill own-key snapshot callback changes the source meter');
      attacker.resource = 75;
      changedAfterProbe = true;
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(target, key) {
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const defender = fighter('deadeye-focus-atomic-value-defender', 'enemy');
  const actualResult = api.engine.resolveAttack({
    attacker,
    defender,
    skill: skillProxy,
    eventKey,
    rng: new api.triggers.RandomStream(seed),
    procConfig: [],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(changedAfterProbe, true,
    'the skill descriptor callback must change Focus from 50 to 75 after the detached probe is captured');
  assert.equal(attacker.resource, 75);
  assert.deepEqual(actualResult.damage, expected.result.damage,
    'both Focus crit channels must use the atomic 75-point meter, not stale attackerProbe.resource=50');
}


{
  const attacker = fighter('intrinsic-poison-attacker', 'ally');
  const defender = fighter('intrinsic-poison-defender', 'enemy');
  const originalDefineProperty = Object.getOwnPropertyDescriptor(Object, 'defineProperty');
  let descriptorTrapCalls = 0;
  let poisonedDefinePropertyCalls = 0;
  const attackerProxy = new Proxy(attacker, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'id' && descriptorTrapCalls === 0) {
        descriptorTrapCalls += 1;
        testObjectDefineProperty(Object, 'defineProperty', {
          value: function (...args) {
            poisonedDefinePropertyCalls += 1;
            return Reflect.apply(originalDefineProperty.value, Object, args);
          },
          enumerable: originalDefineProperty.enumerable,
          writable: true,
          configurable: originalDefineProperty.configurable
        });
      }
      return descriptor;
    }
  });
  const before = structuredClone([attacker, defender]);
  let thrown = null;
  try {
    api.engine.resolveAttack({
      attacker: attackerProxy, defender, skill: { name: 'Slash' },
      eventKey: 'attack-snapshot-intrinsic-poison',
      rng: new api.triggers.RandomStream(55482),
      procConfig: [], combatants: [attacker, defender],
      resourceTransition: null, riderOutcomes: {}
    });
  } catch (error) {
    thrown = error;
  } finally {
    testObjectDefineProperty(Object, 'defineProperty', originalDefineProperty);
  }
  assert.ok(thrown, 'an attacker Proxy that mutates Object.defineProperty must be rejected');
  assert.equal(thrown.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
  assert.equal(thrown.field, 'combatant');
  assert.equal(thrown.reason, 'intrinsic_mutation');
  assert.equal(descriptorTrapCalls, 1);
  assert.equal(poisonedDefinePropertyCalls, 0,
    'combatant snapshot publication must use the captured Object.defineProperty');
  assert.deepEqual([attacker, defender], before,
    'intrinsic mutation rejection must happen before either combatant is mutated');
}

{
  const attacker = fighter('effect-array-poison-attacker', 'ally');
  const defender = fighter('effect-array-poison-defender', 'enemy');
  const originalIndexZero = testObjectGetOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayLength = testObjectGetOwnPropertyDescriptor(Array.prototype, 'length');
  let descriptorTrapCalls = 0;
  let inheritedSetterCalls = 0;
  const effects = new Proxy([{ key: 'proof', turns: 1, multiplier: 1 }], {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === '0' && descriptorTrapCalls === 0) {
        descriptorTrapCalls += 1;
        testObjectDefineProperty(Array.prototype, '0', {
          set() { inheritedSetterCalls += 1; },
          enumerable: false,
          configurable: true
        });
      }
      return descriptor;
    }
  });
  attacker.effects = effects;
  let thrown = null;
  try {
    api.engine.resolveAttack({
      attacker, defender, skill: { name: 'Runebound Slash' },
      eventKey: 'attack-effect-array-intrinsic-poison',
      rng: new api.triggers.RandomStream(55483),
      procConfig: [], combatants: [attacker, defender],
      resourceTransition: null, riderOutcomes: {}
    });
  } catch (error) {
    thrown = error;
  } finally {
    if (originalIndexZero) testObjectDefineProperty(Array.prototype, '0', originalIndexZero);
    else delete Array.prototype[0];
    testObjectDefineProperty(Array.prototype, 'length', originalArrayLength);
  }
  assert.deepEqual(
    testObjectGetOwnPropertyDescriptor(Array.prototype, 'length'),
    originalArrayLength,
    'effect-array Proxy cleanup must restore the exact Array.prototype length descriptor'
  );
  assert.ok(thrown, 'an effect-array Proxy that mutates Array.prototype must be rejected');
  assert.equal(thrown.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
  assert.equal(thrown.reason, 'intrinsic_mutation');
  assert.equal(descriptorTrapCalls, 1);
  assert.equal(inheritedSetterCalls, 0,
    'detached effect row publication must not invoke a poisoned inherited array-index setter');
}



function assertAegisRowSnapshotIntrinsicMutation(ledgerOwner) {
  const attacker = fighter('aegis-row-intrinsic-poison-attacker-' + ledgerOwner, 'ally');
  const defender = fighter('aegis-row-intrinsic-poison-defender-' + ledgerOwner, 'enemy');
  const ownerUnit = ledgerOwner === 'attacker' ? attacker : defender;
  // Exercise the full attacker formula snapshot on both variants. An ordinary
  // Warrior Slash does not include aegisProtections in ATTACKER_PROBE_FIELDS
  // and would never reach the intended attacker/defender ledger boundary.
  Object.assign(attacker, {
    class: 'Magic Knight',
    advancedResourceName: 'Runic Energy',
    resource: 100,
    resourceMax: 100
  });
  const originalIndexZero =
    testObjectGetOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayLength =
    testObjectGetOwnPropertyDescriptor(Array.prototype, 'length');
  let sourceDescriptorReads = 0;
  let inheritedSetterCalls = 0;
  const poisonedIndexZeroSetter = function () {
    inheritedSetterCalls += 1;
  };
  const sourceRow = new Proxy({
    protectorId: 'aegis-row-intrinsic-poison-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: null
  }, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'source') {
        sourceDescriptorReads += 1;
        // The canonical ledger validator reads this once; the subsequent
        // detached attack snapshot reads it again. Poison the inherited
        // array-index setter during the latter caller-controlled callback.
        if (sourceDescriptorReads === 2) {
          testObjectDefineProperty(Array.prototype, '0', {
            set: poisonedIndexZeroSetter,
            enumerable: false,
            configurable: true
          });
        }
      }
      return descriptor;
    }
  });
  ownerUnit.aegisProtections = [sourceRow];
  assert.equal(sourceDescriptorReads, 0,
    ledgerOwner + ': fixture setup must not invoke the caller-owned Aegis row descriptor trap');
  const before = {
    hp: attacker.hp, shield: attacker.shield,
    resource: attacker.resource, tokens: attacker.tokens,
    defenderHp: defender.hp, defenderShield: defender.shield
  };
  let thrown = null;
  let indexZeroDescriptorAtFailure = null;
  try {
    api.engine.resolveAttack({
      attacker, defender, skill: { name: 'Runebound Slash' },
      eventKey: 'attack-aegis-row-intrinsic-poison-' + ledgerOwner,
      rng: new api.triggers.RandomStream(55484),
      procConfig: [], combatants: [attacker, defender],
      resourceTransition: null, riderOutcomes: {}
    });
  } catch (error) {
    thrown = error;
    indexZeroDescriptorAtFailure =
      testObjectGetOwnPropertyDescriptor(Array.prototype, '0');
  } finally {
    if (originalIndexZero) testObjectDefineProperty(Array.prototype, '0', originalIndexZero);
    else delete Array.prototype[0];
    testObjectDefineProperty(Array.prototype, 'length', originalArrayLength);
  }
  assert.deepEqual(
    testObjectGetOwnPropertyDescriptor(Array.prototype, 'length'),
    originalArrayLength,
    ledgerOwner + ': Aegis Proxy cleanup must restore the exact Array.prototype length descriptor'
  );

  // Assert the typed integrity boundary first. If another preflight rejects
  // before the Proxy callback, its actual code/field/stack remains visible
  // instead of being hidden by a secondary zero-callback assertion.
  assert.ok(thrown,
    ledgerOwner + ': an Aegis row Proxy that mutates Array.prototype must be rejected');
  assert.equal(thrown.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID',
    ledgerOwner + ': rejection must use the Aegis snapshot integrity code; stack: '
      + String(thrown.stack));
  assert.equal(thrown.field, 'aegisProtections',
    ledgerOwner + ': mutation must reject at the Aegis row boundary; stack: '
      + String(thrown.stack) + '; integrityDetail='
      + String(thrown.integrityDetail) + '; sourceDescriptorReads='
      + String(sourceDescriptorReads) + '; inheritedSetterCalls='
      + String(inheritedSetterCalls) + '; poisonedDescriptorObserved='
      + String(indexZeroDescriptorAtFailure?.set === poisonedIndexZeroSetter));
  assert.equal(thrown.reason, 'intrinsic_mutation',
    ledgerOwner + ': rejection must identify the poisoned intrinsic; stack: '
      + String(thrown.stack));

  assert.equal(sourceDescriptorReads, 2,
    ledgerOwner + ': the intended caller Proxy callback must execute twice; reads='
      + String(sourceDescriptorReads) + '; inheritedSetterCalls=' + String(inheritedSetterCalls)
      + '; thrown=' + String(thrown && thrown.stack));
  assert.equal(indexZeroDescriptorAtFailure?.set, poisonedIndexZeroSetter,
    ledgerOwner + ': the test must observe its exact poisoned Array.prototype[0] setter at failure');
  assert.equal(inheritedSetterCalls, 0,
    ledgerOwner + ': Aegis row snapshot publication must bypass the inherited index setter');
  assert.deepEqual({
    hp: attacker.hp, shield: attacker.shield,
    resource: attacker.resource, tokens: attacker.tokens,
    defenderHp: defender.hp, defenderShield: defender.shield
  }, before, ledgerOwner + ': integrity rejection must happen before either combatant mutates');
  assert.strictEqual(ownerUnit.aegisProtections[0], sourceRow,
    ledgerOwner + ': the caller-owned Aegis ledger row must remain installed and unmodified');
}

assertAegisRowSnapshotIntrinsicMutation('attacker');
assertAegisRowSnapshotIntrinsicMutation('defender');

// Caller-owned Aegis combatants must be fully detached from own-data
// descriptors before the generic clone. A sibling getter can otherwise run
// after the focused Aegis preflight and mutate the ledger the preview consumes.
{
  const attacker = { ...fighter('aegis-sibling-accessor-attacker', 'ally') };
  const defender = fighter('aegis-sibling-accessor-defender', 'enemy');
  delete attacker.aegisProtections;
  attacker.aegisProtections = [{
    protectorId: 'aegis-sibling-accessor-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: null
  }];
  const originalLedger = structuredClone(attacker.aegisProtections);
  let getterCalls = 0;
  // Rebuild the property after the accessor so structuredClone on the old
  // implementation would reach the getter before serializing the ledger.
  const ledger = attacker.aegisProtections;
  delete attacker.aegisProtections;
  Object.defineProperty(attacker, 'snapshotMutation', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      ledger[0].actionsRemaining = 0;
      return true;
    }
  });
  Object.defineProperty(attacker, 'aegisProtections', {
    value: ledger, enumerable: true, writable: true, configurable: true
  });

  const beforeParticipants = {
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  };
  let failure = null;
  try {
    api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'aegis-sibling-accessor-mutation',
      rng: new api.triggers.RandomStream(55485),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, 'caller-owned accessor fields must reject before generic cloning');
  assert.equal(failure.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
  assert.equal(failure.reason, 'own_accessor');
  assert.equal(getterCalls, 0,
    'a sibling getter must not run after the Aegis ledger has been snapshotted');
  assert.deepEqual(attacker.aegisProtections, originalLedger,
    'the caller-owned Aegis ledger must remain unchanged by preview construction');
  assert.deepEqual({
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  }, beforeParticipants, 'rejected snapshot construction must precede combatant mutation');
}

// The bounded recursive snapshot must also reject nested getters. A
// descriptor-clean top-level field is not permission for structuredClone to
// execute an accessor several levels inside its value.
{
  const attacker = { ...fighter('aegis-nested-accessor-attacker', 'ally') };
  attacker.aegisProtections = [{
    protectorId: 'aegis-nested-accessor-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: null
  }];
  const defender = fighter('aegis-nested-accessor-defender', 'enemy');
  let nestedGetterCalls = 0;
  const nested = { ordinary: true };
  Object.defineProperty(nested, 'privateNestedValue', {
    enumerable: true,
    configurable: true,
    get() {
      nestedGetterCalls += 1;
      attacker.aegisProtections[0].actionsRemaining = 0;
      return 'must-not-be-read';
    }
  });
  attacker.nestedEvidence = nested;
  const originalLedger = structuredClone(attacker.aegisProtections);
  const before = {
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  };
  let failure = null;
  try {
    api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'aegis-nested-accessor-mutation',
      rng: new api.triggers.RandomStream(55486),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, 'nested caller-owned accessors must reject before generic cloning');
  assert.equal(failure.code, 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED');
  assert.equal(failure.reason, 'accessor');
  assert.equal(nestedGetterCalls, 0,
    'the bounded graph snapshot must reject without invoking nested caller getters');
  assert.deepEqual(attacker.aegisProtections, originalLedger,
    'nested getter rejection must preserve the caller-owned Aegis ledger');
  assert.deepEqual({
    attackerHp: attacker.hp,
    attackerShield: attacker.shield,
    defenderHp: defender.hp,
    defenderShield: defender.shield
  }, before, 'nested getter rejection must precede combatant mutation');
}


// Truthy non-array effect/target-mark containers must not reach the helpers'
// direct .filter()/.some() calls or a secondary graph clone. Keep each
// combatant ordinary/cloneable and put the hostile method on the nested
// caller-owned value that the attack snapshot must validate.
{
  const cases = [
    { field: 'effects', method: 'filter' },
    { field: 'targetMarks', method: 'some' }
  ];
  for (const item of cases) {
    const attacker = fighter('invalid-' + item.field + '-attacker', 'ally');
    const defender = fighter('invalid-' + item.field + '-defender', 'enemy');
    let hostileMethodCalls = 0;
    const malformedContainer = Object.create(null);
    testObjectDefineProperty(malformedContainer, item.method, {
      value() {
        hostileMethodCalls += 1;
        return [];
      },
      enumerable: true,
      writable: false,
      configurable: false
    });
    attacker[item.field] = malformedContainer;
    const before = {
      attackerHp: attacker.hp,
      attackerShield: attacker.shield,
      defenderHp: defender.hp,
      defenderShield: defender.shield
    };
    let failure = null;
    try {
      api.engine.resolveAttack({
        attacker,
        defender,
        skill: { name: 'Slash' },
        eventKey: 'invalid-' + item.field + '-container',
        rng: new api.triggers.RandomStream(55496),
        procConfig: [],
        combatants: [attacker, defender],
        resourceTransition: null,
        riderOutcomes: {}
      });
    } catch (error) {
      failure = error;
    }
    assert.ok(failure, item.field + ': truthy non-array containers must be rejected');
    assert.equal(failure.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
    assert.equal(failure.field, item.field);
    assert.equal(failure.reason, 'invalid_array_type');
    assert.equal(hostileMethodCalls, 0,
      item.field + ': caller-provided array-like methods must never execute');
    assert.deepEqual({
      attackerHp: attacker.hp,
      attackerShield: attacker.shield,
      defenderHp: defender.hp,
      defenderShield: defender.shield
    }, before, item.field + ': invalid container rejection precedes participant mutation');
  }
}


// The top-level combatant descriptors form one read set too. A later
// descriptor callback must not replace an earlier valid effects/targetMarks
// value after its nested array has already been detached.
{
  const attacker = fighter('top-level-read-set-attacker', 'ally');
  const rawDefender = fighter('top-level-read-set-defender', 'enemy');
  Object.defineProperty(rawDefender, 'effects', {
    value: [], enumerable: true, writable: true, configurable: true
  });
  const before = structuredClone([attacker, rawDefender]);
  const substituteEffects = [{ key: 'attack_core', turns: 2, multiplier: 0.5 }];
  let laterFieldCallback = false;
  const defender = new Proxy(rawDefender, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'burnActionPending') laterFieldCallback = true;
      if (key === 'effects' && laterFieldCallback && descriptor) {
        // The underlying record remains unchanged. Only the Proxy's reported
        // own descriptor changes, which is sufficient to forge a mixed snapshot.
        return { ...descriptor, value: substituteEffects };
      }
      return descriptor;
    }
  });

  let failure = null;
  try {
    api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'attack-top-level-combatant-read-set-drift',
      rng: new api.triggers.RandomStream(55498),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } catch (error) {
    failure = error;
  }
  assert.equal(laterFieldCallback, true,
    'the later requested burnActionPending descriptor must trigger the parent-field substitution');
  assert.ok(failure, 'a later parent descriptor callback must not replace a captured effects value');
  assert.equal(failure.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
  assert.equal(failure.field, 'effects');
  assert.equal(failure.reason, 'read_set_changed');
  assert.deepEqual([attacker, rawDefender], before,
    'top-level read-set drift must reject before HP, shield, Aegis or participant mutation');
}

// Target-mark formula reads and own-action cleanup must share the detached
// attacker/defender snapshots. A Proxy can otherwise replace filter/some
// results after the nested rows have already passed descriptor validation.
{
  const makePair = prefix => {
    const attacker = fighter(prefix + '-attacker', 'ally');
    const defender = fighter(prefix + '-defender', 'enemy');
    const bystander = fighter(prefix + '-bystander', 'enemy');
    attacker.class = 'Inquisitor';
    attacker.resource = 0;
    attacker.resourceMax = 100;
    defender.debuffCount = 2;
    for (const unit of [defender, bystander]) {
      unit.targetMarks = [{
        applierId: attacker.id,
        source: 'Condemn',
        turns: 2,
        multiplier: 1.15
      }];
    }
    return { attacker, defender, bystander };
  };
  const plain = makePair('target-marks-snapshot-plain');
  const expected = api.engine.resolveAttack({
    attacker: plain.attacker,
    defender: plain.defender,
    skill: { name: 'Final Sentence' },
    eventKey: 'target-marks-snapshot-control',
    rng: new api.triggers.RandomStream(55497),
    procConfig: [],
    combatants: [plain.attacker, plain.defender, plain.bystander],
    resourceTransition: null,
    riderOutcomes: {}
  });

  const source = makePair('target-marks-snapshot-proxy');
  let liveFilterReads = 0;
  let liveSomeReads = 0;
  let livePushReads = 0;
  const proxyMarks = unit => new Proxy(unit.targetMarks, {
    get(target, field, receiver) {
      if (field === 'filter') liveFilterReads += 1;
      if (field === 'some') liveSomeReads += 1;
      if (field === 'push') livePushReads += 1;
      return Reflect.get(target, field, receiver);
    }
  });
  source.defender.targetMarks = proxyMarks(source.defender);
  source.bystander.targetMarks = proxyMarks(source.bystander);
  const actual = api.engine.resolveAttack({
    attacker: source.attacker,
    defender: source.defender,
    skill: { name: 'Final Sentence' },
    eventKey: 'target-marks-snapshot-proxy',
    rng: new api.triggers.RandomStream(55497),
    procConfig: [],
    combatants: [source.attacker, source.defender, source.bystander],
    resourceTransition: null,
    riderOutcomes: {}
  });

  assert.equal(liveSomeReads, 0,
    'the Final Sentence own-Condemn discount must consume detached target-mark rows');
  assert.equal(livePushReads, 0,
    'the target-mark lifecycle must not call the live Proxy array push method');
  assert.equal(liveFilterReads, 0,
    'the target-mark damage multiplier and own-action cleanup must consume detached rows');
  assert.equal(actual.damage.target.dealt, expected.damage.target.dealt,
    'Proxy-backed target marks must preserve the ordinary Formula target damage');
  assert.deepEqual(source.defender.targetMarks, plain.defender.targetMarks,
    'defender target-mark cleanup must match the plain control');
  assert.deepEqual(source.bystander.targetMarks, plain.bystander.targetMarks,
    'bystander target-mark cleanup must also use the detached roster snapshot');
}

// Runebound Slash evaluates from a detached Runic attacker projection, while
// the original attacker remains in the supplied combatant roster. Its own
// target marks must still be snapshotted and cleaned without live Array methods.
{
  const makePair = prefix => {
    const attacker = fighter(prefix + '-attacker', 'ally');
    const defender = fighter(prefix + '-defender', 'enemy');
    Object.assign(attacker, {
      class: 'Magic Knight',
      advancedResourceName: 'Runic Energy',
      resource: 100,
      resourceMax: 100
    });
    attacker.targetMarks = [
      { applierId: attacker.id, source: 'prior-own-mark', turns: 1, multiplier: 1.15 },
      { applierId: 'other-applier', source: 'unrelated-mark', turns: 2, multiplier: 1.1 }
    ];
    defender.targetMarks = [{
      applierId: attacker.id, source: 'Runebound Slash', turns: 1, multiplier: 1.2
    }];
    return { attacker, defender };
  };
  const plain = makePair('runebound-attacker-mark-plain');
  const expected = api.engine.resolveAttack({
    attacker: plain.attacker,
    defender: plain.defender,
    skill: { name: 'Runebound Slash' },
    eventKey: 'runebound-attacker-mark-control',
    rng: new api.triggers.RandomStream(55499),
    procConfig: [],
    combatants: [plain.attacker, plain.defender],
    resourceTransition: {
      gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
    },
    riderOutcomes: {}
  });

  const source = makePair('runebound-attacker-mark-proxy');
  let liveFilterReads = 0;
  let liveSomeReads = 0;
  source.attacker.targetMarks = new Proxy(source.attacker.targetMarks, {
    get(target, field, receiver) {
      if (field === 'filter') liveFilterReads += 1;
      if (field === 'some') liveSomeReads += 1;
      return Reflect.get(target, field, receiver);
    }
  });
  const actual = api.engine.resolveAttack({
    attacker: source.attacker,
    defender: source.defender,
    skill: { name: 'Runebound Slash' },
    eventKey: 'runebound-attacker-mark-proxy',
    rng: new api.triggers.RandomStream(55499),
    procConfig: [],
    // Keep the original attacker in the roster: cleanup must update its
    // targetMarks projection even though Runebound uses detached attackerRead.
    combatants: [source.attacker, source.defender],
    resourceTransition: {
      gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
    },
    riderOutcomes: {}
  });

  assert.equal(liveFilterReads, 0,
    'Runebound own-attacker target-mark cleanup must not call the original Proxy filter');
  assert.equal(liveSomeReads, 0,
    'Runebound attacker target-mark evaluation must not call the original Proxy some');
  assert.equal(actual.damage.target.dealt, expected.damage.target.dealt,
    'detached Runic attacker projection preserves the ordinary target damage');
  assert.deepEqual(source.attacker.targetMarks, plain.attacker.targetMarks,
    'original attacker target-mark cleanup must match the unproxied Runebound control');
  assert.deepEqual(source.defender.targetMarks, plain.defender.targetMarks,
    'Runebound defender cleanup remains semantically equivalent to the control');
}

// Skills that create a target mark must append to a fresh Engine-owned array,
// preserving other participants' detached marks without reading the live
// Proxy's push method.
{
  const attacker = fighter('target-mark-append-attacker', 'ally');
  const defender = fighter('target-mark-append-defender', 'enemy');
  attacker.class = 'Assassin';
  attacker.resource = 0;
  attacker.resourceMax = 100;
  const priorMark = {
    applierId: 'other-applier',
    source: 'prior-mark',
    turns: 2,
    multiplier: 1.1
  };
  let livePushReads = 0;
  defender.targetMarks = new Proxy([priorMark], {
    get(target, field, receiver) {
      if (field === 'push') livePushReads += 1;
      return Reflect.get(target, field, receiver);
    }
  });
  api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Death Mark' },
    eventKey: 'target-mark-append-snapshot',
    rng: new api.triggers.RandomStream(55498),
    procConfig: [],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(livePushReads, 0,
    'Death Mark must not dispatch through caller-owned targetMarks.push');
  const appendedMarks = defender.targetMarks;
  assert.equal(appendedMarks.length, 2,
    'target-mark application preserves the prior row and appends exactly one new row');
  assert.deepEqual({
    applierId: appendedMarks[0].applierId,
    source: appendedMarks[0].source,
    turns: appendedMarks[0].turns,
    multiplier: appendedMarks[0].multiplier
  }, priorMark,
  'the unrelated mark retains its identity and complete mechanic values');
  assert.deepEqual({
    applierId: appendedMarks[1].applierId,
    multiplier: appendedMarks[1].multiplier,
    turns: appendedMarks[1].turns,
    source: appendedMarks[1].source
  }, {
    applierId: attacker.id, multiplier: 1.25, turns: 1, source: 'Death Mark'
  }, 'the appended mark retains the canonical Engine values');
}


// The detached Runebound attacker is a distinct continuation object while
// the original caller actor remains in the supplied roster. Its target-mark
// snapshot must therefore be associated with the original actor too, so the
// post-action cleanup never reopens caller-owned Proxy array methods.
{
  const makeRuneboundPair = prefix => {
    const attacker = fighter(prefix + '-attacker', 'ally');
    const defender = fighter(prefix + '-defender', 'enemy');
    const bystander = fighter(prefix + '-bystander', 'enemy');
    attacker.class = 'Magic Knight';
    attacker.resource = 100;
    attacker.resourceMax = 100;
    attacker.advancedResourceName = 'Runic Energy';
    attacker.targetMarks = [{
      applierId: attacker.id,
      source: 'Condemn',
      turns: 2,
      multiplier: 1.15
    }];
    return { attacker, defender, bystander };
  };
  const plain = makeRuneboundPair('runebound-attacker-target-marks-plain');
  const expected = api.engine.resolveAttack({
    attacker: plain.attacker,
    defender: plain.defender,
    skill: { name: 'Runebound Slash' },
    eventKey: 'runebound-attacker-target-marks-control',
    rng: new api.triggers.RandomStream(55498),
    procConfig: [],
    combatants: [plain.attacker, plain.defender, plain.bystander],
    resourceTransition: {
      gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
    },
    riderOutcomes: {}
  });

  const source = makeRuneboundPair('runebound-attacker-target-marks-proxy');
  let liveFilterReads = 0;
  let liveSomeReads = 0;
  let livePushReads = 0;
  const originalAttackerMarks = source.attacker.targetMarks;
  source.attacker.targetMarks = new Proxy(originalAttackerMarks, {
    get(target, field, receiver) {
      if (field === 'filter') liveFilterReads += 1;
      if (field === 'some') liveSomeReads += 1;
      if (field === 'push') livePushReads += 1;
      return Reflect.get(target, field, receiver);
    }
  });
  const actual = api.engine.resolveAttack({
    attacker: source.attacker,
    defender: source.defender,
    skill: { name: 'Runebound Slash' },
    eventKey: 'runebound-attacker-target-marks-proxy',
    rng: new api.triggers.RandomStream(55498),
    procConfig: [],
    combatants: [source.attacker, source.defender, source.bystander],
    resourceTransition: {
      gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
    },
    riderOutcomes: {}
  });

  assert.equal(liveFilterReads, 0,
    'Runebound cleanup of the original attacker must not dispatch the caller Proxy filter');
  assert.equal(liveSomeReads, 0,
    'Runebound formula work must not dispatch the caller Proxy some');
  assert.equal(livePushReads, 0,
    'Runebound mark lifecycle must not dispatch the caller Proxy push');
  assert.equal(actual.damage.target.dealt, expected.damage.target.dealt,
    'Runebound attacker-mark snapshots preserve the control damage');
  assert.deepEqual(source.attacker.targetMarks, plain.attacker.targetMarks,
    'the original attacker mark cleanup must match the unproxied Runebound control');
  assert.deepEqual(source.defender.targetMarks, plain.defender.targetMarks,
    'Runebound defender mark cleanup must remain unchanged');
  assert.deepEqual(source.bystander.targetMarks, plain.bystander.targetMarks,
    'Runebound bystander mark cleanup must remain unchanged');
}

console.log('Engine rider-outcome and resource-identity contracts passed: caller outcome graphs are own-data only, and Focus scaling is bound to an explicit Focus resource.');
