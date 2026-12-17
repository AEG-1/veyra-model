'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

function makeOwner(id = 'witch-hunt-owner', overrides = {}) {
  return effects.makeCombatant({
    id, side: 'ally', maxHP: 1000, hp: 1000, class: 'Inquisitor',
    witchHuntEnabled: true, ...overrides
  });
}

function makeZealOwner(id = 'witch-hunt-native-owner') {
  return makeOwner(id, {
    resource: 25, resourceMax: 100,
    advancedResourceName: 'Zeal', advancedResource: 25, advancedResourceMax: 100,
    poisonTurns: 1
  });
}

function prepareNativeWitchHunt(owner, target) {
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
  return lifecycle.prepareActorTurn([owner, target], owner.id);
}

function makeTarget(id, overrides = {}) {
  return effects.makeCombatant({
    id, side: 'enemy', maxHP: 1000, hp: 1000,
    witchMarks: 0, ...overrides
  });
}

// The supported positive counter boundary increments without firing.
{
  const owner = makeOwner();
  const target = makeTarget('witch-mark-eight', { witchMarks: 8 });
  const result = effects.witchHuntOwnerTurn(owner, [target]);
  assert.deepEqual(result.marks, [{
    targetId: target.id, marksBefore: 8, marks: 9, triggered: false
  }]);
  assert.deepEqual(result.events, []);
  assert.equal(target.witchMarks, 9);
  assert.equal(target.hp, 1000);
}


