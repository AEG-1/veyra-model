'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const {
  CLAIM_NAMES, COMPLETION_CLAIM_RECEIPT_SCHEMA, TRAINING_COMPLETION_EVIDENCE_SCHEMA,
  validateCompletionClaims, verifyCompletionClaimReceipts
} = require('../scripts/validate-completion-claims');

const root = path.resolve(__dirname, '..');
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const actualPlanSha256 = createHash('sha256')
  .update(fs.readFileSync(path.join(root, 'PLAN.md')))
  .digest('hex');
const release = readJson('qualification/production-release.json');
const registry = readJson('build/module-registry.json');
const engineManifest = readJson('work/CURRENT_ENGINE.json');

function canonicalValue(value) {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalValue(value[key])]));
  }
  return value;
}
function canonicalSha256(value) {
  return createHash('sha256').update(JSON.stringify(canonicalValue(value))).digest('hex');
}
function createCompletionReceiptBytes(
  name, claim, payload = { fixtureEvidenceId: name + '-fixture-1' }, evidenceArtifacts = []
) {
  const evidence = {
    schema: 'veyra.plan06.completion_evidence.' + name + '.v1',
    claimName: name,
    artifactHashes: structuredClone(claim.artifactHashes),
    payload,
    payloadSha256: canonicalSha256(payload)
  };
  const receipt = {
    schema: COMPLETION_CLAIM_RECEIPT_SCHEMA,
    claimName: name,
    value: claim.value,
    status: claim.status,
    planSha256: claim.artifactHashes.plan,
    engineSha256: claim.artifactHashes.engine,
    artifactHashes: structuredClone(claim.artifactHashes),
    evidenceArtifacts,
    evidence
  };
  return Buffer.from(JSON.stringify(receipt));
}

