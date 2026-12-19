
'use strict';

const { buildOpponentRuntimeStateBelief, projectOpponentRuntimeStateFeatures } = __require("src/strategy/opponent_runtime_state_belief.js");
const { snapshotResourceTransition } = __require("src/core/advanced_resource.js");
const LiveCombatStatObservationR246 = __require("runtime/adapters/live_combat_stat_observation.js");
const GameClientState = __require("runtime/adapters/game_client_state_adapter.js");
const CurrentViewerSkillDescriptorMetadataR422 = __require(
  "src/actions/current_viewer_skill_descriptor_metadata.js"
);

const ACTOR_OBSERVATION_OBJECT = Object;
const ACTOR_OBSERVATION_OBJECT_FREEZE = ACTOR_OBSERVATION_OBJECT.freeze;
const ACTOR_OBSERVATION_REFLECT = Reflect;
const ACTOR_OBSERVATION_ARRAY = Array;
const ACTOR_OBSERVATION_NUMBER = Number;
const ACTOR_OBSERVATION_STRING = String;
const ACTOR_OBSERVATION_WEAK_MAP = WeakMap;
const ACTOR_OBSERVATION_SET = Set;
const ACTOR_OBSERVATION_SET_ADD = ACTOR_OBSERVATION_SET.prototype.add;
const ACTOR_OBSERVATION_SET_HAS = ACTOR_OBSERVATION_SET.prototype.has;
const ACTOR_OBSERVATION_GLOBAL = globalThis;
const ACTOR_OBSERVATION_STRUCTURED_CLONE = ACTOR_OBSERVATION_GLOBAL.structuredClone;
const ACTOR_OBSERVATION_OBJECT_PROTOTYPE = Object.prototype;
const ACTOR_OBSERVATION_FUNCTION_PROTOTYPE = Function.prototype;

const ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY = ACTOR_OBSERVATION_OBJECT.defineProperty;
const ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = ACTOR_OBSERVATION_OBJECT.getOwnPropertyDescriptor;
const ACTOR_OBSERVATION_OBJECT_GET_PROTOTYPE_OF = ACTOR_OBSERVATION_OBJECT.getPrototypeOf;
const ACTOR_OBSERVATION_OBJECT_CREATE = ACTOR_OBSERVATION_OBJECT.create;
const ACTOR_OBSERVATION_OBJECT_KEYS = ACTOR_OBSERVATION_OBJECT.keys;
const ACTOR_OBSERVATION_OBJECT_ENTRIES = ACTOR_OBSERVATION_OBJECT.entries;
const ACTOR_OBSERVATION_OBJECT_HAS_OWN_PROPERTY = ACTOR_OBSERVATION_OBJECT_PROTOTYPE.hasOwnProperty;
const ACTOR_OBSERVATION_REFLECT_OWN_KEYS = ACTOR_OBSERVATION_REFLECT.ownKeys;
const ACTOR_OBSERVATION_REFLECT_APPLY = ACTOR_OBSERVATION_REFLECT.apply;
function actorObservationFreeze(value) {
  return ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_OBJECT_FREEZE, ACTOR_OBSERVATION_OBJECT, [value]
  );
}
const ACTOR_OBSERVATION_ARRAY_IS_ARRAY = ACTOR_OBSERVATION_ARRAY.isArray;
const ACTOR_OBSERVATION_NUMBER_IS_FINITE = ACTOR_OBSERVATION_NUMBER.isFinite;
const ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER = ACTOR_OBSERVATION_NUMBER.isSafeInteger;
const ACTOR_OBSERVATION_WEAK_MAP_HAS = ACTOR_OBSERVATION_WEAK_MAP.prototype.has;
const ACTOR_OBSERVATION_WEAK_MAP_GET = ACTOR_OBSERVATION_WEAK_MAP.prototype.get;
const ACTOR_OBSERVATION_WEAK_MAP_SET = ACTOR_OBSERVATION_WEAK_MAP.prototype.set;

const ACTOR_OBSERVATION_MAX_ROSTER_ROWS = 100;
const ACTOR_OBSERVATION_MAX_ROW_KEYS = 128;
const ACTOR_OBSERVATION_MAX_NESTED_KEYS = 128;
const ACTOR_OBSERVATION_MAX_SOURCE_STATE_KEYS = 32;
const ACTOR_OBSERVATION_MAX_GRAPH_DEPTH = 64;
const ACTOR_OBSERVATION_MAX_ARRAY_LENGTH = 100000;
const ACTOR_OBSERVATION_MAX_RESOURCE_TRANSITION_PROTOTYPE_DEPTH = 32;
const ACTOR_OBSERVATION_RESOURCE_TRANSITION_STATUS_BY_ACTION = new ACTOR_OBSERVATION_WEAK_MAP();

function actorObservationHasOwn(object, key) {
  return ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_OBJECT_HAS_OWN_PROPERTY, object, [key]
  );
}

function actorObservationSetAdd(set, value) {
  return ACTOR_OBSERVATION_REFLECT_APPLY(ACTOR_OBSERVATION_SET_ADD, set, [value]);
}

function actorObservationSetHas(set, value) {
  return ACTOR_OBSERVATION_REFLECT_APPLY(ACTOR_OBSERVATION_SET_HAS, set, [value]);
}

function actorObservationOwnDataValue(record, field) {
  if (record == null || (typeof record !== 'object' && typeof record !== 'function')) return undefined;
  try {
    const descriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
    if (!descriptor || !actorObservationHasOwn(descriptor, 'value')) return undefined;
    return descriptor.value;
  } catch (_reflectionError) {
    return undefined;
  }
}

const ACTOR_OBSERVATION_RESOURCE_TRANSITION_STATES = actorObservationFreeze([
  'missing',
  'explicit_null',
  'own_data_valid',
  'accessor',
  'inherited',
  'reflection_failed',
  'malformed'
]);

function actorObservationResourceTransitionFailureReason(error) {
  if (!error || (typeof error !== 'object' && typeof error !== 'function')) return null;
  try {
    const descriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(error, 'reason');
    actorObservationAssertIntrinsicsIntact();
    if (descriptor && actorObservationHasOwn(descriptor, 'value')
        && typeof descriptor.value === 'string') return descriptor.value;
  } catch (_reflectionError) {
    actorObservationAssertIntrinsicsIntact();
  }
  return null;
}

function actorObservationInspectResourceTransition(action) {
  if (!action || typeof action !== 'object') return { state: 'malformed', value: undefined };

  let descriptor;
  let ownDescriptorFailed = false;
  try {
    descriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(action, 'resourceTransition');
  } catch (_reflectionError) {
    ownDescriptorFailed = true;
  }
  actorObservationAssertIntrinsicsIntact();
  if (ownDescriptorFailed) return { state: 'reflection_failed', value: undefined };

  if (!descriptor) {
    let prototype;
    try {
      prototype = ACTOR_OBSERVATION_OBJECT_GET_PROTOTYPE_OF(action);
    } catch (_reflectionError) {
      return { state: 'reflection_failed', value: undefined };
    }
    actorObservationAssertIntrinsicsIntact();
    for (let depth = 0; prototype !== null
        && depth < ACTOR_OBSERVATION_MAX_RESOURCE_TRANSITION_PROTOTYPE_DEPTH; depth += 1) {
      let inheritedDescriptor;
      try {
        inheritedDescriptor =
          ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, 'resourceTransition');
      } catch (_reflectionError) {
        return { state: 'reflection_failed', value: undefined };
      }
      actorObservationAssertIntrinsicsIntact();
      if (inheritedDescriptor) return { state: 'inherited', value: undefined };
      try {
        prototype = ACTOR_OBSERVATION_OBJECT_GET_PROTOTYPE_OF(prototype);
      } catch (_reflectionError) {
        return { state: 'reflection_failed', value: undefined };
      }
      actorObservationAssertIntrinsicsIntact();
    }
    if (prototype !== null) return { state: 'reflection_failed', value: undefined };
    return { state: 'missing', value: undefined };
  }

  if (!actorObservationHasOwn(descriptor, 'value')) {
    return { state: 'accessor', value: undefined };
  }
  if (!descriptor.enumerable) return { state: 'malformed', value: undefined };
  if (descriptor.value === null) return { state: 'explicit_null', value: null };
  if (descriptor.value === undefined) return { state: 'malformed', value: undefined };

  let snapshot;
  try {
    snapshot = snapshotResourceTransition(descriptor.value);
  } catch (error) {
    actorObservationAssertIntrinsicsIntact();
    const reason = actorObservationResourceTransitionFailureReason(error);
    if (reason === 'accessor' || reason === 'inherited' || reason === 'reflection_failed') {
      return { state: reason, value: undefined };
    }
    return { state: 'malformed', value: undefined };
  }
  actorObservationAssertIntrinsicsIntact();
  if (snapshot === null) return { state: 'explicit_null', value: null };
  return { state: 'own_data_valid', value: snapshot };
}

function actorObservationResourceTransitionInfo(action) {
  if (action && typeof action === 'object') {
    try {
      const info = ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_GET,
        ACTOR_OBSERVATION_RESOURCE_TRANSITION_STATUS_BY_ACTION,
        [action]
      );
      if (info && ACTOR_OBSERVATION_RESOURCE_TRANSITION_STATES.includes(info.state)) return info;
    } catch (_weakMapError) {
      actorObservationAssertIntrinsicsIntact();
    }
  }
  return actorObservationInspectResourceTransition(action);
}

function getActorObservableResourceTransitionDisposition(candidate) {
  return actorObservationResourceTransitionInfo(candidate).state;
}

function actorObservationSetFromArray(values) {
  const result = new ACTOR_OBSERVATION_SET();
  for (let index = 0; index < values.length; index += 1) {
    actorObservationSetAdd(result, values[index]);
  }
  return result;
}

function actorObservationUniqueArray(values) {
  const seen = new ACTOR_OBSERVATION_SET();
  const unique = [];
  for (let index = 0; index < values.length; index += 1) {
    if (actorObservationSetHas(seen, values[index])) continue;
    actorObservationSetAdd(seen, values[index]);
    unique[unique.length] = values[index];
  }
  return unique;
}

function actorObservationDescriptorsEqual(current, expected) {
  if (!current || !expected) return current === expected;
  return current.value === expected.value
    && current.get === expected.get
    && current.set === expected.set
    && current.enumerable === expected.enumerable
    && current.configurable === expected.configurable
    && current.writable === expected.writable;
}

const ACTOR_OBSERVATION_GUARDED_INTRINSIC_SLOTS = [
  [ACTOR_OBSERVATION_OBJECT, 'defineProperty'],
  [ACTOR_OBSERVATION_OBJECT, 'getOwnPropertyDescriptor'],
  [ACTOR_OBSERVATION_OBJECT, 'getPrototypeOf'],
  [ACTOR_OBSERVATION_OBJECT, 'create'],
  [ACTOR_OBSERVATION_OBJECT, 'keys'],
  [ACTOR_OBSERVATION_OBJECT, 'entries'],
  [ACTOR_OBSERVATION_OBJECT, 'hasOwn'],
  [ACTOR_OBSERVATION_ARRAY.prototype, Symbol.iterator],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'find'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'findIndex'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'map'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'filter'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'some'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'every'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'includes'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'indexOf'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'slice'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'forEach'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'reduce'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'flatMap'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'push'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'entries'],
  [ACTOR_OBSERVATION_OBJECT_PROTOTYPE, 'hasOwnProperty'],
  [ACTOR_OBSERVATION_REFLECT, 'ownKeys'],
  [ACTOR_OBSERVATION_REFLECT, 'apply'],
  [ACTOR_OBSERVATION_ARRAY, 'isArray'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'push'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'pop'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'shift'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'unshift'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'map'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'filter'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'reduce'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'some'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'every'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'includes'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'indexOf'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'slice'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'concat'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'find'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'findIndex'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'forEach'],
  [ACTOR_OBSERVATION_ARRAY.prototype, 'flatMap'],
  [ACTOR_OBSERVATION_NUMBER, 'isFinite'],
  [ACTOR_OBSERVATION_NUMBER, 'isSafeInteger'],
  [ACTOR_OBSERVATION_FUNCTION_PROTOTYPE, 'call'],
  [ACTOR_OBSERVATION_WEAK_MAP.prototype, 'has'],
  [ACTOR_OBSERVATION_WEAK_MAP.prototype, 'get'],
  [ACTOR_OBSERVATION_WEAK_MAP.prototype, 'set']
];
const ACTOR_OBSERVATION_GUARDED_INTRINSIC_DESCRIPTORS = [];
for (let index = 0; index < ACTOR_OBSERVATION_GUARDED_INTRINSIC_SLOTS.length; index += 1) {
  const slot = ACTOR_OBSERVATION_GUARDED_INTRINSIC_SLOTS[index];
  ACTOR_OBSERVATION_GUARDED_INTRINSIC_DESCRIPTORS[index] =
    ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(slot[0], slot[1]);
}
const ACTOR_OBSERVATION_GUARDED_GLOBAL_BINDINGS = [
  ['Object', ACTOR_OBSERVATION_OBJECT],
  ['Reflect', ACTOR_OBSERVATION_REFLECT],
  ['Array', ACTOR_OBSERVATION_ARRAY],
  ['Number', ACTOR_OBSERVATION_NUMBER],
  ['String', ACTOR_OBSERVATION_STRING],
  ['WeakMap', ACTOR_OBSERVATION_WEAK_MAP],
  ['structuredClone', ACTOR_OBSERVATION_STRUCTURED_CLONE]
];
const ACTOR_OBSERVATION_GUARDED_GLOBAL_DESCRIPTORS = [];
for (let index = 0; index < ACTOR_OBSERVATION_GUARDED_GLOBAL_BINDINGS.length; index += 1) {
  const binding = ACTOR_OBSERVATION_GUARDED_GLOBAL_BINDINGS[index];
  ACTOR_OBSERVATION_GUARDED_GLOBAL_DESCRIPTORS[index] =
    ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(ACTOR_OBSERVATION_GLOBAL, binding[0]);
}

function actorObservationAssertIntrinsicsIntact() {
  for (let index = 0; index < ACTOR_OBSERVATION_GUARDED_INTRINSIC_SLOTS.length; index += 1) {
    const slot = ACTOR_OBSERVATION_GUARDED_INTRINSIC_SLOTS[index];
    const current = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(slot[0], slot[1]);
    if (!actorObservationDescriptorsEqual(
      current, ACTOR_OBSERVATION_GUARDED_INTRINSIC_DESCRIPTORS[index]
    )) {
      throw new TypeError('actor-observable snapshot intrinsic changed during caller reflection');
    }
  }
  for (let index = 0; index < ACTOR_OBSERVATION_GUARDED_GLOBAL_BINDINGS.length; index += 1) {
    const binding = ACTOR_OBSERVATION_GUARDED_GLOBAL_BINDINGS[index];
    const current = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
      ACTOR_OBSERVATION_GLOBAL, binding[0]
    );
    if (!actorObservationDescriptorsEqual(
      current, ACTOR_OBSERVATION_GUARDED_GLOBAL_DESCRIPTORS[index]
    ) || !current || current.value !== binding[1]) {
      throw new TypeError('actor-observable snapshot global binding changed during caller reflection');
    }
  }
}

function actorObservationSnapshotOwnDescriptors(
  value, maximumKeys, preserveUnreadableOwnFields = null
) {
  const keys = ACTOR_OBSERVATION_REFLECT_OWN_KEYS(value);
  actorObservationAssertIntrinsicsIntact();
  if (!ACTOR_OBSERVATION_ARRAY_IS_ARRAY(keys) || keys.length > maximumKeys) {
    throw new TypeError('actor-observable snapshot own-key limit exceeded');
  }
  const descriptors = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    let descriptor;
    try {
      descriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    } catch (reflectionError) {
      // A resource alias is ancillary to the legal candidate. Preserve only
      // that field as unreadable; descriptor failures on identity or other
      // actor state still reject the roster row as before.
      actorObservationAssertIntrinsicsIntact();
      if (!preserveUnreadableOwnFields || typeof key !== 'string'
          || !actorObservationSetHas(preserveUnreadableOwnFields, key)) {
        throw reflectionError;
      }
      descriptor = ACTOR_OBSERVATION_UNREADABLE_DESCRIPTOR;
    }
    actorObservationAssertIntrinsicsIntact();
    if (!descriptor && preserveUnreadableOwnFields
        && typeof key === 'string'
        && actorObservationSetHas(preserveUnreadableOwnFields, key)) {
      // ownKeys listed this alias, but its descriptor disappeared before it
      // could be read. Treat that inconsistency as unknown, not as absence.
      descriptor = ACTOR_OBSERVATION_UNREADABLE_DESCRIPTOR;
    }
    if (!descriptor) continue;
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(descriptors, key, {
      configurable: true, enumerable: true, writable: true, value: descriptor
    });
  }
  return { keys, descriptors };
}

function appendActorObservationArrayValue(array, value) {
  ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(array, ACTOR_OBSERVATION_STRING(array.length), {
    value, writable: true, enumerable: true, configurable: true
  });
  return array;
}

