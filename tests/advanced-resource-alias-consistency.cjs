'use strict';

const assert = require('node:assert/strict');
const {
  readAdvancedResource,
  readAdvancedResourceName,
  readAdvancedResourceNameAndState,
  snapshotResourceTransition,
  applyAdvancedResourceAction,
  previewResourceTransition
} = require('../src/core/advanced_resource.js');

// Preview uses the same reducer as Engine settlement but only mutates a
// detached resource ledger. It is suitable for bounded action-value features.
{
  const fullMeter = { resource: 100, resourceMax: 100, alive: true };
  const fullMeterBefore = structuredClone(fullMeter);
  const consumed = previewResourceTransition(fullMeter, {
    gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
  });
  assert.equal(consumed.before, 100);
  assert.equal(consumed.after, 25);
  assert.equal(consumed.delta, -75);
  assert.equal(consumed.max, 100);
  assert.equal(consumed.consumedBeforeGain, true);
  assert.equal(consumed.gainAllowed, true);
  assert.equal(consumed.requestedGain, 25);
  assert.equal(consumed.appliedGain, 25);
  assert.deepEqual(fullMeter, fullMeterBefore, 'preview must not mutate the caller-owned actor');

  const partial = previewResourceTransition(
    { resource: 40, resourceMax: 100, alive: true },
    { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true }
  );
  assert.equal(partial.delta, 25);
  assert.equal(partial.consumedBeforeGain, false);
  assert.equal(partial.gainAllowed, true);

  const dead = previewResourceTransition(
    { resource: 40, resourceMax: 100, alive: false },
    { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true }
  );
  assert.equal(dead.delta, 0);
  assert.equal(dead.gainAllowed, false);

  const captured = previewResourceTransition(fullMeter, {
    formula: { before: 0, after: 25, max: 100, consumed_before_gain: true }
  });
  assert.equal(captured.status, 'replayed');
  assert.equal(captured.delta, -75);
  assert.equal(captured.consumedBeforeGain, true);
  assert.equal(previewResourceTransition(fullMeter, null), null);

  // The gain-gated preview requires same-actor alive state in the shared
  // read set; unknown or malformed life state is not interpreted as alive.
  for (const [label, alive] of [
    ['missing', undefined], ['null', null], ['string', 'true'], ['number', 1]
  ]) {
    const actor = { resource: 40, resourceMax: 100 };
    if (alive !== undefined) actor.alive = alive;
    assert.throws(() => previewResourceTransition(actor, {
      gain: 25, max: 100, consumeAtMax: true
    }), error => error?.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('alive'),
    label + ' alive state must block the default gain-gated preview');
  }

  // Explicitly ungated gain and captured formula replay retain their own
  // semantics and do not inspect an otherwise irrelevant alive descriptor.
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  for (const [label, transition] of [
    ['ungated', { gain: 25, max: 100, gainOnlyIfAlive: false }],
    ['formula', { formula: { before: 50, after: 75, max: 100, consumed_before_gain: false } }]
  ]) {
    let aliveDescriptorReads = 0;
    const actor = new Proxy({ resource: 50, resourceMax: 100 }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'alive') {
          aliveDescriptorReads += 1;
          throw new Error(label + ' preview must not inspect unused alive');
        }
        return nativeGetOwnPropertyDescriptor(target, key);
      }
    });
    const result = previewResourceTransition(actor, transition);
    assert.ok(result, label + ' preview remains available without an alive source');
    assert.equal(aliveDescriptorReads, 0,
      label + ' preview does not invoke an unused alive descriptor trap');
  }

  const ungated = previewResourceTransition(
    { resource: 40, resourceMax: 100 },
    { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: false }
  );
  assert.equal(ungated.delta, 25);
  assert.equal(ungated.gainAllowed, true);
  const capturedWithoutAlive = previewResourceTransition(
    { resource: 100, resourceMax: 100 },
    { formula: { before: 0, after: 25, max: 100, consumed_before_gain: true } }
  );
  assert.equal(capturedWithoutAlive.status, 'replayed');
  assert.equal(capturedWithoutAlive.delta, -75);

  let getterCalls = 0;
  const unsafeTransition = {};
  Object.defineProperty(unsafeTransition, 'gain', {
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('resource preview must not invoke a transition getter');
    }
  });
  assert.throws(
    () => previewResourceTransition(fullMeter, unsafeTransition),
    error => error.code === 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID'
  );
  assert.equal(getterCalls, 0);
  assert.deepEqual(fullMeter, fullMeterBefore, 'rejected preview must preserve the caller-owned actor');
}

// Preview must finish with the same module-captured intrinsics used by its
// descriptor snapshotter. A transition Proxy can replace page-global
// Object.freeze and Number.isFinite while the own-data operands are read;
// the preview result must remain valid without invoking either replacement.
{
  const actor = { resource: 40, resourceMax: 100, alive: true };
  const originalDefineProperty = Object.getOwnPropertyDescriptor(Object, 'defineProperty');
  const originalFreeze = Object.getOwnPropertyDescriptor(Object, 'freeze');
  const originalIsFinite = Object.getOwnPropertyDescriptor(Number, 'isFinite');
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const poisonedCalls = { defineProperty: 0, freeze: 0, isFinite: 0 };
  let poisoned = false;
  const poisonPreviewIntrinsics = () => {
    if (poisoned) return;
    poisoned = true;
    nativeDefineProperty(Object, 'defineProperty', {
      ...originalDefineProperty,
      value() {
        poisonedCalls.defineProperty += 1;
        throw new Error('resource preview must use captured Object.defineProperty');
      }
    });
    nativeDefineProperty(Object, 'freeze', {
      ...originalFreeze,
      value() {
        poisonedCalls.freeze += 1;
        throw new Error('resource preview must use captured Object.freeze');
      }
    });
    nativeDefineProperty(Number, 'isFinite', {
      ...originalIsFinite,
      value() {
        poisonedCalls.isFinite += 1;
        throw new Error('resource preview must use captured Number.isFinite');
      }
    });
  };
  const transition = new Proxy({
    gain: 25,
    max: 100,
    consumeAtMax: true,
    gainOnlyIfAlive: true
  }, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'gain') poisonPreviewIntrinsics();
      return descriptor;
    }
  });
  let preview;
  let failure = null;
  try {
    preview = previewResourceTransition(actor, transition);
  } catch (error) {
    failure = error;
  } finally {
    nativeDefineProperty(Object, 'defineProperty', originalDefineProperty);
    nativeDefineProperty(Object, 'freeze', originalFreeze);
    nativeDefineProperty(Number, 'isFinite', originalIsFinite);
  }
  assert.equal(poisoned, true,
    'the transition descriptor callback must poison preview finalization intrinsics');
  assert.equal(failure, null,
    'the Engine preview must complete after a caller transition descriptor callback');
  assert.deepEqual(poisonedCalls, { defineProperty: 0, freeze: 0, isFinite: 0 },
    'preview output freezing and numeric checks must use captured intrinsics');
  assert.deepEqual(preview, {
    status: 'applied',
    before: 40,
    after: 65,
    delta: 25,
    max: 100,
    consumedBeforeGain: false,
    gainAllowed: true,
    requestedGain: 25,
    appliedGain: 25
  });
  assert.equal(Object.isFrozen(preview), true,
    'the preview result remains immutable after the caller intrinsics are restored');
  assert.deepEqual(actor, { resource: 40, resourceMax: 100, alive: true },
    'intrinsic hardening must preserve preview immutability for caller state');
}

