
'use strict';

// The R244 normalizer is lazy-loaded into the page realm. Set(iterable)
// and for-of over arrays dispatch through a page-owned Array iterator, which
// may remain poisoned after same-realm userscript reinjection.
const CLIENT_STATE_SET = Set;
const CLIENT_STATE_SET_ADD = Set.prototype.add;
const CLIENT_STATE_SET_HAS = Set.prototype.has;
const CLIENT_STATE_REFLECT_APPLY = Reflect.apply;
const CLIENT_STATE_DEFINE_PROPERTY = Object.defineProperty;
function clientStateSetHas(set, value) {
  return CLIENT_STATE_REFLECT_APPLY(CLIENT_STATE_SET_HAS, set, [value]);
}
function clientStateSetFromArray(values) {
  const result = new CLIENT_STATE_SET();
  for (let index = 0; index < values.length; index += 1) {
    CLIENT_STATE_REFLECT_APPLY(CLIENT_STATE_SET_ADD, result, [values[index]]);
  }
  return result;
}
function clientStateObjectFromEntries(entries) {
  const result = {};
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    CLIENT_STATE_DEFINE_PROPERTY(result, entry[0], {
      value: entry[1], enumerable: true, writable: true, configurable: true
    });
  }
  return result;
}

const { classifySourceFieldState } = __require("runtime/adapters/source_field_state.js");
const SourceResponseIdentity = __require("runtime/adapters/source_response_identity.js");
const NativeEngineEffects = __require("src/core/effects.js");

/**
 * Read-only adapter for the battle-state contract consumed by the supplied
 * Solo PvP Match client. This maps client-visible state, not server-authenticated
 * legal actions. It deliberately does not manufacture class stats, cooldowns,
 * charges, seven-gate outcomes, or opponent-private skill inventories.
 */

const SIDES = clientStateSetFromArray(['ally', 'enemy']);
const TARGET_KINDS = clientStateSetFromArray(['enemy', 'self', 'ally_alive', 'ally_dead']);
const EFFECT_SOURCE_FIELDS = Object.freeze(['key', 'kind', 'label', 'turns', 'value']);
const NATIVE_ENGINE_SOURCE_FIELDS = Object.freeze([
  'hp', 'hp_max', 'shield', 'tokens', 'tokens_max',
  'advanced_resource', 'advanced_resource_max',
  'advanced_resource_name', 'advanced_class_name', 'role'
]);
const NATIVE_STATUS_SOURCE_FIELDS = Object.freeze([
  'poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns',
  'reviveShieldAmount', 'reviveShieldTurns',
  'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending',
  'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'
]);
// Only direct same-response roster fields are eligible to seed the Native
// combat profile. These are current effective channels, not exchange-log
// snapshots, historical loadouts, UI display values, or reconstructed totals.
const NATIVE_COMBAT_PROFILE_FIELDS = Object.freeze([
  Object.freeze({ sourceField: 'attack_core_effective', nativeField: 'attackCore', role: 'actor' }),
  Object.freeze({ sourceField: 'equipment_attack', nativeField: 'attackEquipment', role: 'actor' }),
  Object.freeze({ sourceField: 'pet_attack_contribution', nativeField: 'petAttackContribution', role: 'actor' }),
  Object.freeze({ sourceField: 'defense_core_effective', nativeField: 'defenseCore', role: 'both' }),
  Object.freeze({ sourceField: 'equipment_defense', nativeField: 'defenseEquipment', role: 'both' }),
  Object.freeze({ sourceField: 'pet_defense_contribution', nativeField: 'petDefenseContribution', role: 'both' }),
  Object.freeze({ sourceField: 'pet_defense_raw_total', nativeField: 'petDefenseRaw', role: 'both' })
]);
const NATIVE_TAUNT_SOURCES = clientStateSetFromArray(['Taunt', 'Rampage Howl', 'Observed']);

// Only rows created by this R244 normalizer can carry trusted source-field
// provenance. A WeakMap keeps the observation sidecar inaccessible to a page
// adapter that later supplies a separate Engine roster.
const R244_NORMALIZED_SOURCE_STATES = new WeakMap();
const R244_FROZEN_NORMALIZED_STATES = new WeakSet();
const R244_NORMALIZED_NATIVE_ENGINE_SOURCE_STATES = new WeakMap();
// Preserve the exact first own-descriptor observation for optional fields that
// are later projected into the Native Engine roster. This prevents a mutable
// Proxy descriptor trap from changing the value after its source-state proof
// has already been recorded.
const R244_NORMALIZED_STATUS_FIELD_SNAPSHOTS = new WeakMap();
const R244_NORMALIZED_COMBAT_PROFILE_FIELD_SNAPSHOTS = new WeakMap();
const R244_NORMALIZED_MAX_HP_SCALE_SNAPSHOTS = new WeakMap();
const R244_NORMALIZED_SKILL_INVENTORY_OBSERVATIONS = new WeakMap();
const R244_NORMALIZED_EFFECT_MEMBER_OBSERVATIONS = new WeakMap();
const R244_NORMALIZED_CURRENT_TURN_ROW_IDENTITIES = new WeakMap();
const R244_NORMALIZED_CURRENT_VIEWER_BINDINGS = new WeakMap();
// Exact response/actor capability attached only to the Native row minted from its normalized current-viewer response.
const R244_NATIVE_CURRENT_VIEWER_PROFILE_BINDINGS = new WeakMap();

function freezeNormalizedSnapshot(value, preserveTokenDescriptorSourceStates = false) {
  if (Array.isArray(value)) {
    return Object.freeze(value.map(item => freezeNormalizedSnapshot(item)));
  }
  if (value !== null && typeof value === 'object') {
    const snapshot = {};
    const keys = Object.keys(value);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      CLIENT_STATE_DEFINE_PROPERTY(snapshot, key, {
        value: freezeNormalizedSnapshot(value[key], key === 'descriptorMetadata'),
        enumerable: true,
        configurable: false,
        writable: false
      });
    }
    if (preserveTokenDescriptorSourceStates) {
      // This sidecar is intentionally non-enumerable on descriptor metadata.
      // Preserve it explicitly across the current-viewer inventory receipt;
      // generic Object.keys-based snapshotting would otherwise discard the
      // source-state proof before the response-bound capability is minted.
      const descriptorMetadata = __require(
        "src/actions/current_viewer_skill_descriptor_metadata.js"
      );
      const copiedTokenStates =
        descriptorMetadata.copyCurrentViewerTokenDescriptorSourceStates(value, snapshot);
      const copiedAllowedModesState =
        descriptorMetadata.copyCurrentViewerAllowedModesSourceState(value, snapshot);
      if (!copiedTokenStates || !copiedAllowedModesState) {
        fail('GAME_CLIENT_R244_NORMALIZED_STATE_INVALID',
          'the normalized current-viewer skill descriptor source-state sidecars could not be preserved');
      }
    }
    return Object.freeze(snapshot);
  }
  return value;
}

function freezeNormalizedR244State(normalizedState) {
  if (normalizedState === null || typeof normalizedState !== 'object' || Array.isArray(normalizedState)) {
    fail('GAME_CLIENT_R244_NORMALIZED_STATE_INVALID',
      'the pre-callback R244 normalized state must be an object');
  }
  const seen = new WeakSet();
  const freezeOwnData = (value, field) => {
    if (value === null || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    let keys;
    try {
      keys = Reflect.ownKeys(value);
    } catch (_reflectionError) {
      fail('GAME_CLIENT_R244_NORMALIZED_STATE_INVALID',
        field + ' could not be inspected while freezing the pre-callback snapshot');
    }
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (typeof key !== 'string') {
        fail('GAME_CLIENT_R244_NORMALIZED_STATE_INVALID',
          field + ' may not contain symbol-keyed members');
      }
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, key);
      } catch (_reflectionError) {
        fail('GAME_CLIENT_R244_NORMALIZED_STATE_INVALID',
          field + '.' + key + ' descriptor could not be inspected');
      }
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        fail('GAME_CLIENT_R244_NORMALIZED_STATE_INVALID',
          field + '.' + key + ' must be an own data property');
      }
      freezeOwnData(descriptor.value, field + '.' + key);
    }
    Object.freeze(value);
  };
  freezeOwnData(normalizedState, 'normalizedState');
  R244_FROZEN_NORMALIZED_STATES.add(normalizedState);
  return normalizedState;
}

function readNormalizedR244SkillInventoryObservation(normalizedState) {
  if (normalizedState === null || typeof normalizedState !== 'object') return null;
  return R244_NORMALIZED_SKILL_INVENTORY_OBSERVATIONS.get(normalizedState) || null;
}

function readNormalizedR244EffectMemberObservations(normalizedState) {
  if (normalizedState === null || typeof normalizedState !== 'object') return null;
  return R244_NORMALIZED_EFFECT_MEMBER_OBSERVATIONS.get(normalizedState) || null;
}

// This private capability captures the exact R244 turn owner/account gate at
// normalization time. Callers may transport its opaque owning normalizedState,
// but cannot manufacture or rewrite its actor identity.
function readNormalizedR244CurrentViewerBinding(normalizedState) {
  if (normalizedState === null || typeof normalizedState !== 'object') return null;
  return R244_NORMALIZED_CURRENT_VIEWER_BINDINGS.get(normalizedState) || null;
}

function readNativeR244CurrentViewerProfileBinding(unit, profile) {
  if (unit === null || typeof unit !== 'object'
      || profile === null || typeof profile !== 'object') return null;
  const binding = R244_NATIVE_CURRENT_VIEWER_PROFILE_BINDINGS.get(unit);
  if (!binding || binding.profile !== profile || !binding.sourceResponseIdentity) return null;
  return binding;
}

function readNormalizedR244StatusFieldSnapshot(unit, field) {
  const snapshots = unit && typeof unit === 'object'
    ? R244_NORMALIZED_STATUS_FIELD_SNAPSHOTS.get(unit) : null;
  const snapshot = snapshots && Object.prototype.hasOwnProperty.call(snapshots, field)
    ? snapshots[field] : null;
  if (!snapshot) {
    fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_STATUS_SNAPSHOT_MISSING',
      'same-response Native status field is missing its normalizer-owned snapshot', {
        field, valueType: 'uninspectable'
      });
  }
  return snapshot;
}

function readNormalizedR244MaxHpScaleSnapshot(unit) {
  const snapshot = unit && typeof unit === 'object'
    ? R244_NORMALIZED_MAX_HP_SCALE_SNAPSHOTS.get(unit) : null;
  if (!snapshot) {
    fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_PROFILE_SCALE_SNAPSHOT_MISSING',
      'same-response Native maxHP scale is missing its normalizer-owned snapshot', {
        field: 'hp_max', valueType: 'uninspectable'
      });
  }
  return snapshot;
}

function readNormalizedR244CombatProfileFieldSnapshot(unit, field) {
  const snapshots = unit && typeof unit === 'object'
    ? R244_NORMALIZED_COMBAT_PROFILE_FIELD_SNAPSHOTS.get(unit) : null;
  const snapshot = snapshots && Object.prototype.hasOwnProperty.call(snapshots, field)
    ? snapshots[field] : null;
  if (!snapshot) {
    fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_PROFILE_SNAPSHOT_MISSING',
      'same-response Native combat profile field is missing its normalizer-owned snapshot', {
        field, valueType: 'uninspectable'
      });
  }
  return snapshot;
}

function readNormalizedR244SourceFieldState(unit, field) {
  if (!unit || typeof unit !== 'object' || typeof field !== 'string') return 'uninspectable';
  const states = R244_NORMALIZED_SOURCE_STATES.get(unit);
  if (!states || !Object.prototype.hasOwnProperty.call(states, field)) return 'uninspectable';
  const state = states[field];
  return typeof state === 'string' && state.length ? state : 'uninspectable';
}

function readNormalizedR244NativeEngineSourceFieldState(unit, field) {
  if (!unit || typeof unit !== 'object' || typeof field !== 'string') return 'uninspectable';
  const states = R244_NORMALIZED_NATIVE_ENGINE_SOURCE_STATES.get(unit);
  if (!states || !Object.prototype.hasOwnProperty.call(states, field)) return 'uninspectable';
  const state = states[field];
  return typeof state === 'string' && state.length ? state : 'uninspectable';
}

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function safeClientStateIsArray(value, path) {
  try {
    return Array.isArray(value);
  } catch {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' array shape could not be inspected', { path, valueType: 'reflection_error' });
  }
}

function objectAt(value, path) {
  if (!value || typeof value !== 'object') {
    fail('GAME_CLIENT_STATE_OBJECT_MISSING', `${path} must be an object`, { path });
  }
  if (safeClientStateIsArray(value, path)) {
    fail('GAME_CLIENT_STATE_OBJECT_MISSING', `${path} must be an object`, { path });
  }
  return value;
}

function nonEmpty(value, path) {
  if (value == null || String(value).trim() === '') {
    fail('GAME_CLIENT_STATE_FIELD_MISSING', `${path} must be a nonempty value`, { path });
  }
  return String(value);
}

// Inspect inherited fields without invoking Proxy [[Has]] traps or getters.
// Prototype traversal is bounded because a Proxy may return fresh prototypes
// indefinitely. Reflection failures remain symbolic and never expose thrown data.
function inspectInheritedClientStateField(record, field) {
  let prototype;
  try {
    prototype = Object.getPrototypeOf(record);
  } catch (_) {
    return { state: 'invalid', reason: 'reflection_error' };
  }
  const seen = clientStateSetFromArray([record]);
  let depth = 0;
  while (prototype !== null) {
    if (seen.has(prototype)) return { state: 'invalid', reason: 'prototype_cycle' };
    if (depth >= 128) return { state: 'invalid', reason: 'prototype_depth_limit' };
    seen.add(prototype);
    depth += 1;

    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(prototype, field);
    } catch (_) {
      return { state: 'invalid', reason: 'reflection_error' };
    }
    if (descriptor) return { state: 'inherited' };

    try {
      prototype = Object.getPrototypeOf(prototype);
    } catch (_) {
      return { state: 'invalid', reason: 'reflection_error' };
    }
  }
  return { state: 'absent' };
}

