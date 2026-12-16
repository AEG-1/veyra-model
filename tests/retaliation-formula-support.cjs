'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const {
  extractLiveCombatStatObservationsResearch246
} = require('../runtime/adapters/live_combat_stat_observation.js');

function target(id = 'synthetic-last-dawn-target') {
  return api.effects.makeCombatant({
    id, side: 'enemy', maxHP: 1000, hp: 1000,
    shield: 0, resource: 0, resourceMax: 100
  });
}

// This directly tests the currently exported helper contract. It does not
// claim that the helper is called by the attack Engine or activated in a match.
const explicitTarget = target();
const explicit = api.effects.kaelanHealRetaliation(explicitTarget, {
  retaliationBase: 200,
  retaliationRate: 0.25,
  globalDamageMultiplier: 0.5,
  targetDamageTakenMultiplier: 1.2
});
assert.equal(explicit.source, "Kaelan's Last Dawn");
assert.equal(explicit.tag, 'heal_retaliation');
assert.equal(explicit.input, 30);
assert.equal(explicit.dealt, 30);
assert.equal(explicitTarget.hp, 970);
assert.deepEqual(explicit.formula, {
  retaliationBase: 200,
  retaliationRate: 0.25,
  globalDamageMultiplier: 0.5,
  targetDamageTakenMultiplier: 1.2,
  roundedDamage: 30
});

// The maintained helper defaults are explicit and invalid/missing inputs fail
// closed without mutating the target.
const defaultTarget = target('synthetic-default-target');
const defaults = api.effects.kaelanHealRetaliation(defaultTarget, {
  retaliationBase: 200,
  retaliationRate: 0.1
});
assert.equal(defaults.input, 10);
assert.equal(defaults.dealt, 10);
assert.equal(defaultTarget.hp, 990);
assert.equal(defaults.formula.globalDamageMultiplier, 0.5);
assert.equal(defaults.formula.targetDamageTakenMultiplier, 1);

const missingTarget = target('synthetic-missing-target');
const missing = api.effects.kaelanHealRetaliation(missingTarget, {});
assert.equal(missing.status, 'unknown_retaliation_inputs');
assert.equal(missing.damage, 0);
assert.equal(missingTarget.hp, 1000);

const negativeTarget = target('synthetic-negative-target');
const negative = api.effects.kaelanHealRetaliation(negativeTarget, {
  retaliationBase: -1,
  retaliationRate: 1
});
assert.equal(negative.status, 'unknown_retaliation_inputs');
assert.equal(negative.damage, 0);
assert.equal(negativeTarget.hp, 1000);

// The required same-event operands and optional modifiers must be own data
// properties. Inherited or accessor-backed values are not authenticated inputs
// and must be rejected without invoking getters or mutating the target.
function assertUnknownWithoutMutation(options, label) {
  const recipient = target('invalid-options-' + label);
  const before = structuredClone(recipient);
  const result = api.effects.kaelanHealRetaliation(recipient, options);
  assert.equal(result.status, 'unknown_retaliation_inputs', label);
  assert.equal(result.damage, 0, label);
  assert.deepEqual(recipient, before, label + ' must not mutate the recipient');
}
assertUnknownWithoutMutation(null, 'null options');
assertUnknownWithoutMutation([], 'array options');
assertUnknownWithoutMutation({ retaliationBase: 200 }, 'missing retaliationRate');

const inheritedRequired = Object.create({
  retaliationBase: 200,
  retaliationRate: 0.25
});
assertUnknownWithoutMutation(inheritedRequired, 'inherited required operands');

const inheritedOptional = Object.create({ globalDamageMultiplier: 0.8 });
inheritedOptional.retaliationBase = 200;
inheritedOptional.retaliationRate = 0.25;
assertUnknownWithoutMutation(inheritedOptional, 'inherited optional modifier');

for (const field of [
  'retaliationBase', 'retaliationRate',
  'globalDamageMultiplier', 'targetDamageTakenMultiplier'
]) {
  const options = {
    retaliationBase: 200,
    retaliationRate: 0.25,
    globalDamageMultiplier: 0.5,
    targetDamageTakenMultiplier: 1
  };
  let getterCalls = 0;
  Object.defineProperty(options, field, {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return field === 'retaliationBase' ? 200
        : field === 'retaliationRate' ? 0.25
          : field === 'globalDamageMultiplier' ? 0.5 : 1;
    }
  });
  assertUnknownWithoutMutation(options, 'accessor ' + field);
  assert.equal(getterCalls, 0, field + ' accessor must not execute');
}

