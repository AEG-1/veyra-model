
'use strict';

const RESOURCE_KEYS = Object.freeze(['resource', 'advancedResource', 'advanced_resource']);
const RESOURCE_MAX_KEYS = Object.freeze(['resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max']);
const CAPTURED_ACTION_GAIN = 25;

const RESOURCE_NAME_KEYS = Object.freeze(['advancedResourceName', 'advanced_resource_name']);
const RESOURCE_ALIAS_KEYS = Symbol('resourceAliasKeys');
const INQUISITOR_OWNER_TURN_ZEAL_GAIN = 25;

// Capture the resource-transition reflection primitives before any caller-owned
// descriptor/has Proxy trap can replace them during the canonical input snapshot.
const RESOURCE_TRANSITION_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const RESOURCE_TRANSITION_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const RESOURCE_TRANSITION_DEFINE_PROPERTY = Object.defineProperty;
const RESOURCE_TRANSITION_CREATE = Object.create;
const RESOURCE_TRANSITION_FREEZE = Object.freeze;
const RESOURCE_TRANSITION_ARRAY_IS_ARRAY = Array.isArray;
const RESOURCE_TRANSITION_NUMBER_IS_FINITE = Number.isFinite;
const RESOURCE_TRANSITION_MATH_MIN = Math.min;
const RESOURCE_TRANSITION_MATH_MAX = Math.max;
const RESOURCE_TRANSITION_REFLECT_APPLY = Reflect.apply;
const RESOURCE_TRANSITION_ERROR = Error;
const RESOURCE_TRANSITION_TYPE_ERROR = TypeError;
const RESOURCE_TRANSITION_RANGE_ERROR = RangeError;
const RESOURCE_TRANSITION_OBJECT_KEYS = Object.keys;
const RESOURCE_TRANSITION_READ_SET_CAPACITY = 32;
const RESOURCE_TRANSITION_OBJECT_IS = Object.is;
const RESOURCE_TRANSITION_STRING_TRIM = String.prototype.trim;
const RESOURCE_TRANSITION_OBJECT_IS_EXTENSIBLE = Object.isExtensible;
const RESOURCE_TRANSITION_REFLECT_DELETE_PROPERTY = Reflect.deleteProperty;
const RESOURCE_TRANSITION_INTERNAL_COMMIT_ERRORS = new WeakSet();
const RESOURCE_TRANSITION_WEAKSET_ADD = WeakSet.prototype.add;
const RESOURCE_TRANSITION_WEAKSET_HAS = WeakSet.prototype.has;
const RESOURCE_TRANSITION_INTERNAL_COMMIT_ERROR_CODE = 'RESOURCE_TRANSITION_COMMIT_FAILED';

function resourceTransitionHasOwn(value, key) {
  return RESOURCE_TRANSITION_REFLECT_APPLY(RESOURCE_TRANSITION_HAS_OWN_PROPERTY, value, [key]);
}

function resourceArrayWriteIndex(array, index, value) {
  // Numeric property keys are converted by DefineProperty internally. Do not
  // call the mutable page-global String after a caller-owned descriptor trap.
  RESOURCE_TRANSITION_DEFINE_PROPERTY(array, index, {
    value, writable: true, enumerable: true, configurable: true
  });
  return value;
}

function resourceArrayAppend(array, value) {
  resourceArrayWriteIndex(array, array.length, value);
  return array;
}

function resourceArrayIncludes(values, expected) {
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === expected) return true;
  }
  return false;
}


function resourceArrayJoin(values, separator) {
  let output = '';
  for (let index = 0; index < values.length; index += 1) {
    if (index > 0) output += separator;
    output += values[index];
  }
  return output;
}

function resourceCaptureOwnDescriptor(readSet, record, key, label, descriptor) {
  if (!readSet) return true;
  if (readSet.length >= RESOURCE_TRANSITION_READ_SET_CAPACITY) return false;
  const present = descriptor !== undefined && descriptor !== null;
  const isData = present && resourceTransitionHasOwn(descriptor, 'value');
  resourceArrayAppend(readSet, {
    record,
    key,
    label,
    snapshot: present ? {
      present: true,
      enumerable: descriptor.enumerable,
      configurable: descriptor.configurable,
      isData,
      writable: isData ? descriptor.writable : undefined,
      value: isData ? descriptor.value : undefined,
      get: isData ? undefined : descriptor.get,
      set: isData ? undefined : descriptor.set
    } : { present: false }
  });
  return true;
}

function resourceOwnDescriptorMatches(actual, expected) {
  const present = actual !== undefined && actual !== null;
  if (present !== expected.present) return false;
  if (!present) return true;
  const isData = resourceTransitionHasOwn(actual, 'value');
  if (isData !== expected.isData
      || actual.enumerable !== expected.enumerable
      || actual.configurable !== expected.configurable) return false;
  if (isData) {
    return actual.writable === expected.writable
      && RESOURCE_TRANSITION_OBJECT_IS(actual.value, expected.value);
  }
  return RESOURCE_TRANSITION_OBJECT_IS(actual.get, expected.get)
    && RESOURCE_TRANSITION_OBJECT_IS(actual.set, expected.set);
}

function resourceSourceReadSetMismatch(readSet) {
  // Descriptor reflection on caller Proxies is observable and may mutate a
  // previously read field. These bounded confirmation sweeps detect the
  // concrete single-shot drift cases covered by tests. They are not a claim
  // of atomic isolation from arbitrary cross-object Proxy reentrancy; runtime
  // combatants and resource-transition records are ordinary own-data values.
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass === 2;
    for (let offset = 0; offset < readSet.length; offset += 1) {
      const index = reverse ? readSet.length - 1 - offset : offset;
      const entry = readSet[index];
      let current;
      try {
        current = RESOURCE_TRANSITION_GET_OWN_PROPERTY_DESCRIPTOR(entry.record, entry.key);
      } catch (_reflectionError) {
        return entry.label;
      }
      if (!resourceOwnDescriptorMatches(current, entry.snapshot)) return entry.label;
    }
  }
  return null;
}

function resourceAssertReadSetStable(readSet, onMismatch) {
  const mismatch = resourceSourceReadSetMismatch(readSet);
  if (mismatch !== null) onMismatch(mismatch);
}

