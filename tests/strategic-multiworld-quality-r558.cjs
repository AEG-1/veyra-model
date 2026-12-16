'use strict';

const assert = require('node:assert/strict');
const Quality = require('../training/evaluation/strategic_multiworld_quality.js');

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
  id: 'planner-utility-v1', version: '1.0.0',
  configSha256: digest('7'), sourceSha256: digest('c')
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
  const effectiveK = Math.min(requestedK, candidateCount);
  function expectedDcg(ordered, scores) {
    let total = 0;
    for (let start = 0; start < ordered.length && start < effectiveK;) {
      let end = start + 1;
      while (end < ordered.length && scores[ordered[end]] === scores[ordered[start]]) end += 1;
      const blockGain = ordered.slice(start, end)
        .reduce((sum, index) => sum + Math.pow(2, relevance[index]) - 1, 0) / (end - start);
      for (let position = start; position < Math.min(end, effectiveK); position += 1) {
        total += blockGain / Math.log2(position + 2);
      }
      start = end;
    }
    return total;
  }
  const dcg = expectedDcg(predicted.ordered, predictedValues);
  const idcg = expectedDcg(reference.ordered, referenceValues);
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

function robustChoiceOracle(cells, candidateCount, valuesForCell) {
  const candidates = Array.from({ length: candidateCount }, (_, candidateIndex) => ({
    candidateHandle: 'candidate:' + candidateIndex,
    candidateIndex,
    worstCaseUtility: Infinity,
    worstCaseRegret: -Infinity,
    rankRange: { worst: -Infinity }
  }));
  for (const cell of cells) {
    const values = valuesForCell(cell);
    if (!Array.isArray(values) || values.length !== candidateCount
        || values.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
      throw new Error('oracle requires one finite value per candidate and cell');
    }
    const bestUtility = Math.max(...values);
    // Competition rank is one plus the number of candidates with a strictly
    // greater value. This is an independent O(C^2) oracle, with no per-cell sort.
    const ranks = values.map(value => 1 + values.reduce((count, other) => count + Number(other > value), 0));
    for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
      const candidate = candidates[candidateIndex];
      candidate.worstCaseUtility = Math.min(candidate.worstCaseUtility, values[candidateIndex]);
      candidate.worstCaseRegret = Math.max(candidate.worstCaseRegret, bestUtility - values[candidateIndex]);
      candidate.rankRange.worst = Math.max(candidate.rankRange.worst, ranks[candidateIndex]);
    }
  }
  candidates.sort((a, b) => b.worstCaseUtility - a.worstCaseUtility
    || a.worstCaseRegret - b.worstCaseRegret
    || a.rankRange.worst - b.rankRange.worst
    || a.candidateIndex - b.candidateIndex);
  let previous = null;
  let robustOrderRank = 0;
  const rankedCandidates = candidates.map((row, index) => {
    if (previous === null || row.worstCaseUtility !== previous.worstCaseUtility
        || row.worstCaseRegret !== previous.worstCaseRegret
        || row.rankRange.worst !== previous.rankRange.worst) {
      robustOrderRank = index + 1;
    }
    previous = row;
    return { ...row, robustOrderRank };
  });
  const first = rankedCandidates[0];
  const leaders = rankedCandidates.filter(row => row.worstCaseUtility === first.worstCaseUtility
    && row.worstCaseRegret === first.worstCaseRegret
    && row.rankRange.worst === first.rankRange.worst);
  return {
    candidates: rankedCandidates,
    leaders,
    unique: leaders.length === 1,
    leader: leaders.length === 1 ? leaders[0] : null
  };
}
function robustChoiceAssessmentOracle(evaluatedChoiceSummary, referenceAggregate) {
  const reference = referenceAggregate.leader;
  const evaluatedCandidateHandle = evaluatedChoiceSummary.unique
    ? evaluatedChoiceSummary.leader.candidateHandle : null;
  const evaluated = evaluatedCandidateHandle === null ? null
    : referenceAggregate.candidates.find(row => row.candidateHandle === evaluatedCandidateHandle) || null;
  const comparable = Boolean(evaluated && reference);
  return {
    status: !evaluated ? 'evaluated_choice_withheld'
      : !referenceAggregate.unique ? 'reference_robust_tie' : 'evaluated',
    evaluatedChoiceStatus: evaluatedChoiceSummary.unique ? 'unique_robust_choice' : 'withheld_robust_tie',
    evaluatedChoiceLeaderCandidateHandles: evaluatedChoiceSummary.leaders
      .map(row => row.candidateHandle).sort(),
    evaluatedChoiceTieCount: evaluatedChoiceSummary.unique ? 0 : evaluatedChoiceSummary.leaders.length,
    evaluatedCandidateHandle,
    referenceCandidateHandle: reference?.candidateHandle ?? null,
    referenceLeaderCandidateHandles: referenceAggregate.leaders.map(row => row.candidateHandle).sort(),
    agreement: comparable ? evaluatedCandidateHandle === reference.candidateHandle : null,
    evaluatedCandidateRobustOrderRank: evaluated?.robustOrderRank ?? null,
    evaluatedCandidateWorstCaseReferenceUtility: evaluated?.worstCaseUtility ?? null,
    referenceWorstCaseUtility: reference?.worstCaseUtility ?? null,
    worstCaseUtilityGap: comparable ? reference.worstCaseUtility - evaluated.worstCaseUtility : null,
    evaluatedCandidateWorstCaseReferenceRegret: evaluated?.worstCaseRegret ?? null,
    referenceWorstCaseRegret: reference?.worstCaseRegret ?? null,
    worstCaseRegretGap: comparable ? evaluated.worstCaseRegret - reference.worstCaseRegret : null,
    evaluatedCandidateWorstReferenceRank: evaluated?.rankRange.worst ?? null,
    referenceWorstRank: reference?.rankRange.worst ?? null,
    worstCaseRankGap: comparable ? evaluated.rankRange.worst - reference.rankRange.worst : null
  };
}
function makeFixtures(values = plannerUtilities, referenceValues = referenceUtilities,
  candidateCount = decisionPoint.candidateCount, legacyV2UnboundPlanner = false) {
  const candidateHandles = Array.from({ length: candidateCount }, (_, index) => 'candidate:' + index);
  // Each fixture owns its identity object: negative schema tests mutate one
  // cell to prove fail-closed behavior and must not contaminate later fixtures.
  const fixturePlannerUtilityEvaluatorIdentity = legacyV2UnboundPlanner
    ? {
      id: plannerUtilityEvaluatorIdentity.id,
      version: plannerUtilityEvaluatorIdentity.version,
      configSha256: plannerUtilityEvaluatorIdentity.configSha256
    }
    : { ...plannerUtilityEvaluatorIdentity };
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
          trajectorySha256,
          ...(legacyV2UnboundPlanner ? {} : {
            terminalOutcome: {
              schema: 'veyra.r824.continuation_terminal_outcome.v1',
              rootActorSide: 'ally',
              winnerSide: 'ally',
              outcome: 'policy_side_win',
              terminalStateSha256: finalStateSha256
            },
            continuationReceipt: {
              schema: 'synthetic-unit-fixture-only'
            },
            continuationReceiptStatus: 'issued',
            continuationReceiptUnavailableReason: null
          })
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
        utilityEvaluatorIdentity: fixturePlannerUtilityEvaluatorIdentity,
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
    utilityEvaluatorIdentity: fixturePlannerUtilityEvaluatorIdentity,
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
    schema: legacyV2UnboundPlanner ? Quality.PLANNER_SCHEMA : Quality.R824_PRODUCER_SCHEMA,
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
      ablationOf: fixturePlannerUtilityEvaluatorIdentity,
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

// Preserve the historical R558 v2 three-field utility identity exactly. Ranking
// and selected-candidate severity remain available, but an independent
// implementation-source comparison cannot be claimed when that digest is
// absent. The source-bound R824 v3 fixture above retains the full metric.
const legacyV2Fixtures = makeFixtures(
  plannerUtilities, referenceUtilities, decisionPoint.candidateCount, true
);
const legacyV2Result = Quality.evaluateStrategicMultiWorldQuality(legacyV2Fixtures);
assert.equal(legacyV2Fixtures.multiWorldEvaluation.schema, Quality.PLANNER_SCHEMA);
assert.deepEqual(Object.keys(legacyV2Fixtures.multiWorldEvaluation.worldCells[0].utilityEvaluatorIdentity).sort(),
  ['configSha256', 'id', 'version'],
  'legacy R558 v2 cells retain the original three-field utility identity');
assert.deepEqual(Object.keys(legacyV2Fixtures.plannerResult.multiWorldPlanner.utilityEvaluatorIdentity).sort(),
  ['configSha256', 'id', 'version'],
  'legacy R558 v2 planner summary retains the original three-field utility identity');
assert.equal(legacyV2Result.ranking.metric, 'NDCG@k',
  'legacy v2 input retains ordinary per-cell ranking evaluation');
assert.equal(legacyV2Result.selectedCandidate.status, 'evaluated_robust_choice',
  'legacy v2 input retains its conditional selected-candidate severity metrics');
assert.equal(legacyV2Result.robustChoiceAssessment.status,
  'withheld_planner_implementation_source_unavailable',
  'legacy v2 must not claim independent maximin-choice agreement without planner source identity');
assert.equal(legacyV2Result.robustChoiceAssessment.agreement, null);
assert.equal(legacyV2Result.comparisonEvaluations.evaluators[0].robustChoiceAssessment.status, 'evaluated',
  'separately source-bound baseline/ablation evaluators retain their own independent-reference comparisons');

const mislabeledLegacySourceBound = makeFixtures(
  plannerUtilities, referenceUtilities, decisionPoint.candidateCount, true
);
mislabeledLegacySourceBound.multiWorldEvaluation.worldCells[0].utilityEvaluatorIdentity.sourceSha256 =
  plannerUtilityEvaluatorIdentity.sourceSha256;
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(mislabeledLegacySourceBound),
  /utilityEvaluatorIdentity must contain exactly: configSha256, id, version/,
  'a four-field identity must not be smuggled under the legacy R558 v2 schema');

