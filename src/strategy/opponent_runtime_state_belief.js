'use strict';

const { sha256Hex } = __require('src/core/sha256.js');
const gameClientState = __require("runtime/adapters/game_client_state_adapter.js");
const LiveCombatStatObservationR246 = __require("runtime/adapters/live_combat_stat_observation.js");

const PROVIDER_ID = 'veyra.opponent_runtime_state_belief';
const PROVIDER_VERSION = '1.29.0';
const BELIEF_SCHEMA = 'veyra.opponent_runtime_state_belief.v1.29.0';
const EXCHANGE_COMBAT_STAT_BREAKDOWN_SCHEMA = 'veyra.exchange_combat_stat_breakdown.r246.v1';
const SKILL_DESCRIPTOR_METADATA_SCHEMA = 'veyra.current_viewer_skill_descriptor_metadata.r422.v2';
const SKILL_DESCRIPTOR_PROJECTION_SCHEMA = 'veyra.controlled_actor_skill_descriptor_projection.r422.v2';
const SKILL_DESCRIPTOR_READINESS_FIELDS = Object.freeze([
  'cooldownRemaining', 'chargesRemaining', 'available'
]);
const SKILL_DESCRIPTOR_READINESS_SOURCE_STATES = Object.freeze([
  'absent', 'inherited', 'multiple_aliases', 'null', 'undefined', 'empty_string',
  'whitespace_string', 'non_enumerable', 'boolean_true', 'boolean_false', 'number_zero',
  'number_positive', 'number_negative', 'number_nonfinite', 'numeric_string_zero',
  'numeric_string_positive', 'numeric_string_negative', 'non_numeric_string',
  'object', 'function', 'symbol', 'malformed_type'
]);
const SKILL_DESCRIPTOR_SOURCE_FIELDS = Object.freeze([
  'id', 'name', 'target', 'cost', 'resource_cost', 'requires_full_resource',
  'advanced_skill_id', 'skill_numeric_id', 'type', 'effect_id', 'rate',
  'flat_bonus', 'cost_base', 'cost_scaled', 'cost_multiplier',
  'free_token_chance', 'advanced_class_id', 'advanced_effect_key',
  'damage_mult', 'resCost', 'full', 'free_token_chance_mode', 'icon',
  'cooldown_remaining', 'cooldownRemaining', 'charges_remaining',
  'chargesRemaining', 'available', 'allowed_modes', 'modes',
  'advanced_effect_json'
]);
const SKILL_DESCRIPTOR_FIELD_SPECS = Object.freeze([
  { field: 'skillNumericId', sourceFields: ['skill_numeric_id'], kind: 'integer', minimum: 0 },
  { field: 'descriptorType', sourceFields: ['type'], kind: 'text' },
  { field: 'effectId', sourceFields: ['effect_id'], kind: 'integer', minimum: 0 },
  { field: 'rate', sourceFields: ['rate'], kind: 'number' },
  { field: 'flatBonus', sourceFields: ['flat_bonus'], kind: 'number' },
  { field: 'costBase', sourceFields: ['cost_base'], kind: 'number' },
  { field: 'costScaled', sourceFields: ['cost_scaled'], kind: 'number' },
  { field: 'costMultiplier', sourceFields: ['cost_multiplier'], kind: 'number' },
  { field: 'freeTokenChance', sourceFields: ['free_token_chance'], kind: 'number' },
  { field: 'freeTokenChanceMode', sourceFields: ['free_token_chance_mode'], kind: 'text' },
  { field: 'icon', sourceFields: ['icon'], kind: 'text' },
  { field: 'advancedSkillId', sourceFields: ['advanced_skill_id'], kind: 'integer', minimum: 0 },
  { field: 'advancedClassId', sourceFields: ['advanced_class_id'], kind: 'integer', minimum: 0 },
  { field: 'advancedEffectKey', sourceFields: ['advanced_effect_key'], kind: 'text' },
  { field: 'advancedEffectJson', sourceFields: ['advanced_effect_json'], kind: 'json' },
  { field: 'damageMultiplier', sourceFields: ['damage_mult'], kind: 'number' },
  { field: 'descriptorResourceCost', sourceFields: ['resource_cost', 'resCost'], kind: 'number', minimum: 0 },
  { field: 'requiresFullResource', sourceFields: ['requires_full_resource', 'full'], kind: 'boolean' },
  { field: 'cooldownRemaining', sourceFields: ['cooldown_remaining', 'cooldownRemaining'], kind: 'number', minimum: 0 },
  { field: 'chargesRemaining', sourceFields: ['charges_remaining', 'chargesRemaining'], kind: 'number', minimum: 0 },
  { field: 'available', sourceFields: ['available'], kind: 'boolean' },
  { field: 'allowedModes', sourceFields: ['allowed_modes', 'modes'], kind: 'string_array' }
]);
const FEATURE_SCHEMA = 'veyra.opponent_runtime_state_features.v1.13.0';
const ISSUED_BELIEFS = new WeakSet();
const SOURCE = 'pvp_battle_state.php';
const ENGINE_PROFILE_FIELDS = Object.freeze([
  'attackCore',
  'attackEquipment',
  'petAttackContribution',
  'defenseCore',
  'defenseEquipment',
  'petDefenseContribution',
  'petDefenseRaw'
]);
const AUXILIARY_PROFILE_FIELDS = Object.freeze(['petAttackRaw']);
const CURRENT_STATUS_FIELDS = Object.freeze([
  'poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns',
  'reviveShieldAmount', 'reviveShieldTurns'
]);
const CURRENT_STATUS_VALUE_TYPES = Object.freeze({
  poisonTurns: 'nonnegative_safe_integer',
  poisoned: 'boolean',
  bleedStacks: 'nonnegative_safe_integer',
  bleedTurns: 'nonnegative_safe_integer',
  reviveShieldAmount: 'nonnegative_finite_number',
  reviveShieldTurns: 'nonnegative_safe_integer'
});
const CURRENT_MECHANIC_STATE_FIELDS = Object.freeze([
  'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive',
  'burnActionPending', 'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'
]);
const CURRENT_MECHANIC_STATE_VALUE_TYPES = Object.freeze({
  chaosMarks: 'nonnegative_safe_integer',
  stunTurns: 'nonnegative_safe_integer',
  burnTurns: 'nonnegative_safe_integer',
  burnDamagePenaltyActive: 'boolean',
  burnActionPending: 'boolean',
  tauntTurnsRemaining: 'taunt_turns',
  tauntSkipNextOwnerEnd: 'boolean',
  tauntSource: 'nullable_taunt_source'
});
const CURRENT_TAUNT_SOURCE_VALUES = Object.freeze({
  Taunt: true,
  'Rampage Howl': true,
  Observed: true
});
function isCurrentTauntSource(value) {
  return typeof value === 'string'
    && Object.prototype.hasOwnProperty.call(CURRENT_TAUNT_SOURCE_VALUES, value);
}
const EFFECT_SOURCE_FIELDS = Object.freeze(['key', 'kind', 'label', 'turns', 'value']);
const R173_ENGINE_ROSTER_SCHEMA = 'veyra.r173_engine_roster_projection.v4';
const R173_NATIVE_REQUIRED_FIELDS = Object.freeze([
  'id', 'side', 'position', 'class',
  'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive',
  'burnActionPending', 'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource',
  'attackCore', 'attackEquipment', 'petAttackContribution',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw',
  'hp', 'maxHP', 'shield', 'resource', 'resourceMax', 'advancedResourceName',
  'tokens', 'tokensMax', 'reviveShieldAmount', 'reviveShieldTurns',
  'oathShieldLayer', 'manaShieldLayer', 'manaShieldTurns', 'divineBarrierLayer',
  'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
  'radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle'
]);
const R173_SCENARIO_BLOCKERS = Object.freeze([
  'source_authenticated_action_index_unavailable',
  'source_authenticated_event_order_unavailable',
  'complete_turn_queue_not_supplied',
  'actor_owner_turn_clock_not_supplied',
  'recipient_owner_turn_clock_not_supplied',
  'per_action_resource_transition_ledger_not_supplied',
  'scenario_root_receipt_not_supplied'
]);
const DIRECT_COMBAT_STAT_FIELDS = Object.freeze([
  'attack_core', 'attack_core_base', 'attack_core_effective',
  'equipment_attack', 'equipment_attack_base',
  'defense_core', 'defense_core_base', 'defense_core_effective',
  'equipment_defense', 'equipment_defense_base',
  'pet_attack', 'pet_attack_raw_total', 'pet_attack_contribution',
  'pet_defense', 'pet_defense_raw_total', 'pet_defense_contribution'
]);

const CURRENT_PROFILE_SOURCE_FIELDS = Object.freeze({
  attackCore: Object.freeze(['attack_core_effective']),
  attackEquipment: Object.freeze(['equipment_attack']),
  petAttackContribution: Object.freeze(['pet_attack_contribution']),
  defenseCore: Object.freeze(['defense_core_effective']),
  defenseEquipment: Object.freeze(['equipment_defense']),
  petDefenseContribution: Object.freeze(['pet_defense_contribution']),
  petDefenseRaw: Object.freeze(['pet_defense_raw_total'])
});

const PUBLIC_FIELDS = Object.freeze([
  { name: 'role', wire: 'role', sourceField: 'role', valueType: 'string' },
  { name: 'hp', wire: 'hp', sourceField: 'hp', valueType: 'nonnegative_number' },
  { name: 'maxHP', wire: 'hpMax', sourceField: 'hp_max', valueType: 'positive_number' },
  { name: 'alive', wire: 'alive', sourceField: 'alive', valueType: 'boolean' },
  { name: 'shield', wire: 'shield', sourceField: 'shield', valueType: 'nonnegative_number' },
  { name: 'tokens', wire: 'tokens', sourceField: 'tokens', valueType: 'nonnegative_safe_integer' },
  { name: 'tokensMax', wire: 'tokensMax', sourceField: 'tokens_max', valueType: 'positive_safe_integer' },
  { name: 'class', wire: 'advancedClassName', sourceField: 'advanced_class_name', valueType: 'string' },
  { name: 'classSlug', wire: 'advancedClassSlug', sourceField: 'advanced_class_slug', valueType: 'string' },
  { name: 'resourceName', wire: 'advancedResourceName', sourceField: 'advanced_resource_name', valueType: 'string' },
  { name: 'resource', wire: 'advancedResource', sourceField: 'advanced_resource', valueType: 'nonnegative_number' },
  { name: 'resourceMax', wire: 'advancedResourceMax', sourceField: 'advanced_resource_max', valueType: 'positive_number' },
  { name: 'effects', wire: 'effects', sourceField: 'effects', valueType: 'effects' }
]);

const PRIVATE_UNOBSERVED_DIMENSIONS = Object.freeze([
  'character.level',
  'character.baseStats',
  'equipment.itemLevel',
  'equipment.upgrades',
  'equipment.affixes',
  'equipment.setEffects',
  'pet.identity',
  'pet.level',
  'pet.traits',
  'pet.passives',
  'skills.inventory',
  'skills.ranks',
  'skills.passives',
  'skills.loadout',
  'cooldowns.private'
]);

const CHANNEL_SPECS = Object.freeze({
  actor: Object.freeze({
    attackCore: { path: ['actorCombatStats', 'attack', 'core', 'effective'], field: 'attack_core_effective' },
    attackEquipment: { path: ['actorCombatStats', 'attack', 'equipment', 'effective'], field: 'equipment_attack' },
    petAttackContribution: { path: ['actorCombatStats', 'attack', 'pet', 'contribution'], field: 'pet_attack_contribution' },
    petAttackRaw: { path: ['actorCombatStats', 'attack', 'pet', 'rawTotal'], field: 'pet_attack_raw_total' },
    defenseCore: { path: ['actorCombatStats', 'defense', 'coreEffective'], field: 'attacker_defense_core_effective' },
    defenseEquipment: { path: ['actorCombatStats', 'defense', 'equipmentEffective'], field: 'attacker_equipment_defense' },
    petDefenseRaw: { path: ['actorCombatStats', 'defense', 'petDefenseRawTotal'], field: 'attacker_pet_defense_raw_total' }
  }),
  target: Object.freeze({
    attackCore: { path: ['targetCombatStats', 'attack', 'coreEffective'], field: 'defender_attack_core_effective' },
    attackEquipment: { path: ['targetCombatStats', 'attack', 'equipmentEffective'], field: 'defender_equipment_attack' },
    petAttackRaw: { path: ['targetCombatStats', 'attack', 'petAttackRawTotal'], field: 'defender_pet_attack_raw_total' },
    defenseCore: { path: ['targetCombatStats', 'defense', 'core', 'effective'], field: 'defense_core_effective' },
    defenseEquipment: { path: ['targetCombatStats', 'defense', 'equipment', 'effective'], field: 'equipment_defense' },
    petDefenseContribution: { path: ['targetCombatStats', 'defense', 'pet', 'contribution'], field: 'pet_defense_contribution' },
    petDefenseRaw: { path: ['targetCombatStats', 'defense', 'pet', 'rawTotal'], field: 'pet_defense_raw_total' }
  })
});

const CONFIG_DESCRIPTOR = Object.freeze({
  providerId: PROVIDER_ID,
  providerVersion: PROVIDER_VERSION,
  featureSchema: FEATURE_SCHEMA,
  source: SOURCE,
  currentRosterScope: 'same_response_public_roster_fields_only',
  rowSnapshotScope: 'single_own_descriptor_map_per_roster_row',
  rosterEffectsSource: 'exact_response_r244_sanitized_effect_member_sidecar_only',
  exchangeScope: 'exact_actor_or_target_formula_snapshot_this_exchange_only',
  exchangeCombatStatBreakdownSchema: EXCHANGE_COMBAT_STAT_BREAKDOWN_SCHEMA,
  exchangeCombatStatBreakdownScope: 'allow_listed_r246_components_typed_actor_target_bound_exchange_only_no_current_profile_promotion',
  resourceTransitionScope: 'same_response_actor_bound_event_transition_not_current_resource_or_decision_time',
  historicalEventScope: 'r246_same_response_actor_or_logged_target_bound_passive_status_resource_and_support_events_only_historical_not_current_state_and_not_decision_eligible',
  persistentProfilePromotion: 'forbidden_without_same_actor_current_profile_or_explicit_state_rule',
  worldLikelihoods: 'uncalibrated_not_assigned',
  worldEnumeration: 'cartesian_exhaustive_when_bounded_else_complete_actor_marginals_without_cross_actor_interactions',
  engineProfileFields: ENGINE_PROFILE_FIELDS,
  auxiliaryProfileFields: AUXILIARY_PROFILE_FIELDS,
  directCombatStatFields: DIRECT_COMBAT_STAT_FIELDS,
  currentStatusFields: CURRENT_STATUS_FIELDS,
  currentMechanicStateFields: CURRENT_MECHANIC_STATE_FIELDS,
  engineRosterProjectionSchema: R173_ENGINE_ROSTER_SCHEMA,
  nativeRequiredFields: R173_NATIVE_REQUIRED_FIELDS,
  scenarioDecisionBlockers: R173_SCENARIO_BLOCKERS,
  nativeRosterComposition: 'controlled_actor_plus_all_same_side_teammates_plus_all_opponents',
  supportedNativeRosterShapes: Object.freeze(['1v1', '5v5']),
  rosterReadiness: 'all_observed_roster_actors_must_satisfy_native_required_status_and_mechanic_fields_without_defaults',
  privateUnobservedDimensions: PRIVATE_UNOBSERVED_DIMENSIONS,
  currentProfileSourceFields: CURRENT_PROFILE_SOURCE_FIELDS,
  eventDecisionChronology: 'unavailable_without_source_authenticated_per_event_cursor_producer',
  directStatFeatureScope: 'exact_same_response_actor_roster_observations_only_no_exchange_or_profile_promotion',
  decisionTimeCutoff: 'same_response_roster_and_authorized_viewer_skills_only_until_event_cursor_producer_exists',
  currentActorSkillInventorySource: 'r244_normalized_me_skills_same_response_actor_bound',
  currentActorSkillDescriptorSource: 'r422_same_response_rich_skill_descriptor_projection',
  currentActorSkillDescriptorSemantics: 'typed_observation_only_no_server_action_acceptance_or_decision_eligibility',
  currentActorSkillDescriptorSource: 'r422_same_response_rich_skill_descriptor_projection',
  currentActorSkillDescriptorSemantics: 'typed_observation_only_no_server_action_acceptance_or_decision_eligibility',
  currentRosterEffectMemberSource: 'r244_normalized_roster_effect_members_exact_response_bound_display_only',
  opponentSkillInventory: 'private_not_observed'
});


/*
 * These Array helpers use bounded indexed traversal. Browser page code owns
 * Array.prototype and can mutate it from a Proxy descriptor trap while this
 * provider is assembling a belief. Capturing methods at module load is not
 * sufficient because the page may have poisoned them before lazy loading.
 */
function ownArrayIndex(values, index) {
  const descriptor = Object.getOwnPropertyDescriptor(values, String(index));
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { present: false, value: undefined };
  }
  return { present: true, value: descriptor.value };
}

function writeOwnArrayIndex(values, index, value) {
  Object.defineProperty(values, String(index), {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  });
}

function arrayIncludes(values, expected) {
  for (let index = 0; index < values.length; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (!entry.present) continue;
    const value = entry.value;
    if (value === expected || (value !== value && expected !== expected)) return true;
  }
  return false;
}

function arrayPush(values, ...items) {
  for (let index = 0; index < items.length; index += 1) {
    writeOwnArrayIndex(values, values.length, items[index]);
  }
  return values.length;
}

function arrayMap(values, project) {
  const output = [];
  output.length = values.length;
  for (let index = 0; index < values.length; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (entry.present) writeOwnArrayIndex(output, index, project(entry.value, index, values));
  }
  return output;
}

function arrayFilter(values, predicate) {
  const output = [];
  for (let index = 0; index < values.length; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (entry.present && predicate(entry.value, index, values)) {
      writeOwnArrayIndex(output, output.length, entry.value);
    }
  }
  return output;
}

function arraySome(values, predicate) {
  for (let index = 0; index < values.length; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (entry.present && predicate(entry.value, index, values)) return true;
  }
  return false;
}

function arrayEvery(values, predicate) {
  for (let index = 0; index < values.length; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (entry.present && !predicate(entry.value, index, values)) return false;
  }
  return true;
}

function arrayFind(values, predicate) {
  for (let index = 0; index < values.length; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (entry.present && predicate(entry.value, index, values)) return entry.value;
  }
  return undefined;
}

function arrayReduce(values, reducer, initialValue) {
  let accumulator = initialValue;
  for (let index = 0; index < values.length; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (entry.present) accumulator = reducer(accumulator, entry.value, index, values);
  }
  return accumulator;
}

function arraySlice(values, start = 0, end = values.length) {
  const length = values.length;
  const normalizedStart = start < 0 ? Math.max(length + start, 0) : Math.min(start, length);
  const normalizedEnd = end < 0 ? Math.max(length + end, 0) : Math.min(end, length);
  const output = [];
  for (let index = normalizedStart; index < normalizedEnd; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (entry.present) writeOwnArrayIndex(output, output.length, entry.value);
    else output.length += 1;
  }
  return output;
}

function arrayConcat(values, ...additionalValues) {
  const output = arraySlice(values);
  for (let sourceIndex = 0; sourceIndex < additionalValues.length; sourceIndex += 1) {
    const source = additionalValues[sourceIndex];
    if (Array.isArray(source)) {
      for (let index = 0; index < source.length; index += 1) {
        const entry = ownArrayIndex(source, index);
        if (entry.present) writeOwnArrayIndex(output, output.length, entry.value);
        else output.length += 1;
      }
    } else {
      writeOwnArrayIndex(output, output.length, source);
    }
  }
  return output;
}

function arrayFlatMap(values, project) {
  const output = [];
  for (let index = 0; index < values.length; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (!entry.present) continue;
    const projected = project(entry.value, index, values);
    if (Array.isArray(projected)) {
      for (let innerIndex = 0; innerIndex < projected.length; innerIndex += 1) {
        const innerEntry = ownArrayIndex(projected, innerIndex);
        if (innerEntry.present) writeOwnArrayIndex(output, output.length, innerEntry.value);
        else output.length += 1;
      }
    } else {
      writeOwnArrayIndex(output, output.length, projected);
    }
  }
  return output;
}

function arraySort(values, compare) {
  // Stable insertion sort avoids the page-owned Array.prototype.sort method.
  // Collect own data entries first so inherited numeric accessors are ignored.
  const entries = [];
  for (let index = 0; index < values.length; index += 1) {
    const entry = ownArrayIndex(values, index);
    if (entry.present) writeOwnArrayIndex(entries, entries.length, entry.value);
  }
  for (let index = 1; index < entries.length; index += 1) {
    const entry = ownArrayIndex(entries, index);
    const value = entry.value;
    let insertionIndex = index;
    while (insertionIndex > 0) {
      const previousEntry = ownArrayIndex(entries, insertionIndex - 1);
      const previous = previousEntry.value;
      let order;
      if (previous === undefined) order = value === undefined ? 0 : 1;
      else if (value === undefined) order = -1;
      else if (typeof compare === 'function') order = Number(compare(previous, value));
      else {
        const left = String(previous);
        const right = String(value);
        order = left < right ? -1 : left > right ? 1 : 0;
      }
      if (!(order > 0)) break;
      writeOwnArrayIndex(entries, insertionIndex, previous);
      insertionIndex -= 1;
    }
    writeOwnArrayIndex(entries, insertionIndex, value);
  }
  const originalLength = values.length;
  for (let index = 0; index < originalLength; index += 1) {
    if (Object.getOwnPropertyDescriptor(values, String(index))) delete values[index];
  }
  let outputIndex = 0;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = ownArrayIndex(entries, index);
    if (entry.present) writeOwnArrayIndex(values, outputIndex++, entry.value);
  }
  values.length = originalLength;
  return values;
}

function arrayPop(values) {
  if (values.length === 0) return undefined;
  const index = values.length - 1;
  const entry = ownArrayIndex(values, index);
  values.length = index;
  return entry.present ? entry.value : undefined;
}