// Veyra decision-time information projection for partial-observation search.
// This module deliberately does not estimate hidden builds or use stale
// player-profile data. Current legal actions and explicitly supplied actor-known
// skills are the only skill knowledge included for the acting unit.

// Keep own-but-unreadable resource aliases as explicit undefined values in the
// public projection. The shared reducer treats them as unknown, preventing a
// readable canonical alias from masking an accessor-backed alternate alias.
const ADVANCED_RESOURCE_OBSERVATION_FIELD_NAMES = actorObservationFreeze([
  'resource', 'advancedResource', 'advanced_resource',
  'resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max',
  'advancedResourceName', 'advanced_resource_name'
]);
const ADVANCED_RESOURCE_OBSERVATION_FIELDS =
  actorObservationSetFromArray(ADVANCED_RESOURCE_OBSERVATION_FIELD_NAMES);

const PUBLIC_UNIT_FIELDS = actorObservationFreeze([
  'class', 'role', 'hp', 'maxHP', 'alive', 'shield', 'reviveShieldAmount', 'reviveShieldTurns',
  'tokens', 'tokensMax', 'resource', 'advancedResource', 'advanced_resource',
  'resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max',
  'advancedResourceName', 'advanced_resource_name', 'damageDealt', 'chaosMarks', 'poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns',
  'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending', 'stunTurns',
  'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource',
  'debuffCount', 'effects', 'frostfireEffects'
]);

const ACTOR_PRIVATE_STAT_FIELDS = actorObservationFreeze([
  'attackCore', 'attackEquipment', 'petAttackContribution', 'petAttackRaw',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw',
  'critChance', 'critMultiplier', 'retaliationCritChance',
  'retaliationCritMultiplier', 'evadeChance', 'backStabPenetration',
  'outgoingMultiplier', 'damageTakenMultiplier'
]);

// Runtime aggregate effects are actor-private decision inputs, but they are
// not static opponent-profile dimensions for the R368 hidden-build audit.
const ACTOR_PRIVATE_RUNTIME_FIELDS = actorObservationFreeze([
  'armorPenBuff'
]);

const R244_OWNER_PRIVATE_COMBAT_PROFILE_SCHEMA =
  'veyra.actor_private_combat_profile_observation.r244.v1';
const R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS = actorObservationFreeze([
  actorObservationFreeze({ engineField: 'attackCore', sourceField: 'attack_core_effective' }),
  actorObservationFreeze({ engineField: 'attackEquipment', sourceField: 'equipment_attack' }),
  actorObservationFreeze({ engineField: 'petAttackContribution', sourceField: 'pet_attack_contribution' }),
  actorObservationFreeze({ engineField: 'defenseCore', sourceField: 'defense_core_effective' }),
  actorObservationFreeze({ engineField: 'defenseEquipment', sourceField: 'equipment_defense' }),
  actorObservationFreeze({ engineField: 'petDefenseContribution', sourceField: 'pet_defense_contribution' }),
  actorObservationFreeze({ engineField: 'petDefenseRaw', sourceField: 'pet_defense_raw_total' })
]);

const R244_OWNER_PRIVATE_EFFECT_STATE_SCHEMA =
  'veyra.owner_private_effect_state_observation.r244.v1';
const R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS = actorObservationFreeze([
  actorObservationFreeze({ engineField: 'poisonTurns', sourceField: 'poisonTurns', valueKind: 'nonnegative_integer' }),
  actorObservationFreeze({ engineField: 'poisoned', sourceField: 'poisoned', valueKind: 'boolean' }),
  actorObservationFreeze({ engineField: 'bleedStacks', sourceField: 'bleedStacks', valueKind: 'nonnegative_integer' }),
  actorObservationFreeze({ engineField: 'bleedTurns', sourceField: 'bleedTurns', valueKind: 'nonnegative_integer' }),
  actorObservationFreeze({ engineField: 'reviveShieldAmount', sourceField: 'reviveShieldAmount', valueKind: 'nonnegative_number' }),
  actorObservationFreeze({ engineField: 'reviveShieldTurns', sourceField: 'reviveShieldTurns', valueKind: 'nonnegative_integer' }),
  actorObservationFreeze({ engineField: 'chaosMarks', sourceField: 'chaosMarks', valueKind: 'nonnegative_integer' }),
  actorObservationFreeze({ engineField: 'stunTurns', sourceField: 'stunTurns', valueKind: 'nonnegative_integer' }),
  actorObservationFreeze({ engineField: 'burnTurns', sourceField: 'burnTurns', valueKind: 'nonnegative_integer' }),
  actorObservationFreeze({ engineField: 'burnDamagePenaltyActive', sourceField: 'burnDamagePenaltyActive', valueKind: 'boolean' }),
  actorObservationFreeze({ engineField: 'burnActionPending', sourceField: 'burnActionPending', valueKind: 'boolean' }),
  actorObservationFreeze({ engineField: 'tauntTurnsRemaining', sourceField: 'tauntTurnsRemaining', valueKind: 'nonnegative_integer' }),
  actorObservationFreeze({ engineField: 'tauntSkipNextOwnerEnd', sourceField: 'tauntSkipNextOwnerEnd', valueKind: 'boolean' }),
  actorObservationFreeze({
    engineField: 'tauntSource',
    sourceField: 'tauntSource',
    valueKind: 'taunt_source',
    allowedValues: actorObservationFreeze(['Taunt', 'Rampage Howl', 'Observed'])
  })
]);

const PUBLIC_EVENT_FIELDS = actorObservationFreeze([
  'type', 'phase', 'turnNo', 'actorSide', 'actorPosition', 'actorClass',
  'skillName', 'targetSide', 'targetPosition', 'targetClass', 'resultType',
  'result', 'amount', 'damage', 'heal', 'effectName', 'stacks', 'turns'
]);

const FORBIDDEN_FIELD_TOKENS = actorObservationSetFromArray([
  'id', 'playerid', 'userid', 'username', 'displayname', 'name', 'level', 'rank',
  'profile', 'elo', 'rating', 'skillinventory', 'skills', 'loadout', 'build',
  'equipment', 'gear', 'pet', 'pets', 'inventory', 'signature', 'history'
]);

function fieldTokens(field) {
  return String(field)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function isForbiddenField(field) {
  const compact = String(field).replace(/[^a-z0-9]/gi, '').toLowerCase();
  // These are explicit current-match stat channels or deliberately visible skill
  // labels; they are not static equipment/pet inventories or a player feature.
  const allowed = actorObservationSetFromArray([
    'actorknownskills', 'skillname', 'skill', 'attackcore', 'attackequipment',
    'petattackcontribution', 'petattackraw', 'defensecore', 'defenseequipment',
    'petdefensecontribution', 'petdefenseraw', 'critchance', 'critmultiplier',
    'retaliationcritchance', 'retaliationcritmultiplier', 'evadechance',
    'backstabpenetration', 'outgoingmultiplier', 'damagetakenmultiplier'
  ]);
  if (actorObservationSetHas(allowed, compact)) return false;
  return fieldTokens(field).some(token => actorObservationSetHas(FORBIDDEN_FIELD_TOKENS, token))
    || ['playerid', 'actorid', 'targetid', 'userid'].includes(compact);
}

function isRecord(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function assertAllowedFieldList(fields, defaults, label) {
  if (fields == null) return defaults.slice();
  if (!Array.isArray(fields) || fields.some(field => typeof field !== 'string' || !field.trim())) {
    throw new TypeError(`${label} must be an array of nonempty field names`);
  }
  const normalized = actorObservationUniqueArray(fields);
  const forbidden = normalized.filter(isForbiddenField);
  if (forbidden.length) {
    const error = new TypeError(`${label} contains forbidden identity/profile/build fields: ${forbidden.join(', ')}`);
    error.code = 'STRATEGIC_OBSERVATION_FORBIDDEN_FIELD';
    error.forbiddenFields = forbidden;
    throw error;
  }
  const unsupported = normalized.filter(field => !defaults.includes(field));
  if (unsupported.length) {
    const error = new TypeError(label + ' contains fields outside its declared allowlist: ' + unsupported.join(', '));
    error.code = 'STRATEGIC_OBSERVATION_FIELD_NOT_ALLOWLISTED';
    error.unsupportedFields = unsupported;
    throw error;
  }
  return normalized;
}

function safeScalar(value) {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return undefined;
}

const ACTOR_OBSERVABLE_RUNTIME_STATE_FIELD_TYPES = actorObservationFreeze({
  poisonTurns: 'nonnegative_safe_integer',
  poisoned: 'boolean',
  bleedStacks: 'nonnegative_safe_integer',
  bleedTurns: 'nonnegative_safe_integer',
  reviveShieldAmount: 'nonnegative_finite_number',
  reviveShieldTurns: 'nonnegative_safe_integer',
  chaosMarks: 'nonnegative_safe_integer',
  stunTurns: 'nonnegative_safe_integer',
  burnTurns: 'nonnegative_safe_integer',
  burnDamagePenaltyActive: 'boolean',
  burnActionPending: 'boolean',
  tauntTurnsRemaining: 'taunt_turns',
  tauntSkipNextOwnerEnd: 'boolean',
  tauntSource: 'nullable_taunt_source'
});
const ACTOR_OBSERVABLE_TAUNT_SOURCE_VALUES = actorObservationFreeze({
  Taunt: true,
  'Rampage Howl': true,
  Observed: true
});
const OMIT_ACTOR_OBSERVABLE_VALUE = Symbol('omit_actor_observable_value');
const ACTOR_OBSERVATION_UNREADABLE_DESCRIPTOR = Symbol('actor_observation_unreadable_descriptor');

function cloneActorObservableDataGraph(value, seen = new ACTOR_OBSERVATION_WEAK_MAP(), depth = 0) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return typeof value === 'symbol' || typeof value === 'function'
      ? OMIT_ACTOR_OBSERVABLE_VALUE : value;
  }
  if (depth > ACTOR_OBSERVATION_MAX_GRAPH_DEPTH) return OMIT_ACTOR_OBSERVABLE_VALUE;
  if (ACTOR_OBSERVATION_REFLECT_APPLY(ACTOR_OBSERVATION_WEAK_MAP_HAS, seen, [value])) {
    return ACTOR_OBSERVATION_REFLECT_APPLY(ACTOR_OBSERVATION_WEAK_MAP_GET, seen, [value]);
  }

  let array;
  let prototype;
  let snapshot;
  try {
    array = ACTOR_OBSERVATION_ARRAY_IS_ARRAY(value);
    prototype = ACTOR_OBSERVATION_OBJECT_GET_PROTOTYPE_OF(value);
    actorObservationAssertIntrinsicsIntact();
    snapshot = actorObservationSnapshotOwnDescriptors(value, ACTOR_OBSERVATION_MAX_NESTED_KEYS);
  } catch (_reflectionError) {
    return OMIT_ACTOR_OBSERVABLE_VALUE;
  }
  if (!array && prototype !== ACTOR_OBSERVATION_OBJECT_PROTOTYPE && prototype !== null) {
    return OMIT_ACTOR_OBSERVABLE_VALUE;
  }

  const descriptors = snapshot.descriptors;
  let output;
  if (array) {
    const lengthDescriptor = descriptors.length;
    if (!lengthDescriptor || !actorObservationHasOwn(lengthDescriptor, 'value')
        || !ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
        || lengthDescriptor.value < 0
        || lengthDescriptor.value > ACTOR_OBSERVATION_MAX_ARRAY_LENGTH) {
      return OMIT_ACTOR_OBSERVABLE_VALUE;
    }
    output = new ACTOR_OBSERVATION_ARRAY(lengthDescriptor.value);
  } else {
    output = {};
  }
  ACTOR_OBSERVATION_REFLECT_APPLY(ACTOR_OBSERVATION_WEAK_MAP_SET, seen, [value, output]);

  for (let index = 0; index < snapshot.keys.length; index += 1) {
    const key = snapshot.keys[index];
    if (typeof key !== 'string' || (array && key === 'length')) continue;
    const descriptor = descriptors[key];
    if (!descriptor || !descriptor.enumerable || !actorObservationHasOwn(descriptor, 'value')) {
      continue;
    }
    const cloned = cloneActorObservableDataGraph(descriptor.value, seen, depth + 1);
    if (cloned === OMIT_ACTOR_OBSERVABLE_VALUE) continue;
    try {
      ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(output, key, {
        configurable: true, enumerable: true, writable: true, value: cloned
      });
    } catch (_defineError) {
      return OMIT_ACTOR_OBSERVABLE_VALUE;
    }
  }
  return output;
}function actorObservableInheritedFieldState(unit, field) {
  let prototype;
  try {
    prototype = ACTOR_OBSERVATION_OBJECT_GET_PROTOTYPE_OF(unit);
    actorObservationAssertIntrinsicsIntact();
  } catch (_reflectionError) {
    return 'reflection_error';
  }
  const seen = [];
  appendActorObservationArrayValue(seen, unit);
  for (let depth = 0; prototype !== null; depth += 1) {
    if (depth >= ACTOR_OBSERVATION_MAX_GRAPH_DEPTH) return 'reflection_error';
    for (let seenIndex = 0; seenIndex < seen.length; seenIndex += 1) {
      if (seen[seenIndex] === prototype) return 'reflection_error';
    }
    appendActorObservationArrayValue(seen, prototype);
    let descriptor;
    try {
      descriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
      actorObservationAssertIntrinsicsIntact();
    } catch (_reflectionError) {
      return 'reflection_error';
    }
    if (descriptor) return 'inherited';
    try {
      prototype = ACTOR_OBSERVATION_OBJECT_GET_PROTOTYPE_OF(prototype);
      actorObservationAssertIntrinsicsIntact();
    } catch (_reflectionError) {
      return 'reflection_error';
    }
  }
  return 'absent';
}function actorObservableMechanicKnownness(field, value) {
  const valueType = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
    ACTOR_OBSERVABLE_RUNTIME_STATE_FIELD_TYPES, field
  );
  const fieldType = valueType && valueType.value;
  if (fieldType === 'nonnegative_finite_number') {
    if (typeof value !== 'number') return 'malformed_type';
    if (!ACTOR_OBSERVATION_NUMBER_IS_FINITE(value)) return 'non_finite_number';
    if (value < 0) return 'number_negative';
    return value === 0 ? 'number_zero' : 'number_positive';
  }
  if (fieldType === 'nullable_taunt_source') {
    if (value === null) return 'null';
    if (typeof value === 'string' && actorObservationHasOwn(ACTOR_OBSERVABLE_TAUNT_SOURCE_VALUES, value)) {
      return 'nonempty_string';
    }
    return 'malformed_type';
  }
  if (fieldType === 'boolean') {
    if (typeof value === 'boolean') return value ? 'boolean_true' : 'boolean_false';
  } else if (typeof value === 'number') {
    if (!ACTOR_OBSERVATION_NUMBER_IS_FINITE(value)) return 'non_finite_number';
    if (!ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(value)) return value < 0 ? 'number_negative' : 'malformed_type';
    if (value < 0) return 'number_negative';
    if (fieldType === 'taunt_turns' && value > 2) return 'number_out_of_range';
    return value === 0 ? 'number_zero' : 'number_positive';
  }
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value.length === 0 ? 'empty_string' : 'nonempty_string';
  if (ACTOR_OBSERVATION_ARRAY_IS_ARRAY(value)) return 'nonempty_array';
  if (typeof value === 'object') return 'nonempty_object';
  return 'malformed_type';
}// Retain source-ledger origin separately from synthesized mechanic annotations.
// This identity metadata is private to the projection and never enters the model input.
const ACTOR_OBSERVABLE_SOURCE_LEDGER_STATUS = new WeakMap();
// Preserve canonical source roster side privately across the actor-observable
// self/opponent redaction. This label never enters model features.
const ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE = new ACTOR_OBSERVATION_WEAK_MAP();
// Exact R244 normalized-response/current-viewer capability remains private across row cloning.
const ACTOR_OBSERVABLE_R244_PROFILE_BINDING = new ACTOR_OBSERVATION_WEAK_MAP();
// Sanitized internal-stage diagnostics for the private R244 capability transfer.
// This WeakMap is not serialized into the observation and exposes no IDs/token.
const ACTOR_OBSERVABLE_R244_PROFILE_BINDING_TRACE = new ACTOR_OBSERVATION_WEAK_MAP();
const ACTOR_OBSERVABLE_R244_PROFILE_VALIDATION_FAILURE = new ACTOR_OBSERVATION_WEAK_MAP();
const ACTOR_OBSERVABLE_R422_READINESS_BY_ACTION = new ACTOR_OBSERVATION_WEAK_MAP();
const ACTOR_OBSERVABLE_R422_TOKEN_DESCRIPTOR_BY_ACTION = new ACTOR_OBSERVATION_WEAK_MAP();
const ACTOR_OBSERVABLE_R422_ALLOWED_MODES_BY_ACTION = new ACTOR_OBSERVATION_WEAK_MAP();
const ACTOR_OBSERVABLE_R422_RESOURCE_DESCRIPTOR_BY_ACTION = new ACTOR_OBSERVATION_WEAK_MAP();

