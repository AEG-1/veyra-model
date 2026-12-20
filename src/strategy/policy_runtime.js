'use strict';
const POLICY_RUNTIME_INTRINSICS = Object.freeze({
  reflectApply: Reflect.apply,
  arrayIsArray: Array.isArray,
  arrayConstructor: Array,
  arrayMap: Array.prototype.map,
  arrayFilter: Array.prototype.filter,
  arrayFlatMap: Array.prototype.flatMap,
  arraySlice: Array.prototype.slice,
  arrayIncludes: Array.prototype.includes,
  setConstructor: Set,
  setHas: Set.prototype.has,
  setAdd: Set.prototype.add,
  stringConstructor: String,
  stringTrim: String.prototype.trim,
  stringMatch: String.prototype.match,
  stringStartsWith: String.prototype.startsWith,
  numberIsSafeInteger: Number.isSafeInteger,
  numberIsFinite: Number.isFinite,
  numberConstructor: Number,
  objectGetOwnPropertyDescriptor: Object.getOwnPropertyDescriptor,
  objectGetPrototypeOf: Object.getPrototypeOf,
  objectConstructor: Object,
  objectPrototype: Object.prototype,
  arrayPrototype: Array.prototype,
  objectCreate: Object.create,
  objectFreeze: Object.freeze,
  objectKeys: Object.keys,
  arraySome: Array.prototype.some,
  arrayReduce: Array.prototype.reduce,
  arraySort: Array.prototype.sort,
  reflectObject: Reflect,
  typeErrorConstructor: TypeError,
  objectDefineProperty: Object.defineProperty,
  reflectOwnKeys: Reflect.ownKeys,
  objectHasOwnProperty: Object.prototype.hasOwnProperty,
  weakMapConstructor: WeakMap,
  weakMapGet: WeakMap.prototype.get,
  weakMapSet: WeakMap.prototype.set
});
const POLICY_SNAPSHOT_INHERITED_FIELDS = new POLICY_RUNTIME_INTRINSICS.weakMapConstructor();
function runtimeArrayIsArray(value) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(
    POLICY_RUNTIME_INTRINSICS.arrayIsArray, null, [value]);
}
function policyIsArray(value) {
  try {
    return {
      status: 'data',
      value: POLICY_RUNTIME_INTRINSICS.reflectApply(
        POLICY_RUNTIME_INTRINSICS.arrayIsArray, Array, [value])
    };
  } catch (_reflectionError) {
    return { status: 'reflection_failure', value: false };
  }
}

function policyInheritedFieldStatus(record, field) {
  const seen = [];
  let current = record;
  for (let depth = 0; depth < 32; depth += 1) {
    let prototype;
    try {
      prototype = POLICY_RUNTIME_INTRINSICS.objectGetPrototypeOf(current);
    } catch (_reflectionError) {
      return 'reflection_failure';
    }
    if (prototype === null) return 'absent';
    for (let index = 0; index < seen.length; index += 1) {
      if (seen[index] === prototype) return 'reflection_failure';
    }
    seen[seen.length] = prototype;
    let descriptor;
    try {
      descriptor = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(prototype, field);
    } catch (_reflectionError) {
      return 'reflection_failure';
    }
    if (descriptor) return 'inherited';
    current = prototype;
  }
  return 'reflection_failure';
}

function policySnapshotDenseArray(value, maximumLength = 64) {
  const arrayCheck = policyIsArray(value);
  if (arrayCheck.status !== 'data') {
    return { status: arrayCheck.status, value: [] };
  }
  if (arrayCheck.value !== true) return { status: 'malformed', value: [] };

  let lengthDescriptor;
  try {
    lengthDescriptor = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(value, 'length');
  } catch (_reflectionError) {
    return { status: 'reflection_failure', value: [] };
  }
  if (!lengthDescriptor
      || !POLICY_RUNTIME_INTRINSICS.reflectApply(
        POLICY_RUNTIME_INTRINSICS.objectHasOwnProperty, lengthDescriptor, ['value'])
      || lengthDescriptor.enumerable !== false
      || !POLICY_RUNTIME_INTRINSICS.numberIsSafeInteger(lengthDescriptor.value)
      || lengthDescriptor.value < 0
      || lengthDescriptor.value > maximumLength) {
    return { status: 'invalid_length', value: [] };
  }

  const snapshot = new POLICY_RUNTIME_INTRINSICS.arrayConstructor(lengthDescriptor.value);
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    let descriptor;
    try {
      descriptor = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(value, `${index}`);
    } catch (_reflectionError) {
      return { status: 'reflection_failure', value: [] };
    }
    if (!descriptor) return { status: 'sparse', value: [] };
    if (descriptor.enumerable !== true) return { status: 'non_enumerable', value: [] };
    if (!POLICY_RUNTIME_INTRINSICS.reflectApply(
      POLICY_RUNTIME_INTRINSICS.objectHasOwnProperty, descriptor, ['value']
    )) {
      return { status: 'accessor', value: [] };
    }
    snapshot[index] = descriptor.value;
  }
  return { status: 'data', value: snapshot };
}

function runtimeArrayMap(value, callback) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(POLICY_RUNTIME_INTRINSICS.arrayMap, value, [callback]);
}
function runtimeArrayFilter(value, callback) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(POLICY_RUNTIME_INTRINSICS.arrayFilter, value, [callback]);
}
function runtimeArrayFlatMap(value, callback) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(POLICY_RUNTIME_INTRINSICS.arrayFlatMap, value, [callback]);
}
function runtimeArraySlice(value) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(POLICY_RUNTIME_INTRINSICS.arraySlice, value, []);
}
function runtimeArrayIncludes(value, item) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(POLICY_RUNTIME_INTRINSICS.arrayIncludes, value, [item]);
}
function runtimeSetHas(value, item) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(POLICY_RUNTIME_INTRINSICS.setHas, value, [item]);
}
function runtimeSetAdd(value, item) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(POLICY_RUNTIME_INTRINSICS.setAdd, value, [item]);
}
function runtimeStringTrim(value) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(POLICY_RUNTIME_INTRINSICS.stringTrim, value, []);
}
function runtimeStringStartsWith(value, prefix) {
  return POLICY_RUNTIME_INTRINSICS.reflectApply(POLICY_RUNTIME_INTRINSICS.stringStartsWith, value, [prefix]);
}
function runtimeArrayConcat(left, right) {
  const output = new Array(left.length + right.length);
  for (let index = 0; index < left.length; index += 1) output[index] = left[index];
  for (let index = 0; index < right.length; index += 1) output[left.length + index] = right[index];
  return output;
}
function runtimeBuildSet(values) {
  const result = new POLICY_RUNTIME_INTRINSICS.setConstructor();
  if (values) {
    for (let index = 0; index < values.length; index += 1) runtimeSetAdd(result, values[index]);
  }
  return result;
}
function runtimeUniqueStrings(values) {
  const output = [];
  const seen = new POLICY_RUNTIME_INTRINSICS.setConstructor();
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (typeof value === 'string' && !runtimeSetHas(seen, value)) {
      runtimeSetAdd(seen, value);
      output[output.length] = value;
    }
  }
  return output;
}
const strategicPolicy = __require("src/strategy/strategic_policy.js");
const { snapshotCombatantsPreservingExistingOwnership } = __require("src/core/effects.js");
const StrategicObservation = __require("src/strategy/strategic_observation.js");
const ModelInference = __require("src/strategy/model_inference.js");
const CanonicalHash = __require("src/core/sha256.js");
const model = __require("training/models/r455/model.json");
const MODEL_ID = 'R455';
const MODEL_SHA256 = 'ea79917ba91fd1bbecfb6921f70308d716b4b776c29d1bec251cace00a8790e9';
if (!model || model.modelSha256 !== MODEL_SHA256 || model.featureNames?.length !== 66) {
  const error = new Error('R455 compact model artifact identity mismatch');
  error.code = 'VEYRA_RUNTIME_MODEL_IDENTITY_MISMATCH';
  throw error;
}
const slug = value => POLICY_RUNTIME_INTRINSICS.stringConstructor(value).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const actorClassFeatures = runtimeArrayFilter(model.featureNames, name => runtimeStringStartsWith(name, 'actorClass_'));
const skillFeatures = runtimeArrayFilter(model.featureNames, name => runtimeStringStartsWith(name, 'skill_'));

const OWNER_PRIVATE_ACTION_FEATURE_SCHEMA = 'veyra.owner_private_action_features.r244.v7';
const OWNER_PRIVATE_ACTION_FEATURE_SUFFIXES = Object.freeze([
  'SourceFractionOfMaxHP', 'EngineFractionOfMaxHP',
  'Known', 'Missing', 'Null', 'Malformed', 'Uninspectable',
  'ProvenanceR244', 'ProvenanceSourceFieldState', 'ProvenanceEngineState',
  'ProvenanceInvalid', 'ProvenanceUninspectable', 'ProvenanceMissing',
  'SourceAttackInteraction', 'SourceNativeInteraction',
  'EngineAttackInteraction', 'EngineNativeInteraction'
]);
const OWNER_PRIVATE_ACTION_FEATURE_NAMES = [];
for (let profileIndex = 0;
    profileIndex < StrategicObservation.R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS.length;
    profileIndex += 1) {
  const channelName = StrategicObservation.R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS[profileIndex].engineField;
  for (let suffixIndex = 0; suffixIndex < OWNER_PRIVATE_ACTION_FEATURE_SUFFIXES.length; suffixIndex += 1) {
    OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
      'actorPrivateR244_' + channelName + OWNER_PRIVATE_ACTION_FEATURE_SUFFIXES[suffixIndex]
    );
  }
}
const OWNER_PRIVATE_ACTION_SCALE_FEATURE_SUFFIXES = Object.freeze([
  'Known', 'Missing', 'Null', 'Malformed', 'Uninspectable'
]);
for (let suffixIndex = 0; suffixIndex < OWNER_PRIVATE_ACTION_SCALE_FEATURE_SUFFIXES.length; suffixIndex += 1) {
  const suffix = OWNER_PRIVATE_ACTION_SCALE_FEATURE_SUFFIXES[suffixIndex];
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push('actorPrivateR244_sourceMaxHpScale' + suffix);
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push('actorPrivateR244_engineMaxHpScale' + suffix);
}
const OWNER_PRIVATE_R420_BINDING_FEATURE_SUFFIXES = Object.freeze([
  'Bound', 'Missing', 'Stale', 'SkillMismatch', 'Uninspectable'
]);
const OWNER_PRIVATE_R420_NUMERIC_READINESS_FIELDS = Object.freeze([
  'cooldownRemaining', 'chargesRemaining'
]);
const OWNER_PRIVATE_R420_NUMERIC_READINESS_SUFFIXES = Object.freeze([
  'Value', 'Known', 'Zero', 'Missing', 'Null', 'Malformed',
  'Accessor', 'Inherited', 'NonEnumerable', 'MultipleAliases',
  'NumericString', 'Uninspectable'
]);
const OWNER_PRIVATE_R420_AVAILABLE_SUFFIXES = Object.freeze([
  'True', 'False', 'Missing', 'Null', 'Malformed',
  'Accessor', 'Inherited', 'NonEnumerable', 'MultipleAliases', 'Uninspectable'
]);
for (let suffixIndex = 0; suffixIndex < OWNER_PRIVATE_R420_BINDING_FEATURE_SUFFIXES.length; suffixIndex += 1) {
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
    'actorPrivateR420_readinessBinding' + OWNER_PRIVATE_R420_BINDING_FEATURE_SUFFIXES[suffixIndex]
  );
}
for (let fieldIndex = 0; fieldIndex < OWNER_PRIVATE_R420_NUMERIC_READINESS_FIELDS.length; fieldIndex += 1) {
  const field = OWNER_PRIVATE_R420_NUMERIC_READINESS_FIELDS[fieldIndex];
  for (let suffixIndex = 0; suffixIndex < OWNER_PRIVATE_R420_NUMERIC_READINESS_SUFFIXES.length; suffixIndex += 1) {
    OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
      'actorPrivateR420_' + field + OWNER_PRIVATE_R420_NUMERIC_READINESS_SUFFIXES[suffixIndex]
    );
  }
}
for (let suffixIndex = 0; suffixIndex < OWNER_PRIVATE_R420_AVAILABLE_SUFFIXES.length; suffixIndex += 1) {
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
    'actorPrivateR420_available' + OWNER_PRIVATE_R420_AVAILABLE_SUFFIXES[suffixIndex]
  );
}
const OWNER_PRIVATE_R422_TOKEN_DESCRIPTOR_BINDING_SUFFIXES = Object.freeze([
  'Bound', 'Stale', 'SkillMismatch', 'Uninspectable'
]);
const OWNER_PRIVATE_R422_TOKEN_DESCRIPTOR_NUMERIC_SUFFIXES = Object.freeze([
  'Value', 'Known', 'Zero', 'Missing', 'Null', 'False', 'EmptyString',
  'WhitespaceString', 'Malformed', 'Accessor', 'Inherited', 'NonEnumerable',
  'MultipleAliases', 'Uninspectable'
]);
const OWNER_PRIVATE_R422_TOKEN_DESCRIPTOR_MODE_SUFFIXES = Object.freeze([
  'Observed', 'Missing', 'Null', 'False', 'EmptyString', 'WhitespaceString',
  'Malformed', 'Accessor', 'Inherited', 'NonEnumerable', 'MultipleAliases',
  'Uninspectable'
]);
for (let suffixIndex = 0;
  suffixIndex < OWNER_PRIVATE_R422_TOKEN_DESCRIPTOR_BINDING_SUFFIXES.length;
  suffixIndex += 1) {
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
    'actorPrivateR422_tokenDescriptorBinding'
      + OWNER_PRIVATE_R422_TOKEN_DESCRIPTOR_BINDING_SUFFIXES[suffixIndex]
  );
}
for (let suffixIndex = 0;
  suffixIndex < OWNER_PRIVATE_R422_TOKEN_DESCRIPTOR_NUMERIC_SUFFIXES.length;
  suffixIndex += 1) {
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
    'actorPrivateR422_freeTokenChance'
      + OWNER_PRIVATE_R422_TOKEN_DESCRIPTOR_NUMERIC_SUFFIXES[suffixIndex]
  );
}
for (let suffixIndex = 0;
  suffixIndex < OWNER_PRIVATE_R422_TOKEN_DESCRIPTOR_MODE_SUFFIXES.length;
  suffixIndex += 1) {
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
    'actorPrivateR422_freeTokenChanceMode'
      + OWNER_PRIVATE_R422_TOKEN_DESCRIPTOR_MODE_SUFFIXES[suffixIndex]
  );
}

