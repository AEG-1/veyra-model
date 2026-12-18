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

// Recipient identity duplicate detection must not depend on Set methods after
// the first caller-controlled descriptor trap. The list is bounded by the
// party roster, so an indexed scan preserves normalized identity semantics.
{
  const firstRaw = makeUnit('first-recipient');
  const secondRaw = makeUnit('second-recipient');
  // Distinct primitive types intentionally normalize to the same ID string.
  firstRaw.id = 17;
  secondRaw.id = '17';
  const beforeFirst = descriptors(firstRaw);
  const beforeSecond = descriptors(secondRaw);
  const originalHas = Set.prototype.has;
  const originalAdd = Set.prototype.add;
  let poisoned = false;
  let failure = null;
  const first = new Proxy(firstRaw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'id' && !poisoned) {
        poisoned = true;
        Set.prototype.has = function () { return false; };
        Set.prototype.add = function () {};
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    applyPartyGrant([first, secondRaw]);
  } catch (error) {
    failure = error;
  } finally {
    Set.prototype.has = originalHas;
    Set.prototype.add = originalAdd;
  }

  assert.equal(poisoned, true,
    'the first recipient id descriptor trap must poison both Set identity methods');
  assert.ok(failure instanceof TypeError,
    'normalized duplicate recipient identity must be rejected before grant application');
  assert.equal(failure.message, 'Duplicate party armor penetration recipient 17');
  assert.deepEqual(descriptors(firstRaw), beforeFirst,
    'duplicate identity rejection must leave the first recipient descriptor set unchanged');
  assert.deepEqual(descriptors(secondRaw), beforeSecond,
    'duplicate identity rejection must leave the second recipient descriptor set unchanged');
}

