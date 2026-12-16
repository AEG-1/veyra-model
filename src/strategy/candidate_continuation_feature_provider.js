'use strict';

const { sha256Hex } = __require('src/core/sha256.js');

const FEATURE_SCHEMA = 'veyra.wpr.candidate_continuation_public_sequence_features.r419.v7';
const FEATURE_PROVIDER_IDENTITY_SCHEMA =
  'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1';
const FEATURE_PROVIDER_ID = 'veyra-candidate-continuation-public-sequence-features';
const FEATURE_PROVIDER_VERSION = '7.0.0';
const OBSERVATION_SCHEMA = 'veyra_decision_observation_v1';
const FEATURE_CONTEXT_SCHEMA = 'veyra.wpr.candidate_continuation_feature_context.r419.v1';
const CONTINUATION_POINT_SCHEMA = 'veyra.r824.simulated_continuation_decision_point.v1';
const HISTORY_WINDOW = 8;
const SEQUENCE_ACTION_STEPS = 4;
const SEQUENCE_ACTION_FEATURES = Object.freeze([
  'present', 'events_since_cutoff_norm',
  'actor_is_self', 'actor_is_teammate', 'actor_is_opponent', 'actor_known',
  'target_is_self', 'target_is_teammate', 'target_is_opponent', 'target_known',
  'type_attack', 'type_native',
  'damage_per_self_max_hp', 'damage_known',
  'heal_per_self_max_hp', 'heal_known'
]);
const SEQUENCE_FEATURE_NAMES = Object.freeze(Array.from(
  { length: SEQUENCE_ACTION_STEPS }, (_, index) =>
    SEQUENCE_ACTION_FEATURES.map(name => 'sequence_lag_' + (index + 1) + '_' + name)
).flat());

const COUNTERS = Object.freeze([
  ['poison_turns', 'poisonTurns'],
  ['bleed_stacks', 'bleedStacks'],
  ['burn_turns', 'burnTurns'],
  ['stun_turns', 'stunTurns'],
  ['taunt_turns', 'tauntTurnsRemaining'],
  ['debuff_count', 'debuffCount']
]);

const SIDE_FEATURES = Object.freeze([
  'alive_fraction', 'alive_known_fraction',
  'hp_fraction_mean', 'hp_fraction_min', 'hp_known_fraction',
  'shield_fraction_mean', 'shield_known_fraction',
  'resource_fraction_mean', 'resource_known_fraction',
  'public_effect_nonempty_count_mean_norm', 'public_effect_nonempty_unit_fraction_lower_bound',
  'public_effect_stack_mean_norm', 'public_effect_stack_known_fraction',
  'public_effect_turns_mean_norm', 'public_effect_turns_known_fraction',
  'frostfire_positive_remaining_over_max_hp_mean_norm', 'frostfire_positive_unit_fraction_lower_bound',
  'frostfire_positive_ratio_observed_unit_fraction_lower_bound',
  ...COUNTERS.flatMap(([name]) => [name + '_mean', name + '_known_fraction'])
]);

const FEATURE_NAMES = Object.freeze([
  'self_hp_fraction', 'self_hp_known',
  'self_shield_fraction', 'self_shield_known',
  'self_resource_fraction', 'self_resource_known',
  ...SIDE_FEATURES.map(name => 'self_' + name),
  ...SIDE_FEATURES.map(name => 'opponent_' + name),
  'recent_event_count_norm',
  'recent_actor_action_count_norm',
  'recent_teammate_action_count_norm',
  'recent_opponent_action_count_norm',
  'recent_damage_per_self_max_hp',
  'recent_damage_known_fraction',
  'recent_heal_per_self_max_hp',
  'recent_heal_known_fraction',
  'recent_skill_diversity_norm',
  'recent_turn_span_norm',
  'recent_incoming_damage_recency_weighted_norm',
  'recent_incoming_damage_known_fraction',
  'recent_outgoing_damage_recency_weighted_norm',
  'recent_outgoing_damage_known_fraction',
  'recent_incoming_damage_momentum_norm',
  'recent_outgoing_damage_momentum_norm',
  'recent_opponent_focus_actor_fraction',
  'recent_opponent_focus_teammate_fraction',
  'recent_opponent_focus_known_fraction',
  'recent_opponent_target_switch_fraction',
  'recent_opponent_target_switch_known_fraction',
  'recent_action_side_switch_fraction',
  'recent_action_side_switch_known_fraction',
  'last_action_actor_is_self',
  'last_action_actor_is_teammate',
  'last_action_actor_is_opponent',
  'last_action_target_is_actor',
  'last_action_target_is_teammate',
  'last_action_target_known',
  'last_action_damage_per_self_max_hp',
  'last_action_damage_known',
  'last_action_heal_per_self_max_hp',
  'last_action_heal_known',
  'self_hp_x_incoming_damage_pressure',
  'opponent_hp_x_outgoing_damage_pressure',
  'self_stun_x_incoming_damage_pressure',
  'self_resource_x_incoming_damage_pressure',
  'legal_action_count_norm',
  'legal_attack_action_fraction',
  'legal_support_action_fraction',
  'legal_cost_mean_norm',
  'legal_cost_known_fraction',
  'actor_known_skill_count_norm',
  'actor_known_skill_available_fraction',
  'actor_known_skill_availability_known_fraction',
  ...SEQUENCE_FEATURE_NAMES
]);

