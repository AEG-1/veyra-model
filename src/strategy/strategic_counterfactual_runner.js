function runCounterfactualActionComparison({
  scenarios,
  legalActionsProvider,
  opponentPolicy,
  opponentPolicyId,
  opponentPolicyVersion,
  opponentPolicyConfigHash,
  legalActionProviderId,
  legalActionProviderConfigHash,
  continuationPolicy,
  informationMode,
  actorObservablePolicy = null,
  actorObservablePolicyId = null,
  actorObservablePolicyVersion = null,
  actorObservablePolicyConfigHash = null,
  perspectiveSide = 'ally',
  searchPlies = 4,
  nodeBudget = 1500,
  maxPlies = 100,
  maxCandidates = 128,
  maxTotalBranches = 512,
  weights = {},
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null,
  reusePrevalidatedRootActionSet = false
} = {}) {
  if (!Array.isArray(scenarios) || scenarios.length === 0) throw new TypeError('scenarios must be a nonempty array');
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required and must be caller-certified');
  if (typeof opponentPolicy !== 'function') throw new TypeError('opponentPolicy is required; no hidden default continuation is selected');
  requireText(opponentPolicyId, 'opponentPolicyId');
  requireText(opponentPolicyVersion, 'opponentPolicyVersion');
  requireText(opponentPolicyConfigHash, 'opponentPolicyConfigHash');
  requireText(legalActionProviderId, 'legalActionProviderId');
  requireText(legalActionProviderConfigHash, 'legalActionProviderConfigHash');
  if (!['material_baseline', 'search_policy', 'actor_observable_policy'].includes(continuationPolicy)) {
    throw new TypeError('continuationPolicy must explicitly be material_baseline, search_policy, or actor_observable_policy');
  }
  if (continuationPolicy === 'actor_observable_policy') {
    if (typeof actorObservablePolicy !== 'function') throw new TypeError('actorObservablePolicy is required for actor_observable_policy continuation');
    requireText(actorObservablePolicyId, 'actorObservablePolicyId');
    requireText(actorObservablePolicyVersion, 'actorObservablePolicyVersion');
    requireText(actorObservablePolicyConfigHash, 'actorObservablePolicyConfigHash');
  } else if (actorObservablePolicy != null || actorObservablePolicyId != null
      || actorObservablePolicyVersion != null || actorObservablePolicyConfigHash != null) {
    throw new TypeError('actor-observable policy inputs are only valid with actor_observable_policy continuation');
  }
  // The current native continuation policy and terminal branch simulator read
  // the full modeled roster. Do not let this diagnostic be mistaken for an
  // actor-observable recommender until a bounded partial-observation policy is
  // connected and independently tested.
  if (informationMode !== 'full_information_diagnostic') {
    throw new TypeError('informationMode must be explicitly full_information_diagnostic for the current runner');
  }
  if (!SIDES.has(perspectiveSide)) throw new TypeError('perspectiveSide must be ally or enemy');
  if (!Number.isInteger(searchPlies) || searchPlies < 2 || searchPlies > 8) throw new RangeError('searchPlies must be in [2,8]');
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1 || nodeBudget > 100000) throw new RangeError('nodeBudget must be in [1,100000]');
  if (!Number.isInteger(maxPlies) || maxPlies < 2 || maxPlies > 1000) throw new RangeError('maxPlies must be in [2,1000]');
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 256) throw new RangeError('maxCandidates must be in [1,256]');
  if (!Number.isInteger(maxTotalBranches) || maxTotalBranches < 1 || maxTotalBranches > 10000) {
    throw new RangeError('maxTotalBranches must be in [1,10000]');
  }
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) throw new TypeError('weights must be an object');
  if (typeof reusePrevalidatedRootActionSet !== 'boolean') {
    throw new TypeError('reusePrevalidatedRootActionSet must be a boolean caller opt-in');
  }
  if (chaosEruptionInputsProvider != null && typeof chaosEruptionInputsProvider !== 'function') {
    throw new TypeError('chaosEruptionInputsProvider must be a function or null');
  }
  if (chaosRecoveryHealMultiplierProvider != null && typeof chaosRecoveryHealMultiplierProvider !== 'function') {
    throw new TypeError('chaosRecoveryHealMultiplierProvider must be a function or null');
  }

  const seenScenarioIds = new Set();
  const syntheticFlags = new Set();
  const validatedScenarios = scenarios.map((scenario, index) => {
    validateScenario(scenario, index);
    if (seenScenarioIds.has(scenario.scenarioId)) throw new TypeError(`duplicate scenarioId ${scenario.scenarioId}`);
    seenScenarioIds.add(scenario.scenarioId);
    syntheticFlags.add(scenario.syntheticOnly);
    return scenario;
  });
  if (syntheticFlags.size !== 1) throw new TypeError('synthetic and non-synthetic scenarios cannot be mixed in one comparison');
  const hasPendingChaos = validatedScenarios.some(scenarioHasPendingChaos);
  if (hasPendingChaos) {
    if (validatedScenarios.some(scenario => scenario.initialState.some(unit => unit.chaosMarks >= 9))
        && typeof chaosEruptionInputsProvider !== 'function') {
      throw new TypeError('chaosEruptionInputsProvider is required for a scenario with pending Chaos Eruption');
    }
    if (typeof chaosRecoveryHealMultiplierProvider !== 'function') {
      throw new TypeError('chaosRecoveryHealMultiplierProvider is required for every pending Chaos Recovery chain or newly created Eruption chain');
    }
    requireText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId');
    if (typeof chaosOwnerStartProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(chaosOwnerStartProviderConfigHash)) {
      throw new TypeError('chaosOwnerStartProviderConfigHash must be a 64-character SHA-256 digest');
    }
  } else if (chaosEruptionInputsProvider || chaosRecoveryHealMultiplierProvider) {
    requireText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId');
    if (typeof chaosOwnerStartProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(chaosOwnerStartProviderConfigHash)) {
      throw new TypeError('chaosOwnerStartProviderConfigHash must be a 64-character SHA-256 digest');
    }
  }

  const policyVersion = continuationPolicy === 'actor_observable_policy'
    ? `forced_root_actor_observable_${actorObservablePolicyVersion}_continuation_v1`
    : `forced_root_${continuationPolicy}_continuation_v1`;
  const baseConfig = {
    task: 'counterfactual_legal_action_comparison',
    continuationPolicy, informationMode, searchPlies, nodeBudget, maxPlies, weights,
    legalActionProviderId, legalActionProviderConfigHash,
    reusePrevalidatedRootActionSet,
    opponentPolicyId, opponentPolicyVersion, opponentPolicyConfigHash,
    actorObservablePolicyId, actorObservablePolicyVersion, actorObservablePolicyConfigHash,
    chaosOwnerStartProviderId, chaosOwnerStartProviderConfigHash,
    simulationVersion: SIMULATION_VERSION
  };
  const rows = [];
  const traces = [];
  const decisions = [];
  let totalBranches = 0;

  for (const scenario of validatedScenarios) {
    const rootActorId = String(scenario.initialActorId);
    const rootActor = findUnit(scenario.initialState, rootActorId);
    if (String(rootActor.side) !== perspectiveSide) {
      const error = new Error(`scenario ${scenario.scenarioId} initial actor ${rootActorId} is not on perspective side ${perspectiveSide}`);
      error.code = 'COUNTERFACTUAL_ROOT_ACTOR_SIDE_MISMATCH';
      throw error;
    }
    if (rootActor.alive !== true || rootActor.hp <= 0 || rootActor.slotVacant === true) {
      const error = new Error(`scenario ${scenario.scenarioId} initial actor ${rootActorId} is not an actionable living combatant`);
      error.code = 'COUNTERFACTUAL_ROOT_ACTOR_NOT_ACTIONABLE';
      throw error;
    }

    // Enumerate root legality from the same post-owner-start state that every
    // forced branch will actually use. Pre-preparation legality can differ when
    // DOT, stun skips, queues, shields or owner clocks advance at the boundary.
    const rootDecisionState = clone(scenario.initialState);
    const rootLifecycle = createScenarioNativeLifecycle({
      scenario, arm: continuationPolicy,
      branchId: `${scenario.scenarioId}:counterfactual:root-preflight`,
      chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider
    });
    const preparedRoot = prepareNextScheduledActor(
      rootDecisionState, scenario.initiativeOrder.map(String), null, rootActorId,
      rootLifecycle, null, `${scenario.scenarioId}:counterfactual:root-preflight:schedule`
    );
    if (!preparedRoot || String(preparedRoot.actorId) !== rootActorId) {
      const error = new Error(`scenario ${scenario.scenarioId} root actor is not the first actionable actor after owner-start preparation`);
      error.code = 'COUNTERFACTUAL_ROOT_ACTOR_NOT_FIRST_AFTER_PREPARATION';
      error.expectedActorId = rootActorId;
      error.actualActorId = preparedRoot?.actorId == null ? null : String(preparedRoot.actorId);
      throw error;
    }
    validateInitialRoster(rootDecisionState);
    const rootDecisionStateHash = hashJson(rootDecisionState);
    const rootProvided = legalActionsProvider(clone(rootDecisionState), rootActorId, {
      scenarioId: scenario.scenarioId,
      phase: 'counterfactual_root_preflight',
      ply: 0,
      branchId: `${scenario.scenarioId}:counterfactual:root-preflight`,
      decisionStateSha256: rootDecisionStateHash
    });
    const rootActions = validateActionSet(rootDecisionState, rootActorId, rootProvided);
    if (rootActions.length > maxCandidates) {
      const error = new RangeError(`scenario ${scenario.scenarioId} has ${rootActions.length} legal candidates; limit is ${maxCandidates}`);
      error.code = 'COUNTERFACTUAL_ROOT_CANDIDATE_LIMIT';
      error.scenarioId = String(scenario.scenarioId);
      error.legalActionCount = rootActions.length;
      error.maxCandidates = maxCandidates;
      throw error;
    }
    totalBranches += rootActions.length;
    if (totalBranches > maxTotalBranches) {
      const error = new RangeError(`comparison requires ${totalBranches} branches; limit is ${maxTotalBranches}`);
      error.code = 'COUNTERFACTUAL_TOTAL_BRANCH_LIMIT';
      error.totalBranches = totalBranches;
      error.maxTotalBranches = maxTotalBranches;
      throw error;
    }

    const keyedActions = rootActions.map(action => ({
      action,
      actionKey: counterfactualActionExecutionKey(action)
    }));
    const keySet = new Set(keyedActions.map(row => row.actionKey));
    if (keySet.size !== keyedActions.length) {
      const error = new Error(`scenario ${scenario.scenarioId} contains duplicate execution-equivalent root actions`);
      error.code = 'COUNTERFACTUAL_ROOT_ACTION_IDENTITY_COLLISION';
      throw error;
    }

    const decisionId = `${scenario.scenarioId}:decision:${hashJson({
      state: rootDecisionState,
      actorId: rootActorId,
      actionKeys: keyedActions.map(row => row.actionKey).sort()
    }).slice(0, 20)}`;
    const candidates = [];
    const selectorStateBaselines = [
      snapshotStatefulSelector(opponentPolicy, 'opponentPolicy'),
      snapshotStatefulSelector(actorObservablePolicy, 'actorObservablePolicy')
    ].filter(Boolean);
    for (const [candidateIndex, candidate] of keyedActions.entries()) {
      const actionSummary = summarizeCounterfactualAction(candidate.action, candidate.actionKey);
      const branchSuffix = candidate.actionKey.slice(0, 20);
      const branchId = `${scenario.scenarioId}:forced-root:${branchSuffix}:${continuationPolicy}`;
      const policyConfigHash = hashJson({ ...baseConfig, decisionId, forcedRootActionKey: candidate.actionKey });
      let branch;
      restoreStatefulSelectors(selectorStateBaselines);
      try {
        branch = simulateBranch({
          scenario,
          arm: continuationPolicy,
          legalActionsProvider,
          opponentPolicy,
          opponentPolicyId,
          perspectiveSide,
          searchPlies,
          nodeBudget,
          maxPlies,
          weights,
          policyVersion,
          policyConfigHash,
          chaosEruptionInputsProvider,
          chaosRecoveryHealMultiplierProvider,
          actorObservablePolicy,
          forcedRootActionKey: candidate.actionKey,
          forcedRootActorId: rootActorId,
          branchIdOverride: branchId,
          prevalidatedRootActionSet: reusePrevalidatedRootActionSet ? rootActions : null,
          prevalidatedRootDecisionStateSha256: reusePrevalidatedRootActionSet
            ? rootDecisionStateHash : null
        });
      } finally {
        restoreStatefulSelectors(selectorStateBaselines);
      }
      const terminalUtility = branch.row.winnerSide === 'draw' ? 0.5
        : (branch.row.winnerSide === perspectiveSide ? 1 : 0);
      const candidateRow = {
        candidateIndex,
        ...actionSummary,
        executedRootActionId: branch.row.actionId,
        branchId: branch.row.branchId,
        traceIndex: traces.length,
        winnerSide: branch.row.winnerSide,
        // Preserve the complete primary terminal contract on each ranked
        // action. R369 independently checks these values against the terminal
        // trace and final-roster recount; dropping draw/outcomeKnown here turns
        // every otherwise valid action comparison into a malformed tuple.
        draw: branch.row.draw,
        outcomeKnown: branch.row.outcomeKnown,
        terminalReason: branch.row.terminalReason,
        terminalUtility,
        actionCount: branch.trace.events.filter(event => event.type === 'attack_action' || event.type === 'native_action').length,
        finalStateHash: branch.row.finalStateHash,
        initialStateHash: branch.row.initialStateHash,
        branchTraceComplete: branch.row.branchTraceComplete
      };
      rows.push({ ...branch.row, actionKey: candidate.actionKey, rootAction: actionSummary });
      traces.push(branch.trace);
      candidates.push(candidateRow);
    }

    const sorted = candidates.slice().sort((a, b) => b.terminalUtility - a.terminalUtility
      || a.actionKey.localeCompare(b.actionKey));
    const bestUtility = sorted[0].terminalUtility;
    const bestCandidates = sorted.filter(candidate => candidate.terminalUtility === bestUtility);
    let previousUtility = null;
    let previousRank = 0;
    const rankedActions = sorted.map((candidate, index) => {
      const rank = candidate.terminalUtility === previousUtility ? previousRank : index + 1;
      previousUtility = candidate.terminalUtility;
      previousRank = rank;
      return { ...candidate, rank, regretFromBest: bestUtility - candidate.terminalUtility };
    });
    decisions.push({
      decisionId,
      scenarioId: String(scenario.scenarioId),
      sourceMatchId: String(scenario.sourceMatchId),
      syntheticOnly: scenario.syntheticOnly,
      perspectiveSide,
      actorId: rootActorId,
      initialStateHash: rootDecisionStateHash,
      rootDecisionState: clone(rootDecisionState),
      randomSeed: scenario.randomSeed,
      rootActionSet: {
        completeUnderProviderContract: rootProvided.complete === true,
        evidence: rootProvided.evidence,
        nativeDecisionBinding: rootProvided.nativeDecisionBinding ? clone(rootProvided.nativeDecisionBinding) : null,
        coverage: clone(rootProvided.coverage),
        legalActionCount: rootActions.length,
        actionKeys: keyedActions.map(row => row.actionKey).sort()
      },
      rootLegalActions: clone(rootActions),
      continuationPolicy: { id: continuationPolicy, version: policyVersion, configSha256: hashJson(baseConfig),
        actorObservablePolicy: continuationPolicy === 'actor_observable_policy'
          ? { id: actorObservablePolicyId, version: actorObservablePolicyVersion, configHash: actorObservablePolicyConfigHash } : null },
      opponentPolicy: { id: opponentPolicyId, version: opponentPolicyVersion },
      terminalUtilityScale: { loss: 0, draw: 0.5, win: 1 },
      rankedActions,
      recommendation: bestCandidates.length === 1
        ? { status: 'unique_terminal_utility_leader', actionKey: bestCandidates[0].actionKey }
        : { status: 'terminal_utility_tie', actionKeys: bestCandidates.map(candidate => candidate.actionKey) }
    });
  }

  return {
    metadata: {
      generatedBy: 'strategic_counterfactual_runner_research173',
      task: 'counterfactual_legal_action_comparison',
      simulationVersion: SIMULATION_VERSION,
      syntheticOnly: [...syntheticFlags][0],
      informationMode,
      continuationPolicy: { id: continuationPolicy, version: policyVersion, configSha256: hashJson(baseConfig),
        actorObservablePolicy: continuationPolicy === 'actor_observable_policy'
          ? { id: actorObservablePolicyId, version: actorObservablePolicyVersion, configHash: actorObservablePolicyConfigHash } : null },
      opponentPolicy: { id: opponentPolicyId, version: opponentPolicyVersion, configHash: opponentPolicyConfigHash },
      legalActionProvider: { id: legalActionProviderId, configHash: legalActionProviderConfigHash },
      actorObservablePolicy: continuationPolicy === 'actor_observable_policy'
        ? { id: actorObservablePolicyId, version: actorObservablePolicyVersion, configHash: actorObservablePolicyConfigHash } : null,
      randomization: 'deterministic_no_luck_channels; scenario randomSeed is retained as branch identity only',
      terminalUtility: 'win=1, explicitly confirmed draw=0.5, loss=0; realized outcome, not calibrated probability; this branch runner emits known single-side eliminations only; simultaneous elimination is outcomeKnown=false and rejected; no confirmed-draw path is emitted by this runner',
      terminalUtilityEvaluator: {
        id: 'r173-terminal-predicate-winner-map',
        version: '1',
        method: 'evaluateTerminalState outcomeKnown/winnerSide followed by perspective-relative W/L/D mapping; confirmed draws are not emitted by the current elimination-only branch runner'
      },
      scope: 'all root actions emitted by the caller-certified R173-compatible legal-action provider; each root action is forced once and all branches share the declared continuation and opponent policies',
      qualification: {
        rootActionSetValidatedUnderProviderContract: true,
        serverLegalActionParityAuthenticated: false,
        partialObservationSafe: false,
        actorObservableSelectorBoundaryEnforced: continuationPolicy === 'actor_observable_policy',
        selectorInputExcludesOpponentPrivateStatsAndNativeIdentities: continuationPolicy === 'actor_observable_policy',
        externalPolicyExecutionSandboxed: false,
        stochasticLuckModeled: false,
        branchMustReachTerminal: true,
        strategicPolicyQualified: false
      },
      chaosOwnerStartProvider: (chaosEruptionInputsProvider || chaosRecoveryHealMultiplierProvider)
        ? { id: chaosOwnerStartProviderId, configHash: chaosOwnerStartProviderConfigHash } : null,
      configured: { searchPlies, nodeBudget, maxPlies, maxCandidates, maxTotalBranches, weights }
    },
    decisions,
    rows,
    traces
  };
}

