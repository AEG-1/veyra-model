'use strict';

require('../scripts/test-support/register-source-loader.cjs');
global.nativeRequire = require;
global.__nativeRequire = require;

const assert = require('node:assert/strict');
const Quality = require('../training/evaluation/strategic_multiworld_quality.js');
const StrategicPolicy = global.__require('src/strategy/strategic_policy.js');
const WprInference = global.__require('src/strategy/wpr_model_inference.js');
const WprLearning = require('../training/pipeline/engine_selfplay_learning.js');
const WprPopulation = require('../training/wpr/engine_selfplay_wpr_population.js');
const PublicStateWinFeatures = global.__require('src/strategy/public_state_win_feature_provider.js');
const StrategicValueObservation = global.__require('src/strategy/strategic_value_observation.js');

const sha = value => require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
const digest = character => character.repeat(64);
const decisionPoint = Object.freeze({
  schema: 'veyra.strategic_move.decision_point_identity.r558.v1',
  actorId: 'quality-fixture-actor',
  side: 'ally',
  decisionCursor: { turnNo: 5, actionIndex: 1, eventOrder: 12 },
  rootStateSha256: digest('1'),
  candidateSetSha256: digest('2'),
  candidateCount: 3
});
const beliefProviderIdentity = {
  id: 'fixture-belief-provider', version: '1.0.0',
  configSha256: digest('3'), sourceSha256: digest('4')
};
const simulatorIdentity = {
  id: 'veyra-strategic-counterfactual-runner', version: 'r173-fixture',
  configSha256: digest('5'), sourceSha256: digest('6')
};
const plannerUtilityEvaluatorIdentity = {
  id: 'planner-utility-v1', version: '1.0.0', configSha256: digest('7')
};
const referenceEvaluatorIdentity = {
  id: 'independent-reference-v1', version: '1.0.0',
  configSha256: digest('8'), sourceSha256: digest('9')
};
const policies = [
  { id: 'aggressive', version: '1.0.0', configSha256: digest('a') },
  { id: 'defensive', version: '1.0.0', configSha256: digest('b') }
];
const worldIds = ['world-observed-fixture-a', 'world-inferred-fixture-b'];
const plannerUtilities = [
  [10, 8, 5],
  [9, 7, 3],
  [8, 6, 2],
  [7, 6, 1]
];
const referenceUtilities = [
  [1, 3, 2],
  [4, 3, 1],
  [0, 0, 0],
  [2, 2, 1]
];
const riskScores = [0.9, 0.2, 0.1, 0.3];

function actionFor(candidateIndex) {
  const targetId = 'quality-fixture-target-' + candidateIndex;
  return {
    actionId: 'quality-fixture-action-' + candidateIndex,
    actorId: decisionPoint.actorId,
    targetId,
    targetIds: [targetId],
    skill: 'quality-fixture-skill-' + candidateIndex,
    kind: 'attack',
    mode: 'active',
    variant: null
  };
}

function referenceNdcgAtKOracle(predictedValues, referenceValues, requestedK) {
  function rank(values) {
    const ordered = Array.from({ length: values.length }, (_, index) => index)
      .sort((left, right) => values[right] - values[left] || left - right);
    const ranks = new Array(values.length);
    let aheadCount = 0;
    let previous = null;
    let competitionRank = 1;
    for (const index of ordered) {
      if (previous === null || values[index] !== previous) competitionRank = aheadCount + 1;
      ranks[index] = competitionRank;
      aheadCount += 1;
      previous = values[index];
    }
    return { ordered, ranks };
  }

  const predicted = rank(predictedValues);
  const reference = rank(referenceValues);
  const candidateCount = predictedValues.length;
  const relevance = reference.ranks.map(value => candidateCount === 1
    ? 1 : (candidateCount - value) / (candidateCount - 1));
  const gain = index => Math.pow(2, relevance[index]) - 1;
  const discount = position => Math.log2(position + 2);
  const effectiveK = Math.min(requestedK, candidateCount);
  let dcg = 0;
  let idcg = 0;
  for (let position = 0; position < effectiveK; position += 1) {
    dcg += gain(predicted.ordered[position]) / discount(position);
    idcg += gain(reference.ordered[position]) / discount(position);
  }
  return { ndcg: idcg === 0 ? 1 : dcg / idcg, effectiveK };
}

function rankingAgreementOracle(predictedValues, referenceValues) {
  const predictedTopScore = Math.max(...predictedValues);
  const referenceTopScore = Math.max(...referenceValues);
  const predictedTop = predictedValues
    .map((value, index) => value === predictedTopScore ? index : -1)
    .filter(index => index >= 0);
  const referenceTop = referenceValues
    .map((value, index) => value === referenceTopScore ? index : -1)
    .filter(index => index >= 0);
  const intersectionCount = predictedTop.filter(index => referenceTop.includes(index)).length;
  const unionCount = predictedTop.length + referenceTop.length - intersectionCount;

  let comparable = 0;
  let concordant = 0;
  let predictionTies = 0;
  let discordant = 0;
  let referenceTies = 0;
  for (let left = 0; left < predictedValues.length; left += 1) {
    for (let right = left + 1; right < predictedValues.length; right += 1) {
      const referenceDifference = referenceValues[left] - referenceValues[right];
      if (referenceDifference === 0) {
        referenceTies += 1;
        continue;
      }
      comparable += 1;
      const predictedDifference = predictedValues[left] - predictedValues[right];
      if (predictedDifference === 0) predictionTies += 1;
      else if (Math.sign(predictedDifference) === Math.sign(referenceDifference)) concordant += 1;
      else discordant += 1;
    }
  }

  return {
    topChoiceAgreement: referenceTop.length === referenceValues.length
      ? null : intersectionCount / unionCount,
    predictedTopCandidateCount: predictedTop.length,
    referenceTopCandidateCount: referenceTop.length,
    topChoiceIntersectionCount: intersectionCount,
    topChoiceUnionCount: unionCount,
    pairwiseAgreement: comparable === 0 ? null : (concordant + 0.5 * predictionTies) / comparable,
    pairwiseComparablePairCount: comparable,
    pairwiseConcordantPairCount: concordant,
    pairwisePredictionTiePairCount: predictionTies,
    pairwiseDiscordantPairCount: discordant,
    pairwiseReferenceTiePairCount: referenceTies
  };
}

function rankingAgreementOracle(predictedValues, referenceValues) {
  const predictedTopScore = Math.max(...predictedValues);
  const referenceTopScore = Math.max(...referenceValues);
  const predictedTop = predictedValues
    .map((value, index) => value === predictedTopScore ? index : -1)
    .filter(index => index >= 0);
  const referenceTop = referenceValues
    .map((value, index) => value === referenceTopScore ? index : -1)
    .filter(index => index >= 0);
  const intersectionCount = predictedTop.filter(index => referenceTop.includes(index)).length;
  const unionCount = predictedTop.length + referenceTop.length - intersectionCount;

  let comparable = 0;
  let concordant = 0;
  let predictionTies = 0;
  let discordant = 0;
  let referenceTies = 0;
  for (let left = 0; left < predictedValues.length; left += 1) {
    for (let right = left + 1; right < predictedValues.length; right += 1) {
      const referenceDifference = referenceValues[left] - referenceValues[right];
      if (referenceDifference === 0) {
        referenceTies += 1;
        continue;
      }
      comparable += 1;
      const predictedDifference = predictedValues[left] - predictedValues[right];
      if (predictedDifference === 0) predictionTies += 1;
      else if (Math.sign(predictedDifference) === Math.sign(referenceDifference)) concordant += 1;
      else discordant += 1;
    }
  }

  return {
    topChoiceAgreement: referenceTop.length === referenceValues.length
      ? null : intersectionCount / unionCount,
    predictedTopCandidateCount: predictedTop.length,
    referenceTopCandidateCount: referenceTop.length,
    topChoiceIntersectionCount: intersectionCount,
    topChoiceUnionCount: unionCount,
    pairwiseAgreement: comparable === 0 ? null : (concordant + 0.5 * predictionTies) / comparable,
    pairwiseComparablePairCount: comparable,
    pairwiseConcordantPairCount: concordant,
    pairwisePredictionTiePairCount: predictionTies,
    pairwiseDiscordantPairCount: discordant,
    pairwiseReferenceTiePairCount: referenceTies
  };
}