const OWNER_PRIVATE_R422_PAGE_ALLOWED_MODES_BINDING_SUFFIXES = Object.freeze([
  'Bound', 'Stale', 'SkillMismatch', 'Uninspectable'
]);
const OWNER_PRIVATE_R422_PAGE_ALLOWED_MODES_STATE_SUFFIXES = Object.freeze([
  'Known', 'Empty', 'Null', 'Missing', 'Malformed', 'Accessor', 'Inherited',
  'NonEnumerable', 'MultipleAliases', 'Uninspectable'
]);
const OWNER_PRIVATE_R422_PAGE_ALLOWED_MODES_VALUE_SUFFIXES = Object.freeze([
  'IncludesSolo', 'IncludesTeam', 'IncludesOther', 'ValueCount',
  'RosterModeSolo', 'RosterModeTeam', 'RosterModeUnknown',
  'MatchesRosterMode', 'NotListedForRosterMode'
]);
for (let suffixIndex = 0;
    suffixIndex < OWNER_PRIVATE_R422_PAGE_ALLOWED_MODES_BINDING_SUFFIXES.length;
    suffixIndex += 1) {
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
    'actorPrivateR422_pageAllowedModesBinding'
      + OWNER_PRIVATE_R422_PAGE_ALLOWED_MODES_BINDING_SUFFIXES[suffixIndex]
  );
}
for (let suffixIndex = 0;
    suffixIndex < OWNER_PRIVATE_R422_PAGE_ALLOWED_MODES_STATE_SUFFIXES.length;
    suffixIndex += 1) {
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
    'actorPrivateR422_pageAllowedModes'
      + OWNER_PRIVATE_R422_PAGE_ALLOWED_MODES_STATE_SUFFIXES[suffixIndex]
  );
}
for (let suffixIndex = 0;
    suffixIndex < OWNER_PRIVATE_R422_PAGE_ALLOWED_MODES_VALUE_SUFFIXES.length;
    suffixIndex += 1) {
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
    'actorPrivateR422_pageAllowedModes'
      + OWNER_PRIVATE_R422_PAGE_ALLOWED_MODES_VALUE_SUFFIXES[suffixIndex]
  );
}
const OWNER_PRIVATE_R244_EFFECT_BINDING_SUFFIXES = Object.freeze([
  'Bound', 'Unavailable', 'Uninspectable'
]);
const OWNER_PRIVATE_R244_EFFECT_NUMERIC_SUFFIXES = Object.freeze([
  'Value', 'Known', 'Zero', 'Missing', 'Null', 'Malformed',
  'Accessor', 'Inherited', 'Uninspectable'
]);
const OWNER_PRIVATE_R244_EFFECT_BOOLEAN_SUFFIXES = Object.freeze([
  'True', 'False', 'Known', 'Missing', 'Null', 'Malformed',
  'Accessor', 'Inherited', 'Uninspectable'
]);
const OWNER_PRIVATE_R244_EFFECT_SOURCE_SUFFIXES = Object.freeze([
  'Taunt', 'RampageHowl', 'Observed', 'Null', 'Missing',
  'Malformed', 'Accessor', 'Inherited', 'Uninspectable'
]);
for (let suffixIndex = 0; suffixIndex < OWNER_PRIVATE_R244_EFFECT_BINDING_SUFFIXES.length; suffixIndex += 1) {
  OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
    'actorPrivateR244_effectStateBinding' + OWNER_PRIVATE_R244_EFFECT_BINDING_SUFFIXES[suffixIndex]
  );
}
for (let index = 0; index < StrategicObservation.R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS.length; index += 1) {
  const spec = StrategicObservation.R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS[index];
  const suffixes = spec.valueKind === 'boolean' ? OWNER_PRIVATE_R244_EFFECT_BOOLEAN_SUFFIXES
    : spec.valueKind === 'taunt_source' ? OWNER_PRIVATE_R244_EFFECT_SOURCE_SUFFIXES
      : OWNER_PRIVATE_R244_EFFECT_NUMERIC_SUFFIXES;
  for (let suffixIndex = 0; suffixIndex < suffixes.length; suffixIndex += 1) {
    OWNER_PRIVATE_ACTION_FEATURE_NAMES.push(
      'actorPrivateR244_' + spec.engineField + suffixes[suffixIndex]
    );
  }
}
Object.freeze(OWNER_PRIVATE_ACTION_FEATURE_NAMES);
const OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES =
  Object.freeze(runtimeArrayConcat(model.featureNames, OWNER_PRIVATE_ACTION_FEATURE_NAMES));

const OWNER_PRIVATE_ACTION_RESEARCH_MODEL_SCHEMA =
  'veyra.owner_private_action_value_research_model.r244.v1';
const OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID =
  'veyra.owner_private_action_value_features.r244';
const OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_VERSION = 'r244-owner-private-v1';
const OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256 =
  CanonicalHash.sha256Hex(CanonicalHash.stable({
    schema: 'veyra.owner_private_action_value_provider_config.r244.v1',
    providerVersion: OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_VERSION,
    featureSchema: OWNER_PRIVATE_ACTION_FEATURE_SCHEMA,
    featureNames: OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES,
    publicModelSha256: MODEL_SHA256,
    actorProfileSchema: 'veyra.actor_observation.r244.v1',
    selectorInputSchema: 'r266_actor_observable_selector_input_v1'
  }));
const OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_IMPLEMENTATION_SHA256 =
  CanonicalHash.sha256Hex(CanonicalHash.stable({
    schema: 'veyra.callback_implementation_binding_r370.v1',
    id: OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID,
    configSha256: OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256,
    implementationSource: Function.prototype.toString.call(buildOwnerPrivateActionValueFeatures)
  }));

const REQUIRED_ACTOR_FEATURE_FIELDS = Object.freeze([
  'hp', 'maxHP', 'shield', 'resource', 'resourceMax', 'tokens', 'tokensMax'
]);
const POSITIVE_ACTOR_FEATURE_MAXIMA = runtimeBuildSet(['maxHP', 'resourceMax', 'tokensMax']);

function policyReadOwnDataField(record, field) {
  if (!record || typeof record !== 'object') {
    return { status: 'invalid_record', value: undefined };
  }
  const arrayCheck = policyIsArray(record);
  if (arrayCheck.status !== 'data') {
    return { status: arrayCheck.status, value: undefined };
  }
  if (arrayCheck.value) return { status: 'invalid_record', value: undefined };

  let descriptor;
  try {
    descriptor = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(record, field);
  } catch (_reflectionError) {
    return { status: 'reflection_failure', value: undefined };
  }
  if (!descriptor) {
    // The shared Effects row snapshot removes caller prototypes before Engine
    // materialization. Restore the original inherited-vs-missing distinction
    // only in this private knownness channel; never reattach the caller chain.
    if (POLICY_SNAPSHOT_INHERITED_FIELDS) {
      const inheritedFields = POLICY_RUNTIME_INTRINSICS.reflectApply(
        POLICY_RUNTIME_INTRINSICS.weakMapGet,
        POLICY_SNAPSHOT_INHERITED_FIELDS,
        [record]
      );
      if (inheritedFields) {
        for (let index = 0; index < inheritedFields.length; index += 1) {
          if (inheritedFields[index] === field) {
            return { status: 'inherited', value: undefined };
          }
        }
      }
    }
    const inherited = policyInheritedFieldStatus(record, field);
    return {
      status: inherited === 'absent' ? 'missing' : inherited,
      value: undefined
    };
  }
  if (!POLICY_RUNTIME_INTRINSICS.reflectApply(
    POLICY_RUNTIME_INTRINSICS.objectHasOwnProperty, descriptor, ['value']
  )) {
    return { status: 'accessor', value: undefined };
  }
  return { status: 'data', value: descriptor.value };
}

function policyReadOwnEnumerableDataField(record, field) {
  if (!record || typeof record !== 'object') return { status: 'invalid_record', value: undefined };
  const arrayCheck = policyIsArray(record);
  if (arrayCheck.status !== 'data') return { status: arrayCheck.status, value: undefined };
  if (arrayCheck.value) return { status: 'invalid_record', value: undefined };
  let descriptor;
  try {
    descriptor = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(record, field);
  } catch (_reflectionError) {
    return { status: 'reflection_failure', value: undefined };
  }
  if (!descriptor) {
    const inherited = policyInheritedFieldStatus(record, field);
    return { status: inherited === 'absent' ? 'missing' : inherited, value: undefined };
  }
  if (!POLICY_RUNTIME_INTRINSICS.reflectApply(
    POLICY_RUNTIME_INTRINSICS.objectHasOwnProperty, descriptor, ['value']
  )) return { status: 'accessor', value: undefined };
  if (descriptor.enumerable !== true) return { status: 'non_enumerable', value: undefined };
  return { status: 'data', value: descriptor.value };
}

function captureActorFeatureProfile(actor, { allowUnknownMaxHpScale = false } = {}) {
  const unknownInputs = [];
  const profile = {};
  if (!actor || typeof actor !== 'object') {
    return {
      profile,
      unknownInputs: [{ field: 'actor', state: 'missing_actor_profile' }]
    };
  }
  const actorArrayCheck = policyIsArray(actor);
  if (actorArrayCheck.status !== 'data' || actorArrayCheck.value) {
    return {
      profile,
      unknownInputs: [{
        field: 'actor',
        state: actorArrayCheck.status === 'data' ? 'invalid_record' : actorArrayCheck.status
      }]
    };
  }
  for (let fieldIndex = 0; fieldIndex < REQUIRED_ACTOR_FEATURE_FIELDS.length; fieldIndex += 1) {
    const field = REQUIRED_ACTOR_FEATURE_FIELDS[fieldIndex];
    const captured = policyReadOwnDataField(actor, field);
    if (field === 'maxHP' && allowUnknownMaxHpScale) {
      // The opt-in v2 provider has separate source and Engine scale-knownness
      // channels. Keep an invalid Engine scale as a zero base-feature
      // placeholder here; the public R455 API remains strict below.
      if (captured.status === 'data'
          && typeof captured.value === 'number'
          && POLICY_RUNTIME_INTRINSICS.numberIsFinite(captured.value)
          && captured.value > 0) {
        profile.maxHP = captured.value;
      } else {
        profile.maxHP = null;
      }
      continue;
    }
    if (captured.status !== 'data') {
      unknownInputs.push({ field, state: captured.status });
      continue;
    }
    const value = captured.value;
    profile[field] = value;
    if (value === null) {
      unknownInputs.push({ field, state: 'explicit_null' });
      continue;
    }
    if (typeof value !== 'number' || !POLICY_RUNTIME_INTRINSICS.numberIsFinite(value) || value < 0) {
      unknownInputs.push({ field, state: 'malformed' });
      continue;
    }
    if (runtimeSetHas(POSITIVE_ACTOR_FEATURE_MAXIMA, field) && value <= 0) {
      unknownInputs.push({ field, state: 'nonpositive_maximum' });
    }
  }
  if (typeof profile.tokens === 'number' && POLICY_RUNTIME_INTRINSICS.numberIsFinite(profile.tokens)
      && typeof profile.tokensMax === 'number' && POLICY_RUNTIME_INTRINSICS.numberIsFinite(profile.tokensMax)
      && profile.tokens > profile.tokensMax) {
    unknownInputs.push({ field: 'tokens', state: 'exceeds_maximum' });
  }
  const classField = policyReadOwnDataField(actor, 'class');
  if (classField.status !== 'data') {
    unknownInputs.push({ field: 'class', state: classField.status });
  } else {
    profile.class = classField.value;
    if (typeof classField.value !== 'string' || !runtimeStringTrim(classField.value)) {
      unknownInputs.push({ field: 'class', state: 'missing_or_malformed' });
    } else if (!runtimeArrayIncludes(actorClassFeatures, 'actorClass_' + slug(classField.value))) {
      unknownInputs.push({ field: 'class', state: 'not_in_model_vocabulary' });
    }
  }
  return { profile, unknownInputs };
}

function collectUnknownActorFeatureInputs(actor) {
  return captureActorFeatureProfile(actor).unknownInputs;
}

function throwActorFeatureKnownnessError(unknownInputs) {
  if (!unknownInputs.length) return;
  const error = new TypeError('R455 action-value features require complete, supported actor inputs and model vocabulary');
  error.code = 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE';
  error.unknownInputs = unknownInputs;
  throw error;
}

