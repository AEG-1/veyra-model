'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

function makeActor(id, overrides = {}) {
  return effects.makeCombatant({
    id,
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    ...overrides
  });
}

function prepare(actor) {
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
  return lifecycle.prepareActorTurn([actor], actor.id);
}

function assertRejectedWithoutOwnerStartMutation(actor, field, reason) {
  let error;
  try {
    prepare(actor);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, field + ' must be rejected before owner-start work');
  assert.equal(error.code, 'NATIVE_TURN_STATUS_STATE_INVALID');
  assert.equal(error.field, field);
  assert.equal(error.reason, reason);
  assert.equal(Object.prototype.hasOwnProperty.call(error, 'value'), false,
    'counter diagnostics must not retain the raw field value');
  assert.equal(Object.prototype.hasOwnProperty.call(error, 'actorId'), false,
    'counter diagnostics must not retain a combatant identity');
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'rejected status input must not mark the owner-start DOT phase as applied');
  assert.equal(actor.hp, 1000, 'rejected status input must not apply owner-start damage');
}

{
  const valid = makeActor('native-counter-valid', { poisonTurns: 1, bleedStacks: 0, bleedTurns: 0 });
  const result = prepare(valid);
  assert.equal(result.skip, false);
  assert.equal(valid.dotOwnerStartTicksApplied, true);
  assert.equal(valid.hp, 990,
    'a validated own-data Poison counter still runs its ordinary owner-start tick');
}

{
  const actor = makeActor('native-counter-own-accessor');
  let getterCalls = 0;
  Object.defineProperty(actor, 'poisonTurns', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 0;
    }
  });
  assertRejectedWithoutOwnerStartMutation(actor, 'poisonTurns', 'accessor');
  assert.equal(getterCalls, 0, 'own status-counter getter must never execute');
}

{
  const actor = makeActor('native-counter-inherited-accessor');
  delete actor.bleedTurns;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(actor));
  Object.defineProperty(prototype, 'bleedTurns', {
    configurable: true,
    get() {
      getterCalls += 1;
      return 0;
    }
  });
  Object.setPrototypeOf(actor, prototype);
  assertRejectedWithoutOwnerStartMutation(actor, 'bleedTurns', 'missing_own_data');
  assert.equal(getterCalls, 0, 'inherited status-counter getter must never execute');
}

{
  const actor = makeActor('native-counter-proxy-descriptor');
  let descriptorTrapCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'reviveShieldTurns') {
        descriptorTrapCalls += 1;
        throw new Error('status descriptor failure must be normalized');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assertRejectedWithoutOwnerStartMutation(proxy, 'reviveShieldTurns', 'reflection_failure');
  assert.equal(descriptorTrapCalls, 1,
    'a failing optional status-counter descriptor is queried once and never retried');
  assert.equal(actor.dotOwnerStartTicksApplied, false);
  assert.equal(actor.hp, 1000);
}

{
  const actor = makeActor('native-counter-unsafe-actor-start', {
    burnTurns: 2 ** 54
  });
  assertRejectedWithoutOwnerStartMutation(actor, 'burnTurns', 'invalid_value');
}

{
  const actor = makeActor('native-counter-unsafe-owner-end', {
    oathShieldCooldown: 2 ** 54
  });
  assertRejectedWithoutOwnerStartMutation(actor, 'oathShieldCooldown', 'invalid_value');
}

