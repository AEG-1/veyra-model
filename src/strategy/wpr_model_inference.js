'use strict';

const { sha256Hex, stable } = __require('src/core/sha256.js');

const WPR_MODEL_OUTCOME_TARGET = 'policy_side_win_conditional_on_non_draw';
const WPR_MODEL_DRAW_TREATMENT = 'excluded_from_binary_fit_and_binary_metrics';
const R273_FEATURE_PROVIDER_IDENTITY_SCHEMA = 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1';
const R419_POPULATION_SCHEMA = 'veyra.wpr.population_domain.r419.v1';
const R419_POPULATION_SCHEMA_V2 = 'veyra.wpr.population_domain.r419.v2';
const R419_BOUND_MODEL_SCHEMA = 'veyra.wpr.population_bound_model.r419.v1';
const R419_BOUND_MODEL_SCHEMA_V2 = 'veyra.wpr.population_bound_model.r419.v2';
const R419_CALIBRATION_BINDING_SCHEMA = 'veyra.wpr.population_calibration_binding.r419.v1';
const R419_CALIBRATION_BINDING_SCHEMA_V2 = 'veyra.wpr.population_calibration_binding.r419.v2';
const R369_CALIBRATION_MODEL_BINDING_SCHEMA = 'veyra.r369.wpr_calibration_model_binding.v1';
const R558_DECISION_POINT_SCHEMA = 'veyra.strategic_move.decision_point_identity.r558.v1';
const R558_WORLD_EVIDENCE_CLASSES = Object.freeze([
  'observed_context', 'cross_source_inference', 'historical_inference', 'simulator_assumption'
]);
const WPR_DECISION_CONTEXT_SCHEMA = 'veyra.wpr.decision_time_context.r558.v1';
const WPR_CONDITIONAL_WORLD_MATRIX_SCHEMA = 'veyra.wpr.conditional_world_matrix.r558.v1';
const R558_BELIEF_FEATURE_PROJECTION_SCHEMA = 'veyra.opponent_runtime_state_features.v1.11.0';
const R558_BELIEF_WORLD_OBSERVATION_SCHEMA = 'veyra.opponent_runtime_state.world_observation.r558.v1';
const MAX_WPR_WORLD_CELLS = 256;
const MAX_WPR_SNAPSHOT_ENTRIES = 131072;
const MAX_WPR_SNAPSHOT_DEPTH = 128;
// WPR model inputs can be caller-owned page objects. Capture the descriptor and
// collection primitives before any such object is inspected, and verify that a
// Proxy callback did not mutate the same-realm intrinsics before control returns
// to the rest of this module (which intentionally uses the normal built-ins).
const WPR_SNAPSHOT_INTRINSICS = Object.freeze({
  globalObject: globalThis,
  arrayConstructor: Array,
  arrayIsArray: Array.isArray,
  arrayPrototype: Array.prototype,
  arrayEvery: Array.prototype.every,
  arrayFilter: Array.prototype.filter,
  arrayIncludes: Array.prototype.includes,
  arrayJoin: Array.prototype.join,
  arrayMap: Array.prototype.map,
  arrayPush: Array.prototype.push,
  arrayReduce: Array.prototype.reduce,
  arraySlice: Array.prototype.slice,
  arraySome: Array.prototype.some,
  arraySort: Array.prototype.sort,
  arrayValues: Array.prototype.values,
  arrayIterator: Array.prototype[Symbol.iterator],
  arraySpeciesDescriptor: Object.getOwnPropertyDescriptor(Array, Symbol.species),
  functionConstructor: Function,
  functionPrototype: Function.prototype,
  functionCall: Function.prototype.call,
  numberConstructor: Number,
  numberIsFinite: Number.isFinite,
  numberIsInteger: Number.isInteger,
  numberIsSafeInteger: Number.isSafeInteger,
  objectConstructor: Object,
  objectCreate: Object.create,
  objectDefineProperty: Object.defineProperty,
  objectFreeze: Object.freeze,
  objectGetOwnPropertyDescriptor: Object.getOwnPropertyDescriptor,
  objectGetPrototypeOf: Object.getPrototypeOf,
  objectKeys: Object.keys,
  objectPrototype: Object.prototype,
  objectHasOwnProperty: Object.prototype.hasOwnProperty,
  reflectConstructor: Reflect,
  reflectApply: Reflect.apply,
  reflectOwnKeys: Reflect.ownKeys,
  weakMapConstructor: WeakMap,
  weakMapGet: WeakMap.prototype.get,
  weakMapHas: WeakMap.prototype.has,
  weakMapSet: WeakMap.prototype.set,
  weakSetConstructor: WeakSet,
  weakSetAdd: WeakSet.prototype.add,
  weakSetDelete: WeakSet.prototype.delete,
  weakSetHas: WeakSet.prototype.has,
  setConstructor: Set,
  setAdd: Set.prototype.add,
  setDelete: Set.prototype.delete,
  setHas: Set.prototype.has,
  setValues: Set.prototype.values,
  mapConstructor: Map,
  mapSizeDescriptor: Object.getOwnPropertyDescriptor(Map.prototype, 'size'),
  mapDelete: Map.prototype.delete,
  mapGet: Map.prototype.get,
  mapHas: Map.prototype.has,
  mapSet: Map.prototype.set,
  mapValues: Map.prototype.values,
  stringConstructor: String,
  stringPrototype: String.prototype,
  stringToLowerCase: String.prototype.toLowerCase,
  stringTrim: String.prototype.trim,
  regexpConstructor: RegExp,
  regexpTest: RegExp.prototype.test,
  regexpExec: RegExp.prototype.exec,
  mathObject: Math,
  mathExp: Math.exp,
  mathLog: Math.log,
  mathMax: Math.max,
  mathMin: Math.min,
  errorConstructor: Error,
  symbolConstructor: Symbol,
  symbolIterator: Symbol.iterator,
  symbolSpecies: Symbol.species
});

const WPR_SNAPSHOT_INTRINSIC_CHECKS = Object.freeze([
  [globalThis, 'Array', Array],
  [globalThis, 'Number', Number],
  [globalThis, 'Object', Object],
  [globalThis, 'Reflect', Reflect],
  [globalThis, 'WeakMap', WeakMap],
  [globalThis, 'WeakSet', WeakSet],
  [globalThis, 'Set', Set],
  [globalThis, 'Map', Map],
  [globalThis, 'String', String],
  [globalThis, 'RegExp', RegExp],
  [globalThis, 'Math', Math],
  [globalThis, 'Error', Error],
  [globalThis, 'Function', Function],
  [globalThis, 'Symbol', Symbol],
  [Array, 'prototype', Array.prototype],
  [Array, 'isArray', Array.isArray],
  [Array.prototype, 'constructor', Array],
  [Array.prototype, 'every', Array.prototype.every],
  [Array.prototype, 'filter', Array.prototype.filter],
  [Array.prototype, 'includes', Array.prototype.includes],
  [Array.prototype, 'join', Array.prototype.join],
  [Array.prototype, 'map', Array.prototype.map],
  [Array.prototype, 'push', Array.prototype.push],
  [Array.prototype, 'reduce', Array.prototype.reduce],
  [Array.prototype, 'slice', Array.prototype.slice],
  [Array.prototype, 'some', Array.prototype.some],
  [Array.prototype, 'sort', Array.prototype.sort],
  [Array.prototype, 'values', Array.prototype.values],
  [Array.prototype, Symbol.iterator, Array.prototype[Symbol.iterator]],
  [Function, 'prototype', Function.prototype],
  [Function.prototype, 'call', Function.prototype.call],
  [Number, 'isFinite', Number.isFinite],
  [Number, 'isInteger', Number.isInteger],
  [Number, 'isSafeInteger', Number.isSafeInteger],
  [Object, 'prototype', Object.prototype],
  [Object, 'create', Object.create],
  [Object, 'defineProperty', Object.defineProperty],
  [Object, 'freeze', Object.freeze],
  [Object, 'getOwnPropertyDescriptor', Object.getOwnPropertyDescriptor],
  [Object, 'getPrototypeOf', Object.getPrototypeOf],
  [Object, 'keys', Object.keys],
  [Object.prototype, 'hasOwnProperty', Object.prototype.hasOwnProperty],
  [Reflect, 'apply', Reflect.apply],
  [Reflect, 'ownKeys', Reflect.ownKeys],
  [WeakMap, 'prototype', WeakMap.prototype],
  [WeakMap.prototype, 'get', WeakMap.prototype.get],
  [WeakMap.prototype, 'has', WeakMap.prototype.has],
  [WeakMap.prototype, 'set', WeakMap.prototype.set],
  [WeakSet, 'prototype', WeakSet.prototype],
  [WeakSet.prototype, 'add', WeakSet.prototype.add],
  [WeakSet.prototype, 'delete', WeakSet.prototype.delete],
  [WeakSet.prototype, 'has', WeakSet.prototype.has],
  [Set, 'prototype', Set.prototype],
  [Set.prototype, 'add', Set.prototype.add],
  [Set.prototype, 'delete', Set.prototype.delete],
  [Set.prototype, 'has', Set.prototype.has],
  [Set.prototype, 'values', Set.prototype.values],
  [Set.prototype, Symbol.iterator, Set.prototype[Symbol.iterator]],
  [Map, 'prototype', Map.prototype],
  [Map.prototype, 'delete', Map.prototype.delete],
  [Map.prototype, 'get', Map.prototype.get],
  [Map.prototype, 'has', Map.prototype.has],
  [Map.prototype, 'set', Map.prototype.set],
  [Map.prototype, 'values', Map.prototype.values],
  [Map.prototype, Symbol.iterator, Map.prototype[Symbol.iterator]],
  [String, 'prototype', String.prototype],
  [String.prototype, 'toLowerCase', String.prototype.toLowerCase],
  [String.prototype, 'trim', String.prototype.trim],
  [RegExp, 'prototype', RegExp.prototype],
  [RegExp.prototype, 'test', RegExp.prototype.test],
  [RegExp.prototype, 'exec', RegExp.prototype.exec],
  [Math, 'exp', Math.exp],
  [Math, 'log', Math.log],
  [Math, 'max', Math.max],
  [Math, 'min', Math.min]
]);

function wprSnapshotHasOwn(record, field) {
  return WPR_SNAPSHOT_INTRINSICS.reflectApply(
    WPR_SNAPSHOT_INTRINSICS.objectHasOwnProperty, record, [field]);
}

function wprSnapshotErrorIsRegistered(error) {
  return WPR_SNAPSHOT_INTRINSICS.reflectApply(
    WPR_SNAPSHOT_INTRINSICS.weakSetHas, WPR_SNAPSHOT_ERRORS, [error]);
}

function wprSnapshotRegisterError(error) {
  WPR_SNAPSHOT_INTRINSICS.reflectApply(
    WPR_SNAPSHOT_INTRINSICS.weakSetAdd, WPR_SNAPSHOT_ERRORS, [error]);
}

function wprSnapshotIntrinsicsIntact() {
  for (let index = 0; index < WPR_SNAPSHOT_INTRINSIC_CHECKS.length; index += 1) {
    const check = WPR_SNAPSHOT_INTRINSIC_CHECKS[index];
    let descriptor;
    try {
      descriptor = WPR_SNAPSHOT_INTRINSICS.objectGetOwnPropertyDescriptor(check[0], check[1]);
    } catch (_reflectionError) {
      return false;
    }
    if (!descriptor || !wprSnapshotHasOwn(descriptor, 'value')
        || descriptor.value !== check[2]) return false;
  }
  // Array#map/filter/slice and related species-creating methods consult the
  // constructor's @@species accessor. Verify its descriptor too, not merely
  // Array's global binding and Array.prototype methods.
  let arraySpeciesDescriptor;
  try {
    arraySpeciesDescriptor = WPR_SNAPSHOT_INTRINSICS.objectGetOwnPropertyDescriptor(
      WPR_SNAPSHOT_INTRINSICS.arrayConstructor,
      WPR_SNAPSHOT_INTRINSICS.symbolSpecies
    );
  } catch (_reflectionError) {
    return false;
  }
  const expectedSpeciesDescriptor = WPR_SNAPSHOT_INTRINSICS.arraySpeciesDescriptor;
  if (!arraySpeciesDescriptor || !expectedSpeciesDescriptor
      || wprSnapshotHasOwn(arraySpeciesDescriptor, 'value')
      || arraySpeciesDescriptor.get !== expectedSpeciesDescriptor.get
      || arraySpeciesDescriptor.set !== expectedSpeciesDescriptor.set
      || arraySpeciesDescriptor.enumerable !== expectedSpeciesDescriptor.enumerable
      || arraySpeciesDescriptor.configurable !== expectedSpeciesDescriptor.configurable) return false;

  // The conditional-world validator reads Map#size after a model snapshot.
  // Bind the native accessor descriptor too, so a Proxy callback cannot replace
  // it and alter complete-grid validation after snapshot acceptance.
  let mapSizeDescriptor;
  try {
    mapSizeDescriptor = WPR_SNAPSHOT_INTRINSICS.objectGetOwnPropertyDescriptor(
      WPR_SNAPSHOT_INTRINSICS.mapConstructor.prototype, 'size'
    );
  } catch (_reflectionError) {
    return false;
  }
  const expectedMapSizeDescriptor = WPR_SNAPSHOT_INTRINSICS.mapSizeDescriptor;
  if (!mapSizeDescriptor || !expectedMapSizeDescriptor
      || wprSnapshotHasOwn(mapSizeDescriptor, 'value')
      || mapSizeDescriptor.get !== expectedMapSizeDescriptor.get
      || mapSizeDescriptor.set !== expectedMapSizeDescriptor.set
      || mapSizeDescriptor.enumerable !== expectedMapSizeDescriptor.enumerable
      || mapSizeDescriptor.configurable !== expectedMapSizeDescriptor.configurable) return false;
  return true;
}

