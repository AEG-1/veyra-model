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

function snapshotBurnDescriptors(target) {
  const descriptors = {};
  for (const field of ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending']) {
    descriptors[field] = Object.getOwnPropertyDescriptor(target, field);
  }
  return descriptors;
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

// Bind the cleanse receipt recipient before the two latches commit. A Proxy
// get trap on id must not throw after the state transition has succeeded.
{
  const raw = makeTarget('burn-cleanse-id-get-trap', {
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true
  });
  let idGetCalls = 0;
  const target = new Proxy(raw, {
    get(inner, field, receiver) {
      if (field === 'id') {
        idGetCalls += 1;
        throw new Error('recipient id getter must not run');
      }
      return Reflect.get(inner, field, receiver);
    }
  });
  const result = effects.cleanseBurnDamagePenalty(target, { source: 'proxy-contract' });
  assert.equal(result.recipientId, 'burn-cleanse-id-get-trap');
  assert.equal(idGetCalls, 0, 'receipt uses the pre-commit own-data identity');
  assert.equal(raw.burnTurns, 2);
  assert.equal(raw.burnDamagePenaltyActive, false);
  assert.equal(raw.burnActionPending, false);
}

// A caller-owned latch Proxy can republish recipient identity after the
// receipt snapshot. The cleanse must reject that stale identity and restore
// only its own Burn writes, preserving the competing ID publication.
{
  const raw = makeTarget('burn-cleanse-id-drift', {
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true
  });
  const originalId = Object.getOwnPropertyDescriptor(raw, 'id');
  let idChanged = false;
  const target = new Proxy(raw, {
    set(inner, field, value) {
      if (field === 'burnDamagePenaltyActive' && !idChanged) {
        idChanged = true;
        Reflect.defineProperty(inner, 'id', {
          ...originalId,
          value: 'burn-cleanse-id-republished'
        });
      }
      return Reflect.set(inner, field, value, inner);
    }
  });

  assert.throws(() => effects.cleanseBurnDamagePenalty(target, {
    source: 'proxy-identity-drift-contract'
  }), error => error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
    && error.field === 'id'
    && error.reason === 'identity_changed_after_preflight');
  assert.equal(idChanged, true,
    'the competing recipient identity must be published from the actual latch write');
  assert.equal(raw.id, 'burn-cleanse-id-republished',
    'rollback must preserve the caller-published recipient identity');
  assert.equal(raw.burnTurns, 2,
    'a rejected recipient-identity transaction must not clear the Burn clock');
  assert.equal(raw.burnDamagePenaltyActive, true,
    'a rejected recipient-identity transaction must restore the active damage penalty');
  assert.equal(raw.burnActionPending, true,
    'a rejected recipient-identity transaction must restore the pending action latch');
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
// A Proxy descriptor trap can poison the shared iterator during Burn
// preflight. Inspection and every subsequent transaction phase must use
// indexed traversal, so the ordinary grant still completes.
{
  const raw = makeTarget('burn-preflight-array-iterator-poison', {
    burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false
  });
  const originalIterator = Array.prototype[Symbol.iterator];
  let poisoned = false;
  let result = null;
  let failure = null;
  const proxy = new Proxy(raw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'burnTurns' && !poisoned) {
        poisoned = true;
        Array.prototype[Symbol.iterator] = function () {
          throw new Error('poisoned Array iterator during Burn preflight');
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    result = effects.addBurn(proxy, 3);
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype[Symbol.iterator] = originalIterator;
  }

  assert.equal(poisoned, true);
  assert.equal(failure, null,
    'indexed preflight and tuple transaction loops must survive iterator poisoning');
  assert.equal(result.turns, 3);
  assert.equal(raw.burnTurns, 3);
  assert.equal(raw.burnDamagePenaltyActive, true);
  assert.equal(raw.burnActionPending, false);
}

// A successful Burn write must survive a Proxy setter poisoning the
// shared Array iterator before the complete tuple verification passes.
{
  const raw = makeTarget('burn-array-iterator-poison-success', {
    burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false
  });
  const originalIterator = Array.prototype[Symbol.iterator];
  let poisoned = false;
  let result = null;
  let failure = null;
  const proxy = new Proxy(raw, {
    set(target, field, value) {
      if (field === 'burnTurns' && value === 3 && !poisoned) {
        poisoned = true;
        Array.prototype[Symbol.iterator] = function () {
          throw new Error('poisoned Array iterator during Burn grant');
        };
      }
      return Reflect.set(target, field, value, target);
    }
  });

  try {
    result = effects.addBurn(proxy, 3);
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype[Symbol.iterator] = originalIterator;
  }

  assert.equal(poisoned, true,
    'the first Burn setter must poison the iterator before tuple verification');
  assert.equal(failure, null,
    'indexed Burn tuple scans must complete after the Proxy poisons the iterator');
  assert.equal(result.turns, 3);
  assert.equal(raw.burnTurns, 3);
  assert.equal(raw.burnDamagePenaltyActive, true);
  assert.equal(raw.burnActionPending, false);
}

// If a later Burn setter acknowledges a no-op after poisoning the iterator,
// verification must still detect the mismatch and rollback the full tuple.
{
  const raw = makeTarget('burn-array-iterator-poison-rollback', {
    burnTurns: 2, burnDamagePenaltyActive: false, burnActionPending: true
  });
  const before = snapshotBurnDescriptors(raw);
  const originalIterator = Array.prototype[Symbol.iterator];
  let poisoned = false;
  let failure = null;
  const proxy = new Proxy(raw, {
    set(target, field, value) {
      if (field === 'burnDamagePenaltyActive' && value === true) {
        if (!poisoned) {
          poisoned = true;
          Array.prototype[Symbol.iterator] = function () {
            throw new Error('poisoned Array iterator during Burn rollback');
          };
        }
        return true;
      }
      return Reflect.set(target, field, value, target);
    }
  });

  try {
    effects.addBurn(proxy, 3);
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype[Symbol.iterator] = originalIterator;
  }

  assert.equal(poisoned, true,
    'the later Burn setter must poison the iterator before tuple verification');
  assert.equal(failure?.code, 'STRATEGY_BURN_STATUS_STATE_INVALID');
  assert.equal(failure?.field, 'burnDamagePenaltyActive');
  assert.equal(failure?.reason, 'write_failure');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'Burn rollback must restore every original descriptor despite iterator poisoning');
}

// Proxy setters that claim success without storing the full grant are rejected
// and the original three-field tuple is restored.
{
  const raw = makeTarget('burn-set-no-op', {
    burnTurns: 2, burnDamagePenaltyActive: false, burnActionPending: true
  });
  const before = snapshotBurnDescriptors(raw);
  const proxy = new Proxy(raw, {
    set(target, field, value) {
      if (field === 'burnDamagePenaltyActive' && value === true) return true;
      return Reflect.set(target, field, value);
    }
  });
  assert.throws(() => effects.addBurn(proxy, 3), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnDamagePenaltyActive'
      && error.reason === 'write_failure');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'a swallowed Burn grant write must restore the complete original tuple');
}

// A later setter can re-enter and mutate an earlier counter after its local
// postcondition passed. The complete tuple sweep detects it and rolls back.
{
  const raw = makeTarget('burn-set-reentrant-mutation', {
    burnTurns: 2, burnDamagePenaltyActive: false, burnActionPending: true
  });
  const before = snapshotBurnDescriptors(raw);
  const proxy = new Proxy(raw, {
    set(target, field, value) {
      if (field === 'burnDamagePenaltyActive' && value === true) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, 'burnTurns');
        Reflect.defineProperty(target, 'burnTurns', { ...descriptor, value: 9 });
      }
      return Reflect.set(target, field, value);
    }
  });
  assert.throws(() => effects.addBurn(proxy, 3), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnTurns'
      && error.reason === 'write_failure');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'a later Burn setter must not invalidate an earlier counter');
}

