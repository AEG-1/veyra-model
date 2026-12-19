
'use strict';

// Deterministic-first action preview. Strategic selection is implemented in
// strategic_policy.js; this module remains the single-action mechanics primitive.
const { resolveAttack, requiresNonSampledProcResolution, snapshotStatusProcConfig, cloneCombatantSnapshot } = __require("src/core/engine.js");
const { RandomStream } = __require("src/core/random_triggers.js");
// Capture own-data reflection and the downstream clone-graph intrinsics before
// caller-owned source callbacks. A Proxy callback during optional defender
// input inspection must not poison the subsequent roster clone and preview.
const FORECAST_GLOBAL_OBJECT = Object;
const FORECAST_GLOBAL_ARRAY = Array;
const FORECAST_GLOBAL_MAP = Map;
const FORECAST_GLOBAL_SET = Set;
const FORECAST_GLOBAL_NUMBER = Number;
const FORECAST_GLOBAL_REFLECT = Reflect;
const FORECAST_GLOBAL_SYMBOL = Symbol;
const FORECAST_GLOBAL_TYPE_ERROR = TypeError;
const FORECAST_OBJECT_PROTOTYPE = Object.prototype;
const FORECAST_ARRAY_PROTOTYPE = Array.prototype;
const FORECAST_MAP_PROTOTYPE = Map.prototype;
const FORECAST_SET_PROTOTYPE = Set.prototype;
const FORECAST_SYMBOL_ITERATOR = Symbol.iterator;
const FORECAST_ARRAY_IS_ARRAY = Array.isArray;
const FORECAST_ARRAY_INCLUDES = Array.prototype.includes;
const FORECAST_ARRAY_PUSH = Array.prototype.push;
const FORECAST_OBJECT_KEYS = Object.keys;
const FORECAST_OBJECT_HAS_OWN = Object.hasOwn;
const FORECAST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const FORECAST_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const FORECAST_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const FORECAST_OBJECT_CREATE = Object.create;
const FORECAST_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const FORECAST_OBJECT_IS = Object.is;
const FORECAST_REFLECT_APPLY = Reflect.apply;
const FORECAST_ARRAY_MAP = Array.prototype.map;
const FORECAST_ARRAY_FILTER = Array.prototype.filter;
const FORECAST_ARRAY_FOR_EACH = Array.prototype.forEach;
const FORECAST_ARRAY_ITERATOR = Array.prototype[Symbol.iterator];
const FORECAST_MAP_GET = Map.prototype.get;
const FORECAST_MAP_HAS = Map.prototype.has;
const FORECAST_MAP_SET = Map.prototype.set;
const FORECAST_MAP_ITERATOR = Map.prototype[Symbol.iterator];
const FORECAST_SET_ADD = Set.prototype.add;
const FORECAST_SET_HAS = Set.prototype.has;
const FORECAST_NUMBER_IS_FINITE = Number.isFinite;
const { getSkill } = __require("src/core/skill_rules.js");
const { activeModifier, activeAdditiveModifier, resolveCombatClass } = __require("src/core/effects.js");

// Match Engine's ATTACKER_DAMAGE_STAT_FIELDS and DEFENDER_DAMAGE_STAT_FIELDS.
// Keep each role's exact read set separate; the browser page may replace
// Array.prototype[Symbol.iterator], so these arrays are literal declarations.
const REQUIRED_ATTACKER_UNIT_FIELDS = Object.freeze([
  'id', 'side', 'class', 'maxHP', 'hp', 'shield', 'resource',
  'attackCore', 'attackEquipment', 'petAttackContribution',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution'
]);
const REQUIRED_DEFENDER_UNIT_FIELDS = Object.freeze([
  'id', 'side', 'class', 'maxHP', 'hp', 'shield',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw'
]);
// An additional roster participant may be used by secondary Engine effects.
// Retain the prior conservative union for rows that are not the exact attack
// or defense object supplied to this preview.
const REQUIRED_OTHER_COMBATANT_UNIT_FIELDS = Object.freeze([
  'id', 'side', 'class', 'maxHP', 'hp', 'shield', 'resource',
  'attackCore', 'attackEquipment', 'petAttackContribution',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution'
]);
// Preserve the established exported contract as the conservative union.
const REQUIRED_UNIT_FIELDS = REQUIRED_OTHER_COMBATANT_UNIT_FIELDS;
const REQUIRED_MECHANIC_STATE_FIELDS = Object.freeze([
  'chaosMarks', 'stunTurns', 'burnTurns',
  'burnDamagePenaltyActive', 'burnActionPending'
]);
// Formula/effect fields read by the forecast wrapper or the maintained
// Engine after roster validation. The role-specific required arrays above
// supply the numeric damage channels; this shared set closes the remaining
// cross-field read window, including status and owned-layer references.
const FORECAST_SHARED_READ_SET_FIELDS = Object.freeze([
  'alive', 'critChance', 'critMultiplier', 'retaliationCritChance',
  'retaliationCritMultiplier', 'poisonTurns', 'poisoned', 'effects',
  'targetMarks', 'aegisProtections', 'sourceFieldStates', 'armorPenBuff',
  'backStabPenetration', 'outgoingMultiplier', 'exchangeDamageMultiplier',
  'damageTakenMultiplier', 'exploitTrait', 'combatOutgoingMultiplier',
  'resourceMax', 'resource_max', 'advancedResource', 'advanced_resource',
  'advancedResourceMax', 'advanced_resource_max', 'oathShieldLayer',
  'manaShieldLayer', 'divineBarrierLayer', 'runicMomentumLayer',
  'runeboundSlashLayer', 'radiantGuardShieldLayer', 'sacredOathShieldLayer',
  'radiantGuardSacredOathBundle', 'coGrantShieldBundle', 'manaShieldTurns',
  'reviveShieldAmount', 'reviveShieldTurns'
]);
const FORECAST_OPTIONAL_DEFENDER_READ_SET_FIELDS = Object.freeze([
  'evadeChance', 'resource'
]);
const MECHANIC_STATE_TYPES = Object.freeze({
  chaosMarks: 'nonnegative_safe_integer',
  stunTurns: 'nonnegative_safe_integer',
  burnTurns: 'nonnegative_safe_integer',
  burnDamagePenaltyActive: 'boolean',
  burnActionPending: 'boolean'
});

