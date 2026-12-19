'use strict';

// Runs the maintained R824 actor-state × response-policy rollout grid inside
// each mechanics world, then delegates candidate union/presence handling to
// LiveHypothesis. This module never creates a live action or assigns scenario
// likelihoods. R824 supplies the exact terminal and same-actor continuation
// receipts for every scored root candidate.
const LiveHypothesis = __require('src/strategy/live_hypothesis_decision.js');
const Ensemble = __require('src/strategy/opponent_policy_ensemble.js');
const Runner = __require('src/strategy/strategic_counterfactual_runner.js');
const NativeActionCatalog = __require('src/actions/native_action_catalog.js');

// The R824 consumer crosses caller-owned Proxy descriptor traps while
// detaching world/context data. A same-realm caller can mutate built-in
// methods from those traps; fail closed before any post-snapshot Array,
// Map/Set, reflection, numeric or serialization operation can observe them.
const R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS = Object.getOwnPropertyDescriptors;
const R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const R824_CAPTURED_OBJECT_CREATE = Object.create;
const R824_CAPTURED_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const R824_CAPTURED_REFLECT_OWN_KEYS = Reflect.ownKeys;
const R824_CAPTURED_ARRAY_IS_ARRAY = Array.isArray;
const R824_CAPTURED_ARRAY = Array;
const R824_CAPTURED_REFLECT_APPLY = Reflect.apply;
const R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const R824_CAPTURED_MAP = Map;
const R824_CAPTURED_SET = Set;

// Array/Map/Set iterator objects have separate mutable prototypes. Guard
// their next methods as well as the collection prototypes: changing an
// iterator prototype does not change Array.prototype[Symbol.iterator] or
// Map/Set.prototype descriptors.
const R824_ARRAY_ITERATOR_PROTOTYPE = R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF(
  R824_CAPTURED_REFLECT_APPLY(R824_CAPTURED_ARRAY.prototype[Symbol.iterator], [], [])
);
const R824_MAP_ITERATOR_PROTOTYPE = R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF(
  R824_CAPTURED_REFLECT_APPLY(
    R824_CAPTURED_MAP.prototype.entries, new R824_CAPTURED_MAP(), []
  )
);
const R824_SET_ITERATOR_PROTOTYPE = R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF(
  R824_CAPTURED_REFLECT_APPLY(
    R824_CAPTURED_SET.prototype.values, new R824_CAPTURED_SET(), []
  )
);
const R824_ITERATOR_BASE_PROTOTYPE =
  R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF(R824_ARRAY_ITERATOR_PROTOTYPE);
const R824_CAPTURED_OBJECT_IS = Object.is;
const R824_INTRINSIC_GLOBAL = globalThis;
const R824_CAPTURED_ERROR = Error;
const R824_CAPTURED_TYPE_ERROR = TypeError;
const R824_CAPTURED_RANGE_ERROR = RangeError;
const R824_CAPTURED_STRING = String;

function r824CaptureOwnDescriptorSet(target, label) {
  const prototype = R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF(target);
  const keys = R824_CAPTURED_REFLECT_OWN_KEYS(target);
  const descriptors = new R824_CAPTURED_ARRAY(keys.length);
  for (let index = 0; index < keys.length; index += 1) {
    R824_CAPTURED_OBJECT_DEFINE_PROPERTY(descriptors, `${index}`, {
      value: R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, keys[index]),
      enumerable: true, configurable: true, writable: true
    });
  }
  return { target, prototype, keys, descriptors, label };
}

const R824_GUARDED_PROTOTYPES = [
  Object.prototype, Array.prototype,
  R824_ARRAY_ITERATOR_PROTOTYPE, R824_MAP_ITERATOR_PROTOTYPE,
  R824_SET_ITERATOR_PROTOTYPE, R824_ITERATOR_BASE_PROTOTYPE,
  String.prototype, RegExp.prototype,
  Function.prototype, Map.prototype, Set.prototype,
  Date.prototype, Promise.prototype, WeakMap.prototype, WeakSet.prototype,
  Error.prototype, TypeError.prototype, RangeError.prototype
];
const R824_GUARDED_CONSTRUCTORS = [
  Object, Array, String, RegExp, Function, Number, Map, Set,
  Date, Promise, WeakMap, WeakSet, Math, JSON, Reflect, Symbol,
  Error, TypeError, RangeError
];
const R824_GUARDED_GLOBAL_BINDING_NAMES = [
  'Object', 'Array', 'String', 'RegExp', 'Function', 'Number',
  'Map', 'Set', 'Date', 'Promise', 'WeakMap', 'WeakSet', 'Math', 'JSON', 'Reflect', 'Symbol',
  'Error', 'TypeError', 'RangeError', 'structuredClone'
];
const R824_GUARDED_PROTOTYPE_SNAPSHOTS = new R824_CAPTURED_ARRAY(R824_GUARDED_PROTOTYPES.length);
for (let index = 0; index < R824_GUARDED_PROTOTYPES.length; index += 1) {
  R824_CAPTURED_OBJECT_DEFINE_PROPERTY(R824_GUARDED_PROTOTYPE_SNAPSHOTS, `${index}`, {
    value: r824CaptureOwnDescriptorSet(R824_GUARDED_PROTOTYPES[index], 'prototype[' + index + ']'),
    enumerable: true, configurable: true, writable: true
  });
}
const R824_GUARDED_CONSTRUCTOR_SNAPSHOTS = new R824_CAPTURED_ARRAY(R824_GUARDED_CONSTRUCTORS.length);
for (let index = 0; index < R824_GUARDED_CONSTRUCTORS.length; index += 1) {
  R824_CAPTURED_OBJECT_DEFINE_PROPERTY(R824_GUARDED_CONSTRUCTOR_SNAPSHOTS, `${index}`, {
    value: r824CaptureOwnDescriptorSet(R824_GUARDED_CONSTRUCTORS[index], 'constructor[' + R824_GUARDED_GLOBAL_BINDING_NAMES[index] + ']'),
    enumerable: true, configurable: true, writable: true
  });
}
const R824_GUARDED_GLOBAL_DESCRIPTORS = new R824_CAPTURED_ARRAY(R824_GUARDED_GLOBAL_BINDING_NAMES.length);
for (let index = 0; index < R824_GUARDED_GLOBAL_BINDING_NAMES.length; index += 1) {
  R824_CAPTURED_OBJECT_DEFINE_PROPERTY(R824_GUARDED_GLOBAL_DESCRIPTORS, `${index}`, {
    value: R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
      R824_INTRINSIC_GLOBAL, R824_GUARDED_GLOBAL_BINDING_NAMES[index]
    ),
    enumerable: true, configurable: true, writable: true
  });
}

function r824SameOwnDescriptor(left, right) {
  if (!left || !right
      || left.configurable !== right.configurable
      || left.enumerable !== right.enumerable) return false;
  const leftIsData = R824_CAPTURED_REFLECT_APPLY(
    R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, left, ['value']
  );
  const rightIsData = R824_CAPTURED_REFLECT_APPLY(
    R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, right, ['value']
  );
  if (leftIsData !== rightIsData) return false;
  if (leftIsData) return R824_CAPTURED_OBJECT_IS(left.value, right.value)
    && left.writable === right.writable;
  return left.get === right.get && left.set === right.set;
}

function r824DescriptorSetMismatch(snapshot) {
  if (R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF(snapshot.target) !== snapshot.prototype) {
    return 'prototype-chain';
  }
  const currentKeys = R824_CAPTURED_REFLECT_OWN_KEYS(snapshot.target);
  if (currentKeys.length !== snapshot.keys.length) return 'own-key-count';
  for (let index = 0; index < snapshot.keys.length; index += 1) {
    const key = snapshot.keys[index];
    let present = false;
    for (let currentIndex = 0; currentIndex < currentKeys.length; currentIndex += 1) {
      if (currentKeys[currentIndex] === key) { present = true; break; }
    }
    if (!present) return R824_CAPTURED_STRING(key) + ':missing';
    const current = R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(snapshot.target, key);
    if (!r824SameOwnDescriptor(current, snapshot.descriptors[index])) return R824_CAPTURED_STRING(key);
  }
  return null;
}


function assertR824CallerIntrinsicsIntact() {
  for (let index = 0; index < R824_GUARDED_PROTOTYPE_SNAPSHOTS.length; index += 1) {
    const mismatch = r824DescriptorSetMismatch(R824_GUARDED_PROTOTYPE_SNAPSHOTS[index]);
    if (mismatch !== null) {
      fail('STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
        'a caller Proxy trap changed ' + R824_GUARDED_PROTOTYPE_SNAPSHOTS[index].label
          + '.' + mismatch + ' during R824 input snapshotting');
    }
  }
  for (let index = 0; index < R824_GUARDED_CONSTRUCTOR_SNAPSHOTS.length; index += 1) {
    const mismatch = r824DescriptorSetMismatch(R824_GUARDED_CONSTRUCTOR_SNAPSHOTS[index]);
    if (mismatch !== null) {
      fail('STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
        'a caller Proxy trap changed ' + R824_GUARDED_CONSTRUCTOR_SNAPSHOTS[index].label
          + '.' + mismatch + ' during R824 input snapshotting');
    }
  }
  for (let index = 0; index < R824_GUARDED_GLOBAL_BINDING_NAMES.length; index += 1) {
    const name = R824_GUARDED_GLOBAL_BINDING_NAMES[index];
    const current = R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(R824_INTRINSIC_GLOBAL, name);
    if (!r824SameOwnDescriptor(current, R824_GUARDED_GLOBAL_DESCRIPTORS[index])) {
      fail('STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
        'a caller Proxy trap replaced the global ' + name + ' binding during R824 input snapshotting');
    }
  }
}

// Internal validation capability for a non-string policy result. A caller may
// throw an Error with the same public code, but cannot mint this private marker.
const R824_INTERNAL_POLICY_SELECTION_ERROR = Symbol('r824.internal_policy_selection_error');

const RESULT_SCHEMA = 'veyra.strategic_move.mechanics_actor_state_policy_continuation.r824.v1';
const ROLLOUT_OPTION_KEYS = new Set([
  'continuationPolicy',
  'actorObservableContinuationPolicy',
  'searchPlies',
  'nodeBudget',
  'horizonPlies',
  'maxCandidates',
  'maxCells',
  'maxTotalBranches',
  'reusePrevalidatedRootActionSet',
  'reusePrevalidatedRootDecision',
  'enableCellResultCache',
  'captureOpponentPolicyDecisionTrace',
  'cellResultCacheMaxEntries',
  'cellResultCacheMaxBytes',
  'weights'
]);
const CONTEXT_KEYS = new Set([
  'worlds',
  'opponentPolicies',
  'legalActionsProvider',
  'legalActionProviderIdentity',
  'beliefProviderIdentity',
  'worldInventory',
  'decisionCursor',
  'decisionPointIdentity',
  'rolloutOptions',
  'chaosEruptionInputsProvider',
  'chaosRecoveryHealMultiplierProvider',
  'chaosOwnerStartProviderIdentity'
]);

function fail(code, message) {
  const error = new R824_CAPTURED_ERROR(message);
  R824_CAPTURED_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: code, enumerable: true, configurable: true, writable: true
  });
  if (code === 'R824_POLICY_SELECTION_RESULT_INVALID') {
    R824_CAPTURED_OBJECT_DEFINE_PROPERTY(error, R824_INTERNAL_POLICY_SELECTION_ERROR, {
      value: true, enumerable: false, configurable: false, writable: false
    });
  }
  throw error;
}

function safeR824CallbackErrorField(error, key) {
  if (error === null || (typeof error !== 'object' && typeof error !== 'function')) {
    return null;
  }
  try {
    const descriptor = R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(error, key);
    assertR824CallerIntrinsicsIntact();
    if (!descriptor || !R824_CAPTURED_REFLECT_APPLY(
      R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value']
    ) || typeof descriptor.value !== 'string') return null;
    return descriptor.value.slice(0, key === 'message' ? 240 : 120);
  } catch (_error) {
    assertR824CallerIntrinsicsIntact();
    return null;
  }
}

function normalizeR824CallerError(error) {
  const message = typeof error === 'string'
    ? error.slice(0, 240)
    : safeR824CallbackErrorField(error, 'message');
  let code = safeR824CallbackErrorField(error, 'code');
  // This code is emitted only by the captured integrity guard. Never accept
  // a caller-thrown object as proof that a shared intrinsic was modified.
  let internalPolicySelectionError = false;
  if (error !== null && (typeof error === 'object' || typeof error === 'function')) {
    try {
      const marker = R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        error, R824_INTERNAL_POLICY_SELECTION_ERROR
      );
      assertR824CallerIntrinsicsIntact();
      internalPolicySelectionError = !!(marker
        && R824_CAPTURED_REFLECT_APPLY(
          R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, marker, ['value']
        )
        && marker.value === true);
    } catch (_markerError) {
      assertR824CallerIntrinsicsIntact();
      internalPolicySelectionError = false;
    }
  }
  if (!code || code === 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED'
      || (code === 'R824_POLICY_SELECTION_RESULT_INVALID' && !internalPolicySelectionError)) {
    code = 'R824_CALLER_CALLBACK_FAILED';
  }
  const normalized = new R824_CAPTURED_ERROR(message || 'R824 caller callback failed');
  R824_CAPTURED_OBJECT_DEFINE_PROPERTY(normalized, 'code', {
    value: code, enumerable: true, configurable: true, writable: true
  });
  return normalized;
}

