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


/*
 * Shield-residual overlap checks are also behind the own-data preflight.
 * A valid own Boolean remains readable through its descriptor while a
 * caller Proxy [[Get]] trap for witchHuntEnabled must stay completely inert.
 */
function assertShieldResidualPreflightUsesCapturedWitchHunt({
  id, shieldKind, expectedCode
}) {
  const owner = makeOwner(id);
  owner.class = 'Paladin';
  const grant = shieldKind === 'support_bundle'
    ? effects.applyRadiantGuardSacredOathBundle(owner, {
      applierId: owner.id, connectedHit: true
    })
    : effects.applySacredOathShield(owner, {
      applierId: owner.id, connectedHit: true
    });
  assert.ok(grant.shieldAdded > 0);
  assert.equal(owner.witchHuntEnabled, true);
  const target = makeTarget(id + '-target');
  const getCalls = { count: 0 };
  const descriptorCalls = { count: 0 };
  const proxyOwner = new Proxy(owner, {
    get(targetObject, property, receiver) {
      if (property === 'witchHuntEnabled') {
        getCalls.count += 1;
        throw new Error('witchHuntEnabled must be consumed from its own data descriptor');
      }
      return Reflect.get(targetObject, property, receiver);
    },
    getOwnPropertyDescriptor(targetObject, property) {
      if (property === 'witchHuntEnabled') descriptorCalls.count += 1;
      return Reflect.getOwnPropertyDescriptor(targetObject, property);
    }
  });
  const before = {
    hp: owner.hp,
    shield: owner.shield,
    poisonTurns: owner.poisonTurns,
    resource: owner.resource,
    advancedResource: owner.advancedResource,
    stunTurns: owner.stunTurns,
    dotOwnerStartTicksApplied: owner.dotOwnerStartTicksApplied,
    sacredOathShieldLayer: owner.sacredOathShieldLayer
      ? { ...owner.sacredOathShieldLayer } : null,
    radiantGuardSacredOathBundle: owner.radiantGuardSacredOathBundle
      ? {
        ...owner.radiantGuardSacredOathBundle,
        components: owner.radiantGuardSacredOathBundle.components.map(row => ({ ...row }))
      } : null,
    targetHp: target.hp,
    targetWitchMarks: target.witchMarks
  };

  assert.throws(() => prepare(proxyOwner, target), error => {
    assert.equal(error.code, expectedCode);
    const phaseField = shieldKind === 'support_bundle'
      ? 'pendingPhases' : 'pendingOwnerStartPhases';
    assert.deepEqual(error[phaseField], ['witch_hunt']);
    return true;
  });
  assert.equal(getCalls.count, 0,
    'owner-start shield overlap checks must use the captured Witch Hunt Boolean');
  assert.equal(descriptorCalls.count, 1,
    'the Witch Hunt owner flag must be captured once and reused after shield preflight');
  assert.equal(owner.hp, before.hp);
  assert.equal(owner.shield, before.shield);
  assert.equal(owner.poisonTurns, before.poisonTurns,
    'unresolved shield overlap must not tick Poison');
  assert.equal(owner.resource, before.resource,
    'unresolved shield overlap must not grant base resource');
  assert.equal(owner.advancedResource, before.advancedResource,
    'unresolved shield overlap must not grant advanced resource');
  assert.equal(owner.stunTurns, before.stunTurns);
  assert.equal(owner.dotOwnerStartTicksApplied, before.dotOwnerStartTicksApplied);
  assert.deepEqual(owner.sacredOathShieldLayer, before.sacredOathShieldLayer);
  assert.deepEqual(owner.radiantGuardSacredOathBundle, before.radiantGuardSacredOathBundle);
  assert.equal(target.hp, before.targetHp);
  assert.equal(target.witchMarks, before.targetWitchMarks);
}

// The composite support-bundle residual path inspects its pending phase list
// before expiry; its Witch Hunt overlap must not execute Proxy [[Get]].
assertShieldResidualPreflightUsesCapturedWitchHunt({
  id: 'witch-owner-flag-support-bundle-get-trap',
  shieldKind: 'support_bundle',
  expectedCode: 'NATIVE_TURN_SUPPORT_SHIELD_BUNDLE_OWNER_START_PHASE_UNRESOLVED'
});

// The standalone Sacred Oath residual path has its own pending phase list and
// must consume the same captured own-data Boolean without Proxy [[Get]].
assertShieldResidualPreflightUsesCapturedWitchHunt({
  id: 'witch-owner-flag-sacred-oath-get-trap',
  shieldKind: 'sacred_oath',
  expectedCode: 'NATIVE_TURN_SACRED_OATH_EXPIRY_PHASE_UNRESOLVED'
});

