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
const TRAINING_COMPLETION_EVIDENCE_SCHEMA = 'veyra.plan06.training_complete.evidence.v1';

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

function isSha256Map(value, minimumEntries = 2) {
  return isRecord(value)
    && Object.keys(value).length >= minimumEntries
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

function validateEvidenceArtifacts(evidenceArtifacts, rootDir, required) {
  if (!Array.isArray(evidenceArtifacts)
      || (required && evidenceArtifacts.length === 0)) return null;

  const paths = new Set();
  const digests = new Set();
  for (const artifact of evidenceArtifacts) {
    if (!isRecord(artifact)
        || !isSafeReceiptPath(artifact.path)
        || typeof artifact.sha256 !== 'string'
        || !SHA256.test(artifact.sha256)
        || paths.has(artifact.path)) return null;
    paths.add(artifact.path);

    const resolved = resolveRepositoryFile(rootDir, artifact.path);
    if (resolved.error || resolved.bytes.length === 0
        || crypto.createHash('sha256').update(resolved.bytes).digest('hex') !== artifact.sha256) {
      return null;
    }
    digests.add(artifact.sha256);
  }
  return digests;
}

function validateTrainingCompletionEvidence(payload, claim, evidenceArtifacts, rootDir, digests) {
  if (!isRecord(payload)
      || payload.schema !== TRAINING_COMPLETION_EVIDENCE_SCHEMA
      || !sameArtifactHashes(payload.artifactHashes, claim.artifactHashes)
      || !Array.isArray(payload.evidenceArtifacts)
      || canonicalSha256(payload.evidenceArtifacts) !== canonicalSha256(evidenceArtifacts)) {
    return false;
  }

  const artifactIdentityDigests = new Set(Object.values(claim.artifactHashes));
  const requiredDigests = [
    payload.dataSplitManifestSha256,
    payload.trainingConfigSha256,
    payload.trainingLogSha256,
    payload.checkpointSha256
  ];
  if (!requiredDigests.every(value => typeof value === 'string'
      && SHA256.test(value) && digests.has(value) && artifactIdentityDigests.has(value))) return false;

  const optimizerState = payload.optimizerSchedulerState;
  if (!isRecord(optimizerState) || typeof optimizerState.applicable !== 'boolean') return false;
  if (optimizerState.applicable) {
    if (typeof optimizerState.sha256 !== 'string'
        || !SHA256.test(optimizerState.sha256)
        || !digests.has(optimizerState.sha256)
        || !artifactIdentityDigests.has(optimizerState.sha256)) return false;
  } else if (optimizerState.sha256 !== null) {
    return false;
  }

  if (!isSha256Map(payload.finalArtifactHashes, 1)) return false;
  return Object.values(payload.finalArtifactHashes).every(hash =>
    digests.has(hash) && artifactIdentityDigests.has(hash));
}

// A PASS is accepted only where this repository has an explicit, implemented
// claim-specific evidence validator. Do not infer qualification from an envelope.
const PASS_EVIDENCE_VALIDATORS = Object.freeze({
  training_complete: validateTrainingCompletionEvidence
});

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

function verifyCompletionClaimReceiptBody(receipt, name, claim, rootDir) {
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

  if (claim.status !== 'PASS') {
    if (receipt.evidenceArtifacts === undefined) return true;
    return validateEvidenceArtifacts(receipt.evidenceArtifacts, rootDir, false) !== null;
  }

  if (!Array.isArray(receipt.evidenceArtifacts)
      || receipt.evidenceArtifacts.length === 0
      || !Array.isArray(evidence.payload.evidenceArtifacts)
      || canonicalSha256(evidence.payload.evidenceArtifacts)
        !== canonicalSha256(receipt.evidenceArtifacts)) return false;
  const digests = validateEvidenceArtifacts(receipt.evidenceArtifacts, rootDir, true);
  if (!digests) return false;

  const validator = PASS_EVIDENCE_VALIDATORS[name];
  if (!validator) return false;
  return validator(evidence.payload, claim, receipt.evidenceArtifacts, rootDir, digests);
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
      // Content-addressed receipts must have one unambiguous byte interpretation.
      const receiptText = new TextDecoder('utf-8', { fatal: true }).decode(receiptFile.bytes);
      receipt = JSON.parse(receiptText);
    } catch {
      errors.push('completionClaimReceiptContractInvalid:' + name);
      continue;
    }
    if (!verifyCompletionClaimReceiptBody(receipt, name, claim, rootDir)) {
      errors.push('completionClaimReceiptContractInvalid:' + name);
    }
  }
  return errors;
}

module.exports = {
  CLAIM_NAMES,
  COMPLETION_CLAIM_RECEIPT_SCHEMA,
  TRAINING_COMPLETION_EVIDENCE_SCHEMA,
  validateCompletionClaims,
  verifyCompletionClaimReceiptBody,
  verifyCompletionClaimReceipts
};