// Rollback itself is adversarial: a later defineProperty trap mutates a latch
// that has already been restored. The final complete-tuple check must report
// rollback_failure rather than claiming the original state was recovered.
{
  const raw = makeTarget('burn-rollback-reentrant-mutation', {
    burnTurns: 2, burnDamagePenaltyActive: false, burnActionPending: true
  });
  const before = snapshotBurnDescriptors(raw);
  let rollbackArmed = false;
  let rollbackMutationApplied = false;
  const proxy = new Proxy(raw, {
    set(target, field, value) {
      if (field === 'burnActionPending' && value === false) {
        rollbackArmed = true;
        return true;
      }
      return Reflect.set(target, field, value);
    },
    defineProperty(target, field, descriptor) {
      if (rollbackArmed && field === 'burnTurns'
          && descriptor.value === before.burnTurns.value
          && !rollbackMutationApplied) {
        rollbackMutationApplied = true;
        Reflect.defineProperty(target, 'burnDamagePenaltyActive', {
          ...before.burnDamagePenaltyActive, value: true
        });
      }
      return Reflect.defineProperty(target, field, descriptor);
    }
  });
  assert.throws(() => effects.addBurn(proxy, 3), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnDamagePenaltyActive'
      && error.reason === 'rollback_failure');
  assert.equal(rollbackMutationApplied, true);
  assert.deepEqual(snapshotBurnDescriptors(raw), {
    ...before,
    burnDamagePenaltyActive: { ...before.burnDamagePenaltyActive, value: true }
  }, 'rollback failure identifies the exact residual descriptor state');
}

// A Proxy may return false from a restore trap after applying the exact
// original descriptor. The verified descriptor set, not the trap's return
// value, determines whether rollback actually failed.
{
  const raw = makeTarget('burn-restore-false-after-success', {
    burnTurns: 2, burnDamagePenaltyActive: false, burnActionPending: true
  });
  const before = snapshotBurnDescriptors(raw);
  const proxy = new Proxy(raw, {
    set(target, field, value) {
      if (field === 'burnDamagePenaltyActive' && value === true) return true;
      return Reflect.set(target, field, value);
    },
    defineProperty(target, field, descriptor) {
      const accepted = Reflect.defineProperty(target, field, descriptor);
      if (field === 'burnDamagePenaltyActive'
          && descriptor.value === before.burnDamagePenaltyActive.value
          && accepted) return false;
      return accepted;
    }
  });
  assert.throws(() => effects.addBurn(proxy, 3), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnDamagePenaltyActive'
      && error.reason === 'write_failure');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'a false restore result is not a rollback failure when all original descriptors are restored');
}

// A descriptor trap can alter the unchanged clock during cleanse. The
// transaction must roll back the tuple and preserve the cleanse-specific
// invalid-clock error contract rather than leaking the generic Burn error.
{
  const raw = makeTarget('burn-cleanse-clock-mutated-during-transaction', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true
  });
  const before = snapshotBurnDescriptors(raw);
  const proxy = new Proxy(raw, {
    set(target, field, value) {
      if (field === 'burnActionPending' && value === false) {
        Reflect.defineProperty(target, 'burnTurns', {
          ...before.burnTurns, value: Number.MAX_SAFE_INTEGER + 1
        });
      }
      return Reflect.set(target, field, value);
    }
  });
  assert.throws(() => effects.cleanseBurnDamagePenalty(proxy, { source: 'proxy-contract' }), error =>
    error?.code === 'STRATEGY_BURN_CLEANSE_STATE_INVALID'
      && error.field === 'burnTurns'
      && error.reason === 'write_failure');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'a rejected re-entrant clock mutation restores the original Burn tuple');
}

