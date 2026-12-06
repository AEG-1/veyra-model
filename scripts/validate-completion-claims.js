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

// The receipt payloads map directly to the independent completion labels in
// PLAN.md §9. File references are separately byte-verified below.
const CLAIM_EVIDENCE_CONTRACTS = Object.freeze({
  training_complete: Object.freeze({
    requiredSha256Fields: ['dataSplitManifestSha256','trainingConfigurationSha256','trainingLogSha256','checkpointSha256','finalArtifactManifestSha256'],
    requiredHashMaps: ['finalArtifactHashes'],
    requiredStrings: ['trainingJobId','completedAt'],
    optionalSha256Fields: ['optimizerStateSha256','schedulerStateSha256'],
    optionalArtifactKinds: ['optimizer_state','scheduler_state'],
    optionalArtifactBindings: {
      optimizerStateSha256: 'optimizer_state',
      schedulerStateSha256: 'scheduler_state'
    },
    requiredArtifactKinds: ['data_split_manifest','training_configuration','training_log','checkpoint','final_artifact_manifest'],
    payloadArtifactBindings: {
      dataSplitManifestSha256: 'data_split_manifest',
      trainingConfigurationSha256: 'training_configuration',
      trainingLogSha256: 'training_log',
      checkpointSha256: 'checkpoint',
      finalArtifactManifestSha256: 'final_artifact_manifest'
    }
  }),
  policy_qualified: Object.freeze({
    requiredSha256Fields: ['policyArtifactSha256','strategicMoveQualificationReportSha256'],
    requiredArrays: ['criteriaResults'],
    requiredArtifactKinds: ['policy_artifact','strategic_move_qualification_report'],
    payloadArtifactBindings: {
      policyArtifactSha256: 'policy_artifact',
      strategicMoveQualificationReportSha256: 'strategic_move_qualification_report'
    }
  }),
  wpr_qualified: Object.freeze({
    requiredSha256Fields: ['wprModelSha256','annexAWprQualificationReportSha256','populationResultsSha256'],
    requiredArrays: ['populationResults'],
    requiredArtifactKinds: ['wpr_model','annex_a_wpr_qualification_report','population_results'],
    payloadArtifactBindings: {
      wprModelSha256: 'wpr_model',
      annexAWprQualificationReportSha256: 'annex_a_wpr_qualification_report',
      populationResultsSha256: 'population_results'
    }
  }),
  synthetic_strength_qualified: Object.freeze({
    requiredSha256Fields: ['pairedTournamentPanelSha256','tournamentResultsSha256'],
    requiredArrays: ['configurationResults'],
    requiredArtifactKinds: ['paired_tournament_panel','tournament_results'],
    payloadArtifactBindings: {
      pairedTournamentPanelSha256: 'paired_tournament_panel',
      tournamentResultsSha256: 'tournament_results'
    }
  }),
  external_near_sota_qualified: Object.freeze({
    requiredSha256Fields: ['benchmarkProtocolSha256','comparisonReportSha256','comparatorResultsSha256'],
    requiredArrays: ['comparators'],
    requiredArtifactKinds: ['benchmark_protocol','external_comparison_report','comparator_results'],
    payloadArtifactBindings: {
      benchmarkProtocolSha256: 'benchmark_protocol',
      comparisonReportSha256: 'external_comparison_report',
      comparatorResultsSha256: 'comparator_results'
    }
  }),
  source_verified: Object.freeze({
    requiredSha256Fields: ['sourceScenarioManifestSha256','replayReportSha256','reconciliationReportSha256'],
    requiredArtifactKinds: ['source_scenario_manifest','replay_report','reconciliation_report'],
    payloadArtifactBindings: {
      sourceScenarioManifestSha256: 'source_scenario_manifest',
      replayReportSha256: 'replay_report',
      reconciliationReportSha256: 'reconciliation_report'
    }
  }),
  strategic_move_elo_qualified: Object.freeze({
    requiredSha256Fields: ['admittedSourceScenarioManifestSha256','controllerProvenanceSha256','actionProvenanceSha256','eloEvaluationSha256'],
    requiredArtifactKinds: ['admitted_source_scenario_manifest','controller_provenance','action_provenance','elo_evaluation'],
    payloadArtifactBindings: {
      admittedSourceScenarioManifestSha256: 'admitted_source_scenario_manifest',
      controllerProvenanceSha256: 'controller_provenance',
      actionProvenanceSha256: 'action_provenance',
      eloEvaluationSha256: 'elo_evaluation'
    }
  }),
  production_ready: Object.freeze({
    requiredSha256Fields: ['releasePackageSha256','offlineAdapterTestSha256','offlineOperationsTestSha256'],
    requiredArtifactKinds: ['release_package_manifest','offline_adapter_test_report','offline_operations_test_report'],
    payloadArtifactBindings: {
      releasePackageSha256: 'release_package_manifest',
      offlineAdapterTestSha256: 'offline_adapter_test_report',
      offlineOperationsTestSha256: 'offline_operations_test_report'
    }
  }),
  final_engine_qualified: Object.freeze({
    requiredSha256Fields: ['annexAFinalEngineQualificationSha256','populationResultsSha256'],
    requiredHashMaps: ['finalArtifactHashes'],
    requiredArrays: ['populationResults'],
    requiredArtifactKinds: ['annex_a_final_engine_qualification_report','annex_a_population_results'],
    payloadArtifactBindings: {
      annexAFinalEngineQualificationSha256: 'annex_a_final_engine_qualification_report',
      populationResultsSha256: 'annex_a_population_results'
    }
  }),
  production_activated: Object.freeze({
    requiredSha256Fields: ['releaseAuthorizationSha256','activationRecordSha256'],
    requiredStrings: ['authorizedBy','authorizedAt'],
    requiredArtifactKinds: ['release_authorization','activation_record'],
    payloadArtifactBindings: {
      releaseAuthorizationSha256: 'release_authorization',
      activationRecordSha256: 'activation_record'
    }
  })
});

