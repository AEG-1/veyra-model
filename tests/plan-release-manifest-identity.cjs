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
        'engine_plus_game_managed_teammates_vs_defense_ai',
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
          'engine_plus_game_managed_teammates_vs_defense_ai',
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
        'engine_plus_game_managed_teammates_vs_defense_ai',
        'engine_vs_engine'
      ];
      Object.assign(payload, {
        annexAFinalEngineQualificationSha256: evidenceArtifactHashes.annex_a_final_engine_qualification_report,
        populationResultsSha256: evidenceArtifactHashes.annex_a_population_results,
        populationResults: populationIds.flatMap(populationId =>
          ['1v1','5v5'].map(mode => ({
            populationId, mode, resultSha256: h(populationId + ':' + mode)
          }))),
        finalArtifactHashes: { engine: h('final-engine'), package: h('final-package') }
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
  const evidenceArtifacts = evidenceKinds.map(kind => {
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
    return {
      kind,
      path: relativePath,
      sha256: createHash('sha256').update(bytes).digest('hex')
    };
  });
  const evidenceArtifactHashes = Object.fromEntries(
    evidenceArtifacts.map(artifact => [artifact.kind, artifact.sha256])
  );
  const payload = {
    ...createClaimEvidencePayload(name, evidenceArtifactHashes, claim),
    ...payloadOverrides,
    evidenceArtifactHashes
  };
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
  unpairedReceipt.training_complete.receiptPath = receiptPath;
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
  Object.assign(fixture.manifest.completionClaims[claimName], {
    value: false,
    status: 'NOT_RUN',
    receiptPath: null,
    receiptSha256: null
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