// Preserve own data-property status counters for the native Engine baseline.
// Never invoke an accessor or Proxy [[Has]] trap, and distinguish inherited,
// accessor and genuinely absent JSON fields so a hypothesis cannot overwrite them.
function inspectOwnStatusSourceField(source, field, path) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(source, field);
  } catch (_) {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + '.' + field + ' could not be inspected', {
        path: path + '.' + field,
        valueType: 'reflection_error'
      });
  }
  if (!descriptor) {
    const inherited = inspectInheritedClientStateField(source, field);
    if (inherited.state === 'invalid') {
      fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
        path + '.' + field + ' could not be inspected', {
          path: path + '.' + field,
          valueType: inherited.reason
        });
    }
    return {
      state: inherited.state === 'inherited' ? 'inherited' : 'absent',
      hasOwnDataValue: false,
      value: undefined
    };
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { state: 'accessor', hasOwnDataValue: false, value: undefined };
  }
  const value = descriptor.value;
  let state;
  try {
    state = classifySourceFieldState({ [field]: value }, field);
  } catch (_) {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + '.' + field + ' could not be inspected', {
        path: path + '.' + field,
        valueType: 'reflection_error'
      });
  }
  return { state, hasOwnDataValue: true, value };
}

function requireBoolean(value, path) {
  if (typeof value !== 'boolean') {
    fail('GAME_CLIENT_STATE_BOOLEAN_INVALID', `${path} must be a boolean`, {
      path,
      valueType: value === null ? 'null' : typeof value
    });
  }
  return value;
}

function booleanOrNull(value) {
  return typeof value === 'boolean' ? value : null;
}

function sourceAliveFlagState(source, field) {
  const state = classifySourceFieldState(source, field);
  // The current page consumes alive by JavaScript truthiness, and the
  // established wire contract allows native JSON booleans or numeric 0/1.
  // Preserve the projection for diagnostics, but do not let strings or
  // arbitrary truthy numbers establish a complete legal-target domain.
  if (state === 'number_positive') return source[field] === 1 ? 'number_one' : 'number_other';
  return state;
}

function observeEffectMemberFields(effect, sourceValues = effect) {
  const sourceFieldStates = clientStateObjectFromEntries(EFFECT_SOURCE_FIELDS.map(field => [
    field, classifySourceFieldState(sourceValues, field)
  ]));
  const known = clientStateSetFromArray(EFFECT_SOURCE_FIELDS);
  const unmodeledMemberCount = safeEnumerableObjectKeys(
    effect, 'roster effect member'
  ).filter(field => !known.has(field)).length;
  return { sourceFieldStates, unmodeledMemberCount };
}

// R244 consumes one server-returned roster. Read its source rows only through
// own data descriptors so a malformed caller object cannot execute an
// accessor during normalization or supply a hidden inherited field.
function safeEnumerableObjectKeys(record, path) {
  try {
    return Object.keys(record);
  } catch {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' keys could not be inspected', { path, valueType: 'reflection_error' });
  }
}

function readOwnClientStateField(record, field, path) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, field);
  } catch {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' descriptor could not be inspected', { path, valueType: 'reflection_error' });
  }
  if (!descriptor) {
    const inherited = inspectInheritedClientStateField(record, field);
    if (inherited.state === 'invalid') {
      const message = inherited.reason === 'prototype_cycle'
        ? path + ' prototype chain contains a cycle'
        : inherited.reason === 'prototype_depth_limit'
          ? path + ' prototype chain exceeds the inspection limit'
          : path + ' prototype chain could not be inspected';
      fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID', message,
        { path, valueType: inherited.reason });
    }
    if (inherited.state === 'inherited') {
      fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
        path + ' must not be inherited', { path, valueType: 'inherited' });
    }
    return { present: false, value: undefined };
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' must be an own data property', { path, valueType: 'accessor' });
  }
  return { present: true, value: descriptor.value };
}

function snapshotOwnClientStateFields(record, fields, path) {
  const values = Object.create(null);
  const reads = Object.create(null);
  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    const read = readOwnClientStateField(record, field, path + '.' + field);
    reads[field] = read;
    if (read.present) {
      CLIENT_STATE_DEFINE_PROPERTY(values, field, {
        value: read.value, enumerable: true, writable: true, configurable: true
      });
    }
  }
  return { values, reads };
}

function rejectClientStateObjectCoercion(value, path) {
  const type = typeof value;
  if (value !== null && (type === 'object' || type === 'function')) {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' must be a primitive source value', { path, valueType: type });
  }
}

function safeClientStateCoercionValue(value, path, seen = new WeakSet(), mode = 'text') {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return value;
  }
  if (typeof value === 'function') {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' must not use a callable coercion value', { path, valueType: 'function' });
  }

  // Never coerce a non-array object supplied by the response. Even a Proxy
  // which reports Object.prototype and has no visible coercion descriptors can
  // execute a get trap when String()/Number() performs [[Get]]. JSON object
  // text conversion is therefore represented by its ordinary default result;
  // numeric conversion remains NaN (and is rejected by finiteNumber).
  let isArray;
  try {
    isArray = Array.isArray(value);
  } catch {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' coercion shape could not be inspected', { path, valueType: 'reflection_error' });
  }
  if (!isArray) return mode === 'number' ? NaN : '[object Object]';

  if (seen.has(value)) {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' must not contain a cyclic array coercion value', { path, valueType: 'cyclic' });
  }
  seen.add(value);

  let prototype;
  try {
    prototype = Object.getPrototypeOf(value);
  } catch {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' coercion prototype could not be inspected', { path, valueType: 'reflection_error' });
  }
  if (prototype !== Array.prototype) {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' array must use the ordinary array prototype',
      { path, valueType: 'custom_array_prototype' });
  }

  const coercionFields = ['toString', 'valueOf', 'join', Symbol.toPrimitive, Symbol.toStringTag];
  for (let fieldIndex = 0; fieldIndex < coercionFields.length; fieldIndex += 1) {
    const field = coercionFields[fieldIndex];
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, field);
    } catch {
      fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
        path + ' coercion descriptor could not be inspected', { path, valueType: 'reflection_error' });
    }
    if (descriptor) {
      fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
        path + ' must not override a coercion method', { path, valueType: 'custom_coercion' });
    }
  }

  let lengthDescriptor;
  try {
    lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  } catch {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' array length could not be inspected', { path, valueType: 'reflection_error' });
  }
  if (!lengthDescriptor
      || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
      || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0) {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' must have a valid own array length', { path, valueType: 'malformed_array' });
  }

  const safe = [];
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const itemPath = path + '[' + index + ']';
    const item = readOwnClientStateField(value, String(index), itemPath);
    if (!item.present) {
      fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
        itemPath + ' must be a dense own data element', { path: itemPath, valueType: 'sparse_array' });
    }
    const safeItem = safeClientStateCoercionValue(item.value, itemPath, seen, mode);
    if (typeof safeItem === 'symbol') {
      fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
        itemPath + ' array coercion cannot contain a Symbol value',
        { path: itemPath, valueType: 'symbol' });
    }
    safe.push(safeItem);
  }
  seen.delete(value);
  return safe;
}

function clientStateIdentityText(value, path) {
  if (value == null) return value;
  const type = typeof value;
  if (type === 'object' || type === 'function') {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' must be a primitive identity value', { path, valueType: type });
  }
  return String(value);
}

function clientStateText(value, path) {
  if (value == null) return null;
  return String(safeClientStateCoercionValue(value, path, new WeakSet(), 'text'));
}

function clientStateNumber(value, path, options = {}) {
  if (typeof value === 'symbol') {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' must be a coercible numeric source value', { path, valueType: 'symbol' });
  }
  return finiteNumber(safeClientStateCoercionValue(value, path, new WeakSet(), 'number'), path, options);
}
function readOwnArrayValues(array, path) {
  let lengthDescriptor;
  try {
    lengthDescriptor = Object.getOwnPropertyDescriptor(array, 'length');
  } catch {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' length descriptor could not be inspected',
      { path, valueType: 'reflection_error' });
  }
  if (!lengthDescriptor
      || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
      || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0) {
    fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
      path + ' must have a valid own array length', { path, valueType: 'malformed_array' });
  }
  const values = [];
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const itemPath = path + '[' + index + ']';
    const item = readOwnClientStateField(array, String(index), itemPath);
    if (!item.present) {
      fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
        itemPath + ' must be a dense own data element',
        { path: itemPath, valueType: 'sparse_array' });
    }
    values.push(item.value);
  }
  return values;
}

function normalizeClientEffect(effect, path) {
  objectAt(effect, path);
  const snapshot = snapshotOwnClientStateFields(effect, EFFECT_SOURCE_FIELDS, path);
  const source = snapshot.values;
  return {
    source,
    value: {
      key: clientStateText(source.key, path + '.key'),
      kind: clientStateText(source.kind, path + '.kind'),
      label: clientStateText(source.label, path + '.label'),
      turns: source.turns == null ? null
        : clientStateNumber(source.turns, path + '.turns', { min: 0 }),
      value: clientStateText(source.value, path + '.value')
    },
    raw: effect
  };
}

function finiteNumber(value, path, { integer = false, min = -Infinity } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min) {
    fail('GAME_CLIENT_STATE_NUMBER_INVALID', `${path} must be a finite ${integer ? 'integer' : 'number'} >= ${min}`, {
      path, value
    });
  }
  return n;
}

function asClientNumber(value, fallback, path, integer = false) {
  // Mirrors the client-side `Number(value || 0)` / `parseInt(value || '0')`
  // presentation and button-disable behavior, while recording fallbacks.
  const usedFallback = value == null || value === '' || value === false;
  const raw = usedFallback ? fallback : value;
  const parsed = integer ? Number.parseInt(String(raw), 10) : Number(raw);
  if (!Number.isFinite(parsed)) {
    fail('GAME_CLIENT_SKILL_NUMBER_INVALID', `${path} is not numerically usable by the client`, { path, value });
  }
  return { value: parsed, fallbackApplied: usedFallback };
}

function readOwnSkillDataField(source, field, index) {
  const fieldPath = `me.skills[${index}].${field}`;
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(source, field);
  } catch (_) {
    fail('GAME_CLIENT_SKILL_DESCRIPTOR_FIELD_INVALID',
      `${fieldPath} descriptor could not be inspected`, {
        path: fieldPath, present: false, valueType: 'reflection_error'
      });
  }
  if (!descriptor) {
    const inherited = inspectInheritedClientStateField(source, field);
    if (inherited.state === 'invalid') {
      fail('GAME_CLIENT_SKILL_DESCRIPTOR_FIELD_INVALID',
        `${fieldPath} prototype chain could not be inspected`, {
          path: fieldPath, present: false, valueType: inherited.reason
        });
    }
    if (inherited.state === 'inherited') {
      fail('GAME_CLIENT_SKILL_DESCRIPTOR_FIELD_INVALID',
        `${fieldPath} must not be inherited from the skill descriptor prototype`, {
          path: fieldPath, present: false, valueType: 'inherited'
        });
    }
    return { present: false, value: undefined, rawType: 'absent' };
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('GAME_CLIENT_SKILL_DESCRIPTOR_FIELD_INVALID',
      `${fieldPath} must be an own data property`, {
        path: fieldPath, present: true, valueType: 'accessor'
      });
  }
  const value = descriptor.value;
  return {
    present: true,
    value,
    rawType: value === null ? 'null' : safeClientStateIsArray(value, fieldPath) ? 'array' : typeof value
  };
}

function captureGameClientCostFieldEvidence(source, field, index = 0, fieldRead = null) {
  objectAt(source, 'skill descriptor');
  const observed = fieldRead || readOwnSkillDataField(source, field, index);
  const present = observed.present;
  const rawValue = observed.value;
  const rawType = observed.rawType;
  const fallbackApplied = rawValue == null || rawValue === '' || rawValue === false;
  const fallbackReason = !fallbackApplied ? null
    : !present ? 'absent'
      : rawValue === null ? 'null'
        : rawValue === undefined ? 'undefined'
          : rawValue === '' ? 'empty_string' : 'false_boolean';
  return {
    field, present, rawType, rawValue, fallbackApplied, fallbackReason,
    fallbackValue: fallbackApplied ? 0 : null,
    fallbackPolicy: 'modeled_client_zero_default_not_live_verified'
  };
}

function readOwnMatchIdentityField(record, key, field, context) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    fail('GAME_CLIENT_MATCH_IDENTITY_INVALID',
      context + ' ' + field + ' descriptor could not be inspected', {
        field, valueType: 'reflection_error'
      });
  }
  if (!descriptor) return undefined;
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('GAME_CLIENT_MATCH_IDENTITY_INVALID',
      context + ' ' + field + ' must be an own data property', {
        field, valueType: 'accessor'
      });
  }
  return descriptor.value;
}

function positiveSafeMatchId(value, field, context) {
  const number = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(number) || number <= 0) {
    fail('GAME_CLIENT_MATCH_IDENTITY_INVALID', context + ' ' + field + ' must be a positive safe integer', {
      field, value, valueType: value === null ? 'null' : typeof value
    });
  }
  return number;
}

/**
 * Resolve the response's complete populated match identity. Null, empty,
 * boolean and malformed populated fields are not silently ignored in favor
 * of another field. `allowMissing` is reserved for response types where the
 * server may not echo match identity; any identity it does emit is still
 * validated and bound to the requested match.
 */