function resourceCreateTypedError(ErrorConstructor, message, code, details = {}) {
  const error = new ErrorConstructor(message);
  RESOURCE_TRANSITION_DEFINE_PROPERTY(error, 'code', {
    value: code,
    configurable: true,
    enumerable: true,
    writable: true
  });
  const keys = RESOURCE_TRANSITION_OBJECT_KEYS(details);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    RESOURCE_TRANSITION_DEFINE_PROPERTY(error, key, {
      value: details[key],
      configurable: true,
      enumerable: true,
      writable: true
    });
  }
  return error;
}

function resourceOwnerTurnError(message, code, details = {}) {
  return resourceCreateTypedError(RESOURCE_TRANSITION_ERROR, message, code, details);
}

/**
 * Validate and preview the capture-backed Inquisitor owner-turn Zeal gain.
 *
 * This is deliberately separate from applyAdvancedResourceAction(): captured
 * owner-turn logs show a +25 Zeal gain after owner-start DOTs and before the
 * Witch Marks tick, with no full-meter consumption at this phase. The
 * currently integrated scope is only the bounded 1v1 Inquisitor Witch Hunt
 * lifecycle; it is not a universal class/resource scheduler.
 */
function previewInquisitorZealOwnerTurnGain(unit) {
  if (!unit || typeof unit !== 'object' || RESOURCE_TRANSITION_ARRAY_IS_ARRAY(unit)) {
    throw resourceOwnerTurnError('unit must be a combatant object', 'RESOURCE_OWNER_TURN_INPUT_INVALID');
  }
  // Use the same own-data alias contract as Native admission and Engine rider
  // resolution. In particular, a null or conflicting second alias must not be
  // silently discarded while the first alias supplies "Zeal".
  const sourceReadSet = [];
  const resourceName = readAdvancedResourceNameWithReadSet(unit, sourceReadSet);
  if (resourceName !== 'Zeal') {
    throw resourceOwnerTurnError('Inquisitor owner-turn gain requires an explicit Zeal resource name',
      'RESOURCE_OWNER_TURN_INPUT_INVALID', { resourceNames: [resourceName] });
  }
  let state;
  try {
    state = readAdvancedResourceWithReadSet(unit, {}, sourceReadSet);
  } catch (error) {
    throw resourceOwnerTurnError('Inquisitor Zeal state is invalid or inconsistent',
      'RESOURCE_OWNER_TURN_INPUT_INVALID', { causeCode: error.code || null, cause: error.message });
  }
  // Confirm the name and numeric meter together: a Proxy callback triggered
  // while reading the meter cannot swap Zeal for another resource after the
  // identity-only snapshot has already been accepted.
  resourceAssertReadSetStable(sourceReadSet, unknownResourceField);
  const resourceAliasKeys = state[RESOURCE_ALIAS_KEYS];
  const resourceFields = [];
  const maxFields = [];
  for (let index = 0; index < resourceAliasKeys.resource.length; index += 1) {
    resourceArrayAppend(resourceFields, resourceAliasKeys.resource[index].key);
  }
  for (let index = 0; index < resourceAliasKeys.max.length; index += 1) {
    resourceArrayAppend(maxFields, resourceAliasKeys.max[index].key);
  }
  if (!resourceFields.length || !maxFields.length) {
    throw resourceOwnerTurnError('Inquisitor owner-turn gain requires explicit current resource and maximum fields',
      'RESOURCE_OWNER_TURN_INPUT_INVALID', { resourceFields, maxFields });
  }
  if (state.max !== 100 || (state.value !== 25 && state.value !== 75)) {
    throw resourceOwnerTurnError('Captured Inquisitor Zeal owner-turn gain requires a captured pre-gain value of 25 or 75 with max 100',
      'RESOURCE_OWNER_TURN_INPUT_INVALID', { resource: state.value, max: state.max, supportedBeforeValues: [25, 75] });
  }
  const after = RESOURCE_TRANSITION_MATH_MIN(state.max, state.value + INQUISITOR_OWNER_TURN_ZEAL_GAIN);
  const transition = {
    status: 'previewed', resource: 'Zeal', before: state.value, after, max: state.max,
    requestedGain: INQUISITOR_OWNER_TURN_ZEAL_GAIN,
    appliedGain: after - state.value,
    overflow: RESOURCE_TRANSITION_MATH_MAX(0, state.value + INQUISITOR_OWNER_TURN_ZEAL_GAIN - state.max),
    consumedBeforeGain: false
  };
  RESOURCE_TRANSITION_DEFINE_PROPERTY(transition, RESOURCE_ALIAS_KEYS, {
    value: resourceAliasKeys
  });
  return transition;
}

function applyInquisitorZealOwnerTurnGain(unit) {
  const transition = previewInquisitorZealOwnerTurnGain(unit);
  writeAdvancedResource(unit, transition.after, transition.max, transition[RESOURCE_ALIAS_KEYS]);
  return { ...transition, status: 'applied' };
}

function finiteNonnegative(value, label) {
  if (typeof value !== 'number' || !RESOURCE_TRANSITION_NUMBER_IS_FINITE(value) || value < 0) {
    throw new RESOURCE_TRANSITION_TYPE_ERROR(`${label} must be a finite nonnegative number`);
  }
  return value;
}

function unknownResourceField(field) {
  throw resourceCreateTypedError(
    RESOURCE_TRANSITION_RANGE_ERROR,
    `Combatant ${field} is not backed by an own data property`,
    'RESOURCE_STATE_UNKNOWN',
    {
      unknownFields: [field],
      unknownResourceFields: resourceArrayIncludes(RESOURCE_KEYS, field) ? [field] : [],
      unknownResourceMaxFields: resourceArrayIncludes(RESOURCE_MAX_KEYS, field) ? [field] : []
    }
  );
}

// Resource values are source observations, not arbitrary JavaScript property
// lookups. Read descriptors once so inherited values and accessors cannot be
// mistaken for numeric state or execute caller-controlled code during a read.
function readOwnResourceField(record, key, field = key, sourceReadSet = null) {
  let descriptor;
  try {
    descriptor = RESOURCE_TRANSITION_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
  } catch (_reflectionError) {
    unknownResourceField(field);
  }
  if (!resourceCaptureOwnDescriptor(sourceReadSet, record, key, field, descriptor)) {
    unknownResourceField(field);
  }
  if (!descriptor) {
    // Only own data properties are resource observations. Do not use the
    // `in` operator here: a caller Proxy can lie through its has trap, and an
    // inherited value is never a valid same-actor resource source.
    return { present: false, value: undefined, descriptor: null };
  }
  if (!resourceTransitionHasOwn(descriptor, 'value')) {
    unknownResourceField(field);
  }
  return { present: true, value: descriptor.value, descriptor };
}

