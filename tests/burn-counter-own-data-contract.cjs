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

// The Burn clock is read-only in a cleanse; only the two penalty latches need writes.
{
  const target = makeTarget('burn-cleanse-readonly-clock', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  Object.defineProperty(target, 'burnTurns', {
    configurable: true, enumerable: true, writable: false, value: 2
  });
  const result = effects.cleanseBurnDamagePenalty(target, { source: 'Purifying Flame' });
  assert.equal(result.removed, true);
  assert.equal(result.burnTurnsRemaining, 2);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, false);
  assert.equal(target.burnActionPending, false);
}

// An inactive status is a safe no-op and preserves the established result shape.
{
  const target = makeTarget('burn-cleanse-inactive');
  const result = effects.cleanseBurnDamagePenalty(target);
  assert.deepEqual(result, {
    type: 'cleanse', source: 'unknown', effect: 'burn_outgoing_damage_penalty',
    recipientId: 'burn-cleanse-inactive', removed: false, burnTurnsRemaining: 0,
    stateAfter: { burnDamagePenaltyActive: false, burnActionPending: false }
  });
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


function assertBurnCleanseFailure(target, field, reason) {
  let error;
  try {
    effects.cleanseBurnDamagePenalty(target, { source: 'cleanse-contract' });
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, field + ' must reject before either Burn latch changes');
  const expectedCode = field === 'burnTurns'
    ? 'STRATEGY_BURN_CLEANSE_STATE_INVALID'
    : 'STRATEGY_BURN_STATUS_STATE_INVALID';
  assert.equal(error.code, expectedCode);
  assert.equal(error.field, field);
  assert.equal(error.reason, reason);
  return error;
}

// The last-action latch remains independently cleanable after the DOT clock
// reaches zero; clearing the latches never changes the remaining clock.
{
  const target = makeTarget('burn-cleanse-pending-final-action', {
    burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: true
  });
  const result = effects.cleanseBurnDamagePenalty(target, { source: 'Confession Breaker' });
  assert.equal(result.source, 'Confession Breaker');
  assert.equal(result.removed, true);
  assert.equal(result.burnTurnsRemaining, 0);
  assert.equal(target.burnTurns, 0);
  assert.equal(target.burnDamagePenaltyActive, false);
  assert.equal(target.burnActionPending, false);
}

// Cleanse checks each latch as own data. Neither own accessor may execute or
// allow the other latch to be cleared before rejection.
for (const field of ['burnDamagePenaltyActive', 'burnActionPending']) {
  const target = makeTarget('burn-cleanse-own-latch-accessor-' + field, {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true
  });
  let getterCalls = 0;
  const otherField = field === 'burnDamagePenaltyActive'
    ? 'burnActionPending' : 'burnDamagePenaltyActive';
  Object.defineProperty(target, field, {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return true; }
  });
  assertBurnCleanseFailure(target, field, 'accessor');
  assert.equal(getterCalls, 0, field + ' getter must never execute');
  const accessor = Object.getOwnPropertyDescriptor(target, field);
  assert.equal(Object.prototype.hasOwnProperty.call(accessor, 'value'), false);
  assert.equal(Object.getOwnPropertyDescriptor(target, otherField).value, true,
    otherField + ' must remain unchanged');
  assert.equal(target.burnTurns, 2);
}

// An inherited cleanse latch is not accepted as an own source of state.
{
  const target = makeTarget('burn-cleanse-inherited-latch', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true
  });
  delete target.burnActionPending;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'burnActionPending', {
    configurable: true, get() { getterCalls += 1; return true; }
  });
  Object.setPrototypeOf(target, prototype);
  assertBurnCleanseFailure(target, 'burnActionPending', 'missing_own_data');
  assert.equal(getterCalls, 0);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true);
}

// A Proxy descriptor failure is normalized once; the ordinary get trap is
// never used for the source clock or either latch.
{
  const target = makeTarget('burn-cleanse-proxy-reflection', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true
  });
  let descriptorTrapCalls = 0;
  let getTrapCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'burnActionPending') {
        descriptorTrapCalls += 1;
        throw new Error('private Burn cleanse descriptor detail');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    },
    get(inner, key, receiver) {
      if (key === 'burnTurns' || key === 'burnDamagePenaltyActive' || key === 'burnActionPending') {
        getTrapCalls += 1;
      }
      return Reflect.get(inner, key, receiver);
    }
  });
  assertBurnCleanseFailure(proxy, 'burnActionPending', 'reflection_failure');
  assert.equal(descriptorTrapCalls, 1);
  assert.equal(getTrapCalls, 0);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, true);
}