// Cleansing is covered by the same transaction protocol; a swallowed second
// latch write cannot leave the first latch cleared on its own.
{
  const raw = makeTarget('burn-cleanse-set-no-op', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true
  });
  const before = snapshotBurnDescriptors(raw);
  const proxy = new Proxy(raw, {
    set(target, field, value) {
      if (field === 'burnActionPending' && value === false) return true;
      return Reflect.set(target, field, value);
    }
  });
  assert.throws(() => effects.cleanseBurnDamagePenalty(proxy, { source: 'proxy-contract' }), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnActionPending'
      && error.reason === 'write_failure');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'a partial Burn cleanse must restore both latches and the unchanged clock');
}

// A hostile status descriptor trap can replace shared Object/Reflect/Array
// methods after Burn preflight begins. The source captures all transaction
// primitives at module initialization, so the grant must still commit real
// descriptors instead of trusting a poisoned ambient reader or writer.
{
  const raw = makeTarget('burn-captured-intrinsics-success', {
    burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false
  });
  const originals = {
    getOwn: Object.getOwnPropertyDescriptor,
    define: Object.defineProperty,
    create: Object.create,
    hasOwn: Object.prototype.hasOwnProperty,
    objectIs: Object.is,
    includes: Array.prototype.includes,
    safeInteger: Number.isSafeInteger,
    mathMax: Math.max,
    reflectApply: Reflect.apply,
    reflectSet: Reflect.set,
    reflectDefine: Reflect.defineProperty
  };
  const before = snapshotBurnDescriptors(raw);
  let poisoned = false;
  let result = null;
  let failure = null;
  const proxy = new Proxy(raw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'burnTurns' && !poisoned) {
        poisoned = true;
        Object.getOwnPropertyDescriptor = function () { throw new Error('poisoned Object.getOwnPropertyDescriptor'); };
        Object.defineProperty = function () { throw new Error('poisoned Object.defineProperty'); };
        Object.create = function () { throw new Error('poisoned Object.create'); };
        Object.prototype.hasOwnProperty = function () { return false; };
        Object.is = function () { return false; };
        Array.prototype.includes = function () { return false; };
        Number.isSafeInteger = function () { return false; };
        Math.max = function () { throw new Error('poisoned Math.max'); };
        Reflect.apply = function () { throw new Error('poisoned Reflect.apply'); };
        Reflect.set = function () { return true; };
        Reflect.defineProperty = function () { return true; };
      }
      return originals.getOwn(target, field);
    }
  });
  try {
    result = effects.addBurn(proxy, 3);
  } catch (error) {
    failure = error;
  } finally {
    Object.getOwnPropertyDescriptor = originals.getOwn;
    Object.defineProperty = originals.define;
    Object.create = originals.create;
    Object.prototype.hasOwnProperty = originals.hasOwn;
    Object.is = originals.objectIs;
    Array.prototype.includes = originals.includes;
    Number.isSafeInteger = originals.safeInteger;
    Math.max = originals.mathMax;
    Reflect.apply = originals.reflectApply;
    Reflect.set = originals.reflectSet;
    Reflect.defineProperty = originals.reflectDefine;
  }
  assert.equal(poisoned, true,
    'the first Burn descriptor trap must poison ambient transaction intrinsics');
  assert.equal(failure, null,
    'captured Burn transaction methods must complete a real grant under ambient poisoning');
  assert.deepEqual(result, { turns: 3, outgoingDamagePenaltyActive: true });
  assert.deepEqual(snapshotBurnDescriptors(raw), {
    burnTurns: { ...before.burnTurns, value: 3 },
    burnDamagePenaltyActive: { ...before.burnDamagePenaltyActive, value: true },
    burnActionPending: { ...before.burnActionPending, value: false }
  }, 'captured methods must commit the exact intended Burn tuple');
}

