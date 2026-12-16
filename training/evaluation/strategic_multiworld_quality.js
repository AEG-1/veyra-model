'use strict';

const PLANNER_SCHEMA = 'veyra.strategic_move.multi_world_policy_evaluation.r558.v2';
// R824 emits this concrete world-cell envelope. The Strategic Move consumer
// also accepts its native producer schema so source identities are validated
// on the real maintained output rather than a fixture-rewritten copy.
const R824_PRODUCER_SCHEMA = 'veyra.strategic_move.multi_world_policy_evaluation.r558.v3';
const REFERENCE_SCHEMA = 'veyra.strategic_move.independent_multi_world_reference.r558.v1';
const COMPARISON_SCHEMA = 'veyra.strategic_move.multi_world_comparison_evaluation.r558.v1';
const RESULT_SCHEMA = 'veyra.strategic_move.multi_world_quality_report.r558.v3';
const SHA256_RE = /^[a-f0-9]{64}$/i;
const WORLD_EVIDENCE_CLASSES = new Set([
  'observed_context', 'cross_source_inference', 'historical_inference', 'simulator_assumption'
]);

function fail(message, code = 'STRATEGIC_MULTI_WORLD_QUALITY_INVALID') {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function isRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function exactKeys(value, keys, label) {
  if (!isRecord(value)) fail(label + ' must be a plain object');
  const actual = Object.keys(value).sort();
  const expected = keys.slice().sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    fail(label + ' must contain exactly: ' + expected.join(', '));
  }
}

function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a non-empty string');
  return value.trim();
}

function digest(value, label, nullable = false) {
  if (nullable && value === null) return null;
  if (typeof value !== 'string' || !SHA256_RE.test(value)) {
    fail(label + ' must be a 64-character SHA-256 digest' + (nullable ? ' or null' : ''));
  }
  return value.toLowerCase();
}

function finite(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(label + ' must be finite');
  return value;
}

function integer(value, label, minimum, maximum) {
  if (!Number.isSafeInteger(value) || value < minimum || (maximum != null && value > maximum)) {
    fail(label + ' must be a safe integer in [' + minimum + ',' + (maximum == null ? '∞' : maximum) + ']');
  }
  return value;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!isRecord(value)) return value;
  const result = {};
  for (const key of Object.keys(value).sort()) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) fail('accessor properties are not accepted in evaluation inputs');
    result[key] = canonicalize(descriptor.value);
  }
  return result;
}

function canonical(value) {
  return JSON.stringify(canonicalize(value));
}

function same(left, right) {
  return canonical(left) === canonical(right);
}

function normalizeDecisionPoint(value, label) {
  exactKeys(value, [
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ], label);
  if (value.schema !== 'veyra.strategic_move.decision_point_identity.r558.v1') {
    fail(label + '.schema is unsupported');
  }
  const cursor = value.decisionCursor;
  exactKeys(cursor, ['turnNo', 'actionIndex', 'eventOrder'], label + '.decisionCursor');
  return {
    schema: value.schema,
    actorId: text(value.actorId, label + '.actorId'),
    side: text(value.side, label + '.side'),
    decisionCursor: {
      turnNo: integer(cursor.turnNo, label + '.decisionCursor.turnNo', 1),
      actionIndex: integer(cursor.actionIndex, label + '.decisionCursor.actionIndex', 0),
      eventOrder: integer(cursor.eventOrder, label + '.decisionCursor.eventOrder', 0)
    },
    rootStateSha256: digest(value.rootStateSha256, label + '.rootStateSha256'),
    candidateSetSha256: digest(value.candidateSetSha256, label + '.candidateSetSha256'),
    candidateCount: integer(value.candidateCount, label + '.candidateCount', 2, 512)
  };
}

function normalizeIdentity(value, keys, label) {
  exactKeys(value, keys, label);
  const result = { id: text(value.id, label + '.id'), version: text(value.version, label + '.version') };
  result.configSha256 = digest(value.configSha256, label + '.configSha256');
  if (keys.includes('sourceSha256')) result.sourceSha256 = digest(value.sourceSha256, label + '.sourceSha256');
  return result;
}

function identityKey(value) {
  return canonical(value);
}

function normalizeCursor(value, label) {
  exactKeys(value, ['turnNo', 'actionIndex', 'eventOrder'], label);
  return {
    turnNo: integer(value.turnNo, label + '.turnNo', 1),
    actionIndex: integer(value.actionIndex, label + '.actionIndex', 0),
    eventOrder: integer(value.eventOrder, label + '.eventOrder', 0)
  };
}

