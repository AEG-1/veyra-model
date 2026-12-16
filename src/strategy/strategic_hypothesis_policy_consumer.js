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

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function ownDataRecord(value, label, allowedKeys = null) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(label + ' must be a plain own-data object');
  }
  let prototype;
  let descriptors;
  try {
    prototype = Object.getPrototypeOf(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch (_reflectionError) {
    throw new TypeError(label + ' descriptors must be safely readable');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(label + ' must not inherit configuration values');
  }
  const keys = Reflect.ownKeys(descriptors);
  const output = Object.create(null);
  for (const key of keys) {
    if (typeof key !== 'string') {
      throw new TypeError(label + ' cannot contain symbol keys');
    }
    const descriptor = descriptors[key];
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || descriptor.enumerable !== true) {
      throw new TypeError(label + ' must contain enumerable own data properties only');
    }
    if (allowedKeys && !allowedKeys.has(key)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_OPTION_UNSUPPORTED',
        label + ' contains unsupported option: ' + key);
    }
    Object.defineProperty(output, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return output;
}

function normalizePolicyOptions(policyOptions) {
  const allowed = new Set(['actionResolvers', 'weights']);
  const supplied = policyOptions === undefined
    ? Object.create(null)
    : ownDataRecord(policyOptions, 'policyOptions', allowed);

  const actionResolvers = Object.hasOwn(supplied, 'actionResolvers')
    ? ownDataRecord(supplied.actionResolvers, 'policyOptions.actionResolvers')
    : Object.create(null);
  for (const [name, resolver] of Object.entries(actionResolvers)) {
    if (!name.trim() || name === '__proto__' || name === 'constructor'
        || typeof resolver !== 'function') {
      throw new TypeError('policyOptions.actionResolvers must map safe nonempty names to resolver functions');
    }
  }

  const weights = { ...StrategicPolicy.DEFAULT_WEIGHTS };
  if (Object.hasOwn(supplied, 'weights')) {
    const overrides = ownDataRecord(supplied.weights, 'policyOptions.weights');
    for (const [name, value] of Object.entries(overrides)) {
      if (!Object.hasOwn(StrategicPolicy.DEFAULT_WEIGHTS, name)) {
        fail('STRATEGIC_HYPOTHESIS_POLICY_WEIGHT_UNSUPPORTED',
          'policyOptions.weights contains an unsupported material weight: ' + name);
      }
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new TypeError('policyOptions.weights values must be finite nonnegative numbers');
      }
      weights[name] = value;
    }
  }

  return { actionResolvers, weights };
}