function createTrainingEvidenceBundle(evidenceRoot, claim, note = 'synthetic structural fixture') {
  const sourceBytes = {
    dataSplitManifest: Buffer.from('immutable data/split manifest fixture'),
    trainingConfig: Buffer.from('training configuration fixture'),
    trainingLog: Buffer.from('training log fixture'),
    checkpoint: Buffer.from('checkpoint fixture'),
    optimizerSchedulerState: Buffer.from('optimizer/scheduler state fixture'),
    finalModel: Buffer.from('final model artifact fixture')
  };
  const refs = [];
  const digests = {};
  for (const [kind, bytes] of Object.entries(sourceBytes)) {
    const relativePath = 'evidence/training-' + kind + '.bin';
    const absolutePath = path.join(evidenceRoot, relativePath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, bytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    refs.push({ path: relativePath, sha256 });
    digests[kind] = sha256;
  }
  Object.assign(claim.artifactHashes, {
    trainingDataSplitManifest: digests.dataSplitManifest,
    trainingConfig: digests.trainingConfig,
    trainingLog: digests.trainingLog,
    trainingCheckpoint: digests.checkpoint,
    optimizerSchedulerState: digests.optimizerSchedulerState,
    trainedModel: digests.finalModel
  });
  return {
    evidenceArtifacts: refs,
    payload: {
      schema: TRAINING_COMPLETION_EVIDENCE_SCHEMA,
      artifactHashes: structuredClone(claim.artifactHashes),
      evidenceArtifacts: refs,
      dataSplitManifestSha256: digests.dataSplitManifest,
      trainingConfigSha256: digests.trainingConfig,
      trainingLogSha256: digests.trainingLog,
      checkpointSha256: digests.checkpoint,
      optimizerSchedulerState: { applicable: true, sha256: digests.optimizerSchedulerState },
      finalArtifactHashes: { trainedModel: digests.finalModel },
      note
    }
  };
}

const javascriptRows = registry.modules.filter(row => row.type === 'js');
const nonJavaScriptRows = registry.modules.filter(row => row.type !== 'js');
const sumModuleBytes = rows => rows.reduce((sum, row) => sum + row.bytes, 0);
const javascriptBytes = sumModuleBytes(javascriptRows);
const nonJavaScriptBytes = sumModuleBytes(nonJavaScriptRows);
const registeredModuleBytes = sumModuleBytes(registry.modules);
assert.equal(engineManifest.modularSource.moduleCount, registry.modules.length);
assert.equal(engineManifest.modularSource.javascriptModuleCount, javascriptRows.length);
assert.equal(engineManifest.modularSource.nonJavaScriptModuleCount, nonJavaScriptRows.length);
assert.equal(engineManifest.modularSource.sourceBytes, javascriptBytes,
  'CURRENT_ENGINE sourceBytes is the JS-only registry total');
assert.equal(engineManifest.modularSource.nonJavaScriptBytes, nonJavaScriptBytes);
assert.equal(engineManifest.modularSource.registeredBytes, registeredModuleBytes);
assert.equal(engineManifest.repositoryImport.registeredModules, registry.modules.length);
assert.equal(engineManifest.repositoryImport.registeredSourceBytes, registeredModuleBytes,
  'repositoryImport registeredSourceBytes is the all-row registry total');
assert.equal(engineManifest.repositoryImport.registeredJavaScriptBytes, javascriptBytes);
assert.equal(engineManifest.repositoryImport.registeredNonJavaScriptBytes, nonJavaScriptBytes);
assert.equal(engineManifest.modularSource.sourceBytesDefinition,
  "sum of build/module-registry.json modules[].bytes where type === 'js'");
assert.equal(engineManifest.repositoryImport.registeredSourceBytesDefinition,
  "sum of build/module-registry.json modules[].bytes across all module rows, including JavaScript and non-JavaScript data");
assert.equal(Object.hasOwn(engineManifest, 'localValidation'), false,
  'historical local validation details do not belong in the current Engine identity manifest');
assert.equal(engineManifest.qualification.gateDAdmission, false,
  'Gate D admission remains explicitly fail-closed');

assert.equal(release.planSha256, actualPlanSha256,
  'production release manifest must bind the exact checked-in Plan 06 bytes');
assert.equal(registry.planSha256, actualPlanSha256,
  'module registry must bind the exact checked-in Plan 06 bytes');
assert.equal(typeof release.qualification, 'object');
assert.equal(typeof release.release, 'object');

const completionClaims = [
  'training_complete',
  'policy_qualified',
  'wpr_qualified',
  'synthetic_strength_qualified',
  'external_near_sota_qualified',
  'source_verified',
  'strategic_move_elo_qualified',
  'production_ready',
  'final_engine_qualified',
  'production_activated'
];
assert.deepEqual(Object.keys(release.completionClaims || {}).sort(), [...completionClaims].sort(),
  'Plan 06 §9 completion claims must remain separate machine-readable fields');
for (const name of completionClaims) {
  const claim = release.completionClaims[name];
  assert.equal(claim.value, false, name + ' must remain false until its own full gate passes');
  assert.ok(['PASS', 'BLOCKED', 'DEFERRED', 'NOT_RUN', 'INCOMPLETE', 'FAILED'].includes(claim.status),
    name + ' must use the documented gate-state vocabulary');
  assert.equal(claim.artifactHashes.plan, actualPlanSha256,
    name + ' must bind the exact checked-in Plan 06 bytes');
  assert.equal(claim.artifactHashes.engine, engineManifest.engine.sha256,
    name + ' must bind the exact current Engine manifest identity');
  assert.equal(claim.receiptSha256, null,
    name + ' must not invent a completion receipt');
  assert.equal(claim.receiptPath, null,
    name + ' must not invent a receipt path');
}
assert.equal(release.completionClaims.training_complete.status, 'NOT_RUN');
assert.equal(release.completionClaims.policy_qualified.status, 'BLOCKED');
assert.equal(release.completionClaims.wpr_qualified.status, 'NOT_RUN');
assert.equal(release.completionClaims.source_verified.status, 'DEFERRED');
assert.equal(release.completionClaims.production_activated.status, 'BLOCKED');


const expectedClaims = CLAIM_NAMES;
assert.deepEqual([...completionClaims].sort(), [...expectedClaims].sort());
assert.deepEqual(validateCompletionClaims(release.completionClaims, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}), [], 'the checked-in completion claim contract must validate');

const invalidTrueClaim = structuredClone(release.completionClaims);
invalidTrueClaim.training_complete.value = true;
assert.ok(validateCompletionClaims(invalidTrueClaim, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}).includes('completionClaimInvalid:training_complete'),
'true completion claims require PASS and an immutable receipt');

const missingClaim = structuredClone(release.completionClaims);
delete missingClaim.wpr_qualified;
assert.ok(validateCompletionClaims(missingClaim, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}).includes('completionClaimsMissingOrUnexpected'),
'all ten Plan 06 completion claims are mandatory');

const staleArtifactClaim = structuredClone(release.completionClaims);
staleArtifactClaim.policy_qualified.artifactHashes.engine = '0'.repeat(64);
assert.ok(validateCompletionClaims(staleArtifactClaim, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}).includes('completionClaimInvalid:policy_qualified'),
'completion claims must bind the exact current Engine');