{
  const proxy = new Proxy({
    retaliationBase: 200,
    retaliationRate: 0.25
  }, {
    getOwnPropertyDescriptor() {
      throw new Error('option descriptor unavailable');
    }
  });
  assertUnknownWithoutMutation(proxy, 'uninspectable options proxy');
}

for (const [field, value] of [
  ['retaliationBase', true], ['retaliationBase', '200'],
  ['retaliationRate', null], ['retaliationRate', -0.1],
  ['globalDamageMultiplier', NaN], ['globalDamageMultiplier', Infinity],
  ['targetDamageTakenMultiplier', false], ['targetDamageTakenMultiplier', -1]
]) {
  assertUnknownWithoutMutation({
    retaliationBase: 200,
    retaliationRate: 0.25,
    [field]: value
  }, 'invalid ' + field + ' value ' + String(value));
}

// Missing and explicitly undefined optional modifiers keep the documented
// 0.5 / 1 defaults, while overflow fails closed before any damage is applied.
{
  const recipient = target('explicit-undefined-modifier-defaults');
  const result = api.effects.kaelanHealRetaliation(recipient, {
    retaliationBase: 200,
    retaliationRate: 0.1,
    globalDamageMultiplier: undefined,
    targetDamageTakenMultiplier: undefined
  });
  assert.equal(result.input, 10);
  assert.equal(result.formula.globalDamageMultiplier, 0.5);
  assert.equal(result.formula.targetDamageTakenMultiplier, 1);
}
assertUnknownWithoutMutation({
  retaliationBase: Number.MAX_VALUE,
  retaliationRate: Number.MAX_VALUE,
  globalDamageMultiplier: 0.5,
  targetDamageTakenMultiplier: 1
}, 'overflowing formula');


// A valid own-data Proxy can complete arithmetic without invoking its
// caller-controlled [[HasProperty]] or [[Get]] traps.
{
  const recipient = target('proxy-has-get-traps-not-invoked');
  let hasCalls = 0;
  let getCalls = 0;
  const options = new Proxy({
    retaliationBase: 200,
    retaliationRate: 0.25
  }, {
    has() {
      hasCalls += 1;
      throw new Error('Last Dawn validation must not invoke Proxy has');
    },
    get() {
      getCalls += 1;
      throw new Error('Last Dawn validation must not read Proxy values');
    }
  });
  const result = api.effects.kaelanHealRetaliation(recipient, options);
  assert.equal(result.input, 25);
  assert.equal(result.formula.globalDamageMultiplier, 0.5);
  assert.equal(result.formula.targetDamageTakenMultiplier, 1);
  assert.equal(hasCalls, 0);
  assert.equal(getCalls, 0);
}

// Self-returning and fresh-prototype options Proxies fail closed with a
// bounded number of reflection traps and leave the recipient unchanged.
{
  let options;
  let prototypeReads = 0;
  let hasCalls = 0;
  let getCalls = 0;
  options = new Proxy({
    retaliationBase: 200,
    retaliationRate: 0.25
  }, {
    has() { hasCalls += 1; throw new Error('has trap must not run'); },
    get() { getCalls += 1; throw new Error('get trap must not run'); },
    getPrototypeOf() {
      prototypeReads += 1;
      return options;
    }
  });
  assertUnknownWithoutMutation(options, 'self-returning options prototype');
  assert.ok(prototypeReads >= 1 && prototypeReads <= 2,
    'self-returning chain must be detected in at most one walk per absent optional modifier');
  assert.equal(hasCalls, 0);
  assert.equal(getCalls, 0);
}
{
  let prototypeReads = 0;
  let hasCalls = 0;
  let getCalls = 0;
  function freshPrototype() {
    return new Proxy({}, {
      getPrototypeOf() {
        prototypeReads += 1;
        return freshPrototype();
      }
    });
  }
  const options = new Proxy({
    retaliationBase: 200,
    retaliationRate: 0.25,
    targetDamageTakenMultiplier: 1
  }, {
    has() { hasCalls += 1; throw new Error('has trap must not run'); },
    get() { getCalls += 1; throw new Error('get trap must not run'); },
    getPrototypeOf() {
      prototypeReads += 1;
      return freshPrototype();
    }
  });
  assertUnknownWithoutMutation(options, 'fresh prototype chain exceeds limit');
  assert.ok(prototypeReads > 1 && prototypeReads <= 65,
    'fresh prototype chain must be rejected at the 64-level ceiling');
  assert.equal(hasCalls, 0);
  assert.equal(getCalls, 0);
}

