'use strict';

const assert = require('node:assert/strict');
const Runner = require('../scripts/run_stage_d_calibration_r557_v4.js');

process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
const Stack = Runner.loadModules();
const evaluatorIdentity = Runner.buildCalibrationEvaluatorIdentity(Stack);
assert.equal(evaluatorIdentity.schema, 'veyra.plan07.stage_d.calibration_evaluator_identity.r557_v4.v1');
assert.equal(evaluatorIdentity.protocolVersion, 'r557.4');
assert.equal(evaluatorIdentity.calibrationRunnerPath, 'scripts/run_stage_d_calibration_r557_v4.js');
assert.ok(/^[a-f0-9]{64}$/.test(evaluatorIdentity.calibrationRunnerSha256));
assert.ok(/^[a-f0-9]{64}$/.test(evaluatorIdentity.implementationSha256));
assert.ok(/^[a-f0-9]{64}$/.test(evaluatorIdentity.identitySha256));
assert.ok(evaluatorIdentity.dependencyFiles.length >= 15);
const trainingInventory = Stack.RootSource.getTrainingSeedInventory('r557.4');
const trainingSeeds = trainingInventory.seeds;
const rootConfig = Stack.RootSource.getRootGeneratorConfig('r557.4');
const preselectionCells = [
  'engine_vs_defense_ai::1v1',
  'engine_vs_defense_ai::5v5',
  'engine_plus_game_ai_teammates_vs_defense_ai::1v1',
  'engine_plus_game_ai_teammates_vs_defense_ai::5v5',
  'engine_vs_engine::1v1',
  'engine_vs_engine::5v5'
].map((cellKey, index) => ({
  cellKey,
  policyDispositions: [
    { policyKey: 'ready-' + index, policyRole: 'primary', disposition: index === 0 ? 'READY_FOR_MODEL_SELECTION' : 'NOT_QUALIFIED' },
    { policyKey: 'not-ready-' + index, policyRole: 'baseline', disposition: 'NOT_QUALIFIED' }
  ]
}));
const preselectionGateCore = {
  schema: 'veyra.plan07.stage_d.preselection_gate.r494_v4.v1',
  status: 'passed_with_explicit_policy_dispositions',
  protocolVersion: 'r557.4',
  rootGeneratorId: rootConfig.rootGeneratorId,
  rootGeneratorVersion: 'r557.4',
  seedManifestSha256: Stack.RootSource.getSeedManifestSha256('r557.4'),
  trainingRootCount: 20,
  minimumIndependentSourceClustersPerPolicy: 12,
  cellCount: 6,
  cells: preselectionCells,
  policyDispositionCount: 12,
  readyPolicyCount: 1,
  notQualifiedPolicyCount: 11,
  notRunPolicyCount: 0,
  selectionPartitionRead: false,
  selectionRootsGenerated: false,
  attemptReserved: false,
  calibrationPartitionRead: false,
  finalTestPartitionRead: false,
  modelQualification: 'not_qualified'
};
const preselectionGate = {
  ...preselectionGateCore,
  gateSha256: Stack.Learning.digest(preselectionGateCore)
};
const selectionInventory = Stack.RootSource.getModelSelectionSeedInventory('r557.4', preselectionGate);
const selectionSeeds = selectionInventory.seeds;


assert.equal(Runner.PLAN_SCHEMA, 'veyra.plan07.stage_d.calibration_plan.r495_v4.v1');
assert.equal(Runner.ATTEMPT_SCHEMA, 'veyra.plan07.stage_d.calibration_attempt.r495_v4.v1');
assert.equal(Runner.RECEIPT_SCHEMA, 'veyra.plan07.stage_d.calibration_receipt.r495_v4.v1');
assert.equal(Runner.CALIBRATION_ONCE_TAG, 'veyra-plan07-r557-v4-model-calibration-r495-once');
assert.deepEqual([Runner.TRAINING_ROOT_COUNT, Runner.MODEL_SELECTION_ROOT_COUNT,
  Runner.CALIBRATION_ROOT_COUNT, Runner.FINAL_TEST_ROOT_COUNT], [20, 12, 12, 12]);
assert.equal(Runner.CROSSFIT_FOLD_PROTOCOL.id, 'r557_v4_balanced_independent_source_root_crossfit_v1');

