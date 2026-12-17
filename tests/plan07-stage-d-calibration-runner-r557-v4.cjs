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
const RootSource = require('../training/pipeline/engine_simulator_root_source.js');
const trainingSeedInventory = RootSource.getTrainingSeedInventory('r557.4');
const trainingSeeds = trainingSeedInventory.seeds;
assert.equal(Object.hasOwn(Stack.RootSource, 'getSeedManifest'), false,
  'the calibration runner must not retain full-manifest read capability');
assert.equal(Object.hasOwn(Stack.RootSource, 'getFinalTestSeedInventory'), false,
  'the calibration runner must not retain final-test inventory capability');


const savedCalibrationOidcUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const savedCalibrationOidcToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
try {
  assert.throws(() => RootSource.authorizeR557V4Calibration({}, {}, null, {}, null),
    error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_REQUIRED',
    'a copied training/selection receipt chain cannot mint calibration inventory authority outside the current calibration job');
  assert.throws(() => RootSource.getFinalTestSeedInventory('r557.4', {}, {}),
    error => error.code === 'R557_V4_FINAL_TEST_WORKFLOW_NOT_CONFIGURED',
    'the calibration path cannot expose final-test identities before #496 has a dedicated workflow');
} finally {
  if (savedCalibrationOidcUrl !== undefined) process.env.ACTIONS_ID_TOKEN_REQUEST_URL = savedCalibrationOidcUrl;
  if (savedCalibrationOidcToken !== undefined) process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = savedCalibrationOidcToken;
}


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
  const manifestCore = { source: { splitPartitionScope }, splitPartitionScope, splitManifest };
  return { ...manifestCore, sha256: Stack.Learning.digest(manifestCore) };
}
const trainingSplit = {
  trainingClusters,
  modelSelectionClusters: [],
  calibrationClusters: [],
  finalTestClusters: []
};
const training = {
  receiptSha256: '2'.repeat(64),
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
const lock = {
  lockSha256: '3'.repeat(64),
  identitySha256: '4'.repeat(64),
  r557: {
    rootGeneratorVersion: 'r557.4',
    seedManifestSha256: RootSource.getSeedManifestSha256('r557.4'),
    trainingSeedIds: trainingSeeds.map(row => row.seedId)
  }
};
const gateDispositions = Array.from({ length: 12 }, (_, index) => ({
  policyKey: 'fixture-policy-' + index,
  policyRole: 'fixture-policy',
  disposition: index === 0 ? 'READY_FOR_MODEL_SELECTION' : 'NOT_QUALIFIED'
}));
const preselectionGateCore = {
  schema: 'veyra.plan07.stage_d.preselection_gate.r494_v4.v1',
  status: 'passed_with_explicit_policy_dispositions',
  protocolVersion: 'r557.4',
  rootGeneratorId: RootSource.getRootGeneratorConfig('r557.4').rootGeneratorId,
  rootGeneratorVersion: 'r557.4',
  seedManifestSha256: RootSource.getSeedManifestSha256('r557.4'),
  trainingRootCount: 20,
  minimumIndependentSourceClustersPerPolicy: 12,
  cellCount: 6,
  policyDispositionCount: 12,
  readyPolicyCount: 1,
  notQualifiedPolicyCount: 11,
  notRunPolicyCount: 0,
  selectionPartitionRead: false,
  selectionRootsGenerated: false,
  attemptReserved: false,
  calibrationPartitionRead: false,
  finalTestPartitionRead: false,
  modelQualification: 'not_qualified',
  cells: Array.from({ length: 6 }, (_, index) => ({
    cellKey: 'fixture-cell-' + index,
    policyDispositions: gateDispositions.slice(index * 2, index * 2 + 2)
  }))
};
const preselectionGate = Object.assign({}, preselectionGateCore, {
  gateSha256: Stack.Learning.digest(preselectionGateCore)
});
assert.throws(() => RootSource.getModelSelectionSeedInventory('r557.4', preselectionGate),
  error => error.code === 'R557_MODEL_SELECTION_AUTHORIZATION_REQUIRED',
  'calibration contract fixtures cannot mint a model-selection inventory from plain gate JSON');
// The remainder of this calibration contract tests receipt-to-receipt planning,
// not seed issuance; keep its fake selection IDs visibly synthetic.
const selectionSeeds = Array.from({ length: 12 }, (_, index) => ({
  seedId: 'fixture-selection-seed-' + String(index).padStart(2, '0'),
  seed: index + 1
}));
const selectionReceiptCore = {
  schema: 'veyra.plan07.stage_d.model_selection_receipt.r494_v4.v1',
  planSha256: '1'.repeat(64),
  trainingReceiptSha256: training.receiptSha256,
  trainingLockSha256: lock.lockSha256,
  trainingLockIdentitySha256: lock.identitySha256,
  selectionRunnerCommit: 'b'.repeat(40),
  selectionWorkflowCommit: 'c'.repeat(40),
  modelSelectionSeedCount: 12,
  modelSelectionPartitionAccessed: true,
  calibrationPartitionAccessed: false,
  finalTestPartitionAccessed: false,
  qualificationEligible: false,
  actionSelectionQualified: false,
  actionSubmissionEnabled: false,
  cells: [
    ['engine_vs_defense_ai', '1v1'],
    ['engine_vs_defense_ai', '5v5'],
    ['engine_plus_game_ai_teammates_vs_defense_ai', '1v1'],
    ['engine_plus_game_ai_teammates_vs_defense_ai', '5v5'],
    ['engine_vs_engine', '1v1'],
    ['engine_vs_engine', '5v5']
  ].map(([populationId, matchMode], index) => {
    const id = 'fixture-policy-' + index;
    return {
      cellKey: populationId + '::' + matchMode,
      populationId,
      matchMode,
      disposition: 'SELECTION_COMPLETED_WITH_DEVELOPMENT_CANDIDATES',
      policyGroups: [{
        policyKey: id,
        policyIdentity: {
          id, version: 'fixture-v1',
          configSha256: Stack.Learning.digest({ fixturePolicy: index })
        },
        disposition: 'SELECTED_DEVELOPMENT_CANDIDATE',
        selectedCandidate: {
          candidateId: 'fixture-candidate-' + index,
          candidateSha256: Stack.Learning.digest({ fixtureCandidate: index }),
          modelSha256: Stack.Learning.digest({ fixtureModel: index })
        }
      }]
    };
  }),
  rootClusterManifest: (() => {
    const manifest = sealRootManifest('model_selection', splitSelection);
    // The receipt carries the exact selected source-root identities. Calibration
    // validates these IDs without reopening the model-selection seed inventory.
    manifest.cells = [
      ['engine_vs_defense_ai', '1v1'],
      ['engine_vs_defense_ai', '5v5'],
      ['engine_plus_game_ai_teammates_vs_defense_ai', '1v1'],
      ['engine_plus_game_ai_teammates_vs_defense_ai', '5v5'],
      ['engine_vs_engine', '1v1'],
      ['engine_vs_engine', '5v5']
    ].map(([populationId, matchMode]) => ({
      populationId,
      matchMode,
      roots: selectionSeeds.map(row => ({
        sourceRootReceipt: { identity: { seedId: row.seedId } }
      }))
    }));
    const manifestCore = { ...manifest };
    delete manifestCore.sha256;
    manifest.sha256 = Stack.Learning.digest(manifestCore);
    return manifest;
  })()
};
const selectionReceipt = Object.assign({}, selectionReceiptCore, {
  receiptSha256: Stack.Learning.digest(selectionReceiptCore)
});
const upstream = Runner.validateUpstreamRootClusterPartitions(training, selectionReceipt, Stack);
assert.equal(upstream.trainingClusters.length, 20);
assert.equal(upstream.selectionClusters.length, 12);
assert.equal(new Set([...upstream.trainingClusters, ...upstream.selectionClusters]).size, 32);

const overlappingSelection = {
  ...splitSelection,
  modelSelectionClusters: [trainingClusters[0], ...selectionClusters.slice(1)]
};
assert.throws(() => Runner.validateUpstreamRootClusterPartitions(training, {
  ...selectionReceipt,
  rootClusterManifest: sealRootManifest('model_selection', overlappingSelection)
}, Stack), error => error.code === 'R495_V4_ROOT_PARTITION_OVERLAP');

let generationCalls = 0;
let calibrationAuthorizationCalls = 0;
let calibrationInventoryCalls = 0;
const fixtureCalibrationAuthorization = Object.freeze({ fixtureOnly: true, partition: 'calibration' });
const fixtureCalibrationInventory = Object.freeze({
  schema: 'veyra.plan07.simulator_root_seed_inventory.r557.v4.calibration.v1',
  rootGeneratorVersion: 'r557.4',
  splitPartitionScope: 'calibration',
  seedManifestSha256: lock.r557.seedManifestSha256,
  selectionReceiptSha256: selectionReceipt.receiptSha256,
  selectionPlanSha256: selectionReceipt.planSha256,
  selectionWorkflowCommit: 'c'.repeat(40),
  selectionReceiptAttestationSha256: 'd'.repeat(64),
  trainingReceiptSha256: training.receiptSha256,
  seeds: Array.from({ length: 12 }, (_, index) => Object.freeze({
    seedId: 'fixture-calibration-seed-' + String(index).padStart(2, '0'),
    seed: 1000 + index,
    splitPartition: 'calibration'
  }))
});

const guardedRootSource = {
  ...Stack.RootSource,
  authorizeR557V4Calibration(receivedTraining, receivedLock, trainingReceiptPath,
    receivedReceipt, receiptPath) {
    calibrationAuthorizationCalls += 1;
    assert.strictEqual(receivedTraining, training);
    assert.strictEqual(receivedLock, lock);
    assert.equal(trainingReceiptPath, 'fixture-training-receipt.json');
    assert.strictEqual(receivedReceipt, selectionReceipt);
    assert.equal(receiptPath, 'fixture-selection-receipt.json');
    return fixtureCalibrationAuthorization;
  },
  getCalibrationSeedInventory(version, receivedReceipt, authorization) {
    calibrationInventoryCalls += 1;
    assert.equal(version, 'r557.4');
    assert.strictEqual(receivedReceipt, selectionReceipt);
    assert.strictEqual(authorization, fixtureCalibrationAuthorization);
    return fixtureCalibrationInventory;
  },
  generateSourceRoot() { generationCalls += 1; throw new Error('calibration source root must not be generated in preflight'); },
  generatePopulationRoot() { generationCalls += 1; throw new Error('calibration population root must not be generated in preflight'); }
};
assert.equal(Object.hasOwn(guardedRootSource, 'getModelSelectionSeedInventory'), false,
  'calibration must not retain a model-selection seed inventory capability');
assert.equal(Object.hasOwn(guardedRootSource, 'authorizeR557V4ModelSelection'), false,
  'calibration must not retain a model-selection inventory issuer');
const guardedStack = {
  ...Stack,
  RootSource: guardedRootSource
};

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
const selectionPlan = {
  planSha256: selectionReceipt.planSha256,
  preselectionGate,
  modelSelectionSeeds: selectionSeeds.map(row => ({ seedId: row.seedId, seed: row.seed }))
};
const calibrationAuthorization = guardedRootSource.authorizeR557V4Calibration(
  training, lock, 'fixture-training-receipt.json',
  selectionReceipt, 'fixture-selection-receipt.json'
);
const calibrationInventory = guardedRootSource.getCalibrationSeedInventory(
  'r557.4', selectionReceipt, calibrationAuthorization
);
const calibrationSeeds = Runner.validateCalibrationSeedInventory(
  calibrationInventory, lock, training, selectionPlan, selectionReceipt, guardedStack,
  calibrationAuthorization
);
assert.equal(calibrationSeeds.length, 12);
assert.ok(calibrationSeeds.every(row => row.splitPartition === 'calibration'));
assert.deepEqual(calibrationSeeds.map(row => row.seedId),
  calibrationInventory.seeds.map(row => row.seedId).sort());
assert.equal(calibrationAuthorizationCalls, 1,
  'calibration must verify both upstream receipts before the partition authorization');
assert.equal(calibrationAuthorizationCalls, 1,
  'calibration receipt must be attested before calibration authorization is issued');
assert.equal(calibrationInventoryCalls, 2,
  'plan construction and frozen-plan validation each re-read only the attested calibration inventory');
assert.equal(calibrationInventory.splitPartitionScope, 'calibration');
assert.equal(calibrationInventory.seeds.length, 12);
assert.ok(calibrationInventory.seeds.every(row => row.splitPartition === 'calibration'));
assert.throws(() => RootSource.getCalibrationSeedInventory('r557.4', selectionReceipt),
  error => error.code === 'R557_CALIBRATION_AUTHORIZATION_REQUIRED',
  'a validly resealed selection receipt alone cannot disclose calibration seed IDs');
const badSelectionDigest = {
  ...selectionReceipt,
  receiptSha256: 'f'.repeat(64)
};
assert.throws(() => RootSource.validateR557V4SelectionReceipt(badSelectionDigest),
  error => error.code === 'R557_SELECTION_RECEIPT_INVALID',
  'selection receipt integrity is independently validated before it can be authorized');
assert.throws(() => RootSource.getCalibrationSeedInventory('r557.4', badSelectionDigest),
  error => error.code === 'R557_CALIBRATION_AUTHORIZATION_REQUIRED',
  'a tampered receipt cannot bypass the source-issued calibration authorization capability');
const crossPartitionSelection = {
  ...selectionReceipt,
  calibrationPartitionAccessed: true
};
crossPartitionSelection.receiptSha256 = Stack.Learning.digest(
  (({ receiptSha256, ...core }) => core)(crossPartitionSelection)
);
assert.throws(() => RootSource.validateR557V4SelectionReceipt(crossPartitionSelection),
  error => error.code === 'R557_SELECTION_RECEIPT_INVALID',
  'a resealed selection receipt cannot claim calibration partition access');
assert.throws(() => RootSource.getCalibrationSeedInventory('r557.4', crossPartitionSelection),
  error => error.code === 'R557_CALIBRATION_AUTHORIZATION_REQUIRED',
  'a resealed cross-partition receipt cannot bypass calibration attestation');
assert.throws(() => RootSource.getFinalTestSeedInventory('r557.4', selectionReceipt, selectionReceipt),
  error => error.code === 'R557_V4_FINAL_TEST_WORKFLOW_NOT_CONFIGURED',
  'final-test workflow absence is checked before any caller-supplied receipt');
assert.throws(() => RootSource.getFinalTestSeedInventory('r557.4', null, selectionReceipt),
  error => error.code === 'R557_V4_FINAL_TEST_WORKFLOW_NOT_CONFIGURED',
  'even missing or malformed receipts cannot reach final-test inventory before its dedicated workflow exists');
assert.equal(generationCalls, 0, 'pre-read validation cannot invoke either root generator');

// Construct only synthetic, sealed manifest metadata. No calibration or
// final-test source/population roots are generated or read by this fixture.
const fixtureCalibrationClusters = Array.from({ length: 12 }, (_, index) =>
  Stack.Learning.digest({ fixture: 'calibration-cluster', index }));
const fixtureSourceRootRegistry = fixtureCalibrationClusters.map((clusterId, index) => ({
  sourceRootIdentitySha256: Stack.Learning.digest({ fixture: 'source-identity', index }),
  clusterId,
  sourceRootReceiptSha256: Stack.Learning.digest({ fixture: 'source-receipt', index })
})).sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
const fixtureCellSpecs = [
  ['engine_vs_defense_ai', '1v1'],
  ['engine_vs_defense_ai', '5v5'],
  ['engine_plus_game_ai_teammates_vs_defense_ai', '1v1'],
  ['engine_plus_game_ai_teammates_vs_defense_ai', '5v5'],
  ['engine_vs_engine', '1v1'],
  ['engine_vs_engine', '5v5']
];
const fixtureCells = fixtureCellSpecs.map(([populationId, matchMode]) => {
  const cellKey = populationId + '::' + matchMode;
  const roots = fixtureSourceRootRegistry.map((source, index) => ({
    clusterId: source.clusterId,
    sourceRootIdentitySha256: source.sourceRootIdentitySha256,
    initialStateSha256: Stack.Learning.digest({ fixture: 'initial-state', cellKey, index }),
    sourceRootReceiptSha256: source.sourceRootReceiptSha256,
    populationRootReceiptSha256: Stack.Learning.digest({ fixture: 'population-receipt', cellKey, index })
  })).sort((a, b) => a.clusterId.localeCompare(b.clusterId));
  return {
    cellKey,
    populationId,
    matchMode,
    populationContractSha256: Stack.Learning.digest({ fixture: 'population-contract', populationId, matchMode }),
    roots
  };
}).sort((a, b) => a.cellKey.localeCompare(b.cellKey));
function flattenFixturePopulationRegistry(cells) {
  return cells.flatMap(cell => cell.roots.map(row => ({
    cellKey: cell.cellKey,
    clusterId: row.clusterId,
    sourceRootIdentitySha256: row.sourceRootIdentitySha256,
    populationRootReceiptSha256: row.populationRootReceiptSha256,
    initialStateSha256: row.initialStateSha256
  }))).sort((a, b) =>
    (a.cellKey + '::' + a.clusterId).localeCompare(b.cellKey + '::' + b.clusterId));
}
const fixtureSplitCore = {
  trainingClusters,
  modelSelectionClusters: selectionClusters,
  calibrationClusters: fixtureCalibrationClusters.slice().sort(),
  finalTestClusters: []
};
const fixtureCalibrationRootCore = {
  schema: 'veyra.plan07.stage_d.calibration_root_manifest.r495_v4.v1',
  rootGeneratorVersion: 'r557.4',
  rootGeneratorConfigSha256: RootSource.getRootGeneratorConfigSha256('r557.4'),
  seedManifestSha256: RootSource.getSeedManifestSha256('r557.4'),
  sourceRootCount: 12,
  populationRootCount: fixtureCells.length * 12,
  generatedPartitions: ['calibration'],
  trainingRootManifestSha256: training.source.rootClusterManifest.sha256,
  selectionRootManifestSha256: selectionReceipt.rootClusterManifest.sha256,
  sourceRootRegistry: fixtureSourceRootRegistry,
  sourceRootRegistrySha256: Stack.Learning.digest(fixtureSourceRootRegistry),
  populationRootReceiptRegistry: flattenFixturePopulationRegistry(fixtureCells),
  populationRootReceiptRegistrySha256: Stack.Learning.digest(flattenFixturePopulationRegistry(fixtureCells)),
  splitManifest: {
    ...fixtureSplitCore,
    sha256: Stack.Learning.digest(fixtureSplitCore)
  },
  cells: fixtureCells,
  finalTest: {
    expectedSeedCount: 12,
    generatedSourceRootCount: 0,
    generatedPopulationRootCount: 0,
    accessed: false
  }
};
function resealFixtureRootManifest(manifest) {
  const { rootClusterManifestSha256, ...core } = manifest;
  return { ...core, rootClusterManifestSha256: Stack.Learning.digest(core) };
}
const fixtureCalibrationRootManifest = resealFixtureRootManifest(fixtureCalibrationRootCore);
const fixtureReceiptCells = fixtureCells.map(cell => ({
  cellKey: cell.cellKey,
  populationId: cell.populationId,
  matchMode: cell.matchMode,
  disposition: 'NOT_QUALIFIED_OR_NOT_RUN',
  calibrationRootCount: 12,
  calibrationRootClusters: cell.roots.map(row => row.clusterId).slice().sort(),
  calibrationRootManifestCell: cell,
  policyGroups: [{
    policyKey: 'fixture-policy-' + fixtureCellSpecs.findIndex(([populationId, matchMode]) =>
      populationId === cell.populationId && matchMode === cell.matchMode),
    policyIdentity: {
      id: 'fixture-policy-' + fixtureCellSpecs.findIndex(([populationId, matchMode]) =>
        populationId === cell.populationId && matchMode === cell.matchMode),
      version: 'fixture-v1',
      configSha256: Stack.Learning.digest({ fixturePolicy: fixtureCellSpecs.findIndex(([populationId, matchMode]) =>
        populationId === cell.populationId && matchMode === cell.matchMode) })
    },
    disposition: 'NOT_QUALIFIED_INCOMPLETE_CALIBRATION_TOURNAMENT'
  }]
}));
const fixtureCalibrationReceiptCore = {
  schema: 'veyra.plan07.stage_d.calibration_receipt.r495_v4.v1',
  planSha256: '5'.repeat(64),
  selectionPlanSha256: selectionReceipt.planSha256,
  selectionReceiptSha256: selectionReceipt.receiptSha256,
  trainingReceiptSha256: training.receiptSha256,
  trainingLockSha256: lock.lockSha256,
  trainingLockIdentitySha256: lock.identitySha256,
  trainingPartitionAccessed: true,
  modelSelectionPartitionConsumedUpstream: true,
  calibrationPartitionAccessed: true,
  finalTestPartitionAccessed: false,
  finalTestRootGenerationCount: 0,
  finalTestRootReadCount: 0,
  calibrationSeedCount: 12,
  calibrationSourceRootCount: 12,
  calibrationPopulationRootCount: fixtureCalibrationRootManifest.populationRootCount,
  sourceRootReceiptRegistrySha256: fixtureCalibrationRootManifest.sourceRootRegistrySha256,
  populationRootReceiptRegistrySha256: fixtureCalibrationRootManifest.populationRootReceiptRegistrySha256,
  cells: fixtureReceiptCells,
  qualificationEligible: false,
  actionSelectionQualified: false,
  actionSubmissionEnabled: false,
  calibrationRootManifest: fixtureCalibrationRootManifest
};
function resealFixtureCalibrationReceipt(manifest, cells = fixtureReceiptCells) {
  const core = {
    ...fixtureCalibrationReceiptCore,
    calibrationRootManifest: manifest,
    calibrationPopulationRootCount: manifest.populationRootCount,
    sourceRootReceiptRegistrySha256: manifest.sourceRootRegistrySha256,
    populationRootReceiptRegistrySha256: manifest.populationRootReceiptRegistrySha256,
    cells
  };
  return { ...core, receiptSha256: Stack.Learning.digest(core) };
}
function resealFixtureSelectionReceipt(cells) {
  const core = { ...selectionReceiptCore, cells };
  return { ...core, receiptSha256: Stack.Learning.digest(core) };
}
function assertFinalTestUnlockRejects(manifest, label, cells = fixtureReceiptCells,
  upstreamSelectionReceipt = selectionReceipt) {
  const receipt = resealFixtureCalibrationReceipt(resealFixtureRootManifest(manifest), cells);
  assert.throws(() => RootSource.getFinalTestSeedInventory('r557.4', receipt, upstreamSelectionReceipt),
    error => error.code === 'R557_V4_FINAL_TEST_WORKFLOW_NOT_CONFIGURED',
    label + ': final-test inventory remains disabled before any receipt or registry validation');
  assert.equal(generationCalls, 0, label + ': final-test validation must not generate roots');
}

// A resealed source-root registry whose digest is stale must be rejected.
{
  const tampered = structuredClone(fixtureCalibrationRootManifest);
  tampered.sourceRootRegistry[0].sourceRootReceiptSha256 =
    Stack.Learning.digest({ fixture: 'tampered-source-receipt' });
  assertFinalTestUnlockRejects(tampered,
    'a recomputed outer manifest/receipt cannot hide a stale source-root registry digest');
}

// Recompute the source registry digest and every outer digest, but substitute a
// different cluster. Membership must still match the calibration split and
// the per-cell source-root set.
{
  const tampered = structuredClone(fixtureCalibrationRootManifest);
  tampered.sourceRootRegistry[0].clusterId =
    Stack.Learning.digest({ fixture: 'substituted-source-cluster' });
  tampered.sourceRootRegistrySha256 = Stack.Learning.digest(tampered.sourceRootRegistry);
  assertFinalTestUnlockRejects(tampered,
    'a resealed source-root registry cannot substitute a cluster outside the calibration split');
}

// Duplicate source-root cluster IDs and identities are rejected even when
// the source registry digest and both outer receipt digests are recomputed.
for (const duplicateField of ['clusterId', 'sourceRootIdentitySha256']) {
  const tampered = structuredClone(fixtureCalibrationRootManifest);
  tampered.sourceRootRegistry[1][duplicateField] = tampered.sourceRootRegistry[0][duplicateField];
  tampered.sourceRootRegistrySha256 = Stack.Learning.digest(tampered.sourceRootRegistry);
  assertFinalTestUnlockRejects(tampered,
    'a resealed source-root registry cannot repeat ' + duplicateField);
}

// Re-sealing the whole calibration receipt cannot authorize duplicate cell keys.
{
  const tampered = structuredClone(fixtureCalibrationRootManifest);
  tampered.cells[1].cellKey = tampered.cells[0].cellKey;
  tampered.populationRootReceiptRegistry = flattenFixturePopulationRegistry(tampered.cells);
  tampered.populationRootReceiptRegistrySha256 =
    Stack.Learning.digest(tampered.populationRootReceiptRegistry);
  assertFinalTestUnlockRejects(tampered,
    'a resealed calibration manifest cannot repeat a population cell key');
}

// Recompute the flattened population registry and its digest after changing a
// cell root. The cell must still contain exactly the source-root registry set.
{
  const tampered = structuredClone(fixtureCalibrationRootManifest);
  tampered.cells[0].roots[0].clusterId =
    Stack.Learning.digest({ fixture: 'substituted-cell-cluster' });
  tampered.populationRootReceiptRegistry = flattenFixturePopulationRegistry(tampered.cells);
  tampered.populationRootReceiptRegistrySha256 =
    Stack.Learning.digest(tampered.populationRootReceiptRegistry);
  assertFinalTestUnlockRejects(tampered,
    'a resealed cell cannot substitute a population root from outside the source-root set');
}

// The outer receipt keeps all six cell dispositions. Dropping an active
// manifest cell and its 12 population rows cannot hide the corresponding
// completed/not-qualified receipt cell, even when every remaining digest is
// recomputed.
{
  const tampered = structuredClone(fixtureCalibrationRootManifest);
  tampered.cells = tampered.cells.slice(0, -1);
  tampered.populationRootCount = tampered.cells.length * 12;
  tampered.populationRootReceiptRegistry = flattenFixturePopulationRegistry(tampered.cells);
  tampered.populationRootReceiptRegistrySha256 =
    Stack.Learning.digest(tampered.populationRootReceiptRegistry);
  assertFinalTestUnlockRejects(tampered,
    'a resealed manifest cannot omit a root-bearing cell still present in the calibration receipt');
}

// An explicit NOT_RUN cell is preserved as a no-root disposition; it cannot
// claim a manifest cell, cluster list or any of the active cell's 12 roots.
{
  const cells = fixtureReceiptCells.slice().map(cell => ({ ...cell }));
  const skipped = { ...cells[0] };
  skipped.disposition = 'NOT_RUN_NO_SELECTED_DEVELOPMENT_CANDIDATE';
  skipped.calibrationRootCount = 0;
  delete skipped.calibrationRootClusters;
  delete skipped.calibrationRootManifestCell;
  skipped.policyGroups = [];
  cells[0] = skipped;
  assertFinalTestUnlockRejects(fixtureCalibrationRootManifest,
    'a NOT_RUN receipt cell cannot invent or retain a calibration root manifest cell', cells);
}

// A resealed R495 receipt cannot relabel an upstream R494 selected cell as NOT_RUN.
{
  const cells = fixtureReceiptCells.slice().map(cell => ({ ...cell }));
  const skipped = { ...cells[0], disposition: 'NOT_RUN_NO_SELECTED_DEVELOPMENT_CANDIDATE',
    calibrationRootCount: 0, policyGroups: [] };
  delete skipped.calibrationRootClusters;
  delete skipped.calibrationRootManifestCell;
  cells[0] = skipped;
  assertFinalTestUnlockRejects(fixtureCalibrationRootManifest,
    'a selected R494 policy cell cannot be reclassified as NOT_RUN by a resealed R495 receipt', cells);
}

// Conversely, a root-bearing R495 cell is invalid if the upstream R494 receipt
// has no selected development group for that cell.
{
  const upstreamCells = selectionReceipt.cells.map(cell => {
    if (cell.cellKey !== fixtureReceiptCells[0].cellKey) return cell;
    return { ...cell, policyGroups: cell.policyGroups.map(group => ({
      ...group, disposition: 'NOT_QUALIFIED_NO_WINNER', selectedCandidate: null
    })) };
  });
  const upstream = resealFixtureSelectionReceipt(upstreamCells);
  assertFinalTestUnlockRejects(fixtureCalibrationRootManifest,
    'R495 cannot generate roots for a cell with no selected R494 development policy', fixtureReceiptCells, upstream);
}

// A correctly rehashed registry is still invalid if its rows are not the exact
// sorted flattening of every cell's 12 root receipts.
{
  const tampered = structuredClone(fixtureCalibrationRootManifest);
  tampered.populationRootReceiptRegistry[0].populationRootReceiptSha256 =
    Stack.Learning.digest({ fixture: 'unjoined-population-root-receipt' });
  tampered.populationRootReceiptRegistrySha256 =
    Stack.Learning.digest(tampered.populationRootReceiptRegistry);
  assertFinalTestUnlockRejects(tampered,
    'the population receipt registry must equal the flattened cell root rows');
}

assert.throws(() => Runner.validateCalibrationSeedInventory(calibrationInventory, lock, training,
  { ...selectionPlan, modelSelectionSeeds: selectionPlan.modelSelectionSeeds.slice(1) },
  selectionReceipt, guardedStack, calibrationAuthorization),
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
