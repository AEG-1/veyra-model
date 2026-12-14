'use strict';

const Learning = __require('training/pipeline/engine_selfplay_learning.js');
const R419 = __require('training/wpr/engine_selfplay_wpr_population.js');
const EngineSimulatorIdentity = __require('src/strategy/engine_simulator_identity.js');

const MODEL_SCHEMA = 'veyra.wpr.candidate_continuation_model.r419.v2';
const MODEL_TARGET = 'policy_side_win_conditional_on_non_draw_at_candidate_continuation';
const DRAW_TREATMENT = 'excluded_from_binary_fit_and_binary_metrics';
const LABEL_SOURCE = 'r824_authenticated_terminal_state_outcome';
const MINIMUM_DECISIVE_ROWS = 20;
const MINIMUM_DECISIVE_MATCH_CLUSTERS = 5;
const MINIMUM_MODEL_SELECTION_ROWS = 20;
const MINIMUM_MODEL_SELECTION_CLUSTERS = 5;
const MODEL_SELECTION_SCHEMA = 'veyra.wpr.candidate_continuation_model_selection.r419.v2';
const MODEL_SELECTION_POLICY_SCHEMA = 'veyra.wpr.candidate_continuation_model_selection_policy.r419.v2';
const MODEL_SELECTION_POLICY_ID = 'r419-continuation-wpr-model-family-and-sequence-ablation-grid';
const MODEL_SELECTION_POLICY_VERSION = '2.0.0';
const MODEL_SELECTION_METRIC = 'equal_source_match_cluster_weighted_binary_log_loss';
const MODEL_SELECTION_TIE_BREAK = 'lowest_log_loss_then_candidate_id_lexicographic';
const MINIMUM_FAMILY_ROWS_PER_PARAMETER = 3;
const MODEL_SELECTION_CANDIDATES = Object.freeze([
  Object.freeze({ id: 'cluster-prevalence-baseline', modelFamily: 'constant_logistic', featureTransform: 'constant_only_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0 }) }),
  Object.freeze({ id: 'state-only-logistic-l2-default', modelFamily: 'linear_logistic', featureTransform: 'state_only_ablation_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0.01 }) }),
  Object.freeze({ id: 'sequence-only-logistic-l2-default', modelFamily: 'linear_logistic', featureTransform: 'sequence_only_ablation_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0.01 }) }),
  Object.freeze({ id: 'sequence-logistic-l2-default', modelFamily: 'linear_logistic', featureTransform: 'identity_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0.01 }) }),
  Object.freeze({ id: 'sequence-logistic-l2-strong', modelFamily: 'linear_logistic', featureTransform: 'identity_v1', trainerOptions: Object.freeze({ epochs: 1200, learningRate: 0.05, lambda: 0.1 }) }),
  Object.freeze({ id: 'sequence-quadratic-logistic-l2-default', modelFamily: 'quadratic_logistic', featureTransform: 'identity_plus_elementwise_squares_v1', trainerOptions: Object.freeze({ epochs: 1400, learningRate: 0.025, lambda: 0.1 }) }),
  Object.freeze({ id: 'sequence-quadratic-logistic-l2-strong', modelFamily: 'quadratic_logistic', featureTransform: 'identity_plus_elementwise_squares_v1', trainerOptions: Object.freeze({ epochs: 1400, learningRate: 0.025, lambda: 0.5 }) })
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


function minimumModelFamilyRows(featureCount) {
  if (!Number.isSafeInteger(featureCount) || featureCount < 1) {
    fail('continuation feature count is invalid for model-family support',
      'WPR_CONTINUATION_MODEL_SELECTION_FEATURES_INVALID');
  }
  // The quadratic family doubles the input basis. Require at least three
  // decisive observations per fitted coefficient before comparing it.
  return Math.max(MINIMUM_MODEL_SELECTION_ROWS, 3 * (featureCount * 2 + 1));
}

function isPublicSequenceFeature(name) {
  return name.startsWith('recent_') || name.startsWith('last_action_') || name.startsWith('sequence_lag_')
    || name === 'self_hp_x_incoming_damage_pressure'
    || name === 'opponent_hp_x_outgoing_damage_pressure'
    || name === 'self_stun_x_incoming_damage_pressure'
    || name === 'self_resource_x_incoming_damage_pressure';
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
  if (featureTransform === 'identity_plus_elementwise_squares_v1') {
    const expanded = vector.concat(vector.map(value => value * value));
    if (expanded.some(value => !Number.isFinite(value))) {
      fail('quadratic continuation feature projection overflowed',
        'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW');
    }
    return expanded;
  }
  fail('continuation model feature transform is unsupported',
    'WPR_CONTINUATION_MODEL_FEATURE_TRANSFORM_INVALID');
}

function validateModelFamilyTransform(modelFamily, featureTransform, label) {
  const valid = (modelFamily === 'constant_logistic' && featureTransform === 'constant_only_v1')
    || (modelFamily === 'linear_logistic'
      && ['identity_v1', 'state_only_ablation_v1', 'sequence_only_ablation_v1'].includes(featureTransform))
    || (modelFamily === 'quadratic_logistic'
      && featureTransform === 'identity_plus_elementwise_squares_v1');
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

function modelSelectionPolicyIdentity(candidateSet = modelSelectionCandidateSet()) {
  const policyCore = {
    schema: MODEL_SELECTION_POLICY_SCHEMA,
    id: MODEL_SELECTION_POLICY_ID,
    version: MODEL_SELECTION_POLICY_VERSION,
    metric: MODEL_SELECTION_METRIC,
    tieBreak: MODEL_SELECTION_TIE_BREAK,
    candidateSet,
    weighting: 'equal_total_weight_per_source_match_cluster',
    drawTreatment: DRAW_TREATMENT,
    minimumDecisiveRows: MINIMUM_MODEL_SELECTION_ROWS,
    minimumDecisiveMatchClusters: MINIMUM_MODEL_SELECTION_CLUSTERS,
    minimumQuadraticRowsPerParameter: MINIMUM_FAMILY_ROWS_PER_PARAMETER
  };
  return Object.freeze({
    id: MODEL_SELECTION_POLICY_ID,
    version: MODEL_SELECTION_POLICY_VERSION,
    configSha256: sha(policyCore)
  });
}

/**
 * Score the frozen candidate shortlist using only the separately assigned
 * model-selection clusters. Each source match contributes equal total weight;
 * draws remain in the selection-row provenance digest but are excluded from
 * binary log-loss. This helper never admits receipts or enables scoring.
 */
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
  const clusterCounts = new Map();
  const allClusters = [...new Set(normalizedRows.map(row => row.sourceMatchClusterId))].sort();
  const decisiveClusters = [...new Set(decisiveRows.map(row => row.sourceMatchClusterId))].sort();
  for (const row of decisiveRows) {
    clusterCounts.set(row.sourceMatchClusterId, (clusterCounts.get(row.sourceMatchClusterId) || 0) + 1);
  }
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
  const weights = decisiveRows.map(row => 1 / clusterCounts.get(row.sourceMatchClusterId));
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
        && decisiveRows.length < minimumModelFamilyRows(featureNames.length)) {
      fail('quadratic model selection lacks the minimum decisive rows per fitted parameter',
        'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT');
    }
    let totalLogLoss = 0;
    let totalWeight = 0;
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
      const weight = weights[rowIndex];
      totalLogLoss -= weight * (labels[rowIndex] * Math.log(probability)
        + (1 - labels[rowIndex]) * Math.log(1 - probability));
      totalWeight += weight;
    }
    const weightedLogLoss = totalLogLoss / totalWeight;
    if (!Number.isFinite(weightedLogLoss) || weightedLogLoss < 0) {
      fail(label + ' produced invalid weighted model-selection log loss',
        'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID');
    }
    return Object.freeze({
      candidateId: fit.candidateId,
      modelFamily: family.modelFamily,
      featureTransform: family.featureTransform,
      trainerOptions: options,
      weightedLogLoss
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
    selectedCandidateId: selected.candidateId,
    selectedModelFamily: selected.modelFamily,
    selectedFeatureTransform: selected.featureTransform,
    selectedTrainerOptions: selected.trainerOptions,
    selectedLogLoss: selected.weightedLogLoss
  });
}

function validateCandidateContinuationModelSelection(
  selection, split, trainerOptions, modelFamily, featureTransform,
  trainingDecisiveRowCount, featureNames
) {
  exactKeys(selection, [
    'schema', 'policyIdentity', 'metric', 'candidateSet', 'candidateSetSha256',
    'partition', 'rowsSha256', 'decisiveRowsSha256', 'rowCount', 'decisiveRowCount',
    'drawExcludedRowCount', 'sourceMatchClusterCount', 'sourceMatchClusterIds',
    'decisiveSourceMatchClusterCount', 'decisiveSourceMatchClusterIds',
    'outcomeCounts', 'candidateScores', 'selectedCandidateId', 'selectedModelFamily',
    'selectedFeatureTransform', 'selectedTrainerOptions', 'selectedLogLoss',
    'selectedCoefficientsSha256', 'tieBreak'
  ], 'candidateContinuationModelSelection');
  const quadraticEligible = trainingDecisiveRowCount >= minimumModelFamilyRows(featureNames.length)
    && selection.decisiveRowCount >= minimumModelFamilyRows(featureNames.length)
    && selection.decisiveSourceMatchClusterCount >= MINIMUM_MODEL_SELECTION_CLUSTERS;
  const expectedCandidates = MODEL_SELECTION_CANDIDATES.filter(candidate =>
    candidate.modelFamily !== 'quadratic_logistic' || quadraticEligible
  );
  const expectedCandidateSet = modelSelectionCandidateSet(expectedCandidates);
  const expectedPolicyIdentity = modelSelectionPolicyIdentity(expectedCandidateSet);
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
    exactKeys(score, ['candidateId', 'modelFamily', 'featureTransform', 'weightedLogLoss'],
      'modelSelection.candidateScore');
    if (!Number.isFinite(score.weightedLogLoss) || score.weightedLogLoss < 0) {
      fail('candidate-continuation model-selection score is invalid',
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
  if (model.schema !== MODEL_SCHEMA || model.version !== 2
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
    model.featureTransform, model.trainingDecisiveRowCount, model.featureNames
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
    && left.configSha256 === right.configSha256;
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
 * training partition. The R824 rows must retain same-process receipt identity;
 * synthetic fixtures are rejected by the population partitioner. Draws are
 * counted but excluded from this binary target. Each source match receives
 * equal total fit weight so matches with more candidate/world branches do not
 * dominate simply by row count.
 *
 * The result is a fitted development model only. It cannot score until a
 * separately versioned calibration artifact is implemented and bound.
 */
function fitCandidateContinuationWprModel({
  rows,
  populationContract,
  splitManifest
} = {}) {
  const partition = R419.partitionCandidateContinuationTrainingRows({
    rows, populationContract, splitManifest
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
  const quadraticEligible = decisiveRows.length >= minimumModelFamilyRows(featureNames.length)
    && selectionDecisiveRows.length >= minimumModelFamilyRows(featureNames.length)
    && trainingDecisiveClusterCount >= MINIMUM_DECISIVE_MATCH_CLUSTERS
    && selectionDecisiveClusterCount >= MINIMUM_MODEL_SELECTION_CLUSTERS;
  const activeCandidates = MODEL_SELECTION_CANDIDATES.filter(candidate =>
    candidate.modelFamily !== 'quadratic_logistic' || quadraticEligible
  );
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
    candidateScores: selection.candidateScores.map(score => ({
      candidateId: score.candidateId,
      modelFamily: score.modelFamily,
      featureTransform: score.featureTransform,
      weightedLogLoss: score.weightedLogLoss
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
    version: 2,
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

module.exports = Object.freeze({
  MODEL_SCHEMA,
  MODEL_TARGET,
  fitWeightedBinaryLogistic,
  projectCandidateContinuationVector,
  selectCandidateContinuationTrainer,
  validateSelectedCandidateCoefficients,
  fitCandidateContinuationWprModel,
  validateCandidateContinuationWprModel
});
