
'use strict';

// Strategic move policy v4. The move engine is separate from WPR.
// It ranks caller-certified legal actions using the combat kernel for attacks
// and explicit injected resolvers for non-attack action kinds.

const { resolveAttack, collectProcResolutionUncertainty } = __require("src/core/engine.js");
const { resolveDeterministicAttackPreview } = __require("src/strategy/deterministic_forecast.js");
const { RandomStream } = __require("src/core/random_triggers.js");
const { getSkill, skillBook } = __require("src/core/skill_rules.js");
const NativeTokenTransitionContract = __require("src/core/native_token_transition_contract.js");
const {
  readAdvancedResource,
  applyResourceTransition,
  snapshotResourceTransition
} = __require("src/core/advanced_resource.js");
const { resolveCombatClass, cloneCombatantsPreservingExistingOwnership } =
  __require("src/core/effects.js");
const { buildPublicStateValueObservation, terminalWinProbability, validateObservableOutcomeEvaluator } = __require("src/strategy/strategic_value_observation.js");
const { buildStrategicValueFeatures, FEATURE_SCHEMA: STRATEGIC_VALUE_FEATURE_SCHEMA } = __require("src/strategy/strategic_value_features.js");
const { createBranchPublicHistoryState, advanceBranchPublicHistoryState, resolveBranchValueContext } = __require("src/strategy/strategic_public_history_branch.js");
const { predictActionValue } = __require("src/strategy/model_inference.js");
const { buildActorObservableSelectorInput } = __require("src/strategy/strategic_observation.js");
const {
  candidateExecutionIdentity,
  copyCurrentViewerTokenDescriptorSidecar,
  getCurrentViewerTokenDescriptorForSettlement,
  resolveTrustedHypothesisScenarioAegisOverkillPolicy,
  resolveTrustedHypothesisScenarioTokenTransitionPolicy
} = __require("src/strategy/live_hypothesis_decision.js");

const DEFAULT_WEIGHTS = Object.freeze({
  hpFraction: 1.0,
  shieldFraction: 0.30,
  aliveBonus: 0.15,
  resourceFraction: 0.0,
  dotDamageFraction: 0.0,
  poisonTurnPenalty: 0.0,
  bleedStackTurnPenalty: 0.0,
  burnTurnPenalty: 0.0,
  stunTurnPenalty: 0.0,
  debuffCountPenalty: 0.0,
  terminalWinBonus: 1000.0
});

function finite(value, label) {
  if (typeof value !== 'number' || !MATERIAL_STATE_INTRINSICS.isFinite(value)) throw new TypeError(label + ' must be finite');
  return value;
}

const MATERIAL_STATE_INTRINSICS = Object.freeze({
  getOwnPropertyDescriptor: Object.getOwnPropertyDescriptor,
  getPrototypeOf: Object.getPrototypeOf,
  objectPrototype: Object.prototype,
  ownKeys: Reflect.ownKeys,
  defineProperty: Object.defineProperty,
  objectCreate: Object.create,
  weakMapConstructor: WeakMap,
  weakMapGet: WeakMap.prototype.get,
  weakMapSet: WeakMap.prototype.set,
  arrayConstructor: Array,
  hasOwnProperty: Object.prototype.hasOwnProperty,
  reflectApply: Reflect.apply,
  objectHasOwn: Object.hasOwn,
  isArray: Array.isArray,
  isFinite: Number.isFinite,
  isSafeInteger: Number.isSafeInteger,
  isInteger: Number.isInteger,
  arrayMap: Array.prototype.map,
  arrayFilter: Array.prototype.filter,
  arraySort: Array.prototype.sort,
  arraySome: Array.prototype.some,
  arrayFind: Array.prototype.find,
  arrayEvery: Array.prototype.every,
  max: Math.max,
  min: Math.min,
  round: Math.round,
  stringTrim: String.prototype.trim,
  objectFreeze: Object.freeze
});

function materialStringTrim(value) {
  return MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.stringTrim, value, []);
}

// If hostile ownKeys reflection prevents enumerating a combatant, read only this
// bounded set of fields that the maintained policy/Engine may consume. Each
// value is still obtained via its own property descriptor; accessors are never
// invoked. Fields outside this set remain explicitly unknown on the snapshot.
const MATERIAL_STATE_RECORD_ENUMERATION_FAILURE = Symbol('material_state_record_enumeration_failure');
const MATERIAL_STATE_COMBATANT_SNAPSHOT_FIELDS = Object.freeze([
  'id', 'side', 'position', 'slot', 'slotVacant', 'class', 'role',
  'advanced_class_name', 'advancedClassName', 'advanced_resource',
  'advanced_resource_max', 'advanced_resource_name', 'advancedResource',
  'advancedResourceMax', 'resource_max', 'maxHP', 'hp', 'alive', 'shield',
  'resource', 'resourceMax', 'tokens', 'tokensMax', 'tokens_max',
  'attack', 'attackCore', 'attackEquipment', 'petAttackContribution', 'petAttackRaw',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw',
  'critChance', 'critMultiplier', 'retaliationCritChance', 'retaliationCritMultiplier',
  'evadeChance', 'accuracy', 'damageDealt', 'damage_dealt', 'dealt',
  'poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns', 'burnTurns',
  'dotOwnerStartTicksApplied', 'burnDamagePenaltyActive', 'burnActionPending',
  'stunTurns', 'frostfireEffects', 'tauntTurnsRemaining',
  'tauntSkipNextOwnerEnd', 'tauntSource', 'witchMarks', 'witchHuntEnabled',
  'chaosMarks', 'chaosRecoveryTurns', 'chaosRecoveryRate', 'chaosRecoveryChains',
  'reviveShieldAmount', 'reviveShieldTurns', 'targetMarks', 'debuffCount',
  'debuffs', 'effects', 'buffs', 'hasBuff', 'cooldowns', 'skills', 'equippedSkills',
  'oathShieldLayer', 'manaShieldLayer', 'manaShieldTurns', 'divineBarrierLayer',
  'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
  'radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle',
  'aegisProtections', 'oathShieldCooldown', 'miracleThreadUsed',
  'miracleThreadHealCut', 'partyArmorPenBuff', 'partyArmorPenTurns',
  'partyArmorPenSkipNextOwnerEnd', 'partyArmorPenApplierId',
  // Keep the bounded roster snapshot aligned with Engine's attacker probes
  // and formula projection. Omitting any of these on an ownKeys failure would
  // silently turn a captured formula operand into an Engine default.
  'armorPenBuff', 'backStabPenetration', 'advancedResourceName',
  'sourceFieldStates', 'outgoingMultiplier', 'exploitTrait',
  'exchangeDamageMultiplier', 'damageTakenMultiplier', 'combatOutgoingMultiplier',
  'blackSkyRainQueue', 'meteorQueue'
]);

const MATERIAL_STATE_FIELD_FAILURES = new MATERIAL_STATE_INTRINSICS.weakMapConstructor();

function recordMaterialSnapshotFieldFailure(record, field, state) {
  let failures = MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.weakMapGet, MATERIAL_STATE_FIELD_FAILURES, [record]
  );
  if (!failures) {
    failures = MATERIAL_STATE_INTRINSICS.objectCreate(null);
    MATERIAL_STATE_INTRINSICS.reflectApply(
      MATERIAL_STATE_INTRINSICS.weakMapSet, MATERIAL_STATE_FIELD_FAILURES, [record, failures]
    );
  }
  MATERIAL_STATE_INTRINSICS.defineProperty(failures, field, {
    configurable: true, enumerable: true, writable: false, value: state
  });
}

function readMaterialSnapshotFieldFailure(record, field) {
  const failures = MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.weakMapGet, MATERIAL_STATE_FIELD_FAILURES, [record]
  );
  if (!failures) return null;

  // A field-specific failure is authoritative. In particular, do not allow
  // a successful row-level ownKeys fallback to erase an accessor or a
  // descriptor trap for the exact material field being consumed.
  const fieldFailure = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(failures, field);
  if (fieldFailure && materialHasOwn(fieldFailure, 'value')) {
    // A bounded descriptor read that confirms an optional field is absent is
    // different from an uninspectable field or an accessor-backed value.
    return fieldFailure.value === 'absent' ? null : fieldFailure.value;
  }

  // Conversely, a successfully copied allowlisted own-data property must
  // remain usable even when enumeration of the source Proxy failed. Only
  // fields that the bounded fallback could not snapshot inherit the row-level
  // enumeration uncertainty.
  const captured = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(record, field);
  if (captured && materialHasOwn(captured, 'value')) return null;

  const enumerationFailure = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(
    failures, MATERIAL_STATE_RECORD_ENUMERATION_FAILURE
  );
  return enumerationFailure && materialHasOwn(enumerationFailure, 'value')
    ? enumerationFailure.value : null;
}

function materialHasOwn(record, field) {
  return MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.hasOwnProperty,
    record,
    [field]
  );
}

function materialArrayMap(array, callback) {
  return MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.arrayMap,
    array,
    [callback]
  );
}

function materialArrayFilter(array, callback) {
  return MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.arrayFilter,
    array,
    [callback]
  );
}

function materialArraySort(array, compare) {
  return MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.arraySort,
    array,
    [compare]
  );
}

function materialArraySome(array, callback) {
  return MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.arraySome,
    array,
    [callback]
  );
}

function materialArrayFind(array, callback) {
  return MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.arrayFind,
    array,
    [callback]
  );
}

function materialArrayEvery(array, callback) {
  return MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.arrayEvery,
    array,
    [callback]
  );
}

function inspectMaterialOwnField(record, field) {
  if (record == null || (typeof record !== 'object' && typeof record !== 'function')) {
    return { state: 'invalid_record' };
  }
  const snapshotFailure = readMaterialSnapshotFieldFailure(record, field);
  if (snapshotFailure) return { state: snapshotFailure };
  let descriptor;
  try {
    descriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(record, field);
  } catch (_reflectionError) {
    return { state: 'reflection_failure' };
  }
  if (!descriptor) return { state: 'missing' };
  if (!materialHasOwn(descriptor, 'value')) {
    return { state: 'accessor' };
  }
  return { state: 'value', value: descriptor.value };
}

function failMaterialInput(field, reason, code, message = null) {
  const error = new TypeError(message
    || ('material evaluator requires ' + field + ' to be an explicit own-data value'));
  error.code = code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
    ? 'STRATEGY_STUN_STATUS_STATE_INVALID' : 'STRATEGY_MECHANIC_STATE_INVALID';
  error.materialInputCode = code;
  error.field = field;
  error.reason = reason;
  throw error;
}

function materialFieldReason(observed) {
  if (observed.state === 'missing') return 'missing_own_data';
  if (observed.state === 'accessor') return 'accessor';
  if (observed.state === 'reflection_failure') return 'reflection_failure';
  if (observed.state === 'invalid_record') return 'invalid_record';
  if (observed.state === 'value' && observed.value === null) return 'null';
  if (observed.state === 'value' && observed.value === undefined) return 'undefined';
  return 'invalid_value';
}

function readMaterialOwnNumber(unit, field, {
  required = false,
  positive = false,
  safeInteger = false,
  code
} = {}) {
  const observed = inspectMaterialOwnField(unit, field);
  const value = observed.value;
  const valid = observed.state === 'value'
    && typeof value === 'number'
    && MATERIAL_STATE_INTRINSICS.isFinite(value)
    && value >= 0
    && (!positive || value > 0)
    && (!safeInteger || MATERIAL_STATE_INTRINSICS.isSafeInteger(value));
  if (!valid) {
    if (required) {
      const reason = observed.state === 'value'
        ? (observed.value === null ? 'null'
          : observed.value === undefined ? 'undefined'
            : positive && typeof observed.value === 'number' && observed.value <= 0
              ? 'must_be_positive'
              : safeInteger && typeof observed.value === 'number' && !MATERIAL_STATE_INTRINSICS.isSafeInteger(observed.value)
                ? 'invalid_safe_integer' : 'invalid_numeric_value')
        : materialFieldReason(observed);
      failMaterialInput(field, reason, code);
    }
    return null;
  }
  return value;
}

function readMaterialOwnBoolean(unit, field, { required = false, code } = {}) {
  const observed = inspectMaterialOwnField(unit, field);
  if (observed.state !== 'value' || typeof observed.value !== 'boolean') {
    if (required) {
      const reason = observed.state === 'value'
        ? (observed.value === null ? 'null' : observed.value === undefined ? 'undefined' : 'invalid_boolean_value')
        : materialFieldReason(observed);
      failMaterialInput(field, reason, code);
    }
    return null;
  }
  return observed.value;
}

function readMaterialOwnIdentity(unit, field) {
  const observed = inspectMaterialOwnField(unit, field);
  const value = observed.value;
  const valid = observed.state === 'value'
    && ((typeof value === 'string' && materialStringTrim(value) !== '')
      || (typeof value === 'number' && MATERIAL_STATE_INTRINSICS.isFinite(value)));
  if (!valid) {
    const reason = observed.state === 'value' ? 'invalid_identity_value' : materialFieldReason(observed);
    failMaterialInput(field, reason, 'STRATEGY_MATERIAL_IDENTITY_STATE_INVALID');
  }
  return value;
}

function readMaterialOwnValue(unit, field) {
  const observed = inspectMaterialOwnField(unit, field);
  return observed.state === 'value' ? observed.value : undefined;
}

function readMaterialOwnText(unit, field) {
  const observed = inspectMaterialOwnField(unit, field);
  if (observed.state !== 'value' || typeof observed.value !== 'string' || !materialStringTrim(observed.value)) {
    return null;
  }
  return observed.value;
}

function isMaterialUnitAlive(unit) {
  const alive = readMaterialOwnBoolean(unit, 'alive', {
    required: true,
    code: 'STRATEGY_MATERIAL_ALIVE_STATE_INVALID'
  });
  const hp = readMaterialOwnNumber(unit, 'hp', {
    required: true,
    code: 'STRATEGY_MATERIAL_HP_STATE_INVALID'
  });
  return alive === true && hp > 0;
}

function assertMaterialActorAlive(unit, actorId, label = 'actor') {
  if (!isMaterialUnitAlive(unit)) {
    throw new RangeError(String(label) + ' ' + String(actorId) + ' is not alive');
  }
}

function readMaterialArraySnapshot(unit, field, { required = false, code } = {}) {
  const observed = inspectMaterialOwnField(unit, field);
  let isArray = false;
  if (observed.state === 'value') {
    try {
      isArray = MATERIAL_STATE_INTRINSICS.isArray(observed.value);
    } catch (_reflectionError) {
      if (required) failMaterialInput(field, 'reflection_failure', code);
      return null;
    }
  }
  if (!isArray) {
    if (required) {
      const reason = observed.state === 'value' ? 'invalid_array_value' : materialFieldReason(observed);
      failMaterialInput(field, reason, code);
    }
    return null;
  }

  const sourceArray = observed.value;
  let lengthDescriptor;
  try {
    lengthDescriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(sourceArray, 'length');
  } catch (_reflectionError) {
    if (required) failMaterialInput(field, 'reflection_failure', code);
    return null;
  }
  const length = lengthDescriptor
    && materialHasOwn(lengthDescriptor, 'value')
    ? lengthDescriptor.value : null;
  if (!MATERIAL_STATE_INTRINSICS.isSafeInteger(length) || length < 0 || length > 10000) {
    if (required) failMaterialInput(field, 'invalid_array_length', code);
    return null;
  }

  const values = [];
  for (let index = 0; index < length; index += 1) {
    const item = inspectMaterialOwnField(sourceArray, String(index));
    if (item.state !== 'value') {
      if (required) failMaterialInput(field + '[' + index + ']', materialFieldReason(item), code);
      return null;
    }
    MATERIAL_STATE_INTRINSICS.defineProperty(values, String(index), {
      configurable: true, enumerable: true, writable: true, value: item.value
    });
  }
  return values;
}

function idKey(value) {
  if (value == null || materialStringTrim(String(value)) === '') throw new TypeError('combatant/action ID is required');
  return String(value);
}

function snapshotMaterialArray(value, label, {
  minimumLength = 0,
  maximumLength = 100
} = {}) {
  let isArray;
  let lengthDescriptor;
  try {
    isArray = MATERIAL_STATE_INTRINSICS.isArray(value);
    lengthDescriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(value, 'length');
  } catch (_reflectionError) {
    throw new TypeError(label + ' must be a dense own-data array');
  }
  const length = lengthDescriptor && materialHasOwn(lengthDescriptor, 'value')
    ? lengthDescriptor.value : null;
  if (!isArray || !MATERIAL_STATE_INTRINSICS.isSafeInteger(length)
      || length < minimumLength || length > maximumLength) {
    throw new TypeError(label + ' must contain between '
      + minimumLength + ' and ' + maximumLength + ' entries');
  }

  const snapshot = new MATERIAL_STATE_INTRINSICS.arrayConstructor(length);
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try {
      descriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(value, String(index));
    } catch (_reflectionError) {
      throw new TypeError(label + '[' + index + '] descriptor could not be read');
    }
    if (!descriptor || !descriptor.enumerable || !materialHasOwn(descriptor, 'value')) {
      throw new TypeError(label + '[' + index + '] must be a dense own-data entry');
    }
    MATERIAL_STATE_INTRINSICS.defineProperty(snapshot, String(index), {
      configurable: true,
      enumerable: true,
      writable: true,
      value: descriptor.value
    });
  }
  return snapshot;
}

function copyMaterialArray(array) {
  const copy = new MATERIAL_STATE_INTRINSICS.arrayConstructor(array.length);
  for (let index = 0; index < array.length; index += 1) {
    MATERIAL_STATE_INTRINSICS.defineProperty(copy, String(index), {
      configurable: true,
      enumerable: true,
      writable: true,
      value: array[index]
    });
  }
  return copy;
}

function snapshotMaterialResourceSourceStates(value, snapshotRecord, combatantIndex) {
  if (value == null || (typeof value !== 'object' && typeof value !== 'function')) {
    return { valid: true, value };
  }

  // This sidecar is a source-knownness ledger, not an inheritance-backed
  // defaults object. Accept only the normalizer's plain/null-prototype record
  // shape. A custom prototype could make a missing own tag look populated to
  // callers outside this descriptor-only snapshot path.
  let prototype;
  try {
    prototype = MATERIAL_STATE_INTRINSICS.getPrototypeOf(value);
  } catch (_reflectionError) {
    recordMaterialSnapshotFieldFailure(snapshotRecord, 'sourceFieldStates', 'reflection_failure');
    return { valid: false, value: undefined };
  }
  if (prototype !== null && prototype !== MATERIAL_STATE_INTRINSICS.objectPrototype) {
    recordMaterialSnapshotFieldFailure(snapshotRecord, 'sourceFieldStates', 'invalid_prototype');
    return { valid: false, value: undefined };
  }

  // The deterministic Engine consumes five R246 mechanic tags plus the two
  // Advanced Resource aliases. The current-viewer attack resolver also needs
  // the seven R244 combat-stat source states to avoid defaulting absent channels
  // to zero. Copy only these nested members by own descriptor.
  const snapshot = MATERIAL_STATE_INTRINSICS.objectCreate(null);
  const fields = [
    'chaosMarks', 'stunTurns', 'burnTurns',
    'burnDamagePenaltyActive', 'burnActionPending',
    'advanced_resource', 'advanced_resource_max', 'hp_max',
    'attack_core_effective', 'equipment_attack', 'pet_attack_contribution',
    'defense_core_effective', 'equipment_defense',
    'pet_defense_contribution', 'pet_defense_raw_total'
  ];
  // Object.prototype is the legitimate prototype for normalized records, but
  // a page can poison it after module initialization. Reject only inherited
  // source-state names relevant to this ledger, without invoking accessors.
  if (prototype === MATERIAL_STATE_INTRINSICS.objectPrototype) {
    // A page may extend Object.prototype itself. Checking only its own
    // descriptors misses tags inherited from that parent; the later detached
    // null-prototype snapshot would then erase the contradiction and make the
    // field look absent. A normalized ordinary record is safe only while the
    // intrinsic Object.prototype remains the root of the chain.
    let objectPrototypeParent;
    try {
      objectPrototypeParent = MATERIAL_STATE_INTRINSICS.getPrototypeOf(prototype);
    } catch (_reflectionError) {
      recordMaterialSnapshotFieldFailure(snapshotRecord, 'sourceFieldStates', 'reflection_failure');
      return { valid: false, value: undefined };
    }
    if (objectPrototypeParent !== null) {
      recordMaterialSnapshotFieldFailure(snapshotRecord, 'sourceFieldStates', 'invalid_prototype_chain');
      return { valid: false, value: undefined };
    }
    for (let index = 0; index < fields.length; index += 1) {
      let inheritedDescriptor;
      try {
        inheritedDescriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(
          prototype, fields[index]
        );
      } catch (_reflectionError) {
        recordMaterialSnapshotFieldFailure(snapshotRecord, 'sourceFieldStates', 'reflection_failure');
        return { valid: false, value: undefined };
      }
      if (inheritedDescriptor) {
        recordMaterialSnapshotFieldFailure(snapshotRecord, 'sourceFieldStates', 'inherited_source_field');
        return { valid: false, value: undefined };
      }
    }
  }
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    let descriptor;
    try {
      descriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(value, field);
    } catch (_reflectionError) {
      recordMaterialSnapshotFieldFailure(snapshotRecord, 'sourceFieldStates', 'reflection_failure');
      return { valid: false, value: undefined };
    }
    if (!descriptor) continue;
    if (!materialHasOwn(descriptor, 'value')) {
      recordMaterialSnapshotFieldFailure(snapshotRecord, 'sourceFieldStates', 'accessor');
      return { valid: false, value: undefined };
    }
    MATERIAL_STATE_INTRINSICS.defineProperty(snapshot, field, {
      configurable: true,
      enumerable: true,
      writable: false,
      value: descriptor.value
    });
  }
  return { valid: true, value: snapshot };
}