function makeFixtures(values = plannerUtilities, referenceValues = referenceUtilities,
  candidateCount = decisionPoint.candidateCount) {
  const candidateHandles = Array.from({ length: candidateCount }, (_, index) => 'candidate:' + index);
  const fixtureDecisionPoint = {
    ...decisionPoint,
    candidateSetSha256: sha(candidateHandles),
    candidateCount
  };
  const plannerCells = [];
  const referenceCells = [];
  for (let worldIndex = 0; worldIndex < worldIds.length; worldIndex += 1) {
    for (let policyIndex = 0; policyIndex < policies.length; policyIndex += 1) {
      const cellIndex = worldIndex * policies.length + policyIndex;
      const worldId = worldIds[worldIndex];
      const policy = policies[policyIndex];
      const evidenceRef = 'fixture://r558-quality/' + worldId;
      const worldStateSha256 = sha({ worldId, state: 'synthetic-world-state' });
      const evidenceSha256 = sha({ evidenceRef });
      const decisionCursor = { ...fixtureDecisionPoint.decisionCursor };
      const candidateOutcomes = [];
      const candidateReferences = [];
      for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
        const candidateHandle = candidateHandles[candidateIndex];
        const finalStateSha256 = sha({ worldId, policy: policy.id, candidateIndex, state: 'terminal' });
        const trajectorySha256 = sha({ worldId, policy: policy.id, candidateIndex, trajectory: 'fixture' });
        candidateOutcomes.push({
          candidateHandle,
          utility: values[cellIndex][candidateIndex],
          complete: true,
          completedPlies: 3,
          terminal: true,
          finalStateSha256,
          trajectorySha256
        });
        candidateReferences.push({
          candidateHandle,
          utility: referenceValues[cellIndex][candidateIndex],
          finalStateSha256,
          trajectorySha256,
          tacticalRiskScore: Math.min(1, riskScores[cellIndex] + candidateIndex * 0.01),
          criticalFailure: cellIndex === 0 && candidateIndex === 0
        });
      }
      const common = {
        worldId,
        worldStateSha256,
        evidenceClass: 'simulator_assumption',
        evidenceRef,
        evidenceSha256,
        knownnessSha256: null,
        beliefProviderIdentity,
        decisionCursor,
        opponentPolicyIdentity: policy,
        simulatorIdentity,
        horizonPlies: 3
      };
      plannerCells.push({
        ...common,
        utilityEvaluatorIdentity: plannerUtilityEvaluatorIdentity,
        candidateOutcomes
      });
      referenceCells.push({
        ...common,
        referenceEvaluatorIdentity,
        candidateReferences
      });
    }
  }

  const cellRanks = plannerCells.map(cell => {
    const ordered = cell.candidateOutcomes.slice().sort((a, b) => b.utility - a.utility
      || Number(a.candidateHandle.slice(10)) - Number(b.candidateHandle.slice(10)));
    const ranks = new Array(candidateCount);
    let ahead = 0;
    let previous = null;
    let rank = 1;
    for (const row of ordered) {
      const index = Number(row.candidateHandle.slice('candidate:'.length));
      if (previous === null || row.utility !== previous) rank = ahead + 1;
      ranks[index] = rank;
      ahead += 1;
      previous = row.utility;
    }
    return { cell, ranks };
  });
  const aggregates = Array.from({ length: candidateCount }, (_, candidateIndex) => {
    const utilities = cellRanks.map(({ cell }) => cell.candidateOutcomes[candidateIndex].utility);
    const ranks = cellRanks.map(({ ranks }) => ranks[candidateIndex]);
    return {
      candidateHandle: candidateHandles[candidateIndex],
      candidateIndex,
      worstCaseUtility: Math.min(...utilities),
      bestCaseUtility: Math.max(...utilities),
      worstCaseRegret: Math.max(...cellRanks.map(({ cell }) =>
        Math.max(...cell.candidateOutcomes.map(row => row.utility)) - cell.candidateOutcomes[candidateIndex].utility)),
      rankRange: { best: Math.min(...ranks), worst: Math.max(...ranks) }
    };
  }).sort((a, b) => b.worstCaseUtility - a.worstCaseUtility
    || a.worstCaseRegret - b.worstCaseRegret
    || a.rankRange.worst - b.rankRange.worst
    || a.candidateIndex - b.candidateIndex);
  const first = aggregates[0];
  const second = aggregates[1];
  const unique = !second || first.worstCaseUtility !== second.worstCaseUtility
    || first.worstCaseRegret !== second.worstCaseRegret
    || first.rankRange.worst !== second.rankRange.worst;
  const chosenCandidateHandle = unique ? first.candidateHandle : null;
  const plannerSummary = {
    schema: Quality.PLANNER_SCHEMA,
    chosenCandidateHandle,
    aggregation: 'maximin_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells',
    probabilitiesAssigned: false,
    worldInventoryComplete: false,
    stateWorldCount: worldIds.length,
    opponentPolicyCount: policies.length,
    completedCellCount: plannerCells.length,
    expectedCellCount: plannerCells.length,
    candidateOutcomeCount: plannerCells.length * candidateCount,
    gridComplete: true,
    missingCellKeys: [],
    horizonPlies: 3,
    beliefProviderIdentity,
    simulatorIdentity,
    utilityEvaluatorIdentity: plannerUtilityEvaluatorIdentity,
    recommendation: {
      status: unique ? 'conditional_robust_candidate_over_enumerated_cells' : 'withheld_robust_tie',
      candidateHandle: chosenCandidateHandle,
      liveSubmissionAuthorized: false,
      qualification: 'research_consumer_unqualified'
    }
  };
  const plannerResult = {
    decisionPointIdentity: { ...fixtureDecisionPoint, decisionCursor: { ...fixtureDecisionPoint.decisionCursor } },
    multiWorldPlanner: plannerSummary,
    reports: Array.from({ length: candidateCount }, (_, candidateIndex) => {
      const aggregate = aggregates.find(row => row.candidateIndex === candidateIndex);
      return {
        action: actionFor(candidateIndex),
        decisionScore: aggregate.worstCaseUtility,
        multiWorld: aggregate
      };
    }),
    chosenAction: chosenCandidateHandle === null
      ? null : actionFor(Number(chosenCandidateHandle.slice('candidate:'.length)))
  };
  const multiWorldEvaluation = {
    schema: Quality.PLANNER_SCHEMA,
    decisionPoint: { ...fixtureDecisionPoint, decisionCursor: { ...fixtureDecisionPoint.decisionCursor } },
    worldInventory: { complete: false },
    coverage: {
      expectedCellCount: plannerCells.length,
      completedCellCount: plannerCells.length,
      missingCellKeys: [],
      gridComplete: true
    },
    worldCells: plannerCells
  };
  const referenceEvaluation = {
    schema: Quality.REFERENCE_SCHEMA,
    decisionPoint: { ...fixtureDecisionPoint, decisionCursor: { ...fixtureDecisionPoint.decisionCursor } },
    coverage: {
      expectedCellCount: referenceCells.length,
      completedCellCount: referenceCells.length,
      missingCellKeys: [],
      gridComplete: true
    },
    referenceEvaluatorIdentity,
    worldCells: referenceCells
  };
  const baselineEvaluatorIdentity = {
    id: 'static-one-ply-baseline', version: '1.0.0',
    configSha256: digest('d'), sourceSha256: digest('e')
  };
  const ablationEvaluatorIdentity = {
    id: 'opponent-policy-feature-ablation', version: '1.0.0',
    configSha256: digest('f'), sourceSha256: digest('0')
  };
  const comparisonEvaluations = [
    {
      schema: Quality.COMPARISON_SCHEMA,
      kind: 'baseline',
      id: baselineEvaluatorIdentity.id,
      evaluatorIdentity: baselineEvaluatorIdentity,
      ablationOf: null,
      removedFeatureGroups: [],
      decisionPoint: { ...fixtureDecisionPoint, decisionCursor: { ...fixtureDecisionPoint.decisionCursor } },
      worldCells: plannerCells.map((cell, cellIndex) => ({
        worldId: cell.worldId,
        worldStateSha256: cell.worldStateSha256,
        evidenceClass: cell.evidenceClass,
        evidenceRef: cell.evidenceRef,
        evidenceSha256: cell.evidenceSha256,
        knownnessSha256: cell.knownnessSha256,
        beliefProviderIdentity: cell.beliefProviderIdentity,
        decisionCursor: cell.decisionCursor,
        opponentPolicyIdentity: cell.opponentPolicyIdentity,
        simulatorIdentity: cell.simulatorIdentity,
        horizonPlies: 1,
        candidateScores: candidateHandles.map((candidateHandle, candidateIndex) => ({
          candidateHandle,
          score: candidateCount - candidateIndex + cellIndex * 0.01
        }))
      }))
    },
    {
      schema: Quality.COMPARISON_SCHEMA,
      kind: 'ablation',
      id: ablationEvaluatorIdentity.id,
      evaluatorIdentity: ablationEvaluatorIdentity,
      ablationOf: plannerUtilityEvaluatorIdentity,
      removedFeatureGroups: ['opponent_policy_features'],
      decisionPoint: { ...fixtureDecisionPoint, decisionCursor: { ...fixtureDecisionPoint.decisionCursor } },
      worldCells: plannerCells.map(cell => ({
        worldId: cell.worldId,
        worldStateSha256: cell.worldStateSha256,
        evidenceClass: cell.evidenceClass,
        evidenceRef: cell.evidenceRef,
        evidenceSha256: cell.evidenceSha256,
        knownnessSha256: cell.knownnessSha256,
        beliefProviderIdentity: cell.beliefProviderIdentity,
        decisionCursor: cell.decisionCursor,
        opponentPolicyIdentity: cell.opponentPolicyIdentity,
        simulatorIdentity: cell.simulatorIdentity,
        horizonPlies: 3,
        candidateScores: cell.candidateOutcomes.map((outcome, candidateIndex) => ({
          candidateHandle: outcome.candidateHandle,
          score: outcome.utility - candidateIndex * 0.25,
          finalStateSha256: outcome.finalStateSha256,
          trajectorySha256: outcome.trajectorySha256
        }))
      }))
    }
  ];
  return { plannerResult, multiWorldEvaluation, referenceEvaluation, comparisonEvaluations };
}
const fixtures = makeFixtures();
const result = Quality.evaluateStrategicMultiWorldQuality({ ...fixtures, k: 2 });

