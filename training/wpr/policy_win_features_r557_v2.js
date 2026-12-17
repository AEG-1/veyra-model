'use strict';

// R557.4 successor to the frozen v1 public-state WPR feature provider.
// Keep v1 byte-for-byte stable; this provider appends observed mechanic features
// with explicit knownness and is selected only by the R557.4 training runner.

const Legacy = __require('training/wpr/policy_win_features.js');
const Learning = __require('training/pipeline/engine_selfplay_learning.js');

const PUBLIC_STATE_WIN_FEATURE_SCHEMA = 'veyra.plan07.public_state_win_features.r557.v2';
const PUBLIC_STATE_WIN_OBSERVATION_SCHEMA = 'veyra_public_state_value_observation_v3';
const PUBLIC_STATE_WIN_FEATURE_PROVIDER_ID = 'veyra-public-state-win-features-v2';
const PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION = '2.0.0';
const FEATURE_PROVIDER_IDENTITY_SCHEMA = Legacy.PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY_SCHEMA;
const SIDE_IDS = Object.freeze(['self', 'opponent']);

const OPTIONAL_MECHANIC_METRICS = Object.freeze([
  Object.freeze({ field: 'chaosMarks', name: 'chaos_marks_mean', kind: 'mean', integer: true }),
  Object.freeze({ field: 'poisoned', name: 'poisoned_fraction', kind: 'boolean_fraction' }),
  Object.freeze({ field: 'reviveShieldAmount', name: 'revive_shield_amount_fraction_of_max_hp', kind: 'per_max_hp' }),
  Object.freeze({ field: 'reviveShieldTurns', name: 'revive_shield_turns_mean', kind: 'mean', integer: true }),
  Object.freeze({ field: 'burnDamagePenaltyActive', name: 'burn_damage_penalty_active_fraction', kind: 'boolean_fraction' }),
  Object.freeze({ field: 'burnActionPending', name: 'burn_action_pending_fraction', kind: 'boolean_fraction' }),
  Object.freeze({ field: 'tauntSkipNextOwnerEnd', name: 'taunt_skip_next_owner_end_fraction', kind: 'boolean_fraction' })
]);

const BOOLEAN_FIELDS = Object.freeze([
  'poisoned', 'burnDamagePenaltyActive', 'burnActionPending', 'tauntSkipNextOwnerEnd'
]);
const INTEGER_FIELDS = Object.freeze(['chaosMarks', 'reviveShieldTurns', 'tauntTurnsRemaining', 'burnTurns']);
const NUMERIC_FIELDS = Object.freeze(['reviveShieldAmount']);
const TAUNT_TURNS_REMAINING_MAX = 2;

const KNOWN_UNIT_FIELDS = Object.create(null);
const REQUIRED_UNIT_FIELDS = ['side', 'ref', 'hp', 'maxHP', 'alive'];
const CORE_OPTIONAL_FIELDS = ['shield', 'tokens', 'tokensMax', 'resource', 'resourceMax'];
for (let index = 0; index < REQUIRED_UNIT_FIELDS.length; index += 1) {
  KNOWN_UNIT_FIELDS[REQUIRED_UNIT_FIELDS[index]] = true;
}
for (let index = 0; index < CORE_OPTIONAL_FIELDS.length; index += 1) {
  KNOWN_UNIT_FIELDS[CORE_OPTIONAL_FIELDS[index]] = true;
}
for (let index = 0; index < Legacy.PUBLIC_STATE_WIN_FEATURE_CONFIG.optionalNumericFields.length; index += 1) {
  KNOWN_UNIT_FIELDS[Legacy.PUBLIC_STATE_WIN_FEATURE_CONFIG.optionalNumericFields[index]] = true;
}
for (let index = 0; index < OPTIONAL_MECHANIC_METRICS.length; index += 1) {
  KNOWN_UNIT_FIELDS[OPTIONAL_MECHANIC_METRICS[index].field] = true;
}