const missingR824UtilitySource = makeFixtures();
const preservedPlannerUtilitySourceSha256 = plannerUtilityEvaluatorIdentity.sourceSha256;
delete missingR824UtilitySource.multiWorldEvaluation.worldCells[0].utilityEvaluatorIdentity.sourceSha256;
assert.equal(plannerUtilityEvaluatorIdentity.sourceSha256, preservedPlannerUtilitySourceSha256,
  'mutating a negative fixture must not mutate the canonical planner evaluator identity');
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(missingR824UtilitySource),
  /utilityEvaluatorIdentity must contain exactly: configSha256, id, sourceSha256, version/,
  'R824 v3 source-bound producer input must require its implementation digest');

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
const plannerCellsForRobustOracle=fixtures.multiWorldEvaluation.worldCells;
const referenceByCell=new Map(fixtures.referenceEvaluation.worldCells.map(cell=>[cell.worldId+'\u0000'+cell.opponentPolicyIdentity.id,cell]));
const referenceRobustOracle=robustChoiceOracle(plannerCellsForRobustOracle,decisionPoint.candidateCount,cell=>
  referenceByCell.get(cell.worldId+'\u0000'+cell.opponentPolicyIdentity.id).candidateReferences.map(row=>row.utility));
const plannerRobustOracle=robustChoiceOracle(plannerCellsForRobustOracle,decisionPoint.candidateCount,cell=>
  cell.candidateOutcomes.map(row=>row.utility));
