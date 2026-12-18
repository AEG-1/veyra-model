'use strict';

// Source-only Stage D #494 preflight. Does not load R557 manifests, generate
// roots, inspect selection IDs/hashes/outcomes, or execute any model pipeline.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');

function fail(message) {
  const error = new Error(message);
  error.code = 'R494_AUDIT_SOURCE_SHAPE_CHANGED';
  throw error;
}
function section(source, startMarker, endMarker, label) {
  const start = source.indexOf(startMarker);
  const end = start < 0 ? -1 : source.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end < 0) fail(`${label}: expected source boundary changed`);
  return source.slice(start, end);
}
function count(source, needle) { return source.split(needle).length - 1; }
function hasTrainerOptions(modelCore, optionNames) {
  const marker = 'trainerOptions:';
  const start = modelCore.indexOf(marker);
  if (start < 0) return false;
  const open = modelCore.indexOf('{', start + marker.length);
  if (open < 0) return false;
  let depth = 0;
  let close = -1;
  for (let index = open; index < modelCore.length; index += 1) {
    if (modelCore[index] === '{') depth += 1;
    else if (modelCore[index] === '}') {
      depth -= 1;
      if (depth === 0) {
        close = index;
        break;
      }
    }
  }
  if (close < 0) return false;
  const entries = modelCore.slice(open + 1, close)
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean);
  // A complete trainer identity is exactly the declared set of option keys,
  // each present once, inside the trainerOptions object. Top-level or
  // unrelated nested fields must not satisfy this source-only audit.
  if (entries.length !== optionNames.length) return false;
  return optionNames.every(field => entries.filter(entry =>
    new RegExp('^' + field + '(?:\\s*:|$)').test(entry)
  ).length === 1);
}
function sourceMarkersAppearInOrder(source, markers) {
  let lastIndex = -1;
  for (const marker of markers) {
    const index = source.indexOf(marker);
    if (index < 0 || index <= lastIndex) return false;
    lastIndex = index;
  }
  return true;
}