const falsePassClaim = structuredClone(release.completionClaims);
falsePassClaim.wpr_qualified.status = 'PASS';
assert.ok(validateCompletionClaims(falsePassClaim, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}).includes('completionClaimInvalid:wpr_qualified'),
'a PASS status cannot exist without a true claim and receipt');


assert.deepEqual(verifyCompletionClaimReceipts(release.completionClaims, root), [],
  'false completion claims must not require fabricated receipt files');

const receiptRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-completion-receipt-'));
try {
  const receiptPath = 'receipts/training-complete.json';
  const absoluteReceiptPath = path.join(receiptRoot, receiptPath);
  fs.mkdirSync(path.dirname(absoluteReceiptPath), { recursive: true });

  const receiptClaim = structuredClone(release.completionClaims);
  receiptClaim.training_complete.value = true;
  receiptClaim.training_complete.status = 'PASS';
  receiptClaim.training_complete.receiptPath = receiptPath;
  const trainingEvidence = createTrainingEvidenceBundle(receiptRoot, receiptClaim.training_complete);
  const receiptBytes = createCompletionReceiptBytes(
    'training_complete', receiptClaim.training_complete,
    trainingEvidence.payload, trainingEvidence.evidenceArtifacts
  );
  fs.writeFileSync(absoluteReceiptPath, receiptBytes);
  receiptClaim.training_complete.receiptSha256 = createHash('sha256').update(receiptBytes).digest('hex');

  assert.deepEqual(validateCompletionClaims(receiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'a PASS claim must bind its Plan/Engine identities and paired receipt pointer');
  assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot), [],
    'a PASS claim must resolve to a versioned receipt with the exact claim and identity bundle');

  function writeAndVerifyReceipt(receipt, expectedError = 'completionClaimReceiptContractInvalid:training_complete') {
    const bytes = Buffer.from(JSON.stringify(receipt));
    fs.writeFileSync(absoluteReceiptPath, bytes);
    receiptClaim.training_complete.receiptSha256 = createHash('sha256').update(bytes).digest('hex');
    assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot), [expectedError]);
  }
  const validReceipt = JSON.parse(receiptBytes.toString('utf8'));

  // Correct outer bytes are not sufficient: a non-receipt file must fail.
  writeAndVerifyReceipt({ claim: 'training_complete' });

  const wrongClaimName = structuredClone(validReceipt);
  wrongClaimName.claimName = 'policy_qualified';
  wrongClaimName.evidence.claimName = 'policy_qualified';
  wrongClaimName.evidence.schema = 'veyra.plan06.completion_evidence.policy_qualified.v1';
  writeAndVerifyReceipt(wrongClaimName);

  const mismatchedPlan = structuredClone(validReceipt);
  mismatchedPlan.planSha256 = 'b'.repeat(64);
  mismatchedPlan.artifactHashes.plan = 'b'.repeat(64);
  mismatchedPlan.evidence.artifactHashes.plan = 'b'.repeat(64);
  writeAndVerifyReceipt(mismatchedPlan);

  const mismatchedEngine = structuredClone(validReceipt);
  mismatchedEngine.engineSha256 = 'c'.repeat(64);
  mismatchedEngine.artifactHashes.engine = 'c'.repeat(64);
  mismatchedEngine.evidence.artifactHashes.engine = 'c'.repeat(64);
  writeAndVerifyReceipt(mismatchedEngine);

  const mismatchedArtifactSet = structuredClone(validReceipt);
  mismatchedArtifactSet.artifactHashes.policy = 'd'.repeat(64);
  mismatchedArtifactSet.evidence.artifactHashes.policy = 'd'.repeat(64);
  writeAndVerifyReceipt(mismatchedArtifactSet);

  const missingPayload = structuredClone(validReceipt);
  missingPayload.evidence.payload = {};
  missingPayload.evidence.payloadSha256 = canonicalSha256(missingPayload.evidence.payload);
  writeAndVerifyReceipt(missingPayload);

  const missingEvidence = structuredClone(validReceipt);
  delete missingEvidence.evidence;
  writeAndVerifyReceipt(missingEvidence);

  const wrongEvidenceDigest = structuredClone(validReceipt);
  wrongEvidenceDigest.evidence.payload = { fixtureEvidenceId: 'substituted-after-signing' };
  writeAndVerifyReceipt(wrongEvidenceDigest);

  const wrongStatus = structuredClone(validReceipt);
  wrongStatus.status = 'FAILED';
  writeAndVerifyReceipt(wrongStatus);

  const missingEvidenceArtifacts = structuredClone(validReceipt);
  missingEvidenceArtifacts.evidenceArtifacts = [];
  writeAndVerifyReceipt(missingEvidenceArtifacts);

  for (const field of [
    'dataSplitManifestSha256', 'trainingConfigSha256', 'trainingLogSha256', 'checkpointSha256'
  ]) {
    const missingTrainingArtifact = structuredClone(validReceipt);
    delete missingTrainingArtifact.evidence.payload[field];
    missingTrainingArtifact.evidence.payloadSha256 = canonicalSha256(missingTrainingArtifact.evidence.payload);
    writeAndVerifyReceipt(missingTrainingArtifact);
  }

  const missingFinalArtifactHashes = structuredClone(validReceipt);
  missingFinalArtifactHashes.evidence.payload.finalArtifactHashes = {};
  missingFinalArtifactHashes.evidence.payloadSha256 = canonicalSha256(missingFinalArtifactHashes.evidence.payload);
  writeAndVerifyReceipt(missingFinalArtifactHashes);

  const missingEvidenceFile = structuredClone(validReceipt);
  const missingRef = {
    path: 'evidence/not-present.bin',
    sha256: 'e'.repeat(64)
  };
  missingEvidenceFile.evidenceArtifacts = [missingRef];
  missingEvidenceFile.evidence.payload.evidenceArtifacts = [missingRef];
  missingEvidenceFile.evidence.payloadSha256 = canonicalSha256(missingEvidenceFile.evidence.payload);
  writeAndVerifyReceipt(missingEvidenceFile);

  const wrongTrainingPayloadSchema = structuredClone(validReceipt);
  wrongTrainingPayloadSchema.evidence.payload.schema = 'veyra.plan06.training_complete.evidence.v0';
  wrongTrainingPayloadSchema.evidence.payloadSha256 = canonicalSha256(wrongTrainingPayloadSchema.evidence.payload);
  writeAndVerifyReceipt(wrongTrainingPayloadSchema);

  const originalTrainingArtifactHashes = structuredClone(receiptClaim.training_complete.artifactHashes);
  delete receiptClaim.training_complete.artifactHashes.trainingConfig;
  const missingArtifactIdentity = structuredClone(validReceipt);
  delete missingArtifactIdentity.artifactHashes.trainingConfig;
  delete missingArtifactIdentity.evidence.artifactHashes.trainingConfig;
  delete missingArtifactIdentity.evidence.payload.artifactHashes.trainingConfig;
  missingArtifactIdentity.evidence.payloadSha256 = canonicalSha256(missingArtifactIdentity.evidence.payload);
  writeAndVerifyReceipt(missingArtifactIdentity);
  receiptClaim.training_complete.artifactHashes = originalTrainingArtifactHashes;

  const escapingEvidencePath = structuredClone(validReceipt);
  const escapingRef = { ...escapingEvidencePath.evidenceArtifacts[0], path: '../../outside-evidence.bin' };
  escapingEvidencePath.evidenceArtifacts = [escapingRef];
  escapingEvidencePath.evidence.payload.evidenceArtifacts = [escapingRef];
  escapingEvidencePath.evidence.payloadSha256 = canonicalSha256(escapingEvidencePath.evidence.payload);
  writeAndVerifyReceipt(escapingEvidencePath);

  // A non-empty, correctly hashed payload is not sufficient for a claim that
  // has no implemented gate-specific PASS evidence validator.
  const unsupportedPassClaims = structuredClone(release.completionClaims);
  const policyClaim = unsupportedPassClaims.policy_qualified;
  policyClaim.value = true;
  policyClaim.status = 'PASS';
  policyClaim.receiptPath = 'receipts/policy-qualified.json';
  const policyEvidencePath = 'evidence/policy-qualified.bin';
  const policyEvidenceBytes = Buffer.from('policy evidence fixture');
  fs.writeFileSync(path.join(receiptRoot, policyEvidencePath), policyEvidenceBytes);
  const policyEvidenceRef = {
    path: policyEvidencePath,
    sha256: createHash('sha256').update(policyEvidenceBytes).digest('hex')
  };
  const policyPayload = {
    schema: 'veyra.plan06.policy_qualified.evidence.v1',
    artifactHashes: structuredClone(policyClaim.artifactHashes),
    evidenceArtifacts: [policyEvidenceRef],
    fixtureEvidenceId: 'not-a-gate-verifier'
  };
  const policyReceiptBytes = createCompletionReceiptBytes(
    'policy_qualified', policyClaim, policyPayload, [policyEvidenceRef]
  );
  fs.writeFileSync(path.join(receiptRoot, policyClaim.receiptPath), policyReceiptBytes);
  policyClaim.receiptSha256 = createHash('sha256').update(policyReceiptBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(unsupportedPassClaims, receiptRoot),
    ['completionClaimReceiptContractInvalid:policy_qualified'],
    'unsupported gate claims cannot pass on a generic evidence envelope');

  const failedReceiptClaim = structuredClone(release.completionClaims);
  failedReceiptClaim.training_complete.status = 'FAILED';
  failedReceiptClaim.training_complete.receiptPath = receiptPath;
  const failedReceiptBytes = createCompletionReceiptBytes(
    'training_complete', failedReceiptClaim.training_complete,
    { failureCode: 'prerequisite_missing', diagnosticId: 'training-fixture-failure-1' }
  );
  fs.writeFileSync(absoluteReceiptPath, failedReceiptBytes);
  failedReceiptClaim.training_complete.receiptSha256 =
    createHash('sha256').update(failedReceiptBytes).digest('hex');
  assert.deepEqual(validateCompletionClaims(failedReceiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'a non-passing claim may retain its own failure receipt');
  assert.deepEqual(verifyCompletionClaimReceipts(failedReceiptClaim, receiptRoot), [],
    'failed/incomplete receipts also require exact claim and artifact identities');

  const unpairedReceipt = structuredClone(release.completionClaims);
  unpairedReceipt.training_complete.receiptPath = receiptPath;
  assert.ok(validateCompletionClaims(unpairedReceipt, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }).includes('completionClaimInvalid:training_complete'),
  'receipt paths and digests must be supplied together');

  const changedBytes = Buffer.from(JSON.stringify(validReceipt) + ' ');
  fs.writeFileSync(absoluteReceiptPath, changedBytes);
  assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot),
    ['completionClaimReceiptDigestMismatch:training_complete'],
    'changed receipt bytes must invalidate the raw receipt digest');

  // A correctly re-hashed receipt must still reject malformed UTF-8. Buffer's
  // default decoder replaces invalid bytes, which could otherwise make distinct
  // byte sequences share one parsed/canonical interpretation.
  const replacementBytes = Buffer.from('\uFFFD', 'utf8');
  const replacementPayload = { ...trainingEvidence.payload, note: '\uFFFD' };
  const validReplacementReceipt = createCompletionReceiptBytes(
    'training_complete', receiptClaim.training_complete,
    replacementPayload, trainingEvidence.evidenceArtifacts
  );
  const replacementOffset = validReplacementReceipt.indexOf(replacementBytes);
  assert.notEqual(replacementOffset, -1, 'fixture must contain a UTF-8 replacement character');
  const malformedUtf8Receipt = Buffer.concat([
    validReplacementReceipt.subarray(0, replacementOffset),
    Buffer.from([0xff]),
    validReplacementReceipt.subarray(replacementOffset + replacementBytes.length)
  ]);
  fs.writeFileSync(absoluteReceiptPath, malformedUtf8Receipt);
  receiptClaim.training_complete.receiptSha256 =
    createHash('sha256').update(malformedUtf8Receipt).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot),
    ['completionClaimReceiptContractInvalid:training_complete'],
    'malformed UTF-8 must fail even when the raw receipt digest matches');

  // Re-signing the outer receipt cannot conceal evidence-file tampering.
  fs.writeFileSync(path.join(receiptRoot, validReceipt.evidenceArtifacts[0].path), 'tampered evidence bytes');
  writeAndVerifyReceipt(validReceipt);

  // A referenced evidence file must remain inside the repository tree, even
  // when its outer receipt and payload are both re-signed.
  const outsideEvidenceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-outside-evidence-'));
  try {
    const outsideEvidencePath = path.join(outsideEvidenceRoot, 'outside.bin');
    const outsideEvidenceBytes = Buffer.from('outside evidence');
    fs.writeFileSync(outsideEvidencePath, outsideEvidenceBytes);
    const evidenceSymlink = path.join(receiptRoot, 'evidence', 'outside.bin');
    fs.symlinkSync(outsideEvidencePath, evidenceSymlink);
    const escapingEvidence = structuredClone(validReceipt);
    const outsideRef = {
      path: 'evidence/outside.bin',
      sha256: createHash('sha256').update(outsideEvidenceBytes).digest('hex')
    };
    escapingEvidence.evidenceArtifacts = [outsideRef];
    escapingEvidence.evidence.payload.evidenceArtifacts = [outsideRef];
    escapingEvidence.evidence.payloadSha256 = canonicalSha256(escapingEvidence.evidence.payload);
    writeAndVerifyReceipt(escapingEvidence);
  } finally {
    fs.rmSync(outsideEvidenceRoot, { recursive: true, force: true });
  }

  const outsideRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-outside-receipt-'));
  try {
    const outsideReceipt = path.join(outsideRoot, 'receipt.json');
    const outsideBytes = Buffer.from('external receipt');
    fs.writeFileSync(outsideReceipt, outsideBytes);
    const symlinkReceiptPath = path.join(receiptRoot, 'receipts', 'outside.json');
    fs.symlinkSync(outsideReceipt, symlinkReceiptPath);
    receiptClaim.training_complete.receiptPath = 'receipts/outside.json';
    receiptClaim.training_complete.receiptSha256 = createHash('sha256').update(outsideBytes).digest('hex');
    assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot),
      ['completionClaimReceiptPathInvalid:training_complete'],
      'a symlink must not let a receipt escape the repository');
  } finally {
    fs.rmSync(outsideRoot, { recursive: true, force: true });
  }

  receiptClaim.training_complete.receiptPath = '../../outside.json';
  assert.ok(validateCompletionClaims(receiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }).includes('completionClaimInvalid:training_complete'),
  'receipt paths must not escape the repository root');
} finally {
  fs.rmSync(receiptRoot, { recursive: true, force: true });
}

