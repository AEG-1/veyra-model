'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

// Engine source modules use the bundler's module-ID resolver. Provide the same
// repository-root mapping in this standalone Node contract test so the exact
// maintained sources can be exercised without requiring a generated bundle.
if (typeof global.__nativeRequire !== 'function') {
  global.__nativeRequire = require;
}
if (typeof global.nativeRequire !== 'function') {
  global.nativeRequire = require;
}
if (typeof global.__require !== 'function') {
  const repositoryRoot = path.resolve(__dirname, '..');
  global.__require = moduleId => {
    if (typeof moduleId !== 'string' || !moduleId.trim()
        || path.isAbsolute(moduleId) || moduleId.split(/[\\/]/).includes('..')) {
      throw new TypeError('Engine module IDs must be repository-relative paths');
    }
    return require(path.join(repositoryRoot, moduleId));
  };
}
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const ContinuationModel = require('../training/wpr/candidate_continuation_wpr_model.js');
const ContinuationFeatures = require('../training/wpr/candidate_continuation_feature_provider.js');

const featureNames = ['signal'];

const projectionNames = [
  'self_hp_fraction', 'recent_action_count_norm', 'last_action_damage_known',
  'self_hp_x_incoming_damage_pressure', 'sequence_lag_1_actor_is_opponent'
];
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, 0.25, 1, 0.1, 1], projectionNames, 'identity_v1'
), [0.5, 0.25, 1, 0.1, 1]);
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, 0.25, 1, 0.1, 1], projectionNames, 'state_only_ablation_v1'
), [0.5, 0, 0, 0, 0],
'state-only ablation removes aggregate and explicit ordered action-lag inputs');
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, 0.25, 1, 0.1, 1], projectionNames, 'sequence_only_ablation_v1'
), [0, 0.25, 1, 0.1, 1],
'sequence-only ablation retains aggregate and explicit ordered action-lag inputs');
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, -0.25], ['self_hp_fraction', 'recent_incoming_damage_momentum_norm'],
  'identity_plus_elementwise_squares_v1'
), [0.5, -0.25, 0.25, 0.0625],
'quadratic family appends a deterministic elementwise-square basis');
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, -0.25], ['self_hp_fraction', 'recent_incoming_damage_momentum_norm'],
  'constant_only_v1'
), [0], 'constant baseline ignores features and retains only the fitted intercept');
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  [1], ['signal'], 'unversioned_transform'
), error => error.code === 'WPR_CONTINUATION_MODEL_FEATURE_TRANSFORM_INVALID');

 // Exercise both ablations against the complete maintained provider schema,
 // not a hand-picked vector that can omit newly added ordered event lags.
const providerFeatureNames = ContinuationFeatures.FEATURE_NAMES.slice();
const expectedLagFeatureNames = Array.from(
  { length: ContinuationFeatures.SEQUENCE_ACTION_STEPS },
  (_, stepIndex) => ContinuationFeatures.SEQUENCE_ACTION_FEATURES.map(name =>
    'sequence_lag_' + (stepIndex + 1) + '_' + name
  )
).flat();
assert.equal(new Set(expectedLagFeatureNames).size, expectedLagFeatureNames.length);
assert.ok(expectedLagFeatureNames.every(name => providerFeatureNames.includes(name)),
  'every declared action lag must be present in the maintained public feature schema');
const sequenceInteractionNames = new Set([
  'self_hp_x_incoming_damage_pressure',
  'opponent_hp_x_outgoing_damage_pressure',
  'self_stun_x_incoming_damage_pressure',
  'self_resource_x_incoming_damage_pressure'
]);
const publicSequenceFeatureNames = new Set(providerFeatureNames.filter(name =>
  name.startsWith('recent_')
    || name.startsWith('last_action_')
    || name.startsWith('sequence_lag_')
    || sequenceInteractionNames.has(name)
));
const fullSchemaProbe = providerFeatureNames.map((name, index) =>
  (index + 1) / (providerFeatureNames.length + 1)
);
const fullStateOnly = ContinuationModel.projectCandidateContinuationVector(
  fullSchemaProbe, providerFeatureNames, 'state_only_ablation_v1'
);
const fullSequenceOnly = ContinuationModel.projectCandidateContinuationVector(
  fullSchemaProbe, providerFeatureNames, 'sequence_only_ablation_v1'
);
assert.deepEqual(fullStateOnly, fullSchemaProbe.map((value, index) =>
  publicSequenceFeatureNames.has(providerFeatureNames[index]) ? 0 : value
), 'state-only ablation must remove every aggregate, last-action, interaction and ordered-lag feature');
assert.deepEqual(fullSequenceOnly, fullSchemaProbe.map((value, index) =>
  publicSequenceFeatureNames.has(providerFeatureNames[index]) ? value : 0
), 'sequence-only ablation must retain every aggregate, last-action, interaction and ordered-lag feature');

