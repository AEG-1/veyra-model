'use strict';

// Connects the maintained deterministic StrategicPolicy scorer to the
// already-maintained per-mechanics-world candidate union. The caller supplies
// current-viewer candidates (and, when needed, its trusted per-world provider);
// this adapter never invents legality, hidden-state probabilities or a live
// submission authorization.
const LiveHypothesis = __require("src/strategy/live_hypothesis_decision.js");
const StrategicPolicy = __require("src/strategy/strategic_policy.js");
const PolicyRuntime = __require("src/strategy/policy_runtime.js");

const RESULT_SCHEMA = 'veyra.strategic_mechanics_hypothesis_policy_decision.v1';
const POLICY_QUALIFICATION = 'heuristic_reference_only_not_win_probability';
const FIXED_RANDOM_SEED = 20261105;

// This public adapter accepts caller-owned Proxy option records. Capture all
// mutable same-realm intrinsics before descriptor traps can poison the realm.
const SAFE_APPLY = Reflect.apply;
const SAFE_ARRAY_IS_ARRAY = Array.isArray;
const SAFE_ARRAY_MAP = Array.prototype.map;
const SAFE_ARRAY_FILTER = Array.prototype.filter;
const SAFE_ARRAY_FIND = Array.prototype.find;
const SAFE_ARRAY_FLAT_MAP = Array.prototype.flatMap;
const SAFE_ARRAY_SLICE = Array.prototype.slice;
const SAFE_ARRAY_PUSH = Array.prototype.push;
const SAFE_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS = Object.getOwnPropertyDescriptors;
const SAFE_REFLECT_OWN_KEYS = Reflect.ownKeys;
const SAFE_OBJECT_CREATE = Object.create;
const SAFE_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const SAFE_OBJECT_HAS_OWN = Object.hasOwn;
const SAFE_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const SAFE_OBJECT_KEYS = Object.keys;
const SAFE_OBJECT_ENTRIES = Object.entries;
const SAFE_NUMBER_IS_FINITE = Number.isFinite;
const SAFE_SET_CONSTRUCTOR = Set;
const SAFE_SET_HAS = Set.prototype.has;
const SAFE_SET_ADD = Set.prototype.add;
const SAFE_MAP_CONSTRUCTOR = Map;
const SAFE_MAP_HAS = Map.prototype.has;
const SAFE_MAP_SET = Map.prototype.set;
const SAFE_MAP_GET = Map.prototype.get;
const SAFE_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const SAFE_STRING_TRIM = String.prototype.trim;
const SAFE_STRING_STARTS_WITH = String.prototype.startsWith;
const SAFE_OBJECT_PROTOTYPE = Object.prototype;

