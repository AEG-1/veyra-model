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

function prepare(actor, roster = [actor]) {
  return api.nativeTurnPreparation.createNativeTurnLifecycle()
    .prepareActorTurn(roster, actor.id);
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


// The legacy Paladin support-shield grant paths share the same self-applier
// identity contract as newer source-owned shield grants. A coercible object
// must not impersonate the recipient, and a missing recipient ID must not be
// accepted through String(undefined) === 'undefined'.
{
  const cases = [
    {
      label: 'Radiant Guard',
      grant: (actor, applierId) => effects.applyRadiantGuardShield(actor, {
        applierId, connectedHit: true
      })
    },
    {
      label: 'Sacred Oath',
      grant: (actor, applierId) => effects.applySacredOathShield(actor, {
        applierId, connectedHit: true
      })
    },
    {
      label: 'Radiant Guard/Sacred Oath bundle',
      grant: (actor, applierId) => effects.applyRadiantGuardSacredOathBundle(actor, {
        applierId, connectedHit: true
      })
    }
  ];
  let coercionCalls = 0;
  for (const row of cases) {
    const actor = makeActor('r527-shield-applier-' + row.label.replace(/[^a-z]+/gi, '-').toLowerCase());
    const before = structuredClone(actor);
    const coercibleApplierId = {
      toString() {
        coercionCalls += 1;
        return actor.id;
      },
      valueOf() {
        coercionCalls += 1;
        return actor.id;
      }
    };
    assert.throws(() => row.grant(actor, coercibleApplierId), error => {
      assert.equal(error.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
      assert.equal(error.field, 'applierId');
      assert.equal(error.reason, 'invalid_identity');
      return true;
    }, row.label + ': non-primitive applier identity must be rejected');
    assert.equal(coercionCalls, 0,
      row.label + ': rejecting an object identity must not invoke toString/valueOf');
    assert.deepEqual(actor, before,
      row.label + ': invalid identity must not publish a shield or source layer');
  }
}


// Legacy support-shield grants must preflight every own-data write target
// before changing the aggregate. A read-only source-layer destination cannot
// leave the actor with a new shield but no matching source ledger.
{
  const cases = [
    {
      label: 'Radiant Guard',
      field: 'radiantGuardShieldLayer',
      grant: actor => effects.applyRadiantGuardShield(actor, {
        applierId: actor.id, connectedHit: true
      })
    },
    {
      label: 'Sacred Oath',
      field: 'sacredOathShieldLayer',
      grant: actor => effects.applySacredOathShield(actor, {
        applierId: actor.id, connectedHit: true
      })
    },
    {
      label: 'Radiant Guard/Sacred Oath bundle',
      field: 'radiantGuardSacredOathBundle',
      grant: actor => effects.applyRadiantGuardSacredOathBundle(actor, {
        applierId: actor.id, connectedHit: true
      })
    }
  ];
  for (const row of cases) {
    const actor = makeActor('r527-shield-write-preflight-' + row.label.replace(/[^a-z]+/gi, '-').toLowerCase());
    makeReadOnlyOwnData(actor, row.field, null);
    const before = structuredClone(actor);
    assert.throws(() => row.grant(actor), error => {
      assert.equal(error.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
      assert.equal(error.field, row.field);
      assert.equal(error.reason, 'write_target_not_writable');
      return true;
    }, row.label + ': non-writable source layer must fail during grant preflight');
    assert.deepEqual(actor, before,
      row.label + ': rejected write target must not partially change aggregate shield or layer state');
    assert.equal(actor.shield, 0,
      row.label + ': the aggregate shield must remain unchanged when a source-layer write is unavailable');
  }
}


// A later recipient descriptor trap must not change the actor identity after
// the grant's earlier self-attribution check. The shield ledger validator
// revalidates its full bounded own-descriptor snapshot before returning.
{
  const cases = [
    {
      label: 'Radiant Guard',
      grant: actor => effects.applyRadiantGuardShield(actor, {
        applierId: actor.id, connectedHit: true
      })
    },
    {
      label: 'Sacred Oath',
      grant: actor => effects.applySacredOathShield(actor, {
        applierId: actor.id, connectedHit: true
      })
    },
    {
      label: 'Radiant Guard/Sacred Oath bundle',
      grant: actor => effects.applyRadiantGuardSacredOathBundle(actor, {
        applierId: actor.id, connectedHit: true
      })
    }
  ];
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  for (const row of cases) {
    const actor = makeActor('r527-shield-snapshot-coherence-' + row.label.replace(/[^a-z]+/gi, '-').toLowerCase());
    const before = structuredClone(actor);
    let changed = false;
    let trapCalls = 0;
    let shieldDescriptorReads = 0;
    const proxy = new Proxy(actor, {
      getOwnPropertyDescriptor(target, field) {
        trapCalls += 1;
        const descriptor = nativeGetOwnPropertyDescriptor(target, field);
        if (field === 'shield') {
          shieldDescriptorReads += 1;
          // Four reads belong to the initial snapshot plus its three
          // confirmation sweeps. The fifth is the later write-target preflight.
          if (shieldDescriptorReads === 5 && !changed) {
            changed = true;
            nativeDefineProperty(target, 'id', {
              ...nativeGetOwnPropertyDescriptor(target, 'id'),
              value: 'r527-mutated-recipient-id'
            });
          }
        }
        return descriptor;
      }
    });
    assert.throws(() => row.grant(proxy), error => {
      assert.equal(error.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
      assert.equal(error.field, 'id');
      assert.equal(error.reason, 'source_changed_during_snapshot');
      return true;
    }, row.label + ': changed recipient identity must invalidate the whole grant snapshot');
    assert.equal(changed, true,
      row.label + ': the write-target descriptor trap must mutate ID after the initial source snapshot');
    assert.equal(shieldDescriptorReads, 5,
      row.label + ': the identity mutation must occur during the fifth shield descriptor read');
    assert.ok(trapCalls > 0);
    assert.equal(actor.id, 'r527-mutated-recipient-id',
      row.label + ': the only state change observed is the caller-published Proxy mutation');
    assert.equal(actor.shield, 0,
      row.label + ': the invalidated snapshot must not grant aggregate shield');
    assert.equal(actor.radiantGuardShieldLayer, null);
    assert.equal(actor.sacredOathShieldLayer, null);
    assert.equal(actor.radiantGuardSacredOathBundle, null);
    nativeDefineProperty(actor, 'id', {
      ...nativeGetOwnPropertyDescriptor(actor, 'id'),
      value: before.id
    });
    assert.deepEqual(actor, before,
      row.label + ': restoring the external ID mutation shows no Engine grant writes occurred');
  }
}


// A failed non-identity descriptor read must report the already captured
// recipient ID without re-entering the caller's ID descriptor trap.
{
  const actor = makeActor('r527-shield-diagnostic-snapshot-id');
  const originalId = actor.id;
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  let idDescriptorReads = 0;
  let shieldDescriptorReads = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'id') idDescriptorReads += 1;
      if (field === 'shield') {
        shieldDescriptorReads += 1;
        if (shieldDescriptorReads === 1) {
          nativeDefineProperty(target, 'id', {
            ...nativeGetOwnPropertyDescriptor(target, 'id'),
            value: 'r527-mutated-during-shield-reflection'
          });
          throw new Error('injected shield descriptor reflection failure');
        }
      }
      return nativeGetOwnPropertyDescriptor(target, field);
    }
  });
  assert.throws(() => effects.applyRadiantGuardShield(proxy, {
    applierId: originalId, connectedHit: true
  }), error => {
    assert.equal(error.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
    assert.equal(error.field, 'shield');
    assert.equal(error.reason, 'reflection_failure');
    assert.equal(error.unitId, originalId,
      'diagnostic identity comes from the captured source descriptor, not a later read');
    return true;
  });
  assert.equal(idDescriptorReads, 1,
    'reporting an unrelated descriptor failure must not invoke the recipient ID Proxy trap again');
  assert.equal(shieldDescriptorReads, 1);
  assert.equal(actor.id, 'r527-mutated-during-shield-reflection',
    'the test callback demonstrates the backing ID was changed after the initial capture');
  assert.equal(actor.shield, 0,
    'failed snapshot reflection cannot grant an aggregate shield');
  assert.equal(actor.radiantGuardShieldLayer, null,
    'failed snapshot reflection cannot publish a shield source layer');
}

{
  const actor = makeActor('r527-shield-missing-recipient-id');
  delete actor.id;
  const before = structuredClone(actor);
  assert.throws(() => effects.applyRadiantGuardShield(actor, {
    applierId: 'undefined', connectedHit: true
  }), error => {
    assert.equal(error.code, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
    assert.equal(error.field, 'id');
    assert.equal(error.reason, 'invalid_identity');
    return true;
  }, 'a missing recipient ID cannot be impersonated with the literal string undefined');
  assert.deepEqual(actor, before,
    'an invalid recipient identity must be rejected before shield writes');
}

{
  const actor = makeActor('r527-shield-valid-explicit-applier-id');
  const result = effects.applyRadiantGuardShield(actor, {
    applierId: actor.id, connectedHit: true
  });
  assert.equal(result.status, 'granted');
  assert.equal(result.recipientId, actor.id);
  assert.equal(actor.radiantGuardShieldLayer.applierId, actor.id,
    'an explicit matching primitive actor ID retains the existing self-attributed grant');
}

// The identity snapshot may follow caller-controlled descriptor reflection.
// Keep String trimming pinned to the Effects module's captured intrinsic.
{
  const actor = makeActor('r527-shield-captured-trim');
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const originalTrimDescriptor = nativeGetOwnPropertyDescriptor(String.prototype, 'trim');
  let poisoned = false;
  let poisonedCalls = 0;
  const proxyActor = new Proxy(actor, {
    getOwnPropertyDescriptor(target, field) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, field);
      if (field === 'id' && !poisoned) {
        poisoned = true;
        nativeDefineProperty(String.prototype, 'trim', {
          ...originalTrimDescriptor,
          value() {
            poisonedCalls += 1;
            throw new Error('ambient String.prototype.trim must not run after actor reflection');
          }
        });
      }
      return descriptor;
    }
  });
  let result = null;
  let failure = null;
  try {
    result = effects.applyRadiantGuardShield(proxyActor, {
      applierId: actor.id, connectedHit: true
    });
  } catch (error) {
    failure = error;
  } finally {
    nativeDefineProperty(String.prototype, 'trim', originalTrimDescriptor);
  }
  assert.equal(poisoned, true,
    'the recipient own-ID descriptor trap must poison String.prototype.trim during validation');
  assert.equal(failure, null,
    'the shared shield identity validator must use its module-captured trim intrinsic');
  assert.equal(result?.status, 'granted');
  assert.equal(poisonedCalls, 0,
    'no decision-time actor identity path may dispatch through a poisoned ambient trim');
  assert.deepEqual(nativeGetOwnPropertyDescriptor(String.prototype, 'trim'), originalTrimDescriptor,
    'the exact original String.prototype.trim descriptor must be restored');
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


 // Exercise the real Native owner-start transaction for every supported
 // recipient-owned support-shield expiry. Direct helper tests alone do not
 // prove that prepareActorTurn stages the aggregate and source-ledger writes,
 // emits the canonical phase event, and clears the source layer together.
 {
   const cases = [
     {
       label: 'Radiant Guard',
       layerField: 'radiantGuardShieldLayer',
       phase: 'radiant_guard_shield_owner_turn_start_expiry',
       grant(actor) {
         return effects.applyRadiantGuardShield(actor, {
           applierId: actor.id, connectedHit: true
         });
       }
     },
     {
       label: 'Sacred Oath',
       layerField: 'sacredOathShieldLayer',
       phase: 'sacred_oath_recipient_owner_turn_start_expiry',
       grant(actor) {
         return effects.applySacredOathShield(actor, {
           applierId: actor.id, connectedHit: true
         });
       }
     },
     {
       label: 'Radiant Guard/Sacred Oath bundle',
       layerField: 'radiantGuardSacredOathBundle',
       phase: 'radiant_guard_sacred_oath_bundle_owner_turn_start_expiry',
       grant(actor) {
         return effects.applyRadiantGuardSacredOathBundle(actor, {
           applierId: actor.id, connectedHit: true
         });
       }
     },
     {
       label: 'Divine Barrier',
       className: 'Saint',
       layerField: 'divineBarrierLayer',
       phase: 'divine_barrier_owner_turn_start_expiry',
       grant(actor) {
         return effects.applyDivineBarrierShieldToRecipients([actor], 100, {
           applier: actor, minimumOne: true, zeroDamageBlocked: false
         });
       }
     }
   ];
   for (let index = 0; index < cases.length; index += 1) {
     const row = cases[index];
     const actor = makeActor(
       'r566-native-owner-start-success-' + index,
       row.className || 'Paladin'
     );
     const grant = row.grant(actor);
     const shieldBefore = actor.shield;
     assert.ok(shieldBefore > 0,
       row.label + ': fixture must begin with a positive source-owned shield');
     assert.ok(actor[row.layerField],
       row.label + ': grant must publish its source-owned layer');

     const result = prepare(actor);
     assert.equal(result.skip, false,
       row.label + ': clean recipient owner-start must preserve the upcoming action');
     assert.equal(result.ownerTurnFinalized, false);
     assert.equal(actor.shield, 0,
       row.label + ': Native owner-start must remove the isolated aggregate shield');
     assert.equal(actor[row.layerField], null,
       row.label + ': Native owner-start must clear the source layer in the same transaction');
     assert.equal(actor.dotOwnerStartTicksApplied, true,
       row.label + ': support-shield expiry must commit before the target-owned DOT phase marker');

     const expiry = result.events.find(event => event.phase === row.phase);
     assert.ok(expiry,
       row.label + ': Native turn preparation must emit its canonical owner-start expiry event');
     assert.equal(expiry.type, 'shield_expiry');
     assert.equal(expiry.actorId, actor.id);
     assert.equal(expiry.applierId, actor.id);
     assert.equal(expiry.shieldRemoved, shieldBefore);
     assert.equal(expiry.shieldAfter, 0);
     assert.equal(expiry.expiryClock, 'recipient_owner_turn_start');
     assert.ok(result.statusPhaseOrder.indexOf(row.phase)
       < result.statusPhaseOrder.indexOf('target_owned_dots'),
     row.label + ': source shield expiry must precede target-owned DOT processing');
   }
 }


 // A teammate-granted Divine Barrier is on its supported recipient clock-only
// 2 -> 1 path. Unsafe Meteor target liveness must reject before that clock,
// aggregate shield, or queue changes.
{
  const applier = makeActor('r567-meteor-target-accessor-applier', 'Saint');
  const actor = makeActor('r567-meteor-target-accessor-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  effects.applyDivineBarrierShieldToRecipients([actor], 100, { applier });
  const barrierLayer = actor.divineBarrierLayer;
  const barrierBefore = structuredClone(barrierLayer);
  const shieldBefore = actor.shield;
  assert.equal(barrierLayer.recipientOwnerTurnsRemaining, 2);
  const target = effects.makeCombatant({
    id: 'r567-meteor-target-accessor-enemy',
    side: 'enemy',
    class: 'Warrior',
    hp: 1000,
    maxHP: 1000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  effects.meteorCast(actor, target, false);

  const queueBefore = structuredClone(actor.meteorQueue);
  const dotMarkerBefore = actor.dotOwnerStartTicksApplied;
  let aliveGetterCalls = 0;
  Object.defineProperty(target, 'alive', {
    configurable: true,
    enumerable: true,
    get() {
      aliveGetterCalls += 1;
      return true;
    }
  });

  assert.throws(
    () => prepare(actor, [applier, actor, target]),
    error => error?.code === 'STRATEGY_METEOR_TARGET_STATE_INVALID'
      && error.field === 'alive'
      && error.reason === 'accessor',
    'Native must reject the Meteor liveness accessor before the supported Divine Barrier clock write'
  );
  assert.equal(aliveGetterCalls, 0,
    'Meteor liveness preflight must inspect the own descriptor without invoking the getter');
  assert.strictEqual(actor.divineBarrierLayer, barrierLayer,
    'the failed Meteor preflight must preserve the teammate-owned source layer');
  assert.deepEqual(actor.divineBarrierLayer, barrierBefore);
  assert.equal(actor.shield, shieldBefore,
    'the failed Meteor preflight must preserve the aggregate shield');
  assert.equal(barrierLayer.recipientOwnerTurnsRemaining, 2,
    'the teammate recipient clock must remain at its original two-turn value');
  assert.deepEqual(actor.meteorQueue, queueBefore,
    'the failed Meteor preflight must preserve the complete pending queue');
  assert.equal(actor.dotOwnerStartTicksApplied, dotMarkerBefore,
    'the failed Meteor preflight must not consume the owner-start phase marker');
}

// If a target changes liveness during the support-shield transaction's
// final descriptor callbacks, the shield transaction must reject before its
// recipient clock commits. The exact Native preflight snapshot is reconfirmed
// at the transaction's own pre-write boundary.
{
  const applier = makeActor('r570-meteor-precommit-applier', 'Saint');
  const actor = makeActor('r570-meteor-precommit-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  effects.applyDivineBarrierShieldToRecipients([actor], 100, { applier });
  const barrierLayer = actor.divineBarrierLayer;
  const barrierBefore = structuredClone(barrierLayer);
  const shieldBefore = actor.shield;
  assert.equal(barrierLayer.recipientOwnerTurnsRemaining, 2);
  const rawTarget = effects.makeCombatant({
    id: 'r570-meteor-precommit-target',
    side: 'enemy',
    class: 'Warrior',
    hp: 1000,
    maxHP: 1000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  effects.meteorCast(actor, rawTarget, false);
  const queueBefore = structuredClone(actor.meteorQueue);
  const aliveDescriptor = Object.getOwnPropertyDescriptor(rawTarget, 'alive');
  let aliveDescriptorCalls = 0;
  const target = new Proxy(rawTarget, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'alive') {
        aliveDescriptorCalls += 1;
        // Native's initial snapshot + three preflight confirmations occupy
        // calls 1-4. The first support-transaction precommit confirmation is
        // call 5, after the shield snapshot/simulation but before any writes.
        if (aliveDescriptorCalls === 5) {
          Object.defineProperty(inner, 'alive', { ...aliveDescriptor, value: false });
        }
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    },
    get(inner, key, receiver) {
      if (key === 'alive') throw new Error('Native Meteor liveness must not use [[Get]]');
      return Reflect.get(inner, key, receiver);
    }
  });
  assert.throws(() => prepare(actor, [applier, actor, target]), error =>
    error?.code === 'STRATEGY_METEOR_TARGET_STATE_INVALID'
      && error.field === 'alive'
      && error.reason === 'read_set_changed',
    'a target mutation during the support-shield transaction must reject before shield writes');
  assert.equal(aliveDescriptorCalls, 5);
  assert.equal(rawTarget.alive, false,
    'the callback-published liveness mutation is preserved');
  assert.strictEqual(actor.divineBarrierLayer, barrierLayer);
  assert.deepEqual(actor.divineBarrierLayer, barrierBefore);
  assert.equal(actor.divineBarrierLayer.recipientOwnerTurnsRemaining, 2,
    'the teammate Divine Barrier clock remains at two');
  assert.equal(actor.shield, shieldBefore,
    'the aggregate Divine Barrier shield remains unchanged');
  assert.deepEqual(actor.meteorQueue, queueBefore,
    'Native preflight conflict leaves the Meteor queue untouched');
  assert.equal(actor.dotOwnerStartTicksApplied, false);
}

// A Proxy [[Get]] lie cannot hide a descriptor-confirmed live Meteor target.
// Invalid live-target HP must still be rejected during Native preflight.
{
  const actor = makeActor('r568-meteor-native-get-lie-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  const target = effects.makeCombatant({
    id: 'r568-meteor-native-get-lie-target',
    side: 'enemy',
    class: 'Warrior',
    hp: 1000,
    maxHP: 1000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  target.hp = target.maxHP + 1;
  Object.defineProperty(target, 'alive', {
    configurable: true, enumerable: true, writable: true, value: true
  });
  effects.meteorCast(actor, target, false);
  const queueBefore = structuredClone(actor.meteorQueue);
  const hpBefore = target.hp;
  let aliveGetCalls = 0;
  const targetProxy = new Proxy(target, {
    get(object, key, receiver) {
      if (key === 'alive') {
        aliveGetCalls += 1;
        return false;
      }
      return Reflect.get(object, key, receiver);
    }
  });

  assert.throws(() => prepare(actor, [actor, targetProxy]), error =>
    error?.code === 'NATIVE_TURN_METEOR_INPUT_INVALID'
      && error.field === 'hp/maxHP',
  'descriptor-confirmed live targets must still receive Native HP validation');
  assert.equal(aliveGetCalls, 0,
    'Native Meteor preflight must never consult the Proxy alive [[Get]] value');
  assert.equal(target.hp, hpBefore);
  assert.deepEqual(actor.meteorQueue, queueBefore);
  assert.equal(actor.dotOwnerStartTicksApplied, false);
}

// The exact Native-prepared liveness descriptor must remain authoritative
// through Native's alternating pre-transaction and support-shield read-set
// sweeps. A target Proxy publishes descriptor drift after the initial snapshot;
// the first subsequent sweep that observes it must reject before any owner-start
// shield clock, aggregate or later phase can commit.
{
  const applier = makeActor('r571-meteor-preflight-snapshot-applier', 'Saint');
  const actor = makeActor('r571-meteor-preflight-snapshot-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  effects.applyDivineBarrierShieldToRecipients([actor], 100, { applier });
  const barrierLayer = actor.divineBarrierLayer;
  const shieldBefore = actor.shield;
  const target = effects.makeCombatant({
    id: 'r571-meteor-preflight-snapshot-target',
    side: 'enemy',
    class: 'Warrior',
    hp: 1000,
    maxHP: 1000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  effects.meteorCast(actor, target, false);
  const queueBefore = structuredClone(actor.meteorQueue);
  const targetHpBefore = target.hp;
  let aliveDescriptorReads = 0;
  let changedAfterPreflight = false;
  const targetProxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'alive') {
        aliveDescriptorReads += 1;
        const descriptor = Reflect.getOwnPropertyDescriptor(inner, key);
        // One snapshot read plus three Native preflight confirmation passes
        // precede the support-shield transaction's first before-commit pass.
        // Return the captured value on that callback but publish false behind
        // it; the next alternating sweep must detect the descriptor drift.
        if (aliveDescriptorReads === 5 && !changedAfterPreflight) {
          changedAfterPreflight = true;
          Object.defineProperty(inner, 'alive', { ...descriptor, value: false });
          return descriptor;
        }
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });

  let failure = null;
  try {
    prepare(actor, [applier, actor, targetProxy]);
  } catch (error) {
    failure = error;
  }
  assert.equal(changedAfterPreflight, true,
    'the target descriptor callback must mutate liveness during the support transaction pre-commit read-set confirmation');
  assert.equal(aliveDescriptorReads >= 6, true,
    'a later sweep must re-read alive after the stale descriptor callback');
  assert.equal(failure?.code, 'STRATEGY_METEOR_TARGET_STATE_INVALID',
    'the earliest Native read-set sweep must reject descriptor drift before publishing support writes');
  assert.equal(failure?.field, 'alive');
  assert.equal(failure?.reason, 'read_set_changed');
  assert.equal(target.alive, false,
    'the caller-published liveness mutation is preserved');
  assert.equal(target.hp, targetHpBefore,
    'the stale Native preflight cannot authorize delayed damage to the changed target');
  assert.deepEqual(actor.meteorQueue, queueBefore,
    'the prepared queue remains intact before resolution');
  assert.strictEqual(actor.divineBarrierLayer, barrierLayer,
    'the independent supported owner-start barrier layer remains the same source-owned object');
  assert.equal(barrierLayer.recipientOwnerTurnsRemaining, 2,
    'the supported Divine Barrier recipient clock remains unchanged when the before-commit read set rejects');
  assert.equal(actor.shield, shieldBefore,
    'the rejected before-commit transaction leaves aggregate shield unchanged');
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'later DoT processing does not run after a prepared Meteor liveness mismatch');
}

// Simulate a queue row being removed at the Native -> Effects resolver
// seam without placing a Proxy inside the participant graph (the support
// transaction intentionally requires plain-data participants). The real
// Effects resolver receives the original prepared set and must retain the
// disappeared row as an explicit unresolved receipt.
{
  const applier = makeActor('r572-meteor-row-removed-applier', 'Saint');
  const actor = makeActor('r572-meteor-row-removed-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  effects.applyDivineBarrierShieldToRecipients([actor], 100, { applier });
  const barrierLayer = actor.divineBarrierLayer;
  const aggregateShieldBefore = actor.shield;
  const target = effects.makeCombatant({
    id: 'r572-meteor-row-removed-target', side: 'enemy', class: 'Warrior',
    hp: 1000, maxHP: 1000, shield: 0,
    defenseCore: 200, defenseEquipment: 40, petDefenseContribution: 0
  });
  effects.meteorCast(actor, target, false);
  const targetHpBefore = target.hp;
  const queue = actor.meteorQueue;
  const originalResolver = effects.resolveMeteorAtTurnStart;
  let resolverCalled = false;
  let queueRemoved = false;
  let preparedSetSeen = false;
  let result;
  effects.resolveMeteorAtTurnStart = function removePreparedRowAtResolverBoundary(owner, roster, preparedSet) {
    resolverCalled = true;
    preparedSetSeen = Array.isArray(preparedSet) && preparedSet.length === 1;
    assert.strictEqual(owner.meteorQueue, queue,
      'Native must hand the exact preflighted queue object to Effects');
    owner.meteorQueue.length = 0;
    queueRemoved = true;
    return originalResolver.call(this, owner, roster, preparedSet);
  };
  try {
    result = prepare(actor, [applier, actor, target]);
  } finally {
    effects.resolveMeteorAtTurnStart = originalResolver;
  }
  assert.equal(resolverCalled, true);
  assert.equal(preparedSetSeen, true,
    'the Effects resolver receives the exact one-row Native-prepared snapshot');
  assert.equal(queueRemoved, true,
    'the prepared queue row is removed at the resolver seam after Native preflight and support commit');
  assert.equal(result.status, 'unresolved');
  assert.equal(result.actionReady, false);
  assert.equal(result.skipReason, 'meteor_target_liveness_unresolved');
  assert.equal(result.ownerTurnFinalized, false);
  assert.equal(result.events.some(event => event.status === 'unresolved_target_liveness'
    && event.reason === 'prepared_read_set_mismatch'
    && event.targetId === target.id), true,
  'the missing prepared row remains visible as an unresolved receipt');
  assert.equal(target.hp, targetHpBefore,
    'a removed prepared row cannot resolve damage from a stale snapshot');
  assert.equal(actor.meteorQueue.length, 0);
  assert.equal(barrierLayer.recipientOwnerTurnsRemaining, 1,
    'the supported teammate Divine Barrier clock can commit before the later resolver-boundary mutation');
  assert.equal(actor.shield, aggregateShieldBefore,
    'the recipient clock-only step does not change aggregate shield');
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'the unresolved Meteor receipt blocks the subsequent owner-start DOT phase');
}

// Post-drain liveness failure is a typed unresolved turn-preparation result,
// never an ordinary action-ready candidate or a silent successful skip.
{
  const actor = makeActor('r569-meteor-unresolved-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  const target = effects.makeCombatant({
    id: 'r569-meteor-unresolved-target',
    side: 'enemy',
    class: 'Warrior',
    hp: 1000,
    maxHP: 1000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  effects.meteorCast(actor, target, false);
  const originalHp = target.hp;
  const originalQueue = actor.meteorQueue;
  let queueDrainCallback = false;
  let aliveGetCalls = 0;
  actor.meteorQueue = new Proxy(originalQueue, {
    set(queue, key, value, receiver) {
      if (key === 'length' && value === 0) queueDrainCallback = true;
      return Reflect.set(queue, key, value, receiver);
    }
  });
  const targetProxy = new Proxy(target, {
    getOwnPropertyDescriptor(object, key) {
      if (key === 'alive' && queueDrainCallback) {
        throw new Error('Meteor target liveness unavailable after queue drain');
      }
      return Reflect.getOwnPropertyDescriptor(object, key);
    },
    get(object, key, receiver) {
      if (key === 'alive') aliveGetCalls += 1;
      return Reflect.get(object, key, receiver);
    }
  });

  const result = prepare(actor, [actor, targetProxy]);
  assert.equal(queueDrainCallback, true);
  assert.equal(result.status, 'unresolved');
  assert.equal(result.skip, true);
  assert.equal(result.skipReason, 'meteor_target_liveness_unresolved');
  assert.equal(result.actionReady, false);
  assert.equal(result.errorCode, 'NATIVE_TURN_METEOR_RESOLUTION_UNRESOLVED');
  assert.equal(result.field, 'alive');
  assert.equal(result.reason, 'post_drain_liveness_unverified');
  assert.equal(result.ownerTurnFinalized, false,
    'an unresolved receipt must not invent owner-turn consumption');
  assert.equal(result.ownerTurnEndRequired, false,
    'an unresolved receipt cannot enter the normal action/owner-turn-end flow');
  assert.ok(result.events.some(event =>
    event.status === 'unresolved_target_liveness'
      && event.errorCode === 'STRATEGY_METEOR_TARGET_STATE_INVALID'));
  assert.ok(!result.statusPhaseOrder.includes('target_owned_dots'),
    'later owner-start ticks must not be committed on unresolved Meteor state');
  assert.equal(actor.dotOwnerStartTicksApplied, false);
  assert.equal(target.hp, originalHp,
    'unverified target liveness must not apply delayed damage');
  assert.equal(actor.meteorQueue.length, 0,
    'the queued event is consumed only with its explicit unresolved receipt');
  assert.equal(aliveGetCalls, 0,
    'neither preflight nor post-drain resolution may use target.alive [[Get]]');
}

// A target descriptor callback removes the prepared own alive field only
// when the exact queue has been drained. Pre-drain descriptor sweeps may read
// the target any number of times; the first post-drain read must preserve the
// unresolved receipt instead of downgrading that previously-live target to dead.
{
  const actor = makeActor('r570-meteor-post-drain-alive-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  const rawTarget = effects.makeCombatant({
    id: 'r570-meteor-post-drain-alive-target',
    side: 'enemy',
    class: 'Warrior',
    hp: 1000,
    maxHP: 1000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  effects.meteorCast(actor, rawTarget, false);
  const targetHpBefore = rawTarget.hp;
  let aliveDescriptorReads = 0;
  let deleteSucceeded = false;
  let deletionObservedAfterDrain = false;
  const target = new Proxy(rawTarget, {
    getOwnPropertyDescriptor(inner, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(inner, key);
      if (key === 'alive') {
        aliveDescriptorReads += 1;
        if (!deleteSucceeded && actor.meteorQueue.length === 0 && descriptor) {
          deletionObservedAfterDrain = true;
          deleteSucceeded = Reflect.deleteProperty(inner, 'alive');
        }
      }
      return descriptor;
    }
  });

  const result = prepare(actor, [actor, target]);
  assert.ok(aliveDescriptorReads > 0,
    'Native and Effects must inspect the target through own descriptors');
  assert.equal(deletionObservedAfterDrain, true,
    'the own alive descriptor is removed only after the queue has drained');
  assert.equal(deleteSucceeded, true,
    'the post-drain callback removes the previously prepared own alive descriptor');
  assert.equal(result.status, 'unresolved');
  assert.equal(result.skip, true);
  assert.equal(result.skipReason, 'meteor_target_liveness_unresolved');
  assert.equal(result.actionReady, false,
    'the prepared live target cannot be reclassified as an ordinary dead target after drain');
  assert.equal(result.ownerTurnFinalized, false,
    'the unresolved delayed target does not invent owner-turn consumption');
  assert.equal(result.reason, 'post_drain_liveness_unverified');
  assert.ok(result.events.some(event =>
    event.status === 'unresolved_target_liveness'
      && event.targetId === rawTarget.id
      && event.errorCode === 'STRATEGY_METEOR_TARGET_STATE_INVALID'));
  assert.equal(rawTarget.hp, targetHpBefore,
    'a target whose prepared liveness descriptor disappears must receive no delayed damage');
  assert.equal(actor.meteorQueue.length, 0,
    'the already-drained queue is represented by an explicit unresolved receipt');
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'later target-owned DoTs do not run after the unresolved Meteor receipt');
}

// Native Meteor must bind queued multiplier own-data before the resolver. A
// Proxy [[Get]] that reports 3 during preflight and 30 at resolution cannot
// replace the captured value on the no-active-shield-expiry path.
{
  const actor = makeActor('r573-meteor-multiplier-get-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  const target = effects.makeCombatant({
    id: 'r573-meteor-multiplier-get-target',
    side: 'enemy',
    class: 'Warrior',
    hp: 100000,
    maxHP: 100000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  effects.meteorCast(actor, target, false);
  const row = actor.meteorQueue[0];
  let multiplierGetCalls = 0;
  actor.meteorQueue[0] = new Proxy(row, {
    get(inner, key, receiver) {
      if (key === 'multiplier') {
        multiplierGetCalls += 1;
        return multiplierGetCalls === 1 ? 3 : 30;
      }
      return Reflect.get(inner, key, receiver);
    }
  });
  const hpBefore = target.hp;
  const result = prepare(actor, [actor, target]);
  const meteorEvent = result.events.find(event =>
    event.source === 'Meteor Sigil' && event.tag === 'delayed_explosion');
  assert.ok(meteorEvent, 'the captured queued Meteor resolves as the delayed event');
  assert.equal(multiplierGetCalls, 0,
    'Native and Effects must never use queued multiplier [[Get]] after row preflight');
  assert.equal(meteorEvent.input, 3600,
    'the resolver must use the captured multiplier 3 rather than the Proxy [[Get]] value 30');
  assert.equal(target.hp, hpBefore - 3600);
  assert.equal(actor.meteorQueue.length, 0);
}

// A dead first Meteor recipient must not suppress later live queued work.
// Native validates and resolves each queue row independently, then consumes
// the two-row batch exactly once. The dead target receives no damage and the
// second target receives only its captured-multiplier delayed explosion.
{
  const actor = makeActor('r574-meteor-dead-first-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  const deadTarget = effects.makeCombatant({
    id: 'r574-meteor-dead-first-target',
    side: 'enemy',
    class: 'Warrior',
    hp: 100000,
    maxHP: 100000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  const liveTarget = effects.makeCombatant({
    id: 'r574-meteor-live-second-target',
    side: 'enemy',
    class: 'Warrior',
    hp: 100000,
    maxHP: 100000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  effects.meteorCast(actor, deadTarget, false);
  effects.meteorCast(actor, liveTarget, false);
  assert.equal(actor.meteorQueue.length, 2);
  assert.deepEqual(actor.meteorQueue.map(row => row.targetId), [deadTarget.id, liveTarget.id]);
  assert.ok(actor.meteorQueue.every(row => row.multiplier === 3
    && row.due === 'next_owner_turn_start'));

  const deadHpBefore = deadTarget.hp;
  const liveHpBefore = liveTarget.hp;
  // The first target becomes dead before the owner's turn starts. Its queued
  // row is still visited, but it cannot abort validation/resolution of row 2.
  deadTarget.hp = 0;
  deadTarget.alive = false;

  const result = prepare(actor, [actor, deadTarget, liveTarget]);
  const meteorEvents = result.events.filter(event =>
    event.source === 'Meteor Sigil' && event.tag === 'delayed_explosion');
  assert.equal(meteorEvents.length, 1,
    'only the one live target receives a delayed Meteor event');
  assert.equal(meteorEvents[0].targetId, liveTarget.id,
    'the second queued target still resolves after the first target is dead');
  assert.equal(meteorEvents[0].input, 3600,
    'the live target uses the captured 3x queued multiplier');
  assert.equal(deadTarget.hp, 0,
    'the dead first target receives no delayed damage');
  assert.equal(deadTarget.hp, Math.min(deadHpBefore, 0));
  assert.equal(liveTarget.hp, liveHpBefore - 3600,
    'the later live target receives exactly one captured-multiplier explosion');
  assert.equal(actor.meteorQueue.length, 0,
    'both queue rows are consumed by the single successful owner-start resolution');
  assert.equal(result.events.filter(event =>
    event.source === 'Meteor Sigil' && event.targetId === liveTarget.id).length, 1,
  'the live queued row is not resolved more than once');
}

// A changed own-data multiplier descriptor between Native preflight and the
// resolver is unresolved, non-actionable and leaves the queued row untouched.
{
  const actor = makeActor('r573-meteor-multiplier-descriptor-owner', 'Warrior');
  actor.attackCore = 1000;
  actor.attackEquipment = 200;
  actor.petAttackContribution = 0;
  const target = effects.makeCombatant({
    id: 'r573-meteor-multiplier-descriptor-target',
    side: 'enemy',
    class: 'Warrior',
    hp: 100000,
    maxHP: 100000,
    shield: 0,
    defenseCore: 200,
    defenseEquipment: 40,
    petDefenseContribution: 0
  });
  effects.meteorCast(actor, target, false);
  const row = actor.meteorQueue[0];
  let multiplierDescriptorReads = 0;
  actor.meteorQueue[0] = new Proxy(row, {
    getOwnPropertyDescriptor(inner, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(inner, key);
      if (key === 'multiplier') {
        multiplierDescriptorReads += 1;
        if (multiplierDescriptorReads >= 5 && descriptor) {
          return { ...descriptor, value: 30 };
        }
      }
      return descriptor;
    }
  });
  const hpBefore = target.hp;
  const result = prepare(actor, [actor, target]);
  assert.ok(multiplierDescriptorReads >= 5,
    'the adversarial descriptor changes only after Native has completed preflight');
  assert.equal(result.status, 'unresolved');
  assert.equal(result.actionReady, false);
  assert.ok(result.events.some(event =>
    event.status === 'unresolved_queue_row'
      && event.errorCode === 'STRATEGY_METEOR_QUEUE_ROW_STATE_INVALID'
      && event.field === 'multiplier'
      && event.reason === 'read_set_changed'));
  assert.equal(target.hp, hpBefore,
    'a changed queued multiplier cannot cause delayed damage');
  assert.equal(actor.meteorQueue.length, 1,
    'a pre-drain row mismatch preserves the queued event for safe retry');
}

// Divine Barrier granted by a teammate has a recipient-relative two-owner-turn
 // clock. The first recipient start decrements only the layer; after that turn
 // is finalized, the second recipient start expires the residual aggregate.
 // Keep the remote Saint applier and recipient distinct through both Native
 // transitions so the event's actor/applier ownership cannot collapse to self.
 {
   const applier = makeActor('r566-divine-barrier-two-turn-applier', 'Saint');
   const recipient = makeActor('r566-divine-barrier-two-turn-recipient', 'Warrior');
   effects.applyDivineBarrierShieldToRecipients([recipient], 100, { applier });
   const layer = recipient.divineBarrierLayer;
   const originalShield = recipient.shield;
   const initialClock = layer.recipientOwnerTurnsRemaining;
   assert.equal(initialClock, 2,
     'teammate Divine Barrier begins with two recipient owner turns remaining');
   assert.ok(originalShield > 0);
   const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
   const roster = [applier, recipient];

   const first = lifecycle.prepareActorTurn(roster, recipient.id);
   assert.equal(first.skip, false,
     'the first recipient owner start must preserve the upcoming action');
   assert.equal(recipient.shield, originalShield,
     'the first teammate owner start advances only the recipient clock');
   assert.equal(recipient.divineBarrierLayer, layer,
     'the first teammate owner start retains the same source-owned layer');
   assert.equal(layer.recipientOwnerTurnsRemaining, 1);
   const clockEvent = first.events.find(event =>
     event.phase === 'divine_barrier_recipient_turn_clock_advance');
   assert.ok(clockEvent,
     'the first Native recipient start emits the clock-advance event');
   assert.equal(clockEvent.type, 'shield_duration_tick');
   assert.equal(clockEvent.actorId, recipient.id);
   assert.equal(clockEvent.applierId, applier.id);
   assert.equal(clockEvent.shieldRemoved, 0);
   assert.equal(clockEvent.shieldAfter, originalShield);
   assert.equal(clockEvent.recipientOwnerTurnsRemaining, 1);
   assert.equal(clockEvent.expiryClock, 'recipient_owner_turn_start');

   const finalized = lifecycle.finalizeActorTurn(roster, recipient.id);
   assert.equal(finalized.finalized, true,
     'the recipient action/skip must consume the first owner turn before the next start');
   assert.equal(recipient.dotOwnerStartTicksApplied, false,
     'finalizing the first recipient turn re-arms the next owner-start phase');
   assert.equal(recipient.divineBarrierLayer, layer);
   assert.equal(layer.recipientOwnerTurnsRemaining, 1);

   const second = lifecycle.prepareActorTurn(roster, recipient.id);
   assert.equal(second.skip, false,
     'the second recipient owner start must preserve the upcoming action');
   assert.equal(recipient.shield, 0,
     'the second teammate owner start expires the residual Divine Barrier aggregate');
   assert.equal(recipient.divineBarrierLayer, null,
     'the second teammate owner start clears the source-owned layer atomically');
   assert.equal(applier.shield, 0,
     'expiring the recipient layer cannot mutate the remote applier');
   const expiry = second.events.find(event =>
     event.phase === 'divine_barrier_owner_turn_start_expiry');
   assert.ok(expiry,
     'the second Native recipient start emits the canonical Divine Barrier expiry');
   assert.equal(expiry.type, 'shield_expiry');
   assert.equal(expiry.actorId, recipient.id);
   assert.equal(expiry.applierId, applier.id,
     'the expiry receipt must retain the distinct remote grant owner');
   assert.equal(expiry.shieldRemoved, originalShield);
   assert.equal(expiry.shieldAfter, 0);
   assert.equal(expiry.expiryClock, 'recipient_owner_turn_start');
   assert.ok(second.statusPhaseOrder.indexOf('divine_barrier_owner_turn_start_expiry')
     < second.statusPhaseOrder.indexOf('target_owned_dots'),
   'the second-start shield expiry precedes target-owned DOT processing');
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
  let getterCalls = 0;
  Object.defineProperty(actor, 'radiantGuardShieldLayer', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return originalLayer;
    }
  });
  const accessorDescriptor = Object.getOwnPropertyDescriptor(actor, 'radiantGuardShieldLayer');

  assert.throws(() => prepare(actor), error => {
    assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
    assert.equal(error.field, 'radiantGuardShieldLayer');
    assert.equal(error.reason, 'accessor');
    return true;
  });
  assert.equal(actor.shield, originalShield,
    'accessor-backed source layer must not cause partial aggregate expiry');
  assert.equal(getterCalls, 0, 'owner-turn preparation must reject accessors before legacy validators execute');
  assert.deepEqual(Object.getOwnPropertyDescriptor(actor, 'radiantGuardShieldLayer'), accessorDescriptor);
  assert.equal(actor.hp, originalHp);
  assert.equal(actor.dotOwnerStartTicksApplied, originalDotMarker);
}

{
  const actor = makeActor('r526-rg-proxy-id-no-reentry');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  const actorId = actor.id;
  const originalShield = actor.shield;
  let idReads = 0;
  Object.defineProperty(actor, 'radiantGuardShieldLayer', {
    configurable: true,
    enumerable: true,
    get() {
      throw new Error('shield-layer accessor must be rejected from its descriptor');
    }
  });
  const accessorDescriptor = Object.getOwnPropertyDescriptor(actor, 'radiantGuardShieldLayer');
  const proxy = new Proxy(actor, {
    get(target, field, receiver) {
      if (field === 'id') {
        idReads += 1;
        throw new Error('Native shield rejection must not read Proxy actor.id');
      }
      return Reflect.get(target, field, receiver);
    }
  });

  assert.throws(() => api.nativeTurnPreparation.createNativeTurnLifecycle()
    .prepareActorTurn([proxy], actorId), error => {
      assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
      assert.equal(error.field, 'radiantGuardShieldLayer');
      assert.equal(error.reason, 'accessor');
      return true;
    });
  assert.equal(idReads, 0,
    'Native error translation must use captured error.unitId without dispatching the actor.id getter');
  assert.equal(actor.shield, originalShield);
  assert.deepEqual(Object.getOwnPropertyDescriptor(actor, 'radiantGuardShieldLayer'), accessorDescriptor,
    'rejecting a shield accessor must preserve its original descriptor');
}

{
  const actor = makeActor('r526-rg-poisoned-starts-with');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  const actorId = actor.id;
  const layer = actor.radiantGuardShieldLayer;
  const originalShield = actor.shield;
  Object.defineProperty(actor, 'radiantGuardShieldLayer', {
    configurable: true,
    enumerable: true,
    get() { return layer; }
  });
  let descriptorTrapCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'radiantGuardShieldLayer') {
        descriptorTrapCalls += 1;
        String.prototype.startsWith = function () {
          throw new Error('poisoned String.prototype.startsWith during shield preflight');
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  const originalStartsWith = String.prototype.startsWith;
  let caught = null;
  try {
    api.nativeTurnPreparation.createNativeTurnLifecycle()
      .prepareActorTurn([proxy], actorId);
  } catch (error) {
    caught = error;
  } finally {
    String.prototype.startsWith = originalStartsWith;
  }
  assert.ok(caught, 'hostile descriptor trap must still produce a typed owner-turn rejection');
  assert.equal(caught.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
  assert.equal(caught.field, 'radiantGuardShieldLayer');
  assert.equal(caught.reason, 'accessor');
  assert.equal(descriptorTrapCalls, 1);
  assert.equal(actor.shield, originalShield);
  assert.equal(Object.getOwnPropertyDescriptor(actor, 'radiantGuardShieldLayer').get !== undefined, true);
}

{
  const actor = makeActor('r526-rg-nested-accessor-first-read');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  const originalLayer = actor.radiantGuardShieldLayer;
  const originalRemaining = originalLayer.remaining;
  const originalShield = actor.shield;
  const originalHp = actor.hp;
  const originalDotMarker = actor.dotOwnerStartTicksApplied;
  let getterCalls = 0;
  Object.defineProperty(originalLayer, 'remaining', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return originalRemaining;
    }
  });
  const accessorDescriptor = Object.getOwnPropertyDescriptor(originalLayer, 'remaining');

  assert.throws(() => prepare(actor), error => {
    assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
    assert.equal(error.field, 'radiantGuardShieldLayer.remaining');
    assert.equal(error.reason, 'accessor');
    return true;
  });
  assert.equal(getterCalls, 0, 'owner-turn preflight must reject nested layer accessors before legacy validators');
  assert.deepEqual(Object.getOwnPropertyDescriptor(originalLayer, 'remaining'), accessorDescriptor);
  assert.equal(actor.radiantGuardShieldLayer, originalLayer);
  assert.equal(actor.shield, originalShield);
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

// A caller Proxy waits until the final own-descriptor inspection of the
// actor graph, after the nested shield residual and aggregate have already
// been examined by the ordinary lifecycle validators. The native clone
// boundary must then reject the Proxy before detached expiry or any Engine
// write, so no finite number of revalidation passes is needed.
{
  const actor = makeActor('r526-rg-final-descriptor-proxy');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  const sourceLayer = actor.radiantGuardShieldLayer;
  const initialRemaining = sourceLayer.remaining;
  const initialShield = actor.shield;
  const initialHp = actor.hp;
  const initialDotMarker = actor.dotOwnerStartTicksApplied;
  const finalDescriptorKey = 'zFinalShieldPreflightDescriptor';
  Object.defineProperty(actor, finalDescriptorKey, {
    configurable: true,
    enumerable: true,
    writable: true,
    value: 'last'
  });

  let finalDescriptorReads = 0;
  let reentrantMutationCount = 0;
  const proxyActor = new Proxy(actor, {
    getOwnPropertyDescriptor(target, property) {
      if (property === finalDescriptorKey) {
        finalDescriptorReads += 1;
        const remainingDescriptor = Reflect.getOwnPropertyDescriptor(sourceLayer, 'remaining');
        assert.ok(remainingDescriptor && Object.prototype.hasOwnProperty.call(remainingDescriptor, 'value'));
        Reflect.defineProperty(sourceLayer, 'remaining', {
          ...remainingDescriptor,
          value: initialRemaining - 1
        });
        target.shield = initialShield - 1;
        reentrantMutationCount += 1;
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });

  assert.throws(() => prepare(proxyActor), error => {
    assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
    assert.equal(error.field, 'actor');
    assert.equal(error.reason, 'proxy_target_rejected');
    return true;
  });

  assert.equal(finalDescriptorReads, 1,
    'the adversary must re-enter on the final own-descriptor read of the actor graph');
  assert.equal(reentrantMutationCount, 1,
    'the final descriptor trap must mutate the nested residual and aggregate exactly once');
  assert.equal(proxyActor.radiantGuardShieldLayer, sourceLayer,
    'Proxy rejection must preserve the source layer identity');
  assert.equal(sourceLayer.remaining, initialRemaining - 1,
    'the caller mutation must remain visible; the Engine must not overwrite the nested residual');
  assert.equal(actor.shield, initialShield - 1,
    'the caller mutation must remain visible; the Engine must not overwrite the aggregate');
  assert.equal(actor.hp, initialHp,
    'Proxy rejection must not apply owner-start HP damage');
  assert.equal(actor.dotOwnerStartTicksApplied, initialDotMarker,
    'Proxy rejection must not consume the owner-start phase');
}

// An enumerable nested Proxy may unlink itself while its ownKeys trap runs.
// Retaining only the root (or only non-enumerable values) would let the later
// root structuredClone miss this Proxy after it replaces its parent field.
// The independent clone check must still reject it before expiry simulation.
{
  const actor = makeActor('r526-rg-nested-proxy-self-detach');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  const sourceLayer = actor.radiantGuardShieldLayer;
  const initialShield = actor.shield;
  const initialHp = actor.hp;
  const initialDotMarker = actor.dotOwnerStartTicksApplied;
  const initialPoisonTurns = actor.poisonTurns;
  const initialResource = actor.resource;
  const unresolvedClock = 'unresolved_at_recipient_owner_turn_start';
  let ownKeysCalls = 0;
  const proxyLayer = new Proxy(sourceLayer, {
    ownKeys(target) {
      ownKeysCalls += 1;
      // Mutate a supported source-layer field and replace the enumerable
      // parent reference with an ordinary object before root clone-check.
      target.expiryClock = unresolvedClock;
      actor.radiantGuardShieldLayer = structuredClone(target);
      return Reflect.ownKeys(target);
    }
  });
  actor.radiantGuardShieldLayer = proxyLayer;

  assert.throws(() => prepare(actor), error => {
    // The complete descriptor-backed shield snapshot now rejects this
    // root-reference drift before the later support-expiry clone boundary.
    assert.equal(error.code, 'NATIVE_TURN_STATUS_STATE_INVALID');
    assert.equal(error.field, 'radiantGuardShieldLayer');
    assert.equal(error.causeCode, 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID');
    return true;
  });

  assert.equal(ownKeysCalls, 1,
    'the nested enumerable Proxy must detach itself during the graph ownKeys pass');
  assert.notEqual(actor.radiantGuardShieldLayer, proxyLayer,
    'the hostile ownKeys trap must have replaced the parent field with a plain object');
  assert.equal(actor.radiantGuardShieldLayer.expiryClock, unresolvedClock,
    'the caller mutation remains visible but the Engine must reject before consuming the unresolved clock');
  assert.equal(sourceLayer.expiryClock, unresolvedClock,
    'the nested Proxy trap must have mutated the original source-layer object');
  assert.equal(actor.shield, initialShield,
    'nested Proxy rejection must not commit a stale aggregate-shield value');
  assert.equal(actor.hp, initialHp,
    'nested Proxy rejection must not apply owner-start HP damage');
  assert.equal(actor.poisonTurns, initialPoisonTurns,
    'nested Proxy rejection must not tick owner-start Poison');
  assert.equal(actor.resource, initialResource,
    'nested Proxy rejection must not grant owner-start resource');
  assert.equal(actor.dotOwnerStartTicksApplied, initialDotMarker,
    'nested Proxy rejection must not consume the owner-start phase');
}

// A Proxy that would mutate the ledger from a commit-time defineProperty trap
// is rejected by the same pre-transaction trust boundary. Its commit trap must
// never execute, and the source ledger/aggregate remain untouched.
{
  const actor = makeActor('r526-rg-commit-time-proxy');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  const sourceLayer = actor.radiantGuardShieldLayer;
  const initialRemaining = sourceLayer.remaining;
  const initialShield = actor.shield;
  const initialHp = actor.hp;
  const initialDotMarker = actor.dotOwnerStartTicksApplied;
  let commitTrapCalls = 0;
  const proxyActor = new Proxy(actor, {
    defineProperty(target, property, descriptor) {
      commitTrapCalls += 1;
      if (property === 'shield' || property === 'radiantGuardShieldLayer') {
        const remainingDescriptor = Reflect.getOwnPropertyDescriptor(sourceLayer, 'remaining');
        if (remainingDescriptor && Object.prototype.hasOwnProperty.call(remainingDescriptor, 'value')) {
          Reflect.defineProperty(sourceLayer, 'remaining', {
            ...remainingDescriptor,
            value: initialRemaining - 1
          });
        }
        target.shield = initialShield - 1;
      }
      return Reflect.defineProperty(target, property, descriptor);
    }
  });

  assert.throws(() => prepare(proxyActor), error => {
    assert.equal(error.code, 'NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED');
    assert.equal(error.field, 'actor');
    assert.equal(error.reason, 'proxy_target_rejected');
    return true;
  });

  assert.equal(commitTrapCalls, 0,
    'a commit-time defineProperty trap must be rejected before any transaction write is attempted');
  assert.equal(actor.radiantGuardShieldLayer, sourceLayer);
  assert.equal(sourceLayer.remaining, initialRemaining,
    'a rejected commit target must preserve the complete nested source residual');
  assert.equal(actor.shield, initialShield,
    'a rejected commit target must preserve the aggregate shield');
  assert.equal(actor.hp, initialHp,
    'commit-target rejection must not apply owner-start HP damage');
  assert.equal(actor.dotOwnerStartTicksApplied, initialDotMarker,
    'commit-target rejection must not consume the owner-start phase');
}

 
// Native owner-start phase gates must consume the same descriptor-captured
// target-owned status values that were validated at entry. A Proxy [[Get]]
// result cannot hide a Poison clock while a teammate Divine Barrier survives
// the recipient's first owner turn.
{
  const applier = makeActor('r573-poison-barrier-applier', 'Saint');
  const actor = makeActor('r573-poison-barrier-owner', 'Warrior');
  effects.addPoison(actor, 1);
  effects.applyDivineBarrierShieldToRecipients([actor], 100, { applier });
  const shieldBefore = actor.shield;
  const barrierBefore = structuredClone(actor.divineBarrierLayer);
  const hpBefore = actor.hp;
  const markerBefore = actor.dotOwnerStartTicksApplied;
  let poisonTurnsGetCalls = 0;
  const proxy = new Proxy(actor, {
    get(target, field, receiver) {
      if (field === 'poisonTurns') {
        poisonTurnsGetCalls += 1;
        return 0;
      }
      return Reflect.get(target, field, receiver);
    }
  });

  assert.throws(() => api.nativeTurnPreparation.createNativeTurnLifecycle()
    .prepareActorTurn([proxy], actor.id), error => {
      assert.equal(error.code, 'NATIVE_TURN_DIVINE_BARRIER_OWNER_START_OVERLAP_UNRESOLVED');
      assert.ok(error.pendingPhases.includes('poison_while_shield_survives'));
      return true;
    }, 'a getter-visible zero cannot erase descriptor-observed Poison from the Divine Barrier overlap gate');
  assert.equal(poisonTurnsGetCalls, 0,
    'Native phase selection must not re-read the validated Poison clock through [[Get]]');
  assert.equal(actor.poisonTurns, 1);
  assert.equal(actor.shield, shieldBefore);
  assert.deepEqual(actor.divineBarrierLayer, barrierBefore,
    'the surviving teammate layer must not advance on an unresolved Poison overlap');
  assert.equal(actor.hp, hpBefore,
    'an unresolved owner-start overlap must not tick Poison');
  assert.equal(actor.dotOwnerStartTicksApplied, markerBefore,
    'an unresolved owner-start overlap must not consume the DOT phase');
}

// The same descriptor/value boundary applies to target-owned Frostfire. A
// getter-visible empty array cannot make an active Frostfire tick appear
// compatible with a Radiant Guard owner-start expiry whose phase is unresolved.
{
  const actor = makeActor('r573-frostfire-radiant-guard-owner', 'Paladin');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  effects.addFrostfire(actor, 100, 2);
  const shieldBefore = actor.shield;
  const layerBefore = structuredClone(actor.radiantGuardShieldLayer);
  const frostfireBefore = structuredClone(actor.frostfireEffects);
  const hpBefore = actor.hp;
  const markerBefore = actor.dotOwnerStartTicksApplied;
  let frostfireGetCalls = 0;
  const proxy = new Proxy(actor, {
    get(target, field, receiver) {
      if (field === 'frostfireEffects') {
        frostfireGetCalls += 1;
        return [];
      }
      return Reflect.get(target, field, receiver);
    }
  });

  assert.throws(() => api.nativeTurnPreparation.createNativeTurnLifecycle()
    .prepareActorTurn([proxy], actor.id), error => {
      assert.equal(error.code, 'NATIVE_TURN_RADIANT_GUARD_OWNER_START_PHASE_UNRESOLVED');
      assert.ok(error.pendingPhases.includes('frostfire'));
      return true;
    }, 'a getter-visible empty array cannot hide descriptor-observed Frostfire');
  assert.equal(frostfireGetCalls, 0,
    'Native phase selection must use the validated Frostfire row snapshot, not [[Get]]');
  assert.equal(actor.shield, shieldBefore,
    'unresolved Frostfire timing must not expire Radiant Guard');
  assert.deepEqual(actor.radiantGuardShieldLayer, layerBefore);
  assert.deepEqual(actor.frostfireEffects, frostfireBefore,
    'the unresolved overlap must not advance or rewrite Frostfire');
  assert.equal(actor.hp, hpBefore,
    'the unresolved overlap must not tick Frostfire');
  assert.equal(actor.dotOwnerStartTicksApplied, markerBefore,
    'the unresolved overlap must not consume the DOT phase');
}

 
// A later descriptor callback cannot rewrite an earlier target-owned effect
// counter after it was captured. The bounded read-set confirmation must reject
// the mixed snapshot before any owner-start tick or phase-marker write.
{
  const actor = makeActor('r574-effect-status-readset-drift', 'Warrior');
  effects.addPoison(actor, 1);
  const poisonBefore = Object.getOwnPropertyDescriptor(actor, 'poisonTurns');
  const hpBefore = actor.hp;
  const markerBefore = actor.dotOwnerStartTicksApplied;
  let changed = false;
  let burnDescriptorCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'burnTurns') {
        burnDescriptorCalls += 1;
        if (!changed) {
          changed = true;
          Object.defineProperty(target, 'poisonTurns', {
            ...poisonBefore, value: 0
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  assert.throws(() => api.nativeTurnPreparation.createNativeTurnLifecycle()
    .prepareActorTurn([proxy], actor.id), error => {
      assert.equal(error.code, 'NATIVE_TURN_STATUS_STATE_INVALID');
      assert.equal(error.field, 'poisonTurns');
      assert.equal(error.reason, 'read_set_changed');
      return true;
    }, 'a later status descriptor callback cannot substitute an earlier captured Poison clock');
  assert.equal(changed, true,
    'the adversarial descriptor callback must mutate Poison during later Burn inspection');
  assert.ok(burnDescriptorCalls > 0);
  assert.deepEqual(Object.getOwnPropertyDescriptor(actor, 'poisonTurns'), {
    ...poisonBefore, value: 0
  }, 'the caller-owned mutation is retained and not overwritten by Engine rollback');
  assert.equal(actor.hp, hpBefore,
    'rejected mixed status snapshot must not tick owner-start damage');
  assert.equal(actor.dotOwnerStartTicksApplied, markerBefore,
    'rejected mixed status snapshot must not consume the owner-start phase');
}

 
// The status snapshot must remain valid across later read-only preflight
// callbacks too. A Proxy queue read can mutate the already-captured Poison
// descriptor; Native must reject before it commits the owner-start tick.
{
  const actor = makeActor('r575-effect-status-late-preflight-drift', 'Warrior');
  effects.addPoison(actor, 1);
  const poisonBefore = Object.getOwnPropertyDescriptor(actor, 'poisonTurns');
  const hpBefore = actor.hp;
  const markerBefore = actor.dotOwnerStartTicksApplied;
  let changed = false;
  const proxy = new Proxy(actor, {
    get(target, field, receiver) {
      if (field === 'meteorQueue' && !changed) {
        changed = true;
        Object.defineProperty(target, 'poisonTurns', {
          ...poisonBefore, value: 0
        });
      }
      return Reflect.get(target, field, receiver);
    }
  });

  assert.throws(() => api.nativeTurnPreparation.createNativeTurnLifecycle()
    .prepareActorTurn([proxy], actor.id), error => {
      assert.equal(error.code, 'NATIVE_TURN_STATUS_STATE_INVALID');
      assert.equal(error.field, 'poisonTurns');
      assert.equal(error.reason, 'read_set_changed');
      return true;
    }, 'late preflight callback cannot change Poison after the status snapshot was confirmed');
  assert.equal(changed, true,
    'the queue Proxy callback must run after the initial status capture');
  assert.deepEqual(Object.getOwnPropertyDescriptor(actor, 'poisonTurns'), {
    ...poisonBefore, value: 0
  }, 'the callback-owned change remains visible');
  assert.equal(actor.hp, hpBefore,
    'late read-set drift must reject before the Poison tick');
  assert.equal(actor.dotOwnerStartTicksApplied, markerBefore,
    'late read-set drift must reject before owner-start phase consumption');
}


// A Proxy descriptor trap during the confirmation sweep must not be able to
// replace the reflection, comparison, has-own or apply intrinsics used by the
// final owner-start state check. The same callback changes the captured Poison
// value; the read-set check must reject before owner-start mutation.
{
  const actor = makeActor('r576-effect-status-intrinsic-poison', 'Warrior');
  effects.addPoison(actor, 1);
  const poisonBefore = Object.getOwnPropertyDescriptor(actor, 'poisonTurns');
  const originalGetOwn = Object.getOwnPropertyDescriptor;
  const originalIs = Object.is;
  const originalHasOwn = Object.prototype.hasOwnProperty;
  const originalApply = Reflect.apply;
  const originalDefine = Object.defineProperty;
  const hpBefore = actor.hp;
  const markerBefore = actor.dotOwnerStartTicksApplied;
  let poisonDescriptorCalls = 0;
  let poisoned = false;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'poisonTurns') {
        poisonDescriptorCalls += 1;
        if (poisonDescriptorCalls === 2) {
          poisoned = true;
          originalDefine(target, 'poisonTurns', {
            ...poisonBefore, value: 0
          });
          Object.getOwnPropertyDescriptor = () => poisonBefore;
          Object.is = () => true;
          Object.prototype.hasOwnProperty = () => true;
          Reflect.apply = () => true;
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    assert.throws(() => api.nativeTurnPreparation.createNativeTurnLifecycle()
      .prepareActorTurn([proxy], actor.id), error => {
        assert.equal(error.code, 'NATIVE_TURN_STATUS_STATE_INVALID');
        assert.equal(error.field, 'poisonTurns');
        assert.equal(error.reason, 'read_set_changed');
        return true;
      }, 'captured intrinsics must detect status drift after same-realm intrinsic poisoning');
  } finally {
    Object.getOwnPropertyDescriptor = originalGetOwn;
    Object.is = originalIs;
    Object.prototype.hasOwnProperty = originalHasOwn;
    Reflect.apply = originalApply;
  }

  assert.equal(poisoned, true, 'the trap must poison intrinsics on first read-set confirmation');
  assert.deepEqual(Object.getOwnPropertyDescriptor(actor, 'poisonTurns'), {
    ...poisonBefore, value: 0
  }, 'the caller-owned status change remains visible');
  assert.equal(actor.hp, hpBefore,
    'intrinsic poisoning must not allow owner-start damage');
  assert.equal(actor.dotOwnerStartTicksApplied, markerBefore,
    'intrinsic poisoning must not allow owner-start phase consumption');
}

// A later status-counter descriptor is a caller-controlled boundary
// before Native captures the Frostfire rows. It can poison Array.prototype
// push/filter, so subsequent read-set appends and the Frostfire census must not
// use those mutable methods.
{
  const actor = makeActor('r577-effect-status-array-method-poison', 'Paladin');
  effects.applyRadiantGuardShield(actor, { connectedHit: true });
  effects.addFrostfire(actor, 100, 2);
  const originalPush = Array.prototype.push;
  const originalFilter = Array.prototype.filter;
  const originalDefineProperty = Object.defineProperty;
  const originalArrayIsArray = Array.isArray;
  const originalNumberIsSafeInteger = Number.isSafeInteger;
  const frostfireRows = actor.frostfireEffects;
  const originalIndexFive = Object.getOwnPropertyDescriptor(Array.prototype, '5');
  const originalArrayLength = Object.getOwnPropertyDescriptor(Array.prototype, 'length');
  const originalRemainingDamage = Object.getOwnPropertyDescriptor(Object.prototype, 'remainingDamage');
  const originalTurnsRemaining = Object.getOwnPropertyDescriptor(Object.prototype, 'turnsRemaining');
  const shieldBefore = actor.shield;
  const layerBefore = structuredClone(actor.radiantGuardShieldLayer);
  const frostfireBefore = structuredClone(actor.frostfireEffects);
  const hpBefore = actor.hp;
  const markerBefore = actor.dotOwnerStartTicksApplied;
  let poisoned = false;
  let inheritedIndexSetterCalls = 0;
  let remainingDamageSetterCalls = 0;
  let turnsRemainingSetterCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'burnTurns' && !poisoned) {
        poisoned = true;
        Array.prototype.push = function () { return this.length; };
        Array.prototype.filter = function () { return []; };
        Array.isArray = value => value === frostfireRows ? false : originalArrayIsArray(value);
        Number.isSafeInteger = value => value === 100 || value === 2
          ? false : originalNumberIsSafeInteger(value);
        originalDefineProperty(Array.prototype, '5', {
          configurable: true,
          set(_value) { inheritedIndexSetterCalls += 1; }
        });
        originalDefineProperty(Object.prototype, 'remainingDamage', {
          configurable: true,
          set(_value) { remainingDamageSetterCalls += 1; }
        });
        originalDefineProperty(Object.prototype, 'turnsRemaining', {
          configurable: true,
          set(_value) { turnsRemainingSetterCalls += 1; }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    assert.throws(() => api.nativeTurnPreparation.createNativeTurnLifecycle()
      .prepareActorTurn([proxy], actor.id), error => {
        assert.equal(error.code, 'NATIVE_TURN_RADIANT_GUARD_OWNER_START_PHASE_UNRESOLVED');
        assert.ok(error.pendingPhases.includes('frostfire'));
        return true;
      }, 'captured Frostfire rows remain visible when callbacks poison Array methods');
  } finally {
    Array.prototype.push = originalPush;
    Array.prototype.filter = originalFilter;
    Array.isArray = originalArrayIsArray;
    Number.isSafeInteger = originalNumberIsSafeInteger;
    if (originalIndexFive) originalDefineProperty(Array.prototype, '5', originalIndexFive);
    else delete Array.prototype[5];
    originalDefineProperty(Array.prototype, 'length', originalArrayLength);
    if (originalRemainingDamage) originalDefineProperty(Object.prototype, 'remainingDamage', originalRemainingDamage);
    else delete Object.prototype.remainingDamage;
    if (originalTurnsRemaining) originalDefineProperty(Object.prototype, 'turnsRemaining', originalTurnsRemaining);
    else delete Object.prototype.turnsRemaining;
  }

  assert.equal(poisoned, true, 'the descriptor callback must poison Array/Number predicates and Array methods');
  assert.equal(inheritedIndexSetterCalls, 0,
    'read-set appends must define own array indexes without invoking Array.prototype setters');
  assert.equal(remainingDamageSetterCalls, 0,
    'Frostfire row projection must not assign through Object.prototype.remainingDamage');
  assert.equal(turnsRemainingSetterCalls, 0,
    'Frostfire row projection must not assign through Object.prototype.turnsRemaining');
  assert.equal(actor.shield, shieldBefore,
    'poisoned Array methods must not hide Frostfire and expire Radiant Guard');
  assert.deepEqual(actor.radiantGuardShieldLayer, layerBefore);
  assert.deepEqual(actor.frostfireEffects, frostfireBefore);
  assert.equal(actor.hp, hpBefore, 'unsupported Frostfire overlap must not tick');
  assert.equal(actor.dotOwnerStartTicksApplied, markerBefore,
    'unsupported Frostfire overlap must not consume the owner-start phase');
}

console.log('Native support-shield owner-start write preflight passed: Radiant Guard, Sacred Oath, composite and both Divine Barrier expiry clocks reject non-writable destinations without partial ledger or aggregate-shield mutation.');
