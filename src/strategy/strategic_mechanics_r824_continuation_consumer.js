'use strict';

// Runs the maintained R824 actor-state × response-policy rollout grid inside
// each mechanics world, then delegates candidate union/presence handling to
// LiveHypothesis. This module never creates a live action or assigns scenario
// likelihoods. R824 supplies the exact terminal and same-actor continuation
// receipts for every scored root candidate.
const LiveHypothesis = __require('src/strategy/live_hypothesis_decision.js');
const Ensemble = __require('src/strategy/opponent_policy_ensemble.js');
const Runner = __require('src/strategy/strategic_counterfactual_runner.js');

const R824_INTRINSICS = Object.freeze({
  objectPrototype: Object.prototype,
  arrayPrototype: Array.prototype,
  objectCreate: Object.create,
  objectDefineProperty: Object.defineProperty,
  objectFreeze: Object.freeze,
  objectGetPrototypeOf: Object.getPrototypeOf,
  objectGetOwnPropertyDescriptor: Object.getOwnPropertyDescriptor,
  objectGetOwnPropertyDescriptors: Object.getOwnPropertyDescriptors,
  objectKeys: Object.keys,
  objectEntries: Object.entries,
  objectAssign: Object.assign,
  objectFromEntries: Object.fromEntries,
  objectGetOwnPropertySymbols: Object.getOwnPropertySymbols,
  objectHasOwnProperty: Object.prototype.hasOwnProperty,
  reflectOwnKeys: Reflect.ownKeys,
  reflectApply: Reflect.apply,
  reflectDeleteProperty: Reflect.deleteProperty,
  arrayIsArray: Array.isArray,
  arrayFrom: Array.from,
  number: Number,
  numberIsFinite: Number.isFinite,
  numberIsSafeInteger: Number.isSafeInteger,
  numberIsInteger: Number.isInteger,
  numberParseInt: Number.parseInt,
  numberParseFloat: Number.parseFloat,
  string: String,
  stringTrim: String.prototype.trim,
  stringToLowerCase: String.prototype.toLowerCase,
  stringIncludes: String.prototype.includes,
  stringLocaleCompare: String.prototype.localeCompare,
  mathMin: Math.min,
  mathMax: Math.max,
  mathRound: Math.round,
  jsonStringify: JSON.stringify,
  regexpTest: RegExp.prototype.test,
  regexpExec: RegExp.prototype.exec,
  setConstructor: Set,
  setAdd: Set.prototype.add,
  setHas: Set.prototype.has,
  mapConstructor: Map,
  mapGet: Map.prototype.get,
  mapHas: Map.prototype.has,
  mapSet: Map.prototype.set
});

const R824_GUARDED_INTRINSIC_SLOTS = [
  [Object, 'create'],
  [Object, 'defineProperty'],
  [Object, 'freeze'],
  [Object, 'getPrototypeOf'],
  [Object, 'getOwnPropertyDescriptor'],
  [Object, 'getOwnPropertyDescriptors'],
  [Object, 'keys'],
  [Object, 'entries'],
  [Object, 'values'],
  [Object, 'assign'],
  [Object, 'fromEntries'],
  [Object, 'getOwnPropertySymbols'],
  [Object, 'hasOwn'],
  [Object.prototype, 'hasOwnProperty'],
  [Reflect, 'ownKeys'],
  [Reflect, 'apply'],
  [Reflect, 'deleteProperty'],
  [Array, 'isArray'],
  [Array, 'from'],
  [Array.prototype, Symbol.iterator],
  [Array.prototype, 'splice'],
  [Array.prototype, 'reverse'],
  [Array.prototype, 'fill'],
  [Array.prototype, 'flat'],
  [Array.prototype, 'at'],
  [Array.prototype, 'entries'],
  [Array.prototype, 'push'],
  [Array.prototype, 'pop'],
  [Array.prototype, 'shift'],
  [Array.prototype, 'unshift'],
  [Array.prototype, 'map'],
  [Array.prototype, 'filter'],
  [Array.prototype, 'some'],
  [Array.prototype, 'every'],
  [Array.prototype, 'includes'],
  [Array.prototype, 'indexOf'],
  [Array.prototype, 'slice'],
  [Array.prototype, 'sort'],
  [Array.prototype, 'join'],
  [Array.prototype, 'concat'],
  [Array.prototype, 'reduce'],
  [Array.prototype, 'forEach'],
  [Array.prototype, 'find'],
  [Array.prototype, 'findIndex'],
  [Array.prototype, 'flatMap'],
  [Number, 'isFinite'],
  [Number, 'isSafeInteger'],
  [Number, 'isInteger'],
  [Number, 'parseInt'],
  [Number, 'parseFloat'],
  [String.prototype, 'trim'],
  [String.prototype, 'toLowerCase'],
  [String.prototype, 'includes'],
  [String.prototype, 'slice'],
  [String.prototype, 'startsWith'],
  [String.prototype, 'localeCompare'],
  [RegExp.prototype, 'test'],
  [RegExp.prototype, 'exec'],
  [Math, 'min'],
  [Math, 'max'],
  [Math, 'round'],
  [Function.prototype, 'call'],
  [Set.prototype, 'add'],
  [Set.prototype, 'has'],
  [Set.prototype, 'size'],
  [Set.prototype, 'values'],
  [Set.prototype, 'entries'],
  [Set.prototype, Symbol.iterator],
  [Map.prototype, 'get'],
  [Map.prototype, 'has'],
  [Map.prototype, 'set'],
  [Map.prototype, 'size'],
  [Map.prototype, 'values'],
  [Map.prototype, 'entries'],
  [Map.prototype, Symbol.iterator],
  [JSON, 'stringify']
];
const R824_GUARDED_INTRINSIC_DESCRIPTORS = [];
for (let index = 0; index < R824_GUARDED_INTRINSIC_SLOTS.length; index += 1) {
  const slot = R824_GUARDED_INTRINSIC_SLOTS[index];
  R824_GUARDED_INTRINSIC_DESCRIPTORS[index] =
    R824_INTRINSICS.objectGetOwnPropertyDescriptor(slot[0], slot[1]);
}
const R824_ARRAY_PROTOTYPE_BASE_KEYS =
  R824_INTRINSICS.reflectOwnKeys(R824_INTRINSICS.arrayPrototype);
const R824_ARRAY_PROTOTYPE_BASE_DESCRIPTORS = [];
for (let index = 0; index < R824_ARRAY_PROTOTYPE_BASE_KEYS.length; index += 1) {
  R824_ARRAY_PROTOTYPE_BASE_DESCRIPTORS[index] =
    R824_INTRINSICS.objectGetOwnPropertyDescriptor(
      R824_INTRINSICS.arrayPrototype, R824_ARRAY_PROTOTYPE_BASE_KEYS[index]
    );
}

const R824_GUARDED_GLOBAL_BINDINGS = [
  ['Object', Object],
  ['Reflect', Reflect],
  ['Array', Array],
  ['Number', Number],
  ['String', String],
  ['Set', Set],
  ['Map', Map],
  ['Math', Math],
  ['JSON', JSON],
  ['RegExp', RegExp]
];
const R824_GUARDED_GLOBAL_DESCRIPTORS = [];
for (let index = 0; index < R824_GUARDED_GLOBAL_BINDINGS.length; index += 1) {
  const binding = R824_GUARDED_GLOBAL_BINDINGS[index];
  R824_GUARDED_GLOBAL_DESCRIPTORS[index] =
    R824_INTRINSICS.objectGetOwnPropertyDescriptor(globalThis, binding[0]);
}
let R824_ACTIVE_INTRINSIC_GUARD = null;

function r824DescriptorsEqual(current, expected) {
  if (!current || !expected) return current === expected;
  return current.value === expected.value
    && current.get === expected.get
    && current.set === expected.set
    && current.enumerable === expected.enumerable
    && current.configurable === expected.configurable
    && current.writable === expected.writable;
}

function r824CreateIntrinsicGuardState() {
  const savedSlots = [];
  const changedSlots = [];
  const savedGlobals = [];
  const changedGlobals = [];
  for (let index = 0; index < R824_GUARDED_INTRINSIC_SLOTS.length; index += 1) {
    r824Define(savedSlots, String(index), null);
    r824Define(changedSlots, String(index), false);
  }
  for (let index = 0; index < R824_GUARDED_GLOBAL_BINDINGS.length; index += 1) {
    r824Define(savedGlobals, String(index), null);
    r824Define(changedGlobals, String(index), false);
  }
  return {
    savedSlots,
    changedSlots,
    savedGlobals,
    changedGlobals,
    arrayPrototypeOverlayKeys: [],
    arrayPrototypeOverlayDescriptors: R824_INTRINSICS.objectCreate(null)
  };
}