function assertForecastIntrinsicIntegrity() {
  if (Object !== FORECAST_GLOBAL_OBJECT
      || Array !== FORECAST_GLOBAL_ARRAY
      || Map !== FORECAST_GLOBAL_MAP
      || Set !== FORECAST_GLOBAL_SET
      || Number !== FORECAST_GLOBAL_NUMBER
      || Reflect !== FORECAST_GLOBAL_REFLECT
      || Symbol !== FORECAST_GLOBAL_SYMBOL
      || TypeError !== FORECAST_GLOBAL_TYPE_ERROR
      || FORECAST_GLOBAL_OBJECT.prototype !== FORECAST_OBJECT_PROTOTYPE
      || FORECAST_GLOBAL_ARRAY.prototype !== FORECAST_ARRAY_PROTOTYPE
      || FORECAST_GLOBAL_MAP.prototype !== FORECAST_MAP_PROTOTYPE
      || FORECAST_GLOBAL_SET.prototype !== FORECAST_SET_PROTOTYPE
      || FORECAST_GLOBAL_SYMBOL.iterator !== FORECAST_SYMBOL_ITERATOR
      || FORECAST_GLOBAL_OBJECT.getOwnPropertyDescriptor !== FORECAST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR
      || FORECAST_GLOBAL_OBJECT.getPrototypeOf !== FORECAST_OBJECT_GET_PROTOTYPE_OF
      || FORECAST_OBJECT_PROTOTYPE.hasOwnProperty !== FORECAST_OBJECT_HAS_OWN_PROPERTY
      || FORECAST_GLOBAL_OBJECT.keys !== FORECAST_OBJECT_KEYS
      || FORECAST_GLOBAL_OBJECT.hasOwn !== FORECAST_OBJECT_HAS_OWN
      || FORECAST_GLOBAL_OBJECT.create !== FORECAST_OBJECT_CREATE
      || FORECAST_GLOBAL_OBJECT.defineProperty !== FORECAST_OBJECT_DEFINE_PROPERTY
      || FORECAST_GLOBAL_OBJECT.is !== FORECAST_OBJECT_IS
      || FORECAST_GLOBAL_REFLECT.apply !== FORECAST_REFLECT_APPLY
      || FORECAST_GLOBAL_ARRAY.isArray !== FORECAST_ARRAY_IS_ARRAY
      || FORECAST_ARRAY_PROTOTYPE.includes !== FORECAST_ARRAY_INCLUDES
      || FORECAST_ARRAY_PROTOTYPE.push !== FORECAST_ARRAY_PUSH
      || FORECAST_ARRAY_PROTOTYPE.map !== FORECAST_ARRAY_MAP
      || Array.prototype.filter !== FORECAST_ARRAY_FILTER
      || Array.prototype.forEach !== FORECAST_ARRAY_FOR_EACH
      || Array.prototype[Symbol.iterator] !== FORECAST_ARRAY_ITERATOR
      || Map.prototype.get !== FORECAST_MAP_GET
      || Map.prototype.has !== FORECAST_MAP_HAS
      || Map.prototype.set !== FORECAST_MAP_SET
      || Map.prototype[Symbol.iterator] !== FORECAST_MAP_ITERATOR
      || Set.prototype.add !== FORECAST_SET_ADD
      || Set.prototype.has !== FORECAST_SET_HAS
      || FORECAST_GLOBAL_NUMBER.isFinite !== FORECAST_NUMBER_IS_FINITE) {
    const error = new FORECAST_GLOBAL_TYPE_ERROR(
      'Deterministic forecast caller mutated captured runtime intrinsics'
    );
    error.code = 'DETERMINISTIC_FORECAST_INTRINSICS_CHANGED';
    throw error;
  }
}

function isFiniteNumber(value) {
  return typeof value === 'number' && FORECAST_REFLECT_APPLY(
    FORECAST_NUMBER_IS_FINITE, FORECAST_GLOBAL_NUMBER, [value]
  );
}

function defenderOptionalInputFailure(field, reason) {
  const error = new TypeError(`defender.${field} is not a valid own-data formula input`);
  error.code = 'DETERMINISTIC_INPUT_INCOMPLETE';
  error.field = field;
  error.reason = reason;
  error.missingFields = [field];
  throw error;
}

