'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const apiPath = path.join(ROOT, 'dist', 'veyra-headless-runtime-r508.cjs');
const lockPath = path.join(ROOT, 'data', 'plan07_stage_d_training_run_lock_r557_v2.json');
assert.ok(fs.existsSync(apiPath), 'build:verify must produce the maintained headless runtime');

const api = require(apiPath);
const Runner = require('../scripts/plan07_stage_d_training_run.js');
const lock = Runner.createTrainingRunLock(api);
if (!fs.existsSync(lockPath)) {
  assert.throws(() => Runner.validateTrainingRunLock(api),
    error => error?.code === 'STAGE_D_LOCK_MISSING');
  console.log('Stage D one-cell E2E not run: frozen training lock is not committed; no roots were generated.');
} else {
  assert.deepEqual(JSON.parse(fs.readFileSync(lockPath, 'utf8')), lock);
  const prepared = Runner.prepareTrainingRunInputs(api);
  const cell = prepared.preparedCells.find(row => row.key === 'engine_vs_defense_ai::1v1');
  assert.ok(cell, 'the bounded E2E fixture must select the canonical Engine-vs-defense 1v1 cell');

  const firstScenario = cell.scenarios[0];
  const firstActor = String(firstScenario.initialActorId);
  const firstSet = cell.legalActionsProvider(firstScenario.initialState, firstActor, {
    scenarioId: firstScenario.scenarioId,
    phase: 'counterfactual_root_preflight'
  });
  assert.equal(firstSet.complete, true, 'R550 must adapt the R511/R514 receipt to the R173 action-set contract');
  assert.ok(Array.isArray(firstSet.actions));
  assert.equal(firstSet.coverage.candidateAudit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(firstSet.coverage.candidateAudit.actorLoadoutAuthenticated, false);
  assert.equal(firstSet.coverage.candidateAudit.backendLegalityAuthenticated, false);
  assert.equal(firstSet.coverage.trainingEligible, false);
  assert.equal(firstSet.coverage.winProbabilityEligible, false);

  const skillBook = require('../data/skill_book.json');
  const skillNames = Object.keys(skillBook.skills || {}).sort();
  const featureNames = Runner.createFeatureSchema(skillNames);
  const result = Runner.runPreparedCell(api, cell, {
    maxPairs: 10,
    maxPlies: 160,
    actionOracleSearchPlies: 2,
    actionOracleNodeBudget: 300,
    actionOracleMaxCandidates: 32,
    actionFeatureNames: featureNames,
    skillNames
  });

  assert.equal(result.sourceRootCount, 12);
  assert.equal(result.tournament.scheduledPairCount, 10,
    'the bounded integration budget must execute ten independent training-root pairs');
  assert.equal(result.tournament.completedPairCount + result.tournament.blockedPairCount, 10,
    'every scheduled pair must be accounted as completed or blocked');
  assert.ok(result.tournament.pairResults.length > 0 || result.tournament.blockedPairCount > 0);
  assert.ok(result.tournament.terminalOutcomeCounts);
  assert.ok(result.rolloutSummary && Object.keys(result.rolloutSummary).length > 0,
    'R273 must return actual decision-state rollout denominators');
  assert.ok(Object.values(result.rolloutSummary).some(row => row.rolloutCount > 0),
    'at least one policy must emit actual rollouts or the E2E run fails');

  for (const [policyKey, summary] of Object.entries(result.rolloutSummary)) {
    const wpr = result.wpr[policyKey];
    assert.ok(wpr, policyKey + ' must record an R369 WPR fit attempt');
    if (wpr.disposition === 'trained_development_only_uncalibrated') {
      assert.equal(wpr.model.kind, 'engine_self_play_wpr');
      assert.ok(wpr.model.modelSha256);
      assert.equal(wpr.metrics.status, 'NOT_RUN_TRAINING_ONLY');
      assert.equal(wpr.denominators.rolloutCount, summary.rolloutCount);
    } else {
      assert.equal(wpr.disposition, 'NOT_QUALIFIED');
      assert.ok(wpr.blocker?.code, 'failed R369 WPR fit must preserve its exact blocker');
      assert.equal(wpr.rolloutCount, summary.rolloutCount);
    }
  }

  assert.ok(Number.isInteger(result.actionOracle.eligibleRootCount));
  if (result.actionOracle.eligibleRootCount >= 5) {
    assert.notEqual(result.actionOracle.disposition, 'NOT_RUN',
      'five eligible independent training roots must reach R273 action-oracle generation');
    assert.ok(['trained_known_subset_diagnostic_only', 'NOT_QUALIFIED', 'NOT_RUN'].includes(
      result.actionOracle.modelDisposition
    ));
    if (result.actionOracle.modelDisposition === 'trained_known_subset_diagnostic_only') {
      assert.equal(result.actionOracle.model.kind, 'engine_action_value');
      assert.equal(result.actionOracle.model.candidateSetMode, 'known_subset_diagnostic');
      assert.equal(result.actionOracle.model.candidateSetQualificationEligible, false);
      assert.ok(result.actionOracle.model.modelSha256);
    } else {
      assert.ok(result.actionOracle.modelBlocker?.code || result.actionOracle.generation?.blocked?.length
        || result.actionOracle.rowCount === 0);
    }
  } else {
    assert.equal(result.actionOracle.disposition, 'NOT_RUN');
    assert.equal(result.actionOracle.blocker?.code, 'ACTION_VALUE_REQUIRES_FIVE_INDEPENDENT_TRAINING_ROOTS');
  }

  console.log('Stage D one-cell E2E passed:', JSON.stringify({
    cell: result.populationId + '::' + result.matchMode,
    scheduledPairs: result.tournament.scheduledPairCount,
    completedPairs: result.tournament.completedPairCount,
    blockedPairs: result.tournament.blockedPairCount,
    outcomes: result.tournament.terminalOutcomeCounts,
    rollouts: result.rolloutSummary,
    wpr: Object.fromEntries(Object.entries(result.wpr).map(([key, value]) => [
      key, {
        disposition: value.disposition,
        blocker: value.blocker || null,
        denominators: value.denominators || null,
        modelSha256: value.model?.modelSha256 || null
      }
    ])),
    actionOracle: {
      disposition: result.actionOracle.disposition,
      eligibleRootCount: result.actionOracle.eligibleRootCount,
      rowCount: result.actionOracle.rowCount,
      modelDisposition: result.actionOracle.modelDisposition || null,
      blocker: result.actionOracle.blocker || result.actionOracle.modelBlocker || null,
      modelSha256: result.actionOracle.model?.modelSha256 || null
    }
  }));
}