const trainingClusters = Array.from({ length: 20 }, (_, i) => 'training-root-' + String(i).padStart(2, '0'));
const selectionClusters = Array.from({ length: 12 }, (_, i) => 'selection-root-' + String(i).padStart(2, '0'));
function sealRootManifest(splitPartitionScope, splitValues) {
  const splitCore = {
    trainingClusters: splitValues.trainingClusters,
    modelSelectionClusters: splitValues.modelSelectionClusters,
    calibrationClusters: splitValues.calibrationClusters,
    finalTestClusters: splitValues.finalTestClusters
  };
  const splitManifest = { ...splitCore, sha256: Stack.Learning.digest(splitCore) };
  const manifestCore = { splitPartitionScope, splitManifest };
  return { ...manifestCore, sha256: Stack.Learning.digest(manifestCore) };
}
const trainingSplit = {
  trainingClusters,
  modelSelectionClusters: [],
  calibrationClusters: [],
  finalTestClusters: []
};
const training = {
  source: {
    rootClusterManifest: sealRootManifest('training', trainingSplit)
  }
};
const splitSelection = {
  trainingClusters: [],
  modelSelectionClusters: selectionClusters,
  calibrationClusters: [],
  finalTestClusters: []
};
function sealSelectionReceipt(splitValues, overrides = {}) {
  const splitCore = {
    trainingClusters: splitValues.trainingClusters,
    modelSelectionClusters: splitValues.modelSelectionClusters,
    calibrationClusters: splitValues.calibrationClusters,
    finalTestClusters: splitValues.finalTestClusters
  };
  const splitManifest = { ...splitCore, sha256: Stack.Learning.digest(splitCore) };
  const source = {
    simulatorVersion: rootConfig.simulatorVersion,
    rootGeneratorId: rootConfig.rootGeneratorId,
    rootGeneratorVersion: 'r557.4',
    rootGeneratorConfigSha256: Stack.RootSource.getRootGeneratorConfigSha256('r557.4'),
    seedManifestSha256: Stack.RootSource.getSeedManifestSha256('r557.4'),
    sourceRootRegistrySha256: 'a'.repeat(64),
    splitPartitionScope: 'model_selection'
  };
  const manifestCore = {
    schema: Stack.RootSource.ROOT_CLUSTER_MANIFEST_SCHEMA,
    source,
    populationMatrixSha256: 'b'.repeat(64),
    cells: [],
    splitManifest,
    splitPartitionScope: 'model_selection'
  };
  const rootClusterManifest = {
    ...manifestCore,
    sha256: Stack.Learning.digest(manifestCore)
  };
  const receiptCore = {
    schema: 'veyra.plan07.stage_d.model_selection_receipt.r494_v4.v1',
    planSha256: 'c'.repeat(64),
    candidateManifestSha256: 'd'.repeat(64),
    trainingReceiptSha256: 'e'.repeat(64),
    trainingLockSha256: 'f'.repeat(64),
    trainingLockIdentitySha256: '0'.repeat(64),
    trainingSourceCommit: '1'.repeat(40),
    selectionRunnerCommit: '2'.repeat(40),
    modelSelectionSeedCount: 12,
    modelSelectionPartitionAccessed: true,
    calibrationPartitionAccessed: false,
    finalTestPartitionAccessed: false,
    qualificationEligible: false,
    actionSelectionQualified: false,
    actionSubmissionEnabled: false,
    rootClusterManifest,
    ...overrides
  };
  return {
    ...receiptCore,
    receiptSha256: Stack.Learning.digest(receiptCore)
  };
}
const selectionReceipt = sealSelectionReceipt(splitSelection);
const upstream = Runner.validateUpstreamRootClusterPartitions(training, selectionReceipt, Stack);
assert.equal(upstream.trainingClusters.length, 20);
assert.equal(upstream.selectionClusters.length, 12);
assert.equal(new Set([...upstream.trainingClusters, ...upstream.selectionClusters]).size, 32);

const overlappingSelection = {
  ...splitSelection,
  modelSelectionClusters: [trainingClusters[0], ...selectionClusters.slice(1)]
};
assert.throws(() => Runner.validateUpstreamRootClusterPartitions(training,
  sealSelectionReceipt(overlappingSelection), Stack),
  error => error.code === 'R495_V4_ROOT_PARTITION_OVERLAP');