function resolveGameClientMatchIdentity(payload, {
  expectedMatchId = null,
  allowMissing = false,
  context = 'battle-state response'
} = {}) {
  objectAt(payload, context);
  const seasonMatch = readOwnMatchIdentityField(payload, 'season_match', 'season_match', context);
  const match = readOwnMatchIdentityField(payload, 'match', 'match', context);
  if (seasonMatch != null
      && (typeof seasonMatch !== 'object' || safeClientStateIsArray(seasonMatch, context + '.season_match'))) {
    fail('GAME_CLIENT_MATCH_IDENTITY_INVALID', context + ' season_match must be an object when supplied', {
      field: 'season_match', valueType: typeof seasonMatch
    });
  }
  if (match != null && (typeof match !== 'object' || safeClientStateIsArray(match, context + '.match'))) {
    fail('GAME_CLIENT_MATCH_IDENTITY_INVALID', context + ' match must be an object when supplied', {
      field: 'match', valueType: typeof match
    });
  }
  const candidates = [];
  const addField = (record, key, field) => {
    if (!record || typeof record !== 'object' || safeClientStateIsArray(record, context + '.' + key)) return;
    const rawValue = readOwnMatchIdentityField(record, key, field, context);
    if (rawValue !== null && rawValue !== undefined) candidates.push({ field, rawValue });
  };
  addField(seasonMatch, 'id', 'season_match.id');
  addField(payload, 'match_id', 'match_id');
  addField(match, 'match_id', 'match.match_id');

  const identities = candidates.map(candidate => ({
    field: candidate.field,
    rawValue: candidate.rawValue,
    value: positiveSafeMatchId(candidate.rawValue, candidate.field, context)
  }));
  if (identities.length === 0) {
    if (allowMissing) return null;
    fail('GAME_CLIENT_MATCH_IDENTITY_REQUIRED', context + ' must contain at least one supported match identity field', {
      supportedFields: ['season_match.id', 'match_id', 'match.match_id']
    });
  }
  const distinct = [];
  const distinctValues = clientStateSetFromArray([]);
  for (let identityIndex = 0; identityIndex < identities.length; identityIndex += 1) {
    const value = identities[identityIndex].value;
    if (!clientStateSetHas(distinctValues, value)) {
      CLIENT_STATE_REFLECT_APPLY(CLIENT_STATE_SET_ADD, distinctValues, [value]);
      distinct[distinct.length] = value;
    }
  }
  if (distinct.length !== 1) {
    fail('GAME_CLIENT_MATCH_IDENTITY_CONFLICT', context + ' contains conflicting populated match identity fields', {
      identities
    });
  }
  const matchId = distinct[0];
  let expected = null;
  if (expectedMatchId !== null && expectedMatchId !== undefined) {
    expected = positiveSafeMatchId(expectedMatchId, 'requestedMatchId', context);
    if (matchId !== expected) {
      fail('GAME_CLIENT_MATCH_IDENTITY_MISMATCH', context + ' identity does not match the requested match', {
        expectedMatchId: expected,
        actualMatchId: matchId,
        identities
      });
    }
  }
  return Object.freeze({
    matchId,
    matchIdString: String(matchId),
    expectedMatchId: expected,
    sources: Object.freeze(identities.map(identity => Object.freeze({ ...identity })))
  });
}

/**
 * Resolve the client-visible skill target descriptor without JavaScript
 * truthiness coercion. The supplied page defaults only an absent, own-null or
 * own-empty target to enemy; inherited/accessor and populated non-string
 * values are malformed and must not be converted into an enemy target.
 *
 * Shared by R244 normalization and the R245 request builder so both entry
 * points apply exactly the same source-type contract.
 */
function resolveGameClientSkillTargetType(skill, skillPath = 'me.skills[]') {
  objectAt(skill, skillPath);
  const targetPath = skillPath + '.target';
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(skill, 'target');
  } catch (_) {
    fail('GAME_CLIENT_SKILL_TARGET_INVALID', targetPath + ' descriptor could not be inspected', {
      path: targetPath,
      present: false,
      valueType: 'reflection_error'
    });
  }
  const hasOwnTarget = Boolean(descriptor);
  const hasOwnDataTarget = hasOwnTarget
    && Object.prototype.hasOwnProperty.call(descriptor, 'value');
  const inheritedTarget = hasOwnTarget
    ? { state: 'absent' } : inspectInheritedClientStateField(skill, 'target');
  if (inheritedTarget.state === 'invalid') {
    fail('GAME_CLIENT_SKILL_TARGET_INVALID', targetPath + ' prototype chain could not be inspected', {
      path: targetPath,
      present: false,
      valueType: inheritedTarget.reason
    });
  }
  const hasInheritedTarget = !hasOwnTarget && inheritedTarget.state === 'inherited';
  if (hasInheritedTarget) {
    fail('GAME_CLIENT_SKILL_TARGET_INVALID', targetPath + ' must not be inherited', {
      path: targetPath,
      present: false,
      valueType: 'inherited'
    });
  }
  if (hasOwnTarget && !hasOwnDataTarget) {
    fail('GAME_CLIENT_SKILL_TARGET_INVALID', targetPath + ' must be an own data property', {
      path: targetPath,
      present: true,
      valueType: 'accessor'
    });
  }
  const rawTarget = hasOwnDataTarget ? descriptor.value : undefined;
  if (!hasOwnTarget || rawTarget === null || rawTarget === '') return 'enemy';
  if (typeof rawTarget !== 'string') {
    fail('GAME_CLIENT_SKILL_TARGET_INVALID', targetPath + ' must be a string when populated', {
      path: targetPath,
      present: true,
      valueType: typeof rawTarget
    });
  }
  return rawTarget;
}

function normalizeSkill(skill, index) {
  objectAt(skill, `me.skills[${index}]`);
  // Inspect own property descriptors before reading identity values. This
  // rejects inherited/accessor fields without executing a prototype getter
  // while constructing the fixed sanitized diagnostic.
  const skillIdDescriptor = Object.getOwnPropertyDescriptor(skill, 'id');
  const hasOwnSkillId = Boolean(skillIdDescriptor);
  const hasOwnSkillIdValue = hasOwnSkillId
    && Object.prototype.hasOwnProperty.call(skillIdDescriptor, 'value');
  const rawId = hasOwnSkillIdValue ? skillIdDescriptor.value : undefined;
  if (!hasOwnSkillId || !hasOwnSkillIdValue
      || typeof rawId !== 'string' || rawId.trim() === '') {
    fail('GAME_CLIENT_SKILL_ID_INVALID', `me.skills[${index}].id must be an own, nonempty string data property`, {
      path: `me.skills[${index}].id`,
      present: hasOwnSkillId,
      valueType: !hasOwnSkillId ? 'inherited_or_absent'
        : !hasOwnSkillIdValue ? 'accessor'
          : rawId === null ? 'null' : typeof rawId
    });
  }
  const id = rawId;

  const skillNameDescriptor = Object.getOwnPropertyDescriptor(skill, 'name');
  const hasOwnSkillName = Boolean(skillNameDescriptor);
  const hasOwnSkillNameValue = hasOwnSkillName
    && Object.prototype.hasOwnProperty.call(skillNameDescriptor, 'value');
  const rawName = hasOwnSkillNameValue ? skillNameDescriptor.value : undefined;
  if (!hasOwnSkillName || !hasOwnSkillNameValue
      || typeof rawName !== 'string' || rawName.trim() === '') {
    fail('GAME_CLIENT_SKILL_NAME_INVALID', `me.skills[${index}].name must be an own, nonempty string data property`, {
      path: `me.skills[${index}].name`,
      present: hasOwnSkillName,
      valueType: !hasOwnSkillName ? 'inherited_or_absent'
        : !hasOwnSkillNameValue ? 'accessor'
          : rawName === null ? 'null' : typeof rawName
    });
  }
  const name = nonEmpty(rawName, `me.skills[${index}].name`);

  const targetType = resolveGameClientSkillTargetType(skill, `me.skills[${index}]`);
  // Cost and optional resource/readiness metadata are source observations.
  // Use only own data properties so inherited prototype values cannot affect
  // the effective cost while the evidence ledger reports the field absent.
  const tokenCostField = readOwnSkillDataField(skill, 'cost', index);
  const resourceCostField = readOwnSkillDataField(skill, 'resource_cost', index);
  const requiresFullResourceField = readOwnSkillDataField(skill, 'requires_full_resource', index);
  const advancedSkillIdField = readOwnSkillDataField(skill, 'advanced_skill_id', index);
  const tokenCost = asClientNumber(tokenCostField.value, 0, `me.skills[${index}].cost`, true);
  const resourceCost = asClientNumber(resourceCostField.value, 0, `me.skills[${index}].resource_cost`);
  const costEvidence = {
    tokenCost: captureGameClientCostFieldEvidence(skill, 'cost', index, tokenCostField),
    resourceCost: captureGameClientCostFieldEvidence(skill, 'resource_cost', index, resourceCostField)
  };
  const requiresFullResource = Number(requiresFullResourceField.value || 0) > 0;
  const advancedSkillId = Number(advancedSkillIdField.value || 0);
  const advanced = id.startsWith('adv:') || advancedSkillId > 0;
  const panel = targetType === 'enemy' || targetType === 'self' ? 'skillsGrid'
    : targetType === 'ally_alive' ? 'healGrid'
      : targetType === 'ally_dead' ? 'reviveGrid' : 'not_rendered_by_known_client_panel';
  return {
    id,
    name,
    targetType,
    panel,
    tokenCost: tokenCost.value,
    tokenCostFallbackApplied: tokenCost.fallbackApplied,
    resourceCost: resourceCost.value,
    resourceCostFallbackApplied: resourceCost.fallbackApplied,
    costEvidence,
    requiresFullResource,
    advancedSkillId: Number.isFinite(advancedSkillId) ? advancedSkillId : 0,
    isAdvanced: advanced,
    // Preserve the server-returned current-actor descriptor metadata exactly;
    // action target/envelope legality is derived separately from canonical rules.
    descriptorMetadata: __require("src/actions/current_viewer_skill_descriptor_metadata.js").normalizeDescriptorMetadata(skill, index),
    // These descriptors come from the server state response for the controlled
    // actor. They authoritatively identify that actor's current skill inventory;
    // the action endpoint remains the final request-acceptance authority.
    sourceFieldsPresent: {
      id: Object.prototype.hasOwnProperty.call(skill, 'id'),
      name: Object.prototype.hasOwnProperty.call(skill, 'name'),
      target: Object.prototype.hasOwnProperty.call(skill, 'target'),
      cost: tokenCostField.present,
      resource_cost: resourceCostField.present,
      requires_full_resource: requiresFullResourceField.present,
      advanced_skill_id: advancedSkillIdField.present
    }
  };
}