// Caller callbacks may throw after mutating same-realm intrinsics. Always
// revalidate on both return and throw paths before control reaches the Engine.
// Thrown values are also normalized through own data descriptors so downstream
// catch blocks cannot invoke a caller-owned Proxy get trap for code/message.
function invokeR824CallerCallback(callback, receiver, args) {
  assertR824CallerIntrinsicsIntact();
  let result;
  try {
    result = R824_CAPTURED_REFLECT_APPLY(callback, receiver, args);
  } catch (error) {
    assertR824CallerIntrinsicsIntact();
    throw normalizeR824CallerError(error);
  }
  assertR824CallerIntrinsicsIntact();
  return result;
}

function r824ArrayWrite(array, index, value) {
  R824_CAPTURED_OBJECT_DEFINE_PROPERTY(array, `${index}`, {
    value, enumerable: true, configurable: true, writable: true
  });
}
function r824ArrayCopy(values, mapValue = null) {
  if (!R824_CAPTURED_ARRAY_IS_ARRAY(values)) return [];
  const output = new R824_CAPTURED_ARRAY(values.length);
  for (let index = 0; index < values.length; index += 1) {
    r824ArrayWrite(output, index, mapValue ? mapValue(values[index], index) : values[index]);
  }
  return output;
}

function ownDataRecord(value, label, allowedKeys = null, requiredKeys = []) {
  assertR824CallerIntrinsicsIntact();
  if (!value || typeof value !== 'object' || R824_CAPTURED_ARRAY_IS_ARRAY(value)) {
    throw new R824_CAPTURED_TYPE_ERROR(label + ' must be a plain own-data record');
  }
  let prototype;
  let descriptors;
  try {
    prototype = R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF(value);
    descriptors = R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(value);
    assertR824CallerIntrinsicsIntact();
  } catch (_error) {
    assertR824CallerIntrinsicsIntact();
    throw new R824_CAPTURED_TYPE_ERROR(label + ' descriptors must be safely readable');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    throw new R824_CAPTURED_TYPE_ERROR(label + ' must not inherit configuration values');
  }
  const output = R824_CAPTURED_OBJECT_CREATE(null);
  const keys = R824_CAPTURED_REFLECT_OWN_KEYS(descriptors);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (typeof key !== 'string') throw new R824_CAPTURED_TYPE_ERROR(label + ' cannot contain symbol keys');
    if (allowedKeys && !allowedKeys.has(key)) {
      fail('STRATEGIC_R824_ROLLOUT_OPTION_UNSUPPORTED',
        label + ' contains unsupported field: ' + key);
    }
    const descriptor = descriptors[key];
    if (!R824_CAPTURED_REFLECT_APPLY(
      R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value']
    ) || descriptor.enumerable !== true) {
      throw new R824_CAPTURED_TYPE_ERROR(label + '.' + key + ' must be an enumerable own-data property');
    }
    R824_CAPTURED_OBJECT_DEFINE_PROPERTY(output, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  for (let index = 0; index < requiredKeys.length; index += 1) {
    const key = requiredKeys[index];
    if (!R824_CAPTURED_REFLECT_APPLY(
      R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, output, [key]
    )) {
      throw new R824_CAPTURED_TYPE_ERROR(label + '.' + key + ' is required');
    }
  }
  return output;
}

function denseArray(value, label, minimumLength = 0) {
  assertR824CallerIntrinsicsIntact();
  let isArray;
  let prototype;
  let descriptors;
  try {
    isArray = R824_CAPTURED_ARRAY_IS_ARRAY(value);
    prototype = R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF(value);
    assertR824CallerIntrinsicsIntact();
    descriptors = isArray ? R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(value) : null;
    if (isArray) assertR824CallerIntrinsicsIntact();
  } catch (_error) {
    assertR824CallerIntrinsicsIntact();
    throw new R824_CAPTURED_TYPE_ERROR(label + ' could not be safely inspected');
  }
  if (!isArray || prototype !== Array.prototype || !descriptors
      || !descriptors.length
      || !R824_CAPTURED_REFLECT_APPLY(R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, descriptors.length, ['value'])) {
    throw new R824_CAPTURED_TYPE_ERROR(label + ' must be an ordinary dense array');
  }
  const length = descriptors.length.value;
  const keys = R824_CAPTURED_REFLECT_OWN_KEYS(descriptors);
  if (!Number.isSafeInteger(length) || length < minimumLength
      || keys.length !== length + 1) {
    throw new R824_CAPTURED_TYPE_ERROR(label + ' must be a dense array with at least ' + minimumLength + ' entries');
  }
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (typeof key !== 'string' || (key !== 'length'
        && (!/^(?:0|[1-9]\d*)$/.test(key) || Number(key) >= length))) {
      throw new R824_CAPTURED_TYPE_ERROR(label + ' must be a dense array with at least ' + minimumLength + ' entries');
    }
  }
  const output = new R824_CAPTURED_ARRAY(length);
  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors[`${index}`];
    if (!descriptor || descriptor.enumerable !== true
        || !R824_CAPTURED_REFLECT_APPLY(R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      throw new R824_CAPTURED_TYPE_ERROR(label + '[' + index + '] must be an enumerable own-data element');
    }
    R824_CAPTURED_OBJECT_DEFINE_PROPERTY(output, `${index}`, {
      value: descriptor.value, enumerable: true, configurable: true, writable: true
    });
  }
  return output;
}

function identityRecord(value, label, fields) {
  const identity = ownDataRecord(value, label, new Set(fields), fields);
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (typeof identity[field] !== 'string' || !identity[field].trim()) {
      throw new R824_CAPTURED_TYPE_ERROR(label + '.' + field + ' must be a nonempty string');
    }
  }
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (field.toLowerCase().indexOf('sha256') >= 0
        && !/^[a-f0-9]{64}$/i.test(identity[field])) {
      throw new R824_CAPTURED_TYPE_ERROR(label + '.' + field + ' must be a SHA-256 digest');
    }
  }
  return Object.freeze({ ...identity });
}

function normalizeCursor(value) {
  const cursor = ownDataRecord(value, 'decisionCursor',
    new Set(['turnNo', 'actionIndex', 'eventOrder']),
    ['turnNo', 'actionIndex', 'eventOrder']);
  const cursorFields = ['turnNo', 'actionIndex', 'eventOrder'];
  for (let index = 0; index < cursorFields.length; index += 1) {
    const field = cursorFields[index];
    if (!Number.isSafeInteger(cursor[field]) || cursor[field] < 0) {
      throw new R824_CAPTURED_TYPE_ERROR('decisionCursor.' + field + ' must be a nonnegative safe integer');
    }
  }
  return Object.freeze({
    turnNo: cursor.turnNo,
    actionIndex: cursor.actionIndex,
    eventOrder: cursor.eventOrder
  });
}

function normalizeDecisionPointIdentity(value) {
  const point = ownDataRecord(value, 'decisionPointIdentity', new Set([
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ]), [
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ]);
  if (point.schema !== Ensemble.DECISION_POINT_SCHEMA
      || typeof point.actorId !== 'string' || !point.actorId.trim()
      || (point.side !== 'ally' && point.side !== 'enemy')
      || !/^[a-f0-9]{64}$/i.test(point.rootStateSha256)
      || !/^[a-f0-9]{64}$/i.test(point.candidateSetSha256)
      || !Number.isSafeInteger(point.candidateCount)
      || point.candidateCount < 1 || point.candidateCount > 256) {
    throw new R824_CAPTURED_TYPE_ERROR('decisionPointIdentity does not match the maintained R824 decision-point schema');
  }
  return Object.freeze({
    schema: point.schema,
    actorId: point.actorId,
    side: point.side,
    decisionCursor: normalizeCursor(point.decisionCursor),
    rootStateSha256: point.rootStateSha256.toLowerCase(),
    candidateSetSha256: point.candidateSetSha256.toLowerCase(),
    candidateCount: point.candidateCount
  });
}

function normalizeWorldInventory(value) {
  const snapshot = ownDataRecord(value, 'worldInventory');
  const complete = snapshot.complete === true;
  const allowed = complete
    ? new Set(['complete', 'completenessEvidenceRef', 'completenessEvidenceSha256'])
    : new Set(['complete']);
  const inventory = ownDataRecord(snapshot, 'worldInventory', allowed, ['complete']);
  if (typeof inventory.complete !== 'boolean') {
    throw new R824_CAPTURED_TYPE_ERROR('worldInventory.complete must be an explicit Boolean');
  }
  if (!complete) return Object.freeze({ complete: false });
  if (typeof inventory.completenessEvidenceRef !== 'string'
      || !inventory.completenessEvidenceRef.trim()
      || typeof inventory.completenessEvidenceSha256 !== 'string'
      || !/^[a-f0-9]{64}$/i.test(inventory.completenessEvidenceSha256)) {
    throw new R824_CAPTURED_TYPE_ERROR('complete worldInventory requires a completeness evidence reference and SHA-256 digest');
  }
  return Object.freeze({
    complete: true,
    completenessEvidenceRef: inventory.completenessEvidenceRef,
    completenessEvidenceSha256: inventory.completenessEvidenceSha256.toLowerCase()
  });
}

function normalizeRolloutOptions(value) {
  const supplied = value == null
    ? Object.create(null)
    : ownDataRecord(value, 'rolloutOptions', ROLLOUT_OPTION_KEYS);
  const output = {
    continuationPolicy: supplied.continuationPolicy ?? 'material_baseline',
    searchPlies: supplied.searchPlies ?? 4,
    nodeBudget: supplied.nodeBudget ?? 1500,
    horizonPlies: supplied.horizonPlies ?? 16,
    maxCandidates: supplied.maxCandidates ?? 128,
    maxCells: supplied.maxCells ?? 256,
    maxTotalBranches: supplied.maxTotalBranches ?? 10000,
    reusePrevalidatedRootActionSet: supplied.reusePrevalidatedRootActionSet ?? false,
    reusePrevalidatedRootDecision: supplied.reusePrevalidatedRootDecision ?? false,
    captureOpponentPolicyDecisionTrace: supplied.captureOpponentPolicyDecisionTrace ?? false,
    weights: supplied.weights ?? {}
  };
  if (supplied.actorObservableContinuationPolicy != null) {
    const descriptor = ownDataRecord(supplied.actorObservableContinuationPolicy,
      'rolloutOptions.actorObservableContinuationPolicy',
      new Set(['id', 'version', 'configSha256', 'createPolicy']),
      ['id', 'version', 'configSha256', 'createPolicy']);
    if (typeof descriptor.createPolicy !== 'function') {
      throw new R824_CAPTURED_TYPE_ERROR('rolloutOptions.actorObservableContinuationPolicy.createPolicy must be a function');
    }
    descriptor.createPolicy = guardedPolicyFactory(
      descriptor.createPolicy,
      'rolloutOptions.actorObservableContinuationPolicy'
    );
    output.actorObservableContinuationPolicy = descriptor;
  }
  if (supplied.enableCellResultCache != null) {
    output.enableCellResultCache = supplied.enableCellResultCache;
  }
  if (supplied.cellResultCacheMaxEntries != null) {
    output.cellResultCacheMaxEntries = supplied.cellResultCacheMaxEntries;
  }
  if (supplied.cellResultCacheMaxBytes != null) {
    output.cellResultCacheMaxBytes = supplied.cellResultCacheMaxBytes;
  }
  if (output.continuationPolicy !== 'material_baseline'
      && output.continuationPolicy !== 'search_policy'
      && output.continuationPolicy !== 'actor_observable_policy') {
    throw new R824_CAPTURED_TYPE_ERROR('rolloutOptions.continuationPolicy is unsupported');
  }
  if (output.continuationPolicy === 'actor_observable_policy'
      && (!output.actorObservableContinuationPolicy
        || typeof output.actorObservableContinuationPolicy.createPolicy !== 'function')) {
    throw new R824_CAPTURED_TYPE_ERROR('actor_observable_policy requires actorObservableContinuationPolicy.createPolicy()');
  }
  if (output.continuationPolicy !== 'actor_observable_policy'
      && output.actorObservableContinuationPolicy != null) {
    throw new R824_CAPTURED_TYPE_ERROR('actorObservableContinuationPolicy is only valid for actor_observable_policy');
  }
  if (!Number.isSafeInteger(output.searchPlies) || output.searchPlies < 2 || output.searchPlies > 8
      || !Number.isSafeInteger(output.nodeBudget) || output.nodeBudget < 1 || output.nodeBudget > 100000
      || !Number.isSafeInteger(output.horizonPlies) || output.horizonPlies < 2 || output.horizonPlies > 32
      || !Number.isSafeInteger(output.maxCandidates) || output.maxCandidates < 1 || output.maxCandidates > 256
      || !Number.isSafeInteger(output.maxCells) || output.maxCells < 1 || output.maxCells > 256
      || !Number.isSafeInteger(output.maxTotalBranches) || output.maxTotalBranches < 1 || output.maxTotalBranches > 10000) {
    throw new R824_CAPTURED_RANGE_ERROR('rolloutOptions contains a workload value outside the maintained R824 bounds');
  }
  const weightOverrides = ownDataRecord(output.weights, 'rolloutOptions.weights');
  const weightKeys = R824_CAPTURED_REFLECT_OWN_KEYS(weightOverrides);
  for (let index = 0; index < weightKeys.length; index += 1) {
    const name = weightKeys[index];
    const value = weightOverrides[name];
    if (typeof name !== 'string' || !name.trim()
        || typeof value !== 'number' || !Number.isFinite(value)) {
      throw new R824_CAPTURED_TYPE_ERROR('rolloutOptions.weights must contain finite numeric own-data values');
    }
  }
  output.weights = Object.freeze({ ...weightOverrides });
  if (typeof output.captureOpponentPolicyDecisionTrace !== 'boolean') {
    throw new R824_CAPTURED_TYPE_ERROR('rolloutOptions.captureOpponentPolicyDecisionTrace must be Boolean');
  }
  if (typeof output.reusePrevalidatedRootActionSet !== 'boolean') {
    throw new R824_CAPTURED_TYPE_ERROR('rolloutOptions.reusePrevalidatedRootActionSet must be Boolean');
  }
  if (typeof output.reusePrevalidatedRootDecision !== 'boolean') {
    throw new R824_CAPTURED_TYPE_ERROR('rolloutOptions.reusePrevalidatedRootDecision must be Boolean');
  }
  if (supplied.enableCellResultCache != null && typeof supplied.enableCellResultCache !== 'boolean') {
    throw new R824_CAPTURED_TYPE_ERROR('rolloutOptions.enableCellResultCache must be Boolean');
  }
  return Object.freeze(output);
}

