'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Runner = require('../scripts/run_stage_d_calibration_r557_v4.js');

process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
const Stack = Runner.loadModules();
const evaluatorIdentity = Runner.buildCalibrationEvaluatorIdentity(Stack);
assert.equal(evaluatorIdentity.schema, 'veyra.plan07.stage_d.calibration_evaluator_identity.r557_v4.v1');
assert.equal(evaluatorIdentity.protocolVersion, 'r557.4');
assert.equal(evaluatorIdentity.calibrationRunnerPath, 'scripts/run_stage_d_calibration_r557_v4.js');
assert.ok(/^[a-f0-9]{64}$/.test(evaluatorIdentity.calibrationRunnerSha256));
assert.equal(evaluatorIdentity.calibrationRunnerSha256,
  crypto.createHash('sha256').update(fs.readFileSync(
    path.join(__dirname, '../scripts/run_stage_d_calibration_r557_v4.js')
  )).digest('hex'),
  'the exact changed calibration runner source must be bound into evaluator provenance');
assert.deepEqual(Runner.CALIBRATION_UNCERTAINTY_INTERVALS, [
  'prevalence', 'brier', 'brier_baseline', 'brier_skill_score',
  'log_loss', 'log_loss_baseline', 'log_loss_skill_score',
  'fixed_bin_ece', 'adaptive_equal_mass_ece', 'calibration_intercept',
  'calibration_slope', 'roc_auc', 'precision_recall_average_precision'
], 'the frozen plan interval inventory must cover every bootstrapped WPR skill and baseline metric');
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
    error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_REQUIRED',
    'the calibration path cannot expose final-test identities before #496 has a dedicated workflow');
} finally {
  if (savedCalibrationOidcUrl !== undefined) process.env.ACTIONS_ID_TOKEN_REQUEST_URL = savedCalibrationOidcUrl;
  if (savedCalibrationOidcToken !== undefined) process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = savedCalibrationOidcToken;
}


assert.equal(Runner.PLAN_SCHEMA, 'veyra.plan07.stage_d.calibration_plan.r495_v4.v1');
assert.equal(Runner.ATTEMPT_SCHEMA, 'veyra.plan07.stage_d.calibration_attempt.r495_v4.v1');
assert.equal(Runner.RECEIPT_SCHEMA, 'veyra.plan07.stage_d.calibration_receipt.r495_v4.v1');
assert.equal(Runner.CALIBRATION_ONCE_TAG, 'veyra-plan07-r557-v4-model-calibration-r495-once');

const calibrationRunnerSource = fs.readFileSync(path.join(
  __dirname, '../scripts/run_stage_d_calibration_r557_v4.js'
), 'utf8');
const capabilityGuardStart =
  calibrationRunnerSource.indexOf('function requireCalibrationPlanCapability(');
const capabilityGuardEnd =
  calibrationRunnerSource.indexOf('function reserveCalibrationAttempt(', capabilityGuardStart);
assert.ok(capabilityGuardStart >= 0 && capabilityGuardEnd > capabilityGuardStart,
  'the calibration attempt boundary must retain its private plan-capability validator');
const capabilityGuardSource = calibrationRunnerSource.slice(
  capabilityGuardStart, capabilityGuardEnd
);
assert.ok(capabilityGuardSource.includes(
  'verifyCalibrationPlanIntegrity(plan, Stack)'
), 'attempt reservation and validation must call the live plan-integrity verifier');
const integrityStart =
  calibrationRunnerSource.indexOf('function verifyCalibrationPlanIntegrity(');
const integrityEnd =
  calibrationRunnerSource.indexOf('function requireCalibrationPlanCapability(', integrityStart);
assert.ok(integrityStart >= 0 && integrityEnd > integrityStart,
  'the calibration plan-integrity verifier must remain a separate maintained boundary');
assert.ok(calibrationRunnerSource.slice(integrityStart, integrityEnd).includes(
  "verifyArtifactDigest(plan, 'planSha256', 'frozen calibration plan', Stack)"
), 'the plan-integrity verifier must reproduce the canonical calibration digest');