function readOwnResourceAliases(unit, keys, sourceReadSet = null) {
  const entries = [];
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    const field = readOwnResourceField(unit, key, key, sourceReadSet);
    resourceArrayAppend(entries, { key, present: field.present, value: field.value, descriptor: field.descriptor });
  }
  return entries;
}

/**
 * Read the actor's explicit Advanced Resource identity. Numeric resource
 * aliases and identity aliases are separate inputs: a Focus-scaled rider must
 * not consume a Rage/Grace/etc. balance merely because its numeric value is
 * present. Missing, null, accessor-backed and conflicting aliases remain
 * unknown; a single supported own-data alias is sufficient.
 */
function readAdvancedResourceNameWithReadSet(unit, sourceReadSet) {
  if (!unit || typeof unit !== 'object') {
    throw new RESOURCE_TRANSITION_TYPE_ERROR('unit must be a combatant object');
  }
  let isArray;
  try {
    isArray = RESOURCE_TRANSITION_ARRAY_IS_ARRAY(unit);
  } catch (_reflectionError) {
    unknownResourceField('advancedResourceName');
  }
  if (isArray) throw new RESOURCE_TRANSITION_TYPE_ERROR('unit must be a combatant object');

  const entries = readOwnResourceAliases(unit, RESOURCE_NAME_KEYS, sourceReadSet);

  const names = [];
  const unknownFields = [];
  const resourceNameFields = RESOURCE_TRANSITION_CREATE(null);
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!entry.present) continue;
    if (entry.value == null) {
      resourceArrayAppend(unknownFields, entry.key);
      continue;
    }
    if (typeof entry.value !== 'string'
        || RESOURCE_TRANSITION_REFLECT_APPLY(RESOURCE_TRANSITION_STRING_TRIM, entry.value, []).length === 0) {
      throw resourceCreateTypedError(
        RESOURCE_TRANSITION_TYPE_ERROR,
        'Combatant Advanced Resource name must be a nonblank primitive string',
        'RESOURCE_STATE_INVALID',
        { invalidFields: [entry.key] }
      );
    }
    resourceArrayAppend(names, entry.value);
    resourceNameFields[entry.key] = entry.value;
  }

  if (unknownFields.length > 0 || names.length === 0) {
    if (unknownFields.length === 0) resourceArrayAppend(unknownFields, 'advancedResourceName');
    throw resourceCreateTypedError(
      RESOURCE_TRANSITION_RANGE_ERROR,
      'Combatant Advanced Resource name is not backed by an explicit own data value',
      'RESOURCE_STATE_UNKNOWN',
      { unknownFields, unknownResourceFields: [], unknownResourceMaxFields: [] }
    );
  }

  for (let index = 1; index < names.length; index += 1) {
    if (names[index] !== names[0]) {
      throw resourceCreateTypedError(
        RESOURCE_TRANSITION_RANGE_ERROR,
        'Combatant Advanced Resource name aliases disagree',
        'RESOURCE_STATE_ALIAS_CONFLICT',
        { resourceNameFields }
      );
    }
  }
  return names[0];
}

// Public reads always create and confirm their complete own-data read set.
// The larger owner-turn preview uses the internal shared-read-set form so the
// name and numeric meter can be revalidated together after every descriptor
// callback has finished.
function readAdvancedResourceName(unit) {
  const sourceReadSet = [];
  const name = readAdvancedResourceNameWithReadSet(unit, sourceReadSet);
  resourceAssertReadSetStable(sourceReadSet, unknownResourceField);
  return name;
}

/**
 * Read Advanced Resource identity and numeric meter state as one logical
 * observation. Both the name aliases and numeric/max/source-state descriptors
 * share one read set; a Proxy callback that changes the identity while the
 * meter is inspected invalidates the whole snapshot.
 */
function readAdvancedResourceNameAndState(unit) {
  const sourceReadSet = [];
  const name = readAdvancedResourceNameWithReadSet(unit, sourceReadSet);
  const state = readAdvancedResourceWithReadSet(unit, {}, sourceReadSet);
  resourceAssertReadSetStable(sourceReadSet, unknownResourceField);
  return RESOURCE_TRANSITION_FREEZE({
    name,
    value: state.value,
    max: state.max,
    sourceKey: state.sourceKey
  });
}

function assertNumericResourceSourceState(statesEntry, sourceField, allowedStates, nativeField, maxField = false, sourceReadSet = null) {
  const states = statesEntry.value;
  // Simulator-owned actors have no browser wire provenance and retain the
  // established in-memory numeric contract. R244 current-viewer actors carry
  // explicit source states, including absence and coercible non-number types.
  if (!statesEntry.present || !states || typeof states !== 'object' || RESOURCE_TRANSITION_ARRAY_IS_ARRAY(states)) return;
  const stateEntry = readOwnResourceField(states, sourceField, 'sourceFieldStates.' + sourceField, sourceReadSet);
  if (!stateEntry.present) return;
  if (resourceArrayIncludes(allowedStates, stateEntry.value)) return;
  throw resourceCreateTypedError(
    RESOURCE_TRANSITION_RANGE_ERROR,
    `Combatant ${nativeField} is not backed by an explicit JSON-number source value`,
    'RESOURCE_STATE_UNKNOWN',
    {
      unknownFields: [nativeField],
      unknownResourceFields: maxField ? [] : [nativeField],
      unknownResourceMaxFields: maxField ? [nativeField] : [],
      sourceFieldStates: { [sourceField]: stateEntry.value }
    }
  );
}

