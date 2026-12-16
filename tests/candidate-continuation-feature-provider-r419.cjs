'use strict';

require('../scripts/test-support/register-source-loader.cjs');
global.nativeRequire = require;
global.__nativeRequire = require;

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const R419 = require('../training/wpr/engine_selfplay_wpr_population.js');
const Features = require('../src/strategy/candidate_continuation_feature_provider.js');
const RuntimeInference = global.__require('src/strategy/wpr_model_inference.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');

const sourcePath = path.join(__dirname, '..', 'src/strategy/candidate_continuation_feature_provider.js');
const sourceSha256 = crypto.createHash('sha256').update(fs.readFileSync(sourcePath)).digest('hex');
const bundle = R419.createCandidateContinuationFeatureProvider({ sourceSha256 });
assert.equal(bundle.schema, Features.FEATURE_SCHEMA);
assert.equal(Features.FEATURE_SCHEMA, 'veyra.wpr.candidate_continuation_public_sequence_features.r419.v7');
assert.equal(bundle.identity.version, '7.0.0');
assert.equal(RuntimeInference.CANDIDATE_CONTINUATION_FEATURE_PROVIDER.identity.version, '7.0.0',
  'training and browser runtime pin the same v7 feature provider contract');
assert.deepEqual(bundle.featureNames, Features.FEATURE_NAMES);
assert.match(Features.FEATURE_CONFIG.normalizations.publicEffects,
  /conditional on nonempty projections.*lower bound/,
  'sparse effect-count features must disclose conditional/lower-bound semantics');
assert.match(Features.FEATURE_CONFIG.normalizations.frostfire,
  /positive-unit and ratio-observed fractions are lower bounds/,
  'sparse Frostfire prevalence/coverage must disclose lower-bound semantics');
assert.equal(bundle.identity.sourceSha256, sourceSha256);
assert.equal(bundle.identitySha256, Learning.digest(bundle.identity));
assert.equal(bundle.identity.id, 'veyra-candidate-continuation-public-sequence-features');
assert.equal(RuntimeInference.CANDIDATE_CONTINUATION_FEATURE_PROVIDER.identity.sourceSha256, sourceSha256,
  'browser WPR runtime pins exact shared provider bytes');
assert.equal(RuntimeInference.buildCandidateContinuationFeatures, Features.buildCandidateContinuationFeatures,
  'training and browser WPR share the same feature implementation');
assert.equal(Object.isFrozen(bundle.identity), true);

const decisionCursor = { turnNo: 7, actionIndex: 2, eventOrder: 9 };
const continuationCursor = {
  schema: 'veyra.r824.simulated_continuation_decision_point.v1',
  rootDecisionCursor: decisionCursor,
  simulatedActionIndex: 4,
  exclusiveEventOrder: 12,
  sameActorDecisionIndex: 2,
  actorId: 'actor-private-id-not-projected',
  side: 'ally'
};
const rootDecisionPointIdentity = {
  schema: 'veyra.strategic_move.decision_point_identity.r558.v1',
  actorId: continuationCursor.actorId,
  side: 'ally',
  decisionCursor,
  rootStateSha256: Learning.digest({ root: 1 }),
  candidateSetSha256: Learning.digest(['candidate:0', 'candidate:1']),
  candidateCount: 2
};
const observation = {
  schema: 'veyra_decision_observation_v1',
  perspective: { actorRef: 'ally:1', side: 'ally' },
  units: [
    {
      ref: 'ally:1', side: 'ally',
      public: {
        class: 'Knight', hp: 70, maxHP: 100, alive: true, shield: 20,
        resource: 5, resourceMax: 10, damageDealt: 30,
        poisonTurns: 2, bleedStacks: 1, bleedTurns: 2, burnTurns: 0,
        stunTurns: 0, tauntTurnsRemaining: 0, debuffCount: 1,
        frostfireRemaining: 12,
        effects: [{ kind: 'poison', stacks: 1, turns: 2 }]
      },
      actorPrivate: { attackCore: 999999, attackEquipment: 999999, petAttackRaw: 999999 }
    },
    {
      ref: 'enemy:1', side: 'enemy',
      public: {
        class: 'Mage', hp: 45, maxHP: 90, alive: true, shield: 5,
        resource: 2, resourceMax: 8, damageDealt: 45,
        poisonTurns: 0, bleedStacks: 0, bleedTurns: 0, burnTurns: 1,
        stunTurns: 0, tauntTurnsRemaining: 1, debuffCount: 2,
        frostfireRemaining: 0,
        effects: [{ kind: 'burn', stacks: 1, turns: 1 }]
      },
      actorPrivate: { attackCore: 1, equipment: { secret: true }, pet: { secret: true } }
    }
  ],
  actorKnownSkills: [
    { index: 0, skillName: 'Strike', available: true, cooldownRemaining: 0 },
    { index: 1, skillName: 'Guard', available: false, cooldownRemaining: 2 }
  ],
  legalActions: [
    { handle: 'candidate:0', skill: 'Strike', kind: 'attack', target: 'enemy:1', resourceCost: 2 },
    { handle: 'candidate:1', skill: 'Guard', kind: 'shield', target: 'ally:1', resourceCost: 1 }
  ],
  publicHistory: [
    { type: 'attack_action', actorRef: 'ally:1', targetRef: 'enemy:1', skillName: 'Strike', damage: 18, turnNo: 5 },
    { type: 'attack_action', actorRef: 'enemy:1', targetRef: 'ally:1', skillName: 'Counter', damage: 9, turnNo: 6 },
    { type: 'native_action', actorRef: 'ally:1', targetRef: 'ally:1', skillName: 'Guard', heal: 4, turnNo: 7 }
  ],
  turn: { events: [], skippedActorRefs: [] }
};
function contextFor(observed) {
  const observationSha256 = Learning.digest(observed);
  return {
    schema: 'veyra.wpr.candidate_continuation_feature_context.r419.v1',
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false,
    rootDecisionPointIdentity,
    sourceWorldIdentity: { worldId: 'world-a', evidenceClass: 'simulator_assumption' },
    opponentPolicyIdentity: { id: 'policy-a', version: 'v1', configSha256: '1'.repeat(64) },
    simulatorIdentity: { id: 'r173', version: 'v1', configSha256: '2'.repeat(64), sourceSha256: '3'.repeat(64) },
    rolloutConfigurationSha256: '4'.repeat(64),
    continuationDecisionPointIdentity: {
      schema: continuationCursor.schema,
      rootDecisionPointSha256: Learning.digest(rootDecisionPointIdentity),
      actorId: continuationCursor.actorId,
      side: continuationCursor.side,
      cursor: continuationCursor,
      stateSha256: Learning.digest({ state: 2 }),
      observationSha256,
      candidateSetSha256: Learning.digest(['continuation:0']),
      candidateCount: 1
    },
    continuationCursor,
    continuationObservationSha256: observationSha256
  };
}