function buildActionValueFeaturesInternal(observation, candidate, { allowUnknownMaxHpScale = false } = {}) {
  const unknownInputs = [];
  const unitsField = policyReadOwnDataField(observation, 'units');
  const unitsSnapshot = unitsField.status === 'data'
    ? policySnapshotDenseArray(unitsField.value)
    : { status: unitsField.status, value: [] };
  const units = unitsSnapshot.value;
  if (unitsSnapshot.status !== 'data') {
    unknownInputs.push({ field: 'units', state: unitsSnapshot.status });
  }
  const perspectiveField = policyReadOwnDataField(observation, 'perspective');
  const actorRefField = perspectiveField.status === 'data'
    ? policyReadOwnDataField(perspectiveField.value, 'actorRef')
    : { status: perspectiveField.status, value: undefined };
  const actorRef = actorRefField.status === 'data' ? actorRefField.value : undefined;
  const hasActorRef = typeof actorRef === 'string' && runtimeStringTrim(actorRef).length > 0;
  const actorMatches = [];
  if (hasActorRef) {
    for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
      const unit = units[unitIndex];
      const refField = policyReadOwnDataField(unit, 'ref');
      if (refField.status === 'data'
          && typeof refField.value === 'string' && refField.value === actorRef) {
        actorMatches[actorMatches.length] = unit;
      }
    }
  }
  const actor = actorMatches.length === 1 ? actorMatches[0] : null;
  const actorPublicField = actor
    ? policyReadOwnDataField(actor, 'public')
    : { status: 'missing', value: undefined };
  const actorProfile = actorPublicField.status === 'data'
    ? captureActorFeatureProfile(actorPublicField.value, { allowUnknownMaxHpScale })
    : {
      profile: {},
      unknownInputs: [{
        field: 'public',
        state: actorPublicField.status === 'missing' ? 'missing' : actorPublicField.status
      }]
    };
  const actorPublic = actorProfile.profile;
  for (let index = 0; index < actorProfile.unknownInputs.length; index += 1) {
    unknownInputs.push(actorProfile.unknownInputs[index]);
  }
  if (actorMatches.length !== 1) {
    unknownInputs.push({
      field: 'actorRef',
      state: actorMatches.length ? 'ambiguous_actor_reference' : 'missing_actor_reference'
    });
  }
  // Living fractions are learned features, so unknown life state must not be
  // collapsed into "dead". Read each row and public alive flag from own data
  // descriptors; the feature boundary must not execute source accessors.
  const unitFacts = [];
  for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
    const unit = units[unitIndex];
    const unitArrayCheck = policyIsArray(unit);
    if (!unit || typeof unit !== 'object'
        || unitArrayCheck.status !== 'data' || unitArrayCheck.value) {
      unknownInputs.push({
        field: 'alive',
        state: unitArrayCheck.status === 'data' ? 'malformed_unit' : unitArrayCheck.status
      });
      continue;
    }
    const sideField = policyReadOwnDataField(unit, 'side');
    let side = null;
    if (sideField.status !== 'data') {
      unknownInputs.push({
        field: 'side',
        state: sideField.status
      });
    } else if (sideField.value !== 'self' && sideField.value !== 'opponent') {
      unknownInputs.push({ field: 'side', state: 'malformed' });
    } else {
      side = sideField.value;
    }
    const publicField = policyReadOwnDataField(unit, 'public');
    const publicArrayCheck = publicField.status === 'data'
      ? policyIsArray(publicField.value) : { status: 'data', value: false };
    if (publicField.status !== 'data' || !publicField.value
        || typeof publicField.value !== 'object'
        || publicArrayCheck.status !== 'data' || publicArrayCheck.value) {
      unknownInputs.push({
        field: 'alive',
        state: publicField.status !== 'data' ? publicField.status
          : publicArrayCheck.status !== 'data' ? publicArrayCheck.status
            : 'missing'
      });
      unitFacts.push({ side, alive: false });
      continue;
    }
    const aliveField = policyReadOwnDataField(publicField.value, 'alive');
    if (aliveField.status !== 'data') {
      unknownInputs.push({
        field: 'alive',
        state: aliveField.status
      });
      unitFacts.push({ side, alive: false });
    } else if (aliveField.value === null) {
      unknownInputs.push({ field: 'alive', state: 'explicit_null' });
      unitFacts.push({ side, alive: false });
    } else if (typeof aliveField.value !== 'boolean') {
      unknownInputs.push({ field: 'alive', state: 'malformed' });
      unitFacts.push({ side, alive: false });
    } else {
      unitFacts.push({ side, alive: aliveField.value });
    }
  }
  const ownRoster = runtimeArrayFilter(unitFacts, unit => unit.side === 'self');
  const opponentRoster = runtimeArrayFilter(unitFacts, unit => unit.side === 'opponent');
  const own = runtimeArrayFilter(ownRoster, unit => unit.alive);
  const opponents = runtimeArrayFilter(opponentRoster, unit => unit.alive);
  const skillField = policyReadOwnDataField(candidate, 'skill');
  let skill = '';
  let skillState = 'missing';
  if (skillField.status === 'data') {
    if (typeof skillField.value === 'string') {
      skill = skillField.value;
      skillState = 'data';
    } else if (skillField.value && typeof skillField.value === 'object') {
      const nameField = policyReadOwnDataField(skillField.value, 'name');
      if (nameField.status === 'data' && typeof nameField.value === 'string') {
        skill = nameField.value;
        skillState = 'data';
      } else {
        const aliasField = policyReadOwnDataField(candidate, 'skillName');
        if (aliasField.status === 'data' && typeof aliasField.value === 'string') {
          skill = aliasField.value;
          skillState = 'data';
        } else {
          skillState = nameField.status === 'missing' ? aliasField.status : nameField.status;
        }
      }
    } else {
      const aliasField = policyReadOwnDataField(candidate, 'skillName');
      if (aliasField.status === 'data' && typeof aliasField.value === 'string') {
        skill = aliasField.value;
        skillState = 'data';
      } else {
        skillState = aliasField.status === 'missing' ? 'malformed' : aliasField.status;
      }
    }
  } else if (skillField.status === 'missing') {
    const aliasField = policyReadOwnDataField(candidate, 'skillName');
    if (aliasField.status === 'data' && typeof aliasField.value === 'string') {
      skill = aliasField.value;
      skillState = 'data';
    } else {
      skillState = aliasField.status;
    }
  } else {
    skillState = skillField.status;
  }
  const skillFeature = 'skill_' + slug(skill);
  if (skillState !== 'data' || !runtimeStringTrim(skill)) {
    unknownInputs.push({ field: 'skill', state: skillState === 'data' ? 'missing_or_malformed' : skillState });
  } else if (!runtimeArrayIncludes(skillFeatures, skillFeature)) {
    unknownInputs.push({ field: 'skill', state: 'not_in_model_vocabulary' });
  }

  const kindField = policyReadOwnDataField(candidate, 'kind');
  const kind = kindField.status === 'data' ? kindField.value : undefined;
  if (kindField.status !== 'data') {
    unknownInputs.push({ field: 'kind', state: kindField.status });
  } else if (typeof kind !== 'string' || !runtimeStringTrim(kind)) {
    unknownInputs.push({ field: 'kind', state: 'malformed' });
  }

  const targetField = policyReadOwnDataField(candidate, 'target');
  let target = '';
  if (targetField.status === 'data') {
    if (typeof targetField.value === 'string') target = targetField.value;
    else if (typeof targetField.value === 'number'
        && POLICY_RUNTIME_INTRINSICS.numberIsFinite(targetField.value)) target = `${targetField.value}`;
    else if (targetField.value != null) unknownInputs.push({ field: 'target', state: 'malformed' });
  } else if (targetField.status !== 'missing') {
    unknownInputs.push({ field: 'target', state: targetField.status });
  }

  const targetsField = policyReadOwnDataField(candidate, 'targets');
  let targetArrayCount = 0;
  if (targetsField.status === 'data' && targetsField.value != null) {
    const targetsSnapshot = policySnapshotDenseArray(targetsField.value);
    if (targetsSnapshot.status === 'data') targetArrayCount = targetsSnapshot.value.length;
    else unknownInputs.push({ field: 'targets', state: targetsSnapshot.status });
  } else if (targetsField.status !== 'data' && targetsField.status !== 'missing') {
    unknownInputs.push({ field: 'targets', state: targetsField.status });
  }

  const targetCountField = policyReadOwnDataField(candidate, 'targetCount');
  let declaredTargetCount = null;
  if (targetCountField.status === 'data') {
    if (POLICY_RUNTIME_INTRINSICS.numberIsSafeInteger(targetCountField.value)
        && targetCountField.value >= 0) {
      declaredTargetCount = targetCountField.value;
    } else {
      unknownInputs.push({ field: 'targetCount', state: 'malformed' });
    }
  } else if (targetCountField.status !== 'missing') {
    unknownInputs.push({ field: 'targetCount', state: targetCountField.status });
  }
  const targetCount = targetArrayCount > 0
    ? targetArrayCount
    : declaredTargetCount !== null ? declaredTargetCount : target.length > 0 ? 1 : 0;
  throwActorFeatureKnownnessError(unknownInputs);

  const targetIndexMatch = POLICY_RUNTIME_INTRINSICS.reflectApply(
    POLICY_RUNTIME_INTRINSICS.stringMatch, target, [/:([0-9]+)$/]
  );
  const actorMaxHpScaleKnown = typeof actorPublic.maxHP === 'number'
    && POLICY_RUNTIME_INTRINSICS.numberIsFinite(actorPublic.maxHP) && actorPublic.maxHP > 0;
  const features = {
    // The canonical native action catalog encodes attack skills as "atk".
    // Keep the R455 feature vocabulary's attack/native distinction aligned
    // with both the strategic observation projection and public catalog.
    isAttack: kind === 'attack' || kind === 'atk' ? 1 : 0,
    isNative: kind === 'attack' || kind === 'atk' ? 0 : 1,
    actorHpFraction: actorMaxHpScaleKnown ? actorPublic.hp / actorPublic.maxHP : 0,
    actorShieldFraction: actorMaxHpScaleKnown ? actorPublic.shield / actorPublic.maxHP : 0,
    actorResourceFraction: actorPublic.resource / actorPublic.resourceMax,
    actorTokenFraction: actorPublic.tokens / actorPublic.tokensMax,
    ownLivingFraction: own.length / Math.max(1, ownRoster.length),
    opponentLivingFraction: opponents.length / Math.max(1, opponentRoster.length),
    targetIndex: Number((targetIndexMatch || [])[1] || 0),
    targetCount,
    is5v5: units.length === 10 ? 1 : 0
  };
  for (let index = 0; index < actorClassFeatures.length; index += 1) {
    const feature = actorClassFeatures[index];
    features[feature] = feature === 'actorClass_' + slug(actorPublic.class) ? 1 : 0;
  }
  for (let index = 0; index < skillFeatures.length; index += 1) {
    const feature = skillFeatures[index];
    features[feature] = feature === skillFeature ? 1 : 0;
  }
  return features;
}

function buildActionValueFeatures(observation, candidate) {
  // The frozen public R455 consumer rejects any unknown actor maximum.
  return buildActionValueFeaturesInternal(observation, candidate);
}

function captureOwnerPrivateActionActor(observation) {
  const unitsField = policyReadOwnDataField(observation, 'units');
  const unitsSnapshot = unitsField.status === 'data'
    ? policySnapshotDenseArray(unitsField.value)
    : { status: unitsField.status, value: [] };
  if (unitsSnapshot.status !== 'data') return { status: 'uninspectable', actor: null };
  const perspectiveField = policyReadOwnDataField(observation, 'perspective');
  const actorRefField = perspectiveField.status === 'data'
    ? policyReadOwnDataField(perspectiveField.value, 'actorRef')
    : { status: perspectiveField.status, value: undefined };
  if (actorRefField.status !== 'data' || typeof actorRefField.value !== 'string') {
    return { status: 'uninspectable', actor: null };
  }
  let actor = null;
  let matches = 0;
  for (let index = 0; index < unitsSnapshot.value.length; index += 1) {
    const row = unitsSnapshot.value[index];
    const ref = policyReadOwnDataField(row, 'ref');
    if (ref.status === 'data' && ref.value === actorRefField.value) {
      actor = row;
      matches += 1;
    }
  }
  return matches === 1 ? { status: 'data', actor }
    : { status: 'uninspectable', actor: null };
}