// Compare every planner, baseline and ablation NDCG value to a deliberately
// independent full-sort oracle. The fixture includes tied reference utilities.
for (let cellIndex = 0; cellIndex < fixtures.multiWorldEvaluation.worldCells.length; cellIndex += 1) {
  const plannerValues = fixtures.multiWorldEvaluation.worldCells[cellIndex].candidateOutcomes
    .map(row => row.utility);
  const referenceValues = fixtures.referenceEvaluation.worldCells[cellIndex].candidateReferences
    .map(row => row.utility);
  const expectedPlannerNdcg = referenceNdcgAtKOracle(plannerValues, referenceValues, 2);
  assert.deepEqual({
    ndcg: result.ranking.perCell[cellIndex].ndcgAtK,
    effectiveK: result.ranking.perCell[cellIndex].effectiveK
  }, expectedPlannerNdcg);
  const expectedPlannerAgreement = rankingAgreementOracle(plannerValues, referenceValues);
  assert.deepEqual(Object.fromEntries(Object.keys(expectedPlannerAgreement).map(key => [
    key, result.ranking.perCell[cellIndex][key]
  ])), expectedPlannerAgreement);
  for (let comparisonIndex = 0; comparisonIndex < fixtures.comparisonEvaluations.length; comparisonIndex += 1) {
    const scores = fixtures.comparisonEvaluations[comparisonIndex].worldCells[cellIndex].candidateScores
      .map(row => row.score);
    const expected = referenceNdcgAtKOracle(scores, referenceValues, 2);
    const actual = result.comparisonEvaluations.evaluators[comparisonIndex].ranking.perCell[cellIndex];
    assert.deepEqual({ ndcg: actual.ndcgAtK, effectiveK: 2 }, expected);
    const expectedAgreement = rankingAgreementOracle(scores, referenceValues);
    assert.deepEqual(Object.fromEntries(Object.keys(expectedAgreement).map(key => [
      key, actual[key]
    ])), expectedAgreement);
  }
}
assert.equal(result.schema, Quality.RESULT_SCHEMA);
assert.equal(result.status, 'complete_conditional_quality_evaluation');
assert.equal(result.evidenceClass, 'synthetic_contract_fixture');
assert.equal(result.qualification, 'not_qualified');
assert.equal(result.grid.stateWorldCount, 2);
assert.equal(result.grid.opponentPolicyCount, 2);
assert.equal(result.grid.completedCellCount, 4);
assert.equal(result.grid.candidateCount, 3);
assert.equal(result.grid.enumeratedGridComplete, true);
assert.equal(result.grid.fullWorldInventoryComplete, false);
assert.equal(result.ranking.metric, 'NDCG@k');
assert.equal(result.ranking.effectiveK, 2);
assert.equal(result.ranking.topChoiceAgreement.metric, 'tie_aware_top_candidate_jaccard');
assert.equal(result.ranking.topChoiceAgreement.summary.count, 3);
assert.equal(result.ranking.topChoiceAgreement.informativeCellCount, 3);
assert.equal(result.ranking.topChoiceAgreement.uninformativeCellCount, 1);
assert.equal(result.ranking.pairwiseAgreement.metric,
  'pairwise_accuracy_half_credit_for_prediction_ties');
assert.equal(result.ranking.pairwiseAgreement.comparableCandidatePairCount, 8);
assert.equal(result.ranking.pairwiseAgreement.referenceTieCandidatePairCount, 4);
assert.equal(result.ranking.pairwiseAgreement.macroSummary.count, 3);
assert.equal(result.ranking.pairwiseAgreement.informativeCellCount, 3);
assert.equal(result.ranking.pairwiseAgreement.uninformativeCellCount, 1);
assert.equal(result.comparisonEvaluations.baselineCount, 1);
assert.equal(result.comparisonEvaluations.ablationCount, 1);
assert.equal(result.comparisonEvaluations.evaluators.length, 2);
assert.equal(result.comparisonEvaluations.evaluators[0].kind, 'baseline');
assert.equal(result.comparisonEvaluations.evaluators[0].ranking.metric, 'NDCG@k');
assert.equal(result.comparisonEvaluations.evaluators[0].ranking.perCell.length, 4);
assert.equal(result.comparisonEvaluations.evaluators[1].kind, 'ablation');
assert.equal(result.comparisonEvaluations.evaluators[1].removedFeatureGroups[0], 'opponent_policy_features');
assert.equal(result.comparisonEvaluations.evaluators[1].selectedCandidate.normalizedRegret.count, 4);
assert.ok(result.ranking.macroAverageAcrossEnumeratedCells > 0
  && result.ranking.macroAverageAcrossEnumeratedCells < 1);
assert.equal(result.selectedCandidate.candidateHandle, 'candidate:0');
assert.equal(result.selectedCandidate.normalizedRegret.count, 4);
assert.equal(result.selectedCandidate.normalizedRegret.mean, 0.25);
assert.equal(result.selectedCandidate.normalizedRegret.worst, 1);
assert.equal(result.selectedCandidate.uninformativeReferenceUtilityCells, 1);
assert.equal(result.selectedCandidate.tacticalRisk.criticalFailureCellCount, 1);
assert.equal(result.selectedCandidate.tacticalRisk.criticalFailureCellShare, 0.25);
assert.equal(result.selectedCandidate.tacticalRisk.scoreMeaning, 'bounded_reference_severity_not_probability');
assert.equal(result.aggregation,
  'unweighted_descriptive_summary_over_enumerated_world_policy_cells_not_an_expected_utility_or_probability');
assert.equal(result.probabilitiesAssigned, false);
assert.equal(result.worldLikelihoodsAssigned, false);
assert.equal(result.liveSubmissionAuthorized, false);
assert.equal(result.sourceQualification, 'not_assessed_by_this_evaluator');

assert.throws(() => Quality.evaluateStrategicMultiWorldQuality({
  ...fixtures,
  referenceEvaluation: { ...fixtures.referenceEvaluation, worldCells: fixtures.referenceEvaluation.worldCells.slice(1) }
}), /complete enumerated world/);

const missingCandidate = makeFixtures();
missingCandidate.referenceEvaluation.worldCells[0].candidateReferences.pop();
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(missingCandidate),
  /candidateReferences must contain every root candidate/);

const trajectoryMismatch = makeFixtures();
trajectoryMismatch.referenceEvaluation.worldCells[0].candidateReferences[0].trajectorySha256 = digest('f');
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(trajectoryMismatch),
  /exact same candidate terminal state and trajectory/);

const knownnessMismatch = makeFixtures();
knownnessMismatch.referenceEvaluation.worldCells[0].knownnessSha256 = digest('c');
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(knownnessMismatch),
  /independent reference world or policy identity differs/);

const evaluatorReuse = makeFixtures();
evaluatorReuse.referenceEvaluation.referenceEvaluatorIdentity = {
  id: plannerUtilityEvaluatorIdentity.id,
  version: plannerUtilityEvaluatorIdentity.version,
  configSha256: plannerUtilityEvaluatorIdentity.configSha256,
  sourceSha256: digest('d')
};
evaluatorReuse.referenceEvaluation.worldCells.forEach(cell => {
  cell.referenceEvaluatorIdentity = evaluatorReuse.referenceEvaluation.referenceEvaluatorIdentity;
});
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(evaluatorReuse),
  /distinct identity and configuration/);

const cursorMismatch = makeFixtures();
cursorMismatch.referenceEvaluation.decisionPoint.decisionCursor.eventOrder += 1;
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(cursorMismatch),
  error => error.code === 'STRATEGIC_MULTI_WORLD_QUALITY_DECISION_POINT_MISMATCH');

const badRisk = makeFixtures();
badRisk.referenceEvaluation.worldCells[0].candidateReferences[0].tacticalRiskScore = 2;
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(badRisk),
  /tacticalRiskScore must be in \[0,1\]/);

const wrongChosenAction = makeFixtures();
wrongChosenAction.plannerResult.chosenAction = structuredClone(
  wrongChosenAction.plannerResult.reports.find(report => report.multiWorld.candidateIndex === 1).action
);
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(wrongChosenAction),
  error => error.code === 'STRATEGIC_MULTI_WORLD_QUALITY_ACTION_BINDING_MISMATCH',
  'the returned chosen action must be the action associated with the recomputed robust winner');

const mismatchedReportAction = makeFixtures();
const winningReport = mismatchedReportAction.plannerResult.reports.find(
  report => report.multiWorld.candidateIndex === 0
);
winningReport.action = structuredClone(mismatchedReportAction.plannerResult.reports.find(
  report => report.multiWorld.candidateIndex === 1
).action);
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(mismatchedReportAction),
  error => error.code === 'STRATEGIC_MULTI_WORLD_QUALITY_ACTION_BINDING_MISMATCH',
  'the report selected by multiWorld.candidateHandle must retain its own returned action');

const badPlannerReport = makeFixtures();
badPlannerReport.plannerResult.reports[0].multiWorld.worstCaseRegret += 1;
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(badPlannerReport),
  /planner candidate summary differs/);

const missingBaseline = makeFixtures();
missingBaseline.comparisonEvaluations = [missingBaseline.comparisonEvaluations[1]];
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(missingBaseline),
  /at least one baseline and one ablation/);

const baselineMissingCandidate = makeFixtures();
baselineMissingCandidate.comparisonEvaluations[0].worldCells[0].candidateScores.pop();
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(baselineMissingCandidate),
  /candidateScores must cover every root candidate/);

const ablationTrajectoryMismatch = makeFixtures();
ablationTrajectoryMismatch.comparisonEvaluations[1].worldCells[0].candidateScores[0].trajectorySha256 = digest('c');
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(ablationTrajectoryMismatch),
  /ablation must score the exact same planner terminal states and trajectories/);

const comparisonEvaluatorReuse = makeFixtures();
comparisonEvaluatorReuse.comparisonEvaluations[0].evaluatorIdentity = {
  ...plannerUtilityEvaluatorIdentity,
  sourceSha256: digest('d')
};
comparisonEvaluatorReuse.comparisonEvaluations[0].id = plannerUtilityEvaluatorIdentity.id;
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(comparisonEvaluatorReuse),
  /distinct from the planner and independent reference evaluators/);

const uninformativeReferenceCell = result.ranking.perCell[2];
assert.equal(uninformativeReferenceCell.topChoiceAgreement, null,
  'an all-tied reference has no top-choice preference');
assert.equal(uninformativeReferenceCell.pairwiseAgreement, null,
  'an all-tied reference has no orderable candidate pairs');