const expectedPlannerRobust=robustChoiceAssessmentOracle(plannerRobustOracle,referenceRobustOracle);
for(const key of Object.keys(expectedPlannerRobust))assert.deepEqual(result.robustChoiceAssessment[key],expectedPlannerRobust[key],key);
assert.equal(result.robustChoiceAssessment.metric,'independent_reference_maximin_choice_agreement');
assert.equal(result.robustChoiceAssessment.aggregation,
  'maximin_reference_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells');
assert.equal(result.robustChoiceAssessment.agreement,false);
assert.equal(result.robustChoiceAssessment.referenceCandidateHandle,'candidate:1');
assert.equal(result.robustChoiceAssessment.worstCaseRegretGap,1);
assert.equal(result.robustChoiceAssessment.probabilitiesAssigned,false);
assert.equal(result.robustChoiceAssessment.worldLikelihoodsAssigned,false);
const baselineTieFixtures = makeFixtures();
baselineTieFixtures.comparisonEvaluations[0].worldCells.forEach((cell, cellIndex) => {
  const cellWinner = cellIndex % decisionPoint.candidateCount;
  cell.candidateScores.forEach(row => {
    row.score = row.candidateHandle === 'candidate:' + cellWinner ? 10 : 0;
  });
});
const baselineTieResult = Quality.evaluateStrategicMultiWorldQuality(baselineTieFixtures);
const baselineTieAssessment = baselineTieResult.comparisonEvaluations.evaluators[0].robustChoiceAssessment;
assert.equal(baselineTieAssessment.evaluatedChoiceStatus, 'withheld_robust_tie');
assert.equal(baselineTieAssessment.evaluatedChoiceTieCount, 3);
assert.deepEqual(baselineTieAssessment.evaluatedChoiceLeaderCandidateHandles,
  ['candidate:0', 'candidate:1', 'candidate:2']);