function normalizeWorldCell(value, label, sourceBoundUtilityIdentity) {
  exactKeys(value, [
    'worldId', 'worldStateSha256', 'evidenceClass', 'evidenceRef', 'evidenceSha256',
    'knownnessSha256', 'beliefProviderIdentity', 'decisionCursor',
    'opponentPolicyIdentity', 'simulatorIdentity', 'utilityEvaluatorIdentity',
    'horizonPlies', 'candidateOutcomes'
  ], label);
  if (!WORLD_EVIDENCE_CLASSES.has(value.evidenceClass)) fail(label + '.evidenceClass is unsupported');
  const evidenceRef = text(value.evidenceRef, label + '.evidenceRef');
  const synthetic = value.evidenceClass === 'simulator_assumption' && evidenceRef.startsWith('fixture://');
  const knownnessSha256 = digest(value.knownnessSha256, label + '.knownnessSha256', true);
  if (knownnessSha256 === null && !synthetic) fail(label + '.knownnessSha256 may be null only for an explicit synthetic fixture');
  if (knownnessSha256 !== null && synthetic) fail(label + ' synthetic fixtures cannot claim an upstream knownness digest');
  if (!Array.isArray(value.candidateOutcomes) || value.candidateOutcomes.length < 2) {
    fail(label + '.candidateOutcomes must contain every root candidate');
  }
  return {
    worldId: text(value.worldId, label + '.worldId'),
    worldStateSha256: digest(value.worldStateSha256, label + '.worldStateSha256'),
    evidenceClass: value.evidenceClass,
    evidenceRef,
    evidenceSha256: digest(value.evidenceSha256, label + '.evidenceSha256'),
    knownnessSha256,
    beliefProviderIdentity: normalizeIdentity(value.beliefProviderIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'], label + '.beliefProviderIdentity'),
    decisionCursor: normalizeCursor(value.decisionCursor, label + '.decisionCursor'),
    opponentPolicyIdentity: normalizeIdentity(value.opponentPolicyIdentity,
      ['id', 'version', 'configSha256'], label + '.opponentPolicyIdentity'),
    simulatorIdentity: normalizeIdentity(value.simulatorIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'], label + '.simulatorIdentity'),
    utilityEvaluatorIdentity: normalizeIdentity(value.utilityEvaluatorIdentity,
      sourceBoundUtilityIdentity
        ? ['id', 'version', 'configSha256', 'sourceSha256']
        : ['id', 'version', 'configSha256'],
      label + '.utilityEvaluatorIdentity'),
    horizonPlies: integer(value.horizonPlies, label + '.horizonPlies', 2, 32),
    candidateOutcomes: value.candidateOutcomes
  };
}

function normalizePlannerOutcome(value, label, candidateCount, horizonPlies, r824ProducerEnvelope = false) {
  const plannerOutcomeKeys = [
    'candidateHandle', 'utility', 'complete', 'completedPlies', 'terminal',
    'finalStateSha256', 'trajectorySha256'
  ];
  // R824 v3 keeps the strict core outcome and adds authenticated continuation
  // context. Accept exactly those documented producer fields only on v3 input;
  // legacy R558 v2 cells retain their original exact-key contract.
  exactKeys(value, r824ProducerEnvelope ? plannerOutcomeKeys.concat([
    'terminalOutcome', 'continuationReceipt', 'continuationReceiptStatus',
    'continuationReceiptUnavailableReason'
  ]) : plannerOutcomeKeys, label);
  const handle = text(value.candidateHandle, label + '.candidateHandle');
  const match = /^candidate:(0|[1-9][0-9]*)$/.exec(handle);
  const candidateIndex = match ? Number(match[1]) : -1;
  if (!Number.isSafeInteger(candidateIndex) || candidateIndex < 0 || candidateIndex >= candidateCount) {
    fail(label + '.candidateHandle is outside the verified root candidate set');
  }
  const completedPlies = integer(value.completedPlies, label + '.completedPlies', 1, horizonPlies);
  if (value.complete !== true || typeof value.terminal !== 'boolean'
      || (!value.terminal && completedPlies !== horizonPlies)) {
    fail(label + ' is not a complete rollout at its declared horizon');
  }
  return {
    candidateHandle: handle,
    candidateIndex,
    utility: finite(value.utility, label + '.utility'),
    completedPlies,
    terminal: value.terminal,
    finalStateSha256: digest(value.finalStateSha256, label + '.finalStateSha256'),
    trajectorySha256: digest(value.trajectorySha256, label + '.trajectorySha256')
  };
}

function cellKey(worldId, policy) {
  return worldId + '\u0000' + identityKey(policy);
}

function normalizeCoverage(value, label, actualCellCount) {
  exactKeys(value, ['expectedCellCount', 'completedCellCount', 'missingCellKeys', 'gridComplete'], label);
  const expectedCellCount = integer(value.expectedCellCount, label + '.expectedCellCount', 1, 256);
  const completedCellCount = integer(value.completedCellCount, label + '.completedCellCount', 0, 256);
  if (!Array.isArray(value.missingCellKeys) || value.missingCellKeys.some(key => typeof key !== 'string')) {
    fail(label + '.missingCellKeys must be a string array');
  }
  if (typeof value.gridComplete !== 'boolean' || completedCellCount !== actualCellCount
      || expectedCellCount !== completedCellCount || value.gridComplete !== true
      || value.missingCellKeys.length !== 0) {
    fail(label + ' must prove a complete enumerated world × policy grid');
  }
  return { expectedCellCount, completedCellCount, gridComplete: true };
}

function rankUtilities(values) {
  const ordered = Array.from({ length: values.length }, (_, index) => index)
    .sort((left, right) => values[right] - values[left] || left - right);
  const ranks = new Array(values.length);
  let aheadCount = 0;
  let previous = null;
  let competitionRank = 1;
  for (const index of ordered) {
    const value = values[index];
    if (previous === null || value !== previous) competitionRank = aheadCount + 1;
    ranks[index] = competitionRank;
    aheadCount += 1;
    previous = value;
  }
  return { ordered, ranks };
}


function aggregateRobustCandidateValues(cells,candidateCount,valuesForCell,label) {
  if(!Array.isArray(cells)||cells.length<1||!Number.isSafeInteger(candidateCount)||candidateCount<2||typeof valuesForCell!=='function')
    fail(label+' robust aggregation inputs are invalid');
  const perCell=cells.map(cell=>{const values=valuesForCell(cell);
    if(!Array.isArray(values)||values.length!==candidateCount||values.some(value=>typeof value!=='number'||!Number.isFinite(value)))
      fail(label+' robust aggregation must preserve one finite utility per root candidate and cell');
    return {values,ranks:rankUtilities(values).ranks,bestUtility:Math.max(...values)};});
  const rows=Array.from({length:candidateCount},(_,candidateIndex)=>{
    let worstCaseUtility=Infinity,bestCaseUtility=-Infinity,worstCaseRegret=-Infinity,bestRank=Infinity,worstRank=-Infinity;
    for(const cell of perCell){const utility=cell.values[candidateIndex],rank=cell.ranks[candidateIndex];
      worstCaseUtility=Math.min(worstCaseUtility,utility);bestCaseUtility=Math.max(bestCaseUtility,utility);
      worstCaseRegret=Math.max(worstCaseRegret,cell.bestUtility-utility);bestRank=Math.min(bestRank,rank);worstRank=Math.max(worstRank,rank);}
    return {candidateHandle:'candidate:'+candidateIndex,candidateIndex,worstCaseUtility,bestCaseUtility,worstCaseRegret,rankRange:{best:bestRank,worst:worstRank}};
  }).sort((a,b)=>b.worstCaseUtility-a.worstCaseUtility||a.worstCaseRegret-b.worstCaseRegret||a.rankRange.worst-b.rankRange.worst||a.candidateIndex-b.candidateIndex);
  let previous = null;
  let robustOrderRank = 0;
  return rows.map((row, index) => {
    if (previous === null || row.worstCaseUtility !== previous.worstCaseUtility
        || row.worstCaseRegret !== previous.worstCaseRegret
        || row.rankRange.worst !== previous.rankRange.worst) {
      robustOrderRank = index + 1;
    }
    previous = row;
    return { ...row, robustOrderRank };
  });
}

function summarizeRobustLeaders(aggregates) {
  if(!Array.isArray(aggregates)||!aggregates.length)fail('robust aggregate candidate rows are required');
  const first=aggregates[0],leaders=aggregates.filter(row=>row.worstCaseUtility===first.worstCaseUtility
    &&row.worstCaseRegret===first.worstCaseRegret&&row.rankRange.worst===first.rankRange.worst);
  return {unique:leaders.length===1,leader:leaders.length===1?leaders[0]:null,leaders};
}

function buildReferenceRobustChoiceAssessment(evaluatedChoiceSummary,referenceAggregates,label) {
  if (!evaluatedChoiceSummary || typeof evaluatedChoiceSummary !== 'object'
      || typeof evaluatedChoiceSummary.unique !== 'boolean'
      || !Array.isArray(evaluatedChoiceSummary.leaders) || evaluatedChoiceSummary.leaders.length === 0
      || evaluatedChoiceSummary.unique !== (evaluatedChoiceSummary.leaders.length === 1)) {
    fail(label + ' robust choice summary must preserve its complete leader set');
  }
  const evaluatedCandidateHandle = evaluatedChoiceSummary.unique
    ? evaluatedChoiceSummary.leader?.candidateHandle ?? null : null;
  if (evaluatedChoiceSummary.unique && evaluatedCandidateHandle === null) {
    fail(label + ' unique robust choice must identify its leader');
  }
  if (!evaluatedChoiceSummary.unique && evaluatedChoiceSummary.leader !== null) {
    fail(label + ' tied robust choice must not expose an arbitrary leader');
  }
  const evaluatedChoiceLeaderCandidateHandles = evaluatedChoiceSummary.leaders
    .map(row => row.candidateHandle).sort();
  if (new Set(evaluatedChoiceLeaderCandidateHandles).size !== evaluatedChoiceLeaderCandidateHandles.length) {
    fail(label + ' robust choice leader set contains duplicate candidates');
  }
  const reference = summarizeRobustLeaders(referenceAggregates);
  let evaluated = null;
  if (evaluatedCandidateHandle !== null) {
    if (typeof evaluatedCandidateHandle !== 'string'
        || !/^candidate:(0|[1-9][0-9]*)$/.test(evaluatedCandidateHandle)) {
      fail(label + ' robust choice candidate handle is malformed');
    }
    evaluated = referenceAggregates.find(row => row.candidateHandle === evaluatedCandidateHandle) || null;
    if (!evaluated) fail(label + ' robust choice candidate is outside the independent reference candidate set');
  }
  const leader = reference.leader;
  const comparable = Boolean(evaluated && leader);
  return {
    metric: 'independent_reference_maximin_choice_agreement',
    aggregation: 'maximin_reference_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells',
    status: !evaluated ? 'evaluated_choice_withheld' : !reference.unique ? 'reference_robust_tie' : 'evaluated',
    evaluatedChoiceStatus: evaluatedChoiceSummary.unique ? 'unique_robust_choice' : 'withheld_robust_tie',
    evaluatedChoiceLeaderCandidateHandles,
    evaluatedChoiceTieCount: evaluatedChoiceSummary.unique ? 0 : evaluatedChoiceSummary.leaders.length,
    evaluatedCandidateHandle,
    referenceCandidateHandle: leader?.candidateHandle ?? null,
    referenceLeaderCandidateHandles: reference.leaders.map(row => row.candidateHandle).sort(),
    agreement: comparable ? evaluatedCandidateHandle === leader.candidateHandle : null,
    evaluatedCandidateRobustOrderRank: evaluated?.robustOrderRank ?? null,
    evaluatedCandidateWorstCaseReferenceUtility: evaluated?.worstCaseUtility ?? null,
    referenceWorstCaseUtility: leader?.worstCaseUtility ?? null,
    worstCaseUtilityGap: comparable ? leader.worstCaseUtility - evaluated.worstCaseUtility : null,
    evaluatedCandidateWorstCaseReferenceRegret: evaluated?.worstCaseRegret ?? null,
    referenceWorstCaseRegret: leader?.worstCaseRegret ?? null,
    worstCaseRegretGap: comparable ? evaluated.worstCaseRegret - leader.worstCaseRegret : null,
    evaluatedCandidateWorstReferenceRank: evaluated?.rankRange.worst ?? null,
    referenceWorstRank: leader?.rankRange.worst ?? null,
    worstCaseRankGap: comparable ? evaluated.rankRange.worst - leader.rankRange.worst : null,
    referenceLeaderTieCount: reference.leaders.length,
    probabilitiesAssigned: false,
    worldLikelihoodsAssigned: false,
    interpretation: 'descriptive_choice_comparison_on_the_same_enumerated_cells_not_expected_utility_or_probability'
  };
}


function withholdPlannerRobustChoiceForLegacyIdentity() {
  return {
    metric: 'independent_reference_maximin_choice_agreement',
    aggregation: 'maximin_reference_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells',
    status: 'withheld_planner_implementation_source_unavailable',
    evaluatedChoiceStatus: 'not_evaluated_legacy_v2_source_unbound_planner',
    evaluatedChoiceLeaderCandidateHandles: [],
    evaluatedChoiceTieCount: null,
    evaluatedCandidateHandle: null,
    referenceCandidateHandle: null,
    referenceLeaderCandidateHandles: [],
    agreement: null,
    evaluatedCandidateRobustOrderRank: null,
    evaluatedCandidateWorstCaseReferenceUtility: null,
    referenceWorstCaseUtility: null,
    worstCaseUtilityGap: null,
    evaluatedCandidateWorstCaseReferenceRegret: null,
    referenceWorstCaseRegret: null,
    worstCaseRegretGap: null,
    evaluatedCandidateWorstReferenceRank: null,
    referenceWorstRank: null,
    worstCaseRankGap: null,
    referenceLeaderTieCount: null,
    probabilitiesAssigned: false,
    worldLikelihoodsAssigned: false,
    interpretation: 'planner implementation source is absent under the preserved legacy R558 v2 identity contract; an independent maximin choice comparison is withheld'
  };
}

// NDCG treats equal predicted scores as a tie, not as an implicit
// candidate-index ordering. Expected DCG over a uniform permutation of each
// tied score block is its mean gain multiplied by the discounts for the
// occupied positions. This is invariant to candidate enumeration and remains
// well-defined when a tied block straddles the @k cutoff.
function expectedDiscountedGainAtK(ordered, scoreValues, relevance, effectiveK) {
  let discountedGain = 0;
  for (let start = 0; start < ordered.length && start < effectiveK;) {
    let end = start + 1;
    while (end < ordered.length
        && scoreValues[ordered[end]] === scoreValues[ordered[start]]) {
      end += 1;
    }
    let meanGain = 0;
    for (let index = start; index < end; index += 1) {
      meanGain += Math.pow(2, relevance[ordered[index]]) - 1;
    }
    meanGain /= end - start;
    for (let position = start; position < Math.min(end, effectiveK); position += 1) {
      discountedGain += meanGain / Math.log2(position + 2);
    }
    start = end;
  }
  return discountedGain;
}

function prepareReferenceRanking(referenceValues, requestedK) {
  const candidateCount = referenceValues.length;
  const effectiveK = Math.min(requestedK, candidateCount);
  const reference = rankUtilities(referenceValues);
  const relevance = reference.ranks.map(rank => candidateCount === 1
    ? 1 : (candidateCount - rank) / (candidateCount - 1));
  const idealDiscountedGain = expectedDiscountedGainAtK(
    reference.ordered, referenceValues, relevance, effectiveK);
  return { ordered: reference.ordered, relevance, idealDiscountedGain, effectiveK };
}

function ndcgAtK(predictedValues, referenceRanking, requestedK) {
  const candidateCount = predictedValues.length;
  const effectiveK = Math.min(requestedK, candidateCount);
  if (!isRecord(referenceRanking) || referenceRanking.ordered.length !== candidateCount
      || referenceRanking.effectiveK !== effectiveK) {
    fail('precomputed independent reference ranking must match the exact candidate set and NDCG cutoff');
  }
  const predicted = rankUtilities(predictedValues);
  const dcg = expectedDiscountedGainAtK(
    predicted.ordered, predictedValues, referenceRanking.relevance, effectiveK);
  return {
    ndcg: referenceRanking.idealDiscountedGain === 0
      ? 1 : dcg / referenceRanking.idealDiscountedGain,
    effectiveK
  };
}

function compareRankingAgreement(predictedValues, referenceValues) {
  if (!Array.isArray(predictedValues) || !Array.isArray(referenceValues)
      || predictedValues.length !== referenceValues.length || predictedValues.length < 2) {
    fail('ranking agreement requires the exact same candidate list with at least two candidates');
  }

  const candidateCount = predictedValues.length;
  if (predictedValues.some(value => typeof value !== 'number' || !Number.isFinite(value))
      || referenceValues.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    fail('ranking agreement requires finite numeric predictions and reference utilities');
  }
  const predictedBest = Math.max(...predictedValues);
  const referenceBest = Math.max(...referenceValues);
  const predictedTop = [];
  const referenceTop = [];
  for (let index = 0; index < candidateCount; index += 1) {
    if (predictedValues[index] === predictedBest) predictedTop.push(index);
    if (referenceValues[index] === referenceBest) referenceTop.push(index);
  }

  const predictedTopSet = new Set(predictedTop);
  const referenceTopSet = new Set(referenceTop);
  let topChoiceIntersectionCount = 0;
  for (const index of predictedTopSet) {
    if (referenceTopSet.has(index)) topChoiceIntersectionCount += 1;
  }
  const topChoiceUnionCount = predictedTopSet.size + referenceTopSet.size
    - topChoiceIntersectionCount;
  // A reference tie across every candidate expresses no top-choice preference.
  // Keep it uninformative instead of awarding agreement to every policy.
  const topChoiceAgreement = referenceTop.length === candidateCount
    ? null : topChoiceIntersectionCount / topChoiceUnionCount;

  // Pairwise accuracy excludes pairs tied by the independent reference. Sort
  // by reference utility, then use a Fenwick frequency tree over compressed
  // prediction values. For each reference-value block, compare against rows
  // from strictly lower reference blocks before inserting the block itself.
  // This preserves exact tie semantics in O(C log C), rather than enumerating
  // all C(C-1)/2 candidate pairs for every world-policy cell.
  const predictedLevels = [...new Set(predictedValues)].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0);
  const predictedRank = new Map(predictedLevels.map((value, index) => [value, index + 1]));
  const scoreFrequency = new Uint32Array(predictedLevels.length + 1);
  const prefixCount = end => {
    let total = 0;
    for (let index = end; index > 0; index -= index & -index) total += scoreFrequency[index];
    return total;
  };
  const addScore = rank => {
    for (let index = rank; index < scoreFrequency.length; index += index & -index) {
      scoreFrequency[index] += 1;
    }
  };
  const orderedByReference = referenceValues.map((reference, index) => ({
    reference,
    predicted: predictedValues[index],
    originalIndex: index
  })).sort((left, right) => left.reference < right.reference ? -1
    : left.reference > right.reference ? 1 : left.originalIndex - right.originalIndex);

  let pairwiseComparablePairCount = 0;
  let pairwiseConcordantPairCount = 0;
  let pairwisePredictionTiePairCount = 0;
  let pairwiseDiscordantPairCount = 0;
  let pairwiseReferenceTiePairCount = 0;
  let insertedCount = 0;
  for (let start = 0; start < orderedByReference.length;) {
    let end = start + 1;
    while (end < orderedByReference.length
        && orderedByReference[end].reference === orderedByReference[start].reference) {
      end += 1;
    }
    const groupCount = end - start;
    pairwiseReferenceTiePairCount += groupCount * (groupCount - 1) / 2;

    // Query the tree before inserting this reference-tied block: pairs within
    // the block are intentionally excluded from pairwise ranking accuracy.
    for (let index = start; index < end; index += 1) {
      const rank = predictedRank.get(orderedByReference[index].predicted);
      const lowerPredictions = prefixCount(rank - 1);
      const lowerOrEqualPredictions = prefixCount(rank);
      pairwiseConcordantPairCount += lowerPredictions;
      pairwisePredictionTiePairCount += lowerOrEqualPredictions - lowerPredictions;
      pairwiseDiscordantPairCount += insertedCount - lowerOrEqualPredictions;
    }
    for (let index = start; index < end; index += 1) {
      addScore(predictedRank.get(orderedByReference[index].predicted));
    }
    insertedCount += groupCount;
    start = end;
  }

  const totalCandidatePairs = candidateCount * (candidateCount - 1) / 2;
  pairwiseComparablePairCount = totalCandidatePairs - pairwiseReferenceTiePairCount;
  if (pairwiseComparablePairCount !== pairwiseConcordantPairCount
      + pairwisePredictionTiePairCount + pairwiseDiscordantPairCount) {
    fail('pairwise ranking counts do not reconcile to the comparable reference pairs');
  }
  const pairwiseAgreement = pairwiseComparablePairCount === 0 ? null
    : (pairwiseConcordantPairCount + 0.5 * pairwisePredictionTiePairCount)
      / pairwiseComparablePairCount;
  return {
    topChoiceAgreement,
    predictedTopCandidateCount: predictedTop.length,
    referenceTopCandidateCount: referenceTop.length,
    topChoiceIntersectionCount,
    topChoiceUnionCount,
    pairwiseAgreement,
    pairwiseComparablePairCount,
    pairwiseConcordantPairCount,
    pairwisePredictionTiePairCount,
    pairwiseDiscordantPairCount,
    pairwiseReferenceTiePairCount
  };
}
function summarizeAgreement(values) {
  if (!values.length) return null;
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    count: values.length,
    mean: sum / values.length,
    p50: quantileNearestRank(values, 0.50),
    p95: quantileNearestRank(values, 0.95),
    p99: quantileNearestRank(values, 0.99),
    minimum: Math.min(...values),
    maximum: Math.max(...values)
  };
}