const INTRINSICS = Object.freeze({
  arrayIsArray: Array.isArray,
  arrayPrototype: Array.prototype,
  arrayPush: Array.prototype.push,
  arrayIndexOf: Array.prototype.indexOf,
  functionPrototype: Function.prototype,
  objectPrototype: Object.prototype,
  objectCreate: Object.create,
  objectDefineProperty: Object.defineProperty,
  objectFreeze: Object.freeze,
  objectIsFrozen: Object.isFrozen,
  getOwnPropertyDescriptor: Object.getOwnPropertyDescriptor,
  getPrototypeOf: Object.getPrototypeOf,
  hasOwnProperty: Object.prototype.hasOwnProperty,
  keys: Object.keys,
  reflectOwnKeys: Reflect.ownKeys,
  reflectApply: Reflect.apply,
  numberIsSafeInteger: Number.isSafeInteger,
  numberIsFinite: Number.isFinite,
  string: String
});

const MAX_RECORD_KEYS = 128;
const MAX_ARRAY_LENGTH = 10000;
const GUARDED_INTRINSIC_SLOTS = [
  [Object, 'create'],
  [Object, 'defineProperty'],
  [Object, 'getOwnPropertyDescriptor'],
  [Object, 'getPrototypeOf'],
  [Object, 'keys'],
  [Object, 'freeze'],
  [Object, 'isFrozen'],
  [Object.prototype, 'hasOwnProperty'],
  [Function.prototype, 'call'],
  [Reflect, 'ownKeys'],
  [Reflect, 'apply'],
  [Array, 'isArray'],
  [Array.prototype, Symbol.iterator],
  [Array.prototype, 'push'],
  [Array.prototype, 'pop'],
  [Array.prototype, 'shift'],
  [Array.prototype, 'unshift'],
  [Array.prototype, 'map'],
  [Array.prototype, 'filter'],
  [Array.prototype, 'reduce'],
  [Array.prototype, 'some'],
  [Array.prototype, 'every'],
  [Array.prototype, 'includes'],
  [Array.prototype, 'indexOf'],
  [Array.prototype, 'slice'],
  [Array.prototype, 'concat'],
  [Array.prototype, 'find'],
  [Array.prototype, 'findIndex'],
  [Array.prototype, 'forEach'],
  [Array.prototype, 'flatMap'],
  [Object, 'values'],
  [Number, 'isInteger'],
  [Math, 'max'],
  [String.prototype, 'startsWith'],
  [String.prototype, 'slice'],
  [Number, 'isSafeInteger'],
  [Number, 'isFinite']
];
const GUARDED_INTRINSIC_DESCRIPTORS = [];
for (let index = 0; index < GUARDED_INTRINSIC_SLOTS.length; index += 1) {
  const slot = GUARDED_INTRINSIC_SLOTS[index];
  GUARDED_INTRINSIC_DESCRIPTORS[index] = INTRINSICS.getOwnPropertyDescriptor(slot[0], slot[1]);
}
const GUARDED_GLOBAL_BINDINGS = [
  ['Object', Object],
  ['Reflect', Reflect],
  ['Array', Array],
  ['Number', Number],
  ['String', String]
];
const GUARDED_GLOBAL_DESCRIPTORS = [];
for (let index = 0; index < GUARDED_GLOBAL_BINDINGS.length; index += 1) {
  GUARDED_GLOBAL_DESCRIPTORS[index] =
    INTRINSICS.getOwnPropertyDescriptor(globalThis, GUARDED_GLOBAL_BINDINGS[index][0]);
}

function samePropertyDescriptor(current, expected) {
  if (!current || !expected) return current === expected;
  return current.value === expected.value
    && current.get === expected.get
    && current.set === expected.set
    && current.enumerable === expected.enumerable
    && current.configurable === expected.configurable
    && current.writable === expected.writable;
}

