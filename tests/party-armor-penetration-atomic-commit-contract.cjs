'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = require('../src/core/effects.js');

function makeUnit(id) {
  const unit = effects.makeCombatant({
    id,
    side: 'ally',
    class: 'Paladin',
    hp: 1000,
    maxHP: 1000,
    tokens: 20,
    tokensMax: 100
  });
  unit.armorPenBuff = 0.03;
  return unit;
}

function descriptors(unit) {
  return Object.getOwnPropertyDescriptors(unit);
}

function applyPartyGrant(units, options = {}) {
  return effects.partyArmorPenetration(units, 0.10, 1, { appliedById: 'applier', ...options });
}

// Positive control: preserve the established grant values, recipient order,
// caster skip latch, and additive contribution to an existing armor buff.
{
  const first = makeUnit('applier');
  const second = makeUnit('recipient');
  const result = applyPartyGrant([first, second]);

  assert.deepEqual(result, {
    targets: ['applier', 'recipient'],
    buffRate: 0.10,
    duration: 1,
    appliedById: 'applier',
    expiryClock: 'recipient_owner_turn'
  });
  for (const unit of [first, second]) {
    assert.equal(unit.partyArmorPenBuff, 0.10);
    assert.equal(unit.partyArmorPenTurns, 1);
    assert.equal(unit.partyArmorPenApplierId, 'applier');
    assert.equal(unit.armorPenBuff, 0.13);
  }
  assert.equal(first.partyArmorPenSkipNextOwnerEnd, true);
  assert.equal(second.partyArmorPenSkipNextOwnerEnd, false);
}

// A Proxy may report success for a no-op write on a later recipient. The
// entire recipient batch must be restored before returning a write failure.
{
  const first = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  const beforeFirst = descriptors(first);
  const beforeLater = descriptors(laterRaw);
  const later = new Proxy(laterRaw, {
    defineProperty(target, field, descriptor) {
      if (field === 'partyArmorPenTurns' && descriptor.value === 1) return true;
      return Reflect.defineProperty(target, field, descriptor);
    }
  });

  assert.throws(() => applyPartyGrant([first, later]), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && error.unitId === 'recipient'
      && error.field === 'partyArmorPenTurns'
      && error.reason === 'postcondition_mismatch');
  assert.deepEqual(descriptors(first), beforeFirst,
    'an earlier recipient must be rolled back when a later recipient acknowledges a no-op');
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'the no-op recipient and every other field must retain its exact original descriptors');
}

// A later recipient's write may mutate a field on an earlier recipient after
// that earlier field has already been committed. Verify the complete batch,
// then restore all recipients rather than only the field that triggered the
// final postcondition failure.
{
  const firstRaw = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  const beforeFirst = descriptors(firstRaw);
  const beforeLater = descriptors(laterRaw);
  let sideEffectApplied = false;
  const later = new Proxy(laterRaw, {
    defineProperty(target, field, descriptor) {
      if (field === 'partyArmorPenApplierId'
          && descriptor.value === 'applier'
          && !sideEffectApplied) {
        sideEffectApplied = true;
        Object.defineProperty(firstRaw, 'partyArmorPenTurns', {
          value: 77, writable: true, enumerable: true, configurable: true
        });
      }
      return Reflect.defineProperty(target, field, descriptor);
    }
  });

  assert.throws(() => applyPartyGrant([firstRaw, later]), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && error.unitId === 'applier'
      && error.field === 'partyArmorPenTurns'
      && error.reason === 'postcondition_mismatch');
  assert.equal(sideEffectApplied, true);
  assert.deepEqual(descriptors(firstRaw), beforeFirst,
    'cross-recipient mutations must be rolled back to the first recipient snapshot');
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'the later recipient must also return to its complete original descriptor set');
}