function auditSources({ trainingRunner, learningModule, candidateWprModule, modelSelectionRunner }) {
  const cell = section(trainingRunner, 'function runPreparedCell(api, cell, options) {', 'function parseArgs(argv) {', 'Stage 1 cell runner');
  const run = section(trainingRunner, 'async function runTrainingRun(', 'function LearningDigest(', 'Stage 1 runner');
  const lock = section(trainingRunner, 'function createTrainingRunLock(', 'async function validateTrainingRunLock(', 'Stage D preregistration lock');
  const legacyPrepare = section(trainingRunner, 'async function prepareTrainingRunInputs() {', '\n}\n\n/**', 'legacy public Stage 1 preparation API');
  const main = section(trainingRunner, 'async function main(', 'if (require.main === module)', 'Stage D CLI execution boundary');
  const legacyPreparationApiFailClosed = legacyPrepare.includes('STAGE_D_EXECUTION_EXPLICIT_REQUIRED')
    && legacyPrepare.includes('fail(')
    && !legacyPrepare.includes('prepareTrainingRunInputsInternal(');
  const coverageLoader = section(trainingRunner,
    'async function loadCandidateCoverageForDevelopment(', 'function buildTrainingOnlyRootBundle(',
    'R489 coverage disposition loader');
  const internalPreparation = section(trainingRunner,
    'function prepareTrainingRunInputsInternal(', 'function prepareTrainingRunInputsForIntegrationTest(',
    'Stage D input preparation guard');
  const coverageLoaderFailClosed = coverageLoader.includes('if (!fs.existsSync(receiptPath)) return null;')
    && coverageLoader.includes('return validateCandidateCoverageReceiptR489(api, receiptPath, verificationOptions);')
    && internalPreparation.includes('if (!allowKnownSubsetDiagnostic)')
    && internalPreparation.includes('else if (candidateCoverage != null)')
    && internalPreparation.includes('STAGE_D_CANDIDATE_COVERAGE_NOT_VALIDATED')
    && internalPreparation.includes('STAGE_D_CANDIDATE_COVERAGE_DIAGNOSTIC_MIXED_WITH_ACCEPTANCE');
  const candidateCoverageGateBeforeRootPreparation = coverageLoaderFailClosed
    && sourceMarkersAppearInOrder(run, [
      'validateTrainingRunLock(',
      'loadCandidateCoverageForDevelopment(',
      'prepareTrainingRunInputsInternal(api, candidateCoverage, {'
    ])
    && run.includes('allowKnownSubsetDiagnostic: !candidateCoverage')
    && legacyPreparationApiFailClosed
    && main.includes('options.executeTrainingCount === 1')
    && main.includes('runTrainingRun(require(BUNDLE_PATH), options, TRAINING_EXECUTION_CAPABILITY)');
  if (!candidateCoverageGateBeforeRootPreparation) {
    fail('both production Stage 1 entry paths must resolve #488 and #489 coverage disposition before root preparation; absent R509 is explicitly diagnostic-only and invalid R509 fails closed',
      'R494_AUDIT_CANDIDATE_COVERAGE_ENTRY_GATE_MISSING');
  }
  const action = section(learningModule, 'function trainActionValueModel(', 'function validateActionValueModel(', 'R369 action trainer');
  const wpr = section(learningModule, 'function trainWpr(', 'function predictWpr(', 'R369 WPR trainer');
  for (const [source, marker, label] of [
    [run, 'validateTrainingRunLock(', 'automatic Stage D preregistration'],
    [run, 'prepareTrainingRunInputsInternal(api, candidateCoverage, {', 'training-only root preparation'],
    [cell, 'policies: { A: cell.policies.policyA, B: cell.policies.policyB }', 'baseline matchup'],
    [cell, 'Object.entries(tournament.rolloutsByPolicy || {})', 'WPR policy loop'],
    [cell, "candidateSetMode: 'known_subset_diagnostic'", 'diagnostic action model'],
    [action, 'lambda=1', 'action trainer default'],
    [wpr, 'epochs=1200,learningRate=.05,lambda=.01', 'WPR trainer defaults']
  ]) if (!source.includes(marker)) fail(`${label}: expected contract changed`);

  const actionModelCore = section(action, 'const modelCore=', "return Object.freeze({kind:'engine_action_value'", 'action model core');
  const wprModelCore = section(wpr, 'const modelCore=', "return {kind:'engine_self_play_wpr'", 'WPR model core');
  const actionDiagnostic = cell.includes("candidateSetMode: 'known_subset_diagnostic'");
  const candidateWprCompositionImplemented = cell.includes('Stack.CandidateWpr.runCandidateWprResearch274(')
    && candidateWprModule.includes('R273.createTrainedPolicyRuntime({')
    && candidateWprModule.includes('candidateRuntimeArtifacts')
    && candidateWprModule.includes('rollouts: candidateRollouts')
    && candidateWprModule.includes('...wprTrainerOptions')
    && candidateWprModule.includes('wprByPolicy: { [candidateKey]: { model: wprModel } }');
  const actionPromotion = candidateWprCompositionImplemented;
  const wprIdentityBound = ['policyId: first.policyId', 'policyVersion: first.policyVersion', 'policyConfigSha256: first.policyConfigSha256'].every(x => cell.includes(x));
  const candidateBudgetGuard = section(trainingRunner,
    'function validateLockedCandidateWprBudget(', 'function candidateCoverageTargetSemantics(',
    'candidate WPR budget guard');
  const candidateWprBudgetAccessBound =
    candidateBudgetGuard.includes('trainingLock?.budgets?.candidateWpr ?? null')
    && candidateBudgetGuard.includes('return trainingModules().CandidateWpr.validateCandidateWprBudget(')
    && candidateBudgetGuard.includes('budget, trainingLock?.r557?.trainingRootCount')
    && run.includes('const candidateWprBudget = validateLockedCandidateWprBudget(trainingLock);')
    && run.includes('candidateWprBudget,')
    && run.includes('wprTrainerOptions: trainingLock.budgets.wprFit')
    && sourceMarkersAppearInOrder(run, [
      'validateTrainingRunLock(',
      'validateLockedCandidateWprBudget(trainingLock)',
      'loadCandidateCoverageForDevelopment(',
      'prepareTrainingRunInputsInternal(api, candidateCoverage, {'
    ])
    && sourceMarkersAppearInOrder(main, [
      'options.executeTrainingCount === 1',
      'runTrainingRun(require(BUNDLE_PATH), options, TRAINING_EXECUTION_CAPABILITY)'
    ])
    && legacyPreparationApiFailClosed;
  const candidateWprBudgetFrozen = lock.includes('candidateWpr:');
  const actionFits = count(cell, 'Learning.trainActionValueModel({');
  const wprFits = count(cell, 'Learning.trainWpr({');
  const selectionPlan = section(modelSelectionRunner,
    'function buildSelectionPlan(', 'function validateSelectionPlan(', 'R494 frozen selection plan');
  const selectionExecution = section(modelSelectionRunner,
    'function executeSelection(', 'function prepareAndWritePlan(', 'R494 one-shot selection execution');
  const selectionAttempt = section(modelSelectionRunner,
    'function reserveSelectionAttempt(', 'function validateAttemptMarker(', 'R494 one-shot attempt reservation');
  // R557 v3 remains the default/legacy 12-training-root protocol; v4 is
  // an explicitly selected, separately digested 20-training-root protocol.
  // Keep the source-only audit aligned with both branches of this versioned
  // guard instead of hard-coding only the original v3 literal.
  const wprSelectionSupportsR557V3Compatibility = modelSelectionRunner.includes(
    "const REQUESTED_PROTOCOL_VERSION = process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION || 'r557.3';"
  )
    && modelSelectionRunner.includes("!['r557.3', 'r557.4'].includes(REQUESTED_PROTOCOL_VERSION)")
    && modelSelectionRunner.includes('const IS_R557_V4 = ROOT_GENERATOR_VERSION === \'r557.4\';')
    && modelSelectionRunner.includes('const TRAINING_ROOT_COUNT = IS_R557_V4 ? 20 : 12;')
    && modelSelectionRunner.includes('training.length !== TRAINING_ROOT_COUNT');
  const wprSelectionSupportsR557V4DistinctSplit = wprSelectionSupportsR557V3Compatibility
    && modelSelectionRunner.includes('const MANIFEST_SEED_COUNT = IS_R557_V4 ? 56 : 48;')
    && modelSelectionRunner.includes('seeds.length !== MANIFEST_SEED_COUNT')
    && modelSelectionRunner.includes('selection.length !== 12')
    && modelSelectionRunner.includes('calibration.length !== 12')
    && modelSelectionRunner.includes('finalTest.length !== 12')
    && modelSelectionRunner.includes('selectionRunnerCommit: process.env.GITHUB_SHA || null');
  // R557.4 must route the source-issued selection inventory, not just its
  // visible seed rows, into root generation. The v3 path remains the legacy
  // row-array input; only v4 carries the unforgeable split capability through
  // the builder to both source-root and population-root generation.
  const wprSelectionRootBundleUsesScopedInventory =
    /buildModelSelectionRootBundle\(\s*IS_R557_V4\s*\?\s*selectionInventory\s*:\s*selectionSeeds\s*,\s*activeCells\s*,\s*runtime\s*\)/.test(selectionExecution)
    && modelSelectionRunner.includes(
      'function buildModelSelectionRootBundle(selectionInventoryOrSeeds, activeCells, Stack)'
    )
    && modelSelectionRunner.includes('const seedInventory = IS_R557_V4 ? selectionInventoryOrSeeds : null;')
    && /const selectionSeeds = IS_R557_V4\s*\?\s*seedInventory\?\.seeds\s*:\s*selectionInventoryOrSeeds;/.test(modelSelectionRunner)
    && (modelSelectionRunner.match(/\.\.\.\(IS_R557_V4 \? \{ seedInventory \} : \{\}\)/g) || []).length >= 2;

  // Selection inventory issuance is gated by a real GitHub artifact attestation
  // for the exact training receipt file. Keep the input path attached to both
  // pre-read plan construction and the one-shot execution revalidation; a
  // self-hashed receipt or detached in-memory JSON object is not sufficient.
  const wprSelectionTrainingAttestationBound =
    selectionPlan.includes('runtime.RootSource.authorizeR557V4ModelSelection(')
    && selectionPlan.includes('shortlist, trainingReceiptPath)')
    && selectionPlan.includes('getModelSelectionSeedInventory(ROOT_GENERATOR_VERSION, selectionAuthorization)');
  const wprSelectionExecutionRevalidatesTrainingAttestation =
    selectionExecution.includes('validateSelectionPlan(plan, training, lock, runtime, trainingReceiptPath)')
    && selectionExecution.includes('runtime.RootSource.authorizeR557V4ModelSelection(')
    && selectionExecution.includes('shortlist, trainingReceiptPath)')
    && selectionExecution.includes('getModelSelectionSeedInventory(ROOT_GENERATOR_VERSION, selectionAuthorization)');

  const wprModelSelectionRunnerImplemented = [
    wprSelectionTrainingAttestationBound,
    wprSelectionExecutionRevalidatesTrainingAttestation,
    modelSelectionRunner.includes("const CANDIDATE_LAMBDAS = Object.freeze([0.003, 0.01, 0.03]);"),
    modelSelectionRunner.includes('function buildCandidateShortlist('),
    modelSelectionRunner.includes('R494_MODEL_SELECTION_BASELINE_RETRAIN_MISMATCH'),
    modelSelectionRunner.includes('function validateSelectionSeedInventory('),
    modelSelectionRunner.includes('function validateCurrentMainSourceAgainstTrainingLock('),
    selectionPlan.includes('validateCurrentMainSourceAgainstTrainingLock(lock)'),
    wprSelectionSupportsR557V3Compatibility,
    wprSelectionSupportsR557V4DistinctSplit,
    modelSelectionRunner.includes("splitPartitionScope: 'model_selection'"),
    selectionPlan.includes("status: 'frozen_pre_read'"),
    selectionPlan.includes('noCrossPolicyRanking: true'),
    selectionPlan.includes('noCrossPopulationOrModeRanking: true'),
    selectionPlan.includes('modelSelection: true'),
    selectionPlan.includes('calibration: false'),
    selectionPlan.includes('finalTest: false'),
    modelSelectionRunner.includes("fs.openSync(resolved, 'wx'"),
    selectionAttempt.includes('writeJsonExclusive(markerPath, marker'),
    selectionExecution.includes('validateSelectionPlan(plan, training, lock, runtime, trainingReceiptPath)'),
    selectionExecution.includes('validateAttemptMarker(marker, frozenPlan, runtime)'),
    wprSelectionRootBundleUsesScopedInventory,
    selectionExecution.includes('tournament.rolloutsByPolicy[group.descriptor.policyKey]'),
    modelSelectionRunner.includes('Stack.Learning.evaluateWpr({'),
    modelSelectionRunner.includes('MINIMUM_DECISIVE_ROOT_CLUSTERS_NOT_MET'),
    selectionExecution.includes("'NOT_RUN_NO_TRAINED_WPR_MODELS'"),
    selectionExecution.includes('trainingPartitionReusedForScoring: false'),
    !selectionExecution.includes('bindWprModelToPopulation('),
    !selectionExecution.includes('fitWprPopulationCalibration(')
  ].every(Boolean);
  const review = {
    actionValueLambdaPersisted: hasTrainerOptions(actionModelCore, ['lambda']),
    wprTrainerOptionsPersisted: hasTrainerOptions(wprModelCore, ['epochs', 'learningRate', 'lambda'])
  };
  const blockers = [
    ['ONE_ACTION_MODEL_FIT_PER_CELL', actionFits < 2],
    ['ACTION_MODEL_IS_DIAGNOSTIC_SUBSET_ONLY', actionDiagnostic],
    ['NO_ACTION_MODEL_DERIVED_POLICY_WPR_PAIR', !actionPromotion],
    ['CANDIDATE_WPR_ADDITIONAL_BUDGET_NOT_FROZEN',
      !candidateWprCompositionImplemented || !candidateWprBudgetAccessBound || !candidateWprBudgetFrozen],
    ['ACTION_TRAINER_OPTIONS_NOT_PERSISTED', !review.actionValueLambdaPersisted],
    ['WPR_TRAINER_OPTIONS_NOT_PERSISTED', !review.wprTrainerOptionsPersisted]
  ].filter(([, blocked]) => blocked).map(([code]) => code);
  return {
    schema: 'veyra.plan07.model_selection_readiness_audit.r494.v1',
    issueNumber: 494,
    evidenceType: 'repository_source_structure_only',
    disposition: blockers.length ? 'NOT_READY' : 'READY_FOR_CANDIDATE_MANIFEST_REVIEW',
    selectionPartitionRead: false,
    selectionRootsGenerated: false,
    trainingRunExecuted: false,
    candidateGenerationExecuted: false,
    candidateCoverageGateBeforeRootPreparation: true,
    legacyPreparationApiFailClosed,
    candidateCoverageAbsentUsesKnownSubsetDiagnostic: coverageLoader.includes('if (!fs.existsSync(receiptPath)) return null;')
      && run.includes('allowKnownSubsetDiagnostic: !candidateCoverage')
      && legacyPreparationApiFailClosed,
    candidateCoverageInvalidReceiptFailsClosed: coverageLoader.includes('return validateCandidateCoverageReceiptR489(api, receiptPath, verificationOptions);')
      && internalPreparation.includes('STAGE_D_CANDIDATE_COVERAGE_NOT_VALIDATED'),
    actionValueFitCallsPerCell: actionFits,
    wprFitCallSitesInsidePolicyLoop: wprFits,
    actionModelPromotedToPolicyInStage1CellRunner: actionPromotion,
    candidatePolicyWprPairImplemented: candidateWprCompositionImplemented,
    candidateWprBudgetAccessBound,
    candidateWprBudgetNormalizedForExecution: candidateBudgetGuard.includes('return trainingModules().CandidateWpr.validateCandidateWprBudget(')
      && candidateBudgetGuard.includes('budget, trainingLock?.r557?.trainingRootCount'),
    candidateWprBudgetPresentInTrainingLock: candidateWprBudgetFrozen,
    candidateWprBudgetPath: 'budgets.candidateWpr',
    candidateWprBudgetFormulaBound: candidateWprModule.includes('2 * budget.maxPairs * budget.maxPlies')
      && candidateWprModule.includes('2 * expectedRowsPerPolicy'),
    candidateWprTrainingOnlyMetricsBound: candidateWprModule.includes("status: 'NOT_RUN_TRAINING_ONLY'")
      && candidateWprModule.includes('no held-out evaluator was run on the same roots'),
    wprModelsBoundToBaselineRolloutIdentities: wprIdentityBound,
    wprModelSelectionRunnerImplemented,
    wprSelectionTrainingAttestationBound,
    wprSelectionExecutionRevalidatesTrainingAttestation,
    wprSelectionRootBundleUsesScopedInventory,
    wprSelectionSupportsR557V3Compatibility,
    wprSelectionSupportsR557V4DistinctSplit,
    wprSelectionPlanFrozenBeforeRootGeneration: selectionPlan.includes("status: 'frozen_pre_read'")
      && selectionExecution.indexOf('validateSelectionPlan(') < selectionExecution.indexOf('buildModelSelectionRootBundle('),
    wprSelectionUsesPolicyMatchedRollouts: selectionExecution.includes('tournament.rolloutsByPolicy[group.descriptor.policyKey]'),
    wprSelectionRejectsStaleTrainingSource: selectionPlan.includes('validateCurrentMainSourceAgainstTrainingLock(lock)'),
    wprSelectionPreservesCalibrationAndFinalTestPartitions: selectionPlan.includes('calibration: false')
      && selectionPlan.includes('finalTest: false')
      && selectionExecution.includes('calibrationPartitionAccessed: false')
      && selectionExecution.includes('finalTestPartitionAccessed: false'),
    trainerOptionsPersisted: review,
    blockers,
    nextRequiredChange: 'The diagnostic candidate/candidate-keyed WPR composition exists, but the separate candidateWpr tournament has no preregistered per-cell budget and must remain NOT_RUN. A versioned protocol amendment must freeze the exact pair/match/rollout ceilings before that tournament can execute. One-fit-per-cell, known-subset action coverage, no comparable shortlist and no accepted full-domain #489 receipt remain qualification blockers; these do not block mechanics discovery, WPR, Engine work or conditional simulation.'
  };
}
function auditRepository(repoRoot = ROOT) {
  const read = file => {
    const fullPath = path.join(repoRoot, file);
    if (!fs.existsSync(fullPath)) fail(`required source missing: ${file}`);
    return fs.readFileSync(fullPath, 'utf8');
  };
  return auditSources({
    trainingRunner: read('scripts/run_stage_d_training.js'),
    learningModule: read('training/pipeline/engine_selfplay_learning.js'),
    candidateWprModule: read('training/pipeline/engine_stage1_candidate_wpr.js'),
    modelSelectionRunner: read('scripts/run_stage_d_model_selection.js')
  });
}
function main() {
  const report = auditRepository();
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  return report.disposition === 'READY_FOR_CANDIDATE_MANIFEST_REVIEW' ? 0 : 3;
}
if (require.main === module) {
  try { process.exitCode = main(); }
  catch (error) {
    process.stderr.write(JSON.stringify({ code: error.code || 'R494_AUDIT_FAILED', message: error.message }) + '\n');
    process.exitCode = 1;
  }
}
module.exports = Object.freeze({ auditRepository, auditSources, hasTrainerOptions, main });
