'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const {
  CLAIM_NAMES, CLAIM_EVIDENCE_CONTRACTS, CLAIM_GATE_VERIFIERS, COMPLETION_CLAIM_RECEIPT_SCHEMA,
  validateClaimEvidencePayload, validateCompletionClaims, verifyCompletionClaimReceipts
} = require('../scripts/validate-completion-claims');

const root = path.resolve(__dirname, '..');
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
function copyCompletionStatusReceipts(targetRoot) {
  for (const name of CLAIM_NAMES) {
    const sourcePath = release.completionClaims[name].receiptPath;
    const destinationPath = path.join(targetRoot, sourcePath);
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    fs.copyFileSync(path.join(root, sourcePath), destinationPath);
  }
}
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
function fixtureSha256(label) {
  return createHash('sha256').update('plan06-receipt-fixture:' + label).digest('hex');
}
function createClaimEvidencePayload(name, evidenceArtifactHashes, claim) {
  const h = field => fixtureSha256(name + ':' + field);
  const payload = { evidenceArtifactHashes };
  switch (name) {
    case 'training_complete':
      Object.assign(payload, {
        trainingJobId: 'training-fixture-job-1',
        completedAt: '2026-12-06T12:00:00.000Z',
        dataSplitManifestImmutable: true,
        dataSplitManifestSha256: evidenceArtifactHashes.data_split_manifest,
        trainingConfigurationSha256: evidenceArtifactHashes.training_configuration,
        trainingLogSha256: evidenceArtifactHashes.training_log,
        checkpointSha256: evidenceArtifactHashes.checkpoint,
        optimizerStateSha256: evidenceArtifactHashes.optimizer_state,
        schedulerStateSha256: evidenceArtifactHashes.scheduler_state,
        finalArtifactManifestSha256: evidenceArtifactHashes.final_artifact_manifest,
        finalArtifactHashes: {
          ...structuredClone(claim.artifactHashes),
          checkpoint: evidenceArtifactHashes.checkpoint,
          model: h('final-model')
        }
      });
      break;
    case 'policy_qualified':
      Object.assign(payload, {
        policyArtifactSha256: evidenceArtifactHashes.policy_artifact,
        strategicMoveQualificationReportSha256: evidenceArtifactHashes.strategic_move_qualification_report,
        criteriaResults: [
          { criterionId: 'annex-a-decision-quality', status: 'PASS', resultSha256: h('criterion-a') },
          { criterionId: 'annex-a-legal-action-domain', status: 'PASS', resultSha256: h('criterion-b') }
        ]
      });
      break;
    case 'wpr_qualified': {
      const populationIds = [
        'engine_vs_defense_ai',
        'engine_plus_game_ai_teammates_vs_defense_ai',
        'engine_vs_engine'
      ];
      Object.assign(payload, {
        wprModelSha256: evidenceArtifactHashes.wpr_model,
        annexAWprQualificationReportSha256: evidenceArtifactHashes.annex_a_wpr_qualification_report,
        populationResultsSha256: evidenceArtifactHashes.population_results,
        populationResults: populationIds.flatMap(populationId =>
          ['1v1','5v5'].map(mode => ({
            populationId, mode, resultSha256: h(populationId + ':' + mode)
          })))
      });
      break;
    }
    case 'synthetic_strength_qualified':
      Object.assign(payload, {
        pairedTournamentPanelSha256: evidenceArtifactHashes.paired_tournament_panel,
        tournamentResultsSha256: evidenceArtifactHashes.tournament_results,
        configurationResults: [
          'engine_vs_defense_ai',
          'engine_plus_game_ai_teammates_vs_defense_ai',
          'engine_vs_engine'
        ].flatMap(configuration =>
          ['1v1','5v5'].map(mode => ({
            configuration, mode, resultSha256: h(configuration + ':' + mode)
          })))
      });
      break;
    case 'external_near_sota_qualified':
      Object.assign(payload, {
        benchmarkProtocolSha256: evidenceArtifactHashes.benchmark_protocol,
        comparisonReportSha256: evidenceArtifactHashes.external_comparison_report,
        comparatorResultsSha256: evidenceArtifactHashes.comparator_results,
        comparators: Array.from({ length: 5 }, (_, index) => ({
          systemId: 'external-system-' + (index + 1),
          resultSha256: h('external-system-' + (index + 1))
        }))
      });
      break;
    case 'source_verified':
      Object.assign(payload, {
        sourceScenarioManifestSha256: evidenceArtifactHashes.source_scenario_manifest,
        replayReportSha256: evidenceArtifactHashes.replay_report,
        reconciliationReportSha256: evidenceArtifactHashes.reconciliation_report
      });
      break;
    case 'strategic_move_elo_qualified':
      Object.assign(payload, {
        admittedSourceScenarioManifestSha256: evidenceArtifactHashes.admitted_source_scenario_manifest,
        controllerProvenanceSha256: evidenceArtifactHashes.controller_provenance,
        actionProvenanceSha256: evidenceArtifactHashes.action_provenance,
        eloEvaluationSha256: evidenceArtifactHashes.elo_evaluation
      });
      break;
    case 'production_ready':
      Object.assign(payload, {
        releasePackageSha256: evidenceArtifactHashes.release_package_manifest,
        offlineAdapterTestSha256: evidenceArtifactHashes.offline_adapter_test_report,
        offlineOperationsTestSha256: evidenceArtifactHashes.offline_operations_test_report,
        liveActionTransportDisabled: true
      });
      break;
    case 'final_engine_qualified': {
      const populationIds = [
        'engine_vs_defense_ai',
        'engine_plus_game_ai_teammates_vs_defense_ai',
        'engine_vs_engine'
      ];
      Object.assign(payload, {
        annexAFinalEngineQualificationSha256: evidenceArtifactHashes.annex_a_final_engine_qualification_report,
        populationResultsSha256: evidenceArtifactHashes.annex_a_population_results,
        populationResults: populationIds.flatMap(populationId =>
          ['1v1','5v5'].map(mode => ({
            populationId, mode, resultSha256: h(populationId + ':' + mode)
          }))),
        finalArtifactHashes: { ...structuredClone(claim.artifactHashes), package: h('final-package') }
      });
      break;
    }
    case 'production_activated':
      Object.assign(payload, {
        releaseAuthorizationSha256: evidenceArtifactHashes.release_authorization,
        activationRecordSha256: evidenceArtifactHashes.activation_record,
        authorizedBy: 'synthetic-fixture-authority',
        authorizedAt: '2026-12-06T12:00:00.000Z'
      });
      break;
    default:
      throw new Error('No Plan 06 evidence fixture for claim: ' + name);
  }
  return payload;
}
function createCompletionReceiptBytes(name, claim, evidenceRoot, payloadOverrides = {}) {
  const contract = CLAIM_EVIDENCE_CONTRACTS[name];
  assert.ok(contract, 'every completion claim has a versioned evidence contract');
  const evidenceKinds = [...contract.requiredArtifactKinds, ...(contract.optionalArtifactKinds || [])];
  const evidenceArtifacts = [];
  for (const kind of evidenceKinds.filter(value => value !== 'final_artifact_manifest')) {
    const relativePath = `evidence/${name}/${kind}.json`;
    const absolutePath = path.join(evidenceRoot, relativePath);
    const bytes = Buffer.from(JSON.stringify({
      fixture: true,
      claimName: name,
      kind,
      fixtureEvidenceId: name + ':' + kind
    }) + '\\n');
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, bytes);
    evidenceArtifacts.push({
      kind,
      path: relativePath,
      sha256: createHash('sha256').update(bytes).digest('hex')
    });
  }
  const evidenceArtifactHashes = Object.fromEntries(
    evidenceArtifacts.map(artifact => [artifact.kind, artifact.sha256])
  );
  const payload = {
    ...createClaimEvidencePayload(name, evidenceArtifactHashes, claim),
    ...payloadOverrides,
    evidenceArtifactHashes
  };

  if (evidenceKinds.includes('final_artifact_manifest')) {
    const relativePath = `evidence/${name}/final_artifact_manifest.json`;
    const absolutePath = path.join(evidenceRoot, relativePath);
    const bytes = Buffer.from(JSON.stringify({
      schema: 'veyra.plan06.final_artifact_manifest.v1',
      artifactHashes: structuredClone(payload.finalArtifactHashes)
    }));
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, bytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    evidenceArtifacts.push({ kind: 'final_artifact_manifest', path: relativePath, sha256 });
    evidenceArtifactHashes.final_artifact_manifest = sha256;
    payload.finalArtifactManifestSha256 = sha256;
  }

  const evidence = {
    schema: 'veyra.plan06.completion_evidence.' + name + '.v1',
    claimName: name,
    artifactHashes: structuredClone(claim.artifactHashes),
    payload,
    payloadSha256: canonicalSha256(payload),
    evidenceArtifacts
  };
  const receipt = {
    schema: COMPLETION_CLAIM_RECEIPT_SCHEMA,
    claimName: name,
    value: claim.value,
    status: claim.status,
    planSha256: claim.artifactHashes.plan,
    engineSha256: claim.artifactHashes.engine,
    artifactHashes: structuredClone(claim.artifactHashes),
    evidence
  };
  return Buffer.from(JSON.stringify(receipt));
}