const WPR_SNAPSHOT_ERRORS = new WPR_SNAPSHOT_INTRINSICS.weakSetConstructor();

function fail(message, code = 'WPR_RUNTIME_INFERENCE_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
// Accept only JSON-shaped, plain data. Descriptors are inspected before values
// are copied so getters/accessors are never invoked while taking a trusted
// model/calibration snapshot. Proxy reflection failures become one stable error.
function immutableSnapshot(value) {
  const intrinsics = WPR_SNAPSHOT_INTRINSICS;
  const copies = new intrinsics.weakMapConstructor();
  const active = new intrinsics.weakSetConstructor();
  // This is an aggregate budget across the complete graph, not a per-container
  // cap: nested caller-controlled records must not multiply snapshot work.
  let remainingEntries = MAX_WPR_SNAPSHOT_ENTRIES;
  const invalid = () => {
    const error = new intrinsics.errorConstructor(
      'WPR runtime inputs must be plain JSON data without accessors, sparse arrays, cycles or custom prototypes'
    );
    intrinsics.objectDefineProperty(error, 'code', {
      value: 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
      configurable: true,
      enumerable: true,
      writable: true
    });
    wprSnapshotRegisterError(error);
    throw error;
  };
  const mapHas = (map, key) => intrinsics.reflectApply(intrinsics.weakMapHas, map, [key]);
  const mapGet = (map, key) => intrinsics.reflectApply(intrinsics.weakMapGet, map, [key]);
  const mapSet = (map, key, item) => intrinsics.reflectApply(intrinsics.weakMapSet, map, [key, item]);
  const setHas = (set, key) => intrinsics.reflectApply(intrinsics.weakSetHas, set, [key]);
  const setAdd = (set, key) => intrinsics.reflectApply(intrinsics.weakSetAdd, set, [key]);
  const setDelete = (set, key) => intrinsics.reflectApply(intrinsics.weakSetDelete, set, [key]);
  const define = (record, key, descriptor) =>
    intrinsics.objectDefineProperty(record, key, descriptor);
  const clone = (input, depth = 0) => {
    if (depth > MAX_WPR_SNAPSHOT_DEPTH) return invalid();
    if (input === null || typeof input === 'string' || typeof input === 'boolean') return input;
    if (typeof input === 'number' && intrinsics.numberIsFinite(input)) return input;
    if (typeof input !== 'object') return invalid();
    if (setHas(active, input)) return invalid();
    if (mapHas(copies, input)) return mapGet(copies, input);

    let array;
    let prototype;
    let keys;
    try {
      array = intrinsics.arrayIsArray(input);
      prototype = intrinsics.objectGetPrototypeOf(input);
      keys = intrinsics.reflectOwnKeys(input);
    } catch (_reflectionError) {
      return invalid();
    }
    if (keys.length > MAX_WPR_SNAPSHOT_ENTRIES + 1) return invalid();

    if (array) {
      if (prototype !== intrinsics.arrayPrototype) return invalid();
      for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
        if (typeof keys[keyIndex] !== 'string') return invalid();
      }
      let lengthDescriptor;
      try {
        lengthDescriptor = intrinsics.objectGetOwnPropertyDescriptor(input, 'length');
      } catch (_reflectionError) {
        return invalid();
      }
      if (!lengthDescriptor || !wprSnapshotHasOwn(lengthDescriptor, 'value')
          || !intrinsics.numberIsSafeInteger(lengthDescriptor.value)
          || lengthDescriptor.value < 0
          || lengthDescriptor.value > MAX_WPR_SNAPSHOT_ENTRIES
          || keys.length !== lengthDescriptor.value + 1) return invalid();
      if (lengthDescriptor.value > remainingEntries) return invalid();
      remainingEntries -= lengthDescriptor.value;
      const copy = new intrinsics.arrayConstructor(lengthDescriptor.value);
      mapSet(copies, input, copy);
      setAdd(active, input);
      for (let index = 0; index < lengthDescriptor.value; index += 1) {
        let descriptor;
        try {
          descriptor = intrinsics.objectGetOwnPropertyDescriptor(input, intrinsics.stringConstructor(index));
        } catch (_reflectionError) {
          return invalid();
        }
        if (!descriptor || !descriptor.enumerable
            || !wprSnapshotHasOwn(descriptor, 'value')
            || wprSnapshotHasOwn(descriptor, 'get')
            || wprSnapshotHasOwn(descriptor, 'set')) return invalid();
        define(copy, index, {
          value: clone(descriptor.value, depth + 1),
          enumerable: true,
          writable: true,
          configurable: true
        });
      }
      setDelete(active, input);
      return intrinsics.objectFreeze(copy);
    }

    if (prototype !== intrinsics.objectPrototype && prototype !== null) return invalid();
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      if (typeof keys[keyIndex] !== 'string') return invalid();
    }
    if (keys.length > remainingEntries) return invalid();
    remainingEntries -= keys.length;
    const copy = intrinsics.objectCreate(null);
    mapSet(copies, input, copy);
    setAdd(active, input);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      let descriptor;
      try {
        descriptor = intrinsics.objectGetOwnPropertyDescriptor(input, key);
      } catch (_reflectionError) {
        return invalid();
      }
      if (!descriptor || !descriptor.enumerable
          || !wprSnapshotHasOwn(descriptor, 'value')
          || wprSnapshotHasOwn(descriptor, 'get')
          || wprSnapshotHasOwn(descriptor, 'set')) return invalid();
      define(copy, key, {
        value: clone(descriptor.value, depth + 1),
        enumerable: true,
        writable: false,
        configurable: false
      });
    }
    setDelete(active, input);
    return intrinsics.objectFreeze(copy);
  };

  if (!wprSnapshotIntrinsicsIntact()) return invalid();
  let snapshot;
  try {
    snapshot = clone(value);
  } catch (error) {
    // Never inspect a caller-thrown value: it may itself be a Proxy or expose
    // a hostile code getter. Only our branded snapshot errors pass through.
    if (wprSnapshotErrorIsRegistered(error)) throw error;
    return invalid();
  }
  // The traversal above uses captured primitives exclusively. If any Proxy
  // trap changed a built-in, stop before downstream validators use the normal
  // same-realm intrinsics; do not dispatch through the poisoned implementation.
  if (!wprSnapshotIntrinsicsIntact()) return invalid();
  return snapshot;
}

// Feature vectors prepared from an exact, validated provider implementation
// are immutable and may be shared across the policy-bound WPR models.
const PREPARED_WPR_FEATURE_VECTORS = new WeakSet();
function exactKeys(value, expected, label) {
  if (!isRecord(value) || Object.keys(value).sort().join('|') !== expected.slice().sort().join('|')) {
    fail(label + ' must contain exactly: ' + expected.join(', '), 'WPR_RUNTIME_SCHEMA_INVALID');
  }
}
function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a nonempty string');
  return value.trim();
}
function sha(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail(label + ' must be a SHA-256 digest', 'WPR_RUNTIME_DIGEST_INVALID');
  }
  return value.toLowerCase();
}
function finite(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(label + ' must be a finite number', 'WPR_RUNTIME_FEATURE_INVALID');
  }
  return value;
}
function same(left, right) {
  return stable(left) === stable(right);
}
function hasDuplicateValues(values, project = value => value) {
  const seen = new Set();
  for (let index = 0; index < values.length; index += 1) {
    const value = project(values[index], index);
    if (seen.has(value)) return true;
    seen.add(value);
  }
  return false;
}
function sortedUnique(values) {
  const seen = new Set();
  const output = [];
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (seen.has(value)) continue;
    seen.add(value);
    output.push(value);
  }
  return output.sort();
}
function validateCursor(value, label = 'decisionCursor') {
  exactKeys(value, ['turnNo', 'actionIndex', 'eventOrder'], label);
  const cursorFields = ['turnNo', 'actionIndex', 'eventOrder'];
  for (let index = 0; index < cursorFields.length; index += 1) {
    const field = cursorFields[index];
    if (!Number.isSafeInteger(value[field]) || value[field] < 0) {
      fail(label + '.' + field + ' must be a nonnegative safe integer', 'WPR_RUNTIME_DECISION_CURSOR_INVALID');
    }
  }
  return { turnNo: value.turnNo, actionIndex: value.actionIndex, eventOrder: value.eventOrder };
}
function validateDecisionPoint(value) {
  exactKeys(value, [
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ], 'decisionPointIdentity');
  if (value.schema !== R558_DECISION_POINT_SCHEMA) {
    fail('decisionPointIdentity schema is unsupported', 'WPR_RUNTIME_DECISION_POINT_INVALID');
  }
  const candidateCount = value.candidateCount;
  if (!Number.isSafeInteger(candidateCount) || candidateCount < 1 || candidateCount > 512) {
    fail('decisionPointIdentity.candidateCount must be from 1 through 512', 'WPR_RUNTIME_DECISION_POINT_INVALID');
  }
  return Object.freeze({
    schema: R558_DECISION_POINT_SCHEMA,
    actorId: text(value.actorId, 'decisionPointIdentity.actorId'),
    side: text(value.side, 'decisionPointIdentity.side'),
    decisionCursor: Object.freeze(validateCursor(value.decisionCursor)),
    rootStateSha256: sha(value.rootStateSha256, 'decisionPointIdentity.rootStateSha256'),
    candidateSetSha256: sha(value.candidateSetSha256, 'decisionPointIdentity.candidateSetSha256'),
    candidateCount
  });
}
function validateFeatureProviderIdentity(identity, identitySha256, label = 'featureProviderIdentity') {
  exactKeys(identity, ['schema', 'id', 'version', 'configSha256', 'sourceSha256'], label);
  if (identity.schema !== R273_FEATURE_PROVIDER_IDENTITY_SCHEMA) {
    fail(label + ' schema is unsupported', 'WPR_RUNTIME_FEATURE_PROVIDER_INVALID');
  }
  const normalized = {
    schema: R273_FEATURE_PROVIDER_IDENTITY_SCHEMA,
    id: text(identity.id, label + '.id'),
    version: text(identity.version, label + '.version'),
    configSha256: sha(identity.configSha256, label + '.configSha256'),
    sourceSha256: sha(identity.sourceSha256, label + '.sourceSha256')
  };
  const expected = sha256Hex(normalized);
  if (sha(identitySha256, label + 'Sha256') !== expected) {
    fail(label + ' digest does not match its descriptor', 'WPR_RUNTIME_FEATURE_PROVIDER_DIGEST_MISMATCH');
  }
  return { identity: Object.freeze(normalized), identitySha256: expected };
}