// A Proxy that acknowledges a no-op mark increment must not silently prevent
// the counter from advancing. The owner turn fails closed with no side effect.
{
  const owner = makeOwner('witch-mark-proxy-noop-increment-owner');
  const target = makeTarget('witch-mark-proxy-noop-increment', { witchMarks: 8 });
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const proxy = new Proxy(target, {
    defineProperty(inner, field, descriptor) {
      if (field === 'witchMarks' && descriptor.value === 9) return true;
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [proxy]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED');
    assert.equal(error.field, 'witchMarks');
    assert.equal(error.reason, 'write_failure');
    return true;
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
  assert.equal(target.hp, 1000);
  assert.equal(target.alive, true);
}

// The tenth-mark damage and mark reset are one transaction. A no-op reset
// acknowledgement must roll back the already-applied HP/alive mutation.
{
  const owner = makeOwner('witch-mark-proxy-noop-reset-owner');
  const target = makeTarget('witch-mark-proxy-noop-reset', { witchMarks: 9 });
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  const proxy = new Proxy(target, {
    defineProperty(inner, field, descriptor) {
      if (field === 'witchMarks' && descriptor.value === 0) return true;
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [proxy]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED');
    assert.equal(error.field, 'witchMarks');
    assert.equal(error.reason, 'write_failure');
    return true;
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
  assert.equal(target.hp, 1000,
    'a rejected tenth-mark reset must not leave its 30% HP damage applied');
}

// Rollback has its own whole-set postcondition. A later restoration trap that
// mutates the already-restored mark descriptor must be reported as rollback
// failure rather than as if the original mark and damage were restored.
{
  const owner = makeOwner('witch-mark-proxy-rollback-cross-field-owner');
  const target = makeTarget('witch-mark-proxy-rollback-cross-field', { witchMarks: 9 });
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  const proxy = new Proxy(target, {
    set(inner, field, value, receiver) {
      if (field === 'alive') {
        inner.witchMarks = 0;
        inner.alive = false;
        return true;
      }
      return Reflect.set(inner, field, value, receiver);
    },
    defineProperty(inner, field, descriptor) {
      const restored = Reflect.defineProperty(inner, field, descriptor);
      if (restored && field === 'hp' && descriptor.value === beforeHp.value) {
        inner.witchMarks = 8;
      }
      return restored;
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [proxy]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED');
    assert.equal(error.field, 'witchMarks');
    assert.equal(error.reason, 'rollback_failure');
    return true;
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
  assert.notDeepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks,
    'the hostile rollback trap deliberately leaves the mark descriptor corrupted');
  assert.equal(target.hp, 1000);
  assert.equal(target.alive, true);
  assert.equal(target.witchMarks, 8);
}

// The actual native owner-turn consumer must reject a swallowed increment.
// Its earlier owner DOT/resource phases remain separate from the target
// transaction and are intentionally not rolled back here.
{
  const owner = makeZealOwner('witch-native-noop-increment-owner');
  const target = makeTarget('witch-native-noop-increment-target', { class: 'Paladin', witchMarks: 4 });
  const proxy = new Proxy(target, {
    defineProperty(inner, key, descriptor) {
      if (key === 'witchMarks' && descriptor.value === 5) return true;
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });
  assert.throws(() => prepareNativeWitchHunt(owner, proxy), error =>
    error.code === 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
      && error.field === 'witchMarks' && error.reason === 'write_failure');
  assert.equal(target.witchMarks, 4);
  assert.equal(target.hp, 1000);
}

// The native target path uses the same atomic threshold transaction: a
// swallowed tenth-mark reset restores the damage state before returning error.
{
  const owner = makeZealOwner('witch-native-noop-reset-owner');
  const target = makeTarget('witch-native-noop-reset-target', { class: 'Paladin', witchMarks: 9 });
  const beforeHP = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const proxy = new Proxy(target, {
    defineProperty(inner, key, descriptor) {
      if (key === 'witchMarks' && descriptor.value === 0) return true;
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });
  assert.throws(() => prepareNativeWitchHunt(owner, proxy), error =>
    error.code === 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
      && error.field === 'witchMarks' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHP);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
}

// A true-returning no-op HP setter must reject the threshold transaction
// before any result is exposed, then restore all original descriptors.
{
  const owner = makeOwner('witch-noop-hp-owner');
  const target = makeTarget('witch-noop-hp-target', { witchMarks: 9 });
  const beforeHP = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'hp') return true;
      return Reflect.set(inner, key, value, inner);
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [proxy]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'hp' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHP);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
}

// A lethal tenth-mark hit must verify the alive transition as well as HP.
// A Proxy that swallows alive=false cannot leave a target alive at zero HP.
{
  const owner = makeOwner('witch-noop-alive-owner');
  const target = makeTarget('witch-noop-alive-target', {
    hp: 100, maxHP: 1000, witchMarks: 9
  });
  const beforeHP = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'alive' && value === false) return true;
      return Reflect.set(inner, key, value, inner);
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [proxy]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'alive' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHP);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
}

// A later recipient's mark setter can mutate an earlier recipient after its
// local checks passed. The whole all-enemy descriptor set must catch and roll it back.
{
  const owner = makeOwner('witch-cross-recipient-owner');
  const first = makeTarget('witch-cross-recipient-first', { witchMarks: 8 });
  const second = makeTarget('witch-cross-recipient-second', { witchMarks: 8 });
  const secondProxy = new Proxy(second, {
    defineProperty(inner, key, descriptor) {
      if (key === 'witchMarks' && descriptor.value === 9) {
        Reflect.set(first, 'witchMarks', 7, first);
      }
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [first, secondProxy]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
      && error.field === 'witchMarks' && error.reason === 'write_failure');
  assert.equal(first.witchMarks, 8);
  assert.equal(second.witchMarks, 8);
  assert.equal(first.hp, 1000);
  assert.equal(second.hp, 1000);
}

// A prior recipient's Proxy must not be able to change a later threshold
// target's preflight-only shield state after all targets were validated.
// The complete owner-turn batch restores that shield descriptor before failing.
{
  const owner = makeOwner('witch-preflight-shield-cross-recipient-owner');
  const firstRaw = makeTarget('witch-preflight-shield-first', { witchMarks: 8 });
  const later = makeTarget('witch-preflight-shield-later', { witchMarks: 9 });
  const beforeFirstMarks = Object.getOwnPropertyDescriptor(firstRaw, 'witchMarks');
  const beforeFirstHP = Object.getOwnPropertyDescriptor(firstRaw, 'hp');
  const beforeLaterShield = Object.getOwnPropertyDescriptor(later, 'shield');
  const beforeLaterMarks = Object.getOwnPropertyDescriptor(later, 'witchMarks');
  const beforeLaterHP = Object.getOwnPropertyDescriptor(later, 'hp');
  const beforeLaterAlive = Object.getOwnPropertyDescriptor(later, 'alive');
  const first = new Proxy(firstRaw, {
    defineProperty(inner, field, descriptor) {
      if (field === 'witchMarks' && descriptor.value === 9) {
        Object.defineProperty(later, 'shield', {
          ...beforeLaterShield, value: 400
        });
      }
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });

  assert.throws(() => effects.witchHuntOwnerTurn(owner, [first, later]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'shield' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRaw, 'witchMarks'), beforeFirstMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRaw, 'hp'), beforeFirstHP);
  assert.deepEqual(Object.getOwnPropertyDescriptor(later, 'shield'), beforeLaterShield,
    'a preflight-only shield mutation must be restored as part of the whole recipient transaction');
  assert.deepEqual(Object.getOwnPropertyDescriptor(later, 'witchMarks'), beforeLaterMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(later, 'hp'), beforeLaterHP);
  assert.deepEqual(Object.getOwnPropertyDescriptor(later, 'alive'), beforeLaterAlive);
}

// An earlier recipient's Proxy must not change a later target's captured
// mark counter after planning. A stale ninth-mark trigger must never apply
// execution damage to a target whose counter was changed to eight.
{
  const owner = makeOwner('witch-preflight-mark-cross-recipient-owner');
  const firstRaw = makeTarget('witch-preflight-mark-first', { witchMarks: 8 });
  const later = makeTarget('witch-preflight-mark-later', { witchMarks: 9 });
  const beforeFirstMarks = Object.getOwnPropertyDescriptor(firstRaw, 'witchMarks');
  const beforeFirstHP = Object.getOwnPropertyDescriptor(firstRaw, 'hp');
  const beforeLaterMarks = Object.getOwnPropertyDescriptor(later, 'witchMarks');
  const beforeLaterHP = Object.getOwnPropertyDescriptor(later, 'hp');
  const beforeLaterAlive = Object.getOwnPropertyDescriptor(later, 'alive');
  const first = new Proxy(firstRaw, {
    defineProperty(inner, field, descriptor) {
      if (field === 'witchMarks' && descriptor.value === 9) {
        Object.defineProperty(later, 'witchMarks', {
          ...beforeLaterMarks, value: 8
        });
      }
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });

  assert.throws(() => effects.witchHuntOwnerTurn(owner, [first, later]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
      && error.field === 'witchMarks' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRaw, 'witchMarks'), beforeFirstMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRaw, 'hp'), beforeFirstHP);
  assert.deepEqual(Object.getOwnPropertyDescriptor(later, 'witchMarks'), beforeLaterMarks,
    'a later threshold target mark precondition must be restored before damage');
  assert.deepEqual(Object.getOwnPropertyDescriptor(later, 'hp'), beforeLaterHP);
  assert.deepEqual(Object.getOwnPropertyDescriptor(later, 'alive'), beforeLaterAlive);
  assert.equal(later.hp, 1000, 'stale tenth-mark planning must not apply execution damage');
}

// Duplicate references and distinct records with one native target ID are
// rejected during preflight. They must not create duplicate plans from the
// same original counter snapshot or apply the execution twice.
{
  const owner = makeOwner('witch-mark-duplicate-reference-owner');
  const target = makeTarget('witch-mark-duplicate-reference', { witchMarks: 8 });
  const before = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [target, target]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID');
    assert.equal(error.field, 'id');
    assert.equal(error.reason, 'duplicate');
    return true;
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), before);
  assert.equal(target.hp, 1000);
}

{
  const owner = makeOwner('witch-mark-duplicate-id-owner');
  const left = makeTarget('witch-mark-duplicate-id', { witchMarks: 9 });
  const right = makeTarget('witch-mark-duplicate-id', { witchMarks: 9 });
  const beforeLeft = Object.getOwnPropertyDescriptor(left, 'witchMarks');
  const beforeRight = Object.getOwnPropertyDescriptor(right, 'witchMarks');
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [left, right]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID');
    assert.equal(error.field, 'id');
    assert.equal(error.reason, 'duplicate');
    return true;
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(left, 'witchMarks'), beforeLeft);
  assert.deepEqual(Object.getOwnPropertyDescriptor(right, 'witchMarks'), beforeRight);
  assert.equal(left.hp, 1000);
  assert.equal(right.hp, 1000);
}

// The established tenth mark resets the target counter and resolves the
// integer-rounded 30% max-HP damage only after all input preflight succeeds.
{
  const owner = makeOwner();
  const target = makeTarget('witch-mark-nine', { witchMarks: 9 });
  const result = effects.witchHuntOwnerTurn(owner, [target]);
  assert.deepEqual(result.marks, [{
    targetId: target.id, marksBefore: 9, marks: 0, triggered: true
  }]);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].actorId, owner.id);
  assert.equal(result.events[0].targetId, target.id);
  assert.equal(result.events[0].dealt, 300);
  assert.equal(target.witchMarks, 0);
  assert.equal(target.hp, 700);
}

// Side inequality is an enemy relationship only after both identities
// are valid source values. Malformed owner-side values fail before a target
// can enter the mark transaction.
for (const invalidSide of [null, '', 42, 'spectator', 'neutral', 'unknown-side']) {
  const owner = makeOwner('witch-owner-invalid-side');
  const target = makeTarget('witch-target-invalid-owner-side', { witchMarks: 4 });
  owner.side = invalidSide;
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [target]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID');
    assert.equal(error.field, 'side');
    assert.equal(error.reason, 'invalid_value');
    return true;
  });
  assert.equal(target.witchMarks, 4);
  assert.equal(target.hp, 1000);
}

// A malformed later target side must not be treated as an enemy merely
// because it differs from the valid owner side, or leave an earlier target
// partially marked.
for (const invalidSide of [null, '', 42, 'spectator', 'neutral', 'unknown-side']) {
  const owner = makeOwner('witch-owner-valid-side');
  const first = makeTarget('witch-valid-enemy-first', { witchMarks: 4 });
  const invalid = makeTarget('witch-invalid-side-later', { witchMarks: 9 });
  invalid.side = invalidSide;
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [first, invalid]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID');
    assert.equal(error.field, 'side');
    assert.equal(error.reason, 'invalid_value');
    return true;
  });
  assert.equal(first.witchMarks, 4);
  assert.equal(first.hp, 1000);
  assert.equal(invalid.witchMarks, 9);
  assert.equal(invalid.hp, 1000);
}