function createStatusCompletionReceiptBytes(name, claim, evidenceRoot, includeDiagnosticArtifact = false) {
  const status = claim.status;
  assert.ok(['BLOCKED','DEFERRED','NOT_RUN','INCOMPLETE','FAILED'].includes(status));
  const payload = {
    status,
    reasonCode: 'fixture_' + status.toLowerCase(),
    summary: 'Synthetic non-PASS diagnostic fixture.',
    evidenceArtifactHashes: {}
  };
  if (status === 'BLOCKED') payload.blockerCodes = ['prerequisite_missing'];
  if (status === 'DEFERRED') {
    payload.deferReason = 'The evidence work is scheduled for a later cycle.';
    payload.resumeCondition = 'Explicitly reschedule the deferred work.';
  }
  if (status === 'NOT_RUN') payload.notRunReason = 'The owning gate has not been scheduled.';
  if (status === 'INCOMPLETE') payload.missingEvidence = ['required completion evidence'];
  if (status === 'FAILED') {
    payload.failureCode = 'training_interrupted';
    payload.diagnosticId = 'training-fixture-failure-1';
  }

  const evidenceArtifacts = [];
  if (includeDiagnosticArtifact) {
    const relativePath = `evidence/${name}/status/${status.toLowerCase()}-diagnostic.json`;
    const bytes = Buffer.from(JSON.stringify({
      fixture: true,
      claimName: name,
      status,
      diagnosticId: payload.diagnosticId || 'status-fixture-diagnostic'
    }) + '\\n');
    const absolutePath = path.join(evidenceRoot, relativePath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, bytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    evidenceArtifacts.push({ kind: 'status_diagnostic', path: relativePath, sha256 });
    payload.evidenceArtifactHashes.status_diagnostic = sha256;
  }

  const evidence = {
    schema: `veyra.plan06.completion_status_evidence.${name}.${status.toLowerCase()}.v1`,
    claimName: name,
    artifactHashes: structuredClone(claim.artifactHashes),
    payload,
    payloadSha256: canonicalSha256(payload),
    evidenceArtifacts
  };
  const receipt = {
    schema: COMPLETION_CLAIM_RECEIPT_SCHEMA,
    claimName: name,
    value: false,
    status,
    planSha256: claim.artifactHashes.plan,
    engineSha256: claim.artifactHashes.engine,
    artifactHashes: structuredClone(claim.artifactHashes),
    evidence
  };
  return Buffer.from(JSON.stringify(receipt));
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
  assert.ok(typeof claim.receiptPath === 'string'
      && claim.receiptPath.startsWith('qualification/receipts/completion-claims/'),
    name + ' must bind its own claim-specific status receipt');
  assert.match(claim.receiptSha256, /^[a-f0-9]{64}$/i,
    name + ' must bind the exact status receipt bytes');
  const receiptBytes = fs.readFileSync(path.join(root, claim.receiptPath));
  assert.equal(createHash('sha256').update(receiptBytes).digest('hex'), claim.receiptSha256,
    name + ' status receipt hash must match the checked-in receipt bytes');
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
  'all ten false completion claims must carry verified, claim-specific status receipts');

const missingStatusPointer = structuredClone(release.completionClaims);
missingStatusPointer.training_complete.receiptPath = null;
missingStatusPointer.training_complete.receiptSha256 = null;
assert.ok(validateCompletionClaims(missingStatusPointer, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}).includes('completionClaimInvalid:training_complete'),
'false claims cannot omit their status receipt pointer or digest');
assert.deepEqual(verifyCompletionClaimReceipts(missingStatusPointer, root),
  ['completionClaimReceiptPointerMissing:training_complete'],
'a missing status receipt pointer is a verification error');

