'use strict';

const CANDIDATE_WPR_BUDGET_FIELD = 'budgets.candidateWpr';
const CANDIDATE_WPR_BUDGET_SCHEMA = 'veyra.plan07.stage1_candidate_wpr_budget.r274.v1';
const CANDIDATE_POLICY_CONFIG_SCHEMA = 'veyra.plan07.stage1_action_value_candidate_policy.r274.v1';

function fail(message, code = 'STAGE_D_CANDIDATE_WPR_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function policyIdentity(policy, label) {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    fail(label + ' must be a policy descriptor', 'STAGE_D_CANDIDATE_WPR_POLICY_INVALID');
  }
  if (typeof policy.id !== 'string' || !policy.id.trim()
      || typeof policy.version !== 'string' || !policy.version.trim()
      || typeof policy.configSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(policy.configSha256)) {
    fail(label + ' identity is incomplete', 'STAGE_D_CANDIDATE_WPR_POLICY_INVALID');
  }
  return {
    id: policy.id,
    version: policy.version,
    configSha256: policy.configSha256
  };
}

function validateCandidateWprBudget(budget, scenarioCount) {
  if (budget == null) return null;
  if (!budget || typeof budget !== 'object' || Array.isArray(budget)) {
    fail('candidate WPR budget must be a Gate 0 lock object', 'STAGE_D_CANDIDATE_WPR_BUDGET_INVALID');
  }
  const expectedKeys = [
    'maxMatches',
    'maxPairs',
    'maxPlies',
    'maxRolloutRowsPerPolicy',
    'maxRolloutRowsTotal',
    'maxWprFits',
    'wprTrainerOptionsRef'
  ];
  if (Object.keys(budget).sort().join('|') !== expectedKeys.slice().sort().join('|')) {
    fail('candidate WPR budget must contain exactly the declared pair, plies, match, rollout and fit ceilings',
      'STAGE_D_CANDIDATE_WPR_BUDGET_INVALID');
  }
  const integerFields = [
    'maxPairs', 'maxPlies', 'maxMatches',
    'maxRolloutRowsPerPolicy', 'maxRolloutRowsTotal', 'maxWprFits'
  ];
  for (const field of integerFields) {
    if (!Number.isSafeInteger(budget[field]) || budget[field] <= 0) {
      fail('candidate WPR budget ' + field + ' must be a positive safe integer',
        'STAGE_D_CANDIDATE_WPR_BUDGET_INVALID');
    }
  }
  const expectedMatches = 2 * budget.maxPairs;
  const expectedRowsPerPolicy = 2 * budget.maxPairs * budget.maxPlies;
  const expectedRowsTotal = 2 * expectedRowsPerPolicy;
  if (!Number.isSafeInteger(expectedMatches) || !Number.isSafeInteger(expectedRowsPerPolicy)
      || !Number.isSafeInteger(expectedRowsTotal)
      || budget.maxMatches !== expectedMatches
      || budget.maxRolloutRowsPerPolicy !== expectedRowsPerPolicy
      || budget.maxRolloutRowsTotal !== expectedRowsTotal
      || budget.maxWprFits !== 1
      || budget.wprTrainerOptionsRef !== 'wprFit') {
    fail('candidate WPR budget does not reconcile to two seat-swapped matches per pair, per-ply rollout ceilings and one existing wprFit',
      'STAGE_D_CANDIDATE_WPR_BUDGET_INCONSISTENT');
  }
  if (budget.maxPairs > scenarioCount) {
    fail('candidate WPR budget exceeds the number of distinct training source roots in this cell',
      'STAGE_D_CANDIDATE_WPR_BUDGET_EXCEEDS_TRAINING_ROOTS');
  }
  return Object.freeze({
    schema: CANDIDATE_WPR_BUDGET_SCHEMA,
    maxPairs: budget.maxPairs,
    maxPlies: budget.maxPlies,
    maxMatches: budget.maxMatches,
    maxRolloutRowsPerPolicy: budget.maxRolloutRowsPerPolicy,
    maxRolloutRowsTotal: budget.maxRolloutRowsTotal,
    maxWprFits: budget.maxWprFits,
    wprTrainerOptionsRef: budget.wprTrainerOptionsRef
  });
}

