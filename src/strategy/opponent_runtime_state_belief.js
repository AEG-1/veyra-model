'use strict';

const { sha256Hex } = __require('src/core/sha256.js');
const gameClientState = __require("runtime/adapters/game_client_state_adapter.js");
const LiveCombatStatObservationR246 = __require("runtime/adapters/live_combat_stat_observation.js");

const PROVIDER_ID = 'veyra.opponent_runtime_state_belief';
const PROVIDER_VERSION = '1.34.0';
const BELIEF_SCHEMA = 'veyra.opponent_runtime_state_belief.v1.32.0';
const OBSERVED_SKILL_EVENT_SCHEMA = 'veyra.observed_skill_event.r246.v2';
const EXCHANGE_COMBAT_STAT_BREAKDOWN_SCHEMA = 'veyra.exchange_combat_stat_breakdown.r246.v1';
const SKILL_DESCRIPTOR_METADATA_SCHEMA = 'veyra.current_viewer_skill_descriptor_metadata.r422.v1';
const SKILL_DESCRIPTOR_PROJECTION_SCHEMA = 'veyra.controlled_actor_skill_descriptor_projection.r422.v1';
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
const FEATURE_SCHEMA = 'veyra.opponent_runtime_state_features.v1.11.0';

// A current-viewer inventory is an observation capability, not a status label.
// Keep the exact normalizer-issued object and a digest so copied or mutated
// inventories cannot suppress the controlled actor's private-unknown dimension.
const NORMALIZED_CURRENT_ACTOR_SKILL_INVENTORY_CAPABILITIES = new WeakMap();
const ISSUED_OPPONENT_RUNTIME_STATE_BELIEF_CAPABILITIES = new WeakMap();

function freezeOwnDataGraph(value, seen = new WeakSet(), label = 'normalized actor skill inventory') {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      throw new TypeError(label + ' must contain only own data properties');
    }
    freezeOwnDataGraph(descriptor.value, seen, label);
  }
  return Object.freeze(value);
}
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

const HISTORICAL_MANIFEST_LOADOUT_FIELDS = Object.freeze([
  { field: 'attackCoreBase', group: 'attack', property: 'base', sourceField: 'atkBase' },
  { field: 'attackEquipmentBase', group: 'attack', property: 'equipment', sourceField: 'eqAtk' },
  { field: 'petAttackBase', group: 'attack', property: 'pet', sourceField: 'petAtk' },
  { field: 'defenseCoreBase', group: 'defense', property: 'base', sourceField: 'defBase' },
  { field: 'defenseEquipmentBase', group: 'defense', property: 'equipment', sourceField: 'eqDef' },
  { field: 'petDefenseBase', group: 'defense', property: 'pet', sourceField: 'petDef' },
  { field: 'criticalChanceBase', group: 'criticalChance', property: 'value', sourceField: 'critChance' }
]);

// R430 defines exact formula-channel analogues for these four base components.
// Pet-base and critical-chance manifest fields have no same-response R246
// base-component field, so they must remain explicitly non-comparable.
const HISTORICAL_CURRENT_ROSTER_COMPARATORS = Object.freeze([
  { historicalField: 'attackCoreBase', currentField: 'attack_core_base' },
  { historicalField: 'attackEquipmentBase', currentField: 'equipment_attack_base' },
  { historicalField: 'defenseCoreBase', currentField: 'defense_core_base' },
  { historicalField: 'defenseEquipmentBase', currentField: 'equipment_defense_base' }
]);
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
const MECHANIC_STATE_FIELDS = Object.freeze([
  'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'
]);
const MECHANIC_STATE_VALUE_TYPES = Object.freeze({
  chaosMarks: 'nonnegative_safe_integer',
  stunTurns: 'nonnegative_safe_integer',
  burnTurns: 'nonnegative_safe_integer',
  burnDamagePenaltyActive: 'boolean',
  burnActionPending: 'boolean'
});
const EFFECT_SOURCE_FIELDS = Object.freeze(['key', 'kind', 'label', 'turns', 'value']);
const R173_ENGINE_ROSTER_SCHEMA = 'veyra.r173_engine_roster_projection.v4';
const R173_NATIVE_REQUIRED_FIELDS = Object.freeze([
  'id', 'side', 'position', 'class', 'chaosMarks',
  'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending',
  ...ENGINE_PROFILE_FIELDS,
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

// The R173 Engine consumes primary critical operands from the attacker and
// retaliation critical operands from the defender. Preserve only that explicit
// resolver-role mapping; every other formula operand remains role-unresolved.
const EXCHANGE_RESOLUTION_SUBJECT_ROLES = Object.freeze({
  criticalChance: 'actor',
  criticalTriggered: 'actor',
  criticalMultiplier: 'actor',
  retaliationCriticalChance: 'target',
  retaliationCriticalTriggered: 'target',
  retaliationCriticalMultiplier: 'target'
});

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

const LATENT_BUILD_STATE_SCHEMA = 'veyra.opponent_latent_build_state.r246.v1';
const LATENT_BUILD_HYPOTHESIS_SCHEMA = 'veyra.opponent_latent_build_hypothesis.r246.v1';
const HISTORICAL_BUILD_DIMENSION_FIELD_SPECS = Object.freeze([
  { path: 'character.baseStats', field: 'attackCoreBase' },
  { path: 'character.baseStats', field: 'defenseCoreBase' },
  { path: 'character.baseStats', field: 'criticalChanceBase' },
  { path: 'equipment.combatContribution', field: 'attackEquipmentBase' },
  { path: 'equipment.combatContribution', field: 'defenseEquipmentBase' },
  { path: 'pet.combatContribution', field: 'petAttackBase' },
  { path: 'pet.combatContribution', field: 'petDefenseBase' }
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
  effectEventScope: 'same_response_actor_bound_historical_participant_events_no_lifecycle_or_decision_promotion',
  supportEventScope: 'same_response_actor_bound_participant_only_history_no_outcome_or_lifecycle_or_decision_promotion',
  persistentProfilePromotion: 'forbidden_without_same_actor_current_profile_or_explicit_state_rule',
  worldLikelihoods: 'uncalibrated_not_assigned',
  engineProfileFields: ENGINE_PROFILE_FIELDS,
  auxiliaryProfileFields: AUXILIARY_PROFILE_FIELDS,
  directCombatStatFields: DIRECT_COMBAT_STAT_FIELDS,
  currentStatusFields: CURRENT_STATUS_FIELDS,
  engineRosterProjectionSchema: R173_ENGINE_ROSTER_SCHEMA,
  nativeRequiredFields: R173_NATIVE_REQUIRED_FIELDS,
  scenarioDecisionBlockers: R173_SCENARIO_BLOCKERS,
  nativeRosterComposition: 'controlled_actor_plus_all_same_side_teammates_plus_all_opponents',
  supportedNativeRosterShapes: Object.freeze(['1v1', '5v5']),
  rosterReadiness: 'all_observed_roster_actors_must_satisfy_native_required_fields_without_defaults',
  privateUnobservedDimensions: PRIVATE_UNOBSERVED_DIMENSIONS,
  latentBuildStateSchema: LATENT_BUILD_STATE_SCHEMA,
  latentBuildHypothesisSchema: LATENT_BUILD_HYPOTHESIS_SCHEMA,
  currentProfileSourceFields: CURRENT_PROFILE_SOURCE_FIELDS,
  eventDecisionChronology: 'unavailable_without_source_authenticated_per_event_cursor_producer',
  directStatFeatureScope: 'exact_same_response_actor_roster_observations_only_no_exchange_or_profile_promotion',
  currentStatusFeatureScope: 'exact_same_response_actor_status_observations_only_diagnostic_and_non_decision_eligible',
  decisionTimeCutoff: 'same_response_roster_and_authorized_viewer_skills_only_until_event_cursor_producer_exists',
  currentActorSkillInventorySource: 'r244_normalized_me_skills_same_response_actor_bound',
  currentActorSkillDescriptorSource: 'r422_same_response_rich_skill_descriptor_projection',
  currentActorSkillDescriptorSemantics: 'typed_observation_only_no_server_action_acceptance_or_decision_eligibility',
  currentActorSkillDescriptorSource: 'r422_same_response_rich_skill_descriptor_projection',
  currentActorSkillDescriptorSemantics: 'typed_observation_only_no_server_action_acceptance_or_decision_eligibility',
  currentActorSkillDescriptorFeatureScope: 'controlled_actor_r422_allowlisted_fields_only_exact_same_response_actor_inventory_decision_ineligible',
  currentActorSkillInventoryRevisionSemantics: 'sha256_of_exact_same_response_skill_inventory_values_not_a_server_loadout_revision',
  currentRosterEffectMemberSource: 'r244_normalized_roster_effect_members_exact_response_bound_display_only',
  opponentSkillInventory: 'private_not_observed'
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]));
  }
  return value;
}

function stableJson(value) {
  return JSON.stringify(stableValue(value));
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

function cloneOwnSkillDescriptorFeatureValue(value, label, state = { nodes: 0 }, active = new Set(), depth = 0) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(label + ' contains a non-finite number');
    return value;
  }
  if (typeof value !== 'object') throw new TypeError(label + ' is not a JSON value');
  if (depth > 24) throw new TypeError(label + ' exceeds the descriptor JSON depth limit');
  state.nodes += 1;
  if (state.nodes > 8192) throw new TypeError(label + ' exceeds the descriptor JSON node limit');
  if (active.has(value)) throw new TypeError(label + ' contains a cyclic descriptor value');
  active.add(value);
  try {
    const array = Array.isArray(value);
    let prototype;
    let keys;
    try {
      prototype = Object.getPrototypeOf(value);
      keys = Reflect.ownKeys(value);
    } catch (_error) {
      throw new TypeError(label + ' could not be inspected as an own-data JSON value');
    }
    if (keys.some(key => typeof key !== 'string')) {
      throw new TypeError(label + ' contains symbol properties');
    }
    if (array) {
      if (prototype !== Array.prototype) {
        throw new TypeError(label + ' array must have the ordinary JSON array prototype');
      }
      const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
      if (!lengthDescriptor || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
          || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0
          || lengthDescriptor.value > 65536 || keys.length !== lengthDescriptor.value + 1) {
        throw new TypeError(label + ' array length or own-key set is invalid');
      }
      const result = new Array(lengthDescriptor.value);
      for (let index = 0; index < lengthDescriptor.value; index += 1) {
        const property = String(index);
        const descriptor = Object.getOwnPropertyDescriptor(value, property);
        if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
            || descriptor.enumerable !== true) {
          throw new TypeError(label + '[' + index + '] must be a dense own data property');
        }
        result[index] = cloneOwnSkillDescriptorFeatureValue(
          descriptor.value, label + '[' + index + ']', state, active, depth + 1
        );
      }
      if (keys.some(key => key !== 'length'
          && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= lengthDescriptor.value))) {
        throw new TypeError(label + ' array contains non-index properties');
      }
      return result;
    }
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError(label + ' object must have an ordinary JSON prototype');
    }
    const result = Object.create(prototype);
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
          || descriptor.enumerable !== true) {
        throw new TypeError(label + '.' + key + ' must be an own enumerable data property');
      }
      Object.defineProperty(result, key, {
        value: cloneOwnSkillDescriptorFeatureValue(
          descriptor.value, label + '.' + key, state, active, depth + 1
        ),
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
    return result;
  } finally {
    active.delete(value);
  }
}


function readPath(root, path) {
  let current = root;
  for (const segment of path) {
    const next = ownField(current, segment);
    if (!next.present) return { present: false, status: next.status };
    if (next.status !== 'present') return { present: true, status: next.status };
    current = next.value;
  }
  return { present: true, value: current, status: 'present' };
}

function ownDescriptorValue(record, key) {
  if (record === null || typeof record !== 'object') return { present: false, status: 'malformed_parent' };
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

function ownArrayLength(array) {
  if (!Array.isArray(array)) return { present: false, status: 'malformed_array' };
  const length = ownDescriptorValue(array, 'length');
  if (!length.present || length.status !== 'present'
      || !Number.isSafeInteger(length.value) || length.value < 0 || length.value > 64) {
    return { present: true, status: length.status === 'present' ? 'invalid_length' : length.status };
  }
  return length;
}

function ownArrayItem(array, index) {
  if (!Array.isArray(array) || !Number.isSafeInteger(index) || index < 0 || index >= 64) {
    return { present: false, status: 'malformed_array_or_index' };
  }
  return ownDescriptorValue(array, String(index));
}

function historicalLoadoutFieldKnownness(state) {
  if (state === 'numeric_zero') return 'historical_numeric_zero';
  if (state === 'numeric_nonzero') return 'historical_numeric_nonzero';
  if (typeof state === 'string' && state) return 'historical_' + state;
  return 'historical_source_state_not_observed';
}

function makeHistoricalManifestCurrentRosterComparison(
  historicalEvidence, directCombatStatObservations, identity, matchId, observationBatch
) {
  const fields = {};
  const currentRows = Array.isArray(directCombatStatObservations)
    ? directCombatStatObservations : [];
  const comparatorByHistoricalField = new Map(
    HISTORICAL_CURRENT_ROSTER_COMPARATORS.map(row => [row.historicalField, row.currentField])
  );
  const currentObservationRef = 'current-roster:' + String(matchId) + ':' + identity.ref
    + ':turn:' + observationBatch.turnNo + ':last-log:' + observationBatch.lastLogId;

  for (const spec of HISTORICAL_MANIFEST_LOADOUT_FIELDS) {
    const historicalRead = ownField(historicalEvidence?.fields, spec.field);
    const historical = historicalRead.present && historicalRead.status === 'present'
      && isRecord(historicalRead.value) ? historicalRead.value : null;
    const historicalValueRead = historical ? ownField(historical, 'value') : { present: false };
    const historicalKnownnessRead = historical ? ownField(historical, 'knownness') : { present: false };
    const historicalKnownness = historicalKnownnessRead.present
      && historicalKnownnessRead.status === 'present'
      && typeof historicalKnownnessRead.value === 'string'
      ? historicalKnownnessRead.value : 'historical_field_state_unavailable';
    const historicalNumeric = historicalValueRead.present
      && historicalValueRead.status === 'present'
      && typeof historicalValueRead.value === 'number'
      && Number.isFinite(historicalValueRead.value)
      && historicalValueRead.value >= 0
      && ['historical_numeric_zero', 'historical_numeric_nonzero'].includes(historicalKnownness);

    const currentField = comparatorByHistoricalField.get(spec.field) || null;
    if (!currentField) {
      fields[spec.field] = {
        status: 'not_comparable_no_same_response_base_component_source',
        historicalKnownness,
        historicalValue: historicalNumeric ? historicalValueRead.value : null,
        currentField: null,
        currentKnownness: 'not_projected_by_r246_as_same_base_component',
        currentValue: null,
        decisionEligible: false
      };
      continue;
    }

    const matches = currentRows.filter(row =>
      isRecord(row) && row.field === currentField);
    if (matches.length !== 1) {
      fields[spec.field] = {
        status: matches.length === 0 ? 'current_base_component_not_observed'
          : 'current_base_component_ambiguous',
        historicalKnownness,
        historicalValue: historicalNumeric ? historicalValueRead.value : null,
        currentField,
        currentKnownness: matches.length === 0
          ? 'current_same_response_field_not_observed' : 'duplicate_current_observation_rows',
        currentValue: null,
        decisionEligible: false
      };
      continue;
    }

    const current = matches[0];
    const currentValueRead = ownField(current, 'value');
    const currentKnownnessRead = ownField(current, 'knownness');
    const currentPresenceRead = ownField(current, 'presenceKnownness');
    const currentMatchRead = ownField(current, 'matchId');
    const currentTurnRead = ownField(current, 'turnNo');
    const currentLogRead = ownField(current, 'observedAtLogId');
    const currentPathRead = ownField(current, 'sourcePath');
    const currentTemporalRead = ownField(current, 'temporalScope');
    const currentClassRead = ownField(current, 'evidenceClass');
    const expectedPath = 'teams.' + identity.side + '.players_by_num.' + identity.slot + '.' + currentField;
    const currentIdentityBound = currentMatchRead.present && currentMatchRead.status === 'present'
      && String(currentMatchRead.value) === String(matchId)
      && currentTurnRead.present && currentTurnRead.status === 'present'
      && currentTurnRead.value === observationBatch.turnNo
      && currentLogRead.present && currentLogRead.status === 'present'
      && currentLogRead.value === observationBatch.lastLogId
      && currentPathRead.present && currentPathRead.status === 'present'
      && currentPathRead.value === expectedPath
      && currentTemporalRead.present && currentTemporalRead.status === 'present'
      && currentTemporalRead.value === 'current_same_response_roster';
    const currentKnownness = currentKnownnessRead.present
      && currentKnownnessRead.status === 'present'
      && typeof currentKnownnessRead.value === 'string'
      ? currentKnownnessRead.value : 'current_field_knownness_unavailable';
    const currentPresent = currentPresenceRead.present && currentPresenceRead.status === 'present'
      && currentPresenceRead.value === 'source_field_present';
    const currentNumeric = currentIdentityBound && currentPresent
      && currentClassRead.present && currentClassRead.status === 'present'
      && currentClassRead.value === 'observed_context'
      && currentValueRead.present && currentValueRead.status === 'present'
      && typeof currentValueRead.value === 'number'
      && Number.isFinite(currentValueRead.value) && currentValueRead.value >= 0
      && ['observed_numeric_zero', 'observed_numeric_positive'].includes(currentKnownness);

    let status;
    if (!historicalNumeric) status = 'historical_base_component_not_numeric';
    else if (!currentIdentityBound) status = 'current_base_component_not_bound_to_same_response_actor';
    else if (!currentPresent) status = 'current_base_component_not_observed';
    else if (!currentNumeric) status = 'current_base_component_not_numeric';
    else status = historicalValueRead.value === currentValueRead.value
      ? 'numeric_values_equal' : 'numeric_values_differ';

    fields[spec.field] = {
      status,
      historicalKnownness,
      historicalValue: historicalNumeric ? historicalValueRead.value : null,
      currentField,
      currentKnownness,
      currentValue: currentNumeric ? currentValueRead.value : null,
      currentSourcePath: currentIdentityBound ? expectedPath : null,
      currentMatchId: currentIdentityBound ? String(matchId) : null,
      currentTurnNo: currentIdentityBound ? observationBatch.turnNo : null,
      currentObservedAtLogId: currentIdentityBound ? observationBatch.lastLogId : null,
      comparisonBasis: 'exact_same_match_actor_side_slot_and_r246_response_bound_base_component',
      decisionEligible: false
    };
  }

  const statuses = Object.values(fields).map(row => row.status);
  const comparison = {
    schema: 'veyra.historical_manifest_current_roster_comparison.r246-r247-r439.v1',
    actorRef: identity.ref,
    matchId: String(matchId),
    observerRef: historicalEvidence?.observerAnchor?.actorRef || null,
    historicalTemporalScope: 'historical_first_seen_match_manifest_only',
    currentTemporalScope: 'current_same_response_roster',
    currentObservationRef,
    evidenceClass: 'diagnostic_context',
    decisionEligible: false,
    loadoutChangeConclusion: 'not_established',
    interpretation: 'Equality is only a numeric agreement between one first-seen manifest field and one same-actor current base-component observation; it does not prove uninterrupted state. A numeric difference means the historical value must not be reused as the current component, but does not establish when, why, or through which lifecycle event the value changed.',
    counts: {
      comparedFieldCount: statuses.filter(status =>
        status === 'numeric_values_equal' || status === 'numeric_values_differ').length,
      equalFieldCount: statuses.filter(status => status === 'numeric_values_equal').length,
      differentFieldCount: statuses.filter(status => status === 'numeric_values_differ').length,
      historicalNotNumericFieldCount: statuses.filter(status =>
        status === 'historical_base_component_not_numeric').length,
      currentNotNumericOrUnboundFieldCount: statuses.filter(status =>
        status === 'current_base_component_not_numeric'
          || status === 'current_base_component_not_bound_to_same_response_actor').length,
      currentNotObservedOrAmbiguousFieldCount: statuses.filter(status =>
        status === 'current_base_component_not_observed'
          || status === 'current_base_component_ambiguous').length,
      noSameResponseComparatorFieldCount: statuses.filter(status =>
        status === 'not_comparable_no_same_response_base_component_source').length
    },
    fields
  };
  comparison.revision = sha256(comparison);
  return comparison;
}

function normalizeHistoricalManifestLoadoutFields(evidence, unitKey) {
  const valuesRead = ownField(evidence, 'values');
  const coverageRead = ownField(evidence, 'coverage');
  if (!coverageRead.present || coverageRead.status !== 'present' || !isRecord(coverageRead.value)) {
    throw new TypeError('historical manifest loadout evidence requires typed coverage metadata');
  }
  const coverage = coverageRead.value;
  const statesRead = ownField(coverage, 'fieldStates');
  if (!statesRead.present || statesRead.status !== 'present' || !isRecord(statesRead.value)) {
    throw new TypeError('historical manifest loadout coverage requires per-field states');
  }
  const values = valuesRead.present && valuesRead.status === 'present' && isRecord(valuesRead.value)
    ? valuesRead.value : null;
  const fields = {};
  for (const spec of HISTORICAL_MANIFEST_LOADOUT_FIELDS) {
    const groupState = ownField(statesRead.value, spec.group);
    const stateRead = spec.group === 'criticalChance'
      ? groupState
      : groupState.present && groupState.status === 'present'
        ? ownField(groupState.value, spec.property)
        : groupState;
    const stateObject = stateRead.present && stateRead.status === 'present' && isRecord(stateRead.value)
      ? stateRead.value : null;
    const stateValue = stateObject ? ownField(stateObject, 'state') : { present: false, status: 'state_object_not_observed' };
    const sourceField = stateObject ? ownField(stateObject, 'sourceField') : { present: false };
    const sourcePath = stateObject ? ownField(stateObject, 'sourcePath') : { present: false };
    const expectedPath = 'matches.d.roster[' + unitKey + '].loadout.' + spec.sourceField;
    if (!stateValue.present || stateValue.status !== 'present' || typeof stateValue.value !== 'string'
        || !sourceField.present || sourceField.status !== 'present' || sourceField.value !== spec.sourceField
        || !sourcePath.present || sourcePath.status !== 'present' || sourcePath.value !== expectedPath) {
      throw new TypeError('historical manifest loadout field state does not match its declared actor source path');
    }
    let valueRead = { present: false, status: 'values_not_observed' };
    if (values) {
      if (spec.group === 'criticalChance') valueRead = ownField(values, 'criticalChance');
      else {
        const groupRead = ownField(values, spec.group);
        valueRead = groupRead.present && groupRead.status === 'present' && isRecord(groupRead.value)
          ? ownField(groupRead.value, spec.property)
          : { present: false, status: groupRead.status };
      }
    }
    let value = null;
    let knownness = historicalLoadoutFieldKnownness(stateValue.value);
    if (stateValue.value === 'numeric_zero' || stateValue.value === 'numeric_nonzero') {
      if (!valueRead.present || valueRead.status !== 'present'
          || typeof valueRead.value !== 'number' || !Number.isFinite(valueRead.value)
          || (stateValue.value === 'numeric_zero' && valueRead.value !== 0)
          || (stateValue.value === 'numeric_nonzero' && valueRead.value === 0)) {
        throw new TypeError('historical manifest loadout numeric value contradicts its own field-state descriptor');
      }
      value = valueRead.value;
    } else if (valueRead.present && valueRead.status === 'present') {
      throw new TypeError('historical manifest loadout projects a value for a non-numeric field state');
    }
    fields[spec.field] = {
      value,
      knownness,
      sourceField: spec.sourceField,
      sourcePath: expectedPath,
      temporalScope: 'historical_first_seen_match_manifest_only',
      fieldTimestampStatus: 'no_field_specific_observation_timestamp'
    };
  }
  return fields;
}

function assertHistoricalManifestLedgerPlainDataGraph(ledger) {
  const discoveredObjects = [];
  const visited = new WeakSet();
  const active = new WeakSet();
  let nodeCount = 0;

  function fail(message, path, reason) {
    const error = new TypeError(message);
    error.code = 'R246_HISTORICAL_MANIFEST_LEDGER_UNSAFE';
    error.field = path;
    error.reason = reason;
    throw error;
  }

  function inspect(value, path, depth) {
    if (value === null || value === undefined
        || typeof value === 'string' || typeof value === 'boolean') return;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) fail(
        'historical manifest ledger must contain finite numeric data', path, 'non_finite_number');
      return;
    }
    if (typeof value !== 'object') {
      fail('historical manifest ledger must contain structured plain data', path, 'unsupported_value_type');
    }
    if (active.has(value)) fail(
      'historical manifest ledger must not contain cyclic data', path, 'cycle');
    if (visited.has(value)) return;

    // Retain each reference before any reflective operation. A nested Proxy
    // may detach itself from its parent during ownKeys/descriptor traps; the
    // independent clone check below must still see that original reference.
    discoveredObjects.push(value);
    visited.add(value);
    active.add(value);
    nodeCount += 1;
    if (nodeCount > 131072 || depth > 64) {
      fail('historical manifest ledger exceeds the bounded plain-data inspection size',
        path, 'plain_data_size_limit');
    }

    let prototype;
    let keys;
    try {
      prototype = Object.getPrototypeOf(value);
      keys = Reflect.ownKeys(value);
    } catch (_reflectionError) {
      fail('historical manifest ledger must expose an inspectable plain-data shape',
        path, 'reflection_failure');
    }
    const isArray = Array.isArray(value);
    if ((isArray && prototype !== Array.prototype)
        || (!isArray && prototype !== Object.prototype && prototype !== null)) {
      fail('historical manifest ledger must use plain objects and ordinary arrays',
        path, 'non_plain_prototype');
    }
    if (keys.some(key => typeof key !== 'string')) {
      fail('historical manifest ledger must not contain symbol properties',
        path, 'symbol_property');
    }

    let arrayLength = null;
    if (isArray) {
      let lengthDescriptor;
      try {
        lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
      } catch (_reflectionError) {
        fail('historical manifest ledger array length could not be inspected',
          path, 'array_length_reflection_failure');
      }
      if (!lengthDescriptor || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
          || !Number.isSafeInteger(lengthDescriptor.value)
          || lengthDescriptor.value < 0 || lengthDescriptor.value > 32768
          || keys.length !== lengthDescriptor.value + 1) {
        fail('historical manifest ledger arrays must be bounded dense arrays without extra properties',
          path, 'invalid_array_shape');
      }
      arrayLength = lengthDescriptor.value;
    }

    for (const key of keys) {
      if (isArray && key === 'length') continue;
      if (isArray && !/^(0|[1-9][0-9]*)$/.test(key)) {
        fail('historical manifest ledger arrays must not contain non-index properties',
          path, 'non_index_array_property');
      }
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, key);
      } catch (_reflectionError) {
        fail('historical manifest ledger property descriptor could not be inspected',
          path + '.' + key, 'descriptor_reflection_failure');
      }
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
          || descriptor.enumerable !== true) {
        fail('historical manifest ledger must contain own enumerable data properties only',
          path + '.' + key, 'accessor_or_non_enumerable_property');
      }
      if (isArray) {
        const index = Number(key);
        if (!Number.isSafeInteger(index) || index < 0 || index >= arrayLength) {
          fail('historical manifest ledger arrays must contain only dense in-range indexes',
            path + '.' + key, 'invalid_array_index');
        }
      }
      inspect(descriptor.value, path + '.' + key, depth + 1);
    }
    active.delete(value);
  }

  inspect(ledger, 'historicalManifestLoadoutLedger', 0);
  try {
    if (typeof structuredClone !== 'function') {
      fail('historical manifest ledger requires a native structured-clone trust boundary',
        'historicalManifestLoadoutLedger', 'structured_clone_unavailable');
    }

    // A single root clone cheaply rejects every Proxy that remained reachable
    // after descriptor inspection. Accessors and unsupported graph shapes
    // have already been rejected without invoking user getters.
    structuredClone(ledger);

    // A nested Proxy may have unlinked itself during the first traversal, so
    // compare retained references with the now-plain reachable graph and
    // independently clone-check only detached references. This avoids an
    // O(n²) clone of every subtree on a large but valid R439 history ledger.
    const reachableAfterInspection = new WeakSet();
    function markReachable(value) {
      if (value === null || typeof value !== 'object' || reachableAfterInspection.has(value)) return;
      reachableAfterInspection.add(value);
      if (Array.isArray(value)) {
        for (let index = 0; index < value.length; index += 1) {
          markReachable(Object.getOwnPropertyDescriptor(value, String(index)).value);
        }
        return;
      }
      for (const key of Object.keys(value)) {
        markReachable(Object.getOwnPropertyDescriptor(value, key).value);
      }
    }
    markReachable(ledger);
    for (const discovered of discoveredObjects) {
      if (!reachableAfterInspection.has(discovered)) structuredClone(discovered);
    }
  } catch (error) {
    if (error && error.code === 'R246_HISTORICAL_MANIFEST_LEDGER_UNSAFE') throw error;
    fail('historical manifest ledger must not contain Proxy-backed data',
      'historicalManifestLoadoutLedger', 'proxy_target_rejected');
  }
}