const context = contextFor(observation);
const features = bundle.featureProvider(observation, context);
assert.deepEqual(Object.keys(features), bundle.featureNames);
assert.ok(Object.values(features).every(Number.isFinite));
assert.equal(features.self_hp_fraction, 0.7);
assert.equal(features.self_hp_known, 1);
assert.equal(features.self_shield_fraction, 0.2);
assert.equal(features.self_resource_fraction, 0.5);
assert.equal(features.self_public_effect_nonempty_count_mean_norm, 0.1);
assert.equal(features.self_public_effect_nonempty_unit_fraction_lower_bound, 1);
assert.equal(features.self_public_effect_stack_mean_norm, 0.1);
assert.equal(features.self_public_effect_stack_known_fraction, 1);
assert.equal(features.self_public_effect_turns_mean_norm, 0.2);
assert.equal(features.self_public_effect_turns_known_fraction, 1);
assert.equal(features.self_frostfire_positive_remaining_over_max_hp_mean_norm, 0.12);
assert.equal(features.self_frostfire_positive_unit_fraction_lower_bound, 1);
assert.equal(features.self_frostfire_positive_ratio_observed_unit_fraction_lower_bound, 1);
assert.equal(features.opponent_public_effect_nonempty_count_mean_norm, 0.1);
assert.equal(features.opponent_public_effect_nonempty_unit_fraction_lower_bound, 1);
assert.equal(features.opponent_public_effect_stack_mean_norm, 0.1);
assert.equal(features.opponent_public_effect_stack_known_fraction, 1);
assert.equal(features.opponent_public_effect_turns_mean_norm, 0.1);
assert.equal(features.opponent_public_effect_turns_known_fraction, 1);
assert.equal(features.opponent_frostfire_positive_remaining_over_max_hp_mean_norm, 0);
assert.equal(features.opponent_frostfire_positive_unit_fraction_lower_bound, 0,
  'a projected zero Frostfire total is not evidence of observed absence');
assert.equal(features.opponent_frostfire_positive_ratio_observed_unit_fraction_lower_bound, 0);
assert.equal(features.opponent_hp_fraction_mean, 0.5);