function normalizeClientUnitMap(rawMap, side, currentTurnKey = null) {
  const mapPath = `teams.${side}.players_by_num`;
  objectAt(rawMap, mapPath);
  const slots = safeEnumerableObjectKeys(rawMap, mapPath);
  const units = [];

  for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
    const slot = slots[slotIndex];
    const rowPath = mapPath + '.' + slot;
    const rowField = readOwnClientStateField(rawMap, slot, rowPath);
    if (!rowField.present) {
      fail('GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID',
        rowPath + ' must be an own data row', { path: rowPath, valueType: 'missing' });
    }
    const raw = objectAt(rowField.value, rowPath);
    const snapshot = snapshotOwnClientStateFields(raw, [
      'key', 'alive', 'effects', 'username', 'hp', 'hp_max',
      'shield', 'tokens', 'tokens_max', 'advanced_class_name',
      'advanced_resource_name', 'advanced_resource', 'advanced_resource_max'
    ], rowPath);
    const source = snapshot.values;
    const reads = snapshot.reads;
    // Optional status/lifecycle members remain outside the public roster
    // projection, but every Native status input is captured exactly once here.
    // The WeakMap sidecar below preserves each descriptor-derived value and
    // knownness for the Native consumer without a second raw-row read.
    const nativeStatusSourceFields = clientStateObjectFromEntries(
      NATIVE_STATUS_SOURCE_FIELDS.map(field => [
        field, inspectOwnStatusSourceField(raw, field, rowPath)
      ]));
    // Frostfire knownness is a separate Native sidecar, not an R246
    // sourceFieldStates member. Capture the caller descriptor exactly once.
    const frostfireEffectsSource = inspectOwnStatusSourceField(raw, 'frostfireEffects', rowPath);
    const nativeCombatProfileSourceFields = clientStateObjectFromEntries(
      NATIVE_COMBAT_PROFILE_FIELDS.map(spec => [
        spec.sourceField, inspectOwnStatusSourceField(raw, spec.sourceField, rowPath)
      ]));
    const reviveShieldAmountSource = nativeStatusSourceFields.reviveShieldAmount;
    const reviveShieldTurnsSource = nativeStatusSourceFields.reviveShieldTurns;
    const advancedClassName = clientStateText(
      source.advanced_class_name, rowPath + '.advanced_class_name'
    );
    // role is only the fallback class label. Do not inspect its descriptor
    // when a nonblank advanced_class_name already supplies the consumed class.
    let role = null;
    let roleSourceField = { present: false, value: undefined };
    const roleConsumed = advancedClassName === null || advancedClassName.trim() === '';
    if (roleConsumed) {
      roleSourceField = readOwnClientStateField(raw, 'role', rowPath + '.role');
      role = roleSourceField.present
        ? clientStateText(roleSourceField.value, rowPath + '.role') : null;
    }
    const keyPath = rowPath + '.key';
    const key = nonEmpty(clientStateIdentityText(source.key, keyPath), keyPath);
    // The current GET receipt exposes a numeric roster-row user_id. Capture
    // only the exact turn-key row for the page account's candidate own turn;
    // never use a teammate/opponent row as an identity fallback.
    let currentTurnRowIdentity = null;
    if (currentTurnKey !== null && key === currentTurnKey) {
      const rowUserId = readOwnClientStateField(raw, 'user_id', rowPath + '.user_id');
      const identitySource = rowUserId.present
        ? clientStateObjectFromEntries([['user_id', rowUserId.value]]) : Object.create(null);
      currentTurnRowIdentity = Object.freeze({
        sourcePath: rowPath + '.user_id',
        sourceState: classifySourceFieldState(identitySource, 'user_id'),
        present: rowUserId.present,
        value: rowUserId.present ? rowUserId.value : undefined
      });
    }
    if (!reads.alive.present) {
      fail('GAME_CLIENT_UNIT_LIFE_STATE_MISSING',
        `unit ${key} requires an alive field consumed by the client`, { side, slot });
    }
    rejectClientStateObjectCoercion(source.alive, rowPath + '.alive');
    const effectsFieldPresent = reads.effects.present;
    const rawEffects = source.effects;
    let effectsFieldState = !effectsFieldPresent ? 'missing'
      : rawEffects === null ? 'null'
        : !safeClientStateIsArray(rawEffects, rowPath + '.effects') ? 'malformed_type'
          : null;

    let effects = null;
    let effectMemberFieldObservations = null;
    if (effectsFieldState === null) {
      const rawEffectRows = readOwnArrayValues(rawEffects, rowPath + '.effects');
      effectsFieldState = rawEffectRows.length === 0 ? 'empty_array' : 'nonempty_array';
      const normalized = rawEffectRows.map((effect, index) =>
        normalizeClientEffect(effect, rowPath + '.effects[' + index + ']'));
      effects = normalized.map(row => row.value);
      effectMemberFieldObservations = normalized.map(row =>
        observeEffectMemberFields(row.raw, row.source));
    } else if (effectsFieldState === 'empty_array') {
      effects = [];
      effectMemberFieldObservations = [];
    }

    const hp = source.hp == null ? null : clientStateNumber(source.hp, rowPath + '.hp', { min: 0 });
    const hpMax = source.hp_max == null ? null : clientStateNumber(source.hp_max, rowPath + '.hp_max', { min: 0 });
    const shield = source.shield == null ? null : clientStateNumber(source.shield, rowPath + '.shield', { min: 0 });
    const tokens = source.tokens == null ? null : clientStateNumber(source.tokens, rowPath + '.tokens', { min: 0 });
    const tokensMax = source.tokens_max == null ? null
      : clientStateNumber(source.tokens_max, rowPath + '.tokens_max', { integer: true, min: 0 });
    const advancedResource = source.advanced_resource == null ? null
      : clientStateNumber(source.advanced_resource, rowPath + '.advanced_resource', { min: 0 });
    const advancedResourceMax = source.advanced_resource_max == null ? null
      : clientStateNumber(source.advanced_resource_max, rowPath + '.advanced_resource_max', { min: 0 });

    // Preserve source-member types in a private sidecar keyed only by this
    // exact normalizer-created response row. A proxy/adapter cannot synthesize
    // a plausible source map on its separate Engine roster.
    // Preserve one descriptor-derived source snapshot for every field later
    // projected into the Native Engine roster. The snapshot values and their
    // knownness are captured together here; downstream consumers must not
    // re-read the caller-owned response row after R244 normalization.
    const nativeSourceValues = Object.assign(Object.create(null), source);
    if (roleSourceField.present) {
      CLIENT_STATE_DEFINE_PROPERTY(nativeSourceValues, 'role', {
        value: roleSourceField.value, enumerable: true, writable: true, configurable: true
      });
    }
    const nativeEngineSourceFieldStates = Object.create(null);
    for (let fieldIndex = 0; fieldIndex < NATIVE_ENGINE_SOURCE_FIELDS.length; fieldIndex += 1) {
      const field = NATIVE_ENGINE_SOURCE_FIELDS[fieldIndex];
      nativeEngineSourceFieldStates[field] = field === 'role' && !roleConsumed
        ? 'not_consumed'
        : classifySourceFieldState(nativeSourceValues, field);
    }
    nativeEngineSourceFieldStates.alive = sourceAliveFlagState(source, 'alive');
    for (let profileIndex = 0; profileIndex < NATIVE_COMBAT_PROFILE_FIELDS.length; profileIndex += 1) {
      const sourceField = NATIVE_COMBAT_PROFILE_FIELDS[profileIndex].sourceField;
      nativeEngineSourceFieldStates[sourceField] = nativeCombatProfileSourceFields[sourceField].state;
    }
    Object.freeze(nativeEngineSourceFieldStates);

    // Preserve the stable public R244 source-state contract consumed by
    // Revive qualification. Native-only fields have a separate opaque
    // normalizer-owned map so extending the Engine bridge cannot silently
    // widen R244's public normalized-row projection.
    const sourceFieldStates = Object.create(null);
    sourceFieldStates.hp = classifySourceFieldState(nativeSourceValues, 'hp');
    sourceFieldStates.alive = sourceAliveFlagState(source, 'alive');
    sourceFieldStates.hp_max = classifySourceFieldState(nativeSourceValues, 'hp_max');
    sourceFieldStates.shield = classifySourceFieldState(nativeSourceValues, 'shield');
    sourceFieldStates.reviveShieldAmount = reviveShieldAmountSource.state;
    sourceFieldStates.reviveShieldTurns = reviveShieldTurnsSource.state;
    Object.freeze(sourceFieldStates);

    const normalizedUnit = {
      key,
      slot: String(slot),
      side,
      // Preserve the supplied client's truthiness behavior for JSON primitives.
      alive: Boolean(source.alive),
      aliveSourceType: typeof source.alive,
      aliveSourceState: sourceAliveFlagState(source, 'alive'),
      sourceFieldStates,
      username: clientStateText(source.username, rowPath + '.username'),
      role,
      hp,
      hpMax,
      // Aggregate shield is display evidence only, not an owner/layer ledger.
      shield,
      shieldObservationScope: shield === null
        ? 'not_present_in_current_roster_payload'
        : 'current_aggregate_value_not_source_owned_shield_layer_ledger',
      tokens,
      tokensFieldPresent: reads.tokens.present,
      tokensFieldState: classifySourceFieldState(source, 'tokens'),
      tokensMax,
      tokensMaxFieldPresent: reads.tokens_max.present,
      tokensMaxFieldState: classifySourceFieldState(source, 'tokens_max'),
      advancedClassName,
      advancedResourceName: clientStateText(source.advanced_resource_name, rowPath + '.advanced_resource_name'),
      advancedResource,
      advancedResourceMax,
      effects,
      effectMemberFieldObservations,
      effectsFieldPresent,
      effectsFieldState
    };
    R244_NORMALIZED_SOURCE_STATES.set(normalizedUnit, sourceFieldStates);
    if (currentTurnRowIdentity !== null) {
      R244_NORMALIZED_CURRENT_TURN_ROW_IDENTITIES.set(normalizedUnit, currentTurnRowIdentity);
    }
    R244_NORMALIZED_NATIVE_ENGINE_SOURCE_STATES.set(normalizedUnit, nativeEngineSourceFieldStates);
    const nativeStatusFieldSnapshots = NATIVE_STATUS_SOURCE_FIELDS.map(field => [
      field, Object.freeze({ ...nativeStatusSourceFields[field] })
    ]);
    nativeStatusFieldSnapshots[nativeStatusFieldSnapshots.length] = [
      'frostfireEffects', Object.freeze({ ...frostfireEffectsSource })
    ];
    R244_NORMALIZED_STATUS_FIELD_SNAPSHOTS.set(normalizedUnit, Object.freeze(
      clientStateObjectFromEntries(nativeStatusFieldSnapshots)));
    R244_NORMALIZED_COMBAT_PROFILE_FIELD_SNAPSHOTS.set(normalizedUnit, Object.freeze(
      clientStateObjectFromEntries(NATIVE_COMBAT_PROFILE_FIELDS.map(spec => [
        spec.sourceField, Object.freeze({ ...nativeCombatProfileSourceFields[spec.sourceField] })
      ]))));
    const hpMaxRawValue = reads.hp_max.present ? reads.hp_max.value : undefined;
    const hpMaxSourceState = sourceFieldStates.hp_max;
    const hpMaxScaleSnapshot = {
      sourceField: 'hp_max',
      sourcePath: rowPath + '.hp_max',
      state: hpMaxSourceState
    };
    if (typeof hpMaxRawValue === 'number' && Number.isFinite(hpMaxRawValue)
        && hpMaxRawValue >= 0
        && (hpMaxSourceState === 'number_zero' || hpMaxSourceState === 'number_positive')) {
      hpMaxScaleSnapshot.value = hpMaxRawValue;
    }
    R244_NORMALIZED_MAX_HP_SCALE_SNAPSHOTS.set(
      normalizedUnit, Object.freeze(hpMaxScaleSnapshot)
    );
    units.push(normalizedUnit);
  }
  return units;
}


/**
 * Retains the page's formation layout for UI diagnostics only. Native target
 * enumeration uses the complete same-response roster and canonical rules.
 */
function normalizeFormationLayout(rawLayout, side) {
  if (!safeClientStateIsArray(rawLayout, 'formationLayout.' + side)) {
    fail('GAME_CLIENT_FORMATION_LAYOUT_MISSING', `${side} layout must be supplied from the page's ${side.toUpperCase()}_LAYOUT constant`);
  }
  const slots = rawLayout.filter(Boolean).map((slot, index) => {
    const n = finiteNumber(slot, `${side}Layout[${index}]`, { integer: true, min: 1 });
    return String(n);
  });
  if (clientStateSetFromArray(slots).size !== slots.length) {
    fail('GAME_CLIENT_FORMATION_LAYOUT_DUPLICATE_SLOT', `${side} layout contains duplicate visible slots`, { side, slots });
  }
  return slots;
}

