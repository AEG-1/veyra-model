'use strict';

const NativeActionCatalog = __require('src/actions/native_action_catalog.js');

const HYPOTHESIS_SET_SCHEMA = 'veyra.live_mechanics_hypothesis_set.v1';
const LIVE_RANKING_SCHEMA = 'veyra.live_hypothesis_candidate_ranking.v1';

// The Native empty-set proof is evaluated after caller-supplied provider traps.
// Capture the minimal descriptor/array/numeric operations it needs up front.
const LIVE_EMPTY_SET_ARRAY_IS_ARRAY = Array.isArray;
const LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR = Array;
const LIVE_EMPTY_SET_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const LIVE_EMPTY_SET_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const LIVE_EMPTY_SET_DEFINE_PROPERTY = Object.defineProperty;
const LIVE_EMPTY_SET_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const LIVE_EMPTY_SET_REFLECT_APPLY = Reflect.apply;
const LIVE_EMPTY_SET_STRING_CHAR_CODE_AT = String.prototype.charCodeAt;


// Capture the proof-path primitives before caller-provided candidate providers
// can execute same-realm Proxy traps and poison page collection methods.
const LIVE_EMPTY_ARRAY_IS_ARRAY = Array.isArray;
const LIVE_EMPTY_ARRAY_PROTOTYPE = Array.prototype;
const LIVE_EMPTY_OBJECT_PROTOTYPE = Object.prototype;
const LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const LIVE_EMPTY_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const LIVE_EMPTY_REFLECT_OWN_KEYS = Reflect.ownKeys;
const LIVE_EMPTY_REFLECT_APPLY = Reflect.apply;
const LIVE_EMPTY_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const LIVE_EMPTY_NUMBER = Number;
const LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER = LIVE_EMPTY_NUMBER.isSafeInteger;
const LIVE_EMPTY_NUMBER_MAX_SAFE_INTEGER = LIVE_EMPTY_NUMBER.MAX_SAFE_INTEGER;
const LIVE_EMPTY_MATH_ROUND = Math.round;
const LIVE_EMPTY_STRING = String;
const LIVE_EMPTY_JSON = JSON;
const LIVE_EMPTY_JSON_STRINGIFY = JSON.stringify;
const LIVE_EMPTY_STRING_TRIM = String.prototype.trim;
const LIVE_EMPTY_STRING_CHAR_CODE_AT = String.prototype.charCodeAt;
const LIVE_EMPTY_OBJECT_DEFINE_PROPERTY = Object.defineProperty;

function liveEmptyJsonStringify(value) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_EMPTY_JSON_STRINGIFY, LIVE_EMPTY_JSON, [value]);
}

// Array slot publication must not use [[Set]] after caller-owned Proxy traps.
// An inherited numeric setter on Array.prototype can otherwise swallow a
// detached roster or scenario row even when every source read was descriptor-safe.
function liveEmptyArrayWrite(array, index, value) {
  LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(array, LIVE_EMPTY_STRING(index), {
    value, enumerable: true, configurable: true, writable: true
  });
  return value;
}
function liveEmptyArrayAppend(array, value) {
  liveEmptyArrayWrite(array, array.length, value);
  return array.length;
}

 // Capture the complete synchronous scorer boundary before any per-world
 // candidate provider can execute a page-owned Proxy trap. The scorer uses
 // ordinary Array/Map/Set operations after this boundary, so any same-realm
 // mutation must be detected before those operations are reached.
const LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS = Object.getOwnPropertyDescriptors;
const LIVE_PROVIDER_OBJECT_CREATE = Object.create;
const LIVE_PROVIDER_TYPE_ERROR = TypeError;
const LIVE_PROVIDER_STRING = String;
const LIVE_PROVIDER_NUMBER_IS_FINITE = Number.isFinite;
const LIVE_PROVIDER_OBJECT_IS = Object.is;
const LIVE_PROVIDER_OBJECT_FREEZE = Object.freeze;

// Capture collection operations used by the shared hypothesis scorer. Provider
// callbacks may run same-realm Proxy traps before scoring resumes, so no later
// Array/Map/Set/String prototype dispatch may trust the mutable page realm.
const LIVE_PROVIDER_ARRAY = Array;
const LIVE_PROVIDER_ARRAY_MAP = Array.prototype.map;
const LIVE_PROVIDER_ARRAY_FILTER = Array.prototype.filter;
const LIVE_PROVIDER_ARRAY_FIND = Array.prototype.find;
const LIVE_PROVIDER_ARRAY_SOME = Array.prototype.some;
const LIVE_PROVIDER_ARRAY_EVERY = Array.prototype.every;
const LIVE_PROVIDER_ARRAY_FLAT_MAP = Array.prototype.flatMap;
const LIVE_PROVIDER_ARRAY_SLICE = Array.prototype.slice;
const LIVE_PROVIDER_ARRAY_PUSH = Array.prototype.push;
const LIVE_PROVIDER_ARRAY_SORT = Array.prototype.sort;
const LIVE_PROVIDER_ARRAY_INCLUDES = Array.prototype.includes;
const LIVE_PROVIDER_ARRAY_JOIN = Array.prototype.join;
const LIVE_PROVIDER_SET = Set;
const LIVE_PROVIDER_SET_HAS = Set.prototype.has;
const LIVE_PROVIDER_SET_ADD = Set.prototype.add;
const LIVE_PROVIDER_MAP = Map;
const LIVE_PROVIDER_MAP_HAS = Map.prototype.has;
const LIVE_PROVIDER_MAP_GET = Map.prototype.get;
const LIVE_PROVIDER_MAP_SET = Map.prototype.set;
const LIVE_PROVIDER_WEAK_MAP = WeakMap;
const LIVE_PROVIDER_WEAK_MAP_HAS = WeakMap.prototype.has;
const LIVE_PROVIDER_WEAK_MAP_GET = WeakMap.prototype.get;
const LIVE_PROVIDER_WEAK_MAP_SET = WeakMap.prototype.set;
const LIVE_PROVIDER_WEAK_SET = WeakSet;
const LIVE_PROVIDER_WEAK_SET_HAS = WeakSet.prototype.has;
const LIVE_PROVIDER_WEAK_SET_ADD = WeakSet.prototype.add;
// Only errors created by this module may carry the internal intrinsic-mutation classification.
const LIVE_PROVIDER_INTERNAL_INTRINSIC_FAILURES = new LIVE_PROVIDER_WEAK_SET();
const LIVE_PROVIDER_STRING_TRIM = String.prototype.trim;
const LIVE_PROVIDER_STRING_STARTS_WITH = String.prototype.startsWith;

function liveProviderArrayMap(array, callback) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_ARRAY_MAP, array, [callback]);
}
function liveProviderArrayFilter(array, callback) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_ARRAY_FILTER, array, [callback]);
}
function liveProviderArrayFind(array, callback) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_ARRAY_FIND, array, [callback]);
}
function liveProviderArraySome(array, callback) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_ARRAY_SOME, array, [callback]);
}
function liveProviderArrayEvery(array, callback) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_ARRAY_EVERY, array, [callback]);
}
function liveProviderArrayFlatMap(array, callback) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_ARRAY_FLAT_MAP, array, [callback]);
}
function liveProviderArraySlice(array, start, end) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(
    LIVE_PROVIDER_ARRAY_SLICE, array, end === undefined ? [start] : [start, end]);
}
function liveProviderArrayPush(array, value) {
  return liveEmptyArrayAppend(array, value);
}
function liveProviderArraySort(array, compare) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_ARRAY_SORT, array, [compare]);
}
function liveProviderArrayIncludes(array, value) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_ARRAY_INCLUDES, array, [value]);
}
function liveProviderArrayJoin(array, separator) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_ARRAY_JOIN, array,
    separator === undefined ? [] : [separator]);
}
function liveProviderUniqueArray(values) {
  const seen = new LIVE_PROVIDER_SET();
  const unique = new LIVE_PROVIDER_ARRAY();
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (!liveProviderSetHas(seen, value)) {
      liveProviderSetAdd(seen, value);
      liveProviderArrayPush(unique, value);
    }
  }
  return unique;
}
function liveProviderSetHas(set, value) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_SET_HAS, set, [value]);
}
function liveProviderSetAdd(set, value) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_SET_ADD, set, [value]);
}
function liveProviderSetFromArray(values) {
  const result = new LIVE_PROVIDER_SET();
  for (let index = 0; index < values.length; index += 1) {
    liveProviderSetAdd(result, values[index]);
  }
  return result;
}
const EVIDENCE_CLASSES = liveProviderSetFromArray(['observed_context', 'cross_source_inference', 'simulator_assumption']);
function liveProviderMapHas(map, key) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_MAP_HAS, map, [key]);
}
function liveProviderMapGet(map, key) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_MAP_GET, map, [key]);
}
function liveProviderMapSet(map, key, value) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_MAP_SET, map, [key, value]);
}
function liveProviderWeakMapHas(map, key) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_WEAK_MAP_HAS, map, [key]);
}
function liveProviderWeakMapGet(map, key) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_WEAK_MAP_GET, map, [key]);
}
function liveProviderWeakMapSet(map, key, value) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_WEAK_MAP_SET, map, [key, value]);
}
function liveProviderWeakSetHas(set, value) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_WEAK_SET_HAS, set, [value]);
}
function liveProviderWeakSetAdd(set, value) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_WEAK_SET_ADD, set, [value]);
}
function liveProviderStringTrim(value) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_STRING_TRIM, value, []);
}
function liveProviderStringStartsWith(value, prefix) {
  return LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_PROVIDER_STRING_STARTS_WITH, value, [prefix]);
}

function captureLiveProviderIntrinsicSnapshot(target, label) {
  const keys = LIVE_EMPTY_REFLECT_OWN_KEYS(target);
  const entries = new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(keys.length);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    liveEmptyArrayWrite(entries, index, {
      key,
      descriptor: LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(target, key)
    });
  }
  return { target, label, entries };
}

const LIVE_PROVIDER_INTRINSIC_TARGETS = [
  [Array.prototype, 'Array.prototype'],
  [Array, 'Array'],
  [Object.prototype, 'Object.prototype'],
  [Object, 'Object'],
  [Set.prototype, 'Set.prototype'],
  [Set, 'Set'],
  [Map.prototype, 'Map.prototype'],
  [Map, 'Map'],
  [WeakSet.prototype, 'WeakSet.prototype'],
  [WeakSet, 'WeakSet'],
  [WeakMap.prototype, 'WeakMap.prototype'],
  [WeakMap, 'WeakMap'],
  [Number.prototype, 'Number.prototype'],
  [Number, 'Number'],
  [String.prototype, 'String.prototype'],
  [String, 'String'],
  [RegExp.prototype, 'RegExp.prototype'],
  [RegExp, 'RegExp'],
  [Function.prototype, 'Function.prototype'],
  [Reflect, 'Reflect'],
  [Math, 'Math'],
  [JSON, 'JSON'],
  [Promise.prototype, 'Promise.prototype'],
  [Promise, 'Promise']
];
const LIVE_PROVIDER_INTRINSIC_SNAPSHOTS =
  new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(LIVE_PROVIDER_INTRINSIC_TARGETS.length);
for (let index = 0; index < LIVE_PROVIDER_INTRINSIC_TARGETS.length; index += 1) {
  const target = LIVE_PROVIDER_INTRINSIC_TARGETS[index];
  liveEmptyArrayWrite(LIVE_PROVIDER_INTRINSIC_SNAPSHOTS, index,
    captureLiveProviderIntrinsicSnapshot(target[0], target[1]));
}
const LIVE_PROVIDER_GLOBAL_BINDING_NAMES = [
  'Array', 'Object', 'Set', 'Map', 'WeakSet', 'WeakMap', 'Number',
  'String', 'RegExp', 'Reflect', 'Math', 'JSON', 'Symbol', 'Function',
  'Error', 'TypeError', 'Promise'
];
const LIVE_PROVIDER_GLOBAL_BINDING_DESCRIPTORS =
  new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(LIVE_PROVIDER_GLOBAL_BINDING_NAMES.length);
for (let index = 0; index < LIVE_PROVIDER_GLOBAL_BINDING_NAMES.length; index += 1) {
  liveEmptyArrayWrite(LIVE_PROVIDER_GLOBAL_BINDING_DESCRIPTORS, index,
    LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(globalThis, LIVE_PROVIDER_GLOBAL_BINDING_NAMES[index]));
}

function sameLiveProviderDescriptor(actual, expected) {
  if (actual == null || expected == null) return actual === expected;
  const actualHasValue = LIVE_EMPTY_REFLECT_APPLY(
    LIVE_EMPTY_HAS_OWN_PROPERTY, actual, ['value']);
  const expectedHasValue = LIVE_EMPTY_REFLECT_APPLY(
    LIVE_EMPTY_HAS_OWN_PROPERTY, expected, ['value']);
  if (actualHasValue !== expectedHasValue
      || actual.enumerable !== expected.enumerable
      || actual.configurable !== expected.configurable) return false;
  if (actualHasValue) {
    return LIVE_PROVIDER_OBJECT_IS(actual.value, expected.value)
      && actual.writable === expected.writable;
  }
  return LIVE_PROVIDER_OBJECT_IS(actual.get, expected.get)
    && LIVE_PROVIDER_OBJECT_IS(actual.set, expected.set);
}

function failLiveProviderIntrinsicMutation(label) {
  const error = new LIVE_PROVIDER_TYPE_ERROR(
    'a current-viewer candidate provider changed same-realm intrinsics during ' + label);
  error.code = 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED';
  liveProviderWeakSetAdd(LIVE_PROVIDER_INTERNAL_INTRINSIC_FAILURES, error);
  throw error;
}

function liveProviderOwnErrorCode(error) {
  if (error === null || (typeof error !== 'object' && typeof error !== 'function')) {
    return undefined;
  }
  try {
    const descriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(error, 'code');
    if (!descriptor
        || !LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_EMPTY_SET_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      return undefined;
    }
    return descriptor.value;
  } catch (_reflectionError) {
    return undefined;
  }
}

function captureLiveProviderIntegrityBaseline() {
  const snapshots = new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(LIVE_PROVIDER_INTRINSIC_TARGETS.length);
  for (let index = 0; index < LIVE_PROVIDER_INTRINSIC_TARGETS.length; index += 1) {
    const target = LIVE_PROVIDER_INTRINSIC_TARGETS[index];
    liveEmptyArrayWrite(snapshots, index, captureLiveProviderIntrinsicSnapshot(target[0], target[1]));
  }
  const globalBindings = new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(LIVE_PROVIDER_GLOBAL_BINDING_NAMES.length);
  for (let index = 0; index < LIVE_PROVIDER_GLOBAL_BINDING_NAMES.length; index += 1) {
    liveEmptyArrayWrite(globalBindings, index,
      LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(globalThis, LIVE_PROVIDER_GLOBAL_BINDING_NAMES[index]));
  }
  return { snapshots, globalBindings };
}

function assertLiveProviderIntrinsicsIntact(
  label = 'candidate snapshot', integrityBaseline = null
) {
  const expectedSnapshots = integrityBaseline?.snapshots || LIVE_PROVIDER_INTRINSIC_SNAPSHOTS;
  const expectedGlobalBindings =
    integrityBaseline?.globalBindings || LIVE_PROVIDER_GLOBAL_BINDING_DESCRIPTORS;
  for (let snapshotIndex = 0;
    snapshotIndex < expectedSnapshots.length; snapshotIndex += 1) {
    const snapshot = expectedSnapshots[snapshotIndex];
    const currentKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(snapshot.target);
    if (currentKeys.length !== snapshot.entries.length) {
      failLiveProviderIntrinsicMutation(label + ' (' + snapshot.label + ' key count)');
    }
    for (let entryIndex = 0; entryIndex < snapshot.entries.length; entryIndex += 1) {
      const expected = snapshot.entries[entryIndex];
      let keyFound = false;
      for (let currentIndex = 0; currentIndex < currentKeys.length; currentIndex += 1) {
        if (LIVE_PROVIDER_OBJECT_IS(currentKeys[currentIndex], expected.key)) {
          keyFound = true;
          break;
        }
      }
      if (!keyFound) failLiveProviderIntrinsicMutation(label + ' (' + snapshot.label + ' key)');
      const actual = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(snapshot.target, expected.key);
      if (!sameLiveProviderDescriptor(actual, expected.descriptor)) {
        failLiveProviderIntrinsicMutation(
          label + ' (' + snapshot.label + '.' + LIVE_PROVIDER_STRING(expected.key) + ')');
      }
    }
  }
  for (let index = 0; index < LIVE_PROVIDER_GLOBAL_BINDING_NAMES.length; index += 1) {
    const name = LIVE_PROVIDER_GLOBAL_BINDING_NAMES[index];
    const actual = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(globalThis, name);
    if (!sameLiveProviderDescriptor(actual, expectedGlobalBindings[index])) {
      failLiveProviderIntrinsicMutation(label + ' (global ' + name + ')');
    }
  }
}

function snapshotLiveProviderData(value, label, state, depth = 0, integrityBaseline = null) {
  state.nodes += 1;
  if (state.nodes > 100000 || depth > 24) {
    throw new LIVE_PROVIDER_TYPE_ERROR(label + ' exceeds the bounded Native candidate snapshot size');
  }
  if (value === null || value === undefined
      || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!LIVE_PROVIDER_NUMBER_IS_FINITE(value)) {
      throw new LIVE_PROVIDER_TYPE_ERROR(label + ' contains a non-finite number');
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new LIVE_PROVIDER_TYPE_ERROR(label + ' contains a non-data value');
  }
  for (let index = 0; index < state.activeCount; index += 1) {
    if (state.active[index] === value) {
      throw new LIVE_PROVIDER_TYPE_ERROR(label + ' contains a cyclic record');
    }
  }
  LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(state.active, LIVE_PROVIDER_STRING(state.activeCount), {
    value, enumerable: true, configurable: true, writable: true
  });
  state.activeCount += 1;
  try {
    let isArray;
    let prototype;
    let descriptors;
    try {
      isArray = LIVE_EMPTY_ARRAY_IS_ARRAY(value);
      prototype = LIVE_EMPTY_GET_PROTOTYPE_OF(value);
      descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
    } catch (_reflectionError) {
      assertLiveProviderIntrinsicsIntact(label + ' reflection failure', integrityBaseline);
      throw new LIVE_PROVIDER_TYPE_ERROR(label + ' own-data snapshot failed');
    }
    // Every operation below uses captured descriptor/array/string/definition
    // primitives and own-data reads. A nested Proxy may poison the realm, but
    // cannot affect this traversal; the root boundary checks the complete
    // intrinsic set once after the detached snapshot is complete.
    const keys = LIVE_EMPTY_REFLECT_OWN_KEYS(descriptors);
    if (isArray) {
      if (prototype !== LIVE_EMPTY_ARRAY_PROTOTYPE) {
        throw new LIVE_PROVIDER_TYPE_ERROR(label + ' must be an ordinary array');
      }
      const lengthTableEntry = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(descriptors, 'length');
      const lengthDescriptor = lengthTableEntry
        && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, lengthTableEntry, ['value'])
        ? lengthTableEntry.value : null;
      const length = lengthDescriptor?.value;
      const metadataTableEntry = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(
        descriptors, '_nativeDecisionMetadata');
      const metadataDescriptor = metadataTableEntry
        && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, metadataTableEntry, ['value'])
        ? metadataTableEntry.value : undefined;
      const hasMetadata = metadataDescriptor !== undefined;
      if (!lengthDescriptor
          || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
          || lengthDescriptor.enumerable !== false
          || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(length)
          || length < 0 || length > 10000
          || keys.length !== length + 1 + (hasMetadata ? 1 : 0)) {
        throw new LIVE_PROVIDER_TYPE_ERROR(label + ' must be a dense own-data array');
      }
      const output = new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(length);
      for (let index = 0; index < length; index += 1) {
        const tableEntry = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(
          descriptors, LIVE_PROVIDER_STRING(index));
        const descriptor = tableEntry
          && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, tableEntry, ['value'])
          ? tableEntry.value : null;
        if (!descriptor || descriptor.enumerable !== true
            || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) {
          throw new LIVE_PROVIDER_TYPE_ERROR(label + '[' + index + '] must be an enumerable own-data element');
        }
        LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(output, LIVE_PROVIDER_STRING(index), {
          value: snapshotLiveProviderData(descriptor.value, label + '[' + index + ']', state, depth + 1, integrityBaseline),
          enumerable: true,
          configurable: true,
          writable: true
        });
      }
      if (hasMetadata) {
        if (!LIVE_EMPTY_REFLECT_APPLY(
          LIVE_EMPTY_HAS_OWN_PROPERTY, metadataDescriptor, ['value'])) {
          throw new LIVE_PROVIDER_TYPE_ERROR(label + '._nativeDecisionMetadata must be own data');
        }
        LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(output, '_nativeDecisionMetadata', {
          value: snapshotLiveProviderData(
            metadataDescriptor.value, label + '._nativeDecisionMetadata', state, depth + 1, integrityBaseline),
          enumerable: metadataDescriptor.enumerable === true,
          configurable: true,
          writable: true
        });
      }
      return output;
    }
    if (prototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && prototype !== null) {
      throw new LIVE_PROVIDER_TYPE_ERROR(label + ' must be a plain own-data record');
    }
    if (keys.length > 10000) {
      throw new LIVE_PROVIDER_TYPE_ERROR(label + ' exceeds the bounded record member count');
    }
    const output = LIVE_PROVIDER_OBJECT_CREATE(prototype);
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      const tableEntry = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(descriptors, key);
      const descriptor = tableEntry
        && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, tableEntry, ['value'])
        ? tableEntry.value : null;
      if (typeof key !== 'string') {
        // Native transport metadata carries non-enumerable symbol sidecars
        // for its already-validated action array/count. They are transport
        // capabilities, not scorer input. Preserve the public string-key
        // metadata while rejecting any enumerable symbol payload.
        if (typeof key === 'symbol' && descriptor && descriptor.enumerable === false) continue;
        throw new LIVE_PROVIDER_TYPE_ERROR(label + ' contains an enumerable or malformed symbol member');
      }
      if (!descriptor
          || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) {
        throw new LIVE_PROVIDER_TYPE_ERROR(label + '.' + key + ' must be an own-data property');
      }
      LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(output, key, {
        value: snapshotLiveProviderData(descriptor.value, label + '.' + key, state, depth + 1, integrityBaseline),
        enumerable: descriptor.enumerable === true,
        configurable: true,
        writable: true
      });
    }
    return output;
  } finally {
    state.activeCount -= 1;
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(
      state.active, LIVE_PROVIDER_STRING(state.activeCount), {
        value: undefined, enumerable: true, configurable: true, writable: true
      });
  }
}

function snapshotLiveCandidateProviderResult(providerResult, integrityBaseline = null) {
  // The provider callback has returned. Refuse any realm mutation before
  // allocating or writing the active recursion stack.
  assertLiveProviderIntrinsicsIntact('before candidate provider snapshot', integrityBaseline);
  const state = { nodes: 0, active: new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(32), activeCount: 0 };
  // A raw array is the legacy callback contract. Its non-enumerable Native
  // decision metadata is carried on the detached action array.
  if (LIVE_EMPTY_ARRAY_IS_ARRAY(providerResult)) {
    const legalActions = snapshotLiveProviderData(providerResult, 'candidateSetProvider result', state, 0, integrityBaseline);
    assertLiveProviderIntrinsicsIntact('candidateSetProvider result', integrityBaseline);
    const wrapped = LIVE_PROVIDER_OBJECT_CREATE(null);
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(wrapped, 'legalActions', {
      value: legalActions, enumerable: true, configurable: true, writable: true
    });
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(wrapped, 'complete', {
      value: true, enumerable: true, configurable: true, writable: true
    });
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(wrapped, 'metadata', {
      value: null, enumerable: true, configurable: true, writable: true
    });
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(wrapped, 'reasonCode', {
      value: null, enumerable: true, configurable: true, writable: true
    });
    return wrapped;
  }
  const snapshot = snapshotLiveProviderData(
    providerResult, 'candidateSetProvider result', state, 0, integrityBaseline);
  assertLiveProviderIntrinsicsIntact('candidateSetProvider result', integrityBaseline);
  if (!snapshot || typeof snapshot !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(snapshot)) {
    throw new LIVE_PROVIDER_TYPE_ERROR(
      'candidateSetProvider must return an action array or an own-data {legalActions, complete} record');
  }
  const legalActionsDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(snapshot, 'legalActions');
  const completeDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(snapshot, 'complete');
  if (!legalActionsDescriptor
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, legalActionsDescriptor, ['value'])
      || !completeDescriptor
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, completeDescriptor, ['value'])
      || !LIVE_EMPTY_ARRAY_IS_ARRAY(legalActionsDescriptor.value)
      || typeof completeDescriptor.value !== 'boolean') {
    throw new LIVE_PROVIDER_TYPE_ERROR(
      'candidateSetProvider must return an action array or an own-data {legalActions, complete} record');
  }
  const metadataDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(snapshot, 'metadata');
  const reasonCodeDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(snapshot, 'reasonCode');
  const metadata = metadataDescriptor
      && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, metadataDescriptor, ['value'])
    ? metadataDescriptor.value : null;
  const reasonCode = reasonCodeDescriptor
      && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, reasonCodeDescriptor, ['value'])
      ? reasonCodeDescriptor.value : null;
  const wrapped = LIVE_PROVIDER_OBJECT_CREATE(null);
  LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(wrapped, 'legalActions', {
    value: legalActionsDescriptor.value, enumerable: true, configurable: true, writable: true
  });
  LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(wrapped, 'complete', {
    value: completeDescriptor.value, enumerable: true, configurable: true, writable: true
  });
  LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(wrapped, 'metadata', {
    value: metadata, enumerable: true, configurable: true, writable: true
  });
  LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(wrapped, 'reasonCode', {
    value: typeof reasonCode === 'string' ? reasonCode : null,
    enumerable: true, configurable: true, writable: true
  });
  return wrapped;
}

 // Exact callback-issued scenario objects carry their Engine assumptions in a
 // private capability map. Arbitrary caller objects are rejected by identity
 // without reflecting over them, so getters and Proxy traps cannot execute.
 const trustedScenarioAegisOverkillPolicy = new WeakMap();
const trustedBuiltScenarioAegisOverkillPolicy = new WeakMap();
const trustedScenarioTokenTransitionPolicy = new WeakMap();
const trustedBuiltScenarioTokenTransitionPolicy = new WeakMap();
const trustedHypothesisSetNativeDecisionKeys = new WeakMap();
const EMPTY_TRUSTED_HYPOTHESIS_NATIVE_DECISION_KEYS = Object.freeze([]);
const trustedScenarioActionRiderOutcomes = new WeakMap();
const trustedBuiltScenarioActionRiderOutcomes = new WeakMap();
const trustedHypothesisOutcomeCandidates = new LIVE_PROVIDER_WEAK_SET();
// Full same-response token descriptor provenance stays outside the mechanics-only action graph.
const currentViewerTokenDescriptorSidecars = new LIVE_PROVIDER_WEAK_MAP();
const trustedHypothesisSets = new WeakSet();

function copyCurrentViewerTokenDescriptorSidecar(source, target) {
  if (!source || typeof source !== 'object' || !target || typeof target !== 'object') return false;
  if (!liveProviderWeakMapHas(currentViewerTokenDescriptorSidecars, source)) return false;
  liveProviderWeakMapSet(
    currentViewerTokenDescriptorSidecars,
    target,
    liveProviderWeakMapGet(currentViewerTokenDescriptorSidecars, source)
  );
  return true;
}
function getCurrentViewerTokenDescriptorForSettlement(candidate) {
  if (!candidate || typeof candidate !== 'object'
      || !liveProviderWeakMapHas(currentViewerTokenDescriptorSidecars, candidate)) return null;
  return liveProviderWeakMapGet(currentViewerTokenDescriptorSidecars, candidate);
}