// Exercise the final Burn tick through the maintained Native owner-turn
// consumer, not just the lower-level Effects helper. The penalty must remain
// active for the selected action and clear only at this actor's owner-end.
{
  const actor = makeActor('native-burn-final-action', {
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
  const prepared = lifecycle.prepareActorTurn([actor], actor.id);
  const burnTick = prepared.events.find(event => event.tag === 'burn_tick');
  assert.ok(burnTick, 'the final active Burn turn resolves its owner-start damage tick');
  assert.equal(burnTick.outgoingDamagePenaltyActive, true);
  assert.equal(actor.burnTurns, 1, 'the clock remains active through the selected action');
  assert.equal(actor.burnActionPending, true,
    'Native preparation marks the outgoing penalty for the final action');
  assert.equal(effects.activeOutgoingDamageModifier(actor), 0.9,
    'the actual decision-time outgoing modifier includes the pending final-turn penalty');
  assert.equal(prepared.ownerTurnEndRequired, true);

  const finalized = lifecycle.finalizeActorTurn([actor], actor.id);
  assert.equal(finalized.finalized, true);
  assert.equal(actor.burnTurns, 0);
  assert.equal(actor.burnDamagePenaltyActive, false);
  assert.equal(actor.burnActionPending, false,
    'Native owner-end consumes the final-action latch together with the Burn clock');
  assert.equal(effects.activeOutgoingDamageModifier(actor), 1,
    'the outgoing-damage penalty does not leak into the next decision');
}

// The DoT owner-phase marker is an own Boolean data field, not an inherited
// or accessor-backed switch that can forge whether durations are consumed.
function assertPhaseMarkerError(error, code, reason) {
  assert.equal(error?.code, code);
  assert.equal(error?.field, 'dotOwnerStartTicksApplied');
  assert.equal(error?.reason, reason);
}

for (const [label, define] of [
  ['own-accessor', actor => {
    let getterCalls = 0;
    Object.defineProperty(actor, 'dotOwnerStartTicksApplied', {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return false; }
    });
    return () => getterCalls;
  }],
  ['inherited-accessor', actor => {
    delete actor.dotOwnerStartTicksApplied;
    let getterCalls = 0;
    const prototype = Object.create(Object.getPrototypeOf(actor));
    Object.defineProperty(prototype, 'dotOwnerStartTicksApplied', {
      configurable: true,
      get() { getterCalls += 1; return false; }
    });
    Object.setPrototypeOf(actor, prototype);
    return () => getterCalls;
  }]
]) {
  const actor = makeActor('native-dot-phase-' + label, { poisonTurns: 1 });
  const getterCalls = define(actor);
  assert.throws(() => effects.tickStartOfOwnerTurn(actor), error => {
    assertPhaseMarkerError(error, 'STRATEGY_DOT_OWNER_PHASE_STATE_INVALID',
      label === 'own-accessor' ? 'accessor' : 'missing_own_data');
    return true;
  });
  assert.equal(getterCalls(), 0, label + ': phase-marker getter must not execute');
  assert.equal(actor.hp, 1000, label + ': invalid phase marker rejects before DOT damage');
  assert.equal(actor.poisonTurns, 1, label + ': invalid phase marker preserves the Poison clock');
}

{
  const actor = makeActor('native-dot-phase-invalid-type', { poisonTurns: 1 });
  actor.dotOwnerStartTicksApplied = 1;
  assert.throws(() => effects.tickStartOfOwnerTurn(actor), error => {
    assertPhaseMarkerError(error, 'STRATEGY_DOT_OWNER_PHASE_STATE_INVALID', 'invalid_value');
    return true;
  });
  assert.equal(actor.hp, 1000);
  assert.equal(actor.poisonTurns, 1);
}

{
  const actor = makeActor('native-dot-phase-non-writable-start', { poisonTurns: 1 });
  Object.defineProperty(actor, 'dotOwnerStartTicksApplied', {
    configurable: true, enumerable: true, writable: false, value: false
  });
  assert.throws(() => effects.tickStartOfOwnerTurn(actor), error => {
    assertPhaseMarkerError(error, 'STRATEGY_DOT_OWNER_PHASE_STATE_INVALID', 'not_writable');
    return true;
  });
  assert.equal(actor.hp, 1000, 'non-writable marker rejects before the owner-start DOT tick');
  assert.equal(actor.poisonTurns, 1);
}

{
  const actor = makeActor('native-dot-phase-start-proxy', { poisonTurns: 1 });
  let descriptorCalls = 0, getCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'dotOwnerStartTicksApplied') {
        descriptorCalls += 1;
        throw new Error('private owner-start phase descriptor detail');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'dotOwnerStartTicksApplied') getCalls += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  assert.throws(() => effects.tickStartOfOwnerTurn(proxy), error => {
    assertPhaseMarkerError(error, 'STRATEGY_DOT_OWNER_PHASE_STATE_INVALID', 'reflection_failure');
    return true;
  });
  assert.equal(descriptorCalls, 1);
  assert.equal(getCalls, 0, 'raw phase marker must not be read through Proxy [[Get]]');
  assert.equal(actor.hp, 1000);
  assert.equal(actor.poisonTurns, 1);
}

// Owner-end must capture the same phase value before touching any counter or
// latch. In particular, a non-writable true marker cannot fail after Poison,
// Burn or Bleed has already advanced.
for (const [label, configure, expectedReason] of [
  ['own-accessor', actor => {
    let getterCalls = 0;
    Object.defineProperty(actor, 'dotOwnerStartTicksApplied', {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return true; }
    });
    return () => getterCalls;
  }, 'accessor'],
  ['non-writable-true', actor => {
    Object.defineProperty(actor, 'dotOwnerStartTicksApplied', {
      configurable: true, enumerable: true, writable: false, value: true
    });
    return () => 0;
  }, 'not_writable']
]) {
  const actor = makeActor('native-dot-owner-end-' + label, {
    poisonTurns: 1, burnTurns: 1, burnDamagePenaltyActive: true,
    burnActionPending: true, bleedStacks: 1, bleedTurns: 1,
    miracleThreadHealCut: 1, oathShieldCooldown: 2,
    dotOwnerStartTicksApplied: true
  });
  const getterCalls = configure(actor);
  assert.throws(() => effects.advanceOwnerTurn(actor), error => {
    assertPhaseMarkerError(error, 'STRATEGY_DOT_OWNER_PHASE_STATE_INVALID', expectedReason);
    return true;
  });
  assert.equal(getterCalls(), 0, label + ': phase-marker getter must not execute');
  assert.equal(actor.poisonTurns, 1);
  assert.equal(actor.burnTurns, 1);
  assert.equal(actor.burnDamagePenaltyActive, true);
  assert.equal(actor.burnActionPending, true);
  assert.equal(actor.bleedStacks, 1);
  assert.equal(actor.bleedTurns, 1);
  assert.equal(actor.miracleThreadHealCut, 1);
  assert.equal(actor.oathShieldCooldown, 2);
}