// These are outcome verifiers, not payload/schema validators. Keep the registry
// empty until the owning Plan 06 gate procedures can independently verify their
// authoritative evidence and thresholds. A self-consistent receipt is not a gate pass.
const CLAIM_GATE_VERIFIERS = Object.freeze({});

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
  if (!isSha256Map(actual, 1) || !isSha256Map(expected, 1)) return false;
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  return actualKeys.length === expectedKeys.length
    && actualKeys.every((key, index) => key === expectedKeys[index] && actual[key] === expected[key]);
}

function isSafeReceiptPath(value) {
  if (typeof value !== 'string' || !value.trim()
      || value.includes(String.fromCharCode(0)) || value.includes('\\')
      || path.isAbsolute(value) || path.win32.isAbsolute(value)) return false;
  const segments = value.split('/');
  return segments.every(segment => segment && segment !== '.' && segment !== '..'
    && !segment.includes(':'));
}

function validateEvidenceArtifactList(evidenceArtifacts) {
  if (!Array.isArray(evidenceArtifacts)) return false;
  const kinds = new Set();
  const paths = new Set();
  for (const artifact of evidenceArtifacts) {
    if (!isRecord(artifact)
        || Object.keys(artifact).length !== 3
        || typeof artifact.kind !== 'string' || !artifact.kind.trim()
        || typeof artifact.path !== 'string' || !isSafeReceiptPath(artifact.path)
        || typeof artifact.sha256 !== 'string' || !SHA256.test(artifact.sha256)
        || kinds.has(artifact.kind) || paths.has(artifact.path)) return false;
    kinds.add(artifact.kind);
    paths.add(artifact.path);
  }
  return true;
}