assert.equal(uninformativeReferenceCell.pairwiseComparablePairCount, 0);
assert.equal(result.ranking.perCell[3].topChoiceAgreement, 0.5,
  'a two-way reference top tie receives partial Jaccard agreement when only one is predicted');

const predictedTieValues = plannerUtilities.map(values => values.slice());
predictedTieValues[0] = [10, 10, 5];
const predictedTieResult = Quality.evaluateStrategicMultiWorldQuality({
  ...makeFixtures(predictedTieValues),
  k: 2
});
const predictedTieCell = predictedTieResult.ranking.perCell[0];
assert.equal(predictedTieCell.topChoiceAgreement, 0.5,
  'a two-candidate predicted top tie has half Jaccard overlap with a single reference winner');
assert.equal(predictedTieCell.predictedTopCandidateCount, 2);
assert.equal(predictedTieCell.pairwiseComparablePairCount, 3);
assert.equal(predictedTieCell.pairwiseConcordantPairCount, 1);
assert.equal(predictedTieCell.pairwisePredictionTiePairCount, 1);
assert.equal(predictedTieCell.pairwiseDiscordantPairCount, 1);
assert.equal(predictedTieCell.pairwiseAgreement, 0.5,
  'a predicted pairwise tie receives half credit, with inversions still penalized');

const pairwisePlannerValues = plannerUtilities.map(values => values.slice());
pairwisePlannerValues[0] = [10, 9, 5];
pairwisePlannerValues[1] = [10, 9, 5];
const pairwiseReferenceValues = referenceUtilities.map(values => values.slice());
pairwiseReferenceValues[0] = [1, 1, 2]; // two comparable pairs; both predictions are inverted.
pairwiseReferenceValues[1] = [3, 2, 1]; // three comparable pairs; all predictions are concordant.
pairwiseReferenceValues[2] = [0, 0, 0]; // no preference; excluded from the macro denominator.
const pairwiseAggregationResult = Quality.evaluateStrategicMultiWorldQuality({
  ...makeFixtures(pairwisePlannerValues, pairwiseReferenceValues),
  k: 2
});
const pairwiseAggregation = pairwiseAggregationResult.ranking.pairwiseAgreement;
assert.equal(pairwiseAggregation.macroSummary.count, 3);
assert.equal(pairwiseAggregation.informativeCellCount, 3);
assert.equal(pairwiseAggregation.uninformativeCellCount, 1);
assert.equal(pairwiseAggregation.totalCellCount, 4);
assert.equal(pairwiseAggregation.comparableCandidatePairCount, 7);
assert.equal(pairwiseAggregation.concordantCandidatePairCount, 5);
assert.equal(pairwiseAggregation.agreement, 5 / 7);
assert.equal(pairwiseAggregation.macroSummary.mean, (0 + 1 + 1) / 3);
assert.notEqual(pairwiseAggregation.agreement, pairwiseAggregation.macroSummary.mean,
  'pooled pair accuracy and unweighted per-cell macro accuracy must remain distinct');
assert.equal(pairwiseAggregationResult.ranking.perCell[0].pairwiseComparablePairCount, 2);
assert.equal(pairwiseAggregationResult.ranking.perCell[0].pairwiseAgreement, 0);
assert.equal(pairwiseAggregationResult.ranking.perCell[1].pairwiseComparablePairCount, 3);
assert.equal(pairwiseAggregationResult.ranking.perCell[1].pairwiseAgreement, 1);
assert.equal(pairwiseAggregationResult.ranking.perCell[2].pairwiseComparablePairCount, 0);
assert.equal(pairwiseAggregationResult.ranking.perCell[2].pairwiseAgreement, null);

// Differentially verify the optimized pairwise path against the independent
// O(C^2) test oracle, including the schema maximum of 512 candidates. Integer
// utilities deliberately create repeated reference and prediction values.
let differentialSeed = 0x5eed1234;
function differentialInteger(minimum, maximum) {
  differentialSeed = (Math.imul(differentialSeed, 1664525) + 1013904223) >>> 0;
  return minimum + (differentialSeed % (maximum - minimum + 1));
}
for (const candidateCount of [2, 3, 8, 32, 128, 512]) {
  const predicted = Array.from({ length: worldIds.length * policies.length }, () =>
    Array.from({ length: candidateCount }, () => differentialInteger(-12, 12)));
  const reference = Array.from({ length: worldIds.length * policies.length }, () =>
    Array.from({ length: candidateCount }, () => differentialInteger(-8, 8)));
  const differentialFixtures = makeFixtures(predicted, reference, candidateCount);
  const differentialResult = Quality.evaluateStrategicMultiWorldQuality({
    ...differentialFixtures,
    k: Math.min(10, candidateCount)
  });
  for (let cellIndex = 0; cellIndex < differentialFixtures.multiWorldEvaluation.worldCells.length; cellIndex += 1) {
    const predictedValues = differentialFixtures.multiWorldEvaluation.worldCells[cellIndex].candidateOutcomes
      .map(row => row.utility);
    const referenceValues = differentialFixtures.referenceEvaluation.worldCells[cellIndex].candidateReferences
      .map(row => row.utility);
    const expected = rankingAgreementOracle(predictedValues, referenceValues);
    const actual = differentialResult.ranking.perCell[cellIndex];
    assert.deepEqual(Object.fromEntries(Object.keys(expected).map(key => [key, actual[key]])), expected,
      `optimized pairwise metrics must match the independent oracle at ${candidateCount} candidates`);
    for (let comparisonIndex = 0; comparisonIndex < differentialFixtures.comparisonEvaluations.length; comparisonIndex += 1) {
      const comparisonValues = differentialFixtures.comparisonEvaluations[comparisonIndex].worldCells[cellIndex]
        .candidateScores.map(row => row.score);
      const comparisonExpected = rankingAgreementOracle(comparisonValues, referenceValues);
      const comparisonActual = differentialResult.comparisonEvaluations.evaluators[comparisonIndex]
        .ranking.perCell[cellIndex];
      assert.deepEqual(Object.fromEntries(Object.keys(comparisonExpected).map(key =>
        [key, comparisonActual[key]])), comparisonExpected,
      `comparison ranking metrics must match the independent oracle at ${candidateCount} candidates`);
    }
  }
}

const tieValues = Array.from({ length: 4 }, () => [1, 1, 1]);
const tieFixtures = makeFixtures(tieValues);
const tieResult = Quality.evaluateStrategicMultiWorldQuality(tieFixtures);
assert.equal(tieResult.selectedCandidate.status, 'withheld_robust_tie');
assert.equal(tieResult.selectedCandidate.candidateHandle, null);
assert.equal(tieResult.selectedCandidate.normalizedRegret, null);
assert.equal(tieResult.selectedCandidate.tacticalRisk, null);
assert.equal(tieFixtures.plannerResult.chosenAction, null);