function summarizeRankingAgreement(perCell) {
  const informativeTopCells = perCell.filter(row => row.topChoiceAgreement !== null);
  const comparablePairCells = perCell.filter(row => row.pairwiseComparablePairCount > 0);
  const topChoiceValues = informativeTopCells.map(row => row.topChoiceAgreement);
  const pairwiseComparablePairCount = perCell.reduce(
    (sum, row) => sum + row.pairwiseComparablePairCount, 0);
  const pairwiseConcordantPairCount = perCell.reduce(
    (sum, row) => sum + row.pairwiseConcordantPairCount, 0);
  const pairwisePredictionTiePairCount = perCell.reduce(
    (sum, row) => sum + row.pairwisePredictionTiePairCount, 0);
  const pairwiseDiscordantPairCount = perCell.reduce(
    (sum, row) => sum + row.pairwiseDiscordantPairCount, 0);
  const pairwiseReferenceTiePairCount = perCell.reduce(
    (sum, row) => sum + row.pairwiseReferenceTiePairCount, 0);

  return {
    topChoiceAgreement: {
      metric: 'tie_aware_top_candidate_jaccard',
      summary: summarizeAgreement(topChoiceValues),
      informativeCellCount: informativeTopCells.length,
      uninformativeCellCount: perCell.length - informativeTopCells.length,
      totalCellCount: perCell.length
    },
    pairwiseAgreement: {
      metric: 'pairwise_accuracy_half_credit_for_prediction_ties',
      agreement: pairwiseComparablePairCount === 0 ? null
        : (pairwiseConcordantPairCount + 0.5 * pairwisePredictionTiePairCount)
          / pairwiseComparablePairCount,
      comparableCandidatePairCount: pairwiseComparablePairCount,
      concordantCandidatePairCount: pairwiseConcordantPairCount,
      predictionTieCandidatePairCount: pairwisePredictionTiePairCount,
      discordantCandidatePairCount: pairwiseDiscordantPairCount,
      referenceTieCandidatePairCount: pairwiseReferenceTiePairCount,
      macroSummary: summarizeAgreement(comparablePairCells.map(row => row.pairwiseAgreement)),
      informativeCellCount: comparablePairCells.length,
      uninformativeCellCount: perCell.length - comparablePairCells.length,
      totalCellCount: perCell.length
    }
  };
}