// Verify the v7 inputs through the maintained source-to-public projection, not
// only through a hand-built public observation fixture. Raw Engine status rows
// become the same structural public effects/Frostfire fields consumed by the
// candidate-continuation provider; participant IDs and actor-private stats do
// not cross this projection.
const projectionActorId = continuationCursor.actorId;
const projectionOpponentId = 'opponent-native-id-not-projected';
const projectedSourceRoster = [
  {
    id: projectionActorId,
    side: 'ally',
    position: 1,
    class: 'Knight',
    hp: 70,
    maxHP: 100,
    alive: true,
    shield: 20,
    resource: 5,
    resourceMax: 10,
    damageDealt: 30,
    poisonTurns: 2,
    bleedStacks: 1,
    bleedTurns: 2,
    burnTurns: 0,
    stunTurns: 0,
    tauntTurnsRemaining: 0,
    debuffCount: 1,
    attackCore: 999999,
    effects: [{ kind: 'poison', stacks: 1, turns: 2 }],
    frostfireEffects: [{ remainingDamage: 12, turnsRemaining: 2 }]
  },
  {
    id: projectionOpponentId,
    side: 'enemy',
    position: 1,
    class: 'Mage',
    hp: 45,
    maxHP: 90,
    alive: true,
    shield: 5,
    resource: 2,
    resourceMax: 8,
    damageDealt: 45,
    poisonTurns: 0,
    bleedStacks: 0,
    bleedTurns: 0,
    burnTurns: 1,
    stunTurns: 0,
    tauntTurnsRemaining: 1,
    debuffCount: 2,
    attackCore: 1,
    effects: [{ kind: 'burn', stacks: 1, turns: 1 }],
    frostfireEffects: []
  }
];
const projectedObservation = StrategicObservation.projectVeyraDecisionObservation({
  roster: projectedSourceRoster,
  actorId: projectionActorId,
  legalActions: [{
    actorId: projectionActorId,
    skill: 'Strike',
    kind: 'attack',
    targetId: projectionOpponentId
  }],
  publicHistory: []
});
assert.equal(Object.hasOwn(projectedObservation.units[0], 'id'), false);
assert.equal(Object.hasOwn(projectedObservation.units[0], 'actorPrivate'), true);
assert.equal(Object.hasOwn(projectedObservation.units[1], 'actorPrivate'), false);
assert.deepEqual(projectedObservation.units[0].public.effects, [
  { kind: 'poison', stacks: 1, turns: 2 }
]);
assert.equal(projectedObservation.units[0].public.frostfireRemaining, 12);
assert.deepEqual(projectedObservation.units[1].public.effects, [
  { kind: 'burn', stacks: 1, turns: 1 }
]);
assert.equal(projectedObservation.units[1].public.frostfireRemaining, 0);
const projectedFeatures = bundle.featureProvider(
  projectedObservation, contextFor(projectedObservation)
);
for (const name of Object.keys(features).filter(key =>
  key.includes('public_effect_') || key.includes('frostfire_'))) {
  assert.equal(projectedFeatures[name], features[name],
    name + ' must be computed identically from the real public projector output');
}

// The same maintained public projection must preserve the v7 effect/Frostfire
// contract for a complete 5v5 roster, not only the 1v1 source fixture above.
// These are structural projection fixtures, not real-match or model-quality
// evidence.
const projectedFiveVFiveSourceRoster = [];
const allyEffectInputs = [
  [{ kind: 'poison', stacks: 1, turns: 2 }],
  [{ kind: 'burn', stacks: 2, turns: 3 }, { kind: 'stun' }],
  [], [], []
];
const allyFrostfireInputs = [
  [{ remainingDamage: 12, turnsRemaining: 2 }],
  [{ remainingDamage: 5, turnsRemaining: 1 }, { remainingDamage: 3, turnsRemaining: 1 }],
  [], [], []
];
const enemyEffectInputs = [
  [{ kind: 'burn', stacks: 1, turns: 1 }],
  [],
  ['poison'],
  [], []
];
const enemyFrostfireInputs = [
  [],
  [{ remainingDamage: 9, turnsRemaining: 2 }, { remainingDamage: 9, turnsRemaining: 1 }],
  [], [], []
];
for (let position = 1; position <= 5; position += 1) {
  const allySource = structuredClone(projectedSourceRoster[0]);
  allySource.id = position === 1 ? projectionActorId : 'ally-native-' + position;
  allySource.position = position;
  allySource.maxHP = 100;
  allySource.effects = allyEffectInputs[position - 1];
  allySource.frostfireEffects = allyFrostfireInputs[position - 1];
  allySource.attackCore = 1000 + position;
  projectedFiveVFiveSourceRoster.push(allySource);

  const enemySource = structuredClone(projectedSourceRoster[1]);
  enemySource.id = position === 1 ? projectionOpponentId : 'enemy-native-' + position;
  enemySource.position = position;
  enemySource.maxHP = 90;
  enemySource.effects = enemyEffectInputs[position - 1];
  enemySource.frostfireEffects = enemyFrostfireInputs[position - 1];
  enemySource.attackCore = 2000 + position;
  projectedFiveVFiveSourceRoster.push(enemySource);
}
const projectedFiveVFiveObservation = StrategicObservation.projectVeyraDecisionObservation({
  roster: projectedFiveVFiveSourceRoster,
  actorId: projectionActorId,
  legalActions: [{
    actorId: projectionActorId,
    skill: 'Strike',
    kind: 'attack',
    targetId: projectionOpponentId
  }],
  publicHistory: []
});
assert.equal(projectedFiveVFiveObservation.units.length, 10);
assert.deepEqual(projectedFiveVFiveObservation.units.map(unit => unit.ref), [
  'ally:1', 'enemy:1', 'ally:2', 'enemy:2', 'ally:3',
  'enemy:3', 'ally:4', 'enemy:4', 'ally:5', 'enemy:5'
]);
assert.ok(projectedFiveVFiveObservation.units.every(unit =>
  !Object.hasOwn(unit, 'id') && !Object.hasOwn(unit.public, 'attackCore')),
'5v5 source participant IDs and private attack stats stay outside the public projection');
assert.ok(projectedFiveVFiveObservation.units.every(unit =>
  Object.hasOwn(unit, 'actorPrivate') === (unit.ref === 'ally:1')),
'only the controlled actor receives its private feature block');
const projectedFiveVFiveByRef = new Map(
  projectedFiveVFiveObservation.units.map(unit => [unit.ref, unit])
);
assert.equal(projectedFiveVFiveByRef.get('ally:2').public.frostfireRemaining, 8,
  'multiple public Frostfire rows are aggregated before feature extraction');
