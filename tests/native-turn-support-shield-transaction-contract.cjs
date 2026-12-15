'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

function makeActor(id, className = 'Paladin') {
  return effects.makeCombatant({
    id,
    side: 'ally',
    class: className,
    hp: 1000,
    maxHP: 1000,
    shield: 0
  });
}

function prepare(actor) {
  return api.nativeTurnPreparation.createNativeTurnLifecycle()
    .prepareActorTurn([actor], actor.id);
}

function makeReadOnlyOwnData(target, field, value = target[field]) {
  Object.defineProperty(target, field, {
    configurable: true,
    enumerable: true,
    writable: false,
    value
  });
}

function assertPreflightFailureWithoutMutation(actor, field, label) {
  const originalShield = actor.shield;
  const originalHp = actor.hp;
  const originalLayer = structuredClone(actor[field]);
  const originalDotMarker = actor.dotOwnerStartTicksApplied;

  assert.throws(() => prepare(actor), error => {
    assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
    assert.equal(error.field, label);
    assert.equal(error.reason, 'not_writable');
    return true;
  });

  assert.equal(actor.shield, originalShield, label + ': aggregate shield must not be partially expired');
  assert.deepEqual(actor[field], originalLayer, label + ': source-owned layer must remain unchanged');
  assert.equal(actor.hp, originalHp, label + ': rejected expiry must not apply owner-start damage');
  assert.equal(actor.dotOwnerStartTicksApplied, originalDotMarker,
    label + ': rejected expiry must not consume the owner-start phase');
}

function assertUnresolvedOwnerStartDoesNotMutate(actor, expectedCode, label) {
  const before = structuredClone(actor);
  assert.throws(() => prepare(actor), error => {
    assert.equal(error.code, expectedCode, label + ': exact unresolved owner-start boundary');
    return true;
  });
  assert.deepEqual(actor, before, label + ': unresolved owner-start must not mutate shield, source ledger or phase state');
}

{
  const actor = makeActor('r549-runic-momentum-residual', 'Magic Knight');
  effects.applyRunicMomentumShield(actor, 100, {
    fullRunicEnergyConsumed: true,
    connectedHit: true
  });
  assertUnresolvedOwnerStartDoesNotMutate(
    actor,
    'NATIVE_TURN_RUNIC_MOMENTUM_RESIDUAL_EXPIRY_UNRESOLVED',
    'Runic Momentum'
  );
}

{
  const actor = makeActor('r550-runebound-slash-residual', 'Magic Knight');
  effects.applyRuneboundSlashShield(actor, 100, {
    connectedHit: true
  });
  assertUnresolvedOwnerStartDoesNotMutate(
    actor,
    'NATIVE_TURN_RUNEBOUND_SLASH_RESIDUAL_EXPIRY_UNRESOLVED',
    'Runebound Slash'
  );
}

{
  const actor = makeActor('r551-runic-skill-cogrant-residual', 'Magic Knight');
  effects.applyRunicSkillShieldCoGrantBundle(actor, 100, {
    skillName: 'Eclipse Sever',
    fullRunicEnergyConsumed: true,
    connectedHit: true
  });
  assertUnresolvedOwnerStartDoesNotMutate(
    actor,
    'NATIVE_TURN_RUNIC_SKILL_COGRANT_RESIDUAL_EXPIRY_UNRESOLVED',
    'Runic/skill co-grant'
  );
}

{
  const actor = makeActor('r526-rg-readonly-layer');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  makeReadOnlyOwnData(actor, 'radiantGuardShieldLayer');
  assertPreflightFailureWithoutMutation(actor, 'radiantGuardShieldLayer', 'radiantGuardShieldLayer');
}

{
  const actor = makeActor('r526-sacred-oath-readonly-layer');
  effects.applySacredOathShield(actor, { connectedHit: true });
  makeReadOnlyOwnData(actor, 'sacredOathShieldLayer');
  assertPreflightFailureWithoutMutation(actor, 'sacredOathShieldLayer', 'sacredOathShieldLayer');
}

{
  const actor = makeActor('r526-support-bundle-readonly-layer');
  effects.applyRadiantGuardSacredOathBundle(actor, { connectedHit: true });
  makeReadOnlyOwnData(actor, 'radiantGuardSacredOathBundle');
  assertPreflightFailureWithoutMutation(
    actor, 'radiantGuardSacredOathBundle', 'radiantGuardSacredOathBundle'
  );
}

{
  const actor = makeActor('r525-divine-barrier-readonly-layer', 'Saint');
  effects.applyDivineBarrierShieldToRecipients([actor], 100, { applier: actor });
  makeReadOnlyOwnData(actor, 'divineBarrierLayer');
  assertPreflightFailureWithoutMutation(actor, 'divineBarrierLayer', 'divineBarrierLayer');
}

{
  const applier = makeActor('r525-divine-barrier-teammate-readonly-shield-applier', 'Saint');
  const recipient = makeActor('r525-divine-barrier-teammate-readonly-shield-recipient', 'Warrior');
  effects.applyDivineBarrierShieldToRecipients([recipient], 100, { applier });
  const layer = recipient.divineBarrierLayer;
  const originalRemaining = layer.recipientOwnerTurnsRemaining;
  assert.ok(originalRemaining > 1, 'teammate fixture must exercise a clock-only owner start');
  const originalShield = recipient.shield;
  makeReadOnlyOwnData(recipient, 'shield');

  const result = prepare(recipient);
  assert.equal(result.skip, false);
  assert.equal(recipient.shield, originalShield,
    'clock-only teammate Divine Barrier advance must not require or write aggregate shield');
  assert.equal(recipient.divineBarrierLayer, layer);
  assert.equal(layer.recipientOwnerTurnsRemaining, originalRemaining - 1,
    'teammate owner-turn clock must advance while aggregate shield is read-only');
}