function assertIntrinsicsIntact() {
  for (let index = 0; index < GUARDED_INTRINSIC_SLOTS.length; index += 1) {
    const slot = GUARDED_INTRINSIC_SLOTS[index];
    const current = INTRINSICS.getOwnPropertyDescriptor(slot[0], slot[1]);
    if (!samePropertyDescriptor(current, GUARDED_INTRINSIC_DESCRIPTORS[index])) {
      throw new TypeError('public state WPR v2 snapshot intrinsic changed during caller reflection');
    }
  }
  for (let index = 0; index < GUARDED_GLOBAL_BINDINGS.length; index += 1) {
    const binding = GUARDED_GLOBAL_BINDINGS[index];
    const current = INTRINSICS.getOwnPropertyDescriptor(globalThis, binding[0]);
    if (!samePropertyDescriptor(current, GUARDED_GLOBAL_DESCRIPTORS[index])
        || !current || current.value !== binding[1]) {
      throw new TypeError('public state WPR v2 snapshot global binding changed during caller reflection');
    }
  }
}

function hasOwn(value, key) {
  return INTRINSICS.reflectApply(INTRINSICS.hasOwnProperty, value, [key]);
}

function appendArrayValue(array, value) {
  INTRINSICS.objectDefineProperty(array, INTRINSICS.string(array.length), {
    configurable: true, enumerable: true, writable: true, value
  });
  return array;
}

function snapshotOwnDescriptors(value, maximumKeys, label) {
  const keys = INTRINSICS.reflectOwnKeys(value);
  assertIntrinsicsIntact();
  if (!INTRINSICS.arrayIsArray(keys) || keys.length > maximumKeys) {
    fail(label, 'exceeds its bounded own-property limit');
  }
  const descriptors = INTRINSICS.objectCreate(null);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    const descriptor = INTRINSICS.getOwnPropertyDescriptor(value, key);
    assertIntrinsicsIntact();
    if (!descriptor) continue;
    INTRINSICS.objectDefineProperty(descriptors, key, {
      configurable: true, enumerable: true, writable: true, value: descriptor
    });
  }
  return { keys, descriptors };
}

function arrayContains(values, expected) {
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === expected) return true;
  }
  return false;
}

function fail(label, reason) {
  throw new TypeError(label + ' ' + reason);
}

function descriptorEntry(descriptors, key, label) {
  const propertyDescriptor = descriptors[key];
  if (!propertyDescriptor) return { present: false };
  if (propertyDescriptor.enumerable !== true || !hasOwn(propertyDescriptor, 'value')) {
    fail(label, 'must be an enumerable own-data property');
  }
  return { present: true, value: propertyDescriptor.value };
}function recordDescriptors(value, label) {
  if (value === null || typeof value !== 'object') fail(label, 'must be a plain own-data record');
  let array;
  let prototype;
  let snapshot;
  try {
    array = INTRINSICS.arrayIsArray(value);
    prototype = INTRINSICS.getPrototypeOf(value);
    assertIntrinsicsIntact();
    snapshot = snapshotOwnDescriptors(value, MAX_RECORD_KEYS, label);
  } catch (_error) {
    fail(label, 'could not be descriptor-snapshotted');
  }
  if (array || (prototype !== INTRINSICS.objectPrototype && prototype !== null)) {
    fail(label, 'must be a plain own-data record');
  }
  return snapshot;
}function isOptionalMechanicField(field) {
  for (let index = 0; index < OPTIONAL_MECHANIC_METRICS.length; index += 1) {
    if (OPTIONAL_MECHANIC_METRICS[index].field === field) return true;
  }
  return false;
}