function preflightCatalogAttackAction(roster, action) {
  validateInitialRoster(roster);
  const skillName = typeof action?.skill === 'string' ? action.skill : action?.skill?.name;
  if (typeof skillName !== 'string' || !skillName.trim()) {
    throw new TypeError('preflight action requires a skill name');
  }
  const normalized = { ...clone(action), skill: skillName };
  const { preview, tokenTransition } = validateActionPreview(roster, normalized, normalized.actionId || skillName);
  return {
    skillName,
    deterministic: true,
    targetDamage: preview.result.damage.target.dealt,
    resourceTransition: clone(preview.result.resourceEvent || null),
    chaosMarkTransition: clone(preview.result.chaosMarkTransition || null),
    resourceBefore: readAdvancedResource(findUnit(roster, normalized.actorId)),
    resourceAfter: readAdvancedResource(findUnit(preview.afterState.combatants, normalized.actorId)),
    damageStages: clone(preview.result.damage.stages),
    targetDamageTransaction: clone(preview.result.damage.target),
    retaliationDamage: preview.result.damage.retaliation.dealt,
    ancillaryEvents: clone(preview.result.riderEvents || []),
    targetMarkTransitions: buildTargetMarkTransitions(roster, preview.afterState.combatants, normalized.actorId),
    targetMarksAfter: preview.afterState.combatants.flatMap(unit => (unit.targetMarks || []).map(mark => ({
      targetId: String(unit.id), ...clone(mark)
    }))),
    appliedProcs: clone(preview.result.procs || []),
    timedEffectsAfter: preview.afterState.combatants.flatMap(unit => (unit.effects || []).map(effect => ({
      unitId: unit.id,
      ...clone(effect)
    }))),
    afterStateHash: hashJson(preview.afterState.combatants),
    aegisProtectionsBefore: aegisRosterSnapshot(roster),
    aegisProtectionsAfter: aegisRosterSnapshot(preview.afterState.combatants),
    ownerQueuesBefore: ownerQueueRosterSnapshot(roster),
    ownerQueuesAfter: ownerQueueRosterSnapshot(preview.afterState.combatants),
    tokenTransitionRequired: getSkill(skillName).cost > 0,
    tokenTransitionEvidenceRequired: getSkill(skillName).cost > 0,
    tokenTransition: tokenTransition ? clone(tokenTransition) : null
  };
}