// Evasion inputs are optional, but when present they must be source-owned
// primitive numbers. Do not invoke getters or consume inherited profile data.
function readOptionalDefenderNumber(defender, field, { min, max } = {}) {
  let descriptor;
  assertForecastIntrinsicIntegrity();
  try {
    descriptor = FORECAST_REFLECT_APPLY(
      FORECAST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, FORECAST_GLOBAL_OBJECT, [defender, field]
    );
  } catch (reflectionError) {
    assertForecastIntrinsicIntegrity();
    if (reflectionError?.code === 'DETERMINISTIC_FORECAST_INTRINSICS_CHANGED') throw reflectionError;
    defenderOptionalInputFailure(field, 'reflection_failure');
  }
  // The receiver can be a Proxy. Check global intrinsic identity immediately
  // after its descriptor trap and before subsequent forecast/Engine work.
  assertForecastIntrinsicIntegrity();
  if (descriptor === undefined) {
    let prototype;
    try {
      prototype = FORECAST_REFLECT_APPLY(
        FORECAST_OBJECT_GET_PROTOTYPE_OF, FORECAST_GLOBAL_OBJECT, [defender]
      );
    } catch (reflectionError) {
      assertForecastIntrinsicIntegrity();
      if (reflectionError?.code === 'DETERMINISTIC_FORECAST_INTRINSICS_CHANGED') throw reflectionError;
      defenderOptionalInputFailure(field, 'reflection_failure');
    }
    assertForecastIntrinsicIntegrity();
    let depth = 0;
    while (prototype !== null) {
      if (depth >= 32) defenderOptionalInputFailure(field, 'prototype_chain_unbounded');
      let inherited;
      try {
        inherited = FORECAST_REFLECT_APPLY(
          FORECAST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, FORECAST_GLOBAL_OBJECT, [prototype, field]
        );
      } catch (reflectionError) {
        assertForecastIntrinsicIntegrity();
        if (reflectionError?.code === 'DETERMINISTIC_FORECAST_INTRINSICS_CHANGED') throw reflectionError;
        defenderOptionalInputFailure(field, 'reflection_failure');
      }
      assertForecastIntrinsicIntegrity();
      if (inherited !== undefined) defenderOptionalInputFailure(field, 'inherited_value');
      try {
        prototype = FORECAST_REFLECT_APPLY(
          FORECAST_OBJECT_GET_PROTOTYPE_OF, FORECAST_GLOBAL_OBJECT, [prototype]
        );
      } catch (reflectionError) {
        assertForecastIntrinsicIntegrity();
        if (reflectionError?.code === 'DETERMINISTIC_FORECAST_INTRINSICS_CHANGED') throw reflectionError;
        defenderOptionalInputFailure(field, 'reflection_failure');
      }
      assertForecastIntrinsicIntegrity();
      depth += 1;
    }
    return { present: false, value: undefined };
  }
  if (!FORECAST_REFLECT_APPLY(
    FORECAST_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value']
  )) defenderOptionalInputFailure(field, 'own_accessor');
  if (descriptor.enumerable !== true) defenderOptionalInputFailure(field, 'non_enumerable');
  const value = descriptor.value;
  if (value === null || value === undefined) return { present: true, value };
  if (!isFiniteNumber(value)) defenderOptionalInputFailure(field, 'invalid_value');
  if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
    defenderOptionalInputFailure(field, 'out_of_range');
  }
  return { present: true, value };
}

function deterministicMechanicStateFailure(unit, label, field, reason) {
  const error = new TypeError(`${label}.${field} is not a valid deterministic mechanic-state input`);
  error.code = field === 'chaosMarks'
    ? 'STRATEGY_CHAOS_MARK_STATE_INVALID' : 'STRATEGY_MECHANIC_STATE_INVALID';
  let unitId = null;
  try {
    const idDescriptor = unit && typeof unit === 'object'
      ? Object.getOwnPropertyDescriptor(unit, 'id') : null;
    if (idDescriptor && Object.prototype.hasOwnProperty.call(idDescriptor, 'value')
        && typeof idDescriptor.value === 'string') unitId = idDescriptor.value;
  } catch (_reflectionError) {
    unitId = null;
  }
  error.unitId = unitId;
  error.field = field;
  error.reason = reason;
  throw error;
}

function readDeterministicSourceFieldState(unit, label, field) {
  let sidecarDescriptor;
  try {
    sidecarDescriptor = Object.getOwnPropertyDescriptor(unit, 'sourceFieldStates');
  } catch (_reflectionError) {
    deterministicMechanicStateFailure(unit, label, field, 'source_state_reflection_failure');
  }
  if (!sidecarDescriptor) return null;
  if (!Object.prototype.hasOwnProperty.call(sidecarDescriptor, 'value')) {
    deterministicMechanicStateFailure(unit, label, field, 'source_state_accessor');
  }
  const sidecar = sidecarDescriptor.value;
  let array;
  let prototype;
  try {
    array = Array.isArray(sidecar);
    prototype = sidecar && typeof sidecar === 'object' ? Object.getPrototypeOf(sidecar) : null;
  } catch (_reflectionError) {
    deterministicMechanicStateFailure(unit, label, field, 'source_state_reflection_failure');
  }
  if (!sidecar || typeof sidecar !== 'object' || array
      || (prototype !== Object.prototype && prototype !== null)) {
    deterministicMechanicStateFailure(unit, label, field, 'source_state_map_invalid');
  }
  let stateDescriptor;
  try {
    stateDescriptor = Object.getOwnPropertyDescriptor(sidecar, field);
  } catch (_reflectionError) {
    deterministicMechanicStateFailure(unit, label, field, 'source_state_reflection_failure');
  }
  if (!stateDescriptor) {
    deterministicMechanicStateFailure(unit, label, field, 'source_state_missing');
  }
  if (!Object.prototype.hasOwnProperty.call(stateDescriptor, 'value')
      || typeof stateDescriptor.value !== 'string') {
    deterministicMechanicStateFailure(unit, label, field, 'source_state_accessor_or_invalid');
  }
  return stateDescriptor.value;
}