/** Read one canonical resource value without guessing when aliases conflict. */
function readAdvancedResourceWithReadSet(unit, options, sourceReadSet) {
  if (!unit || typeof unit !== 'object' || RESOURCE_TRANSITION_ARRAY_IS_ARRAY(unit)) {
    throw new RESOURCE_TRANSITION_TYPE_ERROR('unit must be a combatant object');
  }
  if (options === null) {
    throw new RESOURCE_TRANSITION_TYPE_ERROR('resource read options must be a record or undefined');
  }
  const ownsSourceReadSet = sourceReadSet === null;
  const activeSourceReadSet = ownsSourceReadSet ? [] : sourceReadSet;
  let maxOverride;
  if ((typeof options === 'object' || typeof options === 'function') && options !== null) {
    const maxEntry = readOwnResourceField(options, 'max', 'options.max', activeSourceReadSet);
    if (maxEntry.present) maxOverride = maxEntry.value;
  }
  const sourceStatesEntry = readOwnResourceField(unit, 'sourceFieldStates', 'sourceFieldStates', activeSourceReadSet);
  assertNumericResourceSourceState(
    sourceStatesEntry, 'advanced_resource', ['number_zero', 'number_positive'],
    'resource', false, activeSourceReadSet
  );
  assertNumericResourceSourceState(
    sourceStatesEntry, 'advanced_resource_max', ['number_positive'],
    'resourceMax', true, activeSourceReadSet
  );
  // Null, undefined and missing aliases are all unknown observations.
  // Resource and maximum state must be explicit own values; an explicit max
  // override may supply the maximum when no stored maximum alias exists.
  const resourceEntries = readOwnResourceAliases(unit, RESOURCE_KEYS, activeSourceReadSet);
  const maxEntries = readOwnResourceAliases(unit, RESOURCE_MAX_KEYS, activeSourceReadSet);
  // A caller-supplied read set belongs to a larger atomic preview. Defer its
  // confirmation until that caller has captured all related inputs (including
  // transition operands and alive); standalone reads still validate here.
  if (ownsSourceReadSet) {
    resourceAssertReadSetStable(activeSourceReadSet, unknownResourceField);
  }
  const unknownResourceFields = [];
  const unknownResourceMaxFields = [];
  for (let index = 0; index < resourceEntries.length; index += 1) {
    const entry = resourceEntries[index];
    if (entry.present && entry.value == null) resourceArrayAppend(unknownResourceFields, entry.key);
  }
  for (let index = 0; index < maxEntries.length; index += 1) {
    const entry = maxEntries[index];
    if (entry.present && entry.value == null) resourceArrayAppend(unknownResourceMaxFields, entry.key);
  }
  if (unknownResourceFields.length || unknownResourceMaxFields.length) {
    const unknownFields = [];
    for (let index = 0; index < unknownResourceFields.length; index += 1) {
      resourceArrayAppend(unknownFields, unknownResourceFields[index]);
    }
    for (let index = 0; index < unknownResourceMaxFields.length; index += 1) {
      resourceArrayAppend(unknownFields, unknownResourceMaxFields[index]);
    }
    throw resourceCreateTypedError(
      RESOURCE_TRANSITION_RANGE_ERROR,
      'Combatant resource state contains explicitly unknown aliases',
      'RESOURCE_STATE_UNKNOWN',
      { unknownFields, unknownResourceFields, unknownResourceMaxFields }
    );
  }
  const present = [];
  const values = [];
  for (let index = 0; index < resourceEntries.length; index += 1) {
    const entry = resourceEntries[index];
    if (entry.present && entry.value != null) {
      resourceArrayAppend(present, entry);
      resourceArrayAppend(values, finiteNonnegative(entry.value, `unit.${entry.key}`));
    }
  }
  let resourceAliasConflict = false;
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] !== values[0]) resourceAliasConflict = true;
  }
  if (resourceAliasConflict) {
    const resourceFields = {};
    for (let index = 0; index < present.length; index += 1) {
      RESOURCE_TRANSITION_DEFINE_PROPERTY(resourceFields, present[index].key, {
        value: values[index], enumerable: true, configurable: true, writable: true
      });
    }
    throw resourceCreateTypedError(
      RESOURCE_TRANSITION_RANGE_ERROR,
      'Combatant resource aliases disagree',
      'RESOURCE_STATE_ALIAS_CONFLICT',
      { resourceFields }
    );
  }
  if (!values.length) unknownResourceField('resource');
  const value = values[0];
  // Validate every populated maximum alias just as we validate the current
  // resource aliases. Choosing the first value silently hides conflicting
  // maxima and can misclassify a full resource meter.
  const maxPresent = [];
  const maxValues = [];
  for (let index = 0; index < maxEntries.length; index += 1) {
    const entry = maxEntries[index];
    if (entry.present && entry.value != null) {
      resourceArrayAppend(maxPresent, entry);
      resourceArrayAppend(maxValues, finiteNonnegative(entry.value, `unit.${entry.key}`));
    }
  }
  let maxAliasConflict = false;
  for (let index = 0; index < maxValues.length; index += 1) {
    if (maxValues[index] !== maxValues[0]) maxAliasConflict = true;
  }
  if (maxAliasConflict) {
    const resourceMaxFields = {};
    for (let index = 0; index < maxPresent.length; index += 1) {
      RESOURCE_TRANSITION_DEFINE_PROPERTY(resourceMaxFields, maxPresent[index].key, {
        value: maxValues[index], enumerable: true, configurable: true, writable: true
      });
    }
    throw resourceCreateTypedError(
      RESOURCE_TRANSITION_RANGE_ERROR,
      'Combatant resource maximum aliases disagree',
      'RESOURCE_STATE_ALIAS_CONFLICT',
      { resourceMaxFields }
    );
  }
  const maxField = maxPresent.length ? { key: maxPresent[0].key, value: maxValues[0] } : null;
  if (!maxField && maxOverride == null) unknownResourceField('resourceMax');
  const storedMax = maxField ? maxField.value : null;
  const max = maxOverride == null ? storedMax : finiteNonnegative(maxOverride, 'max');
  if (max <= 0) throw new RESOURCE_TRANSITION_RANGE_ERROR('resource maximum must be greater than zero');
  if (maxField && maxOverride != null && storedMax !== max) {
    throw resourceMismatch('Captured resource maximum differs from the stored maximum', { storedMax, capturedMax: max });
  }
  if (value > max) throw new RESOURCE_TRANSITION_RANGE_ERROR(`resource ${value} exceeds its maximum ${max}`);
  const state = { value, max, sourceKey: present[0]?.key || 'resource' };
  RESOURCE_TRANSITION_DEFINE_PROPERTY(state, RESOURCE_ALIAS_KEYS, {
    value: RESOURCE_TRANSITION_FREEZE({
      resource: RESOURCE_TRANSITION_FREEZE((() => {
        const rows = [];
        for (let index = 0; index < present.length; index += 1) {
          const entry = present[index];
          resourceArrayAppend(rows, RESOURCE_TRANSITION_FREEZE({ key: entry.key, descriptor: entry.descriptor }));
        }
        return rows;
      })()),
      max: RESOURCE_TRANSITION_FREEZE((() => {
        const rows = [];
        for (let index = 0; index < maxPresent.length; index += 1) {
          const entry = maxPresent[index];
          resourceArrayAppend(rows, RESOURCE_TRANSITION_FREEZE({ key: entry.key, descriptor: entry.descriptor }));
        }
        return rows;
      })())
    })
  });
  return state;
}