const missingStatusFile = structuredClone(release.completionClaims);
missingStatusFile.training_complete.receiptPath =
  'qualification/receipts/completion-claims/not-present.json';
assert.deepEqual(validateCompletionClaims(missingStatusFile, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}), [], 'a safe status receipt path and digest have valid envelope shape');
assert.deepEqual(verifyCompletionClaimReceipts(missingStatusFile, root),
  ['completionClaimReceiptMissing:training_complete'],
'a missing status receipt file must be rejected even for a false claim');

const tamperedStatusRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-tampered-status-receipt-'));
try {
  copyCompletionStatusReceipts(tamperedStatusRoot);
  const trainingReceiptPath = path.join(tamperedStatusRoot,
    release.completionClaims.training_complete.receiptPath);
  fs.appendFileSync(trainingReceiptPath, 'tampered');
  assert.deepEqual(verifyCompletionClaimReceipts(release.completionClaims, tamperedStatusRoot),
    ['completionClaimReceiptDigestMismatch:training_complete'],
  'a status receipt with changed bytes must fail its bound SHA-256 check');
} finally {
  fs.rmSync(tamperedStatusRoot, { recursive: true, force: true });
}

const receiptRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-completion-receipt-'));
try {
  copyCompletionStatusReceipts(receiptRoot);
  const receiptPath = 'receipts/training-complete.json';
  const absoluteReceiptPath = path.join(receiptRoot, receiptPath);
  fs.mkdirSync(path.dirname(absoluteReceiptPath), { recursive: true });

  const receiptClaim = structuredClone(release.completionClaims);
  receiptClaim.training_complete.value = true;
  receiptClaim.training_complete.status = 'PASS';
  receiptClaim.training_complete.receiptPath = receiptPath;
  const receiptBytes = createCompletionReceiptBytes('training_complete', receiptClaim.training_complete, receiptRoot);
  fs.writeFileSync(absoluteReceiptPath, receiptBytes);
  receiptClaim.training_complete.receiptSha256 = createHash('sha256').update(receiptBytes).digest('hex');

  assert.deepEqual(validateCompletionClaims(receiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'a PASS claim must bind its Plan/Engine identities and paired receipt pointer');
  const validReceipt = JSON.parse(receiptBytes.toString('utf8'));
  assert.equal(validateClaimEvidencePayload(
    'training_complete', validReceipt.evidence.payload, validReceipt.evidence.evidenceArtifacts
  ), true, 'training PASS envelope must identify every required file and cross-bound digest');
  assert.equal(validReceipt.evidence.payload.finalArtifactHashes.plan, receiptClaim.training_complete.artifactHashes.plan);
  assert.equal(validReceipt.evidence.payload.finalArtifactHashes.engine, receiptClaim.training_complete.artifactHashes.engine);
  assert.equal(validReceipt.evidence.payload.finalArtifactHashes.checkpoint, validReceipt.evidence.payload.checkpointSha256);
  assert.deepEqual(Object.keys(CLAIM_GATE_VERIFIERS), [],
    'no owning gate-result verifier is integrated by this receipt-envelope change');
  assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot),
    ['completionClaimGateVerifierUnavailable:training_complete'],
    'a self-consistent training receipt is not a gate pass without the owning gate verifier');

  function writeAndVerifyReceipt(receipt, expectedError = 'completionClaimReceiptContractInvalid:training_complete') {
    const bytes = Buffer.from(JSON.stringify(receipt));
    fs.writeFileSync(absoluteReceiptPath, bytes);
    receiptClaim.training_complete.receiptSha256 = createHash('sha256').update(bytes).digest('hex');
    assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot), [expectedError]);
  }
  // Correct outer bytes are not sufficient: a non-receipt file must fail.
  writeAndVerifyReceipt({ claim: 'training_complete' });

  const unsupportedPolicyClaim = structuredClone(release.completionClaims);
  unsupportedPolicyClaim.policy_qualified.value = true;
  unsupportedPolicyClaim.policy_qualified.status = 'PASS';
  unsupportedPolicyClaim.policy_qualified.receiptPath = 'receipts/policy-qualified.json';
  const policyReceiptBytes = createCompletionReceiptBytes(
    'policy_qualified', unsupportedPolicyClaim.policy_qualified, receiptRoot
  );
  fs.writeFileSync(path.join(receiptRoot, unsupportedPolicyClaim.policy_qualified.receiptPath), policyReceiptBytes);
  unsupportedPolicyClaim.policy_qualified.receiptSha256 =
    createHash('sha256').update(policyReceiptBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(unsupportedPolicyClaim, receiptRoot),
    ['completionClaimGateVerifierUnavailable:policy_qualified'],
    'a structurally valid PASS still requires its owning gate verifier');

  const wprReceiptClaim = structuredClone(release.completionClaims);
  Object.assign(wprReceiptClaim.wpr_qualified, {
    value: true,
    status: 'PASS',
    receiptPath: 'receipts/wpr-qualified.json'
  });
  const wprReceiptPath = path.join(receiptRoot, wprReceiptClaim.wpr_qualified.receiptPath);
  const wprReceiptBytes = createCompletionReceiptBytes(
    'wpr_qualified', wprReceiptClaim.wpr_qualified, receiptRoot
  );
  fs.writeFileSync(wprReceiptPath, wprReceiptBytes);
  wprReceiptClaim.wpr_qualified.receiptSha256 =
    createHash('sha256').update(wprReceiptBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(wprReceiptClaim, receiptRoot),
    ['completionClaimGateVerifierUnavailable:wpr_qualified'],
    'the six canonical WPR population cells are structurally valid but still need the owning gate verifier');

  const substitutedWprReceipt = JSON.parse(wprReceiptBytes.toString('utf8'));
  for (const row of substitutedWprReceipt.evidence.payload.populationResults) {
    if (row.populationId === 'engine_vs_defense_ai') {
      row.populationId = 'engine_plus_game_managed_teammates_vs_defense_ai';
    }
  }
  substitutedWprReceipt.evidence.payloadSha256 =
    canonicalSha256(substitutedWprReceipt.evidence.payload);
  const substitutedWprBytes = Buffer.from(JSON.stringify(substitutedWprReceipt));
  fs.writeFileSync(wprReceiptPath, substitutedWprBytes);
  wprReceiptClaim.wpr_qualified.receiptSha256 =
    createHash('sha256').update(substitutedWprBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(wprReceiptClaim, receiptRoot),
    ['completionClaimReceiptContractInvalid:wpr_qualified'],
    'a six-row WPR receipt cannot substitute a non-canonical population identity');

  const substitutedWprMode = JSON.parse(wprReceiptBytes.toString('utf8'));
  substitutedWprMode.evidence.payload.populationResults[0].mode = '3v3';
  substitutedWprMode.evidence.payloadSha256 =
    canonicalSha256(substitutedWprMode.evidence.payload);
  const substitutedWprModeBytes = Buffer.from(JSON.stringify(substitutedWprMode));
  fs.writeFileSync(wprReceiptPath, substitutedWprModeBytes);
  wprReceiptClaim.wpr_qualified.receiptSha256 =
    createHash('sha256').update(substitutedWprModeBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(wprReceiptClaim, receiptRoot),
    ['completionClaimReceiptContractInvalid:wpr_qualified'],
    'WPR receipts must use exactly the supported 1v1 and 5v5 modes');

  const syntheticReceiptClaim = structuredClone(release.completionClaims);
  Object.assign(syntheticReceiptClaim.synthetic_strength_qualified, {
    value: true,
    status: 'PASS',
    receiptPath: 'receipts/synthetic-strength.json'
  });
  const syntheticReceiptPath = path.join(receiptRoot, syntheticReceiptClaim.synthetic_strength_qualified.receiptPath);
  const syntheticReceiptBytes = createCompletionReceiptBytes(
    'synthetic_strength_qualified', syntheticReceiptClaim.synthetic_strength_qualified, receiptRoot
  );
  fs.writeFileSync(syntheticReceiptPath, syntheticReceiptBytes);
  syntheticReceiptClaim.synthetic_strength_qualified.receiptSha256 =
    createHash('sha256').update(syntheticReceiptBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(syntheticReceiptClaim, receiptRoot),
    ['completionClaimGateVerifierUnavailable:synthetic_strength_qualified'],
    'all three canonical synthetic configurations in both modes are structurally valid');

  const substitutedSyntheticReceipt = JSON.parse(syntheticReceiptBytes.toString('utf8'));
  for (const row of substitutedSyntheticReceipt.evidence.payload.configurationResults) {
    if (row.configuration === 'engine_vs_defense_ai') {
      row.configuration = 'engine_vs_unregistered_policy';
    }
  }
  substitutedSyntheticReceipt.evidence.payloadSha256 =
    canonicalSha256(substitutedSyntheticReceipt.evidence.payload);
  const substitutedSyntheticBytes = Buffer.from(JSON.stringify(substitutedSyntheticReceipt));
  fs.writeFileSync(syntheticReceiptPath, substitutedSyntheticBytes);
  syntheticReceiptClaim.synthetic_strength_qualified.receiptSha256 =
    createHash('sha256').update(substitutedSyntheticBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(syntheticReceiptClaim, receiptRoot),
    ['completionClaimReceiptContractInvalid:synthetic_strength_qualified'],
    'six synthetic tournament rows cannot substitute an unregistered operating configuration');

  const substitutedSyntheticMode = JSON.parse(syntheticReceiptBytes.toString('utf8'));
  substitutedSyntheticMode.evidence.payload.configurationResults[0].mode = '3v3';
  substitutedSyntheticMode.evidence.payloadSha256 =
    canonicalSha256(substitutedSyntheticMode.evidence.payload);
  const substitutedSyntheticModeBytes = Buffer.from(JSON.stringify(substitutedSyntheticMode));
  fs.writeFileSync(syntheticReceiptPath, substitutedSyntheticModeBytes);
  syntheticReceiptClaim.synthetic_strength_qualified.receiptSha256 =
    createHash('sha256').update(substitutedSyntheticModeBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(syntheticReceiptClaim, receiptRoot),
    ['completionClaimReceiptContractInvalid:synthetic_strength_qualified'],
    'synthetic tournament receipts must use exactly the supported 1v1 and 5v5 modes');

  const finalEngineReceiptClaim = structuredClone(release.completionClaims);
  Object.assign(finalEngineReceiptClaim.final_engine_qualified, {
    value: true,
    status: 'PASS',
    receiptPath: 'receipts/final-engine-qualified.json'
  });
  const finalEngineOuterIdentityKeys = [
    'policy','wpr','featureSchema','simulator','opponentPolicy',
    'populationContract','classRosterContract','configuration','dataManifest','calibration'
  ];
  finalEngineReceiptClaim.final_engine_qualified.artifactHashes = {
    ...finalEngineReceiptClaim.final_engine_qualified.artifactHashes,
    ...Object.fromEntries(finalEngineOuterIdentityKeys.map(key =>
      [key, fixtureSha256('final-engine-outer:' + key)]))
  };
  const finalEngineReceiptPath = path.join(receiptRoot, finalEngineReceiptClaim.final_engine_qualified.receiptPath);
  const finalEngineReceiptBytes = createCompletionReceiptBytes(
    'final_engine_qualified', finalEngineReceiptClaim.final_engine_qualified, receiptRoot
  );
  fs.writeFileSync(finalEngineReceiptPath, finalEngineReceiptBytes);
  finalEngineReceiptClaim.final_engine_qualified.receiptSha256 =
    createHash('sha256').update(finalEngineReceiptBytes).digest('hex');
  const validFinalEngineReceipt = JSON.parse(finalEngineReceiptBytes.toString('utf8'));
  for (const [key, hash] of Object.entries(finalEngineReceiptClaim.final_engine_qualified.artifactHashes)) {
    assert.equal(validFinalEngineReceipt.evidence.payload.finalArtifactHashes[key], hash,
      'final artifact hashes must bind the exact outer claim identity: ' + key);
  }
  assert.deepEqual(verifyCompletionClaimReceipts(finalEngineReceiptClaim, receiptRoot),
    ['completionClaimGateVerifierUnavailable:final_engine_qualified'],
    'final-engine receipts bind every outer Plan/Engine/policy/WPR/schema/simulator/config identity, cover all six cells, and still require Gate Q verification');

  const mismatchedFinalArtifactMap = JSON.parse(finalEngineReceiptBytes.toString('utf8'));
  mismatchedFinalArtifactMap.evidence.payload.finalArtifactHashes.policy = 'f'.repeat(64);
  mismatchedFinalArtifactMap.evidence.payloadSha256 =
    canonicalSha256(mismatchedFinalArtifactMap.evidence.payload);
  const mismatchedFinalArtifactMapBytes = Buffer.from(JSON.stringify(mismatchedFinalArtifactMap));
  fs.writeFileSync(finalEngineReceiptPath, mismatchedFinalArtifactMapBytes);
  finalEngineReceiptClaim.final_engine_qualified.receiptSha256 =
    createHash('sha256').update(mismatchedFinalArtifactMapBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(finalEngineReceiptClaim, receiptRoot),
    ['completionClaimReceiptContractInvalid:final_engine_qualified'],
    'a re-signed final artifact map cannot replace the exact policy identity in the outer claim');

  const missingFinalEngineIdentity = structuredClone(finalEngineReceiptClaim);
  delete missingFinalEngineIdentity.final_engine_qualified.artifactHashes.classRosterContract;
  missingFinalEngineIdentity.final_engine_qualified.receiptPath =
    'receipts/final-engine-missing-class-roster-identity.json';
  const missingFinalEngineBytes = createCompletionReceiptBytes(
    'final_engine_qualified', missingFinalEngineIdentity.final_engine_qualified, receiptRoot
  );
  const missingFinalEnginePath = path.join(receiptRoot, missingFinalEngineIdentity.final_engine_qualified.receiptPath);
  fs.writeFileSync(missingFinalEnginePath, missingFinalEngineBytes);
  missingFinalEngineIdentity.final_engine_qualified.receiptSha256 =
    createHash('sha256').update(missingFinalEngineBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(missingFinalEngineIdentity, receiptRoot),
    ['completionClaimReceiptContractInvalid:final_engine_qualified'],
    'final-engine PASS receipts must require the complete fixed Plan/Engine plus ten-identity artifact set even when the same identity is omitted from both the outer claim and re-signed final manifest');

  const finalManifestArtifact = validFinalEngineReceipt.evidence.evidenceArtifacts.find(
    artifact => artifact.kind === 'final_artifact_manifest'
  );
  const finalManifestPath = path.join(receiptRoot, finalManifestArtifact.path);
  const originalFinalManifestBytes = fs.readFileSync(finalManifestPath);
  try {
    const mismatchedManifest = JSON.parse(originalFinalManifestBytes.toString('utf8'));
    mismatchedManifest.artifactHashes.wpr = 'e'.repeat(64);
    const mismatchedManifestBytes = Buffer.from(JSON.stringify(mismatchedManifest));
    fs.writeFileSync(finalManifestPath, mismatchedManifestBytes);
    const mismatchedManifestReceipt = structuredClone(validFinalEngineReceipt);
    const newManifestSha256 = createHash('sha256').update(mismatchedManifestBytes).digest('hex');
    const manifestReference = mismatchedManifestReceipt.evidence.evidenceArtifacts.find(
      artifact => artifact.kind === 'final_artifact_manifest'
    );
    manifestReference.sha256 = newManifestSha256;
    mismatchedManifestReceipt.evidence.payload.evidenceArtifactHashes.final_artifact_manifest =
      newManifestSha256;
    mismatchedManifestReceipt.evidence.payload.finalArtifactManifestSha256 = newManifestSha256;
    mismatchedManifestReceipt.evidence.payloadSha256 =
      canonicalSha256(mismatchedManifestReceipt.evidence.payload);
    const mismatchedManifestReceiptBytes = Buffer.from(JSON.stringify(mismatchedManifestReceipt));
    fs.writeFileSync(finalEngineReceiptPath, mismatchedManifestReceiptBytes);
    finalEngineReceiptClaim.final_engine_qualified.receiptSha256 =
      createHash('sha256').update(mismatchedManifestReceiptBytes).digest('hex');
    assert.deepEqual(verifyCompletionClaimReceipts(finalEngineReceiptClaim, receiptRoot),
      ['completionClaimReceiptFinalArtifactManifestMismatch:final_engine_qualified'],
      'a byte-valid, re-signed final artifact manifest must declare the exact payload finalArtifactHashes map');
  } finally {
    fs.writeFileSync(finalManifestPath, originalFinalManifestBytes);
  }

  const substitutedFinalEngine = JSON.parse(finalEngineReceiptBytes.toString('utf8'));
  for (const row of substitutedFinalEngine.evidence.payload.populationResults) {
    if (row.populationId === 'engine_vs_defense_ai') {
      row.populationId = 'engine_plus_game_managed_teammates_vs_defense_ai';
    }
  }
  substitutedFinalEngine.evidence.payloadSha256 =
    canonicalSha256(substitutedFinalEngine.evidence.payload);
  const substitutedFinalEngineBytes = Buffer.from(JSON.stringify(substitutedFinalEngine));
  fs.writeFileSync(finalEngineReceiptPath, substitutedFinalEngineBytes);
  finalEngineReceiptClaim.final_engine_qualified.receiptSha256 =
    createHash('sha256').update(substitutedFinalEngineBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(finalEngineReceiptClaim, receiptRoot),
    ['completionClaimReceiptContractInvalid:final_engine_qualified'],
    'final-engine receipts cannot substitute a non-canonical population identity');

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

  const mismatchedPayloadArtifact = structuredClone(validReceipt);
  mismatchedPayloadArtifact.evidence.payload.dataSplitManifestSha256 = 'e'.repeat(64);
  mismatchedPayloadArtifact.evidence.payloadSha256 =
    canonicalSha256(mismatchedPayloadArtifact.evidence.payload);
  writeAndVerifyReceipt(mismatchedPayloadArtifact);

  const wrongEvidenceDigest = structuredClone(validReceipt);
  wrongEvidenceDigest.evidence.payload = { fixtureEvidenceId: 'substituted-after-signing' };
  writeAndVerifyReceipt(wrongEvidenceDigest);

  // Each optional optimizer/scheduler state must be file-backed or explicitly not applicable.
  const trainingStateCases = [
    {
      artifactKind: 'optimizer_state',
      hashField: 'optimizerStateSha256',
      reasonField: 'optimizerStateNotApplicableReason',
      reason: 'The selected optimizer does not persist a separate optimizer-state artifact'
    },
    {
      artifactKind: 'scheduler_state',
      hashField: 'schedulerStateSha256',
      reasonField: 'schedulerStateNotApplicableReason',
      reason: 'The selected scheduler does not persist a separate scheduler-state artifact'
    }
  ];
  function omitTrainingStateWithReason(receipt, state) {
    const candidate = structuredClone(receipt);
    const artifactIndex = candidate.evidence.evidenceArtifacts
      .findIndex(artifact => artifact.kind === state.artifactKind);
    assert.notEqual(artifactIndex, -1, state.artifactKind + ' fixture must begin with a file-backed state');
    candidate.evidence.evidenceArtifacts.splice(artifactIndex, 1);
    delete candidate.evidence.payload.evidenceArtifactHashes[state.artifactKind];
    delete candidate.evidence.payload[state.hashField];
    candidate.evidence.payload[state.reasonField] = state.reason;
    candidate.evidence.payloadSha256 = canonicalSha256(candidate.evidence.payload);
    return candidate;
  }
  for (const state of trainingStateCases) {
    const notApplicable = omitTrainingStateWithReason(validReceipt, state);
    assert.equal(validateClaimEvidencePayload(
      'training_complete',
      notApplicable.evidence.payload,
      notApplicable.evidence.evidenceArtifacts
    ), true, state.artifactKind + ' may be omitted only with a non-empty reason');
    writeAndVerifyReceipt(notApplicable,
      'completionClaimGateVerifierUnavailable:training_complete');

    const missingDisclosure = structuredClone(notApplicable);
    delete missingDisclosure.evidence.payload[state.reasonField];
    missingDisclosure.evidence.payloadSha256 =
      canonicalSha256(missingDisclosure.evidence.payload);
    writeAndVerifyReceipt(missingDisclosure);

    const emptyDisclosure = structuredClone(notApplicable);
    emptyDisclosure.evidence.payload[state.reasonField] = '  ';
    emptyDisclosure.evidence.payloadSha256 =
      canonicalSha256(emptyDisclosure.evidence.payload);
    writeAndVerifyReceipt(emptyDisclosure);

    const contradictoryDisclosure = structuredClone(validReceipt);
    contradictoryDisclosure.evidence.payload[state.reasonField] = state.reason;
    contradictoryDisclosure.evidence.payloadSha256 =
      canonicalSha256(contradictoryDisclosure.evidence.payload);
    writeAndVerifyReceipt(contradictoryDisclosure);

    const hashWithoutArtifact = structuredClone(validReceipt);
    hashWithoutArtifact.evidence.evidenceArtifacts =
      hashWithoutArtifact.evidence.evidenceArtifacts
        .filter(artifact => artifact.kind !== state.artifactKind);
    hashWithoutArtifact.evidence.payloadSha256 =
      canonicalSha256(hashWithoutArtifact.evidence.payload);
    writeAndVerifyReceipt(hashWithoutArtifact);

    const artifactWithoutPayloadHash = structuredClone(validReceipt);
    delete artifactWithoutPayloadHash.evidence.payload[state.hashField];
    artifactWithoutPayloadHash.evidence.payloadSha256 =
      canonicalSha256(artifactWithoutPayloadHash.evidence.payload);
    writeAndVerifyReceipt(artifactWithoutPayloadHash);
  }

  const bothStatesNotApplicable = trainingStateCases.reduce(
    (candidate, state) => omitTrainingStateWithReason(candidate, state),
    validReceipt
  );
  assert.equal(validateClaimEvidencePayload(
    'training_complete',
    bothStatesNotApplicable.evidence.payload,
    bothStatesNotApplicable.evidence.evidenceArtifacts
  ), true, 'both optional states may be omitted only with independent reasons');
  writeAndVerifyReceipt(bothStatesNotApplicable,
    'completionClaimGateVerifierUnavailable:training_complete');

  const invalidCompletionTimestamp = structuredClone(validReceipt);
  invalidCompletionTimestamp.evidence.payload.completedAt = 'yesterday';
  invalidCompletionTimestamp.evidence.payloadSha256 =
    canonicalSha256(invalidCompletionTimestamp.evidence.payload);
  writeAndVerifyReceipt(invalidCompletionTimestamp);

  const nonCanonicalCompletionTimestamp = structuredClone(validReceipt);
  nonCanonicalCompletionTimestamp.evidence.payload.completedAt = '2026-12-06T07:00:00-05:00';
  nonCanonicalCompletionTimestamp.evidence.payloadSha256 =
    canonicalSha256(nonCanonicalCompletionTimestamp.evidence.payload);
  writeAndVerifyReceipt(nonCanonicalCompletionTimestamp);

  const wrongStatus = structuredClone(validReceipt);
  wrongStatus.status = 'FAILED';
  writeAndVerifyReceipt(wrongStatus);

  const incompleteClaimPayload = structuredClone(validReceipt);
  incompleteClaimPayload.evidence.payload = { fixtureEvidenceId: 'generic-payload-is-not-claim-evidence' };
  incompleteClaimPayload.evidence.payloadSha256 = canonicalSha256(incompleteClaimPayload.evidence.payload);
  writeAndVerifyReceipt(incompleteClaimPayload);

  const missingEvidenceFile = structuredClone(validReceipt);
  missingEvidenceFile.evidence.evidenceArtifacts[0].path = 'evidence/training_complete/not-present.json';
  writeAndVerifyReceipt(missingEvidenceFile, 'completionClaimReceiptEvidenceMissing:training_complete');

  const wrongEvidenceArtifactDigest = structuredClone(validReceipt);
  const wrongArtifact = wrongEvidenceArtifactDigest.evidence.evidenceArtifacts[0];
  wrongArtifact.sha256 = 'f'.repeat(64);
  wrongEvidenceArtifactDigest.evidence.payload.evidenceArtifactHashes[wrongArtifact.kind] = wrongArtifact.sha256;
  wrongEvidenceArtifactDigest.evidence.payload.dataSplitManifestSha256 = wrongArtifact.sha256;
  wrongEvidenceArtifactDigest.evidence.payloadSha256 =
    canonicalSha256(wrongEvidenceArtifactDigest.evidence.payload);
  writeAndVerifyReceipt(wrongEvidenceArtifactDigest,
    'completionClaimReceiptEvidenceDigestMismatch:training_complete');

  const tamperedEvidencePath = validReceipt.evidence.evidenceArtifacts[0].path;
  const tamperedEvidenceAbsolutePath = path.join(receiptRoot, tamperedEvidencePath);
  const originalEvidenceBytes = fs.readFileSync(tamperedEvidenceAbsolutePath);
  try {
    fs.writeFileSync(tamperedEvidenceAbsolutePath, Buffer.from('changed evidence bytes\\n'));
    writeAndVerifyReceipt(validReceipt,
      'completionClaimReceiptEvidenceDigestMismatch:training_complete');
  } finally {
    fs.writeFileSync(tamperedEvidenceAbsolutePath, originalEvidenceBytes);
  }

  const outsideEvidenceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-outside-evidence-'));
  const outsideEvidenceLink = path.join(receiptRoot, 'evidence/training_complete/outside.json');
  try {
    const outsideEvidenceFile = path.join(outsideEvidenceRoot, 'outside.json');
    const outsideEvidenceBytes = Buffer.from('outside evidence bytes\\n');
    fs.writeFileSync(outsideEvidenceFile, outsideEvidenceBytes);
    fs.symlinkSync(outsideEvidenceFile, outsideEvidenceLink);
    const symlinkedEvidenceReceipt = structuredClone(validReceipt);
    symlinkedEvidenceReceipt.evidence.evidenceArtifacts[0].path =
      'evidence/training_complete/outside.json';
    symlinkedEvidenceReceipt.evidence.evidenceArtifacts[0].sha256 =
      createHash('sha256').update(outsideEvidenceBytes).digest('hex');
    symlinkedEvidenceReceipt.evidence.payload.evidenceArtifactHashes[
      symlinkedEvidenceReceipt.evidence.evidenceArtifacts[0].kind
    ] = symlinkedEvidenceReceipt.evidence.evidenceArtifacts[0].sha256;
    symlinkedEvidenceReceipt.evidence.payload.dataSplitManifestSha256 =
      symlinkedEvidenceReceipt.evidence.evidenceArtifacts[0].sha256;
    symlinkedEvidenceReceipt.evidence.payloadSha256 =
      canonicalSha256(symlinkedEvidenceReceipt.evidence.payload);
    writeAndVerifyReceipt(symlinkedEvidenceReceipt,
      'completionClaimReceiptEvidencePathInvalid:training_complete');
  } finally {
    fs.rmSync(outsideEvidenceRoot, { recursive: true, force: true });
    fs.rmSync(outsideEvidenceLink, { force: true });
  }

  const traversalEvidenceReceipt = structuredClone(validReceipt);
  traversalEvidenceReceipt.evidence.evidenceArtifacts[0].path = '../../outside.json';
  writeAndVerifyReceipt(traversalEvidenceReceipt);

  let incompleteReceiptBytes;
  let incompleteReceipt;
  let failedDiagnosticPath;
  let failedDiagnosticBytes;
  for (const status of ['BLOCKED','DEFERRED','NOT_RUN','INCOMPLETE','FAILED']) {
    const statusClaim = structuredClone(release.completionClaims);
    statusClaim.training_complete.status = status;
    statusClaim.training_complete.receiptPath = `receipts/training-${status.toLowerCase()}.json`;
    const statusBytes = createStatusCompletionReceiptBytes(
      'training_complete',
      statusClaim.training_complete,
      receiptRoot,
      status === 'FAILED'
    );
    const statusPath = path.join(receiptRoot, statusClaim.training_complete.receiptPath);
    fs.writeFileSync(statusPath, statusBytes);
    statusClaim.training_complete.receiptSha256 = createHash('sha256').update(statusBytes).digest('hex');

    assert.deepEqual(validateCompletionClaims(statusClaim, {
      planSha256: actualPlanSha256,
      engineSha256: engineManifest.engine.sha256
    }), [], status + ' diagnostic receipt retains exact claim/Plan/Engine identities');
    assert.deepEqual(verifyCompletionClaimReceipts(statusClaim, receiptRoot), [],
      status + ' diagnostics remain valid without fabricated qualification evidence');

    if (status === 'INCOMPLETE') {
      incompleteReceiptBytes = statusBytes;
      incompleteReceipt = JSON.parse(statusBytes.toString('utf8'));
    }
    if (status === 'FAILED') {
      const failedReceipt = JSON.parse(statusBytes.toString('utf8'));
      failedDiagnosticPath = path.join(receiptRoot, failedReceipt.evidence.evidenceArtifacts[0].path);
      failedDiagnosticBytes = fs.readFileSync(failedDiagnosticPath);
      fs.writeFileSync(failedDiagnosticPath, Buffer.from('tampered diagnostic bytes\\n'));
      assert.deepEqual(verifyCompletionClaimReceipts(statusClaim, receiptRoot),
        ['completionClaimReceiptEvidenceDigestMismatch:training_complete'],
        'non-PASS diagnostic files are still verified against their actual bytes');
      fs.writeFileSync(failedDiagnosticPath, failedDiagnosticBytes);
    }
  }

  // Re-labeling the exact INCOMPLETE diagnostic payload as PASS cannot bypass
  // the stricter claim-specific qualification contract.
  const promotedPassClaim = structuredClone(release.completionClaims);
  promotedPassClaim.training_complete.value = true;
  promotedPassClaim.training_complete.status = 'PASS';
  promotedPassClaim.training_complete.receiptPath = 'receipts/training-incomplete-promoted-to-pass.json';
  const promotedPassReceipt = structuredClone(incompleteReceipt);
  promotedPassReceipt.value = true;
  promotedPassReceipt.status = 'PASS';
  promotedPassReceipt.evidence.schema = 'veyra.plan06.completion_evidence.training_complete.v1';
  const promotedPassBytes = Buffer.from(JSON.stringify(promotedPassReceipt));
  fs.writeFileSync(path.join(receiptRoot, promotedPassClaim.training_complete.receiptPath), promotedPassBytes);
  promotedPassClaim.training_complete.receiptSha256 =
    createHash('sha256').update(promotedPassBytes).digest('hex');
  assert.deepEqual(validateCompletionClaims(promotedPassClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'the promoted claim envelope is syntactically well-formed');
  assert.deepEqual(verifyCompletionClaimReceipts(promotedPassClaim, receiptRoot),
    ['completionClaimReceiptContractInvalid:training_complete'],
    'the exact same incomplete payload is rejected when presented as PASS');

  const externalReceiptClaim = structuredClone(release.completionClaims);
  externalReceiptClaim.external_near_sota_qualified.value = true;
  externalReceiptClaim.external_near_sota_qualified.status = 'PASS';
  externalReceiptClaim.external_near_sota_qualified.receiptPath = 'receipts/external-near-sota.json';
  const externalReceiptPath = path.join(receiptRoot, externalReceiptClaim.external_near_sota_qualified.receiptPath);
  const externalReceiptBytes = createCompletionReceiptBytes(
    'external_near_sota_qualified',
    externalReceiptClaim.external_near_sota_qualified,
    receiptRoot
  );
  fs.writeFileSync(externalReceiptPath, externalReceiptBytes);
  externalReceiptClaim.external_near_sota_qualified.receiptSha256 =
    createHash('sha256').update(externalReceiptBytes).digest('hex');
  assert.deepEqual(validateCompletionClaims(externalReceiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'Gate X may retain its own independent, fully receipted claim');
  assert.deepEqual(verifyCompletionClaimReceipts(externalReceiptClaim, receiptRoot),
    ['completionClaimGateVerifierUnavailable:external_near_sota_qualified'],
    'five comparator evidence rows are structurally valid but cannot pass without the owning Gate X verifier');

  const insufficientExternalReceipt = JSON.parse(externalReceiptBytes.toString('utf8'));
  insufficientExternalReceipt.evidence.payload.comparators =
    insufficientExternalReceipt.evidence.payload.comparators.slice(0, 4);
  insufficientExternalReceipt.evidence.payloadSha256 =
    canonicalSha256(insufficientExternalReceipt.evidence.payload);
  const insufficientExternalBytes = Buffer.from(JSON.stringify(insufficientExternalReceipt));
  fs.writeFileSync(externalReceiptPath, insufficientExternalBytes);
  externalReceiptClaim.external_near_sota_qualified.receiptSha256 =
    createHash('sha256').update(insufficientExternalBytes).digest('hex');
  assert.deepEqual(verifyCompletionClaimReceipts(externalReceiptClaim, receiptRoot),
    ['completionClaimReceiptContractInvalid:external_near_sota_qualified'],
    'four external comparators cannot satisfy the near-SOTA receipt contract');



  const unpairedReceipt = structuredClone(release.completionClaims);
  unpairedReceipt.training_complete.receiptSha256 = null;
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
  fs.mkdirSync(path.join(fixtureRoot, 'receipts/status'), { recursive: true });
  for (const name of completionClaims) {
    const claim = claims[name];
    const receiptPath = `receipts/status/${name}.json`;
    const bytes = createStatusCompletionReceiptBytes(name, claim, fixtureRoot);
    fs.writeFileSync(path.join(fixtureRoot, receiptPath), bytes);
    Object.assign(claim, {
      receiptPath,
      receiptSha256: createHash('sha256').update(bytes).digest('hex')
    });
  }
  const requiredPassingClaims = [
    'policy_qualified',
    'synthetic_strength_qualified',
    'wpr_qualified',
    'final_engine_qualified',
    'production_ready',
    'source_verified',
    'strategic_move_elo_qualified',
    'production_activated'
  ];
  fs.mkdirSync(path.join(fixtureRoot, 'receipts'), { recursive: true });
  for (const name of requiredPassingClaims) {
    Object.assign(claims[name], { value: true, status: 'PASS' });
    const receiptPath = `receipts/${name}.json`;
    const receiptBytes = createCompletionReceiptBytes(name, claims[name], fixtureRoot, {
      fixtureEvidenceId: name + '-release-guard-fixture',
      independentlyVerified: true
    });
    fs.writeFileSync(path.join(fixtureRoot, receiptPath), receiptBytes);
    Object.assign(claims[name], {
      receiptPath,
      receiptSha256: createHash('sha256').update(receiptBytes).digest('hex')
    });
  }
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

// File-backed envelope fixtures still cannot clear the release guard without
// independently executed owning gate-result verifiers.
runReleaseGuardFixture(null, 2, 'completionClaimGateVerifierUnavailable:policy_qualified');

// A downstream gate flag cannot bypass its upstream gate and independently receipted claim.
function markClaimNotPassed(fixture, claimName) {
  const claim = fixture.manifest.completionClaims[claimName];
  Object.assign(claim, { value: false, status: 'NOT_RUN' });
  const receiptPath = `receipts/status/${claimName}.json`;
  const bytes = createStatusCompletionReceiptBytes(claimName, claim, fixture.rootDir);
  fs.writeFileSync(path.join(fixture.rootDir, receiptPath), bytes);
  Object.assign(claim, {
    receiptPath,
    receiptSha256: createHash('sha256').update(bytes).digest('hex')
  });
}
for (const prerequisite of [
  'policy_qualified',
  'synthetic_strength_qualified',
  'wpr_qualified',
  'final_engine_qualified'
]) {
  runReleaseGuardFixture(f => markClaimNotPassed(f, prerequisite), 2,
    'gateDependencyMissing:gateQ:' + prerequisite);
}

// §9 training_complete remains independent; it is not an extra Gate Q prerequisite.
runReleaseGuardFixture(f => markClaimNotPassed(f, 'training_complete'), 2,
  'completionClaimGateVerifierUnavailable:policy_qualified');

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
}

// Gate P is downstream of Q and requires its own receipt.
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateQ = false;
}, 2, 'gateDependencyMissing:gateP:gateQ');
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'production_ready');
}, 2, 'gateDependencyMissing:gateP:production_ready');

