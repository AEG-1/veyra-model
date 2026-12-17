'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
require('../training/pipeline/engine_selfplay_learning.js');
require('../training/wpr/engine_selfplay_wpr_population.js');
const trainingRunner = require('../scripts/run_stage_d_training.js');
const selectionRunner = require('../scripts/run_stage_d_model_selection.js');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const rootSource = require('../training/pipeline/engine_simulator_root_source.js');
const lock = trainingRunner.createTrainingRunLock(api);
const runtime = selectionRunner.loadModules();
const trainingSeedInventory = rootSource.getTrainingSeedInventory('r557.4');
assert.equal(trainingSeedInventory.schema,
  'veyra.plan07.simulator_root_seed_inventory.r557.v4.training.v1');
assert.equal(trainingSeedInventory.splitPartitionScope, 'training');
assert.equal(trainingSeedInventory.seeds.length, 20);
assert.ok(trainingSeedInventory.seeds.every(row => row.splitPartition === 'training'));

const trainingSeedRows = trainingSeedInventory.seeds
  .slice()
  .sort((left, right) => left.seedId.localeCompare(right.seedId));
assert.equal(trainingSeedRows.length, 20);

const rootSourceCode = fs.readFileSync(path.join(ROOT,
  'training/pipeline/engine_simulator_root_source.js'), 'utf8');