assert.equal(projectedFiveVFiveByRef.get('enemy:2').public.frostfireRemaining, 18);
const projectedFiveVFiveFeatures = bundle.featureProvider(
  projectedFiveVFiveObservation, contextFor(projectedFiveVFiveObservation)
);
const closeTo = (actual, expected, label) => assert.ok(
  Math.abs(actual - expected) < 1e-12,
  label + ': expected ' + expected + ', received ' + actual
);
closeTo(projectedFiveVFiveFeatures.self_public_effect_nonempty_count_mean_norm, 0.15,
  '5v5 self public effect count mean');
assert.equal(projectedFiveVFiveFeatures.self_public_effect_nonempty_unit_fraction_lower_bound, 2 / 5);
closeTo(projectedFiveVFiveFeatures.self_public_effect_stack_mean_norm, 0.15,
  '5v5 self known effect stack mean');
assert.equal(projectedFiveVFiveFeatures.self_public_effect_stack_known_fraction, 2 / 3);
assert.equal(projectedFiveVFiveFeatures.self_public_effect_turns_mean_norm, 0.25);
assert.equal(projectedFiveVFiveFeatures.self_public_effect_turns_known_fraction, 2 / 3);
closeTo(projectedFiveVFiveFeatures.self_frostfire_positive_remaining_over_max_hp_mean_norm, 0.1,
  '5v5 self Frostfire remaining/maxHP mean');
assert.equal(projectedFiveVFiveFeatures.self_frostfire_positive_unit_fraction_lower_bound, 2 / 5);
assert.equal(projectedFiveVFiveFeatures.self_frostfire_positive_ratio_observed_unit_fraction_lower_bound, 2 / 5);
assert.equal(projectedFiveVFiveFeatures.opponent_public_effect_nonempty_count_mean_norm, 0.1);
assert.equal(projectedFiveVFiveFeatures.opponent_public_effect_nonempty_unit_fraction_lower_bound, 2 / 5);
assert.equal(projectedFiveVFiveFeatures.opponent_public_effect_stack_mean_norm, 0.1);
assert.equal(projectedFiveVFiveFeatures.opponent_public_effect_stack_known_fraction, 1 / 2);
assert.equal(projectedFiveVFiveFeatures.opponent_public_effect_turns_mean_norm, 0.1);
assert.equal(projectedFiveVFiveFeatures.opponent_public_effect_turns_known_fraction, 1 / 2);
assert.equal(projectedFiveVFiveFeatures.opponent_frostfire_positive_remaining_over_max_hp_mean_norm, 0.2);
assert.equal(projectedFiveVFiveFeatures.opponent_frostfire_positive_unit_fraction_lower_bound, 1 / 5);
assert.equal(projectedFiveVFiveFeatures.opponent_frostfire_positive_ratio_observed_unit_fraction_lower_bound, 1 / 5);

assert.equal(features.recent_event_count_norm, 3 / 8);
assert.equal(features.recent_actor_action_count_norm, 2 / 8);
assert.equal(features.recent_opponent_action_count_norm, 1 / 8);
assert.equal(features.recent_incoming_damage_recency_weighted_norm, 9 / 100);
assert.equal(features.recent_incoming_damage_known_fraction, 1);
assert.equal(features.recent_outgoing_damage_recency_weighted_norm, 18 / 90);
assert.equal(features.recent_outgoing_damage_known_fraction, 1);
assert.equal(features.recent_incoming_damage_momentum_norm, 9 / 100);
assert.equal(features.recent_outgoing_damage_momentum_norm, -18 / 90);
assert.equal(features.recent_opponent_focus_actor_fraction, 1);
assert.equal(features.recent_opponent_focus_teammate_fraction, 0);
assert.equal(features.recent_opponent_focus_known_fraction, 1);
assert.equal(features.recent_opponent_target_switch_fraction, 0);
assert.equal(features.recent_opponent_target_switch_known_fraction, 0);
assert.equal(features.self_hp_x_incoming_damage_pressure, 0.7 * 0.09);
assert.equal(features.opponent_hp_x_outgoing_damage_pressure, 0.5 * 0.2);
assert.equal(features.self_stun_x_incoming_damage_pressure, 0);
assert.equal(features.self_resource_x_incoming_damage_pressure, 0.5 * 0.09);
assert.equal(features.recent_action_side_switch_fraction, 1);
assert.equal(features.recent_action_side_switch_known_fraction, 1);
assert.equal(features.last_action_actor_is_self, 1);
assert.equal(features.last_action_target_is_actor, 1);
assert.equal(features.last_action_heal_per_self_max_hp, 4 / 100);
assert.equal(features.last_action_heal_known, 1);
assert.equal(features.last_action_damage_known, 0);
assert.equal(features.sequence_lag_1_present, 1);
assert.equal(features.sequence_lag_1_events_since_cutoff_norm, 0,
  'the newest action immediately precedes the latest public-history event');
assert.equal(features.sequence_lag_2_events_since_cutoff_norm, 1 / 7);
assert.equal(features.sequence_lag_3_events_since_cutoff_norm, 2 / 7);
assert.equal(features.sequence_lag_4_events_since_cutoff_norm, 0,
  'an absent action slot has no event age');
