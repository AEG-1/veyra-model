'use strict';

require('../scripts/test-support/register-source-loader.cjs');
global.nativeRequire = require;
global.__nativeRequire = require;

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const Pipeline = require('../training/pipeline/engine_learning_pipeline.js');
const Runner = require('../scripts/run_stage_d_calibration_r495.js');

const digest = value => Learning.digest(value);
const repeat = character => character.repeat(64);

function makeSeedManifest() {
  const seeds = [];
  for (const [partition, start] of [
    ['training', 1],
    ['model_selection', 13],
    ['calibration', 25],
    ['final_test', 37]
  ]) {
    for (let offset = 0; offset < 12; offset++) {
      seeds.push({
        seedId: 'plan07-r557-v3-root-' + String(start + offset).padStart(3, '0'),
        seed: 5571000 + start + offset,
        splitPartition: partition
      });
    }
  }
  return {
    schema: 'veyra.plan07.simulator_root_seed_manifest.r557.v3',
    rootGeneratorVersion: 'r557.3',
    seeds
  };
}

const manifest = makeSeedManifest();
const lock = {
  r557: {
    rootGeneratorVersion: 'r557.3',
    seedManifestSha256: repeat('a'),
    trainingSeedIds: manifest.seeds.filter(row => row.splitPartition === 'training')
      .map(row => row.seedId)
  }
};
const training = {
  source: {
    seedManifestSha256: repeat('a'),
    rootClusterManifest: {
      splitManifest: {
        trainingClusters: Array.from({ length: 12 }, (_, index) => 'training-' + index),
        modelSelectionClusters: [],
        calibrationClusters: [],
        finalTestClusters: []
      }
    }
  }
};
const selectionPlan = {
  modelSelectionSeeds: manifest.seeds.filter(row => row.splitPartition === 'model_selection')
    .map(row => ({ seedId: row.seedId, seed: row.seed }))
};
const selectionReceipt = {
  rootClusterManifest: {
    splitManifest: {
      modelSelectionClusters: Array.from({ length: 12 }, (_, index) => 'selection-' + index)
    }
  }
};

// Seed preflight inventories partitions but never asks RootSource to generate
// any source or population roots. The returned execution set is calibration-only.
let rootGenerationCalls = 0;
const seedRuntime = {
  Learning,
  RootSource: {
    getSeedManifest() { return manifest; },
    generateSourceRoot() { rootGenerationCalls++; throw new Error('root generation must not run in preflight'); },
    generatePopulationRoot() { rootGenerationCalls++; throw new Error('root generation must not run in preflight'); }
  }
};
const overlappingTraining = {
  source: {
    ...training.source,
    rootClusterManifest: {
      ...training.source.rootClusterManifest,
      splitManifest: {
        ...training.source.rootClusterManifest.splitManifest,
        trainingClusters: selectionReceipt.rootClusterManifest.splitManifest.modelSelectionClusters.slice()
      }
    }
  }
};
assert.throws(() => Runner.validateCalibrationSeedInventory(
  manifest, lock, overlappingTraining, selectionPlan, selectionReceipt, seedRuntime
), error => error.code === 'R495_ROOT_PARTITION_OVERLAP');
assert.equal(rootGenerationCalls, 0,
  'a known training/model-selection overlap must fail before any root generation');

const calibrationSeeds = Runner.validateCalibrationSeedInventory(
  manifest, lock, training, selectionPlan, selectionReceipt, seedRuntime
);
assert.equal(calibrationSeeds.length, 12);
assert.ok(calibrationSeeds.every(row => row.splitPartition === 'calibration'));
assert.equal(calibrationSeeds[0].seedId, 'plan07-r557-v3-root-025');
assert.equal(calibrationSeeds[11].seedId, 'plan07-r557-v3-root-036');
assert.equal(rootGenerationCalls, 0);