function actorObservableSourceStateDescriptors(unitDescriptors) {
  const descriptor = unitDescriptors.sourceFieldStates;
  if (!descriptor || !actorObservationHasOwn(descriptor, 'value')) {
    return { status: descriptor ? 'accessor' : 'absent', fields: ACTOR_OBSERVATION_OBJECT_CREATE(null) };
  }
  let array;
  let prototype;
  let snapshot;
  try {
    array = ACTOR_OBSERVATION_ARRAY_IS_ARRAY(descriptor.value);
    prototype = ACTOR_OBSERVATION_OBJECT_GET_PROTOTYPE_OF(descriptor.value);
    actorObservationAssertIntrinsicsIntact();
    snapshot = actorObservationSnapshotOwnDescriptors(
      descriptor.value, ACTOR_OBSERVATION_MAX_SOURCE_STATE_KEYS
    );
  } catch (_reflectionError) {
    return { status: 'reflection_error', fields: ACTOR_OBSERVATION_OBJECT_CREATE(null) };
  }
  if (!descriptor.value || array
      || (prototype !== ACTOR_OBSERVATION_OBJECT_PROTOTYPE && prototype !== null)) {
    return { status: 'malformed', fields: ACTOR_OBSERVATION_OBJECT_CREATE(null) };
  }
  const fields = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  for (let index = 0; index < snapshot.keys.length; index += 1) {
    const field = snapshot.keys[index];
    if (typeof field !== 'string') continue;
    const fieldDescriptor = snapshot.descriptors[field];
    if (!fieldDescriptor) continue;
    let state;
    if (!actorObservationHasOwn(fieldDescriptor, 'value')) {
      state = 'source_state_accessor';
    } else if (typeof fieldDescriptor.value !== 'string') {
      state = 'source_state_malformed';
    } else {
      state = fieldDescriptor.value;
    }
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(fields, field, {
      configurable: true, enumerable: true, writable: true, value: state
    });
  }
  return { status: 'present', fields };
}function snapshotActorObservableRosterUnit(unit, index) {
  if (unit == null || typeof unit !== 'object') {
    throw new TypeError('actor-observable roster row ' + index + ' must be an object');
  }
  let array;
  let snapshot;
  try {
    array = ACTOR_OBSERVATION_ARRAY_IS_ARRAY(unit);
    snapshot = actorObservationSnapshotOwnDescriptors(
      unit, ACTOR_OBSERVATION_MAX_ROW_KEYS, ADVANCED_RESOURCE_OBSERVATION_FIELDS
    );
  } catch (_reflectionError) {
    throw new TypeError('actor-observable roster row ' + index + ' could not be descriptor-snapshotted');
  }
  if (array) {
    throw new TypeError('actor-observable roster row ' + index + ' must not be an array');
  }

  const descriptors = snapshot.descriptors;
  const safeUnit = {};
  const runtimeStateFields = ACTOR_OBSERVATION_OBJECT_KEYS(ACTOR_OBSERVABLE_RUNTIME_STATE_FIELD_TYPES);
  const sourceStates = actorObservableSourceStateDescriptors(descriptors);
  ACTOR_OBSERVABLE_SOURCE_LEDGER_STATUS.set(safeUnit, sourceStates.status);
  const inheritedSourceSide = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE, [unit]
  );
  const sourceSideDescriptor = descriptors.side;
  ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE, [safeUnit,
      inheritedSourceSide !== undefined ? inheritedSourceSide
        : sourceSideDescriptor && actorObservationHasOwn(sourceSideDescriptor, 'value')
          ? sourceSideDescriptor.value : null]
  );
  const profileDescriptor = descriptors.currentCombatProfile;
  if (profileDescriptor && actorObservationHasOwn(profileDescriptor, 'value')) {
    const inheritedProfileBinding = ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING, [unit]
    );
    const profileBinding = inheritedProfileBinding
      || GameClientState.readNativeR244CurrentViewerProfileBinding(unit, profileDescriptor.value);
    const bindingTrace = {
      adapterCapabilityPresent: Boolean(profileBinding && profileBinding.sourceResponseIdentity),
      safeUnitCapabilityPresent: Boolean(profileBinding && profileBinding.sourceResponseIdentity),
      selectorActorIdentityMatches: null,
      projectedUnitCapabilityPresent: false,
      actorRowProfilePresent: false,
      actorProfileProvenance: 'missing',
      actorProfileValidationFailure: null,
      actorSourceSideMatchesBinding: false,
      actorRowCapabilityPresent: false
    };
    ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING_TRACE,
      [safeUnit, bindingTrace]
    );
    if (profileBinding) {
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING,
        [safeUnit, profileBinding]
      );
    }
  }
  for (let index = 0; index < snapshot.keys.length; index += 1) {
    const field = snapshot.keys[index];
    if (typeof field !== 'string' || field === 'sourceFieldStates') continue;
    let runtimeField = false;
    for (let fieldIndex = 0; fieldIndex < runtimeStateFields.length; fieldIndex += 1) {
      if (runtimeStateFields[fieldIndex] === field) {
        runtimeField = true;
        break;
      }
    }
    if (runtimeField) continue;
    const descriptor = descriptors[field];
    if (!descriptor) continue;
    const resourceAlias = actorObservationSetHas(ADVANCED_RESOURCE_OBSERVATION_FIELDS, field);
    if (!descriptor.enumerable || !actorObservationHasOwn(descriptor, 'value')) {
      if (resourceAlias) {
        // An own accessor/non-enumerable alias is not a public numeric
        // observation, but its presence must remain explicit so a valid
        // sibling alias cannot make the ledger appear complete.
        ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(safeUnit, field, {
          configurable: true, enumerable: true, writable: true, value: undefined
        });
      }
      continue;
    }
    const value = cloneActorObservableDataGraph(descriptor.value);
    if (value === OMIT_ACTOR_OBSERVABLE_VALUE) {
      if (resourceAlias) {
        // Do not let a non-cloneable own alias disappear and expose a
        // contradictory valid sibling alias as the sole resource observation.
        ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(safeUnit, field, {
          configurable: true, enumerable: true, writable: true, value: undefined
        });
      }
      continue;
    }
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(safeUnit, field, {
      configurable: true, enumerable: true, writable: true, value
    });
  }
  // An inherited alias is not an observed own resource value. Preserve its
  // presence as an explicit unknown sentinel so a valid own sibling cannot
  // hide it. If the prototype chain cannot be inspected, use the same
  // fail-closed sentinel; a fully absent alias remains absent.
  for (let aliasIndex = 0;
      aliasIndex < ADVANCED_RESOURCE_OBSERVATION_FIELD_NAMES.length; aliasIndex += 1) {
    const field = ADVANCED_RESOURCE_OBSERVATION_FIELD_NAMES[aliasIndex];
    if (actorObservationHasOwn(descriptors, field)) continue;
    const inheritedState = actorObservableInheritedFieldState(unit, field);
    if (inheritedState !== 'inherited' && inheritedState !== 'reflection_error') continue;
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(safeUnit, field, {
      configurable: true, enumerable: true, writable: true, value: undefined
    });
  }

  const safeSourceFieldStates = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  const sourceStateKeys = ACTOR_OBSERVATION_REFLECT_OWN_KEYS(sourceStates.fields);
  for (let index = 0; index < sourceStateKeys.length; index += 1) {
    const field = sourceStateKeys[index];
    const stateDescriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(sourceStates.fields, field);
    if (!stateDescriptor || !actorObservationHasOwn(stateDescriptor, 'value')) continue;
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(safeSourceFieldStates, field, {
      configurable: true, enumerable: true, writable: true, value: stateDescriptor.value
    });
  }

  for (let fieldIndex = 0; fieldIndex < runtimeStateFields.length; fieldIndex += 1) {
    const field = runtimeStateFields[fieldIndex];
    const descriptor = descriptors[field];
    let observedState;
    let value;
    let present = false;
    if (!descriptor) {
      observedState = actorObservableInheritedFieldState(unit, field);
    } else if (!actorObservationHasOwn(descriptor, 'value')) {
      observedState = 'accessor';
    } else if (descriptor.enumerable !== true) {
      // A non-enumerable runtime member is own data, but not a source-visible
      // public observation. Do not promote it to the same certainty as JSON data.
      observedState = 'non_enumerable';
    } else {
      present = true;
      value = descriptor.value;
      observedState = actorObservableMechanicKnownness(field, value);
    }

    const suppliedStateDescriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
      sourceStates.fields, field
    );
    const suppliedState = suppliedStateDescriptor && suppliedStateDescriptor.value;
    if (sourceStates.status === 'accessor' || sourceStates.status === 'reflection_error'
        || sourceStates.status === 'malformed') {
      observedState = 'source_state_' + sourceStates.status;
      present = false;
    } else if (suppliedState !== undefined && suppliedState !== observedState) {
      observedState = 'source_state_mismatch';
      present = false;
    }

    const validRuntimeState = observedState === 'number_zero' || observedState === 'number_positive'
      || observedState === 'boolean_true' || observedState === 'boolean_false'
      || (field === 'tauntSource'
        && (observedState === 'null' || observedState === 'nonempty_string'));
    if (present && validRuntimeState) {
      ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(safeUnit, field, {
        configurable: true, enumerable: true, writable: true, value
      });
    }
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(safeSourceFieldStates, field, {
      configurable: true, enumerable: true, writable: true, value: observedState
    });
  }
  ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(safeUnit, 'sourceFieldStates', {
    configurable: true, enumerable: true, writable: true, value: safeSourceFieldStates
  });
  return safeUnit;
}function snapshotActorObservablePublicRosterUnit(unit, index) {
  if (unit == null || typeof unit !== 'object') {
    throw new TypeError('public-value roster row ' + index + ' must be an object');
  }
  let array;
  let prototype;
  let snapshot;
  try {
    array = ACTOR_OBSERVATION_ARRAY_IS_ARRAY(unit);
    prototype = ACTOR_OBSERVATION_OBJECT_GET_PROTOTYPE_OF(unit);
    actorObservationAssertIntrinsicsIntact();
    snapshot = actorObservationSnapshotOwnDescriptors(unit, ACTOR_OBSERVATION_MAX_ROW_KEYS);
  } catch (_reflectionError) {
    throw new TypeError('public-value roster row ' + index + ' could not be descriptor-snapshotted');
  }
  if (array) throw new TypeError('public-value roster row ' + index + ' must not be an array');

  const allowedFields = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  for (let fieldIndex = 0; fieldIndex < PUBLIC_UNIT_FIELDS.length; fieldIndex += 1) {
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(allowedFields, PUBLIC_UNIT_FIELDS[fieldIndex], {
      configurable: false, enumerable: true, writable: false, value: true
    });
  }
  const structuralFields = ['id', 'side', 'position', 'slot', 'sourceFieldStates'];
  for (let fieldIndex = 0; fieldIndex < structuralFields.length; fieldIndex += 1) {
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(allowedFields, structuralFields[fieldIndex], {
      configurable: false, enumerable: true, writable: false, value: true
    });
  }

  const safeSource = ACTOR_OBSERVATION_OBJECT_CREATE(prototype);
  const sourceProfileDescriptor = snapshot.descriptors.currentCombatProfile;
  if (sourceProfileDescriptor && actorObservationHasOwn(sourceProfileDescriptor, 'value')) {
    // Preserve the adapter-minted R244 capability across this first safe
    // projection. snapshotActorObservableRosterUnit performs the next clone
    // and validates the detached profile values against this opaque token.
    const sourceProfileBinding = GameClientState.readNativeR244CurrentViewerProfileBinding(
      unit, sourceProfileDescriptor.value
    );
    if (sourceProfileBinding) {
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING,
        [safeSource, sourceProfileBinding]
      );
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING_TRACE,
        [safeSource, {
          adapterCapabilityPresent: true,
          safeUnitCapabilityPresent: true,
          selectorActorIdentityMatches: null,
          projectedUnitCapabilityPresent: false,
          actorRowProfilePresent: false,
          actorProfileProvenance: 'missing',
          actorSourceSideMatchesBinding: false,
          actorRowCapabilityPresent: false
        }]
      );
    }
  }
  const preservedSourceSide = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE, [unit]
  );
  if (preservedSourceSide !== undefined) {
    ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE, [safeSource, preservedSourceSide]
    );
  }
  for (let keyIndex = 0; keyIndex < snapshot.keys.length; keyIndex += 1) {
    const key = snapshot.keys[keyIndex];
    if (typeof key !== 'string' || !actorObservationHasOwn(allowedFields, key)) continue;
    const entry = snapshot.descriptors[key];
    if (!entry) continue;
    const isRuntimeStateField = actorObservationHasOwn(
      ACTOR_OBSERVABLE_RUNTIME_STATE_FIELD_TYPES, key
    );
    const isResourceAlias = actorObservationSetHas(ADVANCED_RESOURCE_OBSERVATION_FIELDS, key);
    const resourceAliasIsPublicData = entry.enumerable === true
      && actorObservationHasOwn(entry, 'value');
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(safeSource, key, {
      configurable: true,
      enumerable: isRuntimeStateField ? entry.enumerable === true : true,
      writable: true,
      value: isResourceAlias && !resourceAliasIsPublicData
        ? undefined
        : (actorObservationHasOwn(entry, 'value') ? entry.value : undefined)
    });
  }
  const safeUnit = snapshotActorObservableRosterUnit(safeSource, index);
  const idDescriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(safeUnit, 'id');
  const sideDescriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(safeUnit, 'side');
  if (!idDescriptor || !actorObservationHasOwn(idDescriptor, 'value') || idDescriptor.value == null
      || !sideDescriptor || !actorObservationHasOwn(sideDescriptor, 'value') || sideDescriptor.value == null) {
    throw new TypeError('public-value roster row ' + index + ' requires own data id and side');
  }
  return safeUnit;
}function snapshotActorObservablePublicRoster(roster) {
  let array;
  let prototype;
  let snapshot;
  try {
    array = ACTOR_OBSERVATION_ARRAY_IS_ARRAY(roster);
    prototype = ACTOR_OBSERVATION_OBJECT_GET_PROTOTYPE_OF(roster);
    actorObservationAssertIntrinsicsIntact();
    snapshot = array
      ? actorObservationSnapshotOwnDescriptors(roster, ACTOR_OBSERVATION_MAX_ROSTER_ROWS + 1)
      : null;
  } catch (_reflectionError) {
    throw new TypeError('public-value roster could not be descriptor-snapshotted');
  }
  if (!array || prototype !== ACTOR_OBSERVATION_ARRAY.prototype || !snapshot) {
    throw new TypeError('public-value roster must be an ordinary dense array');
  }
  const descriptors = snapshot.descriptors;
  const lengthDescriptor = descriptors.length;
  const length = lengthDescriptor && actorObservationHasOwn(lengthDescriptor, 'value')
    ? lengthDescriptor.value : undefined;
  if (!lengthDescriptor || !actorObservationHasOwn(lengthDescriptor, 'value')
      || !ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(length)
      || length < 2 || length > ACTOR_OBSERVATION_MAX_ROSTER_ROWS
      || snapshot.keys.length !== length + 1) {
    throw new TypeError('public-value roster must be a bounded dense array with at least two combatants');
  }
  const output = [];
  for (let index = 0; index < length; index += 1) {
    const slotDescriptor = descriptors[ACTOR_OBSERVATION_STRING(index)];
    if (!slotDescriptor || !slotDescriptor.enumerable
        || !actorObservationHasOwn(slotDescriptor, 'value')) {
      throw new TypeError('public-value roster[' + index + '] must be a dense own-data entry');
    }
    appendActorObservationArrayValue(
      output, snapshotActorObservablePublicRosterUnit(slotDescriptor.value, index)
    );
  }
  return output;
}function unitSlot(unit, index, roster = null) {
  const explicit = Number.isInteger(unit.position) ? unit.position
    : Number.isInteger(unit.slot) ? unit.slot : null;
  // Structural positions are side-local. A global array index made an
  // interleaved roster produce opponent:3 while the scheduler/value layer
  // referred to that same combatant as opponent:1.
  const side = String(unit.side);
  const precedingOnSide = explicit == null && Array.isArray(roster)
    ? roster.slice(0, index).filter(row => String(row.side) === side).length
    : 0;
  const position = explicit == null ? precedingOnSide + 1 : explicit;
  return `${side}:${position}`;
}

function makeUnitRefs(roster) {
  const refs = new Map();
  const seenStructuralRefs = new Set();
  roster.forEach((unit, index) => {
    if (!unit || unit.id == null || unit.side == null) throw new TypeError(`roster[${index}] requires id and side for structural references`);
    const id = String(unit.id);
    if (refs.has(id)) throw new RangeError(`duplicate roster unit id: ${id}`);
    const ref = unitSlot(unit, index, roster);
    if (seenStructuralRefs.has(ref)) throw new RangeError(`duplicate structural roster position: ${ref}`);
    seenStructuralRefs.add(ref);
    refs.set(id, ref);
  });
  return refs;
}

