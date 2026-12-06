'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const {
  CLAIM_NAMES,
  COMPLETION_RECEIPT_SCHEMA,
  verifyCompletionClaimReceipts
} = require('../scripts/validate-completion-claims');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-receipt-contract-'));
const planSha256 = '1'.repeat(64);
const engineSha256 = '2'.repeat(64);
const artifactHashes = { plan: planSha256, engine: engineSha256 };
const claims = Object.fromEntries(CLAIM_NAMES.map(name => [name, {
  value: false,
  status: 'NOT_RUN',
  artifactHashes,
  receiptPath: null,
  receiptSha256: null
}]));
const claim = claims.training_complete;
claim.value = true;
claim.status = 'PASS';
const receiptPath = 'receipts/training-complete.json';
const evidencePath = 'evidence/training-complete.json';
const evidenceBytes = Buffer.from('independent synthetic completion evidence\n');

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function installReceipt(body, rawBytes = null) {
  const receiptBytes = rawBytes || Buffer.from(JSON.stringify(body) + '\n');
  const absoluteReceiptPath = path.join(root, receiptPath);
  fs.mkdirSync(path.dirname(absoluteReceiptPath), { recursive: true });
  fs.writeFileSync(absoluteReceiptPath, receiptBytes);
  claim.receiptPath = receiptPath;
  claim.receiptSha256 = sha256(receiptBytes);
  return verifyCompletionClaimReceipts(claims, root);
}

try {
  fs.mkdirSync(path.dirname(path.join(root, evidencePath)), { recursive: true });
  fs.writeFileSync(path.join(root, evidencePath), evidenceBytes);
  const evidenceArtifact = { path: evidencePath, sha256: sha256(evidenceBytes) };
  const validReceipt = {
    schema: COMPLETION_RECEIPT_SCHEMA,
    claim: 'training_complete',
    value: true,
    status: 'PASS',
    artifactHashes,
    evidenceArtifacts: [evidenceArtifact]
  };

  assert.deepEqual(installReceipt(validReceipt), [],
    'a complete receipt with matching claim, artifact identities and evidence bytes is accepted');

  assert.deepEqual(installReceipt(null, Buffer.from('this is not a receipt\n')),
    ['completionClaimReceiptInvalid:training_complete'],
    'a correctly hashed arbitrary in-repository file is not a completion receipt');

  assert.deepEqual(installReceipt({ ...validReceipt, claim: 'policy_qualified' }),
    ['completionClaimReceiptIdentityMismatch:training_complete'],
    'a receipt cannot be reused for a different Plan 06 claim');

  assert.deepEqual(installReceipt({
    ...validReceipt,
    artifactHashes: { ...artifactHashes, plan: '3'.repeat(64) }
  }), ['completionClaimReceiptArtifactIdentityMismatch:training_complete'],
  'a receipt must bind the exact Plan hash declared by its claim');

  assert.deepEqual(installReceipt({
    ...validReceipt,
    artifactHashes: { ...artifactHashes, engine: '5'.repeat(64) }
  }), ['completionClaimReceiptArtifactIdentityMismatch:training_complete'],
  'a receipt must bind the exact Engine hash declared by its claim');

  assert.deepEqual(installReceipt({
    ...validReceipt,
    evidenceArtifacts: [{ path: 'evidence/not-created.json', sha256: '6'.repeat(64) }]
  }), ['completionClaimReceiptEvidenceMissing:training_complete'],
  'a receipt cannot point to absent evidence bytes');

  assert.deepEqual(installReceipt({ ...validReceipt, evidenceArtifacts: [] }),
    ['completionClaimReceiptEvidenceInvalid:training_complete'],
    'a PASS receipt must contain at least one evidence artifact');

  const badEvidence = {
    ...validReceipt,
    evidenceArtifacts: [{ path: evidencePath, sha256: '4'.repeat(64) }]
  };
  assert.deepEqual(installReceipt(badEvidence),
    ['completionClaimReceiptEvidenceDigestMismatch:training_complete'],
    'referenced evidence bytes must match the receipt hash');

  const outsideRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-receipt-outside-'));
  try {
    const outsidePath = path.join(outsideRoot, 'outside.json');
    const outsideBytes = Buffer.from('outside evidence\n');
    fs.writeFileSync(outsidePath, outsideBytes);
    const linkPath = path.join(root, 'evidence', 'outside.json');
    fs.symlinkSync(outsidePath, linkPath);
    const outsideReceipt = {
      ...validReceipt,
      evidenceArtifacts: [{ path: 'evidence/outside.json', sha256: sha256(outsideBytes) }]
    };
    assert.deepEqual(installReceipt(outsideReceipt),
      ['completionClaimReceiptEvidencePathInvalid:training_complete'],
      'evidence symlinks cannot escape the repository root');
  } finally {
    fs.rmSync(outsideRoot, { recursive: true, force: true });
  }

  claim.value = false;
  claim.status = 'FAILED';
  const failedReceipt = { ...validReceipt, value: false, status: 'FAILED' };
  assert.deepEqual(installReceipt(failedReceipt), [],
    'a failure receipt can be preserved without becoming a passing claim');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log('Plan 06 completion receipt contract passed');