// The native consumer must reject noncanonical participant sides before
// owner-start Poison or Zeal can mutate the owner. The Effects helper's
// lower-level check is too late to protect this caller by itself.
for (const invalidSide of ['spectator', 'neutral', 'unknown-side']) {
  const owner = makeZealOwner('witch-native-invalid-owner-side');
  const target = makeTarget('witch-native-valid-target-side', { witchMarks: 3 });
  owner.side = invalidSide;
  assert.throws(() => prepareNativeWitchHunt(owner, target), error =>
    error.code === 'NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED'
      && error.field === 'side' && error.reason === 'invalid_value');
  assert.equal(owner.hp, 1000);
  assert.equal(owner.poisonTurns, 1);
  assert.equal(owner.resource, 25);
  assert.equal(target.witchMarks, 3);
  assert.equal(target.hp, 1000);
}

for (const invalidSide of [null, '', 42, 'spectator', 'neutral', 'unknown-side']) {
  const owner = makeZealOwner('witch-native-valid-owner-side');
  const target = makeTarget('witch-native-invalid-target-side', { witchMarks: 3 });
  target.side = invalidSide;
  assert.throws(() => prepareNativeWitchHunt(owner, target), error =>
    error.code === 'NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED'
      && error.field === 'side' && error.reason === 'invalid_value');
  assert.equal(owner.hp, 1000);
  assert.equal(owner.poisonTurns, 1);
  assert.equal(owner.resource, 25);
  assert.equal(target.witchMarks, 3);
  assert.equal(target.hp, 1000);
}

