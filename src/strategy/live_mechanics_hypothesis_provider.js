'use strict';

const Effects = __require('src/core/effects.js');
const FrostfireProfiles = __require('src/core/frostfire_profiles.js');
const NativeActionCatalog = __require('src/actions/native_action_catalog.js');

// Capture page-realm reflection primitives before any source-owned descriptor
// or Proxy trap is inspected in the Taunt hypothesis path.
const LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const LIVE_MECHANICS_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTORS = Object.getOwnPropertyDescriptors;
const LIVE_MECHANICS_REFLECT_OWN_KEYS = Reflect.ownKeys;
const LIVE_MECHANICS_DEFINE_PROPERTY = Object.defineProperty;
const LIVE_MECHANICS_ARRAY_IS_ARRAY = Array.isArray;
const LIVE_MECHANICS_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const LIVE_MECHANICS_REFLECT_APPLY = Reflect.apply;
const LIVE_MECHANICS_STRING = String;
const LIVE_MECHANICS_JSON = JSON;
const LIVE_MECHANICS_JSON_STRINGIFY = JSON.stringify;
const LIVE_MECHANICS_MAP_GET = Map.prototype.get;
const LIVE_MECHANICS_MAP_SET = Map.prototype.set;
const LIVE_MECHANICS_MAP_HAS = Map.prototype.has;
const LIVE_MECHANICS_MAP_FOR_EACH = Map.prototype.forEach;
const LIVE_MECHANICS_MAP_CLEAR = Map.prototype.clear;
const LIVE_MECHANICS_MAP_DELETE = Map.prototype.delete;
const LIVE_MECHANICS_MAP_SIZE_GETTER = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(Map.prototype, 'size').get;
const LIVE_MECHANICS_OBJECT_ENTRIES = Object.entries;
const LIVE_MECHANICS_OBJECT_FREEZE = Object.freeze;
const LIVE_MECHANICS_STRING_TRIM = String.prototype.trim;
const LIVE_MECHANICS_STRING_TO_LOWER_CASE = String.prototype.toLowerCase;
const LIVE_MECHANICS_STRING_LOCALE_COMPARE = String.prototype.localeCompare;
const LIVE_MECHANICS_NUMBER_IS_INTEGER = Number.isInteger;
const LIVE_MECHANICS_MATH_MAX = Math.max;
const LIVE_MECHANICS_WEAK_SET_ADD = WeakSet.prototype.add;
const LIVE_MECHANICS_WEAK_SET_HAS = WeakSet.prototype.has;
const LIVE_MECHANICS_OBJECT_PROTOTYPE = Object.prototype;
const LIVE_MECHANICS_NUMBER = Number;
const LIVE_MECHANICS_NUMBER_IS_FINITE = Number.isFinite;
const LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const LIVE_MECHANICS_MATH_FLOOR = Math.floor;
const LIVE_MECHANICS_MATH_ROUND = Math.round;
const LIVE_MECHANICS_SET = Set;
const LIVE_MECHANICS_MAP = Map;
const LIVE_MECHANICS_WEAK_SET = WeakSet;
const LIVE_MECHANICS_ERROR = Error;
const LIVE_MECHANICS_TYPE_ERROR = TypeError;
const LIVE_MECHANICS_RANGE_ERROR = RangeError;
const LIVE_MECHANICS_SET_ADD = LIVE_MECHANICS_SET.prototype.add;
const LIVE_MECHANICS_SET_HAS = LIVE_MECHANICS_SET.prototype.has;

function liveMechanicsSetAdd(set, value) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_SET_ADD, set, [value]);
}
function liveMechanicsSetHas(set, value) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_SET_HAS, set, [value]);
}

function liveMechanicsMapGet(map, key) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_MAP_GET, map, [key]);
}
function liveMechanicsMapSet(map, key, value) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_MAP_SET, map, [key, value]);
}
function liveMechanicsMapHas(map, key) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_MAP_HAS, map, [key]);
}
function liveMechanicsMapClear(map) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_MAP_CLEAR, map, []);
}
function liveMechanicsMapDelete(map, key) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_MAP_DELETE, map, [key]);
}
function liveMechanicsMapSize(map) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_MAP_SIZE_GETTER, map, []);
}
function liveMechanicsWeakSetAdd(set, value) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_WEAK_SET_ADD, set, [value]);
}
function liveMechanicsWeakSetHas(set, value) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_WEAK_SET_HAS, set, [value]);
}
function liveMechanicsStringTrim(value) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_STRING_TRIM, value, []);
}
function liveMechanicsStringToLowerCase(value) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_STRING_TO_LOWER_CASE, value, []);
}
function liveMechanicsJsonStringify(value) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_JSON_STRINGIFY, LIVE_MECHANICS_JSON, [value]);
}

function liveMechanicsArrayIncludes(array, value) {
  for (let index = 0; index < array.length; index += 1) {
    if (array[index] === value) return true;
  }
  return false;
}
function liveMechanicsArrayWrite(array, index, value) {
  LIVE_MECHANICS_DEFINE_PROPERTY(array, index, {
    value, enumerable: true, writable: true, configurable: true
  });
  return value;
}
function liveMechanicsArrayAppend(array, value) {
  liveMechanicsArrayWrite(array, array.length, value);
  return array.length;
}
function liveMechanicsArrayMap(array, callback) {
  const result = [];
  result.length = array.length;
  for (let index = 0; index < array.length; index += 1) {
    if (index in array) liveMechanicsArrayWrite(result, index, callback(array[index], index, array));
  }
  return result;
}
function liveMechanicsArrayFilter(array, callback) {
  const result = [];
  for (let index = 0; index < array.length; index += 1) {
    if (index in array && callback(array[index], index, array)) {
      liveMechanicsArrayAppend(result, array[index]);
    }
  }
  return result;
}
function liveMechanicsArraySome(array, callback) {
  for (let index = 0; index < array.length; index += 1) {
    if (index in array && callback(array[index], index, array)) return true;
  }
  return false;
}
function liveMechanicsArrayEvery(array, callback) {
  for (let index = 0; index < array.length; index += 1) {
    if (index in array && !callback(array[index], index, array)) return false;
  }
  return true;
}
function liveMechanicsArrayFind(array, callback) {
  for (let index = 0; index < array.length; index += 1) {
    const value = array[index];
    if (callback(value, index, array)) return value;
  }
  return undefined;
}
function liveMechanicsArrayFlatMap(array, callback) {
  const result = [];
  for (let index = 0; index < array.length; index += 1) {
    if (!(index in array)) continue;
    const mapped = callback(array[index], index, array);
    if (LIVE_MECHANICS_ARRAY_IS_ARRAY(mapped)) {
      for (let innerIndex = 0; innerIndex < mapped.length; innerIndex += 1) {
        if (innerIndex in mapped) liveMechanicsArrayAppend(result, mapped[innerIndex]);
      }
    } else {
      liveMechanicsArrayAppend(result, mapped);
    }
  }
  return result;
}
function liveMechanicsArrayCopy(array) {
  const result = [];
  result.length = array.length;
  for (let index = 0; index < array.length; index += 1) {
    if (index in array) liveMechanicsArrayWrite(result, index, array[index]);
  }
  return result;
}
function liveMechanicsArraySort(array, compare) {
  // These provider arrays are bounded. Indexed insertion sort preserves the
  // ordering contract without dispatching through page-owned Array#sort.
  for (let index = 1; index < array.length; index += 1) {
    const value = array[index];
    let cursor = index - 1;
    while (cursor >= 0 && compare(array[cursor], value) > 0) {
      liveMechanicsArrayWrite(array, cursor + 1, array[cursor]);
      cursor -= 1;
    }
    liveMechanicsArrayWrite(array, cursor + 1, value);
  }
  return array;
}
function liveMechanicsMapEntriesArray(map) {
  const result = [];
  LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_MAP_FOR_EACH, map, [
    (value, key) => liveMechanicsArrayAppend(result, [key, value])
  ]);
  return result;
}
function liveMechanicsMapValuesArray(map) {
  const result = [];
  LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_MAP_FOR_EACH, map, [
    value => liveMechanicsArrayAppend(result, value)
  ]);
  return result;
}
function liveMechanicsObjectEntries(value) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_OBJECT_ENTRIES, Object, [value]);
}


function liveRef(matchId, logId) {
  return `live-response:${LIVE_MECHANICS_STRING(matchId)}:log:${LIVE_MECHANICS_STRING(logId)}`;
}


// This module can be imported after the page replaces Array's iterator.
// Keep the finite allowlist as a frozen indexed table; do not pass an array to
// Set (which consumes its iterator) or dispatch Array#includes from the page.
const PROJECTED_SOURCE_FIELD_STATES = LIVE_MECHANICS_OBJECT_FREEZE([
  'absent', 'undefined', 'null', 'empty_string', 'nonempty_string',
  'non_finite_number', 'number_zero', 'number_positive', 'number_negative',
  'boolean_true', 'boolean_false', 'empty_array', 'nonempty_array',
  'empty_object', 'nonempty_object', 'malformed_type', 'accessor', 'inherited'
]);
function isProjectedSourceFieldState(value) {
  for (let index = 0; index < PROJECTED_SOURCE_FIELD_STATES.length; index += 1) {
    if (PROJECTED_SOURCE_FIELD_STATES[index] === value) return true;
  }
  return false;
}
function isProjectedFrostfireSourceFieldState(value) {
  return value === 'uninspectable' || isProjectedSourceFieldState(value);
}

// A Frostfire "absent" sidecar is usable only when no relevant source
// provenance is hidden on the row or its legacy sourceFieldStates map.
// Keep this descriptor-only walk shared by patch eligibility and the later
// materializer snapshot so the two stages cannot disagree about absence.
function hasInheritedDirectFrostfireMaterializerField(prototype, fields) {
  let current = prototype;
  for (let depth = 0; current !== null; depth += 1) {
    if (depth >= 64) return true;
    for (let index = 0; index < fields.length; index += 1) {
      if (LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(current, fields[index])) return true;
    }
    current = LIVE_MECHANICS_GET_PROTOTYPE_OF(current);
  }
  return false;
}

function hasInheritedFrostfireMaterializerField(prototype, fields) {
  let current = prototype;
  for (let depth = 0; current !== null; depth += 1) {
    if (depth >= 64) return true;
    for (let index = 0; index < fields.length; index += 1) {
      if (LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(current, fields[index])) return true;
    }

    // sourceFieldStates is generic provenance: its inherited presence alone
    // is not Frostfire evidence. Inspect the descriptor-backed map and its
    // Frostfire-specific tags without recursively following arbitrary values.
    const inheritedMapDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(
      current, 'sourceFieldStates'
    );
    if (inheritedMapDescriptor) {
      if (!LIVE_MECHANICS_REFLECT_APPLY(
        LIVE_MECHANICS_HAS_OWN_PROPERTY, inheritedMapDescriptor, ['value'])
          || inheritedMapDescriptor.enumerable !== true
          || !inheritedMapDescriptor.value
          || typeof inheritedMapDescriptor.value !== 'object'
          || LIVE_MECHANICS_ARRAY_IS_ARRAY(inheritedMapDescriptor.value)) return true;
      const inheritedMap = inheritedMapDescriptor.value;
      const inheritedMapPrototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(inheritedMap);
      if ((inheritedMapPrototype !== LIVE_MECHANICS_OBJECT_PROTOTYPE
          && inheritedMapPrototype !== null)
          || hasInheritedDirectFrostfireMaterializerField(
            inheritedMapPrototype, ['frostfireEffects', 'frostfireEffectsFieldState']
          )) return true;
      const legacyFrostfireDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(
        inheritedMap, 'frostfireEffects'
      );
      if (legacyFrostfireDescriptor
          && (!LIVE_MECHANICS_REFLECT_APPLY(
            LIVE_MECHANICS_HAS_OWN_PROPERTY, legacyFrostfireDescriptor, ['value'])
            || legacyFrostfireDescriptor.enumerable !== true
            || legacyFrostfireDescriptor.value !== 'absent')) return true;
      if (LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(
        inheritedMap, 'frostfireEffectsFieldState'
      )) return true;
    }

    current = LIVE_MECHANICS_GET_PROTOTYPE_OF(current);
  }
  return false;
}
function liveMechanicsHasOwn(value, key) {
  return LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_HAS_OWN_PROPERTY, value, [key]);
}

function inspectProjectedOwnField(unit, field) {
  try {
    const valueDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
    if (valueDescriptor && !liveMechanicsHasOwn(valueDescriptor, 'value')) {
      return { valid: false, present: true, value: undefined };
    }
    const stateMapDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'sourceFieldStates');
    if (!stateMapDescriptor
        || !liveMechanicsHasOwn(stateMapDescriptor, 'value')) {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const stateMap = stateMapDescriptor.value;
    if (!stateMap || typeof stateMap !== 'object' || LIVE_MECHANICS_ARRAY_IS_ARRAY(stateMap)) {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const stateDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(stateMap, field);
    if (!stateDescriptor
        || !liveMechanicsHasOwn(stateDescriptor, 'value')
        || typeof stateDescriptor.value !== 'string'
        || !isProjectedSourceFieldState(stateDescriptor.value)) {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const sourceState = stateDescriptor.value;
    if (sourceState === 'accessor' || sourceState === 'inherited') {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const present = Boolean(valueDescriptor);
    if ((sourceState === 'absent') === present) {
      // A source "absent" state with a projected own value, or a source-present
      // state without its safely captured own data value, is inconsistent.
      return { valid: false, present, value: valueDescriptor?.value };
    }
    return { valid: true, present, value: valueDescriptor?.value };
  } catch (_) {
    // Proxies or reflection failures are not evidence that a field was absent.
    return { valid: false, present: false, value: undefined };
  }
}

function inspectProjectedOwnFieldWithStateField(unit, field, stateField) {
  try {
    const valueDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
    if (valueDescriptor
        && (!LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_HAS_OWN_PROPERTY, valueDescriptor, ['value'])
          || valueDescriptor.enumerable !== true)) {
      return { valid: false, present: true, value: undefined };
    }
    const stateDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, stateField);
    if (!stateDescriptor
        || !LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_HAS_OWN_PROPERTY, stateDescriptor, ['value'])
        || stateDescriptor.enumerable !== true
        || typeof stateDescriptor.value !== 'string'
        || !isProjectedFrostfireSourceFieldState(stateDescriptor.value)) {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const sourceState = stateDescriptor.value;
    if (sourceState === 'accessor' || sourceState === 'inherited'
        || sourceState === 'uninspectable') {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const present = Boolean(valueDescriptor);
    if ((sourceState === 'absent') === present) {
      return { valid: false, present, value: valueDescriptor?.value };
    }
    return { valid: true, present, value: valueDescriptor?.value };
  } catch (_) {
    return { valid: false, present: false, value: undefined };
  }
}

function readProjectedSourceFieldState(unit, field) {
  try {
    const mapDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'sourceFieldStates');
    if (!mapDescriptor || !liveMechanicsHasOwn(mapDescriptor, 'value')
        || !mapDescriptor.value || typeof mapDescriptor.value !== 'object'
        || LIVE_MECHANICS_ARRAY_IS_ARRAY(mapDescriptor.value)) return null;
    const fieldDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(mapDescriptor.value, field);
    return fieldDescriptor && liveMechanicsHasOwn(fieldDescriptor, 'value')
      && typeof fieldDescriptor.value === 'string' ? fieldDescriptor.value : null;
  } catch (_) {
    return null;
  }
}

function hasVerifiedDeadLifeState(unit) {
  const alive = inspectProjectedOwnField(unit, 'alive');
  const hp = inspectProjectedOwnField(unit, 'hp');
  const aliveSourceState = readProjectedSourceFieldState(unit, 'alive');
  const hpSourceState = readProjectedSourceFieldState(unit, 'hp');
  return alive.valid && alive.present && alive.value === false
    && liveMechanicsArrayIncludes(['boolean_false', 'number_zero'], aliveSourceState)
    && hp.valid && hp.present && hp.value === 0
    && hpSourceState === 'number_zero';
}

function inspectJudgmentSealEffectProjection(unit) {
  try {
    const effectsDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'effects');
    const presentDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'effectsFieldPresent');
    const stateDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'effectsFieldState');
    if (!effectsDescriptor || !liveMechanicsHasOwn(effectsDescriptor, 'value')
        || !presentDescriptor || !liveMechanicsHasOwn(presentDescriptor, 'value')
        || !stateDescriptor || !liveMechanicsHasOwn(stateDescriptor, 'value')
        || presentDescriptor.value !== false || stateDescriptor.value !== 'missing'
        || !LIVE_MECHANICS_ARRAY_IS_ARRAY(effectsDescriptor.value)) {
      return { valid: false, sourceMissing: false };
    }
    const descriptors = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTORS(effectsDescriptor.value);
    const keys = LIVE_MECHANICS_REFLECT_OWN_KEYS(descriptors);
    const length = descriptors.length;
    if (!length || !liveMechanicsHasOwn(length, 'value')
        || length.enumerable !== false || length.value !== 0
        || keys.length !== 1 || !liveMechanicsArrayIncludes(keys, 'length')) {
      return { valid: false, sourceMissing: false };
    }
    return { valid: true, sourceMissing: true };
  } catch (_reflectionError) {
    return { valid: false, sourceMissing: false };
  }
}

function readObservationUnitKey(participant) {
  if (!participant || typeof participant !== 'object' || LIVE_MECHANICS_ARRAY_IS_ARRAY(participant)) return null;
  try {
    const primary = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(participant, 'unitKey');
    const legacy = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(participant, 'key');
    const descriptors = [primary, legacy];
    for (let descriptorIndex = 0; descriptorIndex < descriptors.length; descriptorIndex += 1) {
      const descriptor = descriptors[descriptorIndex];
      if (descriptor && !liveMechanicsHasOwn(descriptor, 'value')) return null;
      if (descriptor && descriptor.value != null
          && (typeof descriptor.value !== 'string' || !liveMechanicsStringTrim(descriptor.value))) return null;
    }
    if (primary?.value != null && legacy?.value != null && primary.value !== legacy.value) return null;
    return primary?.value ?? legacy?.value ?? null;
  } catch (_) {
    return null;
  }
}


const SESSION_RETAINED_AEGIS_ROWS = new LIVE_MECHANICS_WEAK_SET();

function readOwnDataValue(value, field) {
  if (!value || typeof value !== 'object') return { valid: false, present: false };
  try {
    if (LIVE_MECHANICS_ARRAY_IS_ARRAY(value)) return { valid: false, present: false };
    const descriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(value, field);
    if (!descriptor) return { valid: false, present: false };
    if (!liveMechanicsHasOwn(descriptor, 'value')) {
      return { valid: false, present: true };
    }
    return { valid: true, present: true, value: descriptor.value };
  } catch (_) {
    return { valid: false, present: true };
  }
}

// R246 projects skill as an own-data { id, name, cost } record on both the
// passive/status effect and attack observation streams. Read the nested name
// descriptor explicitly; never consume a synthetic top-level discriminator or
// invoke a caller-owned skill getter during candidate classification.
function readObservedSkillName(row) {
  const skillField = readOwnDataValue(row, 'skill');
  if (!skillField.present) return { valid: true, present: false };
  if (!skillField.valid) return skillField;
  const skill = skillField.value;
  if (skill == null) return { valid: true, present: false };
  if (typeof skill !== 'object' || LIVE_MECHANICS_ARRAY_IS_ARRAY(skill)) {
    return { valid: false, present: true };
  }
  const nameField = readOwnDataValue(skill, 'name');
  if (!nameField.present) return { valid: true, present: false };
  if (!nameField.valid) return nameField;
  if (nameField.value !== null && typeof nameField.value !== 'string') {
    return { valid: false, present: true };
  }
  return nameField;
}

// Only Taunt effect rows may consume the transport's minimized Taunt
// discriminator. Keep the general skill reader independent so a similarly
// named skill on Poison/Bleed/other events cannot become Taunt identity.
function readObservedTauntSkillName(row) {
  const projected = readOwnDataValue(row, 'tauntSkill');
  if (!projected.present) return readObservedSkillName(row);
  if (!projected.valid) return projected;
  if (projected.value == null) return { valid: true, present: false };
  // A well-formed but unrecognized string is still valid source data. The
  // caller's exact allowlist comparison below will keep it unmodeled and never
  // copy the private value into policy output. Accessors/non-strings remain
  // invalid at readOwnDataValue / this type check.
  if (typeof projected.value === 'string') {
    return { valid: true, present: true, value: projected.value };
  }
  return { valid: false, present: true };
}
function readOwnNonemptyText(value, field) {
  const result = readOwnDataValue(value, field);
  return result.valid && typeof result.value === 'string' && liveMechanicsStringTrim(result.value) ? result.value : null;
}

function indexSourceLogRows(logRows) {
  const byLogId = new LIVE_MECHANICS_MAP();
  for (let rowIndex = 0; rowIndex < logRows.length; rowIndex += 1) {
    const row = logRows[rowIndex];
    const logIdField = readOwnDataValue(row, 'logId');
    // A source row with a missing, accessor-backed or malformed identity
    // makes the contiguous batch unverifiable; never silently erase it.
    if (!logIdField.valid || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logIdField.value) || logIdField.value < 1) return null;
    const logId = logIdField.value;
    if (liveMechanicsMapHas(byLogId, logId)) {
      // Duplicate source identities are not a usable event join.
      liveMechanicsMapSet(byLogId, logId, null);
      continue;
    }
    const kind = readOwnDataValue(row, 'kind');
    const hasDetails = readOwnDataValue(row, 'hasDetails');
    const hasFormula = readOwnDataValue(row, 'hasFormula');
    liveMechanicsMapSet(byLogId, logId, {
      logId,
      kind: kind.valid ? kind.value : undefined,
      hasDetails: hasDetails.valid ? hasDetails.value : undefined,
      hasFormula: hasFormula.valid ? hasFormula.value : undefined
    });
  }
  return byLogId;
}

// A contiguous numeric cursor proves that log rows were received; it does not
// prove that action-like rows were fully attributed. Before advancing a
// retained Aegis action clock, require every attack/support log in the batch
// to join exactly once to a matching, own-data actor+skill observation.
function reconcileAegisSessionActionRows({
  logRows, attackObservations, supportObservations, cursor, recognizedAegisRows,
  actionIntervals
}) {
  if (!LIVE_MECHANICS_ARRAY_IS_ARRAY(actionIntervals)) return null;
  const intervalStarts = liveMechanicsArrayMap(actionIntervals, interval => interval?.afterLogId);
  if (!liveMechanicsArrayEvery(intervalStarts, logId => LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logId))) return null;
  const relevantToAnyRelation = logId => liveMechanicsArraySome(intervalStarts, afterLogId => logId > afterLogId);

  const actionLogsById = new LIVE_MECHANICS_MAP();
  for (let rowIndex = 0; rowIndex < logRows.length; rowIndex += 1) {
    const sourceRow = logRows[rowIndex];
    // Read identity first. Rows before every active relation/event boundary
    // cannot consume a protector clock and must not poison a later relation.
    const logIdField = readOwnDataValue(sourceRow, 'logId');
    const logId = logIdField.value;
    if (!logIdField.valid || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logId)
        || logId <= cursor.sinceLogId || logId > cursor.lastLogId) return null;
    if (!relevantToAnyRelation(logId)) continue;

    const kindField = readOwnDataValue(sourceRow, 'kind');
    if (!kindField.valid) return null;
    const kind = kindField.value;
    if (kind === 'passive' || kind === 'status' || kind === 'advanced_resource') continue;
    const observationKind = kind === 'attack' ? 'attack'
      : liveMechanicsArrayIncludes(['support', 'npc_support', 'heal', 'revive', 'splash', 'npc_skill_damage'], kind)
        ? 'support' : null;
    if (observationKind == null || liveMechanicsMapHas(actionLogsById, logId)) return null;
    const hasDetailsField = readOwnDataValue(sourceRow, 'hasDetails');
    if (!hasDetailsField.valid || hasDetailsField.value !== true) return null;
    if (observationKind === 'attack') {
      const hasFormulaField = readOwnDataValue(sourceRow, 'hasFormula');
      if (!hasFormulaField.valid || hasFormulaField.value !== true) return null;
    }
    liveMechanicsMapSet(actionLogsById, logId, observationKind);
  }

  const recognizedAegisLogIds = new LIVE_MECHANICS_SET();
  for (let rowIndex = 0; rowIndex < recognizedAegisRows.length; rowIndex += 1) {
    liveMechanicsSetAdd(recognizedAegisLogIds, recognizedAegisRows[rowIndex].logId);
  }
  const observationsByLogId = new LIVE_MECHANICS_MAP();
  const collect = (rows, observationKind) => {
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      const logIdField = readOwnDataValue(row, 'logId');
      const logId = logIdField.value;
      if (!logIdField.valid || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logId)
          || logId <= cursor.sinceLogId || logId > cursor.lastLogId) return false;
      if (!relevantToAnyRelation(logId)) continue;
      if (!liveMechanicsMapHas(actionLogsById, logId)) return false;

      const actorField = readOwnDataValue(row, 'actor');
      const skillNameField = readObservedSkillName(row);
      if (!skillNameField.valid) return false;
      const actorKey = actorField.valid ? readObservationUnitKey(actorField.value) : null;
      const skillName = skillNameField.present
        && typeof skillNameField.value === 'string'
        && liveMechanicsStringTrim(skillNameField.value) ? skillNameField.value : null;
      const entries = liveMechanicsMapGet(observationsByLogId, logId) || [];
      liveMechanicsArrayAppend(entries, { observationKind, actorKey, skillName });
      liveMechanicsMapSet(observationsByLogId, logId, entries);
    }
    return true;
  };
  if (!collect(attackObservations, 'attack')
      || !collect(supportObservations, 'support')) return null;

  const actionRows = [];
  const actionLogEntries = liveMechanicsMapEntriesArray(actionLogsById);
  for (let entryIndex = 0; entryIndex < actionLogEntries.length; entryIndex += 1) {
    const logId = actionLogEntries[entryIndex][0];
    const sourceKind = actionLogEntries[entryIndex][1];
    const observations = liveMechanicsMapGet(observationsByLogId, logId) || [];
    if (observations.length !== 1) return null;
    const observation = observations[0];
    if (observation.observationKind !== sourceKind
        || typeof observation.actorKey !== 'string' || !liveMechanicsStringTrim(observation.actorKey)
        || typeof observation.skillName !== 'string' || !liveMechanicsStringTrim(observation.skillName)) return null;

    if (liveMechanicsSetHas(recognizedAegisLogIds, logId)) {
      // A recognized Aegis Intervention is validated by its dedicated
      // resolver and is deliberately not counted as a protector-owned action.
      if (sourceKind !== 'support' || observation.skillName !== 'Aegis Intervention') return null;
      continue;
    }
    liveMechanicsArrayAppend(actionRows, {
      logId,
      actorKey: observation.actorKey,
      skillName: observation.skillName
    });
  }
  return liveMechanicsArraySort(actionRows, (a, b) => a.logId - b.logId);
}