function policySetR420ReadinessFeatures(features, readiness) {
  features.actorPrivateR420_readinessBindingBound = readiness.bindingStatus === 'bound' ? 1 : 0;
  features.actorPrivateR420_readinessBindingMissing = readiness.bindingStatus === 'missing' ? 1 : 0;
  features.actorPrivateR420_readinessBindingStale = readiness.bindingStatus === 'stale' ? 1 : 0;
  features.actorPrivateR420_readinessBindingSkillMismatch =
    readiness.bindingStatus === 'skill_mismatch' ? 1 : 0;
  features.actorPrivateR420_readinessBindingUninspectable = readiness.bindingStatus === 'uninspectable' ? 1 : 0;
  for (let index = 0; index < OWNER_PRIVATE_R420_NUMERIC_READINESS_FIELDS.length; index += 1) {
    const field = OWNER_PRIVATE_R420_NUMERIC_READINESS_FIELDS[index];
    const observation = readiness[field];
    const prefix = 'actorPrivateR420_' + field;
    const known = observation.category === 'known' || observation.category === 'numeric_string';
    features[prefix + 'Value'] = known ? observation.value : 0;
    features[prefix + 'Known'] = known ? 1 : 0;
    features[prefix + 'Zero'] = known && observation.value === 0 ? 1 : 0;
    features[prefix + 'Missing'] = observation.category === 'missing' ? 1 : 0;
    features[prefix + 'Null'] = observation.category === 'null' ? 1 : 0;
    features[prefix + 'Malformed'] = observation.category === 'malformed' ? 1 : 0;
    features[prefix + 'Accessor'] = observation.category === 'accessor' ? 1 : 0;
    features[prefix + 'Inherited'] = observation.category === 'inherited' ? 1 : 0;
    features[prefix + 'NonEnumerable'] = observation.category === 'non_enumerable' ? 1 : 0;
    features[prefix + 'MultipleAliases'] = observation.category === 'multiple_aliases' ? 1 : 0;
    features[prefix + 'NumericString'] = observation.category === 'numeric_string' ? 1 : 0;
    features[prefix + 'Uninspectable'] = observation.category === 'uninspectable' ? 1 : 0;
  }
  const available = readiness.available;
  const availablePrefix = 'actorPrivateR420_available';
  features[availablePrefix + 'True'] = available.category === 'true' ? 1 : 0;
  features[availablePrefix + 'False'] = available.category === 'false' ? 1 : 0;
  features[availablePrefix + 'Missing'] = available.category === 'missing' ? 1 : 0;
  features[availablePrefix + 'Null'] = available.category === 'null' ? 1 : 0;
  features[availablePrefix + 'Malformed'] = available.category === 'malformed' ? 1 : 0;
  features[availablePrefix + 'Accessor'] = available.category === 'accessor' ? 1 : 0;
  features[availablePrefix + 'Inherited'] = available.category === 'inherited' ? 1 : 0;
  features[availablePrefix + 'NonEnumerable'] = available.category === 'non_enumerable' ? 1 : 0;
  features[availablePrefix + 'MultipleAliases'] = available.category === 'multiple_aliases' ? 1 : 0;
  features[availablePrefix + 'Uninspectable'] = available.category === 'uninspectable' ? 1 : 0;
}

function policySetR422TokenDescriptorFeatures(features, descriptor) {
  const bindingField = descriptor && typeof descriptor === 'object'
    ? policyReadOwnDataField(descriptor, 'bindingStatus') : { status: 'missing', value: undefined };
  const bindingStatus = bindingField.status === 'data'
    && typeof bindingField.value === 'string' ? bindingField.value : 'uninspectable';
  const bindingPrefix = 'actorPrivateR422_tokenDescriptorBinding';
  features[bindingPrefix + 'Bound'] = bindingStatus === 'bound' ? 1 : 0;
  features[bindingPrefix + 'Stale'] = bindingStatus === 'stale' ? 1 : 0;
  features[bindingPrefix + 'SkillMismatch'] = bindingStatus === 'skill_mismatch' ? 1 : 0;
  features[bindingPrefix + 'Uninspectable'] = bindingStatus === 'uninspectable' ? 1 : 0;

  const chanceField = descriptor && typeof descriptor === 'object'
    ? policyReadOwnDataField(descriptor, 'freeTokenChance') : { status: 'missing', value: undefined };
  const chanceCategoryField = chanceField.status === 'data'
    ? policyReadOwnDataField(chanceField.value, 'category') : { status: 'missing', value: undefined };
  const chanceValueField = chanceField.status === 'data'
    ? policyReadOwnDataField(chanceField.value, 'value') : { status: 'missing', value: undefined };
  const chanceCategory = chanceCategoryField.status === 'data'
    && typeof chanceCategoryField.value === 'string' ? chanceCategoryField.value : 'uninspectable';
  const chanceKnown = chanceCategory === 'known' && chanceValueField.status === 'data'
    && typeof chanceValueField.value === 'number'
    && POLICY_RUNTIME_INTRINSICS.numberIsFinite(chanceValueField.value);
  const chancePrefix = 'actorPrivateR422_freeTokenChance';
  features[chancePrefix + 'Value'] = chanceKnown ? chanceValueField.value : 0;
  features[chancePrefix + 'Known'] = chanceKnown ? 1 : 0;
  features[chancePrefix + 'Zero'] = chanceKnown && chanceValueField.value === 0 ? 1 : 0;
  features[chancePrefix + 'Missing'] = chanceCategory === 'missing' ? 1 : 0;
  features[chancePrefix + 'Null'] = chanceCategory === 'null' ? 1 : 0;
  features[chancePrefix + 'False'] = chanceCategory === 'false' ? 1 : 0;
  features[chancePrefix + 'EmptyString'] = chanceCategory === 'empty_string' ? 1 : 0;
  features[chancePrefix + 'WhitespaceString'] = chanceCategory === 'whitespace_string' ? 1 : 0;
  features[chancePrefix + 'Malformed'] = chanceCategory === 'malformed' ? 1 : 0;
  features[chancePrefix + 'Accessor'] = chanceCategory === 'accessor' ? 1 : 0;
  features[chancePrefix + 'Inherited'] = chanceCategory === 'inherited' ? 1 : 0;
  features[chancePrefix + 'NonEnumerable'] = chanceCategory === 'non_enumerable' ? 1 : 0;
  features[chancePrefix + 'MultipleAliases'] = chanceCategory === 'multiple_aliases' ? 1 : 0;
  features[chancePrefix + 'Uninspectable'] = !chanceKnown && ![
    'missing', 'null', 'false', 'empty_string', 'whitespace_string', 'malformed',
    'accessor', 'inherited', 'non_enumerable', 'multiple_aliases'
  ].includes(chanceCategory) ? 1 : 0;

  const modeField = descriptor && typeof descriptor === 'object'
    ? policyReadOwnDataField(descriptor, 'freeTokenChanceMode') : { status: 'missing', value: undefined };
  const modeCategoryField = modeField.status === 'data'
    ? policyReadOwnDataField(modeField.value, 'category') : { status: 'missing', value: undefined };
  const modeCategory = modeCategoryField.status === 'data'
    && typeof modeCategoryField.value === 'string' ? modeCategoryField.value : 'uninspectable';
  const modePrefix = 'actorPrivateR422_freeTokenChanceMode';
  features[modePrefix + 'Observed'] = modeCategory === 'observed' ? 1 : 0;
  features[modePrefix + 'Missing'] = modeCategory === 'missing' ? 1 : 0;
  features[modePrefix + 'Null'] = modeCategory === 'null' ? 1 : 0;
  features[modePrefix + 'False'] = modeCategory === 'false' ? 1 : 0;
  features[modePrefix + 'EmptyString'] = modeCategory === 'empty_string' ? 1 : 0;
  features[modePrefix + 'WhitespaceString'] = modeCategory === 'whitespace_string' ? 1 : 0;
  features[modePrefix + 'Malformed'] = modeCategory === 'malformed' ? 1 : 0;
  features[modePrefix + 'Accessor'] = modeCategory === 'accessor' ? 1 : 0;
  features[modePrefix + 'Inherited'] = modeCategory === 'inherited' ? 1 : 0;
  features[modePrefix + 'NonEnumerable'] = modeCategory === 'non_enumerable' ? 1 : 0;
  features[modePrefix + 'MultipleAliases'] = modeCategory === 'multiple_aliases' ? 1 : 0;
  features[modePrefix + 'Uninspectable'] = ![
    'observed', 'missing', 'null', 'false', 'empty_string', 'whitespace_string',
    'malformed', 'accessor', 'inherited', 'non_enumerable', 'multiple_aliases'
  ].includes(modeCategory) ? 1 : 0;
}


function policyObservedRosterMode(observation) {
  const unitsField = policyReadOwnDataField(observation, 'units');
  const unitsSnapshot = unitsField.status === 'data'
    ? policySnapshotDenseArray(unitsField.value, 100)
    : { status: unitsField.status, value: [] };
  if (unitsSnapshot.status !== 'data' || unitsSnapshot.value.length < 2) return 'unknown';
  let selfCount = 0;
  let opponentCount = 0;
  for (let index = 0; index < unitsSnapshot.value.length; index += 1) {
    const sideField = policyReadOwnDataField(unitsSnapshot.value[index], 'side');
    if (sideField.status !== 'data') return 'unknown';
    if (sideField.value === 'self') selfCount += 1;
    else if (sideField.value === 'opponent') opponentCount += 1;
    else return 'unknown';
  }
  if (unitsSnapshot.value.length === 2 && selfCount === 1 && opponentCount === 1) return 'solo';
  if (unitsSnapshot.value.length === 10 && selfCount === 5 && opponentCount === 5) return 'team';
  return 'unknown';
}

function policySetR422PageAllowedModesFeatures(features, observation, descriptorObservation) {
  const bindingStatus = descriptorObservation
      && typeof descriptorObservation.bindingStatus === 'string'
    ? descriptorObservation.bindingStatus : 'uninspectable';
  const bindingPrefix = 'actorPrivateR422_pageAllowedModesBinding';
  features[bindingPrefix + 'Bound'] = bindingStatus === 'bound' ? 1 : 0;
  features[bindingPrefix + 'Stale'] = bindingStatus === 'stale' ? 1 : 0;
  features[bindingPrefix + 'SkillMismatch'] = bindingStatus === 'skill_mismatch' ? 1 : 0;
  features[bindingPrefix + 'Uninspectable'] =
    bindingStatus !== 'bound' && bindingStatus !== 'stale' && bindingStatus !== 'skill_mismatch' ? 1 : 0;

  const suppliedCategory = descriptorObservation && typeof descriptorObservation.category === 'string'
    ? descriptorObservation.category : 'uninspectable';
  const category = runtimeArrayIncludes([
    'known', 'empty', 'null', 'missing', 'malformed', 'accessor', 'inherited',
    'non_enumerable', 'multiple_aliases', 'uninspectable'
  ], suppliedCategory) ? suppliedCategory : 'uninspectable';
  const categoryPrefix = 'actorPrivateR422_pageAllowedModes';
  const categories = [
    'known', 'empty', 'null', 'missing', 'malformed', 'accessor',
    'inherited', 'non_enumerable', 'multiple_aliases', 'uninspectable'
  ];
  for (let index = 0; index < categories.length; index += 1) {
    const state = categories[index];
    const suffix = state === 'known' ? 'Known'
      : state === 'empty' ? 'Empty'
        : state === 'null' ? 'Null'
          : state === 'missing' ? 'Missing'
            : state === 'malformed' ? 'Malformed'
              : state === 'accessor' ? 'Accessor'
                : state === 'inherited' ? 'Inherited'
                  : state === 'non_enumerable' ? 'NonEnumerable'
                  : state === 'multiple_aliases' ? 'MultipleAliases' : 'Uninspectable';
    features[categoryPrefix + suffix] = category === state ? 1 : 0;
  }

  const includesSolo = descriptorObservation?.includesSolo === true;
  const includesTeam = descriptorObservation?.includesTeam === true;
  const includesOther = descriptorObservation?.includesOther === true;
  const valueCount = POLICY_RUNTIME_INTRINSICS.numberIsSafeInteger(descriptorObservation?.valueCount)
      && descriptorObservation.valueCount >= 0
    ? descriptorObservation.valueCount : 0;
  features[categoryPrefix + 'IncludesSolo'] = includesSolo ? 1 : 0;
  features[categoryPrefix + 'IncludesTeam'] = includesTeam ? 1 : 0;
  features[categoryPrefix + 'IncludesOther'] = includesOther ? 1 : 0;
  features[categoryPrefix + 'ValueCount'] = valueCount;

  const rosterMode = policyObservedRosterMode(observation);
  features[categoryPrefix + 'RosterModeSolo'] = rosterMode === 'solo' ? 1 : 0;
  features[categoryPrefix + 'RosterModeTeam'] = rosterMode === 'team' ? 1 : 0;
  features[categoryPrefix + 'RosterModeUnknown'] = rosterMode === 'unknown' ? 1 : 0;
  // Only a bound, known nonempty list can support a roster-mode comparison.
  // An empty list is preserved as its own observation category, not evidence
  // that the current mode is excluded.
  const hasObservedModeList = bindingStatus === 'bound'
    && category === 'known' && valueCount > 0;
  const modeListed = rosterMode === 'solo' ? includesSolo
    : rosterMode === 'team' ? includesTeam : false;
  features[categoryPrefix + 'MatchesRosterMode'] =
    hasObservedModeList && rosterMode !== 'unknown' && modeListed ? 1 : 0;
  features[categoryPrefix + 'NotListedForRosterMode'] =
    hasObservedModeList && rosterMode !== 'unknown' && !modeListed ? 1 : 0;
}