function normalizeHistoricalManifestLoadoutLedger(ledger, {
  matchId, currentViewerIdentity, currentViewerSide, rosterUnits, currentViewerBindingVerified
} = {}) {
  if (ledger === null || ledger === undefined) {
    return {
      status: 'not_supplied',
      matchId: String(matchId),
      observerRef: currentViewerIdentity.ref,
      matchedActorCount: 0,
      actors: {}
    };
  }
  if (currentViewerBindingVerified !== true) {
    return {
      status: 'unbound_current_viewer_context',
      matchId: String(matchId),
      observerRef: null,
      matchedActorCount: 0,
      actors: {}
    };
  }
  if (!isRecord(ledger)) throw new TypeError('historicalManifestLoadoutLedger must be an R439 capture ledger object');
  assertHistoricalManifestLedgerPlainDataGraph(ledger);
  const schema = ownField(ledger, 'schema');
  const ledgerMatchId = ownField(ledger, 'matchId');
  const rosterRead = ownField(ledger, 'roster');
  if (!schema.present || schema.status !== 'present' || schema.value !== 'veyra.capture_turn_cycle_ledger.r439.v1'
      || !ledgerMatchId.present || ledgerMatchId.status !== 'present'
      || !(typeof ledgerMatchId.value === 'string'
        || (typeof ledgerMatchId.value === 'number' && Number.isSafeInteger(ledgerMatchId.value)))
      || String(ledgerMatchId.value) !== String(matchId)
      || !rosterRead.present || rosterRead.status !== 'present' || !Array.isArray(rosterRead.value)) {
    throw new TypeError('historical manifest ledger must be the same-match R439 capture turn-cycle ledger');
  }
  const length = ownArrayLength(rosterRead.value);
  if (!length.present || length.status !== 'present') {
    throw new TypeError('historical manifest ledger roster must be a bounded own-data array');
  }
  const rows = [];
  const seen = new Set();
  for (let index = 0; index < length.value; index += 1) {
    const item = ownArrayItem(rosterRead.value, index);
    if (!item.present || item.status !== 'present' || !isRecord(item.value)) {
      throw new TypeError('historical manifest ledger roster cannot contain holes, accessors or malformed rows');
    }
    const row = item.value;
    const unitKey = ownField(row, 'unitKey');
    const side = ownField(row, 'side');
    const slot = ownField(row, 'slot');
    const history = ownField(row, 'manifestLoadoutEvidence');
    if (!unitKey.present || unitKey.status !== 'present'
        || typeof unitKey.value !== 'string' || !unitKey.value.trim()
        || !side.present || side.status !== 'present' || !['ally', 'enemy'].includes(side.value)
        || !slot.present || slot.status !== 'present'
        || !(['string', 'number'].includes(typeof slot.value)) || String(slot.value).trim() === '') {
      throw new TypeError('historical manifest ledger roster row requires structural unitKey, side and slot');
    }
    if (seen.has(unitKey.value)) throw new TypeError('historical manifest ledger roster contains duplicate structural actor keys');
    seen.add(unitKey.value);
    rows.push({ unitKey: unitKey.value, side: side.value, slot: String(slot.value), history });
  }
  const evidenceRows = rows.filter(row => row.history.present && row.history.status === 'present');
  if (evidenceRows.length === 0) {
    return {
      status: 'no_manifest_loadout_evidence',
      matchId: String(matchId),
      observerRef: currentViewerIdentity.ref,
      matchedActorCount: 0,
      actors: {}
    };
  }
  const firstEvidence = evidenceRows[0].history.value;
  if (!isRecord(firstEvidence)) throw new TypeError('historical manifest loadout evidence must be an object');
  const provenance = ownField(firstEvidence, 'provenance');
  if (!provenance.present || provenance.status !== 'present' || !isRecord(provenance.value)) {
    throw new TypeError('historical manifest loadout evidence requires provenance');
  }
  const observer = ownField(provenance.value, 'observerContext');
  if (!observer.present || observer.status !== 'present' || !isRecord(observer.value)) {
    return {
      status: 'observer_anchor_unresolved',
      matchId: String(matchId),
      observerRef: currentViewerIdentity.ref,
      matchedActorCount: 0,
      actors: {}
    };
  }
  const observerSide = ownField(observer.value, 'side');
  const observerUnitKey = ownField(observer.value, 'unitKey');
  const observerStatus = ownField(observer.value, 'perspectiveStatus');
  const observerSemantics = ownField(observer.value, 'sideLabelsSemantics');
  const observerCoherence = ownField(observer.value, 'sideKeyCoherence');
  if (!observerSide.present || observerSide.status !== 'present'
      || !['ally', 'enemy'].includes(observerSide.value)
      || !observerUnitKey.present || observerUnitKey.status !== 'present'
      || typeof observerUnitKey.value !== 'string' || !observerUnitKey.value.trim()
      || !observerStatus.present || observerStatus.status !== 'present'
      || !observerSemantics.present || observerSemantics.status !== 'present'
      || !observerCoherence.present || observerCoherence.status !== 'present') {
    return {
      status: 'observer_anchor_unresolved',
      matchId: String(matchId),
      observerRef: currentViewerIdentity.ref,
      matchedActorCount: 0,
      actors: {}
    };
  }
  if (observerStatus.value !== 'manifest_observer_mapping_present'
      || observerSemantics.value !== 'manifest_mySide_identifies_observer_side_for_this_capture_context'
      || observerCoherence.value !== 'observer_side_matches_structural_key_prefix'
      || observerSide.value !== currentViewerSide
      || observerUnitKey.value !== currentViewerIdentity.ref) {
    return {
      status: 'observer_anchor_mismatch',
      matchId: String(matchId),
      observerRef: currentViewerIdentity.ref,
      matchedActorCount: 0,
      actors: {}
    };
  }
  const actorByRef = new Map(rosterUnits.map(row => [row.identity.ref, row.identity]));
  const actors = {};
  for (const row of evidenceRows) {
    const provenanceRead = ownField(row.history.value, 'provenance');
    const valuesSchema = ownField(row.history.value, 'schema');
    const eligibleRead = ownField(row.history.value, 'decisionEligible');
    const temporal = ownField(row.history.value, 'temporalScope');
    const promotion = ownField(row.history.value, 'currentStatePromotion');
    if (!provenanceRead.present || provenanceRead.status !== 'present' || !isRecord(provenanceRead.value)
        || !valuesSchema.present || valuesSchema.status !== 'present'
        || valuesSchema.value !== 'veyra.historical_actor_manifest_loadout.r247.v1'
        || !eligibleRead.present || eligibleRead.status !== 'present' || eligibleRead.value !== false
        || !temporal.present || temporal.status !== 'present'
        || temporal.value !== 'historical_first_seen_match_manifest_only'
        || !promotion.present || promotion.status !== 'present'
        || promotion.value !== 'not_permitted_without_time_ordered_lifecycle_reconstruction') {
      throw new TypeError('historical manifest loadout evidence must retain its R247 historical-only contract');
    }
    const rowMatch = ownField(provenanceRead.value, 'matchId');
    const source = ownField(provenanceRead.value, 'sourcePath');
    const timestamp = ownField(provenanceRead.value, 'manifestFirstSeenAtMs');
    const timestampStatus = ownField(provenanceRead.value, 'fieldTimestampStatus');
    const rowObserver = ownField(provenanceRead.value, 'observerContext');
    if (!rowMatch.present || rowMatch.status !== 'present' || String(rowMatch.value) !== String(matchId)
        || !source.present || source.status !== 'present' || source.value !== 'matches.d.roster[unitKey].loadout'
        || !timestamp.present || timestamp.status !== 'present'
        || !(timestamp.value === null || (typeof timestamp.value === 'number' && Number.isFinite(timestamp.value)))
        || !timestampStatus.present || timestampStatus.status !== 'present'
        || timestampStatus.value !== 'no_field_specific_observation_timestamp'
        || !rowObserver.present || rowObserver.status !== 'present' || !isRecord(rowObserver.value)) {
      throw new TypeError('historical manifest loadout provenance does not match the exact R247 match/source contract');
    }
    const rowObserverSide = ownField(rowObserver.value, 'side');
    const rowObserverKey = ownField(rowObserver.value, 'unitKey');
    const rowObserverStatus = ownField(rowObserver.value, 'perspectiveStatus');
    const rowObserverSemantics = ownField(rowObserver.value, 'sideLabelsSemantics');
    const rowObserverCoherence = ownField(rowObserver.value, 'sideKeyCoherence');
    if (!rowObserverSide.present || rowObserverSide.status !== 'present' || rowObserverSide.value !== observerSide.value
        || !rowObserverKey.present || rowObserverKey.status !== 'present' || rowObserverKey.value !== observerUnitKey.value
        || !rowObserverStatus.present || rowObserverStatus.status !== 'present' || rowObserverStatus.value !== observerStatus.value
        || !rowObserverSemantics.present || rowObserverSemantics.status !== 'present' || rowObserverSemantics.value !== observerSemantics.value
        || !rowObserverCoherence.present || rowObserverCoherence.status !== 'present' || rowObserverCoherence.value !== observerCoherence.value) {
      throw new TypeError('historical manifest roster rows disagree about the manifest observer anchor');
    }
    const identity = actorByRef.get(row.unitKey);
    if (!identity || identity.ref !== row.unitKey || identity.side !== row.side
        || String(identity.slot) !== row.slot
        || row.unitKey !== row.side + ':' + row.slot) continue;
    const fields = normalizeHistoricalManifestLoadoutFields(row.history.value, row.unitKey);
    const loadoutCoverage = ownField(row.history.value, 'coverage');
    if (!loadoutCoverage.present || loadoutCoverage.status !== 'present' || !isRecord(loadoutCoverage.value)) {
      throw new TypeError('historical manifest loadout requires R247 coverage counts');
    }
    const coverage = {};
    for (const field of ['observedFieldCount', 'validNumericFieldCount', 'presentFieldCount',
      'invalidFieldCount', 'expectedFieldCount']) {
      const read = ownField(loadoutCoverage.value, field);
      if (!read.present || read.status !== 'present'
          || !Number.isSafeInteger(read.value) || read.value < 0 || read.value > 7) {
        throw new TypeError('historical manifest loadout coverage counters must be bounded nonnegative integers');
      }
      coverage[field] = read.value;
    }
    const complete = ownField(loadoutCoverage.value, 'complete');
    const containerState = ownField(loadoutCoverage.value, 'containerState');
    const coverageTimestampStatus = ownField(loadoutCoverage.value, 'timestampStatus');
    const numericFieldCount = Object.values(fields).filter(field =>
      field.knownness === 'historical_numeric_zero' || field.knownness === 'historical_numeric_nonzero').length;
    if (!complete.present || complete.status !== 'present' || typeof complete.value !== 'boolean'
        || !containerState.present || containerState.status !== 'present' || typeof containerState.value !== 'string'
        || !coverageTimestampStatus.present || coverageTimestampStatus.status !== 'present'
        || coverageTimestampStatus.value !== 'no_field_specific_observation_timestamp'
        || coverage.expectedFieldCount !== 7
        || coverage.observedFieldCount !== coverage.validNumericFieldCount
        || coverage.validNumericFieldCount !== numericFieldCount
        || coverage.presentFieldCount !== coverage.validNumericFieldCount + coverage.invalidFieldCount
        || complete.value !== (numericFieldCount === 7)) {
      throw new TypeError('historical manifest loadout coverage counters contradict typed field knownness');
    }
    coverage.containerState = containerState.value;
    coverage.complete = complete.value;
    coverage.timestampStatus = coverageTimestampStatus.value;
    const evidence = {
      schema: 'veyra.historical_manifest_loadout_context.r247-r430.v1',
      actorRef: identity.ref,
      matchId: String(matchId),
      evidenceClass: 'simulator_assumption',
      temporalScope: 'historical_first_seen_match_manifest_only',
      sourceAuthentication: 'caller_supplied_r439_capture_ledger_unverified',
      currentProfilePromotion: 'forbidden_without_field_time_and_same_actor_lifecycle_reconstruction',
      decisionEligible: false,
      observerAnchor: {
        actorRef: currentViewerIdentity.ref,
        side: observerSide.value,
        sourceStructuralKey: observerUnitKey.value,
        binding: 'manifest_observer_anchor_matches_normalizer_owned_r244_current_viewer'
      },
      provenance: {
        sourcePath: source.value,
        manifestFirstSeenAtMs: timestamp.value,
        fieldTimestampStatus: timestampStatus.value,
        structuralJoin: 'same_match_manifest_observer_side_and_exact_r246_side_slot_reference'
      },
      coverage,
      fields
    };
    evidence.revision = sha256(evidence);
    evidence.evidenceRef = 'historical-manifest:' + String(matchId) + ':' + identity.ref + ':' + evidence.revision;
    actors[identity.ref] = evidence;
  }
  return {
    status: Object.keys(actors).length > 0
      ? 'joined_by_manifest_observer_and_exact_structural_actor_identity'
      : 'no_actor_rows_matched_r246_structural_roster',
    matchId: String(matchId),
    observerRef: currentViewerIdentity.ref,
    matchedActorCount: Object.keys(actors).length,
    actors,
    evidenceRevision: sha256(Object.values(actors))
  };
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
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
    return undefined;
  }
  if (!Array.isArray(value)) return undefined;
  const rows = [];
  for (const row of value) {
    if (!isRecord(row)) continue;
    const projected = {};
    for (const key of ['key', 'kind', 'label', 'turns', 'value']) {
      const member = ownField(row, key);
      if (!member.present || member.status !== 'present') continue;
      const scalar = member.value;
      if (scalar === null || ['string', 'number', 'boolean'].includes(typeof scalar)) {
        projected[key] = scalar;
      }
    }
    if (Object.keys(projected).length) rows.push(projected);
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
  if (!['empty_array', 'nonempty_array'].includes(containerKnownness)) {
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
  for (const effect of effectsRead.value) {
    if (!isRecord(effect)) {
      rows.push({});
      malformedMemberCount += 1;
      continue;
    }
    const fieldsRead = ownField(effect, 'fields');
    const unmodeledRead = ownField(effect, 'unmodeledMemberCount');
    if (!fieldsRead.present || fieldsRead.status !== 'present' || !isRecord(fieldsRead.value)
        || !unmodeledRead.present || unmodeledRead.status !== 'present'
        || !Number.isSafeInteger(unmodeledRead.value) || unmodeledRead.value < 0) {
      rows.push({});
      malformedMemberCount += 1;
      continue;
    }
    const projected = {};
    let malformedMember = unmodeledRead.value > 0;
    for (const field of EFFECT_SOURCE_FIELDS) {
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
        if (!['absent', 'inherited'].includes(sourceStateRead.value)) malformedMember = true;
        continue;
      }
      if (valueTypeRead.value === 'null' && valueRead.value === null) {
        projected[field] = null;
      } else if (['string', 'number', 'boolean'].includes(valueTypeRead.value)
          && typeof valueRead.value === valueTypeRead.value) {
        projected[field] = valueRead.value;
      } else {
        malformedMember = true;
      }
    }
    rows.push(projected);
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
  if (['nonnegative_number', 'positive_number'].includes(spec.valueType)) {
    if (typeof raw !== 'number') return { value: null, knownness: 'malformed_numeric_type' };
    if (!Number.isFinite(raw)) return { value: null, knownness: 'malformed_non_finite_number' };
    if (raw < 0) return { value: null, knownness: 'malformed_negative_number' };
    if (spec.valueType === 'positive_number' && raw === 0) {
      return { value: null, knownness: 'malformed_non_positive_number' };
    }
    return { value: raw, knownness: raw === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive' };
  }
  if (['nonnegative_safe_integer', 'positive_safe_integer'].includes(spec.valueType)) {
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
  for (const spec of PUBLIC_FIELDS) {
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
      || Object.keys(identity).sort().join('|') !== [
        'schema', 'actorId', 'side', 'decisionCursor', 'rootStateSha256',
        'candidateSetSha256', 'candidateCount'
      ].sort().join('|')
      || identity.schema !== R558_DECISION_POINT_SCHEMA
      || typeof identity.actorId !== 'string' || !identity.actorId.trim()
      || identity.actorId !== currentViewerBinding.actorId
      || identity.side !== currentViewerBinding.side
      || !isRecord(identity.decisionCursor)
      || Object.keys(identity.decisionCursor).sort().join('|') !== 'actionIndex|eventOrder|turnNo'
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
  identity, matchId, observationBatch, batchCursor, rosterByKey
} = {}) {
  const logRows = new Map();
  for (const row of observationBatch.logRows) {
    if (!isRecord(row)) continue;
    const logIdRead = ownField(row, 'logId');
    if (logIdRead.present && logIdRead.status === 'present' && Number.isSafeInteger(logIdRead.value)) {
      logRows.set(logIdRead.value, row);
    }
  }
  const projected = [];
  for (const row of observationBatch.resourceObservations) {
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
        || !['ally', 'enemy'].includes(actorSide.value)) continue;
    const mapped = rosterByKey.get(actorSide.value + '|' + actorKey.value);
    if (!mapped || mapped.identity.ref !== identity.ref) continue;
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
    projected.push({
      matchId: String(matchId),
      logId: logId.value,
      actorRef: identity.ref,
      actorSide: identity.side,
      participantSourcePath: 'new_logs[id=' + logId.value + '].details.actor',
      source: SOURCE,
      sourcePath: 'new_logs[id=' + logId.value + '].details.formula',
      evidenceRef: 'live-response:' + String(matchId) + ':log:' + logId.value,
      temporalScope: 'event_transition_not_inferred_current_resource',
      ordering: 'response_log_id_order_not_authenticated_action_order',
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
  projected.sort((a, b) => a.logId - b.logId);
  return projected;
}

function resourceTransitionKnownnessForDigest(observations) {
  return (Array.isArray(observations) ? observations : []).map(row => ({
    logId: row.logId,
    actorRef: row.actorRef,
    participantSourcePath: row.participantSourcePath,
    temporalScope: row.temporalScope,
    decisionEligible: row.decisionEligible,
    fields: Object.fromEntries(Object.entries(row.fields || {})
      .map(([field, value]) => [field, fieldKnownnessForDigest(value && value.knownness)]))
  }));
}

function normalizeEventSourceValue(source, candidateFields, valueType) {
  if (!isRecord(source)) {
    return { value: null, knownness: 'malformed_event_source_projection',
      sourceField: null, sourceFieldState: 'unverified', aliasFieldStates: {} };
  }
  const statusRead = ownField(source, 'status');
  const fieldRead = ownField(source, 'field');
  const fieldStateRead = ownField(source, 'fieldState');
  const valueRead = ownField(source, 'value');
  const statesRead = ownField(source, 'fieldStates');
  const aliasFieldStates = {};
  const states = statesRead.present && statesRead.status === 'present'
    && isRecord(statesRead.value) ? statesRead.value : {};
  for (const field of candidateFields) {
    const state = ownField(states, field);
    aliasFieldStates[field] = state.present && state.status === 'present'
      && typeof state.value === 'string' ? state.value : 'unverified';
  }
  if (!statusRead.present || statusRead.status !== 'present'
      || typeof statusRead.value !== 'string') {
    return { value: null, knownness: 'malformed_event_source_status',
      sourceField: null, sourceFieldState: 'unverified', aliasFieldStates };
  }
  if (statusRead.value === 'absent') {
    return { value: null, knownness: 'source_field_absent',
      sourceField: null, sourceFieldState: 'absent', aliasFieldStates };
  }
  if (statusRead.value === 'ambiguous_multiple_fields') {
    return { value: null, knownness: 'ambiguous_multiple_source_fields',
      sourceField: null, sourceFieldState: 'ambiguous_multiple_fields', aliasFieldStates };
  }
  if (statusRead.value !== 'single_field'
      || !fieldRead.present || fieldRead.status !== 'present'
      || typeof fieldRead.value !== 'string'
      || !candidateFields.includes(fieldRead.value)
      || !fieldStateRead.present || fieldStateRead.status !== 'present'
      || typeof fieldStateRead.value !== 'string'
      || !valueRead.present || valueRead.status !== 'present') {
    return { value: null, knownness: 'malformed_event_source_selection',
      sourceField: null, sourceFieldState: 'unverified', aliasFieldStates };
  }

  const raw = valueRead.value;
  const sourceField = fieldRead.value;
  const sourceFieldState = fieldStateRead.value;
  if (raw === null) {
    return { value: null, knownness: 'explicit_null',
      sourceField, sourceFieldState, aliasFieldStates };
  }
  if (valueType === 'string') {
    if (typeof raw !== 'string') {
      return { value: null, knownness: 'malformed_string_type',
        sourceField, sourceFieldState, aliasFieldStates };
    }
    if (!raw.trim()) {
      return { value: null, knownness: 'malformed_empty_string',
        sourceField, sourceFieldState, aliasFieldStates };
    }
    return { value: raw, knownness: 'observed_nonempty_string',
      sourceField, sourceFieldState, aliasFieldStates };
  }
  if (typeof raw !== 'number') {
    return { value: null, knownness: 'malformed_numeric_type',
      sourceField, sourceFieldState, aliasFieldStates };
  }
  if (!Number.isFinite(raw)) {
    return { value: null, knownness: 'malformed_non_finite_number',
      sourceField, sourceFieldState, aliasFieldStates };
  }
  if (!Number.isSafeInteger(raw)) {
    return { value: null, knownness: 'malformed_unsafe_integer',
      sourceField, sourceFieldState, aliasFieldStates };
  }
  if (raw < 0) {
    return { value: null, knownness: 'malformed_negative_number',
      sourceField, sourceFieldState, aliasFieldStates };
  }
  return { value: raw, knownness: raw === 0
    ? 'observed_numeric_zero' : 'observed_numeric_positive',
  sourceField, sourceFieldState, aliasFieldStates };
}

function normalizeActorEffectEventObservations({
  identity, matchId, observationBatch, batchCursor, rosterByKey
} = {}) {
  const logRows = new Map();
  for (const row of observationBatch.logRows) {
    if (!isRecord(row)) continue;
    const logIdRead = ownField(row, 'logId');
    if (logIdRead.present && logIdRead.status === 'present' && Number.isSafeInteger(logIdRead.value)) {
      logRows.set(logIdRead.value, row);
    }
  }
  const projected = [];
  for (const row of observationBatch.effectObservations) {
    if (!isRecord(row)) continue;
    const rowMatchId = ownField(row, 'matchId');
    const logId = ownField(row, 'logId');
    const kind = ownField(row, 'kind');
    const source = ownField(row, 'source');
    const temporalScope = ownField(row, 'temporalScope');
    if (!rowMatchId.present || rowMatchId.status !== 'present'
        || String(rowMatchId.value) !== String(matchId)
        || !logId.present || logId.status !== 'present'
        || !Number.isSafeInteger(logId.value) || logId.value < 1
        || logId.value > batchCursor.lastLogId
        || logId.value <= (batchCursor.sinceLogId ?? -1)
        || !kind.present || kind.status !== 'present'
        || !['passive', 'status'].includes(kind.value)
        || !source.present || source.status !== 'present' || source.value !== SOURCE
        || !temporalScope.present || temporalScope.status !== 'present'
        || temporalScope.value !== 'event_application_or_refresh_requires_lifecycle_reducer') continue;

    const sourceLog = logRows.get(logId.value);
    const sourceLogKind = sourceLog ? ownField(sourceLog, 'kind') : { present: false };
    const hasDetails = sourceLog ? ownField(sourceLog, 'hasDetails') : { present: false };
    if (!sourceLogKind.present || sourceLogKind.status !== 'present'
        || sourceLogKind.value !== kind.value
        || !hasDetails.present || hasDetails.status !== 'present' || hasDetails.value !== true) continue;

    const actorRead = ownField(row, 'actor');
    const targetRead = ownField(row, 'target');
    const actor = actorRead.present && actorRead.status === 'present' && isRecord(actorRead.value)
      ? actorRead.value : null;
    const target = targetRead.present && targetRead.status === 'present' && isRecord(targetRead.value)
      ? targetRead.value : null;
    const effectRead = ownField(row, 'effectSource');
    const durationRead = ownField(row, 'durationFullTurnsSource');
    const effect = normalizeEventSourceValue(
      effectRead.present && effectRead.status === 'present' ? effectRead.value : null,
      ['effect', 'curse', 'status'], 'string');
    const durationFullTurns = normalizeEventSourceValue(
      durationRead.present && durationRead.status === 'present' ? durationRead.value : null,
      ['duration_full_turns', 'duration_turns'], 'number');

    const participants = [
      { role: 'actor', source: actor, other: target },
      { role: 'target', source: target, other: actor }
    ];
    for (const participant of participants) {
      if (!participant.source) continue;
      const key = ownField(participant.source, 'key');
      const side = ownField(participant.source, 'side');
      if (!key.present || key.status !== 'present'
          || typeof key.value !== 'string' || !key.value.trim()
          || !side.present || side.status !== 'present'
          || !['ally', 'enemy'].includes(side.value)) continue;
      const mapped = rosterByKey.get(side.value + '|' + key.value);
      if (!mapped || mapped.identity.ref !== identity.ref) continue;

      let counterpartRef = null;
      let counterpartKnownness = 'other_log_participant_not_bound_to_same_response_roster';
      if (participant.other) {
        const otherKey = ownField(participant.other, 'key');
        const otherSide = ownField(participant.other, 'side');
        if (otherKey.present && otherKey.status === 'present'
            && typeof otherKey.value === 'string' && otherKey.value.trim()
            && otherSide.present && otherSide.status === 'present'
            && ['ally', 'enemy'].includes(otherSide.value)) {
          const otherMapped = rosterByKey.get(otherSide.value + '|' + otherKey.value);
          if (otherMapped) {
            counterpartRef = otherMapped.identity.ref;
            counterpartKnownness = 'matched_same_response_roster_actor';
          }
        }
      }
      projected.push({
        matchId: String(matchId),
        logId: logId.value,
        actorRef: identity.ref,
        participantRole: participant.role,
        counterpartRef,
        counterpartKnownness,
        participantSourcePath: 'new_logs[id=' + logId.value + '].details.' + participant.role,
        kind: kind.value,
        source: SOURCE,
        sourcePath: 'new_logs[id=' + logId.value + '].details.formula',
        evidenceRef: 'live-response:' + String(matchId) + ':log:' + logId.value,
        effect,
        durationFullTurns,
        temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer',
        ordering: 'response_log_id_order_not_authenticated_action_order',
        effectOwnershipKnownness: 'log_actor_and_target_roles_do_not_identify_effect_applier_or_recipient',
        decisionEligible: false,
        decisionEligibilityReason: 'source_authenticated_per_event_cursor_producer_unavailable',
        currentStatePromotion: 'forbidden_without_effect_lifecycle_reducer'
      });
    }
  }
  projected.sort((a, b) => a.logId - b.logId || a.participantRole.localeCompare(b.participantRole));
  return projected;
}

function effectEventKnownnessForDigest(observations) {
  return (Array.isArray(observations) ? observations : []).map(row => ({
    logId: row.logId,
    actorRef: row.actorRef,
    participantRole: row.participantRole,
    counterpartRef: row.counterpartRef,
    participantSourcePath: row.participantSourcePath,
    kind: row.kind,
    effect: {
      knownness: fieldKnownnessForDigest(row.effect && row.effect.knownness),
      sourceField: row.effect && row.effect.sourceField,
      sourceFieldState: fieldKnownnessForDigest(row.effect && row.effect.sourceFieldState),
      aliasFieldStates: Object.fromEntries(Object.entries(row.effect?.aliasFieldStates || {})
        .map(([field, state]) => [field, fieldKnownnessForDigest(state)]))
    },
    durationFullTurns: {
      knownness: fieldKnownnessForDigest(row.durationFullTurns && row.durationFullTurns.knownness),
      sourceField: row.durationFullTurns && row.durationFullTurns.sourceField,
      sourceFieldState: fieldKnownnessForDigest(row.durationFullTurns && row.durationFullTurns.sourceFieldState),
      aliasFieldStates: Object.fromEntries(Object.entries(row.durationFullTurns?.aliasFieldStates || {})
        .map(([field, state]) => [field, fieldKnownnessForDigest(state)]))
    },
    temporalScope: row.temporalScope,
    decisionEligible: row.decisionEligible
  }));
}

function normalizeActorSupportEventObservations({
  identity, matchId, observationBatch, batchCursor, rosterByKey
} = {}) {
  const logRows = new Map();
  for (const row of observationBatch.logRows) {
    if (!isRecord(row)) continue;
    const logIdRead = ownField(row, 'logId');
    if (logIdRead.present && logIdRead.status === 'present' && Number.isSafeInteger(logIdRead.value)) {
      logRows.set(logIdRead.value, row);
    }
  }
  const supportKinds = ['support', 'npc_support', 'heal', 'revive', 'splash', 'npc_skill_damage'];
  const projected = [];
  for (const row of observationBatch.supportObservations) {
    if (!isRecord(row)) continue;
    const rowMatchId = ownField(row, 'matchId');
    const logId = ownField(row, 'logId');
    const kind = ownField(row, 'kind');
    const source = ownField(row, 'source');
    const temporalScope = ownField(row, 'temporalScope');
    if (!rowMatchId.present || rowMatchId.status !== 'present'
        || String(rowMatchId.value) !== String(matchId)
        || !logId.present || logId.status !== 'present'
        || !Number.isSafeInteger(logId.value) || logId.value < 1
        || logId.value > batchCursor.lastLogId
        || logId.value <= (batchCursor.sinceLogId ?? -1)
        || !kind.present || kind.status !== 'present'
        || !supportKinds.includes(kind.value)
        || !source.present || source.status !== 'present' || source.value !== SOURCE
        || !temporalScope.present || temporalScope.status !== 'present'
        || temporalScope.value !== 'event_outcome_raw_detail_requires_type_specific_projection') continue;

    const sourceLog = logRows.get(logId.value);
    const sourceLogKind = sourceLog ? ownField(sourceLog, 'kind') : { present: false };
    const hasDetails = sourceLog ? ownField(sourceLog, 'hasDetails') : { present: false };
    if (!sourceLogKind.present || sourceLogKind.status !== 'present'
        || sourceLogKind.value !== kind.value
        || !hasDetails.present || hasDetails.status !== 'present' || hasDetails.value !== true) continue;

    // R246 publishes both support observations and detached log snapshots
    // in one immutable, producer-issued batch. This consumer keeps only the
    // producer's structural participant references, never its raw detail graph.
    const actorRead = ownField(row, 'actor');
    const targetRead = ownField(row, 'target');
    if (!actorRead.present || actorRead.status !== 'present'
        || !targetRead.present || targetRead.status !== 'present') continue;
    const actor = isRecord(actorRead.value) ? actorRead.value : null;
    const target = isRecord(targetRead.value) ? targetRead.value : null;
    const participants = [
      { role: 'actor', source: actor, other: target },
      { role: 'target', source: target, other: actor }
    ];
    for (const participant of participants) {
      if (!participant.source) continue;
      const key = ownField(participant.source, 'key');
      const side = ownField(participant.source, 'side');
      if (!key.present || key.status !== 'present'
          || typeof key.value !== 'string' || !key.value.trim()
          || !side.present || side.status !== 'present'
          || !['ally', 'enemy'].includes(side.value)) continue;
      const mapped = rosterByKey.get(side.value + '|' + key.value);
      if (!mapped || mapped.identity.ref !== identity.ref) continue;

      let counterpartRef = null;
      let counterpartKnownness = 'other_log_participant_not_bound_to_same_response_roster';
      if (participant.other) {
        const otherKey = ownField(participant.other, 'key');
        const otherSide = ownField(participant.other, 'side');
        if (otherKey.present && otherKey.status === 'present'
            && typeof otherKey.value === 'string' && otherKey.value.trim()
            && otherSide.present && otherSide.status === 'present'
            && ['ally', 'enemy'].includes(otherSide.value)) {
          const otherMapped = rosterByKey.get(otherSide.value + '|' + otherKey.value);
          if (otherMapped) {
            counterpartRef = otherMapped.identity.ref;
            counterpartKnownness = 'matched_same_response_roster_actor';
          }
        }
      }
      projected.push({
        matchId: String(matchId),
        logId: logId.value,
        actorRef: identity.ref,
        participantRole: participant.role,
        counterpartRef,
        counterpartKnownness,
        participantSourcePath: 'new_logs[id=' + logId.value + '].details.' + participant.role,
        kind: kind.value,
        source: SOURCE,
        sourcePath: 'new_logs[id=' + logId.value + '].details',
        evidenceRef: 'live-response:' + String(matchId) + ':log:' + logId.value,
        outcomeKnownness: 'raw_support_detail_not_projected',
        supportSemanticsKnownness: 'event_kind_not_source_qualified_mechanic_semantics',
        participantAttributionKnownness: 'log_actor_and_target_roles_do_not_identify_effect_owner_or_recipient',
        temporalScope: 'event_outcome_raw_detail_requires_type_specific_projection',
        ordering: 'response_log_id_order_not_authenticated_action_order',
        decisionEligible: false,
        decisionEligibilityReason: 'source_authenticated_per_event_cursor_producer_unavailable',
        currentStatePromotion: 'forbidden_without_type_specific_support_lifecycle_reducer'
      });
    }
  }
  projected.sort((a, b) => a.logId - b.logId || a.participantRole.localeCompare(b.participantRole));
  return projected;
}

function supportEventKnownnessForDigest(observations) {
  return (Array.isArray(observations) ? observations : []).map(row => ({
    logId: row.logId,
    actorRef: row.actorRef,
    participantRole: row.participantRole,
    counterpartRef: row.counterpartRef,
    participantSourcePath: row.participantSourcePath,
    kind: row.kind,
    outcomeKnownness: row.outcomeKnownness,
    supportSemanticsKnownness: row.supportSemanticsKnownness,
    participantAttributionKnownness: row.participantAttributionKnownness,
    temporalScope: row.temporalScope,
    decisionEligible: row.decisionEligible,
    currentStatePromotion: row.currentStatePromotion
  }));
}


function normalizeObservedEventSkillValue(skillRead, field) {
  if (!skillRead.present) return { value: null, knownness: 'skill_descriptor_projection_missing' };
  if (skillRead.status !== 'present') return { value: null, knownness: 'skill_descriptor_projection_not_own_data' };
  if (skillRead.value === null) return { value: null, knownness: 'descriptor_absent_or_null_collapsed_by_r246_projection' };
  if (!isRecord(skillRead.value)) return { value: null, knownness: 'malformed_skill_descriptor_projection' };
  const member = ownField(skillRead.value, field);
  if (!member.present) return { value: null, knownness: 'projected_skill_field_missing' };
  if (member.status !== 'present') return { value: null, knownness: 'projected_skill_field_not_own_data' };
  const raw = member.value;
  if (raw === null || raw === undefined) return { value: null, knownness: 'skill_field_absent_or_null_collapsed_by_r246_projection' };
  if (field === 'id') {
    if (typeof raw === 'string' && raw.trim()) return { value: raw, knownness: 'observed_nonempty_text' };
    if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0) {
      return { value: raw, knownness: raw === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive' };
    }
    return { value: null, knownness: 'malformed_skill_id_type_or_value' };
  }
  if (field === 'name') {
    if (typeof raw === 'string' && raw.trim()) return { value: raw, knownness: 'observed_nonempty_text' };
    return { value: null, knownness: 'malformed_skill_name_type_or_value' };
  }
  throw new TypeError('unsupported event skill descriptor field');
}

function normalizeActorObservedSkillEvents({ identity, matchId, observationBatch, batchCursor, rosterByKey } = {}) {
  const logRows = new Map();
  for (const row of observationBatch.logRows) {
    if (!isRecord(row)) continue;
    const id = ownField(row, 'logId');
    if (id.present && id.status === 'present' && Number.isSafeInteger(id.value)) logRows.set(id.value, row);
  }
  const families = [
    { rows: observationBatch.attackObservations, kinds: ['attack'], scope: 'this_exchange_only', keyField: 'unitKey', attack: true },
    { rows: observationBatch.effectObservations, kinds: ['passive', 'status'], scope: 'event_application_or_refresh_requires_lifecycle_reducer', keyField: 'key' },
    { rows: observationBatch.resourceObservations, kinds: ['advanced_resource'], scope: 'event_transition_not_inferred_current_resource', keyField: 'key' },
    { rows: observationBatch.supportObservations, kinds: ['support', 'npc_support', 'heal', 'revive', 'splash', 'npc_skill_damage'], scope: 'event_outcome_raw_detail_requires_type_specific_projection', keyField: 'key' }
  ];
  const result = [];
  for (const family of families) for (const row of family.rows) {
    if (!isRecord(row)) continue;
    const match = ownField(row, 'matchId'), id = ownField(row, 'logId');
    const source = ownField(row, 'source'), scope = ownField(row, 'temporalScope');
    if (!match.present || match.status !== 'present' || String(match.value) !== String(matchId)
        || !id.present || id.status !== 'present' || !Number.isSafeInteger(id.value)
        || id.value < 1 || id.value > batchCursor.lastLogId
        || id.value <= (batchCursor.sinceLogId ?? -1)
        || !source.present || source.status !== 'present' || source.value !== SOURCE
        || !scope.present || scope.status !== 'present' || scope.value !== family.scope) continue;
    if (family.attack) {
      const kind = ownField(row, 'observationKind'), promotion = ownField(row, 'currentStatsPromotion');
      if (!kind.present || kind.status !== 'present' || kind.value !== 'attack_exchange_formula_snapshot'
          || !promotion.present || promotion.status !== 'present'
          || promotion.value !== 'forbidden_without_newer_observation_or_explicit_state_rule') continue;
    } else {
      const kind = ownField(row, 'kind');
      if (!kind.present || kind.status !== 'present' || !family.kinds.includes(kind.value)) continue;
    }
    const log = logRows.get(id.value);
    const logKind = log ? ownField(log, 'kind') : { present: false };
    const hasDetails = log ? ownField(log, 'hasDetails') : { present: false };
    if (!logKind.present || logKind.status !== 'present' || !family.kinds.includes(logKind.value)
        || !hasDetails.present || hasDetails.status !== 'present' || hasDetails.value !== true) continue;
    if (!family.attack && ownField(row, 'kind').value !== logKind.value) continue;

    const actorRead = ownField(row, 'actor'), targetRead = ownField(row, 'target');
    const actor = actorRead.present && actorRead.status === 'present' && isRecord(actorRead.value) ? actorRead.value : null;
    const target = targetRead.present && targetRead.status === 'present' && isRecord(targetRead.value) ? targetRead.value : null;
    const skill = ownField(row, 'skill');
    const descriptorKnownness = !skill.present ? 'skill_descriptor_projection_missing'
      : skill.status !== 'present' ? 'skill_descriptor_projection_not_own_data'
        : skill.value === null ? 'descriptor_absent_or_null_collapsed_by_r246_projection'
          : isRecord(skill.value) ? 'projected_skill_descriptor_object' : 'malformed_skill_descriptor_projection';
    const skillId = normalizeObservedEventSkillValue(skill, 'id');
    const skillName = normalizeObservedEventSkillValue(skill, 'name');
    for (const participant of [
      { role: 'actor', unit: actor, other: target },
      { role: 'target', unit: target, other: actor }
    ]) {
      if (!participant.unit) continue;
      const key = ownField(participant.unit, family.keyField), side = ownField(participant.unit, 'side');
      if (!key.present || key.status !== 'present' || typeof key.value !== 'string' || !key.value.trim()
          || !side.present || side.status !== 'present' || !['ally', 'enemy'].includes(side.value)) continue;
      const mapped = rosterByKey.get(side.value + '|' + key.value);
      if (!mapped || mapped.identity.ref !== identity.ref) continue;
      let counterpartRef = null;
      let counterpartKnownness = 'other_log_participant_not_bound_to_same_response_roster';
      if (participant.other) {
        const otherKey = ownField(participant.other, family.keyField), otherSide = ownField(participant.other, 'side');
        if (otherKey.present && otherKey.status === 'present' && typeof otherKey.value === 'string' && otherKey.value.trim()
            && otherSide.present && otherSide.status === 'present' && ['ally', 'enemy'].includes(otherSide.value)) {
          const other = rosterByKey.get(otherSide.value + '|' + otherKey.value);
          if (other) { counterpartRef = other.identity.ref; counterpartKnownness = 'matched_same_response_roster_actor'; }
        }
      }
      result.push({
        schema: OBSERVED_SKILL_EVENT_SCHEMA, matchId: String(matchId), logId: id.value,
        actorRef: identity.ref, participantRole: participant.role, counterpartRef, counterpartKnownness,
        kind: logKind.value, source: SOURCE,
        sourcePath: 'new_logs[id=' + id.value + '].details.skill',
        evidenceRef: 'live-response:' + String(matchId) + ':log:' + id.value,
        skillDescriptorKnownness: descriptorKnownness, skillId, skillName,
        participantSourcePath: 'new_logs[id=' + id.value + '].details.' + participant.role,
        participantAttributionKnownness:
          'co_occurring_event_descriptor_not_attributed_to_actor_or_target_role',
        temporalScope: 'historical_event_descriptor_only_same_response',
        ordering: 'response_log_id_order_not_authenticated_action_order',
        decisionEligible: false,
        decisionEligibilityReason: 'source_authenticated_per_event_cursor_producer_unavailable',
        currentInventoryPromotion: 'forbidden_without_current_actor_skill_inventory_source'
      });
    }
  }
  result.sort((a,b) => a.logId-b.logId || a.participantRole.localeCompare(b.participantRole) || a.actorRef.localeCompare(b.actorRef));
  return result;
}

function observedSkillEventKnownnessForDigest(rows) {
  return (Array.isArray(rows) ? rows : []).map(row => ({
    schema: row.schema, logId: row.logId, actorRef: row.actorRef, participantRole: row.participantRole,
    counterpartRef: row.counterpartRef, kind: row.kind, skillDescriptorKnownness: row.skillDescriptorKnownness,
    skillId: fieldKnownnessForDigest(row.skillId && row.skillId.knownness),
    skillName: fieldKnownnessForDigest(row.skillName && row.skillName.knownness),
    participantSourcePath: row.participantSourcePath,
    participantAttributionKnownness: row.participantAttributionKnownness,
    temporalScope: row.temporalScope, ordering: row.ordering, decisionEligible: row.decisionEligible,
    currentInventoryPromotion: row.currentInventoryPromotion
  }));
}

function historicalManifestLoadoutKnownnessForDigest(evidence) {
  if (!isRecord(evidence)) return { status: 'not_observed_in_historical_manifest_context' };
  return {
    schema: evidence.schema,
    evidenceClass: evidence.evidenceClass,
    temporalScope: evidence.temporalScope,
    sourceAuthentication: evidence.sourceAuthentication,
    decisionEligible: evidence.decisionEligible,
    coverage: evidence.coverage ? {
      observedFieldCount: evidence.coverage.observedFieldCount,
      validNumericFieldCount: evidence.coverage.validNumericFieldCount,
      presentFieldCount: evidence.coverage.presentFieldCount,
      invalidFieldCount: evidence.coverage.invalidFieldCount,
      expectedFieldCount: evidence.coverage.expectedFieldCount,
      complete: evidence.coverage.complete,
      timestampStatus: evidence.coverage.timestampStatus
    } : null,
    fields: Object.fromEntries(Object.entries(evidence.fields || {}).map(([field, item]) => [field, {
      knownness: item.knownness,
      valueKnownness: item.value === null ? 'explicit_unknown_null' : 'historical_numeric_value',
      sourceField: item.sourceField,
      sourcePath: item.sourcePath
    }])),
    currentRosterComparison: evidence.currentRosterComparison ? {
      decisionEligible: evidence.currentRosterComparison.decisionEligible,
      fields: Object.fromEntries(Object.entries(evidence.currentRosterComparison.fields || {})
        .map(([field, item]) => [field, {
          historicalKnownness: item.historicalKnownness,
          currentKnownness: item.currentKnownness,
          currentSourcePath: item.currentSourcePath || null
        }]))
    } : null
  };
}

function validateObservationBatch(batch, matchId) {
  if (!isRecord(batch) || batch.schemaVersion !== '1.3.0'
      || batch.source !== SOURCE
      || String(batch.matchId) !== String(matchId)
      || !Number.isSafeInteger(batch.turnNo) || batch.turnNo < 0
      || !Number.isSafeInteger(batch.lastLogId) || batch.lastLogId < 0
      || !Array.isArray(batch.rosterState) || !Array.isArray(batch.attackObservations)
      || !Array.isArray(batch.resourceObservations) || !Array.isArray(batch.effectObservations)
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
  for (const field of [...ENGINE_PROFILE_FIELDS, ...AUXILIARY_PROFILE_FIELDS]) {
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

function projectTypedExchangeFields(source, sourcePathBase, sourceFieldMap, subjectRoles = null) {
  const projected = {};
  if (!isRecord(source) || typeof sourcePathBase !== 'string' || !isRecord(sourceFieldMap)) {
    return projected;
  }
  for (const [field, value] of Object.entries(source)) {
    const valueType = typeof value;
    if (!['number', 'boolean', 'string'].includes(valueType)) continue;
    if (valueType === 'number' && !Number.isFinite(value)) continue;
    if (valueType === 'string' && !value.trim()) continue;
    const sourceField = ownField(sourceFieldMap, field);
    if (!sourceField.present || sourceField.status !== 'present'
        || typeof sourceField.value !== 'string' || !sourceField.value.trim()) continue;
    const item = {
      value,
      knownness: valueType === 'boolean'
        ? (value ? 'observed_boolean_true' : 'observed_boolean_false')
        : valueType === 'string' ? 'observed_nonempty_text'
          : value === 0 ? 'observed_numeric_zero' : 'observed_numeric',
      temporalScope: 'this_exchange_only',
      sourceField: sourceField.value,
      sourcePath: sourcePathBase + '.' + sourceField.value
    };
    const subjectRole = subjectRoles ? ownField(subjectRoles, field) : { present: false };
    if (subjectRole.present && subjectRole.status === 'present'
        && ['actor', 'target'].includes(subjectRole.value)) {
      item.subjectRole = subjectRole.value;
    }
    projected[field] = item;
  }
  return projected;
}

function projectExchangeCombatStatBreakdown(observation, role, unitRef) {
  const sectionName = role === 'actor' ? 'actorCombatStats' : 'targetCombatStats';
  const sectionRead = ownField(observation, sectionName);
  const section = sectionRead.present && sectionRead.status === 'present'
      && isRecord(sectionRead.value) ? sectionRead.value : {};
  const schemaFields = LiveCombatStatObservationR246.EXCHANGE_COMBAT_STAT_COMPONENT_FIELDS[role] || [];
  const fields = schemaFields.map(spec => {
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
    observedNumericFieldCount: fields.filter(row => row.evidenceClass === 'observed_context').length,
    fields
  };
}

function exchangeStatBreakdownKnownnessForDigest(observations) {
  return (observations || []).map(observation => ({
    unitRef: observation.unitRef,
    logId: observation.logId,
    role: observation.role,
    schema: observation.schema,
    fields: observation.fields.map(row => ({
      componentPath: row.componentPath,
      sourceField: row.sourceField,
      knownness: fieldKnownnessForDigest(row.knownness),
      sourceValueType: row.sourceValueType
    }))
  }));
}

function makeExchangeObservation(observation, role, unitRef) {
  const profile = profileChannelsForObservation(observation, role);
  const combatStatBreakdown = projectExchangeCombatStatBreakdown(observation, role, unitRef);
  const skill = ownField(observation, 'skill');
  const skillRecord = skill.present && skill.status === 'present' && isRecord(skill.value)
    ? skill.value : {};
  const skillName = ownField(skillRecord, 'name');
  const logId = observation.logId;
  const evidenceRef = 'live-response:' + observation.matchId + ':log:' + logId;
  const safeEvidence = {
    matchId: observation.matchId,
    logId,
    unitRef,
    role,
    source: SOURCE,
    sourcePath: 'new_logs[id=' + logId + '].details.formula',
    channels: profile.channels,
    combatStatBreakdown,
    resolution: projectTypedExchangeFields(
      observation.resolution,
      'new_logs[id=' + logId + '].details.formula.resolution',
      LiveCombatStatObservationR246.RESOLUTION_FIELDS,
      EXCHANGE_RESOLUTION_SUBJECT_ROLES),
    exchange: projectTypedExchangeFields(
      observation.exchange,
      'new_logs[id=' + logId + '].details.formula.exchange',
      LiveCombatStatObservationR246.EXCHANGE_FIELDS),
    skillName: skillName.present && skillName.status === 'present'
      && typeof skillName.value === 'string' ? skillName.value : null
  };
  return {
    matchId: observation.matchId,
    logId,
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
      || !['ally', 'enemy'].includes(sideRead.value)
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
  return read.value.filter(value => typeof value === 'string');
}

function makeDirectCombatStatObservations(unit, identity, matchId, observationBatch) {
  const valuesRead = ownField(unit, 'combatStatValues');
  const statesRead = ownField(unit, 'combatStatFieldStates');
  const values = valuesRead.present && valuesRead.status === 'present' && isRecord(valuesRead.value)
    ? valuesRead.value : {};
  const states = statesRead.present && statesRead.status === 'present' && isRecord(statesRead.value)
    ? statesRead.value : {};
  const fieldsPresent = new Set(currentStatFieldPresence(unit));
  return DIRECT_COMBAT_STAT_FIELDS.map(field => {
    const listedPresent = fieldsPresent.has(field);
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
  for (const field of ENGINE_PROFILE_FIELDS) {
    const candidates = CURRENT_PROFILE_SOURCE_FIELDS[field] || [];
    const present = candidates.filter(candidate => Object.prototype.hasOwnProperty.call(values, candidate));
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
  const missingEngineFields = ENGINE_PROFILE_FIELDS.filter(field =>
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
  if ([
    'observed_numeric_zero', 'observed_numeric_positive', 'observed_numeric_negative',
    'number_zero', 'number_positive', 'number_negative'
  ].includes(knownness)) return 'observed_numeric';
  if ([
    'observed_boolean_true', 'observed_boolean_false', 'boolean_true', 'boolean_false'
  ].includes(knownness)) return 'observed_boolean';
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

function mechanicStateKnownnessForDigest(rows) {
  return (Array.isArray(rows) ? rows : []).map(row => ({
    field: row.field,
    sourceField: row.sourceField || row.field,
    sourcePath: row.sourcePath || null,
    sourceFieldState: fieldKnownnessForDigest(row.sourceFieldState),
    temporalScope: row.temporalScope || null,
    knownness: rowKnownnessForDigest(row),
    evidenceClass: row.evidenceClass || 'unknown'
  }));
}

function normalizeCurrentStatusObservations(unit, identity, matchId, observationBatch) {
  const expectedPaths = Object.fromEntries(CURRENT_STATUS_FIELDS.map(field => [
    field, 'teams.' + identity.side + '.players_by_num.' + identity.slot + '.' + field
  ]));
  const read = ownField(unit, 'statusObservations');
  const rows = read.present && read.status === 'present' && Array.isArray(read.value) ? read.value : [];
  const byField = new Map();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const field = ownField(row, 'field');
    if (!field.present || field.status !== 'present' || !CURRENT_STATUS_FIELDS.includes(field.value)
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
        if (value === null && (['absent', 'inherited', 'accessor', 'reflection_error',
          'prototype_cycle', 'prototype_depth_limit'].includes(knownnessRead.value)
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
  return CURRENT_STATUS_FIELDS.map(field => byField.get(field) || ({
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
  const expectedPaths = Object.fromEntries(MECHANIC_STATE_FIELDS.map(field => [
    field, 'teams.' + identity.side + '.players_by_num.' + identity.slot + '.' + field
  ]));
  const read = ownField(unit, 'mechanicStateObservations');
  const rows = read.present && read.status === 'present' && Array.isArray(read.value) ? read.value : [];
  const byField = new Map();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const field = ownField(row, 'field');
    if (!field.present || field.status !== 'present' || !MECHANIC_STATE_FIELDS.includes(field.value)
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
    let knownness = 'malformed_or_unbound_mechanic_state_observation';
    if (identityBound && knownnessRead.present && knownnessRead.status === 'present'
        && sourceStateRead.present && sourceStateRead.status === 'present'
        && typeof knownnessRead.value === 'string') {
      if (!valueRead.present || valueRead.status !== 'present') {
        // Preserve the adapter's descriptor-derived state even when an absent,
        // inherited or accessor field has no transferable value.
        knownness = knownnessRead.value;
      } else {
        const candidate = valueRead.value;
        const valueType = MECHANIC_STATE_VALUE_TYPES[name];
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
        if (value === null && (['absent', 'inherited', 'accessor', 'reflection_error',
          'prototype_cycle', 'prototype_depth_limit'].includes(knownnessRead.value)
          || knownnessRead.value.startsWith('malformed_'))) knownness = knownnessRead.value;
      }
    }
    byField.set(name, {
      field: name, sourceField: name, value, knownness,
      sourceFieldState: sourceStateRead.present && sourceStateRead.status === 'present'
        && typeof sourceStateRead.value === 'string' ? sourceStateRead.value : 'unverified',
      evidenceClass: value === null ? 'unknown' : 'observed_context',
      temporalScope: 'current_same_response_roster',
      sourcePath: expectedPaths[name], matchId: String(matchId),
      turnNo: observationBatch.turnNo, observedAtLogId: observationBatch.lastLogId, decisionEligible: false
    });
  }
  return MECHANIC_STATE_FIELDS.map(field => byField.get(field) || ({ sourceField: field,
    field, value: null,
    knownness: read.present && read.status === 'present'
      ? 'missing_adapter_mechanic_state_observation_row' : 'mechanic_state_observations_not_available',
    sourceFieldState: 'not_observed', evidenceClass: 'unknown',
    temporalScope: 'current_same_response_roster', sourcePath: expectedPaths[field],
    matchId: String(matchId), turnNo: observationBatch.turnNo,
    observedAtLogId: observationBatch.lastLogId, decisionEligible: false
  }));
}

function makeR173EngineRosterProjection(actor) {
  const profile = actor.currentPrivateProfile.profileValues || {};
  const publicState = actor.publicState || {};
  const statusByField = new Map((actor.statusObservations || []).map(row => [row.field, row]));
  const mechanicByField = new Map((actor.mechanicStateObservations || []).map(row => [row.field, row]));
  const reviveShieldAmountRow = statusByField.get('reviveShieldAmount');
  const reviveShieldTurnsRow = statusByField.get('reviveShieldTurns');
  const reviveShieldAmountKnown = Boolean(reviveShieldAmountRow
    && ['observed_numeric_zero', 'observed_numeric_positive'].includes(reviveShieldAmountRow.knownness)
    && typeof reviveShieldAmountRow.value === 'number'
    && Number.isFinite(reviveShieldAmountRow.value) && reviveShieldAmountRow.value >= 0);
  const reviveShieldTurnsKnown = Boolean(reviveShieldTurnsRow
    && ['observed_numeric_zero', 'observed_numeric_positive'].includes(reviveShieldTurnsRow.knownness)
    && Number.isSafeInteger(reviveShieldTurnsRow.value) && reviveShieldTurnsRow.value >= 0);
  const currentFieldEvidence = Object.fromEntries(
    ['resource', 'resourceMax', 'resourceName', 'tokens', 'tokensMax'].map(field => {
      const row = publicState[field] || {};
      const value = row.value === undefined ? null : row.value;
      const knownness = field === 'resourceName'
        ? (typeof value === 'string' && value.trim() ? 'observed_nonempty_string'
          : row.knownness || 'resource_name_not_observed')
        : row.knownness || 'not_observed';
      return [field, {
        value, knownness, sourcePath: row.sourcePath || null,
        temporalScope: row.temporalScope || 'current_same_response_roster'
      }];
    })
  );
  const resourceRow = currentFieldEvidence.resource;
  const resourceMaxRow = currentFieldEvidence.resourceMax;
  const tokensRow = currentFieldEvidence.tokens;
  const tokensMaxRow = currentFieldEvidence.tokensMax;
  const validCurrentNumber = row => Boolean(row
    && ['observed_numeric_zero', 'observed_numeric_positive'].includes(row.knownness)
    && typeof row.value === 'number' && Number.isFinite(row.value) && row.value >= 0);
  const validPositiveNumber = row => validCurrentNumber(row) && row.value > 0;
  const validCurrentInteger = row => validCurrentNumber(row) && Number.isSafeInteger(row.value);
  const validPositiveInteger = row => validCurrentInteger(row) && row.value > 0;
  const resourcePairWithinMaximum = validCurrentNumber(resourceRow)
    && validPositiveNumber(resourceMaxRow) && resourceRow.value <= resourceMaxRow.value;
  const tokenPairWithinMaximum = validCurrentInteger(tokensRow)
    && validPositiveInteger(tokensMaxRow) && tokensRow.value <= tokensMaxRow.value;
  const mechanicStateValues = Object.fromEntries(MECHANIC_STATE_FIELDS.map(field => {
    const row = mechanicByField.get(field);
    const valueType = MECHANIC_STATE_VALUE_TYPES[field];
    const valid = valueType === 'boolean'
      ? typeof row?.value === 'boolean'
        && ['observed_boolean_true', 'observed_boolean_false'].includes(row.knownness)
      : typeof row?.value === 'number' && Number.isSafeInteger(row.value) && row.value >= 0
        && ['observed_numeric_zero', 'observed_numeric_positive'].includes(row.knownness);
    return [field, valid ? row.value : undefined];
  }));
  const observed = {
    id: 'game-client:' + actor.side + ':' + encodeURIComponent(actor.slot),
    side: actor.side,
    position: /^[1-5]$/.test(String(actor.slot)) ? Number(actor.slot) : null,
    class: publicState.class?.value,
    chaosMarks: mechanicStateValues.chaosMarks,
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
    stunTurns: mechanicStateValues.stunTurns,
    burnTurns: mechanicStateValues.burnTurns,
    burnDamagePenaltyActive: mechanicStateValues.burnDamagePenaltyActive,
    burnActionPending: mechanicStateValues.burnActionPending,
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
  for (const field of absentLayers) observed[field] = undefined;
  if (reviveShieldAmountKnown) observed.reviveShieldAmount = reviveShieldAmountRow.value;
  if (reviveShieldTurnsKnown) observed.reviveShieldTurns = reviveShieldTurnsRow.value;
  const missingNativeFields = R173_NATIVE_REQUIRED_FIELDS.filter(field => {
    const value = observed[field];
    if (field === 'id' || field === 'side' || field === 'class' || field === 'advancedResourceName') {
      return typeof value !== 'string' || value.trim() === '';
    }
    if (field === 'position') return !Number.isSafeInteger(value) || value < 1 || value > 5;
    if (['chaosMarks', 'stunTurns', 'burnTurns', 'reviveShieldTurns', 'tokens'].includes(field)) {
      return !Number.isSafeInteger(value) || value < 0;
    }
    if (field === 'burnDamagePenaltyActive' || field === 'burnActionPending') {
      return typeof value !== 'boolean';
    }
    if (field === 'tokensMax') return !Number.isSafeInteger(value) || value <= 0;
    if (field === 'resourceMax') return typeof value !== 'number' || !Number.isFinite(value) || value <= 0;
    return typeof value !== 'number' || !Number.isFinite(value) || value < 0;
  });
  const profileMissing = actor.currentPrivateProfile.missingEngineFields.slice();
  const poisonTurnsRow = statusByField.get('poisonTurns');
  const poisonedRow = statusByField.get('poisoned');
  const bleedStacksRow = statusByField.get('bleedStacks');
  const bleedTurnsRow = statusByField.get('bleedTurns');
  const validNonnegativeClock = row => Boolean(row
    && ['observed_numeric_zero', 'observed_numeric_positive'].includes(row.knownness)
    && Number.isSafeInteger(row.value) && row.value >= 0);
  const validPoisonFlag = row => Boolean(row
    && ['observed_boolean_true', 'observed_boolean_false'].includes(row.knownness)
    && typeof row.value === 'boolean');
  // Inherited members are not own Engine inputs. Poison may therefore use its
  // other valid representation; own accessors and malformed members fail closed.
  const poisonFieldAbsent = row => Boolean(row && ['absent', 'inherited'].includes(row.knownness));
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
    && ['observed_numeric_zero', 'observed_numeric_positive'].includes(bleedStacksRow.knownness)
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
  for (const field of MECHANIC_STATE_FIELDS) {
    if (mechanicStateValues[field] !== undefined) engineStatusFields[field] = mechanicStateValues[field];
  }
  const missingStatusGroups = [
    ...(poisonStatusMissing ? ['poisonStatus'] : []),
    ...(bleedStatusMissing ? ['bleedStatus'] : []),
    ...(reviveShieldMissing ? ['reviveShield'] : [])
  ];
  const rawMissingStatusFields = CURRENT_STATUS_FIELDS.filter(field => {
    const row = statusByField.get(field);
    return !row || row.value === null;
  });
  const mechanicStateMissingFields = MECHANIC_STATE_FIELDS.filter(field =>
    mechanicStateValues[field] === undefined);
  const mechanicStateCoverage = {
    schema: 'veyra.r246_current_mechanic_state_projection.v1',
    observedFieldCount: MECHANIC_STATE_FIELDS.length - mechanicStateMissingFields.length,
    requiredFieldCount: MECHANIC_STATE_FIELDS.length,
    complete: mechanicStateMissingFields.length === 0,
    missingFields: mechanicStateMissingFields,
    fields: (actor.mechanicStateObservations || []).map(row => ({
      field: row.field, sourceField: row.sourceField, value: row.value,
      knownness: row.knownness, sourceFieldState: row.sourceFieldState,
      sourcePath: row.sourcePath, evidenceClass: row.evidenceClass,
      temporalScope: row.temporalScope, decisionEligible: false
    }))
  };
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
    fields: (actor.statusObservations || []).map(row => ({
      field: row.field, value: row.value, knownness: row.knownness,
      sourceFieldState: row.sourceFieldState, sourcePath: row.sourcePath
    }))
  };
  const missingRequiredFields = [...new Set([...missingNativeFields, ...missingStatusGroups])];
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
    nativeCombatant: {
      schema: 'veyra.native_transition.combatant_contract.v2',
      requiredFields: R173_NATIVE_REQUIRED_FIELDS.slice(),
      missingFields: missingNativeFields,
      observedValues: Object.fromEntries(Object.entries(observed)
        .filter(([, value]) => value !== undefined && value !== null)),
      fieldEvidence: currentFieldEvidence,
      sourceFieldStates: {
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
            ? 'malformed_tokens_above_or_invalid_maximum' : 'incomplete_token_pair',
        ...Object.fromEntries(MECHANIC_STATE_FIELDS.map(field => [
          field, mechanicByField.get(field)?.sourceFieldState || 'not_observed'
        ]))
      },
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
    scenarioBlockers: R173_SCENARIO_BLOCKERS.slice(),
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
      ? currentProfile.missingEngineFields.slice() : ENGINE_PROFILE_FIELDS.slice(),
    profileComplete: Boolean(currentProfile.missingEngineFields && currentProfile.missingEngineFields.length === 0),
    engineRosterReady: engineRosterProjection.engineRosterReady,
    simulatable: engineRosterProjection.engineRosterReady,
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    evidenceRefs: currentProfile.profileEvidenceRevision ? ['current-roster:' + unitRef] : []
  };
}


function makeHistoricalManifestBuildHypothesis(unitRef, evidence, currentObservedStatRevision) {
  if (!isRecord(evidence)
      || evidence.evidenceClass !== 'simulator_assumption'
      || evidence.sourceAuthentication !== 'caller_supplied_r439_capture_ledger_unverified'
      || evidence.decisionEligible !== false
      || evidence.temporalScope !== 'historical_first_seen_match_manifest_only'
      || evidence.currentProfilePromotion
        !== 'forbidden_without_field_time_and_same_actor_lifecycle_reconstruction'
      || typeof evidence.revision !== 'string'
      || !/^[0-9a-f]{64}$/.test(evidence.revision)
      || typeof evidence.evidenceRef !== 'string'
      || typeof currentObservedStatRevision !== 'string'
      || !/^[0-9a-f]{64}$/.test(currentObservedStatRevision)
      || !isRecord(evidence.fields)) return null;

  const dimensionGroups = [];
  let numericFieldCount = 0;
  for (const path of [...new Set(HISTORICAL_BUILD_DIMENSION_FIELD_SPECS.map(row => row.path))]) {
    const fields = {};
    for (const spec of HISTORICAL_BUILD_DIMENSION_FIELD_SPECS.filter(row => row.path === path)) {
      const sourceSpec = HISTORICAL_MANIFEST_LOADOUT_FIELDS.find(row => row.field === spec.field);
      if (!sourceSpec) return null;
      const fieldRead = ownField(evidence.fields, spec.field);
      if (!fieldRead.present || fieldRead.status !== 'present' || !isRecord(fieldRead.value)) return null;
      const field = fieldRead.value;
      const valueRead = ownField(field, 'value');
      const knownnessRead = ownField(field, 'knownness');
      const sourceFieldRead = ownField(field, 'sourceField');
      const sourcePathRead = ownField(field, 'sourcePath');
      const temporalScopeRead = ownField(field, 'temporalScope');
      const timestampStatusRead = ownField(field, 'fieldTimestampStatus');
      const expectedPath = 'matches.d.roster[' + unitRef + '].loadout.' + sourceSpec.sourceField;
      if (!valueRead.present || valueRead.status !== 'present'
          || !knownnessRead.present || knownnessRead.status !== 'present'
          || typeof knownnessRead.value !== 'string'
          || !knownnessRead.value.startsWith('historical_')
          || !sourceFieldRead.present || sourceFieldRead.status !== 'present'
          || sourceFieldRead.value !== sourceSpec.sourceField
          || !sourcePathRead.present || sourcePathRead.status !== 'present'
          || sourcePathRead.value !== expectedPath
          || !temporalScopeRead.present || temporalScopeRead.status !== 'present'
          || temporalScopeRead.value !== 'historical_first_seen_match_manifest_only'
          || !timestampStatusRead.present || timestampStatusRead.status !== 'present'
          || timestampStatusRead.value !== 'no_field_specific_observation_timestamp') return null;

      const numeric = knownnessRead.value === 'historical_numeric_zero'
        || knownnessRead.value === 'historical_numeric_nonzero';
      if (numeric) {
        if (typeof valueRead.value !== 'number' || !Number.isFinite(valueRead.value)
            || (knownnessRead.value === 'historical_numeric_zero' && valueRead.value !== 0)
            || (knownnessRead.value === 'historical_numeric_nonzero' && valueRead.value === 0)) return null;
        numericFieldCount += 1;
      } else if (valueRead.value !== null) {
        return null;
      }
      fields[spec.field] = {
        value: valueRead.value,
        knownness: knownnessRead.value,
        sourceField: sourceFieldRead.value,
        sourcePath: sourcePathRead.value,
        temporalScope: temporalScopeRead.value,
        fieldTimestampStatus: timestampStatusRead.value
      };
    }
    dimensionGroups.push({ path, fields });
  }

  // A historical bundle is useful only when it contains at least one numeric
  // field. Missing/invalid/explicit-zero states remain distinct within it.
  if (numericFieldCount === 0) return null;
  const hypothesis = {
    schema: LATENT_BUILD_HYPOTHESIS_SCHEMA,
    id: 'historical-manifest-build-context-' + evidence.revision.slice(0, 16),
    actorRef: unitRef,
    matchId: evidence.matchId,
    evidenceClass: 'simulator_assumption',
    sourceAuthentication: evidence.sourceAuthentication,
    temporalScope: 'historical_first_seen_match_manifest_only',
    selectionBasis: 'same_match_manifest_observer_anchor_and_exact_side_slot_join_historical_context_only',
    sourceEventChronologyAuthenticated: false,
    dimensions: dimensionGroups,
    coverage: stableValue(evidence.coverage),
    currentRosterComparison: stableValue(evidence.currentRosterComparison || null),
    currentProfilePromotion: 'forbidden_without_field_time_and_same_actor_lifecycle_reconstruction',
    decisionEligible: false,
    simulatable: false,
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    evidenceRef: evidence.evidenceRef,
    sourceRevision: evidence.revision,
    currentObservedStatRevision,
    currentObservedStatRevisionMeaning:
      'digest_of_current_same_response_profile_channels_and_direct_combat_stat_observations_not_a_loadout_revision'
  };
  hypothesis.revision = sha256(hypothesis);
  return hypothesis;
}

function makeOpponentLatentBuildState({
  unitRef, matchId, turnNo, lastLogId, unobservedPrivateDimensions,
  historicalEvidence, currentObservedStatRevision
}) {
  const currentDimensions = unobservedPrivateDimensions.map(row => ({
    path: row.path,
    value: null,
    knownness: row.knownness,
    evidenceClass: row.evidenceClass,
    temporalScope: 'current_same_response_private_state',
    sourcePath: null,
    decisionEligible: false
  }));
  if (typeof currentObservedStatRevision !== 'string'
      || !/^[0-9a-f]{64}$/.test(currentObservedStatRevision)) {
    throw new TypeError('currentObservedStatRevision must bind the exact same-response actor stat snapshot');
  }
  const historicalHypothesis = makeHistoricalManifestBuildHypothesis(
    unitRef, historicalEvidence, currentObservedStatRevision);
  const state = {
    schema: LATENT_BUILD_STATE_SCHEMA,
    actorRef: unitRef,
    matchId: String(matchId),
    responseCursor: { turnNo, lastLogId },
    currentObservedStatRevision,
    currentObservedStatRevisionMeaning:
      'digest_of_current_same_response_profile_channels_and_direct_combat_stat_observations_not_a_loadout_revision',
    currentLoadoutRevision: {
      value: null,
      knownness: 'not_exposed_in_current_source_contract'
    },
    status: historicalHypothesis
      ? 'current_private_build_unobserved_with_historical_context'
      : 'current_private_build_unobserved',
    currentDimensions,
    hypotheses: historicalHypothesis ? [historicalHypothesis] : [],
    currentProfilePromotion: 'forbidden_without_same_response_current_source_or_time_ordered_lifecycle_reconstruction',
    decisionEligible: false,
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned'
  };
  state.revision = sha256(state);
  return state;
}

function makeHistoricalManifestLoadoutAlternative(
  unitRef, currentPrivateProfile, evidence, currentObservedStatRevision
) {
  if (!isRecord(evidence) || evidence.evidenceClass !== 'simulator_assumption'
      || evidence.decisionEligible !== false
      || evidence.temporalScope !== 'historical_first_seen_match_manifest_only'
      || evidence.currentProfilePromotion
        !== 'forbidden_without_field_time_and_same_actor_lifecycle_reconstruction'
      || !isRecord(evidence.fields) || typeof evidence.revision !== 'string'
      || typeof evidence.evidenceRef !== 'string'
      || typeof currentObservedStatRevision !== 'string'
      || !/^[0-9a-f]{64}$/.test(currentObservedStatRevision)) return null;
  return {
    id: 'historical-first-seen-manifest-loadout-context',
    unitRef,
    kind: 'historical_manifest_loadout_context',
    evidenceClass: 'simulator_assumption',
    temporalScope: 'historical_first_seen_match_manifest_only',
    assumption: 'The exact structural actor and manifest observer anchor match, but these first-seen base-component values have no field-specific timestamp or intervening lifecycle reconstruction. They may describe an earlier build only; they do not replace current same-response profile values.',
    selectionBasis: 'same_match_manifest_observer_anchor_and_exact_side_slot_join_historical_context_only',
    sourceEventChronologyAuthenticated: false,
    decisionEligible: false,
    currentProfilePromotion: 'forbidden_without_field_time_and_same_actor_lifecycle_reconstruction',
    profileValues: { ...(currentPrivateProfile.profileValues || {}) },
    missingEngineFields: currentPrivateProfile.missingEngineFields.slice(),
    profileComplete: false,
    engineRosterReady: false,
    simulatable: false,
    historicalLoadoutProfile: stableValue(evidence.fields),
    historicalLoadoutCoverage: stableValue(evidence.coverage),
    historicalLoadoutCurrentRosterComparison: stableValue(evidence.currentRosterComparison || null),
    historicalLoadoutEvidenceRevision: evidence.revision,
    historicalLoadoutCurrentRosterComparisonRevision: evidence.currentRosterComparison?.revision || null,
    evidenceRefs: [evidence.evidenceRef],
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    latentBuildHypothesis: makeHistoricalManifestBuildHypothesis(
      unitRef, evidence, currentObservedStatRevision)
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
  for (const field of ENGINE_PROFILE_FIELDS) {
    const currentChannel = currentPrivateProfile.channels[field];
    // Only a truly absent current-profile channel may be conditionally filled.
    // Malformed or otherwise source-present fields remain untouched.
    if (!isRecord(currentChannel)
        || currentChannel.knownness !== 'not_observed_as_current_profile') continue;
    let selected = null;
    for (const exchange of exchangeObservations) {
      if (!isRecord(exchange) || exchange.unitRef !== unitRef
          || String(exchange.matchId) !== String(matchId)
          || !Number.isSafeInteger(exchange.logId) || exchange.logId < 1
          || exchange.logId > batchCursor.lastLogId
          || exchange.logId <= (batchCursor.sinceLogId ?? -1)
          || !['actor', 'target'].includes(exchange.role)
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
          || !['observed_numeric_zero', 'observed_numeric_positive'].includes(knownnessRead.value)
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

  const conditionalFields = Object.keys(exchangeFieldEvidence).sort();
  if (conditionalFields.length === 0) return null;
  const profileValues = { ...(currentPrivateProfile.profileValues || {}) };
  const profileChannels = { ...currentPrivateProfile.channels };
  for (const field of conditionalFields) {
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
  const missingEngineFields = ENGINE_PROFILE_FIELDS.filter(field =>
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
  const selectedLogIds = [...new Set(conditionalFields.map(field =>
    exchangeFieldEvidence[field].logId))].sort((a, b) => a - b);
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
    evidenceRefs: [...new Set(conditionalFields.map(field =>
      exchangeFieldEvidence[field].evidenceRef))].sort()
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
  for (const exchange of exchangeObservations) {
    if (!isRecord(exchange) || exchange.unitRef !== unitRef
        || String(exchange.matchId) !== String(matchId)
        || !Number.isSafeInteger(exchange.logId) || exchange.logId < 1
        || exchange.logId > batchCursor.lastLogId
        || exchange.logId <= (batchCursor.sinceLogId ?? -1)
        || !['actor', 'target'].includes(exchange.role)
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
    for (const field of ENGINE_PROFILE_FIELDS) {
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
          || !['observed_numeric_zero', 'observed_numeric_positive'].includes(knownnessRead.value)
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
      candidates.push({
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
  if (new Set(candidates.map(row => row.logId)).size < 2) return [];

  candidates.sort((a, b) => a.logId - b.logId || a.role.localeCompare(b.role)
    || a.evidenceSha256.localeCompare(b.evidenceSha256));
  return candidates.map(candidate => {
    const profileValues = { ...(currentPrivateProfile.profileValues || {}) };
    const profileChannels = { ...currentPrivateProfile.channels };
    for (const [field, evidence] of Object.entries(candidate.exchangeFieldEvidence)) {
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
    const missingEngineFields = ENGINE_PROFILE_FIELDS.filter(field =>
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
      missingRequiredFields: [...new Set([
        ...(projectedProfile.missingRequiredFields || []), readinessMarker
      ])],
      nativeCombatant: projectedProfile.nativeCombatant
        ? {
          ...projectedProfile.nativeCombatant,
          missingFields: [...new Set([
            ...(projectedProfile.nativeCombatant.missingFields || []), readinessMarker
          ])]
        } : projectedProfile.nativeCombatant,
      scenarioDecisionReady: false,
      scenarioDecisionReadiness: 'not_ready_exchange_snapshot_not_decision_time_state',
      scenarioBlockers: [...new Set([
        ...(projectedProfile.scenarioBlockers || []),
        'exchange_snapshot_not_current_roster_profile'
      ])]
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
      || !['legacy', 'rich_base', 'rich_advanced'].includes(descriptorSchema.value)
      || !rawDescriptor.present || rawDescriptor.status !== 'present' || !isRecord(rawDescriptor.value)
      || !sourceFields.present || sourceFields.status !== 'present'
      || !Array.isArray(sourceFields.value)
      || sourceFields.value.some(field => typeof field !== 'string' || !field.trim())) {
    throw new TypeError(label + ' has an unsupported schema or malformed source descriptor');
  }
  const raw = rawDescriptor.value;
  const sourcePresent = new Set(sourceFields.value);
  const fields = {};
  for (const spec of SKILL_DESCRIPTOR_FIELD_SPECS) {
    const sourceField = spec.sourceFields.find(field => sourcePresent.has(field));
    const sourcePath = sourceField ? 'me.skills[' + index + '].' + sourceField : null;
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
        sourceValueType: 'absent'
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
        sourceValueType: 'unavailable'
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
          || valueRead.value.some(item => typeof item !== 'string' || !item.trim())) {
        knownness = 'malformed_normalized_string_array';
      } else {
        value = valueRead.value.slice();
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
      temporalScope: 'current_same_response_actor_inventory',
      evidenceClass: knownness.startsWith('observed_') ? 'observed_context' : 'unknown',
      evidenceRef,
      decisionEligible: false
    };
  }

  const knownSourceFields = new Set(SKILL_DESCRIPTOR_SOURCE_FIELDS);
  const unmodeledSourceFields = [...sourcePresent]
    .filter(field => !knownSourceFields.has(field))
    .sort();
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
  actorSide,
  actorRef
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
  if (typeof actorRef !== 'string' || !actorRef.startsWith(actorSide + ':')
      || !actorRef.slice(actorSide.length + 1).trim()) {
    throw new TypeError('controlled actor skill inventory requires the exact normalized structural actor reference');
  }
  if (!isRecord(observation)
      || observation.schemaVersion !== '1.0.0'
      || observation.source !== 'r244_normalized_me_skills'
      || observation.sourceEndpoint !== 'pvp_battle_state.php'
      || observation.sourcePath !== 'me.skills'
      || observation.temporalScope !== 'current_same_response_actor_inventory'
      || !Array.isArray(observation.skills)
      || !['empty_array', 'nonempty_array'].includes(observation.sourceFieldState)
      || ((observation.sourceFieldState === 'empty_array') !== (observation.skills.length === 0))
      || String(observation.matchId) !== String(matchId)
      || observation.turnNo !== turnNo
      || observation.lastLogId !== lastLogId
      || observation.actorUnitKey !== actorUnitKey
      || observation.actorSide !== actorSide) {
    throw new TypeError('controlled actor skill inventory must bind the same R244 response, match, turn, log watermark, actor and side');
  }
  const skills = observation.skills.map((skill, index) => {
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
    for (const field of ['id', 'name', 'target', 'cost', 'resource_cost',
      'requires_full_resource', 'advanced_skill_id']) {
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
    actorRef,
    descriptorProjectionSchema: SKILL_DESCRIPTOR_PROJECTION_SCHEMA,
    decisionEligible: false,
    serverActionAcceptance: 'not_established_by_skill_descriptor',
    skills
  };
  const normalizedInventory = {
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
    actorRef,
    decisionEligible: false,
    serverActionAcceptance: 'not_established_by_skill_descriptor',
    inventoryRevision: sha256(safeEnvelope),
    evidenceRef: 'live-response:' + String(matchId) + ':me.skills@last_log_id:' + lastLogId,
    skills
  };
  freezeOwnDataGraph(normalizedInventory);
  NORMALIZED_CURRENT_ACTOR_SKILL_INVENTORY_CAPABILITIES.set(
    normalizedInventory, sha256(normalizedInventory)
  );
  return normalizedInventory;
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

  const matches = snapshot.actors.filter(row => isRecord(row)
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
      || !['missing', 'null', 'malformed_type', 'empty_array', 'nonempty_array']
        .includes(effectsFieldState.value)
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
    effects = effectsRead.value.map((effect, index) => {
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
      for (const field of EFFECT_SOURCE_FIELDS) {
        const sourceStateRead = ownField(sourceStatesRead.value, field);
        const valueRead = ownField(effect, field);
        const sourceFieldState = sourceStateRead.present && sourceStateRead.status === 'present'
          && typeof sourceStateRead.value === 'string'
          ? sourceStateRead.value : 'source_state_unavailable';
        const value = valueRead.present && valueRead.status === 'present'
          && (valueRead.value === null || ['string', 'number', 'boolean'].includes(typeof valueRead.value))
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
    effects: (Array.isArray(observation.effects) ? observation.effects : []).map(effect => ({
      member: fieldKnownnessForDigest(effect && effect.knownness),
      fields: Object.fromEntries(Object.entries(effect && effect.fields || {})
        .map(([field, value]) => [field, fieldKnownnessForDigest(value && value.knownness)])),
      unmodeledMemberCount: effect && effect.unmodeledMemberCount
    }))
  };
}

function buildActorRuntimeState({
  unit,
  identity,
  actorRole,
  matchId,
  observationBatch,
  batchCursor,
  rosterByKey,
  effectMemberObservationSnapshot,
  actorSkillInventory = null,
  historicalManifestLoadoutEvidence = null
}) {
  const effectMemberObservations = normalizeCurrentEffectMemberObservations(
    effectMemberObservationSnapshot, identity, matchId, observationBatch);
  const skillInventoryObserved = actorRole === 'controlled_actor'
    && isRecord(actorSkillInventory)
    && ['observed_empty', 'observed_nonempty'].includes(actorSkillInventory.status)
    && actorSkillInventory.evidenceClass === 'observed_context'
    && actorSkillInventory.temporalScope === 'current_same_response_actor_inventory'
    && actorSkillInventory.decisionEligible === false;
  const publicState = projectCurrentPublicState(unit, effectMemberObservations);
  const currentPrivateProfile = makeCurrentPrivateProfile(unit, identity.ref, matchId, observationBatch);
  const directCombatStatFieldsPresent = currentStatFieldPresence(unit);
  const directCombatStatObservations = makeDirectCombatStatObservations(
    unit, identity, matchId, observationBatch);
  const currentObservedStatRevision = sha256({
    schema: 'veyra.opponent_current_stat_evidence.r246.v1',
    actorRef: identity.ref,
    matchId: String(matchId),
    responseCursor: { turnNo: observationBatch.turnNo, lastLogId: batchCursor.lastLogId },
    currentProfileChannels: stableValue(currentPrivateProfile.channels),
    directCombatStatObservations: stableValue(directCombatStatObservations)
  });
  const historicalManifestLoadoutComparison = isRecord(historicalManifestLoadoutEvidence)
    ? makeHistoricalManifestCurrentRosterComparison(
      historicalManifestLoadoutEvidence, directCombatStatObservations, identity, matchId, observationBatch)
    : null;
  const historicalManifestLoadoutEvidenceWithComparison = historicalManifestLoadoutEvidence
    ? {
      ...historicalManifestLoadoutEvidence,
      currentRosterComparison: historicalManifestLoadoutComparison,
      currentRosterComparisonRevision: historicalManifestLoadoutComparison?.revision || null
    } : null;
  const statusObservations = normalizeCurrentStatusObservations(unit, identity, matchId, observationBatch);
  const mechanicStateObservations = normalizeCurrentMechanicStateObservations(
    unit, identity, matchId, observationBatch);
  const mechanicStateEvidenceRevision = sha256(mechanicStateObservations);
  const mechanicStateEvidenceRef = 'live-response:' + String(matchId)
    + ':roster-mechanic-state:' + identity.side + ':' + identity.slot
    + ':turn:' + observationBatch.turnNo + ':log:' + batchCursor.lastLogId;
  const resourceTransitionObservations = normalizeActorResourceTransitionObservations({
    identity, matchId, observationBatch, batchCursor, rosterByKey
  });
  const resourceTransitionEvidenceRevision = sha256(resourceTransitionObservations);
  const effectEventObservations = normalizeActorEffectEventObservations({
    identity, matchId, observationBatch, batchCursor, rosterByKey
  });
  const effectEventEvidenceRevision = sha256(effectEventObservations);
  const supportEventObservations = normalizeActorSupportEventObservations({
    identity, matchId, observationBatch, batchCursor, rosterByKey
  });
  const supportEventEvidenceRevision = sha256(supportEventObservations);
  const observedSkillEvents = normalizeActorObservedSkillEvents({
    identity, matchId, observationBatch, batchCursor, rosterByKey
  });
  const observedSkillEventEvidenceRevision = sha256(observedSkillEvents);
  const observations = [];
  const unmatchedObservationRefs = [];
  for (const observation of observationBatch.attackObservations) {
    if (!isRecord(observation)
        || String(observation.matchId) !== String(matchId)
        || !Number.isSafeInteger(observation.logId) || observation.logId < 1
        || observation.logId > batchCursor.lastLogId
        || observation.logId <= (batchCursor.sinceLogId ?? -1)
        || observation.temporalScope !== 'this_exchange_only'
        || observation.currentStatsPromotion !== 'forbidden_without_newer_observation_or_explicit_state_rule') {
      continue;
    }
    const actor = observation.actor;
    const target = observation.target;
    const actorIdentity = isRecord(actor)
      ? rosterByKey.get(String(actor.side) + '|' + String(actor.unitKey)) : null;
    const targetIdentity = isRecord(target)
      ? rosterByKey.get(String(target.side) + '|' + String(target.unitKey)) : null;
    if (String(actor?.side) === identity.side && String(actor?.unitKey) === identity.unitKey) {
      if (!actorIdentity || actorIdentity.identity.ref !== identity.ref) {
        unmatchedObservationRefs.push('live-response:' + matchId + ':log:' + observation.logId);
      } else {
        observations.push(makeExchangeObservation(observation, 'actor', identity.ref));
      }
    }
    if (String(target?.side) === identity.side && String(target?.unitKey) === identity.unitKey) {
      if (!targetIdentity || targetIdentity.identity.ref !== identity.ref) {
        unmatchedObservationRefs.push('live-response:' + matchId + ':log:' + observation.logId);
      } else {
        observations.push(makeExchangeObservation(observation, 'target', identity.ref));
      }
    }
  }
  observations.sort((a, b) => a.logId - b.logId || a.role.localeCompare(b.role));
  const statusEvidenceRevision = sha256(statusObservations);
  const exchangeStatBreakdownObservations = observations
    .filter(row => isRecord(row.combatStatBreakdown))
    .map(row => ({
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
  const historicalManifestLoadoutAlternative = actorRole === 'opponent'
    ? makeHistoricalManifestLoadoutAlternative(
      identity.ref, currentPrivateProfile, historicalManifestLoadoutEvidenceWithComparison,
      currentObservedStatRevision)
    : null;
  if (historicalManifestLoadoutAlternative) latentAlternatives.push(historicalManifestLoadoutAlternative);
  const evidenceRefs = observations.map(row => row.evidenceRef);
  evidenceRefs.push(...resourceTransitionObservations.map(row => row.evidenceRef));
  evidenceRefs.push(...effectEventObservations.map(row => row.evidenceRef));
  evidenceRefs.push(...supportEventObservations.map(row => row.evidenceRef));
  evidenceRefs.push(...observedSkillEvents.map(row => row.evidenceRef));
  evidenceRefs.push(mechanicStateEvidenceRef);
  if (effectMemberObservations.evidenceRef) evidenceRefs.push(effectMemberObservations.evidenceRef);
  if (historicalManifestLoadoutEvidenceWithComparison?.evidenceRef) {
    evidenceRefs.push(historicalManifestLoadoutEvidenceWithComparison.evidenceRef);
  }
  if (actorRole === 'opponent') {
    const conditionalAlternative = makeConditionalLatestExchangeProfileAlternative({
      unitRef: identity.ref, side: identity.side, slot: identity.slot, matchId, batchCursor,
      publicState, currentPrivateProfile, statusObservations, mechanicStateObservations, exchangeObservations: observations
    });
    if (conditionalAlternative) {
      latentAlternatives.push(conditionalAlternative);
      evidenceRefs.push(...conditionalAlternative.evidenceRefs);
    }
    const exchangeScopedAlternatives = makeExchangeScopedProfileAlternatives({
      unitRef: identity.ref, side: identity.side, slot: identity.slot, matchId, batchCursor,
      publicState, currentPrivateProfile, statusObservations, mechanicStateObservations, exchangeObservations: observations
    });
    latentAlternatives.push(...exchangeScopedAlternatives);
    for (const alternative of exchangeScopedAlternatives) {
      evidenceRefs.push(...alternative.evidenceRefs);
    }
  }
  if (currentPrivateProfile.profileEvidenceRevision) evidenceRefs.push('current-roster:' + identity.ref);
  const unobservedPrivateDimensions = PRIVATE_UNOBSERVED_DIMENSIONS
    .filter(path => !(skillInventoryObserved && path === 'skills.inventory'))
    .map(path => ({
      path,
      value: null,
      knownness: 'not_exposed_in_current_source_contract',
      evidenceClass: 'unknown'
    }));
  const latentBuildState = actorRole === 'opponent'
    ? makeOpponentLatentBuildState({
      unitRef: identity.ref,
      matchId,
      turnNo: observationBatch.turnNo,
      lastLogId: batchCursor.lastLogId,
      unobservedPrivateDimensions,
      historicalEvidence: historicalManifestLoadoutEvidenceWithComparison,
      currentObservedStatRevision
    })
    : null;
  const profileEvidenceRevision = sha256({
    matchId,
    unitRef: identity.ref,
    currentPrivateProfile: currentPrivateProfile.channels,
    statusObservations,
    statusEvidenceRevision,
    mechanicStateObservations,
    mechanicStateEvidenceRevision,
    engineRosterProjection,
    exchangeObservations: observations.map(row => ({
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
    mechanicStateEvidenceRevision,
    mechanicStateEvidenceRef,
    effectMemberObservations,
    resourceTransitionObservations,
    resourceTransitionEvidenceRevision,
    effectEventObservations,
    effectEventEvidenceRevision,
    supportEventObservations,
    supportEventEvidenceRevision,
    observedSkillEvents,
    observedSkillEventEvidenceRevision,
    historicalManifestLoadoutEvidence: historicalManifestLoadoutEvidenceWithComparison,
    historicalManifestLoadoutEvidenceRevision: historicalManifestLoadoutEvidence?.revision || null,
    historicalManifestLoadoutComparisonRevision: historicalManifestLoadoutComparison?.revision || null,
    statusEvidenceRevision,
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
    unobservedPrivateDimensions,
    latentBuildState,
    exchangeObservations: observations,
    decisionTimeExchangeObservations: eligible,
    latentAlternatives,
    evidenceRefs: [...new Set(evidenceRefs)].sort(),
    unmatchedObservationRefs: [...new Set(unmatchedObservationRefs)].sort()
  };
}

function productAlternatives(opponents, maxWorlds, worldContext) {
  let theoreticalCount = 1;
  for (const opponent of opponents) {
    theoreticalCount *= opponent.latentAlternatives.length;
    if (!Number.isSafeInteger(theoreticalCount)) {
      theoreticalCount = Number.MAX_SAFE_INTEGER;
      break;
    }
  }
  if (theoreticalCount > maxWorlds) {
    return {
      theoreticalCount,
      worlds: [],
      complete: false,
      status: 'incomplete_product_not_enumerated',
      omittedCount: theoreticalCount
    };
  }
  const worlds = [];
  const selected = [];
  function visit(index) {
    if (index === opponents.length) {
      const alternatives = selected.map((alternative, i) => ({
        unitRef: opponents[i].ref,
        alternativeId: alternative.id,
        kind: alternative.kind,
        evidenceClass: alternative.evidenceClass
      }));
      const controlledActorProfile = {
        unitRef: worldContext.controlledActorProfile.unitRef,
        status: worldContext.controlledActorProfile.status,
        profileValues: { ...worldContext.controlledActorProfile.profileValues },
        channels: Object.fromEntries(Object.entries(worldContext.controlledActorProfile.channels)
          .map(([field, channel]) => [field, { ...channel }])),
        missingEngineFields: worldContext.controlledActorProfile.missingEngineFields.slice(),
        loadoutRevision: { ...worldContext.controlledActorProfile.loadoutRevision },
        profileEvidenceRevision: worldContext.controlledActorProfile.profileEvidenceRevision,
        profileEvidenceRevisionMeaning: worldContext.controlledActorProfile.profileEvidenceRevisionMeaning
      };
      const controlledActorSkillInventory = {
        ...worldContext.controlledActorSkillInventory,
        skills: worldContext.controlledActorSkillInventory.skills.map(skill => ({
          ...skill,
          tokenCost: { ...skill.tokenCost },
          resourceCost: { ...skill.resourceCost },
          requiresFullResource: { ...skill.requiresFullResource },
          advancedSkillId: { ...skill.advancedSkillId },
          isAdvanced: { ...skill.isAdvanced },
          sourceFieldsPresent: { ...skill.sourceFieldsPresent },
          descriptorMetadata: {
            ...skill.descriptorMetadata,
            fields: Object.fromEntries(Object.entries(skill.descriptorMetadata.fields)
              .map(([field, row]) => [field, { ...row, value: stableValue(row.value) }])),
            unmodeledSourceFields: skill.descriptorMetadata.unmodeledSourceFields.slice()
          }
        }))
      };
      const actorProfiles = {
        [controlledActorProfile.unitRef]: { ...controlledActorProfile.profileValues }
      };
      const teammates = worldContext.controlledActorTeammates || [];
      for (const teammate of teammates) {
        actorProfiles[teammate.ref] = { ...teammate.currentPrivateProfile.profileValues };
      }
      const assumptions = [];
      const actorStates = [worldContext.controlledActorRuntimeState, ...teammates, ...opponents];
      const effectEvidenceRefs = actorStates
        .map(actor => actor.effectMemberObservations?.evidenceRef)
        .filter(ref => typeof ref === 'string' && ref.length > 0);
      const resourceEvidenceRefs = actorStates.flatMap(actor =>
        (actor.resourceTransitionObservations || []).map(row => row.evidenceRef));
      const effectEventEvidenceRefs = actorStates.flatMap(actor =>
        (actor.effectEventObservations || []).map(row => row.evidenceRef));
      const supportEventEvidenceRefs = actorStates.flatMap(actor =>
        (actor.supportEventObservations || []).map(row => row.evidenceRef));
      const observedSkillEventEvidenceRefs = actorStates.flatMap(actor =>
        (actor.observedSkillEvents || []).map(row => row.evidenceRef));
      const mechanicStateEvidenceRefs = actorStates
        .map(actor => actor.mechanicStateEvidenceRef)
        .filter(ref => typeof ref === 'string' && ref.length > 0);
      const historicalLoadoutEvidenceRefs = actorStates
        .map(actor => actor.historicalManifestLoadoutEvidence?.evidenceRef)
        .filter(ref => typeof ref === 'string' && ref.length > 0);
      const evidenceRefs = [...teammates.flatMap(teammate => teammate.evidenceRefs),
        ...effectEvidenceRefs, ...resourceEvidenceRefs, ...effectEventEvidenceRefs,
        ...supportEventEvidenceRefs, ...observedSkillEventEvidenceRefs,
        ...mechanicStateEvidenceRefs, ...historicalLoadoutEvidenceRefs];
      let simulatable = Boolean(worldContext.controlledActorEngineRosterProjection.engineRosterReady);
      if (teammates.some(teammate => !teammate.engineRosterProjection.engineRosterReady)
          || !worldContext.rosterShape.supportedNativeShape) simulatable = false;
      for (let i = 0; i < selected.length; i += 1) {
        const alternative = selected[i];
        actorProfiles[opponents[i].ref] = { ...alternative.profileValues };
        if (alternative.assumption) assumptions.push({
          unitRef: opponents[i].ref,
          alternativeId: alternative.id,
          text: alternative.assumption
        });
        evidenceRefs.push(...alternative.evidenceRefs);
        if (!alternative.engineRosterReady) simulatable = false;
      }
      if (controlledActorSkillInventory.evidenceRef) {
        evidenceRefs.push(controlledActorSkillInventory.evidenceRef);
      }
      const knownnessOf = state => Object.fromEntries(Object.entries(state || {})
        .map(([field, item]) => [field, fieldKnownnessForDigest(item && item.knownness)]));
      const privateDimensionKnownness = dimensions => (dimensions || []).map(row => ({
        path: row.path,
        knownness: fieldKnownnessForDigest(row.knownness),
        evidenceClass: row.evidenceClass,
        valueKnownness: row.value === null ? 'explicit_unknown_null' : 'unexpected_value'
      }));
      const teammateKnownness = teammates.map(teammate => ({
        unitRef: teammate.ref,
        public: knownnessOf(teammate.publicState),
        effectMembers: effectMemberKnownnessForDigest(teammate.effectMemberObservations),
        currentProfile: Object.fromEntries(Object.entries(teammate.currentPrivateProfile.channels)
          .map(([field, channel]) => [field, fieldKnownnessForDigest(channel.knownness)])),
        currentProfileLoadoutRevision: teammate.currentPrivateProfile.loadoutRevision.knownness,
        historicalManifestLoadout: historicalManifestLoadoutKnownnessForDigest(teammate.historicalManifestLoadoutEvidence),
        status: Object.fromEntries(teammate.statusObservations.map(row => [row.field, rowKnownnessForDigest(row)])),
        mechanicState: mechanicStateKnownnessForDigest(teammate.mechanicStateObservations),
        resourceTransitions: resourceTransitionKnownnessForDigest(teammate.resourceTransitionObservations),
        effectEvents: effectEventKnownnessForDigest(teammate.effectEventObservations),
        supportEvents: supportEventKnownnessForDigest(teammate.supportEventObservations),
        skillEvents: observedSkillEventKnownnessForDigest(teammate.observedSkillEvents),
        engineRoster: {
          readiness: teammate.engineRosterProjection.engineRosterReadiness,
          missingRequiredFields: teammate.engineRosterProjection.missingRequiredFields
        },
        directCombatStatFieldsPresent: [...teammate.directCombatStatFieldsPresent].sort(),
        directCombatStats: teammate.directCombatStatObservations.map(item => ({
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
        controlledActorStatus: Object.fromEntries((worldContext.controlledActorStatusObservations || [])
          .map(row => [row.field, rowKnownnessForDigest(row)])),
        controlledActorMechanicState: mechanicStateKnownnessForDigest(
          worldContext.controlledActorRuntimeState.mechanicStateObservations),
        controlledActorResourceTransitions: resourceTransitionKnownnessForDigest(
          worldContext.controlledActorRuntimeState.resourceTransitionObservations),
        controlledActorEffectEvents: effectEventKnownnessForDigest(
          worldContext.controlledActorRuntimeState.effectEventObservations),
        controlledActorSupportEvents: supportEventKnownnessForDigest(
          worldContext.controlledActorRuntimeState.supportEventObservations),
        controlledActorSkillEvents: observedSkillEventKnownnessForDigest(
          worldContext.controlledActorRuntimeState.observedSkillEvents),
        controlledActorEngineRoster: {
          readiness: worldContext.controlledActorEngineRosterProjection.engineRosterReadiness,
          missingRequiredFields: worldContext.controlledActorEngineRosterProjection.missingRequiredFields
        },
        controlledActorProfile: Object.fromEntries(Object.entries(controlledActorProfile.channels)
          .map(([field, channel]) => [field, fieldKnownnessForDigest(channel.knownness)])),
        controlledActorLoadoutRevision: controlledActorProfile.loadoutRevision.knownness,
        controlledActorPrivateDimensions: privateDimensionKnownness(
          worldContext.controlledActorUnobservedPrivateDimensions),
        controlledActorDirectCombatStatFieldsPresent: [
          ...(worldContext.controlledActorDirectCombatStatFieldsPresent || [])
        ].sort(),
        controlledActorDirectCombatStats: (worldContext.controlledActorDirectCombatStatObservations || [])
          .map(item => ({
            field: item.field,
            knownness: fieldKnownnessForDigest(item.knownness),
            presenceKnownness: fieldKnownnessForDigest(item.presenceKnownness),
            sourceFieldState: fieldKnownnessForDigest(item.sourceFieldState)
          })),
        controlledActorExchangeStatBreakdown: exchangeStatBreakdownKnownnessForDigest(
          worldContext.controlledActorRuntimeState.exchangeStatBreakdownObservations),
        controlledActorHistoricalManifestLoadout: historicalManifestLoadoutKnownnessForDigest(
          worldContext.controlledActorRuntimeState.historicalManifestLoadoutEvidence),
        controlledActorSkills: {
          status: controlledActorSkillInventory.knownness,
          skills: controlledActorSkillInventory.skills.map(skill => ({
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
              fields: Object.fromEntries(Object.entries(skill.descriptorMetadata.fields)
                .map(([field, row]) => [field, fieldKnownnessForDigest(row.knownness)])),
              unmodeledSourceFields: skill.descriptorMetadata.unmodeledSourceFields.slice()
            }
          }))
        },
        opponents: opponents.map((opponent, opponentIndex) => {
          const selectedAlternative = selected[opponentIndex];
          return {
            unitRef: opponent.ref,
            public: knownnessOf(opponent.publicState),
            effectMembers: effectMemberKnownnessForDigest(opponent.effectMemberObservations),
            currentProfile: Object.fromEntries(Object.entries(opponent.currentPrivateProfile.channels)
              .map(([field, channel]) => [field, fieldKnownnessForDigest(channel.knownness)])),
            currentProfileLoadoutRevision: opponent.currentPrivateProfile.loadoutRevision.knownness,
            historicalManifestLoadout: historicalManifestLoadoutKnownnessForDigest(opponent.historicalManifestLoadoutEvidence),
            unobservedPrivateDimensions: privateDimensionKnownness(opponent.unobservedPrivateDimensions),
            latentBuildState: opponent.latentBuildState ? {
              schema: opponent.latentBuildState.schema,
              status: opponent.latentBuildState.status,
              currentObservedStatRevisionKnownness: 'same_response_actor_stat_snapshot_revision_bound',
              currentLoadoutRevisionKnownness: opponent.latentBuildState.currentLoadoutRevision.knownness,
              currentDimensions: privateDimensionKnownness(opponent.latentBuildState.currentDimensions),
              hypotheses: opponent.latentBuildState.hypotheses.map(hypothesis => ({
                schema: hypothesis.schema,
                evidenceClass: hypothesis.evidenceClass,
                temporalScope: hypothesis.temporalScope,
                decisionEligible: hypothesis.decisionEligible,
                dimensions: hypothesis.dimensions.map(group => ({
                  path: group.path,
                  fields: Object.fromEntries(Object.entries(group.fields)
                    .map(([field, row]) => [field, fieldKnownnessForDigest(row.knownness)]))
                }))
              }))
            } : null,
            directCombatStatFieldsPresent: [...opponent.directCombatStatFieldsPresent].sort(),
            directCombatStats: opponent.directCombatStatObservations.map(item => ({
              field: item.field,
              knownness: fieldKnownnessForDigest(item.knownness),
              presenceKnownness: fieldKnownnessForDigest(item.presenceKnownness),
              sourceFieldState: fieldKnownnessForDigest(item.sourceFieldState)
            })),
            exchangeStatBreakdown: exchangeStatBreakdownKnownnessForDigest(
              opponent.exchangeStatBreakdownObservations),
            status: Object.fromEntries(opponent.statusObservations.map(row => [row.field, rowKnownnessForDigest(row)])),
            mechanicState: mechanicStateKnownnessForDigest(opponent.mechanicStateObservations),
            resourceTransitions: resourceTransitionKnownnessForDigest(opponent.resourceTransitionObservations),
            effectEvents: effectEventKnownnessForDigest(opponent.effectEventObservations),
            supportEvents: supportEventKnownnessForDigest(opponent.supportEventObservations),
            skillEvents: observedSkillEventKnownnessForDigest(opponent.observedSkillEvents),
            engineRoster: {
              readiness: opponent.engineRosterProjection.engineRosterReadiness,
              missingRequiredFields: opponent.engineRosterProjection.missingRequiredFields
            },
            selectedAlternative: {
              id: selectedAlternative.id,
              kind: selectedAlternative.kind,
              evidenceClass: selectedAlternative.evidenceClass,
              knownness: Object.fromEntries(ENGINE_PROFILE_FIELDS.map(field => [
                field,
                Object.prototype.hasOwnProperty.call(selectedAlternative.exchangeFieldEvidence || {}, field)
                  ? 'conditional_exchange_hypothesis'
                  : Object.prototype.hasOwnProperty.call(selectedAlternative.profileValues, field)
                    ? 'known_current_profile_value' : 'unknown'
              ])),
              conditionalExchangeFields: Object.keys(selectedAlternative.exchangeFieldEvidence || {}).sort(),
              historicalLoadoutFields: historicalManifestLoadoutKnownnessForDigest(
                selectedAlternative.historicalLoadoutProfile
                  ? {
                    schema: 'veyra.historical_manifest_loadout_context.r247-r430.v1',
                    evidenceClass: selectedAlternative.evidenceClass,
                    temporalScope: selectedAlternative.temporalScope,
                    sourceAuthentication: 'caller_supplied_r439_capture_ledger_unverified',
                    decisionEligible: selectedAlternative.decisionEligible,
                    fields: selectedAlternative.historicalLoadoutProfile
                  } : null)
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
        directCombatStatFieldsPresent: [
          ...(worldContext.controlledActorDirectCombatStatFieldsPresent || [])
        ].sort(),
        directCombatStatObservations: stableValue(
          worldContext.controlledActorDirectCombatStatObservations),
        statusObservations: stableValue(worldContext.controlledActorStatusObservations),
        mechanicStateObservations: stableValue(
          worldContext.controlledActorRuntimeState.mechanicStateObservations),
        mechanicStateEvidenceRevision: worldContext.controlledActorRuntimeState.mechanicStateEvidenceRevision,
        resourceTransitionObservations: stableValue(
          worldContext.controlledActorRuntimeState.resourceTransitionObservations),
        effectEventObservations: stableValue(
          worldContext.controlledActorRuntimeState.effectEventObservations),
        effectEventEvidenceRevision: worldContext.controlledActorRuntimeState.effectEventEvidenceRevision,
        supportEventObservations: stableValue(
          worldContext.controlledActorRuntimeState.supportEventObservations),
        supportEventEvidenceRevision: worldContext.controlledActorRuntimeState.supportEventEvidenceRevision,
        observedSkillEvents: stableValue(
          worldContext.controlledActorRuntimeState.observedSkillEvents),
        observedSkillEventEvidenceRevision:
          worldContext.controlledActorRuntimeState.observedSkillEventEvidenceRevision,
        exchangeStatBreakdownObservations: stableValue(
          worldContext.controlledActorRuntimeState.exchangeStatBreakdownObservations),
        effectMemberObservations: stableValue(
          worldContext.controlledActorRuntimeState.effectMemberObservations),
        engineRosterProjection: stableValue(worldContext.controlledActorEngineRosterProjection),
        unobservedPrivateDimensions: stableValue(
          worldContext.controlledActorUnobservedPrivateDimensions),
        historicalManifestLoadoutEvidence: stableValue(
          worldContext.controlledActorRuntimeState.historicalManifestLoadoutEvidence)
      };
      const teammateObservations = teammates.map(teammate => ({
        unitRef: teammate.ref,
        side: teammate.side,
        slot: teammate.slot,
        publicState: stableValue(teammate.publicState),
        currentPrivateProfile: stableValue(teammate.currentPrivateProfile),
        directCombatStatFieldsPresent: [...teammate.directCombatStatFieldsPresent].sort(),
        directCombatStatObservations: stableValue(teammate.directCombatStatObservations),
        exchangeStatBreakdownObservations: stableValue(teammate.exchangeStatBreakdownObservations),
        statusObservations: stableValue(teammate.statusObservations),
        mechanicStateObservations: stableValue(teammate.mechanicStateObservations),
        mechanicStateEvidenceRevision: teammate.mechanicStateEvidenceRevision,
        resourceTransitionObservations: stableValue(teammate.resourceTransitionObservations),
        effectEventObservations: stableValue(teammate.effectEventObservations),
        effectEventEvidenceRevision: teammate.effectEventEvidenceRevision,
        supportEventObservations: stableValue(teammate.supportEventObservations),
        supportEventEvidenceRevision: teammate.supportEventEvidenceRevision,
        observedSkillEvents: stableValue(teammate.observedSkillEvents),
        observedSkillEventEvidenceRevision: teammate.observedSkillEventEvidenceRevision,
        effectMemberObservations: stableValue(teammate.effectMemberObservations),
        engineRosterProjection: stableValue(teammate.engineRosterProjection),
        unobservedPrivateDimensions: stableValue(teammate.unobservedPrivateDimensions),
        actorSkillInventory: stableValue(teammate.actorSkillInventory),
        historicalManifestLoadoutEvidence: stableValue(teammate.historicalManifestLoadoutEvidence)
      }));
      const opponentObservations = opponents.map((opponent, opponentIndex) => {
        const alternative = selected[opponentIndex];
        return {
          unitRef: opponent.ref,
          side: opponent.side,
          slot: opponent.slot,
          publicState: stableValue(opponent.publicState),
          currentPrivateProfile: stableValue(opponent.currentPrivateProfile),
          directCombatStatFieldsPresent: [...opponent.directCombatStatFieldsPresent].sort(),
          directCombatStatObservations: stableValue(opponent.directCombatStatObservations),
          exchangeStatBreakdownObservations: stableValue(opponent.exchangeStatBreakdownObservations),
          statusObservations: stableValue(opponent.statusObservations),
          mechanicStateObservations: stableValue(opponent.mechanicStateObservations),
          mechanicStateEvidenceRevision: opponent.mechanicStateEvidenceRevision,
          resourceTransitionObservations: stableValue(opponent.resourceTransitionObservations),
          effectEventObservations: stableValue(opponent.effectEventObservations),
          effectEventEvidenceRevision: opponent.effectEventEvidenceRevision,
          supportEventObservations: stableValue(opponent.supportEventObservations),
          supportEventEvidenceRevision: opponent.supportEventEvidenceRevision,
          observedSkillEvents: stableValue(opponent.observedSkillEvents),
          observedSkillEventEvidenceRevision: opponent.observedSkillEventEvidenceRevision,
          effectMemberObservations: stableValue(opponent.effectMemberObservations),
          engineRosterProjection: stableValue(opponent.engineRosterProjection),
          unobservedPrivateDimensions: stableValue(opponent.unobservedPrivateDimensions),
          latentBuildState: stableValue(opponent.latentBuildState),
          actorSkillInventory: stableValue(opponent.actorSkillInventory),
          historicalManifestLoadoutEvidence: stableValue(opponent.historicalManifestLoadoutEvidence),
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
            historicalLoadoutProfile: alternative.historicalLoadoutProfile || null,
            historicalLoadoutCoverage: alternative.historicalLoadoutCoverage || null,
            historicalLoadoutCurrentRosterComparison: alternative.historicalLoadoutCurrentRosterComparison || null,
            historicalLoadoutEvidenceRevision: alternative.historicalLoadoutEvidenceRevision || null,
            historicalLoadoutCurrentRosterComparisonRevision:
              alternative.historicalLoadoutCurrentRosterComparisonRevision || null,
            currentProfilePromotion: alternative.currentProfilePromotion || null,
            latentBuildHypothesis: alternative.latentBuildHypothesis || null,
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
          actors: [
            worldContext.controlledActorRuntimeState.engineRosterProjection,
            ...teammates.map(row => row.engineRosterProjection),
            ...opponents.map(row => row.engineRosterProjection)
          ],
          allActorsReady: [worldContext.controlledActorRuntimeState, ...teammates, ...opponents]
            .every(row => row.engineRosterProjection.engineRosterReady),
          supportedNativeShape: worldContext.rosterShape.supportedNativeShape,
          engineRosterReady: worldContext.rosterShape.supportedNativeShape
            && [worldContext.controlledActorRuntimeState, ...teammates, ...opponents]
              .every(row => row.engineRosterProjection.engineRosterReady),
          scenarioDecisionReady: false,
          scenarioBlockers: R173_SCENARIO_BLOCKERS.slice()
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
        || selected.some(alternative => alternative.evidenceClass === 'simulator_assumption'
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
      worlds.push({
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
        evidenceRefs: [...new Set(evidenceRefs)].sort(),
        rosterShape: { ...worldContext.rosterShape },
        profileComplete: controlledActorProfile.missingEngineFields.length === 0
          && teammates.every(teammate => teammate.currentPrivateProfile.missingEngineFields.length === 0)
          && selected.every((alternative, index) =>
            alternative.profileComplete && opponents[index].currentPrivateProfile.missingEngineFields.length === 0),
        engineRosterReady: worldContext.rosterShape.supportedNativeShape
          && [worldContext.controlledActorRuntimeState, ...teammates, ...opponents]
            .every(row => row.engineRosterProjection.engineRosterReady),
        scenarioDecisionReady: false,
        simulatable,
        probability: null,
        probabilityStatus: 'uncalibrated_not_assigned'
      });
      return;
    }
    for (const alternative of opponents[index].latentAlternatives) {
      selected.push(alternative);
      visit(index + 1);
      selected.pop();
    }
  }
  visit(0);
  return {
    theoreticalCount,
    worlds,
    complete: worlds.length === theoreticalCount,
    status: 'complete_enumeration',
    omittedCount: 0
  };
}

function buildOpponentRuntimeStateBelief({
  matchId,
  decisionCursor,
  currentViewerBinding,
  observationBatch,
  historicalManifestLoadoutLedger = null,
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
        || !['ally', 'enemy'].includes(trustedCurrentViewerBinding.side)
        || typeof trustedCurrentViewerBinding.actorId !== 'string'
        || !trustedCurrentViewerBinding.actorId.trim()) {
      throw new TypeError('normalizer-owned R244 current-viewer capability must match the R246 match, turn, cursor and actor');
    }
    const callerBindingFields = ['source', 'currentViewerTurnVerified', 'unitKey', 'side'];
    for (const field of callerBindingFields) {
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
        || !['ally', 'enemy'].includes(callerSide.value)) {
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
  const rosterUnits = observationBatch.rosterState.map((unit, index) => {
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
  const historicalManifestLoadoutJoin = normalizeHistoricalManifestLoadoutLedger(
    historicalManifestLoadoutLedger,
    {
      matchId,
      currentViewerIdentity: viewer.identity,
      currentViewerSide: viewerSide,
      rosterUnits,
      currentViewerBindingVerified
    });
  const historicalManifestLoadoutForActor = identity =>
    historicalManifestLoadoutJoin.actors[identity.ref] || null;
  const historicalManifestLoadoutJoinSummary = {
    status: historicalManifestLoadoutJoin.status,
    matchId: historicalManifestLoadoutJoin.matchId,
    observerRef: historicalManifestLoadoutJoin.observerRef,
    matchedActorCount: historicalManifestLoadoutJoin.matchedActorCount,
    evidenceRevision: historicalManifestLoadoutJoin.evidenceRevision || null
  };
  const actorSkillInventoryObservation = currentViewerBindingVerified
    ? gameClientState.readNormalizedR244SkillInventoryObservation(r244NormalizedState) : null;
  const effectMemberObservationSnapshot = currentViewerBindingVerified
    ? gameClientState.readNormalizedR244EffectMemberObservations(r244NormalizedState) : null;
  const actorSkillInventory = normalizeCurrentActorSkillInventory(
    actorSkillInventoryObservation,
    {
      matchId,
      turnNo: observationBatch.turnNo,
      lastLogId: observationBatch.lastLogId,
      actorUnitKey: viewerKey,
      actorSide: viewerSide,
      actorRef: viewer.identity.ref
    });
  const controlledActor = buildActorRuntimeState({
    unit: viewer.unit,
    identity: viewer.identity,
    actorRole: currentViewerBindingVerified ? 'controlled_actor' : 'unbound_perspective_hint',
    matchId,
    observationBatch,
    batchCursor,
    rosterByKey,
    effectMemberObservationSnapshot,
    actorSkillInventory,
    historicalManifestLoadoutEvidence: historicalManifestLoadoutForActor(viewer.identity)
  });
  controlledActor.currentViewerBindingVerified = currentViewerBindingVerified;
  const teammates = rosterUnits
    .filter(row => row.identity.side === viewerSide && row.identity.ref !== viewer.identity.ref)
    .sort((a, b) => a.identity.slot.localeCompare(b.identity.slot))
    .map(({ unit, identity }) => buildActorRuntimeState({
      unit,
      identity,
      actorRole: 'teammate',
      matchId,
      observationBatch,
      batchCursor,
      rosterByKey,
      effectMemberObservationSnapshot,
      historicalManifestLoadoutEvidence: historicalManifestLoadoutForActor(identity)
    }));
  const opponents = rosterUnits
    .filter(row => row.identity.side !== viewerSide)
    .sort((a, b) => a.identity.slot.localeCompare(b.identity.slot))
    .map(({ unit, identity }) => buildActorRuntimeState({
      unit,
      identity,
      actorRole: 'opponent',
      matchId,
      observationBatch,
      batchCursor,
      rosterByKey,
      effectMemberObservationSnapshot,
      historicalManifestLoadoutEvidence: historicalManifestLoadoutForActor(identity)
    }));

  const providerIdentity = {
    id: PROVIDER_ID,
    version: PROVIDER_VERSION,
    configSha256: sha256(CONFIG_DESCRIPTOR),
    sourceSha256: requireDigest(providerSourceSha256, 'providerSourceSha256')
  };
  const runtimeStateByRef = new Map([controlledActor, ...teammates, ...opponents]
    .map(actor => [actor.ref, actor]));
  const evidenceProjection = {
    source: SOURCE,
    matchId: String(matchId),
    turnNo: observationBatch.turnNo,
    decisionCursor: observedDecisionCursor,
    decisionCursorKnownness,
    responseCursor: batchCursor,
    historicalManifestLoadoutJoin: historicalManifestLoadoutJoinSummary,
    controlledActor: currentViewerBindingVerified ? {
      ref: controlledActor.ref,
      actorId: expectedNativeActorId,
      currentViewerBindingVerified,
      profileEvidenceRevision: controlledActor.currentPrivateProfile.profileEvidenceRevision,
      historicalManifestLoadoutEvidence: controlledActor.historicalManifestLoadoutEvidence,
      historicalManifestLoadoutEvidenceRevision: controlledActor.historicalManifestLoadoutEvidenceRevision,
      directCombatStatObservations: controlledActor.directCombatStatObservations,
      statusObservations: controlledActor.statusObservations,
      mechanicStateObservations: controlledActor.mechanicStateObservations,
      mechanicStateEvidenceRevision: controlledActor.mechanicStateEvidenceRevision,
      effectMemberObservations: controlledActor.effectMemberObservations,
      resourceTransitionEvidenceRevision: controlledActor.resourceTransitionEvidenceRevision,
      resourceTransitionObservations: controlledActor.resourceTransitionObservations,
      effectEventEvidenceRevision: controlledActor.effectEventEvidenceRevision,
      effectEventObservations: controlledActor.effectEventObservations,
      supportEventEvidenceRevision: controlledActor.supportEventEvidenceRevision,
      supportEventObservations: controlledActor.supportEventObservations,
      observedSkillEventEvidenceRevision: controlledActor.observedSkillEventEvidenceRevision,
      observedSkillEvents: controlledActor.observedSkillEvents,
      engineRosterProjection: controlledActor.engineRosterProjection,
      actorSkillInventoryRevision: actorSkillInventory.inventoryRevision,
      actorSkillInventoryStatus: actorSkillInventory.status,
      actorSkillInventoryEvidenceRef: actorSkillInventory.evidenceRef || null,
      exchangeObservations: controlledActor.exchangeObservations.map(row => ({
        logId: row.logId,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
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
    rosterState: rosterUnits.map(({ unit, identity }) => {
      const publicState = projectCurrentPublicState(unit);
      return {
        ref: identity.ref,
        side: identity.side,
        slot: identity.slot,
        fields: PUBLIC_FIELDS.map(spec => ({
          name: spec.name,
          value: publicState[spec.name].value,
          knownness: publicState[spec.name].knownness,
          evidenceClass: publicState[spec.name].evidenceClass,
          temporalScope: publicState[spec.name].temporalScope,
          sourcePath: publicState[spec.name].sourcePath
        })),
        statusObservations: normalizeCurrentStatusObservations(unit, identity, matchId, observationBatch),
        mechanicStateObservations: normalizeCurrentMechanicStateObservations(unit, identity, matchId, observationBatch),
        effectMemberObservations: normalizeCurrentEffectMemberObservations(
          effectMemberObservationSnapshot, identity, matchId, observationBatch),
        resourceTransitionEvidenceRevision: runtimeStateByRef.get(identity.ref)?.resourceTransitionEvidenceRevision || null,
        resourceTransitionObservations: runtimeStateByRef.get(identity.ref)?.resourceTransitionObservations || [],
        effectEventEvidenceRevision: runtimeStateByRef.get(identity.ref)?.effectEventEvidenceRevision || null,
        effectEventObservations: runtimeStateByRef.get(identity.ref)?.effectEventObservations || [],
        supportEventEvidenceRevision: runtimeStateByRef.get(identity.ref)?.supportEventEvidenceRevision || null,
        supportEventObservations: runtimeStateByRef.get(identity.ref)?.supportEventObservations || [],
        observedSkillEventEvidenceRevision: runtimeStateByRef.get(identity.ref)?.observedSkillEventEvidenceRevision || null,
        observedSkillEvents: runtimeStateByRef.get(identity.ref)?.observedSkillEvents || [],
        historicalManifestLoadoutEvidence: runtimeStateByRef.get(identity.ref)?.historicalManifestLoadoutEvidence || null
      };
    }),
    teammates: currentViewerBindingVerified ? teammates.map(unit => ({
      ref: unit.ref,
      profileEvidenceRevision: unit.currentPrivateProfile.profileEvidenceRevision,
      directCombatStatObservations: unit.directCombatStatObservations,
      statusObservations: unit.statusObservations,
      mechanicStateObservations: unit.mechanicStateObservations,
      mechanicStateEvidenceRevision: unit.mechanicStateEvidenceRevision,
      resourceTransitionEvidenceRevision: unit.resourceTransitionEvidenceRevision,
      resourceTransitionObservations: unit.resourceTransitionObservations,
      effectEventEvidenceRevision: unit.effectEventEvidenceRevision,
      effectEventObservations: unit.effectEventObservations,
      supportEventEvidenceRevision: unit.supportEventEvidenceRevision,
      supportEventObservations: unit.supportEventObservations,
      observedSkillEventEvidenceRevision: unit.observedSkillEventEvidenceRevision,
      observedSkillEvents: unit.observedSkillEvents,
      historicalManifestLoadoutEvidence: unit.historicalManifestLoadoutEvidence,
      historicalManifestLoadoutEvidenceRevision: unit.historicalManifestLoadoutEvidenceRevision,
      effectMemberObservations: unit.effectMemberObservations,
      engineRosterProjection: unit.engineRosterProjection,
      exchangeObservations: unit.exchangeObservations.map(row => ({
        logId: row.logId,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      }))
    })) : [],
    opponents: currentViewerBindingVerified ? opponents.map(unit => ({
      ref: unit.ref,
      profileEvidenceRevision: unit.currentPrivateProfile.profileEvidenceRevision,
      directCombatStatObservations: unit.directCombatStatObservations,
      statusObservations: unit.statusObservations,
      mechanicStateObservations: unit.mechanicStateObservations,
      mechanicStateEvidenceRevision: unit.mechanicStateEvidenceRevision,
      resourceTransitionEvidenceRevision: unit.resourceTransitionEvidenceRevision,
      resourceTransitionObservations: unit.resourceTransitionObservations,
      effectEventEvidenceRevision: unit.effectEventEvidenceRevision,
      effectEventObservations: unit.effectEventObservations,
      supportEventEvidenceRevision: unit.supportEventEvidenceRevision,
      supportEventObservations: unit.supportEventObservations,
      observedSkillEventEvidenceRevision: unit.observedSkillEventEvidenceRevision,
      observedSkillEvents: unit.observedSkillEvents,
      historicalManifestLoadoutEvidence: unit.historicalManifestLoadoutEvidence,
      historicalManifestLoadoutEvidenceRevision: unit.historicalManifestLoadoutEvidenceRevision,
      effectMemberObservations: unit.effectMemberObservations,
      engineRosterProjection: unit.engineRosterProjection,
      exchangeObservations: unit.exchangeObservations.map(row => ({
        logId: row.logId,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      }))
    })) : [],
    decisionTimeExchangeEligibility: 'disabled_without_source_authenticated_event_cursor_producer'
  };
  const evidenceSha256 = sha256(evidenceProjection);
  const rosterShape = {
    actorCount: rosterUnits.length,
    allyCount: rosterUnits.filter(row => row.identity.side === 'ally').length,
    enemyCount: rosterUnits.filter(row => row.identity.side === 'enemy').length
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
  const evidenceRefs = [...new Set([
    ...[controlledActor, ...teammates, ...opponents].flatMap(unit => unit.evidenceRefs),
    ...(actorSkillInventory.evidenceRef ? [actorSkillInventory.evidenceRef] : []),
    ...[controlledActor, ...teammates, ...opponents]
      .map(unit => unit.historicalManifestLoadoutEvidence?.evidenceRef)
      .filter(ref => typeof ref === 'string' && ref.length > 0)
  ])].sort();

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
    historicalManifestLoadoutJoin: historicalManifestLoadoutJoinSummary,
    sourceEvidence: {
      source: SOURCE,
      responseRef: 'live-response:' + String(matchId) + ':logs:'
        + (batchCursor.sinceLogId == null ? 'unassessed' : batchCursor.sinceLogId)
        + '-' + batchCursor.lastLogId,
      responseCursor: batchCursor,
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
      observedExchangeCount: [controlledActor, ...teammates, ...opponents]
        .reduce((sum, unit) => sum + unit.exchangeObservations.length, 0),
      decisionEligibleExchangeCount: [controlledActor, ...teammates, ...opponents]
        .reduce((sum, unit) => sum + unit.decisionTimeExchangeObservations.length, 0),
      opponentsWithExchangeStats: currentViewerBindingVerified
        ? opponents.filter(unit => unit.exchangeObservations.length > 0).length : 0,
      opponentsWithDecisionTimeExchangeStats: currentViewerBindingVerified
        ? opponents.filter(unit => unit.decisionTimeExchangeObservations.length > 0).length : 0,
      currentPrivateProfilesEstablished: currentViewerBindingVerified
        ? [controlledActor, ...teammates, ...opponents]
          .filter(unit => Object.values(unit.currentPrivateProfile.channels)
            .some(channel => channel.value !== null)).length : 0,
      privateProfileRevisionKnown: false,
      observedResourceTransitionCount: [controlledActor, ...teammates, ...opponents]
        .reduce((sum, unit) => sum + unit.resourceTransitionObservations.length, 0),
      observedEffectEventParticipantCount: [controlledActor, ...teammates, ...opponents]
        .reduce((sum, unit) => sum + unit.effectEventObservations.length, 0),
      observedSupportEventParticipantCount: [controlledActor, ...teammates, ...opponents]
        .reduce((sum, unit) => sum + unit.supportEventObservations.length, 0),
      observedSkillEventParticipantCount: [controlledActor, ...teammates, ...opponents]
        .reduce((sum, unit) => sum + unit.observedSkillEvents.length, 0),
      historicalManifestLoadoutActorCount: [controlledActor, ...teammates, ...opponents]
        .filter(unit => isRecord(unit.historicalManifestLoadoutEvidence)).length,
      historicalManifestLoadoutOpponentCount: opponents
        .filter(unit => isRecord(unit.historicalManifestLoadoutEvidence)).length,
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
      completeEnumeration: worldCoverage.complete,
      generatedCount: worldCoverage.worlds.length,
      theoreticalCount: worldCoverage.theoreticalCount,
      omittedCount: worldCoverage.omittedCount,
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
  const immutableBelief = freezeOwnDataGraph(
    belief, new WeakSet(), 'issued opponent runtime-state belief');
  ISSUED_OPPONENT_RUNTIME_STATE_BELIEF_CAPABILITIES.set(
    immutableBelief, sha256(immutableBelief));
  return immutableBelief;
}

function projectCurrentStatusFeatureRows(actor, actorRole, belief, responseLastLogId) {
  const observationsRead = ownField(actor, 'statusObservations');
  if (!observationsRead.present || observationsRead.status !== 'present'
      || !Array.isArray(observationsRead.value)) {
    throw new TypeError('actor runtime features require the complete current status observation vector');
  }

  const side = actor.side;
  const slot = actor.slot;
  const expectedMatchId = String(belief.matchId);
  const expectedTurnNo = belief.decisionCursor.turnNo;
  const byField = new Map();
  for (const row of observationsRead.value) {
    if (!isRecord(row)) {
      throw new TypeError('current status feature observations must be records');
    }
    const fieldRead = ownField(row, 'field');
    if (!fieldRead.present || fieldRead.status !== 'present'
        || typeof fieldRead.value !== 'string'
        || !CURRENT_STATUS_FIELDS.includes(fieldRead.value)
        || byField.has(fieldRead.value)) {
      throw new TypeError('current status feature observations must contain unique declared fields');
    }
    byField.set(fieldRead.value, row);
  }
  if (byField.size !== CURRENT_STATUS_FIELDS.length
      || CURRENT_STATUS_FIELDS.some(field => !byField.has(field))) {
    throw new TypeError('current status feature observations must contain the complete fixed-width status vector');
  }

  const features = [];
  for (const field of CURRENT_STATUS_FIELDS) {
    const row = byField.get(field);
    const valueRead = ownField(row, 'value');
    const knownnessRead = ownField(row, 'knownness');
    const sourceStateRead = ownField(row, 'sourceFieldState');
    const evidenceClassRead = ownField(row, 'evidenceClass');
    const temporalScopeRead = ownField(row, 'temporalScope');
    const sourcePathRead = ownField(row, 'sourcePath');
    const matchIdRead = ownField(row, 'matchId');
    const turnNoRead = ownField(row, 'turnNo');
    const observedAtLogIdRead = ownField(row, 'observedAtLogId');
    const expectedSourcePath = 'teams.' + side + '.players_by_num.' + slot + '.' + field;
    if (!valueRead.present || valueRead.status !== 'present'
        || !knownnessRead.present || knownnessRead.status !== 'present'
        || typeof knownnessRead.value !== 'string' || !knownnessRead.value
        || !sourceStateRead.present || sourceStateRead.status !== 'present'
        || typeof sourceStateRead.value !== 'string' || !sourceStateRead.value
        || !evidenceClassRead.present || evidenceClassRead.status !== 'present'
        || !['observed_context', 'unknown'].includes(evidenceClassRead.value)
        || !temporalScopeRead.present || temporalScopeRead.status !== 'present'
        || temporalScopeRead.value !== 'current_same_response_roster'
        || !sourcePathRead.present || sourcePathRead.status !== 'present'
        || sourcePathRead.value !== expectedSourcePath
        || !matchIdRead.present || matchIdRead.status !== 'present'
        || String(matchIdRead.value) !== expectedMatchId
        || !turnNoRead.present || turnNoRead.status !== 'present'
        || turnNoRead.value !== expectedTurnNo
        || !observedAtLogIdRead.present || observedAtLogIdRead.status !== 'present'
        || observedAtLogIdRead.value !== responseLastLogId) {
      throw new TypeError('current status feature row is not bound to the exact actor, match, response, turn and source path');
    }

    const value = valueRead.value;
    const knownness = knownnessRead.value;
    const sourceFieldState = sourceStateRead.value;
    const evidenceClass = evidenceClassRead.value;
    const valueType = CURRENT_STATUS_VALUE_TYPES[field];
    const validObservedValue = valueType === 'boolean'
      ? typeof value === 'boolean'
      : valueType === 'nonnegative_finite_number'
        ? typeof value === 'number' && Number.isFinite(value) && value >= 0
        : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
    if (value === null) {
      if (evidenceClass !== 'unknown'
          || ['observed_numeric_zero', 'observed_numeric_positive',
            'observed_boolean_true', 'observed_boolean_false'].includes(knownness)) {
        throw new TypeError('unknown current status values must retain unknown evidence and non-observed knownness');
      }
    } else {
      const expectedKnownness = valueType === 'boolean'
        ? value ? 'observed_boolean_true' : 'observed_boolean_false'
        : value === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive';
      const expectedSourceState = valueType === 'boolean'
        ? value ? 'boolean_true' : 'boolean_false'
        : value === 0 ? 'number_zero' : 'number_positive';
      if (!validObservedValue || evidenceClass !== 'observed_context'
          || knownness !== expectedKnownness || sourceFieldState !== expectedSourceState) {
        throw new TypeError('observed current status value does not match its declared type and source-field state');
      }
    }

    features.push({
      actorRef: actor.ref,
      actorRole,
      field: 'current_status.' + field,
      value,
      knownness,
      sourceFieldState,
      evidenceClass,
      temporalScope: 'current_same_response_roster',
      sourcePath: expectedSourcePath,
      matchId: expectedMatchId,
      turnNo: expectedTurnNo,
      observedAtLogId: responseLastLogId,
      decisionEligible: false
    });
  }
  return features;
}

function projectOpponentRuntimeStateFeatures(belief) {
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
  let controlledActorInventoryValidation = null;
  const actorRows = [
    { actor: belief.controlledActor, actorRole: 'controlled_actor' },
    ...belief.teammates.map(actor => ({ actor, actorRole: 'teammate' })),
    ...belief.opponents.map(actor => ({ actor, actorRole: 'opponent' }))
  ];
  for (const { actor, actorRole } of actorRows) {
    for (const [field, item] of Object.entries(actor.publicState || {})) {
      features.push({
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
    if (!['ally', 'enemy'].includes(actorSide)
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
    for (const row of statRows) {
      if (!isRecord(row) || typeof row.field !== 'string'
          || !DIRECT_COMBAT_STAT_FIELDS.includes(row.field)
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
          || !['observed_context', 'unknown'].includes(row.evidenceClass)
          || !(row.value === null || (typeof row.value === 'number' && Number.isFinite(row.value)))) {
        throw new TypeError('direct combat-stat observation is not bound to the exact actor, match, response, turn and field');
      }
      directStatsByField.set(row.field, row);
    }
    if (directStatsByField.size !== DIRECT_COMBAT_STAT_FIELDS.length) {
      throw new TypeError('direct combat-stat observation set is incomplete');
    }
    features.push(...projectCurrentStatusFeatureRows(
      actor, actorRole, belief, responseLastLogId));
    for (const field of DIRECT_COMBAT_STAT_FIELDS) {
      const row = directStatsByField.get(field);
      features.push({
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

    // Keep the complete per-actor unknown private-domain vector visible to
    // downstream world consumers. These rows contain no values and cannot
    // promote private opponent/teammate state into an observed profile.
    const unobservedRead = ownField(actor, 'unobservedPrivateDimensions');
    if (!unobservedRead.present || unobservedRead.status !== 'present'
        || !Array.isArray(unobservedRead.value)) {
      throw new TypeError('actor runtime features require the typed unobserved private-dimension vector');
    }
    const inventoryRead = ownField(actor, 'actorSkillInventory');
    const inventoryStatusRead = inventoryRead.present && inventoryRead.status === 'present'
      ? ownField(inventoryRead.value, 'status') : { present: false, status: 'absent' };
    const currentSkillInventoryObserved = actorRole === 'controlled_actor'
      && inventoryStatusRead.present && inventoryStatusRead.status === 'present'
      && ['observed_empty', 'observed_nonempty'].includes(inventoryStatusRead.value);
    const expectedPrivateDimensionPaths = PRIVATE_UNOBSERVED_DIMENSIONS
      .filter(path => !(currentSkillInventoryObserved && path === 'skills.inventory'));
    const privateDimensionsByPath = new Map();
    for (const [index, dimension] of unobservedRead.value.entries()) {
      if (!isRecord(dimension)) {
        throw new TypeError('unobserved private dimension[' + index + '] must be a record');
      }
      const pathRead = ownField(dimension, 'path');
      const valueRead = ownField(dimension, 'value');
      const knownnessRead = ownField(dimension, 'knownness');
      const evidenceClassRead = ownField(dimension, 'evidenceClass');
      if (!pathRead.present || pathRead.status !== 'present'
          || typeof pathRead.value !== 'string'
          || !PRIVATE_UNOBSERVED_DIMENSIONS.includes(pathRead.value)
          || privateDimensionsByPath.has(pathRead.value)
          || !valueRead.present || valueRead.status !== 'present' || valueRead.value !== null
          || !knownnessRead.present || knownnessRead.status !== 'present'
          || knownnessRead.value !== 'not_exposed_in_current_source_contract'
          || !evidenceClassRead.present || evidenceClassRead.status !== 'present'
          || evidenceClassRead.value !== 'unknown') {
        throw new TypeError('unobserved private dimensions must retain unique allowlisted null/unknown source-contract rows');
      }
      privateDimensionsByPath.set(pathRead.value, dimension);
    }
    if (privateDimensionsByPath.size !== expectedPrivateDimensionPaths.length
        || expectedPrivateDimensionPaths.some(path => !privateDimensionsByPath.has(path))) {
      throw new TypeError('unobserved private dimensions do not match the actor role and authorized inventory coverage');
    }

    if (actorRole === 'controlled_actor') {
      controlledActorInventoryValidation = {
        inventory: inventoryRead.present && inventoryRead.status === 'present'
          ? inventoryRead.value : null,
        currentSkillInventoryObserved
      };
    }

    for (const dimensionPath of expectedPrivateDimensionPaths) {
      features.push({
        actorRef: actor.ref,
        actorRole,
        field: 'private_unobserved_dimension.' + dimensionPath,
        dimensionPath,
        value: null,
        knownness: 'not_exposed_in_current_source_contract',
        evidenceClass: 'unknown',
        temporalScope: 'current_decision_state',
        sourcePath: null,
        decisionEligible: false
      });
    }

    if (actorRole === 'controlled_actor') {
      const inventory = actor.actorSkillInventory || {
        status: 'not_supplied_to_belief_provider',
        knownness: 'unknown',
        skills: []
      };
      features.push({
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
      for (const skill of inventory.skills || []) {
        for (const [field, item] of Object.entries({
          id: { value: skill.id, knownness: 'observed_text' },
          name: { value: skill.name, knownness: 'observed_text' },
          targetType: { value: skill.targetType, knownness: 'observed_text' },
          panel: { value: skill.panel, knownness: 'observed_text' },
          tokenCost: skill.tokenCost,
          resourceCost: skill.resourceCost,
          requiresFullResource: skill.requiresFullResource,
          advancedSkillId: skill.advancedSkillId,
          isAdvanced: skill.isAdvanced
        })) {
          features.push({
            actorRef: actor.ref,
            actorRole,
            field: 'actor_skill.' + skill.index + '.' + field,
            value: item.value,
            knownness: item.knownness,
            evidenceClass: inventory.evidenceClass || 'observed_context',
            temporalScope: 'current_same_response_actor_inventory',
            sourcePath: inventory.sourcePath || 'me.skills',
            inventoryRevision: inventory.inventoryRevision || null
          });
        }
        const descriptorMetadataRead = ownField(skill, 'descriptorMetadata');
        if (!descriptorMetadataRead.present || descriptorMetadataRead.status !== 'present'
            || !isRecord(descriptorMetadataRead.value)) {
          throw new TypeError('controlled actor skill descriptor metadata must be an R422 own-data projection');
        }
        const descriptorMetadata = descriptorMetadataRead.value;
        const descriptorSchema = ownField(descriptorMetadata, 'schema');
        const descriptorKind = ownField(descriptorMetadata, 'descriptorSchema');
        const descriptorFieldsRead = ownField(descriptorMetadata, 'fields');
        const descriptorTemporalScope = ownField(descriptorMetadata, 'temporalScope');
        const descriptorDecisionEligible = ownField(descriptorMetadata, 'decisionEligible');
        if (!descriptorSchema.present || descriptorSchema.status !== 'present'
            || descriptorSchema.value !== SKILL_DESCRIPTOR_PROJECTION_SCHEMA
            || !descriptorKind.present || descriptorKind.status !== 'present'
            || !['legacy', 'rich_base', 'rich_advanced'].includes(descriptorKind.value)
            || !descriptorFieldsRead.present || descriptorFieldsRead.status !== 'present'
            || !isRecord(descriptorFieldsRead.value)
            || !descriptorTemporalScope.present || descriptorTemporalScope.status !== 'present'
            || descriptorTemporalScope.value !== 'current_same_response_actor_inventory'
            || !descriptorDecisionEligible.present || descriptorDecisionEligible.status !== 'present'
            || descriptorDecisionEligible.value !== false
            || !Number.isSafeInteger(skill.index) || skill.index < 0) {
          throw new TypeError('controlled actor skill descriptor metadata has an invalid schema or evidence scope');
        }
        const descriptorFields = descriptorFieldsRead.value;
        const descriptorFieldKeys = Reflect.ownKeys(descriptorFields);
        if (descriptorFieldKeys.length !== SKILL_DESCRIPTOR_FIELD_SPECS.length
            || descriptorFieldKeys.some(key => typeof key !== 'string'
              || !SKILL_DESCRIPTOR_FIELD_SPECS.some(spec => spec.field === key))) {
          throw new TypeError('controlled actor skill descriptor fields must match the complete R422 allowlist');
        }
        const descriptorEvidenceRef = inventory.evidenceRef;
        if (typeof descriptorEvidenceRef !== 'string' || !descriptorEvidenceRef.trim()) {
          throw new TypeError('controlled actor skill inventory evidence reference is required for descriptor features');
        }
        features.push({
          actorRef: actor.ref,
          actorRole,
          field: 'actor_skill.' + skill.index + '.descriptor.schema',
          value: descriptorKind.value,
          knownness: 'observed_descriptor_schema',
          evidenceClass: 'observed_context',
          temporalScope: 'current_same_response_actor_inventory',
          sourcePath: 'me.skills[' + skill.index + ']',
          evidenceRef: descriptorEvidenceRef,
          inventoryRevision: inventory.inventoryRevision || null,
          inventoryRevisionMeaning: 'sha256_of_exact_same_response_skill_inventory_values_not_a_server_loadout_revision',
          decisionEligible: false,
          serverActionAcceptance: 'not_established_by_skill_descriptor'
        });
        for (const spec of SKILL_DESCRIPTOR_FIELD_SPECS) {
          const itemRead = ownField(descriptorFields, spec.field);
          if (!itemRead.present || itemRead.status !== 'present' || !isRecord(itemRead.value)) {
            throw new TypeError('controlled actor skill descriptor field ' + spec.field + ' is missing or malformed');
          }
          const item = itemRead.value;
          const valueRead = ownField(item, 'value');
          const knownnessRead = ownField(item, 'knownness');
          const sourceFieldRead = ownField(item, 'sourceField');
          const sourcePathRead = ownField(item, 'sourcePath');
          const sourceValueTypeRead = ownField(item, 'sourceValueType');
          const temporalScopeRead = ownField(item, 'temporalScope');
          const evidenceClassRead = ownField(item, 'evidenceClass');
          const evidenceRefRead = ownField(item, 'evidenceRef');
          const decisionEligibleRead = ownField(item, 'decisionEligible');
          const sourceField = sourceFieldRead.present && sourceFieldRead.status === 'present'
            ? sourceFieldRead.value : undefined;
          const expectedSourcePath = 'me.skills[' + skill.index + '].'
            + (sourceField == null ? spec.sourceFields[0] : sourceField);
          if (!valueRead.present || valueRead.status !== 'present'
              || !knownnessRead.present || knownnessRead.status !== 'present'
              || typeof knownnessRead.value !== 'string' || !knownnessRead.value
              || !sourceFieldRead.present || sourceFieldRead.status !== 'present'
              || !(sourceFieldRead.value === null
                || (typeof sourceFieldRead.value === 'string'
                  && spec.sourceFields.includes(sourceFieldRead.value)))
              || !sourcePathRead.present || sourcePathRead.status !== 'present'
              || sourcePathRead.value !== expectedSourcePath
              || !sourceValueTypeRead.present || sourceValueTypeRead.status !== 'present'
              || typeof sourceValueTypeRead.value !== 'string'
              || !temporalScopeRead.present || temporalScopeRead.status !== 'present'
              || temporalScopeRead.value !== 'current_same_response_actor_inventory'
              || !evidenceClassRead.present || evidenceClassRead.status !== 'present'
              || !['observed_context', 'unknown'].includes(evidenceClassRead.value)
              || !evidenceRefRead.present || evidenceRefRead.status !== 'present'
              || evidenceRefRead.value !== descriptorEvidenceRef
              || !decisionEligibleRead.present || decisionEligibleRead.status !== 'present'
              || decisionEligibleRead.value !== false) {
            throw new TypeError('controlled actor skill descriptor field ' + spec.field
              + ' is not bound to the exact current-viewer inventory evidence');
          }
          features.push({
            actorRef: actor.ref,
            actorRole,
            field: 'actor_skill.' + skill.index + '.descriptor.' + spec.field,
            value: cloneOwnSkillDescriptorFeatureValue(valueRead.value,
              'me.skills[' + skill.index + '].descriptor.' + spec.field),
            knownness: knownnessRead.value,
            evidenceClass: evidenceClassRead.value,
            temporalScope: temporalScopeRead.value,
            sourceField: sourceFieldRead.value,
            sourcePath: sourcePathRead.value,
            sourceValueType: sourceValueTypeRead.value,
            evidenceRef: evidenceRefRead.value,
            inventoryRevision: inventory.inventoryRevision || null,
            inventoryRevisionMeaning: 'sha256_of_exact_same_response_skill_inventory_values_not_a_server_loadout_revision',
            decisionEligible: false,
            serverActionAcceptance: 'not_established_by_skill_descriptor'
          });
        }
      }
    } else {
      features.push({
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
    for (const [field, item] of Object.entries(actor.currentPrivateProfile?.channels || {})) {
      features.push({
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
    for (const exchange of actor.decisionTimeExchangeObservations || []) {
      for (const [field, item] of Object.entries(exchange.channels || {})) {
        features.push({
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
    for (const exchange of actor.decisionTimeExchangeObservations || []) {
      for (const [field, item] of Object.entries(exchange.exchangeResolution || {})) {
        features.push({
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
      for (const [field, item] of Object.entries(exchange.exchangeContext || {})) {
        features.push({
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
    for (const alternative of actor.latentAlternatives || []) {
      features.push({
        actorRef: actor.ref,
        actorRole,
        field: 'latent_profile.' + alternative.id,
        value: null,
        knownness: ['conditional_latest_exchange_profile', 'conditional_exchange_snapshot_profile']
          .includes(alternative.kind)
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

  // Check this capability after validating every actor's unknown-domain vector.
  // This preserves precise diagnostics for a corrupted teammate/opponent row
  // while still withholding the entire projection for a forged own inventory.
  if (!controlledActorInventoryValidation
      || !isRecord(controlledActorInventoryValidation.inventory)) {
    throw new TypeError('controlled actor skill inventory must retain exact source-issued R244 response binding');
  }
  {
    const inventory = controlledActorInventoryValidation.inventory;
    const currentSkillInventoryObserved = controlledActorInventoryValidation.currentSkillInventoryObserved;
    const responseLastLogId = belief.sourceEvidence?.responseCursor?.lastLogId;
    const controlledActorSide = belief.controlledActor.side;
    if (!Number.isSafeInteger(responseLastLogId) || responseLastLogId < 0
        || !['ally', 'enemy'].includes(controlledActorSide)) {
      throw new TypeError('controlled actor skill inventory must retain exact source-issued R244 response binding');
    }
    // Only the exact immutable object issued by the R244-backed normalizer may
    // turn skills.inventory into observed state. A copied record or a status
    // string supplied by a caller is not sufficient source evidence.
    if (currentSkillInventoryObserved) {
        const issuedInventorySha256 =
          NORMALIZED_CURRENT_ACTOR_SKILL_INVENTORY_CAPABILITIES.get(inventory);
        const expectedKnownness = inventory.status === 'observed_empty'
          ? 'observed_empty' : 'observed_inventory';
        const expectedFieldState = inventory.status === 'observed_empty'
          ? 'empty_array' : 'nonempty_array';
        const expectedEvidenceRef = 'live-response:' + String(belief.matchId)
          + ':me.skills@last_log_id:' + responseLastLogId;
        if (!issuedInventorySha256 || issuedInventorySha256 !== sha256(inventory)
            || !Object.isFrozen(inventory) || !Array.isArray(inventory.skills)
            || !Object.isFrozen(inventory.skills)
            || inventory.evidenceClass !== 'observed_context'
            || inventory.knownness !== expectedKnownness
            || inventory.source !== 'pvp_battle_state.php'
            || inventory.sourcePath !== 'me.skills'
            || inventory.temporalScope !== 'current_same_response_actor_inventory'
            || inventory.sourceFieldState !== expectedFieldState
            || inventory.descriptorProjectionSchema !== SKILL_DESCRIPTOR_PROJECTION_SCHEMA
            || inventory.matchId !== String(belief.matchId)
            || inventory.turnNo !== belief.decisionCursor.turnNo
            || inventory.observedAtLogId !== responseLastLogId
            || typeof inventory.actorRef !== 'string'
            || inventory.actorRef !== belief.controlledActor.ref
            || inventory.decisionEligible !== false
            || inventory.serverActionAcceptance !== 'not_established_by_skill_descriptor'
            || typeof inventory.inventoryRevision !== 'string'
            || !/^[0-9a-f]{64}$/i.test(inventory.inventoryRevision)
            || inventory.evidenceRef !== expectedEvidenceRef
            || !Array.isArray(inventory.skills)
            || (inventory.status === 'observed_empty' && inventory.skills.length !== 0)
            || (inventory.status === 'observed_nonempty' && inventory.skills.length === 0)) {
          throw new TypeError('controlled actor skill inventory must retain exact source-issued R244 response binding');
        }
      } else if (inventory.status !== 'not_supplied_to_belief_provider'
          || inventory.knownness !== 'unknown'
          || inventory.evidenceClass !== 'unknown'
          || inventory.source !== null
          || inventory.sourcePath !== null
          || inventory.inventoryRevision !== null
          || !Array.isArray(inventory.skills) || inventory.skills.length !== 0) {
        throw new TypeError('controlled actor unavailable skill inventory must remain explicitly unknown');
    }
  }

  const issuedBeliefSha256 = ISSUED_OPPONENT_RUNTIME_STATE_BELIEF_CAPABILITIES.get(belief);
  if (typeof issuedBeliefSha256 !== 'string'
      || !Object.isFrozen(belief)
      || issuedBeliefSha256 !== sha256(belief)) {
    throw new TypeError('belief must retain exact source-issued immutable R246 actor-world snapshot');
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
  LATENT_BUILD_STATE_SCHEMA,
  LATENT_BUILD_HYPOTHESIS_SCHEMA,
  buildOpponentRuntimeStateBelief,
  projectOpponentRuntimeStateFeatures,
  hashOpponentRuntimeStateValue: sha256
};
