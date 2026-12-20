'use strict';

const Learning = __require('training/pipeline/engine_selfplay_learning.js');
const R419 = __require('training/wpr/engine_selfplay_wpr_population.js');
const EngineSimulatorIdentity = __require('src/strategy/engine_simulator_identity.js');
const CandidateContinuationFeatures = __require('src/strategy/candidate_continuation_feature_provider.js');
const SelfPlay = __require('training/pipeline/engine_selfplay_runner.js');
const R824 = __require('src/strategy/opponent_policy_ensemble.js');


const MODEL_SCHEMA = 'veyra.wpr.candidate_continuation_model.r419.v3';
const MODEL_TARGET = 'policy_side_win_conditional_on_non_draw_at_candidate_continuation';
const DRAW_TREATMENT = 'excluded_from_binary_fit_and_binary_metrics';
const LABEL_SOURCE = 'r824_same_process_simulator_terminal_state_outcome';
const MINIMUM_DECISIVE_ROWS = 20;
const MINIMUM_DECISIVE_MATCH_CLUSTERS = 5;
const MINIMUM_MODEL_SELECTION_ROWS = 20;
const MINIMUM_MODEL_SELECTION_CLUSTERS = 5;
const MODEL_SELECTION_SCHEMA = 'veyra.wpr.candidate_continuation_model_selection.r419.v4';
const MODEL_SELECTION_POLICY_SCHEMA = 'veyra.wpr.candidate_continuation_model_selection_policy.r419.v2';
const MODEL_SELECTION_POLICY_ID = 'r419-continuation-wpr-model-family-sequence-and-interaction-grid';
const LEGACY_MODEL_SELECTION_POLICY_VERSION = '2.4.0';
const MODEL_SELECTION_POLICY_VERSION = '2.5.0';
const MODEL_SELECTION_CLUSTER_UNCERTAINTY_METHOD =
  'descriptive_between_source_match_cluster_standard_error_not_a_confidence_interval';
const MODEL_SELECTION_PAIRED_CLUSTER_COMPARISON_METHOD =
  'paired_source_match_candidate_minus_selected_log_loss_descriptive_not_inferential';
const MODEL_SELECTION_CLUSTER_COMPARISON_TOLERANCE = 1e-12;
const MODEL_SELECTION_METRIC = 'equal_source_match_cluster_weighted_binary_log_loss';
const MODEL_SELECTION_TIE_BREAK = 'lowest_log_loss_then_candidate_id_lexicographic';
const MINIMUM_FAMILY_ROWS_PER_PARAMETER = 3;

// R419 v1 remains a frozen legacy transform so existing model artifacts retain
// their exact candidate-set and policy digests.
const DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA_V1 =
  'veyra.wpr.candidate_continuation_interaction_basis.r419.v1';
const DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1 =
  'identity_plus_domain_pairwise_interactions_v1';
const DOMAIN_PAIRWISE_INTERACTION_PROJECTION =
  'append_pair_products_in_frozen_declared_order';
const DOMAIN_PAIRWISE_INTERACTION_PAIRS_V1 = Object.freeze([
  Object.freeze(['self_hp_fraction', 'sequence_lag_1_damage_per_self_max_hp']),
  Object.freeze(['self_hp_fraction', 'sequence_lag_1_heal_per_self_max_hp']),
  Object.freeze(['self_shield_fraction', 'sequence_lag_1_damage_per_self_max_hp']),
  Object.freeze(['self_resource_fraction', 'sequence_lag_1_type_attack']),
  Object.freeze(['self_stun_turns_mean', 'sequence_lag_1_actor_is_opponent']),
  Object.freeze(['self_stun_turns_mean', 'sequence_lag_1_type_attack']),
  Object.freeze(['opponent_hp_fraction_mean', 'sequence_lag_1_actor_is_self']),
  Object.freeze(['opponent_hp_fraction_mean', 'sequence_lag_1_target_is_opponent']),
  Object.freeze(['opponent_stun_turns_mean', 'sequence_lag_1_actor_is_self']),
  Object.freeze(['recent_incoming_damage_recency_weighted_norm', 'sequence_lag_1_target_is_self']),
  Object.freeze(['recent_outgoing_damage_recency_weighted_norm', 'sequence_lag_1_target_is_opponent']),
  Object.freeze(['legal_attack_action_fraction', 'sequence_lag_1_type_attack'])
]);
const DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA_V2 =
  'veyra.wpr.candidate_continuation_interaction_basis.r419.v2';
const DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2 =
  'identity_plus_public_state_action_interactions_v2';
// Bounded hypothesis candidates: public status/Frostfire burden × newest action.
// All source features remain public-only; the v1 projection remains unchanged.
const DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2 = Object.freeze([
  ...DOMAIN_PAIRWISE_INTERACTION_PAIRS_V1,
  Object.freeze(['self_public_effect_stack_mean_norm', 'sequence_lag_1_actor_is_opponent']),
  Object.freeze(['self_public_effect_turns_mean_norm', 'sequence_lag_1_target_is_self']),
  Object.freeze(['opponent_public_effect_stack_mean_norm', 'sequence_lag_1_actor_is_self']),
  Object.freeze(['opponent_public_effect_turns_mean_norm', 'sequence_lag_1_target_is_opponent']),
  Object.freeze(['self_frostfire_positive_remaining_over_max_hp_mean_norm', 'sequence_lag_1_target_is_self']),
  Object.freeze(['opponent_frostfire_positive_remaining_over_max_hp_mean_norm', 'sequence_lag_1_target_is_opponent']),
  Object.freeze(['self_poison_turns_mean', 'sequence_lag_1_damage_per_self_max_hp']),
  Object.freeze(['opponent_bleed_stacks_mean', 'sequence_lag_1_actor_is_self'])
]);
// Keep original exported identifiers pinned to the original v1 basis.
const DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA = DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA_V1;
const DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM = DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1;
const DOMAIN_PAIRWISE_INTERACTION_PAIRS = DOMAIN_PAIRWISE_INTERACTION_PAIRS_V1;

