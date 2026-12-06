'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { CLAIM_NAMES, validateCompletionClaims, verifyCompletionClaimReceipts } = require('../scripts/validate-completion-claims');

const root = path.resolve(__dirname, '..');
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const actualPlanSha256 = createHash('sha256')
  .update(fs.readFileSync(path.join(root, 'PLAN.md')))
  .digest('hex');
const release = readJson('qualification/production-release.json');
const registry = readJson('build/module-registry.json');
const engineManifest = readJson('work/CURRENT_ENGINE.json');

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
  const receiptBytes = Buffer.from('{"claim":"training_complete"}\\n');
  fs.writeFileSync(absoluteReceiptPath, receiptBytes);
  const receiptClaim = structuredClone(release.completionClaims);
  receiptClaim.training_complete.value = true;
  receiptClaim.training_complete.status = 'PASS';
  receiptClaim.training_complete.receiptPath = receiptPath;
  receiptClaim.training_complete.receiptSha256 = createHash('sha256').update(receiptBytes).digest('hex');
  assert.deepEqual(validateCompletionClaims(receiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'a PASS claim must have a safe receipt path and SHA-256');
  assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot), [],
    'a PASS claim must resolve to receipt bytes matching its SHA-256');

  const failedReceiptClaim = structuredClone(release.completionClaims);
  failedReceiptClaim.training_complete.status = 'FAILED';
  failedReceiptClaim.training_complete.receiptPath = receiptPath;
  failedReceiptClaim.training_complete.receiptSha256 = receiptClaim.training_complete.receiptSha256;
  assert.deepEqual(validateCompletionClaims(failedReceiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'a non-passing claim may retain a verified failure receipt');
  assert.deepEqual(verifyCompletionClaimReceipts(failedReceiptClaim, receiptRoot), [],
    'failure receipts must also be byte-verified');

  const unpairedReceipt = structuredClone(release.completionClaims);
  unpairedReceipt.training_complete.receiptPath = receiptPath;
  assert.ok(validateCompletionClaims(unpairedReceipt, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }).includes('completionClaimInvalid:training_complete'),
  'receipt paths and digests must be supplied together');

  fs.writeFileSync(absoluteReceiptPath, '{"claim":"tampered"}\\n');
  assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot),
    ['completionClaimReceiptDigestMismatch:training_complete'],
    'a changed receipt must invalidate its completion claim');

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