// Exercise the maintained Strategic Move world-policy aggregator directly.
// The reference medians below are computed independently from ordinary arrays;
// this protects scratch-buffer reuse from changing the public ranking contract.
const plannerCursor = { turnNo: 7, actionIndex: 2, eventOrder: 19 };
const plannerMoveState = {
  combatants: [
    {
      id: 'planner-median-fixture-actor',
      side: 'ally',
      alive: true,
      hp: 100,
      maxHP: 100,
      shield: 0,
      resource: 0,
      resourceMax: 100,
      tokens: 100,
      tokensMax: 100,
      effects: [],
      targetMarks: []
    },
    {
      id: 'planner-median-fixture-target',
      side: 'enemy',
      alive: true,
      hp: 100,
      maxHP: 100,
      shield: 0,
      resource: 0,
      resourceMax: 100,
      tokens: 100,
      tokensMax: 100,
      effects: [],
      targetMarks: []
    }
  ]
};
const plannerMoveActions = [0, 1, 2].map(index => ({
  actionId: 'planner-median-fixture-action-' + index,
  actorId: 'planner-median-fixture-actor',
  skill: 'Slash',
  kind: 'atk',
  targetId: 'planner-median-fixture-target',
  turnBonus: 1
}));
const plannerDecisionPoint = StrategicPolicy.buildStrategicMoveDecisionPointIdentity({
  state: plannerMoveState,
  actorId: 'planner-median-fixture-actor',
  legalActions: plannerMoveActions,
  decisionCursor: plannerCursor
});
const plannerBeliefIdentity = {
  id: 'planner-median-fixture-belief', version: '1.0.0',
  configSha256: digest('a'), sourceSha256: digest('b')
};
const plannerSimulatorIdentity = {
  id: 'planner-median-fixture-simulator', version: '1.0.0',
  configSha256: digest('c'), sourceSha256: digest('d')
};
const plannerEvaluatorIdentity = {
  id: 'planner-median-fixture-utility', version: '1.0.0',
  configSha256: digest('e')
};
const plannerPolicies = [
  { id: 'planner-policy-aggressive', version: '1.0.0', configSha256: digest('f') },
  { id: 'planner-policy-defensive', version: '1.0.0', configSha256: digest('1') }
];
const plannerUtilityMatrix = [
  [10, 8, 5],
  [9, 10, 6],
  [8, 6, 9],
  [10, 7, 9]
];
const plannerWorldCells = [];
for (let worldIndex = 0; worldIndex < 2; worldIndex += 1) {
  const worldId = 'planner-median-world-' + worldIndex;
  const worldStateSha256 = sha({ worldId, state: 'synthetic' });
  for (let policyIndex = 0; policyIndex < 2; policyIndex += 1) {
    const cellIndex = worldIndex * 2 + policyIndex;
    const evidenceRef = 'fixture://planner-median/' + worldId;
    const candidateOutcomes = plannerUtilityMatrix[cellIndex].map((utility, candidateIndex) => ({
      candidateHandle: 'candidate:' + candidateIndex,
      utility,
      complete: true,
      completedPlies: 4,
      terminal: true,
      finalStateSha256: sha({ worldId, policyIndex, candidateIndex, final: true }),
      trajectorySha256: sha({ worldId, policyIndex, candidateIndex, trajectory: true })
    }));
    plannerWorldCells.push({
      worldId,
      worldStateSha256,
      evidenceClass: 'simulator_assumption',
      evidenceRef,
      evidenceSha256: sha({ evidenceRef }),
      knownnessSha256: null,
      beliefProviderIdentity: plannerBeliefIdentity,
      decisionCursor: plannerCursor,
      opponentPolicyIdentity: plannerPolicies[policyIndex],
      simulatorIdentity: plannerSimulatorIdentity,
      utilityEvaluatorIdentity: plannerEvaluatorIdentity,
      horizonPlies: 4,
      candidateOutcomes
    });
  }
}
const plannerEvaluation = {
  schema: StrategicPolicy.STRATEGIC_MULTI_WORLD_EVALUATION_SCHEMA,
  decisionPoint: plannerDecisionPoint,
  worldInventory: { complete: false },
  coverage: {
    expectedCellCount: 4,
    completedCellCount: 4,
    missingCellKeys: [],
    gridComplete: true
  },
  worldCells: plannerWorldCells
};
const plannerAggregation = () => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
  evaluation: plannerEvaluation,
  decisionPointIdentity: plannerDecisionPoint
});
function independentMedian(values) {
  const sorted = values.slice().sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
const plannerAggregateResult = plannerAggregation();
assert.equal(plannerAggregateResult.chosenCandidateHandle, 'candidate:0');
assert.equal(plannerAggregateResult.summary.completedCellCount, 4);
assert.equal(plannerAggregateResult.summary.candidateOutcomeCount, 12);
assert.equal(plannerAggregateResult.summary.probabilitiesAssigned, false);
for (let candidateIndex = 0; candidateIndex < plannerDecisionPoint.candidateCount; candidateIndex += 1) {
  const candidate = plannerAggregateResult.rankedCandidates.find(row => row.candidateIndex === candidateIndex);
  const cellUtilities = [];
  const cellRanks = [];
  for (const cell of plannerWorldCells) {
    const utility = cell.candidateOutcomes[candidateIndex].utility;
    const rank = 1 + cell.candidateOutcomes.filter(row => row.utility > utility).length;
    cellUtilities.push(utility);
    cellRanks.push(rank);
  }
  assert.equal(candidate.medianUtilityAcrossEnumeratedCells, independentMedian(cellUtilities),
    'reused scratch storage must preserve independently computed utility medians');
  assert.equal(candidate.medianRankAcrossEnumeratedCells, independentMedian(cellRanks),
    'reused scratch storage must preserve independently computed competition-rank medians');
}
assert.deepEqual(plannerAggregation(), plannerAggregateResult,
  'a second evaluation must not observe sorted scratch data from the prior call');
assert.deepEqual(plannerAggregateResult.summary.worldPolicyDiversity, {
  minimumStateWorldCount: 2,
  minimumOpponentPolicyCount: 2,
  stateWorldDiversitySufficient: true,
  opponentPolicyDiversitySufficient: true,
  recommendationWithheldReasonCode: null
});

// A pair of cells is not automatically a multi-world comparison. One state
// world × two policies and two state worlds × one policy both retain their
// diagnostic ranking but must withhold a chosen action.
function aggregatePlannerCells(cells) {
  return StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: {
      ...plannerEvaluation,
      coverage: {
        expectedCellCount: cells.length,
        completedCellCount: cells.length,
        missingCellKeys: [],
        gridComplete: true
      },
      worldCells: cells
    },
    decisionPointIdentity: plannerDecisionPoint
  });
}
// Distinct world IDs may alias the same semantic state/knownness materialization.
// Such a 2×2 grid must keep its conditional diagnostics but cannot qualify as
// two state worlds for a robust recommendation.
const aliasPlannerWorldId = 'planner-median-world-alias';
const aliasPlannerWorldEvidenceRef = 'fixture://planner-median/' + aliasPlannerWorldId;
const aliasedWorldCells = plannerWorldCells.map((cell, cellIndex) => cellIndex < 2 ? cell : ({
  ...cell,
  worldId: aliasPlannerWorldId,
  worldStateSha256: plannerWorldCells[0].worldStateSha256,
  evidenceRef: aliasPlannerWorldEvidenceRef,
  evidenceSha256: sha({ evidenceRef: aliasPlannerWorldEvidenceRef })
}));
const aliasedStateWorlds = aggregatePlannerCells(aliasedWorldCells);
assert.equal(aliasedStateWorlds.summary.worldIdCount, 2,
  'the fixture retains two distinct source IDs for the aliased state');
assert.equal(aliasedStateWorlds.summary.stateWorldCount, 1,
  'identical state and knownness digests represent one semantic state world');
assert.equal(aliasedStateWorlds.summary.opponentPolicyCount, 2);
assert.equal(aliasedStateWorlds.rankedCandidates[0].candidateHandle, 'candidate:0',
  'candidate diagnostics remain available for aliased state worlds');
assert.equal(aliasedStateWorlds.chosenCandidateHandle, null);
assert.equal(aliasedStateWorlds.summary.worldPolicyDiversity.stateWorldDiversitySufficient, false);
assert.equal(aliasedStateWorlds.summary.worldPolicyDiversity.opponentPolicyDiversitySufficient, true);
assert.equal(aliasedStateWorlds.summary.worldPolicyDiversity.recommendationWithheldReasonCode,
  'INSUFFICIENT_STATE_WORLD_DIVERSITY');
assert.equal(aliasedStateWorlds.summary.recommendation.candidateHandle, null);
assert.ok(aliasedStateWorlds.rankedCandidates.every(row =>
  Number.isFinite(row.worstCaseUtility) && row.utilityRange),
'aliased worlds must preserve per-candidate utility diagnostics');

const oneWorldTwoPolicies = aggregatePlannerCells(plannerWorldCells.slice(0, 2));
assert.equal(oneWorldTwoPolicies.summary.stateWorldCount, 1);
assert.equal(oneWorldTwoPolicies.summary.opponentPolicyCount, 2);
assert.equal(oneWorldTwoPolicies.rankedCandidates[0].candidateHandle, 'candidate:0',
  'candidate rankings remain available as diagnostics when state-world diversity is insufficient');
assert.equal(oneWorldTwoPolicies.chosenCandidateHandle, null);
assert.equal(oneWorldTwoPolicies.summary.worldPolicyDiversity.stateWorldDiversitySufficient, false);
assert.equal(oneWorldTwoPolicies.summary.worldPolicyDiversity.opponentPolicyDiversitySufficient, true);
assert.equal(oneWorldTwoPolicies.summary.worldPolicyDiversity.recommendationWithheldReasonCode,
  'INSUFFICIENT_STATE_WORLD_DIVERSITY');
assert.equal(oneWorldTwoPolicies.summary.recommendation.status,
  'withheld_insufficient_state_policy_diversity');
assert.equal(oneWorldTwoPolicies.summary.recommendation.reasonCode,
  'INSUFFICIENT_STATE_WORLD_DIVERSITY');
assert.equal(oneWorldTwoPolicies.summary.recommendation.candidateHandle, null);

const twoWorldsOnePolicy = aggregatePlannerCells(plannerWorldCells.filter((_, index) => index % 2 === 0));
assert.equal(twoWorldsOnePolicy.summary.stateWorldCount, 2);
assert.equal(twoWorldsOnePolicy.summary.opponentPolicyCount, 1);
assert.equal(twoWorldsOnePolicy.rankedCandidates[0].candidateHandle, 'candidate:0',
  'candidate rankings remain available as diagnostics when policy diversity is insufficient');
assert.equal(twoWorldsOnePolicy.chosenCandidateHandle, null);
assert.equal(twoWorldsOnePolicy.summary.worldPolicyDiversity.stateWorldDiversitySufficient, true);
assert.equal(twoWorldsOnePolicy.summary.worldPolicyDiversity.opponentPolicyDiversitySufficient, false);
assert.equal(twoWorldsOnePolicy.summary.worldPolicyDiversity.recommendationWithheldReasonCode,
  'INSUFFICIENT_OPPONENT_POLICY_DIVERSITY');
assert.equal(twoWorldsOnePolicy.summary.recommendation.status,
  'withheld_insufficient_state_policy_diversity');
assert.equal(twoWorldsOnePolicy.summary.recommendation.reasonCode,
  'INSUFFICIENT_OPPONENT_POLICY_DIVERSITY');
assert.equal(twoWorldsOnePolicy.summary.recommendation.candidateHandle, null);

// A single world-policy cell remains a useful diagnostic record, but it can
// never satisfy either diversity dimension or create a recommendation.
const oneWorldOnePolicy = aggregatePlannerCells(plannerWorldCells.slice(0, 1));
assert.equal(oneWorldOnePolicy.summary.stateWorldCount, 1);
assert.equal(oneWorldOnePolicy.summary.opponentPolicyCount, 1);
assert.equal(oneWorldOnePolicy.rankedCandidates[0].candidateHandle, 'candidate:0');
assert.equal(oneWorldOnePolicy.chosenCandidateHandle, null);
assert.deepEqual(oneWorldOnePolicy.summary.worldPolicyDiversity, {
  minimumStateWorldCount: 2,
  minimumOpponentPolicyCount: 2,
  stateWorldDiversitySufficient: false,
  opponentPolicyDiversitySufficient: false,
  recommendationWithheldReasonCode: 'INSUFFICIENT_STATE_AND_POLICY_DIVERSITY'
});
assert.equal(oneWorldOnePolicy.summary.recommendation.status,
  'withheld_insufficient_state_policy_diversity');