// Public reads always own and validate their complete source read set. The
// shared-set form remains private to previewResourceTransition().
function readAdvancedResource(unit, options = {}) {
  return readAdvancedResourceWithReadSet(unit, options, null);
}

function resourceCommitError(message, code, details = {}) {
  const error = new RESOURCE_TRANSITION_ERROR(message);
  // Caller-owned Proxy traps can run before this diagnostic is created. Define
  // each field as an own data property so poisoned Error.prototype setters
  // cannot mask the commit failure or interrupt the rollback path.
  RESOURCE_TRANSITION_DEFINE_PROPERTY(error, 'code', {
    value: code, configurable: true, enumerable: true, writable: true
  });
  if (details.field != null) {
    RESOURCE_TRANSITION_DEFINE_PROPERTY(error, 'field', {
      value: details.field, configurable: true, enumerable: true, writable: true
    });
  }
  if (resourceTransitionHasOwn(details, 'cause')) {
    RESOURCE_TRANSITION_DEFINE_PROPERTY(error, 'cause', {
      value: details.cause, configurable: true, enumerable: true, writable: true
    });
  }
  if (resourceTransitionHasOwn(details, 'causeCode')) {
    RESOURCE_TRANSITION_DEFINE_PROPERTY(error, 'causeCode', {
      value: details.causeCode, configurable: true, enumerable: true, writable: true
    });
  }
  if (details.rollbackField != null) {
    RESOURCE_TRANSITION_DEFINE_PROPERTY(error, 'rollbackField', {
      value: details.rollbackField, configurable: true, enumerable: true, writable: true
    });
  }
  if (code === RESOURCE_TRANSITION_INTERNAL_COMMIT_ERROR_CODE) {
    RESOURCE_TRANSITION_REFLECT_APPLY(
      RESOURCE_TRANSITION_WEAKSET_ADD,
      RESOURCE_TRANSITION_INTERNAL_COMMIT_ERRORS,
      [error]
    );
  }
  return error;
}

function resourceIsInternalCommitError(value) {
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) return false;
  return RESOURCE_TRANSITION_REFLECT_APPLY(
    RESOURCE_TRANSITION_WEAKSET_HAS,
    RESOURCE_TRANSITION_INTERNAL_COMMIT_ERRORS,
    [value]
  );
}

function resourceCauseCode(cause) {
  if (cause === null || (typeof cause !== 'object' && typeof cause !== 'function')) return null;
  try {
    const descriptor = RESOURCE_TRANSITION_GET_OWN_PROPERTY_DESCRIPTOR(cause, 'code');
    if (!descriptor || !resourceTransitionHasOwn(descriptor, 'value')) return null;
    return typeof descriptor.value === 'string' ? descriptor.value : null;
  } catch (_reflectionError) {
    // The original thrown value is untrusted: a Proxy or accessor must not
    // interrupt rollback merely because diagnostics inspect its error code.
    return null;
  }
}

function resourceDescriptorMatches(actual, expected) {
  if (actual === null || expected === null) return actual === expected;
  return actual.configurable === expected.configurable
    && actual.enumerable === expected.enumerable
    && actual.writable === expected.writable
    && RESOURCE_TRANSITION_OBJECT_IS(actual.value, expected.value);
}