{
  const actor = makeActor('native-dot-owner-end-proxy', {
    poisonTurns: 1, dotOwnerStartTicksApplied: true
  });
  let descriptorCalls = 0, getCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'dotOwnerStartTicksApplied') {
        descriptorCalls += 1;
        throw new Error('private owner-end phase descriptor detail');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'dotOwnerStartTicksApplied') getCalls += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  assert.throws(() => effects.advanceOwnerTurn(proxy), error => {
    assertPhaseMarkerError(error, 'STRATEGY_DOT_OWNER_PHASE_STATE_INVALID', 'reflection_failure');
    return true;
  });
  assert.equal(descriptorCalls, 1);
  assert.equal(getCalls, 0);
  assert.equal(actor.poisonTurns, 1);
}

{
  const actor = makeActor('native-dot-owner-end-false-readonly', {
    dotOwnerStartTicksApplied: false, oathShieldCooldown: 1
  });
  Object.defineProperty(actor, 'dotOwnerStartTicksApplied', {
    configurable: true, enumerable: true, writable: false, value: false
  });
  const result = effects.advanceOwnerTurn(actor);
  assert.equal(actor.oathShieldCooldown, 0,
    'owner-end may advance unrelated owner clocks when the false phase marker is not written');
  assert.equal(result.dotOwnerStartTicksApplied, false);
}

// Native prepare/finalize use the shared descriptor reader and a detached
// Boolean, preserving the phase guard without ordinary property reads.
for (const [label, configure, expectedReason] of [
  ['own-accessor', actor => {
    let getterCalls = 0;
    Object.defineProperty(actor, 'dotOwnerStartTicksApplied', {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return false; }
    });
    return () => getterCalls;
  }, 'accessor'],
  ['inherited-accessor', actor => {
    delete actor.dotOwnerStartTicksApplied;
    let getterCalls = 0;
    const prototype = Object.create(Object.getPrototypeOf(actor));
    Object.defineProperty(prototype, 'dotOwnerStartTicksApplied', {
      configurable: true,
      get() { getterCalls += 1; return false; }
    });
    Object.setPrototypeOf(actor, prototype);
    return () => getterCalls;
  }, 'missing_own_data'],
  ['invalid-type', actor => { actor.dotOwnerStartTicksApplied = 1; return () => 0; }, 'invalid_value'],
  ['non-writable', actor => {
    Object.defineProperty(actor, 'dotOwnerStartTicksApplied', {
      configurable: true, enumerable: true, writable: false, value: false
    });
    return () => 0;
  }, 'not_writable']
]) {
  const actor = makeActor('native-dot-phase-native-' + label, { poisonTurns: 1 });
  const getterCalls = configure(actor);
  assert.throws(() => prepare(actor), error => {
    assert.equal(error?.code, 'NATIVE_TURN_DOT_PHASE_STATE_INVALID');
    assert.equal(error.field, 'dotOwnerStartTicksApplied');
    assert.equal(error.reason, expectedReason);
    return true;
  });
  assert.equal(getterCalls(), 0, label + ': native lifecycle must not invoke phase-marker getter');
  assert.equal(actor.hp, 1000, label + ': rejected native phase marker performs no owner-start damage');
  assert.equal(actor.poisonTurns, 1);
}

{
  const actor = makeActor('native-dot-phase-native-proxy', { poisonTurns: 1 });
  let descriptorCalls = 0, getCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'dotOwnerStartTicksApplied') {
        descriptorCalls += 1;
        throw new Error('private native owner-start marker descriptor detail');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'dotOwnerStartTicksApplied') getCalls += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  assert.throws(() => prepare(proxy), error => {
    assert.equal(error?.code, 'NATIVE_TURN_DOT_PHASE_STATE_INVALID');
    assert.equal(error.field, 'dotOwnerStartTicksApplied');
    assert.equal(error.reason, 'reflection_failure');
    return true;
  });
  assert.equal(descriptorCalls, 1);
  assert.equal(getCalls, 0);
  assert.equal(actor.hp, 1000);
  assert.equal(actor.poisonTurns, 1);
}

{
  const actor = makeActor('native-dot-phase-finalize-accessor', {
    dotOwnerStartTicksApplied: true, poisonTurns: 1
  });
  let getterCalls = 0;
  Object.defineProperty(actor, 'dotOwnerStartTicksApplied', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return true; }
  });
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
  assert.throws(() => lifecycle.finalizeActorTurn([actor], actor.id), error => {
    assert.equal(error?.code, 'NATIVE_TURN_DOT_PHASE_STATE_INVALID');
    assert.equal(error.field, 'dotOwnerStartTicksApplied');
    assert.equal(error.reason, 'accessor');
    return true;
  });
  assert.equal(getterCalls, 0);
  assert.equal(actor.poisonTurns, 1);
}

console.log('Native turn counter own-data contract passed: own data values validate; own/inherited accessors and Proxy descriptor failures reject without getter execution or owner-start mutation.');
