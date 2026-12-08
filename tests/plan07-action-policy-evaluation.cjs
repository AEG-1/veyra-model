'use strict';

const assert = require('node:assert/strict');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');

const CONTINUATION = {
  id: 'synthetic-continuation',
  version: '1',
  configSha256: 'a'.repeat(64)
};

function makeRow(cluster, {
  complete = true,
  reverse = false,
  equalUtility = false
} = {}) {
  const scenarioIds = [`${cluster}:seed:1`, `${cluster}:seed:2`];
  const highUtility = equalUtility ? 5 : 10;
  const lowUtility = equalUtility ? 5 : 0;
  const highFeature = reverse ? 0 : 1;
  const lowFeature = reverse ? 1 : 0;
  const action = (actionId, feature, utility) => ({
    actionId,
    features: { score: feature },
    meanUtility: utility,
    pairedScenarioCount: scenarioIds.length,
    scenarioUtilities: scenarioIds.map(scenarioId => ({ scenarioId, utility }))
  });
  const rootSnapshot = { syntheticRoot: cluster };
  return {
    provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
    complete: true,
    terminal: true,
    candidateOutcomesComplete: true,
    candidateSetComplete: complete,
    candidateSetScope: complete ? 'complete_catalog_action_set' : 'known_subset_action_subset',
    globalOptimalActionLabelEligible: complete,
    initialStateCluster: cluster,
    sourceInitialStateSha256: Learning.digest(rootSnapshot),
    sourceInitialStateSnapshot: rootSnapshot,
    stateHash: Learning.digest({ syntheticDecisionState: cluster }),
    simulatorVersion: 'synthetic-simulator-v1',
    informationMode: 'full_information_diagnostic',
    actorObservableActionFeatures: true,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyVersion: CONTINUATION.version,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    sourceScenarioProvenance: scenarioIds.map(scenarioId => ({
      scenarioId,
      sourceMatchId: `synthetic-source-${scenarioId}`,
      syntheticOnly: true
    })),
    actions: [
      action('high-utility-action', highFeature, highUtility),
      action('low-utility-action', lowFeature, lowUtility)
    ]
  };
}

function trainModel(candidateSetMode = 'known_subset_diagnostic') {
  const rows = Array.from({ length: 5 }, (_, index) =>
    makeRow(`training-root-${index}`, {
      complete: candidateSetMode === 'complete_catalog_only' || index !== 4
    })
  );
  return Learning.trainActionValueModel({
    rows,
    featureNames: ['score'],
    lambda: 1,
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode
  });
}

// A diagnostic model is allowed to consume a known subset, but evaluation must
// never turn that subset into a global-optimal decision label.
const model = trainModel();
assert.equal(model.candidateSetMode, 'known_subset_diagnostic');
assert.equal(model.candidateSetQualificationEligible, false);

const report = Learning.evaluateActionPolicy({
  model,
  featureNames: ['score'],
  ndcgK: 5,
  rows: [
    makeRow('evaluation-root-reversed', { reverse: true }),
    makeRow('evaluation-root-correct', { reverse: false }),
    makeRow('evaluation-root-flat', { equalUtility: true }),
    makeRow('evaluation-root-partial', { complete: false })
  ]
});

assert.equal(report.rowsEvaluated, 4);
assert.equal(report.stateCount, 3,
  'only complete legal candidate sets contribute to global ranking/optimality metrics');
assert.equal(report.incompleteCandidateSetStateCount, 1);
assert.equal(report.legalCandidateSetCoverage.completeRows, 3);
assert.equal(report.legalCandidateSetCoverage.incompleteRows, 1);
assert.equal(report.legalCandidateSetCoverage.rate, 3 / 4);
assert.equal(report.globalOptimalActionLabelEligible, false,
  'a diagnostic-subset-trained model cannot qualify global-optimal labels');
assert.equal(report.selectionAudit.status, 'not_measured');
assert.equal(report.selectionAudit.illegalSelectionMeasured, false,
  'the ranking evaluator does not receive an independent runtime selector result');
assert.equal(Object.prototype.hasOwnProperty.call(report, 'illegalCandidateSelectionRate'), false,
  'a structural in-array ranker choice is not reported as an empirical zero-illegal rate');