// Trust boundary: maintained live callers pass the unmodified payload returned by
// game_client_action_transport.readBattleState(), which obtains it via native
// Response.json(). Direct callers must supply JSON.parse/Response.json output;
// arbitrary caller-supplied Proxy graphs are outside this adapter's input contract.
function normalizeGameClientBattleState(payload, { myBattleSide, pageUserId, allyLayout, enemyLayout, isSoloBattle, includeSkillInventory = true } = {}) {
  objectAt(payload, 'battleState');

  // Snapshot the response containers once. The subsequent R244 projection
  // must not invoke a getter on the top-level response or any consumed
  // match/actor/turn/viewer/team field before the actor and roster are bound.
  const payloadSource = snapshotOwnClientStateFields(payload, [
    'ok', 'season_match', 'match_id', 'match', 'me', 'turn', 'viewer',
    'teams', 'last_log_id', 'new_logs'
  ], 'battleState').values;
  if (payloadSource.ok !== true) {
    fail('GAME_CLIENT_STATE_NOT_OK', 'battle-state payload must have ok:true', { ok: payloadSource.ok });
  }
  const matchIdentity = resolveGameClientMatchIdentity(payload);
  const match = objectAt(payloadSource.match, 'match');
  const me = objectAt(payloadSource.me, 'me');
  const turn = objectAt(payloadSource.turn, 'turn');
  const viewerValue = payloadSource.viewer;
  const viewer = viewerValue && typeof viewerValue === 'object'
    && !safeClientStateIsArray(viewerValue, 'battleState.viewer') ? viewerValue : {};
  const teams = objectAt(payloadSource.teams, 'teams');

  const matchSource = snapshotOwnClientStateFields(match,
    ['ended', 'auto_play', 'turn_no', 'winner_side'], 'match').values;
  const meFields = ['user_id', 'in_match', 'alive'];
  if (includeSkillInventory) meFields.push('skills');
  meFields.push('tokens', 'advanced_resource', 'advanced_resource_max', 'advanced_resource_name');
  const meSnapshot = snapshotOwnClientStateFields(me, meFields, 'me');
  const meSource = meSnapshot.values;
  const turnSource = snapshotOwnClientStateFields(turn,
    ['user_id', 'side', 'key'], 'turn').values;
  const viewerSource = snapshotOwnClientStateFields(viewer,
    ['is_party_leader', 'can_act', 'is_spectator', 'can_toggle_auto'], 'viewer').values;
  const teamsSource = snapshotOwnClientStateFields(teams,
    ['ally', 'enemy'], 'teams').values;
  if (!SIDES.has(myBattleSide)) throw new TypeError('myBattleSide must be ally or enemy');
  if (pageUserId === undefined || pageUserId === null) {
    fail('GAME_CLIENT_PAGE_USER_ID_REQUIRED', 'pageUserId must be supplied from the page-injected USER_ID constant; the client compares turn.user_id with strict equality');
  }
  // Formation layout and page mode flags are optional UI diagnostics. Even a
  // malformed supplied layout must not block runtime skill binding or target
  // enumeration, which use the complete server-returned teams roster.
  const normalizeOptionalLayoutDiagnostic = (value, side) => {
    let isArray;
    try { isArray = safeClientStateIsArray(value, side + 'Layout'); }
    catch {
      return { slots: [], error: 'reflection_error', isArray: false };
    }
    if (!isArray) return { slots: [], error: null, isArray: false };
    try { return { slots: normalizeFormationLayout(value, side), error: null, isArray: true }; }
    catch {
      return { slots: [], error: 'malformed_layout', isArray: true };
    }
  };
  const allyLayoutDiagnostic = normalizeOptionalLayoutDiagnostic(allyLayout, 'ally');
  const enemyLayoutDiagnostic = normalizeOptionalLayoutDiagnostic(enemyLayout, 'enemy');
  const visibleSlots = { ally: allyLayoutDiagnostic.slots, enemy: enemyLayoutDiagnostic.slots };
  const formationLayoutAvailable = allyLayoutDiagnostic.isArray && enemyLayoutDiagnostic.isArray
    && allyLayoutDiagnostic.error === null && enemyLayoutDiagnostic.error === null;
  const formationLayoutErrors = { ally: allyLayoutDiagnostic.error, enemy: enemyLayoutDiagnostic.error };
  const pageModeDiagnosticAvailable = typeof isSoloBattle === 'boolean';
  const requiredDecisionFields = [
    [matchSource, 'ended', 'GAME_CLIENT_MATCH_END_STATE_MISSING', 'match.ended'],
    [meSource, 'in_match', 'GAME_CLIENT_ACTOR_STATE_MISSING', 'me.in_match'],
    [meSource, 'alive', 'GAME_CLIENT_ACTOR_STATE_MISSING', 'me.alive']
  ];
  for (let fieldIndex = 0; fieldIndex < requiredDecisionFields.length; fieldIndex += 1) {
    const requiredField = requiredDecisionFields[fieldIndex];
    const source = requiredField[0];
    const field = requiredField[1];
    const code = requiredField[2];
    const path = requiredField[3];
    if (!Object.prototype.hasOwnProperty.call(source, field)) {
      fail(code, `${path} must be present because the frontend consumes it`);
    }
    requireBoolean(source[field], path);
  }
  if (includeSkillInventory && !safeClientStateIsArray(meSource.skills, 'me.skills')) {
    fail('GAME_CLIENT_SKILL_ARRAY_MISSING', 'me.skills must be an array');
  }
  const meUserId = nonEmpty(clientStateIdentityText(meSource.user_id, 'me.user_id'), 'me.user_id');
  const turnUserId = nonEmpty(clientStateIdentityText(turnSource.user_id, 'turn.user_id'), 'turn.user_id');
  const turnSide = nonEmpty(clientStateIdentityText(turnSource.side, 'turn.side'), 'turn.side');
  const turnKey = nonEmpty(clientStateIdentityText(turnSource.key, 'turn.key'), 'turn.key');
  if (!SIDES.has(turnSide)) fail('GAME_CLIENT_TURN_SIDE_INVALID', 'turn.side must be ally or enemy', { turnSide });

  const allyRaw = objectAt(teamsSource.ally, 'teams.ally');
  const enemyRaw = objectAt(teamsSource.enemy, 'teams.enemy');
  const allyPlayers = readOwnClientStateField(allyRaw, 'players_by_num', 'teams.ally.players_by_num');
  const enemyPlayers = readOwnClientStateField(enemyRaw, 'players_by_num', 'teams.enemy.players_by_num');
  const canCheckCurrentTurnRosterIdentity = meSource.in_match === true
    && meSource.user_id === pageUserId
    && turnSource.user_id === pageUserId
    && turnSide === myBattleSide
    && matchSource.ended === false;
  const ally = normalizeClientUnitMap(
    allyPlayers.value, 'ally',
    canCheckCurrentTurnRosterIdentity && turnSide === 'ally' ? turnKey : null
  );
  const enemy = normalizeClientUnitMap(
    enemyPlayers.value, 'enemy',
    canCheckCurrentTurnRosterIdentity && turnSide === 'enemy' ? turnKey : null
  );
  const skillInventory = includeSkillInventory
    ? readOwnArrayValues(meSource.skills, 'me.skills').map(normalizeSkill) : [];
  if (includeSkillInventory) {
    const ids = skillInventory.map(skill => skill.id);
    if (clientStateSetFromArray(ids).size !== ids.length) {
      fail('GAME_CLIENT_SKILL_DUPLICATE_ID', 'me.skills contains duplicate client skill IDs', { ids });
    }
  }

  const matchEnded = requireBoolean(matchSource.ended, 'match.ended');
  const isPartyMatch = ally.length > 1 || enemy.length > 1;
  const partyLeaderValue = viewerSource.is_party_leader;
  // Team leadership is an authorization fact, not a truthy UI hint. Only the
  // server's exact boolean true is positive evidence; all other encodings stay unknown.
  const isPartyLeader = booleanOrNull(partyLeaderValue);
  const partyLeadershipStatus = !isPartyMatch ? 'not_required_1v1'
    : isPartyLeader === true ? 'verified_match_leader'
      : isPartyLeader === false ? 'not_match_leader' : 'match_leader_status_unavailable';
  const partyLeaderEligible = !isPartyMatch || isPartyLeader === true;
  // The source page uses `turn.user_id === USER_ID`, not a string-normalized
  // comparison. Preserve the page-injected USER_ID type exactly.
  // R245 also requires the same response's `me.user_id` to identify the
  // page-injected account. Do not let a matching turn owner promote a
  // contradictory `me` identity into a submit-eligible normalized decision.
  // Keep the normalized ID for model metadata, but authenticate the current
  // viewer using the captured source value and the page pin with strict type
  // equality. A text-identical string/number pair is not one account binding.
  const meUserIdMatchesPageUserId = meSource.user_id === pageUserId;
  const isViewerTurnIdentity = meSource.in_match === true
    && meUserIdMatchesPageUserId
    && turnSource.user_id === pageUserId
    && turnSide === myBattleSide
    && matchEnded === false;
  // Resolve only the exact row named by this candidate own turn. A row's
  // explicit owner ID is an additional consistency check, not a fallback
  // identity source; absent/null/undefined remain unavailable.
  const currentTurnUnitRows = isViewerTurnIdentity
    ? (myBattleSide === 'ally' ? ally : enemy).filter(unit => unit.key === turnKey)
    : [];
  if (isViewerTurnIdentity && currentTurnUnitRows.length === 0) {
    fail('GAME_CLIENT_TURN_KEY_NOT_IN_TEAM_ROSTER', 'turn.key must identify a unit in the viewer side players_by_num roster', {
      turnKey, myBattleSide
    });
  }
  if (isViewerTurnIdentity && currentTurnUnitRows.length !== 1) {
    fail('GAME_CLIENT_TURN_KEY_AMBIGUOUS_IN_TEAM_ROSTER',
      'turn.key must resolve to exactly one viewer-side roster row before actor binding', {
        turnKey, myBattleSide, matchingRows: currentTurnUnitRows.length
      });
  }
  const currentTurnUnit = currentTurnUnitRows[0] || null;
  const currentTurnRowIdentity = currentTurnUnit
    ? R244_NORMALIZED_CURRENT_TURN_ROW_IDENTITIES.get(currentTurnUnit) || null : null;
  const currentTurnRowUserIdKnown = currentTurnRowIdentity !== null
    && currentTurnRowIdentity.present === true
    && currentTurnRowIdentity.value !== null
    && currentTurnRowIdentity.value !== undefined;
  const currentTurnRowUserIdMatchesPageUserId = currentTurnRowUserIdKnown
    ? currentTurnRowIdentity.value === pageUserId : null;
  const isViewerTurn = isViewerTurnIdentity
    && currentTurnRowUserIdMatchesPageUserId !== false;
  const autoPlayEnabled = booleanOrNull(matchSource.auto_play);
  // Personal character actions are limited to this account's fresh living turn.
  // Party leadership and can_toggle_auto belong to separate team-wide controls;
  // neither authorizes acting for another player nor gates the owner's own turn.
  const canSubmitServerRequest = isViewerTurn && meSource.alive === true;
  // Kept only as a diagnostic of the page's visible-control flag.
  const canUseTurn = viewerSource.can_act === true && isViewerTurn && meSource.alive === true;
  const opponentSide = myBattleSide === 'ally' ? 'enemy' : 'ally';
  const unitsBySide = { ally, enemy };
  const visibleSlotSets = {
    ally: clientStateSetFromArray(visibleSlots.ally),
    enemy: clientStateSetFromArray(visibleSlots.enemy)
  };
  // The frontend renders only layout slots. Roster entries outside the page's
  // layout constants are not clickable and therefore cannot be target choices.
  const visibleUnitsBySide = {
    ally: ally.filter(unit => visibleSlotSets.ally.has(unit.slot)),
    enemy: enemy.filter(unit => visibleSlotSets.enemy.has(unit.slot))
  };
  // Rule target pools are always the full state-response roster. Visible cards
  // remain a separate display diagnostic and cannot subtract legal targets.
  const ruleUnitsBySide = { ally, enemy };
  // openSkills() auto-selects the first living enemy from the full roster in
  // solo mode when no card has been selected. That fallback can target a roster
  // entry outside ENEMY_LAYOUT, so record it separately from clickable cards.
  const soloAutoSelectedEnemy = isSoloBattle === true
    ? unitsBySide[opponentSide].find(unit => unit.alive && unit.key)
    : null;
  if (isViewerTurn && currentTurnUnit && currentTurnUnit.alive !== Boolean(meSource.alive)) {
    fail('GAME_CLIENT_ACTOR_ALIVE_MISMATCH', 'me.alive must agree with the current turn unit alive state', {
      meAlive: meSource.alive, unitAlive: currentTurnUnit.alive, turnKey
    });
  }
  const targetPools = skillInventory.map(skill => {
    let ruleKeys = [];
    let visibleKeys = [];
    if (skill.targetType === 'enemy') {
      ruleKeys = ruleUnitsBySide[opponentSide].filter(unit => unit.alive).map(unit => unit.key);
      visibleKeys = visibleUnitsBySide[opponentSide].filter(unit => unit.alive).map(unit => unit.key);
    } else if (skill.targetType === 'ally_alive') {
      ruleKeys = ruleUnitsBySide[myBattleSide].filter(unit => unit.alive).map(unit => unit.key);
      visibleKeys = visibleUnitsBySide[myBattleSide].filter(unit => unit.alive).map(unit => unit.key);
    } else if (skill.targetType === 'ally_dead') {
      ruleKeys = ruleUnitsBySide[myBattleSide].filter(unit => !unit.alive).map(unit => unit.key);
      visibleKeys = visibleUnitsBySide[myBattleSide].filter(unit => !unit.alive).map(unit => unit.key);
    }
    // The native request path uses ruleDerivedTargetKeys. The visible-card
    // subset is retained solely to explain the client's rendered affordances.
    return {
      skillId: skill.id,
      skillName: skill.name,
      targetType: skill.targetType,
      ruleDerivedTargetKeys: ruleKeys,
      clientSelectableTargetKeys: visibleKeys,
      soloAutoSelectedDefaultTargetKey: skill.targetType === 'enemy' && soloAutoSelectedEnemy
        ? soloAutoSelectedEnemy.key : null,
      clientActionCandidateTargetKeys: ruleKeys
    };
  });

  // Reproduce only the client-side button-disable checks visible in the page.
  // These are candidate affordances, not server-authoritative legality.
  const uiTokens = clientStateNumber(meSource.tokens || 0, 'me.tokens');
  const uiAdvancedResource = clientStateNumber(meSource.advanced_resource || 0, 'me.advanced_resource');
  const uiAdvancedResourceMaxPreClamp = clientStateNumber(
    meSource.advanced_resource_max || 100, 'me.advanced_resource_max'
  );
  const uiAdvancedResourceMax = Math.max(1, uiAdvancedResourceMaxPreClamp);
  // These are viewer-level UI precheck inputs, not aliases for the per-unit
  // Native roster ledger. Preserve wire knownness and the exact frontend
  // fallback behavior on every affordance candidate that consumes them.
  const meResourceSourceFieldStates = Object.freeze({
    tokens: classifySourceFieldState(meSource, 'tokens'),
    advanced_resource: classifySourceFieldState(meSource, 'advanced_resource'),
    advanced_resource_max: classifySourceFieldState(meSource, 'advanced_resource_max'),
    advanced_resource_name: classifySourceFieldState(meSource, 'advanced_resource_name')
  });
  const viewerUiResponseBinding = Object.freeze({
    sourceEndpoint: 'pvp_battle_state.php',
    responseScope: 'same_normalized_response_object',
    matchId: matchIdentity.matchId,
    turnNo: matchSource.turn_no == null ? null
      : clientStateNumber(matchSource.turn_no, 'match.turn_no', { integer: true, min: 0 }),
    lastLogId: payloadSource.last_log_id == null ? null
      : clientStateNumber(payloadSource.last_log_id, 'last_log_id', { integer: true, min: 0 }),
    actorBindingStatus: isViewerTurn && currentTurnUnit
      ? 'verified_current_viewer_turn' : 'not_verified_current_viewer_turn',
    actorUnitKey: isViewerTurn && currentTurnUnit ? currentTurnUnit.key : null,
    actorSide: isViewerTurn && currentTurnUnit ? myBattleSide : null,
    rosterUserIdSourcePath: currentTurnRowIdentity?.sourcePath || null,
    rosterUserIdSourceState: currentTurnRowIdentity?.sourceState || 'not_observed',
    rosterUserIdMatchesPageUserId: currentTurnRowUserIdMatchesPageUserId
  });
  const uiResourceInputEvidence = Object.freeze({
    schema: 'veyra.current_viewer_ui_resource_precheck.r244.v1',
    responseBinding: viewerUiResponseBinding,
    tokenBalance: Object.freeze({
      sourcePath: 'me.tokens',
      sourceState: meResourceSourceFieldStates.tokens,
      value: uiTokens,
      fallbackApplied: !meSource.tokens,
      temporalScope: 'same_response_viewer_ui_precheck'
    }),
    advancedResource: Object.freeze({
      sourcePath: 'me.advanced_resource',
      sourceState: meResourceSourceFieldStates.advanced_resource,
      value: uiAdvancedResource,
      fallbackApplied: !meSource.advanced_resource,
      temporalScope: 'same_response_viewer_ui_precheck'
    }),
    advancedResourceMax: Object.freeze({
      sourcePath: 'me.advanced_resource_max',
      sourceState: meResourceSourceFieldStates.advanced_resource_max,
      value: uiAdvancedResourceMax,
      preClampValue: uiAdvancedResourceMaxPreClamp,
      fallbackApplied: !meSource.advanced_resource_max,
      minimumClampApplied: uiAdvancedResourceMaxPreClamp < 1,
      temporalScope: 'same_response_viewer_ui_precheck'
    })
  });
  const clientActionCandidates = [];
  for (let skillIndex = 0; skillIndex < skillInventory.length; skillIndex += 1) {
    const skill = skillInventory[skillIndex];
    if (!['enemy', 'self', 'ally_alive', 'ally_dead'].includes(skill.targetType)) continue;
    const isAttackPanel = skill.panel === 'skillsGrid';
    const actionBaseReasons = [];
    if (!canUseTurn) actionBaseReasons.push('client_turn_permission_blocked');
    if (autoPlayEnabled) actionBaseReasons.push('client_auto_play_blocks_manual_action');
    if (uiTokens < skill.tokenCost) actionBaseReasons.push('client_token_balance_below_skill_cost');
    if (isAttackPanel) {
      const gateResourceCost = asClientNumber(
        // The frontend stores this in data-resource-cost and later uses parseInt.
        skill.sourceFieldsPresent.resource_cost ? skill.resourceCost : 0,
        0, `me.skills.${skill.id}.resource_cost_for_button`, true
      ).value;
      if (skill.requiresFullResource && uiAdvancedResource < uiAdvancedResourceMax) {
        actionBaseReasons.push('client_requires_full_advanced_resource');
      }
      if (gateResourceCost > uiAdvancedResource) actionBaseReasons.push('client_advanced_resource_below_skill_cost');
    }
    const pool = targetPools.find(row => row.skillId === skill.id)?.clientActionCandidateTargetKeys || [];
    const targetRows = skill.targetType === 'self' ? [''] : pool;
    if (targetRows.length === 0) actionBaseReasons.push('client_target_pool_empty');
    for (let targetIndex = 0; targetIndex < targetRows.length; targetIndex += 1) {
      const targetKey = targetRows[targetIndex];
      const clientInputEvidence = {
        schema: uiResourceInputEvidence.schema,
        responseBinding: uiResourceInputEvidence.responseBinding,
        tokenBalance: uiResourceInputEvidence.tokenBalance
      };
      if (isAttackPanel) {
        clientInputEvidence.advancedResource = uiResourceInputEvidence.advancedResource;
        clientInputEvidence.advancedResourceMax = uiResourceInputEvidence.advancedResourceMax;
      }
      clientActionCandidates.push({
        skillId: skill.id,
        skillName: skill.name,
        targetType: skill.targetType,
        targetKey,
        targetSelectionRequired: skill.targetType !== 'self',
        targetSelectionPath: skill.targetType === 'self' ? 'self-empty-target'
          : 'rule-derived-full-roster-target; visible-card-affordance-is-diagnostic-only',
        clientButtonEnabledAfterTargetSelection: actionBaseReasons.length === 0,
        clientDisableReasons: actionBaseReasons.slice(),
        clientInputEvidence: Object.freeze(clientInputEvidence),
        evidenceScope: 'frontend optimistic checks only; not server legality'
      });
    }
  }

  const normalizedState = {
    sourceContract: {
      stateEndpoint: 'pvp_battle_state.php',
      actionEndpoint: {
        presenceSignal: 'observed_boolean_signal_only',
        evidenceRef: 'docs/evidence/current-client/manual-devtools-2026-12-08.json#inlineScriptSignals.battle_page.actionEndpoint',
        path: null,
        pathStatus: 'not_observed'
      },
      actionSubmission: {
        status: 'unverified',
        method: null,
        contentType: null,
        actionName: null,
        fields: null,
        csrf: 'not_retained',
        responseAcceptance: null,
        serverPermission: 'not_established',
        idempotency: 'not_established'
      },
      statePolling: { method: 'GET', queryFields: ['match_id', 'since_log_id', 'fresh'], responseFieldsConsumed: ['ok', 'match', 'viewer', 'me', 'turn', 'teams', 'last_log_id', 'new_logs'] },
      sourceKind: 'server-returned pvp_battle_state.php state contract for the controlled actor',
      serverLegality: 'current actor me.skills inventory is server-returned; canonical Engine rules derive only supported target/envelope semantics; server permission and action acceptance are not established by the accepted current-client evidence',
      targetPools: 'same-response teams roster is the input to canonical supported-target rules; target completeness is bounded by the implemented R423 target kinds'
    },
    match: {
      matchId: matchIdentity.matchId,
      matchIdentity,
      turnNo: matchSource.turn_no == null ? null : clientStateNumber(matchSource.turn_no, 'match.turn_no', { integer: true, min: 0 }),
      ended: matchEnded,
      winnerSide: clientStateText(matchSource.winner_side, 'match.winner_side'),
      autoPlayEnabled
    },
    viewer: {
      canAct: booleanOrNull(viewerSource.can_act),
      isSpectator: booleanOrNull(viewerSource.is_spectator),
      canToggleAuto: booleanOrNull(viewerSource.can_toggle_auto),
      isPartyLeader
    },
    me: {
      userId: meUserId,
      inMatch: meSource.in_match,
      alive: meSource.alive,
      tokens: meSource.tokens == null ? null : clientStateNumber(meSource.tokens, 'me.tokens', { min: 0 }),
      advancedResource: meSource.advanced_resource == null ? null : clientStateNumber(meSource.advanced_resource, 'me.advanced_resource', { min: 0 }),
      advancedResourceMax: meSource.advanced_resource_max == null ? null : clientStateNumber(meSource.advanced_resource_max, 'me.advanced_resource_max', { min: 0 }),
      advancedResourceName: clientStateText(meSource.advanced_resource_name, 'me.advanced_resource_name'),
      // These are viewer-scope UI source observations; the roster owns its
      // separately typed per-unit ledger used by Native mechanics.
      sourceFieldStates: meResourceSourceFieldStates,
      skills: skillInventory
    },
    turn: { userId: turnUserId, side: turnSide, key: turnKey },
    teams: { ally, enemy },
    formationSlots: visibleSlots,
    formationLayoutAvailable,
    formationLayoutErrors,
    pageModeDiagnosticAvailable,
    visibleUnitsBySide,
    ruleUnitsBySide,
    soloAutoSelectedEnemyTargetKey: soloAutoSelectedEnemy ? soloAutoSelectedEnemy.key : null,
    decision: {
      myBattleSide,
      opponentSide,
      isViewerTurn,
      pageUserId: String(pageUserId),
      pageUserIdType: typeof pageUserId,
      turnUserIdType: typeof turnSource.user_id,
      userIdStrictlyMatches: turnSource.user_id === pageUserId,
      meUserIdMatchesPageUserId,
      canUseTurn,
      isPartyMatch,
      isPartyLeader,
      partyLeadershipStatus,
      partyLeaderEligible,
      canSubmitServerRequest,
      requestBlockReason: matchEnded === true ? 'match_ended'
        : meSource.in_match === false ? 'viewer_not_in_match'
          : !meUserIdMatchesPageUserId ? 'account_identity_mismatch'
            : meSource.alive === false ? 'viewer_not_alive'
              : turnSource.user_id !== pageUserId ? 'not_viewer_user_turn_strict_identity'
                : turnSide !== myBattleSide ? 'turn_side_mismatch'
                  : currentTurnRowUserIdMatchesPageUserId === false
                    ? 'turn_roster_user_id_mismatch' : null,
      currentTurnRowUserId: {
        sourcePath: currentTurnRowIdentity?.sourcePath || null,
        sourceState: currentTurnRowIdentity?.sourceState || 'not_observed',
        matchesPageUserId: currentTurnRowUserIdMatchesPageUserId
      },
      requestBlockMessage: !meUserIdMatchesPageUserId
        ? 'The account identity in this state response does not match the page account. No action will be submitted.'
        : !canSubmitServerRequest
          ? 'VEYRA cannot verify the current actor eligibility state. No action will be submitted.' : null,
      // Page-control and autoplay flags are diagnostics; leadership is not
      // required to act on the owner's own fresh turn.
      canSubmitManualAction: canUseTurn && autoPlayEnabled === false,
      // Match the page's own optimistic checks; these do not replace server validation.
      clientActionChecks: {
        turnPermission: canUseTurn,
        autoPlayDisabled: autoPlayEnabled === false,
        tokenBalance: meSource.tokens == null ? null : clientStateNumber(meSource.tokens, 'me.tokens', { min: 0 }),
        advancedResource: meSource.advanced_resource == null ? null : clientStateNumber(meSource.advanced_resource, 'me.advanced_resource', { min: 0 }),
        advancedResourceMax: meSource.advanced_resource_max == null ? null : clientStateNumber(meSource.advanced_resource_max, 'me.advanced_resource_max', { min: 0 }),
        sourceFieldStates: meResourceSourceFieldStates,
        uiFallbackApplied: {
          tokenBalance: uiResourceInputEvidence.tokenBalance.fallbackApplied,
          advancedResource: uiResourceInputEvidence.advancedResource.fallbackApplied,
          advancedResourceMax: uiResourceInputEvidence.advancedResourceMax.fallbackApplied
        }
      }
    },
    ruleDerivedTargetPools: targetPools,
    clientSelectableTargetPools: targetPools,
    clientActionCandidates,
    stream: {
      lastLogId: payloadSource.last_log_id == null ? null : clientStateNumber(payloadSource.last_log_id, 'last_log_id', { integer: true, min: 0 }),
      newLogsCount: safeClientStateIsArray(payloadSource.new_logs, 'battleState.new_logs')
        ? readOwnClientStateField(payloadSource.new_logs, 'length', 'new_logs.length').value : null
    }
  };

  const canBindR244Response = normalizedState.decision.canSubmitServerRequest === true
    && typeof normalizedState.turn.key === 'string'
    && ['ally', 'enemy'].includes(normalizedState.turn.side)
    && Number.isSafeInteger(normalizedState.match.matchId)
    && Number.isSafeInteger(normalizedState.match.turnNo)
    && Number.isSafeInteger(normalizedState.stream.lastLogId);
  if (canBindR244Response) {
    // Exact-response identity is a trust boundary for both public roster
    // observations and the optional private skill-inventory capability.
    SourceResponseIdentity.bindNormalizedR244State(normalizedState, payload);
    const currentTurnRows = normalizedState.teams[normalizedState.turn.side]
      .filter(unit => unit.key === normalizedState.turn.key);
    if (currentTurnRows.length === 1) {
      const currentTurnUnit = currentTurnRows[0];
      R244_NORMALIZED_CURRENT_VIEWER_BINDINGS.set(normalizedState, Object.freeze({
        source: 'r244_same_response_turn_binding',
        currentViewerTurnVerified: true,
        matchId: normalizedState.match.matchId,
        turnNo: normalizedState.match.turnNo,
        lastLogId: normalizedState.stream.lastLogId,
        unitKey: normalizedState.turn.key,
        side: normalizedState.turn.side,
        actorId: 'game-client:' + normalizedState.turn.side + ':'
          + encodeURIComponent(currentTurnUnit.slot)
      }));
    }
    const effectActors = ['ally', 'enemy'].flatMap(side =>
      normalizedState.teams[side].map(unit => ({
        actorSide: unit.side,
        actorSlot: unit.slot,
        actorUnitKey: unit.key,
        effectsFieldPresent: unit.effectsFieldPresent,
        effectsFieldState: unit.effectsFieldState,
        effects: unit.effects,
        effectMemberFieldObservations: unit.effectMemberFieldObservations
      })));
    R244_NORMALIZED_EFFECT_MEMBER_OBSERVATIONS.set(normalizedState,
      freezeNormalizedSnapshot({
        schemaVersion: '1.0.0',
        source: 'r244_normalized_roster_effect_members',
        sourceEndpoint: 'pvp_battle_state.php',
        sourcePath: 'teams.*.players_by_num.*.effects',
        temporalScope: 'current_same_response_roster_display_only',
        matchId: normalizedState.match.matchId,
        turnNo: normalizedState.match.turnNo,
        lastLogId: normalizedState.stream.lastLogId,
        actors: effectActors
      }));
    if (includeSkillInventory === true && meSnapshot.reads.skills?.present === true) {
      R244_NORMALIZED_SKILL_INVENTORY_OBSERVATIONS.set(normalizedState, Object.freeze({
        schemaVersion: '1.0.0',
        source: 'r244_normalized_me_skills',
        sourceEndpoint: 'pvp_battle_state.php',
        sourcePath: 'me.skills',
        temporalScope: 'current_same_response_actor_inventory',
        matchId: normalizedState.match.matchId,
        turnNo: normalizedState.match.turnNo,
        lastLogId: normalizedState.stream.lastLogId,
        actorUnitKey: normalizedState.turn.key,
        actorSide: normalizedState.turn.side,
        pageUserId: normalizedState.me.userId,
        sourceFieldState: skillInventory.length === 0 ? 'empty_array' : 'nonempty_array',
        skills: freezeNormalizedSnapshot(skillInventory)
      }));
    }
  }
  return normalizedState;
}

