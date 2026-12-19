'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');

const readinessHelper = require('../.github/scripts/r557-v4-training-artifact-readiness.cjs');
const readinessWorkflowSource = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'plan07-stage-d-model-selection.yml'), 'utf8');
const readinessStepIndex = readinessWorkflowSource.indexOf(
  '- name: Require exact-run R557.4 training artifacts before model selection');
const reservationStepIndex = readinessWorkflowSource.indexOf(
  '- name: Reject an already-reserved selection tag or artifact');
assert.ok(readinessStepIndex >= 0 && reservationStepIndex > readinessStepIndex,
  'exact upstream artifact readiness must gate the selection reservation workflow');
assert.ok(readinessWorkflowSource.includes('r557-v4-training-artifact-readiness.cjs'),
  'the selection workflow must execute the tested readiness resolver');

const selectionRunnerSource = fs.readFileSync(
  path.join(ROOT, 'scripts', 'run_stage_d_model_selection.js'), 'utf8');
const reserveCliStart = selectionRunnerSource.indexOf('function reserveAndWriteMarker(args)');
const reserveCliEnd = selectionRunnerSource.indexOf('function reserveAndExecute(args)', reserveCliStart);
assert.ok(reserveCliStart >= 0 && reserveCliEnd > reserveCliStart,
  'the exported reservation helper must remain behind the maintained CLI boundary');
const reserveCliSource = selectionRunnerSource.slice(reserveCliStart, reserveCliEnd);
assert.ok(reserveCliSource.includes(
  'const frozenPlan = validateSelectionPlan(plan, training, lock, runtime, args.training);'
), 'the CLI must retain the private capability issued while rebuilding the persisted frozen plan');
assert.ok(reserveCliSource.includes(
  'reserveSelectionAttempt(frozenPlan, args.attemptMarker, runtime)'
), 'attempt reservation must receive the exact rebuilt source-authorized plan object');

const executeCliStart = reserveCliEnd;
const executeCliEnd = selectionRunnerSource.indexOf('function parseArgs(argv)', executeCliStart);
assert.ok(executeCliEnd > executeCliStart,
  'the selection execute CLI boundary must remain available for contract inspection');
const executeCliSource = selectionRunnerSource.slice(executeCliStart, executeCliEnd);
assert.ok(executeCliSource.includes(
  'const frozenPlan = validateSelectionPlan(plan, training, lock, runtime, args.training);'
), 'the execute CLI must retain the private capability issued while rebuilding the persisted frozen plan');
assert.ok(executeCliSource.includes(
  'validateAttemptMarker(marker, frozenPlan, runtime)'
), 'marker validation must receive the exact rebuilt source-authorized plan object');
assert.ok(executeCliSource.includes(
  'executeSelection(training, lock, frozenPlan, marker, args.output, api, runtime, args.training)'
), 'selection execution must receive that same validated plan instance');

const selectionCapabilityStart = selectionRunnerSource.indexOf(
  'function getR557V4SelectionTrainingAuthorization('
);
const selectionCapabilityEnd = selectionRunnerSource.indexOf(
  'function validateSelectionPlan(', selectionCapabilityStart
);
assert.ok(selectionCapabilityStart >= 0 && selectionCapabilityEnd > selectionCapabilityStart,
  'selection root authorization must remain attached to a private plan capability');
const selectionCapabilitySource = selectionRunnerSource.slice(
  selectionCapabilityStart, selectionCapabilityEnd
);
assert.ok(selectionCapabilitySource.includes(
  'verifyR557V4SelectionPlanIntegrity(plan, runtime)'
), 'reservation capability lookup must call the live plan-integrity verifier');
const selectionIntegrityStart = selectionRunnerSource.indexOf(
  'function verifyR557V4SelectionPlanIntegrity('
);
const selectionIntegrityEnd = selectionRunnerSource.indexOf(
  'function getR557V4SelectionTrainingAuthorization(', selectionIntegrityStart
);
assert.ok(selectionIntegrityStart >= 0 && selectionIntegrityEnd > selectionIntegrityStart,
  'the selection plan-integrity verifier must remain a separate maintained boundary');
assert.ok(selectionRunnerSource.slice(selectionIntegrityStart, selectionIntegrityEnd).includes(
  'runtime.Learning.digest(core) !== requireSha(plan.planSha256, \'planSha256\')'
), 'the plan-integrity verifier must reproduce the canonical selection digest');


assert.ok(selectionRunnerSource.includes(
  'getR557V4SelectionTrainingAuthorization(plan, runtime)'
), 'reservation helpers must consume the source capability through the digest-validating authorization boundary');

assert.ok(selectionRunnerSource.includes(
  "requireR557V4SelectionPlanCapability(plan, 'model-selection attempt reservation', runtime)"
), 'attempt reservation must verify plan integrity before writing the marker');
assert.ok(selectionRunnerSource.includes(
  "requireR557V4SelectionPlanCapability(plan, 'model-selection attempt validation', runtime)"
), 'attempt validation must verify plan integrity before accepting the marker');




{
  const sha = 'a'.repeat(40);
  const latestRun = {
    id: 123456789,
    workflow_id: '447957755',
    head_branch: 'main',
    head_sha: sha,
    status: 'completed',
    conclusion: 'success'
  };
  const artifacts = [
    {
      name: 'veyra-plan07-r557-v4-training-' + sha,
      expired: false,
      size_in_bytes: 128,
      workflow_run: { id: 123456789 }
    },
    {
      name: 'veyra-plan07-r557-v4-training-preregistration-' + sha,
      expired: false,
      size_in_bytes: 128,
      workflow_run: { id: 123456789 }
    }
  ];
  const ready = readinessHelper.resolveR557V4TrainingArtifactReadiness({
    eventName: 'workflow_dispatch',
    latestRun,
    artifacts
  });
  assert.equal(ready.ready, true);
  assert.equal(ready.upstreamRunId, '123456789');
  assert.equal(ready.selectionRootsRead, false);

  const missingRunIdentity = readinessHelper.resolveR557V4TrainingArtifactReadiness({
    eventName: 'workflow_dispatch',
    latestRun,
    artifacts: artifacts.map((artifact, index) => index === 0
      ? { ...artifact, workflow_run: undefined } : artifact)
  });
  assert.equal(missingRunIdentity.ready, false,
    'artifact without workflow_run.id must not satisfy exact-run readiness');

  const wrongEventRun = readinessHelper.resolveR557V4TrainingArtifactReadiness({
    eventName: 'workflow_run',
    latestRun,
    eventRun: { ...latestRun, id: 123456788 },
    artifacts
  });
  assert.equal(wrongEventRun.ready, false,
    'a completion event for a different training run must fail closed');

  const expiredArtifact = readinessHelper.resolveR557V4TrainingArtifactReadiness({
    eventName: 'workflow_dispatch',
    latestRun,
    artifacts: artifacts.map((artifact, index) => index === 1
      ? { ...artifact, expired: true } : artifact)
  });
  assert.equal(expiredArtifact.ready, false,
    'expired upstream artifacts must not satisfy readiness');

  const mismatchedArtifactRun = readinessHelper.resolveR557V4TrainingArtifactReadiness({
    eventName: 'workflow_dispatch',
    latestRun,
    artifacts: artifacts.map((artifact, index) => index === 0
      ? { ...artifact, workflow_run: { id: 123456788 } } : artifact)
  });
  assert.equal(mismatchedArtifactRun.ready, false,
    'an artifact from another workflow run must not satisfy readiness');
}

process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
require('../training/pipeline/engine_selfplay_learning.js');
require('../training/wpr/engine_selfplay_wpr_population.js');
const rootSourceModulePath = require.resolve('../training/pipeline/engine_simulator_root_source.js');
const rootSourceModule = require(rootSourceModulePath);
// The production export is frozen with non-configurable method properties.
// Wrap a mutable shallow façade so this test can override only the two root
// generators (and fixture-only authorization) without violating Proxy get
// invariants or mutating the production module object.
const rootSourceFacade = Object.assign({}, rootSourceModule);
const sourceRootGeneratorCalls = { count: 0 };
const populationRootGeneratorCalls = { count: 0 };
const rootSource = new Proxy(rootSourceFacade, {
  get(target, property, receiver) {
    if (property === 'generateSourceRoot') return () => {
      sourceRootGeneratorCalls.count += 1;
      throw new Error('R557.4 source-root generation is forbidden in PR validation');
    };
    if (property === 'generatePopulationRoot') return () => {
      populationRootGeneratorCalls.count += 1;
      throw new Error('R557.4 population-root generation is forbidden in PR validation');
    };
    return Reflect.get(target, property, receiver);
  }
});
// SelectionRunner.loadModules() resolves RootSource with require(). Replace
// only this test process's cached export so every normal module-loader path
// sees the guarded API; the frozen production module itself remains unchanged.
require.cache[rootSourceModulePath].exports = rootSource;

const trainingRunner = require('../scripts/run_stage_d_training.js');
const selectionRunner = require('../scripts/run_stage_d_model_selection.js');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const lock = trainingRunner.createTrainingRunLock(api);
const runtime = selectionRunner.loadModules();
assert.strictEqual(runtime.RootSource, rootSource,
  'the selection runner must receive the guarded RootSource module in PR validation');

{
  const planCore = {
    schema: selectionRunner.PLAN_SCHEMA,
    modelSelectionSeeds: [{ seedId: 'selection-a', seed: 11 }],
    cells: [{ policies: ['candidate-a'] }]
  };
  const issuedPlanShape = Object.freeze({
    ...planCore,
    planSha256: runtime.Learning.digest(planCore)
  });
  assert.equal(selectionRunner.verifyR557V4SelectionPlanIntegrity(issuedPlanShape, runtime), true,
    'the issued-plan integrity validator admits an unchanged nested plan');
  issuedPlanShape.cells[0].policies[0] = 'mutated-candidate';
  assert.throws(
    () => selectionRunner.verifyR557V4SelectionPlanIntegrity(issuedPlanShape, runtime),
    error => error.code === 'R494_MODEL_SELECTION_PLAN_DIGEST_MISMATCH',
    'mutating a nested plan value after shallow freeze invalidates the issued selection plan'
  );
}


{
  // Exported R557.4 reservation helpers accept only the exact frozen plan
  // object issued by buildSelectionPlan after protected-main receipt
  // authorization. Copying its public digest/receipt fields is not authority.
  const forgedPlan = Object.freeze({
    schema: selectionRunner.PLAN_SCHEMA,
    status: 'frozen_pre_read',
    evidenceScope: 'engine_simulator',
    observedSourceMatchClusterCount: 0,
    observedGameWprQualification: 'NOT_QUALIFIED',
    planSha256: 'a'.repeat(64),
    trainingReceiptSha256: 'b'.repeat(64),
    trainingLockSha256: 'c'.repeat(64),
    sourceCommit: 'd'.repeat(40)
  });
  const attemptTempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'veyra-r494-v4-plan-capability-')
  );
  const markerPath = path.join(attemptTempDirectory, 'selection-attempt.json');
  try {
    assert.throws(
      () => selectionRunner.reserveSelectionAttempt(forgedPlan, markerPath, {}),
      error => error.code === 'R557_MODEL_SELECTION_AUTHORIZATION_REQUIRED',
      'a caller-created frozen-plan-shaped object cannot reserve model selection'
    );
    assert.equal(fs.existsSync(markerPath), false,
      'an unissued plan must be rejected before any local selection marker is written');

    assert.throws(
      () => selectionRunner.validateAttemptMarker({}, forgedPlan, {}),
      error => error.code === 'R557_MODEL_SELECTION_AUTHORIZATION_REQUIRED',
      'attempt validation also requires the exact source-authorized plan object'
    );
    assert.equal(fs.existsSync(markerPath), false,
      'an unissued plan cannot progress from marker validation toward root execution');
    assert.equal(sourceRootGeneratorCalls.count, 0,
      'plan-capability rejection must not generate any R557.4 source roots');
    assert.equal(populationRootGeneratorCalls.count, 0,
      'plan-capability rejection must not generate any R557.4 population roots');
  } finally {
    fs.rmSync(attemptTempDirectory, { recursive: true, force: true });
  }
}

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

