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

function assertRejectedWithoutCooldownMutation(actor, reason) {
  const cooldownDescriptorBefore = Object.getOwnPropertyDescriptor(actor, 'oathShieldCooldown');
  const before = {
    miracleThreadHealCut: actor.miracleThreadHealCut,
    burnTurns: actor.burnTurns,
    burnDamagePenaltyActive: actor.burnDamagePenaltyActive,
    burnActionPending: actor.burnActionPending,
    poisonTurns: actor.poisonTurns,
    poisoned: actor.poisoned,
    dotOwnerStartTicksApplied: actor.dotOwnerStartTicksApplied
  };
  assert.throws(() => effects.advanceOwnerTurn(actor), error =>
    error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
      && error.field === 'oathShieldCooldown'
      && error.reason === reason);
  assert.equal(actor.miracleThreadHealCut, before.miracleThreadHealCut);
  assert.equal(actor.burnTurns, before.burnTurns);
  assert.equal(actor.burnDamagePenaltyActive, before.burnDamagePenaltyActive);
  assert.equal(actor.burnActionPending, before.burnActionPending);
  assert.equal(actor.poisonTurns, before.poisonTurns);
  assert.equal(actor.poisoned, before.poisoned);
  assert.equal(actor.dotOwnerStartTicksApplied, before.dotOwnerStartTicksApplied);
  assert.deepEqual(Object.getOwnPropertyDescriptor(actor, 'oathShieldCooldown'),
    cooldownDescriptorBefore, 'failed preflight must preserve the exact cooldown descriptor');
}

// Oath Shield cooldown is a strict own nonnegative safe-integer counter.
// Reject malformed values before any unrelated owner-end clock/latch moves.
for (const invalidValue of [-1, 1.5, NaN, Infinity, 2 ** 53, '2', null, true]) {
  const actor = makeActor('oath-cooldown-invalid-' + String(invalidValue), {
    oathShieldCooldown: invalidValue,
    miracleThreadHealCut: 1,
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    poisonTurns: 2, poisoned: true, dotOwnerStartTicksApplied: true
  });
  assertRejectedWithoutCooldownMutation(actor, 'invalid_value');
}

// Own accessor and inherited cooldown values are rejected without invoking
// their getters or consuming any other owner-turn state.
{
  const actor = makeActor('oath-cooldown-own-accessor', {
    oathShieldCooldown: 2,
    miracleThreadHealCut: 1,
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    poisonTurns: 2, poisoned: true, dotOwnerStartTicksApplied: true
  });
  let getterCalls = 0;
  Object.defineProperty(actor, 'oathShieldCooldown', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 2; }
  });
  assertRejectedWithoutCooldownMutation(actor, 'accessor');
  assert.equal(getterCalls, 0);
}
{
  const actor = makeActor('oath-cooldown-inherited-accessor', {
    oathShieldCooldown: 2,
    miracleThreadHealCut: 1,
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    poisonTurns: 2, poisoned: true, dotOwnerStartTicksApplied: true
  });
  delete actor.oathShieldCooldown;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(actor));
  Object.defineProperty(prototype, 'oathShieldCooldown', {
    configurable: true,
    get() { getterCalls += 1; return 2; }
  });
  Object.setPrototypeOf(actor, prototype);
  assertRejectedWithoutCooldownMutation(actor, 'inherited_property');
  assert.equal(getterCalls, 0);
}

// Descriptor reflection failures are normalized and never fall back to [[Get]].
{
  const actor = makeActor('oath-cooldown-proxy-reflection', {
    oathShieldCooldown: 2,
    miracleThreadHealCut: 1,
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    poisonTurns: 2, poisoned: true, dotOwnerStartTicksApplied: true
  });
  let descriptorCalls = 0;
  let getCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'oathShieldCooldown') {
        descriptorCalls += 1;
        throw new Error('private Oath cooldown reflection detail');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'oathShieldCooldown') getCalls += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  assert.throws(() => effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
      && error.field === 'oathShieldCooldown'
      && error.reason === 'reflection_failure');
  assert.equal(descriptorCalls, 1);
  assert.equal(getCalls, 0);
  assert.equal(actor.oathShieldCooldown, 2);
  assert.equal(actor.miracleThreadHealCut, 1);
  assert.equal(actor.poisonTurns, 2);
  assert.equal(actor.dotOwnerStartTicksApplied, true);
}

// Positive cooldowns must be writable, but a zero non-writable counter is a
// valid no-op. Legacy actors without the field retain an undefined receipt.
{
  const actor = makeActor('oath-cooldown-positive-readonly', {
    oathShieldCooldown: 2,
    miracleThreadHealCut: 1,
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    poisonTurns: 2, poisoned: true, dotOwnerStartTicksApplied: true
  });
  Object.defineProperty(actor, 'oathShieldCooldown', {
    value: 2, writable: false, enumerable: true, configurable: true
  });
  assertRejectedWithoutCooldownMutation(actor, 'not_writable');
}
{
  const actor = makeActor('oath-cooldown-zero-readonly', {
    oathShieldCooldown: 0
  });
  Object.defineProperty(actor, 'oathShieldCooldown', {
    value: 0, writable: false, enumerable: true, configurable: true
  });
  const receipt = effects.advanceOwnerTurn(actor);
  assert.equal(receipt.oathShieldCooldown, 0);
  assert.equal(actor.oathShieldCooldown, 0);
}
{
  const actor = makeActor('oath-cooldown-legacy-absent', {
    miracleThreadHealCut: 1,
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: true,
    poisonTurns: 1, poisoned: true, dotOwnerStartTicksApplied: true
  });
  delete actor.oathShieldCooldown;
  const receipt = effects.advanceOwnerTurn(actor);
  assert.equal(receipt.oathShieldCooldown, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'oathShieldCooldown'), false);
  assert.equal(actor.miracleThreadHealCut, 0);
  assert.equal(actor.burnTurns, 0);
  assert.equal(actor.poisonTurns, 0);
  assert.equal(actor.poisoned, false);
  assert.equal(actor.dotOwnerStartTicksApplied, false);
}

console.log('Miracle Thread owner-turn counter contract passed: own writable safe-integer snapshot, exact decrement and no mutation on invalid state.');