// Primitive string identity checks also use the trim intrinsic captured before
// the first recipient descriptor trap. A hostile first id trap must not make
// a later valid recipient ID unreadable or change the normalized ID domain.
{
  const firstRaw = makeUnit('applier');
  const secondRaw = makeUnit('recipient');
  const originalTrim = String.prototype.trim;
  let poisoned = false;
  let result = null;
  let failure = null;
  const first = new Proxy(firstRaw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'id' && !poisoned) {
        poisoned = true;
        String.prototype.trim = function () {
          throw new Error('poisoned String.trim');
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    result = applyPartyGrant([first, secondRaw]);
  } catch (error) {
    failure = error;
  } finally {
    String.prototype.trim = originalTrim;
  }

  assert.equal(poisoned, true,
    'the first recipient id descriptor trap must poison String.prototype.trim');
  assert.equal(failure, null,
    'captured primitive-string validation must tolerate a poisoned trim prototype');
  assert.deepEqual(result.targets, ['applier', 'recipient']);
  assert.equal(firstRaw.partyArmorPenTurns, 1);
  assert.equal(secondRaw.partyArmorPenTurns, 1);
}

// A recipient Proxy can poison ambient Object/Reflect descriptor operations
// after the first own-id inspection. The Party AP transaction must continue
// using the trusted captured methods, perform real destination writes, and
// verify the real descriptors rather than a caller-forged descriptor view.
{
  const firstRaw = makeUnit('applier');
  const secondRaw = makeUnit('recipient');
  const originals = {
    getOwnPropertyDescriptor: Object.getOwnPropertyDescriptor,
    defineProperty: Object.defineProperty,
    hasOwnProperty: Object.prototype.hasOwnProperty,
    isExtensible: Object.isExtensible,
    is: Object.is,
    entries: Object.entries,
    keys: Object.keys,
    arrayIsArray: Array.isArray,
    numberIsFinite: Number.isFinite,
    numberIsSafeInteger: Number.isSafeInteger,
    reflectDefineProperty: Reflect.defineProperty,
    reflectDeleteProperty: Reflect.deleteProperty
  };
  let poisoned = false;
  let result = null;
  let failure = null;
  const first = new Proxy(firstRaw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'id' && !poisoned) {
        poisoned = true;
        Object.getOwnPropertyDescriptor = function () {
          throw new Error('poisoned Object.getOwnPropertyDescriptor');
        };
        Object.defineProperty = function () {
          throw new Error('poisoned Object.defineProperty');
        };
        Object.prototype.hasOwnProperty = function () { return false; };
        Object.isExtensible = function () { return false; };
        Object.is = function () { return false; };
        Object.entries = function () { throw new Error('poisoned Object.entries'); };
        Object.keys = function () { throw new Error('poisoned Object.keys'); };
        Array.isArray = function () { throw new Error('poisoned Array.isArray'); };
        Number.isFinite = function () { throw new Error('poisoned Number.isFinite'); };
        Number.isSafeInteger = function () { throw new Error('poisoned Number.isSafeInteger'); };
        Reflect.defineProperty = function () { return false; };
        Reflect.deleteProperty = function () { return false; };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    result = applyPartyGrant([first, secondRaw]);
  } catch (error) {
    failure = error;
  } finally {
    Object.getOwnPropertyDescriptor = originals.getOwnPropertyDescriptor;
    Object.defineProperty = originals.defineProperty;
    Object.prototype.hasOwnProperty = originals.hasOwnProperty;
    Object.isExtensible = originals.isExtensible;
    Object.is = originals.is;
    Object.entries = originals.entries;
    Object.keys = originals.keys;
    Array.isArray = originals.arrayIsArray;
    Number.isFinite = originals.numberIsFinite;
    Number.isSafeInteger = originals.numberIsSafeInteger;
    Reflect.defineProperty = originals.reflectDefineProperty;
    Reflect.deleteProperty = originals.reflectDeleteProperty;
  }

  assert.equal(poisoned, true,
    'the first recipient ID Proxy trap must poison ambient descriptor and comparison methods');
  assert.equal(failure, null,
    'captured descriptor methods must complete a valid Party AP grant despite shared prototype poisoning');
  assert.deepEqual(result.targets, ['applier', 'recipient']);
  for (const unit of [firstRaw, secondRaw]) {
    assert.equal(unit.partyArmorPenBuff, 0.10);
    assert.equal(unit.partyArmorPenTurns, 1);
    assert.equal(unit.partyArmorPenApplierId, 'applier');
    assert.equal(unit.armorPenBuff, 0.13);
  }
  assert.equal(firstRaw.partyArmorPenSkipNextOwnerEnd, true);
  assert.equal(secondRaw.partyArmorPenSkipNextOwnerEnd, false);
}

// A recipient descriptor trap must not be able to replace Object/Reflect
// transaction primitives and forge a successful commit. The later recipient
// acknowledges a no-op turns write; the first recipient poisons descriptor
// reads/writes and rollback operations. Captured operations must detect the
// real postcondition mismatch and restore every original descriptor.
{
  const firstRaw = makeUnit('applier');
  const secondRaw = makeUnit('recipient');
  const beforeFirst = descriptors(firstRaw);
  const beforeSecond = descriptors(secondRaw);
  const originalGetOwn = Object.getOwnPropertyDescriptor;
  const originalDefine = Object.defineProperty;
  const originalReflectDefine = Reflect.defineProperty;
  const originalReflectDelete = Reflect.deleteProperty;
  const firstExpected = {
    id: 'applier',
    armorPenBuff: 0.13,
    partyArmorPenBuff: 0.10,
    partyArmorPenTurns: 1,
    partyArmorPenApplierId: 'applier',
    partyArmorPenSkipNextOwnerEnd: true
  };
  const secondExpected = {
    id: 'recipient',
    armorPenBuff: 0.13,
    partyArmorPenBuff: 0.10,
    partyArmorPenTurns: 1,
    partyArmorPenApplierId: 'applier',
    partyArmorPenSkipNextOwnerEnd: false
  };
  let poisoned = false;
  let writeStarted = false;
  let definePoisonCalls = 0;
  let forgedReadCalls = 0;
  let reflectDefinePoisonCalls = 0;
  let reflectDeletePoisonCalls = 0;
  let failure = null;
  let result = null;
  let first;
  let second;
  const rawFor = target => target === first ? firstRaw
    : target === second ? secondRaw : target;
  const expectedFor = target => rawFor(target) === firstRaw ? firstExpected
    : rawFor(target) === secondRaw ? secondExpected : null;

  first = new Proxy(firstRaw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'id' && !poisoned) {
        poisoned = true;
        Object.getOwnPropertyDescriptor = (candidate, key) => {
          const raw = rawFor(candidate);
          const expected = expectedFor(candidate);
          if (writeStarted && expected
              && Object.prototype.hasOwnProperty.call(expected, key)) {
            const actual = originalGetOwn(raw, key);
            if (actual) {
              forgedReadCalls += 1;
              return { ...actual, value: expected[key] };
            }
          }
          return originalGetOwn(candidate, key);
        };
        Object.defineProperty = candidate => {
          definePoisonCalls += 1;
          writeStarted = true;
          return candidate;
        };
        Reflect.defineProperty = () => {
          reflectDefinePoisonCalls += 1;
          return true;
        };
        Reflect.deleteProperty = () => {
          reflectDeletePoisonCalls += 1;
          return true;
        };
      }
      return originalGetOwn(target, field);
    },
    defineProperty(target, field, descriptor) {
      writeStarted = true;
      return originalReflectDefine(target, field, descriptor);
    }
  });
  second = new Proxy(secondRaw, {
    defineProperty(target, field, descriptor) {
      if (field === 'partyArmorPenTurns' && descriptor.value === 1) {
        writeStarted = true;
        return true;
      }
      return originalReflectDefine(target, field, descriptor);
    }
  });

  try {
    result = applyPartyGrant([first, second]);
  } catch (error) {
    failure = error;
  } finally {
    Object.getOwnPropertyDescriptor = originalGetOwn;
    Object.defineProperty = originalDefine;
    Reflect.defineProperty = originalReflectDefine;
    Reflect.deleteProperty = originalReflectDelete;
  }

  assert.equal(poisoned, true,
    'the first recipient id descriptor trap must poison the descriptor primitives');
  assert.equal(writeStarted, true,
    'the transaction must reach the attempted later-recipient write');
  assert.equal(failure?.code, 'STRATEGY_PARTY_AP_WRITE_FAILED',
    'captured reads must detect the real no-op write instead of accepting forged descriptors');
  assert.equal(failure?.unitId, 'recipient');
  assert.equal(failure?.field, 'partyArmorPenTurns');
  assert.equal(failure?.reason, 'postcondition_mismatch');
  assert.equal(result, null);
  assert.equal(definePoisonCalls, 0,
    'the grant must bypass the poisoned ambient Object.defineProperty');
  assert.equal(forgedReadCalls, 0,
    'the grant must bypass the poisoned ambient Object.getOwnPropertyDescriptor');
  assert.equal(reflectDefinePoisonCalls, 0,
    'rollback must use its captured Reflect.defineProperty');
  assert.equal(reflectDeletePoisonCalls, 0,
    'rollback must use its captured Reflect.deleteProperty');
  assert.deepEqual(descriptors(firstRaw), beforeFirst,
    'the applier must be restored exactly after the later no-op write');
  assert.deepEqual(descriptors(secondRaw), beforeSecond,
    'the recipient must be restored exactly after its no-op write');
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
      && (error.recipientId ?? error.unitId) === 'recipient'
      && error.field === 'partyArmorPenTurns'
      && error.reason === 'postcondition_mismatch');
  assert.deepEqual(descriptors(first), beforeFirst,
    'an earlier recipient must be rolled back when a later recipient acknowledges a no-op');
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'the no-op recipient and every other field must retain its exact original descriptors');
}

// Proxy callbacks execute in the Engine realm and can poison shared Array
// intrinsics after the first recipient has already been written. The failure
// path must still restore the complete batch using indexed traversal.
{
  const firstRaw = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  const beforeFirst = descriptors(firstRaw);
  const beforeLater = descriptors(laterRaw);
  const originalSlice = Array.prototype.slice;
  const originalReverse = Array.prototype.reverse;
  const originalIterator = Array.prototype[Symbol.iterator];
  let poisoned = false;
  let failure = null;
  const later = new Proxy(laterRaw, {
    defineProperty(target, field, descriptor) {
      if (field === 'partyArmorPenTurns' && descriptor.value === 1) {
        poisoned = true;
        Array.prototype.slice = function () { throw new Error('poisoned slice'); };
        Array.prototype.reverse = function () { throw new Error('poisoned reverse'); };
        Array.prototype[Symbol.iterator] = function () { throw new Error('poisoned iterator'); };
        return true;
      }
      return Reflect.defineProperty(target, field, descriptor);
    }
  });

  try {
    applyPartyGrant([firstRaw, later]);
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype.slice = originalSlice;
    Array.prototype.reverse = originalReverse;
    Array.prototype[Symbol.iterator] = originalIterator;
  }

  assert.equal(poisoned, true,
    'the later recipient must poison shared array intrinsics after the earlier grant writes');
  assert.equal(failure?.code, 'STRATEGY_PARTY_AP_WRITE_FAILED',
    'the no-op write is reported after rollback succeeds');
  assert.equal(failure?.unitId, 'recipient');
  assert.equal(failure?.field, 'partyArmorPenTurns');
  assert.equal(failure?.reason, 'postcondition_mismatch');
  assert.deepEqual(descriptors(firstRaw), beforeFirst,
    'the earlier recipient must be fully restored despite poisoned Array helpers');
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'the no-op recipient must retain its original descriptors');
}

