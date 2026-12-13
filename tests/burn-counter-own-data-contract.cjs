'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

function makeTarget(id, overrides = {}) {
  return effects.makeCombatant({
    id,
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    ...overrides
  });
}

function assertBurnFailure(target, field, reason) {
  let error;
  try {
    effects.addBurn(target, 3);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, field + ' must reject before Burn state changes');
  assert.equal(error.code, 'STRATEGY_BURN_STATUS_STATE_INVALID');
  assert.equal(error.field, field);
  assert.equal(error.reason, reason);
}

// Ordinary duration extension and cleanse/reapplication semantics remain unchanged.
{
  const target = makeTarget('burn-valid-refresh');
  const first = effects.addBurn(target, 2);
  assert.deepEqual(first, { turns: 2, outgoingDamagePenaltyActive: true });
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, false);
  effects.addBurn(target, 1);
  assert.equal(target.burnTurns, 2, 'shorter reapplication retains the larger duration');
  effects.addBurn(target, 5);
  assert.equal(target.burnTurns, 5, 'longer reapplication extends duration');
  target.burnActionPending = true;
  effects.addBurn(target, 3);
  assert.equal(target.burnTurns, 5);
  assert.equal(target.burnDamagePenaltyActive, true, 'reapplication restores the outgoing penalty');
  assert.equal(target.burnActionPending, false, 'reapplication clears the pending latch');
}

// Unsafe integer durations are not exactly decrementable at owner-turn end.
for (const turns of [0, -1, 1.5, NaN, Infinity, -Infinity, '2', 2 ** 54]) {
  const target = makeTarget('burn-invalid-incoming-' + String(turns));
  const before = {
    burnTurns: target.burnTurns,
    burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending
  };
  assert.throws(() => effects.addBurn(target, turns),
    error => error instanceof TypeError && error.message === 'Burn duration must be explicitly supplied');
  assert.deepEqual({
    burnTurns: target.burnTurns,
    burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending
  }, before, 'rejected incoming duration must not mutate Burn state');
}

// Existing clocks must be safe integers too.
{
  const target = makeTarget('burn-unsafe-current-clock', { burnTurns: 2 ** 54 });
  assertBurnFailure(target, 'burnTurns', 'invalid_value');
  assert.equal(target.burnTurns, 2 ** 54);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, false);
}

// The two state latches are explicit booleans, not merely writable slots.
for (const [field, invalid] of [['burnDamagePenaltyActive', 1], ['burnActionPending', 'false']]) {
  const target = makeTarget('burn-invalid-latch-' + field, { [field]: invalid });
  assertBurnFailure(target, field, 'invalid_value');
  assert.equal(target.burnTurns, 0);
  assert.equal(target.burnDamagePenaltyActive, field === 'burnDamagePenaltyActive' ? 1 : false);
  assert.equal(target.burnActionPending, field === 'burnActionPending' ? 'false' : false);
}

// Own accessors are inspected by descriptor only; no getter executes.
{
  const target = makeTarget('burn-own-accessor');
  let getterCalls = 0;
  Object.defineProperty(target, 'burnTurns', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 0; }
  });
  assertBurnFailure(target, 'burnTurns', 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(target.burnDamagePenaltyActive, false);
  assert.equal(target.burnActionPending, false);
}

// An inherited status latch is not an own writable destination.
{
  const target = makeTarget('burn-inherited-latch');
  delete target.burnActionPending;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'burnActionPending', {
    configurable: true,
    get() { getterCalls += 1; return false; }
  });
  Object.setPrototypeOf(target, prototype);
  assertBurnFailure(target, 'burnActionPending', 'missing_own_data');
  assert.equal(getterCalls, 0);
  assert.equal(target.burnTurns, 0);
  assert.equal(target.burnDamagePenaltyActive, false);
}