function validateDeterministicMechanicState(unit, label) {
  const values = Object.create(null);
  for (const field of REQUIRED_MECHANIC_STATE_FIELDS) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(unit, field);
    } catch (_reflectionError) {
      deterministicMechanicStateFailure(unit, label, field, 'reflection_failure');
    }
    if (!descriptor) {
      let inherited = false;
      try {
        let prototype = Object.getPrototypeOf(unit);
        const seen = new Set([unit]);
        for (let depth = 0; prototype !== null; depth += 1) {
          if (depth >= 64 || seen.has(prototype)) {
            deterministicMechanicStateFailure(unit, label, field, 'prototype_cycle_or_depth_limit');
          }
          seen.add(prototype);
          const row = Object.getOwnPropertyDescriptor(prototype, field);
          if (row) { inherited = true; break; }
          prototype = Object.getPrototypeOf(prototype);
        }
      } catch (_reflectionError) {
        deterministicMechanicStateFailure(unit, label, field, 'reflection_failure');
      }
      deterministicMechanicStateFailure(unit, label, field, inherited ? 'inherited' : 'absent');
    }
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      deterministicMechanicStateFailure(unit, label, field, 'accessor');
    }
    const value = descriptor.value;
    values[field] = value;
    const valueType = MECHANIC_STATE_TYPES[field];
    const valid = valueType === 'boolean'
      ? typeof value === 'boolean'
      : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
    if (!valid) {
      deterministicMechanicStateFailure(unit, label, field,
        valueType === 'boolean' ? 'invalid_boolean' : 'invalid_nonnegative_safe_integer');
    }
    const sourceFieldState = readDeterministicSourceFieldState(unit, label, field);
    if (sourceFieldState !== null) {
      const expected = valueType === 'boolean'
        ? value ? 'boolean_true' : 'boolean_false'
        : value === 0 ? 'number_zero' : 'number_positive';
      if (sourceFieldState !== expected) {
        deterministicMechanicStateFailure(unit, label, field, 'source_state_value_mismatch');
      }
    }
  }

  // Burn's action-phase snapshot can represent either the one-turn active
  // final tick or the explicit terminal-action tuple retained by R246.
  // Cleansing may leave a positive clock with both penalty latches false.
  const burnTurns = values.burnTurns;
  const burnPenaltyActive = values.burnDamagePenaltyActive;
  const burnActionPending = values.burnActionPending;
  if (burnTurns === 0 && burnPenaltyActive === true) {
    deterministicMechanicStateFailure(unit, label, 'burnDamagePenaltyActive',
      'inconsistent_burn_lifecycle_tuple');
  }
  const validPendingBurnTuple = (burnTurns === 0 && burnPenaltyActive === false)
    || (burnTurns === 1 && burnPenaltyActive === true);
  if (burnActionPending === true && !validPendingBurnTuple) {
    deterministicMechanicStateFailure(unit, label, 'burnActionPending',
      'inconsistent_burn_lifecycle_tuple');
  }
}

function validateUnit(unit, label, requiredFields = REQUIRED_OTHER_COMBATANT_UNIT_FIELDS) {
  if (!unit || typeof unit !== 'object' || Array.isArray(unit)) {
    throw new TypeError(`${label} must be a combatant object`);
  }
  validateDeterministicMechanicState(unit, label);
  const missing = requiredFields.filter(key => {
    if (key === 'id' || key === 'side' || key === 'class') {
      return unit[key] == null || String(unit[key]).trim() === '';
    }
    return !isFiniteNumber(unit[key]);
  });
  if (missing.length) {
    const error = new TypeError(`${label} is missing exact deterministic inputs: ${missing.join(', ')}`);
    error.code = 'DETERMINISTIC_INPUT_INCOMPLETE';
    error.missingFields = missing;
    throw error;
  }
  if (typeof unit.alive !== 'boolean') {
    const error = new TypeError(`${label}.alive must be an explicit boolean`);
    error.code = 'DETERMINISTIC_INPUT_INCOMPLETE';
    error.missingFields = ['alive'];
    throw error;
  }
  const invalidResource = requiredFields !== REQUIRED_DEFENDER_UNIT_FIELDS && unit.resource < 0;
  if (unit.maxHP <= 0 || unit.hp < 0 || unit.hp > unit.maxHP || unit.shield < 0 || invalidResource) {
    throw new RangeError(`${label} has an invalid HP, shield, resource, or maxHP value`);
  }
  if (unit.alive !== (unit.hp > 0)) {
    throw new RangeError(`${label}.alive conflicts with its current HP`);
  }
}

function forecastReadSetFailure(label, field, reason) {
  const error = new FORECAST_GLOBAL_TYPE_ERROR(
    label + '.' + field + ' changed during deterministic forecast validation'
  );
  error.code = 'DETERMINISTIC_INPUT_CHANGED_DURING_SNAPSHOT';
  error.field = label + '.' + field;
  error.reason = reason;
  throw error;
}

