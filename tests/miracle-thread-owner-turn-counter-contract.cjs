'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

function makeActor(id, overrides = {}) {
  return effects.makeCombatant({ id, side: 'ally', maxHP: 1000, hp: 1000, ...overrides });
}

function assertRejectedWithoutOwnerEndMutation(actor, reason) {
  const before = {
    burnTurns: actor.burnTurns,
    burnDamagePenaltyActive: actor.burnDamagePenaltyActive,
    burnActionPending: actor.burnActionPending,
    dotOwnerStartTicksApplied: actor.dotOwnerStartTicksApplied,
    oathShieldCooldown: actor.oathShieldCooldown
  };
  let error;
  try { effects.advanceOwnerTurn(actor); } catch (caught) { error = caught; }
  assert.ok(error, 'invalid Miracle Thread owner-turn counter must reject');
  assert.equal(error.code, 'STRATEGY_MIRACLE_THREAD_HEAL_CUT_STATE_INVALID');
  assert.equal(error.field, 'miracleThreadHealCut');
  assert.equal(error.reason, reason);
  assert.equal(actor.burnTurns, before.burnTurns);
  assert.equal(actor.burnDamagePenaltyActive, before.burnDamagePenaltyActive);
  assert.equal(actor.burnActionPending, before.burnActionPending);
  assert.equal(actor.dotOwnerStartTicksApplied, before.dotOwnerStartTicksApplied);
  assert.equal(actor.oathShieldCooldown, before.oathShieldCooldown);
}

// Normal countdown decrements exactly once; zero remains a no-op.
{
  const actor = makeActor('miracle-thread-safe-countdown', { miracleThreadHealCut: 2 });
  effects.advanceOwnerTurn(actor);
  assert.equal(actor.miracleThreadHealCut, 1);
  effects.advanceOwnerTurn(actor);
  assert.equal(actor.miracleThreadHealCut, 0);
  effects.advanceOwnerTurn(actor);
  assert.equal(actor.miracleThreadHealCut, 0);
}

// Unsafe owner-turn durations fail before unrelated countdowns or Burn latches mutate.
{
  const actor = makeActor('miracle-thread-unsafe-clock', {
    miracleThreadHealCut: 2 ** 54,
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    dotOwnerStartTicksApplied: true, oathShieldCooldown: 2
  });
  assertRejectedWithoutOwnerEndMutation(actor, 'invalid_value');
}

// Own getter is rejected by descriptor without executing it.
{
  const actor = makeActor('miracle-thread-own-accessor', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    dotOwnerStartTicksApplied: true, oathShieldCooldown: 2
  });
  let getterCalls = 0;
  Object.defineProperty(actor, 'miracleThreadHealCut', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 1; }
  });
  assertRejectedWithoutOwnerEndMutation(actor, 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(
    Object.getOwnPropertyDescriptor(actor, 'miracleThreadHealCut'), 'value'), false);
}

// Inherited values are not a fallback and inherited getters remain inert.
{
  const actor = makeActor('miracle-thread-inherited-accessor', {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    dotOwnerStartTicksApplied: true, oathShieldCooldown: 2
  });
  delete actor.miracleThreadHealCut;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(actor));
  Object.defineProperty(prototype, 'miracleThreadHealCut', {
    configurable: true, get() { getterCalls += 1; return 1; }
  });
  Object.setPrototypeOf(actor, prototype);
  assertRejectedWithoutOwnerEndMutation(actor, 'missing_own_data');
  assert.equal(getterCalls, 0);
}

// Proxy descriptor exceptions are normalized without ordinary get access.
{
  const actor = makeActor('miracle-thread-proxy-reflection', {
    miracleThreadHealCut: 2, burnTurns: 2,
    burnDamagePenaltyActive: true, burnActionPending: true,
    dotOwnerStartTicksApplied: true, oathShieldCooldown: 2
  });
  let descriptorCalls = 0;
  let getCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'miracleThreadHealCut') {
        descriptorCalls += 1;
        throw new Error('private Miracle Thread reflection detail');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'miracleThreadHealCut') getCalls += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  assertRejectedWithoutOwnerEndMutation(proxy, 'reflection_failure');
  assert.equal(descriptorCalls, 1);
  assert.equal(getCalls, 0);
  assert.equal(actor.miracleThreadHealCut, 2);
}

// The counter is required to be writable even when the current value is zero.
{
  const actor = makeActor('miracle-thread-non-writable-zero', { miracleThreadHealCut: 0 });
  Object.defineProperty(actor, 'miracleThreadHealCut', {
    configurable: true, enumerable: true, writable: false, value: 0
  });
  assertRejectedWithoutOwnerEndMutation(actor, 'not_writable');
  assert.equal(Object.getOwnPropertyDescriptor(actor, 'miracleThreadHealCut').writable, false);
}

// Malformed negative and non-integer states are rejected, not normalized.
for (const value of [-1, 1.5, NaN, Infinity, '1', null]) {
  const actor = makeActor('miracle-thread-invalid-' + String(value), { miracleThreadHealCut: value });
  assertRejectedWithoutOwnerEndMutation(actor, 'invalid_value');
}

console.log('Miracle Thread owner-turn counter contract passed: own writable safe-integer snapshot, exact decrement and no mutation on invalid state.');