function policySetR244OwnerPrivateEffectStateFeatures(features, effectState) {
  const bindingStatus = effectState && typeof effectState.bindingStatus === 'string'
    ? effectState.bindingStatus : 'unavailable';
  features.actorPrivateR244_effectStateBindingBound = bindingStatus === 'bound' ? 1 : 0;
  features.actorPrivateR244_effectStateBindingUnavailable = bindingStatus === 'unavailable' ? 1 : 0;
  features.actorPrivateR244_effectStateBindingUninspectable = bindingStatus === 'uninspectable' ? 1 : 0;
  const fieldsRead = effectState && effectState.fields
    ? policyReadOwnDataField(effectState, 'fields')
    : { status: 'missing', value: undefined };
  for (let index = 0; index < StrategicObservation.R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS.length; index += 1) {
    const spec = StrategicObservation.R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS[index];
    const fieldRead = fieldsRead.status === 'data'
      ? policyReadOwnDataField(fieldsRead.value, spec.engineField)
      : { status: 'missing', value: undefined };
    const categoryRead = fieldRead.status === 'data'
      ? policyReadOwnDataField(fieldRead.value, 'category')
      : { status: 'missing', value: undefined };
    const valueRead = fieldRead.status === 'data'
      ? policyReadOwnDataField(fieldRead.value, 'value')
      : { status: 'missing', value: undefined };
    const category = categoryRead.status === 'data' && typeof categoryRead.value === 'string'
      ? categoryRead.value : 'uninspectable';
    const prefix = 'actorPrivateR244_' + spec.engineField;
    if (spec.valueKind === 'nonnegative_integer' || spec.valueKind === 'nonnegative_number') {
      const known = category === 'known' && valueRead.status === 'data'
        && typeof valueRead.value === 'number'
        && POLICY_RUNTIME_INTRINSICS.numberIsFinite(valueRead.value) && valueRead.value >= 0;
      features[prefix + 'Value'] = known ? valueRead.value : 0;
      features[prefix + 'Known'] = known ? 1 : 0;
      features[prefix + 'Zero'] = known && valueRead.value === 0 ? 1 : 0;
      features[prefix + 'Missing'] = category === 'missing' ? 1 : 0;
      features[prefix + 'Null'] = category === 'null' ? 1 : 0;
      features[prefix + 'Malformed'] = category === 'malformed' ? 1 : 0;
      features[prefix + 'Accessor'] = category === 'accessor' ? 1 : 0;
      features[prefix + 'Inherited'] = category === 'inherited' ? 1 : 0;
      features[prefix + 'Uninspectable'] = !known
        && !['missing', 'null', 'malformed', 'accessor', 'inherited'].includes(category) ? 1 : 0;
    } else if (spec.valueKind === 'boolean') {
      features[prefix + 'True'] = category === 'true' ? 1 : 0;
      features[prefix + 'False'] = category === 'false' ? 1 : 0;
      features[prefix + 'Known'] = category === 'true' || category === 'false' ? 1 : 0;
      features[prefix + 'Missing'] = category === 'missing' ? 1 : 0;
      features[prefix + 'Null'] = category === 'null' ? 1 : 0;
      features[prefix + 'Malformed'] = category === 'malformed' ? 1 : 0;
      features[prefix + 'Accessor'] = category === 'accessor' ? 1 : 0;
      features[prefix + 'Inherited'] = category === 'inherited' ? 1 : 0;
      features[prefix + 'Uninspectable'] = !['true', 'false', 'missing', 'null', 'malformed', 'accessor', 'inherited']
        .includes(category) ? 1 : 0;
    } else {
      features[prefix + 'Taunt'] = category === 'taunt' ? 1 : 0;
      features[prefix + 'RampageHowl'] = category === 'rampage_howl' ? 1 : 0;
      features[prefix + 'Observed'] = category === 'observed' ? 1 : 0;
      features[prefix + 'Null'] = category === 'null' ? 1 : 0;
      features[prefix + 'Missing'] = category === 'missing' ? 1 : 0;
      features[prefix + 'Malformed'] = category === 'malformed' ? 1 : 0;
      features[prefix + 'Accessor'] = category === 'accessor' ? 1 : 0;
      features[prefix + 'Inherited'] = category === 'inherited' ? 1 : 0;
      features[prefix + 'Uninspectable'] = !['taunt', 'rampage_howl', 'observed',
        'null', 'missing', 'malformed', 'accessor', 'inherited'].includes(category) ? 1 : 0;
    }
  }
}

function buildOwnerPrivateActionValueFeatures(observation, candidate) {
  // The private provider may encode unknown Engine maxHP as explicit scale
  // knownness. The public R455 builder below remains strict.
  const features = buildActionValueFeaturesInternal(observation, candidate, {
    allowUnknownMaxHpScale: true
  });
  const actorCapture = captureOwnerPrivateActionActor(observation);
  const candidateIsAttack = features.isAttack === 1;
  const candidateIsNative = features.isNative === 1;

  let engineScaleCategory = 'uninspectable';
  let engineMaxHp = null;
  let sourceScaleCategory = 'missing';
  let sourceMaxHp = null;
  let profileState = 'missing';
  let profileProvenance = 'missing';
  let channels = null;

  if (actorCapture.status === 'data') {
    const publicField = policyReadOwnDataField(actorCapture.actor, 'public');
    const engineScaleField = publicField.status === 'data'
      ? policyReadOwnDataField(publicField.value, 'maxHP')
      : { status: publicField.status, value: undefined };
    if (engineScaleField.status === 'missing') {
      engineScaleCategory = 'missing';
    } else if (engineScaleField.status === 'data' && engineScaleField.value === null) {
      engineScaleCategory = 'null';
    } else if (engineScaleField.status === 'data'
        && typeof engineScaleField.value === 'number'
        && POLICY_RUNTIME_INTRINSICS.numberIsFinite(engineScaleField.value)
        && engineScaleField.value > 0) {
      engineScaleCategory = 'known';
      engineMaxHp = engineScaleField.value;
    } else if (engineScaleField.status === 'data') {
      engineScaleCategory = 'malformed';
    } else {
      engineScaleCategory = 'uninspectable';
    }

    const profileField = policyReadOwnDataField(actorCapture.actor, 'actorPrivateProfile');
    if (profileField.status === 'data') {
      const schemaField = policyReadOwnDataField(profileField.value, 'schema');
      const provenanceField = policyReadOwnDataField(profileField.value, 'provenance');
      const channelsField = policyReadOwnDataField(profileField.value, 'channels');
      const validSchema = schemaField.status === 'data'
        && schemaField.value === StrategicObservation.R244_OWNER_PRIVATE_COMBAT_PROFILE_SCHEMA;
      const validChannels = channelsField.status === 'data' && channelsField.value
        && typeof channelsField.value === 'object'
        && !runtimeArrayIsArray(channelsField.value);
      const validProvenance = provenanceField.status === 'data'
        && runtimeArrayIncludes([
          'r244_same_response_declared', 'source_field_state_projection',
          'engine_state_projection', 'invalid_r244_profile_uninspectable',
          'source_ledger_uninspectable'
        ], provenanceField.value);

      if (validSchema && validProvenance && validChannels) {
        profileState = 'data';
        profileProvenance = provenanceField.value;
        channels = channelsField.value;

        const sourceProfileRequired = profileProvenance === 'r244_same_response_declared'
          || profileProvenance === 'source_field_state_projection';
        if (!sourceProfileRequired) {
          // Engine-only profiles do not expose or inherit a source scale.
          sourceScaleCategory = profileProvenance === 'invalid_r244_profile_uninspectable'
              || profileProvenance === 'source_ledger_uninspectable'
            ? 'uninspectable' : 'missing';
        } else {
          // Only source-backed projections read the response-bound hp_max
          // proof. Engine-only rows must not execute or inherit this accessor.
          const scaleField = policyReadOwnDataField(profileField.value, 'maxHpScale');
          if (scaleField.status === 'missing') {
            sourceScaleCategory = 'missing';
          } else if (scaleField.status === 'data' && scaleField.value === null) {
            sourceScaleCategory = 'null';
          } else if (scaleField.status === 'data'
              && typeof scaleField.value === 'object'
              && !runtimeArrayIsArray(scaleField.value)) {
            const scaleCategoryField = policyReadOwnDataField(scaleField.value, 'stateCategory');
            const scaleProvenanceField = policyReadOwnDataField(scaleField.value, 'provenance');
            const scaleValueField = policyReadOwnDataField(scaleField.value, 'value');
            const proposedCategory = scaleCategoryField.status === 'data'
              ? scaleCategoryField.value : null;
            const scaleProvenance = scaleProvenanceField.status === 'data'
              ? scaleProvenanceField.value : null;
            if (scaleProvenance !== profileProvenance
                || !runtimeArrayIncludes(['known', 'missing', 'null', 'malformed', 'uninspectable'],
                  proposedCategory)) {
              sourceScaleCategory = 'uninspectable';
            } else if (proposedCategory === 'known') {
              if (scaleValueField.status === 'data'
                  && typeof scaleValueField.value === 'number'
                  && POLICY_RUNTIME_INTRINSICS.numberIsFinite(scaleValueField.value)
                  && scaleValueField.value > 0) {
                sourceScaleCategory = 'known';
                sourceMaxHp = scaleValueField.value;
              } else {
                sourceScaleCategory = 'malformed';
              }
            } else {
              sourceScaleCategory = proposedCategory;
              if (scaleValueField.status !== 'missing') sourceScaleCategory = 'malformed';
            }
          } else {
            sourceScaleCategory = 'uninspectable';
          }
        }
      } else {
        profileState = 'uninspectable';
        profileProvenance = 'invalid';
        sourceScaleCategory = 'uninspectable';
      }
    } else if (profileField.status === 'missing') {
      profileState = 'missing';
      profileProvenance = 'missing';
      sourceScaleCategory = 'missing';
    } else {
      profileState = 'uninspectable';
      profileProvenance = 'invalid';
      sourceScaleCategory = 'uninspectable';
    }
  } else {
    profileState = 'uninspectable';
    profileProvenance = 'invalid';
    sourceScaleCategory = 'uninspectable';
  }

  const provenanceClass = value => {
    if (value === 'r244_same_response_declared') return 'r244';
    if (value === 'source_field_state_projection') return 'source_field_state';
    if (value === 'engine_state_projection') return 'engine_state';
    if (value === 'invalid_r244_profile_uninspectable') return 'invalid';
    if (value === 'source_ledger_uninspectable') return 'uninspectable';
    return 'missing';
  };
  const rootProvenanceClass = provenanceClass(profileProvenance);
  const allowedCategories = ['known', 'missing', 'null', 'malformed', 'uninspectable'];
  for (let index = 0;
      index < StrategicObservation.R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS.length;
      index += 1) {
    const spec = StrategicObservation.R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS[index];
    let category = profileState === 'data' ? 'uninspectable'
      : profileState === 'missing' ? 'missing' : 'uninspectable';
    let channelProvenanceClass = rootProvenanceClass;
    let channelValue = 0;
    if (profileState === 'data') {
      const channelField = policyReadOwnDataField(channels, spec.engineField);
      if (channelField.status === 'data') {
        const categoryField = policyReadOwnDataField(channelField.value, 'stateCategory');
        const valueField = policyReadOwnDataField(channelField.value, 'value');
        const provenanceField = policyReadOwnDataField(channelField.value, 'provenance');
        const proposedProvenance = provenanceField.status === 'data'
          ? provenanceField.value : null;
        channelProvenanceClass = provenanceClass(proposedProvenance);
        const proposedCategory = categoryField.status === 'data' ? categoryField.value : null;
        if (proposedProvenance !== profileProvenance
            || !runtimeArrayIncludes(['r244', 'source_field_state', 'engine_state', 'invalid',
              'uninspectable', 'missing'], channelProvenanceClass)
            || !runtimeArrayIncludes(allowedCategories, proposedCategory)) {
          category = 'uninspectable';
          channelProvenanceClass = 'invalid';
        } else {
          category = proposedCategory;
        }
        if (category === 'known') {
          if (valueField.status === 'data' && typeof valueField.value === 'number'
              && POLICY_RUNTIME_INTRINSICS.numberIsFinite(valueField.value) && valueField.value >= 0) {
            channelValue = valueField.value;
          } else {
            category = 'malformed';
          }
        }
      } else {
        channelProvenanceClass = 'invalid';
      }
    }

    const sourceValue = category === 'known' && sourceScaleCategory === 'known'
        && (channelProvenanceClass === 'r244'
          || channelProvenanceClass === 'source_field_state')
      ? channelValue / sourceMaxHp : 0;
    // Engine/simulator projections use only the independent Engine maxHP.
    const engineValue = category === 'known' && engineScaleCategory === 'known'
        && channelProvenanceClass === 'engine_state'
      ? channelValue / engineMaxHp : 0;
    const prefix = 'actorPrivateR244_' + spec.engineField;
    features[prefix + 'SourceFractionOfMaxHP'] = sourceValue;
    features[prefix + 'EngineFractionOfMaxHP'] = engineValue;
    features[prefix + 'Known'] = category === 'known' ? 1 : 0;
    features[prefix + 'Missing'] = category === 'missing' ? 1 : 0;
    features[prefix + 'Null'] = category === 'null' ? 1 : 0;
    features[prefix + 'Malformed'] = category === 'malformed' ? 1 : 0;
    features[prefix + 'Uninspectable'] = category === 'uninspectable' ? 1 : 0;
    features[prefix + 'ProvenanceR244'] = channelProvenanceClass === 'r244' ? 1 : 0;
    features[prefix + 'ProvenanceSourceFieldState'] =
      channelProvenanceClass === 'source_field_state' ? 1 : 0;
    features[prefix + 'ProvenanceEngineState'] = channelProvenanceClass === 'engine_state' ? 1 : 0;
    features[prefix + 'ProvenanceInvalid'] = channelProvenanceClass === 'invalid' ? 1 : 0;
    features[prefix + 'ProvenanceUninspectable'] =
      channelProvenanceClass === 'uninspectable' ? 1 : 0;
    features[prefix + 'ProvenanceMissing'] = channelProvenanceClass === 'missing' ? 1 : 0;
    features[prefix + 'SourceAttackInteraction'] = candidateIsAttack ? sourceValue : 0;
    features[prefix + 'SourceNativeInteraction'] = candidateIsNative ? sourceValue : 0;
    features[prefix + 'EngineAttackInteraction'] = candidateIsAttack ? engineValue : 0;
    features[prefix + 'EngineNativeInteraction'] = candidateIsNative ? engineValue : 0;
  }

  features.actorPrivateR244_sourceMaxHpScaleKnown = sourceScaleCategory === 'known' ? 1 : 0;
  features.actorPrivateR244_sourceMaxHpScaleMissing = sourceScaleCategory === 'missing' ? 1 : 0;
  features.actorPrivateR244_sourceMaxHpScaleNull = sourceScaleCategory === 'null' ? 1 : 0;
  features.actorPrivateR244_sourceMaxHpScaleMalformed = sourceScaleCategory === 'malformed' ? 1 : 0;
  features.actorPrivateR244_sourceMaxHpScaleUninspectable = sourceScaleCategory === 'uninspectable' ? 1 : 0;
  features.actorPrivateR244_engineMaxHpScaleKnown = engineScaleCategory === 'known' ? 1 : 0;
  features.actorPrivateR244_engineMaxHpScaleMissing = engineScaleCategory === 'missing' ? 1 : 0;
  features.actorPrivateR244_engineMaxHpScaleNull = engineScaleCategory === 'null' ? 1 : 0;
  features.actorPrivateR244_engineMaxHpScaleMalformed = engineScaleCategory === 'malformed' ? 1 : 0;
  features.actorPrivateR244_engineMaxHpScaleUninspectable = engineScaleCategory === 'uninspectable' ? 1 : 0;
  const readiness = StrategicObservation.readCurrentViewerSkillReadiness(
    candidate, observation
  );
  const resolvedReadiness = readiness || {
    bindingStatus: 'uninspectable',
    cooldownRemaining: { category: 'uninspectable', value: 0 },
    chargesRemaining: { category: 'uninspectable', value: 0 },
    available: { category: 'uninspectable', value: 0 }
  };
  policySetR420ReadinessFeatures(features, resolvedReadiness);
  const tokenDescriptor = StrategicObservation.readCurrentViewerTokenDescriptorObservations(
    candidate, observation
  );
  policySetR422TokenDescriptorFeatures(features, tokenDescriptor);
  const pageAllowedModes = StrategicObservation.readCurrentViewerSkillAllowedModes(
    candidate, observation
  );
  policySetR422PageAllowedModesFeatures(features, observation, pageAllowedModes);
  const effectState = StrategicObservation.readCurrentViewerPrivateEffectState(observation);
  policySetR244OwnerPrivateEffectStateFeatures(features, effectState);
  return features;
}
function policyDefineDataField(record, field, value, enumerable = true) {
  POLICY_RUNTIME_INTRINSICS.reflectApply(
    POLICY_RUNTIME_INTRINSICS.objectDefineProperty, Object, [record, field, {
      value,
      enumerable,
      writable: true,
      configurable: true
    }]
  );
}