function resolveAegisInterventionRow(row, cursor, sourceLogById, nativeByBattleKey, unitsById) {
  const invalid = () => ({ recognized: true, valid: false });
  const skillRecord = readOwnDataValue(row, 'skill');
  if (!skillRecord.present) return { recognized: false };
  if (!skillRecord.valid || !skillRecord.value
      || typeof skillRecord.value !== 'object' || LIVE_MECHANICS_ARRAY_IS_ARRAY(skillRecord.value)) return invalid();
  const skillNameValue = readOwnDataValue(skillRecord.value, 'name');
  if (!skillNameValue.present) return { recognized: false };
  if (!skillNameValue.valid) return invalid();
  const skillName = skillNameValue.value;
  if (skillName !== 'Aegis Intervention') return { recognized: false };

  const retained = liveMechanicsWeakSetHas(SESSION_RETAINED_AEGIS_ROWS, row);
  const logIdValue = readOwnDataValue(row, 'logId');
  const logId = logIdValue.value;
  if (!logIdValue.valid || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logId) || logId < 1) return invalid();
  if (!retained) {
    if (logId <= cursor.sinceLogId || logId > cursor.lastLogId) return invalid();
    const sourceLog = liveMechanicsMapGet(sourceLogById, logId);
    if (!sourceLog || sourceLog.kind !== 'support'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true) return invalid();
  }

  const actorValue = readOwnDataValue(row, 'actor');
  const targetValue = readOwnDataValue(row, 'target');
  if (!actorValue.valid || !targetValue.valid) return invalid();
  const actor = actorValue.value;
  const target = targetValue.value;
  const actorKey = readObservationUnitKey(actor);
  const targetKey = readObservationUnitKey(target);
  const actorSide = readOwnNonemptyText(actor, 'side');
  const targetSide = readOwnNonemptyText(target, 'side');
  if (typeof actorKey !== 'string' || !liveMechanicsStringTrim(actorKey)
      || typeof targetKey !== 'string' || !liveMechanicsStringTrim(targetKey)
      || !liveMechanicsArrayIncludes(['ally', 'enemy'], actorSide)
      || !liveMechanicsArrayIncludes(['ally', 'enemy'], targetSide)
      || actorSide !== targetSide) return invalid();

  const protectorId = liveMechanicsMapGet(nativeByBattleKey, actorKey);
  const recipientId = liveMechanicsMapGet(nativeByBattleKey, targetKey);
  if (!protectorId || !recipientId || protectorId === recipientId) return invalid();
  const protector = liveMechanicsMapGet(unitsById, protectorId);
  const recipient = liveMechanicsMapGet(unitsById, recipientId);
  const protectorSide = readOwnNonemptyText(protector, 'side');
  const recipientSide = readOwnNonemptyText(recipient, 'side');
  const protectorIdValue = readOwnDataValue(protector, 'id');
  const recipientIdValue = readOwnDataValue(recipient, 'id');
  const protectorAlive = readOwnDataValue(protector, 'alive');
  const recipientAlive = readOwnDataValue(recipient, 'alive');
  const protectorHp = readOwnDataValue(protector, 'hp');
  const recipientHp = readOwnDataValue(recipient, 'hp');
  if (!protector || !recipient
      || !protectorIdValue.valid || protectorIdValue.value !== protectorId
      || !recipientIdValue.valid || recipientIdValue.value !== recipientId
      || protectorSide !== actorSide || recipientSide !== targetSide
      || !protectorAlive.valid || protectorAlive.value !== true
      || !recipientAlive.valid || recipientAlive.value !== true
      || !protectorHp.valid || typeof protectorHp.value !== 'number'
      || !LIVE_MECHANICS_NUMBER_IS_FINITE(protectorHp.value) || protectorHp.value <= 0
      || !recipientHp.valid || typeof recipientHp.value !== 'number'
      || !LIVE_MECHANICS_NUMBER_IS_FINITE(recipientHp.value) || recipientHp.value <= 0) return invalid();

  // This count is not part of the R246 source projection. It is derived
  // only by this session after counting same-protector actions across
  // contiguous response cursors, then carried on an internally retained row.
  // Ordinary event rows must never narrow the duration hypothesis set with a
  // caller-supplied value.
  let observedProtectorActions = 0;
  if (retained) {
    const observedActionsValue = readOwnDataValue(row, 'observedProtectorActions');
    if (!observedActionsValue.valid
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(observedActionsValue.value)
        || observedActionsValue.value < 0) return invalid();
    observedProtectorActions = observedActionsValue.value;
  }
  return {
    recognized: true, valid: true, logId, protectorId, recipientId,
    actorKey, targetKey, actorSide, targetSide, skillName, observedProtectorActions,
    protector, recipient
  };
}

function readProjectedCombatClass(unit) {
  if (!unit || typeof unit !== 'object' || LIVE_MECHANICS_ARRAY_IS_ARRAY(unit)) return null;
  const fieldNames = ['advanced_class_name', 'advancedClassName', 'class', 'role'];
  for (let fieldIndex = 0; fieldIndex < fieldNames.length; fieldIndex += 1) {
    const field = fieldNames[fieldIndex];
    let descriptor;
    try {
      descriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
    } catch (_) {
      return null;
    }
    if (!descriptor) continue;
    if (!liveMechanicsHasOwn(descriptor, 'value')) return null;
    if (descriptor.value == null || descriptor.value === '') continue;
    return typeof descriptor.value === 'string' && liveMechanicsStringTrim(descriptor.value)
      ? descriptor.value : null;
  }
  return null;
}

function buildLiveMechanicsHypothesisSet({
  matchId, turnNo, actorId, currentRoster, currentLegalActions = [],
  nativeIdToBattleKey, eventEvidence, decisionModule
} = {}) {
  if (matchId == null || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(LIVE_MECHANICS_NUMBER(matchId)) || LIVE_MECHANICS_NUMBER(matchId) < 1) {
    throw new LIVE_MECHANICS_TYPE_ERROR('live hypothesis provider requires the pinned positive match id');
  }
  if (!LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(LIVE_MECHANICS_NUMBER(turnNo)) || LIVE_MECHANICS_NUMBER(turnNo) < 0) {
    throw new LIVE_MECHANICS_TYPE_ERROR('live hypothesis provider requires the current turn number');
  }
  if (typeof actorId !== 'string' || !liveMechanicsStringTrim(actorId)) {
    throw new LIVE_MECHANICS_TYPE_ERROR('live hypothesis provider requires the bound current actor id');
  }
  if (!LIVE_MECHANICS_ARRAY_IS_ARRAY(currentRoster) || currentRoster.length === 0
      || !LIVE_MECHANICS_ARRAY_IS_ARRAY(currentLegalActions)
      || !nativeIdToBattleKey || typeof nativeIdToBattleKey !== 'object'
      || !eventEvidence || typeof eventEvidence !== 'object') {
    throw new LIVE_MECHANICS_TYPE_ERROR('live hypothesis provider requires the current roster, native/page mapping and same-response event evidence');
  }
  if (eventEvidence.cursor?.status !== 'contiguous_response_batch_only'
      || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(eventEvidence.cursor.sinceLogId)
      || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(eventEvidence.cursor.lastLogId)
      || eventEvidence.cursor.sinceLogId > eventEvidence.cursor.lastLogId
      || LIVE_MECHANICS_STRING(eventEvidence.matchId) !== LIVE_MECHANICS_STRING(matchId)
      || LIVE_MECHANICS_NUMBER(eventEvidence.turnNo) !== LIVE_MECHANICS_NUMBER(turnNo)
      || !LIVE_MECHANICS_ARRAY_IS_ARRAY(eventEvidence.logRows)
      || !LIVE_MECHANICS_ARRAY_IS_ARRAY(eventEvidence.supportObservations)
      || (eventEvidence.effectObservations != null
        && !LIVE_MECHANICS_ARRAY_IS_ARRAY(eventEvidence.effectObservations))
      || (eventEvidence.attackObservations != null
        && !LIVE_MECHANICS_ARRAY_IS_ARRAY(eventEvidence.attackObservations))) return null;

  const nativeByBattleKey = new LIVE_MECHANICS_MAP();
  const nativeMappingEntries = liveMechanicsObjectEntries(nativeIdToBattleKey);
  for (let mappingIndex = 0; mappingIndex < nativeMappingEntries.length; mappingIndex += 1) {
    const mappingEntry = nativeMappingEntries[mappingIndex];
    const nativeId = mappingEntry[0];
    const battleKeyValue = mappingEntry[1];
    const battleKey = LIVE_MECHANICS_STRING(battleKeyValue ?? '');
    if (!nativeId || !battleKey || liveMechanicsMapHas(nativeByBattleKey, battleKey)
        || liveMechanicsArrayIncludes(liveMechanicsMapValuesArray(nativeByBattleKey), LIVE_MECHANICS_STRING(nativeId))) {
      throw new LIVE_MECHANICS_TYPE_ERROR('live hypothesis provider requires a one-to-one native id / page battle-key map');
    }
    liveMechanicsMapSet(nativeByBattleKey, battleKey, LIVE_MECHANICS_STRING(nativeId));
  }
  const unitsById = new LIVE_MECHANICS_MAP();
  for (let rosterIndex = 0; rosterIndex < currentRoster.length; rosterIndex += 1) {
    const unit = currentRoster[rosterIndex];
    liveMechanicsMapSet(unitsById, LIVE_MECHANICS_STRING(unit?.id ?? ''), unit);
  }
  const sourceLogById = indexSourceLogRows(eventEvidence.logRows);
  if (sourceLogById === null) return null;
  const historicalFrostfireRates = FrostfireProfiles.historicalFrostfireRateCandidates().rates;
  const historicalAegisFrostfireProfile = FrostfireProfiles.historicalAegisEventRateCandidates();
  const historicalAegisFrostfireRates = historicalAegisFrostfireProfile.rates;
  const latestAegisByRecipient = new LIVE_MECHANICS_MAP();
  const sourcePresentActiveAegisEvidenceRefs = [];
  const statusSensitivityByMechanicRecipient = new LIVE_MECHANICS_MAP();
  const frostfireSensitivityByRecipient = new LIVE_MECHANICS_MAP();
  const tauntCandidateEvents = [];
  const seenTauntCandidateLogIds = new LIVE_MECHANICS_SET();
  const incompleteStatusRecipients = new LIVE_MECHANICS_SET();
  let hasUnscopedIncompleteStatusObservation = false;
  const judgmentSealSensitivityByRecipient = new LIVE_MECHANICS_MAP();
  let judgmentSealAttackCandidateCount = 0;
  const elementalDominionAttackCandidateEvents = [];
  let elementalDominionAttackCandidateCount = 0;
  const judgmentSealStatusObservationPairs = liveMechanicsArrayFlatMap(eventEvidence.effectObservations || [], row => {
    const source = readOwnDataValue(row, 'source');
    const kind = readOwnDataValue(row, 'kind');
    const rowMatchId = readOwnDataValue(row, 'matchId');
    const logId = readOwnDataValue(row, 'logId');
    const temporalScope = readOwnDataValue(row, 'temporalScope');
    if (!(source.valid && source.value === 'pvp_battle_state.php'
        && kind.valid && kind.value === 'status'
        && rowMatchId.valid && rowMatchId.value === LIVE_MECHANICS_NUMBER(matchId)
        && logId.valid && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logId.value)
        && logId.value > eventEvidence.cursor.sinceLogId
        && logId.value <= eventEvidence.cursor.lastLogId
        && temporalScope.valid
        && temporalScope.value === 'event_application_or_refresh_requires_lifecycle_reducer')) return [];
    // A missing actor does not make the recipient unknowable. Retain a
    // target-only blocker when that target maps to a same-response roster
    // participant; if no target can be established, retain a global blocker
    // rather than allowing an unrelated actor/recipient guess to hide it.
    const actor = readOwnDataValue(row, 'actor');
    const target = readOwnDataValue(row, 'target');
    const actorKey = actor.valid ? readObservationUnitKey(actor.value) : null;
    const targetKey = target.valid ? readObservationUnitKey(target.value) : null;
    const actorId = actorKey ? liveMechanicsMapGet(nativeByBattleKey, actorKey) : null;
    const mappedTargetId = targetKey ? liveMechanicsMapGet(nativeByBattleKey, targetKey) : null;
    const recipient = mappedTargetId ? liveMechanicsMapGet(unitsById, mappedTargetId) : null;
    const targetSide = target.valid ? readOwnDataValue(target.value, 'side') : { valid: false };
    const targetId = recipient && targetSide.valid && targetSide.value === recipient.side
      ? mappedTargetId : null;

    // R246 may emit a status observation without a qualifying source log
    // detail/formula row. It is still same-response evidence that some status
    // may have been applied or refreshed, but cannot support a mechanic
    // classification. Preserve it as a target-scoped blocker (or a global
    // blocker when the target is unknown) instead of silently dropping it.
    const sourceLog = liveMechanicsMapGet(sourceLogById, logId.value);
    const sourceLogQualifies = !!sourceLog
      && sourceLog.kind === 'status'
      && sourceLog.hasDetails === true
      && sourceLog.hasFormula === true;
    if (!sourceLogQualifies) {
      return [{
        logId: logId.value,
        actorId,
        targetId,
        effectName: null,
        effectSourceStatus: null,
        effectSourceField: null,
        effectSourceFieldState: null
      }];
    }

    // Preserve the event's own classification and field provenance only
    // after the matching source log has passed its status/detail/formula
    // contract. A positively identified Poison/Bleed/Burn/Taunt event has a
    // separate Engine state path and is not evidence that this recipient
    // already has a Judgment Seal damage_taken modifier. Missing, ambiguous
    // or unknown classifications stay in the conservative status index.
    const effectName = readOwnDataValue(row, 'effect');
    const effectSource = readOwnDataValue(row, 'effectSource');
    const effectSourceStatus = effectSource.valid
      ? readOwnDataValue(effectSource.value, 'status') : { valid: false };
    const effectSourceField = effectSource.valid
      ? readOwnDataValue(effectSource.value, 'field') : { valid: false };
    const effectSourceFieldState = effectSource.valid
      ? readOwnDataValue(effectSource.value, 'fieldState') : { valid: false };
    return [{
      logId: logId.value,
      actorId,
      targetId,
      effectName: effectName.valid && typeof effectName.value === 'string'
        && liveMechanicsStringTrim(effectName.value) ? effectName.value : null,
      effectSourceStatus: effectSourceStatus.valid ? effectSourceStatus.value : null,
      effectSourceField: effectSourceField.valid ? effectSourceField.value : null,
      effectSourceFieldState: effectSourceFieldState.valid ? effectSourceFieldState.value : null
    }];
  });

  // R246 same-response support rows bind actor, target, skill and log cursor.
  // Use only the maintained Aegis mechanic with an explicit Engine state
  // contract; do not invent arbitrary effect objects from untyped page fields.
