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
const rootSourceModulePath = require.resolve('../training/pipeline/engine_simulator_root_source.js');
const rootSourceModule = require(rootSourceModulePath);
const sourceRootGeneratorCalls = { count: 0 };
const populationRootGeneratorCalls = { count: 0 };
const rootSource = new Proxy(rootSourceModule, {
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
    schema: 'veyra.plan07.stage_d.preselection_gate.r494_v4.v1',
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
assert.equal(sourceRootGeneratorCalls.count, 0,
  'PR validation must make zero generateSourceRoot calls');
assert.equal(populationRootGeneratorCalls.count, 0,
  'PR validation must make zero generatePopulationRoot calls');
assert.equal(indirectRootGeneratorCalls, 0,
  'PR validation must make zero indirect root-generation calls');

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

process.stdout.write('R557 v4 read-only model-selection/OIDC contracts passed\\n');