function projectEffects(effects) {
  if (!Array.isArray(effects)) return [];
  return effects.map(effect => {
    if (typeof effect === 'string') return effect;
    if (!isRecord(effect)) return null;
    const projected = {};
    const kind = safeScalar(effect.kind ?? effect.name ?? effect.key);
    const stacks = safeScalar(effect.stacks);
    const turns = safeScalar(effect.turns ?? effect.turnsLeft ?? effect.remainingTurns);
    if (kind !== undefined) projected.kind = kind;
    if (stacks !== undefined) projected.stacks = stacks;
    if (turns !== undefined) projected.turns = turns;
    return Object.keys(projected).length ? projected : null;
  }).filter(Boolean);
}

// A current-viewer roster carries sourceFieldStates even when a particular
// field was not projected by the accepted R244 adapter. In that case the
// runtime's initialized zero must not be promoted into a known actor feature.
// Simulator-owned worlds omit this ledger and retain their fully modeled value.
const PARTY_ARMOR_PEN_SOURCE_MARKERS = actorObservationFreeze({
  partyArmorPenTurns: actorObservationFreeze(['number_zero', 'number_positive']),
  partyArmorPenBuff: actorObservationFreeze(['number_zero', 'number_positive']),
  partyArmorPenApplierId: actorObservationFreeze(['null', 'nonempty_string']),
  partyArmorPenSkipNextOwnerEnd: actorObservationFreeze(['boolean_false', 'boolean_true'])
});

function hasCompletePartyArmorPenSourceState(unit) {
  const originalSourceStatus = ACTOR_OBSERVABLE_SOURCE_LEDGER_STATUS.get(unit);
  if (originalSourceStatus === 'absent') return true;
  if (originalSourceStatus !== undefined && originalSourceStatus !== 'present') return false;
  let sourceDescriptor;
  try {
    sourceDescriptor = Object.getOwnPropertyDescriptor(unit, 'sourceFieldStates');
  } catch (_reflectionError) {
    return false;
  }
  if (!sourceDescriptor) return originalSourceStatus === undefined;
  if (!Object.prototype.hasOwnProperty.call(sourceDescriptor, 'value')
      || !isRecord(sourceDescriptor.value)) return false;

  const sourceStates = sourceDescriptor.value;
  for (const field of Object.keys(PARTY_ARMOR_PEN_SOURCE_MARKERS)) {
    let fieldDescriptor;
    try {
      fieldDescriptor = Object.getOwnPropertyDescriptor(sourceStates, field);
    } catch (_reflectionError) {
      return false;
    }
    if (!fieldDescriptor || !fieldDescriptor.enumerable
        || !Object.prototype.hasOwnProperty.call(fieldDescriptor, 'value')
        || !PARTY_ARMOR_PEN_SOURCE_MARKERS[field].includes(fieldDescriptor.value)) {
      return false;
    }
  }
  return true;
}

function projectPoisonStatusKnownness(unit) {
  const knownness = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  let statesDescriptor;
  try {
    statesDescriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'sourceFieldStates');
  } catch (_reflectionError) {
    statesDescriptor = null;
  }
  const states = statesDescriptor && actorObservationHasOwn(statesDescriptor, 'value')
    ? statesDescriptor.value : null;
  for (const field of ['poisonTurns', 'poisoned']) {
    let stateDescriptor;
    try {
      stateDescriptor = states && typeof states === 'object'
        ? ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(states, field) : null;
    } catch (_reflectionError) {
      stateDescriptor = null;
    }
    const state = stateDescriptor && stateDescriptor.enumerable === true
      && actorObservationHasOwn(stateDescriptor, 'value')
      && typeof stateDescriptor.value === 'string'
      ? stateDescriptor.value : 'unknown';
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(knownness, field, {
      configurable: false, enumerable: true, writable: false, value: state
    });
  }
  return knownness;
}

function actorObservationReadOwnDataField(record, field) {
  if (record == null || (typeof record !== 'object' && typeof record !== 'function')) return { status: 'missing', value: undefined };
  let descriptor;
  try { descriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, field); }
  catch (_reflectionError) { return { status: 'reflection_error', value: undefined }; }
  if (!descriptor) return { status: 'missing', value: undefined };
  if (!actorObservationHasOwn(descriptor, 'value')) return { status: 'accessor', value: undefined };
  return { status: 'data', value: descriptor.value };
}

function actorObservationClassifyCombatProfileValue(read) {
  if (read.status !== 'data') return read.status === 'missing' ? 'absent' : read.status;
  const value = read.value;
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value !== 'number') return 'malformed_type';
  if (!ACTOR_OBSERVATION_NUMBER_IS_FINITE(value)) return 'non_finite_number';
  if (value < 0) return 'number_negative';
  return value === 0 ? 'number_zero' : 'number_positive';
}

function actorObservationCombatProfileStateCategory(state) {
  if (state === 'number_zero' || state === 'number_positive') return 'known';
  if (state === 'absent' || state === 'missing') return 'missing';
  if (state === 'null') return 'null';
  if (state === 'accessor' || state === 'inherited' || state === 'reflection_error'
      || state === 'source_state_accessor' || state === 'source_state_uninspectable'
      || state === 'source_state_missing' || state === 'source_state_malformed'
      || state === 'source_state_reflection_error'
      || state === 'source_profile_uninspectable'
      || state === 'source_ledger_uninspectable') return 'uninspectable';
  return 'malformed';
}

function actorObservationReadR244ProfileMetadata(unit, sourceStatesRead, sourceStates, profileRead) {
  const reject = reason => {
    ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_SET,
      ACTOR_OBSERVABLE_R244_PROFILE_VALIDATION_FAILURE,
      [unit, reason]
    );
    return null;
  };
  if (profileRead.status !== 'data' || !profileRead.value || typeof profileRead.value !== 'object'
      || ACTOR_OBSERVATION_ARRAY_IS_ARRAY(profileRead.value)) return reject('profile_shape');
  const profile = profileRead.value;
  const read = field => actorObservationReadOwnDataField(profile, field);
  const schema = read('schema');
  const source = read('source');
  const temporalScope = read('temporalScope');
  const profileStage = read('profileStage');
  const status = read('status');
  const completeFlag = read('combatStatChannelsComplete');
  const matchId = read('matchId');
  const turnNo = read('turnNo');
  const lastLogId = read('lastLogId');
  const actorUnitKey = read('actorUnitKey');
  const actorSide = read('actorSide');
  const fieldsRead = read('fields');
  const sourceSide = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE, [unit]
  );
  const responseBinding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING, [unit]
  );
  const side = sourceSide === undefined
    ? actorObservationReadOwnDataField(unit, 'side')
    : { status: sourceSide === null ? 'missing' : 'data', value: sourceSide };
  const position = actorObservationReadOwnDataField(unit, 'position');
  const matchIdValid = matchId.status === 'data'
    && ((typeof matchId.value === 'string' && matchId.value.trim().length > 0)
      || ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(matchId.value));
  if (schema.status !== 'data' || schema.value !== 'veyra.current_viewer_combat_profile.r244.v1'
      || source.status !== 'data' || source.value !== 'pvp_battle_state.php'
      || temporalScope.status !== 'data' || temporalScope.value !== 'current_same_response_roster_snapshot'
      || profileStage.status !== 'data' || profileStage.value !== 'current_effective_combat_channels'
      || status.status !== 'data' || !['complete', 'incomplete'].includes(status.value)
      || completeFlag.status !== 'data' || typeof completeFlag.value !== 'boolean'
      || !matchIdValid
      || turnNo.status !== 'data' || !ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(turnNo.value)
      || turnNo.value < 0
      || lastLogId.status !== 'data' || !ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(lastLogId.value)
      || lastLogId.value < 0
      || actorUnitKey.status !== 'data' || typeof actorUnitKey.value !== 'string'
      || actorUnitKey.value.trim().length === 0
      || actorSide.status !== 'data' || !['ally', 'enemy'].includes(actorSide.value)
      || side.status !== 'data' || side.value !== actorSide.value
      || position.status !== 'data' || !ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(position.value)
      || position.value < 1 || position.value > 5
      // Watermarks and actor identifiers are claims until matched against the
      // opaque SourceResponseIdentity-backed Native row capability.
      || !responseBinding || !responseBinding.sourceResponseIdentity
      || typeof responseBinding.sourceResponseIdentity !== 'object'
      || responseBinding.matchId !== matchId.value
      || responseBinding.turnNo !== turnNo.value
      || responseBinding.lastLogId !== lastLogId.value
      || responseBinding.actorUnitKey !== actorUnitKey.value
      || responseBinding.actorSide !== actorSide.value
      || responseBinding.position !== position.value
      || fieldsRead.status !== 'data' || !ACTOR_OBSERVATION_ARRAY_IS_ARRAY(fieldsRead.value)
      || sourceStatesRead.status !== 'data' || !sourceStates || typeof sourceStates !== 'object'
      || ACTOR_OBSERVATION_ARRAY_IS_ARRAY(sourceStates)) return reject('profile_identity_binding');
  const length = actorObservationReadOwnDataField(fieldsRead.value, 'length');
  if (length.status !== 'data' || length.value !== R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS.length) return reject('profile_channel_count');
  const responseChannelSnapshots = responseBinding.profileChannelSnapshots;
  if (!ACTOR_OBSERVATION_ARRAY_IS_ARRAY(responseChannelSnapshots)
      || responseChannelSnapshots.length !== R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS.length) return reject('response_channel_count');
  const fieldProofs = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  const seen = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  let allNumericKnown = true;
  for (let index = 0; index < R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS.length; index += 1) {
    const slot = actorObservationReadOwnDataField(fieldsRead.value, String(index));
    if (slot.status !== 'data' || !slot.value || typeof slot.value !== 'object'
        || ACTOR_OBSERVATION_ARRAY_IS_ARRAY(slot.value)) return reject('channel_row_shape');
    const spec = R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS[index];
    const engineField = actorObservationReadOwnDataField(slot.value, 'engineField');
    const sourceField = actorObservationReadOwnDataField(slot.value, 'sourceField');
    const sourcePath = actorObservationReadOwnDataField(slot.value, 'sourcePath');
    const state = actorObservationReadOwnDataField(slot.value, 'state');
    if (engineField.status !== 'data' || engineField.value !== spec.engineField
        || sourceField.status !== 'data' || sourceField.value !== spec.sourceField
        || sourcePath.status !== 'data'
        || sourcePath.value !== 'teams.' + actorSide.value + '.players_by_num.' + position.value + '.' + spec.sourceField
        || state.status !== 'data' || typeof state.value !== 'string'
        || actorObservationHasOwn(seen, spec.sourceField)) return reject('channel_field_identity');
    const capturedState = actorObservationReadOwnDataField(sourceStates, spec.sourceField);
    if (capturedState.status !== 'data' || capturedState.value !== state.value) return reject('channel_source_knownness');
    const responseChannel = responseChannelSnapshots[index];
    const boundEngineField = actorObservationReadOwnDataField(responseChannel, 'engineField');
    const boundSourceField = actorObservationReadOwnDataField(responseChannel, 'sourceField');
    const boundState = actorObservationReadOwnDataField(responseChannel, 'state');
    const boundValue = actorObservationReadOwnDataField(responseChannel, 'value');
    if (!responseChannel || boundEngineField.status !== 'data'
        || boundEngineField.value !== spec.engineField
        || boundSourceField.status !== 'data' || boundSourceField.value !== spec.sourceField
        || boundState.status !== 'data' || boundState.value !== state.value) return reject('channel_response_binding');
    const unitValue = actorObservationReadOwnDataField(unit, spec.engineField);
    if (state.value === 'number_zero' || state.value === 'number_positive') {
      if (boundValue.status !== 'data' || typeof boundValue.value !== 'number'
          || !ACTOR_OBSERVATION_NUMBER_IS_FINITE(boundValue.value) || boundValue.value < 0
          || unitValue.status !== 'data' || unitValue.value !== boundValue.value
          || (state.value === 'number_zero' ? boundValue.value !== 0 : boundValue.value <= 0)) return reject('channel_value_mismatch');
    } else if (boundValue.status !== 'missing') {
      return reject('channel_unknown_value_shape');
    }
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(fieldProofs, spec.engineField, {
      configurable: false, enumerable: true, writable: false,
      value: actorObservationFreeze({
        sourcePath: sourcePath.value, state: state.value,
        ...(boundValue.status === 'data' ? { value: boundValue.value } : {})
      })
    });
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(seen, spec.sourceField, {
      configurable: false, enumerable: true, writable: false, value: true
    });
    if (state.value !== 'number_zero' && state.value !== 'number_positive') allNumericKnown = false;
  }
  if (status.value !== (allNumericKnown ? 'complete' : 'incomplete')
      || completeFlag.value !== allNumericKnown) return reject('profile_known_count');
  const maxHpScaleSnapshot = responseBinding.maxHpScaleSnapshot;
  const scaleSourceField = actorObservationReadOwnDataField(maxHpScaleSnapshot, 'sourceField');
  const scaleSourcePath = actorObservationReadOwnDataField(maxHpScaleSnapshot, 'sourcePath');
  const scaleState = actorObservationReadOwnDataField(maxHpScaleSnapshot, 'state');
  const scaleValue = actorObservationReadOwnDataField(maxHpScaleSnapshot, 'value');
  const expectedScalePath = 'teams.' + actorSide.value + '.players_by_num.'
    + position.value + '.hp_max';
  const capturedScaleState = actorObservationReadOwnDataField(sourceStates, 'hp_max');
  if (scaleSourceField.status !== 'data' || scaleSourceField.value !== 'hp_max'
      || scaleSourcePath.status !== 'data' || scaleSourcePath.value !== expectedScalePath
      || scaleState.status !== 'data' || typeof scaleState.value !== 'string'
      || capturedScaleState.status !== 'data' || capturedScaleState.value !== scaleState.value) return reject('maxhp_scale_binding');
  let maxHpScaleProof;
  if (scaleState.value === 'number_positive') {
    // This value belongs to the adapter-minted source hp_max snapshot. It is
    // deliberately independent from the Native/Engine row's public maxHP.
    if (scaleValue.status !== 'data' || typeof scaleValue.value !== 'number'
        || !ACTOR_OBSERVATION_NUMBER_IS_FINITE(scaleValue.value) || scaleValue.value <= 0) return reject('maxhp_scale_value');
    maxHpScaleProof = actorObservationFreeze({
      sourceField: 'hp_max', sourcePath: expectedScalePath, state: scaleState.value,
      stateCategory: 'known', provenance: 'r244_same_response_declared', value: scaleValue.value
    });
  } else if (scaleState.value === 'number_zero') {
    if (scaleValue.status !== 'data' || scaleValue.value !== 0) return reject('maxhp_scale_zero');
    maxHpScaleProof = actorObservationFreeze({
      sourceField: 'hp_max', sourcePath: expectedScalePath, state: scaleState.value,
      stateCategory: 'malformed', provenance: 'r244_same_response_declared'
    });
  } else {
    if (scaleValue.status !== 'missing') return reject('maxhp_scale_unknown_value');
    maxHpScaleProof = actorObservationFreeze({
      sourceField: 'hp_max', sourcePath: expectedScalePath, state: scaleState.value,
      stateCategory: actorObservationCombatProfileStateCategory(scaleState.value),
      provenance: 'r244_same_response_declared'
    });
  }
  ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(fieldProofs, 'maxHpScale', {
    configurable: false, enumerable: true, writable: false, value: maxHpScaleProof
  });
  return fieldProofs;
}