const rows = [];
const clusterIds = Array.from({ length: 6 }, (_, index) =>
  (index + 1).toString(16).repeat(64)
);
let rowIndex = 0;
function addRow(clusterIndex, terminalOutcome) {
  const identity = { clusterIndex, rowIndex, terminalOutcome };
  rows.push({
    receiptSha256: Learning.digest(identity),
    sourceMatchClusterId: clusterIds[clusterIndex],
    terminalOutcome,
    features: { signal: 0 }
  });
  rowIndex += 1;
}

// One high-volume match has 20 wins. Five independent, smaller matches each
// have one loss. A row-weighted metric would prefer the always-positive model;
// equal total weight per source match must prefer the model that wins on five
// of the six independent matches.
for (let index = 0; index < 20; index += 1) addRow(0, 'policy_side_win');
for (let clusterIndex = 1; clusterIndex < 6; clusterIndex += 1) {
  addRow(clusterIndex, 'opponent_side_win');
}
addRow(0, 'draw');

const candidateFits = [
  {
    candidateId: 'always-positive',
    modelFamily: 'linear_logistic',
    featureTransform: 'identity_v1',
    trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.01 },
    coefficients: [Math.log(9), 0]
  },
  {
    candidateId: 'always-negative',
    modelFamily: 'linear_logistic',
    featureTransform: 'identity_v1',
    trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.02 },
    coefficients: [-Math.log(9), 0]
  }
];


const selectedCoefficients = [0.75, -0.25, 0.125];
const coefficientBinding = {
  selectedCoefficientsSha256: Learning.digest(selectedCoefficients)
};
assert.equal(ContinuationModel.validateSelectedCandidateCoefficients(
  coefficientBinding, selectedCoefficients), true);
assert.throws(() => ContinuationModel.validateSelectedCandidateCoefficients(
  coefficientBinding, [0.75, -0.25, 0.126]),
error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_COEFFICIENTS_MISMATCH',
'model coefficients must remain bound to the selected training fit');
assert.throws(() => ContinuationModel.validateSelectedCandidateCoefficients(
  { selectedCoefficientsSha256: 'not-a-digest' }, selectedCoefficients),
error => error.code === 'WPR_CONTINUATION_MODEL_INVALID');

const selected = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows,
  featureNames
});
assert.equal(selected.selectedCandidateId, 'always-negative',
  'selection uses equal total weight per independent source match, not pooled row count');
assert.equal(selected.rowCount, 26);
assert.equal(selected.decisiveRowCount, 25);
assert.equal(selected.drawExcludedRowCount, 1);
assert.equal(selected.sourceMatchClusterCount, 6);
assert.equal(selected.decisiveSourceMatchClusterCount, 6);
assert.equal(selected.outcomeCounts.policySideWins, 20);
assert.equal(selected.outcomeCounts.opponentSideWins, 5);
assert.ok(selected.candidateScores[0].weightedLogLoss < selected.candidateScores[1].weightedLogLoss);

// A separate held-out-match experiment checks that the nonlinear family adds
// useful capacity beyond a linear model without leaking its selection matches
// into fitting. The target is symmetric in signal, so a linear-only model is
// unable to separate the two tails while the squared basis can.
const familySignalValues = [-1, -0.75, -0.5, -0.25, 0.25, 0.5, 0.75, 1];
const trainingFamilyRows = [];
const selectionFamilyRows = [];
const trainingFamilyClusters = Array.from({ length: 6 }, (_, index) =>
  (index + 11).toString(16).padStart(64, '0'));
const selectionFamilyClusters = Array.from({ length: 6 }, (_, index) =>
  (index + 21).toString(16).padStart(64, '0'));