function freezeHypothesisGraph(value, seen = new LIVE_PROVIDER_WEAK_SET()) {
  if (!value || typeof value !== 'object' || liveProviderWeakSetHas(seen, value)) return value;
  liveProviderWeakSetAdd(seen, value);
  const keys = LIVE_EMPTY_REFLECT_OWN_KEYS(value);
  for (let index = 0; index < keys.length; index += 1) {
    const descriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(value, keys[index]);
    if (!descriptor
        || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      throw new TypeError('built hypothesis output must contain only own data properties');
    }
    freezeHypothesisGraph(descriptor.value, seen);
  }
  return LIVE_PROVIDER_OBJECT_FREEZE(value);
}

 function engineAssumptionsFromTrustedTrace(trace, nativeHypothesisOnlyTokenCandidates = []) {
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(trace)) {
    throw new TypeError('trusted hypothesis trace must be an array');
  }
  const resolved = {
    aegisOverkillPolicy: null,
    tokenTransitionPolicy: null,
    manaShieldResidualExpiryPolicy: null
  };
  for (let index = 0; index < trace.length; index += 1) {
    if (!Object.hasOwn(trace, index)) {
      throw new TypeError('trusted hypothesis trace must be dense');
    }
    const row = trace[index];
    if (!row || typeof row !== 'object' || !Object.hasOwn(row, 'engineAssumptions')) continue;
    const assumptions = row.engineAssumptions;
    if (!assumptions || typeof assumptions !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(assumptions)
        || row.evidenceClass !== 'simulator_assumption') {
      throw new TypeError('Engine assumptions must be an object marked simulator_assumption');
    }
    const keys = Object.keys(assumptions).sort();
    if (keys.length === 0) {
      throw new TypeError('Engine assumptions must declare a supported assumption');
    }
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (key === 'aegisOverkillPolicy') {
        if (resolved.aegisOverkillPolicy !== null
            || !['cap_at_each_participant_hp', 'redistribute_overflow_to_other_participant']
              .includes(assumptions.aegisOverkillPolicy)) {
          throw new TypeError('Aegis overkill Engine assumptions are duplicated or unsupported');
        }
        resolved.aegisOverkillPolicy = assumptions.aegisOverkillPolicy;
        continue;
      }
      if (key === 'tokenTransitionPolicy') {
        if (resolved.tokenTransitionPolicy !== null) {
          throw new TypeError('token transition Engine assumption is duplicated');
        }
        const policyInput = assumptions.tokenTransitionPolicy;
        const policy = policyInput == null ? policyInput : snapshotLiveProviderData(
          policyInput, 'tokenTransitionPolicy', { nodes: 0, active: [], activeCount: 0 });
        const policyKeys = policy && typeof policy === 'object' && !LIVE_EMPTY_ARRAY_IS_ARRAY(policy)
          ? liveProviderArraySort(LIVE_EMPTY_REFLECT_OWN_KEYS(policy)) : [];
        const policyKeyShape = liveProviderArrayJoin(liveProviderArraySort(
          liveProviderArraySlice(policyKeys, 0)), '|');
        const hasCandidateKind = liveProviderArrayIncludes(policyKeys, 'candidateKind');
        const hasLifecycleFieldNames = liveProviderArrayIncludes(policyKeys, 'lifecycleFieldNames');
        const lifecycleFieldNames = hasLifecycleFieldNames ? policy.lifecycleFieldNames : null;
        const allowedLifecycleFields = [
          'freeTokenProc', 'free_token_proc', 'freeTokenChance', 'free_token_chance',
          'freeTokenChanceMode', 'free_token_chance_mode'
        ];
        let lifecycleFieldNamesValid = !hasLifecycleFieldNames
          || (LIVE_EMPTY_ARRAY_IS_ARRAY(lifecycleFieldNames) && lifecycleFieldNames.length <= 6);
        if (lifecycleFieldNamesValid && hasLifecycleFieldNames) {
          const seenLifecycleFieldNames = new LIVE_PROVIDER_SET();
          for (let fieldIndex = 0; fieldIndex < lifecycleFieldNames.length; fieldIndex += 1) {
            const field = lifecycleFieldNames[fieldIndex];
            if (!liveProviderArrayIncludes(allowedLifecycleFields, field)
                || liveProviderSetHas(seenLifecycleFieldNames, field)) {
              lifecycleFieldNamesValid = false;
              break;
            }
            liveProviderSetAdd(seenLifecycleFieldNames, field);
          }
        }
        if (!policy || typeof policy !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(policy)
            || !liveProviderArrayIncludes([
              'actorId|candidateExecutionIdentity|canonicalCost|costMode|costPhase|gainMode|gainOnlyIfActorAlive',
              'actorId|candidateExecutionIdentity|canonicalCost|costMode|costPhase|gainMode|gainOnlyIfActorAlive|hypothesisOnlyCandidate|nativeDecisionKey',
              'actorId|candidateExecutionIdentity|candidateKind|canonicalCost|costMode|costPhase|gainMode|gainOnlyIfActorAlive|hypothesisOnlyCandidate|lifecycleFieldNames|nativeDecisionKey'
            ], policyKeyShape)
            || typeof policy.actorId !== 'string' || !liveProviderStringTrim(policy.actorId)
            || policy.actorId.length > 256
            || typeof policy.candidateExecutionIdentity !== 'string'
            || !liveProviderStringTrim(policy.candidateExecutionIdentity)
            || policy.candidateExecutionIdentity.length > 4096
            || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(policy.canonicalCost) || policy.canonicalCost < 0
            || !liveProviderArrayIncludes(['canonical', 'free_proc'], policy.costMode)
            || !liveProviderArrayIncludes(['before_action', 'after_action'], policy.costPhase)
            || !liveProviderArrayIncludes(['none', 'declared_gain', 'refund_cost'], policy.gainMode)
            || typeof policy.gainOnlyIfActorAlive !== 'boolean'
            || (policy.hypothesisOnlyCandidate !== undefined && policy.hypothesisOnlyCandidate !== true)
            || (policy.hypothesisOnlyCandidate === true
              && (policy.costMode !== 'free_proc' || policy.costPhase !== 'before_action'
                || policy.gainMode !== 'none' || policy.gainOnlyIfActorAlive !== true
                || typeof policy.nativeDecisionKey !== 'string'
                || !liveProviderStringTrim(policy.nativeDecisionKey)
                || policy.nativeDecisionKey.length > 1024))
            || (hasCandidateKind !== hasLifecycleFieldNames)
            || (hasCandidateKind && (policy.hypothesisOnlyCandidate !== true
              || !liveProviderArrayIncludes(['token_affordability_blocked', 'token_lifecycle_unresolved'],
                policy.candidateKind)
              || !lifecycleFieldNamesValid
              || (policy.candidateKind === 'token_lifecycle_unresolved'
                && lifecycleFieldNames.length < 1)
              || (policy.candidateKind === 'token_affordability_blocked'
                && lifecycleFieldNames.length !== 0)))) {
          throw new TypeError('token transition Engine assumptions are malformed or unsupported');
        }
        if (policy.hypothesisOnlyCandidate === true) {
          let exactNativeCandidateFound = false;
          if (LIVE_EMPTY_ARRAY_IS_ARRAY(nativeHypothesisOnlyTokenCandidates)) {
            for (let candidateIndex = 0;
              candidateIndex < nativeHypothesisOnlyTokenCandidates.length; candidateIndex += 1) {
              const candidate = nativeHypothesisOnlyTokenCandidates[candidateIndex];
              if (NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
                candidate, policy.actorId, undefined, undefined, policy.canonicalCost,
                policy.nativeDecisionKey, policy.candidateKind)
                  && candidateExecutionIdentity(candidate) === policy.candidateExecutionIdentity) {
                if (policy.candidateKind === 'token_lifecycle_unresolved') {
                  const issuerBinding = NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(candidate);
                  if (!issuerBinding || !LIVE_EMPTY_ARRAY_IS_ARRAY(issuerBinding.lifecycleFieldNames)
                      || issuerBinding.lifecycleFieldNames.length !== lifecycleFieldNames.length) continue;
                  let fieldsMatch = true;
                  for (let fieldIndex = 0; fieldIndex < lifecycleFieldNames.length; fieldIndex += 1) {
                    if (issuerBinding.lifecycleFieldNames[fieldIndex] !== lifecycleFieldNames[fieldIndex]) {
                      fieldsMatch = false;
                      break;
                    }
                  }
                  if (!fieldsMatch) continue;
                }
                exactNativeCandidateFound = true;
                break;
              }
            }
          }
          if (!exactNativeCandidateFound) {
            throw new TypeError(policy.candidateKind === 'token_lifecycle_unresolved'
              ? 'hypothesis-only token policy must be bound to an exact Native-issued lifecycle candidate'
              : 'hypothesis-only token policy must be bound to an exact Native-issued affordability-blocked candidate');
          }
        }
        resolved.tokenTransitionPolicy = LIVE_PROVIDER_OBJECT_FREEZE({
          actorId: policy.actorId,
          candidateExecutionIdentity: policy.candidateExecutionIdentity,
          canonicalCost: policy.canonicalCost,
          costMode: policy.costMode,
          costPhase: policy.costPhase,
          gainMode: policy.gainMode,
          gainOnlyIfActorAlive: policy.gainOnlyIfActorAlive,
          ...(policy.hypothesisOnlyCandidate === true ? {
            hypothesisOnlyCandidate: true,
            nativeDecisionKey: policy.nativeDecisionKey,
            ...(hasCandidateKind ? {
              candidateKind: policy.candidateKind,
              lifecycleFieldNames: liveProviderArraySlice(lifecycleFieldNames, 0)
            } : {})
          } : {})
        });
        continue;
      }
      if (key === 'manaShieldResidualExpiryPolicy') {
        if (resolved.manaShieldResidualExpiryPolicy !== null
            || !['discard_residual', 'retain_as_generic_shield'].includes(
              assumptions.manaShieldResidualExpiryPolicy
            )) {
          throw new TypeError('Mana Shield residual-expiry Engine assumption is duplicated or unsupported');
        }
        resolved.manaShieldResidualExpiryPolicy = assumptions.manaShieldResidualExpiryPolicy;
        continue;
      }
      throw new TypeError('unsupported Engine assumptions field: ' + key);
    }
  }
  return resolved;
}

function aegisOverkillPolicyFromTrustedTrace(trace) {
  return engineAssumptionsFromTrustedTrace(trace).aegisOverkillPolicy;
}

function tokenTransitionPolicyFromTrustedTrace(trace) {
  return engineAssumptionsFromTrustedTrace(trace).tokenTransitionPolicy;
}

function resolveTrustedHypothesisScenarioAegisOverkillPolicy(scenario) {
  if (scenario == null) return null;
  if ((typeof scenario !== 'object' && typeof scenario !== 'function')
      || !liveProviderWeakMapHas(trustedScenarioAegisOverkillPolicy, scenario)) {
    throw new TypeError('Aegis overkill policy requires an exact scenario issued by the maintained live hypothesis scorer');
  }
  return liveProviderWeakMapGet(trustedScenarioAegisOverkillPolicy, scenario);
}

function resolveTrustedHypothesisScenarioTokenTransitionPolicy(scenario) {
  if (scenario == null) return null;
  if ((typeof scenario !== 'object' && typeof scenario !== 'function')
      || !liveProviderWeakMapHas(trustedScenarioTokenTransitionPolicy, scenario)) {
    throw new TypeError('token transition policy requires an exact scenario issued by the maintained live hypothesis scorer');
  }
  return liveProviderWeakMapGet(trustedScenarioTokenTransitionPolicy, scenario);
}

function getTrustedHypothesisSetNativeDecisionKeys(hypothesisSet) {
  if ((typeof hypothesisSet !== 'object' && typeof hypothesisSet !== 'function')
      || hypothesisSet === null
      || !liveProviderWeakMapHas(trustedHypothesisSetNativeDecisionKeys, hypothesisSet)) {
    return EMPTY_TRUSTED_HYPOTHESIS_NATIVE_DECISION_KEYS;
  }
  return liveProviderWeakMapGet(trustedHypothesisSetNativeDecisionKeys, hypothesisSet);
}



function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function record(value, label) {
  if (!value || typeof value !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(value)) throw new TypeError(label + ' must be an object');
  return value;
}

function snapshotHypothesisPatchPath(path) {
  let isArray;
  let prototype;
  let descriptors;
  let keys;
  try {
    isArray = LIVE_EMPTY_ARRAY_IS_ARRAY(path);
    if (isArray) prototype = LIVE_EMPTY_GET_PROTOTYPE_OF(path);
    if (isArray) descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(path);
    if (isArray) keys = LIVE_EMPTY_REFLECT_OWN_KEYS(descriptors);
  } catch (_reflectionError) {
    throw new LIVE_PROVIDER_TYPE_ERROR('hypothesis patch path must be safely inspectable own-data state');
  }
  if (!isArray || prototype !== LIVE_EMPTY_ARRAY_PROTOTYPE) {
    throw new LIVE_PROVIDER_TYPE_ERROR('hypothesis patch path must be a native array');
  }
  const lengthDescriptor = descriptors.length;
  if (!lengthDescriptor || lengthDescriptor.enumerable !== false
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
      || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 1 || lengthDescriptor.value > 3
      || keys.length !== lengthDescriptor.value + 1) {
    throw new LIVE_PROVIDER_TYPE_ERROR('hypothesis patch path must be a bounded dense own-data array');
  }
  const detachedPath = new LIVE_PROVIDER_ARRAY(lengthDescriptor.value);
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const descriptor = descriptors[LIVE_EMPTY_STRING(index)];
    if (!descriptor || descriptor.enumerable !== true
        || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      throw new LIVE_PROVIDER_TYPE_ERROR('hypothesis patch path entries must be enumerable own data');
    }
    liveEmptyArrayWrite(detachedPath, index, descriptor.value);
  }
  return detachedPath;
}

function snapshotHypothesisPatchEnvelope(value) {
  let isArray;
  let prototype;
  let descriptors;
  let keys;
  try {
    isArray = LIVE_EMPTY_ARRAY_IS_ARRAY(value);
    if (!isArray) prototype = LIVE_EMPTY_GET_PROTOTYPE_OF(value);
    if (!isArray) descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
    if (!isArray) keys = LIVE_EMPTY_REFLECT_OWN_KEYS(descriptors);
  } catch (_reflectionError) {
    throw new LIVE_PROVIDER_TYPE_ERROR('hypothesis patch envelope must be safely inspectable own-data state');
  }
  if (!value || typeof value !== 'object' || isArray
      || (prototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && prototype !== null)
      || keys.length > 32) {
    throw new LIVE_PROVIDER_TYPE_ERROR('hypothesis patch envelope must be a bounded plain own-data record');
  }
  const snapshot = LIVE_PROVIDER_OBJECT_CREATE(null);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (typeof key !== 'string') {
      throw new LIVE_PROVIDER_TYPE_ERROR('hypothesis patch envelope keys must be strings');
    }
    const descriptor = descriptors[key];
    if (!descriptor) {
      throw new LIVE_PROVIDER_TYPE_ERROR('hypothesis patch envelope descriptors must be complete');
    }
    if (descriptor.enumerable !== true) continue;
    if (!LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      throw new LIVE_PROVIDER_TYPE_ERROR('hypothesis patch envelope fields must be enumerable own data');
    }
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(snapshot, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  snapshot.path = snapshotHypothesisPatchPath(snapshot.path);
  return snapshot;
}
function clone(value) {
  return structuredClone(value);
}
function ownScoringDataField(descriptors, field, label) {
  const descriptor = descriptors && descriptors[field];
  if (!descriptor) return { present: false, value: undefined };
  if (descriptor.enumerable !== true
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) {
    throw new LIVE_PROVIDER_TYPE_ERROR(label + '.' + field + ' must be an own enumerable data property');
  }
  return { present: true, value: descriptor.value };
}

function snapshotScoringDataFields(recordValue, fields, label) {
  if (!recordValue || typeof recordValue !== 'object'
      || LIVE_EMPTY_ARRAY_IS_ARRAY(recordValue)) {
    throw new LIVE_PROVIDER_TYPE_ERROR(label + ' must be an own-data record');
  }
  const descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(recordValue);
  const snapshot = {};
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const observed = ownScoringDataField(descriptors, field, label);
    if (!observed.present) continue;
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(snapshot, field, {
      value: observed.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return snapshot;
}

function snapshotScoringSourceFieldList(value) {
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(value)) {
    throw new LIVE_PROVIDER_TYPE_ERROR('current-viewer sourceFieldsPresent must be an array');
  }
  const descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
  const lengthDescriptor = descriptors.length;
  const length = lengthDescriptor
    && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
    ? lengthDescriptor.value : null;
  if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(length) || length < 1 || length > 256) {
    throw new LIVE_PROVIDER_TYPE_ERROR('current-viewer sourceFieldsPresent must have a bounded own length');
  }
  const snapshot = new LIVE_PROVIDER_ARRAY(length);
  for (let index = 0; index < length; index += 1) {
    const key = LIVE_PROVIDER_STRING(index);
    const field = ownScoringDataField(descriptors, key, 'currentViewerSkillDescriptor.sourceFieldsPresent');
    if (!field.present || typeof field.value !== 'string' || !liveProviderStringTrim(field.value)) {
      throw new LIVE_PROVIDER_TYPE_ERROR('current-viewer sourceFieldsPresent entries must be own nonempty strings');
    }
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(snapshot, key, {
      value: field.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return snapshot;
}

// The descriptor is excluded from candidate identity, but it is not disposable:
// the Native/StrategicPolicy transaction boundary revalidates the same-response
// raw cost immediately before settlement. Carry only the small own-data
// provenance projection needed by that boundary. Readiness observations remain
// on the original candidate for the R422 analysis and accessor-backed optional
// fields are deliberately not traversed here.
function snapshotScoringCurrentViewerTokenDescriptor(actionDescriptors) {
  const topLevel = ownScoringDataField(
    actionDescriptors, 'currentViewerSkillDescriptor', 'candidate action'
  );
  if (!topLevel.present || topLevel.value == null) return null;
  const binding = topLevel.value;
  const bindingDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(binding);
  const schema = ownScoringDataField(bindingDescriptors, 'schema', 'currentViewerSkillDescriptor');
  const source = ownScoringDataField(bindingDescriptors, 'source', 'currentViewerSkillDescriptor');
  const identity = ownScoringDataField(bindingDescriptors, 'identity', 'currentViewerSkillDescriptor');
  const descriptor = ownScoringDataField(bindingDescriptors, 'descriptor', 'currentViewerSkillDescriptor');

  const safeBinding = {};
  if (schema.present) safeBinding.schema = schema.value;
  if (source.present) safeBinding.source = source.value;
  if (identity.present) {
    safeBinding.identity = snapshotScoringDataFields(identity.value, [
      'matchId', 'lastLogId', 'turnNo', 'actorBattleKey',
      'viewerUserId', 'viewerSide', 'pageUserId', 'pageUserIdType'
    ], 'currentViewerSkillDescriptor.identity');
  }
  if (descriptor.present) {
    const descriptorSnapshot = snapshotScoringDataFields(descriptor.value, [
      'id', 'name', 'targetType', 'tokenCost', 'resourceCost', 'requiresFullResource'
    ], 'currentViewerSkillDescriptor.descriptor');
    const descriptorValue = descriptor.value;
    const descriptorDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(descriptorValue);
    const metadataField = ownScoringDataField(
      descriptorDescriptors, 'descriptorMetadata', 'currentViewerSkillDescriptor.descriptor'
    );
    if (metadataField.present) {
      const metadataDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(metadataField.value);
      const metadataSnapshot = {};
      for (const field of ['schema', 'descriptorSchema']) {
        const observed = ownScoringDataField(
          metadataDescriptors, field, 'currentViewerSkillDescriptor.descriptor.descriptorMetadata'
        );
        if (observed.present) metadataSnapshot[field] = observed.value;
      }
      const sourceFields = ownScoringDataField(
        metadataDescriptors, 'sourceFieldsPresent',
        'currentViewerSkillDescriptor.descriptor.descriptorMetadata'
      );
      if (sourceFields.present) metadataSnapshot.sourceFieldsPresent =
        snapshotScoringSourceFieldList(sourceFields.value);
      const rawDescriptor = ownScoringDataField(
        metadataDescriptors, 'rawDescriptor',
        'currentViewerSkillDescriptor.descriptor.descriptorMetadata'
      );
      if (rawDescriptor.present) {
        metadataSnapshot.rawDescriptor = snapshotScoringDataFields(
          rawDescriptor.value, ['name', 'cost'],
          'currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor'
        );
      }
      descriptorSnapshot.descriptorMetadata = metadataSnapshot;
    }
    safeBinding.descriptor = descriptorSnapshot;
  }
  return safeBinding;
}

function cloneCandidateActionForScoring(action) {
  record(action, 'candidate action');
  const descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(action);
  const keys = LIVE_EMPTY_REFLECT_OWN_KEYS(descriptors);
  const safeAction = {};
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (key === 'currentViewerSkillDescriptor') continue;
    const descriptor = descriptors[key];
    if (!descriptor || descriptor.enumerable !== true) continue;
    if (!LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      throw new LIVE_PROVIDER_TYPE_ERROR('candidate action enumerable properties must be own data before policy scoring');
    }
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeAction, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  const tokenTransition = ownScoringDataField(descriptors, 'tokenTransition', 'candidate action');
  const legalityEvidence = ownScoringDataField(descriptors, 'legalityEvidence', 'candidate action');
  let currentViewerDescriptor = null;
  let carriesCompleteCurrentViewerTokenBinding = false;
  if (tokenTransition.present && tokenTransition.value
      && typeof tokenTransition.value === 'object'
      && !LIVE_EMPTY_ARRAY_IS_ARRAY(tokenTransition.value)
      && legalityEvidence.present && legalityEvidence.value
      && typeof legalityEvidence.value === 'object'
      && !LIVE_EMPTY_ARRAY_IS_ARRAY(legalityEvidence.value)) {
    const evidenceDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(legalityEvidence.value);
    const decisionBinding = ownScoringDataField(
      evidenceDescriptors, 'runtimeDecisionBinding', 'candidate legalityEvidence'
    );
    const nestedDescriptor = ownScoringDataField(
      evidenceDescriptors, 'currentViewerSkillDescriptor', 'candidate legalityEvidence'
    );
    if (decisionBinding.present && decisionBinding.value
        && typeof decisionBinding.value === 'object'
        && !LIVE_EMPTY_ARRAY_IS_ARRAY(decisionBinding.value)
        && nestedDescriptor.present && nestedDescriptor.value
        && typeof nestedDescriptor.value === 'object'
        && !LIVE_EMPTY_ARRAY_IS_ARRAY(nestedDescriptor.value)) {
      // Only complete R244 token-bound candidates need settlement provenance;
      // ordinary descriptor-only readiness candidates stay mechanics-only.
      currentViewerDescriptor = snapshotScoringCurrentViewerTokenDescriptor(descriptors);
      carriesCompleteCurrentViewerTokenBinding = currentViewerDescriptor !== null;
    }
  }
  const clonedAction = clone(safeAction);
  if (carriesCompleteCurrentViewerTokenBinding) {
    // This detached same-response proof is private metadata. It must never
    // appear in candidate identity, policy scoring input, reports or UI rows.
    liveProviderWeakMapSet(
      currentViewerTokenDescriptorSidecars, clonedAction, currentViewerDescriptor
    );
  }
  if (liveProviderWeakSetHas(trustedHypothesisOutcomeCandidates, action)) {
    liveProviderWeakSetAdd(trustedHypothesisOutcomeCandidates, clonedAction);
  }
  return clonedAction;
}
function stableValue(value) {
  if (LIVE_EMPTY_ARRAY_IS_ARRAY(value)) return liveProviderArrayMap(value, stableValue);
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    liveProviderArraySort(keys, (left, right) => left.localeCompare(right));
    const stableRecord = {};
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(stableRecord, key, {
        value: stableValue(value[key]),
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
    return stableRecord;
  }
  return value;
}
function stableJson(value) {
  return liveEmptyJsonStringify(stableValue(value));
}
function candidateIdentity(action) {
  record(action, 'candidate action');
  // Same-response current-viewer descriptor metadata is presentation-only.
  // It must not contribute to candidate identity, and a page-owned accessor
  // in that observation must never execute during identity normalization.
  const actionDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(action);
  const actionKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(actionDescriptors);
  const identityInput = {};
  for (let index = 0; index < actionKeys.length; index += 1) {
    const key = actionKeys[index];
    if (key === 'currentViewerSkillDescriptor'
        || key === 'actionId'
        || key === 'legalityEvidence'
        || key === 'tokenTransitionEvidence') continue;
    const descriptor = actionDescriptors[key];
    if (!descriptor || descriptor.enumerable !== true
        || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) continue;
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(identityInput, key, {
      value: descriptor.value, enumerable: true, configurable: true, writable: true
    });
  }
  const material = clone(identityInput);
  const skillName = typeof material.skill === 'string' ? material.skill : material.skill?.name;
  if (typeof skillName !== 'string' || !liveProviderStringTrim(skillName)) {
    throw new TypeError('candidate action must have a stable skill name');
  }
  material.skill = skillName;
  return stableJson(material);
}
function rosterIdentity(roster) {
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(roster) || roster.length === 0) {
    throw new TypeError('hypothesis world requires a nonempty roster');
  }
  // This identity pass runs after caller-owned provider traps may have
  // executed. Use indexed reads and a bounded insertion sort rather than
  // ambient Array/Set prototype methods from the mutable page realm.
  const identity = new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(roster.length);
  for (let index = 0; index < roster.length; index += 1) {
    const unit = roster[index];
    record(unit, 'world roster unit ' + index);
    const id = LIVE_EMPTY_STRING(unit.id ?? '');
    const side = LIVE_EMPTY_STRING(unit.side ?? '');
    if (!id || (side !== 'ally' && side !== 'enemy')) {
      throw new TypeError('hypothesis world roster requires unique ids and ally/enemy sides');
    }
    for (let prior = 0; prior < index; prior += 1) {
      if (identity[prior].id === id) {
        throw new TypeError('hypothesis world roster requires unique ids and ally/enemy sides');
      }
    }
    liveEmptyArrayWrite(identity, index, { id, side, position: unit.position ?? unit.slot ?? null });
  }
  // Roster sizes are bounded by the game team capacity. A simple insertion
  // sort avoids dispatch through caller-poisonable Array.prototype.sort.
  for (let index = 1; index < identity.length; index += 1) {
    const value = identity[index];
    let cursor = index;
    while (cursor > 0 && identity[cursor - 1].id > value.id) {
      liveEmptyArrayWrite(identity, cursor, identity[cursor - 1]);
      cursor -= 1;
    }
    liveEmptyArrayWrite(identity, cursor, value);
  }
  return identity;
}
function validateAegisPatch({ roster, unitId, path, op, value }) {
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(path) || path.length !== 1 || path[0] !== 'aegisProtections' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Aegis hypothesis patches may only set the modeled aegisProtections ledger');
  }
  const recipient = roster.find(unit => LIVE_EMPTY_STRING(unit.id) === LIVE_EMPTY_STRING(unitId));
  if (!recipient || !LIVE_EMPTY_ARRAY_IS_ARRAY(value)) {
    throw new TypeError('Aegis hypothesis patch requires an existing recipient and an explicit ledger array');
  }
  if (Object.prototype.hasOwnProperty.call(recipient, 'aegisProtections')) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a hypothesis may not overwrite an explicitly observed Aegis ledger, including null or an empty array');
  }
  const ids = new LIVE_PROVIDER_MAP();
  for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
    const unit = roster[rosterIndex];
    liveProviderMapSet(ids, LIVE_EMPTY_STRING(unit.id), unit);
  }
  for (let index = 0; index < value.length; index += 1) {
    const link = value[index];
    record(link, 'aegisProtections[' + index + ']');
    const protector = ids.get(LIVE_EMPTY_STRING(link.protectorId ?? ''));
    if (!protector || protector.side !== recipient.side || LIVE_EMPTY_STRING(protector.id) === LIVE_EMPTY_STRING(recipient.id)
        || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(link.actionsRemaining) || link.actionsRemaining < 1
        || typeof link.sacredOathExtended !== 'boolean'
        || typeof link.source !== 'string' || !liveProviderStringTrim(link.source)) {
      throw new TypeError('Aegis hypothesis link must bind a distinct same-side protector and bounded action clock');
    }
  }
}

function validatePoisonTurnsPatch({ roster, unitId, path, op, value }) {
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(path) || path.length !== 1 || path[0] !== 'poisonTurns' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Poison hypothesis patches may only set the missing poisonTurns counter');
  }
  const recipient = roster.find(unit => LIVE_EMPTY_STRING(unit.id) === LIVE_EMPTY_STRING(unitId));
  if (!recipient) throw new TypeError('Poison hypothesis patch requires an existing recipient');
  const sourceFieldStates = recipient.sourceFieldStates;
  const poisonSourcePresent = ['poisonTurns', 'poisoned'].some(field =>
    Object.prototype.hasOwnProperty.call(recipient, field)
    || (sourceFieldStates && Object.prototype.hasOwnProperty.call(sourceFieldStates, field)
      && sourceFieldStates[field] !== 'absent'));
  if (poisonSourcePresent) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Poison hypothesis may not overwrite any source-present poisonTurns or legacy poisoned field');
  }
  if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
    throw new TypeError('Poison hypothesis poisonTurns must be a nonnegative safe integer');
  }
}

function validateStunTurnsPatch({ roster, unitId, path, op, value }) {
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(path) || path.length !== 1 || path[0] !== 'stunTurns' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Stun hypothesis patches may only set the missing recipient stunTurns counter');
  }
  const recipient = liveProviderArrayFind(roster,
    unit => LIVE_EMPTY_STRING(unit.id) === LIVE_EMPTY_STRING(unitId));
  if (!recipient) throw new TypeError('Stun hypothesis patch requires an existing recipient');

  let stunDescriptor;
  let statesDescriptor;
  try {
    stunDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'stunTurns');
    statesDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'sourceFieldStates');
  } catch (_reflectionError) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
      'Stun hypothesis requires descriptor-readable recipient stunTurns provenance');
  }
  if (stunDescriptor) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Stun hypothesis may not overwrite a source-present recipient stunTurns counter');
  }
  if (!statesDescriptor
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, statesDescriptor, ['value'])
      || statesDescriptor.enumerable !== true
      || !statesDescriptor.value || typeof statesDescriptor.value !== 'object'
      || LIVE_EMPTY_ARRAY_IS_ARRAY(statesDescriptor.value)) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
      'Stun hypothesis requires the R244 own-data sourceFieldStates sidecar');
  }
  let stunStateDescriptor;
  try {
    stunStateDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(statesDescriptor.value, 'stunTurns');
  } catch (_reflectionError) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
      'Stun hypothesis cannot inspect the R244 stunTurns source-state tag');
  }
  if (!stunStateDescriptor
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, stunStateDescriptor, ['value'])
      || stunStateDescriptor.enumerable !== true
      || typeof stunStateDescriptor.value !== 'string') {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
      'Stun hypothesis requires an explicit R244 stunTurns source-state tag');
  }
  if (stunStateDescriptor.value !== 'absent') {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Stun hypothesis requires explicit source absence, not an observed or malformed counter');
  }
  if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
    throw new TypeError('Stun hypothesis stunTurns must be a nonnegative safe integer');
  }
}

function validateBleedStatePatch({ roster, unitId, path, op, value }) {
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(path) || path.length !== 2
      || path[0] !== 'bleedStacks' || path[1] !== 'bleedTurns' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Bleed hypothesis patches must set bleedStacks and bleedTurns together');
  }
  const recipient = roster.find(unit => LIVE_EMPTY_STRING(unit.id) === LIVE_EMPTY_STRING(unitId));
  if (!recipient) throw new TypeError('Bleed hypothesis patch requires an existing recipient');
  const sourceFieldStates = recipient.sourceFieldStates;
  const bleedSourcePresent = ['bleedStacks', 'bleedTurns'].some(field =>
    Object.prototype.hasOwnProperty.call(recipient, field)
    || (sourceFieldStates && Object.prototype.hasOwnProperty.call(sourceFieldStates, field)
      && sourceFieldStates[field] !== 'absent'));
  if (bleedSourcePresent) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Bleed hypothesis may not overwrite either source-present bleedStacks or bleedTurns field');
  }
  let descriptors;
  let isArray;
  try {
    isArray = LIVE_EMPTY_ARRAY_IS_ARRAY(value);
    if (value && typeof value === 'object' && !isArray) {
      descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
    }
  } catch (_reflectionError) {
    throw new TypeError('Bleed hypothesis patch value descriptors must be safely readable');
  }
  if (!value || typeof value !== 'object' || isArray || !descriptors) {
    throw new TypeError('Bleed hypothesis patch value must be an own-data state pair');
  }
  const keys = Reflect.ownKeys(descriptors);
  if (keys.length !== 2 || keys.some(key => typeof key !== 'string')) {
    throw new TypeError('Bleed hypothesis patch value requires exactly two own data fields');
  }
  keys.sort();
  if (keys[0] !== 'bleedStacks' || keys[1] !== 'bleedTurns'
      || !Object.prototype.hasOwnProperty.call(descriptors.bleedStacks, 'value')
      || !Object.prototype.hasOwnProperty.call(descriptors.bleedTurns, 'value')) {
    throw new TypeError('Bleed hypothesis patch value requires exactly two own data fields');
  }
  const stacks = descriptors.bleedStacks.value;
  const turns = descriptors.bleedTurns.value;
  if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(stacks) || stacks < 0 || stacks > 3
      || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0 || turns > 20
      || !((stacks === 0 && turns === 0) || (stacks > 0 && turns > 0))) {
    throw new TypeError('Bleed hypothesis state must be expired (0,0) or active with 1-3 stacks and 1-20 turns');
  }
}