/**
 * Makes the exact state payload part of the R233/R243 decision context and
 * requires explicit actor/account/page-USER_ID/battle-key mappings. Page
 * formation layouts are optional display diagnostics; the complete server
 * teams roster is used for rule-derived target enumeration. The page exposes
 * `me.skills` only for the current viewer; private opponent skill inventories
 * and future branch inventories are not available from this endpoint.
 */
function createGameClientRuntimeSkillInventoryProvider({
  stateContextKey = 'gameClientState',
  normalizedStateContextKey = 'gameClientNormalizedState',
  actorIdContextKey = 'gameClientActorId',
  actorUserIdContextKey = 'gameClientActorUserId',
  actorBattleKeyContextKey = 'gameClientActorBattleKey',
  sideContextKey = 'gameClientBattleSide',
  pageUserIdContextKey = 'gameClientPageUserId',
  allyLayoutContextKey = 'gameClientAllyLayout',
  enemyLayoutContextKey = 'gameClientEnemyLayout',
  isSoloBattleContextKey = 'gameClientIsSoloBattle'
} = {}) {
  const contextKeyEntries = Object.entries({
    stateContextKey, normalizedStateContextKey, actorIdContextKey, actorUserIdContextKey,
    actorBattleKeyContextKey, sideContextKey, pageUserIdContextKey,
    allyLayoutContextKey, enemyLayoutContextKey, isSoloBattleContextKey
  });
  for (let entryIndex = 0; entryIndex < contextKeyEntries.length; entryIndex += 1) {
    const [name, key] = contextKeyEntries[entryIndex];
    if (typeof key !== 'string' || !key.trim()) throw new TypeError(`${name} must be a nonempty context key`);
  }
  return function gameClientRuntimeSkillInventoryProvider({ actorId, context = {} }) {
    const payload = context[stateContextKey];
    const normalizedSnapshot = context[normalizedStateContextKey];
    const side = context[sideContextKey];
    const pageUserId = context[pageUserIdContextKey];
    const allyLayout = context[allyLayoutContextKey];
    const enemyLayout = context[enemyLayoutContextKey];
    const isSoloBattle = context[isSoloBattleContextKey];
    const mappedActorId = context[actorIdContextKey];
    const mappedUserId = context[actorUserIdContextKey];
    const mappedBattleKey = context[actorBattleKeyContextKey];
    if (String(mappedActorId ?? '') !== String(actorId)) {
      fail('GAME_CLIENT_ACTOR_MAPPING_MISMATCH', 'explicit client actor ID mapping does not match native actorId', {
        nativeActorId: String(actorId), mappedActorId: mappedActorId == null ? null : String(mappedActorId)
      });
    }
    if (!normalizedSnapshot && (!payload || typeof payload !== 'object' || Array.isArray(payload))) {
      fail('GAME_CLIENT_R244_NORMALIZED_STATE_MISSING',
        'the R244 runtime inventory requires the pre-callback normalized state or its raw response fallback');
    }
    const normalized = normalizedSnapshot || normalizeGameClientBattleState(payload, {
      myBattleSide: side, pageUserId, allyLayout, enemyLayout, isSoloBattle
    });
    let inventoryObservation = null;
    if (normalizedSnapshot) {
      const viewerBinding = readNormalizedR244CurrentViewerBinding(normalizedSnapshot);
      inventoryObservation = readNormalizedR244SkillInventoryObservation(normalizedSnapshot);
      const expectedInventoryState = Array.isArray(inventoryObservation?.skills)
        ? (inventoryObservation.skills.length === 0 ? 'empty_array' : 'nonempty_array') : null;
      if (!viewerBinding || viewerBinding.currentViewerTurnVerified !== true
          || !inventoryObservation || !Object.isFrozen(inventoryObservation)
          || !Object.isFrozen(inventoryObservation.skills)
          || inventoryObservation.schemaVersion !== '1.0.0'
          || inventoryObservation.source !== 'r244_normalized_me_skills'
          || inventoryObservation.sourceEndpoint !== 'pvp_battle_state.php'
          || inventoryObservation.sourcePath !== 'me.skills'
          || inventoryObservation.temporalScope !== 'current_same_response_actor_inventory'
          || inventoryObservation.matchId !== normalized.match.matchId
          || inventoryObservation.turnNo !== normalized.match.turnNo
          || inventoryObservation.lastLogId !== normalized.stream.lastLogId
          || inventoryObservation.actorUnitKey !== normalized.turn.key
          || inventoryObservation.actorSide !== normalized.turn.side
          || inventoryObservation.pageUserId !== normalized.me.userId
          || inventoryObservation.sourceFieldState !== expectedInventoryState
          || viewerBinding.matchId !== normalized.match.matchId
          || viewerBinding.turnNo !== normalized.match.turnNo
          || viewerBinding.lastLogId !== normalized.stream.lastLogId
          || viewerBinding.unitKey !== normalized.turn.key
          || viewerBinding.side !== normalized.turn.side
          || viewerBinding.actorId !== String(actorId)) {
        fail('GAME_CLIENT_R244_NORMALIZED_STATE_BINDING_INVALID',
          'the pre-callback normalized state lacks the exact current-viewer and skill-inventory capabilities');
      }
    }
    if (String(pageUserId) !== normalized.me.userId
        || normalized.decision.pageUserIdType !== typeof pageUserId
        || normalized.decision.userIdStrictlyMatches !== true
        || normalized.decision.meUserIdMatchesPageUserId !== true) {
      fail('GAME_CLIENT_PAGE_USER_ID_MISMATCH', 'page-injected USER_ID and me.user_id must identify the same account even though turn.user_id comparison preserves strict JavaScript types', {
        pageUserId: String(pageUserId), meUserId: normalized.me.userId
      });
    }
    if (normalized.decision.isViewerTurn !== true || normalized.decision.canSubmitServerRequest !== true
        || normalized.me.alive !== true) {
      fail('GAME_CLIENT_VIEWER_NOT_CURRENT_ALIVE_ACTOR', 'server-returned me.skills can only be bound to the living current account turn owner', {
        decision: normalized.decision, alive: normalized.me.alive
      });
    }
    if (String(mappedUserId ?? '') !== normalized.me.userId) {
      fail('GAME_CLIENT_USER_MAPPING_MISMATCH', 'explicit client account-user mapping does not match me.user_id', {
        mappedUserId: mappedUserId == null ? null : String(mappedUserId), meUserId: normalized.me.userId
      });
    }
    if (String(mappedBattleKey ?? '') !== normalized.turn.key || String(side ?? '') !== normalized.turn.side) {
      fail('GAME_CLIENT_BATTLE_KEY_MAPPING_MISMATCH', 'explicit client battle-key/side mapping does not match the same-response current actor', {
        mappedBattleKey: mappedBattleKey == null ? null : String(mappedBattleKey),
        turnKey: normalized.turn.key
      });
    }
    const skillRows = inventoryObservation ? inventoryObservation.skills : normalized.me.skills;
    const skillNames = skillRows.map(skill => skill && typeof skill.name === 'string' ? skill.name : null);
    if (skillNames.some(name => !name || !name.trim())
        || clientStateSetFromArray(skillNames).size !== skillNames.length) {
      fail('GAME_CLIENT_SKILL_NAME_MAPPING_AMBIGUOUS',
        'duplicate or malformed display names cannot be projected into the native name-only inventory contract',
        { skillNames });
    }
    return {
      complete: true,
      evidence: 'server-returned pvp_battle_state.php me.skills from the normalizer-issued pre-callback R244 inventory observation for the exact living current account turn owner; current-viewer skill IDs/descriptors are same-response observations used for canonical Engine action construction only; this inventory read does not establish an action request or pvp_battle_action.php acceptance',
      skillNames
    };
  };
}