function quantileNearestRank(values, fraction) {
  if (!values.length) return null;
  const ordered = values.slice().sort((left, right) => left - right);
  return ordered[Math.max(0, Math.ceil(fraction * ordered.length) - 1)];
}

function summarize(values) {
  if (!values.length) return null;
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    count: values.length,
    mean: sum / values.length,
    p50: quantileNearestRank(values, 0.50),
    p95: quantileNearestRank(values, 0.95),
    p99: quantileNearestRank(values, 0.99),
    worst: Math.max(...values)
  };
}

function normalizeReferenceCell(value, label, candidateCount, referenceEvaluatorIdentity) {
  exactKeys(value, [
    'worldId', 'worldStateSha256', 'evidenceClass', 'evidenceRef', 'evidenceSha256',
    'knownnessSha256', 'beliefProviderIdentity', 'decisionCursor',
    'opponentPolicyIdentity', 'simulatorIdentity', 'referenceEvaluatorIdentity',
    'horizonPlies', 'candidateReferences'
  ], label);
  if (!Array.isArray(value.candidateReferences) || value.candidateReferences.length !== candidateCount) {
    fail(label + '.candidateReferences must contain every root candidate exactly once');
  }
  const identity = normalizeIdentity(value.referenceEvaluatorIdentity,
    ['id', 'version', 'configSha256', 'sourceSha256'], label + '.referenceEvaluatorIdentity');
  if (!same(identity, referenceEvaluatorIdentity)) fail(label + ' changes the independent reference evaluator identity');
  const references = new Array(candidateCount);
  const seen = new Uint8Array(candidateCount);
  for (let index = 0; index < value.candidateReferences.length; index += 1) {
    const row = value.candidateReferences[index];
    const rowLabel = label + '.candidateReferences[' + index + ']';
    exactKeys(row, [
      'candidateHandle', 'utility', 'finalStateSha256', 'trajectorySha256',
      'tacticalRiskScore', 'criticalFailure'
    ], rowLabel);
    const handle = text(row.candidateHandle, rowLabel + '.candidateHandle');
    const match = /^candidate:(0|[1-9][0-9]*)$/.exec(handle);
    const candidateIndex = match ? Number(match[1]) : -1;
    if (!Number.isSafeInteger(candidateIndex) || candidateIndex < 0 || candidateIndex >= candidateCount
        || seen[candidateIndex]) fail(rowLabel + '.candidateHandle is unknown or duplicated');
    const tacticalRiskScore = finite(row.tacticalRiskScore, rowLabel + '.tacticalRiskScore');
    if (tacticalRiskScore < 0 || tacticalRiskScore > 1) {
      fail(rowLabel + '.tacticalRiskScore must be in [0,1] as a bounded severity score, not a probability');
    }
    if (typeof row.criticalFailure !== 'boolean') fail(rowLabel + '.criticalFailure must be explicit');
    references[candidateIndex] = {
      candidateIndex,
      utility: finite(row.utility, rowLabel + '.utility'),
      finalStateSha256: digest(row.finalStateSha256, rowLabel + '.finalStateSha256'),
      trajectorySha256: digest(row.trajectorySha256, rowLabel + '.trajectorySha256'),
      tacticalRiskScore,
      criticalFailure: row.criticalFailure
    };
    seen[candidateIndex] = 1;
  }
  if (seen.some(value => value !== 1)) fail(label + ' omits a candidate reference');
  return {
    worldId: text(value.worldId, label + '.worldId'),
    worldStateSha256: digest(value.worldStateSha256, label + '.worldStateSha256'),
    evidenceClass: value.evidenceClass,
    evidenceRef: text(value.evidenceRef, label + '.evidenceRef'),
    evidenceSha256: digest(value.evidenceSha256, label + '.evidenceSha256'),
    knownnessSha256: digest(value.knownnessSha256, label + '.knownnessSha256', true),
    beliefProviderIdentity: normalizeIdentity(value.beliefProviderIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'], label + '.beliefProviderIdentity'),
    decisionCursor: normalizeCursor(value.decisionCursor, label + '.decisionCursor'),
    opponentPolicyIdentity: normalizeIdentity(value.opponentPolicyIdentity,
      ['id', 'version', 'configSha256'], label + '.opponentPolicyIdentity'),
    simulatorIdentity: normalizeIdentity(value.simulatorIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'], label + '.simulatorIdentity'),
    referenceEvaluatorIdentity: identity,
    horizonPlies: integer(value.horizonPlies, label + '.horizonPlies', 2, 32),
    candidateReferences: references
  };
}


function normalizeComparisonCell(value, label, candidateCount, kind) {
  const commonKeys = [
    'worldId', 'worldStateSha256', 'evidenceClass', 'evidenceRef', 'evidenceSha256',
    'knownnessSha256', 'beliefProviderIdentity', 'decisionCursor',
    'opponentPolicyIdentity', 'simulatorIdentity', 'horizonPlies', 'candidateScores'
  ];
  exactKeys(value, commonKeys, label);
  if (!WORLD_EVIDENCE_CLASSES.has(value.evidenceClass)) fail(label + '.evidenceClass is unsupported');
  if (!Array.isArray(value.candidateScores) || value.candidateScores.length !== candidateCount) {
    fail(label + '.candidateScores must cover every root candidate exactly once');
  }
  const horizonPlies = integer(value.horizonPlies, label + '.horizonPlies', 1, 32);
  if (kind === 'baseline' && horizonPlies !== 1) {
    fail(label + ' baseline comparator must declare its one-ply horizon');
  }
  const candidateScores = new Array(candidateCount);
  const seen = new Uint8Array(candidateCount);
  for (let index = 0; index < value.candidateScores.length; index += 1) {
    const row = value.candidateScores[index];
    const rowLabel = label + '.candidateScores[' + index + ']';
    exactKeys(row, kind === 'ablation'
      ? ['candidateHandle', 'score', 'finalStateSha256', 'trajectorySha256']
      : ['candidateHandle', 'score'], rowLabel);
    const handle = text(row.candidateHandle, rowLabel + '.candidateHandle');
    const match = /^candidate:(0|[1-9][0-9]*)$/.exec(handle);
    const candidateIndex = match ? Number(match[1]) : -1;
    if (!Number.isSafeInteger(candidateIndex) || candidateIndex < 0 || candidateIndex >= candidateCount
        || seen[candidateIndex]) {
      fail(rowLabel + '.candidateHandle is unknown or duplicated');
    }
    candidateScores[candidateIndex] = {
      candidateIndex,
      score: finite(row.score, rowLabel + '.score'),
      ...(kind === 'ablation' ? {
        finalStateSha256: digest(row.finalStateSha256, rowLabel + '.finalStateSha256'),
        trajectorySha256: digest(row.trajectorySha256, rowLabel + '.trajectorySha256')
      } : {})
    };
    seen[candidateIndex] = 1;
  }
  if (seen.some(value => value !== 1)) fail(label + ' omits a root candidate score');
  const knownnessSha256 = digest(value.knownnessSha256, label + '.knownnessSha256', true);
  const evidenceRef = text(value.evidenceRef, label + '.evidenceRef');
  const synthetic = value.evidenceClass === 'simulator_assumption' && evidenceRef.startsWith('fixture://');
  if (knownnessSha256 === null && !synthetic) {
    fail(label + '.knownnessSha256 may be null only for an explicit synthetic fixture');
  }
  if (knownnessSha256 !== null && synthetic) fail(label + ' synthetic fixtures cannot claim an upstream knownness digest');
  return {
    worldId: text(value.worldId, label + '.worldId'),
    worldStateSha256: digest(value.worldStateSha256, label + '.worldStateSha256'),
    evidenceClass: value.evidenceClass,
    evidenceRef,
    evidenceSha256: digest(value.evidenceSha256, label + '.evidenceSha256'),
    knownnessSha256,
    beliefProviderIdentity: normalizeIdentity(value.beliefProviderIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'], label + '.beliefProviderIdentity'),
    decisionCursor: normalizeCursor(value.decisionCursor, label + '.decisionCursor'),
    opponentPolicyIdentity: normalizeIdentity(value.opponentPolicyIdentity,
      ['id', 'version', 'configSha256'], label + '.opponentPolicyIdentity'),
    simulatorIdentity: normalizeIdentity(value.simulatorIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'], label + '.simulatorIdentity'),
    horizonPlies,
    candidateScores
  };
}

function summarizeSigned(values) {
  if (!values.length) return null;
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    count: values.length,
    mean: sum / values.length,
    minimum: Math.min(...values),
    p50: quantileNearestRank(values, 0.50),
    maximum: Math.max(...values)
  };
}

function evaluateComparisonEvaluations(comparisonEvaluations, context) {
  const {
    decisionPoint, candidateCount, cells, cellsByKey, referenceCellsByKey,
    plannerUtilityEvaluatorIdentity, referenceEvaluatorIdentity, horizonPlies,
    requestedK, plannerQualityByKey, referenceRankingsByKey, referenceRobustAggregates
  } = context;
  if (!Array.isArray(comparisonEvaluations) || comparisonEvaluations.length < 2) {
    fail('comparisonEvaluations must explicitly include at least one baseline and one ablation');
  }
  const identities = new Map();
  const comparisons = [];
  const counts = { baseline: 0, ablation: 0 };

  for (let index = 0; index < comparisonEvaluations.length; index += 1) {
    const evaluation = comparisonEvaluations[index];
    const label = 'comparisonEvaluations[' + index + ']';
    exactKeys(evaluation, [
      'schema', 'kind', 'id', 'evaluatorIdentity', 'ablationOf',
      'removedFeatureGroups', 'decisionPoint', 'worldCells'
    ], label);
    if (evaluation.schema !== COMPARISON_SCHEMA) fail(label + '.schema is unsupported');
    if (evaluation.kind !== 'baseline' && evaluation.kind !== 'ablation') {
      fail(label + '.kind must be baseline or ablation');
    }
    const kind = evaluation.kind;
    counts[kind] += 1;
    const id = text(evaluation.id, label + '.id');
    const evaluatorIdentity = normalizeIdentity(evaluation.evaluatorIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'], label + '.evaluatorIdentity');
    if (id !== evaluatorIdentity.id) fail(label + '.id must equal its immutable evaluator identity id');
    if (evaluatorIdentity.id === plannerUtilityEvaluatorIdentity.id
        || evaluatorIdentity.configSha256 === plannerUtilityEvaluatorIdentity.configSha256
        || evaluatorIdentity.id === referenceEvaluatorIdentity.id
        || evaluatorIdentity.configSha256 === referenceEvaluatorIdentity.configSha256
        || (plannerUtilityEvaluatorIdentity.sourceSha256 != null
          && evaluatorIdentity.sourceSha256 === plannerUtilityEvaluatorIdentity.sourceSha256)
        || evaluatorIdentity.sourceSha256 === referenceEvaluatorIdentity.sourceSha256) {
      fail(label + ' evaluator identity must be distinct from the planner and independent reference evaluators');
    }
    const evaluatorKey = identityKey(evaluatorIdentity);
    if (identities.has(evaluatorKey)) fail('comparison evaluators must have unique identities');
    identities.set(evaluatorKey, kind);

    if (!Array.isArray(evaluation.removedFeatureGroups)
        || evaluation.removedFeatureGroups.some(item => typeof item !== 'string' || !item.trim())
        || new Set(evaluation.removedFeatureGroups).size !== evaluation.removedFeatureGroups.length) {
      fail(label + '.removedFeatureGroups must be a unique non-empty-string array');
    }
    if (kind === 'baseline') {
      if (evaluation.ablationOf !== null || evaluation.removedFeatureGroups.length !== 0) {
        fail(label + ' baseline must not claim an ablation parent or removed features');
      }
    } else {
      if (!same(evaluation.ablationOf, plannerUtilityEvaluatorIdentity)
          || evaluation.removedFeatureGroups.length === 0) {
        fail(label + ' ablation must name the full planner evaluator and at least one removed feature group');
      }
    }

    const comparatorDecisionPoint = normalizeDecisionPoint(
      evaluation.decisionPoint, label + '.decisionPoint');
    if (!same(comparatorDecisionPoint, decisionPoint)) {
      fail(label + ' must bind the exact planner actor, root, cursor and candidate set',
        'STRATEGIC_MULTI_WORLD_QUALITY_DECISION_POINT_MISMATCH');
    }
    if (!Array.isArray(evaluation.worldCells) || evaluation.worldCells.length !== cells.length) {
      fail(label + ' must cover the exact complete planner world-policy grid');
    }

    const byKey = new Map();
    const perCell = [];
    const normalizedRegrets = [];
    const riskScores = [];
    let criticalFailureCellCount = 0;
    let ambiguousTopCellCount = 0;
    let uninformativeReferenceUtilityCellCount = 0;

    for (let cellIndex = 0; cellIndex < evaluation.worldCells.length; cellIndex += 1) {
      const cell = normalizeComparisonCell(
        evaluation.worldCells[cellIndex],
        label + '.worldCells[' + cellIndex + ']',
        candidateCount,
        kind
      );
      if (canonical(cell.decisionCursor) !== canonical(decisionPoint.decisionCursor)) {
        fail(label + ' changes the exclusive decision-time cursor');
      }
      if (!same(cell.simulatorIdentity, cells[0].simulatorIdentity)
          || !same(cell.beliefProviderIdentity, cells[0].beliefProviderIdentity)) {
        fail(label + ' changes the simulator or actor-belief provider identity');
      }
      if (kind === 'ablation' && cell.horizonPlies !== horizonPlies) {
        fail(label + ' ablation must use the same multi-ply continuation horizon as the planner');
      }
      if (kind === 'baseline' && cell.horizonPlies !== 1) {
        fail(label + ' baseline must use its declared one-ply comparison horizon');
      }
      const key = cellKey(cell.worldId, cell.opponentPolicyIdentity);
      if (byKey.has(key)) fail(label + ' contains a duplicate world-policy cell');
      const plannerCell = cellsByKey.get(key);
      const referenceCell = referenceCellsByKey.get(key);
      if (!plannerCell || !referenceCell) fail(label + ' contains an undeclared world-policy cell');
      const worldIdentity = {
        worldStateSha256: cell.worldStateSha256,
        evidenceClass: cell.evidenceClass,
        evidenceRef: cell.evidenceRef,
        evidenceSha256: cell.evidenceSha256,
        knownnessSha256: cell.knownnessSha256
      };
      const expectedWorldIdentity = {
        worldStateSha256: plannerCell.worldStateSha256,
        evidenceClass: plannerCell.evidenceClass,
        evidenceRef: plannerCell.evidenceRef,
        evidenceSha256: plannerCell.evidenceSha256,
        knownnessSha256: plannerCell.knownnessSha256
      };
      if (!same(worldIdentity, expectedWorldIdentity)
          || !same(cell.opponentPolicyIdentity, plannerCell.opponentPolicyIdentity)) {
        fail(label + ' changes world evidence, knownness or opponent-policy identity');
      }
      for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
        if (kind === 'ablation') {
          const score = cell.candidateScores[candidateIndex];
          const outcome = plannerCell.outcomes[candidateIndex];
          if (score.finalStateSha256 !== outcome.finalStateSha256
              || score.trajectorySha256 !== outcome.trajectorySha256) {
            fail(label + ' ablation must score the exact same planner terminal states and trajectories');
          }
        }
      }

      const referenceUtilities = referenceCell.candidateReferences.map(row => row.utility);
      const comparisonScores = cell.candidateScores.map(row => row.score);
      const ranking = ndcgAtK(comparisonScores, referenceRankingsByKey.get(key), requestedK);
      const agreement = compareRankingAgreement(comparisonScores, referenceUtilities);
      const topScore = Math.max(...comparisonScores);
      const topCandidates = comparisonScores
        .map((score, candidateIndex) => score === topScore ? candidateIndex : -1)
        .filter(candidateIndex => candidateIndex >= 0);
      let selectedCandidateHandle = null;
      let selectedCandidateNormalizedRegret = null;
      let selectedCandidateTacticalRiskScore = null;
      let selectedCandidateCriticalFailure = null;
      if (topCandidates.length === 1) {
        const selectedIndex = topCandidates[0];
        selectedCandidateHandle = 'candidate:' + selectedIndex;
        const bestReference = Math.max(...referenceUtilities);
        const worstReference = Math.min(...referenceUtilities);
        const span = bestReference - worstReference;
        if (span === 0) uninformativeReferenceUtilityCellCount += 1;
        selectedCandidateNormalizedRegret = span === 0
          ? 0 : (bestReference - referenceUtilities[selectedIndex]) / span;
        const selectedReference = referenceCell.candidateReferences[selectedIndex];
        selectedCandidateTacticalRiskScore = selectedReference.tacticalRiskScore;
        selectedCandidateCriticalFailure = selectedReference.criticalFailure;
        normalizedRegrets.push(selectedCandidateNormalizedRegret);
        riskScores.push(selectedCandidateTacticalRiskScore);
        if (selectedCandidateCriticalFailure) criticalFailureCellCount += 1;
      } else {
        ambiguousTopCellCount += 1;
      }
      const plannerNdcg = plannerQualityByKey.get(key);
      perCell.push({
        worldId: cell.worldId,
        opponentPolicyIdentity: cell.opponentPolicyIdentity,
        ndcgAtK: ranking.ndcg,
        deltaNdcgVsPlanner: ranking.ndcg - plannerNdcg,
        ...agreement,
        selectedCandidateHandle,
        selectedCandidateNormalizedRegret,
        selectedCandidateTacticalRiskScore,
        selectedCandidateCriticalFailure
      });
      byKey.set(key, cell);
    }
    if (byKey.size !== cellsByKey.size
        || [...cellsByKey.keys()].some(key => !byKey.has(key))) {
      fail(label + ' must cover every planner world-policy cell exactly once');
    }
  const ndcgValues = perCell.map(row => row.ndcgAtK);
    const comparisonAggregates=aggregateRobustCandidateValues(cells,candidateCount,
      plannerCell=>byKey.get(cellKey(plannerCell.worldId,plannerCell.opponentPolicyIdentity)).candidateScores.map(row=>row.score),label);
    const comparisonChoice=summarizeRobustLeaders(comparisonAggregates);
    const deltas = perCell.map(row => row.deltaNdcgVsPlanner);
    const selectedCellCount = normalizedRegrets.length;
    comparisons.push({
      kind,
      id,
      evaluatorIdentity,
      ablationOf: evaluation.ablationOf,
      removedFeatureGroups: evaluation.removedFeatureGroups.slice(),
      ranking: {
        metric: 'NDCG@k',
        requestedK,
        effectiveK: Math.min(requestedK, candidateCount),
        macroAverageAcrossEnumeratedCells: ndcgValues.reduce((sum, value) => sum + value, 0) / ndcgValues.length,
        minimumAcrossEnumeratedCells: Math.min(...ndcgValues),
        ...summarizeRankingAgreement(perCell),
        deltaVsPlanner: summarizeSigned(deltas),
        perCell
      },
      selectedCandidate: {
        status: selectedCellCount === cells.length
          ? 'unique_top_candidate_in_every_cell'
          : 'partial_or_ambiguous_top_candidate_coverage',
        normalizedRegret: summarize(normalizedRegrets),
        uninformativeReferenceUtilityCellCount,
        ambiguousTopCellCount,
        selectionCoverage: selectedCellCount / cells.length,
        tacticalRisk: selectedCellCount === 0 ? null : {
          scoreMeaning: 'bounded_reference_severity_not_probability',
          meanAcrossSelectedCells: riskScores.reduce((sum, value) => sum + value, 0) / riskScores.length,
          worstCaseAcrossSelectedCells: Math.max(...riskScores),
          criticalFailureCellCount,
          criticalFailureCellShare: criticalFailureCellCount / selectedCellCount,
          selectedCellCount
        }
      },
      robustChoiceAssessment:buildReferenceRobustChoiceAssessment(comparisonChoice,referenceRobustAggregates,label)
    });
  }
  if (counts.baseline < 1 || counts.ablation < 1) {
    fail('comparisonEvaluations must contain at least one explicit baseline and one explicit ablation');
  }
  return { baselineCount: counts.baseline, ablationCount: counts.ablation, evaluators: comparisons };
}

function evaluateStrategicMultiWorldQuality({
  plannerResult,
  multiWorldEvaluation,
  referenceEvaluation,
  comparisonEvaluations,
  k = 5
} = {}) {
  if (!isRecord(plannerResult) || !isRecord(plannerResult.multiWorldPlanner)) {
    fail('plannerResult from chooseStrategicMove with a multiWorldPlanner summary is required');
  }
  if (!isRecord(multiWorldEvaluation)
      || ![PLANNER_SCHEMA, R824_PRODUCER_SCHEMA].includes(multiWorldEvaluation.schema)) {
    fail('multiWorldEvaluation must use the maintained R558 planner or R824 producer-cell contract');
  }
  if (!isRecord(referenceEvaluation) || referenceEvaluation.schema !== REFERENCE_SCHEMA) {
    fail('referenceEvaluation schema is unsupported');
  }
  const evaluation = multiWorldEvaluation;
  const sourceBoundUtilityIdentity = evaluation.schema === R824_PRODUCER_SCHEMA;
  const candidateCount = integer(evaluation.decisionPoint?.candidateCount,
    'multiWorldEvaluation.decisionPoint.candidateCount', 2, 512);
  const decisionPoint = normalizeDecisionPoint(evaluation.decisionPoint, 'multiWorldEvaluation.decisionPoint');
  const plannerDecisionPoint = normalizeDecisionPoint(plannerResult.decisionPointIdentity, 'plannerResult.decisionPointIdentity');
  const referenceDecisionPoint = normalizeDecisionPoint(referenceEvaluation.decisionPoint, 'referenceEvaluation.decisionPoint');
  if (!same(decisionPoint, plannerDecisionPoint) || !same(decisionPoint, referenceDecisionPoint)) {
    fail('planner, rollout cells and independent references must bind the exact actor, root, exclusive cursor and ordered candidate set',
      'STRATEGIC_MULTI_WORLD_QUALITY_DECISION_POINT_MISMATCH');
  }
  integer(k, 'k', 1, 512);
  const requestedK = k;

  if (!isRecord(evaluation.worldInventory) || typeof evaluation.worldInventory.complete !== 'boolean') {
    fail('multiWorldEvaluation.worldInventory completeness must be explicit');
  }
  if (!isRecord(evaluation.coverage) || !Array.isArray(evaluation.worldCells)) {
    fail('multiWorldEvaluation coverage and worldCells are required');
  }
  const coverage = normalizeCoverage(evaluation.coverage, 'multiWorldEvaluation.coverage', evaluation.worldCells.length);
  if (coverage.completedCellCount < 4) fail('quality evaluation requires at least two worlds × two opponent policies');
  if (!Array.isArray(referenceEvaluation.worldCells)) fail('referenceEvaluation.worldCells must be an array');
  normalizeCoverage(referenceEvaluation.coverage, 'referenceEvaluation.coverage', referenceEvaluation.worldCells.length);
  if (referenceEvaluation.worldCells.length !== evaluation.worldCells.length) {
    fail('independent references must cover the exact same world-policy grid');
  }

  const cells = [];
  const cellsByKey = new Map();
  const worldIdentities = new Map();
  const policies = new Map();
  let simulatorIdentity = null;
  let beliefProviderIdentity = null;
  let plannerUtilityEvaluatorIdentity = null;
  let horizonPlies = null;
  const cursorKey = canonical(decisionPoint.decisionCursor);

  for (let index = 0; index < evaluation.worldCells.length; index += 1) {
    const cell = normalizeWorldCell(
      evaluation.worldCells[index],
      'multiWorldEvaluation.worldCells[' + index + ']',
      sourceBoundUtilityIdentity
    );
    if (cell.candidateOutcomes.length !== candidateCount) fail('planner cell candidate count differs from the exact root candidate set');
    if (canonical(cell.decisionCursor) !== cursorKey) fail('planner cell changes the exclusive decision-time cursor');
    if (horizonPlies == null) horizonPlies = cell.horizonPlies;
    else if (horizonPlies !== cell.horizonPlies) fail('planner cells must use one continuation horizon');
    if (simulatorIdentity == null) simulatorIdentity = cell.simulatorIdentity;
    else if (!same(simulatorIdentity, cell.simulatorIdentity)) fail('planner cells must use one simulator identity');
    if (beliefProviderIdentity == null) beliefProviderIdentity = cell.beliefProviderIdentity;
    else if (!same(beliefProviderIdentity, cell.beliefProviderIdentity)) fail('planner cells must use one actor-belief provider identity');
    if (plannerUtilityEvaluatorIdentity == null) plannerUtilityEvaluatorIdentity = cell.utilityEvaluatorIdentity;
    else if (!same(plannerUtilityEvaluatorIdentity, cell.utilityEvaluatorIdentity)) fail('planner cells must use one planner utility evaluator identity');

    const worldIdentity = {
      worldStateSha256: cell.worldStateSha256,
      evidenceClass: cell.evidenceClass,
      evidenceRef: cell.evidenceRef,
      evidenceSha256: cell.evidenceSha256,
      knownnessSha256: cell.knownnessSha256,
      beliefProviderIdentity: cell.beliefProviderIdentity
    };
    const previousWorld = worldIdentities.get(cell.worldId);
    if (previousWorld && !same(previousWorld, worldIdentity)) {
      fail('one state world changes state, evidence or knownness identity across opponent policies');
    }
    worldIdentities.set(cell.worldId, worldIdentity);
    const policyKey = identityKey(cell.opponentPolicyIdentity);
    policies.set(policyKey, cell.opponentPolicyIdentity);
    const key = cellKey(cell.worldId, cell.opponentPolicyIdentity);
    if (cellsByKey.has(key)) fail('multiWorldEvaluation contains a duplicate world-policy cell');
    const outcomes = new Array(candidateCount);
    const seen = new Uint8Array(candidateCount);
    for (let rowIndex = 0; rowIndex < cell.candidateOutcomes.length; rowIndex += 1) {
      const outcome = normalizePlannerOutcome(
        cell.candidateOutcomes[rowIndex],
        'multiWorldEvaluation.worldCells[' + index + '].candidateOutcomes[' + rowIndex + ']',
        candidateCount,
        cell.horizonPlies,
        evaluation.schema === R824_PRODUCER_SCHEMA
      );
      if (seen[outcome.candidateIndex]) fail('planner cell contains a duplicate candidate handle');
      outcomes[outcome.candidateIndex] = outcome;
      seen[outcome.candidateIndex] = 1;
    }
    if (seen.some(value => value !== 1)) fail('planner cell does not cover the complete ordered root candidate set');
    const normalizedCell = { ...cell, outcomes, cellKey: key };
    cells.push(normalizedCell);
    cellsByKey.set(key, normalizedCell);
  }

  if (worldIdentities.size < 2 || policies.size < 2 || cells.length !== worldIdentities.size * policies.size) {
    fail('multiWorldEvaluation must contain a complete Cartesian grid of at least two worlds × two policies');
  }

  const summary = plannerResult.multiWorldPlanner;
  if (summary.schema !== PLANNER_SCHEMA || summary.gridComplete !== true
      || summary.probabilitiesAssigned !== false || summary.recommendation?.liveSubmissionAuthorized !== false
      || summary.completedCellCount !== cells.length || summary.expectedCellCount !== cells.length
      || summary.stateWorldCount !== worldIdentities.size || summary.opponentPolicyCount !== policies.size
      || summary.candidateOutcomeCount !== cells.length * candidateCount
      || summary.horizonPlies !== horizonPlies
      || !same(summary.simulatorIdentity, simulatorIdentity)
      || !same(summary.beliefProviderIdentity, beliefProviderIdentity)
      || !same(summary.utilityEvaluatorIdentity, plannerUtilityEvaluatorIdentity)) {
    fail('planner result does not reconcile to the complete supplied R558 world-policy grid');
  }
  if (plannerResult.multiWorldPlanner.chosenCandidateHandle !== (summary.recommendation.candidateHandle ?? null)) {
    fail('planner top-level and recommendation candidate handles disagree');
  }

  // Recompute the planner choice once, then reuse this exact robust
  // aggregation for independent references and baseline/ablation evaluators.
  const aggregate=aggregateRobustCandidateValues(cells,candidateCount,
    cell=>cell.outcomes.map(row=>row.utility),'planner');
  const first = aggregate[0];
  const second = aggregate[1];
  const hasUniqueLeader = !second || first.worstCaseUtility !== second.worstCaseUtility
    || first.worstCaseRegret !== second.worstCaseRegret
    || first.rankRange.worst !== second.rankRange.worst;
  const expectedChosen = hasUniqueLeader ? first.candidateHandle : null;
  if (summary.chosenCandidateHandle !== expectedChosen) fail('planner chosen candidate does not match the recomputed robust maximin ordering');

  if (!Array.isArray(plannerResult.reports) || plannerResult.reports.length !== candidateCount) {
    fail('planner reports must cover the exact root candidate set');
  }
  const reportByCandidate = new Map();
  for (let index = 0; index < plannerResult.reports.length; index += 1) {
    const report = plannerResult.reports[index];
    if (!isRecord(report) || !isRecord(report.action) || !isRecord(report.multiWorld)) {
      fail('each planner report must contain its candidate action and multiWorld candidate summary');
    }
    const multiWorld = report.multiWorld;
    const handle = text(multiWorld.candidateHandle, 'plannerResult.reports[' + index + '].multiWorld.candidateHandle');
    const match = /^candidate:(0|[1-9][0-9]*)$/.exec(handle);
    const candidateIndex = match ? Number(match[1]) : -1;
    if (!Number.isSafeInteger(candidateIndex) || candidateIndex >= candidateCount || reportByCandidate.has(handle)) {
      fail('planner reports contain an unknown or duplicate candidate handle');
    }
    const expected = aggregate.find(row => row.candidateHandle === handle);
    if (!expected || multiWorld.candidateIndex !== candidateIndex
        || multiWorld.worstCaseUtility !== expected.worstCaseUtility
        || multiWorld.bestCaseUtility !== expected.bestCaseUtility
        || multiWorld.worstCaseRegret !== expected.worstCaseRegret
        || !same(multiWorld.rankRange, expected.rankRange)
        || report.decisionScore !== expected.worstCaseUtility) {
      fail('planner candidate summary differs from its supplied world-policy rollout cells');
    }
    reportByCandidate.set(handle, report);
  }
  if (reportByCandidate.size !== candidateCount || [...Array(candidateCount).keys()].some(index =>
    !reportByCandidate.has('candidate:' + index))) {
    fail('planner reports do not preserve every root candidate handle');
  }
  if (expectedChosen === null && plannerResult.chosenAction !== null) {
    fail('planner action must be withheld on an exact robust tie');
  }
  if (expectedChosen !== null) {
    if (!isRecord(plannerResult.chosenAction)) {
      fail('planner result must return the chosen root action for a unique robust leader');
    }
    const selectedReport = reportByCandidate.get(expectedChosen);
    if (!selectedReport || !same(plannerResult.chosenAction, selectedReport.action)) {
      fail('planner chosen action must match the action bound to the recomputed robust winning candidate',
        'STRATEGIC_MULTI_WORLD_QUALITY_ACTION_BINDING_MISMATCH');
    }
  }

  const referenceEvaluatorIdentity = normalizeIdentity(referenceEvaluation.referenceEvaluatorIdentity,
    ['id', 'version', 'configSha256', 'sourceSha256'], 'referenceEvaluation.referenceEvaluatorIdentity');
  if (referenceEvaluatorIdentity.id === plannerUtilityEvaluatorIdentity.id
      || referenceEvaluatorIdentity.configSha256 === plannerUtilityEvaluatorIdentity.configSha256
      || (sourceBoundUtilityIdentity
        && referenceEvaluatorIdentity.sourceSha256 === plannerUtilityEvaluatorIdentity.sourceSha256)) {
    fail(sourceBoundUtilityIdentity
      ? 'independent reference evaluator must have a distinct identity, configuration and implementation source'
      : 'independent reference evaluator must have a distinct identity and configuration; the legacy planner implementation source is unavailable');
  }

  const referenceCellsByKey = new Map();
  for (let index = 0; index < referenceEvaluation.worldCells.length; index += 1) {
    const referenceCell = normalizeReferenceCell(
      referenceEvaluation.worldCells[index],
      'referenceEvaluation.worldCells[' + index + ']',
      candidateCount,
      referenceEvaluatorIdentity
    );
    if (referenceCell.horizonPlies !== horizonPlies
        || !same(referenceCell.decisionCursor, decisionPoint.decisionCursor)
        || !same(referenceCell.simulatorIdentity, simulatorIdentity)
        || !same(referenceCell.beliefProviderIdentity, beliefProviderIdentity)) {
      fail('independent reference cell does not use the same simulator, belief provider, decision cutoff and horizon');
    }
    const key = cellKey(referenceCell.worldId, referenceCell.opponentPolicyIdentity);
    if (referenceCellsByKey.has(key)) fail('referenceEvaluation contains a duplicate world-policy cell');
    const plannerCell = cellsByKey.get(key);
    if (!plannerCell) fail('referenceEvaluation contains an undeclared world-policy cell');
    const referenceWorldIdentity = {
      worldStateSha256: referenceCell.worldStateSha256,
      evidenceClass: referenceCell.evidenceClass,
      evidenceRef: referenceCell.evidenceRef,
      evidenceSha256: referenceCell.evidenceSha256,
      knownnessSha256: referenceCell.knownnessSha256
    };
    const plannerWorldIdentity = {
      worldStateSha256: plannerCell.worldStateSha256,
      evidenceClass: plannerCell.evidenceClass,
      evidenceRef: plannerCell.evidenceRef,
      evidenceSha256: plannerCell.evidenceSha256,
      knownnessSha256: plannerCell.knownnessSha256
    };
    if (!same(referenceWorldIdentity, plannerWorldIdentity)
        || !same(referenceCell.opponentPolicyIdentity, plannerCell.opponentPolicyIdentity)) {
      fail('independent reference world or policy identity differs from the matching planner cell');
    }
    for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
      const outcome = plannerCell.outcomes[candidateIndex];
      const reference = referenceCell.candidateReferences[candidateIndex];
      if (outcome.finalStateSha256 !== reference.finalStateSha256
          || outcome.trajectorySha256 !== reference.trajectorySha256) {
        fail('independent reference must score the exact same candidate terminal state and trajectory digests');
      }
    }
    referenceCellsByKey.set(key, referenceCell);
  }
  if (referenceCellsByKey.size !== cellsByKey.size
      || [...cellsByKey.keys()].some(key => !referenceCellsByKey.has(key))) {
    fail('independent references must cover every planner world-policy cell exactly once');
  }
  // Reference ranks and ideal DCG are invariant for a cell. Compute them once
  // and share the prepared ranking across the planner, baseline and ablations.
  const referenceRankingsByKey = new Map();
  for (const [key, referenceCell] of referenceCellsByKey) {
    referenceRankingsByKey.set(key, prepareReferenceRanking(
      referenceCell.candidateReferences.map(row => row.utility), requestedK));
  }

  const perCell = [];
  const normalizedRegrets = [];
  const selectedRiskScores = [];
  let selectedCriticalFailureCount = 0;
  let selectedCriticalFailureShare = null;
  let uninformativeReferenceUtilityCellCount = 0;
  const selectedCandidateHandle = expectedChosen;
  for (const cell of cells) {
    const referenceCell = referenceCellsByKey.get(cell.cellKey);
    const plannerUtilities = cell.outcomes.map(row => row.utility);
    const referenceUtilities = referenceCell.candidateReferences.map(row => row.utility);
    const ranking = ndcgAtK(plannerUtilities, referenceRankingsByKey.get(cell.cellKey), requestedK);
    const agreement = compareRankingAgreement(plannerUtilities, referenceUtilities);
    let chosenRegret = null;
    let chosenRisk = null;
    let chosenCriticalFailure = null;
    if (selectedCandidateHandle !== null) {
      const selectedIndex = Number(selectedCandidateHandle.slice('candidate:'.length));
      let bestReference = -Infinity;
      let worstReference = Infinity;
      for (const value of referenceUtilities) {
        bestReference = Math.max(bestReference, value);
        worstReference = Math.min(worstReference, value);
      }
      const span = bestReference - worstReference;
      if (span === 0) uninformativeReferenceUtilityCellCount += 1;
      const referenceUtility = referenceUtilities[selectedIndex];
      chosenRegret = span === 0 ? 0 : (bestReference - referenceUtility) / span;
      const selectedReference = referenceCell.candidateReferences[selectedIndex];
      chosenRisk = selectedReference.tacticalRiskScore;
      chosenCriticalFailure = selectedReference.criticalFailure;
      normalizedRegrets.push(chosenRegret);
      selectedRiskScores.push(chosenRisk);
      if (chosenCriticalFailure) selectedCriticalFailureCount += 1;
    }
    perCell.push({
      worldId: cell.worldId,
      opponentPolicyIdentity: cell.opponentPolicyIdentity,
      ndcgAtK: ranking.ndcg,
      effectiveK: ranking.effectiveK,
      ...agreement,
      selectedCandidateNormalizedRegret: chosenRegret,
      selectedCandidateTacticalRiskScore: chosenRisk,
      selectedCandidateCriticalFailure: chosenCriticalFailure
    });
  }

  const plannerQualityByKey = new Map(perCell.map(row => [
    cellKey(row.worldId, row.opponentPolicyIdentity),
    row.ndcgAtK
  ]));
  const referenceRobustAggregates=aggregateRobustCandidateValues(cells,candidateCount,
    cell=>referenceCellsByKey.get(cell.cellKey).candidateReferences.map(row=>row.utility),'independent reference');
  const plannerRobustChoice=summarizeRobustLeaders(aggregate);
  const plannerRobustChoiceAssessment = sourceBoundUtilityIdentity
    ? buildReferenceRobustChoiceAssessment(plannerRobustChoice, referenceRobustAggregates, 'planner')
    : withholdPlannerRobustChoiceForLegacyIdentity();
  const comparisonResults=evaluateComparisonEvaluations(comparisonEvaluations,{
    decisionPoint,candidateCount,cells,cellsByKey,referenceCellsByKey,referenceRobustAggregates,
    plannerUtilityEvaluatorIdentity,referenceEvaluatorIdentity,horizonPlies,requestedK,plannerQualityByKey,referenceRankingsByKey
  });
  const ndcgValues = perCell.map(row => row.ndcgAtK);
  const chosenStatus = selectedCandidateHandle === null ? 'withheld_robust_tie' : 'evaluated_robust_choice';
  if (selectedCandidateHandle !== null) {
    selectedCriticalFailureShare = selectedCriticalFailureCount / cells.length;
  }

  const evidenceIsSynthetic = cells.every(cell => cell.evidenceClass === 'simulator_assumption'
    && cell.evidenceRef.startsWith('fixture://'));
  return Object.freeze({
    schema: RESULT_SCHEMA,
    status: 'complete_conditional_quality_evaluation',
    evidenceClass: evidenceIsSynthetic ? 'synthetic_contract_fixture' : 'reference_inputs_not_source_authenticated_here',
    qualification: 'not_qualified',
    decisionPointIdentity: decisionPoint,
    planner: {
      schema: PLANNER_SCHEMA,
      utilityEvaluatorIdentity: plannerUtilityEvaluatorIdentity,
      simulatorIdentity,
      beliefProviderIdentity,
      horizonPlies
    },
    independentReferenceEvaluatorIdentity: referenceEvaluatorIdentity,
    grid: {
      stateWorldCount: worldIdentities.size,
      opponentPolicyCount: policies.size,
      completedCellCount: cells.length,
      candidateCount,
      candidateOutcomeCount: cells.length * candidateCount,
      enumeratedGridComplete: true,
      fullWorldInventoryComplete: evaluation.worldInventory.complete
    },
    ranking: {
      metric: 'NDCG@k',
      requestedK,
      effectiveK: Math.min(requestedK, candidateCount),
      macroAverageAcrossEnumeratedCells: ndcgValues.reduce((sum, value) => sum + value, 0) / ndcgValues.length,
      minimumAcrossEnumeratedCells: Math.min(...ndcgValues),
      ...summarizeRankingAgreement(perCell),
      perCell
    },
    comparisonEvaluations: comparisonResults,
    robustChoiceAssessment:plannerRobustChoiceAssessment,
    selectedCandidate: {
      status: chosenStatus,
      candidateHandle: selectedCandidateHandle,
      normalizedRegret: summarize(normalizedRegrets),
      uninformativeReferenceUtilityCells: selectedCandidateHandle === null ? 0
        : uninformativeReferenceUtilityCellCount,
      tacticalRisk: selectedCandidateHandle === null ? null : {
        scoreMeaning: 'bounded_reference_severity_not_probability',
        meanAcrossEnumeratedCells: selectedRiskScores.reduce((sum, value) => sum + value, 0) / selectedRiskScores.length,
        worstCaseAcrossEnumeratedCells: Math.max(...selectedRiskScores),
        criticalFailureCellCount: selectedCriticalFailureCount,
        criticalFailureCellShare: selectedCriticalFailureShare,
        cellCount: cells.length
      }
    },
    aggregation: 'unweighted_descriptive_summary_over_enumerated_world_policy_cells_not_an_expected_utility_or_probability',
    probabilitiesAssigned: false,
    worldLikelihoodsAssigned: false,
    liveSubmissionAuthorized: false,
    sourceQualification: 'not_assessed_by_this_evaluator',
    note: 'Synthetic fixtures validate evaluator mechanics only. Baselines and ablations must be evaluated on the same decision point and world-policy inventory; production quality requires preregistered, source-backed, leak-safe references and untouched confirmation.'
  });
}

module.exports = {
  PLANNER_SCHEMA,
  R824_PRODUCER_SCHEMA,
  REFERENCE_SCHEMA,
  COMPARISON_SCHEMA,
  RESULT_SCHEMA,
  evaluateStrategicMultiWorldQuality
};
