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

// The shared Effects target preflight is also used by Taunt. Ensure its
// own/inherited vacancy descriptor guard rejects accessors before writing the
// three-field owner-turn Taunt state, without invoking either getter.
for (const probe of [
  {
    label: 'own',
    expectedReason: 'own_accessor',
    install(actor, getter) {
      Object.defineProperty(actor, 'slotVacant', {
        configurable: true, enumerable: true, get: getter
      });
    }
  },
  {
    label: 'inherited',
    expectedReason: 'inherited_accessor',
    install(actor, getter) {
      delete actor.slotVacant;
      const prototype = Object.create(Object.getPrototypeOf(actor));
      Object.defineProperty(prototype, 'slotVacant', {
        configurable: true, enumerable: true, get: getter
      });
      Object.setPrototypeOf(actor, prototype);
    }
  }
]) {
  const actor = makeActor('native-taunt-slot-vacancy-' + probe.label);
  const before = {
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  };
  let getterCalls = 0;
  probe.install(actor, () => {
    getterCalls += 1;
    return false;
  });

  assert.throws(
    () => effects.applyTaunt(actor, { source: 'Taunt', turns: 1 }),
    error => error.code === 'STRATEGY_VACANT_SLOT_STATE_INVALID'
      && error.field === 'slotVacant'
      && error.reason === probe.expectedReason,
    probe.label + ' vacancy accessor must fail before Taunt application'
  );
  assert.equal(getterCalls, 0, probe.label + ' vacancy getter must never execute');
  assert.deepEqual({
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  }, before, probe.label + ' vacancy accessor must preserve the full Taunt tuple');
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

// Taunt is a three-field caster-owned clock tuple. Partial, inherited,
// accessor-backed or reflection-failing tuple members remain unknown and must
// fail before owner-start DoT damage or the phase marker can advance.
{
  const valid = makeActor('native-taunt-explicit-inactive');
  assert.deepEqual(effects.validateTauntState(valid), {
    turns: 0, skip: false, source: null
  });
  const prepared = prepare(valid);
  assert.equal(prepared.skip, false);
  assert.equal(valid.dotOwnerStartTicksApplied, true);
}

{
  const active = makeActor('native-taunt-explicit-active', {
    tauntTurnsRemaining: 1,
    tauntSkipNextOwnerEnd: false,
    tauntSource: 'Taunt',
    poisonTurns: 1
  });
  const prepared = prepare(active);
  assert.equal(prepared.skip, false);
  assert.equal(active.hp, 990,
    'valid explicit Taunt state does not block the ordinary owner-start Poison tick');
  assert.deepEqual(effects.validateTauntState(active), {
    turns: 1, skip: false, source: 'Taunt'
  });
}

{
  const actor = makeActor('native-taunt-missing-turns');
  delete actor.tauntTurnsRemaining;
  assertRejectedWithoutOwnerStartMutation(actor, 'tauntTurnsRemaining', 'missing_own_data');
}

{
  const actor = makeActor('native-taunt-own-accessor');
  let getterCalls = 0;
  Object.defineProperty(actor, 'tauntSkipNextOwnerEnd', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return false;
    }
  });
  assertRejectedWithoutOwnerStartMutation(actor, 'tauntSkipNextOwnerEnd', 'accessor');
  assert.equal(getterCalls, 0, 'Taunt clock accessors must never execute during Native preflight');
}

{
  const actor = makeActor('native-taunt-inherited-accessor');
  delete actor.tauntSource;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(actor));
  Object.defineProperty(prototype, 'tauntSource', {
    configurable: true,
    get() {
      getterCalls += 1;
      return null;
    }
  });
  Object.setPrototypeOf(actor, prototype);
  assertRejectedWithoutOwnerStartMutation(actor, 'tauntSource', 'missing_own_data');
  assert.equal(getterCalls, 0, 'inherited Taunt source accessors must never execute');
}