const FEATURE_CONFIG = Object.freeze({
  schema: FEATURE_SCHEMA,
  version: FEATURE_PROVIDER_VERSION,
  observationSchema: OBSERVATION_SCHEMA,
  contextSchema: FEATURE_CONTEXT_SCHEMA,
  target: 'policy_side_win_conditional_on_non_draw_at_candidate_continuation',
  actorPerspective: 'same_actor_relative_self_and_opponent',
  unitInputs: 'units[].public_only',
  temporalInputs: 'last_eight_ordered_public_history_events_plus_four_newest_action_event_lags_and_public_event_gaps_before_same_actor_continuation',
  sequenceActionSteps: SEQUENCE_ACTION_STEPS,
  sequenceActionFeatureNames: SEQUENCE_ACTION_FEATURES,
  missingness: 'numeric_missingness_has_explicit_known_fraction_or_known_flag',
  cutoff: 'pre_action_exclusive',
  maxHistoryEvents: HISTORY_WINDOW,
  supportedRosterSizes: [2, 10],
  featureNames: FEATURE_NAMES,
  normalizations: {
    health: 'current_hp_divided_by_positive_max_hp',
    shield: 'current_shield_divided_by_positive_max_hp',
    resource: 'current_resource_divided_by_positive_resource_max',
    publicEffects: 'nonempty-unit count mean is conditional on nonempty projections; nonempty-unit fraction is a lower bound because missing or empty projections may be unknown; stack and turn summaries use explicitly numeric per-row values clipped at ten',
    frostfire: 'mean is over positive projected remaining damage with valid positive max HP; positive-unit and ratio-observed fractions are lower bounds because missing or zero projections do not prove absence',
    counters: 'mean_known_nonnegative_counter_clipped_to_five_then_divided_by_five',
    damageAndHeal: 'sum_of_last_eight_public_event_amounts_divided_by_actor_max_hp',
    sequenceDynamics: 'ordered_last_eight_action_events_with_linear_recency_weights_and_newer_minus_older_half_delta',
    targetFocus: 'opponent_action_target_refs_reduced_to_controlled_actor_or_teammate_role_counts',
    targetSwitches: 'adjacent opponent-action target comparisons only when both target references are known, with explicit comparison coverage',
    sideSwitches: 'adjacent action-actor side comparisons only when both sides are known, with explicit comparison coverage',
    interactions: 'bounded_state_by_recent_damage_pressure_products_for_logistic_nonlinearity',
    lastAction: 'last_public_action_reduced_to_actor_target_roles_and_known_numeric_damage_heal',
    orderedActionLags: 'four_newest_action_events_in_reverse_chronology_with_independent_actor_target_type_numeric_knownness_and_public_event_age_slots; event age counts all later public-history events before the exclusive cutoff and normalizes by seven',
    eventAndActionCounts: 'count_divided_by_eight_or_thirty_two_then_clipped_to_one',
    legalActionKinds: 'canonical_engine_kind_atk_or_legacy_attack_is_attack; heal_revive_and_support_are_support; unknown_kinds_are_unclassified'
  },
  exclusions: [
    'actor-private combat statistics',
    'opponent-private statistics and hidden opponent builds',
    'equipment, gear, pets, loadout, profile and inventory',
    'participant IDs and account identity',
    'post-decision terminal outcomes and candidate utility labels',
    'future trajectory events after the exclusive continuation cursor'
  ]
});

function fail(message, code = 'WPR_CONTINUATION_FEATURE_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function exactKeys(value, expected, label) {
  if (!isRecord(value)
      || Object.keys(value).sort().join('|') !== expected.slice().sort().join('|')) {
    fail(label + ' must contain exactly: ' + expected.join(', '));
  }
}

function nonempty(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a nonempty string');
  return value.trim();
}

function optionalNonnegative(record, key, label) {
  if (!Object.prototype.hasOwnProperty.call(record, key)) return null;
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    fail(label + '.' + key + ' must be an explicit finite nonnegative number');
  }
  return value;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function summarizeOptionalUnits(units, field, normalize = value => value) {
  const values = [];
  for (const unit of units) {
    const value = optionalNonnegative(unit.public, field, 'units[].public');
    if (value !== null) {
      const projected = normalize(value, unit);
      if (projected !== null) values.push(projected);
    }
  }
  return {
    value: mean(values),
    knownFraction: units.length ? values.length / units.length : 0
  };
}

function summarizeRatio(units, numeratorField, denominatorField) {
  const values = [];
  for (const unit of units) {
    const numerator = optionalNonnegative(unit.public, numeratorField, 'units[].public');
    const denominator = optionalNonnegative(unit.public, denominatorField, 'units[].public');
    if (numerator === null || denominator === null) continue;
    if (denominator <= 0) {
      if (numerator !== 0) fail('units[].public.' + denominatorField + ' is zero with a positive numerator');
      continue;
    }
    values.push(numerator / denominator);
  }
  return {
    value: mean(values),
    knownFraction: units.length ? values.length / units.length : 0
  };
}

