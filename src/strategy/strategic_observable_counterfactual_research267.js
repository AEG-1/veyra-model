
'use strict';

// Research267: root-level actor-observable counterfactual comparison.
// The transition simulator may use a supplied hidden-state completion to
// resolve mechanics, but the candidate set must be identical from the actor's
// observation across every completion. Action selection is based on maximin
// utility over the supplied completion set; an incomplete set can never emit
// a recommendation.

const {
  buildActorObservableSelectorInput,
  counterfactualActionExecutionKey,
  hashJson,
  runCounterfactualActionComparison,
  validateActionSet
} = __require("src/strategy/strategic_counterfactual_runner_research173.js");

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${label} must be a nonempty string`);
  return value.trim();
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]));
  }
  return value;
}

function stableJson(value) {
  return JSON.stringify(stableValue(value));
}

function validateHiddenStateSet(hiddenStateSet) {
  if (!hiddenStateSet || typeof hiddenStateSet !== 'object' || Array.isArray(hiddenStateSet)) {
    throw new TypeError('hiddenStateSet is required; incomplete is the only safe default');
  }
  const id = requireText(hiddenStateSet.id, 'hiddenStateSet.id');
  const version = requireText(hiddenStateSet.version, 'hiddenStateSet.version');
  if (typeof hiddenStateSet.complete !== 'boolean') {
    throw new TypeError('hiddenStateSet.complete must be an explicit boolean');
  }
  if (hiddenStateSet.complete) {
    requireText(hiddenStateSet.completenessEvidenceRef, 'hiddenStateSet.completenessEvidenceRef');
    if (typeof hiddenStateSet.completenessEvidenceSha256 !== 'string'
        || !/^[0-9a-f]{64}$/i.test(hiddenStateSet.completenessEvidenceSha256)) {
      throw new TypeError('a complete hiddenStateSet requires a 64-character completenessEvidenceSha256');
    }
  }
  return {
    id,
    version,
    complete: hiddenStateSet.complete,
    completenessEvidenceRef: hiddenStateSet.complete ? hiddenStateSet.completenessEvidenceRef : null,
    completenessEvidenceSha256: hiddenStateSet.complete ? hiddenStateSet.completenessEvidenceSha256.toLowerCase() : null
  };
}

function projectSortedActorObservableActions({ roster, actorId, legalActions, perspectiveSide, ply = 0 } = {}) {
  if (!Array.isArray(roster) || !Array.isArray(legalActions) || legalActions.length === 0) {
    throw new TypeError('R267 sorted projection requires a roster and complete nonempty legal action array');
  }
  const projection = buildActorObservableSelectorInput({ roster, actorId: String(actorId), legalActions, perspectiveSide, ply });
  const rows = projection.candidates.map((candidate, index) => {
    const view = { ...candidate }; delete view.handle;
    return { view, key: stableJson(view), action: legalActions[index] };
  }).sort((a, b) => a.key.localeCompare(b.key));
  for (let index = 1; index < rows.length; index += 1) {
    if (rows[index - 1].key === rows[index].key) {
      const error = new Error('distinct legal actions collapse to the same actor-observable candidate view');
      error.code = 'OBSERVABLE_ROOT_ACTION_VIEW_COLLISION'; throw error;
    }
  }
  const actionKeys = rows.map(row => counterfactualActionExecutionKey(row.action));
  if (new Set(actionKeys).size !== actionKeys.length) {
    const error = new Error('root action execution identities collide after observable candidate sorting');
    error.code = 'OBSERVABLE_ROOT_ACTION_EXECUTION_COLLISION'; throw error;
  }
  return { projection, actions: rows.map(row => row.action), actionKeys,
    candidateViews: rows.map(row => row.view), candidateKeys: rows.map(row => row.key),
    visibleProjectionKey: stableJson({ observation: projection.observation, candidates: rows.map(row => row.view) }) };
}

function projectAndSortRootActions(scenario, legalActionsProvider, perspectiveSide) {
  const actorId = String(scenario.initialActorId);
  const context = {
    scenarioId: scenario.scenarioId,
    phase: 'counterfactual_root_preflight',
    ply: 0,
    branchId: `${scenario.scenarioId}:counterfactual:root-preflight`
  };
  const provided = legalActionsProvider(structuredClone(scenario.initialState), actorId, context);
  const validated = validateActionSet(scenario.initialState, actorId, provided);
  const initialProjection = buildActorObservableSelectorInput({
    roster: scenario.initialState,
    actorId,
    legalActions: validated,
    perspectiveSide,
    ply: 0
  });
  const projectedRows = initialProjection.candidates.map((candidate, index) => {
    const view = { ...candidate };
    delete view.handle;
    return { action: validated[index], view, key: stableJson(view) };
  });
  projectedRows.sort((a, b) => a.key.localeCompare(b.key));
  const duplicateProjection = projectedRows.find((row, index) => index > 0 && row.key === projectedRows[index - 1].key);
  if (duplicateProjection) {
    const error = new Error('two distinct legal actions collapse to the same actor-observable candidate view');
    error.code = 'OBSERVABLE_ROOT_ACTION_VIEW_COLLISION';
    throw error;
  }
  const actions = projectedRows.map(row => row.action);
  const actionKeys = actions.map(counterfactualActionExecutionKey);
  if (new Set(actionKeys).size !== actionKeys.length) {
    const error = new Error('root action execution identities collide after observable candidate sorting');
    error.code = 'OBSERVABLE_ROOT_ACTION_EXECUTION_COLLISION';
    throw error;
  }
  const projection = buildActorObservableSelectorInput({ roster: scenario.initialState, actorId,
    legalActions: actions, perspectiveSide, ply: 0 });
  const actionKeyToHandle = new Map(actionKeys.map((key, index) => [key, projection.candidates[index].handle]));
  return {
    actorId,
    provided: { ...structuredClone(provided), actions: structuredClone(actions) },
    actions,
    actionKeys,
    actionKeyToHandle,
    projection,
    visibleProjectionKey: stableJson({ observation: projection.observation, candidates: projection.candidates })
  };
}

function validateOneDecisionSet(scenarios) {
  const first = scenarios[0];
  const fields = ['sourceMatchId', 'sourceMatchStartedAtMs', 'sourceMatchFinalAtMs', 'scenarioStartedAtMs', 'randomSeed', 'initialActorId', 'syntheticOnly', 'sourceEvidenceRef', 'initialStateEvidenceRef', 'sourceEvidenceSha256'];
  for (let index = 1; index < scenarios.length; index += 1) {
    const scenario = scenarios[index];
    for (const field of fields) {
      if (scenario[field] !== first[field]) {
        const error = new Error(`hidden-state completions must share one decision context; ${field} differs`);
        error.code = 'OBSERVABLE_DECISION_CONTEXT_MISMATCH';
        error.field = field;
        error.scenarioId = String(scenario.scenarioId);
        throw error;
      }
    }
    if (stableJson(scenario.initiativeOrder) !== stableJson(first.initiativeOrder)) {
      const error = new Error('hidden-state completions must share the same scheduled actor order');
      error.code = 'OBSERVABLE_DECISION_SCHEDULER_MISMATCH';
      throw error;
    }
  }
}

function validateHiddenStateCompletionContext({ informationSetId, hiddenStateSet, scenarios, perspectiveSide = 'ally' } = {}) {
  requireText(informationSetId, 'informationSetId');
  const set = validateHiddenStateSet(hiddenStateSet);
  if (!Array.isArray(scenarios) || scenarios.length < 2) throw new TypeError('scenarios must contain at least two hidden-state completions');
  if (!['ally', 'enemy'].includes(perspectiveSide)) throw new TypeError('perspectiveSide must be ally or enemy');
  const scenarioIds = scenarios.map((scenario, index) => requireText(scenario?.scenarioId, `scenarios[${index}].scenarioId`));
  if (new Set(scenarioIds).size !== scenarioIds.length) throw new RangeError('hidden-state completion scenarioIds must be unique');
  validateOneDecisionSet(scenarios);
  return { informationSetId, hiddenStateSet: set, scenarioIds, perspectiveSide, scenarioCount: scenarios.length };
}


/**
 * Compare every root legal action across actor-observation-equivalent hidden
 * state completions. Candidate ranking is maximin terminal utility across the
 * supplied set. No probability is assigned to the completions, and no branch
 * trace/full state is returned. A candidate is withheld as a recommendation
 * unless the caller supplies a completeness evidence record; even then the
 * result remains unqualified until legality and source authentication pass.
 */
function runActorObservableCounterfactualRobustness({
  informationSetId,
  hiddenStateSet,
  scenarios,
  legalActionsProvider,
  perspectiveSide = 'ally',
  ...comparisonOptions
} = {}) {
  requireText(informationSetId, 'informationSetId');
  const set = validateHiddenStateSet(hiddenStateSet);
  if (!Array.isArray(scenarios) || scenarios.length < 2) {
    throw new TypeError('scenarios must contain at least two hidden-state completions');
  }
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required');
  if (!['ally', 'enemy'].includes(perspectiveSide)) throw new TypeError('perspectiveSide must be ally or enemy');
  if (comparisonOptions.informationMode !== 'full_information_diagnostic') {
    throw new TypeError('the underlying branch simulator must be explicitly labelled full_information_diagnostic');
  }
  if (comparisonOptions.continuationPolicy !== 'actor_observable_policy') {
    throw new TypeError('root-observable robustness requires actor_observable_policy continuation');
  }
  const scenarioIds = scenarios.map((scenario, index) => requireText(scenario?.scenarioId, `scenarios[${index}].scenarioId`));
  if (new Set(scenarioIds).size !== scenarioIds.length) throw new RangeError('hidden-state completion scenarioIds must be unique');
  validateOneDecisionSet(scenarios);

  const rootSets = new Map();
  let referenceProjection = null;
  let referenceProjectionKey = null;
  for (const scenario of scenarios) {
    const root = projectAndSortRootActions(scenario, legalActionsProvider, perspectiveSide);
    if (referenceProjectionKey == null) {
      referenceProjection = root.projection;
      referenceProjectionKey = root.visibleProjectionKey;
    } else if (root.visibleProjectionKey !== referenceProjectionKey) {
      const error = new Error(`scenario ${scenario.scenarioId} does not share the same actor-visible state and legal alternatives`);
      error.code = 'OBSERVABLE_INFORMATION_SET_MISMATCH';
      error.scenarioId = String(scenario.scenarioId);
      throw error;
    }
    rootSets.set(String(scenario.scenarioId), root);
  }

  // Reuse the exact preflight legal-action response above. Subsequent branch
  // re-enumerations still call the underlying provider and must match the
  // forced action by R265's execution identity.
  const wrappedLegalActionsProvider = (roster, actorId, context = {}) => {
    if (context.phase === 'counterfactual_root_preflight') {
      const cached = rootSets.get(String(context.scenarioId));
      if (!cached) throw new Error(`missing preflight legal-action cache for ${context.scenarioId}`);
      if (String(actorId) !== cached.actorId) throw new Error(`root actor changed for ${context.scenarioId}`);
      return structuredClone(cached.provided);
    }
    return legalActionsProvider(roster, actorId, context);
  };

  const comparison = runCounterfactualActionComparison({
    scenarios,
    legalActionsProvider: wrappedLegalActionsProvider,
    perspectiveSide,
    ...comparisonOptions
  });
  const candidateViews = referenceProjection.candidates.map(candidate => ({ ...candidate }));
  const perCandidate = new Map(candidateViews.map(candidate => [candidate.handle, {
    ...candidate,
    worldUtilities: [],
    wins: 0,
    draws: 0,
    losses: 0
  }]));
  const worldBestHandles = [];

  for (const decision of comparison.decisions) {
    const root = rootSets.get(String(decision.scenarioId));
    if (!root) throw new Error(`counterfactual result has an unknown scenario ${decision.scenarioId}`);
    const scenarioRows = decision.rankedActions.map(row => {
      const handle = root.actionKeyToHandle.get(row.actionKey);
      if (!handle || !perCandidate.has(handle)) {
        const error = new Error(`counterfactual result cannot be mapped to actor-observable candidate for ${decision.scenarioId}`);
        error.code = 'OBSERVABLE_RESULT_ACTION_MAPPING_FAILED';
        throw error;
      }
      return { handle, utility: row.terminalUtility };
    });
    if (scenarioRows.length !== perCandidate.size || new Set(scenarioRows.map(row => row.handle)).size !== perCandidate.size) {
      throw new Error(`counterfactual branch coverage is incomplete for hidden-state completion ${decision.scenarioId}`);
    }
    const worldBestUtility = Math.max(...scenarioRows.map(row => row.utility));
    const winners = scenarioRows.filter(row => row.utility === worldBestUtility).map(row => row.handle).sort();
    worldBestHandles.push(winners.length === 1 ? winners[0] : null);
    for (const row of scenarioRows) {
      const aggregate = perCandidate.get(row.handle);
      aggregate.worldUtilities.push(row.utility);
      if (row.utility === 1) aggregate.wins += 1;
      else if (row.utility === 0.5) aggregate.draws += 1;
      else aggregate.losses += 1;
    }
  }

  const ranked = [...perCandidate.values()].map(row => {
    const worstCaseUtility = Math.min(...row.worldUtilities);
    const bestCaseUtility = Math.max(...row.worldUtilities);
    return {
      handle: row.handle,
      skill: row.skill,
      kind: row.kind,
      target: row.target,
      ...(row.mode !== undefined ? { mode: row.mode } : {}),
      ...(row.variant !== undefined ? { variant: row.variant } : {}),
      ...(row.targetCount !== undefined ? { targetCount: row.targetCount } : {}),
      ...(row.cost !== undefined ? { cost: row.cost } : {}),
      ...(row.tokenCost !== undefined ? { tokenCost: row.tokenCost } : {}),
      ...(row.resourceCost !== undefined ? { resourceCost: row.resourceCost } : {}),
      worldCount: row.worldUtilities.length,
      wins: row.wins,
      draws: row.draws,
      losses: row.losses,
      worstCaseTerminalUtility: worstCaseUtility,
      bestCaseTerminalUtility: bestCaseUtility,
      terminalUtilityRange: { min: worstCaseUtility, max: bestCaseUtility }
    };
  }).sort((a, b) => b.worstCaseTerminalUtility - a.worstCaseTerminalUtility || a.handle.localeCompare(b.handle));

  const bestWorstCase = ranked[0].worstCaseTerminalUtility;
  const maximinLeaders = ranked.filter(row => row.worstCaseTerminalUtility === bestWorstCase);
  const sameUniqueWinnerEveryWorld = worldBestHandles.length === scenarios.length
    && worldBestHandles.every(handle => handle != null && handle === worldBestHandles[0]);
  const maximinCandidate = maximinLeaders.length === 1 ? maximinLeaders[0].handle : null;
  const allSynthetic = scenarios.every(scenario => scenario.syntheticOnly === true);
  let recommendation;
  if (allSynthetic) {
    recommendation = { status: 'withheld_synthetic_evidence', candidateHandle: null };
  } else if (!set.complete) {
    recommendation = { status: 'withheld_incomplete_hidden_state_set', candidateHandle: null,
      conditionalMaximinCandidateHandle: maximinCandidate };
  } else if (!maximinCandidate) {
    recommendation = { status: 'withheld_maximin_tie', candidateHandle: null };
  } else {
    recommendation = {
      status: 'conditional_maximin_candidate_not_qualified',
      candidateHandle: maximinCandidate,
      uniquelyBestInEveryWorld: sameUniqueWinnerEveryWorld,
      qualification: 'not_qualified_source_and_legality_authentication_still_required'
    };
  }

  return {
    metadata: {
      generatedBy: 'strategic_observable_counterfactual_research267',
      task: 'actor_observable_root_action_robustness',
      informationSetId,
      hiddenStateSet: set,
      hiddenStateSetCompleteClaim: set.complete ? 'caller_asserted_with_evidence_reference_not_independently_authenticated' : 'incomplete',
      scenarioCount: scenarios.length,
      allScenariosSynthetic: allSynthetic,
      actorObservableProjectionSha256: hashJson({ observation: referenceProjection.observation, candidates: referenceProjection.candidates }),
      rootLegalActionCount: candidateViews.length,
      rootActionProviderContractValidatedForEveryCompletion: true,
      sameActorVisibleObservationAndActionViewsAcrossCompletions: true,
      branchResolverMode: 'full_information_diagnostic_over_each_supplied_hidden_state_completion',
      aggregation: 'maximin_terminal_utility_over_supplied_hidden_state_completions; no probability assigned; deterministic_no_luck',
      commonUniqueWinnerAcrossEveryCompletion: sameUniqueWinnerEveryWorld,
      maximinLeaderCount: maximinLeaders.length,
      noHiddenStateOrBranchTraceReturned: true,
      qualification: {
        hiddenStateSetCompletenessIndependentlyAuthenticated: false,
        sourceEvidenceReferencesPresent: scenarios.every(scenario => scenario.syntheticOnly === false),
        sourceDecisionStateAuthenticated: false,
        serverLegalActionParityAuthenticated: false,
        continuationSelectorInputActorObservable: true,
        rootRankingUsesOnlyActorObservableInformationSetAndSuppliedCompletionSet: true,
        transitionResolverUsesFullModeledState: true,
        stochasticLuckModeled: false,
        deterministicTransitionParityFullyEstablished: false,
        strategicPolicyQualified: false,
        humanFacingRecommendationQualified: false
      }
    },
    observation: referenceProjection.observation,
    candidates: candidateViews,
    rankedActions: ranked,
    diagnostic: {
      maximinCandidateHandle: maximinCandidate,
      maximinCandidateIsUnique: maximinCandidate != null,
      commonUniqueWinnerEveryCompletion: sameUniqueWinnerEveryWorld
    },
    recommendation
  };
}

module.exports = { runActorObservableCounterfactualRobustness, validateHiddenStateCompletionContext, projectSortedActorObservableActions };