{
  const applier = makeActor('r525-divine-barrier-teammate-applier', 'Saint');
  const recipient = makeActor('r525-divine-barrier-teammate-recipient', 'Warrior');
  effects.applyDivineBarrierShieldToRecipients([recipient], 100, { applier });
  const layer = recipient.divineBarrierLayer;
  const originalRemaining = layer.recipientOwnerTurnsRemaining;
  makeReadOnlyOwnData(layer, 'recipientOwnerTurnsRemaining');
  const originalShield = recipient.shield;
  const originalHp = recipient.hp;
  const originalDotMarker = recipient.dotOwnerStartTicksApplied;

  assert.throws(() => prepare(recipient), error => {
    assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
    assert.equal(error.field, 'divineBarrierLayer.recipientOwnerTurnsRemaining');
    assert.equal(error.reason, 'not_writable');
    return true;
  });
  assert.equal(recipient.shield, originalShield,
    'a rejected teammate clock advance must preserve the aggregate shield');
  assert.equal(recipient.divineBarrierLayer, layer,
    'a rejected teammate clock advance must preserve the source-owned ledger object');
  assert.equal(layer.recipientOwnerTurnsRemaining, originalRemaining,
    'a non-writable recipient-relative clock must not be decremented');
  assert.equal(recipient.hp, originalHp);
  assert.equal(recipient.dotOwnerStartTicksApplied, originalDotMarker);
}

{
  const actor = makeActor('r526-rg-accessor-layer');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  const originalLayer = actor.radiantGuardShieldLayer;
  const originalShield = actor.shield;
  const originalHp = actor.hp;
  const originalDotMarker = actor.dotOwnerStartTicksApplied;
  Object.defineProperty(actor, 'radiantGuardShieldLayer', {
    configurable: true,
    enumerable: true,
    get() { return originalLayer; }
  });

  assert.throws(() => prepare(actor), error => {
    assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
    assert.equal(error.field, 'radiantGuardShieldLayer');
    assert.equal(error.reason, 'accessor');
    return true;
  });
  assert.equal(actor.shield, originalShield,
    'accessor-backed source layer must not cause partial aggregate expiry');
  assert.equal(actor.radiantGuardShieldLayer, originalLayer);
  assert.equal(actor.hp, originalHp);
  assert.equal(actor.dotOwnerStartTicksApplied, originalDotMarker);
}

{
  const actor = makeActor('r526-rg-readonly-shield');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  makeReadOnlyOwnData(actor, 'shield');
  const originalLayer = structuredClone(actor.radiantGuardShieldLayer);
  const originalShield = actor.shield;
  assert.throws(() => prepare(actor), error => {
    assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
    assert.equal(error.field, 'shield');
    assert.equal(error.reason, 'not_writable');
    return true;
  });
  assert.equal(actor.shield, originalShield);
  assert.deepEqual(actor.radiantGuardShieldLayer, originalLayer,
    'aggregate destination failure must not clear the source-owned layer');
}

// A later descriptor trap re-enters after the preflight has already
// snapshotted the aggregate shield and nested remaining operand. The final
// reverse-order sweep must observe the changed own-data operands and reject
// before the owner-start phase or either expiry destination is committed.
{
  const actor = makeActor('r526-rg-reentrant-nested-operand');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  const layer = actor.radiantGuardShieldLayer;
  const originalHp = actor.hp;
  const originalDotMarker = actor.dotOwnerStartTicksApplied;
  const originalShield = actor.shield;
  const originalRemaining = layer.remaining;
  const changedRemaining = Math.max(1, Math.floor(originalRemaining / 2));
  let descriptorCalls = 0;
  let reentered = false;
  const proxyActor = new Proxy(actor, {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'reviveShieldTurns') {
        descriptorCalls += 1;
        // First lookup belongs to snapshot capture; the second is the late
        // lookup in the first revalidation sweep, after shield and remaining
        // have already been checked in that sweep.
        if (descriptorCalls === 2) {
          reentered = true;
          layer.remaining = changedRemaining;
          target.shield = changedRemaining;
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });

  assert.throws(() => prepare(proxyActor), error => {
    assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
    assert.ok(String(error.field).includes('shield')
      || String(error.field).includes('remaining'));
    assert.equal(error.reason, 'destination_changed_after_preflight');
    return true;
  });
  assert.equal(reentered, true, 'the adversarial later descriptor lookup must execute');
  assert.equal(proxyActor.radiantGuardShieldLayer, layer,
    'rejected re-entrant expiry must preserve the original layer object');
  assert.equal(layer.remaining, changedRemaining,
    'the preflight rejection must not overwrite the re-entrant nested operand');
  assert.equal(proxyActor.shield, changedRemaining,
    'the preflight rejection must not commit an aggregate expiry after re-entry');
  assert.equal(proxyActor.hp, originalHp,
    're-entrant preflight rejection must not apply owner-start damage');
  assert.equal(proxyActor.dotOwnerStartTicksApplied, originalDotMarker,
    're-entrant preflight rejection must not consume the owner-start phase');
  assert.notEqual(originalRemaining, changedRemaining);
  assert.notEqual(originalShield, changedRemaining);
}

console.log('Native support-shield owner-start write preflight passed: Radiant Guard, Sacred Oath, composite and both Divine Barrier expiry clocks reject non-writable destinations without partial ledger or aggregate-shield mutation.');
