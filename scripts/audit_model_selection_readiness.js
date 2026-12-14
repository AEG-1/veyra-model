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

function auditSources({ trainingRunner, learningModule, candidateWprModule }) {
  const cell = section(trainingRunner, 'function runPreparedCell(api, cell, options) {', 'function parseArgs(argv) {', 'Stage 1 cell runner');
  const run = section(trainingRunner, 'async function runTrainingRun(', 'function LearningDigest(', 'Stage 1 runner');
  const lock = section(trainingRunner, 'function createTrainingRunLock(', 'async function validateTrainingRunLock(', 'Stage D Gate 0 lock');
  const prepare = section(trainingRunner, 'async function prepareTrainingRunInputs(', 'function prepareTrainingRunInputsForIntegrationTest(', 'production Stage 1 input preparation');
  const candidateCoverageGateBeforeRootPreparation =
    sourceMarkersAppearInOrder(run, [
      'validateTrainingRunLock(',
      'validateCandidateCoverageReceiptR489(',
      'prepareTrainingRunInputsInternal(api, candidateCoverage)'
    ]) &&
    sourceMarkersAppearInOrder(prepare, [
      'validateTrainingRunLock(',
      'validateCandidateCoverageReceiptR489(',
      'prepareTrainingRunInputsInternal(api, candidateCoverage)'
    ]);
  if (!candidateCoverageGateBeforeRootPreparation) {
    fail('both production Stage 1 entry paths must verify #488 and #489 before root preparation',
      'R494_AUDIT_CANDIDATE_COVERAGE_ENTRY_GATE_MISSING');
  }
  const action = section(learningModule, 'function trainActionValueModel(', 'function validateActionValueModel(', 'R369 action trainer');
  const wpr = section(learningModule, 'function trainWpr(', 'function predictWpr(', 'R369 WPR trainer');
  for (const [source, marker, label] of [
    [run, 'validateTrainingRunLock(', 'Gate 0 lock'],
    [run, 'prepareTrainingRunInputsInternal(api, candidateCoverage)', 'training-only root preparation'],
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
      'validateCandidateCoverageReceiptR489(',
      'prepareTrainingRunInputsInternal(api, candidateCoverage)'
    ])
    && sourceMarkersAppearInOrder(prepare, [
      'validateTrainingRunLock(',
      'validateLockedCandidateWprBudget(trainingLock)',
      'validateCandidateCoverageReceiptR489(',
      'prepareTrainingRunInputsInternal(api, candidateCoverage)'
    ]);
  const candidateWprBudgetSection = section(
    lock, 'candidateWpr: {', '},\\n      actionValue:', 'R274 Gate 0 candidate-WPR budget'
  );
  const candidateWprBudgetFrozen = [
    'maxPairs: 12',
    'maxPlies: 160',
    'maxMatches: 24',
    'maxRolloutRowsPerPolicy: 3840',
    'maxRolloutRowsTotal: 7680',
    'maxWprFits: 1',
    "wprTrainerOptionsRef: 'wprFit'"
  ].every(marker => candidateWprBudgetSection.includes(marker));
  const actionFits = count(cell, 'Learning.trainActionValueModel({');
  const wprFits = count(cell, 'Learning.trainWpr({');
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
    actionValueFitCallsPerCell: actionFits,
    wprFitCallSitesInsidePolicyLoop: wprFits,
    actionModelPromotedToPolicyInStage1CellRunner: actionPromotion,
    candidatePolicyWprPairImplemented: candidateWprCompositionImplemented,
    candidateWprBudgetAccessBound,
    candidateWprBudgetNormalizedForExecution: candidateBudgetGuard.includes('return trainingModules().CandidateWpr.validateCandidateWprBudget(')
      && candidateBudgetGuard.includes('budget, trainingLock?.r557?.trainingRootCount'),
    candidateWprBudgetPresentInGate0Lock: candidateWprBudgetFrozen,
    candidateWprBudgetPath: 'budgets.candidateWpr',
    candidateWprBudgetFormulaBound: candidateWprModule.includes('2 * budget.maxPairs * budget.maxPlies')
      && candidateWprModule.includes('2 * expectedRowsPerPolicy'),
    candidateWprTrainingOnlyMetricsBound: candidateWprModule.includes("status: 'NOT_RUN_TRAINING_ONLY'")
      && candidateWprModule.includes('no held-out evaluator was run on the same roots'),
    wprModelsBoundToBaselineRolloutIdentities: wprIdentityBound,
    trainerOptionsPersisted: review,
    blockers,
    nextRequiredChange: 'The per-cell R274 candidate-WPR budget is now source-bound in the draft Gate 0 identity, but the lock is not owner-frozen and the separate #489 receipt is still absent. The action-value model remains a known-subset diagnostic with one fit per cell; these remaining gates keep candidate coverage and model-selection readiness NOT_READY.'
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
    candidateWprModule: read('training/pipeline/engine_stage1_candidate_wpr.js')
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