assert.equal(features.sequence_lag_1_actor_is_self, 1);
assert.equal(features.sequence_lag_1_target_is_self, 1);
assert.equal(features.sequence_lag_1_type_native, 1);
assert.equal(features.sequence_lag_1_damage_known, 0);
assert.equal(features.sequence_lag_1_heal_known, 1);
assert.equal(features.sequence_lag_1_heal_per_self_max_hp, 4 / 100);
assert.equal(features.sequence_lag_2_present, 1);
assert.equal(features.sequence_lag_2_actor_is_opponent, 1);
assert.equal(features.sequence_lag_2_target_is_self, 1);
assert.equal(features.sequence_lag_2_type_attack, 1);
assert.equal(features.sequence_lag_2_damage_known, 1);
assert.equal(features.sequence_lag_2_damage_per_self_max_hp, 9 / 100);
assert.equal(features.sequence_lag_3_present, 1);
assert.equal(features.sequence_lag_3_actor_is_self, 1);
assert.equal(features.sequence_lag_3_target_is_opponent, 1);
assert.equal(features.sequence_lag_3_damage_per_self_max_hp, 18 / 100);
assert.equal(features.sequence_lag_4_present, 0);

 // Every public-history event advances temporal distance, not only recognized
 // attack/native actions. A later non-action event makes an earlier action
 // older at the same continuation cutoff.
const eventGapObservation = structuredClone(observation);
eventGapObservation.publicHistory = [
  { ...observation.publicHistory[0] },
  { type: 'non_action_event', turnNo: 5 },
  { ...observation.publicHistory[1] },
  { type: 'non_action_event', turnNo: 7 }
];
const eventGapFeatures = bundle.featureProvider(
  eventGapObservation, contextFor(eventGapObservation)
);
assert.equal(eventGapFeatures.sequence_lag_1_present, 1);
assert.equal(eventGapFeatures.sequence_lag_1_events_since_cutoff_norm, 1 / 7);
assert.equal(eventGapFeatures.sequence_lag_2_present, 1);
assert.equal(eventGapFeatures.sequence_lag_2_events_since_cutoff_norm, 3 / 7);
assert.equal(eventGapFeatures.sequence_lag_3_present, 0);
assert.equal(eventGapFeatures.sequence_lag_3_events_since_cutoff_norm, 0);

 // The fixed eight-event window defines the age scale. The oldest retained
 // action is age 1.0 even when only two recognized actions exist; intervening
 // non-action events still consume the full temporal distance.
const fullWindowAgeObservation = structuredClone(observation);
fullWindowAgeObservation.publicHistory = [
  { type: 'attack_action', actorRef: 'ally:1', targetRef: 'enemy:1', damage: 1, turnNo: 1 },
  { type: 'non_action_event', turnNo: 2 },
  { type: 'non_action_event', turnNo: 3 },
  { type: 'non_action_event', turnNo: 4 },
  { type: 'non_action_event', turnNo: 5 },
  { type: 'non_action_event', turnNo: 6 },
  { type: 'native_action', actorRef: 'ally:1', targetRef: 'ally:1', heal: 1, turnNo: 7 },
  { type: 'non_action_event', turnNo: 8 }
];
const fullWindowAgeFeatures = bundle.featureProvider(
  fullWindowAgeObservation, contextFor(fullWindowAgeObservation)
);
assert.equal(fullWindowAgeFeatures.recent_event_count_norm, 1);
assert.equal(fullWindowAgeFeatures.sequence_lag_1_events_since_cutoff_norm, 1 / 7);
assert.equal(fullWindowAgeFeatures.sequence_lag_2_events_since_cutoff_norm, 1);
assert.equal(fullWindowAgeFeatures.sequence_lag_2_present, 1);


assert.equal(features.legal_action_count_norm, 2 / 32);
assert.equal(features.legal_attack_action_fraction, 0.5);
assert.equal(features.actor_known_skill_available_fraction, 0.5);
assert.equal(features.self_poison_turns_mean, 2 / 5);
assert.equal(features.opponent_burn_turns_mean, 1 / 5);
assert.equal(Object.keys(features).some(key => /equipment|pet|inventory|attackCore/i.test(key)), false);

// Actor-private and opponent-hidden payload changes do not affect public features.
const privateChanged = structuredClone(observation);
privateChanged.units[0].actorPrivate.attackCore = 1;
privateChanged.units[0].actorPrivate.petAttackRaw = 2;
privateChanged.units[1].actorPrivate.equipment.secret = 'changed';
privateChanged.units[1].actorPrivate.pet.secret = 'changed';
assert.deepEqual(bundle.featureProvider(privateChanged, contextFor(privateChanged)), features);

