'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CLAIM_NAMES = Object.freeze([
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
]);
const CLAIM_STATES = new Set(['PASS','BLOCKED','DEFERRED','NOT_RUN','INCOMPLETE','FAILED']);
const SHA256 = /^[a-f0-9]{64}$/i;
const COMPLETION_RECEIPT_SCHEMA = 'veyra.plan06.completion_receipt.v1';

function validateCompletionClaims(claims, { planSha256, engineSha256 } = {}) {
  const errors = [];
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) {
    return ['completionClaimsMissingOrInvalid'];
  }
  const keys = Object.keys(claims);
  if (keys.length !== CLAIM_NAMES.length || CLAIM_NAMES.some(name => !Object.hasOwn(claims, name))) {
    errors.push('completionClaimsMissingOrUnexpected');
  }
  for (const name of CLAIM_NAMES) {
    const claim = claims[name];
    if (!claim || typeof claim !== 'object' || Array.isArray(claim)
        || typeof claim.value !== 'boolean' || !CLAIM_STATES.has(claim.status)
        || claim.artifactHashes?.plan !== planSha256
        || claim.artifactHashes?.engine !== engineSha256
        || ((claim.receiptPath === null) !== (claim.receiptSha256 === null))
        || (claim.receiptPath !== null && !isSafeReceiptPath(claim.receiptPath))
        || (claim.receiptSha256 !== null && (typeof claim.receiptSha256 !== 'string' || !SHA256.test(claim.receiptSha256)))
        || (claim.value && (claim.status !== 'PASS' || claim.receiptPath === null
          || !SHA256.test(claim.receiptSha256 || '')))
        || (claim.status === 'PASS' && claim.value !== true)) {
      errors.push('completionClaimInvalid:' + name);
    }
  }
  return errors;
}

function isSafeReceiptPath(value) {
  if (typeof value !== 'string' || !value.trim() || value.includes(String.fromCharCode(0)) || path.isAbsolute(value)) return false;
  const segments = value.split(/[\\/]+/);
  return segments.every(segment => segment && segment !== '.' && segment !== '..');
}

function resolveRepositoryFile(rootDir, relativePath) {
  if (!isSafeReceiptPath(relativePath)) return { error: 'path' };
  const absolutePath = path.resolve(rootDir, relativePath);
  const relative = path.relative(rootDir, absolutePath);
  if (!relative || relative.startsWith('..' + path.sep)
      || relative === '..' || path.isAbsolute(relative)) return { error: 'path' };
  try {
    const rootRealPath = fs.realpathSync(rootDir);
    const realPath = fs.realpathSync(absolutePath);
    const relativeReal = path.relative(rootRealPath, realPath);
    if (!relativeReal || relativeReal.startsWith('..' + path.sep)
        || relativeReal === '..' || path.isAbsolute(relativeReal)
        || !fs.statSync(realPath).isFile()) return { error: 'path' };
    return { bytes: fs.readFileSync(realPath) };
  } catch {
    return { error: 'missing' };
  }
}

function hasSameArtifactHashes(actual, expected) {
  if (!actual || typeof actual !== 'object' || Array.isArray(actual)
      || !expected || typeof expected !== 'object' || Array.isArray(expected)) return false;
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  return actualKeys.length === expectedKeys.length
    && actualKeys.every((key, index) => key === expectedKeys[index]
      && typeof actual[key] === 'string'
      && SHA256.test(actual[key])
      && actual[key] === expected[key]);
}

function verifyCompletionClaimReceipts(claims, rootDir) {
  const errors = [];
  for (const name of CLAIM_NAMES) {
    const claim = claims?.[name];
    if (!claim || (claim.receiptPath === null && claim.receiptSha256 === null)) continue;
    const receiptFile = resolveRepositoryFile(rootDir, claim.receiptPath);
    if (receiptFile.error === 'path') {
      errors.push('completionClaimReceiptPathInvalid:' + name);
      continue;
    }
    if (receiptFile.error === 'missing') {
      errors.push('completionClaimReceiptMissing:' + name);
      continue;
    }
    const digest = crypto.createHash('sha256').update(receiptFile.bytes).digest('hex');
    if (digest !== claim.receiptSha256) {
      errors.push('completionClaimReceiptDigestMismatch:' + name);
      continue;
    }

    let receipt;
    try {
      receipt = JSON.parse(receiptFile.bytes.toString('utf8'));
    } catch {
      errors.push('completionClaimReceiptInvalid:' + name);
      continue;
    }
    if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)
        || receipt.schema !== COMPLETION_RECEIPT_SCHEMA
        || receipt.claim !== name
        || receipt.status !== claim.status
        || receipt.value !== claim.value) {
      errors.push('completionClaimReceiptIdentityMismatch:' + name);
      continue;
    }
    if (!hasSameArtifactHashes(receipt.artifactHashes, claim.artifactHashes)) {
      errors.push('completionClaimReceiptArtifactIdentityMismatch:' + name);
      continue;
    }
    if (!Array.isArray(receipt.evidenceArtifacts) || receipt.evidenceArtifacts.length === 0) {
      errors.push('completionClaimReceiptEvidenceInvalid:' + name);
      continue;
    }

    const evidencePaths = new Set();
    for (const evidence of receipt.evidenceArtifacts) {
      if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)
          || typeof evidence.path !== 'string' || !SHA256.test(evidence.sha256 || '')
          || evidencePaths.has(evidence.path)) {
        errors.push('completionClaimReceiptEvidenceInvalid:' + name);
        continue;
      }
      evidencePaths.add(evidence.path);
      const evidenceFile = resolveRepositoryFile(rootDir, evidence.path);
      if (evidenceFile.error === 'path') {
        errors.push('completionClaimReceiptEvidencePathInvalid:' + name);
        continue;
      }
      if (evidenceFile.error === 'missing') {
        errors.push('completionClaimReceiptEvidenceMissing:' + name);
        continue;
      }
      if (evidenceFile.bytes.length === 0
          || crypto.createHash('sha256').update(evidenceFile.bytes).digest('hex') !== evidence.sha256) {
        errors.push('completionClaimReceiptEvidenceDigestMismatch:' + name);
      }
    }
  }
  return errors;
}
module.exports = { CLAIM_NAMES, COMPLETION_RECEIPT_SCHEMA, validateCompletionClaims, verifyCompletionClaimReceipts };