function normalizeContext(value, label) {
  const context = ownDataRecord(value, label, CONTEXT_KEYS, [
    'worlds', 'opponentPolicies', 'legalActionsProvider',
    'legalActionProviderIdentity', 'beliefProviderIdentity', 'decisionCursor'
  ]);
  const suppliedWorlds = denseArray(context.worlds, label + '.worlds', 2);
  const worlds = new R824_CAPTURED_ARRAY(suppliedWorlds.length);
  for (let index = 0; index < suppliedWorlds.length; index += 1) {
    r824ArrayWrite(worlds, index,
      snapshotPlainDataTree(suppliedWorlds[index], label + '.worlds[' + index + ']'));
  }
  const suppliedPolicies = denseArray(context.opponentPolicies, label + '.opponentPolicies', 2);
  const policies = new R824_CAPTURED_ARRAY(suppliedPolicies.length);
  for (let index = 0; index < suppliedPolicies.length; index += 1) {
    const policy = suppliedPolicies[index];
    const descriptor = ownDataRecord(policy, label + '.opponentPolicies[' + index + ']',
      new Set(['id', 'version', 'configSha256', 'createPolicy']),
      ['id', 'version', 'configSha256', 'createPolicy']);
    if (typeof descriptor.createPolicy !== 'function') {
      throw new R824_CAPTURED_TYPE_ERROR(label + '.opponentPolicies[' + index + '].createPolicy must be a function');
    }
    descriptor.createPolicy = guardedPolicyFactory(
      descriptor.createPolicy,
      label + '.opponentPolicies[' + index + ']'
    );
    r824ArrayWrite(policies, index, descriptor);
  }
  if (typeof context.legalActionsProvider !== 'function') {
    throw new R824_CAPTURED_TYPE_ERROR(label + '.legalActionsProvider must be a synchronous Engine candidate provider');
  }
  const legalActionProviderIdentity = identityRecord(context.legalActionProviderIdentity,
    label + '.legalActionProviderIdentity', ['id', 'version', 'configSha256']);
  const beliefProviderIdentity = identityRecord(context.beliefProviderIdentity,
    label + '.beliefProviderIdentity', ['id', 'version', 'configSha256', 'sourceSha256']);
  const hasChaosEruptionProvider = context.chaosEruptionInputsProvider != null;
  const hasChaosRecoveryProvider = context.chaosRecoveryHealMultiplierProvider != null;
  const hasChaosOwnerStartIdentity = context.chaosOwnerStartProviderIdentity != null;
  if (hasChaosEruptionProvider !== hasChaosRecoveryProvider
      || hasChaosEruptionProvider !== hasChaosOwnerStartIdentity) {
    throw new R824_CAPTURED_TYPE_ERROR(
      label + ' must supply Chaos Eruption and Recovery providers together with their owner-start identity'
    );
  }
  const chaosEruptionInputsProvider = hasChaosEruptionProvider
    ? guardedChaosEvidenceProvider(context.chaosEruptionInputsProvider,
      label + '.chaosEruptionInputsProvider') : null;
  const chaosRecoveryHealMultiplierProvider = hasChaosRecoveryProvider
    ? guardedChaosEvidenceProvider(context.chaosRecoveryHealMultiplierProvider,
      label + '.chaosRecoveryHealMultiplierProvider') : null;
  const chaosOwnerStartProviderIdentity = hasChaosOwnerStartIdentity
    ? identityRecord(context.chaosOwnerStartProviderIdentity,
      label + '.chaosOwnerStartProviderIdentity', ['id', 'configSha256'])
    : null;
  const worldInventory = normalizeWorldInventory(context.worldInventory ?? { complete: false });
  const decisionCursor = normalizeCursor(context.decisionCursor);
  const decisionPointIdentity = context.decisionPointIdentity == null
    ? null : normalizeDecisionPointIdentity(context.decisionPointIdentity);
  if (decisionPointIdentity
      && Runner.hashJson(decisionPointIdentity.decisionCursor) !== Runner.hashJson(decisionCursor)) {
    fail('STRATEGIC_R824_SOURCE_DECISION_CURSOR_MISMATCH',
      label + '.decisionPointIdentity does not match the supplied exclusive decision cursor');
  }
  const rolloutOptions = normalizeRolloutOptions(context.rolloutOptions);
  const suppliedLegalActionsProvider = context.legalActionsProvider;
  const guardedLegalActionsProvider = function (...args) {
    const result = invokeR824CallerCallback(suppliedLegalActionsProvider, undefined, args);
    // Capture exact source-array identity before detaching. A copied
    // non-enumerable metadata property is not issuer proof: NativeActionCatalog
    // keeps a private WeakMap brand for each exact issued action array.
    let sourceResultDescriptors = null;
    let sourceActionsDescriptor = null;
    let sourceIssuerMetadataDescriptor = null;
    let sourceIssuerVerified = false;
    if (result !== null && typeof result === 'object'
        && !R824_CAPTURED_ARRAY_IS_ARRAY(result)) {
      // Capture the provider result's entire own-descriptor set once. The
      // exact actions descriptor used for issuer verification is also the
      // descriptor set supplied to snapshotPlainDataTree below; do not let a
      // second Proxy reflection sweep substitute a different action array.
      sourceResultDescriptors = R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(result);
      assertR824CallerIntrinsicsIntact();
      sourceActionsDescriptor = sourceResultDescriptors.actions;
      if (sourceActionsDescriptor
          && R824_CAPTURED_REFLECT_APPLY(
            R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, sourceActionsDescriptor, ['value']
          )
          && R824_CAPTURED_ARRAY_IS_ARRAY(sourceActionsDescriptor.value)) {
        sourceIssuerMetadataDescriptor = R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          sourceActionsDescriptor.value, '_nativeDecisionMetadata'
        );
        assertR824CallerIntrinsicsIntact();
        if (sourceIssuerMetadataDescriptor
            && sourceIssuerMetadataDescriptor.enumerable === false
            && R824_CAPTURED_REFLECT_APPLY(
              R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY,
              sourceIssuerMetadataDescriptor, ['value']
            )) {
          sourceIssuerVerified =
            NativeActionCatalog.verifyNativeDecisionMetadataForIssuedActionSet(
              sourceActionsDescriptor.value, sourceIssuerMetadataDescriptor.value
            );
        }
      }
    }
    // Detach provider output before R173 performs any reads or validation.
    // A lazy Proxy may defer its ownKeys/descriptor traps until downstream;
    // materializing here ensures those traps run inside this guarded boundary.
    const detached = snapshotPlainDataTree(
      result, label + '.legalActionsProvider result', { nodes: 0 }, 0, sourceResultDescriptors
    );
    if (R824_CAPTURED_ARRAY_IS_ARRAY(detached?.actions)) {
      const actionsMetadataDescriptor = R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        detached.actions, '_nativeDecisionMetadata'
      );
      const coverage = detached.coverage;
      const coverageMetadataDescriptor = coverage && typeof coverage === 'object'
        ? R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(coverage, 'nativeDecisionMetadata')
        : null;
      if (coverageMetadataDescriptor) {
        throw new R824_CAPTURED_TYPE_ERROR(
          label + '.coverage.nativeDecisionMetadata is not accepted as caller-supplied proof; NativeActionCatalog must issue the hidden array sidecar'
        );
      }
      if (actionsMetadataDescriptor) {
        if (actionsMetadataDescriptor.enumerable !== false
            || !R824_CAPTURED_REFLECT_APPLY(
              R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, actionsMetadataDescriptor, ['value']
            )
            || !coverage || typeof coverage !== 'object' || R824_CAPTURED_ARRAY_IS_ARRAY(coverage)) {
          throw new R824_CAPTURED_TYPE_ERROR(
            label + '.actions._nativeDecisionMetadata must be an own non-enumerable NativeActionCatalog data sidecar'
          );
        }
        if (!sourceIssuerVerified || !sourceIssuerMetadataDescriptor
            || Runner.hashJson(actionsMetadataDescriptor.value)
              !== Runner.hashJson(sourceIssuerMetadataDescriptor.value)) {
          fail('STRATEGIC_R824_NATIVE_EMPTY_SET_ISSUER_INVALID',
            label + '.actions carried a lookalike Native sidecar that was not issued for this exact action array');
        }
        R824_CAPTURED_OBJECT_DEFINE_PROPERTY(coverage, 'nativeDecisionMetadata', {
          value: actionsMetadataDescriptor.value,
          enumerable: true,
          configurable: true,
          writable: false
        });
      }
    }
    assertR824CallerIntrinsicsIntact();
    return detached;
  };
  return {
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: guardedLegalActionsProvider,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    worldInventory,
    decisionCursor,
    decisionPointIdentity,
    rolloutOptions,
    chaosEruptionInputsProvider,
    chaosRecoveryHealMultiplierProvider,
    chaosOwnerStartProviderIdentity
  };
}