function policySnapshotOwnEnumerableRecord(value) {
  if (!value || typeof value !== 'object') {
    return { status: 'invalid_record', value: {} };
  }
  const arrayCheck = policyIsArray(value);
  if (arrayCheck.status !== 'data') return { status: arrayCheck.status, value: {} };
  if (arrayCheck.value) return { status: 'invalid_record', value: {} };

  let keys;
  try {
    keys = POLICY_RUNTIME_INTRINSICS.reflectApply(
      POLICY_RUNTIME_INTRINSICS.reflectOwnKeys, Reflect, [value]);
  } catch (_reflectionError) {
    return { status: 'reflection_failure', value: {} };
  }
  if (!keys || keys.length > 128) return { status: 'invalid_key_count', value: {} };

  const snapshot = {};
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    let descriptor;
    try {
      descriptor = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(value, key);
    } catch (_reflectionError) {
      return { status: 'reflection_failure', value: {} };
    }
    if (!descriptor) return { status: 'reflection_failure', value: {} };
    if (descriptor.enumerable !== true) continue;
    if (!POLICY_RUNTIME_INTRINSICS.reflectApply(
      POLICY_RUNTIME_INTRINSICS.objectHasOwnProperty, descriptor, ['value']
    )) {
      return {
        status: 'accessor',
        field: typeof key === 'string' ? key : 'symbol',
        value: {}
      };
    }
    policyDefineDataField(snapshot, key, descriptor.value);
  }
  return { status: 'data', value: snapshot };
}

function capturePolicyDecisionRequest(input) {
  const unknownInputs = [];
  const inputSnapshot = policySnapshotOwnEnumerableRecord(input);
  if (inputSnapshot.status !== 'data') {
    unknownInputs.push({
      field: inputSnapshot.field || 'input',
      state: inputSnapshot.status
    });
  }
  const request = inputSnapshot.value;

  const stateField = policyReadOwnDataField(request, 'state');
  if (stateField.status !== 'data') {
    unknownInputs.push({ field: 'state', state: stateField.status });
    policyDefineDataField(request, 'state', { combatants: [] });
  } else {
    const stateSnapshot = policySnapshotOwnEnumerableRecord(stateField.value);
    if (stateSnapshot.status !== 'data') {
      unknownInputs.push({ field: stateSnapshot.field || 'state', state: stateSnapshot.status });
      policyDefineDataField(request, 'state', { combatants: [] });
    } else {
      // Read from the detached state record, then take one descriptor-backed
      // deep snapshot of its combatants before R455 knownness and StrategicPolicy
      // both inspect the roster. This closes the nested-row descriptor TOCTOU
      // gap while preserving Effects identity only for already-issued rows.
      const combatantsField = policyReadOwnDataField(stateSnapshot.value, 'combatants');
      if (combatantsField.status !== 'data') {
        unknownInputs.push({ field: 'combatants', state: combatantsField.status });
        policyDefineDataField(stateSnapshot.value, 'combatants', []);
      } else {
        const rosterSnapshot = policySnapshotDenseArray(combatantsField.value);
        if (rosterSnapshot.status !== 'data') {
          unknownInputs.push({ field: 'combatants', state: rosterSnapshot.status });
          policyDefineDataField(stateSnapshot.value, 'combatants', []);
        } else {
          let detachedSnapshot = null;
          try {
            detachedSnapshot = snapshotCombatantsPreservingExistingOwnership(rosterSnapshot.value);
          } catch (_snapshotError) {
            detachedSnapshot = null;
          }
          const detachedRoster = detachedSnapshot && detachedSnapshot.combatants;
          const inheritedFields = detachedSnapshot && detachedSnapshot.inheritedFields;
          const detachedArrayCheck = policyIsArray(detachedRoster);
          const inheritedArrayCheck = policyIsArray(inheritedFields);
          if (!detachedSnapshot
              || detachedArrayCheck.status !== 'data' || detachedArrayCheck.value !== true
              || inheritedArrayCheck.status !== 'data' || inheritedArrayCheck.value !== true
              || detachedRoster.length !== rosterSnapshot.value.length
              || inheritedFields.length !== detachedRoster.length) {
            unknownInputs.push({ field: 'combatants', state: 'snapshot_failure' });
            policyDefineDataField(stateSnapshot.value, 'combatants', []);
          } else {
            for (let index = 0; index < detachedRoster.length; index += 1) {
              const row = detachedRoster[index];
              const names = inheritedFields[index];
              const namesArrayCheck = policyIsArray(names);
              if (!row || typeof row !== 'object'
                  || namesArrayCheck.status !== 'data' || namesArrayCheck.value !== true) {
                unknownInputs.push({ field: 'combatants', state: 'snapshot_failure' });
                continue;
              }
              POLICY_RUNTIME_INTRINSICS.reflectApply(
                POLICY_RUNTIME_INTRINSICS.weakMapSet,
                POLICY_SNAPSHOT_INHERITED_FIELDS,
                [row, names]
              );
            }
            policyDefineDataField(stateSnapshot.value, 'combatants', detachedRoster);
          }
        }
      }
      policyDefineDataField(request, 'state', stateSnapshot.value);
    }
  }

  const actorIdField = policyReadOwnDataField(request, 'actorId');
  if (actorIdField.status !== 'data') {
    unknownInputs.push({ field: 'actorId', state: actorIdField.status });
  } else if (typeof actorIdField.value !== 'string'
      && !(typeof actorIdField.value === 'number'
        && POLICY_RUNTIME_INTRINSICS.numberIsFinite(actorIdField.value))) {
    unknownInputs.push({ field: 'actorId', state: 'malformed' });
  }

  const legalActionsField = policyReadOwnDataField(request, 'legalActions');
  if (legalActionsField.status === 'data') {
    const legalActionsSnapshot = policySnapshotDenseArray(legalActionsField.value, 256);
    if (legalActionsSnapshot.status !== 'data') {
      unknownInputs.push({ field: 'legalActions', state: legalActionsSnapshot.status });
    } else {
      policyDefineDataField(request, 'legalActions', legalActionsSnapshot.value);
    }
  } else if (legalActionsField.status !== 'missing') {
    unknownInputs.push({ field: 'legalActions', state: legalActionsField.status });
  }

  const replyActorIdsField = policyReadOwnDataField(request, 'replyActorIds');
  if (replyActorIdsField.status === 'data' && replyActorIdsField.value != null) {
    const replyActorIdsSnapshot = policySnapshotDenseArray(replyActorIdsField.value);
    if (replyActorIdsSnapshot.status !== 'data') {
      unknownInputs.push({ field: 'replyActorIds', state: replyActorIdsSnapshot.status });
    } else {
      policyDefineDataField(request, 'replyActorIds', replyActorIdsSnapshot.value);
    }
  } else if (replyActorIdsField.status !== 'data' && replyActorIdsField.status !== 'missing') {
    unknownInputs.push({ field: 'replyActorIds', state: replyActorIdsField.status });
  }

  const nestedSnapshotFields = ['actionResolvers', 'weights'];
  for (let fieldIndex = 0; fieldIndex < nestedSnapshotFields.length; fieldIndex += 1) {
    const field = nestedSnapshotFields[fieldIndex];
    const captured = policyReadOwnDataField(request, field);
    if (captured.status === 'data' && captured.value != null
        && typeof captured.value === 'object') {
      const recordSnapshot = policySnapshotOwnEnumerableRecord(captured.value);
      if (recordSnapshot.status !== 'data') {
        unknownInputs.push({ field, state: recordSnapshot.status });
      } else {
        policyDefineDataField(request, field, recordSnapshot.value);
      }
    } else if (captured.status !== 'data' && captured.status !== 'missing') {
      unknownInputs.push({ field, state: captured.status });
    }
  }
  // hypothesisScenario is an exact capability issued by the maintained
  // LiveHypothesis scorer and checked by identity in StrategicPolicy. Preserve
  // the descriptor-captured reference; cloning it would destroy that brand.
  // The outer request record is already detached, so no caller get trap can
  // substitute a different scenario between knownness and Engine handoff.

  return { request, unknownInputs };
}

function captureActorFeatureKnownnessRequest(input) {
  const captured = capturePolicyDecisionRequest(input);
  const request = captured.request;
  const unknownInputs = captured.unknownInputs.slice();
  // A failed state/roster snapshot is already decisive. Do not revisit the
  // original nested object after its first descriptor failure.
  for (let index = 0; index < unknownInputs.length; index += 1) {
    if (unknownInputs[index].field === 'state'
        || unknownInputs[index].field === 'combatants') {
      throwActorFeatureKnownnessError(unknownInputs);
    }
  }
  const stateField = policyReadOwnDataField(request, 'state');
  const rosterField = stateField.status === 'data'
    ? policyReadOwnDataField(stateField.value, 'combatants')
    : { status: stateField.status, value: undefined };
  const actorIdField = policyReadOwnDataField(request, 'actorId');
  const actorId = actorIdField.status === 'data'
    ? (typeof actorIdField.value === 'string'
      ? actorIdField.value
      : typeof actorIdField.value === 'number'
        && POLICY_RUNTIME_INTRINSICS.numberIsFinite(actorIdField.value)
        ? `${actorIdField.value}` : null)
    : null;
  const rosterSnapshot = rosterField.status === 'data'
    ? policySnapshotDenseArray(rosterField.value)
    : { status: rosterField.status, value: [] };
  const roster = rosterSnapshot.value;
  const matches = [];
  if (actorId !== null && rosterSnapshot.status === 'data') {
    for (let index = 0; index < roster.length; index += 1) {
      const idField = policyReadOwnDataField(roster[index], 'id');
      const id = idField.status === 'data'
        ? (typeof idField.value === 'string'
          ? idField.value
          : typeof idField.value === 'number'
            && POLICY_RUNTIME_INTRINSICS.numberIsFinite(idField.value)
            ? `${idField.value}` : null)
        : null;
      if (id === actorId) matches[matches.length] = roster[index];
    }
  }
  const actor = matches.length === 1 ? matches[0] : null;
  const actorUnknownInputs = collectUnknownActorFeatureInputs(actor);
  for (let index = 0; index < actorUnknownInputs.length; index += 1) {
    unknownInputs.push(actorUnknownInputs[index]);
  }
  if (matches.length !== 1) {
    unknownInputs.push({
      field: 'actor',
      state: matches.length ? 'ambiguous_actor_id' : 'missing_actor'
    });
  }
  throwActorFeatureKnownnessError(unknownInputs);
  return request;
}

function assertActorFeatureKnownness(input) {
  captureActorFeatureKnownnessRequest(input);
}