const verifiedFinalTestProof = rootSource.verifyR557V4CurrentRunTokenForTest(
  signFixtureOidcToken(finalTestClaims), 'final_test', fixtureJwks, oidcRuntime
);
assert.equal(verifiedFinalTestProof.scope, 'final_test');
assert.equal(verifiedFinalTestProof.workflowPath,
  '.github/workflows/plan07-stage-d-final-test-r557-v4.yml');
assert.equal(verifiedFinalTestProof.workflowSha, oidcRuntime.GITHUB_WORKFLOW_SHA);
assert.equal(verifiedFinalTestProof.runId, oidcRuntime.GITHUB_RUN_ID);
assert.equal(verifiedFinalTestProof.runAttempt, oidcRuntime.GITHUB_RUN_ATTEMPT);
const invalidFinalTestClaims = [
  ['wrong issuer', { iss: 'https://attacker.invalid' }],
  ['wrong repository', { repository: 'attacker/veyra-model' }],
  ['wrong repository ID', { repository_id: '1' }],
  ['wrong protected ref', { ref: 'refs/heads/attacker' }],
  ['wrong workflow', {
    workflow_ref: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-calibration-r557-v4.yml@refs/heads/main'
  }],
  ['wrong workflow SHA', { workflow_sha: 'b'.repeat(40) }],
  ['wrong event', { event_name: 'pull_request' }],
  ['wrong run ID', { run_id: '999999999' }],
  ['wrong run attempt', { run_attempt: '1' }],
  ['wrong audience', { aud: 'urn:veyra:stage-d:r557-v4:calibration' }]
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
'model-selection token cannot authorize the final-test split');

const tamperedFinalTestSignatureParts = signFixtureOidcToken(finalTestClaims).split('.');
tamperedFinalTestSignatureParts[2] =
  (tamperedFinalTestSignatureParts[2][0] === 'A' ? 'B' : 'A')
  + tamperedFinalTestSignatureParts[2].slice(1);