function validateOptionalValue(field, value, label) {
  if (arrayContains(BOOLEAN_FIELDS, field)) {
    if (typeof value !== 'boolean') fail(label, 'must be an explicit Boolean');
    return;
  }
  if (arrayContains(INTEGER_FIELDS, field)) {
    if (!INTRINSICS.numberIsSafeInteger(value) || value < 0
        || (field === 'tauntTurnsRemaining' && value > TAUNT_TURNS_REMAINING_MAX)) {
      fail(label, field === 'tauntTurnsRemaining'
        ? 'must be an explicit safe integer between zero and ' + TAUNT_TURNS_REMAINING_MAX
        : 'must be an explicit nonnegative safe integer');
    }
    return;
  }
  if (arrayContains(NUMERIC_FIELDS, field)) {
    if (typeof value !== 'number' || !INTRINSICS.numberIsFinite(value) || value < 0) {
      fail(label, 'must be an explicit finite nonnegative number');
    }
  }
}function snapshotUnit(value, index) {
  const label = 'public state units[' + index + ']';
  const snapshot = recordDescriptors(value, label);
  const descriptors = snapshot.descriptors;
  const forbiddenFields = ['id', 'actorPrivate', 'playerId', 'userId'];
  for (let fieldIndex = 0; fieldIndex < forbiddenFields.length; fieldIndex += 1) {
    if (hasOwn(descriptors, forbiddenFields[fieldIndex])) {
      fail(label, 'crossed the structural public projection boundary');
    }
  }

  const output = INTRINSICS.objectCreate(null);
  for (let keyIndex = 0; keyIndex < snapshot.keys.length; keyIndex += 1) {
    const key = snapshot.keys[keyIndex];
    if (typeof key !== 'string' || !hasOwn(KNOWN_UNIT_FIELDS, key)) continue;
    const field = descriptorEntry(descriptors, key, label + '.' + key);
    if (!field.present) continue;
    if (isOptionalMechanicField(key) || arrayContains(INTEGER_FIELDS, key)) {
      validateOptionalValue(key, field.value, label + '.' + key);
    }
    INTRINSICS.objectDefineProperty(output, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: field.value
    });
  }
  const hasPoisonTurns = hasOwn(output, 'poisonTurns');
  const hasPoisoned = hasOwn(output, 'poisoned');
  if (hasPoisonTurns && hasPoisoned
      && ((output.poisonTurns > 0) !== output.poisoned)) {
    fail(label, 'Poison counter and boolean state disagree');
  }
  return output;
}function denseArrayValues(value, label) {
  let isArray;
  let prototype;
  let snapshot;
  try {
    isArray = INTRINSICS.arrayIsArray(value);
    prototype = INTRINSICS.getPrototypeOf(value);
    assertIntrinsicsIntact();
    snapshot = isArray ? snapshotOwnDescriptors(value, MAX_ARRAY_LENGTH + 1, label) : null;
  } catch (_error) {
    fail(label, 'could not be descriptor-snapshotted');
  }
  if (!isArray || prototype !== INTRINSICS.arrayPrototype || !snapshot) {
    fail(label, 'must be an ordinary dense array');
  }
  const descriptors = snapshot.descriptors;
  const lengthDescriptor = descriptors.length;
  const length = lengthDescriptor && hasOwn(lengthDescriptor, 'value')
    ? lengthDescriptor.value : undefined;
  if (!lengthDescriptor || !hasOwn(lengthDescriptor, 'value')
      || !INTRINSICS.numberIsSafeInteger(length) || length < 0
      || length > MAX_ARRAY_LENGTH || snapshot.keys.length !== length + 1) {
    fail(label, 'must be a bounded ordinary dense array');
  }
  const output = [];
  for (let index = 0; index < length; index += 1) {
    const item = descriptorEntry(descriptors, INTRINSICS.string(index), label + '[' + index + ']');
    if (!item.present) fail(label + '[' + index + ']', 'must be a dense own-data entry');
    appendArrayValue(output, item.value);
  }
  return output;
}function snapshotObservation(value) {
  const snapshot = recordDescriptors(value, 'observation');
  const descriptors = snapshot.descriptors;
  const schema = descriptorEntry(descriptors, 'schema', 'observation.schema');
  const perspectiveSide = descriptorEntry(descriptors, 'perspectiveSide', 'observation.perspectiveSide');
  const units = descriptorEntry(descriptors, 'units', 'observation.units');
  if (!schema.present || schema.value !== PUBLIC_STATE_WIN_OBSERVATION_SCHEMA
      || !perspectiveSide.present || perspectiveSide.value !== 'self'
      || !units.present) {
    fail('observation', 'must be a same-schema self-perspective public state');
  }
  const rows = denseArrayValues(units.value, 'observation.units');
  const safeUnits = [];
  for (let index = 0; index < rows.length; index += 1) {
    appendArrayValue(safeUnits, snapshotUnit(rows[index], index));
  }
  return {
    schema: PUBLIC_STATE_WIN_OBSERVATION_SCHEMA,
    perspectiveSide: 'self',
    units: safeUnits
  };
}function nonnegativeMean(units, field) {
  let sum = 0;
  let count = 0;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!hasOwn(unit, field)) continue;
    sum += unit[field];
    count += 1;
  }
  return { value: count ? sum / count : 0, knownFraction: count / units.length };
}function booleanFraction(units, field) {
  let trueCount = 0;
  let count = 0;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!hasOwn(unit, field)) continue;
    if (unit[field] === true) trueCount += 1;
    count += 1;
  }
  return { value: count ? trueCount / count : 0, knownFraction: count / units.length };
}function amountPerMaxHP(units, field) {
  let amount = 0;
  let maxHP = 0;
  let count = 0;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!hasOwn(unit, field)) continue;
    amount += unit[field];
    maxHP += unit.maxHP;
    count += 1;
  }
  return { value: maxHP > 0 ? amount / maxHP : 0, knownFraction: count / units.length };
}function validateBurnLifecycleTuple(unit, index) {
  const hasBurnTurns = hasOwn(unit, 'burnTurns');
  const hasBurnPenalty = hasOwn(unit, 'burnDamagePenaltyActive');
  const hasBurnPending = hasOwn(unit, 'burnActionPending');
  if (!hasBurnTurns || !hasBurnPenalty) return;
  const burnTurns = unit.burnTurns;
  const burnPenalty = unit.burnDamagePenaltyActive;
  if (burnTurns === 0 && burnPenalty === true) {
    fail('public state units[' + index + '].burnDamagePenaltyActive',
      'has an inconsistent Burn lifecycle tuple');
  }
  if (hasBurnPending && unit.burnActionPending === true) {
    const validPendingTuple = (burnTurns === 0 && burnPenalty === false)
      || (burnTurns === 1 && burnPenalty === true);
    if (!validPendingTuple) {
      fail('public state units[' + index + '].burnActionPending',
        'has an inconsistent Burn lifecycle tuple');
    }
  }
}function summarizeMechanic(units, metric) {
  if (metric.kind === 'boolean_fraction') return booleanFraction(units, metric.field);
  if (metric.kind === 'per_max_hp') return amountPerMaxHP(units, metric.field);
  return nonnegativeMean(units, metric.field);
}