assert.match(rootSourceCode, /trustedRunnerExecutable\('\/usr\/bin\/gh'/,
  'upstream attestation verification must pin the trusted runner gh executable');
assert.doesNotMatch(rootSourceCode, /execFileSync\(['"]gh['"]/, 
  'attestation verification must not resolve gh from caller-controlled PATH');


const oidcNow = Math.floor(Date.now() / 1000);
const oidcRuntime = {
  GITHUB_REF: 'refs/heads/main',
  // workflow_run GITHUB_SHA is the default-branch head and can differ
  // from the commit that last changed this workflow file.
  GITHUB_SHA: 'b'.repeat(40),
  GITHUB_WORKFLOW_SHA: 'a'.repeat(40),
  GITHUB_RUN_ID: '123456789',
  GITHUB_RUN_ATTEMPT: '2'
};
const selectionClaims = {
  iss: 'https://token.actions.githubusercontent.com',
  aud: 'urn:veyra:stage-d:r557-v4:model-selection',
  repository: 'AEG-1/veyra-model',
  repository_id: '1483939816',
  repository_owner: 'AEG-1',
  ref: 'refs/heads/main',
  ref_type: 'branch',
  workflow_ref: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-model-selection.yml@refs/heads/main',
  workflow_sha: oidcRuntime.GITHUB_WORKFLOW_SHA,
  event_name: 'workflow_run',
  run_id: oidcRuntime.GITHUB_RUN_ID,
  run_attempt: oidcRuntime.GITHUB_RUN_ATTEMPT,
  runner_environment: 'github-hosted',
  jti: 'r557-v4-contract-jti-selection',
  iat: oidcNow,
  nbf: oidcNow - 1,
  exp: oidcNow + 240
};
const selectionClaimProof = rootSource.validateR557V4CurrentRunClaims(
  selectionClaims, 'model_selection', oidcRuntime
);
assert.equal(selectionClaimProof.scope, 'model_selection');
assert.equal(selectionClaimProof.runId, oidcRuntime.GITHUB_RUN_ID);
assert.equal(selectionClaimProof.runAttempt, oidcRuntime.GITHUB_RUN_ATTEMPT);
assert.throws(() => rootSource.validateR557V4CurrentRunClaims(
  selectionClaims, 'model_selection',
  { ...oidcRuntime, GITHUB_WORKFLOW_SHA: 'c'.repeat(40) }
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_CLAIMS_INVALID',
'workflow-file SHA is bound to GITHUB_WORKFLOW_SHA, not the workflow_run default-branch GITHUB_SHA');
const invalidSelectionClaims = [
  ['wrong repository', { repository: 'attacker/veyra-model' }],
  ['wrong repository ID', { repository_id: '1' }],
  ['wrong owner', { repository_owner: 'attacker' }],
  ['wrong ref', { ref: 'refs/heads/attacker' }],
  ['wrong ref type', { ref_type: 'tag' }],
  ['wrong workflow', {
    workflow_ref: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-calibration-r557-v4.yml@refs/heads/main'
  }],
  ['wrong workflow SHA', { workflow_sha: 'b'.repeat(40) }],
  ['wrong event', { event_name: 'pull_request' }],
  ['wrong run ID', { run_id: '987654321' }],
  ['wrong run attempt', { run_attempt: '1' }],
  ['wrong runner class', { runner_environment: 'self-hosted' }],
  ['wrong audience', { aud: 'urn:veyra:stage-d:r557-v4:calibration' }],
  ['expired token', { exp: oidcNow - 1 }]
];
for (const [label, changes] of invalidSelectionClaims) {
  assert.throws(() => rootSource.validateR557V4CurrentRunClaims(
    { ...selectionClaims, ...changes }, 'model_selection', oidcRuntime
  ), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_CLAIMS_INVALID', label);
}
const calibrationClaims = {
  ...selectionClaims,
  aud: 'urn:veyra:stage-d:r557-v4:calibration',
  workflow_ref: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-calibration-r557-v4.yml@refs/heads/main'
};
assert.equal(rootSource.validateR557V4CurrentRunClaims(
  calibrationClaims, 'calibration', oidcRuntime
).scope, 'calibration');
assert.throws(() => rootSource.validateR557V4CurrentRunClaims(
  selectionClaims, 'calibration', oidcRuntime
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_CLAIMS_INVALID',
'model-selection OIDC identity cannot authorize calibration');
const finalTestClaims = {
  ...selectionClaims,
  aud: 'urn:veyra:stage-d:r557-v4:final-test',
  workflow_ref: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-final-test-r557-v4.yml@refs/heads/main'
};
const verifiedFinalTestProof = rootSource.verifyR557V4CurrentRunTokenForTest(
  signFixtureOidcToken(finalTestClaims), 'final_test', fixtureJwks, oidcRuntime
);
assert.equal(verifiedFinalTestProof.scope, 'final_test');
assert.equal(verifiedFinalTestProof.workflowPath, '.github/workflows/plan07-stage-d-final-test-r557-v4.yml');
assert.equal(verifiedFinalTestProof.workflowSha, oidcRuntime.GITHUB_WORKFLOW_SHA);
assert.equal(verifiedFinalTestProof.runId, oidcRuntime.GITHUB_RUN_ID);
assert.equal(verifiedFinalTestProof.runAttempt, oidcRuntime.GITHUB_RUN_ATTEMPT);
const invalidFinalTestClaims = [
  ['wrong repository', { repository: 'attacker/veyra-model' }],
  ['wrong repository ID', { repository_id: '1' }],
  ['wrong ref', { ref: 'refs/heads/attacker' }],
  ['wrong workflow', {
    workflow_ref: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-calibration-r557-v4.yml@refs/heads/main'
  }],
  ['wrong workflow file SHA', { workflow_sha: 'b'.repeat(40) }],
  ['wrong event', { event_name: 'pull_request' }],
  ['wrong run ID', { run_id: '987654321' }],
  ['wrong run attempt', { run_attempt: '1' }],
  ['wrong audience', { aud: 'urn:veyra:stage-d:r557-v4:model-selection' }]
];
for (const [label, changes] of invalidFinalTestClaims) {
  assert.throws(() => rootSource.verifyR557V4CurrentRunTokenForTest(
    signFixtureOidcToken({ ...finalTestClaims, ...changes }),
    'final_test', fixtureJwks, oidcRuntime
  ), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_CLAIMS_INVALID'
    || error.code === 'R557_CURRENT_WORKFLOW_OIDC_AUDIENCE_INVALID', label);
}
assert.throws(() => rootSource.verifyR557V4CurrentRunTokenForTest(
  signFixtureOidcToken(selectionClaims), 'final_test', fixtureJwks, oidcRuntime
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_AUDIENCE_INVALID',
'model-selection workflow token cannot authorize final-test');

// Exercise the actual RS256/JWKS verifier without contacting GitHub or using
// a live Actions token. The explicit JWKS only reaches the test-only verifier;
// inventory issuers always fetch the pinned GitHub JWKS internally.
const { publicKey: fixturePublicKey, privateKey: fixturePrivateKey } =
  crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const fixtureJwk = {
  ...fixturePublicKey.export({ format: 'jwk' }),
  kid: 'r557-v4-contract-ephemeral-key',
  use: 'sig',
  alg: 'RS256'
};
const fixtureJwks = { keys: [fixtureJwk] };
function signFixtureOidcToken(claims, kid = fixtureJwk.kid) {
  const header = { alg: 'RS256', typ: 'JWT', kid };
  const unsigned = [
    Buffer.from(JSON.stringify(header)).toString('base64url'),
    Buffer.from(JSON.stringify(claims)).toString('base64url')
  ].join('.');
  const signature = crypto.sign('RSA-SHA256', Buffer.from(unsigned), fixturePrivateKey)
    .toString('base64url');
  return unsigned + '.' + signature;
}
const verifiedSelectionToken = signFixtureOidcToken(selectionClaims);
const verifiedSelectionProof = rootSource.verifyR557V4CurrentRunTokenForTest(
  verifiedSelectionToken, 'model_selection', fixtureJwks, oidcRuntime
);
assert.equal(verifiedSelectionProof.scope, 'model_selection');
assert.equal(verifiedSelectionProof.workflowPath,
  '.github/workflows/plan07-stage-d-model-selection.yml');
assert.equal(verifiedSelectionProof.runId, oidcRuntime.GITHUB_RUN_ID);
assert.deepEqual(Object.keys(verifiedSelectionProof).sort(), [
  'audience', 'eventName', 'jtiSha256', 'runAttempt', 'runId', 'scope',
  'workflowPath', 'workflowRef', 'workflowSha'
].sort(), 'verified token exposes only a frozen caller/run binding, not seed or inventory data');
assert.throws(() => rootSource.verifyR557V4CurrentRunTokenForTest(
  signFixtureOidcToken(calibrationClaims), 'model_selection', fixtureJwks, oidcRuntime
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_AUDIENCE_INVALID',
'calibration audience cannot verify as model-selection authority');
const verifiedCalibrationProof = rootSource.verifyR557V4CurrentRunTokenForTest(
  signFixtureOidcToken(calibrationClaims), 'calibration', fixtureJwks, oidcRuntime
);
assert.equal(verifiedCalibrationProof.scope, 'calibration');
assert.equal(verifiedCalibrationProof.workflowPath,
  '.github/workflows/plan07-stage-d-calibration-r557-v4.yml');

const tamperedSignatureParts = verifiedSelectionToken.split('.');
tamperedSignatureParts[2] = (tamperedSignatureParts[2][0] === 'A' ? 'B' : 'A')
  + tamperedSignatureParts[2].slice(1);
assert.throws(() => rootSource.verifyR557V4CurrentRunTokenForTest(
  tamperedSignatureParts.join('.'), 'model_selection', fixtureJwks, oidcRuntime
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_SIGNATURE_INVALID',
'tampered RS256 signature is rejected by the real verifier');
assert.throws(() => rootSource.verifyR557V4CurrentRunTokenForTest(
  signFixtureOidcToken(selectionClaims, 'unknown-fixture-key'),
  'model_selection', fixtureJwks, oidcRuntime
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_INVALID',
'unknown signing key ID is rejected before claim binding');
const signedInvalidClaims = [
  ['wrong issuer', { iss: 'https://attacker.invalid' }],
  ['wrong workflow', {
    workflow_ref: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-calibration-r557-v4.yml@refs/heads/main'
  }],
  ['wrong protected ref', { ref: 'refs/heads/attacker' }],
  ['wrong run ID', { run_id: '999999999' }]
];
for (const [label, changes] of signedInvalidClaims) {
  assert.throws(() => rootSource.verifyR557V4CurrentRunTokenForTest(
    signFixtureOidcToken({ ...selectionClaims, ...changes }),
    'model_selection', fixtureJwks, oidcRuntime
  ), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_CLAIMS_INVALID', label);
}
assert.throws(() => rootSource.verifyR557V4CurrentRunTokenForTest(
  verifiedSelectionToken, 'model_selection', fixtureJwks,
  { ...oidcRuntime, GITHUB_RUN_ATTEMPT: '3' }
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_CLAIMS_INVALID',
'runtime run-attempt binding rejects a correctly signed token from a different attempt');

// The production issuer must continue to use the live, pinned JWKS path and
// must not call or accept the test-only fixture verifier.
const currentRunIssuerStart = rootSourceCode.indexOf('function requireR557V4CurrentRunAuthorization(scope) {');
const currentRunIssuerEnd = rootSourceCode.indexOf('\nfunction r557V4PolicyKey(', currentRunIssuerStart);
const currentRunIssuerSource = rootSourceCode.slice(currentRunIssuerStart, currentRunIssuerEnd);
assert.match(currentRunIssuerSource,
  /verifyR557V4GitHubOidcToken\(token, policy\.audience\)/);
assert.doesNotMatch(currentRunIssuerSource, /verifyR557V4CurrentRunTokenForTest/);



const generatedSourceRoots = new Map(trainingSeedRows.map(row => [
  row.seedId,
  rootSource.generateSourceRoot(row.seedId, {
    rootGeneratorVersion: 'r557.4',
    seedInventory: trainingSeedInventory
  })
]));
const trainingRootScenariosByCell = new Map();
const trainingManifestCells = lock.cells.map(lockCell => {
  const scenarios = trainingSeedRows.map(seed => rootSource.generatePopulationRoot({
    seedId: seed.seedId,
    populationContract: {
      contract: lockCell.populationContract,
      sha256: lockCell.populationContractSha256
    },
    rootGeneratorVersion: 'r557.4',
    seedInventory: trainingSeedInventory
  }));
  trainingRootScenariosByCell.set(lockCell.cellKey, scenarios);
  return {
    populationId: lockCell.populationContract.populationId,
    matchMode: lockCell.populationContract.matchMode,
    populationContractSha256: lockCell.populationContractSha256,
    roots: scenarios.map(scenario => ({
      sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
      clusterId: scenario.initialStateCluster,
      initialStateSha256: scenario.initialStateSha256,
      sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
      populationRootReceiptSha256: scenario.populationRootReceiptSha256,
      sourceRootReceipt: scenario.sourceRootReceipt,
      populationRootReceipt: scenario.populationRootReceipt
    })).sort((left, right) => left.sourceRootIdentitySha256.localeCompare(right.sourceRootIdentitySha256))
  };
}).sort((left, right) =>
  (left.populationId + '::' + left.matchMode).localeCompare(right.populationId + '::' + right.matchMode));

const trainingClusters = [...generatedSourceRoots.values()]
  .map(root => root.clusterId).sort();
const splitCore = {
  trainingClusters,
  modelSelectionClusters: [],
  calibrationClusters: [],
  finalTestClusters: []
};
const sourceRootRegistry = [...generatedSourceRoots.values()].map(root => ({
  sourceRootIdentitySha256: root.sourceRootIdentitySha256,
  clusterId: root.clusterId,
  sourceRootReceiptSha256: root.sourceRootReceipt.sha256
})).sort((left, right) => left.sourceRootIdentitySha256.localeCompare(right.sourceRootIdentitySha256));
const sourceRootRegistrySha256 = runtime.Learning.digest(sourceRootRegistry);
const populationRootReceiptRegistry = trainingManifestCells.flatMap(cell => cell.roots.map(root => ({
  cellKey: cell.populationId + '::' + cell.matchMode,
  sourceRootIdentitySha256: root.sourceRootIdentitySha256,
  populationRootReceiptSha256: root.populationRootReceiptSha256,
  initialStateSha256: root.initialStateSha256
}))).sort((left, right) =>
  (left.cellKey + '::' + left.sourceRootIdentitySha256)
    .localeCompare(right.cellKey + '::' + right.sourceRootIdentitySha256));
const populationRootReceiptRegistrySha256 = runtime.Learning.digest(populationRootReceiptRegistry);
const populationMatrixSha256 = runtime.Learning.digest(trainingManifestCells.map(cell => ({
  populationId: cell.populationId,
  matchMode: cell.matchMode,
  populationContractSha256: cell.populationContractSha256
})));
const manifestSource = {
  simulatorVersion: runtime.Counterfactual.SIMULATION_VERSION,
  rootGeneratorId: lock.r557.rootGeneratorId,
  rootGeneratorVersion: lock.r557.rootGeneratorVersion,
  rootGeneratorConfigSha256: lock.r557.rootGeneratorConfigSha256,
  seedManifestSha256: lock.r557.seedManifestSha256,
  sourceRootRegistrySha256,
  splitPartitionScope: 'training'
};
const splitManifest = Object.assign({}, splitCore, {
  sha256: runtime.Learning.digest(splitCore)
});
const rootManifestCore = {
  schema: rootSource.ROOT_CLUSTER_MANIFEST_SCHEMA,
  splitPartitionScope: 'training',
  source: manifestSource,
  populationMatrixSha256,
  cells: trainingManifestCells,
  splitManifest
};
const rootClusterManifest = Object.assign({}, rootManifestCore, {
  sha256: runtime.Learning.digest(rootManifestCore)
});
const receiptCore = {
  schema: 'veyra.plan07.stage_d.training_run.r557_v4.v1',
  sourceCommit: 'a'.repeat(40),
  runnerSourceSha256: lock.sourceSha256['scripts/run_stage_d_training.js'],
  runScope: 'r557_v4_training_partition_only',
  qualificationEligible: false,
  finalTestAccessed: false,
  calibrationAccessed: false,
  modelSelectionAccessed: false,
  actionSubmissionEnabled: false,
  trainingLockSha256: lock.lockSha256,
  trainingLockIdentitySha256: lock.identitySha256,
  source: {
    rootCount: 20,
    rootGeneratorVersion: 'r557.4',
    seedManifestSha256: lock.r557.seedManifestSha256,
    sourceRootRegistrySha256,
    populationRootReceiptRegistrySha256,
    rootClusterManifest
  },
  candidateCoverage: {
    scope: 'known_subset_diagnostic',
    disposition: 'NOT_ESTABLISHED_KNOWN_SUBSET_DIAGNOSTIC_ONLY',
    receiptSha256: null
  }
};
const training = Object.assign({}, receiptCore, {
  receiptSha256: runtime.Learning.digest(receiptCore)
});
assert.equal(selectionRunner.validatePrerequisites(training, lock, runtime), true);
const rootInventory = selectionRunner.validateTrainingRootManifest(training, lock, runtime);
assert.equal(rootInventory.trainingClusters.length, 20);
assert.equal(rootInventory.rootsByCell.size, 6);
assert.ok([...rootInventory.rootsByCell.values()].every(roots => roots.size === 20));
assert.equal(trainingSeedInventory.seedManifestSha256, lock.r557.seedManifestSha256);

// The preselection floor is enforced against actual receipt-backed training
// rows, not the declared 20-root manifest size or the model's generic 5-root
// training guard.
const lineageCellKey = 'engine_vs_defense_ai::1v1';
const lineageLockCell = lock.cells.find(row => row.cellKey === lineageCellKey);
const lineageManifestCell = rootClusterManifest.cells.find(row =>
  row.populationId + '::' + row.matchMode === lineageCellKey);
const lineageCell = {
  populationId: lineageLockCell.populationContract.populationId,
  matchMode: lineageLockCell.populationContract.matchMode,
  populationContract: {
    contract: lineageLockCell.populationContract,
    sha256: lineageLockCell.populationContractSha256
  }
};
const featureProviderIdentity = selectionRunner.providerIdentityFromLock(lock);
const featureProviderIdentitySha256 = runtime.Learning.digest(featureProviderIdentity);
const rolloutFeatureNames = lock.providers.rolloutFeatures.featureNames;
const lineagePolicy = lineageLockCell.policies.A;
const lineagePolicyKey = lineagePolicy.id + '@' + lineagePolicy.version + ':' + lineagePolicy.configSha256;
const checkedLineageLockCell = Object.assign({}, lineageLockCell, {
  _featureNames: rolloutFeatureNames,
  _wprFit: lock.budgets.wprFit
});

function makeReceiptBackedRollouts(rootCount, mutateFirst = null) {
  const scenarios = trainingRootScenariosByCell.get(lineageCellKey).slice(0, rootCount);
  const rollouts = [];
  for (let rootIndex = 0; rootIndex < scenarios.length; rootIndex += 1) {
    const scenario = scenarios[rootIndex];
    for (const [outcomeIndex, outcome] of ['ally', 'enemy'].entries()) {
      const features = Object.fromEntries(rolloutFeatureNames.map((name, featureIndex) => [
        name,
        ((rootIndex + 1) * (featureIndex + 2) + outcomeIndex) / 1000
      ]));
      rollouts.push({
        provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
        complete: true,
        terminal: true,
        policyVersion: lineagePolicy.version,
        policyId: lineagePolicy.id,
        policyConfigSha256: lineagePolicy.configSha256,
        initialStateCluster: scenario.initialStateCluster,
        cluster: scenario.initialStateCluster,
        sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
        sourceRootReceipt: scenario.sourceRootReceipt,
        sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
        populationRootReceipt: scenario.populationRootReceipt,
        populationRootReceiptSha256: scenario.populationRootReceiptSha256,
        seedManifestSha256: scenario.seedManifestSha256,
        rootGeneratorId: scenario.rootGeneratorId,
        rootGeneratorVersion: scenario.rootGeneratorVersion,
        rootGeneratorConfigSha256: scenario.rootGeneratorConfigSha256,
        populationId: scenario.populationId,
        matchMode: scenario.matchMode,
        populationContractSha256: scenario.populationContractSha256,
        rootClusterManifestSha256: rootClusterManifest.sha256,
        rootProvenanceStatus: 'source_generated_r557',
        rolloutFeatureProviderIdentity: featureProviderIdentity,
        rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256,
        stateFeaturesSha256: runtime.Learning.digest(features),
        decisionStateSha256: runtime.Learning.digest({
          cellKey: lineageCellKey, rootIndex, outcomeIndex
        }),
        decisionPly: 0,
        decisionSource: 'actual_decision',
        features,
        outcome,
        pairId: 'r494-v4-test-pair-' + rootIndex,
        scenarioId: 'r494-v4-test-scenario-' + rootIndex,
        initialStateSha256: scenario.initialStateSha256,
        initialStateSnapshot: structuredClone(scenario.initialState),
        terminalStateSha256: runtime.Learning.digest({
          terminal: true, rootIndex, outcomeIndex
        }),
        simulatorVersion: scenario.simulatorVersion,
        deterministicNoLuck: true
      });
    }
  }
  if (mutateFirst) mutateFirst(rollouts);
  return rollouts;
}

function makeTrainingModelEntry(rollouts) {
  const model = runtime.Learning.trainWpr({
    rollouts,
    featureNames: rolloutFeatureNames,
    policyId: lineagePolicy.id,
    policyVersion: lineagePolicy.version,
    policyConfigSha256: lineagePolicy.configSha256,
    epochs: lock.budgets.wprFit.epochs,
    learningRate: lock.budgets.wprFit.learningRate,
    lambda: lock.budgets.wprFit.lambda
  });
  return {
    disposition: 'trained_development_only_uncalibrated',
    metricsScope: 'training_partition_in_sample_fit_summary_only',
    model,
    rolloutCount: rollouts.length,
    rollouts
  };
}

const eligiblePolicyRows = makeReceiptBackedRollouts(12);
const eligiblePolicyEntry = makeTrainingModelEntry(eligiblePolicyRows);
assert.equal(selectionRunner.validateTrainingModelRows(
  lineageCell,
  lineagePolicyKey,
  eligiblePolicyEntry,
  checkedLineageLockCell,
  lineageManifestCell,
  runtime,
  featureProviderIdentity,
  rootInventory
), true);

const elevenClusterRows = makeReceiptBackedRollouts(11);
const elevenClusterEntry = makeTrainingModelEntry(elevenClusterRows);
assert.throws(() => selectionRunner.validateTrainingModelRows(
  lineageCell,
  lineagePolicyKey,
  elevenClusterEntry,
  checkedLineageLockCell,
  lineageManifestCell,
  runtime,
  featureProviderIdentity,
  rootInventory
), error => error.code === 'R494_MODEL_SELECTION_INDEPENDENT_TRAINING_CLUSTER_FLOOR');

const mismatchedReceiptRows = makeReceiptBackedRollouts(12, rows => {
  rows[0].sourceRootIdentitySha256 = trainingRootScenariosByCell
    .get(lineageCellKey)[12].sourceRootIdentitySha256;
});
const mismatchedReceiptEntry = makeTrainingModelEntry(mismatchedReceiptRows);
assert.throws(() => selectionRunner.validateTrainingModelRows(
  lineageCell,
  lineagePolicyKey,
  mismatchedReceiptEntry,
  checkedLineageLockCell,
  lineageManifestCell,
  runtime,
  featureProviderIdentity,
  rootInventory
), error => error.code === 'R494_MODEL_SELECTION_TRAINING_ROW_LINEAGE_MISMATCH');

// Build the actual frozen pre-read shortlist from one trained policy and one
// explicitly blocked policy. The plan must retain the blocker instead of
// silently dropping that policy from the cell's evidence summary.
const blockedPolicy = lineageLockCell.policies.B;
const blockedPolicyKey = blockedPolicy.id + '@' + blockedPolicy.version + ':' + blockedPolicy.configSha256;
const shortlistTrainingCore = Object.assign({}, receiptCore, {
  cells: lock.cells.map(lockCell => {
    const isLineageCell = lockCell.cellKey === lineageCellKey;
    const wpr = isLineageCell ? {
      [lineagePolicyKey]: eligiblePolicyEntry,
      [blockedPolicyKey]: {
        disposition: 'NOT_QUALIFIED',
        blocker: {
          code: 'SELFPLAY_WPR_TRAINING_RECEIPTS_INSUFFICIENT',
          message: 'Synthetic test blocked policy fixture; no training model is admitted.'
        },
        rolloutCount: 0,
        decisiveCount: 0,
        rootClusterCount: 0
      }
    } : {};
    return {
      populationId: lockCell.populationContract.populationId,
      matchMode: lockCell.populationContract.matchMode,
      populationContract: {
        contract: lockCell.populationContract,
        sha256: lockCell.populationContractSha256
      },
      wpr
    };
  })
});
const shortlistTraining = Object.assign({}, shortlistTrainingCore, {
  receiptSha256: runtime.Learning.digest(shortlistTrainingCore)
});
assert.equal(selectionRunner.validatePrerequisites(shortlistTraining, lock, runtime), true);
const shortlist = selectionRunner.buildCandidateShortlist(shortlistTraining, lock, runtime);
assert.equal(shortlist.policyGroupCount, 1);
const lineageSummary = shortlist.cellSummaries.find(row => row.cellKey === lineageCellKey);
assert.equal(lineageSummary.policyGroupCount, 1);
assert.equal(lineageSummary.policyDispositions.length, 2);
assert.equal(lineageSummary.policyDispositions.find(row => row.policyKey === lineagePolicyKey).disposition,
  'READY_FOR_MODEL_SELECTION');
const blockedSummary = lineageSummary.policyDispositions.find(row => row.policyKey === blockedPolicyKey);
assert.equal(blockedSummary.disposition, 'NOT_QUALIFIED');
assert.equal(blockedSummary.blocker.code, 'SELFPLAY_WPR_TRAINING_RECEIPTS_INSUFFICIENT');

// The separately versioned preselection gate must reconcile all six cells and
// both preregistered policies per cell. Only actual, receipt-bound >=12-cluster
// policies are eligible; blocked and unrun policies remain explicit.
assert.equal(shortlistTraining.runnerSourceSha256,
  lock.sourceSha256['scripts/run_stage_d_training.js']);
const preselectionGate = selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, shortlist, runtime
);
assert.equal(preselectionGate.schema, 'veyra.plan07.stage_d.preselection_gate.r494_v4.v1');
assert.equal(preselectionGate.status, 'passed_with_explicit_policy_dispositions');
assert.equal(preselectionGate.protocolVersion, 'r557.4');
assert.equal(preselectionGate.trainingRootCount, 20);
assert.equal(preselectionGate.minimumIndependentSourceClustersPerPolicy, 12);
assert.equal(preselectionGate.cellCount, 6);
assert.equal(preselectionGate.policyDispositionCount, 12);
assert.equal(preselectionGate.readyPolicyCount, 1);
assert.equal(preselectionGate.notQualifiedPolicyCount, 1);
assert.equal(preselectionGate.notRunPolicyCount, 10);
const blockedGateDisposition = preselectionGate.cells.find(row => row.cellKey === lineageCellKey)
  .policyDispositions.find(row => row.policyKey === blockedPolicyKey);
assert.equal(blockedGateDisposition.rolloutCount, 0);
assert.equal(Object.hasOwn(blockedGateDisposition, 'trainingRolloutCount'), false);
const unrunGateDisposition = preselectionGate.cells.flatMap(row => row.policyDispositions)
  .find(row => row.disposition === 'NOT_RUN');
assert.ok(unrunGateDisposition);
for (const field of ['blocker', 'rolloutCount', 'decisiveCount', 'rootClusterCount']) {
  assert.equal(Object.prototype.hasOwnProperty.call(unrunGateDisposition, field), true,
    'unrun policy dispositions explicitly serialize ' + field);
  assert.equal(unrunGateDisposition[field], null,
    'unrun policy dispositions preserve explicit null ' + field);
}
assert.equal(preselectionGate.cells.find(row => row.cellKey === lineageCellKey)
  .policyDispositions.find(row => row.policyKey === lineagePolicyKey).trainingClusterCount, 12);
assert.equal(preselectionGate.cells.find(row => row.cellKey === lineageCellKey)
  .policyDispositions.find(row => row.policyKey === lineagePolicyKey).trainingRootIdentities.length, 12);
assert.equal(preselectionGate.selectionPartitionRead, false);
assert.equal(preselectionGate.selectionRootsGenerated, false);
assert.equal(preselectionGate.attemptReserved, false);
assert.equal(preselectionGate.calibrationPartitionRead, false);
assert.equal(preselectionGate.finalTestPartitionRead, false);
assert.equal(preselectionGate.modelQualification, 'not_qualified');
assert.equal(preselectionGate.gateSha256, runtime.Learning.digest((({ gateSha256, ...core }) => core)(preselectionGate)));

// PR validation cannot mint a trusted-run capability from synthetic receipt
// JSON. Only the protected-main training workflow can produce the signed file.
const effectsModule = require('../src/core/effects.js');
const originalMakeCombatant = effectsModule.makeCombatant;
let rejectedGateRootCalls = 0;
try {
  const savedOidcRequestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const savedOidcRequestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  effectsModule.makeCombatant = (...args) => {
    rejectedGateRootCalls += 1;
    return originalMakeCombatant(...args);
  };
  try {
    assert.throws(() => rootSource.authorizeR557V4ModelSelection(
      shortlistTraining, lock, preselectionGate, shortlist
    ), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_REQUIRED',
    'a fully self-generated copied receipt chain without a current-run OIDC token cannot mint selection authority');
  } finally {
    if (savedOidcRequestUrl !== undefined) process.env.ACTIONS_ID_TOKEN_REQUEST_URL = savedOidcRequestUrl;
    if (savedOidcRequestToken !== undefined) process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = savedOidcRequestToken;
  }
} finally {
  effectsModule.makeCombatant = originalMakeCombatant;
}
assert.equal(rejectedGateRootCalls, 0,
  'unattested synthetic training receipts must reject before any root generation');

const savedOidcRequestUrlForEndpointTest = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const savedOidcRequestTokenForEndpointTest = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
process.env.ACTIONS_ID_TOKEN_REQUEST_URL = 'https://attacker.invalid/oidc';
process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = 'contract-token-not-sent';
assert.throws(() => rootSource.authorizeR557V4ModelSelection(
  shortlistTraining, lock, preselectionGate, shortlist
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_ENDPOINT_INVALID',
'caller-controlled OIDC endpoints outside GitHub Actions must be rejected before network access');
if (savedOidcRequestUrlForEndpointTest !== undefined) process.env.ACTIONS_ID_TOKEN_REQUEST_URL = savedOidcRequestUrlForEndpointTest;
else delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
if (savedOidcRequestTokenForEndpointTest !== undefined) process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = savedOidcRequestTokenForEndpointTest;
else delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
assert.throws(() => rootSource.getFinalTestSeedInventory('r557.4', {}, {}),
  error => error.code === 'R557_V4_FINAL_TEST_WORKFLOW_NOT_CONFIGURED',
  'final-test seed identities remain undisclosed without a dedicated current-run workflow');
assert.throws(() => rootSource.getModelSelectionSeedInventory('r557.4', preselectionGate),
  error => error.code === 'R557_MODEL_SELECTION_AUTHORIZATION_REQUIRED',
  'a self-hashed plain preselection gate cannot mint or reuse a source inventory capability');
assert.throws(() => rootSource.getModelSelectionSeedInventory('r557.4', Object.freeze({})),
  error => error.code === 'R557_MODEL_SELECTION_AUTHORIZATION_REQUIRED',
  'a copied or caller-created token cannot mint or reuse a source inventory capability');

// A caller can recompute a public digest after changing gate metadata, but
// cannot bind that metadata to the immutable training receipt/lock. Reject this
// before the verifier regenerates any training source or population roots.
const forgedGate = structuredClone(preselectionGate);
forgedGate.trainingReceiptSha256 = '0'.repeat(64);
const forgedGateCore = { ...forgedGate };
delete forgedGateCore.gateSha256;
forgedGate.gateSha256 = runtime.Learning.digest(forgedGateCore);
let rejectedForgedGateRootCalls = 0;
try {
  effectsModule.makeCombatant = (...args) => {
    rejectedForgedGateRootCalls += 1;
    return originalMakeCombatant(...args);
  };
  assert.throws(() => rootSource.authorizeR557V4ModelSelection(
    shortlistTraining, lock, forgedGate, shortlist
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_GATE_BINDING_MISMATCH',
  'a self-resealed gate cannot claim a different training receipt');
} finally {
  effectsModule.makeCombatant = originalMakeCombatant;
}
assert.equal(rejectedForgedGateRootCalls, 0,
  'a forged receipt/gate binding must reject before any root can be regenerated');
const malformedInventoryGate = structuredClone(preselectionGate);
malformedInventoryGate.gateSha256 = '0'.repeat(64);
assert.throws(() => rootSource.authorizeR557V4ModelSelection(
  shortlistTraining, lock, malformedInventoryGate, shortlist
), error => error.code === 'R557_PRESELECTION_GATE_INVALID');

// A declared cell cannot drop one policy disposition or substitute a partial
// root/cluster lineage, even if the synthetic fixture still contains a model.
const incompleteGateShortlist = structuredClone(shortlist);
incompleteGateShortlist.cellSummaries.find(row => row.cellKey === lineageCellKey)
  .policyDispositions.pop();
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, incompleteGateShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CELL_BINDING_MISMATCH');

const underFloorGateShortlist = structuredClone(shortlist);
const underFloorGatePolicy = underFloorGateShortlist.cellSummaries
  .find(row => row.cellKey === lineageCellKey).policyDispositions
  .find(row => row.policyKey === lineagePolicyKey);
underFloorGatePolicy.trainingClusterCount = 11;
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, underFloorGateShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_POLICY_LINEAGE_INVALID');

const wrongCandidateDescriptorShortlist = structuredClone(shortlist);
const wrongCandidateDescriptorGroup = wrongCandidateDescriptorShortlist.candidateGroups
  .find(group => group.descriptor.cellKey === lineageCellKey
    && group.descriptor.policyKey === lineagePolicyKey);
wrongCandidateDescriptorGroup.candidates[0].descriptor.featureNamesSha256 =
  runtime.Learning.digest('forged feature names identity');
wrongCandidateDescriptorGroup.descriptor.candidateSetSha256 = runtime.Learning.digest(
  wrongCandidateDescriptorGroup.candidates.map(candidate => candidate.descriptor)
);
const wrongCandidateGroupCore = { ...wrongCandidateDescriptorGroup.descriptor };
delete wrongCandidateGroupCore.groupSha256;
wrongCandidateDescriptorGroup.descriptor.groupSha256 = runtime.Learning.digest(wrongCandidateGroupCore);
wrongCandidateDescriptorShortlist.candidateManifestSha256 = runtime.Learning.digest(
  wrongCandidateDescriptorShortlist.candidateGroups
    .map(group => group.descriptor)
);
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, wrongCandidateDescriptorShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CANDIDATE_DESCRIPTOR_DIGEST_MISMATCH');

const wrongBaselineFlagShortlist = structuredClone(shortlist);
const wrongBaselineGroup = wrongBaselineFlagShortlist.candidateGroups
  .find(group => group.descriptor.cellKey === lineageCellKey
    && group.descriptor.policyKey === lineagePolicyKey);
wrongBaselineGroup.candidates[0].descriptor.baselineCandidate =
  !wrongBaselineGroup.candidates[0].descriptor.baselineCandidate;
const wrongBaselineDescriptorCore = { ...wrongBaselineGroup.candidates[0].descriptor };
delete wrongBaselineDescriptorCore.candidateSha256;
wrongBaselineGroup.candidates[0].descriptor.candidateSha256 =
  runtime.Learning.digest(wrongBaselineDescriptorCore);
wrongBaselineGroup.descriptor.candidateSetSha256 = runtime.Learning.digest(
  wrongBaselineGroup.candidates.map(candidate => candidate.descriptor)
);
wrongBaselineGroup.descriptor.candidates = wrongBaselineGroup.candidates.map(candidate => candidate.descriptor);
const wrongBaselineGroupCore = { ...wrongBaselineGroup.descriptor };
delete wrongBaselineGroupCore.groupSha256;
wrongBaselineGroup.descriptor.groupSha256 = runtime.Learning.digest(wrongBaselineGroupCore);
wrongBaselineFlagShortlist.candidateManifestSha256 = runtime.Learning.digest(
  wrongBaselineFlagShortlist.candidateGroups.map(group => group.descriptor)
);
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, wrongBaselineFlagShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CANDIDATE_BASELINE_FLAG_MISMATCH');

const mismatchedCandidateModelShortlist = structuredClone(shortlist);
const mismatchedCandidateModelGroup = mismatchedCandidateModelShortlist.candidateGroups
  .find(group => group.descriptor.cellKey === lineageCellKey
    && group.descriptor.policyKey === lineagePolicyKey);
mismatchedCandidateModelGroup.candidates[0].model.coefficients[0] += 0.5;
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, mismatchedCandidateModelShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CANDIDATE_MODEL_BINDING_MISMATCH');

const forgedCandidateManifestShortlist = structuredClone(shortlist);
forgedCandidateManifestShortlist.candidateManifestSha256 =
  runtime.Learning.digest('forged candidate manifest');
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, forgedCandidateManifestShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CANDIDATE_MANIFEST_DIGEST_MISMATCH');

const wrongClusterMapShortlist = structuredClone(shortlist);
const wrongClusterMapPolicy = wrongClusterMapShortlist.cellSummaries
  .find(row => row.cellKey === lineageCellKey).policyDispositions
  .find(row => row.policyKey === lineagePolicyKey);
wrongClusterMapPolicy.trainingRootIdentities[0].cluster = 'forged-cluster-not-in-manifest';
wrongClusterMapPolicy.trainingRootIdentitiesSha256 = runtime.Learning.digest(
  wrongClusterMapPolicy.trainingRootIdentities
);
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, wrongClusterMapShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_ROOT_CLUSTER_MAP_MISMATCH');

const wrongRunnerSourceReceipt = structuredClone(shortlistTraining);
wrongRunnerSourceReceipt.runnerSourceSha256 = runtime.Learning.digest('different training runner');
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  wrongRunnerSourceReceipt, lock, shortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_TRAINING_RUNNER_SOURCE_MISMATCH');

const missingBlockedReasonShortlist = structuredClone(shortlist);
const missingBlockedReason = missingBlockedReasonShortlist.cellSummaries
  .find(row => row.cellKey === lineageCellKey).policyDispositions
  .find(row => row.policyKey === blockedPolicyKey);
missingBlockedReason.reasonCode = '';
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, missingBlockedReasonShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_BLOCKED_DISPOSITION_INVALID');

// Instrument RootSource so a regression to the full-manifest API fails. The
// successful plan must request the 20-row training projection first and the
// 12-row model-selection projection only with its passed, digest-bound gate.
function instrumentRootSource(reads) {
  const instrumented = Object.create(rootSource);
  Object.defineProperties(instrumented, {
    getTrainingSeedInventory: {
      value: (...args) => {
        reads.push('training-only');
        return rootSource.getTrainingSeedInventory(...args);
      }
    },
    getModelSelectionSeedInventory: {
      value: (...args) => {
        reads.push('model-selection-after-gate');
        return rootSource.getModelSelectionSeedInventory(...args);
      }
    },
    getSeedManifest: {
      value: () => {
        reads.push('full-manifest');
        throw new Error('R557.4 selection planning must not call the full seed-manifest API');
      }
    }
  });
  return instrumented;
}
const planReads = [];
const instrumentedRuntime = Object.assign({}, runtime, {
  RootSource: instrumentRootSource(planReads)
});
assert.throws(() => selectionRunner.buildSelectionPlan(
  shortlistTraining, lock, instrumentedRuntime
), error => error.code === 'R557_TRAINING_ATTESTATION_REQUIRED',
'read-only PR planning refuses synthetic receipts before requesting selection inventory');
assert.deepEqual(planReads, ['training-only']);

// A receipt-bound but wrong runner identity fails the preselection gate after
// the training-only read. It must never request the model-selection inventory.
const wrongRunnerTrainingCore = Object.assign({}, shortlistTraining, {
  runnerSourceSha256: runtime.Learning.digest('different training runner source')
});
delete wrongRunnerTrainingCore.receiptSha256;
const wrongRunnerTraining = Object.assign({}, wrongRunnerTrainingCore, {
  receiptSha256: runtime.Learning.digest(wrongRunnerTrainingCore)
});
const rejectedPlanReads = [];
const rejectedRuntime = Object.assign({}, runtime, {
  RootSource: instrumentRootSource(rejectedPlanReads)
});
assert.throws(() => selectionRunner.buildSelectionPlan(wrongRunnerTraining, lock, rejectedRuntime),
  error => error.code === 'R494_PRESELECTION_GATE_TRAINING_RUNNER_SOURCE_MISMATCH');
assert.deepEqual(rejectedPlanReads, ['training-only']);

assert.equal(selectionRunner.PLAN_SCHEMA || 'veyra.plan07.stage_d.model_selection_plan.r494_v4.v1',
  'veyra.plan07.stage_d.model_selection_plan.r494_v4.v1');
assert.throws(() => selectionRunner.validateSelectionSeedInventory({
  schema: 'veyra.plan07.simulator_root_seed_inventory.r557.v4.model_selection.v1',
  splitPartitionScope: 'model_selection',
  seeds: []
}, lock, runtime), error => error.code === 'R494_MODEL_SELECTION_SEED_MANIFEST_INVALID');
assert.equal(selectionRunner.ATTEMPT_SCHEMA,
  'veyra.plan07.stage_d.model_selection_attempt.r494_v4.v1');
assert.equal(selectionRunner.RECEIPT_SCHEMA,
  'veyra.plan07.stage_d.model_selection_receipt.r494_v4.v1');

// The dedicated v4 command rejects implicit partition reads and malformed
// commands before any attempt marker or selection-root generation.
const selectionCli = path.join(ROOT, 'scripts/run_stage_d_model_selection_r557_v4.js');
const implicitSelection = spawnSync(process.execPath, [selectionCli], {
  cwd: ROOT, encoding: 'utf8', timeout: 15000
});
assert.equal(implicitSelection.error, undefined);
assert.equal(implicitSelection.status, 2);
assert.match(implicitSelection.stderr, /requires an explicit/i);

const malformedSelection = spawnSync(process.execPath, [selectionCli, '--not-a-command'], {
  cwd: ROOT, encoding: 'utf8', timeout: 15000
});
assert.equal(malformedSelection.error, undefined);
assert.equal(malformedSelection.status, 1);
assert.match(malformedSelection.stderr, /R494_MODEL_SELECTION_ARGUMENT_INVALID/);


// The GitHub workflow is part of the R494 one-shot boundary. Keep its global
// reservation, trusted execution trigger and reserve-before-execute ordering
// under the same registered contract as the runner and split gate.
const fs = require('node:fs');
const selectionWorkflow = fs.readFileSync(
  path.join(ROOT, '.github/workflows/plan07-stage-d-model-selection.yml'),
  'utf8'
);
const pullRequestJobStart = selectionWorkflow.indexOf('  pull-request-validation:');
const executeJobStart = selectionWorkflow.indexOf('  execute-model-selection:');
assert.notEqual(pullRequestJobStart, -1, 'read-only pull-request validation job must exist');
assert.notEqual(executeJobStart, -1, 'trusted execution job must exist');
assert.ok(pullRequestJobStart < executeJobStart,
  'the read-only PR job must remain separate from the trusted execution job');
const pullRequestJob = selectionWorkflow.slice(pullRequestJobStart, executeJobStart);
const executeJob = selectionWorkflow.slice(executeJobStart);

const selectionConcurrency = selectionWorkflow.slice(0, selectionWorkflow.indexOf('jobs:'));
assert.ok(selectionConcurrency.includes("github.event_name == 'pull_request'"),
  'the read-only PR validation path has an explicit concurrency branch');
assert.ok(selectionConcurrency.includes("format('veyra-r557-v4-model-selection-pr-{0}', github.event.pull_request.number)"),
  'parallel PR validation uses the PR number and cannot cancel a different PR validation run');
assert.ok(selectionConcurrency.includes("'veyra-r557-v4-model-selection-once'"),
  'non-PR execution keeps the single globally serialized one-shot key');
assert.match(selectionConcurrency, /cancel-in-progress:\s*false/,
  'neither PR validation nor the protected one-shot execution can cancel a prior run');
assert.match(selectionWorkflow,
  /workflow_run:\s*\n\s+workflows:\s*\[\s*"VEYRA preregistered model training and evaluation"\s*\]\s*\n\s+types:\s*\[completed\]\s*\n\s+branches:\s*\[main\]/,
  'automatic execution must be driven only by a completed main training workflow');
assert.match(pullRequestJob,
  /if:\s*\$\{\{\s*github\.event_name\s*==\s*'pull_request'\s*\}\}/,
  'pull-request validation must remain a separate read-only job');
assert.match(pullRequestJob, /permissions:\s*\n\s+actions:\s*read\s*\n\s+contents:\s*read/,
  'PR validation must not receive write permissions');
assert.doesNotMatch(pullRequestJob, /--reserve|--execute(?:\s|\\)/,
  'PR validation must never reserve or execute model-selection roots');
assert.match(executeJob,
  /if:\s*\$\{\{\s*github\.ref\s*==\s*'refs\/heads\/main'[\s\S]*github\.event_name\s*!=\s*'pull_request'[\s\S]*workflow_run\.conclusion\s*==\s*'success'/,
  'root execution must be restricted to protected main and successful training completion');

const guardIndex = executeJob.indexOf('name: Reject an already-reserved selection tag or artifact');
const planIndex = executeJob.indexOf('--prepare-plan');
const reserveIndex = executeJob.indexOf('name: Reserve the one-shot attempt before generating any selection root');
const markerIndex = executeJob.indexOf('name: Publish the global no-repeat attempt marker');
const tagIndex = executeJob.indexOf('name: Create permanent one-shot reservation tag');
const executeIndex = executeJob.indexOf('name: Execute only the frozen model-selection partition');
assert.ok(guardIndex >= 0 && guardIndex < planIndex,
  'the global tag/artifact absence check must run before model-selection preflight');
assert.ok(planIndex >= 0 && planIndex < reserveIndex,
  'the non-root plan must be frozen before reserving the one-shot attempt');
assert.ok(reserveIndex >= 0 && reserveIndex < markerIndex
    && markerIndex < tagIndex && tagIndex < executeIndex,
  'the immutable marker and permanent tag must be published before selection roots execute');

const guardBlock = executeJob.slice(guardIndex, executeJob.indexOf('      - name:', guardIndex + 1));
assert.match(guardBlock, /TAG_HTTP_STATUS/);
assert.match(guardBlock, /404[\s\S]*R494 selection tag is confirmed absent/);
assert.match(guardBlock, /200[\s\S]*already exists[\s\S]*refusing a second/);
assert.match(guardBlock, /EXISTING=[\s\S]*veyra-plan07-r557-v4-selection-attempt-r494/);
assert.match(guardBlock, /if\s+\[\[\s+-n\s+"\$EXISTING"\s+\]\]/,
  'an existing non-expired reservation artifact must fail closed');
const markerBlock = executeJob.slice(markerIndex, tagIndex);
assert.match(markerBlock,
  /name:\s*veyra-plan07-r557-v4-selection-attempt-r494[\s\S]*retention-days:\s*90/,
  'the global attempt marker must be retained immutably');
const tagBlock = executeJob.slice(tagIndex, executeIndex);
assert.match(tagBlock,
  /refs\/tags\/veyra-plan07-r557-v4-model-selection-r494-once/,
  'the permanent global one-shot tag must be created before execution');
assert.match(executeJob.slice(executeIndex),
  /run_stage_d_model_selection_r557_v4\.js[\s\S]*--execute/,
  'the only production selection-root command must occur after reservation');

// Check the actual trusted-job CLI arguments, not only step-name ordering.
// A duplicated reserve/execute command could otherwise attempt a second
// global reservation or consume the selection partition more than once.
const trustedCommandLines = executeJob.split(/\r?\n/).map(line =>
  line.trim().replace(/\\\s*$/, '').trim()
);
assert.equal(trustedCommandLines.filter(line => line === '--reserve').length, 1,
  'the trusted job must issue exactly one model-selection reservation command');
assert.equal(trustedCommandLines.filter(line => line === '--execute').length, 1,
  'the trusted job must execute the one-shot selection partition exactly once');
assert.ok(trustedCommandLines.indexOf('--reserve') < trustedCommandLines.indexOf('--execute'),
  'the unique one-shot reservation argument must precede the unique execute argument');

process.stdout.write('R557 v4 model-selection prerequisite contract passed\n');