{
  const actor = makeActor('native-taunt-proxy-descriptor');
  const originalTypeErrorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
  const capturedTypeError = TypeError;
  let descriptorCalls = 0;
  let getCalls = 0;
  let poisonedTypeErrorCalls = 0;
  let typeErrorPoisoned = false;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'tauntTurnsRemaining') {
        descriptorCalls += 1;
        if (!typeErrorPoisoned) {
          typeErrorPoisoned = true;
          Object.defineProperty(globalThis, 'TypeError', {
            value: function PoisonedTypeError(message) {
              poisonedTypeErrorCalls += 1;
              return new capturedTypeError(message);
            },
            writable: originalTypeErrorDescriptor.writable,
            enumerable: originalTypeErrorDescriptor.enumerable,
            configurable: originalTypeErrorDescriptor.configurable
          });
        }
        throw new Error('Taunt descriptor failure must be normalized');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'tauntTurnsRemaining') getCalls += 1;
      return Reflect.get(target, key, receiver);
    }
  });

  let validationError;
  try {
    effects.validateTauntState(proxy);
  } catch (error) {
    validationError = error;
  } finally {
    Object.defineProperty(globalThis, 'TypeError', originalTypeErrorDescriptor);
  }
  assert.equal(typeErrorPoisoned, true,
    'the caller descriptor trap replaces the ambient TypeError constructor before normalization');
  assert.ok(validationError instanceof capturedTypeError,
    'Taunt reflection failures remain instances of the captured built-in TypeError');
  assert.equal(validationError.code, 'STRATEGY_TAUNT_STATE_INVALID');
  assert.equal(validationError.field, 'tauntTurnsRemaining');
  assert.equal(validationError.reason, 'reflection_failure');
  assert.equal(poisonedTypeErrorCalls, 0,
    'normalization never invokes the page-installed TypeError constructor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'TypeError'),
    originalTypeErrorDescriptor,
    'the exact global TypeError descriptor is restored after the regression');
  assert.equal(descriptorCalls, 1,
    'the direct Taunt validator inspects the failing descriptor exactly once');

  descriptorCalls = 0;
  assertRejectedWithoutOwnerStartMutation(proxy, 'tauntTurnsRemaining', 'reflection_failure');
  assert.equal(descriptorCalls, 1,
    'Native Taunt preflight also observes the descriptor failure exactly once');
  assert.equal(getCalls, 0, 'Native Taunt preflight never reads the raw tuple through Proxy [[Get]]');
}

{
  const actor = makeActor('native-taunt-descriptor-poisons-function-call');
  const originalCallDescriptor = Object.getOwnPropertyDescriptor(Function.prototype, 'call');
  let poisonInstalled = false;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'tauntTurnsRemaining' && !poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Function.prototype, 'call', {
          value() {
            throw new Error('Taunt validation must not dispatch through a poisoned Function.prototype.call');
          },
          writable: originalCallDescriptor.writable,
          enumerable: originalCallDescriptor.enumerable,
          configurable: originalCallDescriptor.configurable
        });
      }
      return descriptor;
    }
  });
  let validated;
  try {
    validated = effects.validateTauntState(proxy);
  } finally {
    Object.defineProperty(Function.prototype, 'call', originalCallDescriptor);
  }
  assert.equal(poisonInstalled, true);
  assert.deepEqual(validated, {
    turns: 0, skip: false, source: null
  }, 'captured Reflect.apply must preserve descriptor validation after a Proxy trap poisons Function.prototype.call');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Function.prototype, 'call'),
    originalCallDescriptor,
    'the exact Function.prototype.call descriptor is restored after the regression'
  );
}

{
  const actor = makeActor('native-taunt-poisons-safe-integer');
  const originalSafeIntegerDescriptor = Object.getOwnPropertyDescriptor(Number, 'isSafeInteger');
  let predicatePoisoned = false;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'tauntTurnsRemaining' && !predicatePoisoned) {
        predicatePoisoned = true;
        Object.defineProperty(Number, 'isSafeInteger', {
          value() { return true; },
          writable: originalSafeIntegerDescriptor.writable,
          enumerable: originalSafeIntegerDescriptor.enumerable,
          configurable: originalSafeIntegerDescriptor.configurable
        });
        return { ...descriptor, value: 1.5 };
      }
      return descriptor;
    }
  });
  try {
    assert.throws(() => effects.validateTauntState(proxy), error => {
      assert.equal(error.code, 'STRATEGY_TAUNT_STATE_INVALID');
      assert.equal(error.field, 'tauntTurnsRemaining');
      assert.equal(error.reason, 'invalid_value');
      return true;
    }, 'the captured safe-integer predicate rejects fractional Taunt clocks after Proxy poisoning');
  } finally {
    Object.defineProperty(Number, 'isSafeInteger', originalSafeIntegerDescriptor);
  }
  assert.equal(predicatePoisoned, true);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'),
    originalSafeIntegerDescriptor,
    'the exact Number.isSafeInteger descriptor is restored after the regression');
}