// Capture every own-data input that may be validated or consumed by the
// deterministic Engine before optional descriptor callbacks run. A later
// Proxy descriptor trap must not be able to rewrite an earlier HP, defense,
// mechanic or effect-ledger read and still reach cloneRosterGraph().
function captureForecastUnitReadSet(unit, label, requiredFields) {
  if (!unit || typeof unit !== 'object'
      || FORECAST_REFLECT_APPLY(FORECAST_ARRAY_IS_ARRAY, FORECAST_GLOBAL_ARRAY, [unit])) {
    throw new FORECAST_GLOBAL_TYPE_ERROR(label + ' must be a combatant object');
  }
  const groups = label === 'defender'
    ? [
      requiredFields,
      REQUIRED_MECHANIC_STATE_FIELDS,
      FORECAST_SHARED_READ_SET_FIELDS,
      FORECAST_OPTIONAL_DEFENDER_READ_SET_FIELDS
    ]
    : [requiredFields, REQUIRED_MECHANIC_STATE_FIELDS, FORECAST_SHARED_READ_SET_FIELDS];
  const descriptors = FORECAST_REFLECT_APPLY(
    FORECAST_OBJECT_CREATE, FORECAST_GLOBAL_OBJECT, [null]
  );
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const fields = groups[groupIndex];
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      if (FORECAST_REFLECT_APPLY(FORECAST_OBJECT_HAS_OWN, FORECAST_GLOBAL_OBJECT,
        [descriptors, field])) continue;
      let descriptor;
      try {
        descriptor = FORECAST_REFLECT_APPLY(
          FORECAST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, FORECAST_GLOBAL_OBJECT, [unit, field]
        );
      } catch (_reflectionError) {
        const error = new FORECAST_GLOBAL_TYPE_ERROR(label + '.' + field + ' could not be inspected');
        error.code = 'DETERMINISTIC_INPUT_INCOMPLETE';
        error.field = field;
        error.reason = 'reflection_failure';
        throw error;
      }
      assertForecastIntrinsicIntegrity();
      const accessorDescriptor = descriptor !== undefined && !FORECAST_REFLECT_APPLY(
        FORECAST_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value']
      );
      const mechanicStateField = FORECAST_REFLECT_APPLY(
        FORECAST_ARRAY_INCLUDES, REQUIRED_MECHANIC_STATE_FIELDS, [field]
      );
      if (accessorDescriptor && !mechanicStateField) {
        const error = new FORECAST_GLOBAL_TYPE_ERROR(label + '.' + field + ' must be own data');
        error.code = 'DETERMINISTIC_INPUT_INCOMPLETE';
        error.field = field;
        error.reason = 'own_accessor';
        error.missingFields = [field];
        throw error;
      }
      // Mechanic-state accessors are recorded without invocation, then left
      // for validateDeterministicMechanicState() to reject with its stable
      // STRATEGY_*_STATE_INVALID public error code.
      const captured = descriptor === undefined ? { present: false } : accessorDescriptor ? {
        present: true,
        accessor: true,
        get: descriptor.get,
        set: descriptor.set,
        enumerable: descriptor.enumerable,
        configurable: descriptor.configurable
      } : {
        present: true,
        value: descriptor.value,
        enumerable: descriptor.enumerable,
        configurable: descriptor.configurable,
        writable: descriptor.writable
      };
      FORECAST_REFLECT_APPLY(FORECAST_OBJECT_DEFINE_PROPERTY, FORECAST_GLOBAL_OBJECT, [
        descriptors, field,
        { value: captured, enumerable: true, configurable: true, writable: true }
      ]);
    }
  }
  return {
    confirm() {
      // Alternate directions because a Proxy callback can mutate a field that
      // an earlier descriptor read in the same pass already confirmed.
      for (let pass = 0; pass < 3; pass += 1) {
        const reverseGroups = pass !== 1;
        for (let groupOffset = 0; groupOffset < groups.length; groupOffset += 1) {
          const groupIndex = reverseGroups ? groups.length - 1 - groupOffset : groupOffset;
          const fields = groups[groupIndex];
          for (let fieldOffset = 0; fieldOffset < fields.length; fieldOffset += 1) {
            const fieldIndex = reverseGroups ? fields.length - 1 - fieldOffset : fieldOffset;
            const field = fields[fieldIndex];
            const expected = descriptors[field];
            if (expected === undefined) continue;
            let current;
            try {
              current = FORECAST_REFLECT_APPLY(
                FORECAST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, FORECAST_GLOBAL_OBJECT, [unit, field]
              );
            } catch (_reflectionError) {
              forecastReadSetFailure(label, field, 'reflection_failure');
            }
            assertForecastIntrinsicIntegrity();
            if (!expected.present) {
              if (current !== undefined) forecastReadSetFailure(label, field, 'source_changed_during_snapshot');
              continue;
            }
            if (expected.accessor) {
              if (!current || FORECAST_REFLECT_APPLY(
                FORECAST_OBJECT_HAS_OWN_PROPERTY, current, ['value']
              ) || current.get !== expected.get || current.set !== expected.set
                || current.enumerable !== expected.enumerable
                || current.configurable !== expected.configurable) {
                forecastReadSetFailure(label, field, 'source_changed_during_snapshot');
              }
              continue;
            }
            if (!current || !FORECAST_REFLECT_APPLY(
              FORECAST_OBJECT_HAS_OWN_PROPERTY, current, ['value']
            ) || !FORECAST_REFLECT_APPLY(
              FORECAST_OBJECT_IS, FORECAST_GLOBAL_OBJECT, [current.value, expected.value]
            ) || current.enumerable !== expected.enumerable
              || current.configurable !== expected.configurable
              || current.writable !== expected.writable) {
              forecastReadSetFailure(label, field, 'source_changed_during_snapshot');
            }
          }
        }
      }
      return true;
    }
  };
}