// Dead rows are excluded before side identity is inspected. An accessor
// on a dead row must not prevent a valid living enemy from receiving its mark.
{
  const owner = makeOwner('witch-dead-side-accessor-owner');
  const living = makeTarget('witch-live-target-next-to-dead-row', { witchMarks: 4 });
  const dead = makeTarget('witch-dead-side-accessor', { hp: 0, witchMarks: 7 });
  assert.equal(dead.alive, false,
    'makeCombatant derives liveness from HP, so this fixture must have zero HP');
  let sideGetterCalls = 0;
  Object.defineProperty(dead, 'side', {
    configurable: true,
    enumerable: true,
    get() {
      sideGetterCalls += 1;
      throw new Error('dead target side must not be inspected');
    }
  });
  const result = effects.witchHuntOwnerTurn(owner, [dead, living]);
  assert.deepEqual(result.marks, [{
    targetId: living.id, marksBefore: 4, marks: 5, triggered: false
  }]);
  assert.deepEqual(result.events, []);
  assert.equal(sideGetterCalls, 0);
  assert.equal(dead.witchMarks, 7);
  assert.equal(dead.hp, 0);
  assert.equal(living.witchMarks, 5);
  assert.equal(living.hp, 1000);
}

// Own accessors are rejected by descriptor without executing the getter.
{
  const owner = makeOwner();
  const target = makeTarget('witch-mark-own-accessor');
  let getterCalls = 0;
  Object.defineProperty(target, 'witchMarks', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 8; }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [target]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED');
    assert.equal(error.field, 'witchMarks');
    assert.equal(error.reason, 'accessor');
    return true;
  });
  assert.equal(getterCalls, 0);
  assert.equal(target.hp, 1000);
}