function r824RestoreDescriptor(target, key, descriptor) {
  if (descriptor) {
    R824_INTRINSICS.objectDefineProperty(target, key, descriptor);
  } else {
    R824_INTRINSICS.reflectDeleteProperty(target, key);
  }
}

function r824ArrayPrototypeBaselineIndex(key) {
  for (let index = 0; index < R824_ARRAY_PROTOTYPE_BASE_KEYS.length; index += 1) {
    if (R824_ARRAY_PROTOTYPE_BASE_KEYS[index] === key) return index;
  }
  return -1;
}

function r824RecordArrayPrototypeOverride(state, key, descriptor) {
  if (!r824HasOwn(state.arrayPrototypeOverlayDescriptors, key)) {
    r824ArrayAppend(state.arrayPrototypeOverlayKeys, key);
  }
  R824_INTRINSICS.objectDefineProperty(
    state.arrayPrototypeOverlayDescriptors,
    key,
    { configurable: true, enumerable: true, writable: true, value: descriptor }
  );
}

function r824QuarantineArrayPrototype(state) {
  const currentKeys = R824_INTRINSICS.reflectOwnKeys(R824_INTRINSICS.arrayPrototype);
  for (let index = 0; index < R824_ARRAY_PROTOTYPE_BASE_KEYS.length; index += 1) {
    const key = R824_ARRAY_PROTOTYPE_BASE_KEYS[index];
    let currentDescriptor = null;
    for (let currentIndex = 0; currentIndex < currentKeys.length; currentIndex += 1) {
      if (currentKeys[currentIndex] === key) {
        currentDescriptor = R824_INTRINSICS.objectGetOwnPropertyDescriptor(
          R824_INTRINSICS.arrayPrototype, key
        );
        break;
      }
    }
    const baselineDescriptor = R824_ARRAY_PROTOTYPE_BASE_DESCRIPTORS[index];
    if (!r824DescriptorsEqual(currentDescriptor, baselineDescriptor)) {
      r824RecordArrayPrototypeOverride(state, key, currentDescriptor);
      try {
        r824RestoreDescriptor(R824_INTRINSICS.arrayPrototype, key, baselineDescriptor);
      } catch (_error) {
        throw new TypeError('caller changed Array.prototype with a non-restorable property descriptor');
      }
    }
  }
  for (let index = 0; index < currentKeys.length; index += 1) {
    const key = currentKeys[index];
    if (r824ArrayPrototypeBaselineIndex(key) >= 0) continue;
    const descriptor = R824_INTRINSICS.objectGetOwnPropertyDescriptor(
      R824_INTRINSICS.arrayPrototype, key
    );
    r824RecordArrayPrototypeOverride(state, key, descriptor);
    try {
      r824RestoreDescriptor(R824_INTRINSICS.arrayPrototype, key, null);
    } catch (_error) {
      throw new TypeError('caller added a non-restorable Array.prototype property');
    }
  }
}

function r824QuarantineChangedIntrinsics() {
  const state = R824_ACTIVE_INTRINSIC_GUARD;
  if (!state) return;
  for (let index = 0; index < R824_GUARDED_INTRINSIC_SLOTS.length; index += 1) {
    const slot = R824_GUARDED_INTRINSIC_SLOTS[index];
    const current = R824_INTRINSICS.objectGetOwnPropertyDescriptor(slot[0], slot[1]);
    if (!r824DescriptorsEqual(current, R824_GUARDED_INTRINSIC_DESCRIPTORS[index])) {
      r824Define(state.savedSlots, R824_INTRINSICS.string(index), current);
      r824Define(state.changedSlots, R824_INTRINSICS.string(index), true);
      r824RestoreDescriptor(slot[0], slot[1], R824_GUARDED_INTRINSIC_DESCRIPTORS[index]);
    }
  }
  for (let index = 0; index < R824_GUARDED_GLOBAL_BINDINGS.length; index += 1) {
    const binding = R824_GUARDED_GLOBAL_BINDINGS[index];
    const current = R824_INTRINSICS.objectGetOwnPropertyDescriptor(globalThis, binding[0]);
    if (!r824DescriptorsEqual(current, R824_GUARDED_GLOBAL_DESCRIPTORS[index])
        || !current || current.value !== binding[1]) {
      r824Define(state.savedGlobals, R824_INTRINSICS.string(index), current);
      r824Define(state.changedGlobals, R824_INTRINSICS.string(index), true);
      r824RestoreDescriptor(globalThis, binding[0], R824_GUARDED_GLOBAL_DESCRIPTORS[index]);
    }
  }
  r824QuarantineArrayPrototype(state);
}

function r824RestoreCallerIntrinsicState(state) {
  for (let index = 0; index < R824_GUARDED_INTRINSIC_SLOTS.length; index += 1) {
    if (!state.changedSlots[index]) continue;
    const slot = R824_GUARDED_INTRINSIC_SLOTS[index];
    r824RestoreDescriptor(slot[0], slot[1], state.savedSlots[index]);
  }
  for (let index = 0; index < R824_GUARDED_GLOBAL_BINDINGS.length; index += 1) {
    if (!state.changedGlobals[index]) continue;
    const binding = R824_GUARDED_GLOBAL_BINDINGS[index];
    r824RestoreDescriptor(globalThis, binding[0], state.savedGlobals[index]);
  }
  for (let index = 0; index < state.arrayPrototypeOverlayKeys.length; index += 1) {
    const key = state.arrayPrototypeOverlayKeys[index];
    const descriptor = state.arrayPrototypeOverlayDescriptors[key];
    r824RestoreDescriptor(R824_INTRINSICS.arrayPrototype, key, descriptor);
  }
}

function r824Apply(fn, receiver, args) {
  return R824_INTRINSICS.reflectApply(fn, receiver, args);
}

function r824HasOwn(value, key) {
  return r824Apply(R824_INTRINSICS.objectHasOwnProperty, value, [key]);
}

function r824Define(object, key, value) {
  R824_INTRINSICS.objectDefineProperty(object, key, {
    configurable: true,
    enumerable: true,
    writable: true,
    value
  });
  return object;
}

function r824ArrayAppend(array, value) {
  r824Define(array, R824_INTRINSICS.string(array.length), value);
  return array;
}

function r824ArrayIncludes(array, expected) {
  for (let index = 0; index < array.length; index += 1) {
    if (array[index] === expected) return true;
  }
  return false;
}

function r824ArrayMap(array, mapper) {
  const output = [];
  for (let index = 0; index < array.length; index += 1) {
    r824ArrayAppend(output, mapper(array[index], index));
  }
  return output;
}

function r824ArraySlice(array) {
  const output = [];
  for (let index = 0; index < array.length; index += 1) {
    r824ArrayAppend(output, array[index]);
  }
  return output;
}

function r824StringTrim(value) {
  return r824Apply(R824_INTRINSICS.stringTrim, value, []);
}

function r824StringLower(value) {
  return r824Apply(R824_INTRINSICS.stringToLowerCase, value, []);
}

function r824StringIncludes(value, search) {
  return r824Apply(R824_INTRINSICS.stringIncludes, value, [search]);
}

function r824RegexTest(expression, value) {
  return r824Apply(R824_INTRINSICS.regexpTest, expression, [value]);
}

function r824MakeSet(values = []) {
  const output = new R824_INTRINSICS.setConstructor();
  for (let index = 0; index < values.length; index += 1) {
    r824Apply(R824_INTRINSICS.setAdd, output, [values[index]]);
  }
  return output;
}

function r824SetHas(set, value) {
  return r824Apply(R824_INTRINSICS.setHas, set, [value]);
}

function r824SetAdd(set, value) {
  r824Apply(R824_INTRINSICS.setAdd, set, [value]);
  return set;
}

function r824MakeMap() {
  return new R824_INTRINSICS.mapConstructor();
}

function r824MapGet(map, key) {
  return r824Apply(R824_INTRINSICS.mapGet, map, [key]);
}

function r824MapSet(map, key, value) {
  r824Apply(R824_INTRINSICS.mapSet, map, [key, value]);
  return map;
}