const ADDITIONAL_FEATURE_NAMES = [];
for (let sideIndex = 0; sideIndex < SIDE_IDS.length; sideIndex += 1) {
  const side = SIDE_IDS[sideIndex];
  for (let metricIndex = 0; metricIndex < OPTIONAL_MECHANIC_METRICS.length; metricIndex += 1) {
    const name = side + '_' + OPTIONAL_MECHANIC_METRICS[metricIndex].name;
    ADDITIONAL_FEATURE_NAMES.push(name, name + '_known_fraction');
  }
}
for (let metricIndex = 0; metricIndex < OPTIONAL_MECHANIC_METRICS.length; metricIndex += 1) {
  const name = OPTIONAL_MECHANIC_METRICS[metricIndex].name;
  ADDITIONAL_FEATURE_NAMES.push(name + '_diff', name + '_diff_known');
}
const PUBLIC_STATE_WIN_FEATURE_NAMES = Legacy.PUBLIC_STATE_WIN_FEATURE_NAMES.slice();
for (let index = 0; index < ADDITIONAL_FEATURE_NAMES.length; index += 1) {
  PUBLIC_STATE_WIN_FEATURE_NAMES.push(ADDITIONAL_FEATURE_NAMES[index]);
}
Object.freeze(PUBLIC_STATE_WIN_FEATURE_NAMES);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    const keys = Object.keys(value);
    for (let index = 0; index < keys.length; index += 1) deepFreeze(value[keys[index]]);
    Object.freeze(value);
  }
  return value;
}