// The conflict/unknownness path runs after source descriptor traps too.
// Capture the Error constructor, descriptor writer and RangeError class so a
// same-realm callback cannot replace diagnostic code writes or constructor
// dispatch and turn a typed alias conflict into a poisoned exception.
{
  const backing = { resource: 25, advancedResource: 30, resourceMax: 100 };
  const originalRangeError = Object.getOwnPropertyDescriptor(globalThis, 'RangeError');
  const originalDefineProperty = Object.getOwnPropertyDescriptor(Object, 'defineProperty');
  const originalCode = Object.getOwnPropertyDescriptor(Error.prototype, 'code');
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const NativeRangeError = RangeError;
  const NativeError = Error;
  const poisonedCalls = { rangeError: 0, defineProperty: 0, codeSetter: 0 };
  let poisoned = false;
  const unit = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'resource' && !poisoned) {
        poisoned = true;
        nativeDefineProperty(globalThis, 'RangeError', {
          ...originalRangeError,
          value() {
            poisonedCalls.rangeError += 1;
            throw new NativeError('poisoned RangeError constructor');
          }
        });
        nativeDefineProperty(Object, 'defineProperty', {
          ...originalDefineProperty,
          value() {
            poisonedCalls.defineProperty += 1;
            throw new NativeError('poisoned Object.defineProperty');
          }
        });
        nativeDefineProperty(Error.prototype, 'code', {
          configurable: true,
          enumerable: false,
          set() {
            poisonedCalls.codeSetter += 1;
            throw new NativeError('poisoned inherited Error.code setter');
          }
        });
      }
      return descriptor;
    }
  });
  let failure = null;
  try {
    readAdvancedResource(unit);
  } catch (error) {
    failure = error;
  } finally {
    nativeDefineProperty(globalThis, 'RangeError', originalRangeError);
    nativeDefineProperty(Object, 'defineProperty', originalDefineProperty);
    if (originalCode) nativeDefineProperty(Error.prototype, 'code', originalCode);
    else delete Error.prototype.code;
  }
  assert.equal(poisoned, true,
    'resource alias reflection must poison the later typed conflict constructor/descriptor path');
  assert.ok(failure instanceof NativeRangeError,
    'resource conflict keeps the captured RangeError class');
  assert.equal(failure.code, 'RESOURCE_STATE_ALIAS_CONFLICT',
    'resource conflict code is an own data property');
  assert.deepEqual(failure.resourceFields, { resource: 25, advancedResource: 30 },
    'conflict diagnostics preserve every observed alias value');
  assert.deepEqual(poisonedCalls, { rangeError: 0, defineProperty: 0, codeSetter: 0 },
    'typed resource diagnostics never call the poisoned constructor, descriptor writer or inherited setter');
}

// Preview uses one shared read set across transition, actor resource
// aliases and the actor alive flag. A later alive descriptor callback cannot
// change a meter value after it was captured and still return a stale preview.
{
  const actorBacking = { resource: 40, resourceMax: 100, alive: true };
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  let changed = false;
  const actor = new Proxy(actorBacking, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'alive' && !changed) {
        changed = true;
        nativeDefineProperty(target, 'resource', {
          ...nativeGetOwnPropertyDescriptor(target, 'resource'),
          value: 75
        });
      }
      return descriptor;
    }
  });
  let failure = null;
  try {
    previewResourceTransition(actor, {
      gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
    });
  } catch (error) {
    failure = error;
  }
  assert.equal(changed, true,
    'the actor alive descriptor callback must publish the later resource update');
  assert.equal(actorBacking.resource, 75,
    'the caller-published meter change remains visible');
  assert.equal(failure?.code, 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID',
    'preview rejects mixed alive/resource snapshots');
  assert.equal(failure.reason, 'source_changed_during_snapshot');
  assert.equal(failure.field, 'resource');
}

// Actor resource reflection can also mutate a transition operand that was
// captured earlier. Shared validation prevents mixing the stale transition
// snapshot with the newer actor state.
{
  const transitionBacking = {
    gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
  };
  const actorBacking = { resource: 40, resourceMax: 100, alive: true };
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const transition = new Proxy(transitionBacking, {
    getOwnPropertyDescriptor(target, key) {
      return nativeGetOwnPropertyDescriptor(target, key);
    }
  });
  let changed = false;
  const actor = new Proxy(actorBacking, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'resourceMax' && !changed) {
        changed = true;
        nativeDefineProperty(transitionBacking, 'gain', {
          ...nativeGetOwnPropertyDescriptor(transitionBacking, 'gain'),
          value: 50
        });
      }
      return descriptor;
    }
  });
  let failure = null;
  try {
    previewResourceTransition(actor, transition);
  } catch (error) {
    failure = error;
  }
  assert.equal(changed, true,
    'the actor resourceMax callback must publish the later transition update');
  assert.equal(transitionBacking.gain, 50,
    'the caller-published transition change remains visible');
  assert.equal(failure?.code, 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID',
    'preview rejects mixed transition/actor snapshots');
  assert.equal(failure.reason, 'source_changed_during_snapshot');
  assert.equal(failure.field, 'gain');
  assert.deepEqual(actorBacking, { resource: 40, resourceMax: 100, alive: true },
    'a rejected cross-input preview does not mutate the actor');
}

const MAX_KEYS = [
  'resourceMax',
  'resource_max',
  'advancedResourceMax',
  'advanced_resource_max'
];

function expectConflict(action, expectedFields) {
  assert.throws(action, error => {
    assert.equal(error.code, 'RESOURCE_STATE_ALIAS_CONFLICT');
    assert.deepEqual(error.resourceMaxFields, expectedFields);
    return true;
  });
}

// A single explicit maximum, or several equivalent aliases, remains valid.
assert.deepEqual(
  readAdvancedResource({ resource: 40, advancedResource: 40, resourceMax: 100 }),
  { value: 40, max: 100, sourceKey: 'resource' }
);
const equivalentMaxima = Object.fromEntries(MAX_KEYS.map(key => [key, 100]));
assert.deepEqual(
  readAdvancedResource({ resource: 40, ...equivalentMaxima }),
  { value: 40, max: 100, sourceKey: 'resource' }
);

// Every pair of distinct populated maximum aliases must be checked. The
// canonical resource value remains otherwise valid in each fixture.
for (let left = 0; left < MAX_KEYS.length; left += 1) {
  for (let right = left + 1; right < MAX_KEYS.length; right += 1) {
    const unit = {
      resource: 75,
      [MAX_KEYS[left]]: 100,
      [MAX_KEYS[right]]: 80
    };
    const expected = {
      [MAX_KEYS[left]]: 100,
      [MAX_KEYS[right]]: 80
    };
    const before = structuredClone(unit);
    expectConflict(() => readAdvancedResource(unit), expected);
    assert.deepEqual(unit, before, 'read must not mutate conflicting state');

    expectConflict(() => applyAdvancedResourceAction(unit), expected);
    assert.deepEqual(unit, before, 'a rejected transition must not mutate conflicting state');
  }
}

// Invalid populated aliases are not silently ignored or coerced.
for (const invalid of [-1, Number.NaN, Number.POSITIVE_INFINITY, '100', true]) {
  const unit = { resource: 25, advanced_resource_max: invalid };
  assert.throws(() => readAdvancedResource(unit), TypeError);
}

// A supplied max override must agree with every populated stored alias.
assert.equal(
  readAdvancedResource({ resource: 25, resourceMax: 100, advancedResourceMax: 100 }, { max: 100 }).max,
  100
);
assert.throws(
  () => readAdvancedResource({ resource: 25, resourceMax: 100, advancedResourceMax: 100 }, { max: 80 }),
  error => error.code === 'RESOURCE_TRANSITION_MISMATCH'
);

// An explicitly modeled synthetic baseline remains unchanged.
assert.deepEqual(readAdvancedResource({ resource: 25, resourceMax: 100 }), {
  value: 25,
  max: 100,
  sourceKey: 'resource'
});


// Explicit null/undefined aliases represent unknown state, not zero or the
// default capacity. A valid sibling alias must not hide an explicitly unknown
// source field.
const RESOURCE_KEYS = ['resource', 'advancedResource', 'advanced_resource'];
const resourceBaseline = key => key === 'resource'
  ? { advancedResource: 25, resourceMax: 100 }
  : { resource: 25, resourceMax: 100 };
for (const key of RESOURCE_KEYS) {
  for (const unknown of [null, undefined]) {
    const unit = { ...resourceBaseline(key), [key]: unknown };
    const before = structuredClone(unit);
    assert.throws(
      () => readAdvancedResource(unit),
      error => error.code === 'RESOURCE_STATE_UNKNOWN'
        && error.unknownFields.includes(key)
        && error.unknownResourceFields.includes(key)
    );
    assert.deepEqual(unit, before, 'reading unknown resource state must not mutate it');
    assert.throws(
      () => applyAdvancedResourceAction(unit),
      error => error.code === 'RESOURCE_STATE_UNKNOWN'
        && error.unknownFields.includes(key)
    );
    assert.deepEqual(unit, before, 'unknown resource transitions must fail before mutation');
  }
}