function ownDataValue(object, field) {
  if (object == null || (typeof object !== 'object' && typeof object !== 'function')) return undefined;
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(object, field);
  } catch (_reflectionError) {
    return undefined;
  }
  return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
    ? descriptor.value : undefined;
}

function unresolvedActionOutcomeBlockers(actions) {
  return runtimeArrayFlatMap(actions, action => {
    if (ownDataValue(action, 'outcomeStatus') !== 'unresolved') return [];
    const skill = ownDataValue(action, 'skill');
    const skillName = ownDataValue(skill, 'name');
    const reasonCode = ownDataValue(action, 'outcomeReasonCode');
    const unresolvedInputs = ownDataValue(action, 'outcomeUnresolvedInputs');
    return [{
      skillName: typeof skillName === 'string' ? skillName : 'unknown',
      reasonCode: typeof reasonCode === 'string' ? reasonCode : 'action_outcome_unresolved',
      unresolvedInputs: runtimeArrayIsArray(unresolvedInputs)
        ? runtimeArrayFilter(unresolvedInputs, value => typeof value === 'string') : []
    }];
  });
}

function incompleteEngineStateDecision(input, error) {
  const mechanicStateFailure = error.code === 'STRATEGY_CHAOS_MARK_STATE_INVALID'
    || error.code === 'STRATEGY_MECHANIC_STATE_INVALID';
  const actions = runtimeArrayIsArray(input.legalActions) ? input.legalActions : [];
  const unresolvedOutcomes = unresolvedActionOutcomeBlockers(actions);
  const selectionStatus = unresolvedOutcomes.length > 0
    ? 'abstain_unresolved_action_outcomes'
    : mechanicStateFailure ? 'abstain_incomplete_mechanic_state' : 'abstain_incomplete_engine_input';
  const decisionBasis = unresolvedOutcomes.length > 0
    ? 'unresolved_action_outcome'
    : mechanicStateFailure ? 'incomplete_mechanic_state_abstention' : 'incomplete_engine_input_abstention';
  const fields = runtimeArrayIsArray(error.missingFields) && error.missingFields.length
    ? runtimeUniqueStrings(runtimeArrayFilter(error.missingFields, field => typeof field === 'string'))
    : [typeof error.field === 'string' ? error.field : 'unknown'];
  const mechanicBlockers = runtimeArrayMap(fields, field => ({
    field,
    code: error.code,
    reason: typeof error.reason === 'string' ? error.reason : 'input_unavailable'
  }));
  // Keep the pre-existing action-outcome blockers primary, but never discard
  // the independent missing/malformed mechanic-state blockers that prevented
  // the sibling candidate from being scored.
  const blockers = runtimeArrayConcat(unresolvedOutcomes, mechanicBlockers);
  const unresolvedOutcomeKeys = runtimeBuildSet(runtimeArrayMap(unresolvedOutcomes, row =>
    row.skillName + '::' + row.reasonCode));
  const rankedActions = runtimeArrayMap(actions, (action, index) => {
    const skill = ownDataValue(action, 'skill');
    const skillName = ownDataValue(skill, 'name');
    const outcomeReasonCode = ownDataValue(action, 'outcomeReasonCode');
    const isUnresolvedOutcome = ownDataValue(action, 'outcomeStatus') === 'unresolved'
      && runtimeSetHas(unresolvedOutcomeKeys, 
        (typeof skillName === 'string' ? skillName : 'unknown') + '::'
        + (typeof outcomeReasonCode === 'string' ? outcomeReasonCode : 'action_outcome_unresolved'));
    const rowBasis = isUnresolvedOutcome ? 'unresolved_action_outcome'
      : mechanicStateFailure ? 'incomplete_mechanic_state_abstention'
        : 'incomplete_engine_input_abstention';
    const rowCode = isUnresolvedOutcome ? outcomeReasonCode : error.code;
    const row = {
      action,
      deterministic: {
        status: isUnresolvedOutcome ? 'unresolved_action_outcome' : 'inputs_unavailable',
        rankingEligible: false,
        utilityBefore: null,
        utilityAfter: null,
        utilityDelta: null,
        reasonCode: rowCode,
        unresolvedInputs: isUnresolvedOutcome
          ? (runtimeArrayIsArray(ownDataValue(action, 'outcomeUnresolvedInputs'))
            ? runtimeArraySlice(ownDataValue(action, 'outcomeUnresolvedInputs')) : [])
          : runtimeArrayMap(mechanicBlockers, item => ({ ...item }))
      },
      luck: {
        inputs: null,
        matchup: null,
        sampling: {
          status: 'not_sampled_incomplete_engine_state',
          samples: 0,
          rankingEligible: false
        },
        separatedFromDeterministicUtility: true
      },
      inputValidation: {
        status: isUnresolvedOutcome ? 'unresolved_action_outcome' : 'rejected',
        code: rowCode,
        fields: isUnresolvedOutcome ? [] : runtimeArraySlice(fields),
        reasons: isUnresolvedOutcome ? [] : runtimeArrayMap(mechanicBlockers, item => ({ ...item }))
      },
      search: null,
      learnedActionValue: null,
      rankingEligible: false,
      decisionScore: null,
      decisionBasis: rowBasis
    };
    Object.defineProperty(row, '_sourceCandidateIndex', {
      value: index, enumerable: false, configurable: false, writable: false
    });
    return row;
  });
  return {
    task: 'strategic_move_selection',
    modelVersion: 'strategic_move_policy_v4_public_value_boundary',
    scope: 'one_ply_move_policy',
    perspective: {
      actorId: input.actorId == null ? null : POLICY_RUNTIME_INTRINSICS.stringConstructor(input.actorId),
      side: null
    },
    initialUtility: null,
    evaluator: null,
    evaluatorQualification: null,
    evaluatorDetails: null,
    evaluatorModel: null,
    actionValueModel: null,
    valueContext: 'not_evaluated_incomplete_engine_state',
    search: { status: 'not_run_incomplete_engine_state' },
    rankedActions,
    selectionStatus,
    selectionBlockers: blockers,
    chosenAction: null,
    chosenScore: null,
    chosenDecisionBasis: decisionBasis
  };
}

function snapshotOwnerPrivateActionValueResearchGraph(root) {
  const state = { nodeCount: 0 };
  let active = null;
  const maximumNodes = 250000;
  const maximumDepth = 48;
  const maximumArrayLength = 100000;
  const maximumRecordKeys = 50000;

  function reject(path, reason) {
    const error = new POLICY_RUNTIME_INTRINSICS.typeErrorConstructor(
      'owner-private action-value research data is not a stable own-data graph at ' + path + ' (' + reason + ')'
    );
    POLICY_RUNTIME_INTRINSICS.reflectApply(
      POLICY_RUNTIME_INTRINSICS.objectDefineProperty, Object, [error, 'code', {
        value: 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
        enumerable: true,
        configurable: true,
        writable: true
      }]
    );
    throw error;
  }

  function descriptorIsOwnData(descriptor, enumerable) {
    return !!descriptor
      && descriptor.enumerable === enumerable
      && POLICY_RUNTIME_INTRINSICS.reflectApply(
        POLICY_RUNTIME_INTRINSICS.objectHasOwnProperty, descriptor, ['value']);
  }

  function assertCapturedArtifactIntrinsics(path) {
    const intrinsics = POLICY_RUNTIME_INTRINSICS;
    function requireDataFunction(target, key, expected) {
      const descriptor = intrinsics.reflectApply(
        intrinsics.objectGetOwnPropertyDescriptor, intrinsics.objectConstructor, [target, key]
      );
      if (!descriptor
          || !intrinsics.reflectApply(intrinsics.objectHasOwnProperty, descriptor, ['value'])
          || descriptor.value !== expected) {
        reject(path, 'ambient_intrinsic_mutated');
      }
    }
    requireDataFunction(intrinsics.objectConstructor, 'getOwnPropertyDescriptor',
      intrinsics.objectGetOwnPropertyDescriptor);
    requireDataFunction(intrinsics.objectConstructor, 'getPrototypeOf',
      intrinsics.objectGetPrototypeOf);
    requireDataFunction(intrinsics.objectConstructor, 'defineProperty',
      intrinsics.objectDefineProperty);
    requireDataFunction(intrinsics.objectConstructor, 'create', intrinsics.objectCreate);
    requireDataFunction(intrinsics.objectConstructor, 'freeze', intrinsics.objectFreeze);
    requireDataFunction(intrinsics.objectConstructor, 'keys', intrinsics.objectKeys);
    requireDataFunction(intrinsics.arrayConstructor, 'isArray', intrinsics.arrayIsArray);
    requireDataFunction(intrinsics.arrayPrototype, 'slice', intrinsics.arraySlice);
    requireDataFunction(intrinsics.arrayPrototype, 'map', intrinsics.arrayMap);
    requireDataFunction(intrinsics.arrayPrototype, 'some', intrinsics.arraySome);
    requireDataFunction(intrinsics.arrayPrototype, 'reduce', intrinsics.arrayReduce);
    requireDataFunction(intrinsics.arrayPrototype, 'sort', intrinsics.arraySort);
    requireDataFunction(intrinsics.reflectObject, 'ownKeys', intrinsics.reflectOwnKeys);
    requireDataFunction(intrinsics.reflectObject, 'apply', intrinsics.reflectApply);
    const objectPrototypeDescriptor = intrinsics.reflectApply(
      intrinsics.objectGetOwnPropertyDescriptor, intrinsics.objectConstructor,
      [intrinsics.objectConstructor, 'prototype']
    );
    if (!objectPrototypeDescriptor
        || !intrinsics.reflectApply(intrinsics.objectHasOwnProperty, objectPrototypeDescriptor, ['value'])
        || objectPrototypeDescriptor.value !== intrinsics.objectPrototype) {
      reject(path, 'ambient_object_constructor_prototype_mutated');
    }
    const arrayPrototypeDescriptor = intrinsics.reflectApply(
      intrinsics.objectGetOwnPropertyDescriptor, intrinsics.objectConstructor,
      [intrinsics.arrayConstructor, 'prototype']
    );
    if (!arrayPrototypeDescriptor
        || !intrinsics.reflectApply(intrinsics.objectHasOwnProperty, arrayPrototypeDescriptor, ['value'])
        || arrayPrototypeDescriptor.value !== intrinsics.arrayPrototype) {
      reject(path, 'ambient_array_constructor_prototype_mutated');
    }
  }

  function ownKeys(value, path, maximum) {
    let keys;
    try {
      keys = POLICY_RUNTIME_INTRINSICS.reflectApply(
        POLICY_RUNTIME_INTRINSICS.reflectOwnKeys, POLICY_RUNTIME_INTRINSICS.reflectObject, [value]);
    } catch (_error) {
      reject(path, 'reflection_failure');
    }
    assertCapturedArtifactIntrinsics(path);
    if (!keys || keys.length > maximum) reject(path, 'own_key_limit');
    for (let index = 0; index < keys.length; index += 1) {
      if (typeof keys[index] !== 'string') reject(path, 'symbol_key');
    }
    return keys;
  }

  function sameKeys(left, right) {
    if (left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (left[index] !== right[index]) return false;
    }
    return true;
  }

  function snapshot(value, depth, path) {
    if (value === null || typeof value === 'undefined'
        || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (!POLICY_RUNTIME_INTRINSICS.numberIsFinite(value)) reject(path, 'non_finite_number');
      return value;
    }
    if (typeof value !== 'object') reject(path, 'non_data_value');
    if (depth > maximumDepth) reject(path, 'maximum_depth');
    state.nodeCount += 1;
    if (state.nodeCount > maximumNodes) reject(path, 'maximum_node_count');

    for (let cursor = active; cursor; cursor = cursor.parent) {
      if (cursor.source === value) reject(path, 'cycle');
    }
    const frame = POLICY_RUNTIME_INTRINSICS.objectCreate(null);
    policyDefineDataField(frame, 'source', value);
    policyDefineDataField(frame, 'parent', active);
    active = frame;
    try {
      const arrayCheck = policyIsArray(value);
      if (arrayCheck.status !== 'data') reject(path, arrayCheck.status);
      const isArray = arrayCheck.value === true;
      let prototype;
      try {
        prototype = POLICY_RUNTIME_INTRINSICS.objectGetPrototypeOf(value);
      } catch (_error) {
        reject(path, 'prototype_reflection_failure');
      }
      assertCapturedArtifactIntrinsics(path);
      if (isArray) {
        if (prototype !== POLICY_RUNTIME_INTRINSICS.arrayPrototype) reject(path, 'exotic_array_prototype');
        let lengthDescriptor;
        try {
          lengthDescriptor = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(value, 'length');
        } catch (_error) {
          reject(path + '.length', 'reflection_failure');
        }
        assertCapturedArtifactIntrinsics(path + '.length');
        if (!descriptorIsOwnData(lengthDescriptor, false)
            || !POLICY_RUNTIME_INTRINSICS.numberIsSafeInteger(lengthDescriptor.value)
            || lengthDescriptor.value < 0 || lengthDescriptor.value > maximumArrayLength) {
          reject(path, 'invalid_array_length');
        }
        const length = lengthDescriptor.value;
        const keys = ownKeys(value, path, maximumArrayLength + 1);
        if (keys.length !== length + 1 || keys[length] !== 'length') reject(path, 'sparse_or_extra_array_property');
        const detached = new POLICY_RUNTIME_INTRINSICS.arrayConstructor(length);
        const sourceValues = new POLICY_RUNTIME_INTRINSICS.arrayConstructor(length);
        for (let index = 0; index < length; index += 1) {
          const key = POLICY_RUNTIME_INTRINSICS.stringConstructor(index);
          if (keys[index] !== key) reject(path, 'non_dense_array_key_order');
          let descriptor;
          try {
            descriptor = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(value, key);
          } catch (_error) {
            reject(path + '[' + index + ']', 'reflection_failure');
          }
          assertCapturedArtifactIntrinsics(path + '[' + index + ']');
          if (!descriptorIsOwnData(descriptor, true)) reject(path + '[' + index + ']', 'accessor_or_non_enumerable');
          policyDefineDataField(sourceValues, POLICY_RUNTIME_INTRINSICS.stringConstructor(index), descriptor.value);
          policyDefineDataField(detached, key, snapshot(descriptor.value, depth + 1, path + '[' + index + ']'));
        }
        const currentKeys = ownKeys(value, path, maximumArrayLength + 1);
        if (!sameKeys(keys, currentKeys)) reject(path, 'array_keys_changed_during_snapshot');
        let currentLength;
        try {
          currentLength = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(value, 'length');
        } catch (_error) {
          reject(path + '.length', 'reflection_failure');
        }
        assertCapturedArtifactIntrinsics(path + '.length');
        if (!descriptorIsOwnData(currentLength, false) || currentLength.value !== length
            || POLICY_RUNTIME_INTRINSICS.objectGetPrototypeOf(value) !== prototype) {
          reject(path, 'array_shape_changed_during_snapshot');
        }
        for (let index = 0; index < length; index += 1) {
          const key = POLICY_RUNTIME_INTRINSICS.stringConstructor(index);
          let current;
          try {
            current = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(value, key);
          } catch (_error) {
            reject(path + '[' + index + ']', 'reflection_failure');
          }
          assertCapturedArtifactIntrinsics(path + '[' + index + ']');
          if (!descriptorIsOwnData(current, true) || current.value !== sourceValues[index]) {
            reject(path + '[' + index + ']', 'array_value_changed_during_snapshot');
          }
        }
        assertCapturedArtifactIntrinsics(path);
        return POLICY_RUNTIME_INTRINSICS.reflectApply(
          POLICY_RUNTIME_INTRINSICS.objectFreeze, POLICY_RUNTIME_INTRINSICS.objectConstructor, [detached]);
      }

      if (prototype !== POLICY_RUNTIME_INTRINSICS.objectPrototype && prototype !== null) {
        reject(path, 'inherited_or_exotic_record');
      }
      const keys = ownKeys(value, path, maximumRecordKeys);
      const detached = POLICY_RUNTIME_INTRINSICS.reflectApply(
        POLICY_RUNTIME_INTRINSICS.objectCreate, Object, [null]);
      const sourceValues = new POLICY_RUNTIME_INTRINSICS.arrayConstructor(keys.length);
      for (let index = 0; index < keys.length; index += 1) {
        const key = keys[index];
        let descriptor;
        try {
          descriptor = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(value, key);
        } catch (_error) {
          reject(path + '.' + key, 'reflection_failure');
        }
        assertCapturedArtifactIntrinsics(path + '.' + key);
        if (!descriptorIsOwnData(descriptor, true)) reject(path + '.' + key, 'accessor_or_non_enumerable');
        policyDefineDataField(sourceValues, POLICY_RUNTIME_INTRINSICS.stringConstructor(index), descriptor.value);
        policyDefineDataField(detached, key, snapshot(descriptor.value, depth + 1, path + '.' + key));
      }
      const currentKeys = ownKeys(value, path, maximumRecordKeys);
      if (!sameKeys(keys, currentKeys)
          || POLICY_RUNTIME_INTRINSICS.objectGetPrototypeOf(value) !== prototype) {
        reject(path, 'record_shape_changed_during_snapshot');
      }
      for (let index = 0; index < keys.length; index += 1) {
        let current;
        try {
          current = POLICY_RUNTIME_INTRINSICS.objectGetOwnPropertyDescriptor(value, keys[index]);
        } catch (_error) {
          reject(path + '.' + keys[index], 'reflection_failure');
        }
        assertCapturedArtifactIntrinsics(path + '.' + keys[index]);
        if (!descriptorIsOwnData(current, true) || current.value !== sourceValues[index]) {
          reject(path + '.' + keys[index], 'record_value_changed_during_snapshot');
        }
      }
      assertCapturedArtifactIntrinsics(path);
      return POLICY_RUNTIME_INTRINSICS.reflectApply(
        POLICY_RUNTIME_INTRINSICS.objectFreeze, POLICY_RUNTIME_INTRINSICS.objectConstructor, [detached]);
    } finally {
      active = frame.parent;
    }
  }

  return snapshot(root, 0, '$');
}