function snapshotMaterialCombatant(unit, index, snapshotRecord = null) {
  if (!unit || typeof unit !== 'object' || MATERIAL_STATE_INTRINSICS.isArray(unit)) {
    throw new TypeError('state.combatants[' + index + '] must be a combatant record');
  }

  // Engine resolvers and structuredClone must never receive a caller Proxy.
  // If enumeration is hostile, switch to bounded descriptor reads and record
  // that the resulting detached row is only a partial view.
  const snapshot = snapshotRecord || {};
  let keys;
  let enumerationFailed = false;
  try {
    keys = MATERIAL_STATE_INTRINSICS.ownKeys(unit);
  } catch (_reflectionError) {
    enumerationFailed = true;
    keys = MATERIAL_STATE_COMBATANT_SNAPSHOT_FIELDS;
    recordMaterialSnapshotFieldFailure(
      snapshot, MATERIAL_STATE_RECORD_ENUMERATION_FAILURE, 'reflection_failure'
    );
  }

  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    let descriptor;
    try {
      descriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(unit, key);
    } catch (_reflectionError) {
      if (key === 'sourceFieldStates') {
        failMaterialInput('combatants[' + index + '].sourceFieldStates',
          'reflection_failure', 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID');
      }
      // Preserve field-level evidence; downstream typed readers abstain only
      // when the affected material input is required by a candidate.
      recordMaterialSnapshotFieldFailure(snapshot, key, 'reflection_failure');
      continue;
    }
    if (!descriptor) {
      // In the bounded fallback, the direct descriptor read confirms absence
      // of this optional source-provenance record. Do not inherit the row-level
      // ownKeys failure for a field whose absence was individually observed.
      if (key === 'sourceFieldStates' && enumerationFailed) {
        recordMaterialSnapshotFieldFailure(snapshot, key, 'absent');
      } else {
        recordMaterialSnapshotFieldFailure(snapshot, key, 'missing');
      }
      continue;
    }
    if (!materialHasOwn(descriptor, 'value')) {
      recordMaterialSnapshotFieldFailure(snapshot, key, 'accessor');
      continue;
    }
    let value = descriptor.value;
    if (key === 'sourceFieldStates') {
      const nested = snapshotMaterialResourceSourceStates(value, snapshot, index);
      if (!nested.valid) continue;
      value = nested.value;
    }
    MATERIAL_STATE_INTRINSICS.defineProperty(snapshot, key, {
      configurable: true,
      enumerable: descriptor.enumerable,
      writable: true,
      value
    });
  }
  return snapshot;
}
function snapshotRosterReferences(roster) {
  let isArray;
  let lengthDescriptor;
  try {
    isArray = MATERIAL_STATE_INTRINSICS.isArray(roster);
    lengthDescriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(roster, 'length');
  } catch (_reflectionError) {
    failMaterialInput('combatants', 'reflection_failure', 'STRATEGY_MATERIAL_STATE_INVALID',
      'state.combatants must contain a dense own-data roster array');
  }
  const length = lengthDescriptor
    && materialHasOwn(lengthDescriptor, 'value')
    ? lengthDescriptor.value : null;
  if (!isArray || !MATERIAL_STATE_INTRINSICS.isSafeInteger(length)
      || length < 2 || length > 100) {
    throw new TypeError('state.combatants must contain between 2 and 100 combatants');
  }

  // A detached policy snapshot normally strips module-private Effects
  // identity. For a roster containing previously Engine-issued combatants,
  // first use the Effects descriptor validator to clone those exact rows and
  // preserve only their existing ownership markers. Caller-owned/Proxy input
  // still falls back to the bounded material snapshot below.
  const engineSnapshot = cloneCombatantsPreservingExistingOwnership(roster);
  const snapshot = engineSnapshot || new MATERIAL_STATE_INTRINSICS.arrayConstructor(length);
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try {
      descriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(roster, String(index));
    } catch (_reflectionError) {
      failMaterialInput('combatants[' + index + ']', 'reflection_failure',
        'STRATEGY_MATERIAL_STATE_INVALID',
        'state.combatants[' + index + '] descriptor could not be read');
    }
    if (!descriptor) {
      failMaterialInput('combatants[' + index + ']', 'missing_own_data',
        'STRATEGY_MATERIAL_STATE_INVALID',
        'each combatant must be an own-data roster entry');
    }
    if (!materialHasOwn(descriptor, 'value')) {
      failMaterialInput('combatants[' + index + ']', 'accessor',
        'STRATEGY_MATERIAL_STATE_INVALID',
        'each combatant must be an own-data roster entry');
    }
    if (engineSnapshot) {
      // Mutate the detached, already-branded row in place. Besides sanitizing
      // nested sourceFieldStates, this attaches the policy's WeakMap field-
      // uncertainty metadata to the same object without losing Effects
      // ownership on the exact clone.
      snapshotMaterialCombatant(snapshot[index], index, snapshot[index]);
    } else {
      MATERIAL_STATE_INTRINSICS.defineProperty(snapshot, String(index), {
        configurable: true,
        enumerable: true,
        writable: true,
        value: snapshotMaterialCombatant(descriptor.value, index)
      });
    }
  }
  return snapshot;
}

function appendMaterialArrayValue(array, value) {
  const index = array.length;
  MATERIAL_STATE_INTRINSICS.defineProperty(array, String(index), {
    configurable: true,
    enumerable: true,
    writable: true,
    value
  });
}

function appendUniqueMaterialArrayValue(array, value) {
  for (let index = 0; index < array.length; index += 1) {
    if (array[index] === value) return;
  }
  appendMaterialArrayValue(array, value);
}

function cloneCombatantRoster(value) {
  // Search callbacks receive detached rosters. Preserve private Engine
  // ownership only through the descriptor-validated Effects snapshot routine
  // and only for combatants whose source identity was already Engine-issued.
  // Ordinary caller rows retain the established structuredClone boundary.
  const engineSnapshot = cloneCombatantsPreservingExistingOwnership(value);
  return engineSnapshot === null ? structuredClone(value) : engineSnapshot;
}

function normalizeRoster(roster) {
  const snapshot = snapshotRosterReferences(roster);
  const ids = [];
  const sides = [];
  for (let index = 0; index < snapshot.length; index += 1) {
    const unit = snapshot[index];
    if (!unit || typeof unit !== 'object' || MATERIAL_STATE_INTRINSICS.isArray(unit)) {
      throw new TypeError('each combatant must be an object');
    }
    const key = idKey(readMaterialOwnIdentity(unit, 'id'));
    for (let seenIndex = 0; seenIndex < ids.length; seenIndex += 1) {
      if (ids[seenIndex] === key) {
        throw new TypeError('duplicate combatant id: ' + key);
      }
    }
    appendMaterialArrayValue(ids, key);

    const side = String(readMaterialOwnIdentity(unit, 'side'));
    let sideSeen = false;
    for (let sideIndex = 0; sideIndex < sides.length; sideIndex += 1) {
      if (sides[sideIndex] === side) {
        sideSeen = true;
        break;
      }
    }
    if (!sideSeen) appendMaterialArrayValue(sides, side);

    readMaterialOwnBoolean(unit, 'alive', {
      required: true,
      code: 'STRATEGY_MATERIAL_ALIVE_STATE_INVALID'
    });
  }
  if (sides.length !== 2) {
    throw new TypeError('strategic move policy requires exactly two sides; received ' + sides.length);
  }
  return snapshot;
}

function findUnit(roster, id, label) {
  const key = idKey(id);
  // Do not call Array.prototype.find here. Roster combatant descriptor traps
  // run during normalizeRoster and may replace page-owned Array methods.
  for (let index = 0; index < roster.length; index += 1) {
    const row = roster[index];
    if (idKey(readMaterialOwnIdentity(row, 'id')) === key) return row;
  }
  throw new RangeError(String(label) + ' ' + key + ' is not in the supplied roster');
}

function summarizeEffectRows(effectRows, {
  requiredForDebuffs = false,
  code = 'STRATEGY_MATERIAL_DEBUFF_STATE_INVALID'
} = {}) {
  if (!effectRows) return null;
  let debuffCount = 0;
  let debuffCountKnown = true;
  let timedModifierCount = 0;
  let timedModifierCountKnown = true;
  for (let index = 0; index < effectRows.length; index += 1) {
    const effect = effectRows[index];
    if (!effect || typeof effect !== 'object') {
      if (requiredForDebuffs) failMaterialInput('effects[' + index + ']', 'invalid_effect_row', code);
      return null;
    }
    const debuff = inspectMaterialOwnField(effect, 'debuff');
    const kind = inspectMaterialOwnField(effect, 'kind');
    if (debuff.state === 'accessor' || debuff.state === 'reflection_failure'
        || kind.state === 'accessor' || kind.state === 'reflection_failure') {
      if (requiredForDebuffs) {
        failMaterialInput('effects[' + index + '].debuff/kind', 'accessor_or_reflection_failure', code);
      }
      debuffCountKnown = false;
    } else if ((debuff.state === 'value' && debuff.value === true)
        || (kind.state === 'value' && kind.value === 'debuff')) {
      debuffCount += 1;
    }

    const turns = inspectMaterialOwnField(effect, 'turns');
    if (turns.state === 'accessor' || turns.state === 'reflection_failure') {
      timedModifierCountKnown = false;
    } else if (turns.state === 'value') {
      const rawTurns = turns.value;
      const numericTurns = (typeof rawTurns === 'number' || typeof rawTurns === 'string'
        || typeof rawTurns === 'boolean') ? Number(rawTurns) : NaN;
      if (!MATERIAL_STATE_INTRINSICS.isFinite(numericTurns)) timedModifierCountKnown = false;
      else if (numericTurns > 0) timedModifierCount += 1;
    }
  }
  return {
    debuffCount: debuffCountKnown ? debuffCount : null,
    timedModifierCount: timedModifierCountKnown ? timedModifierCount : null
  };
}

function readMaterialDebuffCount(unit, weights, effectsSummary, explicit) {
  const required = weights.debuffCountPenalty > 0;
  if (explicit.state === 'value') {
    if (typeof explicit.value === 'number' && MATERIAL_STATE_INTRINSICS.isFinite(explicit.value) && explicit.value >= 0) {
      return explicit.value;
    }
    if (required) failMaterialInput('debuffCount', 'invalid_numeric_value',
      'STRATEGY_MATERIAL_DEBUFF_STATE_INVALID');
    return null;
  }
  if (explicit.state !== 'missing') {
    if (required) failMaterialInput('debuffCount', materialFieldReason(explicit),
      'STRATEGY_MATERIAL_DEBUFF_STATE_INVALID');
    return null;
  }

  const debuffs = readMaterialArraySnapshot(unit, 'debuffs', {
    required,
    code: 'STRATEGY_MATERIAL_DEBUFF_STATE_INVALID'
  });
  if (!debuffs) return null;
  for (let index = 0; index < debuffs.length; index += 1) {
    const row = debuffs[index];
    if (!row || typeof row !== 'object') {
      if (required) failMaterialInput('debuffs[' + index + ']', 'invalid_debuff_row',
        'STRATEGY_MATERIAL_DEBUFF_STATE_INVALID');
      return null;
    }
  }
  if (!effectsSummary || effectsSummary.debuffCount == null) {
    if (required) failMaterialInput('effects', 'missing_or_invalid_debuff_rows',
      'STRATEGY_MATERIAL_DEBUFF_STATE_INVALID');
    return null;
  }
  return debuffs.length + effectsSummary.debuffCount;
}

function readFrostfireDamageRemaining(unit, required) {
  const effects = readMaterialArraySnapshot(unit, 'frostfireEffects', {
    required,
    code: 'STRATEGY_MATERIAL_DOT_STATE_INVALID'
  });
  if (!effects) return null;
  let total = 0;
  for (let index = 0; index < effects.length; index += 1) {
    const effect = effects[index];
    if (!effect || typeof effect !== 'object') {
      if (required) failMaterialInput('frostfireEffects[' + index + ']', 'invalid_effect_row',
        'STRATEGY_MATERIAL_DOT_STATE_INVALID');
      return null;
    }
    const remainingDamage = readMaterialOwnNumber(effect, 'remainingDamage', {
      required,
      code: 'STRATEGY_MATERIAL_DOT_STATE_INVALID'
    });
    if (remainingDamage == null) return null;
    total += remainingDamage;
  }
  return total;
}

function readTargetMarkCount(unit) {
  const marks = readMaterialArraySnapshot(unit, 'targetMarks', {
    required: false,
    code: 'STRATEGY_MATERIAL_TARGET_MARK_STATE_INVALID'
  });
  if (!marks) return null;
  let count = 0;
  for (let index = 0; index < marks.length; index += 1) {
    const mark = marks[index];
    if (!mark || typeof mark !== 'object') return null;
    const turns = inspectMaterialOwnField(mark, 'turns');
    if (turns.state !== 'value' || typeof turns.value !== 'number'
        || !MATERIAL_STATE_INTRINSICS.isFinite(turns.value) || turns.value < 0) return null;
    if (turns.value > 0) count += 1;
  }
  return count;
}

function snapshotMaterialStatus(unit, weights) {
  const poisonTurns = readMaterialOwnNumber(unit, 'poisonTurns', {
    required: weights.poisonTurnPenalty > 0 || weights.dotDamageFraction > 0,
    code: 'STRATEGY_MATERIAL_STATUS_INPUT_INCOMPLETE'
  });
  const bleedStacks = readMaterialOwnNumber(unit, 'bleedStacks', {
    required: weights.bleedStackTurnPenalty > 0 || weights.dotDamageFraction > 0,
    code: 'STRATEGY_MATERIAL_STATUS_INPUT_INCOMPLETE'
  });
  const bleedTurns = readMaterialOwnNumber(unit, 'bleedTurns', {
    required: weights.bleedStackTurnPenalty > 0 || weights.dotDamageFraction > 0,
    code: 'STRATEGY_MATERIAL_STATUS_INPUT_INCOMPLETE'
  });
  const burnTurns = readMaterialOwnNumber(unit, 'burnTurns', {
    required: weights.burnTurnPenalty > 0 || weights.dotDamageFraction > 0,
    code: 'STRATEGY_MATERIAL_STATUS_INPUT_INCOMPLETE'
  });
  const stunTurns = readMaterialOwnNumber(unit, 'stunTurns', {
    required: weights.stunTurnPenalty > 0,
    safeInteger: weights.stunTurnPenalty > 0,
    code: 'STRATEGY_STUN_STATUS_STATE_INVALID'
  });
  const dotOwnerStartTicksApplied = readMaterialOwnBoolean(unit, 'dotOwnerStartTicksApplied', {
    required: weights.dotDamageFraction > 0,
    code: 'STRATEGY_MATERIAL_DOT_STATE_INVALID'
  });
  const frostfireDamageRemaining = readFrostfireDamageRemaining(unit, weights.dotDamageFraction > 0);

  const explicitDebuff = inspectMaterialOwnField(unit, 'debuffCount');
  const effectsArray = readMaterialArraySnapshot(unit, 'effects', {
    required: weights.debuffCountPenalty > 0 && explicitDebuff.state === 'missing',
    code: 'STRATEGY_MATERIAL_DEBUFF_STATE_INVALID'
  });
  const effectsSummary = summarizeEffectRows(effectsArray, {
    requiredForDebuffs: weights.debuffCountPenalty > 0 && explicitDebuff.state === 'missing'
  });
  const debuffCount = readMaterialDebuffCount(unit, weights, effectsSummary, explicitDebuff);

  return {
    poisonTurns,
    poisonTicksRemaining: poisonTurns == null || dotOwnerStartTicksApplied == null
      ? null : MATERIAL_STATE_INTRINSICS.max(0, poisonTurns - (dotOwnerStartTicksApplied ? 1 : 0)),
    bleedStackTurns: bleedStacks == null || bleedTurns == null
      ? null : bleedStacks * bleedTurns,
    bleedTicksRemaining: bleedTurns == null || dotOwnerStartTicksApplied == null
      ? null : MATERIAL_STATE_INTRINSICS.max(0, bleedTurns - (dotOwnerStartTicksApplied ? 1 : 0)),
    burnTurns,
    burnTicksRemaining: burnTurns == null || dotOwnerStartTicksApplied == null
      ? null : MATERIAL_STATE_INTRINSICS.max(0, burnTurns - (dotOwnerStartTicksApplied ? 1 : 0)),
    dotOwnerStartTicksApplied,
    stunTurns,
    debuffCount,
    frostfireDamageRemaining,
    timedModifierCount: effectsSummary?.timedModifierCount ?? null,
    targetMarkCount: readTargetMarkCount(unit),
    dotDamagePotential: null,
    bleedStacks
  };
}

function unitStatusLoad(snapshot) {
  return {
    poisonTurns: snapshot.poisonTurns,
    poisonTicksRemaining: snapshot.poisonTicksRemaining,
    bleedStackTurns: snapshot.bleedStackTurns,
    bleedTicksRemaining: snapshot.bleedTicksRemaining,
    burnTurns: snapshot.burnTurns,
    burnTicksRemaining: snapshot.burnTicksRemaining,
    dotOwnerStartTicksApplied: snapshot.dotOwnerStartTicksApplied,
    stunTurns: snapshot.stunTurns,
    debuffCount: snapshot.debuffCount,
    frostfireDamageRemaining: snapshot.frostfireDamageRemaining,
    timedModifierCount: snapshot.timedModifierCount,
    targetMarkCount: snapshot.targetMarkCount,
    dotDamagePotential: snapshot.dotDamagePotential
  };
}

function invalidMaterialWeight(field, reason) {
  const error = new TypeError('material evaluator weight must be an own finite nonnegative data value');
  error.code = 'STRATEGY_MATERIAL_WEIGHTS_INVALID';
  error.field = field;
  error.reason = reason;
  throw error;
}

function validateMaterialWeights(weightOverrides = {}) {
  if (weightOverrides == null || typeof weightOverrides !== 'object') {
    invalidMaterialWeight('weightOverrides', 'invalid_record');
  }
  let isArray;
  let prototype;
  let keys;
  try {
    isArray = MATERIAL_STATE_INTRINSICS.isArray(weightOverrides);
    prototype = MATERIAL_STATE_INTRINSICS.getPrototypeOf(weightOverrides);
    keys = MATERIAL_STATE_INTRINSICS.ownKeys(weightOverrides);
  } catch (_reflectionError) {
    invalidMaterialWeight('weightOverrides', 'reflection_failure');
  }
  if (isArray || (prototype !== Object.prototype && prototype !== null)) {
    invalidMaterialWeight('weightOverrides', 'invalid_record');
  }

  const weights = { ...DEFAULT_WEIGHTS };
  for (let index = 0; index < keys.length; index += 1) {
    const field = keys[index];
    if (typeof field !== 'string') invalidMaterialWeight('weightOverrides', 'symbol_key');
    if (!materialHasOwn(DEFAULT_WEIGHTS, field)) {
      invalidMaterialWeight(field, 'unknown_weight');
    }
    let descriptor;
    try {
      descriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(weightOverrides, field);
    } catch (_reflectionError) {
      invalidMaterialWeight(field, 'reflection_failure');
    }
    if (!descriptor) invalidMaterialWeight(field, 'missing_own_data');
    if (!descriptor.enumerable) invalidMaterialWeight(field, 'non_enumerable');
    if (!materialHasOwn(descriptor, 'value')) {
      invalidMaterialWeight(field, 'accessor');
    }
    const value = descriptor.value;
    if (typeof value !== 'number' || !MATERIAL_STATE_INTRINSICS.isFinite(value)) {
      invalidMaterialWeight(field, 'invalid_numeric_value');
    }
    if (value < 0) invalidMaterialWeight(field, 'negative');
    weights[field] = value;
  }
  return weights;
}

function snapshotMaterialUnit(unit, weights) {
  const id = readMaterialOwnIdentity(unit, 'id');
  const side = readMaterialOwnIdentity(unit, 'side');
  const maxHP = readMaterialOwnNumber(unit, 'maxHP', {
    required: true,
    positive: true,
    code: 'STRATEGY_MATERIAL_MAX_HP_STATE_INVALID'
  });
  const hp = readMaterialOwnNumber(unit, 'hp', {
    required: true,
    code: 'STRATEGY_MATERIAL_HP_STATE_INVALID'
  });
  const alive = readMaterialOwnBoolean(unit, 'alive', {
    required: true,
    code: 'STRATEGY_MATERIAL_ALIVE_STATE_INVALID'
  });
  const shield = readMaterialOwnNumber(unit, 'shield', {
    required: weights.shieldFraction > 0,
    code: 'STRATEGY_MATERIAL_SHIELD_STATE_INVALID'
  });
  const rawResource = readMaterialOwnNumber(unit, 'resource', {
    required: weights.resourceFraction > 0,
    code: 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID'
  });
  const resourceMax = readMaterialOwnNumber(unit, 'resourceMax', {
    required: weights.resourceFraction > 0,
    positive: weights.resourceFraction > 0,
    code: 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID'
  });

  if (hp > maxHP) failMaterialInput('hp', 'exceeds_max_hp',
    'STRATEGY_MATERIAL_HP_STATE_INVALID');
  if (alive !== (hp > 0)) failMaterialInput('alive', 'inconsistent_with_hp',
    'STRATEGY_MATERIAL_ALIVE_STATE_INVALID');
  if (rawResource != null && resourceMax != null && rawResource > resourceMax) {
    failMaterialInput('resource', 'exceeds_maximum',
      'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID');
  }

  const status = snapshotMaterialStatus(unit, weights);
  const className = resolveCombatClass({
    advanced_class_name: readMaterialOwnText(unit, 'advanced_class_name'),
    advancedClassName: readMaterialOwnText(unit, 'advancedClassName'),
    class: readMaterialOwnText(unit, 'class'),
    role: readMaterialOwnText(unit, 'role')
  });
  return {
    id, side, hp, maxHP, alive, shield, rawResource, resourceMax, className, status
  };
}

function snapshotMaterialRoster(roster, weights) {
  let array;
  let lengthDescriptor;
  try {
    array = MATERIAL_STATE_INTRINSICS.isArray(roster);
    lengthDescriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(roster, 'length');
  } catch (_reflectionError) {
    throw new TypeError('material evaluator roster must be a dense own-data array');
  }
  const length = lengthDescriptor
    && materialHasOwn(lengthDescriptor, 'value')
    ? lengthDescriptor.value : null;
  // Do not require this realm's Array.prototype: genuine cross-realm Arrays
  // are valid inputs. All indexed entries are still read from own descriptors,
  // so no foreign or caller-provided iterator/prototype methods are trusted.
  if (!array || !MATERIAL_STATE_INTRINSICS.isSafeInteger(length) || length < 2 || length > 100) {
    throw new TypeError('material evaluator roster must be a dense array of combatants');
  }
  const snapshots = new MATERIAL_STATE_INTRINSICS.arrayConstructor(length);
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try {
      descriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(roster, String(index));
    } catch (_reflectionError) {
      throw new TypeError('material evaluator roster[' + index + '] descriptor could not be read');
    }
    if (!descriptor || !descriptor.enumerable
        || !materialHasOwn(descriptor, 'value')) {
      throw new TypeError('material evaluator roster[' + index + '] must be a dense own-data entry');
    }
    MATERIAL_STATE_INTRINSICS.defineProperty(snapshots, String(index), {
      configurable: true, enumerable: true, writable: true,
      value: snapshotMaterialUnit(descriptor.value, weights)
    });
  }
  return snapshots;
}