{
  const planCore = {
    schema: Runner.PLAN_SCHEMA,
    nested: { calibrationSeedIds: ['calibration-a', 'calibration-b'], cells: [{ policies: ['policy-a'] }] }
  };
  const issuedPlanShape = Object.freeze({
    ...planCore,
    planSha256: Stack.Learning.digest(planCore)
  });
  assert.equal(Runner.verifyCalibrationPlanIntegrity(issuedPlanShape, Stack), true,
    'the issued-plan integrity validator admits an unchanged nested plan');
  issuedPlanShape.nested.cells[0].policies[0] = 'mutated-policy';
  assert.throws(
    () => Runner.verifyCalibrationPlanIntegrity(issuedPlanShape, Stack),
    error => error.code === 'R495_V4_ARTIFACT_DIGEST_MISMATCH',
    'mutating a nested plan value after shallow freeze invalidates the issued plan digest'
  );
}

assert.match(calibrationRunnerSource,
  /requireCalibrationPlanCapability\(\s*frozenPlan,\s*'calibration execution',\s*Stack\s*\)/,
  'root execution must revalidate the exact issued plan before reading calibration seed inventory');


const forgedCalibrationPlan = {
  schema: Runner.PLAN_SCHEMA,
  status: 'frozen_pre_read',
  protocolVersion: 'r557.4',
  planSha256: '1'.repeat(64),
  trainingReceiptSha256: '2'.repeat(64),
  selectionReceiptSha256: '3'.repeat(64),
  selectedPolicyGroupsSha256: '4'.repeat(64),
  calibrationSeedIds: Array.from({ length: 12 }, (_, index) =>
    'forged-calibration-seed-' + String(index).padStart(2, '0'))
};
const reservationTempDirectory = fs.mkdtempSync(
  path.join(os.tmpdir(), 'veyra-r495-v4-attempt-capability-')
);
const reservationMarkerPath = path.join(reservationTempDirectory, 'attempt.json');
try {
  assert.throws(
    () => Runner.reserveCalibrationAttempt(forgedCalibrationPlan, reservationMarkerPath, Stack),
    error => error.code === 'R495_V4_PLAN_CAPABILITY_REQUIRED',
    'a caller-created frozen-plan-shaped object cannot reserve a calibration attempt'
  );
  assert.equal(fs.existsSync(reservationMarkerPath), false,
    'an unissued plan must be rejected before any local attempt marker is written');

  assert.throws(
    () => Runner.validateAttemptMarker({}, forgedCalibrationPlan, Stack),
    error => error.code === 'R495_V4_PLAN_CAPABILITY_REQUIRED',
    'attempt validation also requires the exact source-authorized plan object'
  );
  assert.equal(fs.existsSync(reservationMarkerPath), false,
    'an unissued plan cannot progress from marker validation toward root execution');
} finally {
  fs.rmSync(reservationTempDirectory, { recursive: true, force: true });
}

// The permanent Git ref and immutable artifact close the one-shot boundary
// across distinct ephemeral GitHub runners. Keep the guard, local marker,
// artifact publication, permanent tag creation and root execution ordered.
const calibrationWorkflow = fs.readFileSync(path.join(
  __dirname, '../.github/workflows/plan07-stage-d-calibration-r557-v4.yml'
), 'utf8');
const calibrationAttemptArtifact =
  'veyra-plan07-r557-v4-model-calibration-attempt-r495';
const requiredReservationSteps = [
  'Confirm the calibration one-shot namespace is absent',
  'Reserve the one-shot calibration attempt before root generation',
  'Publish the immutable calibration attempt marker',
  'Create permanent R557.4 calibration one-shot tag',
  'Execute only the frozen calibration partition'
];
const reservationStepOffsets = requiredReservationSteps.map(step =>
  calibrationWorkflow.indexOf('- name: ' + step)
);
assert.ok(reservationStepOffsets.every(offset => offset >= 0),
  'the protected-main calibration job must retain every one-shot reservation stage');
assert.ok(reservationStepOffsets.every((offset, index) =>
  index === 0 || offset > reservationStepOffsets[index - 1]),
'the permanent reservation must be completed before any calibration root generation');
assert.ok(calibrationWorkflow.includes('TAG="' + Runner.CALIBRATION_ONCE_TAG + '"'),
  'the namespace absence check must use the runner-owned permanent tag identity');
