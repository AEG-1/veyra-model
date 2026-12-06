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

function resolveRepositoryEvidence(rootDir, artifactPath) {
  if (!isSafeReceiptPath(artifactPath)) return null;
  const absolutePath = path.resolve(rootDir, artifactPath);
  const relativePath = path.relative(rootDir, absolutePath);
  if (!relativePath || relativePath.startsWith('..' + path.sep)
      || relativePath === '..' || path.isAbsolute(relativePath)) return null;
  try {
    const rootRealPath = fs.realpathSync(rootDir);
    const artifactRealPath = fs.realpathSync(absolutePath);
    const relativeRealPath = path.relative(rootRealPath, artifactRealPath);
    if (!relativeRealPath || relativeRealPath.startsWith('..' + path.sep)
        || relativeRealPath === '..' || path.isAbsolute(relativeRealPath)
        || !fs.statSync(artifactRealPath).isFile()) return null;
    const bytes = fs.readFileSync(artifactRealPath);
    if (bytes.length === 0) return null;
    return { bytes, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  } catch {
    return null;
  }
}

function sameEvidenceArtifactList(actual, expected) {
  if (!Array.isArray(actual) || !Array.isArray(expected) || actual.length !== expected.length) return false;
  const normalize = rows => rows.map(row => {
    if (!isRecord(row) || !isSafeReceiptPath(row.path) || !SHA256.test(row.sha256 || '')) return null;
    return { path: row.path, sha256: row.sha256 };
  });
  const left = normalize(actual);
  const right = normalize(expected);
  if (left.some(row => row === null) || right.some(row => row === null)) return false;
  left.sort((a, b) => a.path.localeCompare(b.path));
  right.sort((a, b) => a.path.localeCompare(b.path));
  return left.every((row, index) => row.path === right[index].path && row.sha256 === right[index].sha256);
}

function isTrainingEvidenceReference(value, evidenceArtifacts) {
  return isRecord(value)
    && typeof value.path === 'string'
    && SHA256.test(value.sha256 || '')
    && evidenceArtifacts.some(item => item.path === value.path && item.sha256 === value.sha256);
}

function validateTrainingCompletePayload(payload, evidenceArtifacts, claim) {
  if (!isRecord(payload) || !isRecord(payload.trainingEvidence)
      || !sameArtifactHashes(payload.finalArtifactHashes, claim.artifactHashes)
      || !sameEvidenceArtifactList(payload.evidenceArtifacts, evidenceArtifacts)) return false;

  const training = payload.trainingEvidence;
  const required = ['dataSplitManifest', 'trainingConfiguration', 'trainingLog', 'checkpoint'];
  if (training.status !== 'completed'
      || !required.every(key => isTrainingEvidenceReference(training[key], evidenceArtifacts))) return false;

  for (const key of ['optimizerState', 'schedulerState']) {
    if (!Object.hasOwn(training, key)) return false;
    if (training[key] !== null && !isTrainingEvidenceReference(training[key], evidenceArtifacts)) return false;
  }
  const referenced = required.map(key => training[key].path);
  for (const key of ['optimizerState', 'schedulerState']) {
    if (training[key] !== null) referenced.push(training[key].path);
  }
  const artifactPaths = evidenceArtifacts.map(item => item.path).sort();
  const uniquePaths = new Set(artifactPaths);
  return uniquePaths.size === artifactPaths.length
    && new Set(referenced).size === referenced.length
    && referenced.sort().length === artifactPaths.length
    && referenced.sort().every((value, index) => value === artifactPaths[index]);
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
      || canonicalSha256(evidence.payload) !== evidence.payloadSha256
      || !Array.isArray(receipt.evidenceArtifacts)) {
    return false;
  }

  if (claim.value && claim.status === 'PASS' && receipt.evidenceArtifacts.length === 0) return false;
  const evidencePaths = receipt.evidenceArtifacts.map(item => item?.path);
  if (new Set(evidencePaths).size !== evidencePaths.length) return false;
  for (const artifact of receipt.evidenceArtifacts) {
    if (!isRecord(artifact) || !isSafeReceiptPath(artifact.path) || !SHA256.test(artifact.sha256 || '')) return false;
    const actual = resolveRepositoryEvidence(rootDir, artifact.path);
    if (!actual || actual.sha256 !== artifact.sha256) return false;
  }

  if (claim.value && claim.status === 'PASS') {
    if (name !== 'training_complete') return false;
    if (!sameEvidenceArtifactList(evidence.payload.evidenceArtifacts, receipt.evidenceArtifacts)) return false;
    return validateTrainingCompletePayload(evidence.payload, receipt.evidenceArtifacts, claim);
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
        receipt = JSON.parse(receiptBytes.toString('utf8'));
      } catch {
        errors.push('completionClaimReceiptContractInvalid:' + name);
        continue;
      }
      if (claim.value === true && claim.status === 'PASS' && name !== 'training_complete') {
        errors.push('completionClaimEvidenceValidatorUnavailable:' + name);
        continue;
      }
      if (!verifyCompletionClaimReceiptBody(receipt, name, claim, rootDir)) {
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