const seenAegisLogIds = new LIVE_MECHANICS_SET();
const aegisObservedLogIds = [];
  for (let rowIndex = 0; rowIndex < eventEvidence.supportObservations.length; rowIndex += 1) {
    const row = eventEvidence.supportObservations[rowIndex];
    const resolved = resolveAegisInterventionRow(
      row, eventEvidence.cursor, sourceLogById, nativeByBattleKey, unitsById);
    if (!resolved.recognized) continue;
    // A recognized Aegis row is part of the same response contract. An
    // incomplete identity, duplicate cursor or unmappable participant
    // invalidates the full set; it cannot be silently skipped while other
    // rows generate a partial Aegis/Party AP scenario product.
    if (!resolved.valid || liveMechanicsSetHas(seenAegisLogIds, resolved.logId)) return null;
    liveMechanicsSetAdd(seenAegisLogIds, resolved.logId);
    liveMechanicsArrayAppend(aegisObservedLogIds, resolved.logId);
    const {
      logId, protectorId, recipientId, skillName, observedProtectorActions,
      protector, recipient
    } = resolved;

    // An explicitly present ledger, including [], is source state and is never
    // overwritten. Validate it with the maintained Engine contract; an active
    // matching protector relation still supports the independent overkill
    // allocation alternatives even though no duration hypothesis is needed.
    if (liveMechanicsHasOwn(recipient, 'aegisProtections')) {
      let links;
      try {
        links = Effects.validateAegisProtectionState(recipient);
      } catch (_) {
        // A malformed source-present ledger is not a basis for any hypothesis.
        return null;
      }
      if (liveMechanicsArraySome(links, link => LIVE_MECHANICS_STRING(link.protectorId) === protectorId
          && link.actionsRemaining > 0)) {
        const evidenceRef = liveRef(matchId, logId);
        let alreadyPresent = false;
        for (let refIndex = 0; refIndex < sourcePresentActiveAegisEvidenceRefs.length; refIndex += 1) {
          if (sourcePresentActiveAegisEvidenceRefs[refIndex] === evidenceRef) {
            alreadyPresent = true;
            break;
          }
        }
        if (!alreadyPresent) {
          liveMechanicsArrayAppend(sourcePresentActiveAegisEvidenceRefs, evidenceRef);
        }
      }
      continue;
    }
    const prior = liveMechanicsMapGet(latestAegisByRecipient, recipientId);
    // The Engine permits refresh only for the same protector/recipient pair.
    // A different protector on an unresolved recipient has no established
    // replacement priority; never let a later row erase the earlier relation.
    if (prior && prior.protectorId !== protectorId) return null;
    if (!prior || logId > prior.logId) {
      liveMechanicsMapSet(latestAegisByRecipient, recipientId, {
        logId,
        protectorId,
        recipientId,
        skillName,
        observedProtectorActions
      });
    }
  }

  const aegisHypothesisGroups = liveMechanicsArrayFilter(liveMechanicsArrayMap(
    liveMechanicsArraySort(liveMechanicsMapValuesArray(latestAegisByRecipient),
      (a, b) => a.logId - b.logId),
    row => {
      const evidenceRef = liveRef(matchId, row.logId);
      const observedActions = row.observedProtectorActions || 0;
      const isExtendedDuration = actionsRemaining => actionsRemaining > 1
        || (observedActions > 0 && actionsRemaining > 0);
      const link = actionsRemaining => [{
        protectorId: row.protectorId,
        actionsRemaining,
        // A two-action link is legal only under the Engine's explicit
        // Sacred Oath extension flag. If one protector action was already
        // observed, a one-action remainder can still be the extended world.
        sacredOathExtended: isExtendedDuration(actionsRemaining),
        source: row.skillName
      }];
      const remainingCandidates = [
        0,
        LIVE_MECHANICS_MATH_MAX(0, 1 - observedActions),
        LIVE_MECHANICS_MATH_MAX(0, 2 - observedActions)
      ];
      const remaining = [];
      for (let candidateIndex = 0; candidateIndex < remainingCandidates.length; candidateIndex += 1) {
        const candidate = remainingCandidates[candidateIndex];
        let duplicate = false;
        for (let existingIndex = 0; existingIndex < remaining.length; existingIndex += 1) {
          if (remaining[existingIndex] === candidate) { duplicate = true; break; }
        }
        if (!duplicate) liveMechanicsArrayAppend(remaining, candidate);
      }
      const options = liveMechanicsArrayMap(remaining, actionsRemaining => ({
        id: actionsRemaining === 0 ? 'no-active-protection-at-current-cursor'
          : 'protector-action-duration-' + actionsRemaining,
        assumption: actionsRemaining === 0
          ? 'The logged intervention has expired or is no longer active at the current state cursor.'
          : isExtendedDuration(actionsRemaining)
            ? 'Simulator alternative: an unobserved Sacred Oath extension may have granted two protector-owned actions; after '
              + observedActions + ' observed protector action(s), ' + actionsRemaining
              + ' may remain. Extension eligibility and state are not established.'
            : 'The logged actor may protect the logged recipient for ' + actionsRemaining
              + ' further observed protector-owned action(s); unobserved events may shorten this window.',
        evidenceClass: isExtendedDuration(actionsRemaining)
          ? 'simulator_assumption'
          : actionsRemaining === 1 ? 'cross_source_inference' : 'simulator_assumption',
        confidenceBand: 'unrated',
        evidenceRefs: [evidenceRef],
        patches: [{
          unitId: row.recipientId,
          path: ['aegisProtections'],
          op: 'set',
          value: actionsRemaining === 0 ? [] : link(actionsRemaining)
        }]
      }));
      if (options.length < 2) return null;
      return {
        id: 'aegis-recipient-' + row.recipientId + '-' + row.logId,
        rationale: 'A same-response or retained match-scoped Aegis actor/target log is known. The Engine roster still lacks an observed recipient protection ledger; candidate duration alternatives are reduced only by subsequent actor-bound action logs and remain hypotheses.',
        evidenceRefs: [evidenceRef],
        options
      };
    }), value => !!value);

  // R423 requires a whole-roster own-data Aegis ledger, but the maintained
  // R244 adapter currently does not project that field. A logged Aegis event
  // gives us a same-match anchor for bounded alternatives on other living
  // same-side recipients; it does not prove those recipients are unprotected.
  // Preserve source-present ledgers, reject inherited/accessor/malformed state,
  // and make every synthesized ledger an explicit simulator assumption.
  const aegisRosterLedgerHypothesisGroups = [];
  const aegisRosterLedgerScaffoldPatches = [];
  const aegisRosterLedgerNoForeignPatches = [];
  const aegisRosterLedgerMaxProtectionPatches = [];
  const aegisRosterLedgerUnknownIds = [];
  const aegisActor = liveMechanicsMapGet(unitsById, actorId);
  const aegisActorSide = readOwnNonemptyText(aegisActor, 'side');
  const aegisEventEvidenceRefs = [];
  for (let logIndex = 0; logIndex < aegisObservedLogIds.length; logIndex += 1) {
    liveMechanicsArrayAppend(aegisEventEvidenceRefs, liveRef(matchId, aegisObservedLogIds[logIndex]));
  }
  if (aegisObservedLogIds.length > 0) {
    const eventRecipientIds = latestAegisByRecipient;
    const knownLivingSameSidePaladinIds = [];
    for (let protectorIndex = 0; protectorIndex < currentRoster.length; protectorIndex += 1) {
      const protector = currentRoster[protectorIndex];
      if (!protector || typeof protector !== 'object' || LIVE_MECHANICS_ARRAY_IS_ARRAY(protector)) return null;
      const protectorIdValue = readOwnNonemptyText(protector, 'id');
      const protectorSide = readOwnNonemptyText(protector, 'side');
      if (!protectorIdValue || !aegisActorSide || protectorSide !== aegisActorSide) continue;
      const protectorVacant = readOwnDataValue(protector, 'slotVacant');
      const protectorAlive = readOwnDataValue(protector, 'alive');
      const protectorHp = readOwnDataValue(protector, 'hp');
      if ((protectorVacant.present && (!protectorVacant.valid || typeof protectorVacant.value !== 'boolean'))
          || (protectorVacant.valid && protectorVacant.value === true)
          || !protectorAlive.valid || protectorAlive.value !== true
          || !protectorHp.valid || typeof protectorHp.value !== 'number'
          || !LIVE_MECHANICS_NUMBER_IS_FINITE(protectorHp.value) || protectorHp.value <= 0
          || readProjectedCombatClass(protector) !== 'Paladin') continue;
      const protectorId = LIVE_MECHANICS_STRING(protectorIdValue);
      let duplicate = false;
      for (let seenIndex = 0; seenIndex < knownLivingSameSidePaladinIds.length; seenIndex += 1) {
        if (knownLivingSameSidePaladinIds[seenIndex] === protectorId) duplicate = true;
      }
      if (!duplicate) liveMechanicsArrayAppend(knownLivingSameSidePaladinIds, protectorId);
    }

    let anyPossibleForeignProtection = false;
    for (let rosterIndex = 0; rosterIndex < currentRoster.length; rosterIndex += 1) {
      const unit = currentRoster[rosterIndex];
      if (!unit || typeof unit !== 'object' || LIVE_MECHANICS_ARRAY_IS_ARRAY(unit)) return null;
      const unitIdValue = readOwnNonemptyText(unit, 'id');
      if (!unitIdValue) return null;
      const unitId = LIVE_MECHANICS_STRING(unitIdValue);
      let ownLedger;
      try {
        ownLedger = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'aegisProtections');
      } catch (_reflectionError) {
        return null;
      }
      if (ownLedger) {
        if (!hasOwnDataDescriptorValue(ownLedger) || ownLedger.enumerable !== true
            || !LIVE_MECHANICS_ARRAY_IS_ARRAY(ownLedger.value)) return null;
        try {
          Effects.validateAegisProtectionState(unit);
        } catch (_invalidSourceLedger) {
          return null;
        }
        continue;
      }
      // An inherited ledger is not an absent ledger. Nor is an accessor,
      // malformed knownness sidecar or failed prototype inspection evidence
      // that the current source contains no protection.
      let prototype;
      try {
        prototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(unit);
        for (let depth = 0; prototype !== null; depth += 1) {
          if (depth >= 64
              || LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(prototype, 'aegisProtections')) {
            return null;
          }
          prototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(prototype);
        }
      } catch (_prototypeFailure) {
        return null;
      }
      const sourceStates = readOwnDataValue(unit, 'sourceFieldStates');
      if (sourceStates.present) {
        if (!sourceStates.valid || !sourceStates.value
            || typeof sourceStates.value !== 'object'
            || LIVE_MECHANICS_ARRAY_IS_ARRAY(sourceStates.value)) return null;
        let stateDescriptor;
        try {
          stateDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(
            sourceStates.value, 'aegisProtections'
          );
        } catch (_stateReflectionFailure) {
          return null;
        }
        if (stateDescriptor) {
          if (!hasOwnDataDescriptorValue(stateDescriptor) || stateDescriptor.enumerable !== true
              || typeof stateDescriptor.value !== 'string') return null;
          // Only an explicit source-absent tag can be treated as known absent.
          // Other source-present/unknown states must not be converted to [].
          if (stateDescriptor.value !== 'absent') return null;
        }
      }

      const slotVacant = readOwnDataValue(unit, 'slotVacant');
      if (slotVacant.present && (!slotVacant.valid || typeof slotVacant.value !== 'boolean')) return null;
      if (slotVacant.valid && slotVacant.value === true) continue;
      const side = readOwnNonemptyText(unit, 'side');
      const alive = readOwnDataValue(unit, 'alive');
      const hp = readOwnDataValue(unit, 'hp');
      const targetableSameSideRecipient = Boolean(unitId !== actorId
        && side && aegisActorSide && side === aegisActorSide
        && alive.valid && alive.value === true
        && hp.valid && typeof hp.value === 'number'
        && LIVE_MECHANICS_NUMBER_IS_FINITE(hp.value) && hp.value > 0);

      if (liveMechanicsMapHas(eventRecipientIds, unitId)) {
        const latest = liveMechanicsMapGet(eventRecipientIds, unitId);
        const expectedGroupId = 'aegis-recipient-' + unitId + '-' + latest.logId;
        let hasDurationGroup = false;
        for (let groupIndex = 0; groupIndex < aegisHypothesisGroups.length; groupIndex += 1) {
          if (aegisHypothesisGroups[groupIndex].id === expectedGroupId) {
            hasDurationGroup = true;
            break;
          }
        }
        if (!hasDurationGroup) {
          // A fully consumed event has one remaining state (expired). It still
          // needs an explicit [] ledger in every world so R423 can validate the
          // entire roster; this is the action-cursor-derived expiry, not a guess.
          liveMechanicsArrayAppend(aegisRosterLedgerScaffoldPatches, {
            unitId, path: ['aegisProtections'], op: 'set', value: []
          });
        }
        continue;
      }
      if (!targetableSameSideRecipient) {
        // Enemy/defeated rows need structural ledgers for strict R423 roster
        // validation, but those arrays are scenario scaffolding, not evidence
        // that any current response showed an empty protection state.
        liveMechanicsArrayAppend(aegisRosterLedgerScaffoldPatches, {
          unitId, path: ['aegisProtections'], op: 'set', value: []
        });
        continue;
      }

      liveMechanicsArrayAppend(aegisRosterLedgerNoForeignPatches, {
        unitId, path: ['aegisProtections'], op: 'set', value: []
      });
      const possibleLinks = [];
      for (let protectorIndex = 0; protectorIndex < knownLivingSameSidePaladinIds.length; protectorIndex += 1) {
        const protectorId = knownLivingSameSidePaladinIds[protectorIndex];
        if (protectorId === unitId) continue;
        liveMechanicsArrayAppend(possibleLinks, {
          protectorId,
          actionsRemaining: 1,
          sacredOathExtended: false,
          source: 'Aegis Intervention'
        });
      }
      if (possibleLinks.length > 0) {
        anyPossibleForeignProtection = true;
        // Missing ledgers are mechanically relevant only when a different
        // known living same-side Paladin could protect this eligible recipient.
        liveMechanicsArrayAppend(aegisRosterLedgerUnknownIds, unitId);
        liveMechanicsArrayAppend(aegisRosterLedgerMaxProtectionPatches, {
          unitId, path: ['aegisProtections'], op: 'set', value: possibleLinks
        });
      } else {
        // No other eligible Paladin can protect this recipient in the current
        // modeled roster, so an empty ledger is a structural scenario fact,
        // not an unresolved recipient-domain alternative.
        liveMechanicsArrayAppend(aegisRosterLedgerScaffoldPatches, {
          unitId, path: ['aegisProtections'], op: 'set', value: []
        });
      }
    }

    if (anyPossibleForeignProtection) {
      const noForeignPatches = [];
      const maxProtectionPatches = [];
      for (let patchIndex = 0; patchIndex < aegisRosterLedgerScaffoldPatches.length; patchIndex += 1) {
        liveMechanicsArrayAppend(noForeignPatches, aegisRosterLedgerScaffoldPatches[patchIndex]);
        liveMechanicsArrayAppend(maxProtectionPatches, aegisRosterLedgerScaffoldPatches[patchIndex]);
      }
      for (let patchIndex = 0; patchIndex < aegisRosterLedgerNoForeignPatches.length; patchIndex += 1) {
        liveMechanicsArrayAppend(noForeignPatches, aegisRosterLedgerNoForeignPatches[patchIndex]);
      }
      for (let patchIndex = 0; patchIndex < aegisRosterLedgerMaxProtectionPatches.length; patchIndex += 1) {
        liveMechanicsArrayAppend(maxProtectionPatches, aegisRosterLedgerMaxProtectionPatches[patchIndex]);
      }
      liveMechanicsArrayAppend(aegisRosterLedgerHypothesisGroups, {
        id: 'aegis-unprojected-whole-roster-ledger-envelope',
        rationale: 'The R244 roster omits one or more same-response Aegis ledgers. Keep one bounded whole-roster sensitivity dimension: no unprojected same-side recipient has a foreign link versus every known living same-side Paladin could have an active one-action link to each unprojected recipient. Intermediate recipient subsets, single-protector ownership, duration/refresh, self-protection chronology and overlapping-link semantics remain unmodeled; neither option is an observation.',
        evidenceRefs: aegisEventEvidenceRefs,
        options: [
          {
            id: 'no_unprojected_foreign_protection',
            assumption: 'Simulator assumption: no unprojected same-side recipient has a foreign Aegis link.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs: aegisEventEvidenceRefs,
            patches: noForeignPatches
          },
          {
            id: 'maximal_known_paladin_protection_envelope',
            assumption: 'Simulator sensitivity envelope: every known living same-side Paladin may have an active Aegis link on each unprojected same-side recipient other than itself. This is a conservative boundary world, not a claim that simultaneous links actually exist.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs: aegisEventEvidenceRefs,
            patches: maxProtectionPatches
          }
        ]
      });
    } else {
      // No unprojected same-side recipient can have a foreign link under the
      // available roster. Keep its explicit-empty ledger only as scenario
      // scaffolding so strict R423 can validate the cloned whole roster.
      for (let patchIndex = 0; patchIndex < aegisRosterLedgerNoForeignPatches.length; patchIndex += 1) {
        liveMechanicsArrayAppend(
          aegisRosterLedgerScaffoldPatches,
          aegisRosterLedgerNoForeignPatches[patchIndex]
        );
      }
    }
  }

  // Redirect/overkill allocation has no source-backed rule. Keep the two
  // explicit allocation alternatives in the same live Engine hypothesis path
  // as the observed recipient relation; they are simulator assumptions only.
  const aegisOverkillEvidenceRefs = [];
  const aegisOverkillEvidenceRefSet = new LIVE_MECHANICS_SET();
  for (let groupIndex = 0; groupIndex < aegisHypothesisGroups.length; groupIndex += 1) {
    const groupRefs = aegisHypothesisGroups[groupIndex].evidenceRefs;
    for (let refIndex = 0; refIndex < groupRefs.length; refIndex += 1) {
      const evidenceRef = groupRefs[refIndex];
      if (!liveMechanicsSetHas(aegisOverkillEvidenceRefSet, evidenceRef)) {
        liveMechanicsSetAdd(aegisOverkillEvidenceRefSet, evidenceRef);
        liveMechanicsArrayAppend(aegisOverkillEvidenceRefs, evidenceRef);
      }
    }
  }
  for (let refIndex = 0; refIndex < sourcePresentActiveAegisEvidenceRefs.length; refIndex += 1) {
    const evidenceRef = sourcePresentActiveAegisEvidenceRefs[refIndex];
    if (!liveMechanicsSetHas(aegisOverkillEvidenceRefSet, evidenceRef)) {
      liveMechanicsSetAdd(aegisOverkillEvidenceRefSet, evidenceRef);
      liveMechanicsArrayAppend(aegisOverkillEvidenceRefs, evidenceRef);
    }
  }
  liveMechanicsArraySort(aegisOverkillEvidenceRefs,
    (left, right) => left === right ? 0 : left < right ? -1 : 1);
  let aegisOverkillPolicyGroups = aegisOverkillEvidenceRefs.length === 0 ? [] : [{
    id: 'aegis-redirect-overkill-allocation',
    rationale: 'The maintained Engine preserves the incoming 50/50 floor/remainder split and rejects when either participant share exceeds available HP. No source evidence selects cap versus overflow redistribution; both are explicit simulator-only alternatives and carry no probability.',
    evidenceRefs: aegisOverkillEvidenceRefs,
    options: [
      {
        id: 'cap_each_participant_at_available_hp',
        assumption: 'Simulator assumption: retain each initial half-share and cap that participant at available HP; damage in excess of both participants’ capacities is discarded.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: aegisOverkillEvidenceRefs,
        patches: [],
        engineAssumptions: { aegisOverkillPolicy: 'cap_at_each_participant_hp' }
      },
      {
        id: 'redistribute_overflow_to_other_participant',
        assumption: 'Simulator assumption: retain the initial half-share, then transfer only a participant’s excess share to the other participant; any amount beyond both participants’ remaining HP is discarded.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: aegisOverkillEvidenceRefs,
        patches: [],
        engineAssumptions: { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' }
      }
    ]
  }];

  // R246 status observations describe an application or refresh. The maintained
  // Engine preserves the larger existing clock for both Poison and Bleed, so
  // event duration is not a bound on current remaining state. Keep such rows
  // visible as unmodeled mechanics instead of inventing a finite clock range.
  const unmodeledByMechanicTarget = new LIVE_MECHANICS_MAP();
  function recordUnmodeledMechanic(mechanic, recipientId, logId, rationale,
    sourceActorId = null, disposition = 'unbounded_application_or_refresh_clock',
    targetScope = 'recipient', additionalEvidenceRefs = []) {
    const hasRecipientTarget = targetScope === 'recipient'
      && typeof recipientId === 'string' && liveMechanicsStringTrim(recipientId).length > 0;
    const hasGlobalTarget = targetScope === 'global' && recipientId == null;
    if (!hasRecipientTarget && !hasGlobalTarget) {
      throw new LIVE_MECHANICS_TYPE_ERROR('unmodeled mechanic target must be a known recipient or explicitly global');
    }
    const key = liveMechanicsJsonStringify([
      mechanic, targetScope, hasGlobalTarget ? null : recipientId, sourceActorId ?? '', disposition
    ]);
    let unmodeled = liveMechanicsMapGet(unmodeledByMechanicTarget, key);
    if (!unmodeled) {
      unmodeled = {
        mechanic,
        ...(hasGlobalTarget ? { targetScope: 'global', recipientId: null } : { recipientId }),
        ...(sourceActorId == null ? {} : { sourceActorId }),
        disposition,
        rationale,
        eventLogIds: [],
        evidenceRefs: []
      };
      liveMechanicsMapSet(unmodeledByMechanicTarget, key, unmodeled);
    }
    if (!liveMechanicsArrayIncludes(unmodeled.eventLogIds, logId)) liveMechanicsArrayAppend(unmodeled.eventLogIds, logId);
    const evidenceRef = liveRef(matchId, logId);
    if (!liveMechanicsArrayIncludes(unmodeled.evidenceRefs, evidenceRef)) liveMechanicsArrayAppend(unmodeled.evidenceRefs, evidenceRef);
    for (let refIndex = 0; refIndex < additionalEvidenceRefs.length; refIndex += 1) {
      const additionalRef = additionalEvidenceRefs[refIndex];
      if (typeof additionalRef !== 'string' || !liveMechanicsStringTrim(additionalRef)) {
        throw new LIVE_MECHANICS_TYPE_ERROR('additional unmodeled evidence refs must be nonempty strings');
      }
      if (!liveMechanicsArrayIncludes(unmodeled.evidenceRefs, additionalRef)) {
        liveMechanicsArrayAppend(unmodeled.evidenceRefs, additionalRef);
      }
    }
    return true;
  }

  if (aegisRosterLedgerUnknownIds.length > 0) {
    // The exact event row anchors the current match, not every roster ledger.
    // Preserve this gap as unmodeled so scenario scores remain conditional and
    // can never qualify live submission or calibrated probabilities.
    for (let logIndex = 0; logIndex < aegisObservedLogIds.length; logIndex += 1) {
      const logId = aegisObservedLogIds[logIndex];
      recordUnmodeledMechanic(
        'Aegis Intervention', null, logId,
        'R244 does not project every combatant aegisProtections ledger. Per-recipient no-foreign/known-Paladin alternatives are bounded simulator assumptions only; own-protector state, other duration/refresh history and simultaneous foreign-protector overlap remain unmodeled.',
        actorId,
        'whole_roster_aegis_ledgers_not_projected',
        'global'
      );
    }
  }

  function recordIncompleteStatusObservation(row, disposition, rationale, forceUnclassified = false) {
    const pair = liveMechanicsArrayFind(judgmentSealStatusObservationPairs,
      candidate => candidate.logId === row.logId);
    if (!pair) return false;
    if (pair.targetId == null) hasUnscopedIncompleteStatusObservation = true;
    else liveMechanicsSetAdd(incompleteStatusRecipients, pair.targetId);
    const knownMechanic = !forceUnclassified && liveMechanicsArrayIncludes([
      'Poison', 'Bleed', 'Burn', 'Judgment Seal', 'Death Mark', 'Taunt', 'Frostfire', 'Elemental Dominion'
    ], pair.effectName)
      && pair.effectSourceStatus === 'single_field'
      && liveMechanicsArrayIncludes(['effect', 'curse', 'status'], pair.effectSourceField)
      && pair.effectSourceFieldState === 'nonempty_string';
    recordUnmodeledMechanic(
      knownMechanic ? pair.effectName : 'Unclassified status',
      pair.targetId,
      pair.logId,
      rationale,
      pair.actorId,
      disposition,
      pair.targetId == null ? 'global' : 'recipient'
    );
    return true;
  }

  const effectObservationRows = eventEvidence.effectObservations || [];
  let lastTauntEffectObservationLogId = null;
  for (let rowIndex = 0; rowIndex < effectObservationRows.length; rowIndex += 1) {
    const row = effectObservationRows[rowIndex];
    const effectSource = row?.effectSource;
    const durationSource = row?.durationFullTurnsSource;
    const sourceLog = row && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.logId)
      ? liveMechanicsMapGet(sourceLogById, row.logId) : null;

    // Unjoined same-response status observations are already retained by the
    // Seal competing-status index above as a target-only/global blocker. Do
    // not let this older typed-effect validator discard that disposition or
    // convert the incomplete join into an unconditional full-set failure.
    const unjoinedStatusObservation = row
      && row.source === 'pvp_battle_state.php'
      && row.kind === 'status'
      && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.matchId) && row.matchId === LIVE_MECHANICS_NUMBER(matchId)
      && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.logId)
      && row.logId > eventEvidence.cursor.sinceLogId
      && row.logId <= eventEvidence.cursor.lastLogId
      && row.temporalScope === 'event_application_or_refresh_requires_lifecycle_reducer'
      && (!sourceLog || sourceLog.kind !== 'status'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true);
    if (unjoinedStatusObservation) {
      if (!recordIncompleteStatusObservation(
        row,
        'source_status_join_unresolved',
        'A same-response status observation has no qualifying source status/detail/formula join. It remains unclassified coverage and a target-scoped/global blocker; no typed state patch is emitted.',
        true
      )) return null;
      continue;
    }

    // The status index already preserves a target-only or global blocker when
    // a source-qualified status row lacks a complete actor/recipient identity.
    // Keep that row in unmodeled coverage rather than turning the incomplete
    // identity into a full-response failure in the older typed-effect path.
    if (row && row.kind === 'status'
        && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.logId)
        && liveMechanicsArraySome(judgmentSealStatusObservationPairs, pair => pair.logId === row.logId)) {
      const statusPair = liveMechanicsArrayFind(judgmentSealStatusObservationPairs,
        pair => pair.logId === row.logId);
      const actor = readOwnDataValue(row, 'actor');
      const actorSide = actor.valid ? readOwnDataValue(actor.value, 'side') : { valid: false };
      const sourceActor = statusPair.actorId ? liveMechanicsMapGet(unitsById, statusPair.actorId) : null;
      const actorBound = !!sourceActor && actorSide.valid && actorSide.value === sourceActor.side;
      // A source-qualified row with no mapped recipient cannot be scoped
      // conservatively to any participant; fail the full typed-event set closed.
      // A mapped recipient with an incomplete actor remains usable as a
      // recipient-scoped blocker. Formula-less/unjoined rows are handled above
      // and may still be retained as explicitly global diagnostic evidence.
      if (statusPair.targetId == null) return null;
      if (!actorBound) {
        if (!recordIncompleteStatusObservation(
          row,
          'participant_identity_incomplete',
          'A source-qualified status event has a mapped recipient but cannot bind its source actor to the same-response roster. Preserve the recipient-scoped blocker and do not synthesize typed state.'
        )) return null;
        continue;
      }
    }

    const potentialStatusEffectRow = row
      && row.source === 'pvp_battle_state.php'
      && liveMechanicsArrayIncludes(['passive', 'status'], row.kind)
      && row.temporalScope === 'event_application_or_refresh_requires_lifecycle_reducer'
      && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.matchId) && row.matchId === LIVE_MECHANICS_NUMBER(matchId)
      && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.logId)
      && row.logId > eventEvidence.cursor.sinceLogId
      && row.logId <= eventEvidence.cursor.lastLogId
      && (row.effect === 'Poison' || row.effect === 'Bleed' || row.effect === 'Burn'
        || row.effect === 'Judgment Seal' || row.effect === 'Taunt' || row.effect === 'Frostfire'
        || row.effect === 'Elemental Dominion' || row.effect === 'Death Mark'
        || effectSource?.status === 'ambiguous_multiple_fields');
    if (potentialStatusEffectRow) {
      const actorId = typeof row.actor?.key === 'string'
        ? liveMechanicsMapGet(nativeByBattleKey, row.actor.key) : null;
      const recipientId = typeof row.target?.key === 'string'
        ? liveMechanicsMapGet(nativeByBattleKey, row.target.key) : null;
      const actor = actorId ? liveMechanicsMapGet(unitsById, actorId) : null;
      const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
      if (!sourceLog || sourceLog.kind !== row.kind
          || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
          || !actor || !recipient
          || row.actor.side !== actor.side || row.target.side !== recipient.side) {
        return null;
      }
    }
    if (!row || !sourceLog
        || sourceLog.kind !== row.kind || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
        || row.source !== 'pvp_battle_state.php'
        || !liveMechanicsArrayIncludes(['passive', 'status'], row.kind)
        || row.temporalScope !== 'event_application_or_refresh_requires_lifecycle_reducer'
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.matchId) || row.matchId !== LIVE_MECHANICS_NUMBER(matchId)
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.logId)
        || row.logId <= eventEvidence.cursor.sinceLogId
        || row.logId > eventEvidence.cursor.lastLogId
        || typeof row.actor?.key !== 'string' || !liveMechanicsStringTrim(row.actor.key)
        || !liveMechanicsArrayIncludes(['ally', 'enemy'], row.actor.side)
        || typeof row.target?.key !== 'string' || !liveMechanicsStringTrim(row.target.key)
        || !liveMechanicsArrayIncludes(['ally', 'enemy'], row.target.side)) continue;

    // An ambiguous classification alias cannot be promoted into any typed
    // mechanic. Preserve it as an unclassified blocker for its known recipient;
    // an unmappable recipient invalidates the whole candidate set.
    if (effectSource?.status === 'ambiguous_multiple_fields') {
      if (row.effect === 'Stun') {
        const stunPair = liveMechanicsArrayFind(judgmentSealStatusObservationPairs,
          pair => pair.logId === row.logId);
        if (!stunPair || stunPair.targetId == null) return null;
        liveMechanicsSetAdd(incompleteStatusRecipients, stunPair.targetId);
        recordUnmodeledMechanic(
          'Stun', stunPair.targetId, row.logId,
          'The same-response Stun status row has multiple populated effect/curse/status aliases. Retain its mapped recipient as an incomplete Stun observation; do not choose an alias, assign a duration or create a counter patch.',
          stunPair.actorId, 'stun_effect_classification_unresolved'
        );
      } else if (!recordIncompleteStatusObservation(
        row,
        'source_status_classification_ambiguous',
        'The same-response status row has multiple populated effect/curse/status aliases. Retain it as unclassified recipient-scoped evidence and suppress status sensitivities for that recipient; do not choose an alias or duration.',
        true
      )) return null;
      continue;
    }
    // Duration aliases are equally unsafe: even a classified Poison/Bleed/Burn
    // event cannot supply a partial one-row clock sensitivity for this recipient.
    if (durationSource?.status === 'ambiguous_multiple_fields') {
      if (!recordIncompleteStatusObservation(
        row,
        'source_status_duration_ambiguous',
        'The same-response status row has multiple populated duration aliases. Retain it as unclassified recipient-scoped evidence and suppress status sensitivities for that recipient; do not choose a duration.',
        true
      )) return null;
      continue;
    }
    if (row.effect === 'Elemental Dominion') {
      if (effectSource?.status !== 'single_field'
          || !liveMechanicsArrayIncludes(['effect', 'curse', 'status'], effectSource.field)
          || effectSource.fieldState !== 'nonempty_string') return null;
      const sourceActorId = liveMechanicsMapGet(nativeByBattleKey, row.actor.key);
      const recipientId = liveMechanicsMapGet(nativeByBattleKey, row.target.key);
      const sourceActor = sourceActorId ? liveMechanicsMapGet(unitsById, sourceActorId) : null;
      const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
      if (!sourceActor || !recipient
          || row.actor.side !== sourceActor.side
          || row.target.side !== recipient.side) return null;
      recordUnmodeledMechanic(
        'Elemental Dominion',
        recipientId,
        row.logId,
        'A same-response Elemental Dominion status observation binds the caster and recipient, but its event duration is not the remaining applier-owned action clock and does not prove that both Engine riders are currently active. Preserve the event as unmodeled coverage; do not reconstruct or refresh the paired effects from the status label alone.',
        sourceActorId,
        'paired_rider_state_and_applier_clock_unresolved'
      );
      continue;
    }
    if (row.effect === 'Judgment Seal') {
      if (effectSource?.status !== 'single_field'
          || !liveMechanicsArrayIncludes(['effect', 'curse', 'status'], effectSource.field)
          || effectSource.fieldState !== 'nonempty_string'
          || durationSource?.status !== 'single_field'
          || !liveMechanicsArrayIncludes(['duration_full_turns', 'duration_turns'], durationSource.field)
          || durationSource.fieldState !== 'number_positive'
          || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.durationFullTurns)
          || row.durationFullTurns < 1) return null;
      const sourceActorId = liveMechanicsMapGet(nativeByBattleKey, row.actor.key);
      const recipientId = liveMechanicsMapGet(nativeByBattleKey, row.target.key);
      const sourceActor = sourceActorId ? liveMechanicsMapGet(unitsById, sourceActorId) : null;
      const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
      if (!sourceActor || !recipient
          || row.actor.side !== sourceActor.side
          || row.target.side !== recipient.side) return null;
      recordUnmodeledMechanic('Judgment Seal', recipientId, row.logId,
        'A same-response status event identifies a Judgment Seal candidate application and binds source actor, recipient, log cursor, and positive event-duration provenance. The event duration is not a remaining clock and does not prove the damage_taken modifier landed. The source-owned clock and applier-death expiry remain unresolved; no finite state patch or candidate is emitted.',
        sourceActorId, 'application_and_source_owned_clock_unresolved');
      continue;
    }
    if (row.effect === 'Death Mark') {
      if (effectSource?.status !== 'single_field'
          || !liveMechanicsArrayIncludes(['effect', 'curse', 'status'], effectSource.field)
          || effectSource.fieldState !== 'nonempty_string') return null;
      const sourceActorId = liveMechanicsMapGet(nativeByBattleKey, row.actor.key);
      const recipientId = liveMechanicsMapGet(nativeByBattleKey, row.target.key);
      const sourceActor = sourceActorId ? liveMechanicsMapGet(unitsById, sourceActorId) : null;
      const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
      if (!sourceActor || !recipient
          || row.actor.side !== sourceActor.side
          || row.target.side !== recipient.side
          || sourceActor.side === recipient.side) return null;

      recordUnmodeledMechanic(
        'Death Mark', recipientId, row.logId,
        'A same-response Death Mark status row binds a candidate applier, recipient, match and log cursor. The Engine rider catalogue defines an applier-owned 1.25 target mark consumed by that applier\'s next action, but the current R244 roster does not project targetMarks and this event duration is not the remaining applier-action clock. Preserve the event as unmodeled coverage; do not synthesize a mark or infer that it remains active at the decision cursor.',
        sourceActorId,
        'target_mark_state_and_applier_action_clock_unresolved',
        'recipient',
        ['data/skill_riders.json#Death Mark']
      );
      continue;
    }
    if (row.effect === 'Taunt') {
      if (effectSource?.status !== 'single_field'
          || !liveMechanicsArrayIncludes(['effect', 'curse', 'status'], effectSource.field)
          || effectSource.fieldState !== 'nonempty_string') return null;
      const sourceActorId = liveMechanicsMapGet(nativeByBattleKey, row.actor.key);
      const recipientId = liveMechanicsMapGet(nativeByBattleKey, row.target.key);
      const sourceActor = sourceActorId ? liveMechanicsMapGet(unitsById, sourceActorId) : null;
      const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
      if (!sourceActor || !recipient
          || row.actor.side !== sourceActor.side
          || row.target.side !== recipient.side) return null;
      if (lastTauntEffectObservationLogId !== null && row.logId <= lastTauntEffectObservationLogId) return null;
      lastTauntEffectObservationLogId = row.logId;
      if (liveMechanicsSetHas(seenTauntCandidateLogIds, row.logId)) return null;
      liveMechanicsSetAdd(seenTauntCandidateLogIds, row.logId);
      const skillNameField = readObservedTauntSkillName(row);
      // A caller-supplied malformed/accessor-backed raw skill record is not a
      // typed Taunt event. Preserve the provider's null/no-candidate contract
      // rather than retaining it as if the R246 own-data minimizer had approved
      // a scalar marker. Missing/unknown but well-formed identity remains
      // unmodeled evidence and never creates a lifecycle patch.
      if (!skillNameField.valid) return null;
      const isExplicitTauntSkill = skillNameField.present
        && (skillNameField.value === 'Taunt' || skillNameField.value === 'Rampage Howl');
      if (!isExplicitTauntSkill) {
        // The R246 passive/status effect label alone does not identify which
        // skill created the Taunt-like row. Missing, null, malformed and
        // unrelated skill identities cannot be assigned the ordinary one-turn
        // Taunt lifecycle or the longer Rampage Howl alternatives.
        recordUnmodeledMechanic('Taunt', recipientId, row.logId,
          'A same-response passive/status row names a Taunt effect but does not carry explicit own-data skill.name equal to Taunt or Rampage Howl. Preserve its actor/target/log identity as unmodeled evidence; do not infer a caster-owned duration or emit a Taunt state patch.',
          sourceActorId, 'taunt_skill_identity_unestablished');
        continue;
      }
      const isRampageHowl = skillNameField.value === 'Rampage Howl';
      recordUnmodeledMechanic('Taunt', recipientId, row.logId,
        isRampageHowl
          ? 'A same-response passive/status Taunt event names Rampage Howl and binds the logged actor, target, response match and cursor. It does not prove a non-evaded cast, rider application or full Rage consumption before resource gain. The logged target is not established as the aura holder.'
          : 'A same-response passive/status Taunt event explicitly names Taunt and binds the logged actor, target, response match and cursor. It does not prove application; the maintained Engine models a one-owner-action caster-owned tuple and bounded active/inactive worlds are simulator assumptions only. The logged target is not established as the aura holder.',
        sourceActorId, 'application_and_taunt_lifecycle_unresolved');
      liveMechanicsArrayAppend(tauntCandidateEvents, {
        sourceActorId,
        recipientId,
        logId: row.logId,
        skillName: skillNameField.value
      });
      continue;
    }
    if (row.effect === 'Frostfire') {
      if (effectSource?.status !== 'single_field'
          || !liveMechanicsArrayIncludes(['effect', 'curse', 'status'], effectSource.field)
          || effectSource.fieldState !== 'nonempty_string') return null;
      const sourceActorId = liveMechanicsMapGet(nativeByBattleKey, row.actor.key);
      const recipientId = liveMechanicsMapGet(nativeByBattleKey, row.target.key);
      const sourceActor = sourceActorId ? liveMechanicsMapGet(unitsById, sourceActorId) : null;
      const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
      if (!sourceActor || !recipient
          || row.actor.side !== sourceActor.side
          || row.target.side !== recipient.side) return null;

      let sensitivity = liveMechanicsMapGet(frostfireSensitivityByRecipient, recipientId);
      if (!sensitivity) {
        sensitivity = { recipientId, events: [], patchEligible: true };
        liveMechanicsMapSet(frostfireSensitivityByRecipient, recipientId, sensitivity);
      }
      // R246 projects effectObservations in the validated increasing log-ID
      // order. addFrostfire is target-scoped: each later application replaces
      // the prior active effect, including across source actors. Preserve the
      // order proof here and never sort a caller-reordered observation set.
      const priorFrostfireEvent = sensitivity.events.length > 0
        ? sensitivity.events[sensitivity.events.length - 1] : null;
      if (priorFrostfireEvent && row.logId <= priorFrostfireEvent.logId) {
        sensitivity.patchEligible = false;
      }
      const frostfireEvent = {
        sourceActorId,
        logId: row.logId,
        evidenceRef: liveRef(matchId, row.logId),
        damageBasisOptions: [],
        rateSource: null
      };
      liveMechanicsArrayAppend(sensitivity.events, frostfireEvent);

      const frostfireState = inspectProjectedOwnFieldWithStateField(
        recipient, 'frostfireEffects', 'frostfireEffectsFieldState'
      );
      const frostfireSourceState = frostfireState.valid
        ? (frostfireState.present ? 'source_present' : 'absent') : 'unknown';
      const durationIsSupported = durationSource?.status === 'single_field'
        && liveMechanicsArrayIncludes(['duration_full_turns', 'duration_turns'], durationSource.field)
        && durationSource.fieldState === 'number_positive'
        && row.durationFullTurns === 2;
      const formulaField = readOwnDataValue(row, 'formula');
      let formulaIsPlain = false;
      if (formulaField.valid && formulaField.value
          && typeof formulaField.value === 'object' && !LIVE_MECHANICS_ARRAY_IS_ARRAY(formulaField.value)) {
        try {
          formulaIsPlain = LIVE_MECHANICS_GET_PROTOTYPE_OF(formulaField.value) === LIVE_MECHANICS_OBJECT_PROTOTYPE;
        } catch (_) {
          formulaIsPlain = false;
        }
      }
      const formula = formulaIsPlain ? formulaField.value : null;
      const targetDamage = formula ? readOwnDataValue(formula, 'target_damage_dealt') : { valid: false };
      const aegisRedirect = formula
        ? readOwnDataValue(formula, 'aegis_redirected_protector_post_shield_hp_damage')
        : { valid: false, present: false };
      const damageBasisOptions = [];
      const isAegisFormulaRow = aegisRedirect.present === true;
      const rateCandidates = isAegisFormulaRow
        ? historicalAegisFrostfireRates : historicalFrostfireRates;
      if (formula && targetDamage.valid && targetDamage.present
          && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(targetDamage.value) && targetDamage.value > 0) {
        if (!isAegisFormulaRow) {
          liveMechanicsArrayAppend(damageBasisOptions, {
            id: 'non-aegis-target-hp-damage',
            damageBasisAmount: targetDamage.value,
            formulaStageAlternative: false,
            assumption: null
          });
        } else if (aegisRedirect.valid
            && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(aegisRedirect.value)
            && aegisRedirect.value >= 0) {
          liveMechanicsArrayAppend(damageBasisOptions, {
            id: 'aegis-target-damage-recipient-local',
            damageBasisAmount: targetDamage.value,
            formulaStageAlternative: true,
            assumption: 'Treat target_damage_dealt as recipient-local post-shield HP damage; do not subtract the separately observed protector value.',
            rateEvidenceDisposition: 'borrowed_unmatched_sensitivity',
            rateEvidenceBasis: historicalAegisFrostfireProfile.rateBasis,
            matchedApplicationCount: null
          });
          const subtractiveRecipientDamage = targetDamage.value - aegisRedirect.value;
          if (subtractiveRecipientDamage > 0 && subtractiveRecipientDamage < targetDamage.value) {
            liveMechanicsArrayAppend(damageBasisOptions, {
              id: 'aegis-target-damage-includes-protector-share',
              damageBasisAmount: subtractiveRecipientDamage,
              formulaStageAlternative: true,
              assumption: 'Treat target_damage_dealt as including the protector post-shield HP share; subtract aegis_redirected_protector_post_shield_hp_damage to derive recipient-local damage.',
              rateEvidenceDisposition: 'matched_historical_sensitivity',
              rateEvidenceBasis: historicalAegisFrostfireProfile.rateBasis,
              matchedApplicationCount: historicalAegisFrostfireProfile.matchedApplicationCount
            });
          }
        }
      }

      if (frostfireSourceState !== 'absent' || !frostfireState.valid || frostfireState.present
          || !durationIsSupported || damageBasisOptions.length === 0
          || rateCandidates.length === 0) {
        sensitivity.patchEligible = false;
      } else {
        frostfireEvent.damageBasisOptions = damageBasisOptions;
        frostfireEvent.rateSource = isAegisFormulaRow
          ? 'aegis_event_level_candidate_rates'
          : 'historical_per_unit_rate_profiles';
        frostfireEvent.durationFullTurns = 2;
      }

      recordUnmodeledMechanic('Frostfire', recipientId, row.logId,
        'A same-response Frostfire application/refresh binds the source actor, recipient, match and log cursor. Non-Aegis rows use the existing target-damage sensitivity. Aegis rows retain direct-recipient and subtract-protector interpretations as separate unweighted formula-stage alternatives. The historical profile rate-match count is specific to the subtractive recipient denominator; the direct-recipient branch borrows those rates as an unmatched sensitivity. Historical rates do not establish the current actor loadout or remaining recipient owner-turn clock.',
        sourceActorId, 'application_total_damage_and_current_loadout_unresolved');
      continue;
    }
    if (row.effect !== 'Poison' && row.effect !== 'Bleed' && row.effect !== 'Burn'
        && row.effect !== 'Stun') continue;
    if (effectSource?.status !== 'single_field'
        || !liveMechanicsArrayIncludes(['effect', 'curse', 'status'], effectSource.field)
        || effectSource.fieldState !== 'nonempty_string') {
      if (row.effect === 'Stun') {
        if (!recordIncompleteStatusObservation(
          row,
          'stun_effect_classification_unresolved',
          'The same-response Stun label does not retain one unambiguous own-data effect/curse/status source field. Keep the recipient blocker; do not create a Stun patch or infer a clock.',
          true
        )) return null;
        continue;
      }
      return null;
    }
    if (durationSource?.status !== 'single_field'
        || !liveMechanicsArrayIncludes(['duration_full_turns', 'duration_turns'], durationSource.field)
        || durationSource.fieldState !== 'number_positive'
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.durationFullTurns)
        || row.durationFullTurns < 1) {
      if (row.effect === 'Stun') {
        const actorKey = readObservationUnitKey(row.actor);
        const targetKey = readObservationUnitKey(row.target);
        const actorId = liveMechanicsMapGet(nativeByBattleKey, actorKey);
        const recipientId = liveMechanicsMapGet(nativeByBattleKey, targetKey);
        const actor = actorId ? liveMechanicsMapGet(unitsById, actorId) : null;
        const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
        if (!actor || !recipient || row.actor.side !== actor.side || row.target.side !== recipient.side) {
          return null;
        }
        liveMechanicsSetAdd(incompleteStatusRecipients, recipientId);
        recordUnmodeledMechanic(
          'Stun', recipientId, row.logId,
          'A source-joined same-response Stun event binds its actor and recipient, but no single positive safe-integer application duration is established. Keep this recipient incomplete; R246 response order is not an authenticated owner-action clock, so no Stun counter or skipped turn is inferred.',
          actorId, 'stun_application_duration_unresolved'
        );
        continue;
      }
      return null;
    }
    const actorKey = readObservationUnitKey(row.actor);
    const targetKey = readObservationUnitKey(row.target);
    const actorId = liveMechanicsMapGet(nativeByBattleKey, actorKey);
    const recipientId = liveMechanicsMapGet(nativeByBattleKey, targetKey);
    const actor = actorId ? liveMechanicsMapGet(unitsById, actorId) : null;
    const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
    if (!actor || !recipient || row.actor.side !== actor.side || row.target.side !== recipient.side) {
      return null;
    }

    let currentStatusStateKnown = false;
    let statusPatchEligible = false;
    if (row.effect === 'Poison') {
      const turns = inspectProjectedOwnField(recipient, 'poisonTurns');
      const poisoned = inspectProjectedOwnField(recipient, 'poisoned');
      if (!turns.valid || !poisoned.valid) return null;
      if (turns.present && (!LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(turns.value) || turns.value < 0)) return null;
      if (poisoned.present && typeof poisoned.value !== 'boolean') return null;
      if (turns.present && poisoned.present
          && ((turns.value > 0) !== poisoned.value)) return null;
      // The legacy boolean can establish inactive state, but "true" does not
      // identify the remaining clock and therefore cannot bound the worlds.
      currentStatusStateKnown = turns.present || (poisoned.present && poisoned.value === false);
      statusPatchEligible = !turns.present && !poisoned.present;
    } else if (row.effect === 'Stun') {
      const turns = inspectProjectedOwnField(recipient, 'stunTurns');
      const sourceState = readProjectedSourceFieldState(recipient, 'stunTurns');
      if (!turns.valid
          || !liveMechanicsArrayIncludes(['absent', 'number_zero', 'number_positive'], sourceState)
          || (sourceState === 'absent' && turns.present)
          || (sourceState !== 'absent' && !turns.present)
          || (sourceState === 'number_zero' && turns.value !== 0)
          || (sourceState === 'number_positive'
            && (!LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(turns.value) || turns.value <= 0))) return null;
      // R244 projects stunTurns with an explicit sourceFieldStates tag. A
      // source-present clock is already the decision baseline; only explicit
      // source absence can admit the paired simulator sensitivity.
      currentStatusStateKnown = turns.present;
      statusPatchEligible = sourceState === 'absent' && !turns.present;
    } else if (row.effect === 'Bleed') {
      const stacks = inspectProjectedOwnField(recipient, 'bleedStacks');
      const turns = inspectProjectedOwnField(recipient, 'bleedTurns');
      if (!stacks.valid || !turns.valid) return null;
      if (stacks.present && (!LIVE_MECHANICS_NUMBER_IS_INTEGER(stacks.value)
          || stacks.value < 0 || stacks.value > 3)) return null;
      if (turns.present && (!LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(turns.value) || turns.value < 0)) return null;
      if (stacks.present && turns.present
          && ((stacks.value === 0) !== (turns.value === 0))) return null;
      // Bleed's stack count and owner-turn counter are one atomic Engine
      // state. A partial source projection cannot be patched or scored as if
      // the missing partner were known.
      currentStatusStateKnown = stacks.present && turns.present;
      // The live decision patch validator deliberately limits speculative
      // Bleed clocks to 1..20 turns. Longer observed durations stay unmodeled;
      // never clamp them into a falsely supported state.
      statusPatchEligible = !stacks.present && !turns.present
        && row.durationFullTurns <= 20;
    } else {
      const turns = inspectProjectedOwnField(recipient, 'burnTurns');
      const penalty = inspectProjectedOwnField(recipient, 'burnDamagePenaltyActive');
      const pending = inspectProjectedOwnField(recipient, 'burnActionPending');
      if (!turns.valid || !penalty.valid || !pending.valid) return null;
      if (turns.present && (!LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(turns.value) || turns.value < 0)) return null;
      if (penalty.present && typeof penalty.value !== 'boolean') return null;
      if (pending.present && typeof pending.value !== 'boolean') return null;
      // Validate every relationship that is decidable from the fields
      // actually observed. A partial tuple remains unknown unless its
      // observed members already contradict the Engine lifecycle invariant.
      const pendingContradictsObservedClock = pending.present && pending.value
        && turns.present
        && (turns.value > 1
          || (turns.value === 1 && penalty.present && penalty.value !== true)
          || (turns.value === 0 && penalty.present && penalty.value !== false));
      if ((turns.present && penalty.present && turns.value === 0 && penalty.value)
          || pendingContradictsObservedClock) {
        return null;
      }
      currentStatusStateKnown = turns.present && penalty.present && pending.present;
      statusPatchEligible = !turns.present && !penalty.present && !pending.present;
    }
    if (currentStatusStateKnown) continue;

    // Preserve every valid event for this mechanic/recipient, including rows
    // that cannot be patched. An upper-envelope sensitivity is eligible only
    // when every row is known and the full set remains in R246's source log order.
    // Applier-death alternatives are narrower: every event in the group must
    // bind the same source actor, whose defeated state is verified by the
    // same-response own-data life tuple. Mixed/unknown appliers do not inherit
    // a death-cleanup interpretation.
    const applierDeadAtDecisionCursor = hasVerifiedDeadLifeState(actor);
    const sensitivityKey = liveMechanicsJsonStringify([row.effect, recipientId]);
    let sensitivity = liveMechanicsMapGet(statusSensitivityByMechanicRecipient, sensitivityKey);
    if (!sensitivity) {
      sensitivity = {
        mechanic: row.effect,
        recipientId,
        sourceActorId: actorId,
        applierDeadAtDecisionCursor,
        events: [],
        patchEligible: true
      };
      liveMechanicsMapSet(statusSensitivityByMechanicRecipient, sensitivityKey, sensitivity);
    } else if (sensitivity.sourceActorId !== actorId || !applierDeadAtDecisionCursor) {
      sensitivity.applierDeadAtDecisionCursor = false;
    }
    // R246 preserves the strictly increasing new_logs[] order when it
    // projects effectObservations. Require that same order within each
    // mechanic/recipient set before building a multi-event envelope; a
    // caller-reordered or duplicate event list remains unmodeled.
    const priorStatusEvent = sensitivity.events.length > 0
      ? sensitivity.events[sensitivity.events.length - 1] : null;
    if (priorStatusEvent && row.logId <= priorStatusEvent.logId) {
      sensitivity.patchEligible = false;
    }
    liveMechanicsArrayAppend(sensitivity.events, {
      logId: row.logId,
      sourceActorId: actorId,
      durationFullTurns: row.durationFullTurns,
      evidenceRef: liveRef(matchId, row.logId)
    });
    sensitivity.patchEligible = sensitivity.patchEligible && statusPatchEligible;

    const baseStatusRationale = row.effect === 'Poison'
      ? 'The Engine applies Poison with max(existing poisonTurns, applied duration). Event durations are applications, not remaining clocks; absent recipient owner-end chronology and prior hidden state remain unresolved. A bounded upper-envelope sensitivity is emitted only when every same-response event for this recipient has one valid duration and explicit absence of both source Poison fields.'
      : row.effect === 'Stun'
        ? 'The Engine applies Stun by retaining max(existing stunTurns, applied duration); Native owner-turn preparation consumes one Stun counter after supported owner-start DoT processing. Event durations are application values, not remaining clocks. The source response does not expose an authenticated action/owner-turn cursor, so the inactive and maximum-observed-duration worlds are unweighted assumptions only; the active world assumes no longer pre-existing clock and no recipient owner turn consumed after the latest application.'
      : row.effect === 'Bleed'
        ? 'The Engine applies Bleed with max(existing bleedTurns, applied duration) while incrementing stacks up to the Engine cap. Event durations are applications, not remaining clocks; absent recipient owner-end chronology and prior hidden stack state remain unresolved. Bounded upper-envelope sensitivities require a complete same-response event set, explicit absence of both source fields and durations inside the supported patch range.'
        : 'The Engine applies Burn with max(existing burnTurns, applied duration), while its outgoing-damage penalty and one-action latch are separate state channels. Event durations are applications, not current remaining clocks; absent recipient owner-end and cleanse chronology remain unresolved. Bounded upper-envelope sensitivities require a complete same-response event set and explicit absence of all three R244 Burn tuple fields.';
    const applierDeathRationale = applierDeadAtDecisionCursor
      ? ' The same-response roster confirms this event source actor is defeated at the current decision cursor (own-data alive=false and hp=0). The projection does not establish whether the application preceded defeat or whether an already-applied status is removed on applier death.'
      : '';
    recordUnmodeledMechanic(row.effect, recipientId, row.logId,
      baseStatusRationale + applierDeathRationale,
      actorId,
      applierDeadAtDecisionCursor
        ? 'applier_death_cleanup_unresolved'
        : 'unbounded_application_or_refresh_clock');
  }

  // A single event and a repeated same-recipient event set can both support a
  // bounded sensitivity when every row is source-joined, the event IDs retain
  // R246's strict new_logs[] order, and the recipient's status tuple is absent.
  // For repeats, max(existingClock, appliedDuration) makes the maximum
  // observed application duration an upper-envelope world; recipient owner-end
  // ticks between/after rows are still unknown, so an expired world remains
  // mandatory and neither branch is a reconstructed current counter. These
  // remain unweighted simulator sensitivities, never legality or chronology proof.
  // A truly unscoped status cannot be assigned to a candidate recipient.
  // Fail the full candidate set closed rather than scoring a partial baseline.
  if (hasUnscopedIncompleteStatusObservation) return null;
  const statusHypothesisGroups = [];
  const statusSensitivityValues = liveMechanicsMapValuesArray(statusSensitivityByMechanicRecipient);
  for (let sensitivityIndex = 0; sensitivityIndex < statusSensitivityValues.length; sensitivityIndex += 1) {
    const sensitivity = statusSensitivityValues[sensitivityIndex];
      if (liveMechanicsSetHas(incompleteStatusRecipients, sensitivity.recipientId)
          || !sensitivity.patchEligible || sensitivity.events.length === 0) continue;
      const eventCount = sensitivity.events.length;
      const event = sensitivity.events[eventCount - 1];
      let durationFullTurns = 0;
      const evidenceRefs = [];
      for (let eventIndex = 0; eventIndex < eventCount; eventIndex += 1) {
        const sourceEvent = sensitivity.events[eventIndex];
        if (!LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(sourceEvent.durationFullTurns)
            || sourceEvent.durationFullTurns < 1
            || (eventIndex > 0
              && sourceEvent.logId <= sensitivity.events[eventIndex - 1].logId)) {
          durationFullTurns = 0;
          break;
        }
        if (sourceEvent.durationFullTurns > durationFullTurns) {
          durationFullTurns = sourceEvent.durationFullTurns;
        }
        liveMechanicsArrayAppend(evidenceRefs, sourceEvent.evidenceRef);
      }
      if (durationFullTurns < 1 || evidenceRefs.length !== eventCount) continue;
      const isMultiEvent = eventCount > 1;
      const activeDurationLabel = isMultiEvent
        ? 'max-observed-application-duration' : 'applied-duration';
      const applierDeadAtDecisionCursor = sensitivity.applierDeadAtDecisionCursor === true;
      const statusOptionId = (ordinaryId, deathId) =>
        applierDeadAtDecisionCursor ? deathId : ordinaryId;
      const statusOptionAssumption = (ordinaryText, deathText) =>
        applierDeadAtDecisionCursor ? deathText : ordinaryText;
      let options;
      if (sensitivity.mechanic === 'Poison') {
        options = [
          {
            id: statusOptionId('expired-before-decision-cursor', 'inactive-or-cleared-after-applier-death'),
            assumption: statusOptionAssumption(
              'Simulator alternative: the observed Poison application/refresh had expired by the current decision snapshot.',
              'Simulator alternative: Poison is inactive at the current decision cursor, either because it expired naturally or because an already-applied status was removed when its sole source applier was defeated. Death chronology and cleanup behavior are not established.'
            ),
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs,
            patches: [{
              unitId: sensitivity.recipientId,
              path: ['poisonTurns'],
              op: 'set',
              value: 0
            }]
          },
          {
            id: statusOptionId('active-at-' + activeDurationLabel, 'active-persists-after-applier-death'),
            assumption: statusOptionAssumption(
              isMultiEvent
                ? 'Simulator alternative: Poison remains active at the maximum same-response application duration ('
                  + durationFullTurns + ' turns), assuming no longer pre-existing clock and no recipient owner-end decrement after the maximum-duration application.'
                : 'Simulator alternative: Poison remains active at the event duration ('
                  + durationFullTurns + ' turns), with no longer pre-existing clock or intervening owner-turn decrement.',
              'Simulator alternative: Poison remains active after its sole source applier is defeated, at the maximum same-response application duration ('
                + durationFullTurns + ' turns). This assumes the application preceded defeat and the recipient-owned status persists; death chronology and cleanup behavior are not established.'
            ),
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs,
            patches: [{
              unitId: sensitivity.recipientId,
              path: ['poisonTurns'],
              op: 'set',
              value: durationFullTurns
            }]
          }
        ];
      } else if (sensitivity.mechanic === 'Bleed') {
        options = [{
          id: statusOptionId('expired-before-decision-cursor', 'inactive-or-cleared-after-applier-death'),
          assumption: statusOptionAssumption(
            'Simulator alternative: the observed Bleed application/refresh had expired by the current decision snapshot.',
            'Simulator alternative: Bleed is inactive at the current decision cursor, either because it expired naturally or because an already-applied status was removed when its sole source applier was defeated. Death chronology and cleanup behavior are not established.'
          ),
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          evidenceRefs,
          patches: [{
            unitId: sensitivity.recipientId,
            path: ['bleedStacks', 'bleedTurns'],
            op: 'set',
            value: { bleedStacks: 0, bleedTurns: 0 }
          }]
        }];
        for (let stacks = 1; stacks <= 3; stacks += 1) {
          liveMechanicsArrayAppend(options, {
            id: statusOptionId(
              'active-' + stacks + '-stack-at-' + activeDurationLabel,
              'active-' + stacks + '-stack-persists-after-applier-death'
            ),
            assumption: statusOptionAssumption(
              isMultiEvent
                ? 'Simulator alternative: ' + stacks + ' Bleed stack(s) remain active at the maximum same-response application duration ('
                  + durationFullTurns + ' turns), with no longer pre-existing clock and no recipient owner-end decrement after the maximum-duration application.'
                : 'Simulator alternative: ' + stacks + ' Bleed stack(s) remain active at the event duration ('
                  + durationFullTurns + ' turns), with no longer pre-existing clock or intervening owner-turn decrement.',
              'Simulator alternative: ' + stacks + ' Bleed stack(s) persist after the sole source applier is defeated, at the maximum same-response application duration ('
                + durationFullTurns + ' turns). This assumes the application preceded defeat and the recipient-owned status persists; death chronology and cleanup behavior are not established.'
            ),
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs,
            patches: [{
              unitId: sensitivity.recipientId,
              path: ['bleedStacks', 'bleedTurns'],
              op: 'set',
              value: { bleedStacks: stacks, bleedTurns: durationFullTurns }
            }]
          });
        }
      } else if (sensitivity.mechanic === 'Stun') {
        // The response cursor does not reveal how many recipient owner turns
        // elapsed after application. Every remaining clock from zero through
        // the maximum observed application duration is therefore a distinct
        // simulator state. Do not collapse the space to endpoints: Native
        // decrements exactly one Stun counter at each recipient owner start.
        // A single sensitivity may use at most the 256-scenario materializer
        // ceiling; larger clocks stay explicitly unmodeled rather than
        // emitting a truncated range.
        if (durationFullTurns >= 256) {
          recordUnmodeledMechanic(
            'Stun', sensitivity.recipientId, event.logId,
            'The maximum observed Stun application duration requires more than the 256-state live scenario budget when every possible remaining owner-turn clock is enumerated. Keep the recipient Stun state unmodeled; do not collapse to endpoint-only worlds.',
            sensitivity.sourceActorId, 'stun_state_space_exceeds_scenario_budget'
          );
          continue;
        }
        options = [];
        for (let remainingTurns = 0; remainingTurns <= durationFullTurns; remainingTurns += 1) {
          liveMechanicsArrayAppend(options, {
            id: remainingTurns === 0
              ? 'inactive-before-decision-cursor'
              : 'remaining-' + remainingTurns + '-owner-turns',
            assumption: remainingTurns === 0
              ? 'Simulator alternative: the same-response Stun event did not apply, expired, or its recipient-owned counter was consumed before this decision cursor. No active Stun turn remains.'
              : 'Simulator alternative: ' + remainingTurns + ' Stun owner-turn counter(s) remain at this decision cursor. The response does not establish how many recipient owner turns elapsed after application; enumerate every remaining clock from 1 through the maximum observed application duration rather than assuming only the maximum is active.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs,
            patches: [{
              unitId: sensitivity.recipientId,
              path: ['stunTurns'],
              op: 'set',
              value: remainingTurns
            }]
          });
        }
      } else if (sensitivity.mechanic === 'Burn') {
        const burnPatch = (burnTurns, burnDamagePenaltyActive, burnActionPending) => ({
          unitId: sensitivity.recipientId,
          path: ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'],
          op: 'set',
          value: { burnTurns, burnDamagePenaltyActive, burnActionPending }
        });
        options = [
          {
            id: statusOptionId('expired-before-decision-cursor', 'inactive-or-cleared-after-applier-death'),
            assumption: statusOptionAssumption(
              'Simulator alternative: the observed Burn application/refresh has expired by the current decision snapshot.',
              'Simulator alternative: Burn is inactive at the current decision cursor, either because it expired naturally or because an already-applied status was removed when its sole source applier was defeated. Death chronology and cleanup behavior are not established.'
            ),
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs,
            patches: [burnPatch(0, false, false)]
          },
          {
            id: statusOptionId('active-at-' + activeDurationLabel, 'active-persists-after-applier-death'),
            assumption: statusOptionAssumption(
              isMultiEvent
                ? 'Simulator alternative: Burn remains active at the maximum same-response application duration ('
                  + durationFullTurns + ' owner turns), with no longer pre-existing clock and no recipient owner-end decrement after the maximum-duration application.'
                : 'Simulator alternative: Burn remains active at the event duration ('
                  + durationFullTurns + ' owner turns), with no longer pre-existing clock or intervening owner-turn decrement.',
              'Simulator alternative: Burn and its active damage penalty persist after the sole source applier is defeated, at the maximum same-response application duration ('
                + durationFullTurns + ' owner turns). This assumes the application preceded defeat and the recipient-owned status persists; death chronology and cleanup behavior are not established.'
            ),
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs,
            patches: [burnPatch(durationFullTurns, true, false)]
          },
          ...(durationFullTurns > 1 ? [{
            id: statusOptionId(
              'one-recipient-owner-turn-already-consumed',
              'one-recipient-owner-turn-consumed-and-persists-after-applier-death'
            ),
            assumption: statusOptionAssumption(
              'Simulator alternative: one recipient owner-turn tick and action boundary has been consumed after the maximum-duration application, leaving '
              + (durationFullTurns - 1) + ' active Burn turn(s), before the final owner-start tick.',
              'Simulator alternative: one recipient owner-turn tick has elapsed after application and the Burn clock persists after the sole source applier was defeated, leaving '
                + (durationFullTurns - 1) + ' turn(s) before the final owner-start tick. Death chronology and cleanup behavior remain unestablished.'
            ),
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs,
            patches: [burnPatch(durationFullTurns - 1, true, false)]
          }] : []),
          {
            id: statusOptionId('final-action-penalty-pending', 'final-action-penalty-pending-after-applier-death'),
            assumption: statusOptionAssumption(
              'Simulator alternative: the final recipient owner-start tick has occurred and the outgoing-damage penalty is pending for the action now being selected.',
              'Simulator alternative: the final recipient owner-start tick has occurred and the outgoing-damage penalty remains pending after the sole source applier was defeated. Death chronology and cleanup behavior are not established.'
            ),
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs,
            patches: [burnPatch(1, true, true)]
          },
          {
            id: statusOptionId(
              'outgoing-penalty-cleansed-clock-remains',
              'outgoing-penalty-cleansed-clock-persists-after-applier-death'
            ),
            assumption: statusOptionAssumption(
              'Simulator alternative: the outgoing-damage penalty was cleansed while the independent Burn damage clock remains at the event duration.',
              'Simulator alternative: the outgoing-damage penalty was cleansed while the independent Burn damage clock persists after the sole source applier was defeated. Death chronology and cleanup behavior are not established.'
            ),
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs,
            patches: [burnPatch(durationFullTurns, false, false)]
          }
        ];
      } else {
        continue;
      }
      liveMechanicsArrayAppend(statusHypothesisGroups, {
        id: liveMechanicsStringToLowerCase(sensitivity.mechanic) + '-recipient-' + sensitivity.recipientId
          + (isMultiEvent
            ? '-logs-' + sensitivity.events[0].logId + '-' + event.logId
            : '-log-' + event.logId)
          + (applierDeadAtDecisionCursor ? '-applier-dead-at-cursor' : ''),
        rationale: (isMultiEvent
          ? sensitivity.events.length + ' same-response ' + sensitivity.mechanic
            + ' application/refresh events bind this recipient in strictly increasing R246 log-ID order ('
            + sensitivity.events[0].logId + ' through ' + event.logId
            + '). The maintained Engine keeps the maximum applied duration; the maximum observed event duration is therefore used only as an upper-envelope simulator world, paired with expiry and existing stack/penalty alternatives. The GET response does not reveal recipient owner-end ticks between or after rows, a pre-existing longer clock, or cleanse chronology. All options remain unweighted assumptions.'
          : 'A same-response status event binds source actor ' + event.sourceActorId
            + ', recipient ' + sensitivity.recipientId + ', log cursor and positive event-duration provenance. The event duration is not a current remaining clock; the emitted alternatives are unweighted simulator sensitivities only.')
          + (applierDeadAtDecisionCursor
            ? ' All events in this group bind the same source actor, which the current same-response roster confirms is defeated (own-data alive=false and hp=0). The event projection does not establish whether application preceded defeat or whether defeated-applier cleanup removes an existing status; the inactive and active-persistence options are unweighted alternatives.'
            : ''),
        evidenceRefs,
        options
      });
    }
  // Historical rates and damage-stage readings are simulator sensitivities,
  // not probabilities or current actor/loadout facts.
  const frostfireHypothesisGroups = [];
  const frostfireSensitivityValues = liveMechanicsMapValuesArray(frostfireSensitivityByRecipient);
  for (let sensitivityIndex = 0; sensitivityIndex < frostfireSensitivityValues.length; sensitivityIndex += 1) {
    const sensitivity = frostfireSensitivityValues[sensitivityIndex];
    if (!sensitivity.patchEligible || sensitivity.events.length === 0) continue;
    // addFrostfire() is target-scoped replacement. Only the latest joined
    // event supplies active-world damage, while all ordered events remain bound.
    const event = sensitivity.events[sensitivity.events.length - 1];
    const basisOptions = event.damageBasisOptions;
    const isAegisFormulaStageGroup = event.rateSource === 'aegis_event_level_candidate_rates';
    const rateCandidates = isAegisFormulaStageGroup
      ? historicalAegisFrostfireRates : historicalFrostfireRates;
    const evidenceRefs = [];
    let completeOrderedEventSet = LIVE_MECHANICS_ARRAY_IS_ARRAY(basisOptions)
      && basisOptions.length > 0 && rateCandidates.length > 0;
    for (let eventIndex = 0; eventIndex < sensitivity.events.length && completeOrderedEventSet; eventIndex += 1) {
      const sourceEvent = sensitivity.events[eventIndex];
      if (!LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(sourceEvent.logId)
          || (eventIndex > 0
            && sourceEvent.logId <= sensitivity.events[eventIndex - 1].logId)
          || sourceEvent.durationFullTurns !== 2
          || sourceEvent.rateSource !== event.rateSource
          || !LIVE_MECHANICS_ARRAY_IS_ARRAY(sourceEvent.damageBasisOptions)
          || sourceEvent.damageBasisOptions.length !== basisOptions.length) {
        completeOrderedEventSet = false;
        break;
      }
      for (let basisIndex = 0; basisIndex < basisOptions.length; basisIndex += 1) {
        const basis = sourceEvent.damageBasisOptions[basisIndex];
        const expectedBasis = basisOptions[basisIndex];
        if (!basis || basis.id !== expectedBasis.id
            || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(basis.damageBasisAmount)
            || basis.damageBasisAmount < 1
            || (basis.formulaStageAlternative === true
              && (typeof basis.assumption !== 'string' || !liveMechanicsStringTrim(basis.assumption)))
            || (isAegisFormulaStageGroup && basis.id === 'aegis-target-damage-recipient-local'
              && (basis.rateEvidenceDisposition !== 'borrowed_unmatched_sensitivity'
                || basis.rateEvidenceBasis !== historicalAegisFrostfireProfile.rateBasis
                || basis.matchedApplicationCount !== null))
            || (isAegisFormulaStageGroup && basis.id === 'aegis-target-damage-includes-protector-share'
              && (basis.rateEvidenceDisposition !== 'matched_historical_sensitivity'
                || basis.rateEvidenceBasis !== historicalAegisFrostfireProfile.rateBasis
                || basis.matchedApplicationCount !== historicalAegisFrostfireProfile.matchedApplicationCount))) {
          completeOrderedEventSet = false;
          break;
        }
      }
      if (!completeOrderedEventSet) break;
      liveMechanicsArrayAppend(evidenceRefs, sourceEvent.evidenceRef);
      liveMechanicsArrayAppend(evidenceRefs, sourceEvent.evidenceRef + '#formula.target_damage_dealt');
      if (isAegisFormulaStageGroup) {
        liveMechanicsArrayAppend(evidenceRefs,
          sourceEvent.evidenceRef + '#formula.aegis_redirected_protector_post_shield_hp_damage');
      }
    }
    if (!completeOrderedEventSet || evidenceRefs.length === 0) continue;
    liveMechanicsArrayAppend(evidenceRefs, 'data/unit_frostfire_profiles.json');
    if (isAegisFormulaStageGroup) {
      liveMechanicsArrayAppend(evidenceRefs,
        'data/unit_frostfire_profiles.json#aegisEventLevelCandidateRateCounts');
      liveMechanicsArrayAppend(evidenceRefs,
        'data/unit_frostfire_profiles.json#applicationFormula');
      liveMechanicsArrayAppend(evidenceRefs,
        'data/unit_frostfire_profiles.json#aegisRecipientDamageFormula');
    }
    liveMechanicsArrayAppend(evidenceRefs, 'src/core/effects.js#addFrostfire');
    const isMultiEvent = sensitivity.events.length > 1;
    const options = [{
      id: 'expired-before-decision-cursor',
      assumption: isMultiEvent
        ? 'Simulator alternative: the latest of ' + sensitivity.events.length
          + ' strictly ordered same-recipient Frostfire applications has expired before this decision cursor; no current remaining ledger is assumed. The Aegis rate-match count applies only to the subtractive recipient-damage basis; this expired baseline selects neither rate nor denominator.'
        : 'Simulator alternative: the same-response Frostfire application has expired before this decision cursor; no current remaining ledger is assumed. The Aegis rate-match count applies only to the subtractive recipient-damage basis; this expired baseline selects neither rate nor denominator.',
      evidenceClass: 'simulator_assumption',
      confidenceBand: 'unrated',
      rateEvidence: isAegisFormulaStageGroup ? {
        disposition: 'not_applicable_expired_baseline',
        profileMatchBasis: historicalAegisFrostfireProfile.rateBasis,
        matchedApplicationCount: null
      } : { disposition: 'not_applicable_expired_baseline', matchedApplicationCount: null },
      evidenceRefs,
      patches: []
    }];

    for (let basisIndex = 0; basisIndex < basisOptions.length; basisIndex += 1) {
      const basis = basisOptions[basisIndex];
      const basisSuffix = isAegisFormulaStageGroup ? '-' + basis.id : '';
      const formulaBasisAssumption = basis.formulaStageAlternative === true
        ? 'Formula-stage assumption: ' + basis.assumption + ' ' : '';
      const rateEvidenceText = !isAegisFormulaStageGroup
        ? 'Historical non-Aegis per-unit rates are unweighted sensitivity candidates, not this actor current-loadout facts. '
        : basis.rateEvidenceDisposition === 'matched_historical_sensitivity'
          ? LIVE_MECHANICS_STRING(basis.matchedApplicationCount) + ' of '
            + LIVE_MECHANICS_STRING(basis.matchedApplicationCount)
            + ' Aegis event-rate matches use the profile-pinned subtractive recipient-damage denominator; these are matched historical sensitivity candidates, not weights or probabilities. '
          : 'The Aegis candidate rates were matched only under the profile-pinned subtractive recipient-damage denominator. They are borrowed, unmatched sensitivity candidates for this direct-recipient denominator; the 138 subtractive matches do not apply to this reading. ';
      const rateEvidence = isAegisFormulaStageGroup ? {
        disposition: basis.rateEvidenceDisposition,
        profileMatchBasis: basis.rateEvidenceBasis,
        matchedApplicationCount: basis.matchedApplicationCount
      } : {
        disposition: 'unweighted_historical_per_unit_sensitivity',
        profileMatchBasis: 'per_unit_profiles',
        matchedApplicationCount: null
      };
      const optionEvidenceRefs = [];
      for (let evidenceIndex = 0; evidenceIndex < evidenceRefs.length; evidenceIndex += 1) {
        liveMechanicsArrayAppend(optionEvidenceRefs, evidenceRefs[evidenceIndex]);
      }
      for (let rateIndex = 0; rateIndex < rateCandidates.length; rateIndex += 1) {
        const rate = rateCandidates[rateIndex];
        const totalDamage = LIVE_MECHANICS_MATH_FLOOR(basis.damageBasisAmount * rate);
        if (!LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(totalDamage) || totalDamage < 1) continue;
        const rateLabel = LIVE_MECHANICS_STRING(LIVE_MECHANICS_MATH_ROUND(rate * 10000));
        const firstTickDamage = LIVE_MECHANICS_MATH_ROUND(totalDamage / 2);
        const remainingAfterFirstTick = totalDamage - firstTickDamage;
        const activeOptionId = 'active-historical-rate-' + rateLabel + basisSuffix;
        const clockDescription = isMultiEvent
          ? 'the latest of ' + sensitivity.events.length + ' strictly ordered same-recipient Frostfire applications replaced prior active effects, '
          : 'the same-response Frostfire application ';
        liveMechanicsArrayAppend(options, {
          id: activeOptionId,
          assumption: 'Simulator alternative: ' + formulaBasisAssumption + rateEvidenceText + clockDescription
            + 'has not yet been consumed by a recipient owner-start tick at historical corpus candidate rate '
            + LIVE_MECHANICS_STRING(rate) + ' over the latest captured ' + LIVE_MECHANICS_STRING(basis.damageBasisAmount)
            + ' HP-damage denominator. The rate is not this actor current-loadout fact and no probability is assigned.',
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          rateEvidence,
          evidenceRefs: optionEvidenceRefs,
          patches: [{
            unitId: sensitivity.recipientId,
            path: ['frostfireEffects'],
            op: 'set',
            value: [{
              remainingDamage: totalDamage,
              totalDamage,
              turns: 2,
              turnsRemaining: 2
            }]
          }]
        });
        if (remainingAfterFirstTick > 0) {
          liveMechanicsArrayAppend(options, {
            id: activeOptionId + '-one-turn-remaining',
            assumption: 'Simulator alternative: ' + formulaBasisAssumption + rateEvidenceText
              + 'after ' + clockDescription
              + 'exactly one recipient owner-start tick has elapsed. The Engine tick consumes Math.round(totalDamage / 2) and leaves '
              + LIVE_MECHANICS_STRING(remainingAfterFirstTick) + ' HP damage for the final owner-start tick. The historical rate remains an unweighted sensitivity, not a current-loadout fact.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            rateEvidence,
            evidenceRefs: optionEvidenceRefs,
            patches: [{
              unitId: sensitivity.recipientId,
              path: ['frostfireEffects'],
              op: 'set',
              value: [{
                remainingDamage: remainingAfterFirstTick,
                totalDamage,
                turns: 2,
                turnsRemaining: 1
              }]
            }]
          });
        }
      }
    }

    if (options.length > 1) {
      const formulaStageRationale = isAegisFormulaStageGroup
        ? ' The Aegis profile pins its 138 event-rate matches to the subtractive recipient-damage denominator in applicationFormula and aegisRecipientDamageFormula. The subtractive alternative uses those matched historical candidates; the direct-recipient alternative borrows the same unique rates only as an unmatched sensitivity, and the 138 match count does not apply to it. These counts are not weights or probabilities. The same-response event exposes target_damage_dealt and protector post-shield HP damage, but their stage relationship remains unresolved, so both denominator readings remain separate simulator alternatives and neither is promoted to a source formula.'
        : '';
      liveMechanicsArrayAppend(frostfireHypothesisGroups, {
        id: 'frostfire-recipient-' + LIVE_MECHANICS_STRING(sensitivity.recipientId)
          + (isMultiEvent
            ? '-logs-' + LIVE_MECHANICS_STRING(sensitivity.events[0].logId)
              + '-' + LIVE_MECHANICS_STRING(event.logId)
            : '-log-' + LIVE_MECHANICS_STRING(event.logId)),
        rationale: (isMultiEvent
          ? sensitivity.events.length + ' same-response Frostfire application/refresh events bind recipient '
            + LIVE_MECHANICS_STRING(sensitivity.recipientId) + ' in strictly increasing R246 log-ID order ('
            + LIVE_MECHANICS_STRING(sensitivity.events[0].logId) + ' through '
            + LIVE_MECHANICS_STRING(event.logId) + '). The maintained Effects.addFrostfire() contract is one target-scoped active effect: each later application replaces the earlier active row, including across source actors. Active worlds therefore use only the latest joined event denominator and preserve all event refs. The response does not reveal recipient owner-start ticks after that latest application or the current actor loadout rate; expired, full two-turn and one-tick remaining alternatives remain unweighted assumptions.'
          : 'One joined event binds source actor ' + LIVE_MECHANICS_STRING(event.sourceActorId)
            + ', recipient ' + LIVE_MECHANICS_STRING(sensitivity.recipientId)
            + ', response cursor and positive damage denominator. Historical rates are sensitivity candidates only; no actor/loadout identity or owner-turn chronology is inferred.')
          + formulaStageRationale,
        evidenceRefs,
        options
      });
    }
  }

  // A Taunt event is useful for conditional target reasoning even though
  // it does not prove application. The Engine's known rule is caster-owned:
  // compare the explicit inactive tuple with the one-owner-action active
  // tuple, and never move the aura to the logged target. Multiple events or
  // any already-observed caster tuple keep the event unmodeled only.
  function hasOwnDataDescriptorValue(descriptor) {
    return descriptor != null
      && LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_HAS_OWN_PROPERTY, descriptor, ['value']);
  }

  function ownEnumerableDataValue(unit, field) {
    try {
      const descriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
      if (!descriptor || !hasOwnDataDescriptorValue(descriptor)
          || descriptor.enumerable !== true) return null;
      return { value: descriptor.value };
    } catch (_reflectionError) {
      return null;
    }
  }

  function inspectPlainSourceStateMap(sourceActor) {
    try {
      const states = ownEnumerableDataValue(sourceActor, 'sourceFieldStates');
      if (!states || !states.value || typeof states.value !== 'object'
          || LIVE_MECHANICS_ARRAY_IS_ARRAY(states.value)) return null;
      const prototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(states.value);
      if (prototype !== LIVE_MECHANICS_OBJECT_PROTOTYPE && prototype !== null) return null;
      return states.value;
    } catch (_sidecarReflectionError) {
      // An uninspectable sidecar is unknown, never evidence of source absence.
      return null;
    }
  }

  // The hypothesis materializer takes a structuredClone snapshot. Never pass
  // caller-owned row prototypes, source-sidecar accessors or inherited tags
  // through that boundary: copy only own enumerable data descriptors, and
  // retain a sidecar only when its prototype is plain/null. The Taunt reducer
  // has already required exact source tags for rows that may receive a tuple;
  // invalid sidecars remain absent and their effect stays in unmodeled coverage.
  function frostfireMaterializerStateIsUncopyable(row, descriptors) {
    const ledger = descriptors.frostfireEffects;
    const sidecar = descriptors.frostfireEffectsFieldState;
    // Never erase an accessor/non-enumerable own ledger or knownness sidecar:
    // both would turn an unknown current status into an apparently empty
    // Engine baseline after the row is detached.
    if (ledger && (!hasOwnDataDescriptorValue(ledger) || ledger.enumerable !== true)) return true;
    if (sidecar && (!hasOwnDataDescriptorValue(sidecar) || sidecar.enumerable !== true
        || typeof sidecar.value !== 'string')) return true;

    let rowPrototype;
    try {
      rowPrototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(row);
      if (hasInheritedFrostfireMaterializerField(rowPrototype, [
        'frostfireEffects', 'frostfireEffectsFieldState', 'sourceFieldStates'
      ])) return true;
    } catch (_prototypeError) {
      return true;
    }

    const legacyDescriptor = descriptors.sourceFieldStates;
    if (!legacyDescriptor) return false;
    if (!hasOwnDataDescriptorValue(legacyDescriptor) || legacyDescriptor.enumerable !== true
        || !legacyDescriptor.value || typeof legacyDescriptor.value !== 'object'
        || LIVE_MECHANICS_ARRAY_IS_ARRAY(legacyDescriptor.value)) return true;

    const legacyMap = legacyDescriptor.value;
    try {
      const legacyPrototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(legacyMap);
      if (hasInheritedFrostfireMaterializerField(legacyPrototype, [
        'frostfireEffects', 'frostfireEffectsFieldState', 'sourceFieldStates'
      ])) return true;
      const legacyFrostfire = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(
        legacyMap, 'frostfireEffects'
      );
      if (legacyFrostfire) {
        if (!hasOwnDataDescriptorValue(legacyFrostfire) || legacyFrostfire.enumerable !== true
            || legacyFrostfire.value !== 'absent') return true;
      }
      if (LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(legacyMap, 'frostfireEffectsFieldState')) {
        return true;
      }
    } catch (_legacyReflectionError) {
      return true;
    }
    return false;
  }

  function snapshotRosterForHypothesisMaterializer(roster) {
    if (!LIVE_MECHANICS_ARRAY_IS_ARRAY(roster)) return null;
    const output = [];
    for (let rowIndex = 0; rowIndex < roster.length; rowIndex += 1) {
      const rowDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(roster, LIVE_MECHANICS_STRING(rowIndex));
      if (!rowDescriptor || !hasOwnDataDescriptorValue(rowDescriptor)
          || !rowDescriptor.value || typeof rowDescriptor.value !== 'object'
          || LIVE_MECHANICS_ARRAY_IS_ARRAY(rowDescriptor.value)) return null;
      const row = rowDescriptor.value;
      let descriptors;
      try {
        descriptors = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTORS(row);
      } catch (_rowError) {
        return null;
      }
      // The later materializer receives a plain descriptor snapshot. Before
      // discarding the source prototype/map, classify any hidden Frostfire
      // ledger or contradictory legacy knownness tag. Keep the unrelated
      // baseline and other mechanics, but overwrite only the Frostfire
      // knownness sidecar with an explicit uninspectable marker.
      const frostfireKnownnessUninspectable =
        frostfireMaterializerStateIsUncopyable(row, descriptors);
      const snapshot = {};
      const keys = LIVE_MECHANICS_REFLECT_OWN_KEYS(descriptors);
      for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
        const key = keys[keyIndex];
        const descriptor = descriptors[key];
        if (key === 'sourceFieldStates') {
          if (!descriptor || !hasOwnDataDescriptorValue(descriptor)
              || descriptor.enumerable !== true
              || !descriptor.value || typeof descriptor.value !== 'object'
              || LIVE_MECHANICS_ARRAY_IS_ARRAY(descriptor.value)) continue;
          let sidecarPrototype;
          let sidecarDescriptors;
          try {
            sidecarPrototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(descriptor.value);
            if (sidecarPrototype !== LIVE_MECHANICS_OBJECT_PROTOTYPE && sidecarPrototype !== null) {
              continue;
            }
            sidecarDescriptors = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTORS(descriptor.value);
          } catch (_sidecarError) {
            continue;
          }
          const sidecarSnapshot = {};
          const sidecarKeys = LIVE_MECHANICS_REFLECT_OWN_KEYS(sidecarDescriptors);
          for (let sidecarIndex = 0; sidecarIndex < sidecarKeys.length; sidecarIndex += 1) {
            const sidecarKey = sidecarKeys[sidecarIndex];
            const sidecarField = sidecarDescriptors[sidecarKey];
            if (!sidecarField || !hasOwnDataDescriptorValue(sidecarField)
                || sidecarField.enumerable !== true) continue;
            LIVE_MECHANICS_DEFINE_PROPERTY(sidecarSnapshot, sidecarKey, {
              value: sidecarField.value, enumerable: true, configurable: true, writable: true
            });
          }
          LIVE_MECHANICS_DEFINE_PROPERTY(snapshot, key, {
            value: sidecarSnapshot, enumerable: true, configurable: true, writable: true
          });
          continue;
        }
        if (frostfireKnownnessUninspectable && key === 'frostfireEffectsFieldState') continue;
        if (!descriptor || !hasOwnDataDescriptorValue(descriptor) || !descriptor.enumerable) continue;
        LIVE_MECHANICS_DEFINE_PROPERTY(snapshot, key, {
          value: descriptor.value, enumerable: true, configurable: true, writable: true
        });
      }
      if (frostfireKnownnessUninspectable) {
        LIVE_MECHANICS_DEFINE_PROPERTY(snapshot, 'frostfireEffectsFieldState', {
          value: 'uninspectable', enumerable: true, configurable: true, writable: true
        });
      }
      liveMechanicsArrayAppend(output, snapshot);
    }
    return output;
  }

  function hasExactSourceStateTag(stateMap, field, expected) {
    try {
      const tag = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(stateMap, field);
      return Boolean(tag && hasOwnDataDescriptorValue(tag)
        && tag.enumerable === true && tag.value === expected);
    } catch (_reflectionError) {
      return false;
    }
  }

  function unitLifeIsKnownAlive(unit) {
    const alive = ownEnumerableDataValue(unit, 'alive');
    const hp = ownEnumerableDataValue(unit, 'hp');
    if (!alive || alive.value !== true || !hp
        || typeof hp.value !== 'number' || !LIVE_MECHANICS_NUMBER_IS_FINITE(hp.value) || hp.value <= 0) {
      return false;
    }
    const stateMap = inspectPlainSourceStateMap(unit);
    return stateMap !== null
      && hasExactSourceStateTag(stateMap, 'alive', 'boolean_true')
      && hasExactSourceStateTag(stateMap, 'hp', 'number_positive');
  }

  function casterLifeIsKnown(sourceActor) {
    const viewer = liveMechanicsMapGet(unitsById, LIVE_MECHANICS_STRING(actorId));
    if (!viewer || !sourceActor || viewer.side === sourceActor.side) return false;
    const alive = ownEnumerableDataValue(sourceActor, 'alive');
    const hp = ownEnumerableDataValue(sourceActor, 'hp');
    if (!alive || alive.value !== true || !hp
        || typeof hp.value !== 'number' || !LIVE_MECHANICS_NUMBER_IS_FINITE(hp.value) || hp.value <= 0) return false;
    const stateMap = inspectPlainSourceStateMap(sourceActor);
    return stateMap !== null
      && hasExactSourceStateTag(stateMap, 'alive', 'boolean_true')
      && hasExactSourceStateTag(stateMap, 'hp', 'number_positive');
  }

  function casterTauntTupleIsUnobserved(sourceActor) {
    const fields = ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'];
    try {
      for (let index = 0; index < fields.length; index += 1) {
        if (LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(sourceActor, fields[index])) return false;
      }
      const stateMap = inspectPlainSourceStateMap(sourceActor);
      if (stateMap === null) return false;
      for (let index = 0; index < fields.length; index += 1) {
        if (!hasExactSourceStateTag(stateMap, fields[index], 'absent')) return false;
      }
      let prototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(sourceActor);
      for (let depth = 0; prototype !== null; depth += 1) {
        if (depth >= 64) return false;
        for (let index = 0; index < fields.length; index += 1) {
          if (LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(prototype, fields[index])) return false;
        }
        prototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(prototype);
      }
      return true;
    } catch (_reflectionError) {
      return false;
    }
  }

  // Rampage Howl uses the same caster-owned Taunt tuple as Taunt, but its
  // duration is resource-dependent: one action normally, two after full Rage
  // is consumed before the action's resource gain. The R246 attack snapshot
  // identifies only a candidate skill; it does not prove a connected/non-evaded
  // cast, rider application, or the pre-gain consumption state.
  const rampageHowlAttackRows = eventEvidence.attackObservations || [];
  let lastRampageHowlAttackLogId = null;
  for (let rowIndex = 0; rowIndex < rampageHowlAttackRows.length; rowIndex += 1) {
    const row = rampageHowlAttackRows[rowIndex];
    const skillNameField = readObservedSkillName(row);
    if (!skillNameField.valid) return null;
    if (!skillNameField.present || skillNameField.value !== 'Rampage Howl') continue;

    const logId = row?.logId;
    const sourceLog = LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logId) ? liveMechanicsMapGet(sourceLogById, logId) : null;
    const sourceActorKey = readObservationUnitKey(row?.actor);
    const recipientKey = readObservationUnitKey(row?.target);
    const actorSide = readOwnDataValue(row?.actor, 'side');
    const targetSide = readOwnDataValue(row?.target, 'side');
    const sourceActorId = sourceActorKey ? liveMechanicsMapGet(nativeByBattleKey, sourceActorKey) : null;
    const recipientId = recipientKey ? liveMechanicsMapGet(nativeByBattleKey, recipientKey) : null;
    const sourceActor = sourceActorId ? liveMechanicsMapGet(unitsById, sourceActorId) : null;
    const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
    if (!sourceLog || sourceLog.kind !== 'attack'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
        || row.source !== 'pvp_battle_state.php'
        || row.observationKind !== 'attack_exchange_formula_snapshot'
        || row.temporalScope !== 'this_exchange_only'
        || row.matchId !== LIVE_MECHANICS_NUMBER(matchId)
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logId)
        || logId <= eventEvidence.cursor.sinceLogId
        || logId > eventEvidence.cursor.lastLogId
        || !LIVE_MECHANICS_ARRAY_IS_ARRAY(row.formulaFieldsPresent)
        || !sourceActor || !recipient
        || !actorSide.valid || (actorSide.value !== 'ally' && actorSide.value !== 'enemy')
        || !targetSide.valid || (targetSide.value !== 'ally' && targetSide.value !== 'enemy')
        || actorSide.value !== sourceActor.side
        || targetSide.value !== recipient.side
        || sourceActor.side === recipient.side) return null;
    if (lastRampageHowlAttackLogId !== null && logId <= lastRampageHowlAttackLogId) return null;
    lastRampageHowlAttackLogId = logId;
    if (liveMechanicsSetHas(seenTauntCandidateLogIds, logId)) return null;
    liveMechanicsSetAdd(seenTauntCandidateLogIds, logId);

    liveMechanicsArrayAppend(tauntCandidateEvents, {
      sourceActorId,
      recipientId,
      logId,
      skillName: 'Rampage Howl'
    });
    recordUnmodeledMechanic(
      'Taunt',
      recipientId,
      logId,
      'A same-response Rampage Howl attack/skill row binds the caster, logged target, match and log cursor. It does not prove a non-evaded action, Taunt application or full Rage consumption before resource gain. The Engine models a caster-owned one-action base duration and a two-action empowered duration; these remain unweighted simulator alternatives.',
      sourceActorId,
      'application_and_taunt_lifecycle_unresolved'
    );
  }

  // Candidate Taunt events are partitioned by their actual Engine caster.
  // R246 filters attack/effect projections separately. Keep order in each
  // stream and merge candidates by source log ID, not response-array position.
  // Elemental Dominion is a paired target-side Engine rider. R529 proves
  // both exact modifiers and their two-action applier clock, but an R246 attack
  // row does not prove the cast connected: evasion suppresses both riders.
  // Materialize only unweighted inactive/paired-active sensitivities when the
  // same-response candidate is unique/final and the target effects projection
  // is explicitly missing. A source-present effects ledger is never replaced.
  const elementalDominionAttackRows = eventEvidence.attackObservations || [];
  let lastElementalDominionAttackLogId = null;
  for (let rowIndex = 0; rowIndex < elementalDominionAttackRows.length; rowIndex += 1) {
    const row = elementalDominionAttackRows[rowIndex];
    const skillNameField = readObservedSkillName(row);
    if (!skillNameField.valid) return null;
    if (!skillNameField.present || skillNameField.value !== 'Elemental Dominion') continue;

    const logIdField = readOwnDataValue(row, 'logId');
    const matchIdField = readOwnDataValue(row, 'matchId');
    const sourceField = readOwnDataValue(row, 'source');
    const observationKindField = readOwnDataValue(row, 'observationKind');
    const temporalScopeField = readOwnDataValue(row, 'temporalScope');
    const formulaFields = readOwnDataValue(row, 'formulaFieldsPresent');
    const sourceLog = logIdField.valid && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logIdField.value)
      ? liveMechanicsMapGet(sourceLogById, logIdField.value) : null;
    const actorKey = readObservationUnitKey(row.actor);
    const recipientKey = readObservationUnitKey(row.target);
    const actorSide = readOwnDataValue(row.actor, 'side');
    const recipientSide = readOwnDataValue(row.target, 'side');
    const sourceActorId = actorKey ? liveMechanicsMapGet(nativeByBattleKey, actorKey) : null;
    const recipientId = recipientKey ? liveMechanicsMapGet(nativeByBattleKey, recipientKey) : null;
    const sourceActor = sourceActorId ? liveMechanicsMapGet(unitsById, sourceActorId) : null;
    const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
    const sourceActorSide = sourceActor ? readOwnDataValue(sourceActor, 'side') : { valid: false };
    const recipientRowSide = recipient ? readOwnDataValue(recipient, 'side') : { valid: false };
    if (!sourceLog || sourceLog.kind !== 'attack'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
        || !sourceField.valid || sourceField.value !== 'pvp_battle_state.php'
        || !observationKindField.valid || observationKindField.value !== 'attack_exchange_formula_snapshot'
        || !temporalScopeField.valid || temporalScopeField.value !== 'this_exchange_only'
        || !matchIdField.valid || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(matchIdField.value)
        || matchIdField.value !== LIVE_MECHANICS_NUMBER(matchId)
        || !logIdField.valid || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(logIdField.value)
        || logIdField.value <= eventEvidence.cursor.sinceLogId
        || logIdField.value > eventEvidence.cursor.lastLogId
        || !formulaFields.valid || !LIVE_MECHANICS_ARRAY_IS_ARRAY(formulaFields.value)
        || !sourceActor || !recipient
        || !sourceActorSide.valid || !recipientRowSide.valid
        || !actorSide.valid || !liveMechanicsArrayIncludes(['ally', 'enemy'], actorSide.value)
        || !recipientSide.valid || !liveMechanicsArrayIncludes(['ally', 'enemy'], recipientSide.value)
        || actorSide.value !== sourceActorSide.value
        || recipientSide.value !== recipientRowSide.value
        || sourceActorSide.value === recipientRowSide.value) return null;
    if (lastElementalDominionAttackLogId !== null && logIdField.value <= lastElementalDominionAttackLogId) return null;
    lastElementalDominionAttackLogId = logIdField.value;
    elementalDominionAttackCandidateCount += 1;

    const actorClass = readProjectedCombatClass(sourceActor);
    const advancedResourceName = readOwnDataValue(sourceActor, 'advancedResourceName');
    const sourceClassIsSupported = actorClass === 'Grand Mage'
      && advancedResourceName.valid && advancedResourceName.value === 'Arcane Charge';
    const applierAlive = unitLifeIsKnownAlive(sourceActor);
    const recipientAlive = unitLifeIsKnownAlive(recipient);
    const effectsState = inspectJudgmentSealEffectProjection(recipient);
    const evidenceRef = liveRef(matchId, logIdField.value);
    recordUnmodeledMechanic(
      'Elemental Dominion',
      recipientId,
      logIdField.value,
      'The final same-response Elemental Dominion attack/skill row identifies a Grand Mage/recipient candidate but does not prove a connected, non-evaded cast. R529 verifies that connected casts apply both the 0.85 outgoing_damage and 1.20 source_damage_taken riders, each with a two-applier-action clock; evaded casts apply neither. The current client effects projection is missing, so the paired active state is retained only as an unweighted simulator sensitivity. Application success and intervening applier-action/death cleanup remain unresolved.',
      sourceActorId,
      'application_and_paired_applier_owned_clock_unresolved'
    );
    liveMechanicsArrayAppend(elementalDominionAttackCandidateEvents, {
      sourceActorId,
      recipientId,
      logId: logIdField.value,
      evidenceRef,
      isFinalResponseEvent: logIdField.value === eventEvidence.cursor.lastLogId,
      sourceClassIsSupported,
      applierAlive,
      recipientAlive,
      effectsProjectionMissing: effectsState.valid && effectsState.sourceMissing
    });
  }

  const elementalDominionHypothesisGroups = [];
  for (let eventIndex = 0; eventIndex < elementalDominionAttackCandidateEvents.length; eventIndex += 1) {
    const event = elementalDominionAttackCandidateEvents[eventIndex];
    const hasCompetingStatusIdentity = liveMechanicsArraySome(judgmentSealStatusObservationPairs, pair => {
      const isClassifiedOtherMechanic = liveMechanicsArrayIncludes(
        ['Poison', 'Bleed', 'Burn', 'Stun', 'Taunt', 'Frostfire'], pair.effectName
      ) && pair.effectSourceStatus === 'single_field'
        && liveMechanicsArrayIncludes(['effect', 'curse', 'status'], pair.effectSourceField)
        && pair.effectSourceFieldState === 'nonempty_string';
      if (isClassifiedOtherMechanic) return false;
      return pair.targetId == null || pair.targetId === event.recipientId;
    });
    if (elementalDominionAttackCandidateCount !== 1
        || !event.isFinalResponseEvent
        || !event.sourceClassIsSupported
        || !event.applierAlive || !event.recipientAlive
        || !event.effectsProjectionMissing
        || hasCompetingStatusIdentity) continue;

    const evidenceRefs = [event.evidenceRef];
    liveMechanicsArrayAppend(elementalDominionHypothesisGroups, {
      id: 'elemental-dominion-recipient-' + event.recipientId + '-' + event.logId,
      rationale: 'The final same-response Elemental Dominion attack row identifies one Grand Mage/recipient pair. The row does not distinguish a connected cast from an evaded cast. The maintained Engine applies a paired 0.85 outgoing_damage and 1.20 source_damage_taken rider, each for two applier actions, only on a living target after a non-evaded cast. Compare no active riders with the exact paired Engine records as unweighted simulator alternatives; neither option is a claim of observed application, hit outcome or calibrated probability.',
      evidenceRefs,
      options: [
        {
          id: 'no-active-paired-riders-at-current-cursor',
          assumption: 'Simulator alternative: the Elemental Dominion attack was evaded, did not apply its target riders, or has no active paired riders at this decision cursor.',
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          evidenceRefs,
          patches: [{
            unitId: event.recipientId,
            path: ['effects'],
            op: 'set',
            value: []
          }]
        },
        {
          id: 'active-paired-riders-two-applier-actions',
          assumption: 'Simulator alternative: Elemental Dominion connected and both target-side Engine riders remain active for the next two actions taken by the Grand Mage applier; the recipient action does not consume either clock.',
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          evidenceRefs,
          patches: [{
            unitId: event.recipientId,
            path: ['effects'],
            op: 'set',
            value: [
              {
                key: 'outgoing_damage',
                multiplier: 0.85,
                turns: 2,
                source: 'Elemental Dominion',
                applierId: event.sourceActorId
              },
              {
                key: 'source_damage_taken',
                multiplier: 1.20,
                turns: 2,
                source: 'Elemental Dominion',
                applierId: event.sourceActorId
              }
            ]
          }]
        }
      ]
    });
  }

  const tauntEventsByCaster = [];
  function insertTauntEventByLogId(events, event) {
    const ordered = [];
    let inserted = false;
    for (let i = 0; i < events.length; i += 1) {
      const prior = events[i];
      if (prior.logId === event.logId) return false;
      if (!inserted && event.logId < prior.logId) {
        liveMechanicsArrayAppend(ordered, event);
        inserted = true;
      }
      liveMechanicsArrayAppend(ordered, prior);
    }
    if (!inserted) liveMechanicsArrayAppend(ordered, event);
    events.length = 0;
    for (let i = 0; i < ordered.length; i += 1) liveMechanicsArrayAppend(events, ordered[i]);
    return true;
  }
  for (let i = 0; i < tauntCandidateEvents.length; i += 1) {
    const event = tauntCandidateEvents[i];
    let caster = null;
    for (let j = 0; j < tauntEventsByCaster.length; j += 1) {
      if (tauntEventsByCaster[j].sourceActorId === event.sourceActorId) {
        caster = tauntEventsByCaster[j];
        break;
      }
    }
    if (caster === null) {
      caster = { sourceActorId: event.sourceActorId, events: [] };
      liveMechanicsArrayAppend(tauntEventsByCaster, caster);
    }
    if (!insertTauntEventByLogId(caster.events, event)) return null;
  }

  const tauntHypothesisGroups = [];
  for (let casterIndex = 0; casterIndex < tauntEventsByCaster.length; casterIndex += 1) {
    const caster = tauntEventsByCaster[casterIndex];
    const events = caster.events;
    const sourceActor = liveMechanicsMapGet(unitsById, LIVE_MECHANICS_STRING(caster.sourceActorId));
    if (!events.length || !sourceActor
        || !casterLifeIsKnown(sourceActor) || !casterTauntTupleIsUnobserved(sourceActor)) continue;

    let hasTaunt = false;
    let hasRampageHowl = false;
    let recipientsKnown = true;
    const evidenceRefs = [];
    for (let i = 0; i < events.length; i += 1) {
      const event = events[i];
      if (!liveMechanicsMapGet(unitsById, LIVE_MECHANICS_STRING(event.recipientId))) {
        recipientsKnown = false;
        break;
      }
      liveMechanicsArrayAppend(evidenceRefs, liveRef(matchId, event.logId));
      if (event.skillName === 'Taunt') hasTaunt = true;
      else if (event.skillName === 'Rampage Howl') hasRampageHowl = true;
      else return null;
    }
    if (!recipientsKnown) continue;

    // Multiple candidate events from one caster cannot establish whether the
    // later row refreshed/replaced the first aura or followed an owner-end
    // transition. Each event is already retained as unmodeled evidence above;
    // do not synthesize a lifecycle tuple for an ambiguous same-caster chain.
    if (events.length > 1) continue;

    const first = events[0];
    const options = [{
      id: 'not-applied-or-expired-before-decision',
      assumption: first.skillName === 'Rampage Howl'
        ? 'Simulator alternative: the Rampage Howl candidate did not apply its Taunt rider or its caster-owned aura expired before this decision cursor.'
        : 'Simulator alternative: the Taunt candidate did not apply or its one-action caster-owned aura expired before this decision cursor.',
      evidenceClass: 'simulator_assumption',
      confidenceBand: 'unrated',
      evidenceRefs,
      patches: [{
        unitId: caster.sourceActorId,
        path: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'],
        op: 'set',
        value: { tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null }
      }]
    }];

    function appendActiveTauntTupleOption(optionId, assumption, turns, skipNextOwnerEnd, source) {
      liveMechanicsArrayAppend(options, {
        id: optionId,
        assumption,
        evidenceClass: 'simulator_assumption',
        confidenceBand: 'unrated',
        evidenceRefs,
        patches: [{
          unitId: caster.sourceActorId,
          path: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'],
          op: 'set',
          value: {
            tauntTurnsRemaining: turns,
            tauntSkipNextOwnerEnd: skipNextOwnerEnd,
            tauntSource: source
          }
        }]
      });
    }

    // applyTaunt sets the fresh owner-end latch. The first owner-end consumes
    // that latch without decrementing; later owner-ends decrement the clock.
    // Retain each distinct currently reachable tuple, not only its post-latch
    // projection. Equal tuples from different duration paths share one world.
    if (hasTaunt) {
      appendActiveTauntTupleOption(
        'active-caster-owned-one-action-taunt-fresh-latch',
        'Simulator alternative: a Taunt candidate applied and the caster has not yet completed its first owner-end transition; the fresh latch remains set.',
        1, true, 'Taunt'
      );
      appendActiveTauntTupleOption(
        'active-caster-owned-one-action-taunt-after-first-owner-end',
        'Simulator alternative: a Taunt candidate applied and the caster completed its first owner-end transition; the one-action clock remains and the fresh latch is consumed.',
        1, false, 'Taunt'
      );
    }
    if (hasRampageHowl) {
      appendActiveTauntTupleOption(
        'active-caster-owned-base-rampage-howl-fresh-latch',
        'Simulator alternative: Rampage Howl applied its base one-action Taunt tuple and the caster has not yet completed its first owner-end transition. The attack snapshot does not establish full Rage consumption before resource gain.',
        1, true, 'Rampage Howl'
      );
      appendActiveTauntTupleOption(
        'active-caster-owned-rampage-howl-one-action-remains',
        'Simulator alternative: Rampage Howl is represented by its one-action tuple after the first owner-end, or by its empowered tuple after two owner-ends; both produce one remaining action with the latch consumed.',
        1, false, 'Rampage Howl'
      );
      appendActiveTauntTupleOption(
        'active-caster-owned-empowered-rampage-howl-fresh-latch',
        'Simulator alternative: Rampage Howl consumed full Rage before resource gain and applied its two-action Taunt tuple; the caster has not yet completed the first owner-end transition.',
        2, true, 'Rampage Howl'
      );
      appendActiveTauntTupleOption(
        'active-caster-owned-empowered-rampage-howl-after-first-owner-end',
        'Simulator alternative: Rampage Howl consumed full Rage before resource gain and applied its two-action Taunt tuple; the caster completed the first owner-end transition, which consumes the latch without decrementing.',
        2, false, 'Rampage Howl'
      );
    }

    const rationale = hasRampageHowl
        ? 'A same-response Rampage Howl candidate binds this caster and its logged target but does not prove a non-evaded action or Taunt application. Compare inactive/expired with the base one-action and empowered two-action caster tuples at both the fresh-latch and post-first-owner-end states; all are unweighted simulator assumptions. The logged target is never the aura holder.'
        : 'A same-response Taunt candidate binds this caster and its logged target, but does not prove application. Compare inactive/expired with the caster-owned one-action tuple before and after its first owner-end transition (fresh latch true versus consumed); both are unweighted simulator assumptions. The logged target is never the aura holder.';

    liveMechanicsArrayAppend(tauntHypothesisGroups, {
      id: 'taunt-caster-' + caster.sourceActorId + '-log-' + first.logId,
      rationale,
      evidenceRefs,
      options
    });
  }

  // Runic Momentum is a Magic Knight passive and Runebound Slash is a
  // skill rider. An attack row identifies only a candidate event: it does
  // not prove a connected outcome, full Runic Energy consumption, shield
  // grant, or the unresolved recipient-owner-turn residual clock.
  const attackObservationRows = eventEvidence.attackObservations || [];
  for (let rowIndex = 0; rowIndex < attackObservationRows.length; rowIndex += 1) {
    const row = attackObservationRows[rowIndex];
    const skillNameField = readObservedSkillName(row);
    if (!skillNameField.valid) return null;
    const skillName = skillNameField.present ? skillNameField.value : null;
    const actorKey = readObservationUnitKey(row?.actor);
    const actorId = actorKey ? liveMechanicsMapGet(nativeByBattleKey, actorKey) : null;
    const actor = actorId ? liveMechanicsMapGet(unitsById, actorId) : null;
    const combatClass = actor ? readProjectedCombatClass(actor) : null;
    const runicMomentumCandidate = combatClass === 'Magic Knight';
    const runeboundSlashCandidate = skillName === 'Runebound Slash'
      && combatClass === 'Magic Knight';
    const runeboundClassUnresolved = skillName === 'Runebound Slash' && combatClass === null;
    if (!runicMomentumCandidate && !runeboundSlashCandidate && !runeboundClassUnresolved) continue;

    const sourceLog = LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row?.logId)
      ? liveMechanicsMapGet(sourceLogById, row.logId) : null;
    const targetKey = readObservationUnitKey(row?.target);
    const recipientId = actorId;
    const targetId = targetKey ? liveMechanicsMapGet(nativeByBattleKey, targetKey) : null;
    const target = targetId ? liveMechanicsMapGet(unitsById, targetId) : null;
    if (!sourceLog || sourceLog.kind !== 'attack'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
        || row.source !== 'pvp_battle_state.php'
        || row.observationKind !== 'attack_exchange_formula_snapshot'
        || row.temporalScope !== 'this_exchange_only'
        || row.matchId !== LIVE_MECHANICS_NUMBER(matchId)
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.logId)
        || row.logId <= eventEvidence.cursor.sinceLogId
        || row.logId > eventEvidence.cursor.lastLogId
        || !LIVE_MECHANICS_ARRAY_IS_ARRAY(row.formulaFieldsPresent)
        || typeof skillName !== 'string' || !liveMechanicsStringTrim(skillName)
        || !actor || !target || !recipientId || !targetId || recipientId === targetId
        || !liveMechanicsArrayIncludes(['ally', 'enemy'], row.actor?.side)
        || !liveMechanicsArrayIncludes(['ally', 'enemy'], row.target?.side)
        || row.actor.side !== actor.side || row.target.side !== target.side
        || actor.side === target.side) return null;

    if (runicMomentumCandidate) {
      recordUnmodeledMechanic('Runic Momentum', recipientId, row.logId,
        'A same-response attack exchange is bound to a Magic Knight, but this attack row does not prove that Runic Energy was full and consumed before the action, that the hit connected under the passive trigger rule, or that a shield was granted. Even an applied residual has unresolved recipient-owner-turn expiry; no shield layer, amount or clock is patched.',
        recipientId, 'trigger_and_recipient_owner_turn_expiry_unresolved');
    }
    if (runeboundSlashCandidate || runeboundClassUnresolved) {
      recordUnmodeledMechanic('Runebound Slash', recipientId, row.logId,
        'A same-response Runebound Slash attack row is only a candidate application event. The source projection does not prove Magic Knight eligibility, a connected outcome or that the 25% rider was applied, and the residual recipient-owner-turn expiry is unresolved; no shield layer, amount or clock is patched.',
        recipientId, 'class_eligibility_application_and_recipient_owner_turn_expiry_unresolved');
    }
    if (runicMomentumCandidate && skillName === 'Runebound Slash') {
      recordUnmodeledMechanic('Runic/skill co-grant', recipientId, row.logId,
        'A Magic Knight Runebound Slash attack may involve the Runic Momentum and skill-rider co-grant path, but the attack row does not establish full Runic Energy consumption, both applied components, component allocation or residual expiry; no composite ledger is synthesized.',
        recipientId, 'co_grant_membership_component_allocation_and_expiry_unresolved');
    }
  }
  // Judgment Seal is identified by a same-response attack/skill row, not
  // a status-effect row. An attack row is only a candidate application event:
  // it does not prove the modifier landed, expose its recipient clock, or
  // establish what happens if the applier is defeated before expiry.
  const judgmentSealAttackObservationRows = eventEvidence.attackObservations || [];
  for (let rowIndex = 0; rowIndex < judgmentSealAttackObservationRows.length; rowIndex += 1) {
    const row = judgmentSealAttackObservationRows[rowIndex];
    const skillNameField = readObservedSkillName(row);
    if (!skillNameField.valid) return null;
    if (!skillNameField.present || skillNameField.value !== 'Judgment Seal') continue;
    const sourceLog = LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.logId)
      ? liveMechanicsMapGet(sourceLogById, row.logId) : null;
    if (!sourceLog || sourceLog.kind !== 'attack'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
        || row.source !== 'pvp_battle_state.php'
        || row.observationKind !== 'attack_exchange_formula_snapshot'
        || row.temporalScope !== 'this_exchange_only'
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.matchId) || row.matchId !== LIVE_MECHANICS_NUMBER(matchId)
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.logId)
        || row.logId <= eventEvidence.cursor.sinceLogId
        || row.logId > eventEvidence.cursor.lastLogId
        || !LIVE_MECHANICS_ARRAY_IS_ARRAY(row.formulaFieldsPresent)
        || !readObservationUnitKey(row.actor)
        || !readObservationUnitKey(row.target)
        || !liveMechanicsArrayIncludes(['ally', 'enemy'], row.actor.side)
        || !liveMechanicsArrayIncludes(['ally', 'enemy'], row.target.side)) return null;

    const actorId = liveMechanicsMapGet(nativeByBattleKey, readObservationUnitKey(row.actor));
    const recipientId = liveMechanicsMapGet(nativeByBattleKey, readObservationUnitKey(row.target));
    const actor = actorId ? liveMechanicsMapGet(unitsById, actorId) : null;
    const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
    if (!actor || !recipient
        || row.actor.side !== actor.side
        || row.target.side !== recipient.side
        || actor.side === recipient.side) return null;

    judgmentSealAttackCandidateCount += 1;
    const applierAlive = actor.alive === true
      && LIVE_MECHANICS_NUMBER_IS_FINITE(actor.hp) && actor.hp > 0;
    const applierDead = hasVerifiedDeadLifeState(actor);
    const applierLifeState = applierAlive ? 'alive'
      : applierDead ? 'dead' : 'unresolved';
    const sealDisposition = applierLifeState === 'dead'
      ? 'application_and_applier_death_cleanup_unresolved'
      : applierLifeState === 'alive'
        ? 'application_and_source_owned_clock_unresolved'
        : 'application_and_applier_life_state_unresolved';
    const sealRationale = applierLifeState === 'dead'
      ? 'The candidate attack row does not prove the Judgment Seal modifier landed. The same-response roster does establish that its applier is defeated (own-data alive=false and numeric hp=0), but there is no source-backed rule showing whether an already-applied source-owned modifier is removed on applier death or persists. Compare an inactive recipient against a persisted Engine-shaped modifier as unweighted simulator alternatives.'
      : applierLifeState === 'alive'
        ? 'The current-client attack/skill row is only a candidate Judgment Seal application event and does not prove that the modifier landed. The client effects projection may be missing, and the source-owned clock remains unresolved; a bounded sensitivity never upgrades either assumption to observed state.'
        : 'The current-client attack/skill row is only a candidate Judgment Seal application event and does not prove that the modifier landed. The applier life tuple is missing, malformed or contradictory, so no applier-death sensitivity may be emitted.';
    recordUnmodeledMechanic('Judgment Seal', recipientId, row.logId,
      sealRationale, actorId, sealDisposition);

    const effectsState = inspectJudgmentSealEffectProjection(recipient);
    const sensitivityKey = liveMechanicsJsonStringify([recipientId, actorId]);
    let sensitivity = liveMechanicsMapGet(judgmentSealSensitivityByRecipient, sensitivityKey);
    if (!sensitivity) {
      sensitivity = {
        recipientId,
        applierId: actorId,
        applierLifeState,
        events: [],
        patchEligible: true
      };
      liveMechanicsMapSet(judgmentSealSensitivityByRecipient, sensitivityKey, sensitivity);
    } else if (sensitivity.applierLifeState !== applierLifeState) {
      sensitivity.applierLifeState = 'unresolved';
    }
    liveMechanicsArrayAppend(sensitivity.events, {
      logId: row.logId,
      evidenceRef: liveRef(matchId, row.logId),
      isFinalResponseEvent: row.logId === eventEvidence.cursor.lastLogId
    });
    sensitivity.patchEligible = sensitivity.patchEligible
      && effectsState.valid && effectsState.sourceMissing
      && applierLifeState !== 'unresolved'
      && recipient.alive === true && LIVE_MECHANICS_NUMBER_IS_FINITE(recipient.hp) && recipient.hp > 0;
  }
  // Exactly one same-response Judgment Seal attack row can support an
  // application sensitivity only when no same-response status observation
  // for the same combatant pair competes with the action/event sequence, the
  // client effects projection is missing, both participants remain alive,
  // and the event is the final source cursor.
  // The active world uses the Engine's exact one-action applier-owned record;
  // it is still a simulator assumption because the attack row does not prove
  // application. The source-death rule remains unmodeled.
  const judgmentSealHypothesisGroups = [];
  const judgmentSealSensitivityValues = liveMechanicsMapValuesArray(judgmentSealSensitivityByRecipient);
  for (let sensitivityIndex = 0; sensitivityIndex < judgmentSealSensitivityValues.length; sensitivityIndex += 1) {
    const sensitivity = judgmentSealSensitivityValues[sensitivityIndex];
    // A prior status can make only its own recipient's full effects ledger
    // ambiguous. The same two participants in the opposite direction are a
    // distinct recipient and must not suppress this candidate sensitivity.
    const hasCompetingStatusIdentity = liveMechanicsArraySome(judgmentSealStatusObservationPairs, pair => {
      const isClassifiedOtherMechanic = liveMechanicsArrayIncludes(['Poison', 'Bleed', 'Burn', 'Stun', 'Taunt', 'Frostfire'], pair.effectName)
        && pair.effectSourceStatus === 'single_field'
        && liveMechanicsArrayIncludes(['effect', 'curse', 'status'], pair.effectSourceField)
        && pair.effectSourceFieldState === 'nonempty_string';
      if (isClassifiedOtherMechanic) return false;
      // A source status with no verified target can affect any candidate
      // recipient in this response. A verified target scopes the blocker to
      // that recipient even when the event actor is absent or unmapped.
      return pair.targetId == null || pair.targetId === sensitivity.recipientId;
    });
    if (judgmentSealAttackCandidateCount !== 1 || !sensitivity.patchEligible
        || hasCompetingStatusIdentity || sensitivity.events.length !== 1
        || !sensitivity.events[0].isFinalResponseEvent) continue;
    const event = sensitivity.events[0];
    const evidenceRefs = [event.evidenceRef];
    const applierDead = sensitivity.applierLifeState === 'dead';
    liveMechanicsArrayAppend(judgmentSealHypothesisGroups, {
      id: 'judgment-seal-recipient-' + sensitivity.recipientId + '-' + event.logId,
      rationale: applierDead
        ? 'The final same-response Judgment Seal attack row identifies a candidate applier/recipient pair, and the same-response roster explicitly confirms that the applier is defeated. Neither application success nor the death-cleanup rule is known. Compare an inactive recipient against a persisted Engine-shaped 1.32 modifier; both are unweighted simulator assumptions, not claims of observed application or expiry.'
        : 'The final same-response Judgment Seal attack row identifies a candidate applier/recipient pair but does not prove a landed modifier. No same-response status observation identifies this recipient as potentially carrying a prior Judgment Seal effect. The client effects projection is missing (distinct from the Engine-owned empty effects ledger), so compare no active modifier against the Engine-shaped one-applier-action modifier. Application success and post-applier-death cleanup remain unresolved.',
      evidenceRefs,
      options: [
        {
          id: applierDead ? 'no-active-modifier-after-applier-death'
            : 'no-active-modifier-at-current-cursor',
          assumption: applierDead
            ? 'Simulator alternative: the candidate Judgment Seal did not land, or an applied modifier was removed when its applier died; no active damage-taken modifier remains at this decision cursor.'
            : 'Simulator alternative: the candidate Judgment Seal did not land or is no longer active at the current decision cursor.',
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          evidenceRefs,
          patches: [{
            unitId: sensitivity.recipientId,
            path: ['effects'],
            op: 'set',
            value: []
          }]
        },
        {
          id: applierDead ? 'active-modifier-persists-after-applier-death'
            : 'active-applier-owned-one-action-clock',
          assumption: applierDead
            ? 'Simulator alternative: Judgment Seal landed and its Engine-shaped 1.32 damage-taken modifier persists after the applier is defeated. The source does not establish death cleanup or an alternate expiry clock.'
            : 'Simulator alternative: Judgment Seal landed on the recipient and remains active with its Engine-shaped 1.32 damage-taken modifier until the applier next acts. This assumes no intervening applier action; expiry on applier death remains unresolved.',
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          evidenceRefs,
          patches: [{
            unitId: sensitivity.recipientId,
            path: ['effects'],
            op: 'set',
            value: [{
              key: 'damage_taken',
              multiplier: 1.32,
              turns: 1,
              source: 'Judgment Seal',
              applierId: sensitivity.applierId
            }]
          }]
        }
      ]
    });
  }

  // Death Mark's current state is stored in targetMarks, which the
  // current R244 roster does not project. A same-response attack row is only
  // a candidate skill execution; it cannot establish that a mark was applied
  // or whether a prior applier-owned mark remains before the next decision.
  const deathMarkAttackObservationRows = eventEvidence.attackObservations || [];
  for (let rowIndex = 0; rowIndex < deathMarkAttackObservationRows.length; rowIndex += 1) {
    const row = deathMarkAttackObservationRows[rowIndex];
    const skillNameField = readObservedSkillName(row);
    if (!skillNameField.valid) return null;
    if (!skillNameField.present || skillNameField.value !== 'Death Mark') continue;
    const logId = LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.logId) ? row.logId : null;
    const sourceLog = logId === null ? null : liveMechanicsMapGet(sourceLogById, logId);
    if (!sourceLog || sourceLog.kind !== 'attack'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
        || row.source !== 'pvp_battle_state.php'
        || row.observationKind !== 'attack_exchange_formula_snapshot'
        || row.temporalScope !== 'this_exchange_only'
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(row.matchId)
        || row.matchId !== LIVE_MECHANICS_NUMBER(matchId)
        || logId <= eventEvidence.cursor.sinceLogId
        || logId > eventEvidence.cursor.lastLogId
        || !LIVE_MECHANICS_ARRAY_IS_ARRAY(row.formulaFieldsPresent)
        || !readObservationUnitKey(row.actor)
        || !readObservationUnitKey(row.target)
        || !liveMechanicsArrayIncludes(['ally', 'enemy'], row.actor.side)
        || !liveMechanicsArrayIncludes(['ally', 'enemy'], row.target.side)) return null;

    const sourceActorId = liveMechanicsMapGet(nativeByBattleKey, readObservationUnitKey(row.actor));
    const recipientId = liveMechanicsMapGet(nativeByBattleKey, readObservationUnitKey(row.target));
    const sourceActor = sourceActorId ? liveMechanicsMapGet(unitsById, sourceActorId) : null;
    const recipient = recipientId ? liveMechanicsMapGet(unitsById, recipientId) : null;
    if (!sourceActor || !recipient
        || row.actor.side !== sourceActor.side
        || row.target.side !== recipient.side
        || sourceActor.side === recipient.side) return null;

    recordUnmodeledMechanic(
      'Death Mark', recipientId, logId,
      'A same-response Death Mark attack row binds a candidate applier, recipient, match and log cursor but does not prove that the mark was applied. The Engine rider catalogue defines an applier-owned 1.25 target mark consumed by that applier\'s next action, while the current R244 roster does not project targetMarks or expose its current remaining clock. Preserve the candidate as unmodeled coverage; do not synthesize an active mark or assume an evasion/application outcome.',
      sourceActorId,
      'target_mark_state_and_applier_action_clock_unresolved',
      'recipient',
      ['data/skill_riders.json#Death Mark']
    );
  }

  const unmodeledMechanics = liveMechanicsArraySort(
    liveMechanicsArrayMap(liveMechanicsMapValuesArray(unmodeledByMechanicTarget), row => ({
      ...row,
      eventLogIds: liveMechanicsArraySort(row.eventLogIds, (a, b) => a - b),
      evidenceRefs: liveMechanicsArraySort(row.evidenceRefs,
        (a, b) => a === b ? 0 : a < b ? -1 : 1)
    })),
    (a, b) => LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_STRING_LOCALE_COMPARE, a.mechanic, [b.mechanic])
      || LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_STRING_LOCALE_COMPARE,
        LIVE_MECHANICS_STRING(a.targetScope ?? 'recipient'),
        [LIVE_MECHANICS_STRING(b.targetScope ?? 'recipient')])
      || LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_STRING_LOCALE_COMPARE,
        LIVE_MECHANICS_STRING(a.recipientId ?? ''),
        [LIVE_MECHANICS_STRING(b.recipientId ?? '')])
      || LIVE_MECHANICS_REFLECT_APPLY(LIVE_MECHANICS_STRING_LOCALE_COMPARE,
        LIVE_MECHANICS_STRING(a.sourceActorId ?? ''),
        [LIVE_MECHANICS_STRING(b.sourceActorId ?? '')]));

  // The strict hypothesis materializer validates Frostfire patches against
  // this detached baseline, not the original event-time roster. Bind patch
  // eligibility to the exact own-data absence proof that will cross that
  // boundary. If source/prototype detachment made a recipient unknown, retain
  // its already-recorded unmodeled evidence and suppress only its Frostfire
  // sensitivity group; never weaken LiveHypothesisDecision's validator.
  const materializerBaseline = snapshotRosterForHypothesisMaterializer(currentRoster);
  if (!materializerBaseline) return null;
  const detachedFrostfireAbsentIds = new LIVE_MECHANICS_SET();
  for (let index = 0; index < materializerBaseline.length; index += 1) {
    const unit = materializerBaseline[index];
    if (!unit || typeof unit !== 'object') continue;
    const idDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'id');
    const stateDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(
      unit, 'frostfireEffectsFieldState'
    );
    const ledgerDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'frostfireEffects');
    if (!idDescriptor || !hasOwnDataDescriptorValue(idDescriptor)
        || idDescriptor.enumerable !== true
        || typeof idDescriptor.value !== 'string'
        || !stateDescriptor || !hasOwnDataDescriptorValue(stateDescriptor)
        || stateDescriptor.enumerable !== true || stateDescriptor.value !== 'absent'
        || ledgerDescriptor) continue;
    const legacyDescriptor = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'sourceFieldStates');
    if (legacyDescriptor) {
      if (!hasOwnDataDescriptorValue(legacyDescriptor) || legacyDescriptor.enumerable !== true
          || !legacyDescriptor.value || typeof legacyDescriptor.value !== 'object'
          || LIVE_MECHANICS_ARRAY_IS_ARRAY(legacyDescriptor.value)) continue;
      const legacyPrototype = LIVE_MECHANICS_GET_PROTOTYPE_OF(legacyDescriptor.value);
      if (legacyPrototype !== LIVE_MECHANICS_OBJECT_PROTOTYPE && legacyPrototype !== null) continue;
      const legacyTag = LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(
        legacyDescriptor.value, 'frostfireEffects'
      );
      if (legacyTag && (!hasOwnDataDescriptorValue(legacyTag)
          || legacyTag.enumerable !== true || legacyTag.value !== 'absent')) continue;
      if (LIVE_MECHANICS_GET_OWN_PROPERTY_DESCRIPTOR(
        legacyDescriptor.value, 'frostfireEffectsFieldState'
      )) continue;
    }
    liveMechanicsSetAdd(detachedFrostfireAbsentIds, idDescriptor.value);
  }
  const eligibleFrostfireHypothesisGroups = [];
  for (let groupIndex = 0; groupIndex < frostfireHypothesisGroups.length; groupIndex += 1) {
    const group = frostfireHypothesisGroups[groupIndex];
    let recipientId = null;
    for (let optionIndex = 0; optionIndex < group.options.length && recipientId === null; optionIndex += 1) {
      const patches = group.options[optionIndex].patches;
      for (let patchIndex = 0; patchIndex < patches.length; patchIndex += 1) {
        if (patches[patchIndex].path?.[0] === 'frostfireEffects') {
          recipientId = patches[patchIndex].unitId;
          break;
        }
      }
    }
    if (recipientId !== null && liveMechanicsSetHas(detachedFrostfireAbsentIds, recipientId)) {
      liveMechanicsArrayAppend(eligibleFrostfireHypothesisGroups, group);
    }
  }