assert.equal(oneWorldOnePolicy.summary.recommendation.reasonCode,
  'INSUFFICIENT_STATE_AND_POLICY_DIVERSITY');
assert.equal(oneWorldOnePolicy.summary.recommendation.candidateHandle, null);

// Exercise the maintained outer Strategic Move consumer, not only its
// aggregation helper. The same exact verified candidate set is presented to
// two incomplete world-policy grids; both must preserve ranked diagnostics but
// withhold chosenAction and chosenScore.
function chooseFromPlannerCells(cells, stateWprEvaluation = null, trustedWpr = null) {
  const input = {
    state: plannerMoveState,
    actorId: 'planner-median-fixture-actor',
    legalActions: plannerMoveActions,
    luckSamples: 0,
    multiWorldEvaluation: {
      ...plannerEvaluation,
      coverage: {
        expectedCellCount: cells.length,
        completedCellCount: cells.length,
        missingCellKeys: [],
        gridComplete: true
      },
      worldCells: cells
    }
  };
  if (stateWprEvaluation !== null) input.stateWprEvaluation = stateWprEvaluation;
  if (trustedWpr !== null) {
    input.stateWprEvaluatorSession = trustedWpr.session;
    input.stateWprFeatureProjection = trustedWpr.projection;
  }
  return StrategicPolicy.chooseStrategicMove(input);
}
const oneWorldTwoPoliciesDecision = chooseFromPlannerCells(plannerWorldCells.slice(0, 2));
assert.equal(oneWorldTwoPoliciesDecision.chosenAction, null,
  'the outer Strategic Move consumer must not select an action from one opponent state');
assert.equal(oneWorldTwoPoliciesDecision.chosenScore, null);
assert.equal(oneWorldTwoPoliciesDecision.chosenDecisionBasis, 'multi_world_recommendation_withheld');
assert.equal(oneWorldTwoPoliciesDecision.multiWorldPlanner.chosenCandidateHandle, null);
assert.equal(oneWorldTwoPoliciesDecision.multiWorldPlanner.worldPolicyDiversity.stateWorldDiversitySufficient, false);
assert.equal(oneWorldTwoPoliciesDecision.multiWorldPlanner.worldPolicyDiversity.opponentPolicyDiversitySufficient, true);
assert.equal(oneWorldTwoPoliciesDecision.multiWorldPlanner.recommendation.reasonCode,
  'INSUFFICIENT_STATE_WORLD_DIVERSITY');
assert.equal(oneWorldTwoPoliciesDecision.rankedActions.length, plannerMoveActions.length,
  'per-candidate utility and ranking diagnostics remain available when action selection is withheld');
assert.ok(oneWorldTwoPoliciesDecision.rankedActions.every(row =>
  Number.isFinite(row.decisionScore) && row.multiWorld && row.multiWorld.utilityRange),
'withheld recommendations must retain conditional candidate diagnostics');

const oneWorldOnePolicyDecision = chooseFromPlannerCells(plannerWorldCells.slice(0, 1));
assert.equal(oneWorldOnePolicyDecision.chosenAction, null);
assert.equal(oneWorldOnePolicyDecision.chosenScore, null);
assert.equal(oneWorldOnePolicyDecision.chosenDecisionBasis, 'multi_world_recommendation_withheld');
assert.equal(oneWorldOnePolicyDecision.multiWorldPlanner.chosenCandidateHandle, null);
assert.equal(oneWorldOnePolicyDecision.multiWorldPlanner.worldPolicyDiversity.recommendationWithheldReasonCode,
  'INSUFFICIENT_STATE_AND_POLICY_DIVERSITY');
assert.equal(oneWorldOnePolicyDecision.rankedActions.length, plannerMoveActions.length,
  'a single cell still supplies diagnostic candidate utilities without enabling selection');
assert.ok(oneWorldOnePolicyDecision.rankedActions.every(row =>
  Number.isFinite(row.decisionScore) && row.multiWorld && row.multiWorld.utilityRange));

const twoWorldsOnePolicyDecision = chooseFromPlannerCells(plannerWorldCells.filter((_, index) => index % 2 === 0));
assert.equal(twoWorldsOnePolicyDecision.chosenAction, null,
  'the outer Strategic Move consumer must not select an action from one response policy');
assert.equal(twoWorldsOnePolicyDecision.chosenScore, null);
assert.equal(twoWorldsOnePolicyDecision.chosenDecisionBasis, 'multi_world_recommendation_withheld');
assert.equal(twoWorldsOnePolicyDecision.multiWorldPlanner.chosenCandidateHandle, null);
assert.equal(twoWorldsOnePolicyDecision.multiWorldPlanner.worldPolicyDiversity.stateWorldDiversitySufficient, true);
assert.equal(twoWorldsOnePolicyDecision.multiWorldPlanner.worldPolicyDiversity.opponentPolicyDiversitySufficient, false);
assert.equal(twoWorldsOnePolicyDecision.multiWorldPlanner.recommendation.reasonCode,
  'INSUFFICIENT_OPPONENT_POLICY_DIVERSITY');
assert.equal(twoWorldsOnePolicyDecision.rankedActions.length, plannerMoveActions.length);
assert.ok(twoWorldsOnePolicyDecision.rankedActions.every(row =>
  Number.isFinite(row.decisionScore) && row.multiWorld && row.multiWorld.utilityRange));

const aliasedStateWorldDecision = chooseFromPlannerCells(aliasedWorldCells);
assert.equal(aliasedStateWorldDecision.chosenAction, null,
  'different IDs with identical state/knownness must not enable outer action selection');
assert.equal(aliasedStateWorldDecision.chosenScore, null);
assert.equal(aliasedStateWorldDecision.chosenDecisionBasis, 'multi_world_recommendation_withheld');
assert.equal(aliasedStateWorldDecision.multiWorldPlanner.stateWorldCount, 1);
assert.equal(aliasedStateWorldDecision.multiWorldPlanner.worldIdCount, 2);
assert.equal(aliasedStateWorldDecision.multiWorldPlanner.worldPolicyDiversity.recommendationWithheldReasonCode,
  'INSUFFICIENT_STATE_WORLD_DIVERSITY');
assert.equal(aliasedStateWorldDecision.rankedActions.length, plannerMoveActions.length,
  'outer consumer retains the candidate diagnostic ranking when semantic world diversity is insufficient');
assert.equal(aliasedStateWorldDecision.rankedActions.length, plannerMoveActions.length);
assert.ok(aliasedStateWorldDecision.rankedActions.every(row =>
  Number.isFinite(row.decisionScore) && row.multiWorld && row.multiWorld.utilityRange));

// The full 2×2 grid is the positive control: only after both dimensions are
// diverse and a strict robust leader exists may the actual consumer select.
const diversePlannerDecision = chooseFromPlannerCells(plannerWorldCells);
assert.ok(diversePlannerDecision.chosenAction,
  'a complete 2×2 world-policy grid with a unique robust leader may select');
assert.ok(diversePlannerDecision.chosenScore !== null);
assert.equal(diversePlannerDecision.chosenDecisionBasis, 'robust_maximin_across_state_policy_worlds');
assert.equal(diversePlannerDecision.multiWorldPlanner.worldPolicyDiversity.stateWorldDiversitySufficient, true);
assert.equal(diversePlannerDecision.multiWorldPlanner.worldPolicyDiversity.opponentPolicyDiversitySufficient, true);
assert.equal(diversePlannerDecision.multiWorldPlanner.recommendation.reasonCode, null);


/*
 * Exercise the actual R558 WPR-to-Strategic-Move join on semantic aliases.
 * The WPR inference constructor receives four source-ID × policy predictions,
 * while both IDs deliberately share one state/knownness materialization.
 * This is a synthetic structural fixture only: these rows are not trained
 * forecasts, do not assign world likelihoods and cannot influence action
 * selection.
 */