function scorePolicyWorld({ initialState, actorId, legalActions, actionResolvers, weights }) {
  const decision = PolicyRuntime.chooseMechanicsMove({
    state: { combatants: initialState },
    actorId,
    legalActions,
    actionResolvers,
    weights,
    // The runtime owns the mechanic-state knownness gate and preserves the
    // original source candidate after deterministic scoring.
    luckSamples: 0,
    randomSeed: FIXED_RANDOM_SEED
  });
  if (!decision || decision.task !== 'strategic_move_selection'
      || !Array.isArray(decision.rankedActions)
      || decision.rankedActions.length !== legalActions.length) {
    fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_COVERAGE_INCOMPLETE',
      'PolicyRuntime did not return one row for every current-world candidate');
  }
  const hasQualifiedHeuristic = decision.evaluatorQualification === POLICY_QUALIFICATION;
  const isExplicitAbstention = decision.evaluatorQualification == null
    && typeof decision.selectionStatus === 'string'
    && decision.selectionStatus.startsWith('abstain_');
  if (!hasQualifiedHeuristic && !isExplicitAbstention) {
    fail('STRATEGIC_HYPOTHESIS_POLICY_EVALUATOR_UNQUALIFIED',
      'mechanics-world adapter accepts only the maintained reference heuristic or an explicit typed input abstention');
  }

  const actionByExecutionKey = new Map();
  for (const action of legalActions) {
    const executionKey = LiveHypothesis.candidateExecutionIdentity(action);
    if (actionByExecutionKey.has(executionKey)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_CANDIDATE_IDENTITY_LOST',
        'the world candidate set contains duplicate execution identities');
    }
    actionByExecutionKey.set(executionKey, action);
  }
  const seenExecutionKeys = new Set();
  const rankedActions = [];
  const candidateScores = [];
  let nextEligibleRank = 1;
  for (const row of decision.rankedActions) {
    if (!row || typeof row !== 'object' || Array.isArray(row)
        || (row.rankingEligible !== true && row.rankingEligible !== false)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_ROW_INVALID',
        'PolicyRuntime returned a malformed ranked action row');
    }
    const action = row.action;
    const executionKey = action && LiveHypothesis.candidateExecutionIdentity(action);
    const originalAction = executionKey == null ? null : actionByExecutionKey.get(executionKey);
    if (!originalAction || action !== originalAction
        || LiveHypothesis.candidateContractIdentity(action)
          !== LiveHypothesis.candidateContractIdentity(originalAction)
        || seenExecutionKeys.has(executionKey)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_CANDIDATE_IDENTITY_LOST',
        'PolicyRuntime did not preserve a unique exact source candidate object');
    }
    seenExecutionKeys.add(executionKey);
    const decisionScore = row.decisionScore;
    if (hasQualifiedHeuristic && row.rankingEligible
        && (typeof decisionScore !== 'number' || !Number.isFinite(decisionScore))) {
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
    const decisionBasis = typeof row.decisionBasis === 'string' && row.decisionBasis.trim()
      ? row.decisionBasis : null;
    const uncertainty = Array.isArray(row.procResolutionUncertainty)
      ? row.procResolutionUncertainty.filter(value => typeof value === 'string' && value.trim())
      : [];
    const validation = row.inputValidation && typeof row.inputValidation === 'object'
      && !Array.isArray(row.inputValidation)
      ? {
        status: typeof row.inputValidation.status === 'string' ? row.inputValidation.status : null,
        code: typeof row.inputValidation.code === 'string' ? row.inputValidation.code : null,
        field: typeof row.inputValidation.field === 'string' ? row.inputValidation.field : null,
        fields: Array.isArray(row.inputValidation.fields)
          ? row.inputValidation.fields.filter(value => typeof value === 'string') : [],
        reasons: Array.isArray(row.inputValidation.reasons)
          ? row.inputValidation.reasons.filter(value => value && typeof value === 'object').map(value => ({
            field: typeof value.field === 'string' ? value.field : null,
            code: typeof value.code === 'string' ? value.code : null,
            reason: typeof value.reason === 'string' ? value.reason : null
          })) : []
      } : null;
    const deterministic = row.deterministic && typeof row.deterministic === 'object'
      && !Array.isArray(row.deterministic)
      ? {
        reasonCode: typeof row.deterministic.reasonCode === 'string'
          ? row.deterministic.reasonCode : null,
        unresolvedInputs: Array.isArray(row.deterministic.unresolvedInputs)
          ? row.deterministic.unresolvedInputs.map(value => typeof value === 'string'
            ? value : value && typeof value.field === 'string' ? value.field : null)
            .filter(value => typeof value === 'string' && value.trim())
          : []
      } : null;

    rankedActions.push({
      action: originalAction,
      rankingEligible: row.rankingEligible,
      decisionScore: row.rankingEligible ? decisionScore : null,
      decisionBasis,
      procResolutionUncertainty: uncertainty,
      ...(validation ? { inputValidation: validation } : {}),
      ...(deterministic ? { deterministic } : {})
    });
    candidateScores.push({
      executionKey,
      rankingEligible: row.rankingEligible,
      decisionScore: row.rankingEligible ? decisionScore : null,
      decisionBasis,
      rank: row.rankingEligible ? nextEligibleRank++ : null
    });
  }
  if (seenExecutionKeys.size !== legalActions.length) {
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
  if (typeof actorId !== 'string' || !actorId.trim()) {
    throw new TypeError('actorId must be a nonempty current-viewer actor identity');
  }
  if (!Array.isArray(legalActions)) {
    throw new TypeError('legalActions must be the baseline current-viewer candidate array');
  }
  if (candidateSetProvider != null && typeof candidateSetProvider !== 'function') {
    throw new TypeError('candidateSetProvider must be the maintained synchronous per-world candidate provider');
  }
  if (!hypothesisSet || !Array.isArray(hypothesisSet.scenarios)
      || hypothesisSet.scenarios.length === 0) {
    throw new TypeError('hypothesisSet must contain at least one mechanics world');
  }
  const normalized = normalizePolicyOptions(policyOptions);
  const worldDiagnostics = hypothesisSet.scenarios.map((scenario, worldIndex) => ({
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
  const scoreRowsByWorld = hypothesisSet.scenarios.map(() => []);

  const ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet,
    actorId,
    legalActions,
    candidateSetProvider,
    scoreScenario({ initialState, legalActions: worldActions, scenario, worldIndex }) {
      if (!Number.isSafeInteger(worldIndex) || worldIndex < 0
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
        weights: normalized.weights
      });
      const diagnostic = worldDiagnostics[worldIndex];
      const eligibleCount = scored.candidateScores.filter(row => row.rankingEligible).length;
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
        scored.candidateScores.filter(row => row.rankingEligible).length;
      scoreRowsByWorld[worldIndex] = scored.candidateScores;
      return { rankedActions: scored.rankedActions };
    }
  });

  const handleByExecutionKey = new Map(ranking.rankedCandidates.map(row =>
    [row.executionKey, row.candidateHandle]));
  const worldPolicyEvaluations = worldDiagnostics.map((diagnostic, worldIndex) => {
    const coverage = ranking.candidateSetCoverage.allWorlds[worldIndex];
    const candidateScores = scoreRowsByWorld[worldIndex].map(row => ({
      candidateHandle: handleByExecutionKey.get(row.executionKey) || null,
      rankingEligible: row.rankingEligible,
      decisionScore: row.decisionScore,
      decisionBasis: row.decisionBasis,
      rank: row.rank
    }));
    // LiveHypothesis does not call PolicyRuntime for an unresolved candidate.
    // Preserve that exact candidate as an unscored row from its world-bound
    // availability receipt; do not submit it to the scorer or synthesize a score.
    const unresolvedCandidateScores = ranking.rankedCandidates.flatMap(candidate => {
      // Legacy availabilityByWorld.status intentionally groups action-outcome
      // and Engine-input failures. Use the richer disposition: PolicyRuntime's
      // engine_unscorable row is already in candidateScores and must not be
      // duplicated or relabelled as an action-outcome blocker.
      const unresolvedWorld = candidate.availability?.unresolvedOutcomeWorlds
        ?.find(row => row.worldIndex === worldIndex);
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
        unresolvedInputs: Array.isArray(unresolvedWorld.unresolvedInputs)
          ? unresolvedWorld.unresolvedInputs.slice() : []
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
      candidateScores: [...candidateScores, ...unresolvedCandidateScores]
    };
  });
  const firstPolicyWorld = worldPolicyEvaluations.find(row => row.modelVersion) || null;
  const firstQualifiedWorld = worldPolicyEvaluations.find(row =>
    row.evaluatorQualification === POLICY_QUALIFICATION) || null;
  // The lower-level R267 union labels any callback as source-bound. This
  // adapter accepts a generic caller callback for synthetic/conditional
  // analysis, but does not authenticate the callback's provider identity or
  // evidence. Correct that attribution at the public Strategic Move boundary.
  const rankingWithProviderDisposition = {
    ...ranking,
    candidateSetSource: candidateSetProvider
      ? 'caller_supplied_per_mechanics_world_provider_not_source_authenticated'
      : ranking.candidateSetSource
  };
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
      qualifiedWorldCount: worldPolicyEvaluations.filter(row =>
        row.status === 'scored'
          && row.evaluatorQualification === POLICY_QUALIFICATION).length,
      abstainedWorldCount: worldPolicyEvaluations.filter(row =>
        row.status.startsWith('abstained_')).length,
      actionResolverCount: Object.keys(normalized.actionResolvers).length,
      actionResolverProvenance: Object.keys(normalized.actionResolvers).length
        ? 'caller_supplied_not_authenticated_by_adapter' : 'none',
      weights: { ...normalized.weights },
      luckSampling: { status: 'disabled_for_world_comparison', samples: 0 }
    },
    ranking: rankingWithProviderDisposition,
    candidateProvider: {
      mode: candidateSetProvider
        ? 'caller_supplied_per_mechanics_world_provider'
        : 'caller_verified_baseline_action_set',
      provenanceAuthenticatedByAdapter: false,
      worldsWithDispositionMetadata: ranking.candidateSetCoverage.allWorlds
        .filter(world => world.dispositionsAvailable).length,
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