function validateBurnStatePatch({ roster, unitId, path, op, value }) {
  const fields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(path) || path.length !== fields.length
      || fields.some((field, index) => path[index] !== field) || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Burn hypothesis patches must set burnTurns and both penalty latches atomically');
  }
  const recipient = roster.find(unit => LIVE_EMPTY_STRING(unit.id) === LIVE_EMPTY_STRING(unitId));
  if (!recipient) throw new TypeError('Burn hypothesis patch requires an existing recipient');

  let recipientDescriptors;
  try {
    recipientDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(recipient);
  } catch (_reflectionError) {
    throw new TypeError('Burn hypothesis recipient source descriptors must be safely readable');
  }
  const sourceStatesDescriptor = recipientDescriptors.sourceFieldStates;
  if (fields.some(field => Object.prototype.hasOwnProperty.call(recipientDescriptors, field))) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Burn hypothesis may not overwrite any source-present Burn tuple field');
  }
  if (!sourceStatesDescriptor
      || !Object.prototype.hasOwnProperty.call(sourceStatesDescriptor, 'value')
      || !sourceStatesDescriptor.enumerable) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
      'Burn hypotheses require the normalizer-issued own-data source-field ledger');
  }
  const sourceStates = sourceStatesDescriptor.value;
  if (!sourceStates || typeof sourceStates !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(sourceStates)) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
      'Burn hypotheses require a complete own-data source-field ledger');
  }
  let sourceDescriptors;
  try {
    sourceDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(sourceStates);
  } catch (_reflectionError) {
    throw new TypeError('Burn source-field descriptors must be safely readable');
  }
  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    const descriptor = sourceDescriptors[field];
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || !descriptor.enumerable || descriptor.value !== 'absent') {
      fail('LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
        'Burn hypotheses require explicit source absence for ' + field);
    }
  }

  let valueDescriptors;
  let isArray;
  let prototype;
  try {
    isArray = LIVE_EMPTY_ARRAY_IS_ARRAY(value);
    prototype = value && typeof value === 'object' ? LIVE_EMPTY_GET_PROTOTYPE_OF(value) : null;
    if (value && typeof value === 'object' && !isArray) {
      valueDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
    }
  } catch (_reflectionError) {
    throw new TypeError('Burn tuple descriptors must be safely readable');
  }
  if (!value || typeof value !== 'object' || isArray || !valueDescriptors
      || (prototype !== Object.prototype && prototype !== null)) {
    throw new TypeError('Burn hypothesis patch value must be a plain own-data state tuple');
  }
  const keys = Reflect.ownKeys(valueDescriptors);
  if (keys.length !== fields.length
      || keys.some(key => typeof key !== 'string' || !fields.includes(key))) {
    throw new TypeError('Burn hypothesis patch value requires exactly three own-data fields');
  }
  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    const descriptor = valueDescriptors[field];
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || !descriptor.enumerable) {
      throw new TypeError('Burn hypothesis tuple fields must be enumerable own data properties');
    }
  }
  const turns = valueDescriptors.burnTurns.value;
  const penaltyActive = valueDescriptors.burnDamagePenaltyActive.value;
  const actionPending = valueDescriptors.burnActionPending.value;
  if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0
      || typeof penaltyActive !== 'boolean' || typeof actionPending !== 'boolean'
      || (turns === 0 && penaltyActive)
      || (actionPending
        && !((turns === 1 && penaltyActive === true)
          || (turns === 0 && penaltyActive === false)))) {
    throw new TypeError('Burn hypothesis tuple has an incoherent clock and penalty-latch state');
  }
}

function validateFrostfireEffectsPatch({ roster, unitId, path, op, value }) {
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(path) || path.length !== 1 || path[0] !== 'frostfireEffects' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Frostfire hypothesis patches may only set the atomic top-level frostfireEffects record');
  }
  const recipient = roster.find(unit => LIVE_EMPTY_STRING(unit.id) === LIVE_EMPTY_STRING(unitId));
  if (!recipient) throw new TypeError('Frostfire hypothesis patch requires an existing recipient');
  // R244's own top-level Frostfire sidecar is the only permission to
  // hypothesize an absent ledger. Do not infer absence from a missing value or
  // from the bounded legacy sourceFieldStates map.
  let sourcePresent = true;
  try {
    const ledgerDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'frostfireEffects');
    const knownnessDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(
      recipient, 'frostfireEffectsFieldState'
    );
    if (knownnessDescriptor
        && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, knownnessDescriptor, ['value'])
        && knownnessDescriptor.enumerable === true
        && knownnessDescriptor.value === 'absent'
        && !ledgerDescriptor) {
      sourcePresent = false;
      const sourceStatesDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(
        recipient, 'sourceFieldStates'
      );
      if (sourceStatesDescriptor) {
        if (!LIVE_EMPTY_REFLECT_APPLY(
          LIVE_EMPTY_HAS_OWN_PROPERTY, sourceStatesDescriptor, ['value'])
            || !sourceStatesDescriptor.value
            || typeof sourceStatesDescriptor.value !== 'object'
            || LIVE_EMPTY_ARRAY_IS_ARRAY(sourceStatesDescriptor.value)) {
          sourcePresent = true;
        } else {
          const legacyStateDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(
            sourceStatesDescriptor.value, 'frostfireEffects'
          );
          if (legacyStateDescriptor
              && (!LIVE_EMPTY_REFLECT_APPLY(
                LIVE_EMPTY_HAS_OWN_PROPERTY, legacyStateDescriptor, ['value'])
                || legacyStateDescriptor.value !== 'absent')) {
            sourcePresent = true;
          }
        }
      }
    }
  } catch (_reflectionError) {
    sourcePresent = true;
  }
  if (sourcePresent) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Frostfire hypothesis requires an own-data R244 frostfireEffectsFieldState of absent and may not overwrite a present or unknown target ledger');
  }

  let arrayKeys;
  let lengthDescriptor;
  let slotDescriptor;
  let effectRecord;
  let recordKeys;
  let recordDescriptors;
  try {
    if (!LIVE_EMPTY_ARRAY_IS_ARRAY(value)) throw new TypeError('Frostfire patch value must be an array');
    arrayKeys = Reflect.ownKeys(value);
    lengthDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
    slotDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(value, '0');
    if (!lengthDescriptor || lengthDescriptor.enumerable !== false
        || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
        || lengthDescriptor.value !== 1 || arrayKeys.length !== 2
        || !arrayKeys.includes('0') || !arrayKeys.includes('length')
        || !slotDescriptor || slotDescriptor.enumerable !== true
        || !Object.prototype.hasOwnProperty.call(slotDescriptor, 'value')) {
      throw new TypeError('Frostfire patch must contain exactly one dense own-data effect record');
    }
    effectRecord = slotDescriptor.value;
    if (!effectRecord || typeof effectRecord !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(effectRecord)) {
      throw new TypeError('Frostfire effect must be an own-data record');
    }
    recordKeys = Reflect.ownKeys(effectRecord);
    recordDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(effectRecord);
  } catch (_reflectionError) {
    throw new TypeError('Frostfire patch must be safely readable own-data state');
  }

  const expectedKeys = ['remainingDamage', 'totalDamage', 'turns', 'turnsRemaining'];
  if (recordKeys.length !== expectedKeys.length
      || recordKeys.some(key => typeof key !== 'string')
      || liveProviderArrayJoin(liveProviderArraySort(liveProviderArraySlice(recordKeys, 0)), '|')
        !== liveProviderArrayJoin(expectedKeys, '|')) {
    throw new TypeError('Frostfire effect requires exactly remainingDamage, totalDamage, turns and turnsRemaining');
  }
  const effect = {};
  for (let keyIndex = 0; keyIndex < expectedKeys.length; keyIndex += 1) {
    const key = expectedKeys[keyIndex];
    const descriptor = recordDescriptors[key];
    if (!descriptor || descriptor.enumerable !== true
        || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      throw new TypeError('Frostfire effect fields must be enumerable own data properties');
    }
    effect[key] = descriptor.value;
  }
  if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(effect.remainingDamage) || effect.remainingDamage < 1
      || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(effect.totalDamage) || effect.totalDamage < 1
      || effect.turns !== 2
      || (effect.turnsRemaining !== 1 && effect.turnsRemaining !== 2)) {
    throw new TypeError('Frostfire application state requires positive safe-integer damage and a supported two-turn clock');
  }
  const expectedRemainingDamage = effect.turnsRemaining === 2
    ? effect.totalDamage
    : effect.totalDamage - LIVE_EMPTY_MATH_ROUND(effect.totalDamage / 2);
  if (expectedRemainingDamage < 1 || effect.remainingDamage !== expectedRemainingDamage) {
    throw new TypeError('Frostfire remainingDamage must match the Engine rounded owner-start tick remainder');
  }
  // Return the detached descriptor snapshot. The source array/effect may be a
  // Proxy; clone(option) must receive the validated plain value, never the
  // caller's original object.
  return [effect];
}

function hasSourceBoundDeadLifeState(unit) {
  const readOwnData = (record, field) => {
    try {
      const descriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
      return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
        ? { valid: true, value: descriptor.value }
        : { valid: false };
    } catch (_) {
      return { valid: false };
    }
  };
  if (!unit || typeof unit !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(unit)) return false;
  const alive = readOwnData(unit, 'alive');
  const hp = readOwnData(unit, 'hp');
  const states = readOwnData(unit, 'sourceFieldStates');
  if (!alive.valid || alive.value !== false || !hp.valid || hp.value !== 0
      || !states.valid || !states.value
      || typeof states.value !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(states.value)) return false;
  const aliveState = readOwnData(states.value, 'alive');
  const hpState = readOwnData(states.value, 'hp');
  return aliveState.valid
    && (aliveState.value === 'boolean_false' || aliveState.value === 'number_zero')
    && hpState.valid && hpState.value === 'number_zero';
}

function validateJudgmentSealEffectsPatch({ roster, unitId, path, op, value }) {
  const hasOwnValue = descriptor => descriptor != null
    && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value']);
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(path) || path.length !== 1 || path[0] !== 'effects' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Judgment Seal hypotheses may only set the complete top-level effects array');
  }
  const recipient = liveProviderArrayFind(roster,
    unit => LIVE_EMPTY_STRING(unit.id) === LIVE_EMPTY_STRING(unitId));
  if (!recipient) throw new TypeError('Judgment Seal patch requires an existing recipient');

  let engineEffects;
  let sourceEffectsPresent;
  let sourceEffectsState;
  try {
    const effectsDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'effects');
    const presentDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'effectsFieldPresent');
    const stateDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'effectsFieldState');
    if (!hasOwnValue(effectsDescriptor)
        || !hasOwnValue(presentDescriptor)
        || !hasOwnValue(stateDescriptor)) {
      fail('LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
        'Judgment Seal patches require the adapter effects projection provenance');
    }
    engineEffects = effectsDescriptor.value;
    sourceEffectsPresent = presentDescriptor.value;
    sourceEffectsState = stateDescriptor.value;
  } catch (error) {
    if (error?.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN') throw error;
    throw new TypeError('Judgment Seal effects provenance must be safely inspectable');
  }
  if (sourceEffectsPresent !== false || sourceEffectsState !== 'missing') {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Judgment Seal hypothesis may not replace a source-present client effects projection');
  }
  let engineEffectDescriptors;
  try {
    if (!LIVE_EMPTY_ARRAY_IS_ARRAY(engineEffects)) throw new TypeError('Engine effects ledger must be an array');
    engineEffectDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(engineEffects);
  } catch (_reflectionError) {
    throw new TypeError('Engine effects ledger must be a safely readable own-data array');
  }
  const engineEffectKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(engineEffectDescriptors);
  const engineEffectLength = engineEffectDescriptors.length;
  if (!hasOwnValue(engineEffectLength)
      || engineEffectLength.enumerable !== false || engineEffectLength.value !== 0
      || engineEffectKeys.length !== 1 || !liveProviderArrayIncludes(engineEffectKeys, 'length')) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Judgment Seal hypothesis may only populate an empty Engine effects ledger');
  }

  let arrayDescriptors;
  try {
    if (!LIVE_EMPTY_ARRAY_IS_ARRAY(value)) throw new TypeError('effects patch value must be an array');
    arrayDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
  } catch (_reflectionError) {
    throw new TypeError('Judgment Seal effects patch must be a safely readable own-data array');
  }
  const arrayKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(arrayDescriptors);
  const lengthDescriptor = arrayDescriptors.length;
  if (!hasOwnValue(lengthDescriptor)
      || lengthDescriptor.enumerable !== false) {
    throw new TypeError('Judgment Seal effects patch array length is malformed');
  }
  const length = lengthDescriptor.value;
  if (length === 0) {
    if (arrayKeys.length !== 1 || !liveProviderArrayIncludes(arrayKeys, 'length')) {
      throw new TypeError('empty Judgment Seal effects alternative must contain no effect rows');
    }
    return;
  }
  if (length === 2) {
    if (arrayKeys.length !== 3 || !liveProviderArrayIncludes(arrayKeys, '0')
        || !liveProviderArrayIncludes(arrayKeys, '1')
        || !liveProviderArrayIncludes(arrayKeys, 'length')) {
      throw new TypeError('Elemental Dominion effects alternative must be a dense pair of Engine rows');
    }
    const pair = [];
    const expectedKeys = ['applierId', 'key', 'multiplier', 'source', 'turns'];
    let priorRowValue = null;
    for (let index = 0; index < 2; index += 1) {
      const rowDescriptor = arrayDescriptors[index];
      if (!hasOwnValue(rowDescriptor) || !rowDescriptor.enumerable
          || !rowDescriptor.value || typeof rowDescriptor.value !== 'object') {
        throw new TypeError('Elemental Dominion effect rows must be enumerable own-data records');
      }
      if (rowDescriptor.value === priorRowValue) {
        throw new TypeError('Elemental Dominion effects must contain two distinct row records');
      }
      priorRowValue = rowDescriptor.value;
      let rowIsArray;
      let rowPrototype;
      try {
        rowIsArray = LIVE_EMPTY_ARRAY_IS_ARRAY(rowDescriptor.value);
        if (!rowIsArray) rowPrototype = LIVE_EMPTY_GET_PROTOTYPE_OF(rowDescriptor.value);
      } catch (_reflectionError) {
        throw new TypeError('Elemental Dominion effect rows must be safely readable own-data records');
      }
      if (rowIsArray) {
        throw new TypeError('Elemental Dominion effect rows must be enumerable own-data records');
      }
      if (rowPrototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && rowPrototype !== null) {
        throw new TypeError('Elemental Dominion effect rows must be plain own-data records');
      }
      let descriptors;
      try {
        descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(rowDescriptor.value);
      } catch (_reflectionError) {
        throw new TypeError('Elemental Dominion effect rows must be safely readable own-data records');
      }
      const keys = LIVE_EMPTY_REFLECT_OWN_KEYS(descriptors);
      if (keys.length !== expectedKeys.length) {
        throw new TypeError('Elemental Dominion effect rows require exactly five own data fields');
      }
      for (let keyIndex = 0; keyIndex < expectedKeys.length; keyIndex += 1) {
        let found = false;
        for (let descriptorIndex = 0; descriptorIndex < keys.length; descriptorIndex += 1) {
          if (keys[descriptorIndex] === expectedKeys[keyIndex]) found = true;
        }
        if (!found) throw new TypeError('Elemental Dominion effect row fields are incomplete');
      }
      const normalized = {};
      for (let keyIndex = 0; keyIndex < expectedKeys.length; keyIndex += 1) {
        const key = expectedKeys[keyIndex];
        const descriptor = descriptors[key];
        if (!hasOwnValue(descriptor) || !descriptor.enumerable) {
          throw new TypeError('Elemental Dominion effect row fields must be enumerable own data properties');
        }
        normalized[key] = descriptor.value;
      }
      liveProviderArrayPush(pair, normalized);
    }
    const outgoing = pair[0].key === 'outgoing_damage' ? pair[0]
      : pair[1].key === 'outgoing_damage' ? pair[1] : null;
    const sourceTaken = pair[0].key === 'source_damage_taken' ? pair[0]
      : pair[1].key === 'source_damage_taken' ? pair[1] : null;
    const applierId = pair[0].applierId;
    if (!outgoing || !sourceTaken || outgoing === sourceTaken
        || liveProviderArraySome(pair, row => row.source !== 'Elemental Dominion'
          || row.turns !== 2 || typeof row.applierId !== 'string'
          || !liveProviderStringTrim(row.applierId) || row.applierId !== applierId)
        || outgoing.multiplier !== 0.85 || sourceTaken.multiplier !== 1.20) {
      throw new TypeError('Elemental Dominion effects must be the exact atomic 0.85/1.20 two-applier-action pair');
    }

    function inspectLiveSourceUnit(unit) {
      try {
        if (!unit || typeof unit !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(unit)) return null;
        const descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(unit);
        const id = descriptors.id;
        const side = descriptors.side;
        const alive = descriptors.alive;
        const hp = descriptors.hp;
        const states = descriptors.sourceFieldStates;
        if (!hasOwnValue(id) || !id.enumerable
            || typeof id.value !== 'string' || !liveProviderStringTrim(id.value)
            || !hasOwnValue(side) || !side.enumerable
            || typeof side.value !== 'string' || !liveProviderStringTrim(side.value)
            || !hasOwnValue(alive) || !alive.enumerable || alive.value !== true
            || !hasOwnValue(hp) || !hp.enumerable
            || typeof hp.value !== 'number' || hp.value !== hp.value
            || hp.value === Infinity || hp.value === -Infinity || hp.value <= 0
            || !hasOwnValue(states) || !states.enumerable
            || !states.value || typeof states.value !== 'object'
            || LIVE_EMPTY_ARRAY_IS_ARRAY(states.value)) return null;
        const statesPrototype = LIVE_EMPTY_GET_PROTOTYPE_OF(states.value);
        if (statesPrototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && statesPrototype !== null) return null;
        const stateDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(states.value);
        const aliveState = stateDescriptors.alive;
        const hpState = stateDescriptors.hp;
        if (!hasOwnValue(aliveState) || !aliveState.enumerable || aliveState.value !== 'boolean_true'
            || !hasOwnValue(hpState) || !hpState.enumerable || hpState.value !== 'number_positive') return null;
        return { id: id.value, side: side.value };
      } catch (_reflectionError) {
        // Proxy descriptor/prototype traps are untrusted source evidence. An
        // unreadable participant is not a living source-bound identity.
        return null;
      }
    }

    let applier = null;
    for (let index = 0; index < roster.length; index += 1) {
      const identity = inspectLiveSourceUnit(roster[index]);
      if (identity && identity.id === applierId) {
        applier = identity;
        break;
      }
    }
    const recipientIdentity = inspectLiveSourceUnit(recipient);
    if (!applier || !recipientIdentity
        || applier.id === recipientIdentity.id
        || applier.side === recipientIdentity.side
        || recipientIdentity.id !== LIVE_EMPTY_STRING(unitId)) {
      throw new TypeError('Elemental Dominion paired effects require distinct, source-living opposing applier and recipient units');
    }
    return;
  }
  if (length !== 1 || arrayKeys.length !== 2
      || !liveProviderArrayIncludes(arrayKeys, '0') || !liveProviderArrayIncludes(arrayKeys, 'length')) {
    throw new TypeError('Judgment Seal effects alternative must contain at most one dense effect row');
  }
  const effectDescriptor = arrayDescriptors[0];
  if (!hasOwnValue(effectDescriptor) || !effectDescriptor.enumerable) {
    throw new TypeError('Judgment Seal effect must be an enumerable own-data record');
  }
  const effect = effectDescriptor.value;
  if (!effect || typeof effect !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(effect)) {
    throw new TypeError('Judgment Seal effect must be an own-data record');
  }
  let effectDescriptors;
  try {
    effectDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(effect);
  } catch (_reflectionError) {
    throw new TypeError('Judgment Seal effect descriptors must be safely readable');
  }
  const expectedKeys = ['applierId', 'key', 'multiplier', 'source', 'turns'];
  const effectKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(effectDescriptors);
  if (effectKeys.length !== expectedKeys.length
      || liveProviderArraySome(effectKeys, key => typeof key !== 'string')
      || liveProviderArrayJoin(liveProviderArraySort(liveProviderArraySlice(effectKeys, 0)), '|')
        !== liveProviderArrayJoin(expectedKeys, '|')) {
    throw new TypeError('Judgment Seal effect requires exactly applierId, key, multiplier, source and turns');
  }
  const normalized = {};
  for (let keyIndex = 0; keyIndex < expectedKeys.length; keyIndex += 1) {
    const key = expectedKeys[keyIndex];
    const descriptor = effectDescriptors[key];
    if (!hasOwnValue(descriptor) || !descriptor.enumerable) {
      throw new TypeError('Judgment Seal effect fields must be enumerable own data properties');
    }
    normalized[key] = descriptor.value;
  }
  const applier = liveProviderArrayFind(roster,
    unit => LIVE_EMPTY_STRING(unit.id) === LIVE_EMPTY_STRING(normalized.applierId));
  const applierAlive = applier?.alive === true
    && LIVE_PROVIDER_NUMBER_IS_FINITE(applier.hp) && applier.hp > 0;
  const applierDead = hasSourceBoundDeadLifeState(applier);
  if (normalized.key !== 'damage_taken' || normalized.multiplier !== 1.32
      || normalized.turns !== 1 || normalized.source !== 'Judgment Seal'
      || typeof normalized.applierId !== 'string' || !liveProviderStringTrim(normalized.applierId)
      || !applier || LIVE_EMPTY_STRING(applier.id) === LIVE_EMPTY_STRING(recipient.id)
      || applier.side === recipient.side || (!applierAlive && !applierDead)
      || recipient.alive !== true || !LIVE_PROVIDER_NUMBER_IS_FINITE(recipient.hp) || recipient.hp <= 0) {
    throw new TypeError('Judgment Seal effect must bind an opposing applier with a source-valid life state and the maintained 1.32 one-action damage_taken record');
  }
}

function validateTauntStatePatch({ roster, unitId, path, op, value }) {
  const fields = ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'];
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(path) || path.length !== fields.length || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Taunt hypothesis patches must set the complete caster-owned state tuple atomically');
  }
  for (let index = 0; index < fields.length; index += 1) {
    if (path[index] !== fields[index]) {
      fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
        'Taunt hypothesis patches must set the complete caster-owned state tuple atomically');
    }
  }

  let caster = null;
  for (let index = 0; index < roster.length; index += 1) {
    const candidate = roster[index];
    if (candidate && LIVE_EMPTY_STRING(candidate.id) === LIVE_EMPTY_STRING(unitId)) {
      caster = candidate;
      break;
    }
  }
  if (!caster) throw new TypeError('Taunt hypothesis patch requires an existing caster');

  function hasOwnDescriptorValue(descriptor) {
    return descriptor != null
      && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value']);
  }

  let casterDescriptors;
  try {
    casterDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(caster);
  } catch (_reflectionError) {
    throw new TypeError('Taunt caster source descriptors must be safely readable');
  }
  const aliveDescriptor = casterDescriptors.alive;
  const hpDescriptor = casterDescriptors.hp;
  if (!aliveDescriptor || !hasOwnDescriptorValue(aliveDescriptor)
      || !aliveDescriptor.enumerable || aliveDescriptor.value !== true
      || !hpDescriptor || !hasOwnDescriptorValue(hpDescriptor)
      || !hpDescriptor.enumerable || typeof hpDescriptor.value !== 'number'
      || !LIVE_PROVIDER_NUMBER_IS_FINITE(hpDescriptor.value) || hpDescriptor.value <= 0) {
    fail('LIVE_HYPOTHESIS_TAUNT_CASTER_LIFE_UNRESOLVED',
      'Taunt caster state alternatives require an explicitly living source actor');
  }

  const sourceStatesDescriptor = casterDescriptors.sourceFieldStates;
  if (!sourceStatesDescriptor || !hasOwnDescriptorValue(sourceStatesDescriptor)
      || !sourceStatesDescriptor.enumerable
      || !sourceStatesDescriptor.value || typeof sourceStatesDescriptor.value !== 'object'
      || LIVE_EMPTY_ARRAY_IS_ARRAY(sourceStatesDescriptor.value)) {
    fail('LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
      'Taunt alternatives require a complete own-data source-field ledger');
  }

  let sourceStateDescriptors;
  try {
    const sourceStatesPrototype = LIVE_EMPTY_GET_PROTOTYPE_OF(sourceStatesDescriptor.value);
    if (sourceStatesPrototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && sourceStatesPrototype !== null) {
      fail('LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
        'Taunt source-field ledger must have a plain or null prototype');
    }
    sourceStateDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(sourceStatesDescriptor.value);
  } catch (_reflectionError) {
    throw new TypeError('Taunt source-field descriptors must be safely readable');
  }

  const lifeFields = [['alive', 'boolean_true'], ['hp', 'number_positive']];
  for (let index = 0; index < lifeFields.length; index += 1) {
    const field = lifeFields[index][0];
    const expected = lifeFields[index][1];
    const descriptor = sourceStateDescriptors[field];
    if (!descriptor || !hasOwnDescriptorValue(descriptor)
        || !descriptor.enumerable || descriptor.value !== expected) {
      fail('LIVE_HYPOTHESIS_TAUNT_CASTER_LIFE_UNRESOLVED',
        'Taunt alternatives require explicit typed life-state evidence for ' + field);
    }
  }

  let prototype = LIVE_EMPTY_GET_PROTOTYPE_OF(caster);
  for (let depth = 0; prototype !== null; depth += 1) {
    if (depth >= 64) {
      fail('LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
        'Taunt caster prototype chain exceeded the bounded inspection depth');
    }
    for (let index = 0; index < fields.length; index += 1) {
      if (LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(prototype, fields[index])) {
        fail('LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
          'Taunt alternatives cannot shadow inherited source state for ' + fields[index]);
      }
    }
    prototype = LIVE_EMPTY_GET_PROTOTYPE_OF(prototype);
  }

  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (hasOwnDescriptorValue(casterDescriptors[field])) {
      fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
        'a Taunt hypothesis may not overwrite a source-present caster tuple');
    }
    const descriptor = sourceStateDescriptors[field];
    if (!descriptor || !hasOwnDescriptorValue(descriptor)
        || !descriptor.enumerable || descriptor.value !== 'absent') {
      fail('LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
        'Taunt alternatives require explicit source absence for ' + field);
    }
  }

  let valueDescriptors;
  let valuePrototype;
  try {
    valuePrototype = LIVE_EMPTY_GET_PROTOTYPE_OF(value);
    if (value && typeof value === 'object' && !LIVE_EMPTY_ARRAY_IS_ARRAY(value)) {
      valueDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
    }
  } catch (_reflectionError) {
    throw new TypeError('Taunt state tuple must be safely inspectable own-data state');
  }
  if (!value || typeof value !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(value)
      || !valueDescriptors
      || (valuePrototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && valuePrototype !== null)) {
    throw new TypeError('Taunt patch value must be a plain own-data state tuple');
  }
  const keys = LIVE_EMPTY_REFLECT_OWN_KEYS(valueDescriptors);
  if (keys.length !== fields.length) {
    throw new TypeError('Taunt patch value must contain exactly three tuple fields');
  }
  for (let index = 0; index < keys.length; index += 1) {
    let fieldKnown = false;
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      if (keys[index] === fields[fieldIndex]) fieldKnown = true;
    }
    if (!fieldKnown || typeof keys[index] !== 'string') {
      throw new TypeError('Taunt patch value must contain exactly three tuple fields');
    }
  }
  for (let index = 0; index < fields.length; index += 1) {
    const descriptor = valueDescriptors[fields[index]];
    if (!descriptor || !hasOwnDescriptorValue(descriptor) || !descriptor.enumerable) {
      throw new TypeError('Taunt tuple fields must be enumerable own data properties');
    }
  }
  const turns = valueDescriptors.tauntTurnsRemaining.value;
  const skip = valueDescriptors.tauntSkipNextOwnerEnd.value;
  const source = valueDescriptors.tauntSource.value;
  const inactive = turns === 0 && skip === false && source === null;
  // Effects.applyTaunt() creates the tuple with skipNextOwnerEnd=true. The
  // first caster owner-end preserves turns and consumes only that latch, so
  // both fresh and consumed forms are legitimate simulator states. The source
  // still constrains duration: Taunt is one action; Rampage Howl is one or two.
  const activeLatch = skip === true || skip === false;
  const activeTaunt = turns === 1 && activeLatch && source === 'Taunt';
  const activeRampageHowl = activeLatch && source === 'Rampage Howl'
    && (turns === 1 || turns === 2);
  if (!inactive && !activeTaunt && !activeRampageHowl) {
    throw new TypeError(
      'Taunt tuple must be inactive (0,false,null), active Taunt (1,true|false,Taunt), '
        + 'or active Rampage Howl (1|2,true|false,Rampage Howl)'
    );
  }
}

function validateHypothesisPatch(patch) {
  if (LIVE_EMPTY_ARRAY_IS_ARRAY(patch.path) && patch.path.length === 3
      && patch.path[0] === 'tauntTurnsRemaining'
      && patch.path[1] === 'tauntSkipNextOwnerEnd'
      && patch.path[2] === 'tauntSource'
      && patch.op === 'set') {
    return validateTauntStatePatch(patch);
  }
  if (LIVE_EMPTY_ARRAY_IS_ARRAY(patch.path) && patch.path.length === 3
      && patch.path[0] === 'burnTurns'
      && patch.path[1] === 'burnDamagePenaltyActive'
      && patch.path[2] === 'burnActionPending'
      && patch.op === 'set') {
    return validateBurnStatePatch(patch);
  }
  if (LIVE_EMPTY_ARRAY_IS_ARRAY(patch.path) && patch.path.length === 2
      && patch.path[0] === 'bleedStacks' && patch.path[1] === 'bleedTurns'
      && patch.op === 'set') {
    return validateBleedStatePatch(patch);
  }
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(patch.path) || patch.path.length !== 1 || patch.op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'live hypothesis patches permit only explicitly modeled single-field set operations');
  }
  if (patch.path[0] === 'aegisProtections') return validateAegisPatch(patch);
  if (patch.path[0] === 'poisonTurns') return validatePoisonTurnsPatch(patch);
  if (patch.path[0] === 'stunTurns') return validateStunTurnsPatch(patch);
  if (patch.path[0] === 'frostfireEffects') return validateFrostfireEffectsPatch(patch);
  if (patch.path[0] === 'effects') return validateJudgmentSealEffectsPatch(patch);
  fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
    'live hypothesis patches permit only modeled Aegis, Poison, Stun, Bleed, Burn, Taunt, Frostfire and Judgment Seal state transitions');
}