// The failure path also needs captured setter/rollback methods. A swallowed
// final-latch setter must be detected and every original descriptor restored,
// even after the first descriptor trap poisons ambient inspection and write APIs.
{
  const raw = makeTarget('burn-captured-intrinsics-rollback', {
    burnTurns: 2, burnDamagePenaltyActive: false, burnActionPending: true
  });
  const originals = {
    getOwn: Object.getOwnPropertyDescriptor,
    define: Object.defineProperty,
    create: Object.create,
    hasOwn: Object.prototype.hasOwnProperty,
    objectIs: Object.is,
    includes: Array.prototype.includes,
    safeInteger: Number.isSafeInteger,
    mathMax: Math.max,
    reflectApply: Reflect.apply,
    reflectSet: Reflect.set,
    reflectDefine: Reflect.defineProperty
  };
  const before = snapshotBurnDescriptors(raw);
  let poisoned = false;
  let writeNoOp = false;
  let failure = null;
  const proxy = new Proxy(raw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'burnTurns' && !poisoned) {
        poisoned = true;
        Object.getOwnPropertyDescriptor = function () { throw new Error('poisoned descriptor read'); };
        Object.defineProperty = function () { throw new Error('poisoned descriptor write'); };
        Object.create = function () { throw new Error('poisoned Object.create'); };
        Object.prototype.hasOwnProperty = function () { return false; };
        Object.is = function () { return false; };
        Array.prototype.includes = function () { return false; };
        Number.isSafeInteger = function () { return false; };
        Math.max = function () { throw new Error('poisoned Math.max'); };
        Reflect.apply = function () { throw new Error('poisoned Reflect.apply'); };
        Reflect.set = function () { return true; };
        Reflect.defineProperty = function () { return true; };
      }
      return originals.getOwn(target, field);
    },
    set(target, field, value) {
      if (field === 'burnActionPending' && value === false) {
        writeNoOp = true;
        return true;
      }
      return originals.reflectSet(target, field, value, target);
    }
  });
  try {
    effects.addBurn(proxy, 3);
  } catch (error) {
    failure = error;
  } finally {
    Object.getOwnPropertyDescriptor = originals.getOwn;
    Object.defineProperty = originals.define;
    Object.create = originals.create;
    Object.prototype.hasOwnProperty = originals.hasOwn;
    Object.is = originals.objectIs;
    Array.prototype.includes = originals.includes;
    Number.isSafeInteger = originals.safeInteger;
    Math.max = originals.mathMax;
    Reflect.apply = originals.reflectApply;
    Reflect.set = originals.reflectSet;
    Reflect.defineProperty = originals.reflectDefine;
  }
  assert.equal(poisoned, true);
  assert.equal(writeNoOp, true,
    'the final Burn latch must exercise a swallowed write before rollback');
  assert.equal(failure?.code, 'STRATEGY_BURN_STATUS_STATE_INVALID');
  assert.equal(failure?.field, 'burnActionPending');
  assert.equal(failure?.reason, 'write_failure');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'captured descriptor and Reflect rollback methods must restore the exact original Burn tuple');
}



// Burn's own-data boundary must retain native error constructors even when a
// caller-controlled status Proxy poisons the page realm during reflection.
{
  const raw = makeTarget('burn-captured-type-error', { burnTurns: 2 ** 54 });
  const before = snapshotBurnDescriptors(raw);
  const nativeTypeError = globalThis.TypeError;
  const originalTypeError = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
  let poisonInstalled = false;
  let hostileConstructorCalls = 0;
  let failure = null;
  const proxy = new Proxy(raw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'burnTurns' && !poisonInstalled) {
        poisonInstalled = true;
        globalThis.TypeError = function HostileBurnTypeError() {
          hostileConstructorCalls += 1;
          return {};
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  try {
    effects.addBurn(proxy, 3);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(globalThis, 'TypeError', originalTypeError);
  }
  assert.equal(poisonInstalled, true, 'Burn descriptor trap must install the hostile TypeError');
  assert.ok(failure instanceof nativeTypeError,
    'Burn status rejection must use its captured native TypeError after a Proxy trap');
  assert.equal(failure.code, 'STRATEGY_BURN_STATUS_STATE_INVALID');
  assert.equal(failure.field, 'burnTurns');
  assert.equal(failure.reason, 'invalid_value');
  assert.equal(hostileConstructorCalls, 0,
    'Burn status rejection must never dispatch through the poisoned TypeError constructor');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'invalid Burn state must remain unchanged after hostile constructor poisoning');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'TypeError'), originalTypeError);
}

// The legacy cleanse-specific invalid-clock diagnostic is also constructed
// after descriptor traps and must not resolve the ambient Error constructor.
{
  const raw = makeTarget('burn-cleanse-captured-error', { burnTurns: 2 ** 54 });
  const before = snapshotBurnDescriptors(raw);
  const nativeError = globalThis.Error;
  const originalError = Object.getOwnPropertyDescriptor(globalThis, 'Error');
  let poisonInstalled = false;
  let hostileConstructorCalls = 0;
  let failure = null;
  const proxy = new Proxy(raw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'burnTurns' && !poisonInstalled) {
        poisonInstalled = true;
        globalThis.Error = function HostileBurnError() {
          hostileConstructorCalls += 1;
          return {};
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  try {
    effects.cleanseBurnDamagePenalty(proxy, { source: 'hostile-constructor-contract' });
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(globalThis, 'Error', originalError);
  }
  assert.equal(poisonInstalled, true, 'Burn cleanse descriptor trap must install the hostile Error');
  assert.ok(failure instanceof nativeError,
    'Burn cleanse rejection must use its captured native Error after a Proxy trap');
  assert.equal(failure.code, 'STRATEGY_BURN_CLEANSE_STATE_INVALID');
  assert.equal(failure.field, 'burnTurns');
  assert.equal(failure.reason, 'invalid_value');
  assert.equal(hostileConstructorCalls, 0,
    'Burn cleanse rejection must never dispatch through the poisoned Error constructor');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'rejected Burn cleanse must preserve the complete original counter tuple');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'Error'), originalError);
}

// A duration rejection can happen after the vacancy descriptor trap has
// poisoned TypeError. The input boundary must use the captured constructor too.
{
  const raw = makeTarget('burn-captured-input-type-error');
  const nativeTypeError = globalThis.TypeError;
  const originalTypeError = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
  const before = snapshotBurnDescriptors(raw);
  let poisonInstalled = false;
  let hostileConstructorCalls = 0;
  let failure = null;
  const proxy = new Proxy(raw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'slotVacant' && !poisonInstalled) {
        poisonInstalled = true;
        globalThis.TypeError = function HostileBurnInputTypeError() {
          hostileConstructorCalls += 1;
          return {};
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  try {
    effects.addBurn(proxy, 1.5);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(globalThis, 'TypeError', originalTypeError);
  }
  assert.equal(poisonInstalled, true);
  assert.ok(failure instanceof nativeTypeError);
  assert.equal(failure.message, 'Burn duration must be explicitly supplied');
  assert.equal(hostileConstructorCalls, 0);
  assert.deepEqual(snapshotBurnDescriptors(raw), before);
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'TypeError'), originalTypeError);
}