// Inherited mark values are not a fallback and inherited getters remain inert.
{
  const owner = makeOwner();
  const target = makeTarget('witch-mark-inherited-accessor');
  delete target.witchMarks;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'witchMarks', {
    configurable: true,
    get() { getterCalls += 1; return 8; }
  });
  Object.setPrototypeOf(target, prototype);
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [target]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED');
    assert.equal(error.field, 'witchMarks');
    assert.equal(error.reason, 'missing_own_data');
    return true;
  });
  assert.equal(getterCalls, 0);
  assert.equal(target.hp, 1000);
}

// A present but read-only counter is rejected before any mark or HP mutation.
{
  const owner = makeOwner();
  const target = makeTarget('witch-mark-readonly', { witchMarks: 8 });
  Object.defineProperty(target, 'witchMarks', {
    configurable: true, enumerable: true, writable: false, value: 8
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [target]), error => {
    assert.equal(error.code, 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED');
    assert.equal(error.field, 'witchMarks');
    assert.equal(error.reason, 'not_writable');
    return true;
  });
  assert.equal(target.witchMarks, 8);
  assert.equal(target.hp, 1000);
}

// Every target counter is preflighted before the batch mutates its first row.
{
  const owner = makeOwner();
  const first = makeTarget('witch-mark-batch-first', { witchMarks: 3 });
  const second = makeTarget('witch-mark-batch-second');
  let getterCalls = 0;
  Object.defineProperty(second, 'witchMarks', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 4; }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [first, second]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
      && error.field === 'witchMarks' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(first.witchMarks, 3,
    'a malformed later target must not leave an earlier mark advanced');
  assert.equal(second.hp, 1000);
}

// A threshold damage path must preflight all mutation destinations before the
// mark reset. A read-only HP field cannot leave the target at mark zero.
{
  const owner = makeOwner();
  const target = makeTarget('witch-mark-readonly-hp', { witchMarks: 9 });
  Object.defineProperty(target, 'hp', {
    configurable: true, enumerable: true, writable: false, value: 1000
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [target]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'hp' && error.reason === 'not_writable');
  assert.equal(target.witchMarks, 9);
  assert.equal(target.hp, 1000);
}

// Class resolution is also part of the later applyDamage call. An
// inherited class getter is rejected during preflight and never invoked.
{
  const owner = makeOwner();
  const target = makeTarget('witch-mark-inherited-class', { witchMarks: 9 });
  delete target.class;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'class', {
    configurable: true,
    get() { getterCalls += 1; return 'Saint'; }
  });
  Object.setPrototypeOf(target, prototype);
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [target]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'class' && error.reason === 'inherited_value');
  assert.equal(getterCalls, 0);
  assert.equal(target.witchMarks, 9);
  assert.equal(target.hp, 1000);
}