// A supported legacy recipient may omit optional Party AP ledger fields.
// If a later Proxy acknowledges a no-op write to one such field, rollback's
// delete must compare reflected undefined with the captured null absence marker
// as the same original state, not misreport rollback failure.
{
  const first = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  assert.equal(Reflect.deleteProperty(laterRaw, 'partyArmorPenTurns'), true);
  const beforeFirst = descriptors(first);
  const beforeLater = descriptors(laterRaw);
  assert.equal(Object.prototype.hasOwnProperty.call(beforeLater, 'partyArmorPenTurns'), false);
  const later = new Proxy(laterRaw, {
    defineProperty(target, field, descriptor) {
      if (field === 'partyArmorPenTurns' && descriptor.value === 1) return true;
      return Reflect.defineProperty(target, field, descriptor);
    }
  });

  assert.throws(() => applyPartyGrant([first, later]), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && (error.recipientId ?? error.unitId) === 'recipient'
      && error.field === 'partyArmorPenTurns'
      && error.reason === 'postcondition_mismatch');
  assert.deepEqual(descriptors(first), beforeFirst,
    'the earlier recipient must be fully restored after a later missing-field no-op');
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'the originally absent optional counter must remain absent after successful rollback');
  assert.equal(Object.prototype.hasOwnProperty.call(laterRaw, 'partyArmorPenTurns'), false);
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