{
  const freshCast = makeActor('native-taunt-owner-end-fresh-cast', {
    tauntTurnsRemaining: 1,
    tauntSkipNextOwnerEnd: true,
    tauntSource: 'Rampage Howl'
  });
  const freshResult = effects.advanceOwnerTurn(freshCast);
  assert.deepEqual({
    turns: freshResult.tauntTurnsRemaining,
    skip: freshResult.tauntSkipNextOwnerEnd,
    source: freshResult.tauntSource
  }, { turns: 1, skip: false, source: 'Rampage Howl' },
  'fresh-cast guard preserves the full duration through its casting action end');

  const actor = makeActor('native-taunt-owner-end-valid-proxy', {
    tauntTurnsRemaining: 1,
    tauntSkipNextOwnerEnd: false,
    tauntSource: 'Taunt'
  });
  let getterCalls = 0;
  const proxy = new Proxy(actor, {
    get(target, key, receiver) {
      if (key === 'tauntTurnsRemaining' || key === 'tauntSkipNextOwnerEnd' || key === 'tauntSource') {
        getterCalls += 1;
        throw new Error('owner-end must use the validated Taunt tuple snapshot');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const result = effects.advanceOwnerTurn(proxy);
  assert.equal(getterCalls, 0,
    'the complete owner-end path does not reread the Taunt tuple via Proxy [[Get]]');
  assert.deepEqual({
    turns: result.tauntTurnsRemaining,
    skip: result.tauntSkipNextOwnerEnd,
    source: result.tauntSource
  }, { turns: 0, skip: false, source: null });
}

// The successful Taunt result must not reread the combatant identifier
// through Proxy [[Get]] or the page's mutable String constructor after its
// three-field status tuple has committed.
{
  const actor = makeActor('native-taunt-safe-recipient-id');
  const originalStringDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'String');
  let poisonInstalled = false;
  let stringPoisonCalls = 0;
  let idGetCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'slotVacant' && !poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(globalThis, 'String', {
          value() {
            stringPoisonCalls += 1;
            throw new Error('Taunt result metadata must use the captured String constructor');
          },
          writable: originalStringDescriptor.writable,
          enumerable: originalStringDescriptor.enumerable,
          configurable: originalStringDescriptor.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'id') {
        idGetCalls += 1;
        throw new Error('Taunt result metadata must not reread combatant.id');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  let result;
  try {
    result = effects.applyTaunt(proxy, { source: 'Taunt', turns: 1 });
  } finally {
    Object.defineProperty(globalThis, 'String', originalStringDescriptor);
  }
  assert.equal(poisonInstalled, true,
    'the slotVacant target-descriptor callback installed the poisoned String constructor');
  assert.equal(stringPoisonCalls, 0,
    'successful Taunt result metadata never invokes the page-installed String constructor');
  assert.equal(idGetCalls, 0,
    'successful Taunt result metadata uses the pre-write own-data identifier snapshot');
  assert.equal(result.recipientId, actor.id);
  assert.equal(actor.tauntTurnsRemaining, 1,
    'the Taunt tuple commits exactly once before the captured result is returned');
  assert.equal(actor.tauntSkipNextOwnerEnd, true);
  assert.equal(actor.tauntSource, 'Taunt');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'String'), originalStringDescriptor);
}

// Data-backed recipient ids retain the public API's prior property-lookup
// compatibility, including inherited and non-enumerable values. Snapshot them
// through descriptors rather than invoking ordinary [[Get]].
{
  const actor = makeActor('native-taunt-inherited-recipient-id');
  const idDescriptor = Object.getOwnPropertyDescriptor(actor, 'id');
  delete actor.id;
  const prototype = Object.create(Object.getPrototypeOf(actor));
  Object.defineProperty(prototype, 'id', {
    value: idDescriptor.value,
    writable: true,
    configurable: true,
    enumerable: true
  });
  Object.setPrototypeOf(actor, prototype);
  const result = effects.applyTaunt(actor, { source: 'Taunt', turns: 1 });
  assert.equal(result.recipientId, idDescriptor.value);
  assert.equal(actor.tauntTurnsRemaining, 1);
}

{
  const actor = makeActor('native-taunt-nonenumerable-recipient-id');
  const idDescriptor = Object.getOwnPropertyDescriptor(actor, 'id');
  Object.defineProperty(actor, 'id', { ...idDescriptor, enumerable: false });
  const result = effects.applyTaunt(actor, { source: 'Taunt', turns: 1 });
  assert.equal(result.recipientId, idDescriptor.value);
  assert.equal(actor.tauntTurnsRemaining, 1);
}

{
  const actor = makeActor('native-taunt-inherited-accessor-recipient-id');
  const idDescriptor = Object.getOwnPropertyDescriptor(actor, 'id');
  delete actor.id;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(actor));
  Object.defineProperty(prototype, 'id', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return idDescriptor.value;
    }
  });
  Object.setPrototypeOf(actor, prototype);
  const before = {
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  };
  assert.throws(
    () => effects.applyTaunt(actor, { source: 'Taunt', turns: 1 }),
    error => error.code === 'STRATEGY_TAUNT_STATE_INVALID'
      && error.field === 'id'
      && error.reason === 'inherited_accessor',
    'an inherited accessor-backed recipient id must reject before Taunt writes'
  );
  assert.equal(getterCalls, 0, 'inherited recipient id getter must never execute');
  assert.deepEqual({
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  }, before, 'inherited recipient id accessor preserves the full Taunt tuple');
}