const tokenTransitionHypothesisGroups = [];
  const tokenActor = liveMechanicsMapGet(unitsById, actorId);
  const hypothesisOnlyTokenCandidates =
    NativeActionCatalog.getNativeHypothesisOnlyTokenCandidatesForIssuedActionSet(currentLegalActions);
  let actorTokens = tokenActor ? inspectProjectedOwnField(tokenActor, 'tokens')
    : { valid: false, present: false, value: undefined };
  let actorTokensMax = tokenActor ? inspectProjectedOwnField(tokenActor, 'tokensMax')
    : { valid: false, present: false, value: undefined };

  // The current-viewer Native adapter can issue an exact own-roster token
  // candidate without attaching the mechanics provider's generic
  // sourceFieldStates tags to tokens/tokensMax. In that case use the already
  // verified Native issuer snapshot only after matching both fields against
  // fresh own-data values on the same actor row. This is not viewer UI data or
  // a source-knownness claim; it is the decision-local Native preflight fact.
  if (hypothesisOnlyTokenCandidates.length > 0) {
    const issuerBinding = NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(
      hypothesisOnlyTokenCandidates[0]
    );
    const rosterTokens = tokenActor ? readOwnDataValue(tokenActor, 'tokens')
      : { valid: false, present: false, value: undefined };
    const rosterTokensMax = tokenActor ? readOwnDataValue(tokenActor, 'tokensMax')
      : { valid: false, present: false, value: undefined };
    if (!issuerBinding || issuerBinding.actorId !== actorId
        || !rosterTokens.valid || !rosterTokens.present
        || !rosterTokensMax.valid || !rosterTokensMax.present
        || rosterTokens.value !== issuerBinding.actorTokens
        || rosterTokensMax.value !== issuerBinding.actorTokensMax
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(issuerBinding.actorTokens) || issuerBinding.actorTokens < 0
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(issuerBinding.actorTokensMax) || issuerBinding.actorTokensMax < 1
        || issuerBinding.actorTokens > issuerBinding.actorTokensMax) {
      throw new LIVE_MECHANICS_TYPE_ERROR('Native conditional token candidate does not match the current actor own-data token row');
    }
    if (actorTokens.valid && actorTokens.present && actorTokens.value !== issuerBinding.actorTokens) {
      throw new LIVE_MECHANICS_TYPE_ERROR('projected actor token balance disagrees with the Native conditional candidate issuer');
    }
    if (actorTokensMax.valid && actorTokensMax.present
        && actorTokensMax.value !== issuerBinding.actorTokensMax) {
      throw new LIVE_MECHANICS_TYPE_ERROR('projected actor token cap disagrees with the Native conditional candidate issuer');
    }
    actorTokens = { valid: true, present: true, value: issuerBinding.actorTokens };
    actorTokensMax = { valid: true, present: true, value: issuerBinding.actorTokensMax };
    for (let index = 1; index < hypothesisOnlyTokenCandidates.length; index += 1) {
      const binding = NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(
        hypothesisOnlyTokenCandidates[index]
      );
      if (!binding || binding.actorId !== actorId
          || binding.actorTokens !== issuerBinding.actorTokens
          || binding.actorTokensMax !== issuerBinding.actorTokensMax) {
        throw new LIVE_MECHANICS_TYPE_ERROR('Native conditional token candidates do not share one exact actor ledger snapshot');
      }
    }
  }

  const tokenCandidateBindings = [];
  const tokenCandidateIdentities = new LIVE_MECHANICS_SET();
  const tokenCandidateSources = [];
  for (let index = 0; index < currentLegalActions.length; index += 1) {
    liveMechanicsArrayAppend(tokenCandidateSources, {
      action: currentLegalActions[index],
      hypothesisOnly: false
    });
  }
  for (let index = 0; index < hypothesisOnlyTokenCandidates.length; index += 1) {
    liveMechanicsArrayAppend(tokenCandidateSources, {
      action: hypothesisOnlyTokenCandidates[index],
      hypothesisOnly: true
    });
  }

  if (actorTokens.valid && actorTokens.present
      && actorTokensMax.valid && actorTokensMax.present
      && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(actorTokens.value) && actorTokens.value >= 0
      && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(actorTokensMax.value) && actorTokensMax.value > 0
      && actorTokens.value <= actorTokensMax.value) {
    if (tokenCandidateSources.length > 0
        && typeof decisionModule?.candidateExecutionIdentity !== 'function') {
      throw new LIVE_MECHANICS_TYPE_ERROR('token settlement hypotheses require the maintained candidate execution identity');
    }
    for (let actionIndex = 0; actionIndex < tokenCandidateSources.length; actionIndex += 1) {
      const source = tokenCandidateSources[actionIndex];
      const action = source.action;
      const candidateIssuerBinding = source.hypothesisOnly
        ? NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(action) : null;
      const candidateActor = readOwnDataValue(action, 'actorId');
      if (!candidateActor.valid) {
        throw new LIVE_MECHANICS_TYPE_ERROR('current Native candidate must expose an own-data actor identity');
      }
      if (candidateActor.value !== actorId) continue;

      const skillField = readOwnDataValue(action, 'skill');
      if (!skillField.valid || !skillField.value || typeof skillField.value !== 'object'
          || LIVE_MECHANICS_ARRAY_IS_ARRAY(skillField.value)) {
        throw new LIVE_MECHANICS_TYPE_ERROR('current Native token candidate has an invalid skill record');
      }
      const skillName = readOwnDataValue(skillField.value, 'name');
      const skillCost = readOwnDataValue(skillField.value, 'cost');
      const transitionField = readOwnDataValue(action, 'tokenTransition');
      if (!transitionField.present) continue;
      if (!transitionField.valid || !transitionField.value
          || typeof transitionField.value !== 'object'
          || LIVE_MECHANICS_ARRAY_IS_ARRAY(transitionField.value)) {
        throw new LIVE_MECHANICS_TYPE_ERROR('current Native token candidate has an invalid own-data transition');
      }

      const transition = transitionField.value;
      const cost = readOwnDataValue(transition, 'cost');
      const gain = readOwnDataValue(transition, 'gain');
      const max = readOwnDataValue(transition, 'max');
      const costPhase = readOwnDataValue(transition, 'costPhase');
      const gainPhase = readOwnDataValue(transition, 'gainPhase');
      const gainOnlyIfActorAlive = readOwnDataValue(transition, 'gainOnlyIfActorAlive');
      if (!skillName.valid || typeof skillName.value !== 'string' || !liveMechanicsStringTrim(skillName.value)
          || !skillCost.valid || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(skillCost.value) || skillCost.value < 0
          || !cost.valid || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(cost.value) || cost.value < 0
          || !gain.valid || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(gain.value) || gain.value < 0
          || !max.valid || max.value !== actorTokensMax.value
          || !costPhase.valid || costPhase.value !== 'before_action'
          || !gainPhase.valid || gainPhase.value !== 'after_action'
          || !gainOnlyIfActorAlive.valid || gainOnlyIfActorAlive.value !== true
          || cost.value !== skillCost.value) {
        throw new LIVE_MECHANICS_TYPE_ERROR('current Native token candidate does not bind a canonical cost and fixed R244 ledger');
      }

      let hypothesisCandidateKind = null;
      let lifecycleFieldNames = [];
      if (source.hypothesisOnly) {
        hypothesisCandidateKind = candidateIssuerBinding?.candidateKind || null;
        if (!candidateIssuerBinding
            || typeof candidateIssuerBinding.decisionKey !== 'string'
            || !liveMechanicsStringTrim(candidateIssuerBinding.decisionKey)
            || !['token_affordability_blocked', 'token_lifecycle_unresolved'].includes(hypothesisCandidateKind)
            || !NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
              action, actorId, actorTokens.value, actorTokensMax.value, cost.value,
              candidateIssuerBinding.decisionKey, hypothesisCandidateKind)) {
          throw new LIVE_MECHANICS_TYPE_ERROR('hypothesis-only token candidate lost its exact Native issuer binding');
        }
        const legalityEvidence = readOwnDataValue(action, 'legalityEvidence');
        const tokenCostEvidence = legalityEvidence.valid
          ? readOwnDataValue(legalityEvidence.value, 'tokenCost') : { valid: false };
        const readiness = tokenCostEvidence.valid
          ? readOwnDataValue(tokenCostEvidence.value, 'readiness') : { valid: false };
        const readinessStatus = readiness.valid
          ? readOwnDataValue(readiness.value, 'status') : { valid: false };
        const readinessTokens = readiness.valid
          ? readOwnDataValue(readiness.value, 'currentTokens') : { valid: false };
        const readinessCost = readiness.valid
          ? readOwnDataValue(readiness.value, 'requiredTokens') : { valid: false };
        const readinessAfterCost = readiness.valid
          ? readOwnDataValue(readiness.value, 'remainingAfterCost') : { valid: false };
        if (!readinessStatus.valid
            || !readinessTokens.valid || readinessTokens.value !== actorTokens.value
            || !readinessCost.valid || readinessCost.value !== cost.value) {
          throw new LIVE_MECHANICS_TYPE_ERROR('hypothesis-only token candidate must retain exact Native readiness evidence');
        }
        if (hypothesisCandidateKind === 'token_affordability_blocked') {
          if (actorTokens.value >= cost.value || readinessStatus.value !== 'blocked'
              || !readinessAfterCost.valid || readinessAfterCost.value !== null) {
            throw new LIVE_MECHANICS_TYPE_ERROR('affordability hypothesis candidate must remain blocked at the same actor token cursor');
          }
        } else {
          if (actorTokens.value < cost.value || readinessStatus.value !== 'satisfied'
              || !readinessAfterCost.valid || readinessAfterCost.value !== actorTokens.value - cost.value) {
            throw new LIVE_MECHANICS_TYPE_ERROR('lifecycle hypothesis candidate must remain affordable at the same actor token cursor');
          }
          const observationField = readOwnDataValue(legalityEvidence.value, 'tokenLifecycleObservation');
          const observation = observationField.valid ? observationField.value : null;
          const observationSchema = observation ? readOwnDataValue(observation, 'schema') : { valid: false };
          const observationAuthority = observation ? readOwnDataValue(observation, 'authority') : { valid: false };
          const observationSource = observation ? readOwnDataValue(observation, 'source') : { valid: false };
          const observationStatus = observation ? readOwnDataValue(observation, 'status') : { valid: false };
          const observationProbabilities = observation ? readOwnDataValue(observation, 'probabilitiesAssigned') : { valid: false };
          const fields = observation ? readOwnDataValue(observation, 'fields') : { valid: false };
          if (!observationSchema.valid
              || observationSchema.value !== 'veyra.current_viewer_token_lifecycle_observation.v1'
              || !observationAuthority.valid
              || observationAuthority.value !== 'field_presence_and_type_only_not_settlement_authority'
              || !observationSource.valid || observationSource.value !== 'same_response_me_skills'
              || !observationStatus.valid || observationStatus.value !== 'observed_unmodeled'
              || !observationProbabilities.valid || observationProbabilities.value !== false
              || !fields.valid || !LIVE_MECHANICS_ARRAY_IS_ARRAY(fields.value)
              || fields.value.length < 1 || fields.value.length > 6
              || !LIVE_MECHANICS_ARRAY_IS_ARRAY(candidateIssuerBinding.lifecycleFieldNames)
              || candidateIssuerBinding.lifecycleFieldNames.length !== fields.value.length) {
            throw new LIVE_MECHANICS_TYPE_ERROR('lifecycle hypothesis candidate requires a bounded same-response free-proc type-state observation');
          }
          const allowedLifecycleFields = [
            'freeTokenProc', 'free_token_proc', 'freeTokenChance', 'free_token_chance',
            'freeTokenChanceMode', 'free_token_chance_mode'
          ];
          for (let fieldIndex = 0; fieldIndex < fields.value.length; fieldIndex += 1) {
            const field = readOwnDataValue(fields.value[fieldIndex], 'name');
            const valueState = readOwnDataValue(fields.value[fieldIndex], 'valueState');
            if (!field.valid || !liveMechanicsArrayIncludes(allowedLifecycleFields, field.value)
                || !valueState.valid || typeof valueState.value !== 'string'
                || field.value !== candidateIssuerBinding.lifecycleFieldNames[fieldIndex]) {
              throw new LIVE_MECHANICS_TYPE_ERROR('lifecycle hypothesis candidate field names do not match the Native issuer observation');
            }
            const rawValue = readOwnDataValue(fields.value[fieldIndex], 'value');
            if (rawValue.present) {
              throw new LIVE_MECHANICS_TYPE_ERROR('lifecycle hypothesis observation must not contain raw descriptor values');
            }
          }
          lifecycleFieldNames = [];
          for (let fieldIndex = 0; fieldIndex < candidateIssuerBinding.lifecycleFieldNames.length; fieldIndex += 1) {
            liveMechanicsArrayAppend(lifecycleFieldNames,
              candidateIssuerBinding.lifecycleFieldNames[fieldIndex]);
          }
        }
      } else if (actorTokens.value < cost.value) {
        throw new LIVE_MECHANICS_TYPE_ERROR('ordinary Native token candidate is no longer affordable at the current actor cursor');
      }
      if (cost.value === 0 && gain.value === 0) continue;

      const executionIdentity = decisionModule.candidateExecutionIdentity(action);
      if (typeof executionIdentity !== 'string' || !liveMechanicsStringTrim(executionIdentity)
          || executionIdentity.length > 4096
          || liveMechanicsSetHas(tokenCandidateIdentities, executionIdentity)) {
        throw new LIVE_MECHANICS_TYPE_ERROR('current Native token candidates require unique bounded execution identities');
      }
      if (tokenCandidateBindings.length >= 32) {
        throw new LIVE_MECHANICS_RANGE_ERROR('current Native token candidate scope exceeds the bounded hypothesis capacity');
      }
      liveMechanicsSetAdd(tokenCandidateIdentities, executionIdentity);
      liveMechanicsArrayAppend(tokenCandidateBindings, {
        actorId,
        candidateExecutionIdentity: executionIdentity,
        canonicalCost: cost.value,
        declaredGain: gain.value,
        skillName: skillName.value,
        hypothesisOnly: source.hypothesisOnly,
        ...(source.hypothesisOnly ? {
          nativeDecisionKey: candidateIssuerBinding.decisionKey,
          candidateKind: hypothesisCandidateKind,
          lifecycleFieldNames
        } : {})
      });
    }
  }

  if (tokenCandidateBindings.length > 0) {
    const tokenEvidenceRef = 'live-response:' + LIVE_MECHANICS_STRING(matchId)
      + ':cursor:' + LIVE_MECHANICS_STRING(eventEvidence.cursor.lastLogId)
      + ':actor:' + actorId + ':token-ledger';
    const tokenEvidenceRefs = [tokenEvidenceRef];
    const tokenOptions = [{
      id: 'r244-baseline-canonical-before-action-no-gain',
      assumption: 'Maintain the exact current Native candidate transitions: canonical cost before action, no gain and no refund. No settlement policy is applied to any other candidate in this world.',
      evidenceClass: 'simulator_assumption',
      confidenceBand: 'unrated',
      evidenceRefs: tokenEvidenceRefs,
      patches: []
    }];
    const settlementAlternatives = [
      {
        id: 'canonical-cost-after-action',
        assumption: 'Simulator alternative: charge this exact candidate canonical cost after successful resolution.',
        policy: {
          costMode: 'canonical',
          costPhase: 'after_action',
          gainMode: 'none',
          gainOnlyIfActorAlive: true
        }
      },
      {
        id: 'eligible-free-proc-no-debit',
        assumption: 'Simulator alternative: waive this exact candidate canonical debit as an unweighted free-proc case.',
        policy: {
          costMode: 'free_proc',
          costPhase: 'before_action',
          gainMode: 'none',
          gainOnlyIfActorAlive: true
        }
      },
      {
        id: 'eligible-declared-gain-only-if-actor-alive',
        assumption: 'Simulator alternative: apply only this candidate already-declared post-action gain and only if its actor survives.',
        requiresDeclaredGain: true,
        policy: {
          costMode: 'canonical',
          costPhase: 'before_action',
          gainMode: 'declared_gain',
          gainOnlyIfActorAlive: true
        }
      },
      {
        id: 'full-cost-refund-only-if-actor-alive',
        assumption: 'Simulator alternative: refund this candidate canonical cost after resolution only if its actor survives.',
        policy: {
          costMode: 'canonical',
          costPhase: 'before_action',
          gainMode: 'refund_cost',
          gainOnlyIfActorAlive: true
        }
      },
      {
        id: 'full-cost-refund-even-if-actor-dies',
        assumption: 'Simulator alternative: refund this candidate canonical cost after resolution even if its actor dies.',
        policy: {
          costMode: 'canonical',
          costPhase: 'before_action',
          gainMode: 'refund_cost',
          gainOnlyIfActorAlive: false
        }
      }
    ];

    for (let candidateIndex = 0; candidateIndex < tokenCandidateBindings.length; candidateIndex += 1) {
      const candidate = tokenCandidateBindings[candidateIndex];
      for (let alternativeIndex = 0; alternativeIndex < settlementAlternatives.length; alternativeIndex += 1) {
        const alternative = settlementAlternatives[alternativeIndex];
        if (candidate.hypothesisOnly && alternative.id !== 'eligible-free-proc-no-debit') continue;
        if (alternative.requiresDeclaredGain && candidate.declaredGain <= 0) continue;
        liveMechanicsArrayAppend(tokenOptions, {
          id: 'candidate-' + candidateIndex + '-' + alternative.id,
          assumption: alternative.assumption + ' Candidate skill: ' + candidate.skillName
            + '; canonical cost: ' + candidate.canonicalCost + '.',
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          evidenceRefs: tokenEvidenceRefs,
          patches: [],
          engineAssumptions: {
            tokenTransitionPolicy: {
              actorId: candidate.actorId,
              candidateExecutionIdentity: candidate.candidateExecutionIdentity,
              canonicalCost: candidate.canonicalCost,
              costMode: alternative.policy.costMode,
              costPhase: alternative.policy.costPhase,
              gainMode: alternative.policy.gainMode,
              gainOnlyIfActorAlive: alternative.policy.gainOnlyIfActorAlive,
              ...(candidate.hypothesisOnly ? {
                hypothesisOnlyCandidate: true,
                nativeDecisionKey: candidate.nativeDecisionKey,
                candidateKind: candidate.candidateKind,
                lifecycleFieldNames: candidate.lifecycleFieldNames
              } : {})
            }
          }
        });
      }
    }

    liveMechanicsArrayAppend(tokenTransitionHypothesisGroups, {
      id: 'native-token-settlement-actor-' + actorId,
      rationale: 'Candidate-bound token transitions remain separate and unweighted. Affordability-blocked candidates and affordable candidates with same-response free-proc field type-state observations receive only one bounded simulator-only no-debit alternative; they never enter ordinary legal actions or live submission.',
      evidenceRefs: tokenEvidenceRefs,
      options: tokenOptions
    });
  }

