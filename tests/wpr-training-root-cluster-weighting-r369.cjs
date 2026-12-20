'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
global.__nativeRequire = require;
global.nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const Pipeline = require('../training/pipeline/engine_learning_pipeline.js');
const Inference = require('../src/strategy/wpr_model_inference.js');

const FEATURE_NAMES = Object.freeze(['rootContext', 'terminalSignal']);
const POLICY = Object.freeze({
  id: 'r369-cluster-weighting-contract-policy',
  version: 'cluster-weighting-fixture-v1',
  configSha256: 'a'.repeat(64)
});
const TRAINER_OPTIONS = Object.freeze({
  epochs: 240,
  learningRate: 0.05,
  lambda: 0.01
});
const FEATURE_PROVIDER_IDENTITY = Object.freeze({
  schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
  id: 'r369-cluster-weighting-fixture-provider',
  version: 'fixture-v1',
  configSha256: 'b'.repeat(64),
  sourceSha256: 'c'.repeat(64)
});
const FEATURE_PROVIDER_IDENTITY_SHA256 = Learning.digest(FEATURE_PROVIDER_IDENTITY);
const SIMULATOR_IDENTITY = Object.freeze({
  id: 'r369-cluster-weighting-fixture-simulator',
  version: 'simulator-fixture-v1',
  configSha256: 'd'.repeat(64),
  sourceSha256: 'e'.repeat(64)
});
const SIMULATOR_IDENTITY_SHA256 = Learning.digest(SIMULATOR_IDENTITY);

function createRollouts(prefix, clusterCount, simulatorIdentity = null, drawOnlyLastCluster = false) {
  const rows = [];
  for (let clusterIndex = 0; clusterIndex < clusterCount; clusterIndex += 1) {
    const initialStateCluster = prefix + ':cluster:' + clusterIndex;
    for (let rowIndex = 0; rowIndex < 5; rowIndex += 1) {
      const drawOnlyCluster = drawOnlyLastCluster && clusterIndex === clusterCount - 1;
      const outcome = drawOnlyCluster || rowIndex === 4 ? 'draw'
        : rowIndex % 2 === 0 ? 'ally' : 'enemy';
      // One cluster deliberately has the opposite feature/outcome relation.
      // Repeating a different cluster must not change that cluster's total
      // influence on the fitted WPR objective.
      const clusterDirection = clusterIndex === clusterCount - 1 ? -1 : 1;
      const outcomeDirection = outcome === 'ally' ? 1 : -1;
      const initialStateSnapshot = Object.freeze({
        schema: 'r369.wpr.cluster_weighting_fixture_root.v1',
        initialStateCluster,
        rootIndex: rowIndex
      });
      const features = Object.freeze({
        rootContext: (clusterIndex - (clusterCount - 1) / 2) / clusterCount,
        terminalSignal: outcome === 'draw' ? 0 : outcomeDirection * clusterDirection
      });
      rows.push({
        provenance: {
          kind: 'engine_self_play',
          historicalWinnerLabel: false,
          humanActionLabels: false
        },
        complete: true,
        terminal: true,
        outcome,
        policyVersion: POLICY.version,
        policyId: POLICY.id,
        policyConfigSha256: POLICY.configSha256,
        simulatorVersion: SIMULATOR_IDENTITY.version,
        deterministicNoLuck: true,
        initialStateCluster,
        initialStateSha256: Learning.digest(initialStateSnapshot),
        initialStateSnapshot,
        stateFeaturesSha256: Learning.digest(features),
        features,
        rolloutFeatureProviderIdentity: FEATURE_PROVIDER_IDENTITY,
        rolloutFeatureProviderIdentitySha256: FEATURE_PROVIDER_IDENTITY_SHA256,
        ...(simulatorIdentity ? {
          simulatorIdentity,
          simulatorIdentitySha256: SIMULATOR_IDENTITY_SHA256
        } : {})
      });
    }
  }
  return rows;
}

function train(rollouts) {
  return Learning.trainWpr({
    rollouts,
    featureNames: FEATURE_NAMES,
    policyVersion: POLICY.version,
    policyId: POLICY.id,
    policyConfigSha256: POLICY.configSha256,
    ...TRAINER_OPTIONS
  });
}

const trainingRows = createRollouts('wpr-training', 12, null, true);
const model = train(trainingRows);

assert.equal(model.version, 6,
  'cluster balancing preserves the feature-provider-bound R419 v1 model interface');
assert.equal(Inference.validateWprModel(model).modelVersion, 6,
  'the maintained runtime inference consumer accepts the updated fitted model');