function makePayload(formula, kind = 'attack') {
  return {
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: 1,
    new_logs: [{
      id: 1,
      datetime: 'synthetic-clock-unverified',
      details: {
        kind,
        formula,
        actor: { key: 'synthetic-actor', side: 'ally', name: 'actor' },
        target: { key: 'synthetic-target', side: 'enemy', name: 'target' },
        skill: { name: 'Synthetic Last Dawn' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

// The candidate historical leaves stay raw-only: an attack event carries
// them in rawFormula but does not promote them to exchange/resolution inputs.
const historicalFormula = {
  retaliation_base: 200,
  retaliation_rate: 0.25
};
const attackPayload = makePayload(historicalFormula, 'attack');
const attackBefore = structuredClone(attackPayload);
const attackBatch = extractLiveCombatStatObservationsResearch246(attackPayload);
assert.equal(attackBatch.attackObservations.length, 1);
const attackObservation = attackBatch.attackObservations[0];
assert.deepEqual(attackObservation.rawFormula, historicalFormula);
assert.deepEqual(attackObservation.formulaFieldsPresent, Object.keys(historicalFormula));
for (const field of ['retaliationBase', 'retaliationRate']) {
  assert.equal(Object.hasOwn(attackObservation.exchange || {}, field), false);
  assert.equal(Object.hasOwn(attackObservation.resolution || {}, field), false);
}
assert.deepEqual(attackPayload, attackBefore, 'R246 extraction must not mutate the input');

// Non-attack rows retain the same values as generic effect observations,
// without being reclassified as attack arithmetic.
const effectPayload = makePayload(historicalFormula, 'status');
const effectBefore = structuredClone(effectPayload);
const effectBatch = extractLiveCombatStatObservationsResearch246(effectPayload);
assert.equal(effectBatch.attackObservations.length, 0);
assert.equal(effectBatch.effectObservations.length, 1);
assert.deepEqual(effectBatch.effectObservations[0].formula, historicalFormula);
assert.deepEqual(effectPayload, effectBefore, 'effect extraction must not mutate the input');

console.log('Last Dawn retaliation formula support passed: standalone helper arithmetic/defaults/fail-closed inputs and raw-only R246 path preservation; no historical binding or Engine activation claim');

// Palladion's deterministic amount helper is separately testable from its
// trigger. The Engine no-sampling contract remains authoritative while trigger
// eligibility is unknown; this fixture does not activate or sample a proc.
{
  const attacker = target('synthetic-palladion-attacker');
  const beforeHp = attacker.hp;
  const reflected = api.effects.palladionReflect(200, attacker);
  assert.equal(reflected.source, 'Palladion');
  assert.equal(reflected.tag, 'shield_reflect');
  assert.equal(reflected.input, 100,
    'Palladion helper amount must be exactly half of the supplied absorbed amount');
  assert.equal(reflected.dealt, 100);
  assert.equal(reflected.hpBefore, beforeHp);
  assert.equal(reflected.hpAfter, beforeHp - 100);
  assert.equal(attacker.hp, beforeHp - 100);
}

{
  const attacker = target('synthetic-palladion-zero-absorbed');
  const before = structuredClone(attacker);
  const reflected = api.effects.palladionReflect(0, attacker);
  assert.equal(reflected.input, 0);
  assert.equal(reflected.dealt, 0);
  assert.deepEqual(attacker, before,
    'zero absorbed shield damage must not mutate the reflection recipient');
}

for (const absorbed of [-1, NaN, Infinity, -Infinity, '200', null, undefined, true]) {
  const attacker = target('synthetic-palladion-invalid-' + String(absorbed));
  const before = structuredClone(attacker);
  assert.throws(
    () => api.effects.palladionReflect(absorbed, attacker),
    error => error instanceof TypeError
      && error.code === 'STRATEGY_PALLADION_REFLECT_INPUT_INVALID',
    'invalid absorbed amount must fail closed: ' + String(absorbed)
  );
  assert.deepEqual(attacker, before,
    'invalid absorbed amount must not mutate the reflection recipient: ' + String(absorbed));
}