function safeArrayMap(value, callback) { return SAFE_APPLY(SAFE_ARRAY_MAP, value, [callback]); }
function safeArrayFilter(value, callback) { return SAFE_APPLY(SAFE_ARRAY_FILTER, value, [callback]); }
function safeArrayFind(value, callback) { return SAFE_APPLY(SAFE_ARRAY_FIND, value, [callback]); }
function safeArrayFlatMap(value, callback) { return SAFE_APPLY(SAFE_ARRAY_FLAT_MAP, value, [callback]); }
function safeArraySlice(value, start, end) {
  return SAFE_APPLY(SAFE_ARRAY_SLICE, value, end === undefined ? [start] : [start, end]);
}
function safeArrayPush(value, item) { return SAFE_APPLY(SAFE_ARRAY_PUSH, value, [item]); }
function safeSetHas(value, item) { return SAFE_APPLY(SAFE_SET_HAS, value, [item]); }
function safeSetAdd(value, item) { return SAFE_APPLY(SAFE_SET_ADD, value, [item]); }
function safeMapHas(value, item) { return SAFE_APPLY(SAFE_MAP_HAS, value, [item]); }
function safeMapSet(value, key, item) { return SAFE_APPLY(SAFE_MAP_SET, value, [key, item]); }
function safeMapGet(value, key) { return SAFE_APPLY(SAFE_MAP_GET, value, [key]); }
function safeObjectHasOwn(value, key) { return SAFE_APPLY(SAFE_HAS_OWN_PROPERTY, value, [key]); }
function safeStringTrim(value) { return SAFE_APPLY(SAFE_STRING_TRIM, value, []); }
function safeStringStartsWith(value, prefix) { return SAFE_APPLY(SAFE_STRING_STARTS_WITH, value, [prefix]); }
function safeArrayConcat(left, right) {
  const output = [];
  for (let index = 0; index < left.length; index += 1) safeArrayPush(output, left[index]);
  for (let index = 0; index < right.length; index += 1) safeArrayPush(output, right[index]);
  return output;
}
function safeObjectEntries(value) {
  const keys = SAFE_OBJECT_KEYS(value);
  const entries = [];
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    safeArrayPush(entries, [key, value[key]]);
  }
  return entries;
}

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function ownDataRecord(value, label, allowedKeys = null) {
  if (!value || typeof value !== 'object' || SAFE_ARRAY_IS_ARRAY(value)) {
    throw new TypeError(label + ' must be a plain own-data object');
  }
  let prototype;
  let descriptors;
  try {
    prototype = SAFE_OBJECT_GET_PROTOTYPE_OF(value);
    descriptors = SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(value);
  } catch (_reflectionError) {
    throw new TypeError(label + ' descriptors must be safely readable');
  }
  if (prototype !== SAFE_OBJECT_PROTOTYPE && prototype !== null) {
    throw new TypeError(label + ' must not inherit configuration values');
  }
  const keys = SAFE_REFLECT_OWN_KEYS(descriptors);
  const output = SAFE_OBJECT_CREATE(null);
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (typeof key !== 'string') {
      throw new TypeError(label + ' cannot contain symbol keys');
    }
    const descriptor = descriptors[key];
    if (!safeObjectHasOwn(descriptor, 'value')
        || descriptor.enumerable !== true) {
      throw new TypeError(label + ' must contain enumerable own data properties only');
    }
    if (allowedKeys && !safeSetHas(allowedKeys, key)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_OPTION_UNSUPPORTED',
        label + ' contains unsupported option: ' + key);
    }
    SAFE_OBJECT_DEFINE_PROPERTY(output, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return output;
}

function normalizePolicyOptions(policyOptions) {
  const allowed = new SAFE_SET_CONSTRUCTOR();
  safeSetAdd(allowed, 'actionResolvers');
  safeSetAdd(allowed, 'weights');
  const supplied = policyOptions === undefined
    ? SAFE_OBJECT_CREATE(null)
    : ownDataRecord(policyOptions, 'policyOptions', allowed);

  const actionResolvers = SAFE_OBJECT_HAS_OWN(supplied, 'actionResolvers')
    ? ownDataRecord(supplied.actionResolvers, 'policyOptions.actionResolvers')
    : SAFE_OBJECT_CREATE(null);
  const resolverEntries = safeObjectEntries(actionResolvers);
  for (let index = 0; index < resolverEntries.length; index += 1) {
    const name = resolverEntries[index][0];
    const resolver = resolverEntries[index][1];
    if (!safeStringTrim(name) || name === '__proto__' || name === 'constructor'
        || typeof resolver !== 'function') {
      throw new TypeError('policyOptions.actionResolvers must map safe nonempty names to resolver functions');
    }
  }

  const weights = { ...StrategicPolicy.DEFAULT_WEIGHTS };
  if (SAFE_OBJECT_HAS_OWN(supplied, 'weights')) {
    const overrides = ownDataRecord(supplied.weights, 'policyOptions.weights');
    const weightEntries = safeObjectEntries(overrides);
    for (let index = 0; index < weightEntries.length; index += 1) {
      const name = weightEntries[index][0];
      const value = weightEntries[index][1];
      if (!SAFE_OBJECT_HAS_OWN(StrategicPolicy.DEFAULT_WEIGHTS, name)) {
        fail('STRATEGIC_HYPOTHESIS_POLICY_WEIGHT_UNSUPPORTED',
          'policyOptions.weights contains an unsupported material weight: ' + name);
      }
      if (typeof value !== 'number' || !SAFE_NUMBER_IS_FINITE(value) || value < 0) {
        throw new TypeError('policyOptions.weights values must be finite nonnegative numbers');
      }
      weights[name] = value;
    }
  }

  return { actionResolvers, weights };
}