function projectActorPrivateCombatProfile(unit) {
  const sourceStatesRead = actorObservationReadOwnDataField(unit, 'sourceFieldStates');
  const sourceStates = sourceStatesRead.status === 'data' && sourceStatesRead.value
      && typeof sourceStatesRead.value === 'object' && !ACTOR_OBSERVATION_ARRAY_IS_ARRAY(sourceStatesRead.value)
    ? sourceStatesRead.value : null;
  let originalSourceLedgerStatus;
  try {
    originalSourceLedgerStatus = ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_SOURCE_LEDGER_STATUS, [unit]
    );
  } catch (_reflectionError) {
    originalSourceLedgerStatus = 'reflection_error';
  }
  // A safe snapshot always contains a reconstructed sourceFieldStates object.
  // Consult the private origin marker so an originally absent ledger remains
  // absent for simulator-owned training worlds.
  const sourceStatesAuthoritative = originalSourceLedgerStatus === 'present'
    || (originalSourceLedgerStatus === undefined && sourceStatesRead.status === 'data' && sourceStates);
  const sourceLedgerUninspectable = originalSourceLedgerStatus !== undefined
    && originalSourceLedgerStatus !== 'present' && originalSourceLedgerStatus !== 'absent';
  const currentCombatProfileRead = actorObservationReadOwnDataField(unit, 'currentCombatProfile');
  const profileSourceStatesRead = sourceStatesAuthoritative
    ? sourceStatesRead : { status: 'missing', value: undefined };
  const r244Proofs = actorObservationReadR244ProfileMetadata(
    unit, profileSourceStatesRead, sourceStatesAuthoritative ? sourceStates : null,
    currentCombatProfileRead
  );
  // A present but invalid R244 profile is not an invitation to fall back to
  // the still-present sourceFieldStates numbers. That would let a side-moved,
  // stale or malformed profile be consumed as trusted owner-private evidence.
  // Legacy/simulator rows may still use explicitly labelled state projections
  // when no currentCombatProfile was supplied at all.
  const currentCombatProfilePresent = currentCombatProfileRead.status !== 'missing';
  const invalidCurrentCombatProfile = currentCombatProfilePresent && r244Proofs === null;
  const channels = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  let knownCount = 0;
  for (let index = 0; index < R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS.length; index += 1) {
    const spec = R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS[index];
    const valueRead = actorObservationReadOwnDataField(unit, spec.engineField);
    let state;
    if (invalidCurrentCombatProfile) {
      state = 'source_profile_uninspectable';
    } else if (sourceStatesAuthoritative) {
      const sourceStateRead = actorObservationReadOwnDataField(sourceStates, spec.sourceField);
      state = sourceStateRead.status === 'data' && typeof sourceStateRead.value === 'string'
        ? sourceStateRead.value
        : sourceStateRead.status === 'missing' ? 'source_state_missing'
          : sourceStateRead.status === 'accessor' ? 'source_state_accessor' : 'source_state_reflection_error';
    } else if (sourceLedgerUninspectable) {
      state = 'source_state_uninspectable';
    } else {
      state = actorObservationClassifyCombatProfileValue(valueRead);
    }
    const proof = r244Proofs && actorObservationHasOwn(r244Proofs, spec.engineField)
      ? r244Proofs[spec.engineField] : null;
    let value;
    if (state === 'number_zero' || state === 'number_positive') {
      const validNumericValue = valueRead.status === 'data' && typeof valueRead.value === 'number'
        && ACTOR_OBSERVATION_NUMBER_IS_FINITE(valueRead.value) && valueRead.value >= 0
        && (!proof || proof.value === valueRead.value)
        && (state === 'number_zero' ? valueRead.value === 0 : valueRead.value > 0);
      if (!validNumericValue) state = 'source_value_mismatch';
      else { value = valueRead.value; knownCount += 1; }
    }
    const provenance = proof ? 'r244_same_response_declared'
      : invalidCurrentCombatProfile ? 'invalid_r244_profile_uninspectable'
        : sourceStatesAuthoritative ? 'source_field_state_projection'
          : sourceLedgerUninspectable ? 'source_ledger_uninspectable' : 'engine_state_projection';
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(channels, spec.engineField, {
      configurable: false, enumerable: true, writable: false,
      value: actorObservationFreeze({ sourceField: spec.sourceField, sourcePath: proof ? proof.sourcePath : null,
        state, stateCategory: actorObservationCombatProfileStateCategory(state), provenance,
        ...(value === undefined ? {} : { value }) })
    });
  }
  let maxHpScale;
  if (r244Proofs) {
    maxHpScale = r244Proofs.maxHpScale;
  } else {
    const valueRead = actorObservationReadOwnDataField(unit, 'maxHP');
    let state;
    let stateCategory;
    let value;
    let provenance;
    if (invalidCurrentCombatProfile) {
      state = 'source_profile_uninspectable';
      stateCategory = 'uninspectable';
      provenance = 'invalid_r244_profile_uninspectable';
    } else if (sourceStatesAuthoritative) {
      const sourceStateRead = actorObservationReadOwnDataField(sourceStates, 'hp_max');
      state = sourceStateRead.status === 'data' && typeof sourceStateRead.value === 'string'
        ? sourceStateRead.value
        : sourceStateRead.status === 'missing' ? 'source_state_missing'
          : sourceStateRead.status === 'accessor' ? 'source_state_accessor'
            : 'source_state_reflection_error';
      stateCategory = actorObservationCombatProfileStateCategory(state);
      provenance = 'source_field_state_projection';
      if (state === 'number_positive' && valueRead.status === 'data'
          && typeof valueRead.value === 'number'
          && ACTOR_OBSERVATION_NUMBER_IS_FINITE(valueRead.value) && valueRead.value > 0) {
        value = valueRead.value;
      } else if (state === 'number_zero') {
        stateCategory = 'malformed';
      } else if (stateCategory === 'known') {
        stateCategory = 'malformed';
      }
    } else if (sourceLedgerUninspectable) {
      state = 'source_ledger_uninspectable';
      stateCategory = 'uninspectable';
      provenance = 'source_ledger_uninspectable';
    } else {
      state = actorObservationClassifyCombatProfileValue(valueRead);
      stateCategory = state === 'number_positive' ? 'known'
        : state === 'number_zero' ? 'malformed'
          : actorObservationCombatProfileStateCategory(state);
      provenance = 'engine_state_projection';
      if (stateCategory === 'known') value = valueRead.value;
    }
    maxHpScale = actorObservationFreeze({
      sourceField: 'hp_max',
      sourcePath: null,
      state,
      stateCategory,
      provenance,
      ...(value === undefined ? {} : { value })
    });
  }
  return actorObservationFreeze({
    schema: R244_OWNER_PRIVATE_COMBAT_PROFILE_SCHEMA,
    provenance: r244Proofs ? 'r244_same_response_declared'
      : invalidCurrentCombatProfile ? 'invalid_r244_profile_uninspectable'
        : sourceStatesAuthoritative ? 'source_field_state_projection'
          : sourceLedgerUninspectable ? 'source_ledger_uninspectable' : 'engine_state_projection',
    status: knownCount === R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS.length ? 'complete' : 'incomplete',
    knownChannelCount: knownCount, channelCount: R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS.length,
    maxHpScale,
    channels: actorObservationFreeze(channels)
  });
}

function projectUnit(unit, index, actorId, publicFields, actorPrivateFields, refs) {
  const output = {
    ref: refs.get(String(unit.id)),
    side: String(unit.side),
    public: {}
  };
  // Preserve only the two same-response Poison source-state labels consumed by
  // Engine-aligned target policies. Invalid counters are omitted as values but
  // must not become indistinguishable from an actually absent legacy field.
  output.public.poisonStatusKnownness = projectPoisonStatusKnownness(unit);
  for (const field of publicFields) {
    if (!actorObservationHasOwn(unit, field)) continue;
    if (field === 'effects') {
      output.public.effects = projectEffects(unit.effects);
      continue;
    }
    if (field === 'frostfireEffects') {
      output.public.frostfireRemaining = Array.isArray(unit.frostfireEffects)
        ? unit.frostfireEffects.reduce((sum, row) => sum + (Number.isFinite(row?.remainingDamage) ? Math.max(0, row.remainingDamage) : 0), 0)
        : 0;
      continue;
    }
    const rawValue = unit[field];
    // A null Taunt source is an observed member of the expired (0, false, null)
    // tuple, not a missing scalar. Preserve that distinction in the public view.
    if (field === 'tauntSource' && rawValue === null) {
      output.public[field] = null;
      continue;
    }
    const value = safeScalar(rawValue);
    if (value !== undefined || actorObservationSetHas(ADVANCED_RESOURCE_OBSERVATION_FIELDS, field)) {
      output.public[field] = value;
    }
  }
  if (String(unit.id) === String(actorId)) {
    output.actorPrivate = {};
    for (const field of actorPrivateFields) {
      const value = safeScalar(unit[field]);
      if (value !== undefined) output.actorPrivate[field] = value;
    }
    for (const field of ACTOR_PRIVATE_RUNTIME_FIELDS) {
      if (field === 'armorPenBuff' && !hasCompletePartyArmorPenSourceState(unit)) continue;
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(unit, field);
      } catch (_reflectionError) {
        descriptor = null;
      }
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) continue;
      const value = safeScalar(descriptor.value);
      if (value !== undefined) output.actorPrivate[field] = value;
    }
    // This sidecar exists only on the active actor's own observation row.
    output.actorPrivateProfile = projectActorPrivateCombatProfile(unit);
    const currentCombatProfile = actorObservationReadOwnDataField(unit, 'currentCombatProfile');
    const responseBinding = ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING, [unit]
    );
    const sourceRosterSide = ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE, [unit]
    );
    const bindingTrace = ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING_TRACE, [unit]
    );
    if (bindingTrace) {
      bindingTrace.actorRowProfilePresent = currentCombatProfile.status === 'data';
      bindingTrace.actorProfileProvenance = output.actorPrivateProfile.provenance;
      bindingTrace.actorProfileValidationFailure = ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_VALIDATION_FAILURE, [unit]
      ) || null;
      bindingTrace.actorSourceSideMatchesBinding = Boolean(responseBinding
        && responseBinding.actorSide === sourceRosterSide);
    }
    // The adapter validates the original profile object before this
    // snapshot. The actor-observable row intentionally contains a detached
    // own-data clone, which projectActorPrivateCombatProfile revalidates
    // field-by-field against that opaque response capability. Do not compare
    // the cloned profile reference to the adapter's pre-clone object.
    // Carry canonical source side privately; the public row is redacted.
    if (output.actorPrivateProfile.provenance === 'r244_same_response_declared'
        && currentCombatProfile.status === 'data'
        && responseBinding && responseBinding.sourceResponseIdentity
        && responseBinding.actorSide === sourceRosterSide) {
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET,
        ACTOR_OBSERVABLE_R244_PROFILE_BINDING,
        [output, responseBinding]
      );
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET,
        ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE,
        [output, sourceRosterSide]
      );
      if (bindingTrace) bindingTrace.actorRowCapabilityPresent = true;
    }
    if (bindingTrace) {
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING_TRACE,
        [output, bindingTrace]
      );
    }
  }
  return output;
}

function getActorObservableR244ProfileBindingTransferDiagnostics(observation) {
  const perspectiveField = actorObservationReadOwnDataField(observation, 'perspective');
  const actorRefField = perspectiveField.status === 'data'
    ? actorObservationReadOwnDataField(perspectiveField.value, 'actorRef')
    : { status: perspectiveField.status, value: undefined };
  const unitsField = actorObservationReadOwnDataField(observation, 'units');
  if (actorRefField.status !== 'data' || typeof actorRefField.value !== 'string'
      || unitsField.status !== 'data' || !ACTOR_OBSERVATION_ARRAY_IS_ARRAY(unitsField.value)) return null;
  const lengthField = actorObservationReadOwnDataField(unitsField.value, 'length');
  if (lengthField.status !== 'data' || !ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(lengthField.value)
      || lengthField.value < 1 || lengthField.value > ACTOR_OBSERVATION_MAX_ROSTER_ROWS) return null;
  let actorRow = null;
  let matches = 0;
  for (let index = 0; index < lengthField.value; index += 1) {
    const rowField = actorObservationReadOwnDataField(unitsField.value, String(index));
    if (rowField.status !== 'data' || !rowField.value || typeof rowField.value !== 'object') return null;
    const refField = actorObservationReadOwnDataField(rowField.value, 'ref');
    if (refField.status === 'data' && refField.value === actorRefField.value) {
      actorRow = rowField.value;
      matches += 1;
    }
  }
  if (matches !== 1) return null;
  const trace = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING_TRACE, [actorRow]
  );
  return trace ? actorObservationFreeze({
    adapterCapabilityPresent: trace.adapterCapabilityPresent === true,
    safeUnitCapabilityPresent: trace.safeUnitCapabilityPresent === true,
    selectorActorIdentityMatches: trace.selectorActorIdentityMatches === true,
    projectedUnitCapabilityPresent: trace.projectedUnitCapabilityPresent === true,
    actorRowProfilePresent: trace.actorRowProfilePresent === true,
    actorProfileProvenance: typeof trace.actorProfileProvenance === 'string'
      ? trace.actorProfileProvenance : 'uninspectable',
    actorProfileValidationFailure: typeof trace.actorProfileValidationFailure === 'string'
      ? trace.actorProfileValidationFailure : null,
    actorSourceSideMatchesBinding: trace.actorSourceSideMatchesBinding === true,
    actorRowCapabilityPresent: trace.actorRowCapabilityPresent === true
  }) : null;
}

function resolveActorObservableR244ProfileBinding(observation) {
  const perspectiveField = actorObservationReadOwnDataField(observation, 'perspective');
  const actorRefField = perspectiveField.status === 'data'
    ? actorObservationReadOwnDataField(perspectiveField.value, 'actorRef')
    : { status: perspectiveField.status, value: undefined };
  const sideField = perspectiveField.status === 'data'
    ? actorObservationReadOwnDataField(perspectiveField.value, 'side')
    : { status: perspectiveField.status, value: undefined };
  const unitsField = actorObservationReadOwnDataField(observation, 'units');
  if (actorRefField.status !== 'data' || typeof actorRefField.value !== 'string'
      || sideField.status !== 'data' || sideField.value !== 'self'
      || unitsField.status !== 'data' || !ACTOR_OBSERVATION_ARRAY_IS_ARRAY(unitsField.value)) return null;
  const lengthField = actorObservationReadOwnDataField(unitsField.value, 'length');
  if (lengthField.status !== 'data' || !ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(lengthField.value)
      || lengthField.value < 1 || lengthField.value > ACTOR_OBSERVATION_MAX_ROSTER_ROWS) return null;
  let actorRow = null;
  let matches = 0;
  for (let index = 0; index < lengthField.value; index += 1) {
    const rowField = actorObservationReadOwnDataField(unitsField.value, String(index));
    if (rowField.status !== 'data' || !rowField.value || typeof rowField.value !== 'object') return null;
    const refField = actorObservationReadOwnDataField(rowField.value, 'ref');
    if (refField.status === 'data' && refField.value === actorRefField.value) {
      actorRow = rowField.value;
      matches += 1;
    }
  }
  if (matches !== 1) return null;
  const side = actorObservationReadOwnDataField(actorRow, 'side');
  const profileField = actorObservationReadOwnDataField(actorRow, 'actorPrivateProfile');
  const profileSchema = profileField.status === 'data'
    ? actorObservationReadOwnDataField(profileField.value, 'schema')
    : { status: profileField.status, value: undefined };
  const profileProvenance = profileField.status === 'data'
    ? actorObservationReadOwnDataField(profileField.value, 'provenance')
    : { status: profileField.status, value: undefined };
  const sourceRosterSide = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE, [actorRow]
  );
  if (side.status !== 'data' || side.value !== 'self'
      || (sourceRosterSide !== 'ally' && sourceRosterSide !== 'enemy')
      || profileSchema.status !== 'data'
      || profileSchema.value !== R244_OWNER_PRIVATE_COMBAT_PROFILE_SCHEMA
      || profileProvenance.status !== 'data'
      || profileProvenance.value !== 'r244_same_response_declared') return null;
  const binding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING, [actorRow]
  );
  if (!binding || !binding.sourceResponseIdentity
      || typeof binding.sourceResponseIdentity !== 'object'
      || binding.actorSide !== sourceRosterSide
      || (typeof binding.matchId !== 'string' && typeof binding.matchId !== 'number')
      || !ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(binding.turnNo) || binding.turnNo < 0
      || !ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(binding.lastLogId) || binding.lastLogId < 0
      || typeof binding.actorUnitKey !== 'string' || binding.actorUnitKey.length === 0
      || typeof binding.viewerUserId !== 'string' || binding.viewerUserId.length === 0
      || typeof binding.pageUserId !== 'string' || binding.pageUserId.length === 0
      || typeof binding.pageUserIdType !== 'string' || binding.pageUserIdType.length === 0) return null;
  return binding;
}