function evaluateMaterialState(roster, perspectiveSide, weightOverrides = {}) {
  const weights = validateMaterialWeights(weightOverrides);

  // Snapshot the roster itself by own descriptors as well as each unit.
  // Do not read Proxy-backed array length/index properties after validation.
  const snapshots = snapshotMaterialRoster(roster, weights);

  const rows = [];
  for (let index = 0; index < snapshots.length; index += 1) {
    const snapshot = snapshots[index];
    const shieldFraction = snapshot.shield == null ? null : snapshot.shield / snapshot.maxHP;
    const resourceFraction = snapshot.rawResource == null || snapshot.resourceMax == null
      ? null : snapshot.rawResource / snapshot.resourceMax;
    const statusInputs = snapshot.status;
    const status = unitStatusLoad(statusInputs);
    if (weights.dotDamageFraction > 0) {
      status.dotDamagePotential = snapshot.alive
        ? MATERIAL_STATE_INTRINSICS.round(snapshot.maxHP * 0.01) * (status.poisonTicksRemaining + status.burnTicksRemaining)
          + MATERIAL_STATE_INTRINSICS.round(snapshot.maxHP * 0.01 * MATERIAL_STATE_INTRINSICS.max(0, statusInputs.bleedStacks ?? 0)) * status.bleedTicksRemaining
          + status.frostfireDamageRemaining
        : 0;
    }
    const components = {
      hp: (snapshot.hp / snapshot.maxHP) * weights.hpFraction,
      shield: (shieldFraction ?? 0) * weights.shieldFraction,
      alive: snapshot.alive ? weights.aliveBonus : 0,
      resource: (resourceFraction ?? 0) * weights.resourceFraction,
      statusPenalty: (status.poisonTurns ?? 0) * weights.poisonTurnPenalty
        + (status.bleedStackTurns ?? 0) * weights.bleedStackTurnPenalty
        + (status.burnTurns ?? 0) * weights.burnTurnPenalty
        + (status.stunTurns ?? 0) * weights.stunTurnPenalty
        + (status.debuffCount ?? 0) * weights.debuffCountPenalty
        + (weights.dotDamageFraction > 0
          ? (status.dotDamagePotential / snapshot.maxHP) * weights.dotDamageFraction : 0)
    };
    const value = components.hp + components.shield + components.alive + components.resource - components.statusPenalty;
    const sign = String(snapshot.side) === String(perspectiveSide) ? 1 : -1;
    MATERIAL_STATE_INTRINSICS.defineProperty(rows, String(index), {
      configurable: true,
      enumerable: true,
      writable: true,
      value: {
        id: snapshot.id,
        side: snapshot.side,
        class: snapshot.className,
        alive: snapshot.alive,
        hpFraction: snapshot.hp / snapshot.maxHP,
        shieldFraction,
        resourceFraction,
        status,
        components,
        signedValue: sign * value
      }
    });
  }

  // Preserve Set's string-identity de-duplication without consulting the
  // mutable Array iterator or built-in methods after caller reflection traps.
  const livingSides = [];
  for (let snapshotIndex = 0; snapshotIndex < snapshots.length; snapshotIndex += 1) {
    const snapshot = snapshots[snapshotIndex];
    if (!snapshot.alive || snapshot.hp <= 0) continue;
    const side = String(snapshot.side);
    let alreadyPresent = false;
    for (let sideIndex = 0; sideIndex < livingSides.length; sideIndex += 1) {
      if (livingSides[sideIndex] === side) {
        alreadyPresent = true;
        break;
      }
    }
    if (!alreadyPresent) {
      MATERIAL_STATE_INTRINSICS.defineProperty(livingSides, String(livingSides.length), {
        configurable: true,
        enumerable: true,
        writable: true,
        value: side
      });
    }
  }

  let terminal = null;
  let terminalValue = 0;
  if (livingSides.length === 1) {
    const winningSide = livingSides[0];
    terminal = { status: 'side_eliminated', winningSide };
    terminalValue = winningSide === String(perspectiveSide) ? weights.terminalWinBonus : -weights.terminalWinBonus;
  } else if (livingSides.length === 0) {
    terminal = { status: 'simultaneous_elimination', winner: null };
  }

  let materialValue = 0;
  for (let index = 0; index < rows.length; index += 1) {
    materialValue += rows[index].signedValue;
  }
  return { score: materialValue + terminalValue, materialValue, terminalValue, terminal, weights, units: rows };
}
function scoreRoster(roster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, publicTurnContext = null) {
  if (outcomeEvaluator != null) {
    const evaluator = validateObservableOutcomeEvaluator(outcomeEvaluator);
    const terminalProbability = terminalWinProbability(roster, perspectiveSide);
    if (terminalProbability != null) {
      return {
        score: terminalProbability,
        evaluator: 'observable_win_probability_candidate',
        qualification: 'candidate_value_model_not_competitive_validated',
        breakdown: {
          modelId: evaluator.id,
          modelVersion: evaluator.version,
          terminal: true,
          exactTerminalProbability: terminalProbability
        }
      };
    }
    const combinedContext = publicTurnContext && typeof publicTurnContext === 'object'
      && (MATERIAL_STATE_INTRINSICS.objectHasOwn(publicTurnContext, 'turnContext')
        || MATERIAL_STATE_INTRINSICS.objectHasOwn(publicTurnContext, 'decisionContext')
        || MATERIAL_STATE_INTRINSICS.objectHasOwn(publicTurnContext, 'publicHistoryContext'));
    const turnContext = combinedContext ? (publicTurnContext.turnContext ?? null) : publicTurnContext;
    const decisionContext = combinedContext ? (publicTurnContext.decisionContext ?? null) : null;
    const publicHistoryContext = combinedContext ? (publicTurnContext.publicHistoryContext ?? null) : null;
    const observation = buildPublicStateValueObservation(roster, perspectiveSide, turnContext, decisionContext, publicHistoryContext);
    const features = buildStrategicValueFeatures(observation);
    const probability = finite(evaluator.evaluate(structuredClone(observation), {
      perspectiveSide: 'self',
      target: 'probability_of_eventual_match_win',
      observationSchema: observation.schema,
      featureSchema: STRATEGIC_VALUE_FEATURE_SCHEMA,
      features: structuredClone(features)
    }), 'outcome evaluator probability');
    if (probability < 0 || probability > 1) {
      const error = new RangeError('observable outcome evaluator must return a probability in [0,1]');
      error.code = 'STRATEGIC_OUTCOME_PROBABILITY_OUT_OF_RANGE';
      error.probability = probability;
      throw error;
    }
    return {
      score: probability,
      evaluator: 'observable_win_probability_candidate',
      qualification: 'candidate_value_model_not_competitive_validated',
      breakdown: {
        modelId: evaluator.id,
        modelVersion: evaluator.version,
        terminal: false,
        probability,
        calibrationStatus: evaluator.calibrationStatus || 'uncalibrated'
      }
    };
  }
  if (typeof stateEvaluator === 'function') {
    // Legacy compatibility only. This callback receives full simulator state,
    // so it is not an actor-safe/public-state value-model contract.
    const score = finite(stateEvaluator(structuredClone(roster), perspectiveSide), 'stateEvaluator result');
    return {
      score,
      evaluator: 'legacy_full_state_callback',
      qualification: 'unqualified_legacy_full_state_callback',
      breakdown: null
    };
  }
  const breakdown = evaluateMaterialState(roster, perspectiveSide, weights);
  return {
    score: breakdown.score,
    evaluator: 'material_heuristic_v2_reference',
    qualification: 'heuristic_reference_only_not_win_probability',
    breakdown
  };
}

function describeEvaluator(stateEvaluator, outcomeEvaluator) {
  if (outcomeEvaluator != null) {
    const evaluator = validateObservableOutcomeEvaluator(outcomeEvaluator);
    return {
      name: 'observable_win_probability_candidate',
      qualification: 'candidate_value_model_not_competitive_validated',
      id: evaluator.id,
      version: evaluator.version,
      calibrationStatus: evaluator.calibrationStatus || 'uncalibrated'
    };
  }
  if (typeof stateEvaluator === 'function') {
    return {
      name: 'legacy_full_state_callback',
      qualification: 'unqualified_legacy_full_state_callback',
      id: null,
      version: null
    };
  }
  return {
    name: 'material_heuristic_v2_reference',
    qualification: 'heuristic_reference_only_not_win_probability',
    id: null,
    version: null
  };
}

function resolvePublicValueContext(provider, roster, metadata = {}) {
  if (provider == null) return null;
  if (typeof provider !== 'function') throw new TypeError('valueContextProvider must be a function');
  const supplied = provider(structuredClone(roster), structuredClone(metadata));
  if (supplied == null) return null;
  if (typeof supplied !== 'object' || MATERIAL_STATE_INTRINSICS.isArray(supplied)) {
    throw new TypeError('valueContextProvider must return a public turn/decision/history context object or null');
  }
  return supplied;
}

function normalizeAction(action, expectedActorId = null) {
  if (!action || typeof action !== 'object' || MATERIAL_STATE_INTRINSICS.isArray(action)) throw new TypeError('each legal action must be an object');
  const actorId = idKey(action.actorId ?? expectedActorId);
  if (expectedActorId != null && actorId !== idKey(expectedActorId)) {
    throw new TypeError(`legal action actor ${actorId} does not match requested actor ${expectedActorId}`);
  }
  const targetId = action.targetId == null ? null : idKey(action.targetId);
  const targetIds = action.targetIds == null ? []
    : materialArrayMap(snapshotMaterialArray(action.targetIds, 'action.targetIds'), id => idKey(id));
  const skillInput = typeof action.skill === 'string' ? { name: action.skill } : action.skill;
  if (!skillInput || typeof skillInput !== 'object' || typeof skillInput.name !== 'string' || !materialStringTrim(skillInput.name)) {
    throw new TypeError(`action ${actorId} requires skill.name`);
  }
  if (!skillBook().skills[skillInput.name]) {
    const error = new TypeError(`unknown skill ${skillInput.name}; strategic policy will not invent a generic attack formula`);
    error.code = 'UNKNOWN_SKILL';
    throw error;
  }
  const skill = getSkill(skillInput.name, skillInput);
  if (!skill.kind) throw new TypeError(`action ${actorId} skill ${skill.name} has no modeled action kind`);
  if (skill.kind === 'atk' && targetId == null) throw new TypeError(`attack action ${actorId}:${skill.name} requires targetId`);
  const turnBonus = action.turnBonus == null ? 1 : finite(action.turnBonus, 'action.turnBonus');
  if (turnBonus < 0) throw new RangeError('action.turnBonus cannot be negative');
  const procConfig = action.procConfig == null ? [] : action.procConfig;
  if (!MATERIAL_STATE_INTRINSICS.isArray(procConfig)) throw new TypeError('action.procConfig must be an array');

  // Capture the transition slot as own data before the object spread below.
  // The shared AdvancedResource snapshotter then copies only operands that the
  // Engine reducer actually consumes and rejects nested accessors before any
  // action resolver can execute.
  let resourceTransitionDescriptor;
  try {
    resourceTransitionDescriptor =
      MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(action, 'resourceTransition');
  } catch (_resourceDescriptorError) {
    const error = new TypeError('action.resourceTransition must be an own data property');
    error.code = 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID';
    error.field = 'resourceTransition';
    throw error;
  }
  if (resourceTransitionDescriptor
      && !materialHasOwn(resourceTransitionDescriptor, 'value')) {
    const error = new TypeError('action.resourceTransition must be an own data property');
    error.code = 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID';
    error.field = 'resourceTransition';
    throw error;
  }
  const resourceTransitionDeclared = resourceTransitionDescriptor !== undefined;
  const resourceTransition = resourceTransitionDeclared
    ? snapshotResourceTransition(resourceTransitionDescriptor.value)
    : null;

  let outcomeUnresolvedInputs = action.outcomeUnresolvedInputs;
  if (action.outcomeStatus != null) {
    let validUnresolvedInputs = false;
    try {
      outcomeUnresolvedInputs = snapshotMaterialArray(
        action.outcomeUnresolvedInputs,
        'action.outcomeUnresolvedInputs',
        { minimumLength: 1 }
      );
      validUnresolvedInputs = true;
      for (let index = 0; index < outcomeUnresolvedInputs.length; index += 1) {
        const value = outcomeUnresolvedInputs[index];
        if (typeof value !== 'string' || !materialStringTrim(value)) {
          validUnresolvedInputs = false;
          break;
        }
        for (let previousIndex = 0; previousIndex < index; previousIndex += 1) {
          if (outcomeUnresolvedInputs[previousIndex] === value) {
            validUnresolvedInputs = false;
            break;
          }
        }
        if (!validUnresolvedInputs) break;
      }
    } catch (_snapshotError) {
      validUnresolvedInputs = false;
    }
    if (action.outcomeStatus !== 'unresolved'
        || typeof action.outcomeReasonCode !== 'string' || !materialStringTrim(action.outcomeReasonCode)
        || !validUnresolvedInputs
        || typeof action.outcomeEvidence !== 'string' || !materialStringTrim(action.outcomeEvidence)) {
      throw new TypeError('action outcomeStatus requires a complete unresolved-outcome reason, input list and evidence');
    }
  }

  const normalizedAction = {
    ...action,
    actorId,
    targetId,
    targetIds,
    outcomeUnresolvedInputs: action.outcomeStatus != null
      ? outcomeUnresolvedInputs
      : action.outcomeUnresolvedInputs,
    skill,
    turnBonusDeclared: materialHasOwn(action, 'turnBonus'),
    turnBonus,
    modifiers: action.modifiers || {},
    procConfig,
    // A resource transition is explicit: not every action is assumed to emit +25.
    // The nested operands above are already snapshotted and descriptor-checked.
    resourceTransitionDeclared,
    resourceTransition,
    eventKey: action.eventKey || `strategic-policy:${actorId}:${skill.name}:${targetId ?? 'self'}`
  };
  copyCurrentViewerTokenDescriptorSidecar(action, normalizedAction);
  return normalizedAction;
}

function validateResolverState(beforeRoster, afterRoster, action) {
  const safeBeforeRoster = snapshotRosterReferences(beforeRoster);
  const safeAfterRoster = normalizeRoster(afterRoster);
  if (safeAfterRoster.length !== safeBeforeRoster.length) {
    throw new TypeError(`resolver for ${action.skill.name} changed roster size`);
  }

  const beforeIds = [];
  const beforeUnits = [];
  for (let index = 0; index < safeBeforeRoster.length; index += 1) {
    const before = safeBeforeRoster[index];
    const beforeId = idKey(readMaterialOwnIdentity(before, 'id'));
    appendMaterialArrayValue(beforeIds, beforeId);
    appendMaterialArrayValue(beforeUnits, before);
  }

  for (let index = 0; index < safeAfterRoster.length; index += 1) {
    const after = safeAfterRoster[index];
    const afterId = idKey(readMaterialOwnIdentity(after, 'id'));
    let before = null;
    for (let beforeIndex = 0; beforeIndex < beforeIds.length; beforeIndex += 1) {
      if (beforeIds[beforeIndex] === afterId) {
        before = beforeUnits[beforeIndex];
        break;
      }
    }
    if (!before) throw new TypeError(`resolver for ${action.skill.name} introduced combatant ${afterId}`);
    const beforeSide = readMaterialOwnIdentity(before, 'side');
    const afterSide = readMaterialOwnIdentity(after, 'side');
    if (String(beforeSide) !== String(afterSide)) {
      throw new TypeError(`resolver for ${action.skill.name} changed side ownership for ${afterId}`);
    }

    const hp = readMaterialOwnNumber(after, 'hp', {
      required: true,
      code: 'STRATEGY_MATERIAL_HP_STATE_INVALID'
    });
    const maxHP = readMaterialOwnNumber(after, 'maxHP', {
      required: true,
      positive: true,
      code: 'STRATEGY_MATERIAL_MAX_HP_STATE_INVALID'
    });
    const alive = readMaterialOwnBoolean(after, 'alive', {
      required: true,
      code: 'STRATEGY_MATERIAL_ALIVE_STATE_INVALID'
    });
    if (hp > maxHP || alive !== (hp > 0)) {
      throw new TypeError(`resolver for ${action.skill.name} returned invalid HP/alive state for ${afterId}`);
    }
  }
  if (beforeIds.length !== safeAfterRoster.length) {
    throw new TypeError(`resolver for ${action.skill.name} omitted a combatant`);
  }
  return safeAfterRoster;
}


function readDeterministicTokenLedgerDescriptor(unit, field, { required = false } = {}) {
  let descriptor;
  try {
    descriptor = MATERIAL_STATE_INTRINSICS.getOwnPropertyDescriptor(unit, field);
  } catch (_reflectionError) {
    const error = new TypeError('actor token ledger ' + field + ' could not be inspected');
    error.code = 'STRATEGY_TOKEN_LEDGER_STATE_INVALID';
    error.field = field;
    error.reason = 'reflection_failed';
    throw error;
  }

  // normalizeRoster has already detached caller rows and deliberately omitted
  // accessors instead of invoking them. Preserve that field-specific
  // disposition here: a missing descriptor is only a genuinely absent cap
  // when the snapshot did not record an accessor/reflection failure.
  const snapshotFailure = readMaterialSnapshotFieldFailure(unit, field);
  if (snapshotFailure !== null) {
    const error = new TypeError('actor token ledger ' + field + ' failed its own-data snapshot');
    error.code = 'STRATEGY_TOKEN_LEDGER_STATE_INVALID';
    error.field = field;
    error.reason = snapshotFailure === 'reflection_failure'
      ? 'reflection_failed'
      : snapshotFailure === 'missing'
        ? 'descriptor_disappeared_during_snapshot'
        : snapshotFailure;
    throw error;
  }

  if (!descriptor) {
    if (required) {
      const error = new TypeError('actor token ledger ' + field + ' requires an own data value');
      error.code = 'STRATEGY_TOKEN_LEDGER_STATE_INVALID';
      error.field = field;
      error.reason = 'missing_own_data';
      throw error;
    }
    return null;
  }
  if (!materialHasOwn(descriptor, 'value')) {
    const error = new TypeError('actor token ledger ' + field + ' must be an own data value');
    error.code = 'STRATEGY_TOKEN_LEDGER_STATE_INVALID';
    error.field = field;
    error.reason = 'accessor';
    throw error;
  }
  return MATERIAL_STATE_INTRINSICS.reflectApply(
    MATERIAL_STATE_INTRINSICS.objectFreeze,
    undefined,
    [{
      value: descriptor.value,
      writable: descriptor.writable === true,
      enumerable: descriptor.enumerable === true,
      configurable: descriptor.configurable === true
    }]
  );
}

function sameDeterministicTokenLedgerDescriptor(actual, expected) {
  if (actual == null || expected == null) return actual === expected;
  return actual.value === expected.value
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;
}

const MATERIAL_TOKEN_LIFECYCLE_FIELDS = Object.freeze([
  'freeTokenProc', 'free_token_proc', 'freeTokenChance', 'free_token_chance',
  'freeTokenChanceMode', 'free_token_chance_mode'
]);

function hasValidUniqueMaterialTokenLifecycleFields(value) {
  if (!MATERIAL_STATE_INTRINSICS.isArray(value) || value.length > 6) return false;
  for (let index = 0; index < value.length; index += 1) {
    const field = value[index];
    let allowed = false;
    for (let allowedIndex = 0; allowedIndex < MATERIAL_TOKEN_LIFECYCLE_FIELDS.length; allowedIndex += 1) {
      if (MATERIAL_TOKEN_LIFECYCLE_FIELDS[allowedIndex] === field) {
        allowed = true;
        break;
      }
    }
    if (!allowed) return false;
    for (let prior = 0; prior < index; prior += 1) {
      if (value[prior] === field) return false;
    }
  }
  return true;
}

function prepareDeterministicTokenTransition(roster, action, tokenTransitionPolicy = null) {
  const canonicalSkills = skillBook().skills;
  const canonicalSkill = MATERIAL_STATE_INTRINSICS.objectHasOwn(
    canonicalSkills, action.skill.name)
    ? canonicalSkills[action.skill.name] : null;
  if (!canonicalSkill || typeof canonicalSkill !== 'object') {
    const error = new TypeError(
      `action ${action.skill.name} has no canonical skill-cost rule`);
    error.code = 'STRATEGY_SKILL_COST_RULE_MISSING';
    throw error;
  }
  const canonicalCost = canonicalSkill.cost ?? 0;
  if (!MATERIAL_STATE_INTRINSICS.isSafeInteger(canonicalCost) || canonicalCost < 0) {
    const error = new TypeError(
      `canonical skill cost for ${action.skill.name} must be a nonnegative safe integer`);
    error.code = 'STRATEGY_SKILL_COST_RULE_INVALID';
    throw error;
  }
  if (action.skill.cost !== canonicalCost) {
    const error = new TypeError(
      `action ${action.skill.name} skill cost conflicts with the canonical skill book`);
    error.code = 'STRATEGY_SKILL_COST_RULE_MISMATCH';
    error.expectedCost = canonicalCost;
    error.actualCost = action.skill.cost;
    throw error;
  }
  // StrategicPolicy also supports explicitly supplied legal-action previews
  // that do not carry a token ledger. In that case it must not invent a debit;
  // the independent Native transaction boundary still requires its ledger.
  const transition = action.tokenTransition;
  const beforeActor = findUnit(roster, action.actorId, 'token-ledger actor');
  if (transition == null) {
    // A no-ledger simulator action remains valid only when it is truly unbound.
    // Run the shared discriminator before returning so an identity-only or
    // decision-binding-only R244 candidate cannot bypass partial-pair checks.
    NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
      action,
      transition: null
    });
    return null;
  }
  if (!transition || typeof transition !== 'object' || MATERIAL_STATE_INTRINSICS.isArray(transition)) {
    throw new TypeError(`action ${action.skill.name} tokenTransition must be an object`);
  }
  const actorTokensDescriptor = readDeterministicTokenLedgerDescriptor(
    beforeActor, 'tokens', { required: true }
  );
  const actorTokensMaxDescriptor = readDeterministicTokenLedgerDescriptor(
    beforeActor, 'tokensMax'
  );
  const actorTokens = actorTokensDescriptor.value;
  const actorTokensMaxPresent = actorTokensMaxDescriptor !== null;
  const actorTokensMaxValue = actorTokensMaxPresent
    ? actorTokensMaxDescriptor.value : undefined;

  // The shared contract detaches all six source fields from own descriptors.
  // Readiness validates that snapshot against the exact current-viewer action;
  // every later settlement read uses the detached frozen record rather than
  // touching the caller-owned transition a second time.
  if (tokenTransitionPolicy != null
      && (!tokenTransitionPolicy || typeof tokenTransitionPolicy !== 'object'
        || MATERIAL_STATE_INTRINSICS.isArray(tokenTransitionPolicy)
        || typeof tokenTransitionPolicy.actorId !== 'string'
        || !materialStringTrim(tokenTransitionPolicy.actorId)
        || typeof tokenTransitionPolicy.candidateExecutionIdentity !== 'string'
        || !materialStringTrim(tokenTransitionPolicy.candidateExecutionIdentity)
        || tokenTransitionPolicy.candidateExecutionIdentity.length > 4096
        || !MATERIAL_STATE_INTRINSICS.isSafeInteger(tokenTransitionPolicy.canonicalCost)
        || tokenTransitionPolicy.canonicalCost < 0
        || (tokenTransitionPolicy.hypothesisOnlyCandidate !== undefined
          && tokenTransitionPolicy.hypothesisOnlyCandidate !== true)
        || (tokenTransitionPolicy.hypothesisOnlyCandidate === true
          && (typeof tokenTransitionPolicy.nativeDecisionKey !== 'string'
            || !materialStringTrim(tokenTransitionPolicy.nativeDecisionKey)
            || tokenTransitionPolicy.nativeDecisionKey.length > 1024))
        || (materialHasOwn(tokenTransitionPolicy, 'candidateKind')
          && tokenTransitionPolicy.candidateKind !== 'token_affordability_blocked'
          && tokenTransitionPolicy.candidateKind !== 'token_lifecycle_unresolved')
        || (materialHasOwn(tokenTransitionPolicy, 'lifecycleFieldNames')
          && !hasValidUniqueMaterialTokenLifecycleFields(tokenTransitionPolicy.lifecycleFieldNames))
        || (tokenTransitionPolicy.candidateKind === 'token_lifecycle_unresolved'
          && (!materialHasOwn(tokenTransitionPolicy, 'lifecycleFieldNames')
            || tokenTransitionPolicy.lifecycleFieldNames.length < 1))) {
    throw new TypeError('trusted token transition hypothesis must be bound to one actor, candidate and canonical cost');
  }
  const preparedTransition = NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition,
    skillName: action.skill.name,
    canonicalCost,
    suppliedSkillCost: action.skill.cost,
    suppliedSkillCostDeclared: true,
    actorId: action.actorId,
    actorTokens,
    actorTokensMaxPresent,
    actorTokensMaxValue
  });
  const detachedTransition = preparedTransition.tokenTransition;

  let effectiveCost = detachedTransition.cost;
  let effectiveCostPhase = detachedTransition.costPhase;
  let effectiveGain = detachedTransition.gain;
  let effectiveGainOnlyIfActorAlive = detachedTransition.gainOnlyIfActorAlive;
  // A scenario's token alternative is limited to one exact current Native
  // candidate. Multi-ply continuation actions—including other token-bearing
  // skills used by the same actor—retain the canonical Native settlement.
  let actionNativeDecisionKey = null;
  if (tokenTransitionPolicy?.hypothesisOnlyCandidate === true) {
    const legalityEvidence = inspectMaterialOwnField(action, 'legalityEvidence');
    const runtimeDecisionBinding = legalityEvidence.state === 'value'
      ? inspectMaterialOwnField(legalityEvidence.value, 'runtimeDecisionBinding') : { state: 'missing' };
    const decisionKey = runtimeDecisionBinding.state === 'value'
      ? inspectMaterialOwnField(runtimeDecisionBinding.value, 'decisionKey') : { state: 'missing' };
    if (decisionKey.state === 'value' && typeof decisionKey.value === 'string') {
      actionNativeDecisionKey = decisionKey.value;
    }
  }
  const tokenPolicyMatchesCandidate = tokenTransitionPolicy != null
    && action.actorId === tokenTransitionPolicy.actorId
    && canonicalCost === tokenTransitionPolicy.canonicalCost
    && candidateExecutionIdentity(action) === tokenTransitionPolicy.candidateExecutionIdentity
    && (tokenTransitionPolicy.hypothesisOnlyCandidate !== true
      || actionNativeDecisionKey === tokenTransitionPolicy.nativeDecisionKey);
  const hypothesisOnlyBlockedFreeProc = tokenPolicyMatchesCandidate
    && tokenTransitionPolicy.hypothesisOnlyCandidate === true
    && tokenTransitionPolicy.costMode === 'free_proc'
    && tokenTransitionPolicy.costPhase === 'before_action'
    && tokenTransitionPolicy.gainMode === 'none'
    && tokenTransitionPolicy.gainOnlyIfActorAlive === true
    && tokenTransitionPolicy.candidateKind !== 'token_lifecycle_unresolved'
    && actorTokens < canonicalCost;
  const hypothesisOnlyLifecycleFreeProc = tokenPolicyMatchesCandidate
    && tokenTransitionPolicy.hypothesisOnlyCandidate === true
    && tokenTransitionPolicy.candidateKind === 'token_lifecycle_unresolved'
    && tokenTransitionPolicy.costMode === 'free_proc'
    && tokenTransitionPolicy.costPhase === 'before_action'
    && tokenTransitionPolicy.gainMode === 'none'
    && tokenTransitionPolicy.gainOnlyIfActorAlive === true
    && actorTokens >= canonicalCost;
  const hypothesisOnlyFreeProc = hypothesisOnlyBlockedFreeProc || hypothesisOnlyLifecycleFreeProc;
  if (!preparedTransition.affordable && !hypothesisOnlyFreeProc) {
    throw new RangeError(`actor ${action.actorId} has invalid or unaffordable token state for ${action.skill.name}`);
  }
  if (hypothesisOnlyFreeProc) {
    const legalityEvidence = inspectMaterialOwnField(action, 'legalityEvidence');
    const tokenCostEvidence = legalityEvidence.state === 'value'
      ? inspectMaterialOwnField(legalityEvidence.value, 'tokenCost') : { state: 'missing' };
    const readiness = tokenCostEvidence.state === 'value'
      ? inspectMaterialOwnField(tokenCostEvidence.value, 'readiness') : { state: 'missing' };
    const status = readiness.state === 'value'
      ? inspectMaterialOwnField(readiness.value, 'status') : { state: 'missing' };
    const currentTokens = readiness.state === 'value'
      ? inspectMaterialOwnField(readiness.value, 'currentTokens') : { state: 'missing' };
    const requiredTokens = readiness.state === 'value'
      ? inspectMaterialOwnField(readiness.value, 'requiredTokens') : { state: 'missing' };
    const remainingAfterCost = readiness.state === 'value'
      ? inspectMaterialOwnField(readiness.value, 'remainingAfterCost') : { state: 'missing' };
    if (status.state !== 'value'
        || currentTokens.state !== 'value' || currentTokens.value !== actorTokens
        || requiredTokens.state !== 'value' || requiredTokens.value !== canonicalCost) {
      throw new TypeError('hypothesis-only free-proc candidate must retain exact Native readiness evidence');
    }
    if (hypothesisOnlyBlockedFreeProc) {
      if (status.value !== 'blocked' || actorTokens >= canonicalCost
          || remainingAfterCost.state !== 'value' || remainingAfterCost.value !== null) {
        throw new TypeError('affordability hypothesis candidate must retain exact Native blocked-readiness evidence');
      }
    } else {
      if (status.value !== 'satisfied' || actorTokens < canonicalCost
          || remainingAfterCost.state !== 'value'
          || remainingAfterCost.value !== actorTokens - canonicalCost) {
        throw new TypeError('lifecycle hypothesis candidate must retain exact Native satisfied-readiness evidence');
      }
      const observationField = inspectMaterialOwnField(legalityEvidence.value, 'tokenLifecycleObservation');
      const observation = observationField.state === 'value' ? observationField.value : null;
      const schema = observation ? inspectMaterialOwnField(observation, 'schema') : { state: 'missing' };
      const observationStatus = observation ? inspectMaterialOwnField(observation, 'status') : { state: 'missing' };
      const source = observation ? inspectMaterialOwnField(observation, 'source') : { state: 'missing' };
      const authority = observation ? inspectMaterialOwnField(observation, 'authority') : { state: 'missing' };
      const probabilities = observation ? inspectMaterialOwnField(observation, 'probabilitiesAssigned') : { state: 'missing' };
      const fields = observation ? inspectMaterialOwnField(observation, 'fields') : { state: 'missing' };
      if (schema.state !== 'value' || schema.value !== 'veyra.current_viewer_token_lifecycle_observation.v1'
          || observationStatus.state !== 'value' || observationStatus.value !== 'observed_unmodeled'
          || source.state !== 'value' || source.value !== 'same_response_me_skills'
          || authority.state !== 'value' || authority.value !== 'field_presence_and_type_only_not_settlement_authority'
          || probabilities.state !== 'value' || probabilities.value !== false
          || fields.state !== 'value' || !MATERIAL_STATE_INTRINSICS.isArray(fields.value)
          || fields.value.length !== tokenTransitionPolicy.lifecycleFieldNames.length
          || getCurrentViewerTokenDescriptorForSettlement(action) == null) {
        throw new TypeError('lifecycle free-proc candidate must retain exact same-response type-state provenance');
      }
      for (let index = 0; index < fields.value.length; index += 1) {
        const field = inspectMaterialOwnField(fields.value[index], 'name');
        const state = inspectMaterialOwnField(fields.value[index], 'valueState');
        const rawValue = inspectMaterialOwnField(fields.value[index], 'value');
        if (field.state !== 'value' || field.value !== tokenTransitionPolicy.lifecycleFieldNames[index]
            || state.state !== 'value' || typeof state.value !== 'string'
            || rawValue.state !== 'missing') {
          throw new TypeError('lifecycle free-proc observation does not match its issuer-bound field inventory');
        }
      }
    }
  } else {
    NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
      action,
      transition: preparedTransition,
      currentViewerSkillDescriptor: getCurrentViewerTokenDescriptorForSettlement(action) ?? undefined
    });
  }
  if (tokenPolicyMatchesCandidate) {
    if (!['canonical', 'free_proc'].includes(tokenTransitionPolicy.costMode)
        || !['before_action', 'after_action'].includes(tokenTransitionPolicy.costPhase)
        || !['none', 'declared_gain', 'refund_cost'].includes(tokenTransitionPolicy.gainMode)
        || typeof tokenTransitionPolicy.gainOnlyIfActorAlive !== 'boolean') {
      throw new TypeError('trusted token transition hypothesis policy is malformed');
    }
    effectiveCost = tokenTransitionPolicy.costMode === 'free_proc' ? 0 : detachedTransition.cost;
    effectiveCostPhase = tokenTransitionPolicy.costPhase;
    effectiveGain = tokenTransitionPolicy.gainMode === 'refund_cost'
      ? canonicalCost
      : tokenTransitionPolicy.gainMode === 'declared_gain' ? detachedTransition.gain : 0;
    effectiveGainOnlyIfActorAlive = tokenTransitionPolicy.gainOnlyIfActorAlive;
  }
  const effectiveAfterCost = actorTokens - effectiveCost;
  const executionRoster = cloneCombatantRoster(roster);
  const executionActor = findUnit(executionRoster, action.actorId, 'token-ledger execution actor');
  if (effectiveCostPhase === 'before_action') executionActor.tokens = effectiveAfterCost;
  return {
    executionRoster,
    detachedTransition,
    ledger: {
      actorId: String(action.actorId),
      skillName: action.skill.name,
      before: actorTokens,
      afterCost: effectiveAfterCost,
      cost: effectiveCost,
      gain: effectiveGain,
      max: detachedTransition.max,
      tokensMaxDescriptor: actorTokensMaxDescriptor,
      costPhase: effectiveCostPhase,
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: effectiveGainOnlyIfActorAlive,
      evidence: action.tokenTransitionEvidence ?? null,
      hypothesisApplied: tokenPolicyMatchesCandidate
    }
  };
}