function scorePolicyWorld({
  initialState, actorId, legalActions, actionResolvers, weights, hypothesisScenario
}) {
  const decision = PolicyRuntime.chooseMechanicsMove({
    state: { combatants: initialState },
    actorId,
    legalActions,
    actionResolvers,
    weights,
    // This exact sanitized scenario carries the private Engine-assumption
    // capability issued by LiveHypothesis. Do not clone or reconstruct it:
    // StrategicPolicy validates its identity before applying Aegis allocation.
    hypothesisScenario,
    // The runtime owns the mechanic-state knownness gate and preserves the
    // original source candidate after deterministic scoring.
    luckSamples: 0,
    randomSeed: FIXED_RANDOM_SEED
  });
  if (!decision || decision.task !== 'strategic_move_selection'
      || !SAFE_ARRAY_IS_ARRAY(decision.rankedActions)
      || decision.rankedActions.length !== legalActions.length) {
    fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_COVERAGE_INCOMPLETE',
      'PolicyRuntime did not return one row for every current-world candidate');
  }
  const hasQualifiedHeuristic = decision.evaluatorQualification === POLICY_QUALIFICATION;
  const isExplicitAbstention = decision.evaluatorQualification == null
    && typeof decision.selectionStatus === 'string'
    && safeStringStartsWith(decision.selectionStatus, 'abstain_');
  if (!hasQualifiedHeuristic && !isExplicitAbstention) {
    fail('STRATEGIC_HYPOTHESIS_POLICY_EVALUATOR_UNQUALIFIED',
      'mechanics-world adapter accepts only the maintained reference heuristic or an explicit typed input abstention');
  }

  const actionByExecutionKey = new SAFE_MAP_CONSTRUCTOR();
  for (let actionIndex = 0; actionIndex < legalActions.length; actionIndex += 1) {
    const action = legalActions[actionIndex];
    const executionKey = LiveHypothesis.candidateExecutionIdentity(action);
    if (safeMapHas(actionByExecutionKey, executionKey)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_CANDIDATE_IDENTITY_LOST',
        'the world candidate set contains duplicate execution identities');
    }
    safeMapSet(actionByExecutionKey, executionKey, action);
  }
  const seenExecutionKeys = new SAFE_SET_CONSTRUCTOR();
  let seenExecutionKeyCount = 0;
  const rankedActions = [];
  const candidateScores = [];
  let nextEligibleRank = 1;
  for (let rowIndex = 0; rowIndex < decision.rankedActions.length; rowIndex += 1) {
    const row = decision.rankedActions[rowIndex];
    if (!row || typeof row !== 'object' || SAFE_ARRAY_IS_ARRAY(row)
        || (row.rankingEligible !== true && row.rankingEligible !== false)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_ROW_INVALID',
        'PolicyRuntime returned a malformed ranked action row');
    }
    const action = row.action;
    const executionKey = action && LiveHypothesis.candidateExecutionIdentity(action);
    const originalAction = executionKey == null ? null : safeMapGet(actionByExecutionKey, executionKey);
    if (!originalAction || action !== originalAction
        || LiveHypothesis.candidateContractIdentity(action)
          !== LiveHypothesis.candidateContractIdentity(originalAction)
        || safeSetHas(seenExecutionKeys, executionKey)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_CANDIDATE_IDENTITY_LOST',
        'PolicyRuntime did not preserve a unique exact source candidate object');
    }
    safeSetAdd(seenExecutionKeys, executionKey);
    seenExecutionKeyCount += 1;
    const decisionScore = row.decisionScore;
    if (hasQualifiedHeuristic && row.rankingEligible
        && (typeof decisionScore !== 'number' || !SAFE_NUMBER_IS_FINITE(decisionScore))) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_VALUE_INVALID',
        'a rankable StrategicPolicy candidate must have a finite deterministic score');
    }
    if ((!hasQualifiedHeuristic || !row.rankingEligible) && decisionScore != null) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_VALUE_INVALID',
        'an abstained or unrankable candidate must not retain a decision score');
    }
    if (isExplicitAbstention && row.rankingEligible) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_ABSTENTION_INVALID',
        'a policy input abstention must preserve every candidate without assigning a score');
    }
    const decisionBasis = typeof row.decisionBasis === 'string' && safeStringTrim(row.decisionBasis)
      ? row.decisionBasis : null;
    const uncertainty = SAFE_ARRAY_IS_ARRAY(row.procResolutionUncertainty)
      ? safeArrayFilter(row.procResolutionUncertainty, value => typeof value === 'string' && safeStringTrim(value))
      : [];
    const validation = row.inputValidation && typeof row.inputValidation === 'object'
      && !SAFE_ARRAY_IS_ARRAY(row.inputValidation)
      ? {
        status: typeof row.inputValidation.status === 'string' ? row.inputValidation.status : null,
        code: typeof row.inputValidation.code === 'string' ? row.inputValidation.code : null,
        field: typeof row.inputValidation.field === 'string' ? row.inputValidation.field : null,
        fields: SAFE_ARRAY_IS_ARRAY(row.inputValidation.fields)
          ? safeArrayFilter(row.inputValidation.fields, value => typeof value === 'string') : [],
        reasons: SAFE_ARRAY_IS_ARRAY(row.inputValidation.reasons)
          ? safeArrayMap(safeArrayFilter(row.inputValidation.reasons, value => value && typeof value === 'object'), value => ({
            field: typeof value.field === 'string' ? value.field : null,
            code: typeof value.code === 'string' ? value.code : null,
            reason: typeof value.reason === 'string' ? value.reason : null
          })) : []
      } : null;
    const deterministic = row.deterministic && typeof row.deterministic === 'object'
      && !SAFE_ARRAY_IS_ARRAY(row.deterministic)
      ? {
        reasonCode: typeof row.deterministic.reasonCode === 'string'
          ? row.deterministic.reasonCode : null,
        unresolvedInputs: SAFE_ARRAY_IS_ARRAY(row.deterministic.unresolvedInputs)
          ? safeArrayFilter(safeArrayMap(row.deterministic.unresolvedInputs, value => typeof value === 'string'
            ? value : value && typeof value.field === 'string' ? value.field : null),
            value => typeof value === 'string' && safeStringTrim(value))
          : []
      } : null;

    safeArrayPush(rankedActions, {
      action: originalAction,
      rankingEligible: row.rankingEligible,
      decisionScore: row.rankingEligible ? decisionScore : null,
      decisionBasis,
      procResolutionUncertainty: uncertainty,
      ...(validation ? { inputValidation: validation } : {}),
      ...(deterministic ? { deterministic } : {})
    });
    safeArrayPush(candidateScores, {
      executionKey,
      rankingEligible: row.rankingEligible,
      decisionScore: row.rankingEligible ? decisionScore : null,
      decisionBasis,
      rank: row.rankingEligible ? nextEligibleRank++ : null
    });
  }
  if (seenExecutionKeyCount !== legalActions.length) {
    fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_COVERAGE_INCOMPLETE',
      'PolicyRuntime omitted or duplicated one or more source candidate rows');
  }
  return {
    rankedActions,
    candidateScores,
    decision: {
      modelVersion: decision.modelVersion,
      scope: decision.scope,
      evaluator: decision.evaluator,
      evaluatorModel: decision.evaluatorModel,
      evaluatorQualification: decision.evaluatorQualification,
      selectionStatus: decision.selectionStatus,
      chosenDecisionBasis: decision.chosenDecisionBasis
    }
  };
}