function createStage1CandidatePolicyDescriptor({
  Learning,
  actionValueModel,
  continuationPolicy,
  comparisonBaselinePolicy,
  actionFeatureNames,
  rolloutFeatureProviderIdentity,
  rolloutFeatureProviderIdentitySha256
} = {}) {
  if (!Learning || typeof Learning.validateActionValueModel !== 'function'
      || typeof Learning.validateRolloutFeatureProviderIdentity !== 'function'
      || typeof Learning.digest !== 'function') {
    fail('maintained R369 learning module is required', 'STAGE_D_CANDIDATE_WPR_DEPENDENCY_MISSING');
  }
  Learning.validateActionValueModel(actionValueModel);
  const continuation = policyIdentity(continuationPolicy, 'action-value continuation policy');
  const comparisonBaseline = policyIdentity(comparisonBaselinePolicy, 'candidate WPR comparison baseline');
  if (actionValueModel.candidateSetMode !== 'known_subset_diagnostic'
      || actionValueModel.candidateSetQualificationEligible !== false) {
    fail('Stage 1 candidate composition is restricted to the non-qualifying known-subset diagnostic action model',
      'STAGE_D_CANDIDATE_WPR_ACTION_MODEL_SCOPE_INVALID');
  }
  if (actionValueModel.policyVersion !== continuation.version
      || actionValueModel.continuationPolicyId !== continuation.id
      || actionValueModel.continuationPolicyConfigSha256 !== continuation.configSha256) {
    fail('action-value model must remain bound to the exact declared continuation policy',
      'STAGE_D_CANDIDATE_WPR_CONTINUATION_MISMATCH');
  }
  if (!Array.isArray(actionFeatureNames) || actionFeatureNames.length === 0
      || actionFeatureNames.some(name => typeof name !== 'string' || !name.trim())
      || new Set(actionFeatureNames).size !== actionFeatureNames.length
      || Learning.digest(actionFeatureNames) !== Learning.digest(actionValueModel.featureNames)) {
    fail('candidate action feature schema must exactly match the fitted action-value model',
      'STAGE_D_CANDIDATE_WPR_ACTION_FEATURE_SCHEMA_MISMATCH');
  }
  const provider = Learning.validateRolloutFeatureProviderIdentity(
    rolloutFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256,
    'Stage 1 candidate WPR rollout feature provider'
  );
  const config = {
    schema: CANDIDATE_POLICY_CONFIG_SCHEMA,
    continuationPolicy: continuation,
    comparisonBaselinePolicy: comparisonBaseline,
    actionValueModelSha256: actionValueModel.modelSha256,
    actionFeatureNamesSha256: Learning.digest(actionFeatureNames),
    rolloutFeatureProviderIdentity: provider.identity,
    rolloutFeatureProviderIdentitySha256: provider.identitySha256,
    selector: {
      implementation: 'R273.createActionValueSelector',
      tieBreak: 'first_structural_handle'
    }
  };
  const configSha256 = Learning.digest(config);
  return Object.freeze({
    id: 'r274-stage1-action-value-' + configSha256.slice(0, 16),
    version: 'r274-stage1-diagnostic-candidate-v1',
    configSha256
  });
}