function snapshotPlainDataTree(
  value, label, state = { nodes: 0 }, depth = 0, preloadedOwnDescriptors = null
) {
  state.nodes += 1;
  if (state.nodes > 100000 || depth > 20) {
    throw new R824_CAPTURED_TYPE_ERROR(label + ' exceeds the bounded world snapshot size');
  }
  if (value === null || value === undefined
      || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new R824_CAPTURED_TYPE_ERROR(label + ' contains a non-finite number');
    return value;
  }
  if (!value || typeof value !== 'object') {
    throw new R824_CAPTURED_TYPE_ERROR(label + ' contains a non-data value');
  }
  let isArray;
  let prototype;
  let descriptors;
  try {
    isArray = R824_CAPTURED_ARRAY_IS_ARRAY(value);
    prototype = R824_CAPTURED_OBJECT_GET_PROTOTYPE_OF(value);
    descriptors = preloadedOwnDescriptors
      || R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(value);
    // Scan once after all caller-controlled reflection traps for this object.
    assertR824CallerIntrinsicsIntact();
  } catch (_error) {
    assertR824CallerIntrinsicsIntact();
    throw new R824_CAPTURED_TYPE_ERROR(label + ' descriptors must be safely readable');
  }
  if (isArray) {
    const lengthDescriptor = descriptors.length;
    const length = lengthDescriptor?.value;
    const keys = R824_CAPTURED_REFLECT_OWN_KEYS(descriptors);
    const nativeMetadataDescriptor = descriptors._nativeDecisionMetadata;
    const hasNativeMetadata = nativeMetadataDescriptor !== undefined;
    const nativeMetadataIsOwnData = hasNativeMetadata
      && R824_CAPTURED_REFLECT_APPLY(
        R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, nativeMetadataDescriptor, ['value']
      );
    // NativeActionCatalog's explicit-empty proof is a single, deliberately
    // non-enumerable sidecar on its candidate array. Preserve only that exact
    // own-data extension; arbitrary extra array properties remain unsupported.
    if (prototype !== Array.prototype || !lengthDescriptor
        || !R824_CAPTURED_REFLECT_APPLY(R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
        || !Number.isSafeInteger(length) || length < 0 || length > 10000
        || (hasNativeMetadata && (!nativeMetadataIsOwnData
          || nativeMetadataDescriptor.enumerable !== false))
        || keys.length !== length + 1 + (hasNativeMetadata ? 1 : 0)) {
      throw new R824_CAPTURED_TYPE_ERROR(label + ' must be a dense ordinary array with at most the Native decision metadata sidecar');
    }
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (key === 'length' || (hasNativeMetadata && key === '_nativeDecisionMetadata')) continue;
      if (typeof key !== 'string'
          || !/^(?:0|[1-9]\d*)$/.test(key) || Number(key) >= length) {
        throw new R824_CAPTURED_TYPE_ERROR(label + ' must be a dense ordinary array');
      }
    }
    const output = new R824_CAPTURED_ARRAY(length);
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[`${index}`];
      if (!descriptor || descriptor.enumerable !== true
          || !R824_CAPTURED_REFLECT_APPLY(R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
        throw new R824_CAPTURED_TYPE_ERROR(label + '[' + index + '] must be an enumerable own-data element');
      }
      R824_CAPTURED_OBJECT_DEFINE_PROPERTY(output, `${index}`, {
        value: snapshotPlainDataTree(descriptor.value,
          label + '[' + index + ']', state, depth + 1),
        enumerable: true, configurable: true, writable: true
      });
    }
    if (hasNativeMetadata) {
      R824_CAPTURED_OBJECT_DEFINE_PROPERTY(output, '_nativeDecisionMetadata', {
        value: snapshotPlainDataTree(nativeMetadataDescriptor.value,
          label + '._nativeDecisionMetadata', state, depth + 1),
        enumerable: false,
        configurable: true,
        writable: true
      });
    }
    return output;
  }
  if (prototype !== Object.prototype && prototype !== null) {
    throw new R824_CAPTURED_TYPE_ERROR(label + ' must contain only plain own-data records');
  }
  const output = R824_CAPTURED_OBJECT_CREATE(null);
  const keys = R824_CAPTURED_REFLECT_OWN_KEYS(descriptors);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (typeof key !== 'string' || key === '__proto__' || key === 'prototype' || key === 'constructor') {
      throw new R824_CAPTURED_TYPE_ERROR(label + ' contains an unsupported object key');
    }
    const descriptor = descriptors[key];
    if (!descriptor || descriptor.enumerable !== true
        || !R824_CAPTURED_REFLECT_APPLY(R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      throw new R824_CAPTURED_TYPE_ERROR(label + '.' + key + ' must be an enumerable own-data property');
    }
    R824_CAPTURED_OBJECT_DEFINE_PROPERTY(output, key, {
      value: snapshotPlainDataTree(descriptor.value, label + '.' + key, state, depth + 1),
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return output;
}

function snapshotPolicyInstance(value, label) {
  const policy = ownDataRecord(value, label, new Set([
    'id', 'version', 'configSha256', 'engineActorRef', 'rosterSize',
    'selectAction', 'snapshotState', 'restoreState', 'describe'
  ]), ['id', 'version', 'configSha256', 'selectAction']);
  const output = R824_CAPTURED_OBJECT_CREATE(null);
  const keys = R824_CAPTURED_REFLECT_OWN_KEYS(policy);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    const supplied = policy[key];
    let detached = supplied;
    if (key === 'selectAction' || key === 'snapshotState'
        || key === 'restoreState' || key === 'describe') {
      if (supplied != null && typeof supplied !== 'function') {
        throw new R824_CAPTURED_TYPE_ERROR(label + '.' + key + ' must be a function when present');
      }
      if (typeof supplied === 'function') {
        detached = function (...args) {
          const result = invokeR824CallerCallback(supplied, output, args);
          if (key === 'selectAction' && typeof result !== 'string') {
            fail('R824_POLICY_SELECTION_RESULT_INVALID',
              label + '.selectAction must return a primitive candidate-handle string');
          }
          return key === 'snapshotState' || key === 'restoreState' || key === 'describe'
            ? snapshotPlainDataTree(result, label + '.' + key + ' result')
            : result;
        };
      }
    } else {
      detached = snapshotPlainDataTree(supplied, label + '.' + key);
    }
    R824_CAPTURED_OBJECT_DEFINE_PROPERTY(output, key, {
      value: detached,
      enumerable: true,
      configurable: false,
      writable: false
    });
  }
  assertR824CallerIntrinsicsIntact();
  return output;
}

function guardedPolicyFactory(factory, label) {
  if (typeof factory !== 'function') {
    throw new R824_CAPTURED_TYPE_ERROR(label + '.createPolicy must be a function');
  }
  return function (...args) {
    const instance = invokeR824CallerCallback(factory, this, args);
    // Snapshot the factory result too: a lazy Proxy must not escape into
    // Ensemble's policy identity reads or later policy method dispatch.
    return snapshotPolicyInstance(instance, label + '.createPolicy result');
  };
}

function guardedChaosEvidenceProvider(provider, label) {
  if (provider == null) return null;
  if (typeof provider !== 'function') {
    throw new R824_CAPTURED_TYPE_ERROR(label + ' must be a synchronous function or null');
  }
  return function (...args) {
    const result = invokeR824CallerCallback(provider, undefined, args);
    // Chaos lifecycle callbacks are caller-owned too. Detach their evidence
    // payload before R173 validates or applies it, so lazy Proxies cannot
    // mutate the Engine's shared intrinsics during later field reads.
    return snapshotPlainDataTree(result, label + ' result');
  };
}

function ownSideDigest(roster, side) {
  if (!R824_CAPTURED_ARRAY_IS_ARRAY(roster)) {
    throw new R824_CAPTURED_TYPE_ERROR('world scenario initialState must be an array');
  }
  const ownSide = [];
  for (let index = 0; index < roster.length; index += 1) {
    const unit = roster[index];
    if (!unit || unit.side !== side) continue;
    // R244 Frostfire knownness is provenance metadata, not combat state.
    // Hypothesis preflight may conservatively rewrite an ambiguous sidecar
    // to "uninspectable" before cloning. That must not make an otherwise
    // identical controlled-side Engine state look like a different world.
    // The actual frostfireEffects ledger remains in the digest and therefore
    // any gameplay-state difference is still detected.
    const gameStateUnit = R824_CAPTURED_OBJECT_CREATE(null);
    const keys = R824_CAPTURED_REFLECT_OWN_KEYS(unit);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (typeof key !== 'string' || key === 'frostfireEffectsFieldState') continue;
      const descriptor = R824_CAPTURED_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, key);
      if (!descriptor || descriptor.enumerable !== true) continue;
      if (!R824_CAPTURED_REFLECT_APPLY(
        R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
        fail('STRATEGIC_R824_CONTROLLED_SIDE_STATE_MISMATCH',
          'controlled-side combat state must contain enumerable own-data fields');
      }
      R824_CAPTURED_OBJECT_DEFINE_PROPERTY(gameStateUnit, key, {
        value: descriptor.value, enumerable: true, configurable: true, writable: true
      });
    }
    r824ArrayWrite(ownSide, ownSide.length, gameStateUnit);
  }
  return Runner.hashJson(ownSide);
}

function assertSharedOwnerState(initialState, stateWorlds, actorId, label) {
  let actor = null;
  for (let index = 0; index < initialState.length; index += 1) {
    const unit = initialState[index];
    if (String(unit?.id) === actorId) { actor = unit; break; }
  }
  if (!actor || (actor.side !== 'ally' && actor.side !== 'enemy')) {
    throw new R824_CAPTURED_TYPE_ERROR(label + ' mechanics world must contain the controlled actor on a recognized side');
  }
  const ownDigest = ownSideDigest(initialState, actor.side);
  const seenWorldIds = new Set();
  for (let index = 0; index < stateWorlds.length; index += 1) {
    const world = stateWorlds[index];
    if (!world || typeof world !== 'object' || R824_CAPTURED_ARRAY_IS_ARRAY(world) || !world.scenario) {
      throw new R824_CAPTURED_TYPE_ERROR(label + '.worlds[' + index + '] must contain a materialized Engine scenario');
    }
    const scenario = world.scenario;
    let worldActor = null;
    const scenarioState = scenario.initialState;
    if (R824_CAPTURED_ARRAY_IS_ARRAY(scenarioState)) {
      for (let stateIndex = 0; stateIndex < scenarioState.length; stateIndex += 1) {
        const unit = scenarioState[stateIndex];
        if (String(unit?.id) === actorId) { worldActor = unit; break; }
      }
    }
    if (String(scenario.initialActorId) !== actorId
        || String(worldActor?.side) !== actor.side) {
      fail('STRATEGIC_R824_MECHANICS_ROOT_ACTOR_MISMATCH',
        label + '.worlds[' + index + '] changes the controlled root actor or side');
    }
    if (ownSideDigest(scenarioState, actor.side) !== ownDigest) {
      fail('STRATEGIC_R824_CONTROLLED_SIDE_STATE_MISMATCH',
        label + '.worlds[' + index + '] does not start from the same fresh controlled-side state');
    }
    const worldId = String(world.worldId ?? '');
    if (!worldId || seenWorldIds.has(worldId)) {
      throw new R824_CAPTURED_TYPE_ERROR(label + '.worlds requires unique nonempty worldId values');
    }
    seenWorldIds.add(worldId);
  }
  return actor.side;
}

function candidateDispositionMetadata(preflight) {
  const coverage = preflight.legalActionSet.coverage || {};
  const availableSkillNames = new Set();
  const suppliedAvailableSkills = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.skillNames) ? coverage.skillNames : [];
  for (let index = 0; index < suppliedAvailableSkills.length; index += 1) {
    availableSkillNames.add(suppliedAvailableSkills[index]);
  }
  const excludedBySkill = new Map();
  const suppliedExcludedSkills = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.excludedSkills) ? coverage.excludedSkills : [];
  for (let index = 0; index < suppliedExcludedSkills.length; index += 1) {
    const row = suppliedExcludedSkills[index];
    excludedBySkill.set(String(row?.skillName ?? ''), row);
  }
  const suppliedEligibleUnitIds = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.eligibleTargetIds) ? coverage.eligibleTargetIds : [];
  const eligibleUnitIds = new R824_CAPTURED_ARRAY(suppliedEligibleUnitIds.length);
  for (let index = 0; index < suppliedEligibleUnitIds.length; index += 1) {
    r824ArrayWrite(eligibleUnitIds, index, String(suppliedEligibleUnitIds[index]));
  }
  const suppliedExcludedUnits = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.excludedUnits) ? coverage.excludedUnits : [];
  const excludedUnits = new R824_CAPTURED_ARRAY(suppliedExcludedUnits.length);
  for (let index = 0; index < suppliedExcludedUnits.length; index += 1) {
    const row = suppliedExcludedUnits[index];
    r824ArrayWrite(excludedUnits, index, {
      unitId: String(row?.unitId ?? ''),
      reason: row?.reason ?? null,
      reasonCode: row?.reasonCode ?? null
    });
  }
  const declaredSkillNames = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.declaredSkillNames) ? coverage.declaredSkillNames : [];
  const skillDispositionReport = new R824_CAPTURED_ARRAY(declaredSkillNames.length);
  for (let index = 0; index < declaredSkillNames.length; index += 1) {
    const skillName = declaredSkillNames[index];
    const excluded = excludedBySkill.get(String(skillName));
    const unresolvedGates = R824_CAPTURED_ARRAY_IS_ARRAY(excluded?.unresolvedGates)
      ? r824ArrayCopy(excluded.unresolvedGates) : [];
    const excludedUnitCopies = new R824_CAPTURED_ARRAY(excludedUnits.length);
    for (let unitIndex = 0; unitIndex < excludedUnits.length; unitIndex += 1) {
      r824ArrayWrite(excludedUnitCopies, unitIndex, { ...excludedUnits[unitIndex] });
    }
    r824ArrayWrite(skillDispositionReport, index, {
      skillName: String(skillName),
      status: availableSkillNames.has(skillName) ? 'available' : (excluded?.status ?? 'excluded'),
      reasonCode: availableSkillNames.has(skillName) ? null : (excluded?.reasonCode ?? null),
      reason: availableSkillNames.has(skillName) ? null : (excluded?.reason ?? null),
      unresolvedGates,
      targetCoverage: { eligibleUnitIds: r824ArrayCopy(eligibleUnitIds), excludedUnits: excludedUnitCopies }
    });
  }

  // Native actions have a different target domain from attack candidates:
  // Heal targets living allies, Revive targets defeated allies, and party
  // support actions can have no single target. Never reuse the attack
  // eligibleTargetIds/excludedUnits partition for these actions.
  let rootActor = null;
  if (R824_CAPTURED_ARRAY_IS_ARRAY(preflight.decisionState)) {
    for (let index = 0; index < preflight.decisionState.length; index += 1) {
      const unit = preflight.decisionState[index];
      if (String(unit.id) === String(preflight.actorId)) { rootActor = unit; break; }
    }
  }
  const declaredNativeActionNames = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.declaredNativeActionNames)
    ? coverage.declaredNativeActionNames
    : rootActor && typeof rootActor.class === 'string'
      ? Runner.listCatalogNativeActionSkills(rootActor.class) : [];
  const declaredNativeActionSet = new Set();
  for (let index = 0; index < declaredNativeActionNames.length; index += 1) {
    declaredNativeActionSet.add(declaredNativeActionNames[index]);
  }
  const availableNativeActionNames = new Set();
  const suppliedNativeActionNames = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.nativeActionNames) ? coverage.nativeActionNames : [];
  for (let index = 0; index < suppliedNativeActionNames.length; index += 1) {
    availableNativeActionNames.add(suppliedNativeActionNames[index]);
  }
  const excludedNativeBySkill = new Map();
  const suppliedExcludedNative = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.excludedNativeActions) ? coverage.excludedNativeActions : [];
  for (let index = 0; index < suppliedExcludedNative.length; index += 1) {
    const row = suppliedExcludedNative[index];
    excludedNativeBySkill.set(String(row?.skillName ?? ''), row);
  }
  const unresolvedNativeBySkill = new Map();
  const suppliedUnresolvedNative = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.unresolvedNativeActions) ? coverage.unresolvedNativeActions : [];
  for (let index = 0; index < suppliedUnresolvedNative.length; index += 1) {
    const row = suppliedUnresolvedNative[index];
    unresolvedNativeBySkill.set(String(row?.skillName ?? ''), row);
  }
  const nativeTargetCoverageBySkill = new Map();
  const suppliedNativeTargetCoverage = R824_CAPTURED_ARRAY_IS_ARRAY(coverage.nativeActionTargetCoverage)
    ? coverage.nativeActionTargetCoverage : [];
  for (let index = 0; index < suppliedNativeTargetCoverage.length; index += 1) {
    const row = suppliedNativeTargetCoverage[index];
    nativeTargetCoverageBySkill.set(String(row?.skillName ?? ''), row);
  }
  const nativeCandidateTargetsBySkill = new Map();
  const nativeCandidateTargetSetsBySkill = new Map();
  const legalActions = R824_CAPTURED_ARRAY_IS_ARRAY(preflight.legalActions) ? preflight.legalActions : [];
  for (let index = 0; index < legalActions.length; index += 1) {
    const action = legalActions[index];
    const skillName = typeof action?.skill === 'string' ? action.skill : action?.skill?.name;
    if (!declaredNativeActionSet.has(skillName)) continue;
    let targets = nativeCandidateTargetsBySkill.get(skillName);
    let targetSet = nativeCandidateTargetSetsBySkill.get(skillName);
    if (!targets) {
      targets = [];
      targetSet = new Set();
      nativeCandidateTargetsBySkill.set(skillName, targets);
      nativeCandidateTargetSetsBySkill.set(skillName, targetSet);
    }
    if (action?.targetId != null) {
      const targetId = String(action.targetId);
      if (!targetSet.has(targetId)) {
        targetSet.add(targetId);
        r824ArrayWrite(targets, targets.length, targetId);
      }
    }
    const actionTargetIds = R824_CAPTURED_ARRAY_IS_ARRAY(action?.targetIds) ? action.targetIds : [];
    for (let targetIndex = 0; targetIndex < actionTargetIds.length; targetIndex += 1) {
      const targetId = String(actionTargetIds[targetIndex]);
      if (!targetSet.has(targetId)) {
        targetSet.add(targetId);
        r824ArrayWrite(targets, targets.length, targetId);
      }
    }
  }

  const nativeActionDispositionReport = new R824_CAPTURED_ARRAY(declaredNativeActionNames.length);
  for (let index = 0; index < declaredNativeActionNames.length; index += 1) {
    const skillName = declaredNativeActionNames[index];
    const excluded = excludedNativeBySkill.get(String(skillName));
    const unresolved = unresolvedNativeBySkill.get(String(skillName));
    const explicitTargetCoverage = unresolved?.targetCoverage
      || nativeTargetCoverageBySkill.get(String(skillName)) || null;
    const candidateTargets = nativeCandidateTargetsBySkill.get(skillName);
    const suppliedNativeEligibleIds = R824_CAPTURED_ARRAY_IS_ARRAY(explicitTargetCoverage?.eligibleUnitIds)
      ? explicitTargetCoverage.eligibleUnitIds : null;
    const eligibleNativeTargetIds = suppliedNativeEligibleIds
      ? r824ArrayCopy(suppliedNativeEligibleIds, value => String(value))
      : candidateTargets ? r824ArrayCopy(candidateTargets) : [];
    const suppliedExcludedNativeUnits = R824_CAPTURED_ARRAY_IS_ARRAY(explicitTargetCoverage?.excludedUnits)
      ? explicitTargetCoverage.excludedUnits : [];
    const excludedNativeUnits = new R824_CAPTURED_ARRAY(suppliedExcludedNativeUnits.length);
    for (let unitIndex = 0; unitIndex < suppliedExcludedNativeUnits.length; unitIndex += 1) {
      const row = suppliedExcludedNativeUnits[unitIndex];
      r824ArrayWrite(excludedNativeUnits, unitIndex, {
        unitId: String(row?.unitId ?? ''),
        reason: row?.reason ?? null,
        reasonCode: row?.reasonCode ?? null
      });
    }
    const available = availableNativeActionNames.has(skillName);
    const disposition = unresolved || excluded;
    const unresolvedGates = R824_CAPTURED_ARRAY_IS_ARRAY(disposition?.unresolvedGates)
      ? r824ArrayCopy(disposition.unresolvedGates) : [];
    r824ArrayWrite(nativeActionDispositionReport, index, {
      skillName: String(skillName),
      status: available ? 'available' : (disposition?.status ?? 'excluded'),
      reasonCode: available ? null : (disposition?.reasonCode ?? null),
      reason: available ? null : (disposition?.reason ?? null),
      unresolvedGates,
      targetCoverage: {
        eligibleUnitIds: eligibleNativeTargetIds,
        excludedUnits: excludedNativeUnits
      }
    });
  }

  const combinedDispositionReport = new R824_CAPTURED_ARRAY(
    skillDispositionReport.length + nativeActionDispositionReport.length
  );
  for (let index = 0; index < skillDispositionReport.length; index += 1) {
    r824ArrayWrite(combinedDispositionReport, index, skillDispositionReport[index]);
  }
  for (let index = 0; index < nativeActionDispositionReport.length; index += 1) {
    r824ArrayWrite(combinedDispositionReport, skillDispositionReport.length + index,
      nativeActionDispositionReport[index]);
  }
  const nativeDecisionMetadata = coverage.nativeDecisionMetadata;
  if (nativeDecisionMetadata != null) {
    if (typeof nativeDecisionMetadata !== 'object'
        || R824_CAPTURED_ARRAY_IS_ARRAY(nativeDecisionMetadata)
        || nativeDecisionMetadata.actorId !== preflight.actorId
        || nativeDecisionMetadata.providerCallbackBindingEchoRequired !== true
        || nativeDecisionMetadata.decisionKey !== nativeDecisionMetadata.decisionBinding?.decisionKey
        || !R824_CAPTURED_ARRAY_IS_ARRAY(nativeDecisionMetadata.runtimeInventory?.skillNames)
        || !R824_CAPTURED_ARRAY_IS_ARRAY(nativeDecisionMetadata.skillDispositionReport)) {
      fail('STRATEGIC_R824_NATIVE_EMPTY_SET_METADATA_INVALID',
        'Native candidate metadata must retain the exact root actor, decision binding, runtime inventory and skill disposition report');
    }
    // The Native report owns proof-bearing status/reason fields. R824 owns
    // the separate mechanics-world target projection. Join only targetCoverage
    // by exact skillName, keeping every issuer field unchanged; this lets the
    // scorer explain why a candidate is absent without converting R824's
    // derived target view into Native legality evidence.
    const issuerRows = nativeDecisionMetadata.skillDispositionReport;
    const enrichedIssuerRows = new R824_CAPTURED_ARRAY(issuerRows.length);
    for (let issuerIndex = 0; issuerIndex < issuerRows.length; issuerIndex += 1) {
      const issuerRow = issuerRows[issuerIndex];
      let targetCoverage = issuerRow.targetCoverage ?? null;
      for (let coverageIndex = 0; coverageIndex < combinedDispositionReport.length; coverageIndex += 1) {
        const coverageRow = combinedDispositionReport[coverageIndex];
        if (coverageRow.skillName === issuerRow.skillName) {
          targetCoverage = coverageRow.targetCoverage;
          break;
        }
      }
      r824ArrayWrite(enrichedIssuerRows, issuerIndex, {
        ...issuerRow,
        ...(targetCoverage ? { targetCoverage } : {})
      });
    }
    return {
      actorId: nativeDecisionMetadata.actorId,
      decisionKey: nativeDecisionMetadata.decisionKey,
      decisionBinding: nativeDecisionMetadata.decisionBinding,
      providerCallbackBindingEchoRequired: nativeDecisionMetadata.providerCallbackBindingEchoRequired,
      runtimeInventory: nativeDecisionMetadata.runtimeInventory,
      skillDispositionReport: enrichedIssuerRows,
      candidateDispositionReport: combinedDispositionReport
    };
  }
  return { skillDispositionReport: combinedDispositionReport };
}