function summarizePublicEffects(units) {
  const observedEffectCounts = [];
  const effectStackValues = [];
  const effectTurnValues = [];
  let observedEffectUnitCount = 0;
  let effectRowCount = 0;
  let effectStackKnownCount = 0;
  let effectTurnKnownCount = 0;
  let frostfirePositiveUnitCount = 0;
  const frostfireRatios = [];

  for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
    const publicState = units[unitIndex].public;
    if (Object.prototype.hasOwnProperty.call(publicState, 'effects')) {
      const effects = publicState.effects;
      if (!Array.isArray(effects) || effects.length > 128) {
        fail('units[].public.effects must be a bounded projected array when present');
      }
      if (effects.length > 0) {
        observedEffectUnitCount += 1;
        observedEffectCounts.push(clamp01(effects.length / 10));
      }
      for (let effectIndex = 0; effectIndex < effects.length; effectIndex += 1) {
        const effect = effects[effectIndex];
        const label = 'units[].public.effects[' + effectIndex + ']';
        let stacks = null;
        let turns = null;
        effectRowCount += 1;
        if (typeof effect === 'string') {
          if (!effect.trim()) fail(label + ' must be a nonempty projected effect kind');
        } else if (isRecord(effect)) {
          const keys = Object.keys(effect);
          if (keys.length === 0 || keys.some(key => !['kind', 'stacks', 'turns'].includes(key))) {
            fail(label + ' contains fields outside the public effect projection');
          }
          if (Object.prototype.hasOwnProperty.call(effect, 'kind')
              && (typeof effect.kind !== 'string' || !effect.kind.trim())) {
            fail(label + '.kind must be a nonempty projected string when present');
          }
          stacks = optionalNonnegative(effect, 'stacks', label);
          turns = optionalNonnegative(effect, 'turns', label);
        } else {
          fail(label + ' must be a string or projected public effect record');
        }
        if (stacks !== null) {
          effectStackKnownCount += 1;
          effectStackValues.push(clamp01(stacks / 10));
        }
        if (turns !== null) {
          effectTurnKnownCount += 1;
          effectTurnValues.push(clamp01(turns / 10));
        }
      }
    }

    const remaining = optionalNonnegative(publicState, 'frostfireRemaining', 'units[].public');
    if (remaining !== null && remaining > 0) {
      frostfirePositiveUnitCount += 1;
      const maxHP = optionalNonnegative(publicState, 'maxHP', 'units[].public');
      if (maxHP !== null && maxHP > 0) {
        frostfireRatios.push(clamp01(remaining / maxHP));
      }
    }
  }

  return {
    public_effect_nonempty_count_mean_norm: mean(observedEffectCounts),
    public_effect_nonempty_unit_fraction_lower_bound: units.length ? observedEffectUnitCount / units.length : 0,
    public_effect_stack_mean_norm: mean(effectStackValues),
    public_effect_stack_known_fraction: effectRowCount ? effectStackKnownCount / effectRowCount : 0,
    public_effect_turns_mean_norm: mean(effectTurnValues),
    public_effect_turns_known_fraction: effectRowCount ? effectTurnKnownCount / effectRowCount : 0,
    frostfire_positive_remaining_over_max_hp_mean_norm: mean(frostfireRatios),
    frostfire_positive_unit_fraction_lower_bound: units.length ? frostfirePositiveUnitCount / units.length : 0,
    frostfire_positive_ratio_observed_unit_fraction_lower_bound: units.length ? frostfireRatios.length / units.length : 0
  };
}

function summarizeSide(units) {
  const alive = units.filter(unit => typeof unit.public.alive === 'boolean');
  const health = [];
  for (const unit of units) {
    const hp = optionalNonnegative(unit.public, 'hp', 'units[].public');
    const maxHP = optionalNonnegative(unit.public, 'maxHP', 'units[].public');
    if (hp === null || maxHP === null) continue;
    if (maxHP <= 0 || hp > maxHP) fail('units[].public health ratio is invalid');
    health.push(hp / maxHP);
  }
  const shield = summarizeRatio(units, 'shield', 'maxHP');
  const resource = summarizeRatio(units, 'resource', 'resourceMax');
  const publicEffects = summarizePublicEffects(units);
  const result = {
    alive_fraction: alive.length ? alive.filter(unit => unit.public.alive).length / alive.length : 0,
    alive_known_fraction: units.length ? alive.length / units.length : 0,
    hp_fraction_mean: mean(health),
    hp_fraction_min: health.length ? Math.min(...health) : 0,
    hp_known_fraction: units.length ? health.length / units.length : 0,
    shield_fraction_mean: shield.value,
    shield_known_fraction: shield.knownFraction,
    resource_fraction_mean: resource.value,
    resource_known_fraction: resource.knownFraction,
    ...publicEffects
  };
  for (const [name, field] of COUNTERS) {
    const summary = summarizeOptionalUnits(units, field, value => Math.min(5, value) / 5);
    result[name + '_mean'] = summary.value;
    result[name + '_known_fraction'] = summary.knownFraction;
  }
  return result;
}