function runCandidateWprResearch274({
  RootSource = null,
  Learning,
  R273,
  actionValueModel,
  continuationPolicy,
  baselinePolicy,
  actionFeatureProvider,
  actionFeatureNames,
  rolloutFeatureProvider,
  rolloutFeatureProviderIdentity,
  rolloutFeatureProviderIdentitySha256,
  rolloutFeatureNames,
  wprTrainerOptions,
  scenarios,
  legalActionsProvider,
  legalActionProviderId,
  legalActionProviderConfigHash,
  candidateWprBudget = null,
  runTournament
} = {}) {
  if (candidateWprBudget == null) {
    return Object.freeze({
      disposition: 'NOT_RUN',
      blocker: {
        code: 'STAGE_D_CANDIDATE_WPR_BUDGET_NOT_LOCKED',
        budgetPath: CANDIDATE_WPR_BUDGET_FIELD,
        detail: 'the current Gate 0 draft contains no additional candidate-vs-baseline tournament budget'
      },
      metrics: {
        status: 'NOT_RUN_TRAINING_ONLY',
        reason: 'no candidate WPR tournament ran; no training rows were generated'
      }
    });
  }
  if (!R273 || typeof R273.createTrainedPolicyRuntime !== 'function'
      || typeof R273.policyKey !== 'function') {
    fail('maintained Research274/R273 policy runtime is required',
      'STAGE_D_CANDIDATE_WPR_DEPENDENCY_MISSING');
  }
  if (typeof runTournament !== 'function') {
    fail('the maintained R273 self-play tournament is required',
      'STAGE_D_CANDIDATE_WPR_TOURNAMENT_MISSING');
  }
  if (!Array.isArray(scenarios) || scenarios.length === 0
      || scenarios.some(row => row?.splitPartition !== 'training'
        || typeof row.initialStateCluster !== 'string' || !row.initialStateCluster)) {
    fail('candidate WPR tournament must use only identified training-partition scenarios',
      'STAGE_D_CANDIDATE_WPR_TRAINING_SCOPE_INVALID');
  }
  const rootClusters = scenarios.map(row => row.initialStateCluster);
  if (new Set(rootClusters).size !== rootClusters.length) {
    fail('candidate WPR tournament cannot repeat or alias training source-root clusters',
      'STAGE_D_CANDIDATE_WPR_ROOT_REUSE');
  }
  const budget = validateCandidateWprBudget(candidateWprBudget, scenarios.length);
  if (!budget) {
    return Object.freeze({
      disposition: 'NOT_RUN',
      blocker: { code: 'STAGE_D_CANDIDATE_WPR_BUDGET_NOT_LOCKED', budgetPath: CANDIDATE_WPR_BUDGET_FIELD },
      metrics: { status: 'NOT_RUN_TRAINING_ONLY' }
    });
  }
  const trainerKeys = ['epochs', 'lambda', 'learningRate'];
  if (!wprTrainerOptions || typeof wprTrainerOptions !== 'object' || Array.isArray(wprTrainerOptions)
      || Object.keys(wprTrainerOptions).sort().join('|') !== trainerKeys.join('|')
      || !Number.isSafeInteger(wprTrainerOptions.epochs) || wprTrainerOptions.epochs <= 0
      || !Number.isFinite(wprTrainerOptions.learningRate) || wprTrainerOptions.learningRate <= 0
      || !Number.isFinite(wprTrainerOptions.lambda) || wprTrainerOptions.lambda < 0) {
    fail('candidate WPR must reuse the exact Gate 0 budgets.wprFit trainer tuple',
      'STAGE_D_CANDIDATE_WPR_TRAINER_OPTIONS_INVALID');
  }
  if (!Array.isArray(rolloutFeatureNames) || rolloutFeatureNames.length === 0
      || rolloutFeatureNames.some(name => typeof name !== 'string' || !name.trim())
      || new Set(rolloutFeatureNames).size !== rolloutFeatureNames.length) {
    fail('registered rollout WPR feature names are required',
      'STAGE_D_CANDIDATE_WPR_FEATURE_SCHEMA_INVALID');
  }
  if (typeof rolloutFeatureProvider !== 'function'
      || typeof actionFeatureProvider !== 'function'
      || typeof legalActionsProvider !== 'function'
      || typeof legalActionProviderId !== 'string' || !legalActionProviderId.trim()
      || typeof legalActionProviderConfigHash !== 'string'
      || !/^[a-f0-9]{64}$/.test(legalActionProviderConfigHash)) {
    fail('candidate WPR tournament requires the exact action and registered rollout providers',
      'STAGE_D_CANDIDATE_WPR_PROVIDER_INVALID');
  }
  const provider = Learning.validateRolloutFeatureProviderIdentity(
    rolloutFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256,
    'Stage 1 candidate WPR rollout feature provider'
  );
  const candidatePolicy = createStage1CandidatePolicyDescriptor({
    Learning,
    actionValueModel,
    continuationPolicy,
    comparisonBaselinePolicy: baselinePolicy,
    actionFeatureNames,
    rolloutFeatureProviderIdentity: provider.identity,
    rolloutFeatureProviderIdentitySha256: provider.identitySha256
  });
  const continuationIdentity = policyIdentity(continuationPolicy, 'action-value continuation policy');
  const baselineIdentity = policyIdentity(baselinePolicy, 'candidate WPR comparison baseline');
  const candidateKey = R273.policyKey(candidatePolicy);
  const baselineKey = R273.policyKey(baselineIdentity);
  if (candidateKey === baselineKey) {
    fail('derived candidate and declared comparison baseline must have distinct policy identities',
      'STAGE_D_CANDIDATE_WPR_BASELINE_IDENTITY_COLLISION');
  }
  const selectedScenarios = scenarios.slice(0, budget.maxPairs);
  const selectedRootClusters = new Set(selectedScenarios.map(row => row.initialStateCluster));
  if (selectedScenarios.length !== budget.maxPairs || selectedRootClusters.size !== budget.maxPairs) {
    fail('candidate WPR pair count must map one-to-one onto distinct training source roots',
      'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_MISMATCH');
  }
  const selectedScenarioById = new Map();
  const selectedScenarioByInitialStateSha256 = new Map();
  for (const scenario of selectedScenarios) {
    if (!Array.isArray(scenario.initialState) || !scenario.initialState.length) {
      fail('candidate WPR scenario must carry its exact initial state for pair/root reconciliation',
        'STAGE_D_CANDIDATE_WPR_SCENARIO_INITIAL_STATE_MISSING');
    }
    const scenarioId = String(scenario.scenarioId);
    const initialStateSha256 = Learning.digest(scenario.initialState);
    if (selectedScenarioById.has(scenarioId)
        || selectedScenarioByInitialStateSha256.has(initialStateSha256)) {
      fail('candidate WPR scenarios must have unique scenario and initial-state identities',
        'STAGE_D_CANDIDATE_WPR_SCENARIO_IDENTITY_DUPLICATE');
    }
    selectedScenarioById.set(scenarioId, scenario);
    selectedScenarioByInitialStateSha256.set(initialStateSha256, scenario);
  }

  const actionOnlyArtifacts = {
    schema: 'veyra.engine_selfplay_models_research274.v1',
    promotion: { qualified: false },
    actionValue: { model: actionValueModel },
    wprByPolicy: {}
  };
  const actionOnlyRuntime = R273.createTrainedPolicyRuntime({
    artifacts: actionOnlyArtifacts,
    policy: candidatePolicy,
    actionValueContinuationPolicy: continuationIdentity,
    actionFeatureProvider,
    allowResearchCandidate: true,
    includeWpr: false
  });
  if (actionOnlyRuntime.qualification?.status !== 'research_candidate_only'
      || actionOnlyRuntime.qualification?.productionQualified !== false
      || actionOnlyRuntime.qualification?.liveTransferEstablished !== false
      || actionOnlyRuntime.actionValueModel?.candidateSetMode !== 'known_subset_diagnostic'
      || actionOnlyRuntime.actionValueModel?.candidateSetQualificationEligible !== false) {
    fail('initial candidate runtime must remain a non-qualifying research-only diagnostic',
      'STAGE_D_CANDIDATE_WPR_RESEARCH_BOUNDARY_INVALID');
  }

  const tournament = runTournament({
    scenarios: selectedScenarios,
    policies: { A: actionOnlyRuntime.policy, B: baselinePolicy },
    legalActionsProvider,
    legalActionProviderId,
    legalActionProviderConfigHash,
    rolloutFeatureProvider,
    rolloutFeatureProviderIdentity: provider.identity,
    maxPlies: budget.maxPlies,
    maxPairs: budget.maxPairs
  });
  if (!tournament || !Array.isArray(tournament.pairs)
      || !Array.isArray(tournament.blockedMatches)
      || !tournament.rolloutsByPolicy || typeof tournament.rolloutsByPolicy !== 'object'
      || Array.isArray(tournament.rolloutsByPolicy)
      || tournament.pairs.length + tournament.blockedMatches.length !== budget.maxPairs) {
    fail('candidate WPR tournament result does not reconcile every scheduled pair and blocked pair to the exact budget',
      'STAGE_D_CANDIDATE_WPR_TOURNAMENT_RESULT_INVALID');
  }
  const rolloutsByPolicy = tournament.rolloutsByPolicy;
  const completedPairEvidence = [];
  const completedScenarioIds = new Set();
  let completedMatchCount = 0;
  let malformedPairMatchCount = 0;
  for (const entry of tournament.pairs) {
    const pair = entry?.pair;
    if (!pair || pair.complete !== true || pair.terminal !== true
        || typeof pair.pairId !== 'string' || !/^[a-f0-9]{64}$/i.test(pair.pairId)
        || !/^[a-f0-9]{64}$/i.test(pair.initialStateSha256 || '')
        || !Array.isArray(entry.results) || entry.results.length !== 2
        || !Array.isArray(entry.games) || entry.games.length < 2) {
      fail('every completed candidate WPR pair must retain its identity, two terminal results and returned match rows',
        'STAGE_D_CANDIDATE_WPR_PAIR_EVIDENCE_INVALID');
    }
    const scenario = selectedScenarioByInitialStateSha256.get(pair.initialStateSha256);
    if (!scenario) {
      fail('completed candidate WPR pair is outside the exact selected training-root set',
        'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_MISMATCH');
    }
    const scenarioId = String(scenario.scenarioId);
    if (completedScenarioIds.has(scenarioId)) {
      fail('candidate WPR tournament completed a duplicate or mismatched source-root pair',
        'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_MISMATCH');
    }
    if (pair.seed !== scenario.randomSeed) {
      fail('completed candidate WPR pair seed differs from the selected source-root scenario',
        'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_MISMATCH');
    }
    const rootReceiptBindings = RootSource
      && typeof RootSource.getWprRootReceiptBindings === 'function'
      ? RootSource.getWprRootReceiptBindings(scenario, scenario.initialState)
      : null;
    const rootReceiptFields = [
      'sourceRootIdentitySha256',
      'sourceRootReceiptSha256',
      'populationRootReceiptSha256',
      'rootClusterManifestSha256'
    ];
    if (rootReceiptBindings) {
      if (rootReceiptFields.some(field => pair[field] !== rootReceiptBindings[field])
          || pair.rootProvenanceStatus != null) {
        fail('completed candidate WPR pair root-receipt bindings differ from the selected R557 scenario',
          'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_PROVENANCE_MISMATCH');
      }
    } else if (scenario.rootProvenanceStatus !== 'unverified_legacy_caller_scenario'
        || pair.rootProvenanceStatus !== 'unverified_legacy_caller_scenario'
        || rootReceiptFields.some(field => pair[field] != null)) {
      fail('unverified synthetic candidate WPR scenario must not claim R557 receipt provenance',
        'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_PROVENANCE_MISMATCH');
    }
    completedScenarioIds.add(scenarioId);
    for (const result of entry.results) {
      if (!result || result.complete !== true || result.terminal !== true
          || !['A', 'B', 'draw'].includes(result.winner)
          || result.initialStateSha256 !== pair.initialStateSha256) {
        fail('candidate WPR pair terminal result evidence is incomplete or mismatched',
          'STAGE_D_CANDIDATE_WPR_PAIR_RESULT_INVALID');
      }
    }
    for (const game of entry.games) {
      if (!game || game.complete !== true || game.terminal !== true
          || !['ally', 'enemy', 'draw'].includes(game.winnerSide)
          || game.initialStateHash !== pair.initialStateSha256
          || !/^[a-f0-9]{64}$/i.test(game.finalStateHash || '')) {
        fail('candidate WPR pair game evidence is incomplete or mismatched',
          'STAGE_D_CANDIDATE_WPR_PAIR_GAME_INVALID');
      }
    }
    completedMatchCount += entry.games.length;
    if (entry.games.length !== 2) malformedPairMatchCount += 1;
    completedPairEvidence.push(Object.freeze({
      scenarioId,
      initialStateCluster: String(scenario.initialStateCluster),
      pairId: pair.pairId,
      seed: pair.seed,
      initialStateSha256: pair.initialStateSha256,
      ...(rootReceiptBindings ? Object.fromEntries(rootReceiptFields.map(field => [field, rootReceiptBindings[field]]))
        : { rootProvenanceStatus: pair.rootProvenanceStatus }),
      results: Object.freeze(entry.results.map(result => Object.freeze({
        winner: result.winner,
        policyASeat: result.policyASeat,
        policyBSeat: result.policyBSeat,
        terminalStateSha256: result.terminalStateSha256
      }))),
      games: Object.freeze(entry.games.map(game => Object.freeze({
        winnerSide: game.winnerSide,
        simulatorVersion: game.simulatorVersion,
        finalStateHash: game.finalStateHash
      })))
    }));
  }
  if (completedMatchCount > budget.maxMatches) {
    fail('actual returned candidate WPR games exceeded the frozen maxMatches ceiling',
      'STAGE_D_CANDIDATE_WPR_MATCH_BUDGET_EXCEEDED');
  }
  if (malformedPairMatchCount > 0 || completedMatchCount !== tournament.pairs.length * 2) {
    fail('each completed candidate WPR pair must contain exactly two seat-swapped games',
      'STAGE_D_CANDIDATE_WPR_PAIR_EVIDENCE_INVALID');
  }
  const blockedPairEvidence = tournament.blockedMatches.map(blocked => {
    const scenario = selectedScenarioById.get(String(blocked?.scenarioId ?? ''));
    if (!scenario || String(blocked.initialStateCluster) !== String(scenario.initialStateCluster)
        || typeof blocked.code !== 'string' || !blocked.code) {
      fail('blocked candidate WPR pair evidence must resolve to one selected source root and fixed error code',
        'STAGE_D_CANDIDATE_WPR_BLOCKED_PAIR_EVIDENCE_INVALID');
    }
    if (completedScenarioIds.has(String(scenario.scenarioId))) {
      fail('a candidate WPR training source root cannot be both completed and blocked',
        'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_DUPLICATE');
    }
    completedScenarioIds.add(String(scenario.scenarioId));
    return Object.freeze({
      scenarioId: String(scenario.scenarioId),
      initialStateCluster: String(scenario.initialStateCluster),
      code: blocked.code
    });
  });
  if (completedScenarioIds.size !== selectedScenarios.length
      || selectedScenarios.some(scenario => !completedScenarioIds.has(String(scenario.scenarioId)))) {
    fail('candidate WPR pair receipt must account for every scheduled training root exactly once',
      'STAGE_D_CANDIDATE_WPR_PAIR_RECEIPT_INCOMPLETE');
  }
  const blockedMatchAttemptCeiling = blockedPairEvidence.length * 2;
  const maximumObservedMatchAttempts = completedMatchCount + blockedMatchAttemptCeiling;
  if (maximumObservedMatchAttempts > budget.maxMatches) {
    fail('candidate WPR completed plus worst-case blocked match attempts exceeded the exact Gate 0 match budget',
      'STAGE_D_CANDIDATE_WPR_MATCH_BUDGET_EXCEEDED');
  }
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const rolloutPolicyKeys = Object.keys(rolloutsByPolicy).sort();
  const expectedPolicyKeys = [candidateKey, baselineKey].sort();
  if (rolloutPolicyKeys.length !== expectedPolicyKeys.length
      || rolloutPolicyKeys.some((key, index) => key !== expectedPolicyKeys[index])) {
    fail('candidate WPR tournament must contain exactly the candidate and declared baseline policy keys',
      'STAGE_D_CANDIDATE_WPR_ROLLOUT_POLICY_SET_INVALID');
  }
  if (!hasOwn(rolloutsByPolicy, candidateKey)) {
    fail('candidate-vs-baseline tournament did not produce a candidate-keyed rollout entry; baseline fallback is forbidden',
      'STAGE_D_CANDIDATE_WPR_ROLLOUTS_MISSING');
  }
  if (!hasOwn(rolloutsByPolicy, baselineKey)) {
    fail('candidate-vs-baseline tournament did not produce its declared baseline rollout entry',
      'STAGE_D_CANDIDATE_WPR_BASELINE_ROLLOUTS_MISSING');
  }
  const candidateRollouts = rolloutsByPolicy[candidateKey];
  const baselineRollouts = rolloutsByPolicy[baselineKey];
  if (!Array.isArray(candidateRollouts) || candidateRollouts.length === 0
      || !Array.isArray(baselineRollouts)) {
    fail('candidate and baseline policy rollout groups must be arrays with a nonempty candidate group',
      'STAGE_D_CANDIDATE_WPR_ROLLOUT_GROUP_INVALID');
  }
  const maxRowsPerPolicy = budget.maxRolloutRowsPerPolicy;
  const totalRolloutRows = candidateRollouts.length + baselineRollouts.length;
  if (candidateRollouts.length > maxRowsPerPolicy
      || baselineRollouts.length > maxRowsPerPolicy
      || totalRolloutRows > budget.maxRolloutRowsTotal) {
    fail('candidate WPR generated rollout rows exceeded the explicit Gate 0 ceilings',
      'STAGE_D_CANDIDATE_WPR_ROLLOUT_BUDGET_EXCEEDED');
  }
  for (const [label, rows, expectedPolicy] of [
    ['candidate', candidateRollouts, candidatePolicy],
    ['baseline', baselineRollouts, baselineIdentity]
  ]) {
    for (const row of rows) {
      if (!row || row.initialStateCluster == null
          || !selectedRootClusters.has(String(row.initialStateCluster))) {
        fail(label + ' WPR rollout escaped the selected training-root set',
          'STAGE_D_CANDIDATE_WPR_ROLLOUT_ROOT_MISMATCH');
      }
      // Preserve hard failures for malformed/incomplete/provenance-invalid
      // rows; only legitimate sample-floor shortfalls become NOT_RUN below.
      Learning.validateRollout(row);
      if (row.policyId !== expectedPolicy.id
          || row.policyVersion !== expectedPolicy.version
          || row.policyConfigSha256 !== expectedPolicy.configSha256) {
        fail(label + ' WPR rollout has a policy identity outside its exact policy key',
          'STAGE_D_CANDIDATE_WPR_ROLLOUT_POLICY_IDENTITY_MISMATCH');
      }
      if (row.rolloutFeatureProviderIdentitySha256 !== provider.identitySha256
          || Learning.digest(row.rolloutFeatureProviderIdentity) !== provider.identitySha256) {
        fail(label + ' WPR rollout has a different registered feature-provider identity',
          'STAGE_D_CANDIDATE_WPR_ROLLOUT_PROVIDER_IDENTITY_MISMATCH');
      }
    }
  }

  const candidateOutcomeCounts = candidateRollouts.reduce((counts, row) => {
    counts.totalRollouts += 1;
    if (row.outcome === 'draw') counts.drawRollouts += 1;
    else if (row.outcome === 'ally') counts.policySideWins += 1;
    else if (row.outcome === 'enemy') counts.opponentSideWins += 1;
    return counts;
  }, { totalRollouts: 0, decisiveRollouts: 0, drawRollouts: 0, policySideWins: 0, opponentSideWins: 0 });
  candidateOutcomeCounts.decisiveRollouts =
    candidateOutcomeCounts.policySideWins + candidateOutcomeCounts.opponentSideWins;
  const candidateTrainingClusters = [...new Set(candidateRollouts.map(row => String(row.initialStateCluster)))];
  const decisiveTrainingClusters = [...new Set(candidateRollouts
    .filter(row => row.outcome !== 'draw')
    .map(row => String(row.initialStateCluster)))];
  const unmetWprFloors = [];
  if (candidateRollouts.length < 20) unmetWprFloors.push('minimum_20_complete_terminal_rollouts');
  if (candidateOutcomeCounts.decisiveRollouts < 20) unmetWprFloors.push('minimum_20_decisive_non_draw_rollouts');
  if (candidateOutcomeCounts.policySideWins < 1) unmetWprFloors.push('both_policy_side_outcomes_present_policy_wins');
  if (candidateOutcomeCounts.opponentSideWins < 1) unmetWprFloors.push('both_policy_side_outcomes_present_opponent_wins');
  if (candidateTrainingClusters.length < 5) unmetWprFloors.push('minimum_5_training_source_root_clusters');
  if (decisiveTrainingClusters.length < 5) unmetWprFloors.push('minimum_5_decisive_source_root_clusters');
  if (unmetWprFloors.length) {
    return Object.freeze({
      disposition: 'NOT_RUN',
      blocker: {
        code: 'STAGE_D_CANDIDATE_WPR_TRAINING_FLOORS_UNMET',
        unmet: Object.freeze(unmetWprFloors),
        detail: 'candidate WPR rollout data did not satisfy the maintained R369 trainWpr minimums; no fit was attempted'
      },
      candidatePolicy,
      candidatePolicyKey: candidateKey,
      continuationPolicy: continuationIdentity,
      baselinePolicy: baselineIdentity,
      tournament: Object.freeze({
        scheduledPairCount: selectedScenarios.length,
        completedPairCount: completedPairEvidence.length,
        blockedPairCount: blockedPairEvidence.length,
        completedMatchCount,
        blockedMatchAttemptCeiling,
        maximumObservedMatchAttempts,
        matchCountCeiling: budget.maxMatches,
        completedPairs: Object.freeze(completedPairEvidence),
        blockedPairAttempts: Object.freeze(blockedPairEvidence),
        candidateRolloutCount: candidateRollouts.length,
        baselineRolloutCount: baselineRollouts.length,
        candidateTrainingRootCount: candidateTrainingClusters.length,
        candidateDecisiveTrainingRootCount: decisiveTrainingClusters.length,
        outcomeCounts: Object.freeze(candidateOutcomeCounts)
      }),
      budget,
      metrics: Object.freeze({
        status: 'NOT_RUN_TRAINING_ONLY',
        reason: 'maintained WPR training floors were not met; no candidate WPR fit or held-out evaluation was run'
      })
    });
  }

  const wprModel = Learning.trainWpr({
    rollouts: candidateRollouts,
    featureNames: rolloutFeatureNames,
    policyVersion: candidatePolicy.version,
    policyId: candidatePolicy.id,
    policyConfigSha256: candidatePolicy.configSha256,
    ...wprTrainerOptions
  });
  Learning.validateWprModel(wprModel);
  if (wprModel.policyId !== candidatePolicy.id
      || wprModel.policyVersion !== candidatePolicy.version
      || wprModel.policyConfigSha256 !== candidatePolicy.configSha256
      || wprModel.rolloutFeatureProviderIdentitySha256 !== provider.identitySha256
      || Learning.digest(wprModel.rolloutFeatureProviderIdentity) !== provider.identitySha256) {
    fail('candidate WPR trainer output did not preserve exact candidate/provider identity',
      'STAGE_D_CANDIDATE_WPR_MODEL_IDENTITY_MISMATCH');
  }

  const finalArtifacts = {
    schema: 'veyra.engine_selfplay_models_research274.v1',
    promotion: { qualified: false },
    actionValue: { model: actionValueModel },
    wprByPolicy: { [candidateKey]: { model: wprModel } }
  };
  const finalRuntime = R273.createTrainedPolicyRuntime({
    artifacts: finalArtifacts,
    policy: candidatePolicy,
    actionValueContinuationPolicy: continuationIdentity,
    actionFeatureProvider,
    wprFeatureProvider: rolloutFeatureProvider,
    wprFeatureProviderIdentity: provider.identity,
    wprFeatureProviderIdentitySha256: provider.identitySha256,
    allowResearchCandidate: true,
    includeWpr: true
  });
  if (finalRuntime.policy?.id !== candidatePolicy.id
      || finalRuntime.policy?.version !== candidatePolicy.version
      || finalRuntime.policy?.configSha256 !== candidatePolicy.configSha256
      || finalRuntime.wprModel?.modelSha256 !== wprModel.modelSha256
      || !finalRuntime.outcomeEvaluator
      || finalRuntime.qualification?.status !== 'research_candidate_only'
      || finalRuntime.qualification?.productionQualified !== false
      || finalRuntime.qualification?.liveTransferEstablished !== false) {
    fail('final candidate runtime must preserve the candidate-keyed WPR and research-only qualification boundary',
      'STAGE_D_CANDIDATE_WPR_FINAL_RUNTIME_INVALID');
  }

  const outcomeCounts = candidateRollouts.reduce((counts, row) => {
    if (row.outcome === 'ally') counts.policySideWins += 1;
    else if (row.outcome === 'enemy') counts.opponentSideWins += 1;
    else if (row.outcome === 'draw') counts.draws += 1;
    return counts;
  }, { policySideWins: 0, opponentSideWins: 0, draws: 0 });
  return Object.freeze({
    disposition: 'trained_development_only_uncalibrated',
    candidatePolicy: candidatePolicy,
    candidatePolicyKey: candidateKey,
    continuationPolicy: continuationIdentity,
    baselinePolicy: baselineIdentity,
    candidateWprModel: wprModel,
    candidateRuntimeArtifacts: finalArtifacts,
    candidateRuntimeQualification: finalRuntime.qualification,
    wprFeatureProviderBinding: finalRuntime.wprFeatureProviderBinding,
    tournament: Object.freeze({
      scheduledPairCount: selectedScenarios.length,
      completedPairCount: completedPairEvidence.length,
      blockedPairCount: blockedPairEvidence.length,
      completedMatchCount,
      blockedMatchAttemptCeiling,
      maximumObservedMatchAttempts,
      matchCountCeiling: budget.maxMatches,
      completedPairs: Object.freeze(completedPairEvidence),
      blockedPairAttempts: Object.freeze(blockedPairEvidence),
      candidateRolloutCount: candidateRollouts.length,
      baselineRolloutCount: baselineRollouts.length,
      rolloutRowsPerPolicyCeiling: budget.maxRolloutRowsPerPolicy,
      rolloutRowsTotalCeiling: budget.maxRolloutRowsTotal,
      candidateTrainingRootCount: candidateTrainingClusters.length,
      candidateDecisiveTrainingRootCount: decisiveTrainingClusters.length,
      outcomeCounts
    }),
    budget: budget,
    metrics: Object.freeze({
      status: 'NOT_RUN_TRAINING_ONLY',
      reason: 'candidate WPR was fit on these training-partition rollouts; no held-out evaluator was run on the same roots'
    })
  });
}

module.exports = Object.freeze({
  CANDIDATE_WPR_BUDGET_FIELD,
  CANDIDATE_WPR_BUDGET_SCHEMA,
  CANDIDATE_POLICY_CONFIG_SCHEMA,
  validateCandidateWprBudget,
  createStage1CandidatePolicyDescriptor,
  runCandidateWprResearch274
});