// applyDamage's vacant-slot guard must not execute an inherited getter after
// a prior target has been advanced.
{
  const owner = makeOwner();
  const first = makeTarget('witch-mark-slot-valid-first', { witchMarks: 2 });
  const second = makeTarget('witch-mark-slot-inherited-getter', { witchMarks: 9 });
  delete second.slotVacant;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(second));
  Object.defineProperty(prototype, 'slotVacant', {
    configurable: true,
    get() { getterCalls += 1; return false; }
  });
  Object.setPrototypeOf(second, prototype);
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [first, second]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'slotVacant' && error.reason === 'inherited_value');
  assert.equal(getterCalls, 0);
  assert.equal(first.witchMarks, 2);
  assert.equal(second.witchMarks, 9);
  assert.equal(second.hp, 1000);
}

// An invalid shield ledger on a later threshold target is detected before an
// earlier target's counter is advanced.
{
  const owner = makeOwner();
  const first = makeTarget('witch-mark-valid-first', { witchMarks: 2 });
  const second = makeTarget('witch-mark-invalid-shield-second', {
    witchMarks: 9, shield: 50
  });
  // An aggregate-only generic remainder is valid; a positive Revive layer
  // without its required owner-turn clock is the malformed ledger case.
  second.reviveShieldAmount = 50;
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [first, second]));
  assert.equal(first.witchMarks, 2);
  assert.equal(second.witchMarks, 9);
  assert.equal(second.hp, 1000);
}

// Native prepareActorTurn must use the same descriptor boundary before owner-start
// effects. An own HP accessor on the target is rejected without invoking it or
// ticking the actor's Poison/Zeal state.
{
  const owner = makeZealOwner('witch-native-hp-accessor-owner');
  const target = makeTarget('witch-native-hp-accessor-target', { witchMarks: 3 });
  let getterCalls = 0;
  Object.defineProperty(target, 'hp', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 1000; }
  });
  assert.throws(() => prepareNativeWitchHunt(owner, target), error =>
    error.code === 'NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED'
      && error.field === 'hp' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(owner.hp, 1000);
  assert.equal(owner.poisonTurns, 1,
    'an invalid target accessor rejects before owner-start Poison is applied');
  assert.equal(owner.resource, 25,
    'an invalid target accessor rejects before the captured Zeal gain is applied');
  assert.equal(target.witchMarks, 3);
}

// A dead native target is rejected using only its own alive descriptor;
// its irrelevant side accessor is never invoked before the target disposition.
{
  const owner = makeZealOwner('witch-native-dead-target-side-accessor-owner');
  const target = makeTarget('witch-native-dead-target-side-accessor', {
    hp: 0, witchMarks: 3
  });
  let sideGetterCalls = 0;
  Object.defineProperty(target, 'side', {
    configurable: true,
    enumerable: true,
    get() {
      sideGetterCalls += 1;
      throw new Error('dead target side must not be inspected');
    }
  });
  assert.throws(() => prepareNativeWitchHunt(owner, target), error =>
    error.code === 'NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED'
      && error.field === 'alive' && error.reason === 'invalid_value');
  assert.equal(sideGetterCalls, 0);
  assert.equal(owner.hp, 1000);
  assert.equal(owner.poisonTurns, 1);
  assert.equal(owner.resource, 25);
  assert.equal(target.alive, false);
  assert.equal(target.hp, 0);
  assert.equal(target.witchMarks, 3);
}

// An inherited slotVacant getter is rejected in the native roster filter,
// before class, HP, Zeal or any owner-start effect is touched.
{
  const owner = makeZealOwner('witch-native-slot-getter-owner');
  const target = makeTarget('witch-native-slot-getter-target', { class: 'Paladin', witchMarks: 3 });
  delete target.slotVacant;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'slotVacant', {
    configurable: true,
    get() { getterCalls += 1; return false; }
  });
  Object.setPrototypeOf(target, prototype);
  assert.throws(() => prepareNativeWitchHunt(owner, target), error =>
    error.code === 'NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED'
      && error.field === 'slotVacant' && error.reason === 'inherited_value');
  assert.equal(getterCalls, 0);
  assert.equal(owner.hp, 1000);
  assert.equal(owner.poisonTurns, 1);
  assert.equal(owner.resource, 25);
  assert.equal(target.witchMarks, 3);
}