const joinedAliasKnownnessMap = { knownFields: ['self_hp_fraction', 'opponent_pressure'] };
const joinedAliasKnownnessSha256 = WprLearning.digest(joinedAliasKnownnessMap);
const joinedAliasPlannerCells = aliasedWorldCells.map(cell => ({
  ...cell,
  evidenceClass: 'cross_source_inference',
  evidenceRef: 'synthetic-source://wpr-join/' + cell.worldId,
  evidenceSha256: sha({ source: 'wpr-join-fixture', worldId: cell.worldId }),
  knownnessSha256: joinedAliasKnownnessSha256
}));
const joinedAliasWorldsById = new Map();
for (const cell of joinedAliasPlannerCells) {
  if (!joinedAliasWorldsById.has(cell.worldId)) {
    joinedAliasWorldsById.set(cell.worldId, {
      worldId: cell.worldId,
      worldStateSha256: cell.worldStateSha256,
      evidenceClass: cell.evidenceClass,
      evidenceRef: cell.evidenceRef,
      evidenceSha256: cell.evidenceSha256,
      beliefProviderIdentity: cell.beliefProviderIdentity,
      knownnessSha256: cell.knownnessSha256
    });
  }
}
const joinedAliasPublicStateObservation = StrategicValueObservation.buildPublicStateValueObservation([
  {
    id: 'joined-alias-self', side: 'ally', position: 1,
    hp: 80, maxHP: 100, alive: true, shield: 10,
    tokens: 20, tokensMax: 40, resource: 50, resourceMax: 100,
    damageDealt: 25, poisonTurns: 0, bleedStacks: 0, bleedTurns: 0, burnTurns: 0,
    stunTurns: 0, tauntTurnsRemaining: 0, debuffCount: 0
  },
  {
    id: 'joined-alias-opponent', side: 'enemy', position: 1,
    hp: 45, maxHP: 100, alive: true, shield: 0,
    tokens: 10, tokensMax: 40, resource: 25, resourceMax: 100,
    damageDealt: 15, poisonTurns: 1, bleedStacks: 0, bleedTurns: 0, burnTurns: 0,
    stunTurns: 0, tauntTurnsRemaining: 0, debuffCount: 1
  }
], 'ally');
const joinedAliasPublicStateObservationSha256 = WprLearning.digest(joinedAliasPublicStateObservation);
const joinedAliasWprWorlds = [...joinedAliasWorldsById.values()].map(world => ({
  ...world,
  publicStateObservationSha256: joinedAliasPublicStateObservationSha256
}));
assert.equal(joinedAliasWprWorlds.length, 2);
assert.equal(joinedAliasWprWorlds[0].worldStateSha256, joinedAliasWprWorlds[1].worldStateSha256);
assert.equal(joinedAliasWprWorlds[0].knownnessSha256, joinedAliasWprWorlds[1].knownnessSha256);
const joinedAliasFeatureProviderIdentity = {
  schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
  id: 'r558-semantic-join-fixture-provider',
  version: '1.0.0',
  configSha256: digest('d'),
  sourceSha256: digest('e')
};
const joinedAliasFeatureProviderIdentitySha256 = WprLearning.digest(joinedAliasFeatureProviderIdentity);
const joinedAliasOwnPolicyIdentity = {
  id: 'r558-semantic-join-fixture-own-policy',
  version: '1.0.0',
  configSha256: digest('f')
};
const joinedAliasModelBindings = new Map(plannerPolicies.map((policy, index) => [policy.id, {
  modelSha256: digest(index === 0 ? '1' : '2'),
  calibrationSha256: digest(index === 0 ? '3' : '4'),
  populationContractSha256: digest(index === 0 ? '5' : '6')
}]));
const joinedAliasPredictionRows = joinedAliasPlannerCells.map((cell, index) => {
  const modelBinding = joinedAliasModelBindings.get(cell.opponentPolicyIdentity.id);
  const probability = 0.2 + index * 0.15;
  return {
    worldId: cell.worldId,
    opponentPolicyIdentity: cell.opponentPolicyIdentity,
    prediction: {
      schema: 'veyra.wpr.conditional_prediction.r558.v1',
      probability,
      rawProbability: probability,
      calibrationKind: 'cluster_cross_fitted_identity_fallback',
      calibrationSha256: modelBinding.calibrationSha256,
      modelSha256: modelBinding.modelSha256,
      populationContractSha256: modelBinding.populationContractSha256,
      policyIdentity: joinedAliasOwnPolicyIdentity,
      opponentPolicyIdentity: cell.opponentPolicyIdentity,
      simulatorIdentity: plannerSimulatorIdentity,
      featureProviderIdentity: joinedAliasFeatureProviderIdentity,
      featureProviderIdentitySha256: joinedAliasFeatureProviderIdentitySha256,
      decisionPointIdentity: plannerDecisionPoint,
      worldIdentity: joinedAliasWprWorlds.find(world => world.worldId === cell.worldId),
      outcomeTarget: WprInference.WPR_MODEL_OUTCOME_TARGET,
      drawTreatment: WprInference.WPR_MODEL_DRAW_TREATMENT,
      forecast: 'terminal_match_outcome_from_exclusive_pre_action_state'
    }
  };
});
const joinedAliasWprMatrix = WprInference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity: plannerDecisionPoint,
  stateWorlds: joinedAliasWprWorlds,
  opponentPolicies: plannerPolicies,
  predictions: joinedAliasPredictionRows
});
assert.equal(joinedAliasWprMatrix.stateWorldCount, 1);
assert.equal(joinedAliasWprMatrix.worldIdCount, 2);
assert.equal(joinedAliasWprMatrix.opponentPolicyCount, 2);
assert.equal(joinedAliasWprMatrix.expectedCellCount, 4);
assert.equal(joinedAliasWprMatrix.completedCellCount, 4);
const joinedAliasStateWprEvaluation = {
  ...joinedAliasWprMatrix,
  worldPolicyGridComplete: true,
  beliefProviderIdentity: plannerBeliefIdentity,
  worldInventory: {
    status: 'synthetic_incomplete_world_enumeration',
    generatedWorldCount: joinedAliasWprMatrix.worldIdCount,
    theoreticalWorldCount: joinedAliasWprMatrix.worldIdCount + 1,
    omittedWorldCount: 1,
    complete: false,
    likelihoodsAssigned: false
  },
  decisionEligibility: {
    eventCursorBindingsAccepted: false,
    exchangeScopedFeatureRowsExcluded: 0,
    exchangeScopedFeatureRowsIncludedInPredictions: false,
    decisionIneligibleFeatureRowsExcluded: 0,
    decisionIneligibleFeatureRowsIncludedInPredictions: false
  },
  simulatorTrainingBinding: {
    modelVersion: 6,
    trainingBoundField: 'simulatorVersion',
    runtimeDescriptorFieldsCompared: ['id', 'version', 'configSha256', 'sourceSha256'],
    exactSimulatorSourceIdentityBoundToTraining: false
  },
  qualification: 'synthetic_contract_fixture_not_a_forecast_or_model_qualification'
};
assert.equal(WprInference.isTrustedWprBeliefProjectionResult(joinedAliasStateWprEvaluation), false,
  'a manually assembled prediction matrix is not a trusted WPR artifact evaluation');
assert.throws(() => chooseFromPlannerCells(
  joinedAliasPlannerCells, joinedAliasStateWprEvaluation
), error => error.code === 'WPR_RUNTIME_TRUSTED_EVALUATION_REQUIRED',
'caller-shaped probability matrices cannot enter Strategic Move as trusted WPR output');