function settleDeterministicTokenTransition(afterState, ledger) {
  if (!ledger) return null;
  const afterActor = findUnit(afterState, ledger.actorId, 'post-action token-ledger actor');
  const settlement = NativeTokenTransitionContract.calculateNativeTokenSettlement({
    before: ledger.before,
    cost: ledger.cost,
    costPhase: ledger.costPhase,
    gain: ledger.gain,
    max: ledger.max,
    gainOnlyIfActorAlive: ledger.gainOnlyIfActorAlive,
    ...(ledger.gainOnlyIfActorAlive ? { actorAlive: afterActor.alive } : {})
  });
  if (ledger.afterCost !== settlement.afterCost) {
    const error = new Error(`${ledger.skillName} token plan does not reconcile with the shared post-cost balance`);
    error.code = 'STRATEGY_DETERMINISTIC_TOKEN_LEDGER_CONFLICT';
    error.expected = settlement.afterCost;
    error.actual = ledger.afterCost;
    throw error;
  }
  if (afterActor.tokens !== settlement.expectedTokensAtSettlement) {
    const error = new Error(`${ledger.skillName} resolver changed the actor token ledger outside its declared ${ledger.costPhase} transition`);
    error.code = 'STRATEGY_DETERMINISTIC_TOKEN_LEDGER_CONFLICT';
    error.expected = settlement.expectedTokensAtSettlement;
    error.actual = afterActor.tokens;
    throw error;
  }
  const tokensMaxAfterDescriptor = readDeterministicTokenLedgerDescriptor(
    afterActor, 'tokensMax'
  );
  if (!sameDeterministicTokenLedgerDescriptor(
    tokensMaxAfterDescriptor, ledger.tokensMaxDescriptor
  )) {
    const error = new Error(`${ledger.skillName} resolver changed the actor token maximum outside its declared token transition`);
    error.code = 'STRATEGY_DETERMINISTIC_TOKEN_LEDGER_CONFLICT';
    error.field = 'tokensMax';
    throw error;
  }
  // NativeTransition accepts an absent or explicit-null maximum only because
  // the action's own validated token ledger supplies the cap. Mirror that
  // exact settlement in the simulator rather than rejecting the root or
  // leaving the counterfactual after-state without its materialized maximum.
  if (ledger.tokensMaxDescriptor === null || ledger.tokensMaxDescriptor.value === null) {
    if (ledger.tokensMaxDescriptor && ledger.tokensMaxDescriptor.writable !== true) {
      const error = new TypeError('actor token maximum cannot be materialized because its data property is not writable');
      error.code = 'STRATEGY_TOKEN_LEDGER_STATE_INVALID';
      error.field = 'tokensMax';
      error.reason = 'not_writable';
      throw error;
    }
    const descriptor = ledger.tokensMaxDescriptor
      ? {
        value: settlement.max,
        writable: ledger.tokensMaxDescriptor.writable,
        enumerable: ledger.tokensMaxDescriptor.enumerable,
        configurable: ledger.tokensMaxDescriptor.configurable
      }
      : {
        value: settlement.max,
        writable: true,
        enumerable: true,
        configurable: true
      };
    try {
      MATERIAL_STATE_INTRINSICS.defineProperty(afterActor, 'tokensMax', descriptor);
    } catch (_writeError) {
      const error = new TypeError('actor token maximum could not be materialized from its validated transition cap');
      error.code = 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED';
      error.field = 'tokensMax';
      error.reason = 'write_failed';
      throw error;
    }
  }
  afterActor.tokens = settlement.after;
  return {
    settled: true,
    actorId: ledger.actorId,
    skillName: ledger.skillName,
    before: settlement.before,
    cost: settlement.cost,
    costPhase: settlement.costPhase,
    gainPhase: settlement.gainPhase,
    afterCost: settlement.afterCost,
    requestedGain: settlement.requestedGain,
    eligibleGain: settlement.eligibleGain,
    gainAllowed: settlement.gainAllowed,
    appliedGain: settlement.appliedGain,
    overflow: settlement.overflow,
    after: settlement.after,
    max: settlement.max,
    evidence: ledger.evidence
  };
}

const CURRENT_VIEWER_COMBAT_STAT_SOURCE_FIELDS = Object.freeze([
  'attack_core_effective', 'equipment_attack', 'pet_attack_contribution',
  'defense_core_effective', 'equipment_defense',
  'pet_defense_contribution', 'pet_defense_raw_total'
]);
// Raw pet defense is required only when this row is the defender; the actor's outgoing forecast does not consume it.
const CURRENT_VIEWER_ATTACKER_COMBAT_CHANNELS = Object.freeze([
  Object.freeze({ field: 'attackCore', sourceField: 'attack_core_effective' }),
  Object.freeze({ field: 'attackEquipment', sourceField: 'equipment_attack' }),
  Object.freeze({ field: 'petAttackContribution', sourceField: 'pet_attack_contribution' }),
  Object.freeze({ field: 'defenseCore', sourceField: 'defense_core_effective' }),
  Object.freeze({ field: 'defenseEquipment', sourceField: 'equipment_defense' }),
  Object.freeze({ field: 'petDefenseContribution', sourceField: 'pet_defense_contribution' })
]);
const CURRENT_VIEWER_DEFENDER_COMBAT_CHANNELS = Object.freeze([
  Object.freeze({ field: 'defenseCore', sourceField: 'defense_core_effective' }),
  Object.freeze({ field: 'defenseEquipment', sourceField: 'equipment_defense' }),
  Object.freeze({ field: 'petDefenseContribution', sourceField: 'pet_defense_contribution' }),
  Object.freeze({ field: 'petDefenseRaw', sourceField: 'pet_defense_raw_total' })
]);

function readCurrentViewerCombatStatReceipt(unit) {
  const sourceFieldFailure = readMaterialSnapshotFieldFailure(unit, 'sourceFieldStates');
  if (sourceFieldFailure === 'invalid_prototype' || sourceFieldFailure === 'inherited_source_field') {
    return { present: true, valid: false, state: sourceFieldFailure };
  }
  const sourceStates = inspectMaterialOwnField(unit, 'sourceFieldStates');
  if (sourceStates.state === 'missing') return { present: false, valid: true, states: null };
  if (sourceStates.state !== 'value' || sourceStates.value == null
      || typeof sourceStates.value !== 'object'
      || MATERIAL_STATE_INTRINSICS.isArray(sourceStates.value)) {
    return { present: false, valid: false, state: sourceStates.state };
  }
  let present = false;
  const states = MATERIAL_STATE_INTRINSICS.objectCreate(null);
  for (let index = 0; index < CURRENT_VIEWER_COMBAT_STAT_SOURCE_FIELDS.length; index += 1) {
    const field = CURRENT_VIEWER_COMBAT_STAT_SOURCE_FIELDS[index];
    const observed = inspectMaterialOwnField(sourceStates.value, field);
    if (observed.state !== 'missing') present = true;
    if (observed.state === 'value' && typeof observed.value === 'string') {
      MATERIAL_STATE_INTRINSICS.defineProperty(states, field, {
        configurable: true, enumerable: true, writable: false, value: observed.value
      });
    } else if (observed.state !== 'missing') {
      return { present: true, valid: false, state: observed.state, sourceField: field };
    }
  }
  return { present, valid: true, states };
}

function requireCurrentViewerCombatStatChannels(attacker, defender) {
  const attackerReceipt = readCurrentViewerCombatStatReceipt(attacker);
  const defenderReceipt = readCurrentViewerCombatStatReceipt(defender);
  // Preserve the offline/simulator compatibility path only when neither side
  // carries an R244 source-knownness ledger. A one-sided receipt is mixed
  // provenance, not evidence that the other side may use legacy raw channels.
  if (!attackerReceipt.present && attackerReceipt.valid
      && !defenderReceipt.present && defenderReceipt.valid) return;
  const unresolvedInputs = [];
  const evidence = [];
  const inspectChannels = (unit, role, specs, receipt) => {
    if (!receipt.present) {
      appendMaterialArrayValue(unresolvedInputs, role + '.sourceFieldStates');
      evidence.push({ unitRole: role, sourceField: null,
        state: receipt.state || 'missing_combat_stat_receipt' });
      return;
    }
    if (!receipt.valid) {
      appendMaterialArrayValue(unresolvedInputs, role + '.sourceFieldStates');
      evidence.push({ unitRole: role, sourceField: receipt.sourceField || null,
        state: receipt.state || 'invalid_source_field_states' });
      return;
    }
    for (let index = 0; index < specs.length; index += 1) {
      const spec = specs[index];
      const value = inspectMaterialOwnField(unit, spec.field);
      const sourceState = receipt.states
        ? inspectMaterialOwnField(receipt.states, spec.sourceField) : { state: 'missing' };
      const knownSourceState = sourceState.state === 'value'
        && (sourceState.value === 'number_zero' || sourceState.value === 'number_positive');
      const validValue = value.state === 'value'
        && typeof value.value === 'number'
        && MATERIAL_STATE_INTRINSICS.isFinite(value.value)
        && value.value >= 0;
      const valueMatchesSourceState = knownSourceState
        && (sourceState.value === 'number_zero' ? value.value === 0 : value.value > 0);
      if (!validValue || !valueMatchesSourceState) {
        appendMaterialArrayValue(unresolvedInputs, role + '.' + spec.field);
        evidence.push({
          unitRole: role,
          engineField: spec.field,
          sourceField: spec.sourceField,
          sourceState: sourceState.state === 'value' ? sourceState.value : sourceState.state,
          valueState: value.state === 'value' ? 'observed' : value.state
        });
      }
    }
  };
  inspectChannels(attacker, 'attacker', CURRENT_VIEWER_ATTACKER_COMBAT_CHANNELS, attackerReceipt);
  inspectChannels(defender, 'defender', CURRENT_VIEWER_DEFENDER_COMBAT_CHANNELS, defenderReceipt);
  if (unresolvedInputs.length) {
    const unavailable = new Error(
      'deterministic attack forecast is unavailable because current combat-stat channels are incomplete'
    );
    unavailable.code = 'STRATEGY_MECHANICS_INPUT_UNAVAILABLE';
    unavailable.reasonCode = 'current_viewer_combat_stat_channels_unknown';
    unavailable.unresolvedInputs = unresolvedInputs;
    unavailable.inputValidation = {
      status: 'unavailable',
      code: 'STRATEGY_COMBAT_INPUT_MISSING',
      fields: evidence
    };
    throw unavailable;
  }
}

function resolveDeterministicAction(roster, actionInput, actionResolvers = {}, ply = 0, aegisOverkillPolicy = null, tokenTransitionPolicy = null) {
  let action = normalizeAction(actionInput);
  if (action.outcomeStatus === 'unresolved') {
    const error = new Error(`cannot simulate ${action.skill.name}: its action legality is known but its outcome mechanics are unresolved`);
    error.code = 'STRATEGY_ACTION_OUTCOME_UNRESOLVED';
    error.skillName = action.skill.name;
    error.reasonCode = action.outcomeReasonCode;
    error.unresolvedInputs = copyMaterialArray(action.outcomeUnresolvedInputs);
    throw error;
  }
  // Check private snapshot metadata on the row before a declared token
  // transition clones the roster; WeakMap field-failure evidence is tied to the
  // detached source row and must not be lost at that clone boundary.
  const sourceAttacker = findUnit(roster, action.actorId, 'actor');
  if (action.skill.kind === 'atk') {
    const sourceStateFailure = readMaterialSnapshotFieldFailure(sourceAttacker, 'sourceFieldStates');
    if (sourceStateFailure === 'accessor' || sourceStateFailure === 'reflection_failure'
        || sourceStateFailure === 'missing') {
      const unavailable = new Error(
        'deterministic attack forecast is unavailable because sourceFieldStates is not inspectable'
      );
      unavailable.code = 'STRATEGY_MECHANICS_INPUT_UNAVAILABLE';
      unavailable.reasonCode = 'resource_source_state_unknown';
      unavailable.unresolvedInputs = ['attacker.sourceFieldStates'];
      unavailable.inputValidation = {
        status: 'unavailable',
        code: 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID',
        field: 'sourceFieldStates',
        reason: sourceStateFailure
      };
      throw unavailable;
    }
  }

  const tokenContext = prepareDeterministicTokenTransition(roster, action, tokenTransitionPolicy);
  if (tokenContext) {
    // The source ledger has now been descriptor-snapshotted, checked against
    // the decision receipt and frozen. Replace the caller-owned transition in
    // the resolver action before structuredClone; never clone a Proxy or reread
    // its fields after readiness has passed.
    action = { ...action, tokenTransition: tokenContext.detachedTransition };
  }
  const executionRoster = tokenContext ? tokenContext.executionRoster : roster;
  const attacker = findUnit(executionRoster, action.actorId, 'actor');
  if (!attacker.alive || attacker.hp <= 0) throw new RangeError(`actor ${action.actorId} is not alive`);

  if (action.skill.kind === 'atk') {
    const defender = findUnit(executionRoster, action.targetId, 'target');
    if (!defender.alive || defender.hp <= 0) throw new RangeError(`target ${action.targetId} is not alive`);
    if (String(attacker.side) === String(defender.side)) throw new TypeError('attack target must be on the opposing side');
    requireCurrentViewerCombatStatChannels(sourceAttacker, findUnit(roster, action.targetId, 'source target'));
    let preview;
    try {
      preview = resolveDeterministicAttackPreview({
        attacker,
        defender,
        skill: action.skill,
        turnBonus: action.turnBonus,
        modifiers: action.modifiers,
        procConfig: action.procConfig,
        combatants: executionRoster,
        resourceTransition: action.resourceTransition,
        riderOutcomes: action.riderOutcomes || {},
        eventKey: action.eventKey,
        aegisOverkillPolicy
      });
    } catch (error) {
      // Keep the public deterministic-forecast validator strict. Strategic
      // Move may preserve a missing/accessor Stun counter as a typed candidate
      // blocker instead of leaking the validator error through the decision UI.
      if (error?.code !== 'STRATEGY_MECHANIC_STATE_INVALID'
          || error.field !== 'stunTurns') throw error;
      const unitRole = String(error.unitId) === String(action.actorId) ? 'attacker'
        : String(error.unitId) === String(action.targetId) ? 'defender' : 'combatant';
      const unavailable = new Error('deterministic attack forecast is unavailable because current Stun state is not inspectable');
      unavailable.code = 'STRATEGY_MECHANICS_INPUT_UNAVAILABLE';
      unavailable.reasonCode = 'stun_status_state_unknown';
      unavailable.unresolvedInputs = [unitRole + '.stunTurns'];
      unavailable.inputValidation = {
        status: 'unavailable',
        code: error.code,
        field: error.field,
        reason: error.reason || 'unknown',
        unitRole,
        unitId: error.unitId ?? null
      };
      throw unavailable;
    }
    if (preview.status === 'unavailable') {
      const error = new Error('deterministic attack forecast is unavailable because current Stun state is not inspectable');
      error.code = 'STRATEGY_MECHANICS_INPUT_UNAVAILABLE';
      error.reasonCode = preview.reasonCode;
      error.unresolvedInputs = snapshotMaterialArray(preview.unresolvedInputs, 'preview.unresolvedInputs');
      error.inputValidation = preview.inputValidation;
      throw error;
    }
    const afterState = preview.afterState.combatants;
    const tokenTransition = settleDeterministicTokenTransition(afterState, tokenContext?.ledger);
    const procResolutionUncertainty = collectProcResolutionUncertainty(preview.result?.procs);
    return { action, preview, afterState, kind: 'attack', tokenTransition, procResolutionUncertainty };
  }

  // NativeTransition applies a non-attack action resource transition only
  // after a successful resolver. Capture the prior ledger now, on the detached
  // execution roster, so resolver-owned resource changes cannot be counted a
  // second time by the declared Engine transition.
  const resourceMaximumOverride = action.resourceTransition == null
    ? null
    : (action.resourceTransition.formula
      ? action.resourceTransition.formula.max ?? null
      : action.resourceTransition.max ?? null);
  const resourceBefore = action.resourceTransition == null
    ? null
    : readAdvancedResource(attacker, { max: resourceMaximumOverride });
  const resolver = actionResolvers[action.skill.name] || actionResolvers[action.skill.kind];
  if (typeof resolver !== 'function') {
    const error = new TypeError(`no validated action resolver supplied for ${action.skill.kind} skill ${action.skill.name}`);
    error.code = 'UNSUPPORTED_ACTION_KIND';
    error.actionKind = action.skill.kind;
    error.skillName = action.skill.name;
    throw error;
  }
  const inputState = tokenContext ? executionRoster : cloneCombatantRoster(roster);
  const output = resolver({
    state: inputState,
    action: structuredClone(action),
    actor: findUnit(inputState, action.actorId, 'resolver actor'),
    target: action.targetId == null ? null : findUnit(inputState, action.targetId, 'resolver target'),
    targetIds: action.targetIds == null ? [] : materialArrayMap(action.targetIds, id => idKey(id)),
    ply
  });
  if (!output || typeof output !== 'object' || !MATERIAL_STATE_INTRINSICS.isArray(output.afterState)) {
    throw new TypeError(`resolver for ${action.skill.name} must return { afterState: fullCombatantRoster }`);
  }
  const afterState = validateResolverState(executionRoster, output.afterState, action);
  let resourceTransition = null;
  if (resourceBefore !== null) {
    const afterActor = findUnit(afterState, action.actorId, 'post-action resource actor');
    let resolverResource;
    try {
      resolverResource = readAdvancedResource(afterActor, { max: resourceMaximumOverride });
    } catch (readError) {
      // The pre-resolver ledger was valid. An invalid or contradictory
      // resource projection returned by the resolver is a resolver-side
      // ledger mutation, so expose the same conflict contract as a changed
      // but otherwise-valid resource value/maximum.
      const error = new Error(action.skill.name
        + ' resolver returned an invalid advanced resource ledger');
      error.code = 'STRATEGY_DETERMINISTIC_RESOURCE_LEDGER_CONFLICT';
      error.expected = { value: resourceBefore.value, max: resourceBefore.max };
      error.actual = null;
      error.resourceReadErrorCode = readError && typeof readError.code === 'string'
        ? readError.code : 'RESOURCE_STATE_INVALID';
      throw error;
    }
    if (resolverResource.value !== resourceBefore.value
        || resolverResource.max !== resourceBefore.max) {
      const error = new Error(action.skill.name
        + ' resolver changed advanced resource outside its declared resourceTransition');
      error.code = 'STRATEGY_DETERMINISTIC_RESOURCE_LEDGER_CONFLICT';
      error.expected = { value: resourceBefore.value, max: resourceBefore.max };
      error.actual = { value: resolverResource.value, max: resolverResource.max };
      throw error;
    }
    // Match NativeTransition's non-attack order: action resolution succeeds,
    // AdvancedResource is committed once, then Native token gain is settled.
    resourceTransition = applyResourceTransition(afterActor, action.resourceTransition);
  }
  const tokenTransition = settleDeterministicTokenTransition(afterState, tokenContext?.ledger);
  const resolverOutput = { events: output.events ?? null, uncertainty: output.uncertainty ?? [] };
  if (!MATERIAL_STATE_INTRINSICS.isArray(resolverOutput.uncertainty)) throw new TypeError(`resolver for ${action.skill.name} uncertainty must be an array`);
  return {
    action,
    preview: { result: null, luckInputs: null },
    afterState,
    kind: action.skill.kind,
    resolverOutput,
    resourceTransition,
    tokenTransition,
    procResolutionUncertainty: []
  };
}