assert.equal(report.top1OptimalActionRate, 2 / 3);
assert.equal(report.top1OptimalActionSampleCount, 3);
assert.equal(report.pairwiseActionRankingAccuracy, 0.5);
assert.equal(report.normalizedRegret.sampleCount, 2);
assert.equal(report.normalizedRegret.eligibleDenominator, 2);
assert.equal(report.zeroUtilityRangeStateCount, 1);
assert.equal(report.normalizedRegret.mean, 0.5);
assert.equal(report.normalizedRegret.p95, 0.95);
assert.equal(report.normalizedRegret.p99, 0.99);
assert.equal(report.normalizedRegret.worst, 1);
assert.equal(report.zeroUtilityRangeStateCount, 1);
assert.ok(Math.abs(report.ndcgAtK - ((1 + 1 / Math.log2(3)) / 2)) < 1e-12,
  'NDCG@5 uses min-max normalized utility gain and logarithmic rank discount');
assert.equal(report.ndcgK, 5);
assert.equal(report.globalOptimalEvaluationInitialStateClusterCount, 3);
assert.equal(report.ndcgEligibleStateCount, 2);
assert.equal(report.ndcgExcludedFlatUtilityStateCount, 1);
assert.equal(report.ndcgDisposition, 'measured');
const flatState = report.stateResults.find(row => row.rankingDisposition === 'non_discriminating_flat_utility');
assert.ok(flatState);
assert.equal(flatState.ndcgAtK, null);
assert.equal(flatState.normalizedRegret, null);
assert.equal(report.absoluteRegretSampleCount, 3);

// Incomplete-only clusters do not satisfy the sample floor for complete-set
// ranking metrics, even though they remain visible in the overall coverage.
assert.throws(
  () => Learning.evaluateActionPolicy({
    model,
    featureNames: ['score'],
    rows: [
      makeRow('evaluation-only-complete-cluster'),
      makeRow('evaluation-incomplete-only-cluster', { complete: false })
    ]
  }),
  error => error && /at least two independent initial-state clusters with complete legal candidate sets/.test(error.message),
  'the independent-cluster floor is applied to the actual complete-set metric population'
);

// Flat-utility roots contain no ranking information. They remain in the
// top-1/absolute-regret denominator but are excluded from NDCG/normalized regret.
const flatReport = Learning.evaluateActionPolicy({
  model,
  featureNames: ['score'],
  rows: [
    makeRow('evaluation-flat-root-a', { equalUtility: true }),
    makeRow('evaluation-flat-root-b', { equalUtility: true })
  ]
});
assert.equal(flatReport.normalizedRegret.mean, null);
assert.equal(flatReport.normalizedRegret.p95, null);
assert.equal(flatReport.normalizedRegret.p99, null);
assert.equal(flatReport.normalizedRegret.worst, null);
assert.equal(flatReport.normalizedRegret.sampleCount, 0);
assert.equal(flatReport.normalizedRegret.eligibleDenominator, 0);
assert.equal(flatReport.zeroUtilityRangeStateCount, 2);
assert.equal(flatReport.normalizedRegret.disposition, 'non_discriminating_all_eligible_roots_have_zero_utility_range');
assert.equal(flatReport.zeroUtilityRangeStateCount, 2);
assert.equal(flatReport.ndcgAtK, null);
assert.equal(flatReport.ndcgEligibleStateCount, 0);
assert.equal(flatReport.ndcgExcludedFlatUtilityStateCount, 2);
assert.equal(flatReport.ndcgDisposition, 'non_discriminating_all_eligible_roots_have_zero_utility_range');
assert.equal(flatReport.top1OptimalActionRate, 1,
  'top-1 keeps its explicit tie-is-optimal semantics on flat utilities');
assert.equal(flatReport.meanTerminalUtilityRegret, 0);
assert.equal(flatReport.absoluteRegretSampleCount, 2);

// Strict complete-catalog models fail closed if an evaluation row is incomplete.
const strictModel = trainModel('complete_catalog_only');
assert.equal(strictModel.candidateSetQualificationEligible, true);
assert.throws(
  () => Learning.evaluateActionPolicy({
    model: strictModel,
    featureNames: ['score'],
    rows: [
      makeRow('strict-evaluation-root-a', { complete: true }),
      makeRow('strict-evaluation-root-b', { complete: false })
    ]
  }),
  error => error && error.code === 'SELFPLAY_CANDIDATE_SET_INCOMPLETE'
);

assert.throws(
  () => Learning.evaluateActionPolicy({
    model,
    featureNames: ['score'],
    ndcgK: 0,
    rows: [makeRow('invalid-cutoff-root-a'), makeRow('invalid-cutoff-root-b')]
  }),
  /ndcgK must be a positive integer/
);

console.log('Plan 07 action-policy evaluator passed: complete-set-only labels, candidate coverage, NDCG@k, normalized regret tails, flat-utility handling and strict incomplete-set rejection');