function runPairedCounterfactualSimulations({
  scenarios,
  legalActionsProvider,
  opponentPolicy = null,
  opponentPolicyId,
  opponentPolicyVersion,
  opponentPolicyConfigHash,
  legalActionProviderId,
  legalActionProviderConfigHash,
  perspectiveSide = 'ally',
  searchPlies = 4,
  nodeBudget = 1500,
  maxPlies = 100,
  weights = {},
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null
} = {}) {
  if (!Array.isArray(scenarios) || scenarios.length === 0) throw new TypeError('scenarios must be a nonempty array');
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required and must be caller-certified');
  requireText(opponentPolicyId, 'opponentPolicyId');
  requireText(opponentPolicyVersion, 'opponentPolicyVersion');
  requireText(opponentPolicyConfigHash, 'opponentPolicyConfigHash');
  requireText(legalActionProviderId, 'legalActionProviderId');
  requireText(legalActionProviderConfigHash, 'legalActionProviderConfigHash');
  if (!SIDES.has(perspectiveSide)) throw new TypeError('perspectiveSide must be ally or enemy');
  if (!Number.isInteger(searchPlies) || searchPlies < 2 || searchPlies > 8) throw new RangeError('searchPlies must be in [2,8]');
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1 || nodeBudget > 100000) throw new RangeError('nodeBudget must be in [1,100000]');
  if (!Number.isInteger(maxPlies) || maxPlies < 2 || maxPlies > 1000) throw new RangeError('maxPlies must be in [2,1000]');
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) throw new TypeError('weights must be an object');
  if (chaosEruptionInputsProvider != null && typeof chaosEruptionInputsProvider !== 'function') throw new TypeError('chaosEruptionInputsProvider must be a function or null');
  if (chaosRecoveryHealMultiplierProvider != null && typeof chaosRecoveryHealMultiplierProvider !== 'function') throw new TypeError('chaosRecoveryHealMultiplierProvider must be a function or null');

  const seenScenarioIds = new Set();
  const syntheticFlags = new Set();
  const validatedScenarios = scenarios.map((scenario, index) => {
    validateScenario(scenario, index);
    if (seenScenarioIds.has(scenario.scenarioId)) throw new TypeError(`duplicate scenarioId ${scenario.scenarioId}`);
    seenScenarioIds.add(scenario.scenarioId);
    syntheticFlags.add(scenario.syntheticOnly);
    return scenario;
  });
  if (syntheticFlags.size !== 1) throw new TypeError('synthetic and non-synthetic scenarios cannot be mixed in one dataset');
  const hasPendingChaos = validatedScenarios.some(scenarioHasPendingChaos);
  if (hasPendingChaos) {
    if (validatedScenarios.some(scenario => scenario.initialState.some(unit => unit.chaosMarks >= 9))
        && typeof chaosEruptionInputsProvider !== 'function') {
      throw new TypeError('chaosEruptionInputsProvider is required for a scenario with pending Chaos Eruption');
    }
    if (typeof chaosRecoveryHealMultiplierProvider !== 'function') {
      throw new TypeError('chaosRecoveryHealMultiplierProvider is required for every pending Chaos Recovery chain or newly created Eruption chain');
    }
    requireText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId');
    if (typeof chaosOwnerStartProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(chaosOwnerStartProviderConfigHash)) {
      throw new TypeError('chaosOwnerStartProviderConfigHash must be a 64-character SHA-256 digest');
    }
  } else if (chaosEruptionInputsProvider || chaosRecoveryHealMultiplierProvider) {
    requireText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId');
    if (typeof chaosOwnerStartProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(chaosOwnerStartProviderConfigHash)) {
      throw new TypeError('chaosOwnerStartProviderConfigHash must be a 64-character SHA-256 digest');
    }
  }

  const baselineVersion = 'material_heuristic_v2';
  const searchVersion = 'strategic_move_policy_v3';
  const baselineConfigHash = hashJson({ policy: baselineVersion, weights, legalActionProviderId, legalActionProviderConfigHash,
    opponentPolicyId, opponentPolicyVersion, opponentPolicyConfigHash,
    chaosOwnerStartProviderId, chaosOwnerStartProviderConfigHash, simulationVersion: SIMULATION_VERSION });
  const searchConfigHash = hashJson({ policy: searchVersion, searchPlies, nodeBudget, weights,
    legalActionProviderId, legalActionProviderConfigHash, opponentPolicyId, opponentPolicyVersion,
    opponentPolicyConfigHash, chaosOwnerStartProviderId, chaosOwnerStartProviderConfigHash, simulationVersion: SIMULATION_VERSION });

  const rows = [];
  const traces = [];
  for (const scenario of validatedScenarios) {
    for (const arm of ['material_baseline', 'search_policy']) {
      const branch = simulateBranch({
        scenario, arm, legalActionsProvider, opponentPolicy, opponentPolicyId,
        perspectiveSide, searchPlies, nodeBudget, maxPlies, weights,
        policyVersion: arm === 'material_baseline' ? baselineVersion : searchVersion,
        policyConfigHash: arm === 'material_baseline' ? baselineConfigHash : searchConfigHash,
        chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider
      });
      rows.push(branch.row);
      traces.push(branch.trace);
    }
  }
  return {
    metadata: {
      generatedBy: 'strategic_counterfactual_runner_research176',
      simulationVersion: SIMULATION_VERSION,
      syntheticOnly: [...syntheticFlags][0],
      scenarioProvenance: validatedScenarios.map(scenario => ({
        scenarioId: String(scenario.scenarioId),
        sourceMatchId: String(scenario.sourceMatchId),
        syntheticOnly: scenario.syntheticOnly,
        sourceEvidenceRef: scenario.syntheticOnly ? null : scenario.sourceEvidenceRef,
        sourceEvidenceSha256: scenario.syntheticOnly ? null : scenario.sourceEvidenceSha256.toLowerCase(),
        initialStateEvidenceRef: scenario.syntheticOnly ? null : scenario.initialStateEvidenceRef
      })),
      scope: 'caller_certified_catalog_attacks_including_full_meter_ultimates_with_native_plus25_resource_transition_and_bounded_Revive_Sanctified_Breach_native_actions_plus_R160_Meteor_BlackSky_queues_and_native_attack-driven_Chaos_mark_advancement_with_explicit-input_Eruption_Recovery_owner-start_resolution_and_prior_status_mark_shield_Aegis_lifecycles; synthetic action legality only',
      skillCatalog: {
        attackSkillCount: Object.values(skillBook().skills).filter(row => row.kind === 'atk').length,
        classAttackSkills: Object.fromEntries(Object.keys(skillBook().kits).sort().map(className =>
          [className, listCatalogAttackSkills(className)]))
      },
      executedSkillNames: [...new Set(traces.flatMap(trace => trace.events
        .filter(event => event.type === 'attack_action').map(event => event.skill)))].sort(),
      legalActionProvider: { id: legalActionProviderId, configHash: legalActionProviderConfigHash },
      opponentPolicy: { id: opponentPolicyId, version: opponentPolicyVersion, configHash: opponentPolicyConfigHash },
      chaosOwnerStartProvider: (chaosEruptionInputsProvider || chaosRecoveryHealMultiplierProvider)
        ? { id: chaosOwnerStartProviderId, configHash: chaosOwnerStartProviderConfigHash } : null,
      randomization: 'deterministic_no_luck_channels; randomSeed retained as paired scenario identity only',
      supportedMechanics: [
        'catalogue-derived canonical attack-skill dispatch with explicit per-action cost ledgers',
        'native Frostfire, Poison, Burn, Bleed and Stun owner-turn lifecycle with guaranteed caller-supplied proc outcomes',
        'seven already-modeled timed modifier families with owner-action expiry',
        'source-owned Brand of Guilt and Death Mark 1.25 target marks; consumed on the applier next attack even when that attack selects another target',
        'source-owned Inquisitor Condemn 1.15 target mark carried from explicit initial state and consumed on the applier next attack',
        'canonical native shield-ledger source carry-in and single-source absorption for generic, Oathshield, Mana Shield, Divine Barrier, Runic Momentum, Runebound Slash, Radiant Guard, Sacred Oath, both captured composite shield bundles, and Revive; native owner-phase guards retain unresolved expiry boundaries and mixed-source priority remains rejected',
        'eight deterministic ultimate attack transitions use an explicitly full 100/100 meter, captured consume-before-action and capped +25 post-action resource gain; Heaven Mercy additionally requires explicit solo applied-heal outcomes because its healing formula is not present in native state',
        'native Heal, Revive and Sanctified Breach resolvers wired through the native action transition bridge; Heal is admitted only with complete living-same-side target coverage, explicit recipient Poison/Miracle Thread state, and a positive caller-supplied pre-Poison multiplier; Revive/Sanctified Breach retain explicit target/recipient sets, token ledgers and captured expiry clocks',
        'native Meteor Sigil delayed queue cast and next-owner-turn explosion; native Black Sky Volley immediate damage, caster-owned refresh and non-overlap rain ticks; audited co-occurrence guards remain enforced',
        'native attack-driven Chaos mark advancement for non-evaded attacks, plus explicit-input Chaos Eruption and Chaos Recovery owner-start transitions; provider-certified Slash base, turn bonus, evasion outcomes and per-chain current pre-Poison heal multipliers; native phase-order and Meteor/Black-Sky overlap guards retained',
        'native Aegis Intervention activation with exhaustive one/two-recipient alternatives, recipient/protector redirect transaction, same-team living Paladin ownership, independent recipient/protector shield ledgers, and native protector-action expiry clock; unresolved multi-protector and damage-derived rider interactions remain excluded',
        'native Divine Barrier attack activation with explicit self-recipient 1v1 or explicit 1–5 same-side recipient 5v5 outcomes, preflighted shield-source isolation, and recipient-relative owner-turn layer clocks',
        'native Radiant Guard attack activation with explicit self-recipient 30% reduction outcome and optional exact self shield/Sacred Oath outcome; unsupported co-grant allocation/expiry cases remain fail-closed',
        'native Taunt caster-owned one/two-owner-action aura from Taunt and connected Rampage Howl casts; aura is projected to actor-observable policy and prioritizes only currently legal taunter targets',
        'Heaven Mercy solo Saint path accepts explicit captured applied caster-heal plus self-recipient team-heal outcomes; these amounts are not derived from hidden healing stats and the 5v5 recipient allocation remains unresolved',
        'Blessed Recovery attack-linked cleanse accepts an explicit supported status and one living same-side non-actor recipient in a complete 5v5 roster; selection, proc probability, and heal amount are not inferred',
        'Runebound Slash isolated attack transition with capture-established 25% target-HP-damage shield grant, one-point minimum for connected fully blocked hits, and source-owned shield absorption; a positive residual at the unresolved recipient-owner-turn boundary remains fail-closed'
      ],
      unsupportedMechanics: [
        'Heal without a complete event-time pre-Poison multiplier or explicit recipient Poison/Miracle Thread state; the multiplier caller remains integration-supplied and unauthenticated; Heaven Mercy 5v5 recipient allocation and universal heal formula remain caller-owned; the implemented solo path requires explicit applied amounts',
        'server-enforced hard Taunt target legality / redirect precedence across skill-specific candidate pools and simultaneous taunters; current runtime applies a candidate-bounded game-managed target preference only',
        'Chaos Eruption/Recovery when the ninth-mark owner-start lacks explicit provider inputs; no inferred Slash base, turn bonus, evasion outcome, Recovery rate, or heal multiplier',
        'Witch Hunt outside its capture-certified 1v1 Inquisitor-versus-one-target path; the paired runner does not broaden this mechanic to 5v5',
        'Black Sky/Meteor co-occurrence, Black Sky/target-DOT overlap and other queue phase overlaps rejected by native owner-turn guards',
        'target marks other than native Brand of Guilt, Death Mark, and Inquisitor Condemn next-applier-action marks',
        'non-certain proc outcomes and unsupported proc families (only explicit chance 0/1 Poison/Bleed/Stun/Frostfire are accepted)',
        'critical, retaliation-critical, and evasion luck channels',
        'overlapping shield sources, unknown absorption priority, Revive with positive generic/other-source overlap, and unsupported owner-phase overlaps',
        'Aegis multiple active protectors per recipient, dead/missing protector continuation, split overkill, AoE/secondary damage, and unresolved damage-derived rider interactions',
        'positive residual at unresolved Runic Momentum, Runebound Slash, Radiant Guard, and composite bundle recipient-owner-start clocks; Runebound Slash additionally rejects pre-existing shields, same-exchange shield procs, mixed-source overlaps and unresolved owner-turn residuals; Mana Shield positive residual at expiry; Divine Barrier strip interactions; and Revive regrant/source-attribution semantics',
        'resource transitions outside the explicit full-meter ultimate/action-gain contract; class-specific resource readiness and future resource-producing actions are not authoritative legality',
        'unknown per-unit state fields and unsupported timed-effect sources',
        'token gain rules not explicitly supplied in each action ledger'
      ]
    },
    rows,
    traces
  };
}

module.exports = {
  SIMULATION_VERSION,
  runPairedCounterfactualSimulations,
  runCounterfactualActionComparison,
  counterfactualActionExecutionKey,
  buildActorObservableSelectorInput,
  hashJson,
  listCatalogAttackSkills,
  listCatalogNativeActionSkills,
  preflightCatalogAttackAction,
  resolveAction,
  validateActionSet,
  validateNativeSupportAction,
  validateResourceTransition,
  validateTargetMarks,
  validateRosterTargetMarkOwnership,
  validateRosterAegisProtectionOwnership,
  buildTargetMarkTransitions,
  shieldLedgerSnapshot,
  shieldRosterSnapshot,
  aegisRosterSnapshot,
  ownerQueueRosterSnapshot,
  ownerTurnResolutionSnapshot,
  validateRosterOwnerQueueOwnership,
  runEngineSelfPlayMatch,
  validateScenario,
  resolveKnownTerminalOutcome,
  buildActorObservableSelectorInput
};