const hypothesisGroupArrays = [
    aegisHypothesisGroups, aegisRosterLedgerHypothesisGroups, aegisOverkillPolicyGroups, statusHypothesisGroups,
    eligibleFrostfireHypothesisGroups, judgmentSealHypothesisGroups,
    elementalDominionHypothesisGroups, tauntHypothesisGroups,
    tokenTransitionHypothesisGroups
  ];
  const hypothesisGroups = [];
  for (let groupArrayIndex = 0; groupArrayIndex < hypothesisGroupArrays.length; groupArrayIndex += 1) {
    const groupArray = hypothesisGroupArrays[groupArrayIndex];
    for (let groupIndex = 0; groupIndex < groupArray.length; groupIndex += 1) {
      liveMechanicsArrayAppend(hypothesisGroups, groupArray[groupIndex]);
    }
  }

  if (hypothesisGroups.length > 0 && aegisRosterLedgerScaffoldPatches.length > 0
      && aegisRosterLedgerHypothesisGroups.length === 0) {
    // Preserve strict whole-roster validation even when the only independent
    // sensitivity axis is another observed mechanic (for example Poison). Put
    // non-recipient Aegis ledger scaffolding on the first actual group, with
    // identical patches in every option; do not create a duplicate no-op axis.
    const scaffoldCarrier = hypothesisGroups[0];
    for (let optionIndex = 0; optionIndex < scaffoldCarrier.options.length; optionIndex += 1) {
      const option = scaffoldCarrier.options[optionIndex];
      for (let patchIndex = 0; patchIndex < aegisRosterLedgerScaffoldPatches.length; patchIndex += 1) {
        liveMechanicsArrayAppend(option.patches, aegisRosterLedgerScaffoldPatches[patchIndex]);
      }
    }
  }

  if (hypothesisGroups.length === 0 && unmodeledMechanics.length === 0) return null;
  if (!decisionModule || typeof decisionModule.buildLiveHypothesisSet !== 'function') {
    throw new LIVE_MECHANICS_TYPE_ERROR('live hypothesis decision module must be injected by the registered player kernel');
  }
  return decisionModule.buildLiveHypothesisSet({
    matchId,
    turnNo,
    actorId,
    baselineState: materializerBaseline,
    sourceCursor: eventEvidence.cursor,
    hypothesisGroups,
    unmodeledMechanics,
    maxScenarioCount: 256,
    nativeHypothesisOnlyTokenCandidates: hypothesisOnlyTokenCandidates
  });
}
 