// A restore trap can report false after applying the exact descriptor.
// The final whole-batch verification, not the trap return value, decides
// whether rollback actually failed.
{
  const first = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  const beforeFirst = descriptors(first);
  const beforeLater = descriptors(laterRaw);
  const later = new Proxy(laterRaw, {
    defineProperty(target, field, descriptor) {
      if (field === 'partyArmorPenTurns' && descriptor.value === 1) return true;
      const accepted = Reflect.defineProperty(target, field, descriptor);
      if (field === 'partyArmorPenBuff' && descriptor.value === 0) return false;
      return accepted;
    }
  });

  assert.throws(() => applyPartyGrant([first, later]), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && error.unitId === 'recipient'
      && error.field === 'partyArmorPenTurns'
      && error.reason === 'postcondition_mismatch');
  assert.deepEqual(descriptors(first), beforeFirst);
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'a false restore result is not a rollback failure when the full original descriptor set is restored');
}

// Rollback itself is a batch: a later restore trap can corrupt a recipient
// whose field was already restored. The final whole-batch check must surface
// the residual mismatch as rollback failure rather than ordinary write failure.
{
  const firstRaw = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  const beforeFirst = descriptors(firstRaw);
  const beforeLater = descriptors(laterRaw);
  let rollbackSideEffect = false;
  const first = new Proxy(firstRaw, {
    defineProperty(target, field, descriptor) {
      const accepted = Reflect.defineProperty(target, field, descriptor);
      if (field === 'armorPenBuff'
          && Object.is(descriptor.value, beforeFirst.armorPenBuff.value)
          && !rollbackSideEffect) {
        rollbackSideEffect = true;
        Reflect.defineProperty(laterRaw, 'partyArmorPenTurns', {
          value: 77, writable: true, enumerable: true, configurable: true
        });
      }
      return accepted;
    }
  });
  const later = new Proxy(laterRaw, {
    defineProperty(target, field, descriptor) {
      if (field === 'partyArmorPenTurns' && descriptor.value === 1) return true;
      return Reflect.defineProperty(target, field, descriptor);
    }
  });

  assert.throws(() => applyPartyGrant([first, later]), error =>
    error?.code === 'STRATEGY_PARTY_AP_ROLLBACK_FAILED'
      && error.unitId === 'recipient'
      && error.field === 'partyArmorPenTurns'
      && error.reason === 'final_restore_postcondition_mismatch');
  assert.equal(rollbackSideEffect, true);
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(firstRaw, 'armorPenBuff'),
    beforeFirst.armorPenBuff,
    'the first recipient write itself is restored even when a later rollback trap corrupts another recipient'
  );
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(laterRaw, 'partyArmorPenTurns'),
    { value: 77, writable: true, enumerable: true, configurable: true },
    'the un-restorable residual is explicitly surfaced rather than silently accepted'
  );
  assert.deepEqual(descriptors(laterRaw), {
    ...beforeLater,
    partyArmorPenTurns: { value: 77, writable: true, enumerable: true, configurable: true }
  });
}


// Descriptor values are state, not coercion inputs. Reject malformed numeric
// strings, booleans and objects without invoking user-defined conversion hooks.
{
  const invalidCases = [
    ['partyArmorPenTurns', '1'],
    ['partyArmorPenBuff', true],
    ['armorPenBuff', '0.03'],
    ['partyArmorPenSkipNextOwnerEnd', 'false']
  ];
  for (const [field, value] of invalidCases) {
    const applier = makeUnit('applier');
    const recipient = makeUnit('recipient');
    Object.defineProperty(recipient, field, {
      value, writable: true, enumerable: true, configurable: true
    });
    assert.throws(() => applyPartyGrant([applier, recipient]), error =>
      error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
        && error.unitId === 'recipient'
        && error.field === field
        && error.reason === 'invalid_value');
  }
}