function readCurrentViewerPrivateEffectState(observation) {
  const binding = resolveActorObservableR244ProfileBinding(observation);
  const unavailable = bindingStatus => {
    const fields = ACTOR_OBSERVATION_OBJECT_CREATE(null);
    for (let index = 0; index < R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS.length; index += 1) {
      const spec = R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS[index];
      ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(fields, spec.engineField, {
        configurable: false, enumerable: true, writable: false,
        value: actorObservationFreeze({ category: 'uninspectable', value: 0 })
      });
    }
    return actorObservationFreeze({
      schema: R244_OWNER_PRIVATE_EFFECT_STATE_SCHEMA,
      bindingStatus,
      fields: actorObservationFreeze(fields)
    });
  };
  if (!binding) return unavailable('unavailable');

  const snapshotRead = actorObservationReadOwnDataField(binding, 'ownerPrivateEffectStateSnapshot');
  if (snapshotRead.status !== 'data' || !snapshotRead.value
      || typeof snapshotRead.value !== 'object'
      || ACTOR_OBSERVATION_ARRAY_IS_ARRAY(snapshotRead.value)) return unavailable('uninspectable');
  const snapshot = snapshotRead.value;
  const read = field => actorObservationReadOwnDataField(snapshot, field);
  const schema = read('schema');
  const source = read('source');
  const temporalScope = read('temporalScope');
  const matchId = read('matchId');
  const turnNo = read('turnNo');
  const lastLogId = read('lastLogId');
  const actorUnitKey = read('actorUnitKey');
  const actorSide = read('actorSide');
  const position = read('position');
  const fieldsRead = read('fields');
  if (schema.status !== 'data' || schema.value !== 'veyra.current_viewer_effect_state.r244.v1'
      || source.status !== 'data' || source.value !== 'pvp_battle_state.php'
      || temporalScope.status !== 'data' || temporalScope.value !== 'current_same_response_roster_snapshot'
      || matchId.status !== 'data' || matchId.value !== binding.matchId
      || turnNo.status !== 'data' || turnNo.value !== binding.turnNo
      || lastLogId.status !== 'data' || lastLogId.value !== binding.lastLogId
      || actorUnitKey.status !== 'data' || actorUnitKey.value !== binding.actorUnitKey
      || actorSide.status !== 'data' || actorSide.value !== binding.actorSide
      || position.status !== 'data' || position.value !== binding.position
      || fieldsRead.status !== 'data' || !ACTOR_OBSERVATION_ARRAY_IS_ARRAY(fieldsRead.value)) {
    return unavailable('uninspectable');
  }
  const length = actorObservationReadOwnDataField(fieldsRead.value, 'length');
  if (length.status !== 'data'
      || length.value !== R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS.length) return unavailable('uninspectable');

  const projectedFields = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  for (let index = 0; index < R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS.length; index += 1) {
    const spec = R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS[index];
    const slot = actorObservationReadOwnDataField(fieldsRead.value, String(index));
    if (slot.status !== 'data' || !slot.value || typeof slot.value !== 'object'
        || ACTOR_OBSERVATION_ARRAY_IS_ARRAY(slot.value)) return unavailable('uninspectable');
    const fieldRead = actorObservationReadOwnDataField(slot.value, 'engineField');
    const sourceRead = actorObservationReadOwnDataField(slot.value, 'sourceField');
    const pathRead = actorObservationReadOwnDataField(slot.value, 'sourcePath');
    const stateRead = actorObservationReadOwnDataField(slot.value, 'state');
    const hasValueRead = actorObservationReadOwnDataField(slot.value, 'hasOwnDataValue');
    const valueRead = actorObservationReadOwnDataField(slot.value, 'value');
    const expectedPath = 'teams.' + binding.actorSide
      + '.players_by_num.' + binding.position + '.' + spec.sourceField;
    if (fieldRead.status !== 'data' || fieldRead.value !== spec.engineField
        || sourceRead.status !== 'data' || sourceRead.value !== spec.sourceField
        || pathRead.status !== 'data' || pathRead.value !== expectedPath
        || stateRead.status !== 'data' || typeof stateRead.value !== 'string'
        || hasValueRead.status !== 'data' || typeof hasValueRead.value !== 'boolean') {
      return unavailable('uninspectable');
    }

    const sourceState = stateRead.value;
    const hasOwnDataValue = hasValueRead.value;
    let category = 'uninspectable';
    let value = 0;
    if (!hasOwnDataValue) {
      if (valueRead.status !== 'missing') return unavailable('uninspectable');
      if (sourceState === 'absent') category = 'missing';
      else if (sourceState === 'accessor') category = 'accessor';
      else if (sourceState === 'inherited') category = 'inherited';
    } else if (valueRead.status !== 'data') {
      // Own object/function fields are deliberately not retained in the
      // capability; their classifier state remains a malformed source value.
      if (['empty_array', 'nonempty_array', 'empty_object', 'nonempty_object',
        'malformed_type', 'non_finite_number', 'number_negative', 'empty_string',
        'nonempty_string', 'undefined'].includes(sourceState)) category = 'malformed';
    } else {
      const sourceValue = valueRead.value;
      if (sourceValue === null && sourceState === 'null') {
        category = 'null';
      } else if (spec.valueKind === 'nonnegative_integer'
          && typeof sourceValue === 'number'
          && ACTOR_OBSERVATION_NUMBER_IS_SAFE_INTEGER(sourceValue) && sourceValue >= 0
          && sourceState === (sourceValue === 0 ? 'number_zero' : 'number_positive')) {
        category = 'known';
        value = sourceValue;
      } else if (spec.valueKind === 'nonnegative_number'
          && typeof sourceValue === 'number'
          && ACTOR_OBSERVATION_NUMBER_IS_FINITE(sourceValue) && sourceValue >= 0
          && sourceState === (sourceValue === 0 ? 'number_zero' : 'number_positive')) {
        category = 'known';
        value = sourceValue;
      } else if (spec.valueKind === 'boolean' && typeof sourceValue === 'boolean'
          && sourceState === (sourceValue ? 'boolean_true' : 'boolean_false')) {
        category = sourceValue ? 'true' : 'false';
        value = sourceValue ? 1 : 0;
      } else if (spec.valueKind === 'taunt_source' && typeof sourceValue === 'string'
          && sourceState === 'nonempty_string'
          && spec.allowedValues.indexOf(sourceValue) !== -1) {
        category = sourceValue === 'Taunt' ? 'taunt'
          : sourceValue === 'Rampage Howl' ? 'rampage_howl' : 'observed';
      } else {
        category = 'malformed';
      }
    }
    ACTOR_OBSERVATION_OBJECT_DEFINE_PROPERTY(projectedFields, spec.engineField, {
      configurable: false, enumerable: true, writable: false,
      value: actorObservationFreeze({ category, value })
    });
  }
  return actorObservationFreeze({
    schema: R244_OWNER_PRIVATE_EFFECT_STATE_SCHEMA,
    bindingStatus: 'bound',
    fields: actorObservationFreeze(projectedFields)
  });
}

function getActorObservableR244ProfileBinding(observation) {
  const binding = resolveActorObservableR244ProfileBinding(observation);
  if (!binding) return null;
  // Keep the opaque SourceResponseIdentity token inside this module's
  // WeakMap boundary. Diagnostics expose only non-identifying watermarks.
  return actorObservationFreeze({
    source: 'r244_same_response_current_viewer_actor_profile',
    matchId: binding.matchId,
    turnNo: binding.turnNo,
    lastLogId: binding.lastLogId,
    actorUnitKey: binding.actorUnitKey,
    actorSide: binding.actorSide,
    viewerUserId: binding.viewerUserId,
    pageUserId: binding.pageUserId,
    pageUserIdType: binding.pageUserIdType
  });
}

function projectActorKnownSkills(skills) {
  if (skills == null) return [];

  // This optional provider is an ingress boundary, not a trusted POJO.
  // Snapshot only the dense array slots and the seven supported skill fields
  // as own data descriptors; never invoke array-index, name or cooldown
  // accessors, and never promote inherited values into current skill state.
  let isSkillArray;
  let lengthDescriptor;
  try {
    isSkillArray = Array.isArray(skills);
    if (isSkillArray) lengthDescriptor = Object.getOwnPropertyDescriptor(skills, 'length');
  } catch (_reflectionError) {
    throw new TypeError('actorKnownSkills could not be descriptor-snapshotted');
  }
  if (!isSkillArray || !lengthDescriptor
      || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
      || !Number.isSafeInteger(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > 512) {
    throw new TypeError('actorKnownSkills must be a bounded dense array of own-data entries');
  }

  const ownDataValue = (record, field, label) => {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(record, field);
    } catch (_reflectionError) {
      throw new TypeError(label + ' could not be descriptor-snapshotted');
    }
    if (!descriptor || !descriptor.enumerable
        || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return undefined;
    return descriptor.value;
  };

  const projectedSkills = [];
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const label = 'actorKnownSkills[' + index + ']';
    let slot;
    try {
      slot = Object.getOwnPropertyDescriptor(skills, String(index));
    } catch (_reflectionError) {
      throw new TypeError(label + ' could not be descriptor-snapshotted');
    }
    if (!slot || !slot.enumerable || !Object.prototype.hasOwnProperty.call(slot, 'value')) {
      throw new TypeError(label + ' must be a dense own-data entry');
    }

    const skill = slot.value;
    if (typeof skill === 'string') {
      projectedSkills.push({ index, name: skill });
      continue;
    }
    let skillIsArray;
    try {
      skillIsArray = Array.isArray(skill);
    } catch (_reflectionError) {
      throw new TypeError(label + ' could not be descriptor-snapshotted');
    }
    if (skill == null || typeof skill !== 'object' || skillIsArray) {
      throw new TypeError(label + ' must be a skill name or object with own data name');
    }

    const name = ownDataValue(skill, 'name', label) ?? ownDataValue(skill, 'skillName', label);
    if (typeof name !== 'string' || !name.trim()) {
      throw new TypeError(label + ' must be a skill name or object with own data name');
    }

    const projected = { index, skillName: name };
    for (const field of ['available', 'cooldownRemaining', 'chargesRemaining', 'tokenCost', 'resourceCost', 'mode']) {
      const value = safeScalar(ownDataValue(skill, field, label));
      if (value !== undefined) projected[field] = value;
    }
    projectedSkills.push(projected);
  }
  return projectedSkills;
}

function targetRef(targetId, refs) {
  if (targetId == null) return null;
  return refs.get(String(targetId)) ?? null;
}

function projectLegalActions(
  actions, refs, actorSide = 'self', actorId = null, ownerProfileBinding = null
) {
  if (!Array.isArray(actions)) throw new TypeError('legalActions must be an array');
  return actions.map((action, index) => {
    const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
    const projected = {
      handle: `candidate:${index}`,
      skill: typeof skillName === 'string' ? skillName : null,
      kind: safeScalar(action.kind ?? action.type ?? action.skill?.kind) ?? 'attack',
      target: targetRef(action.targetId ?? action.target?.id, refs),
      ...(action.outcomeStatus === 'unresolved' ? {
        outcomeStatus: 'unresolved',
        outcomeReasonCode: safeScalar(action.outcomeReasonCode) ?? null,
        outcomeUnresolvedInputs: Array.isArray(action.outcomeUnresolvedInputs)
          ? action.outcomeUnresolvedInputs.filter(value => typeof value === 'string').slice() : []
      } : {})
    };
    for (const field of ['mode', 'variant', 'targetCount', 'cost', 'tokenCost', 'resourceCost']) {
      const value = safeScalar(action[field] ?? action.skill?.[field]);
      if (value !== undefined) projected[field] = value;
    }
    if (skillName === 'Heal') {
      for (const field of ['healMultiplier', 'healMultiplierComplete', 'healMultiplierStage']) {
        let descriptor;
        try { descriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(action, field); }
        catch (_reflectionError) { descriptor = null; }
        if (!descriptor || descriptor.enumerable !== true
            || !actorObservationHasOwn(descriptor, 'value')) continue;
        const value = descriptor.value;
        const validType = field === 'healMultiplier' ? typeof value === 'number'
          : field === 'healMultiplierComplete' ? typeof value === 'boolean' : typeof value === 'string';
        if (validType) projected[field] = value;
      }
    }
    // Preserve a non-sensitive disposition for the source slot. The reducer
    // operands themselves cross this boundary only when a complete own-data
    // snapshot succeeded; invalid transition metadata never removes a legal
    // candidate and never masquerades as an explicit no-transition action.
    const resourceTransitionInfo = actorObservationResourceTransitionInfo(action);
    projected.resourceTransitionState = resourceTransitionInfo.state;
    if (resourceTransitionInfo.state === 'explicit_null') {
      projected.resourceTransition = null;
    } else if (resourceTransitionInfo.state === 'own_data_valid') {
      projected.resourceTransition = resourceTransitionInfo.value;
    }
    ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_SET,
      ACTOR_OBSERVATION_RESOURCE_TRANSITION_STATUS_BY_ACTION,
      [projected, resourceTransitionInfo]
    );
    if (Array.isArray(action.targetIds)) {
      projected.targets = action.targetIds.map(id => targetRef(id, refs)).filter(Boolean);
    }
    // Aegis alternatives can share the same enemy target while protecting
    // different one- or two-ally sets. Expose those choices as side-local
    // structural refs so an actor policy can distinguish the actual legal
    // alternatives without receiving participant IDs or hidden roster data.
    if (skillName === 'Aegis Intervention') {
      const recipientIds = action.riderOutcomes?.aegisProtection?.recipientIds;
      if (!Array.isArray(recipientIds) || recipientIds.length < 1 || recipientIds.length > 2
          || recipientIds.some(id => id == null || !String(id).trim())
          || actorObservationSetFromArray(recipientIds.map(String)).size !== recipientIds.length) {
        const error = new TypeError('Aegis Intervention actor-observable candidate requires one or two unique explicit recipient IDs');
        error.code = 'STRATEGIC_OBSERVATION_AEGIS_RECIPIENTS_INVALID';
        throw error;
      }
      const recipientRefs = recipientIds.map(id => targetRef(String(id), refs));
      const actorSidePrefix = `${String(actorSide)}:`;
      if (recipientRefs.some(ref => ref == null || !ref.startsWith(actorSidePrefix))) {
        const error = new TypeError('Aegis Intervention actor-observable recipients must map to the actor side structural slots');
        error.code = 'STRATEGIC_OBSERVATION_AEGIS_RECIPIENTS_UNMAPPED';
        throw error;
      }
      projected.aegisRecipientRefs = recipientRefs;
    } else if (action.riderOutcomes?.aegisProtection != null) {
      const error = new TypeError('Aegis protection recipient metadata is only valid on Aegis Intervention candidates');
      error.code = 'STRATEGIC_OBSERVATION_AEGIS_SKILL_MISMATCH';
      throw error;
    }
    // The raw descriptor stays on the Native action only. Attach a separate
    // private readiness record to this structural candidate when the action
    // belongs to the controlled actor and shares its exact response token.
    const actionActorId = actorObservationOwnDataValue(action, 'actorId');
    if (ownerProfileBinding && actionActorId != null
        && String(actionActorId) === String(actorId) && typeof skillName === 'string') {
      const readiness = CurrentViewerSkillDescriptorMetadataR422.readBoundCurrentViewerSkillReadiness(
        action, ownerProfileBinding, ownerProfileBinding.actorId, skillName
      );
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R422_READINESS_BY_ACTION,
        [projected, actorObservationFreeze({
          sourceResponseIdentity: ownerProfileBinding.sourceResponseIdentity,
          readiness
        })]
      );
      const tokenDescriptorObservations =
        CurrentViewerSkillDescriptorMetadataR422.readBoundCurrentViewerTokenDescriptorObservations(
          action, ownerProfileBinding, ownerProfileBinding.actorId, skillName
        );
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R422_TOKEN_DESCRIPTOR_BY_ACTION,
        [projected, actorObservationFreeze({
          sourceResponseIdentity: ownerProfileBinding.sourceResponseIdentity,
          tokenDescriptorObservations
        })]
      );
      const allowedModesObservation =
        CurrentViewerSkillDescriptorMetadataR422.readBoundCurrentViewerSkillAllowedModes(
          action, ownerProfileBinding, ownerProfileBinding.actorId, skillName
        );
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R422_ALLOWED_MODES_BY_ACTION,
        [projected, actorObservationFreeze({
          sourceResponseIdentity: ownerProfileBinding.sourceResponseIdentity,
          allowedModesObservation
        })]
      );
      const resourceDescriptorObservations =
        CurrentViewerSkillDescriptorMetadataR422.readBoundCurrentViewerSkillResourceDescriptorObservations(
          action, ownerProfileBinding, ownerProfileBinding.actorId, skillName
        );
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R422_RESOURCE_DESCRIPTOR_BY_ACTION,
        [projected, actorObservationFreeze({
          sourceResponseIdentity: ownerProfileBinding.sourceResponseIdentity,
          resourceDescriptorObservations
        })]
      );
    }
    return projected;
  });
}

function projectPublicEvent(event, refs) {
  if (!isRecord(event)) return null;
  const projected = {};
  const eventKind = actorObservationOwnDataValue(event, 'kind');
  // Skill-derived attribution requires an explicitly recognized action row.
  // Missing, accessor-backed, malformed and unknown kinds fail closed; an
  // own public skillName scalar remains a separate allowlisted field.
  const skillDerivedLabelAllowed = eventKind === 'attack'
    || eventKind === 'support'
    || eventKind === 'npc_support'
    || eventKind === 'heal'
    || eventKind === 'revive'
    || eventKind === 'splash'
    || eventKind === 'npc_skill_damage';
  for (const field of PUBLIC_EVENT_FIELDS) {
    const value = safeScalar(actorObservationOwnDataValue(event, field));
    if (value !== undefined) projected[field] = value;
  }
  const actor = targetRef(actorObservationOwnDataValue(event, 'actorId'), refs);
  const target = targetRef(actorObservationOwnDataValue(event, 'targetId'), refs);
  if (actor) projected.actorRef = actor;
  if (target) projected.targetRef = target;
  // A passive/status row may name the skill that produced a public effect.
  // Skill labels are read only from own data descriptors; getters and Proxy
  // get traps are never invoked. Existing source-backed skillName remains
  // admissible, while underlying private skill attribution is suppressed for
  // effect-only observations.
  const skillValue = actorObservationOwnDataValue(event, 'skill');
  if (skillDerivedLabelAllowed) {
    if (typeof skillValue === 'string') projected.skillName ??= skillValue;
    else if (skillValue && typeof skillValue === 'object') {
      const nestedName = actorObservationOwnDataValue(skillValue, 'name');
      if (typeof nestedName === 'string') projected.skillName ??= nestedName;
    }
  }
  const effect = actorObservationOwnDataValue(event, 'effect');
  if (typeof effect === 'string') projected.effectName ??= effect;
  if (ACTOR_OBSERVATION_OBJECT_KEYS(projected).length === 0) return null;
  return projected;
}