/**
 * Keep a bounded match-scoped Aegis evidence ledger for one auto-player
 * lifetime. Poison and Bleed application/refresh rows remain in unmodeled
 * mechanic coverage even when a single event with explicit source absence
 * yields bounded simulator sensitivity worlds; only a source-backed lifecycle
 * reducer can establish the current clock and refresh chronology. Only typed
 * identities/cursors survive in the Aegis session; no raw response bodies,
 * player names, account fields or full log content are retained.
 */
function createLiveMechanicsHypothesisSession({
  decisionModule,
  maxTrackedRecipients = 5,
  maxLogSpan = 128
} = {}) {
  if (!decisionModule || typeof decisionModule.buildLiveHypothesisSet !== 'function') {
    throw new LIVE_MECHANICS_TYPE_ERROR('session requires the registered live hypothesis decision module');
  }
  if (!LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(maxTrackedRecipients) || maxTrackedRecipients < 1 || maxTrackedRecipients > 20
      || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(maxLogSpan) || maxLogSpan < 2 || maxLogSpan > 2048) {
    throw new LIVE_MECHANICS_RANGE_ERROR('session bounds are invalid');
  }
  let activeMatchId = null;
  let activeActorId = null;
  let lastCursor = null;
  const relations = new LIVE_MECHANICS_MAP();
  let coverageFailure = null;

  function markCoverageIncomplete(reason) {
    if (coverageFailure == null) coverageFailure = reason;
  }

  function throwIfCoverageIncomplete() {
    if (coverageFailure == null) return;
    const error = new LIVE_MECHANICS_ERROR('live mechanics hypothesis session coverage is incomplete: ' + coverageFailure);
    error.code = 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE';
    error.coverageFailure = coverageFailure;
    throw error;
  }

  function reset() {
    activeMatchId = null;
    activeActorId = null;
    lastCursor = null;
    liveMechanicsMapClear(relations);
    coverageFailure = null;
  }

  // Invalid input cannot silently turn an active session into a fresh one.
  // The retained Aegis relations describe events before this batch; without a
  // verifiable contiguous response they cannot be safely carried or expired.
  function rejectUnverifiableInput(reason, verifiedOwnerChanged = false) {
    if (verifiedOwnerChanged) {
      reset();
      return null;
    }
    const hasSessionHistory = activeMatchId !== null || activeActorId !== null
      || lastCursor !== null || liveMechanicsMapSize(relations) > 0 || coverageFailure !== null;
    if (hasSessionHistory) {
      markCoverageIncomplete(reason);
      throwIfCoverageIncomplete();
    }
    reset();
    return null;
  }

  function provide(input = {}) {
    const matchId = LIVE_MECHANICS_STRING(input.matchId ?? '');
    const actorId = typeof input.actorId === 'string' && liveMechanicsStringTrim(input.actorId)
      ? input.actorId : null;
    const evidence = input.eventEvidence;
    const cursor = evidence?.cursor;
    const incomingOwnerIsBound = Boolean(liveMechanicsStringTrim(matchId) && actorId
      && typeof evidence?.matchId === 'string' && evidence.matchId === matchId
      && LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(LIVE_MECHANICS_NUMBER(input.turnNo))
      && LIVE_MECHANICS_NUMBER(evidence.turnNo) === LIVE_MECHANICS_NUMBER(input.turnNo));
    const sessionOwnerChanged = activeMatchId !== matchId || activeActorId !== actorId;
    const verifiedOwnerChanged = activeMatchId !== null && activeActorId !== null
      && sessionOwnerChanged && incomingOwnerIsBound;
    if (evidence?.cursor?.status !== 'contiguous_response_batch_only'
        || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(cursor.sinceLogId) || !LIVE_MECHANICS_NUMBER_IS_SAFE_INTEGER(cursor.lastLogId)
        || cursor.sinceLogId > cursor.lastLogId
        || LIVE_MECHANICS_STRING(evidence.matchId) !== matchId
        || !actorId
        || LIVE_MECHANICS_NUMBER(evidence.turnNo) !== LIVE_MECHANICS_NUMBER(input.turnNo)
        || !LIVE_MECHANICS_ARRAY_IS_ARRAY(evidence.logRows)
        || !LIVE_MECHANICS_ARRAY_IS_ARRAY(evidence.supportObservations)
        || !LIVE_MECHANICS_ARRAY_IS_ARRAY(evidence.attackObservations)
        || (evidence.effectObservations != null && !LIVE_MECHANICS_ARRAY_IS_ARRAY(evidence.effectObservations))) {
      return rejectUnverifiableInput('aegis_session_evidence_unverifiable', verifiedOwnerChanged);
    }
    const cursorDiscontinuity = !sessionOwnerChanged && lastCursor != null
      && (cursor.sinceLogId !== lastCursor || cursor.lastLogId < lastCursor);
    if (sessionOwnerChanged) {
      liveMechanicsMapClear(relations);
      coverageFailure = null;
      lastCursor = null;
    } else if (cursorDiscontinuity) {
      // A gap invalidates the action clocks for every retained relation.
      // Do not clear the relations and then rank a misleading remainder.
      liveMechanicsMapClear(relations);
      markCoverageIncomplete('aegis_session_cursor_discontinuity');
    }
    activeMatchId = matchId;
    activeActorId = actorId;

    const roster = LIVE_MECHANICS_ARRAY_IS_ARRAY(input.currentRoster) ? input.currentRoster : [];
    const nativeByBattleKey = new LIVE_MECHANICS_MAP();
    const battleKeyByNativeId = new LIVE_MECHANICS_MAP();
    const nativeMappingEntries = liveMechanicsObjectEntries(input.nativeIdToBattleKey || {});
    for (let mappingIndex = 0; mappingIndex < nativeMappingEntries.length; mappingIndex += 1) {
      const mappingEntry = nativeMappingEntries[mappingIndex];
      const nativeId = mappingEntry[0];
      const battleKeyValue = mappingEntry[1];
      const battleKey = LIVE_MECHANICS_STRING(battleKeyValue ?? '');
      if (!nativeId || !battleKey || liveMechanicsMapHas(nativeByBattleKey, battleKey)
          || liveMechanicsMapHas(battleKeyByNativeId, LIVE_MECHANICS_STRING(nativeId))) {
        return rejectUnverifiableInput('aegis_session_mapping_unverifiable');
      }
      liveMechanicsMapSet(nativeByBattleKey, battleKey, LIVE_MECHANICS_STRING(nativeId));
      liveMechanicsMapSet(battleKeyByNativeId, LIVE_MECHANICS_STRING(nativeId), battleKey);
    }
    const units = new LIVE_MECHANICS_MAP();
    for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
      const unit = roster[rosterIndex];
      liveMechanicsMapSet(units, LIVE_MECHANICS_STRING(unit?.id ?? ''), unit);
    }
    const sourceLogById = indexSourceLogRows(evidence.logRows);
    if (sourceLogById === null) {
      return rejectUnverifiableInput('aegis_session_log_identity_unverifiable');
    }
    const recognizedAegisRows = [];
    const recognizedAegisSourceRows = new LIVE_MECHANICS_WEAK_SET();
    const seenAegisLogIds = new LIVE_MECHANICS_SET();
    for (let rowIndex = 0; rowIndex < evidence.supportObservations.length; rowIndex += 1) {
      const row = evidence.supportObservations[rowIndex];
      const resolved = resolveAegisInterventionRow(
        row, cursor, sourceLogById, nativeByBattleKey, units);
      if (!resolved.recognized) continue;
      if (!resolved.valid || liveMechanicsSetHas(seenAegisLogIds, resolved.logId)) {
        markCoverageIncomplete('aegis_event_identity_unresolved');
        throwIfCoverageIncomplete();
      }
      liveMechanicsSetAdd(seenAegisLogIds, resolved.logId);
      liveMechanicsWeakSetAdd(recognizedAegisSourceRows, row);
      liveMechanicsArrayAppend(recognizedAegisRows, resolved);
    }
    const actionIntervals = [];
    const relationEntriesForIntervals = liveMechanicsMapEntriesArray(relations);
    for (let relationIndex = 0; relationIndex < relationEntriesForIntervals.length; relationIndex += 1) {
      const recipientId = relationEntriesForIntervals[relationIndex][0];
      const relation = relationEntriesForIntervals[relationIndex][1];
      const recipient = liveMechanicsMapGet(units, recipientId);
      if (!recipient || !liveMechanicsHasOwn(recipient, 'aegisProtections')) {
        liveMechanicsArrayAppend(actionIntervals, {
          afterLogId: LIVE_MECHANICS_MATH_MAX(relation.lastProcessedLogId, relation.eventLogId)
        });
      }
    }
    for (let rowIndex = 0; rowIndex < recognizedAegisRows.length; rowIndex += 1) {
      const row = recognizedAegisRows[rowIndex];
      const recipient = liveMechanicsMapGet(units, row.recipientId);
      if (!recipient || !liveMechanicsHasOwn(recipient, 'aegisProtections')) {
        // A new cast starts a fresh relation clock; earlier rows in the same
        // contiguous response predate this relation and cannot consume it.
        liveMechanicsArrayAppend(actionIntervals, { afterLogId: row.logId });
      }
    }
    let actionRows = [];
    if (actionIntervals.length > 0) {
      actionRows = reconcileAegisSessionActionRows({
        logRows: evidence.logRows,
        attackObservations: evidence.attackObservations,
        supportObservations: evidence.supportObservations,
        cursor,
        recognizedAegisRows,
        actionIntervals
      });
      if (!actionRows) {
        markCoverageIncomplete('aegis_action_observation_unresolved');
        throwIfCoverageIncomplete();
      }
    }
    const newAegisRows = liveMechanicsArraySort(liveMechanicsArrayCopy(recognizedAegisRows),
      (a, b) => a.logId - b.logId);

    // Advance existing relation clocks using only subsequent, uniquely keyed
    // protector-owned action rows from the contiguous response batch.
    const relationEntriesForAdvance = liveMechanicsMapEntriesArray(relations);
    for (let relationIndex = 0; relationIndex < relationEntriesForAdvance.length; relationIndex += 1) {
      const recipientId = relationEntriesForAdvance[relationIndex][0];
      const relation = relationEntriesForAdvance[relationIndex][1];
      const recipient = liveMechanicsMapGet(units, recipientId);
      if (!recipient) {
        markCoverageIncomplete('aegis_relation_recipient_missing');
        continue;
      }
      if (liveMechanicsHasOwn(recipient, 'aegisProtections')) {
        // The exact source field now supersedes the retained hypothesis.
        liveMechanicsMapDelete(relations, recipientId);
        continue;
      }
      const protectorId = liveMechanicsMapGet(nativeByBattleKey, relation.protectorKey);
      const protector = protectorId ? liveMechanicsMapGet(units, protectorId) : null;
      if (!protector || protectorId !== relation.protectorId
          || protectorId === recipientId
          || liveMechanicsMapGet(battleKeyByNativeId, recipientId) !== relation.recipientKey
          || protector.side !== recipient.side) {
        markCoverageIncomplete('aegis_relation_identity_lost');
        continue;
      }
      let consumed = 0;
      for (let actionIndex = 0; actionIndex < actionRows.length; actionIndex += 1) {
        const action = actionRows[actionIndex];
        if (action.logId > relation.lastProcessedLogId
            && action.logId > relation.eventLogId
            && action.actorKey === relation.protectorKey
            && action.skillName !== 'Aegis Intervention') {
          consumed += 1;
        }
      }
      relation.observedProtectorActions += consumed;
      relation.lastProcessedLogId = cursor.lastLogId;
      if (relation.observedProtectorActions >= 2) liveMechanicsMapDelete(relations, recipientId);
    }

    // A later observed Aegis cast supersedes the previous live relation for
    // that recipient. If further protector actions appear later in this same
    // response batch, count them against the newly observed relation below.
    for (let rowIndex = 0; rowIndex < newAegisRows.length; rowIndex += 1) {
      const row = newAegisRows[rowIndex];
      // The resolver returned a detached scalar snapshot. Never reread the
      // caller-owned observation after its descriptor validation boundary.
      const { protectorId, recipientId, actorKey, targetKey, logId, skillName } = row;
      const protector = liveMechanicsMapGet(units, protectorId);
      const recipient = liveMechanicsMapGet(units, recipientId);
      if (!protector || !recipient || protectorId === recipientId) {
        markCoverageIncomplete('aegis_event_identity_unresolved');
        continue;
      }
      if (liveMechanicsHasOwn(recipient, 'aegisProtections')) continue;
      const prior = liveMechanicsMapGet(relations, recipientId);
      if (prior && prior.protectorId !== protectorId) {
        // The Engine rejects an active foreign protector and has no
        // replacement-priority rule. Preserve the original relation and
        // withhold every hypothesis world instead of choosing the latest cast.
        markCoverageIncomplete('aegis_multiple_protectors_unresolved');
        continue;
      }
      if (!prior && liveMechanicsMapSize(relations) >= maxTrackedRecipients) {
        // Keep the stored set bounded, but never evict an unresolved recipient
        // or return a ranking over the retained subset.
        markCoverageIncomplete('aegis_recipient_tracking_limit_exceeded');
        continue;
      }
      // Same-protector refresh is the only replacement the Engine contract
      // permits. It restarts this pair's event cursor and action clock.
      liveMechanicsMapSet(relations, recipientId, {
        protectorId,
        protectorKey: actorKey,
        recipientKey: targetKey,
        eventLogId: logId,
        lastProcessedLogId: logId,
        observedProtectorActions: 0,
        skillName
      });
    }

    // Count subsequent protector actions after any newly observed casts. The
    // previous cursor ensures the same row is never consumed twice.
    const relationEntriesForActions = liveMechanicsMapEntriesArray(relations);
    for (let relationIndex = 0; relationIndex < relationEntriesForActions.length; relationIndex += 1) {
      const recipientId = relationEntriesForActions[relationIndex][0];
      const relation = relationEntriesForActions[relationIndex][1];
      if (relation.lastProcessedLogId < cursor.lastLogId) {
        for (let actionIndex = 0; actionIndex < actionRows.length; actionIndex += 1) {
        const action = actionRows[actionIndex];
          if (action.logId > relation.lastProcessedLogId
              && action.logId > relation.eventLogId
              && action.actorKey === relation.protectorKey
              && action.skillName !== 'Aegis Intervention') {
            relation.observedProtectorActions += 1;
          }
        }
        relation.lastProcessedLogId = cursor.lastLogId;
        if (relation.observedProtectorActions >= 2) liveMechanicsMapDelete(relations, recipientId);
      }
    }

    const remainingRelations = liveMechanicsMapValuesArray(relations);
    for (let relationIndex = 0; relationIndex < remainingRelations.length; relationIndex += 1) {
      const relation = remainingRelations[relationIndex];
      if (cursor.lastLogId - relation.eventLogId > maxLogSpan) {
        // A retention bound is not proof that the modeled two-action clock
        // expired. The relation remains retained and this session is fail-closed.
        markCoverageIncomplete('aegis_relation_retention_span_exceeded');
      }
    }
    lastCursor = cursor.lastLogId;
    throwIfCoverageIncomplete();
    const effectObservations = LIVE_MECHANICS_ARRAY_IS_ARRAY(evidence.effectObservations)
      ? evidence.effectObservations : [];
    if (liveMechanicsMapSize(relations) === 0 && effectObservations.length === 0) return null;

    const rememberedAegis = liveMechanicsArrayMap(liveMechanicsMapEntriesArray(relations), entry => {
      const recipientId = entry[0];
      const row = entry[1];
      const protector = liveMechanicsMapGet(units, row.protectorId);
      const recipient = liveMechanicsMapGet(units, recipientId);
      if (!protector || !recipient) {
        markCoverageIncomplete('aegis_relation_identity_lost');
        throwIfCoverageIncomplete();
      }
      const protectorSide = readOwnNonemptyText(protector, 'side');
      const recipientSide = readOwnNonemptyText(recipient, 'side');
      if (!protectorSide || !recipientSide) {
        markCoverageIncomplete('aegis_relation_identity_lost');
        throwIfCoverageIncomplete();
      }
      const retained = {
        logId: row.eventLogId,
        actor: { key: row.protectorKey, side: protectorSide },
        target: { key: row.recipientKey, side: recipientSide },
        skill: { name: row.skillName },
        observedProtectorActions: row.observedProtectorActions
      };
      liveMechanicsWeakSetAdd(SESSION_RETAINED_AEGIS_ROWS, retained);
      return retained;
    });
    const augmentedSupportObservations = [];
    for (let rowIndex = 0; rowIndex < evidence.supportObservations.length; rowIndex += 1) {
      const row = evidence.supportObservations[rowIndex];
      if (!(row && typeof row === 'object' && liveMechanicsWeakSetHas(recognizedAegisSourceRows, row))) {
        liveMechanicsArrayAppend(augmentedSupportObservations, row);
      }
    }
    for (let rowIndex = 0; rowIndex < rememberedAegis.length; rowIndex += 1) {
      liveMechanicsArrayAppend(augmentedSupportObservations, rememberedAegis[rowIndex]);
    }
    const augmentedEvidence = {
      ...evidence,
      supportObservations: augmentedSupportObservations
    };
    return buildLiveMechanicsHypothesisSet({
      ...input,
      eventEvidence: augmentedEvidence,
      decisionModule
    });
  }

  provide.reset = reset;
  provide.getStatus = () => LIVE_MECHANICS_OBJECT_FREEZE({
    matchId: activeMatchId,
    lastCursor,
    activeRecipientCount: liveMechanicsMapSize(relations),
    coverageComplete: coverageFailure == null,
    coverageFailure
  });
  return provide;
}

module.exports = { buildLiveMechanicsHypothesisSet, createLiveMechanicsHypothesisSession };