// Existing recipient ledger objects and the applier id must never execute
// valueOf/Symbol.toPrimitive during preflight or error construction.
{
  let coercionCalls = 0;
  const hostile = {
    valueOf() {
      coercionCalls += 1;
      throw new Error('valueOf must not run');
    },
    [Symbol.toPrimitive]() {
      coercionCalls += 1;
      throw new Error('Symbol.toPrimitive must not run');
    }
  };
  for (const field of [
    'partyArmorPenTurns',
    'partyArmorPenBuff',
    'armorPenBuff',
    'partyArmorPenApplierId',
    'partyArmorPenSkipNextOwnerEnd'
  ]) {
    const applier = makeUnit('applier');
    const recipient = makeUnit('recipient');
    Object.defineProperty(recipient, field, {
      value: hostile, writable: true, enumerable: true, configurable: true
    });
    const beforeApplier = descriptors(applier);
    const beforeRecipient = descriptors(recipient);
    assert.throws(() => applyPartyGrant([applier, recipient]), error =>
      error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
        && error.unitId === 'recipient'
        && error.field === field
        && error.reason === 'invalid_value');
    assert.equal(coercionCalls, 0);
    assert.deepEqual(descriptors(applier), beforeApplier,
      field + ': invalid later recipient must not mutate the earlier valid recipient');
    assert.deepEqual(descriptors(recipient), beforeRecipient,
      field + ': rejected hostile ledger must preserve the complete original descriptor set');
  }

  const cleanApplier = makeUnit('applier');
  const cleanRecipient = makeUnit('recipient');
  const beforeCleanApplier = descriptors(cleanApplier);
  const beforeCleanRecipient = descriptors(cleanRecipient);
  assert.throws(() => applyPartyGrant([cleanApplier, cleanRecipient], {
    appliedById: hostile
  }), error => error instanceof TypeError
    && /primitive recipient id/.test(error.message));
  assert.equal(coercionCalls, 0);
  assert.deepEqual(descriptors(cleanApplier), beforeCleanApplier,
    'invalid appliedById must not modify the applier recipient');
  assert.deepEqual(descriptors(cleanRecipient), beforeCleanRecipient,
    'invalid appliedById must not modify another recipient');
}

// Boundary and argument types are also primitive contracts. Numeric strings,
// fractional/unsafe durations and negative existing values cannot be silently
// normalized into a different grant or an inactive state.
{
  const invalidStateCases = [
    ['partyArmorPenTurns', -1],
    ['partyArmorPenTurns', 1.5],
    ['partyArmorPenTurns', Number.MAX_SAFE_INTEGER + 1],
    ['partyArmorPenBuff', -0.01],
    ['armorPenBuff', '0.03']
  ];
  for (const [field, value] of invalidStateCases) {
    const first = makeUnit('applier');
    const recipient = makeUnit('recipient');
    recipient[field] = value;
    const beforeFirst = descriptors(first);
    const beforeRecipient = descriptors(recipient);
    assert.throws(() => applyPartyGrant([first, recipient]), error =>
      error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
        && error.field === field && error.reason === 'invalid_value');
    assert.deepEqual(descriptors(first), beforeFirst);
    assert.deepEqual(descriptors(recipient), beforeRecipient);
  }
}

// The grant's own parameters do not use JavaScript coercion either. Reject
// boxed/object rates, numeric strings and non-safe durations before recipients
// are inspected or mutated.
{
  const first = makeUnit('applier');
  const second = makeUnit('recipient');
  const beforeFirst = descriptors(first);
  const beforeSecond = descriptors(second);
  let coercionCalls = 0;
  const hostileRate = {
    [Symbol.toPrimitive]() {
      coercionCalls += 1;
      throw new Error('buffRate coercion must not run');
    },
    valueOf() {
      coercionCalls += 1;
      throw new Error('buffRate valueOf must not run');
    }
  };
  for (const invalidRate of ['0.1', hostileRate]) {
    assert.throws(() => effects.partyArmorPenetration(
      [first, second], invalidRate, 1, { appliedById: 'applier' }
    ), TypeError);
    assert.equal(coercionCalls, 0);
    assert.deepEqual(descriptors(first), beforeFirst);
    assert.deepEqual(descriptors(second), beforeSecond);
  }
  for (const invalidDuration of ['1', 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => effects.partyArmorPenetration(
      [first, second], 0.10, invalidDuration, { appliedById: 'applier' }
    ), TypeError);
    assert.deepEqual(descriptors(first), beforeFirst);
    assert.deepEqual(descriptors(second), beforeSecond);
  }
}

console.log('Party armor penetration atomic commit contract passed: positive control, strict primitive preflight and argument boundaries, unchanged descriptor guarantees, no-op write rollback, cross-recipient rollback, and rollback-trap integrity verified.');
