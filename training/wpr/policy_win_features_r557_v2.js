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
  Object.freeze({ field: 'tauntTurnsRemaining', name: 'taunt_turns_remaining_mean', kind: 'mean', integer: true }),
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
  getPrototypeOf: Object.getPrototypeOf,
  getOwnPropertyDescriptors: Object.getOwnPropertyDescriptors,
  getOwnPropertyDescriptor: Reflect.getOwnPropertyDescriptor,
  ownKeys: Reflect.ownKeys,
  objectPrototype: Object.prototype,
  arrayPrototype: Array.prototype
});

function fail(label, reason) {
  throw new TypeError(label + ' ' + reason);
}

function descriptorEntry(descriptors, key, label) {
  let entry;
  try {
    entry = INTRINSICS.getOwnPropertyDescriptor(descriptors, key);
  } catch (_error) {
    fail(label, 'could not be descriptor-snapshotted');
  }
  if (!entry) return { present: false };
  const propertyDescriptor = entry.value;
  let enumerableDescriptor;
  let valueDescriptor;
  try {
    enumerableDescriptor = INTRINSICS.getOwnPropertyDescriptor(propertyDescriptor, 'enumerable');
    valueDescriptor = INTRINSICS.getOwnPropertyDescriptor(propertyDescriptor, 'value');
  } catch (_error) {
    fail(label, 'could not be descriptor-snapshotted');
  }
  if (!enumerableDescriptor || enumerableDescriptor.value !== true || !valueDescriptor) {
    fail(label, 'must be an enumerable own-data property');
  }
  return { present: true, value: valueDescriptor.value };
}

function recordDescriptors(value, label) {
  if (value === null || typeof value !== 'object') fail(label, 'must be a plain own-data record');
  let array;
  let prototype;
  let descriptors;
  try {
    array = INTRINSICS.arrayIsArray(value);
    prototype = INTRINSICS.getPrototypeOf(value);
    descriptors = INTRINSICS.getOwnPropertyDescriptors(value);
  } catch (_error) {
    fail(label, 'could not be descriptor-snapshotted');
  }
  if (array || (prototype !== INTRINSICS.objectPrototype && prototype !== null)) {
    fail(label, 'must be a plain own-data record');
  }
  return descriptors;
}

function isOptionalMechanicField(field) {
  for (let index = 0; index < OPTIONAL_MECHANIC_METRICS.length; index += 1) {
    if (OPTIONAL_MECHANIC_METRICS[index].field === field) return true;
  }
  return false;
}

function validateOptionalValue(field, value, label) {
  if (BOOLEAN_FIELDS.indexOf(field) !== -1) {
    if (typeof value !== 'boolean') fail(label, 'must be an explicit Boolean');
    return;
  }
  if (INTEGER_FIELDS.indexOf(field) !== -1) {
    if (!Number.isSafeInteger(value) || value < 0
        || (field === 'tauntTurnsRemaining' && value > TAUNT_TURNS_REMAINING_MAX)) {
      fail(label, field === 'tauntTurnsRemaining'
        ? 'must be an explicit safe integer between zero and ' + TAUNT_TURNS_REMAINING_MAX
        : 'must be an explicit nonnegative safe integer');
    }
    return;
  }
  if (NUMERIC_FIELDS.indexOf(field) !== -1) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      fail(label, 'must be an explicit finite nonnegative number');
    }
  }
}

function snapshotUnit(value, index) {
  const label = 'public state units[' + index + ']';
  const descriptors = recordDescriptors(value, label);
  const forbiddenFields = ['id', 'actorPrivate', 'playerId', 'userId'];
  for (let fieldIndex = 0; fieldIndex < forbiddenFields.length; fieldIndex += 1) {
    let forbidden;
    try {
      forbidden = INTRINSICS.getOwnPropertyDescriptor(descriptors, forbiddenFields[fieldIndex]);
    } catch (_error) {
      fail(label, 'could not inspect structural privacy fields');
    }
    if (forbidden) fail(label, 'crossed the structural public projection boundary');
  }

  const output = Object.create(null);
  const ownKeys = INTRINSICS.ownKeys(descriptors);
  for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
    const key = ownKeys[keyIndex];
    if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(KNOWN_UNIT_FIELDS, key)) continue;
    const field = descriptorEntry(descriptors, key, label + '.' + key);
    if (!field.present) continue;
    if (isOptionalMechanicField(key) || INTEGER_FIELDS.indexOf(key) !== -1) {
      validateOptionalValue(key, field.value, label + '.' + key);
    }
    Object.defineProperty(output, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: field.value
    });
  }
  const hasPoisonTurns = Object.prototype.hasOwnProperty.call(output, 'poisonTurns');
  const hasPoisoned = Object.prototype.hasOwnProperty.call(output, 'poisoned');
  if (hasPoisonTurns && hasPoisoned
      && ((output.poisonTurns > 0) !== output.poisoned)) {
    fail(label, 'Poison counter and boolean state disagree');
  }
  return output;
}