const weightingIdentity = Learning.getWprCalibrationDependencyImplementationIdentity();
assert.equal(weightingIdentity.constants.wprTrainingWeightingSchema,
  'veyra.engine_selfplay_wpr_training_weighting.r369.v1');
assert.equal(weightingIdentity.constants.wprTrainingWeightingMethod,
  'equal_total_weight_per_initial_state_cluster');
assert.equal(weightingIdentity.constants.wprTrainingWeightingClusterKey, 'initialStateCluster');
assert.equal(weightingIdentity.constants.wprTrainingWeightFormula,
  '1 / (decisiveClusterCount * decisiveRowsInInitialStateCluster)');
assert.match(weightingIdentity.functions.trainWpr, /decisiveRowCountsByCluster/,
  'the calibration dependency identity binds the per-root decisive row-count aggregation');
assert.match(weightingIdentity.functions.trainWpr, /sampleWeights/,
  'the calibration dependency identity binds the cluster-weighted gradient');
assert.equal(model.trainingDecisiveInitialStateClusterCount, 11,
  'the draw-only root does not enter the decisive-cluster weighting denominator');
assert.equal(model.trainingDrawOnlyInitialStateClusterCount, 1);
assert.equal(model.trainingOutcomeCounts.drawRollouts, 16,
  'draws from every cluster remain counted but are excluded from the decisive binary fit');
assert.equal(model.trainingOutcomeCounts.decisiveRollouts, 44);
assert.equal(Learning.validateWprModel(model), true);

const overSampledRows = trainingRows.flatMap(row =>
  row.initialStateCluster === 'wpr-training:cluster:0'
    ? Array.from({ length: 9 }, () => structuredClone(row))
    : [row]);
const overSampledModel = train(overSampledRows);

assert.equal(overSampledModel.version, 6);
assert.equal(Inference.validateWprModel(overSampledModel).modelVersion, 6);
assert.equal(overSampledModel.trainingDecisiveInitialStateClusterCount, 11);
assert.equal(overSampledModel.trainingDrawOnlyInitialStateClusterCount, 1);
assert.equal(overSampledModel.trainingOutcomeCounts.drawRollouts, 24,
  'replacing the original cluster row with nine copies adds eight draw rows');
assert.equal(overSampledModel.trainingOutcomeCounts.decisiveRollouts, 76,
  'nine copies of the four decisive rows in cluster 0 replace those four original rows');
assert.equal(Learning.validateWprModel(overSampledModel), true);
for (let index = 0; index < model.coefficients.length; index += 1) {
  assert.ok(
    Math.abs(model.coefficients[index] - overSampledModel.coefficients[index]) < 1e-11,
    'oversampling one initial-state cluster does not change coefficient ' + index
  );
}

const calibration = Pipeline.fitCrossFittedWprCalibration({
  model,
  rollouts: trainingRows,
  featureNames: FEATURE_NAMES,
  policy: POLICY,
  trainingOptions: TRAINER_OPTIONS,
  method: 'platt'
});
assert.ok(calibration.calibrationSha256,
  'cross-fitted calibration retrains its held-cluster folds through the weighted trainer');

const evaluationRows = createRollouts('wpr-evaluation', 3);
const evaluation = Pipeline.evaluateCalibratedWpr({
  model,
  calibration,
  rollouts: evaluationRows
});
assert.equal(evaluation.initialStateClusterCount, 3);
assert.equal(evaluation.outcomeEligibleInitialStateClusterCount, 3);
assert.ok(Number.isFinite(evaluation.logLoss));
assert.ok(Number.isFinite(evaluation.brier));

const identityBoundModel = train(createRollouts('wpr-identity-training', 6, SIMULATOR_IDENTITY));
assert.equal(identityBoundModel.version, 7,
  'cluster balancing preserves the full-simulator-identity R419 v2 model interface');
assert.equal(Inference.validateWprModel(identityBoundModel).modelVersion, 7);
assert.equal(identityBoundModel.simulatorIdentitySha256, SIMULATOR_IDENTITY_SHA256);
const identityBoundEvaluation = Learning.evaluateWpr({
  model: identityBoundModel,
  rollouts: createRollouts('wpr-identity-evaluation', 3, SIMULATOR_IDENTITY)
});
assert.equal(identityBoundEvaluation.initialStateClusterCount, 3);

console.log('R369 WPR cluster weighting passed: equal root influence, draws excluded, model identity bound, cross-fit calibration compatible, and simulator identity preserved');