// Verify a continuation receipt through the R824 same-process capability and
// return a stable WPR-facing projection. Only the verifier is consumed here;
// the producer/issuer is never returned or exposed by the WPR API.
function validateOwnPolicyIdentity(value, label = 'policyIdentity') {
  exactKeys(value, ['id', 'version', 'configSha256'], label);
  return Object.freeze({
    id: text(value.id, label + '.id'),
    version: text(value.version, label + '.version'),
    configSha256: sha(value.configSha256, label + '.configSha256')
  });
}
function validateOpponentPolicyIdentity(value, label = 'opponentPolicyIdentity') {
  return validateOwnPolicyIdentity(value, label);
}
function validateSimulatorIdentity(value, label = 'simulatorIdentity') {
  exactKeys(value, ['id', 'version', 'configSha256', 'sourceSha256'], label);
  return Object.freeze({
    id: text(value.id, label + '.id'),
    version: text(value.version, label + '.version'),
    configSha256: sha(value.configSha256, label + '.configSha256'),
    sourceSha256: sha(value.sourceSha256, label + '.sourceSha256')
  });
}
function validateWorldIdentity(value, label = 'worldIdentity') {
  exactKeys(value, [
    'worldId', 'worldStateSha256', 'evidenceClass', 'evidenceRef',
    'evidenceSha256', 'beliefProviderIdentity', 'knownnessSha256'
  ], label);
  if (!R558_WORLD_EVIDENCE_CLASSES.includes(value.evidenceClass)) {
    fail(label + '.evidenceClass is unsupported', 'WPR_RUNTIME_WORLD_EVIDENCE_INVALID');
  }
  exactKeys(value.beliefProviderIdentity, ['id', 'version', 'configSha256', 'sourceSha256'],
    label + '.beliefProviderIdentity');
  const beliefProviderIdentity = Object.freeze({
    id: text(value.beliefProviderIdentity.id, label + '.beliefProviderIdentity.id'),
    version: text(value.beliefProviderIdentity.version, label + '.beliefProviderIdentity.version'),
    configSha256: sha(value.beliefProviderIdentity.configSha256, label + '.beliefProviderIdentity.configSha256'),
    sourceSha256: sha(value.beliefProviderIdentity.sourceSha256, label + '.beliefProviderIdentity.sourceSha256')
  });
  return Object.freeze({
    worldId: text(value.worldId, label + '.worldId'),
    worldStateSha256: sha(value.worldStateSha256, label + '.worldStateSha256'),
    evidenceClass: value.evidenceClass,
    evidenceRef: text(value.evidenceRef, label + '.evidenceRef'),
    evidenceSha256: sha(value.evidenceSha256, label + '.evidenceSha256'),
    beliefProviderIdentity,
    knownnessSha256: sha(value.knownnessSha256, label + '.knownnessSha256')
  });
}
function validateWprTrainerOptions(value) {
  exactKeys(value, ['epochs', 'learningRate', 'lambda'], 'model.trainerOptions');
  if (!Number.isSafeInteger(value.epochs) || value.epochs < 1
      || !(typeof value.learningRate === 'number' && Number.isFinite(value.learningRate) && value.learningRate > 0)
      || !(typeof value.lambda === 'number' && Number.isFinite(value.lambda) && value.lambda >= 0)) {
    fail('model.trainerOptions are invalid', 'WPR_RUNTIME_MODEL_INVALID');
  }
  return { epochs: value.epochs, learningRate: value.learningRate, lambda: value.lambda };
}
function validateWprModel(model) {
  if (!isRecord(model) || model.kind !== 'engine_self_play_wpr' || ![6, 7].includes(model.version)) {
    fail('unsupported WPR model; feature-provider-bound version 6 or simulator-identity-bound version 7 is required',
      'WPR_RUNTIME_MODEL_VERSION_UNSUPPORTED');
  }
  const identityBound = model.version === 7;
  const hasSimulatorIdentity = Object.prototype.hasOwnProperty.call(model, 'simulatorIdentity')
    || Object.prototype.hasOwnProperty.call(model, 'simulatorIdentitySha256');
  let simulatorIdentity = null;
  let simulatorIdentitySha256 = null;
  if (identityBound) {
    simulatorIdentity = validateSimulatorIdentity(model.simulatorIdentity, 'model.simulatorIdentity');
    simulatorIdentitySha256 = sha(model.simulatorIdentitySha256, 'model.simulatorIdentitySha256');
    if (simulatorIdentity.version !== model.simulatorVersion
        || sha256Hex(simulatorIdentity) !== simulatorIdentitySha256) {
      fail('WPR v7 simulator identity version/digest differs from simulatorVersion or descriptor',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
    }
  } else if (hasSimulatorIdentity) {
    fail('WPR v6 cannot carry full simulator identity; use version 7',
      'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MISMATCH');
  }
  if (model.outcomeTarget !== WPR_MODEL_OUTCOME_TARGET || model.drawTreatment !== WPR_MODEL_DRAW_TREATMENT) {
    fail('WPR model outcome/draw contract is invalid', 'WPR_RUNTIME_MODEL_OUTCOME_CONTRACT_INVALID');
  }
  const counts = model.trainingOutcomeCounts;
  const countKeys = ['totalRollouts', 'decisiveRollouts', 'drawRollouts', 'policySideWins', 'opponentSideWins'];
  if (!isRecord(counts) || Object.keys(counts).sort().join('|') !== countKeys.slice().sort().join('|')
      || countKeys.some(key => !Number.isSafeInteger(counts[key]) || counts[key] < 0)
      || counts.totalRollouts !== model.trainingRolloutCount
      || counts.totalRollouts !== counts.decisiveRollouts + counts.drawRollouts
      || counts.decisiveRollouts !== counts.policySideWins + counts.opponentSideWins
      || counts.decisiveRollouts < 20 || counts.policySideWins < 1 || counts.opponentSideWins < 1) {
    fail('WPR model training outcome counts are inconsistent', 'WPR_RUNTIME_MODEL_OUTCOME_COUNTS_INVALID');
  }
  const policyIdentity = {
    id: text(model.policyId, 'model.policyId'),
    version: text(model.policyVersion, 'model.policyVersion'),
    configSha256: sha(model.policyConfigSha256, 'model.policyConfigSha256')
  };
  const simulatorVersion = text(model.simulatorVersion, 'model.simulatorVersion');
  const clusters = model.trainingInitialStateClusters;
  const hashes = model.trainingInitialStateHashes;
  if (!Array.isArray(clusters) || clusters.length < 5
      || !Number.isSafeInteger(model.trainingDecisiveInitialStateClusterCount)
      || model.trainingDecisiveInitialStateClusterCount < 5
      || model.trainingDecisiveInitialStateClusterCount > clusters.length
      || !Number.isSafeInteger(model.trainingDrawOnlyInitialStateClusterCount)
      || model.trainingDrawOnlyInitialStateClusterCount < 0
      || model.trainingDecisiveInitialStateClusterCount + model.trainingDrawOnlyInitialStateClusterCount !== clusters.length
      || !/^[a-f0-9]{64}$/i.test(model.trainingDecisiveInitialStateClustersSha256 || '')
      || clusters.some(value => typeof value !== 'string' || !value.trim())
      || hasDuplicateValues(clusters)
      || !Array.isArray(hashes) || hashes.length < 1
      || hashes.some(value => !/^[a-f0-9]{64}$/i.test(value))
      || hasDuplicateValues(hashes, value => value.toLowerCase())
      || !/^[a-f0-9]{64}$/i.test(model.trainingRowsSha256 || '')) {
    fail('WPR model training root/cluster provenance is invalid', 'WPR_RUNTIME_MODEL_PROVENANCE_INVALID');
  }
  const rootIdentities = model.trainingRootIdentities;
  const rootIdentitiesValid = rootIdentities === undefined || (
    Array.isArray(rootIdentities)
    && rootIdentities.length === hashes.length
    && rootIdentities.every(row => row && /^[a-f0-9]{64}$/i.test(row.initialStateSha256 || '')
      && typeof row.cluster === 'string' && row.cluster.length > 0 && clusters.includes(row.cluster))
    && !hasDuplicateValues(rootIdentities, row => row.initialStateSha256.toLowerCase())
    && same(rootIdentities.map(row => row.initialStateSha256.toLowerCase()),
      rootIdentities.map(row => row.initialStateSha256.toLowerCase()).sort())
    && same(rootIdentities.map(row => row.initialStateSha256.toLowerCase()),
      hashes.map(value => value.toLowerCase()).sort())
    && same(sortedUnique(rootIdentities.map(row => row.cluster)), clusters.slice().sort())
  );
  if (!rootIdentitiesValid) fail('WPR model root-to-cluster mapping is invalid', 'WPR_RUNTIME_MODEL_ROOT_IDENTITY_INVALID');
  if (!Array.isArray(model.featureNames) || !model.featureNames.length
      || model.featureNames.some(name => typeof name !== 'string' || !name.trim())
      || hasDuplicateValues(model.featureNames)
      || !Array.isArray(model.coefficients) || model.coefficients.length !== model.featureNames.length + 1
      || model.coefficients.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    fail('WPR model feature/coefficients are invalid', 'WPR_RUNTIME_MODEL_FEATURE_SCHEMA_INVALID');
  }
  const provider = validateFeatureProviderIdentity(
    model.rolloutFeatureProviderIdentity, model.rolloutFeatureProviderIdentitySha256, 'model.rolloutFeatureProviderIdentity'
  );
  const trainerOptions = Object.prototype.hasOwnProperty.call(model, 'trainerOptions')
    ? validateWprTrainerOptions(model.trainerOptions) : null;
  const core = {
    policyId: model.policyId,
    policyVersion: model.policyVersion,
    policyConfigSha256: model.policyConfigSha256,
    simulatorVersion,
    rolloutFeatureProviderIdentity: provider.identity,
    rolloutFeatureProviderIdentitySha256: provider.identitySha256,
    featureNames: model.featureNames,
    coefficients: model.coefficients,
    outcomeTarget: model.outcomeTarget,
    drawTreatment: model.drawTreatment,
    trainingOutcomeCounts: model.trainingOutcomeCounts,
    trainingDecisiveInitialStateClusterCount: model.trainingDecisiveInitialStateClusterCount,
    trainingDecisiveInitialStateClustersSha256: model.trainingDecisiveInitialStateClustersSha256,
    trainingDrawOnlyInitialStateClusterCount: model.trainingDrawOnlyInitialStateClusterCount,
    trainingRowsSha256: model.trainingRowsSha256,
    trainingInitialStateClusters: clusters,
    trainingInitialStateHashes: hashes,
    ...(rootIdentities ? { trainingRootIdentities: rootIdentities } : {}),
    ...(trainerOptions ? { trainerOptions } : {}),
    ...(identityBound ? { simulatorIdentity, simulatorIdentitySha256 } : {})
  };
  if (sha(model.modelSha256, 'model.modelSha256') !== sha256Hex(core)) {
    fail('WPR model digest does not match its training/provenance payload', 'WPR_RUNTIME_MODEL_DIGEST_MISMATCH');
  }
  return Object.freeze({
    modelVersion: model.version,
    modelSha256: model.modelSha256,
    trainingRowsSha256: model.trainingRowsSha256,
    policyIdentity: Object.freeze(policyIdentity),
    simulatorVersion,
    simulatorIdentity,
    simulatorIdentitySha256,
    identityBound,
    featureNames: Object.freeze(model.featureNames.slice()),
    trainingInitialStateClusters: Object.freeze(clusters.slice().sort()),
    trainingInitialStateHashes: Object.freeze(hashes.map(value => value.toLowerCase()).sort()),
    trainingRootIdentities: rootIdentities ? Object.freeze(rootIdentities.map(row => Object.freeze({ ...row }))) : null,
    trainerOptions: trainerOptions ? Object.freeze({ ...trainerOptions }) : null,
    featureProviderIdentity: provider.identity,
    featureProviderIdentitySha256: provider.identitySha256
  });
}
function validatePopulationContract(contract) {
  const identityBound = isRecord(contract) && contract.schema === R419_POPULATION_SCHEMA_V2;
  if (!isRecord(contract)
      || (!identityBound && contract.schema !== R419_POPULATION_SCHEMA)) {
    fail('R419 WPR population contract v1 or v2 is required', 'WPR_RUNTIME_POPULATION_CONTRACT_INVALID');
  }
  const populationId = text(contract.populationId, 'populationContract.populationId');
  const populations = [
    'engine_vs_defense_ai',
    'engine_plus_game_ai_teammates_vs_defense_ai',
    'engine_vs_engine'
  ];
  if (!populations.includes(populationId)) fail('WPR populationId is unsupported');
  if (!['1v1', '5v5'].includes(contract.matchMode)) fail('WPR population matchMode must be 1v1 or 5v5');
  if (contract.sourceKind !== 'engine_simulator' || contract.labelSource !== 'engine_terminal_outcome'
      || contract.seedProtocol !== 'deterministic_no_luck') {
    fail('WPR population source/label/seed contract is unsupported');
  }
  const policyIdentity = {
    id: text(contract.policyId, 'populationContract.policyId'),
    version: text(contract.policyVersion, 'populationContract.policyVersion'),
    configSha256: sha(contract.policyConfigSha256, 'populationContract.policyConfigSha256')
  };
  const simulatorVersion = text(contract.simulatorVersion, 'populationContract.simulatorVersion');
  let simulatorIdentity = null;
  let simulatorIdentitySha256 = null;
  if (identityBound) {
    simulatorIdentity = validateSimulatorIdentity(
      contract.simulatorIdentity, 'populationContract.simulatorIdentity'
    );
    simulatorIdentitySha256 = sha(contract.simulatorIdentitySha256,
      'populationContract.simulatorIdentitySha256');
    if (simulatorIdentity.version !== simulatorVersion
        || sha256Hex(simulatorIdentity) !== simulatorIdentitySha256) {
      fail('R419 v2 population simulator identity version/digest mismatch',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
    }
  } else if (Object.prototype.hasOwnProperty.call(contract, 'simulatorIdentity')
      || Object.prototype.hasOwnProperty.call(contract, 'simulatorIdentitySha256')) {
    fail('R419 v1 population cannot carry full simulator identity; use v2',
      'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MISMATCH');
  }
  const opponentPolicyIdentity = {
    id: text(contract.opponentPolicyId, 'populationContract.opponentPolicyId'),
    version: text(contract.opponentPolicyVersion, 'populationContract.opponentPolicyVersion'),
    configSha256: sha(contract.opponentPolicyConfigSha256, 'populationContract.opponentPolicyConfigSha256')
  };
  const teammatePolicyIdentity = {
    id: contract.teammatePolicyId == null ? null : text(contract.teammatePolicyId, 'populationContract.teammatePolicyId'),
    version: contract.teammatePolicyVersion == null ? null : text(contract.teammatePolicyVersion, 'populationContract.teammatePolicyVersion'),
    configSha256: contract.teammatePolicyConfigSha256 == null ? null : sha(contract.teammatePolicyConfigSha256, 'populationContract.teammatePolicyConfigSha256')
  };
  if ((teammatePolicyIdentity.id === null) !== (teammatePolicyIdentity.version === null)
      || (teammatePolicyIdentity.id === null) !== (teammatePolicyIdentity.configSha256 === null)) {
    fail('WPR teammate policy identity fields must be supplied together');
  }
  if (opponentPolicyIdentity.id === policyIdentity.id && populationId !== 'engine_vs_engine') {
    fail('WPR opponent policy must differ from the candidate policy outside Engine-vs-Engine');
  }
  const normalizeController = (value, label) => {
    exactKeys(value, ['engine', 'gameAi', 'player'], label);
    const result = {};
    const keys = ['engine', 'gameAi', 'player'];
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      if (!Number.isSafeInteger(value[key]) || value[key] < 0) fail(label + '.' + key + ' must be a nonnegative safe integer');
      result[key] = value[key];
    }
    return Object.freeze(result);
  };
  exactKeys(contract.controllerCounts, ['ally', 'enemy'], 'populationContract.controllerCounts');
  const controllerCounts = Object.freeze({
    ally: normalizeController(contract.controllerCounts.ally, 'populationContract.controllerCounts.ally'),
    enemy: normalizeController(contract.controllerCounts.enemy, 'populationContract.controllerCounts.enemy')
  });
  const expectedSlots = contract.matchMode === '1v1' ? 1 : 5;
  if (['ally', 'enemy'].some(side =>
    controllerCounts[side].engine + controllerCounts[side].gameAi + controllerCounts[side].player !== expectedSlots)) {
    fail('WPR controllerCounts do not match the declared match mode');
  }
  exactKeys(contract.startingAliveCounts, ['ally', 'enemy'], 'populationContract.startingAliveCounts');
  const startingAliveCounts = {};
  const startingSides = ['ally', 'enemy'];
  for (let index = 0; index < startingSides.length; index += 1) {
    const side = startingSides[index];
    const value = contract.startingAliveCounts[side];
    if (!Number.isSafeInteger(value) || value < 1 || value > expectedSlots) {
      fail('WPR startingAliveCounts.' + side + ' is outside the declared roster');
    }
    startingAliveCounts[side] = value;
  }
  const a = controllerCounts.ally, e = controllerCounts.enemy;
  if (populationId === 'engine_vs_defense_ai') {
    if (a.engine !== expectedSlots || a.gameAi !== 0 || a.player !== 0
        || e.engine !== 0 || e.gameAi !== expectedSlots || e.player !== 0
        || teammatePolicyIdentity.id !== null) fail('engine_vs_defense_ai population controller roles are invalid');
  } else if (populationId === 'engine_plus_game_ai_teammates_vs_defense_ai') {
    if (a.engine !== 1 || a.gameAi !== expectedSlots - 1 || a.player !== 0
        || e.engine !== 0 || e.gameAi !== expectedSlots || e.player !== 0
        || teammatePolicyIdentity.id === null) fail('hybrid Engine/game-AI population controller roles are invalid');
  } else if (populationId === 'engine_vs_engine') {
    if (a.engine < 1 || e.engine < 1 || a.gameAi || a.player || e.gameAi || e.player
        || teammatePolicyIdentity.id !== null) fail('engine_vs_engine population controller roles are invalid');
  }
  const normalized = Object.freeze({
    schema: identityBound ? R419_POPULATION_SCHEMA_V2 : R419_POPULATION_SCHEMA,
    populationId,
    matchMode: contract.matchMode,
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId: policyIdentity.id,
    policyVersion: policyIdentity.version,
    policyConfigSha256: policyIdentity.configSha256,
    simulatorVersion,
    ...(identityBound ? { simulatorIdentity, simulatorIdentitySha256 } : {}),
    opponentPolicyId: opponentPolicyIdentity.id,
    opponentPolicyVersion: opponentPolicyIdentity.version,
    opponentPolicyConfigSha256: opponentPolicyIdentity.configSha256,
    teammatePolicyId: teammatePolicyIdentity.id,
    teammatePolicyVersion: teammatePolicyIdentity.version,
    teammatePolicyConfigSha256: teammatePolicyIdentity.configSha256,
    controllerCounts,
    startingAliveCounts: Object.freeze(startingAliveCounts)
  });
  return {
    contract: normalized,
    sha256: sha256Hex(normalized),
    policyIdentity: Object.freeze(policyIdentity),
    opponentPolicyIdentity: Object.freeze(opponentPolicyIdentity),
    simulatorVersion,
    identityBound,
    simulatorIdentity,
    simulatorIdentitySha256
  };
}
function sigmoid(value) {
  if (value >= 0) {
    const exp = Math.exp(-value);
    return 1 / (1 + exp);
  }
  const exp = Math.exp(value);
  return exp / (1 + exp);
}
function probabilityLogit(value) {
  const p = Math.min(1 - 1e-6, Math.max(1e-6, value));
  return Math.log(p / (1 - p));
}
function validateCalibrationArtifact(calibration, modelIdentity) {
  if (!isRecord(calibration) || calibration.version !== 2
      || !['cluster_cross_fitted_platt', 'cluster_cross_fitted_isotonic', 'cluster_cross_fitted_identity_fallback'].includes(calibration.kind)) {
    fail('cross-fitted WPR calibration artifact is required', 'WPR_RUNTIME_CALIBRATION_INVALID');
  }
  const body = { ...calibration };
  delete body.calibrationSha256;
  if (sha(calibration.calibrationSha256, 'calibration.calibrationSha256') !== sha256Hex(body)) {
    fail('WPR calibration artifact digest mismatch', 'WPR_RUNTIME_CALIBRATION_DIGEST_MISMATCH');
  }
  if (!Array.isArray(calibration.trainingClusters) || calibration.trainingClusters.length < 2
      || calibration.trainingClusters.some(row => typeof row !== 'string' || !row.trim())
      || hasDuplicateValues(calibration.trainingClusters)
      || !Array.isArray(calibration.trainingInitialStateHashes) || calibration.trainingInitialStateHashes.length < 1
      || calibration.trainingInitialStateHashes.some(value => !/^[a-f0-9]{64}$/i.test(value))
      || !Array.isArray(calibration.trainingRootIdentities)
      || calibration.trainingRootIdentities.length !== calibration.trainingInitialStateHashes.length) {
    fail('WPR calibration training provenance is invalid', 'WPR_RUNTIME_CALIBRATION_PROVENANCE_INVALID');
  }
  const trainingRoots = calibration.trainingRootIdentities;
  if (trainingRoots.some(row => !isRecord(row) || !calibration.trainingClusters.includes(row.cluster)
      || !/^[a-f0-9]{64}$/i.test(row.initialStateSha256 || ''))
      || hasDuplicateValues(trainingRoots, row => row.initialStateSha256.toLowerCase())
      || !same(sortedUnique(trainingRoots.map(row => row.cluster)), calibration.trainingClusters.slice().sort())
      || !same(trainingRoots.map(row => row.initialStateSha256.toLowerCase()).sort(),
        calibration.trainingInitialStateHashes.map(value => value.toLowerCase()).sort())) {
    fail('WPR calibration training roots do not reconcile to clusters/hashes', 'WPR_RUNTIME_CALIBRATION_PROVENANCE_INVALID');
  }
  if (!same(calibration.trainingClusters.slice().sort(), modelIdentity.trainingInitialStateClusters)
      || !same(calibration.trainingInitialStateHashes.map(value => value.toLowerCase()).sort(),
        modelIdentity.trainingInitialStateHashes)
      || !same(trainingRoots, modelIdentity.trainingRootIdentities)) {
    fail('WPR calibration training roots differ from the model training population',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  const provider = validateFeatureProviderIdentity(
    calibration.rolloutFeatureProviderIdentity, calibration.rolloutFeatureProviderIdentitySha256,
    'calibration.rolloutFeatureProviderIdentity'
  );
  if (provider.identitySha256 !== modelIdentity.featureProviderIdentitySha256
      || !same(provider.identity, modelIdentity.featureProviderIdentity)) {
    fail('WPR calibration feature provider differs from the model', 'WPR_RUNTIME_FEATURE_PROVIDER_MISMATCH');
  }
  if (!Number.isSafeInteger(calibration.foldCount) || calibration.foldCount < 2 || calibration.foldCount > 5
      || !Number.isSafeInteger(calibration.outOfFoldCount) || calibration.outOfFoldCount < 20
      || !/^[a-f0-9]{64}$/i.test(calibration.outOfFoldSha256 || '')) {
    fail('WPR calibration out-of-fold provenance is invalid', 'WPR_RUNTIME_CALIBRATION_PROVENANCE_INVALID');
  }
  const binding = calibration.modelBinding;
  if (!isRecord(binding) || binding.schema !== R369_CALIBRATION_MODEL_BINDING_SCHEMA) {
    fail('WPR calibration model-binding artifact is missing', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  const bindingBody = { ...binding };
  delete bindingBody.bindingSha256;
  if (sha(binding.bindingSha256, 'calibration.modelBinding.bindingSha256') !== sha256Hex(bindingBody)) {
    fail('WPR calibration model-binding digest mismatch', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  const requiredBindingDigests = [
    'modelSha256', 'trainingRowsSha256', 'trainingRootIdentitiesSha256',
    'featureNamesSha256', 'trainerOptionsSha256', 'rolloutFeatureProviderIdentitySha256',
    'foldAssignmentsSha256'
  ];
  for (let index = 0; index < requiredBindingDigests.length; index += 1) {
    const key = requiredBindingDigests[index];
    sha(binding[key], 'calibration.modelBinding.' + key);
  }
  if (!Number.isInteger(binding.foldCount) || binding.foldCount !== calibration.foldCount
      || !Array.isArray(binding.trainingInitialStateClusters)
      || !Array.isArray(binding.trainingInitialStateHashes)
      || !Array.isArray(binding.trainingRootIdentities)
      || !Array.isArray(binding.featureNames)
      || !Array.isArray(binding.foldAssignments)
      || !isRecord(binding.policyIdentity)
      || !isRecord(binding.trainerOptions)
      || !isRecord(binding.evaluatorIdentity)
      || binding.simulatorVersion !== modelIdentity.simulatorVersion) {
    fail('WPR calibration model-binding metadata is invalid', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  const bindingPolicy = validateOwnPolicyIdentity(binding.policyIdentity, 'calibration.modelBinding.policyIdentity');
  if (!same(bindingPolicy, modelIdentity.policyIdentity)
      || binding.modelSha256 !== modelIdentity.modelSha256
      || binding.trainingRowsSha256 !== modelIdentity.trainingRowsSha256
      || !same(binding.featureNames, modelIdentity.featureNames)) {
    fail('WPR calibration model binding differs from the WPR weights/schema', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  const bindingProvider = validateFeatureProviderIdentity(
    binding.rolloutFeatureProviderIdentity, binding.rolloutFeatureProviderIdentitySha256,
    'calibration.modelBinding.rolloutFeatureProviderIdentity'
  );
  if (bindingProvider.identitySha256 !== modelIdentity.featureProviderIdentitySha256
      || !same(bindingProvider.identity, modelIdentity.featureProviderIdentity)
      || sha(binding.rolloutFeatureProviderIdentitySha256, 'calibration.modelBinding.rolloutFeatureProviderIdentitySha256')
        !== modelIdentity.featureProviderIdentitySha256) {
    fail('WPR calibration model binding feature provider differs from the model', 'WPR_RUNTIME_FEATURE_PROVIDER_MISMATCH');
  }
  if (sha(binding.trainingRootIdentitiesSha256, 'calibration.modelBinding.trainingRootIdentitiesSha256')
        !== sha256Hex(binding.trainingRootIdentities)
      || sha(binding.featureNamesSha256, 'calibration.modelBinding.featureNamesSha256')
        !== sha256Hex(binding.featureNames)
      || sha(binding.trainerOptionsSha256, 'calibration.modelBinding.trainerOptionsSha256')
        !== sha256Hex(binding.trainerOptions)
      || sha(binding.foldAssignmentsSha256, 'calibration.modelBinding.foldAssignmentsSha256')
        !== sha256Hex(binding.foldAssignments)) {
    fail('WPR calibration model-binding component digest mismatch', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  if (!same(binding.trainingInitialStateClusters.slice().sort(), modelIdentity.trainingInitialStateClusters)
      || !same(binding.trainingInitialStateHashes.map(value => value.toLowerCase()).sort(),
        modelIdentity.trainingInitialStateHashes)
      || !same(binding.trainingRootIdentities, modelIdentity.trainingRootIdentities)
      || (modelIdentity.trainerOptions && !same(binding.trainerOptions, modelIdentity.trainerOptions))) {
    fail('WPR calibration model-binding training provenance differs from the model',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  const evaluatorIdentity = binding.evaluatorIdentity;
  if (!isRecord(evaluatorIdentity)
      || evaluatorIdentity.schema !== 'veyra.r369.wpr_calibration_evaluator_identity.v2'
      || evaluatorIdentity.id !== 'engine_learning_pipeline.r369.cross_fitted_wpr_calibration'
      || evaluatorIdentity.version !== 2
      || !/^[a-f0-9]{64}$/i.test(evaluatorIdentity.implementationSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(evaluatorIdentity.identitySha256 || '')) {
    fail('WPR calibration evaluator implementation identity is invalid',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  if (!Array.isArray(binding.foldAssignments)
      || binding.foldAssignments.some(row => !isRecord(row)
        || !modelIdentity.trainingInitialStateClusters.includes(row.cluster)
        || !Number.isSafeInteger(row.foldIndex) || row.foldIndex < 0 || row.foldIndex >= binding.foldCount)
      || hasDuplicateValues(binding.foldAssignments, row => row.cluster)
      || binding.foldAssignments.length !== modelIdentity.trainingInitialStateClusters.length) {
    fail('WPR calibration fold assignments do not cover the exact training clusters',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  const modelBindingCore = { ...binding };
  delete modelBindingCore.bindingSha256;
  // The inner binding digest was checked above. The source training module separately
  // validates the R369 evaluator identity against its implementation manifest.
  if (binding.calibrationMethod !== (calibration.kind === 'cluster_cross_fitted_isotonic' ? 'isotonic' : 'platt')
      || !same(binding.trainingInitialStateClusters, calibration.trainingClusters)
      || !same(binding.trainingInitialStateHashes, calibration.trainingInitialStateHashes)
      || !same(binding.trainingRootIdentities, calibration.trainingRootIdentities)
      || !same(binding.featureNames, modelIdentity.featureNames)
      || !same(binding.rolloutFeatureProviderIdentity, modelIdentity.featureProviderIdentity)
      || !same(binding.foldAssignments, calibration.foldAssignments)) {
    fail('WPR calibration artifact differs from its bound training roots/features', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  if (calibration.kind === 'cluster_cross_fitted_platt') {
    if (!isRecord(calibration.coefficients)
        || !Number.isFinite(calibration.coefficients.intercept)
        || !Number.isFinite(calibration.coefficients.slope)
        || calibration.coefficients.slope < 0) {
      fail('WPR Platt calibration coefficients are invalid', 'WPR_RUNTIME_CALIBRATION_INVALID');
    }
  } else if (calibration.kind === 'cluster_cross_fitted_isotonic') {
    if (!Array.isArray(calibration.knots) || calibration.knots.length < 2
        || calibration.knots.some((row, index) => !isRecord(row)
          || !Number.isFinite(row.x) || !Number.isFinite(row.p) || row.p <= 0 || row.p >= 1
          || (index > 0 && !(calibration.knots[index - 1].x < row.x
            && calibration.knots[index - 1].p <= row.p)))) {
      fail('WPR isotonic calibration knots are invalid', 'WPR_RUNTIME_CALIBRATION_INVALID');
    }
  } else if (calibration.fallbackReason !== 'negative_platt_slope_would_reverse_raw_model_ranking') {
    fail('WPR calibration identity fallback reason is invalid', 'WPR_RUNTIME_CALIBRATION_INVALID');
  }
  return Object.freeze({
    kind: calibration.kind,
    version: calibration.version,
    calibrationSha256: calibration.calibrationSha256,
    outOfFoldCount: calibration.outOfFoldCount
  });
}
function verifyCalibrationBinding(binding, modelIdentity, domain) {
  const expectedSchema = domain.identityBound
    ? R419_CALIBRATION_BINDING_SCHEMA_V2 : R419_CALIBRATION_BINDING_SCHEMA;
  if (!isRecord(binding) || binding.schema !== expectedSchema) {
    fail('WPR calibration envelope version does not match its R419 population identity contract',
      'WPR_RUNTIME_CALIBRATION_BINDING_INVALID');
  }
  const calibrationIdentity = validateCalibrationArtifact(binding.calibration, modelIdentity);
  const clusters = sortedUnique(modelIdentity.trainingInitialStateClusters);
  if (binding.modelSha256 !== modelIdentity.modelSha256
      || binding.trainingRowsSha256 !== modelIdentity.trainingRowsSha256
      || binding.featureNamesSha256 !== sha256Hex(modelIdentity.featureNames)
      || binding.populationContractSha256 !== domain.sha256
      || (domain.identityBound && (
        !same(binding.simulatorIdentity, domain.simulatorIdentity)
        || binding.simulatorIdentitySha256 !== domain.simulatorIdentitySha256
        || binding.simulatorIdentitySha256 !== sha256Hex(binding.simulatorIdentity)
      ))
      || (!domain.identityBound && (
        Object.prototype.hasOwnProperty.call(binding, 'simulatorIdentity')
        || Object.prototype.hasOwnProperty.call(binding, 'simulatorIdentitySha256')
      ))
      || !same(binding.trainingInitialStateClusters, clusters)
      || binding.calibrationSha256 !== calibrationIdentity.calibrationSha256
      || !same(sortedUnique(binding.calibration.trainingClusters), clusters)) {
    fail('WPR calibration binding differs from its exact model/population/training roots',
      'WPR_RUNTIME_CALIBRATION_BINDING_MISMATCH');
  }
  const core = {
    schema: domain.identityBound
      ? R419_CALIBRATION_BINDING_SCHEMA_V2 : R419_CALIBRATION_BINDING_SCHEMA,
    modelSha256: binding.modelSha256,
    trainingRowsSha256: binding.trainingRowsSha256,
    featureNamesSha256: binding.featureNamesSha256,
    populationContractSha256: binding.populationContractSha256,
    trainingInitialStateClusters: binding.trainingInitialStateClusters,
    ...(domain.identityBound ? {
      simulatorIdentity: binding.simulatorIdentity,
      simulatorIdentitySha256: binding.simulatorIdentitySha256
    } : {}),
    calibrationSha256: binding.calibrationSha256
  };
  if (sha256Hex(core) !== sha(binding.bindingSha256, 'calibrationBinding.bindingSha256')) {
    fail('WPR calibration binding digest mismatch', 'WPR_RUNTIME_CALIBRATION_BINDING_DIGEST_MISMATCH');
  }
  return binding.calibration;
}
function verifyBoundWprModel(boundModel) {
  const identityBound = isRecord(boundModel) && boundModel.schema === R419_BOUND_MODEL_SCHEMA_V2;
  const expected = [
    'schema', 'modelSha256', 'trainingRowsSha256', 'populationContract',
    'populationContractSha256', 'trainingInitialStateClusters',
    'trainingInitialStateHashes'
  ];
  if (identityBound) {
    expected.push('simulatorIdentity', 'simulatorIdentitySha256');
  }
  expected.push('calibrationBindingSha256', 'calibrationBinding',
    'bindingSha256', 'model');
  exactKeys(boundModel, expected, 'boundWprModel');
  if (!isRecord(boundModel)
      || (!identityBound && boundModel.schema !== R419_BOUND_MODEL_SCHEMA)) {
    fail('R419 population-bound WPR envelope v1 or v2 is unsupported',
      'WPR_RUNTIME_POPULATION_BINDING_INVALID');
  }
  const modelIdentity = validateWprModel(boundModel.model);
  const domain = validatePopulationContract(boundModel.populationContract);
  if (boundModel.modelSha256 !== modelIdentity.modelSha256
      || boundModel.trainingRowsSha256 !== modelIdentity.trainingRowsSha256
      || modelIdentity.policyIdentity.id !== domain.policyIdentity.id
      || modelIdentity.policyIdentity.version !== domain.policyIdentity.version
      || modelIdentity.policyIdentity.configSha256 !== domain.policyIdentity.configSha256
      || modelIdentity.simulatorVersion !== domain.simulatorVersion
      || identityBound !== domain.identityBound
      || (identityBound && (
        !same(boundModel.simulatorIdentity, domain.simulatorIdentity)
        || boundModel.simulatorIdentitySha256 !== domain.simulatorIdentitySha256
        || !same(modelIdentity.simulatorIdentity, domain.simulatorIdentity)
        || modelIdentity.simulatorIdentitySha256 !== domain.simulatorIdentitySha256
      ))
      || (!identityBound && (
        modelIdentity.identityBound
        || Object.prototype.hasOwnProperty.call(boundModel, 'simulatorIdentity')
        || Object.prototype.hasOwnProperty.call(boundModel, 'simulatorIdentitySha256')
      ))
      || domain.sha256 !== sha(boundModel.populationContractSha256, 'populationContractSha256')
      || boundModel.calibrationBindingSha256 !== (boundModel.calibrationBinding?.bindingSha256 || null)) {
    fail('WPR model and population binding identities differ', 'WPR_RUNTIME_POPULATION_BINDING_MISMATCH');
  }
  const trainingClusters = sortedUnique(modelIdentity.trainingInitialStateClusters);
  const trainingHashes = sortedUnique(boundModel.model.trainingInitialStateHashes.map(value => value.toLowerCase()));
  if (!same(boundModel.trainingInitialStateClusters, trainingClusters)
      || !same(boundModel.trainingInitialStateHashes, trainingHashes)) {
    fail('WPR population binding training roots/clusters differ from the model', 'WPR_RUNTIME_POPULATION_BINDING_MISMATCH');
  }
  const calibration = boundModel.calibrationBinding == null
    ? null : verifyCalibrationBinding(boundModel.calibrationBinding, modelIdentity, domain);
  const core = {
    schema: identityBound ? R419_BOUND_MODEL_SCHEMA_V2 : R419_BOUND_MODEL_SCHEMA,
    modelSha256: boundModel.modelSha256,
    trainingRowsSha256: boundModel.trainingRowsSha256,
    populationContract: domain.contract,
    populationContractSha256: domain.sha256,
    trainingInitialStateClusters: trainingClusters,
    trainingInitialStateHashes: trainingHashes,
    ...(identityBound ? {
      simulatorIdentity: domain.simulatorIdentity,
      simulatorIdentitySha256: domain.simulatorIdentitySha256
    } : {}),
    calibrationBindingSha256: boundModel.calibrationBinding?.bindingSha256 || null
  };
  if (sha256Hex(core) !== sha(boundModel.bindingSha256, 'boundWprModel.bindingSha256')) {
    fail('WPR population-bound envelope digest mismatch', 'WPR_RUNTIME_POPULATION_BINDING_DIGEST_MISMATCH');
  }
  return { modelIdentity, domain, calibration };
}
function finiteVector(features, featureNames) {
  if (!isRecord(features)) fail('WPR feature provider must return a feature object', 'WPR_RUNTIME_FEATURE_SCHEMA_INVALID');
  const keys = Object.keys(features).sort();
  if (!same(keys, featureNames.slice().sort())) {
    fail('WPR runtime feature names differ from the exact trained schema', 'WPR_RUNTIME_FEATURE_SCHEMA_MISMATCH');
  }
  const vector = featureNames.map(name => {
    const value = features[name];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      fail('WPR feature ' + name + ' must be finite', 'WPR_RUNTIME_FEATURE_INVALID');
    }
    return value;
  });
  return vector;
}
function predictWprRaw(model, features, prevalidatedIdentity = null) {
  const identity = prevalidatedIdentity || validateWprModel(model);
  const vector = finiteVector(features, identity.featureNames);
  const score = vector.reduce((sum, value, index) => sum + value * model.coefficients[index + 1], model.coefficients[0]);
  const rawProbability = sigmoid(score);
  return Object.freeze({
    rawProbability,
    modelSha256: identity.modelSha256,
    policyIdentity: identity.policyIdentity,
    simulatorVersion: identity.simulatorVersion,
    ...(identity.identityBound ? {
      simulatorIdentity: identity.simulatorIdentity,
      simulatorIdentitySha256: identity.simulatorIdentitySha256
    } : {}),
    featureProviderIdentity: identity.featureProviderIdentity,
    featureProviderIdentitySha256: identity.featureProviderIdentitySha256,
    outcomeTarget: WPR_MODEL_OUTCOME_TARGET,
    drawTreatment: WPR_MODEL_DRAW_TREATMENT
  });
}
function applyWprCalibration(rawProbability, calibration) {
  const x = probabilityLogit(rawProbability);
  if (calibration.kind === 'cluster_cross_fitted_identity_fallback') return rawProbability;
  if (calibration.kind === 'cluster_cross_fitted_platt') {
    return sigmoid(calibration.coefficients.intercept + calibration.coefficients.slope * x);
  }
  if (calibration.kind === 'cluster_cross_fitted_isotonic') {
    const knots = calibration.knots;
    if (x <= knots[0].x) return knots[0].p;
    if (x >= knots[knots.length - 1].x) return knots[knots.length - 1].p;
    let right = 1;
    while (right < knots.length && knots[right].x < x) right++;
    const left = knots[right - 1], upper = knots[right];
    const span = upper.x - left.x;
    const fraction = span > 0 ? (x - left.x) / span : 0;
    return Math.min(1 - 1e-6, Math.max(1e-6, left.p + fraction * (upper.p - left.p)));
  }
  fail('unsupported WPR calibration kind', 'WPR_RUNTIME_CALIBRATION_INVALID');
}
function validateRuntimeContext(context, verifiedBinding) {
  exactKeys(context, [
    'schema', 'decisionPointIdentity', 'observationCursor', 'featureCutoff',
    'postDecisionOutcomeIncluded', 'populationContractSha256', 'matchMode',
    'controllerCounts', 'startingAliveCounts', 'opponentPolicyIdentity',
    'simulatorIdentity', 'worldIdentity'
  ], 'decisionContext');
  if (context.schema !== WPR_DECISION_CONTEXT_SCHEMA
      || context.featureCutoff !== 'pre_action_exclusive'
      || context.postDecisionOutcomeIncluded !== false) {
    fail('WPR runtime context must be exclusive pre-action and must exclude post-decision outcomes',
      'WPR_RUNTIME_DECISION_CUTOFF_INVALID');
  }
  const decisionPoint = validateDecisionPoint(context.decisionPointIdentity);
  const observedCursor = validateCursor(context.observationCursor, 'decisionContext.observationCursor');
  if (!same(observedCursor, decisionPoint.decisionCursor)) {
    fail('WPR feature observation cursor differs from its exclusive decision point',
      'WPR_RUNTIME_DECISION_CURSOR_MISMATCH');
  }
  const domain = verifiedBinding.domain;
  if (context.populationContractSha256 !== domain.sha256
      || context.matchMode !== domain.contract.matchMode
      || !same(context.controllerCounts, domain.contract.controllerCounts)
      || !same(context.startingAliveCounts, domain.contract.startingAliveCounts)) {
    fail('WPR runtime roster population differs from the model binding', 'WPR_RUNTIME_POPULATION_CONTEXT_MISMATCH');
  }
  const opponentPolicyIdentity = validateOpponentPolicyIdentity(context.opponentPolicyIdentity);
  if (!same(opponentPolicyIdentity, domain.opponentPolicyIdentity)) {
    fail('WPR runtime opponent policy differs from the population-bound training domain',
      'WPR_RUNTIME_OPPONENT_POLICY_MISMATCH');
  }
  const simulatorIdentity = validateSimulatorIdentity(context.simulatorIdentity);
  if (simulatorIdentity.version !== verifiedBinding.modelIdentity.simulatorVersion) {
    fail('WPR runtime simulator version differs from the trained model', 'WPR_RUNTIME_SIMULATOR_MISMATCH');
  }
  if (verifiedBinding.domain.identityBound
      && (!same(simulatorIdentity, verifiedBinding.domain.simulatorIdentity)
        || !same(simulatorIdentity, verifiedBinding.modelIdentity.simulatorIdentity)
        || sha256Hex(simulatorIdentity) !== verifiedBinding.modelIdentity.simulatorIdentitySha256)) {
    fail('WPR runtime full simulator identity differs from the R419 v2 model and population binding',
      'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
  }
  const worldIdentity = validateWorldIdentity(context.worldIdentity);
  return {
    decisionPoint,
    worldIdentity,
    opponentPolicyIdentity,
    simulatorIdentity
  };
}
function createPopulationBoundWprEvaluator({
  boundModel, featureProvider, featureProviderIdentity, featureProviderIdentitySha256, id
} = {}) {
  const immutableBoundModel = immutableSnapshot(boundModel);
  const verified = verifyBoundWprModel(immutableBoundModel);
  if (!verified.calibration) {
    fail('population-bound WPR inference requires a cross-fitted calibration binding',
      'WPR_RUNTIME_CALIBRATION_MISSING');
  }
  if (typeof featureProvider !== 'function') {
    fail('population-bound WPR inference requires a featureProvider function',
      'WPR_RUNTIME_FEATURE_PROVIDER_MISSING');
  }
  const runtimeProvider = validateFeatureProviderIdentity(
    featureProviderIdentity, featureProviderIdentitySha256, 'runtime.featureProviderIdentity'
  );
  if (runtimeProvider.identitySha256 !== verified.modelIdentity.featureProviderIdentitySha256
      || !same(runtimeProvider.identity, verified.modelIdentity.featureProviderIdentity)) {
    fail('runtime WPR feature provider differs from the trained model provider',
      'WPR_RUNTIME_FEATURE_PROVIDER_MISMATCH');
  }
  const evaluatorId = text(id || ('r419-' + verified.domain.contract.populationId + '-' + verified.modelIdentity.policyIdentity.version),
    'evaluatorId');

  function validateObservationContext(observation, context) {
    const safeObservation = immutableSnapshot(observation);
    const safeContext = immutableSnapshot(context);
    const normalizedContext = validateRuntimeContext(safeContext, verified);
    if (!isRecord(safeObservation)
        || !same(safeObservation.worldIdentity, normalizedContext.worldIdentity)
        || !same(safeObservation.decisionPointIdentity, normalizedContext.decisionPoint)) {
      fail('WPR feature observation must carry the exact declared world and exclusive decision-point identity',
        'WPR_RUNTIME_OBSERVATION_PROVENANCE_MISMATCH');
    }
    return { safeObservation, safeContext, normalizedContext };
  }

  function prepareFeatureVector(observation, featureContext) {
    const safeObservation = immutableSnapshot(observation);
    const safeFeatureContext = immutableSnapshot(featureContext);
    if (!isRecord(safeObservation) || !isRecord(safeFeatureContext)) {
      fail('WPR feature observation/context must be plain objects',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    const providerOutput = featureProvider(safeObservation, safeFeatureContext);
    const features = immutableSnapshot(providerOutput);
    if (!isRecord(features)) {
      fail('WPR feature provider must return a plain numeric feature object',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    const prepared = Object.freeze({
      observation: safeObservation,
      features,
      featureProviderImplementation: featureProvider,
      featureProviderIdentitySha256: runtimeProvider.identitySha256
    });
    PREPARED_WPR_FEATURE_VECTORS.add(prepared);
    return prepared;
  }

  function predictionFromPrepared(prepared, observation, context) {
    if (!PREPARED_WPR_FEATURE_VECTORS.has(prepared)
        || prepared.featureProviderImplementation !== featureProvider
        || prepared.featureProviderIdentitySha256 !== runtimeProvider.identitySha256) {
      fail('WPR inference requires a feature vector prepared by this exact bound provider implementation',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    const input = validateObservationContext(observation, context);
    if (!same(prepared.observation.worldIdentity, input.normalizedContext.worldIdentity)
        || !same(prepared.observation.decisionPointIdentity, input.normalizedContext.decisionPoint)) {
      fail('prepared WPR features are bound to a different world or decision point',
        'WPR_RUNTIME_OBSERVATION_PROVENANCE_MISMATCH');
    }
    const raw = predictWprRaw(immutableBoundModel.model, prepared.features, verified.modelIdentity);
    const probability = applyWprCalibration(raw.rawProbability, verified.calibration);
    if (!(probability >= 0 && probability <= 1) || !Number.isFinite(probability)) {
      fail('calibrated WPR probability is outside [0,1]', 'WPR_RUNTIME_CALIBRATION_OUTPUT_INVALID');
    }
    return Object.freeze({
      schema: 'veyra.wpr.conditional_prediction.r558.v1',
      probability,
      rawProbability: raw.rawProbability,
      calibrationKind: verified.calibration.kind,
      calibrationSha256: verified.calibration.calibrationSha256,
      modelSha256: verified.modelIdentity.modelSha256,
      policyIdentity: verified.modelIdentity.policyIdentity,
      opponentPolicyIdentity: input.normalizedContext.opponentPolicyIdentity,
      populationContractSha256: verified.domain.sha256,
      populationId: verified.domain.contract.populationId,
      matchMode: verified.domain.contract.matchMode,
      simulatorIdentity: input.normalizedContext.simulatorIdentity,
      ...(verified.modelIdentity.identityBound ? {
        simulatorIdentitySha256: verified.modelIdentity.simulatorIdentitySha256
      } : {}),
      simulatorVersion: verified.modelIdentity.simulatorVersion,
      featureProviderIdentity: runtimeProvider.identity,
      featureProviderIdentitySha256: runtimeProvider.identitySha256,
      decisionPointIdentity: input.normalizedContext.decisionPoint,
      worldIdentity: input.normalizedContext.worldIdentity,
      outcomeTarget: WPR_MODEL_OUTCOME_TARGET,
      drawTreatment: WPR_MODEL_DRAW_TREATMENT,
      forecast: 'terminal_match_outcome_from_exclusive_pre_action_state',
      qualification: 'conditional_population_bound_prediction_not_a_model_qualification_or_live_winrate'
    });
  }

  return Object.freeze({
    schema: 'veyra.wpr.population_bound_runtime_evaluator.r558.v1',
    id: evaluatorId,
    populationId: verified.domain.contract.populationId,
    matchMode: verified.domain.contract.matchMode,
    populationContractSha256: verified.domain.sha256,
    modelSha256: verified.modelIdentity.modelSha256,
    calibrationSha256: verified.calibration.calibrationSha256,
    policyIdentity: verified.modelIdentity.policyIdentity,
    opponentPolicyIdentity: verified.domain.opponentPolicyIdentity,
    simulatorVersion: verified.modelIdentity.simulatorVersion,
    featureProviderIdentity: runtimeProvider.identity,
    // Used by the projection consumer to extract one immutable feature vector
    // per world observation, then reuse it across all opponent-policy models.
    extractFeatures(observation, featureContext) {
      return prepareFeatureVector(observation, featureContext);
    },
    evaluateWithPreparedFeatures(prepared, observation, context) {
      return predictionFromPrepared(prepared, observation, context);
    },
    evaluate(observation, context) {
      const input = validateObservationContext(observation, context);
      const prepared = prepareFeatureVector(input.safeObservation, input.safeContext);
      return predictionFromPrepared(prepared, input.safeObservation, input.safeContext);
    }
  });
}
function validateBeliefProviderIdentity(identity, label = 'beliefProviderIdentity') {
  exactKeys(identity, ['id', 'version', 'configSha256', 'sourceSha256'], label);
  return Object.freeze({
    id: text(identity.id, label + '.id'),
    version: text(identity.version, label + '.version'),
    configSha256: sha(identity.configSha256, label + '.configSha256'),
    sourceSha256: sha(identity.sourceSha256, label + '.sourceSha256')
  });
}

/**
 * Run the population-bound WPR models directly over #823's maintained
 * decision-time world projection. The callback remains the exact R273-trained
 * feature provider; this adapter only validates source/world/cutoff identity
 * and schedules one prediction for every supplied world x opponent-policy.
 *
 * R419 v6 binds only simulatorVersion; R419 v7 binds the complete simulator
 * descriptor. All opponent-policy bundles in one matrix must use the same
 * binding generation. For v7, compare the exact trained descriptor before
 * invoking the shared feature provider, not only later during cell scoring.
 */
function prepareWprBeliefProjectionModels({
  modelBundles, simulatorIdentity, maxWorldPolicyCells = MAX_WPR_WORLD_CELLS
} = {}) {
  if (!Array.isArray(modelBundles) || modelBundles.length < 2 || modelBundles.length > 8) {
    fail('modelBundles must contain from 2 through 8 opponent-policy-bound WPR models',
      'WPR_RUNTIME_POLICY_WORKLOAD_EXCEEDED');
  }
  if (!Number.isSafeInteger(maxWorldPolicyCells)
      || maxWorldPolicyCells < 1 || maxWorldPolicyCells > MAX_WPR_WORLD_CELLS) {
    fail('maxWorldPolicyCells must be an integer from 1 through 256',
      'WPR_RUNTIME_WORLD_WORKLOAD_EXCEEDED');
  }
  const simulator = validateSimulatorIdentity(simulatorIdentity, 'beliefProjection.simulatorIdentity');
  const policyKeys = new Set();
  const bundles = [];
  let commonOwnPolicy = null;
  let commonPopulation = null;
  let commonFeatureProvider = null;
  let commonFeatureProviderImplementation = null;
  let commonFeatureNames = null;
  let commonModelVersion = null;
  for (let index = 0; index < modelBundles.length; index++) {
    const bundle = modelBundles[index];
    exactKeys(bundle, [
      'id', 'boundModel', 'featureProvider',
      'featureProviderIdentity', 'featureProviderIdentitySha256'
    ], 'modelBundles[' + index + ']');
    const bundleId = text(bundle.id, 'modelBundles[' + index + '].id');
    if (bundles.some(row => row.id === bundleId)) {
      fail('modelBundles contains a duplicate bundle id', 'WPR_RUNTIME_MODEL_BUNDLE_DUPLICATE');
    }
    const verified = verifyBoundWprModel(bundle.boundModel);
    if (!verified.calibration) {
      fail('every opponent policy requires an R419-bound cross-fitted WPR calibration',
        'WPR_RUNTIME_CALIBRATION_MISSING');
    }
    if (verified.modelIdentity.simulatorVersion !== simulator.version) {
      fail('runtime simulator version differs from the R419-trained WPR model version',
        'WPR_RUNTIME_SIMULATOR_MISMATCH');
    }
    const modelVersion = verified.modelIdentity.modelVersion;
    if (commonModelVersion !== null && commonModelVersion !== modelVersion) {
      fail('opponent-policy WPR models must share one simulator-identity binding generation',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MIXED');
    }
    commonModelVersion = modelVersion;
    if (verified.modelIdentity.identityBound
        && (!same(simulator, verified.modelIdentity.simulatorIdentity)
          || !same(simulator, verified.domain.simulatorIdentity)
          || sha256Hex(simulator) !== verified.modelIdentity.simulatorIdentitySha256)) {
      fail('runtime simulator full identity differs from the simulator-identity-bound WPR training model',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
    }
    if (typeof bundle.featureProvider !== 'function') {
      fail('every model bundle must use a featureProvider function',
        'WPR_RUNTIME_FEATURE_PROVIDER_MISSING');
    }
    if (commonFeatureProviderImplementation
        && bundle.featureProvider !== commonFeatureProviderImplementation) {
      fail('all opponent-policy WPR models must use one exact runtime feature-provider implementation',
        'WPR_RUNTIME_FEATURE_PROVIDER_IMPLEMENTATION_MIXED');
    }
    commonFeatureProviderImplementation = bundle.featureProvider;
    const modelFeatureNames = verified.modelIdentity.featureNames;
    if (commonFeatureNames && !same(commonFeatureNames, modelFeatureNames)) {
      fail('all opponent-policy WPR models must share one exact feature-name schema',
        'WPR_RUNTIME_FEATURE_SCHEMA_MIXED');
    }
    commonFeatureNames = modelFeatureNames;
    const evaluator = createPopulationBoundWprEvaluator({
      boundModel: bundle.boundModel,
      featureProvider: bundle.featureProvider,
      featureProviderIdentity: bundle.featureProviderIdentity,
      featureProviderIdentitySha256: bundle.featureProviderIdentitySha256,
      id: bundleId
    });
    const opponentPolicyIdentity = verified.domain.opponentPolicyIdentity;
    const policyKey = stable(opponentPolicyIdentity);
    if (policyKeys.has(policyKey)) {
      fail('modelBundles must contain one distinct R419-bound model for each opponent policy',
        'WPR_RUNTIME_POLICY_DUPLICATE');
    }
    policyKeys.add(policyKey);
    const ownPolicy = verified.modelIdentity.policyIdentity;
    if (commonOwnPolicy && !same(commonOwnPolicy, ownPolicy)) {
      fail('all belief-projection WPR models must bind the same controlled policy',
        'WPR_RUNTIME_POLICY_MIXED');
    }
    commonOwnPolicy = ownPolicy;
    const population = {
      populationId: verified.domain.contract.populationId,
      matchMode: verified.domain.contract.matchMode,
      sourceKind: verified.domain.contract.sourceKind,
      labelSource: verified.domain.contract.labelSource,
      seedProtocol: verified.domain.contract.seedProtocol,
      controllerCounts: verified.domain.contract.controllerCounts,
      startingAliveCounts: verified.domain.contract.startingAliveCounts,
      teammatePolicyIdentity: {
        id: verified.domain.contract.teammatePolicyId,
        version: verified.domain.contract.teammatePolicyVersion,
        configSha256: verified.domain.contract.teammatePolicyConfigSha256
      }
    };
    if (commonPopulation && !same(commonPopulation, population)) {
      fail('opponent-policy WPR models must share one R419 population/mode/controller domain',
        'WPR_RUNTIME_POPULATION_MIXED');
    }
    commonPopulation = population;
    const providerIdentity = verified.modelIdentity.featureProviderIdentity;
    if (commonFeatureProvider && !same(commonFeatureProvider, providerIdentity)) {
      fail('all opponent-policy WPR models must use the same trained feature provider',
        'WPR_RUNTIME_FEATURE_PROVIDER_MIXED');
    }
    commonFeatureProvider = providerIdentity;
    bundles.push({
      id: bundleId,
      evaluator,
      domain: verified.domain,
      opponentPolicyIdentity
    });
  }

  const featureContext = Object.freeze({
    populationId: commonPopulation.populationId,
    matchMode: commonPopulation.matchMode,
    sourceKind: commonPopulation.sourceKind,
    labelSource: commonPopulation.labelSource,
    seedProtocol: commonPopulation.seedProtocol,
    controllerCounts: commonPopulation.controllerCounts,
    startingAliveCounts: commonPopulation.startingAliveCounts,
    teammatePolicyIdentity: commonPopulation.teammatePolicyIdentity
  });
  return Object.freeze({
    simulator,
    maxWorldPolicyCells,
    bundles: Object.freeze(bundles.map(bundle => Object.freeze(bundle))),
    commonOwnPolicy,
    commonPopulation: Object.freeze(commonPopulation),
    commonFeatureProvider,
    commonFeatureProviderImplementation,
    commonFeatureNames,
    commonModelVersion,
    featureContext
  });
}

function evaluateWprBeliefProjectionWithPrepared(featureProjection, prepared) {
  featureProjection = immutableSnapshot(featureProjection);
  if (!isRecord(featureProjection)
      || featureProjection.schema !== R558_BELIEF_FEATURE_PROJECTION_SCHEMA
      || featureProjection.decisionPointReady !== true
      || featureProjection.wprReady !== true) {
    fail('a decision-point-ready #823 R558 feature projection is required',
      'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY');
  }
  const point = validateDecisionPoint(featureProjection.decisionPointIdentity);
  const cursor = validateCursor(featureProjection.decisionCursor, 'beliefProjection.decisionCursor');
  if (!same(cursor, point.decisionCursor)
      || sha(featureProjection.decisionCursorSha256, 'beliefProjection.decisionCursorSha256')
        !== sha256Hex(cursor)) {
    fail('belief projection cursor does not reproduce the exact R558 decision point',
      'WPR_RUNTIME_DECISION_CURSOR_MISMATCH');
  }
  const beliefProviderIdentity = validateBeliefProviderIdentity(
    featureProjection.provider, 'beliefProjection.provider'
  );
  if (!Array.isArray(featureProjection.worldObservations)
      || featureProjection.worldObservations.length < 1
      || featureProjection.worldObservations.length > 32) {
    fail('belief projection must contain from 1 through 32 explicit state worlds',
      'WPR_RUNTIME_WORLD_WORKLOAD_EXCEEDED');
  }
  const coverage = featureProjection.coverage;
  if (!isRecord(coverage)
      || !Number.isSafeInteger(coverage.worldCount) || coverage.worldCount < 1
      || !Number.isSafeInteger(coverage.theoreticalWorldCount)
      || coverage.theoreticalWorldCount < coverage.worldCount
      || !Number.isSafeInteger(coverage.worldsOmitted) || coverage.worldsOmitted < 0
      || coverage.worldsOmitted !== coverage.theoreticalWorldCount - coverage.worldCount
      || typeof coverage.worldsComplete !== 'boolean'
      || typeof coverage.worldEnumerationStatus !== 'string' || !coverage.worldEnumerationStatus.trim()
      || coverage.worldCount !== featureProjection.worldObservations.length
      || (coverage.worldsComplete
        && (coverage.worldCount !== coverage.theoreticalWorldCount || coverage.worldsOmitted !== 0))
      || (!coverage.worldsComplete
        && coverage.worldCount === coverage.theoreticalWorldCount && coverage.worldsOmitted === 0)) {
    fail('belief projection world coverage metadata is incomplete or inconsistent',
      'WPR_RUNTIME_BELIEF_WORLD_COVERAGE_INVALID');
  }
  const { simulator, maxWorldPolicyCells, bundles } = prepared;
  const expectedCellCount = featureProjection.worldObservations.length * bundles.length;
  if (expectedCellCount > maxWorldPolicyCells || expectedCellCount > MAX_WPR_WORLD_CELLS) {
    fail('complete belief-world x opponent-policy grid exceeds the declared WPR inference budget; no cells were truncated',
      'WPR_RUNTIME_WORLD_WORKLOAD_EXCEEDED');
  }

  const worldRows = [];
  const worldIds = new Set();
  for (let index = 0; index < featureProjection.worldObservations.length; index++) {
    const observation = featureProjection.worldObservations[index];
    exactKeys(observation, [
      'schema', 'worldIdentity', 'decisionPointIdentity', 'observationCursor',
      'featureCutoff', 'postDecisionOutcomeIncluded', 'knownnessMap',
      'knownnessSha256', 'features'
    ], 'beliefProjection.worldObservations[' + index + ']');
    if (observation.schema !== R558_BELIEF_WORLD_OBSERVATION_SCHEMA
        || observation.featureCutoff !== 'pre_action_exclusive'
        || observation.postDecisionOutcomeIncluded !== false) {
      fail('belief world observation is not an exclusive pre-action R558 observation',
        'WPR_RUNTIME_DECISION_CUTOFF_INVALID');
    }
    const worldIdentity = validateWorldIdentity(
      observation.worldIdentity, 'beliefProjection.worldObservations[' + index + '].worldIdentity'
    );
    if (worldIds.has(worldIdentity.worldId)) {
      fail('belief projection contains duplicate world identities', 'WPR_RUNTIME_WORLD_GRID_INVALID');
    }
    worldIds.add(worldIdentity.worldId);
    const observationPoint = validateDecisionPoint(observation.decisionPointIdentity);
    const observationCursor = validateCursor(
      observation.observationCursor, 'beliefProjection.worldObservations[' + index + '].observationCursor'
    );
    if (!same(observationPoint, point) || !same(observationCursor, cursor)) {
      fail('belief world observation differs from the exact R558 decision point/cursor',
        'WPR_RUNTIME_DECISION_POINT_MISMATCH');
    }
    if (!same(worldIdentity.beliefProviderIdentity, beliefProviderIdentity)) {
      fail('world identity does not match the top-level #823 belief provider',
        'WPR_RUNTIME_BELIEF_PROVIDER_MISMATCH');
    }
    if (!isRecord(observation.knownnessMap)
        || sha(observation.knownnessSha256, 'worldObservation.knownnessSha256')
          !== sha256Hex(observation.knownnessMap)
        || worldIdentity.knownnessSha256 !== observation.knownnessSha256.toLowerCase()) {
      fail('world knownness map digest does not match the R558 world identity',
        'WPR_RUNTIME_KNOWNNESS_DIGEST_MISMATCH');
    }
    if (!Array.isArray(observation.features)
        || observation.features.some(row => !isRecord(row)
          || typeof row.field !== 'string' || !row.field.trim())) {
      fail('world feature projection must contain typed feature rows',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    const decisionEligibleFeatures = observation.features.filter(row =>
      !(/^exchange(?:_|\\.)/.test(row.field) || row.temporalScope === 'this_exchange_only'));
    const excludedExchangeFeatureRowCount = observation.features.length - decisionEligibleFeatures.length;
    const sanitizedObservation = immutableSnapshot({
      ...observation,
      features: decisionEligibleFeatures
    });
    worldRows.push({ observation: sanitizedObservation, worldIdentity, excludedExchangeFeatureRowCount });
  }


  const predictions = [];
  for (let worldIndex = 0; worldIndex < worldRows.length; worldIndex += 1) {
    const worldRow = worldRows[worldIndex];
    const observation = worldRow.observation;
    const worldIdentity = worldRow.worldIdentity;
    // The provider implementation and identity are identical for every model,
    // so extract one immutable feature vector per state world and reuse it
    // across opponent-policy-specific model weights/calibration.
    const preparedFeatures = bundles[0].evaluator.extractFeatures(
      observation, prepared.featureContext
    );
    for (let bundleIndex = 0; bundleIndex < bundles.length; bundleIndex += 1) {
      const bundle = bundles[bundleIndex];
      const contract = bundle.domain.contract;
      const prediction = bundle.evaluator.evaluateWithPreparedFeatures(preparedFeatures, observation, {
        schema: WPR_DECISION_CONTEXT_SCHEMA,
        decisionPointIdentity: point,
        observationCursor: cursor,
        featureCutoff: 'pre_action_exclusive',
        postDecisionOutcomeIncluded: false,
        populationContractSha256: bundle.domain.sha256,
        matchMode: contract.matchMode,
        controllerCounts: contract.controllerCounts,
        startingAliveCounts: contract.startingAliveCounts,
        opponentPolicyIdentity: bundle.opponentPolicyIdentity,
        simulatorIdentity: simulator,
        worldIdentity
      });
      predictions.push({
        worldId: worldIdentity.worldId,
        opponentPolicyIdentity: bundle.opponentPolicyIdentity,
        prediction
      });
    }
  }
  const matrix = evaluateWprConditionalWorldMatrix({
    decisionPointIdentity: point,
    stateWorlds: worldRows.map(row => row.worldIdentity),
    opponentPolicies: bundles.map(row => row.opponentPolicyIdentity),
    predictions
  });
  // Complete evaluation over the emitted worlds is independent from whether
  // the upstream belief provider enumerated its entire theoretical state space.
  const worldPolicyGridComplete = matrix.completedCellCount === matrix.expectedCellCount;
  const worldInventoryComplete = coverage.worldsComplete === true
    && coverage.worldCount === coverage.theoreticalWorldCount
    && coverage.worldsOmitted === 0;
  return Object.freeze({
    ...matrix,
    worldPolicyGridComplete,
    beliefProviderIdentity,
    worldInventory: Object.freeze({
      status: coverage.worldEnumerationStatus,
      generatedWorldCount: coverage.worldCount,
      theoreticalWorldCount: coverage.theoreticalWorldCount,
      omittedWorldCount: coverage.worldsOmitted,
      complete: worldInventoryComplete,
      likelihoodsAssigned: false
    }),
    decisionEligibility: Object.freeze({
      eventCursorBindingsAccepted: false,
      exchangeScopedFeatureRowsExcluded: worldRows.reduce(
        (sum, row) => sum + row.excludedExchangeFeatureRowCount, 0
      ),
      exchangeScopedFeatureRowsIncludedInPredictions: false
    }),
    simulatorTrainingBinding: Object.freeze({
      modelVersion: prepared.commonModelVersion,
      trainingBoundField: prepared.commonModelVersion === 7 ? 'simulatorIdentity' : 'simulatorVersion',
      // v6 binds only the simulator version to training; v7 compares and
      // binds the complete simulator descriptor and digest.
      runtimeDescriptorFieldsCompared: Object.freeze(
        prepared.commonModelVersion === 7
          ? ['id', 'version', 'configSha256', 'sourceSha256']
          : ['version']
      ),
      exactSimulatorSourceIdentityBoundToTraining: prepared.commonModelVersion === 7,
      ...(prepared.commonModelVersion === 7
        ? { simulatorIdentitySha256: sha256Hex(simulator) }
        : {})
    }),
    qualification: prepared.commonModelVersion === 7
      ? 'not_qualified_without_independent_wpr_match_quality_validation'
      : 'not_qualified_without_source_bound_simulator_training_identity_and_independent_wpr_match_quality_validation'
  });
}


function createWprBeliefProjectionEvaluator({
  modelBundles, simulatorIdentity, maxWorldPolicyCells = MAX_WPR_WORLD_CELLS
} = {}) {
  const prepared = prepareWprBeliefProjectionModels({
    modelBundles, simulatorIdentity, maxWorldPolicyCells
  });
  return Object.freeze({
    schema: 'veyra.wpr.population_bound_world_evaluator_session.r558.v1',
    modelBundleCount: prepared.bundles.length,
    simulatorIdentity: prepared.simulator,
    maxWorldPolicyCells: prepared.maxWorldPolicyCells,
    evaluate(featureProjection) {
      return evaluateWprBeliefProjectionWithPrepared(featureProjection, prepared);
    }
  });
}

function evaluateWprBeliefProjection({
  featureProjection, modelBundles, simulatorIdentity, maxWorldPolicyCells = MAX_WPR_WORLD_CELLS
} = {}) {
  return createWprBeliefProjectionEvaluator({
    modelBundles, simulatorIdentity, maxWorldPolicyCells
  }).evaluate(featureProjection);
}


function evaluateWprConditionalWorldMatrix({ decisionPointIdentity, stateWorlds, opponentPolicies, predictions } = {}) {
  const decisionPoint = validateDecisionPoint(decisionPointIdentity);
  if (!Array.isArray(stateWorlds) || stateWorlds.length < 1 || stateWorlds.length > 32) {
    fail('stateWorlds must contain from 1 through 32 explicitly enumerated states');
  }
  if (!Array.isArray(opponentPolicies) || opponentPolicies.length < 1 || opponentPolicies.length > 8) {
    fail('opponentPolicies must contain from 1 through 8 frozen policies');
  }
  if (!Array.isArray(predictions)) fail('predictions must be an array');
  const worlds = stateWorlds.map((row, index) => validateWorldIdentity(row, 'stateWorlds[' + index + ']'));
  const worldIds = worlds.map(row => row.worldId);
  if (hasDuplicateValues(worldIds)) fail('stateWorlds contains duplicate worldId values');
  const policies = opponentPolicies.map((row, index) => validateOpponentPolicyIdentity(row, 'opponentPolicies[' + index + ']'));
  const policyKeys = policies.map(row => stable(row));
  if (hasDuplicateValues(policyKeys)) fail('opponentPolicies contains duplicate frozen identities');
  const expectedCellCount = worlds.length * policies.length;
  if (expectedCellCount > MAX_WPR_WORLD_CELLS || predictions.length !== expectedCellCount) {
    fail('WPR prediction grid must exactly cover every enumerated state-world × opponent-policy cell',
      'WPR_RUNTIME_WORLD_GRID_INCOMPLETE');
  }
  const worldById = new Map();
  for (let index = 0; index < worlds.length; index += 1) {
    const world = worlds[index];
    worldById.set(world.worldId, world);
  }
  const policyByKey = new Map();
  for (let index = 0; index < policies.length; index += 1) {
    const policy = policies[index];
    policyByKey.set(stable(policy), policy);
  }
  const seen = new Set();
  let ownPolicyIdentity = null;
  let simulatorIdentity = null;
  let providerIdentity = null;
  let minimumProbability = Infinity;
  let maximumProbability = -Infinity;
  const perWorld = new Map();
  for (let index = 0; index < worlds.length; index += 1) {
    const world = worlds[index];
    perWorld.set(world.worldId, {
      worldId: world.worldId, minProbability: Infinity, maxProbability: -Infinity, cellCount: 0
    });
  }
  const normalized = predictions.map((row, index) => {
    exactKeys(row, ['worldId', 'opponentPolicyIdentity', 'prediction'], 'predictions[' + index + ']');
    const world = worldById.get(text(row.worldId, 'predictions[' + index + '].worldId'));
    const opponent = validateOpponentPolicyIdentity(row.opponentPolicyIdentity,
      'predictions[' + index + '].opponentPolicyIdentity');
    if (!world) fail('WPR prediction refers to a world outside the declared inventory',
      'WPR_RUNTIME_WORLD_GRID_INVALID');
    const policyKey = stable(opponent);
    if (!policyByKey.has(policyKey)) fail('WPR prediction refers to an undeclared opponent policy',
      'WPR_RUNTIME_WORLD_GRID_INVALID');
    const cellKey = world.worldId + '::' + policyKey;
    if (seen.has(cellKey)) fail('WPR prediction grid contains a duplicate cell', 'WPR_RUNTIME_WORLD_GRID_INVALID');
    seen.add(cellKey);
    const prediction = row.prediction;
    if (!isRecord(prediction) || prediction.schema !== 'veyra.wpr.conditional_prediction.r558.v1') {
      fail('WPR conditional prediction schema is unsupported', 'WPR_RUNTIME_PREDICTION_INVALID');
    }
    if (!same(prediction.worldIdentity, world)
        || !same(prediction.opponentPolicyIdentity, opponent)
        || !same(prediction.decisionPointIdentity, decisionPoint)) {
      fail('WPR prediction provenance differs from its declared decision/world/policy cell',
        'WPR_RUNTIME_PREDICTION_PROVENANCE_MISMATCH');
    }
    const probability = finite(prediction.probability, 'prediction.probability');
    const rawProbability = finite(prediction.rawProbability, 'prediction.rawProbability');
    if (probability < 0 || probability > 1 || rawProbability < 0 || rawProbability > 1
        || !/^[a-f0-9]{64}$/i.test(prediction.modelSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(prediction.calibrationSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(prediction.populationContractSha256 || '')) {
      fail('WPR prediction values or model/calibration identities are invalid',
        'WPR_RUNTIME_PREDICTION_INVALID');
    }
    const own = validateOwnPolicyIdentity(prediction.policyIdentity, 'prediction.policyIdentity');
    const simulator = validateSimulatorIdentity(prediction.simulatorIdentity, 'prediction.simulatorIdentity');
    const provider = validateFeatureProviderIdentity(
      prediction.featureProviderIdentity, prediction.featureProviderIdentitySha256,
      'prediction.featureProviderIdentity'
    );
    if (prediction.outcomeTarget !== WPR_MODEL_OUTCOME_TARGET
        || prediction.drawTreatment !== WPR_MODEL_DRAW_TREATMENT
        || prediction.forecast !== 'terminal_match_outcome_from_exclusive_pre_action_state') {
      fail('WPR prediction outcome/forecast semantics are unsupported', 'WPR_RUNTIME_PREDICTION_INVALID');
    }
    if (ownPolicyIdentity && !same(ownPolicyIdentity, own)) {
      fail('WPR conditional worlds mix the controlled policy identity', 'WPR_RUNTIME_POLICY_MIXED');
    }
    if (simulatorIdentity && !same(simulatorIdentity, simulator)) {
      fail('WPR conditional worlds mix simulator identities', 'WPR_RUNTIME_SIMULATOR_MIXED');
    }
    if (providerIdentity && !same(providerIdentity, provider.identity)) {
      fail('WPR conditional worlds mix feature-provider identities', 'WPR_RUNTIME_FEATURE_PROVIDER_MIXED');
    }
    ownPolicyIdentity = own;
    simulatorIdentity = simulator;
    providerIdentity = provider.identity;
    minimumProbability = Math.min(minimumProbability, probability);
    maximumProbability = Math.max(maximumProbability, probability);
    const worldSummary = perWorld.get(world.worldId);
    worldSummary.minProbability = Math.min(worldSummary.minProbability, probability);
    worldSummary.maxProbability = Math.max(worldSummary.maxProbability, probability);
    worldSummary.cellCount++;
    return Object.freeze({
      worldId: world.worldId,
      opponentPolicyIdentity: opponent,
      probability,
      rawProbability,
      modelSha256: prediction.modelSha256,
      calibrationSha256: prediction.calibrationSha256,
      populationContractSha256: prediction.populationContractSha256
    });
  });
  if (seen.size !== expectedCellCount) fail('WPR prediction grid is missing one or more declared cells',
    'WPR_RUNTIME_WORLD_GRID_INCOMPLETE');
  const perWorldSummary = new Array(worlds.length);
  for (let index = 0; index < worlds.length; index += 1) {
    const world = worlds[index];
    const row = perWorld.get(world.worldId);
    if (row.cellCount !== policies.length) fail('WPR state world lacks a complete opponent-policy comparison',
      'WPR_RUNTIME_WORLD_GRID_INCOMPLETE');
    perWorldSummary[index] = Object.freeze({
      worldId: row.worldId, minProbability: row.minProbability,
      maxProbability: row.maxProbability, cellCount: row.cellCount
    });
  }
  Object.freeze(perWorldSummary);
  return Object.freeze({
    schema: WPR_CONDITIONAL_WORLD_MATRIX_SCHEMA,
    status: 'complete_conditional_world_matrix',
    decisionPointIdentity: decisionPoint,
    ownPolicyIdentity,
    simulatorIdentity,
    featureProviderIdentity: providerIdentity,
    stateWorldCount: worlds.length,
    opponentPolicyCount: policies.length,
    expectedCellCount,
    completedCellCount: normalized.length,
    probabilitiesAssigned: false,
    worldLikelihoodsAssigned: false,
    weightedProbability: null,
    aggregation: 'unweighted_conditional_min_max_over_enumerated_state_worlds_and_opponent_policies',
    probabilityRange: Object.freeze({ min: minimumProbability, max: maximumProbability }),
    perWorld: Object.freeze(perWorldSummary),
    predictions: Object.freeze(normalized),
    liveSubmissionAuthorized: false,
    qualification: 'not_qualified_without_independent_source_bound_wpr_evaluation_and_integrated_match_quality_validation'
  });
}

module.exports = Object.freeze({
  WPR_MODEL_OUTCOME_TARGET,
  WPR_MODEL_DRAW_TREATMENT,
  WPR_DECISION_CONTEXT_SCHEMA,
  WPR_CONDITIONAL_WORLD_MATRIX_SCHEMA,
  R419_POPULATION_SCHEMA,
  R419_POPULATION_SCHEMA_V2,
  R419_BOUND_MODEL_SCHEMA,
  R419_BOUND_MODEL_SCHEMA_V2,
  R419_CALIBRATION_BINDING_SCHEMA,
  R419_CALIBRATION_BINDING_SCHEMA_V2,
  validateWprModel,
  validatePopulationContract,
  verifyBoundWprModel,
  immutableSnapshot,
  finiteVector,
  predictWprRaw,
  applyWprCalibration,
  createPopulationBoundWprEvaluator,
  createWprBeliefProjectionEvaluator,
  evaluateWprConditionalWorldMatrix,
  evaluateWprBeliefProjection
});