assert.throws(() => rootSource.verifyR557V4CurrentRunTokenForTest(
  tamperedFinalTestSignatureParts.join('.'), 'final_test', fixtureJwks, oidcRuntime
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_SIGNATURE_INVALID',
'a final-test audience token with a tampered RS256 signature cannot authorize the holdout split');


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

// Pull-request validation must remain metadata-only. The explicit wrappers
// count both protected root-generator APIs; the effects guard catches any
// indirect call through another imported consumer.
const effectsModule = require('../src/core/effects.js');
const originalMakeCombatant = effectsModule.makeCombatant;
let indirectRootGeneratorCalls = 0;
try {
  effectsModule.makeCombatant = (...args) => {
    indirectRootGeneratorCalls += 1;
    return originalMakeCombatant(...args);
  };
  assert.throws(() => rootSource.getModelSelectionSeedInventory('r557.4', Object.freeze({})),
    error => error.code === 'R557_MODEL_SELECTION_AUTHORIZATION_REQUIRED',
    'plain preselection JSON cannot disclose model-selection seed identities');
  assert.throws(() => rootSource.getModelSelectionSeedInventory('r557.4', Object.freeze({
    schema: 'veyra.plan07.stage_d.preselection_gate.r494_v4.v2',
    status: 'passed_with_explicit_policy_dispositions',
    trainingRootCount: 20,
    cellCount: 6,
    policyDispositionCount: 12,
    gateSha256: 'f'.repeat(64)
  })), error => error.code === 'R557_MODEL_SELECTION_AUTHORIZATION_REQUIRED',
  'a fully shaped caller-owned gate cannot mint a model-selection inventory capability');
  assert.throws(() => rootSource.getFinalTestSeedInventory('r557.4', {}, {}),
    error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_REQUIRED',
    'final-test inventory remains closed until its dedicated protected-main workflow is integrated');
} finally {
  effectsModule.makeCombatant = originalMakeCombatant;
}
// PR validation consumes fixed, non-authoritative receipt fixtures. The
// pinned inventory provides only the 20 training seed identities; this test
// does not invoke either production root generator or construct a production
// R557.4 source/population root.
const trainingSeedInventoryForRootTest = rootSource.getTrainingSeedInventory('r557.4');
const fixtureDigest = runtime.Learning.digest;
const fixtureConfig = rootSource.getRootGeneratorConfig('r557.4');
const fixtureConfigSha256 = rootSource.getRootGeneratorConfigSha256('r557.4');
const fixtureSeedManifestSha256 = rootSource.getSeedManifestSha256('r557.4');
const fixtureSimulatorVersion = runtime.Counterfactual.SIMULATION_VERSION;
const fixtureSchemas = {
  sourceIdentity: 'veyra.plan07.simulator_source_root_identity.r557.v4',
  sourceReceipt: 'veyra.plan07.simulator_source_root_receipt.r557.v4',
  clusterIdentity: 'veyra.plan07.simulator_root_cluster.r557.v4',
  populationReceipt: 'veyra.plan07.simulator_population_root_receipt.r557.v4'
};
const sourceRootsBySeedId = new Map();
const populationScenariosByCellAndSeedId = new Map();
const fixturePopulationReceiptRegistry = [];
const fixtureCells = [];
const fixtureSourceRegistry = [];
const makeFixtureUnit = (id, side, position, seed, className = 'warrior') => ({
  id, side, position, maxHP: 1000,
  hp: 650 + seed * 10 + position, shield: 0, resource: 50, resourceMax: 100,
  armorPenBuff: 0, critChance: 0, critMultiplier: 1,
  retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0,
  class: className, tokens: 40, tokensMax: 40, advancedResourceName: 'Oath',
  chaosMarks: 0, attackCore: 100 + position, attackEquipment: 0,
  petAttackContribution: 0, defenseCore: 100 + position,
  defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
  alive: true, effects: [], aegisProtections: []
});
for (let seedIndex = 0; seedIndex < trainingSeedInventoryForRootTest.seeds.length; seedIndex += 1) {
  const seedEntry = trainingSeedInventoryForRootTest.seeds[seedIndex];
  const sourceInitialState = [];
  for (const side of ['ally', 'enemy']) {
    for (let position = 1; position <= 5; position += 1) {
      sourceInitialState.push(makeFixtureUnit(
        side + '-' + position, side, position, seedIndex
      ));
    }
  }
  const initialStateSha256 = fixtureDigest(sourceInitialState);
  const initialActorSide = seedEntry.seed % 2 === 0 ? 'ally' : 'enemy';
  const initialActorId = initialActorSide + '-1';
  const initiativeOrder = initialActorSide === 'ally'
    ? sourceInitialState.map(unit => unit.id)
    : [
      ...sourceInitialState.filter(unit => unit.side === 'enemy'),
      ...sourceInitialState.filter(unit => unit.side === 'ally')
    ].map(unit => unit.id);
  const identity = {
    schema: fixtureSchemas.sourceIdentity,
    rootGeneratorId: fixtureConfig.rootGeneratorId,
    rootGeneratorVersion: fixtureConfig.rootGeneratorVersion,
    rootGeneratorConfigSha256: fixtureConfigSha256,
    seedManifestSha256: fixtureSeedManifestSha256,
    seedId: seedEntry.seedId,
    seed: seedEntry.seed,
    splitPartition: 'training',
    simulatorVersion: fixtureSimulatorVersion,
    initialStateSha256,
    initialActorId,
    initiativeOrderSha256: fixtureDigest(initiativeOrder)
  };
  const sourceRootIdentitySha256 = fixtureDigest(identity);
  const clusterId = fixtureDigest({
    schema: fixtureSchemas.clusterIdentity,
    sourceRootIdentitySha256
  });
  const sourceRootReceiptCore = {
    schema: fixtureSchemas.sourceReceipt,
    identity,
    sourceRootIdentitySha256,
    clusterId
  };
  const sourceRootReceipt = {
    ...sourceRootReceiptCore,
    sha256: fixtureDigest(sourceRootReceiptCore)
  };
  sourceRootsBySeedId.set(seedEntry.seedId, {
    seedEntry,
    initialState: sourceInitialState,
    initialActorId,
    initiativeOrder,
    initialStateSha256,
    sourceRootIdentitySha256,
    clusterId,
    sourceRootReceipt
  });
  fixtureSourceRegistry.push({
    sourceRootIdentitySha256,
    clusterId,
    sourceRootReceiptSha256: sourceRootReceipt.sha256
  });
}
fixtureSourceRegistry.sort((left, right) =>
  left.sourceRootIdentitySha256.localeCompare(right.sourceRootIdentitySha256));

for (const lockCell of lock.cells) {
  const contract = lockCell.populationContract;
  const slots = contract.matchMode === '1v1' ? 1 : 5;
  const roots = [];
  for (const seedEntry of trainingSeedInventoryForRootTest.seeds) {
    const sourceRoot = sourceRootsBySeedId.get(seedEntry.seedId);
    const idMap = new Map();
    const initialState = [];
    for (const side of ['ally', 'enemy']) {
      const counts = contract.controllerCounts[side];
      for (let position = 1; position <= slots; position += 1) {
        const controller = position <= counts.engine ? 'engine'
          : position <= counts.engine + counts.gameAi ? 'game_ai' : 'player';
        const sourceId = side + '-' + position;
        const sourceUnit = sourceRoot.initialState.find(unit => unit.id === sourceId);
        const unit = { ...sourceUnit };
        unit.id = side + ':' + contract.populationId + ':' + controller + ':' + position;
        unit.position = position;
        if (position > contract.startingAliveCounts[side]) {
          unit.hp = 0;
          unit.alive = false;
        }
        idMap.set(sourceId, unit.id);
        initialState.push(unit);
      }
    }
    const initialActorId = idMap.get(sourceRoot.initialActorId);
    const initiativeOrder = sourceRoot.initiativeOrder
      .filter(id => idMap.has(id)).map(id => idMap.get(id));
    const populationInitialStateSha256 = fixtureDigest(initialState);
    const populationReceiptCore = {
      schema: fixtureSchemas.populationReceipt,
      sourceRootIdentitySha256: sourceRoot.sourceRootIdentitySha256,
      sourceRootReceiptSha256: sourceRoot.sourceRootReceipt.sha256,
      clusterId: sourceRoot.clusterId,
      rootGeneratorId: fixtureConfig.rootGeneratorId,
      rootGeneratorVersion: fixtureConfig.rootGeneratorVersion,
      rootGeneratorConfigSha256: fixtureConfigSha256,
      seedManifestSha256: fixtureSeedManifestSha256,
      seedId: seedEntry.seedId,
      seed: seedEntry.seed,
      splitPartition: 'training',
      simulatorVersion: fixtureSimulatorVersion,
      populationId: contract.populationId,
      matchMode: contract.matchMode,
      populationContractSha256: lockCell.populationContractSha256,
      controllerCounts: contract.controllerCounts,
      startingAliveCounts: contract.startingAliveCounts,
      initialStateSha256: populationInitialStateSha256,
      initialActorId
    };
    const populationRootReceipt = {
      ...populationReceiptCore,
      sha256: fixtureDigest(populationReceiptCore)
    };
    const populationRootReceiptSha256 = populationRootReceipt.sha256;
    const scenarioId = 'r557:' + seedEntry.seedId + ':'
      + contract.populationId + ':' + contract.matchMode;
    const scenario = {
      schema: 'veyra.test.non_authoritative_population_root.r557.v4',
      scenarioId,
      initialState,
      initialActorId,
      initiativeOrder,
      randomSeed: seedEntry.seed,
      rootGenerationSeed: seedEntry.seed,
      syntheticOnly: true,
      sourceEvidenceSha256: null,
      initialStateCluster: sourceRoot.clusterId,
      initialStateSha256: populationInitialStateSha256,
      simulatorVersion: fixtureSimulatorVersion,
      populationId: contract.populationId,
      matchMode: contract.matchMode,
      populationContractSha256: lockCell.populationContractSha256,
      populationContract: contract,
      controllerCounts: contract.controllerCounts,
      startingAliveCounts: contract.startingAliveCounts,
      splitPartition: 'training',
      seedManifestSha256: fixtureSeedManifestSha256,
      rootGeneratorId: fixtureConfig.rootGeneratorId,
      rootGeneratorVersion: fixtureConfig.rootGeneratorVersion,
      rootGeneratorConfigSha256: fixtureConfigSha256,
      sourceRootIdentitySha256: sourceRoot.sourceRootIdentitySha256,
      sourceRootReceipt: sourceRoot.sourceRootReceipt,
      sourceRootReceiptSha256: sourceRoot.sourceRootReceipt.sha256,
      populationRootReceipt,
      populationRootReceiptSha256,
      rootProvenanceStatus: 'test_fixture_only',
      qualificationEligible: false
    };
    populationScenariosByCellAndSeedId.set(
      lockCell.cellKey + '::' + seedEntry.seedId, scenario
    );
    roots.push({
      sourceRootIdentitySha256: sourceRoot.sourceRootIdentitySha256,
      clusterId: sourceRoot.clusterId,
      initialStateSha256: populationInitialStateSha256,
      sourceRootReceiptSha256: sourceRoot.sourceRootReceipt.sha256,
      populationRootReceiptSha256,
      sourceRootReceipt: sourceRoot.sourceRootReceipt,
      populationRootReceipt,
      scenarioId,
      initialActorId,
      initiativeOrder,
      initiativeOrderSha256: fixtureDigest(initiativeOrder),
      randomSeed: seedEntry.seed,
      initialStateSnapshot: initialState,
      syntheticOnly: true,
      sourceEvidenceSha256: null
    });
    fixturePopulationReceiptRegistry.push({
      cellKey: lockCell.cellKey,
      sourceRootIdentitySha256: sourceRoot.sourceRootIdentitySha256,
      populationRootReceiptSha256,
      initialStateSha256: populationInitialStateSha256
    });
  }
  roots.sort((left, right) =>
    left.sourceRootIdentitySha256.localeCompare(right.sourceRootIdentitySha256));
  fixtureCells.push({
    populationId: contract.populationId,
    matchMode: contract.matchMode,
    populationContractSha256: lockCell.populationContractSha256,
    roots
  });
}
fixturePopulationReceiptRegistry.sort((left, right) =>
  (left.cellKey + '::' + left.sourceRootIdentitySha256)
    .localeCompare(right.cellKey + '::' + right.sourceRootIdentitySha256));
const fixtureSplitCore = {
  trainingClusters: [...sourceRootsBySeedId.values()].map(root => root.clusterId).sort(),
  modelSelectionClusters: [],
  calibrationClusters: [],
  finalTestClusters: []
};
const fixtureSplitManifest = {
  ...fixtureSplitCore,
  sha256: fixtureDigest(fixtureSplitCore)
};
const fixturePopulationMatrixSha256 = fixtureDigest(fixtureCells.map(cell => ({
  populationId: cell.populationId,
  matchMode: cell.matchMode,
  populationContractSha256: cell.populationContractSha256
})).sort((left, right) =>
  (left.populationId + '::' + left.matchMode)
    .localeCompare(right.populationId + '::' + right.matchMode)));
const fixtureSourceRootRegistrySha256 = fixtureDigest(fixtureSourceRegistry);
const fixturePopulationRootReceiptRegistrySha256 = fixtureDigest(fixturePopulationReceiptRegistry);
const fixtureManifestCore = {
  schema: rootSourceModule.ROOT_CLUSTER_MANIFEST_SCHEMA,
  splitPartitionScope: 'training',
  source: {
    simulatorVersion: fixtureSimulatorVersion,
    rootGeneratorId: fixtureConfig.rootGeneratorId,
    rootGeneratorVersion: fixtureConfig.rootGeneratorVersion,
    rootGeneratorConfigSha256: fixtureConfigSha256,
    seedManifestSha256: fixtureSeedManifestSha256,
    sourceRootRegistrySha256: fixtureSourceRootRegistrySha256,
    splitPartitionScope: 'training'
  },
  populationMatrixSha256: fixturePopulationMatrixSha256,
  cells: fixtureCells,
  splitManifest: fixtureSplitManifest
};
const fixtureRootClusterManifest = {
  ...fixtureManifestCore,
  sha256: fixtureDigest(fixtureManifestCore)
};
const trainingOnlyRootBundle = {
  trainingSeeds: trainingSeedInventoryForRootTest.seeds.map(row => ({
    seedId: row.seedId, seed: row.seed
  })),
  seedManifestSha256: fixtureSeedManifestSha256,
  rootClusterManifest: fixtureRootClusterManifest,
  sourceRootReceiptRegistrySha256: fixtureSourceRootRegistrySha256,
  populationRootReceiptRegistrySha256: fixturePopulationRootReceiptRegistrySha256
};
const trainingRootReceiptFixture = {
  source: {
    rootClusterManifest: fixtureRootClusterManifest,
    seedManifestSha256: fixtureSeedManifestSha256,
    sourceRootRegistrySha256: fixtureSourceRootRegistrySha256,
    populationRootReceiptRegistrySha256: fixturePopulationRootReceiptRegistrySha256
  }
};
const rootFixtureResolver = {
  sourceRootsBySeedId,
  populationScenariosByCellAndSeedId
};
const validatedTrainingRootInventory = rootSource.validateR557V4TrainingRootReceiptsForTest(
  trainingRootReceiptFixture,
  lock,
  trainingSeedInventoryForRootTest,
  new Map(lock.cells.map(cell => [cell.cellKey, cell])),
  rootFixtureResolver
);
assert.equal(validatedTrainingRootInventory.trainingClusters.length, 20);
assert.equal(validatedTrainingRootInventory.rootsByCell.size, 6);
// Production selection receives no test resolver: all pair-ledger inputs,
// including blocked-root snapshots and scenario identity, must be present in
// the attested training receipt itself.
const receiptOnlyTrainingRootInventory = rootSource.validateR557V4TrainingRootReceiptsForTest(
  trainingRootReceiptFixture,
  lock,
  trainingSeedInventoryForRootTest,
  new Map(lock.cells.map(cell => [cell.cellKey, cell]))
);
assert.equal(receiptOnlyTrainingRootInventory.trainingClusters.length, 20);
for (const [cellKey, rootsByCluster] of receiptOnlyTrainingRootInventory.rootsByCell) {
  assert.equal(rootsByCluster.size, 20, cellKey + ' receipt-only inventory must cover all twenty clusters');
  for (const root of rootsByCluster.values()) {
    assert.ok(Array.isArray(root.initialStateSnapshot));
    assert.equal(fixtureDigest(root.initialStateSnapshot), root.initialStateSha256);
    assert.ok(root.scenarioId.startsWith('r557:'));
    assert.ok(Array.isArray(root.initiativeOrder));
    assert.equal(root.syntheticOnly, true);
  }
}

// Two source receipts with the same initial-state hash cannot be counted as
// independent training clusters merely because their seed/actor/initiative
// identities differ. Mutate a receipt, recompute its digest and cluster link,
// and prove the receipt-only validator rejects the alias before population
// receipt or fixture-snapshot resolution.
{
  const aliasedTrainingReceipt = structuredClone(trainingRootReceiptFixture);
  const manifest = aliasedTrainingReceipt.source.rootClusterManifest;
  const firstCell = manifest.cells[0];
  const firstRoot = firstCell.roots[0];
  const aliasedRoot = firstCell.roots[1];
  const aliasedIdentity = {
    ...aliasedRoot.sourceRootReceipt.identity,
    initialStateSha256: firstRoot.sourceRootReceipt.identity.initialStateSha256
  };
  const receiptCore = {
    ...aliasedRoot.sourceRootReceipt,
    identity: aliasedIdentity
  };
  delete receiptCore.sha256;
  const sourceRootIdentitySha256 = fixtureDigest(aliasedIdentity);
  const clusterId = fixtureDigest({
    schema: fixtureSchemas.clusterIdentity,
    sourceRootIdentitySha256
  });
  receiptCore.sourceRootIdentitySha256 = sourceRootIdentitySha256;
  receiptCore.clusterId = clusterId;
  const sourceRootReceipt = {
    ...receiptCore,
    sha256: fixtureDigest(receiptCore)
  };
  aliasedRoot.sourceRootIdentitySha256 = sourceRootIdentitySha256;
  aliasedRoot.clusterId = clusterId;
  aliasedRoot.sourceRootReceiptSha256 = sourceRootReceipt.sha256;
  aliasedRoot.sourceRootReceipt = sourceRootReceipt;
  const manifestCore = { ...manifest };
  delete manifestCore.sha256;
  manifest.sha256 = fixtureDigest(manifestCore);
  assert.throws(() => rootSource.validateR557V4TrainingRootReceiptsForTest(
    aliasedTrainingReceipt,
    lock,
    trainingSeedInventoryForRootTest,
    new Map(lock.cells.map(cell => [cell.cellKey, cell])),
    rootFixtureResolver
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_ROOT_STATE_ALIAS',
  'different source-root receipts cannot count the same initial combat state as independent roots');
}
for (const [cellKey, rootsByCluster] of validatedTrainingRootInventory.rootsByCell) {
  assert.equal(rootsByCluster.size, 20, cellKey + ' must contain all 20 independently validated roots');
  assert.ok([...rootsByCluster.values()].every(root => root.syntheticOnly === true),
    cellKey + ' must preserve synthetic provenance on every regenerated population root');
}

// The issued gate validator requires the simulator-only scope and keeps
// observed-game coverage separate rather than promoting synthetic root IDs.
const validScopeGateCore = {
  schema: 'veyra.plan07.stage_d.preselection_gate.r494_v4.v2',
  status: 'passed_with_explicit_policy_dispositions',
  protocolVersion: 'r557.4',
  trainingRootCount: 20,
  minimumIndependentTrainingRootClustersPerPolicy: 12,
  evidenceScope: 'engine_simulator',
  observedSourceMatchClusterCount: 0,
  observedGameWprQualification: 'NOT_QUALIFIED',
  cellCount: 6,
  cells: ['p1::1v1', 'p1::5v5', 'p2::1v1', 'p2::5v5', 'p3::1v1', 'p3::5v5']
    .map(cellKey => ({
      cellKey,
      policyDispositions: ['A', 'B'].map(role => ({
        policyRole: role,
        policyKey: 'policy-' + role,
        disposition: 'READY_FOR_MODEL_SELECTION'
      }))
    })),
  policyDispositionCount: 12,
  readyPolicyCount: 12,
  notQualifiedPolicyCount: 0,
  notRunPolicyCount: 0,
  selectionPartitionRead: false,
  selectionRootsGenerated: false,
  attemptReserved: false,
  calibrationPartitionRead: false,
  finalTestPartitionRead: false,
  modelQualification: 'not_qualified'
};
const validScopeGate = Object.freeze({
  ...validScopeGateCore,
  gateSha256: runtime.Learning.digest(validScopeGateCore)
});
assert.equal(rootSourceModule.validateR557V4PreselectionGateForTest(validScopeGate).evidenceScope,
  'engine_simulator');
const observedScopeGateCore = {
  ...validScopeGateCore,
  observedSourceMatchClusterCount: 12
};
assert.throws(() => rootSourceModule.validateR557V4PreselectionGateForTest({
  ...observedScopeGateCore,
  gateSha256: runtime.Learning.digest(observedScopeGateCore)
}), error => error.code === 'R557_PRESELECTION_GATE_INVALID',
'R557.4 cannot treat synthetic source-root clusters as observed historical match coverage');

// The trusted workflow consumes the signed training artifact as-is. It
// must not invoke the synthetic companion that regenerates the 20 training
// roots and 120 population roots inside the selection stage.
const selectionWorkflow = fs.readFileSync(
  path.join(ROOT, '.github/workflows/plan07-stage-d-model-selection.yml'), 'utf8'
);
assert.doesNotMatch(selectionWorkflow, /selection-trusted-root-integration/,
  'selection must not regenerate upstream training roots through a synthetic test fixture');
assert.doesNotMatch(selectionWorkflow, /Exercise root-backed training lineage/,
  'the selection stage must not rerun the training-root producer as a test');
assert.match(selectionWorkflow, /gh run download/,
  'the trusted selection job must consume the immutable upstream training artifact');
assert.match(selectionWorkflow, /--prepare-plan[\s\S]*--reserve[\s\S]*--execute/,
  'the actual selection runner continues to freeze, reserve and execute the selection partition');

// Calibration's private inventory capability must be checked before any
// caller-owned selection receipt is inspected. This mirrors the final-test
// gate's no-read boundary and protects the calibration partition from being
// used as a receipt-validity oracle.
let calibrationReceiptReads = 0;
function unreadableCalibrationReceipt() {
  return new Proxy({}, {
    get() {
      calibrationReceiptReads += 1;
      throw new Error('unauthorized calibration receipt must remain unread');
    },
    ownKeys() {
      calibrationReceiptReads += 1;
      throw new Error('unauthorized calibration receipt keys must remain unread');
    },
    getOwnPropertyDescriptor() {
      calibrationReceiptReads += 1;
      throw new Error('unauthorized calibration receipt descriptors must remain unread');
    }
  });
}
assert.throws(() => rootSource.getCalibrationSeedInventory(
  'r557.4', unreadableCalibrationReceipt(), Object.freeze({})
), error => error.code === 'R557_CALIBRATION_AUTHORIZATION_REQUIRED',
'unauthorized callers must fail the calibration WeakMap capability check before receipt inspection');
assert.equal(calibrationReceiptReads, 0,
  'unauthorized calibration inventory calls must not execute caller receipt getters or Proxy traps');

const savedCalibrationOidcUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const savedCalibrationOidcToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
let calibrationAuthorizationReads = 0;
function observedCalibrationInput(fields) {
  return new Proxy(fields, {
    get(target, key, receiver) {
      calibrationAuthorizationReads += 1;
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      calibrationAuthorizationReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    ownKeys(target) {
      calibrationAuthorizationReads += 1;
      return Reflect.ownKeys(target);
    }
  });
}
try {
  // PR contract jobs intentionally have no id-token:write. Without the
  // current protected-main calibration run token, the issuer must reject
  // before touching the supplied training, lock or selection artifacts.
  delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  assert.throws(() => rootSource.authorizeR557V4Calibration(
    observedCalibrationInput({}),
    observedCalibrationInput({}),
    '/tmp/untrusted-r557-v4-training-receipt.json',
    observedCalibrationInput({}),
    '/tmp/untrusted-r557-v4-selection-receipt.json'
  ), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_REQUIRED',
  'calibration inventory authorization requires the current workflow OIDC token before receipt access');
  assert.equal(calibrationAuthorizationReads, 0,
    'the calibration issuer must reject before inspecting untrusted upstream receipts or lock fields');
} finally {
  if (savedCalibrationOidcUrl === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  else process.env.ACTIONS_ID_TOKEN_REQUEST_URL = savedCalibrationOidcUrl;
  if (savedCalibrationOidcToken === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  else process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = savedCalibrationOidcToken;
}


{
  // Every one of the twenty regenerated roots receives exactly one disposition:
  // a completed seat-swapped pair or an explicit blocked reason.
  const Learning = require('../training/pipeline/engine_selfplay_learning.js');
  const digest = Learning.digest;
  // Reuse the same actual root map that passed the maintained R557.4
  // training receipt validator above; the paired ledger must not validate a
  // disconnected synthetic fixture with invented root/seed identities.
  const lockCell = lock.cells[0];
  const providerIdentity = selectionRunner.providerIdentityFromLock(lock);
  const providerSha256 = digest(providerIdentity);
  const policyA = lockCell.policies.A;
  const policyB = lockCell.policies.B;
  const legalActionProvider = {
    id: lock.providers.legalAction.id,
    configSha256: lock.providers.legalAction.configSha256,
    actorLoadoutAuthenticated: false,
    tier0Eligible: false
  };
  const selfPlayBudget = lock.budgets.selfPlay;
  assert.equal(selfPlayBudget.maxPairs, 20,
    'the locked Stage-D self-play budget must dispose all twenty R557.4 training roots');
  const manifestSha256 = validatedTrainingRootInventory.manifestSha256;
  const rootsByCluster = validatedTrainingRootInventory.rootsByCell.get(lockCell.cellKey);
  assert.equal(rootsByCluster.size, 20);
  const roots = [...rootsByCluster.values()];
  const tournamentMetadata = {
    schema: 'veyra.engine_selfplay_tournament_research274.v1',
    provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
    simulatorVersion: lockCell.populationContract.simulatorVersion,
    legalActionProvider: { id: legalActionProvider.id, configSha256: legalActionProvider.configSha256 },
    rolloutFeatureProviderIdentity: providerIdentity,
    rolloutFeatureProviderIdentitySha256: providerSha256,
    policies: { A: policyA, B: policyB }
  };
  const pairForRoot = root => {
    const scenarioSha256 = digest({
      scenarioId: root.scenarioId,
      initialState: root.initialStateSnapshot,
      initialActorId: root.initialActorId,
      initiativeOrder: root.initiativeOrder.map(String),
      randomSeed: root.randomSeed,
      syntheticOnly: true,
      sourceEvidenceSha256: null,
      rootProvenance: {
        sourceRootIdentitySha256: root.sourceRootIdentitySha256,
        sourceRootReceiptSha256: root.sourceRootReceiptSha256,
        populationRootReceiptSha256: root.populationRootReceiptSha256,
        rootClusterManifestSha256: manifestSha256
      }
    });
    const simulatorConfigSha256 = digest({
      simulationVersion: lockCell.populationContract.simulatorVersion,
      legalActionProviderId: legalActionProvider.id,
      legalActionProviderConfigHash: legalActionProvider.configSha256,
      maxPlies: selfPlayBudget.maxPlies,
      deterministicNoLuck: true,
      chaosOwnerStartProviderId: null,
      chaosOwnerStartProviderConfigHash: null
    });
    const canonicalPolicies = [policyA, policyB].slice().sort((left, right) => {
      const leftKey = left.id + '@' + left.version + ':' + left.configSha256;
      const rightKey = right.id + '@' + right.version + ':' + right.configSha256;
      return leftKey.localeCompare(rightKey);
    });
    const pairId = digest({
      policies: canonicalPolicies,
      initialStateSha256: root.initialStateSha256,
      scenarioSha256,
      simulatorConfigSha256,
      seed: root.randomSeed,
      rolloutFeatureProviderIdentity: providerIdentity
    });
    const pair = {
      provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
      complete: true, terminal: true, policyA, policyB,
      initialStateSha256: root.initialStateSha256,
      scenarioSha256, simulatorConfigSha256, seed: root.randomSeed,
      sourceRootIdentitySha256: root.sourceRootIdentitySha256,
      sourceRootReceiptSha256: root.sourceRootReceiptSha256,
      populationRootReceiptSha256: root.populationRootReceiptSha256,
      rootClusterManifestSha256: manifestSha256,
      rolloutFeatureProviderIdentity: providerIdentity,
      rolloutFeatureProviderIdentitySha256: providerSha256,
      pairId
    };
    const buildGame = (index, winnerSide) => ({
      scenarioId: root.scenarioId,
      initialStateCluster: root.clusterId,
      initialStateHash: root.initialStateSha256,
      randomSeed: root.randomSeed,
      simulatorVersion: lockCell.populationContract.simulatorVersion,
      legalActionProviderId: legalActionProvider.id,
      legalActionProviderConfigHash: legalActionProvider.configSha256,
      policies: index === 0
        ? { ally: policyA, enemy: policyB }
        : { ally: policyB, enemy: policyA },
      deterministicNoLuck: true,
      actorObservableSelectorBoundaryEnforced: true,
      complete: true, terminal: true, winnerSide, draw: false, outcomeKnown: true,
      finalStateHash: (index === 0 ? '7' : '8').repeat(64),
      actionCount: selfPlayBudget.maxPlies
    });
    const games = [buildGame(0, 'ally'), buildGame(1, 'ally')];
    const results = [
      {
        complete: true, terminal: true, winner: 'A', policyASeat: 'ally', policyBSeat: 'enemy',
        initialStateSha256: root.initialStateSha256, scenarioSha256, seed: root.randomSeed,
        simulatorConfigSha256, terminalStateSha256: games[0].finalStateHash
      },
      {
        complete: true, terminal: true, winner: 'B', policyASeat: 'enemy', policyBSeat: 'ally',
        initialStateSha256: root.initialStateSha256, scenarioSha256, seed: root.randomSeed,
        simulatorConfigSha256, terminalStateSha256: games[1].finalStateHash
      }
    ];
    return { pair, results, games };
  };
  const pairResults = roots.slice(0, 18).map(pairForRoot);
  const blockedMatches = roots.slice(18).map(root => ({
    scenarioId: root.scenarioId,
    initialStateCluster: root.clusterId,
    code: 'SELFPLAY_BLOCKED',
    message: 'bounded fixture blocker'
  }));
  const cell = {
    populationId: lockCell.populationContract.populationId,
    matchMode: lockCell.populationContract.matchMode,
    populationContract: { contract: lockCell.populationContract, sha256: lockCell.populationContractSha256 },
    legalActionProvider,
    policyIdentities: { policyA, policyB },
    sourceRootCount: 20,
    tournament: {
      metadata: tournamentMetadata,
      scheduledPairCount: 20,
      completedPairCount: pairResults.length,
      blockedPairCount: blockedMatches.length,
      pairResults, blockedMatches,
      terminalOutcomeCounts: { policyAWins: 18, policyBWins: 18, draws: 0, unclassified: 0 }
    }
  };
  const validateLedger = () => rootSource.validateR557V4TrainingCellPairDispositionLedgerForTest(
    cell, lockCell, rootsByCluster, manifestSha256, providerIdentity, selfPlayBudget,
    lock.providers.legalAction
  );
  const validLedger = validateLedger();
  assert.equal(validLedger.completedPairCount, 18);
  assert.equal(validLedger.blockedPairCount, 2);
  assert.equal(validLedger.completedPairClusters.size, 18);

  assert.equal(validLedger.completedPairOutcomes.size, 18);
  const makePolicyRollouts = policyRole => pairResults.flatMap(pairResult =>
    pairResult.results.flatMap((result, pairGameIndex) => [0, 1].map(decisionIndex => ({
      pairId: pairResult.pair.pairId,
      pairGameIndex,
      decisionStateSha256: digest({
        pairId: pairResult.pair.pairId, pairGameIndex, decisionIndex, policyRole
      }),
      decisionPly: decisionIndex,
      decisionSource: 'actual_decision',
      syntheticOnly: true,
      sourceEvidenceSha256: null,
      terminalStateSha256: result.terminalStateSha256,
      outcome: result.winner === 'draw' ? 'draw'
        : policyRole === 'A' ? result.winner === 'A' ? 'ally' : 'enemy'
          : result.winner === 'B' ? 'ally' : 'enemy'
    })))
  );
  const policyARollouts = makePolicyRollouts('A');
  const policyBRollouts = makePolicyRollouts('B');
  assert.deepEqual(
    rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(policyARollouts, 'A', validLedger),
    { completedPairCount: 18, rolloutRowCount: 72 }
  );
  assert.deepEqual(
    rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(policyBRollouts, 'B', validLedger),
    { completedPairCount: 18, rolloutRowCount: 72 }
  );

  // A full 20-root synthetic self-play cohort can be structurally complete
  // without containing one authentic source-match cluster.
  const allCompletedPairResults = roots.map(pairForRoot);
  const allCompletedCell = {
    ...cell,
    tournament: {
      ...cell.tournament,
      scheduledPairCount: 20,
      completedPairCount: 20,
      blockedPairCount: 0,
      pairResults: allCompletedPairResults,
      blockedMatches: [],
      terminalOutcomeCounts: {
        policyAWins: 20, policyBWins: 20, draws: 0, unclassified: 0
      }
    }
  };
  const allCompletedLedger = rootSource.validateR557V4TrainingCellPairDispositionLedgerForTest(
    allCompletedCell, lockCell, rootsByCluster, manifestSha256, providerIdentity, selfPlayBudget,
    lock.providers.legalAction
  );
  assert.equal(allCompletedLedger.completedPairCount, 20);
  assert.equal(allCompletedLedger.blockedPairCount, 0);
  assert.equal(allCompletedLedger.completedPairOutcomes.size, 20);
  const allCompletedPolicyARollouts = allCompletedPairResults.flatMap(pairResult =>
    pairResult.results.map((result, pairGameIndex) => ({
      pairId: pairResult.pair.pairId,
      pairGameIndex,
      decisionStateSha256: digest({
        pairId: pairResult.pair.pairId, pairGameIndex, policyRole: 'A'
      }),
      decisionPly: 0,
      decisionSource: 'actual_decision',
      syntheticOnly: true,
      sourceEvidenceSha256: null,
      terminalStateSha256: result.terminalStateSha256,
      outcome: result.winner === 'A' ? 'ally' : 'enemy'
    }))
  );
  assert.deepEqual(
    rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(
      allCompletedPolicyARollouts, 'A', allCompletedLedger
    ),
    { completedPairCount: 20, rolloutRowCount: 40 },
    'all twenty synthetic roots can have complete decision coverage for both seat-swapped games'
  );

  // The v4 selection unit is the synthetic R557.4 source-root cluster.
  // Every emitted WPR row preserves that evidence class explicitly; no
  // simulator seed/root identity may be promoted to observed-game evidence.
  assert.ok(roots.every(root => root.syntheticOnly === true),
    'the complete R557.4 training inventory keeps every generated root synthetic');
  assert.ok(allCompletedPolicyARollouts.every(row =>
    row.syntheticOnly === true && row.sourceEvidenceSha256 === null
      && !Object.prototype.hasOwnProperty.call(row, 'sourceWorldIdentity')
      && !Object.prototype.hasOwnProperty.call(row, 'sourceMatchIdSha256')
      && !Object.prototype.hasOwnProperty.call(row, 'sourceMatchClusterId')),
  'R273 self-play rows retain explicit synthetic provenance and no observed-source identity');
  assert.deepEqual(
    rootSource.getR557V4IndependentSourceMatchClusterIdsForTest(
      allCompletedPolicyARollouts, rootsByCluster
    ),
    [],
    'all twenty completed synthetic R557.4 roots still provide zero observed source-match clusters'
  );

  // The initial-state fallback is a legitimate single row only when that
  // policy had no decision in the game; it must never coexist with actual rows.
  const fallbackPairId = pairResults[0].pair.pairId;
  const fallbackRollouts = policyARollouts
    .filter(row => !(row.pairId === fallbackPairId && row.pairGameIndex === 0 && row.decisionPly === 1))
    .map(row => row.pairId === fallbackPairId && row.pairGameIndex === 0
      ? { ...row, decisionPly: -1, decisionSource: 'initial_state_root_fallback' }
      : row);
  assert.deepEqual(
    rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(fallbackRollouts, 'A', validLedger),
    { completedPairCount: 18, rolloutRowCount: 71 }
  );
  const mixedFallbackRollouts = policyARollouts.map((row, index) =>
    index === 0 ? { ...row, decisionPly: -1, decisionSource: 'initial_state_root_fallback' } : row);
  assert.throws(() => rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(
    mixedFallbackRollouts, 'A', validLedger
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_DECISION_SOURCE_CONFLICT',
  'an initial-state fallback cannot be mixed with actual decisions for the same policy/game');

  // A decision at ply 1 cannot belong to a game that terminated after ply 0,
  // even though both values are below the global 160-ply budget.
  const basePairResults = cell.tournament.pairResults;
  cell.tournament.pairResults = basePairResults.map((pairResult, index) => index !== 0 ? pairResult : ({
    ...pairResult,
    games: pairResult.games.map((game, gameIndex) => gameIndex === 0
      ? { ...game, actionCount: 1 }
      : game)
  }));
  let shortGameLedger;
  try {
    shortGameLedger = validateLedger();
  } finally {
    cell.tournament.pairResults = basePairResults;
  }
  assert.throws(() => rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(
    policyARollouts, 'A', shortGameLedger
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_OUTCOME_MISMATCH',
  'a WPR decision ply must be earlier than its exact game terminal action count');
  const oneGameMissing = policyARollouts.filter(row =>
    row.pairId !== pairResults[0].pair.pairId || row.pairGameIndex !== 1);
  assert.throws(() => rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(
    oneGameMissing, 'A', validLedger
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_COVERAGE_INCOMPLETE',
  'a completed pair must retain decision rows from both seat-swapped games');
  const incorrectGameOutcome = policyARollouts.map((row, index) =>
    index === 0 ? { ...row, pairGameIndex: 1 } : row);
  assert.throws(() => rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(
    incorrectGameOutcome, 'A', validLedger
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_OUTCOME_MISMATCH',
  'a WPR row cannot be reassigned to the opposite seat-swapped game');
  const incorrectTerminalHash = policyARollouts.map((row, index) =>
    index === 0 ? { ...row, terminalStateSha256: '0'.repeat(64) } : row);
  assert.throws(() => rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(
    incorrectTerminalHash, 'A', validLedger
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_OUTCOME_MISMATCH',
  'a WPR row must bind the terminal-state hash for its exact game');
  const fabricatedPairRows = [
    ...policyARollouts,
    { pairId: 'blocked-or-unknown-pair', outcome: 'ally' }
  ];
  assert.throws(() => rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(
    fabricatedPairRows, 'A', validLedger
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_OUTCOME_MISMATCH',
  'WPR rows cannot cite blocked or unrecorded terminal pairs');

  const duplicateDecisionRows = [
    ...policyARollouts,
    { ...policyARollouts[0] }
  ];
  assert.throws(() => rootSource.validateR557V4TrainingRolloutPairOutcomeCoverageForTest(
    duplicateDecisionRows, 'A', validLedger
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_ROW_DUPLICATE',
  'a completed game cannot repeat the same decision-state WPR row');

  const originalPairResults = cell.tournament.pairResults;
  const originalBlockedMatches = cell.tournament.blockedMatches;
  try {
    cell.tournament.blockedMatches = [];
    cell.tournament.blockedPairCount = 0;
    assert.throws(validateLedger, error =>
      error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_COVERAGE_INVALID',
    'a root omitted from both the completed and blocked lists must reject');
    cell.tournament.blockedMatches = originalBlockedMatches;
    cell.tournament.blockedPairCount = originalBlockedMatches.length;

    // Keep total row count at 20 while binding two completed rows to the same
    // source root; the gate must reject the duplicate root identity.
    const duplicatePairs = [...originalPairResults];
    duplicatePairs[1] = {
      ...duplicatePairs[1],
      pair: originalPairResults[0].pair,
      results: originalPairResults[0].results,
      games: originalPairResults[0].games
    };
    cell.tournament.pairResults = duplicatePairs;
    assert.throws(validateLedger, error =>
      error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_PAIR_BINDING_MISMATCH',
    'a training root cannot be claimed by two completed pairs');
    cell.tournament.pairResults = originalPairResults;

    const mismatchedBlocked = originalBlockedMatches.map(row => ({ ...row, initialStateCluster: 'unbound-cluster' }));
    cell.tournament.blockedMatches = mismatchedBlocked;
    assert.throws(validateLedger, error =>
      error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_BLOCKED_ROOT_MISMATCH',
    'a blocked disposition must bind its exact scenario and root cluster');
    cell.tournament.blockedMatches = originalBlockedMatches;

    const missingReason = originalBlockedMatches.map((row, index) =>
      index === 0 ? { ...row, code: '', message: '' } : row);
    cell.tournament.blockedMatches = missingReason;
    assert.throws(validateLedger, error =>
      error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_BLOCKED_DISPOSITION_INVALID',
    'blocked roots must retain an explicit failure code and reason');
    cell.tournament.blockedMatches = originalBlockedMatches;

    const badScenarioIdentity = {
      ...originalPairResults[0],
      pair: { ...originalPairResults[0].pair, scenarioSha256: '0'.repeat(64) }
    };
    cell.tournament.pairResults = [badScenarioIdentity, ...originalPairResults.slice(1)];
    assert.throws(validateLedger, error =>
      error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_PAIR_IDENTITY_MISMATCH',
    'the scenario digest must reproduce from the regenerated source root');
    cell.tournament.pairResults = originalPairResults;

    const mismatchedGameTerminal = {
      ...originalPairResults[0],
      games: originalPairResults[0].games.map((game, index) =>
        index === 0 ? { ...game, finalStateHash: '0'.repeat(64) } : game)
    };
    cell.tournament.pairResults = [mismatchedGameTerminal, ...originalPairResults.slice(1)];
    assert.throws(validateLedger, error =>
      error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_TERMINAL_RESULT_INVALID',
    'terminal result hashes must match both complete game rows');
    cell.tournament.pairResults = originalPairResults;

    const badOutcome = {
      ...originalPairResults[0],
      games: originalPairResults[0].games.map((game, index) =>
        index === 0 ? { ...game, winnerSide: 'enemy' } : game)
    };
    cell.tournament.pairResults = [badOutcome, ...originalPairResults.slice(1)];
    assert.throws(validateLedger, error =>
      error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_TERMINAL_RESULT_INVALID',
    'result winners must match the terminal game and seat assignment');
    cell.tournament.pairResults = originalPairResults;

    const overBudgetPair = {
      ...originalPairResults[0],
      games: [
        { ...originalPairResults[0].games[0], actionCount: selfPlayBudget.maxPlies + 1 },
        originalPairResults[0].games[1]
      ]
    };
    cell.tournament.pairResults = [overBudgetPair, ...originalPairResults.slice(1)];
    assert.throws(validateLedger, error =>
      error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_TERMINAL_RESULT_INVALID',
    'a completed pair cannot claim more action plies than the locked self-play budget');
    cell.tournament.pairResults = originalPairResults;

    const wrongPairProvider = {
      ...originalPairResults[0],
      pair: { ...originalPairResults[0].pair, rolloutFeatureProviderIdentitySha256: '0'.repeat(64) }
    };
    cell.tournament.pairResults = [wrongPairProvider, ...originalPairResults.slice(1)];
    assert.throws(validateLedger, error =>
      error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_PAIR_BINDING_MISMATCH',
    'pair provider identity cannot drift from the pinned WPR provider');
    cell.tournament.pairResults = originalPairResults;

    const wrongLockedLegalProviderCell = {
      ...cell,
      legalActionProvider: {
        ...cell.legalActionProvider,
        configSha256: '0'.repeat(64)
      }
    };
    assert.throws(() => rootSource.validateR557V4TrainingCellPairDispositionLedgerForTest(
      wrongLockedLegalProviderCell, lockCell, rootsByCluster, manifestSha256,
      providerIdentity, selfPlayBudget, lock.providers.legalAction
    ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_LEGAL_PROVIDER_MISMATCH',
    'a cell cannot substitute a self-consistent legal-action provider for the locked provider');

    assert.throws(() => rootSource.validateR557V4TrainingCellPairDispositionLedgerForTest(
      cell, lockCell, rootsByCluster, manifestSha256, providerIdentity,
      { ...selfPlayBudget, maxPairs: 12 }, lock.providers.legalAction
    ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_BUDGET_INVALID',
    'a 12-pair budget cannot silently drop eight of the 20 training roots');
  } finally {
    cell.tournament.pairResults = originalPairResults;
    cell.tournament.blockedMatches = originalBlockedMatches;
    cell.tournament.completedPairCount = originalPairResults.length;
    cell.tournament.blockedPairCount = originalBlockedMatches.length;
  }
}
// Exercise the actual R557.4 policy-readiness decision and gate builder with
// one trained policy, five otherwise complete cells and explicit NOT_RUN rows
// for every other policy. All six pair ledgers reuse the exact roots validated
// above; no selection/calibration/final-test inventory or OIDC issuer is used.
{
  const digest = runtime.Learning.digest;
  const providerIdentity = selectionRunner.providerIdentityFromLock(lock);
  const providerIdentitySha256 = digest(providerIdentity);
  const featureNames = lock.providers.rolloutFeatures.featureNames;
  const legalActionProvider = {
    id: lock.providers.legalAction.id,
    configSha256: lock.providers.legalAction.configSha256,
    actorLoadoutAuthenticated: false,
    tier0Eligible: false
  };
  const maxPlies = lock.budgets.selfPlay.maxPlies;
  const makePairCell = lockCellForPair => {
    const rootsByClusterForCell =
      validatedTrainingRootInventory.rootsByCell.get(lockCellForPair.cellKey);
    const policyAForCell = lockCellForPair.policies.A;
    const policyBForCell = lockCellForPair.policies.B;
    const provenance = {
      kind: 'engine_self_play',
      humanActionLabels: false,
      historicalWinnerLabel: false
    };
    const pairResultsForCell = [...rootsByClusterForCell.values()].map(root => {
      const scenarioSha256 = digest({
        scenarioId: root.scenarioId,
        initialState: root.initialStateSnapshot,
        initialActorId: root.initialActorId,
        initiativeOrder: root.initiativeOrder.map(String),
        randomSeed: root.randomSeed,
        syntheticOnly: true,
        sourceEvidenceSha256: null,
        rootProvenance: {
          sourceRootIdentitySha256: root.sourceRootIdentitySha256,
          sourceRootReceiptSha256: root.sourceRootReceiptSha256,
          populationRootReceiptSha256: root.populationRootReceiptSha256,
          rootClusterManifestSha256: validatedTrainingRootInventory.manifestSha256
        }
      });
      const simulatorConfigSha256 = digest({
        simulationVersion: lockCellForPair.populationContract.simulatorVersion,
        legalActionProviderId: legalActionProvider.id,
        legalActionProviderConfigHash: legalActionProvider.configSha256,
        maxPlies,
        deterministicNoLuck: true,
        chaosOwnerStartProviderId: null,
        chaosOwnerStartProviderConfigHash: null
      });
      const canonicalPolicies = [policyAForCell, policyBForCell].slice().sort((left, right) =>
        (left.id + '@' + left.version + ':' + left.configSha256)
          .localeCompare(right.id + '@' + right.version + ':' + right.configSha256));
      const pairId = digest({
        policies: canonicalPolicies,
        initialStateSha256: root.initialStateSha256,
        scenarioSha256,
        simulatorConfigSha256,
        seed: root.randomSeed,
        rolloutFeatureProviderIdentity: providerIdentity
      });
      const terminalHashes = [digest({ pairId, game: 0 }), digest({ pairId, game: 1 })];
      const games = [
        {
          scenarioId: root.scenarioId,
          initialStateCluster: root.clusterId,
          initialStateHash: root.initialStateSha256,
          randomSeed: root.randomSeed,
          simulatorVersion: lockCellForPair.populationContract.simulatorVersion,
          legalActionProviderId: legalActionProvider.id,
          legalActionProviderConfigHash: legalActionProvider.configSha256,
          policies: { ally: policyAForCell, enemy: policyBForCell },
          deterministicNoLuck: true,
          actorObservableSelectorBoundaryEnforced: true,
          complete: true, terminal: true,
          winnerSide: 'ally', draw: false, outcomeKnown: true,
          finalStateHash: terminalHashes[0], actionCount: maxPlies
        },
        {
          scenarioId: root.scenarioId,
          initialStateCluster: root.clusterId,
          initialStateHash: root.initialStateSha256,
          randomSeed: root.randomSeed,
          simulatorVersion: lockCellForPair.populationContract.simulatorVersion,
          legalActionProviderId: legalActionProvider.id,
          legalActionProviderConfigHash: legalActionProvider.configSha256,
          policies: { ally: policyBForCell, enemy: policyAForCell },
          deterministicNoLuck: true,
          actorObservableSelectorBoundaryEnforced: true,
          complete: true, terminal: true,
          winnerSide: 'ally', draw: false, outcomeKnown: true,
          finalStateHash: terminalHashes[1], actionCount: maxPlies
        }
      ];
      const results = [
        {
          complete: true, terminal: true, winner: 'A',
          policyASeat: 'ally', policyBSeat: 'enemy',
          initialStateSha256: root.initialStateSha256,
          scenarioSha256, seed: root.randomSeed, simulatorConfigSha256,
          terminalStateSha256: terminalHashes[0]
        },
        {
          complete: true, terminal: true, winner: 'B',
          policyASeat: 'enemy', policyBSeat: 'ally',
          initialStateSha256: root.initialStateSha256,
          scenarioSha256, seed: root.randomSeed, simulatorConfigSha256,
          terminalStateSha256: terminalHashes[1]
        }
      ];
      return {
        pair: {
          provenance, complete: true, terminal: true,
          policyA: policyAForCell, policyB: policyBForCell,
          initialStateSha256: root.initialStateSha256,
          scenarioSha256, simulatorConfigSha256, seed: root.randomSeed,
          sourceRootIdentitySha256: root.sourceRootIdentitySha256,
          sourceRootReceiptSha256: root.sourceRootReceiptSha256,
          populationRootReceiptSha256: root.populationRootReceiptSha256,
          rootClusterManifestSha256: validatedTrainingRootInventory.manifestSha256,
          rolloutFeatureProviderIdentity: providerIdentity,
          rolloutFeatureProviderIdentitySha256: providerIdentitySha256,
          pairId
        },
        results,
        games
      };
    });
    return {
      populationId: lockCellForPair.populationContract.populationId,
      matchMode: lockCellForPair.populationContract.matchMode,
      populationContract: {
        contract: lockCellForPair.populationContract,
        sha256: lockCellForPair.populationContractSha256
      },
      legalActionProvider,
      policyIdentities: { policyA: policyAForCell, policyB: policyBForCell },
      sourceRootCount: rootsByClusterForCell.size,
      tournament: {
        metadata: {
          schema: 'veyra.engine_selfplay_tournament_research274.v1',
          provenance,
          simulatorVersion: lockCellForPair.populationContract.simulatorVersion,
          legalActionProvider: {
            id: legalActionProvider.id,
            configSha256: legalActionProvider.configSha256
          },
          rolloutFeatureProviderIdentity: providerIdentity,
          rolloutFeatureProviderIdentitySha256: providerIdentitySha256,
          policies: { A: policyAForCell, B: policyBForCell }
        },
        scheduledPairCount: rootsByClusterForCell.size,
        completedPairCount: pairResultsForCell.length,
        blockedPairCount: 0,
        pairResults: pairResultsForCell,
        blockedMatches: [],
        terminalOutcomeCounts: {
          policyAWins: pairResultsForCell.length,
          policyBWins: pairResultsForCell.length,
          draws: 0,
          unclassified: 0
        }
      },
      wpr: {}
    };
  };
  const trainingCellsForReadiness = lock.cells.map(makePairCell);
  const firstLockCell = lock.cells[0];
  const firstCell = trainingCellsForReadiness.find(row =>
    row.populationId + '::' + row.matchMode === firstLockCell.cellKey);
  const firstRoots = validatedTrainingRootInventory.rootsByCell.get(firstLockCell.cellKey);
  const rootBySourceIdentity = new Map([...firstRoots.values()].map(root =>
    [root.sourceRootIdentitySha256, root]));
  const firstPolicy = firstLockCell.policies.A;
  const makeBoundWprRows = (cellFixture, lockCellForRows, role, maxRoots = 20) => {
    const selectedPairs = cellFixture.tournament.pairResults.slice(0, maxRoots);
    const rows = selectedPairs.flatMap(pairResult => pairResult.results.map((result, pairGameIndex) => {
      const root = rootBySourceIdentity.get(pairResult.pair.sourceRootIdentitySha256);
      const features = Object.fromEntries(featureNames.map((name, index) => [
        name, index % 2 === 0 ? 0.25 : -0.25
      ]));
      return {
        provenance: {
          kind: 'engine_self_play',
          humanActionLabels: false,
          historicalWinnerLabel: false
        },
        complete: true, terminal: true,
        policyId: firstPolicy.id,
        policyVersion: firstPolicy.version,
        policyConfigSha256: firstPolicy.configSha256,
        simulatorVersion: lockCellForRows.populationContract.simulatorVersion,
        deterministicNoLuck: true,
        populationId: lockCellForRows.populationContract.populationId,
        matchMode: lockCellForRows.populationContract.matchMode,
        populationContractSha256: lockCellForRows.populationContractSha256,
        cluster: root.clusterId,
        initialStateCluster: root.clusterId,
        initialStateSha256: root.initialStateSha256,
        initialStateSnapshot: root.initialStateSnapshot,
        rootProvenanceStatus: 'source_generated_r557',
        syntheticOnly: true,
        sourceEvidenceSha256: null,
        sourceRootIdentitySha256: root.sourceRootIdentitySha256,
        sourceRootReceiptSha256: root.sourceRootReceiptSha256,
        sourceRootReceipt: root.sourceRootReceipt,
        populationRootReceiptSha256: root.populationRootReceiptSha256,
        populationRootReceipt: root.populationRootReceipt,
        rootClusterManifestSha256: validatedTrainingRootInventory.manifestSha256,
        seedManifestSha256: lock.r557.seedManifestSha256,
        rootGeneratorId: lock.r557.rootGeneratorId,
        rootGeneratorVersion: lock.r557.rootGeneratorVersion,
        rootGeneratorConfigSha256: lock.r557.rootGeneratorConfigSha256,
        rolloutFeatureProviderIdentity: providerIdentity,
        rolloutFeatureProviderIdentitySha256: providerIdentitySha256,
        features,
        stateFeaturesSha256: digest(features),
        pairId: pairResult.pair.pairId,
        pairGameIndex,
        decisionStateSha256: digest({
          pairId: pairResult.pair.pairId,
          pairGameIndex,
          policyRole: role
        }),
        decisionPly: 0,
        decisionSource: 'actual_decision',
        terminalStateSha256: result.terminalStateSha256,
        outcome: result.winner === role ? 'ally' : 'enemy'
      };
    }));
    return rows;
  };
  const firstPolicyKey = firstPolicy.id + '@' + firstPolicy.version + ':' + firstPolicy.configSha256;
  const firstPolicyRows = makeBoundWprRows(firstCell, firstLockCell, 'A');
  const firstPolicyModel = runtime.Learning.trainWpr({
    rollouts: firstPolicyRows,
    featureNames,
    policyId: firstPolicy.id,
    policyVersion: firstPolicy.version,
    policyConfigSha256: firstPolicy.configSha256,
    epochs: lock.budgets.wprFit.epochs,
    learningRate: lock.budgets.wprFit.learningRate,
    lambda: lock.budgets.wprFit.lambda
  });
  assert.equal(firstPolicyRows.length, 40,
    'the readiness model uses both seat-swapped games for each of twenty training roots');
  assert.ok(firstPolicyRows.every(row => row.syntheticOnly === true
    && row.sourceEvidenceSha256 === null
    && !Object.prototype.hasOwnProperty.call(row, 'sourceMatchIdSha256')),
  'every admitted WPR training row retains synthetic-only evidence and no observed-match identity');
  assert.equal(firstPolicyModel.trainingInitialStateClusters.length, 20);
  assert.equal(firstPolicyModel.trainingRootIdentities.length, 20);
  assert.equal(firstPolicyModel.trainingDecisiveInitialStateClusterCount, 20);
  assert.deepEqual(firstPolicyModel.trainingInitialStateClusters, [...firstRoots.keys()].sort(),
    'the fitted WPR model’s independent units are the exact twenty validated R557.4 source-root clusters');
  firstCell.wpr[firstPolicyKey] = {
    disposition: 'trained_development_only_uncalibrated',
    model: firstPolicyModel,
    rollouts: firstPolicyRows
  };
  for (const trainingCell of trainingCellsForReadiness) {
    const declaredLockCell = lock.cells.find(row =>
      row.cellKey === trainingCell.populationId + '::' + trainingCell.matchMode);
    for (const role of ['A', 'B']) {
      const policy = declaredLockCell.policies[role];
      const policyKey = policy.id + '@' + policy.version + ':' + policy.configSha256;
      if (trainingCell.wpr[policyKey]) continue;
      trainingCell.wpr[policyKey] = {
        disposition: 'NOT_RUN',
        blocker: {
          code: 'STAGE_D_POLICY_TRAINING_ENTRY_NOT_RUN',
          message: 'Deterministic test fixture leaves this preregistered policy explicitly NOT_RUN.'
        }
      };
    }
  }
  const readinessReceiptCore = {
    schema: 'veyra.plan07.stage_d.training_run.r557_v4.v1',
    trainingLockSha256: lock.lockSha256,
    trainingLockIdentitySha256: lock.identitySha256,
    candidateCoverage: {
      disposition: 'NOT_ESTABLISHED_KNOWN_SUBSET_DIAGNOSTIC_ONLY',
      receiptSha256: null,
      scope: 'known_subset_diagnostic',
      coverageMode: null,
      review: null,
      cells: []
    },
    createdAt: '2026-12-17T00:00:00.000Z',
    runnerSourceSha256: lock.sourceSha256['scripts/run_stage_d_training.js'],
    sourceCommit: 'a'.repeat(40),
    runScope: 'r557_v4_training_partition_only',
    evidenceClassification: 'engine_simulator_self_play_development',
    qualificationEligible: false,
    finalTestAccessed: false,
    calibrationAccessed: false,
    modelSelectionAccessed: false,
    actionSubmissionEnabled: false,
    source: {
      seedManifestSha256: trainingOnlyRootBundle.seedManifestSha256,
      rootClusterManifest: trainingOnlyRootBundle.rootClusterManifest,
      sourceRootRegistrySha256: trainingOnlyRootBundle.sourceRootReceiptRegistrySha256,
      populationRootReceiptRegistrySha256: trainingOnlyRootBundle.populationRootReceiptRegistrySha256,
      rootCount: 20,
      trainingSeeds: trainingOnlyRootBundle.trainingSeeds,
      simulatorVersion: runtime.Counterfactual.SIMULATION_VERSION,
      rootGeneratorVersion: 'r557.4'
    },
    providers: {
      legalActionProvider: {
        ids: [lock.providers.legalAction.id],
        configSha256s: [lock.providers.legalAction.configSha256],
        evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
        actorLoadoutAuthenticated: false,
        tier0Eligible: false
      },
      rolloutFeatureProvider: lock.providers.rolloutFeatures.id
    },
    cells: trainingCellsForReadiness
  };
  const readinessTraining = trainingRunner.sealTrainingReceipt(readinessReceiptCore);
  const substitutedLegalProviderTraining = trainingRunner.sealTrainingReceipt({
    ...readinessReceiptCore,
    providers: {
      ...readinessReceiptCore.providers,
      legalActionProvider: {
        ...readinessReceiptCore.providers.legalActionProvider,
        ids: ['substituted-legal-action-provider']
      }
    }
  });
  assert.throws(() => rootSource.validateR557V4TrainingReceiptIdentityForTest(
    substitutedLegalProviderTraining, lock
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_TRAINING_PROVIDER_IDENTITY_MISMATCH',
  'the top-level training receipt cannot declare a legal-action provider outside its lock');
  // The production shortlist now validates the attested receipt graph
  // without regenerating training roots. Keep the same throwing Proxy used
  // by the outer test guard so any accidental call to a root generator is
  // detected even inside the actual candidate-shortlist consumer.
  const trainingOnlyRuntime = { ...runtime, RootSource: rootSource };
  const sourceGeneratorCallsBeforeSelection = sourceRootGeneratorCalls.count;
  const populationGeneratorCallsBeforeSelection = populationRootGeneratorCalls.count;
  const readinessShortlist = selectionRunner.buildCandidateShortlist(
    readinessTraining, lock, trainingOnlyRuntime
  );
  const readinessGate = selectionRunner.buildR557V4PreselectionGate(
    readinessTraining, lock, readinessShortlist, trainingOnlyRuntime
  );

  // Exercise a genuine capability-bearing plan issued by buildSelectionPlan().
  // PR validation has no id-token:write permission, so the real RootSource
  // issuer must remain unavailable here. Substitute only that issuer boundary
  // and its scoped inventory projection; the runner still creates and stores
  // the real per-plan WeakMap capability. The inventory contains synthetic
  // test-only rows, and the guarded source-root generators remain forbidden.
  // Separate RootSource contracts verify that real selection authorization
  // requires a current protected-main OIDC token before releasing seeds.
  const testSelectionAuthorization = Object.freeze({ testOnly: true });
  const testSelectionInventory = {
    schema: 'veyra.plan07.simulator_root_seed_inventory.r557.v4.model_selection.v2',
    evidenceScope: 'engine_simulator',
    observedSourceMatchClusterCount: 0,
    observedGameWprQualification: 'NOT_QUALIFIED',
    rootGeneratorId: lock.r557.rootGeneratorId,
    rootGeneratorVersion: lock.r557.rootGeneratorVersion,
    simulatorVersion: runtime.Counterfactual.SIMULATION_VERSION,
    seedProtocol: 'deterministic_no_luck',
    splitProtocol: 'frozen_root_cluster_partition_v4',
    splitPartitionScope: 'model_selection',
    seedManifestSha256: lock.r557.seedManifestSha256,
    seeds: Array.from({ length: 12 }, (_, index) => ({
      seedId: 'runner-capability-test-selection-' + String(index + 1).padStart(2, '0'),
      seed: 0xffffffff - index,
      splitPartition: 'model_selection'
    }))
  };
  let selectionInventoryReadCount = 0;
  const selectionCapabilityRootSource = {
    ...rootSource,
    authorizeR557V4ModelSelection: () => testSelectionAuthorization,
    getModelSelectionSeedInventory(version, authorization) {
      selectionInventoryReadCount += 1;
      assert.equal(version, 'r557.4');
      assert.strictEqual(authorization, testSelectionAuthorization,
        'selection inventory projection must receive the issuer result held by the new plan');
      return testSelectionInventory;
    }
  };
  const selectionCapabilityRuntime = {
    ...trainingOnlyRuntime,
    RootSource: selectionCapabilityRootSource
  };
  const capabilityPlan = selectionRunner.buildSelectionPlan(
    readinessTraining, lock, selectionCapabilityRuntime
  );
  assert.ok(Object.isFrozen(capabilityPlan),
    'buildSelectionPlan must issue a frozen source-authorized plan instance');
  assert.equal(capabilityPlan.modelSelectionSeeds.length, 12,
    'the issued plan must bind the scoped twelve-row test inventory');
  assert.strictEqual(
    selectionRunner.getR557V4SelectionTrainingAuthorization(
      capabilityPlan, selectionCapabilityRuntime
    ),
    testSelectionAuthorization,
    'the genuine plan object must carry the exact opaque authorization capability in the runner WeakMap'
  );
  const capabilityPlanIdentity = capabilityPlan;
  capabilityPlan.modelSelectionSeeds[0].seed -= 1;
  assert.strictEqual(capabilityPlan, capabilityPlanIdentity,
    'nested mutation must preserve the original capability-bearing top-level plan identity');
  const capabilityAttemptDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'veyra-r494-v4-issued-plan-integrity-')
  );
  const capabilityMarkerPath = path.join(capabilityAttemptDirectory, 'selection-attempt.json');
  const sourceRootsBeforeCapabilityCheck = sourceRootGeneratorCalls.count;
  const populationRootsBeforeCapabilityCheck = populationRootGeneratorCalls.count;
  try {
    assert.throws(
      () => selectionRunner.reserveSelectionAttempt(
        capabilityPlan, capabilityMarkerPath, selectionCapabilityRuntime
      ),
      error => error.code === 'R494_MODEL_SELECTION_PLAN_DIGEST_MISMATCH',
      'reservation must reject nested mutation of a genuine capability-bearing plan'
    );
    assert.equal(fs.existsSync(capabilityMarkerPath), false,
      'a mutated issued plan must fail before any attempt marker is written');
    assert.throws(
      () => selectionRunner.validateAttemptMarker(
        {}, capabilityPlan, selectionCapabilityRuntime
      ),
      error => error.code === 'R494_MODEL_SELECTION_PLAN_DIGEST_MISMATCH',
      'attempt validation must also re-digest the same issued plan before marker acceptance'
    );
    assert.equal(sourceRootGeneratorCalls.count, sourceRootsBeforeCapabilityCheck,
      'issued-plan digest rejection must happen before selection source-root generation');
    assert.equal(populationRootGeneratorCalls.count, populationRootsBeforeCapabilityCheck,
      'issued-plan digest rejection must happen before selection population-root generation');
    assert.equal(selectionInventoryReadCount, 1,
      'reservation and marker validation must reject the tampered issued plan before another model-selection inventory read');
  } finally {
    fs.rmSync(capabilityAttemptDirectory, { recursive: true, force: true });
  }

  // A valid reservation does not make later shallow-frozen plan edits safe.
  // Mutate the same capability-bearing plan only after its marker is written,
  // then drive the actual execution entry point. It must revalidate before
  // requesting selection seeds or generating source/population roots.
  const postReservationPlan = selectionRunner.buildSelectionPlan(
    readinessTraining, lock, selectionCapabilityRuntime
  );
  const postReservationDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'veyra-r494-v4-post-reservation-integrity-')
  );
  const postReservationMarkerPath = path.join(postReservationDirectory, 'selection-attempt.json');
  const postReservationOutputPath = path.join(postReservationDirectory, 'selection-receipt.json');
  const rootsBeforePostReservationCheck = {
    source: sourceRootGeneratorCalls.count,
    population: populationRootGeneratorCalls.count
  };
  try {
    const reservedMarker = selectionRunner.reserveSelectionAttempt(
      postReservationPlan, postReservationMarkerPath, selectionCapabilityRuntime
    );
    assert.equal(fs.existsSync(postReservationMarkerPath), true,
      'an intact issued plan can reserve its one-shot attempt marker');
    const inventoryReadsBeforePostReservationExecution = selectionInventoryReadCount;
    postReservationPlan.modelSelectionSeeds[0].seed -= 1;
    assert.throws(
      () => selectionRunner.executeSelection(
        readinessTraining, lock, postReservationPlan, reservedMarker,
        postReservationOutputPath, null, selectionCapabilityRuntime
      ),
      error => error.code === 'R494_MODEL_SELECTION_PLAN_DIGEST_MISMATCH',
      'execution must reject a post-reservation nested plan mutation before model-selection root access'
    );
    assert.equal(fs.existsSync(postReservationMarkerPath), true,
      'failed post-reservation integrity validation must not rewrite or delete the already-reserved marker');
    assert.equal(fs.existsSync(postReservationOutputPath), false,
      'a tampered post-reservation plan must not produce a selection receipt');
    assert.equal(sourceRootGeneratorCalls.count, rootsBeforePostReservationCheck.source,
      'post-reservation plan mutation must be rejected before selection source-root generation');
    assert.equal(populationRootGeneratorCalls.count, rootsBeforePostReservationCheck.population,
      'post-reservation plan mutation must be rejected before selection population-root generation');
    assert.equal(selectionInventoryReadCount, inventoryReadsBeforePostReservationExecution,
      'post-reservation execution must reject the mutated plan before another model-selection inventory read');
  } finally {
    fs.rmSync(postReservationDirectory, { recursive: true, force: true });
  }

  const readinessPolicyContext = rootSourceModule.validateR557V4TrainingPolicyRowsForTest(
    readinessTraining, lock, receiptOnlyTrainingRootInventory, providerIdentity
  );
  const firstReadyEvidence = readinessPolicyContext.policyEvidence
    .get(firstLockCell.cellKey).get(firstPolicyKey);
  const firstReadyGroup = readinessShortlist.candidateGroups.find(group =>
    group.descriptor.cellKey === firstLockCell.cellKey
      && group.descriptor.policyKey === firstPolicyKey);
  assert.ok(firstReadyGroup, 'the trained policy must produce one candidate group');
  for (const candidate of firstReadyGroup.candidates) {
    const descriptor = candidate.descriptor;
    const model = candidate.model;
    const descriptorCore = { ...descriptor };
    delete descriptorCore.candidateSha256;
    assert.equal(descriptor.candidateSha256, digest(descriptorCore));
    assert.equal(descriptor.cellKey, firstLockCell.cellKey);
    assert.equal(descriptor.populationId, firstLockCell.populationContract.populationId);
    assert.equal(descriptor.matchMode, firstLockCell.populationContract.matchMode);
    assert.equal(descriptor.populationContractSha256, firstLockCell.populationContractSha256);
    assert.equal(descriptor.modelSha256, model.modelSha256);
    assert.equal(descriptor.policyKey, firstPolicyKey);
    assert.equal(descriptor.trainingRowsSha256, firstReadyEvidence.trainingRowsSha256);
    assert.equal(descriptor.baselineTrainingModelSha256, firstReadyEvidence.trainingBaselineModelSha256);
    assert.deepEqual(descriptor.trainingInitialStateClusters, firstReadyEvidence.trainingClusterIds);
    assert.equal(descriptor.featureProviderIdentitySha256, digest(providerIdentity));
    assert.deepEqual(descriptor.featureProviderIdentity, providerIdentity);
    assert.equal(descriptor.featureNamesSha256, digest(featureNames));
    assert.equal(model.trainingRowsSha256, firstReadyEvidence.trainingRowsSha256);
    assert.equal(model.policyId, firstReadyEvidence.policyIdentity.id);
    assert.equal(model.policyVersion, firstReadyEvidence.policyIdentity.version);
    assert.equal(model.policyConfigSha256, firstReadyEvidence.policyIdentity.configSha256);
    assert.equal(model.rolloutFeatureProviderIdentitySha256, digest(providerIdentity));
    assert.deepEqual(model.rolloutFeatureProviderIdentity, providerIdentity);
    assert.deepEqual(model.featureNames, featureNames);
    assert.deepEqual(model.trainerOptions, descriptor.trainerOptions);
  }
  const readinessValidation = rootSource.validateR557V4PreselectionForTest(
    readinessTraining, lock, readinessGate, readinessShortlist
  );
  assert.equal(sourceRootGeneratorCalls.count, sourceGeneratorCallsBeforeSelection,
    'production shortlist validation must not invoke the source-root generator');
  assert.equal(populationRootGeneratorCalls.count, populationGeneratorCallsBeforeSelection,
    'production shortlist validation must not invoke the population-root generator');
  assert.equal(readinessValidation.policyContext.readyPolicyCount, 1);
  assert.equal(readinessValidation.policyContext.notRunPolicyCount, 11);
  assert.equal(readinessValidation.policyContext.notQualifiedPolicyCount, 0);
  assert.equal(readinessValidation.policyContext.evidenceScope, 'engine_simulator');
  assert.equal(readinessValidation.policyContext.observedSourceMatchClusterCount, 0);
  assert.equal(readinessValidation.rootInventory.trainingClusters.length, 20);
  assert.equal(readinessGate.trainingRootCount, 20);
  assert.equal(readinessGate.selectionPartitionRead, false);
  assert.equal(readinessGate.selectionRootsGenerated, false);
  assert.equal(readinessGate.attemptReserved, false);
  assert.equal(readinessGate.calibrationPartitionRead, false);
  assert.equal(readinessGate.finalTestPartitionRead, false);
  assert.equal(readinessGate.modelQualification, 'not_qualified');
  assert.equal(readinessTraining.source.rootClusterManifest.splitPartitionScope, 'training');
  assert.equal(readinessTraining.source.rootClusterManifest.splitManifest.modelSelectionClusters.length, 0);
  assert.equal(readinessTraining.source.rootClusterManifest.splitManifest.calibrationClusters.length, 0);
  assert.equal(readinessTraining.source.rootClusterManifest.splitManifest.finalTestClusters.length, 0);
  const readyPolicyEvidence = readinessValidation.policyContext.policyEvidence
    .get(firstLockCell.cellKey).get(firstPolicyKey);
  assert.equal(readyPolicyEvidence.disposition, 'READY_FOR_MODEL_SELECTION');
  assert.equal(readyPolicyEvidence.evidenceScope, 'engine_simulator');
  assert.equal(readyPolicyEvidence.observedSourceMatchClusterCount, 0);
  assert.equal(readyPolicyEvidence.trainingClusterCount, 20);
  assert.equal(readinessGate.observedGameWprQualification, 'NOT_QUALIFIED');
  assert.equal(readinessGate.evidenceScope, 'engine_simulator');
  assert.equal(readinessGate.observedSourceMatchClusterCount, 0);
  assert.equal(readinessGate.minimumIndependentTrainingRootClustersPerPolicy, 12);
  assert.ok(readinessTraining.cells.every(row => row.tournament.pairResults.length
    + row.tournament.blockedMatches.length === 20),
  'all six policy cells retain exact dispositions for all twenty synthetic roots');
  assert.ok(readinessTraining.cells.every(row => row.tournament.pairResults.length === 20),
    'all six positive-path pair ledgers contain both terminal seat-swapped games for every root');

  // Eleven unique roots must fail at the maintained policy validator, even
  // when all retained outcomes are decisive and the WPR model itself fits.
  const firstCellEleven = {
    ...firstCell,
    tournament: {
      ...firstCell.tournament,
      completedPairCount: 11,
      blockedPairCount: 9,
      pairResults: firstCell.tournament.pairResults.slice(0, 11),
      blockedMatches: [...validatedTrainingRootInventory.rootsByCell.get(firstLockCell.cellKey).values()]
        .slice(11).map(root => ({
          scenarioId: root.scenarioId,
          initialStateCluster: root.clusterId,
          code: 'TEST_BLOCKED',
          message: 'The under-floor fixture explicitly blocks this training root.'
        })),
      terminalOutcomeCounts: {
        policyAWins: 11,
        policyBWins: 11,
        draws: 0,
        unclassified: 0
      }
    },
    wpr: { ...firstCell.wpr }
  };
  const elevenRows = makeBoundWprRows(firstCellEleven, firstLockCell, 'A', 11);
  const elevenModel = runtime.Learning.trainWpr({
    rollouts: elevenRows,
    featureNames,
    policyId: firstPolicy.id,
    policyVersion: firstPolicy.version,
    policyConfigSha256: firstPolicy.configSha256,
    epochs: lock.budgets.wprFit.epochs,
    learningRate: lock.budgets.wprFit.learningRate,
    lambda: lock.budgets.wprFit.lambda
  });
  firstCellEleven.wpr[firstPolicyKey] = {
    disposition: 'trained_development_only_uncalibrated',
    model: elevenModel,
    rollouts: elevenRows
  };
  const underFloorTraining = trainingRunner.sealTrainingReceipt({
    ...readinessReceiptCore,
    cells: [firstCellEleven, ...trainingCellsForReadiness.slice(1)]
  });
  assert.throws(() => rootSourceModule.validateR557V4TrainingPolicyRowsForTest(
    underFloorTraining, lock, readinessValidation.rootInventory, providerIdentity
  ), error => error.code === 'R557_PRESELECTION_AUTHORIZATION_WPR_CLUSTER_FLOOR',
  'eleven distinct synthetic training roots fail the exact policy readiness floor');

  // The same exact root receipt/row binding rejects an attempt to alias one
  // root's state hash to another cluster before the READY policy can be used.
  const aliasedRows = firstPolicyRows.map((row, index) => index === 1
    ? { ...row, initialStateCluster: firstPolicyRows[0].initialStateCluster + '-alias',
      cluster: firstPolicyRows[0].initialStateCluster + '-alias' }
    : row);
  assert.throws(() => runtime.Learning.trainWpr({
    rollouts: aliasedRows,
    featureNames,
    policyId: firstPolicy.id,
    policyVersion: firstPolicy.version,
    policyConfigSha256: firstPolicy.configSha256,
    epochs: lock.budgets.wprFit.epochs,
    learningRate: lock.budgets.wprFit.learningRate,
    lambda: lock.budgets.wprFit.lambda
  }), error => error.code === 'SELFPLAY_CLUSTER_IDENTITY_MISMATCH',
  'the maintained WPR learner rejects one initial-state identity assigned to a different training cluster');
}

assert.equal(sourceRootGeneratorCalls.count, 0,
  'the entire PR contract must make zero production generateSourceRoot calls');
assert.equal(populationRootGeneratorCalls.count, 0,
  'the entire PR contract must make zero production generatePopulationRoot calls');
assert.equal(indirectRootGeneratorCalls, 0,
  'the entire PR contract must make zero indirect production root-generation calls');

process.stdout.write('R557 v4 read-only model-selection/OIDC contracts passed\\n');