function validateContext(observation, context) {
  exactKeys(context, [
    'schema', 'featureCutoff', 'postDecisionOutcomeIncluded', 'rootDecisionPointIdentity',
    'sourceWorldIdentity', 'opponentPolicyIdentity', 'simulatorIdentity',
    'rolloutConfigurationSha256', 'continuationDecisionPointIdentity',
    'continuationCursor', 'continuationObservationSha256'
  ], 'featureContext');
  if (context.schema !== FEATURE_CONTEXT_SCHEMA
      || context.featureCutoff !== 'pre_action_exclusive'
      || context.postDecisionOutcomeIncluded !== false) {
    fail('candidate-continuation feature context must be exclusive pre-action information',
      'WPR_CONTINUATION_FEATURE_CUTOFF_INVALID');
  }
  const observationSha256 = sha256Hex(observation);
  if (context.continuationObservationSha256 !== observationSha256) {
    fail('feature context does not bind the exact immutable continuation observation',
      'WPR_CONTINUATION_FEATURE_OBSERVATION_MISMATCH');
  }
  const root = context.rootDecisionPointIdentity;
  const point = context.continuationDecisionPointIdentity;
  const cursor = context.continuationCursor;
  if (!isRecord(root) || !isRecord(point) || !isRecord(cursor)
      || root.schema !== 'veyra.strategic_move.decision_point_identity.r558.v1'
      || point.schema !== CONTINUATION_POINT_SCHEMA
      || !['ally', 'enemy'].includes(root.side)
      || point.side !== root.side
      || cursor.side !== root.side
      || point.actorId !== cursor.actorId
      || point.side !== cursor.side
      || sha256Hex(point.cursor) !== sha256Hex(cursor)
      || point.observationSha256 !== observationSha256
      || typeof cursor.actorId !== 'string' || !cursor.actorId.trim()
      || !Number.isSafeInteger(cursor.exclusiveEventOrder) || cursor.exclusiveEventOrder < 0
      || !Number.isSafeInteger(cursor.sameActorDecisionIndex) || cursor.sameActorDecisionIndex < 1) {
    fail('continuation feature context differs from the exact same-actor cursor/root decision',
      'WPR_CONTINUATION_FEATURE_CURSOR_MISMATCH');
  }
  // R824 continuations belong to the actor whose root action was evaluated.
  // Matching point/cursor actor IDs alone is insufficient if both are
  // substituted together at this independently callable feature boundary.
  if (typeof root.actorId !== 'string' || !root.actorId.trim()
      || point.actorId !== root.actorId || cursor.actorId !== root.actorId) {
    fail('continuation actor identity differs from the exact root decision actor',
      'WPR_CONTINUATION_FEATURE_ACTOR_IDENTITY_MISMATCH');
  }
  if (!isRecord(context.sourceWorldIdentity)
      || !isRecord(context.opponentPolicyIdentity)
      || !isRecord(context.simulatorIdentity)
      || typeof context.rolloutConfigurationSha256 !== 'string'
      || !/^[a-f0-9]{64}$/i.test(context.rolloutConfigurationSha256)) {
    fail('continuation feature context source/policy/simulator bindings are incomplete',
      'WPR_CONTINUATION_FEATURE_PROVENANCE_INVALID');
  }
  return { root, point, cursor };
}