// An accessor-backed identifier is rejected before the Taunt tuple is changed.
{
  const actor = makeActor('native-taunt-accessor-recipient-id');
  let idGetterCalls = 0;
  const originalIdDescriptor = Object.getOwnPropertyDescriptor(actor, 'id');
  const before = {
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  };
  Object.defineProperty(actor, 'id', {
    configurable: true,
    enumerable: true,
    get() {
      idGetterCalls += 1;
      return originalIdDescriptor.value;
    }
  });
  assert.throws(
    () => effects.applyTaunt(actor, { source: 'Taunt', turns: 1 }),
    error => error.code === 'STRATEGY_TAUNT_STATE_INVALID'
      && error.field === 'id'
      && error.reason === 'accessor',
    'an accessor-backed recipient id must fail before Taunt status writes'
  );
  assert.equal(idGetterCalls, 0, 'recipient id accessor must never execute');
  assert.deepEqual({
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  }, before, 'recipient id accessor rejection preserves the complete Taunt tuple');
}

// Taunt option extraction happens after target preflight and uses data
// descriptors only. Own/inherited getters must not execute before the tuple
// transaction, while inherited data-backed options retain ordinary semantics.
{
  const actor = makeActor('native-taunt-options-own-source-accessor');
  const before = {
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  };
  let getterCalls = 0;
  const options = { turns: 1 };
  Object.defineProperty(options, 'source', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 'Taunt';
    }
  });
  assert.throws(
    () => effects.applyTaunt(actor, options),
    error => error.code === 'STRATEGY_TAUNT_OPTIONS_INVALID'
      && error.field === 'source'
      && error.reason === 'own_accessor',
    'an own source accessor must be rejected by descriptor inspection'
  );
  assert.equal(getterCalls, 0, 'own source getter must never execute');
  assert.deepEqual({
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  }, before, 'own source accessor must preserve the full Taunt tuple');
}

{
  const actor = makeActor('native-taunt-options-inherited-turns-accessor');
  const before = {
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  };
  let getterCalls = 0;
  const prototype = { source: 'Taunt' };
  Object.defineProperty(prototype, 'turns', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 2;
    }
  });
  const options = Object.create(prototype);
  assert.throws(
    () => effects.applyTaunt(actor, options),
    error => error.code === 'STRATEGY_TAUNT_OPTIONS_INVALID'
      && error.field === 'turns'
      && error.reason === 'inherited_accessor',
    'an inherited turns accessor must be rejected by descriptor inspection'
  );
  assert.equal(getterCalls, 0, 'inherited turns getter must never execute');
  assert.deepEqual({
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  }, before, 'inherited turns accessor must preserve the full Taunt tuple');
}

{
  const actor = makeActor('native-taunt-inherited-data-options');
  const options = Object.create({ source: 'Rampage Howl', turns: 2 });
  const result = effects.applyTaunt(actor, options);
  assert.equal(result.source, 'Rampage Howl');
  assert.equal(result.turns, 2);
  assert.equal(actor.tauntTurnsRemaining, 2);
  assert.equal(actor.tauntSkipNextOwnerEnd, true);
  assert.equal(actor.tauntSource, 'Rampage Howl',
    'inherited data-backed source and duration remain compatible');
}