const LEGACY_MODEL_SELECTION_CANDIDATES = Object.freeze([
  Object.freeze({ id: 'cluster-prevalence-baseline', modelFamily: 'constant_logistic', featureTransform: 'constant_only_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0 }) }),
  Object.freeze({ id: 'state-only-logistic-l2-default', modelFamily: 'linear_logistic', featureTransform: 'state_only_ablation_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0.01 }) }),
  Object.freeze({ id: 'sequence-only-logistic-l2-default', modelFamily: 'linear_logistic', featureTransform: 'sequence_only_ablation_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0.01 }) }),
  Object.freeze({ id: 'recency-pooled-action-lags-logistic-l2-default', modelFamily: 'linear_logistic', featureTransform: 'identity_plus_recency_pooled_action_lags_v1', trainerOptions: Object.freeze({ epochs: 1400, learningRate: 0.03, lambda: 0.05 }) }),
  Object.freeze({ id: 'sequence-logistic-l2-default', modelFamily: 'linear_logistic', featureTransform: 'identity_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0.01 }) }),
  Object.freeze({ id: 'sequence-logistic-l2-strong', modelFamily: 'linear_logistic', featureTransform: 'identity_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0.1 }) }),
  Object.freeze({ id: 'sequence-interaction-logistic-l2-default', modelFamily: 'interaction_logistic', featureTransform: DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1, trainerOptions: Object.freeze({ epochs: 1600, learningRate: 0.05, lambda: 0.01 }) }),
  Object.freeze({ id: 'sequence-interaction-logistic-l2-strong', modelFamily: 'interaction_logistic', featureTransform: DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1, trainerOptions: Object.freeze({ epochs: 1600, learningRate: 0.05, lambda: 0.1 }) }),
  Object.freeze({ id: 'sequence-quadratic-logistic-l2-default', modelFamily: 'quadratic_logistic', featureTransform: 'identity_plus_elementwise_squares_v1', trainerOptions: Object.freeze({ epochs: 1400, learningRate: 0.025, lambda: 0.1 }) }),
  Object.freeze({ id: 'sequence-quadratic-logistic-l2-strong', modelFamily: 'quadratic_logistic', featureTransform: 'identity_plus_elementwise_squares_v1', trainerOptions: Object.freeze({ epochs: 1400, learningRate: 0.025, lambda: 0.5 }) })
]);
const MODEL_SELECTION_CANDIDATES = Object.freeze([
  ...LEGACY_MODEL_SELECTION_CANDIDATES,
  Object.freeze({ id: 'sequence-public-state-action-interaction-logistic-l2-default', modelFamily: 'interaction_logistic', featureTransform: DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2, trainerOptions: Object.freeze({ epochs: 1600, learningRate: 0.05, lambda: 0.01 }) }),
  Object.freeze({ id: 'sequence-public-state-action-interaction-logistic-l2-strong', modelFamily: 'interaction_logistic', featureTransform: DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2, trainerOptions: Object.freeze({ epochs: 1600, learningRate: 0.05, lambda: 0.1 }) })
]);

function fail(message, code) {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isRecord(value)) return value;
  const result = {};
  for (const key of Object.keys(value).sort()) result[key] = canonical(value[key]);
  return result;
}
function sha(value) {
  return Learning.digest(canonical(value));
}
function exactKeys(value, keys, label) {
  if (!isRecord(value) || Object.keys(value).sort().join('|') !== keys.slice().sort().join('|')) {
    fail(label + ' has an invalid exact-field contract', 'WPR_CONTINUATION_MODEL_INVALID');
  }
}
function digest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail(label + ' must be a SHA-256 digest', 'WPR_CONTINUATION_MODEL_INVALID');
  }
  return value.toLowerCase();
}
function identity(value, label) {
  exactKeys(value, ['id', 'version', 'configSha256'], label);
  if (typeof value.id !== 'string' || !value.id.trim()
      || typeof value.version !== 'string' || !value.version.trim()) {
    fail(label + ' id/version are required', 'WPR_CONTINUATION_MODEL_INVALID');
  }
  return Object.freeze({
    id: value.id,
    version: value.version,
    configSha256: digest(value.configSha256, label + '.configSha256')
  });
}
function sigmoid(value) {
  if (value >= 0) {
    const exp = Math.exp(-value);
    return 1 / (1 + exp);
  }
  const exp = Math.exp(value);
  return exp / (1 + exp);
}
function validateTrainerOptions(value) {
  exactKeys(value, ['epochs', 'learningRate', 'lambda'], 'trainerOptions');
  if (!Number.isSafeInteger(value.epochs) || value.epochs < 1
      || !Number.isFinite(value.learningRate) || value.learningRate <= 0
      || !Number.isFinite(value.lambda) || value.lambda < 0) {
    fail('trainer options must contain positive epochs/rate and nonnegative regularization',
      'WPR_CONTINUATION_MODEL_TRAINER_OPTIONS_INVALID');
  }
  return Object.freeze({
    epochs: value.epochs,
    learningRate: value.learningRate,
    lambda: value.lambda
  });
}

/**
 * Pure weighted logistic optimizer used only by the dedicated continuation
 * trainer. Rows are binary-label feature vectors; this function does not admit
 * data, create a model identity or authorize inference.
 */
function fitWeightedBinaryLogistic({
  featureVectors,
  labels,
  sampleWeights,
  epochs = 1200,
  learningRate = 0.05,
  lambda = 0.01
} = {}) {
  if (!Array.isArray(featureVectors) || !featureVectors.length
      || !Array.isArray(labels) || labels.length !== featureVectors.length
      || !Array.isArray(sampleWeights) || sampleWeights.length !== featureVectors.length) {
    fail('feature vectors, labels and sample weights must be nonempty aligned arrays',
      'WPR_CONTINUATION_MODEL_TRAINING_DATA_INVALID');
  }
  const width = Array.isArray(featureVectors[0]) ? featureVectors[0].length : -1;
  if (width < 1 || featureVectors.some(vector => !Array.isArray(vector)
      || vector.length !== width || vector.some(value => !Number.isFinite(value)))
      || labels.some(value => value !== 0 && value !== 1)
      || sampleWeights.some(value => !Number.isFinite(value) || value <= 0)) {
    fail('binary logistic inputs must have aligned finite vectors, labels and positive weights',
      'WPR_CONTINUATION_MODEL_TRAINING_DATA_INVALID');
  }
  if (!Number.isSafeInteger(epochs) || epochs < 1
      || !Number.isFinite(learningRate) || learningRate <= 0
      || !Number.isFinite(lambda) || lambda < 0) {
    fail('binary logistic optimizer options are invalid', 'WPR_CONTINUATION_MODEL_TRAINER_OPTIONS_INVALID');
  }
  const totalWeight = sampleWeights.reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) {
    fail('binary logistic total sample weight is invalid', 'WPR_CONTINUATION_MODEL_TRAINING_DATA_INVALID');
  }
  const coefficients = Array(width + 1).fill(0);
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradient = Array(width + 1).fill(0);
    for (let rowIndex = 0; rowIndex < featureVectors.length; rowIndex++) {
      const vector = featureVectors[rowIndex];
      let linear = coefficients[0];
      for (let column = 0; column < width; column++) {
        linear += coefficients[column + 1] * vector[column];
      }
      if (!Number.isFinite(linear)) {
        fail('binary logistic linear predictor overflowed', 'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW');
      }
      const error = (sigmoid(linear) - labels[rowIndex]) * sampleWeights[rowIndex];
      gradient[0] += error;
      for (let column = 0; column < width; column++) {
        gradient[column + 1] += error * vector[column];
      }
    }
    for (let column = 0; column < coefficients.length; column++) {
      const regularization = column === 0 ? 0 : lambda * coefficients[column];
      const next = coefficients[column] - learningRate * (gradient[column] / totalWeight + regularization);
      if (!Number.isFinite(next)) {
        fail('binary logistic coefficient update overflowed', 'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW');
      }
      coefficients[column] = next;
    }
  }
  let objective = 0;
  for (let rowIndex = 0; rowIndex < featureVectors.length; rowIndex++) {
    let linear = coefficients[0];
    for (let column = 0; column < width; column++) {
      linear += coefficients[column + 1] * featureVectors[rowIndex][column];
    }
    const probability = Math.min(1 - 1e-15, Math.max(1e-15, sigmoid(linear)));
    const label = labels[rowIndex];
    objective -= sampleWeights[rowIndex]
      * (label * Math.log(probability) + (1 - label) * Math.log(1 - probability));
  }
  objective = objective / totalWeight
    + 0.5 * lambda * coefficients.slice(1).reduce((sum, value) => sum + value * value, 0);
  if (!Number.isFinite(objective)) {
    fail('binary logistic objective is not finite', 'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW');
  }
  return Object.freeze({
    coefficients: Object.freeze(coefficients.slice()),
    objective,
    epochs,
    totalSampleWeight: totalWeight
  });
}


function minimumModelFamilyRows(featureNames, featureTransform) {
  if (!Array.isArray(featureNames) || featureNames.length < 1
      || featureNames.some(name => typeof name !== 'string' || !name.trim())
      || new Set(featureNames).size !== featureNames.length) {
    fail('continuation feature schema is invalid for model-family support',
      'WPR_CONTINUATION_MODEL_SELECTION_FEATURES_INVALID');
  }
  const projectedWidth = projectCandidateContinuationVector(
    Array(featureNames.length).fill(0), featureNames, featureTransform
  ).length;
  // Nonlinear candidates must carry at least three decisive observations per
  // fitted coefficient, using the actual versioned projection width.
  return Math.max(MINIMUM_MODEL_SELECTION_ROWS,
    MINIMUM_FAMILY_ROWS_PER_PARAMETER * (projectedWidth + 1));
}

function activeModelSelectionCandidates({
  featureNames,
  trainingDecisiveRowCount,
  selectionDecisiveRowCount,
  trainingDecisiveMatchClusterCount,
  selectionDecisiveMatchClusterCount,
  candidateDefinitions = MODEL_SELECTION_CANDIDATES
} = {}) {
  if (!Array.isArray(candidateDefinitions) || candidateDefinitions.length < 1) {
    fail('model-selection candidate definitions must be a nonempty set',
      'WPR_CONTINUATION_MODEL_SELECTION_INPUT_INVALID');
  }
  for (const [label, value] of Object.entries({
    trainingDecisiveRowCount,
    selectionDecisiveRowCount,
    trainingDecisiveMatchClusterCount,
    selectionDecisiveMatchClusterCount
  })) {
    if (!Number.isSafeInteger(value) || value < 0) {
      fail(label + ' must be a nonnegative safe integer',
        'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INVALID');
    }
  }
  return Object.freeze(candidateDefinitions.filter(candidate => {
    if (candidate.modelFamily !== 'interaction_logistic'
        && candidate.modelFamily !== 'quadratic_logistic') return true;
    const requiredRows = minimumModelFamilyRows(featureNames, candidate.featureTransform);
    return trainingDecisiveRowCount >= requiredRows
      && selectionDecisiveRowCount >= requiredRows
      && trainingDecisiveMatchClusterCount >= MINIMUM_DECISIVE_MATCH_CLUSTERS
      && selectionDecisiveMatchClusterCount >= MINIMUM_MODEL_SELECTION_CLUSTERS;
  }));
}

function isPublicSequenceFeature(name) {
  return name.startsWith('recent_') || name.startsWith('last_action_') || name.startsWith('sequence_lag_')
    || name === 'self_hp_x_incoming_damage_pressure'
    || name === 'opponent_hp_x_outgoing_damage_pressure'
    || name === 'self_stun_x_incoming_damage_pressure'
    || name === 'self_resource_x_incoming_damage_pressure';
}

function projectRecencyPooledActionLagFeatures(vector, featureNames) {
  const lagCount = CandidateContinuationFeatures.SEQUENCE_ACTION_STEPS;
  const recencyWeights = [8 / 15, 4 / 15, 2 / 15, 1 / 15];
  const registeredSuffixes = CandidateContinuationFeatures.SEQUENCE_ACTION_FEATURES;
  if (!Number.isSafeInteger(lagCount) || lagCount !== recencyWeights.length
      || !Array.isArray(registeredSuffixes) || !registeredSuffixes.length
      || registeredSuffixes.some(name => typeof name !== 'string' || !name.trim())
      || new Set(registeredSuffixes).size !== registeredSuffixes.length) {
    fail('recency-pooled continuation projection is incompatible with the registered action-lag schema',
      'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
  }
  const indicesByLag = Array.from({ length: lagCount }, () => new Map());
  const suffixOrder = registeredSuffixes.slice();
  const registeredSuffixSet = new Set(suffixOrder);
  const seenNames = new Set();

  for (let index = 0; index < featureNames.length; index += 1) {
    const name = featureNames[index];
    if (seenNames.has(name)) {
      fail('recency-pooled continuation features must be unique',
        'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
    }
    seenNames.add(name);
    const match = /^sequence_lag_([0-9]+)_(.+)$/.exec(name);
    if (!match) {
      if (name.startsWith('sequence_lag_')) {
        fail('recency-pooled continuation feature has a malformed action-lag name',
          'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
      }
      continue;
    }
    const lag = Number(match[1]);
    const suffix = match[2];
    if (!Number.isSafeInteger(lag) || lag < 1 || lag > lagCount
        || String(lag) !== match[1]) {
      fail('recency-pooled continuation feature has an unsupported or noncanonical action-lag index',
        'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
    }
    if (!registeredSuffixSet.has(suffix)) {
      fail('recency-pooled continuation feature is not declared by the registered action-lag provider',
        'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
    }
    const bucket = indicesByLag[lag - 1];
    if (bucket.has(suffix)) {
      fail('recency-pooled continuation features contain a duplicate action-lag member',
        'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
    }
    bucket.set(suffix, index);
  }

  if (suffixOrder.length === 0 || new Set(suffixOrder).size !== suffixOrder.length
      || indicesByLag.some(bucket => bucket.size !== suffixOrder.length
        || suffixOrder.some(suffix => !bucket.has(suffix)))) {
    fail('recency-pooled continuation features require the same complete suffix set at all four lags',
      'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
  }

  const projected = [];
  for (let index = 0; index < featureNames.length; index += 1) {
    if (!featureNames[index].startsWith('sequence_lag_')) projected.push(vector[index]);
  }
  for (const suffix of suffixOrder) {
    let pooled = 0;
    for (let lag = 0; lag < lagCount; lag += 1) {
      pooled += recencyWeights[lag] * vector[indicesByLag[lag].get(suffix)];
    }
    if (!Number.isFinite(pooled)) {
      fail('recency-pooled continuation feature projection overflowed',
        'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW');
    }
    projected.push(pooled);
  }
  return projected;
}

function projectCandidateContinuationVector(vector, featureNames, featureTransform) {
  if (!Array.isArray(vector) || !Array.isArray(featureNames)
      || vector.length !== featureNames.length || vector.length < 1
      || vector.some(value => !Number.isFinite(value))
      || featureNames.some(name => typeof name !== 'string' || !name.trim())) {
    fail('continuation feature projection requires an exact finite vector and feature schema',
      'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
  }
  // A zero-width signal basis leaves only the fitted intercept, making this
  // an explicit prevalence-only comparator with the same source-match weights.
  if (featureTransform === 'constant_only_v1') return [0];
  if (featureTransform === 'identity_v1') return vector.slice();
  if (featureTransform === 'state_only_ablation_v1') {
    return vector.map((value, index) => isPublicSequenceFeature(featureNames[index]) ? 0 : value);
  }
  if (featureTransform === 'sequence_only_ablation_v1') {
    return vector.map((value, index) => isPublicSequenceFeature(featureNames[index]) ? value : 0);
  }
  if (featureTransform === 'identity_plus_recency_pooled_action_lags_v1') {
    return projectRecencyPooledActionLagFeatures(vector, featureNames);
  }
  if (featureTransform === 'identity_plus_elementwise_squares_v1') {
    const expanded = vector.concat(vector.map(value => value * value));
    if (expanded.some(value => !Number.isFinite(value))) {
      fail('quadratic continuation feature projection overflowed',
        'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW');
    }
    return expanded;
  }
  if ([DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1,
    DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2].includes(featureTransform)) {
    const pairDefinitions = featureTransform === DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1
      ? DOMAIN_PAIRWISE_INTERACTION_PAIRS_V1
      : DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2;
    const indexByName = new Map(featureNames.map((name, index) => [name, index]));
    const interactions = [];
    for (const [leftName, rightName] of pairDefinitions) {
      const leftIndex = indexByName.get(leftName);
      const rightIndex = indexByName.get(rightName);
      // Reduced schemas used by projection diagnostics may omit an entire
      // pair. Production training binds the complete registered provider schema.
      if (leftIndex === undefined || rightIndex === undefined) continue;
      interactions.push(vector[leftIndex] * vector[rightIndex]);
    }
    if (interactions.length === 0) {
      fail('domain interaction projection has no complete public state/action pair in the supplied feature schema',
        'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
    }
    if (interactions.some(value => !Number.isFinite(value))) {
      fail('domain interaction projection overflowed',
        'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW');
    }
    return vector.concat(interactions);
  }
  fail('continuation model feature transform is unsupported',
    'WPR_CONTINUATION_MODEL_FEATURE_TRANSFORM_INVALID');
}

function validateModelFamilyTransform(modelFamily, featureTransform, label) {
  const valid = (modelFamily === 'constant_logistic' && featureTransform === 'constant_only_v1')
    || (modelFamily === 'linear_logistic'
      && ['identity_v1', 'state_only_ablation_v1', 'sequence_only_ablation_v1',
        'identity_plus_recency_pooled_action_lags_v1'].includes(featureTransform))
    || (modelFamily === 'quadratic_logistic'
      && featureTransform === 'identity_plus_elementwise_squares_v1')
    || (modelFamily === 'interaction_logistic'
      && [DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1,
        DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2].includes(featureTransform));
  if (!valid) {
    fail(label + ' has an unsupported model-family/feature-transform pair',
      'WPR_CONTINUATION_MODEL_FEATURE_TRANSFORM_INVALID');
  }
  return { modelFamily, featureTransform };
}

function modelSelectionCandidateSet(candidates = MODEL_SELECTION_CANDIDATES) {
  return candidates.map(candidate => ({
    id: candidate.id,
    modelFamily: candidate.modelFamily,
    featureTransform: candidate.featureTransform,
    trainerOptions: { ...candidate.trainerOptions }
  }));
}

function modelSelectionPolicyIdentity(
  candidateSet = modelSelectionCandidateSet(),
  version = MODEL_SELECTION_POLICY_VERSION
) {
  if (![LEGACY_MODEL_SELECTION_POLICY_VERSION, MODEL_SELECTION_POLICY_VERSION].includes(version)) {
    fail('model-selection policy version is unsupported',
      'WPR_CONTINUATION_MODEL_SELECTION_POLICY_INVALID');
  }
  const policyCore = {
    schema: MODEL_SELECTION_POLICY_SCHEMA,
    id: MODEL_SELECTION_POLICY_ID,
    version,
    metric: MODEL_SELECTION_METRIC,
    tieBreak: MODEL_SELECTION_TIE_BREAK,
    candidateSet,
    weighting: 'equal_total_weight_per_source_match_cluster',
    drawTreatment: DRAW_TREATMENT,
    minimumDecisiveRows: MINIMUM_MODEL_SELECTION_ROWS,
    minimumDecisiveMatchClusters: MINIMUM_MODEL_SELECTION_CLUSTERS,
    minimumNonlinearRowsPerParameter: MINIMUM_FAMILY_ROWS_PER_PARAMETER,
    minimumNonlinearTrainingMatchClusters: MINIMUM_DECISIVE_MATCH_CLUSTERS,
    minimumNonlinearSelectionMatchClusters: MINIMUM_MODEL_SELECTION_CLUSTERS,
    clusterUncertaintyMethod: MODEL_SELECTION_CLUSTER_UNCERTAINTY_METHOD,
    pairedClusterComparisonMethod: MODEL_SELECTION_PAIRED_CLUSTER_COMPARISON_METHOD,
    pairedClusterTieTolerance: MODEL_SELECTION_CLUSTER_COMPARISON_TOLERANCE,
    interactionBasis: {
      schema: DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA_V1,
      featureTransform: DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1,
      projection: DOMAIN_PAIRWISE_INTERACTION_PROJECTION,
      pairs: DOMAIN_PAIRWISE_INTERACTION_PAIRS_V1,
      pairsSha256: sha(DOMAIN_PAIRWISE_INTERACTION_PAIRS_V1)
    }
  };
  if (version === MODEL_SELECTION_POLICY_VERSION) {
    policyCore.publicStateActionInteractionBasis = {
      schema: DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA_V2,
      featureTransform: DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2,
      projection: DOMAIN_PAIRWISE_INTERACTION_PROJECTION,
      pairs: DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2,
      pairsSha256: sha(DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2)
    };
  }
  return Object.freeze({
    id: MODEL_SELECTION_POLICY_ID,
    version,
    configSha256: sha(policyCore)
  });
}

/**
 * Score the frozen candidate shortlist using only the separately assigned
 * model-selection clusters. Each source match contributes equal total weight;
 * draws remain in the selection-row provenance digest but are excluded from
 * binary log-loss. This helper never admits receipts or enables scoring.
 */
/**
 * Compare every non-selected candidate against the selected candidate on the
 * same held-out source matches. Positive candidate-minus-selected loss means
 * the selected candidate did better on that match. Counts use a fixed,
 * scale-aware floating-point tie tolerance. These are descriptive comparisons,
 * not inferential tests or a confidence interval.
 */
function buildCandidateSelectionPairwiseComparisons(candidateScores, selectedCandidateId) {
  if (!Array.isArray(candidateScores)) {
    fail('candidate selection scores are required for paired comparison',
      'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
  }
  const selected = candidateScores.find(score => score.candidateId === selectedCandidateId);
  if (!selected || !Array.isArray(selected.sourceMatchClusterLosses)
      || selected.sourceMatchClusterLosses.length < MINIMUM_MODEL_SELECTION_CLUSTERS) {
    fail('selected candidate is missing paired source-match loss evidence',
      'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
  }
  const comparisons = candidateScores.filter(score => score.candidateId !== selectedCandidateId)
    .slice().sort((left, right) => left.candidateId.localeCompare(right.candidateId))
    .map(candidate => {
      if (!Array.isArray(candidate.sourceMatchClusterLosses)
          || candidate.sourceMatchClusterLosses.length !== selected.sourceMatchClusterLosses.length) {
        fail('candidate scores do not share the selected source-match comparison grid',
          'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
      }
      let selectedBetterClusterCount = 0;
      let equalLossClusterCount = 0;
      let selectedWorseClusterCount = 0;
      const sourceMatchClusterLossDifferences = candidate.sourceMatchClusterLosses.map(
        (row, index) => {
          const selectedRow = selected.sourceMatchClusterLosses[index];
          if (!selectedRow || row.sourceMatchClusterId !== selectedRow.sourceMatchClusterId
              || !Number.isFinite(row.meanLogLoss)
              || !Number.isFinite(selectedRow.meanLogLoss)) {
            fail('candidate scores cannot be paired by the same ordered source-match clusters',
              'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
          }
          const candidateMinusSelectedMeanLogLoss = row.meanLogLoss - selectedRow.meanLogLoss;
          if (!Number.isFinite(candidateMinusSelectedMeanLogLoss)) {
            fail('paired candidate loss difference is non-finite',
              'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
          }
          const tolerance = MODEL_SELECTION_CLUSTER_COMPARISON_TOLERANCE
            * Math.max(1, Math.abs(row.meanLogLoss), Math.abs(selectedRow.meanLogLoss));
          if (candidateMinusSelectedMeanLogLoss > tolerance) selectedBetterClusterCount += 1;
          else if (candidateMinusSelectedMeanLogLoss < -tolerance) selectedWorseClusterCount += 1;
          else equalLossClusterCount += 1;
          return Object.freeze({
            sourceMatchClusterId: row.sourceMatchClusterId,
            candidateMinusSelectedMeanLogLoss
          });
        });
      const differences = sourceMatchClusterLossDifferences.map(row =>
        row.candidateMinusSelectedMeanLogLoss);
      const meanDifference = differences.reduce((sum, value) => sum + value, 0) / differences.length;
      const sampleDeviation = Math.sqrt(differences.reduce((sum, value) =>
        sum + (value - meanDifference) ** 2, 0) / (differences.length - 1));
      const standardError = sampleDeviation / Math.sqrt(differences.length);
      const minimum = Math.min(...differences);
      const maximum = Math.max(...differences);
      if (![meanDifference, sampleDeviation, standardError, minimum, maximum].every(Number.isFinite)
          || selectedBetterClusterCount + equalLossClusterCount + selectedWorseClusterCount
            !== differences.length) {
        fail('paired candidate comparison summaries are invalid',
          'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
      }
      return Object.freeze({
        candidateId: candidate.candidateId,
        selectedCandidateId,
        comparisonMethod: MODEL_SELECTION_PAIRED_CLUSTER_COMPARISON_METHOD,
        sourceMatchClusterLossDifferences: Object.freeze(sourceMatchClusterLossDifferences),
        selectedBetterClusterCount,
        equalLossClusterCount,
        selectedWorseClusterCount,
        equalClusterMeanLogLossDifference: meanDifference,
        betweenClusterLogLossDifferenceStandardDeviation: sampleDeviation,
        betweenClusterLogLossDifferenceStandardError: standardError,
        betweenClusterLogLossDifferenceMinimum: minimum,
        betweenClusterLogLossDifferenceMaximum: maximum
      });
    });
  return Object.freeze(comparisons);
}

function selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows,
  featureNames
} = {}) {
  if (!Array.isArray(candidateFits) || candidateFits.length < 2
      || !Array.isArray(selectionRows) || !selectionRows.length
      || !Array.isArray(featureNames) || !featureNames.length
      || featureNames.some(name => typeof name !== 'string' || !name.trim())
      || new Set(featureNames).size !== featureNames.length) {
    fail('model-selection candidates, rows and feature names must be nonempty aligned inputs',
      'WPR_CONTINUATION_MODEL_SELECTION_INPUT_INVALID');
  }

  const normalizedRows = selectionRows.map((row, index) => {
    const label = 'modelSelectionRows[' + index + ']';
    if (!isRecord(row) || !isRecord(row.features)
        || Object.keys(row.features).sort().join('|') !== featureNames.slice().sort().join('|')) {
      fail(label + ' must contain the exact declared continuation feature vector',
        'WPR_CONTINUATION_MODEL_SELECTION_FEATURES_INVALID');
    }
    const receiptSha256 = digest(row.receiptSha256, label + '.receiptSha256');
    const sourceMatchClusterId = digest(row.sourceMatchClusterId, label + '.sourceMatchClusterId');
    if (!['policy_side_win', 'opponent_side_win', 'draw'].includes(row.terminalOutcome)) {
      fail(label + ' has an unsupported terminal outcome',
        'WPR_CONTINUATION_MODEL_SELECTION_OUTCOME_INVALID');
    }
    const features = {};
    for (const name of featureNames) {
      const value = row.features[name];
      if (!Number.isFinite(value)) {
        fail(label + '.features.' + name + ' must be finite',
          'WPR_CONTINUATION_MODEL_SELECTION_FEATURES_INVALID');
      }
      features[name] = value;
    }
    return { receiptSha256, sourceMatchClusterId, terminalOutcome: row.terminalOutcome, features };
  }).sort((left, right) => left.receiptSha256.localeCompare(right.receiptSha256));

  if (new Set(normalizedRows.map(row => row.receiptSha256)).size !== normalizedRows.length) {
    fail('model-selection partition contains duplicate continuation receipts',
      'WPR_CONTINUATION_MODEL_SELECTION_RECEIPT_DUPLICATE');
  }

  const decisiveRows = normalizedRows.filter(row => row.terminalOutcome !== 'draw');
  const allClusters = [...new Set(normalizedRows.map(row => row.sourceMatchClusterId))].sort();
  const decisiveClusters = [...new Set(decisiveRows.map(row => row.sourceMatchClusterId))].sort();
  const outcomeCounts = {
    totalRows: normalizedRows.length,
    decisiveRows: decisiveRows.length,
    drawRows: normalizedRows.length - decisiveRows.length,
    policySideWins: decisiveRows.filter(row => row.terminalOutcome === 'policy_side_win').length,
    opponentSideWins: decisiveRows.filter(row => row.terminalOutcome === 'opponent_side_win').length
  };
  if (decisiveRows.length < MINIMUM_MODEL_SELECTION_ROWS
      || decisiveClusters.length < MINIMUM_MODEL_SELECTION_CLUSTERS
      || outcomeCounts.policySideWins < 1 || outcomeCounts.opponentSideWins < 1) {
    fail('candidate-continuation model-selection partition lacks at least 20 decisive rows, five decisive source matches and both outcomes',
      'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT');
  }

  const labels = decisiveRows.map(row => row.terminalOutcome === 'policy_side_win' ? 1 : 0);
  const vectors = decisiveRows.map(row => featureNames.map(name => row.features[name]));
  const fitIds = new Set();
  const candidateScores = candidateFits.map((fit, index) => {
    const label = 'candidateFits[' + index + ']';
    exactKeys(fit, ['candidateId', 'modelFamily', 'featureTransform', 'trainerOptions', 'coefficients'], label);
    if (typeof fit.candidateId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(fit.candidateId)
        || fitIds.has(fit.candidateId)) {
      fail(label + '.candidateId must be unique stable lowercase text',
        'WPR_CONTINUATION_MODEL_SELECTION_CANDIDATE_INVALID');
    }
    fitIds.add(fit.candidateId);
    const options = validateTrainerOptions(fit.trainerOptions);
    const family = validateModelFamilyTransform(fit.modelFamily, fit.featureTransform, label);
    if (!Array.isArray(fit.coefficients) || fit.coefficients.length < 2
        || fit.coefficients.some(value => !Number.isFinite(value))) {
      fail(label + '.coefficients are malformed for the declared model family',
        'WPR_CONTINUATION_MODEL_SELECTION_CANDIDATE_INVALID');
    }
    if (family.modelFamily === 'quadratic_logistic'
        || family.modelFamily === 'interaction_logistic') {
      const minimumRows = minimumModelFamilyRows(featureNames, family.featureTransform);
      if (decisiveRows.length < minimumRows
          || decisiveClusters.length < MINIMUM_MODEL_SELECTION_CLUSTERS) {
        fail('nonlinear model selection lacks the minimum decisive rows per fitted parameter or independent source-match clusters',
          'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT');
      }
    }
    const clusterLogLossTotals = new Map(decisiveClusters.map(clusterId => [clusterId, {
      decisiveRowCount: 0,
      totalLogLoss: 0
    }]));
    for (let rowIndex = 0; rowIndex < vectors.length; rowIndex += 1) {
      const modelVector = projectCandidateContinuationVector(
        vectors[rowIndex], featureNames, family.featureTransform
      );
      if (fit.coefficients.length !== modelVector.length + 1) {
        fail(label + '.coefficients do not match the transformed feature width',
          'WPR_CONTINUATION_MODEL_SELECTION_CANDIDATE_INVALID');
      }
      let linear = fit.coefficients[0];
      for (let column = 0; column < modelVector.length; column += 1) {
        linear += fit.coefficients[column + 1] * modelVector[column];
      }
      if (!Number.isFinite(linear)) {
        fail(label + ' produced a non-finite model-selection predictor',
          'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW');
      }
      const probability = Math.min(1 - 1e-15, Math.max(1e-15, sigmoid(linear)));
      const rowLogLoss = -(labels[rowIndex] * Math.log(probability)
        + (1 - labels[rowIndex]) * Math.log(1 - probability));
      const cluster = clusterLogLossTotals.get(decisiveRows[rowIndex].sourceMatchClusterId);
      cluster.totalLogLoss += rowLogLoss;
      cluster.decisiveRowCount += 1;
    }
    const sourceMatchClusterLosses = decisiveClusters.map(sourceMatchClusterId => {
      const cluster = clusterLogLossTotals.get(sourceMatchClusterId);
      if (!cluster || cluster.decisiveRowCount < 1) {
        fail(label + ' omitted decisive source-match cluster loss evidence',
          'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
      }
      return Object.freeze({
        sourceMatchClusterId,
        decisiveRowCount: cluster.decisiveRowCount,
        meanLogLoss: cluster.totalLogLoss / cluster.decisiveRowCount
      });
    });
    const clusterMeans = sourceMatchClusterLosses.map(row => row.meanLogLoss);
    const weightedLogLoss = clusterMeans.reduce((sum, value) => sum + value, 0) / clusterMeans.length;
    const meanSquaredDeviation = clusterMeans.reduce((sum, value) =>
      sum + (value - weightedLogLoss) ** 2, 0) / (clusterMeans.length - 1);
    const betweenClusterLogLossStandardDeviation = Math.sqrt(meanSquaredDeviation);
    const betweenClusterLogLossStandardError = betweenClusterLogLossStandardDeviation
      / Math.sqrt(clusterMeans.length);
    const betweenClusterLogLossMinimum = Math.min(...clusterMeans);
    const betweenClusterLogLossMaximum = Math.max(...clusterMeans);
    if (![weightedLogLoss, betweenClusterLogLossStandardDeviation,
      betweenClusterLogLossStandardError, betweenClusterLogLossMinimum,
      betweenClusterLogLossMaximum].every(Number.isFinite)
        || weightedLogLoss < 0 || betweenClusterLogLossStandardDeviation < 0
        || betweenClusterLogLossStandardError < 0 || betweenClusterLogLossMinimum < 0
        || betweenClusterLogLossMaximum < betweenClusterLogLossMinimum) {
      fail(label + ' produced invalid weighted model-selection log loss',
        'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
    }
    return Object.freeze({
      candidateId: fit.candidateId,
      modelFamily: family.modelFamily,
      featureTransform: family.featureTransform,
      trainerOptions: options,
      weightedLogLoss,
      sourceMatchClusterLosses: Object.freeze(sourceMatchClusterLosses),
      betweenClusterLogLossStandardDeviation,
      betweenClusterLogLossStandardError,
      betweenClusterLogLossMinimum,
      betweenClusterLogLossMaximum,
      uncertaintyMethod: MODEL_SELECTION_CLUSTER_UNCERTAINTY_METHOD
    });
  }).sort((left, right) => left.candidateId.localeCompare(right.candidateId));

  const ranked = candidateScores.slice().sort((left, right) =>
    left.weightedLogLoss - right.weightedLogLoss
      || left.candidateId.localeCompare(right.candidateId)
  );
  const selected = ranked[0];
  return Object.freeze({
    rowsSha256: sha(normalizedRows),
    decisiveRowsSha256: sha(decisiveRows),
    rowCount: normalizedRows.length,
    decisiveRowCount: decisiveRows.length,
    drawExcludedRowCount: normalizedRows.length - decisiveRows.length,
    sourceMatchClusterCount: allClusters.length,
    sourceMatchClusterIds: Object.freeze(allClusters),
    decisiveSourceMatchClusterCount: decisiveClusters.length,
    decisiveSourceMatchClusterIds: Object.freeze(decisiveClusters),
    outcomeCounts: Object.freeze(outcomeCounts),
    candidateScores: Object.freeze(candidateScores),
    pairwiseComparisons: buildCandidateSelectionPairwiseComparisons(candidateScores, selected.candidateId),
    selectedCandidateId: selected.candidateId,
    selectedModelFamily: selected.modelFamily,
    selectedFeatureTransform: selected.featureTransform,
    selectedTrainerOptions: selected.trainerOptions,
    selectedLogLoss: selected.weightedLogLoss
  });
}

function validateCandidateContinuationModelSelection(
  selection, split, trainerOptions, modelFamily, featureTransform,
  trainingDecisiveRowCount, trainingDecisiveMatchClusterCount, featureNames
) {
  exactKeys(selection, [
    'schema', 'policyIdentity', 'metric', 'candidateSet', 'candidateSetSha256',
    'partition', 'rowsSha256', 'decisiveRowsSha256', 'rowCount', 'decisiveRowCount',
    'drawExcludedRowCount', 'sourceMatchClusterCount', 'sourceMatchClusterIds',
    'decisiveSourceMatchClusterCount', 'decisiveSourceMatchClusterIds',
    'outcomeCounts', 'candidateScores', 'pairwiseComparisons', 'selectedCandidateId', 'selectedModelFamily',
    'selectedFeatureTransform', 'selectedTrainerOptions', 'selectedLogLoss',
    'selectedCoefficientsSha256', 'tieBreak'
  ], 'candidateContinuationModelSelection');
  const policyVersion = selection?.policyIdentity?.version;
  const candidateDefinitions = policyVersion === LEGACY_MODEL_SELECTION_POLICY_VERSION
    ? LEGACY_MODEL_SELECTION_CANDIDATES
    : policyVersion === MODEL_SELECTION_POLICY_VERSION ? MODEL_SELECTION_CANDIDATES : null;
  if (!candidateDefinitions) {
    fail('candidate-continuation model-selection policy version is unsupported',
      'WPR_CONTINUATION_MODEL_SELECTION_POLICY_INVALID');
  }
  const expectedCandidates = activeModelSelectionCandidates({
    featureNames,
    trainingDecisiveRowCount,
    selectionDecisiveRowCount: selection.decisiveRowCount,
    trainingDecisiveMatchClusterCount,
    selectionDecisiveMatchClusterCount: selection.decisiveSourceMatchClusterCount,
    candidateDefinitions
  });
  const expectedCandidateSet = modelSelectionCandidateSet(expectedCandidates);
  const expectedPolicyIdentity = modelSelectionPolicyIdentity(expectedCandidateSet, policyVersion);
  exactKeys(selection.policyIdentity, ['id', 'version', 'configSha256'],
    'modelSelection.policyIdentity');
  if (selection.schema !== MODEL_SELECTION_SCHEMA
      || selection.metric !== MODEL_SELECTION_METRIC
      || selection.partition !== 'model_selection'
      || selection.tieBreak !== MODEL_SELECTION_TIE_BREAK
      || sha(selection.candidateSet) !== sha(expectedCandidateSet)
      || digest(selection.candidateSetSha256, 'modelSelection.candidateSetSha256') !== sha(expectedCandidateSet)
      || !sameIdentity(selection.policyIdentity, expectedPolicyIdentity)) {
    fail('candidate-continuation model-selection policy/candidate-set binding is invalid',
      'WPR_CONTINUATION_MODEL_SELECTION_POLICY_INVALID');
  }
  digest(selection.rowsSha256, 'modelSelection.rowsSha256');
  digest(selection.decisiveRowsSha256, 'modelSelection.decisiveRowsSha256');
  if (!Number.isSafeInteger(selection.rowCount) || selection.rowCount < 1
      || !Number.isSafeInteger(selection.decisiveRowCount) || selection.decisiveRowCount < MINIMUM_MODEL_SELECTION_ROWS
      || !Number.isSafeInteger(selection.drawExcludedRowCount) || selection.drawExcludedRowCount < 0
      || selection.rowCount !== selection.decisiveRowCount + selection.drawExcludedRowCount
      || !Number.isSafeInteger(selection.sourceMatchClusterCount)
      || selection.sourceMatchClusterCount !== split.modelSelectionClusters.length
      || !Array.isArray(selection.sourceMatchClusterIds)
      || !sameArray(selection.sourceMatchClusterIds, split.modelSelectionClusters)
      || !Number.isSafeInteger(selection.decisiveSourceMatchClusterCount)
      || selection.decisiveSourceMatchClusterCount < MINIMUM_MODEL_SELECTION_CLUSTERS
      || !Array.isArray(selection.decisiveSourceMatchClusterIds)
      || selection.decisiveSourceMatchClusterIds.length !== selection.decisiveSourceMatchClusterCount
      || new Set(selection.decisiveSourceMatchClusterIds).size !== selection.decisiveSourceMatchClusterIds.length
      || !sameArray(selection.decisiveSourceMatchClusterIds,
        selection.decisiveSourceMatchClusterIds.slice().sort())
      || selection.decisiveSourceMatchClusterIds.some(value => !selection.sourceMatchClusterIds.includes(value))
      || !Number.isFinite(selection.selectedLogLoss) || selection.selectedLogLoss < 0) {
    fail('candidate-continuation model-selection row/cluster support is invalid',
      'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT');
  }
  const counts = selection.outcomeCounts;
  exactKeys(counts, ['totalRows', 'decisiveRows', 'drawRows', 'policySideWins', 'opponentSideWins'],
    'modelSelection.outcomeCounts');
  if (Object.values(counts).some(value => !Number.isSafeInteger(value) || value < 0)
      || counts.totalRows !== selection.rowCount
      || counts.decisiveRows !== selection.decisiveRowCount
      || counts.drawRows !== selection.drawExcludedRowCount
      || counts.decisiveRows !== counts.policySideWins + counts.opponentSideWins
      || counts.policySideWins < 1 || counts.opponentSideWins < 1) {
    fail('candidate-continuation model-selection outcome counts are invalid',
      'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT');
  }
  if (!Array.isArray(selection.candidateScores)
      || selection.candidateScores.length !== expectedCandidateSet.length) {
    fail('candidate-continuation model-selection scores do not cover the frozen candidate set',
      'WPR_CONTINUATION_MODEL_SELECTION_CANDIDATE_INVALID');
  }
  const expectedById = new Map(expectedCandidateSet.map(candidate => [candidate.id, candidate]));
  const expectedIds = expectedCandidateSet.map(candidate => candidate.id).sort();
  const scoredIds = selection.candidateScores.map(score => {
    exactKeys(score, [
      'candidateId', 'modelFamily', 'featureTransform', 'weightedLogLoss',
      'sourceMatchClusterLosses', 'betweenClusterLogLossStandardDeviation',
      'betweenClusterLogLossStandardError', 'betweenClusterLogLossMinimum',
      'betweenClusterLogLossMaximum', 'uncertaintyMethod'
    ], 'modelSelection.candidateScore');
    if (!Number.isFinite(score.weightedLogLoss) || score.weightedLogLoss < 0) {
      fail('candidate-continuation model-selection score is invalid',
        'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
    }
    if (!Array.isArray(score.sourceMatchClusterLosses)
        || score.sourceMatchClusterLosses.length !== selection.decisiveSourceMatchClusterCount
        || score.uncertaintyMethod !== MODEL_SELECTION_CLUSTER_UNCERTAINTY_METHOD) {
      fail('candidate-continuation cluster uncertainty evidence is incomplete or unsupported',
        'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
    }
    let clusterDecisiveRowCount = 0;
    const clusterMeans = [];
    score.sourceMatchClusterLosses.forEach((cluster, clusterIndex) => {
      exactKeys(cluster, ['sourceMatchClusterId', 'decisiveRowCount', 'meanLogLoss'],
        'modelSelection.candidateScore.sourceMatchClusterLoss');
      const clusterId = digest(cluster.sourceMatchClusterId,
        'modelSelection.candidateScore.sourceMatchClusterId');
      if (clusterId !== selection.decisiveSourceMatchClusterIds[clusterIndex]
          || !Number.isSafeInteger(cluster.decisiveRowCount) || cluster.decisiveRowCount < 1
          || !Number.isFinite(cluster.meanLogLoss) || cluster.meanLogLoss < 0) {
        fail('candidate-continuation per-match log-loss evidence is invalid',
          'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
      }
      clusterDecisiveRowCount += cluster.decisiveRowCount;
      clusterMeans.push(cluster.meanLogLoss);
    });
    const clusterMean = clusterMeans.reduce((sum, value) => sum + value, 0) / clusterMeans.length;
    const clusterDeviation = Math.sqrt(clusterMeans.reduce((sum, value) =>
      sum + (value - clusterMean) ** 2, 0) / (clusterMeans.length - 1));
    const clusterStandardError = clusterDeviation / Math.sqrt(clusterMeans.length);
    const clusterMinimum = Math.min(...clusterMeans);
    const clusterMaximum = Math.max(...clusterMeans);
    const close = (left, right) => Math.abs(left - right)
      <= 1e-12 * Math.max(1, Math.abs(left), Math.abs(right));
    if (![score.betweenClusterLogLossStandardDeviation,
      score.betweenClusterLogLossStandardError,
      score.betweenClusterLogLossMinimum,
      score.betweenClusterLogLossMaximum].every(Number.isFinite)
        || score.betweenClusterLogLossStandardDeviation < 0
        || score.betweenClusterLogLossStandardError < 0
        || score.betweenClusterLogLossMinimum < 0
        || score.betweenClusterLogLossMaximum < score.betweenClusterLogLossMinimum
        || clusterDecisiveRowCount !== selection.decisiveRowCount
        || !close(score.weightedLogLoss, clusterMean)
        || !close(score.betweenClusterLogLossStandardDeviation, clusterDeviation)
        || !close(score.betweenClusterLogLossStandardError, clusterStandardError)
        || !close(score.betweenClusterLogLossMinimum, clusterMinimum)
        || !close(score.betweenClusterLogLossMaximum, clusterMaximum)) {
      fail('candidate-continuation cluster loss summary does not reconcile to its per-match scores',
        'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
    }
    const candidate = expectedById.get(score.candidateId);
    if (!candidate || score.modelFamily !== candidate.modelFamily
        || score.featureTransform !== candidate.featureTransform) {
      fail('candidate-continuation score family/transform differs from the frozen candidate set',
        'WPR_CONTINUATION_MODEL_SELECTION_CANDIDATE_INVALID');
    }
    return score.candidateId;
  });
  if (!sameArray(scoredIds, expectedIds)) {
    fail('candidate-continuation model-selection scores differ from the frozen candidate IDs',
      'WPR_CONTINUATION_MODEL_SELECTION_CANDIDATE_INVALID');
  }
  const winner = selection.candidateScores.slice().sort((left, right) =>
    left.weightedLogLoss - right.weightedLogLoss
      || left.candidateId.localeCompare(right.candidateId)
  )[0];
  const expectedPairwiseComparisons = buildCandidateSelectionPairwiseComparisons(
    selection.candidateScores, winner.candidateId
  );
  if (!Array.isArray(selection.pairwiseComparisons)
      || selection.pairwiseComparisons.length !== expectedPairwiseComparisons.length) {
    fail('candidate-continuation paired comparisons do not cover every alternative candidate',
      'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
  }
  selection.pairwiseComparisons.forEach((comparison, index) => {
    exactKeys(comparison, [
      'candidateId', 'selectedCandidateId', 'comparisonMethod', 'sourceMatchClusterLossDifferences',
      'selectedBetterClusterCount', 'equalLossClusterCount', 'selectedWorseClusterCount',
      'equalClusterMeanLogLossDifference', 'betweenClusterLogLossDifferenceStandardDeviation',
      'betweenClusterLogLossDifferenceStandardError', 'betweenClusterLogLossDifferenceMinimum',
      'betweenClusterLogLossDifferenceMaximum'
    ], 'modelSelection.pairwiseComparison');
    if (!Array.isArray(comparison.sourceMatchClusterLossDifferences)) {
      fail('candidate-continuation paired per-match differences are missing',
        'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
    }
    comparison.sourceMatchClusterLossDifferences.forEach((row, rowIndex) => {
      exactKeys(row, ['sourceMatchClusterId', 'candidateMinusSelectedMeanLogLoss'],
        'modelSelection.pairwiseComparison.sourceMatchClusterLossDifference');
      digest(row.sourceMatchClusterId,
        'modelSelection.pairwiseComparison.sourceMatchClusterId');
      if (!Number.isFinite(row.candidateMinusSelectedMeanLogLoss)
          || row.sourceMatchClusterId !== selection.decisiveSourceMatchClusterIds[rowIndex]) {
        fail('candidate-continuation paired per-match difference is malformed or out of order',
          'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
      }
    });
    if (comparison.sourceMatchClusterLossDifferences.length !== selection.decisiveSourceMatchClusterCount
        || ![comparison.equalClusterMeanLogLossDifference,
          comparison.betweenClusterLogLossDifferenceStandardDeviation,
          comparison.betweenClusterLogLossDifferenceStandardError,
          comparison.betweenClusterLogLossDifferenceMinimum,
          comparison.betweenClusterLogLossDifferenceMaximum].every(Number.isFinite)
        || ![comparison.selectedBetterClusterCount, comparison.equalLossClusterCount,
          comparison.selectedWorseClusterCount].every(value => Number.isSafeInteger(value) && value >= 0)
        || comparison.selectedBetterClusterCount + comparison.equalLossClusterCount
          + comparison.selectedWorseClusterCount !== selection.decisiveSourceMatchClusterCount) {
      fail('candidate-continuation paired comparison summaries are invalid',
        'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
    }
  });
  if (sha(selection.pairwiseComparisons) !== sha(expectedPairwiseComparisons)) {
    fail('candidate-continuation paired comparisons do not reconcile to per-match candidate losses',
      'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
  }
  const selectedCandidate = expectedCandidateSet.find(candidate => candidate.id === winner.candidateId);
  const selectedOptions = validateTrainerOptions(selection.selectedTrainerOptions);
  if (selection.selectedCandidateId !== winner.candidateId
      || selection.selectedModelFamily !== selectedCandidate.modelFamily
      || selection.selectedFeatureTransform !== selectedCandidate.featureTransform
      || modelFamily !== selectedCandidate.modelFamily
      || featureTransform !== selectedCandidate.featureTransform
      || selection.selectedLogLoss !== winner.weightedLogLoss
      || sha(selectedOptions) !== sha(selectedCandidate.trainerOptions)
      || sha(validateTrainerOptions(trainerOptions)) !== sha(selectedOptions)) {
    fail('candidate-continuation selected trainer does not match the lowest-log-loss frozen candidate',
      'WPR_CONTINUATION_MODEL_SELECTION_WINNER_INVALID');
  }
}


/**
 * Keep the final model coefficient vector cryptographically tied to the
 * candidate selected by the held-out source-match partition.
 */
function validateSelectedCandidateCoefficients(selection, coefficients) {
  if (!isRecord(selection) || !Array.isArray(coefficients)
      || coefficients.length < 2 || coefficients.some(value => !Number.isFinite(value))) {
    fail('selected continuation coefficients are malformed',
      'WPR_CONTINUATION_MODEL_SELECTION_COEFFICIENTS_INVALID');
  }
  const expected = digest(selection.selectedCoefficientsSha256,
    'modelSelection.selectedCoefficientsSha256');
  if (sha(coefficients) !== expected) {
    fail('continuation model coefficients do not match the selected training fit',
      'WPR_CONTINUATION_MODEL_SELECTION_COEFFICIENTS_MISMATCH');
  }
  return true;
}
const MODEL_FIELDS = Object.freeze([
  'schema', 'version', 'target', 'labelSource', 'drawTreatment',
  'status', 'scoringAvailable', 'calibrationStatus',
  'candidateContinuationPopulationContract', 'populationContractSha256',
  'basePopulationContractSha256', 'splitManifest', 'splitManifestSha256',
  'policyIdentity', 'opponentPolicyIdentity', 'simulatorIdentity',
  'simulatorIdentitySha256', 'rolloutConfigurationSha256',
  'utilityEvaluatorIdentity', 'featureProviderIdentity',
  'featureProviderIdentitySha256', 'featureNames', 'modelFamily', 'featureTransform',
  'trainingRowsSha256', 'trainingRowCount', 'trainingDecisiveRowCount',
  'trainingDrawExcludedRowCount', 'trainingSourceMatchClusterCount',
  'trainingSourceMatchClusterIds', 'trainingDecisiveSourceMatchClusterIds',
  'trainingOutcomeCounts', 'trainingWeighting', 'modelSelection', 'coefficients',
  'trainerOptions', 'trainingObjective', 'modelSha256'
]);

function validateCandidateContinuationWprModel(model) {
  exactKeys(model, MODEL_FIELDS, 'candidateContinuationWprModel');
  if (model.schema !== MODEL_SCHEMA || model.version !== 3
      || model.target !== MODEL_TARGET || model.labelSource !== LABEL_SOURCE
      || model.drawTreatment !== DRAW_TREATMENT
      || model.status !== 'trained_development_only_uncalibrated'
      || model.scoringAvailable !== false || model.calibrationStatus !== 'unavailable') {
    fail('candidate-continuation model target/version/calibration disposition is invalid',
      'WPR_CONTINUATION_MODEL_INVALID');
  }
  const domain = R419.validateCandidateContinuationPopulationContract(
    model.candidateContinuationPopulationContract
  );
  if (digest(model.populationContractSha256, 'populationContractSha256') !== domain.sha256
      || digest(model.basePopulationContractSha256, 'basePopulationContractSha256') !== domain.basePopulation.sha256) {
    fail('candidate-continuation model population identities do not match their contracts',
      'WPR_CONTINUATION_MODEL_POPULATION_MISMATCH');
  }
  const base = domain.basePopulation.contract;
  const simulatorIdentity = EngineSimulatorIdentity.validateSimulatorIdentity(
    model.simulatorIdentity, 'candidateContinuationWprModel.simulatorIdentity'
  );
  if (!EngineSimulatorIdentity.sameSimulatorIdentity(simulatorIdentity, base.simulatorIdentity)
      || digest(model.simulatorIdentitySha256, 'simulatorIdentitySha256') !== sha(simulatorIdentity)
      || !sameIdentity(model.policyIdentity, {
        id: base.policyId, version: base.policyVersion, configSha256: base.policyConfigSha256
      })
      || !sameIdentity(model.opponentPolicyIdentity, {
        id: base.opponentPolicyId, version: base.opponentPolicyVersion,
        configSha256: base.opponentPolicyConfigSha256
      })
      || digest(model.rolloutConfigurationSha256, 'rolloutConfigurationSha256')
        !== domain.contract.rolloutConfigurationSha256
      || !sameIdentity(model.utilityEvaluatorIdentity, domain.contract.utilityEvaluatorIdentity)
      || sha(model.featureProviderIdentity) !== sha(domain.contract.featureProviderIdentity)
      || digest(model.featureProviderIdentitySha256, 'featureProviderIdentitySha256')
        !== domain.contract.featureProviderIdentitySha256
      || !Array.isArray(model.featureNames)
      || JSON.stringify(model.featureNames) !== JSON.stringify(domain.contract.featureNames)) {
    fail('candidate-continuation model source/policy/feature identities mismatch',
      'WPR_CONTINUATION_MODEL_IDENTITY_MISMATCH');
  }
  const split = R419.validateCandidateContinuationSplitManifest(
    model.splitManifest,
    [
      ...model.splitManifest.trainingClusters,
      ...model.splitManifest.modelSelectionClusters,
      ...model.splitManifest.calibrationClusters,
      ...model.splitManifest.finalTestClusters
    ].sort(),
    domain.contract
  );
  if (digest(model.splitManifestSha256, 'splitManifestSha256') !== split.sha256
      || !sameIdentity(model.policyIdentity, {
        id: base.policyId, version: base.policyVersion, configSha256: base.policyConfigSha256
      })) {
    fail('candidate-continuation model split/policy binding mismatch', 'WPR_CONTINUATION_MODEL_SPLIT_MISMATCH');
  }
  const trainClusters = model.trainingSourceMatchClusterIds;
  const decisiveClusters = model.trainingDecisiveSourceMatchClusterIds;
  if (!Array.isArray(trainClusters) || !sameArray(trainClusters, split.trainingClusters)
      || !Array.isArray(decisiveClusters) || decisiveClusters.length < MINIMUM_DECISIVE_MATCH_CLUSTERS
      || decisiveClusters.some(value => !trainClusters.includes(value))
      || new Set(decisiveClusters).size !== decisiveClusters.length
      || trainClusters.some(value => !/^[a-f0-9]{64}$/.test(value))) {
    fail('candidate-continuation model training cluster identities are invalid',
      'WPR_CONTINUATION_MODEL_TRAINING_PROVENANCE_INVALID');
  }
  const outcomeCounts = model.trainingOutcomeCounts;
  exactKeys(outcomeCounts, [
    'totalRows', 'decisiveRows', 'drawRows', 'policySideWins', 'opponentSideWins'
  ], 'trainingOutcomeCounts');
  if (Object.values(outcomeCounts).some(value => !Number.isSafeInteger(value) || value < 0)
      || outcomeCounts.totalRows !== model.trainingRowCount
      || outcomeCounts.decisiveRows !== model.trainingDecisiveRowCount
      || outcomeCounts.drawRows !== model.trainingDrawExcludedRowCount
      || outcomeCounts.totalRows !== outcomeCounts.decisiveRows + outcomeCounts.drawRows
      || outcomeCounts.decisiveRows !== outcomeCounts.policySideWins + outcomeCounts.opponentSideWins
      || outcomeCounts.decisiveRows < MINIMUM_DECISIVE_ROWS
      || outcomeCounts.policySideWins < 1 || outcomeCounts.opponentSideWins < 1
      || model.trainingSourceMatchClusterCount !== trainClusters.length
      || !Number.isFinite(model.trainingObjective) || model.trainingObjective < 0
      || digest(model.trainingRowsSha256, 'trainingRowsSha256').length !== 64) {
    fail('candidate-continuation model training outcome/row counts are invalid',
      'WPR_CONTINUATION_MODEL_TRAINING_PROVENANCE_INVALID');
  }
  if (!isRecord(model.trainingWeighting)
      || model.trainingWeighting.method !== 'equal_total_weight_per_source_match_cluster'
      || model.trainingWeighting.sourceMatchClusterCount !== decisiveClusters.length
      || !sameArray(Object.keys(model.trainingWeighting).sort(), ['method', 'sourceMatchClusterCount'])) {
    fail('candidate-continuation model weighting policy is invalid',
      'WPR_CONTINUATION_MODEL_WEIGHTING_INVALID');
  }
  if (!Array.isArray(model.featureNames) || !model.featureNames.length
      || new Set(model.featureNames).size !== model.featureNames.length
      || model.featureNames.some(name => typeof name !== 'string' || !name.trim())) {
    fail('candidate-continuation model feature names are invalid',
      'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
  }
  validateModelFamilyTransform(model.modelFamily, model.featureTransform,
    'candidateContinuationWprModel');
  const expectedCoefficientWidth = projectCandidateContinuationVector(
    Array(model.featureNames.length).fill(0), model.featureNames, model.featureTransform
  ).length + 1;
  if (!Array.isArray(model.coefficients) || model.coefficients.length !== expectedCoefficientWidth
      || model.coefficients.some(value => !Number.isFinite(value))) {
    fail('candidate-continuation model coefficients do not match the selected feature transform',
      'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
  }
  validateTrainerOptions(model.trainerOptions);
  validateCandidateContinuationModelSelection(
    model.modelSelection, split, model.trainerOptions, model.modelFamily,
    model.featureTransform, model.trainingDecisiveRowCount,
    model.trainingDecisiveSourceMatchClusterIds.length, model.featureNames
  );
  validateSelectedCandidateCoefficients(model.modelSelection, model.coefficients);
  const modelCore = { ...model };
  delete modelCore.modelSha256;
  if (digest(model.modelSha256, 'modelSha256') !== sha(modelCore)) {
    fail('candidate-continuation model digest mismatch', 'WPR_CONTINUATION_MODEL_DIGEST_MISMATCH');
  }
  return Object.freeze(model);
}
function sameIdentity(left, right) {
  return isRecord(left) && isRecord(right)
    && left.id === right.id && left.version === right.version
    && left.configSha256 === right.configSha256
    && (left.sourceSha256 ?? null) === (right.sourceSha256 ?? null);
}
function sameArray(left, right) {
  return Array.isArray(left) && Array.isArray(right)
    && left.length === right.length && left.every((value, index) => value === right[index]);
}
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/**
 * Fit a dedicated candidate-continuation WPR model from the exact R419
 * developmentRows input (training, model-selection and calibration only).
 * The final-test artifact is never accepted by this API. R824 rows retain
 * same-process receipt identity;
 * synthetic fixtures are rejected by the population partitioner. Draws are
 * counted but excluded from this binary target. Each source match receives
 * equal total fit weight so matches with more candidate/world branches do not
 * dominate simply by row count.
 *
 * The result is a fitted development model only. It cannot score until a
 * separately versioned calibration artifact is implemented and bound.
 */
function fitCandidateContinuationWprModel(input = {}) {
  exactKeys(input, ['developmentRows', 'populationContract', 'splitManifest'],
    'candidateContinuationWprTrainingInput');
  const { developmentRows, populationContract, splitManifest } = input;
  const partition = R419.partitionCandidateContinuationTrainingRows({
    developmentRows, populationContract, splitManifest
  });
  if (!partition.trainingEligible) {
    fail('candidate-continuation source-match training partition is not eligible',
      'WPR_CONTINUATION_TRAINING_SPLIT_INELIGIBLE');
  }
  const trainingRows = partition.splits.training.rows.slice()
    .sort((left, right) => left.receiptSha256.localeCompare(right.receiptSha256));
  const decisiveRows = trainingRows.filter(row => row.terminalOutcome !== 'draw');
  const decisiveClusters = [...new Set(decisiveRows.map(row => row.sourceMatchClusterId))].sort();
  const outcomeCounts = {
    totalRows: trainingRows.length,
    decisiveRows: decisiveRows.length,
    drawRows: trainingRows.length - decisiveRows.length,
    policySideWins: decisiveRows.filter(row => row.terminalOutcome === 'policy_side_win').length,
    opponentSideWins: decisiveRows.filter(row => row.terminalOutcome === 'opponent_side_win').length
  };
  if (decisiveRows.length < MINIMUM_DECISIVE_ROWS
      || decisiveClusters.length < MINIMUM_DECISIVE_MATCH_CLUSTERS
      || outcomeCounts.policySideWins < 1 || outcomeCounts.opponentSideWins < 1) {
    fail('candidate-continuation training partition lacks at least 20 decisive rows, five decisive match clusters and both outcomes',
      'WPR_CONTINUATION_TRAINING_PARTITION_SUPPORT_INSUFFICIENT');
  }
  const domain = R419.validateCandidateContinuationPopulationContract(populationContract);
  const featureNames = domain.contract.featureNames.slice();
  const clusterRowCounts = new Map();
  for (const row of decisiveRows) {
    clusterRowCounts.set(row.sourceMatchClusterId,
      (clusterRowCounts.get(row.sourceMatchClusterId) || 0) + 1);
  }
  const sampleWeights = decisiveRows.map(row => 1 / clusterRowCounts.get(row.sourceMatchClusterId));
  const featureVectors = decisiveRows.map(row => featureNames.map(name => row.features[name]));
  const labels = decisiveRows.map(row => row.terminalOutcome === 'policy_side_win' ? 1 : 0);
  const selectionRows = partition.splits.modelSelection.rows;
  const selectionDecisiveRows = selectionRows.filter(row => row.terminalOutcome !== 'draw');
  const trainingDecisiveClusterCount = decisiveClusters.length;
  const selectionDecisiveClusterCount = new Set(selectionDecisiveRows
    .map(row => row.sourceMatchClusterId)).size;
  const activeCandidates = activeModelSelectionCandidates({
    featureNames,
    trainingDecisiveRowCount: decisiveRows.length,
    selectionDecisiveRowCount: selectionDecisiveRows.length,
    trainingDecisiveMatchClusterCount: trainingDecisiveClusterCount,
    selectionDecisiveMatchClusterCount: selectionDecisiveClusterCount
  });
  const candidateFits = activeCandidates.map(candidate => {
    const options = validateTrainerOptions(candidate.trainerOptions);
    const transformedVectors = featureVectors.map(vector =>
      projectCandidateContinuationVector(vector, featureNames, candidate.featureTransform)
    );
    const fit = fitWeightedBinaryLogistic({
      featureVectors: transformedVectors, labels, sampleWeights,
      epochs: options.epochs, learningRate: options.learningRate, lambda: options.lambda
    });
    return Object.freeze({
      candidateId: candidate.id,
      modelFamily: candidate.modelFamily,
      featureTransform: candidate.featureTransform,
      trainerOptions: options,
      coefficients: fit.coefficients,
      trainingObjective: fit.objective
    });
  });
  const selection = selectCandidateContinuationTrainer({
    candidateFits: candidateFits.map(({ candidateId, modelFamily, featureTransform, trainerOptions: options, coefficients }) => ({
      candidateId, modelFamily, featureTransform, trainerOptions: options, coefficients
    })),
    selectionRows: partition.splits.modelSelection.rows,
    featureNames
  });
  const selectedFit = candidateFits.find(candidate => candidate.candidateId === selection.selectedCandidateId);
  if (!selectedFit) {
    fail('candidate-continuation model-selection winner has no matching training fit',
      'WPR_CONTINUATION_MODEL_SELECTION_WINNER_INVALID');
  }
  const candidateSet = modelSelectionCandidateSet(activeCandidates);
  const modelSelection = {
    schema: MODEL_SELECTION_SCHEMA,
    policyIdentity: modelSelectionPolicyIdentity(candidateSet),
    metric: MODEL_SELECTION_METRIC,
    candidateSet,
    candidateSetSha256: sha(candidateSet),
    partition: 'model_selection',
    rowsSha256: selection.rowsSha256,
    decisiveRowsSha256: selection.decisiveRowsSha256,
    rowCount: selection.rowCount,
    decisiveRowCount: selection.decisiveRowCount,
    drawExcludedRowCount: selection.drawExcludedRowCount,
    sourceMatchClusterCount: selection.sourceMatchClusterCount,
    sourceMatchClusterIds: selection.sourceMatchClusterIds,
    decisiveSourceMatchClusterCount: selection.decisiveSourceMatchClusterCount,
    decisiveSourceMatchClusterIds: selection.decisiveSourceMatchClusterIds,
    outcomeCounts: selection.outcomeCounts,
    pairwiseComparisons: selection.pairwiseComparisons,
    candidateScores: selection.candidateScores.map(score => ({
      candidateId: score.candidateId,
      modelFamily: score.modelFamily,
      featureTransform: score.featureTransform,
      weightedLogLoss: score.weightedLogLoss,
      sourceMatchClusterLosses: score.sourceMatchClusterLosses,
      betweenClusterLogLossStandardDeviation: score.betweenClusterLogLossStandardDeviation,
      betweenClusterLogLossStandardError: score.betweenClusterLogLossStandardError,
      betweenClusterLogLossMinimum: score.betweenClusterLogLossMinimum,
      betweenClusterLogLossMaximum: score.betweenClusterLogLossMaximum,
      uncertaintyMethod: score.uncertaintyMethod
    })),
    selectedCandidateId: selection.selectedCandidateId,
    selectedModelFamily: selection.selectedModelFamily,
    selectedFeatureTransform: selection.selectedFeatureTransform,
    selectedTrainerOptions: selection.selectedTrainerOptions,
    selectedLogLoss: selection.selectedLogLoss,
    selectedCoefficientsSha256: sha(selectedFit.coefficients),
    tieBreak: MODEL_SELECTION_TIE_BREAK
  };
  const base = domain.basePopulation.contract;
  const splitCore = {
    schema: R419.CANDIDATE_CONTINUATION_SPLIT_MANIFEST_SCHEMA,
    target: MODEL_TARGET,
    populationContractSha256: domain.sha256,
    splitPolicyIdentity: partition.splitManifest.splitPolicyIdentity,
    trainingClusters: partition.splitManifest.trainingClusters,
    modelSelectionClusters: partition.splitManifest.modelSelectionClusters,
    calibrationClusters: partition.splitManifest.calibrationClusters,
    finalTestClusters: partition.splitManifest.finalTestClusters
  };
  const splitManifestCore = { ...splitCore, sha256: partition.splitManifestSha256 };
  const modelCore = {
    schema: MODEL_SCHEMA,
    version: 3,
    target: MODEL_TARGET,
    labelSource: LABEL_SOURCE,
    drawTreatment: DRAW_TREATMENT,
    status: 'trained_development_only_uncalibrated',
    scoringAvailable: false,
    calibrationStatus: 'unavailable',
    candidateContinuationPopulationContract: domain.contract,
    populationContractSha256: domain.sha256,
    basePopulationContractSha256: domain.basePopulation.sha256,
    splitManifest: splitManifestCore,
    splitManifestSha256: partition.splitManifestSha256,
    policyIdentity: {
      id: base.policyId, version: base.policyVersion, configSha256: base.policyConfigSha256
    },
    opponentPolicyIdentity: {
      id: base.opponentPolicyId, version: base.opponentPolicyVersion,
      configSha256: base.opponentPolicyConfigSha256
    },
    simulatorIdentity: base.simulatorIdentity,
    simulatorIdentitySha256: Learning.digest(base.simulatorIdentity),
    rolloutConfigurationSha256: domain.contract.rolloutConfigurationSha256,
    utilityEvaluatorIdentity: domain.contract.utilityEvaluatorIdentity,
    featureProviderIdentity: domain.contract.featureProviderIdentity,
    featureProviderIdentitySha256: domain.contract.featureProviderIdentitySha256,
    featureNames,
    modelFamily: selectedFit.modelFamily,
    featureTransform: selectedFit.featureTransform,
    trainingRowsSha256: Learning.digest(trainingRows),
    trainingRowCount: trainingRows.length,
    trainingDecisiveRowCount: decisiveRows.length,
    trainingDrawExcludedRowCount: outcomeCounts.drawRows,
    trainingSourceMatchClusterCount: partition.splits.training.sourceMatchClusterCount,
    trainingSourceMatchClusterIds: partition.splits.training.sourceMatchClusterIds,
    trainingDecisiveSourceMatchClusterIds: decisiveClusters,
    trainingOutcomeCounts: outcomeCounts,
    trainingWeighting: {
      method: 'equal_total_weight_per_source_match_cluster',
      sourceMatchClusterCount: decisiveClusters.length
    },
    modelSelection,
    coefficients: selectedFit.coefficients,
    trainerOptions: selectedFit.trainerOptions,
    trainingObjective: selectedFit.trainingObjective
  };
  return validateCandidateContinuationWprModel(deepFreeze({
    ...modelCore,
    modelSha256: sha(modelCore)
  }));
}


const CANDIDATE_CONTINUATION_CALIBRATION_SCHEMA =
  'veyra.wpr.candidate_continuation_calibration.r419.v2';
const CANDIDATE_CONTINUATION_CALIBRATION_METHOD =
  'source_match_cluster_weighted_platt_v1';
const MINIMUM_CALIBRATION_DECISIVE_ROWS = 20;
const MINIMUM_CALIBRATION_MATCH_CLUSTERS = 5;
const CALIBRATION_FIELDS = Object.freeze([
  'schema', 'version', 'target', 'calibrationPartition', 'calibrationMethod', 'kind',
  'modelSha256', 'populationContractSha256', 'basePopulationContractSha256',
  'splitManifestSha256', 'trainingRowsSha256', 'modelSelectionRowsSha256',
  'calibrationRowsSha256', 'calibrationRowCount', 'calibrationDecisiveRowCount',
  'calibrationDrawExcludedRowCount', 'calibrationSourceMatchClusterIds',
  'calibrationDecisiveSourceMatchClusterIds', 'calibrationSourceMatchIdentities',
  'calibrationSourceMatchIdentitiesSha256', 'calibrationOutcomeCounts',
  'policyIdentity', 'opponentPolicyIdentity', 'simulatorIdentity',
  'simulatorIdentitySha256', 'rolloutConfigurationSha256', 'utilityEvaluatorIdentity',
  'featureProviderIdentity', 'featureProviderIdentitySha256', 'featureNames',
  'modelFamily', 'featureTransform', 'selectedCandidateId',
  'selectedCandidateSetSha256', 'calibrationWeighting', 'coefficients',
  'fallbackReason', 'calibrationSha256'
]);

function probabilityLogit(probability) {
  const clipped = Math.max(1e-6, Math.min(1 - 1e-6, probability));
  return Math.log(clipped / (1 - clipped));
}
function calibrationPredictions(model, rows) {
  return rows.filter(row => row.terminalOutcome !== 'draw').map(row => {
    const features = row.features;
    if (!isRecord(features)
        || Object.keys(features).sort().join('|') !== model.featureNames.slice().sort().join('|')
        || model.featureNames.some(name => !Number.isFinite(features[name]))) {
      fail('calibration row feature vector differs from the exact selected R419 feature schema',
        'WPR_CONTINUATION_CALIBRATION_FEATURE_SCHEMA_MISMATCH');
    }
    const vector = model.featureNames.map(name => features[name]);
    const transformed = projectCandidateContinuationVector(vector, model.featureNames, model.featureTransform);
    const logit = [1, ...transformed].reduce((sum, value, index) =>
      sum + value * model.coefficients[index], 0);
    const rawProbability = sigmoid(logit);
    return {
      rawProbability,
      // Fit and inference must transform saturated raw probabilities through
      // the identical clipping rule; otherwise extreme logits would be fit
      // on a different scale than the one used by the runtime calibrator.
      logit: probabilityLogit(rawProbability),
      outcome: row.terminalOutcome,
      sourceMatchClusterId: row.sourceMatchClusterId
    };
  });
}

/**
 * Fit one deterministic Platt map on the declared, disjoint R419 calibration
 * partition from developmentRows only. Final-test rows are not accepted,
 * materialized or inspected by this API. Every source match has equal total
 * weight; draws remain in the receipt digest/counts but do not enter the
 * binary calibration objective.
 */
function fitSourceMatchWeightedPlatt(predictions) {
  if (!Array.isArray(predictions) || !predictions.length) {
    fail('candidate-continuation calibration predictions are required',
      'WPR_CONTINUATION_CALIBRATION_SUPPORT_INSUFFICIENT');
  }
  const clusterCounts = new Map();
  const outcomes = new Set();
  for (let index = 0; index < predictions.length; index += 1) {
    const row = predictions[index];
    exactKeys(row, ['rawProbability', 'logit', 'outcome', 'sourceMatchClusterId'],
      'calibrationPredictions[' + index + ']');
    if (!Number.isFinite(row.rawProbability) || row.rawProbability < 0 || row.rawProbability > 1
        || !Number.isFinite(row.logit)
        || !['policy_side_win', 'opponent_side_win'].includes(row.outcome)
        || typeof row.sourceMatchClusterId !== 'string'
        || !/^[a-f0-9]{64}$/i.test(row.sourceMatchClusterId)) {
      fail('candidate-continuation calibration prediction is malformed',
        'WPR_CONTINUATION_CALIBRATION_PREDICTION_INVALID');
    }
    outcomes.add(row.outcome);
    clusterCounts.set(row.sourceMatchClusterId,
      (clusterCounts.get(row.sourceMatchClusterId) || 0) + 1);
  }
  if (predictions.length < MINIMUM_CALIBRATION_DECISIVE_ROWS
      || clusterCounts.size < MINIMUM_CALIBRATION_MATCH_CLUSTERS
      || outcomes.size !== 2) {
    fail('candidate-continuation calibration requires 20 decisive rows, five independent source matches and both outcomes',
      'WPR_CONTINUATION_CALIBRATION_SUPPORT_INSUFFICIENT');
  }
  const clusterCount = clusterCounts.size;
  let intercept = 0;
  let slope = 1;
  const regularization = 0.03;
  for (let epoch = 0; epoch < 4000; epoch += 1) {
    let interceptGradient = 0;
    let slopeGradient = 0;
    for (const row of predictions) {
      const weight = 1 / (clusterCount * clusterCounts.get(row.sourceMatchClusterId));
      const target = row.outcome === 'policy_side_win' ? 1 : 0;
      const error = sigmoid(intercept + slope * row.logit) - target;
      interceptGradient += weight * error;
      slopeGradient += weight * error * row.logit;
    }
    slopeGradient += regularization * slope;
    const nextIntercept = Math.max(-12, Math.min(12, intercept - 0.08 * interceptGradient));
    const nextSlope = Math.max(-12, Math.min(12, slope - 0.08 * slopeGradient));
    const change = Math.max(Math.abs(nextIntercept - intercept), Math.abs(nextSlope - slope));
    intercept = nextIntercept;
    slope = nextSlope;
    if (change < 1e-9) break;
  }
  if (slope < 0) {
    return Object.freeze({
      kind: 'identity_fallback',
      coefficients: null,
      fallbackReason: 'negative_platt_slope_would_reverse_raw_model_ranking',
      clusterCount
    });
  }
  return Object.freeze({
    kind: 'cluster_weighted_platt',
    coefficients: Object.freeze({ intercept, slope }),
    fallbackReason: null,
    clusterCount
  });
}

function applyCandidateContinuationWprCalibration(rawProbability, calibration) {
  if (typeof rawProbability !== 'number' || !Number.isFinite(rawProbability)
      || rawProbability < 0 || rawProbability > 1) {
    fail('raw candidate-continuation probability must be in [0,1]',
      'WPR_CONTINUATION_CALIBRATION_PROBABILITY_INVALID');
  }
  if (calibration.kind === 'identity_fallback') return rawProbability;
  if (calibration.kind !== 'cluster_weighted_platt'
      || !isRecord(calibration.coefficients)
      || !Number.isFinite(calibration.coefficients.intercept)
      || !Number.isFinite(calibration.coefficients.slope)
      || calibration.coefficients.slope < 0) {
    fail('candidate-continuation calibration parameters are invalid',
      'WPR_CONTINUATION_CALIBRATION_INVALID');
  }
  return sigmoid(calibration.coefficients.intercept * 1
    + calibration.coefficients.slope * probabilityLogit(rawProbability));
}

function validateCandidateContinuationWprCalibration(calibration, model) {
  exactKeys(calibration, CALIBRATION_FIELDS, 'candidateContinuationWprCalibration');
  const validatedModel = validateCandidateContinuationWprModel(model);
  if (calibration.schema !== CANDIDATE_CONTINUATION_CALIBRATION_SCHEMA
      || calibration.version !== 2
      || calibration.target !== MODEL_TARGET
      || calibration.calibrationPartition !== 'calibration'
      || calibration.calibrationMethod !== CANDIDATE_CONTINUATION_CALIBRATION_METHOD
      || calibration.modelSha256 !== validatedModel.modelSha256
      || calibration.populationContractSha256 !== validatedModel.populationContractSha256
      || calibration.basePopulationContractSha256 !== validatedModel.basePopulationContractSha256
      || calibration.splitManifestSha256 !== validatedModel.splitManifestSha256
      || calibration.trainingRowsSha256 !== validatedModel.trainingRowsSha256
      || calibration.modelSelectionRowsSha256 !== validatedModel.modelSelection.rowsSha256
      || calibration.calibrationRowCount !== calibration.calibrationDecisiveRowCount
          + calibration.calibrationDrawExcludedRowCount
      || !Number.isSafeInteger(calibration.calibrationRowCount) || calibration.calibrationRowCount < 1
      || !Number.isSafeInteger(calibration.calibrationDecisiveRowCount)
      || calibration.calibrationDecisiveRowCount < MINIMUM_CALIBRATION_DECISIVE_ROWS
      || !Number.isSafeInteger(calibration.calibrationDrawExcludedRowCount)
      || calibration.calibrationDrawExcludedRowCount < 0
      || !Array.isArray(calibration.calibrationSourceMatchClusterIds)
      || !sameArray(calibration.calibrationSourceMatchClusterIds,
        validatedModel.splitManifest.calibrationClusters)
      || calibration.calibrationSourceMatchClusterIds.length < MINIMUM_CALIBRATION_MATCH_CLUSTERS
      || !Array.isArray(calibration.calibrationDecisiveSourceMatchClusterIds)
      || calibration.calibrationDecisiveSourceMatchClusterIds.length < MINIMUM_CALIBRATION_MATCH_CLUSTERS
      || calibration.calibrationDecisiveSourceMatchClusterIds.some(cluster =>
        !calibration.calibrationSourceMatchClusterIds.includes(cluster))
      || new Set(calibration.calibrationDecisiveSourceMatchClusterIds).size
        !== calibration.calibrationDecisiveSourceMatchClusterIds.length
      || !/^[a-f0-9]{64}$/i.test(calibration.calibrationRowsSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(calibration.calibrationSourceMatchIdentitiesSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(calibration.selectedCandidateSetSha256 || '')
      || calibration.modelFamily !== validatedModel.modelFamily
      || calibration.featureTransform !== validatedModel.featureTransform
      || calibration.selectedCandidateId !== validatedModel.modelSelection.selectedCandidateId
      || !sameIdentity(calibration.policyIdentity, validatedModel.policyIdentity)
      || !sameIdentity(calibration.opponentPolicyIdentity, validatedModel.opponentPolicyIdentity)
      || !EngineSimulatorIdentity.sameSimulatorIdentity(calibration.simulatorIdentity,
        validatedModel.simulatorIdentity)
      || calibration.simulatorIdentitySha256 !== validatedModel.simulatorIdentitySha256
      || calibration.rolloutConfigurationSha256 !== validatedModel.rolloutConfigurationSha256
      || !sameIdentity(calibration.utilityEvaluatorIdentity, validatedModel.utilityEvaluatorIdentity)
      || sha(calibration.featureProviderIdentity) !== sha(validatedModel.featureProviderIdentity)
      || calibration.featureProviderIdentitySha256 !== validatedModel.featureProviderIdentitySha256
      || !sameArray(calibration.featureNames, validatedModel.featureNames)
      || !isRecord(calibration.calibrationWeighting)
      || !sameArray(Object.keys(calibration.calibrationWeighting).sort(),
        ['method', 'sourceMatchClusterCount'])
      || calibration.calibrationWeighting.method !== 'equal_total_weight_per_source_match_cluster'
      || calibration.calibrationWeighting.sourceMatchClusterCount
        !== calibration.calibrationDecisiveSourceMatchClusterIds.length) {
    fail('candidate-continuation calibration is not bound to the exact R419 model, population, split, policy, simulator and feature lineage',
      'WPR_CONTINUATION_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  exactKeys(calibration.calibrationOutcomeCounts, [
    'totalRows', 'decisiveRows', 'drawRows', 'policySideWins', 'opponentSideWins'
  ], 'calibrationOutcomeCounts');
  const counts = calibration.calibrationOutcomeCounts;
  if (counts.totalRows !== calibration.calibrationRowCount
      || counts.decisiveRows !== calibration.calibrationDecisiveRowCount
      || counts.drawRows !== calibration.calibrationDrawExcludedRowCount
      || counts.decisiveRows !== counts.policySideWins + counts.opponentSideWins
      || counts.policySideWins < 1 || counts.opponentSideWins < 1
      || Object.values(counts).some(value => !Number.isSafeInteger(value) || value < 0)) {
    fail('candidate-continuation calibration outcome denominators are inconsistent',
      'WPR_CONTINUATION_CALIBRATION_OUTCOME_COUNTS_INVALID');
  }
  if (!Array.isArray(calibration.calibrationSourceMatchIdentities)
      || calibration.calibrationSourceMatchIdentities.length === 0
      || sha(calibration.calibrationSourceMatchIdentities)
        !== calibration.calibrationSourceMatchIdentitiesSha256) {
    fail('candidate-continuation calibration source-match identities are invalid',
      'WPR_CONTINUATION_CALIBRATION_ROOTS_INVALID');
  }
  const seenMatches = new Set();
  const seenClusters = new Set();
  for (let index = 0; index < calibration.calibrationSourceMatchIdentities.length; index++) {
    const row = calibration.calibrationSourceMatchIdentities[index];
    exactKeys(row, ['sourceMatchIdSha256', 'sourceMatchClusterId'],
      'calibrationSourceMatchIdentities[' + index + ']');
    digest(row.sourceMatchIdSha256, 'calibrationSourceMatchIdentities.sourceMatchIdSha256');
    digest(row.sourceMatchClusterId, 'calibrationSourceMatchIdentities.sourceMatchClusterId');
    if (seenMatches.has(row.sourceMatchIdSha256)
        || !calibration.calibrationSourceMatchClusterIds.includes(row.sourceMatchClusterId)) {
      fail('candidate-continuation calibration reuses a match or escapes its calibration split',
        'WPR_CONTINUATION_CALIBRATION_ROOTS_INVALID');
    }
    seenMatches.add(row.sourceMatchIdSha256);
    seenClusters.add(row.sourceMatchClusterId);
    if (index > 0 && calibration.calibrationSourceMatchIdentities[index - 1]
        .sourceMatchIdSha256.localeCompare(row.sourceMatchIdSha256) >= 0) {
      fail('candidate-continuation calibration source-match identities must be sorted and unique',
        'WPR_CONTINUATION_CALIBRATION_ROOTS_INVALID');
    }
  }
  if (calibration.calibrationSourceMatchClusterIds.some(cluster => !seenClusters.has(cluster))) {
    fail('candidate-continuation calibration omitted a preregistered calibration source match',
      'WPR_CONTINUATION_CALIBRATION_ROOTS_INVALID');
  }
  if (calibration.kind === 'cluster_weighted_platt') {
    if (!isRecord(calibration.coefficients)
        || !Number.isFinite(calibration.coefficients.intercept)
        || !Number.isFinite(calibration.coefficients.slope)
        || calibration.coefficients.slope < 0
        || calibration.fallbackReason !== null) {
      fail('candidate-continuation Platt coefficients are invalid',
        'WPR_CONTINUATION_CALIBRATION_INVALID');
    }
  } else if (calibration.kind === 'identity_fallback') {
    if (calibration.coefficients !== null
        || calibration.fallbackReason !== 'negative_platt_slope_would_reverse_raw_model_ranking') {
      fail('candidate-continuation identity fallback is invalid',
        'WPR_CONTINUATION_CALIBRATION_INVALID');
    }
  } else {
    fail('candidate-continuation calibration kind is unsupported',
      'WPR_CONTINUATION_CALIBRATION_INVALID');
  }
  const { calibrationSha256, ...core } = calibration;
  if (digest(calibrationSha256, 'calibrationSha256') !== sha(core)) {
    fail('candidate-continuation calibration digest mismatch',
      'WPR_CONTINUATION_CALIBRATION_DIGEST_MISMATCH');
  }
  return Object.freeze(calibration);
}

function fitCandidateContinuationWprCalibration(input = {}) {
  exactKeys(input, ['model', 'developmentRows', 'populationContract', 'splitManifest'],
    'candidateContinuationWprCalibrationInput');
  const { model, developmentRows, populationContract, splitManifest } = input;
  const validatedModel = validateCandidateContinuationWprModel(model);
  const partition = R419.partitionCandidateContinuationTrainingRows({
    developmentRows, populationContract, splitManifest
  });
  if (!partition.trainingEligible
      || partition.populationContractSha256 !== validatedModel.populationContractSha256
      || partition.splitManifestSha256 !== validatedModel.splitManifestSha256
      || sha(partition.splitManifest) !== sha(validatedModel.splitManifest)) {
    fail('candidate-continuation calibration requires the exact eligible R419 v2 cohort and model split',
      'WPR_CONTINUATION_CALIBRATION_SPLIT_MISMATCH');
  }
  const trainingRows = partition.splits.training.rows.slice()
    .sort((left, right) => left.receiptSha256.localeCompare(right.receiptSha256));
  if (sha(trainingRows) !== validatedModel.trainingRowsSha256
      || trainingRows.length !== validatedModel.trainingRowCount
      || !sameArray(partition.splits.training.sourceMatchClusterIds,
        validatedModel.trainingSourceMatchClusterIds)) {
    fail('candidate-continuation model training provenance differs from the authenticated R419 training rows',
      'WPR_CONTINUATION_CALIBRATION_TRAINING_PROVENANCE_MISMATCH');
  }
  const calibrationRows = partition.splits.calibration.rows.slice()
    .sort((left, right) => left.receiptSha256.localeCompare(right.receiptSha256));
  if (calibrationRows.some(row => row.syntheticOnly !== false)) {
    fail('synthetic continuation fixtures cannot enter the calibration partition',
      'WPR_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED');
  }
  const decisiveRows = calibrationRows.filter(row => row.terminalOutcome !== 'draw');
  const decisiveClusters = [...new Set(decisiveRows.map(row => row.sourceMatchClusterId))].sort();
  const outcomeCounts = {
    totalRows: calibrationRows.length,
    decisiveRows: decisiveRows.length,
    drawRows: calibrationRows.length - decisiveRows.length,
    policySideWins: decisiveRows.filter(row => row.terminalOutcome === 'policy_side_win').length,
    opponentSideWins: decisiveRows.filter(row => row.terminalOutcome === 'opponent_side_win').length
  };
  if (decisiveRows.length < MINIMUM_CALIBRATION_DECISIVE_ROWS
      || decisiveClusters.length < MINIMUM_CALIBRATION_MATCH_CLUSTERS
      || outcomeCounts.policySideWins < 1 || outcomeCounts.opponentSideWins < 1) {
    fail('R419 calibration partition lacks 20 decisive rows, five independent source matches or both outcome classes',
      'WPR_CONTINUATION_CALIBRATION_SUPPORT_INSUFFICIENT');
  }
  const predictions = calibrationPredictions(validatedModel, decisiveRows);
  const fitted = fitSourceMatchWeightedPlatt(predictions);
  const sourceMatches = [...new Map(calibrationRows.map(row => [
    row.sourceMatchIdSha256,
    { sourceMatchIdSha256: row.sourceMatchIdSha256, sourceMatchClusterId: row.sourceMatchClusterId }
  ]).entries()).values()].sort((a, b) =>
    a.sourceMatchIdSha256.localeCompare(b.sourceMatchIdSha256));
  const domain = R419.validateCandidateContinuationPopulationContract(populationContract);
  const core = {
    schema: CANDIDATE_CONTINUATION_CALIBRATION_SCHEMA,
    version: 2,
    target: MODEL_TARGET,
    calibrationPartition: 'calibration',
    calibrationMethod: CANDIDATE_CONTINUATION_CALIBRATION_METHOD,
    kind: fitted.kind,
    modelSha256: validatedModel.modelSha256,
    populationContractSha256: domain.sha256,
    basePopulationContractSha256: domain.basePopulation.sha256,
    splitManifestSha256: partition.splitManifestSha256,
    trainingRowsSha256: validatedModel.trainingRowsSha256,
    modelSelectionRowsSha256: validatedModel.modelSelection.rowsSha256,
    calibrationRowsSha256: sha(calibrationRows),
    calibrationRowCount: calibrationRows.length,
    calibrationDecisiveRowCount: decisiveRows.length,
    calibrationDrawExcludedRowCount: outcomeCounts.drawRows,
    calibrationSourceMatchClusterIds: partition.splits.calibration.sourceMatchClusterIds.slice(),
    calibrationDecisiveSourceMatchClusterIds: decisiveClusters,
    calibrationSourceMatchIdentities: sourceMatches,
    calibrationSourceMatchIdentitiesSha256: sha(sourceMatches),
    calibrationOutcomeCounts: outcomeCounts,
    policyIdentity: validatedModel.policyIdentity,
    opponentPolicyIdentity: validatedModel.opponentPolicyIdentity,
    simulatorIdentity: validatedModel.simulatorIdentity,
    simulatorIdentitySha256: validatedModel.simulatorIdentitySha256,
    rolloutConfigurationSha256: validatedModel.rolloutConfigurationSha256,
    utilityEvaluatorIdentity: validatedModel.utilityEvaluatorIdentity,
    featureProviderIdentity: validatedModel.featureProviderIdentity,
    featureProviderIdentitySha256: validatedModel.featureProviderIdentitySha256,
    featureNames: validatedModel.featureNames,
    modelFamily: validatedModel.modelFamily,
    featureTransform: validatedModel.featureTransform,
    selectedCandidateId: validatedModel.modelSelection.selectedCandidateId,
    selectedCandidateSetSha256: validatedModel.modelSelection.candidateSetSha256,
    calibrationWeighting: {
      method: 'equal_total_weight_per_source_match_cluster',
      sourceMatchClusterCount: fitted.clusterCount
    },
    coefficients: fitted.coefficients,
    fallbackReason: fitted.fallbackReason
  };
  return validateCandidateContinuationWprCalibration(deepFreeze({
    ...core,
    calibrationSha256: sha(core)
  }), validatedModel);
}

function predictCandidateContinuationWpr({ model, calibration, features } = {}) {
  const validatedModel = validateCandidateContinuationWprModel(model);
  const validatedCalibration = validateCandidateContinuationWprCalibration(
    calibration, validatedModel
  );
  if (!isRecord(features)
      || Object.keys(features).sort().join('|') !== validatedModel.featureNames.slice().sort().join('|')
      || validatedModel.featureNames.some(name => !Number.isFinite(features[name]))) {
    fail('candidate-continuation inference features differ from the exact trained R419 schema',
      'WPR_CONTINUATION_MODEL_FEATURES_INVALID');
  }
  const vector = validatedModel.featureNames.map(name => features[name]);
  const transformed = projectCandidateContinuationVector(
    vector, validatedModel.featureNames, validatedModel.featureTransform
  );
  const logit = [1, ...transformed].reduce((sum, value, index) =>
    sum + value * validatedModel.coefficients[index], 0);
  const rawProbability = sigmoid(logit);
  const probability = applyCandidateContinuationWprCalibration(rawProbability, validatedCalibration);
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
    fail('calibrated candidate-continuation probability is outside [0,1]',
      'WPR_CONTINUATION_CALIBRATION_OUTPUT_INVALID');
  }
  return Object.freeze({
    schema: 'veyra.wpr.candidate_continuation_prediction.r419.v1',
    target: MODEL_TARGET,
    probability,
    rawProbability,
    calibrationKind: validatedCalibration.kind,
    calibrationSha256: validatedCalibration.calibrationSha256,
    modelSha256: validatedModel.modelSha256,
    populationContractSha256: validatedModel.populationContractSha256,
    policyIdentity: validatedModel.policyIdentity,
    opponentPolicyIdentity: validatedModel.opponentPolicyIdentity,
    simulatorIdentity: validatedModel.simulatorIdentity,
    featureProviderIdentity: validatedModel.featureProviderIdentity,
    featureProviderIdentitySha256: validatedModel.featureProviderIdentitySha256,
    rolloutConfigurationSha256: validatedModel.rolloutConfigurationSha256,
    decisionInfluenceAuthorized: false,
    qualification: 'development_calibration_only_not_qualified'
  });
}

function validateCandidateContinuationRuntimeReceipt(receipt, expectedBindings = {}) {
  // Keep receipt authenticity with the exact Node-only R824 module that issued
  // the WeakMap-branded object. The shared/browser WPR inference façade must
  // not reconstruct or own this simulator capability.
  const authenticatedReceipt = R824.validateSimulatorCreatedContinuationReceipt(
    receipt, expectedBindings
  );
  if (authenticatedReceipt !== receipt) {
    fail('R824 receipt validation must preserve the original same-process object identity',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_RECEIPT_IDENTITY_INVALID');
  }
  if (authenticatedReceipt.schema !== 'veyra.strategic_move.candidate_continuation_receipt.r824.v3'
      || authenticatedReceipt.syntheticOnly !== false) {
    fail('candidate-continuation prediction requires a non-synthetic simulator-issued R824 v3 receipt',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_EVIDENCE_INELIGIBLE');
  }
  const continuation = authenticatedReceipt.continuation;
  return Object.freeze({
    receiptSchema: authenticatedReceipt.schema,
    syntheticOnly: authenticatedReceipt.syntheticOnly,
    continuationPolicyIdentity: authenticatedReceipt.rolloutConfiguration?.continuationPolicyIdentity,
    opponentPolicyIdentity: authenticatedReceipt.opponentPolicyIdentity,
    simulatorIdentity: authenticatedReceipt.simulatorIdentity,
    rolloutConfigurationSha256: authenticatedReceipt.rolloutConfigurationSha256,
    utilityEvaluatorIdentity: authenticatedReceipt.utilityEvaluatorIdentity,
    rootDecisionPointIdentity: authenticatedReceipt.rootDecisionPointIdentity,
    sourceWorldIdentity: authenticatedReceipt.sourceWorldIdentity,
    continuationDecisionPointIdentity: continuation?.decisionPointIdentity,
    continuationCursor: continuation?.cursor,
    continuationObservationSha256: continuation?.observationSha256,
    continuationObservation: continuation?.observation,
    candidateHandle: authenticatedReceipt.rootCandidate?.candidateHandle,
    rootActionSha256: authenticatedReceipt.rootCandidate?.actionSha256,
    verifiedRootActionSha256: authenticatedReceipt.rootCandidate?.verifiedRootActionSha256,
    receiptSha256: authenticatedReceipt.receiptSha256
  });
}

function createCandidateContinuationWprEvaluator(input = {}) {
  exactKeys(input, [
    'model', 'calibration', 'featureProvider', 'featureProviderIdentity',
    'featureProviderIdentitySha256', 'id'
  ], 'candidateContinuation.runtimeEvaluatorInput');
  const {
    model,
    calibration,
    featureProvider,
    featureProviderIdentity,
    featureProviderIdentitySha256,
    id = null
  } = input;
  // This is a Node-only training evaluator. It deliberately shares the exact
  // producer module instance with R824 receipt issuance so its private WeakMap
  // brand is preserved; browser/shared WPR inference remains R824-independent.
  const WprInference = __require('src/strategy/wpr_model_inference.js');
  const CandidateContinuationFeatures = __require('src/strategy/candidate_continuation_feature_provider.js');
  const immutableModel = WprInference.immutableSnapshot(model);
  const immutableCalibration = WprInference.immutableSnapshot(calibration);
  validateCandidateContinuationWprModel(immutableModel);
  validateCandidateContinuationWprCalibration(immutableCalibration, immutableModel);
  if (featureProvider !== CandidateContinuationFeatures.buildCandidateContinuationFeatures) {
    const error = new TypeError('candidate-continuation scoring requires the exact registered R419 feature-provider implementation');
    error.code = 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH';
    throw error;
  }
  const registeredProvider = SelfPlay.resolveRegisteredCandidateContinuationFeatureProvider();
  const expectedProviderIdentity = CandidateContinuationFeatures.createCandidateContinuationFeatureProviderIdentity({
    sourceSha256: registeredProvider?.sourceSha256
  });
  const expectedProviderIdentitySha256 = sha(expectedProviderIdentity);
  if (!registeredProvider
      || registeredProvider.provider !== CandidateContinuationFeatures.buildCandidateContinuationFeatures
      || registeredProvider.schema !== CandidateContinuationFeatures.FEATURE_SCHEMA
      || featureProvider !== registeredProvider.provider
      || !same(featureProviderIdentity, expectedProviderIdentity)
      || featureProviderIdentitySha256 !== expectedProviderIdentitySha256
      || !same(expectedProviderIdentity, immutableModel.featureProviderIdentity)
      || expectedProviderIdentitySha256 !== immutableModel.featureProviderIdentitySha256) {
    const error = new TypeError('candidate-continuation runtime feature provider differs from the registered R419 implementation and calibrated model');
    error.code = 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH';
    throw error;
  }
  const provider = Object.freeze({
    identity: expectedProviderIdentity,
    identitySha256: expectedProviderIdentitySha256
  });
  const evaluatorId = id == null
    ? 'r419-candidate-continuation-' + immutableModel.modelSha256.slice(0, 12)
    : id;
  if (typeof evaluatorId !== 'string' || !evaluatorId.trim()) {
    throw new TypeError('candidate-continuation evaluator id must be a nonempty string');
  }

  return function evaluateCandidateContinuation(input = {}) {
    if (!isRecord(input) || Object.keys(input).sort().join('|') !== 'expectedBindings|receipt') {
      throw new TypeError('candidate-continuation evaluator input must contain exact receipt and expectedBindings fields');
    }
    const validated = validateCandidateContinuationRuntimeReceipt(
      input.receipt, input.expectedBindings
    );
    if (sha(immutableModel.policyIdentity) !== sha(validated.continuationPolicyIdentity)
        || sha(immutableModel.opponentPolicyIdentity) !== sha(validated.opponentPolicyIdentity)
        || !EngineSimulatorIdentity.sameSimulatorIdentity(immutableModel.simulatorIdentity,
          validated.simulatorIdentity)
        || immutableModel.simulatorIdentitySha256 !== sha(validated.simulatorIdentity)
        || immutableModel.rolloutConfigurationSha256 !== validated.rolloutConfigurationSha256
        || sha(immutableModel.utilityEvaluatorIdentity) !== sha(input.receipt.utilityEvaluatorIdentity)) {
      const error = new TypeError('R419 continuation model does not match receipt-bound controlled/opponent policies, simulator, rollout and utility identities');
      error.code = 'WPR_RUNTIME_CANDIDATE_CONTINUATION_MODEL_IDENTITY_MISMATCH';
      throw error;
    }
    const featureContext = WprInference.immutableSnapshot({
      schema: 'veyra.wpr.candidate_continuation_feature_context.r419.v1',
      featureCutoff: 'pre_action_exclusive',
      postDecisionOutcomeIncluded: false,
      rootDecisionPointIdentity: validated.rootDecisionPointIdentity,
      sourceWorldIdentity: validated.sourceWorldIdentity,
      opponentPolicyIdentity: validated.opponentPolicyIdentity,
      simulatorIdentity: validated.simulatorIdentity,
      rolloutConfigurationSha256: validated.rolloutConfigurationSha256,
      continuationDecisionPointIdentity: validated.continuationDecisionPointIdentity,
      continuationCursor: validated.continuationCursor,
      continuationObservationSha256: validated.continuationObservationSha256
    });
    const featureOutput = WprInference.immutableSnapshot(featureProvider(
      validated.continuationObservation, featureContext
    ));
    if (!isRecord(featureOutput)
        || Object.keys(featureOutput).sort().join('|') !== immutableModel.featureNames.slice().sort().join('|')
        || immutableModel.featureNames.some(name => !Number.isFinite(featureOutput[name]))) {
      const error = new TypeError('R419 continuation feature provider output differs from the exact model schema');
      error.code = 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_SCHEMA_MISMATCH';
      throw error;
    }
    const prediction = predictCandidateContinuationWpr({
      model: immutableModel,
      calibration: immutableCalibration,
      features: featureOutput
    });
    const forecast = Object.freeze({
      schema: 'veyra.wpr.candidate_continuation_forecast.r419.v1',
      evaluatorId,
      ...prediction,
      worldId: validated.sourceWorldIdentity.worldId,
      knownnessSha256: validated.sourceWorldIdentity.knownnessSha256,
      candidateHandle: validated.candidateHandle,
      rootActionSha256: validated.rootActionSha256,
      verifiedRootActionSha256: validated.verifiedRootActionSha256,
      rootDecisionPointIdentity: validated.rootDecisionPointIdentity,
      sourceWorldIdentity: validated.sourceWorldIdentity,
      continuationPolicyIdentity: validated.continuationPolicyIdentity,
      continuationDecisionPointIdentity: validated.continuationDecisionPointIdentity,
      continuationCursor: validated.continuationCursor,
      continuationObservationSha256: validated.continuationObservationSha256,
      syntheticOnly: false,
      liveSubmissionAuthorized: false,
      decisionInfluenceAuthorized: false,
      qualification: 'development_calibration_only_not_qualified'
    });
    return forecast;
  };
}


const R419_R824_FORECAST_MATRIX_SCHEMA =
  'veyra.wpr.r419_r824_candidate_continuation_forecast_matrix.v1';
const R419_R824_FORECAST_ROW_SCHEMA =
  'veyra.wpr.r419_r824_candidate_continuation_forecast_row.v1';
const R824_MECHANICS_RESULT_SCHEMA =
  'veyra.strategic_move.mechanics_actor_state_policy_continuation.r824.v1';

/**
 * Consume the public R824 mechanics matrix and compact candidate-binding
 * receipt. Reconstruct producer fields retained by the matrix, preserve the
 * original receipt objects, and check the reconstruction with R824's validator.
 * Candidate joins always use canonical Engine execution identity.
 */
function evaluateCandidateContinuationForecastMatrix(input = {}) {
  exactKeys(input, ['r824Result', 'modelBundles'], 'candidateContinuationForecastMatrixInput');
  const r824Result = input.r824Result;
  const modelBundles = input.modelBundles;
  const reject = (message, code = 'WPR_R824_CONTINUATION_FORECAST_INPUT_INVALID') => {
    const error = new TypeError(message);
    error.code = code;
    throw error;
  };
  const ownValue = (value, key, label, optional = false) => {
    if (!isRecord(value)) reject(label + ' must be an own-data record');
    let descriptor;
    try { descriptor = Object.getOwnPropertyDescriptor(value, key); }
    catch (_error) { reject(label + '.' + key + ' descriptor could not be inspected'); }
    if (!descriptor) {
      if (optional) return undefined;
      reject(label + '.' + key + ' is missing');
    }
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value') || descriptor.enumerable !== true) {
      reject(label + '.' + key + ' must be an enumerable own data property');
    }
    return descriptor.value;
  };
  const dense = (value, label, maximum = 100000) => {
    if (!Array.isArray(value) || !Number.isSafeInteger(value.length) || value.length > maximum) {
      reject(label + ' must be a bounded dense array');
    }
    const result = new Array(value.length);
    for (let index = 0; index < value.length; index += 1) {
      let descriptor;
      try { descriptor = Object.getOwnPropertyDescriptor(value, String(index)); }
      catch (_error) { reject(label + '[' + index + '] descriptor could not be inspected'); }
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
          || descriptor.enumerable !== true) {
        reject(label + ' must not contain sparse, inherited or accessor-backed entries');
      }
      result[index] = descriptor.value;
    }
    return result;
  };
  const same = (left, right) => sha(left) === sha(right);
  const policyKey = (identity, label) => {
    const id = ownValue(identity, 'id', label);
    const version = ownValue(identity, 'version', label);
    const configSha256 = ownValue(identity, 'configSha256', label);
    if (typeof id !== 'string' || !id.trim()
        || typeof version !== 'string' || !version.trim()
        || typeof configSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(configSha256)) {
      reject(label + ' must be an exact opponent-policy identity',
        'WPR_R824_CONTINUATION_FORECAST_MODEL_BUNDLE_INVALID');
    }
    return JSON.stringify([id, version, configSha256.toLowerCase()]);
  };
  const withheldRow = (context, reasonCode) => ({
    schema: R419_R824_FORECAST_ROW_SCHEMA,
    status: 'withheld',
    reasonCode,
    mechanicsScenarioId: context.mechanicsScenarioId,
    worldId: context.worldId ?? null,
    sourceWorldIdentity: context.sourceWorldIdentity ?? null,
    opponentPolicyIdentity: context.opponentPolicyIdentity ?? null,
    candidateHandle: context.candidateHandle ?? null,
    rootCandidateHandle: context.rootCandidateHandle ?? null,
    executionKey: context.executionKey ?? null,
    executionIdentitySha256: context.executionKey == null ? null : sha(context.executionKey),
    receiptSha256: context.receiptSha256 ?? null,
    continuationDecisionPointIdentity: context.continuationDecisionPointIdentity ?? null,
    continuationCursor: context.continuationCursor ?? null,
    forecast: null,
    decisionInfluenceAuthorized: false,
    liveSubmissionAuthorized: false
  });

  if (!isRecord(r824Result)
      || ownValue(r824Result, 'schema', 'r824Result') !== R824_MECHANICS_RESULT_SCHEMA
      || ownValue(r824Result, 'probabilitiesAssigned', 'r824Result') !== false
      || ownValue(r824Result, 'liveSubmissionAuthorized', 'r824Result') !== false) {
    reject('input must be the maintained probability-free and non-submitting R824 mechanics result');
  }
  const actorId = ownValue(r824Result, 'actorId', 'r824Result');
  if (typeof actorId !== 'string' || !actorId.trim()) reject('R824 result has no controlled actor identity');

  const ranking = ownValue(r824Result, 'ranking', 'r824Result');
  const rankedCandidates = dense(ownValue(ranking, 'rankedCandidates', 'r824Result.ranking'),
    'r824Result.ranking.rankedCandidates');
  const candidateByExecutionKey = new Map();
  for (let index = 0; index < rankedCandidates.length; index += 1) {
    const row = rankedCandidates[index];
    const label = 'r824Result.ranking.rankedCandidates[' + index + ']';
    const handle = ownValue(row, 'candidateHandle', label);
    const executionKey = ownValue(row, 'executionKey', label);
    if (typeof handle !== 'string' || !handle.trim()
        || typeof executionKey !== 'string' || !executionKey
        || candidateByExecutionKey.has(executionKey)) {
      reject('cross-world candidate union must have unique handles and canonical Engine execution identities',
        'WPR_R824_CONTINUATION_FORECAST_CANDIDATE_UNION_INVALID');
    }
    candidateByExecutionKey.set(executionKey, handle);
  }

  const worldEvaluations = dense(ownValue(r824Result, 'worldPolicyEvaluations', 'r824Result'),
    'r824Result.worldPolicyEvaluations');
  const bundleRows = dense(modelBundles, 'modelBundles');
  const bundlesByPolicy = new Map();
  const duplicateBundleKeys = new Set();
  for (let index = 0; index < bundleRows.length; index += 1) {
    const bundle = bundleRows[index];
    const label = 'modelBundles[' + index + ']';
    exactKeys(bundle, ['opponentPolicyIdentity', 'model', 'calibration'], label);
    const opponentPolicyIdentity = ownValue(bundle, 'opponentPolicyIdentity', label);
    const model = ownValue(bundle, 'model', label);
    const calibration = ownValue(bundle, 'calibration', label);
    const key = policyKey(opponentPolicyIdentity, label + '.opponentPolicyIdentity');
    if (bundlesByPolicy.has(key)) duplicateBundleKeys.add(key);
    else bundlesByPolicy.set(key, { opponentPolicyIdentity, model, calibration });
  }

  const Runner = __require('src/strategy/strategic_counterfactual_runner.js');
  const expectedPolicyIdentities = new Map();
  const entries = [];
  let expectedForecastCount = 0;
  let expectedForecastCountKnown = true;
  let allWorldGridsComplete = worldEvaluations.length > 0;
  let commonLineage = null;
  let commonLineageMismatch = false;
  let authenticatedReceiptCount = 0;
  let syntheticReceiptCount = 0;
  let invalidReceiptCount = 0;

  function sourceCellFromReceipt(receipt, label) {
    if (!receipt || R824.isSimulatorCreatedContinuationReceipt(receipt) !== true) {
      const error = new TypeError('matrix receipt is not the original R824 same-process capability');
      error.code = 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED';
      throw error;
    }
    const provenance = receipt.sourceWorldIdentity;
    const rollout = receipt.rolloutConfiguration;
    if (!isRecord(provenance) || !isRecord(rollout)
        || !Number.isSafeInteger(rollout.horizonPlies) || rollout.horizonPlies < 1) {
      const error = new TypeError(label + ' receipt omits producer-bound world or horizon identity');
      error.code = 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH';
      throw error;
    }
    return {
      worldId: provenance.worldId,
      worldStateSha256: provenance.worldStateSha256,
      knownnessSha256: provenance.knownnessSha256,
      evidenceClass: provenance.evidenceClass,
      evidenceRef: provenance.evidenceRef,
      evidenceSha256: provenance.evidenceSha256,
      beliefProviderIdentity: provenance.beliefProviderIdentity,
      decisionCursor: receipt.rootDecisionPointIdentity?.decisionCursor,
      opponentPolicyIdentity: receipt.opponentPolicyIdentity,
      simulatorIdentity: receipt.simulatorIdentity,
      utilityEvaluatorIdentity: receipt.utilityEvaluatorIdentity,
      horizonPlies: rollout.horizonPlies
    };
  }

  function authenticateReceipt(receipt, sourceRow, sourceCell, decisionPoint, expectedActorId) {
    if (!receipt || R824.isSimulatorCreatedContinuationReceipt(receipt) !== true) {
      const error = new TypeError('continuation receipt is not the original R824 same-process capability');
      error.code = 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED';
      throw error;
    }
    const verifiedAction = receipt.rootCandidate?.verifiedRootAction;
    const executionKey = Runner.counterfactualActionExecutionKey(verifiedAction);
    if (executionKey !== receipt.rootCandidate?.executionKey
        || receipt.rootCandidate?.candidateHandle !== sourceRow.candidateHandle
        || receipt.rootDecisionPointIdentity?.actorId !== expectedActorId
        || receipt.rootCandidateSetIdentity?.candidateSetSha256 !== decisionPoint.candidateSetSha256
        || receipt.rootCandidateSetIdentity?.candidateCount !== decisionPoint.candidateCount) {
      const error = new TypeError('receipt root candidate, actor or candidate-set identity differs from its enclosing matrix');
      error.code = 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH';
      throw error;
    }
    if (receipt.sourceWorldIdentity.worldId !== sourceCell.worldId
        || receipt.sourceWorldIdentity.worldStateSha256 !== sourceCell.worldStateSha256
        || receipt.sourceWorldIdentity.knownnessSha256 !== sourceCell.knownnessSha256
        || !same(receipt.opponentPolicyIdentity, sourceCell.opponentPolicyIdentity)
        || !same(receipt.simulatorIdentity, sourceCell.simulatorIdentity)
        || !same(receipt.utilityEvaluatorIdentity, sourceCell.utilityEvaluatorIdentity)) {
      const error = new TypeError('receipt world, policy or simulator identity differs from its matrix cell');
      error.code = 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH';
      throw error;
    }
    const expectedBindings = {
      candidateHandle: sourceRow.candidateHandle,
      rootActionSha256: receipt.rootCandidate.actionSha256,
      verifiedRootActionSha256: Runner.hashJson(verifiedAction),
      rootActionExecutionKey: executionKey,
      rootActionExecutionEventSha256: receipt.rootCandidate.executionEvent?.eventSha256,
      rootCandidateSetIdentity: receipt.rootCandidateSetIdentity,
      sourceWorldIdentity: receipt.sourceWorldIdentity,
      rootDecisionPointIdentity: decisionPoint,
      rootDecisionPointSha256: Runner.hashJson(decisionPoint),
      opponentPolicyIdentity: sourceCell.opponentPolicyIdentity,
      simulatorIdentity: sourceCell.simulatorIdentity,
      rolloutConfiguration: receipt.rolloutConfiguration,
      rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
      utilityEvaluatorIdentity: sourceCell.utilityEvaluatorIdentity
    };
    const validated = R824.validateSimulatorCreatedContinuationReceipt(receipt, expectedBindings);
    if (validated !== receipt) {
      const error = new TypeError('R824 validation did not preserve same-process receipt identity');
      error.code = 'WPR_RUNTIME_CANDIDATE_CONTINUATION_RECEIPT_IDENTITY_INVALID';
      throw error;
    }
    return { receipt: validated, verifiedAction, executionKey };
  }

  for (let worldIndex = 0; worldIndex < worldEvaluations.length; worldIndex += 1) {
    const worldEvaluation = worldEvaluations[worldIndex];
    const label = 'r824Result.worldPolicyEvaluations[' + worldIndex + ']';
    const mechanicsScenarioId = ownValue(worldEvaluation, 'scenarioId', label);
    if (typeof mechanicsScenarioId !== 'string' || !mechanicsScenarioId.trim()) {
      reject(label + ' has no mechanics scenario identity');
    }
    const decisionPointIdentity = ownValue(worldEvaluation, 'decisionPointIdentity', label, true);
    const matrix = ownValue(worldEvaluation, 'matrix', label, true);
    const bindingReceipt = ownValue(worldEvaluation, 'candidateSetBindingReceipt', label, true);
    const entry = {
      mechanicsScenarioId, worldEvaluation, decisionPointIdentity, matrix, bindingReceipt,
      rows: [], expectedForecastCount: null, gridComplete: false,
      validationErrorCode: null, matrixCells: []
    };
    entries.push(entry);

    try {
      if (!isRecord(decisionPointIdentity) || !isRecord(matrix) || !isRecord(bindingReceipt)) {
        const error = new TypeError('R824 world requires its decision point, diagnostics matrix and compact candidate-binding receipt');
        error.code = 'STRATEGIC_R824_MATRIX_OR_BINDING_RECEIPT_MISSING';
        throw error;
      }
      const decisionActorId = ownValue(decisionPointIdentity, 'actorId', label + '.decisionPointIdentity');
      const candidateCount = ownValue(decisionPointIdentity, 'candidateCount',
        label + '.decisionPointIdentity');
      if (decisionActorId !== actorId) {
        const error = new TypeError('R824 decision point belongs to a different controlled actor');
        error.code = 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH';
        throw error;
      }
      const expectedCellCount = ownValue(matrix, 'expectedCellCount', label + '.matrix', true);
      const matrixCells = dense(ownValue(matrix, 'cells', label + '.matrix'), label + '.matrix.cells');
      entry.matrixCells = matrixCells;
      if (Number.isSafeInteger(expectedCellCount) && expectedCellCount >= 0
          && Number.isSafeInteger(candidateCount) && candidateCount > 0) {
        entry.expectedForecastCount = expectedCellCount * candidateCount;
        expectedForecastCount += entry.expectedForecastCount;
      } else expectedForecastCountKnown = false;
      for (const matrixCell of matrixCells) {
        if (isRecord(matrixCell)) {
          const cellPolicyIdentity = ownValue(matrixCell, 'opponentPolicyIdentity',
            label + '.matrixCell', true);
          if (isRecord(cellPolicyIdentity)) {
            const key = policyKey(cellPolicyIdentity, label + '.matrixCell.opponentPolicyIdentity');
            expectedPolicyIdentities.set(key, cellPolicyIdentity);
          }
        }
      }

      const gridComplete = ownValue(matrix, 'gridComplete', label + '.matrix') === true;
      const receiptGridComplete = ownValue(matrix, 'receiptGridComplete', label + '.matrix') === true;
      const completedCellCount = ownValue(matrix, 'completedCellCount', label + '.matrix', true);
      const receiptCoverage = ownValue(matrix, 'continuationReceiptCoverage', label + '.matrix', true);
      const worldStatus = ownValue(worldEvaluation, 'status', label);
      const receiptCoverageComplete = ownValue(receiptCoverage, 'complete', label + '.receiptCoverage', true);
      const expectedReceiptCount = ownValue(receiptCoverage, 'expectedReceiptCount', label + '.receiptCoverage', true);
      const issuedReceiptCount = ownValue(receiptCoverage, 'issuedReceiptCount', label + '.receiptCoverage', true);
      const unavailableReceiptCount = ownValue(receiptCoverage, 'unavailableReceiptCount', label + '.receiptCoverage', true);
      const omittedCellReceiptCount = ownValue(receiptCoverage, 'omittedCellReceiptCount', label + '.receiptCoverage', true);
      const notScheduledReceiptCount = ownValue(receiptCoverage, 'notScheduledReceiptCount', label + '.receiptCoverage', true);
      if (worldStatus !== 'complete' || !gridComplete || !receiptGridComplete
          || !Number.isSafeInteger(expectedCellCount) || expectedCellCount < 1
          || !Number.isSafeInteger(candidateCount) || candidateCount < 1
          || completedCellCount !== expectedCellCount || matrixCells.length !== expectedCellCount
          || !isRecord(receiptCoverage) || receiptCoverageComplete !== true
          || expectedReceiptCount !== expectedCellCount * candidateCount
          || issuedReceiptCount !== expectedCellCount * candidateCount
          || unavailableReceiptCount !== 0 || omittedCellReceiptCount !== 0
          || notScheduledReceiptCount !== 0) {
        const error = new TypeError('R824 diagnostics matrix or receipt coverage is incomplete');
        error.code = 'STRATEGIC_R824_MATRIX_COVERAGE_INCOMPLETE';
        throw error;
      }

      // Rebuild the exact producer evaluation from retained matrix fields.
      // Receipt objects stay the same references; R824 verifies every row/hash.
      const reconstructedCells = [];
      const rootCell = matrixCells[0];
      if (!isRecord(rootCell)) reject(label + ' root matrix cell is malformed',
        'STRATEGIC_R824_MATRIX_COVERAGE_INCOMPLETE');
      const rootRows = dense(ownValue(rootCell, 'candidateOutcomes', label + '.rootMatrixCell'),
        label + '.rootMatrixCell.candidateOutcomes');
      if (rootRows.length !== candidateCount) reject(label + ' root matrix candidate count is incomplete',
        'STRATEGIC_R824_MATRIX_COVERAGE_INCOMPLETE');
      const verifiedRootLegalActions = [];
      for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
        const row = rootRows[candidateIndex];
        const rowLabel = label + '.rootMatrixRow[' + candidateIndex + ']';
        const rowCandidateIndex = ownValue(row, 'candidateIndex', rowLabel);
        const rowCandidateHandle = ownValue(row, 'candidateHandle', rowLabel);
        const receiptAvailable = ownValue(row, 'receiptAvailable', rowLabel);
        const receiptStatus = ownValue(row, 'continuationReceiptStatus', rowLabel);
        const receipt = ownValue(row, 'continuationReceipt', rowLabel);
        if (rowCandidateIndex !== candidateIndex
            || rowCandidateHandle !== 'candidate:' + String(candidateIndex)
            || receiptAvailable !== true || receiptStatus !== 'issued') {
          reject(label + ' root matrix does not preserve ordered same-process candidate receipts',
            'STRATEGIC_R824_CONTINUATION_RECEIPT_COVERAGE_INCOMPLETE');
        }
        const sourceCell = sourceCellFromReceipt(receipt, label + '.rootMatrixReceipt');
        const authenticated = authenticateReceipt(receipt, row,
          sourceCell, decisionPointIdentity, actorId);
        verifiedRootLegalActions.push(authenticated.verifiedAction);
      }

      for (let cellIndex = 0; cellIndex < matrixCells.length; cellIndex += 1) {
        const summaryCell = matrixCells[cellIndex];
        if (!isRecord(summaryCell)
            || ownValue(summaryCell, 'status', label + '.matrixCell[' + cellIndex + ']') !== 'complete') {
          reject(label + ' contains an incomplete matrix cell',
            'STRATEGIC_R824_MATRIX_COVERAGE_INCOMPLETE');
        }
        const summaryRows = dense(ownValue(summaryCell, 'candidateOutcomes',
          label + '.matrixCell[' + cellIndex + ']'),
        label + '.matrixCell[' + cellIndex + '].candidateOutcomes');
        if (summaryRows.length !== candidateCount) {
          reject(label + ' matrix cell candidate count differs from its decision point',
            'STRATEGIC_R824_MATRIX_COVERAGE_INCOMPLETE');
        }
        const sourceCell = sourceCellFromReceipt(summaryRows[0]?.continuationReceipt,
          label + '.matrixCellReceipt');
        const summaryWorldId = ownValue(summaryCell, 'worldId', label + '.matrixCell');
        const summaryWorldStateSha256 = ownValue(summaryCell, 'worldStateSha256', label + '.matrixCell');
        const summaryKnownnessSha256 = ownValue(summaryCell, 'knownnessSha256', label + '.matrixCell');
        const summaryPolicyIdentity = ownValue(summaryCell, 'opponentPolicyIdentity', label + '.matrixCell');
        if (sourceCell.worldId !== summaryWorldId
            || sourceCell.worldStateSha256 !== summaryWorldStateSha256
            || sourceCell.knownnessSha256 !== summaryKnownnessSha256
            || !same(sourceCell.opponentPolicyIdentity, summaryPolicyIdentity)) {
          const error = new TypeError('R824 receipt provenance differs from its public matrix cell');
          error.code = 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH';
          throw error;
        }
        const candidateOutcomes = [];
        for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
          const row = summaryRows[candidateIndex];
          const rowLabel = label + '.matrixCell[' + cellIndex + '].candidateRow[' + candidateIndex + ']';
          const rowCandidateIndex = ownValue(row, 'candidateIndex', rowLabel);
          const rowCandidateHandle = ownValue(row, 'candidateHandle', rowLabel);
          const rowReceiptAvailable = ownValue(row, 'receiptAvailable', rowLabel);
          const rowReceiptStatus = ownValue(row, 'continuationReceiptStatus', rowLabel);
          const rowReceipt = ownValue(row, 'continuationReceipt', rowLabel);
          const rowCompletedPlies = ownValue(row, 'completedPlies', rowLabel);
          const rowUtility = ownValue(row, 'utility', rowLabel);
          if (rowCandidateIndex !== candidateIndex
              || rowCandidateHandle !== 'candidate:' + String(candidateIndex)
              || rowReceiptAvailable !== true || rowReceiptStatus !== 'issued'
              || !Number.isSafeInteger(rowCompletedPlies) || !Number.isFinite(rowUtility)) {
            reject(label + ' compact matrix omits a complete issued candidate receipt row',
              'STRATEGIC_R824_MATRIX_COVERAGE_INCOMPLETE');
          }
          const authenticated = authenticateReceipt(rowReceipt, row,
            sourceCell, decisionPointIdentity, actorId);
          candidateOutcomes.push({
            candidateHandle: rowCandidateHandle,
            utility: rowUtility,
            complete: true,
            completedPlies: rowCompletedPlies,
            terminal: true,
            finalStateSha256: authenticated.receipt.terminalStateSha256,
            trajectorySha256: authenticated.receipt.trajectorySha256,
            terminalOutcome: authenticated.receipt.terminalOutcome,
            continuationReceipt: authenticated.receipt,
            continuationReceiptStatus: 'issued',
            continuationReceiptUnavailableReason: null
          });
        }
        reconstructedCells.push({
          worldId: sourceCell.worldId,
          worldStateSha256: sourceCell.worldStateSha256,
          knownnessSha256: sourceCell.knownnessSha256,
          evidenceClass: sourceCell.evidenceClass,
          evidenceRef: sourceCell.evidenceRef,
          evidenceSha256: sourceCell.evidenceSha256,
          beliefProviderIdentity: sourceCell.beliefProviderIdentity,
          decisionCursor: sourceCell.decisionCursor,
          opponentPolicyIdentity: sourceCell.opponentPolicyIdentity,
          simulatorIdentity: sourceCell.simulatorIdentity,
          utilityEvaluatorIdentity: sourceCell.utilityEvaluatorIdentity,
          horizonPlies: sourceCell.horizonPlies,
          candidateOutcomes
        });
      }

      const inventoryCoverage = ownValue(matrix, 'worldInventoryCoverage', label + '.matrix');
      const inventoryComplete = ownValue(inventoryCoverage, 'complete',
        label + '.matrix.worldInventoryCoverage');
      const inventoryScope = ownValue(inventoryCoverage, 'scope',
        label + '.matrix.worldInventoryCoverage', true);
      if (!isRecord(inventoryCoverage) || typeof inventoryComplete !== 'boolean') {
        reject(label + ' has no explicit world-inventory completeness projection',
          'STRATEGIC_R824_WORLD_INVENTORY_INVALID');
      }
      const worldInventory = inventoryComplete
        ? {
          complete: true,
          completenessEvidenceRef: ownValue(inventoryCoverage, 'completenessEvidenceRef',
            label + '.matrix.worldInventoryCoverage'),
          completenessEvidenceSha256: ownValue(inventoryCoverage, 'completenessEvidenceSha256',
            label + '.matrix.worldInventoryCoverage')
        }
        : { complete: false };
      entry.worldInventoryComplete = inventoryComplete;
      entry.worldInventoryScope = inventoryScope ?? null;
      const reconstructedEvaluation = {
        schema: R824.EVALUATION_SCHEMA,
        decisionPoint: decisionPointIdentity,
        worldInventory,
        coverage: {
          expectedCellCount,
          completedCellCount,
          missingCellKeys: [],
          gridComplete: true
        },
        continuationReceiptCoverage: receiptCoverage,
        worldCells: reconstructedCells
      };
      R824.validateCandidateSetBindingEnvelope({
        schema: bindingReceipt.schema,
        output: { evaluation: reconstructedEvaluation },
        receipt: bindingReceipt
      }, { verifiedRootLegalActions, decisionPointIdentity });

      for (let cellIndex = 0; cellIndex < matrixCells.length; cellIndex += 1) {
        const summaryRows = dense(matrixCells[cellIndex].candidateOutcomes,
          label + '.matrixCell[' + cellIndex + '].candidateOutcomes');
        const sourceCell = reconstructedCells[cellIndex];
        for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
          const matrixRow = summaryRows[candidateIndex];
          const sourceRow = sourceCell.candidateOutcomes[candidateIndex];
          if (matrixRow.continuationReceipt !== sourceRow.continuationReceipt) {
            reject('reconstruction did not preserve original receipt identity',
              'R824_CANDIDATE_SET_BINDING_MISMATCH');
          }
          const authenticated = authenticateReceipt(sourceRow.continuationReceipt,
            sourceRow, sourceCell, decisionPointIdentity, actorId);
          const receipt = authenticated.receipt;
          const executionKey = authenticated.executionKey;
          const candidateHandle = candidateByExecutionKey.get(executionKey) || null;
          const lineage = {
            continuationPolicyIdentity: receipt.rolloutConfiguration?.continuationPolicyIdentity ?? null,
            simulatorIdentity: receipt.simulatorIdentity,
            rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
            utilityEvaluatorIdentity: receipt.utilityEvaluatorIdentity
          };
          if (commonLineage === null) commonLineage = lineage;
          else if (!same(commonLineage, lineage)) commonLineageMismatch = true;
          entry.rows.push({
            sourceCell, sourceRow, receipt, executionKey, candidateHandle,
            policyIdentity: sourceCell.opponentPolicyIdentity,
            reasonCode: candidateHandle ? null : 'candidate_execution_identity_not_in_cross_world_union'
          });
          authenticatedReceiptCount += 1;
          if (receipt.syntheticOnly === true) syntheticReceiptCount += 1;
        }
      }
      entry.gridComplete = true;
    } catch (error) {
      entry.validationErrorCode = error?.code || 'STRATEGIC_R824_MATRIX_VALIDATION_FAILED';
      if (/RECEIPT|BINDING/.test(entry.validationErrorCode)) invalidReceiptCount += 1;
    }
    if (!entry.gridComplete) allWorldGridsComplete = false;
  }

  const expectedPolicyKeys = [...expectedPolicyIdentities.keys()].sort();
  const providedPolicyKeys = [...bundlesByPolicy.keys()].sort();
  const missingPolicyKeys = expectedPolicyKeys.filter(key => !bundlesByPolicy.has(key));
  const unexpectedPolicyKeys = providedPolicyKeys.filter(key => !expectedPolicyIdentities.has(key));
  const duplicatePolicyKeys = [...duplicateBundleKeys].sort();
  const bundleCoverageComplete = expectedPolicyKeys.length > 0
    && missingPolicyKeys.length === 0 && unexpectedPolicyKeys.length === 0
    && duplicatePolicyKeys.length === 0 && providedPolicyKeys.length === expectedPolicyKeys.length;
  const modelBundleCoverage = {
    complete: bundleCoverageComplete,
    expectedPolicyCount: expectedPolicyKeys.length,
    providedPolicyCount: bundleRows.length,
    missingOpponentPolicyIdentities: missingPolicyKeys.map(key => expectedPolicyIdentities.get(key)),
    unexpectedOpponentPolicyIdentities: unexpectedPolicyKeys.map(key =>
      bundlesByPolicy.get(key)?.opponentPolicyIdentity ?? null),
    duplicateOpponentPolicyIdentities: duplicatePolicyKeys.map(key =>
      bundlesByPolicy.get(key)?.opponentPolicyIdentity ?? null)
  };

  const evaluatorsByPolicy = new Map();
  if (bundleCoverageComplete) {
    const registeredProvider = SelfPlay.resolveRegisteredCandidateContinuationFeatureProvider();
    const providerIdentity = CandidateContinuationFeatures.createCandidateContinuationFeatureProviderIdentity({
      sourceSha256: registeredProvider?.sourceSha256
    });
    const providerIdentitySha256 = sha(providerIdentity);
    for (const key of expectedPolicyKeys) {
      const bundle = bundlesByPolicy.get(key);
      const modelPolicyIdentity = ownValue(bundle.model, 'opponentPolicyIdentity', 'modelBundle.model');
      if (!same(bundle.opponentPolicyIdentity, modelPolicyIdentity)) {
        reject('model bundle identity differs from its exact model opponent-policy identity',
          'WPR_R824_CONTINUATION_FORECAST_MODEL_BUNDLE_MISMATCH');
      }
      evaluatorsByPolicy.set(key, createCandidateContinuationWprEvaluator({
        model: bundle.model,
        calibration: bundle.calibration,
        featureProvider: CandidateContinuationFeatures.buildCandidateContinuationFeatures,
        featureProviderIdentity: providerIdentity,
        featureProviderIdentitySha256: providerIdentitySha256
      }));
    }
  }

  const candidateForecasts = [];
  const rangeBuckets = new Map();
  let completedForecastCount = 0;
  let unrepresentedWithheldForecastCount = 0;
  for (const entry of entries) {
    for (const row of entry.rows) {
      const key = policyKey(row.policyIdentity, 'forecast row opponentPolicyIdentity');
      const receipt = row.receipt;
      const context = {
        mechanicsScenarioId: entry.mechanicsScenarioId,
        worldId: row.sourceCell.worldId,
        sourceWorldIdentity: receipt.sourceWorldIdentity,
        opponentPolicyIdentity: row.policyIdentity,
        candidateHandle: row.candidateHandle,
        rootCandidateHandle: row.sourceRow.candidateHandle,
        executionKey: row.executionKey,
        receiptSha256: receipt.receiptSha256,
        continuationDecisionPointIdentity: receipt.continuation.decisionPointIdentity,
        continuationCursor: receipt.continuation.cursor
      };
      let reasonCode = row.reasonCode;
      if (!reasonCode && entry.validationErrorCode) reasonCode = entry.validationErrorCode;
      if (!reasonCode && !entry.gridComplete) reasonCode = 'r824_declared_world_policy_grid_incomplete';
      if (!reasonCode && commonLineageMismatch) reasonCode = 'r824_receipt_lineage_mismatch';
      if (!reasonCode && receipt.syntheticOnly !== false) reasonCode = 'synthetic_evidence_ineligible';
      if (!reasonCode && !bundleCoverageComplete) reasonCode = 'opponent_policy_model_bundle_coverage_incomplete';
      if (reasonCode) {
        candidateForecasts.push(withheldRow(context, reasonCode));
        continue;
      }
      const evaluator = evaluatorsByPolicy.get(key);
      if (!evaluator) {
        candidateForecasts.push(withheldRow(context, 'opponent_policy_model_bundle_unavailable'));
        continue;
      }
      try {
        const expectedBindings = {
          candidateHandle: row.sourceRow.candidateHandle,
          rootActionSha256: receipt.rootCandidate.actionSha256,
          verifiedRootActionSha256: Runner.hashJson(receipt.rootCandidate.verifiedRootAction),
          rootActionExecutionKey: row.executionKey,
          rootActionExecutionEventSha256: receipt.rootCandidate.executionEvent?.eventSha256,
          rootCandidateSetIdentity: receipt.rootCandidateSetIdentity,
          sourceWorldId: row.sourceCell.worldId,
          sourceWorldStateSha256: row.sourceCell.worldStateSha256,
          knownnessSha256: row.sourceCell.knownnessSha256,
          rootDecisionPointIdentity: entry.decisionPointIdentity,
          rootDecisionPointSha256: Runner.hashJson(entry.decisionPointIdentity),
          opponentPolicyIdentity: row.policyIdentity,
          simulatorIdentity: receipt.simulatorIdentity,
          rolloutConfiguration: receipt.rolloutConfiguration,
          rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
          utilityEvaluatorIdentity: receipt.utilityEvaluatorIdentity,
          trajectorySha256: receipt.trajectorySha256,
          trajectoryEventCount: receipt.trajectoryEventCount,
          terminalStateSha256: receipt.terminalStateSha256,
          terminalOutcome: receipt.terminalOutcome,
          continuationDecisionPointIdentity: receipt.continuation.decisionPointIdentity,
          continuationCursor: receipt.continuation.cursor,
          continuationStateSha256: receipt.continuation.stateSha256,
          continuationObservationSha256: receipt.continuation.observationSha256,
          continuationObservation: receipt.continuation.observation,
          continuationLegalCandidateSetSha256: receipt.continuation.legalCandidateSetSha256,
          continuationLegalCandidateCount: receipt.continuation.legalCandidateCount,
          continuationPrefixEventCount: receipt.continuation.prefixEventCount,
          continuationPrefixSha256: receipt.continuation.prefixSha256,
          featureCutoff: 'pre_action_exclusive',
          postDecisionOutcomeIncluded: false
        };
        const forecast = evaluator({ receipt, expectedBindings });
        candidateForecasts.push({
          schema: R419_R824_FORECAST_ROW_SCHEMA,
          status: 'forecasted',
          mechanicsScenarioId: entry.mechanicsScenarioId,
          worldId: receipt.sourceWorldIdentity.worldId,
          sourceWorldIdentity: receipt.sourceWorldIdentity,
          knownnessSha256: receipt.sourceWorldIdentity.knownnessSha256,
          opponentPolicyIdentity: row.policyIdentity,
          candidateHandle: row.candidateHandle,
          rootCandidateHandle: row.sourceRow.candidateHandle,
          executionKey: row.executionKey,
          executionIdentitySha256: sha(row.executionKey),
          receiptSha256: receipt.receiptSha256,
          continuationDecisionPointIdentity: receipt.continuation.decisionPointIdentity,
          continuationCursor: receipt.continuation.cursor,
          forecast,
          decisionInfluenceAuthorized: false,
          liveSubmissionAuthorized: false
        });
        completedForecastCount += 1;
        const rangeKey = JSON.stringify([entry.mechanicsScenarioId, row.executionKey, key]);
        let bucket = rangeBuckets.get(rangeKey);
        if (!bucket) {
          bucket = {
            mechanicsScenarioId: entry.mechanicsScenarioId,
            candidateHandle: row.candidateHandle,
            executionKey: row.executionKey,
            opponentPolicyIdentity: row.policyIdentity,
            probabilities: []
          };
          rangeBuckets.set(rangeKey, bucket);
        }
        bucket.probabilities.push(forecast.probability);
      } catch (error) {
        candidateForecasts.push(withheldRow(context,
          error?.code || 'candidate_continuation_forecast_rejected'));
      }
    }
    if (entry.expectedForecastCount !== null
        && entry.rows.length < entry.expectedForecastCount) {
      unrepresentedWithheldForecastCount += entry.expectedForecastCount - entry.rows.length;
    }
  }

  const policyRanges = [];
  for (const bucket of rangeBuckets.values()) {
    policyRanges.push({
      mechanicsScenarioId: bucket.mechanicsScenarioId,
      candidateHandle: bucket.candidateHandle,
      executionKey: bucket.executionKey,
      opponentPolicyIdentity: bucket.opponentPolicyIdentity,
      forecastCount: bucket.probabilities.length,
      probabilityMin: Math.min(...bucket.probabilities),
      probabilityMax: Math.max(...bucket.probabilities),
      rangeType: 'individual_calibrated_forecast_min_max_across_declared_source_worlds_only'
    });
  }
  const expectedCount = expectedForecastCountKnown ? expectedForecastCount : null;
  const withheldForecastCount = expectedCount === null ? null
    : Math.max(0, expectedCount - completedForecastCount);
  const onlySynthetic = authenticatedReceiptCount > 0
    && syntheticReceiptCount === authenticatedReceiptCount;
  const status = completedForecastCount > 0
    ? (withheldForecastCount === 0 ? 'complete' : 'partial')
    : onlySynthetic ? 'withheld_synthetic_evidence_only'
      : !allWorldGridsComplete ? 'withheld_incomplete_r824_grid'
        : !bundleCoverageComplete ? 'withheld_model_bundle_coverage_mismatch'
          : commonLineageMismatch ? 'withheld_r824_receipt_lineage_mismatch'
            : 'withheld_no_eligible_forecasts';

  return {
    schema: R419_R824_FORECAST_MATRIX_SCHEMA,
    status,
    actorId,
    mechanicsWorldCount: entries.length,
    expectedForecastCount: expectedCount,
    completedForecastCount,
    withheldForecastCount,
    unrepresentedWithheldForecastCount,
    authenticatedReceiptCount,
    syntheticReceiptCount,
    invalidReceiptCount,
    modelBundleCoverage,
    worldInventoryComplete: entries.length > 0 && entries.every(entry =>
      entry.worldInventoryComplete === true),
    coverageScope: 'declared_r824_world_policy_grid',
    worldCoverage: entries.map(entry => ({
      mechanicsScenarioId: entry.mechanicsScenarioId,
      status: entry.gridComplete ? 'complete_declared_grid' : 'withheld',
      worldInventoryComplete: entry.worldInventoryComplete === true,
      worldInventoryScope: entry.worldInventoryScope ?? null,
      validationErrorCode: entry.validationErrorCode,
      expectedCellCount: entry.matrix?.expectedCellCount ?? null,
      observedCellCount: entry.matrixCells.length,
      expectedCandidateCount: entry.decisionPointIdentity?.candidateCount ?? null,
      gridComplete: entry.gridComplete
    })),
    candidateForecasts,
    policyRanges,
    individualForecastProbabilitiesComputed: completedForecastCount > 0,
    averageProbabilitiesComputed: false,
    probabilitiesAssignedToCandidateRanking: false,
    candidateRankingChanged: false,
    decisionInfluenceAuthorized: false,
    liveSubmissionAuthorized: false,
    qualification: 'individual calibrated R419 continuation forecasts from exact R824 simulator receipts only; development calibration, not qualified, no ranking influence and no live-action authority'
  };
}

module.exports = Object.freeze({
  MODEL_SCHEMA,
  MODEL_TARGET,
  MODEL_SELECTION_SCHEMA,
  CANDIDATE_CONTINUATION_CALIBRATION_SCHEMA,
  CANDIDATE_CONTINUATION_CALIBRATION_METHOD,
  fitWeightedBinaryLogistic,
  projectCandidateContinuationVector,
  selectCandidateContinuationTrainer,
  validateCandidateContinuationModelSelection,
  validateSelectedCandidateCoefficients,
  DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA,
  DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM,
  DOMAIN_PAIRWISE_INTERACTION_PROJECTION,
  DOMAIN_PAIRWISE_INTERACTION_PAIRS,
  DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA_V1,
  DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1,
  DOMAIN_PAIRWISE_INTERACTION_PAIRS_V1,
  DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA_V2,
  DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2,
  DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2,
  LEGACY_MODEL_SELECTION_POLICY_VERSION,
  LEGACY_MODEL_SELECTION_CANDIDATES,
  MODEL_SELECTION_CANDIDATES,
  MODEL_SELECTION_POLICY_SCHEMA,
  MODEL_SELECTION_POLICY_ID,
  MODEL_SELECTION_POLICY_VERSION,
  MODEL_SELECTION_METRIC,
  MODEL_SELECTION_TIE_BREAK,
  MODEL_SELECTION_CLUSTER_UNCERTAINTY_METHOD,
  MODEL_SELECTION_PAIRED_CLUSTER_COMPARISON_METHOD,
  MODEL_SELECTION_CLUSTER_COMPARISON_TOLERANCE,
  modelSelectionCandidateSet,
  modelSelectionPolicyIdentity,
  minimumModelFamilyRows,
  activeModelSelectionCandidates,
  fitCandidateContinuationWprModel,
  validateCandidateContinuationWprModel,
  fitSourceMatchWeightedPlatt,
  applyCandidateContinuationWprCalibration,
  fitCandidateContinuationWprCalibration,
  validateCandidateContinuationWprCalibration,
  validateCandidateContinuationRuntimeReceipt,
  predictCandidateContinuationWpr,
  createCandidateContinuationWprEvaluator,
  R419_R824_FORECAST_MATRIX_SCHEMA,
  evaluateCandidateContinuationForecastMatrix
});