const CURRENT_VIEWER_COMBAT_PROFILE_FIELDS = Object.freeze([
  Object.freeze({ engineField: 'attackCore', sourceField: 'attack_core_effective' }),
  Object.freeze({ engineField: 'attackEquipment', sourceField: 'equipment_attack' }),
  Object.freeze({ engineField: 'petAttackContribution', sourceField: 'pet_attack_contribution' }),
  Object.freeze({ engineField: 'defenseCore', sourceField: 'defense_core_effective' }),
  Object.freeze({ engineField: 'defenseEquipment', sourceField: 'equipment_defense' }),
  Object.freeze({ engineField: 'petDefenseContribution', sourceField: 'pet_defense_contribution' }),
  Object.freeze({ engineField: 'petDefenseRaw', sourceField: 'pet_defense_raw_total' })
]);
const CURRENT_VIEWER_COMBAT_PROFILE_RECORD_FIELDS = Object.freeze([
  'schema', 'source', 'temporalScope', 'profileStage', 'matchId', 'turnNo',
  'lastLogId', 'actorUnitKey', 'actorSide', 'status',
  'combatStatChannelsComplete', 'fields'
]);
const CURRENT_VIEWER_COMBAT_PROFILE_FIELD_RECORD_FIELDS = Object.freeze([
  'engineField', 'sourceField', 'sourcePath', 'state'
]);

function snapshotCurrentViewerCombatProfileForClone(rowDescriptors, rowPrototype) {
  // This marker is internal to the snapshot boundary; a supplied marker is
  // never accepted as proof about the original profile.
  if (rowDescriptors.currentCombatProfileSourceState) {
    return { present: true, status: 'invalid', value: null };
  }
  const descriptor = rowDescriptors.currentCombatProfile;
  if (!descriptor) {
    let prototype = rowPrototype;
    try {
      for (let depth = 0; prototype !== null; depth += 1) {
        if (depth >= 64) return { present: true, status: 'reflection_error', value: null };
        if (LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(prototype, 'currentCombatProfile')) {
          return { present: true, status: 'inherited', value: null };
        }
        prototype = LIVE_EMPTY_GET_PROTOTYPE_OF(prototype);
      }
    } catch (_reflectionError) {
      return { present: true, status: 'reflection_error', value: null };
    }
    return { present: false, status: 'absent', value: null };
  }
  if (!descriptor.enumerable) return { present: true, status: 'non_enumerable', value: null };
  if (!LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) {
    return { present: true, status: 'accessor', value: null };
  }
  const profile = descriptor.value;
  if (!profile || typeof profile !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(profile)) {
    return { present: true, status: 'invalid', value: null };
  }

  try {
    const prototype = LIVE_EMPTY_GET_PROTOTYPE_OF(profile);
    if (prototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && prototype !== null) {
      return { present: true, status: 'invalid', value: null };
    }
    const profileDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(profile);
    const profileKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(profileDescriptors);
    if (profileKeys.length !== CURRENT_VIEWER_COMBAT_PROFILE_RECORD_FIELDS.length) {
      return { present: true, status: 'invalid', value: null };
    }
    const safeProfile = LIVE_PROVIDER_OBJECT_CREATE(null);
    for (let index = 0; index < CURRENT_VIEWER_COMBAT_PROFILE_RECORD_FIELDS.length; index += 1) {
      const field = CURRENT_VIEWER_COMBAT_PROFILE_RECORD_FIELDS[index];
      const fieldDescriptor = profileDescriptors[field];
      if (!fieldDescriptor || fieldDescriptor.enumerable !== true
          || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, fieldDescriptor, ['value'])) {
        return { present: true, status: 'invalid', value: null };
      }
      if (field !== 'fields') {
        const value = fieldDescriptor.value;
        const valueType = typeof value;
        if (value !== null && valueType !== 'string' && valueType !== 'number' && valueType !== 'boolean') {
          return { present: true, status: 'invalid', value: null };
        }
        LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeProfile, field, {
          value, enumerable: true, configurable: true, writable: true
        });
      }
    }

    const fields = profileDescriptors.fields.value;
    if (!LIVE_EMPTY_ARRAY_IS_ARRAY(fields)
        || LIVE_EMPTY_GET_PROTOTYPE_OF(fields) !== LIVE_EMPTY_ARRAY_PROTOTYPE) {
      return { present: true, status: 'invalid', value: null };
    }
    const fieldDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(fields);
    const fieldKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(fieldDescriptors);
    const lengthDescriptor = fieldDescriptors.length;
    if (!lengthDescriptor
        || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
        || lengthDescriptor.value !== CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length
        || fieldKeys.length !== CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length + 1) {
      return { present: true, status: 'invalid', value: null };
    }
    const safeFields = new LIVE_PROVIDER_ARRAY(CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length);
    for (let index = 0; index < CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length; index += 1) {
      const rowDescriptor = fieldDescriptors[LIVE_EMPTY_STRING(index)];
      if (!rowDescriptor || rowDescriptor.enumerable !== true
          || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, rowDescriptor, ['value'])) {
        return { present: true, status: 'invalid', value: null };
      }
      const row = rowDescriptor.value;
      if (!row || typeof row !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(row)) {
        return { present: true, status: 'invalid', value: null };
      }
      const rowPrototype = LIVE_EMPTY_GET_PROTOTYPE_OF(row);
      if (rowPrototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && rowPrototype !== null) {
        return { present: true, status: 'invalid', value: null };
      }
      const rowDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(row);
      const rowKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(rowDescriptors);
      if (rowKeys.length !== CURRENT_VIEWER_COMBAT_PROFILE_FIELD_RECORD_FIELDS.length) {
        return { present: true, status: 'invalid', value: null };
      }
      const safeRow = LIVE_PROVIDER_OBJECT_CREATE(null);
      for (let fieldIndex = 0; fieldIndex < CURRENT_VIEWER_COMBAT_PROFILE_FIELD_RECORD_FIELDS.length; fieldIndex += 1) {
        const field = CURRENT_VIEWER_COMBAT_PROFILE_FIELD_RECORD_FIELDS[fieldIndex];
        const valueDescriptor = rowDescriptors[field];
        if (!valueDescriptor || valueDescriptor.enumerable !== true
            || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, valueDescriptor, ['value'])
            || typeof valueDescriptor.value !== 'string') {
          return { present: true, status: 'invalid', value: null };
        }
        LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeRow, field, {
          value: valueDescriptor.value, enumerable: true, configurable: true, writable: true
        });
      }
      LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeFields, LIVE_EMPTY_STRING(index), {
        value: safeRow, enumerable: true, configurable: true, writable: true
      });
    }
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeProfile, 'fields', {
      value: safeFields, enumerable: true, configurable: true, writable: true
    });
    return { present: true, status: 'observed', value: safeProfile };
  } catch (_reflectionError) {
    return { present: true, status: 'reflection_error', value: null };
  }
}

function currentViewerCombatProfileObservationForActor(roster, actorId, matchId, turnNo, sourceCursor) {
  let actor = null;
  for (let index = 0; index < roster.length; index += 1) {
    if (roster[index] && roster[index].id === actorId) {
      actor = roster[index];
      break;
    }
  }
  if (!actor) return null;
  const statusDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(actor, 'currentCombatProfileSourceState');
  const profileDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(actor, 'currentCombatProfile');
  if (statusDescriptor && LIVE_EMPTY_REFLECT_APPLY(
    LIVE_EMPTY_HAS_OWN_PROPERTY, statusDescriptor, ['value'])) {
    return {
      schema: 'veyra.current_viewer_combat_profile_preview.r244.v1',
      source: 'pvp_battle_state.php',
      authority: 'observational_only_not_legality',
      status: typeof statusDescriptor.value === 'string' ? statusDescriptor.value : 'invalid',
      knownFieldCount: 0,
      fieldCount: CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length,
      actorUnitKey: null,
      fields: []
    };
  }
  if (!profileDescriptor || profileDescriptor.enumerable !== true
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, profileDescriptor, ['value'])) return null;
  const profile = profileDescriptor.value;
  if (!profile || typeof profile !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(profile)) return null;

  const invalid = status => ({
    schema: 'veyra.current_viewer_combat_profile_preview.r244.v1',
    source: 'pvp_battle_state.php',
    authority: 'observational_only_not_legality',
    status,
    knownFieldCount: 0,
    fieldCount: CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length,
    actorUnitKey: typeof profile.actorUnitKey === 'string' ? profile.actorUnitKey : null,
    fields: []
  });
  const profileField = field => {
    const descriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(profile, field);
    return descriptor && descriptor.enumerable === true
        && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])
      ? descriptor.value : undefined;
  };
  if (profileField('schema') !== 'veyra.current_viewer_combat_profile.r244.v1'
      || profileField('source') !== 'pvp_battle_state.php'
      || profileField('temporalScope') !== 'current_same_response_roster_snapshot'
      || profileField('profileStage') !== 'current_effective_combat_channels'
      || LIVE_EMPTY_STRING(profileField('matchId')) !== LIVE_EMPTY_STRING(matchId)
      || profileField('turnNo') !== turnNo
      || profileField('lastLogId') !== sourceCursor.lastLogId
      || profileField('actorSide') !== actor.side
      || typeof profileField('actorUnitKey') !== 'string'
      || !liveProviderStringTrim(profileField('actorUnitKey'))) {
    return invalid('stale_or_mismatched');
  }
  const position = actor.position;
  if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(position) || position < 1 || position > 5
      || (actor.side !== 'ally' && actor.side !== 'enemy')) return invalid('invalid');

  const sourceStatesDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(actor, 'sourceFieldStates');
  if (!sourceStatesDescriptor || sourceStatesDescriptor.enumerable !== true
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, sourceStatesDescriptor, ['value'])
      || !sourceStatesDescriptor.value || typeof sourceStatesDescriptor.value !== 'object'
      || LIVE_EMPTY_ARRAY_IS_ARRAY(sourceStatesDescriptor.value)) return invalid('invalid');
  const sourceStateDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(sourceStatesDescriptor.value);
  const profileFields = profileField('fields');
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(profileFields)
      || profileFields.length !== CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length) return invalid('invalid');

  const fields = [];
  let knownFieldCount = 0;
  for (let index = 0; index < CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length; index += 1) {
    const spec = CURRENT_VIEWER_COMBAT_PROFILE_FIELDS[index];
    const row = profileFields[index];
    const expectedPath = 'teams.' + actor.side + '.players_by_num.' + LIVE_EMPTY_STRING(position) + '.' + spec.sourceField;
    if (!row || row.engineField !== spec.engineField
        || row.sourceField !== spec.sourceField || row.sourcePath !== expectedPath
        || typeof row.state !== 'string') return invalid('invalid');
    const sourceStateDescriptor = sourceStateDescriptors[spec.sourceField];
    if (!sourceStateDescriptor || sourceStateDescriptor.enumerable !== true
        || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, sourceStateDescriptor, ['value'])
        || sourceStateDescriptor.value !== row.state) return invalid('invalid');

    const field = { engineField: spec.engineField, sourceField: spec.sourceField, sourceState: row.state };
    if (row.state === 'number_zero' || row.state === 'number_positive') {
      const valueDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(actor, spec.engineField);
      if (!valueDescriptor || valueDescriptor.enumerable !== true
          || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, valueDescriptor, ['value'])
          || typeof valueDescriptor.value !== 'number'
          || !LIVE_PROVIDER_NUMBER_IS_FINITE(valueDescriptor.value)
          || valueDescriptor.value < 0
          || (row.state === 'number_zero' ? valueDescriptor.value !== 0 : valueDescriptor.value <= 0)) {
        return invalid('invalid');
      }
      field.value = valueDescriptor.value;
      knownFieldCount += 1;
    }
    liveProviderArrayPush(fields, field);
  }
  const complete = knownFieldCount === CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length;
  if (profileField('status') !== (complete ? 'complete' : 'incomplete')
      || profileField('combatStatChannelsComplete') !== complete) return invalid('invalid');
  return {
    schema: 'veyra.current_viewer_combat_profile_preview.r244.v1',
    source: 'pvp_battle_state.php',
    authority: 'observational_only_not_legality',
    status: complete ? 'complete' : 'incomplete',
    knownFieldCount,
    fieldCount: CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length,
    actorUnitKey: profileField('actorUnitKey'),
    fields
  };
}

function preflightSourceFieldStatesForClone(roster) {
  let isArray;
  try {
    isArray = LIVE_EMPTY_ARRAY_IS_ARRAY(roster);
  } catch (_arrayError) {
    fail('LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
      'source-field sidecars must be inspectable before hypothesis snapshotting');
  }
  if (!isArray) return roster;

  const lengthDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(roster, 'length');
  if (!lengthDescriptor
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
      || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > 512) {
    return roster;
  }

  const tauntFields = [
    'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'
  ];
  const detachedRoster = new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(lengthDescriptor.value);
  let changed = false;

  function hasValueDescriptor(descriptor) {
    return descriptor != null
      && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value']);
  }
  function isTauntField(key) {
    for (let index = 0; index < tauntFields.length; index += 1) {
      if (key === tauntFields[index]) return true;
    }
    return false;
  }
  function inheritedTauntState(prototype) {
    let current = prototype;
    for (let depth = 0; current !== null; depth += 1) {
      if (depth >= 64) return true;
      for (let index = 0; index < tauntFields.length; index += 1) {
        if (LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(current, tauntFields[index])) return true;
      }
      if (LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(current, 'sourceFieldStates')) return true;
      current = LIVE_EMPTY_GET_PROTOTYPE_OF(current);
    }
    return false;
  }

  function inheritedFrostfireSourceState(prototype) {
    let current = prototype;
    for (let depth = 0; current !== null; depth += 1) {
      if (depth >= 64) return true;
      if (LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(current, 'frostfireEffectsFieldState')
          || LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(current, 'frostfireEffects')
          || LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(current, 'sourceFieldStates')) return true;
      current = LIVE_EMPTY_GET_PROTOTYPE_OF(current);
    }
    return false;
  }

  for (let rowIndex = 0; rowIndex < lengthDescriptor.value; rowIndex += 1) {
    const rowDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(roster, LIVE_EMPTY_STRING(rowIndex));
    if (!hasValueDescriptor(rowDescriptor)) {
      liveEmptyArrayWrite(detachedRoster, rowIndex, undefined);
      changed = true;
      continue;
    }
    const row = rowDescriptor.value;
    if (!row || typeof row !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(row)) {
      liveEmptyArrayWrite(detachedRoster, rowIndex, row);
      continue;
    }

    let rowDescriptors;
    try {
      rowDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(row);
    } catch (_rowReflectionError) {
      fail('LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
        'source-field row descriptors must be safely readable before hypothesis snapshotting');
    }

    const requiredSourceFields = ['id', 'alive', 'hp'];
    for (let fieldIndex = 0; fieldIndex < requiredSourceFields.length; fieldIndex += 1) {
      const field = requiredSourceFields[fieldIndex];
      const descriptor = rowDescriptors[field];
      if (descriptor && !hasValueDescriptor(descriptor)) {
        fail('LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
          field + ' accessor cannot be cloned before source validation');
      }
    }

    let tauntUnknown = false;
    let rowPrototype = null;
    let rowPrototypeInspectable = true;
    try {
      rowPrototype = LIVE_EMPTY_GET_PROTOTYPE_OF(row);
      tauntUnknown = inheritedTauntState(rowPrototype);
    } catch (_rowPrototypeError) {
      tauntUnknown = true;
      rowPrototypeInspectable = false;
    }
    // Frostfire's current R244 sidecar is independent of the older
    // sourceFieldStates map. Quarantine ambiguous values before structuredClone
    // can invoke a getter or erase inherited ledger state.
    let frostfireKnownnessUnknown = !rowPrototypeInspectable;
    const frostfireKnownnessDescriptor = rowDescriptors.frostfireEffectsFieldState;
    if (frostfireKnownnessDescriptor
        && (!hasValueDescriptor(frostfireKnownnessDescriptor)
          || frostfireKnownnessDescriptor.enumerable !== true)) {
      frostfireKnownnessUnknown = true;
    } else if (frostfireKnownnessDescriptor
        && frostfireKnownnessDescriptor.value === 'absent') {
      const ownLedgerDescriptor = rowDescriptors.frostfireEffects;
      if (ownLedgerDescriptor
          && (!hasValueDescriptor(ownLedgerDescriptor) || ownLedgerDescriptor.enumerable !== true)) {
        frostfireKnownnessUnknown = true;
      }
    }
    try {
      if (inheritedFrostfireSourceState(rowPrototype)) frostfireKnownnessUnknown = true;
    } catch (_frostfirePrototypeError) {
      frostfireKnownnessUnknown = true;
    }
    const currentCombatProfileSnapshot = snapshotCurrentViewerCombatProfileForClone(
      rowDescriptors, rowPrototype
    );

    // A safely inspectable own data tuple is source-present, including
    // zero/false. Preserve it for the direct validator to reject as already
    // present; only accessor/non-enumerable tuple fields are unverified.
    let sourceTuplePresent = false;
    for (let index = 0; index < tauntFields.length; index += 1) {
      const descriptor = rowDescriptors[tauntFields[index]];
      if (!descriptor) continue;
      if (!hasValueDescriptor(descriptor) || descriptor.enumerable !== true) {
        tauntUnknown = true;
      } else {
        sourceTuplePresent = true;
      }
    }

    const sidecarDescriptor = rowDescriptors.sourceFieldStates;
    let sidecarDescriptors = null;
    let sidecarPresent = Boolean(sidecarDescriptor);
    if (sidecarDescriptor) {
      if (!hasValueDescriptor(sidecarDescriptor) || sidecarDescriptor.enumerable !== true
          || !sidecarDescriptor.value || typeof sidecarDescriptor.value !== 'object'
          || LIVE_EMPTY_ARRAY_IS_ARRAY(sidecarDescriptor.value)) {
        tauntUnknown = true;
        frostfireKnownnessUnknown = true;
      } else {
        const sidecar = sidecarDescriptor.value;
        try {
          const sidecarPrototype = LIVE_EMPTY_GET_PROTOTYPE_OF(sidecar);
          if (sidecarPrototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && sidecarPrototype !== null) {
            tauntUnknown = true;
          }
          // Even an ordinary-looking Proxy is detached through its descriptor
          // table; structuredClone must never execute its getters or clone its
          // caller-owned prototype.
          sidecarDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(sidecar);
          if (inheritedTauntState(sidecarPrototype)) tauntUnknown = true;
          if (inheritedFrostfireSourceState(sidecarPrototype)) {
            frostfireKnownnessUnknown = true;
          }
          const legacyFrostfireDescriptor = sidecarDescriptors.frostfireEffects;
          const misplacedFrostfireStateDescriptor = sidecarDescriptors.frostfireEffectsFieldState;
          if ((legacyFrostfireDescriptor
              && (!hasValueDescriptor(legacyFrostfireDescriptor)
                || legacyFrostfireDescriptor.enumerable !== true))
              || misplacedFrostfireStateDescriptor) {
            frostfireKnownnessUnknown = true;
          }
          // A present accessor/non-enumerable tuple tag is unknown, not absent.
          for (let index = 0; index < tauntFields.length; index += 1) {
            const descriptor = sidecarDescriptors[tauntFields[index]];
            if (descriptor && (!hasValueDescriptor(descriptor) || descriptor.enumerable !== true)) {
              tauntUnknown = true;
            }
          }
        } catch (_sidecarReflectionError) {
          // The direct materializer API rejects an uninspectable sidecar before
          // clone. The higher-level provider owns sanitization and omits such
          // a sidecar before it reaches this strict boundary.
          fail('LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
            'sourceFieldStates descriptors must be safely readable before snapshotting');
        }
      }
    } else {
      try {
        const prototype = rowPrototype;
        if (prototype !== LIVE_EMPTY_OBJECT_PROTOTYPE && prototype !== null
            && inheritedTauntState(prototype)) tauntUnknown = true;
      } catch (_rowPrototypeError) {
        tauntUnknown = true;
      }
    }

    // A present source-field ledger is copied by own data descriptors. If its
    // prototype/tags are ambiguous, preserve unrelated own tags but mark the
    // complete Taunt tuple unverified rather than pretending that a missing
    // or inherited entry proves absence.
    let safeSidecar = null;
    if (sidecarPresent || tauntUnknown) {
      safeSidecar = LIVE_PROVIDER_OBJECT_CREATE(null);
      if (sidecarDescriptors) {
        const sidecarKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(sidecarDescriptors);
        for (let keyIndex = 0; keyIndex < sidecarKeys.length; keyIndex += 1) {
          const key = sidecarKeys[keyIndex];
          const descriptor = sidecarDescriptors[key];
          if (typeof key !== 'string' || isTauntField(key)
              || !descriptor || descriptor.enumerable !== true || !hasValueDescriptor(descriptor)) {
            continue;
          }
          LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeSidecar, key, {
            value: descriptor.value, enumerable: true, configurable: true, writable: true
          });
        }
      }
      if (tauntUnknown) {
        for (let index = 0; index < tauntFields.length; index += 1) {
          LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeSidecar, tauntFields[index], {
            value: 'unverified', enumerable: true, configurable: true, writable: true
          });
        }
      } else if (sidecarDescriptors) {
        // Preserve valid own Taunt tags exactly. A missing tag remains missing
        // and the direct validator will still reject it as unknown.
        for (let index = 0; index < tauntFields.length; index += 1) {
          const field = tauntFields[index];
          const descriptor = sidecarDescriptors[field];
          if (descriptor && descriptor.enumerable === true && hasValueDescriptor(descriptor)) {
            LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeSidecar, field, {
              value: descriptor.value, enumerable: true, configurable: true, writable: true
            });
          }
        }
      }
    }

    // If no sidecar or inherited Taunt state needs detaching, keep the original
    // row. Otherwise build a plain own-data row so clone cannot erase inherited
    // Taunt state before the explicit 'unverified' tags are materialized.
    if (!safeSidecar && !frostfireKnownnessUnknown && !currentCombatProfileSnapshot.present) {
      liveEmptyArrayWrite(detachedRoster, rowIndex, row);
      continue;
    }

    const safeRow = LIVE_PROVIDER_OBJECT_CREATE(LIVE_EMPTY_OBJECT_PROTOTYPE);
    const rowKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(rowDescriptors);
    for (let keyIndex = 0; keyIndex < rowKeys.length; keyIndex += 1) {
      const key = rowKeys[keyIndex];
      if (typeof key !== 'string' || key === 'sourceFieldStates'
          || (frostfireKnownnessUnknown && key === 'frostfireEffectsFieldState')
          || key === 'currentCombatProfile' || key === 'currentCombatProfileSourceState'
          || (isTauntField(key) && (!sourceTuplePresent || tauntUnknown))) continue;
      const descriptor = rowDescriptors[key];
      if (!descriptor || descriptor.enumerable !== true) continue;
      if (!hasValueDescriptor(descriptor)) {
        // Required identity/life fields were rejected above. Other accessor
        // values are omitted from the detached source snapshot, never invoked.
        continue;
      }
      LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeRow, key, {
        value: descriptor.value, enumerable: true, configurable: true, writable: true
      });
    }
    if (safeSidecar) {
      LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeRow, 'sourceFieldStates', {
        value: safeSidecar, enumerable: true, configurable: true, writable: true
      });
    }
    if (frostfireKnownnessUnknown) {
      LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeRow, 'frostfireEffectsFieldState', {
        value: 'uninspectable', enumerable: true, configurable: true, writable: true
      });
    }
    if (currentCombatProfileSnapshot.status === 'observed') {
      LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeRow, 'currentCombatProfile', {
        value: currentCombatProfileSnapshot.value, enumerable: true, configurable: true, writable: true
      });
    } else if (currentCombatProfileSnapshot.present) {
      LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(safeRow, 'currentCombatProfileSourceState', {
        value: currentCombatProfileSnapshot.status, enumerable: true, configurable: true, writable: true
      });
    }
    liveEmptyArrayWrite(detachedRoster, rowIndex, safeRow);
    changed = true;
  }

  return changed ? detachedRoster : roster;
}