function knownLuckContract(action, roster) {
  const actor = findUnit(roster, action.actorId, 'actor');
  const defender = findUnit(roster, action.targetId, 'target');
  const skill = getSkill(action.skill.name, action.skill);
  const critKnown = Boolean(skill.riders?.forceCrit) || actor.critChance != null;
  const retaliationCritKnown = defender.retaliationCritChance != null;
  const resolvedClass = resolveCombatClass(defender);
  const evadeKnown = resolvedClass === 'Assassin'
    ? (defender.evadeChance != null || MATERIAL_STATE_INTRINSICS.isFinite(defender.resource))
    : (resolvedClass != null || defender.evadeChance != null);
  const procKnown = action.procCatalogComplete === true
    && materialArrayEvery(action.procConfig, proc => proc && typeof proc === 'object'
    && proc.chance != null && MATERIAL_STATE_INTRINSICS.isFinite(Number(proc.chance)));
  const reason = [];
  if (!critKnown) appendMaterialArrayValue(reason, 'attacker critical probability missing');
  if (!retaliationCritKnown) appendMaterialArrayValue(reason, 'retaliation-critical probability missing');
  if (!evadeKnown) appendMaterialArrayValue(reason, 'evasion probability missing');
  if (!procKnown) appendMaterialArrayValue(reason, 'complete eligible-proc inventory/probabilities not supplied');
  return {
    complete: critKnown && retaliationCritKnown && evadeKnown && procKnown,
    channels: { critical: critKnown, retaliationCritical: retaliationCritKnown, evasion: evadeKnown, procInventory: procKnown },
    reason
  };
}

function sampleLuck({ roster, action, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, valueContextProvider, rootValueContext, publicHistoryBranchProjector, samples, seed, aegisOverkillPolicy = null, tokenTransitionPolicy = null }) {
  if (samples <= 0) return { status: 'not_requested', samples: 0, rankingEligible: false };
  const contract = knownLuckContract(action, roster);
  const values = [];
  let targetKills = 0;
  let actorDeaths = 0;
  const unknown = [];
  for (let i = 0; i < samples; i += 1) {
    // Sampled attack branches must use the same token timing as the
    // deterministic branch and full-match runner. Otherwise an after_action
    // cost/gain can be absent from the sampled utility even though the report
    // presents it as a comparable counterfactual outcome.
    const rootScenario = cloneCombatantRoster(roster);
    const tokenContext = prepareDeterministicTokenTransition(rootScenario, action, tokenTransitionPolicy);
    const scenario = tokenContext ? tokenContext.executionRoster : rootScenario;
    const attacker = findUnit(scenario, action.actorId, 'actor');
    const defender = findUnit(scenario, action.targetId, 'target');
    const result = resolveAttack({
      attacker,
      defender,
      skill: action.skill,
      turnBonus: action.turnBonus,
      rng: new RandomStream((seed + i) >>> 0),
      eventKey: 'strategic-policy-common-random-numbers',
      modifiers: action.modifiers,
      procConfig: action.procConfig,
      combatants: scenario,
      resourceTransition: action.resourceTransition,
      riderOutcomes: action.riderOutcomes || {},
      aegisOverkillPolicy
    });
    settleDeterministicTokenTransition(scenario, tokenContext?.ledger);
    let resultUncertainty = [];
    if (result.uncertainty != null) {
      try {
        resultUncertainty = snapshotMaterialArray(result.uncertainty, 'sampled attack uncertainty');
      } catch (_invalidResultUncertainty) {
        appendUniqueMaterialArrayValue(unknown, 'uninspectable_sampled_attack_uncertainty');
      }
    }
    for (let index = 0; index < resultUncertainty.length; index += 1) {
      appendUniqueMaterialArrayValue(unknown, resultUncertainty[index]);
    }
    const procUncertainty = collectProcResolutionUncertainty(result.procs);
    for (let index = 0; index < procUncertainty.length; index += 1) {
      appendUniqueMaterialArrayValue(unknown, procUncertainty[index]);
    }
    const branchHistoryState = advanceBranchPublicHistoryState(createBranchPublicHistoryState(rootValueContext),
      publicHistoryBranchProjector, branchHistoryTransition({
        stage: 'sampled_action_outcome', beforeState: roster, afterState: scenario,
        action, resolved: { kind: 'attack', preview: { result }, events: [] },
        schedulerEvents: [], scenarioIndex: i, ply: 0
      }));
    const publicTurnContext = resolveBranchValueContext(valueContextProvider, scenario, {
      stage: 'sampled_action_outcome', action: actionLineItem(action), scenarioIndex: i, perspectiveSide
    }, branchHistoryState);
    appendMaterialArrayValue(
      values,
      scoreRoster(scenario, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, publicTurnContext).score
    );
    if (defender.alive === false || defender.hp <= 0) targetKills += 1;
    if (attacker.alive === false || attacker.hp <= 0) actorDeaths += 1;
  }
  let valueTotal = 0;
  for (let index = 0; index < values.length; index += 1) valueTotal += values[index];
  const mean = valueTotal / values.length;
  let squaredDeviationTotal = 0;
  for (let index = 0; index < values.length; index += 1) {
    squaredDeviationTotal += (values[index] - mean) ** 2;
  }
  const variance = values.length > 1 ? squaredDeviationTotal / (values.length - 1) : 0;
  const sd = Math.sqrt(variance);
  const se = sd / Math.sqrt(values.length);
  return {
    status: contract.complete ? 'complete_for_declared_luck_channels' : 'partial_luck_contract',
    samples,
    channels: contract.channels,
    missing: contract.reason,
    unknownObservedAtRuntime: copyMaterialArray(unknown),
    expectedUtility: contract.complete && unknown.length === 0 ? mean : null,
    conditionalMeanAssumingUnknownChannelsInactive: !contract.complete || unknown.length > 0 ? mean : null,
    standardDeviation: sd,
    standardError: se,
    normal95Interval: [mean - 1.96 * se, mean + 1.96 * se],
    targetKillRate: targetKills / samples,
    actorDeathRate: actorDeaths / samples,
    rankingEligible: contract.complete && unknown.length === 0,
    randomization: 'common_random_numbers_by_sample_index'
  };
}

function buildUnitDeltas(beforeRoster, afterRoster) {
  const beforeSnapshot = snapshotRosterReferences(beforeRoster);
  const afterSnapshot = snapshotRosterReferences(afterRoster);
  const deltas = new MATERIAL_STATE_INTRINSICS.arrayConstructor(beforeSnapshot.length);

  const statusSnapshot = unit => {
    const targetMarks = readMaterialArraySnapshot(unit, 'targetMarks') || [];
    const effects = readMaterialArraySnapshot(unit, 'effects') || [];
    const frostfireEffects = readMaterialArraySnapshot(unit, 'frostfireEffects') || [];
    let frostfireDamageRemaining = 0;
    for (let index = 0; index < frostfireEffects.length; index += 1) {
      const remainingDamage = readMaterialOwnNumber(frostfireEffects[index], 'remainingDamage');
      if (remainingDamage != null) frostfireDamageRemaining += remainingDamage;
    }
    return {
      poisonTurns: readMaterialOwnValue(unit, 'poisonTurns') || 0,
      burnTurns: readMaterialOwnValue(unit, 'burnTurns') || 0,
      bleedStacks: readMaterialOwnValue(unit, 'bleedStacks') || 0,
      bleedTurns: readMaterialOwnValue(unit, 'bleedTurns') || 0,
      stunTurns: readMaterialOwnValue(unit, 'stunTurns') || 0,
      targetMarks: targetMarks.length,
      timedEffects: effects.length,
      frostfireDamageRemaining
    };
  };

  for (let index = 0; index < beforeSnapshot.length; index += 1) {
    const before = beforeSnapshot[index];
    const beforeId = readMaterialOwnIdentity(before, 'id');
    const beforeKey = idKey(beforeId);
    let after = null;
    for (let afterIndex = 0; afterIndex < afterSnapshot.length; afterIndex += 1) {
      const candidate = afterSnapshot[afterIndex];
      if (idKey(readMaterialOwnIdentity(candidate, 'id')) === beforeKey) {
        after = candidate;
        break;
      }
    }
    if (!after) throw new TypeError('post-action state omitted combatant ' + beforeKey);

    const beforeSide = readMaterialOwnIdentity(before, 'side');
    const beforeHp = readMaterialOwnNumber(before, 'hp', { required: true, code: 'STRATEGY_MATERIAL_HP_STATE_INVALID' });
    const afterHp = readMaterialOwnNumber(after, 'hp', { required: true, code: 'STRATEGY_MATERIAL_HP_STATE_INVALID' });
    const beforeShield = readMaterialOwnNumber(before, 'shield') || 0;
    const afterShield = readMaterialOwnNumber(after, 'shield') || 0;
    const beforeResource = readMaterialOwnNumber(before, 'resource') || 0;
    const afterResource = readMaterialOwnNumber(after, 'resource') || 0;
    const aliveBefore = readMaterialOwnBoolean(before, 'alive', { required: true, code: 'STRATEGY_MATERIAL_ALIVE_STATE_INVALID' });
    const aliveAfter = readMaterialOwnBoolean(after, 'alive', { required: true, code: 'STRATEGY_MATERIAL_ALIVE_STATE_INVALID' });
    const className = resolveCombatClass({
      advanced_class_name: readMaterialOwnText(before, 'advanced_class_name'),
      advancedClassName: readMaterialOwnText(before, 'advancedClassName'),
      class: readMaterialOwnText(before, 'class'),
      role: readMaterialOwnText(before, 'role')
    }) || readMaterialOwnText(before, 'class') || null;

    MATERIAL_STATE_INTRINSICS.defineProperty(deltas, String(index), {
      configurable: true,
      enumerable: true,
      writable: true,
      value: {
        id: beforeId,
        side: beforeSide,
        class: className,
        hpDelta: afterHp - beforeHp,
        shieldDelta: afterShield - beforeShield,
        resourceDelta: afterResource - beforeResource,
        aliveBefore,
        aliveAfter,
        killed: aliveBefore && !aliveAfter,
        revived: !aliveBefore && aliveAfter,
        statusBefore: statusSnapshot(before),
        statusAfter: statusSnapshot(after)
      }
    });
  }
  return deltas;
}

function branchHistoryTransition({ stage, beforeState, afterState, action, resolved, schedulerEvents = [], scenarioIndex = null, ply = 0 }) {
  return {
    stage,
    ply,
    scenarioIndex,
    action: actionLineItem(action),
    kind: resolved?.kind ?? action?.skill?.kind ?? 'unknown',
    // These are internal simulator outputs passed only to the trusted history
    // projector. The outcome model receives only its separately sanitized view.
    resolverEvents: structuredClone(resolved?.events ?? resolved?.resolverOutput?.events ?? []),
    attackResult: resolved?.preview?.result == null ? null : structuredClone(resolved.preview.result),
    schedulerEvents: structuredClone(schedulerEvents ?? []),
    beforeState: structuredClone(beforeState),
    afterState: structuredClone(afterState)
  };
}

function buildActionReport(roster, perspectiveSide, action, resolved, weights, stateEvaluator, outcomeEvaluator, valueContextProvider, luckSamples, seed, rootLegalActions = [], rootValueContext = null, publicHistoryBranchProjector = null, aegisOverkillPolicy = null, tokenTransitionPolicy = null) {
  const beforeContext = rootValueContext ?? resolvePublicValueContext(valueContextProvider, roster, {
    stage: 'before_action', action: actionLineItem(action), ply: 0, activeActorId: action.actorId,
    legalActionCount: rootLegalActions.length, legalActions: rootLegalActions, perspectiveSide
  });
  const rootHistoryState = createBranchPublicHistoryState(beforeContext);
  const afterHistoryState = advanceBranchPublicHistoryState(rootHistoryState, publicHistoryBranchProjector,
    branchHistoryTransition({ stage: 'after_action_before_scheduler', beforeState: roster,
      afterState: resolved.afterState, action, resolved, schedulerEvents: [], ply: 1 }));
  const afterContext = resolveBranchValueContext(valueContextProvider, resolved.afterState, {
    stage: 'after_action_before_scheduler', action: actionLineItem(action), ply: 1,
    activeActorId: action.actorId, perspectiveSide
  }, afterHistoryState);
  const before = scoreRoster(roster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, beforeContext);
  const after = scoreRoster(resolved.afterState, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, afterContext);
  const actorBefore = findUnit(roster, action.actorId, 'actor');
  const actorAfter = findUnit(resolved.afterState, action.actorId, 'actor');
  const targetBefore = action.targetId == null ? null : findUnit(roster, action.targetId, 'target');
  const targetAfter = targetBefore == null ? null : findUnit(resolved.afterState, action.targetId, 'target');
  const unitDeltas = buildUnitDeltas(roster, resolved.afterState);
  const deterministicDelta = after.score - before.score;

  if (resolved.kind === 'attack') {
    const { preview } = resolved;
    const result = preview.result;
    const luck = sampleLuck({ roster, action, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, valueContextProvider, rootValueContext, publicHistoryBranchProjector, samples: luckSamples, seed, aegisOverkillPolicy, tokenTransitionPolicy });
    const classMatchup = {
      actorClass: resolveCombatClass(actorBefore) || actorBefore.class,
      targetClass: resolveCombatClass(targetBefore) || targetBefore.class,
      skillFamily: action.skill.family,
      actorSide: actorBefore.side,
      targetSide: targetBefore.side,
      interpretation: 'Class-specific rules are applied by the deterministic combat kernel; no generic class-only bonus is invented.'
    };
    const attackValue = Number(actorBefore.attackCore || 0) + Number(actorBefore.attackEquipment || 0) + Number(actorBefore.petAttackContribution || 0);
    const defenseValue = Number(targetBefore.defenseCore || 0) + Number(targetBefore.defenseEquipment || 0) + Number(targetBefore.petDefenseContribution || 0);
    const statMatchup = {
      attacker: {
        attackCore: actorBefore.attackCore,
        attackEquipment: actorBefore.attackEquipment,
        petAttackContribution: actorBefore.petAttackContribution,
        aggregateListedAttack: attackValue,
        clashScore: result.clash.attackerScore
      },
      defender: {
        defenseCore: targetBefore.defenseCore,
        defenseEquipment: targetBefore.defenseEquipment,
        petDefenseContribution: targetBefore.petDefenseContribution,
        aggregateListedDefense: defenseValue,
        clashScore: result.clash.defenderScore
      },
      attackerWonClash: result.clash.attackerWins,
      defenseWonClash: result.clash.defenseWins,
      clashMargin: result.clash.attackerScore - result.clash.defenderScore,
      listedAttackToDefenseRatio: defenseValue > 0 ? attackValue / defenseValue : null,
      armorPenetration: result.armor.penetration,
      defenderArmorChannelsAfterPenetration: result.armor.defenderChannels.used
    };
    const luckMatchup = {
      attackerCriticalChance: preview.luckInputs.attackerCritChanceEffective,
      targetEvasionChance: preview.luckInputs.defenderEvadeChanceEffective,
      targetRetaliationCriticalChance: preview.luckInputs.defenderRetaliationCritChanceEffective,
      attackerCriticalDamageMultiplier: preview.luckInputs.attackerCritMultiplierEffective,
      targetRetaliationCriticalDamageMultiplier: preview.luckInputs.defenderRetaliationCritMultiplierEffective,
      comparison: 'Offensive critical opportunity is distinct from target evasion and retaliation critical risk.'
    };
    const stateDelta = {
      targetHpLost: MATERIAL_STATE_INTRINSICS.max(0, targetBefore.hp - targetAfter.hp),
      targetShieldDelta: (targetAfter.shield || 0) - (targetBefore.shield || 0),
      actorHpLost: MATERIAL_STATE_INTRINSICS.max(0, actorBefore.hp - actorAfter.hp),
      actorShieldDelta: (actorAfter.shield || 0) - (actorBefore.shield || 0),
      targetKilled: targetBefore.alive && !targetAfter.alive,
      actorDied: actorBefore.alive && !actorAfter.alive,
      actorResourceBefore: actorBefore.resource,
      actorResourceAfter: actorAfter.resource,
      resourceEvent: result.resourceEvent,
      riderEvents: result.riderEvents,
      procEvents: result.procs,
      expiredSourceEffects: result.expiredSourceEffects,
      unitDeltas
    };
    const procResolutionUncertainty = collectProcResolutionUncertainty(result.procs);
    const ignoredFutureMechanics = [];
    if ((result.riderEvents || []).length) ignoredFutureMechanics.push('Some rider effects may require future scheduler turns to realize their full value.');
    ignoredFutureMechanics.push(...procResolutionUncertainty);
    return {
      action: { actionId: action.actionId ?? action.id ?? null, actorId: action.actorId, targetId: action.targetId,
        skill: action.skill.name, kind: action.skill.kind, turnBonus: action.turnBonus,
        mode: action.mode ?? null, variant: action.variant ?? null },
      deterministic: {
        utilityBefore: before.score,
        utilityAfter: after.score,
        utilityDelta: deterministicDelta,
        evaluator: after.evaluator,
        targetDamage: result.damage.target,
        retaliationDamage: result.damage.retaliation,
        classMatchup,
        statMatchup,
        stateDelta,
        tokenTransition: resolved.tokenTransition ?? null,
        rankingEligible: procResolutionUncertainty.length === 0,
        procResolutionUncertainty,
        unpricedFutureEffects: ignoredFutureMechanics
      },
      luck: {
        inputs: preview.luckInputs,
        matchup: luckMatchup,
        sampling: luck,
        separatedFromDeterministicUtility: true
      },
      _afterState: resolved.afterState
    };
  }

  return {
    action: {
      actorId: action.actorId,
      targetId: action.targetId,
      targetIds: action.targetIds || [],
      skill: action.skill.name,
      kind: action.skill.kind,
      actionId: action.actionId ?? action.id ?? null,
      mode: action.mode ?? null,
      variant: action.variant ?? null
    },
    deterministic: {
      utilityBefore: before.score,
      utilityAfter: after.score,
      utilityDelta: deterministicDelta,
      evaluator: after.evaluator,
      classMatchup: {
        actorClass: resolveCombatClass(actorBefore) || actorBefore.class || null,
        targetClasses: materialArrayMap(
          materialArrayMap(
            action.targetIds.length ? action.targetIds : (action.targetId == null ? [] : [action.targetId]),
            id => findUnit(roster, id, 'target')
          ),
          unit => resolveCombatClass(unit) || unit.class || null
        ),
        actionKind: action.skill.kind,
        interpretation: 'Resolved by the caller-supplied action resolver; no attack-class formula is assumed.'
      },
      statMatchup: null,
      stateDelta: {
        actorHpDelta: actorAfter.hp - actorBefore.hp,
        unitDeltas,
        resolverEvents: resolved.resolverOutput?.events ?? null
      },
      resourceTransition: resolved.resourceTransition ?? null,
      tokenTransition: resolved.tokenTransition ?? null,
      unpricedFutureEffects: resolved.resolverOutput?.uncertainty || []
    },
    luck: {
      inputs: null,
      matchup: null,
      sampling: { status: 'not_applicable_to_deterministic_non_attack_resolver', samples: 0, rankingEligible: false },
      separatedFromDeterministicUtility: true
    },
    _afterState: resolved.afterState
  };
}

function assertDeterministicProcOutcomesResolved(resolved, label) {
  const uncertainty = MATERIAL_STATE_INTRINSICS.isArray(resolved?.procResolutionUncertainty)
    ? resolved.procResolutionUncertainty : [];
  if (!uncertainty.length) return;
  const error = new Error(label + ' contains unresolved proc outcomes: ' + uncertainty.join(', '));
  error.code = 'STRATEGY_UNRESOLVED_MECHANICS';
  error.uncertainty = copyMaterialArray(uncertainty);
  throw error;
}

function hasTerminalSideOutcome(roster) {
  const livingSides = [];
  for (let index = 0; index < roster.length; index += 1) {
    const unit = roster[index];
    if (!isMaterialUnitAlive(unit)) continue;
    const side = String(readMaterialOwnIdentity(unit, 'side'));
    let sideSeen = false;
    for (let sideIndex = 0; sideIndex < livingSides.length; sideIndex += 1) {
      if (livingSides[sideIndex] === side) {
        sideSeen = true;
        break;
      }
    }
    if (!sideSeen) {
      appendMaterialArrayValue(livingSides, side);
      if (livingSides.length > 1) return false;
    }
  }
  return true;
}

function validateScheduledState(beforeRoster, afterRoster, action) {
  const checked = validateResolverState(beforeRoster, afterRoster, action);
  for (let index = 0; index < checked.length; index += 1) {
    const unit = checked[index];
    if (unit.shield != null && (!MATERIAL_STATE_INTRINSICS.isFinite(unit.shield) || unit.shield < 0)) {
      throw new TypeError(`scheduler returned invalid shield for ${unit.id}`);
    }
    if (unit.resource != null) {
      const max = MATERIAL_STATE_INTRINSICS.isFinite(unit.resourceMax) && unit.resourceMax > 0 ? unit.resourceMax : 100;
      if (!MATERIAL_STATE_INTRINSICS.isFinite(unit.resource) || unit.resource < 0 || unit.resource > max) {
        throw new TypeError(`scheduler returned invalid resource for ${unit.id}`);
      }
    }
    if (unit.tokens != null) {
      const max = MATERIAL_STATE_INTRINSICS.isFinite(unit.tokensMax) && unit.tokensMax > 0 ? unit.tokensMax : null;
      if (typeof unit.tokens !== 'number' || !MATERIAL_STATE_INTRINSICS.isFinite(unit.tokens) || unit.tokens < 0
          || (max != null && unit.tokens > max)) {
        throw new TypeError(`scheduler returned invalid tokens for ${unit.id}`);
      }
    }
  }
  return checked;
}