// Burn vacancy validation is own-data based. A Proxy cannot hide a real
// vacancy by lying through [[Get]], and that [[Get]] trap is never dispatched.
{
  const raw = makeTarget('burn-vacant-slot-proxy');
  Object.defineProperty(raw, 'slotVacant', {
    value: true, writable: true, enumerable: true, configurable: true
  });
  const before = snapshotBurnDescriptors(raw);
  let vacancyGetCalls = 0;
  const proxy = new Proxy(raw, {
    get(target, key, receiver) {
      if (key === 'slotVacant') {
        vacancyGetCalls += 1;
        return false;
      }
      return Reflect.get(target, key, receiver);
    }
  });
  assert.throws(() => effects.addBurn(proxy, 3), error =>
    error.code === 'STRATEGY_VACANT_SLOT_NOT_COMBATANT');
  assert.equal(vacancyGetCalls, 0,
    'Burn vacancy validation must inspect own data descriptors, not dispatch Proxy [[Get]]');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'vacant-slot rejection must occur before Burn counters are mutated');
}

// An inherited vacancy marker is not a valid combatant identity either.
{
  const raw = makeTarget('burn-inherited-vacancy-proxy');
  delete raw.slotVacant;
  const prototype = Object.create(Object.getPrototypeOf(raw));
  Object.defineProperty(prototype, 'slotVacant', {
    value: true, writable: true, enumerable: true, configurable: true
  });
  Object.setPrototypeOf(raw, prototype);
  const before = snapshotBurnDescriptors(raw);
  let vacancyGetCalls = 0;
  const proxy = new Proxy(raw, {
    get(target, key, receiver) {
      if (key === 'slotVacant') {
        vacancyGetCalls += 1;
        return false;
      }
      return Reflect.get(target, key, receiver);
    }
  });
  let failure;
  try {
    effects.addBurn(proxy, 3);
  } catch (error) {
    failure = error;
  }
  assert.equal(failure?.code, 'STRATEGY_BURN_STATUS_STATE_INVALID');
  assert.equal(failure?.field, 'slotVacant');
  assert.equal(failure?.reason, 'untrusted_missing_own_data',
    'the unbranded Proxy is rejected before its reported prototype can be trusted');
  assert.equal(vacancyGetCalls, 0,
    'Burn must reject inherited vacancy markers without consulting Proxy [[Get]]');
  assert.deepEqual(snapshotBurnDescriptors(raw), before);
}

// Own slotVacant accessors are rejected without invoking their getter.
{
  const raw = makeTarget('burn-vacancy-accessor');
  let getterCalls = 0;
  Object.defineProperty(raw, 'slotVacant', {
    configurable: true,
    get() { getterCalls += 1; return false; }
  });
  const before = snapshotBurnDescriptors(raw);
  assert.throws(() => effects.addBurn(raw, 3), error =>
    error.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'slotVacant'
      && error.reason === 'accessor');
  assert.equal(getterCalls, 0, 'Burn vacancy validation must not invoke an own accessor');
  assert.deepEqual(snapshotBurnDescriptors(raw), before);
}

// An extensible Engine-owned target may not be wrapped in a Proxy that
// lies about its prototype to hide an inherited active vacancy marker. The
// exact Engine-owned identity does not transfer through the wrapper.
{
  const raw = makeTarget('burn-proxy-reported-null-prototype');
  delete raw.slotVacant;
  const originalPrototype = Object.getPrototypeOf(raw);
  const inheritedPrototype = Object.create(originalPrototype);
  Object.defineProperty(inheritedPrototype, 'slotVacant', {
    value: true, writable: true, enumerable: true, configurable: true
  });
  Object.setPrototypeOf(raw, inheritedPrototype);
  const before = snapshotBurnDescriptors(raw);
  let getPrototypeOfCalls = 0;
  const proxy = new Proxy(raw, {
    getPrototypeOf() {
      getPrototypeOfCalls += 1;
      return null;
    }
  });
  let failure;
  try {
    effects.addBurn(proxy, 3);
  } catch (error) {
    failure = error;
  }
  assert.equal(failure?.code, 'STRATEGY_BURN_STATUS_STATE_INVALID');
  assert.equal(failure?.field, 'slotVacant');
  assert.equal(failure?.reason, 'untrusted_missing_own_data');
  assert.equal(getPrototypeOfCalls, 0,
    'an unbranded Proxy cannot supply prototype evidence for missing slotVacant');
  assert.deepEqual(snapshotBurnDescriptors(raw), before,
    'a rejected prototype-hiding Proxy leaves the Burn tuple unchanged');
  assert.equal(Object.getPrototypeOf(raw), inheritedPrototype,
    'the fixture retains its exact inherited vacancy source');
}

// Owner-start preflights every target-owned DoT tuple before the first tick.
// A malformed later Burn row must not be discovered after Poison has damaged
// the recipient or the phase marker has been consumed.
{
  const target = makeTarget('owner-start-preflight-burn-accessor', {
    poisonTurns: 2,
    poisoned: true
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'burnTurns', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('Burn getter must not execute during owner-start preflight');
    }
  });

  assert.throws(() => effects.tickStartOfOwnerTurn(target), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnTurns' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(target.hp, 1000,
    'Poison must not tick before the malformed later Burn tuple is rejected');
  assert.equal(target.poisonTurns, 2);
  assert.equal(target.poisoned, true);
  assert.equal(target.dotOwnerStartTicksApplied, false,
    'failed full-status preflight must leave the owner-start phase retryable');
}