function cloneRosterGraph({ attacker, defender, combatants }) {
  const supplied = Array.isArray(combatants) ? combatants : [];
  const originals = [...supplied];
  if (!originals.includes(attacker)) originals.push(attacker);
  if (!originals.includes(defender)) originals.push(defender);

  // Map by object identity, not ID: repeated IDs must not silently merge units.
  const copies = cloneCombatantSnapshot(originals);
  const byOriginal = new Map(originals.map((unit, index) => [unit, copies[index]]));
  const attackerCopy = byOriginal.get(attacker);
  const defenderCopy = byOriginal.get(defender);
  const rosterCopies = supplied.map(unit => byOriginal.get(unit));
  return { attacker: attackerCopy, defender: defenderCopy, combatants: Array.isArray(combatants) ? rosterCopies : null };
}

function probabilityInput(value) {
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
}

function validateProbability(value, label) {
  const probability = probabilityInput(value);
  if (probability != null && (probability < 0 || probability > 1)) {
    throw new RangeError(`${label} must be in [0,1]`);
  }
}

function effectiveLuckInputs(attacker, defender, skill, defenderEvadeChance, defenderResource) {
  const riders = skill.riders || {};
  let effectiveCritChance = probabilityInput(attacker.critChance);
  if (effectiveCritChance != null) {
    let bonus = Number(riders.critChanceBonus || 0);
    if (riders.focusScaling) bonus += Number(attacker.resource || 0) / 500;
    effectiveCritChance = Math.max(0, Math.min(1,
      (effectiveCritChance + bonus) * activeModifier(attacker, 'crit_chance')
        + activeAdditiveModifier(attacker, 'crit_chance_add')));
  }
  if (riders.forceCrit) effectiveCritChance = 1;

  const rawRetaliationCritChance = probabilityInput(defender.retaliationCritChance);
  const effectiveRetaliationCritChance = rawRetaliationCritChance == null ? null : Math.max(0, Math.min(1,
    rawRetaliationCritChance * activeModifier(defender, 'crit_chance')
      + activeAdditiveModifier(defender, 'crit_chance_add')));
  const defenderClass = resolveCombatClass(defender);
  const effectiveEvadeChance = defenderClass === 'Assassin'
    ? (defenderEvadeChance == null
      ? 0.05 + 0.002 * Math.max(0, Math.min(100, Number(defenderResource || 0)))
      : defenderEvadeChance)
    : (defenderClass ? 0 : probabilityInput(defenderEvadeChance));

  const poisoned = Number(defender.poisonTurns || 0) > 0 || defender.poisoned === true;
  const conditionalCritDamage = Number(riders.critDamageBonus || 0)
    + (poisoned ? Number(riders.poisonedCritDamageBonus || 0) : 0)
    + (riders.focusScaling ? Number(attacker.resource || 0) / 100 : 0);
  const effectiveCritMultiplier = Math.max(1,
    ((attacker.critMultiplier ?? 1) + conditionalCritDamage) * activeModifier(attacker, 'crit_damage')
      + activeAdditiveModifier(attacker, 'crit_damage_add'));
  const effectiveRetaliationCritMultiplier = Math.max(1,
    (defender.retaliationCritMultiplier ?? 1) * activeModifier(defender, 'crit_damage')
      + activeAdditiveModifier(defender, 'crit_damage_add'));

  return {
    attackerCritChanceRaw: probabilityInput(attacker.critChance),
    attackerCritChanceEffective: effectiveCritChance,
    attackerCritMultiplierEffective: effectiveCritMultiplier,
    defenderRetaliationCritChanceRaw: rawRetaliationCritChance,
    defenderRetaliationCritChanceEffective: effectiveRetaliationCritChance,
    defenderRetaliationCritMultiplierEffective: effectiveRetaliationCritMultiplier,
    defenderEvadeChanceRaw: probabilityInput(defenderEvadeChance),
    defenderEvadeChanceEffective: effectiveEvadeChance
  };
}

/**
 * Resolve one attack's non-random path without mutating caller state.
 *
 * Critical, retaliation-critical, evade, and non-certain proc rolls are
 * deliberately disabled/deferred. Guaranteed (p=1) and impossible (p=0)
 * procs remain in the deterministic path. Skills with an intrinsic forced
 * critical remain deterministic because the underlying engine enforces them.
 *
 * This function does NOT choose a skill/target, predict player decisions, or
 * advance a whole match. The caller must provide a complete, current combat
 * state and a selected action.
 */