// Gate D is intentionally two-stage: admission/replay after P, then B Stage 2,
// then D closeout. The Stage 2 claim itself cannot pass before D admission.
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateP = false;
}, 2, 'gateDependencyMissing:gateDAdmission:gateP');
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'source_verified');
}, 2, 'gateDependencyMissing:gateDAdmission:source_verified');
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateDAdmission = false;
}, 2, 'claimDependencyMissing:strategic_move_elo_qualified:gateDAdmission');
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateDAdmission = false;
  markClaimNotPassed(f, 'strategic_move_elo_qualified');
}, 2, 'gateDependencyMissing:gateD:gateDAdmission');
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'strategic_move_elo_qualified');
}, 2, 'gateDependencyMissing:gateD:strategic_move_elo_qualified');

// Gate E cannot skip D closeout or its own explicit activation receipt.
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateD = false;
}, 2, 'gateDependencyMissing:gateE:gateD');
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'production_activated');
}, 2, 'gateDependencyMissing:gateE:production_activated');

// External near-SOTA is Gate X: it is never an internal activation prerequisite.
{
  const internalClaims = {
    training_complete: { value: false, status: 'NOT_RUN' },
    policy_qualified: { value: true, status: 'PASS' },
    synthetic_strength_qualified: { value: true, status: 'PASS' },
    wpr_qualified: { value: true, status: 'PASS' },
    final_engine_qualified: { value: true, status: 'PASS' },
    production_ready: { value: true, status: 'PASS' },
    source_verified: { value: true, status: 'PASS' },
    strategic_move_elo_qualified: { value: true, status: 'PASS' },
    production_activated: { value: true, status: 'PASS' },
    external_near_sota_qualified: { value: false, status: 'NOT_RUN' }
  };
  const internalGates = {
    gateQ: true, gateP: true, gateDAdmission: true, gateD: true, gateE: true
  };
  assert.deepEqual(collectGateDependencyBlockers(internalGates, internalClaims), [],
    'an unavailable optional Gate X claim must not block internal dependencies');
}
