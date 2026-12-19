'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function makeTarget(id, overrides = {}) {
  return api.effects.makeCombatant({
    id,
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 0,
    poisoned: false,
    ...overrides
  });
}

function descriptorPair(target) {
  return {
    poisonTurns: Object.getOwnPropertyDescriptor(target, 'poisonTurns'),
    poisoned: Object.getOwnPropertyDescriptor(target, 'poisoned')
  };
}

function assertPair(target, expected, message) {
  assert.deepEqual(descriptorPair(target), expected, message);
}

function capturePoisonFailure(operation, expectedField, expectedReason) {
  let error;
  try {
    operation();
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'the invalid Poison transaction must fail closed');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, expectedField);
  assert.equal(error.reason, expectedReason);
  return error;
}

// New Engine-owned combatants publish a complete paired Poison status.
// Duration-only inputs derive the compatibility boolean; legacy boolean-only
// inputs remain legacy-only rather than becoming contradictory by default.
{
  const ordinary = api.effects.makeCombatant({
    id: 'poison-constructor-default', side: 'enemy', maxHP: 1000
  });
  assert.equal(Object.getOwnPropertyDescriptor(ordinary, 'poisonTurns').value, 0);
  assert.equal(Object.getOwnPropertyDescriptor(ordinary, 'poisoned').value, false);

  const durationOnly = api.effects.makeCombatant({
    id: 'poison-constructor-duration-only', side: 'enemy', maxHP: 1000, poisonTurns: 2
  });
  assert.equal(Object.getOwnPropertyDescriptor(durationOnly, 'poisonTurns').value, 2);
  assert.equal(Object.getOwnPropertyDescriptor(durationOnly, 'poisoned').value, true);

  const legacyOnly = api.effects.makeCombatant({
    id: 'poison-constructor-legacy-only', side: 'enemy', maxHP: 1000, poisoned: true
  });
  assert.equal(Object.prototype.hasOwnProperty.call(legacyOnly, 'poisonTurns'), false);
  assert.equal(Object.getOwnPropertyDescriptor(legacyOnly, 'poisoned').value, true);
}

// The supported additive application/refresh rule remains monotone in the
// owner-turn clock. The compatibility boolean is committed as part of the
// same state transition when the legacy projection is present.
{
  const target = makeTarget('poison-positive-refresh');
  api.effects.addPoison(target, 3);
  assert.equal(target.poisonTurns, 3);
  assert.equal(target.poisoned, true);

  api.effects.addPoison(target, 1);
  assert.equal(target.poisonTurns, 3,
    'a shorter reapplication must not shorten the existing Poison clock');
  assert.equal(target.poisoned, true);

  api.effects.addPoison(target, 5);
  assert.equal(target.poisonTurns, 5);
  assert.equal(target.poisoned, true);
}

for (const invalidTurns of [0, -1, 1.5, NaN, Infinity, 2 ** 53, '3', null, true]) {
  const target = makeTarget('poison-invalid-duration-' + String(invalidTurns));
  const before = descriptorPair(target);
  assert.throws(
    () => api.effects.addPoison(target, invalidTurns),
    error => error instanceof TypeError
      && error.message === 'Poison duration must be a positive safe integer number of owner turns'
  );
  assertPair(target, before,
    'invalid Poison duration must not mutate either status descriptor');
}

// A Proxy that acknowledges a no-op write to the compatibility flag cannot
// make the paired poisonTurns/poisoned transition appear successful.
{
  const target = makeTarget('poison-noop-flag-write');
  const before = descriptorPair(target);
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'poisoned') return true;
      return Reflect.set(inner, key, value, inner);
    }
  });
  capturePoisonFailure(() => api.effects.addPoison(proxy, 3), 'poisoned', 'write_failure');
  assertPair(target, before,
    'a failed paired Poison write must restore the exact original descriptors');
}

// A later setter may mutate an earlier field after its local postcondition
// passed. The complete desired pair must be revalidated before success.
{
  const target = makeTarget('poison-cross-field-write');
  const before = descriptorPair(target);
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      const committed = Reflect.set(inner, key, value, inner);
      if (committed && key === 'poisoned') Reflect.set(inner, 'poisonTurns', 0, inner);
      return committed;
    }
  });
  capturePoisonFailure(() => api.effects.addPoison(proxy, 3), 'poisonTurns', 'write_failure');
  assertPair(target, before,
    'cross-field Proxy mutation must roll the entire Poison pair back');
}

// A Proxy that also lies during rollback must be reported as rollback_failure;
// the caller must not receive a successful transition or a false restoration.
{
  const target = makeTarget('poison-rollback-noop');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'poisoned') return false;
      return Reflect.set(inner, key, value, inner);
    },
    defineProperty(inner, key, descriptor) {
      if (key === 'poisonTurns') return true;
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });
  const error = capturePoisonFailure(
    () => api.effects.addPoison(proxy, 3), 'poisonTurns', 'rollback_failure'
  );
  assert.match(error.message, /rollback of poisonTurns failed/);
  assert.equal(target.poisonTurns, 3,
    'the failed rollback remains visible rather than being reported as restored');
  assert.equal(target.poisoned, false);
}

// Re-entrant rollback traps can corrupt a field whose earlier rollback was
// individually verified. Only the final whole-pair check detects that damage.
{
  const target = makeTarget('poison-rollback-cross-field');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'poisoned') return false;
      return Reflect.set(inner, key, value, inner);
    },
    defineProperty(inner, key, descriptor) {
      const restored = Reflect.defineProperty(inner, key, descriptor);
      if (restored && key === 'poisonTurns') Reflect.set(inner, 'poisoned', true, inner);
      return restored;
    }
  });
  capturePoisonFailure(
    () => api.effects.addPoison(proxy, 3), 'poisoned', 'rollback_failure'
  );
  assert.equal(target.poisonTurns, 0);
  assert.equal(target.poisoned, true,
    'the second rollback trap mutation must remain visible as a failed rollback');
}