function denseArrayValues(value, label) {
  let isArray;
  let prototype;
  let descriptors;
  try {
    isArray = INTRINSICS.arrayIsArray(value);
    prototype = INTRINSICS.getPrototypeOf(value);
    descriptors = isArray ? INTRINSICS.getOwnPropertyDescriptors(value) : null;
  } catch (_error) {
    fail(label, 'could not be descriptor-snapshotted');
  }
  if (!isArray || prototype !== INTRINSICS.arrayPrototype || !descriptors) {
    fail(label, 'must be an ordinary dense array');
  }
  let lengthEntry;
  try {
    lengthEntry = INTRINSICS.getOwnPropertyDescriptor(descriptors, 'length');
  } catch (_error) {
    fail(label, 'length could not be descriptor-snapshotted');
  }
  const lengthDescriptor = lengthEntry && lengthEntry.value;
  const lengthValue = lengthDescriptor
    && INTRINSICS.getOwnPropertyDescriptor(lengthDescriptor, 'value');
  const length = lengthValue && lengthValue.value;
  const keys = INTRINSICS.ownKeys(descriptors);
  if (!lengthEntry || !lengthValue || !Number.isSafeInteger(length) || length < 0
      || length > 10000 || keys.length !== length + 1) {
    fail(label, 'must be a bounded ordinary dense array');
  }
  const output = [];
  for (let index = 0; index < length; index += 1) {
    const item = descriptorEntry(descriptors, String(index), label + '[' + index + ']');
    if (!item.present) fail(label + '[' + index + ']', 'must be a dense own-data entry');
    output.push(item.value);
  }
  return output;
}

function snapshotObservation(value) {
  const descriptors = recordDescriptors(value, 'observation');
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
    safeUnits.push(snapshotUnit(rows[index], index));
  }
  return {
    schema: PUBLIC_STATE_WIN_OBSERVATION_SCHEMA,
    perspectiveSide: 'self',
    units: safeUnits
  };
}

function nonnegativeMean(units, field) {
  let sum = 0;
  let count = 0;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!Object.prototype.hasOwnProperty.call(unit, field)) continue;
    sum += unit[field];
    count += 1;
  }
  return {
    value: count ? sum / count : 0,
    knownFraction: count / units.length
  };
}

function booleanFraction(units, field) {
  let trueCount = 0;
  let count = 0;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!Object.prototype.hasOwnProperty.call(unit, field)) continue;
    if (unit[field] === true) trueCount += 1;
    count += 1;
  }
  return {
    value: count ? trueCount / count : 0,
    knownFraction: count / units.length
  };
}

function amountPerMaxHP(units, field) {
  let amount = 0;
  let maxHP = 0;
  let count = 0;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!Object.prototype.hasOwnProperty.call(unit, field)) continue;
    amount += unit[field];
    maxHP += unit.maxHP;
    count += 1;
  }
  return {
    value: maxHP > 0 ? amount / maxHP : 0,
    knownFraction: count / units.length
  };
}

function validateBurnLifecycleTuple(unit, index) {
  const hasBurnTurns = Object.prototype.hasOwnProperty.call(unit, 'burnTurns');
  const hasBurnPenalty = Object.prototype.hasOwnProperty.call(unit, 'burnDamagePenaltyActive');
  const hasBurnPending = Object.prototype.hasOwnProperty.call(unit, 'burnActionPending');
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
}

function summarizeMechanic(units, metric) {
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
  const unitsBySide = { self: [], opponent: [] };
  for (let index = 0; index < safeObservation.units.length; index += 1) {
    const unit = safeObservation.units[index];
    unitsBySide[unit.side].push(unit);
  }
  const summaries = { self: {}, opponent: {} };
  const additions = {};
  for (let sideIndex = 0; sideIndex < SIDE_IDS.length; sideIndex += 1) {
    const side = SIDE_IDS[sideIndex];
    for (let metricIndex = 0; metricIndex < OPTIONAL_MECHANIC_METRICS.length; metricIndex += 1) {
      const metric = OPTIONAL_MECHANIC_METRICS[metricIndex];
      const summary = summarizeMechanic(unitsBySide[side], metric);
      summaries[side][metric.name] = summary;
      additions[side + '_' + metric.name] = summary.value;
      additions[side + '_' + metric.name + '_known_fraction'] = summary.knownFraction;
    }
  }
  for (let metricIndex = 0; metricIndex < OPTIONAL_MECHANIC_METRICS.length; metricIndex += 1) {
    const name = OPTIONAL_MECHANIC_METRICS[metricIndex].name;
    const own = summaries.self[name];
    const enemy = summaries.opponent[name];
    const bothKnown = own.knownFraction > 0 && enemy.knownFraction > 0;
    additions[name + '_diff'] = bothKnown ? own.value - enemy.value : 0;
    additions[name + '_diff_known'] = bothKnown ? 1 : 0;
  }

  const features = {};
  for (let index = 0; index < Legacy.PUBLIC_STATE_WIN_FEATURE_NAMES.length; index += 1) {
    const name = Legacy.PUBLIC_STATE_WIN_FEATURE_NAMES[index];
    features[name] = baseFeatures[name];
  }
  for (let index = 0; index < ADDITIONAL_FEATURE_NAMES.length; index += 1) {
    const name = ADDITIONAL_FEATURE_NAMES[index];
    features[name] = additions[name];
  }

  const ordered = {};
  for (let index = 0; index < PUBLIC_STATE_WIN_FEATURE_NAMES.length; index += 1) {
    const name = PUBLIC_STATE_WIN_FEATURE_NAMES[index];
    if (!Object.prototype.hasOwnProperty.call(features, name) || !Number.isFinite(features[name])) {
      throw new TypeError('public state WPR v2 feature ' + name + ' is missing or non-finite');
    }
    ordered[name] = features[name];
  }
  if (Object.keys(features).length !== PUBLIC_STATE_WIN_FEATURE_NAMES.length) {
    throw new TypeError('public state WPR v2 feature output differs from its frozen schema');
  }
  return Object.freeze(ordered);
}

function createPublicStateWinFeatureProviderIdentity({ sourceSha256 } = {}) {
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