function scoreStrategicMovesAcrossMechanicsHypotheses({
  hypothesisSet,
  actorId,
  legalActions,
  candidateSetProvider = null,
  policyOptions
} = {}) {
  if (typeof actorId !== 'string' || !safeStringTrim(actorId)) {
    throw new TypeError('actorId must be a nonempty current-viewer actor identity');
  }
  if (!SAFE_ARRAY_IS_ARRAY(legalActions)) {
    throw new TypeError('legalActions must be the baseline current-viewer candidate array');
  }
  if (candidateSetProvider != null && typeof candidateSetProvider !== 'function') {
    throw new TypeError('candidateSetProvider must be the maintained synchronous per-world candidate provider');
  }
  if (!hypothesisSet || !SAFE_ARRAY_IS_ARRAY(hypothesisSet.scenarios)
      || hypothesisSet.scenarios.length === 0) {
    throw new TypeError('hypothesisSet must contain at least one mechanics world');
  }
  const normalized = normalizePolicyOptions(policyOptions);
  const worldDiagnostics = safeArrayMap(hypothesisSet.scenarios, (scenario, worldIndex) => ({
    worldIndex,
    scenarioId: String(scenario.scenarioId),
    status: 'not_scored_no_outcome_resolvable_candidates',
    modelVersion: null,
    scope: null,
    evaluator: null,
    evaluatorQualification: null,
    selectionStatus: null,
    candidateCount: 0,
    scoreableCandidateCount: 0,
    rankingEligibleCandidateCount: 0
  }));
  const scoreRowsByWorld = safeArrayMap(hypothesisSet.scenarios, () => []);

  const ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet,
    actorId,
    legalActions,
    candidateSetProvider,
    scoreScenario({ initialState, legalActions: worldActions, scenario, worldIndex }) {
      if (!SAFE_NUMBER_IS_SAFE_INTEGER(worldIndex) || worldIndex < 0
          || worldIndex >= worldDiagnostics.length
          || worldDiagnostics[worldIndex].status !== 'not_scored_no_outcome_resolvable_candidates'
          || worldDiagnostics[worldIndex].scenarioId !== String(scenario.scenarioId)) {
        fail('STRATEGIC_HYPOTHESIS_POLICY_WORLD_IDENTITY_INVALID',
          'the world scorer received a duplicate or mismatched mechanics-world identity');
      }
      const scored = scorePolicyWorld({
        initialState,
        actorId,
        legalActions: worldActions,
        actionResolvers: normalized.actionResolvers,
        weights: normalized.weights,
        hypothesisScenario: scenario
      });
      const diagnostic = worldDiagnostics[worldIndex];
      const eligibleCount = safeArrayFilter(scored.candidateScores, row => row.rankingEligible).length;
      const selectionStatus = scored.decision.selectionStatus;
      diagnostic.status = scored.decision.evaluatorQualification === POLICY_QUALIFICATION
        ? (eligibleCount > 0 ? 'scored'
          : selectionStatus === 'abstain_unresolved_action_outcomes'
            ? 'abstained_unresolved_action_outcome'
            : 'abstained_unresolved_proc_outcome')
        : selectionStatus === 'abstain_incomplete_mechanic_state'
          ? 'abstained_incomplete_mechanic_state'
          : selectionStatus === 'abstain_incomplete_engine_input'
            ? 'abstained_incomplete_engine_input'
            : 'abstained_unresolved_action_outcome';
      diagnostic.modelVersion = scored.decision.modelVersion;
      diagnostic.scope = scored.decision.scope;
      diagnostic.evaluator = scored.decision.evaluator;
      diagnostic.evaluatorQualification = scored.decision.evaluatorQualification;
      diagnostic.selectionStatus = scored.decision.selectionStatus;
      diagnostic.candidateCount = worldActions.length;
      diagnostic.scoreableCandidateCount = scored.rankedActions.length;
      diagnostic.rankingEligibleCandidateCount =
        safeArrayFilter(scored.candidateScores, row => row.rankingEligible).length;
      scoreRowsByWorld[worldIndex] = scored.candidateScores;
      return { rankedActions: scored.rankedActions };
    }
  });

  const handleByExecutionKey = new SAFE_MAP_CONSTRUCTOR();
  for (let index = 0; index < ranking.rankedCandidates.length; index += 1) {
    const row = ranking.rankedCandidates[index];
    safeMapSet(handleByExecutionKey, row.executionKey, row.candidateHandle);
  }
  const worldPolicyEvaluations = safeArrayMap(worldDiagnostics, (diagnostic, worldIndex) => {
    const coverage = ranking.candidateSetCoverage.allWorlds[worldIndex];
    const candidateScores = safeArrayMap(scoreRowsByWorld[worldIndex], row => ({
      candidateHandle: safeMapGet(handleByExecutionKey, row.executionKey) || null,
      rankingEligible: row.rankingEligible,
      decisionScore: row.decisionScore,
      decisionBasis: row.decisionBasis,
      rank: row.rank
    }));
    // LiveHypothesis does not call PolicyRuntime for an unresolved candidate.
    // Preserve that exact candidate as an unscored row from its world-bound
    // availability receipt; do not submit it to the scorer or synthesize a score.
    const unresolvedCandidateScores = safeArrayFlatMap(ranking.rankedCandidates, candidate => {
      // Legacy availabilityByWorld.status intentionally groups action-outcome
      // and Engine-input failures. Use the richer disposition: PolicyRuntime's
      // engine_unscorable row is already in candidateScores and must not be
      // duplicated or relabelled as an action-outcome blocker.
      const unresolvedWorld = candidate.availability
        && SAFE_ARRAY_IS_ARRAY(candidate.availability.unresolvedOutcomeWorlds)
        ? safeArrayFind(candidate.availability.unresolvedOutcomeWorlds,
          row => row.worldIndex === worldIndex)
        : null;
      if (!unresolvedWorld || unresolvedWorld.disposition !== 'action_outcome_unresolved') {
        return [];
      }
      return [{
        candidateHandle: candidate.candidateHandle,
        disposition: 'action_outcome_unresolved',
        rankingEligible: false,
        decisionScore: null,
        decisionBasis: 'unresolved_action_outcome',
        rank: null,
        reasonCode: unresolvedWorld.reasonCode || 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN',
        unresolvedInputs: SAFE_ARRAY_IS_ARRAY(unresolvedWorld.unresolvedInputs)
          ? safeArraySlice(unresolvedWorld.unresolvedInputs, 0) : []
      }];
    });
    const allCandidatesActionUnresolved = (coverage?.candidateCount || 0) > 0
      && coverage?.scoreableCandidateCount === 0
      && unresolvedCandidateScores.length === coverage.candidateCount;
    const hasActionOutcomeUnresolved = unresolvedCandidateScores.length > 0;
    const unresolvedWorldStatus = allCandidatesActionUnresolved
      ? 'abstained_unresolved_action_outcome'
      : hasActionOutcomeUnresolved
        ? 'abstained_unresolved_action_outcome_with_partial_scores'
        : diagnostic.status;
    const unresolvedSelectionStatus = hasActionOutcomeUnresolved
      ? 'abstain_unresolved_action_outcomes' : diagnostic.selectionStatus;
    return {
      ...diagnostic,
      status: unresolvedWorldStatus,
      selectionStatus: unresolvedSelectionStatus,
      candidateCount: coverage?.candidateCount ?? diagnostic.candidateCount,
      scoreableCandidateCount: coverage?.scoreableCandidateCount ?? diagnostic.scoreableCandidateCount,
      rankingEligibleCandidateCount: diagnostic.rankingEligibleCandidateCount,
      candidateScores: safeArrayConcat(candidateScores, unresolvedCandidateScores)
    };
  });
  const firstPolicyWorld = safeArrayFind(worldPolicyEvaluations, row => row.modelVersion) || null;
  const firstQualifiedWorld = safeArrayFind(worldPolicyEvaluations, row =>
    row.evaluatorQualification === POLICY_QUALIFICATION) || null;
  return {
    schema: RESULT_SCHEMA,
    status: 'conditional_mechanics_hypothesis_analysis',
    policy: {
      modelVersion: firstPolicyWorld?.modelVersion || null,
      scope: firstPolicyWorld?.scope || 'not_scored',
      evaluator: firstQualifiedWorld?.evaluator || null,
      evaluatorQualification: firstQualifiedWorld?.evaluatorQualification || null,
      requiredEvaluatorQualification: POLICY_QUALIFICATION,
      // A reference evaluator may have produced partial sibling scores,
      // but a world with any unresolved legal outcome is not a qualified
      // world-level decision. Keep evaluatorQualification for diagnostics;
      // count only fully scored worlds here.
      qualifiedWorldCount: safeArrayFilter(worldPolicyEvaluations, row =>
        row.status === 'scored'
          && row.evaluatorQualification === POLICY_QUALIFICATION).length,
      abstainedWorldCount: safeArrayFilter(worldPolicyEvaluations, row =>
        safeStringStartsWith(row.status, 'abstained_')).length,
      actionResolverCount: SAFE_OBJECT_KEYS(normalized.actionResolvers).length,
      actionResolverProvenance: SAFE_OBJECT_KEYS(normalized.actionResolvers).length
        ? 'caller_supplied_not_authenticated_by_adapter' : 'none',
      weights: { ...normalized.weights },
      luckSampling: { status: 'disabled_for_world_comparison', samples: 0 }
    },
    ranking,
    candidateProvider: {
      mode: candidateSetProvider
        ? 'caller_supplied_per_mechanics_world_provider'
        : 'caller_verified_baseline_action_set',
      provenanceAuthenticatedByAdapter: false,
      worldsWithDispositionMetadata: safeArrayFilter(ranking.candidateSetCoverage.allWorlds,
        world => world.dispositionsAvailable).length,
      totalWorlds: ranking.worldCount
    },
    worldPolicyEvaluations,
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false,
    qualification: 'conditional_mechanics_world_ranking_only_not_source_quality_or_match_win_probability'
  };
}

module.exports = {
  RESULT_SCHEMA,
  scoreStrategicMovesAcrossMechanicsHypotheses
};