// Shield absorption ambiguity is a predictable failure of every positive
// damage tick. Preflight it before the DoT phase marker or any earlier tick.
{
  const target = makeTarget('owner-start-preflight-shield-ambiguity', {
    poisonTurns: 1,
    poisoned: true,
    shield: 35,
    oathShieldLayer: { remaining: 20, capacity: 20, turnsRemaining: 1 }
  });
  const before = {
    hp: target.hp,
    shield: target.shield,
    oathShieldLayer: structuredClone(target.oathShieldLayer),
    poisonTurns: target.poisonTurns,
    poisoned: target.poisoned,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied
  };
  assert.throws(() => effects.tickStartOfOwnerTurn(target), error =>
    error?.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'
      && error.layers.includes('oathshield')
      && error.layers.includes('generic'));
  assert.deepEqual({
    hp: target.hp,
    shield: target.shield,
    oathShieldLayer: target.oathShieldLayer,
    poisonTurns: target.poisonTurns,
    poisoned: target.poisoned,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied
  }, before, 'ambiguous shield allocation must not consume or partially apply the DoT phase');
}

// The Burn tick uses the already captured own-data tuple instead of rereading
// the caller Proxy's mutable properties after a prior descriptor callback.
{
  const target = makeTarget('owner-start-burn-descriptor-snapshot', {
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  let burnGetCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, field, receiver) {
      if (field === 'burnTurns' || field === 'burnDamagePenaltyActive') {
        burnGetCalls += 1;
        return field === 'burnTurns' ? 0 : false;
      }
      return Reflect.get(inner, field, receiver);
    }
  });
  const events = effects.tickStartOfOwnerTurn(proxy);
  const burnTick = events.find(event => event && event.tag === 'burn_tick');
  assert.ok(burnTick);
  assert.equal(burnTick.dealt, 10);
  assert.equal(burnGetCalls, 0);
  assert.equal(target.hp, 990,
    'Burn tick damage uses the descriptor-backed two-turn state, not the Proxy get result');
}

// The exported Burn tick helper must not accept a caller-forged validated
// snapshot. The owner-start transaction has a private snapshot entry point;
// public direct calls re-inspect the target tuple before applying damage.
{
  const target = makeTarget('burn-public-forged-snapshot', {
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'burnTurns', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('public Burn helper must not execute the forged snapshot path');
    }
  });
  const beforeHp = target.hp;
  const forgedStatusSnapshot = {
    turns: 1,
    outgoingDamagePenaltyActive: false,
    descriptors: {}
  };

  assert.throws(() => effects.tickBurnWhenDue(target, {
    outgoingPenaltyForAction: false,
    statusSnapshot: forgedStatusSnapshot
  }), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnTurns' && error.reason === 'accessor');
  assert.equal(getterCalls, 0,
    'the public helper must reject the own accessor from descriptors without invoking it');
  assert.equal(target.hp, beforeHp,
    'a forged public snapshot cannot apply Burn damage to an invalid target tuple');
  assert.equal(target.dotOwnerStartTicksApplied, false);
}

// The public standalone Burn consumer uses exactly one caller-facing
// alive decision. A Proxy that changes its answer on a second [[Get]] must
// not cause the same tick to be skipped after its rollback snapshot.
{
  const target = makeTarget('burn-direct-tick-single-alive-snapshot', {
    hp: 1000,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  let aliveGetCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, field, receiver) {
      if (field === 'alive') {
        aliveGetCalls += 1;
        return aliveGetCalls === 1;
      }
      return Reflect.get(inner, field, receiver);
    }
  });

  const event = effects.tickBurnWhenDue(proxy, { outgoingPenaltyForAction: false });
  assert.equal(aliveGetCalls, 0,
    'standalone Burn captures own-data liveness without invoking the Proxy [[Get]] trap');
  assert.equal(event.dealt, 10,
    'the first captured alive value remains authoritative for the standalone tick');
  assert.equal(target.hp, 990);
}

// The public standalone Burn consumer must roll back its prior damage
// when the final-action latch setter acknowledges a no-op. The latch write is
// intentionally after applyDamage, so the failure below proves HP and shield
// state return to their exact pre-tick descriptors.
{
  const target = makeTarget('burn-direct-tick-noop-latch', {
    hp: 1000,
    shield: 4,
    // The full Burn damage is absorbed by this exact nested layer so the
    // rollback must restore layer.remaining as well as aggregate shield/HP.
    oathShieldLayer: { remaining: 4, capacity: 4, turnsRemaining: 1 },
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeShield = Object.getOwnPropertyDescriptor(target, 'shield');
  const layer = target.oathShieldLayer;
  const beforeLayerDescriptor = Object.getOwnPropertyDescriptor(target, 'oathShieldLayer');
  const beforeLayerRemaining = Object.getOwnPropertyDescriptor(layer, 'remaining');
  const beforeBurn = snapshotBurnDescriptors(target);
  let damagePrecededLatch = false;
  const proxy = new Proxy(target, {
    set(inner, field, value, receiver) {
      if (field === 'burnActionPending') {
        damagePrecededLatch = inner.hp < 1000 || inner.shield < 4;
        return true;
      }
      return Reflect.set(inner, field, value, receiver);
    }
  });

  assert.throws(() => effects.tickBurnWhenDue(proxy, {
    outgoingPenaltyForAction: true
  }), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnActionPending'
      && error.reason === 'write_failure');
  assert.equal(damagePrecededLatch, true,
    'the Proxy latch callback must run after the standalone Burn tick damaged its target');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp,
    'a rejected standalone latch write restores the already-applied Burn HP damage');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'shield'), beforeShield,
    'a rejected standalone latch write restores aggregate shield consumed by the tick');
  assert.strictEqual(Object.getOwnPropertyDescriptor(target, 'oathShieldLayer').value, layer,
    'the rollback preserves the exact caller-owned Oath layer object');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'oathShieldLayer'), beforeLayerDescriptor,
    'a rejected standalone latch write restores the Oath layer parent descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(layer, 'remaining'), beforeLayerRemaining,
    'a rejected standalone latch write restores the nested Oath layer balance');
  assert.deepEqual(snapshotBurnDescriptors(target), beforeBurn,
    'the Burn tuple remains at its original descriptor set');
}

