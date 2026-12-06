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
    if (!relativePath || relativePath.startsWith('..' + path.sep) || relativePath === '..' || path.isAbsolute(relativePath)) {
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
      const digest = crypto.createHash('sha256').update(fs.readFileSync(receiptRealPath)).digest('hex');
      if (digest !== claim.receiptSha256) errors.push('completionClaimReceiptDigestMismatch:' + name);
    } catch {
      errors.push('completionClaimReceiptMissing:' + name);
    }
  }
  return errors;
}

module.exports = { CLAIM_NAMES, validateCompletionClaims, verifyCompletionClaimReceipts };
