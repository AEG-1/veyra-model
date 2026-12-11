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

function auditSources({ trainingRunner, learningModule }) {
  const cell = section(trainingRunner, 'function runPreparedCell(api, cell, options) {', 'function parseArgs(argv) {', 'Stage 1 cell runner');
  const run = section(trainingRunner, 'async function runTrainingRun(', 'function LearningDigest(', 'Stage 1 runner');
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
  const actionPromotion = /createActionValueSelector\(|createResearchCandidateRuntime\(|runEngineLearningPipeline\(/.test(cell);
  const wprIdentityBound = ['policyId: first.policyId', 'policyVersion: first.policyVersion', 'policyConfigSha256: first.policyConfigSha256'].every(x => cell.includes(x));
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
    ['WPR_MODELS_ARE_POLICY_BOUND_NOT_INTERCHANGEABLE', wprIdentityBound],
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
    wprModelsBoundToBaselineRolloutIdentities: wprIdentityBound,
    trainerOptionsPersisted: review,
    blockers,
    nextRequiredChange: 'Produce at least two comparable same-cell R369 candidate-policy bundles on authorized training roots, each using a complete legal-action catalog and an exact policy-bound WPR artifact; persist the remaining action-value regularization setting, providers and evaluator identities before freezing the shortlist.'
  };
}
function auditRepository(repoRoot = ROOT) {
  const read = file => {
    const fullPath = path.join(repoRoot, file);
    if (!fs.existsSync(fullPath)) fail(`required source missing: ${file}`);
    return fs.readFileSync(fullPath, 'utf8');
  };
  return auditSources({
    trainingRunner: read('scripts/plan07_stage_d_training_run.js'),
    learningModule: read('training/pipeline/engine_selfplay_learning.js')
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