// A Burn latch setter can also publish the attempted value and then throw.
// The Burn tuple writer restores its own fields; the outer direct-tick boundary
// must additionally restore damage applied before that callback.
{
  const target = makeTarget('burn-direct-tick-throw-after-latch', {
    hp: 1000,
    shield: 4,
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeShield = Object.getOwnPropertyDescriptor(target, 'shield');
  const beforeBurn = snapshotBurnDescriptors(target);
  let damagePrecededLatch = false;
  const proxy = new Proxy(target, {
    set(inner, field, value, receiver) {
      if (field === 'burnActionPending') {
        damagePrecededLatch = inner.hp < 1000 || inner.shield < 4;
        Reflect.defineProperty(inner, field, {
          ...Object.getOwnPropertyDescriptor(inner, field), value
        });
        throw new Error('injected standalone Burn latch write failure after damage');
      }
      return Reflect.set(inner, field, value, receiver);
    }
  });

  assert.throws(() => effects.tickBurnWhenDue(proxy, {
    outgoingPenaltyForAction: true
  }), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnActionPending'
      && error.reason === 'write_failure');
  assert.equal(damagePrecededLatch, true);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp,
    'throw-after-write restores Burn tick HP damage');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'shield'), beforeShield,
    'throw-after-write restores shield consumed by Burn tick');
  assert.deepEqual(snapshotBurnDescriptors(target), beforeBurn,
    'throw-after-write restores the complete Burn status tuple');
}

// The owner-end receipt must reuse the captured Burn write value instead of
// reading burnActionPending back through a caller Proxy after the tuple commit.
{
  const target = makeTarget('burn-owner-end-receipt-snapshot', {
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    dotOwnerStartTicksApplied: true
  });
  let burnActionPendingGetCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, field, receiver) {
      if (field === 'burnActionPending') {
        burnActionPendingGetCalls += 1;
        throw new Error('owner-end receipt must not reread the caller Burn latch');
      }
      return Reflect.get(inner, field, receiver);
    }
  });

  const receipt = effects.advanceOwnerTurn(proxy);
  assert.equal(burnActionPendingGetCalls, 0,
    'owner-end validation, commit and receipt must not invoke Proxy [[Get]] for the Burn latch');
  assert.equal(target.burnTurns, 0,
    'owner-end must commit the captured one-turn Burn decrement');
  assert.equal(target.burnDamagePenaltyActive, false,
    'owner-end must clear the outgoing penalty when the captured clock expires');
  assert.equal(target.burnActionPending, false,
    'owner-end must clear the pending action latch');
  assert.equal(receipt.burnActionPending, false,
    'the receipt must report the exact committed Burn latch without a post-commit caller read');
  assert.equal(receipt.dotDurationAfter.burnTurns, 0,
    'the duration receipt must report the same committed Burn clock');
}


{
  const target = makeTarget('burn-alive-own-accessor', {
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: false
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'alive', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return true; }
  });
  const hpBefore = target.hp;
  assert.throws(() => effects.tickBurnWhenDue(target), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'alive' && error.reason === 'accessor');
  assert.equal(getterCalls, 0, 'standalone Burn must not invoke an own alive accessor');
  assert.equal(target.hp, hpBefore, 'unsafe liveness must reject before Burn damage');
  assert.equal(target.burnTurns, 1);
}

// A callback on the first transaction field can change liveness after the
// public entrypoint's initial own-data read but before the snapshot captures
// alive. The standalone Burn tick must use the transaction-bound false value.
{
  const target = makeTarget('burn-dead-during-transaction-snapshot', {
    hp: 1000,
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  let hpDescriptorMutationApplied = false;
  let aliveGetCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'hp' && !hpDescriptorMutationApplied) {
        hpDescriptorMutationApplied = true;
        const alive = Reflect.getOwnPropertyDescriptor(inner, 'alive');
        Object.defineProperty(inner, 'alive', { ...alive, value: false });
      }
      return Reflect.getOwnPropertyDescriptor(inner, field);
    },
    get(inner, field, receiver) {
      if (field === 'alive') {
        aliveGetCalls += 1;
        throw new Error('standalone Burn must not use Proxy [[Get]] for liveness');
      }
      return Reflect.get(inner, field, receiver);
    }
  });

  const event = effects.tickBurnWhenDue(proxy);
  assert.equal(event, null,
    'a target made dead during transaction snapshot must not receive a standalone Burn tick');
  assert.equal(hpDescriptorMutationApplied, true,
    'the caller mutation occurs inside the transaction snapshot after the initial alive read');
  assert.equal(target.alive, false, 'the caller-published liveness change is preserved');
  assert.equal(target.hp, 1000, 'the stale pre-snapshot true value must not apply Burn damage');
  assert.equal(target.burnTurns, 1);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, false);
  assert.equal(aliveGetCalls, 0, 'standalone Burn liveness remains descriptor-only');
}