function actionLineItem(action) {
  return {
    actionId: action.actionId ?? action.id ?? null,
    actorId: action.actorId,
    targetId: action.targetId,
    targetIds: action.targetIds || [],
    skill: action.skill.name,
    kind: action.skill.kind,
    mode: action.mode ?? null,
    variant: action.variant ?? null
  };
}

function structuralUnitRef(roster, id) {
  const index = roster.findIndex(unit => String(unit.id) === String(id));
  if (index < 0) return null;
  const unit = roster[index];
  const position = MATERIAL_STATE_INTRINSICS.isInteger(unit.position) ? unit.position
    : MATERIAL_STATE_INTRINSICS.isInteger(unit.slot) ? unit.slot : index + 1;
  return `${String(unit.side)}:${position}`;
}

// In partial-observation mode, event history and action handles must not leak
// hidden formula fields, sampled RNG, or persistent participant identifiers.
function projectPartialEvent(event, roster) {
  if (!event || typeof event !== 'object' || MATERIAL_STATE_INTRINSICS.isArray(event)) return null;
  const publicFields = [
    'type', 'phase', 'turnNo', 'actorSide', 'actorPosition', 'actorClass',
    'skillName', 'targetSide', 'targetPosition', 'targetClass', 'resultType',
    'result', 'amount', 'damage', 'heal', 'effectName', 'stacks', 'turns'
  ];
  const projected = {};
  for (const field of publicFields) {
    const value = event[field];
    if (typeof value === 'string' || typeof value === 'boolean'
        || (typeof value === 'number' && MATERIAL_STATE_INTRINSICS.isFinite(value))) projected[field] = value;
  }
  const actorRef = structuralUnitRef(roster, event.actorId);
  const targetRef = structuralUnitRef(roster, event.targetId);
  if (actorRef) projected.actorRef = actorRef;
  if (targetRef) projected.targetRef = targetRef;
  if (!projected.skillName && typeof event.skill === 'string') projected.skillName = event.skill;
  else if (!projected.skillName && typeof event.skill?.name === 'string') projected.skillName = event.skill.name;
  if (!projected.effectName && typeof event.effect === 'string') projected.effectName = event.effect;
  return Object.keys(projected).length ? projected : null;
}

function projectPartialEvents(events, roster) {
  return MATERIAL_STATE_INTRINSICS.isArray(events) ? events.map(event => projectPartialEvent(event, roster)).filter(Boolean) : [];
}

function projectPartialTurnObservation(turnObservation, roster) {
  const turn = turnObservation && typeof turnObservation === 'object' ? turnObservation : {};
  return {
    events: projectPartialEvents(turn.events, roster),
    skippedActorRefs: MATERIAL_STATE_INTRINSICS.isArray(turn.skippedActorIds)
      ? turn.skippedActorIds.map(id => structuralUnitRef(roster, id)).filter(Boolean)
      : []
  };
}

function isForbiddenPartialObservationKey(key) {
  const compact = String(key).replace(/[^a-z0-9]/gi, '').toLowerCase();
  const deliberateVisibleNames = new Set([
    'skill', 'skillname', 'effectname', 'actorknownskills', 'publichistory',
    'attackcore', 'attackequipment', 'petattackcontribution', 'petattackraw',
    'defensecore', 'defenseequipment', 'petdefensecontribution', 'petdefenseraw',
    'critchance', 'critmultiplier', 'retaliationcritchance', 'retaliationcritmultiplier',
    'evadechance', 'backstabpenetration', 'outgoingmultiplier', 'damagetakenmultiplier'
  ]);
  if (deliberateVisibleNames.has(compact)) return false;
  const tokens = String(key).replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const forbidden = new Set([
    'id', 'player', 'playerid', 'userid', 'username', 'displayname', 'name',
    'level', 'rank', 'profile', 'elo', 'rating', 'skills', 'skillinventory',
    'equippedskills', 'loadout', 'build', 'signature', 'equipment', 'gear',
    'pet', 'pets', 'inventory', 'history'
  ]);
  return tokens.some(token => forbidden.has(token))
    || ['id', 'actorid', 'targetid', 'playerid', 'userid'].includes(compact);
}

function assertSafePartialObservation(value, label = 'observation', seen = new WeakSet()) {
  if (!value || typeof value !== 'object') return;
  if (seen.has(value)) throw new TypeError(`${label} must not contain circular references`);
  seen.add(value);
  if (MATERIAL_STATE_INTRINSICS.isArray(value)) {
    value.forEach((item, index) => assertSafePartialObservation(item, `${label}[${index}]`, seen));
  } else {
    for (const [key, item] of Object.entries(value)) {
      if (isForbiddenPartialObservationKey(key)) {
        const error = new TypeError(`${label} contains forbidden partial-observation field ${key}`);
        error.code = 'STRATEGY_OBSERVATION_LEAK';
        error.field = key;
        throw error;
      }
      assertSafePartialObservation(item, `${label}.${key}`, seen);
    }
  }
  seen.delete(value);
}

function projectPartialAction(action, index, roster) {
  const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
  const projected = {
    handle: `candidate:${index}`,
    skill: typeof skillName === 'string' ? skillName : null,
    kind: action.kind ?? action.skill?.kind ?? 'attack',
    targetRef: structuralUnitRef(roster, action.targetId),
    targetRefs: MATERIAL_STATE_INTRINSICS.isArray(action.targetIds)
      ? action.targetIds.map(id => structuralUnitRef(roster, id)).filter(Boolean)
      : []
  };
  for (const field of ['mode', 'variant', 'targetCount', 'cost', 'tokenCost', 'resourceCost']) {
    const value = action[field] ?? action.skill?.[field];
    if (typeof value === 'string' || typeof value === 'boolean'
        || (typeof value === 'number' && MATERIAL_STATE_INTRINSICS.isFinite(value))) projected[field] = value;
  }
  return projected;
}