function buildFamilyRows(target, split, clusters) {
  clusters.forEach((clusterId, clusterIndex) => {
    familySignalValues.forEach((signal, signalIndex) => {
      const terminalOutcome = Math.abs(signal) >= 0.75 ? 'policy_side_win' : 'opponent_side_win';
      target.push({
        receiptSha256: Learning.digest({ split, clusterIndex, signalIndex, signal, terminalOutcome }),
        sourceMatchClusterId: clusterId,
        terminalOutcome,
        features: { signal }
      });
    });
  });
}
buildFamilyRows(trainingFamilyRows, 'training', trainingFamilyClusters);
buildFamilyRows(selectionFamilyRows, 'model-selection', selectionFamilyClusters);
const familyTrainingLabels = trainingFamilyRows.map(row => row.terminalOutcome === 'policy_side_win' ? 1 : 0);
const familyTrainingWeights = trainingFamilyRows.map(() => 1 / familySignalValues.length);
const baselineTrainerOptions = { epochs: 1200, learningRate: 0.05, lambda: 0 };
const linearTrainerOptions = { epochs: 1200, learningRate: 0.05, lambda: 0.01 };
const quadraticTrainerOptions = { epochs: 1400, learningRate: 0.025, lambda: 0.1 };
const baselineFamilyFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: trainingFamilyRows.map(row =>
    ContinuationModel.projectCandidateContinuationVector([row.features.signal], ['signal'], 'constant_only_v1')),
  labels: familyTrainingLabels,
  sampleWeights: familyTrainingWeights,
  ...baselineTrainerOptions
});
const linearFamilyFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: trainingFamilyRows.map(row =>
    ContinuationModel.projectCandidateContinuationVector([row.features.signal], ['signal'], 'identity_v1')),
  labels: familyTrainingLabels,
  sampleWeights: familyTrainingWeights,
  ...linearTrainerOptions
});
const quadraticFamilyFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: trainingFamilyRows.map(row =>
    ContinuationModel.projectCandidateContinuationVector([row.features.signal], ['signal'], 'identity_plus_elementwise_squares_v1')),
  labels: familyTrainingLabels,
  sampleWeights: familyTrainingWeights,
  ...quadraticTrainerOptions
});
const familySelection = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    {
      candidateId: 'cluster-prevalence-baseline', modelFamily: 'constant_logistic',
      featureTransform: 'constant_only_v1', trainerOptions: baselineTrainerOptions,
      coefficients: baselineFamilyFit.coefficients
    },
    {
      candidateId: 'linear-logistic', modelFamily: 'linear_logistic',
      featureTransform: 'identity_v1', trainerOptions: linearTrainerOptions,
      coefficients: linearFamilyFit.coefficients
    },
    {
      candidateId: 'quadratic-logistic', modelFamily: 'quadratic_logistic',
      featureTransform: 'identity_plus_elementwise_squares_v1',
      trainerOptions: quadraticTrainerOptions, coefficients: quadraticFamilyFit.coefficients
    }
  ],
  selectionRows: selectionFamilyRows,
  featureNames: ['signal']
});
assert.equal(familySelection.selectedCandidateId, 'quadratic-logistic');
assert.equal(familySelection.selectedModelFamily, 'quadratic_logistic');
assert.ok(familySelection.candidateScores.find(score => score.candidateId === 'quadratic-logistic').weightedLogLoss
  < familySelection.candidateScores.find(score => score.candidateId === 'linear-logistic').weightedLogLoss,
'held-out match clusters select nonlinear curvature when it improves weighted log loss');
assert.ok(familySelection.candidateScores.find(score => score.candidateId === 'quadratic-logistic').weightedLogLoss
  < familySelection.candidateScores.find(score => score.candidateId === 'cluster-prevalence-baseline').weightedLogLoss,
'held-out nonlinear model beats the training-only cluster-weighted prevalence baseline');
assert.notEqual(trainingFamilyClusters[0], selectionFamilyClusters[0],
  'family comparison uses distinct source-match clusters for fitting and selection');