// Descriptor inspection is another Proxy trap boundary. A later
// recipient can mutate an earlier recipient after that earlier row passed
// the first verification sweep; the final whole-batch sweep must detect it.
{
  const firstRaw = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  const beforeFirst = descriptors(firstRaw);
  const beforeLater = descriptors(laterRaw);
  let skipDescriptorReads = 0;
  let sideEffectApplied = false;
  const later = new Proxy(laterRaw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'partyArmorPenSkipNextOwnerEnd') {
        skipDescriptorReads += 1;
        // Calls 1 and 2 are the initial snapshot and pre-write validation;
        // call 3 is the last field in the first post-write verification sweep.
        if (skipDescriptorReads === 3 && !sideEffectApplied) {
          sideEffectApplied = true;
          Reflect.defineProperty(firstRaw, 'armorPenBuff', {
            ...beforeFirst.armorPenBuff,
            value: 0.77
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  assert.throws(() => effects.partyArmorPenetration(
    [firstRaw, later], 0.10, 1, { appliedById: 'applier' }
  ), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && error.unitId === 'applier'
      && error.field === 'armorPenBuff'
      && error.reason === 'final_batch_postcondition_mismatch');
  assert.equal(sideEffectApplied, true,
    'the later recipient descriptor trap must run after the first recipient was verified');
  assert.deepEqual(descriptors(firstRaw), beforeFirst,
    'the final sweep must force rollback of the already-verified earlier recipient');
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'the complete later recipient descriptor set must also be restored');
}

// Options are input state too: an own getter must never execute while reading
// appliedById, and rejection must precede all recipient writes.
{
  const first = makeUnit('applier');
  const second = makeUnit('recipient');
  const beforeFirst = descriptors(first);
  const beforeSecond = descriptors(second);
  let getterCalls = 0;
  const options = {};
  Object.defineProperty(options, 'appliedById', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('appliedById getter must not execute');
    }
  });
  assert.throws(() => effects.partyArmorPenetration(
    [first, second], 0.10, 1, options
  ), error =>
    error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
      && error.field === 'appliedById'
      && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.deepEqual(descriptors(first), beforeFirst);
  assert.deepEqual(descriptors(second), beforeSecond);
}

// A Proxy get trap is not an input reader. The own data descriptor is used,
// and an invalid captured value is rejected without invoking [[Get]].
{
  const first = makeUnit('applier');
  const second = makeUnit('recipient');
  const beforeFirst = descriptors(first);
  const beforeSecond = descriptors(second);
  let getCalls = 0;
  const options = new Proxy({ appliedById: { toString() {
    throw new Error('object identity must not be coerced');
  } } }, {
    get(target, field, receiver) {
      if (field === 'appliedById') {
        getCalls += 1;
        throw new Error('appliedById Proxy get trap must not execute');
      }
      return Reflect.get(target, field, receiver);
    }
  });
  assert.throws(() => effects.partyArmorPenetration(
    [first, second], 0.10, 1, options
  ), error => error instanceof TypeError
    && /primitive recipient id/.test(error.message));
  assert.equal(getCalls, 0);
  assert.deepEqual(descriptors(first), beforeFirst);
  assert.deepEqual(descriptors(second), beforeSecond);
}

// Options descriptor/prototype reflection failures must also be normalized
// before the recipient batch is touched.
{
  const first = makeUnit('applier');
  const second = makeUnit('recipient');
  const beforeFirst = descriptors(first);
  const beforeSecond = descriptors(second);
  const options = new Proxy({}, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'appliedById') throw new Error('opaque options descriptor trap');
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  assert.throws(() => effects.partyArmorPenetration(
    [first, second], 0.10, 1, options
  ), error =>
    error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
      && error.unitId === 'options'
      && error.field === 'appliedById'
      && error.reason === 'reflection_failure'
      && !error.message.includes('opaque options descriptor trap'));
  assert.deepEqual(descriptors(first), beforeFirst);
  assert.deepEqual(descriptors(second), beforeSecond);
}
{
  const first = makeUnit('applier');
  const second = makeUnit('recipient');
  const beforeFirst = descriptors(first);
  const beforeSecond = descriptors(second);
  const options = new Proxy({}, {
    has(target, field) {
      if (field === 'appliedById') throw new Error('opaque options has trap');
      return Reflect.has(target, field);
    }
  });
  assert.throws(() => effects.partyArmorPenetration(
    [first, second], 0.10, 1, options
  ), error =>
    error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
      && error.unitId === 'options'
      && error.field === 'appliedById'
      && error.reason === 'reflection_failure'
      && !error.message.includes('opaque options has trap'));
  assert.deepEqual(descriptors(first), beforeFirst);
  assert.deepEqual(descriptors(second), beforeSecond);
}

// An inherited option is not equivalent to a captured caller-supplied own
// value; it is rejected without running the inherited getter.
{
  const first = makeUnit('applier');
  const second = makeUnit('recipient');
  const beforeFirst = descriptors(first);
  const beforeSecond = descriptors(second);
  let getterCalls = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'appliedById', {
    get() {
      getterCalls += 1;
      return 'applier';
    }
  });
  const options = Object.create(prototype);
  assert.throws(() => effects.partyArmorPenetration(
    [first, second], 0.10, 1, options
  ), error =>
    error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
      && error.field === 'appliedById'
      && error.reason === 'inherited_property');
  assert.equal(getterCalls, 0);
  assert.deepEqual(descriptors(first), beforeFirst);
  assert.deepEqual(descriptors(second), beforeSecond);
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
      && (error.recipientId ?? error.unitId) === 'recipient'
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
      && (error.recipientId ?? error.unitId) === 'recipient'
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


// The first rollback verification sweep is itself a Proxy trap boundary.
// A later recipient can mutate a descriptor on the earlier recipient after
// that earlier row passed; the second full sweep must diagnose the residual.
{
  const firstRaw = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  const beforeFirst = descriptors(firstRaw);
  const beforeLater = descriptors(laterRaw);
  let rollbackVerificationStarted = false;
  let injected = false;
  const later = new Proxy(laterRaw, {
    defineProperty(target, field, descriptor) {
      // Acknowledge the later recipient's grant counter without applying it,
      // forcing rollback after the earlier recipient has already been written.
      if (field === 'partyArmorPenTurns' && descriptor.value === 1) return true;
      const accepted = Reflect.defineProperty(target, field, descriptor);
      if (accepted && field === 'armorPenBuff'
          && Object.is(descriptor.value, beforeLater.armorPenBuff.value)) {
        // The reverse rollback has restored the last field on this recipient;
        // the complete descriptor verification pass follows immediately.
        rollbackVerificationStarted = true;
      }
      return accepted;
    },
    getOwnPropertyDescriptor(target, field) {
      if (rollbackVerificationStarted && !injected && field === 'armorPenBuff') {
        injected = true;
        Reflect.defineProperty(firstRaw, 'armorPenBuff', {
          ...beforeFirst.armorPenBuff,
          value: 0.77
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  assert.throws(() => applyPartyGrant([firstRaw, later]), error =>
    error?.code === 'STRATEGY_PARTY_AP_ROLLBACK_FAILED'
      && error.unitId === 'applier'
      && error.field === 'armorPenBuff'
      && error.reason === 'final_restore_postcondition_mismatch');
  assert.equal(injected, true,
    'a later recipient descriptor trap must run during the first rollback verification sweep');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(firstRaw, 'armorPenBuff'),
    { ...beforeFirst.armorPenBuff, value: 0.77 },
    'the second sweep must report the exact residual descriptor on the earlier recipient'
  );
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'the re-entrant later-recipient trap must leave its own recipient fully restored');
}

// The recipient ID is part of the grant's caster/skip-latch identity contract.
// A later recipient's descriptor trap can run after the earlier ID snapshot and
// after the first verification row has passed. The second sweep must detect it,
// and rollback must restore the exact original identity before returning failure.
{
  const firstRaw = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  const beforeFirst = descriptors(firstRaw);
  const beforeLater = descriptors(laterRaw);
  let laterIdDescriptorReads = 0;
  let injected = false;
  const later = new Proxy(laterRaw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'id') {
        laterIdDescriptorReads += 1;
        // Read one is the initial recipient snapshot. Read two occurs in the
        // first post-write verification after firstRaw.id has already passed.
        if (laterIdDescriptorReads === 2 && !injected) {
          injected = true;
          Reflect.defineProperty(firstRaw, 'id', {
            ...beforeFirst.id,
            value: 'tampered-applier'
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  assert.throws(() => applyPartyGrant([firstRaw, later]), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && error.unitId === 'applier'
      && error.field === 'id');
  assert.equal(injected, true,
    'the later recipient trap must mutate the earlier ID after its first verification');
  assert.deepEqual(descriptors(firstRaw), beforeFirst,
    'rollback restores the earlier recipient identity and every AP field exactly');
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'the later recipient remains unchanged');
}

// Recipient identity must also survive traps during rollback verification.
// A later recipient's descriptor trap changes the earlier ID only after that ID
// has passed the first rollback sweep; the second full sweep must report the
// residual identity mutation as rollback failure instead of ordinary write failure.
{
  const firstRaw = makeUnit('applier');
  const laterRaw = makeUnit('recipient');
  const beforeFirst = descriptors(firstRaw);
  const beforeLater = descriptors(laterRaw);
  let laterIdDescriptorReads = 0;
  let rollbackVerificationStarted = false;
  let injected = false;
  const later = new Proxy(laterRaw, {
    defineProperty(target, field, descriptor) {
      // A no-op grant counter forces rollback after the earlier recipient has
      // been written. The aggregate buff restore marks the start of rollback.
      if (field === 'partyArmorPenTurns' && descriptor.value === 1) return true;
      const accepted = Reflect.defineProperty(target, field, descriptor);
      if (accepted && field === 'armorPenBuff'
          && Object.is(descriptor.value, beforeLater.armorPenBuff.value)) {
        rollbackVerificationStarted = true;
      }
      return accepted;
    },
    getOwnPropertyDescriptor(target, field) {
      if (field === 'id') {
        laterIdDescriptorReads += 1;
        // #1 is the initial ID snapshot, #2 is the first post-write sweep,
        // #3 is the reverse-rollback precheck, and #4 is the first final
        // rollback sweep. Mutate after firstRaw.id has passed that sweep.
        if (rollbackVerificationStarted && laterIdDescriptorReads === 4 && !injected) {
          injected = true;
          Reflect.defineProperty(firstRaw, 'id', {
            ...beforeFirst.id,
            value: 'tampered-during-rollback-verification'
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  assert.throws(() => applyPartyGrant([firstRaw, later]), error =>
    error?.code === 'STRATEGY_PARTY_AP_ROLLBACK_FAILED'
      && error.unitId === 'applier'
      && error.field === 'id'
      && error.reason === 'final_restore_postcondition_mismatch');
  assert.equal(injected, true,
    'the later recipient trap must mutate the earlier ID during the first rollback sweep');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(firstRaw, 'id'),
    { ...beforeFirst.id, value: 'tampered-during-rollback-verification' },
    'the residual identity mutation is explicitly surfaced as rollback failure');
  assert.deepEqual(descriptors(laterRaw), beforeLater,
    'the later recipient remains at its exact pre-transaction state');
}

// Descriptor values are state, not coercion inputs. Reject malformed numeric
// strings, booleans and objects without invoking user-defined conversion hooks.
{
  const invalidCases = [
    ['partyArmorPenTurns', '1'],
    ['partyArmorPenTurns', -1],
    ['partyArmorPenTurns', 1.5],
    ['partyArmorPenTurns', Number.MAX_SAFE_INTEGER + 1],
    ['partyArmorPenBuff', true],
    ['partyArmorPenBuff', -0.01],
    ['armorPenBuff', '0.03'],
    ['partyArmorPenSkipNextOwnerEnd', 'false']
  ];
  for (const [field, value] of invalidCases) {
    const applier = makeUnit('applier');
    const recipient = makeUnit('recipient');
    Object.defineProperty(recipient, field, {
      value, writable: true, enumerable: true, configurable: true
    });
    const beforeApplier = descriptors(applier);
    const beforeRecipient = descriptors(recipient);
    assert.throws(() => applyPartyGrant([applier, recipient]), error =>
      error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
        && (error.recipientId ?? error.unitId) === 'recipient'
        && error.field === field
        && error.reason === 'invalid_value');
    assert.deepEqual(descriptors(applier), beforeApplier,
      field + ': a later invalid recipient must not alter an earlier valid recipient');
    assert.deepEqual(descriptors(recipient), beforeRecipient,
      field + ': invalid preflight must retain the recipient\'s exact descriptor set');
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
        && (error.recipientId ?? error.unitId) === 'recipient'
        && error.field === field
        && error.reason === 'invalid_value');
    assert.equal(coercionCalls, 0);
    assert.deepEqual(descriptors(applier), beforeApplier,
      field + ': an invalid later ledger must leave the earlier recipient untouched');
    assert.deepEqual(descriptors(recipient), beforeRecipient,
      field + ': the rejected hostile value must retain its full descriptor set');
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
    'invalid appliedById must not mutate the recipient designated as its owner');
  assert.deepEqual(descriptors(cleanRecipient), beforeCleanRecipient,
    'invalid appliedById must not mutate any other recipient');

  // The argument contract is strict too: neither a string nor an object is a
  // numeric buff rate, and no coercion hook may run before rejection.
  const rateFirst = makeUnit('applier');
  const rateSecond = makeUnit('recipient');
  const beforeRateFirst = descriptors(rateFirst);
  const beforeRateSecond = descriptors(rateSecond);
  for (const invalidRate of ['0.10', hostile]) {
    assert.throws(() => effects.partyArmorPenetration(
      [rateFirst, rateSecond], invalidRate, 1, { appliedById: 'applier' }
    ), TypeError);
    assert.equal(coercionCalls, 0);
    assert.deepEqual(descriptors(rateFirst), beforeRateFirst);
    assert.deepEqual(descriptors(rateSecond), beforeRateSecond);
  }

  for (const invalidDuration of ['1', 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => effects.partyArmorPenetration(
      [rateFirst, rateSecond], 0.10, invalidDuration, { appliedById: 'applier' }
    ), TypeError);
    assert.deepEqual(descriptors(rateFirst), beforeRateFirst);
    assert.deepEqual(descriptors(rateSecond), beforeRateSecond);
  }
}

// The owner-turn expiry planner runs after descriptor inspection traps. It
// must not resolve Math.max dynamically after the first Party AP source read.
{
  const applier = makeUnit('applier');
  const recipient = makeUnit('recipient');
  applyPartyGrant([applier, recipient]);
  assert.equal(recipient.armorPenBuff, 0.13);
  assert.equal(recipient.partyArmorPenTurns, 1);

  const originalMax = Math.max;
  const originalString = String;
  let poisoned = false;
  let result = null;
  let failure = null;
  const proxy = new Proxy(recipient, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'partyArmorPenTurns' && !poisoned) {
        poisoned = true;
        Math.max = function () {
          throw new Error('poisoned Math.max during Party AP owner-turn expiry');
        };
        globalThis.String = function () {
          throw new Error('poisoned String during Party AP owner-turn expiry');
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    result = effects.advanceOwnerTurn(proxy);
  } catch (error) {
    failure = error;
  } finally {
    Math.max = originalMax;
    globalThis.String = originalString;
  }

  assert.equal(poisoned, true,
    'the first Party AP owner-turn descriptor trap must poison Math.max');
  assert.equal(failure, null,
    'the captured Party AP expiry path must not use a mutable Math.max after descriptor traps');
  assert.equal(result.partyArmorPenTurns, 0);
  assert.equal(result.partyArmorPenApplierId, null);
  assert.equal(result.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(recipient.partyArmorPenTurns, 0);
  assert.equal(recipient.partyArmorPenBuff, 0);
  assert.equal(recipient.partyArmorPenApplierId, null);
  assert.equal(recipient.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(recipient.armorPenBuff, 0.03,
    'the primitive clamp must preserve the pre-existing armor penetration after Party AP expiry');
}

// Recipient-owner-end expiry is a separate real consumer of the Party AP
// ledger. A descriptor trap can poison shared Array intrinsics while the
// coupled expiry transaction is committing; the Engine must still finish the
// Party AP commit and remaining owner-end phase.
{
  const applier = makeUnit('applier');
  const recipient = makeUnit('recipient');
  applyPartyGrant([applier, recipient]);
  const originalSlice = Array.prototype.slice;
  const originalReverse = Array.prototype.reverse;
  const originalIterator = Array.prototype[Symbol.iterator];
  let poisoned = false;
  let result = null;
  let failure = null;
  const proxy = new Proxy(recipient, {
    defineProperty(target, field, descriptor) {
      if (field === 'partyArmorPenTurns' && descriptor.value === 0 && !poisoned) {
        poisoned = true;
        Array.prototype.slice = function () { throw new Error('poisoned slice'); };
        Array.prototype.reverse = function () { throw new Error('poisoned reverse'); };
        Array.prototype[Symbol.iterator] = function () { throw new Error('poisoned iterator'); };
      }
      return Reflect.defineProperty(target, field, descriptor);
    }
  });

  try {
    result = effects.advanceOwnerTurn(proxy);
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype.slice = originalSlice;
    Array.prototype.reverse = originalReverse;
    Array.prototype[Symbol.iterator] = originalIterator;
  }

  assert.equal(poisoned, true,
    'the owner-end recipient trap must poison shared array intrinsics during Party AP expiry');
  assert.equal(failure, null,
    'indexed Party AP and owner-end loops must finish after the Proxy poisons Array helpers');
  assert.equal(result.partyArmorPenTurns, 0);
  assert.equal(result.partyArmorPenApplierId, null);
  assert.equal(result.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(recipient.partyArmorPenTurns, 0);
  assert.equal(recipient.partyArmorPenBuff, 0);
  assert.equal(recipient.partyArmorPenApplierId, null);
  assert.equal(recipient.partyArmorPenSkipNextOwnerEnd, false);
}

// A failed descriptor inspection during rollback must not be mistaken
// for an absent descriptor already being restored. The Proxy below applies
// the owner-end skip-latch write, returns failure, and throws on the first
// rollback inspection; the rollback path must still attempt the delete.
{
  const recipient = makeUnit('legacy-owner-end-recipient');
  assert.equal(Reflect.deleteProperty(recipient, 'partyArmorPenSkipNextOwnerEnd'), true);
  const before = descriptors(recipient);
  let writeAttempted = false;
  let rollbackInspectionThrew = false;
  const proxy = new Proxy(recipient, {
    defineProperty(target, field, descriptor) {
      if (field === 'partyArmorPenSkipNextOwnerEnd' && descriptor.value === false) {
        writeAttempted = true;
        Reflect.defineProperty(target, field, descriptor);
        return false;
      }
      return Reflect.defineProperty(target, field, descriptor);
    },
    getOwnPropertyDescriptor(target, field) {
      if (writeAttempted && !rollbackInspectionThrew
          && field === 'partyArmorPenSkipNextOwnerEnd') {
        rollbackInspectionThrew = true;
        throw new Error('one-shot rollback descriptor trap');
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  assert.throws(() => effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && error.unitId === 'legacy-owner-end-recipient'
      && error.field === 'partyArmorPenSkipNextOwnerEnd'
      && error.reason === 'write_threw');
  assert.equal(rollbackInspectionThrew, true);
  assert.deepEqual(descriptors(recipient), before,
    'rollback must delete an originally absent field even when its first descriptor inspection throws');
  assert.equal(Object.prototype.hasOwnProperty.call(
    recipient, 'partyArmorPenSkipNextOwnerEnd'
  ), false);
}

// Descriptor verification is itself a Proxy boundary. A later recipient
// field inspection may mutate an earlier field that was already checked;
// the second batch pass must detect the stale expiry and roll back all fields.
{
  const applier = makeUnit('applier');
  const recipient = makeUnit('recipient');
  applyPartyGrant([applier, recipient]);
  const before = descriptors(recipient);
  let writesFinished = false;
  let injected = false;
  const proxy = new Proxy(recipient, {
    defineProperty(target, field, descriptor) {
      const accepted = Reflect.defineProperty(target, field, descriptor);
      if (accepted && field === 'partyArmorPenApplierId' && descriptor.value === null) {
        writesFinished = true;
      }
      return accepted;
    },
    getOwnPropertyDescriptor(target, field) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, field);
      if (writesFinished && !injected && field === 'armorPenBuff') {
        injected = true;
        Reflect.defineProperty(target, 'partyArmorPenTurns', {
          ...before.partyArmorPenTurns, value: 77
        });
      }
      return descriptor;
    }
  });

  assert.throws(() => effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && error.unitId === 'recipient'
      && error.field === 'partyArmorPenTurns'
      && error.reason === 'postcondition_mismatch');
  assert.equal(injected, true);
  assert.deepEqual(descriptors(recipient), before,
    'cross-field mutation during owner-end verification must roll back the exact original Party AP ledger');
  assert.equal(recipient.partyArmorPenTurns, 1);
  assert.equal(recipient.partyArmorPenBuff, 0.10);
  assert.equal(recipient.armorPenBuff, 0.13);
}

// The owner-turn DoT / Taunt / Bleed / Party AP prelude is one transaction.
// A descriptor Proxy can make the final Party AP source recheck reject after
// every effect clock and the DoT phase marker have staged their writes. The
// failed prelude must restore each exact original descriptor.
{
  const applier = makeUnit('applier');
  const recipient = makeUnit('recipient');
  applyPartyGrant([applier, recipient]);

  recipient.tauntTurnsRemaining = 1;
  recipient.tauntSource = 'Taunt';
  recipient.bleedStacks = 2;
  recipient.bleedTurns = 1;
  recipient.poisonTurns = 2;
  recipient.poisoned = true;
  recipient.burnTurns = 2;
  recipient.burnDamagePenaltyActive = true;
  recipient.burnActionPending = true;
  recipient.dotOwnerStartTicksApplied = true;

  const beforeTaunt = {
    turns: Object.getOwnPropertyDescriptor(recipient, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(recipient, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(recipient, 'tauntSource')
  };
  const beforeBleed = {
    stacks: Object.getOwnPropertyDescriptor(recipient, 'bleedStacks'),
    turns: Object.getOwnPropertyDescriptor(recipient, 'bleedTurns')
  };
  const beforePoison = {
    turns: Object.getOwnPropertyDescriptor(recipient, 'poisonTurns'),
    legacy: Object.getOwnPropertyDescriptor(recipient, 'poisoned')
  };
  const beforeBurn = {
    turns: Object.getOwnPropertyDescriptor(recipient, 'burnTurns'),
    penalty: Object.getOwnPropertyDescriptor(recipient, 'burnDamagePenaltyActive'),
    pending: Object.getOwnPropertyDescriptor(recipient, 'burnActionPending')
  };
  const beforeDotPhase = Object.getOwnPropertyDescriptor(recipient, 'dotOwnerStartTicksApplied');
  let injected = false;
  const proxy = new Proxy(recipient, {
    getOwnPropertyDescriptor(target, field) {
      const actual = Reflect.getOwnPropertyDescriptor(target, field);
      if (field === 'partyArmorPenTurns' && !injected
          && target.tauntTurnsRemaining === 0 && target.bleedTurns === 0
          && target.poisonTurns === 1 && target.burnTurns === 1
          && target.burnActionPending === false
          && target.dotOwnerStartTicksApplied === false) {
        injected = true;
        // Configurable own-data fields may be reported with a changed value.
        // The Party AP plan must reject this changed source snapshot.
        return { ...actual, value: actual.value + 1 };
      }
      return actual;
    }
  });

  assert.throws(() => effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
      && error.unitId === 'recipient'
      && error.field === 'partyArmorPenTurns'
      && error.reason === 'destination_changed_after_preflight',
  'a later Party AP source mismatch must reject the combined owner-end prelude');
  assert.equal(injected, true,
    'the hostile Party AP descriptor must be reached after all DoT, Taunt and Bleed writes staged');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'tauntTurnsRemaining'),
    beforeTaunt.turns, 'failed owner-end prelude restores the Taunt clock');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'tauntSkipNextOwnerEnd'),
    beforeTaunt.skip, 'failed owner-end prelude restores the Taunt skip latch');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'tauntSource'),
    beforeTaunt.source, 'failed owner-end prelude restores the Taunt source');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'bleedStacks'),
    beforeBleed.stacks, 'failed owner-end prelude restores Bleed stacks');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'bleedTurns'),
    beforeBleed.turns, 'failed owner-end prelude restores the Bleed clock');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'poisonTurns'),
    beforePoison.turns, 'failed owner-end prelude restores the Poison clock');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'poisoned'),
    beforePoison.legacy, 'failed owner-end prelude restores the legacy Poison flag');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'burnTurns'),
    beforeBurn.turns, 'failed owner-end prelude restores the Burn clock');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'burnDamagePenaltyActive'),
    beforeBurn.penalty, 'failed owner-end prelude restores the Burn penalty latch');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'burnActionPending'),
    beforeBurn.pending, 'failed owner-end prelude restores the Burn action latch');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'dotOwnerStartTicksApplied'),
    beforeDotPhase, 'failed owner-end prelude restores the DoT owner-start phase marker');
  assert.equal(recipient.partyArmorPenTurns, 1,
    'the descriptor-only mismatch does not mutate the source Party AP ledger');
  assert.equal(recipient.partyArmorPenBuff, 0.10);
  assert.equal(recipient.armorPenBuff, 0.13);
}