function r824SnapshotOwnDescriptors(value, label, maximumKeys) {
  let keys;
  try {
    keys = R824_INTRINSICS.reflectOwnKeys(value);
  } catch (_error) {
    r824QuarantineChangedIntrinsics();
    throw new TypeError(label + ' descriptors must be safely readable');
  }
  r824QuarantineChangedIntrinsics();
  if (!R824_INTRINSICS.arrayIsArray(keys) || keys.length > maximumKeys) {
    throw new TypeError(label + ' exceeds its bounded own-property limit');
  }
  const descriptors = R824_INTRINSICS.objectCreate(null);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    let descriptor;
    try {
      descriptor = R824_INTRINSICS.objectGetOwnPropertyDescriptor(value, key);
    } catch (_error) {
      r824QuarantineChangedIntrinsics();
      throw new TypeError(label + ' descriptors must be safely readable');
    }
    r824QuarantineChangedIntrinsics();
    if (descriptor) r824Define(descriptors, key, descriptor);
  }
  return { keys, descriptors };
}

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
  'enableCellResultCache',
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
  'rolloutOptions'
]);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function ownDataRecord(value, label, allowedKeys = null, requiredKeys = []) {
  if (!value || typeof value !== 'object' || R824_INTRINSICS.arrayIsArray(value)) {
    throw new TypeError(label + ' must be a plain own-data record');
  }
  let prototype;
  try {
    prototype = R824_INTRINSICS.objectGetPrototypeOf(value);
  } catch (_error) {
    r824QuarantineChangedIntrinsics();
    throw new TypeError(label + ' descriptors must be safely readable');
  }
  r824QuarantineChangedIntrinsics();
  if (prototype !== R824_INTRINSICS.objectPrototype && prototype !== null) {
    throw new TypeError(label + ' must not inherit configuration values');
  }
  const snapshot = r824SnapshotOwnDescriptors(value, label, 256);
  const descriptors = snapshot.descriptors;
  const output = R824_INTRINSICS.objectCreate(null);
  for (let index = 0; index < snapshot.keys.length; index += 1) {
    const key = snapshot.keys[index];
    if (typeof key !== 'string') throw new TypeError(label + ' cannot contain symbol keys');
    if (allowedKeys && !r824SetHas(allowedKeys, key)) {
      fail('STRATEGIC_R824_ROLLOUT_OPTION_UNSUPPORTED',
        label + ' contains unsupported field: ' + key);
    }
    const descriptor = descriptors[key];
    if (!descriptor || !r824HasOwn(descriptor, 'value')
        || descriptor.enumerable !== true) {
      throw new TypeError(label + '.' + key + ' must be an enumerable own-data property');
    }
    r824Define(output, key, descriptor.value);
  }
  for (let index = 0; index < requiredKeys.length; index += 1) {
    const key = requiredKeys[index];
    if (!r824HasOwn(output, key)) {
      throw new TypeError(label + '.' + key + ' is required');
    }
  }
  return output;
}function denseArray(value, label, minimumLength = 0) {
  let isArray;
  let prototype;
  try {
    isArray = R824_INTRINSICS.arrayIsArray(value);
    prototype = R824_INTRINSICS.objectGetPrototypeOf(value);
  } catch (_error) {
    r824QuarantineChangedIntrinsics();
    throw new TypeError(label + ' could not be safely inspected');
  }
  r824QuarantineChangedIntrinsics();
  if (!isArray || prototype !== R824_INTRINSICS.arrayPrototype) {
    throw new TypeError(label + ' must be an ordinary dense array');
  }
  const snapshot = r824SnapshotOwnDescriptors(value, label, 10001);
  const descriptors = snapshot.descriptors;
  const lengthDescriptor = descriptors.length;
  if (!lengthDescriptor || !r824HasOwn(lengthDescriptor, 'value')) {
    throw new TypeError(label + ' must be an ordinary dense array');
  }
  const length = lengthDescriptor.value;
  if (!R824_INTRINSICS.numberIsSafeInteger(length) || length < minimumLength
      || length > 10000 || snapshot.keys.length !== length + 1) {
    throw new TypeError(label + ' must be a dense array with at least ' + minimumLength + ' entries');
  }
  for (let keyIndex = 0; keyIndex < snapshot.keys.length; keyIndex += 1) {
    const key = snapshot.keys[keyIndex];
    if (typeof key !== 'string' || (key !== 'length'
        && (!r824RegexTest(/^(?:0|[1-9]\d*)$/, key) || R824_INTRINSICS.number(key) >= length))) {
      throw new TypeError(label + ' must be a dense array with at least ' + minimumLength + ' entries');
    }
  }
  const output = [];
  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors[R824_INTRINSICS.string(index)];
    if (!descriptor || descriptor.enumerable !== true || !r824HasOwn(descriptor, 'value')) {
      throw new TypeError(label + '[' + index + '] must be an enumerable own-data element');
    }
    r824ArrayAppend(output, descriptor.value);
  }
  return output;
}function identityRecord(value, label, fields) {
  const identity = ownDataRecord(value, label, r824MakeSet(fields), fields);
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (typeof identity[field] !== 'string' || !r824StringTrim(identity[field])) {
      throw new TypeError(label + '.' + field + ' must be a nonempty string');
    }
  }
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (r824StringIncludes(r824StringLower(field), 'sha256')
        && !r824RegexTest(/^[a-f0-9]{64}$/i, identity[field])) {
      throw new TypeError(label + '.' + field + ' must be a SHA-256 digest');
    }
  }
  return R824_INTRINSICS.objectFreeze({ ...identity });
}function normalizeCursor(value) {
  const fields = ['turnNo', 'actionIndex', 'eventOrder'];
  const cursor = ownDataRecord(value, 'decisionCursor', r824MakeSet(fields), fields);
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (!R824_INTRINSICS.numberIsSafeInteger(cursor[field]) || cursor[field] < 0) {
      throw new TypeError('decisionCursor.' + field + ' must be a nonnegative safe integer');
    }
  }
  return R824_INTRINSICS.objectFreeze({
    turnNo: cursor.turnNo,
    actionIndex: cursor.actionIndex,
    eventOrder: cursor.eventOrder
  });
}function normalizeDecisionPointIdentity(value) {
  const fields = [
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ];
  const point = ownDataRecord(value, 'decisionPointIdentity', r824MakeSet(fields), fields);
  if (point.schema !== Ensemble.DECISION_POINT_SCHEMA
      || typeof point.actorId !== 'string' || !r824StringTrim(point.actorId)
      || !r824ArrayIncludes(['ally', 'enemy'], point.side)
      || !r824RegexTest(/^[a-f0-9]{64}$/i, point.rootStateSha256)
      || !r824RegexTest(/^[a-f0-9]{64}$/i, point.candidateSetSha256)
      || !R824_INTRINSICS.numberIsSafeInteger(point.candidateCount)
      || point.candidateCount < 1 || point.candidateCount > 256) {
    throw new TypeError('decisionPointIdentity does not match the maintained R824 decision-point schema');
  }
  return R824_INTRINSICS.objectFreeze({
    schema: point.schema,
    actorId: point.actorId,
    side: point.side,
    decisionCursor: normalizeCursor(point.decisionCursor),
    rootStateSha256: r824StringLower(point.rootStateSha256),
    candidateSetSha256: r824StringLower(point.candidateSetSha256),
    candidateCount: point.candidateCount
  });
}function normalizeWorldInventory(value) {
  const snapshot = ownDataRecord(value, 'worldInventory');
  const complete = snapshot.complete === true;
  const allowed = complete
    ? r824MakeSet(['complete', 'completenessEvidenceRef', 'completenessEvidenceSha256'])
    : r824MakeSet(['complete']);
  const inventory = ownDataRecord(snapshot, 'worldInventory', allowed, ['complete']);
  if (typeof inventory.complete !== 'boolean') {
    throw new TypeError('worldInventory.complete must be an explicit Boolean');
  }
  if (!complete) return R824_INTRINSICS.objectFreeze({ complete: false });
  if (typeof inventory.completenessEvidenceRef !== 'string'
      || !r824StringTrim(inventory.completenessEvidenceRef)
      || typeof inventory.completenessEvidenceSha256 !== 'string'
      || !r824RegexTest(/^[a-f0-9]{64}$/i, inventory.completenessEvidenceSha256)) {
    throw new TypeError('complete worldInventory requires a completeness evidence reference and SHA-256 digest');
  }
  return R824_INTRINSICS.objectFreeze({
    complete: true,
    completenessEvidenceRef: inventory.completenessEvidenceRef,
    completenessEvidenceSha256: r824StringLower(inventory.completenessEvidenceSha256)
  });
}function normalizeRolloutOptions(value) {
  const supplied = value == null
    ? R824_INTRINSICS.objectCreate(null)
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
    weights: supplied.weights ?? {}
  };
  if (supplied.actorObservableContinuationPolicy != null) {
    const descriptor = ownDataRecord(supplied.actorObservableContinuationPolicy,
      'rolloutOptions.actorObservableContinuationPolicy',
      r824MakeSet(['id', 'version', 'configSha256', 'createPolicy']),
      ['id', 'version', 'configSha256', 'createPolicy']);
    if (typeof descriptor.createPolicy !== 'function') {
      throw new TypeError('rolloutOptions.actorObservableContinuationPolicy.createPolicy must be a function');
    }
    output.actorObservableContinuationPolicy = descriptor;
  }
  if (supplied.enableCellResultCache != null) output.enableCellResultCache = supplied.enableCellResultCache;
  if (supplied.cellResultCacheMaxEntries != null) output.cellResultCacheMaxEntries = supplied.cellResultCacheMaxEntries;
  if (supplied.cellResultCacheMaxBytes != null) output.cellResultCacheMaxBytes = supplied.cellResultCacheMaxBytes;
  if (!r824ArrayIncludes(['material_baseline', 'search_policy', 'actor_observable_policy'], output.continuationPolicy)) {
    throw new TypeError('rolloutOptions.continuationPolicy is unsupported');
  }
  if (output.continuationPolicy === 'actor_observable_policy'
      && (!output.actorObservableContinuationPolicy
        || typeof output.actorObservableContinuationPolicy.createPolicy !== 'function')) {
    throw new TypeError('actor_observable_policy requires actorObservableContinuationPolicy.createPolicy()');
  }
  if (output.continuationPolicy !== 'actor_observable_policy'
      && output.actorObservableContinuationPolicy != null) {
    throw new TypeError('actorObservableContinuationPolicy is only valid for actor_observable_policy');
  }
  if (!R824_INTRINSICS.numberIsSafeInteger(output.searchPlies) || output.searchPlies < 2 || output.searchPlies > 8
      || !R824_INTRINSICS.numberIsSafeInteger(output.nodeBudget) || output.nodeBudget < 1 || output.nodeBudget > 100000
      || !R824_INTRINSICS.numberIsSafeInteger(output.horizonPlies) || output.horizonPlies < 2 || output.horizonPlies > 32
      || !R824_INTRINSICS.numberIsSafeInteger(output.maxCandidates) || output.maxCandidates < 1 || output.maxCandidates > 256
      || !R824_INTRINSICS.numberIsSafeInteger(output.maxCells) || output.maxCells < 1 || output.maxCells > 256
      || !R824_INTRINSICS.numberIsSafeInteger(output.maxTotalBranches) || output.maxTotalBranches < 1 || output.maxTotalBranches > 10000) {
    throw new RangeError('rolloutOptions contains a workload value outside the maintained R824 bounds');
  }
  const weightOverrides = ownDataRecord(output.weights, 'rolloutOptions.weights');
  const weightNames = R824_INTRINSICS.objectKeys(weightOverrides);
  for (let index = 0; index < weightNames.length; index += 1) {
    const name = weightNames[index];
    const weight = weightOverrides[name];
    if (!r824StringTrim(name) || typeof weight !== 'number' || !R824_INTRINSICS.numberIsFinite(weight)) {
      throw new TypeError('rolloutOptions.weights must contain finite numeric own-data values');
    }
  }
  output.weights = R824_INTRINSICS.objectFreeze({ ...weightOverrides });
  if (typeof output.reusePrevalidatedRootActionSet !== 'boolean') {
    throw new TypeError('rolloutOptions.reusePrevalidatedRootActionSet must be Boolean');
  }
  if (supplied.enableCellResultCache != null && typeof supplied.enableCellResultCache !== 'boolean') {
    throw new TypeError('rolloutOptions.enableCellResultCache must be Boolean');
  }
  return R824_INTRINSICS.objectFreeze(output);
}function normalizeContext(value, label) {
  const context = ownDataRecord(value, label, CONTEXT_KEYS, [
    'worlds', 'opponentPolicies', 'legalActionsProvider',
    'legalActionProviderIdentity', 'beliefProviderIdentity', 'decisionCursor'
  ]);
  const worldValues = denseArray(context.worlds, label + '.worlds', 2);
  const worlds = [];
  for (let index = 0; index < worldValues.length; index += 1) {
    r824ArrayAppend(worlds, snapshotPlainDataTree(worldValues[index],
      label + '.worlds[' + index + ']'));
  }
  const policyValues = denseArray(context.opponentPolicies, label + '.opponentPolicies', 2);
  const policies = [];
  for (let index = 0; index < policyValues.length; index += 1) {
    const descriptor = ownDataRecord(policyValues[index], label + '.opponentPolicies[' + index + ']',
      r824MakeSet(['id', 'version', 'configSha256', 'createPolicy']),
      ['id', 'version', 'configSha256', 'createPolicy']);
    if (typeof descriptor.createPolicy !== 'function') {
      throw new TypeError(label + '.opponentPolicies[' + index + '].createPolicy must be a function');
    }
    r824ArrayAppend(policies, descriptor);
  }
  if (typeof context.legalActionsProvider !== 'function') {
    throw new TypeError(label + '.legalActionsProvider must be a synchronous Engine candidate provider');
  }
  const legalActionProviderIdentity = identityRecord(context.legalActionProviderIdentity,
    label + '.legalActionProviderIdentity', ['id', 'version', 'configSha256']);
  const beliefProviderIdentity = identityRecord(context.beliefProviderIdentity,
    label + '.beliefProviderIdentity', ['id', 'version', 'configSha256', 'sourceSha256']);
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
  return {
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: context.legalActionsProvider,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    worldInventory,
    decisionCursor,
    decisionPointIdentity,
    rolloutOptions
  };
}function snapshotPlainDataTree(value, label, state = { nodes: 0 }, depth = 0) {
  state.nodes += 1;
  if (state.nodes > 100000 || depth > 20) {
    throw new TypeError(label + ' exceeds the bounded world snapshot size');
  }
  if (value === null || value === undefined
      || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!R824_INTRINSICS.numberIsFinite(value)) throw new TypeError(label + ' contains a non-finite number');
    return value;
  }
  if (!value || typeof value !== 'object') {
    throw new TypeError(label + ' contains a non-data value');
  }
  let isArray;
  let prototype;
  try {
    isArray = R824_INTRINSICS.arrayIsArray(value);
    prototype = R824_INTRINSICS.objectGetPrototypeOf(value);
  } catch (_error) {
    r824QuarantineChangedIntrinsics();
    throw new TypeError(label + ' descriptors must be safely readable');
  }
  r824QuarantineChangedIntrinsics();
  const snapshot = r824SnapshotOwnDescriptors(value, label,
    isArray ? 10001 : 256);
  const descriptors = snapshot.descriptors;
  if (isArray) {
    const lengthDescriptor = descriptors.length;
    const length = lengthDescriptor?.value;
    if (prototype !== R824_INTRINSICS.arrayPrototype || !lengthDescriptor
        || !r824HasOwn(lengthDescriptor, 'value')
        || !R824_INTRINSICS.numberIsSafeInteger(length) || length < 0 || length > 10000
        || snapshot.keys.length !== length + 1) {
      throw new TypeError(label + ' must be a dense ordinary array');
    }
    for (let keyIndex = 0; keyIndex < snapshot.keys.length; keyIndex += 1) {
      const key = snapshot.keys[keyIndex];
      if (typeof key !== 'string' || (key !== 'length'
          && (!r824RegexTest(/^(?:0|[1-9]\d*)$/, key) || R824_INTRINSICS.number(key) >= length))) {
        throw new TypeError(label + ' must be a dense ordinary array');
      }
    }
    const output = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[R824_INTRINSICS.string(index)];
      if (!descriptor || descriptor.enumerable !== true || !r824HasOwn(descriptor, 'value')) {
        throw new TypeError(label + '[' + index + '] must be an enumerable own-data element');
      }
      r824ArrayAppend(output, snapshotPlainDataTree(descriptor.value,
        label + '[' + index + ']', state, depth + 1));
    }
    return output;
  }
  if (prototype !== R824_INTRINSICS.objectPrototype && prototype !== null) {
    throw new TypeError(label + ' must contain only plain own-data records');
  }
  const output = R824_INTRINSICS.objectCreate(null);
  for (let index = 0; index < snapshot.keys.length; index += 1) {
    const key = snapshot.keys[index];
    if (typeof key !== 'string'
        || r824ArrayIncludes(['__proto__', 'prototype', 'constructor'], key)) {
      throw new TypeError(label + ' contains an unsupported object key');
    }
    const descriptor = descriptors[key];
    if (!descriptor || descriptor.enumerable !== true || !r824HasOwn(descriptor, 'value')) {
      throw new TypeError(label + '.' + key + ' must be an enumerable own-data property');
    }
    r824Define(output, key, snapshotPlainDataTree(descriptor.value,
      label + '.' + key, state, depth + 1));
  }
  return output;
}function ownSideDigest(roster, side) {
  if (!R824_INTRINSICS.arrayIsArray(roster)) {
    throw new TypeError('world scenario initialState must be an array');
  }
  const ownRows = [];
  for (let index = 0; index < roster.length; index += 1) {
    const unit = roster[index];
    if (unit && unit.side === side) r824ArrayAppend(ownRows, unit);
  }
  return Runner.hashJson(ownRows);
}function assertSharedOwnerState(initialState, stateWorlds, actorId, label) {
  let actor = null;
  for (let index = 0; index < initialState.length; index += 1) {
    const unit = initialState[index];
    if (R824_INTRINSICS.string(unit?.id) === actorId) {
      actor = unit;
      break;
    }
  }
  if (!actor || !r824ArrayIncludes(['ally', 'enemy'], actor.side)) {
    throw new TypeError(label + ' mechanics world must contain the controlled actor on a recognized side');
  }
  const ownDigest = ownSideDigest(initialState, actor.side);
  const seenWorldIds = r824MakeSet();
  for (let index = 0; index < stateWorlds.length; index += 1) {
    const world = stateWorlds[index];
    if (!world || typeof world !== 'object' || R824_INTRINSICS.arrayIsArray(world) || !world.scenario) {
      throw new TypeError(label + '.worlds[' + index + '] must contain a materialized Engine scenario');
    }
    const scenario = world.scenario;
    let scenarioActor = null;
    const scenarioState = R824_INTRINSICS.arrayIsArray(scenario.initialState) ? scenario.initialState : [];
    for (let unitIndex = 0; unitIndex < scenarioState.length; unitIndex += 1) {
      const unit = scenarioState[unitIndex];
      if (R824_INTRINSICS.string(unit?.id) === actorId) {
        scenarioActor = unit;
        break;
      }
    }
    if (R824_INTRINSICS.string(scenario.initialActorId) !== actorId
        || R824_INTRINSICS.string(scenarioActor?.side) !== actor.side) {
      fail('STRATEGIC_R824_MECHANICS_ROOT_ACTOR_MISMATCH',
        label + '.worlds[' + index + '] changes the controlled root actor or side');
    }
    if (ownSideDigest(scenario.initialState, actor.side) !== ownDigest) {
      fail('STRATEGIC_R824_CONTROLLED_SIDE_STATE_MISMATCH',
        label + '.worlds[' + index + '] does not start from the same fresh controlled-side state');
    }
    const worldId = R824_INTRINSICS.string(world.worldId ?? '');
    if (!worldId || r824SetHas(seenWorldIds, worldId)) {
      throw new TypeError(label + '.worlds requires unique nonempty worldId values');
    }
    r824SetAdd(seenWorldIds, worldId);
  }
  return actor.side;
}function candidateDispositionMetadata(preflight) {
  const coverage = preflight.legalActionSet.coverage || {};
  const skillNames = R824_INTRINSICS.arrayIsArray(coverage.skillNames) ? coverage.skillNames : [];
  const availableSkillNames = r824MakeSet(skillNames);
  const excludedBySkill = r824MakeMap();
  const excludedSkills = R824_INTRINSICS.arrayIsArray(coverage.excludedSkills)
    ? coverage.excludedSkills : [];
  for (let index = 0; index < excludedSkills.length; index += 1) {
    const row = excludedSkills[index];
    r824MapSet(excludedBySkill, R824_INTRINSICS.string(row?.skillName ?? ''), row);
  }
  const eligibleUnitIds = [];
  const eligibleTargets = R824_INTRINSICS.arrayIsArray(coverage.eligibleTargetIds)
    ? coverage.eligibleTargetIds : [];
  for (let index = 0; index < eligibleTargets.length; index += 1) {
    r824ArrayAppend(eligibleUnitIds, R824_INTRINSICS.string(eligibleTargets[index]));
  }
  const excludedUnits = [];
  const excludedUnitRows = R824_INTRINSICS.arrayIsArray(coverage.excludedUnits)
    ? coverage.excludedUnits : [];
  for (let index = 0; index < excludedUnitRows.length; index += 1) {
    const row = excludedUnitRows[index];
    r824ArrayAppend(excludedUnits, {
      unitId: R824_INTRINSICS.string(row?.unitId ?? ''),
      reason: row?.reason ?? null,
      reasonCode: row?.reasonCode ?? null
    });
  }
  const declaredSkillNames = R824_INTRINSICS.arrayIsArray(coverage.declaredSkillNames)
    ? coverage.declaredSkillNames : [];
  const skillDispositionReport = [];
  for (let index = 0; index < declaredSkillNames.length; index += 1) {
    const skillName = declaredSkillNames[index];
    const excluded = r824MapGet(excludedBySkill, R824_INTRINSICS.string(skillName));
    const copiedExcludedUnits = [];
    for (let unitIndex = 0; unitIndex < excludedUnits.length; unitIndex += 1) {
      r824ArrayAppend(copiedExcludedUnits, { ...excludedUnits[unitIndex] });
    }
    r824ArrayAppend(skillDispositionReport, {
      skillName: R824_INTRINSICS.string(skillName),
      status: r824SetHas(availableSkillNames, skillName) ? 'available' : (excluded?.status ?? 'excluded'),
      reasonCode: r824SetHas(availableSkillNames, skillName) ? null : (excluded?.reasonCode ?? null),
      reason: r824SetHas(availableSkillNames, skillName) ? null : (excluded?.reason ?? null),
      unresolvedGates: R824_INTRINSICS.arrayIsArray(excluded?.unresolvedGates)
        ? r824ArraySlice(excluded.unresolvedGates) : [],
      targetCoverage: {
        eligibleUnitIds: r824ArraySlice(eligibleUnitIds),
        excludedUnits: copiedExcludedUnits
      }
    });
  }

  // Native actions have a different target domain from attack candidates:
  // Heal targets living allies, Revive targets defeated allies, and party
  // support actions can have no single target. Never reuse the attack
  // eligibleTargetIds/excludedUnits partition for these actions.
  let rootActor = null;
  const decisionState = R824_INTRINSICS.arrayIsArray(preflight.decisionState)
    ? preflight.decisionState : [];
  for (let index = 0; index < decisionState.length; index += 1) {
    const unit = decisionState[index];
    if (R824_INTRINSICS.string(unit.id) === R824_INTRINSICS.string(preflight.actorId)) {
      rootActor = unit;
      break;
    }
  }
  let declaredNativeActionNames;
  if (R824_INTRINSICS.arrayIsArray(coverage.declaredNativeActionNames)) {
    declaredNativeActionNames = coverage.declaredNativeActionNames;
  } else if (rootActor && typeof rootActor.class === 'string') {
    declaredNativeActionNames = Runner.listCatalogNativeActionSkills(rootActor.class);
  } else {
    declaredNativeActionNames = [];
  }
  const nativeNames = R824_INTRINSICS.arrayIsArray(coverage.nativeActionNames)
    ? coverage.nativeActionNames : [];
  const availableNativeActionNames = r824MakeSet(nativeNames);
  const excludedNativeBySkill = r824MakeMap();
  const unresolvedNativeBySkill = r824MakeMap();
  const nativeTargetCoverageBySkill = r824MakeMap();
  const excludedNative = R824_INTRINSICS.arrayIsArray(coverage.excludedNativeActions)
    ? coverage.excludedNativeActions : [];
  const unresolvedNative = R824_INTRINSICS.arrayIsArray(coverage.unresolvedNativeActions)
    ? coverage.unresolvedNativeActions : [];
  const nativeTargetCoverage = R824_INTRINSICS.arrayIsArray(coverage.nativeActionTargetCoverage)
    ? coverage.nativeActionTargetCoverage : [];
  for (let index = 0; index < excludedNative.length; index += 1) {
    const row = excludedNative[index];
    r824MapSet(excludedNativeBySkill, R824_INTRINSICS.string(row?.skillName ?? ''), row);
  }
  for (let index = 0; index < unresolvedNative.length; index += 1) {
    const row = unresolvedNative[index];
    r824MapSet(unresolvedNativeBySkill, R824_INTRINSICS.string(row?.skillName ?? ''), row);
  }
  for (let index = 0; index < nativeTargetCoverage.length; index += 1) {
    const row = nativeTargetCoverage[index];
    r824MapSet(nativeTargetCoverageBySkill, R824_INTRINSICS.string(row?.skillName ?? ''), row);
  }

  const nativeCandidateTargetsBySkill = r824MakeMap();
  const legalActions = R824_INTRINSICS.arrayIsArray(preflight.legalActions)
    ? preflight.legalActions : [];
  for (let actionIndex = 0; actionIndex < legalActions.length; actionIndex += 1) {
    const action = legalActions[actionIndex];
    const skillName = typeof action?.skill === 'string' ? action.skill : action?.skill?.name;
    if (!r824ArrayIncludes(declaredNativeActionNames, skillName)) continue;
    const targetIds = [];
    if (action?.targetId != null) r824ArrayAppend(targetIds, R824_INTRINSICS.string(action.targetId));
    const actionTargetIds = R824_INTRINSICS.arrayIsArray(action?.targetIds) ? action.targetIds : [];
    for (let targetIndex = 0; targetIndex < actionTargetIds.length; targetIndex += 1) {
      r824ArrayAppend(targetIds, R824_INTRINSICS.string(actionTargetIds[targetIndex]));
    }
    let candidateTargets = r824MapGet(nativeCandidateTargetsBySkill, skillName);
    if (!candidateTargets) {
      candidateTargets = r824MakeSet();
      r824MapSet(nativeCandidateTargetsBySkill, skillName, candidateTargets);
    }
    for (let targetIndex = 0; targetIndex < targetIds.length; targetIndex += 1) {
      r824SetAdd(candidateTargets, targetIds[targetIndex]);
    }
  }

  const nativeActionDispositionReport = [];
  for (let index = 0; index < declaredNativeActionNames.length; index += 1) {
    const skillName = declaredNativeActionNames[index];
    const excluded = r824MapGet(excludedNativeBySkill, R824_INTRINSICS.string(skillName));
    const unresolved = r824MapGet(unresolvedNativeBySkill, R824_INTRINSICS.string(skillName));
    // Native target partitions are validated by R173 before preflight returns.
    const explicitTargetCoverage = unresolved
      ? unresolved.targetCoverage
      : r824MapGet(nativeTargetCoverageBySkill, R824_INTRINSICS.string(skillName)) || null;
    const candidateTargets = r824MapGet(nativeCandidateTargetsBySkill, skillName);
    const eligibleNativeTargetIds = [];
    if (R824_INTRINSICS.arrayIsArray(explicitTargetCoverage?.eligibleUnitIds)) {
      const eligible = explicitTargetCoverage.eligibleUnitIds;
      for (let targetIndex = 0; targetIndex < eligible.length; targetIndex += 1) {
        r824ArrayAppend(eligibleNativeTargetIds, R824_INTRINSICS.string(eligible[targetIndex]));
      }
    } else if (candidateTargets) {
      const actions = legalActions;
      for (let actionIndex = 0; actionIndex < actions.length; actionIndex += 1) {
        const action = actions[actionIndex];
        const actionSkillName = typeof action?.skill === 'string' ? action.skill : action?.skill?.name;
        if (actionSkillName !== skillName) continue;
        if (action?.targetId != null) {
          const targetId = R824_INTRINSICS.string(action.targetId);
          if (!r824ArrayIncludes(eligibleNativeTargetIds, targetId)) r824ArrayAppend(eligibleNativeTargetIds, targetId);
        }
        const ids = R824_INTRINSICS.arrayIsArray(action?.targetIds) ? action.targetIds : [];
        for (let targetIndex = 0; targetIndex < ids.length; targetIndex += 1) {
          const targetId = R824_INTRINSICS.string(ids[targetIndex]);
          if (!r824ArrayIncludes(eligibleNativeTargetIds, targetId)) r824ArrayAppend(eligibleNativeTargetIds, targetId);
        }
      }
    }
    const excludedNativeUnits = [];
    if (R824_INTRINSICS.arrayIsArray(explicitTargetCoverage?.excludedUnits)) {
      const rows = explicitTargetCoverage.excludedUnits;
      for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
        const row = rows[rowIndex];
        r824ArrayAppend(excludedNativeUnits, {
          unitId: R824_INTRINSICS.string(row?.unitId ?? ''),
          reason: row?.reason ?? null,
          reasonCode: row?.reasonCode ?? null
        });
      }
    }
    const available = r824SetHas(availableNativeActionNames, skillName);
    const disposition = unresolved || excluded;
    r824ArrayAppend(nativeActionDispositionReport, {
      skillName: R824_INTRINSICS.string(skillName),
      status: available ? 'available' : (disposition?.status ?? 'excluded'),
      reasonCode: available ? null : (disposition?.reasonCode ?? null),
      reason: available ? null : (disposition?.reason ?? null),
      unresolvedGates: R824_INTRINSICS.arrayIsArray(disposition?.unresolvedGates)
        ? r824ArraySlice(disposition.unresolvedGates) : [],
      targetCoverage: {
        eligibleUnitIds: eligibleNativeTargetIds,
        excludedUnits: excludedNativeUnits
      }
    });
  }

  const combined = [];
  for (let index = 0; index < skillDispositionReport.length; index += 1) {
    r824ArrayAppend(combined, skillDispositionReport[index]);
  }
  for (let index = 0; index < nativeActionDispositionReport.length; index += 1) {
    r824ArrayAppend(combined, nativeActionDispositionReport[index]);
  }
  return { skillDispositionReport: combined };
}function orderedCandidateIdentityMatches(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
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
  if (sourceIdentity == null) return R824_INTRINSICS.objectFreeze(derived);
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
  const required = inventory.complete
    ? ['complete', 'completenessEvidenceRef', 'completenessEvidenceSha256']
    : ['complete'];
  const keys = R824_INTRINSICS.objectKeys(inventory);
  if (keys.length !== required.length) {
    fail('STRATEGIC_R824_WORLD_INVENTORY_INVALID',
      'evaluation.worldInventory must retain exactly the fields for its declared completeness state');
  }
  for (let index = 0; index < required.length; index += 1) {
    if (!r824ArrayIncludes(keys, required[index])) {
      fail('STRATEGIC_R824_WORLD_INVENTORY_INVALID',
        'evaluation.worldInventory must retain exactly the fields for its declared completeness state');
    }
  }
  if (!inventory.complete) {
    return R824_INTRINSICS.objectFreeze({
      complete: false,
      scope: 'declared_subset_only',
      completenessEvidenceRef: null,
      completenessEvidenceSha256: null
    });
  }
  if (typeof inventory.completenessEvidenceRef !== 'string'
      || !r824StringTrim(inventory.completenessEvidenceRef)
      || typeof inventory.completenessEvidenceSha256 !== 'string'
      || !r824RegexTest(/^[a-f0-9]{64}$/i, inventory.completenessEvidenceSha256)) {
    fail('STRATEGIC_R824_WORLD_INVENTORY_INVALID',
      'a declared-complete world inventory requires its evidence reference and SHA-256 digest');
  }
  return R824_INTRINSICS.objectFreeze({
    complete: true,
    scope: 'declared_complete_inventory',
    completenessEvidenceRef: r824StringTrim(inventory.completenessEvidenceRef),
    completenessEvidenceSha256: r824StringLower(inventory.completenessEvidenceSha256)
  });
}function candidateRowsForMatrix(evaluation, candidateCount) {
  const worldInventoryCoverage = normalizeWorldInventoryCoverage(evaluation?.worldInventory);
  const cells = R824_INTRINSICS.arrayIsArray(evaluation?.worldCells) ? evaluation.worldCells : [];
  const expectedCellCount = evaluation?.coverage?.expectedCellCount;
  const gridComplete = evaluation?.coverage?.gridComplete === true
    && R824_INTRINSICS.numberIsSafeInteger(expectedCellCount)
    && cells.length === expectedCellCount
    && evaluation.coverage.completedCellCount === expectedCellCount;
  const receiptCoverage = evaluation?.continuationReceiptCoverage;
  const receiptGridComplete = receiptCoverage?.complete === true
    && receiptCoverage.expectedReceiptCount === expectedCellCount * candidateCount
    && receiptCoverage.issuedReceiptCount === expectedCellCount * candidateCount
    && receiptCoverage.unavailableReceiptCount === 0
    && receiptCoverage.omittedCellReceiptCount === 0
    && receiptCoverage.notScheduledReceiptCount === 0;

  const worldIdentityById = r824MakeMap();
  const worldIdentityRows = [];
  const stateWorldIdentityKeys = r824MakeSet();
  const opponentPolicyIdentityKeys = r824MakeSet();
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const cell = cells[cellIndex];
    const worldId = cell?.worldId;
    const worldStateSha256 = cell?.worldStateSha256;
    const knownnessSha256 = cell?.knownnessSha256;
    if (typeof worldId !== 'string' || !r824StringTrim(worldId)
        || typeof worldStateSha256 !== 'string'
        || !r824RegexTest(/^[a-f0-9]{64}$/i, worldStateSha256)
        || !(knownnessSha256 === null
          || (typeof knownnessSha256 === 'string' && r824RegexTest(/^[a-f0-9]{64}$/i, knownnessSha256)))) {
      fail('STRATEGIC_R824_WORLD_IDENTITY_INVALID',
        'each R824 cell must retain a valid world-state digest and explicit knownness digest/null');
    }
    const stateIdentityKey = R824_INTRINSICS.jsonStringify([
      r824StringLower(worldStateSha256),
      knownnessSha256 === null ? null : r824StringLower(knownnessSha256)
    ]);
    const priorWorldIdentity = r824MapGet(worldIdentityById, worldId);
    if (priorWorldIdentity && priorWorldIdentity.key !== stateIdentityKey) {
      fail('STRATEGIC_R824_WORLD_IDENTITY_INCONSISTENT',
        'R824 policy cells disagree on the semantic identity of one worldId');
    }
    if (!priorWorldIdentity) {
      const identity = {
        key: stateIdentityKey,
        worldStateSha256: r824StringLower(worldStateSha256),
        knownnessSha256: knownnessSha256 === null ? null : r824StringLower(knownnessSha256)
      };
      r824MapSet(worldIdentityById, worldId, identity);
      r824ArrayAppend(worldIdentityRows, { worldId, identity });
    }
    r824SetAdd(stateWorldIdentityKeys, stateIdentityKey);

    const policy = cell?.opponentPolicyIdentity;
    if (!policy || typeof policy.id !== 'string' || !r824StringTrim(policy.id)
        || typeof policy.version !== 'string' || !r824StringTrim(policy.version)
        || typeof policy.configSha256 !== 'string'
        || !r824RegexTest(/^[a-f0-9]{64}$/i, policy.configSha256)) {
      fail('STRATEGIC_R824_OPPONENT_POLICY_IDENTITY_INVALID',
        'each R824 cell must retain its complete opponent-policy identity');
    }
    r824SetAdd(opponentPolicyIdentityKeys, R824_INTRINSICS.jsonStringify([
      policy.id, policy.version, r824StringLower(policy.configSha256)
    ]));
  }

  const stateWorldDiversitySufficient = stateWorldIdentityKeys.size >= 2;
  const opponentPolicyDiversitySufficient = opponentPolicyIdentityKeys.size >= 2;
  let recommendationWithheldReasonCode = null;
  if (!gridComplete) {
    recommendationWithheldReasonCode = 'INCOMPLETE_WORLD_POLICY_GRID';
  } else if (!receiptGridComplete) {
    recommendationWithheldReasonCode = 'INCOMPLETE_CONTINUATION_RECEIPT_COVERAGE';
  }
  const conditionalScope = {
    stateWorld: stateWorldDiversitySufficient
      ? 'multiple_semantic_state_worlds' : 'single_semantic_state_world_conditional',
    opponentPolicy: opponentPolicyDiversitySufficient
      ? 'multiple_opponent_policies' : 'single_opponent_policy_conditional'
  };

  const perCandidate = [];
  for (let index = 0; index < candidateCount; index += 1) {
    r824ArrayAppend(perCandidate, []);
  }
  const cellSummaries = [];
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const cell = cells[cellIndex];
    const rows = R824_INTRINSICS.arrayIsArray(cell?.candidateOutcomes) ? cell.candidateOutcomes : [];
    if (rows.length !== candidateCount) {
      r824ArrayAppend(cellSummaries, {
        worldId: cell?.worldId ?? null,
        worldStateSha256: cell?.worldStateSha256 ?? null,
        knownnessSha256: cell?.knownnessSha256 ?? null,
        opponentPolicyIdentity: cell?.opponentPolicyIdentity ?? null,
        status: 'candidate_rows_incomplete',
        candidateCount: rows.length
      });
      continue;
    }
    const candidateCells = [];
    let everyReceiptAvailable = true;
    for (let index = 0; index < candidateCount; index += 1) {
      const row = rows[index];
      const receipt = row?.continuationReceipt;
      const valid = row?.candidateHandle === 'candidate:' + R824_INTRINSICS.string(index)
        && row.complete === true
        && row.terminal === true
        && R824_INTRINSICS.numberIsFinite(row.utility) && row.utility >= 0 && row.utility <= 1
        && row.continuationReceiptStatus === 'issued'
        && Ensemble.isSimulatorCreatedContinuationReceipt(receipt);
      if (valid) {
        r824ArrayAppend(perCandidate[index], row);
      } else {
        everyReceiptAvailable = false;
      }
      r824ArrayAppend(candidateCells, {
        candidateIndex: index,
        candidateHandle: row?.candidateHandle ?? null,
        utility: R824_INTRINSICS.numberIsFinite(row?.utility) ? row.utility : null,
        completedPlies: R824_INTRINSICS.numberIsSafeInteger(row?.completedPlies) ? row.completedPlies : null,
        continuationReceiptStatus: row?.continuationReceiptStatus ?? 'missing',
        receiptAvailable: valid,
        continuationReceipt: receipt ?? null
      });
    }
    r824ArrayAppend(cellSummaries, {
      worldId: cell.worldId,
      worldStateSha256: cell.worldStateSha256,
      knownnessSha256: cell.knownnessSha256,
      opponentPolicyIdentity: cell.opponentPolicyIdentity,
      status: everyReceiptAvailable ? 'complete' : 'receipt_or_outcome_incomplete',
      candidateOutcomes: candidateCells
    });
  }
  const candidates = [];
  for (let candidateIndex = 0; candidateIndex < perCandidate.length; candidateIndex += 1) {
    const rows = perCandidate[candidateIndex];
    const complete = gridComplete && receiptGridComplete
      && rows.length === expectedCellCount;
    let minimum = Infinity;
    let maximum = -Infinity;
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const utility = rows[rowIndex].utility;
      if (utility < minimum) minimum = utility;
      if (utility > maximum) maximum = utility;
    }
    r824ArrayAppend(candidates, {
      candidateIndex,
      candidateHandle: 'candidate:' + R824_INTRINSICS.string(candidateIndex),
      complete,
      expectedCellCount: R824_INTRINSICS.numberIsSafeInteger(expectedCellCount) ? expectedCellCount : null,
      issuedReceiptCount: rows.length,
      utilityRange: rows.length ? { min: minimum, max: maximum } : null,
      worstCaseUtility: complete ? minimum : null,
      bestCaseUtility: rows.length ? maximum : null
    });
  }
  const worldKnownness = [];
  for (let index = 0; index < worldIdentityRows.length; index += 1) {
    const row = worldIdentityRows[index];
    r824ArrayAppend(worldKnownness, {
      worldId: row.worldId,
      worldStateSha256: row.identity.worldStateSha256,
      knownnessSha256: row.identity.knownnessSha256
    });
  }
  return {
    gridComplete,
    receiptGridComplete,
    worldInventoryCoverage,
    coverageScope: R824_INTRINSICS.objectFreeze({
      actorStateWorldInventory: worldInventoryCoverage.scope,
      worldPolicyCellGrid: gridComplete ? 'complete_declared_grid' : 'incomplete_declared_grid',
      continuationReceipts: receiptGridComplete
        ? 'complete_for_declared_grid' : 'incomplete_for_declared_grid'
    }),
    expectedCellCount: R824_INTRINSICS.numberIsSafeInteger(expectedCellCount) ? expectedCellCount : null,
    completedCellCount: cells.length,
    continuationReceiptCoverage: receiptCoverage ?? null,
    worldPolicyDiversity: {
      stateWorldCount: stateWorldIdentityKeys.size,
      worldIdCount: worldIdentityRows.length,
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
}function evaluateMechanicsWorldWithR824({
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
    if (context.worlds[index].scenario.syntheticOnly !== true) {
      hasSourceWorlds = true;
      break;
    }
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
    ...rolloutOptions
  });
  Ensemble.validateCandidateSetBindingEnvelope(rolloutResult, {
    verifiedRootLegalActions: preflight.legalActions,
    decisionPointIdentity
  });
  const evaluation = rolloutResult.output?.evaluation;
  if (!evaluation || evaluation.schema !== Ensemble.EVALUATION_SCHEMA) {
    fail('STRATEGIC_R824_EVALUATION_SCHEMA_INVALID',
      'R824 producer did not return its maintained evaluation schema');
  }
  const candidateMatrix = candidateRowsForMatrix(evaluation, preflight.legalActions.length);
  const rankedActions = [];
  for (let candidateIndex = 0; candidateIndex < legalActions.length; candidateIndex += 1) {
    const action = legalActions[candidateIndex];
    const matrixRow = candidateMatrix.candidates[candidateIndex];
    const rankingEligible = unresolvedRootCandidateCount === 0 && matrixRow?.complete === true;
    r824ArrayAppend(rankedActions, {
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
      scenarioId: R824_INTRINSICS.string(mechanicsScenarioId),
      status: unresolvedRootCandidateCount > 0
        ? 'withheld_unresolved_root_candidate_outcomes'
        : (!candidateMatrix.gridComplete || !candidateMatrix.receiptGridComplete)
          ? 'incomplete'
          : candidateMatrix.recommendationWithheldReasonCode
            ? 'withheld_' + r824StringLower(candidateMatrix.recommendationWithheldReasonCode)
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
}function evaluateStrategicMovesAcrossMechanicsAndOpponentPoliciesUnchecked(input = {}) {
  const options = ownDataRecord(input, 'input', r824MakeSet([
    'hypothesisSet', 'actorId', 'baselineLegalActions', 'rolloutContextProvider'
  ]), ['hypothesisSet', 'actorId', 'rolloutContextProvider']);
  const actorId = R824_INTRINSICS.string(options.actorId);
  if (!r824StringTrim(actorId)) throw new TypeError('actorId must be a nonempty controlled actor ID');
  if (typeof options.rolloutContextProvider !== 'function') {
    throw new TypeError('rolloutContextProvider must be a synchronous mechanics-world R824 context provider');
  }
  const baselineLegalActions = options.baselineLegalActions == null
    ? [] : denseArray(options.baselineLegalActions, 'baselineLegalActions');
  const contextByWorldIndex = r824MakeMap();
  const diagnosticsByWorldIndex = r824MakeMap();

  const ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: options.hypothesisSet,
    actorId,
    legalActions: baselineLegalActions,
    candidateSetProvider({ initialState, scenario, worldIndex }) {
      const hypothesisTrace = R824_INTRINSICS.arrayIsArray(scenario.hypothesisTrace)
        ? snapshotPlainDataTree(scenario.hypothesisTrace, 'hypothesisTrace') : [];
      const scenarioContext = R824_INTRINSICS.objectFreeze({
        scenarioId: R824_INTRINSICS.string(scenario.scenarioId),
        hypothesisTrace,
        hypothesisOnly: scenario.hypothesisOnly === true
      });
      const supplied = options.rolloutContextProvider({
        actorId,
        initialState: structuredClone(initialState),
        scenario: scenarioContext,
        worldIndex
      });
      r824QuarantineChangedIntrinsics();
      const label = 'rolloutContextProvider world ' + worldIndex;
      const context = normalizeContext(supplied, label);
      const side = assertSharedOwnerState(initialState, context.worlds, actorId, label);
      const preflight = Runner.prepareCounterfactualRootDecision({
        scenario: context.worlds[0].scenario,
        legalActionsProvider: context.legalActionsProvider,
        perspectiveSide: side,
        continuationPolicy: context.rolloutOptions.continuationPolicy,
        maxCandidates: context.rolloutOptions.maxCandidates
      });
      if (preflight.actorId !== actorId || preflight.side !== side) {
        fail('STRATEGIC_R824_MECHANICS_ROOT_ACTOR_MISMATCH',
          'R173 preflight returned a different controlled root actor or side');
      }
      const record = {
        scenarioId: R824_INTRINSICS.string(scenario.scenarioId),
        context,
        preflight,
        side
      };
      r824MapSet(contextByWorldIndex, worldIndex, record);
      return {
        legalActions: preflight.legalActions,
        complete: preflight.legalActionSet.completeUnderProviderContract,
        metadata: candidateDispositionMetadata(preflight)
      };
    },
    scoreScenario({ legalActions, scenario, worldIndex }) {
      const prepared = r824MapGet(contextByWorldIndex, worldIndex);
      if (!prepared || prepared.scenarioId !== R824_INTRINSICS.string(scenario.scenarioId)) {
        fail('STRATEGIC_R824_MECHANICS_WORLD_CONTEXT_MISSING',
          'the mechanics-world R824 context was not prepared exactly once before scoring');
      }
      if (!orderedCandidateIdentityMatches(legalActions, prepared.preflight.legalActions)) {
        const scoreableKeys = r824MakeSet();
        for (let index = 0; index < legalActions.length; index += 1) {
          r824SetAdd(scoreableKeys, LiveHypothesis.candidateExecutionIdentity(legalActions[index]));
        }
        let unresolvedCount = 0;
        for (let index = 0; index < prepared.preflight.legalActions.length; index += 1) {
          const action = prepared.preflight.legalActions[index];
          if (!r824SetHas(scoreableKeys, LiveHypothesis.candidateExecutionIdentity(action))) {
            unresolvedCount += 1;
          }
        }
        const diagnostics = {
          worldIndex,
          scenarioId: prepared.scenarioId,
          status: 'withheld_unresolved_or_filtered_root_candidate_set',
          expectedCandidateCount: prepared.preflight.legalActions.length,
          scoreableCandidateCount: legalActions.length,
          unresolvedRootCandidateCount: unresolvedCount,
          decisionPointIdentity: null,
          matrix: null,
          candidateSetBindingReceipt: null,
          candidateSetBindingEnvelopeSha256: null
        };
        r824MapSet(diagnosticsByWorldIndex, worldIndex, diagnostics);
        const withheldActions = [];
        for (let index = 0; index < legalActions.length; index += 1) {
          r824ArrayAppend(withheldActions, {
            action: legalActions[index],
            rankingEligible: false,
            decisionScore: null,
            decisionBasis: 'r824_withheld_unresolved_or_filtered_root_candidate_set'
          });
        }
        return { rankedActions: withheldActions };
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
        r824MapSet(diagnosticsByWorldIndex, worldIndex, diagnostics);
        const withheldActions = [];
        for (let index = 0; index < legalActions.length; index += 1) {
          r824ArrayAppend(withheldActions, {
            action: legalActions[index],
            rankingEligible: false,
            decisionScore: null,
            decisionBasis: 'r824_withheld_incomplete_engine_candidate_enumeration'
          });
        }
        return { rankedActions: withheldActions };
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
      r824MapSet(diagnosticsByWorldIndex, worldIndex, evaluated.diagnostics);
      return { rankedActions: evaluated.rankedActions };
    }
  });

  const scenarios = R824_INTRINSICS.arrayIsArray(options.hypothesisSet?.scenarios)
    ? options.hypothesisSet.scenarios : [];
  const worldPolicyEvaluations = [];
  for (let worldIndex = 0; worldIndex < scenarios.length; worldIndex += 1) {
    const scenario = scenarios[worldIndex];
    const diagnostic = r824MapGet(diagnosticsByWorldIndex, worldIndex);
    r824ArrayAppend(worldPolicyEvaluations, diagnostic || {
      worldIndex,
      scenarioId: R824_INTRINSICS.string(scenario.scenarioId),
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
  const hypothesisRanking = {
    ...ranking,
    rankedCandidates: []
  };
  const rankedCandidates = R824_INTRINSICS.arrayIsArray(ranking.rankedCandidates)
    ? ranking.rankedCandidates : [];
  for (let candidateIndex = 0; candidateIndex < rankedCandidates.length; candidateIndex += 1) {
    const candidate = rankedCandidates[candidateIndex];
    const availabilityByWorld = [];
    const candidateWorlds = R824_INTRINSICS.arrayIsArray(candidate.availabilityByWorld)
      ? candidate.availabilityByWorld : [];
    for (let worldIndex = 0; worldIndex < candidateWorlds.length; worldIndex += 1) {
      const world = candidateWorlds[worldIndex];
      const disposition = world.candidateDisposition;
      let copiedDisposition;
      if (disposition) {
        copiedDisposition = {
          ...disposition,
          ...(disposition.legalityStatus === 'verified_current_viewer_provider' ? {
            legalityStatus: 'engine_projected_mechanics_hypothesis_not_server_authenticated'
          } : {})
        };
      }
      r824ArrayAppend(availabilityByWorld, {
        ...world,
        ...(copiedDisposition ? { candidateDisposition: copiedDisposition } : {})
      });
    }
    r824ArrayAppend(hypothesisRanking.rankedCandidates, {
      ...candidate,
      availabilityByWorld
    });
  }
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
}function evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies(input = {}) {
  const previousGuard = R824_ACTIVE_INTRINSIC_GUARD;
  const guard = r824CreateIntrinsicGuardState();
  R824_ACTIVE_INTRINSIC_GUARD = guard;
  try {
    return evaluateStrategicMovesAcrossMechanicsAndOpponentPoliciesUnchecked(input);
  } finally {
    try {
      r824RestoreCallerIntrinsicState(guard);
    } finally {
      R824_ACTIVE_INTRINSIC_GUARD = previousGuard;
      if (previousGuard) r824QuarantineChangedIntrinsics();
    }
  }
}

module.exports = Object.freeze({
  RESULT_SCHEMA,
  evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies
});