assert.ok(calibrationWorkflow.includes(
  '-f ref="refs/tags/' + Runner.CALIBRATION_ONCE_TAG + '"'
), 'the successful reservation must create the exact permanent tag checked on reruns');
assert.ok(calibrationWorkflow.includes(
  'select(.name == "' + calibrationAttemptArtifact + '" and .expired == false)'
), 'a still-retained attempt artifact must also block a later run');
assert.ok(calibrationWorkflow.includes('name: ' + calibrationAttemptArtifact),
  'the marker must be uploaded under the artifact name checked by the absence guard');
assert.ok(calibrationWorkflow.includes(
  "cancel-in-progress: ${{ github.event_name == 'pull_request' }}"
), 'only PR contract runs may be cancelled; protected-main one-shot execution is not cancellable');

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
  error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_REQUIRED',
  'final-test workflow absence is checked before any caller-supplied receipt');
assert.throws(() => RootSource.getFinalTestSeedInventory('r557.4', null, selectionReceipt),
  error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_REQUIRED',
  'even missing or malformed receipts cannot reach final-test inventory before its dedicated workflow exists');
assert.equal(generationCalls, 0, 'pre-read validation cannot invoke either root generator');

// Final-test receipt and registry validation is intentionally owned by the
// dedicated final-test contract/workflow in #1335. This calibration runner
// verifies only that #1330 keeps the final-test API closed before caller data.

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

const variedPrevalenceRows = [];
for (let cluster = 0; cluster < 12; cluster += 1) {
  for (let index = 0; index < 10; index += 1) {
    const y = index < 2 + (cluster % 5) ? 1 : 0;
    const p = [0.1, 0.2, 0.5, 0.9][(cluster + index) % 4];
    variedPrevalenceRows.push({ cluster: 'varying-prevalence-root-' + cluster, y, p });
  }
}
const bootstrapA = Runner.clusterBootstrapIntervals(variedPrevalenceRows, 80);
const bootstrapB = Runner.clusterBootstrapIntervals(variedPrevalenceRows, 80);
assert.deepEqual(bootstrapA, bootstrapB, 'cluster bootstrap must be deterministic');
assert.equal(bootstrapA.requestedReplicates, 80);
assert.ok(bootstrapA.validReplicates >= 64);
assert.ok(Object.hasOwn(bootstrapA.intervals, 'adaptiveEce'));
assert.ok(Object.hasOwn(bootstrapA.intervals, 'precisionRecallAuc'));
for (const key of ['prevalence', 'brierBaseline', 'brierSkillScore',
  'logLossBaseline', 'logLossSkillScore']) {
  const interval = bootstrapA.intervals[key];
  assert.ok(interval, key + ' should have an independent-root bootstrap interval');
  assert.ok(Number.isFinite(interval.lower) && Number.isFinite(interval.upper));
  assert.equal(interval.validReplicates, bootstrapA.requestedReplicates);
}
assert.ok(bootstrapA.intervals.prevalence.upper > bootstrapA.intervals.prevalence.lower,
  'resampling independent roots must preserve between-root prevalence variation');
// One-class resamples have a prevalence reference score but no defined skill
// denominator. They must not be reported as zero-skill observations.
const oneClassRows = Array.from({ length: 12 }, (_, cluster) => ({
  cluster: 'one-class-root-' + cluster, y: 1, p: 0.8
}));
const oneClassBootstrap = Runner.clusterBootstrapIntervals(oneClassRows, 80);
assert.ok(oneClassBootstrap.validReplicates >= 64);
assert.equal(oneClassBootstrap.intervals.prevalence.lower, 1);
assert.equal(oneClassBootstrap.intervals.brierBaseline.lower, 0);
assert.equal(oneClassBootstrap.intervals.brierSkillScore, null);
assert.deepEqual(oneClassBootstrap.intervals.logLossBaseline, {
  lower: 0, upper: 0, validReplicates: oneClassBootstrap.requestedReplicates
}, 'one-class resamples retain their zero-valued constant-prevalence log-loss reference interval');
assert.equal(oneClassBootstrap.intervals.logLossSkillScore, null);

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