console.log('Plan/release/module-registry identity passed; release flags remain separately fail-closed');


// Exercise the release-builder trust boundary with otherwise-valid isolated fixtures.
const { runReleaseGuard } = require('../scripts/build-release');
const { collectGateDependencyBlockers } = require('../scripts/release-manifest-guard');

function createReleaseGuardFixture() {
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-release-guard-'));
  const planBytes = Buffer.from('locked test plan bytes\\n');
  const planSha256 = createHash('sha256').update(planBytes).digest('hex');
  const engineSha256 = 'a'.repeat(64);
  const engineManifest = {
    engine: { sha256: engineSha256 },
    plan: { sha256: planSha256 }
  };
  const registry = { planSha256 };
  const claims = Object.fromEntries(completionClaims.map(name => [name, {
    value: false,
    status: name === 'source_verified' ? 'DEFERRED' : 'NOT_RUN',
    artifactHashes: { plan: planSha256, engine: engineSha256 },
    receiptPath: null,
    receiptSha256: null
  }]));
  fs.mkdirSync(path.join(fixtureRoot, 'receipts'), { recursive: true });
  const manifest = {
    planSha256,
    qualification: {
      tier0RootsAdmitted: 1,
      gateQ: true,
      gateP: true,
      gateDAdmission: true,
      gateD: true,
      gateE: true
    },
    release: {
      userscriptBuildAuthorized: true,
      productionSubmissionEnabled: true,
      activationAuthorized: true
    },
    completionClaims: claims
  };

  fs.writeFileSync(path.join(fixtureRoot, 'PLAN.md'), planBytes);
  for (const directory of [
    'qualification', 'build', 'work', 'runtime/browser', 'ui/src'
  ]) fs.mkdirSync(path.join(fixtureRoot, directory), { recursive: true });
  fs.writeFileSync(path.join(fixtureRoot, 'qualification/production-release.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(fixtureRoot, 'build/module-registry.json'), JSON.stringify(registry));
  fs.writeFileSync(path.join(fixtureRoot, 'work/CURRENT_ENGINE.json'), JSON.stringify(engineManifest));
  fs.writeFileSync(path.join(fixtureRoot, 'runtime/browser/host_adapter.js'), '// fixture');
  fs.writeFileSync(path.join(fixtureRoot, 'ui/src/panel.mjs'), '// fixture');

  return {
    rootDir: fixtureRoot,
    manifest,
    registry,
    engineManifest,
    persist() {
      fs.writeFileSync(path.join(fixtureRoot, 'qualification/production-release.json'), JSON.stringify(manifest));
      fs.writeFileSync(path.join(fixtureRoot, 'build/module-registry.json'), JSON.stringify(registry));
      fs.writeFileSync(path.join(fixtureRoot, 'work/CURRENT_ENGINE.json'), JSON.stringify(engineManifest));
    },
    cleanup() {
      fs.rmSync(fixtureRoot, { recursive: true, force: true });
    }
  };
}

function runReleaseGuardFixture(mutator, expectedExitCode, expectedBlocker) {
  const fixture = createReleaseGuardFixture();
  try {
    if (mutator) mutator(fixture);
    fixture.persist();
    const output = [];
    const exitCode = runReleaseGuard({
      rootDir: fixture.rootDir,
      stderr: { write: chunk => output.push(chunk) }
    });
    assert.equal(exitCode, expectedExitCode);
    if (expectedBlocker) assert.ok(output.join('').includes(expectedBlocker), output.join(''));
    assert.equal(fs.existsSync(path.join(fixture.rootDir, 'dist')), false,
      'the release guard must not create a release artifact or output directory');
  } finally {
    fixture.cleanup();
  }
}

// Each Plan identity source is independently required to match the checked-in bytes.
runReleaseGuardFixture(f => { f.manifest.planSha256 = 'b'.repeat(64); }, 2, 'planIdentityMismatch');
runReleaseGuardFixture(f => { f.registry.planSha256 = 'b'.repeat(64); }, 2, 'planIdentityMismatch');
runReleaseGuardFixture(f => { f.engineManifest.plan.sha256 = 'b'.repeat(64); }, 2, 'planIdentityMismatch');

// Missing, malformed, zero, fractional and unsafe Tier 0 counts all fail closed.
runReleaseGuardFixture(f => { delete f.manifest.qualification.tier0RootsAdmitted; }, 2, 'tier0RootsAdmitted');
runReleaseGuardFixture(f => { f.manifest.qualification.tier0RootsAdmitted = 'NaN'; }, 2, 'tier0RootsAdmitted');
runReleaseGuardFixture(f => { f.manifest.qualification.tier0RootsAdmitted = 0; }, 2, 'tier0RootsAdmitted');
runReleaseGuardFixture(f => { f.manifest.qualification.tier0RootsAdmitted = 0.5; }, 2, 'tier0RootsAdmitted');
runReleaseGuardFixture(f => { f.manifest.qualification.tier0RootsAdmitted = Number.MAX_SAFE_INTEGER + 1; }, 2, 'tier0RootsAdmitted');

// The dependency flags alone cannot authorize release: the gate-specific PASS
// evidence validators are not implemented for qualification/activation claims.
runReleaseGuardFixture(null, 2, 'gateDependencyMissing:gateQ:policy_qualified');

// A downstream gate flag cannot bypass its upstream gate and independently receipted claim.
function markClaimNotPassed(fixture, claimName) {
  Object.assign(fixture.manifest.completionClaims[claimName], {
    value: false,
    status: 'NOT_RUN',
    receiptPath: null,
    receiptSha256: null
  });
}

function markClaimsPassing(fixture, claimNames) {
  for (const name of claimNames) {
    Object.assign(fixture.manifest.completionClaims[name], {
      value: true,
      status: 'PASS'
    });
  }
}
const gateQClaims = [
  'policy_qualified',
  'synthetic_strength_qualified',
  'wpr_qualified',
  'final_engine_qualified'
];
for (const prerequisite of gateQClaims) {
  runReleaseGuardFixture(f => {
    markClaimsPassing(f, gateQClaims.filter(name => name !== prerequisite));
    markClaimNotPassed(f, prerequisite);
  }, 2, 'gateDependencyMissing:gateQ:' + prerequisite);
}

// §9 training_complete remains independent; it is not an extra Gate Q prerequisite
// beyond Plan 06 §5's A + B Stage 1 + C sequence.
{
  const claimsWithoutTraining = {
    training_complete: { value: false, status: 'NOT_RUN' },
    policy_qualified: { value: true, status: 'PASS' },
    synthetic_strength_qualified: { value: true, status: 'PASS' },
    wpr_qualified: { value: true, status: 'PASS' },
    final_engine_qualified: { value: true, status: 'PASS' },
    production_ready: { value: true, status: 'PASS' },
    source_verified: { value: true, status: 'PASS' },
    strategic_move_elo_qualified: { value: true, status: 'PASS' },
    production_activated: { value: true, status: 'PASS' }
  };
  assert.deepEqual(collectGateDependencyBlockers({
    gateQ: true, gateP: true, gateDAdmission: true, gateD: true, gateE: true
  }, claimsWithoutTraining), [], 'training_complete is not an additional Q/P/D/E dependency');
}

// A completed D admission is a valid intermediate state before Stage 2 and D closeout.
{
  const qualification = {
    gateQ: true, gateP: true, gateDAdmission: true, gateD: false, gateE: false
  };
  const claims = {
    training_complete: { value: false, status: 'NOT_RUN' },
    policy_qualified: { value: true, status: 'PASS' },
    synthetic_strength_qualified: { value: true, status: 'PASS' },
    wpr_qualified: { value: true, status: 'PASS' },
    final_engine_qualified: { value: true, status: 'PASS' },
    production_ready: { value: true, status: 'PASS' },
    source_verified: { value: true, status: 'PASS' },
    strategic_move_elo_qualified: { value: false, status: 'NOT_RUN' },
    production_activated: { value: false, status: 'NOT_RUN' }
  };
  assert.deepEqual(collectGateDependencyBlockers(qualification, claims), [],
    'D admission may be complete while B Stage 2 and D closeout remain not run');

  const prematureStage2 = {
    ...claims,
    strategic_move_elo_qualified: { value: true, status: 'PASS' }
  };
  const beforeAdmission = {
    ...qualification,
    gateDAdmission: false
  };
  assert.ok(collectGateDependencyBlockers(beforeAdmission, prematureStage2)
    .includes('claimDependencyMissing:strategic_move_elo_qualified:gateDAdmission'),
    'B Stage 2 cannot pass before D admission');
}

// A §9 gate-outcome claim cannot report PASS before its own prerequisites,
// even when the gate flag is not being asserted in the same manifest.
{
  const allClaimsPassing = {
    training_complete: { value: false, status: 'NOT_RUN' },
    policy_qualified: { value: true, status: 'PASS' },
    synthetic_strength_qualified: { value: true, status: 'PASS' },
    wpr_qualified: { value: true, status: 'PASS' },
    final_engine_qualified: { value: true, status: 'PASS' },
    production_ready: { value: true, status: 'PASS' },
    source_verified: { value: true, status: 'PASS' },
    strategic_move_elo_qualified: { value: true, status: 'PASS' },
    production_activated: { value: true, status: 'PASS' }
  };
  const noGates = {
    gateQ: false, gateP: false, gateDAdmission: false, gateD: false, gateE: false
  };
  const noPolicy = {
    ...allClaimsPassing,
    policy_qualified: { value: false, status: 'NOT_RUN' }
  };
  assert.ok(collectGateDependencyBlockers(noGates, noPolicy)
    .includes('claimDependencyMissing:final_engine_qualified:policy_qualified'),
    'the final-engine claim cannot pass without Strategic Move qualification');
  assert.ok(collectGateDependencyBlockers(noGates, allClaimsPassing)
    .includes('claimDependencyMissing:production_ready:gateQ'),
    'the production-ready claim cannot pass before Q');
  assert.ok(collectGateDependencyBlockers(noGates, allClaimsPassing)
    .includes('claimDependencyMissing:production_activated:gateD'),
    'the production-activated claim cannot pass before D closeout');
  const withoutExternal = {
    ...allClaimsPassing,
    external_near_sota_qualified: { value: false, status: 'NOT_RUN' }
  };
  assert.deepEqual(collectGateDependencyBlockers({
    gateQ: true, gateP: true, gateDAdmission: true, gateD: true, gateE: true
  }, withoutExternal), [], 'Gate X does not become an internal activation prerequisite');
}

// Gate P is downstream of Q and requires its own receipt.
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateQ = false;
}, 2, 'gateDependencyMissing:gateP:gateQ');
runReleaseGuardFixture(f => {
  markClaimsPassing(f, gateQClaims);
  markClaimNotPassed(f, 'production_ready');
}, 2, 'gateDependencyMissing:gateP:production_ready');