function resolveDeterministicAttackPreview({
  attacker,
  defender,
  skill,
  turnBonus = 1,
  modifiers = {},
  procConfig = [],
  combatants = null,
  resourceTransition = null,
  riderOutcomes = {},
  eventKey = 'deterministic-preview',
  aegisOverkillPolicy = null
}) {
  const attackerReadSet = captureForecastUnitReadSet(attacker, 'attacker', REQUIRED_ATTACKER_UNIT_FIELDS);
  const defenderReadSet = captureForecastUnitReadSet(defender, 'defender', REQUIRED_DEFENDER_UNIT_FIELDS);
  attackerReadSet.confirm();
  defenderReadSet.confirm();
  validateUnit(attacker, 'attacker', REQUIRED_ATTACKER_UNIT_FIELDS);
  validateUnit(defender, 'defender', REQUIRED_DEFENDER_UNIT_FIELDS);
  attackerReadSet.confirm();
  defenderReadSet.confirm();
  if (attacker.side === defender.side) throw new TypeError('attacker and defender must be on opposing sides');
  if (!skill || typeof skill !== 'object' || typeof skill.name !== 'string' || !skill.name.trim()) {
    throw new TypeError('skill.name is required');
  }
  if (!isFiniteNumber(turnBonus) || turnBonus < 0) throw new RangeError('turnBonus must be a finite nonnegative number');
  if (!Array.isArray(procConfig)) throw new TypeError('procConfig must be an array');
  // Snapshot proc headers/payloads before classification; deterministic preview
  // must not invoke caller accessors that Engine would reject later.
  const safeProcConfig = snapshotStatusProcConfig(procConfig);
  if (combatants != null && !Array.isArray(combatants)) throw new TypeError('combatants must be an array when supplied');
  if (Array.isArray(combatants)) {
    for (let i = 0; i < combatants.length; i += 1) {
      const participant = combatants[i];
      const requiredFields = participant === attacker
        ? REQUIRED_ATTACKER_UNIT_FIELDS
        : participant === defender
          ? REQUIRED_DEFENDER_UNIT_FIELDS
          : REQUIRED_OTHER_COMBATANT_UNIT_FIELDS;
      validateUnit(participant, `combatants[${i}]`, requiredFields);
    }
  }

  validateProbability(attacker.critChance, 'attacker.critChance');
  validateProbability(defender.retaliationCritChance, 'defender.retaliationCritChance');
  const defenderEvadeSnapshot = readOptionalDefenderNumber(defender, 'evadeChance', { min: 0, max: 1 });
  attackerReadSet.confirm();
  defenderReadSet.confirm();
  const defenderResourceSnapshot = readOptionalDefenderNumber(defender, 'resource', { min: 0 });
  attackerReadSet.confirm();
  defenderReadSet.confirm();
  const defenderEvadeChance = defenderEvadeSnapshot.value;
  const defenderResource = defenderResourceSnapshot.value;
  assertForecastIntrinsicIntegrity();
  const sk = getSkill(skill.name, skill);
  // Defender resource is consumed only by the Assassin default-evade formula.
  // Other classes, and Assassins with an own-data explicit evadeChance,
  // remain forecastable without opponent-private resource state.
  if (resolveCombatClass(defender) === 'Assassin'
      && defenderEvadeChance == null
      && !isFiniteNumber(defenderResource)) {
    defenderOptionalInputFailure('resource', 'required_for_assassin_default_evade');
  }
  if (sk.riders?.forceCrit && !isFiniteNumber(attacker.critMultiplier)) {
    const error = new TypeError('A forced-critical skill requires the exact attacker.critMultiplier');
    error.code = 'DETERMINISTIC_INPUT_INCOMPLETE';
    error.missingFields = ['attacker.critMultiplier'];
    throw error;
  }
  const effectiveLuck = effectiveLuckInputs(
    attacker, defender, sk, defenderEvadeChance, defenderResource
  );
  validateProbability(effectiveLuck.defenderEvadeChanceEffective, 'effective defender evade chance');
  attackerReadSet.confirm();
  defenderReadSet.confirm();
  let graph;

  const deterministicProcs = [];
  const engineResolutionProcs = [];
  const deferredProcs = [];
  for (const proc of safeProcConfig) {
    if (!proc || typeof proc !== 'object' || typeof proc.name !== 'string') {
      throw new TypeError('each procConfig entry requires a name');
    }
    const p = probabilityInput(proc.chance);
    if (p != null && (p < 0 || p > 1)) throw new RangeError(`proc ${proc.name} chance must be in [0,1]`);
    if (requiresNonSampledProcResolution(proc.effect)) {
      // The Engine owns these exact unsupported/unknown-trigger dispositions.
      // It does not draw for them; routing them here preserves the unresolved
      // result for deterministic Strategic Move instead of hiding it as a
      // deferred non-certain roll.
      engineResolutionProcs.push(proc);
    } else if (p === 0 || p === 1) {
      deterministicProcs.push(proc);
    } else {
      deferredProcs.push({
        name: proc.name,
        probability: p,
        reason: p == null ? 'probability_unknown' : 'non_certain_trigger'
      });
    }
  }

  const forcedCrit = Boolean((sk.riders || {}).forceCrit);
  let result;
  try {
    // Keep snapshot construction inside the same typed-unavailable boundary as
    // the Engine call. A Proxy can fail before resolveAttack is reached.
    graph = cloneRosterGraph({ attacker, defender, combatants });
    // A Proxy can also mutate source fields from a descriptor callback inside
    // cloneCombatantSnapshot(). Confirm the original validated inputs again
    // before any detached graph is passed to Engine resolution.
    attackerReadSet.confirm();
    defenderReadSet.confirm();
    // The deterministic engine mutates combatants as it applies one action.
    // Work exclusively on clones so callers can safely evaluate many alternatives.
    graph.attacker.critChance = 0;
    graph.defender.retaliationCritChance = 0;
    graph.defender.evadeChance = 0;
    result = resolveAttack({
      attacker: graph.attacker,
      defender: graph.defender,
      skill: sk,
      turnBonus,
      rng: new RandomStream(0),
      eventKey,
      modifiers,
      procConfig: snapshotStatusProcConfig([...deterministicProcs, ...engineResolutionProcs]),
      combatants: graph.combatants,
      resourceTransition,
      riderOutcomes,
      aegisOverkillPolicy
    });
  
  } catch (error) {
    if (error?.code !== 'STRATEGY_STUN_STATUS_STATE_INVALID') throw error;
    const unitRole = error.unitRole === 'attacker' ? 'attacker' : 'defender';
    return {
      task: 'deterministic_attack_preview',
      modelVersion: 'deterministic_attack_preview_v1',
      status: 'unavailable',
      reasonCode: 'stun_status_state_unknown',
      unresolvedInputs: [unitRole + '.stunTurns'],
      inputValidation: {
        status: 'unavailable',
        code: error.code,
        field: error.field || 'stunTurns',
        reason: error.reason || 'unknown',
        unitRole
      },
      scope: Array.isArray(combatants) ? 'caller_supplied_roster' : 'attacker_defender_pair_only',
      deterministic: {
        status: 'unavailable',
        rankingEligible: false,
        criticalRandomnessDisabled: !forcedCrit,
        forcedCriticalIsSkillDeterministic: forcedCrit,
        retaliationCriticalRandomnessDisabled: true,
        evasionRandomnessDisabled: true,
        appliedProcNames: deterministicProcs.map(proc => proc.name),
        engineResolutionProcNames: engineResolutionProcs.map(proc => proc.name),
        deferredProcs
      },
      luckInputs: { ...effectiveLuck, deferredProcs },
      selectedAction: { attackerId: attacker.id, defenderId: defender.id, skill: sk.name, turnBonus },
      result: null,
      afterState: null
    };
  }

  return {
    task: 'deterministic_attack_preview',
    modelVersion: 'deterministic_attack_preview_v1',
    scope: graph.combatants ? 'caller_supplied_roster' : 'attacker_defender_pair_only',
    deterministic: {
      criticalRandomnessDisabled: !forcedCrit,
      forcedCriticalIsSkillDeterministic: forcedCrit,
      retaliationCriticalRandomnessDisabled: true,
      evasionRandomnessDisabled: true,
      appliedProcNames: deterministicProcs.map(proc => proc.name),
      engineResolutionProcNames: engineResolutionProcs.map(proc => proc.name),
      deferredProcs
    },
    luckInputs: {
      ...effectiveLuck,
      deferredProcs
    },
    selectedAction: { attackerId: attacker.id, defenderId: defender.id, skill: sk.name, turnBonus },
    result,
    afterState: {
      attacker: graph.attacker,
      defender: graph.defender,
      combatants: graph.combatants
    }
  };
}

