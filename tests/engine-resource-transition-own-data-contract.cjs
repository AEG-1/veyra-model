'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function fighter(id, side) {
  const unit = api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
  unit.resource = 50;
  unit.resourceMax = 100;
  return unit;
}

function runAttack(resourceTransition) {
  const attacker = fighter('resource-transition-attacker', 'ally');
  const defender = fighter('resource-transition-defender', 'enemy');
  const before = structuredClone([attacker, defender]);
  try {
    const result = api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'resource-transition-own-data-contract',
      rng: new api.triggers.RandomStream(78491),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition,
      riderOutcomes: {}
    });
    return { attacker, defender, before, result, error: null };
  } catch (error) {
    return { attacker, defender, before, result: null, error };
  }
}

function expectSnapshotRejection(label, transition, readCount, field) {
  const attempt = runAttack(transition);
  assert.ok(attempt.error, label + ': unsafe resource input must be rejected');
  assert.equal(attempt.error.code, 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID',
    label + ': unsafe resource inputs use a fixed preflight error');
  assert.equal(attempt.error.field, field,
    label + ': the error identifies only the invalid field path');
  assert.equal(readCount(), 0, label + ': caller getters must not execute');
  assert.deepEqual([attempt.attacker, attempt.defender], attempt.before,
    label + ': rejection must occur before primary damage, retaliation or resource mutation');
}

// The original Engine previews on a clone and then reads this same caller
// object again after the exchange. This stateful getter would succeed during
// preview and throw at the late resource commit, leaving both combatants
// partially mutated. The own-data snapshot must reject its descriptor first.
{
  let getterReads = 0;
  const transition = {};
  Object.defineProperty(transition, 'gain', {
    enumerable: true,
    get() {
      getterReads += 1;
      if (getterReads > 1) throw new Error('late resource gain read');
      return 25;
    }
  });
  expectSnapshotRejection('stateful top-level gain accessor',
    transition, () => getterReads, 'gain');
}

// Inherited resource helper inputs are not same-event observations. Rejection
// must inspect the descriptor/prototype chain without invoking the inherited
// getter or silently using the helper's default gain.
{
  let getterReads = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'gain', {
    get() {
      getterReads += 1;
      throw new Error('inherited resource gain getter');
    }
  });
  expectSnapshotRejection('inherited top-level gain accessor',
    Object.create(prototype), () => getterReads, 'gain');
}

// Captured formula fields are consumed multiple times inside the preview and
// then consumed again by the live application. This getter returns a valid
// captured +25 amount for both preview reads and would fail on the first
// commit read after the primary exchange. Nested fields must be snapshotted
// just like the top-level resource transition.
{
  let getterReads = 0;
  const formula = {
    before: 50,
    max: 100,
    consumed_before_gain: false
  };
  Object.defineProperty(formula, 'after', {
    enumerable: true,
    get() {
      getterReads += 1;
      if (getterReads > 2) throw new Error('late captured formula after read');
      return 75;
    }
  });
  expectSnapshotRejection('stateful nested captured-formula accessor',
    { formula }, () => getterReads, 'formula.after');
}

// An inherited nested formula operand is also not accepted as a source value.
{
  let getterReads = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'after', {
    get() {
      getterReads += 1;
      throw new Error('inherited captured formula after getter');
    }
  });
  const formula = Object.assign(Object.create(prototype), {
    before: 50,
    max: 100,
    consumed_before_gain: false
  });
  expectSnapshotRejection('inherited captured-formula accessor',
    { formula }, () => getterReads, 'formula.after');
}

// Proxy reflection traps may execute, but a thrown descriptor/has trap must
// be normalized to the same fixed field error before the exchange mutates.
// No guarantee is made that Proxy traps themselves can be suppressed.
{
  let reflectionCalls = 0;
  const transition = new Proxy({}, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'formula') {
        reflectionCalls += 1;
        throw new Error('proxy transition descriptor trap');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  expectSnapshotRejection('top-level proxy descriptor exception',
    transition, () => 0, 'formula');
  assert.equal(reflectionCalls, 1,
    'top-level descriptor traps may execute but their exceptions are normalized');
}

{
  let reflectionCalls = 0;
  const formula = new Proxy({
    before: 50,
    max: 100,
    consumed_before_gain: false
  }, {
    has(target, key) {
      if (key === 'after') {
        reflectionCalls += 1;
        throw new Error('proxy formula has trap');
      }
      return Reflect.has(target, key);
    }
  });
  expectSnapshotRejection('nested formula proxy has exception',
    { formula }, () => 0, 'formula.after');
  assert.equal(reflectionCalls, 1,
    'nested has traps may execute but their exceptions are normalized');
}

// The captured-formula branch does not consume ordinary action operands.
// Preserve the previous behavior of ignoring them, even when they are accessors.
{
  let ignoredGetterReads = 0;
  const transition = {
    formula: { before: 50, after: 75, max: 100, consumed_before_gain: false }
  };
  Object.defineProperty(transition, 'gain', {
    enumerable: true,
    get() {
      ignoredGetterReads += 1;
      throw new Error('unused action gain must remain unobserved in formula mode');
    }
  });
  const captured = runAttack(transition);
  assert.equal(captured.error, null);
  assert.equal(captured.attacker.resource, 75);
  assert.equal(ignoredGetterReads, 0);
}

// The top-level formula selector itself is consumed once for preview and once
// for commit in the old path. Its accessor must be rejected before either read.
{
  let getterReads = 0;
  const transition = { gain: 25 };
  Object.defineProperty(transition, 'formula', {
    enumerable: true,
    get() {
      getterReads += 1;
      throw new Error('resource formula selector getter');
    }
  });
  expectSnapshotRejection('top-level formula selector accessor',
    transition, () => getterReads, 'formula');
}

// Ordinary own-data transitions retain the existing helper defaults and
// explicit captured-formula arithmetic.
{
  const action = runAttack({ gain: 20 });
  assert.equal(action.error, null, 'a supported action resource transition remains valid');
  assert.equal(action.attacker.resource, 70);
  assert.equal(action.attacker.resourceMax, 100);
}
{
  const captured = runAttack({
    formula: { before: 50, after: 75, max: 100, consumed_before_gain: false }
  });
  assert.equal(captured.error, null, 'a supported captured resource tuple remains valid');
  assert.equal(captured.attacker.resource, 75);
  assert.equal(captured.attacker.resourceMax, 100);
}
{
  const defaults = runAttack({});
  assert.equal(defaults.error, null, 'the documented default action gain remains available');
  assert.equal(defaults.attacker.resource, 75);
}
{
  const absent = runAttack(null);
  assert.equal(absent.error, null, 'a null transition remains a no-op');
  assert.equal(absent.attacker.resource, 50);
}

console.log('Engine resource-transition own-data contract passed: one frozen event-time input feeds preview and commit, getters/inherited operands reject before mutation, and ordinary/captured defaults remain unchanged.');
