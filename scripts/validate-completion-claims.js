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
const COMPLETION_CLAIM_RECEIPT_SCHEMA = 'veyra.plan06.completion_claim_receipt.v1';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function canonicalValue(value) {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (isRecord(value)) {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalValue(value[key])]));
  }
  return value;
}

function canonicalSha256(value) {
  return crypto.createHash('sha256')
    .update(JSON.stringify(canonicalValue(value)))
    .digest('hex');
}

function isSha256Map(value) {
  return isRecord(value)
    && Object.keys(value).length >= 2
    && Object.entries(value).every(([key, hash]) =>
      typeof key === 'string' && key.length > 0 && typeof hash === 'string' && SHA256.test(hash));
}

function sameArtifactHashes(actual, expected) {
  if (!isSha256Map(actual) || !isSha256Map(expected)) return false;
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  return actualKeys.length === expectedKeys.length
    && actualKeys.every((key, index) => key === expectedKeys[index] && actual[key] === expected[key]);
}

function isSafeReceiptPath(value) {
  if (typeof value !== 'string' || !value.trim()
      || value.includes(String.fromCharCode(0)) || path.isAbsolute(value)) return false;
  const segments = value.split(/[\\/]+/);
  return segments.every(segment => segment && segment !== '.' && segment !== '..');
}

function validateCompletionClaims(claims, { planSha256, engineSha256 } = {}) {
  const errors = [];
  if (!isRecord(claims)) return ['completionClaimsMissingOrInvalid'];
  const keys = Object.keys(claims);
  if (keys.length !== CLAIM_NAMES.length || CLAIM_NAMES.some(name => !Object.hasOwn(claims, name))) {
    errors.push('completionClaimsMissingOrUnexpected');
  }
  for (const name of CLAIM_NAMES) {
    const claim = claims[name];
    if (!isRecord(claim)
        || typeof claim.value !== 'boolean'
        || !CLAIM_STATES.has(claim.status)
        || !isSha256Map(claim.artifactHashes)
        || claim.artifactHashes.plan !== planSha256
        || claim.artifactHashes.engine !== engineSha256
        || ((claim.receiptPath === null) !== (claim.receiptSha256 === null))
        || (claim.receiptPath !== null && !isSafeReceiptPath(claim.receiptPath))
        || (claim.receiptSha256 !== null
          && (typeof claim.receiptSha256 !== 'string' || !SHA256.test(claim.receiptSha256)))
        || (claim.value && (claim.status !== 'PASS' || claim.receiptPath === null
          || !SHA256.test(claim.receiptSha256 || '')))
        || (claim.status === 'PASS' && claim.value !== true)) {
      errors.push('completionClaimInvalid:' + name);
    }
  }
  return errors;
}

function verifyCompletionClaimReceiptBody(receipt, name, claim) {
  if (!isRecord(receipt)
      || receipt.schema !== COMPLETION_CLAIM_RECEIPT_SCHEMA
      || receipt.claimName !== name
      || receipt.value !== claim.value
      || receipt.status !== claim.status
      || receipt.planSha256 !== claim.artifactHashes?.plan
      || receipt.engineSha256 !== claim.artifactHashes?.engine
      || !sameArtifactHashes(receipt.artifactHashes, claim.artifactHashes)) {
    return false;
  }

  const evidence = receipt.evidence;
  if (!isRecord(evidence)
      || evidence.schema !== `veyra.plan06.completion_evidence.${name}.v1`
      || evidence.claimName !== name
      || !sameArtifactHashes(evidence.artifactHashes, claim.artifactHashes)
      || !isRecord(evidence.payload)
      || Object.keys(evidence.payload).length === 0
      || typeof evidence.payloadSha256 !== 'string'
      || !SHA256.test(evidence.payloadSha256)
      || canonicalSha256(evidence.payload) !== evidence.payloadSha256) {
    return false;
  }
  return true;
}

function verifyCompletionClaimReceipts(claims, rootDir) {
  const errors = [];
  for (const name of CLAIM_NAMES) {
    const claim = claims?.[name];
    if (!claim || (claim.receiptPath === null && claim.receiptSha256 === null)) continue;
    if (!isSafeReceiptPath(claim.receiptPath)) {
      errors.push('completionClaimReceiptPathInvalid:' + name);
      continue;
    }
    const absolutePath = path.resolve(rootDir, claim.receiptPath);
    const relativePath = path.relative(rootDir, absolutePath);
    if (!relativePath || relativePath.startsWith('..' + path.sep)
        || relativePath === '..' || path.isAbsolute(relativePath)) {
      errors.push('completionClaimReceiptPathInvalid:' + name);
      continue;
    }
    try {
      const rootRealPath = fs.realpathSync(rootDir);
      const receiptRealPath = fs.realpathSync(absolutePath);
      const relativeRealPath = path.relative(rootRealPath, receiptRealPath);
      if (!relativeRealPath || relativeRealPath.startsWith('..' + path.sep)
          || relativeRealPath === '..' || path.isAbsolute(relativeRealPath)
          || !fs.statSync(receiptRealPath).isFile()) {
        errors.push('completionClaimReceiptPathInvalid:' + name);
        continue;
      }

      const receiptBytes = fs.readFileSync(receiptRealPath);
      const digest = crypto.createHash('sha256').update(receiptBytes).digest('hex');
      if (digest !== claim.receiptSha256) {
        errors.push('completionClaimReceiptDigestMismatch:' + name);
        continue;
      }

      let receipt;
      try {
        // Receipt bytes are content-addressed, so decoding must be unambiguous.
        // Buffer#toString silently replaces malformed UTF-8 with U+FFFD; reject
        // invalid byte sequences rather than validating a lossy interpretation.
        const receiptText = new TextDecoder('utf-8', { fatal: true }).decode(receiptBytes);
        receipt = JSON.parse(receiptText);
      } catch {
        errors.push('completionClaimReceiptContractInvalid:' + name);
        continue;
      }
      if (!verifyCompletionClaimReceiptBody(receipt, name, claim)) {
        errors.push('completionClaimReceiptContractInvalid:' + name);
      }
    } catch {
      errors.push('completionClaimReceiptMissing:' + name);
    }
  }
  return errors;
}

module.exports = {
  CLAIM_NAMES,
  COMPLETION_CLAIM_RECEIPT_SCHEMA,
  validateCompletionClaims,
  verifyCompletionClaimReceiptBody,
  verifyCompletionClaimReceipts
};