// A Burn tuple rejection after Taunt, Bleed and Poison have been staged must
// restore the entire owner-turn DoT prelude before surfacing the Burn error.
{
  const applier = makeUnit('applier');
  const recipient = makeUnit('recipient');
  applyPartyGrant([applier, recipient]);
  recipient.tauntTurnsRemaining = 2;
  recipient.tauntSource = 'Taunt';
  recipient.bleedStacks = 2;
  recipient.bleedTurns = 2;
  recipient.poisonTurns = 2;
  recipient.poisoned = true;
  recipient.burnTurns = 2;
  recipient.burnDamagePenaltyActive = true;
  recipient.burnActionPending = true;
  recipient.dotOwnerStartTicksApplied = true;

  const fields = [
    'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource',
    'bleedStacks', 'bleedTurns', 'poisonTurns', 'poisoned',
    'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending',
    'dotOwnerStartTicksApplied', 'partyArmorPenTurns', 'partyArmorPenBuff',
    'partyArmorPenApplierId', 'partyArmorPenSkipNextOwnerEnd', 'armorPenBuff'
  ];
  const before = Object.create(null);
  for (const field of fields) {
    before[field] = Object.getOwnPropertyDescriptor(recipient, field);
  }
  let burnWriteRejected = false;
  const proxy = new Proxy(recipient, {
    defineProperty(target, field, descriptor) {
      if (field === 'burnActionPending' && descriptor?.value === false && !burnWriteRejected) {
        burnWriteRejected = true;
        // Apply the requested value but reject the Proxy operation. The Burn
        // writer must restore its local tuple; the outer prelude must restore
        // the already-committed Taunt, Bleed and Poison tuples as well.
        Reflect.defineProperty(target, field, descriptor);
        return false;
      }
      return Reflect.defineProperty(target, field, descriptor);
    }
  });

  assert.throws(() => effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_BURN_STATUS_STATE_INVALID'
      && error.field === 'burnActionPending'
      && error.reason === 'write_failure',
  'a rejected Burn tuple write must abort the combined owner-turn prelude');
  assert.equal(burnWriteRejected, true);
  for (const field of fields) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, field), before[field],
      field + ': a rejected Burn write must restore the exact pre-owner-turn descriptor');
  }
}