// Class fallback must not invoke an inherited getter during native owner or
// target identity resolution.
for (const role of ['owner', 'target']) {
  const owner = makeZealOwner('witch-native-class-getter-owner-' + role);
  const target = makeTarget('witch-native-class-getter-target-' + role, { witchMarks: 3 });
  const subject = role === 'owner' ? owner : target;
  delete subject.class;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(subject));
  Object.defineProperty(prototype, 'class', {
    configurable: true,
    get() { getterCalls += 1; return 'Inquisitor'; }
  });
  Object.setPrototypeOf(subject, prototype);
  assert.throws(() => prepareNativeWitchHunt(owner, target), error =>
    error.code === (role === 'owner' ? 'NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED' : 'NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED')
      && error.field === 'class' && error.reason === 'inherited_value');
  assert.equal(getterCalls, 0);
  assert.equal(owner.hp, 1000);
  assert.equal(owner.poisonTurns, 1);
  assert.equal(owner.resource, 25);
  assert.equal(target.witchMarks, 3);
}

// A true-returning no-op HP setter must not let a tenth-mark trigger claim
// damage was committed while the recipient retains its original HP.
{
  const owner = makeOwner('witch-mark-noop-hp-owner');
  const target = makeTarget('witch-mark-noop-hp', { witchMarks: 9 });
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      if (field === 'hp') return true;
      return Reflect.set(inner, field, value, inner);
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [proxy]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'hp' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
}

// On a lethal threshold, a true-returning no-op alive=false setter must not
// leave zero HP coexisting with alive=true or consume the Witch Hunt mark.
{
  const owner = makeOwner('witch-mark-noop-alive-owner');
  const target = makeTarget('witch-mark-noop-alive', {
    hp: 100, maxHP: 1000, witchMarks: 9
  });
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      if (field === 'alive' && value === false) return true;
      return Reflect.set(inner, field, value, inner);
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [proxy]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'alive' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
}

// The current target's own HP setter is also part of the damage-precondition
// boundary. It must not be able to add a shield during applyDamage() and leave
// a damaged-but-now-shielded combatant after the planned unshielded hit.
{
  const owner = makeOwner('witch-current-plan-shield-mutation-owner');
  const target = makeTarget('witch-current-plan-shield-mutation-target', {
    hp: 500, maxHP: 1000, witchMarks: 9
  });
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  const beforeShield = Object.getOwnPropertyDescriptor(target, 'shield');
  let hpSetCalls = 0;
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      if (field === 'hp') {
        hpSetCalls += 1;
        Object.defineProperty(inner, 'shield', {
          ...beforeShield, value: 400
        });
      }
      return Reflect.set(inner, field, value, inner);
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [proxy]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'shield' && error.reason === 'write_failure');
  assert.equal(hpSetCalls, 1,
    'the target HP setter must be reached once before its shield mutation is detected');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'shield'), beforeShield,
    'the same-target preflight-only shield must roll back with its mark/HP/alive transaction');
}

// The current target's own HP setter runs inside applyDamage(). It must not
// be able to change the ninth-mark precondition after planning and have that
// mutation silently overwritten by the stale tenth-mark reset.
{
  const owner = makeOwner('witch-mark-current-plan-mark-mutation-owner');
  const target = makeTarget('witch-mark-current-plan-mark-mutation-target', {
    hp: 500, maxHP: 1000, witchMarks: 9
  });
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  let hpSetCalls = 0;
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      if (field === 'hp') {
        hpSetCalls += 1;
        Reflect.set(inner, 'witchMarks', 8, inner);
      }
      return Reflect.set(inner, field, value, inner);
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [proxy]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
      && error.field === 'witchMarks' && error.reason === 'write_failure');
  assert.equal(hpSetCalls, 1,
    'the HP setter trap must be reached exactly once before the stale mark is detected');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
  assert.equal(target.hp, 500,
    'a same-target mark mutation during damage must roll the threshold HP write back');
}