function validateClaimEvidencePayload(name, payload, evidenceArtifacts) {
  const contract = CLAIM_EVIDENCE_CONTRACTS[name];
  if (!contract || !isRecord(payload) || !Array.isArray(evidenceArtifacts)
      || evidenceArtifacts.length === 0) return false;

  for (const field of contract.requiredSha256Fields || []) {
    if (typeof payload[field] !== 'string' || !SHA256.test(payload[field])) return false;
  }
  for (const field of contract.optionalSha256Fields || []) {
    if (Object.hasOwn(payload, field)
        && (typeof payload[field] !== 'string' || !SHA256.test(payload[field]))) return false;
  }
  for (const field of contract.requiredHashMaps || []) {
    if (!isSha256Map(payload[field], 1)) return false;
  }
  for (const field of contract.requiredStrings || []) {
    if (typeof payload[field] !== 'string' || !payload[field].trim()) return false;
  }
  for (const field of contract.requiredArrays || []) {
    if (!Array.isArray(payload[field]) || payload[field].length === 0) return false;
  }

  if (!isRecord(payload.evidenceArtifactHashes)
      || Object.keys(payload.evidenceArtifactHashes).length !== evidenceArtifacts.length) return false;
  const actualEvidenceHashes = {};
  const artifactKinds = new Set();
  const artifactPaths = new Set();
  for (const artifact of evidenceArtifacts) {
    if (!isRecord(artifact)
        || typeof artifact.kind !== 'string' || !artifact.kind.trim()
        || typeof artifact.path !== 'string' || !isSafeReceiptPath(artifact.path)
        || typeof artifact.sha256 !== 'string' || !SHA256.test(artifact.sha256)
        || artifactKinds.has(artifact.kind) || artifactPaths.has(artifact.path)) return false;
    artifactKinds.add(artifact.kind);
    artifactPaths.add(artifact.path);
    actualEvidenceHashes[artifact.kind] = artifact.sha256;
  }
  if (!sameArtifactHashes(payload.evidenceArtifactHashes, actualEvidenceHashes)
      || (contract.requiredArtifactKinds || []).some(kind => !artifactKinds.has(kind))) return false;
  for (const [field, kind] of Object.entries(contract.payloadArtifactBindings || {})) {
    if (payload[field] !== payload.evidenceArtifactHashes[kind]) return false;
  }
  for (const [field, kind] of Object.entries(contract.optionalArtifactBindings || {})) {
    const fieldPresent = Object.hasOwn(payload, field);
    const artifactPresent = artifactKinds.has(kind);
    if (fieldPresent !== artifactPresent
        || (fieldPresent && payload[field] !== payload.evidenceArtifactHashes[kind])) return false;
  }

  if (name === 'training_complete') {
    const completedAt = Date.parse(payload.completedAt);
    if (payload.dataSplitManifestImmutable !== true
        || !Number.isFinite(completedAt)
        || new Date(completedAt).toISOString() !== payload.completedAt) return false;
  } else if (name === 'policy_qualified') {
    if (!payload.criteriaResults.every(row => isRecord(row)
        && typeof row.criterionId === 'string' && row.criterionId.trim()
        && row.status === 'PASS'
        && typeof row.resultSha256 === 'string' && SHA256.test(row.resultSha256))) return false;
    if (new Set(payload.criteriaResults.map(row => row.criterionId)).size !== payload.criteriaResults.length) return false;
  } else if (name === 'wpr_qualified') {
    if (payload.populationResults.length !== 6
        || !payload.populationResults.every(row => isRecord(row)
          && typeof row.populationId === 'string' && row.populationId.trim()
          && (row.mode === '1v1' || row.mode === '5v5')
          && typeof row.resultSha256 === 'string' && SHA256.test(row.resultSha256))) return false;
    const cells = new Set(payload.populationResults.map(row => row.populationId + ':' + row.mode));
    const populations = new Set(payload.populationResults.map(row => row.populationId));
    const modes = new Set(payload.populationResults.map(row => row.mode));
    if (cells.size !== 6 || populations.size !== 3 || modes.size !== 2
        || payload.populationResults.some(row =>
          !payload.populationResults.some(other => other.populationId === row.populationId && other.mode !== row.mode))) return false;
  } else if (name === 'synthetic_strength_qualified') {
    if (payload.configurationResults.length !== 6
        || !payload.configurationResults.every(row => isRecord(row)
          && typeof row.configuration === 'string' && row.configuration.trim()
          && (row.mode === '1v1' || row.mode === '5v5')
          && typeof row.resultSha256 === 'string' && SHA256.test(row.resultSha256))) return false;
    const configurations = new Set(payload.configurationResults.map(row => row.configuration));
    const cells = new Set(payload.configurationResults.map(row => row.configuration + ':' + row.mode));
    const modes = new Set(payload.configurationResults.map(row => row.mode));
    if (configurations.size !== 3 || cells.size !== 6 || modes.size !== 2
        || payload.configurationResults.some(row =>
          !payload.configurationResults.some(other =>
            other.configuration === row.configuration && other.mode !== row.mode))) return false;
  } else if (name === 'final_engine_qualified') {
    if (payload.populationResults.length !== 6
        || !payload.populationResults.every(row => isRecord(row)
          && typeof row.populationId === 'string' && row.populationId.trim()
          && (row.mode === '1v1' || row.mode === '5v5')
          && typeof row.resultSha256 === 'string' && SHA256.test(row.resultSha256))) return false;
    const cells = new Set(payload.populationResults.map(row => row.populationId + ':' + row.mode));
    const populations = new Set(payload.populationResults.map(row => row.populationId));
    const modes = new Set(payload.populationResults.map(row => row.mode));
    if (cells.size !== 6 || populations.size !== 3 || modes.size !== 2
        || payload.populationResults.some(row =>
          !payload.populationResults.some(other =>
            other.populationId === row.populationId && other.mode !== row.mode))) return false;
  } else if (name === 'external_near_sota_qualified') {
    if (payload.comparators.length < 5
        || !payload.comparators.every(row => isRecord(row)
          && typeof row.systemId === 'string' && row.systemId.trim()
          && typeof row.resultSha256 === 'string' && SHA256.test(row.resultSha256))
        || new Set(payload.comparators.map(row => row.systemId)).size !== payload.comparators.length) return false;
  } else if (name === 'production_ready') {
    if (payload.liveActionTransportDisabled !== true) return false;
  } else if (name === 'production_activated') {
    const timestamp = Date.parse(payload.authorizedAt);
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== payload.authorizedAt) return false;
  }

  return true;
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
      || !sameArtifactHashes(receipt.artifactHashes, claim.artifactHashes)) return false;

  const evidence = receipt.evidence;
  if (!isRecord(evidence)
      || evidence.schema !== 'veyra.plan06.completion_evidence.' + name + '.v1'
      || evidence.claimName !== name
      || !sameArtifactHashes(evidence.artifactHashes, claim.artifactHashes)
      || !isRecord(evidence.payload)
      || Object.keys(evidence.payload).length === 0
      || !validateEvidenceArtifactList(evidence.evidenceArtifacts)
      || typeof evidence.payloadSha256 !== 'string'
      || !SHA256.test(evidence.payloadSha256)
      || canonicalSha256(evidence.payload) !== evidence.payloadSha256
      || evidence.evidenceArtifacts.some(artifact => artifact.path === claim.receiptPath)) return false;

  // Non-PASS receipts are retained as diagnostics; they do not need to pretend
  // that successful gate evidence exists. PASS receipts must satisfy their
  // claim-specific structural contract before the owner verifier is consulted.
  if (claim.value === true
      && !validateClaimEvidencePayload(name, evidence.payload, evidence.evidenceArtifacts)) return false;

  if (claim.value === true && name === 'training_complete') {
    const finalHashes = evidence.payload.finalArtifactHashes;
    if (finalHashes.plan !== claim.artifactHashes.plan
        || finalHashes.engine !== claim.artifactHashes.engine
        || finalHashes.checkpoint !== evidence.payload.checkpointSha256) return false;
  }
  return true;
}