const optionalNumericFields = Legacy.PUBLIC_STATE_WIN_FEATURE_CONFIG.optionalNumericFields.slice();
for (let index = 0; index < INTEGER_FIELDS.length; index += 1) {
  if (optionalNumericFields.indexOf(INTEGER_FIELDS[index]) === -1) {
    optionalNumericFields.push(INTEGER_FIELDS[index]);
  }
}
for (let index = 0; index < NUMERIC_FIELDS.length; index += 1) {
  if (optionalNumericFields.indexOf(NUMERIC_FIELDS[index]) === -1) {
    optionalNumericFields.push(NUMERIC_FIELDS[index]);
  }
}
const normalization = {
  ...Legacy.PUBLIC_STATE_WIN_FEATURE_CONFIG.normalization,
  chaosMarks: 'mean of known per-unit nonnegative integer Chaos Marks',
  reviveShieldAmount: 'sum of known Revive shield amounts divided by corresponding maxHP sum',
  reviveShieldTurns: 'mean of known per-unit nonnegative integer Revive shield clocks',
  tauntTurnsRemaining: 'mean of known per-unit integer Taunt owner-turn clocks in the validated 0..2 range',
  booleanMechanics: 'true fraction among observed Boolean values, paired with an explicit known fraction',
  burnLifecycleTuple: 'rejects zero-duration active penalty and pending tuples outside (0,false) or (1,true)'
};
const PUBLIC_STATE_WIN_FEATURE_CONFIG = deepFreeze({
  ...Legacy.PUBLIC_STATE_WIN_FEATURE_CONFIG,
  schema: PUBLIC_STATE_WIN_FEATURE_SCHEMA,
  version: PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION,
  providerId: PUBLIC_STATE_WIN_FEATURE_PROVIDER_ID,
  featureNames: PUBLIC_STATE_WIN_FEATURE_NAMES,
  optionalNumericFields,
  optionalBooleanFields: BOOLEAN_FIELDS,
  normalization,
  exclusions: Legacy.PUBLIC_STATE_WIN_FEATURE_CONFIG.exclusions.concat([
    'Taunt source labels and effect ownership/source semantics'
  ])
});