function writeAdvancedResource(unit, value, max, aliasKeys) {
  // Use the exact descriptors captured during preflight. Assignment through a
  // Proxy can internally re-read its target descriptor, so define the captured
  // own data descriptor directly instead of invoking [[Set]] a second time.
  const operations = [];
  const collectAliases = (canonicalKey, entries, nextValue) => {
    const captured = entries || [];
    let canonical = null;
    for (let index = 0; index < captured.length; index += 1) {
      if (captured[index].key === canonicalKey) { canonical = captured[index]; break; }
    }
    const descriptor = canonical?.descriptor || null;
    resourceArrayAppend(operations, {
      key: canonicalKey,
      descriptor,
      nextValue,
      nextDescriptor: descriptor
        ? {
          configurable: descriptor.configurable,
          enumerable: descriptor.enumerable,
          writable: descriptor.writable,
          value: nextValue
        }
        : { value: nextValue, writable: true, enumerable: true, configurable: true }
    });
    for (let index = 0; index < captured.length; index += 1) {
      const entry = captured[index];
      if (entry.key !== canonicalKey) {
        resourceArrayAppend(operations, {
          key: entry.key,
          descriptor: entry.descriptor,
          nextValue,
          nextDescriptor: entry.descriptor
            ? {
              configurable: entry.descriptor.configurable,
              enumerable: entry.descriptor.enumerable,
              writable: entry.descriptor.writable,
              value: nextValue
            }
            : { value: nextValue, writable: true, enumerable: true, configurable: true }
        });
      }
    }
  };
  collectAliases('resource', aliasKeys?.resource, value);
  collectAliases('resourceMax', aliasKeys?.max, max);

  // Validate every destination before the first write. A non-writable alias
  // discovered late must not leave the canonical resource partially updated.
  for (let index = 0; index < operations.length; index += 1) {
    const { key, descriptor, nextValue } = operations[index];
    if (descriptor && !descriptor.configurable && !descriptor.writable
        && !RESOURCE_TRANSITION_OBJECT_IS(descriptor.value, nextValue)) {
      throw new RESOURCE_TRANSITION_TYPE_ERROR(`Combatant ${key} resource field is not writable`);
    }
  }
  let needsCreate = false;
  for (let index = 0; index < operations.length; index += 1) {
    if (!operations[index].descriptor) needsCreate = true;
  }
  if (needsCreate) {
    let extensible;
    try {
      extensible = RESOURCE_TRANSITION_OBJECT_IS_EXTENSIBLE(unit);
    } catch (_reflectionError) {
      throw new RESOURCE_TRANSITION_TYPE_ERROR('Combatant resource fields cannot be safely created');
    }
    if (!extensible) {
      throw new RESOURCE_TRANSITION_TYPE_ERROR('Combatant resource fields cannot be created on a non-extensible record');
    }
  }

  let activeField = null;
  try {
    for (let index = 0; index < operations.length; index += 1) {
      const operation = operations[index];
      activeField = operation.key;
      RESOURCE_TRANSITION_DEFINE_PROPERTY(unit, operation.key, operation.nextDescriptor);
    }

    // A Proxy defineProperty trap may acknowledge a write without applying it.
    // Verify the complete alias set before reporting an applied transition.
    for (let index = 0; index < operations.length; index += 1) {
      const operation = operations[index];
      let actual;
      try {
        actual = RESOURCE_TRANSITION_GET_OWN_PROPERTY_DESCRIPTOR(unit, operation.key) || null;
      } catch (cause) {
        throw resourceCommitError(
          'Advanced resource alias commit could not be verified',
          'RESOURCE_TRANSITION_COMMIT_FAILED',
          { field: operation.key, cause, causeCode: resourceCauseCode(cause) }
        );
      }
      if (!resourceDescriptorMatches(actual, operation.nextDescriptor)) {
        throw resourceCommitError(
          'Advanced resource alias commit did not produce the requested descriptor',
          'RESOURCE_TRANSITION_COMMIT_FAILED',
          { field: operation.key }
        );
      }
    }
  } catch (cause) {
    // A public error-code descriptor is caller-controlled: a Proxy can spoof
    // RESOURCE_TRANSITION_COMMIT_FAILED without being an error created here.
    // Only the module-private WeakSet brand proves internal provenance.
    const internalCommitFailure = resourceIsInternalCommitError(cause);
    const causeCode = internalCommitFailure
      ? RESOURCE_TRANSITION_INTERNAL_COMMIT_ERROR_CODE
      : resourceCauseCode(cause);
    const commitFailure = internalCommitFailure
      ? cause
      : resourceCommitError(
        'Advanced resource alias commit failed',
        RESOURCE_TRANSITION_INTERNAL_COMMIT_ERROR_CODE,
        { field: activeField, cause, causeCode }
      );
    const commitFailureCode = RESOURCE_TRANSITION_INTERNAL_COMMIT_ERROR_CODE;

    // Restore every captured alias in reverse order, including an operation
    // whose Proxy trap may have mutated the target before throwing. An absent
    // alias is restored by deletion; a present alias uses its exact descriptor.
    let rollbackField = null;
    for (let index = operations.length - 1; index >= 0; index -= 1) {
      const operation = operations[index];
      try {
        if (operation.descriptor) {
          RESOURCE_TRANSITION_DEFINE_PROPERTY(unit, operation.key, operation.descriptor);
        } else if (!RESOURCE_TRANSITION_REFLECT_DELETE_PROPERTY(unit, operation.key)) {
          if (rollbackField === null) rollbackField = operation.key;
        }
      } catch (_rollbackError) {
        if (rollbackField === null) rollbackField = operation.key;
      }
    }

    // Require two complete descriptor sweeps. A Proxy that reports a
    // successful no-op restore must not be mistaken for an atomic rollback.
    for (let sweep = 0; sweep < 2; sweep += 1) {
      for (let index = 0; index < operations.length; index += 1) {
        const operation = operations[index];
        let actual;
        try {
          actual = RESOURCE_TRANSITION_GET_OWN_PROPERTY_DESCRIPTOR(unit, operation.key) || null;
        } catch (_verificationError) {
          if (rollbackField === null) rollbackField = operation.key;
          continue;
        }
        if (!resourceDescriptorMatches(actual, operation.descriptor)) {
          if (rollbackField === null) rollbackField = operation.key;
        }
      }
    }

    if (rollbackField !== null) {
      throw resourceCommitError(
        'Advanced resource alias rollback could not be verified',
        'RESOURCE_TRANSITION_ROLLBACK_FAILED',
        {
          field: rollbackField,
          cause: commitFailure,
          causeCode: commitFailureCode
        }
      );
    }
    throw commitFailure;
  }
}

function resourceMismatch(message, details = {}) {
  return resourceCreateTypedError(
    RESOURCE_TRANSITION_ERROR, message, 'RESOURCE_TRANSITION_MISMATCH', details
  );
}

/**
 * Resolve one action-level resource transition.
 *
 * Captures show a full meter consumed before the action's +25 gain. This is
 * intentionally action-generic: callers may use it after an attack, heal,
 * support action, or any other action that emitted a resource transition.
 * It does not run at turn start, on death, or merely because backlash text is
 * present. The caller invokes it exactly once when that action is confirmed.
 */
function applyAdvancedResourceAction(unit, { gain = 25, max = null, consumeAtMax = true, gainOnlyIfAlive = true } = {}) {
  const state = readAdvancedResource(unit, { max });
  finiteNonnegative(gain, 'gain');
  if (typeof consumeAtMax !== 'boolean') throw new RESOURCE_TRANSITION_TYPE_ERROR('consumeAtMax must be boolean');
  if (typeof gainOnlyIfAlive !== 'boolean') throw new RESOURCE_TRANSITION_TYPE_ERROR('gainOnlyIfAlive must be boolean');
  const consumedBeforeGain = consumeAtMax && state.value === state.max;
  const beforeGain = consumedBeforeGain ? 0 : state.value;
  // The terminal-capture residuals support the observed sequence: full meter
  // is consumed for the action, but a unit killed during that action receives
  // no post-action gain. Partial meter remains intact on death.
  const gainAllowed = !gainOnlyIfAlive || unit.alive !== false;
  const appliedRequest = gainAllowed ? gain : 0;
  const after = RESOURCE_TRANSITION_MATH_MIN(state.max, beforeGain + appliedRequest);
  const appliedGain = after - beforeGain;
  const overflow = RESOURCE_TRANSITION_MATH_MAX(0, beforeGain + appliedRequest - state.max);
  writeAdvancedResource(unit, after, state.max, state[RESOURCE_ALIAS_KEYS]);
  return {
    status: 'applied', beforeAction: state.value, beforeGain, max: state.max,
    consumedBeforeGain, requestedGain: gain, gainAllowed, appliedGain, overflow, after
  };
}

/**
 * Replay a captured advanced_resource formula row against the independently
 * held current state. `formula.before` is the value after optional consumption
 * and immediately before the captured gain (not necessarily the prior action
 * state). Mismatches throw; they are never corrected or normalized away.
 */
