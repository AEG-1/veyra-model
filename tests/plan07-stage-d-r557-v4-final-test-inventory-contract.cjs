'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const RootSource = require('../training/pipeline/engine_simulator_root_source.js');

assert.equal(typeof RootSource.authorizeR557V4FinalTest, 'function',
  'the final-test gate exposes a dedicated upstream-receipt authorization issuer');
assert.equal(typeof RootSource.getFinalTestSeedInventory, 'function',
  'the maintained RootSource retains one canonical final-test inventory API');

const forgedCalibrationReceipt = Object.freeze({
  schema: 'veyra.plan07.stage_d.calibration_run.r557_v4.v1',
  receiptSha256: 'a'.repeat(64),
  selectionReceiptSha256: 'b'.repeat(64),
  trainingReceiptSha256: 'c'.repeat(64)
});
const forgedSelectionReceipt = Object.freeze({
  schema: 'veyra.plan07.stage_d.model_selection_receipt.r494_v4.v1',
  receiptSha256: 'b'.repeat(64),
  planSha256: 'd'.repeat(64),
  trainingReceiptSha256: 'c'.repeat(64)
});

// Reject before receipt parsing or split projection: final-test seed IDs must
// remain unread unless the exact training, selection and calibration files
// were each verified against their protected-main workflow attestation.
for (const capability of [undefined, {}, Object.freeze({
  schema: 'veyra.plan07.stage_d.final_test_inventory_authorization.r557_v4.v1',
  calibrationReceiptSha256: forgedCalibrationReceipt.receiptSha256,
  selectionReceiptSha256: forgedSelectionReceipt.receiptSha256,
  seedManifestSha256: 'e'.repeat(64)
})]) {
  assert.throws(() => RootSource.getFinalTestSeedInventory(
    'r557.4', forgedCalibrationReceipt, forgedSelectionReceipt, capability
  ), error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_REQUIRED',
  'self-digested receipt JSON or a caller-created/copy token cannot disclose final-test seeds');
}

assert.throws(() => RootSource.getFinalTestSeedInventory(
  'r557.4', forgedCalibrationReceipt, forgedSelectionReceipt
), error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_REQUIRED',
'a plain calibration/selection receipt pair is not final-test authority');

assert.equal(typeof RootSource.validateR557V4FinalTestAuthorizationBindings, 'function',
  'the final-test capability exposes a pure exact-binding contract');
assert.equal(typeof RootSource.verifyR557V4CurrentRunAuthorization, 'function',
  'the protected workflow has a non-minting current-run OIDC preflight');

const oidcNow = Math.floor(Date.now() / 1000);
const oidcRuntime = {
  GITHUB_REF: 'refs/heads/main',
  GITHUB_SHA: 'a'.repeat(40),
  GITHUB_RUN_ID: '123456789',
  GITHUB_RUN_ATTEMPT: '2'
};
const fixtureKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const fixtureJwk = {
  ...fixtureKeys.publicKey.export({ format: 'jwk' }),
  kid: 'r557-final-test-fixture-key',
  use: 'sig',
  alg: 'RS256'
};
const fixtureClaims = {
  iss: 'https://token.actions.githubusercontent.com',
  aud: 'urn:veyra:stage-d:r557-v4:final-test',
  repository: 'AEG-1/veyra-model',
  repository_id: '1483939816',
  repository_owner: 'AEG-1',
  ref: 'refs/heads/main',
  ref_type: 'branch',
  workflow_ref: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-final-test-r557-v4.yml@refs/heads/main',
  workflow_sha: oidcRuntime.GITHUB_SHA,
  event_name: 'workflow_run',
  run_id: oidcRuntime.GITHUB_RUN_ID,
  run_attempt: oidcRuntime.GITHUB_RUN_ATTEMPT,
  runner_environment: 'github-hosted',
  jti: 'r557-final-test-fixture-jti',
  iat: oidcNow,
  nbf: oidcNow - 1,
  exp: oidcNow + 240
};
function signFixtureClaims(claims, keyPair = fixtureKeys, kid = fixtureJwk.kid) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'RS256', typ: 'JWT', kid });
  const payload = encode(claims);
  const signingInput = header + '.' + payload;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), keyPair.privateKey);
  return signingInput + '.' + signature.toString('base64url');
}
const fixtureToken = signFixtureClaims(fixtureClaims);
const verifiedFixtureClaims = RootSource.verifyR557V4GitHubOidcTokenWithJwks(
  fixtureToken, fixtureClaims.aud, { keys: [fixtureJwk] }
);
assert.deepEqual(verifiedFixtureClaims, fixtureClaims,
  'a correctly signed RS256 final-test JWT verifies against its pinned fixture JWKS');