{
  const actor = makeActor('native-taunt-options-proxy-no-get');
  const before = Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining');
  let optionGetCalls = 0;
  const options = new Proxy({ source: 'Taunt', turns: 1 }, {
    get(target, key, receiver) {
      if (key === 'source' || key === 'turns') {
        optionGetCalls += 1;
        throw new Error('Taunt option snapshot must not invoke Proxy [[Get]]');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const result = effects.applyTaunt(actor, options);
  assert.equal(optionGetCalls, 0);
  assert.equal(result.source, 'Taunt');
  assert.equal(result.turns, 1);
  assert.equal(actor.tauntTurnsRemaining, 1);
  assert.notDeepEqual(Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'), before);
}

// applyTaunt performs a target check before validating duration. A Proxy
// descriptor trap in that target check can poison the ambient Number predicate, so the
// duration check must use the module-captured safe-integer intrinsic as well.
{
  const actor = makeActor('native-taunt-apply-poisons-safe-integer');
  const originalSafeIntegerDescriptor = Object.getOwnPropertyDescriptor(Number, 'isSafeInteger');
  let predicatePoisoned = false;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'slotVacant' && !predicatePoisoned) {
        predicatePoisoned = true;
        Object.defineProperty(Number, 'isSafeInteger', {
          value() { return true; },
          writable: originalSafeIntegerDescriptor.writable,
          enumerable: originalSafeIntegerDescriptor.enumerable,
          configurable: originalSafeIntegerDescriptor.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    assert.throws(() => effects.applyTaunt(proxy, {
      source: 'Taunt',
      turns: 1.5
    }), /Taunt duration must be one or two owner actions/,
    'a caller-poisoned Number predicate must not admit a fractional Taunt duration');
  } finally {
    Object.defineProperty(Number, 'isSafeInteger', originalSafeIntegerDescriptor);
  }
  assert.equal(predicatePoisoned, true);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'),
    originalSafeIntegerDescriptor,
    'the exact Number.isSafeInteger descriptor is restored after applyTaunt regression');
  assert.equal(actor.tauntTurnsRemaining, 0,
    'a rejected fractional duration does not mutate the Taunt tuple');
  assert.equal(actor.tauntSkipNextOwnerEnd, false);
  assert.equal(actor.tauntSource, null);
}

// The target check may execute a caller Proxy descriptor trap. Taunt validation
// must not then consult page-replaced Array.isArray or Array.prototype.includes.
{
  const actor = makeActor('native-taunt-apply-poisons-array-intrinsics');
  const before = {
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  };
  const originalIncludes = Object.getOwnPropertyDescriptor(Array.prototype, 'includes');
  const originalArrayIsArray = Object.getOwnPropertyDescriptor(Array, 'isArray');
  const originalTypeError = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
  const capturedTypeError = TypeError;
  let poisonInstalled = false;
  let includesCalls = 0;
  let arrayIsArrayCalls = 0;
  let poisonedTypeErrorCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'slotVacant' && !poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Array.prototype, 'includes', {
          value() { includesCalls += 1; return true; },
          writable: originalIncludes.writable,
          enumerable: originalIncludes.enumerable,
          configurable: originalIncludes.configurable
        });
        Object.defineProperty(Array, 'isArray', {
          value() { arrayIsArrayCalls += 1; return false; },
          writable: originalArrayIsArray.writable,
          enumerable: originalArrayIsArray.enumerable,
          configurable: originalArrayIsArray.configurable
        });
        Object.defineProperty(globalThis, 'TypeError', {
          value: function PoisonedTauntTypeError(message) {
            poisonedTypeErrorCalls += 1;
            return new capturedTypeError(message);
          },
          writable: originalTypeError.writable,
          enumerable: originalTypeError.enumerable,
          configurable: originalTypeError.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    assert.throws(() => effects.applyTaunt(proxy, {
      source: 'Unsupported Source',
      turns: 1
    }), error => {
      assert.ok(error instanceof capturedTypeError,
        'Taunt post-target failures use the captured TypeError constructor');
      assert.match(error.message, /Taunt source must be Taunt or Rampage Howl/);
      return true;
    }, 'an unsupported Taunt source stays rejected after the caller getter poisons Array and TypeError intrinsics');
  } finally {
    Object.defineProperty(Array.prototype, 'includes', originalIncludes);
    Object.defineProperty(Array, 'isArray', originalArrayIsArray);
    Object.defineProperty(globalThis, 'TypeError', originalTypeError);
  }
  assert.equal(poisonInstalled, true,
    'the target preflight reached the caller-controlled descriptor trap');
  assert.equal(includesCalls, 0,
    'Taunt source validation never dispatches through the page-installed includes');
  assert.equal(arrayIsArrayCalls, 0,
    'Taunt record validation uses the captured Array.isArray predicate');
  assert.equal(poisonedTypeErrorCalls, 0,
    'Taunt rejection does not invoke the caller-installed TypeError constructor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'TypeError'), originalTypeError);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'includes'), originalIncludes);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array, 'isArray'), originalArrayIsArray);
  assert.deepEqual({
    turns: Object.getOwnPropertyDescriptor(actor, 'tauntTurnsRemaining'),
    skip: Object.getOwnPropertyDescriptor(actor, 'tauntSkipNextOwnerEnd'),
    source: Object.getOwnPropertyDescriptor(actor, 'tauntSource')
  }, before, 'rejected unsupported sources leave all three Taunt fields unchanged');
}

// The shared Effects owner-end boundary independently validates the
// same tuple before any Poison/Burn/Bleed/Miracle Thread clock can decrement.
{
  const actor = makeActor('native-taunt-owner-end-missing-member', {
    poisonTurns: 2,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    bleedStacks: 2,
    bleedTurns: 2,
    miracleThreadHealCut: 2,
    dotOwnerStartTicksApplied: true
  });
  delete actor.tauntSkipNextOwnerEnd;
  assert.throws(() => effects.advanceOwnerTurn(actor), error => {
    assert.equal(error.code, 'STRATEGY_TAUNT_STATE_INVALID');
    assert.equal(error.field, 'tauntSkipNextOwnerEnd');
    assert.equal(error.reason, 'missing_own_data');
    return true;
  });
  assert.equal(actor.poisonTurns, 2);
  assert.equal(actor.burnTurns, 2);
  assert.equal(actor.burnDamagePenaltyActive, true);
  assert.equal(actor.burnActionPending, true);
  assert.equal(actor.bleedStacks, 2);
  assert.equal(actor.bleedTurns, 2);
  assert.equal(actor.miracleThreadHealCut, 2);
  assert.equal(actor.dotOwnerStartTicksApplied, true,
    'an incomplete Taunt tuple rejects before any owner-end clock changes');
}

{
  const actor = makeActor('native-taunt-owner-end-accessor', {
    poisonTurns: 1,
    burnTurns: 1,
    dotOwnerStartTicksApplied: true
  });
  let getterCalls = 0;
  Object.defineProperty(actor, 'tauntSource', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return null;
    }
  });
  assert.throws(() => effects.advanceOwnerTurn(actor), error => {
    assert.equal(error.code, 'STRATEGY_TAUNT_STATE_INVALID');
    assert.equal(error.field, 'tauntSource');
    assert.equal(error.reason, 'accessor');
    return true;
  });
  assert.equal(getterCalls, 0);
  assert.equal(actor.poisonTurns, 1);
  assert.equal(actor.burnTurns, 1);
  assert.equal(actor.dotOwnerStartTicksApplied, true);
}

{
  const actor = makeActor('native-taunt-invalid-clock');
  // The combatant factory now rejects malformed Taunt tuples by design. This
  // test exercises corruption after construction, at the Native preflight
  // boundary that must still reject before owner-start mutation.
  actor.tauntTurnsRemaining = 3;
  assertRejectedWithoutOwnerStartMutation(actor, 'tauntTurnsRemaining', 'invalid_value');
}

{
  const actor = makeActor('native-taunt-stale-expiry');
  // Keep the factory's valid default tuple, then simulate a corrupted
  // post-construction Native state at the exact preflight boundary.
  actor.tauntTurnsRemaining = 0;
  actor.tauntSkipNextOwnerEnd = true;
  actor.tauntSource = 'Taunt';
  assertRejectedWithoutOwnerStartMutation(actor, 'tauntTurnsRemaining', 'inconsistent_state');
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
