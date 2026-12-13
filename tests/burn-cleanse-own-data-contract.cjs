'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

function makeTarget(id, overrides = {}) {
  return effects.makeCombatant({
    id, side: 'enemy', maxHP: 1000, hp: 1000, ...overrides
  });
}

function assertRejected(target, field, reason) {
  let error;
  try { effects.cleanseBurnDamagePenalty(target, { source: 'contract-test' }); }
  catch (caught) { error = caught; }
  assert.ok(error, field + ' must reject before either Burn latch changes');
  assert.equal(error.code, 'STRATEGY_BURN_CLEANSE_STATE_INVALID');
  assert.equal(error.field, field);
  assert.equal(error.reason, reason);
  return error;
}

// Active-duration and pending-final-action cleanups preserve the captured
// result shape and do not change the remaining DOT clock.
{
  const target = makeTarget('burn-cleanse-active', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  const result = effects.cleanseBurnDamagePenalty(target, { source: 'Purifying Flame' });
  assert.deepEqual(result, {
    type: 'cleanse', source: 'Purifying Flame', effect: 'burn_outgoing_damage_penalty',
    recipientId: 'burn-cleanse-active', removed: true, burnTurnsRemaining: 2,
    stateAfter: { burnDamagePenaltyActive: false, burnActionPending: false }
  });
  assert.equal(target.burnTurns, 2, 'cleansing the penalty does not remove Burn DOT');
  assert.equal(target.burnDamagePenaltyActive, false);
  assert.equal(target.burnActionPending, false);
}

{
  const target = makeTarget('burn-cleanse-pending', {
    burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: true
  });
  const result = effects.cleanseBurnDamagePenalty(target, { source: 'Confession Breaker' });
  assert.equal(result.removed, true, 'the final-action latch is independently cleanable after the DOT clock reaches zero');
  assert.equal(result.burnTurnsRemaining, 0);
  assert.equal(target.burnActionPending, false);
  assert.equal(target.burnDamagePenaltyActive, false);
}

{
  const target = makeTarget('burn-cleanse-inactive');
  const result = effects.cleanseBurnDamagePenalty(target);
  assert.equal(result.removed, false);
  assert.equal(result.burnTurnsRemaining, 0);
}

// Preserve the established cleanse error code/message for an invalid clock.
{
  const target = makeTarget('burn-cleanse-unsafe-clock', { burnTurns: 2 ** 54 });
  const error = assertRejected(target, 'burnTurns', 'invalid_value');
  assert.equal(error.message, 'Burn damage-penalty cleanse requires an explicit nonnegative burnTurns counter');
  assert.equal(target.burnTurns, 2 ** 54);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, false);
}

// Each consumed field is read through an own descriptor; no getter executes.
for (const field of ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending']) {
  const target = makeTarget('burn-cleanse-own-accessor-' + field, {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  const baseline = { burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false };
  let getterCalls = 0;
  Object.defineProperty(target, field, {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return field === 'burnTurns' ? 2 : field === 'burnDamagePenaltyActive'; }
  });
  assertRejected(target, field, 'accessor');
  assert.equal(getterCalls, 0, field + ' getter must not execute');
  for (const key of Object.keys(baseline)) {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (key === field) {
      assert.equal(Object.prototype.hasOwnProperty.call(descriptor, 'value'), false,
        field + ' remains an accessor without executing its getter');
    } else {
      assert.equal(descriptor.value, baseline[key], key + ' is unchanged');
    }
  }
}

// Inherited latch state is absent, not a fallback value; inherited getter stays inert.
{
  const target = makeTarget('burn-cleanse-inherited-latch', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  delete target.burnActionPending;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'burnActionPending', {
    configurable: true, get() { getterCalls += 1; return false; }
  });
  Object.setPrototypeOf(target, prototype);
  assertRejected(target, 'burnActionPending', 'missing_own_data');
  assert.equal(getterCalls, 0);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true);
}

// A failing Proxy descriptor trap is normalized and not retried.
{
  const target = makeTarget('burn-cleanse-proxy-reflection', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  let descriptorTrapCalls = 0;
  let getterCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'burnActionPending') {
        descriptorTrapCalls += 1;
        throw new Error('private descriptor trap detail');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    },
    get(inner, key, receiver) {
      if (key === 'burnTurns' || key === 'burnDamagePenaltyActive' || key === 'burnActionPending') getterCalls += 1;
      return Reflect.get(inner, key, receiver);
    }
  });
  assertRejected(proxy, 'burnActionPending', 'reflection_failure');
  assert.equal(descriptorTrapCalls, 1);
  assert.equal(getterCalls, 0);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, false);
}

// Both destinations are preflighted before the first write.
{
  const target = makeTarget('burn-cleanse-non-writable-second-latch', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  Object.defineProperty(target, 'burnActionPending', {
    configurable: true, enumerable: true, writable: false, value: false
  });
  assertRejected(target, 'burnActionPending', 'not_writable');
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true, 'first latch is untouched when second destination is invalid');
  assert.equal(target.burnActionPending, false);
}

// An invalid Boolean latch does not become false through coercion.
{
  const target = makeTarget('burn-cleanse-invalid-penalty-latch', {
    burnTurns: 2, burnDamagePenaltyActive: 1, burnActionPending: false
  });
  assertRejected(target, 'burnDamagePenaltyActive', 'invalid_value');
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, 1);
  assert.equal(target.burnActionPending, false);
}

console.log('Burn cleanse own-data contract passed: same-source cleanup semantics, safe clock/latches, zero getter calls and no partial mutation.');