function applyCapturedAdvancedResourceTransition(unit, formula) {
  if (!formula || typeof formula !== 'object') throw new RESOURCE_TRANSITION_TYPE_ERROR('captured resource formula is required');
  const required = ['before', 'after', 'max', 'consumed_before_gain'];
  const missing = [];
  for (let index = 0; index < required.length; index += 1) {
    const key = required[index];
    if (formula[key] == null) resourceArrayAppend(missing, key);
  }
  if (missing.length) throw new RESOURCE_TRANSITION_TYPE_ERROR(`captured resource formula missing: ${resourceArrayJoin(missing, ', ')}`);
  const state = readAdvancedResource(unit, { max: formula.max });
  const before = finiteNonnegative(formula.before, 'formula.before');
  const after = finiteNonnegative(formula.after, 'formula.after');
  const max = finiteNonnegative(formula.max, 'formula.max');
  const consumedRaw = formula.consumed_before_gain;
  const consumed = consumedRaw === true || consumedRaw === 1;
  if (!(consumedRaw === false || consumedRaw === true || consumedRaw === 0 || consumedRaw === 1)) {
    throw new RESOURCE_TRANSITION_TYPE_ERROR('formula.consumed_before_gain must be boolean or 0/1');
  }
  if (max !== state.max) throw resourceMismatch('Captured resource maximum differs from current state', { currentMax: state.max, capturedMax: max });
  if (consumed && state.value !== max) {
    throw resourceMismatch('Capture says full resource was consumed, but independent state was not full', { current: state.value, max, consumedBeforeGain: true });
  }
  const expectedBeforeGain = consumed ? 0 : state.value;
  if (expectedBeforeGain !== before) {
    throw resourceMismatch('Captured pre-gain resource does not match independently replayed state', {
      current: state.value, expectedBeforeGain, capturedBefore: before, consumedBeforeGain: consumed
    });
  }
  if (after > max || after < before) throw resourceMismatch('Captured resource after-value is outside the valid gain range', { before, after, max });
  const expectedAfter = RESOURCE_TRANSITION_MATH_MIN(max, before + CAPTURED_ACTION_GAIN);
  if (after !== expectedAfter) {
    throw resourceMismatch('Captured resource gain differs from the established +25 action transition', {
      before, after, max, expectedAfter, expectedGain: CAPTURED_ACTION_GAIN, capturedGain: after - before
    });
  }
  const gain = after - before;
  writeAdvancedResource(unit, after, max, state[RESOURCE_ALIAS_KEYS]);
  return {
    status: 'replayed', beforeAction: state.value, beforeGain: before, max,
    consumedBeforeGain: consumed, requestedGain: CAPTURED_ACTION_GAIN, appliedGain: gain,
    overflow: RESOURCE_TRANSITION_MATH_MAX(0, before + CAPTURED_ACTION_GAIN - max), after
  };
}

const CAPTURED_RESOURCE_FORMULA_FIELDS = Object.freeze([
  'before', 'after', 'max', 'consumed_before_gain'
]);

function invalidResourceTransitionInput(field, reason = 'malformed') {
  const error = new RESOURCE_TRANSITION_TYPE_ERROR('resourceTransition ' + field + ' must be an own data property');
  RESOURCE_TRANSITION_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID',
    configurable: true,
    enumerable: true,
    writable: true
  });
  RESOURCE_TRANSITION_DEFINE_PROPERTY(error, 'field', {
    value: field,
    configurable: true,
    enumerable: true,
    writable: true
  });
  RESOURCE_TRANSITION_DEFINE_PROPERTY(error, 'reason', {
    value: reason,
    configurable: true,
    enumerable: true,
    writable: true
  });
  throw error;
}

function readOwnResourceTransitionField(record, field, path, sourceReadSet = null) {
  let descriptor;
  try {
    descriptor = RESOURCE_TRANSITION_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
  } catch (_reflectionError) {
    // Proxy reflection traps can execute here, but their exceptions are
    // normalized without reading caller-controlled error properties.
    invalidResourceTransitionInput(path, 'reflection_failed');
  }
  if (!resourceCaptureOwnDescriptor(sourceReadSet, record, field, path, descriptor)) {
    invalidResourceTransitionInput(path, 'snapshot_read_set_limit');
  }
  if (!descriptor) {
    let inherited;
    try {
      inherited = field in record;
    } catch (_reflectionError) {
      // The `in` operator can also invoke a Proxy has trap.
      invalidResourceTransitionInput(path, 'reflection_failed');
    }
    if (inherited) invalidResourceTransitionInput(path, 'inherited');
    return { present: false, value: undefined };
  }
  if (!resourceTransitionHasOwn(descriptor, 'value')) {
    invalidResourceTransitionInput(path, 'accessor');
  }
  return { present: true, value: descriptor.value };
}

/**
 * Freeze the exact event-time operands consumed by the Engine resource reducer.
 * resolveAttack previews and later commits the same transition. Retaining a
 * caller-owned accessor or nested formula record would let those two reads
 * disagree after the exchange has mutated participants.
 */