function buildCandidateContinuationFeatures(observation, context) {
  if (!isRecord(observation) || observation.schema !== OBSERVATION_SCHEMA
      || !isRecord(observation.perspective)
      || !Array.isArray(observation.units)
      || !Array.isArray(observation.legalActions)
      || !Array.isArray(observation.actorKnownSkills)
      || !Array.isArray(observation.publicHistory)) {
    fail('observation must be a complete R173 decision observation');
  }
  const { root, point } = validateContext(observation, context);
  const actorRef = nonempty(observation.perspective.actorRef, 'observation.perspective.actorRef');
  const actorSide = observation.perspective.side;
  if (!['ally', 'enemy'].includes(actorSide) || actorSide !== root.side || actorSide !== point.side) {
    fail('observation perspective differs from the verified continuation actor side',
      'WPR_CONTINUATION_FEATURE_ACTOR_SIDE_MISMATCH');
  }
  if (observation.units.length !== 2 && observation.units.length !== 10) {
    fail('continuation observation must contain a supported 1v1 or 5v5 roster');
  }
  if (observation.publicHistory.length > 512) {
    fail('continuation public history exceeds the bounded feature projection input');
  }
  const seenRefs = new Set();
  const units = observation.units.map(unit => {
    if (!isRecord(unit) || Object.prototype.hasOwnProperty.call(unit, 'id')
        || Object.prototype.hasOwnProperty.call(unit, 'playerId')
        || Object.prototype.hasOwnProperty.call(unit, 'userId')
        || !['ally', 'enemy'].includes(unit.side)
        || typeof unit.ref !== 'string' || !/^(ally|enemy):[1-9][0-9]*$/.test(unit.ref)
        || !unit.ref.startsWith(unit.side + ':')
        || !isRecord(unit.public)) {
      fail('continuation unit crossed the structural public observation boundary');
    }
    if (seenRefs.has(unit.ref)) fail('continuation units have duplicate structural references');
    seenRefs.add(unit.ref);
    return unit;
  });
  if (!seenRefs.has(actorRef)) fail('continuation actor reference is absent from the roster');
  const selfUnits = units.filter(unit => unit.side === actorSide);
  const opponentUnits = units.filter(unit => unit.side !== actorSide);
  if (selfUnits.length !== opponentUnits.length || ![1, 5].includes(selfUnits.length)) {
    fail('continuation observation must contain a balanced 1v1 or 5v5 roster');
  }
  const actor = units.find(unit => unit.ref === actorRef);
  const actorPublic = actor.public;
  const actorHP = optionalNonnegative(actorPublic, 'hp', 'actor.public');
  const actorMaxHP = optionalNonnegative(actorPublic, 'maxHP', 'actor.public');
  const actorShield = optionalNonnegative(actorPublic, 'shield', 'actor.public');
  const actorResource = optionalNonnegative(actorPublic, 'resource', 'actor.public');
  const actorResourceMax = optionalNonnegative(actorPublic, 'resourceMax', 'actor.public');
  if (actorHP !== null && actorMaxHP !== null && (actorMaxHP <= 0 || actorHP > actorMaxHP)) {
    fail('actor public HP/maxHP ratio is invalid');
  }
  if (observation.publicHistory.some(event => event?.type === 'terminal')) {
    fail('post-terminal event appears before the continuation decision cutoff',
      'WPR_CONTINUATION_FEATURE_POST_DECISION_LEAKAGE');
  }

  const recent = observation.publicHistory.slice(-HISTORY_WINDOW);
  const sideByRef = new Map(units.map(unit => [unit.ref, unit.side]));
  let actorActionCount = 0;
  let teammateActionCount = 0;
  let opponentActionCount = 0;
  let damageTotal = 0;
  let damageKnown = 0;
  let healTotal = 0;
  let healKnown = 0;
  const skillNames = new Set();
  const turnNumbers = [];
  const actionTypes = new Set(['attack_action', 'native_action']);
  const actionSequence = [];
  const incomingDamageRows = [];
  const outgoingDamageRows = [];
  let incomingActionCount = 0;
  let outgoingActionCount = 0;
  let opponentTargetActionCount = 0;
  let opponentTargetKnownCount = 0;
  let opponentTargetActorCount = 0;
  let opponentTargetTeammateCount = 0;
  const opponentTargetSequence = [];
  for (let eventIndex = 0; eventIndex < recent.length; eventIndex += 1) {
    const event = recent[eventIndex];
    if (!isRecord(event)) fail('publicHistory entries must be objects');
    if (event.actorRef != null && !sideByRef.has(event.actorRef)) {
      fail('public history actor reference is not in the exact continuation roster');
    }
    if (event.targetRef != null && !sideByRef.has(event.targetRef)) {
      fail('public history target reference is not in the exact continuation roster');
    }
    const damage = optionalNonnegative(event, 'damage', 'publicHistory event');
    const heal = optionalNonnegative(event, 'heal', 'publicHistory event');
    if (actionTypes.has(event.type)) {
      const eventActorSide = event.actorRef == null ? null : sideByRef.get(event.actorRef);
      const eventTargetSide = event.targetRef == null ? null : sideByRef.get(event.targetRef);
      if (event.actorRef === actorRef) actorActionCount++;
      else if (eventActorSide === actorSide) teammateActionCount++;
      else if (eventActorSide !== null && eventActorSide !== undefined) opponentActionCount++;
      if (typeof event.skillName === 'string' && event.skillName.trim()) skillNames.add(event.skillName);
      const sequenceRow = {
        actorRef: event.actorRef ?? null,
        actorSide: eventActorSide ?? null,
        targetRef: event.targetRef ?? null,
        targetSide: eventTargetSide ?? null,
        actionType: event.type,
        damage,
        heal,
        recencyWeight: eventIndex + 1,
        eventIndex
      };
      actionSequence.push(sequenceRow);
      if (eventActorSide === actorSide && eventTargetSide !== null && eventTargetSide !== actorSide) {
        outgoingActionCount++;
        if (damage !== null) outgoingDamageRows.push(sequenceRow);
      }
      if (eventActorSide === null) {
        // An unknown actor may interrupt the opponent sequence; retain the gap.
        opponentTargetSequence.push(null);
      } else if (eventActorSide !== actorSide) {
        // Keep unknown targets in sequence so known targets are never made adjacent.
        opponentTargetSequence.push(event.targetRef ?? null);
        opponentTargetActionCount++;
        if (event.targetRef !== null && event.targetRef !== undefined) {
          opponentTargetKnownCount++;
          if (eventTargetSide === actorSide) {
            if (event.targetRef === actorRef) opponentTargetActorCount++;
            else opponentTargetTeammateCount++;
          }
        }
      }
      if (eventActorSide !== null && eventActorSide !== actorSide
          && eventTargetSide === actorSide) {
        incomingActionCount++;
        if (damage !== null) incomingDamageRows.push(sequenceRow);
      }
    }
    if (damage !== null) { damageTotal += damage; damageKnown++; }
    if (heal !== null) { healTotal += heal; healKnown++; }
    if (event.turnNo !== undefined) {
      if (!Number.isSafeInteger(event.turnNo) || event.turnNo < 0) {
        fail('public history turnNo must be a nonnegative integer');
      }
      turnNumbers.push(event.turnNo);
    }
  }

  const maxHP = actorMaxHP && actorMaxHP > 0 ? actorMaxHP : null;
  const opponentMaxHpValues = opponentUnits
    .map(unit => optionalNonnegative(unit.public, 'maxHP', 'units[].public'))
    .filter(value => value !== null && value > 0);
  const opponentMaxHP = opponentMaxHpValues.length
    ? mean(opponentMaxHpValues) : null;
  const legalActions = observation.legalActions;
  let attackCount = 0;
  let supportCount = 0;
  const costs = [];
  for (const action of legalActions) {
    if (!isRecord(action) || typeof action.handle !== 'string' || !action.handle.trim()) {
      fail('legal action projection contains an invalid candidate handle');
    }
    // The maintained Engine's canonical attack kind is `atk`; the
    // observation projection preserves that compact value. Treat only
    // explicit non-attack skill kinds as support, leaving unknown future
    // kinds unclassified instead of silently misreporting them as support.
    if (action.kind === 'atk' || action.kind === 'attack') attackCount++;
    else if (action.kind === 'heal' || action.kind === 'revive' || action.kind === 'support') {
      supportCount++;
    }
    const cost = optionalNonnegative(action, 'resourceCost', 'legalActions')
      ?? optionalNonnegative(action, 'cost', 'legalActions')
      ?? optionalNonnegative(action, 'tokenCost', 'legalActions');
    if (cost !== null) costs.push(cost);
  }
  const knownSkills = observation.actorKnownSkills;
  let knownAvailabilityCount = 0;
  let availableSkillCount = 0;
  for (const skill of knownSkills) {
    if (typeof skill === 'string') continue;
    if (!isRecord(skill)) fail('actorKnownSkills contains a malformed entry');
    if (typeof skill.available === 'boolean') {
      knownAvailabilityCount++;
      if (skill.available) availableSkillCount++;
    }
  }

  const selfSummary = summarizeSide(selfUnits);
  const opponentSummary = summarizeSide(opponentUnits);
  const features = {
    self_hp_fraction: actorHP !== null && maxHP ? actorHP / maxHP : 0,
    self_hp_known: actorHP !== null && maxHP ? 1 : 0,
    self_shield_fraction: actorShield !== null && maxHP ? actorShield / maxHP : 0,
    self_shield_known: actorShield !== null && maxHP ? 1 : 0,
    self_resource_fraction: actorResource !== null && actorResourceMax !== null && actorResourceMax > 0
      ? actorResource / actorResourceMax : 0,
    self_resource_known: actorResource !== null && actorResourceMax !== null && actorResourceMax > 0 ? 1 : 0
  };
  for (const name of SIDE_FEATURES) {
    features['self_' + name] = selfSummary[name];
    features['opponent_' + name] = opponentSummary[name];
  }
  features.recent_event_count_norm = clamp01(recent.length / HISTORY_WINDOW);
  features.recent_actor_action_count_norm = clamp01(actorActionCount / HISTORY_WINDOW);
  features.recent_teammate_action_count_norm = clamp01(teammateActionCount / HISTORY_WINDOW);
  features.recent_opponent_action_count_norm = clamp01(opponentActionCount / HISTORY_WINDOW);
  features.recent_damage_per_self_max_hp = maxHP ? clamp01(damageTotal / maxHP) : 0;
  features.recent_damage_known_fraction = recent.length ? damageKnown / recent.length : 0;
  features.recent_heal_per_self_max_hp = maxHP ? clamp01(healTotal / maxHP) : 0;
  features.recent_heal_known_fraction = recent.length ? healKnown / recent.length : 0;
  features.recent_skill_diversity_norm = clamp01(skillNames.size / HISTORY_WINDOW);
  features.recent_turn_span_norm = turnNumbers.length
    ? clamp01((Math.max(...turnNumbers) - Math.min(...turnNumbers)) / HISTORY_WINDOW) : 0;

  const weightedDamage = (rows, denominator) => {
    const weightTotal = rows.reduce((sum, row) => sum + row.recencyWeight, 0);
    if (!denominator || denominator <= 0 || weightTotal <= 0) return 0;
    const total = rows.reduce((sum, row) => sum + row.damage * row.recencyWeight, 0);
    return clamp01((total / weightTotal) / denominator);
  };
  const halfPoint = Math.floor(recent.length / 2);
  const halfDelta = (rows, denominator) => {
    if (!denominator || denominator <= 0) return 0;
    const older = rows.filter(row => row.eventIndex < halfPoint)
      .reduce((sum, row) => sum + row.damage, 0);
    const newer = rows.filter(row => row.eventIndex >= halfPoint)
      .reduce((sum, row) => sum + row.damage, 0);
    return Math.max(-1, Math.min(1, (newer - older) / denominator));
  };
  features.recent_incoming_damage_recency_weighted_norm = weightedDamage(incomingDamageRows, maxHP);
  features.recent_incoming_damage_known_fraction = incomingActionCount
    ? incomingDamageRows.length / incomingActionCount : 0;
  features.recent_outgoing_damage_recency_weighted_norm = weightedDamage(outgoingDamageRows, opponentMaxHP);
  features.recent_outgoing_damage_known_fraction = outgoingActionCount
    ? outgoingDamageRows.length / outgoingActionCount : 0;
  features.recent_incoming_damage_momentum_norm = halfDelta(incomingDamageRows, maxHP);
  features.recent_outgoing_damage_momentum_norm = halfDelta(outgoingDamageRows, opponentMaxHP);
  features.recent_opponent_focus_actor_fraction = opponentTargetKnownCount
    ? opponentTargetActorCount / opponentTargetKnownCount : 0;
  features.recent_opponent_focus_teammate_fraction = opponentTargetKnownCount
    ? opponentTargetTeammateCount / opponentTargetKnownCount : 0;
  features.recent_opponent_focus_known_fraction = opponentTargetActionCount
    ? opponentTargetKnownCount / opponentTargetActionCount : 0;
  let opponentTargetSwitches = 0;
  let opponentTargetSwitchComparisons = 0;
  for (let index = 1; index < opponentTargetSequence.length; index += 1) {
    const previousTarget = opponentTargetSequence[index - 1];
    const currentTarget = opponentTargetSequence[index];
    if (previousTarget === null || currentTarget === null) continue;
    opponentTargetSwitchComparisons++;
    if (currentTarget !== previousTarget) opponentTargetSwitches++;
  }
  features.recent_opponent_target_switch_fraction = opponentTargetSwitchComparisons
    ? opponentTargetSwitches / opponentTargetSwitchComparisons : 0;
  features.recent_opponent_target_switch_known_fraction = opponentTargetSequence.length > 1
    ? opponentTargetSwitchComparisons / (opponentTargetSequence.length - 1) : 0;

  let actionSideSwitches = 0;
  let actionSideSwitchComparisons = 0;
  for (let index = 1; index < actionSequence.length; index += 1) {
    const previousSide = actionSequence[index - 1].actorSide;
    const currentSide = actionSequence[index].actorSide;
    if (!['ally', 'enemy'].includes(previousSide) || !['ally', 'enemy'].includes(currentSide)) {
      continue;
    }
    actionSideSwitchComparisons++;
    if (currentSide !== previousSide) actionSideSwitches++;
  }
  features.recent_action_side_switch_fraction = actionSideSwitchComparisons
    ? actionSideSwitches / actionSideSwitchComparisons : 0;
  features.recent_action_side_switch_known_fraction = actionSequence.length > 1
    ? actionSideSwitchComparisons / (actionSequence.length - 1) : 0;
  const lastAction = actionSequence.length ? actionSequence[actionSequence.length - 1] : null;
  features.last_action_actor_is_self = lastAction && lastAction.actorRef === actorRef ? 1 : 0;
  features.last_action_actor_is_teammate = lastAction
    && lastAction.actorSide === actorSide && lastAction.actorRef !== actorRef ? 1 : 0;
  features.last_action_actor_is_opponent = lastAction
    && (lastAction.actorSide === 'ally' || lastAction.actorSide === 'enemy')
    && lastAction.actorSide !== actorSide ? 1 : 0;
  features.last_action_target_is_actor = lastAction && lastAction.targetRef === actorRef ? 1 : 0;
  features.last_action_target_is_teammate = lastAction
    && lastAction.targetSide === actorSide && lastAction.targetRef !== actorRef ? 1 : 0;
  features.last_action_target_known = lastAction && lastAction.targetRef !== null ? 1 : 0;
  features.last_action_damage_per_self_max_hp = lastAction && lastAction.damage !== null && maxHP
    ? clamp01(lastAction.damage / maxHP) : 0;
  features.last_action_damage_known = lastAction && lastAction.damage !== null ? 1 : 0;
  features.last_action_heal_per_self_max_hp = lastAction && lastAction.heal !== null && maxHP
    ? clamp01(lastAction.heal / maxHP) : 0;
  features.last_action_heal_known = lastAction && lastAction.heal !== null ? 1 : 0;

  // Preserve four explicit action lags instead of reducing all chronology to
  // pooled counts, momentum and the final action. Lags are newest-first; an
  // absent event leaves a zero/present=0 slot, while an event with unknown
  // actor/target retains present=1 and knownness=0.
  const sequenceActions = actionSequence.slice(-SEQUENCE_ACTION_STEPS).reverse();
  const actionRole = (ref, side) => {
    if (ref === actorRef) return 'self';
    if (side === actorSide) return 'teammate';
    if (side === 'ally' || side === 'enemy') return 'opponent';
    return null;
  };
  for (let stepIndex = 0; stepIndex < SEQUENCE_ACTION_STEPS; stepIndex += 1) {
    const lag = stepIndex + 1;
    const action = sequenceActions[stepIndex] ?? null;
    const prefix = 'sequence_lag_' + lag + '_';
    features[prefix + 'present'] = action ? 1 : 0;
    features[prefix + 'events_since_cutoff_norm'] = action
      ? clamp01((recent.length - 1 - action.eventIndex) / (HISTORY_WINDOW - 1)) : 0;
    const actorRole = action ? actionRole(action.actorRef, action.actorSide) : null;
    const targetRole = action ? actionRole(action.targetRef, action.targetSide) : null;
    features[prefix + 'actor_is_self'] = actorRole === 'self' ? 1 : 0;
    features[prefix + 'actor_is_teammate'] = actorRole === 'teammate' ? 1 : 0;
    features[prefix + 'actor_is_opponent'] = actorRole === 'opponent' ? 1 : 0;
    features[prefix + 'actor_known'] = actorRole !== null ? 1 : 0;
    features[prefix + 'target_is_self'] = targetRole === 'self' ? 1 : 0;
    features[prefix + 'target_is_teammate'] = targetRole === 'teammate' ? 1 : 0;
    features[prefix + 'target_is_opponent'] = targetRole === 'opponent' ? 1 : 0;
    features[prefix + 'target_known'] = targetRole !== null ? 1 : 0;
    features[prefix + 'type_attack'] = action && action.actionType === 'attack_action' ? 1 : 0;
    features[prefix + 'type_native'] = action && action.actionType === 'native_action' ? 1 : 0;
    features[prefix + 'damage_per_self_max_hp'] = action && action.damage !== null && maxHP
      ? clamp01(action.damage / maxHP) : 0;
    features[prefix + 'damage_known'] = action && action.damage !== null ? 1 : 0;
    features[prefix + 'heal_per_self_max_hp'] = action && action.heal !== null && maxHP
      ? clamp01(action.heal / maxHP) : 0;
    features[prefix + 'heal_known'] = action && action.heal !== null ? 1 : 0;
  }

  features.self_hp_x_incoming_damage_pressure = clamp01(
    (features.self_hp_fraction ?? 0) * features.recent_incoming_damage_recency_weighted_norm
  );
  features.opponent_hp_x_outgoing_damage_pressure = clamp01(
    (opponentSummary.hp_fraction_mean ?? 0) * features.recent_outgoing_damage_recency_weighted_norm
  );
  features.self_stun_x_incoming_damage_pressure = clamp01(
    selfSummary.stun_turns_mean * features.recent_incoming_damage_recency_weighted_norm
  );
  features.self_resource_x_incoming_damage_pressure = clamp01(
    features.self_resource_fraction * features.recent_incoming_damage_recency_weighted_norm
  );
  features.legal_action_count_norm = clamp01(legalActions.length / 32);
  features.legal_attack_action_fraction = legalActions.length ? attackCount / legalActions.length : 0;
  features.legal_support_action_fraction = legalActions.length ? supportCount / legalActions.length : 0;
  features.legal_cost_mean_norm = clamp01(mean(costs) / 20);
  features.legal_cost_known_fraction = legalActions.length ? costs.length / legalActions.length : 0;
  features.actor_known_skill_count_norm = clamp01(knownSkills.length / 32);
  features.actor_known_skill_available_fraction = knownAvailabilityCount
    ? availableSkillCount / knownAvailabilityCount : 0;
  features.actor_known_skill_availability_known_fraction = knownSkills.length
    ? knownAvailabilityCount / knownSkills.length : 0;

  const ordered = {};
  for (const name of FEATURE_NAMES) {
    if (!Object.prototype.hasOwnProperty.call(features, name) || !Number.isFinite(features[name])) {
      fail('continuation feature ' + name + ' is missing or non-finite');
    }
    ordered[name] = features[name];
  }
  if (Object.keys(features).length !== FEATURE_NAMES.length) {
    fail('continuation feature output does not match the exact R419 schema');
  }
  return Object.freeze(ordered);
}