for (const key of MAX_KEYS) {
  for (const unknown of [null, undefined]) {
    const siblingMax = MAX_KEYS.find(candidate => candidate !== key);
    const unit = { resource: 25, [siblingMax]: 100, [key]: unknown };
    const before = structuredClone(unit);
    assert.throws(
      () => readAdvancedResource(unit),
      error => error.code === 'RESOURCE_STATE_UNKNOWN'
        && error.unknownFields.includes(key)
        && error.unknownResourceMaxFields.includes(key)
    );
    assert.deepEqual(unit, before, 'reading unknown maximum state must not mutate it');
    assert.throws(
      () => applyAdvancedResourceAction(unit),
      error => error.code === 'RESOURCE_STATE_UNKNOWN'
        && error.unknownFields.includes(key)
    );
    assert.deepEqual(unit, before, 'unknown maximum transitions must fail before mutation');
  }
}

// Missing resource state remains unknown. Use explicit model state for
// synthetic callers too; only a separately supplied max override can replace
// a missing maximum alias.
assert.throws(() => readAdvancedResource({}), error =>
  error.code === 'RESOURCE_STATE_UNKNOWN'
    && error.unknownResourceFields.includes('resource'));
assert.throws(() => readAdvancedResource({ resource: 25 }), error =>
  error.code === 'RESOURCE_STATE_UNKNOWN'
    && error.unknownResourceMaxFields.includes('resourceMax'));
assert.throws(() => readAdvancedResource({ resourceMax: 100 }), error =>
  error.code === 'RESOURCE_STATE_UNKNOWN'
    && error.unknownResourceFields.includes('resource'));

assert.deepEqual(readAdvancedResource({ resource: 0, resourceMax: 100 }), {
  value: 0, max: 100, sourceKey: 'resource'
});
assert.deepEqual(readAdvancedResource({ resource: 25, resourceMax: 100 }), {
  value: 25, max: 100, sourceKey: 'resource'
});
assert.deepEqual(readAdvancedResource({ resource: 25 }, { max: 100 }), {
  value: 25, max: 100, sourceKey: 'resource'
});

// The optional maximum override is part of the same own-data snapshot.
// Accessor-backed options are unknown and cannot execute a getter; an actor
// descriptor callback cannot mutate a previously captured max override.
{
  let getterCalls = 0;
  const optionsWithGetter = {};
  Object.defineProperty(optionsWithGetter, 'max', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 100;
    }
  });
  assert.throws(
    () => readAdvancedResource({ resource: 25, resourceMax: 100 }, optionsWithGetter),
    error => error?.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('options.max')
  );
  assert.equal(getterCalls, 0,
    'resource max override accessors remain unknown without invoking their getter');
}

{
  const backingOptions = { max: 100 };
  const unitBacking = { resource: 25, resourceMax: 100 };
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  let changed = false;
  const options = new Proxy(backingOptions, {
    getOwnPropertyDescriptor(target, key) {
      return nativeGetOwnPropertyDescriptor(target, key);
    }
  });
  const unit = new Proxy(unitBacking, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'resourceMax' && !changed) {
        changed = true;
        nativeDefineProperty(backingOptions, 'max', {
          ...nativeGetOwnPropertyDescriptor(backingOptions, 'max'),
          value: 75
        });
      }
      return descriptor;
    }
  });
  let failure = null;
  try {
    readAdvancedResource(unit, options);
  } catch (error) {
    failure = error;
  }
  assert.equal(changed, true,
    'actor reflection must publish the override mutation after options.max was captured');
  assert.equal(backingOptions.max, 75,
    'the caller-published max override remains visible');
  assert.equal(failure?.code, 'RESOURCE_STATE_UNKNOWN',
    'resource normalization must not combine a stale max override with current actor aliases');
  assert.ok(failure.unknownFields.includes('options.max'),
    'override drift uses the fixed Engine-owned source label');
}

// The combined preview confirms its transition, actor resource aliases and
// alive descriptor in one bounded read-set pass. Standalone lower-level APIs
// retain their own validation, but a preview must not repeatedly invoke the
// same caller-owned Proxy descriptors for nested partial confirmations.
{
  const transitionFields = ['formula', 'gain', 'max', 'consumeAtMax', 'gainOnlyIfAlive'];
  const actorFields = [
    'sourceFieldStates', 'resource', 'advancedResource', 'advanced_resource',
    'resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max', 'alive'
  ];
  const transitionReads = Object.create(null);
  const actorReads = Object.create(null);
  const transitionBacking = {
    gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
  };
  const actorBacking = { resource: 40, resourceMax: 100, alive: true };
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const transition = new Proxy(transitionBacking, {
    getOwnPropertyDescriptor(target, key) {
      if (transitionFields.includes(key)) {
        transitionReads[key] = (transitionReads[key] || 0) + 1;
      }
      return nativeGetOwnPropertyDescriptor(target, key);
    }
  });
  const actor = new Proxy(actorBacking, {
    getOwnPropertyDescriptor(target, key) {
      if (actorFields.includes(key)) actorReads[key] = (actorReads[key] || 0) + 1;
      return nativeGetOwnPropertyDescriptor(target, key);
    }
  });

  const preview = previewResourceTransition(actor, transition);
  assert.equal(preview.before, 40);
  assert.equal(preview.after, 65);
  assert.equal(preview.delta, 25);
  for (const field of transitionFields) {
    assert.equal(transitionReads[field], 4,
      field + ' is captured once and confirmed in one three-sweep shared read set');
  }
  for (const field of actorFields) {
    assert.equal(actorReads[field], 4,
      field + ' is captured once and confirmed in one three-sweep shared read set');
  }
}

// The shared read-set parameter is an implementation detail, not a public
// validation bypass. Extra caller arguments must not disable standalone
// source consistency checks on either exported snapshot API.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const actorBacking = { resource: 100, resourceMax: 100 };
  let actorChanged = false;
  const actor = new Proxy(actorBacking, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'resourceMax' && !actorChanged) {
        actorChanged = true;
        nativeDefineProperty(target, 'resource', {
          ...nativeGetOwnPropertyDescriptor(target, 'resource'),
          value: 75
        });
      }
      return descriptor;
    }
  });
  assert.throws(
    () => readAdvancedResource(actor, {}, []),
    error => error?.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceFields.includes('resource'),
    'a caller-supplied third argument must not bypass resource alias validation'
  );
  assert.equal(actorChanged, true);
  assert.equal(actorBacking.resource, 75,
    'the caller-published resource value remains visible after rejection');

  const transitionBacking = {
    gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
  };
  let transitionChanged = false;
  const transition = new Proxy(transitionBacking, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'gainOnlyIfAlive' && !transitionChanged) {
        transitionChanged = true;
        nativeDefineProperty(target, 'gain', {
          ...nativeGetOwnPropertyDescriptor(target, 'gain'),
          value: 10
        });
      }
      return descriptor;
    }
  });
  assert.throws(
    () => snapshotResourceTransition(transition, []),
    error => error?.code === 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID'
      && error.field === 'gain'
      && error.reason === 'source_changed_during_snapshot',
    'a caller-supplied second argument must not bypass transition operand validation'
  );
  assert.equal(transitionChanged, true);
  assert.equal(transitionBacking.gain, 10,
    'the caller-published transition value remains visible after rejection');
}