for(let index=0;index<fixtures.comparisonEvaluations.length;index++){
  const evaluator=fixtures.comparisonEvaluations[index];
  const comparisonResult=result.comparisonEvaluations.evaluators[index];
  const cellsByKey=new Map(evaluator.worldCells.map(cell=>[cell.worldId+'\u0000'+cell.opponentPolicyIdentity.id,cell]));
  const oracle=robustChoiceOracle(plannerCellsForRobustOracle,decisionPoint.candidateCount,cell=>
    cellsByKey.get(cell.worldId+'\u0000'+cell.opponentPolicyIdentity.id).candidateScores.map(row=>row.score));
  const expected=robustChoiceAssessmentOracle(oracle,referenceRobustOracle);
  for(const key of Object.keys(expected))assert.deepEqual(comparisonResult.robustChoiceAssessment[key],expected[key],evaluator.kind+' '+key);
}
const sameChoiceFixtures=makeFixtures(plannerUtilities,plannerUtilities);
const sameChoiceResult=Quality.evaluateStrategicMultiWorldQuality(sameChoiceFixtures);
assert.equal(sameChoiceResult.robustChoiceAssessment.agreement,true);
assert.equal(sameChoiceResult.robustChoiceAssessment.referenceCandidateHandle,'candidate:0');
const referenceTieValues = Array.from({ length: 4 }, () => [1, 1, 1]);
const referenceTiePlannerValues = Array.from({ length: 4 }, () => [0, 0, 10]);
const referenceTieFixtures = makeFixtures(referenceTiePlannerValues, referenceTieValues);
const referenceTieResult = Quality.evaluateStrategicMultiWorldQuality(referenceTieFixtures);
assert.equal(referenceTieResult.selectedCandidate.candidateHandle, 'candidate:2');
assert.equal(referenceTieResult.robustChoiceAssessment.status, 'reference_robust_tie');
assert.equal(referenceTieResult.robustChoiceAssessment.referenceCandidateHandle, null);
assert.equal(referenceTieResult.robustChoiceAssessment.referenceLeaderTieCount, 3);
assert.deepEqual(referenceTieResult.robustChoiceAssessment.referenceLeaderCandidateHandles,
  ['candidate:0', 'candidate:1', 'candidate:2']);