// The real owner-end consumer uses the same pair transaction when it advances
// the clock after the actor's action.
{
  const target = makeTarget('poison-owner-end-noop-flag', {
    poisonTurns: 1,
    poisoned: true,
    dotOwnerStartTicksApplied: true
  });
  const before = descriptorPair(target);
  const beforePhase = Object.getOwnPropertyDescriptor(target, 'dotOwnerStartTicksApplied');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'poisoned') return true;
      return Reflect.set(inner, key, value, inner);
    }
  });
  capturePoisonFailure(
    () => api.effects.advanceOwnerTurn(proxy), 'poisoned', 'write_failure'
  );
  assertPair(target, before,
    'a failed owner-end Poison clock update restores the complete pair');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(target, 'dotOwnerStartTicksApplied'),
    beforePhase,
    'a failed Poison transaction must occur before the owner-end phase marker is cleared'
  );
}

// The owner-end receipt must use the validated Poison snapshot. Reading
// poisonTurns back through a caller Proxy after the lifecycle commit can throw
// after the counter and one-shot owner-start marker have already advanced.
{
  const target = makeTarget('poison-owner-end-receipt-snapshot', {
    poisonTurns: 1,
    poisoned: true,
    dotOwnerStartTicksApplied: true
  });
  let poisonTurnsGetCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, key, receiver) {
      if (key === 'poisonTurns') {
        poisonTurnsGetCalls += 1;
        throw new Error('owner-end receipt must not reread the caller Poison counter');
      }
      return Reflect.get(inner, key, receiver);
    }
  });
  const result = api.effects.advanceOwnerTurn(proxy);
  assert.equal(poisonTurnsGetCalls, 0,
    'owner-end validation, commit and receipt must not invoke Proxy [[Get]] for Poison duration');
  assert.equal(result.dotDurationBefore.poisonTurns, 1);
  assert.equal(result.dotDurationAfter.poisonTurns, 0);
  assert.equal(Object.getOwnPropertyDescriptor(target, 'poisonTurns').value, 0);
  assert.equal(Object.getOwnPropertyDescriptor(target, 'poisoned').value, false);
  assert.equal(Object.getOwnPropertyDescriptor(target, 'dotOwnerStartTicksApplied').value, false);
}