// Descriptor reflection failures are normalized before any target mutation.
{
  const target = makeTarget('burn-proxy-reflection');
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'burnDamagePenaltyActive') throw new Error('private descriptor trap detail');
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  assertBurnFailure(proxy, 'burnDamagePenaltyActive', 'reflection_failure');
  assert.equal(target.burnTurns, 0);
  assert.equal(target.burnDamagePenaltyActive, false);
  assert.equal(target.burnActionPending, false);
}

// All destination descriptors are checked before the first write.
{
  const target = makeTarget('burn-non-writable-latch');
  Object.defineProperty(target, 'burnActionPending', {
    configurable: true,
    enumerable: true,
    writable: false,
    value: false
  });
  assertBurnFailure(target, 'burnActionPending', 'not_writable');
  assert.equal(target.burnTurns, 0);
  assert.equal(target.burnDamagePenaltyActive, false);
  assert.equal(target.burnActionPending, false);
}

// The owner-turn consumer uses the same own-data snapshot and exactly decrements safe clocks.
{
  const target = makeTarget('burn-owner-turn-safe-clock', {
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true
  });
  const result = effects.advanceOwnerTurn(target);
  assert.equal(target.burnTurns, 1);
  assert.equal(target.burnActionPending, false);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(result.dotDurationBefore.burnTurns, 2);
  assert.equal(result.dotDurationAfter.burnTurns, 1);
}
{
  const target = makeTarget('burn-owner-turn-unsafe-clock', {
    burnTurns: 2 ** 54,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true,
    oathShieldCooldown: 2
  });
  const before = {
    burnTurns: target.burnTurns,
    burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied,
    oathShieldCooldown: target.oathShieldCooldown
  };
  assert.throws(() => effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnTurns' && error.reason === 'invalid_value');
  assert.deepEqual({
    burnTurns: target.burnTurns,
    burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied,
    oathShieldCooldown: target.oathShieldCooldown
  }, before, 'invalid Burn clock must fail before any owner-turn state mutation');
}
{
  const target = makeTarget('burn-owner-turn-accessor', {
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'burnTurns', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 2; }
  });
  assert.throws(() => effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnTurns' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(target.burnActionPending, true);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}
{
  const target = makeTarget('burn-owner-turn-proxy-reflection', {
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true
  });
  let trapCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'burnActionPending') {
        trapCalls += 1;
        throw new Error('private Burn descriptor failure');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  assert.throws(() => effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnActionPending' && error.reason === 'reflection_failure');
  assert.equal(trapCalls, 1);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, true);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}

// Cleanse reads the same detached own-data state and cannot coerce an invalid clock.
{
  const target = makeTarget('burn-cleanse-valid', {
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true
  });
  const result = effects.cleanseBurnDamagePenalty(target, { source: 'contract' });
  assert.equal(result.removed, true);
  assert.equal(result.burnTurnsRemaining, 2);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, false);
  assert.equal(target.burnActionPending, false);
}
{
  const target = makeTarget('burn-cleanse-unsafe-clock', {
    burnTurns: 2 ** 54,
    burnDamagePenaltyActive: true,
    burnActionPending: true
  });
  assert.throws(() => effects.cleanseBurnDamagePenalty(target), error =>
    error?.code === 'STRATEGY_BURN_CLEANSE_STATE_INVALID'
      && error.field === 'burnTurns' && error.reason === 'invalid_value');
  assert.equal(target.burnTurns, 2 ** 54, 'unsafe clock remains unchanged after rejected cleanse');
  assert.equal(target.burnDamagePenaltyActive, true, 'cleanse must not partially clear the active penalty');
  assert.equal(target.burnActionPending, true, 'cleanse must not partially clear the pending latch');
}
{
  const target = makeTarget('burn-cleanse-accessor', {
    burnDamagePenaltyActive: true,
    burnActionPending: true
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'burnTurns', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 1; }
  });
  assert.throws(() => effects.cleanseBurnDamagePenalty(target), error =>
    error?.code === 'STRATEGY_BURN_CLEANSE_STATE_INVALID'
      && error.field === 'burnTurns' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, true);
}

console.log('Burn own-data contract passed: safe durations, application, owner-turn and cleanse consumers, no getter execution and no partial mutation.');