function orderedCandidateIdentityMatches(left, right) {
  if (!R824_CAPTURED_ARRAY_IS_ARRAY(left) || !R824_CAPTURED_ARRAY_IS_ARRAY(right) || left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (LiveHypothesis.candidateExecutionIdentity(left[index])
          !== LiveHypothesis.candidateExecutionIdentity(right[index])
        || LiveHypothesis.candidateContractIdentity(left[index])
          !== LiveHypothesis.candidateContractIdentity(right[index])) {
      return false;
    }
  }
  return true;
}

function buildDecisionPointIdentity(preflight, decisionCursor, sourceIdentity = null) {
  const derived = {
    schema: Ensemble.DECISION_POINT_SCHEMA,
    actorId: preflight.actorId,
    side: preflight.side,
    decisionCursor,
    rootStateSha256: preflight.decisionStateSha256,
    candidateSetSha256: Runner.hashJson(preflight.legalActions),
    candidateCount: preflight.legalActions.length
  };
  if (sourceIdentity == null) return Object.freeze(derived);
  if (sourceIdentity.schema !== Ensemble.DECISION_POINT_SCHEMA
      || sourceIdentity.actorId !== preflight.actorId
      || sourceIdentity.side !== preflight.side
      || sourceIdentity.rootStateSha256 !== derived.rootStateSha256
      || sourceIdentity.candidateSetSha256 !== derived.candidateSetSha256
      || sourceIdentity.candidateCount !== derived.candidateCount
      || Runner.hashJson(sourceIdentity.decisionCursor) !== Runner.hashJson(decisionCursor)) {
    fail('STRATEGIC_R824_SOURCE_DECISION_POINT_MISMATCH',
      'the authenticated source decision point must bind this mechanics-world root actor, exact candidate list and cursor');
  }
  return sourceIdentity;
}

function normalizeWorldInventoryCoverage(value) {
  const inventory = ownDataRecord(value, 'evaluation.worldInventory');
  if (typeof inventory.complete !== 'boolean') {
    fail('STRATEGIC_R824_WORLD_INVENTORY_INVALID',
      'evaluation.worldInventory.complete must be an explicit Boolean');
  }
  const keys = R824_CAPTURED_REFLECT_OWN_KEYS(inventory);
  let hasComplete = false;
  let hasCompletenessEvidenceRef = false;
  let hasCompletenessEvidenceSha256 = false;
  let unsupportedKey = false;
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (key === 'complete') hasComplete = true;
    else if (key === 'completenessEvidenceRef') hasCompletenessEvidenceRef = true;
    else if (key === 'completenessEvidenceSha256') hasCompletenessEvidenceSha256 = true;
    else unsupportedKey = true;
  }
  const exactKeys = !unsupportedKey && hasComplete
    && (inventory.complete
      ? keys.length === 3 && hasCompletenessEvidenceRef && hasCompletenessEvidenceSha256
      : keys.length === 1 && !hasCompletenessEvidenceRef && !hasCompletenessEvidenceSha256);
  if (!exactKeys) {
    fail('STRATEGIC_R824_WORLD_INVENTORY_INVALID',
      'evaluation.worldInventory must retain exactly the fields for its declared completeness state');
  }
  if (!inventory.complete) {
    return Object.freeze({
      complete: false,
      scope: 'declared_subset_only',
      completenessEvidenceRef: null,
      completenessEvidenceSha256: null
    });
  }
  if (typeof inventory.completenessEvidenceRef !== 'string'
      || !inventory.completenessEvidenceRef.trim()
      || typeof inventory.completenessEvidenceSha256 !== 'string'
      || !/^[a-f0-9]{64}$/i.test(inventory.completenessEvidenceSha256)) {
    fail('STRATEGIC_R824_WORLD_INVENTORY_INVALID',
      'a declared-complete world inventory requires its evidence reference and SHA-256 digest');
  }
  return Object.freeze({
    complete: true,
    scope: 'declared_complete_inventory',
    completenessEvidenceRef: inventory.completenessEvidenceRef.trim(),
    completenessEvidenceSha256: inventory.completenessEvidenceSha256.toLowerCase()
  });
}

function pairedTerminalPolicyKey(identity) {
  return JSON.stringify([identity.id, identity.version, identity.configSha256.toLowerCase()]);
}