// Gate D is intentionally two-stage: admission/replay after P, then B Stage 2,
// then D closeout. The Stage 2 claim itself cannot pass before D admission.
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateP = false;
}, 2, 'gateDependencyMissing:gateDAdmission:gateP');
runReleaseGuardFixture(f => {
  markClaimsPassing(f, [...gateQClaims, 'production_ready']);
  markClaimNotPassed(f, 'source_verified');
}, 2, 'gateDependencyMissing:gateDAdmission:source_verified');
runReleaseGuardFixture(f => {
  markClaimsPassing(f, [...gateQClaims, 'production_ready', 'source_verified',
    'strategic_move_elo_qualified']);
  f.manifest.qualification.gateDAdmission = false;
}, 2, 'claimDependencyMissing:strategic_move_elo_qualified:gateDAdmission');
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateDAdmission = false;
  markClaimNotPassed(f, 'strategic_move_elo_qualified');
}, 2, 'gateDependencyMissing:gateD:gateDAdmission');
runReleaseGuardFixture(f => {
  markClaimsPassing(f, [...gateQClaims, 'production_ready', 'source_verified']);
  markClaimNotPassed(f, 'strategic_move_elo_qualified');
}, 2, 'gateDependencyMissing:gateD:strategic_move_elo_qualified');

// Gate E cannot skip D closeout or its own explicit activation receipt.
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateD = false;
}, 2, 'gateDependencyMissing:gateE:gateD');
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'production_activated');
}, 2, 'gateDependencyMissing:gateE:production_activated');