const widerFeatureNames = ['signal', 'state_a', 'state_b', 'state_c'];
const widerSelectionRows = rows.map(row => ({
  ...row,
  features: { signal: row.features.signal, state_a: 0, state_b: 0, state_c: 0 }
}));
assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    { candidateId: 'linear-wide', modelFamily: 'linear_logistic', featureTransform: 'identity_v1',
      trainerOptions: linearTrainerOptions, coefficients: Array(5).fill(0) },
    { candidateId: 'quadratic-wide', modelFamily: 'quadratic_logistic',
      featureTransform: 'identity_plus_elementwise_squares_v1',
      trainerOptions: quadraticTrainerOptions, coefficients: Array(9).fill(0) }
  ],
  selectionRows: widerSelectionRows,
  featureNames: widerFeatureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'quadratic model families are excluded below three decisive observations per fitted coefficient');

const changedDrawFeatures = rows.map(row => row.terminalOutcome === 'draw'
  ? { ...row, features: { signal: 999999 } } : row);
const drawExcluded = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: changedDrawFeatures,
  featureNames
});
assert.deepEqual(drawExcluded.candidateScores, selected.candidateScores,
  'draw feature values are retained in row provenance but excluded from binary log-loss');

const fourClusterRows = rows.map((row, index) => ({
  ...row,
  sourceMatchClusterId: clusterIds[index % 4]
}));
assert.equal(fourClusterRows.filter(row => row.terminalOutcome !== 'draw').length, 25);
assert.equal(new Set(fourClusterRows.filter(row => row.terminalOutcome !== 'draw')
  .map(row => row.sourceMatchClusterId)).size, 4);
assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: fourClusterRows,
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'five independent decisive source matches are required even when the row floor is met');

const reversed = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: candidateFits.slice().reverse(),
  selectionRows: rows.slice().reverse(),
  featureNames
});
assert.equal(reversed.selectedCandidateId, selected.selectedCandidateId);
assert.deepEqual(reversed.candidateScores, selected.candidateScores);
assert.equal(reversed.rowsSha256, selected.rowsSha256,
  'selection digest is independent of input row order');

const tied = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    { candidateId: 'z-candidate', modelFamily: 'linear_logistic', featureTransform: 'identity_v1', trainerOptions: candidateFits[0].trainerOptions, coefficients: [0, 0] },
    { candidateId: 'a-candidate', modelFamily: 'linear_logistic', featureTransform: 'identity_v1', trainerOptions: candidateFits[1].trainerOptions, coefficients: [0, 0] }
  ],
  selectionRows: rows,
  featureNames
});
assert.equal(tied.selectedCandidateId, 'a-candidate',
  'equal model-selection scores use the frozen lexical candidate-ID tie-break');

assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows.slice(6),
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'model selection requires a minimum decisive-row count and independent match support');

assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows.map((row, index) => index === 0
    ? { ...row, features: { signal: NaN } } : row),
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_FEATURES_INVALID');

assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows.concat(rows[0]),
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_RECEIPT_DUPLICATE');

// Candidate-continuation calibration is fitted only from the separately
// declared calibration partition. This pure optimizer probe uses synthetic
// numbers only; it cannot create R824 receipts, model artifacts or predictions.
const calibrationPredictions = [];
for (let clusterIndex = 0; clusterIndex < 6; clusterIndex += 1) {
  const cluster = (clusterIndex + 41).toString(16).padStart(64, '0');
  for (const row of [
    { rawProbability: 0.08, outcome: 'opponent_side_win' },
    { rawProbability: 0.18, outcome: 'opponent_side_win' },
    { rawProbability: 0.82, outcome: 'policy_side_win' },
    { rawProbability: 0.94, outcome: 'policy_side_win' }
  ]) {
    const clipped = Math.max(1e-6, Math.min(1 - 1e-6, row.rawProbability));
    calibrationPredictions.push({
      ...row,
      logit: Math.log(clipped / (1 - clipped)),
      sourceMatchClusterId: cluster
    });
  }
}
const platt = ContinuationModel.fitSourceMatchWeightedPlatt(calibrationPredictions);
assert.equal(platt.kind, 'cluster_weighted_platt');
assert.ok(platt.coefficients.slope >= 0);
assert.equal(platt.clusterCount, 6);
const lowCalibrated = ContinuationModel.applyCandidateContinuationWprCalibration(0.2, platt);
const highCalibrated = ContinuationModel.applyCandidateContinuationWprCalibration(0.8, platt);
assert.ok(lowCalibrated < highCalibrated,
  'held-out Platt calibration preserves the selected model ranking');