let generationCalls = 0;
let fullManifestReads = 0;
let calibrationInventoryReads = 0;
const guardedRootSource = {
  ...Stack.RootSource,
  getSeedManifest() {
    fullManifestReads += 1;
    throw new Error('R557.4 calibration must not request the full manifest or final-test seed identities');
  },
  getCalibrationSeedInventory(...args) {
    calibrationInventoryReads += 1;
    return Stack.RootSource.getCalibrationSeedInventory(...args);
  },
  generateSourceRoot() { generationCalls += 1; throw new Error('calibration source root must not be generated in preflight'); },
  generatePopulationRoot() { generationCalls += 1; throw new Error('calibration population root must not be generated in preflight'); }
};
const guardedStack = { ...Stack, RootSource: guardedRootSource };

// The calibration plan is bound to the exact registered R273 feature provider.
// Verify every identity dimension rather than accepting a matching provider ID
// with drifted code/configuration, and fail closed when registration is absent.
const registeredProvider = Stack.SelfPlay.resolveRegisteredRolloutFeatureProvider(
  'veyra-public-state-win-features'
);
assert.ok(registeredProvider, 'the locked public-state WPR provider must be registered');
const lockedProviderIdentityFields = {
  id: registeredProvider.id,
  version: registeredProvider.version,
  configSha256: registeredProvider.configSha256,
  sourceSha256: registeredProvider.sourceSha256
};
const lockedProviderIdentity = Runner.providerIdentityFromLock({
  providers: { rolloutFeatures: lockedProviderIdentityFields }
});
const validatedProvider = Runner.validateRegisteredFeatureProvider(Stack, lockedProviderIdentity);
assert.deepEqual({
  id: validatedProvider.id,
  version: validatedProvider.version,
  configSha256: validatedProvider.configSha256,
  sourceSha256: validatedProvider.sourceSha256
}, {
  id: lockedProviderIdentity.id,
  version: lockedProviderIdentity.version,
  configSha256: lockedProviderIdentity.configSha256,
  sourceSha256: lockedProviderIdentity.sourceSha256
}, 'matching registered provider identity must be admitted');
for (const [field, value] of Object.entries({
  id: 'unregistered-provider',
  version: 'tampered-version',
  configSha256: 'f'.repeat(64),
  sourceSha256: 'e'.repeat(64)
})) {
  const changedProvider = { ...registeredProvider, [field]: value };
  const changedStack = {
    ...Stack,
    SelfPlay: {
      ...Stack.SelfPlay,
      resolveRegisteredRolloutFeatureProvider: () => changedProvider
    }
  };
  assert.throws(() => Runner.validateRegisteredFeatureProvider(changedStack, lockedProviderIdentity),
    error => error.code === 'R495_V4_FEATURE_PROVIDER_MISMATCH',
    'provider ' + field + ' drift must fail against the immutable training lock');
}
assert.throws(() => Runner.providerIdentityFromLock({ providers: {} }),
  error => error.code === 'R495_V4_PROVIDER_IDENTITY_MISSING');
assert.throws(() => Runner.validateRegisteredFeatureProvider(Stack, null),
  error => error.code === 'R495_V4_PROVIDER_IDENTITY_MISSING');
assert.equal(generationCalls, 0,
  'provider identity preflight must not create calibration roots');
const lock = {
  r557: {
    rootGeneratorVersion: 'r557.4',
    seedManifestSha256: Stack.RootSource.getSeedManifestSha256('r557.4'),
    trainingSeedIds: trainingSeeds.map(row => row.seedId)
  }
};
const selectionPlan = {
  modelSelectionSeeds: selectionSeeds.map(row => ({ seedId: row.seedId, seed: row.seed }))
};
const calibrationInventory = Stack.RootSource.getCalibrationSeedInventory('r557.4', selectionReceipt);
assert.equal(calibrationInventory.schema,
  'veyra.plan07.simulator_root_seed_inventory.r557.v4.calibration.v1');
assert.equal(calibrationInventory.splitPartitionScope, 'calibration');
assert.equal(calibrationInventory.seedManifestSha256, lock.r557.seedManifestSha256);
assert.equal(calibrationInventory.selectionReceiptSha256, selectionReceipt.receiptSha256);
assert.equal(calibrationInventory.seeds.length, 12);
assert.ok(calibrationInventory.seeds.every(row => row.splitPartition === 'calibration'));
assert.equal(Object.hasOwn(calibrationInventory, 'finalTestSeedIds'), false);
assert.equal(Object.hasOwn(calibrationInventory, 'finalTestSeeds'), false);
assert.throws(() => Stack.RootSource.getCalibrationSeedInventory('r557.4'),
  error => error.code === 'R557_CALIBRATION_SEED_INVENTORY_GATE_INVALID');