// Execution-time root materialization remains scoped to the exact calibration
// seed IDs, and population roots must bind back to the corresponding source
// root receipts. Final-test IDs are inventory metadata only.
const generatedSourceSeeds = [];
const generatedPopulationSeeds = [];
const calibrationSourceRows = new Map(calibrationSeeds.map((row, index) => {
  const sourceIdentity = {
    schema: 'r495.synthetic_calibration_source_root.v1',
    seedId: row.seedId,
    clusterId: 'calibration-root-' + String(index).padStart(2, '0')
  };
  const sourceRoot = {
    seedEntry: row,
    clusterId: sourceIdentity.clusterId,
    sourceRootIdentitySha256: Learning.digest(sourceIdentity),
    sourceRootReceipt: { sha256: Learning.digest({ ...sourceIdentity, receipt: true }) }
  };
  return [row.seedId, sourceRoot];
}));
const rootStack = {
  Learning,
  RootSource: {
    generateSourceRoot(seedId) {
      generatedSourceSeeds.push(seedId);
      const root = calibrationSourceRows.get(seedId);
      assert.ok(root, 'only preflight-approved calibration seeds can generate source roots');
      return root;
    },
    generatePopulationRoot({ seedId, populationContract }) {
      generatedPopulationSeeds.push(seedId);
      const root = calibrationSourceRows.get(seedId);
      assert.ok(root, 'only preflight-approved calibration seeds can generate population roots');
      const populationRootReceipt = {
        schema: 'r495.synthetic_calibration_population_receipt.v1',
        seedId,
        populationContractSha256: populationContract.sha256
      };
      return {
        schema: 'r495.synthetic_calibration_scenario.v1',
        scenarioId: 'r495:' + seedId + ':' + populationContract.contract.populationId,
        splitPartition: 'calibration',
        populationId: populationContract.contract.populationId,
        matchMode: populationContract.contract.matchMode,
        populationContractSha256: populationContract.sha256,
        initialStateCluster: root.clusterId,
        initialStateSha256: Learning.digest({ seedId, state: 'population' }),
        sourceRootIdentitySha256: root.sourceRootIdentitySha256,
        sourceRootReceipt: root.sourceRootReceipt,
        sourceRootReceiptSha256: root.sourceRootReceipt.sha256,
        populationRootReceipt,
        populationRootReceiptSha256: Learning.digest(populationRootReceipt)
      };
    },
    getRootGeneratorConfigSha256() { return repeat('e'); },
    getSeedManifestSha256() { return repeat('a'); }
  }
};
const rootTraining = {
  source: {
    rootClusterManifest: {
      rootClusterManifestSha256: repeat('b'),
      splitManifest: { trainingClusters: Array.from({ length: 12 }, (_, i) => 'training-root-' + i) }
    }
  }
};
const rootSelectionReceipt = {
  rootClusterManifest: {
    rootClusterManifestSha256: repeat('c'),
    splitManifest: { modelSelectionClusters: Array.from({ length: 12 }, (_, i) => 'selection-root-' + i) }
  }
};
const rootPopulationContract = {
  contract: { populationId: 'engine_vs_defense_ai', matchMode: '1v1' },
  sha256: repeat('d')
};
const trainingSelectionOverlap = {
  source: {
    rootClusterManifest: {
      rootClusterManifestSha256: repeat('b'),
      splitManifest: {
        trainingClusters: rootSelectionReceipt.rootClusterManifest.splitManifest.modelSelectionClusters.slice()
      }
    }
  }
};
assert.throws(() => Runner.makeCalibrationRootBundle(calibrationSeeds, [{
  key: 'engine_vs_defense_ai::1v1',
  populationId: 'engine_vs_defense_ai',
  matchMode: '1v1',
  populationContract: rootPopulationContract
}], trainingSelectionOverlap, rootSelectionReceipt, rootStack),
error => error.code === 'R495_ROOT_PARTITION_OVERLAP');
assert.equal(generatedSourceSeeds.length, 0,
  'root-bundle overlap validation must run before calibration source-root generation');
assert.equal(generatedPopulationSeeds.length, 0,
  'root-bundle overlap validation must run before calibration population-root generation');

const rootBundle = Runner.makeCalibrationRootBundle(calibrationSeeds, [{
  key: 'engine_vs_defense_ai::1v1',
  populationId: 'engine_vs_defense_ai',
  matchMode: '1v1',
  populationContract: rootPopulationContract
}], rootTraining, rootSelectionReceipt, rootStack);
assert.equal(rootBundle.sourceRoots.length, 12);
assert.equal(generatedSourceSeeds.length, 12);
assert.equal(generatedPopulationSeeds.length, 12);
assert.deepEqual(generatedSourceSeeds.slice().sort(), calibrationSeeds.map(row => row.seedId).sort());
assert.deepEqual(generatedPopulationSeeds.slice().sort(), calibrationSeeds.map(row => row.seedId).sort());
assert.equal(rootBundle.rootClusterManifest.sourceRootCount, 12);
assert.equal(rootBundle.rootClusterManifest.populationRootCount, 12);
assert.deepEqual(rootBundle.rootClusterManifest.generatedPartitions, ['calibration']);
assert.deepEqual(rootBundle.rootClusterManifest.splitManifest.finalTestClusters, []);
assert.equal(rootBundle.rootClusterManifest.finalTest.generatedSourceRootCount, 0);
assert.equal(rootBundle.rootClusterManifest.finalTest.generatedPopulationRootCount, 0);
assert.equal(rootBundle.rootClusterManifest.finalTest.accessed, false);
const calibrationScenarios = rootBundle.scenariosByCell.get('engine_vs_defense_ai::1v1');
assert.equal(calibrationScenarios.length, 12);
assert.ok(calibrationScenarios.every(row =>
  row.splitPartition === 'calibration'
  && row.rootClusterManifestSha256 === rootBundle.rootClusterManifest.rootClusterManifestSha256));