function buildLiveHypothesisSet({
  matchId,
  turnNo,
  actorId,
  baselineState,
  sourceCursor,
  hypothesisGroups,
  unmodeledMechanics = [],
  maxScenarioCount = 64,
  nativeHypothesisOnlyTokenCandidates = []
} = {}) {
  if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(LIVE_EMPTY_NUMBER(matchId)) || LIVE_EMPTY_NUMBER(matchId) < 1
      || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(LIVE_EMPTY_NUMBER(turnNo)) || LIVE_EMPTY_NUMBER(turnNo) < 0
      || typeof actorId !== 'string' || !liveProviderStringTrim(actorId)) {
    throw new TypeError('live hypothesis identity requires a positive match, nonnegative turn and actor');
  }
  if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(maxScenarioCount) || maxScenarioCount < 2 || maxScenarioCount > 256) {
    throw new RangeError('maxScenarioCount must be an integer in [2,256]');
  }
  if (!sourceCursor || sourceCursor.status !== 'contiguous_response_batch_only'
      || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(sourceCursor.sinceLogId) || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(sourceCursor.lastLogId)
      || sourceCursor.sinceLogId > sourceCursor.lastLogId) {
    throw new TypeError('live hypotheses require a contiguous same-response log cursor');
  }
  // structuredClone reads accessor-backed properties. Inspect every present
  // sourceFieldStates ledger by captured own descriptors first, so malformed
  // Native sidecars are rejected without executing caller-owned getters.
  const cloneSafeBaselineState = preflightSourceFieldStatesForClone(baselineState);
  const baseline = clone(cloneSafeBaselineState);
  const baselineIdentity = rosterIdentity(baseline);
  if (!baselineIdentity.some(unit => unit.id === actorId)) {
    throw new TypeError('live hypothesis actor must exist in the observed baseline roster');
  }
  const actorCombatProfileObservation = currentViewerCombatProfileObservationForActor(
    baseline, actorId, matchId, turnNo, sourceCursor
  );
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(unmodeledMechanics)) {
    throw new TypeError('unmodeledMechanics must be an array');
  }
  const normalizedUnmodeledMechanics = liveProviderArrayMap(unmodeledMechanics, (item, index) => {
    record(item, 'unmodeledMechanics[' + index + ']');
    const targetScope = item.targetScope ?? 'recipient';
    const targetIdentityValid = targetScope === 'global'
      ? item.recipientId === null
      : targetScope === 'recipient'
        && typeof item.recipientId === 'string' && liveProviderStringTrim(item.recipientId).length > 0;
    if (typeof item.mechanic !== 'string' || !liveProviderStringTrim(item.mechanic)
        || !targetIdentityValid
        || typeof item.disposition !== 'string' || !liveProviderStringTrim(item.disposition)
        || typeof item.rationale !== 'string' || !liveProviderStringTrim(item.rationale)
        || !LIVE_EMPTY_ARRAY_IS_ARRAY(item.eventLogIds) || item.eventLogIds.length === 0
        || !liveProviderArrayEvery(item.eventLogIds, id => LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(id) && id > 0)
        || !LIVE_EMPTY_ARRAY_IS_ARRAY(item.evidenceRefs) || item.evidenceRefs.length === 0
        || !liveProviderArrayEvery(item.evidenceRefs, ref => typeof ref === 'string' && liveProviderStringTrim(ref))
        || (item.sourceActorId != null
          && (typeof item.sourceActorId !== 'string' || !liveProviderStringTrim(item.sourceActorId)))) {
      throw new TypeError('unmodeled mechanic entries require a typed target scope, disposition, rationale, event ids and evidence refs');
    }
    return {
      mechanic: item.mechanic,
      ...(targetScope === 'global'
        ? { targetScope: 'global', recipientId: null }
        : { recipientId: item.recipientId }),
      ...(item.sourceActorId == null ? {} : { sourceActorId: item.sourceActorId }),
      disposition: item.disposition,
      rationale: item.rationale,
      eventLogIds: liveProviderArraySort(liveProviderUniqueArray(item.eventLogIds), (a, b) => a - b),
      evidenceRefs: liveProviderArraySort(liveProviderUniqueArray(item.evidenceRefs))
    };
  });
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(hypothesisGroups)
      || (hypothesisGroups.length === 0 && normalizedUnmodeledMechanics.length === 0)) return null;
  const groups = liveProviderArrayMap(hypothesisGroups, (group, groupIndex) => {
    record(group, 'hypothesisGroups[' + groupIndex + ']');
    if (typeof group.id !== 'string' || !liveProviderStringTrim(group.id)
        || typeof group.rationale !== 'string' || !liveProviderStringTrim(group.rationale)
        || !LIVE_EMPTY_ARRAY_IS_ARRAY(group.evidenceRefs) || group.evidenceRefs.length === 0
        || !LIVE_EMPTY_ARRAY_IS_ARRAY(group.options) || group.options.length < 2) {
      throw new TypeError('each live hypothesis group requires identity, rationale, evidence refs and at least two options');
    }
    const options = liveProviderArrayMap(group.options, (option, optionIndex) => {
      record(option, 'hypothesisGroups[' + groupIndex + '].options[' + optionIndex + ']');
      if (typeof option.id !== 'string' || !liveProviderStringTrim(option.id)
          || typeof option.assumption !== 'string' || !liveProviderStringTrim(option.assumption)
          || !liveProviderSetHas(EVIDENCE_CLASSES, option.evidenceClass)
          || !LIVE_EMPTY_ARRAY_IS_ARRAY(option.patches)) {
        throw new TypeError('live hypothesis option identity, assumption, evidence class and patches are required');
      }
      const normalizedPatches = [];
      for (let patchIndex = 0; patchIndex < option.patches.length; patchIndex += 1) {
        const patch = snapshotHypothesisPatchEnvelope(option.patches[patchIndex]);
        const normalizedValue = validateHypothesisPatch({ ...patch, roster: baseline });
        if (patch.path[0] === 'frostfireEffects') {
          liveEmptyArrayWrite(normalizedPatches, patchIndex, {
            unitId: patch.unitId,
            path: ['frostfireEffects'],
            op: patch.op,
            value: normalizedValue
          });
        } else {
          liveEmptyArrayWrite(normalizedPatches, patchIndex, clone(patch));
        }
      }
      return clone({ ...option, patches: normalizedPatches });
    });
    return { id: group.id, rationale: group.rationale, evidenceRefs: liveProviderArraySlice(group.evidenceRefs, 0), options };
  });
  let theoreticalCount = 1;
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    theoreticalCount *= groups[groupIndex].options.length;
    if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(theoreticalCount)) {
      theoreticalCount = LIVE_EMPTY_NUMBER_MAX_SAFE_INTEGER;
      break;
    }
  }
  // Never expose a deterministic Cartesian-product prefix as a
  // worst-case ranking. A truncated prefix is order-biased across mechanic
  // groups; callers receive no hypothesis set when complete enumeration
  // exceeds the fixed live-scenario ceiling.
  if (theoreticalCount > maxScenarioCount) return null;

  const scenarios = [];
  const selected = [];
  function emit() {
    const initialState = clone(baseline);
    for (let selectedIndex = 0; selectedIndex < selected.length; selectedIndex += 1) {
      const row = selected[selectedIndex];
      for (let patchIndex = 0; patchIndex < row.option.patches.length; patchIndex += 1) {
        const patch = row.option.patches[patchIndex];
        const recipient = liveProviderArrayFind(initialState,
          unit => LIVE_EMPTY_STRING(unit.id) === LIVE_EMPTY_STRING(patch.unitId));
        if (patch.path.length === 2
            && patch.path[0] === 'bleedStacks' && patch.path[1] === 'bleedTurns') {
          const bleedState = clone(patch.value);
          Object.defineProperties(recipient, {
            bleedStacks: {
              value: bleedState.bleedStacks, enumerable: true, writable: true, configurable: true
            },
            bleedTurns: {
              value: bleedState.bleedTurns, enumerable: true, writable: true, configurable: true
            }
          });
        } else if (patch.path.length === 3
            && patch.path[0] === 'burnTurns'
            && patch.path[1] === 'burnDamagePenaltyActive'
            && patch.path[2] === 'burnActionPending') {
          const burnState = clone(patch.value);
          Object.defineProperties(recipient, {
            burnTurns: {
              value: burnState.burnTurns, enumerable: true, writable: true, configurable: true
            },
            burnDamagePenaltyActive: {
              value: burnState.burnDamagePenaltyActive,
              enumerable: true, writable: true, configurable: true
            },
            burnActionPending: {
              value: burnState.burnActionPending, enumerable: true, writable: true, configurable: true
            }
          });
        } else if (patch.path.length === 3
            && patch.path[0] === 'tauntTurnsRemaining'
            && patch.path[1] === 'tauntSkipNextOwnerEnd'
            && patch.path[2] === 'tauntSource') {
          const tauntState = clone(patch.value);
          LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(recipient, 'tauntTurnsRemaining', {
            value: tauntState.tauntTurnsRemaining, enumerable: true, writable: true, configurable: true
          });
          LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(recipient, 'tauntSkipNextOwnerEnd', {
            value: tauntState.tauntSkipNextOwnerEnd, enumerable: true, writable: true, configurable: true
          });
          LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(recipient, 'tauntSource', {
            value: tauntState.tauntSource, enumerable: true, writable: true, configurable: true
          });
        } else if (patch.path.length === 1 && patch.path[0] === 'poisonTurns') {
          // Poison's legacy boolean is a compatibility projection of the
          // owner-turn clock. The patch validator already proves neither
          // field was source-present, so materialize both atomically in each
          // cloned simulator world instead of creating an incomplete status.
          const poisonTurns = clone(patch.value);
          Object.defineProperties(recipient, {
            poisonTurns: {
              value: poisonTurns, enumerable: true, writable: true, configurable: true
            },
            poisoned: {
              value: poisonTurns > 0, enumerable: true, writable: true, configurable: true
            }
          });
        } else if (patch.path.length === 1 && patch.path[0] === 'stunTurns') {
          // Publish the counter as own data, not through ordinary [[Set]]:
          // an inherited numeric/status setter must not swallow a simulator
          // patch after the baseline has been snapshotted.
          LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(recipient, 'stunTurns', {
            value: clone(patch.value), enumerable: true, writable: true, configurable: true
          });
        } else {
          recipient[patch.path[0]] = clone(patch.value);
        }
      }
    }
    const trace = liveProviderArrayMap(selected, row => {
      const rateEvidence = copyHypothesisRateEvidence(row.option.rateEvidence);
      return {
        groupId: row.group.id,
        optionId: row.option.id,
        assumption: row.option.assumption,
        evidenceClass: row.option.evidenceClass,
        ...(rateEvidence ? { rateEvidence } : {}),
        evidenceRefs: row.option.evidenceRefs || row.group.evidenceRefs,
        ...(row.option.engineAssumptions ? {
          engineAssumptions: clone(row.option.engineAssumptions)
        } : {})
      };
    });
    const engineAssumptions = engineAssumptionsFromTrustedTrace(
      trace, nativeHypothesisOnlyTokenCandidates
    );
    const scenario = {
      scenarioId: 'live:' + LIVE_EMPTY_STRING(matchId) + ':' + LIVE_EMPTY_STRING(turnNo) + ':'
        + liveProviderArrayJoin(liveProviderArrayMap(trace, row => row.groupId + '=' + row.optionId), '+'),
      sourceMatchId: 'live-match:' + LIVE_EMPTY_STRING(matchId),
      sourceMatchStartedAtMs: 0,
      sourceMatchFinalAtMs: 0,
      scenarioStartedAtMs: 0,
      randomSeed: 0,
      initialActorId: actorId,
      initiativeOrder: liveProviderArrayMap(baselineIdentity, unit => unit.id),
      initialState,
      syntheticOnly: false,
      hypothesisOnly: true,
      hypothesisTrace: trace,
      ...(engineAssumptions.manaShieldResidualExpiryPolicy !== null ? {
        manaShieldResidualExpiryPolicy: engineAssumptions.manaShieldResidualExpiryPolicy
      } : {})
    };
    trustedBuiltScenarioAegisOverkillPolicy.set(
      scenario, engineAssumptions.aegisOverkillPolicy
    );
    const scenarioTokenTransitionPolicy = engineAssumptions.tokenTransitionPolicy === null
      ? null
      : LIVE_PROVIDER_OBJECT_FREEZE({
        ...engineAssumptions.tokenTransitionPolicy,
        actorId: scenario.initialActorId
      });
    trustedBuiltScenarioTokenTransitionPolicy.set(
      scenario, scenarioTokenTransitionPolicy
    );
    trustedBuiltScenarioActionRiderOutcomes.set(scenario, LIVE_PROVIDER_OBJECT_FREEZE([]));
    liveProviderArrayPush(scenarios, freezeHypothesisGraph(scenario));
  }
  function visit(index) {
    if (index === groups.length) {
      emit();
      return;
    }
    const group = groups[index];
    for (let optionIndex = 0; optionIndex < group.options.length; optionIndex += 1) {
      liveEmptyArrayAppend(selected, { group, option: group.options[optionIndex] });
      visit(index + 1);
      selected.length -= 1;
    }
  }
  visit(0);
  const optionCoverageByGroup = {};
  let optionCoverageComplete = true;
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const group = groups[groupIndex];
    const representedOptionIds = new LIVE_PROVIDER_ARRAY();
    for (let scenarioIndex = 0; scenarioIndex < scenarios.length; scenarioIndex += 1) {
      const trace = scenarios[scenarioIndex].hypothesisTrace;
      for (let traceIndex = 0; traceIndex < trace.length; traceIndex += 1) {
        if (trace[traceIndex].groupId === group.id) {
          liveProviderArrayPush(representedOptionIds, trace[traceIndex].optionId);
        }
      }
    }
    const represented = liveProviderUniqueArray(representedOptionIds);
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(optionCoverageByGroup, group.id, {
      value: represented, enumerable: true, configurable: true, writable: true
    });
    for (let optionIndex = 0; optionIndex < group.options.length; optionIndex += 1) {
      if (!liveProviderArrayIncludes(represented, group.options[optionIndex].id)) {
        optionCoverageComplete = false;
      }
    }
  }
  // A single unchanged baseline world is useful only as a diagnostic when a
  // known mechanic is explicitly unmodeled. The ranker withholds maximin in
  // that case; it is never promoted as a complete scenario comparison.
  if (scenarios.length < 2 && normalizedUnmodeledMechanics.length === 0) return null;
  const evidenceRefValues = new LIVE_PROVIDER_ARRAY();
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const group = groups[groupIndex];
    for (let refIndex = 0; refIndex < group.evidenceRefs.length; refIndex += 1) {
      liveProviderArrayPush(evidenceRefValues, group.evidenceRefs[refIndex]);
    }
    for (let optionIndex = 0; optionIndex < group.options.length; optionIndex += 1) {
      const optionRefs = group.options[optionIndex].evidenceRefs || [];
      for (let refIndex = 0; refIndex < optionRefs.length; refIndex += 1) {
        liveProviderArrayPush(evidenceRefValues, optionRefs[refIndex]);
      }
    }
  }
  for (let mechanicIndex = 0; mechanicIndex < normalizedUnmodeledMechanics.length; mechanicIndex += 1) {
    const refs = normalizedUnmodeledMechanics[mechanicIndex].evidenceRefs;
    for (let refIndex = 0; refIndex < refs.length; refIndex += 1) {
      liveProviderArrayPush(evidenceRefValues, refs[refIndex]);
    }
  }
  const evidenceRefs = liveProviderArraySort(liveProviderUniqueArray(evidenceRefValues));
  const hypothesisSet = {
    schema: HYPOTHESIS_SET_SCHEMA,
    // Keep the response identity inside the trusted set so Browser Shadow's
    // informational descriptor observation can bind to the exact cursor/side.
    matchId: LIVE_EMPTY_STRING(matchId),
    turnNo: LIVE_EMPTY_NUMBER(turnNo),
    actorSide: baselineIdentity.find(unit => unit.id === actorId)?.side ?? null,
    actorCombatProfileObservation,
    hypothesisSetId: 'live:' + LIVE_EMPTY_STRING(matchId) + ':' + LIVE_EMPTY_STRING(turnNo) + ':' + LIVE_EMPTY_STRING(sourceCursor.lastLogId),
    hiddenStateSet: {
      schema: 'veyra.research.hidden_state_completion_set.r267.v1',
      setId: 'live:' + LIVE_EMPTY_STRING(matchId) + ':' + LIVE_EMPTY_STRING(turnNo) + ':' + LIVE_EMPTY_STRING(sourceCursor.lastLogId),
      complete: false,
      completenessEvidence: null,
      probabilitiesAssigned: false,
      evidenceRefs
    },
    sourceCursor: clone(sourceCursor),
    coverage: {
      hypothesisGroupCount: groups.length,
      generatedScenarioCount: scenarios.length,
      theoreticalScenarioCount: theoreticalCount,
      truncated: scenarios.length < theoreticalCount,
      optionCoverageByGroup,
      optionCoverageComplete,
      mechanicCoverageComplete: normalizedUnmodeledMechanics.length === 0,
      unmodeledMechanics: normalizedUnmodeledMechanics,
      probabilitiesAssigned: false
    },
    scenarios
  };
  const nativeDecisionKeys = [];
  for (let scenarioIndex = 0; scenarioIndex < scenarios.length; scenarioIndex += 1) {
    const tokenPolicy = liveProviderWeakMapGet(
      trustedBuiltScenarioTokenTransitionPolicy, scenarios[scenarioIndex]
    );
    if (tokenPolicy?.hypothesisOnlyCandidate === true
        && !liveProviderArrayIncludes(nativeDecisionKeys, tokenPolicy.nativeDecisionKey)) {
      liveEmptyArrayAppend(nativeDecisionKeys, tokenPolicy.nativeDecisionKey);
    }
  }
  if (nativeDecisionKeys.length > 1) {
    throw new TypeError('one live hypothesis set cannot combine conditional Native candidates from different decisions');
  }
  trustedHypothesisSetNativeDecisionKeys.set(
    hypothesisSet, LIVE_PROVIDER_OBJECT_FREEZE(nativeDecisionKeys)
  );
  trustedHypothesisSets.add(hypothesisSet);
  return freezeHypothesisGraph(hypothesisSet);
}


const R445_SPELLBREAKER_HYPOTHESIS_SCHEMA = 'veyra.r445.conditional_attack_outcome_hypotheses.v1';
const R445_SPELLBREAKER_HYPOTHESIS_ID = 'spellbreaker_cut_buff_removal';
const R445_SPELLBREAKER_HYPOTHESIS_REASON = 'spellbreaker_cut_outcome_unresolved';
const LIVE_ACTION_RIDER_HYPOTHESIS_SCHEMA = 'veyra.live_action_rider_outcome_hypothesis.v1';
const R445_SPELLBREAKER_UNRESOLVED_INPUT = 'eventTimeSpellbreakerCutBonusAppliedOutcome';
const R445_SPELLBREAKER_EVIDENCE_REFS = LIVE_PROVIDER_OBJECT_FREEZE([
  'src/actions/current_viewer_action_envelope_provider.js#SpellbreakerCut',
  'data/skill_riders.json#Spellbreaker%20Cut'
]);

function liveHypothesisExactOwnDataKeys(value, expectedKeys) {
  if (!value || typeof value !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(value)) return false;
  const descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
  const keys = LIVE_EMPTY_REFLECT_OWN_KEYS(descriptors);
  if (keys.length !== expectedKeys.length) return false;
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    const descriptor = descriptors[key];
    if (typeof key !== 'string' || !liveProviderArrayIncludes(expectedKeys, key)
        || !descriptor || descriptor.enumerable !== true
        || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) return false;
  }
  return true;
}

function validateR445SpellbreakerOutcomeCandidate(action, actorId, index) {
  if (!action || action.actorId !== actorId || action.outcomeStatus !== 'unresolved'
      || action.outcomeReasonCode !== R445_SPELLBREAKER_HYPOTHESIS_REASON
      || !LIVE_EMPTY_ARRAY_IS_ARRAY(action.outcomeUnresolvedInputs)
      || action.outcomeUnresolvedInputs.length !== 1
      || action.outcomeUnresolvedInputs[0] !== R445_SPELLBREAKER_UNRESOLVED_INPUT
      || typeof action.outcomeEvidence !== 'string' || !liveProviderStringTrim(action.outcomeEvidence)
      || action.skill?.name !== 'Spellbreaker Cut' || action.skill.kind !== 'atk'
      || action.skill.riders?.bonusWhenBuffRemoved !== 0.5
      || typeof action.targetId !== 'string' || !liveProviderStringTrim(action.targetId)
      || action.riderOutcomes != null || action.hypothesisOutcome != null) return null;
  const outcome = action.legalityEvidence?.outcome;
  const hypotheses = outcome?.hypotheses;
  if (!outcome || outcome.status !== 'unresolved'
      || outcome.reasonCode !== R445_SPELLBREAKER_HYPOTHESIS_REASON
      || !liveHypothesisExactOwnDataKeys(hypotheses,
        ['schema', 'hypothesisId', 'status', 'probabilitiesAssigned', 'options', 'unresolvedInputs'])
      || hypotheses.schema !== R445_SPELLBREAKER_HYPOTHESIS_SCHEMA
      || hypotheses.hypothesisId !== R445_SPELLBREAKER_HYPOTHESIS_ID
      || hypotheses.status !== 'bounded_symbolic_not_scored'
      || hypotheses.probabilitiesAssigned !== false
      || !LIVE_EMPTY_ARRAY_IS_ARRAY(hypotheses.unresolvedInputs)
      || hypotheses.unresolvedInputs.length !== 1
      || hypotheses.unresolvedInputs[0] !== R445_SPELLBREAKER_UNRESOLVED_INPUT
      || !LIVE_EMPTY_ARRAY_IS_ARRAY(hypotheses.options)
      || hypotheses.options.length !== 2) return null;
  const notApplied = hypotheses.options[0];
  const applied = hypotheses.options[1];
  if (!liveHypothesisExactOwnDataKeys(notApplied, ['id', 'bonusApplied', 'evidenceClass'])
      || notApplied.id !== 'bonus_not_applied' || notApplied.bonusApplied !== false
      || notApplied.evidenceClass !== 'simulator_assumption'
      || !liveHypothesisExactOwnDataKeys(applied,
        ['id', 'bonusApplied', 'bonusWhenBuffRemoved', 'evidenceClass'])
      || applied.id !== 'bonus_applied' || applied.bonusApplied !== true
      || applied.bonusWhenBuffRemoved !== 0.5
      || applied.evidenceClass !== 'simulator_assumption') return null;
  const executionKey = candidateExecutionIdentity(action);
  // Execution identity intentionally excludes skill mechanics. Bind the
  // scenario capability separately to the exact own-data rider contract that
  // authorized this R445 expansion, so a per-world provider cannot reuse the
  // outcome for a same-target candidate with a changed kind or rider.
  const riderContractIdentity = liveEmptyJsonStringify([
    action.skill.name,
    action.skill.kind,
    action.skill.riders.bonusWhenBuffRemoved
  ]);
  return {
    id: 'r445-spellbreaker-target-' + index,
    executionKey,
    riderContractIdentity,
    options: [
      {
        id: 'bonus_not_applied',
        assumption: 'Simulator alternative: Spellbreaker Cut does not receive its conditional buff-removal bonus for this target.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: R445_SPELLBREAKER_EVIDENCE_REFS,
        policy: LIVE_PROVIDER_OBJECT_FREEZE({
          actorId, candidateExecutionIdentity: executionKey, skillName: 'Spellbreaker Cut',
          riderContractIdentity, optionId: 'bonus_not_applied', bonusApplied: false,
          evidence: 'R445 bounded alternative; event-time trigger application is not source-resolved for this decision.'
        })
      },
      {
        id: 'bonus_applied',
        assumption: 'Simulator alternative: Spellbreaker Cut removes a supported buff and receives the canonical +50% rider for this target.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: R445_SPELLBREAKER_EVIDENCE_REFS,
        policy: LIVE_PROVIDER_OBJECT_FREEZE({
          actorId, candidateExecutionIdentity: executionKey, skillName: 'Spellbreaker Cut',
          riderContractIdentity, optionId: 'bonus_applied', bonusApplied: true,
          evidence: 'R445 bounded alternative; the +50% rider is canonical, but its event-time application remains a simulator assumption.'
        })
      }
    ]
  };
}

function readR267OwnDataField(record, field, label, integrityBaseline) {
  if (!record || typeof record !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(record)) {
    throw new LIVE_PROVIDER_TYPE_ERROR(label + ' must be an own-data record');
  }
  let descriptor;
  try {
    descriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
  } catch (_reflectionError) {
    assertLiveProviderIntrinsicsIntact(label + '.' + field + ' descriptor failure', integrityBaseline);
    throw new LIVE_PROVIDER_TYPE_ERROR(label + '.' + field + ' must be an own-data property');
  }
  assertLiveProviderIntrinsicsIntact(label + '.' + field + ' descriptor', integrityBaseline);
  if (!descriptor) return { present: false, value: undefined };
  if (descriptor.enumerable !== true
      || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) {
    throw new LIVE_PROVIDER_TYPE_ERROR(label + '.' + field + ' must be an own-data property');
  }
  return { present: true, value: descriptor.value };
}

function defineR267ProjectedField(target, field, fieldValue) {
  LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(target, field, {
    value: fieldValue, enumerable: true, configurable: true, writable: true
  });
}

function snapshotR267OptionalField(record, field, label, integrityBaseline) {
  const observed = readR267OwnDataField(record, field, label, integrityBaseline);
  return observed.present
    ? snapshotLiveProviderData(observed.value, label + '.' + field,
      { nodes: 0, active: new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(32), activeCount: 0 },
      0, integrityBaseline)
    : undefined;
}

/**
 * Read only the contract needed by the R445 Spellbreaker expansion.
 * Non-Spellbreaker candidates are identified from their own-data skill name
 * and skipped before any unrelated metadata is traversed. In particular,
 * currentViewerSkillDescriptor is readiness evidence owned by the R422 path:
 * it may legitimately contain unavailable/accessor-backed fields and is not
 * an input to Spellbreaker outcome expansion.
 */
function projectR445SpellbreakerCandidate(rawAction, index, integrityBaseline) {
  if (!rawAction || typeof rawAction !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(rawAction)) {
    throw new LIVE_PROVIDER_TYPE_ERROR('conditional outcome candidate must be an own-data record');
  }
  const label = 'conditional outcome candidate ' + index;
  const skillField = readR267OwnDataField(rawAction, 'skill', label, integrityBaseline);
  if (!skillField.present || !skillField.value
      || typeof skillField.value !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(skillField.value)) return null;

  const skillName = readR267OwnDataField(skillField.value, 'name', label + '.skill', integrityBaseline);
  if (!skillName.present || skillName.value !== 'Spellbreaker Cut') return null;

  const skillKind = readR267OwnDataField(skillField.value, 'kind', label + '.skill', integrityBaseline);
  const ridersField = readR267OwnDataField(skillField.value, 'riders', label + '.skill', integrityBaseline);
  let riderBonus;
  if (ridersField.present && ridersField.value
      && typeof ridersField.value === 'object' && !LIVE_EMPTY_ARRAY_IS_ARRAY(ridersField.value)) {
    riderBonus = readR267OwnDataField(
      ridersField.value, 'bonusWhenBuffRemoved', label + '.skill.riders', integrityBaseline
    ).value;
  }

  const projectedSkill = {};
  defineR267ProjectedField(projectedSkill, 'name', skillName.value);
  if (skillKind.present) defineR267ProjectedField(projectedSkill, 'kind', skillKind.value);
  if (ridersField.present) {
    const projectedRiders = {};
    if (riderBonus !== undefined) defineR267ProjectedField(projectedRiders, 'bonusWhenBuffRemoved', riderBonus);
    defineR267ProjectedField(projectedSkill, 'riders', projectedRiders);
  }

  const projected = {};
  defineR267ProjectedField(projected, 'skill', projectedSkill);
  const directFields = [
    'actorId', 'outcomeStatus', 'outcomeReasonCode', 'outcomeEvidence',
    'targetId', 'mode', 'variant', 'riderOutcomes', 'hypothesisOutcome'
  ];
  for (let fieldIndex = 0; fieldIndex < directFields.length; fieldIndex += 1) {
    const field = directFields[fieldIndex];
    const observed = readR267OwnDataField(rawAction, field, label, integrityBaseline);
    if (observed.present) defineR267ProjectedField(projected, field, observed.value);
  }

  for (const field of ['targetIds', 'outcomeUnresolvedInputs']) {
    const value = snapshotR267OptionalField(rawAction, field, label, integrityBaseline);
    if (value !== undefined) defineR267ProjectedField(projected, field, value);
  }

  const legalityEvidenceField = readR267OwnDataField(rawAction, 'legalityEvidence', label, integrityBaseline);
  if (legalityEvidenceField.present && legalityEvidenceField.value
      && typeof legalityEvidenceField.value === 'object'
      && !LIVE_EMPTY_ARRAY_IS_ARRAY(legalityEvidenceField.value)) {
    const outcomeField = readR267OwnDataField(
      legalityEvidenceField.value, 'outcome', label + '.legalityEvidence', integrityBaseline
    );
    if (outcomeField.present && outcomeField.value
        && typeof outcomeField.value === 'object' && !LIVE_EMPTY_ARRAY_IS_ARRAY(outcomeField.value)) {
      const projectedOutcome = {};
      for (const field of ['status', 'reasonCode']) {
        const observed = readR267OwnDataField(
          outcomeField.value, field, label + '.legalityEvidence.outcome', integrityBaseline
        );
        if (observed.present) defineR267ProjectedField(projectedOutcome, field, observed.value);
      }
      const hypotheses = snapshotR267OptionalField(
        outcomeField.value, 'hypotheses', label + '.legalityEvidence.outcome', integrityBaseline
      );
      if (hypotheses !== undefined) defineR267ProjectedField(projectedOutcome, 'hypotheses', hypotheses);
      const projectedEvidence = {};
      defineR267ProjectedField(projectedEvidence, 'outcome', projectedOutcome);
      defineR267ProjectedField(projected, 'legalityEvidence', projectedEvidence);
    }
  }
  assertLiveProviderIntrinsicsIntact('conditional outcome candidate projection', integrityBaseline);
  return projected;
}

/** Expand only R445's finite Spellbreaker outcome, independently per target. */
function extendLiveHypothesisSetWithCandidateOutcomeAlternatives(hypothesisSet, legalActions, actorId) {
  if ((typeof hypothesisSet !== 'object' && typeof hypothesisSet !== 'function')
      || hypothesisSet === null || !liveProviderWeakSetHas(trustedHypothesisSets, hypothesisSet)) {
    const error = new LIVE_PROVIDER_TYPE_ERROR('conditional outcome expansion requires a trusted hypothesis set');
    error.code = 'LIVE_HYPOTHESIS_SET_UNTRUSTED';
    throw error;
  }
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(legalActions) || typeof actorId !== 'string'
      || !liveProviderStringTrim(actorId)) throw new LIVE_PROVIDER_TYPE_ERROR(
    'conditional outcome expansion requires current-viewer candidate actions and actor identity');
  const integrityBaseline = captureLiveProviderIntegrityBaseline();
  let actionArrayPrototype;
  let actionArrayLengthDescriptor;
  try {
    actionArrayPrototype = LIVE_EMPTY_GET_PROTOTYPE_OF(legalActions);
    actionArrayLengthDescriptor =
      LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(legalActions, 'length');
  } catch (_reflectionError) {
    assertLiveProviderIntrinsicsIntact('conditional outcome candidate array reflection', integrityBaseline);
    throw new LIVE_PROVIDER_TYPE_ERROR(
      'conditional outcome candidate array must be safely inspectable own data');
  }
  if (actionArrayPrototype !== LIVE_EMPTY_ARRAY_PROTOTYPE
      || !actionArrayLengthDescriptor
      || !LIVE_EMPTY_REFLECT_APPLY(
        LIVE_EMPTY_HAS_OWN_PROPERTY, actionArrayLengthDescriptor, ['value'])
      || actionArrayLengthDescriptor.enumerable !== false
      || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(actionArrayLengthDescriptor.value)
      || actionArrayLengthDescriptor.value < 0 || actionArrayLengthDescriptor.value > 10000) {
    assertLiveProviderIntrinsicsIntact('conditional outcome candidate array validation', integrityBaseline);
    throw new LIVE_PROVIDER_TYPE_ERROR(
      'conditional outcome candidate array must be a bounded dense native array');
  }
  const actionCount = actionArrayLengthDescriptor.value;
  const baseScenarios = hypothesisSet.scenarios;
  const baseCoverage = hypothesisSet.coverage;
  if (!baseScenarios.length || baseCoverage?.truncated !== false
      || baseCoverage.generatedScenarioCount !== baseScenarios.length
      || baseCoverage.theoreticalScenarioCount !== baseScenarios.length) {
    fail('LIVE_HYPOTHESIS_SCENARIO_COVERAGE_INCOMPLETE',
      'conditional outcome expansion requires complete existing scenario coverage');
  }
  for (let index = 0; index < baseScenarios.length; index += 1) {
    const scenario = baseScenarios[index];
    if (!liveProviderWeakMapHas(trustedBuiltScenarioAegisOverkillPolicy, scenario)
        || !liveProviderWeakMapHas(trustedBuiltScenarioTokenTransitionPolicy, scenario)
        || !liveProviderWeakMapHas(trustedBuiltScenarioActionRiderOutcomes, scenario)) {
      fail('LIVE_HYPOTHESIS_SCENARIO_UNTRUSTED',
        'conditional outcome expansion requires builder-issued scenario capabilities');
    }
  }

  const groups = [];
  const seen = new LIVE_PROVIDER_SET();
  const usedGroupIds = new LIVE_PROVIDER_SET();
  const existingCoverage = baseCoverage.optionCoverageByGroup || {};
  const existingGroupIds = LIVE_EMPTY_REFLECT_OWN_KEYS(existingCoverage);
  for (let index = 0; index < existingGroupIds.length; index += 1) {
    liveProviderSetAdd(usedGroupIds, existingGroupIds[index]);
  }
  const prior = liveProviderWeakMapGet(trustedBuiltScenarioActionRiderOutcomes, baseScenarios[0]);
  for (let index = 0; index < actionCount; index += 1) {
    let actionDescriptor;
    try {
      actionDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(legalActions, LIVE_EMPTY_STRING(index));
    } catch (_reflectionError) {
      assertLiveProviderIntrinsicsIntact('conditional outcome candidate descriptor', integrityBaseline);
      throw new LIVE_PROVIDER_TYPE_ERROR(
        'conditional outcome candidate entries must be safely inspectable own data');
    }
    if (!actionDescriptor || actionDescriptor.enumerable !== true
        || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, actionDescriptor, ['value'])) {
      assertLiveProviderIntrinsicsIntact('conditional outcome candidate entry validation', integrityBaseline);
      throw new LIVE_PROVIDER_TYPE_ERROR(
        'conditional outcome candidate array must contain dense enumerable own-data entries');
    }
    const action = projectR445SpellbreakerCandidate(
      actionDescriptor.value, index, integrityBaseline
    );
    if (action === null) continue;
    if (action.actorId !== actorId) fail('LIVE_HYPOTHESIS_CANDIDATE_ACTOR_MISMATCH',
      'Spellbreaker Cut hypotheses must remain bound to the current actor');
    const executionKey = candidateExecutionIdentity(action);
    let alreadyExpanded = false;
    for (let priorIndex = 0; priorIndex < prior.length; priorIndex += 1) {
      if (prior[priorIndex].candidateExecutionIdentity === executionKey) alreadyExpanded = true;
    }
    if (alreadyExpanded) continue;
    const group = validateR445SpellbreakerOutcomeCandidate(action, actorId, index);
    if (!group) continue;
    if (liveProviderSetHas(seen, executionKey)) fail('LIVE_HYPOTHESIS_DUPLICATE_WORLD_CANDIDATE',
      'Spellbreaker outcome groups require unique execution identities');
    liveProviderSetAdd(seen, executionKey);
    const baseGroupId = 'r445-spellbreaker-target-' + index;
    let groupId = baseGroupId;
    let suffix = 1;
    while (liveProviderSetHas(usedGroupIds, groupId)) {
      groupId = baseGroupId + '-' + suffix;
      suffix += 1;
    }
    liveProviderSetAdd(usedGroupIds, groupId);
    group.id = groupId;
    liveEmptyArrayAppend(groups, group);
  }
  assertLiveProviderIntrinsicsIntact('conditional outcome candidate enumeration', integrityBaseline);
  if (!groups.length) return {
    hypothesisSet, status: 'no_supported_candidates', addedGroupCount: 0,
    candidateCount: 0, baseScenarioCount: baseScenarios.length,
    generatedScenarioCount: baseScenarios.length, probabilitiesAssigned: false
  };

  let factor = 1;
  for (let index = 0; index < groups.length; index += 1) {
    factor *= groups[index].options.length;
    if (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(factor) || factor > 256
        || baseScenarios.length * factor > 256) return {
      hypothesisSet, status: 'scenario_budget_exceeded',
      addedGroupCount: groups.length, candidateCount: groups.length,
      baseScenarioCount: baseScenarios.length, generatedScenarioCount: baseScenarios.length,
      maximumScenarioCount: 256, probabilitiesAssigned: false
    };
  }

  const scenarios = [];
  const selected = [];
  function emit(baseScenario) {
    const trace = liveProviderArraySlice(baseScenario.hypothesisTrace || [], 0);
    const policies = liveProviderArraySlice(
      liveProviderWeakMapGet(trustedBuiltScenarioActionRiderOutcomes, baseScenario), 0);
    let suffix = '';
    for (let index = 0; index < selected.length; index += 1) {
      const selectedOption = selected[index];
      const traceRow = {
        groupId: selectedOption.group.id,
        optionId: selectedOption.option.id,
        assumption: selectedOption.option.assumption,
        evidenceClass: selectedOption.option.evidenceClass,
        evidenceRefs: liveProviderArraySlice(selectedOption.option.evidenceRefs, 0)
      };
      const rateEvidence = copyHypothesisRateEvidence(selectedOption.option.rateEvidence);
      if (rateEvidence) traceRow.rateEvidence = rateEvidence;
      liveProviderArrayPush(trace, traceRow);
      liveProviderArrayPush(policies, selectedOption.option.policy);
      suffix += (suffix ? '+' : '') + selectedOption.group.id + '=' + selectedOption.option.id;
    }
    const scenario = {
      ...baseScenario,
      scenarioId: LIVE_EMPTY_STRING(baseScenario.scenarioId) + '|r445:' + suffix,
      hypothesisTrace: trace
    };
    liveProviderWeakMapSet(trustedBuiltScenarioAegisOverkillPolicy, scenario,
      liveProviderWeakMapGet(trustedBuiltScenarioAegisOverkillPolicy, baseScenario));
    liveProviderWeakMapSet(trustedBuiltScenarioTokenTransitionPolicy, scenario,
      liveProviderWeakMapGet(trustedBuiltScenarioTokenTransitionPolicy, baseScenario));
    liveProviderWeakMapSet(trustedBuiltScenarioActionRiderOutcomes, scenario,
      LIVE_PROVIDER_OBJECT_FREEZE(policies));
    liveProviderArrayPush(scenarios, freezeHypothesisGraph(scenario));
  }
  function visit(baseScenario, groupIndex) {
    if (groupIndex === groups.length) return emit(baseScenario);
    const group = groups[groupIndex];
    for (let optionIndex = 0; optionIndex < group.options.length; optionIndex += 1) {
      liveProviderArrayPush(selected, { group, option: group.options[optionIndex] });
      visit(baseScenario, groupIndex + 1);
      selected.length -= 1;
    }
  }
  for (let index = 0; index < baseScenarios.length; index += 1) visit(baseScenarios[index], 0);

  const optionCoverageByGroup = { ...(baseCoverage.optionCoverageByGroup || {}) };
  for (let index = 0; index < groups.length; index += 1) {
    optionCoverageByGroup[groups[index].id] = ['bonus_not_applied', 'bonus_applied'];
  }
  const evidenceRefs = liveProviderArraySlice(hypothesisSet.hiddenStateSet.evidenceRefs || [], 0);
  for (let index = 0; index < R445_SPELLBREAKER_EVIDENCE_REFS.length; index += 1) {
    const ref = R445_SPELLBREAKER_EVIDENCE_REFS[index];
    if (!liveProviderArrayIncludes(evidenceRefs, ref)) liveProviderArrayPush(evidenceRefs, ref);
  }
  liveProviderArraySort(evidenceRefs, (left, right) => left.localeCompare(right));
  const expanded = {
    ...hypothesisSet,
    hypothesisSetId: LIVE_EMPTY_STRING(hypothesisSet.hypothesisSetId) + ':r445-spellbreaker:' + groups.length,
    hiddenStateSet: { ...hypothesisSet.hiddenStateSet, evidenceRefs, probabilitiesAssigned: false },
    coverage: {
      ...baseCoverage,
      hypothesisGroupCount: baseCoverage.hypothesisGroupCount + groups.length,
      generatedScenarioCount: scenarios.length,
      theoreticalScenarioCount: scenarios.length,
      truncated: false,
      optionCoverageByGroup,
      optionCoverageComplete: baseCoverage.optionCoverageComplete !== false
    },
    scenarios
  };
  trustedHypothesisSets.add(expanded);
  const frozen = freezeHypothesisGraph(expanded);
  return {
    hypothesisSet: frozen, status: 'expanded',
    addedGroupCount: groups.length, candidateCount: groups.length,
    baseScenarioCount: baseScenarios.length, generatedScenarioCount: scenarios.length,
    maximumScenarioCount: 256, probabilitiesAssigned: false
  };
}