assert.ok(Number.isFinite(lowCalibrated) && lowCalibrated >= 0 && lowCalibrated <= 1);
assert.ok(Number.isFinite(highCalibrated) && highCalibrated >= 0 && highCalibrated <= 1);
const saturatedLow = ContinuationModel.applyCandidateContinuationWprCalibration(0, platt);
const saturatedHigh = ContinuationModel.applyCandidateContinuationWprCalibration(1, platt);
assert.ok(Number.isFinite(saturatedLow) && saturatedLow >= 0 && saturatedLow <= 1);
assert.ok(Number.isFinite(saturatedHigh) && saturatedHigh >= 0 && saturatedHigh <= 1);
assert.ok(saturatedLow < saturatedHigh,
  'probability clipping keeps saturated raw predictions on the same calibrated monotone scale');
const duplicatedOneMatch = calibrationPredictions.concat(
  calibrationPredictions.filter(row => row.sourceMatchClusterId === calibrationPredictions[0].sourceMatchClusterId)
);
const sameMatchWeighting = ContinuationModel.fitSourceMatchWeightedPlatt(duplicatedOneMatch);
assert.equal(sameMatchWeighting.kind, platt.kind);
assert.equal(sameMatchWeighting.clusterCount, platt.clusterCount);
assert.ok(Math.abs(sameMatchWeighting.coefficients.intercept - platt.coefficients.intercept) < 1e-12
  && Math.abs(sameMatchWeighting.coefficients.slope - platt.coefficients.slope) < 1e-12,
'duplicating all rows from one match cannot increase that match total calibration weight');
assert.throws(() => ContinuationModel.fitSourceMatchWeightedPlatt(
  calibrationPredictions.slice(0, 19)
), error => error.code === 'WPR_CONTINUATION_CALIBRATION_SUPPORT_INSUFFICIENT',
'calibration requires its independent decisive-row floor');
assert.throws(() => ContinuationModel.fitSourceMatchWeightedPlatt(
  calibrationPredictions.map(row => ({ ...row, outcome: 'policy_side_win' }))
), error => error.code === 'WPR_CONTINUATION_CALIBRATION_SUPPORT_INSUFFICIENT',
'calibration requires both decisive terminal outcomes');
assert.throws(() => ContinuationModel.createCandidateContinuationWprEvaluator({
  receiptValidator: () => ({})
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_RECEIPT_VALIDATOR_IDENTITY_INVALID',
'candidate-continuation runtime refuses a caller-created validator even when it is callable');

const callerAuthoredForecast = Object.freeze({
  schema: 'veyra.wpr.candidate_continuation_forecast.r419.v1',
  target: 'policy_side_win_conditional_on_non_draw_at_candidate_continuation',
  syntheticOnly: false,
  liveSubmissionAuthorized: false,
  decisionInfluenceAuthorized: false,
  candidateHandle: 'candidate:0',
  worldId: 'caller-selected-world',
  probability: 0.73,
  rawProbability: 0.81,
  modelSha256: 'a'.repeat(64),
  calibrationSha256: 'b'.repeat(64)
});
assert.equal(typeof ContinuationModel.brandValidatedCandidateContinuationForecast, 'undefined',
  'no public helper may mint the forecast capability');
assert.equal(ContinuationModel.isValidatedCandidateContinuationForecast(callerAuthoredForecast), false,
  'a frozen source-backed-looking payload with caller-chosen probability and digests is not a trusted forecast');

const reversedCalibration = ContinuationModel.fitSourceMatchWeightedPlatt(
  calibrationPredictions.map(row => ({
    ...row,
    outcome: row.outcome === 'policy_side_win' ? 'opponent_side_win' : 'policy_side_win'
  }))
);
assert.equal(reversedCalibration.kind, 'identity_fallback',
  'a negative held-out calibration slope must not reverse the trained model ranking');
assert.equal(ContinuationModel.applyCandidateContinuationWprCalibration(0.73, reversedCalibration), 0.73);
assert.throws(() => ContinuationModel.applyCandidateContinuationWprCalibration(1.2, platt),
  error => error.code === 'WPR_CONTINUATION_CALIBRATION_PROBABILITY_INVALID');

process.stdout.write('R419 continuation model-selection and held-out calibration contracts passed\n');
