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
const FINAL_ARTIFACT_MANIFEST_SCHEMA = 'veyra.plan06.final_artifact_manifest.v1';
const FINAL_ENGINE_REQUIRED_ARTIFACT_HASH_KEYS = Object.freeze([
  'plan','engine','policy','wpr','featureSchema','simulator','opponentPolicy',
  'populationContract','classRosterContract','configuration','dataManifest','calibration'
]);
const CANONICAL_OPERATING_CONFIGURATIONS = Object.freeze([
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
]);
const SUPPORTED_MODES = Object.freeze(['1v1','5v5']);


// The receipt payloads map directly to the independent completion labels in
// PLAN.md §9. File references are separately byte-verified below.
const CLAIM_EVIDENCE_CONTRACTS = Object.freeze({
  training_complete: Object.freeze({
    requiredSha256Fields: ['dataSplitManifestSha256','trainingConfigurationSha256','trainingLogSha256','checkpointSha256','finalArtifactManifestSha256'],
    requiredHashMaps: ['finalArtifactHashes'],
    requiredStrings: ['trainingJobId','completedAt'],
    optionalSha256Fields: ['optimizerStateSha256','schedulerStateSha256'],
    optionalArtifactKinds: ['optimizer_state','scheduler_state'],
    optionalStateBindings: [
      {
        hashField: 'optimizerStateSha256',
        artifactKind: 'optimizer_state',
        notApplicableReasonField: 'optimizerStateNotApplicableReason'
      },
      {
        hashField: 'schedulerStateSha256',
        artifactKind: 'scheduler_state',
        notApplicableReasonField: 'schedulerStateNotApplicableReason'
      }
    ],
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
    requiredSha256Fields: [
      'annexAFinalEngineQualificationSha256','populationResultsSha256','finalArtifactManifestSha256'
    ],
    requiredHashMaps: ['finalArtifactHashes'],
    requiredArrays: ['populationResults'],
    requiredArtifactKinds: [
      'annex_a_final_engine_qualification_report',
      'annex_a_population_results',
      'final_artifact_manifest'
    ],
    payloadArtifactBindings: {
      annexAFinalEngineQualificationSha256: 'annex_a_final_engine_qualification_report',
      populationResultsSha256: 'annex_a_population_results',
      finalArtifactManifestSha256: 'final_artifact_manifest'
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

function isCanonicalUtcTimestamp(value) {
  if (typeof value !== 'string') return false;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return false;
  try {
    return new Date(timestamp).toISOString() === value;
  } catch {
    return false;
  }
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

function sameStringSet(actual, expected) {
  return actual instanceof Set && actual.size === expected.length
    && expected.every(value => actual.has(value));
}

function isSha256Map(value, minimumEntries = 2) {
  return isRecord(value)
    && Object.keys(value).length >= minimumEntries
    && Object.entries(value).every(([key, hash]) =>
      typeof key === 'string' && key.length > 0 && typeof hash === 'string' && SHA256.test(hash));
}

function sameArtifactHashes(actual, expected, minimumEntries = 1) {
  if (!isSha256Map(actual, minimumEntries) || !isSha256Map(expected, minimumEntries)) return false;
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  return actualKeys.length === expectedKeys.length
    && actualKeys.every((key, index) => key === expectedKeys[index] && actual[key] === expected[key]);
}

function finalArtifactHashesBindClaim(finalArtifactHashes, claimArtifactHashes, requiredKeys = []) {
  const minimumEntries = Math.max(1, requiredKeys.length);
  if (!isSha256Map(finalArtifactHashes, minimumEntries)
      || !isSha256Map(claimArtifactHashes, Math.max(2, requiredKeys.length))) return false;
  if (!requiredKeys.every(key =>
      Object.hasOwn(finalArtifactHashes, key)
      && Object.hasOwn(claimArtifactHashes, key)
      && finalArtifactHashes[key] === claimArtifactHashes[key])) return false;
  return Object.entries(claimArtifactHashes).every(([key, hash]) =>
    finalArtifactHashes[key] === hash);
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

function validateEvidenceArtifactReferences(
  payload, evidenceArtifacts, requiredKinds = [], allowEmpty = false, allowedKinds = []
) {
  const minimumEntries = allowEmpty ? 0 : 1;
  if (!isRecord(payload)
      || !isRecord(payload.evidenceArtifactHashes)
      || !Array.isArray(evidenceArtifacts)
      || (!allowEmpty && evidenceArtifacts.length === 0)
      || !validateEvidenceArtifactList(evidenceArtifacts)
      || Object.keys(payload.evidenceArtifactHashes).length !== evidenceArtifacts.length) return false;

  const actualEvidenceHashes = Object.fromEntries(
    evidenceArtifacts.map(artifact => [artifact.kind, artifact.sha256])
  );
  const artifactKinds = new Set(evidenceArtifacts.map(artifact => artifact.kind));
  if (allowedKinds.length && evidenceArtifacts.some(artifact => !allowedKinds.includes(artifact.kind))) {
    return false;
  }
  return sameArtifactHashes(payload.evidenceArtifactHashes, actualEvidenceHashes, minimumEntries)
    && requiredKinds.every(kind => artifactKinds.has(kind));
}

function validateClaimEvidencePayload(name, payload, evidenceArtifacts) {
  const contract = CLAIM_EVIDENCE_CONTRACTS[name];
  const allowedArtifactKinds = [
    ...(contract?.requiredArtifactKinds || []),
    ...(contract?.optionalArtifactKinds || [])
  ];
  if (!contract || !isRecord(payload)
      || !validateEvidenceArtifactReferences(
        payload, evidenceArtifacts, contract.requiredArtifactKinds || [], false, allowedArtifactKinds
      )) {
    return false;
  }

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

  for (const [field, kind] of Object.entries(contract.payloadArtifactBindings || {})) {
    if (payload[field] !== payload.evidenceArtifactHashes[kind]) return false;
  }
  for (const state of contract.optionalStateBindings || []) {
    const hasPayloadHash = Object.hasOwn(payload, state.hashField);
    const hasArtifactReference = Object.hasOwn(payload.evidenceArtifactHashes, state.artifactKind);
    const hasNotApplicableReason = Object.hasOwn(payload, state.notApplicableReasonField);
    if (hasPayloadHash !== hasArtifactReference
        || hasPayloadHash === hasNotApplicableReason) return false;
    if (hasNotApplicableReason
        && (typeof payload[state.notApplicableReasonField] !== 'string'
          || !payload[state.notApplicableReasonField].trim())) return false;
    if (hasPayloadHash
        && payload[state.hashField] !== payload.evidenceArtifactHashes[state.artifactKind]) return false;
  }
  if (name === 'training_complete'
      && (payload.dataSplitManifestImmutable !== true
        || !isCanonicalUtcTimestamp(payload.completedAt))) return false;

  if (name === 'policy_qualified') {
    if (!payload.criteriaResults.every(row => isRecord(row)
        && typeof row.criterionId === 'string' && row.criterionId.trim()
        && row.status === 'PASS'
        && typeof row.resultSha256 === 'string' && SHA256.test(row.resultSha256))) return false;
    if (new Set(payload.criteriaResults.map(row => row.criterionId)).size !== payload.criteriaResults.length) return false;
  } else if (name === 'wpr_qualified' || name === 'final_engine_qualified') {
    const rows = payload.populationResults;
    if (rows.length !== 6
        || !rows.every(row => isRecord(row)
          && typeof row.populationId === 'string' && row.populationId.trim()
          && (row.mode === '1v1' || row.mode === '5v5')
          && typeof row.resultSha256 === 'string' && SHA256.test(row.resultSha256))) return false;
    const cells = new Set(rows.map(row => row.populationId + ':' + row.mode));
    const populations = new Set(rows.map(row => row.populationId));
    const modes = new Set(rows.map(row => row.mode));
    if (cells.size !== 6
        || !sameStringSet(populations, CANONICAL_OPERATING_CONFIGURATIONS)
        || !sameStringSet(modes, SUPPORTED_MODES)
        || rows.some(row =>
          !rows.some(other => other.populationId === row.populationId && other.mode !== row.mode))) return false;
  } else if (name === 'synthetic_strength_qualified') {
    if (payload.configurationResults.length !== 6
        || !payload.configurationResults.every(row => isRecord(row)
          && typeof row.configuration === 'string' && row.configuration.trim()
          && (row.mode === '1v1' || row.mode === '5v5')
          && typeof row.resultSha256 === 'string' && SHA256.test(row.resultSha256))) return false;
    const configurations = new Set(payload.configurationResults.map(row => row.configuration));
    const cells = new Set(payload.configurationResults.map(row => row.configuration + ':' + row.mode));
    const modes = new Set(payload.configurationResults.map(row => row.mode));
    if (!sameStringSet(configurations, CANONICAL_OPERATING_CONFIGURATIONS)
        || cells.size !== 6
        || !sameStringSet(modes, SUPPORTED_MODES)
        || payload.configurationResults.some(row =>
          !payload.configurationResults.some(other =>
            other.configuration === row.configuration && other.mode !== row.mode))) return false;
  } else if (name === 'external_near_sota_qualified') {
    if (payload.comparators.length < 5
        || !payload.comparators.every(row => isRecord(row)
          && typeof row.systemId === 'string' && row.systemId.trim()
          && typeof row.resultSha256 === 'string' && SHA256.test(row.resultSha256))
        || new Set(payload.comparators.map(row => row.systemId)).size !== payload.comparators.length) return false;
  } else if (name === 'production_ready') {
    if (payload.liveActionTransportDisabled !== true) return false;
  } else if (name === 'production_activated') {
    if (!isCanonicalUtcTimestamp(payload.authorizedAt)) return false;
  }

  return true;
}

function validateStatusEvidencePayload(status, payload, evidenceArtifacts) {
  if (!isRecord(payload)
      || payload.status !== status
      || typeof payload.reasonCode !== 'string' || !payload.reasonCode.trim()
      || typeof payload.summary !== 'string' || !payload.summary.trim()
      || !validateEvidenceArtifactReferences(payload, evidenceArtifacts, [], true)) return false;

  const isStringList = values => Array.isArray(values) && values.length > 0
    && values.every(value => typeof value === 'string' && value.trim())
    && new Set(values).size === values.length;
  switch (status) {
    case 'BLOCKED':
      return isStringList(payload.blockerCodes);
    case 'DEFERRED':
      return typeof payload.deferReason === 'string' && !!payload.deferReason.trim()
        && typeof payload.resumeCondition === 'string' && !!payload.resumeCondition.trim();
    case 'NOT_RUN':
      return typeof payload.notRunReason === 'string' && !!payload.notRunReason.trim();
    case 'INCOMPLETE':
      return isStringList(payload.missingEvidence);
    case 'FAILED':
      return typeof payload.failureCode === 'string' && !!payload.failureCode.trim()
        && typeof payload.diagnosticId === 'string' && !!payload.diagnosticId.trim();
    default:
      return false;
  }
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
        || claim.receiptPath === null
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
  const isPassingClaim = claim?.value === true && claim?.status === 'PASS';
  const isNonPassingClaim = claim?.value === false
    && CLAIM_STATES.has(claim?.status) && claim.status !== 'PASS';
  if ((!isPassingClaim && !isNonPassingClaim)
      || !isRecord(receipt)
      || receipt.schema !== COMPLETION_CLAIM_RECEIPT_SCHEMA
      || receipt.claimName !== name
      || receipt.value !== claim.value
      || receipt.status !== claim.status
      || receipt.planSha256 !== claim.artifactHashes?.plan
      || receipt.engineSha256 !== claim.artifactHashes?.engine
      || !sameArtifactHashes(receipt.artifactHashes, claim.artifactHashes)) return false;

  const evidence = receipt.evidence;
  const expectedEvidenceSchema = isPassingClaim
    ? `veyra.plan06.completion_evidence.${name}.v1`
    : `veyra.plan06.completion_status_evidence.${name}.${claim.status.toLowerCase()}.v1`;
  const validPayload = isPassingClaim
    ? validateClaimEvidencePayload(name, evidence?.payload, evidence?.evidenceArtifacts)
    : validateStatusEvidencePayload(claim.status, evidence?.payload, evidence?.evidenceArtifacts);
  if (!isRecord(evidence)
      || evidence.schema !== expectedEvidenceSchema
      || evidence.claimName !== name
      || !sameArtifactHashes(evidence.artifactHashes, claim.artifactHashes)
      || !validPayload
      || typeof evidence.payloadSha256 !== 'string'
      || !SHA256.test(evidence.payloadSha256)
      || canonicalSha256(evidence.payload) !== evidence.payloadSha256
      || evidence.evidenceArtifacts.some(artifact => artifact.path === claim.receiptPath)) return false;
  if (isPassingClaim
      && (name === 'training_complete' || name === 'final_engine_qualified')) {
    const finalHashes = evidence.payload.finalArtifactHashes;
    if (!finalArtifactHashesBindClaim(
      finalHashes,
      claim.artifactHashes,
      name === 'final_engine_qualified' ? FINAL_ENGINE_REQUIRED_ARTIFACT_HASH_KEYS : []
    )) return false;
    if (name === 'training_complete'
        && finalHashes.checkpoint !== evidence.payload.checkpointSha256) return false;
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

function verifyFinalArtifactManifest(manifestBytes, payload, name) {
  if (name !== 'training_complete' && name !== 'final_engine_qualified') return [];
  if (!Buffer.isBuffer(manifestBytes) || manifestBytes.length === 0) {
    return ['completionClaimReceiptFinalArtifactManifestMissing:' + name];
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString('utf8'));
  } catch {
    return ['completionClaimReceiptFinalArtifactManifestInvalid:' + name];
  }
  if (!isRecord(manifest)
      || Object.keys(manifest).length !== 2
      || manifest.schema !== FINAL_ARTIFACT_MANIFEST_SCHEMA
      || !sameArtifactHashes(manifest.artifactHashes, payload.finalArtifactHashes)) {
    return ['completionClaimReceiptFinalArtifactManifestMismatch:' + name];
  }
  return [];
}

function verifyCompletionClaimEvidenceFiles(evidenceArtifacts, rootDir, name) {
  const errors = [];
  let finalArtifactManifestBytes = null;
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
      continue;
    }
    if (artifact.kind === 'final_artifact_manifest') finalArtifactManifestBytes = file.bytes;
  }
  return { errors, finalArtifactManifestBytes };
}

function verifyCompletionClaimReceipts(claims, rootDir) {
  const errors = [];
  for (const name of CLAIM_NAMES) {
    const claim = claims?.[name];
    if (!isRecord(claim) || typeof claim.receiptPath !== 'string'
        || typeof claim.receiptSha256 !== 'string') {
      errors.push('completionClaimReceiptReferenceMissing:' + name);
      continue;
    }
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

    const evidenceVerification = verifyCompletionClaimEvidenceFiles(
      receipt.evidence.evidenceArtifacts, rootDir, name
    );
    errors.push(...evidenceVerification.errors);
    if (evidenceVerification.errors.length || claim.value !== true) continue;

    const manifestErrors = verifyFinalArtifactManifest(
      evidenceVerification.finalArtifactManifestBytes, receipt.evidence.payload, name
    );
    errors.push(...manifestErrors);
    if (manifestErrors.length) continue;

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