function resolveTrustedScenarioActionRiderOutcomes(scenario) {
  if (scenario == null) return LIVE_PROVIDER_OBJECT_FREEZE([]);
  if ((typeof scenario !== 'object' && typeof scenario !== 'function')
      || !liveProviderWeakMapHas(trustedScenarioActionRiderOutcomes, scenario)) {
    throw new LIVE_PROVIDER_TYPE_ERROR(
      'action rider outcomes require an exact scenario issued by the maintained scorer');
  }
  return liveProviderWeakMapGet(trustedScenarioActionRiderOutcomes, scenario);
}

function applyTrustedScenarioActionRiderOutcomes(actions, actorId, scenario) {
  const policies = resolveTrustedScenarioActionRiderOutcomes(scenario);
  const integrityBaseline = captureLiveProviderIntegrityBaseline();
  const byExecutionKey = new LIVE_PROVIDER_MAP();
  for (let index = 0; index < policies.length; index += 1) {
    const policy = policies[index];
    if (!policy || policy.actorId !== actorId || policy.skillName !== 'Spellbreaker Cut'
        || typeof policy.candidateExecutionIdentity !== 'string'
        || typeof policy.riderContractIdentity !== 'string'
        || typeof policy.bonusApplied !== 'boolean' || typeof policy.evidence !== 'string'
        || !liveProviderStringTrim(policy.evidence)
        || liveProviderMapHas(byExecutionKey, policy.candidateExecutionIdentity)) {
      fail('LIVE_HYPOTHESIS_ACTION_OUTCOME_POLICY_INVALID',
        'scenario-bound Spellbreaker outcome policy is malformed or duplicated');
    }
    liveProviderMapSet(byExecutionKey, policy.candidateExecutionIdentity, policy);
  }
  const output = new LIVE_PROVIDER_ARRAY(actions.length);
  let uncoveredSpellbreakerCandidateCount = 0;
  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index];
    const executionKey = candidateExecutionIdentity(action);
    const policy = liveProviderMapGet(byExecutionKey, executionKey);
    if (!policy) {
      // A per-world candidate provider may introduce a valid R445 Spellbreaker
      // candidate that was absent from the baseline array used to construct
      // scenario capabilities. Keep it unresolved and count the uncovered
      // provider occurrence explicitly; never guess a branch or reuse another
      // target's private outcome policy.
      if (validateR445SpellbreakerOutcomeCandidate(action, actorId, index)) {
        uncoveredSpellbreakerCandidateCount += 1;
      }
      liveEmptyArrayWrite(output, index, action);
      continue;
    }
    // The execution key binds actor/skill/target/mode/variant but deliberately
    // omits mechanics. Re-read the narrow own-data rider contract before
    // applying a baseline capability to a per-world candidate. A same-identity
    // candidate with a changed/missing kind or rider is provider-only for this
    // outcome and must remain unresolved rather than inherit the baseline.
    const projectedContract = projectR445SpellbreakerCandidate(
      action, index, integrityBaseline
    );
    const currentRiderContractIdentity = projectedContract
      ? liveEmptyJsonStringify([
        projectedContract.skill.name,
        projectedContract.skill.kind ?? null,
        projectedContract.skill.riders?.bonusWhenBuffRemoved ?? null
      ]) : null;
    if (currentRiderContractIdentity !== policy.riderContractIdentity) {
      uncoveredSpellbreakerCandidateCount += 1;
      liveEmptyArrayWrite(output, index, action);
      continue;
    }
    if (action.actorId !== actorId || action.skill?.name !== 'Spellbreaker Cut'
        || action.outcomeStatus !== 'unresolved'
        || action.outcomeReasonCode !== R445_SPELLBREAKER_HYPOTHESIS_REASON
        || !LIVE_EMPTY_ARRAY_IS_ARRAY(action.outcomeUnresolvedInputs)
        || action.outcomeUnresolvedInputs.length !== 1
        || action.outcomeUnresolvedInputs[0] !== R445_SPELLBREAKER_UNRESOLVED_INPUT
        || action.riderOutcomes != null) {
      fail('LIVE_HYPOTHESIS_ACTION_OUTCOME_SOURCE_CONFLICT',
        'per-world Spellbreaker candidate conflicts with its source-unresolved outcome contract');
    }
    const resolved = cloneCandidateActionForScoring(action);
    delete resolved.outcomeStatus;
    delete resolved.outcomeReasonCode;
    delete resolved.outcomeUnresolvedInputs;
    delete resolved.outcomeEvidence;
    resolved.riderOutcomes = { spellbreakerCut: {
      bonusApplied: policy.bonusApplied, evidence: policy.evidence
    } };
    resolved.hypothesisOutcome = {
      schema: LIVE_ACTION_RIDER_HYPOTHESIS_SCHEMA,
      outcomeKey: 'spellbreakerCut',
      optionId: policy.optionId,
      evidenceClass: 'simulator_assumption'
    };
    liveProviderWeakSetAdd(trustedHypothesisOutcomeCandidates, resolved);
    liveEmptyArrayWrite(output, index, resolved);
  }
  return { actions: output, uncoveredSpellbreakerCandidateCount };
}

function candidateContractIdentity(action) {
  record(action, 'candidate action');
  // Decision keys, callback echoes and source receipts are invocation-bound
  // evidence, not execution semantics. Exclude them before cloning so the
  // presentation-only current-viewer descriptor (and its page-owned nested
  // accessors) cannot execute during candidate contract identity construction.
  const actionDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(action);
  const actionKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(actionDescriptors);
  const identityInput = {};
  for (let index = 0; index < actionKeys.length; index += 1) {
    const key = actionKeys[index];
    if (liveProviderWeakSetHas(trustedHypothesisOutcomeCandidates, action)
        && (key === 'riderOutcomes' || key === 'hypothesisOutcome')) continue;
    if (key === 'actionId' || key === 'legalityEvidence'
        || key === 'tokenTransitionEvidence' || key === 'currentViewerSkillDescriptor'
        || key === 'providerCallbackBinding' || key === 'decisionBinding'
        || key === 'outcomeStatus' || key === 'outcomeReasonCode'
        || key === 'outcomeUnresolvedInputs' || key === 'outcomeEvidence'
        || key === 'hypothesisCandidateEvidence') continue;
    const descriptor = actionDescriptors[key];
    if (!descriptor || descriptor.enumerable !== true
        || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])) continue;
    let value = descriptor.value;
    if (key === 'skill' && value && typeof value === 'object' && !LIVE_EMPTY_ARRAY_IS_ARRAY(value)) {
      const skillDescriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
      const skillKeys = LIVE_EMPTY_REFLECT_OWN_KEYS(skillDescriptors);
      const skillIdentity = {};
      for (let skillIndex = 0; skillIndex < skillKeys.length; skillIndex += 1) {
        const skillKey = skillKeys[skillIndex];
        if (skillKey === 'costEvidence') continue;
        const skillDescriptor = skillDescriptors[skillKey];
        if (!skillDescriptor || skillDescriptor.enumerable !== true
            || !LIVE_EMPTY_REFLECT_APPLY(
              LIVE_EMPTY_HAS_OWN_PROPERTY, skillDescriptor, ['value'])) continue;
        LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(skillIdentity, skillKey, {
          value: skillDescriptor.value,
          enumerable: true,
          configurable: true,
          writable: true
        });
      }
      value = skillIdentity;
    }
    LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(identityInput, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  const material = clone(identityInput);
  return stableJson(material);
}

function candidateExecutionIdentity(action) {
  record(action, 'candidate action');
  const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
  if (typeof skillName !== 'string' || !liveProviderStringTrim(skillName)) {
    throw new TypeError('candidate action must have a stable skill name');
  }
  const targetIds = LIVE_EMPTY_ARRAY_IS_ARRAY(action.targetIds)
    ? liveProviderArrayMap(action.targetIds, value => LIVE_EMPTY_STRING(value)) : [];
  // Match the maintained transport action fingerprint exactly. Per-world
  // descriptor/callback evidence and derived mechanic transitions are not
  // request identity; they are retained in candidateContractIdentity().
  return liveEmptyJsonStringify([
    LIVE_EMPTY_STRING(action.actorId ?? ''),
    skillName,
    action.targetId == null ? null : LIVE_EMPTY_STRING(action.targetId),
    targetIds,
    action.mode ?? null,
    action.variant ?? null
  ]);
}

function unresolvedOutcome(action) {
  if (action?.outcomeStatus == null) return null;
  if (action.outcomeStatus !== 'unresolved') {
    throw new TypeError('legal action has an unsupported outcome status');
  }
  const inputs = action.outcomeUnresolvedInputs;
  if (typeof action.outcomeReasonCode !== 'string' || !liveProviderStringTrim(action.outcomeReasonCode)
      || !LIVE_EMPTY_ARRAY_IS_ARRAY(inputs) || inputs.length === 0) {
    throw new TypeError('legal action has malformed unresolved-outcome metadata');
  }
  const uniqueInputs = new LIVE_PROVIDER_SET();
  let uniqueInputCount = 0;
  for (let index = 0; index < inputs.length; index += 1) {
    const value = inputs[index];
    if (typeof value !== 'string' || !liveProviderStringTrim(value)
        || liveProviderSetHas(uniqueInputs, value)) {
      throw new TypeError('legal action has malformed unresolved-outcome metadata');
    }
    liveProviderSetAdd(uniqueInputs, value);
    uniqueInputCount += 1;
  }
  if (uniqueInputCount !== inputs.length) {
    throw new TypeError('legal action has malformed unresolved-outcome metadata');
  }
  return {
    reasonCode: action.outcomeReasonCode,
    unresolvedInputs: liveProviderArraySlice(inputs, 0)
  };
}


const CURRENT_VIEWER_DESCRIPTOR_BINDING_SCHEMA = 'veyra.current_viewer_skill_descriptor_binding.r420.v1';
const CURRENT_VIEWER_DESCRIPTOR_METADATA_SCHEMA = 'veyra.current_viewer_skill_descriptor_metadata.r422.v2';
const CURRENT_VIEWER_DESCRIPTOR_READINESS_SOURCE_STATES = liveProviderSetFromArray([
  'absent', 'inherited', 'multiple_aliases', 'null', 'undefined', 'empty_string',
  'whitespace_string', 'non_enumerable', 'boolean_true', 'boolean_false', 'number_zero',
  'number_positive', 'number_negative', 'number_nonfinite', 'numeric_string_zero',
  'numeric_string_positive', 'numeric_string_negative', 'non_numeric_string',
  'object', 'function', 'symbol', 'malformed_type'
]);
const CURRENT_VIEWER_DESCRIPTOR_SOURCE = 'same-response pvp_battle_state.php me.skills; viewer-private current actor only';

function currentViewerDescriptorFieldObservation(metadataDescriptors, sourceFieldSet,
  readinessSourceStateDescriptors, normalizedField, aliases, valueKind) {
  const observedSourceState = currentViewerDescriptorOwnDataValue(
    readinessSourceStateDescriptors, normalizedField
  );
  const sourceState = liveProviderSetHas(
    CURRENT_VIEWER_DESCRIPTOR_READINESS_SOURCE_STATES, observedSourceState
  ) ? observedSourceState : 'not_reported';
  const observation = (status, value = null) => ({ status, value, sourceState });
  let aliasCount = 0;
  for (let index = 0; index < aliases.length; index += 1) {
    if (LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, sourceFieldSet, [aliases[index]])) {
      aliasCount += 1;
    }
  }
  if (sourceState === 'multiple_aliases' || aliasCount > 1) {
    return observation('multiple_aliases');
  }
  if (aliasCount === 0) {
    return observation(sourceState === 'inherited' ? 'inherited'
      : sourceState === 'absent' ? 'absent' : 'invalid_source_state');
  }
  if (sourceState === 'absent' || sourceState === 'inherited' || sourceState === 'not_reported') {
    return observation('invalid_source_state');
  }

  // The descriptor is read from the detached own-descriptor table. Accessor
  // backed, inherited and non-enumerable normalized values are never invoked.
  const descriptor = metadataDescriptors && metadataDescriptors[normalizedField];
  if (!descriptor) return observation('present_without_value');
  if (!LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])
      || descriptor.enumerable !== true) {
    return observation('invalid_value');
  }
  const value = descriptor.value;
  if (value === null || value === undefined) return observation('present_without_value');
  if (valueKind === 'boolean') {
    return typeof value === 'boolean'
      ? observation('observed', value)
      : observation('invalid_value');
  }
  return LIVE_PROVIDER_NUMBER_IS_FINITE(value) && typeof value === 'number' && value >= 0 && value <= 100000
    ? observation('observed', value)
    : observation('invalid_value');
}

function currentViewerDescriptorSourceFieldSet(value) {
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(value)) return null;
  try {
    const prototype = LIVE_EMPTY_GET_PROTOTYPE_OF(value);
    const descriptors = LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
    const keys = LIVE_EMPTY_REFLECT_OWN_KEYS(descriptors);
    const lengthDescriptor = descriptors.length;
    if (prototype !== LIVE_EMPTY_ARRAY_PROTOTYPE
        || !lengthDescriptor
        || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
        || !LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
        || lengthDescriptor.value < 0 || lengthDescriptor.value > 256
        || keys.length !== lengthDescriptor.value + 1) return null;

    const sourceFields = LIVE_PROVIDER_OBJECT_CREATE(null);
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      const descriptor = descriptors[LIVE_EMPTY_STRING(index)];
      if (!descriptor
          || !LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])
          || descriptor.enumerable !== true
          || typeof descriptor.value !== 'string') return null;
      if (!LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, sourceFields, [descriptor.value])) {
        LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(sourceFields, descriptor.value, {
          value: true, enumerable: true, writable: false, configurable: false
        });
      }
    }
    return sourceFields;
  } catch (_reflectionError) {
    return null;
  }
}

function currentViewerDescriptorOwnDataRecord(value) {
  if (!value || typeof value !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(value)) return null;
  try {
    return LIVE_PROVIDER_GET_OWN_PROPERTY_DESCRIPTORS(value);
  } catch (_reflectionError) {
    return null;
  }
}

function currentViewerDescriptorOwnDataValue(descriptors, key) {
  const descriptor = descriptors && descriptors[key];
  return descriptor
      && descriptor.enumerable === true
      && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, descriptor, ['value'])
    ? descriptor.value : undefined;
}

function currentViewerDescriptorObservationForAction(action, hypothesisSet, actorSide) {
  const actionDescriptors = currentViewerDescriptorOwnDataRecord(action);
  const binding = currentViewerDescriptorOwnDataValue(actionDescriptors, 'currentViewerSkillDescriptor');
  const bindingDescriptors = currentViewerDescriptorOwnDataRecord(binding);
  if (currentViewerDescriptorOwnDataValue(bindingDescriptors, 'schema')
        !== CURRENT_VIEWER_DESCRIPTOR_BINDING_SCHEMA
      || currentViewerDescriptorOwnDataValue(bindingDescriptors, 'source')
        !== CURRENT_VIEWER_DESCRIPTOR_SOURCE) return null;

  const identity = currentViewerDescriptorOwnDataValue(bindingDescriptors, 'identity');
  const identityDescriptors = currentViewerDescriptorOwnDataRecord(identity);
  const descriptor = currentViewerDescriptorOwnDataValue(bindingDescriptors, 'descriptor');
  const descriptorDescriptors = currentViewerDescriptorOwnDataRecord(descriptor);
  const metadata = currentViewerDescriptorOwnDataValue(descriptorDescriptors, 'descriptorMetadata');
  const metadataDescriptors = currentViewerDescriptorOwnDataRecord(metadata);
  if (currentViewerDescriptorOwnDataValue(metadataDescriptors, 'schema')
      !== CURRENT_VIEWER_DESCRIPTOR_METADATA_SCHEMA) return null;
  const readinessSourceStateDescriptors = currentViewerDescriptorOwnDataRecord(
    currentViewerDescriptorOwnDataValue(metadataDescriptors, 'readinessSourceStates')
  );
  if (!readinessSourceStateDescriptors) return null;
  for (const field of ['cooldownRemaining', 'chargesRemaining', 'available']) {
    const sourceState = currentViewerDescriptorOwnDataValue(readinessSourceStateDescriptors, field);
    if (!liveProviderSetHas(CURRENT_VIEWER_DESCRIPTOR_READINESS_SOURCE_STATES, sourceState)) return null;
  }

  // The Native catalog preserves a reduced copy of the R420 identity in
  // candidate legality evidence. Reconcile both copies and the exact response
  // cursor before presenting any private current-viewer descriptor values.
  const legalityEvidence = currentViewerDescriptorOwnDataValue(actionDescriptors, 'legalityEvidence');
  const legalityDescriptors = currentViewerDescriptorOwnDataRecord(legalityEvidence);
  const evidenceBinding = currentViewerDescriptorOwnDataValue(
    legalityDescriptors, 'currentViewerSkillDescriptor'
  );
  const evidenceBindingDescriptors = currentViewerDescriptorOwnDataRecord(evidenceBinding);
  const evidenceIdentity = currentViewerDescriptorOwnDataValue(
    evidenceBindingDescriptors, 'identity'
  );
  const evidenceIdentityDescriptors = currentViewerDescriptorOwnDataRecord(evidenceIdentity);
  if (!identityDescriptors || !evidenceIdentityDescriptors
      || currentViewerDescriptorOwnDataValue(evidenceBindingDescriptors, 'source')
        !== CURRENT_VIEWER_DESCRIPTOR_SOURCE) return null;

  const requiredIdentityFields = [
    'matchId', 'lastLogId', 'turnNo', 'actorBattleKey',
    'viewerUserId', 'viewerSide', 'pageUserId', 'pageUserIdType'
  ];
  for (let index = 0; index < requiredIdentityFields.length; index += 1) {
    const field = requiredIdentityFields[index];
    const value = currentViewerDescriptorOwnDataValue(identityDescriptors, field);
    const evidenceValue = currentViewerDescriptorOwnDataValue(evidenceIdentityDescriptors, field);
    if (value === undefined || value !== evidenceValue) return null;
  }

  if (currentViewerDescriptorOwnDataValue(identityDescriptors, 'matchId') !== hypothesisSet?.matchId
      || currentViewerDescriptorOwnDataValue(identityDescriptors, 'turnNo') !== hypothesisSet?.turnNo
      || currentViewerDescriptorOwnDataValue(identityDescriptors, 'lastLogId')
        !== hypothesisSet?.sourceCursor?.lastLogId
      || currentViewerDescriptorOwnDataValue(identityDescriptors, 'viewerSide') !== actorSide
      || actorSide !== hypothesisSet?.actorSide) return null;

  const skill = currentViewerDescriptorOwnDataValue(actionDescriptors, 'skill');
  const skillDescriptors = typeof skill === 'string' ? null : currentViewerDescriptorOwnDataRecord(skill);
  const skillName = typeof skill === 'string' ? skill
    : currentViewerDescriptorOwnDataValue(skillDescriptors, 'name');
  const descriptorName = currentViewerDescriptorOwnDataValue(descriptorDescriptors, 'name');
  const descriptorId = currentViewerDescriptorOwnDataValue(descriptorDescriptors, 'id');
  if (typeof skillName !== 'string' || !liveProviderStringTrim(skillName)
      || descriptorName !== skillName
      || !((typeof descriptorId === 'string' && liveProviderStringTrim(descriptorId))
        || (typeof descriptorId === 'number' && LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(descriptorId) && descriptorId > 0))) {
    return null;
  }

  const sourceFieldsPresent = currentViewerDescriptorSourceFieldSet(
    currentViewerDescriptorOwnDataValue(metadataDescriptors, 'sourceFieldsPresent')
  );
  if (!sourceFieldsPresent) return null;
  return {
    source: 'same_response_current_viewer_me_skills',
    authority: 'observational_only_not_legality',
    // Internal-only actor key; candidate presentation strips it before export.
    actorBattleKey: currentViewerDescriptorOwnDataValue(identityDescriptors, 'actorBattleKey'),
    cooldownRemaining: currentViewerDescriptorFieldObservation(
      metadataDescriptors, sourceFieldsPresent, readinessSourceStateDescriptors,
      'cooldownRemaining', ['cooldown_remaining', 'cooldownRemaining'], 'number'
    ),
    chargesRemaining: currentViewerDescriptorFieldObservation(
      metadataDescriptors, sourceFieldsPresent, readinessSourceStateDescriptors,
      'chargesRemaining', ['charges_remaining', 'chargesRemaining'], 'number'
    ),
    available: currentViewerDescriptorFieldObservation(
      metadataDescriptors, sourceFieldsPresent, readinessSourceStateDescriptors,
      'available', ['available'], 'boolean'
    )
  };
}
function candidatePresentationForAction(action, hypothesisSet, actorSide) {
  const skill = action && action.skill && typeof action.skill === 'object'
    ? action.skill : null;
  const skillKindValue = action?.kind ?? skill?.kind;
  const skillKind = skillKindValue === 'atk' || skillKindValue === 'heal'
      || skillKindValue === 'revive' || skillKindValue === 'support'
    ? skillKindValue : 'unknown';
  const targetIds = LIVE_EMPTY_ARRAY_IS_ARRAY(action?.targetIds) ? action.targetIds : null;
  const explicitTargetCount = LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(action?.targetCount)
      && action.targetCount >= 0 && action.targetCount <= 512
    ? action.targetCount : null;
  const targetCount = explicitTargetCount !== null ? explicitTargetCount
    : targetIds !== null ? targetIds.length
      : action?.targetId != null ? 1 : null;
  const targetBinding = action?.targetId != null ? 'single_target'
    : targetIds !== null ? targetIds.length > 1 ? 'multiple_targets'
      : targetIds.length === 1 ? 'single_target'
        : targetCount > 0 ? 'count_only' : 'none'
      : targetCount > 0 ? 'count_only'
        : targetCount === 0 ? 'none' : 'not_observed';
  const tokenCostValue = action?.tokenTransition?.cost;
  const tokenCost = LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(tokenCostValue) && tokenCostValue >= 0
      && tokenCostValue <= 100000
    ? tokenCostValue : null;
  const tokenCostEvidence = action?.legalityEvidence?.tokenCost?.authority
      === 'canonical_fixed_game_rule'
    ? 'canonical_fixed_game_rule' : 'not_observed';
  const gateNames = [
    'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
    'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
  ];
  const rawGates = action?.legalityEvidence?.availabilityGates;
  const readinessGates = {};
  let observedGateCount = 0;
  let hasBlockedGate = false;
  let hasUnknownGate = false;
  for (let index = 0; index < gateNames.length; index += 1) {
    const name = gateNames[index];
    const status = rawGates?.[name]?.status;
    if (status !== 'satisfied' && status !== 'blocked'
        && status !== 'not_applicable' && status !== 'unknown') continue;
    readinessGates[name] = status;
    observedGateCount += 1;
    if (status === 'blocked') hasBlockedGate = true;
    if (status === 'unknown') hasUnknownGate = true;
  }
  const readinessStatus = hasBlockedGate ? 'blocked'
    : hasUnknownGate ? 'unknown'
      : observedGateCount === gateNames.length ? 'ready'
        : observedGateCount > 0 ? 'incomplete' : 'not_observed';
  const currentViewerDescriptorObservation = currentViewerDescriptorObservationForAction(
    action, hypothesisSet, actorSide
  );
  const actorCombatProfile = hypothesisSet?.actorCombatProfileObservation;
  const actorCombatProfileIsBound = actorCombatProfile
    && typeof actorCombatProfile.actorUnitKey === 'string'
    && typeof currentViewerDescriptorObservation?.actorBattleKey === 'string'
    && currentViewerDescriptorObservation.actorBattleKey === actorCombatProfile.actorUnitKey;
  const actorCombatProfileObservation = actorCombatProfile ? {
    schema: 'veyra.current_viewer_combat_profile_preview.r244.v1',
    source: 'pvp_battle_state.php',
    authority: 'observational_only_not_legality',
    status: actorCombatProfile.actorUnitKey && !actorCombatProfileIsBound
      ? 'actor_binding_mismatch' : actorCombatProfile.status,
    knownFieldCount: actorCombatProfileIsBound ? actorCombatProfile.knownFieldCount : 0,
    fieldCount: CURRENT_VIEWER_COMBAT_PROFILE_FIELDS.length,
    fields: actorCombatProfileIsBound ? actorCombatProfile.fields : []
  } : null;
  const safeCurrentViewerDescriptorObservation = currentViewerDescriptorObservation ? {
    source: currentViewerDescriptorObservation.source,
    authority: currentViewerDescriptorObservation.authority,
    cooldownRemaining: currentViewerDescriptorObservation.cooldownRemaining,
    chargesRemaining: currentViewerDescriptorObservation.chargesRemaining,
    available: currentViewerDescriptorObservation.available
  } : null;
  return {
    actionType: skill ? 'skill' : 'other',
    skillKind,
    targetCount,
    targetBinding,
    tokenCost,
    tokenCostEvidence,
    readinessStatus,
    readinessGates,
    ...(safeCurrentViewerDescriptorObservation
      ? { currentViewerDescriptorObservation: safeCurrentViewerDescriptorObservation } : {}),
    ...(actorCombatProfileObservation ? { actorCombatProfileObservation } : {})
  };
}


function copyHypothesisRateEvidence(value) {
  if (!value || typeof value !== 'object' || LIVE_EMPTY_ARRAY_IS_ARRAY(value)) return null;
  const disposition = value.disposition;
  if (disposition !== 'borrowed_unmatched_sensitivity'
      && disposition !== 'matched_historical_sensitivity'
      && disposition !== 'not_applicable_expired_baseline'
      && disposition !== 'unweighted_historical_per_unit_sensitivity') return null;
  const matchedApplicationCount = value.matchedApplicationCount;
  if (matchedApplicationCount !== null
      && (!LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(matchedApplicationCount)
        || matchedApplicationCount < 0)) return null;
  return {
    disposition: value.disposition,
    profileMatchBasis: typeof value.profileMatchBasis === 'string'
      ? value.profileMatchBasis : null,
    matchedApplicationCount
  };
}