assert.ok(Object.isFrozen(calibrationScenarios[0]));

// An overlapping or aliased upstream split must stop after calibration root
// materialization and never be written as an apparently disjoint manifest.
const overlappingSelectionReceipt = {
  rootClusterManifest: {
    rootClusterManifestSha256: repeat('c'),
    splitManifest: { modelSelectionClusters: rootBundle.rootClusterManifest.splitManifest.calibrationClusters }
  }
};
assert.throws(() => Runner.makeCalibrationRootBundle(calibrationSeeds, [{
  key: 'engine_vs_defense_ai::1v1',
  populationId: 'engine_vs_defense_ai',
  matchMode: '1v1',
  populationContract: rootPopulationContract
}], rootTraining, overlappingSelectionReceipt, rootStack),
error => error.code === 'R495_ROOT_PARTITION_OVERLAP');

assert.throws(() => Runner.validateCalibrationSeedInventory({
  ...manifest,
  seeds: manifest.seeds.filter(row => row.seedId !== 'plan07-r557-v3-root-025')
}, lock, training, selectionPlan, selectionReceipt, seedRuntime),
error => error.code === 'R495_SEED_MANIFEST_INVALID');

const clusters = Array.from({ length: 24 }, (_, index) => 'cluster-' + String(index).padStart(2, '0'));
const assignments = clusters.map((cluster, index) => ({ cluster, foldIndex: index % 4 }));
const foldFixture = {
  foldCount: 4,
  foldAssignments: assignments,
  modelBinding: { foldCount: 4, foldAssignments: assignments }
};
const foldRollouts = clusters.map(initialStateCluster => ({ initialStateCluster }));
assert.deepEqual(Runner.validateFoldAssignments(foldFixture, foldRollouts, { Learning }), assignments);
const tamperedPublishedAssignments = assignments.map(row => ({ ...row }));
const firstFoldZero = tamperedPublishedAssignments.findIndex(row => row.foldIndex === 0);
const firstFoldOne = tamperedPublishedAssignments.findIndex(row => row.foldIndex === 1);
tamperedPublishedAssignments[firstFoldZero].foldIndex = 1;
tamperedPublishedAssignments[firstFoldOne].foldIndex = 0;
assert.throws(() => Runner.validateFoldAssignments({
  ...foldFixture,
  foldAssignments: tamperedPublishedAssignments
}, foldRollouts, { Learning }), error => error.code === 'R495_FOLD_ASSIGNMENT_INVALID');
assert.throws(() => Runner.validateFoldAssignments({
  ...foldFixture,
  foldAssignments: undefined
}, foldRollouts, { Learning }), error => error.code === 'R495_FOLD_MATRIX_INVALID');
assert.throws(() => Runner.validateFoldAssignments({
  foldCount: 5,
  foldAssignments: assignments,
  modelBinding: { foldCount: 5, foldAssignments: assignments.map(row => ({ ...row, foldIndex: row.foldIndex })) }
}, foldRollouts, { Learning }), error => error.code === 'R495_FOLD_MATRIX_INVALID');
assert.throws(() => Runner.validateFoldAssignments({
  foldCount: 4,
  modelBinding: { foldCount: 4, foldAssignments: assignments.slice(1) }
}, clusters.map(initialStateCluster => ({ initialStateCluster })), { Learning }),
error => error.code === 'R495_FOLD_MATRIX_INVALID');

const blockedDiagnostics = Runner.summarizeBlockedMatches([
  {
    scenarioId: 'scenario-z',
    initialStateCluster: 'root-z',
    code: 'ENGINE_SELF_PLAY_BLOCKED',
    message: 'Judgment Seal owner-expiry remains unresolved'
  },
  {
    scenarioId: 'scenario-a',
    initialStateCluster: 'root-a',
    code: 'SHIELD_PREEXISTING_STATE_UNRESOLVED',
    message: 'pre-existing shield ownership is unknown'
  },
  {
    scenarioId: 'scenario-b',
    initialStateCluster: 'root-b',
    code: 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN',
    message: 'terminal outcome is not established',
    terminalDiagnostic: {
      schema: 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1',
      disposition: 'unknown_terminal_outcome_not_scored',
      outcome: { winnerSide: null, draw: null, outcomeKnown: false },
      terminalReason: 'simultaneous_elimination',
      actionCount: 17,
      aliveBySide: { ally: 0, enemy: 0 }
    }
  }
]);
assert.equal(blockedDiagnostics.count, 3);
assert.deepEqual(blockedDiagnostics.reasonCounts, {
  COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN: 1,
  ENGINE_SELF_PLAY_BLOCKED: 1,
  SHIELD_PREEXISTING_STATE_UNRESOLVED: 1
});
assert.deepEqual(blockedDiagnostics.entries.map(row => row.scenarioId),
  ['scenario-b', 'scenario-z', 'scenario-a']);