const prematurelyOpenedReceipt = sealSelectionReceipt(splitSelection, {
  finalTestPartitionAccessed: true
});
assert.throws(() => Stack.RootSource.getCalibrationSeedInventory('r557.4', prematurelyOpenedReceipt),
  error => error.code === 'R557_CALIBRATION_SEED_INVENTORY_GATE_INVALID');
const prematurelyOpenedSplit = sealSelectionReceipt({
  ...splitSelection,
  finalTestClusters: ['forbidden-final-test-cluster']
});
assert.throws(() => Stack.RootSource.getCalibrationSeedInventory('r557.4', prematurelyOpenedSplit),
  error => error.code === 'R557_CALIBRATION_SEED_INVENTORY_GATE_INVALID');

const tamperedCalibrationInventory = {
  ...calibrationInventory,
  seeds: calibrationInventory.seeds.map((row, index) => index === 0
    ? { ...row, splitPartition: 'final_test' } : row)
};
assert.throws(() => Runner.validateCalibrationSeedInventory(
  tamperedCalibrationInventory, lock, training, selectionPlan, selectionReceipt, guardedStack
), error => error.code === 'R495_V4_CALIBRATION_SEED_INVENTORY_INVALID');

const calibrationSeeds = Runner.loadCalibrationSeedInventory(
  lock, training, selectionPlan, selectionReceipt, guardedStack
);
assert.equal(calibrationSeeds.length, 12);
assert.ok(calibrationSeeds.every(row => row.splitPartition === 'calibration'));
assert.deepEqual(calibrationSeeds.map(row => row.seedId),
  calibrationInventory.seeds.map(row => row.seedId).sort());
assert.equal(calibrationInventoryReads, 1,
  'calibration pre-read consumes the gated inventory rather than the full manifest');
assert.equal(fullManifestReads, 0,
  'R495 calibration must not read the full manifest or final-test seed identities');
assert.equal(generationCalls, 0, 'pre-read validation cannot invoke either root generator');

assert.throws(() => Runner.validateCalibrationSeedInventory(calibrationInventory, lock, training,
  { modelSelectionSeeds: selectionPlan.modelSelectionSeeds.slice(1) }, selectionReceipt, guardedStack),
  error => error.code === 'R495_V4_SELECTION_SEED_MISMATCH');
assert.equal(generationCalls, 0);
assert.throws(() => Runner.makeCalibrationRootBundle([], [], training, selectionReceipt, guardedStack),
  error => error.code === 'R495_V4_CALIBRATION_PARTITION_INVALID');
assert.equal(generationCalls, 0, 'invalid calibration partition must fail before any root generation');

function deterministicAssignments(clusters) {
  const ordered = clusters.map(cluster => ({
    cluster,
    key: Stack.Learning.digest({ schema: 'R369_WPR_CAL_FOLD', cluster })
  })).sort((a, b) => a.key.localeCompare(b.key));
  const folds = new Map(ordered.map((row, index) => [
    row.cluster, index % Math.min(5, Math.floor(clusters.length / 5))
  ]));
  return clusters.slice().sort().map(cluster => ({ cluster, foldIndex: folds.get(cluster) }));
}
for (const clusterCount of [24, 25, 27, 30, 32]) {
  const clusters = Array.from({ length: clusterCount }, (_, i) =>
    'combined-root-' + String(i).padStart(2, '0'));
  const assignments = deterministicAssignments(clusters);
  const foldCount = Math.min(5, Math.floor(clusterCount / 5));
  const receipt = {
    foldCount,
    modelBinding: { foldCount, foldAssignments: assignments },
    foldAssignments: assignments
  };
  const validated = Runner.validateFoldAssignments(receipt,
    clusters.map(initialStateCluster => ({ initialStateCluster })), Stack);
  assert.deepEqual(validated, assignments);
  const counts = Array(foldCount).fill(0);
  for (const row of assignments) counts[row.foldIndex] += 1;
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
  assert.ok(counts.every(count => count >= 5));
}
const foldClusters = Array.from({ length: 24 }, (_, i) => 'fold-root-' + i);
const validAssignments = deterministicAssignments(foldClusters);
assert.throws(() => Runner.validateFoldAssignments({
  foldCount: 4,
  modelBinding: { foldCount: 4, foldAssignments: validAssignments },
  foldAssignments: validAssignments.map((row, i) => i ? row : { ...row, foldIndex: 3 - row.foldIndex })
}, foldClusters.map(initialStateCluster => ({ initialStateCluster })), Stack),
error => error.code === 'R495_V4_FOLD_ASSIGNMENT_INVALID');