const joinedAliasRuntimeOwnPolicyIdentity = {
  id: 'r558-semantic-join-fixture-own-policy',
  version: '1.0.0',
  configSha256: digest('f')
};
const joinedAliasRuntimeFeatureProviderIdentity = PublicStateWinFeatures.createPublicStateWinFeatureProviderIdentity({
  sourceSha256: '323b36bb8b5ade6e93d422c9cae854c3ee9d93d2a1826eef3e61b8867cfe3f87'
});
const joinedAliasRuntimeFeatureProviderIdentitySha256 = WprLearning.digest(
  joinedAliasRuntimeFeatureProviderIdentity
);
function buildJoinedAliasPublicStateObservation(selfHp, opponentHp) {
  return StrategicValueObservation.buildPublicStateValueObservation([
    {
      id: 'training-self', side: 'ally', position: 1,
      hp: selfHp, maxHP: 100, alive: selfHp > 0, shield: 0,
      tokens: 20, tokensMax: 40, resource: 50, resourceMax: 100,
      damageDealt: 30, poisonTurns: 0, bleedStacks: 0, bleedTurns: 0, burnTurns: 0,
      stunTurns: 0, tauntTurnsRemaining: 0, debuffCount: 0
    },
    {
      id: 'training-opponent', side: 'enemy', position: 1,
      hp: opponentHp, maxHP: 100, alive: opponentHp > 0, shield: 0,
      tokens: 10, tokensMax: 40, resource: 25, resourceMax: 100,
      damageDealt: 10, poisonTurns: 1, bleedStacks: 0, bleedTurns: 0, burnTurns: 0,
      stunTurns: 0, tauntTurnsRemaining: 0, debuffCount: 1
    }
  ], 'ally');
}
const joinedAliasControllerCounts = {
  ally: { engine: 1, gameAi: 0, player: 0 },
  enemy: { engine: 1, gameAi: 0, player: 0 }
};
const joinedAliasStartingAliveCounts = { ally: 1, enemy: 1 };
function makeJoinedAliasBoundModel(opponentPolicyIdentity, modelIndex) {
  const domain = {
    schema: 'veyra.wpr.population_domain.r419.v1',
    populationId: 'engine_vs_engine',
    matchMode: '1v1',
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId: joinedAliasRuntimeOwnPolicyIdentity.id,
    policyVersion: joinedAliasRuntimeOwnPolicyIdentity.version,
    policyConfigSha256: joinedAliasRuntimeOwnPolicyIdentity.configSha256,
    simulatorVersion: plannerSimulatorIdentity.version,
    opponentPolicyId: opponentPolicyIdentity.id,
    opponentPolicyVersion: opponentPolicyIdentity.version,
    opponentPolicyConfigSha256: opponentPolicyIdentity.configSha256,
    teammatePolicyId: null,
    teammatePolicyVersion: null,
    teammatePolicyConfigSha256: null,
    controllerCounts: joinedAliasControllerCounts,
    startingAliveCounts: joinedAliasStartingAliveCounts
  };
  const verifiedDomain = WprPopulation.validatePopulationDomain(domain);
  const trainingRollouts = [];
  for (let clusterIndex = 0; clusterIndex < 20; clusterIndex += 1) {
    const cluster = 'r558-strategic-wpr-root-' + modelIndex + '-' + String(clusterIndex).padStart(2, '0');
    const snapshot = { schema: 'r558.strategic-wpr-training-root.v1', cluster };
    const initialStateSha256 = WprLearning.digest(snapshot);
    for (const outcome of ['ally', 'enemy']) {
      const publicObservation = outcome === 'ally'
        ? buildJoinedAliasPublicStateObservation(85, 25)
        : buildJoinedAliasPublicStateObservation(25, 85);
      const features = PublicStateWinFeatures.buildPublicStateWinFeatures(publicObservation);
      trainingRollouts.push({
        provenance: { kind: 'engine_self_play', historicalWinnerLabel: false, humanActionLabels: false },
        complete: true,
        terminal: true,
        outcome,
        policyId: joinedAliasRuntimeOwnPolicyIdentity.id,
        policyVersion: joinedAliasRuntimeOwnPolicyIdentity.version,
        policyConfigSha256: joinedAliasRuntimeOwnPolicyIdentity.configSha256,
        simulatorVersion: plannerSimulatorIdentity.version,
        deterministicNoLuck: true,
        initialStateCluster: cluster,
        initialStateSha256,
        initialStateSnapshot: snapshot,
        stateFeaturesSha256: WprLearning.digest(features),
        features,
        rolloutFeatureProviderIdentity: joinedAliasRuntimeFeatureProviderIdentity,
        rolloutFeatureProviderIdentitySha256: joinedAliasRuntimeFeatureProviderIdentitySha256,
        populationContractSha256: verifiedDomain.sha256,
        populationId: domain.populationId,
        matchMode: domain.matchMode,
        controllerCounts: joinedAliasControllerCounts,
        startingAliveCounts: joinedAliasStartingAliveCounts
      });
    }
  }
  const model = WprLearning.trainWpr({
    rollouts: trainingRollouts,
    featureNames: PublicStateWinFeatures.PUBLIC_STATE_WIN_FEATURE_NAMES,
    policyId: joinedAliasRuntimeOwnPolicyIdentity.id,
    policyVersion: joinedAliasRuntimeOwnPolicyIdentity.version,
    policyConfigSha256: joinedAliasRuntimeOwnPolicyIdentity.configSha256,
    epochs: 120,
    learningRate: 0.05,
    lambda: 0.01
  });
  const calibration = WprPopulation.fitWprPopulationCalibration({
    model,
    trainingRollouts,
    domainContract: domain,
    method: 'platt',
    trainingOptions: { epochs: 120, learningRate: 0.05, lambda: 0.01 }
  });
  return WprPopulation.bindWprModelToPopulation({
    model,
    trainingRollouts,
    domainContract: domain,
    calibration
  });
}
const joinedAliasResponseRef = 'fixture://r558/strategic-wpr-source-response';
const joinedAliasResponseSha256 = WprLearning.digest({
  responseRef: joinedAliasResponseRef,
  fixture: 'same-response-source-worlds'
});
const joinedAliasProjectionWorlds = joinedAliasWprWorlds.map(world => ({
  ...world,
  evidenceRef: joinedAliasResponseRef,
  evidenceSha256: joinedAliasResponseSha256
}));
const joinedAliasProjection = {
  schema: 'veyra.opponent_runtime_state_features.v1.12.0',
  provider: plannerBeliefIdentity,
  sourceEvidence: {
    source: 'synthetic_r558_source_response_fixture',
    responseRef: joinedAliasResponseRef,
    responseCursor: {
      sinceLogId: 3,
      lastLogId: 5,
      status: 'contiguous_response_batch_only',
      contiguous: true
    },
    evidenceClass: 'observed_context',
    sha256: joinedAliasResponseSha256,
    evidenceRefs: []
  },
  decisionPointIdentity: plannerDecisionPoint,
  decisionPointReady: true,
  wprReady: true,
  decisionCursor: plannerDecisionPoint.decisionCursor,
  decisionCursorSha256: WprLearning.digest(plannerDecisionPoint.decisionCursor),
  coverage: {
    worldCount: joinedAliasProjectionWorlds.length,
    theoreticalWorldCount: joinedAliasProjectionWorlds.length + 1,
    worldsComplete: false,
    worldEnumerationStatus: 'incomplete_product_not_enumerated',
    worldsOmitted: 1
  },
  worldObservations: joinedAliasProjectionWorlds.map(worldIdentity => ({
    schema: 'veyra.opponent_runtime_state.world_observation.r558.v1',
    worldIdentity,
    decisionPointIdentity: plannerDecisionPoint,
    observationCursor: plannerDecisionPoint.decisionCursor,
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false,
    knownnessMap: joinedAliasKnownnessMap,
    knownnessSha256: joinedAliasKnownnessSha256,
    publicStateObservation: {
      schema: 'veyra.wpr.r558.public_state_value_observation_binding.v1',
      observation: joinedAliasPublicStateObservation,
      worldStateSha256: worldIdentity.worldStateSha256,
      knownnessSha256: joinedAliasKnownnessSha256,
      sourceResponseRef: joinedAliasResponseRef,
      sourceResponseSha256: joinedAliasResponseSha256,
      decisionPointIdentity: plannerDecisionPoint,
      observationCursor: plannerDecisionPoint.decisionCursor,
      featureCutoff: 'pre_action_exclusive',
      postDecisionOutcomeIncluded: false
    },
    features: [
      {
        field: 'self_hp_fraction',
        value: 0.65,
        knownness: 'observed_value',
        evidenceClass: 'observed_context',
        temporalScope: 'current_decision_state'
      },
      {
        field: 'opponent_pressure',
        value: 0.4,
        knownness: 'observed_value',
        evidenceClass: 'observed_context',
        temporalScope: 'current_decision_state'
      }
    ]
  }))
};
const joinedAliasModelBundles = plannerPolicies.map((policy, index) => ({
  id: 'r558-strategic-wpr-model-' + index,
  boundModel: makeJoinedAliasBoundModel(policy, index)
}));
assert.throws(() => WprInference.createTrustedWprBeliefProjectionEvaluator({
  modelBundles: joinedAliasModelBundles.map(bundle => ({
    ...bundle,
    featureProvider: () => ({ forged: true })
  })),
  simulatorIdentity: plannerSimulatorIdentity
}), error => error.code === 'WPR_RUNTIME_SCHEMA_INVALID',
'a trusted model bundle cannot inject an arbitrary feature-provider callback');
const joinedAliasTrustedWprSession = WprInference.createTrustedWprBeliefProjectionEvaluator({
  modelBundles: joinedAliasModelBundles,
  simulatorIdentity: plannerSimulatorIdentity
});
assert.equal(WprInference.isTrustedWprBeliefProjectionEvaluatorSession(joinedAliasTrustedWprSession), true);
const joinedAliasTrustedWprResult = joinedAliasTrustedWprSession.evaluate(joinedAliasProjection);
assert.equal(WprInference.isTrustedWprBeliefProjectionResult(joinedAliasTrustedWprResult), true);
assert.equal(joinedAliasTrustedWprResult.worldPolicyGridComplete, true);
assert.equal(joinedAliasTrustedWprResult.worldInventory.complete, false);
assert.equal(joinedAliasTrustedWprResult.stateWorldCount, 1);
assert.equal(joinedAliasTrustedWprResult.worldIdCount, 2);
assert.equal(joinedAliasTrustedWprResult.opponentPolicyCount, 2);
assert.equal(joinedAliasTrustedWprResult.probabilitiesAssigned, false);
assert.equal(joinedAliasTrustedWprResult.worldLikelihoodsAssigned, false);
assert.equal(joinedAliasTrustedWprResult.qualification,
  'not_qualified_without_independent_source_bound_wpr_evaluation_and_integrated_match_quality_validation');
const forgedJoinedAliasProjection = structuredClone(joinedAliasProjection);
forgedJoinedAliasProjection.worldObservations[0].publicStateObservation.observation.units[0].hp = 1;
assert.throws(() => joinedAliasTrustedWprSession.evaluate(forgedJoinedAliasProjection),
  error => error.code === 'WPR_RUNTIME_PUBLIC_STATE_OBSERVATION_DIGEST_MISMATCH',
  'the bound public-state value observation cannot be changed without changing its source-world identity');
const wrongTrustedProjectionSchema = {
  ...joinedAliasProjection,
  schema: 'veyra.opponent_runtime_state_features.v1.11.0'
};
assert.throws(() => joinedAliasTrustedWprSession.evaluate(wrongTrustedProjectionSchema),
  error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
  'trusted model sessions require the R558 v1.12 world-bound public-state contract');
const joinedAliasDecision = chooseFromPlannerCells(joinedAliasPlannerCells, null, {
  session: joinedAliasTrustedWprSession,
  projection: joinedAliasProjection
});
assert.equal(joinedAliasDecision.stateWpr.status, 'aligned_conditional_world_wpr');
assert.equal(joinedAliasDecision.stateWpr.stateWorldCount, 1,
  'trusted WPR reports semantic materializations, not source-ID count');
assert.equal(joinedAliasDecision.stateWpr.worldIdCount, 2);
assert.equal(joinedAliasDecision.stateWpr.opponentPolicyCount, 2);
assert.equal(joinedAliasDecision.stateWpr.expectedCellCount, 4);
assert.equal(joinedAliasDecision.stateWpr.completedCellCount, 4);
assert.equal(joinedAliasDecision.stateWpr.worldKnownness.length, 2);
assert.equal(joinedAliasDecision.stateWpr.predictions.length, 4);
assert.equal(joinedAliasDecision.stateWpr.probability, null);
assert.equal(joinedAliasDecision.stateWpr.probabilitiesAssigned, false);
assert.equal(joinedAliasDecision.stateWpr.worldLikelihoodsAssigned, false);
assert.equal(joinedAliasDecision.stateWpr.liveSubmissionAuthorized, false);
assert.equal(joinedAliasDecision.chosenAction, null,
  'WPR diagnostics do not override Strategic Move world-diversity abstention');
assert.equal(joinedAliasDecision.chosenScore, null);
assert.throws(() => chooseFromPlannerCells(joinedAliasPlannerCells, null, {
  session: { ...joinedAliasTrustedWprSession },
  projection: joinedAliasProjection
}), error => error.code === 'WPR_RUNTIME_TRUSTED_EVALUATOR_SESSION_REQUIRED',
'a copied evaluator-shaped object cannot enter the Strategic Move consumer');
assert.throws(() => chooseFromPlannerCells(joinedAliasPlannerCells, null, {
  session: joinedAliasTrustedWprSession,
  projection: { ...joinedAliasProjection, wprReady: false }
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
'a source-unready #823 projection cannot enter even a trusted model session');