assert.equal(referenceTieResult.robustChoiceAssessment.evaluatedCandidateRobustOrderRank, 1,
  'all candidates tied on the primary robust criteria must share competition rank 1');
assert.equal(referenceTieResult.robustChoiceAssessment.agreement, null);

const referenceSecondaryTieFixtures = makeFixtures(
  Array.from({ length: 4 }, () => [0, 0, 10, 0]),
  Array.from({ length: 4 }, () => [5, 4, 4, 3]),
  4
);
const referenceSecondaryTieResult = Quality.evaluateStrategicMultiWorldQuality(referenceSecondaryTieFixtures);
assert.equal(referenceSecondaryTieResult.robustChoiceAssessment.evaluatedCandidateHandle, 'candidate:2');
assert.equal(referenceSecondaryTieResult.robustChoiceAssessment.referenceCandidateHandle, 'candidate:0');
assert.equal(referenceSecondaryTieResult.robustChoiceAssessment.evaluatedCandidateRobustOrderRank, 2,
  'candidates tied below the reference leader must share competition rank 2, not receive arbitrary index ranks');
assert.equal(referenceSecondaryTieResult.robustChoiceAssessment.referenceLeaderTieCount, 1);
assert.equal(referenceSecondaryTieResult.robustChoiceAssessment.agreement, false);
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
  /distinct identity, configuration and implementation source/);

const sharedImplementation = makeFixtures();
const separatelyNamedReference = {
  ...sharedImplementation.referenceEvaluation.referenceEvaluatorIdentity,
  id: 'independent-reference-different-id',
  version: 'different-version',
  configSha256: digest('e'),
  sourceSha256: plannerUtilityEvaluatorIdentity.sourceSha256
};
sharedImplementation.referenceEvaluation.referenceEvaluatorIdentity = separatelyNamedReference;
sharedImplementation.referenceEvaluation.worldCells.forEach(cell => {
  cell.referenceEvaluatorIdentity = separatelyNamedReference;
});
assert.throws(() => Quality.evaluateStrategicMultiWorldQuality(sharedImplementation),
  /distinct identity, configuration and implementation source/,
  'a new ID/configuration cannot make the same utility implementation an independent reference');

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

// Swapping the identities of two equally scored candidates must not change
// NDCG. Their reference gains are different, so this detects any hidden
// candidate-index tie-break in the predicted ranking.
const permutedTiePlannerValues = plannerUtilities.map(values => values.slice());
permutedTiePlannerValues[0] = [10, 10, 5];
const permutedTieReferenceValues = referenceUtilities.map(values => values.slice());
permutedTieReferenceValues[0] = [3, 1, 2];
const permutedTieResult = Quality.evaluateStrategicMultiWorldQuality({
  ...makeFixtures(permutedTiePlannerValues, permutedTieReferenceValues),
  k: 2
});
assert.equal(predictedTieCell.ndcgAtK, permutedTieResult.ranking.perCell[0].ndcgAtK,
  'NDCG must be invariant when candidate enumeration swaps members of an equal-score predicted tie');