function scenarioSeed(baseSeed, scenarioIndex) {
  let x = (baseSeed ^ Math.imul(scenarioIndex + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

function stableSerialize(value) {
  if (value === null) return 'null';
  if (MATERIAL_STATE_INTRINSICS.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(',')}}`;
  }
  if (value === undefined) return '"<undefined>"';
  const encoded = JSON.stringify(value);
  return encoded === undefined ? JSON.stringify(String(value)) : encoded;
}

function normalizeTransitionOutput(output, label) {
  const afterState = MATERIAL_STATE_INTRINSICS.isArray(output) ? output : output?.afterState;
  if (!MATERIAL_STATE_INTRINSICS.isArray(afterState)) throw new TypeError(`${label} must return a combatant roster or { afterState: roster }`);
  const uncertainty = MATERIAL_STATE_INTRINSICS.isArray(output) ? [] : (output?.uncertainty ?? []);
  if (!MATERIAL_STATE_INTRINSICS.isArray(uncertainty)) throw new TypeError(`${label}.uncertainty must be an array`);
  return {
    afterState,
    events: MATERIAL_STATE_INTRINSICS.isArray(output) ? null : (output?.events ?? null),
    uncertainty: snapshotMaterialArray(uncertainty, label + '.uncertainty')
  };
}

function rejectUnresolvedMechanics(uncertainty, label) {
  if (!uncertainty.length) return;
  const error = new Error(`${label} contains unresolved mechanics: ${uncertainty.join(', ')}`);
  error.code = 'STRATEGY_UNRESOLVED_MECHANICS';
  error.uncertainty = copyMaterialArray(uncertainty);
  throw error;
}

function pairedDifference(candidateValues, leaderValues) {
  const count = MATERIAL_STATE_INTRINSICS.min(candidateValues.length, leaderValues.length);
  if (count === 0) return { count: 0, mean: null, standardError: null, upper95: null };
  const differences = [];
  for (let index = 0; index < count; index += 1) differences.push(candidateValues[index] - leaderValues[index]);
  const mean = differences.reduce((sum, value) => sum + value, 0) / count;
  const variance = count > 1
    ? differences.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / (count - 1)
    : 0;
  const standardError = Math.sqrt(variance / count);
  return { count, mean, standardError, upper95: mean + 1.96 * standardError };
}

/**
 * Sampled stochastic multi-ply move selection with non-anticipating decisions.
 *
 * Every root candidate is evaluated on the same scenario seeds. Crucially,
 * future decision nodes are grouped by public state + public history. A single
 * action is selected for all scenarios in an information set using their
 * average continuation value; future random draws are never exposed to the
 * chooser before the action is selected. This avoids scenario-wise clairvoyant
 * minimax, which would overstate the value of moves that exploit future luck.
 *
 * transitionAction must resolve the complete action, including all sampled
 * chance events and state costs. advanceState owns exact between-action
 * scheduling. `events` returned by either callback must contain only outcomes
 * observable to the combatants; do not put hidden RNG draws in public events.
 * turnProvider must be deterministic from the supplied public state/history.
 *
 * If an information set has fewer than minimumInfoSetScenarios samples, this
 * implementation fails closed. It does not choose a move using one lucky
 * continuation sample. The caller can increase maxScenarios or later supply a
 * separately validated continuation policy for low-support states.
 */
async function chooseStrategicMoveStochastic({
  state,
  actorId,
  legalActions,
  transitionAction,
  turnProvider,
  advanceState,
  weights = {},
  stateEvaluator = null,
  outcomeEvaluator = null,
  valueContextProvider = null,
  publicHistoryBranchProjector = null,
  maxPlies = 4,
  maxScenarios = 256,
  minimumInfoSetScenarios = 4,
  informationMode = null,
  observationKeyProvider = null,
  decisionModeProvider = null,
  policyActionProvider = null,
  nodeBudget = 250000,
  randomSeed = 20261105,
  yieldEvery = 8,
  yieldControl = () => new Promise(resolve => setTimeout(resolve, 0))
}) {
  const roster = normalizeRoster(state && state.combatants);
  const actor = findUnit(roster, actorId, 'actor');
  assertMaterialActorAlive(actor, actorId);
  if (!MATERIAL_STATE_INTRINSICS.isArray(legalActions) || legalActions.length === 0) throw new TypeError('legalActions must be a nonempty array');
  if (typeof transitionAction !== 'function') throw new TypeError('transitionAction is required for stochastic search');
  if (!MATERIAL_STATE_INTRINSICS.isInteger(maxPlies) || maxPlies < 1 || maxPlies > 16) throw new RangeError('maxPlies must be an integer in [1,16]');
  if (maxPlies > 1 && (typeof turnProvider !== 'function' || typeof advanceState !== 'function')) {
    throw new TypeError('multi-ply stochastic search requires turnProvider and advanceState callbacks');
  }
  if (!MATERIAL_STATE_INTRINSICS.isInteger(maxScenarios) || maxScenarios < 2 || maxScenarios > 100000) throw new RangeError('maxScenarios must be in [2,100000]');
  if (!MATERIAL_STATE_INTRINSICS.isInteger(minimumInfoSetScenarios) || minimumInfoSetScenarios < 2 || minimumInfoSetScenarios > maxScenarios) {
    throw new RangeError('minimumInfoSetScenarios must be in [2,maxScenarios]');
  }
  if (!['full_information', 'partial_observation'].includes(informationMode)) {
    throw new TypeError('informationMode must be explicitly set to full_information or partial_observation');
  }
  if (stateEvaluator != null && outcomeEvaluator != null) {
    throw new TypeError('use either legacy stateEvaluator or public outcomeEvaluator, not both');
  }
  if (outcomeEvaluator != null) validateObservableOutcomeEvaluator(outcomeEvaluator);
  if (valueContextProvider != null && typeof valueContextProvider !== 'function') throw new TypeError('valueContextProvider must be a function');
  if (publicHistoryBranchProjector != null && typeof publicHistoryBranchProjector !== 'function') throw new TypeError('publicHistoryBranchProjector must be a function');
  if (observationKeyProvider != null && typeof observationKeyProvider !== 'function') throw new TypeError('observationKeyProvider must be a function');
  if (informationMode === 'partial_observation' && typeof observationKeyProvider !== 'function') {
    throw new TypeError('partial_observation mode requires observationKeyProvider');
  }
  if (informationMode === 'full_information' && observationKeyProvider != null) {
    throw new TypeError('full_information mode must not supply an observationKeyProvider; use partial_observation instead');
  }
  if (decisionModeProvider != null && typeof decisionModeProvider !== 'function') throw new TypeError('decisionModeProvider must be a function');
  if (policyActionProvider != null && typeof policyActionProvider !== 'function') throw new TypeError('policyActionProvider must be a function');
  if (!MATERIAL_STATE_INTRINSICS.isInteger(nodeBudget) || nodeBudget < 1) throw new RangeError('nodeBudget must be a positive integer');
  if (!MATERIAL_STATE_INTRINSICS.isInteger(randomSeed)) throw new TypeError('randomSeed must be an integer');
  if (!MATERIAL_STATE_INTRINSICS.isInteger(yieldEvery) || yieldEvery < 1) throw new RangeError('yieldEvery must be a positive integer');
  if (typeof yieldControl !== 'function') throw new TypeError('yieldControl must be a function');

  const actions = legalActions.map(action => normalizeAction(action, actorId));
  const unresolvedActions = actions.filter(action => action.outcomeStatus === 'unresolved');
  if (unresolvedActions.length) {
    const error = new Error('stochastic search cannot rank candidates with unresolved action outcomes');
    error.code = 'STRATEGY_ACTION_OUTCOME_UNRESOLVED';
    error.unresolvedSkillNames = [...new Set(unresolvedActions.map(action => action.skill.name))];
    throw error;
  }
  const perspectiveSide = String(actor.side);
  const rootValueContext = resolvePublicValueContext(valueContextProvider, roster, {
    stage: 'stochastic_root_before_action', ply: 0, activeActorId: actorId,
    legalActionCount: actions.length, legalActions: actions, perspectiveSide
  });
  const rootBranchHistoryState = createBranchPublicHistoryState(rootValueContext);
  const branchHistoryStats = { projected: 0, invalidated: 0, unavailable: 0 };
  const candidates = actions.map((action, index) => ({ index, action, samples: [], nodes: 0, continuationDecisions: [] }));
  const scenarioIndices = Array.from({ length: maxScenarios }, (_, index) => index);
  // Scheduler state is initialized once from the pre-root-action state and then
  // cloned into every paired scenario/candidate branch. This is essential for
  // cycle-frozen eligibility: a root Revive must not retroactively add its
  // target to the already-open turn cycle.
  const initialSchedulerState = (maxPlies > 1 && typeof turnProvider === 'function'
      && typeof turnProvider.initializeState === 'function')
    ? turnProvider.initializeState(cloneCombatantRoster(roster), {
      rootActorId: String(actorId), currentTurnActorId: String(actorId),
      state: structuredClone(state), perspectiveSide
    })
    : null;
  let nodesUsed = 0;
  let transitionsSinceYield = 0;
  let yieldCount = 0;
  let informationSets = 0;
  let minimumObservedInfoSet = Infinity;

  async function cooperativeYield() {
    transitionsSinceYield += 1;
    if (transitionsSinceYield >= yieldEvery) {
      transitionsSinceYield = 0;
      yieldCount += 1;
      await yieldControl();
    }
  }

  async function applyAction(currentRoster, action, scenario, ply, lastAction) {
    nodesUsed += 1;
    if (nodesUsed > nodeBudget) {
      const error = new Error(`stochastic strategic search exceeded node budget ${nodeBudget}`);
      error.code = 'STRATEGY_NODE_BUDGET_EXCEEDED';
      throw error;
    }
    const actorKey = String(action.actorId);
    const scenarioStream = new RandomStream(scenarioSeed(randomSeed >>> 0, scenario));
    const rng = scenarioStream.fork(`action:${ply}:${actorKey}`);
    const eventKey = `paired-scenario:${scenario}:ply:${ply}:actor:${actorKey}`;
    const output = transitionAction(cloneCombatantRoster(currentRoster), structuredClone(action), {
      rng, eventKey, scenarioIndex: scenario, ply,
      lastAction: lastAction ? structuredClone(lastAction) : null
    });
    const normalized = normalizeTransitionOutput(output, `transitionAction for ${action.skill.name}`);
    rejectUnresolvedMechanics(normalized.uncertainty, `transitionAction for ${action.skill.name}`);
    const afterState = validateScheduledState(currentRoster, normalized.afterState, action);
    await cooperativeYield();
    return { afterState, events: normalized.events };
  }

  async function advance(currentRoster, action, resolved, scenario, ply, schedulerState = null) {
    const scenarioStream = new RandomStream(scenarioSeed(randomSeed >>> 0, scenario));
    const rng = scenarioStream.fork(`advance:${ply}:${String(action.actorId)}`);
    const output = advanceState(cloneCombatantRoster(currentRoster), {
      action: structuredClone(action),
      resolution: { events: resolved.events },
      schedulerState: schedulerState == null ? null : structuredClone(schedulerState),
      scenarioIndex: scenario, ply, nextPly: ply + 1,
      rng, eventKey: `paired-scenario:${scenario}:advance:${ply}:${String(action.actorId)}`
    });
    const normalized = normalizeTransitionOutput(output, 'advanceState');
    rejectUnresolvedMechanics(normalized.uncertainty, 'advanceState');
    const afterState = validateScheduledState(currentRoster, normalized.afterState, { skill: { name: 'stochastic scheduler transition' } });
    return { afterState, events: normalized.events };
  }

  async function evaluateDecisionBatch(entries, remainingPlies, ply, decisionTrace) {
    const results = new Map();
    const groups = new Map();

    for (const entry of entries) {
      if (hasTerminalSideOutcome(entry.roster) || remainingPlies <= 0) {
        results.set(entry.scenarioIndex, scoreRoster(entry.roster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
          resolveBranchValueContext(valueContextProvider, entry.roster, { stage: 'stochastic_leaf', ply, remainingPlies, lastAction: entry.lastAction, schedulerState: entry.schedulerState, scenarioIndex: entry.scenarioIndex, perspectiveSide }, entry.branchHistoryState)).score);
        continue;
      }
      const turn = turnProvider(cloneCombatantRoster(entry.roster), {
        ply, remainingPlies,
        lastAction: entry.lastAction ? structuredClone(entry.lastAction) : null,
        schedulerState: entry.schedulerState == null ? null : structuredClone(entry.schedulerState),
        publicHistoryKey: entry.historyKey,
        branchPublicHistoryContext: entry.branchHistoryState?.context == null ? null : structuredClone(entry.branchHistoryState.context),
        branchHistoryStatus: entry.branchHistoryState?.status ?? 'not_tracked'
      });
      if (!turn || typeof turn !== 'object') throw new TypeError('turnProvider must return { actorId, legalActions }, optionally preparedState, or { done: true }');
      let workingRoster = entry.roster;
      const workingSchedulerState = turn.schedulerState == null
        ? entry.schedulerState : structuredClone(turn.schedulerState);
      if (turn.preparedState != null) {
        if (!MATERIAL_STATE_INTRINSICS.isArray(turn.preparedState)) throw new TypeError('turnProvider.preparedState must be a roster array');
        workingRoster = validateScheduledState(entry.roster, turn.preparedState, { skill: { name: 'turn preparation' } });
      }
      if (turn.done === true) {
        results.set(entry.scenarioIndex, scoreRoster(workingRoster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
          resolveBranchValueContext(valueContextProvider, workingRoster, { stage: 'stochastic_done', ply, remainingPlies, lastAction: entry.lastAction, schedulerState: workingSchedulerState, scenarioIndex: entry.scenarioIndex, perspectiveSide }, entry.branchHistoryState)).score);
        continue;
      }
      const nextActorId = idKey(turn.actorId);
      const nextActor = findUnit(workingRoster, nextActorId, 'scheduled actor');
      if (!nextActor.alive || nextActor.hp <= 0) throw new RangeError(`turnProvider selected nonliving actor ${nextActorId}`);
      if (!MATERIAL_STATE_INTRINSICS.isArray(turn.legalActions) || turn.legalActions.length === 0) {
        const error = new Error(`turnProvider supplied no legal actions for ${nextActorId}; forced-pass/skip handling belongs in the scheduler`);
        error.code = 'SCHEDULED_TURN_HAS_NO_ACTIONS';
        throw error;
      }
      const nextActions = turn.legalActions.map(action => normalizeAction(action, nextActorId));
      const rawTurnObservation = {
        events: turn.events ?? null,
        skippedActorIds: turn.skippedActorIds ?? []
      };
      const partialObservation = informationMode === 'partial_observation';
      const turnObservation = partialObservation
        ? projectPartialTurnObservation(rawTurnObservation, workingRoster)
        : rawTurnObservation;
      const actionViews = partialObservation
        ? nextActions.map((action, index) => projectPartialAction(action, index, workingRoster))
        : nextActions;
      // Build the acting player's information view before asking for decision
      // mode or policy choice. The environment keeps the full hidden state for
      // outcome simulation; policies receive only the caller's observation
      // projection, public event projection and actor-visible legal-action view.
      const observation = observationKeyProvider
        ? observationKeyProvider({
          roster: structuredClone(workingRoster), actorId: nextActorId,
          legalActions: structuredClone(nextActions), publicHistoryKey: entry.historyKey,
          turnObservation: structuredClone(turnObservation)
        })
        : workingRoster;
      if (partialObservation) assertSafePartialObservation(observation);
      const actorRef = partialObservation ? structuralUnitRef(workingRoster, nextActorId) : nextActorId;
      const isRootActor = nextActorId === String(actorId);
      const decisionMode = decisionModeProvider
        ? decisionModeProvider({
          observation: structuredClone(observation),
          ...(partialObservation ? { actorRef, isRootActor } : { actorId: nextActorId }),
          side: String(nextActor.side), perspectiveSide,
          legalActions: structuredClone(actionViews), publicHistoryKey: entry.historyKey,
          turnObservation: structuredClone(turnObservation)
        })
        : (String(nextActor.side) === perspectiveSide ? 'maximize' : 'minimize');
      if (!['maximize', 'minimize', 'policy'].includes(decisionMode)) {
        throw new TypeError(`decisionModeProvider returned unsupported mode ${String(decisionMode)} for actor ${nextActorId}`);
      }
      if (decisionMode === 'policy' && typeof policyActionProvider !== 'function') {
        throw new TypeError(`actor ${nextActorId} uses policy mode but policyActionProvider was not supplied`);
      }
      const informationKey = partialObservation
        ? stableSerialize({
          observation,
          publicHistoryKey: entry.historyKey,
          legalActions: actionViews,
          decisionMode,
          turnObservation
        })
        : stableSerialize({
          observation,
          history: entry.historyKey,
          actorId: nextActorId,
          legalActions: nextActions,
          decisionMode,
          turnObservation
        });
      if (!groups.has(informationKey)) {
        groups.set(informationKey, {
          actorId: nextActorId,
          actorRef,
          isRootActor,
          actorSide: String(nextActor.side),
          actions: nextActions,
          actionViews,
          partialObservation,
          decisionMode,
          observation: structuredClone(observation),
          turnObservation,
          entries: []
        });
      }
      groups.get(informationKey).entries.push({
        ...entry, roster: workingRoster, actorId: nextActorId,
        actions: nextActions,
        schedulerState: workingSchedulerState
      });
    }

    for (const [informationKey, group] of groups) {
      const sampleCount = group.entries.length;
      informationSets += 1;
      minimumObservedInfoSet = MATERIAL_STATE_INTRINSICS.min(minimumObservedInfoSet, sampleCount);
      if (sampleCount < minimumInfoSetScenarios) {
        const error = new Error(`information set at ply ${ply} has ${sampleCount} paired scenarios; requires ${minimumInfoSetScenarios} to avoid future-luck clairvoyance`);
        error.code = 'STRATEGY_INFOSET_SAMPLE_SHORTAGE';
        error.actorId = group.actorId;
        error.ply = ply;
        error.sampleCount = sampleCount;
        error.requiredSamples = minimumInfoSetScenarios;
        throw error;
      }

      const maximize = group.decisionMode === 'maximize';
      let bestExpected = maximize ? -Infinity : Infinity;
      let bestScenarioValues = null;
      let bestAction = null;
      let bestCandidateIndex = null;
      const candidateValues = [];
      let candidateIndices = group.actions.map((_, index) => index);
      if (group.decisionMode === 'policy') {
        const selected = policyActionProvider({
          // In partial-observation mode, no participant ID or sampled hidden
          // action object is exposed. A structural candidate handle is mapped
          // back to each scenario's private native action only after selection.
          observation: structuredClone(group.observation),
          ...(group.partialObservation ? { actorRef: group.actorRef, isRootActor: group.isRootActor }
            : { actorId: group.actorId }),
          side: group.actorSide, perspectiveSide,
          legalActions: structuredClone(group.actionViews),
          publicHistoryKey: group.entries[0].historyKey,
          turnObservation: structuredClone(group.turnObservation)
        });
        let selectedIndex = -1;
        if (group.partialObservation) {
          const handle = typeof selected === 'string' ? selected
            : (selected && typeof selected === 'object' ? selected.handle : null);
          const match = typeof handle === 'string' ? /^candidate:(\d+)$/.exec(handle) : null;
          selectedIndex = match ? Number(match[1]) : -1;
        } else {
          const selectedAction = typeof selected === 'string' || typeof selected === 'number'
            ? group.actions.find(action => String(action.actionId ?? action.id ?? '') === String(selected))
            : group.actions.find(action => stableSerialize(actionLineItem(action))
              === stableSerialize(actionLineItem(normalizeAction(selected, group.actorId))));
          selectedIndex = group.actions.indexOf(selectedAction);
        }
        if (!MATERIAL_STATE_INTRINSICS.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= group.actions.length) {
          throw new RangeError(`policyActionProvider selected an action not present in legalActions for ${group.actorRef ?? group.actorId}`);
        }
        candidateIndices = [selectedIndex];
      }

      for (const candidateIndex of candidateIndices) {
        const representativeAction = group.actions[candidateIndex];
        const childEntries = [];
        const scenarioActions = [];
        for (const entry of group.entries) {
          // The information-set key compares structural action views, not raw
          // IDs. Use the matching scenario-local action so different internal
          // participant IDs cannot cause the first scenario's action to be
          // applied to another scenario's roster.
          const action = entry.actions?.[candidateIndex] ?? representativeAction;
          scenarioActions.push(action);
          const resolved = await applyAction(entry.roster, action, entry.scenarioIndex, ply, entry.lastAction);
          const advanced = await advance(
            resolved.afterState, action, resolved, entry.scenarioIndex, ply, entry.schedulerState
          );
          const nextHistory = group.partialObservation
            ? stableSerialize({
              previous: entry.historyKey,
              turn: group.turnObservation,
              action: projectPartialAction(action, candidateIndex, entry.roster),
              actionEvents: projectPartialEvents(resolved.events, advanced.afterState),
              advanceEvents: projectPartialEvents(advanced.events, advanced.afterState)
            })
            : stableSerialize({
              previous: entry.historyKey,
              turn: group.turnObservation,
              action: actionLineItem(action),
              actionEvents: resolved.events,
              advanceEvents: advanced.events
            });
          const nextBranchHistoryState = advanceBranchPublicHistoryState(entry.branchHistoryState,
            publicHistoryBranchProjector, branchHistoryTransition({
              stage: 'stochastic_branch_transition', beforeState: entry.roster,
              afterState: advanced.afterState, action, resolved,
              schedulerEvents: advanced.events, scenarioIndex: entry.scenarioIndex, ply
            }));
          if (nextBranchHistoryState.status === 'branch_history_projected') branchHistoryStats.projected += 1;
          else if (nextBranchHistoryState.status === 'invalidated_no_branch_projector') branchHistoryStats.invalidated += 1;
          else if (nextBranchHistoryState.status === 'projector_declined_branch' || nextBranchHistoryState.status === 'no_history_available' || nextBranchHistoryState.status === 'history_continuity_lost') branchHistoryStats.unavailable += 1;
          childEntries.push({
            scenarioIndex: entry.scenarioIndex,
            roster: advanced.afterState,
            lastAction: actionLineItem(action),
            schedulerState: entry.schedulerState == null ? null : structuredClone(entry.schedulerState),
            historyKey: nextHistory,
            branchHistoryState: nextBranchHistoryState
          });
        }
        const childValues = await evaluateDecisionBatch(childEntries, remainingPlies - 1, ply + 1, decisionTrace);
        const values = group.entries.map(entry => childValues.get(entry.scenarioIndex));
        const expected = values.reduce((sum, value) => sum + finite(value, 'continuation utility'), 0) / values.length;
        candidateValues.push({
          action: group.partialObservation
            ? projectPartialAction(representativeAction, candidateIndex, group.entries[0].roster)
            : actionLineItem(representativeAction),
          expectedUtility: expected
        });
        if (bestScenarioValues == null || (maximize ? expected > bestExpected : expected < bestExpected)) {
          bestExpected = expected;
          bestScenarioValues = values;
          bestAction = representativeAction;
          bestCandidateIndex = candidateIndex;
        }
      }

      decisionTrace.push({
        ply,
        ...(group.partialObservation ? { actorRef: group.actorRef } : { actorId: group.actorId }),
        side: group.actorSide, decisionMode: group.decisionMode,
        scenarioCount: sampleCount,
        chosenAction: group.partialObservation
          ? projectPartialAction(bestAction, bestCandidateIndex, group.entries[0].roster)
          : actionLineItem(bestAction),
        candidateValues,
        informationKey
      });
      group.entries.forEach((entry, index) => results.set(entry.scenarioIndex, bestScenarioValues[index]));
    }

    return results;
  }

  async function evaluateCandidateBatch(candidate) {
    const entries = [];
    const leafValues = new Map();
    const decisionTrace = [];
    for (const scenario of scenarioIndices) {
      const resolved = await applyAction(roster, candidate.action, scenario, 0, null);
      const branchSchedulerState = initialSchedulerState == null
        ? null : structuredClone(initialSchedulerState);
      if (maxPlies === 1 || hasTerminalSideOutcome(resolved.afterState)) {
        const branchHistoryState = advanceBranchPublicHistoryState(rootBranchHistoryState,
          publicHistoryBranchProjector, branchHistoryTransition({
            stage: 'stochastic_root_action', beforeState: roster, afterState: resolved.afterState,
            action: candidate.action, resolved, schedulerEvents: [], scenarioIndex: scenario, ply: 0
          }));
        if (branchHistoryState.status === 'branch_history_projected') branchHistoryStats.projected += 1;
        else if (branchHistoryState.status === 'invalidated_no_branch_projector') branchHistoryStats.invalidated += 1;
        else if (branchHistoryState.status === 'projector_declined_branch' || branchHistoryState.status === 'no_history_available' || branchHistoryState.status === 'history_continuity_lost') branchHistoryStats.unavailable += 1;
        leafValues.set(scenario, scoreRoster(resolved.afterState, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
          resolveBranchValueContext(valueContextProvider, resolved.afterState, { stage: 'stochastic_root_after_action', ply: 1, lastAction: actionLineItem(candidate.action), scenarioIndex: scenario, perspectiveSide }, branchHistoryState)).score);
      } else {
        const advanced = await advance(
          resolved.afterState, candidate.action, resolved, scenario, 0, branchSchedulerState
        );
        const branchHistoryState = advanceBranchPublicHistoryState(rootBranchHistoryState,
          publicHistoryBranchProjector, branchHistoryTransition({
            stage: 'stochastic_root_action_and_scheduler', beforeState: roster,
            afterState: advanced.afterState, action: candidate.action, resolved,
            schedulerEvents: advanced.events, scenarioIndex: scenario, ply: 0
          }));
        if (branchHistoryState.status === 'branch_history_projected') branchHistoryStats.projected += 1;
        else if (branchHistoryState.status === 'invalidated_no_branch_projector') branchHistoryStats.invalidated += 1;
        else if (branchHistoryState.status === 'projector_declined_branch' || branchHistoryState.status === 'no_history_available' || branchHistoryState.status === 'history_continuity_lost') branchHistoryStats.unavailable += 1;
        entries.push({
          scenarioIndex: scenario,
          roster: advanced.afterState,
          lastAction: actionLineItem(candidate.action),
          schedulerState: branchSchedulerState,
          branchHistoryState,
          historyKey: informationMode === 'partial_observation'
            ? stableSerialize({
              rootAction: projectPartialAction(candidate.action, candidate.index, roster),
              actionEvents: projectPartialEvents(resolved.events, advanced.afterState),
              advanceEvents: projectPartialEvents(advanced.events, advanced.afterState)
            })
            : stableSerialize({
              rootAction: actionLineItem(candidate.action),
              actionEvents: resolved.events,
              advanceEvents: advanced.events
            })
        });
      }
    }
    const continuationValues = entries.length
      ? await evaluateDecisionBatch(entries, maxPlies - 1, 1, decisionTrace)
      : new Map();
    const values = scenarioIndices.map(scenario => {
      const value = leafValues.has(scenario) ? leafValues.get(scenario) : continuationValues.get(scenario);
      return finite(value, `scenario utility for ${candidate.action.skill.name}`);
    });
    return { values, decisionTrace };
  }

  // Fixed, paired scenario suite: every root action sees the exact same draws.
  // A later adaptive extension must use independent policy-selection and
  // evaluation scenarios; re-optimizing continuation actions on each small
  // batch would leak sample luck into the policy itself.
  for (const candidate of candidates) {
    const beforeNodes = nodesUsed;
    const evaluated = await evaluateCandidateBatch(candidate);
    candidate.samples = evaluated.values;
    candidate.nodes = nodesUsed - beforeNodes;
    candidate.continuationDecisions = evaluated.decisionTrace;
  }

  const mean = candidate => candidate.samples.reduce((sum, value) => sum + value, 0) / candidate.samples.length;
  const chosen = candidates.reduce((best, item) => mean(item) > mean(best) ? item : best, candidates[0]);
  const ranked = materialArraySort(copyMaterialArray(candidates), (a, b) => mean(b) - mean(a));
  const reports = ranked.map(candidate => {
    const values = candidate.samples;
    const average = mean(candidate);
    const variance = values.length > 1
      ? values.reduce((sum, value) => sum + ((value - average) ** 2), 0) / (values.length - 1)
      : 0;
    const sd = Math.sqrt(variance);
    return {
      action: actionLineItem(candidate.action),
      expectedUtility: average,
      standardDeviation: sd,
      standardError: sd / Math.sqrt(values.length),
      scenarios: values.length,
      nodes: candidate.nodes,
      pairedVsChosen: candidate === chosen ? { count: values.length, mean: 0, standardError: 0, upper95: 0 }
        : pairedDifference(values, chosen.samples)
    };
  });

  return {
    task: 'strategic_move_selection',
    modelVersion: 'strategic_move_policy_v6_observation_safe_nonanticipating_search',
    scope: 'paired_nonanticipating_stochastic_multi_ply_search',
    perspective: { actorId, side: actor.side },
    search: {
      status: 'completed', mode: 'information_set_sampled_expectiminimax_with_common_random_numbers',
      maxPlies, scenariosBudget: maxScenarios, scenariosCompleted: maxScenarios,
      minimumInfoSetScenarios, minimumObservedInfoSetScenarios: MATERIAL_STATE_INTRINSICS.isFinite(minimumObservedInfoSet) ? minimumObservedInfoSet : null,
      informationSets, nodesUsed, nodeBudget, yieldCount,
      adaptiveAllocation: 'fixed paired scenario suite; adaptive continuation fitting deferred until independent policy/evaluation samples are implemented',
      randomization: 'common random numbers by scenario, ply and actor; future decisions share one action per observable state/history information set',
      informationModel: informationMode === 'partial_observation'
        ? 'caller_supplied_observation_projection' : 'explicit_full_information_opt_in',
      actorModels: decisionModeProvider ? 'caller_supplied_maximize_minimize_or_policy' : 'same_side_cooperative_opponent_adversarial',
      nonAnticipation: 'future random draws are not exposed to a decision node before action selection'
    },
    evaluator: describeEvaluator(stateEvaluator, outcomeEvaluator).name,
    evaluatorQualification: describeEvaluator(stateEvaluator, outcomeEvaluator).qualification,
    evaluatorModel: describeEvaluator(stateEvaluator, outcomeEvaluator),
    valueContext: valueContextProvider ? 'caller_supplied_public_turn_context' : 'not_supplied',
    publicHistoryBranching: {
      rootHistorySupplied: rootBranchHistoryState.rootHistorySupplied,
      projectorSupplied: publicHistoryBranchProjector != null,
      projectedTransitions: branchHistoryStats.projected,
      invalidatedTransitions: branchHistoryStats.invalidated,
      unavailableTransitions: branchHistoryStats.unavailable,
      rule: 'a supplied root history is never reused after a simulated transition; it must be reprojected per branch or becomes unavailable'
    },
    rankedActions: reports,
    chosenAction: chosen.action,
    chosenScore: mean(chosen),
    continuationPolicy: chosen.continuationDecisions.map(({ informationKey, ...decision }) => decision),
    chosenDecisionBasis: 'paired_nonanticipating_stochastic_multi_ply_expectiminimax'
  };
}

/**
 * Search a continuation from one already-resolved root action. The caller
 * supplies the authoritative turn/legal-action provider and the exact
 * between-action scheduler. No initiative, status tick, expiry, or pass rule
 * is inferred by this module.
 */
function searchScheduledContinuation({
  rootRoster,
  rootAction,
  rootResolved,
  perspectiveSide,
  actionResolvers,
  weights,
  stateEvaluator,
  outcomeEvaluator,
  valueContextProvider,
  rootValueContext,
  publicHistoryBranchProjector,
  turnProvider,
  advanceState,
  maxPlies,
  budget,
  aegisOverkillPolicy = null
}) {
  const startNodes = budget.nodes;
  const rootLine = [actionLineItem(rootAction)];

  function advance(roster, action, resolved, ply, schedulerState = null) {
    const schedulerInput = cloneCombatantRoster(roster);
    const schedulerOutput = advanceState(schedulerInput, {
      action: structuredClone(action),
      schedulerState: schedulerState == null ? null : structuredClone(schedulerState),
      resolution: {
        kind: resolved.kind,
        result: resolved.preview?.result ? structuredClone(resolved.preview.result) : null,
        resolverOutput: resolved.resolverOutput ? structuredClone(resolved.resolverOutput) : null
      },
      ply,
      nextPly: ply + 1
    });
    const after = MATERIAL_STATE_INTRINSICS.isArray(schedulerOutput) ? schedulerOutput : schedulerOutput?.afterState;
    if (!MATERIAL_STATE_INTRINSICS.isArray(after)) {
      throw new TypeError('advanceState must return a combatant roster or { afterState: roster }');
    }
    return {
      afterState: validateScheduledState(roster, after, action),
      events: MATERIAL_STATE_INTRINSICS.isArray(schedulerOutput) ? [] : structuredClone(schedulerOutput?.events ?? [])
    };
  }

  function branchValueContext(roster, metadata, branchHistoryState) {
    return resolveBranchValueContext(valueContextProvider, roster, metadata, branchHistoryState);
  }

  function recurse(currentRoster, remainingPlies, ply, alpha, beta, line, lastAction, schedulerState, branchHistoryState) {
    if (hasTerminalSideOutcome(currentRoster) || remainingPlies <= 0) {
      const currentEval = scoreRoster(currentRoster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
        branchValueContext(currentRoster, { stage: 'scheduled_leaf', ply, remainingPlies, lastAction, schedulerState, perspectiveSide }, branchHistoryState));
      return { score: currentEval.score, line, leaves: 1, cutoffs: 0 };
    }

    const turn = turnProvider(cloneCombatantRoster(currentRoster), {
      ply,
      remainingPlies,
      lastAction: lastAction ? structuredClone(lastAction) : null,
      schedulerState: schedulerState == null ? null : structuredClone(schedulerState)
    });
    if (!turn || typeof turn !== 'object') throw new TypeError('turnProvider must return { actorId, legalActions }, optionally preparedState, or { done: true }');
    const done = readMaterialOwnValue(turn, 'done') === true;
    const turnActorId = readMaterialOwnValue(turn, 'actorId');
    const suppliedSchedulerState = readMaterialOwnValue(turn, 'schedulerState');
    const suppliedPreparedState = readMaterialOwnValue(turn, 'preparedState');
    const suppliedLegalActions = readMaterialOwnValue(turn, 'legalActions');
    const turnActions = suppliedLegalActions == null ? null
      : snapshotMaterialArray(suppliedLegalActions, 'turnProvider.legalActions', {
        maximumLength: 10000
      });
    let workingRoster = currentRoster;
    const workingSchedulerState = suppliedSchedulerState == null
      ? schedulerState : structuredClone(suppliedSchedulerState);
    if (suppliedPreparedState != null) {
      if (!MATERIAL_STATE_INTRINSICS.isArray(suppliedPreparedState)) throw new TypeError('turnProvider.preparedState must be a roster array');
      workingRoster = validateScheduledState(currentRoster, suppliedPreparedState, { skill: { name: 'turn preparation' } });
    }
    const currentEval = scoreRoster(workingRoster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
      branchValueContext(workingRoster, {
        stage: 'scheduled_decision', ply, remainingPlies, lastAction,
        schedulerState: workingSchedulerState,
        activeActorId: turnActorId ?? null,
        legalActionCount: turnActions == null ? null : turnActions.length,
        legalActions: turnActions,
        perspectiveSide
      }, branchHistoryState));
    if (done) return { score: currentEval.score, line, leaves: 1, cutoffs: 0 };

    const actorId = idKey(turnActorId);
    const actor = findUnit(workingRoster, actorId, 'scheduled actor');
    assertMaterialActorAlive(actor, actorId, 'turnProvider selected nonliving actor');
    if (turnActions == null || turnActions.length === 0) {
      const error = new Error(`turnProvider supplied no legal actions for ${actorId}; forced-pass/skip handling belongs in the scheduler`);
      error.code = 'SCHEDULED_TURN_HAS_NO_ACTIONS';
      throw error;
    }

    const actions = materialArrayMap(turnActions, action => normalizeAction(action, actorId));
    const maximize = String(actor.side) === String(perspectiveSide);
    let bestScore = maximize ? -Infinity : Infinity;
    let bestLine = line;
    let leaves = 0;
    let cutoffs = 0;

    for (let actionIndex = 0; actionIndex < actions.length; actionIndex += 1) {
      const action = actions[actionIndex];
      budget.nodes += 1;
      if (budget.nodes > budget.limit) {
        const error = new Error(`scheduled strategic search exceeded node budget ${budget.limit}`);
        error.code = 'STRATEGY_NODE_BUDGET_EXCEEDED';
        throw error;
      }
      const resolved = resolveDeterministicAction(workingRoster, action, actionResolvers, ply, aegisOverkillPolicy);
      assertDeterministicProcOutcomesResolved(resolved, 'scheduled search action ' + action.skill.name);
      const advanced = advance(resolved.afterState, action, resolved, ply, workingSchedulerState);
      const nextHistoryState = advanceBranchPublicHistoryState(branchHistoryState,
        publicHistoryBranchProjector, branchHistoryTransition({
          stage: 'scheduled_branch_transition', beforeState: workingRoster,
          afterState: advanced.afterState, action, resolved, schedulerEvents: advanced.events, ply
        }));
      const nextLine = copyMaterialArray(line);
      appendMaterialArrayValue(nextLine, actionLineItem(action));
      const child = recurse(advanced.afterState, remainingPlies - 1, ply + 1, alpha, beta,
        nextLine, actionLineItem(action), workingSchedulerState, nextHistoryState);
      leaves += child.leaves;
      cutoffs += child.cutoffs;

      if ((maximize && child.score > bestScore) || (!maximize && child.score < bestScore)) {
        bestScore = child.score;
        bestLine = child.line;
      }
      if (maximize) alpha = MATERIAL_STATE_INTRINSICS.max(alpha, bestScore);
      else beta = MATERIAL_STATE_INTRINSICS.min(beta, bestScore);
      if (beta <= alpha) {
        cutoffs += 1;
        break;
      }
    }
    return { score: bestScore, line: bestLine, leaves, cutoffs };
  }

  // The root action itself is ply zero. Only advance the scheduler when a
  // later decision is inside the requested horizon; one-ply evaluation ends
  // immediately after the resolved root action.
  const initialSchedulerState = maxPlies > 1 && typeof turnProvider.initializeState === 'function'
    ? turnProvider.initializeState(cloneCombatantRoster(rootRoster), {
      rootActorId: String(rootAction.actorId), currentTurnActorId: String(rootAction.actorId),
      state: { combatants: cloneCombatantRoster(rootRoster) }, perspectiveSide
    })
    : null;
  const rootAdvanced = maxPlies === 1 ? null : advance(rootResolved.afterState, rootAction, rootResolved, 0, initialSchedulerState);
  const rootHistoryState = advanceBranchPublicHistoryState(createBranchPublicHistoryState(rootValueContext),
    publicHistoryBranchProjector, branchHistoryTransition({
      stage: 'scheduled_root_transition', beforeState: rootRoster,
      afterState: rootAdvanced?.afterState ?? rootResolved.afterState, action: rootAction,
      resolved: rootResolved, schedulerEvents: rootAdvanced?.events ?? [], ply: 0
    }));
  const continuation = maxPlies === 1
    ? { score: scoreRoster(rootResolved.afterState, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
        resolveBranchValueContext(valueContextProvider, rootResolved.afterState,
          { stage: 'scheduled_root_after_action', ply: 1, lastAction: rootLine[0], perspectiveSide }, rootHistoryState)).score,
        line: rootLine, leaves: 1, cutoffs: 0 }
    : recurse(rootAdvanced.afterState,
      maxPlies - 1, 1, -Infinity, Infinity, rootLine, rootLine[0], initialSchedulerState, rootHistoryState);
  return {
    ...continuation,
    nodes: budget.nodes - startNodes,
    totalNodes: budget.nodes,
    depth: maxPlies,
    status: 'deterministic_minimax_with_caller_scheduler'
  };
}

function searchReplies({ rootRoster, rootAction, rootResolved, perspectiveSide, replyActorIds, legalActionsProvider, actionResolvers, weights, stateEvaluator, outcomeEvaluator, valueContextProvider, rootValueContext, publicHistoryBranchProjector, nodeBudget, aegisOverkillPolicy = null }) {
  let nodes = 0;
  function recurse(currentRoster, ply, alpha, beta, line, branchHistoryState) {
    const currentActorId = replyActorIds[ply] ?? null;
    const currentEval = scoreRoster(currentRoster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
      resolveBranchValueContext(valueContextProvider, currentRoster, { stage: 'reply_search_node', ply, activeActorId: currentActorId, perspectiveSide }, branchHistoryState));
    if (hasTerminalSideOutcome(currentRoster) || ply >= replyActorIds.length) return { score: currentEval.score, line, nodes };
    const actorId = replyActorIds[ply];
    const actor = findUnit(currentRoster, actorId, 'reply actor');
    if (!isMaterialUnitAlive(actor)) return recurse(currentRoster, ply + 1, alpha, beta, line, branchHistoryState);
    const rawActions = legalActionsProvider(structuredClone(currentRoster), actorId, ply);
    const actionSnapshot = snapshotMaterialArray(rawActions, 'legalActionsProvider result', {
      maximumLength: 10000
    });
    const actions = materialArrayMap(actionSnapshot, action => normalizeAction(action, actorId));
    if (!actions.length) return recurse(currentRoster, ply + 1, alpha, beta, line, branchHistoryState);
    const maximize = String(actor.side) === String(perspectiveSide);
    let bestScore = maximize ? -Infinity : Infinity;
    let bestLine = line;
    for (let replyIndex = 0; replyIndex < actions.length; replyIndex += 1) {
      const reply = actions[replyIndex];
      nodes += 1;
      if (nodes > nodeBudget) {
        const error = new Error(`strategic search exceeded node budget ${nodeBudget}`);
        error.code = 'STRATEGY_NODE_BUDGET_EXCEEDED';
        throw error;
      }
      const resolved = resolveDeterministicAction(currentRoster, reply, actionResolvers, ply, aegisOverkillPolicy);
      assertDeterministicProcOutcomesResolved(resolved, 'reply search action ' + reply.skill.name);
      const nextHistoryState = advanceBranchPublicHistoryState(branchHistoryState,
        publicHistoryBranchProjector, branchHistoryTransition({
          stage: 'reply_branch_transition', beforeState: currentRoster,
          afterState: resolved.afterState, action: reply, resolved, schedulerEvents: [], ply
        }));
      const nextLine = copyMaterialArray(line);
      appendMaterialArrayValue(nextLine, {
        actorId: reply.actorId,
        targetId: reply.targetId,
        skill: reply.skill.name,
        kind: reply.skill.kind
      });
      const child = recurse(resolved.afterState, ply + 1, alpha, beta, nextLine, nextHistoryState);
      if ((maximize && child.score > bestScore) || (!maximize && child.score < bestScore)) {
        bestScore = child.score;
        bestLine = child.line;
      }
      if (maximize) alpha = MATERIAL_STATE_INTRINSICS.max(alpha, bestScore);
      else beta = MATERIAL_STATE_INTRINSICS.min(beta, bestScore);
      if (beta <= alpha) break;
    }
    return { score: bestScore, line: bestLine, nodes };
  }
  const rootHistoryState = advanceBranchPublicHistoryState(createBranchPublicHistoryState(rootValueContext),
    publicHistoryBranchProjector, branchHistoryTransition({
      stage: 'reply_search_root_action', beforeState: rootRoster, afterState: rootResolved.afterState,
      action: rootAction, resolved: rootResolved, schedulerEvents: [], ply: 0
    }));
  const result = recurse(rootResolved.afterState, 0, -Infinity, Infinity, [], rootHistoryState);
  return { ...result, status: 'deterministic_reply_search', depth: replyActorIds.length };
}

/**
 * Rank caller-certified legal moves for one actor. Attack mechanics use the
 * shared deterministic kernel. Heal/revive/support kinds require injected,
 * independently validated action resolvers keyed by skill name or action kind.
 */
function resolveHypothesisAegisOverkillPolicy(hypothesisScenario) {
  return resolveTrustedHypothesisScenarioAegisOverkillPolicy(hypothesisScenario);
}
function resolveHypothesisTokenTransitionPolicy(hypothesisScenario) {
  return resolveTrustedHypothesisScenarioTokenTransitionPolicy(hypothesisScenario);
}
function chooseStrategicMove({
  state,
  actorId,
  legalActions,
  actionResolvers = {},
  weights = {},
  stateEvaluator = null,
  outcomeEvaluator = null,
  valueContextProvider = null,
  publicHistoryBranchProjector = null,
  luckSamples = 512,
  randomSeed = 20261105,
  replyActorIds = [],
  legalActionsProvider = null,
  turnProvider = null,
  advanceState = null,
  maxPlies = 4,
  nodeBudget = 2500,
  actionValueModel = null,
  actionFeatureProvider = null,
  hypothesisScenario = null
}) {
  const roster = normalizeRoster(state && state.combatants);
  const actor = findUnit(roster, actorId, 'actor');
  assertMaterialActorAlive(actor, actorId);
  if (!MATERIAL_STATE_INTRINSICS.isArray(legalActions) || legalActions.length === 0) throw new TypeError('legalActions must be a nonempty array');
  if (!actionResolvers || typeof actionResolvers !== 'object' || MATERIAL_STATE_INTRINSICS.isArray(actionResolvers)) throw new TypeError('actionResolvers must be an object');
  if (stateEvaluator != null && outcomeEvaluator != null) {
    throw new TypeError('use either legacy stateEvaluator or public outcomeEvaluator, not both');
  }
  if (valueContextProvider != null && typeof valueContextProvider !== 'function') throw new TypeError('valueContextProvider must be a function');
  if (publicHistoryBranchProjector != null && typeof publicHistoryBranchProjector !== 'function') throw new TypeError('publicHistoryBranchProjector must be a function');
  const evaluatorDescriptor = describeEvaluator(stateEvaluator, outcomeEvaluator);
  if (!MATERIAL_STATE_INTRINSICS.isArray(replyActorIds)) throw new TypeError('replyActorIds must be an array');
  if (replyActorIds.length && typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required for reply search');
  const scheduledSearchRequested = turnProvider != null || advanceState != null;
  if (scheduledSearchRequested && (typeof turnProvider !== 'function' || typeof advanceState !== 'function')) {
    throw new TypeError('scheduled search requires both turnProvider and advanceState callbacks');
  }
  if (scheduledSearchRequested && replyActorIds.length) throw new TypeError('use either replyActorIds or scheduled search, not both');
  if (scheduledSearchRequested && (!MATERIAL_STATE_INTRINSICS.isInteger(maxPlies) || maxPlies < 1 || maxPlies > 32)) {
    throw new RangeError('maxPlies must be an integer in [1,32]');
  }
  if (!MATERIAL_STATE_INTRINSICS.isInteger(luckSamples) || luckSamples < 0 || luckSamples > 10000) throw new RangeError('luckSamples must be an integer in [0,10000]');
  if (!MATERIAL_STATE_INTRINSICS.isInteger(nodeBudget) || nodeBudget < 1) throw new RangeError('nodeBudget must be a positive integer');
  if (!MATERIAL_STATE_INTRINSICS.isInteger(randomSeed)) throw new TypeError('randomSeed must be an integer');
  if (actionValueModel != null && typeof actionFeatureProvider !== 'function') throw new TypeError('actionFeatureProvider is required with actionValueModel');
  if (actionValueModel == null && actionFeatureProvider != null) throw new TypeError('actionFeatureProvider requires actionValueModel');
  const aegisOverkillPolicy = resolveHypothesisAegisOverkillPolicy(hypothesisScenario);
  const tokenTransitionPolicy = resolveHypothesisTokenTransitionPolicy(hypothesisScenario);
  const normalizedActions = materialArrayMap(legalActions,
    action => normalizeAction(action, actorId));
  const perspectiveSide = String(actor.side);
  const unresolvedOutcomeActions = materialArrayFilter(normalizedActions,
    action => action.outcomeStatus === 'unresolved');
  const scoreableCandidateIndices = [];
  const scoreableActions = materialArrayFilter(normalizedActions, (action, index) => {
    if (action.outcomeStatus === 'unresolved') return false;
    appendMaterialArrayValue(scoreableCandidateIndices, index);
    return true;
  });
  // A dense candidate-index table avoids constructing a Map from an Array
  // iterable after caller-owned roster descriptor traps have run.
  const scoreableIndexByCandidateIndex = new MATERIAL_STATE_INTRINSICS.arrayConstructor(
    normalizedActions.length);
  for (let index = 0; index < normalizedActions.length; index += 1) {
    MATERIAL_STATE_INTRINSICS.defineProperty(scoreableIndexByCandidateIndex, String(index), {
      configurable: true, enumerable: true, writable: true, value: -1
    });
  }
  for (let index = 0; index < scoreableCandidateIndices.length; index += 1) {
    MATERIAL_STATE_INTRINSICS.defineProperty(
      scoreableIndexByCandidateIndex,
      String(scoreableCandidateIndices[index]),
      { configurable: true, enumerable: true, writable: true, value: index }
    );
  }
  const hasScoreableActions = scoreableActions.length > 0;
  const actorObservableInput = actionValueModel && hasScoreableActions
    ? buildActorObservableSelectorInput({
      roster, actorId, legalActions: scoreableActions, perspectiveSide, ply: 0
    }) : null;
  const rootValueContext = hasScoreableActions
    ? resolvePublicValueContext(valueContextProvider, roster, {
      stage: 'root_before_action', ply: 0, activeActorId: actorId,
      legalActionCount: scoreableActions.length, legalActions: scoreableActions, perspectiveSide
    }) : null;
  let initial = null;
  if (hasScoreableActions) {
    try {
      initial = scoreRoster(roster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, rootValueContext);
    } catch (error) {
      // An unavailable Stun status must not abort the whole move decision.
      // Individual deterministic previews will preserve the affected actions
      // as unresolved and unranked below.
      if (error?.code !== 'STRATEGY_STUN_STATUS_STATE_INVALID') throw error;
    }
  }
  const scheduledBudget = scheduledSearchRequested ? { nodes: 0, limit: nodeBudget } : null;
  const reports = materialArrayMap(normalizedActions, (action, candidateIndex) => {
    const unresolvedOutcome = action.outcomeStatus === 'unresolved';
    let resolved = null;
    let report;
    if (unresolvedOutcome) {
      report = {
        action: actionLineItem(action),
        deterministic: {
          status: 'outcome_unresolved',
          rankingEligible: false,
          utilityBefore: initial ? initial.score : null,
          utilityAfter: null,
          utilityDelta: null,
          evaluator: initial ? initial.evaluator : evaluatorDescriptor,
          reasonCode: action.outcomeReasonCode,
          unresolvedInputs: copyMaterialArray(action.outcomeUnresolvedInputs)
        },
        luck: {
          inputs: null,
          matchup: null,
          sampling: { status: 'not_evaluated_unresolved_action_outcome', samples: 0, rankingEligible: false },
          separatedFromDeterministicUtility: true
        },
        outcomeStatus: 'unresolved',
        outcomeReasonCode: action.outcomeReasonCode,
        outcomeUnresolvedInputs: copyMaterialArray(action.outcomeUnresolvedInputs),
        outcomeEvidence: action.outcomeEvidence,
        _afterState: undefined
      };
    } else {
      try {
        resolved = resolveDeterministicAction(roster, action, actionResolvers, 0, aegisOverkillPolicy, tokenTransitionPolicy);
      } catch (error) {
        if (error?.code === 'STRATEGY_MECHANICS_INPUT_UNAVAILABLE') {
          const reasonCode = typeof error.reasonCode === 'string'
            ? error.reasonCode : 'deterministic_mechanics_input_unavailable';
          let unresolvedInputs = ['unknown_current_mechanics_input'];
          if (MATERIAL_STATE_INTRINSICS.isArray(error.unresolvedInputs)) {
            try {
              unresolvedInputs = snapshotMaterialArray(error.unresolvedInputs, 'error.unresolvedInputs');
            } catch (_invalidUnresolvedInputs) {
              // The action stays unresolved even when a resolver cannot provide
              // a safe own-data list of the missing mechanics inputs.
            }
          }
          unresolvedOutcomeActions.push({
            ...action,
            outcomeStatus: 'unresolved',
            outcomeReasonCode: reasonCode,
            outcomeUnresolvedInputs: unresolvedInputs,
            outcomeEvidence: 'deterministic Engine forecast unavailable: one or more required current mechanics or combat-stat inputs are absent, malformed or uninspectable'
          });
          const unavailable = {
            action: actionLineItem(action),
            deterministic: {
              status: 'outcome_unresolved',
              rankingEligible: false,
              utilityBefore: initial ? initial.score : null,
              utilityAfter: null,
              utilityDelta: null,
              evaluator: initial ? initial.evaluator : evaluatorDescriptor,
              reasonCode,
              unresolvedInputs
            },
            luck: {
              inputs: null,
              matchup: null,
              sampling: {
                status: 'not_evaluated_unresolved_action_outcome',
                samples: 0,
                rankingEligible: false
              },
              separatedFromDeterministicUtility: true
            },
            outcomeStatus: 'unresolved',
            outcomeReasonCode: reasonCode,
            outcomeUnresolvedInputs: unresolvedInputs,
            outcomeEvidence: 'deterministic Engine forecast unavailable: one or more required current mechanics or combat-stat inputs are absent, malformed or uninspectable',
            inputValidation: {
              status: 'unavailable',
              code: error.code,
              details: error.inputValidation || null
            },
            search: null,
            learnedActionValue: null,
            rankingEligible: false,
            procResolutionUncertainty: [],
            decisionScore: null,
            decisionBasis: 'unresolved_action_outcome'
          };
          Object.defineProperty(unavailable, '_sourceCandidateIndex', {
            value: candidateIndex,
            enumerable: false,
            configurable: false,
            writable: false
          });
          return unavailable;
        }
        // Invalid caller proc input must become a no-score candidate row. It
        // cannot make a different candidate appear to be the complete set.
        if (error?.code !== 'STRATEGY_PROC_CONFIG_INVALID') throw error;
        const field = typeof error.field === 'string' ? error.field : 'unknown';
        const uncertainty = ['invalid caller proc configuration field: ' + field];
        const rejected = {
          action: actionLineItem(action),
          deterministic: {
            rankingEligible: false,
            procResolutionUncertainty: uncertainty,
            unpricedFutureEffects: uncertainty
          },
          luck: {
            inputs: null,
            matchup: null,
            sampling: {
              status: 'not_sampled_invalid_proc_config',
              samples: 0,
              rankingEligible: false
            },
            separatedFromDeterministicUtility: true
          },
          inputValidation: {
            status: 'rejected',
            code: error.code,
            field
          },
          search: null,
          learnedActionValue: null,
          rankingEligible: false,
          procResolutionUncertainty: uncertainty,
          decisionScore: null,
          decisionBasis: 'invalid_proc_configuration_abstention'
        };
        Object.defineProperty(rejected, '_sourceCandidateIndex', {
          value: candidateIndex,
          enumerable: false,
          configurable: false,
          writable: false
        });
        return rejected;
      }
      report = buildActionReport(roster, perspectiveSide, action, resolved, weights, stateEvaluator, outcomeEvaluator,
        valueContextProvider, luckSamples, randomSeed >>> 0, scoreableActions, rootValueContext, publicHistoryBranchProjector, aegisOverkillPolicy, tokenTransitionPolicy);
    }
    let search = null;
    let rankingEligible = !unresolvedOutcome && report.deterministic.rankingEligible !== false;
    let procResolutionUncertainty = MATERIAL_STATE_INTRINSICS.isArray(report.deterministic.procResolutionUncertainty)
      ? copyMaterialArray(report.deterministic.procResolutionUncertainty) : [];
    let decisionScore = unresolvedOutcome ? null : (rankingEligible ? report.deterministic.utilityAfter : null);
    let decisionBasis = unresolvedOutcome ? 'unresolved_action_outcome'
      : (rankingEligible ? 'deterministic_state_utility' : 'unresolved_proc_outcome_abstention');
    let learnedActionValue = null;

    if (rankingEligible && actionValueModel) {
      // A learned live policy receives only the allow-listed actor view and a
      // structural candidate handle; raw roster, actor stats, native IDs and
      // opponent-private fields are never passed to the feature callback.
      const features = actionFeatureProvider({
        observation: actorObservableInput.observation,
        candidate: actorObservableInput.candidates[scoreableIndexByCandidateIndex[candidateIndex]]
      });
      learnedActionValue = predictActionValue(actionValueModel, features);
      decisionScore = learnedActionValue;
      decisionBasis = 'engine_self_play_action_value_model';
    }
    if (rankingEligible && scheduledSearchRequested) {
      try {
        search = searchScheduledContinuation({
          rootRoster: roster,
          rootAction: action,
          rootResolved: resolved,
          perspectiveSide,
          actionResolvers,
          weights,
          stateEvaluator,
          outcomeEvaluator,
          valueContextProvider,
          rootValueContext,
          publicHistoryBranchProjector,
          turnProvider,
          advanceState,
          maxPlies,
          budget: scheduledBudget,
          aegisOverkillPolicy
        });
        decisionScore = search.score;
        decisionBasis = 'minimax_with_explicit_turn_and_transition_providers';
      } catch (error) {
        if (error?.code !== 'STRATEGY_UNRESOLVED_MECHANICS') throw error;
        rankingEligible = false;
        procResolutionUncertainty = MATERIAL_STATE_INTRINSICS.isArray(error.uncertainty)
          ? snapshotMaterialArray(error.uncertainty, 'error.uncertainty') : [String(error.message || 'unresolved proc outcome')];
      }
    } else if (rankingEligible && replyActorIds.length) {
      try {
        search = searchReplies({
          rootRoster: roster,
          rootAction: action,
          rootResolved: resolved,
          perspectiveSide,
          replyActorIds,
          legalActionsProvider,
          actionResolvers,
          weights,
          stateEvaluator,
          outcomeEvaluator,
          valueContextProvider,
          rootValueContext,
          publicHistoryBranchProjector,
          nodeBudget,
          aegisOverkillPolicy
        });
        decisionScore = search.score;
        decisionBasis = 'minimax_after_explicit_reply_sequence';
      } catch (error) {
        if (error?.code !== 'STRATEGY_UNRESOLVED_MECHANICS') throw error;
        rankingEligible = false;
        procResolutionUncertainty = MATERIAL_STATE_INTRINSICS.isArray(error.uncertainty)
          ? snapshotMaterialArray(error.uncertainty, 'error.uncertainty') : [String(error.message || 'unresolved proc outcome')];
      }
    } else if (rankingEligible && !actionValueModel && report.luck.sampling.rankingEligible) {
      decisionScore = report.luck.sampling.expectedUtility;
      decisionBasis = 'sampled_expected_utility_complete_declared_luck';
    }

    if (!rankingEligible) {
      decisionScore = null;
      decisionBasis = unresolvedOutcome
        ? 'unresolved_action_outcome' : 'unresolved_proc_outcome_abstention';
      report.deterministic.rankingEligible = false;
      if (!unresolvedOutcome) {
        report.deterministic.procResolutionUncertainty = copyMaterialArray(procResolutionUncertainty);
        const unpricedFutureEffects = [];
        if (MATERIAL_STATE_INTRINSICS.isArray(report.deterministic.unpricedFutureEffects)) {
          let existingEffects = [];
          try {
            existingEffects = snapshotMaterialArray(
              report.deterministic.unpricedFutureEffects,
              'deterministic.unpricedFutureEffects'
            );
          } catch (_invalidUnpricedEffects) {
            appendMaterialArrayValue(unpricedFutureEffects, 'uninspectable_unpriced_future_effects');
          }
          for (let index = 0; index < existingEffects.length; index += 1) {
            appendMaterialArrayValue(unpricedFutureEffects, existingEffects[index]);
          }
        }
        for (let index = 0; index < procResolutionUncertainty.length; index += 1) {
          appendMaterialArrayValue(unpricedFutureEffects, procResolutionUncertainty[index]);
        }
        report.deterministic.unpricedFutureEffects = unpricedFutureEffects;
      }
    }
    const ranked = {
      ...report,
      search,
      learnedActionValue,
      rankingEligible,
      procResolutionUncertainty,
      decisionScore,
      decisionBasis,
      _afterState: undefined
    };
    // Keep an internal route back to the exact caller-supplied candidate.
    // The normalized action adds Engine defaults and is not itself a legal
    // current-viewer candidate; hypothesis scoring must return the original
    // candidate reference after using the normalized action for simulation.
    Object.defineProperty(ranked, '_sourceCandidateIndex', {
      value: candidateIndex,
      enumerable: false,
      configurable: false,
      writable: false
    });
    return ranked;
  });
  materialArraySort(reports, (a, b) => {
    if (a.rankingEligible !== b.rankingEligible) return a.rankingEligible ? -1 : 1;
    if (!a.rankingEligible) return a._sourceCandidateIndex - b._sourceCandidateIndex;
    return b.decisionScore - a.decisionScore;
  });
  const hasExcluded = materialArraySome(reports, report => !report.rankingEligible);
  const hasUnresolvedActionOutcomes = unresolvedOutcomeActions.length > 0;
  const chosen = hasExcluded ? null : (materialArrayFind(reports, report => report.rankingEligible) || null);
  const assumptions = [
    'legalActions are supplied by a trusted legality source; this module does not infer skill availability, costs, cooldowns, or targets.',
    'Attack actions use the shared deterministic combat kernel. Non-attack actions require an explicit resolver keyed by skill name or action kind.',
    'Resource transitions are applied only when explicitly present on a legal-action record; no action is presumed to grant +25.',
    'The default material evaluator is a transparent reference heuristic, not a win-probability model and not a qualified strategic objective.',
    'The outcomeEvaluator object receives only a side-normalized public state observation plus unweighted descriptive features; optional complete own-side legal actions and bounded public event history are included only with explicit completeness evidence and an exclusive decision cursor. Opponent private action inventories and current/future history events are excluded. Its probability output remains an unvalidated candidate until independent chronological and competitive evaluation.',
    'The legacy function-form stateEvaluator remains backward compatible but receives full simulator state and is not actor-safe.',
    'Public history is unavailable unless a caller supplies a complete, chronologically ordered event window strictly before its exclusive as-of cursor; no log-ID deduplication is performed by the value observation projector.',
    'Every simulated transition requires publicHistoryBranchProjector to return only newly revealed player-public events plus a strictly advanced exclusive cursor; events are accumulated on that branch only, and any skipped/declined transition permanently invalidates incremental continuity. The projector is a trusted caller callback, not proof that live log rows are player-public.',
    'Future status/effect value is not priced by default because universal scheduler and effect-tick order are not certified.',
    'Luck is reported separately and influences ranking only when critical, retaliation-critical, evasion and proc inputs are complete.'
  ];
  if (scheduledSearchRequested) {
    appendMaterialArrayValue(assumptions,
      'Multi-ply search uses caller-supplied turnProvider and advanceState callbacks; no universal Veyra scheduler is inferred.');
  }
  return {
    task: 'strategic_move_selection',
    modelVersion: 'strategic_move_policy_v4_public_value_boundary',
    scope: scheduledSearchRequested ? 'deterministic_multi_ply_search_with_caller_scheduler'
      : (replyActorIds.length ? 'deterministic_move_search_with_explicit_reply_order' : 'one_ply_move_policy'),
    perspective: { actorId, side: actor.side },
    initialUtility: initial ? initial.score : null,
    evaluator: initial ? initial.evaluator : evaluatorDescriptor,
    evaluatorQualification: initial ? initial.qualification : null,
    // Expose the complete material-weight breakdown as well as candidate-model
    // diagnostics. Callers must be able to see the heuristic assumptions that
    // produced a ranking instead of mistaking the ranking for win probability.
    evaluatorDetails: initial ? (initial.breakdown ?? null) : null,
    evaluatorModel: evaluatorDescriptor,
    actionValueModel: actionValueModel ? { kind: actionValueModel.kind, version: actionValueModel.version, policyVersion: actionValueModel.policyVersion, modelSha256: actionValueModel.modelSha256 } : null,
    valueContext: valueContextProvider ? 'caller_supplied_public_turn_context' : 'not_supplied',
    assumptions,
    search: scheduledSearchRequested ? {
      status: 'enabled', mode: 'deterministic_minimax_with_caller_scheduler', maxPlies, nodeBudget,
      nodesUsed: scheduledBudget.nodes,
      interpretation: 'All action selection, turn order, skipped-turn behavior, effect ticks and expiry between plies are supplied by the caller.'
    } : (replyActorIds.length ? {
      status: 'enabled', replyActorIds, nodeBudget,
      interpretation: 'Caller-supplied actor order and legal-action provider; no hidden turn scheduler is assumed.'
    } : { status: 'not_requested' }),
    rankedActions: reports,
    selectionStatus: hasUnresolvedActionOutcomes ? 'abstain_unresolved_action_outcomes'
      : (hasExcluded || !chosen ? 'abstained_unresolved_proc_outcomes' : 'ranked'),
    selectionBlockers: hasUnresolvedActionOutcomes ? materialArrayMap(unresolvedOutcomeActions, action => ({
      skillName: action.skill.name,
      reasonCode: action.outcomeReasonCode,
      unresolvedInputs: copyMaterialArray(action.outcomeUnresolvedInputs)
    })) : [],
    chosenAction: chosen?.action ?? null,
    chosenScore: chosen?.decisionScore ?? null,
    chosenDecisionBasis: chosen?.decisionBasis ?? (hasUnresolvedActionOutcomes
      ? 'unresolved_action_outcome' : 'unresolved_proc_outcome_abstention')
  };
}

// Backwards-compatible API name; returns the generalized move-policy schema.
const chooseStrategicAttack = chooseStrategicMove;

module.exports = { DEFAULT_WEIGHTS, evaluateMaterialState, chooseStrategicMove, chooseStrategicAttack, chooseStrategicMoveStochastic };