function resolveRepositoryFile(rootDir, relativePath) {
  if (!isSafeReceiptPath(relativePath)) return { error: 'path' };
  try {
    const rootRealPath = fs.realpathSync(rootDir);
    const absolutePath = path.resolve(rootRealPath, ...relativePath.split('/'));
    const relative = path.relative(rootRealPath, absolutePath);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep)
        || path.isAbsolute(relative)) return { error: 'path' };

    const realPath = fs.realpathSync(absolutePath);
    const relativeReal = path.relative(rootRealPath, realPath);
    if (!relativeReal || relativeReal === '..' || relativeReal.startsWith('..' + path.sep)
        || path.isAbsolute(relativeReal) || !fs.statSync(realPath).isFile()) {
      return { error: 'path' };
    }
    return { bytes: fs.readFileSync(realPath) };
  } catch {
    return { error: 'missing' };
  }
}

function verifyCompletionClaimEvidenceFiles(evidenceArtifacts, rootDir, name) {
  const errors = [];
  for (const artifact of evidenceArtifacts) {
    const file = resolveRepositoryFile(rootDir, artifact.path);
    if (file.error === 'path') {
      errors.push('completionClaimReceiptEvidencePathInvalid:' + name);
      continue;
    }
    if (file.error === 'missing') {
      errors.push('completionClaimReceiptEvidenceMissing:' + name);
      continue;
    }
    if (file.bytes.length === 0
        || crypto.createHash('sha256').update(file.bytes).digest('hex') !== artifact.sha256) {
      errors.push('completionClaimReceiptEvidenceDigestMismatch:' + name);
    }
  }
  return errors;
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
      errors.push('completionClaimReceiptContractInvalid:' + name);
      continue;
    }
    if (!verifyCompletionClaimReceiptBody(receipt, name, claim)) {
      errors.push('completionClaimReceiptContractInvalid:' + name);
      continue;
    }

    const evidenceErrors = verifyCompletionClaimEvidenceFiles(
      receipt.evidence.evidenceArtifacts, rootDir, name
    );
    errors.push(...evidenceErrors);
    if (evidenceErrors.length || claim.value !== true) continue;

    const gateVerifier = CLAIM_GATE_VERIFIERS[name];
    if (typeof gateVerifier !== 'function') {
      errors.push('completionClaimGateVerifierUnavailable:' + name);
      continue;
    }
    let gatePassed = false;
    try {
      gatePassed = gateVerifier({ claim, receipt, rootDir, resolveRepositoryFile }) === true;
    } catch {
      gatePassed = false;
    }
    if (!gatePassed) errors.push('completionClaimGateVerificationFailed:' + name);
  }
  return errors;
}

module.exports = {
  CLAIM_NAMES,
  CLAIM_EVIDENCE_CONTRACTS,
  CLAIM_GATE_VERIFIERS,
  COMPLETION_CLAIM_RECEIPT_SCHEMA,
  validateClaimEvidencePayload,
  validateCompletionClaims,
  verifyCompletionClaimReceiptBody,
  verifyCompletionClaimReceipts
};