assert.equal(blockedDiagnostics.entries[1].message,
  'Judgment Seal owner-expiry remains unresolved');
assert.deepEqual(blockedDiagnostics.entries[0].terminalDiagnostic, {
  schema: 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1',
  disposition: 'unknown_terminal_outcome_not_scored',
  outcome: { winnerSide: null, draw: null, outcomeKnown: false },
  terminalReason: 'simultaneous_elimination',
  actionCount: 17,
  aliveBySide: { ally: 0, enemy: 0 }
});
assert.throws(() => Runner.summarizeBlockedMatches([{
  scenarioId: 'accessor-diagnostic',
  initialStateCluster: 'root-accessor',
  code: 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN',
  message: 'unknown terminal',
  get terminalDiagnostic() {
    throw new Error('diagnostic accessor must not execute');
  }
}]), error => error.code === 'R495_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
assert.throws(() => Runner.summarizeBlockedMatches([{
  scenarioId: 'promoted-diagnostic',
  initialStateCluster: 'root-promoted',
  code: 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN',
  message: 'unknown terminal',
  terminalDiagnostic: {
    schema: 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1',
    disposition: 'unknown_terminal_outcome_not_scored',
    outcome: { winnerSide: 'ally', draw: false, outcomeKnown: true }
  }
}]), error => error.code === 'R495_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
assert.throws(() => Runner.summarizeBlockedMatches([{ scenarioId: 'missing-fields' }]),
  error => error.code === 'R495_BLOCKED_MATCH_DIAGNOSTICS_INVALID');

const providerIdentity = {
  schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
  id: 'r495-crossfit-fixture-provider',
  version: '1.0.0',
  configSha256: repeat('b'),
  sourceSha256: repeat('c')
};
const providerIdentitySha256 = Learning.digest(providerIdentity);
const policy = {
  id: 'r495-crossfit-fixture-policy',
  version: '1.0.0',
  configSha256: repeat('d')
};
const featureNames = ['public_feature_a', 'public_feature_b'];
const rows = [];
for (let clusterIndex = 0; clusterIndex < 24; clusterIndex++) {
  const cluster = 'r495-crossfit-root-' + String(clusterIndex).padStart(2, '0');
  const initialStateSnapshot = { cluster, source: 'synthetic-crossfit-contract-fixture' };
  const initialStateSha256 = Learning.digest(initialStateSnapshot);
  for (const outcome of ['ally', 'enemy']) {
    const features = {
      public_feature_a: outcome === 'ally' ? 1 : 0,
      public_feature_b: clusterIndex / 23
    };
    rows.push({
      provenance: {
        kind: 'engine_self_play',
        historicalWinnerLabel: false,
        humanActionLabels: false
      },
      complete: true,
      terminal: true,
      outcome,
      policyId: policy.id,
      policyVersion: policy.version,
      policyConfigSha256: policy.configSha256,
      simulatorVersion: 'r557.3-crossfit-fixture',
      deterministicNoLuck: true,
      initialStateCluster: cluster,
      initialStateSha256,
      initialStateSnapshot,
      stateFeaturesSha256: Learning.digest(features),
      features,
      rolloutFeatureProviderIdentity: providerIdentity,
      rolloutFeatureProviderIdentitySha256: providerIdentitySha256
    });
  }
}
const trainerOptions = { epochs: 30, learningRate: 0.05, lambda: 0.01 };
const model = Learning.trainWpr({
  ...trainerOptions,
  rollouts: rows,
  featureNames,
  policyId: policy.id,
  policyVersion: policy.version,
  policyConfigSha256: policy.configSha256
});
assert.equal(model.trainingInitialStateClusters.length, 24);
const calibration = Pipeline.fitCrossFittedWprCalibration({
  model,
  rollouts: rows,
  featureNames,
  policy,
  trainingOptions: trainerOptions,
  method: 'platt'
});
assert.equal(Pipeline.validateWprCalibrationArtifact(calibration), true);
assert.equal(Pipeline.validateWprCalibrationModelBinding({ model, calibration }), true);
assert.equal(calibration.foldCount, 4);
assert.equal(calibration.modelBinding.foldAssignments.length, 24);
assert.equal(calibration.modelBinding.foldAssignments.filter(row => row.foldIndex === 0).length, 6);
assert.equal(calibration.modelBinding.foldAssignments.filter(row => row.foldIndex === 1).length, 6);
assert.equal(calibration.modelBinding.foldAssignments.filter(row => row.foldIndex === 2).length, 6);
assert.equal(calibration.modelBinding.foldAssignments.filter(row => row.foldIndex === 3).length, 6);

const diagnostics = Runner.buildOutOfFoldDiagnostics(model, calibration, rows, { Learning });
assert.equal(diagnostics.foldReports.length, 4);
assert.equal(diagnostics.outOfFoldCount, calibration.outOfFoldCount);
assert.equal(diagnostics.outOfFoldSha256, calibration.outOfFoldSha256);
assert.ok(diagnostics.foldReports.every(row =>
  row.fitRootCount === 18 && row.heldOutRootCount === 6
  && row.fitFloors.completeRollouts
  && row.fitFloors.decisiveRollouts
  && row.fitFloors.independentClusters
  && row.fitFloors.decisiveClusters
  && row.fitFloors.bothOutcomes));
assert.equal(diagnostics.metrics.metricScope,
  'crossfit_out_of_fold_calibration_fit_rows_descriptive_only_not_independent_holdout_evaluation');
assert.equal(diagnostics.metrics.outcomeCounts.total, calibration.outOfFoldCount);
assert.ok(Number.isFinite(diagnostics.metrics.raw.brier));
assert.ok(Number.isFinite(diagnostics.metrics.calibrated.brier));
assert.equal(diagnostics.metrics.raw.clusterBootstrap.requestedReplicates, 200);
assert.equal(diagnostics.metrics.calibrated.clusterBootstrap.requestedReplicates, 200);
assert.equal(diagnostics.metrics.raw.reliabilityBins.length, 10);
assert.equal(diagnostics.metrics.calibrated.reliabilityBins.length, 10);

const platt = {
  kind: 'cluster_cross_fitted_platt',
  coefficients: { intercept: 0, slope: 1 }
};
const identity = { kind: 'cluster_cross_fitted_identity_fallback' };
assert.ok(Math.abs(Runner.applyCalibration(0.7, platt) - 0.7) < 1e-8);
assert.equal(Runner.applyCalibration(0.7, identity), 0.7);
const isotonic = {
  kind: 'cluster_cross_fitted_isotonic',
  knots: [{ x: -2, p: 0.2 }, { x: 0, p: 0.5 }, { x: 2, p: 0.8 }]
};
assert.ok(Math.abs(Runner.applyCalibration(0.5, isotonic) - 0.5) < 1e-8);

const tiedMetrics = Runner.summarizeBinaryPredictionRows([
  { cluster: 'a', y: 1, p: 0.5 },
  { cluster: 'b', y: 0, p: 0.5 },
  { cluster: 'c', y: 1, p: 0.8 },
  { cluster: 'd', y: 0, p: 0.2 }
]);
assert.equal(tiedMetrics.count, 4);
assert.equal(tiedMetrics.rocAuc, 0.875,
  'ROC AUC must give half credit to tied positive/negative probability pairs');
assert.equal(tiedMetrics.reliabilityBins.length, 10);
assert.ok(tiedMetrics.ece >= 0 && tiedMetrics.ece <= 1);

const parser = Runner.parseArgs([
  '--prepare-plan',
  '--training', 'training.json',
  '--preregistration', 'lock.json',
  '--selection-plan', 'selection-plan.json',
  '--selection-receipt', 'selection-receipt.json',
  '--plan-output', 'calibration-plan.json'
]);
assert.equal(parser.preparePlan, true);
assert.equal(parser.reserve, false);
assert.throws(() => Runner.parseArgs(['--execute', '--training', 'training.json']),
  error => error.code === 'R495_ARGUMENT_INVALID');

// The WPR model's serialized training-root lineage must independently
// agree with the preregistered root manifest. Model metadata is not a
// substitute for validating the actual rollout rows below.
{
  const clusters = Array.from({ length: 12 }, (_, index) =>
    'training-cluster-' + String(index).padStart(2, '0'));
  const trainingFixture = {
    source: { rootClusterManifest: { splitManifest: { trainingClusters: clusters } } }
  };
  const stack = { Learning: { digest } };
  assert.deepEqual(
    Runner.validateTrainingModelClusterCoverage({
      plan: { trainingRootClusters: clusters.slice().reverse() }
    }, trainingFixture, stack),
    clusters.slice().sort()
  );
  assert.throws(() => Runner.validateTrainingModelClusterCoverage({
    plan: { trainingRootClusters: clusters.slice(0, 9) }
  }, trainingFixture, stack), error => error.code === 'R495_TRAINING_PARTITION_INVALID');
  assert.throws(() => Runner.validateTrainingModelClusterCoverage({
    plan: { trainingRootClusters: [...clusters.slice(0, 11), clusters[10]] }
  }, trainingFixture, stack), error => error.code === 'R495_TRAINING_PARTITION_INVALID');
}

// Every selected policy's actual rollout rows must cover every exact
// declared training cluster before the R495 plan can be frozen or reserved.
// A 12-seed manifest is not evidence that all 12 clusters produced valid rows.
{
  const providerIdentity = {
    schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
    id: 'r495-preflight-test-provider',
    version: '1',
    configSha256: repeat('a'),
    sourceSha256: repeat('b')
  };
  const policyIdentity = {
    id: 'r495-preflight-test-policy',
    version: '1',
    configSha256: repeat('c')
  };
  const cell = {
    populationId: 'engine_vs_defense_ai',
    matchMode: '5v5',
    populationContract: { sha256: repeat('d') }
  };
  const makeCoverageFixture = (clusterCount, rolloutCount = clusterCount) => {
    const clusters = Array.from({ length: clusterCount }, (_, index) =>
      'training-cluster-' + String(index).padStart(2, '0'));
    const roots = clusters.map((clusterId, index) => {
      const initialStateSnapshot = {
        clusterId,
        fixtureState: 'exact-training-root',
        index
      };
      const sourceRootIdentitySha256 = digest({ clusterId, source: 'root-identity' });
      const sourceRootReceiptSha256 = digest({ clusterId, source: 'root-receipt' });
      const populationRootReceiptSha256 = digest({ clusterId, source: 'population-root-receipt' });
      return {
        clusterId,
        initialStateSha256: digest(initialStateSnapshot),
        sourceRootIdentitySha256,
        sourceRootReceiptSha256,
        populationRootReceiptSha256,
        initialStateSnapshot
      };
    });
    const rootByCluster = new Map(roots.map(row => [row.clusterId, row]));
    const rows = clusters.slice(0, rolloutCount).map(clusterId => {
      const root = rootByCluster.get(clusterId);
      return {
        policyId: policyIdentity.id,
        policyVersion: policyIdentity.version,
        policyConfigSha256: policyIdentity.configSha256,
        populationId: cell.populationId,
        matchMode: cell.matchMode,
        populationContractSha256: cell.populationContract.sha256,
        initialStateCluster: clusterId,
        initialStateSha256: root.initialStateSha256,
        sourceRootIdentitySha256: root.sourceRootIdentitySha256,
        sourceRootReceiptSha256: root.sourceRootReceiptSha256,
        populationRootReceiptSha256: root.populationRootReceiptSha256,
        initialStateSnapshot: structuredClone(root.initialStateSnapshot),
        rolloutFeatureProviderIdentitySha256: digest(providerIdentity),
        rolloutFeatureProviderIdentity: structuredClone(providerIdentity),
        outcome: 'ally'
      };
    });
    return {
      training: {
        source: {
          rootClusterManifest: {
            splitManifest: { trainingClusters: clusters },
            cells: [{
              populationId: cell.populationId,
              matchMode: cell.matchMode,
              roots: roots.map(({ initialStateSnapshot, ...root }) => root)
            }]
          }
        }
      },
      rows
    };
  };
  const coverageStack = {
    Learning: {
      digest,
      validateRollout(row) {
        assert.equal(row.policyId, policyIdentity.id);
        assert.equal(row.rolloutFeatureProviderIdentitySha256, digest(providerIdentity));
      }
    }
  };

  const insufficient = makeCoverageFixture(12, 9);
  assert.throws(() => Runner.validateTrainingRows(
    insufficient.rows, insufficient.training, cell, policyIdentity,
    providerIdentity, coverageStack
  ), error => error.code === 'R495_TRAINING_PARTITION_INVALID',
  'nine valid policy clusters cannot pass a twelve-root manifest');

  const exactFloor = makeCoverageFixture(12, 12);
  const exactReport = Runner.validateTrainingRows(
    exactFloor.rows, exactFloor.training, cell, policyIdentity,
    providerIdentity, coverageStack
  );
  assert.equal(exactReport.rootClusterCount, 12);
  assert.deepEqual(exactReport.rootClusters, exactFloor.training.source.rootClusterManifest
    .splitManifest.trainingClusters.slice().sort());

  // The current R495 fold/split contract is exactly twelve training roots.
  // A future expanded split needs a separately versioned fold contract; this
  // runner must not accept 16 roots in one helper while later stages still
  // require the locked 12 + 12 + 12 partitions / 24-cluster fold matrix.
  const expanded = makeCoverageFixture(16, 16);
  assert.throws(() => Runner.validateTrainingRows(
    expanded.rows, expanded.training, cell, policyIdentity,
    providerIdentity, coverageStack
  ), error => error.code === 'R495_TRAINING_PARTITION_INVALID',
  'the current R495 protocol requires exactly twelve training clusters');

  // Exact cluster counts are insufficient unless every row is bound to its
  // own manifest root, receipt, snapshot and feature-provider identity.
  const foreignClusterRows = structuredClone(exactFloor.rows);
  foreignClusterRows[0].initialStateCluster = 'model-selection-cluster';
  assert.throws(() => Runner.validateTrainingRows(
    foreignClusterRows, exactFloor.training, cell, policyIdentity,
    providerIdentity, coverageStack
  ), error => error.code === 'R495_TRAINING_ROLLOUT_PROVENANCE_MISMATCH',
  'a foreign cluster cannot satisfy the exact training partition');

  const foreignReceiptRows = structuredClone(exactFloor.rows);
  foreignReceiptRows[0].sourceRootReceiptSha256 = repeat('f');
  assert.throws(() => Runner.validateTrainingRows(
    foreignReceiptRows, exactFloor.training, cell, policyIdentity,
    providerIdentity, coverageStack
  ), error => error.code === 'R495_TRAINING_ROLLOUT_PROVENANCE_MISMATCH',
  'a training rollout must reference the exact source-root receipt');

  const mutatedSnapshotRows = structuredClone(exactFloor.rows);
  mutatedSnapshotRows[0].initialStateSnapshot.fixtureState = 'mutated-root';
  assert.throws(() => Runner.validateTrainingRows(
    mutatedSnapshotRows, exactFloor.training, cell, policyIdentity,
    providerIdentity, coverageStack
  ), error => error.code === 'R495_ROLLOUT_ROOT_HASH_MISMATCH',
  'a training rollout snapshot must reproduce the exact root hash');

  const foreignProviderRows = structuredClone(exactFloor.rows);
  foreignProviderRows[0].rolloutFeatureProviderIdentity = {
    ...foreignProviderRows[0].rolloutFeatureProviderIdentity,
    id: 'unregistered-provider'
  };
  assert.throws(() => Runner.validateTrainingRows(
    foreignProviderRows, exactFloor.training, cell, policyIdentity,
    providerIdentity, coverageStack
  ), error => error.code === 'R495_TRAINING_ROLLOUT_PROVENANCE_MISMATCH',
  'a training rollout must retain the preregistered feature-provider identity');

  const duplicateManifest = structuredClone(exactFloor.training);
  duplicateManifest.source.rootClusterManifest.cells[0].roots[11].clusterId =
    duplicateManifest.source.rootClusterManifest.cells[0].roots[10].clusterId;
  assert.throws(() => Runner.validateTrainingRows(
    exactFloor.rows, duplicateManifest, cell, policyIdentity,
    providerIdentity, coverageStack
  ), error => error.code === 'R495_TRAINING_PARTITION_INVALID',
  'the cell root manifest must map every declared training cluster exactly once');
}

// Rebuilding the immutable R494 plan inside R495 must replay the
// selectionRunnerCommit sealed into that plan, not the current calibration
// workflow's GITHUB_SHA. The current workflow identity must be restored even
// when R494 validation throws.
{
  const originalGithubSha = process.env.GITHUB_SHA;
  const currentCalibrationSha = '2'.repeat(40);
  const frozenSelectionSha = 'f'.repeat(40);
  process.env.GITHUB_SHA = currentCalibrationSha;
  let observedSelectionSha = null;
  const fakeStack = {
    Selector: {
      validateSelectionPlan(plan, training, lock, stack) {
        observedSelectionSha = process.env.GITHUB_SHA;
        assert.equal(plan.selectionRunnerCommit, frozenSelectionSha);
        assert.deepEqual(training, { id: 'training' });
        assert.deepEqual(lock, { id: 'lock' });
        assert.equal(stack, fakeStack);
        return { planSha256: 'frozen-plan' };
      }
    }
  };
  const validated = Runner.validateFrozenSelectionPlan(
    { selectionRunnerCommit: frozenSelectionSha },
    { id: 'training' },
    { id: 'lock' },
    fakeStack
  );
  assert.equal(validated.planSha256, 'frozen-plan');
  assert.equal(observedSelectionSha, frozenSelectionSha);
  assert.equal(process.env.GITHUB_SHA, currentCalibrationSha,
    'R495 current workflow commit is restored after frozen R494 plan validation');

  assert.throws(() => Runner.validateFrozenSelectionPlan(
    { selectionRunnerCommit: 'not-a-commit' }, {}, {}, fakeStack
  ), error => error.code === 'R495_SELECTION_RUNNER_COMMIT_INVALID');
  assert.equal(process.env.GITHUB_SHA, currentCalibrationSha,
    'invalid frozen selection identity cannot leak an altered workflow SHA');

  process.env.GITHUB_SHA = '3'.repeat(40);
  const throwingStack = {
    Selector: {
      validateSelectionPlan() { throw new Error('synthetic R494 validation failure'); }
    }
  };
  assert.throws(() => Runner.validateFrozenSelectionPlan(
    { selectionRunnerCommit: frozenSelectionSha }, {}, {}, throwingStack
  ), /synthetic R494 validation failure/);
  assert.equal(process.env.GITHUB_SHA, '3'.repeat(40),
    'the current R495 workflow commit is restored when R494 validation throws');

  if (originalGithubSha === undefined) delete process.env.GITHUB_SHA;
  else process.env.GITHUB_SHA = originalGithubSha;
}


// The full per-policy preflight must run while constructing the immutable
// plan, before the plan core is frozen for reservation; the exact-12 root
// invariant is consistent with the four-fold 24-cluster calibration contract.
{
  const runnerSource = fs.readFileSync(
    path.join(__dirname, '..', 'scripts/run_stage_d_calibration_r495.js'), 'utf8');
  const buildStart = runnerSource.indexOf('function buildCalibrationPlan(');
  const validateStart = runnerSource.indexOf('function validateCalibrationPlan(', buildStart);
  const builder = runnerSource.slice(buildStart, validateStart);
  const coverageAt = builder.indexOf('validateSelectedTrainingCoverage(');
  const freezeAt = builder.indexOf('const core =');
  assert.ok(coverageAt >= 0 && freezeAt > coverageAt,
    'all selected policy rows must be validated before immutable plan freeze and reservation');
  assert.ok(builder.includes('trainingPolicyCoverage'),
    'the frozen calibration plan must retain the digest-bound per-policy coverage report');
  const validateRows = runnerSource.slice(
    runnerSource.indexOf('function validateTrainingRows('),
    runnerSource.indexOf('function validateTrainingModelClusterCoverage('));
  const validateModels = runnerSource.slice(
    runnerSource.indexOf('function validateTrainingModelClusterCoverage('),
    runnerSource.indexOf('function validateSelectedTrainingCoverage('));
  assert.ok(validateRows.includes('splitClusters.length !== 12'),
    'current R495 exact split remains twelve training clusters');
  assert.ok(validateModels.includes('declared.length !== 12'),
    'current R495 model metadata remains bound to the exact twelve training clusters');
}

const workflowSource = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/plan07-stage-d-calibration.yml'), 'utf8');
assert.ok(workflowSource.includes('git archive "$TRAINING_SHA" | tar -x -C "$SOURCE_ROOT"'));
assert.ok(workflowSource.includes('test -s "$SOURCE_ROOT/training/opponents/engine_hybrid_policy_r377.js"'));
assert.ok(workflowSource.includes('cd "$SOURCE_ROOT"'));
assert.ok(workflowSource.includes('npm ci --ignore-scripts --no-audit --no-fund'));
assert.ok(workflowSource.includes('node scripts/refresh-source-manifests.js'));
assert.ok(workflowSource.includes('npm run build:refresh'));
assert.ok(workflowSource.includes('npm run build:verify'));
assert.ok(workflowSource.includes('test -s "$SOURCE_ROOT/dist/veyra-headless-runtime-r508.cjs"'),
  'the generated headless runtime must exist inside the exact R557 training source snapshot');
assert.equal(workflowSource.split('VEYRA_CALIBRATION_SOURCE_ROOT: ${{ steps.training_source.outputs.source_root }}').length - 1, 3,
  'plan, reservation and execution must all load the exact R557 source snapshot');
assert.equal(workflowSource.includes('VEYRA_CALIBRATION_SOURCE_ROOT: ${{ github.workspace }}'), false,
  'current main must not silently substitute its later simulator source for the frozen training source');
// R494 can execute only once. A later pre-read failed selector probe or newer
// R557 training push cannot invalidate its already-frozen successful receipt.
// Resolve the successful one-shot selection and exact training source carried
// by its immutable plan rather than gating on globally latest workflow runs.
assert.ok(workflowSource.includes('[.workflow_runs[] | select(.status == "completed" and .conclusion == "success")] | max_by(.run_number)'));
assert.ok(workflowSource.includes('veyra-plan07-r557-v3-model-selection-r494-once'));
assert.ok(workflowSource.includes('[.workflow_runs[] | select(.head_sha == $training_sha and .status == "completed" and .conclusion == "success")] | max_by(.run_number)'));
assert.ok(workflowSource.includes('The exact R557 training source does not match the R494 plan.'));
assert.equal(workflowSource.includes('LATEST_TRAINING_SHA'), false,
  'a newer unrelated main training run must not supersede the exact training source frozen by R494');

process.stdout.write('R495 gated calibration runner contract passed (synthetic cross-fit and calibration-root fixtures only; no trusted calibration or final-test roots generated).\\n');