// A Proxy may acknowledge a descriptor restoration without applying it.
// The combined owner-end transaction must surface an explicit rollback failure
// rather than return the original Party AP rejection as if all status clocks
// had been restored.
{
  const recipient = makeUnit('recipient');
  applyPartyGrant([makeUnit('applier'), recipient]);
  recipient.tauntTurnsRemaining = 1;
  recipient.tauntSource = 'Taunt';
  recipient.bleedStacks = 2;
  recipient.bleedTurns = 1;
  recipient.dotOwnerStartTicksApplied = true;

  const beforeTauntTurns = Object.getOwnPropertyDescriptor(recipient, 'tauntTurnsRemaining');
  const beforeBleedStacks = Object.getOwnPropertyDescriptor(recipient, 'bleedStacks');
  const beforeBleedTurns = Object.getOwnPropertyDescriptor(recipient, 'bleedTurns');
  assert.equal(beforeTauntTurns.configurable, true,
    'the proxy can legally acknowledge a no-op redefinition of this fixture field');

  let partyApMismatchInjected = false;
  let tauntRestoreAcknowledgedWithoutWrite = false;
  const proxy = new Proxy(recipient, {
    getOwnPropertyDescriptor(target, field) {
      const actual = Reflect.getOwnPropertyDescriptor(target, field);
      if (field === 'partyArmorPenTurns' && !partyApMismatchInjected
          && target.tauntTurnsRemaining === 0 && target.bleedTurns === 0) {
        partyApMismatchInjected = true;
        return { ...actual, value: actual.value + 1 };
      }
      return actual;
    },
    defineProperty(target, field, descriptor) {
      if (field === 'tauntTurnsRemaining' && descriptor?.value === beforeTauntTurns.value) {
        tauntRestoreAcknowledgedWithoutWrite = true;
        // A configurable property permits this proxy acknowledgement even
        // though the target remains at the expired value.
        return true;
      }
      return Reflect.defineProperty(target, field, descriptor);
    }
  });

  assert.throws(() => effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_OWNER_TURN_ROLLBACK_FAILED'
      && error.field === 'tauntTurnsRemaining'
      && error.cause?.code === 'STRATEGY_PARTY_AP_STATE_INVALID',
  'an unverifiable status restore must surface rollback failure with the original AP error as cause');
  assert.equal(partyApMismatchInjected, true,
    'the failure must occur after Taunt and Bleed have staged their owner-end writes');
  assert.equal(tauntRestoreAcknowledgedWithoutWrite, true,
    'the proxy must exercise the no-op restoration acknowledgement');
  assert.equal(recipient.tauntTurnsRemaining, 0,
    'the intentionally failed rollback leaves the Taunt target at the staged value');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'bleedStacks'), beforeBleedStacks,
    'the other status tuple still restores when Taunt restoration cannot be verified');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'bleedTurns'), beforeBleedTurns,
    'the Bleed clock returns to its exact prelude descriptor');
  assert.equal(recipient.dotOwnerStartTicksApplied, true,
    'the failed prelude does not advance the DoT owner-start phase marker');
}