function snapshotResourceTransitionWithReadSet(transition, sourceReadSet) {
  if (transition == null) return transition;
  let transitionIsArray;
  try {
    transitionIsArray = RESOURCE_TRANSITION_ARRAY_IS_ARRAY(transition);
  } catch (_reflectionError) {
    invalidResourceTransitionInput('transition', 'reflection_failed');
  }
  if (typeof transition !== 'object' || transitionIsArray) {
    throw new RESOURCE_TRANSITION_TYPE_ERROR('resourceTransition must be an object');
  }

  const snapshot = RESOURCE_TRANSITION_CREATE(null);
  const ownsSourceReadSet = sourceReadSet === null;
  const activeSourceReadSet = ownsSourceReadSet ? [] : sourceReadSet;
  const formulaEntry = readOwnResourceTransitionField(transition, 'formula', 'formula', activeSourceReadSet);
  if (formulaEntry.present) {
    let formula = formulaEntry.value;
    // A truthy formula selects the captured replay path. The ordinary action
    // fields are not consumed by that path, so leave them untouched (including
    // any accessors) just as applyResourceTransition() did before this boundary.
    // A truthy non-record is retained for the existing pre-mutation semantic
    // TypeError; object formulas are copied only across consumed operands.
    if (formula && typeof formula === 'object') {
      const formulaSnapshot = RESOURCE_TRANSITION_CREATE(null);
      for (let formulaIndex = 0; formulaIndex < CAPTURED_RESOURCE_FORMULA_FIELDS.length; formulaIndex += 1) {
        const formulaField = CAPTURED_RESOURCE_FORMULA_FIELDS[formulaIndex];
        const formulaFieldEntry = readOwnResourceTransitionField(
          formula, formulaField, 'formula.' + formulaField, activeSourceReadSet);
        if (formulaFieldEntry.present) {
          RESOURCE_TRANSITION_DEFINE_PROPERTY(formulaSnapshot, formulaField, {
            value: formulaFieldEntry.value,
            enumerable: true,
            writable: false,
            configurable: false
          });
        }
      }
      formula = RESOURCE_TRANSITION_FREEZE(formulaSnapshot);
    }
    RESOURCE_TRANSITION_DEFINE_PROPERTY(snapshot, 'formula', {
      value: formula,
      enumerable: true,
      writable: false,
      configurable: false
    });
    if (formula) {
      if (ownsSourceReadSet) {
        resourceAssertReadSetStable(activeSourceReadSet, field =>
          invalidResourceTransitionInput(field, 'source_changed_during_snapshot'));
      }
      return RESOURCE_TRANSITION_FREEZE(snapshot);
    }
  }

  // Missing/falsy formula selects applyAdvancedResourceAction(), which only
  // consumes these four operands and retains its existing destructuring
  // defaults for absent/undefined values.
  const actionResourceFields = ['gain', 'max', 'consumeAtMax', 'gainOnlyIfAlive'];
  for (let fieldIndex = 0; fieldIndex < actionResourceFields.length; fieldIndex += 1) {
    const field = actionResourceFields[fieldIndex];
    const entry = readOwnResourceTransitionField(transition, field, field, activeSourceReadSet);
    if (entry.present) {
      RESOURCE_TRANSITION_DEFINE_PROPERTY(snapshot, field, {
        value: entry.value,
        enumerable: true,
        writable: false,
        configurable: false
      });
    }
  }
  if (ownsSourceReadSet) {
    resourceAssertReadSetStable(activeSourceReadSet, field =>
      invalidResourceTransitionInput(field, 'source_changed_during_snapshot'));
  }
  return RESOURCE_TRANSITION_FREEZE(snapshot);
}

// Public snapshots always validate their own consumed source descriptors.
// The shared-set variant is private and is used only by preview below.
function snapshotResourceTransition(transition) {
  return snapshotResourceTransitionWithReadSet(transition, null);
}

function applyResourceTransition(unit, transition) {
  if (transition == null) return null;
  if (!transition || typeof transition !== 'object' || RESOURCE_TRANSITION_ARRAY_IS_ARRAY(transition)) {
    throw new RESOURCE_TRANSITION_TYPE_ERROR('resourceTransition must be an object');
  }
  if (transition.formula) return applyCapturedAdvancedResourceTransition(unit, transition.formula);
  return applyAdvancedResourceAction(unit, transition);
}

/**
 * Preview an action's deterministic Advanced Resource transition without
 * mutating the caller-owned combatant. The same own-data snapshotter and
 * reducer used by Native/StrategicPolicy are reused so training features do
 * not maintain a second copy of consume-at-cap, gain, or captured-formula
 * semantics.
 */
function previewResourceTransition(unit, transition) {
  if (transition == null) return null;
  const sourceReadSet = [];
  const safeTransition = snapshotResourceTransitionWithReadSet(transition, sourceReadSet);
  const formula = safeTransition && safeTransition.formula;
  const maxOverride = formula && typeof formula === 'object'
    ? formula.max ?? null
    : (formula ? null : safeTransition.max ?? null);
  const before = readAdvancedResourceWithReadSet(unit, { max: maxOverride }, sourceReadSet);
  let alive;
  const formulaTransition = !!formula;
  const gainOnlyIfAlive = formulaTransition ? false : safeTransition.gainOnlyIfAlive;
  if (!formulaTransition) {
    if (gainOnlyIfAlive !== undefined && typeof gainOnlyIfAlive !== 'boolean') {
      throw new RESOURCE_TRANSITION_TYPE_ERROR('gainOnlyIfAlive must be boolean');
    }
    // Survival-gated action gains consume an explicit same-actor boolean.
    // Capture it in the same read set as transition operands/resource aliases;
    // formula replay and explicitly ungated actions do not depend on alive and
    // must not invoke its descriptor trap as an incidental side effect.
    if (gainOnlyIfAlive !== false) {
      const aliveEntry = readOwnResourceField(unit, 'alive', 'alive', sourceReadSet);
      if (!aliveEntry.present || typeof aliveEntry.value !== 'boolean') {
        unknownResourceField('alive');
      }
      alive = aliveEntry.value;
    }
  }
  resourceAssertReadSetStable(sourceReadSet, field =>
    invalidResourceTransitionInput(field, 'source_changed_during_snapshot'));
  const previewUnit = {
    resource: before.value,
    resourceMax: before.max,
    alive
  };
  const transitionResult = applyResourceTransition(previewUnit, safeTransition);
  const after = readAdvancedResource(previewUnit);
  return RESOURCE_TRANSITION_FREEZE({
    status: transitionResult?.status ?? 'applied',
    before: before.value,
    after: after.value,
    delta: after.value - before.value,
    max: after.max,
    consumedBeforeGain: typeof transitionResult?.consumedBeforeGain === 'boolean'
      ? transitionResult.consumedBeforeGain : null,
    gainAllowed: typeof transitionResult?.gainAllowed === 'boolean'
      ? transitionResult.gainAllowed : null,
    requestedGain: typeof transitionResult?.requestedGain === 'number'
      && RESOURCE_TRANSITION_NUMBER_IS_FINITE(transitionResult.requestedGain) ? transitionResult.requestedGain : null,
    appliedGain: typeof transitionResult?.appliedGain === 'number'
      && RESOURCE_TRANSITION_NUMBER_IS_FINITE(transitionResult.appliedGain) ? transitionResult.appliedGain : null
  });
}

module.exports = {
  readAdvancedResource,
  readAdvancedResourceName,
  readAdvancedResourceNameAndState,
  previewInquisitorZealOwnerTurnGain,
  applyInquisitorZealOwnerTurnGain,
  applyAdvancedResourceAction,
  applyCapturedAdvancedResourceTransition,
  snapshotResourceTransition,
  applyResourceTransition,
  previewResourceTransition
};

