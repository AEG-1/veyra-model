'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = require('../src/core/effects.js');
const { createNativeTurnLifecycle } = require('../src/core/native_turn_preparation.js');

function makeOwner(id) {
  return effects.makeCombatant({
    id,
    side: 'ally',
    class: 'Inquisitor',
    maxHP: 1000,
    hp: 1000,
    advancedResourceName: 'Zeal',
    resource: 25,
    resourceMax: 100,
    advancedResource: 25,
    advancedResourceMax: 100,
    poisonTurns: 1,
    witchHuntEnabled: true
  });
}

function makeTarget(id) {
  return effects.makeCombatant({
    id,
    side: 'enemy',
    class: 'Warrior',
    maxHP: 1000,
    hp: 1000,
    witchMarks: 3
  });
}

function prepare(owner, target) {
  return createNativeTurnLifecycle().prepareActorTurn([owner, target], owner.id);
}

function assertRejectedWithoutOwnerStartMutation(owner, target, expectedReason, getterCounter) {
  assert.throws(() => prepare(owner, target), error => {
    assert.equal(error.code, 'NATIVE_TURN_STATUS_STATE_INVALID');
    assert.equal(error.field, 'witchHuntEnabled');
    assert.equal(error.reason, expectedReason);
    return true;
  });
  if (getterCounter) assert.equal(getterCounter.count, 0, 'Witch Hunt flag getter must never execute');
  assert.equal(owner.hp, 1000);
  assert.equal(owner.poisonTurns, 1, 'Poison owner-start tick must not run after unresolved Witch Hunt flag');
  assert.equal(owner.resource, 25, 'Zeal owner-start gain must not run after unresolved Witch Hunt flag');
  assert.equal(owner.advancedResource, 25, 'advanced resource must remain unchanged');
  assert.equal(target.witchMarks, 3, 'target mark counter must remain unchanged');
  assert.equal(target.hp, 1000);
}

// An own accessor is not a trusted status flag. Descriptor preflight must
// reject it before invoking the getter or ticking Poison / granting Zeal.
{
  const owner = makeOwner('witch-owner-flag-own-accessor');
  const target = makeTarget('witch-owner-flag-own-accessor-target');
  const getterCounter = { count: 0 };
  Object.defineProperty(owner, 'witchHuntEnabled', {
    configurable: true,
    enumerable: true,
    get() {
      getterCounter.count += 1;
      return true;
    }
  });
  assertRejectedWithoutOwnerStartMutation(owner, target, 'accessor', getterCounter);
}

// An inherited accessor is missing own source state, not a usable fallback.
{
  const owner = makeOwner('witch-owner-flag-inherited-accessor');
  const target = makeTarget('witch-owner-flag-inherited-accessor-target');
  const getterCounter = { count: 0 };
  delete owner.witchHuntEnabled;
  const prototype = Object.create(Object.getPrototypeOf(owner));
  Object.defineProperty(prototype, 'witchHuntEnabled', {
    configurable: true,
    get() {
      getterCounter.count += 1;
      return true;
    }
  });
  Object.setPrototypeOf(owner, prototype);
  assertRejectedWithoutOwnerStartMutation(owner, target, 'missing_own_data', getterCounter);
}

// Reflection failure from a Proxy must be translated to the same fail-closed
// contract without falling back to ordinary [[Get]] for witchHuntEnabled.
{
  const owner = makeOwner('witch-owner-flag-proxy-reflection-failure');
  const target = makeTarget('witch-owner-flag-proxy-reflection-failure-target');
  const getCalls = { count: 0 };
  const descriptorCalls = { count: 0 };
  const proxyOwner = new Proxy(owner, {
    get(targetObject, property, receiver) {
      if (property === 'witchHuntEnabled') {
        getCalls.count += 1;
        throw new Error('Witch Hunt owner flag [[Get]] must not execute');
      }
      return Reflect.get(targetObject, property, receiver);
    },
    getOwnPropertyDescriptor(targetObject, property) {
      if (property === 'witchHuntEnabled') {
        descriptorCalls.count += 1;
        throw new Error('Witch Hunt owner flag descriptor trap failed');
      }
      return Reflect.getOwnPropertyDescriptor(targetObject, property);
    }
  });
  assertRejectedWithoutOwnerStartMutation(proxyOwner, target, 'reflection_failure', getCalls);
  assert.equal(descriptorCalls.count, 1, 'the failed descriptor lookup must be observed exactly once');
}

// An own but malformed value remains distinct from missing/accessor state.
{
  const owner = makeOwner('witch-owner-flag-malformed');
  const target = makeTarget('witch-owner-flag-malformed-target');
  Object.defineProperty(owner, 'witchHuntEnabled', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: 'true'
  });
  assertRejectedWithoutOwnerStartMutation(owner, target, 'invalid_value');
}

console.log('Witch Hunt Native owner flag descriptor contract passed.');