// Resource aliases are one decision snapshot. A later alias descriptor
// callback cannot change an earlier captured value and still produce a
// successful canonical read.
{
  const backing = {
    resource: 40,
    advancedResource: 40,
    resourceMax: 100
  };
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  let changed = false;
  const unit = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'advancedResource' && !changed) {
        changed = true;
        nativeDefineProperty(target, 'resource', {
          ...nativeGetOwnPropertyDescriptor(target, 'resource'),
          value: 75
        });
      }
      return descriptor;
    }
  });
  let failure = null;
  try {
    readAdvancedResource(unit);
  } catch (error) {
    failure = error;
  }
  assert.equal(changed, true,
    'the later alias descriptor callback must publish a resource update');
  assert.equal(backing.resource, 75,
    'the source actor retains its externally published resource value');
  assert.equal(failure?.code, 'RESOURCE_STATE_UNKNOWN',
    'a changed earlier alias must not be accepted as a stable resource snapshot');
  assert.ok(failure.unknownFields.includes('resource'),
    'the read-set rejection identifies only the Engine-owned resource field label');
}

// Transition operands are also one event-time snapshot. A late descriptor
// callback cannot alter gain after it has already been captured and still
// permit a preview/commit based on the stale gain.
{
  const actor = { resource: 40, resourceMax: 100, alive: true };
  const backing = {
    gain: 25,
    max: 100,
    consumeAtMax: true,
    gainOnlyIfAlive: true
  };
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  let changed = false;
  const transition = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'gainOnlyIfAlive' && !changed) {
        changed = true;
        nativeDefineProperty(target, 'gain', {
          ...nativeGetOwnPropertyDescriptor(target, 'gain'),
          value: 50
        });
      }
      return descriptor;
    }
  });
  let failure = null;
  try {
    previewResourceTransition(actor, transition);
  } catch (error) {
    failure = error;
  }
  assert.equal(changed, true,
    'the final consumed transition descriptor must publish the earlier gain change');
  assert.equal(backing.gain, 50,
    'the source transition retains the caller-published gain update');
  assert.equal(failure?.code, 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID',
    'the preview rejects a transition whose earlier own-data operand changed');
  assert.equal(failure.reason, 'source_changed_during_snapshot');
  assert.equal(failure.field, 'gain');
  assert.deepEqual(actor, { resource: 40, resourceMax: 100, alive: true },
    'a rejected mixed transition snapshot must not change the actor');
}

// Captured formula operands use the same exact read set. A later max descriptor
// callback cannot mutate the already captured pre-gain value.
{
  const actor = { resource: 100, resourceMax: 100, alive: true };
  const backing = {
    before: 0,
    after: 25,
    max: 100,
    consumed_before_gain: true
  };
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  let changed = false;
  const formula = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'max' && !changed) {
        changed = true;
        nativeDefineProperty(target, 'before', {
          ...nativeGetOwnPropertyDescriptor(target, 'before'),
          value: 50
        });
      }
      return descriptor;
    }
  });
  const transition = { formula };
  let failure = null;
  try {
    previewResourceTransition(actor, transition);
  } catch (error) {
    failure = error;
  }
  assert.equal(changed, true,
    'the formula max descriptor trap must publish the earlier before-value change');
  assert.equal(backing.before, 50,
    'the caller-published pre-gain formula update remains visible');
  assert.equal(failure?.code, 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID',
    'a formula whose earlier operand changed must not be replayed from a stale snapshot');
  assert.equal(failure.reason, 'source_changed_during_snapshot');
  assert.equal(failure.field, 'formula.before');
  assert.deepEqual(actor, { resource: 100, resourceMax: 100, alive: true },
    'a rejected formula snapshot must not apply the resource transition');
}