// Owner-end receipts use the already-validated snapshots and Party AP
// commit result. A caller Proxy must not get a second chance to throw after
// the owner-end DoT/phase/Party AP state has advanced.
{
  const target = makeTarget('poison-owner-end-no-postcommit-receipt-reads', {
    poisonTurns: 1,
    poisoned: true,
    dotOwnerStartTicksApplied: true,
    oathShieldCooldown: 2,
    partyArmorPenTurns: 2,
    partyArmorPenBuff: 20,
    partyArmorPenApplierId: 'owner-turn-receipt-caster',
    partyArmorPenSkipNextOwnerEnd: false,
    armorPenBuff: 30,
    shield: 15,
    reviveShieldAmount: 15,
    reviveShieldTurns: 1
  });
  const preflightFields = new Set([
    'manaShieldTurns', 'manaShieldLayer', 'oathShieldLayer'
  ]);
  const receiptOnlyFields = new Set([
    'oathShieldCooldown',
    'partyArmorPenTurns', 'partyArmorPenSkipNextOwnerEnd', 'partyArmorPenApplierId',
    'shield', 'reviveShieldTurns', 'reviveShieldAmount'
  ]);
  const getCalls = Object.create(null);
  const proxy = new Proxy(target, {
    get(inner, key, receiver) {
      const field = String(key);
      if (preflightFields.has(field)) {
        getCalls[field] = (getCalls[field] || 0) + 1;
        if (getCalls[field] > 1) {
          throw new Error('owner-end receipt must reuse the preflight snapshot for ' + field);
        }
      }
      if (receiptOnlyFields.has(field)) {
        getCalls[field] = (getCalls[field] || 0) + 1;
        throw new Error('owner-end receipt must not reread caller state for ' + field);
      }
      return Reflect.get(inner, key, receiver);
    }
  });

  const result = api.effects.advanceOwnerTurn(proxy);
  for (const field of preflightFields) {
    assert.equal(getCalls[field], 1,
      field + ' may be read only by its existing preflight validator');
  }
  for (const field of receiptOnlyFields) {
    assert.equal(getCalls[field] || 0, 0,
      field + ' must come from a preflight snapshot or committed plan result');
  }
  assert.equal(result.oathShieldCooldown, 1);
  assert.equal(result.manaShieldTurns, 0);
  assert.equal(result.manaShieldLayer, null);
  assert.equal(result.oathShieldLayer, null);
  assert.equal(result.oathShieldExpired, 0);
  assert.equal(result.reviveShieldExpired, 15);
  assert.equal(result.partyArmorPenTurns, 1);
  assert.equal(result.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(result.partyArmorPenApplierId, 'owner-turn-receipt-caster');
  assert.equal(result.dotDurationAfter.poisonTurns, 0);
  assert.equal(result.dotOwnerStartTicksApplied, false);
  assert.equal(target.poisonTurns, 0);
  assert.equal(target.dotOwnerStartTicksApplied, false);
  assert.equal(target.oathShieldCooldown, 1);
  assert.equal(target.partyArmorPenTurns, 1);
  assert.equal(target.shield, 0);
  assert.equal(target.reviveShieldTurns, 0);
  assert.equal(target.reviveShieldAmount, 0);
}

// A Party AP setter callback may not replace the already-snapshotted Oath
// cooldown and let the finalizer decrement a different value. The Party AP
// ledger and owner-turn DoT prelude must roll back together when this
// cross-field mutation is observed during the transactional write pass.
{
  const target = makeTarget('owner-turn-cooldown-cross-field-mutation', {
    poisonTurns: 1,
    poisoned: true,
    dotOwnerStartTicksApplied: true,
    oathShieldCooldown: 2,
    partyArmorPenTurns: 1,
    partyArmorPenBuff: 20,
    partyArmorPenApplierId: 'owner-turn-cooldown-caster',
    partyArmorPenSkipNextOwnerEnd: false,
    armorPenBuff: 30
  });
  let cooldownMutated = false;
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      if (field === 'dotOwnerStartTicksApplied' && !cooldownMutated) {
        cooldownMutated = true;
        const cooldownDescriptor = Object.getOwnPropertyDescriptor(inner, 'oathShieldCooldown');
        Object.defineProperty(inner, 'oathShieldCooldown', {
          ...cooldownDescriptor, value: 99
        });
      }
      return Reflect.set(inner, field, value, inner);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
      && error.field === 'oathShieldCooldown'
      && error.reason === 'source_changed_during_snapshot');
  assert.equal(cooldownMutated, true,
    'the DoT phase-marker writer must exercise a callback after the initial cooldown snapshot');
  assert.equal(target.oathShieldCooldown, 2,
    'the callback-mutated cooldown must be restored to its original descriptor value');
  assert.equal(target.poisonTurns, 1,
    'the DoT duration must roll back when the cooldown read-set changes');
  assert.equal(target.poisoned, true,
    'the legacy Poison projection must roll back with its duration');
  assert.equal(target.dotOwnerStartTicksApplied, true,
    'the one-shot owner-start marker must roll back with the DoT pair');
  assert.equal(target.partyArmorPenTurns, 1,
    'Party AP must not commit after the owner-turn read-set changes');
  assert.equal(target.partyArmorPenBuff, 20);
  assert.equal(target.partyArmorPenApplierId, 'owner-turn-cooldown-caster');
  assert.equal(target.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(target.armorPenBuff, 30);
}

// The Oath cooldown decrement is the first staged write in the shared
// transaction. Rejecting it must roll back the already-applied DoT/phase
// prelude before any Party AP field is allowed to commit.
{
  const target = makeTarget('owner-turn-cooldown-write-transaction', {
    poisonTurns: 1,
    poisoned: true,
    dotOwnerStartTicksApplied: true,
    oathShieldCooldown: 1,
    partyArmorPenTurns: 1,
    partyArmorPenBuff: 20,
    partyArmorPenApplierId: 'owner-turn-cooldown-write-caster',
    partyArmorPenSkipNextOwnerEnd: false,
    armorPenBuff: 30
  });
  let cooldownWriteRejected = false;
  const proxy = new Proxy(target, {
    defineProperty(inner, field, descriptor) {
      if (field === 'oathShieldCooldown' && !cooldownWriteRejected) {
        cooldownWriteRejected = true;
        return false;
      }
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
      && error.field === 'oathShieldCooldown'
      && error.reason === 'write_failure');
  assert.equal(cooldownWriteRejected, true,
    'the cooldown must be committed through the shared transaction writer');
  assert.equal(target.oathShieldCooldown, 1,
    'a failed cooldown write must preserve its original value');
  assert.equal(target.poisonTurns, 1,
    'a failed cooldown write must restore the Poison duration');
  assert.equal(target.poisoned, true,
    'a failed cooldown write must restore the legacy Poison projection');
  assert.equal(target.dotOwnerStartTicksApplied, true,
    'a failed cooldown write must restore the one-shot owner-start marker');
  assert.equal(target.partyArmorPenTurns, 1,
    'a failed cooldown write must roll back the Party AP clock');
  assert.equal(target.partyArmorPenBuff, 20,
    'a failed cooldown write must roll back the Party AP contribution');
  assert.equal(target.partyArmorPenApplierId, 'owner-turn-cooldown-write-caster',
    'a failed cooldown write must preserve Party AP ownership');
  assert.equal(target.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(target.armorPenBuff, 30,
    'a failed cooldown write must restore the aggregate armor penetration');
}

// The cooldown write must precede Party AP writes. If a later Party AP
// defineProperty callback changes the cooldown, the transaction must detect
// it and roll back both the cooldown and the Party AP ledger.
{
  const target = makeTarget('owner-turn-cooldown-party-ap-cross-write', {
    poisonTurns: 1,
    poisoned: true,
    dotOwnerStartTicksApplied: true,
    oathShieldCooldown: 2,
    partyArmorPenTurns: 1,
    partyArmorPenBuff: 20,
    partyArmorPenApplierId: 'owner-turn-cooldown-applier',
    partyArmorPenSkipNextOwnerEnd: false,
    armorPenBuff: 30
  });
  let cooldownMutated = false;
  const proxy = new Proxy(target, {
    defineProperty(inner, field, descriptor) {
      if (field === 'partyArmorPenTurns' && !cooldownMutated) {
        cooldownMutated = true;
        const cooldownDescriptor = Object.getOwnPropertyDescriptor(inner, 'oathShieldCooldown');
        Object.defineProperty(inner, 'oathShieldCooldown', {
          ...cooldownDescriptor, value: 99
        });
      }
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
      && error.field === 'oathShieldCooldown'
      && error.reason === 'source_changed_during_snapshot');
  assert.equal(cooldownMutated, true,
    'the Party AP writer must run after the cooldown has been staged');
  assert.equal(target.oathShieldCooldown, 2,
    'the transaction must restore cooldown after a later Party AP callback mutates it');
  assert.equal(target.partyArmorPenTurns, 1,
    'the Party AP clock must roll back with the cooldown');
  assert.equal(target.partyArmorPenBuff, 20);
  assert.equal(target.partyArmorPenApplierId, 'owner-turn-cooldown-applier');
  assert.equal(target.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(target.armorPenBuff, 30);
  assert.equal(target.poisonTurns, 1,
    'the owner-turn Poison decrement must roll back with the Party AP transaction');
  assert.equal(target.poisoned, true);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}

// Miracle Thread is a later callback-capable owner-turn write. It must
// share the cooldown/Party AP transaction so its Proxy callback cannot mutate
// the already-staged cooldown and leave a partial owner-turn receipt.
{
  const target = makeTarget('owner-turn-miracle-thread-cross-field-transaction', {
    poisonTurns: 1,
    poisoned: true,
    dotOwnerStartTicksApplied: true,
    oathShieldCooldown: 2,
    miracleThreadHealCut: 1,
    partyArmorPenTurns: 1,
    partyArmorPenBuff: 20,
    partyArmorPenApplierId: 'owner-turn-miracle-thread-caster',
    partyArmorPenSkipNextOwnerEnd: false,
    armorPenBuff: 30
  });
  let miracleThreadCallbackCount = 0;
  const proxy = new Proxy(target, {
    defineProperty(inner, field, descriptor) {
      if (field === 'miracleThreadHealCut') {
        miracleThreadCallbackCount += 1;
        const cooldownDescriptor = Object.getOwnPropertyDescriptor(inner, 'oathShieldCooldown');
        Object.defineProperty(inner, 'oathShieldCooldown', {
          ...cooldownDescriptor, value: 99
        });
      }
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
      && error.field === 'oathShieldCooldown'
      && error.reason === 'source_changed_during_snapshot');
  assert.ok(miracleThreadCallbackCount >= 2,
    'the Miracle Thread Proxy trap must run during commit and rollback');
  assert.equal(target.oathShieldCooldown, 2,
    'the transaction must restore cooldown after the Miracle Thread callback mutates it');
  assert.equal(target.miracleThreadHealCut, 1,
    'the transaction must roll back the Miracle Thread decrement');
  assert.equal(target.partyArmorPenTurns, 1,
    'the transaction must roll back the Party AP clock');
  assert.equal(target.partyArmorPenBuff, 20);
  assert.equal(target.partyArmorPenApplierId, 'owner-turn-miracle-thread-caster');
  assert.equal(target.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(target.armorPenBuff, 30);
  assert.equal(target.poisonTurns, 1,
    'the owner-turn Poison decrement must roll back with Miracle Thread');
  assert.equal(target.poisoned, true);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}

// A callback from an earlier staged write must not mutate a later
// staged source and have that mutation silently overwritten by the next
// write. Verify the complete mixed before/after read-set between writes.
{
  const target = makeTarget('owner-turn-cooldown-write-mutates-miracle-thread', {
    poisonTurns: 1,
    poisoned: true,
    dotOwnerStartTicksApplied: true,
    oathShieldCooldown: 2,
    miracleThreadHealCut: 1,
    partyArmorPenTurns: 1,
    partyArmorPenBuff: 20,
    partyArmorPenApplierId: 'owner-turn-staged-write-caster',
    partyArmorPenSkipNextOwnerEnd: false,
    armorPenBuff: 30
  });
  let cooldownWriteCallback = false;
  const proxy = new Proxy(target, {
    defineProperty(inner, field, descriptor) {
      if (field === 'oathShieldCooldown' && !cooldownWriteCallback) {
        cooldownWriteCallback = true;
        const miracleDescriptor = Object.getOwnPropertyDescriptor(inner, 'miracleThreadHealCut');
        Object.defineProperty(inner, 'miracleThreadHealCut', {
          ...miracleDescriptor, value: 99
        });
      }
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_MIRACLE_THREAD_HEAL_CUT_STATE_INVALID'
      && error.field === 'miracleThreadHealCut'
      && error.reason === 'source_changed_during_snapshot');
  assert.equal(cooldownWriteCallback, true,
    'the first staged cooldown write must exercise the later-field callback');
  assert.equal(target.oathShieldCooldown, 2,
    'the cooldown transaction must roll back after mutating a later staged field');
  assert.equal(target.miracleThreadHealCut, 1,
    'the callback-mutated Miracle Thread counter must be restored, not overwritten');
  assert.equal(target.partyArmorPenTurns, 1,
    'Party AP must not commit after an earlier staged write mutates a later source');
  assert.equal(target.partyArmorPenBuff, 20);
  assert.equal(target.partyArmorPenApplierId, 'owner-turn-staged-write-caster');
  assert.equal(target.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(target.armorPenBuff, 30);
  assert.equal(target.poisonTurns, 1,
    'the owner-turn Poison clock must roll back with the staged-field transaction');
  assert.equal(target.poisoned, true);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}

// Blessed Recovery consumes the same pair transaction when its named
// outcome cleanses Poison. A failed pair write cannot partially clear the
// recipient or report a successful cleanse.
{
  const owner = api.effects.makeCombatant({
    id: 'poison-cleanse-pair-owner', side: 'ally', maxHP: 1000, hp: 1000
  });
  const recipient = makeTarget('poison-cleanse-pair-recipient', {
    side: 'ally', poisonTurns: 2, poisoned: true
  });
  const before = descriptorPair(recipient);
  const proxy = new Proxy(recipient, {
    set(inner, key, value) {
      if (key === 'poisoned') return true;
      return Reflect.set(inner, key, value, inner);
    }
  });
  capturePoisonFailure(
    () => api.effects.applyBlessedRecoveryCleanseOutcome(owner, proxy, 'Poison'),
    'poisoned', 'write_failure'
  );
  assertPair(recipient, before,
    'a failed Blessed Recovery cleanse restores the complete Poison pair');
}

// A legacy boolean-only Poison observation has no known duration. Successful
// cleanse must clear only that explicit flag and preserve duration unknownness.
{
  const owner = api.effects.makeCombatant({
    id: 'poison-cleanse-legacy-owner', side: 'ally', maxHP: 1000, hp: 1000
  });
  const recipient = api.effects.makeCombatant({
    id: 'poison-cleanse-legacy-recipient', side: 'ally',
    maxHP: 1000, hp: 1000, poisoned: true
  });
  assert.equal(Object.prototype.hasOwnProperty.call(recipient, 'poisonTurns'), false);
  const result = api.effects.applyBlessedRecoveryCleanseOutcome(owner, recipient, 'Poison');
  assert.equal(recipient.poisoned, false);
  assert.equal(Object.prototype.hasOwnProperty.call(recipient, 'poisonTurns'), false,
    'a legacy status cleanse must not invent a Poison duration counter');
  assert.deepEqual(result.removed, { turns: null, durationKnown: false });
  assert.deepEqual(result.stateAfter, {
    poisoned: false, poisonTurns: null, durationKnown: false
  });
}

// Poison's target preflight reads slotVacant through its own data descriptor;
// it must reject accessors without invoking a getter and must reject a vacant
// initiative slot before the Poison state is touched.
{
  const target = makeTarget('poison-vacant-slot-accessor');
  let getterCalls = 0;
  Object.defineProperty(target, 'slotVacant', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return false;
    }
  });
  const before = descriptorPair(target);
  const error = capturePoisonFailure(
    () => api.effects.addPoison(target, 3), 'slotVacant', 'accessor'
  );
  assert.match(error.message, /own data property/);
  assert.equal(getterCalls, 0);
  assertPair(target, before);
}
{
  const target = makeTarget('poison-vacant-slot');
  target.slotVacant = true;
  const before = descriptorPair(target);
  assert.throws(
    () => api.effects.addPoison(target, 3),
    error => error.code === 'STRATEGY_VACANT_SLOT_NOT_COMBATANT'
  );
  assertPair(target, before,
    'a vacant initiative slot must be rejected before Poison state changes');
}

// Own and inherited Poison status accessors are unavailable data, not values
// for the Engine to coerce or evaluate.
{
  const target = makeTarget('poison-own-status-accessor');
  let getterCalls = 0;
  Object.defineProperty(target, 'poisonTurns', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 0;
    }
  });
  const error = capturePoisonFailure(
    () => api.effects.addPoison(target, 3), 'poisonTurns', 'accessor'
  );
  assert.match(error.message, /own data property/);
  assert.equal(getterCalls, 0);
  assert.equal(target.poisoned, false);
}
{
  const target = makeTarget('poison-inherited-status-accessor');
  delete target.poisoned;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'poisoned', {
    configurable: true,
    get() {
      getterCalls += 1;
      return false;
    }
  });
  Object.setPrototypeOf(target, prototype);
  const error = capturePoisonFailure(
    () => api.effects.addPoison(target, 3), 'poisoned', 'inherited_property'
  );
  assert.match(error.message, /inherited status is not accepted/);
  assert.equal(getterCalls, 0);
  assert.equal(target.poisonTurns, 0);
}

// Hostile Proxy reflection is normalized at each public Poison boundary. These
// tests keep the target's observable state byte-for-byte unchanged and ensure
// attacker-controlled trap messages never escape in Engine errors.
{
  const target = makeTarget('poison-revoked-add-proxy');
  const before = descriptorPair(target);
  const revocable = Proxy.revocable(target, {});
  revocable.revoke();
  const error = capturePoisonFailure(
    () => api.effects.addPoison(revocable.proxy, 2),
    'slotVacant',
    'reflection_failure'
  );
  assert.equal(error.message, 'Poison slotVacant descriptor inspection failed');
  assertPair(target, before,
    'a revoked target must fail the vacancy preflight before changing Poison state');
}
{
  const target = makeTarget('poison-revoked-query-proxy');
  const before = descriptorPair(target);
  const revocable = Proxy.revocable(target, {});
  revocable.revoke();
  const error = capturePoisonFailure(
    () => api.effects.isPoisonActive(revocable.proxy),
    'unit',
    'reflection_failure'
  );
  assert.equal(error.message, 'Poison status type inspection failed');
  assertPair(target, before,
    'a revoked read-only Poison query must not mutate its wrapped target');
}

// Descriptor-trap failures during own-data inspection must be converted to
// the fixed field-specific TypeError rather than leaking a Proxy exception.
{
  const target = makeTarget('poison-poison-turns-descriptor-trap');
  const before = descriptorPair(target);
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'poisonTurns') throw new Error('opaque poisonTurns descriptor trap detail');
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  const error = capturePoisonFailure(
    () => api.effects.addPoison(proxy, 2),
    'poisonTurns',
    'reflection_failure'
  );
  assert.equal(error.message, 'Poison poisonTurns descriptor inspection failed');
  assert.equal(error.message.includes('opaque poisonTurns descriptor trap detail'), false);
  assertPair(target, before,
    'a failed poisonTurns descriptor read must not change either status descriptor');
}

// Only a raw Engine-owned identity may use the prototype walk to prove a
// missing counter absent. A Proxy wrapper is not promoted by a lying/throwing
// [[HasProperty]] trap, while the original raw identity remains initializable.
{
  const target = makeTarget('poison-poison-turns-has-trap');
  delete target.poisonTurns;
  const before = descriptorPair(target);
  let hasCalls = 0;
  const proxy = new Proxy(target, {
    has(inner, key) {
      if (key === 'poisonTurns') {
        hasCalls += 1;
        throw new Error('opaque poisonTurns has trap detail');
      }
      return Reflect.has(inner, key);
    }
  });
  const proxyFailure = capturePoisonFailure(
    () => api.effects.addPoison(proxy, 2),
    'poisonTurns',
    'untrusted_missing_own_data'
  );
  assert.match(proxyFailure.message, /own data property on a non-Engine-owned target/);
  assert.equal(hasCalls, 0,
    'the untrusted missing-counter path must not consult Proxy [[HasProperty]]');
  assertPair(target, before,
    'an untrusted Proxy cannot create an own counter over an unverified prototype chain');

  assert.doesNotThrow(
    () => api.effects.addPoison(target, 2),
    'the exact raw Engine-owned identity may initialize a genuinely absent counter'
  );
  assertPair(target, {
    poisonTurns: { value: 2, writable: true, enumerable: true, configurable: true },
    poisoned: { value: true, writable: true, enumerable: true, configurable: true }
  }, 'the raw Engine-owned counter is initialized with the paired own-data Poison state');
}

// A raw Engine-owned identity may inspect its actual prototype chain when
// a counter is absent. If the inherited-descriptor walk encounters a Proxy
// prototype whose getPrototypeOf trap throws, it must normalize the reflection
// failure before adding or changing either paired Poison field.
{
  const target = makeTarget('poison-poison-turns-prototype-trap');
  delete target.poisonTurns;
  const before = descriptorPair(target);
  const originalPrototype = Object.getPrototypeOf(target);
  let getPrototypeOfCalls = 0;
  const throwingPrototype = new Proxy(originalPrototype, {
    getPrototypeOf() {
      getPrototypeOfCalls += 1;
      throw new Error('opaque Poison prototype trap detail');
    }
  });
  Object.setPrototypeOf(target, throwingPrototype);
  try {
    const error = capturePoisonFailure(
      () => api.effects.addPoison(target, 2),
      'poisonTurns',
      'reflection_failure'
    );
    assert.equal(error.message, 'Poison poisonTurns inherited-property inspection failed');
    assert.equal(error.message.includes('opaque Poison prototype trap detail'), false);
    assert.equal(getPrototypeOfCalls, 1,
      'the bounded descriptor walk must call the prototype trap exactly once');
    assertPair(target, before,
      'a failed inherited-descriptor walk must not add poisonTurns or alter the legacy flag');
  } finally {
    Object.setPrototypeOf(target, originalPrototype);
  }
  assert.equal(Object.getPrototypeOf(target), originalPrototype,
    'the test must restore the exact original prototype');
}

// The Poison vacancy preflight itself uses own-descriptor reflection; this
// trap must be normalized before the status descriptors are even inspected.
{
  const target = makeTarget('poison-slot-vacant-descriptor-trap');
  const before = descriptorPair(target);
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'slotVacant') throw new Error('opaque slotVacant descriptor trap detail');
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  const error = capturePoisonFailure(
    () => api.effects.addPoison(proxy, 2),
    'slotVacant',
    'reflection_failure'
  );
  assert.equal(error.message, 'Poison slotVacant descriptor inspection failed');
  assert.equal(error.message.includes('opaque slotVacant descriptor trap detail'), false);
  assertPair(target, before,
    'a throwing vacancy descriptor trap must not mutate either Poison field');
}

// A prior same-realm Proxy trap must not be able to hide or fabricate a
// Poison state by replacing the ambient descriptor, own-property or numeric
// predicates after Effects has initialized its captured reader primitives.
{
  const active = makeTarget('poison-reader-intrinsic-active', {
    poisonTurns: 3, poisoned: true
  });
  const inactive = makeTarget('poison-reader-intrinsic-inactive', {
    poisonTurns: 0, poisoned: false
  });
  const malformed = makeTarget('poison-reader-intrinsic-fractional', {
    poisonTurns: 1.5, poisoned: true
  });
  const invalidDurationTarget = makeTarget('poison-application-intrinsic-fractional', {
    poisonTurns: 0, poisoned: false
  });
  const validTarget = makeTarget('poison-application-intrinsic-valid', {
    poisonTurns: 0, poisoned: false
  });
  const vacant = makeTarget('poison-reader-intrinsic-vacant', {
    poisonTurns: 0, poisoned: false, slotVacant: true
  });
  const before = {
    active: descriptorPair(active),
    inactive: descriptorPair(inactive),
    malformed: descriptorPair(malformed),
    invalidDurationTarget: descriptorPair(invalidDurationTarget),
    validTarget: descriptorPair(validTarget),
    vacant: descriptorPair(vacant),
    slotVacant: Object.getOwnPropertyDescriptor(vacant, 'slotVacant')
  };

  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const nativeReflectOwnKeys = Reflect.ownKeys;
  const originalGetDescriptor = nativeGetOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor');
  const originalHasOwn = nativeGetOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty');
  const originalSafeInteger = nativeGetOwnPropertyDescriptor(Number, 'isSafeInteger');
  let descriptorSpoofCalls = 0;
  let hasOwnSpoofCalls = 0;
  let numericSpoofCalls = 0;
  let activeResult, inactiveResult, invalidError, invalidDurationError, validApplicationError, vacantError;

  const installSpoofers = () => {
    nativeDefineProperty(Object, 'getOwnPropertyDescriptor', {
      configurable: originalGetDescriptor.configurable,
      enumerable: originalGetDescriptor.enumerable,
      writable: originalGetDescriptor.writable,
      value(value, field) {
        if (value === active || value === inactive || value === malformed) {
          if (field === 'poisonTurns' || field === 'poisoned') {
            descriptorSpoofCalls += 1;
            const forged = value === active ? (field === 'poisonTurns' ? 0 : false)
              : value === inactive ? (field === 'poisonTurns' ? 4 : true)
                : (field === 'poisonTurns' ? 0 : false);
            return {
              value: forged, writable: true, enumerable: true, configurable: true
            };
          }
        }
        if (value === vacant && field === 'slotVacant') {
          descriptorSpoofCalls += 1;
          return { value: false, writable: true, enumerable: true, configurable: true };
        }
        return nativeGetOwnPropertyDescriptor(value, field);
      }
    });
    nativeDefineProperty(Object.prototype, 'hasOwnProperty', {
      configurable: originalHasOwn.configurable,
      enumerable: originalHasOwn.enumerable,
      writable: originalHasOwn.writable,
      value() {
        hasOwnSpoofCalls += 1;
        return false;
      }
    });
    nativeDefineProperty(Number, 'isSafeInteger', {
      configurable: originalSafeInteger.configurable,
      enumerable: originalSafeInteger.enumerable,
      writable: originalSafeInteger.writable,
      value() {
        numericSpoofCalls += 1;
        return false;
      }
    });
  };

  const poisonTrigger = new Proxy({}, {
    ownKeys() {
      installSpoofers();
      return [];
    }
  });
  try {
    nativeReflectOwnKeys(poisonTrigger);
    activeResult = api.effects.isPoisonActive(active);
    inactiveResult = api.effects.isPoisonActive(inactive);
    try { api.effects.isPoisonActive(malformed); } catch (error) { invalidError = error; }
    try { api.effects.addPoison(validTarget, 3); } catch (error) { validApplicationError = error; }
    try { api.effects.addPoison(invalidDurationTarget, 1.5); } catch (error) { invalidDurationError = error; }
    try { api.effects.addPoison(vacant, 1); } catch (error) { vacantError = error; }
  } finally {
    nativeDefineProperty(Object, 'getOwnPropertyDescriptor', originalGetDescriptor);
    nativeDefineProperty(Object.prototype, 'hasOwnProperty', originalHasOwn);
    nativeDefineProperty(Number, 'isSafeInteger', originalSafeInteger);
  }

  assert.equal(activeResult, true,
    'a prior Proxy trap cannot turn an actually active Poison clock into inactive');
  assert.equal(inactiveResult, false,
    'a prior Proxy trap cannot fabricate an active Poison clock from zero');
  assert.ok(invalidError, 'fractional Poison duration remains invalid under a poisoned numeric predicate');
  assert.equal(invalidError.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(validApplicationError, undefined,
    'a valid Poison application must succeed when the poisoned ambient Number.isSafeInteger returns false');
  assert.deepEqual(descriptorPair(validTarget), {
    poisonTurns: { value: 3, writable: true, enumerable: true, configurable: true },
    poisoned: { value: true, writable: true, enumerable: true, configurable: true }
  }, 'a valid Poison application must commit the exact paired own-data counters');
  assert.equal(invalidDurationError?.message,
    'Poison duration must be a positive safe integer number of owner turns',
    'fractional duration must still reject under the same poisoned ambient numeric predicate');
  assert.equal(vacantError?.code, 'STRATEGY_VACANT_SLOT_NOT_COMBATANT',
    'the vacant-slot guard must use the captured descriptor, not a forged false value');
  assert.equal(descriptorSpoofCalls, 0);
  assert.equal(hasOwnSpoofCalls, 0);
  assert.equal(numericSpoofCalls, 0);
  assertPair(active, before.active);
  assertPair(inactive, before.inactive);
  assertPair(malformed, before.malformed);
  assertPair(invalidDurationTarget, before.invalidDurationTarget);
  assert.notDeepEqual(descriptorPair(validTarget), before.validTarget,
    'the valid target must carry the successful paired Poison transition');
  assertPair(vacant, before.vacant);
  assert.deepEqual(Object.getOwnPropertyDescriptor(vacant, 'slotVacant'), before.slotVacant);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor'), originalGetDescriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty'), originalHasOwn);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'), originalSafeInteger);
}

// Inherited vacancy markers are inspected only through the exact raw
// Engine-owned identity; a Proxy wrapper cannot lie about its prototype.
{
  const target = makeTarget('poison-inherited-vacancy-owned');
  delete target.slotVacant;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'slotVacant', {
    value: true, writable: true, enumerable: true, configurable: true
  });
  Object.setPrototypeOf(target, prototype);
  let failure;
  try { api.effects.addPoison(target, 1); } catch (error) { failure = error; }
  assert.equal(failure?.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(failure?.field, 'slotVacant');
  assert.equal(failure?.reason, 'inherited_property');
  assert.equal(target.poisonTurns, 0);
  assert.equal(target.poisoned, false);

  let getPrototypeOfCalls = 0;
  let hasCalls = 0;
  const proxy = new Proxy(target, {
    getPrototypeOf() { getPrototypeOfCalls += 1; return null; },
    has() { hasCalls += 1; return false; }
  });
  const proxyFailure = capturePoisonFailure(
    () => api.effects.addPoison(proxy, 1), 'slotVacant', 'untrusted_missing_own_data'
  );
  assert.match(proxyFailure.message, /own data property on a non-Engine-owned target/);
  assert.equal(getPrototypeOfCalls, 0);
  assert.equal(hasCalls, 0);
  assert.equal(target.poisonTurns, 0);
  assert.equal(target.poisoned, false);
}

// The raw Engine-owned identity can inspect its real prototype chain; a
// Proxy wrapper is rejected before its getPrototypeOf/has traps can hide an
// inherited active status and cause writer-created own counters to shadow it.
{
  const target = makeTarget('poison-inherited-status-owned');
  delete target.poisonTurns;
  delete target.poisoned;
  const before = descriptorPair(target);
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'poisonTurns', {
    value: 3, writable: true, enumerable: true, configurable: true
  });
  Object.defineProperty(prototype, 'poisoned', {
    value: true, writable: true, enumerable: true, configurable: true
  });
  Object.setPrototypeOf(target, prototype);

  const writerFailure = capturePoisonFailure(
    () => api.effects.addPoison(target, 2), 'poisonTurns', 'inherited_property'
  );
  assert.match(writerFailure.message, /inherited status is not accepted/);
  const readerFailure = capturePoisonFailure(
    () => api.effects.isPoisonActive(target), 'poisonTurns', 'inherited_property'
  );
  assert.match(readerFailure.message, /inherited status is not accepted/);

  let getPrototypeOfCalls = 0;
  let hasCalls = 0;
  const proxy = new Proxy(target, {
    getPrototypeOf() { getPrototypeOfCalls += 1; return null; },
    has() { hasCalls += 1; return false; }
  });
  const proxyWriterFailure = capturePoisonFailure(
    () => api.effects.addPoison(proxy, 2), 'poisonTurns', 'untrusted_missing_own_data'
  );
  const proxyReaderFailure = capturePoisonFailure(
    () => api.effects.isPoisonActive(proxy), 'poisonTurns', 'untrusted_missing_own_data'
  );
  assert.match(proxyWriterFailure.message, /own data property on a non-Engine-owned target/);
  assert.match(proxyReaderFailure.message, /own data property on a non-Engine-owned target/);
  assert.equal(getPrototypeOfCalls, 0);
  assert.equal(hasCalls, 0);
  assertPair(target, before,
    'neither the raw inherited status nor its Proxy wrapper may synthesize own counters');
  assert.equal(Object.prototype.hasOwnProperty.call(target, 'poisonTurns'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(target, 'poisoned'), false);
}

// The legacy boolean-only shape follows the same owned/raw prototype rule.
{
  const target = makeTarget('poison-inherited-legacy-flag-owned');
  delete target.poisoned;
  const before = descriptorPair(target);
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'poisoned', {
    value: true, writable: true, enumerable: true, configurable: true
  });
  Object.setPrototypeOf(target, prototype);

  const writerFailure = capturePoisonFailure(
    () => api.effects.addPoison(target, 2), 'poisoned', 'inherited_property'
  );
  const readerFailure = capturePoisonFailure(
    () => api.effects.isPoisonActive(target), 'poisoned', 'inherited_property'
  );
  assert.match(writerFailure.message, /inherited status is not accepted/);
  assert.match(readerFailure.message, /inherited status is not accepted/);

  let getPrototypeOfCalls = 0;
  let hasCalls = 0;
  const proxy = new Proxy(target, {
    getPrototypeOf() { getPrototypeOfCalls += 1; return null; },
    has() { hasCalls += 1; return false; }
  });
  const proxyWriterFailure = capturePoisonFailure(
    () => api.effects.addPoison(proxy, 2), 'poisoned', 'untrusted_missing_own_data'
  );
  const proxyReaderFailure = capturePoisonFailure(
    () => api.effects.isPoisonActive(proxy), 'poisoned', 'untrusted_missing_own_data'
  );
  assert.equal(getPrototypeOfCalls, 0);
  assert.equal(hasCalls, 0);
  assert.match(proxyWriterFailure.message, /own data property on a non-Engine-owned target/);
  assert.match(proxyReaderFailure.message, /own data property on a non-Engine-owned target/);
  assertPair(target, before,
    'an inherited active legacy flag cannot be shadowed by a Proxy wrapper');
  assert.equal(Object.prototype.hasOwnProperty.call(target, 'poisoned'), false);
}

// Descriptor traps execute before Poison failures are constructed. Replacing
// page-global constructors from that trap must not replace Engine diagnostics.
{
  const target = makeTarget('poison-reader-error-constructor', {
    poisonTurns: 1.5, poisoned: true
  });
  const nativeTypeError = globalThis.TypeError;
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
  let hostileCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'poisonTurns') {
        globalThis.TypeError = function HostileTypeError() { hostileCalls += 1; };
      }
      return Object.getOwnPropertyDescriptor(inner, field);
    }
  });
  let failure;
  try {
    api.effects.isPoisonActive(proxy);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(globalThis, 'TypeError', originalDescriptor);
  }
  assert.ok(failure instanceof nativeTypeError,
    'Poison reader validation must use the captured native TypeError after a descriptor trap');
  assert.equal(failure.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(failure.field, 'poisonTurns');
  assert.equal(failure.reason, 'invalid_value');
  assert.equal(hostileCalls, 0,
    'the Poison descriptor trap must not redirect failure construction through global TypeError');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'TypeError'), originalDescriptor);
}

// The vacant-slot path raises Error after the same caller descriptor trap.
// Preserve the fixed Engine error identity even when the page replaces Error.
{
  const target = makeTarget('poison-vacant-error-constructor', {
    poisonTurns: 0, poisoned: false, slotVacant: true
  });
  const nativeError = globalThis.Error;
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Error');
  let hostileCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'slotVacant') {
        globalThis.Error = function HostileError() { hostileCalls += 1; };
      }
      return Object.getOwnPropertyDescriptor(inner, field);
    }
  });
  let failure;
  try {
    api.effects.addPoison(proxy, 1);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(globalThis, 'Error', originalDescriptor);
  }
  assert.ok(failure instanceof nativeError,
    'Poison vacancy rejection must use the captured native Error after a descriptor trap');
  assert.equal(failure.code, 'STRATEGY_VACANT_SLOT_NOT_COMBATANT');
  assert.equal(hostileCalls, 0,
    'the Poison vacancy trap must not redirect failure construction through global Error');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'Error'), originalDescriptor);
}

console.log('Poison paired-counter transaction contract passed: additive refresh, owner-end clock consumption, exact descriptor rollback, no-op/cross-field Proxy writes, rollback reentrancy, vacant-slot own-data preflight, captured error constructors and accessor knownness.');