function projectSchedulerState(schedulerState, refs) {
  if (schedulerState == null) return null;
  if (!isRecord(schedulerState) || schedulerState.schema !== 'veyra.turn-cycle.v1') {
    throw new TypeError('schedulerState must be an exact R351 cycle-frozen scheduler snapshot');
  }
  if (!Array.isArray(schedulerState.order) || schedulerState.order.length !== refs.size
      || !Array.isArray(schedulerState.eligibleActorIds)
      || !Number.isInteger(schedulerState.currentIndex)
      || schedulerState.currentIndex < 0 || schedulerState.currentIndex >= schedulerState.order.length
      || !Number.isInteger(schedulerState.cycleNumber) || schedulerState.cycleNumber < 0) {
    throw new TypeError('schedulerState has an incomplete cycle order, cursor, eligibility set, or cycle number');
  }
  const order = schedulerState.order.map(id => targetRef(id, refs));
  if (order.some(ref => !ref) || actorObservationSetFromArray(order).size !== order.length || order.length !== refs.size
      || [...refs.values()].some(ref => !order.includes(ref))) {
    throw new RangeError('schedulerState order must cover every structural combatant exactly once');
  }
  const eligibleIds = schedulerState.eligibleActorIds.map(String);
  if (actorObservationSetFromArray(eligibleIds).size !== eligibleIds.length
      || eligibleIds.some(id => !schedulerState.order.some(orderId => String(orderId) === id))) {
    throw new RangeError('schedulerState eligibleActorIds must be a unique subset of its exact initiative order');
  }
  const pending = schedulerState.pendingTurnGrant ?? null;
  let currentActorId;
  let pendingTurnGrant = null;
  if (pending == null) {
    currentActorId = String(schedulerState.order[schedulerState.currentIndex]);
    if (String(schedulerState.currentActorId) !== currentActorId) {
      throw new RangeError('schedulerState currentActorId does not match its cursor');
    }
  } else {
    if (!isRecord(pending) || pending.kind !== 'revive_immediate'
        || pending.actorId == null || pending.resumeAfterActorId == null
        || typeof pending.cycleEligibleBeforeGrant !== 'boolean') {
      throw new TypeError('schedulerState pendingTurnGrant is not a supported Revive immediate-turn grant');
    }
    currentActorId = String(pending.actorId);
    if (String(schedulerState.currentActorId) !== currentActorId
        || String(pending.resumeAfterActorId) !== String(schedulerState.order[schedulerState.currentIndex])) {
      throw new RangeError('schedulerState pending Revive grant conflicts with its frozen-cycle cursor');
    }
    if (!pending.cycleEligibleBeforeGrant || eligibleIds.includes(currentActorId)) {
      throw new RangeError('schedulerState pending Revive grant has inconsistent pre-grant eligibility');
    }
    pendingTurnGrant = {
      kind: 'revive_immediate',
      actorRef: targetRef(currentActorId, refs),
      resumeAfterActorRef: targetRef(pending.resumeAfterActorId, refs),
      cycleEligibleBeforeGrant: true
    };
  }
  const currentActorRef = targetRef(currentActorId, refs);
  if (!currentActorRef) throw new RangeError('schedulerState current actor is not in the combat roster');
  return {
    schema: 'veyra_cycle_frozen_scheduler_observation_v1',
    orderRefs: order,
    currentIndex: schedulerState.currentIndex,
    currentActorRef,
    cycleNumber: schedulerState.cycleNumber,
    eligibleActorRefs: schedulerState.order.filter(id => eligibleIds.includes(String(id))).map(id => targetRef(id, refs)),
    pendingTurnGrant
  };
}

function projectTurnObservation(turnObservation, refs) {
  const turn = isRecord(turnObservation) ? turnObservation : {};
  const events = Array.isArray(turn.events)
    ? turn.events.map(event => projectPublicEvent(event, refs)).filter(Boolean)
    : [];
  const skippedActorRefs = Array.isArray(turn.skippedActorIds)
    ? turn.skippedActorIds.map(id => targetRef(id, refs)).filter(Boolean)
    : [];
  const projected = { events, skippedActorRefs };
  if (turn.schedulerState != null) projected.scheduler = projectSchedulerState(turn.schedulerState, refs);
  return projected;
}

function projectVeyraDecisionObservation({
  roster,
  actorId,
  legalActions = [],
  turnObservation = null,
  publicHistory = [],
  actorKnownSkills,
  schedulerState = null,
  publicUnitFields = null,
  actorPrivateFields = null
} = {}) {
  if (!Array.isArray(roster) || roster.length < 2) throw new TypeError('roster must contain at least two combatants');
  if (actorId == null || !roster.some(unit => String(unit.id) === String(actorId))) {
    throw new RangeError('actorId must identify a combatant in roster');
  }
  if (!Array.isArray(publicHistory)) throw new TypeError('publicHistory must be an array');
  const safePublicFields = assertAllowedFieldList(publicUnitFields, PUBLIC_UNIT_FIELDS, 'publicUnitFields');
  const safeActorFields = assertAllowedFieldList(actorPrivateFields, ACTOR_PRIVATE_STAT_FIELDS, 'actorPrivateFields');
  const refs = makeUnitRefs(roster);
  const actorIndex = roster.findIndex(unit => String(unit.id) === String(actorId));
  const actor = roster[actorIndex];
  const ownerProfileBinding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING, [actor]
  ) || null;
  return {
    schema: 'veyra_decision_observation_v1',
    perspective: {
      actorRef: refs.get(String(actor.id)),
      side: String(actor.side)
    },
    units: roster.map((unit, index) => projectUnit(unit, index, actorId, safePublicFields, safeActorFields, refs)),
    actorKnownSkillsObserved: (() => {
      try {
        return Array.isArray(actorKnownSkills);
      } catch (_reflectionError) {
        throw new TypeError('actorKnownSkills could not be descriptor-snapshotted');
      }
    })(),
    actorKnownSkills: projectActorKnownSkills(actorKnownSkills),
    legalActions: projectLegalActions(
      legalActions, refs, String(actor.side), actorId, ownerProfileBinding
    ),
    publicHistory: publicHistory.map(event => projectPublicEvent(event, refs)).filter(Boolean),
    turn: projectTurnObservation({ ...(isRecord(turnObservation) ? turnObservation : {}), schedulerState }, refs)
  };
}

function readCurrentViewerSkillReadiness(action, observation) {
  if (!action || typeof action !== 'object') return null;
  const ownerProfileBinding = resolveActorObservableR244ProfileBinding(observation);
  if (!ownerProfileBinding) return null;
  const binding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R422_READINESS_BY_ACTION, [action]
  );
  if (!binding || !binding.sourceResponseIdentity
      || binding.sourceResponseIdentity !== ownerProfileBinding.sourceResponseIdentity) return null;
  return binding.readiness;
}

function readCurrentViewerTokenDescriptorObservations(action, observation) {
  if (!action || typeof action !== 'object') return null;
  const ownerProfileBinding = resolveActorObservableR244ProfileBinding(observation);
  if (!ownerProfileBinding) return null;
  const binding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R422_TOKEN_DESCRIPTOR_BY_ACTION, [action]
  );
  if (!binding || !binding.sourceResponseIdentity) return null;
  if (binding.sourceResponseIdentity !== ownerProfileBinding.sourceResponseIdentity) {
    return {
      bindingStatus: 'stale',
      freeTokenChance: { category: 'uninspectable', value: 0 },
      freeTokenChanceMode: { category: 'uninspectable', value: 0 }
    };
  }
  return binding.tokenDescriptorObservations;
}


function readCurrentViewerSkillAllowedModes(action, observation) {
  if (!action || typeof action !== 'object') return null;
  const ownerProfileBinding = resolveActorObservableR244ProfileBinding(observation);
  if (!ownerProfileBinding) return null;
  const binding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R422_ALLOWED_MODES_BY_ACTION, [action]
  );
  if (!binding || !binding.sourceResponseIdentity) return null;
  if (binding.sourceResponseIdentity !== ownerProfileBinding.sourceResponseIdentity) {
    return {
      bindingStatus: 'stale',
      category: 'uninspectable',
      includesSolo: false,
      includesTeam: false,
      includesOther: false,
      valueCount: 0
    };
  }
  return binding.allowedModesObservation;
}

function readCurrentViewerSkillResourceDescriptorObservations(action, observation) {
  if (!action || typeof action !== 'object') return null;
  const ownerProfileBinding = resolveActorObservableR244ProfileBinding(observation);
  if (!ownerProfileBinding) return null;
  const binding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R422_RESOURCE_DESCRIPTOR_BY_ACTION, [action]
  );
  if (!binding || !binding.sourceResponseIdentity) return null;
  if (binding.sourceResponseIdentity !== ownerProfileBinding.sourceResponseIdentity) {
    return {
      bindingStatus: 'stale',
      descriptorResourceCost: { category: 'uninspectable', value: 0, sourceState: 'not_reported' },
      requiresFullResource: { category: 'uninspectable', value: 0, sourceState: 'not_reported' }
    };
  }
  return binding.resourceDescriptorObservations;
}

function deepFreezeSelectorInput(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    actorObservationFreeze(value);
    for (const child of Object.values(value)) deepFreezeSelectorInput(child);
  }
  return value;
}

// The selector boundary is shared by counterfactual training and the live
// decision path. Native identities/action metadata are replaced by structural
// refs/handles before any learned feature callback is invoked.
function cloneActorObservableLegalAction(action) {
  if (!action || typeof action !== 'object') return ACTOR_OBSERVATION_STRUCTURED_CLONE(action);

  // structuredClone reads enumerable getters. Inspect and snapshot the
  // resourceTransition slot before cloning the rest of the action. Keep its
  // bounded disposition in a private WeakMap so caller-supplied sidecar fields
  // cannot forge knownness or cross into the actor-observable projection.
  const transitionInfo = actorObservationInspectResourceTransition(action);
  actorObservationAssertIntrinsicsIntact();

  const cloneSource = ACTOR_OBSERVATION_OBJECT_CREATE(null);
  // Object.keys() invokes [[GetOwnProperty]] for every own key and would call a
  // reflection-failing resourceTransition Proxy trap a second time. The
  // transition slot has already been classified above, so enumerate keys
  // without re-reading its descriptor and skip it before descriptor access.
  const keys = ACTOR_OBSERVATION_REFLECT_OWN_KEYS(action);
  actorObservationAssertIntrinsicsIntact();
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (typeof key !== 'string'
        || key === 'resourceTransition' || key === 'resourceTransitionState') continue;
    const descriptor = ACTOR_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(action, key);
    actorObservationAssertIntrinsicsIntact();
    if (!descriptor || !descriptor.enumerable) continue;
    if (key === 'currentViewerSkillDescriptor' || key === 'legalityEvidence') {
      // Readiness is transferred by its opaque WeakMap capability below.
      // Raw descriptors and their duplicated identity echo do not cross into
      // the detached actor-observable action graph.
      continue;
    }
    if (key === 'healMultiplier' || key === 'healMultiplierComplete'
        || key === 'healMultiplierStage') {
      // Preserve Heal inputs only as primitive own data; never invoke their accessors.
      if (!actorObservationHasOwn(descriptor, 'value')) continue;
      const value = descriptor.value;
      if (value === null || ['number', 'string', 'boolean'].includes(typeof value)) cloneSource[key] = value;
      continue;
    }
    cloneSource[key] = actorObservationHasOwn(descriptor, 'value')
      ? descriptor.value : action[key];
  }
  // Descriptor/own-key callbacks above may poison the page realm. Detect
  // changed globals before the captured clone intrinsic is used.
  actorObservationAssertIntrinsicsIntact();
  const safe = ACTOR_OBSERVATION_STRUCTURED_CLONE(cloneSource);
  CurrentViewerSkillDescriptorMetadataR422.copyCurrentViewerSkillReadinessCapability(
    action, safe
  );
  // Preserve the separate same-response token-descriptor sidecar across this
  // structural clone. It contains only typed observations; the source identity
  // stays inside this module and is rechecked against the actor observation
  // when policy features read the candidate.
  const tokenDescriptorBinding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R422_TOKEN_DESCRIPTOR_BY_ACTION, [action]
  );
  if (tokenDescriptorBinding) {
    ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R422_TOKEN_DESCRIPTOR_BY_ACTION,
      [safe, tokenDescriptorBinding]
    );
  }
  // Keep the R422 page-mode observation on the same detached selector action.
  // It remains private and is revalidated against the selector observation's
  // exact response capability when a policy feature consumes it.
  const allowedModesBinding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R422_ALLOWED_MODES_BY_ACTION, [action]
  );
  if (allowedModesBinding) {
    ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R422_ALLOWED_MODES_BY_ACTION,
      [safe, allowedModesBinding]
    );
  }
  // Carry the resource-cost/full-resource observations through the exact R266
  // action clone; their response token is rechecked at feature consumption.
  const resourceDescriptorBinding = ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R422_RESOURCE_DESCRIPTOR_BY_ACTION, [action]
  );
  if (resourceDescriptorBinding) {
    ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R422_RESOURCE_DESCRIPTOR_BY_ACTION,
      [safe, resourceDescriptorBinding]
    );
  }
  if (transitionInfo.state === 'own_data_valid' || transitionInfo.state === 'explicit_null') {
    safe.resourceTransition = transitionInfo.value;
  }
  ACTOR_OBSERVATION_REFLECT_APPLY(
    ACTOR_OBSERVATION_WEAK_MAP_SET,
    ACTOR_OBSERVATION_RESOURCE_TRANSITION_STATUS_BY_ACTION,
    [safe, transitionInfo]
  );
  return safe;
}