// A later recipient's mark Proxy may mutate an earlier recipient after that
// earlier local postcondition passed. The final batch postcondition must detect
// it and roll both recipients back to their exact original descriptors.
{
  const owner = makeOwner('witch-mark-cross-recipient-owner');
  const first = makeTarget('witch-mark-cross-recipient-first', { witchMarks: 2 });
  const second = makeTarget('witch-mark-cross-recipient-second', { witchMarks: 4 });
  const beforeFirst = Object.getOwnPropertyDescriptor(first, 'witchMarks');
  const beforeSecond = Object.getOwnPropertyDescriptor(second, 'witchMarks');
  const secondProxy = new Proxy(second, {
    defineProperty(inner, field, descriptor) {
      const accepted = Reflect.defineProperty(inner, field, descriptor);
      if (accepted && field === 'witchMarks' && descriptor.value === 5) {
        first.witchMarks = 8;
      }
      return accepted;
    }
  });
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [first, secondProxy]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
      && error.field === 'witchMarks' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(first, 'witchMarks'), beforeFirst);
  assert.deepEqual(Object.getOwnPropertyDescriptor(second, 'witchMarks'), beforeSecond);
}

// The actual native owner-turn consumer must propagate a swallowed increment
// write rather than return a successful turn with an unchanged mark counter.
{
  const owner = makeZealOwner('witch-native-noop-increment-owner');
  const target = makeTarget('witch-native-noop-increment', {
    class: 'Paladin', witchMarks: 3
  });
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const proxy = new Proxy(target, {
    defineProperty(inner, field, descriptor) {
      if (field === 'witchMarks' && descriptor.value === 4) return true;
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });
  assert.throws(() => prepareNativeWitchHunt(owner, proxy), error =>
    error.code === 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
      && error.field === 'witchMarks' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
}

// The native threshold consumer must also roll back its HP transition when a
// Proxy acknowledges but drops the required tenth-mark reset.
{
  const owner = makeZealOwner('witch-native-noop-reset-owner');
  const target = makeTarget('witch-native-noop-reset', {
    class: 'Paladin', hp: 500, maxHP: 1000, witchMarks: 9
  });
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  const proxy = new Proxy(target, {
    defineProperty(inner, field, descriptor) {
      if (field === 'witchMarks' && descriptor.value === 0) return true;
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });
  assert.throws(() => prepareNativeWitchHunt(owner, proxy), error =>
    error.code === 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
      && error.field === 'witchMarks' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
}

// Owner identity is validated before the tenth-mark damage path. A
// caller-controlled conversion method must never run after HP has changed or
// escape the atomic transition while leaving the mark unconsumed.
{
  const owner = makeOwner('witch-mark-invalid-owner-id-owner');
  const target = makeTarget('witch-mark-invalid-owner-id-target', {
    hp: 500, maxHP: 1000, witchMarks: 9
  });
  let coercionCalls = 0;
  owner.id = {
    toString() {
      coercionCalls += 1;
      target.hp = 1;
      throw new Error('owner id coercion must never run');
    }
  };
  const beforeMarks = Object.getOwnPropertyDescriptor(target, 'witchMarks');
  const beforeHp = Object.getOwnPropertyDescriptor(target, 'hp');
  const beforeAlive = Object.getOwnPropertyDescriptor(target, 'alive');
  assert.throws(() => effects.witchHuntOwnerTurn(owner, [target]), error =>
    error.code === 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID'
      && error.field === 'id' && error.reason === 'invalid_value');
  assert.equal(coercionCalls, 0,
    'an object-valued owner ID must be rejected without invoking conversion hooks');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'witchMarks'), beforeMarks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'hp'), beforeHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'alive'), beforeAlive);
  assert.equal(target.hp, 500,
    'invalid owner identity must be rejected before threshold damage begins');
}

// Finite numeric owner IDs remain supported and are converted before the
// first target mutation, matching the existing target-ID compatibility rule.
{
  const owner = makeOwner('witch-numeric-owner-id-placeholder');
  Object.defineProperty(owner, 'id', {
    value: 42, writable: true, enumerable: true, configurable: true
  });
  const target = makeTarget('witch-numeric-owner-id-target', { witchMarks: 9 });
  const result = effects.witchHuntOwnerTurn(owner, [target]);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].actorId, '42');
  assert.equal(result.events[0].targetId, target.id);
  assert.equal(target.witchMarks, 0);
  assert.equal(target.hp, 700);
}

console.log('Witch Hunt own-data contract passed: direct helper batches and native owner-turn preflight reject accessor/inherited state before mutation.');