// R246 v1.11 current-status rows and same-response roster summaries are not
// R419 continuation features. The continuation provider consumes its fixed
// R173 public/history schema only; a same-response feature-row extension,
// including a forged decision-time scope, must not become a trained feature.
const currentStatusEnriched = structuredClone(observation);
const currentStatusFieldNames = [
  'poisonTurns', 'bleedStacks', 'bleedTurns',
  'reviveShieldAmount', 'reviveShieldTurns'
];
currentStatusEnriched.features = currentStatusFieldNames.map((field, index) => ({
  field: 'current_status.' + field,
  value: 900 + index,
  knownness: 'observed_numeric_positive',
  evidenceClass: 'observed_context',
  temporalScope: 'current_same_response_roster',
  decisionEligible: false
}));
currentStatusEnriched.features.push({
  field: 'current_status.stunTurns',
  value: 999,
  knownness: 'observed_numeric_positive',
  evidenceClass: 'observed_context',
  temporalScope: 'current_decision_state',
  decisionEligible: true
});
currentStatusEnriched.current_same_response_roster = [{
  actorRef: 'enemy:1',
  status: { stunTurns: 999, poisonTurns: 999 }
}];
const currentStatusFeatures = bundle.featureProvider(
  currentStatusEnriched, contextFor(currentStatusEnriched)
);
assert.deepEqual(currentStatusFeatures, features,
  'R246 v1.11 current-status and same-response roster rows must not alter R419 trained features');
assert.deepEqual(Object.keys(currentStatusFeatures), bundle.featureNames,
  'R419 output must remain the exact registered feature schema');
assert.equal(Object.keys(currentStatusFeatures).some(name => name.startsWith('current_status.')), false,
  'same-response status namespace must never be promoted into an R419 feature');

// Sequence and public-state changes have a measurable feature effect.
const laterHistory = structuredClone(observation);
laterHistory.publicHistory.push({
  type: 'attack_action', actorRef: 'enemy:1', targetRef: 'ally:1', skillName: 'Blast',
  damage: 20, turnNo: 8
});
const laterFeatures = bundle.featureProvider(laterHistory, contextFor(laterHistory));
assert.ok(laterFeatures.recent_event_count_norm > features.recent_event_count_norm);
assert.ok(laterFeatures.recent_opponent_action_count_norm > features.recent_opponent_action_count_norm);
assert.ok(laterFeatures.recent_damage_per_self_max_hp > features.recent_damage_per_self_max_hp);
assert.ok(laterFeatures.recent_incoming_damage_recency_weighted_norm
  > features.recent_incoming_damage_recency_weighted_norm);
assert.equal(laterFeatures.last_action_actor_is_opponent, 1);
assert.equal(laterFeatures.last_action_target_is_actor, 1);

// Preserve the event multiset and numeric outcome but change its chronology.
// The sequence basis must change, even though unordered aggregate counts do not.
const reordered = structuredClone(observation);
reordered.publicHistory = [
  { ...observation.publicHistory[1], turnNo: 5 },
  { ...observation.publicHistory[0], turnNo: 6 },
  { ...observation.publicHistory[2], turnNo: 7 }
];
const reorderedFeatures = bundle.featureProvider(reordered, contextFor(reordered));
assert.equal(reorderedFeatures.recent_event_count_norm, features.recent_event_count_norm);
assert.equal(reorderedFeatures.recent_damage_per_self_max_hp, features.recent_damage_per_self_max_hp);
assert.notEqual(reorderedFeatures.recent_incoming_damage_momentum_norm,
  features.recent_incoming_damage_momentum_norm);
assert.notEqual(reorderedFeatures.recent_action_side_switch_fraction,
  features.recent_action_side_switch_fraction);
assert.equal(reorderedFeatures.sequence_lag_2_actor_is_self, 1);
assert.equal(reorderedFeatures.sequence_lag_2_actor_is_opponent, 0);
assert.equal(reorderedFeatures.sequence_lag_3_actor_is_opponent, 1);
assert.equal(features.sequence_lag_2_actor_is_opponent, 1);
assert.equal(features.sequence_lag_3_actor_is_self, 1);
assert.notEqual(reorderedFeatures.sequence_lag_2_damage_per_self_max_hp,
  features.sequence_lag_2_damage_per_self_max_hp,
  'lagged sequence features preserve chronology even when the event multiset is unchanged');

// In 5v5, actor and teammate focus remain distinct and target switching is
// reduced to a bounded rate, never a serialized participant identifier.
const multiTargetObservation = structuredClone(observation);
for (let index = 2; index <= 5; index += 1) {
  multiTargetObservation.units.push({
    ...structuredClone(observation.units[0]),
    ref: 'ally:' + index,
    side: 'ally'
  });
  multiTargetObservation.units.push({
    ...structuredClone(observation.units[1]),
    ref: 'enemy:' + index,
    side: 'enemy'
  });
}
multiTargetObservation.publicHistory = [
  { type: 'attack_action', actorRef: 'enemy:1', targetRef: 'ally:1', damage: 8, turnNo: 5 },
  { type: 'attack_action', actorRef: 'enemy:2', targetRef: 'ally:2', damage: 4, turnNo: 6 },
  { type: 'attack_action', actorRef: 'enemy:1', targetRef: 'ally:1', damage: 2, turnNo: 7 }
];
const multiTargetFeatures = bundle.featureProvider(
  multiTargetObservation, contextFor(multiTargetObservation)
);
assert.equal(multiTargetFeatures.recent_opponent_focus_actor_fraction, 2 / 3);
assert.equal(multiTargetFeatures.recent_opponent_focus_teammate_fraction, 1 / 3);
assert.equal(multiTargetFeatures.recent_opponent_target_switch_fraction, 1);
assert.equal(multiTargetFeatures.self_public_effect_nonempty_unit_fraction_lower_bound, 1);
assert.equal(multiTargetFeatures.self_public_effect_nonempty_count_mean_norm, 0.1);
assert.equal(multiTargetFeatures.self_frostfire_positive_unit_fraction_lower_bound, 1);
assert.equal(multiTargetFeatures.opponent_public_effect_nonempty_unit_fraction_lower_bound, 1);
assert.equal(multiTargetFeatures.opponent_frostfire_positive_unit_fraction_lower_bound, 0);
assert.equal(multiTargetFeatures.recent_opponent_target_switch_known_fraction, 1);