assert.equal(RootSource.validateR557V4CurrentRunClaims(
  verifiedFixtureClaims, 'final_test', oidcRuntime
).scope, 'final_test');

const otherKeyPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const badSignatureToken = signFixtureClaims(fixtureClaims, otherKeyPair);
assert.throws(() => RootSource.verifyR557V4GitHubOidcTokenWithJwks(
  badSignatureToken, fixtureClaims.aud, { keys: [fixtureJwk] }
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_SIGNATURE_INVALID',
'a valid-looking claim set signed by an untrusted key cannot pass the signature verifier');
const unknownKeyToken = signFixtureClaims(fixtureClaims, fixtureKeys, 'unknown-key-id');
assert.throws(() => RootSource.verifyR557V4GitHubOidcTokenWithJwks(
  unknownKeyToken, fixtureClaims.aud, { keys: [fixtureJwk] }
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_INVALID',
'an OIDC JWT key ID outside the issuer JWKS is rejected');
const wrongAudienceClaims = { ...fixtureClaims, aud: 'urn:veyra:stage-d:r557-v4:model-selection' };
assert.throws(() => RootSource.verifyR557V4GitHubOidcTokenWithJwks(
  signFixtureClaims(wrongAudienceClaims), fixtureClaims.aud, { keys: [fixtureJwk] }
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_AUDIENCE_INVALID',
'a correctly signed token for another split audience is rejected');
const wrongWorkflowClaims = {
  ...fixtureClaims,
  workflow_ref: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-calibration-r557-v4.yml@refs/heads/main'
};
assert.throws(() => RootSource.validateR557V4CurrentRunClaims(
  RootSource.verifyR557V4GitHubOidcTokenWithJwks(
    signFixtureClaims(wrongWorkflowClaims), fixtureClaims.aud, { keys: [fixtureJwk] }
  ), 'final_test', oidcRuntime
), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_CLAIMS_INVALID',
'a correctly signed token for the calibration workflow cannot authorize final-test');

const bindingSelectionReceipt = {
  receiptSha256: '9'.repeat(64),
  trainingReceiptSha256: '4'.repeat(64),
  trainingSourceCommit: '1'.repeat(40),
  trainingLockSha256: '6'.repeat(64),
  trainingLockIdentitySha256: '7'.repeat(64),
  selectionWorkflowCommit: '2'.repeat(40),
  rootClusterManifest: { sha256: 'b'.repeat(64) }
};
const bindingCalibrationReceipt = {
  receiptSha256: 'c'.repeat(64),
  trainingReceiptSha256: bindingSelectionReceipt.trainingReceiptSha256,
  trainingLockSha256: bindingSelectionReceipt.trainingLockSha256,
  trainingLockIdentitySha256: bindingSelectionReceipt.trainingLockIdentitySha256,
  selectionReceiptSha256: bindingSelectionReceipt.receiptSha256,
  calibrationRootManifest: { rootClusterManifestSha256: 'e'.repeat(64) },
  evaluatorIdentity: { calibrationWorkflowCommit: '3'.repeat(40) }
};
const bindingRun = {
  scope: 'final_test',
  audience: 'urn:veyra:stage-d:r557-v4:final-test',
  workflowPath: '.github/workflows/plan07-stage-d-final-test-r557-v4.yml',
  workflowRef: 'AEG-1/veyra-model/.github/workflows/plan07-stage-d-final-test-r557-v4.yml@refs/heads/main',
  workflowSha: '1'.repeat(40),
  runId: '123456789',
  runAttempt: '2',
  eventName: 'workflow_run',
  jtiSha256: '5'.repeat(64),
  tokenSha256: '6'.repeat(64)
};
const bindingProof = Object.freeze({
  schema: 'veyra.plan07.stage_d.final_test_inventory_authorization.r557_v4.v1',
  seedManifestSha256: RootSource.getSeedManifestSha256('r557.4'),
  trainingReceiptSha256: bindingSelectionReceipt.trainingReceiptSha256,
  trainingSourceCommit: bindingSelectionReceipt.trainingSourceCommit,
  trainingReceiptAttestationSha256: '7'.repeat(64),
  trainingLockSha256: bindingSelectionReceipt.trainingLockSha256,
  trainingLockIdentitySha256: bindingSelectionReceipt.trainingLockIdentitySha256,
  trainingRootClusterManifestSha256: '8'.repeat(64),
  selectionReceiptSha256: bindingSelectionReceipt.receiptSha256,
  selectionReceiptAttestationSha256: '9'.repeat(64),
  selectionRootClusterManifestSha256: bindingSelectionReceipt.rootClusterManifest.sha256,
  selectionWorkflowCommit: bindingSelectionReceipt.selectionWorkflowCommit,
  calibrationReceiptSha256: bindingCalibrationReceipt.receiptSha256,
  calibrationReceiptAttestationSha256: 'a'.repeat(64),
  calibrationRootManifestSha256: bindingCalibrationReceipt.calibrationRootManifest.rootClusterManifestSha256,
  calibrationWorkflowCommit: bindingCalibrationReceipt.evaluatorIdentity.calibrationWorkflowCommit,
  currentRunAuthorization: bindingRun
});
assert.equal(RootSource.validateR557V4FinalTestAuthorizationBindings(
  bindingProof, bindingCalibrationReceipt, bindingSelectionReceipt
), true, 'final-test authorization binds the three receipt chain and current protected-main run');

for (const field of [
  'trainingReceiptSha256',
  'trainingSourceCommit',
  'trainingLockSha256',
  'trainingLockIdentitySha256',
  'selectionReceiptSha256',
  'selectionRootClusterManifestSha256',
  'selectionWorkflowCommit',
  'calibrationReceiptSha256',
  'calibrationRootManifestSha256',
  'calibrationWorkflowCommit'
]) {
  assert.throws(() => RootSource.validateR557V4FinalTestAuthorizationBindings({
    ...bindingProof,
    [field]: 'f'.repeat(field.endsWith('Commit') ? 40 : 64)
  }, bindingCalibrationReceipt, bindingSelectionReceipt),
  error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_MISMATCH',
  'final-test capability rejects a mismatched upstream binding: ' + field);
}
assert.throws(() => RootSource.validateR557V4FinalTestAuthorizationBindings({
  ...bindingProof,
  calibrationRootManifestSha256: bindingCalibrationReceipt.calibrationRootManifest.sha256
}, bindingCalibrationReceipt, bindingSelectionReceipt),
error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_MISMATCH',
'the R495 rootClusterManifestSha256 field, not a generic sha256 alias, binds calibration roots');

const finalWorkflow = fs.readFileSync(path.resolve(__dirname, '../.github/workflows/plan07-stage-d-final-test-r557-v4.yml'), 'utf8');
const readOnlyJobStart = finalWorkflow.indexOf('  read-only-contracts:');
const trustedJobStart = finalWorkflow.indexOf('  protected-main-current-run-preflight:');
assert.ok(readOnlyJobStart >= 0 && trustedJobStart > readOnlyJobStart,
  'the final-test workflow separates PR contract checks from the protected-main identity job');
const readOnlyJob = finalWorkflow.slice(readOnlyJobStart, trustedJobStart);
const trustedJob = finalWorkflow.slice(trustedJobStart);
assert.ok(readOnlyJob.includes('contents: read'));
assert.ok(!readOnlyJob.includes('id-token: write'),
  'PR validation must never receive an Actions OIDC minting permission');
assert.ok(trustedJob.includes('id-token: write'),
  'the dedicated protected-main final-test workflow must request its own OIDC identity');
assert.ok(trustedJob.includes('node scripts/preflight_stage_d_final_test_oidc_r557_v4.js'));
assert.ok(!trustedJob.includes('getFinalTestSeedInventory'),
  'the preflight workflow must not project final-test IDs before #496 freezes the one-shot plan');

const savedOidcUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const savedOidcToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
try {
  delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  assert.throws(() => RootSource.authorizeR557V4FinalTest(
    null, null, null, null, null, null, null
  ), error => error.code === 'R557_CURRENT_WORKFLOW_OIDC_REQUIRED',
  'valid-looking or absent upstream receipts cannot mint final-test authority without the current job token');
} finally {
  if (savedOidcUrl === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  else process.env.ACTIONS_ID_TOKEN_REQUEST_URL = savedOidcUrl;
  if (savedOidcToken === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  else process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = savedOidcToken;
}

process.stdout.write('R557.4 final-test receipt-attestation inventory gate contract passed\n');