function buildPairedPolicyTerminalOutcomeComparisons({
  cellSummaries,
  expectedCellCount,
  gridComplete,
  receiptGridComplete,
  candidateCount
}) {
  const policyByKey = new R824_CAPTURED_MAP();
  const cellsByWorld = new R824_CAPTURED_MAP();
  for (let index = 0; index < cellSummaries.length; index += 1) {
    const cell = cellSummaries[index];
    const identity = cell.opponentPolicyIdentity;
    if (!identity) continue;
    const policyKey = pairedTerminalPolicyKey(identity);
    if (!policyByKey.has(policyKey)) {
      policyByKey.set(policyKey, {
        id: identity.id,
        version: identity.version,
        configSha256: identity.configSha256
      });
    }
    let worldCells = cellsByWorld.get(cell.worldId);
    if (!worldCells) {
      worldCells = new R824_CAPTURED_MAP();
      cellsByWorld.set(cell.worldId, worldCells);
    }
    if (worldCells.has(policyKey)) {
      fail('STRATEGIC_R824_POLICY_OUTCOME_CELL_DUPLICATE',
        'paired outcome comparison received duplicate cells for one world/policy identity');
    }
    worldCells.set(policyKey, cell);
  }

  const policyKeys = [];
  for (const key of policyByKey.keys()) r824ArrayWrite(policyKeys, policyKeys.length, key);
  const policyIdentities = [];
  for (let index = 0; index < policyKeys.length; index += 1) {
    r824ArrayWrite(policyIdentities, index, policyByKey.get(policyKeys[index]));
  }
  const policiesPerWorld = policyKeys.length;
  const expectedWorldCount = policiesPerWorld > 0 && Number.isSafeInteger(expectedCellCount)
    && expectedCellCount % policiesPerWorld === 0
    ? expectedCellCount / policiesPerWorld : null;
  const policyPairCount = policiesPerWorld * (policiesPerWorld - 1) / 2;
  const expectedComparisonCount = expectedWorldCount === null
    ? null : expectedWorldCount * policyPairCount;
  const comparisons = [];
  let completeComparisonCount = 0;

  for (const [worldId, worldCells] of cellsByWorld.entries()) {
    for (let leftIndex = 0; leftIndex < policyKeys.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < policyKeys.length; rightIndex += 1) {
        const policyA = policyIdentities[leftIndex];
        const policyB = policyIdentities[rightIndex];
        const cellA = worldCells.get(policyKeys[leftIndex]) || null;
        const cellB = worldCells.get(policyKeys[rightIndex]) || null;
        const comparison = {
          schema: 'veyra.r824.paired_policy_terminal_outcome_comparison.v1',
          worldId,
          policyA,
          policyB,
          pairingRule: 'same_world_state_same_knownness_same_scenario_seed_same_root_candidate_same_simulator_same_utility_evaluator_same_horizon',
          expectedCandidateCount: candidateCount,
          matchedCandidateCount: 0,
          unmatchedCandidateCount: candidateCount,
          utilityImprovedCount: 0,
          utilityRegressedCount: 0,
          utilityUnchangedCount: 0,
          terminalOutcomeChangedCount: 0,
          terminalStateChangedCount: 0,
          trajectoryChangedCount: 0,
          utilityDeltaMin: null,
          utilityDeltaMax: null,
          terminalOutcomeTransitions: [],
          changedCandidateExamples: [],
          omittedChangedCandidateCount: 0,
          evidenceClass: 'simulator_assumption',
          probabilitiesAssigned: false,
          qualification: 'paired_engine_terminal_outcomes_across_simulated_response_policies_only_not_observed_opponent_behavior_or_policy_quality_or_wpr'
        };
        if (!cellA || !cellB || cellA.status !== 'complete' || cellB.status !== 'complete') {
          comparison.status = 'incomplete';
          comparison.incompleteReason = !cellA || !cellB
            ? 'missing_world_policy_cell' : 'candidate_receipt_coverage_incomplete';
          comparison.missingPolicyCellCount = Number(!cellA) + Number(!cellB);
          r824ArrayWrite(comparisons, comparisons.length, comparison);
          continue;
        }

        const identityFields = [
          ['worldStateSha256', cellA.worldStateSha256, cellB.worldStateSha256],
          ['knownnessSha256', cellA.knownnessSha256, cellB.knownnessSha256],
          ['scenarioSha256', cellA.scenarioSha256, cellB.scenarioSha256],
          ['scenarioMaterializationIdentitySha256',
            cellA.scenarioMaterializationIdentitySha256, cellB.scenarioMaterializationIdentitySha256],
          ['simulatorIdentitySha256', cellA.simulatorIdentitySha256, cellB.simulatorIdentitySha256],
          ['utilityEvaluatorIdentitySha256',
            cellA.utilityEvaluatorIdentitySha256, cellB.utilityEvaluatorIdentitySha256],
          ['rolloutConfigurationSha256', cellA.rolloutConfigurationSha256, cellB.rolloutConfigurationSha256],
          ['horizonPlies', cellA.horizonPlies, cellB.horizonPlies]
        ];
        for (let identityIndex = 0; identityIndex < identityFields.length; identityIndex += 1) {
          const [field, valueA, valueB] = identityFields[identityIndex];
          if (valueA !== valueB) {
            fail('STRATEGIC_R824_POLICY_OUTCOME_PAIRING_IDENTITY_MISMATCH',
              'paired response-policy cells disagree on ' + field + ' for world ' + worldId);
          }
        }
        comparison.scenarioSha256 = cellA.scenarioSha256;
        comparison.scenarioMaterializationIdentitySha256 =
          cellA.scenarioMaterializationIdentitySha256;
        comparison.simulatorIdentitySha256 = cellA.simulatorIdentitySha256;
        comparison.utilityEvaluatorIdentitySha256 = cellA.utilityEvaluatorIdentitySha256;
        comparison.rolloutConfigurationSha256 = cellA.rolloutConfigurationSha256;
        comparison.horizonPlies = cellA.horizonPlies;
        if (cellA.candidateOutcomes.length !== candidateCount
            || cellB.candidateOutcomes.length !== candidateCount) {
          comparison.status = 'incomplete';
          comparison.incompleteReason = 'candidate_rows_incomplete';
          comparison.missingPolicyCellCount = 0;
          r824ArrayWrite(comparisons, comparisons.length, comparison);
          continue;
        }

        let minimumDelta = Infinity;
        let maximumDelta = -Infinity;
        const transitionCounts = new R824_CAPTURED_MAP();
        for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
          const rowA = cellA.candidateOutcomes[candidateIndex];
          const rowB = cellB.candidateOutcomes[candidateIndex];
          if (rowA.candidateIndex !== candidateIndex || rowB.candidateIndex !== candidateIndex
              || rowA.candidateHandle !== 'candidate:' + String(candidateIndex)
              || rowB.candidateHandle !== rowA.candidateHandle
              || typeof rowA.candidateExecutionIdentitySha256 !== 'string'
              || rowA.candidateExecutionIdentitySha256 !== rowB.candidateExecutionIdentitySha256
              || !rowA.terminalOutcome || !rowB.terminalOutcome
              || typeof rowA.finalStateSha256 !== 'string'
              || typeof rowB.finalStateSha256 !== 'string'
              || typeof rowA.trajectorySha256 !== 'string'
              || typeof rowB.trajectorySha256 !== 'string') {
            fail('STRATEGIC_R824_POLICY_OUTCOME_CANDIDATE_PAIRING_MISMATCH',
              'paired policies do not retain the same verified root candidate and terminal receipts at index '
                + String(candidateIndex));
          }
          const utilityDelta = rowB.utility - rowA.utility;
          comparison.matchedCandidateCount += 1;
          if (utilityDelta > 0) comparison.utilityImprovedCount += 1;
          else if (utilityDelta < 0) comparison.utilityRegressedCount += 1;
          else comparison.utilityUnchangedCount += 1;
          if (utilityDelta < minimumDelta) minimumDelta = utilityDelta;
          if (utilityDelta > maximumDelta) maximumDelta = utilityDelta;

          const outcomeA = rowA.terminalOutcome.outcome;
          const outcomeB = rowB.terminalOutcome.outcome;
          const outcomeChanged = outcomeA !== outcomeB
            || rowA.terminalOutcome.winnerSide !== rowB.terminalOutcome.winnerSide;
          const terminalStateChanged = rowA.finalStateSha256 !== rowB.finalStateSha256;
          const trajectoryChanged = rowA.trajectorySha256 !== rowB.trajectorySha256;
          if (outcomeChanged) comparison.terminalOutcomeChangedCount += 1;
          if (terminalStateChanged) comparison.terminalStateChangedCount += 1;
          if (trajectoryChanged) comparison.trajectoryChangedCount += 1;

          const transitionKey = JSON.stringify([outcomeA, outcomeB]);
          const transitionCount = transitionCounts.get(transitionKey) || {
            policyAOutcome: outcomeA,
            policyBOutcome: outcomeB,
            count: 0
          };
          transitionCount.count += 1;
          transitionCounts.set(transitionKey, transitionCount);

          if (utilityDelta !== 0 || outcomeChanged || terminalStateChanged || trajectoryChanged) {
            if (comparison.changedCandidateExamples.length < 8) {
              r824ArrayWrite(comparison.changedCandidateExamples,
                comparison.changedCandidateExamples.length, {
                  candidateIndex,
                  candidateHandle: rowA.candidateHandle,
                  candidateExecutionIdentitySha256: rowA.candidateExecutionIdentitySha256,
                  policyAUtility: rowA.utility,
                  policyBUtility: rowB.utility,
                  utilityDelta,
                  policyAOutcome: outcomeA,
                  policyBOutcome: outcomeB,
                  terminalOutcomeChanged: outcomeChanged,
                  terminalStateChanged,
                  trajectoryChanged,
                  policyACompletedPlies: rowA.completedPlies,
                  policyBCompletedPlies: rowB.completedPlies
                });
            } else {
              comparison.omittedChangedCandidateCount += 1;
            }
          }
        }
        comparison.unmatchedCandidateCount = candidateCount - comparison.matchedCandidateCount;
        comparison.utilityDeltaMin = Number.isFinite(minimumDelta) ? minimumDelta : null;
        comparison.utilityDeltaMax = Number.isFinite(maximumDelta) ? maximumDelta : null;
        for (const transition of transitionCounts.values()) {
          r824ArrayWrite(comparison.terminalOutcomeTransitions,
            comparison.terminalOutcomeTransitions.length, transition);
        }
        comparison.status = comparison.matchedCandidateCount === candidateCount
          ? 'complete' : 'incomplete';
        comparison.missingPolicyCellCount = 0;
        if (comparison.status === 'complete') completeComparisonCount += 1;
        r824ArrayWrite(comparisons, comparisons.length, comparison);
      }
    }
  }

  const observedComparisonCount = comparisons.length;
  const incompleteComparisonCount = expectedComparisonCount === null
    ? comparisons.length - completeComparisonCount
    : Math.max(0, expectedComparisonCount - completeComparisonCount);
  const coverageComplete = gridComplete && receiptGridComplete
    && expectedComparisonCount !== null
    && observedComparisonCount === expectedComparisonCount
    && completeComparisonCount === expectedComparisonCount;
  return {
    schema: 'veyra.r824.paired_policy_terminal_outcome_comparison_matrix.v1',
    status: coverageComplete ? 'complete' : 'incomplete',
    pairingRule: 'same_world_state_same_knownness_same_scenario_seed_same_root_candidate_same_simulator_same_utility_evaluator_same_horizon',
    expectedCellCount: Number.isSafeInteger(expectedCellCount) ? expectedCellCount : null,
    observedCellCount: cellSummaries.length,
    expectedWorldCount,
    expectedPolicyCount: policiesPerWorld,
    expectedComparisonCount,
    observedComparisonCount,
    completeComparisonCount,
    incompleteComparisonCount,
    gridComplete,
    receiptGridComplete,
    comparisons,
    evidenceClass: 'simulator_assumption',
    probabilitiesAssigned: false,
    qualification: 'paired_simulator_engine_terminal_outcome_deltas_only_not_observed_opponent_behavior_or_policy_quality_or_wpr'
  };
}

