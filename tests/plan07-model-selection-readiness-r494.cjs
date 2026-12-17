'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const Audit = require('../scripts/audit_model_selection_readiness.js');
const report = Audit.auditRepository(path.resolve(__dirname, '..'));
assert.equal(report.schema, 'veyra.plan07.model_selection_readiness_audit.r494.v1');
assert.equal(report.disposition, 'NOT_READY');
assert.equal(report.evidenceType, 'repository_source_structure_only');
assert.equal(report.selectionPartitionRead, false);
assert.equal(report.selectionRootsGenerated, false);
assert.equal(report.trainingRunExecuted, false);
assert.equal(report.candidateGenerationExecuted, false);
assert.equal(report.candidateCoverageGateBeforeRootPreparation, true,
  'both production entry paths must resolve #488 plus the R509 disposition before root preparation');
assert.equal(report.candidateCoverageAbsentUsesKnownSubsetDiagnostic, true,
  'an absent R509 receipt permits only explicit known-subset diagnostic development');
assert.equal(report.candidateCoverageInvalidReceiptFailsClosed, true,
  'a present invalid or mixed R509 receipt must not be silently treated as absent');
assert.equal(report.actionValueFitCallsPerCell, 1);
assert.equal(report.wprFitCallSitesInsidePolicyLoop, 1);
assert.equal(report.actionModelPromotedToPolicyInStage1CellRunner, true);
assert.equal(report.candidatePolicyWprPairImplemented, true);
assert.equal(report.candidateWprBudgetAccessBound, true);
assert.equal(report.candidateWprBudgetNormalizedForExecution, true,
  'the runner must pass only the R274 validator normalized immutable budget projection to execution');
assert.equal(report.candidateWprBudgetPresentInTrainingLock, false,
  'the current automatically generated training preregistration has no additional candidate-vs-baseline tournament budget');
assert.equal(report.candidateWprBudgetPath, 'budgets.candidateWpr');
assert.equal(report.candidateWprBudgetFormulaBound, true);
assert.equal(report.candidateWprTrainingOnlyMetricsBound, true);
assert.equal(report.wprModelsBoundToBaselineRolloutIdentities, true);
assert.equal(report.wprSelectionSupportsR557V3Compatibility, true,
  'the v4 selector must preserve the unchanged v3 default, schemas and 12-root training floor');
assert.equal(report.wprSelectionSupportsR557V4DistinctSplit, true,
  'the v4 selector must bind its distinct 20/12/12/12 root allocation and keep selection/calibration/final-test partitions exact');
assert.equal(report.wprModelSelectionRunnerImplemented, true,
  'finite policy-matched WPR lambda selection is implemented without cross-policy ranking');
assert.equal(report.wprSelectionTrainingAttestationBound, true,
  'the pre-read plan must request the selection inventory only after verifying the exact protected-main training receipt attestation');
assert.equal(report.wprSelectionExecutionRevalidatesTrainingAttestation, true,
  'one-shot execution must revalidate the attested training receipt path before selection inventory issuance');
assert.equal(report.wprSelectionRootBundleUsesScopedInventory, true,
  'the R557.4 one-shot selector must pass the source-issued split capability into root generation while preserving the R557.3 row-array path');
assert.equal(report.wprSelectionPlanFrozenBeforeRootGeneration, true);
assert.equal(report.wprSelectionUsesPolicyMatchedRollouts, true);
assert.equal(report.wprSelectionRejectsStaleTrainingSource, true,
  'main-source drift after training must fail before one-shot reservation');
assert.equal(report.wprSelectionPreservesCalibrationAndFinalTestPartitions, true);
assert.deepEqual(report.trainerOptionsPersisted, {
  actionValueLambdaPersisted: true,
  wprTrainerOptionsPersisted: true
});
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { trainerOptions: { lambda: 1 } };', ['lambda']
), true, 'the action-value ridge lambda is explicitly bound inside the digest model core');
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { trainerOptions: { lambda: 1, epochs: 1200 } };', ['lambda']
), false, 'the one-field action-value trainer identity rejects undeclared options');
assert.equal(Audit.hasTrainerOptions('const modelCore = { epochs: 1200, learningRate: 0.05, lambda: 0.01 };', ['epochs', 'learningRate', 'lambda']), false,
  'matching names outside trainerOptions do not establish persisted settings');
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { trainerOptions: { epochs: 1200 } };',
  ['epochs', 'learningRate', 'lambda']
), false, 'persisting only one WPR option is not a complete trainer identity');
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { trainerOptions: { epochs: 1200, learningRate: 0.05 } };',
  ['epochs', 'learningRate', 'lambda']
), false, 'persisting two WPR options is not a complete trainer identity');
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { trainerOptions: { epochs: 1200, learningRate: 0.05, lambda: 0.01 } };',
  ['epochs', 'learningRate', 'lambda']
), true, 'all explicitly mapped WPR options are required together inside trainerOptions');
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { trainerOptions: { epochs, learningRate, lambda } };',
  ['epochs', 'learningRate', 'lambda']
), true, 'the audit recognizes exact JavaScript object shorthand inside trainerOptions');
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { trainerOptions: { epochs, learningRate } };',
  ['epochs', 'learningRate', 'lambda']
), false, 'an incomplete shorthand trainerOptions object remains blocked');
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { trainerOptions: { epochs, learningRate, lambda }, unrelated: { other: 1 } };',
  ['epochs', 'learningRate', 'lambda']
), true, 'unrelated nested model metadata does not change the scoped option binding');
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { unrelated: { lambda: 0.01 }, epochs, learningRate };',
  ['epochs', 'learningRate', 'lambda']
), false, 'unrelated nested keys and bare identifiers cannot satisfy trainerOptions audit');
assert.equal(Audit.hasTrainerOptions(
  'const modelCore = { trainerOptions: { epochs, epochs, learningRate, lambda } };',
  ['epochs', 'learningRate', 'lambda']
), false, 'duplicate trainerOptions keys are not accepted as a complete identity');
for (const blocker of [
  'ONE_ACTION_MODEL_FIT_PER_CELL',
  'ACTION_MODEL_IS_DIAGNOSTIC_SUBSET_ONLY',
  'CANDIDATE_WPR_ADDITIONAL_BUDGET_NOT_FROZEN'
]) assert.ok(report.blockers.includes(blocker), `expected blocker ${blocker}`);
assert.equal(report.blockers.includes('NO_ACTION_MODEL_DERIVED_POLICY_WPR_PAIR'), false);
assert.equal(report.blockers.includes('WPR_MODELS_ARE_POLICY_BOUND_NOT_INTERCHANGEABLE'), false);
assert.equal(report.blockers.includes('ACTION_TRAINER_OPTIONS_NOT_PERSISTED'), false,
  'the action-value trainer lambda blocker clears only when it is persisted inside trainerOptions');
assert.equal(report.blockers.includes('WPR_TRAINER_OPTIONS_NOT_PERSISTED'), false,
  'the WPR trainer-option persistence blocker is cleared by the digest-bound model core');
console.log('PASS Stage D #494 source-only readiness audit; selection partition untouched.');