function buildPublicStateWinFeaturesV2(observation) {
  const safeObservation = snapshotObservation(observation);
  for (let index = 0; index < safeObservation.units.length; index += 1) {
    validateBurnLifecycleTuple(safeObservation.units[index], index);
  }
  const baseFeatures = Legacy.buildPublicStateWinFeatures(safeObservation);
  const unitsBySide = INTRINSICS.objectCreate(null);
  INTRINSICS.objectDefineProperty(unitsBySide, 'self', {
    configurable: true, enumerable: true, writable: true, value: []
  });
  INTRINSICS.objectDefineProperty(unitsBySide, 'opponent', {
    configurable: true, enumerable: true, writable: true, value: []
  });
  for (let index = 0; index < safeObservation.units.length; index += 1) {
    const unit = safeObservation.units[index];
    if (unit.side !== 'self' && unit.side !== 'opponent') {
      fail('public state units[' + index + '].side', 'must be self or opponent');
    }
    appendArrayValue(unitsBySide[unit.side], unit);
  }
  const summaries = INTRINSICS.objectCreate(null);
  const additions = INTRINSICS.objectCreate(null);
  INTRINSICS.objectDefineProperty(summaries, 'self', {
    configurable: true, enumerable: true, writable: true, value: INTRINSICS.objectCreate(null)
  });
  INTRINSICS.objectDefineProperty(summaries, 'opponent', {
    configurable: true, enumerable: true, writable: true, value: INTRINSICS.objectCreate(null)
  });
  for (let sideIndex = 0; sideIndex < SIDE_IDS.length; sideIndex += 1) {
    const side = SIDE_IDS[sideIndex];
    for (let metricIndex = 0; metricIndex < OPTIONAL_MECHANIC_METRICS.length; metricIndex += 1) {
      const metric = OPTIONAL_MECHANIC_METRICS[metricIndex];
      const summary = summarizeMechanic(unitsBySide[side], metric);
      INTRINSICS.objectDefineProperty(summaries[side], metric.name, {
        configurable: true, enumerable: true, writable: true, value: summary
      });
      INTRINSICS.objectDefineProperty(additions, side + '_' + metric.name, {
        configurable: true, enumerable: true, writable: true, value: summary.value
      });
      INTRINSICS.objectDefineProperty(additions, side + '_' + metric.name + '_known_fraction', {
        configurable: true, enumerable: true, writable: true, value: summary.knownFraction
      });
    }
  }
  for (let metricIndex = 0; metricIndex < OPTIONAL_MECHANIC_METRICS.length; metricIndex += 1) {
    const name = OPTIONAL_MECHANIC_METRICS[metricIndex].name;
    const own = summaries.self[name];
    const enemy = summaries.opponent[name];
    const bothKnown = own.knownFraction > 0 && enemy.knownFraction > 0;
    INTRINSICS.objectDefineProperty(additions, name + '_diff', {
      configurable: true, enumerable: true, writable: true,
      value: bothKnown ? own.value - enemy.value : 0
    });
    INTRINSICS.objectDefineProperty(additions, name + '_diff_known', {
      configurable: true, enumerable: true, writable: true, value: bothKnown ? 1 : 0
    });
  }

  const features = INTRINSICS.objectCreate(null);
  for (let index = 0; index < Legacy.PUBLIC_STATE_WIN_FEATURE_NAMES.length; index += 1) {
    const name = Legacy.PUBLIC_STATE_WIN_FEATURE_NAMES[index];
    INTRINSICS.objectDefineProperty(features, name, {
      configurable: true, enumerable: true, writable: true, value: baseFeatures[name]
    });
  }
  for (let index = 0; index < ADDITIONAL_FEATURE_NAMES.length; index += 1) {
    const name = ADDITIONAL_FEATURE_NAMES[index];
    INTRINSICS.objectDefineProperty(features, name, {
      configurable: true, enumerable: true, writable: true, value: additions[name]
    });
  }

  const ordered = INTRINSICS.objectCreate(null);
  for (let index = 0; index < PUBLIC_STATE_WIN_FEATURE_NAMES.length; index += 1) {
    const name = PUBLIC_STATE_WIN_FEATURE_NAMES[index];
    if (!hasOwn(features, name) || !INTRINSICS.numberIsFinite(features[name])) {
      throw new TypeError('public state WPR v2 feature ' + name + ' is missing or non-finite');
    }
    INTRINSICS.objectDefineProperty(ordered, name, {
      configurable: true, enumerable: true, writable: true, value: features[name]
    });
  }
  if (INTRINSICS.keys(features).length !== PUBLIC_STATE_WIN_FEATURE_NAMES.length) {
    throw new TypeError('public state WPR v2 feature output differs from its frozen schema');
  }
  return INTRINSICS.objectFreeze(ordered);
}function createPublicStateWinFeatureProviderIdentity({ sourceSha256 } = {}) {
  if (typeof sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sourceSha256)) {
    throw new TypeError('sourceSha256 must come from the registered public-state WPR v2 module entry');
  }
  return Object.freeze({
    schema: FEATURE_PROVIDER_IDENTITY_SCHEMA,
    id: PUBLIC_STATE_WIN_FEATURE_PROVIDER_ID,
    version: PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION,
    configSha256: Learning.digest(PUBLIC_STATE_WIN_FEATURE_CONFIG),
    sourceSha256: sourceSha256.toLowerCase()
  });
}

module.exports = {
  PUBLIC_STATE_WIN_FEATURE_SCHEMA,
  PUBLIC_STATE_WIN_OBSERVATION_SCHEMA,
  PUBLIC_STATE_WIN_FEATURE_CONFIG,
  PUBLIC_STATE_WIN_FEATURE_NAMES,
  PUBLIC_STATE_WIN_FEATURE_PROVIDER_ID,
  PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION,
  buildPublicStateWinFeaturesV2,
  createPublicStateWinFeatureProviderIdentity
};