// A Proxy has trap cannot hide an inherited resource alias and turn it into
// a zero default. Resource reads use own descriptors only; missing own state
// remains unknown without invoking either the getter or the trap.
{
  let hasCalls = 0;
  let getterCalls = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'resource', {
    configurable: true,
    get() { getterCalls += 1; return 50; }
  });
  const backing = Object.assign(Object.create(prototype), { resourceMax: 100 });
  const unit = new Proxy(backing, {
    has(target, key) {
      if (key === 'resource') {
        hasCalls += 1;
        return false;
      }
      return Reflect.has(target, key);
    }
  });
  const before = { resourceMax: backing.resourceMax };
  assert.throws(() => readAdvancedResource(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceFields.includes('resource'));
  assert.throws(() => applyAdvancedResourceAction(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceFields.includes('resource'));
  assert.equal(hasCalls, 0, 'resource reads never invoke a caller Proxy has trap');
  assert.equal(getterCalls, 0, 'inherited resource getters are never invoked');
  assert.deepEqual({ resourceMax: backing.resourceMax }, before,
    'failed reads/transitions preserve the source state');
}

// The same rule applies to missing maximum aliases. An inherited maximum is
// not promoted to the current actor capacity, even when a Proxy lies that
// the property does not exist.
{
  let hasCalls = 0;
  let getterCalls = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'advancedResourceMax', {
    configurable: true,
    get() { getterCalls += 1; return 80; }
  });
  const backing = Object.assign(Object.create(prototype), { resource: 25 });
  const unit = new Proxy(backing, {
    has(target, key) {
      if (key === 'advancedResourceMax') {
        hasCalls += 1;
        return false;
      }
      return Reflect.has(target, key);
    }
  });
  assert.throws(() => readAdvancedResource(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceMaxFields.includes('resourceMax'));
  assert.equal(hasCalls, 0, 'maximum alias reads never invoke a caller Proxy has trap');
  assert.equal(getterCalls, 0, 'inherited maximum getters are never invoked');
}

// R244 current-viewer actors preserve the original JSON wire type separately
// from their Number()-normalized display projection. Resource consumption must
// not accept a Boolean/string/array merely because its projection is numeric.
assert.deepEqual(readAdvancedResource({
  resource: 25,
  resourceMax: 100,
  sourceFieldStates: {
    advanced_resource: 'number_positive',
    advanced_resource_max: 'number_positive'
  }
}), { value: 25, max: 100, sourceKey: 'resource' });
for (const state of ['absent', 'null', 'undefined', 'empty_string', 'nonempty_string',
  'boolean_true', 'boolean_false', 'empty_array', 'nonempty_array', 'empty_object', 'nonempty_object']) {
  assert.throws(
    () => readAdvancedResource({
      resource: 25,
      resourceMax: 100,
      sourceFieldStates: {
        advanced_resource: state,
        advanced_resource_max: 'number_positive'
      }
    }),
    error => error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceFields.includes('resource')
  );
}
for (const state of ['absent', 'null', 'undefined', 'empty_string', 'nonempty_string',
  'number_zero', 'boolean_true', 'boolean_false', 'empty_array', 'nonempty_array', 'empty_object', 'nonempty_object']) {
  assert.throws(
    () => readAdvancedResource({
      resource: 25,
      resourceMax: 100,
      sourceFieldStates: {
        advanced_resource: 'number_positive',
        advanced_resource_max: state
      }
    }),
    error => error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceMaxFields.includes('resourceMax')
  );
}

// Runtime resource aliases must be own data observations. Accessors are
// rejected before their code can run, and inherited values cannot masquerade
// as current same-actor resource state.
{
  let getterReads = 0;
  const unit = { resourceMax: 100 };
  Object.defineProperty(unit, 'resource', {
    enumerable: true,
    get() { getterReads += 1; return 50; }
  });
  assert.throws(() => readAdvancedResource(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('resource'));
  assert.equal(getterReads, 0, 'resource getter is not invoked during read');
  assert.throws(() => applyAdvancedResourceAction(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('resource'));
  assert.equal(getterReads, 0, 'resource getter is not invoked during transition preflight');
}

{
  let getterReads = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'resource', {
    get() { getterReads += 1; return 50; }
  });
  const unit = Object.assign(Object.create(prototype), { resourceMax: 100 });
  assert.throws(() => readAdvancedResource(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('resource'));
  assert.equal(getterReads, 0, 'inherited resource getter is never invoked');
  assert.throws(() => applyAdvancedResourceAction(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('resource'));
  assert.equal(getterReads, 0, 'inherited resource getter is never invoked by transition preflight');
}

{
  const prototype = { advancedResourceMax: 100 };
  const unit = Object.assign(Object.create(prototype), { resource: 25 });
  assert.throws(() => readAdvancedResource(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceMaxFields.includes('resourceMax'));
}

{
  let getterReads = 0;
  const unit = { resource: 25, resourceMax: 100 };
  Object.defineProperty(unit, 'sourceFieldStates', {
    get() { getterReads += 1; return { advanced_resource: 'number_positive' }; }
  });
  assert.throws(() => readAdvancedResource(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('sourceFieldStates'));
  assert.equal(getterReads, 0, 'source provenance accessor is not invoked');
}

{
  let getterReads = 0;
  const states = {};
  Object.defineProperty(states, 'advanced_resource', {
    get() { getterReads += 1; return 'number_positive'; }
  });
  assert.throws(() => readAdvancedResource({
    resource: 25, resourceMax: 100, sourceFieldStates: states
  }), error => error.code === 'RESOURCE_STATE_UNKNOWN'
    && error.unknownFields.includes('sourceFieldStates.advanced_resource'));
  assert.equal(getterReads, 0, 'nested source-provenance accessor is not invoked');
}

{
  let descriptorReads = 0;
  const unit = new Proxy({ resource: 25, resourceMax: 100 }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'resource') {
        descriptorReads += 1;
        throw new Error('hostile resource descriptor trap');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(() => readAdvancedResource(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('resource'));
  assert.equal(descriptorReads, 1, 'descriptor trap failure is normalized without reading resource');
}

// The canonical maximum may need to be created when no maximum alias
// exists. A non-extensible actor must reject before changing its current meter.
{
  const unit = Object.preventExtensions({ resource: 50 });
  assert.throws(() => applyAdvancedResourceAction(unit, { max: 100 }), error =>
    error instanceof TypeError && /non-extensible record/.test(error.message));
  assert.equal(unit.resource, 50, 'non-extensible actor resource remains unchanged');
  assert.equal(Object.prototype.hasOwnProperty.call(unit, 'resourceMax'), false,
    'failed preflight does not create a partial canonical maximum');
}

// Every alias destination is preflighted before any meter is changed.
// A later read-only alias must not leave the canonical field partially updated.
{
  const unit = { resource: 50, resourceMax: 100 };
  Object.defineProperty(unit, 'advancedResource', {
    value: 50, enumerable: true, writable: false, configurable: false
  });
  assert.throws(() => applyAdvancedResourceAction(unit), error =>
    error instanceof TypeError && /advancedResource resource field is not writable/.test(error.message));
  assert.equal(unit.resource, 50, 'canonical resource remains unchanged when another alias is not writable');
  assert.equal(unit.resourceMax, 100, 'resource maximum remains unchanged on alias write preflight failure');
  assert.equal(unit.advancedResource, 50, 'read-only alias remains unchanged');
}

// Descriptor-backed aliases are captured once, revalidated by the
// three bounded read-set confirmation sweeps, and checked once after the
// full alias write set has committed.
{
  const descriptorReads = new Map();
  const backing = {
    resource: 50,
    advancedResource: 50,
    advanced_resource: 50,
    resourceMax: 100,
    resource_max: 100,
    advancedResourceMax: 100,
    advanced_resource_max: 100
  };
  const aliases = [
    'resource', 'advancedResource', 'advanced_resource',
    'resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max'
  ];
  const unit = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (aliases.includes(key)) {
        const reads = (descriptorReads.get(key) || 0) + 1;
        descriptorReads.set(key, reads);
        if (reads > 5) throw new Error('resource alias descriptor exceeded snapshot, confirmation and commit-read bounds');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const transition = applyAdvancedResourceAction(unit);
  assert.equal(transition.after, 75);
  for (const key of aliases) {
    assert.equal(backing[key], key.toLowerCase().includes('max') ? 100 : 75);
    assert.equal(descriptorReads.get(key), 5,
      key + ' descriptor is read once for capture, three times for bounded read-set confirmation, and once for commit verification');
  }
}

// A late alias write failure must roll back every earlier resource alias.
{
  const backing = {
    resource: 50,
    advancedResource: 50,
    advanced_resource: 50,
    resourceMax: 100,
    resource_max: 100,
    advancedResourceMax: 100,
    advanced_resource_max: 100
  };
  const aliases = [
    'resource', 'advancedResource', 'advanced_resource',
    'resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max'
  ];
  const before = {};
  for (const key of aliases) {
    Object.defineProperty(before, key, {
      value: Object.getOwnPropertyDescriptor(backing, key),
      enumerable: true,
      writable: true,
      configurable: true
    });
  }
  const writeFailure = new Error('injected late resource alias commit failure');
  let rejectedWrite = false;
  const unit = new Proxy(backing, {
    defineProperty(target, key, descriptor) {
      if (key === 'resource_max' && descriptor?.value === 100 && !rejectedWrite) {
        rejectedWrite = true;
        // A hostile trap may mutate the target before rejecting the commit.
        Reflect.defineProperty(target, key, { ...descriptor, value: 99 });
        throw writeFailure;
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  assert.throws(() => applyAdvancedResourceAction(unit), error =>
    error?.code === 'RESOURCE_TRANSITION_COMMIT_FAILED'
      && error.field === 'resource_max'
      && error.cause === writeFailure,
  'a late maximum-alias write failure must surface a typed commit error after rollback');
  assert.equal(rejectedWrite, true, 'the failure must occur after the canonical resource write');
  for (const key of aliases) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(backing, key), before[key],
      key + ' descriptor is restored exactly after a later alias write fails');
  }
}

// A missing maximum may be materialized on successful settlement when
// the caller supplies the explicit validated cap. The new descriptor is part
// of the same verified commit as the current resource value.
{
  const backing = { resource: 50 };
  const descriptorReads = { resource: 0, resourceMax: 0 };
  const unit = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (Object.hasOwn(descriptorReads, key)) descriptorReads[key] += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const transition = applyAdvancedResourceAction(unit, { max: 100 });
  assert.equal(transition.after, 75);
  assert.deepEqual(Object.getOwnPropertyDescriptor(backing, 'resource'), {
    value: 75, writable: true, enumerable: true, configurable: true
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(backing, 'resourceMax'), {
    value: 100, writable: true, enumerable: true, configurable: true
  });
  assert.deepEqual(descriptorReads, { resource: 5, resourceMax: 5 },
    'each existing or newly created alias is captured once, confirmed in three bounded read-set sweeps, and verified after commit');
}

// A Proxy may acknowledge creation of a missing canonical maximum
// without applying it. The post-commit descriptor sweep must detect the
// absent alias and roll back the earlier current-resource write.
{
  const backing = { resource: 50 };
  let noOpAcknowledged = false;
  const unit = new Proxy(backing, {
    defineProperty(target, key, descriptor) {
      if (key === 'resourceMax' && descriptor?.value === 100) {
        noOpAcknowledged = true;
        return true;
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  assert.throws(() => applyAdvancedResourceAction(unit, { max: 100 }), error =>
    error?.code === 'RESOURCE_TRANSITION_COMMIT_FAILED'
      && error.field === 'resourceMax',
  'a successful no-op alias-creation acknowledgement must not be reported as an applied transition');
  assert.equal(noOpAcknowledged, true);
  assert.equal(backing.resource, 50,
    'the canonical resource write is rolled back after the missing maximum alias is detected');
  assert.equal(Object.hasOwn(backing, 'resourceMax'), false,
    'the uncreated maximum alias remains absent after rollback');
}

// If the rollback itself is acknowledged without restoring the target, the
// transition must report that stronger failure and preserve the commit error.
{
  const backing = { resource: 50, advancedResource: 50, resourceMax: 100 };
  const writeFailure = new Error('injected second-alias failure');
  let restoreAcknowledgedWithoutWrite = false;
  const unit = new Proxy(backing, {
    defineProperty(target, key, descriptor) {
      if (key === 'advancedResource' && descriptor?.value === 75) throw writeFailure;
      if (key === 'resource' && descriptor?.value === 50 && target.resource === 75) {
        restoreAcknowledgedWithoutWrite = true;
        return true;
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  assert.throws(() => applyAdvancedResourceAction(unit), error =>
    error?.code === 'RESOURCE_TRANSITION_ROLLBACK_FAILED'
      && error.field === 'resource'
      && error.cause?.code === 'RESOURCE_TRANSITION_COMMIT_FAILED'
      && error.cause?.field === 'advancedResource'
      && error.cause?.cause === writeFailure,
  'an unverifiable resource rollback must be explicit and retain the commit failure as cause');
  assert.equal(restoreAcknowledgedWithoutWrite, true);
  assert.equal(backing.resource, 75,
    'the deliberately failed restore leaves the original descriptor visibly unrecovered');
}


 
// A resource Proxy can poison Error.prototype.code during the first write and
// then reject a later alias. Commit diagnostics must bypass the inherited
// setter so the rollback still completes and the typed cause is preserved.
{
  const NativeError = Error;
  const nativeDefineProperty = Object.defineProperty;
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDeleteProperty = Reflect.deleteProperty;
  const originalCodeDescriptor = nativeGetOwnPropertyDescriptor(NativeError.prototype, 'code');
  const backing = { resource: 50, advancedResource: 50, resourceMax: 100 };
  const writeFailure = new NativeError('injected alias failure after prototype poison');
  let setterCalls = 0;
  let poisonInstalled = false;
  let failure = null;
  const unit = new Proxy(backing, {
    defineProperty(target, key, descriptor) {
      if (key === 'resource' && descriptor?.value === 75 && !poisonInstalled) {
        poisonInstalled = true;
        nativeDefineProperty(NativeError.prototype, 'code', {
          configurable: true,
          set() {
            setterCalls += 1;
            throw new NativeError('poisoned Error.prototype.code setter');
          }
        });
      }
      if (key === 'advancedResource' && descriptor?.value === 75) throw writeFailure;
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  try {
    applyAdvancedResourceAction(unit);
  } catch (error) {
    failure = error;
  } finally {
    if (originalCodeDescriptor) {
      nativeDefineProperty(NativeError.prototype, 'code', originalCodeDescriptor);
    } else {
      nativeDeleteProperty(NativeError.prototype, 'code');
    }
  }
  assert.ok(failure instanceof NativeError,
    'resource commit failure retains the module-captured Error constructor');
  assert.equal(failure.code, 'RESOURCE_TRANSITION_COMMIT_FAILED',
    'commit diagnostics use an own data code instead of the poisoned inherited setter');
  assert.equal(failure.field, 'advancedResource');
  assert.strictEqual(failure.cause, writeFailure);
  assert.equal(poisonInstalled, true);
  assert.equal(setterCalls, 0, 'resource commit errors never dispatch through Error.prototype.code');
  assert.equal(backing.resource, 50, 'prototype poisoning does not interrupt resource rollback');
  assert.equal(backing.advancedResource, 50, 'the failed alias retains its original value');
  assert.deepEqual(nativeGetOwnPropertyDescriptor(NativeError.prototype, 'code'), originalCodeDescriptor,
    'the exact original Error.prototype.code descriptor is restored');
}


{
  const { previewInquisitorZealOwnerTurnGain } = require('../src/core/advanced_resource.js');
  const valid = {
    resource: 25,
    resourceMax: 100,
    advancedResourceName: 'Zeal',
    advanced_resource_name: 'Zeal'
  };
  const validBefore = structuredClone(valid);
  const preview = previewInquisitorZealOwnerTurnGain(valid);
  assert.equal(preview.resource, 'Zeal');
  assert.equal(preview.before, 25);
  assert.equal(preview.after, 50);
  assert.deepEqual(valid, validBefore,
    'the shared identity reader preserves the non-mutating owner-turn preview');

  const nullAlias = {
    resource: 25,
    resourceMax: 100,
    advancedResourceName: 'Zeal',
    advanced_resource_name: null
  };
  const nullAliasBefore = structuredClone(nullAlias);
  assert.throws(() => previewInquisitorZealOwnerTurnGain(nullAlias), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('advanced_resource_name'),
  'a null own alias cannot be discarded in favour of the other Zeal alias');
  assert.deepEqual(nullAlias, nullAliasBefore,
    'a rejected null resource identity leaves the owner-turn actor unchanged');

  const conflictingAliases = {
    resource: 25,
    resourceMax: 100,
    advancedResourceName: 'Zeal',
    advanced_resource_name: 'Rage'
  };
  const conflictingBefore = structuredClone(conflictingAliases);
  assert.throws(() => previewInquisitorZealOwnerTurnGain(conflictingAliases), error =>
    error.code === 'RESOURCE_STATE_ALIAS_CONFLICT'
      && error.resourceNameFields.advancedResourceName === 'Zeal'
      && error.resourceNameFields.advanced_resource_name === 'Rage',
  'owner-turn identity cannot select one conflicting resource alias by precedence');
  assert.deepEqual(conflictingAliases, conflictingBefore,
    'a rejected resource identity conflict leaves the owner-turn actor unchanged');

  // The resource identity and numeric meter are one logical input. A later
  // resource descriptor callback must not change the name after the identity
  // helper returns but before the owner-turn preview finishes its read.
  const backing = {
    resource: 25,
    resourceMax: 100,
    advancedResourceName: 'Zeal'
  };
  let changedIdentity = false;
  const aliased = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'resource' && !changedIdentity) {
        changedIdentity = true;
        Reflect.defineProperty(target, 'advancedResourceName', {
          ...Reflect.getOwnPropertyDescriptor(target, 'advancedResourceName'),
          value: 'Rage'
        });
      }
      return descriptor;
    }
  });
  assert.throws(() => previewInquisitorZealOwnerTurnGain(aliased), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('advancedResourceName'),
  'a resource meter callback cannot change the Zeal identity after its first read');
  assert.equal(changedIdentity, true,
    'the numeric resource descriptor callback must run in the regression');
  assert.equal(backing.resource, 25,
    'a changed resource identity prevents an owner-turn transition');
}

{
  let getterReads = 0;
  const unit = { resource: 25, resourceMax: 100 };
  Object.defineProperty(unit, 'advancedResourceName', {
    get() { getterReads += 1; return 'Zeal'; }
  });
  const { previewInquisitorZealOwnerTurnGain } = require('../src/core/advanced_resource.js');
  assert.throws(() => previewInquisitorZealOwnerTurnGain(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('advancedResourceName'));
  assert.equal(getterReads, 0, 'owner-turn resource-name accessor is not invoked');
}


// The value thrown by a Proxy-backed write is untrusted too. Reading its
// `code` property through [[Get]] or a hostile descriptor trap must not skip
// rollback or replace the original thrown value in the commit diagnostic.
{
  const backing = { resource: 50, advancedResource: 50, resourceMax: 100 };
  const writeFailure = new Error('injected failure with hostile diagnostic proxy');
  let codeGetterCalls = 0;
  let codeDescriptorCalls = 0;
  const hostileCause = new Proxy(writeFailure, {
    get(target, key, receiver) {
      if (key === 'code') {
        codeGetterCalls += 1;
        throw new Error('hostile cause code getter');
      }
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'code') {
        codeDescriptorCalls += 1;
        throw new Error('hostile cause code descriptor');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const unit = new Proxy(backing, {
    defineProperty(target, key, descriptor) {
      if (key === 'advancedResource' && descriptor?.value === 75) throw hostileCause;
      return Reflect.defineProperty(target, key, descriptor);
    }
  });

  assert.throws(() => applyAdvancedResourceAction(unit), error =>
    error?.code === 'RESOURCE_TRANSITION_COMMIT_FAILED'
      && error.field === 'advancedResource'
      && error.cause === hostileCause
      && error.causeCode === null,
  'hostile thrown-value diagnostics must not interrupt resource rollback');
  assert.equal(codeGetterCalls, 0,
    'commit and rollback diagnostics never invoke a thrown value code getter');
  assert.equal(codeDescriptorCalls, 1,
    'commit diagnostics inspect an own data code descriptor once and tolerate reflection failure');
  assert.equal(backing.resource, 50,
    'the canonical resource alias is restored after a hostile thrown value');
  assert.equal(backing.advancedResource, 50,
    'the failing resource alias retains its original descriptor');
}

// A caller-thrown Proxy may spoof the public commit error code. Its
// descriptor is diagnostic data only; provenance must come from the
// module-private brand, and the external Proxy is always wrapped.
{
  const backing = { resource: 50, advancedResource: 50, resourceMax: 100 };
  const hostileWriteError = new Error('caller supplied a spoofed commit code');
  let codeGetterCalls = 0;
  let codeDescriptorCalls = 0;
  const hostileCause = new Proxy(hostileWriteError, {
    get(target, key, receiver) {
      if (key === 'code') {
        codeGetterCalls += 1;
        throw new Error('spoofed cause code getter must never run');
      }
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'code') {
        codeDescriptorCalls += 1;
        return {
          value: 'RESOURCE_TRANSITION_COMMIT_FAILED',
          configurable: true,
          enumerable: true,
          writable: true
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const unit = new Proxy(backing, {
    defineProperty(target, key, descriptor) {
      if (key === 'advancedResource' && descriptor?.value === 75) throw hostileCause;
      return Reflect.defineProperty(target, key, descriptor);
    }
  });

  let failure;
  try { applyAdvancedResourceAction(unit); } catch (error) { failure = error; }
  assert.ok(failure instanceof Error,
    'a caller-thrown Proxy is wrapped in a module-created Error');
  assert.notStrictEqual(failure, hostileCause,
    'a spoofed public code never grants internal error provenance');
  assert.equal(failure.code, 'RESOURCE_TRANSITION_COMMIT_FAILED');
  assert.equal(failure.field, 'advancedResource');
  assert.strictEqual(failure.cause, hostileCause,
    'the exact caller-thrown object remains available as the cause');
  assert.equal(failure.causeCode, 'RESOURCE_TRANSITION_COMMIT_FAILED',
    'the spoofed descriptor may be retained as diagnostic metadata only');
  assert.equal(codeGetterCalls, 0,
    'provenance classification never reads the caller Proxy code getter');
  assert.equal(codeDescriptorCalls, 1,
    'the external cause code is inspected once for metadata only');
  assert.equal(backing.resource, 50);
  assert.equal(backing.advancedResource, 50);
  assert.equal(backing.resourceMax, 100);
}

// The same spoofed code cannot interrupt rollback-failure reporting. A no-op
// restore is deliberately rejected, and the resulting error uses the locally
// known commit code rather than reading code from the caller's Proxy.
{
  const backing = { resource: 50, advancedResource: 50, resourceMax: 100 };
  const hostileWriteError = new Error('caller supplied a spoofed commit code');
  let codeGetterCalls = 0;
  let codeDescriptorCalls = 0;
  let restoreAcknowledgedWithoutWrite = false;
  const hostileCause = new Proxy(hostileWriteError, {
    get(target, key, receiver) {
      if (key === 'code') {
        codeGetterCalls += 1;
        throw new Error('spoofed cause code getter must never run');
      }
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'code') {
        codeDescriptorCalls += 1;
        return {
          value: 'RESOURCE_TRANSITION_COMMIT_FAILED',
          configurable: true,
          enumerable: true,
          writable: true
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const unit = new Proxy(backing, {
    defineProperty(target, key, descriptor) {
      if (key === 'advancedResource' && descriptor?.value === 75) throw hostileCause;
      if (key === 'resource' && descriptor?.value === 50 && target.resource === 75) {
        restoreAcknowledgedWithoutWrite = true;
        return true;
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });

  assert.throws(() => applyAdvancedResourceAction(unit), error =>
    error?.code === 'RESOURCE_TRANSITION_ROLLBACK_FAILED'
      && error.field === 'resource'
      && error.cause?.code === 'RESOURCE_TRANSITION_COMMIT_FAILED'
      && error.cause?.cause === hostileCause
      && error.cause?.causeCode === 'RESOURCE_TRANSITION_COMMIT_FAILED'
      && error.causeCode === 'RESOURCE_TRANSITION_COMMIT_FAILED',
  'rollback failure is locally typed even when the original Proxy spoofs the commit code');
  assert.equal(restoreAcknowledgedWithoutWrite, true);
  assert.equal(codeGetterCalls, 0,
    'rollback diagnostics never invoke the spoofed Proxy code getter');
  assert.equal(codeDescriptorCalls, 1,
    'rollback diagnostics reuse the single captured external cause code');
  assert.equal(backing.resource, 75,
    'the no-op restore remains visible as the intentional rollback-failed condition');
  assert.equal(backing.advancedResource, 50);
  assert.equal(backing.resourceMax, 100);
}

// A Proxy can throw a nullish value. The typed commit failure still
// retains that exact thrown value as an own cause field while restoring state.
{
  const backing = { resource: 50, advancedResource: 50, resourceMax: 100 };
  const unit = new Proxy(backing, {
    defineProperty(target, key, descriptor) {
      if (key === 'advancedResource' && descriptor?.value === 75) throw undefined;
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  assert.throws(() => applyAdvancedResourceAction(unit), error =>
    error?.code === 'RESOURCE_TRANSITION_COMMIT_FAILED'
      && error.field === 'advancedResource'
      && Object.hasOwn(error, 'cause')
      && error.cause === undefined
      && Object.hasOwn(error, 'causeCode')
      && error.causeCode === null,
  'nullish thrown values remain explicit in typed resource commit diagnostics');
  assert.equal(backing.resource, 50,
    'a nullish thrown value still triggers exact resource rollback');
  assert.equal(backing.advancedResource, 50,
    'the failing alias remains at its original value');
}

// A source descriptor trap can mutate the shared page realm before the
// resource reader finishes. Alias normalization must not dispatch through
// Array methods or inherited numeric setters after that boundary.
{
  const methods = ['map', 'filter', 'some', 'find', 'push', 'includes'];
  const originalMethods = {};
  const calls = { map: 0, filter: 0, some: 0, find: 0, push: 0, includes: 0 };
  for (let index = 0; index < methods.length; index += 1) {
    const method = methods[index];
    originalMethods[method] = Object.getOwnPropertyDescriptor(Array.prototype, method);
  }
  const originalZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  let setterCalls = 0;
  let trapCalls = 0;
  let result;
  let failure = null;
  const backing = { resource: 25, resourceMax: 100 };
  const unit = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'sourceFieldStates') {
        trapCalls += 1;
        for (let index = 0; index < methods.length; index += 1) {
          const method = methods[index];
          Object.defineProperty(Array.prototype, method, {
            configurable: true,
            enumerable: false,
            writable: true,
            value() {
              calls[method] += 1;
              return Reflect.apply(originalMethods[method].value, this, arguments);
            }
          });
        }
        Object.defineProperty(Array.prototype, '0', {
          configurable: true,
          enumerable: false,
          get() { return undefined; },
          set() { setterCalls += 1; }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    result = readAdvancedResource(unit);
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < methods.length; index += 1) {
      const method = methods[index];
      Object.defineProperty(Array.prototype, method, originalMethods[method]);
    }
    if (originalZero) Object.defineProperty(Array.prototype, '0', originalZero);
    else delete Array.prototype[0];
  }
  assert.equal(failure, null, 'resource alias read survives a same-realm descriptor trap');
  assert.deepEqual(result, { value: 25, max: 100, sourceKey: 'resource' });
  assert.equal(trapCalls, 4,
    'source provenance descriptor is captured once and revalidated in three bounded read-set sweeps');
  assert.deepEqual(calls, { map: 0, filter: 0, some: 0, find: 0, push: 0, includes: 0 },
    'resource alias read must not invoke page-owned Array methods after source snapshot');
  assert.equal(setterCalls, 0, 'resource alias scratch arrays use own numeric data properties');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalZero,
    'exact original Array.prototype[0] descriptor is restored');
  for (let index = 0; index < methods.length; index += 1) {
    const method = methods[index];
    assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, method), originalMethods[method],
      method + ' descriptor is restored exactly');
  }
}


// Resource source validation must use the module-captured Array brand
// predicate after a sourceFieldStates descriptor trap. Otherwise a hostile
// page can make a plain state record masquerade as an Array and bypass the
// allowed JSON-number source-state check.
{
  const originalArrayIsArray = Object.getOwnPropertyDescriptor(Array, 'isArray');
  assert.ok(originalArrayIsArray && typeof originalArrayIsArray.value === 'function');
  let poisoned = false;
  let failure = null;
  const backing = {
    resource: 25,
    resourceMax: 100,
    sourceFieldStates: { advanced_resource: 'string' }
  };
  const unit = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'sourceFieldStates' && !poisoned) {
        poisoned = true;
        Object.defineProperty(Array, 'isArray', {
          value() { return true; },
          writable: originalArrayIsArray.writable,
          enumerable: originalArrayIsArray.enumerable,
          configurable: originalArrayIsArray.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    readAdvancedResource(unit);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Array, 'isArray', originalArrayIsArray);
  }
  assert.equal(poisoned, true,
    'the source descriptor trap must poison Array.isArray after module initialization');
  assert.ok(failure, 'an invalid resource source-state tag must still be rejected');
  assert.equal(failure.code, 'RESOURCE_STATE_UNKNOWN');
  assert.deepEqual(failure.unknownFields, ['resource']);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array, 'isArray'), originalArrayIsArray,
    'the exact original Array.isArray descriptor is restored');
}

// Numeric validation happens after own descriptor inspection. Capture the
// finite predicate before that trap so Infinity cannot become a source value
// or a maximum merely because the page replaces Number.isFinite.
{
  const originalIsFinite = Object.getOwnPropertyDescriptor(Number, 'isFinite');
  assert.ok(originalIsFinite && typeof originalIsFinite.value === 'function');
  let poisoned = false;
  let failure = null;
  const backing = { resource: Infinity, resourceMax: Infinity };
  const unit = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'sourceFieldStates' && !poisoned) {
        poisoned = true;
        Object.defineProperty(Number, 'isFinite', {
          value() { return true; },
          writable: originalIsFinite.writable,
          enumerable: originalIsFinite.enumerable,
          configurable: originalIsFinite.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    readAdvancedResource(unit);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Number, 'isFinite', originalIsFinite);
  }
  assert.equal(poisoned, true,
    'the source descriptor trap must poison Number.isFinite after module initialization');
  assert.ok(failure, 'non-finite resource and maximum aliases must not produce a state');
  assert.ok(failure instanceof TypeError);
  assert.match(failure.message, /finite nonnegative number/);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isFinite'), originalIsFinite,
    'the exact original Number.isFinite descriptor is restored');
}

// A resource descriptor trap can replace the shared page String binding
// before local alias arrays are populated. Scratch-array writes must not
// dispatch through that mutable binding after the source snapshot boundary.
{
  const originalString = Object.getOwnPropertyDescriptor(globalThis, 'String');
  assert.ok(originalString && typeof originalString.value === 'function');
  let poisoned = false;
  let poisonedCalls = 0;
  let result;
  let failure = null;
  const backing = {
    resource: 25,
    resourceMax: 100,
    sourceFieldStates: {
      advanced_resource: 'number_positive',
      advanced_resource_max: 'number_positive'
    }
  };
  const unit = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'sourceFieldStates' && !poisoned) {
        poisoned = true;
        Object.defineProperty(globalThis, 'String', {
          value() {
            poisonedCalls += 1;
            throw new Error('poisoned page String binding');
          },
          writable: originalString.writable,
          enumerable: originalString.enumerable,
          configurable: originalString.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    result = readAdvancedResource(unit);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(globalThis, 'String', originalString);
  }
  assert.equal(poisoned, true,
    'the resource source descriptor trap must poison String after module initialization');
  assert.equal(failure, null,
    'resource alias normalization must finish after the source descriptor trap');
  assert.deepEqual(result, { value: 25, max: 100, sourceKey: 'resource' });
  assert.equal(poisonedCalls, 0,
    'resource scratch-array index writes must not call the poisoned global String');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'String'), originalString,
    'the exact original global String descriptor is restored');
}

// Resource identity is an own-data contract just like the numeric meter.
// Aliases may be present singly or agree together, but they cannot be guessed
// from inherited, null, accessor-backed or conflicting state.
// Resource identity and its numeric meter must be one observation. A Proxy
// cannot swap Oath for Rage while the numeric resource descriptor is read.
{
  const unit = {
    advancedResourceName: 'Oath',
    advanced_resource_name: 'Oath',
    resource: 25,
    resourceMax: 100,
    sourceFieldStates: {
      advanced_resource: 'number_positive',
      advanced_resource_max: 'number_positive'
    }
  };
  assert.deepEqual(readAdvancedResourceNameAndState(unit), {
    name: 'Oath', value: 25, max: 100, sourceKey: 'resource'
  });
}
{
  const backing = {
    advancedResourceName: 'Oath',
    resource: 25,
    resourceMax: 100,
    sourceFieldStates: {
      advanced_resource: 'number_positive',
      advanced_resource_max: 'number_positive'
    }
  };
  let changedIdentity = false;
  const unit = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'resource' && !changedIdentity) {
        changedIdentity = true;
        Reflect.defineProperty(target, 'advancedResourceName', {
          ...Reflect.getOwnPropertyDescriptor(target, 'advancedResourceName'),
          value: 'Rage'
        });
      }
      return descriptor;
    }
  });
  assert.throws(() => readAdvancedResourceNameAndState(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('advancedResourceName'),
  'the combined resource snapshot rejects identity changes during numeric-meter inspection');
  assert.equal(changedIdentity, true,
    'the resource descriptor trap must run in the combined-snapshot regression');
  assert.equal(backing.resource, 25,
    'rejecting a changed identity must not mutate the numeric meter');
}

assert.equal(readAdvancedResourceName({ advancedResourceName: 'Focus' }), 'Focus');
assert.equal(readAdvancedResourceName({ advanced_resource_name: 'Focus' }), 'Focus');
assert.equal(readAdvancedResourceName({
  advancedResourceName: 'Focus',
  advanced_resource_name: 'Focus'
}), 'Focus');

assert.throws(
  () => readAdvancedResourceName({}),
  error => error.code === 'RESOURCE_STATE_UNKNOWN'
    && error.unknownFields.includes('advancedResourceName')
);
assert.throws(
  () => readAdvancedResourceName({
    advancedResourceName: 'Focus',
    advanced_resource_name: null
  }),
  error => error.code === 'RESOURCE_STATE_UNKNOWN'
    && error.unknownFields.includes('advanced_resource_name')
);
assert.throws(
  () => readAdvancedResourceName({
    advancedResourceName: 'Focus',
    advanced_resource_name: 'Rage'
  }),
  error => error.code === 'RESOURCE_STATE_ALIAS_CONFLICT'
    && error.resourceNameFields.advancedResourceName === 'Focus'
    && error.resourceNameFields.advanced_resource_name === 'Rage'
);
assert.throws(
  () => readAdvancedResourceName({ advancedResourceName: '   ' }),
  error => error.code === 'RESOURCE_STATE_INVALID'
    && error.invalidFields.includes('advancedResourceName')
);
{
  let getterReads = 0;
  const unit = {};
  Object.defineProperty(unit, 'advancedResourceName', {
    enumerable: true,
    get() {
      getterReads += 1;
      return 'Focus';
    }
  });
  assert.throws(() => readAdvancedResourceName(unit), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('advancedResourceName'));
  assert.equal(getterReads, 0, 'resource identity accessors are never invoked');
}
{
  const inherited = Object.create({ advancedResourceName: 'Focus' });
  assert.throws(() => readAdvancedResourceName(inherited), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownFields.includes('advancedResourceName'));
}

{
  const field = 'advancedResourceName';
  const original = Object.getOwnPropertyDescriptor(Object.prototype, field);
  let inheritedSetterCalls = 0;
  Object.defineProperty(Object.prototype, field, {
    configurable: true,
    set() {
      inheritedSetterCalls += 1;
      throw new Error('resource identity diagnostics must not use Object.prototype setters');
    }
  });
  try {
    assert.throws(
      () => readAdvancedResourceName({
        advancedResourceName: 'Focus',
        advanced_resource_name: 'Rage'
      }),
      error => error.code === 'RESOURCE_STATE_ALIAS_CONFLICT',
      'conflicting alias diagnostics remain available with a poisoned prototype setter'
    );
  } finally {
    if (original) Object.defineProperty(Object.prototype, field, original);
    else delete Object.prototype[field];
  }
  assert.equal(inheritedSetterCalls, 0,
    'resource identity diagnostic maps must have null prototypes');
}

console.log('advanced-resource alias, identity and source-wire-type consistency guard passed');