function arrayJoin(values, separator = ',') {
  let output = '';
  for (let index = 0; index < values.length; index += 1) {
    if (index > 0) output += separator;
    const entry = ownArrayIndex(values, index);
    if (!entry.present) continue;
    const value = entry.value;
    if (value !== null && value !== undefined) output += String(value);
  }
  return output;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableValue(value) {
  if (Array.isArray(value)) return arrayMap(value, stableValue);
  if (value && typeof value === 'object') {
    const normalized = {};
    const keys = arraySort(Object.keys(value));
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      Object.defineProperty(normalized, key, {
        value: stableValue(value[key]),
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
    return normalized;
  }
  return value;
}

function copyRecordEntries(source, projectValue = value => value) {
  const record = isRecord(source) ? source : {};
  const output = {};
  const keys = Object.keys(record);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    Object.defineProperty(output, key, {
      value: projectValue(record[key], key),
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return output;
}

function rowsToFieldRecord(rows, projectRow = row => row) {
  const output = {};
  const values = Array.isArray(rows) ? rows : [];
  for (let index = 0; index < values.length; index += 1) {
    const row = values[index];
    if (!isRecord(row) || typeof row.field !== 'string') continue;
    Object.defineProperty(output, row.field, {
      value: projectRow(row),
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return output;
}

function recordFromIndexedFields(fields, projectField) {
  const output = {};
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    Object.defineProperty(output, field, {
      value: projectField(field),
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return output;
}

function uniqueValuesIndexed(values) {
  const seen = new Set();
  const output = [];
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (seen.has(value)) continue;
    seen.add(value);
    arrayPush(output, value);
  }
  return output;
}

function stableJson(value) {
  return JSON.stringify(stableValue(value));
}

// Feature projection is a trust boundary, not a schema-only convenience.
// Only the exact in-memory object issued by this builder may be projected.
// Freeze every nested data value before branding it; a clone or caller-shaped
// object cannot inherit the private WeakSet membership.
function deepFreezeBeliefSnapshot(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return value;
  seen.add(value);
  let descriptors;
  try {
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch (_reflectionError) {
    throw new TypeError('builder belief snapshot could not be inspected for immutable issuance');
  }
  const keys = Reflect.ownKeys(descriptors);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    const descriptor = descriptors[key];
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      throw new TypeError('builder belief snapshot must contain data properties only');
    }
    deepFreezeBeliefSnapshot(descriptor.value, seen);
  }
  try {
    Object.freeze(value);
  } catch (_freezeError) {
    throw new TypeError('builder belief snapshot could not be made immutable');
  }
  return value;
}

function sha256(value) {
  return sha256Hex(typeof value === 'string' ? value : stableJson(value));
}

function ownField(record, key) {
  if (!isRecord(record)) return { present: false, status: 'malformed_parent' };
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch (_error) {
    return { present: true, status: 'reflection_error' };
  }
  if (!descriptor) return { present: false, status: 'absent' };
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { present: true, status: 'accessor' };
  }
  return { present: true, value: descriptor.value, status: 'present' };
}

function readPath(root, path) {
  let current = root;
  for (let index = 0; index < path.length; index += 1) {
    const segment = path[index];
    const next = ownField(current, segment);
    if (!next.present) return { present: false, status: next.status };
    if (next.status !== 'present') return { present: true, status: next.status };
    current = next.value;
  }
  return { present: true, value: current, status: 'present' };
}

function classifyValue(value) {
  if (value === undefined) return 'explicit_undefined';
  if (value === null) return 'explicit_null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'malformed_non_finite_number';
    if (value === 0) return 'observed_numeric_zero';
    if (value > 0) return 'observed_numeric_positive';
    return 'observed_numeric_negative';
  }
  if (typeof value === 'boolean') return value ? 'observed_boolean_true' : 'observed_boolean_false';
  if (typeof value === 'string') return value.trim() ? 'malformed_numeric_string_or_text' : 'malformed_empty_string';
  return 'malformed_non_scalar';
}

function strictProfileNumber(read) {
  if (!read.present) return { knownness: read.status, value: null };
  if (read.status !== 'present') return { knownness: 'malformed_' + read.status, value: null };
  const knownness = classifyValue(read.value);
  if (knownness === 'observed_numeric_zero' || knownness === 'observed_numeric_positive') {
    return { knownness, value: read.value };
  }
  return { knownness, value: null };
}

function safePublicValue(fieldName, value) {
  if (fieldName !== 'effects') {
    if (value === null || arrayIncludes(['string', 'number', 'boolean'], typeof value)) return value;
    return undefined;
  }
  if (!Array.isArray(value)) return undefined;
  const rows = [];
  for (let rowIndex = 0; rowIndex < value.length; rowIndex += 1) {
    const row = value[rowIndex];
    if (!isRecord(row)) continue;
    const projected = {};
    const fields = ['key', 'kind', 'label', 'turns', 'value'];
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const key = fields[fieldIndex];
      const member = ownField(row, key);
      if (!member.present || member.status !== 'present') continue;
      const scalar = member.value;
      if (scalar === null || arrayIncludes(['string', 'number', 'boolean'], typeof scalar)) {
        projected[key] = scalar;
      }
    }
    if (Object.keys(projected).length) arrayPush(rows, projected);
  }
  return rows;
}

function projectPublicEffectsFromR244Observation(observation) {
  if (!isRecord(observation)) {
    return { value: null, knownness: 'effect_member_observation_unavailable',
      memberCount: null, malformedMemberCount: null };
  }
  const knownnessRead = ownField(observation, 'knownness');
  const effectsRead = ownField(observation, 'effects');
  const countRead = ownField(observation, 'effectCount');
  if (!knownnessRead.present || knownnessRead.status !== 'present'
      || typeof knownnessRead.value !== 'string'
      || !effectsRead.present || effectsRead.status !== 'present') {
    return { value: null, knownness: 'effect_member_observation_malformed',
      memberCount: null, malformedMemberCount: null };
  }
  const containerKnownness = knownnessRead.value;
  if (!arrayIncludes(['empty_array', 'nonempty_array'], containerKnownness)) {
    return {
      value: null,
      knownness: containerKnownness === 'source_field_absent' ? 'absent' : containerKnownness,
      memberCount: countRead.present && countRead.status === 'present' ? countRead.value : null,
      malformedMemberCount: null
    };
  }
  if (!Array.isArray(effectsRead.value)
      || (containerKnownness === 'empty_array') !== (effectsRead.value.length === 0)) {
    return { value: null, knownness: 'effect_member_observation_malformed',
      memberCount: null, malformedMemberCount: null };
  }
  if (containerKnownness === 'empty_array') {
    return { value: [], knownness: 'empty_array', memberCount: 0, malformedMemberCount: 0 };
  }
  const rows = [];
  let malformedMemberCount = 0;
  for (let effectIndex = 0; effectIndex < effectsRead.value.length; effectIndex += 1) {
    const effect = effectsRead.value[effectIndex];
    if (!isRecord(effect)) {
      arrayPush(rows, {});
      malformedMemberCount += 1;
      continue;
    }
    const fieldsRead = ownField(effect, 'fields');
    const unmodeledRead = ownField(effect, 'unmodeledMemberCount');
    if (!fieldsRead.present || fieldsRead.status !== 'present' || !isRecord(fieldsRead.value)
        || !unmodeledRead.present || unmodeledRead.status !== 'present'
        || !Number.isSafeInteger(unmodeledRead.value) || unmodeledRead.value < 0) {
      arrayPush(rows, {});
      malformedMemberCount += 1;
      continue;
    }
    const projected = {};
    let malformedMember = unmodeledRead.value > 0;
    for (let fieldIndex = 0; fieldIndex < EFFECT_SOURCE_FIELDS.length; fieldIndex += 1) {
      const field = EFFECT_SOURCE_FIELDS[fieldIndex];
      const fieldRead = ownField(fieldsRead.value, field);
      if (!fieldRead.present || fieldRead.status !== 'present' || !isRecord(fieldRead.value)) {
        malformedMember = true;
        continue;
      }
      const valueTypeRead = ownField(fieldRead.value, 'valueType');
      const valueRead = ownField(fieldRead.value, 'value');
      const sourceStateRead = ownField(fieldRead.value, 'sourceFieldState');
      if (!valueTypeRead.present || valueTypeRead.status !== 'present'
          || !valueRead.present || valueRead.status !== 'present'
          || !sourceStateRead.present || sourceStateRead.status !== 'present') {
        malformedMember = true;
        continue;
      }
      if (valueTypeRead.value === 'unavailable') {
        if (!arrayIncludes(['absent', 'inherited'], sourceStateRead.value)) malformedMember = true;
        continue;
      }
      if (valueTypeRead.value === 'null' && valueRead.value === null) {
        projected[field] = null;
      } else if (arrayIncludes(['string', 'number', 'boolean'], valueTypeRead.value)
          && typeof valueRead.value === valueTypeRead.value) {
        projected[field] = valueRead.value;
      } else {
        malformedMember = true;
      }
    }
    arrayPush(rows, projected);
    if (malformedMember) malformedMemberCount += 1;
  }
  return {
    value: rows,
    knownness: malformedMemberCount > 0 ? 'nonempty_array_with_malformed_members' : 'nonempty_array',
    memberCount: rows.length,
    malformedMemberCount
  };
}

function classifyPublicFieldRead(spec, read) {
  if (!read.present) return { value: null, knownness: read.status };
  if (read.status !== 'present') return { value: null, knownness: 'malformed_' + read.status };
  const raw = read.value;
  if (raw === undefined) return { value: null, knownness: 'explicit_undefined' };
  if (raw === null) return { value: null, knownness: 'explicit_null' };

  if (spec.valueType === 'string') {
    if (typeof raw !== 'string') return { value: null, knownness: 'malformed_string_type' };
    return raw.trim()
      ? { value: raw, knownness: 'observed_nonempty_string' }
      : { value: null, knownness: 'malformed_empty_string' };
  }
  if (spec.valueType === 'boolean') {
    return typeof raw === 'boolean'
      ? { value: raw, knownness: raw ? 'observed_boolean_true' : 'observed_boolean_false' }
      : { value: null, knownness: 'malformed_boolean_type' };
  }
  if (arrayIncludes(['nonnegative_number', 'positive_number'], spec.valueType)) {
    if (typeof raw !== 'number') return { value: null, knownness: 'malformed_numeric_type' };
    if (!Number.isFinite(raw)) return { value: null, knownness: 'malformed_non_finite_number' };
    if (raw < 0) return { value: null, knownness: 'malformed_negative_number' };
    if (spec.valueType === 'positive_number' && raw === 0) {
      return { value: null, knownness: 'malformed_non_positive_number' };
    }
    return { value: raw, knownness: raw === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive' };
  }
  if (arrayIncludes(['nonnegative_safe_integer', 'positive_safe_integer'], spec.valueType)) {
    if (typeof raw !== 'number') return { value: null, knownness: 'malformed_numeric_type' };
    if (!Number.isFinite(raw)) return { value: null, knownness: 'malformed_non_finite_number' };
    if (!Number.isSafeInteger(raw)) return { value: null, knownness: 'malformed_unsafe_integer' };
    if (raw < 0) return { value: null, knownness: 'malformed_negative_number' };
    if (spec.valueType === 'positive_safe_integer' && raw === 0) {
      return { value: null, knownness: 'malformed_non_positive_integer' };
    }
    return { value: raw, knownness: raw === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive' };
  }
  const value = safePublicValue(spec.name, raw);
  return value === undefined
    ? { value: null, knownness: 'malformed_public_value' }
    : { value, knownness: classifyValue(raw) };
}

function projectCurrentPublicState(unit, effectMemberObservations) {
  const fields = ownField(unit, 'fields');
  const source = fields.present && fields.status === 'present' && isRecord(fields.value)
    ? fields.value : {};
  const projected = {};
  for (let publicFieldIndex = 0; publicFieldIndex < PUBLIC_FIELDS.length; publicFieldIndex += 1) {
    const spec = PUBLIC_FIELDS[publicFieldIndex];
    let sourceField = spec.wire;
    let sourcePathField = spec.sourceField;
    let read = ownField(source, sourceField);
    // Only an absent or explicitly blank class label falls back to role. An
    // accessor/reflection failure is retained as malformed, never hidden by a
    // second source field.
    if (spec.name === 'class' && (!read.present
        || (read.status === 'present' && (read.value === null || read.value === '')))) {
      sourceField = 'role';
      sourcePathField = 'role';
      read = ownField(source, sourceField);
    }

    if (spec.name === 'effects') {
      // R246 deliberately does not expose the raw response-owned effects array.
      // Public display values come only from the exact-response R244 sidecar,
      // whose array members and own scalar fields were already sanitized.
      const effects = projectPublicEffectsFromR244Observation(effectMemberObservations);
      projected[spec.name] = {
        value: effects.value,
        knownness: effects.knownness,
        evidenceClass: isRecord(effectMemberObservations)
          ? effectMemberObservations.evidenceClass || 'unknown' : 'unknown',
        temporalScope: 'current_same_response_roster',
        sourcePath: 'teams.' + unit.side + '.players_by_num.' + unit.slot + '.' + sourcePathField,
        memberCount: effects.memberCount,
        malformedMemberCount: effects.malformedMemberCount
      };
      continue;
    }

    const observation = classifyPublicFieldRead(spec, read);
    projected[spec.name] = {
      value: observation.value,
      knownness: observation.knownness,
      evidenceClass: 'observed_context',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'teams.' + unit.side + '.players_by_num.' + unit.slot + '.' + sourcePathField
    };
  }
  return projected;
}

function requireDigest(value, label) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/i.test(value)) {
    throw new TypeError(label + ' must be a 64-character SHA-256 hex digest');
  }
  return value.toLowerCase();
}

function normalizeDecisionCursor(cursor, expectedTurnNo) {
  if (!isRecord(cursor)) throw new TypeError('decisionCursor is required');
  const turnNo = ownField(cursor, 'turnNo');
  const actionIndex = ownField(cursor, 'actionIndex');
  const eventOrder = ownField(cursor, 'eventOrder');
  if (!turnNo.present || turnNo.status !== 'present'
      || !Number.isSafeInteger(turnNo.value) || turnNo.value < 0
      || !actionIndex.present || actionIndex.status !== 'present'
      || !(actionIndex.value === null || (Number.isSafeInteger(actionIndex.value) && actionIndex.value >= 0))
      || !eventOrder.present || eventOrder.status !== 'present'
      || !(eventOrder.value === null || (Number.isSafeInteger(eventOrder.value) && eventOrder.value >= 0))) {
    throw new TypeError('decisionCursor must explicitly provide safe turnNo and nullable actionIndex/eventOrder values');
  }
  if (turnNo.value !== expectedTurnNo) {
    throw new TypeError('decisionCursor.turnNo must match the same-response roster/log turn');
  }
  return { turnNo: turnNo.value, actionIndex: actionIndex.value, eventOrder: eventOrder.value };
}

const R558_DECISION_POINT_SCHEMA = 'veyra.strategic_move.decision_point_identity.r558.v1';

function validateDecisionPointIdentity(identity, currentViewerBinding, decisionCursor) {
  if (identity == null) return null;
  if (!isRecord(identity)
      || arrayJoin(arraySort(Object.keys(identity)), '|') !== arrayJoin(arraySort([
        'schema', 'actorId', 'side', 'decisionCursor', 'rootStateSha256',
        'candidateSetSha256', 'candidateCount'
      ]), '|')
      || identity.schema !== R558_DECISION_POINT_SCHEMA
      || typeof identity.actorId !== 'string' || !identity.actorId.trim()
      || identity.actorId !== currentViewerBinding.actorId
      || identity.side !== currentViewerBinding.side
      || !isRecord(identity.decisionCursor)
      || arrayJoin(arraySort(Object.keys(identity.decisionCursor)), '|') !== 'actionIndex|eventOrder|turnNo'
      || !Number.isSafeInteger(identity.decisionCursor.turnNo) || identity.decisionCursor.turnNo < 0
      || !Number.isSafeInteger(identity.decisionCursor.actionIndex) || identity.decisionCursor.actionIndex < 0
      || !Number.isSafeInteger(identity.decisionCursor.eventOrder) || identity.decisionCursor.eventOrder < 0
      || identity.decisionCursor.turnNo !== decisionCursor.turnNo
      || identity.decisionCursor.actionIndex !== decisionCursor.actionIndex
      || identity.decisionCursor.eventOrder !== decisionCursor.eventOrder
      || typeof identity.rootStateSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(identity.rootStateSha256)
      || typeof identity.candidateSetSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(identity.candidateSetSha256)
      || !Number.isSafeInteger(identity.candidateCount) || identity.candidateCount < 1 || identity.candidateCount > 512) {
    throw new TypeError('decisionPointIdentity must be the exact R558 actor/side/root/candidate/cursor identity for this belief');
  }
  return {
    schema: identity.schema,
    actorId: identity.actorId,
    side: identity.side,
    decisionCursor: {
      turnNo: identity.decisionCursor.turnNo,
      actionIndex: identity.decisionCursor.actionIndex,
      eventOrder: identity.decisionCursor.eventOrder
    },
    rootStateSha256: identity.rootStateSha256.toLowerCase(),
    candidateSetSha256: identity.candidateSetSha256.toLowerCase(),
    candidateCount: identity.candidateCount
  };
}

function classifyResourceTransitionField(formula, field, valueType) {
  const read = ownField(formula, field);
  if (!read.present) return { value: null, knownness: read.status === 'absent' ? 'source_field_absent' : 'malformed_parent' };
  if (read.status !== 'present') return { value: null, knownness: 'malformed_' + read.status };
  if (read.value === null) return { value: null, knownness: 'explicit_null' };
  if (valueType === 'string') {
    return typeof read.value === 'string' && read.value.trim()
      ? { value: read.value, knownness: 'nonempty_string' }
      : { value: null, knownness: typeof read.value === 'string' ? 'malformed_empty_string' : 'malformed_string_type' };
  }
  if (valueType === 'boolean') {
    return typeof read.value === 'boolean'
      ? { value: read.value, knownness: read.value ? 'observed_boolean_true' : 'observed_boolean_false' }
      : { value: null, knownness: 'malformed_boolean_type' };
  }
  return typeof read.value === 'number' && Number.isFinite(read.value) && read.value >= 0
    ? { value: read.value, knownness: read.value === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive' }
    : { value: null, knownness: typeof read.value === 'number' ? 'malformed_nonnegative_number' : 'malformed_numeric_type' };
}

function normalizeActorResourceTransitionObservations({
  identity, matchId, observationBatch, batchCursor, rosterByKey, responseEventsByLogId
} = {}) {
  const logRows = new Map();
  for (let rowIndex = 0; rowIndex < observationBatch.logRows.length; rowIndex += 1) {
    const row = observationBatch.logRows[rowIndex];
    if (!isRecord(row)) continue;
    const logIdRead = ownField(row, 'logId');
    if (logIdRead.present && logIdRead.status === 'present' && Number.isSafeInteger(logIdRead.value)) {
      logRows.set(logIdRead.value, row);
    }
  }
  const projected = [];
  for (let rowIndex = 0; rowIndex < observationBatch.resourceObservations.length; rowIndex += 1) {
    const row = observationBatch.resourceObservations[rowIndex];
    if (!isRecord(row)) continue;
    const rowMatchId = ownField(row, 'matchId');
    const logId = ownField(row, 'logId');
    const kind = ownField(row, 'kind');
    const source = ownField(row, 'source');
    const temporalScope = ownField(row, 'temporalScope');
    const actorRead = ownField(row, 'actor');
    if (!rowMatchId.present || rowMatchId.status !== 'present'
        || String(rowMatchId.value) !== String(matchId)
        || !logId.present || logId.status !== 'present'
        || !Number.isSafeInteger(logId.value) || logId.value < 1
        || logId.value > batchCursor.lastLogId
        || logId.value <= (batchCursor.sinceLogId ?? -1)
        || !kind.present || kind.status !== 'present' || kind.value !== 'advanced_resource'
        || !source.present || source.status !== 'present' || source.value !== SOURCE
        || !temporalScope.present || temporalScope.status !== 'present'
        || temporalScope.value !== 'event_transition_not_inferred_current_resource'
        || !actorRead.present || actorRead.status !== 'present' || !isRecord(actorRead.value)) continue;
    const actorKey = ownField(actorRead.value, 'key');
    const actorSide = ownField(actorRead.value, 'side');
    if (!actorKey.present || actorKey.status !== 'present'
        || typeof actorKey.value !== 'string' || !actorKey.value.trim()
        || !actorSide.present || actorSide.status !== 'present'
        || !arrayIncludes(['ally', 'enemy'], actorSide.value)) continue;
    const mapped = rosterByKey.get(actorSide.value + '|' + actorKey.value);
    const responseEvent = responseEventsByLogId.get(logId.value);
    if (!responseEvent || responseEvent.eventKind !== 'advanced_resource') continue;
    if ((mapped ? mapped.identity.ref : null) !== responseEvent.actorRef) {
      throw new TypeError('advanced-resource actor join must agree with the canonical R246 response event');
    }
    if (responseEvent.actorRef !== identity.ref) continue;
    const sourceLog = logRows.get(logId.value);
    const sourceLogKind = sourceLog ? ownField(sourceLog, 'kind') : { present: false };
    const hasDetails = sourceLog ? ownField(sourceLog, 'hasDetails') : { present: false };
    const hasFormula = sourceLog ? ownField(sourceLog, 'hasFormula') : { present: false };
    if (!sourceLogKind.present || sourceLogKind.status !== 'present'
        || sourceLogKind.value !== 'advanced_resource'
        || !hasDetails.present || hasDetails.status !== 'present' || hasDetails.value !== true
        || !hasFormula.present || hasFormula.status !== 'present' || hasFormula.value !== true) continue;
    const formulaRead = ownField(row, 'formula');
    if (!formulaRead.present || formulaRead.status !== 'present' || !isRecord(formulaRead.value)) continue;
    arrayPush(projected, {
      matchId: String(matchId),
      logId: logId.value,
      actorRef: responseEvent.actorRef,
      actorSide: identity.side,
      ...responseEventOrderingMetadata(responseEvent),
      source: SOURCE,
      sourcePath: 'new_logs[id=' + logId.value + '].details.formula',
      evidenceRef: 'live-response:' + String(matchId) + ':log:' + logId.value,
      temporalScope: 'event_transition_not_inferred_current_resource',
      ordering: 'response_array_position_only_not_gameplay_chronology',
      decisionEligible: false,
      decisionEligibilityReason: 'source_authenticated_per_event_cursor_producer_unavailable',
      fields: {
        resource: classifyResourceTransitionField(formulaRead.value, 'resource', 'string'),
        before: classifyResourceTransitionField(formulaRead.value, 'before', 'number'),
        after: classifyResourceTransitionField(formulaRead.value, 'after', 'number'),
        max: classifyResourceTransitionField(formulaRead.value, 'max', 'number'),
        consumedBeforeGain: classifyResourceTransitionField(formulaRead.value, 'consumed_before_gain', 'boolean')
      }
    });
  }
  arraySort(projected, (a, b) => a.responseOrdinal - b.responseOrdinal);
  return projected;
}

function resourceTransitionKnownnessForDigest(observations) {
  return arrayMap((Array.isArray(observations) ? observations : []), row => ({
    logId: row.logId,
    actorRef: row.actorRef,
    eventRef: row.eventRef,
    responseOrdinal: row.responseOrdinal,
    orderingSemantics: row.orderingSemantics,
    temporalScope: row.temporalScope,
    decisionEligible: row.decisionEligible,
    fields: copyRecordEntries(row.fields || {},
      value => fieldKnownnessForDigest(value && value.knownness))
  }));
}

function validateObservationBatch(batch, matchId) {
  if (!isRecord(batch) || batch.schemaVersion !== '1.3.0'
      || batch.source !== SOURCE
      || String(batch.matchId) !== String(matchId)
      || !Number.isSafeInteger(batch.turnNo) || batch.turnNo < 0
      || !Number.isSafeInteger(batch.lastLogId) || batch.lastLogId < 0
      || !Array.isArray(batch.rosterState) || !Array.isArray(batch.attackObservations)
      || !Array.isArray(batch.effectObservations) || !Array.isArray(batch.resourceObservations)
      || !Array.isArray(batch.supportObservations) || !Array.isArray(batch.logRows)
      || !isRecord(batch.cursor)) {
    throw new TypeError('observationBatch must be an exact R246 state-response observation');
  }
  const sinceLogId = batch.cursor.sinceLogId;
  const lastLogId = batch.cursor.lastLogId;
  if (lastLogId !== batch.lastLogId
      || !(sinceLogId === null || (Number.isSafeInteger(sinceLogId) && sinceLogId >= 0))
      || typeof batch.cursor.status !== 'string') {
    throw new TypeError('observationBatch cursor must retain its exact response watermark and since_log_id');
  }
  return {
    sinceLogId,
    lastLogId,
    status: batch.cursor.status,
    contiguous: batch.cursor.status === 'contiguous_response_batch_only'
  };
}

function profileChannelsForObservation(observation, role) {
  const specs = CHANNEL_SPECS[role];
  const channels = {};
  const profileValues = {};
  const profileFields = arrayConcat(ENGINE_PROFILE_FIELDS, AUXILIARY_PROFILE_FIELDS);
  for (let fieldIndex = 0; fieldIndex < profileFields.length; fieldIndex += 1) {
    const field = profileFields[fieldIndex];
    const spec = specs[field];
    if (!spec) {
      channels[field] = { value: null, knownness: 'not_projected_for_exchange_role' };
      continue;
    }
    const read = readPath(observation, spec.path);
    const normalized = strictProfileNumber(read);
    channels[field] = {
      value: normalized.value,
      knownness: normalized.knownness,
      evidenceClass: 'observed_context',
      temporalScope: 'this_exchange_only',
      sourcePath: 'new_logs[id=' + observation.logId + '].details.formula.' + spec.field
    };
    if (normalized.value !== null) profileValues[field] = normalized.value;
  }
  return { channels, profileValues };
}

function projectTypedExchangeFields(source) {
  const projected = {};
  if (!isRecord(source)) return projected;
  const fields = Object.keys(source);
  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    const value = source[field];
    if (typeof value === 'number' && Number.isFinite(value)) {
      projected[field] = {
        value,
        knownness: value === 0 ? 'observed_numeric_zero' : 'observed_numeric',
        temporalScope: 'this_exchange_only'
      };
    } else if (typeof value === 'boolean') {
      projected[field] = {
        value,
        knownness: value ? 'observed_boolean_true' : 'observed_boolean_false',
        temporalScope: 'this_exchange_only'
      };
    }
  }
  return projected;
}

function projectExchangeCombatStatBreakdown(observation, role, unitRef) {
  const sectionName = role === 'actor' ? 'actorCombatStats' : 'targetCombatStats';
  const sectionRead = ownField(observation, sectionName);
  const section = sectionRead.present && sectionRead.status === 'present'
      && isRecord(sectionRead.value) ? sectionRead.value : {};
  const schemaFields = LiveCombatStatObservationR246.EXCHANGE_COMBAT_STAT_COMPONENT_FIELDS[role] || [];
  const fields = arrayMap(schemaFields, spec => {
    const read = readPath(section, spec.componentPath.split('.'));
    let value = null;
    let knownness;
    let sourceValueType = 'absent';
    if (!read.present) {
      knownness = 'source_field_absent';
    } else if (read.status !== 'present') {
      knownness = 'malformed_' + read.status;
      sourceValueType = 'unavailable';
    } else {
      const raw = read.value;
      sourceValueType = raw === null ? 'null' : raw === undefined ? 'undefined'
        : Array.isArray(raw) ? 'array' : typeof raw;
      if (raw === null) knownness = 'explicit_null';
      else if (raw === undefined) knownness = 'explicit_undefined';
      else if (typeof raw !== 'number') knownness = 'malformed_non_numeric_type';
      else if (!Number.isFinite(raw)) knownness = 'malformed_non_finite_number';
      else {
        value = raw;
        knownness = raw === 0 ? 'observed_numeric_zero'
          : raw > 0 ? 'observed_numeric_positive' : 'observed_numeric_negative';
      }
    }
    return {
      componentPath: spec.componentPath,
      sourceField: spec.sourceField,
      sourcePath: 'new_logs[id=' + observation.logId + '].details.formula.' + spec.sourceField,
      value,
      knownness,
      sourceFieldState: knownness,
      sourceValueType,
      evidenceClass: value !== null ? 'observed_context' : 'unknown',
      temporalScope: 'this_exchange_only',
      decisionEligible: false,
      currentStatsPromotion: 'forbidden_without_newer_observation_or_explicit_state_rule'
    };
  });
  return {
    schema: EXCHANGE_COMBAT_STAT_BREAKDOWN_SCHEMA,
    unitRef,
    matchId: String(observation.matchId),
    logId: observation.logId,
    role,
    sourcePath: 'new_logs[id=' + observation.logId + '].details.formula',
    temporalScope: 'this_exchange_only',
    decisionEligible: false,
    currentStatsPromotion: 'forbidden_without_newer_observation_or_explicit_state_rule',
    observedNumericFieldCount: arrayFilter(fields, row => row.evidenceClass === 'observed_context').length,
    fields
  };
}

function exchangeStatBreakdownKnownnessForDigest(observations) {
  return arrayMap((observations || []), observation => ({
    unitRef: observation.unitRef,
    logId: observation.logId,
    role: observation.role,
    schema: observation.schema,
    fields: arrayMap(observation.fields, row => ({
      componentPath: row.componentPath,
      sourceField: row.sourceField,
      knownness: fieldKnownnessForDigest(row.knownness),
      sourceValueType: row.sourceValueType
    }))
  }));
}

function responseEventOrderingMetadata(responseEvent) {
  if (!isRecord(responseEvent)
      || typeof responseEvent.eventRef !== 'string'
      || !responseEvent.eventRef.trim()
      || !Number.isSafeInteger(responseEvent.responseOrdinal)
      || responseEvent.responseOrdinal < 0
      || !Number.isSafeInteger(responseEvent.logId)
      || responseEvent.logId < 1
      || responseEvent.temporalScope !== 'this_source_response_only'
      || responseEvent.actionIndex !== null
      || responseEvent.eventOrder !== null
      || responseEvent.actionIndexKnownness !== 'not_exposed_by_current_source_contract'
      || responseEvent.eventOrderKnownness !== 'not_exposed_by_current_source_contract'
      || responseEvent.decisionEligible !== false) {
    throw new TypeError('response event must retain the R246 source-local ordinal without claiming gameplay chronology');
  }
  return {
    eventRef: responseEvent.eventRef,
    responseOrdinal: responseEvent.responseOrdinal,
    responseOrdinalKnownness: 'observed_response_array_position',
    orderingSemantics: 'observed_response_array_order_only_not_gameplay_chronology',
    actionIndex: null,
    actionIndexKnownness: responseEvent.actionIndexKnownness,
    eventOrder: null,
    eventOrderKnownness: responseEvent.eventOrderKnownness
  };
}

function makeExchangeObservation(observation, role, unitRef, responseEvent) {
  const profile = profileChannelsForObservation(observation, role);
  const combatStatBreakdown = projectExchangeCombatStatBreakdown(observation, role, unitRef);
  const skill = ownField(observation, 'skill');
  const skillRecord = skill.present && skill.status === 'present' && isRecord(skill.value)
    ? skill.value : {};
  const skillName = ownField(skillRecord, 'name');
  const logId = observation.logId;
  if (!isRecord(responseEvent) || responseEvent.logId !== logId || responseEvent.eventKind !== 'attack') {
    throw new TypeError('attack formula observation must resolve to its exact R246 response event');
  }
  const responseOrdering = responseEventOrderingMetadata(responseEvent);
  const evidenceRef = 'live-response:' + observation.matchId + ':log:' + logId;
  const safeEvidence = {
    matchId: observation.matchId,
    logId,
    unitRef,
    role,
    source: SOURCE,
    sourcePath: 'new_logs[id=' + logId + '].details.formula',
    responseOrdering,
    channels: profile.channels,
    combatStatBreakdown,
    resolution: projectTypedExchangeFields(observation.resolution),
    exchange: projectTypedExchangeFields(observation.exchange),
    skillName: skillName.present && skillName.status === 'present'
      && typeof skillName.value === 'string' ? skillName.value : null
  };
  return {
    matchId: observation.matchId,
    logId,
    ...responseOrdering,
    unitRef,
    role,
    observationKind: 'attack_exchange_formula_snapshot',
    temporalScope: 'this_exchange_only',
    currentStatsPromotion: 'forbidden_without_newer_observation_or_explicit_state_rule',
    evidenceClass: 'observed_context',
    evidenceRef,
    evidenceSha256: sha256(safeEvidence),
    skillName: safeEvidence.skillName,
    channels: profile.channels,
    profileValues: profile.profileValues,
    combatStatBreakdown: safeEvidence.combatStatBreakdown,
    exchangeResolution: safeEvidence.resolution,
    exchangeContext: safeEvidence.exchange,
    decisionEligibility: {
      eligibleAtDecision: false,
      reason: 'source_authenticated_per_event_cursor_producer_unavailable',
      eventCursor: null,
      evidenceRef: null,
      evidenceSha256: null
    }
  };
}

function unitStructuralIdentity(unit, observationBatch, matchId) {
  const sideRead = ownField(unit, 'side');
  const slotRead = ownField(unit, 'slot');
  const keyRead = ownField(unit, 'unitKey');
  const matchRead = ownField(unit, 'matchId');
  const turnRead = ownField(unit, 'turnNo');
  const logRead = ownField(unit, 'observedAtLogId');
  const sourceRead = ownField(unit, 'source');
  const kindRead = ownField(unit, 'observationKind');
  if (!sideRead.present || sideRead.status !== 'present'
      || !arrayIncludes(['ally', 'enemy'], sideRead.value)
      || !slotRead.present || slotRead.status !== 'present'
      || typeof slotRead.value !== 'string' || !slotRead.value.trim()
      || !keyRead.present || keyRead.status !== 'present'
      || typeof keyRead.value !== 'string' || !keyRead.value.trim()
      || !matchRead.present || matchRead.status !== 'present'
      || String(matchRead.value) !== String(matchId)
      || !turnRead.present || turnRead.status !== 'present'
      || turnRead.value !== observationBatch.turnNo
      || !logRead.present || logRead.status !== 'present'
      || logRead.value !== observationBatch.lastLogId
      || !sourceRead.present || sourceRead.value !== SOURCE
      || !kindRead.present || kindRead.value !== 'current_roster_display_snapshot') {
    throw new TypeError('R246 roster rows require exact same-response match, cursor, turn, source, side, slot and unitKey bindings');
  }
  return {
    side: sideRead.value,
    slot: slotRead.value,
    unitKey: keyRead.value,
    ref: sideRead.value + ':' + slotRead.value
  };
}

function currentStatFieldPresence(unit) {
  const read = ownField(unit, 'combatStatFieldsPresent');
  if (!read.present || read.status !== 'present' || !Array.isArray(read.value)) return [];
  return arrayFilter(read.value, value => typeof value === 'string');
}

function makeDirectCombatStatObservations(unit, identity, matchId, observationBatch) {
  const valuesRead = ownField(unit, 'combatStatValues');
  const statesRead = ownField(unit, 'combatStatFieldStates');
  const values = valuesRead.present && valuesRead.status === 'present' && isRecord(valuesRead.value)
    ? valuesRead.value : {};
  const states = statesRead.present && statesRead.status === 'present' && isRecord(statesRead.value)
    ? statesRead.value : {};
  const fieldsPresent = currentStatFieldPresence(unit);
  return arrayMap(DIRECT_COMBAT_STAT_FIELDS, field => {
    let listedPresent = false;
    for (let index = 0; index < fieldsPresent.length; index += 1) {
      if (fieldsPresent[index] === field) {
        listedPresent = true;
        break;
      }
    }
    const valuePresent = Object.prototype.hasOwnProperty.call(values, field);
    let normalized = { value: null, knownness: 'source_field_absent' };
    let presenceKnownness = 'source_field_absent';
    if (listedPresent && valuePresent) {
      normalized = strictProfileNumber({ present: true, status: 'present', value: values[field] });
      presenceKnownness = 'source_field_present';
    } else if (listedPresent) {
      normalized = { value: null, knownness: 'adapter_presence_without_value' };
      presenceKnownness = 'adapter_presence_without_value';
    } else if (valuePresent) {
      normalized = { value: null, knownness: 'adapter_value_without_presence' };
      presenceKnownness = 'adapter_value_without_presence';
    }
    const sourceFieldState = Object.prototype.hasOwnProperty.call(states, field)
      && typeof states[field] === 'string'
      ? states[field] : valuePresent ? classifyValue(values[field]) : 'absent';
    const known = normalized.value !== null;
    return {
      field,
      value: normalized.value,
      knownness: normalized.knownness,
      presenceKnownness,
      sourceFieldState,
      evidenceClass: known ? 'observed_context' : 'unknown',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'teams.' + identity.side + '.players_by_num.' + identity.slot + '.' + field,
      matchId: String(matchId),
      turnNo: observationBatch.turnNo,
      observedAtLogId: observationBatch.lastLogId
    };
  });
}

function makeCurrentPrivateProfile(unit, unitRef, matchId, observationBatch) {
  const sourceValues = ownField(unit, 'combatStatValues');
  const sourceStates = ownField(unit, 'combatStatFieldStates');
  const values = sourceValues.present && sourceValues.status === 'present' && isRecord(sourceValues.value)
    ? sourceValues.value : {};
  const states = sourceStates.present && sourceStates.status === 'present' && isRecord(sourceStates.value)
    ? sourceStates.value : {};
  const channels = {};
  const profileValues = {};
  for (let fieldIndex = 0; fieldIndex < ENGINE_PROFILE_FIELDS.length; fieldIndex += 1) {
    const field = ENGINE_PROFILE_FIELDS[fieldIndex];
    const candidates = CURRENT_PROFILE_SOURCE_FIELDS[field] || [];
    const present = arrayFilter(candidates, candidate => Object.prototype.hasOwnProperty.call(values, candidate));
    if (present.length === 0) {
      channels[field] = {
        value: null,
        knownness: 'not_observed_as_current_profile',
        evidenceClass: 'unknown',
        temporalScope: 'current_decision_state'
      };
      continue;
    }
    if (present.length !== 1) {
      channels[field] = {
        value: null,
        knownness: 'ambiguous_multiple_current_source_fields',
        evidenceClass: 'unknown',
        temporalScope: 'current_same_response_roster'
      };
      continue;
    }
    const sourceField = present[0];
    const normalized = strictProfileNumber({ present: true, status: 'present', value: values[sourceField] });
    const sourceState = Object.prototype.hasOwnProperty.call(states, sourceField)
      ? states[sourceField] : classifyValue(values[sourceField]);
    const known = normalized.value !== null;
    channels[field] = {
      value: normalized.value,
      knownness: normalized.knownness,
      sourceFieldState: sourceState,
      evidenceClass: known ? 'observed_context' : 'unknown',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'teams.' + unit.side + '.players_by_num.' + unit.slot + '.' + sourceField,
      matchId: String(matchId),
      observedAtLogId: observationBatch.lastLogId,
      turnNo: observationBatch.turnNo
    };
    if (known) profileValues[field] = normalized.value;
  }
  const missingEngineFields = arrayFilter(ENGINE_PROFILE_FIELDS, field =>
    !Object.prototype.hasOwnProperty.call(profileValues, field));
  const hasCurrentValues = Object.keys(profileValues).length > 0;
  const revision = hasCurrentValues ? sha256({
    matchId: String(matchId),
    unitRef,
    turnNo: observationBatch.turnNo,
    observedAtLogId: observationBatch.lastLogId,
    channels
  }) : null;
  return {
    status: !hasCurrentValues ? 'not_established_by_current_roster'
      : missingEngineFields.length ? 'partial_same_response_profile' : 'complete_same_response_profile',
    channels,
    profileValues,
    missingEngineFields,
    loadoutRevision: {
      value: null,
      knownness: 'not_exposed_in_current_source_contract'
    },
    profileEvidenceRevision: revision,
    profileEvidenceRevisionMeaning: revision
      ? 'hash_of_same_response_profile_values_not_a_loadout_revision'
      : 'no_current_profile_revision_exchange_evidence_is_separate'
  };
}

function fieldKnownnessForDigest(knownness) {
  if (typeof knownness !== 'string') return 'field_knownness_not_observed';
  if (arrayIncludes([
    'observed_numeric_zero', 'observed_numeric_positive', 'observed_numeric_negative',
    'number_zero', 'number_positive', 'number_negative'
  ], knownness)) return 'observed_numeric';
  if (arrayIncludes([
    'observed_boolean_true', 'observed_boolean_false', 'boolean_true', 'boolean_false'
  ], knownness)) return 'observed_boolean';
  if (knownness === 'empty_string' || knownness === 'nonempty_string') {
    return 'observed_string';
  }
  if (knownness === 'empty_array' || knownness === 'nonempty_array') {
    return 'observed_array';
  }
  if (knownness === 'empty_object' || knownness === 'nonempty_object') {
    return 'observed_object';
  }
  // Preserve malformed/absent/inherited/accessor/reflection categories. Exact
  // values remain in world/evidence state, not in the knownness digest.
  return knownness;
}

function rowKnownnessForDigest(row) {
  return fieldKnownnessForDigest(row && row.knownness);
}

function expectedCurrentStatePaths(fields, identity) {
  const output = {};
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    output[field] = 'teams.' + identity.side + '.players_by_num.' + identity.slot + '.' + field;
  }
  return output;
}

function normalizeCurrentStatusObservations(unit, identity, matchId, observationBatch) {
  const expectedPaths = expectedCurrentStatePaths(CURRENT_STATUS_FIELDS, identity);
  const read = ownField(unit, 'statusObservations');
  const rows = read.present && read.status === 'present' && Array.isArray(read.value) ? read.value : [];
  const byField = new Map();
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    if (!isRecord(row)) continue;
    const field = ownField(row, 'field');
    if (!field.present || field.status !== 'present' || !arrayIncludes(CURRENT_STATUS_FIELDS, field.value)
        || byField.has(field.value)) continue;
    const name = field.value;
    const match = ownField(row, 'matchId');
    const turn = ownField(row, 'turnNo');
    const log = ownField(row, 'observedAtLogId');
    const path = ownField(row, 'sourcePath');
    const temporal = ownField(row, 'temporalScope');
    const valueRead = ownField(row, 'value');
    const knownnessRead = ownField(row, 'knownness');
    const sourceStateRead = ownField(row, 'sourceFieldState');
    const identityBound = match.present && match.status === 'present'
      && String(match.value) === String(matchId)
      && turn.present && turn.status === 'present' && turn.value === observationBatch.turnNo
      && log.present && log.status === 'present' && log.value === observationBatch.lastLogId
      && path.present && path.status === 'present' && path.value === expectedPaths[name]
      && temporal.present && temporal.status === 'present'
      && temporal.value === 'current_same_response_roster';
    let value = null;
    let knownness = 'malformed_or_unbound_status_observation';
    if (identityBound && knownnessRead.present && knownnessRead.status === 'present'
        && sourceStateRead.present && sourceStateRead.status === 'present'
        && typeof knownnessRead.value === 'string') {
      if (!valueRead.present || valueRead.status !== 'present') {
        // Preserve the adapter's descriptor-derived state even when an absent,
        // inherited or accessor field has no transferable value.
        knownness = knownnessRead.value;
      } else {
        const candidate = valueRead.value;
        const valueType = CURRENT_STATUS_VALUE_TYPES[name];
        const valid = valueType === 'boolean' ? typeof candidate === 'boolean'
          : valueType === 'nonnegative_finite_number'
            ? typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0
            : typeof candidate === 'number' && Number.isSafeInteger(candidate) && candidate >= 0;
        if (valid) {
          value = candidate;
          knownness = valueType === 'boolean'
            ? candidate ? 'observed_boolean_true' : 'observed_boolean_false'
            : candidate === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive';
        } else if (candidate === null || candidate === undefined) {
          knownness = candidate === null ? 'malformed_explicit_null' : 'malformed_explicit_undefined';
        } else {
          knownness = valueType === 'boolean' ? 'malformed_boolean_value'
            : valueType === 'nonnegative_finite_number'
              ? 'malformed_nonnegative_finite_number' : 'malformed_nonnegative_safe_integer';
        }
        if (value === null && (arrayIncludes(['absent', 'inherited', 'accessor', 'reflection_error',
          'prototype_cycle', 'prototype_depth_limit'], knownnessRead.value)
          || knownnessRead.value.startsWith('malformed_'))) knownness = knownnessRead.value;
      }
    }
    byField.set(name, {
      field: name, value, knownness,
      sourceFieldState: sourceStateRead.present && sourceStateRead.status === 'present'
        && typeof sourceStateRead.value === 'string' ? sourceStateRead.value : 'unverified',
      evidenceClass: value === null ? 'unknown' : 'observed_context',
      temporalScope: 'current_same_response_roster',
      sourcePath: expectedPaths[name], matchId: String(matchId),
      turnNo: observationBatch.turnNo, observedAtLogId: observationBatch.lastLogId
    });
  }
  return arrayMap(CURRENT_STATUS_FIELDS, field => byField.get(field) || ({
    field, value: null,
    knownness: read.present && read.status === 'present'
      ? 'missing_adapter_status_observation_row' : 'status_observations_not_available',
    sourceFieldState: 'not_observed', evidenceClass: 'unknown',
    temporalScope: 'current_same_response_roster', sourcePath: expectedPaths[field],
    matchId: String(matchId), turnNo: observationBatch.turnNo,
    observedAtLogId: observationBatch.lastLogId
  }));
}

function normalizeCurrentMechanicStateObservations(unit, identity, matchId, observationBatch) {
  const expectedPaths = expectedCurrentStatePaths(CURRENT_MECHANIC_STATE_FIELDS, identity);
  const read = ownField(unit, 'mechanicStateObservations');
  const rows = read.present && read.status === 'present' && Array.isArray(read.value) ? read.value : [];
  const byField = new Map();
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    if (!isRecord(row)) continue;
    const field = ownField(row, 'field');
    if (!field.present || field.status !== 'present'
        || !arrayIncludes(CURRENT_MECHANIC_STATE_FIELDS, field.value)
        || byField.has(field.value)) continue;
    const name = field.value;
    const match = ownField(row, 'matchId');
    const turn = ownField(row, 'turnNo');
    const log = ownField(row, 'observedAtLogId');
    const path = ownField(row, 'sourcePath');
    const temporal = ownField(row, 'temporalScope');
    const valueRead = ownField(row, 'value');
    const knownnessRead = ownField(row, 'knownness');
    const sourceStateRead = ownField(row, 'sourceFieldState');
    const identityBound = match.present && match.status === 'present'
      && String(match.value) === String(matchId)
      && turn.present && turn.status === 'present' && turn.value === observationBatch.turnNo
      && log.present && log.status === 'present' && log.value === observationBatch.lastLogId
      && path.present && path.status === 'present' && path.value === expectedPaths[name]
      && temporal.present && temporal.status === 'present'
      && temporal.value === 'current_same_response_roster';
    let value = null;
    let knownness = 'malformed_or_unbound_mechanic_observation';
    let evidenceClass = 'unknown';
    if (identityBound && valueRead.present && valueRead.status === 'present'
        && knownnessRead.present && knownnessRead.status === 'present'
        && sourceStateRead.present && sourceStateRead.status === 'present'
        && typeof knownnessRead.value === 'string'
        && typeof sourceStateRead.value === 'string') {
      const candidate = valueRead.value;
      const valueType = CURRENT_MECHANIC_STATE_VALUE_TYPES[name];
      let valid = false;
      let expectedSourceState = null;
      let expectedKnownness = null;
      if (valueType === 'boolean' && typeof candidate === 'boolean') {
        valid = true;
        expectedSourceState = candidate ? 'boolean_true' : 'boolean_false';
        expectedKnownness = candidate ? 'observed_boolean_true' : 'observed_boolean_false';
      } else if (valueType === 'nonnegative_safe_integer'
          && Number.isSafeInteger(candidate) && candidate >= 0) {
        valid = true;
        expectedSourceState = candidate === 0 ? 'number_zero' : 'number_positive';
        expectedKnownness = candidate === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive';
      } else if (valueType === 'taunt_turns'
          && Number.isSafeInteger(candidate) && candidate >= 0 && candidate <= 2) {
        valid = true;
        expectedSourceState = candidate === 0 ? 'number_zero' : 'number_positive';
        expectedKnownness = candidate === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive';
      } else if (valueType === 'nullable_taunt_source' && candidate === null
          && knownnessRead.value === 'observed_explicit_null') {
        valid = true;
        expectedSourceState = 'null';
        expectedKnownness = 'observed_explicit_null';
      } else if (valueType === 'nullable_taunt_source'
          && isCurrentTauntSource(candidate)) {
        valid = true;
        expectedSourceState = 'nonempty_string';
        expectedKnownness = 'observed_enum_value';
      }

      if (valid && sourceStateRead.value !== expectedSourceState) {
        knownness = 'source_state_value_mismatch';
      } else if (valid && knownnessRead.value !== expectedKnownness) {
        knownness = 'adapter_knownness_value_mismatch';
      } else if (valid) {
        value = candidate;
        knownness = expectedKnownness;
        evidenceClass = 'observed_context';
      } else if (candidate === null || candidate === undefined) {
        knownness = knownnessRead.value;
        if (knownness === 'observed_explicit_null') knownness = 'malformed_explicit_null';
      } else if (valueType === 'boolean') {
        knownness = 'malformed_boolean_value';
      } else if (valueType === 'nullable_taunt_source') {
        knownness = 'malformed_enum_value';
      } else if (typeof candidate === 'number' && !Number.isFinite(candidate)) {
        knownness = 'malformed_non_finite_number';
      } else if (typeof candidate === 'number' && Number.isSafeInteger(candidate)
          && (candidate < 0 || (valueType === 'taunt_turns' && candidate > 2))) {
        knownness = 'malformed_safe_integer_out_of_range';
      } else {
        knownness = 'malformed_nonnegative_safe_integer';
      }
      // A descriptor-derived absence/accessor/malformed state is more
      // specific than a generic null value in the adapter's observation row.
      if (value === null && (arrayIncludes([
        'absent', 'inherited', 'accessor', 'reflection_error',
        'prototype_cycle', 'prototype_depth_limit'
      ], knownnessRead.value) || knownnessRead.value.startsWith('malformed_'))) {
        knownness = knownnessRead.value;
      }
    } else if (!identityBound && knownnessRead.present && knownnessRead.status === 'present'
        && typeof knownnessRead.value === 'string') {
      knownness = 'malformed_or_unbound_mechanic_observation';
    } else if (knownnessRead.present && knownnessRead.status === 'present'
        && typeof knownnessRead.value === 'string'
        && arrayIncludes(['absent', 'inherited', 'accessor', 'reflection_error'], knownnessRead.value)) {
      knownness = knownnessRead.value;
    }
    byField.set(name, {
      field: name,
      value,
      knownness,
      sourceFieldState: sourceStateRead.present && sourceStateRead.status === 'present'
        && typeof sourceStateRead.value === 'string' ? sourceStateRead.value : 'unverified',
      evidenceClass,
      temporalScope: 'current_same_response_roster',
      sourcePath: expectedPaths[name],
      matchId: String(matchId),
      turnNo: observationBatch.turnNo,
      observedAtLogId: observationBatch.lastLogId
    });
  }

  const normalized = arrayMap(CURRENT_MECHANIC_STATE_FIELDS, field => byField.get(field) || ({
    field,
    value: null,
    knownness: read.present && read.status === 'present'
      ? 'missing_adapter_mechanic_observation_row' : 'mechanic_state_observations_not_available',
    sourceFieldState: 'not_observed',
    evidenceClass: 'unknown',
    temporalScope: 'current_same_response_roster',
    sourcePath: expectedPaths[field],
    matchId: String(matchId),
    turnNo: observationBatch.turnNo,
    observedAtLogId: observationBatch.lastLogId
  }));
  const normalizedByField = new Map();
  for (let index = 0; index < normalized.length; index += 1) {
    const row = normalized[index];
    normalizedByField.set(row.field, row);
  }
  const numericKnown = row => Boolean(row && arrayIncludes([
    'observed_numeric_zero', 'observed_numeric_positive'
  ], row.knownness) && Number.isSafeInteger(row.value) && row.value >= 0);
  const booleanKnown = row => Boolean(row && arrayIncludes([
    'observed_boolean_true', 'observed_boolean_false'
  ], row.knownness) && typeof row.value === 'boolean');
  const tauntSourceKnown = row => Boolean(row && (
    (row.knownness === 'observed_enum_value'
      && isCurrentTauntSource(row.value))
    || (row.knownness === 'observed_explicit_null' && row.value === null)
  ));
  const invalidateTuple = (fields, knownness) => {
    for (let index = 0; index < fields.length; index += 1) {
      const row = normalizedByField.get(fields[index]);
      row.value = null;
      row.knownness = knownness;
      row.evidenceClass = 'unknown';
    }
  };

  const burnFields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  const burnTurns = normalizedByField.get('burnTurns');
  const burnPenalty = normalizedByField.get('burnDamagePenaltyActive');
  const burnPending = normalizedByField.get('burnActionPending');
  if (numericKnown(burnTurns) && booleanKnown(burnPenalty) && booleanKnown(burnPending)) {
    const validPendingTuple = (burnTurns.value === 0 && burnPenalty.value === false)
      || (burnTurns.value === 1 && burnPenalty.value === true);
    if ((burnTurns.value === 0 && burnPenalty.value === true)
        || (burnPending.value === true && !validPendingTuple)) {
      invalidateTuple(burnFields, 'inconsistent_burn_lifecycle_tuple');
    }
  }

  const tauntFields = ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'];
  const tauntTurns = normalizedByField.get('tauntTurnsRemaining');
  const tauntSkip = normalizedByField.get('tauntSkipNextOwnerEnd');
  const tauntSource = normalizedByField.get('tauntSource');
  if (numericKnown(tauntTurns) && booleanKnown(tauntSkip) && tauntSourceKnown(tauntSource)) {
    const validTauntTuple = tauntTurns.value === 0
      ? tauntSkip.value === false && tauntSource.value === null
      : isCurrentTauntSource(tauntSource.value);
    if (!validTauntTuple) invalidateTuple(tauntFields, 'inconsistent_taunt_lifecycle_tuple');
  }
  return normalized;
}

function makeR173EngineRosterProjection(actor) {
  const profile = actor.currentPrivateProfile.profileValues || {};
  const publicState = actor.publicState || {};
  const statusByField = new Map();
  const statusRows = actor.statusObservations || [];
  for (let index = 0; index < statusRows.length; index += 1) {
    const row = statusRows[index];
    statusByField.set(row.field, row);
  }
  const mechanicStateByField = new Map();
  const mechanicRows = actor.mechanicStateObservations || [];
  for (let index = 0; index < mechanicRows.length; index += 1) {
    const row = mechanicRows[index];
    mechanicStateByField.set(row.field, row);
  }
  const mechanicStateKnown = field => {
    const row = mechanicStateByField.get(field);
    if (!row) return false;
    if (field === 'tauntSource') {
      return (row.knownness === 'observed_enum_value'
        && isCurrentTauntSource(row.value))
        || (row.knownness === 'observed_explicit_null' && row.value === null);
    }
    const valueType = CURRENT_MECHANIC_STATE_VALUE_TYPES[field];
    if (valueType === 'boolean') {
      return arrayIncludes(['observed_boolean_true', 'observed_boolean_false'], row.knownness)
        && typeof row.value === 'boolean';
    }
    return arrayIncludes(['observed_numeric_zero', 'observed_numeric_positive'], row.knownness)
      && Number.isSafeInteger(row.value) && row.value >= 0
      && (valueType !== 'taunt_turns' || row.value <= 2);
  };
  const mechanicStateValue = field =>
    mechanicStateKnown(field) ? mechanicStateByField.get(field).value : undefined;
  const reviveShieldAmountRow = statusByField.get('reviveShieldAmount');
  const reviveShieldTurnsRow = statusByField.get('reviveShieldTurns');
  const reviveShieldAmountKnown = Boolean(reviveShieldAmountRow
    && arrayIncludes(['observed_numeric_zero', 'observed_numeric_positive'], reviveShieldAmountRow.knownness)
    && typeof reviveShieldAmountRow.value === 'number'
    && Number.isFinite(reviveShieldAmountRow.value) && reviveShieldAmountRow.value >= 0);
  const reviveShieldTurnsKnown = Boolean(reviveShieldTurnsRow
    && arrayIncludes(['observed_numeric_zero', 'observed_numeric_positive'], reviveShieldTurnsRow.knownness)
    && Number.isSafeInteger(reviveShieldTurnsRow.value) && reviveShieldTurnsRow.value >= 0);
  const currentFieldEvidence = {};
  const resourceEvidenceFields = ['resource', 'resourceMax', 'resourceName', 'tokens', 'tokensMax'];
  for (let index = 0; index < resourceEvidenceFields.length; index += 1) {
    const field = resourceEvidenceFields[index];
    const row = publicState[field] || {};
    const value = row.value === undefined ? null : row.value;
    const knownness = field === 'resourceName'
      ? (typeof value === 'string' && value.trim() ? 'observed_nonempty_string'
        : row.knownness || 'resource_name_not_observed')
      : row.knownness || 'not_observed';
    currentFieldEvidence[field] = {
      value, knownness, sourcePath: row.sourcePath || null,
      temporalScope: row.temporalScope || 'current_same_response_roster'
    };
  }
  const resourceRow = currentFieldEvidence.resource;
  const resourceMaxRow = currentFieldEvidence.resourceMax;
  const tokensRow = currentFieldEvidence.tokens;
  const tokensMaxRow = currentFieldEvidence.tokensMax;
  const validCurrentNumber = row => Boolean(row
    && arrayIncludes(['observed_numeric_zero', 'observed_numeric_positive'], row.knownness)
    && typeof row.value === 'number' && Number.isFinite(row.value) && row.value >= 0);
  const validPositiveNumber = row => validCurrentNumber(row) && row.value > 0;
  const validCurrentInteger = row => validCurrentNumber(row) && Number.isSafeInteger(row.value);
  const validPositiveInteger = row => validCurrentInteger(row) && row.value > 0;
  const resourcePairWithinMaximum = validCurrentNumber(resourceRow)
    && validPositiveNumber(resourceMaxRow) && resourceRow.value <= resourceMaxRow.value;
  const tokenPairWithinMaximum = validCurrentInteger(tokensRow)
    && validPositiveInteger(tokensMaxRow) && tokensRow.value <= tokensMaxRow.value;
  const observed = {
    id: 'game-client:' + actor.side + ':' + encodeURIComponent(actor.slot),
    side: actor.side,
    position: /^[1-5]$/.test(String(actor.slot)) ? Number(actor.slot) : null,
    class: publicState.class?.value,
    chaosMarks: mechanicStateValue('chaosMarks'),
    stunTurns: mechanicStateValue('stunTurns'),
    burnTurns: mechanicStateValue('burnTurns'),
    burnDamagePenaltyActive: mechanicStateValue('burnDamagePenaltyActive'),
    burnActionPending: mechanicStateValue('burnActionPending'),
    tauntTurnsRemaining: mechanicStateValue('tauntTurnsRemaining'),
    tauntSkipNextOwnerEnd: mechanicStateValue('tauntSkipNextOwnerEnd'),
    tauntSource: mechanicStateValue('tauntSource'),
    attackCore: profile.attackCore,
    attackEquipment: profile.attackEquipment,
    petAttackContribution: profile.petAttackContribution,
    defenseCore: profile.defenseCore,
    defenseEquipment: profile.defenseEquipment,
    petDefenseContribution: profile.petDefenseContribution,
    petDefenseRaw: profile.petDefenseRaw,
    hp: publicState.hp?.value,
    maxHP: publicState.maxHP?.value,
    shield: publicState.shield?.value,
    resource: resourcePairWithinMaximum ? resourceRow.value : undefined,
    resourceMax: resourcePairWithinMaximum ? resourceMaxRow.value : undefined,
    advancedResourceName: typeof currentFieldEvidence.resourceName.value === 'string'
      && currentFieldEvidence.resourceName.value.trim() ? currentFieldEvidence.resourceName.value : undefined,
    tokens: tokenPairWithinMaximum ? tokensRow.value : undefined,
    tokensMax: tokenPairWithinMaximum ? tokensMaxRow.value : undefined
  };
  const absentLayers = [
    'oathShieldLayer', 'manaShieldLayer', 'manaShieldTurns', 'divineBarrierLayer',
    'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
    'radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle'
  ];
  for (let index = 0; index < absentLayers.length; index += 1) {
    observed[absentLayers[index]] = undefined;
  }
  if (reviveShieldAmountKnown) observed.reviveShieldAmount = reviveShieldAmountRow.value;
  if (reviveShieldTurnsKnown) observed.reviveShieldTurns = reviveShieldTurnsRow.value;
  const missingNativeFields = arrayFilter(R173_NATIVE_REQUIRED_FIELDS, field => {
    const value = observed[field];
    if (field === 'id' || field === 'side' || field === 'class' || field === 'advancedResourceName') {
      return typeof value !== 'string' || value.trim() === '';
    }
    if (field === 'position') return !Number.isSafeInteger(value) || value < 1 || value > 5;
    if (field === 'burnDamagePenaltyActive' || field === 'burnActionPending'
        || field === 'tauntSkipNextOwnerEnd') return typeof value !== 'boolean';
    if (field === 'tauntSource') {
      return !(value === null && observed.tauntTurnsRemaining === 0
          && observed.tauntSkipNextOwnerEnd === false)
        && !isCurrentTauntSource(value);
    }
    if (field === 'tauntTurnsRemaining') {
      return !Number.isSafeInteger(value) || value < 0 || value > 2;
    }
    if (field === 'chaosMarks' || field === 'stunTurns' || field === 'burnTurns'
        || field === 'reviveShieldTurns' || field === 'tokens') {
      return !Number.isSafeInteger(value) || value < 0;
    }
    if (field === 'tokensMax') return !Number.isSafeInteger(value) || value <= 0;
    if (field === 'resourceMax') return typeof value !== 'number' || !Number.isFinite(value) || value <= 0;
    return typeof value !== 'number' || !Number.isFinite(value) || value < 0;
  });
  const profileMissing = arraySlice(actor.currentPrivateProfile.missingEngineFields);
  const poisonTurnsRow = statusByField.get('poisonTurns');
  const poisonedRow = statusByField.get('poisoned');
  const bleedStacksRow = statusByField.get('bleedStacks');
  const bleedTurnsRow = statusByField.get('bleedTurns');
  const validNonnegativeClock = row => Boolean(row
    && arrayIncludes(['observed_numeric_zero', 'observed_numeric_positive'], row.knownness)
    && Number.isSafeInteger(row.value) && row.value >= 0);
  const validPoisonFlag = row => Boolean(row
    && arrayIncludes(['observed_boolean_true', 'observed_boolean_false'], row.knownness)
    && typeof row.value === 'boolean');
  // Inherited members are not own Engine inputs. Poison may therefore use its
  // other valid representation; own accessors and malformed members fail closed.
  const poisonFieldAbsent = row => Boolean(row && arrayIncludes(['absent', 'inherited'], row.knownness));
  const poisonTurnsKnown = validNonnegativeClock(poisonTurnsRow);
  const poisonedKnown = validPoisonFlag(poisonedRow);
  const poisonTurnsUnusable = Boolean(poisonTurnsRow && !poisonTurnsKnown
    && !poisonFieldAbsent(poisonTurnsRow));
  const poisonedUnusable = Boolean(poisonedRow && !poisonedKnown
    && !poisonFieldAbsent(poisonedRow));
  const poisonContradictory = poisonTurnsKnown && poisonedKnown
    && ((poisonTurnsRow.value > 0) !== poisonedRow.value);
  const poisonStatusMissing = poisonTurnsUnusable || poisonedUnusable
    || poisonContradictory || (!poisonTurnsKnown && !poisonedKnown);

  const bleedStacksKnown = Boolean(bleedStacksRow
    && arrayIncludes(['observed_numeric_zero', 'observed_numeric_positive'], bleedStacksRow.knownness)
    && Number.isInteger(bleedStacksRow.value) && bleedStacksRow.value >= 0
    && bleedStacksRow.value <= 3);
  const bleedTurnsKnown = validNonnegativeClock(bleedTurnsRow);
  const reviveShieldMissing = !reviveShieldAmountKnown || !reviveShieldTurnsKnown;
  const bleedPairConsistent = bleedStacksKnown && bleedTurnsKnown
    && ((bleedStacksRow.value === 0) === (bleedTurnsRow.value === 0));
  const bleedStatusMissing = !bleedPairConsistent;

  const engineStatusFields = {};
  if (!poisonStatusMissing) {
    if (poisonTurnsKnown) engineStatusFields.poisonTurns = poisonTurnsRow.value;
    if (poisonedKnown) engineStatusFields.poisoned = poisonedRow.value;
  }
  if (!bleedStatusMissing) {
    engineStatusFields.bleedStacks = bleedStacksRow.value;
    engineStatusFields.bleedTurns = bleedTurnsRow.value;
  }
  if (reviveShieldAmountKnown) engineStatusFields.reviveShieldAmount = reviveShieldAmountRow.value;
  if (reviveShieldTurnsKnown) engineStatusFields.reviveShieldTurns = reviveShieldTurnsRow.value;
  const engineMechanicFields = {};
  for (let index = 0; index < CURRENT_MECHANIC_STATE_FIELDS.length; index += 1) {
    const field = CURRENT_MECHANIC_STATE_FIELDS[index];
    if (mechanicStateKnown(field)) engineMechanicFields[field] = mechanicStateByField.get(field).value;
  }
  const missingMechanicFields = arrayFilter(CURRENT_MECHANIC_STATE_FIELDS, field => !mechanicStateKnown(field));
  const mechanicStateCoverage = {
    schema: 'veyra.r246_mechanic_state_projection.v1',
    observedFieldCount: CURRENT_MECHANIC_STATE_FIELDS.length - missingMechanicFields.length,
    requiredFieldCount: CURRENT_MECHANIC_STATE_FIELDS.length,
    complete: missingMechanicFields.length === 0,
    missingFields: missingMechanicFields,
    fields: arrayMap((actor.mechanicStateObservations || []), row => ({
      field: row.field, value: row.value, knownness: row.knownness,
      sourceFieldState: row.sourceFieldState, sourcePath: row.sourcePath
    }))
  };
  const missingStatusGroups = [];
  if (poisonStatusMissing) arrayPush(missingStatusGroups, 'poisonStatus');
  if (bleedStatusMissing) arrayPush(missingStatusGroups, 'bleedStatus');
  if (reviveShieldMissing) arrayPush(missingStatusGroups, 'reviveShield');
  const rawMissingStatusFields = arrayFilter(CURRENT_STATUS_FIELDS, field => {
    const row = statusByField.get(field);
    return !row || row.value === null;
  });
  const statusCoverage = {
    schema: 'veyra.r246_current_status_projection.v2',
    observedFieldCount: CURRENT_STATUS_FIELDS.length - rawMissingStatusFields.length,
    requiredFieldCount: CURRENT_STATUS_FIELDS.length,
    complete: missingStatusGroups.length === 0,
    missingFields: rawMissingStatusFields,
    missingGroups: missingStatusGroups,
    poisonStatus: {
      known: !poisonStatusMissing,
      knownness: poisonContradictory ? 'contradictory_source_poison_fields'
        : poisonTurnsUnusable || poisonedUnusable ? 'malformed_or_unusable_source_poison_field'
          : poisonTurnsKnown && poisonedKnown ? 'observed_counter_and_legacy_boolean_consistent'
            : poisonTurnsKnown ? 'observed_numeric_counter'
              : poisonedKnown ? 'observed_legacy_boolean'
                : 'poison_status_not_observed_in_current_source_contract',
      fields: ['poisonTurns', 'poisoned']
    },
    bleedStatus: {
      known: !bleedStatusMissing,
      knownness: !bleedStacksKnown
        ? (bleedStacksRow?.knownness === 'observed_numeric_positive'
          && bleedStacksRow.value > 3 ? 'malformed_engine_bleed_stack_count'
          : bleedStacksRow?.knownness || 'bleed_stacks_not_observed')
        : !bleedTurnsKnown ? (bleedTurnsRow?.knownness || 'bleed_turns_not_observed')
          : !bleedPairConsistent ? 'contradictory_source_bleed_counters'
            : 'observed_consistent_stack_clock_pair',
      fields: ['bleedStacks', 'bleedTurns']
    },
    reviveShield: {
      known: !reviveShieldMissing,
      knownness: reviveShieldMissing
        ? !reviveShieldAmountKnown ? (reviveShieldAmountRow?.knownness || 'revive_shield_amount_not_observed')
          : (reviveShieldTurnsRow?.knownness || 'revive_shield_turns_not_observed')
        : 'observed_amount_and_remaining_turn_clock',
      fields: ['reviveShieldAmount', 'reviveShieldTurns']
    },
    fields: arrayMap((actor.statusObservations || []), row => ({
      field: row.field, value: row.value, knownness: row.knownness,
      sourceFieldState: row.sourceFieldState, sourcePath: row.sourcePath
    }))
  };
  const nativeSourceFieldStates = {
    advanced_resource: resourcePairWithinMaximum
      ? (resourceRow.knownness === 'observed_numeric_zero' ? 'number_zero' : 'number_positive')
      : (resourceRow.knownness === 'observed_numeric_zero'
        || resourceRow.knownness === 'observed_numeric_positive')
        && (resourceMaxRow.knownness === 'observed_numeric_zero'
          || resourceMaxRow.knownness === 'observed_numeric_positive')
        ? 'malformed_resource_above_or_invalid_maximum' : 'incomplete_resource_pair',
    advanced_resource_max: resourcePairWithinMaximum
      ? 'number_positive'
      : (resourceRow.knownness === 'observed_numeric_zero'
        || resourceRow.knownness === 'observed_numeric_positive')
        && (resourceMaxRow.knownness === 'observed_numeric_zero'
          || resourceMaxRow.knownness === 'observed_numeric_positive')
        ? 'malformed_resource_above_or_invalid_maximum' : 'incomplete_resource_pair',
    tokens: tokenPairWithinMaximum
      ? (tokensRow.knownness === 'observed_numeric_zero' ? 'number_zero' : 'number_positive')
      : (validCurrentInteger(tokensRow) && validCurrentInteger(tokensMaxRow))
        ? 'malformed_tokens_above_or_invalid_maximum' : 'incomplete_token_pair',
    tokens_max: tokenPairWithinMaximum
      ? 'number_positive'
      : (validCurrentInteger(tokensRow) && validCurrentInteger(tokensMaxRow))
        ? 'malformed_tokens_above_or_invalid_maximum' : 'incomplete_token_pair'
  };
  for (let index = 0; index < CURRENT_STATUS_FIELDS.length; index += 1) {
    const field = CURRENT_STATUS_FIELDS[index];
    const row = statusByField.get(field);
    const known = row && arrayIncludes([
      'observed_numeric_zero', 'observed_numeric_positive',
      'observed_boolean_true', 'observed_boolean_false'
    ], row.knownness) && row.value !== null;
    nativeSourceFieldStates[field] = known
      ? row.sourceFieldState : row ? row.knownness : 'status_observation_not_available';
  }
  for (let index = 0; index < CURRENT_MECHANIC_STATE_FIELDS.length; index += 1) {
    const field = CURRENT_MECHANIC_STATE_FIELDS[index];
    const row = mechanicStateByField.get(field);
    nativeSourceFieldStates[field] = mechanicStateKnown(field)
      ? (row.sourceFieldState || (row.knownness === 'observed_explicit_null' ? 'null' : 'unverified'))
      : row ? row.knownness : 'mechanic_state_observation_not_available';
  }
  const nativeObservedValues = {};
  const observedFieldNames = Object.keys(observed);
  for (let index = 0; index < observedFieldNames.length; index += 1) {
    const field = observedFieldNames[index];
    const value = observed[field];
    if (value !== undefined
        && (value !== null || (field === 'tauntSource' && mechanicStateKnown('tauntSource')))) {
      nativeObservedValues[field] = value;
    }
  }
  const missingRequiredFields = [];
  const missingFieldSet = new Set();
  const missingFieldGroups = [missingNativeFields, missingStatusGroups];
  for (let groupIndex = 0; groupIndex < missingFieldGroups.length; groupIndex += 1) {
    const group = missingFieldGroups[groupIndex];
    for (let fieldIndex = 0; fieldIndex < group.length; fieldIndex += 1) {
      const field = group[fieldIndex];
      if (!missingFieldSet.has(field)) {
        missingFieldSet.add(field);
        arrayPush(missingRequiredFields, field);
      }
    }
  }
  const engineRosterReady = missingRequiredFields.length === 0;
  return {
    schema: R173_ENGINE_ROSTER_SCHEMA,
    actorRef: actor.ref,
    engineActorId: observed.id,
    profileCompleteness: {
      status: profileMissing.length === 0 ? 'complete' : 'partial_or_unknown',
      complete: profileMissing.length === 0,
      presentFields: ENGINE_PROFILE_FIELDS.length - profileMissing.length,
      requiredFields: ENGINE_PROFILE_FIELDS.length,
      missingFields: profileMissing
    },
    statusCoverage,
    mechanicStateCoverage,
    engineStatusFields,
    engineMechanicFields,
    nativeCombatant: {
      schema: 'veyra.native_transition.combatant_contract.v2',
      requiredFields: arraySlice(R173_NATIVE_REQUIRED_FIELDS),
      missingFields: missingNativeFields,
      observedValues: nativeObservedValues,
      fieldEvidence: currentFieldEvidence,
      sourceFieldStates: nativeSourceFieldStates,

      resourceStateCoverage: {
        resource: {
          known: resourcePairWithinMaximum,
          knownness: resourcePairWithinMaximum ? 'observed_current_value_with_positive_maximum'
            : validCurrentNumber(resourceRow) && validPositiveNumber(resourceMaxRow)
              ? 'contradictory_current_resource_exceeds_maximum' : 'incomplete_or_malformed_current_resource_pair',
          fields: ['resource', 'resourceMax']
        },
        tokens: {
          known: tokenPairWithinMaximum,
          knownness: tokenPairWithinMaximum ? 'observed_current_tokens_with_positive_maximum'
            : validCurrentInteger(tokensRow) && validPositiveInteger(tokensMaxRow)
              ? 'contradictory_current_tokens_exceed_maximum' : 'incomplete_or_malformed_current_token_pair',
          fields: ['tokens', 'tokensMax']
        }
      }
    },
    missingRequiredFields,
    engineRosterReady,
    engineRosterReadiness: engineRosterReady ? 'ready' : 'not_ready_missing_required_fields',
    scenarioDecisionReady: false,
    scenarioDecisionReadiness: 'not_ready_source_or_lifecycle_evidence_incomplete',
    scenarioBlockers: arraySlice(R173_SCENARIO_BLOCKERS),
    conditionalModifierKnownness: {
      critChance: 'not_exposed_in_current_source_contract',
      critMultiplier: 'not_exposed_in_current_source_contract',
      retaliationCritChance: 'not_exposed_in_current_source_contract',
      retaliationCritMultiplier: 'not_exposed_in_current_source_contract'
    },
    valueDefaultsApplied: false,
    missingFieldsSynthesized: false
  };
}

function makeUnknownAlternative(unitRef, currentProfile, engineRosterProjection) {
  return {
    id: 'current-source-profile',
    unitRef,
    kind: currentProfile.missingEngineFields && currentProfile.missingEngineFields.length === 0
      ? 'observed_current_profile'
      : currentProfile.profileValues && Object.keys(currentProfile.profileValues).length
        ? 'current_profile_with_unknown_channels' : 'unknown_current_profile',
    evidenceClass: currentProfile.profileValues && Object.keys(currentProfile.profileValues).length
      ? 'observed_context' : 'unknown',
    assumption: null,
    profileValues: { ...(currentProfile.profileValues || {}) },
    missingEngineFields: currentProfile.missingEngineFields
      ? arraySlice(currentProfile.missingEngineFields) : arraySlice(ENGINE_PROFILE_FIELDS),
    profileComplete: Boolean(currentProfile.missingEngineFields && currentProfile.missingEngineFields.length === 0),
    engineRosterReady: engineRosterProjection.engineRosterReady,
    simulatable: engineRosterProjection.engineRosterReady,
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    evidenceRefs: currentProfile.profileEvidenceRevision ? ['current-roster:' + unitRef] : []
  };
}

function makeConditionalLatestExchangeProfileAlternative({
  unitRef, side, slot, matchId, batchCursor, publicState,
  currentPrivateProfile, statusObservations, mechanicStateObservations, exchangeObservations
}) {
  // A cross-event "latest" profile selected by maximum log ID is not a
  // defensible carry-forward alternative when this response has cursor gaps:
  // an omitted intervening event may be newer or alter the relevant field.
  // Keep individual source-bound exchange snapshots in their separate path.
  if (!isRecord(batchCursor) || batchCursor.contiguous !== true) return null;
  if (!isRecord(currentPrivateProfile) || !isRecord(currentPrivateProfile.channels)
      || !Array.isArray(currentPrivateProfile.missingEngineFields)
      || currentPrivateProfile.missingEngineFields.length === 0
      || !Array.isArray(exchangeObservations)) return null;

  const exchangeFieldEvidence = {};
  for (let fieldIndex = 0; fieldIndex < ENGINE_PROFILE_FIELDS.length; fieldIndex += 1) {
    const field = ENGINE_PROFILE_FIELDS[fieldIndex];
    const currentChannel = currentPrivateProfile.channels[field];
    // Only a truly absent current-profile channel may be conditionally filled.
    // Malformed or otherwise source-present fields remain untouched.
    if (!isRecord(currentChannel)
        || currentChannel.knownness !== 'not_observed_as_current_profile') continue;
    let selected = null;
    for (let exchangeIndex = 0; exchangeIndex < exchangeObservations.length; exchangeIndex += 1) {
      const exchange = exchangeObservations[exchangeIndex];
      if (!isRecord(exchange) || exchange.unitRef !== unitRef
          || String(exchange.matchId) !== String(matchId)
          || !Number.isSafeInteger(exchange.logId) || exchange.logId < 1
          || exchange.logId > batchCursor.lastLogId
          || exchange.logId <= (batchCursor.sinceLogId ?? -1)
          || !arrayIncludes(['actor', 'target'], exchange.role)
          || exchange.temporalScope !== 'this_exchange_only'
          || exchange.currentStatsPromotion
            !== 'forbidden_without_newer_observation_or_explicit_state_rule') continue;
      const roleSpec = CHANNEL_SPECS[exchange.role];
      const spec = roleSpec && roleSpec[field];
      if (!spec) continue;
      const channelsRead = ownField(exchange, 'channels');
      if (!channelsRead.present || channelsRead.status !== 'present' || !isRecord(channelsRead.value)) continue;
      const channelRead = ownField(channelsRead.value, field);
      if (!channelRead.present || channelRead.status !== 'present' || !isRecord(channelRead.value)) continue;
      const channel = channelRead.value;
      const valueRead = ownField(channel, 'value');
      const knownnessRead = ownField(channel, 'knownness');
      const temporalScopeRead = ownField(channel, 'temporalScope');
      const sourcePathRead = ownField(channel, 'sourcePath');
      if (!valueRead.present || valueRead.status !== 'present'
          || typeof valueRead.value !== 'number' || !Number.isFinite(valueRead.value) || valueRead.value < 0
          || !knownnessRead.present || knownnessRead.status !== 'present'
          || !arrayIncludes(['observed_numeric_zero', 'observed_numeric_positive'], knownnessRead.value)
          || !temporalScopeRead.present || temporalScopeRead.status !== 'present'
          || temporalScopeRead.value !== 'this_exchange_only'
          || !sourcePathRead.present || sourcePathRead.status !== 'present'
          || sourcePathRead.value !== 'new_logs[id=' + exchange.logId + '].details.formula.' + spec.field) continue;
      const expectedRef = 'live-response:' + String(matchId) + ':log:' + exchange.logId;
      const evidenceRefRead = ownField(exchange, 'evidenceRef');
      const evidenceShaRead = ownField(exchange, 'evidenceSha256');
      if (!evidenceRefRead.present || evidenceRefRead.status !== 'present'
          || evidenceRefRead.value !== expectedRef
          || !evidenceShaRead.present || evidenceShaRead.status !== 'present'
          || typeof evidenceShaRead.value !== 'string'
          || !/^[0-9a-f]{64}$/i.test(evidenceShaRead.value)) continue;
      const candidate = {
        value: valueRead.value, knownness: knownnessRead.value,
        logId: exchange.logId, role: exchange.role,
        sourcePath: sourcePathRead.value, temporalScope: 'this_exchange_only',
        evidenceRef: evidenceRefRead.value, evidenceSha256: evidenceShaRead.value.toLowerCase()
      };
      // A maximum log ID plus role tie-break is deterministic, not an
      // authenticated event order or exclusive decision-time cutoff.
      if (!selected || candidate.logId > selected.logId
          || (candidate.logId === selected.logId
            && candidate.role.localeCompare(selected.role) > 0)
          || (candidate.logId === selected.logId && candidate.role === selected.role
            && candidate.evidenceSha256 > selected.evidenceSha256)) selected = candidate;
    }
    if (selected) exchangeFieldEvidence[field] = selected;
  }

  const conditionalFields = arraySort(Object.keys(exchangeFieldEvidence));
  if (conditionalFields.length === 0) return null;
  const profileValues = { ...(currentPrivateProfile.profileValues || {}) };
  const profileChannels = { ...currentPrivateProfile.channels };
  for (let fieldIndex = 0; fieldIndex < conditionalFields.length; fieldIndex += 1) {
    const field = conditionalFields[fieldIndex];
    const evidence = exchangeFieldEvidence[field];
    profileValues[field] = evidence.value;
    profileChannels[field] = {
      value: evidence.value,
      knownness: 'conditional_exchange_hypothesis',
      evidenceClass: 'simulator_assumption',
      temporalScope: 'conditional_composite_exchange_profile',
      sourcePath: evidence.sourcePath,
      matchId: String(matchId),
      observedAtLogId: evidence.logId,
      sourceRole: evidence.role,
      sourceEvidenceRef: evidence.evidenceRef,
      sourceEvidenceSha256: evidence.evidenceSha256
    };
  }
  const missingEngineFields = arrayFilter(ENGINE_PROFILE_FIELDS, field =>
    !Object.prototype.hasOwnProperty.call(profileValues, field));
  const conditionalProfile = {
    ...currentPrivateProfile,
    status: 'conditional_exchange_composite_profile',
    channels: profileChannels,
    profileValues,
    missingEngineFields
  };
  const engineRosterProjection = makeR173EngineRosterProjection({
    ref: unitRef, side, slot, publicState,
    currentPrivateProfile: conditionalProfile, statusObservations, mechanicStateObservations
  });
  const selectedLogIdSet = new Set();
  const selectedLogIdValues = [];
  for (let index = 0; index < conditionalFields.length; index += 1) {
    const logId = exchangeFieldEvidence[conditionalFields[index]].logId;
    if (!selectedLogIdSet.has(logId)) {
      selectedLogIdSet.add(logId);
      arrayPush(selectedLogIdValues, logId);
    }
  }
  const selectedLogIds = arraySort(selectedLogIdValues, (a, b) => a - b);
  const conditionalEvidenceRefs = [];
  const conditionalEvidenceRefSet = new Set();
  for (let index = 0; index < conditionalFields.length; index += 1) {
    const evidenceRef = exchangeFieldEvidence[conditionalFields[index]].evidenceRef;
    if (!conditionalEvidenceRefSet.has(evidenceRef)) {
      conditionalEvidenceRefSet.add(evidenceRef);
      arrayPush(conditionalEvidenceRefs, evidenceRef);
    }
  }
  arraySort(conditionalEvidenceRefs);
  return {
    id: 'conditional-latest-exchange-profile',
    unitRef,
    kind: 'conditional_latest_exchange_profile',
    evidenceClass: 'simulator_assumption',
    temporalScope: 'conditional_composite_exchange_profile',
    assumption: 'This alternative combines per-field formula operands from this same response batch, filling only channels absent from the current roster. Selection uses the greatest source log ID per field with a deterministic role tie-break; log IDs do not authenticate event chronology, action order or decision-time eligibility.',
    selectionBasis: 'highest_log_id_per_missing_field_with_role_lexicographic_tiebreak_not_authenticated_event_order',
    sourceEventChronologyAuthenticated: false,
    decisionEligible: false,
    compositeAcrossExchanges: selectedLogIds.length > 1,
    selectedLogIds,
    exchangeFieldEvidence,
    profileValues,
    profileChannels,
    missingEngineFields,
    profileComplete: missingEngineFields.length === 0,
    engineRosterProjection,
    engineRosterReady: engineRosterProjection.engineRosterReady,
    simulatable: engineRosterProjection.engineRosterReady,
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    evidenceRefs: conditionalEvidenceRefs
  };
}

function makeExchangeScopedProfileAlternatives({
  unitRef, side, slot, matchId, batchCursor, publicState,
  currentPrivateProfile, statusObservations, mechanicStateObservations, exchangeObservations
}) {
  if (!isRecord(currentPrivateProfile) || !isRecord(currentPrivateProfile.channels)
      || !Array.isArray(currentPrivateProfile.missingEngineFields)
      || currentPrivateProfile.missingEngineFields.length === 0
      || !Array.isArray(exchangeObservations)) return [];

  const candidates = [];
  for (let exchangeIndex = 0; exchangeIndex < exchangeObservations.length; exchangeIndex += 1) {
    const exchange = exchangeObservations[exchangeIndex];
    if (!isRecord(exchange) || exchange.unitRef !== unitRef
        || String(exchange.matchId) !== String(matchId)
        || !Number.isSafeInteger(exchange.logId) || exchange.logId < 1
        || exchange.logId > batchCursor.lastLogId
        || exchange.logId <= (batchCursor.sinceLogId ?? -1)
        || !arrayIncludes(['actor', 'target'], exchange.role)
        || exchange.temporalScope !== 'this_exchange_only'
        || exchange.evidenceClass !== 'observed_context'
        || exchange.currentStatsPromotion
          !== 'forbidden_without_newer_observation_or_explicit_state_rule') continue;

    const roleSpec = CHANNEL_SPECS[exchange.role];
    const channelsRead = ownField(exchange, 'channels');
    if (!roleSpec || !channelsRead.present || channelsRead.status !== 'present'
        || !isRecord(channelsRead.value)) continue;
    const evidenceRefRead = ownField(exchange, 'evidenceRef');
    const evidenceShaRead = ownField(exchange, 'evidenceSha256');
    const expectedRef = 'live-response:' + String(matchId) + ':log:' + exchange.logId;
    if (!evidenceRefRead.present || evidenceRefRead.status !== 'present'
        || evidenceRefRead.value !== expectedRef
        || !evidenceShaRead.present || evidenceShaRead.status !== 'present'
        || typeof evidenceShaRead.value !== 'string'
        || !/^[0-9a-f]{64}$/i.test(evidenceShaRead.value)) continue;

    const exchangeFieldEvidence = {};
    for (let fieldIndex = 0; fieldIndex < ENGINE_PROFILE_FIELDS.length; fieldIndex += 1) {
      const field = ENGINE_PROFILE_FIELDS[fieldIndex];
      const currentChannel = currentPrivateProfile.channels[field];
      // Keep every source-present current value (including malformed values)
      // in the observed baseline. Exchange values only fill truly absent fields.
      if (!isRecord(currentChannel)
          || currentChannel.knownness !== 'not_observed_as_current_profile') continue;
      const spec = roleSpec[field];
      if (!spec) continue;
      const channelRead = ownField(channelsRead.value, field);
      if (!channelRead.present || channelRead.status !== 'present'
          || !isRecord(channelRead.value)) continue;
      const channel = channelRead.value;
      const valueRead = ownField(channel, 'value');
      const knownnessRead = ownField(channel, 'knownness');
      const evidenceClassRead = ownField(channel, 'evidenceClass');
      const temporalScopeRead = ownField(channel, 'temporalScope');
      const sourcePathRead = ownField(channel, 'sourcePath');
      if (!valueRead.present || valueRead.status !== 'present'
          || typeof valueRead.value !== 'number' || !Number.isFinite(valueRead.value)
          || valueRead.value < 0
          || !knownnessRead.present || knownnessRead.status !== 'present'
          || !arrayIncludes(['observed_numeric_zero', 'observed_numeric_positive'], knownnessRead.value)
          || !evidenceClassRead.present || evidenceClassRead.status !== 'present'
          || evidenceClassRead.value !== 'observed_context'
          || !temporalScopeRead.present || temporalScopeRead.status !== 'present'
          || temporalScopeRead.value !== 'this_exchange_only'
          || !sourcePathRead.present || sourcePathRead.status !== 'present'
          || sourcePathRead.value !== 'new_logs[id=' + exchange.logId + '].details.formula.' + spec.field) continue;

      exchangeFieldEvidence[field] = {
        value: valueRead.value,
        knownness: knownnessRead.value,
        logId: exchange.logId,
        role: exchange.role,
        sourcePath: sourcePathRead.value,
        temporalScope: 'this_exchange_only',
        evidenceRef: expectedRef,
        evidenceSha256: evidenceShaRead.value.toLowerCase()
      };
    }
    if (Object.keys(exchangeFieldEvidence).length > 0) {
      arrayPush(candidates, {
        logId: exchange.logId,
        role: exchange.role,
        evidenceRef: expectedRef,
        evidenceSha256: evidenceShaRead.value.toLowerCase(),
        exchangeFieldEvidence
      });
    }
  }

  // A single exchange is already represented by the existing latest-exchange
  // alternative. Add these worlds only when multiple source events exist, where
  // preserving co-occurrence differs materially from a cross-event composite.
  const distinctLogIds = new Set();
  for (let index = 0; index < candidates.length; index += 1) distinctLogIds.add(candidates[index].logId);
  if (distinctLogIds.size < 2) return [];

  arraySort(candidates, (a, b) => a.logId - b.logId || a.role.localeCompare(b.role)
    || a.evidenceSha256.localeCompare(b.evidenceSha256));
  return arrayMap(candidates, candidate => {
    const profileValues = { ...(currentPrivateProfile.profileValues || {}) };
    const profileChannels = { ...currentPrivateProfile.channels };
    const evidenceFields = Object.keys(candidate.exchangeFieldEvidence);
    for (let evidenceIndex = 0; evidenceIndex < evidenceFields.length; evidenceIndex += 1) {
      const field = evidenceFields[evidenceIndex];
      const evidence = candidate.exchangeFieldEvidence[field];
      profileValues[field] = evidence.value;
      profileChannels[field] = {
        value: evidence.value,
        knownness: 'conditional_exchange_hypothesis',
        evidenceClass: 'simulator_assumption',
        temporalScope: 'conditional_single_exchange_profile',
        sourcePath: evidence.sourcePath,
        matchId: String(matchId),
        observedAtLogId: candidate.logId,
        sourceRole: candidate.role,
        sourceEvidenceRef: evidence.evidenceRef,
        sourceEvidenceSha256: evidence.evidenceSha256
      };
    }
    const missingEngineFields = arrayFilter(ENGINE_PROFILE_FIELDS, field =>
      !Object.prototype.hasOwnProperty.call(profileValues, field));
    const conditionalProfile = {
      ...currentPrivateProfile,
      status: 'conditional_single_exchange_profile',
      channels: profileChannels,
      profileValues,
      missingEngineFields
    };
    const projectedProfile = makeR173EngineRosterProjection({
      ref: unitRef, side, slot, publicState,
      currentPrivateProfile: conditionalProfile, statusObservations, mechanicStateObservations
    });
    // A formula snapshot is not proof of the actor's current build or decision-
    // time state. Keep its profile values available for labelled scenario
    // hypotheses, but never mark the resulting roster as simulation-ready.
    const readinessMarker = 'exchangeSnapshotNotCurrentProfile';
    const engineRosterProjection = {
      ...projectedProfile,
      engineRosterReady: false,
      engineRosterReadiness: 'not_ready_exchange_snapshot_not_current_roster_profile',
      missingRequiredFields: uniqueValuesIndexed(
        arrayConcat((projectedProfile.missingRequiredFields || []), [readinessMarker])
      ),
      nativeCombatant: projectedProfile.nativeCombatant
        ? {
          ...projectedProfile.nativeCombatant,
          missingFields: uniqueValuesIndexed(
            arrayConcat((projectedProfile.nativeCombatant.missingFields || []), [readinessMarker])
          )
        } : projectedProfile.nativeCombatant,
      scenarioDecisionReady: false,
      scenarioDecisionReadiness: 'not_ready_exchange_snapshot_not_decision_time_state',
      scenarioBlockers: uniqueValuesIndexed(
        arrayConcat((projectedProfile.scenarioBlockers || []), ['exchange_snapshot_not_current_roster_profile'])
      )
    };
    const exchangeFieldEvidence = candidate.exchangeFieldEvidence;
    const selectedLogIds = [candidate.logId];
    return {
      id: 'conditional-exchange-profile-log-' + candidate.logId + '-' + candidate.role,
      unitRef,
      kind: 'conditional_exchange_snapshot_profile',
      evidenceClass: 'simulator_assumption',
      temporalScope: 'conditional_single_exchange_profile',
      assumption: 'This alternative fills only absent current-profile channels from one exact same-actor attack exchange. It preserves the channels observed together in that exchange and does not combine values from other events. The values may include transient modifiers and do not establish the current loadout, persistent stats, event chronology or decision-time state.',
      selectionBasis: 'single_same_actor_exchange_preserves_within_exchange_channel_cooccurrence',
      sourceEventChronologyAuthenticated: false,
      decisionEligible: false,
      compositeAcrossExchanges: false,
      selectedLogIds,
      selectedExchangeRole: candidate.role,
      exchangeFieldEvidence,
      profileValues,
      profileChannels,
      missingEngineFields,
      profileComplete: missingEngineFields.length === 0,
      engineRosterProjection,
      engineRosterReady: false,
      simulatable: false,
      probability: null,
      probabilityStatus: 'uncalibrated_not_assigned',
      evidenceRefs: [candidate.evidenceRef]
    };
  });
}

function normalizeCurrentActorSkillDescriptorMetadata(metadata, index, evidenceRef) {
  const label = 'normalized controlled actor skill[' + index + '].descriptorMetadata';
  if (!isRecord(metadata)) {
    throw new TypeError(label + ' must be the R422 own-data descriptor snapshot');
  }
  const schema = ownField(metadata, 'schema');
  const descriptorSchema = ownField(metadata, 'descriptorSchema');
  const rawDescriptor = ownField(metadata, 'rawDescriptor');
  const sourceFields = ownField(metadata, 'sourceFieldsPresent');
  if (!schema.present || schema.status !== 'present'
      || schema.value !== SKILL_DESCRIPTOR_METADATA_SCHEMA
      || !descriptorSchema.present || descriptorSchema.status !== 'present'
      || !arrayIncludes(['legacy', 'rich_base', 'rich_advanced'], descriptorSchema.value)
      || !rawDescriptor.present || rawDescriptor.status !== 'present' || !isRecord(rawDescriptor.value)
      || !sourceFields.present || sourceFields.status !== 'present'
      || !Array.isArray(sourceFields.value)
      || arraySome(sourceFields.value, field => typeof field !== 'string' || !field.trim())) {
    throw new TypeError(label + ' has an unsupported schema or malformed source descriptor');
  }
  const readinessSourceStatesRead = ownField(metadata, 'readinessSourceStates');
  if (!readinessSourceStatesRead.present || readinessSourceStatesRead.status !== 'present'
      || !isRecord(readinessSourceStatesRead.value)) {
    throw new TypeError(label + ' must include the R422 v2 readiness source-state record');
  }
  const readinessSourceStates = {};
  for (let readinessIndex = 0;
    readinessIndex < SKILL_DESCRIPTOR_READINESS_FIELDS.length; readinessIndex += 1) {
    const field = SKILL_DESCRIPTOR_READINESS_FIELDS[readinessIndex];
    const stateRead = ownField(readinessSourceStatesRead.value, field);
    if (!stateRead.present || stateRead.status !== 'present'
        || typeof stateRead.value !== 'string'
        || !arrayIncludes(SKILL_DESCRIPTOR_READINESS_SOURCE_STATES, stateRead.value)) {
      throw new TypeError(label + ' has malformed R422 readiness source state: ' + field);
    }
    readinessSourceStates[field] = stateRead.value;
  }
  const raw = rawDescriptor.value;
  const sourcePresent = new Set();
  for (let sourceIndex = 0; sourceIndex < sourceFields.value.length; sourceIndex += 1) {
    sourcePresent.add(sourceFields.value[sourceIndex]);
  }
  const fields = {};
  for (let specIndex = 0; specIndex < SKILL_DESCRIPTOR_FIELD_SPECS.length; specIndex += 1) {
    const spec = SKILL_DESCRIPTOR_FIELD_SPECS[specIndex];
    const sourceField = arrayFind(spec.sourceFields, field => sourcePresent.has(field));
    const sourcePath = sourceField ? 'me.skills[' + index + '].' + sourceField : null;
    const readinessSourceState = Object.prototype.hasOwnProperty.call(readinessSourceStates, spec.field)
      ? readinessSourceStates[spec.field] : null;
    const expectedSourcePath = 'me.skills[' + index + '].' + spec.sourceFields[0];
    if (readinessSourceState === 'absent' && sourceField) {
      throw new TypeError(label + ' readiness source state conflicts with source field: ' + spec.field);
    }
    if (readinessSourceState === 'inherited' || readinessSourceState === 'non_enumerable'
        || readinessSourceState === 'multiple_aliases' || readinessSourceState === 'undefined') {
      const readinessKnownness = readinessSourceState === 'inherited' ? 'inherited_source_field'
        : readinessSourceState === 'non_enumerable' ? 'non_enumerable_source_field'
          : readinessSourceState === 'multiple_aliases' ? 'conflicting_source_aliases'
            : 'explicit_undefined';
      if ((readinessSourceState === 'inherited' || readinessSourceState === 'non_enumerable') && sourceField) {
        throw new TypeError(label + ' inherited/non-enumerable readiness state conflicts with enumerable source fields: ' + spec.field);
      }
      if (readinessSourceState === 'undefined' && !sourceField) {
        throw new TypeError(label + ' undefined readiness state is missing its source field: ' + spec.field);
      }
      // The readiness sidecar is captured from own and inherited
      // descriptors before the JSON-visible sourceFieldsPresent projection.
      // A conflict may therefore legitimately have no own enumerable alias
      // names (for example, two distinct inherited aliases or one hidden
      // alias). Multiple aliases is already fail-closed knownness; preserve it
      // instead of rejecting the whole belief for omitted JSON keys.
      fields[spec.field] = {
        value: null,
        knownness: readinessKnownness,
        sourceField: readinessSourceState === 'undefined' ? sourceField : null,
        sourcePath: sourcePath || expectedSourcePath,
        temporalScope: 'current_same_response_actor_inventory',
        evidenceClass: 'unknown',
        evidenceRef,
        decisionEligible: false,
        sourceValueType: readinessSourceState,
        sourceWireState: readinessSourceState
      };
      continue;
    }
    if (!sourceField) {
      fields[spec.field] = {
        value: null,
        knownness: 'source_field_absent',
        sourceField: null,
        sourcePath: 'me.skills[' + index + '].' + spec.sourceFields[0],
        temporalScope: 'current_same_response_actor_inventory',
        evidenceClass: 'unknown',
        evidenceRef,
        decisionEligible: false,
        sourceValueType: 'absent',
        sourceWireState: readinessSourceState
      };
      continue;
    }
    const rawRead = ownField(raw, sourceField);
    if (!rawRead.present || rawRead.status !== 'present') {
      fields[spec.field] = {
        value: null,
        knownness: rawRead.status === 'accessor' ? 'malformed_accessor'
          : rawRead.status === 'reflection_error' ? 'malformed_reflection_error'
            : 'malformed_source_snapshot',
        sourceField,
        sourcePath,
        temporalScope: 'current_same_response_actor_inventory',
        evidenceClass: 'unknown',
        evidenceRef,
        decisionEligible: false,
        sourceValueType: 'unavailable',
        sourceWireState: readinessSourceState
      };
      continue;
    }
    const rawValue = rawRead.value;
    let valueRead = ownField(metadata, spec.field);
    let value = null;
    let knownness = null;
    if (rawValue === null) {
      knownness = 'explicit_null';
    } else if (rawValue === '') {
      knownness = 'empty_string';
    } else if (spec.kind === 'string_array' && Array.isArray(rawValue) && rawValue.length === 0) {
      knownness = 'observed_empty_array';
      value = [];
    } else if (spec.kind === 'json' && rawValue === '') {
      knownness = 'empty_string';
    } else if (!valueRead.present || valueRead.status !== 'present') {
      knownness = 'malformed_normalized_value';
    } else if (spec.kind === 'number' || spec.kind === 'integer') {
      if (typeof valueRead.value !== 'number' || !Number.isFinite(valueRead.value)
          || (spec.kind === 'integer' && !Number.isSafeInteger(valueRead.value))
          || (spec.minimum != null && valueRead.value < spec.minimum)) {
        knownness = 'malformed_normalized_number';
      } else {
        value = valueRead.value;
        knownness = value === 0
          ? (typeof rawValue === 'number' ? 'observed_numeric_zero' : 'observed_numeric_coerced_zero')
          : typeof rawValue === 'number' ? 'observed_numeric' : 'observed_numeric_coerced';
      }
    } else if (spec.kind === 'text') {
      if (typeof valueRead.value !== 'string' || !valueRead.value.trim()) {
        knownness = 'malformed_normalized_text';
      } else {
        value = valueRead.value;
        knownness = 'observed_nonempty_string';
      }
    } else if (spec.kind === 'boolean') {
      if (typeof valueRead.value !== 'boolean') {
        knownness = 'malformed_normalized_boolean';
      } else {
        value = valueRead.value;
        knownness = typeof rawValue === 'boolean'
          ? value ? 'observed_boolean_true' : 'observed_boolean_false'
          : 'observed_boolean_coerced';
      }
    } else if (spec.kind === 'string_array') {
      if (!Array.isArray(valueRead.value)
          || arraySome(valueRead.value, item => typeof item !== 'string' || !item.trim())) {
        knownness = 'malformed_normalized_string_array';
      } else {
        value = arraySlice(valueRead.value);
        knownness = value.length === 0 ? 'observed_empty_array' : 'observed_nonempty_array';
      }
    } else if (spec.kind === 'json') {
      if (valueRead.value === null) {
        knownness = 'explicit_null';
      } else {
        value = stableValue(valueRead.value);
        knownness = Array.isArray(valueRead.value)
          ? valueRead.value.length === 0 ? 'observed_empty_array' : 'observed_nonempty_array'
          : isRecord(valueRead.value)
            ? Object.keys(valueRead.value).length === 0 ? 'observed_empty_object' : 'observed_nonempty_object'
            : 'observed_json_value';
      }
    }
    fields[spec.field] = {
      value,
      knownness,
      sourceField,
      sourcePath,
      sourceValueType: Array.isArray(rawValue) ? 'array' : rawValue === null ? 'null' : typeof rawValue,
      sourceWireState: readinessSourceState,
      temporalScope: 'current_same_response_actor_inventory',
      evidenceClass: knownness.startsWith('observed_') ? 'observed_context' : 'unknown',
      evidenceRef,
      decisionEligible: false
    };
  }

  const knownSourceFields = new Set();
  for (let sourceIndex = 0; sourceIndex < SKILL_DESCRIPTOR_SOURCE_FIELDS.length; sourceIndex += 1) {
    knownSourceFields.add(SKILL_DESCRIPTOR_SOURCE_FIELDS[sourceIndex]);
  }
  const seenUnmodeledSourceFields = new Set();
  const unmodeledSourceFields = [];
  for (let sourceIndex = 0; sourceIndex < sourceFields.value.length; sourceIndex += 1) {
    const field = sourceFields.value[sourceIndex];
    if (!knownSourceFields.has(field) && !seenUnmodeledSourceFields.has(field)) {
      seenUnmodeledSourceFields.add(field);
      arrayPush(unmodeledSourceFields, field);
    }
  }
  arraySort(unmodeledSourceFields);
  return {
    schema: SKILL_DESCRIPTOR_PROJECTION_SCHEMA,
    descriptorSchema: descriptorSchema.value,
    fields,
    unmodeledSourceFields,
    sourceFieldCount: sourcePresent.size,
    sourcePath: 'me.skills[' + index + ']',
    source: 'pvp_battle_state.php',
    temporalScope: 'current_same_response_actor_inventory',
    evidenceClass: 'observed_context',
    decisionEligible: false,
    serverActionAcceptance: 'not_established_by_skill_descriptor'
  };
}

function normalizeCurrentActorSkillInventory(observation, {
  matchId,
  turnNo,
  lastLogId,
  actorUnitKey,
  actorSide
}) {
  if (observation == null) {
    return {
      status: 'not_supplied_to_belief_provider',
      knownness: 'unknown',
      evidenceClass: 'unknown',
      source: null,
      sourcePath: null,
      inventoryRevision: null,
      skills: []
    };
  }
  if (!isRecord(observation)
      || observation.schemaVersion !== '1.0.0'
      || observation.source !== 'r244_normalized_me_skills'
      || observation.sourceEndpoint !== 'pvp_battle_state.php'
      || observation.sourcePath !== 'me.skills'
      || observation.temporalScope !== 'current_same_response_actor_inventory'
      || !Array.isArray(observation.skills)
      || !arrayIncludes(['empty_array', 'nonempty_array'], observation.sourceFieldState)
      || ((observation.sourceFieldState === 'empty_array') !== (observation.skills.length === 0))
      || String(observation.matchId) !== String(matchId)
      || observation.turnNo !== turnNo
      || observation.lastLogId !== lastLogId
      || observation.actorUnitKey !== actorUnitKey
      || observation.actorSide !== actorSide) {
    throw new TypeError('controlled actor skill inventory must bind the same R244 response, match, turn, log watermark, actor and side');
  }
  const skills = arrayMap(observation.skills, (skill, index) => {
    if (!isRecord(skill)) {
      throw new TypeError('normalized controlled actor skill[' + index + '] must be an object');
    }
    const readText = field => {
      const read = ownField(skill, field);
      if (!read.present || read.status !== 'present'
          || typeof read.value !== 'string' || !read.value.trim()) {
        throw new TypeError('normalized controlled actor skill[' + index + '].' + field + ' must be nonempty text');
      }
      return read.value;
    };
    const readBoolean = field => {
      const read = ownField(skill, field);
      if (!read.present || read.status !== 'present' || typeof read.value !== 'boolean') {
        throw new TypeError('normalized controlled actor skill[' + index + '].' + field + ' must be boolean');
      }
      return read.value;
    };
    const readNumber = (field, fallbackField, presentField) => {
      const sourcePresent = ownField(skill.sourceFieldsPresent, presentField);
      const fallback = readBoolean(fallbackField);
      const value = ownField(skill, field);
      if (!sourcePresent.present || sourcePresent.status !== 'present'
          || typeof sourcePresent.value !== 'boolean') {
        throw new TypeError('normalized controlled actor skill[' + index + '].sourceFieldsPresent.' + presentField + ' must be boolean');
      }
      if (!sourcePresent.value || fallback) {
        return {
          value: null,
          knownness: fallback ? 'normalized_fallback_not_source_value' : 'source_field_absent'
        };
      }
      if (!value.present || value.status !== 'present'
          || typeof value.value !== 'number' || !Number.isFinite(value.value) || value.value < 0) {
        return { value: null, knownness: 'malformed_normalized_number' };
      }
      return { value: value.value, knownness: value.value === 0 ? 'observed_numeric_zero' : 'observed_numeric' };
    };
    const id = readText('id');
    const name = readText('name');
    const targetType = readText('targetType');
    const panel = readText('panel');
    const descriptorMetadataRead = ownField(skill, 'descriptorMetadata');
    if (!descriptorMetadataRead.present || descriptorMetadataRead.status !== 'present') {
      throw new TypeError('normalized controlled actor skill[' + index + '].descriptorMetadata is required');
    }
    const skillEvidenceRef = 'live-response:' + String(matchId)
      + ':me.skills@last_log_id:' + lastLogId;
    const descriptorMetadata = normalizeCurrentActorSkillDescriptorMetadata(
      descriptorMetadataRead.value, index, skillEvidenceRef
    );
    const sourceFields = ownField(skill, 'sourceFieldsPresent');
    if (!sourceFields.present || sourceFields.status !== 'present' || !isRecord(sourceFields.value)) {
      throw new TypeError('normalized controlled actor skill[' + index + '].sourceFieldsPresent is required');
    }
    const requiresFullResourcePresent = ownField(sourceFields.value, 'requires_full_resource');
    const requiresFullResource = ownField(skill, 'requiresFullResource');
    const advancedSkillPresent = ownField(sourceFields.value, 'advanced_skill_id');
    const advancedSkillId = ownField(skill, 'advancedSkillId');
    const isAdvanced = ownField(skill, 'isAdvanced');
    if (!requiresFullResourcePresent.present || requiresFullResourcePresent.status !== 'present'
        || typeof requiresFullResourcePresent.value !== 'boolean'
        || !advancedSkillPresent.present || advancedSkillPresent.status !== 'present'
        || typeof advancedSkillPresent.value !== 'boolean'
        || !isAdvanced.present || isAdvanced.status !== 'present' || typeof isAdvanced.value !== 'boolean') {
      throw new TypeError('normalized controlled actor skill optional-field knownness flags are malformed');
    }
    const advancedSkillValue = advancedSkillPresent.value && advancedSkillId.present
        && advancedSkillId.status === 'present' && typeof advancedSkillId.value === 'number'
        && Number.isFinite(advancedSkillId.value)
      ? advancedSkillId.value : null;
    const sourceFieldsPresent = {};
    const sourceFieldNames = [
      'id', 'name', 'target', 'cost', 'resource_cost',
      'requires_full_resource', 'advanced_skill_id'
    ];
    for (let sourceFieldIndex = 0; sourceFieldIndex < sourceFieldNames.length; sourceFieldIndex += 1) {
      const field = sourceFieldNames[sourceFieldIndex];
      const read = ownField(sourceFields.value, field);
      sourceFieldsPresent[field] = read.present && read.status === 'present'
        && typeof read.value === 'boolean' ? read.value : false;
    }
    return {
      index,
      id,
      name,
      targetType,
      panel,
      tokenCost: readNumber('tokenCost', 'tokenCostFallbackApplied', 'cost'),
      resourceCost: readNumber('resourceCost', 'resourceCostFallbackApplied', 'resource_cost'),
      requiresFullResource: requiresFullResourcePresent.value
        ? (requiresFullResource.present && requiresFullResource.status === 'present'
            && typeof requiresFullResource.value === 'boolean'
          ? { value: requiresFullResource.value, knownness: 'observed_boolean' }
          : { value: null, knownness: 'malformed_normalized_boolean' })
        : { value: null, knownness: 'source_field_absent' },
      advancedSkillId: {
        value: advancedSkillValue,
        knownness: advancedSkillValue === null
          ? advancedSkillPresent.value ? 'malformed_or_missing_normalized_value' : 'source_field_absent'
          : 'observed_numeric'
      },
      isAdvanced: { value: isAdvanced.value, knownness: 'derived_from_current_skill_identity' },
      sourceFieldsPresent,
      descriptorMetadata
    };
  });
  const safeEnvelope = {
    schemaVersion: observation.schemaVersion,
    source: observation.source,
    sourceEndpoint: observation.sourceEndpoint,
    sourcePath: observation.sourcePath,
    temporalScope: observation.temporalScope,
    sourceFieldState: observation.sourceFieldState,
    matchId: String(matchId),
    turnNo,
    lastLogId,
    actorUnitKey,
    actorSide,
    descriptorProjectionSchema: SKILL_DESCRIPTOR_PROJECTION_SCHEMA,
    decisionEligible: false,
    serverActionAcceptance: 'not_established_by_skill_descriptor',
    skills
  };
  return {
    status: skills.length === 0 ? 'observed_empty' : 'observed_nonempty',
    knownness: skills.length === 0 ? 'observed_empty' : 'observed_inventory',
    evidenceClass: 'observed_context',
    source: 'pvp_battle_state.php',
    sourcePath: 'me.skills',
    temporalScope: 'current_same_response_actor_inventory',
    sourceFieldState: observation.sourceFieldState,
    descriptorProjectionSchema: SKILL_DESCRIPTOR_PROJECTION_SCHEMA,
    matchId: String(matchId),
    turnNo,
    observedAtLogId: lastLogId,
    actorRef: actorSide + ':' + actorUnitKey,
    actorUnitKey,
    actorSide,
    decisionEligible: false,
    serverActionAcceptance: 'not_established_by_skill_descriptor',
    inventoryRevision: sha256(safeEnvelope),
    evidenceRef: 'live-response:' + String(matchId) + ':me.skills@last_log_id:' + lastLogId,
    skills
  };
}

function effectFieldKnownnessFromSourceState(sourceFieldState) {
  switch (sourceFieldState) {
    case 'absent': return 'source_field_absent';
    case 'null': return 'explicit_null';
    case 'undefined': return 'malformed_explicit_undefined';
    case 'empty_string': return 'empty_string';
    case 'nonempty_string': return 'nonempty_string';
    case 'number_zero': return 'observed_numeric_zero';
    case 'number_positive': return 'observed_numeric_positive';
    case 'number_negative': return 'observed_numeric_negative';
    case 'boolean_true': return 'observed_boolean_true';
    case 'boolean_false': return 'observed_boolean_false';
    case 'empty_array': return 'empty_array';
    case 'nonempty_array': return 'nonempty_array';
    case 'empty_object': return 'empty_object';
    case 'nonempty_object': return 'nonempty_object';
    case 'non_finite_number': return 'malformed_non_finite_number';
    case 'malformed_type': return 'malformed_type';
    default: return 'source_state_unavailable';
  }
}

function normalizeCurrentEffectMemberObservations(snapshot, identity, matchId, observationBatch) {
  const sourcePath = 'teams.' + identity.side + '.players_by_num.' + identity.slot + '.effects';
  if (snapshot == null) {
    return {
      status: 'unavailable_without_exact_r244_binding',
      knownness: 'not_bound_to_exact_r244_source_response',
      evidenceClass: 'unknown',
      source: SOURCE,
      sourcePath,
      temporalScope: 'current_same_response_roster_display_only',
      matchId: String(matchId),
      turnNo: observationBatch.turnNo,
      observedAtLogId: observationBatch.lastLogId,
      effectsFieldPresent: null,
      effectsFieldState: 'unavailable',
      effectCount: null,
      effects: [],
      mechanicsInterpretation: 'display_only_not_engine_effect_semantics',
      decisionEligible: false,
      evidenceRef: null
    };
  }
  if (!isRecord(snapshot)
      || snapshot.schemaVersion !== '1.0.0'
      || snapshot.source !== 'r244_normalized_roster_effect_members'
      || snapshot.sourceEndpoint !== SOURCE
      || snapshot.sourcePath !== 'teams.*.players_by_num.*.effects'
      || snapshot.temporalScope !== 'current_same_response_roster_display_only'
      || String(snapshot.matchId) !== String(matchId)
      || snapshot.turnNo !== observationBatch.turnNo
      || snapshot.lastLogId !== observationBatch.lastLogId
      || !Array.isArray(snapshot.actors)) {
    throw new TypeError('R244 effect-member observations must bind the exact same-response match, turn, log watermark and source contract');
  }

  const matches = arrayFilter(snapshot.actors, row => isRecord(row)
    && row.actorSide === identity.side
    && row.actorSlot === identity.slot
    && row.actorUnitKey === identity.unitKey);
  if (matches.length !== 1) {
    throw new TypeError('R244 effect-member observations must resolve exactly one same-response actor/side/slot row');
  }
  const actor = matches[0];
  const effectsFieldPresent = ownField(actor, 'effectsFieldPresent');
  const effectsFieldState = ownField(actor, 'effectsFieldState');
  const effectsRead = ownField(actor, 'effects');
  const memberStatesRead = ownField(actor, 'effectMemberFieldObservations');
  if (!effectsFieldPresent.present || effectsFieldPresent.status !== 'present'
      || typeof effectsFieldPresent.value !== 'boolean'
      || !effectsFieldState.present || effectsFieldState.status !== 'present'
      || !arrayIncludes(['missing', 'null', 'malformed_type', 'empty_array', 'nonempty_array'], effectsFieldState.value)
      || !effectsRead.present || effectsRead.status !== 'present'
      || !memberStatesRead.present || memberStatesRead.status !== 'present') {
    throw new TypeError('R244 effect-member observations have malformed own-field state');
  }
  const containerState = effectsFieldState.value;
  if (effectsFieldPresent.value !== (containerState !== 'missing')) {
    throw new TypeError('R244 effects field-presence flag contradicts its source container state');
  }

  let effects = [];
  if (containerState === 'empty_array' || containerState === 'nonempty_array') {
    if (!Array.isArray(effectsRead.value) || !Array.isArray(memberStatesRead.value)
        || effectsRead.value.length !== memberStatesRead.value.length
        || (containerState === 'empty_array') !== (effectsRead.value.length === 0)) {
      throw new TypeError('R244 effect values and per-member source-state rows must have one exact aligned array shape');
    }
    effects = arrayMap(effectsRead.value, (effect, index) => {
      if (!isRecord(effect) || !isRecord(memberStatesRead.value[index])) {
        throw new TypeError('R244 effect rows and member-state rows must be plain normalized records');
      }
      const sourceStatesRead = ownField(memberStatesRead.value[index], 'sourceFieldStates');
      const unmodeledRead = ownField(memberStatesRead.value[index], 'unmodeledMemberCount');
      if (!sourceStatesRead.present || sourceStatesRead.status !== 'present'
          || !isRecord(sourceStatesRead.value)
          || !unmodeledRead.present || unmodeledRead.status !== 'present'
          || !Number.isSafeInteger(unmodeledRead.value) || unmodeledRead.value < 0) {
        throw new TypeError('R244 effect member source-state ledger is incomplete');
      }
      const fields = {};
      for (let fieldIndex = 0; fieldIndex < EFFECT_SOURCE_FIELDS.length; fieldIndex += 1) {
        const field = EFFECT_SOURCE_FIELDS[fieldIndex];
        const sourceStateRead = ownField(sourceStatesRead.value, field);
        const valueRead = ownField(effect, field);
        const sourceFieldState = sourceStateRead.present && sourceStateRead.status === 'present'
          && typeof sourceStateRead.value === 'string'
          ? sourceStateRead.value : 'source_state_unavailable';
        const value = valueRead.present && valueRead.status === 'present'
          && (valueRead.value === null || arrayIncludes(['string', 'number', 'boolean'], typeof valueRead.value))
          ? valueRead.value : null;
        fields[field] = {
          value,
          knownness: effectFieldKnownnessFromSourceState(sourceFieldState),
          sourceFieldState,
          valueType: valueRead.present && valueRead.status === 'present'
            ? (valueRead.value === null ? 'null' : typeof valueRead.value) : 'unavailable',
          sourcePath: sourcePath + '[' + index + '].' + field,
          temporalScope: 'current_same_response_roster_display_only'
        };
      }
      return {
        index,
        sourcePath: sourcePath + '[' + index + ']',
        fields,
        unmodeledMemberCount: unmodeledRead.value,
        knownness: 'observed_effect_member',
        evidenceClass: 'observed_context',
        temporalScope: 'current_same_response_roster_display_only'
      };
    });
  } else if (effectsRead.value !== null || memberStatesRead.value !== null) {
    throw new TypeError('R244 non-array effects container must not carry normalized member rows');
  }

  const evidenceRef = 'live-response:' + String(matchId) + ':roster-effects:'
    + identity.side + ':' + identity.slot + '@last_log_id:' + observationBatch.lastLogId;
  const knownness = containerState === 'missing' ? 'source_field_absent'
    : containerState === 'null' ? 'explicit_null'
      : containerState === 'malformed_type' ? 'malformed_array_type'
        : containerState;
  return {
    status: 'observed_' + containerState,
    knownness,
    evidenceClass: 'observed_context',
    source: SOURCE,
    sourcePath,
    temporalScope: 'current_same_response_roster_display_only',
    matchId: String(matchId),
    turnNo: observationBatch.turnNo,
    observedAtLogId: observationBatch.lastLogId,
    effectsFieldPresent: effectsFieldPresent.value,
    effectsFieldState: containerState,
    effectCount: containerState === 'empty_array' || containerState === 'nonempty_array'
      ? effects.length : null,
    effects,
    mechanicsInterpretation: 'display_only_not_engine_effect_semantics',
    decisionEligible: false,
    evidenceRef
  };
}

function effectMemberKnownnessForDigest(observation) {
  if (!isRecord(observation)) return 'effect_member_observation_unavailable';
  return {
    container: fieldKnownnessForDigest(observation.knownness),
    effects: arrayMap((Array.isArray(observation.effects) ? observation.effects : []), effect => ({
      member: fieldKnownnessForDigest(effect && effect.knownness),
      fields: copyRecordEntries(effect && effect.fields || {},
        value => fieldKnownnessForDigest(value && value.knownness)),
      unmodeledMemberCount: effect && effect.unmodeledMemberCount
    }))
  };
}

function historicalEventScalar(value, sourcePath = null) {
  if (value === null) return { value: null, knownness: 'explicit_null', sourcePath };
  if (value === undefined) return { value: null, knownness: 'explicit_undefined', sourcePath };
  if (typeof value === 'string') {
    return value.trim()
      ? { value, knownness: 'observed_nonempty_string', sourcePath }
      : { value: null, knownness: 'malformed_empty_string', sourcePath };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { value: null, knownness: 'malformed_non_finite_number', sourcePath };
    return {
      value,
      knownness: value === 0 ? 'observed_numeric_zero'
        : value > 0 ? 'observed_numeric_positive' : 'observed_numeric_negative',
      sourcePath
    };
  }
  if (typeof value === 'boolean') {
    return { value, knownness: value ? 'observed_boolean_true' : 'observed_boolean_false', sourcePath };
  }
  return { value: null, knownness: 'malformed_non_scalar', sourcePath };
}

function historicalEventParticipant(read, rosterByKey) {
  if (!read.present || read.status !== 'present') {
    return { ref: null, knownness: 'source_participant_' + read.status };
  }
  const side = ownField(read.value, 'side');
  const key = ownField(read.value, 'key');
  if (!side.present || side.status !== 'present') {
    return { ref: null, knownness: 'source_side_' + side.status };
  }
  if (!arrayIncludes(['ally', 'enemy'], side.value)) {
    return { ref: null, knownness: 'malformed_unsupported_side' };
  }
  if (!key.present || key.status !== 'present') {
    return { ref: null, knownness: 'source_unit_key_' + key.status };
  }
  if (typeof key.value !== 'string' || !key.value.trim()) {
    return { ref: null, knownness: 'malformed_unit_key' };
  }
  const row = rosterByKey.get(side.value + '|' + key.value);
  if (!row || row.identity.side !== side.value || row.identity.unitKey !== key.value) {
    return { ref: null, knownness: 'unmatched_same_response_roster_identity' };
  }
  return { ref: row.identity.ref, knownness: 'observed_same_response_roster_identity' };
}

function makeHistoricalEventObservation(observation, eventKind, participantRole, identity,
    matchId, batchCursor, rosterByKey, responseEventsByLogId) {
  if (!isRecord(observation)) return null;
  const observedMatchId = ownField(observation, 'matchId');
  const logIdRead = ownField(observation, 'logId');
  const sourceRead = ownField(observation, 'source');
  const temporalScopeRead = ownField(observation, 'temporalScope');
  const kindRead = ownField(observation, 'kind');
  if (!observedMatchId.present || observedMatchId.status !== 'present'
      || String(observedMatchId.value) !== String(matchId)
      || !logIdRead.present || logIdRead.status !== 'present'
      || !Number.isSafeInteger(logIdRead.value) || logIdRead.value < 1
      || logIdRead.value > batchCursor.lastLogId
      || logIdRead.value <= (batchCursor.sinceLogId ?? -1)
      || !Number.isSafeInteger(batchCursor.responseTurnNo) || batchCursor.responseTurnNo < 0
      || !sourceRead.present || sourceRead.status !== 'present'
      || sourceRead.value !== SOURCE
      || !temporalScopeRead.present || temporalScopeRead.status !== 'present'
      || !kindRead.present || kindRead.status !== 'present') {
    return null;
  }

  const expectedScope = eventKind === 'effect'
    ? 'event_application_or_refresh_requires_lifecycle_reducer'
    : eventKind === 'resource'
      ? 'event_transition_not_inferred_current_resource'
      : 'event_outcome_raw_detail_requires_type_specific_projection';
  const kindAllowed = eventKind === 'effect'
    ? arrayIncludes(['passive', 'status'], kindRead.value)
    : eventKind === 'resource'
      ? kindRead.value === 'advanced_resource'
      : arrayIncludes(['support', 'npc_support', 'heal', 'revive', 'splash', 'npc_skill_damage'], kindRead.value);
  if (temporalScopeRead.value !== expectedScope || !kindAllowed) return null;

  const responseEvent = responseEventsByLogId.get(logIdRead.value);
  if (!responseEvent || responseEvent.logId !== logIdRead.value
      || responseEvent.eventKind !== kindRead.value
      || responseEvent.detailsPresent !== true) {
    throw new TypeError('historical event observation must resolve to its exact canonical R246 response event');
  }
  const actorRead = ownField(observation, 'actor');
  const targetRead = ownField(observation, 'target');
  const actorIdentityCheck = historicalEventParticipant(actorRead, rosterByKey);
  const targetIdentityCheck = historicalEventParticipant(targetRead, rosterByKey);
  if (actorIdentityCheck.ref !== responseEvent.actorRef
      || targetIdentityCheck.ref !== responseEvent.targetRef) {
    throw new TypeError('historical event participant joins must agree with the canonical R246 response sequence');
  }
  const actorIdentity = {
    ref: responseEvent.actorRef,
    // Preserve the belief provider's established normalized knownness taxonomy
    // for downstream consumers; expose the finer R246 source label separately.
    knownness: actorIdentityCheck.knownness,
    sourceKnownness: responseEvent.actorIdentityKnownness
  };
  const targetIdentity = {
    ref: responseEvent.targetRef,
    knownness: targetIdentityCheck.knownness,
    sourceKnownness: responseEvent.targetIdentityKnownness
  };
  const actorRef = actorIdentity.ref;
  const loggedTargetRef = targetIdentity.ref;
  const participantRef = participantRole === 'actor' ? actorRef : loggedTargetRef;
  if (participantRef !== identity.ref) return null;

  const skillRead = ownField(observation, 'skill');
  const skillRecord = skillRead.present && skillRead.status === 'present'
    ? skillRead.value : null;
  const skillNameRead = ownField(skillRecord, 'name');
  const skillName = skillNameRead.present && skillNameRead.status === 'present'
      && typeof skillNameRead.value === 'string'
    ? historicalEventScalar(skillNameRead.value)
    : {
      value: null,
      knownness: skillNameRead.present && skillNameRead.status === 'present'
        ? 'malformed_skill_name_type' : skillNameRead.status || 'not_observed'
    };

  const row = {
    matchId: String(matchId),
    logId: logIdRead.value,
    kind: kindRead.value,
    eventKind,
    participantRole,
    ...responseEventOrderingMetadata(responseEvent),
    responseTurnNo: batchCursor.responseTurnNo,
    responseLogCursor: {
      sinceLogId: batchCursor.sinceLogId,
      lastLogId: batchCursor.lastLogId,
      status: batchCursor.status,
      contiguous: batchCursor.contiguous
    },
    actorRef,
    actorIdentityKnownness: actorIdentity.knownness,
    actorSourceIdentityKnownness: actorIdentity.sourceKnownness,
    actorSourcePath: 'new_logs[id=' + logIdRead.value + '].details.actor.key',
    loggedTargetRef,
    loggedTargetIdentityKnownness: targetIdentity.knownness,
    loggedTargetSourceIdentityKnownness: targetIdentity.sourceKnownness,
    loggedTargetSourcePath: 'new_logs[id=' + logIdRead.value + '].details.target.key',
    skillName: skillName.value,
    skillNameSourcePath: 'new_logs[id=' + logIdRead.value + '].details.skill.name',
    skillNameKnownness: skillName.knownness,
    source: SOURCE,
    sourcePath: 'new_logs[id=' + logIdRead.value + '].details',
    temporalScope: temporalScopeRead.value,
    evidenceClass: 'observed_context',
    decisionEligible: false,
    decisionEligibilityReason: 'source_authenticated_exclusive_decision_cursor_producer_unavailable',
    currentStatePromotion: 'forbidden_without_type_specific_lifecycle_reducer',
    evidenceRef: 'live-response:' + String(matchId) + ':log:' + logIdRead.value
  };

  if (eventKind === 'effect') {
    const effectSourceRead = ownField(observation, 'effectSource');
    const durationSourceRead = ownField(observation, 'durationFullTurnsSource');
    const effectSource = effectSourceRead.present && effectSourceRead.status === 'present'
      ? effectSourceRead.value : null;
    const durationSource = durationSourceRead.present && durationSourceRead.status === 'present'
      ? durationSourceRead.value : null;
    const effectStatus = ownField(effectSource, 'status');
    const durationStatus = ownField(durationSource, 'status');
    const effectValue = ownField(observation, 'effect');
    const durationValue = ownField(observation, 'durationFullTurns');
    const effect = effectStatus.present && effectStatus.status === 'present'
        && effectStatus.value === 'single_field'
        && effectValue.present && effectValue.status === 'present'
      ? historicalEventScalar(effectValue.value, 'new_logs[id=' + logIdRead.value + '].details.formula.'
          + (ownField(effectSource, 'field').value || 'effect'))
      : { value: null, knownness: effectStatus.present ? effectStatus.value : 'not_observed',
          sourcePath: 'new_logs[id=' + logIdRead.value + '].details.formula' };
    const duration = durationStatus.present && durationStatus.status === 'present'
        && durationStatus.value === 'single_field'
        && durationValue.present && durationValue.status === 'present'
      ? historicalEventScalar(durationValue.value, 'new_logs[id=' + logIdRead.value + '].details.formula.'
          + (ownField(durationSource, 'field').value || 'duration_full_turns'))
      : { value: null, knownness: durationStatus.present ? durationStatus.value : 'not_observed',
          sourcePath: 'new_logs[id=' + logIdRead.value + '].details.formula' };
    const effectField = ownField(effectSource, 'field');
    const durationField = ownField(durationSource, 'field');
    row.effect = effect;
    row.durationFullTurns = duration;
    row.effectSourceField = effectField.present && effectField.status === 'present'
      ? effectField.value : null;
    row.durationSourceField = durationField.present && durationField.status === 'present'
      ? durationField.value : null;
  } else if (eventKind === 'resource') {
    for (let fieldIndex = 0; fieldIndex < 5; fieldIndex += 1) {
      const field = ['resource', 'before', 'after', 'max', 'consumedBeforeGain'][fieldIndex];
      const read = ownField(observation, field);
      const sourceField = field === 'consumedBeforeGain' ? 'consumed_before_gain' : field;
      const fieldPath = 'new_logs[id=' + logIdRead.value + '].details.formula.' + sourceField;
      row[field] = read.present && read.status === 'present'
        ? historicalEventScalar(read.value, fieldPath)
        : { value: null, knownness: read.status, sourcePath: fieldPath };
    }
  }

  row.evidenceSha256 = sha256(row);
  return row;
}

function makeHistoricalEventObservationsForActor(observationBatch, identity, matchId,
    batchCursor, rosterByKey, responseEventsByLogId) {
  const eventResponseCursor = { ...batchCursor, responseTurnNo: observationBatch.turnNo };
  const channels = [
    ['effect', observationBatch.effectObservations],
    ['resource', observationBatch.resourceObservations],
    ['support', observationBatch.supportObservations]
  ];
  const rows = [];
  for (let channelIndex = 0; channelIndex < channels.length; channelIndex += 1) {
    const eventKind = channels[channelIndex][0];
    const observations = channels[channelIndex][1];
    for (let observationIndex = 0; observationIndex < observations.length; observationIndex += 1) {
      const observation = observations[observationIndex];
      const actorRow = makeHistoricalEventObservation(
        observation, eventKind, 'actor', identity, matchId, eventResponseCursor, rosterByKey, responseEventsByLogId);
      if (actorRow) arrayPush(rows, actorRow);
      const targetRow = makeHistoricalEventObservation(
        observation, eventKind, 'target', identity, matchId, eventResponseCursor, rosterByKey, responseEventsByLogId);
      if (targetRow) arrayPush(rows, targetRow);
    }
  }
  return arraySort(rows, (left, right) =>
    left.responseOrdinal - right.responseOrdinal
      || left.eventKind.localeCompare(right.eventKind)
      || left.participantRole.localeCompare(right.participantRole));
}

function buildActorRuntimeState({
  unit,
  identity,
  actorRole,
  matchId,
  observationBatch,
  batchCursor,
  rosterByKey,
  responseEventsByLogId,
  effectMemberObservationSnapshot,
  actorSkillInventory = null
}) {
  const effectMemberObservations = normalizeCurrentEffectMemberObservations(
    effectMemberObservationSnapshot, identity, matchId, observationBatch);
  const skillInventoryObserved = actorRole === 'controlled_actor'
    && isRecord(actorSkillInventory)
    && arrayIncludes(['observed_empty', 'observed_nonempty'], actorSkillInventory.status)
    && actorSkillInventory.evidenceClass === 'observed_context'
    && actorSkillInventory.temporalScope === 'current_same_response_actor_inventory'
    && actorSkillInventory.decisionEligible === false;
  const publicState = projectCurrentPublicState(unit, effectMemberObservations);
  const currentPrivateProfile = makeCurrentPrivateProfile(unit, identity.ref, matchId, observationBatch);
  const directCombatStatFieldsPresent = currentStatFieldPresence(unit);
  const directCombatStatObservations = makeDirectCombatStatObservations(
    unit, identity, matchId, observationBatch);
  const statusObservations = normalizeCurrentStatusObservations(unit, identity, matchId, observationBatch);
  const mechanicStateObservations = normalizeCurrentMechanicStateObservations(
    unit, identity, matchId, observationBatch);
  const resourceTransitionObservations = normalizeActorResourceTransitionObservations({
    identity, matchId, observationBatch, batchCursor, rosterByKey, responseEventsByLogId
  });
  const resourceTransitionEvidenceRevision = sha256(resourceTransitionObservations);
  const historicalEventObservations = makeHistoricalEventObservationsForActor(
    observationBatch, identity, matchId, batchCursor, rosterByKey, responseEventsByLogId);
  const historicalEventEvidenceRevision = sha256(historicalEventObservations);
  const observations = [];
  const unmatchedObservationRefs = [];
  for (let observationIndex = 0;
    observationIndex < observationBatch.attackObservations.length; observationIndex += 1) {
    const observation = observationBatch.attackObservations[observationIndex];
    if (!isRecord(observation)
        || String(observation.matchId) !== String(matchId)
        || !Number.isSafeInteger(observation.logId) || observation.logId < 1
        || observation.logId > batchCursor.lastLogId
        || observation.logId <= (batchCursor.sinceLogId ?? -1)
        || observation.temporalScope !== 'this_exchange_only'
        || observation.currentStatsPromotion !== 'forbidden_without_newer_observation_or_explicit_state_rule') {
      continue;
    }
    const responseEvent = responseEventsByLogId.get(observation.logId);
    if (!responseEvent || responseEvent.eventKind !== 'attack'
        || responseEvent.logId !== observation.logId) {
      throw new TypeError('attack exchange observation must resolve to its exact canonical R246 response event');
    }
    const actor = observation.actor;
    const target = observation.target;
    const actorIdentity = isRecord(actor)
      ? rosterByKey.get(String(actor.side) + '|' + String(actor.unitKey)) : null;
    const targetIdentity = isRecord(target)
      ? rosterByKey.get(String(target.side) + '|' + String(target.unitKey)) : null;
    if ((actorIdentity ? actorIdentity.identity.ref : null) !== responseEvent.actorRef
        || (targetIdentity ? targetIdentity.identity.ref : null) !== responseEvent.targetRef) {
      throw new TypeError('attack participant joins must agree with the canonical R246 response sequence');
    }
    if (responseEvent.actorRef === identity.ref) {
      arrayPush(observations, makeExchangeObservation(observation, 'actor', identity.ref, responseEvent));
    }
    if (responseEvent.targetRef === identity.ref) {
      arrayPush(observations, makeExchangeObservation(observation, 'target', identity.ref, responseEvent));
    }
    if ((String(actor?.side) === identity.side && String(actor?.unitKey) === identity.unitKey
        && responseEvent.actorRef !== identity.ref)
        || (String(target?.side) === identity.side && String(target?.unitKey) === identity.unitKey
          && responseEvent.targetRef !== identity.ref)) {
      arrayPush(unmatchedObservationRefs, 'live-response:' + matchId + ':log:' + observation.logId);
    }
  }
  arraySort(observations, (a, b) => a.responseOrdinal - b.responseOrdinal || a.role.localeCompare(b.role));
  const statusEvidenceRevision = sha256(statusObservations);
  const mechanicStateEvidenceRevision = sha256(mechanicStateObservations);
  const exchangeStatBreakdownObservations = arrayMap(arrayFilter(observations, row => isRecord(row.combatStatBreakdown)), row => ({
      ...row.combatStatBreakdown,
      evidenceRef: row.evidenceRef,
      evidenceSha256: row.evidenceSha256
    }));
  // R246 log IDs and response watermarks do not authenticate the exclusive
  // action/event cursor. Keep formula snapshots historical-only.
  const eligible = [];
  const engineRosterProjection = makeR173EngineRosterProjection({
    ref: identity.ref, side: identity.side, slot: identity.slot,
    publicState, currentPrivateProfile, statusObservations, mechanicStateObservations
  });
  const latentAlternatives = [makeUnknownAlternative(identity.ref, currentPrivateProfile, engineRosterProjection)];
  const evidenceRefs = arrayMap(observations, row => row.evidenceRef);
  for (let resourceIndex = 0;
    resourceIndex < resourceTransitionObservations.length; resourceIndex += 1) {
    arrayPush(evidenceRefs, resourceTransitionObservations[resourceIndex].evidenceRef);
  }
  if (effectMemberObservations.evidenceRef) arrayPush(evidenceRefs, effectMemberObservations.evidenceRef);
  for (let eventIndex = 0; eventIndex < historicalEventObservations.length; eventIndex += 1) {
    arrayPush(evidenceRefs, historicalEventObservations[eventIndex].evidenceRef);
  }
  if (actorRole === 'opponent') {
    const conditionalAlternative = makeConditionalLatestExchangeProfileAlternative({
      unitRef: identity.ref, side: identity.side, slot: identity.slot, matchId, batchCursor,
      publicState, currentPrivateProfile, statusObservations, mechanicStateObservations,
      exchangeObservations: observations
    });
    if (conditionalAlternative) {
      arrayPush(latentAlternatives, conditionalAlternative);
      const conditionalEvidenceRefs = conditionalAlternative.evidenceRefs || [];
      for (let evidenceIndex = 0; evidenceIndex < conditionalEvidenceRefs.length; evidenceIndex += 1) {
        arrayPush(evidenceRefs, conditionalEvidenceRefs[evidenceIndex]);
      }
    }
    const exchangeScopedAlternatives = makeExchangeScopedProfileAlternatives({
      unitRef: identity.ref, side: identity.side, slot: identity.slot, matchId, batchCursor,
      publicState, currentPrivateProfile, statusObservations, mechanicStateObservations,
      exchangeObservations: observations
    });
    for (let alternativeIndex = 0;
      alternativeIndex < exchangeScopedAlternatives.length; alternativeIndex += 1) {
      const alternative = exchangeScopedAlternatives[alternativeIndex];
      arrayPush(latentAlternatives, alternative);
      const alternativeEvidenceRefs = alternative.evidenceRefs || [];
      for (let evidenceIndex = 0; evidenceIndex < alternativeEvidenceRefs.length; evidenceIndex += 1) {
        arrayPush(evidenceRefs, alternativeEvidenceRefs[evidenceIndex]);
      }
    }
  }
  if (currentPrivateProfile.profileEvidenceRevision) arrayPush(evidenceRefs, 'current-roster:' + identity.ref);
  const profileEvidenceRevision = sha256({
    matchId,
    unitRef: identity.ref,
    currentPrivateProfile: currentPrivateProfile.channels,
    statusObservations,
    statusEvidenceRevision,
    mechanicStateObservations,
    mechanicStateEvidenceRevision,
    engineRosterProjection,
    exchangeObservations: arrayMap(observations, row => ({
      logId: row.logId,
      role: row.role,
      decisionEligibility: row.decisionEligibility,
      evidenceSha256: row.evidenceSha256
    }))
  });
  return {
    ref: identity.ref,
    actorRole,
    side: identity.side,
    slot: identity.slot,
    actorSkillInventory: actorRole === 'opponent'
      ? {
        status: 'not_observed_private_opponent_inventory',
        knownness: 'unknown',
        evidenceClass: 'unknown',
        source: null,
        sourcePath: null,
        inventoryRevision: null,
        skills: []
      }
      : actorRole === 'controlled_actor' && skillInventoryObserved
        ? actorSkillInventory
        : {
          status: 'not_supplied_to_belief_provider',
          knownness: 'unknown',
          evidenceClass: 'unknown',
          source: null,
          sourcePath: null,
          inventoryRevision: null,
          skills: []
        },
    publicState,
    statusObservations,
    mechanicStateObservations,
    effectMemberObservations,
    resourceTransitionObservations,
    resourceTransitionEvidenceRevision,
    historicalEventObservations,
    historicalEventEvidenceRevision,
    statusEvidenceRevision,
    mechanicStateEvidenceRevision,
    engineRosterProjection,
    currentPrivateProfile: {
      ...currentPrivateProfile,
      profileEvidenceRevision: currentPrivateProfile.profileEvidenceRevision || profileEvidenceRevision,
      profileEvidenceRevisionMeaning: currentPrivateProfile.profileEvidenceRevision
        ? currentPrivateProfile.profileEvidenceRevisionMeaning
        : 'hash_of_exchange_evidence_not_a_loadout_revision'
    },
    directCombatStatFieldsPresent,
    directCombatStatObservations,
    exchangeStatBreakdownObservations,
    unobservedPrivateDimensions: arrayMap(arrayFilter(PRIVATE_UNOBSERVED_DIMENSIONS, path => !(skillInventoryObserved && path === 'skills.inventory')), path => ({
        path,
        value: null,
        knownness: 'not_exposed_in_current_source_contract',
        evidenceClass: 'unknown'
      })),
    exchangeObservations: observations,
    decisionTimeExchangeObservations: eligible,
    latentAlternatives,
    evidenceRefs: arraySort(uniqueValuesIndexed(evidenceRefs)),
    unmatchedObservationRefs: arraySort(uniqueValuesIndexed(unmatchedObservationRefs))
  };
}

function productAlternatives(opponents, maxWorlds, worldContext) {
  let theoreticalCount = 1;
  let theoreticalCountSaturated = false;
  for (let opponentIndex = 0; opponentIndex < opponents.length; opponentIndex += 1) {
    const alternatives = opponents[opponentIndex].latentAlternatives || [];
    theoreticalCount *= alternatives.length;
    if (!Number.isSafeInteger(theoreticalCount)) {
      theoreticalCount = Number.MAX_SAFE_INTEGER;
      theoreticalCountSaturated = true;
      break;
    }
  }

  // The first alternative is the actor's current-source baseline. When the
  // Cartesian product exceeds the cap, a bounded one-factor-at-a-time design
  // retains each actor's alternatives while holding every other actor at that
  // baseline. Cross-actor interactions remain explicitly unenumerated.
  const factorPlan = [];
  let factorPlanValid = true;
  let singleFactorRequiredCount = 1;
  for (let opponentIndex = 0; opponentIndex < opponents.length; opponentIndex += 1) {
    const opponent = opponents[opponentIndex];
    const alternatives = opponent.latentAlternatives || [];
    if (!Array.isArray(alternatives) || alternatives.length === 0
        || !alternatives[0] || typeof alternatives[0].id !== 'string') {
      factorPlanValid = false;
      break;
    }
    arrayPush(factorPlan, {
      unitRef: opponent.ref,
      baseline: alternatives[0],
      alternatives
    });
    singleFactorRequiredCount += alternatives.length - 1;
    if (!Number.isSafeInteger(singleFactorRequiredCount)) {
      singleFactorRequiredCount = Number.MAX_SAFE_INTEGER;
    }
  }

  const useFactorizedDesign = theoreticalCount > maxWorlds
    && factorPlanValid && singleFactorRequiredCount <= maxWorlds;
  if (theoreticalCount > maxWorlds && !useFactorizedDesign) {
    return {
      theoreticalCount,
      worlds: [],
      complete: false,
      status: 'incomplete_product_not_enumerated',
      design: factorPlanValid ? 'not_enumerated_capacity_exceeded' : 'not_enumerated_baseline_unavailable',
      singleFactorRequiredCount,
      singleFactorWorldCount: 0,
      factorCount: opponents.length,
      factorCoverage: [],
      omittedInteractionCount: null,
      interactionCoverage: 'not_enumerated',
      omittedCount: theoreticalCount,
      omittedCountSaturated: theoreticalCountSaturated
    };
  }
  const worlds = [];
  const selected = [];
  function emitSelectedWorld() {
      const alternatives = arrayMap(selected, (alternative, i) => ({
        unitRef: opponents[i].ref,
        alternativeId: alternative.id,
        kind: alternative.kind,
        evidenceClass: alternative.evidenceClass
      }));
      const controlledActorProfile = {
        unitRef: worldContext.controlledActorProfile.unitRef,
        status: worldContext.controlledActorProfile.status,
        profileValues: { ...worldContext.controlledActorProfile.profileValues },
        channels: copyRecordEntries(worldContext.controlledActorProfile.channels,
          channel => ({ ...channel })),
        missingEngineFields: arraySlice(worldContext.controlledActorProfile.missingEngineFields),
        loadoutRevision: { ...worldContext.controlledActorProfile.loadoutRevision },
        profileEvidenceRevision: worldContext.controlledActorProfile.profileEvidenceRevision,
        profileEvidenceRevisionMeaning: worldContext.controlledActorProfile.profileEvidenceRevisionMeaning
      };
      const controlledActorSkillInventory = {
        ...worldContext.controlledActorSkillInventory,
        skills: arrayMap(worldContext.controlledActorSkillInventory.skills, skill => ({
          ...skill,
          tokenCost: { ...skill.tokenCost },
          resourceCost: { ...skill.resourceCost },
          requiresFullResource: { ...skill.requiresFullResource },
          advancedSkillId: { ...skill.advancedSkillId },
          isAdvanced: { ...skill.isAdvanced },
          sourceFieldsPresent: { ...skill.sourceFieldsPresent },
          descriptorMetadata: {
            ...skill.descriptorMetadata,
            fields: copyRecordEntries(skill.descriptorMetadata.fields,
              row => ({ ...row, value: stableValue(row.value) })),
            unmodeledSourceFields: arraySlice(skill.descriptorMetadata.unmodeledSourceFields)
          }
        }))
      };
      const actorProfiles = {
        [controlledActorProfile.unitRef]: { ...controlledActorProfile.profileValues }
      };
      const teammates = worldContext.controlledActorTeammates || [];
      for (let teammateIndex = 0; teammateIndex < teammates.length; teammateIndex += 1) {
        const teammate = teammates[teammateIndex];
        actorProfiles[teammate.ref] = { ...teammate.currentPrivateProfile.profileValues };
      }
      const assumptions = [];
      const actorStates = arrayConcat([worldContext.controlledActorRuntimeState], teammates, opponents);
      const effectEvidenceRefs = arrayFilter(arrayMap(actorStates, actor => actor.effectMemberObservations?.evidenceRef), ref => typeof ref === 'string' && ref.length > 0);
      const resourceEvidenceRefs = arrayFlatMap(actorStates, actor =>
        arrayMap((actor.resourceTransitionObservations || []), row => row.evidenceRef));
      const evidenceRefs = arrayConcat(arrayFlatMap(teammates, teammate => teammate.evidenceRefs), effectEvidenceRefs, resourceEvidenceRefs);
      let simulatable = Boolean(worldContext.controlledActorEngineRosterProjection.engineRosterReady);
      if (arraySome(teammates, teammate => !teammate.engineRosterProjection.engineRosterReady)
          || !worldContext.rosterShape.supportedNativeShape) simulatable = false;
      for (let i = 0; i < selected.length; i += 1) {
        const alternative = selected[i];
        actorProfiles[opponents[i].ref] = { ...alternative.profileValues };
        if (alternative.assumption) arrayPush(assumptions, {
          unitRef: opponents[i].ref,
          alternativeId: alternative.id,
          text: alternative.assumption
        });
        const alternativeEvidenceRefs = alternative.evidenceRefs || [];
        for (let evidenceIndex = 0; evidenceIndex < alternativeEvidenceRefs.length; evidenceIndex += 1) {
          arrayPush(evidenceRefs, alternativeEvidenceRefs[evidenceIndex]);
        }
        if (!alternative.engineRosterReady) simulatable = false;
      }
      if (controlledActorSkillInventory.evidenceRef) {
        arrayPush(evidenceRefs, controlledActorSkillInventory.evidenceRef);
      }
      const knownnessOf = state => copyRecordEntries(
        state, item => fieldKnownnessForDigest(item && item.knownness)
      );
      const privateDimensionKnownness = dimensions => arrayMap((dimensions || []), row => ({
        path: row.path,
        knownness: fieldKnownnessForDigest(row.knownness),
        evidenceClass: row.evidenceClass,
        valueKnownness: row.value === null ? 'explicit_unknown_null' : 'unexpected_value'
      }));
      const teammateKnownness = arrayMap(teammates, teammate => ({
        unitRef: teammate.ref,
        public: knownnessOf(teammate.publicState),
        effectMembers: effectMemberKnownnessForDigest(teammate.effectMemberObservations),
        currentProfile: copyRecordEntries(teammate.currentPrivateProfile.channels,
          channel => fieldKnownnessForDigest(channel.knownness)),
        currentProfileLoadoutRevision: teammate.currentPrivateProfile.loadoutRevision.knownness,
        status: rowsToFieldRecord(teammate.statusObservations, rowKnownnessForDigest),
        mechanics: rowsToFieldRecord(teammate.mechanicStateObservations, rowKnownnessForDigest),
        resourceTransitions: resourceTransitionKnownnessForDigest(teammate.resourceTransitionObservations),
        engineRoster: {
          readiness: teammate.engineRosterProjection.engineRosterReadiness,
          missingRequiredFields: teammate.engineRosterProjection.missingRequiredFields
        },
        directCombatStatFieldsPresent: arraySort(arraySlice(teammate.directCombatStatFieldsPresent)),
        directCombatStats: arrayMap(teammate.directCombatStatObservations, item => ({
          field: item.field,
          knownness: fieldKnownnessForDigest(item.knownness),
          presenceKnownness: fieldKnownnessForDigest(item.presenceKnownness),
          sourceFieldState: fieldKnownnessForDigest(item.sourceFieldState)
        })),
        exchangeStatBreakdown: exchangeStatBreakdownKnownnessForDigest(
          teammate.exchangeStatBreakdownObservations)
      }));
      const knownnessMap = {
        decisionCursor: { ...worldContext.decisionCursorKnownness },
        rosterShape: { ...worldContext.rosterShape },
        teammates: teammateKnownness,
        controlledActorPublic: knownnessOf(worldContext.controlledActorPublicState),
        controlledActorEffectMembers: effectMemberKnownnessForDigest(
          worldContext.controlledActorRuntimeState.effectMemberObservations),
        controlledActorStatus: rowsToFieldRecord(
          worldContext.controlledActorStatusObservations, rowKnownnessForDigest
        ),
        controlledActorMechanics: rowsToFieldRecord(
          worldContext.controlledActorMechanicStateObservations, rowKnownnessForDigest
        ),
        controlledActorResourceTransitions: resourceTransitionKnownnessForDigest(
          worldContext.controlledActorRuntimeState.resourceTransitionObservations),
        controlledActorEngineRoster: {
          readiness: worldContext.controlledActorEngineRosterProjection.engineRosterReadiness,
          missingRequiredFields: worldContext.controlledActorEngineRosterProjection.missingRequiredFields
        },
        controlledActorProfile: copyRecordEntries(controlledActorProfile.channels,
          channel => fieldKnownnessForDigest(channel.knownness)),
        controlledActorLoadoutRevision: controlledActorProfile.loadoutRevision.knownness,
        controlledActorPrivateDimensions: privateDimensionKnownness(
          worldContext.controlledActorUnobservedPrivateDimensions),
        controlledActorDirectCombatStatFieldsPresent:
          arraySort(arraySlice((worldContext.controlledActorDirectCombatStatFieldsPresent || []))),
        controlledActorDirectCombatStats: arrayMap((worldContext.controlledActorDirectCombatStatObservations || []), item => ({
            field: item.field,
            knownness: fieldKnownnessForDigest(item.knownness),
            presenceKnownness: fieldKnownnessForDigest(item.presenceKnownness),
            sourceFieldState: fieldKnownnessForDigest(item.sourceFieldState)
          })),
        controlledActorExchangeStatBreakdown: exchangeStatBreakdownKnownnessForDigest(
          worldContext.controlledActorRuntimeState.exchangeStatBreakdownObservations),
        controlledActorSkills: {
          status: controlledActorSkillInventory.knownness,
          skills: arrayMap(controlledActorSkillInventory.skills, skill => ({
            id: 'observed_text',
            name: 'observed_text',
            targetType: 'observed_text',
            panel: 'observed_text',
            tokenCost: fieldKnownnessForDigest(skill.tokenCost.knownness),
            resourceCost: fieldKnownnessForDigest(skill.resourceCost.knownness),
            requiresFullResource: fieldKnownnessForDigest(skill.requiresFullResource.knownness),
            advancedSkillId: fieldKnownnessForDigest(skill.advancedSkillId.knownness),
            isAdvanced: fieldKnownnessForDigest(skill.isAdvanced.knownness),
            descriptorMetadata: {
              schema: SKILL_DESCRIPTOR_PROJECTION_SCHEMA,
              fields: copyRecordEntries(skill.descriptorMetadata.fields,
                row => ({
                  knownness: fieldKnownnessForDigest(row.knownness),
                  sourceWireState: row.sourceWireState || null
                })),
              unmodeledSourceFields: arraySlice(skill.descriptorMetadata.unmodeledSourceFields)
            }
          }))
        },
        opponents: arrayMap(opponents, (opponent, opponentIndex) => {
          const selectedAlternative = selected[opponentIndex];
          return {
            unitRef: opponent.ref,
            public: knownnessOf(opponent.publicState),
            effectMembers: effectMemberKnownnessForDigest(opponent.effectMemberObservations),
            currentProfile: copyRecordEntries(opponent.currentPrivateProfile.channels,
              channel => fieldKnownnessForDigest(channel.knownness)),
            currentProfileLoadoutRevision: opponent.currentPrivateProfile.loadoutRevision.knownness,
            unobservedPrivateDimensions: privateDimensionKnownness(opponent.unobservedPrivateDimensions),
            directCombatStatFieldsPresent: arraySort(arraySlice(opponent.directCombatStatFieldsPresent)),
            directCombatStats: arrayMap(opponent.directCombatStatObservations, item => ({
              field: item.field,
              knownness: fieldKnownnessForDigest(item.knownness),
              presenceKnownness: fieldKnownnessForDigest(item.presenceKnownness),
              sourceFieldState: fieldKnownnessForDigest(item.sourceFieldState)
            })),
            exchangeStatBreakdown: exchangeStatBreakdownKnownnessForDigest(
              opponent.exchangeStatBreakdownObservations),
            status: rowsToFieldRecord(opponent.statusObservations, rowKnownnessForDigest),
            mechanics: rowsToFieldRecord(opponent.mechanicStateObservations, rowKnownnessForDigest),
            resourceTransitions: resourceTransitionKnownnessForDigest(opponent.resourceTransitionObservations),
            engineRoster: {
              readiness: opponent.engineRosterProjection.engineRosterReadiness,
              missingRequiredFields: opponent.engineRosterProjection.missingRequiredFields
            },
            selectedAlternative: {
              id: selectedAlternative.id,
              kind: selectedAlternative.kind,
              evidenceClass: selectedAlternative.evidenceClass,
              knownness: recordFromIndexedFields(ENGINE_PROFILE_FIELDS, field =>
                Object.prototype.hasOwnProperty.call(selectedAlternative.exchangeFieldEvidence || {}, field)
                  ? 'conditional_exchange_hypothesis'
                  : Object.prototype.hasOwnProperty.call(selectedAlternative.profileValues, field)
                    ? 'known_current_profile_value' : 'unknown'),
              conditionalExchangeFields: arraySort(Object.keys(selectedAlternative.exchangeFieldEvidence || {}))
            },
            skillInventory: 'not_observed_private_opponent_inventory'
          };
        })
      };
      const controlledActorObservation = {
        unitRef: worldContext.controlledActorRef,
        side: worldContext.controlledActorSide,
        slot: worldContext.controlledActorSlot,
        publicState: stableValue(worldContext.controlledActorPublicState),
        directCombatStatFieldsPresent:
          arraySort(arraySlice((worldContext.controlledActorDirectCombatStatFieldsPresent || []))),
        directCombatStatObservations: stableValue(
          worldContext.controlledActorDirectCombatStatObservations),
        statusObservations: stableValue(worldContext.controlledActorStatusObservations),
        mechanicStateObservations: stableValue(
          worldContext.controlledActorMechanicStateObservations),
        resourceTransitionObservations: stableValue(
          worldContext.controlledActorRuntimeState.resourceTransitionObservations),
        exchangeStatBreakdownObservations: stableValue(
          worldContext.controlledActorRuntimeState.exchangeStatBreakdownObservations),
        effectMemberObservations: stableValue(
          worldContext.controlledActorRuntimeState.effectMemberObservations),
        engineRosterProjection: stableValue(worldContext.controlledActorEngineRosterProjection),
        unobservedPrivateDimensions: stableValue(
          worldContext.controlledActorUnobservedPrivateDimensions)
      };
      const teammateObservations = arrayMap(teammates, teammate => ({
        unitRef: teammate.ref,
        side: teammate.side,
        slot: teammate.slot,
        publicState: stableValue(teammate.publicState),
        currentPrivateProfile: stableValue(teammate.currentPrivateProfile),
        directCombatStatFieldsPresent: arraySort(arraySlice(teammate.directCombatStatFieldsPresent)),
        directCombatStatObservations: stableValue(teammate.directCombatStatObservations),
        exchangeStatBreakdownObservations: stableValue(teammate.exchangeStatBreakdownObservations),
        statusObservations: stableValue(teammate.statusObservations),
        mechanicStateObservations: stableValue(teammate.mechanicStateObservations),
        resourceTransitionObservations: stableValue(teammate.resourceTransitionObservations),
        effectMemberObservations: stableValue(teammate.effectMemberObservations),
        engineRosterProjection: stableValue(teammate.engineRosterProjection),
        unobservedPrivateDimensions: stableValue(teammate.unobservedPrivateDimensions),
        actorSkillInventory: stableValue(teammate.actorSkillInventory)
      }));
      const opponentObservations = arrayMap(opponents, (opponent, opponentIndex) => {
        const alternative = selected[opponentIndex];
        return {
          unitRef: opponent.ref,
          side: opponent.side,
          slot: opponent.slot,
          publicState: stableValue(opponent.publicState),
          currentPrivateProfile: stableValue(opponent.currentPrivateProfile),
          directCombatStatFieldsPresent: arraySort(arraySlice(opponent.directCombatStatFieldsPresent)),
          directCombatStatObservations: stableValue(opponent.directCombatStatObservations),
          exchangeStatBreakdownObservations: stableValue(opponent.exchangeStatBreakdownObservations),
          statusObservations: stableValue(opponent.statusObservations),
          mechanicStateObservations: stableValue(opponent.mechanicStateObservations),
          resourceTransitionObservations: stableValue(opponent.resourceTransitionObservations),
          effectMemberObservations: stableValue(opponent.effectMemberObservations),
          engineRosterProjection: stableValue(opponent.engineRosterProjection),
          unobservedPrivateDimensions: stableValue(opponent.unobservedPrivateDimensions),
          actorSkillInventory: stableValue(opponent.actorSkillInventory),
          selectedAlternative: stableValue({
            id: alternative.id,
            kind: alternative.kind,
            evidenceClass: alternative.evidenceClass,
            assumption: alternative.assumption,
            profileValues: alternative.profileValues,
            missingEngineFields: alternative.missingEngineFields,
            profileComplete: alternative.profileComplete,
            engineRosterReady: alternative.engineRosterReady,
            engineRosterProjection: alternative.engineRosterProjection || null,
            simulatable: alternative.simulatable,
            selectionBasis: alternative.selectionBasis || null,
            sourceEventChronologyAuthenticated: alternative.sourceEventChronologyAuthenticated === true,
            decisionEligible: alternative.decisionEligible === true,
            compositeAcrossExchanges: alternative.compositeAcrossExchanges === true,
            selectedLogIds: alternative.selectedLogIds || [],
            exchangeFieldEvidence: alternative.exchangeFieldEvidence || null,
            evidenceRefs: alternative.evidenceRefs
          })
        };
      });
      const worldState = {
        matchId: worldContext.matchId,
        decisionCursor: worldContext.decisionCursor,
        decisionCursorKnownness: worldContext.decisionCursorKnownness,
        controlledActorId: worldContext.controlledActorId,
        controlledActorObservation,
        controlledActorProfile,
        controlledActorSkillInventory,
        rosterShape: { ...worldContext.rosterShape },
        engineRosterProjection: {
          schema: R173_ENGINE_ROSTER_SCHEMA,
          rosterShape: { ...worldContext.rosterShape },
          actors: arrayMap(actorStates, row => row.engineRosterProjection),
          allActorsReady: arrayEvery(actorStates, row => row.engineRosterProjection.engineRosterReady),
          supportedNativeShape: worldContext.rosterShape.supportedNativeShape,
          engineRosterReady: worldContext.rosterShape.supportedNativeShape
            && arrayEvery(actorStates, row => row.engineRosterProjection.engineRosterReady),
          scenarioDecisionReady: false,
          scenarioBlockers: arraySlice(R173_SCENARIO_BLOCKERS)
        },
        teammates: teammateObservations,
        opponents: opponentObservations,
        alternatives,
        actorProfiles,
        assumptions
      };
      const worldStateSha256 = sha256(worldState);
      const knownnessSha256 = sha256(knownnessMap);
      // evidenceClass describes the observed response context. Unknown private
      // values remain explicitly unknown in the knownness map and latent alternatives.
      const evidenceClass = assumptions.length > 0
        || arraySome(selected, alternative => alternative.evidenceClass === 'simulator_assumption'
          || alternative.evidenceClass === 'unknown'
          || alternative.kind === 'unknown_current_profile'
          || (Array.isArray(alternative.missingEngineFields) && alternative.missingEngineFields.length > 0))
        ? 'simulator_assumption' : 'observed_context';
      const worldId = 'opponent-world:' + sha256({
        worldStateSha256,
        knownnessSha256,
        evidenceRef: worldContext.evidenceRef,
        evidenceSha256: worldContext.sourceEvidenceSha256,
        beliefProviderIdentity: worldContext.provider,
        decisionPointIdentity: worldContext.decisionPointIdentity
      }).slice(0, 20);
      const worldIdentity = {
        worldId,
        worldStateSha256,
        evidenceClass,
        evidenceRef: worldContext.evidenceRef,
        evidenceSha256: worldContext.sourceEvidenceSha256,
        beliefProviderIdentity: { ...worldContext.provider },
        knownnessSha256
      };
      arrayPush(worlds, {
        id: worldId,
        worldIdentity,
        worldState,
        worldStateSha256,
        knownnessMap,
        knownnessSha256,
        decisionPointIdentity: null,
        provider: { ...worldContext.provider },
        matchId: worldContext.matchId,
        decisionCursor: { ...worldContext.decisionCursor },
        decisionCursorKnownness: { ...worldContext.decisionCursorKnownness },
        decisionCursorSha256: worldContext.decisionCursorSha256,
        controlledActorRef: worldContext.controlledActorRef,
        controlledActorId: worldContext.controlledActorId,
        controlledActorProfileEvidenceRevision: worldContext.controlledActorProfileEvidenceRevision,
        controlledActorProfile,
        controlledActorSkillInventory,
        sourceEvidenceSha256: worldContext.sourceEvidenceSha256,
        evidenceRef: worldContext.evidenceRef,
        alternatives,
        actorProfiles,
        assumptions,
        evidenceRefs: arraySort(uniqueValuesIndexed(evidenceRefs)),
        rosterShape: { ...worldContext.rosterShape },
        profileComplete: controlledActorProfile.missingEngineFields.length === 0
          && arrayEvery(teammates, teammate => teammate.currentPrivateProfile.missingEngineFields.length === 0)
          && arrayEvery(selected, (alternative, index) =>
            alternative.profileComplete && opponents[index].currentPrivateProfile.missingEngineFields.length === 0),
        engineRosterReady: worldContext.rosterShape.supportedNativeShape
          && arrayEvery(actorStates, row => row.engineRosterProjection.engineRosterReady),
        scenarioDecisionReady: false,
        simulatable,
        probability: null,
        probabilityStatus: 'uncalibrated_not_assigned'
      });
    }

  function visit(index) {
    if (index === opponents.length) {
      emitSelectedWorld();
      return;
    }
    const latentAlternatives = opponents[index].latentAlternatives || [];
    for (let alternativeIndex = 0; alternativeIndex < latentAlternatives.length; alternativeIndex += 1) {
      arrayPush(selected, latentAlternatives[alternativeIndex]);
      visit(index + 1);
      arrayPop(selected);
    }
  }
  let factorCoverage = [];
  if (useFactorizedDesign) {
    // Baseline first, then one changed actor factor per emitted world. Keep
    // this indexed so the lazy browser path does not consume page iterators.
    for (let opponentIndex = 0; opponentIndex < factorPlan.length; opponentIndex += 1) {
      arrayPush(selected, factorPlan[opponentIndex].baseline);
    }
    emitSelectedWorld();
    for (let opponentIndex = 0; opponentIndex < factorPlan.length; opponentIndex += 1) {
      const factor = factorPlan[opponentIndex];
      for (let alternativeIndex = 1; alternativeIndex < factor.alternatives.length; alternativeIndex += 1) {
        selected[opponentIndex] = factor.alternatives[alternativeIndex];
        emitSelectedWorld();
        selected[opponentIndex] = factor.baseline;
      }
    }
    factorCoverage = arrayMap(factorPlan, factor => ({
      unitRef: factor.unitRef,
      baselineAlternativeId: factor.baseline.id,
      alternativeCount: factor.alternatives.length,
      coveredAlternativeIds: arrayMap(factor.alternatives, alternative => alternative.id),
      omittedAlternativeIds: []
    }));
  } else {
    visit(0);
  }

  const omittedCount = theoreticalCount > worlds.length
    ? theoreticalCount - worlds.length : 0;
  return {
    theoreticalCount,
    worlds,
    complete: worlds.length === theoreticalCount,
    status: useFactorizedDesign ? 'factorized_single_factor' : 'complete_enumeration',
    design: useFactorizedDesign ? 'one_factor_at_a_time' : 'cartesian_exhaustive',
    singleFactorRequiredCount,
    singleFactorWorldCount: useFactorizedDesign ? Math.max(0, worlds.length - 1) : 0,
    factorCount: opponents.length,
    factorCoverage,
    omittedInteractionCount: useFactorizedDesign ? omittedCount : 0,
    interactionCoverage: useFactorizedDesign ? 'not_enumerated' : 'complete',
    omittedCount,
    omittedCountSaturated: theoreticalCountSaturated
  };
}

function buildOpponentRuntimeStateBelief({
  matchId,
  decisionCursor,
  currentViewerBinding,
  observationBatch,
  decisionPointIdentity = null,
  eventCursorBindings = null,
  providerSourceSha256,
  maxWorlds = 256
} = {}) {
  if (!(typeof matchId === 'string' || (typeof matchId === 'number' && Number.isSafeInteger(matchId)))
      || String(matchId).trim() === '' || Number(matchId) < 1) {
    throw new TypeError('matchId must be a positive same-match identity');
  }
  requireDigest(providerSourceSha256, 'providerSourceSha256');
  if (!Number.isSafeInteger(maxWorlds) || maxWorlds < 1 || maxWorlds > 256) {
    throw new RangeError('maxWorlds must be an integer in [1,256]');
  }
  const issuedObservationBatch =
    LiveCombatStatObservationR246.readIssuedObservationR246Batch(observationBatch);
  if (!issuedObservationBatch) {
    throw new TypeError('observationBatch must be an immutable producer-issued R246 snapshot');
  }
  observationBatch = issuedObservationBatch;
  const batchCursor = validateObservationBatch(observationBatch, matchId);
  const callerAssertedDecisionCursor = normalizeDecisionCursor(decisionCursor, observationBatch.turnNo);
  const observedDecisionCursor = {
    turnNo: observationBatch.turnNo,
    actionIndex: null,
    eventOrder: null
  };
  const decisionCursorKnownness = {
    turnNo: 'observed_same_response_turn',
    actionIndex: 'not_exposed_by_current_source_contract',
    eventOrder: 'not_exposed_by_current_source_contract'
  };
  const decisionCursorSha256 = sha256({
    decisionCursor: observedDecisionCursor,
    decisionCursorKnownness
  });
  if (eventCursorBindings !== null) {
    throw new TypeError('caller-supplied per-event cursor bindings are not trusted; no source-authenticated event cursor producer exists');
  }

  if (!isRecord(currentViewerBinding)) {
    throw new TypeError('currentViewerBinding must be an object carrying the R244 normalized-state capability');
  }
  const normalizedStateRead = ownField(currentViewerBinding, 'r244NormalizedState');
  if (normalizedStateRead.present && normalizedStateRead.status !== 'present') {
    throw new TypeError('currentViewerBinding.r244NormalizedState must be an own data value when supplied');
  }
  const r244NormalizedState = normalizedStateRead.present ? normalizedStateRead.value : null;
  const trustedCurrentViewerBinding =
    gameClientState.readNormalizedR244CurrentViewerBinding(r244NormalizedState);
  const currentViewerBindingVerified = isRecord(trustedCurrentViewerBinding);
  let viewerKey;
  let viewerSide;
  let expectedNativeActorId = null;
  let normalizedCallerDecisionPointIdentity = null;
  let normalizedViewerBinding;
  if (currentViewerBindingVerified) {
    // The current-viewer capability and R246 observation batch must share the
    // exact raw response identity even when optional me.skills/effect sidecars
    // were deliberately not supplied. Watermark equality alone is insufficient.
    if (!LiveCombatStatObservationR246.readIssuedObservationR246Batch(
      observationBatch, r244NormalizedState)) {
      throw new TypeError('R244 current-viewer binding and producer-issued R246 snapshot must originate from the exact same source response object');
    }
    if (String(matchId) !== String(trustedCurrentViewerBinding.matchId)
        || trustedCurrentViewerBinding.turnNo !== observationBatch.turnNo
        || trustedCurrentViewerBinding.lastLogId !== batchCursor.lastLogId
        || typeof trustedCurrentViewerBinding.unitKey !== 'string'
        || !trustedCurrentViewerBinding.unitKey.trim()
        || !arrayIncludes(['ally', 'enemy'], trustedCurrentViewerBinding.side)
        || typeof trustedCurrentViewerBinding.actorId !== 'string'
        || !trustedCurrentViewerBinding.actorId.trim()) {
      throw new TypeError('normalizer-owned R244 current-viewer capability must match the R246 match, turn, cursor and actor');
    }
    const callerBindingFields = ['source', 'currentViewerTurnVerified', 'unitKey', 'side'];
    for (let fieldIndex = 0; fieldIndex < callerBindingFields.length; fieldIndex += 1) {
      const field = callerBindingFields[fieldIndex];
      const read = ownField(currentViewerBinding, field);
      if (!read.present || read.status !== 'present'
          || read.value !== trustedCurrentViewerBinding[field]) {
        throw new TypeError('caller currentViewerBinding.' + field + ' must match its normalizer-owned R244 value');
      }
    }
    const callerActorId = ownField(currentViewerBinding, 'actorId');
    if (callerActorId.present
        && (callerActorId.status !== 'present'
          || callerActorId.value !== trustedCurrentViewerBinding.actorId)) {
      throw new TypeError('caller currentViewerBinding.actorId must match its normalizer-owned R244 value');
    }
    viewerKey = trustedCurrentViewerBinding.unitKey;
    viewerSide = trustedCurrentViewerBinding.side;
    expectedNativeActorId = trustedCurrentViewerBinding.actorId;
    normalizedViewerBinding = {
      source: trustedCurrentViewerBinding.source,
      currentViewerTurnVerified: true,
      unitKey: viewerKey,
      side: viewerSide,
      actorId: expectedNativeActorId
    };
    normalizedCallerDecisionPointIdentity = validateDecisionPointIdentity(
      decisionPointIdentity, normalizedViewerBinding, callerAssertedDecisionCursor);
  } else {
    // A caller may provide a perspective hint for diagnostic roster display,
    // but without the normalizer-owned R244 capability it is not an
    // authenticated current-viewer identity. Do not consume any private
    // inventory/effect sidecars, mint an Engine actor ID or admit a decision
    // point. This preserves the explicit unavailable state for unbound input.
    if (normalizedStateRead.present) {
      throw new TypeError('supplied r244NormalizedState is not a normalizer-owned current-viewer capability');
    }
    const callerUnitKey = ownField(currentViewerBinding, 'unitKey');
    const callerSide = ownField(currentViewerBinding, 'side');
    if (!callerUnitKey.present || callerUnitKey.status !== 'present'
        || typeof callerUnitKey.value !== 'string' || !callerUnitKey.value.trim()
        || !callerSide.present || callerSide.status !== 'present'
        || !arrayIncludes(['ally', 'enemy'], callerSide.value)) {
      throw new TypeError('unbound currentViewerBinding requires a caller-asserted unitKey and side for diagnostic perspective only');
    }
    viewerKey = callerUnitKey.value;
    viewerSide = callerSide.value;
    normalizedViewerBinding = {
      source: 'caller_asserted_context_only',
      currentViewerTurnVerified: false,
      unitKey: viewerKey,
      side: viewerSide,
      actorId: null
    };
    normalizedCallerDecisionPointIdentity = null;
  }

  const rosterByKey = new Map();
  const refs = new Set();
  const rosterUnits = arrayMap(observationBatch.rosterState, (unit, index) => {
    const identity = unitStructuralIdentity(unit, observationBatch, matchId);
    if (rosterByKey.has(identity.side + '|' + identity.unitKey) || refs.has(identity.ref)) {
      throw new TypeError('R246 roster must have unique side/unitKey and structural slot identities');
    }
    rosterByKey.set(identity.side + '|' + identity.unitKey, { unit, identity });
    refs.add(identity.ref);
    return { unit, identity };
  });
  const viewer = rosterByKey.get(viewerSide + '|' + viewerKey);
  if (!viewer || viewer.identity.side !== viewerSide) {
    throw new TypeError('currentViewerBinding must resolve to an actor in the same-response roster');
  }
  const perspectiveRef = viewer.identity.ref;
  if (currentViewerBindingVerified) {
    const expectedActorId = 'game-client:' + viewerSide + ':'
      + encodeURIComponent(viewer.identity.slot);
    if (trustedCurrentViewerBinding.actorId !== expectedActorId) {
      throw new TypeError('normalizer-owned R244 actorId must match the R246 roster slot');
    }
  }
  const actorSkillInventoryObservation = currentViewerBindingVerified
    ? gameClientState.readNormalizedR244SkillInventoryObservation(r244NormalizedState) : null;
  const effectMemberObservationSnapshot = currentViewerBindingVerified
    ? gameClientState.readNormalizedR244EffectMemberObservations(r244NormalizedState) : null;
  const responseEventSequence = LiveCombatStatObservationR246.projectResponseEventSequenceR246(
    observationBatch, currentViewerBindingVerified ? r244NormalizedState : null);
  if (!isRecord(responseEventSequence)
      || responseEventSequence.schema !== 'veyra.live_response_event_sequence.r246.v1'
      || responseEventSequence.source !== SOURCE
      || responseEventSequence.sourcePath !== 'new_logs'
      || !isRecord(responseEventSequence.sourceResponse)
      || String(responseEventSequence.sourceResponse.matchId) !== String(matchId)
      || responseEventSequence.sourceResponse.turnNo !== observationBatch.turnNo
      || responseEventSequence.sourceResponse.lastLogId !== observationBatch.lastLogId
      || responseEventSequence.sourceResponse.identityKnownness !== (currentViewerBindingVerified
        ? 'same_exact_response_as_r244_snapshot' : 'r246_issued_response_batch')
      || !isRecord(responseEventSequence.ordering)
      || responseEventSequence.ordering.ordinalSource !== 'new_logs_array_position'
      || responseEventSequence.ordering.semantics
        !== 'observed_response_array_order_only_not_gameplay_chronology'
      || responseEventSequence.ordering.actionChronologyAuthenticated !== false
      || !isRecord(responseEventSequence.readiness)
      || responseEventSequence.readiness.decisionPointReady !== false
      || responseEventSequence.readiness.wprReady !== false
      || responseEventSequence.readiness.likelihoodsAssigned !== false
      || responseEventSequence.decisionCursor?.actionIndex !== null
      || responseEventSequence.decisionCursor?.eventOrder !== null
      || !Array.isArray(responseEventSequence.events)
      || responseEventSequence.events.length !== observationBatch.logRows.length) {
    throw new TypeError('R246 response event sequence must remain bound to this exact response and non-chronological readiness contract');
  }
  const responseEventsByLogId = new Map();
  for (let eventIndex = 0; eventIndex < responseEventSequence.events.length; eventIndex += 1) {
    const responseEvent = responseEventSequence.events[eventIndex];
    const sourceLog = observationBatch.logRows[eventIndex];
    const expectedEventRef = responseEvent && Number.isSafeInteger(responseEvent.logId)
      ? 'live-response:' + String(matchId) + ':log:' + String(responseEvent.logId) : null;
    if (!isRecord(responseEvent) || !isRecord(sourceLog)
        || !Number.isSafeInteger(responseEvent.logId)
        || responseEvent.logId !== sourceLog.logId
        || responseEvent.responseOrdinal !== eventIndex
        || responseEvent.eventRef !== expectedEventRef
        || responseEvent.temporalScope !== 'this_source_response_only'
        || responseEvent.actionIndex !== null
        || responseEvent.eventOrder !== null
        || responseEvent.decisionEligible !== false
        || responseEventsByLogId.has(responseEvent.logId)) {
      throw new TypeError('R246 response event sequence must preserve unique response array ordinals and source log identity');
    }
    responseEventsByLogId.set(responseEvent.logId, responseEvent);
  }
  const responseEventSequenceSha256 = sha256(responseEventSequence);
  const actorSkillInventory = normalizeCurrentActorSkillInventory(
    actorSkillInventoryObservation,
    {
      matchId,
      turnNo: observationBatch.turnNo,
      lastLogId: observationBatch.lastLogId,
      actorUnitKey: viewerKey,
      actorSide: viewerSide
    });
  const controlledActor = buildActorRuntimeState({
    unit: viewer.unit,
    identity: viewer.identity,
    actorRole: currentViewerBindingVerified ? 'controlled_actor' : 'unbound_perspective_hint',
    matchId,
    observationBatch,
    batchCursor,
    rosterByKey,
    responseEventsByLogId,
    effectMemberObservationSnapshot,
    actorSkillInventory
  });
  controlledActor.currentViewerBindingVerified = currentViewerBindingVerified;
  const teammates = arrayMap(arraySort(arrayFilter(rosterUnits, row => row.identity.side === viewerSide && row.identity.ref !== viewer.identity.ref), (a, b) => a.identity.slot.localeCompare(b.identity.slot)), ({ unit, identity }) => buildActorRuntimeState({
      unit,
      identity,
      actorRole: 'teammate',
      matchId,
      observationBatch,
      batchCursor,
      rosterByKey,
      responseEventsByLogId,
      effectMemberObservationSnapshot
    }));
  const opponents = arrayMap(arraySort(arrayFilter(rosterUnits, row => row.identity.side !== viewerSide), (a, b) => a.identity.slot.localeCompare(b.identity.slot)), ({ unit, identity }) => buildActorRuntimeState({
      unit,
      identity,
      actorRole: 'opponent',
      matchId,
      observationBatch,
      batchCursor,
      rosterByKey,
      responseEventsByLogId,
      effectMemberObservationSnapshot
    }));

  const providerIdentity = {
    id: PROVIDER_ID,
    version: PROVIDER_VERSION,
    configSha256: sha256(CONFIG_DESCRIPTOR),
    sourceSha256: requireDigest(providerSourceSha256, 'providerSourceSha256')
  };
  const runtimeStateByRef = new Map();
  runtimeStateByRef.set(controlledActor.ref, controlledActor);
  for (let teammateIndex = 0; teammateIndex < teammates.length; teammateIndex += 1) {
    const teammate = teammates[teammateIndex];
    runtimeStateByRef.set(teammate.ref, teammate);
  }
  for (let opponentIndex = 0; opponentIndex < opponents.length; opponentIndex += 1) {
    const opponent = opponents[opponentIndex];
    runtimeStateByRef.set(opponent.ref, opponent);
  }
  const evidenceProjection = {
    source: SOURCE,
    matchId: String(matchId),
    turnNo: observationBatch.turnNo,
    decisionCursor: observedDecisionCursor,
    decisionCursorKnownness,
    responseCursor: batchCursor,
    responseEventSequence,
    responseEventSequenceSha256,
    controlledActor: currentViewerBindingVerified ? {
      ref: controlledActor.ref,
      actorId: expectedNativeActorId,
      currentViewerBindingVerified,
      profileEvidenceRevision: controlledActor.currentPrivateProfile.profileEvidenceRevision,
      directCombatStatObservations: controlledActor.directCombatStatObservations,
      statusObservations: controlledActor.statusObservations,
      mechanicStateObservations: controlledActor.mechanicStateObservations,
      effectMemberObservations: controlledActor.effectMemberObservations,
      resourceTransitionEvidenceRevision: controlledActor.resourceTransitionEvidenceRevision,
      resourceTransitionObservations: controlledActor.resourceTransitionObservations,
      engineRosterProjection: controlledActor.engineRosterProjection,
      actorSkillInventoryRevision: actorSkillInventory.inventoryRevision,
      actorSkillInventoryStatus: actorSkillInventory.status,
      actorSkillInventoryEvidenceRef: actorSkillInventory.evidenceRef || null,
      exchangeObservations: arrayMap(controlledActor.exchangeObservations, row => ({
        logId: row.logId,
        eventRef: row.eventRef,
        responseOrdinal: row.responseOrdinal,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      })),
      historicalEventObservations: arrayMap(controlledActor.historicalEventObservations, row => ({
        logId: row.logId, eventRef: row.eventRef, responseOrdinal: row.responseOrdinal,
        kind: row.kind, eventKind: row.eventKind,
        participantRole: row.participantRole, temporalScope: row.temporalScope,
        evidenceSha256: row.evidenceSha256
      }))
    } : null,
    callerAssertedPerspectiveHint: currentViewerBindingVerified ? null : {
      ref: controlledActor.ref,
      side: viewerSide,
      slot: controlledActor.slot,
      actorRole: 'unbound_perspective_hint',
      actorId: null,
      bindingVerified: false
    },
    rosterState: arrayMap(rosterUnits, ({ unit, identity }) => {
      const publicState = projectCurrentPublicState(unit);
      return {
        ref: identity.ref,
        side: identity.side,
        slot: identity.slot,
        fields: arrayMap(PUBLIC_FIELDS, spec => ({
          name: spec.name,
          value: publicState[spec.name].value,
          knownness: publicState[spec.name].knownness,
          evidenceClass: publicState[spec.name].evidenceClass,
          temporalScope: publicState[spec.name].temporalScope,
          sourcePath: publicState[spec.name].sourcePath
        })),
        statusObservations: normalizeCurrentStatusObservations(unit, identity, matchId, observationBatch),
        mechanicStateObservations: normalizeCurrentMechanicStateObservations(
          unit, identity, matchId, observationBatch),
        effectMemberObservations: normalizeCurrentEffectMemberObservations(
          effectMemberObservationSnapshot, identity, matchId, observationBatch),
        resourceTransitionEvidenceRevision: runtimeStateByRef.get(identity.ref)?.resourceTransitionEvidenceRevision || null,
        resourceTransitionObservations: runtimeStateByRef.get(identity.ref)?.resourceTransitionObservations || []
      };
    }),
    teammates: currentViewerBindingVerified ? arrayMap(teammates, unit => ({
      ref: unit.ref,
      profileEvidenceRevision: unit.currentPrivateProfile.profileEvidenceRevision,
      directCombatStatObservations: unit.directCombatStatObservations,
      statusObservations: unit.statusObservations,
      mechanicStateObservations: unit.mechanicStateObservations,
      resourceTransitionEvidenceRevision: unit.resourceTransitionEvidenceRevision,
      resourceTransitionObservations: unit.resourceTransitionObservations,
      effectMemberObservations: unit.effectMemberObservations,
      engineRosterProjection: unit.engineRosterProjection,
      exchangeObservations: arrayMap(unit.exchangeObservations, row => ({
        logId: row.logId,
        eventRef: row.eventRef,
        responseOrdinal: row.responseOrdinal,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      })),
      historicalEventObservations: arrayMap(unit.historicalEventObservations, row => ({
        logId: row.logId, eventRef: row.eventRef, responseOrdinal: row.responseOrdinal,
        kind: row.kind, eventKind: row.eventKind,
        participantRole: row.participantRole, temporalScope: row.temporalScope,
        evidenceSha256: row.evidenceSha256
      }))
    })) : [],
    opponents: currentViewerBindingVerified ? arrayMap(opponents, unit => ({
      ref: unit.ref,
      profileEvidenceRevision: unit.currentPrivateProfile.profileEvidenceRevision,
      directCombatStatObservations: unit.directCombatStatObservations,
      statusObservations: unit.statusObservations,
      mechanicStateObservations: unit.mechanicStateObservations,
      resourceTransitionEvidenceRevision: unit.resourceTransitionEvidenceRevision,
      resourceTransitionObservations: unit.resourceTransitionObservations,
      effectMemberObservations: unit.effectMemberObservations,
      engineRosterProjection: unit.engineRosterProjection,
      exchangeObservations: arrayMap(unit.exchangeObservations, row => ({
        logId: row.logId,
        eventRef: row.eventRef,
        responseOrdinal: row.responseOrdinal,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      })),
      historicalEventObservations: arrayMap(unit.historicalEventObservations, row => ({
        logId: row.logId, eventRef: row.eventRef, responseOrdinal: row.responseOrdinal,
        kind: row.kind, eventKind: row.eventKind,
        participantRole: row.participantRole, temporalScope: row.temporalScope,
        evidenceSha256: row.evidenceSha256
      }))
    })) : [],
    decisionTimeExchangeEligibility: 'disabled_without_source_authenticated_event_cursor_producer'
  };
  const evidenceSha256 = sha256(evidenceProjection);
  const rosterShape = {
    actorCount: rosterUnits.length,
    allyCount: arrayFilter(rosterUnits, row => row.identity.side === 'ally').length,
    enemyCount: arrayFilter(rosterUnits, row => row.identity.side === 'enemy').length
  };
  rosterShape.supportedNativeShape = (rosterShape.actorCount === 2
    && rosterShape.allyCount === 1 && rosterShape.enemyCount === 1)
    || (rosterShape.actorCount === 10
      && rosterShape.allyCount === 5 && rosterShape.enemyCount === 5);
  const worldCoverage = currentViewerBindingVerified
    ? productAlternatives(opponents, maxWorlds, {
    provider: providerIdentity,
    matchId: String(matchId),
    decisionCursor: observedDecisionCursor,
    decisionCursorKnownness,
    decisionCursorSha256,
    responseEventSequenceSha256,
    decisionPointIdentity: null,
    evidenceRef: 'live-response:' + String(matchId) + ':logs:'
      + (batchCursor.sinceLogId == null ? 'unassessed' : batchCursor.sinceLogId)
      + '-' + batchCursor.lastLogId,
    controlledActorRef: controlledActor.ref,
    controlledActorId: expectedNativeActorId,
    controlledActorRuntimeState: controlledActor,
    controlledActorTeammates: teammates,
    rosterShape,
    controlledActorSide: controlledActor.side,
    controlledActorSlot: controlledActor.slot,
    controlledActorPublicState: controlledActor.publicState,
    controlledActorDirectCombatStatFieldsPresent: controlledActor.directCombatStatFieldsPresent,
    controlledActorDirectCombatStatObservations: controlledActor.directCombatStatObservations,
    controlledActorStatusObservations: controlledActor.statusObservations,
    controlledActorMechanicStateObservations: controlledActor.mechanicStateObservations,
    controlledActorEngineRosterProjection: controlledActor.engineRosterProjection,
    controlledActorUnobservedPrivateDimensions: controlledActor.unobservedPrivateDimensions,
    controlledActorProfileEvidenceRevision: controlledActor.currentPrivateProfile.profileEvidenceRevision,
    controlledActorProfile: {
      unitRef: controlledActor.ref,
      status: controlledActor.currentPrivateProfile.status,
      profileValues: controlledActor.currentPrivateProfile.profileValues,
      channels: controlledActor.currentPrivateProfile.channels,
      missingEngineFields: controlledActor.currentPrivateProfile.missingEngineFields,
      loadoutRevision: controlledActor.currentPrivateProfile.loadoutRevision,
      profileEvidenceRevision: controlledActor.currentPrivateProfile.profileEvidenceRevision,
      profileEvidenceRevisionMeaning: controlledActor.currentPrivateProfile.profileEvidenceRevisionMeaning
    },
    controlledActorSkillInventory: actorSkillInventory,
    sourceEvidenceSha256: evidenceSha256
  })
    : {
      worlds: [],
      complete: false,
      theoreticalCount: 0,
      omittedCount: 0,
      status: 'unbound_current_viewer_context'
    };
  const allBeliefActors = arrayConcat([controlledActor], teammates, opponents);
  const beliefEvidenceValues = [];
  for (let actorIndex = 0; actorIndex < allBeliefActors.length; actorIndex += 1) {
    const actorEvidenceRefs = allBeliefActors[actorIndex].evidenceRefs || [];
    for (let evidenceIndex = 0; evidenceIndex < actorEvidenceRefs.length; evidenceIndex += 1) {
      arrayPush(beliefEvidenceValues, actorEvidenceRefs[evidenceIndex]);
    }
  }
  if (actorSkillInventory.evidenceRef) arrayPush(beliefEvidenceValues, actorSkillInventory.evidenceRef);
  const evidenceRefs = arraySort(uniqueValuesIndexed(beliefEvidenceValues));
  const historicalEventEvidenceRefs = [];
  for (let actorIndex = 0; actorIndex < allBeliefActors.length; actorIndex += 1) {
    const eventRows = allBeliefActors[actorIndex].historicalEventObservations || [];
    for (let eventIndex = 0; eventIndex < eventRows.length; eventIndex += 1) {
      arrayPush(historicalEventEvidenceRefs, eventRows[eventIndex].evidenceRef);
    }
  }
  const observedHistoricalEventCount = uniqueValuesIndexed(historicalEventEvidenceRefs).length;

  const belief = {
    schema: BELIEF_SCHEMA,
    provider: { ...providerIdentity },
    matchId: String(matchId),
    perspective: {
      actorRef: currentViewerBindingVerified ? perspectiveRef : null,
      actorId: expectedNativeActorId,
      side: currentViewerBindingVerified ? viewerSide : null,
      binding: currentViewerBindingVerified
        ? 'r244_same_response_turn_owner_and_r244_native_engine_slot_mapping'
        : 'unverified_caller_asserted_context_only',
      bindingVerified: currentViewerBindingVerified,
      decisionEligible: currentViewerBindingVerified
    },
    controlledActor: currentViewerBindingVerified ? controlledActor : null,
    callerAssertedPerspectiveHint: currentViewerBindingVerified ? null : {
      ref: controlledActor.ref,
      side: viewerSide,
      slot: controlledActor.slot,
      actorRole: 'unbound_perspective_hint',
      actorId: null,
      bindingVerified: false
    },
    decisionCursor: observedDecisionCursor,
    decisionCursorKnownness,
    decisionCursorSha256,
    responseEventSequence,
    responseEventSequenceSha256,
    decisionPointIdentity: null,
    decisionPointReady: false,
    decisionPointReadinessReason: 'source_authenticated_exclusive_decision_cursor_producer_unavailable',
    callerAssertedDecisionContext: !currentViewerBindingVerified
      ? {
        status: 'unbound_current_viewer_context',
        knownness: 'current_viewer_identity_not_source_authenticated',
        decisionCursor: callerAssertedDecisionCursor,
        decisionPointIdentity: null
      }
      : normalizedCallerDecisionPointIdentity === null
        ? {
          status: 'not_supplied',
          knownness: 'unknown',
          decisionCursor: callerAssertedDecisionCursor,
          decisionPointIdentity: null
        }
        : {
          status: 'unverified_caller_asserted',
          knownness: 'caller_asserted_not_source_authenticated',
          decisionCursor: callerAssertedDecisionCursor,
          decisionPointIdentity: normalizedCallerDecisionPointIdentity
        },
    sourceEvidence: {
      source: SOURCE,
      responseRef: 'live-response:' + String(matchId) + ':logs:'
        + (batchCursor.sinceLogId == null ? 'unassessed' : batchCursor.sinceLogId)
        + '-' + batchCursor.lastLogId,
      responseCursor: batchCursor,
      responseEventSequenceSha256,
      responseEventSequenceOrdering: responseEventSequence.ordering,
      evidenceClass: 'observed_context',
      sha256: evidenceSha256,
      evidenceRefs
    },
    coverage: {
      currentViewerBindingVerified,
      teammateCount: currentViewerBindingVerified ? teammates.length : 0,
      opponentCount: currentViewerBindingVerified ? opponents.length : 0,
      supportedNativeRosterShape: rosterShape.supportedNativeShape,
      responseBatchContiguous: batchCursor.contiguous,
      responseBatchStatus: batchCursor.status,
      responseEventCount: responseEventSequence.coverage.eventCount,
      responseEventActorRosterBoundCount: responseEventSequence.coverage.actorRosterBoundCount,
      responseEventTargetRosterBoundCount: responseEventSequence.coverage.targetRosterBoundCount,
      responseEventActorIdentityUnresolvedCount: responseEventSequence.coverage.actorIdentityUnresolvedCount,
      responseEventTargetIdentityUnresolvedCount: responseEventSequence.coverage.targetIdentityUnresolvedCount,
      responseEventArrayOrderingIsGameplayChronology: false,
      observedExchangeCount: arrayReduce(allBeliefActors, (sum, unit) => sum + unit.exchangeObservations.length, 0),
      decisionEligibleExchangeCount: arrayReduce(allBeliefActors, (sum, unit) => sum + unit.decisionTimeExchangeObservations.length, 0),
      opponentsWithExchangeStats: currentViewerBindingVerified
        ? arrayFilter(opponents, unit => unit.exchangeObservations.length > 0).length : 0,
      opponentsWithDecisionTimeExchangeStats: currentViewerBindingVerified
        ? arrayFilter(opponents, unit => unit.decisionTimeExchangeObservations.length > 0).length : 0,
      currentPrivateProfilesEstablished: currentViewerBindingVerified
        ? arrayFilter(allBeliefActors, unit => arraySome(Object.values(unit.currentPrivateProfile.channels), channel => channel.value !== null)).length : 0,
      privateProfileRevisionKnown: false,
      observedResourceTransitionCount: arrayReduce(allBeliefActors, (sum, unit) => sum + unit.resourceTransitionObservations.length, 0),
      observedHistoricalEventCount,
      observedCurrentMechanicStateCount: arrayReduce(allBeliefActors, (sum, unit) => sum + arrayFilter(unit.mechanicStateObservations, row =>
          row.evidenceClass === 'observed_context').length, 0),
      unobservedPrivateDimensionsPerOpponent: currentViewerBindingVerified ? PRIVATE_UNOBSERVED_DIMENSIONS.length : 0,
      worldCount: worldCoverage.worlds.length,
      theoreticalWorldCount: worldCoverage.theoreticalCount,
      worldsComplete: worldCoverage.complete,
      worldEnumerationStatus: worldCoverage.status,
      worldsOmitted: worldCoverage.omittedCount
    },
    teammates: currentViewerBindingVerified ? teammates : [],
    opponents: currentViewerBindingVerified ? opponents : [],
    worlds: worldCoverage.worlds,
    worldCoverage: {
      status: worldCoverage.status,
      design: worldCoverage.design,
      completeEnumeration: worldCoverage.complete,
      generatedCount: worldCoverage.worlds.length,
      theoreticalCount: worldCoverage.theoreticalCount,
      singleFactorRequiredCount: worldCoverage.singleFactorRequiredCount,
      singleFactorWorldCount: worldCoverage.singleFactorWorldCount,
      factorCount: worldCoverage.factorCount,
      factorCoverage: worldCoverage.factorCoverage,
      omittedInteractionCount: worldCoverage.omittedInteractionCount,
      interactionCoverage: worldCoverage.interactionCoverage,
      omittedCount: worldCoverage.omittedCount,
      omittedCountSaturated: worldCoverage.omittedCountSaturated,
      likelihoodsAssigned: false
    },
    authority: {
      currentViewerTurnIdentityAuthenticated: currentViewerBindingVerified,
      opponentPrivateInventoryFetched: false,
      teammatePrivateInventoryFetched: false,
      publicWprSchemaModified: false,
      liveActionPermissionChanged: false
    }
  };
  deepFreezeBeliefSnapshot(belief);
  ISSUED_BELIEFS.add(belief);
  return belief;
}

function projectOpponentRuntimeStateFeatures(belief) {
  if (!belief || typeof belief !== 'object' || !ISSUED_BELIEFS.has(belief)) {
    throw new TypeError('opponent runtime-state feature projection requires the exact builder-issued immutable belief snapshot');
  }
  if (!isRecord(belief) || belief.schema !== BELIEF_SCHEMA
      || !isRecord(belief.provider) || !isRecord(belief.decisionCursor)
      || !isRecord(belief.perspective)) {
    throw new TypeError('a versioned opponent runtime-state belief is required');
  }
  if (belief.perspective.bindingVerified !== true) {
    throw new TypeError('public opponent features require a normalizer-bound current-viewer perspective');
  }
  if (!isRecord(belief.controlledActor) || !Array.isArray(belief.teammates)
      || !Array.isArray(belief.opponents)) {
    throw new TypeError('a bound opponent runtime-state belief requires controlled actor, teammate and opponent rows');
  }
  const features = [];
  const historicalEventObservations = [];
  const resourceTransitionObservations = [];
  const actorRows = [
    { actor: belief.controlledActor, actorRole: 'controlled_actor' }
  ];
  for (let teammateIndex = 0; teammateIndex < belief.teammates.length; teammateIndex += 1) {
    arrayPush(actorRows, { actor: belief.teammates[teammateIndex], actorRole: 'teammate' });
  }
  for (let opponentIndex = 0; opponentIndex < belief.opponents.length; opponentIndex += 1) {
    arrayPush(actorRows, { actor: belief.opponents[opponentIndex], actorRole: 'opponent' });
  }
  for (let actorIndex = 0; actorIndex < actorRows.length; actorIndex += 1) {
    const actor = actorRows[actorIndex].actor;
    const actorRole = actorRows[actorIndex].actorRole;
    const actorHistoricalEvents = actor.historicalEventObservations || [];
    for (let eventIndex = 0; eventIndex < actorHistoricalEvents.length; eventIndex += 1) {
      historicalEventObservations[historicalEventObservations.length] = {
        ...actorHistoricalEvents[eventIndex],
        subjectActorRef: actor.ref,
        subjectActorRole: actorRole
      };
    }
    const actorResourceTransitions = actor.resourceTransitionObservations || [];
    for (let transitionIndex = 0; transitionIndex < actorResourceTransitions.length; transitionIndex += 1) {
      resourceTransitionObservations[resourceTransitionObservations.length] = {
        ...actorResourceTransitions[transitionIndex],
        subjectActorRef: actor.ref,
        subjectActorRole: actorRole
      };
    }
    const publicState = actor.publicState || {};
    const publicFields = Object.keys(publicState);
    for (let publicFieldIndex = 0; publicFieldIndex < publicFields.length; publicFieldIndex += 1) {
      const field = publicFields[publicFieldIndex];
      const item = publicState[field];
      arrayPush(features, {
        actorRef: actor.ref,
        actorRole,
        field: 'public.' + field,
        value: item.value,
        knownness: item.knownness,
        evidenceClass: item.evidenceClass,
        temporalScope: item.temporalScope,
        sourcePath: item.sourcePath
      });
    }
    const statRows = actor.directCombatStatObservations;
    if (!Array.isArray(statRows) || statRows.length !== DIRECT_COMBAT_STAT_FIELDS.length) {
      throw new TypeError('actor runtime feature projection requires the complete direct-stat observation contract');
    }
    const actorSide = actor.side;
    const actorSlot = actor.slot;
    if (!arrayIncludes(['ally', 'enemy'], actorSide)
        || typeof actorSlot !== 'string' || !actorSlot.trim()
        || actor.ref !== actorSide + ':' + actorSlot) {
      throw new TypeError('direct combat-stat features require the exact structural actor reference');
    }
    const responseCursor = belief.sourceEvidence?.responseCursor;
    const responseLastLogId = responseCursor?.lastLogId;
    if (!Number.isSafeInteger(responseLastLogId) || responseLastLogId < 0
        || !Number.isSafeInteger(belief.decisionCursor.turnNo)
        || belief.decisionCursor.turnNo < 0) {
      throw new TypeError('direct combat-stat features require exact same-response turn and log-watermark identity');
    }
    const directStatsByField = new Map();
    for (let statIndex = 0; statIndex < statRows.length; statIndex += 1) {
      const row = statRows[statIndex];
      if (!isRecord(row) || typeof row.field !== 'string'
          || !arrayIncludes(DIRECT_COMBAT_STAT_FIELDS, row.field)
          || directStatsByField.has(row.field)) {
        throw new TypeError('direct combat-stat observations must contain unique declared fields');
      }
      const expectedPath = 'teams.' + actorSide + '.players_by_num.' + actorSlot + '.' + row.field;
      if (row.matchId !== String(belief.matchId)
          || row.turnNo !== belief.decisionCursor.turnNo
          || row.observedAtLogId !== responseLastLogId
          || row.temporalScope !== 'current_same_response_roster'
          || row.sourcePath !== expectedPath
          || typeof row.knownness !== 'string'
          || typeof row.presenceKnownness !== 'string'
          || typeof row.sourceFieldState !== 'string'
          || !arrayIncludes(['observed_context', 'unknown'], row.evidenceClass)
          || !(row.value === null || (typeof row.value === 'number' && Number.isFinite(row.value)))) {
        throw new TypeError('direct combat-stat observation is not bound to the exact actor, match, response, turn and field');
      }
      directStatsByField.set(row.field, row);
    }
    if (directStatsByField.size !== DIRECT_COMBAT_STAT_FIELDS.length) {
      throw new TypeError('direct combat-stat observation set is incomplete');
    }
    for (let directFieldIndex = 0; directFieldIndex < DIRECT_COMBAT_STAT_FIELDS.length; directFieldIndex += 1) {
      const field = DIRECT_COMBAT_STAT_FIELDS[directFieldIndex];
      const row = directStatsByField.get(field);
      arrayPush(features, {
        actorRef: actor.ref,
        actorRole,
        field: 'observed_combat_stat.' + field,
        value: row.value,
        knownness: row.knownness,
        presenceKnownness: row.presenceKnownness,
        sourceFieldState: row.sourceFieldState,
        evidenceClass: row.evidenceClass,
        temporalScope: row.temporalScope,
        sourcePath: row.sourcePath,
        matchId: row.matchId,
        turnNo: row.turnNo,
        observedAtLogId: row.observedAtLogId,
        decisionEligible: false
      });
    }
    const currentStateContracts = [
      {
        prefix: 'current_status.',
        fields: CURRENT_STATUS_FIELDS,
        rows: actor.statusObservations,
        types: CURRENT_STATUS_VALUE_TYPES
      },
      {
        prefix: 'mechanic_state.',
        fields: CURRENT_MECHANIC_STATE_FIELDS,
        rows: actor.mechanicStateObservations,
        types: CURRENT_MECHANIC_STATE_VALUE_TYPES
      }
    ];
    for (let contractIndex = 0; contractIndex < currentStateContracts.length; contractIndex += 1) {
      const contract = currentStateContracts[contractIndex];
      if (!Array.isArray(contract.rows) || contract.rows.length !== contract.fields.length) {
        throw new TypeError('actor runtime features require the complete current-state observation contract');
      }
      const rowsByField = new Map();
      for (let rowIndex = 0; rowIndex < contract.rows.length; rowIndex += 1) {
        const row = contract.rows[rowIndex];
        if (!isRecord(row) || typeof row.field !== 'string'
            || !arrayIncludes(contract.fields, row.field) || rowsByField.has(row.field)) {
          throw new TypeError('current-state feature observations must contain unique declared fields');
        }
        const expectedPath = 'teams.' + actorSide + '.players_by_num.' + actorSlot + '.' + row.field;
        const valueType = contract.types[row.field];
        const observedNull = row.field === 'tauntSource'
          && row.knownness === 'observed_explicit_null' && row.value === null;
        const validValue = row.value === null
          ? observedNull || row.evidenceClass === 'unknown'
          : valueType === 'boolean' ? typeof row.value === 'boolean'
            : valueType === 'nonnegative_finite_number'
              ? typeof row.value === 'number' && Number.isFinite(row.value) && row.value >= 0
              : valueType === 'nullable_taunt_source'
                ? isCurrentTauntSource(row.value)
                : Number.isSafeInteger(row.value) && row.value >= 0
                  && (valueType !== 'taunt_turns' || row.value <= 2);
        if (row.matchId !== String(belief.matchId)
            || row.turnNo !== belief.decisionCursor.turnNo
            || row.observedAtLogId !== responseLastLogId
            || row.temporalScope !== 'current_same_response_roster'
            || row.sourcePath !== expectedPath
            || typeof row.knownness !== 'string'
            || typeof row.sourceFieldState !== 'string'
            || !arrayIncludes(['observed_context', 'unknown'], row.evidenceClass)
            || !validValue
            || (row.value !== null && row.evidenceClass !== 'observed_context')
            || (observedNull && row.evidenceClass !== 'observed_context')) {
          throw new TypeError('current-state feature observation is not bound to the exact actor, match, response, turn and field');
        }
        rowsByField.set(row.field, row);
      }
      if (rowsByField.size !== contract.fields.length) {
        throw new TypeError('current-state feature observation set is incomplete');
      }
      for (let fieldIndex = 0; fieldIndex < contract.fields.length; fieldIndex += 1) {
        const field = contract.fields[fieldIndex];
        const row = rowsByField.get(field);
        arrayPush(features, {
          actorRef: actor.ref,
          actorRole,
          field: contract.prefix + field,
          value: row.value,
          knownness: row.knownness,
          sourceFieldState: row.sourceFieldState,
          evidenceClass: row.evidenceClass,
          temporalScope: row.temporalScope,
          sourcePath: row.sourcePath,
          matchId: row.matchId,
          turnNo: row.turnNo,
          observedAtLogId: row.observedAtLogId,
          decisionEligible: false
        });
      }
    }
    if (actorRole === 'controlled_actor') {
      const inventory = actor.actorSkillInventory || {
        status: 'not_supplied_to_belief_provider',
        knownness: 'unknown',
        skills: []
      };
      arrayPush(features, {
        actorRef: actor.ref,
        actorRole,
        field: 'skill_inventory.status',
        value: inventory.status,
        knownness: inventory.knownness,
        evidenceClass: inventory.evidenceClass || 'unknown',
        temporalScope: inventory.temporalScope || 'current_same_response_actor_inventory',
        sourcePath: inventory.sourcePath || null,
        inventoryRevision: inventory.inventoryRevision || null
      });
      const skillRows = inventory.skills || [];
      if (!Array.isArray(skillRows)) {
        throw new TypeError('controlled actor skill inventory must contain an array of skills');
      }
      const inventoryObserved = inventory.status === 'observed_empty'
        || inventory.status === 'observed_nonempty';
      if (inventoryObserved
          && (inventory.evidenceClass !== 'observed_context'
            || inventory.temporalScope !== 'current_same_response_actor_inventory'
            || inventory.decisionEligible !== false
            || inventory.descriptorProjectionSchema !== SKILL_DESCRIPTOR_PROJECTION_SCHEMA
            || inventory.source !== SOURCE
            || inventory.sourcePath !== 'me.skills'
            || inventory.matchId !== String(belief.matchId)
            || inventory.turnNo !== belief.decisionCursor.turnNo
            || inventory.observedAtLogId !== responseLastLogId
            || inventory.actorSide !== actor.side
            || typeof inventory.actorUnitKey !== 'string'
            || !inventory.actorUnitKey.trim()
            || inventory.actorRef !== inventory.actorSide + ':' + inventory.actorUnitKey
            || inventory.evidenceRef !== 'live-response:' + String(belief.matchId)
              + ':me.skills@last_log_id:' + responseLastLogId
            || typeof inventory.inventoryRevision !== 'string'
            || !/^[0-9a-f]{64}$/i.test(inventory.inventoryRevision))) {
        throw new TypeError('controlled actor skill inventory must remain bound to the exact same-response actor descriptor observation');
      }
      if (!inventoryObserved && skillRows.length !== 0) {
        throw new TypeError('unbound controlled actor skill inventory may not expose skill rows');
      }
      for (let skillIndex = 0; skillIndex < skillRows.length; skillIndex += 1) {
        const skill = skillRows[skillIndex];
        if (!isRecord(skill) || skill.index !== skillIndex
            || !isRecord(skill.descriptorMetadata)
            || skill.descriptorMetadata.schema !== SKILL_DESCRIPTOR_PROJECTION_SCHEMA
            || skill.descriptorMetadata.temporalScope !== inventory.temporalScope
            || skill.descriptorMetadata.evidenceClass !== 'observed_context'
            || skill.descriptorMetadata.decisionEligible !== false
            || skill.descriptorMetadata.serverActionAcceptance !== 'not_established_by_skill_descriptor'
            || !isRecord(skill.descriptorMetadata.fields)
            || !Array.isArray(skill.descriptorMetadata.unmodeledSourceFields)) {
          throw new TypeError('controlled actor skill descriptor metadata must retain its R422 observation contract');
        }
        for (let readinessIndex = 0;
          readinessIndex < SKILL_DESCRIPTOR_READINESS_FIELDS.length; readinessIndex += 1) {
          const readinessField = SKILL_DESCRIPTOR_READINESS_FIELDS[readinessIndex];
          const readinessItem = ownField(skill.descriptorMetadata.fields, readinessField);
          if (!readinessItem.present || readinessItem.status !== 'present'
              || !isRecord(readinessItem.value)
              || !arrayIncludes(SKILL_DESCRIPTOR_READINESS_SOURCE_STATES, readinessItem.value.sourceWireState)) {
            throw new TypeError('controlled actor readiness source state must remain typed and source-bound');
          }
        }
        const skillItems = {
          id: { value: skill.id, knownness: 'observed_text' },
          name: { value: skill.name, knownness: 'observed_text' },
          targetType: { value: skill.targetType, knownness: 'observed_text' },
          panel: { value: skill.panel, knownness: 'observed_text' },
          tokenCost: skill.tokenCost,
          resourceCost: skill.resourceCost,
          requiresFullResource: skill.requiresFullResource,
          advancedSkillId: skill.advancedSkillId,
          isAdvanced: skill.isAdvanced
        };
        const skillFields = Object.keys(skillItems);
        for (let skillFieldIndex = 0; skillFieldIndex < skillFields.length; skillFieldIndex += 1) {
          const field = skillFields[skillFieldIndex];
          const item = skillItems[field];
          arrayPush(features, {
            actorRef: actor.ref,
            actorRole,
            field: 'actor_skill.' + skill.index + '.' + field,
            value: item.value,
            knownness: item.knownness,
            evidenceClass: inventory.evidenceClass,
            temporalScope: inventory.temporalScope,
            sourcePath: inventory.sourcePath,
            inventoryRevision: inventory.inventoryRevision || null,
            evidenceRef: inventory.evidenceRef,
            sourceActorRef: inventory.actorRef,
            sourceActorUnitKey: inventory.actorUnitKey,
            sourceActorSide: inventory.actorSide,
            matchId: inventory.matchId,
            turnNo: inventory.turnNo,
            observedAtLogId: inventory.observedAtLogId,
            decisionEligible: false
          });
        }

        const descriptorMetadata = skill.descriptorMetadata;
        arrayPush(features, {
          actorRef: actor.ref,
          actorRole,
          field: 'actor_skill.' + skill.index + '.descriptor.schema',
          value: descriptorMetadata.descriptorSchema,
          knownness: 'observed_text',
          evidenceClass: descriptorMetadata.evidenceClass,
          temporalScope: descriptorMetadata.temporalScope,
          sourcePath: descriptorMetadata.sourcePath,
          evidenceRef: inventory.evidenceRef,
          inventoryRevision: inventory.inventoryRevision,
          sourceActorRef: inventory.actorRef,
          sourceActorUnitKey: inventory.actorUnitKey,
          sourceActorSide: inventory.actorSide,
          matchId: inventory.matchId,
          turnNo: inventory.turnNo,
          observedAtLogId: inventory.observedAtLogId,
          decisionEligible: false,
          serverActionAcceptance: descriptorMetadata.serverActionAcceptance
        });
        const descriptorFields = Object.keys(descriptorMetadata.fields);
        for (let descriptorFieldIndex = 0;
          descriptorFieldIndex < descriptorFields.length; descriptorFieldIndex += 1) {
          const field = descriptorFields[descriptorFieldIndex];
          const item = descriptorMetadata.fields[field];
          const expectedEvidenceClass = typeof item?.knownness === 'string'
            && item.knownness.startsWith('observed_') ? 'observed_context' : 'unknown';
          if (!isRecord(item)
              || typeof item.knownness !== 'string'
              || typeof item.sourcePath !== 'string'
              || !item.sourcePath.startsWith('me.skills[' + skillIndex + '].')
              || item.temporalScope !== inventory.temporalScope
              || item.decisionEligible !== false
              || item.evidenceRef !== inventory.evidenceRef
              || item.evidenceClass !== expectedEvidenceClass) {
            throw new TypeError('controlled actor descriptor feature is not bound to the exact current skill inventory');
          }
          arrayPush(features, {
            actorRef: actor.ref,
            actorRole,
            field: 'actor_skill.' + skill.index + '.descriptor.' + field,
            value: item.value,
            knownness: item.knownness,
            sourceField: item.sourceField,
            sourceValueType: item.sourceValueType,
            sourceWireState: item.sourceWireState || null,
            evidenceClass: item.evidenceClass,
            temporalScope: item.temporalScope,
            sourcePath: item.sourcePath,
            matchId: belief.matchId,
            turnNo: belief.decisionCursor.turnNo,
            observedAtLogId: responseLastLogId,
            evidenceRef: item.evidenceRef,
            inventoryRevision: inventory.inventoryRevision,
            sourceActorRef: inventory.actorRef,
            sourceActorUnitKey: inventory.actorUnitKey,
            sourceActorSide: inventory.actorSide,
            decisionEligible: false,
            serverActionAcceptance: descriptorMetadata.serverActionAcceptance
          });
        }
        const unmodeledSourceFields = descriptorMetadata.unmodeledSourceFields;
        arrayPush(features, {
          actorRef: actor.ref,
          actorRole,
          field: 'actor_skill.' + skill.index + '.descriptor.unmodeledSourceFields',
          value: arraySlice(unmodeledSourceFields),
          knownness: unmodeledSourceFields.length === 0
            ? 'observed_empty_array' : 'observed_nonempty_array',
          evidenceClass: descriptorMetadata.evidenceClass,
          temporalScope: descriptorMetadata.temporalScope,
          sourcePath: descriptorMetadata.sourcePath,
          evidenceRef: inventory.evidenceRef,
          inventoryRevision: inventory.inventoryRevision,
          sourceActorRef: inventory.actorRef,
          sourceActorUnitKey: inventory.actorUnitKey,
          sourceActorSide: inventory.actorSide,
          matchId: inventory.matchId,
          turnNo: inventory.turnNo,
          observedAtLogId: inventory.observedAtLogId,
          decisionEligible: false,
          serverActionAcceptance: descriptorMetadata.serverActionAcceptance
        });
      }
    } else {
      arrayPush(features, {
        actorRef: actor.ref,
        actorRole,
        field: 'private_skill_inventory.status',
        value: null,
        knownness: actorRole === 'teammate'
          ? 'not_observed_private_teammate_inventory'
          : 'not_observed_private_opponent_inventory',
        evidenceClass: 'unknown',
        temporalScope: 'current_decision_state'
      });
    }
    const currentProfileChannels = actor.currentPrivateProfile?.channels || {};
    const currentProfileFields = Object.keys(currentProfileChannels);
    for (let profileFieldIndex = 0; profileFieldIndex < currentProfileFields.length; profileFieldIndex += 1) {
      const field = currentProfileFields[profileFieldIndex];
      const item = currentProfileChannels[field];
      arrayPush(features, {
        actorRef: actor.ref,
        actorRole,
        field: 'private.' + field,
        value: item.value,
        knownness: item.knownness,
        evidenceClass: item.evidenceClass || (item.value === null ? 'unknown' : 'observed_context'),
        temporalScope: item.temporalScope || 'current_decision_state',
        sourcePath: item.sourcePath || null
      });
    }
    // Formula snapshots remain in the evidence ledger, but only a validated
    // event-to-decision cursor binding can admit them to this decision's features.
    const decisionTimeExchanges = actor.decisionTimeExchangeObservations || [];
    if (!Array.isArray(decisionTimeExchanges)) {
      throw new TypeError('decision-time exchange observations must be an array');
    }
    for (let exchangeIndex = 0; exchangeIndex < decisionTimeExchanges.length; exchangeIndex += 1) {
      const exchange = decisionTimeExchanges[exchangeIndex];
      const exchangeChannels = exchange.channels || {};
      const exchangeChannelFields = Object.keys(exchangeChannels);
      for (let channelIndex = 0; channelIndex < exchangeChannelFields.length; channelIndex += 1) {
        const field = exchangeChannelFields[channelIndex];
        const item = exchangeChannels[field];
        arrayPush(features, {
          actorRef: actor.ref,
          actorRole,
          field: 'exchange.' + field,
          value: item.value,
          knownness: item.knownness,
          evidenceClass: 'observed_context',
          temporalScope: 'this_exchange_only',
          eventCursor: exchange.decisionEligibility.eventCursor,
          evidenceRef: exchange.evidenceRef,
          evidenceSha256: exchange.evidenceSha256
        });
      }
    }
    for (let exchangeIndex = 0; exchangeIndex < decisionTimeExchanges.length; exchangeIndex += 1) {
      const exchange = decisionTimeExchanges[exchangeIndex];
      const exchangeResolution = exchange.exchangeResolution || {};
      const resolutionFields = Object.keys(exchangeResolution);
      for (let resolutionIndex = 0; resolutionIndex < resolutionFields.length; resolutionIndex += 1) {
        const field = resolutionFields[resolutionIndex];
        const item = exchangeResolution[field];
        arrayPush(features, {
          actorRef: actor.ref,
          actorRole,
          field: 'exchange_resolution.' + field,
          value: item.value,
          knownness: item.knownness,
          evidenceClass: 'observed_context',
          temporalScope: 'this_exchange_only',
          eventCursor: exchange.decisionEligibility.eventCursor,
          evidenceRef: exchange.evidenceRef,
          evidenceSha256: exchange.evidenceSha256
        });
      }
      const exchangeContext = exchange.exchangeContext || {};
      const contextFields = Object.keys(exchangeContext);
      for (let contextIndex = 0; contextIndex < contextFields.length; contextIndex += 1) {
        const field = contextFields[contextIndex];
        const item = exchangeContext[field];
        arrayPush(features, {
          actorRef: actor.ref,
          actorRole,
          field: 'exchange_context.' + field,
          value: item.value,
          knownness: item.knownness,
          evidenceClass: 'observed_context',
          temporalScope: 'this_exchange_only',
          eventCursor: exchange.decisionEligibility.eventCursor,
          evidenceRef: exchange.evidenceRef,
          evidenceSha256: exchange.evidenceSha256
        });
      }
    }
    const latentAlternatives = actor.latentAlternatives || [];
    if (!Array.isArray(latentAlternatives)) {
      throw new TypeError('latent profile alternatives must be an array');
    }
    for (let alternativeIndex = 0; alternativeIndex < latentAlternatives.length; alternativeIndex += 1) {
      const alternative = latentAlternatives[alternativeIndex];
      arrayPush(features, {
        actorRef: actor.ref,
        actorRole,
        field: 'latent_profile.' + alternative.id,
        value: null,
        knownness: arrayIncludes(['conditional_latest_exchange_profile', 'conditional_exchange_snapshot_profile'], alternative.kind)
          ? 'conditional_hypothesis'
          : alternative.missingEngineFields?.length ? 'partial_current_profile_with_unknowns' : 'unknown',
        evidenceClass: alternative.evidenceClass,
        temporalScope: alternative.temporalScope || 'current_profile_unresolved',
        evidenceRefs: alternative.evidenceRefs,
        profileValues: alternative.profileValues,
        missingEngineFields: alternative.missingEngineFields,
        alternativeKind: alternative.kind,
        selectionBasis: alternative.selectionBasis || null,
        compositeAcrossExchanges: alternative.compositeAcrossExchanges === true,
        sourceEventChronologyAuthenticated: alternative.sourceEventChronologyAuthenticated === true,
        decisionEligible: alternative.decisionEligible === true,
        profileComplete: alternative.profileComplete,
        engineRosterReady: alternative.engineRosterReady,
        exchangeFieldEvidence: alternative.exchangeFieldEvidence || null,
        probability: null,
        probabilityStatus: 'uncalibrated_not_assigned'
      });
    }
  }
  return {
    schema: FEATURE_SCHEMA,
    provider: { ...belief.provider },
    decisionPointIdentity: null,
    decisionPointReady: false,
    wprReady: false,
    wprReadinessReason: 'source_authenticated_exclusive_decision_cursor_producer_unavailable',
    callerAssertedDecisionContext: belief.callerAssertedDecisionContext,
    worldObservations: [],
    matchId: belief.matchId,
    decisionCursor: { ...belief.decisionCursor },
    decisionCursorKnownness: { ...belief.decisionCursorKnownness },
    decisionCursorSha256: belief.decisionCursorSha256,
    sourceEvidence: { ...belief.sourceEvidence },
    responseEventSequence: belief.responseEventSequence,
    historicalEventObservations,
    resourceTransitionObservations,
    coverage: { ...belief.coverage },
    features,
    likelihoodsAssigned: false
  };
}

module.exports = {
  PROVIDER_ID,
  PROVIDER_VERSION,
  BELIEF_SCHEMA,
  FEATURE_SCHEMA,
  ENGINE_PROFILE_FIELDS,
  PRIVATE_UNOBSERVED_DIMENSIONS,
  buildOpponentRuntimeStateBelief,
  projectOpponentRuntimeStateFeatures,
  hashOpponentRuntimeStateValue: sha256
};