function sameFeatureNameSchema(actual, expected) {
  const arrayCheck = policyIsArray(actual);
  if (arrayCheck.status !== 'data' || arrayCheck.value !== true
      || actual.length !== expected.length) return false;
  const seen = new POLICY_RUNTIME_INTRINSICS.setConstructor();
  for (let index = 0; index < expected.length; index += 1) {
    const value = actual[index];
    if (typeof value !== 'string' || runtimeSetHas(seen, value)) return false;
    runtimeSetAdd(seen, value);
  }
  for (let index = 0; index < expected.length; index += 1) {
    if (!runtimeSetHas(seen, expected[index])) return false;
  }
  return true;
}

function validateOwnerPrivateActionValueResearchModel(artifact) {
  const detached = snapshotOwnerPrivateActionValueResearchGraph(artifact);
  if (!detached || typeof detached !== 'object' || runtimeArrayIsArray(detached)
      || detached.schema !== OWNER_PRIVATE_ACTION_RESEARCH_MODEL_SCHEMA
      || detached.featureSchema !== OWNER_PRIVATE_ACTION_FEATURE_SCHEMA
      || detached.providerId !== OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID
      || detached.providerVersion !== OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_VERSION
      || detached.providerConfigSha256 !== OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256
      || !sameFeatureNameSchema(detached.featureNames, OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES)
      || !sameFeatureNameSchema(detached.model && detached.model.featureNames, OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES)) {
    const error = new POLICY_RUNTIME_INTRINSICS.typeErrorConstructor(
      'owner-private action-value research artifact does not match the exact versioned feature schema');
    error.code = 'OWNER_PRIVATE_ACTION_MODEL_SCHEMA_MISMATCH';
    throw error;
  }
  const binding = detached.providerBinding;
  if (!binding || binding.id !== OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID
      || binding.configSha256 !== OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256
      || binding.implementationSha256 !== OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_IMPLEMENTATION_SHA256) {
    const error = new POLICY_RUNTIME_INTRINSICS.typeErrorConstructor(
      'owner-private action-value research artifact provider identity is invalid');
    error.code = 'OWNER_PRIVATE_ACTION_MODEL_PROVIDER_MISMATCH';
    throw error;
  }
  ModelInference.validateActionValueModel(detached.model);
  return detached.model;
}

function createOwnerPrivateActionValueResearchChooser(artifact) {
  const actionValueModel = validateOwnerPrivateActionValueResearchModel(artifact);
  return function chooseOwnerPrivateResearchMove(input = {}) {
    const request = captureActorFeatureKnownnessRequest(input);
    try {
      return strategicPolicy.chooseStrategicMove({
        ...request,
        actionValueModel,
        actionFeatureProvider: ({ observation, candidate } = {}) =>
          buildOwnerPrivateActionValueFeatures(observation, candidate)
      });
    } catch (error) {
      if (!isIncompleteEngineStateError(error)) throw error;
      return incompleteEngineStateDecision(request, error);
    }
  };
}

function isIncompleteEngineStateError(error) {
  return error?.code === 'STRATEGY_CHAOS_MARK_STATE_INVALID'
    || error?.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    || error?.code === 'DETERMINISTIC_INPUT_INCOMPLETE';
}

function chooseStrategicMove(input = {}) {
  const request = captureActorFeatureKnownnessRequest(input);
  try {
    return strategicPolicy.chooseStrategicMove({
      ...request,
      actionValueModel: model,
      actionFeatureProvider: ({ observation, candidate } = {}) =>
        buildActionValueFeatures(observation, candidate)
    });
  } catch (error) {
    if (!isIncompleteEngineStateError(error)) throw error;
    return incompleteEngineStateDecision(request, error);
  }
}
// Hypothesis worlds need to be ranked by mechanics that actually consume
// their changed combat state. R455's frozen action-value inputs intentionally
// omit opponent status details, so reusing its learned score here would make
// Poison/Aegis alternatives score identically. Keep the baseline policy
// unchanged and expose the deterministic Engine utility as a separate,
// explicitly heuristic hypothesis scorer.
function chooseMechanicsMove(input = {}) {
  const captured = capturePolicyDecisionRequest(input);
  throwActorFeatureKnownnessError(captured.unknownInputs);
  const request = captured.request;
  const actions = request.legalActions;
  const actionArrayCheck = policyIsArray(actions);
  if (actionArrayCheck.status !== 'data' || !actionArrayCheck.value || actions.length === 0) {
    throw new TypeError('mechanics hypothesis chooser requires the caller-verified legal candidate array');
  }
  let result;
  try {
    result = strategicPolicy.chooseStrategicMove({
      ...request,
      actionValueModel: null,
      actionFeatureProvider: null
    });
  } catch (error) {
    if (!isIncompleteEngineStateError(error)) throw error;
    result = incompleteEngineStateDecision(request, error);
  }
  const rankedArrayCheck = policyIsArray(result.rankedActions);
  if (rankedArrayCheck.status !== 'data' || !rankedArrayCheck.value
      || result.rankedActions.length !== actions.length) {
    throw new TypeError('mechanics hypothesis chooser must score the complete caller-verified candidate array');
  }
  const seen = new POLICY_RUNTIME_INTRINSICS.setConstructor();
  let seenCandidateCount = 0;
  const rankedActions = runtimeArrayMap(result.rankedActions, row => {
    const index = row?._sourceCandidateIndex;
    if (!POLICY_RUNTIME_INTRINSICS.numberIsSafeInteger(index)
        || index < 0 || index >= actions.length || runtimeSetHas(seen, index)) {
      throw new TypeError('mechanics hypothesis chooser returned an invalid source candidate index');
    }
    runtimeSetAdd(seen, index);
    seenCandidateCount += 1;
    // The policy evaluates its normalized copy, but hypothesis aggregation
    // must see the exact object from the independent current-viewer provider.
    return { ...row, action: actions[index] };
  });
  if (seenCandidateCount !== actions.length) {
    throw new TypeError('mechanics hypothesis chooser omitted a caller-verified candidate');
  }
  return {
    ...result,
    rankedActions,
    // A candidate with unknown effect magnitude remains in the legal set but
    // prevents a globally sound recommendation until its outcome is modeled.
    chosenAction: result.chosenAction == null ? null : rankedActions[0].action
  };
}

function withPolicySelector(options = {}) {
  if (!options || typeof options !== 'object' || runtimeArrayIsArray(options)) {
    throw new TypeError('runtime factory options must be an object');
  }
  const configured = { ...options };
  if (Object.hasOwn(configured, 'hypothesisChooseMove')
      && typeof configured.hypothesisChooseMove !== 'function') {
    throw new TypeError('hypothesisChooseMove must be a function when supplied');
  }
  if (Object.hasOwn(configured, 'hypothesisScoreBasis')
      && (typeof configured.hypothesisScoreBasis !== 'string' || !runtimeStringTrim(configured.hypothesisScoreBasis))) {
    throw new TypeError('hypothesisScoreBasis must be a nonempty string when supplied');
  }
  if (typeof configured.chooseMove !== 'function') configured.chooseMove = chooseStrategicMove;
  if (typeof configured.hypothesisChooseMove !== 'function') {
    configured.hypothesisChooseMove = chooseMechanicsMove;
    configured.hypothesisScoreBasis = 'deterministic_engine_state_utility_reference';
  } else if (typeof configured.hypothesisScoreBasis !== 'string') {
    configured.hypothesisScoreBasis = 'caller_supplied_hypothesis_chooser';
  }
  return configured;
}
function getCompactPolicyInfo() {
  return Object.freeze({ id: model.policyVersion, version: MODEL_ID, modelSha256: MODEL_SHA256,
    featureCount: model.featureNames.length, featureNames: runtimeArraySlice(model.featureNames), status: 'frozen_synthetic_research_policy',
    sourceDomainAuthenticated: false, productionSubmissionEligible: false, productionSubmissionEnabled: false, activationAuthorized: false });
}
module.exports = Object.freeze({
  MODEL_ID,
  MODEL_SHA256,
  model,
  buildActionValueFeatures,
  buildOwnerPrivateActionValueFeatures,
  OWNER_PRIVATE_ACTION_FEATURE_SCHEMA,
  OWNER_PRIVATE_ACTION_FEATURE_NAMES,
  OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES,
  OWNER_PRIVATE_ACTION_RESEARCH_MODEL_SCHEMA,
  OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID,
  OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_VERSION,
  OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256,
  OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_IMPLEMENTATION_SHA256,
  snapshotOwnerPrivateActionValueResearchGraph,
  validateOwnerPrivateActionValueResearchModel,
  createOwnerPrivateActionValueResearchChooser,
  assertActorFeatureKnownness,
  chooseStrategicMove,
  chooseMechanicsMove,
  withPolicySelector,
  getCompactPolicyInfo
});