// The standalone Burn liveness read must be rebound after the transaction
// snapshot. The fifth alive descriptor request is the first post-snapshot read;
// its Proxy trap publishes a new value but returns the stale descriptor. The
// full snapshot confirmation must detect the mixed decision before damage.
{
  const target = makeTarget('burn-standalone-snapshot-alive', {
    hp: 1000,
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  let aliveDescriptorCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'alive') {
        aliveDescriptorCalls += 1;
        if (aliveDescriptorCalls === 5) {
          const stale = Reflect.getOwnPropertyDescriptor(inner, 'alive');
          Object.defineProperty(inner, 'alive', { ...stale, value: false });
          return stale;
        }
      }
      return Reflect.getOwnPropertyDescriptor(inner, field);
    },
    get(inner, field, receiver) {
      if (field === 'alive') throw new Error('standalone Burn must not use Proxy [[Get]] for liveness');
      return Reflect.get(inner, field, receiver);
    }
  });

  assert.throws(() => effects.tickBurnWhenDue(proxy), error =>
    error?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && error.field === 'alive'
      && error.reason === 'read_set_changed_after_preflight',
    'a post-snapshot liveness callback cannot authorize Burn from a stale descriptor');
  assert.equal(aliveDescriptorCalls >= 6, true,
    'the callback is followed by a full transaction read-set confirmation');
  assert.equal(target.alive, false,
    'the caller-published liveness mutation is preserved by rollback');
  assert.equal(target.hp, 1000, 'the stale pre-snapshot alive decision cannot apply Burn damage');
  assert.equal(target.burnTurns, 1);
  assert.equal(target.burnActionPending, false);
}

// Standalone Burn binds its 1%-maxHP damage to an own-data snapshot. A
// caller Proxy's ordinary maxHP [[Get]] cannot substitute a different amount.
{
  const target = makeTarget('burn-direct-tick-maxhp-get-trap', {
    hp: 1000, burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  let maxHPGetCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, field, receiver) {
      if (field === 'maxHP') {
        maxHPGetCalls += 1;
        return 1;
      }
      return Reflect.get(inner, field, receiver);
    }
  });

  const event = effects.tickBurnWhenDue(proxy);
  assert.equal(maxHPGetCalls, 0,
    'standalone Burn damage must not use caller Proxy [[Get]] for maxHP');
  assert.equal(event.dealt, 10,
    'standalone Burn uses 1% of the captured own-data maxHP, not the Proxy get result');
  assert.equal(target.hp, 990);
}

// An own maxHP accessor is rejected before the standalone tick can damage
// HP or consume shield state.
{
  const target = makeTarget('burn-direct-tick-maxhp-accessor', {
    hp: 1000, burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  let getterCalls = 0;
  Object.defineProperty(target, 'maxHP', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('standalone Burn must not execute maxHP accessors');
    }
  });

  assert.throws(() => effects.tickBurnWhenDue(target), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'maxHP' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, false);
}

// A descriptor callback during the transaction snapshot can publish a newer
// maxHP. The stale amount must be rejected before HP is changed, while the
// callback's independent maxHP publication remains intact.
{
  const target = makeTarget('burn-direct-tick-maxhp-snapshot-drift', {
    hp: 1000, burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  const originalMaxHP = Object.getOwnPropertyDescriptor(target, 'maxHP');
  let changed = false;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'hp' && !changed) {
        changed = true;
        Object.defineProperty(inner, 'maxHP', { ...originalMaxHP, value: 2000 });
      }
      return Reflect.getOwnPropertyDescriptor(inner, field);
    }
  });
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');

  assert.throws(() => effects.tickBurnWhenDue(proxy), error =>
    error?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && error.field === 'maxHP'
      && error.reason === 'read_set_changed_after_preflight');
  assert.equal(changed, true,
    'the independent maxHP publication occurs during transaction snapshot capture');
  assert.equal(target.maxHP, 2000,
    'rollback preserves a caller-published maxHP input that was not a transaction destination');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp,
    'stale standalone Burn damage never reaches HP');
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnActionPending, false);
}

// If maxHP changes from the HP destination's write callback, the standalone
// helper rolls back its own damage while preserving that newer input.
{
  const target = makeTarget('burn-direct-tick-maxhp-commit-drift', {
    hp: 1000, burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  });
  const originalMaxHP = Object.getOwnPropertyDescriptor(target, 'maxHP');
  let changed = false;
  const proxy = new Proxy(target, {
    set(inner, field, value, receiver) {
      if (field === 'hp' && !changed) {
        changed = true;
        Object.defineProperty(inner, 'maxHP', { ...originalMaxHP, value: 2000 });
      }
      return Reflect.set(inner, field, value, inner);
    }
  });
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');

  assert.throws(() => effects.tickBurnWhenDue(proxy), error =>
    error?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && error.field === 'maxHP'
      && error.reason === 'read_set_changed_after_preflight');
  assert.equal(changed, true,
    'the independent maxHP publication occurs during damage commit');
  assert.equal(target.maxHP, 2000,
    'the newer maxHP input is not erased by damage rollback');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp,
    'the HP write from the stale damage snapshot is rolled back');
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnActionPending, false);
}

console.log('Burn own-data contract passed: safe durations, application, owner-turn and cleanse consumers, snapshot-backed receipts, no getter execution and no partial mutation.');