function buildActorObservableSelectorInput({ roster, actorId, legalActions, perspectiveSide, ply, schedulerState = null }) {
  if (!Array.isArray(roster) || !Array.isArray(legalActions)) throw new TypeError('roster and legalActions arrays are required');
  const sideCounts = new Map();
  const idMap = new Map();
  const safeRoster = roster.map((unit, index) => {
    // Snapshot own data descriptors before any clone or policy projection.
    // In particular, raw roster accessors must not be materialized by
    // ACTOR_OBSERVATION_STRUCTURED_CLONE() and mistaken for source-observed status counters.
    const safeSourceUnit = snapshotActorObservableRosterUnit(unit, index);
    if (safeSourceUnit.id == null || safeSourceUnit.side == null) {
      throw new TypeError('actor-observable roster row ' + index + ' requires own data id and side');
    }
    const side = String(safeSourceUnit.side) === String(perspectiveSide) ? 'self' : 'opponent';
    const preceding = sideCounts.get(side) || 0;
    const explicitPosition = Number.isInteger(safeSourceUnit.position) ? safeSourceUnit.position
      : Number.isInteger(safeSourceUnit.slot) ? safeSourceUnit.slot : null;
    sideCounts.set(side, preceding + 1);
    const safeId = `r266_unit_${index}`;
    idMap.set(String(safeSourceUnit.id), safeId);
    const projectedUnit = { ...safeSourceUnit, id: safeId, side,
      position: explicitPosition == null ? preceding + 1 : explicitPosition };
    // The object spread creates the final row used by projection. Carry the
    // original source-ledger origin across that clone so synthesized normalized
    // mechanic tags do not turn an unledgered simulator row into current-viewer
    // evidence. This private WeakMap identity never enters the model input.
    ACTOR_OBSERVABLE_SOURCE_LEDGER_STATUS.set(
      projectedUnit,
      ACTOR_OBSERVABLE_SOURCE_LEDGER_STATUS.get(safeSourceUnit)
    );
    const r244ProfileBinding = ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING, [safeSourceUnit]
    );
    const bindingTrace = ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING_TRACE, [safeSourceUnit]
    );
    const selectorActorIdentityMatches = Boolean(r244ProfileBinding
      && String(safeSourceUnit.id) === String(actorId)
      && String(r244ProfileBinding.actorId) === String(actorId));
    if (bindingTrace) {
      bindingTrace.selectorActorIdentityMatches = selectorActorIdentityMatches;
      bindingTrace.projectedUnitCapabilityPresent = selectorActorIdentityMatches
        && Boolean(r244ProfileBinding.sourceResponseIdentity);
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING_TRACE,
        [projectedUnit, bindingTrace]
      );
    }
    if (selectorActorIdentityMatches) {
      ACTOR_OBSERVATION_REFLECT_APPLY(
        ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_R244_PROFILE_BINDING,
        [projectedUnit, r244ProfileBinding]
      );
    }
    ACTOR_OBSERVATION_REFLECT_APPLY(
      ACTOR_OBSERVATION_WEAK_MAP_SET, ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE, [projectedUnit,
        ACTOR_OBSERVATION_REFLECT_APPLY(
          ACTOR_OBSERVATION_WEAK_MAP_GET, ACTOR_OBSERVABLE_SOURCE_ROSTER_SIDE, [safeSourceUnit]
        )]
    );
    return projectedUnit;
  });
  const safeActorId = idMap.get(String(actorId));
  if (!safeActorId) throw new RangeError('actor-observable selector could not map the active actor');
  const safeActions = legalActions.map(action => {
    const safe = cloneActorObservableLegalAction(action);
    safe.actorId = idMap.get(String(action.actorId ?? actorId));
    if (safe.actorId == null) throw new RangeError('actor-observable legal action has an unmapped actor');
    if (action.targetId != null) {
      safe.targetId = idMap.get(String(action.targetId));
      if (safe.targetId == null) throw new RangeError('actor-observable legal action has an unmapped target');
    }
    if (Array.isArray(action.targetIds)) safe.targetIds = action.targetIds.map(id => {
      const mapped = idMap.get(String(id));
      if (mapped == null) throw new RangeError('actor-observable legal action has an unmapped target list entry');
      return mapped;
    });
    if (action.riderOutcomes?.aegisProtection?.recipientIds != null) {
      const recipientIds = action.riderOutcomes.aegisProtection.recipientIds;
      if (!Array.isArray(recipientIds)) throw new TypeError('Aegis candidate recipientIds must be an array');
      safe.riderOutcomes = {
        ...ACTOR_OBSERVATION_STRUCTURED_CLONE(action.riderOutcomes),
        aegisProtection: {
          ...ACTOR_OBSERVATION_STRUCTURED_CLONE(action.riderOutcomes.aegisProtection),
          recipientIds: recipientIds.map(id => {
            const mapped = idMap.get(String(id));
            if (mapped == null) throw new RangeError('actor-observable Aegis recipient contains an unmapped combatant');
            return mapped;
          })
        }
      };
    }
    if (action.target && typeof action.target === 'object' && action.target.id != null) {
      const mapped = idMap.get(String(action.target.id));
      if (mapped == null) throw new RangeError('actor-observable legal action has an unmapped target object');
      safe.target = { ...safe.target, id: mapped };
    }
    return safe;
  });
  const safeSchedulerState = schedulerState == null ? null : (() => {
    const mapId = (id, label) => {
      const mapped = idMap.get(String(id));
      if (mapped == null) throw new RangeError(`schedulerState ${label} references an unknown combatant`);
      return mapped;
    };
    const projected = {
      ...ACTOR_OBSERVATION_STRUCTURED_CLONE(schedulerState),
      order: schedulerState.order.map(id => mapId(id, 'order')),
      currentActorId: mapId(schedulerState.currentActorId, 'currentActorId'),
      eligibleActorIds: schedulerState.eligibleActorIds.map(id => mapId(id, 'eligibleActorIds'))
    };
    if (schedulerState.pendingTurnGrant != null) {
      projected.pendingTurnGrant = {
        ...ACTOR_OBSERVATION_STRUCTURED_CLONE(schedulerState.pendingTurnGrant),
        actorId: mapId(schedulerState.pendingTurnGrant.actorId, 'pendingTurnGrant.actorId'),
        resumeAfterActorId: mapId(schedulerState.pendingTurnGrant.resumeAfterActorId, 'pendingTurnGrant.resumeAfterActorId')
      };
    }
    return projected;
  })();
  const observation = projectVeyraDecisionObservation({
    roster: safeRoster, actorId: safeActorId, legalActions: safeActions, actorKnownSkills: null,
    schedulerState: safeSchedulerState
  });
  return deepFreezeSelectorInput({
    schema: 'r266_actor_observable_selector_input_v1',
    ply: Number.isInteger(ply) ? ply : 0,
    observation,
    candidates: observation.legalActions
  });
}

function createVeyraObservationKeyProvider({
  actorKnownSkillsProvider = null,
  publicHistoryProvider = null,
  publicUnitFields = null,
  actorPrivateFields = null
} = {}) {
  if (actorKnownSkillsProvider != null && typeof actorKnownSkillsProvider !== 'function') {
    throw new TypeError('actorKnownSkillsProvider must be a function');
  }
  if (publicHistoryProvider != null && typeof publicHistoryProvider !== 'function') {
    throw new TypeError('publicHistoryProvider must be a function');
  }
  return context => {
    const actorIndex = context.roster.findIndex(unit => String(unit.id) === String(context.actorId));
    if (actorIndex < 0) throw new RangeError('observation context actor is missing from roster');
    const actorUnit = context.roster[actorIndex];
    // The optional skill/history callbacks receive only the acting unit's
    // projected runtime-known skill channel, structural action handles and
    // sanitized public history. They never receive the complete roster or
    // native participant/action IDs.
    let runtimeKnownSkillsDescriptor;
    try {
      runtimeKnownSkillsDescriptor = Object.getOwnPropertyDescriptor(actorUnit, 'runtimeKnownSkills');
    } catch (_reflectionError) {
      throw new TypeError('actor runtime-known skills could not be descriptor-snapshotted');
    }
    const runtimeKnownSkillsSource = runtimeKnownSkillsDescriptor
      && runtimeKnownSkillsDescriptor.enumerable
      && Object.prototype.hasOwnProperty.call(runtimeKnownSkillsDescriptor, 'value')
        ? runtimeKnownSkillsDescriptor.value : undefined;
    let runtimeKnownSkillsObserved = false;
    try {
      runtimeKnownSkillsObserved = Array.isArray(runtimeKnownSkillsSource);
    } catch (_reflectionError) {
      throw new TypeError('actor runtime-known skills could not be inspected');
    }
    const runtimeKnownSkills = projectActorKnownSkills(
      runtimeKnownSkillsObserved ? runtimeKnownSkillsSource : null
    );
    const actorRuntimeView = {
      side: actorUnit.side,
      position: Number.isInteger(actorUnit.position) ? actorUnit.position
        : Number.isInteger(actorUnit.slot) ? actorUnit.slot
          : context.roster.slice(0, actorIndex).filter(unit => String(unit.side) === String(actorUnit.side)).length + 1,
      class: actorUnit.class,
      runtimeKnownSkills,
      runtimeKnownSkillsObserved
    };
    const refs = makeUnitRefs(context.roster);
    const callbackContext = {
      actor: actorRuntimeView,
      actorRef: refs.get(String(actorUnit.id)),
      // Callbacks receive the same structural candidate view as policies;
      // native action IDs and participant IDs never cross this boundary.
      legalActions: projectLegalActions(context.legalActions, refs, String(actorUnit.side)),
      publicHistoryKey: context.publicHistoryKey,
      turnObservation: projectTurnObservation(context.turnObservation, refs)
    };
    return projectVeyraDecisionObservation({
      roster: context.roster,
      actorId: context.actorId,
      legalActions: context.legalActions,
      turnObservation: context.turnObservation,
      publicHistory: publicHistoryProvider ? publicHistoryProvider(callbackContext) : [],
      actorKnownSkills: actorKnownSkillsProvider
        ? actorKnownSkillsProvider(callbackContext)
        : (actorRuntimeView.runtimeKnownSkillsObserved ? actorRuntimeView.runtimeKnownSkills : null),
      publicUnitFields,
      actorPrivateFields
    });
  };
}

function auditHiddenProfileDomainContract({ roster, perspectiveSide = 'ally', domainManifest } = {}) {
  if (!Array.isArray(roster) || ![2, 10].includes(roster.length)) {
    throw new TypeError('R368 hidden-state contract audit requires an exact 1v1 or 5v5 roster');
  }
  if (!['ally', 'enemy'].includes(perspectiveSide)) throw new TypeError('perspectiveSide must be ally or enemy');
  if (!domainManifest || typeof domainManifest !== 'object' || Array.isArray(domainManifest)
      || !Array.isArray(domainManifest.dimensions)) {
    throw new TypeError('domainManifest.dimensions is required');
  }
  const ids = new Set();
  const sideCounts = { ally: 0, enemy: 0 };
  for (const [index, unit] of roster.entries()) {
    if (!unit || typeof unit !== 'object' || unit.id == null || !['ally', 'enemy'].includes(String(unit.side))) {
      throw new TypeError(`roster[${index}] requires a unique id and ally/enemy side`);
    }
    const id = String(unit.id);
    if (!id.trim() || ids.has(id)) throw new TypeError(`roster contains an empty or duplicate unit id ${id}`);
    ids.add(id);
    sideCounts[String(unit.side)] += 1;
  }
  if (sideCounts.ally !== sideCounts.enemy || ![1, 5].includes(sideCounts.ally)) {
    throw new RangeError('R368 accepts exactly one or five units on each side');
  }
  const opponentUnits = roster.filter(unit => String(unit.side) !== perspectiveSide);
  const actorPrivateFields = ACTOR_PRIVATE_STAT_FIELDS;
  const publicFields = PUBLIC_UNIT_FIELDS;
  if (!Array.isArray(actorPrivateFields) || !actorPrivateFields.length
      || !Array.isArray(publicFields)) {
    throw new Error('R368 could not obtain the engine observation field contract');
  }
  const requiredPaths = opponentUnits.flatMap(unit => actorPrivateFields.map(field => `${String(unit.id)}.${field}`));
  const requiredSet = actorObservationSetFromArray(requiredPaths);
  const seen = new Map();
  const invalidDimensions = [];
  for (const [index, dimension] of domainManifest.dimensions.entries()) {
    if (!dimension || typeof dimension !== 'object' || typeof dimension.unitId !== 'string'
        || typeof dimension.field !== 'string') {
      invalidDimensions.push({ index, reason: 'dimension_requires_unitId_and_field' });
      continue;
    }
    const path = `${dimension.unitId}.${dimension.field}`;
    seen.set(path, (seen.get(path) || 0) + 1);
    if (!Array.isArray(dimension.values) || !dimension.values.length
        || dimension.values.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
      invalidDimensions.push({ index, path, reason: 'finite_numeric_values_required_by_R367_enumerator' });
    }
  }
  const declaredPaths = [...seen.keys()].sort();
  const missingPaths = requiredPaths.filter(path => !seen.has(path)).sort();
  const coveredPaths = requiredPaths.filter(path => seen.has(path)).sort();
  const duplicatePaths = [...seen.entries()].filter(([, count]) => count > 1)
    .map(([path, count]) => ({ path, count })).sort((a, b) => a.path.localeCompare(b.path));
  const unexpectedPaths = declaredPaths.filter(path => !requiredSet.has(path)).sort();
  const actorUnitIds = roster.filter(unit => String(unit.side) === perspectiveSide).map(unit => String(unit.id));
  const publicFieldNames = actorObservationSetFromArray(publicFields);
  const declaredPublicOrActorPaths = unexpectedPaths.filter(path => {
    const dot = path.indexOf('.');
    const unitId = path.slice(0, dot);
    const field = path.slice(dot + 1);
    return actorUnitIds.includes(unitId) || publicFieldNames.has(field);
  });
  const requiredPrivateStatFieldCount = requiredPaths.length;
  const coveredPrivateStatFieldCount = coveredPaths.length;
  const profileSchemaComplete = missingPaths.length === 0 && duplicatePaths.length === 0
    && invalidDimensions.length === 0 && unexpectedPaths.length === 0
    && declaredPublicOrActorPaths.length === 0;
  const numericValueDomainGaps = [
    {
      id: 'numeric_field_ranges_and_correlations',
      status: 'not_authenticated',
      reason: 'declaring a field name and a few synthetic numeric values does not establish legal lower/upper bounds, discreteness, build-specific ranges, cross-field constraints, or server-side correlations'
    }
  ];
  const nonNumericOrNonProfileGaps = [
    {
      id: 'opponent_private_skill_inventory',
      status: 'not_represented',
      reason: 'R347 explicitly excludes skill inventories from nativeCombatant profiles; opponent inventories need a separate actor-information-set model'
    },
    {
      id: 'active_skill_cooldowns_and_charges',
      status: 'not_authenticated',
      reason: 'the same-response viewer bridge covers selected visible clocks but not complete per-skill cooldown/charge authority for every roster member'
    },
    {
      id: 'source_owned_effect_and_shield_provenance',
      status: 'not_authenticated',
      reason: 'aggregate public shield/effect display is not a complete source-owned layer, grant, owner, and expiry contract for all units'
    },
    {
      id: 'hidden_scheduler_and_event_state',
      status: 'not_authenticated',
      reason: 'complete actor-relative event history does not by itself prove all server scheduler queues and future hidden state are represented'
    },
    {
      id: 'authenticated_native_profile_provider',
      status: 'not_authenticated',
      reason: 'R347 provider identity and sourceRef are caller supplied and are not independently authenticated'
    },
    {
      id: 'server_authoritative_legal_action_parity',
      status: 'not_authenticated',
      reason: 'R244 client candidates and seven caller-provided gate callbacks are not proof of backend-accepted legal-action completeness'
    }
  ];
  return {
    schema: 'veyra.hidden_state_domain_contract_audit.r368.v1',
    scope: 'engine_observation_private_profile_schema_only',
    perspectiveSide,
    mode: sideCounts.ally === 1 ? '1v1' : '5v5',
    schemaSource: 'strategicObservation.ACTOR_PRIVATE_STAT_FIELDS',
    schemaSourceAuthentication: 'candidate_code_contract_not_game_source_authenticated',
    requiredPrivateStatFieldCount,
    declaredDimensionCount: domainManifest.dimensions.length,
    coveredPrivateStatFieldCount,
    missingPrivateStatFieldCount: missingPaths.length,
    privateStatFieldCoverageFraction: requiredPrivateStatFieldCount
      ? coveredPrivateStatFieldCount / requiredPrivateStatFieldCount : 0,
    privateProfileSchemaCoverageComplete: profileSchemaComplete,
    duplicateDimensionPathCount: duplicatePaths.length,
    invalidDimensionCount: invalidDimensions.length,
    unexpectedDimensionPathCount: unexpectedPaths.length,
    actorOrPublicDimensionPathCount: declaredPublicOrActorPaths.length,
    missingPaths,
    duplicatePaths,
    unexpectedPaths,
    actorOrPublicPaths: declaredPublicOrActorPaths,
    invalidDimensions,
    nonNumericOrNonProfileGaps,
    numericValueDomainGaps,
    finiteDomainEnumeratorCapacity: {
      maximumDeclaredDimensions: 12,
      maximumCompletions: 4096,
      binaryCompletionsNeededForAllOpponentPrivateFields: sideCounts.ally === 1 ? 65536 : '1208925819614629174706176',
      fullPrivateProfileFitsCurrentEnumerator: false,
      reason: 'R367 finite-domain enumerator caps manifests at 12 dimensions and 4096 total completions; 16 1v1 opponent fields and 80 5v5 opponent-field slots exceed both limits'
    },
    allKnownGapFamiliesResolved: false,
    finiteDomainCombinationsEnumerated: false,
    sourceDomainAuthenticated: false,
    fullGameHiddenStateSpaceAuthenticated: false,
    liveHiddenStateCoverageAuthenticated: false,
    sourceBackedTrainingQualified: false,
    sourceBackedStrategicMoveEloQualified: false,
    realMatchEvaluationQualified: false,
    productionSubmissionQualified: false,
    interpretation: profileSchemaComplete
      ? 'all actor-private numeric profile fields are declared, but the wider hidden-state and source domains remain unqualified'
      : 'the declared domain does not exactly cover the engine-declared actor-private numeric profile schema; no full hidden-state coverage claim is admissible'
  };
}

module.exports = {
  PUBLIC_UNIT_FIELDS,
  ACTOR_PRIVATE_STAT_FIELDS,
  R244_OWNER_PRIVATE_COMBAT_PROFILE_SCHEMA,
  R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS,
  R244_OWNER_PRIVATE_EFFECT_STATE_SCHEMA,
  R244_OWNER_PRIVATE_EFFECT_STATE_FIELDS,
  PUBLIC_EVENT_FIELDS,
  getActorObservableR244ProfileBinding,
  getActorObservableR244ProfileBindingTransferDiagnostics,
  readCurrentViewerPrivateEffectState,
  readCurrentViewerSkillReadiness,
  readCurrentViewerTokenDescriptorObservations,
  readCurrentViewerSkillAllowedModes,
  readCurrentViewerSkillResourceDescriptorObservations,
  projectVeyraDecisionObservation,
  projectSchedulerState,
  buildActorObservableSelectorInput,
  getActorObservableResourceTransitionDisposition,
  snapshotActorObservablePublicRoster,
  createVeyraObservationKeyProvider,
  auditHiddenProfileDomainContract,
  buildOpponentRuntimeStateBelief,
  projectOpponentRuntimeStateFeatures,
  projectResponseEventSequenceR246: LiveCombatStatObservationR246.projectResponseEventSequenceR246
};