function candidateRowsForMatrix(evaluation, candidateCount, candidateBindingReceipt, worldProvenance, rolloutConfiguration, rolloutConfigurationSha256) {
  const worldInventoryCoverage = normalizeWorldInventoryCoverage(evaluation?.worldInventory);
  const cells = R824_CAPTURED_ARRAY_IS_ARRAY(evaluation?.worldCells) ? evaluation.worldCells : [];
  const expectedCellCount = evaluation?.coverage?.expectedCellCount;
  const gridComplete = evaluation?.coverage?.gridComplete === true
    && Number.isSafeInteger(expectedCellCount)
    && cells.length === expectedCellCount
    && evaluation.coverage.completedCellCount === expectedCellCount;
  const receiptCoverage = evaluation?.continuationReceiptCoverage;
  const receiptGridComplete = receiptCoverage?.complete === true
    && receiptCoverage.expectedReceiptCount === expectedCellCount * candidateCount
    && receiptCoverage.issuedReceiptCount === expectedCellCount * candidateCount
    && receiptCoverage.unavailableReceiptCount === 0
    && receiptCoverage.omittedCellReceiptCount === 0
    && receiptCoverage.notScheduledReceiptCount === 0;

  // worldId is a join key, not evidence of a distinct opponent-state world.
  // Count semantic identities by the producer-bound state and knownness pair,
  // and require that every policy cell for one worldId preserves that pair.
  const worldIdentityById = new Map();
  const stateWorldIdentityKeys = new Set();
  const opponentPolicyIdentityKeys = new Set();
  const worldKnownness = [];
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const cell = cells[cellIndex];
    const worldId = cell?.worldId;
    const worldStateSha256 = cell?.worldStateSha256;
    const knownnessSha256 = cell?.knownnessSha256;
    if (typeof worldId !== 'string' || !worldId.trim()
        || typeof worldStateSha256 !== 'string'
        || !/^[a-f0-9]{64}$/i.test(worldStateSha256)
        || !(knownnessSha256 === null
          || (typeof knownnessSha256 === 'string' && /^[a-f0-9]{64}$/i.test(knownnessSha256)))) {
      fail('STRATEGIC_R824_WORLD_IDENTITY_INVALID',
        'each R824 cell must retain a valid world-state digest and explicit knownness digest/null');
    }
    const stateIdentityKey = JSON.stringify([
      worldStateSha256.toLowerCase(),
      knownnessSha256 === null ? null : knownnessSha256.toLowerCase()
    ]);
    const priorWorldIdentity = worldIdentityById.get(worldId);
    if (priorWorldIdentity && priorWorldIdentity.key !== stateIdentityKey) {
      fail('STRATEGIC_R824_WORLD_IDENTITY_INCONSISTENT',
        'R824 policy cells disagree on the semantic identity of one worldId');
    }
    if (!priorWorldIdentity) {
      const identity = {
        key: stateIdentityKey,
        worldStateSha256: worldStateSha256.toLowerCase(),
        knownnessSha256: knownnessSha256 === null ? null : knownnessSha256.toLowerCase()
      };
      worldIdentityById.set(worldId, identity);
      r824ArrayWrite(worldKnownness, worldKnownness.length, {
        worldId,
        worldStateSha256: identity.worldStateSha256,
        knownnessSha256: identity.knownnessSha256
      });
    }
    stateWorldIdentityKeys.add(stateIdentityKey);

    const policy = cell?.opponentPolicyIdentity;
    if (!policy || typeof policy.id !== 'string' || !policy.id.trim()
        || typeof policy.version !== 'string' || !policy.version.trim()
        || typeof policy.configSha256 !== 'string'
        || !/^[a-f0-9]{64}$/i.test(policy.configSha256)) {
      fail('STRATEGIC_R824_OPPONENT_POLICY_IDENTITY_INVALID',
        'each R824 cell must retain its complete opponent-policy identity');
    }
    opponentPolicyIdentityKeys.add(JSON.stringify([
      policy.id, policy.version, policy.configSha256.toLowerCase()
    ]));
  }

  const stateWorldDiversitySufficient = stateWorldIdentityKeys.size >= 2;
  const opponentPolicyDiversitySufficient = opponentPolicyIdentityKeys.size >= 2;
  let recommendationWithheldReasonCode = null;
  if (!gridComplete) recommendationWithheldReasonCode = 'INCOMPLETE_WORLD_POLICY_GRID';
  else if (!receiptGridComplete) recommendationWithheldReasonCode = 'INCOMPLETE_CONTINUATION_RECEIPT_COVERAGE';
  const conditionalScope = {
    stateWorld: stateWorldDiversitySufficient
      ? 'multiple_semantic_state_worlds' : 'single_semantic_state_world_conditional',
    opponentPolicy: opponentPolicyDiversitySufficient
      ? 'multiple_opponent_policies' : 'single_opponent_policy_conditional'
  };

  const perCandidate = new R824_CAPTURED_ARRAY(candidateCount);
  for (let index = 0; index < candidateCount; index += 1) {
    r824ArrayWrite(perCandidate, index, []);
  }
  const provenanceByWorldId = new R824_CAPTURED_MAP();
  if (R824_CAPTURED_ARRAY_IS_ARRAY(worldProvenance)) {
    for (let index = 0; index < worldProvenance.length; index += 1) {
      const provenance = worldProvenance[index];
      if (provenance && typeof provenance.worldId === 'string') {
        provenanceByWorldId.set(provenance.worldId, provenance);
      }
    }
  }
  const bindingCells = R824_CAPTURED_ARRAY_IS_ARRAY(candidateBindingReceipt?.cells)
    ? candidateBindingReceipt.cells : [];
  const cellSummaries = [];
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const cell = cells[cellIndex];
    const rows = R824_CAPTURED_ARRAY_IS_ARRAY(cell?.candidateOutcomes) ? cell.candidateOutcomes : [];
    if (rows.length !== candidateCount) {
      r824ArrayWrite(cellSummaries, cellSummaries.length, {
        worldId: cell?.worldId ?? null,
        worldStateSha256: cell?.worldStateSha256 ?? null,
        knownnessSha256: cell?.knownnessSha256 ?? null,
        opponentPolicyIdentity: cell?.opponentPolicyIdentity ?? null,
        status: 'candidate_rows_incomplete',
        candidateCount: rows.length
      });
      continue;
    }
    const candidateCells = new R824_CAPTURED_ARRAY(candidateCount);
    let allReceiptsAvailable = true;
    const bindingCell = bindingCells[cellIndex];
    const provenance = provenanceByWorldId.get(cell.worldId);
    if (!bindingCell || bindingCell.worldId !== cell.worldId
        || Runner.hashJson(bindingCell.opponentPolicyIdentity) !== Runner.hashJson(cell.opponentPolicyIdentity)
        || !R824_CAPTURED_ARRAY_IS_ARRAY(bindingCell.candidateRows)
        || bindingCell.candidateRows.length !== candidateCount
        || !provenance
        || provenance.worldStateSha256 !== cell.worldStateSha256
        || provenance.knownnessSha256 !== cell.knownnessSha256) {
      fail('STRATEGIC_R824_POLICY_OUTCOME_BINDING_MISMATCH',
        'candidate outcome cells must bind the matching producer-issued candidate rows and source scenario provenance');
    }
    const sourceWorldIdentity = {
      worldId: cell.worldId,
      worldStateSha256: cell.worldStateSha256,
      knownnessSha256: cell.knownnessSha256,
      evidenceClass: cell.evidenceClass,
      evidenceRef: cell.evidenceRef,
      evidenceSha256: cell.evidenceSha256,
      beliefProviderIdentity: cell.beliefProviderIdentity,
      scenarioMaterializationIdentity: provenance.scenarioMaterializationIdentity,
      scenarioSha256: provenance.scenarioSha256
    };
    for (let index = 0; index < candidateCount; index += 1) {
      const row = rows[index];
      const receipt = row?.continuationReceipt;
      const bindingRow = bindingCell.candidateRows[index];
      let validatedReceipt = null;
      let candidateExecutionIdentitySha256 = null;
      let valid = row?.candidateHandle === 'candidate:' + String(index)
        && row.complete === true
        && row.terminal === true
        && Number.isFinite(row.utility) && row.utility >= 0 && row.utility <= 1
        && row.continuationReceiptStatus === 'issued'
        && Ensemble.isSimulatorCreatedContinuationReceipt(receipt)
        && bindingRow?.candidateIndex === index
        && bindingRow?.candidateHandle === row.candidateHandle
        && typeof bindingRow?.candidateExecutionIdentitySha256 === 'string'
        && /^[a-f0-9]{64}$/i.test(bindingRow.candidateExecutionIdentitySha256);
      if (valid) {
        try {
          validatedReceipt = Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
            candidateHandle: row.candidateHandle,
            sourceWorldId: cell.worldId,
            sourceWorldStateSha256: cell.worldStateSha256,
            knownnessSha256: cell.knownnessSha256,
            sourceWorldIdentity,
            opponentPolicyIdentity: cell.opponentPolicyIdentity,
            simulatorIdentity: cell.simulatorIdentity,
            rolloutConfiguration,
            rolloutConfigurationSha256,
            utilityEvaluatorIdentity: cell.utilityEvaluatorIdentity,
            trajectorySha256: row.trajectorySha256,
            terminalStateSha256: row.finalStateSha256
          });
          candidateExecutionIdentitySha256 = bindingRow.candidateExecutionIdentitySha256;
          const expectedExecutionIdentitySha256 = Runner.hashJson({
            schema: 'veyra.r824.root_candidate_execution_identity.v1',
            executionKey: validatedReceipt.rootCandidate.executionKey
          });
          if (candidateExecutionIdentitySha256 !== expectedExecutionIdentitySha256
              || validatedReceipt.terminalOutcome?.terminalStateSha256 !== row.finalStateSha256) {
            valid = false;
          }
        } catch (_receiptValidationError) {
          valid = false;
        }
      }
      if (valid) {
        r824ArrayWrite(perCandidate[index], perCandidate[index].length, row);
      } else {
        allReceiptsAvailable = false;
        candidateExecutionIdentitySha256 = null;
        validatedReceipt = null;
      }
      r824ArrayWrite(candidateCells, index, {
        candidateIndex: index,
        candidateHandle: row?.candidateHandle ?? null,
        candidateExecutionIdentitySha256,
        utility: Number.isFinite(row?.utility) ? row.utility : null,
        completedPlies: Number.isSafeInteger(row?.completedPlies) ? row.completedPlies : null,
        terminalOutcome: validatedReceipt?.terminalOutcome ?? null,
        finalStateSha256: validatedReceipt?.terminalStateSha256 ?? null,
        trajectorySha256: validatedReceipt?.trajectorySha256 ?? null,
        continuationReceiptStatus: row?.continuationReceiptStatus ?? 'missing',
        receiptAvailable: valid,
        continuationReceipt: receipt ?? null
      });
    }
    r824ArrayWrite(cellSummaries, cellSummaries.length, {
      worldId: cell.worldId,
      worldStateSha256: cell.worldStateSha256,
      knownnessSha256: cell.knownnessSha256,
      scenarioSha256: provenance.scenarioSha256,
      scenarioMaterializationIdentitySha256: Runner.hashJson(provenance.scenarioMaterializationIdentity),
      simulatorIdentitySha256: Runner.hashJson(cell.simulatorIdentity),
      utilityEvaluatorIdentitySha256: Runner.hashJson(cell.utilityEvaluatorIdentity),
      rolloutConfigurationSha256,
      horizonPlies: cell.horizonPlies,
      opponentPolicyIdentity: cell.opponentPolicyIdentity,
      status: allReceiptsAvailable ? 'complete' : 'receipt_or_outcome_incomplete',
      candidateOutcomes: candidateCells
    });
  }
  const pairedPolicyTerminalOutcomeComparisons = buildPairedPolicyTerminalOutcomeComparisons({
    cellSummaries,
    expectedCellCount,
    gridComplete,
    receiptGridComplete,
    candidateCount
  });
  const candidates = new R824_CAPTURED_ARRAY(candidateCount);
  for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
    const rows = perCandidate[candidateIndex];
    const complete = gridComplete && receiptGridComplete
      && rows.length === expectedCellCount;
    let minimumUtility = Infinity;
    let maximumUtility = -Infinity;
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const utility = rows[rowIndex].utility;
      if (utility < minimumUtility) minimumUtility = utility;
      if (utility > maximumUtility) maximumUtility = utility;
    }
    const hasUtilities = rows.length > 0;
    r824ArrayWrite(candidates, candidateIndex, {
      candidateIndex,
      candidateHandle: 'candidate:' + String(candidateIndex),
      complete,
      expectedCellCount: Number.isSafeInteger(expectedCellCount) ? expectedCellCount : null,
      issuedReceiptCount: rows.length,
      utilityRange: hasUtilities ? { min: minimumUtility, max: maximumUtility } : null,
      worstCaseUtility: complete ? minimumUtility : null,
      bestCaseUtility: hasUtilities ? maximumUtility : null
    });
  }
  return {
    gridComplete,
    receiptGridComplete,
    worldInventoryCoverage,
    coverageScope: Object.freeze({
      actorStateWorldInventory: worldInventoryCoverage.scope,
      worldPolicyCellGrid: gridComplete ? 'complete_declared_grid' : 'incomplete_declared_grid',
      continuationReceipts: receiptGridComplete
        ? 'complete_for_declared_grid' : 'incomplete_for_declared_grid'
    }),
    expectedCellCount: Number.isSafeInteger(expectedCellCount) ? expectedCellCount : null,
    completedCellCount: cells.length,
    continuationReceiptCoverage: receiptCoverage ?? null,
    pairedPolicyTerminalOutcomeComparisons,
    worldPolicyDiversity: {
      stateWorldCount: stateWorldIdentityKeys.size,
      worldIdCount: worldIdentityById.size,
      stateWorldDiversitySufficient,
      opponentPolicyCount: opponentPolicyIdentityKeys.size,
      opponentPolicyDiversitySufficient,
      conditionalScope,
      recommendationWithheldReasonCode,
      worldKnownness
    },
    recommendationWithheldReasonCode,
    candidates,
    cells: cellSummaries
  };
}

function evaluateMechanicsWorldWithR824({
  context,
  preflight,
  decisionCursor,
  sourceDecisionPointIdentity,
  mechanicsScenarioId,
  actorId,
  worldIndex,
  legalActions,
  unresolvedRootCandidateCount
}) {
  const rolloutOptions = context.rolloutOptions;
  const expectedCellCount = context.worlds.length * context.opponentPolicies.length;
  if (expectedCellCount > rolloutOptions.maxCells) {
    fail('STRATEGIC_R824_MATRIX_BUDGET_INCOMPLETE',
      'the requested actor-state × policy matrix exceeds rolloutOptions.maxCells');
  }
  const requiredBranches = expectedCellCount * legalActions.length;
  if (requiredBranches > rolloutOptions.maxTotalBranches) {
    fail('STRATEGIC_R824_MATRIX_BUDGET_INCOMPLETE',
      'rolloutOptions.maxTotalBranches cannot cover every candidate in every world-policy cell');
  }
  let hasSourceWorlds = false;
  for (let index = 0; index < context.worlds.length; index += 1) {
    if (context.worlds[index].scenario.syntheticOnly !== true) { hasSourceWorlds = true; break; }
  }
  if (hasSourceWorlds && sourceDecisionPointIdentity == null) {
    fail('STRATEGIC_R824_SOURCE_DECISION_POINT_REQUIRED',
      'source-backed mechanics worlds require an authenticated per-mechanics-world decisionPointIdentity');
  }
  const decisionPointIdentity = buildDecisionPointIdentity(
    preflight, decisionCursor, sourceDecisionPointIdentity
  );
  for (let index = 0; index < context.worlds.length; index += 1) {
    const world = context.worlds[index];
    if (world.scenario.syntheticOnly !== true) {
      if (!world.decisionPointIdentity
          || Runner.hashJson(world.decisionPointIdentity) !== Runner.hashJson(decisionPointIdentity)) {
        fail('STRATEGIC_R824_SOURCE_DECISION_POINT_MISMATCH',
          'source-backed actor-state worlds must bind the exact authenticated mechanics-world decision point');
      }
    }
  }
  const rolloutResult = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
    worlds: context.worlds,
    opponentPolicies: context.opponentPolicies,
    legalActionsProvider: context.legalActionsProvider,
    verifiedRootLegalActions: preflight.legalActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity: context.legalActionProviderIdentity,
    beliefProviderIdentity: context.beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: context.worldInventory,
    ...rolloutOptions,
    chaosEruptionInputsProvider: context.chaosEruptionInputsProvider,
    chaosRecoveryHealMultiplierProvider: context.chaosRecoveryHealMultiplierProvider,
    chaosOwnerStartProviderId: context.chaosOwnerStartProviderIdentity?.id ?? null,
    chaosOwnerStartProviderConfigHash: context.chaosOwnerStartProviderIdentity?.configSha256 ?? null
  });
  assertR824CallerIntrinsicsIntact();
  Ensemble.validateCandidateSetBindingEnvelope(rolloutResult, {
    verifiedRootLegalActions: preflight.legalActions,
    decisionPointIdentity
  });
  const evaluation = rolloutResult.output?.evaluation;
  if (!evaluation || evaluation.schema !== Ensemble.EVALUATION_SCHEMA) {
    fail('STRATEGIC_R824_EVALUATION_SCHEMA_INVALID',
      'R824 producer did not return its maintained evaluation schema');
  }
  const candidateMatrix = candidateRowsForMatrix(
    evaluation,
    preflight.legalActions.length,
    rolloutResult.receipt,
    rolloutResult.output?.diagnostics?.worldProvenance,
    rolloutResult.output?.diagnostics?.rolloutConfiguration,
    rolloutResult.output?.diagnostics?.rolloutConfigurationSha256
  );
  const rankedActions = new R824_CAPTURED_ARRAY(legalActions.length);
  for (let candidateIndex = 0; candidateIndex < legalActions.length; candidateIndex += 1) {
    const action = legalActions[candidateIndex];
    const matrixRow = candidateMatrix.candidates[candidateIndex];
    const rankingEligible = unresolvedRootCandidateCount === 0 && matrixRow?.complete === true;
    r824ArrayWrite(rankedActions, candidateIndex, {
      action,
      rankingEligible,
      decisionScore: rankingEligible ? matrixRow.worstCaseUtility : null,
      decisionBasis: rankingEligible
        ? 'r824_min_terminal_utility_across_actor_state_and_opponent_policy_cells'
        : unresolvedRootCandidateCount > 0
          ? 'r824_withheld_unresolved_root_candidate_outcomes'
          : 'r824_withheld_incomplete_continuation_or_receipt_coverage'
    });
  }
  return {
    rankedActions,
    diagnostics: {
      worldIndex,
      scenarioId: String(mechanicsScenarioId),
      status: unresolvedRootCandidateCount > 0
        ? 'withheld_unresolved_root_candidate_outcomes'
        : (!candidateMatrix.gridComplete || !candidateMatrix.receiptGridComplete)
          ? 'incomplete'
          : candidateMatrix.recommendationWithheldReasonCode
            ? 'withheld_' + candidateMatrix.recommendationWithheldReasonCode.toLowerCase()
            : 'complete',
      decisionPointIdentity,
      matrix: candidateMatrix,
      worldInventoryCoverage: candidateMatrix.worldInventoryCoverage,
      coverageScope: candidateMatrix.coverageScope,
      producerDiagnostics: rolloutResult.output.diagnostics,
      candidateSetBindingReceipt: rolloutResult.receipt,
      candidateSetBindingEnvelopeSha256: rolloutResult.receipt?.envelopeSha256 ?? null
    }
  };
}

function evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies(input = {}) {
  assertR824CallerIntrinsicsIntact();
  const options = ownDataRecord(input, 'input', new Set([
    'hypothesisSet', 'actorId', 'baselineLegalActions', 'rolloutContextProvider'
  ]), ['hypothesisSet', 'actorId', 'rolloutContextProvider']);
  if (typeof options.actorId !== 'string' || !options.actorId.trim()) {
    throw new R824_CAPTURED_TYPE_ERROR('actorId must be a nonempty controlled actor ID string');
  }
  const actorId = options.actorId;
  if (typeof options.rolloutContextProvider !== 'function') {
    throw new R824_CAPTURED_TYPE_ERROR('rolloutContextProvider must be a synchronous mechanics-world R824 context provider');
  }
  const baselineLegalActions = options.baselineLegalActions == null
    ? []
    : snapshotPlainDataTree(
      denseArray(options.baselineLegalActions, 'baselineLegalActions'),
      'baselineLegalActions'
    );
  const contextByWorldIndex = new Map();
  const diagnosticsByWorldIndex = new Map();

  const ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: options.hypothesisSet,
    actorId,
    legalActions: baselineLegalActions,
    candidateSetProvider({ initialState, scenario, worldIndex }) {
      const scenarioContext = Object.freeze({
        scenarioId: String(scenario.scenarioId),
        hypothesisTrace: structuredClone(scenario.hypothesisTrace || []),
        hypothesisOnly: scenario.hypothesisOnly === true,
        ...(scenario.manaShieldResidualExpiryPolicy !== undefined ? {
          manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy
        } : {})
      });
      const supplied = invokeR824CallerCallback(options.rolloutContextProvider, options, [{
        actorId,
        initialState: structuredClone(initialState),
        scenario: scenarioContext,
        worldIndex
      }]);
      const label = 'rolloutContextProvider world ' + worldIndex;
      const context = normalizeContext(supplied, label);
      const manaShieldResidualExpiryPolicy = scenario.manaShieldResidualExpiryPolicy;
      if (manaShieldResidualExpiryPolicy !== undefined) {
        if (manaShieldResidualExpiryPolicy !== 'discard_residual'
            && manaShieldResidualExpiryPolicy !== 'retain_as_generic_shield') {
          fail('STRATEGIC_R824_MANA_SHIELD_EXPIRY_POLICY_INVALID',
            'R824 received an unsupported trusted Mana Shield residual-expiry assumption');
        }
        for (let worldIndex = 0; worldIndex < context.worlds.length; worldIndex += 1) {
          const engineScenario = context.worlds[worldIndex].scenario;
          if (!engineScenario || engineScenario.syntheticOnly !== true) {
            fail('STRATEGIC_R824_MANA_SHIELD_EXPIRY_POLICY_NON_SYNTHETIC_WORLD',
              'R824 Mana Shield residual-expiry assumptions may only enter synthetic Engine scenarios');
          }
          if (R824_CAPTURED_REFLECT_APPLY(
            R824_CAPTURED_OBJECT_HAS_OWN_PROPERTY, engineScenario, ['manaShieldResidualExpiryPolicy']
          ) && engineScenario.manaShieldResidualExpiryPolicy !== manaShieldResidualExpiryPolicy) {
            fail('STRATEGIC_R824_MANA_SHIELD_EXPIRY_POLICY_MISMATCH',
              'R824 rollout context conflicts with the trusted per-world Mana Shield residual-expiry assumption');
          }
          engineScenario.manaShieldResidualExpiryPolicy = manaShieldResidualExpiryPolicy;
        }
      }
      const side = assertSharedOwnerState(initialState, context.worlds, actorId, label);
      const preflight = Runner.prepareCounterfactualRootDecision({
        scenario: context.worlds[0].scenario,
        legalActionsProvider: context.legalActionsProvider,
        perspectiveSide: side,
        continuationPolicy: context.rolloutOptions.continuationPolicy,
        maxCandidates: context.rolloutOptions.maxCandidates,
        allowExplicitNativeEmptySet: true,
        chaosEruptionInputsProvider: context.chaosEruptionInputsProvider,
        chaosRecoveryHealMultiplierProvider: context.chaosRecoveryHealMultiplierProvider
      });
      assertR824CallerIntrinsicsIntact();
      if (preflight.actorId !== actorId || preflight.side !== side) {
        fail('STRATEGIC_R824_MECHANICS_ROOT_ACTOR_MISMATCH',
          'R173 preflight returned a different controlled root actor or side');
      }
      const record = {
        scenarioId: String(scenario.scenarioId),
        context,
        preflight,
        side
      };
      contextByWorldIndex.set(worldIndex, record);
      return {
        legalActions: preflight.legalActions,
        complete: preflight.legalActionSet.completeUnderProviderContract,
        metadata: candidateDispositionMetadata(preflight)
      };
    },
    scoreScenario({ legalActions, scenario, worldIndex }) {
      const prepared = contextByWorldIndex.get(worldIndex);
      if (!prepared || prepared.scenarioId !== String(scenario.scenarioId)) {
        fail('STRATEGIC_R824_MECHANICS_WORLD_CONTEXT_MISSING',
          'the mechanics-world R824 context was not prepared exactly once before scoring');
      }
      if (!orderedCandidateIdentityMatches(legalActions, prepared.preflight.legalActions)) {
        const scoreableKeys = new Set();
        for (let index = 0; index < legalActions.length; index += 1) {
          scoreableKeys.add(LiveHypothesis.candidateExecutionIdentity(legalActions[index]));
        }
        let unresolvedCount = 0;
        for (let index = 0; index < prepared.preflight.legalActions.length; index += 1) {
          if (!scoreableKeys.has(
            LiveHypothesis.candidateExecutionIdentity(prepared.preflight.legalActions[index])
          )) unresolvedCount += 1;
        }
        const diagnostics = {
          worldIndex,
          scenarioId: prepared.scenarioId,
          status: 'withheld_unresolved_or_filtered_root_candidate_set',
          expectedCandidateCount: prepared.preflight.legalActions.length,
          scoreableCandidateCount: legalActions.length,
          unresolvedRootCandidateCount: Math.max(0, unresolvedCount),
          decisionPointIdentity: null,
          matrix: null,
          candidateSetBindingReceipt: null,
          candidateSetBindingEnvelopeSha256: null
        };
        diagnosticsByWorldIndex.set(worldIndex, diagnostics);
        const rankedActions = new R824_CAPTURED_ARRAY(legalActions.length);
        for (let index = 0; index < legalActions.length; index += 1) {
          r824ArrayWrite(rankedActions, index, {
            action: legalActions[index],
            rankingEligible: false,
            decisionScore: null,
            decisionBasis: 'r824_withheld_unresolved_or_filtered_root_candidate_set'
          });
        }
        return { rankedActions };
      }
      if (prepared.preflight.legalActionSet.completeUnderProviderContract !== true) {
        const diagnostics = {
          worldIndex,
          scenarioId: prepared.scenarioId,
          status: 'withheld_incomplete_engine_candidate_enumeration',
          expectedCandidateCount: prepared.preflight.legalActions.length,
          scoreableCandidateCount: legalActions.length,
          unresolvedRootCandidateCount: 0,
          decisionPointIdentity: null,
          matrix: null,
          candidateSetBindingReceipt: null,
          candidateSetBindingEnvelopeSha256: null
        };
        diagnosticsByWorldIndex.set(worldIndex, diagnostics);
        const rankedActions = new R824_CAPTURED_ARRAY(legalActions.length);
        for (let index = 0; index < legalActions.length; index += 1) {
          r824ArrayWrite(rankedActions, index, {
            action: legalActions[index],
            rankingEligible: false,
            decisionScore: null,
            decisionBasis: 'r824_withheld_incomplete_engine_candidate_enumeration'
          });
        }
        return { rankedActions };
      }
      const evaluated = evaluateMechanicsWorldWithR824({
        context: prepared.context,
        preflight: prepared.preflight,
        decisionCursor: prepared.context.decisionCursor,
        sourceDecisionPointIdentity: prepared.context.decisionPointIdentity,
        mechanicsScenarioId: prepared.scenarioId,
        actorId,
        worldIndex,
        legalActions,
        unresolvedRootCandidateCount: 0
      });
      diagnosticsByWorldIndex.set(worldIndex, evaluated.diagnostics);
      return { rankedActions: evaluated.rankedActions };
    }
  });

  const scenarios = options.hypothesisSet.scenarios || [];
  const worldPolicyEvaluations = new R824_CAPTURED_ARRAY(scenarios.length);
  for (let worldIndex = 0; worldIndex < scenarios.length; worldIndex += 1) {
    const scenario = scenarios[worldIndex];
    const diagnostic = diagnosticsByWorldIndex.get(worldIndex);
    r824ArrayWrite(worldPolicyEvaluations, worldIndex, diagnostic || {
      worldIndex,
      scenarioId: String(scenario.scenarioId),
      status: 'not_scored_no_outcome_resolvable_candidates',
      expectedCandidateCount: 0,
      scoreableCandidateCount: 0,
      unresolvedRootCandidateCount: 0,
      decisionPointIdentity: null,
      matrix: null,
      candidateSetBindingReceipt: null,
      candidateSetBindingEnvelopeSha256: null
    });
  }
  const rankedCandidates = new R824_CAPTURED_ARRAY(ranking.rankedCandidates.length);
  for (let candidateIndex = 0; candidateIndex < ranking.rankedCandidates.length; candidateIndex += 1) {
    const candidate = ranking.rankedCandidates[candidateIndex];
    const availability = new R824_CAPTURED_ARRAY(candidate.availabilityByWorld.length);
    for (let worldIndex = 0; worldIndex < candidate.availabilityByWorld.length; worldIndex += 1) {
      const world = candidate.availabilityByWorld[worldIndex];
      let candidateDisposition = world.candidateDisposition;
      if (candidateDisposition
          && candidateDisposition.legalityStatus === 'verified_current_viewer_provider') {
        candidateDisposition = {
          ...candidateDisposition,
          legalityStatus: 'engine_projected_mechanics_hypothesis_not_server_authenticated'
        };
      }
      r824ArrayWrite(availability, worldIndex, {
        ...world,
        ...(candidateDisposition ? { candidateDisposition } : {})
      });
    }
    r824ArrayWrite(rankedCandidates, candidateIndex, {
      ...candidate,
      availabilityByWorld: availability
    });
  }
  const hypothesisRanking = { ...ranking, rankedCandidates };
  return {
    schema: RESULT_SCHEMA,
    status: 'conditional_mechanics_actor_state_and_policy_analysis',
    actorId,
    ranking: hypothesisRanking,
    worldPolicyEvaluations,
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false,
    qualification: 'mechanics-world Engine candidate subsets and R824 continuation receipts are conditional simulator evidence; they do not create server legality, current-viewer authorization, or action-write permission'
  };
}

module.exports = Object.freeze({
  RESULT_SCHEMA,
  evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies
});