// An unrelated invalid owner-start ledger must retain its established
// validation precedence. The early Witch Hunt capture is deliberately narrow:
// it must not move Meteor/Chaos/Rain validation ahead of shield residual checks.
function assertUnrelatedLedgerPrecedence({ id, shieldKind }) {
  const owner = makeOwner(id);
  owner.class = 'Paladin';
  // Exercise the shield-overlap rejection before the unrelated malformed
  // rain queue. The isolated Sacred Oath control deliberately leaves Witch
  // Hunt false so its supported Poison path reaches the later ledger check.
  owner.witchHuntEnabled = shieldKind === 'support_bundle';
  const grant = shieldKind === 'support_bundle'
    ? effects.applyRadiantGuardSacredOathBundle(owner, {
      applierId: owner.id, connectedHit: true
    })
    : effects.applySacredOathShield(owner, {
      applierId: owner.id, connectedHit: true
    });
  assert.ok(grant.shieldAdded > 0);
  // The early shield phase list is driven only by the captured Witch Hunt
  // Boolean here. A malformed unrelated Rain queue must not run until after
  // the existing shield-overlap decision has taken precedence.
  // This defect is independent of Witch Hunt and is not read by the early
  // shield phase lists. The original validation order checks it only after
  // those residual-overlap decisions have been made.
  owner.blackSkyRainQueue = null;
  const target = makeTarget(id + '-target');
  const before = {
    hp: owner.hp,
    shield: owner.shield,
    poisonTurns: owner.poisonTurns,
    resource: owner.resource,
    advancedResource: owner.advancedResource,
    sacredOathShieldLayer: owner.sacredOathShieldLayer
      ? { ...owner.sacredOathShieldLayer } : null,
    radiantGuardSacredOathBundle: owner.radiantGuardSacredOathBundle
      ? {
        ...owner.radiantGuardSacredOathBundle,
        components: owner.radiantGuardSacredOathBundle.components.map(row => ({ ...row }))
      } : null
  };
  assert.throws(() => prepare(owner, target), error => {
    if (shieldKind === 'support_bundle') {
      assert.equal(error.code, 'NATIVE_TURN_SUPPORT_SHIELD_BUNDLE_OWNER_START_PHASE_UNRESOLVED');
      assert.deepEqual(error.pendingPhases, ['witch_hunt']);
    } else {
      // Isolated Poison remains the supported Sacred Oath path; only after
      // that branch does the original unrelated Rain validator reject.
      assert.equal(error.code, 'NATIVE_TURN_STATUS_STATE_INVALID');
      assert.equal(error.field, 'blackSkyRainQueue');
    }
    return true;
  });
  assert.equal(owner.hp, before.hp);
  assert.equal(owner.shield, before.shield);
  assert.equal(owner.poisonTurns, before.poisonTurns);
  assert.equal(owner.resource, before.resource);
  assert.equal(owner.advancedResource, before.advancedResource);
  assert.deepEqual(owner.sacredOathShieldLayer, before.sacredOathShieldLayer);
  assert.deepEqual(owner.radiantGuardSacredOathBundle, before.radiantGuardSacredOathBundle);
}
assertUnrelatedLedgerPrecedence({ id: 'witch-flag-narrow-preflight-bundle', shieldKind: 'support_bundle' });
assertUnrelatedLedgerPrecedence({ id: 'witch-flag-narrow-preflight-sacred-oath', shieldKind: 'sacred_oath' });


// The independent Runebound Slash residual guard retains precedence over the
// Witch Hunt descriptor. Missing/accessor-backed flags must not mask it.
function assertRuneboundResidualPrecedence({ id, flagKind }) {
  const owner = makeOwner(id);
  owner.class = 'Magic Knight';
  const grant = effects.applyRuneboundSlashShield(owner, 100, {
    applierId: owner.id,
    connectedHit: true
  });
  assert.equal(grant.status, 'granted');
  assert.ok(grant.shieldAdded > 0);
  const getterCounter = { count: 0 };
  if (flagKind === 'missing') {
    delete owner.witchHuntEnabled;
  } else {
    Object.defineProperty(owner, 'witchHuntEnabled', {
      configurable: true,
      enumerable: true,
      get() {
        getterCounter.count += 1;
        return true;
      }
    });
  }
  const target = makeTarget(id + '-target');
  const before = {
    hp: owner.hp,
    shield: owner.shield,
    poisonTurns: owner.poisonTurns,
    resource: owner.resource,
    advancedResource: owner.advancedResource,
    dotOwnerStartTicksApplied: owner.dotOwnerStartTicksApplied,
    runeboundSlashLayer: { ...owner.runeboundSlashLayer },
    targetHp: target.hp,
    targetWitchMarks: target.witchMarks
  };
  assert.throws(() => prepare(owner, target), error => {
    assert.equal(error.code, 'NATIVE_TURN_RUNEBOUND_SLASH_RESIDUAL_EXPIRY_UNRESOLVED');
    assert.equal(error.actorId, owner.id);
    assert.ok(error.remaining > 0);
    assert.equal(error.expiryClock, 'unresolved_at_recipient_owner_turn_start');
    return true;
  });
  assert.equal(getterCounter.count, 0, 'Witch Hunt accessor must never execute');
  assert.equal(owner.hp, before.hp);
  assert.equal(owner.shield, before.shield);
  assert.equal(owner.poisonTurns, before.poisonTurns);
  assert.equal(owner.resource, before.resource);
  assert.equal(owner.advancedResource, before.advancedResource);
  assert.equal(owner.dotOwnerStartTicksApplied, before.dotOwnerStartTicksApplied);
  assert.deepEqual(owner.runeboundSlashLayer, before.runeboundSlashLayer);
  assert.equal(target.hp, before.targetHp);
  assert.equal(target.witchMarks, before.targetWitchMarks);
}
assertRuneboundResidualPrecedence({
  id: 'witch-owner-flag-runebound-residual-missing',
  flagKind: 'missing'
});
assertRuneboundResidualPrecedence({
  id: 'witch-owner-flag-runebound-residual-accessor',
  flagKind: 'accessor'
});

console.log('Witch Hunt Native owner flag descriptor contract passed.');