function candidateDispositionForWorld(action, metadata, available, unresolved = null, {
  baselineAction = null,
  hypothesisTrace = []
} = {}) {
  const trace = LIVE_EMPTY_ARRAY_IS_ARRAY(hypothesisTrace) ? hypothesisTrace : [];
  const baselineContractMatches = Boolean(baselineAction
    && candidateExecutionIdentity(action) === candidateExecutionIdentity(baselineAction)
    && candidateContractIdentity(action) === candidateContractIdentity(baselineAction));
  const candidateDerivedFromHypothesis = trace.length > 0 && !baselineContractMatches;
  const candidateOrigin = baselineContractMatches
    ? 'baseline_current_viewer_candidate'
    : candidateDerivedFromHypothesis
      ? (baselineAction ? 'hypothesis_modified_candidate' : 'hypothesis_generated_candidate')
      : 'unattributed_per_world_provider_candidate';
  const hypothesisEvidenceClassSet = new LIVE_PROVIDER_SET();
  const hypothesisEvidenceClasses = [];
  for (let index = 0; index < trace.length; index += 1) {
    const value = trace[index]?.evidenceClass;
    if (liveProviderSetHas(EVIDENCE_CLASSES, value) && !liveProviderSetHas(hypothesisEvidenceClassSet, value)) {
      liveProviderSetAdd(hypothesisEvidenceClassSet, value);
      liveProviderArrayPush(hypothesisEvidenceClasses, value);
    }
  }
  liveProviderArraySort(hypothesisEvidenceClasses, (left, right) => left.localeCompare(right));
  const hypothesisAssumptions = liveProviderArrayMap(trace, row => {
    const rateEvidence = copyHypothesisRateEvidence(row?.rateEvidence);
    return {
      groupId: typeof row?.groupId === 'string' ? row.groupId : null,
      optionId: typeof row?.optionId === 'string' ? row.optionId : null,
      assumption: typeof row?.assumption === 'string' ? row.assumption : null,
      evidenceClass: liveProviderSetHas(EVIDENCE_CLASSES, row?.evidenceClass) ? row.evidenceClass : null,
      ...(rateEvidence ? { rateEvidence } : {}),
      evidenceRefs: LIVE_EMPTY_ARRAY_IS_ARRAY(row?.evidenceRefs)
        ? (() => {
          const refs = [];
          const seen = new LIVE_PROVIDER_SET();
          for (let index = 0; index < row.evidenceRefs.length; index += 1) {
            const value = row.evidenceRefs[index];
            if (typeof value === 'string' && liveProviderStringTrim(value)
                && !liveProviderSetHas(seen, value)) {
              liveProviderSetAdd(seen, value);
              liveProviderArrayPush(refs, value);
            }
          }
          return refs;
        })()
        : []
    };
  });
  const provenance = {
    candidateOrigin,
    candidateDerivedFromHypothesis,
    mechanicsWorldBasis: trace.length > 0 ? 'hypothesis_world' : 'baseline_current_response',
    hypothesisEvidenceClasses,
    ...(trace.length > 0 ? { hypothesisAssumptions } : {})
  };
  // NativeActionCatalog's issuer report is proof-bearing. R824's
  // candidateDispositionReport is only the per-world display projection;
  // never substitute it when validating explicit-empty source proof.
  const dispositionReportSource = LIVE_EMPTY_ARRAY_IS_ARRAY(metadata?.candidateDispositionReport)
    ? 'candidate_disposition_report' : 'issuer_skill_disposition_report';
  const dispositionReport = dispositionReportSource === 'candidate_disposition_report'
    ? metadata.candidateDispositionReport : metadata?.skillDispositionReport;
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(dispositionReport)) {
    return {
      status: 'unresolved_provider_disposition',
      dispositionReportSource,
      ...provenance
    };
  }
  const skillName = typeof action?.skill === 'string'
    ? action.skill : action?.skill?.name;
  const rows = liveProviderArrayFilter(dispositionReport,
    row => LIVE_EMPTY_STRING(row?.skillName ?? '') === LIVE_EMPTY_STRING(skillName ?? ''));
  if (rows.length !== 1) {
    return { status: 'unresolved_provider_disposition', dispositionReportSource, ...provenance };
  }
  const row = rows[0];
  const targetId = action?.targetId == null ? null : LIVE_EMPTY_STRING(action.targetId);
  const coverage = row.targetCoverage;
  const eligibleTargets = LIVE_EMPTY_ARRAY_IS_ARRAY(coverage?.eligibleUnitIds)
    ? liveProviderArrayMap(coverage.eligibleUnitIds, value => LIVE_EMPTY_STRING(value)) : [];
  const excludedTargets = LIVE_EMPTY_ARRAY_IS_ARRAY(coverage?.excludedUnits)
    ? coverage.excludedUnits : [];
  const excludedTarget = targetId == null ? null : liveProviderArrayFind(excludedTargets,
    item => LIVE_EMPTY_STRING(item?.unitId ?? '') === targetId);
  const targetDisposition = targetId == null ? null
    : liveProviderArrayIncludes(eligibleTargets, targetId) ? { status: 'eligible' }
      : excludedTarget ? {
        status: 'excluded',
        reasonCode: excludedTarget.reasonCode ?? null,
        reason: excludedTarget.reason ?? null
      } : { status: 'not_materialized' };
  if (!available) {
    return {
      status: 'not_available',
      legalityStatus: 'not_available_in_world',
      providerDispositionStatus: 'current_viewer_provider_excluded_or_unavailable',
      dispositionReportSource,
      ...provenance,
      skillStatus: row.status ?? null,
      reasonCode: row.reasonCode ?? null,
      reason: row.reason ?? null,
      unresolvedGates: LIVE_EMPTY_ARRAY_IS_ARRAY(row.unresolvedGates)
        ? liveProviderArraySlice(row.unresolvedGates, 0) : [],
      targetDisposition
    };
  }
  const gates = action?.legalityEvidence?.availabilityGates;
  const gateStatus = gates && typeof gates === 'object' && !LIVE_EMPTY_ARRAY_IS_ARRAY(gates)
    ? (() => {
      const gateNames = Object.keys(gates);
      const projectedGates = {};
      for (let index = 0; index < gateNames.length; index += 1) {
        const name = gateNames[index];
        const gate = gates[name];
        LIVE_EMPTY_OBJECT_DEFINE_PROPERTY(projectedGates, name, {
          value: {
            status: gate?.status ?? null,
            reasonCode: gate?.reasonCode ?? null,
            reason: gate?.reason ?? null
          },
          enumerable: true,
          configurable: true,
          writable: true
        });
      }
      return projectedGates;
    })()
    : null;
  return {
    status: unresolved || action?.outcomeStatus === 'unresolved' ? 'outcome_unresolved' : 'available',
    legalityStatus: candidateDerivedFromHypothesis
      ? 'conditional_inferred_hypothesis_candidate'
      : baselineContractMatches
        ? 'verified_current_viewer_provider'
        : 'unattributed_per_world_provider_candidate',
    providerDispositionStatus: 'current_viewer_provider_returned_candidate',
    dispositionReportSource,
    ...provenance,
    skillStatus: row.status ?? null,
    targetDisposition,
    availabilityGates: gateStatus,
    ...(unresolved ? {
      outcomeReasonCode: unresolved.reasonCode,
      outcomeUnresolvedInputs: liveProviderArraySlice(unresolved.unresolvedInputs, 0)
    } : {})
  };
}
function summarizeExplicitNativeEmptyCandidateSet(metadata, actorId) {
  const incomplete = reasonCode => ({ status: 'incomplete_native_empty_set', reasonCode });
  const isNonEmptyString = value => typeof value === 'string' && value.length > 0;
  const isSha256Hex = value => {
    if (typeof value !== 'string' || value.length !== 64) return false;
    for (let index = 0; index < 64; index += 1) {
      const code = LIVE_EMPTY_SET_REFLECT_APPLY(
        LIVE_EMPTY_SET_STRING_CHAR_CODE_AT, value, [index]
      );
      if (!((code >= 48 && code <= 57) || (code >= 65 && code <= 70)
          || (code >= 97 && code <= 102))) return false;
    }
    return true;
  };
  const ownArrayLength = value => {
    if (!LIVE_EMPTY_SET_ARRAY_IS_ARRAY(value)) return null;
    const descriptor = LIVE_EMPTY_SET_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
    if (!descriptor
        || !LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_EMPTY_SET_HAS_OWN_PROPERTY, descriptor, ['value'])
        || !LIVE_EMPTY_SET_NUMBER_IS_SAFE_INTEGER(descriptor.value)
        || descriptor.value < 0 || descriptor.value > 512) return null;
    return descriptor.value;
  };
  const ownArrayValue = (value, index) => {
    const descriptor = LIVE_EMPTY_SET_GET_OWN_PROPERTY_DESCRIPTOR(value, `${index}`);
    if (!descriptor || descriptor.enumerable !== true
        || !LIVE_EMPTY_SET_REFLECT_APPLY(LIVE_EMPTY_SET_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      return { valid: false, value: undefined };
    }
    return { valid: true, value: descriptor.value };
  };
  const isEmptyArray = value => ownArrayLength(value) === 0;

  if (!metadata || typeof metadata !== 'object' || LIVE_EMPTY_SET_ARRAY_IS_ARRAY(metadata)
      || typeof actorId !== 'string' || !actorId
      || metadata.actorId !== actorId
      || metadata.providerCallbackBindingEchoRequired !== true) {
    return incomplete('native_decision_metadata_missing');
  }
  const inventory = metadata.runtimeInventory;
  const decisionBinding = metadata.decisionBinding;
  const skillNames = inventory?.skillNames;
  const decisionKey = decisionBinding?.decisionKey;
  const decisionStateSha256 = decisionBinding?.decisionStateSha256;
  const providerId = decisionBinding?.providerId;
  const providerConfigSha256 = decisionBinding?.providerConfigSha256;
  const runtimeSkillCount = ownArrayLength(skillNames);
  if (!inventory || inventory.mode !== 'decision_bound_runtime_inventory'
      || inventory.evidence?.complete !== true
      || inventory.evidence.actorId !== actorId
      || runtimeSkillCount === null || runtimeSkillCount === 0
      || !isEmptyArray(inventory.unrecognizedSkillNames)
      || !isEmptyArray(inventory.unrecognizedSkillDispositions)
      || !isNonEmptyString(decisionKey)
      || metadata.decisionKey !== decisionKey
      || inventory.evidence.decisionKey !== decisionKey
      || !isSha256Hex(decisionStateSha256)
      || !LIVE_EMPTY_SET_NUMBER_IS_SAFE_INTEGER(decisionBinding.invocation)
      || decisionBinding.invocation < 1
      || !isNonEmptyString(providerId)
      || !isSha256Hex(providerConfigSha256)) {
    return incomplete('native_inventory_or_decision_binding_invalid');
  }

  const runtimeSkillNames = new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(runtimeSkillCount);
  for (let index = 0; index < runtimeSkillCount; index += 1) {
    const entry = ownArrayValue(skillNames, index);
    if (!entry.valid || !isNonEmptyString(entry.value)) {
      return incomplete('native_inventory_or_decision_binding_invalid');
    }
    for (let prior = 0; prior < index; prior += 1) {
      if (runtimeSkillNames[prior] === entry.value) {
        return incomplete('native_inventory_or_decision_binding_invalid');
      }
    }
    LIVE_EMPTY_SET_DEFINE_PROPERTY(runtimeSkillNames, `${index}`, {
      value: entry.value, enumerable: true, configurable: true, writable: true
    });
  }

  const callbackBindingIsCurrent = (binding, kind) => Boolean(binding
    && typeof binding === 'object' && !LIVE_EMPTY_SET_ARRAY_IS_ARRAY(binding)
    && binding.callbackKind === kind
    && binding.decisionKey === decisionKey
    && binding.decisionStateSha256 === decisionStateSha256
    && binding.invocation === decisionBinding.invocation
    && binding.providerId === providerId
    && binding.providerConfigSha256 === providerConfigSha256
    && LIVE_EMPTY_SET_NUMBER_IS_SAFE_INTEGER(binding.callbackInvocation)
    && binding.callbackInvocation > 0
    && isSha256Hex(binding.requestSha256));

  const report = metadata.skillDispositionReport;
  const dispositionCount = ownArrayLength(report);
  if (dispositionCount === null || dispositionCount === 0
      || dispositionCount < runtimeSkillCount) {
    return incomplete('native_skill_disposition_report_missing');
  }
  const excludedSkillDispositions = new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(dispositionCount);
  const excludedSkillNames = new LIVE_EMPTY_SET_ARRAY_CONSTRUCTOR(dispositionCount);
  let hypothesisOnlyTokenCandidateCount = 0;
  for (let index = 0; index < dispositionCount; index += 1) {
    const reportEntry = ownArrayValue(report, index);
    if (!reportEntry.valid || !reportEntry.value || typeof reportEntry.value !== 'object'
        || LIVE_EMPTY_SET_ARRAY_IS_ARRAY(reportEntry.value)) {
      return incomplete('native_skill_disposition_inventory_mismatch');
    }
    const row = reportEntry.value;
    const skillName = row.skillName;
    if (!isNonEmptyString(skillName)) {
      return incomplete('native_skill_disposition_inventory_mismatch');
    }
    for (let prior = 0; prior < index; prior += 1) {
      if (excludedSkillNames[prior] === skillName) {
        return incomplete('native_skill_disposition_inventory_mismatch');
      }
    }

    const callbacks = row.providerCallbackBindings;
    const unresolvedGatesLength = row.unresolvedGates == null
      ? 0 : ownArrayLength(row.unresolvedGates);
    const unresolvedInputsLength = row.unresolvedInputs == null
      ? 0 : ownArrayLength(row.unresolvedInputs);
    const callbackFreeInventoryExclusion = row.reasonCode === 'not_in_runtime_skill_inventory'
      && row.evidence?.source === 'runtime_skill_inventory'
      && row.evidence.inventoryMode === 'decision_bound_runtime_inventory'
      && row.evidence.inventoryEvidence?.complete === true
      && row.evidence.inventoryEvidence.actorId === actorId
      && row.evidence.inventoryEvidence.decisionKey === decisionKey;
    const actionEnvelopeBindingCount = callbacks && typeof callbacks === 'object'
      && !LIVE_EMPTY_SET_ARRAY_IS_ARRAY(callbacks)
      ? ownArrayLength(callbacks.actionEnvelopes) : null;
    let actionEnvelopeBindingsValid = actionEnvelopeBindingCount !== null;
    for (let bindingIndex = 0; bindingIndex < (actionEnvelopeBindingCount || 0); bindingIndex += 1) {
      const bindingEntry = ownArrayValue(callbacks.actionEnvelopes, bindingIndex);
      if (!bindingEntry.valid
          || !callbackBindingIsCurrent(bindingEntry.value, 'actionEnvelopeProvider')) {
        actionEnvelopeBindingsValid = false;
        break;
      }
    }
    const conditionalTokenCandidateDisposition = row.reasonCode === 'token_affordability_blocked'
      && LIVE_EMPTY_SET_NUMBER_IS_SAFE_INTEGER(row.hypothesisOnlyTokenCandidateCount)
      && row.hypothesisOnlyTokenCandidateCount > 0
      && row.hypothesisOnlyTokenCandidateCount === row.targetCandidateCount
      && row.evidence?.candidatePool === 'Native-issued-simulator-only; never part of the ordinary legal-action set'
      && row.evidence?.nonTokenGates === 'availability, exhaustive target coverage and action-envelope validation completed before the candidate was retained'
      && isEmptyArray(row.envelopeRejections)
      && actionEnvelopeBindingCount === row.targetCandidateCount
      && actionEnvelopeBindingsValid;
    const lifecycleTokenCandidateDisposition = row.reasonCode === 'token_lifecycle_unresolved'
      && LIVE_EMPTY_SET_NUMBER_IS_SAFE_INTEGER(row.hypothesisOnlyTokenCandidateCount)
      && row.hypothesisOnlyTokenCandidateCount > 0
      && row.hypothesisOnlyTokenCandidateCount === row.targetCandidateCount
      && row.evidence?.candidatePool === 'Native-issued-simulator-only; never part of the ordinary legal-action set'
      && row.evidence?.nonTokenGates === 'availability, exhaustive target coverage and action-envelope validation completed before the candidate was retained'
      && row.evidence?.lifecycleObservationAuthority
        === 'field_presence_and_type_only_not_settlement_authority'
      && row.evidence?.lifecycleProbabilitiesAssigned === false
      && row.evidence?.lifecycleRawValuesConsumed === false
      && row.evidence?.tokenReadiness?.status === 'satisfied'
      && isEmptyArray(row.envelopeRejections)
      && actionEnvelopeBindingCount === row.targetCandidateCount
      && actionEnvelopeBindingsValid;
    const callbackBindingsComplete = callbacks && typeof callbacks === 'object'
      && !LIVE_EMPTY_SET_ARRAY_IS_ARRAY(callbacks)
      && (callbacks.availability === null
        || callbackBindingIsCurrent(callbacks.availability, 'availabilityProvider'))
      && (callbacks.target === null
        || callbackBindingIsCurrent(callbacks.target, 'targetProvider'))
      && (isEmptyArray(callbacks.actionEnvelopes)
        || conditionalTokenCandidateDisposition || lifecycleTokenCandidateDisposition);
    if (row.status !== 'excluded'
        || !isNonEmptyString(row.reasonCode)
        || !isNonEmptyString(row.reason)
        || (row.evidence == null
          && !isNonEmptyString(row.targetSetEvidence)
          && row.targetCoverage == null)
        || (row.legalActionCount != null && row.legalActionCount !== 0)
        || unresolvedGatesLength !== 0
        || unresolvedInputsLength !== 0
        || row.outcomeStatus === 'unresolved'
        || (!callbackBindingsComplete && !callbackFreeInventoryExclusion)) {
      return incomplete('native_skill_disposition_not_explicitly_excluded');
    }
    if (conditionalTokenCandidateDisposition || lifecycleTokenCandidateDisposition) {
      hypothesisOnlyTokenCandidateCount += row.hypothesisOnlyTokenCandidateCount;
    }
    LIVE_EMPTY_SET_DEFINE_PROPERTY(excludedSkillNames, `${index}`, {
      value: skillName, enumerable: true, configurable: true, writable: true
    });
    LIVE_EMPTY_SET_DEFINE_PROPERTY(excludedSkillDispositions, `${index}`, {
      value: { skillName, reasonCode: row.reasonCode },
      enumerable: true, configurable: true, writable: true
    });
  }
  for (let skillIndex = 0; skillIndex < runtimeSkillCount; skillIndex += 1) {
    let found = false;
    for (let dispositionIndex = 0; dispositionIndex < dispositionCount; dispositionIndex += 1) {
      if (runtimeSkillNames[skillIndex] === excludedSkillNames[dispositionIndex]) {
        found = true;
        break;
      }
    }
    if (!found) return incomplete('native_skill_disposition_inventory_mismatch');
  }
  const declaredHypothesisOnlyTokenCandidates = ownArrayLength(metadata.hypothesisOnlyTokenCandidates);
  if ((declaredHypothesisOnlyTokenCandidates === null
        && hypothesisOnlyTokenCandidateCount !== 0)
      || (declaredHypothesisOnlyTokenCandidates !== null
        && declaredHypothesisOnlyTokenCandidates !== hypothesisOnlyTokenCandidateCount)) {
    return incomplete('native_hypothesis_only_token_candidate_inventory_mismatch');
  }
  return {
    status: 'explicit_complete_native_empty_set',
    actorId,
    decisionKey,
    decisionStateSha256,
    providerId,
    providerConfigSha256,
    invocation: decisionBinding.invocation,
    runtimeSkillCount,
    dispositionCount,
    excludedSkillNames,
    excludedSkillDispositions,
    unresolvedSkillCount: 0,
    hypothesisOnlyTokenCandidateCount
  };
}


function scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet,
  actorId,
  legalActions,
  candidateSetProvider = null,
  scoreScenario,
  stageObserver = null
} = {}) {
  if ((typeof hypothesisSet !== 'object' && typeof hypothesisSet !== 'function')
      || hypothesisSet === null || !liveProviderWeakSetHas(trustedHypothesisSets, hypothesisSet)) {
    const error = new TypeError('hypothesisSet must be the exact immutable result of buildLiveHypothesisSet');
    error.code = 'LIVE_HYPOTHESIS_SET_UNTRUSTED';
    throw error;
  }
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(hypothesisSet.scenarios) || hypothesisSet.scenarios.length < 1) {
    throw new TypeError('hypothesisSet must contain at least one live decision world');
  }
  if (!LIVE_EMPTY_ARRAY_IS_ARRAY(legalActions) || (legalActions.length === 0 && candidateSetProvider == null)) {
    throw new TypeError('legalActions must be the baseline current-viewer candidate array; an empty baseline is allowed only with a per-world provider');
  }
  if (candidateSetProvider != null && typeof candidateSetProvider !== 'function') {
    throw new TypeError('candidateSetProvider must be a synchronous maintained current-viewer provider');
  }
  if (stageObserver != null && typeof stageObserver !== 'function') {
    throw new TypeError('stageObserver must be a synchronous internal diagnostic callback');
  }
  const reportStage = stageObserver == null
    ? () => {}
    : stage => LIVE_EMPTY_SET_REFLECT_APPLY(stageObserver, undefined, [stage]);
  if (typeof scoreScenario !== 'function') throw new TypeError('scoreScenario must be the maintained policy scorer');
  const coverage = hypothesisSet.coverage;
  if (!coverage || coverage.truncated !== false
      || coverage.generatedScenarioCount !== hypothesisSet.scenarios.length
      || coverage.theoreticalScenarioCount !== coverage.generatedScenarioCount) {
    fail('LIVE_HYPOTHESIS_SCENARIO_COVERAGE_INCOMPLETE',
      'live candidate ranking refuses truncated or internally inconsistent scenario coverage');
  }
  const hiddenStateSet = hypothesisSet.hiddenStateSet;
  if (!hiddenStateSet || hiddenStateSet.schema !== 'veyra.research.hidden_state_completion_set.r267.v1'
      || hiddenStateSet.complete !== false || hiddenStateSet.probabilitiesAssigned !== false) {
    throw new TypeError('live hypothesis set must remain explicitly incomplete and probability-free');
  }

  const scenarioCoverageComplete = coverage.truncated === false
    && coverage.optionCoverageComplete !== false;
  const mechanicCoverageComplete = coverage.mechanicCoverageComplete !== false;
  const robustCoverageComplete = scenarioCoverageComplete && mechanicCoverageComplete;
  const worldCount = hypothesisSet.scenarios.length;
  const baselineIdentity = rosterIdentity(hypothesisSet.scenarios[0].initialState);
  let baselineActorPresent = false;
  for (let index = 0; index < baselineIdentity.length; index += 1) {
    if (baselineIdentity[index].id === actorId) baselineActorPresent = true;
  }
  if (!baselineActorPresent) {
    throw new TypeError('current actor is absent from the hypothesis baseline');
  }

  const baselineKeys = new LIVE_PROVIDER_ARRAY(legalActions.length);
  const baselineExecutionKeys = new LIVE_PROVIDER_ARRAY(legalActions.length);
  const baselineKeySet = new LIVE_PROVIDER_SET();
  const baselineExecutionKeySet = new LIVE_PROVIDER_SET();
  const baselineActionByExecution = new LIVE_PROVIDER_MAP();
  for (let index = 0; index < legalActions.length; index += 1) {
    const action = legalActions[index];
    const key = candidateIdentity(action);
    const executionKey = candidateExecutionIdentity(action);
    if (liveProviderSetHas(baselineKeySet, key)) {
      throw new TypeError('live baseline candidate set contains duplicate stable action identities');
    }
    if (liveProviderSetHas(baselineExecutionKeySet, executionKey)) {
      throw new TypeError('live baseline candidate set contains duplicate execution identities');
    }
    liveProviderSetAdd(baselineKeySet, key);
    liveProviderSetAdd(baselineExecutionKeySet, executionKey);
    liveEmptyArrayWrite(baselineKeys, index, key);
    liveEmptyArrayWrite(baselineExecutionKeys, index, executionKey);
    liveProviderMapSet(baselineActionByExecution, executionKey, action);
  }

  // Policy options and any caller-owned descriptor traps are normalized by
  // the public policy consumer before this scorer is entered. Snapshot that
  // realm state now: captured operations can safely handle pre-existing
  // caller mutations, while per-world candidate providers may not mutate it.
  const providerIntegrityBaseline = candidateSetProvider
    ? captureLiveProviderIntegrityBaseline() : null;

  const union = new LIVE_PROVIDER_MAP();
  const unionRows = [];
  const worldBestHandles = [];
  const worldCandidateSets = [];
  const worldCandidateMetadata = [];
  let candidateSetsComplete = true;
  let candidateSetsVary = false;
  let anyUnresolvedOutcome = false;
  let providerOutcomeUncoveredCandidateWorldCount = 0;
  let providerUnexpandedSpellbreakerCandidateCount = 0;
  const providerUnexpandedSpellbreakerExecutionKeys = new LIVE_PROVIDER_SET();
  const providerUnexpandedSpellbreakerWorldIndexes = new LIVE_PROVIDER_SET();

  for (let worldIndex = 0; worldIndex < hypothesisSet.scenarios.length; worldIndex += 1) {
    const scenario = hypothesisSet.scenarios[worldIndex];
    // This capability is a WeakMap (the companion policy lookup is in the
    // same map); use its captured has operation, not the WeakSet intrinsic.
    if (!liveProviderWeakMapHas(trustedBuiltScenarioAegisOverkillPolicy, scenario)
        || !liveProviderWeakMapHas(trustedBuiltScenarioTokenTransitionPolicy, scenario)
        || !liveProviderWeakMapHas(trustedBuiltScenarioActionRiderOutcomes, scenario)) {
      const error = new TypeError('every hypothesis scenario must be the exact immutable object emitted by buildLiveHypothesisSet');
      error.code = 'LIVE_HYPOTHESIS_SCENARIO_UNTRUSTED';
      throw error;
    }
    const identity = rosterIdentity(scenario.initialState);
    const scenarioForConsumer = freezeHypothesisGraph({
      scenarioId: LIVE_EMPTY_STRING(scenario.scenarioId),
      hypothesisTrace: clone(scenario.hypothesisTrace || []),
      hypothesisOnly: true,
      ...(scenario.manaShieldResidualExpiryPolicy !== undefined ? {
        manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy
      } : {})
    });
    liveProviderWeakMapSet(trustedScenarioAegisOverkillPolicy,
      scenarioForConsumer, liveProviderWeakMapGet(trustedBuiltScenarioAegisOverkillPolicy, scenario));
    liveProviderWeakMapSet(trustedScenarioTokenTransitionPolicy,
      scenarioForConsumer, liveProviderWeakMapGet(trustedBuiltScenarioTokenTransitionPolicy, scenario));
    liveProviderWeakMapSet(trustedScenarioActionRiderOutcomes,
      scenarioForConsumer, liveProviderWeakMapGet(trustedBuiltScenarioActionRiderOutcomes, scenario));
    if (stableJson(identity) !== stableJson(baselineIdentity)) {
      fail('LIVE_HYPOTHESIS_ACTOR_IDENTITY_MISMATCH',
        'live hypothesis worlds cannot change actor identity, side or roster position');
    }

    let providerResult = legalActions;
    let worldSetComplete = true;
    if (candidateSetProvider) {
      const suppliedProviderResult = candidateSetProvider({
        initialState: clone(scenario.initialState),
        scenario: scenarioForConsumer,
        worldIndex,
        baselineLegalActions: clone(legalActions)
      });
      // Read only detached own-data results. An ordinary get of legalActions
      // or complete would let a provider Proxy mutate the scorer's intrinsics.
      reportStage('per_world_candidate_provider_result_snapshot');
      try {
        providerResult = snapshotLiveCandidateProviderResult(
          suppliedProviderResult, providerIntegrityBaseline);
      } catch (cause) {
        // A provider that mutates a protected same-realm intrinsic is a
        // security-boundary violation, not an ordinary untrusted snapshot
        // shape error. Preserve the explicit fail-closed code for callers and
        // regression contracts; normalize all other snapshot failures.
        if (liveProviderWeakSetHas(LIVE_PROVIDER_INTERNAL_INTRINSIC_FAILURES, cause)
            && liveProviderOwnErrorCode(cause) === 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED') {
          failLiveProviderIntrinsicMutation('candidate provider result snapshot');
        }
        const error = new LIVE_PROVIDER_TYPE_ERROR(
          'live hypothesis candidate provider result snapshot failed');
        error.code = 'LIVE_HYPOTHESIS_PROVIDER_RESULT_SNAPSHOT_FAILED';
        throw error;
      }
      reportStage('per_world_candidate_provider_result_snapshot_complete');
      worldSetComplete = providerResult.complete;
    }
    let worldActions = candidateSetProvider
      ? providerResult.legalActions : providerResult;
    let worldMetadata = null;
    if (candidateSetProvider) {
      // A per-world provider's metadata is trusted only after its caller has
      // validated and detached the exact Native-issued candidate set. Never
      // fall back to a sidecar copied onto a replacement array: the sidecar
      // alone is not issuer proof.
      worldMetadata = providerResult.metadata;
    } else {
      const metadataDescriptor = LIVE_EMPTY_GET_OWN_PROPERTY_DESCRIPTOR(
        worldActions, '_nativeDecisionMetadata');
      worldMetadata = metadataDescriptor
        && LIVE_EMPTY_REFLECT_APPLY(LIVE_EMPTY_HAS_OWN_PROPERTY, metadataDescriptor, ['value'])
        ? metadataDescriptor.value : null;
    }
    if (!LIVE_EMPTY_ARRAY_IS_ARRAY(worldActions)) {
      throw new TypeError('each mechanics world must provide a current-viewer candidate array');
    }
    const outcomeProjection = applyTrustedScenarioActionRiderOutcomes(
      worldActions, actorId, scenarioForConsumer);
    worldActions = outcomeProjection.actions;
    providerOutcomeUncoveredCandidateWorldCount +=
      outcomeProjection.uncoveredSpellbreakerCandidateCount;
    if (!LIVE_EMPTY_ARRAY_IS_ARRAY(worldActions)) {
      fail('LIVE_HYPOTHESIS_ACTION_OUTCOME_PROJECTION_INVALID',
        'scenario-bound outcome projection must preserve the candidate array');
    }
    if (!worldSetComplete) candidateSetsComplete = false;
    const worldRows = [];
    const executionKeys = new LIVE_PROVIDER_SET();
    const contractKeys = new LIVE_PROVIDER_SET();
    const executionKeyList = [];
    const contractKeyList = [];

    for (let actionIndex = 0; actionIndex < worldActions.length; actionIndex += 1) {
      const action = worldActions[actionIndex];
      if (candidateSetProvider
          && action?.skill?.name === 'Spellbreaker Cut'
          && action.outcomeStatus === 'unresolved'
          && action.outcomeReasonCode === R445_SPELLBREAKER_HYPOTHESIS_REASON) {
        const providerExecutionKey = candidateExecutionIdentity(action);
        let hasScenarioExecutionPolicy = false;
        let hasScenarioOutcomePolicy = false;
        const policies = resolveTrustedScenarioActionRiderOutcomes(scenarioForConsumer);
        for (let policyIndex = 0; policyIndex < policies.length; policyIndex += 1) {
          const policy = policies[policyIndex];
          if (policy.candidateExecutionIdentity !== providerExecutionKey) continue;
          hasScenarioExecutionPolicy = true;
          const projectedContract = projectR445SpellbreakerCandidate(
            action, actionIndex, providerIntegrityBaseline
          );
          const riderContractIdentity = projectedContract
            ? liveEmptyJsonStringify([
              projectedContract.skill.name,
              projectedContract.skill.kind ?? null,
              projectedContract.skill.riders?.bonusWhenBuffRemoved ?? null
            ]) : null;
          if (policy.riderContractIdentity === riderContractIdentity) {
            hasScenarioOutcomePolicy = true;
          }
          break;
        }
        // A matching execution key is insufficient: the mechanics-world
        // provider must also preserve the exact rider contract used when the
        // scenario outcome capability was issued. Contract-mismatched
        // baseline candidates are explicit unsupported outcomes, just like
        // provider-only candidates, and must withhold the recommendation.
        if (!hasScenarioOutcomePolicy
            && (hasScenarioExecutionPolicy
              || !liveProviderSetHas(baselineExecutionKeySet, providerExecutionKey))) {
          if (!liveProviderSetHas(providerUnexpandedSpellbreakerExecutionKeys, providerExecutionKey)) {
            liveProviderSetAdd(providerUnexpandedSpellbreakerExecutionKeys, providerExecutionKey);
            providerUnexpandedSpellbreakerCandidateCount += 1;
          }
          liveProviderSetAdd(providerUnexpandedSpellbreakerWorldIndexes, worldIndex);
        }
      }
      record(action, 'world candidate ' + actionIndex);
      if (LIVE_EMPTY_STRING(action.actorId ?? '') !== LIVE_EMPTY_STRING(actorId)) {
        fail('LIVE_HYPOTHESIS_CANDIDATE_ACTOR_MISMATCH',
          'a mechanics world cannot create a candidate for another actor');
      }
      reportStage('per_world_candidate_contract_identity');
      const contractKey = candidateContractIdentity(action);
      reportStage('per_world_candidate_execution_identity');
      const executionKey = candidateExecutionIdentity(action);
      if (liveProviderSetHas(executionKeys, executionKey)) {
        fail('LIVE_HYPOTHESIS_DUPLICATE_WORLD_CANDIDATE',
          'a mechanics world returned duplicate execution identities');
      }
      liveProviderSetAdd(executionKeys, executionKey);
      liveProviderSetAdd(contractKeys, contractKey);
      liveEmptyArrayAppend(executionKeyList, executionKey);
      liveEmptyArrayAppend(contractKeyList, contractKey);
      let aggregate = liveProviderMapGet(union, executionKey);
      if (!aggregate) {
        aggregate = {
          handle: 'candidate:' + unionRows.length,
          executionKey,
          inputOrder: unionRows.length,
          contractKeys: new LIVE_PROVIDER_SET(),
          contractKeyCount: 0,
          presentWorldIndexes: [],
          scores: [],
          ranks: [],
          unresolvedWorlds: [],
          firstAction: action
        };
        liveProviderMapSet(union, executionKey, aggregate);
        liveEmptyArrayAppend(unionRows, aggregate);
      }
      if (!liveProviderSetHas(aggregate.contractKeys, contractKey)) {
        liveProviderSetAdd(aggregate.contractKeys, contractKey);
        aggregate.contractKeyCount += 1;
      }
      liveProviderArrayPush(aggregate.presentWorldIndexes, worldIndex);
      reportStage('per_world_unresolved_outcome_normalization');
      const unresolved = unresolvedOutcome(action);
      if (unresolved) {
        liveProviderArrayPush(aggregate.unresolvedWorlds, {
          worldIndex,
          disposition: 'action_outcome_unresolved',
          reasonCode: unresolved.reasonCode,
          unresolvedInputs: unresolved.unresolvedInputs
        });
        anyUnresolvedOutcome = true;
      }
      liveProviderArrayPush(worldRows, {
        action,
        executionKey,
        contractKey,
        unresolved
      });
    }

    const worldSetKey = liveProviderArrayJoin(
      liveProviderArraySort(liveProviderArraySlice(executionKeyList, 0),
        (left, right) => left.localeCompare(right)),
      '\n');
    liveProviderArrayPush(worldCandidateMetadata, worldMetadata);
    reportStage('per_world_native_empty_disposition_summary');
    let emptySetSummary = null;
    if (worldActions.length === 0) {
      try {
        emptySetSummary = summarizeExplicitNativeEmptyCandidateSet(worldMetadata, actorId);
      } catch (_) {
        const error = new LIVE_PROVIDER_TYPE_ERROR(
          'live hypothesis Native empty-set disposition summary failed');
        error.code = 'LIVE_HYPOTHESIS_NATIVE_EMPTY_SET_SUMMARY_FAILED';
        throw error;
      }
    }
    reportStage('per_world_native_empty_disposition_summary_complete');
    const nativeEmptySetDisposition = emptySetSummary
      ? {
        ...emptySetSummary,
        worldIndex,
        scenarioId: LIVE_EMPTY_STRING(scenario.scenarioId)
      }
      : null;
    if (worldActions.length === 0
        && nativeEmptySetDisposition?.status !== 'explicit_complete_native_empty_set') {
      candidateSetsComplete = false;
    }
    reportStage('per_world_candidate_reduction_initialization');
    let outcomeUnresolvedCandidateCount = 0;
    const actionByExecution = new LIVE_PROVIDER_MAP();
    for (let rowIndex = 0; rowIndex < worldRows.length; rowIndex += 1) {
      const row = worldRows[rowIndex];
      if (row.unresolved) outcomeUnresolvedCandidateCount += 1;
      liveProviderMapSet(actionByExecution, row.executionKey, row.action);
    }
    reportStage('per_world_candidate_reduction');
    const worldCandidateSet = {
      worldIndex,
      scenarioId: LIVE_EMPTY_STRING(scenario.scenarioId),
      complete: worldSetComplete,
      nativeEmptySetDisposition,
      reasonCode: typeof providerResult.reasonCode === 'string' ? providerResult.reasonCode : null,
      candidateCount: worldActions.length,
      scoreableCandidateCount: 0,
      scoredCandidateCount: 0,
      engineUnscorableCandidateCount: 0,
      outcomeUnresolvedCandidateCount,
      executionKeys: liveProviderArraySort(liveProviderArraySlice(executionKeyList, 0),
        (left, right) => left.localeCompare(right)),
      contractKeys: liveProviderArraySort(liveProviderArraySlice(contractKeyList, 0),
        (left, right) => left.localeCompare(right)),
      actionByExecution,
      worldSetKey
    };
    liveProviderArrayPush(worldCandidateSets, worldCandidateSet);
    if (worldIndex > 0 && worldSetKey !== worldCandidateSets[0].worldSetKey) {
      candidateSetsVary = true;
    }

    const scoreableRows = [];
    for (let rowIndex = 0; rowIndex < worldRows.length; rowIndex += 1) {
      const row = worldRows[rowIndex];
      if (!row.unresolved) liveEmptyArrayAppend(scoreableRows, row);
    }
    worldCandidateSet.scoreableCandidateCount = scoreableRows.length;
    if (scoreableRows.length === 0) {
      liveProviderArrayPush(worldBestHandles, null);
      continue;
    }
    const scoreableKeys = new LIVE_PROVIDER_SET();
    for (let rowIndex = 0; rowIndex < scoreableRows.length; rowIndex += 1) {
      liveProviderSetAdd(scoreableKeys, scoreableRows[rowIndex].contractKey);
    }
    const result = scoreScenario({
      initialState: clone(scenario.initialState),
      legalActions: (() => {
        const output = new LIVE_PROVIDER_ARRAY(scoreableRows.length);
        for (let rowIndex = 0; rowIndex < scoreableRows.length; rowIndex += 1) {
          liveEmptyArrayWrite(output, rowIndex, cloneCandidateActionForScoring(scoreableRows[rowIndex].action));
        }
        return output;
      })(),
      scenario: scenarioForConsumer,
      worldIndex
    });
    if (result && typeof result.then === 'function') {
      fail('LIVE_HYPOTHESIS_SCORE_ASYNC_UNSUPPORTED', 'live hypothesis scoreScenario must be synchronous');
    }
    if (!result || !LIVE_EMPTY_ARRAY_IS_ARRAY(result.rankedActions)
        || result.rankedActions.length !== scoreableRows.length) {
      fail('LIVE_HYPOTHESIS_SCORE_COVERAGE_INCOMPLETE', 'live hypothesis world did not score its complete outcome-resolvable candidate set');
    }
    const scoredRows = [];
    const seen = new LIVE_PROVIDER_SET();
    let seenExecutionKeyCount = 0;
    for (let rankedIndex = 0; rankedIndex < result.rankedActions.length; rankedIndex += 1) {
      const row = result.rankedActions[rankedIndex];
      if (!row || !row.action) {
        fail('LIVE_HYPOTHESIS_SCORE_ROW_MALFORMED', 'live hypothesis world returned a malformed candidate score row');
      }
      const contractKey = candidateContractIdentity(row.action);
      const executionKey = candidateExecutionIdentity(row.action);
      let expected = null;
      for (let candidateIndex = 0; candidateIndex < scoreableRows.length; candidateIndex += 1) {
        if (scoreableRows[candidateIndex].executionKey === executionKey) {
          expected = scoreableRows[candidateIndex];
          break;
        }
      }
      if (!expected || !liveProviderSetHas(scoreableKeys, contractKey)
          || expected.contractKey !== contractKey || liveProviderSetHas(seen, executionKey)) {
        fail('LIVE_HYPOTHESIS_SCORE_CONTRACT_MISMATCH', 'live hypothesis world changed the outcome-resolvable world candidate set');
      }
      liveProviderSetAdd(seen, executionKey);
      seenExecutionKeyCount += 1;
      if (row.rankingEligible === false) {
        const decisionBasis = typeof row.decisionBasis === 'string' && liveProviderStringTrim(row.decisionBasis)
          ? row.decisionBasis : null;
        const inputValidationCode = typeof row.inputValidation?.code === 'string'
          ? row.inputValidation.code : null;
        const reasonCode = inputValidationCode
          || (typeof row.deterministic?.reasonCode === 'string' ? row.deterministic.reasonCode : null)
          || decisionBasis || 'engine_outcome_not_rankable';
        const unresolvedSource = LIVE_EMPTY_ARRAY_IS_ARRAY(row.procResolutionUncertainty)
          ? row.procResolutionUncertainty
          : (LIVE_EMPTY_ARRAY_IS_ARRAY(row.deterministic?.unresolvedInputs)
              ? row.deterministic.unresolvedInputs : []);
        const unresolvedInputSet = new LIVE_PROVIDER_SET();
        const unresolvedInputs = [];
        for (let inputIndex = 0; inputIndex < unresolvedSource.length; inputIndex += 1) {
          const item = unresolvedSource[inputIndex];
          const value = typeof item === 'string' ? item
            : (item && typeof item.field === 'string' ? item.field : null);
          if (typeof value === 'string' && liveProviderStringTrim(value)
              && !liveProviderSetHas(unresolvedInputSet, value)) {
            liveProviderSetAdd(unresolvedInputSet, value);
            liveProviderArrayPush(unresolvedInputs, value);
          }
        }
        liveProviderArraySort(unresolvedInputs, (left, right) => left.localeCompare(right));
        const aggregate = liveProviderMapGet(union, executionKey);
        liveProviderArrayPush(aggregate.unresolvedWorlds, {
          worldIndex,
          disposition: 'engine_unscorable',
          reasonCode,
          unresolvedInputs,
          ...(decisionBasis ? { decisionBasis } : {}),
          ...(inputValidationCode ? { inputValidationCode } : {})
        });
        worldCandidateSet.engineUnscorableCandidateCount += 1;
        anyUnresolvedOutcome = true;
        continue;
      }
      if (!LIVE_PROVIDER_NUMBER_IS_FINITE(row.decisionScore)) {
        fail('LIVE_HYPOTHESIS_SCORE_VALUE_INVALID', 'live hypothesis world returned an invalid candidate score');
      }
      liveProviderArrayPush(scoredRows, { executionKey, score: row.decisionScore });
    }
    if (seenExecutionKeyCount !== scoreableRows.length) {
      fail('LIVE_HYPOTHESIS_SCORE_COVERAGE_INCOMPLETE', 'live hypothesis world omitted or duplicated an outcome-resolvable candidate');
    }
    worldCandidateSet.scoredCandidateCount = scoredRows.length;
    liveProviderArraySort(scoredRows, (left, right) =>
      right.score - left.score || left.executionKey.localeCompare(right.executionKey));
    const bestScore = scoredRows[0]?.score ?? null;
    const bestRows = [];
    if (bestScore != null) {
      for (let rowIndex = 0; rowIndex < scoredRows.length; rowIndex += 1) {
        if (scoredRows[rowIndex].score === bestScore) liveProviderArrayPush(bestRows, scoredRows[rowIndex]);
      }
    }
    const bestKey = bestRows.length === 1 ? bestRows[0].executionKey : null;
    const bestAggregate = bestKey == null ? null : liveProviderMapGet(union, bestKey);
    liveProviderArrayPush(worldBestHandles, bestAggregate ? bestAggregate.handle : null);
    for (let rankIndex = 0; rankIndex < scoredRows.length; rankIndex += 1) {
      const row = scoredRows[rankIndex];
      const aggregate = liveProviderMapGet(union, row.executionKey);
      liveProviderArrayPush(aggregate.scores, row.score);
      liveProviderArrayPush(aggregate.ranks, rankIndex + 1);
    }
  }

  const rankedCandidates = liveProviderArrayMap(unionRows, row => {
    const presentWorldCount = row.presentWorldIndexes.length;
    const absentWorldIndexes = [];
    for (let worldIndex = 0; worldIndex < worldCount; worldIndex += 1) {
      if (!liveProviderArrayIncludes(row.presentWorldIndexes, worldIndex)) {
        liveProviderArrayPush(absentWorldIndexes, worldIndex);
      }
    }
    const contractStable = row.contractKeyCount === 1;
    const scoreComplete = row.scores.length === worldCount && presentWorldCount === worldCount;
    const scoredEveryAvailableWorld = presentWorldCount > 0
      && row.scores.length === presentWorldCount
      && row.unresolvedWorlds.length === 0;
    let scoreMin = null;
    let scoreMax = null;
    let rankMin = null;
    let rankMax = null;
    for (let index = 0; index < row.scores.length; index += 1) {
      const value = row.scores[index];
      if (scoreMin === null || value < scoreMin) scoreMin = value;
      if (scoreMax === null || value > scoreMax) scoreMax = value;
    }
    for (let index = 0; index < row.ranks.length; index += 1) {
      const value = row.ranks[index];
      if (rankMin === null || value < rankMin) rankMin = value;
      if (rankMax === null || value > rankMax) rankMax = value;
    }
    let uniquelyBestInEveryAvailableWorld = presentWorldCount > 0;
    for (let index = 0; index < row.presentWorldIndexes.length; index += 1) {
      if (worldBestHandles[row.presentWorldIndexes[index]] !== row.handle) {
        uniquelyBestInEveryAvailableWorld = false;
      }
    }
    // A conditional candidate can be recommended only when its own complete
    // availability subset has a unique winner in every applicable world, and
    // every world where it is absent has no competing action at all. We do not
    // compare scores across disjoint availability subsets or invent a prior.
    let absentWorldsHaveNoAlternatives = true;
    for (let index = 0; index < absentWorldIndexes.length; index += 1) {
      const world = worldCandidateSets[absentWorldIndexes[index]];
      if (world.candidateCount !== 0
          || world.nativeEmptySetDisposition?.status !== 'explicit_complete_native_empty_set') {
        absentWorldsHaveNoAlternatives = false;
      }
    }
    const conditionalRankingEligible = presentWorldCount > 0
      && presentWorldCount < worldCount
      && scoredEveryAvailableWorld
      && contractStable
      && uniquelyBestInEveryAvailableWorld
      && absentWorldsHaveNoAlternatives
      && candidateSetsComplete;
    const availabilityByWorld = liveProviderArrayMap(worldCandidateSets, world => {
      const action = liveProviderMapGet(world.actionByExecution, row.executionKey) || row.firstAction;
      const unresolved = liveProviderArrayFind(row.unresolvedWorlds,
        value => value.worldIndex === world.worldIndex) || null;
      const present = liveProviderMapHas(world.actionByExecution, row.executionKey);
      const hypothesisTrace = hypothesisSet.scenarios[world.worldIndex].hypothesisTrace || [];
      const baselineAction = liveProviderMapGet(baselineActionByExecution, row.executionKey) || null;
      return {
        worldIndex: world.worldIndex,
        scenarioId: world.scenarioId,
        status: unresolved ? 'outcome_unresolved' : present ? 'available' : 'not_available',
        reasonCode: unresolved?.reasonCode || (!present ? world.reasonCode : null),
        unresolvedInputs: unresolved?.unresolvedInputs || [],
        nativeEmptySetDisposition: world.nativeEmptySetDisposition
          ? clone(world.nativeEmptySetDisposition) : null,
        hypothesisTrace: clone(hypothesisTrace),
        candidatePresentation: candidatePresentationForAction(action, hypothesisSet, hypothesisSet.actorSide),
        candidateDisposition: candidateDispositionForWorld(
          action, worldCandidateMetadata[world.worldIndex], present, unresolved,
          { baselineAction, hypothesisTrace }
        )
      };
    });
    const status = row.unresolvedWorlds.length ? 'outcome_unresolved'
      : presentWorldCount === worldCount && scoreComplete && contractStable ? 'ranked'
        : presentWorldCount === 0 ? 'unavailable_in_all_worlds'
          : 'conditionally_available_or_unscored';
    return {
      candidateHandle: row.handle,
      status,
      scoreRange: scoreMin == null ? null : { min: scoreMin, max: scoreMax },
      evaluatedMinimumScore: scoreMin,
      worstCaseScore: robustCoverageComplete && candidateSetsComplete && scoreComplete
        && contractStable && row.unresolvedWorlds.length === 0 ? scoreMin : null,
      conditionalMinimumScore: conditionalRankingEligible ? scoreMin : null,
      conditionalRankingEligible,
      uniquelyBestInEveryAvailableWorld: conditionalRankingEligible,
      absentWorldsHaveNoAlternatives: conditionalRankingEligible,
      bestCaseScore: scoreMax,
      rankRange: rankMin == null ? null : { best: rankMin, worst: rankMax },
      worstRank: rankMax,
      worldCount: row.scores.length,
      availability: {
        presentWorldCount,
        totalWorldCount: worldCount,
        presentWorldIndexes: liveProviderArraySlice(row.presentWorldIndexes, 0),
        absentWorldIndexes,
        unresolvedOutcomeWorlds: liveProviderArrayMap(row.unresolvedWorlds, value => ({
          worldIndex: value.worldIndex,
          disposition: value.disposition || 'action_outcome_unresolved',
          reasonCode: value.reasonCode,
          unresolvedInputs: liveProviderArraySlice(value.unresolvedInputs, 0),
          ...(value.decisionBasis ? { decisionBasis: value.decisionBasis } : {}),
          ...(value.inputValidationCode ? { inputValidationCode: value.inputValidationCode } : {})
        }))
      },
      availabilityByWorld,
      contractStable,
      executionKey: row.executionKey,
      inputOrder: row.inputOrder
    };
  });
  liveProviderArraySort(rankedCandidates, (left, right) => {
    if (left.evaluatedMinimumScore == null && right.evaluatedMinimumScore != null) return 1;
    if (right.evaluatedMinimumScore == null && left.evaluatedMinimumScore != null) return -1;
    return (right.evaluatedMinimumScore ?? -Infinity) - (left.evaluatedMinimumScore ?? -Infinity)
      || left.inputOrder - right.inputOrder;
  });

  const modeledCandidates = liveProviderArrayFilter(rankedCandidates, row =>
    row.status === 'ranked' && row.evaluatedMinimumScore != null
      && row.availability.presentWorldCount === worldCount && row.contractStable);
  const modeledBest = modeledCandidates[0] || null;
  const modeledSecond = modeledCandidates[1] || null;
  const uniqueModeledMaximin = Boolean(modeledBest
    && (!modeledSecond || modeledBest.evaluatedMinimumScore > modeledSecond.evaluatedMinimumScore));
  const robustCandidates = liveProviderArrayFilter(modeledCandidates, row => row.worstCaseScore != null);
  const best = robustCandidates[0] || null;
  const second = robustCandidates[1] || null;
  const uniqueMaximin = Boolean(best && (!second || best.worstCaseScore > second.worstCaseScore));
  const conditionalCandidates = liveProviderArrayFilter(rankedCandidates, row => row.conditionalRankingEligible);
  // A conditional recommendation is safe to expose only when there is exactly
  // one candidate that wins every world where it exists and all other worlds
  // contain no candidate alternatives. This is an availability-conditioned
  // ranking, never a robust all-world score or a probability.
  const conditionalBest = conditionalCandidates.length === 1 ? conditionalCandidates[0] : null;
  let bestAcrossWorlds = worldBestHandles.length === worldCount && worldBestHandles.length > 0;
  for (let index = 0; index < worldBestHandles.length; index += 1) {
    if (worldBestHandles[index] == null || worldBestHandles[index] !== worldBestHandles[0]) {
      bestAcrossWorlds = false;
    }
  }
  const completeWorldPolicyGrid = scenarioCoverageComplete && candidateSetsComplete;
  const conditionalAvailability = row => ({
    scope: 'only_worlds_where_native_provider_returned_candidate',
    presentWorldCount: row.availability.presentWorldCount,
    totalWorldCount: row.availability.totalWorldCount,
    presentWorldIndexes: liveProviderArraySlice(row.availability.presentWorldIndexes, 0),
    absentWorldIndexes: liveProviderArraySlice(row.availability.absentWorldIndexes, 0),
    uniquelyBestInEveryAvailableWorld: true,
    absentWorldsHaveNoAlternatives: true
  });
  const providerOutcomeExpansionBlocked = providerUnexpandedSpellbreakerCandidateCount > 0;
  const providerOutcomeExpansionWorldIndexes = [];
  for (let worldIndex = 0; worldIndex < worldCount; worldIndex += 1) {
    if (liveProviderSetHas(providerUnexpandedSpellbreakerWorldIndexes, worldIndex)) {
      liveProviderArrayPush(providerOutcomeExpansionWorldIndexes, worldIndex);
    }
  }
  const providerOutcomeExpansion = {
    status: providerOutcomeExpansionBlocked
      ? 'provider_produced_spellbreaker_candidate_not_expanded'
      : 'no_unexpanded_provider_spellbreaker_candidates',
    unsupportedCandidateCount: providerUnexpandedSpellbreakerCandidateCount,
    affectedWorldIndexes: providerOutcomeExpansionWorldIndexes
  };
  const recommendation = providerOutcomeExpansionBlocked ? {
    status: 'withheld_provider_produced_spellbreaker_outcome_not_expanded',
    candidateHandle: null,
    unsupportedCandidateCount: providerUnexpandedSpellbreakerCandidateCount,
    affectedWorldIndexes: providerOutcomeExpansionWorldIndexes,
    liveSubmissionAuthorized: false
  } : !completeWorldPolicyGrid ? {
    status: 'withheld_incomplete_world_candidate_coverage',
    candidateHandle: null,
    liveSubmissionAuthorized: false
  } : !mechanicCoverageComplete && worldCount < 2 ? {
    status: 'baseline_diagnostic_only_unmodeled_mechanics',
    candidateHandle: null,
    modeledWorldCount: worldCount,
    unmodeledMechanics: coverage.unmodeledMechanics || [],
    liveSubmissionAuthorized: false
  } : anyUnresolvedOutcome ? {
    status: 'withheld_unresolved_action_outcomes',
    candidateHandle: null,
    liveSubmissionAuthorized: false
  } : !mechanicCoverageComplete ? (uniqueModeledMaximin ? {
    status: 'conditional_candidate_with_unmodeled_mechanics',
    candidateHandle: modeledBest.candidateHandle,
    conditionalModeledScore: modeledBest.evaluatedMinimumScore,
    uniquelyBestInEveryModeledWorld: bestAcrossWorlds,
    mechanicCoverageComplete: false,
    modeledWorldCount: worldCount,
    unmodeledMechanics: coverage.unmodeledMechanics || [],
    qualification: 'conditional_on_enumerated_mechanics_unmodeled_states_remain',
    liveSubmissionAuthorized: false
  } : conditionalBest ? {
    status: 'conditional_candidate_with_unmodeled_mechanics',
    candidateHandle: conditionalBest.candidateHandle,
    conditionalModeledScore: conditionalBest.conditionalMinimumScore,
    conditionalAvailability: conditionalAvailability(conditionalBest),
    mechanicCoverageComplete: false,
    modeledWorldCount: worldCount,
    unmodeledMechanics: coverage.unmodeledMechanics || [],
    qualification: 'conditional_on_available_worlds_and_enumerated_mechanics_unmodeled_states_remain',
    liveSubmissionAuthorized: false
  } : {
    status: 'withheld_conditional_maximin_tie_with_unmodeled_mechanics',
    candidateHandle: null,
    liveSubmissionAuthorized: false
  }) : uniqueMaximin ? {
    status: 'conditional_live_candidate_in_incomplete_hypothesis_set',
    candidateHandle: best.candidateHandle,
    worstCaseScore: best.worstCaseScore,
    uniquelyBestInEveryWorld: true,
    hypothesisSetComplete: false,
    modeledWorldCount: worldCount,
    qualification: 'not_qualified_source_and_legality_authorization_still_required',
    liveSubmissionAuthorized: false
  } : conditionalBest ? {
    status: 'conditional_live_candidate_world_subset',
    candidateHandle: conditionalBest.candidateHandle,
    conditionalMinimumScore: conditionalBest.conditionalMinimumScore,
    conditionalAvailability: conditionalAvailability(conditionalBest),
    hypothesisSetComplete: false,
    probabilitiesAssigned: false,
    modeledWorldCount: worldCount,
    qualification: 'conditional_on_available_hypothesis_worlds_source_and_legality_authorization_still_required',
    liveSubmissionAuthorized: false
  } : {
    status: candidateSetsVary && !best
      ? 'withheld_world_specific_candidate_availability'
      : 'withheld_maximin_tie',
    candidateHandle: null,
    liveSubmissionAuthorized: false
  };

  const candidateSetCoverage = {
    complete: completeWorldPolicyGrid,
    variesAcrossWorlds: candidateSetsVary,
    providerOutcomeUncoveredCandidateWorldCount,
    allWorlds: liveProviderArrayMap(worldCandidateSets, row => ({
      worldIndex: row.worldIndex,
      scenarioId: row.scenarioId,
      complete: row.complete,
      reasonCode: row.reasonCode,
      candidateCount: row.candidateCount,
      scoreableCandidateCount: row.scoreableCandidateCount,
      scoredCandidateCount: row.scoredCandidateCount,
      engineUnscorableCandidateCount: row.engineUnscorableCandidateCount,
      outcomeUnresolvedCandidateCount: row.outcomeUnresolvedCandidateCount,
      dispositionsAvailable: worldCandidateMetadata[row.worldIndex] != null
    }))
  };
  return {
    schema: LIVE_RANKING_SCHEMA,
    status: 'conditional_live_analysis',
    candidateSetSource: candidateSetProvider
      ? 'source_bound_native_provider_per_mechanics_world'
      : 'caller_verified_current_viewer_legal_action_set',
    candidateSetUnchangedAcrossWorlds: !candidateSetsVary,
    candidateSetCoverage,
    providerOutcomeExpansion,
    hypothesisSet: {
      complete: false,
      probabilitiesAssigned: false,
      evidenceRefs: liveProviderArraySlice(hiddenStateSet.evidenceRefs, 0),
      scenarioCoverage: {
        complete: scenarioCoverageComplete,
        truncated: coverage.truncated === true,
        theoreticalScenarioCount: LIVE_EMPTY_NUMBER_IS_SAFE_INTEGER(coverage.theoreticalScenarioCount)
          ? coverage.theoreticalScenarioCount : worldCount,
        generatedScenarioCount: worldCount,
        optionCoverageComplete: coverage.optionCoverageComplete !== false,
        optionCoverageByGroup: coverage.optionCoverageByGroup || {}
      },
      mechanicCoverage: {
        complete: mechanicCoverageComplete,
        rankingScope: mechanicCoverageComplete
          ? 'all_enumerated_mechanics' : 'enumerated_mechanics_only_unmodeled_states_remain',
        unmodeledMechanics: coverage.unmodeledMechanics || []
      },
      assumptions: (() => {
        const seenAssumptionKeys = new LIVE_PROVIDER_SET();
        const assumptions = [];
        for (let scenarioIndex = 0; scenarioIndex < hypothesisSet.scenarios.length; scenarioIndex += 1) {
          const trace = hypothesisSet.scenarios[scenarioIndex].hypothesisTrace || [];
          for (let traceIndex = 0; traceIndex < trace.length; traceIndex += 1) {
            const row = trace[traceIndex];
            const key = row.groupId + ':' + row.optionId;
            if (!liveProviderSetHas(seenAssumptionKeys, key)) {
              liveProviderSetAdd(seenAssumptionKeys, key);
              const rateEvidence = copyHypothesisRateEvidence(row.rateEvidence);
              liveProviderArrayPush(assumptions, {
                assumption: LIVE_EMPTY_STRING(row.assumption),
                evidenceClass: LIVE_EMPTY_STRING(row.evidenceClass),
                ...(rateEvidence ? { rateEvidence } : {})
              });
            }
          }
        }
        return assumptions;
      })()
    },
    worldCount,
    worldRecommendations: liveProviderArrayMap(worldBestHandles, (handle, worldIndex) => ({
      worldIndex,
      candidateHandle: handle
    })),
    probabilitiesAssigned: false,
    rankedCandidates,
    recommendation,
    liveSubmissionAuthorized: false
  };
}

module.exports = {
  buildLiveHypothesisSet,
  scoreLiveCandidatesAcrossHypotheses,
  candidateContractIdentity,
  candidateExecutionIdentity,
  copyCurrentViewerTokenDescriptorSidecar,
  getCurrentViewerTokenDescriptorForSettlement,
  summarizeExplicitNativeEmptyCandidateSetForTest: summarizeExplicitNativeEmptyCandidateSet,
  resolveTrustedHypothesisScenarioAegisOverkillPolicy,
  resolveTrustedHypothesisScenarioTokenTransitionPolicy,
  getTrustedHypothesisSetNativeDecisionKeys,
  extendLiveHypothesisSetWithCandidateOutcomeAlternatives
};