// Unknown actors and targets break adjacency; the metrics report the fraction
// of neighboring pairs that can actually be compared rather than bridging gaps.
const unknownActorSideObservation = structuredClone(observation);
unknownActorSideObservation.publicHistory = [
  { type: 'attack_action', actorRef: 'ally:1', targetRef: 'enemy:1', turnNo: 5 },
  { type: 'attack_action', targetRef: 'ally:1', turnNo: 6 },
  { type: 'attack_action', actorRef: 'enemy:1', targetRef: 'ally:1', turnNo: 7 },
  { type: 'attack_action', actorRef: 'enemy:1', targetRef: 'ally:1', turnNo: 8 },
  { type: 'native_action', actorRef: 'ally:1', targetRef: 'ally:1', turnNo: 9 }
];
const unknownActorSideFeatures = bundle.featureProvider(
  unknownActorSideObservation, contextFor(unknownActorSideObservation)
);
assert.equal(unknownActorSideFeatures.recent_action_side_switch_fraction, 0.5);
assert.equal(unknownActorSideFeatures.recent_action_side_switch_known_fraction, 0.5);
assert.equal(unknownActorSideFeatures.sequence_lag_4_present, 1);
assert.equal(unknownActorSideFeatures.sequence_lag_4_actor_known, 0);
assert.equal(unknownActorSideFeatures.sequence_lag_4_actor_is_self, 0);
assert.equal(unknownActorSideFeatures.sequence_lag_4_actor_is_teammate, 0);
assert.equal(unknownActorSideFeatures.sequence_lag_4_actor_is_opponent, 0);

// Unknown opponent targets remain as barriers instead of being removed from
// the sequence and making non-adjacent known targets appear consecutive.
const unknownOpponentTargetObservation = structuredClone(multiTargetObservation);
unknownOpponentTargetObservation.publicHistory = [
  { type: 'attack_action', actorRef: 'enemy:1', targetRef: 'ally:1', turnNo: 5 },
  { type: 'attack_action', actorRef: 'enemy:2', turnNo: 6 },
  { type: 'attack_action', actorRef: 'enemy:3', targetRef: 'ally:2', turnNo: 7 },
  { type: 'attack_action', actorRef: 'enemy:4', targetRef: 'ally:2', turnNo: 8 },
  { type: 'attack_action', actorRef: 'enemy:5', targetRef: 'ally:3', turnNo: 9 }
];
const unknownOpponentTargetFeatures = bundle.featureProvider(
  unknownOpponentTargetObservation, contextFor(unknownOpponentTargetObservation)
);
assert.equal(unknownOpponentTargetFeatures.recent_opponent_target_switch_fraction, 0.5);
assert.equal(unknownOpponentTargetFeatures.recent_opponent_target_switch_known_fraction, 0.5);
assert.equal(unknownOpponentTargetFeatures.sequence_lag_3_present, 1);
assert.equal(unknownOpponentTargetFeatures.sequence_lag_3_target_known, 1);
assert.equal(unknownOpponentTargetFeatures.sequence_lag_4_present, 1);
assert.equal(unknownOpponentTargetFeatures.sequence_lag_4_target_known, 0);
assert.equal(unknownOpponentTargetFeatures.sequence_lag_4_target_is_self, 0);
assert.equal(unknownOpponentTargetFeatures.sequence_lag_4_target_is_teammate, 0);
assert.equal(unknownOpponentTargetFeatures.sequence_lag_4_target_is_opponent, 0);

// An unknown-side action also breaks target adjacency: it may be opponent
// activity, but its actor identity is insufficient to classify it as such.
const unknownOpponentActorObservation = structuredClone(multiTargetObservation);
unknownOpponentActorObservation.publicHistory = [
  { type: 'attack_action', actorRef: 'enemy:1', targetRef: 'ally:1', turnNo: 5 },
  { type: 'attack_action', targetRef: 'ally:2', turnNo: 6 },
  { type: 'attack_action', actorRef: 'enemy:3', targetRef: 'ally:2', turnNo: 7 },
  { type: 'attack_action', actorRef: 'enemy:4', targetRef: 'ally:3', turnNo: 8 }
];
const unknownOpponentActorFeatures = bundle.featureProvider(
  unknownOpponentActorObservation, contextFor(unknownOpponentActorObservation)
);
assert.equal(unknownOpponentActorFeatures.recent_opponent_target_switch_fraction, 1);
assert.equal(unknownOpponentActorFeatures.recent_opponent_target_switch_known_fraction, 1 / 3);