// The recipient's own owner-turn expiry clears the temporary contribution
// exactly once while preserving the recipient's pre-existing armor penetration.
{
  const applier = makeUnit('applier');
  const recipient = makeUnit('recipient');
  applyPartyGrant([applier, recipient]);
  assert.equal(recipient.armorPenBuff, 0.13);
  assert.equal(recipient.partyArmorPenTurns, 1);

  const result = effects.advanceOwnerTurn(recipient);
  assert.equal(recipient.partyArmorPenTurns, 0);
  assert.equal(recipient.partyArmorPenBuff, 0);
  assert.equal(recipient.partyArmorPenApplierId, null);
  assert.equal(recipient.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(recipient.armorPenBuff, 0.03,
    'expiry subtracts only the Party AP contribution and preserves the original armor buff');
  assert.equal(result.partyArmorPenTurns, 0);
  assert.equal(result.partyArmorPenApplierId, null);

  // A subsequent owner-end must not subtract the expired contribution again.
  effects.advanceOwnerTurn(recipient);
  assert.equal(recipient.armorPenBuff, 0.03);
  assert.equal(recipient.partyArmorPenTurns, 0);
}

// The one-owner-end skip latch is caster-owned, not recipient-controlled.
// An active grant with a missing or mismatched applier must fail before any
// Party AP or unrelated owner-turn state is mutated.
{
  for (const [label, applierId] of [
    ['mismatched-applier', 'applier'],
    ['missing-applier', null]
  ]) {
    const applier = makeUnit('applier');
    const recipient = makeUnit('recipient');
    applyPartyGrant([applier, recipient]);
    recipient.partyArmorPenApplierId = applierId;
    recipient.partyArmorPenSkipNextOwnerEnd = true;
    const before = descriptors(recipient);

    assert.throws(() => effects.advanceOwnerTurn(recipient), error =>
      error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
        && error.unitId === 'recipient'
        && error.field === 'partyArmorPenSkipNextOwnerEnd'
        && error.reason === 'applier_mismatch',
    label + ': a non-caster must not consume the caster-only owner-end skip');

    assert.deepEqual(descriptors(recipient), before,
      label + ': invalid skip ownership must reject before all owner-turn mutations');
    assert.equal(recipient.partyArmorPenTurns, 1);
    assert.equal(recipient.partyArmorPenBuff, 0.10);
    assert.equal(recipient.partyArmorPenSkipNextOwnerEnd, true);
  }
}

// The diagnostic fallback "unknown" is not an actor identity. A real
// applier whose id was removed must not be allowed to match that placeholder
// and consume the caster-only skip latch.
{
  const applier = makeUnit('unknown');
  const recipient = makeUnit('recipient');
  applyPartyGrant([applier, recipient], { appliedById: 'unknown' });
  assert.equal(applier.partyArmorPenSkipNextOwnerEnd, true);
  assert.equal(applier.partyArmorPenApplierId, 'unknown');
  assert.equal(Reflect.deleteProperty(applier, 'id'), true);
  const before = descriptors(applier);

  assert.throws(() => effects.advanceOwnerTurn(applier), error =>
    error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
      && error.unitId === 'unknown'
      && error.field === 'partyArmorPenSkipNextOwnerEnd'
      && error.reason === 'applier_mismatch',
  'an absent recipient id must not be satisfied by the diagnostic "unknown" placeholder');

  assert.deepEqual(descriptors(applier), before,
    'missing owner identity must reject before any Party AP or unrelated owner-turn mutation');
  assert.equal(Object.prototype.hasOwnProperty.call(applier, 'id'), false);
  assert.equal(applier.partyArmorPenTurns, 1);
  assert.equal(applier.partyArmorPenBuff, 0.10);
  assert.equal(applier.partyArmorPenApplierId, 'unknown');
  assert.equal(applier.partyArmorPenSkipNextOwnerEnd, true);
}

// The first owner-end after application belongs to the caster and consumes
// only its skip latch; it must not decrement or clear the timed grant.
{
  const applier = makeUnit('applier');
  const recipient = makeUnit('recipient');
  applyPartyGrant([applier, recipient]);
  const beforeRecipient = descriptors(recipient);
  effects.advanceOwnerTurn(applier);
  assert.equal(applier.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(applier.partyArmorPenTurns, 1);
  assert.equal(applier.partyArmorPenBuff, 0.10);
  assert.equal(applier.armorPenBuff, 0.13);
  assert.equal(recipient.partyArmorPenTurns, 1,
    'an ally recipient keeps the same duration while the caster consumes its skip latch');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'partyArmorPenTurns'),
    beforeRecipient.partyArmorPenTurns);
}

console.log('Party armor penetration atomic commit contract passed: positive control, strict argument and ledger preflight, zero-coercion behavior, unchanged recipient descriptors, and complete transaction/rollback guarantees verified.');