// Both latch destinations are checked before the first assignment.
{
  const target = makeTarget('burn-cleanse-non-writable-second-latch', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true
  });
  Object.defineProperty(target, 'burnActionPending', {
    configurable: true, enumerable: true, writable: false, value: true
  });
  assertBurnCleanseFailure(target, 'burnActionPending', 'not_writable');
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true,
    'active penalty latch is not cleared when the second destination is invalid');
  assert.equal(target.burnActionPending, true);
}

// Malformed latch values do not get silently coerced into clean state.
{
  const target = makeTarget('burn-cleanse-malformed-penalty-latch', {
    burnTurns: 2, burnDamagePenaltyActive: 1, burnActionPending: true
  });
  assertBurnCleanseFailure(target, 'burnDamagePenaltyActive', 'invalid_value');
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, 1);
  assert.equal(target.burnActionPending, true);
}

// Miracle Thread's heal-cut is an owner-turn countdown and must be preflighted
// alongside Burn before any lifecycle field is changed.
function assertMiracleThreadHealCutFailure(target, reason) {
  let error;
  try {
    effects.advanceOwnerTurn(target);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'invalid Miracle Thread countdown must reject owner-turn advancement');
  assert.equal(error.code, 'STRATEGY_MIRACLE_THREAD_HEAL_CUT_STATE_INVALID');
  assert.equal(error.field, 'miracleThreadHealCut');
  assert.equal(error.reason, reason);
  return error;
}

{
  const target = makeTarget('miracle-thread-owner-turn-safe', {
    miracleThreadHealCut: 2,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true
  });
  effects.advanceOwnerTurn(target);
  assert.equal(target.miracleThreadHealCut, 1,
    'a safe Miracle Thread countdown decrements exactly once');
  assert.equal(target.burnTurns, 1,
    'the independent Burn countdown proceeds after successful joint preflight');
  assert.equal(target.burnActionPending, false);
}

{
  const target = makeTarget('miracle-thread-owner-turn-unsafe', {
    miracleThreadHealCut: 2 ** 54,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true,
    oathShieldCooldown: 2
  });
  const before = {
    miracleThreadHealCut: target.miracleThreadHealCut,
    burnTurns: target.burnTurns,
    burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied,
    oathShieldCooldown: target.oathShieldCooldown
  };
  assertMiracleThreadHealCutFailure(target, 'invalid_value');
  assert.deepEqual({
    miracleThreadHealCut: target.miracleThreadHealCut,
    burnTurns: target.burnTurns,
    burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied,
    oathShieldCooldown: target.oathShieldCooldown
  }, before, 'unsafe heal-cut must fail before any owner-turn write');
}

{
  const target = makeTarget('miracle-thread-owner-turn-accessor', {
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'miracleThreadHealCut', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 2; }
  });
  assertMiracleThreadHealCutFailure(target, 'accessor');
  assert.equal(getterCalls, 0, 'Miracle Thread getter must not execute');
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnActionPending, true);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}

{
  const target = makeTarget('miracle-thread-owner-turn-inherited', {
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true
  });
  delete target.miracleThreadHealCut;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'miracleThreadHealCut', {
    configurable: true,
    get() { getterCalls += 1; return 1; }
  });
  Object.setPrototypeOf(target, prototype);
  assertMiracleThreadHealCutFailure(target, 'missing_own_data');
  assert.equal(getterCalls, 0, 'inherited Miracle Thread getter must not execute');
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnActionPending, true);
}

{
  const target = makeTarget('miracle-thread-owner-turn-proxy', {
    miracleThreadHealCut: 2,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true
  });
  let descriptorTrapCalls = 0;
  let getTrapCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'miracleThreadHealCut') {
        descriptorTrapCalls += 1;
        throw new Error('private Miracle Thread descriptor detail');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    },
    get(inner, key, receiver) {
      if (key === 'miracleThreadHealCut') getTrapCalls += 1;
      return Reflect.get(inner, key, receiver);
    }
  });
  assertMiracleThreadHealCutFailure(proxy, 'reflection_failure');
  assert.equal(descriptorTrapCalls, 1);
  assert.equal(getTrapCalls, 0, 'Miracle Thread must never be read through [[Get]]');
  assert.equal(target.miracleThreadHealCut, 2);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnActionPending, true);
}

{
  const target = makeTarget('miracle-thread-owner-turn-non-writable', {
    miracleThreadHealCut: 2,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true
  });
  Object.defineProperty(target, 'miracleThreadHealCut', {
    configurable: true, enumerable: true, writable: false, value: 2
  });
  assertMiracleThreadHealCutFailure(target, 'not_writable');
  assert.equal(target.miracleThreadHealCut, 2);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnActionPending, true);
}

console.log('Burn own-data contract passed: safe durations, application, owner-turn and cleanse consumers, no getter execution and no partial mutation.');