/**
 * Build an R245 Engine input from one normalized R244 state response.
 *
 * Native IDs are Engine-local structural IDs derived from the source roster's
 * side and slot, not page account IDs. Their page battle-key mapping is exact,
 * one-to-one, and the actor is selected only by the same-response turn.key
 * after R244's current-account/side/life guards pass. Party leadership remains
 * a separate team-control diagnostic, not an own-turn action prerequisite.
 *
 * Only R244-normalized observations are copied. Missing values stay absent
 * (or null when the raw source explicitly supplied null); the class field uses
 * the same existing R245 precedence (advanced_class_name, otherwise role).
 * No token maximum or combat profile is invented.
 */
function buildGameClientNativeEngineInput({
  payload, pageUserId, myBattleSide, allyLayout, enemyLayout, isSoloBattle,
  normalizedState: suppliedNormalizedState = null
} = {}) {
  let normalized;
  let normalizedViewerBinding = null;
  if (suppliedNormalizedState !== null) {
    // The browser transport may pass its exact, frozen pre-callback R244 state
    // into this builder. Accept it only when the opaque response identity proves
    // that it was normalized from this exact payload object and the private
    // normalizer-owned current-viewer binding still matches this turn.
    if (suppliedNormalizedState === null || typeof suppliedNormalizedState !== 'object'
        || Array.isArray(suppliedNormalizedState)
        || !R244_FROZEN_NORMALIZED_STATES.has(suppliedNormalizedState)
        || !SourceResponseIdentity.isRegisteredPreCallbackNormalizedR244State(suppliedNormalizedState, payload)) {
      fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_SOURCE_RESPONSE_IDENTITY_MISMATCH',
        'pre-callback R244 state must be the exact snapshot first registered by transport for this source response');
    }
    normalizedViewerBinding = readNormalizedR244CurrentViewerBinding(suppliedNormalizedState);
    const expectedViewerId = clientStateIdentityText(pageUserId, 'pageUserId');
    if (!normalizedViewerBinding
        || normalizedViewerBinding.currentViewerTurnVerified !== true
        || normalizedViewerBinding.side !== myBattleSide
        || normalizedViewerBinding.unitKey !== suppliedNormalizedState.turn?.key
        || suppliedNormalizedState.turn?.side !== myBattleSide
        || suppliedNormalizedState.me?.userId !== expectedViewerId
        || suppliedNormalizedState.decision?.canSubmitServerRequest !== true
        || suppliedNormalizedState.me?.alive !== true) {
      fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_PRECALLBACK_BINDING_MISMATCH',
        'pre-callback R244 state does not authorize this exact viewer and turn');
    }
    normalized = suppliedNormalizedState;
  } else {
    // Preserve the direct/offline adapter seam. Production transport callers
    // pass the pre-callback state above so this path never re-reads a mutable
    // page payload after its callback has started.
    normalized = normalizeGameClientBattleState(payload, {
      pageUserId, myBattleSide, allyLayout, enemyLayout, isSoloBattle
    });
  }
  const currentViewerBinding = normalizedViewerBinding
    || readNormalizedR244CurrentViewerBinding(normalized);
  const sourceResponseIdentity =
    SourceResponseIdentity.getNormalizedR244SourceResponseIdentity(normalized);
  const nativeProfileResponseBindingReady = Boolean(
    sourceResponseIdentity
      && currentViewerBinding
      && currentViewerBinding.currentViewerTurnVerified === true
      && currentViewerBinding.matchId === normalized.match.matchId
      && currentViewerBinding.turnNo === normalized.match.turnNo
      && currentViewerBinding.lastLogId === normalized.stream.lastLogId
      && currentViewerBinding.unitKey === normalized.turn.key
      && currentViewerBinding.side === normalized.turn.side
      && typeof currentViewerBinding.actorId === 'string'
      && currentViewerBinding.actorId.length > 0
  );
  if (normalized.decision.canSubmitServerRequest !== true || normalized.me.alive !== true) {
    fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_NOT_CURRENT_ACTOR',
      'native Engine roster bridge requires the same-response living current viewer actor');
  }

  const roster = [];
  const nativeIdToBattleKey = Object.create(null);
  const nativeIdByBattleKey = new Map();
  const observedFields = [
    ['hp', 'hp', 'hp'],
    ['hp_max', 'hpMax', 'maxHP'],
    ['shield', 'shield', 'shield'],
    ['tokens', 'tokens', 'tokens'],
    ['tokens_max', 'tokensMax', 'tokensMax'],
    ['advanced_resource', 'advancedResource', 'resource'],
    ['advanced_resource_max', 'advancedResourceMax', 'resourceMax'],
    ['advanced_resource_name', 'advancedResourceName', 'advancedResourceName'],
    ['advanced_class_name', 'advancedClassName', 'advancedClassName'],
    ['role', 'role', 'role']
  ];

  const teamSides = ['ally', 'enemy'];
  for (let sideIndex = 0; sideIndex < teamSides.length; sideIndex += 1) {
    const side = teamSides[sideIndex];
    const normalizedRows = normalized.teams[side];
    if (!Array.isArray(normalizedRows)) {
      fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_ROSTER_INVALID', 'normalized ' + side + ' roster must be an array');
    }
    for (let unitIndex = 0; unitIndex < normalizedRows.length; unitIndex += 1) {
      const unit = normalizedRows[unitIndex];
      const battleKey = nonEmpty(unit.key, side + ' battle key');
      if (nativeIdByBattleKey.has(battleKey)) {
        fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_BATTLE_KEY_DUPLICATE',
          'same-response battle keys must be unique across both teams');
      }
      const slot = nonEmpty(unit.slot, side + ' roster slot');
      const nativeId = 'game-client:' + side + ':' + encodeURIComponent(slot);
      if (Object.prototype.hasOwnProperty.call(nativeIdToBattleKey, nativeId)) {
        fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_NATIVE_ID_DUPLICATE',
          'generated Engine-local IDs must be unique across the complete roster');
      }

      const poisonTurnsSource = readNormalizedR244StatusFieldSnapshot(unit, 'poisonTurns');
      const poisonedSource = readNormalizedR244StatusFieldSnapshot(unit, 'poisoned');
      const bleedStacksSource = readNormalizedR244StatusFieldSnapshot(unit, 'bleedStacks');
      const bleedTurnsSource = readNormalizedR244StatusFieldSnapshot(unit, 'bleedTurns');
      // Reuse the exact descriptor/value snapshots captured during R244
      // normalization. Do not reflect either optional Revive field a second
      // time: a changing Proxy descriptor could otherwise split the private
      // source-state proof from the value copied into the Native roster.
      const reviveShieldAmountSource = readNormalizedR244StatusFieldSnapshot(unit, 'reviveShieldAmount');
      const reviveShieldTurnsSource = readNormalizedR244StatusFieldSnapshot(unit, 'reviveShieldTurns');
      const frostfireEffectsSource = readNormalizedR244StatusFieldSnapshot(unit, 'frostfireEffects');
      const mechanicStateFields = [
        'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'
      ];
      const mechanicStateSources = Object.create(null);
      for (let stateIndex = 0; stateIndex < mechanicStateFields.length; stateIndex += 1) {
        const field = mechanicStateFields[stateIndex];
        mechanicStateSources[field] = readNormalizedR244StatusFieldSnapshot(unit, field);
      }
      const tauntStateFields = ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'];
      const tauntStateSources = Object.create(null);
      for (let stateIndex = 0; stateIndex < tauntStateFields.length; stateIndex += 1) {
        const field = tauntStateFields[stateIndex];
        tauntStateSources[field] = readNormalizedR244StatusFieldSnapshot(unit, field);
      }
      // role is outside this row's consumed source set when the
      // advanced class supplies the class label. In that case, do not inspect
      // its descriptor or value as diagnostic metadata either.
      const roleIsNotConsumed = unit.advancedClassName != null
        && String(unit.advancedClassName).trim() !== '';
      const unitObservedFields = [];
      for (let observedIndex = 0; observedIndex < observedFields.length; observedIndex += 1) {
        const observedField = observedFields[observedIndex];
        if (roleIsNotConsumed && observedField[0] === 'role') continue;
        unitObservedFields[unitObservedFields.length] = observedField;
      }
      const sourceFieldStates = Object.create(null);
      for (let observedIndex = 0; observedIndex < unitObservedFields.length; observedIndex += 1) {
        const observedField = unitObservedFields[observedIndex];
        const rawField = observedField[0];
        const state = readNormalizedR244NativeEngineSourceFieldState(unit, rawField);
        if (state === 'uninspectable' || state === 'not_consumed') {
          fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_SOURCE_SNAPSHOT_MISSING',
            'native source field has no matching R244 descriptor snapshot', {
              field: rawField, slot, side
            });
        }
        sourceFieldStates[rawField] = state;
      }
      sourceFieldStates.poisonTurns = poisonTurnsSource.state;
      sourceFieldStates.poisoned = poisonedSource.state;
      sourceFieldStates.bleedStacks = bleedStacksSource.state;
      sourceFieldStates.bleedTurns = bleedTurnsSource.state;
      sourceFieldStates.reviveShieldAmount = reviveShieldAmountSource.state;
      sourceFieldStates.reviveShieldTurns = reviveShieldTurnsSource.state;
      for (let stateIndex = 0; stateIndex < mechanicStateFields.length; stateIndex += 1) {
        const field = mechanicStateFields[stateIndex];
        sourceFieldStates[field] = mechanicStateSources[field].state;
      }
      for (let stateIndex = 0; stateIndex < tauntStateFields.length; stateIndex += 1) {
        const field = tauntStateFields[stateIndex];
        sourceFieldStates[field] = tauntStateSources[field].state;
      }
      sourceFieldStates.alive = unit.aliveSourceState;
      const isCurrentViewerActor = side === normalized.turn.side && battleKey === normalized.turn.key;
      const applicableCombatProfileFields = [];
      for (let profileIndex = 0; profileIndex < NATIVE_COMBAT_PROFILE_FIELDS.length; profileIndex += 1) {
        const spec = NATIVE_COMBAT_PROFILE_FIELDS[profileIndex];
        if (spec.role === 'actor' && !isCurrentViewerActor) continue;
        applicableCombatProfileFields.push({
          spec,
          snapshot: readNormalizedR244CombatProfileFieldSnapshot(unit, spec.sourceField)
        });
      }
      const nativeUnit = {
        id: nativeId,
        side,
        alive: unit.alive,
        // Each R244 row comes from an explicit own entry in players_by_num:
        // this bridge emits real combatants, not empty initiative positions.
        // Keep the vacancy disposition explicit for Native consumers without
        // pretending the page supplied a separate slotVacant source field.
        slotVacant: false,
        // The Engine's effects array is its simulator-owned modifier/clock ledger.
        // Client roster effects remain in the normalized observation projection;
        // their ownership and expiry semantics are not mapped into this contract.
        effects: [],
        sourceFieldStates,
        // Frostfire ledger knownness is separate from the strict Stun/Burn
        // sourceFieldStates contract consumed by NativeTransition.
        frostfireEffectsFieldState: frostfireEffectsSource.state,
        effectsFieldPresent: unit.effectsFieldPresent === true,
        effectsFieldState: unit.effectsFieldState || 'unknown'
      };
      const numericSlot = /^[1-9]\d*$/.test(slot) ? Number(slot) : NaN;
      if (!Number.isSafeInteger(numericSlot) || numericSlot < 1 || numericSlot > 5) {
        fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_SLOT_INVALID',
          'native Engine roster slots must be canonical decimal positions from 1 through 5');
      }
      nativeUnit.position = numericSlot;

      for (let observedIndex = 0; observedIndex < unitObservedFields.length; observedIndex += 1) {
        const observedField = unitObservedFields[observedIndex];
        const rawField = observedField[0];
        const normalizedField = observedField[1];
        const nativeField = observedField[2];
        const state = sourceFieldStates[rawField];
        if (state === 'absent') continue;
        if (state === 'null') nativeUnit[nativeField] = null;
        else if (state === 'undefined') nativeUnit[nativeField] = undefined;
        else nativeUnit[nativeField] = unit[normalizedField];
      }
      // Preserve exact own data values (including malformed/null values) so
      // the shared Poison reader can validate them. Accessors/inherited fields
      // are represented only in sourceFieldStates and are never invoked.
      if (poisonTurnsSource.hasOwnDataValue) nativeUnit.poisonTurns = poisonTurnsSource.value;
      if (poisonedSource.hasOwnDataValue) nativeUnit.poisoned = poisonedSource.value;
      if (bleedStacksSource.hasOwnDataValue) nativeUnit.bleedStacks = bleedStacksSource.value;
      if (bleedTurnsSource.hasOwnDataValue) nativeUnit.bleedTurns = bleedTurnsSource.value;
      // Preserve exact own-data Revive shield observations for the native
      // catalog. Missing, inherited and accessor-backed fields remain absent
      // on the Engine roster and retain their source-field state separately.
      if (reviveShieldAmountSource.hasOwnDataValue) {
        nativeUnit.reviveShieldAmount = reviveShieldAmountSource.value;
      }
      if (reviveShieldTurnsSource.hasOwnDataValue) {
        nativeUnit.reviveShieldTurns = reviveShieldTurnsSource.value;
      }
      for (let stateIndex = 0; stateIndex < mechanicStateFields.length; stateIndex += 1) {
        const field = mechanicStateFields[stateIndex];
        const snapshot = mechanicStateSources[field];
        if (snapshot.hasOwnDataValue) nativeUnit[field] = snapshot.value;
      }
      // Taunt's clock, fresh-owner-end latch and source are one Engine state.
      // A partial or malformed page projection must not be completed with the
      // Engine's per-field defaults; retain its exact sourceFieldStates above,
      // but copy the tuple only when all three own-data values form a valid state.
      const tauntTurns = tauntStateSources.tauntTurnsRemaining.value;
      const tauntSkip = tauntStateSources.tauntSkipNextOwnerEnd.value;
      const tauntSource = tauntStateSources.tauntSource.value;
      let tauntTupleComplete = true;
      for (let stateIndex = 0; stateIndex < tauntStateFields.length; stateIndex += 1) {
        const field = tauntStateFields[stateIndex];
        if (tauntStateSources[field].hasOwnDataValue !== true) {
          tauntTupleComplete = false;
          break;
        }
      }
      const tauntTupleValid = tauntTupleComplete
        && Number.isSafeInteger(tauntTurns) && tauntTurns >= 0 && tauntTurns <= 2
        && typeof tauntSkip === 'boolean'
        && (tauntTurns === 0
          ? tauntSkip === false && tauntSource === null
          : NATIVE_TAUNT_SOURCES.has(tauntSource));
      if (tauntTupleValid) {
        nativeUnit.tauntTurnsRemaining = tauntTurns;
        nativeUnit.tauntSkipNextOwnerEnd = tauntSkip;
        nativeUnit.tauntSource = tauntSource;
      }

      const combatProfileFieldEvidence = [];
      let combatProfileComplete = true;
      for (let profileIndex = 0; profileIndex < applicableCombatProfileFields.length; profileIndex += 1) {
        const { spec, snapshot } = applicableCombatProfileFields[profileIndex];
        const state = snapshot.state;
        sourceFieldStates[spec.sourceField] = state;
        if (snapshot.hasOwnDataValue) nativeUnit[spec.nativeField] = snapshot.value;
        const numericKnown = state === 'number_zero' || state === 'number_positive';
        if (!numericKnown) combatProfileComplete = false;
        combatProfileFieldEvidence.push({
          engineField: spec.nativeField,
          sourceField: spec.sourceField,
          sourcePath: 'teams.' + side + '.players_by_num.' + slot + '.' + spec.sourceField,
          state
        });
      }
      if (isCurrentViewerActor) {
        const maxHpScaleSnapshot = readNormalizedR244MaxHpScaleSnapshot(unit);
        nativeUnit.currentCombatProfile = {
          schema: 'veyra.current_viewer_combat_profile.r244.v1',
          source: 'pvp_battle_state.php',
          temporalScope: 'current_same_response_roster_snapshot',
          profileStage: 'current_effective_combat_channels',
          matchId: normalized.match.matchId,
          turnNo: normalized.match.turnNo,
          lastLogId: normalized.stream.lastLogId,
          actorUnitKey: battleKey,
          actorSide: side,
          status: combatProfileComplete ? 'complete' : 'incomplete',
          combatStatChannelsComplete: combatProfileComplete,
          fields: combatProfileFieldEvidence
        };
        const profileChannelSnapshots = [];
        for (let profileIndex = 0; profileIndex < applicableCombatProfileFields.length; profileIndex += 1) {
          const { spec, snapshot } = applicableCombatProfileFields[profileIndex];
          const channel = {
            engineField: spec.nativeField,
            sourceField: spec.sourceField,
            state: snapshot.state
          };
          // number_zero/number_positive are emitted only by the R244 strict
          // finite-number classifier. Pin these primitive values to the
          // response token; malformed object/function values remain knownness.
          if ((snapshot.state === 'number_zero' || snapshot.state === 'number_positive')
              && snapshot.hasOwnDataValue === true
              && typeof snapshot.value === 'number' && snapshot.value >= 0) {
            channel.value = snapshot.value;
          }
          profileChannelSnapshots[profileChannelSnapshots.length] = Object.freeze(channel);
        }
        Object.freeze(profileChannelSnapshots);
        const effectStateFieldSnapshots = [];
        for (let statusIndex = 0; statusIndex < NATIVE_STATUS_SOURCE_FIELDS.length; statusIndex += 1) {
          const sourceField = NATIVE_STATUS_SOURCE_FIELDS[statusIndex];
          const snapshot = readNormalizedR244StatusFieldSnapshot(unit, sourceField);
          const fieldSnapshot = {
            engineField: sourceField,
            sourceField,
            sourcePath: 'teams.' + side + '.players_by_num.' + slot + '.' + sourceField,
            state: snapshot.state,
            hasOwnDataValue: snapshot.hasOwnDataValue === true
          };
          // Status fields are scalar source observations. Keep only primitives
          // inside this opaque receipt; object/function values remain malformed.
          if (snapshot.hasOwnDataValue === true
              && (snapshot.value === null || ['undefined', 'boolean', 'number', 'string'].includes(typeof snapshot.value))) {
            fieldSnapshot.value = snapshot.value;
          }
          effectStateFieldSnapshots.push(Object.freeze(fieldSnapshot));
        }
        Object.freeze(effectStateFieldSnapshots);
        const ownerPrivateEffectStateSnapshot = Object.freeze({
          schema: 'veyra.current_viewer_effect_state.r244.v1',
          source: 'pvp_battle_state.php',
          temporalScope: 'current_same_response_roster_snapshot',
          matchId: normalized.match.matchId,
          turnNo: normalized.match.turnNo,
          lastLogId: normalized.stream.lastLogId,
          actorUnitKey: battleKey,
          actorSide: side,
          position: numericSlot,
          fields: effectStateFieldSnapshots
        });
        if (nativeProfileResponseBindingReady
            && currentViewerBinding.unitKey === battleKey
            && currentViewerBinding.side === side
            && currentViewerBinding.actorId === nativeId
            && currentViewerBinding.matchId === nativeUnit.currentCombatProfile.matchId
            && currentViewerBinding.turnNo === nativeUnit.currentCombatProfile.turnNo
            && currentViewerBinding.lastLogId === nativeUnit.currentCombatProfile.lastLogId) {
          R244_NATIVE_CURRENT_VIEWER_PROFILE_BINDINGS.set(nativeUnit, Object.freeze({
            sourceResponseIdentity,
            profile: nativeUnit.currentCombatProfile,
            profileChannelSnapshots,
            maxHpScaleSnapshot,
            ownerPrivateEffectStateSnapshot,
            actorId: nativeId,
            actorUnitKey: battleKey,
            actorSide: side,
            viewerUserId: normalized.me.userId,
            pageUserId: normalized.decision.pageUserId,
            pageUserIdType: normalized.decision.pageUserIdType,
            position: numericSlot,
            matchId: normalized.match.matchId,
            turnNo: normalized.match.turnNo,
            lastLogId: normalized.stream.lastLogId
          }));
        }
      }

      // Match R245's established page-class comparison exactly. Do not use
      // any other page label or an inferred profile as class evidence.
      const className = unit.advancedClassName != null && String(unit.advancedClassName).trim() !== ''
        ? String(unit.advancedClassName)
        : (unit.role == null ? null : String(unit.role));
      if (className != null) nativeUnit.class = className;

      // The R244 normalizer has already captured this row's exact own-data
      // values and sourceFieldStates. Detach that bounded Native snapshot once
      // and establish Effects ownership on the Engine copy; active Revive
      // shield damage deliberately rejects ordinary caller-owned rows.
      const profileBinding = R244_NATIVE_CURRENT_VIEWER_PROFILE_BINDINGS.get(nativeUnit) || null;
      if (profileBinding) {
        const sourceProfileDescriptor = Object.getOwnPropertyDescriptor(
          nativeUnit, 'currentCombatProfile'
        );
        if (!sourceProfileDescriptor
            || !Object.prototype.hasOwnProperty.call(sourceProfileDescriptor, 'value')
            || sourceProfileDescriptor.value !== profileBinding.profile) {
          fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_PROFILE_BINDING_INVALID',
            'the current-viewer profile capability must bind the exact source row profile');
        }
      }
      const engineOwnedNativeUnit = NativeEngineEffects.cloneNativeSnapshotCombatants(nativeUnit);
      if (profileBinding) {
        const clonedProfileDescriptor = Object.getOwnPropertyDescriptor(
          engineOwnedNativeUnit, 'currentCombatProfile'
        );
        if (!clonedProfileDescriptor
            || !Object.prototype.hasOwnProperty.call(clonedProfileDescriptor, 'value')
            || !clonedProfileDescriptor.value
            || typeof clonedProfileDescriptor.value !== 'object') {
          fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_PROFILE_BINDING_INVALID',
            'the Engine-owned row must retain its detached current-viewer profile');
        }
        // The profile capability is module-private WeakMap state, not part of
        // structured source data. Rebind that same-response capability to the
        // cloned profile object without carrying the old object pointer.
        R244_NATIVE_CURRENT_VIEWER_PROFILE_BINDINGS.set(engineOwnedNativeUnit, Object.freeze({
          ...profileBinding,
          profile: clonedProfileDescriptor.value
        }));
      }
      roster.push(engineOwnedNativeUnit);
      nativeIdToBattleKey[nativeId] = battleKey;
      nativeIdByBattleKey.set(battleKey, nativeId);
    }
  }

  const actorBattleKey = normalized.turn.key;
  const actorId = nativeIdByBattleKey.get(actorBattleKey);
  if (!actorId || (normalizedViewerBinding && normalizedViewerBinding.actorId !== actorId)) {
    fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MISSING',
      'normalized turn.key must map to the exact normalizer-bound Engine-local actor ID');
  }
  let actorUnit = null;
  for (let unitIndex = 0; unitIndex < roster.length; unitIndex += 1) {
    const unit = roster[unitIndex];
    if (unit.id === actorId) {
      actorUnit = unit;
      break;
    }
  }
  if (!actorUnit || actorUnit.side !== normalized.turn.side
      || normalized.turn.side !== myBattleSide) {
    fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_SIDE_MISMATCH',
      'normalized turn.key must resolve to a roster row on the authenticated viewer turn side');
  }
  // Mode is derived only for exact complete 1v1 or 5v5 roster shapes. Other
  // roster sizes remain unclassified; no page-layout hint or inferred mode is
  // promoted into the native decision context.
  const sideCounts = { ally: 0, enemy: 0 };
  for (let unitIndex = 0; unitIndex < roster.length; unitIndex += 1) {
    const unit = roster[unitIndex];
    if (!Object.prototype.hasOwnProperty.call(sideCounts, unit.side)) {
      fail('GAME_CLIENT_NATIVE_ENGINE_INPUT_ROSTER_INVALID',
        'native Engine roster side must be ally or enemy');
    }
    sideCounts[unit.side] += 1;
  }
  const mode = roster.length === 2 && sideCounts.ally === 1 && sideCounts.enemy === 1 ? 'solo'
    : roster.length === 10 && sideCounts.ally === 5 && sideCounts.enemy === 5 ? 'team' : null;
  // Carry the adapter-derived match mode on the same opaque actor/profile
  // capability. Descriptor consumers must not accept a free-form page mode or
  // a detached roster hint: this value is minted only after the complete
  // normalized roster shape and the current-viewer actor binding both pass.
  const actorProfileBinding = R244_NATIVE_CURRENT_VIEWER_PROFILE_BINDINGS.get(actorUnit);
  if (actorProfileBinding
      && actorProfileBinding.profile === actorUnit.currentCombatProfile
      && actorProfileBinding.sourceResponseIdentity) {
    R244_NATIVE_CURRENT_VIEWER_PROFILE_BINDINGS.set(actorUnit, Object.freeze({
      ...actorProfileBinding,
      mode
    }));
  }
  const context = mode ? { mode } : {};

  return { roster, actorId, actorBattleKey, nativeIdToBattleKey, context };
}

module.exports = {
  resolveGameClientSkillTargetType,
  captureGameClientCostFieldEvidence,
  resolveGameClientMatchIdentity,
  normalizeGameClientBattleState,
  buildGameClientNativeEngineInput,
  createGameClientRuntimeSkillInventoryProvider,
  readNormalizedR244SourceFieldState,
  readNormalizedR244SkillInventoryObservation,
  readNormalizedR244EffectMemberObservations,
  readNormalizedR244CurrentViewerBinding,
  readNativeR244CurrentViewerProfileBinding,
  readNormalizedR244CombatProfileFieldSnapshot,
  freezeNormalizedR244State
};