const metricRows = [];
for (let cluster = 0; cluster < 12; cluster += 1) {
  for (let index = 0; index < 10; index += 1) {
    const y = index % 2;
    const p = [0.1, 0.2, 0.5, 0.9][(cluster + index) % 4];
    metricRows.push({ cluster: 'metric-root-' + cluster, y, p });
  }
}
const metrics = Runner.summarizeBinaryPredictionRows(metricRows);
for (const key of ['brier', 'brierSkillScore', 'logLoss', 'logLossSkillScore',
  'ece', 'adaptiveEce', 'calibrationIntercept', 'calibrationSlope',
  'rocAuc', 'precisionRecallAuc']) {
  assert.equal(typeof metrics[key], 'number', key + ' should be reported');
}
assert.equal(metrics.count, 120);
assert.equal(metrics.positives + metrics.negatives, metrics.count);
assert.ok(metrics.reliabilityBins.length === 10);
assert.ok(metrics.adaptiveReliabilityBins.length >= 1);
for (let i = 1; i < metrics.adaptiveReliabilityBins.length; i += 1) {
  assert.ok(metrics.adaptiveReliabilityBins[i - 1].upperProbability
    < metrics.adaptiveReliabilityBins[i].lowerProbability,
  'adaptive ECE must never split equal predicted probabilities across bins');
}
// Perfect separation has no finite unregularized logistic calibration
// regression. Do not report the last finite Newton iterate as a fit or
// include it in cluster-bootstrap intervals.
const separatedRows = Array.from({ length: 12 }, (_, cluster) => [
  { cluster: 'separated-root-' + cluster, y: 0, p: 0.1 },
  { cluster: 'separated-root-' + cluster, y: 1, p: 0.9 }
]).flat();
const separatedMetrics = Runner.summarizeBinaryPredictionRows(separatedRows);
assert.equal(separatedMetrics.calibrationRegressionConverged, false);
assert.equal(separatedMetrics.calibrationIntercept, null);
assert.equal(separatedMetrics.calibrationSlope, null);
const separatedBootstrap = Runner.clusterBootstrapIntervals(separatedRows, 80);
assert.ok(separatedBootstrap.validReplicates >= 64);
assert.equal(separatedBootstrap.intervals.calibrationIntercept, null);
assert.equal(separatedBootstrap.intervals.calibrationSlope, null);

const bootstrapA = Runner.clusterBootstrapIntervals(metricRows, 80);
const bootstrapB = Runner.clusterBootstrapIntervals(metricRows, 80);
assert.deepEqual(bootstrapA, bootstrapB, 'cluster bootstrap must be deterministic');
assert.equal(bootstrapA.requestedReplicates, 80);
assert.ok(bootstrapA.validReplicates >= 64);
assert.ok(Object.hasOwn(bootstrapA.intervals, 'adaptiveEce'));
assert.ok(Object.hasOwn(bootstrapA.intervals, 'precisionRecallAuc'));

assert.throws(() => Runner.parseArgs([]), error => error.code === 'R495_V4_ARGUMENT_INVALID');
assert.throws(() => Runner.parseArgs([
  '--prepare-plan', '--training', 'training.json', '--training', 'other.json',
  '--preregistration', 'lock.json', '--selection-plan', 'selection-plan.json',
  '--selection-receipt', 'selection-receipt.json', '--plan-output', 'plan.json'
]), error => error.code === 'R495_V4_ARGUMENT_INVALID');
const parsed = Runner.parseArgs([
  '--prepare-plan', '--training', 'training.json', '--preregistration', 'lock.json',
  '--selection-plan', 'selection-plan.json', '--selection-receipt', 'selection-receipt.json',
  '--plan-output', 'plan.json'
]);
assert.equal(parsed.preparePlan, true);
assert.equal(parsed.planOutput, 'plan.json');

process.stdout.write('R557.4 cross-fit calibration contracts passed\n');