function createCandidateContinuationFeatureProviderIdentity({ sourceSha256 } = {}) {
  if (typeof sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sourceSha256)) {
    fail('sourceSha256 must come from the registered candidate-continuation feature provider module entry');
  }
  return Object.freeze({
    schema: FEATURE_PROVIDER_IDENTITY_SCHEMA,
    id: FEATURE_PROVIDER_ID,
    version: FEATURE_PROVIDER_VERSION,
    configSha256: sha256Hex(FEATURE_CONFIG),
    sourceSha256: sourceSha256.toLowerCase()
  });
}

function createCandidateContinuationFeatureProvider({ sourceSha256 } = {}) {
  const identity = createCandidateContinuationFeatureProviderIdentity({ sourceSha256 });
  return Object.freeze({
    schema: FEATURE_SCHEMA,
    identity,
    identitySha256: sha256Hex(identity),
    featureNames: FEATURE_NAMES,
    featureProvider: buildCandidateContinuationFeatures
  });
}

module.exports = Object.freeze({
  FEATURE_SCHEMA,
  FEATURE_PROVIDER_ID,
  FEATURE_PROVIDER_VERSION,
  SEQUENCE_ACTION_STEPS,
  SEQUENCE_ACTION_FEATURES,
  FEATURE_NAMES,
  FEATURE_CONFIG,
  buildCandidateContinuationFeatures,
  createCandidateContinuationFeatureProviderIdentity,
  createCandidateContinuationFeatureProvider
});