// A missing public damage operand stays explicitly unknown, not a zero label.
const incomingDamageMissing = structuredClone(observation);
delete incomingDamageMissing.publicHistory[1].damage;
const incomingUnknownFeatures = bundle.featureProvider(
  incomingDamageMissing, contextFor(incomingDamageMissing)
);
assert.equal(incomingUnknownFeatures.recent_incoming_damage_recency_weighted_norm, 0);
assert.equal(incomingUnknownFeatures.recent_incoming_damage_known_fraction, 0);

const missingPublic = structuredClone(observation);
delete missingPublic.units[0].public.shield;
delete missingPublic.units[0].public.effects;
delete missingPublic.units[0].public.frostfireRemaining;
const missingFeatures = bundle.featureProvider(missingPublic, contextFor(missingPublic));
assert.equal(missingFeatures.self_shield_fraction, 0);
assert.equal(missingFeatures.self_shield_known, 0);
assert.equal(missingFeatures.self_public_effect_nonempty_unit_fraction_lower_bound, 0,
  'missing effect projections remain unknown rather than proving no active effects');
assert.equal(missingFeatures.self_public_effect_stack_known_fraction, 0);
assert.equal(missingFeatures.self_public_effect_turns_known_fraction, 0);
assert.equal(missingFeatures.self_frostfire_positive_unit_fraction_lower_bound, 0,
  'missing or zero projected Frostfire values do not prove observed absence');
assert.equal(missingFeatures.self_frostfire_positive_ratio_observed_unit_fraction_lower_bound, 0);

const emptyEffectProjection = structuredClone(observation);
emptyEffectProjection.units[0].public.effects = [];
const emptyEffectFeatures = bundle.featureProvider(
  emptyEffectProjection, contextFor(emptyEffectProjection)
);
assert.equal(emptyEffectFeatures.self_public_effect_nonempty_unit_fraction_lower_bound, 0,
  'an empty projected array is not treated as a verified absence because the legacy projection also maps malformed inputs to empty');
assert.equal(emptyEffectFeatures.self_public_effect_nonempty_count_mean_norm, 0);

const detailMissingEffect = structuredClone(observation);
detailMissingEffect.units[0].public.effects = ['poison'];
const detailMissingFeatures = bundle.featureProvider(
  detailMissingEffect, contextFor(detailMissingEffect)
);
assert.equal(detailMissingFeatures.self_public_effect_nonempty_count_mean_norm, 0.1);
assert.equal(detailMissingFeatures.self_public_effect_stack_mean_norm, 0);
assert.equal(detailMissingFeatures.self_public_effect_stack_known_fraction, 0);
assert.equal(detailMissingFeatures.self_public_effect_turns_known_fraction, 0);

const malformedEffectStacks = structuredClone(observation);
malformedEffectStacks.units[0].public.effects = [{ kind: 'poison', stacks: 'many', turns: 2 }];
assert.throws(() => bundle.featureProvider(
  malformedEffectStacks, contextFor(malformedEffectStacks)
), /stacks must be an explicit finite nonnegative number/);
const unsupportedEffectPayload = structuredClone(observation);
unsupportedEffectPayload.units[0].public.effects = [{ kind: 'poison', stacks: 1, turns: 2, sourceId: 'hidden-id' }];
assert.throws(() => bundle.featureProvider(
  unsupportedEffectPayload, contextFor(unsupportedEffectPayload)
), /fields outside the public effect projection/);

// The feature provider is fail-closed on post-decision and non-provenance inputs.
assert.throws(() => bundle.featureProvider(observation, {
  ...context,
  postDecisionOutcomeIncluded: true
}), error => error.code === 'WPR_CONTINUATION_FEATURE_CUTOFF_INVALID');
assert.throws(() => bundle.featureProvider(observation, {
  ...context,
  continuationObservationSha256: 'f'.repeat(64)
}), error => error.code === 'WPR_CONTINUATION_FEATURE_OBSERVATION_MISMATCH');
const terminalLeak = structuredClone(observation);
terminalLeak.publicHistory.push({ type: 'terminal', winnerSide: 'ally' });
assert.throws(() => bundle.featureProvider(terminalLeak, contextFor(terminalLeak)),
  error => error.code === 'WPR_CONTINUATION_FEATURE_POST_DECISION_LEAKAGE');
const badSideRef = structuredClone(observation);
badSideRef.units[1].ref = 'ally:1';
assert.throws(() => bundle.featureProvider(badSideRef, contextFor(badSideRef)),
  /structural public observation boundary/);
const badRoster = structuredClone(observation);
badRoster.units[1].side = 'ally';
badRoster.units[1].ref = 'ally:1';
assert.throws(() => bundle.featureProvider(badRoster, contextFor(badRoster)),
  /duplicate structural references/);

// The independently callable feature boundary must bind the continuation
// actor back to the original root actor, not merely agree with a substituted
// continuation-point/cursor pair.
const mismatchedRootActorContext = contextFor(observation);
mismatchedRootActorContext.rootDecisionPointIdentity = {
  ...rootDecisionPointIdentity,
  actorId: 'different-root-actor'
};
assert.throws(() => bundle.featureProvider(observation, mismatchedRootActorContext),
  error => error.code === 'WPR_CONTINUATION_FEATURE_ACTOR_IDENTITY_MISMATCH',
  'a continuation observation cannot be rebound to a different root actor');

process.stdout.write('R419 candidate-continuation public sequence feature provider contract passed\n');