/** Evaluate supplied skill/target alternatives using only deterministic action resolution. */
function evaluateDeterministicAttackOptions({ attacker, targets, skills, combatants = null, turnBonus = 1, modifiers = {}, procConfig = [], resourceTransition = null, riderOutcomes = {}, aegisOverkillPolicy = null }) {
  if (!Array.isArray(targets) || targets.length === 0) throw new TypeError('targets must be a nonempty array');
  if (!Array.isArray(skills) || skills.length === 0) throw new TypeError('skills must be a nonempty array');
  const options = [];
  for (const target of targets) {
    for (const skillInput of skills) {
      const skill = typeof skillInput === 'string' ? { name: skillInput } : skillInput;
      const preview = resolveDeterministicAttackPreview({
        attacker, defender: target, skill, combatants, turnBonus, modifiers, procConfig, resourceTransition, riderOutcomes,
        aegisOverkillPolicy
      });
      if (preview.status === 'unavailable') {
        options.push({
          skill: preview.selectedAction.skill,
          targetId: target.id,
          targetSide: target.side,
          status: 'unavailable',
          reasonCode: preview.reasonCode,
          unresolvedInputs: preview.unresolvedInputs.slice(),
          deterministicTargetDamage: null,
          deterministicRetaliationDamage: null,
          targetHPAfter: null,
          attackerHPAfter: null,
          targetShieldAfter: null,
          attackerShieldAfter: null,
          preview
        });
        continue;
      }
      options.push({
        skill: preview.selectedAction.skill,
        targetId: target.id,
        targetSide: target.side,
        deterministicTargetDamage: preview.result.damage.target.dealt,
        deterministicRetaliationDamage: preview.result.damage.retaliation.dealt,
        targetHPAfter: preview.afterState.defender.hp,
        attackerHPAfter: preview.afterState.attacker.hp,
        targetShieldAfter: preview.afterState.defender.shield,
        attackerShieldAfter: preview.afterState.attacker.shield,
        preview
      });
    }
  }
  return options;
}

module.exports = {
  REQUIRED_UNIT_FIELDS,
  REQUIRED_MECHANIC_STATE_FIELDS,
  resolveDeterministicAttackPreview,
  evaluateDeterministicAttackOptions
};