// Exercise a predicted tie block that straddles @k: only one of the tied
// candidates occupies the final included position, so its expected gain must
// average over the entire tie block, not depend on whichever candidate index
// happens to be sorted first.
const cutoffTiePlannerValues = plannerUtilities.map(values => values.slice());
cutoffTiePlannerValues[0] = [10, 8, 8];
const cutoffTieReferenceValues = referenceUtilities.map(values => values.slice());
cutoffTieReferenceValues[0] = [0, 3, 2];
const cutoffTieResult = Quality.evaluateStrategicMultiWorldQuality({
  ...makeFixtures(cutoffTiePlannerValues, cutoffTieReferenceValues),
  k: 2
});
const permutedCutoffTieReferenceValues = referenceUtilities.map(values => values.slice());
permutedCutoffTieReferenceValues[0] = [0, 2, 3];
const permutedCutoffTieResult = Quality.evaluateStrategicMultiWorldQuality({
  ...makeFixtures(cutoffTiePlannerValues, permutedCutoffTieReferenceValues),
  k: 2
});
assert.equal(cutoffTieResult.ranking.perCell[0].ndcgAtK,
  permutedCutoffTieResult.ranking.perCell[0].ndcgAtK,
  'NDCG cutoff must average a tied block that crosses @k before and after candidate permutation');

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
  const differentialReferenceByCell = new Map(differentialFixtures.referenceEvaluation.worldCells.map(cell =>
    [cell.worldId + '\\u0000' + cell.opponentPolicyIdentity.id, cell]));
  const differentialReferenceRobust = robustChoiceOracle(differentialFixtures.multiWorldEvaluation.worldCells,
    candidateCount, cell => differentialReferenceByCell.get(
      cell.worldId + '\\u0000' + cell.opponentPolicyIdentity.id
    ).candidateReferences.map(row => row.utility));
  const differentialPlannerRobust = robustChoiceOracle(differentialFixtures.multiWorldEvaluation.worldCells,
    candidateCount, cell => cell.candidateOutcomes.map(row => row.utility));
  const differentialExpected = robustChoiceAssessmentOracle(
    differentialPlannerRobust, differentialReferenceRobust);
  for (const key of Object.keys(differentialExpected)) {
    assert.deepEqual(differentialResult.robustChoiceAssessment[key], differentialExpected[key],
      'planner/reference robust choice must match the independent oracle at ' + candidateCount + ' candidates: ' + key);
  }
  for (let comparisonIndex = 0; comparisonIndex < differentialFixtures.comparisonEvaluations.length; comparisonIndex += 1) {
    const evaluator = differentialFixtures.comparisonEvaluations[comparisonIndex];
    const evaluatorByCell = new Map(evaluator.worldCells.map(cell =>
      [cell.worldId + '\\u0000' + cell.opponentPolicyIdentity.id, cell]));
    const evaluatorRobust = robustChoiceOracle(differentialFixtures.multiWorldEvaluation.worldCells,
      candidateCount, cell => evaluatorByCell.get(
        cell.worldId + '\\u0000' + cell.opponentPolicyIdentity.id
      ).candidateScores.map(row => row.score));
    const evaluatorExpected = robustChoiceAssessmentOracle(evaluatorRobust, differentialReferenceRobust);
    const evaluatorActual = differentialResult.comparisonEvaluations.evaluators[comparisonIndex].robustChoiceAssessment;
    for (const key of Object.keys(evaluatorExpected)) {
      assert.deepEqual(evaluatorActual[key], evaluatorExpected[key],
        evaluator.kind + '/reference robust choice must match oracle at ' + candidateCount + ' candidates: ' + key);
    }
  }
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
assert.equal(tieResult.robustChoiceAssessment.status, 'evaluated_choice_withheld');
assert.equal(tieResult.robustChoiceAssessment.evaluatedCandidateHandle, null);
assert.equal(tieResult.robustChoiceAssessment.agreement, null);
assert.equal(tieResult.robustChoiceAssessment.evaluatedChoiceStatus, 'withheld_robust_tie');
assert.equal(tieResult.robustChoiceAssessment.evaluatedChoiceTieCount, 3);
assert.deepEqual(tieResult.robustChoiceAssessment.evaluatedChoiceLeaderCandidateHandles,
  ['candidate:0', 'candidate:1', 'candidate:2']);
assert.equal(tieFixtures.plannerResult.chosenAction, null);
