
'use strict';

// Research.186 decision benchmark: compares an observed historical action with
// one or more frozen Strategic Move policy choices from the exact same
// pre-action state. Historical actions are baselines, never optimal labels.
// This module validates and summarizes supplied terminal outcome packets; it
// does not authenticate source files or run the combat simulator.

const crypto = __nativeRequire("crypto");
const MoveEloSourceAdmission = __require('training/evaluation/strategic_move_elo.js');

const SHA256_RE = /^[a-f0-9]{64}$/i;
const FACTOR_KEYS = [
  'mode', 'classMatchup', 'levelBracket', 'buildBracket', 'statBracket',
  'teamComposition', 'luckRegime', 'turnPhase'
];
const VALID_DECISION_BASES = new Set([
  'one_ply_deterministic',
  'deterministic_minimax',
  'stochastic_non_anticipating'
]);
const FORBIDDEN_IDENTITY_KEYS = new Set([
  'playerid', 'player_id', 'userid', 'user_id', 'accountid', 'account_id',
  'participantid', 'participant_id', 'playerelo', 'player_elo',
  'participantelo', 'participant_elo', 'historicalplayerelo'
]);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])]));
}

function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

function sha256(value) {
  return crypto.createHash('sha256')
    .update(typeof value === 'string' ? value : canonicalJson(value))
    .digest('hex');
}

function requiredString(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${label} must be a non-empty string`);
  return value.trim();
}

function requiredDigest(value, label) {
  if (typeof value !== 'string' || !SHA256_RE.test(value)) {
    throw new TypeError(`${label} must be a 64-character SHA-256 digest`);
  }
  return value.toLowerCase();
}

function finite(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${label} must be finite`);
  return value;
}

function scanForbiddenIdentityFields(value, path = '$') {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => scanForbiddenIdentityFields(entry, `${path}[${index}]`));
    return;
  }
  if (!isObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (FORBIDDEN_IDENTITY_KEYS.has(normalized)
        || /^(player|user|account|participant)(id|elo|rating|winrate)$/i.test(key)) {
      throw new TypeError(`participant/player identity or rating is forbidden in decision benchmark: ${path}.${key}`);
    }
    scanForbiddenIdentityFields(child, `${path}.${key}`);
  }
}

function normalizePolicy(policy, label) {
  if (!isObject(policy)) throw new TypeError(`${label} must be an object`);
  const normalized = {
    policyId: requiredString(policy.policyId, `${label}.policyId`),
    policyVersion: requiredString(policy.policyVersion, `${label}.policyVersion`),
    configSha256: requiredDigest(policy.configSha256, `${label}.configSha256`)
  };
  normalized.policyKey = sha256(normalized);
  return normalized;
}

function normalizeFactors(factors) {
  if (!isObject(factors)) throw new TypeError('scenario.factors must be an object');
  const normalized = {};
  for (const key of FACTOR_KEYS) normalized[key] = requiredString(factors[key], `scenario.factors.${key}`);
  normalized.classificationVersion = requiredString(
    factors.classificationVersion, 'scenario.factors.classificationVersion'
  );
  return normalized;
}

function normalizeActionKey(value, label, legalActionKeys) {
  const actionKey = requiredDigest(value, label);
  if (!legalActionKeys.includes(actionKey)) throw new TypeError(`${label} is not present in the certified legal-action set`);
  return actionKey;
}

function normalizeTerminalOutcome(outcome, label, utilityEvaluatorId) {
  if (!isObject(outcome)) throw new TypeError(`${label} must be an object`);
  if (outcome.terminal !== true) throw new TypeError(`${label} must be a complete terminal match outcome`);
  if (outcome.utilityEvaluatorId !== utilityEvaluatorId) {
    throw new TypeError(`${label}.utilityEvaluatorId differs from the shared benchmark evaluator`);
  }
  return {
    terminal: true,
    utility: finite(outcome.utility, `${label}.utility`),
    terminalStateSha256: requiredDigest(outcome.terminalStateSha256, `${label}.terminalStateSha256`),
    utilityEvaluatorId: utilityEvaluatorId
  };
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function standardDeviation(values, center = mean(values)) {
  if (values.length < 2) return 0;
  const variance = values.reduce((sum, value) => sum + ((value - center) ** 2), 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function summarizeOutcomes(branch, utilityEvaluatorId, expectedSeeds) {
  if (!isObject(branch.outcomes)) throw new TypeError(`branch ${branch.branchId}.outcomes must be an object`);
  const noLuck = normalizeTerminalOutcome(
    branch.outcomes.noLuck, `branch ${branch.branchId}.outcomes.noLuck`, utilityEvaluatorId
  );
  if (branch.outcomes.noLuck.projection !== 'deterministic_no_luck') {
    throw new TypeError(`branch ${branch.branchId} must supply a deterministic_no_luck projection`);
  }
  requiredDigest(branch.outcomes.noLuck.projectionConfigSha256,
    `branch ${branch.branchId}.outcomes.noLuck.projectionConfigSha256`);

  const samples = branch.outcomes.luckSamples;
  if (!Array.isArray(samples) || samples.length !== expectedSeeds.length || samples.length < 2) {
    throw new TypeError(`branch ${branch.branchId} must provide every shared luck seed (at least two)`);
  }
  const bySeed = new Map();
  for (const [index, sample] of samples.entries()) {
    if (!isObject(sample)) throw new TypeError(`branch ${branch.branchId} luck sample ${index} must be an object`);
    const seed = requiredString(String(sample.seed ?? ''), `branch ${branch.branchId} luck sample ${index}.seed`);
    if (bySeed.has(seed)) throw new TypeError(`branch ${branch.branchId} has duplicate luck seed ${seed}`);
    bySeed.set(seed, normalizeTerminalOutcome(sample, `branch ${branch.branchId} luck sample ${seed}`, utilityEvaluatorId));
  }
  if (expectedSeeds.some(seed => !bySeed.has(seed))) {
    throw new TypeError(`branch ${branch.branchId} luck samples do not match the shared seed set`);
  }
  if (samples.some(sample => !expectedSeeds.includes(String(sample.seed)))) {
    throw new TypeError(`branch ${branch.branchId} contains an unscheduled luck seed`);
  }
  const ordered = expectedSeeds.map(seed => ({ seed, ...bySeed.get(seed) }));
  const utilities = ordered.map(sample => sample.utility);
  const expectedLuckUtility = mean(utilities);
  const luckSd = standardDeviation(utilities, expectedLuckUtility);
  return {
    noLuck,
    luckSamples: ordered,
    expectedLuckUtility,
    luckStandardDeviation: luckSd,
    luckStandardError: luckSd / Math.sqrt(utilities.length),
    luckContribution: expectedLuckUtility - noLuck.utility
  };
}

/**
 * Validate and evaluate one observed historical decision against frozen
 * Strategic Move policies. All branches start at the same exact state and
 * legal-action set, face the same fixed continuation/opponent policies, and
 * use the same event-keyed random streams.
 */
function evaluateStrategicDecisionBenchmark(input) {
  if (!isObject(input)) throw new TypeError('benchmark input must be an object');
  scanForbiddenIdentityFields(input);
  if (input.schemaVersion !== 'strategic_decision_benchmark_v1') {
    throw new TypeError('schemaVersion must be strategic_decision_benchmark_v1');
  }
  const benchmarkId = requiredString(input.benchmarkId, 'benchmarkId');
  const simulatorVersion = requiredString(input.simulatorVersion, 'simulatorVersion');
  const utilityEvaluatorId = requiredString(input.utilityEvaluatorId, 'utilityEvaluatorId');

  const sourceInput = input.source;
  if (!isObject(sourceInput) || sourceInput.status !== 'verified_source') {
    throw new TypeError('only independently admitted verified_source evidence may be benchmarked');
  }
  const source = MoveEloSourceAdmission.validateSourceAdmission(sourceInput);

  const scenarioInput = input.scenario;
  if (!isObject(scenarioInput)) throw new TypeError('scenario is required');
  const scenario = {
    scenarioId: requiredString(scenarioInput.scenarioId, 'scenario.scenarioId'),
    initialStateSha256: requiredDigest(scenarioInput.initialStateSha256, 'scenario.initialStateSha256'),
    rosterSha256: requiredDigest(scenarioInput.rosterSha256, 'scenario.rosterSha256'),
    legalActionSetSha256: requiredDigest(scenarioInput.legalActionSetSha256, 'scenario.legalActionSetSha256'),
    factors: normalizeFactors(scenarioInput.factors)
  };
  if (scenario.initialStateSha256 !== source.initialStateSha256 || scenario.rosterSha256 !== source.rosterSha256) {
    throw new TypeError('benchmark initial-state/roster hashes differ from the independently qualified source admission');
  }
  const legalActionKeys = scenarioInput.legalActionKeys;
  if (!Array.isArray(legalActionKeys) || legalActionKeys.length === 0) {
    throw new TypeError('scenario.legalActionKeys must be a nonempty complete legal-action set');
  }
  const legalKeys = legalActionKeys.map((key, index) => requiredDigest(key, `scenario.legalActionKeys[${index}]`));
  if (new Set(legalKeys).size !== legalKeys.length) throw new TypeError('scenario.legalActionKeys must be unique');
  const sortedLegalKeys = [...legalKeys].sort();
  if (sha256(sortedLegalKeys) !== scenario.legalActionSetSha256) {
    throw new TypeError('scenario.legalActionSetSha256 does not match the supplied complete legal-action keys');
  }

  const decisionInput = input.decision;
  if (!isObject(decisionInput)) throw new TypeError('decision is required');
  const decision = {
    decisionId: requiredString(decisionInput.decisionId, 'decision.decisionId'),
    actorSide: requiredString(decisionInput.actorSide, 'decision.actorSide'),
    actorSlot: requiredString(decisionInput.actorSlot, 'decision.actorSlot'),
    actorClass: requiredString(decisionInput.actorClass, 'decision.actorClass'),
    actorLevel: finite(decisionInput.actorLevel, 'decision.actorLevel'),
    turnNo: finite(decisionInput.turnNo, 'decision.turnNo'),
    informationMode: requiredString(decisionInput.informationMode, 'decision.informationMode'),
    observationSchemaVersion: requiredString(decisionInput.observationSchemaVersion, 'decision.observationSchemaVersion'),
    utilityPerspective: requiredString(decisionInput.utilityPerspective, 'decision.utilityPerspective'),
    opponentPolicyKey: requiredDigest(decisionInput.opponentPolicyKey, 'decision.opponentPolicyKey'),
    continuationPolicyKey: requiredDigest(decisionInput.continuationPolicyKey, 'decision.continuationPolicyKey')
  };
  if (!['ally', 'enemy'].includes(decision.actorSide)) throw new TypeError('decision.actorSide must be ally or enemy');
  if (decision.utilityPerspective !== 'acting_side') throw new TypeError('decision.utilityPerspective must be acting_side for matched branch comparisons');
  if (!['full_information', 'partial_observation'].includes(decision.informationMode)) {
    throw new TypeError('decision.informationMode must be full_information or partial_observation');
  }
  if (!Number.isInteger(decision.turnNo) || decision.turnNo < 1) throw new TypeError('decision.turnNo must be a positive integer');
  if (!Number.isInteger(decision.actorLevel) || decision.actorLevel < 1) throw new TypeError('decision.actorLevel must be a positive integer');

  const historicalInput = decisionInput.historicalAction;
  if (!isObject(historicalInput)) throw new TypeError('decision.historicalAction is required as the observed baseline');
  const historical = {
    sourceEventLogId: finite(historicalInput.sourceEventLogId, 'decision.historicalAction.sourceEventLogId'),
    sourceEventSha256: requiredDigest(historicalInput.sourceEventSha256, 'decision.historicalAction.sourceEventSha256'),
    actionKey: normalizeActionKey(historicalInput.actionKey, 'decision.historicalAction.actionKey', legalKeys)
  };
  if (!Number.isInteger(historical.sourceEventLogId) || historical.sourceEventLogId < 1) {
    throw new TypeError('decision.historicalAction.sourceEventLogId must be a positive integer');
  }

  const policiesInput = decisionInput.policyCandidates;
  if (!Array.isArray(policiesInput) || policiesInput.length < 1) {
    throw new TypeError('decision.policyCandidates must contain at least one frozen Strategic Move policy');
  }
  const policyCandidates = policiesInput.map((candidate, index) => {
    if (!isObject(candidate)) throw new TypeError(`decision.policyCandidates[${index}] must be an object`);
    const policy = normalizePolicy(candidate.policy, `decision.policyCandidates[${index}].policy`);
    const actionKey = normalizeActionKey(candidate.actionKey, `decision.policyCandidates[${index}].actionKey`, legalKeys);
    const decisionBasis = requiredString(candidate.decisionBasis, `decision.policyCandidates[${index}].decisionBasis`);
    if (!VALID_DECISION_BASES.has(decisionBasis)) throw new TypeError(`unsupported decisionBasis ${decisionBasis}`);
    const searchDepth = finite(candidate.searchDepth, `decision.policyCandidates[${index}].searchDepth`);
    const nodeBudget = finite(candidate.nodeBudget, `decision.policyCandidates[${index}].nodeBudget`);
    const rankedLegalActionCount = finite(candidate.rankedLegalActionCount,
      `decision.policyCandidates[${index}].rankedLegalActionCount`);
    if (!Number.isInteger(searchDepth) || searchDepth < 1 || !Number.isInteger(nodeBudget) || nodeBudget < 1
        || !Number.isInteger(rankedLegalActionCount) || rankedLegalActionCount !== legalKeys.length
        || candidate.searchComplete !== true) {
      throw new TypeError(`decision.policyCandidates[${index}] must complete its declared search and rank the entire certified legal-action set`);
    }
    if (candidate.legalActionSetSha256 !== scenario.legalActionSetSha256) {
      throw new TypeError(`decision.policyCandidates[${index}] used a different legal-action set`);
    }
    return { policy, actionKey, decisionBasis, searchDepth, nodeBudget, rankedLegalActionCount, searchComplete: true };
  });
  const policyKeys = policyCandidates.map(entry => entry.policy.policyKey);
  if (new Set(policyKeys).size !== policyKeys.length) throw new TypeError('policyCandidates must have unique frozen policy identities');

  const randomizationInput = input.randomization;
  if (!isObject(randomizationInput)
      || randomizationInput.protocol !== 'event_keyed_common_random_numbers_v1'
      || randomizationInput.verified !== true) {
    throw new TypeError('confirmatory luck comparison requires verified event-keyed common random numbers');
  }
  const eventKeySchemeVersion = requiredString(randomizationInput.eventKeySchemeVersion,
    'randomization.eventKeySchemeVersion');
  const seedsInput = randomizationInput.seeds;
  if (!Array.isArray(seedsInput) || seedsInput.length < 2) throw new TypeError('at least two paired luck seeds are required');
  const seeds = seedsInput.map((seed, index) => requiredString(String(seed), `randomization.seeds[${index}]`));
  if (new Set(seeds).size !== seeds.length) throw new TypeError('randomization.seeds must be unique');
  const noLuckProjectionConfigSha256 = requiredDigest(randomizationInput.noLuckProjectionConfigSha256,
    'randomization.noLuckProjectionConfigSha256');

  const branchesInput = input.branches;
  if (!Array.isArray(branchesInput) || branchesInput.length !== policyCandidates.length + 1) {
    throw new TypeError('branches must contain exactly one historical baseline and one branch per policy candidate');
  }
  const branchById = new Map();
  for (const [index, branchInput] of branchesInput.entries()) {
    if (!isObject(branchInput)) throw new TypeError(`branches[${index}] must be an object`);
    const branchId = requiredString(branchInput.branchId, `branches[${index}].branchId`);
    if (branchById.has(branchId)) throw new TypeError(`duplicate branchId ${branchId}`);
    const kind = requiredString(branchInput.kind, `branches[${index}].kind`);
    if (!['historical_action', 'policy_action'].includes(kind)) throw new TypeError(`unsupported branch kind ${kind}`);
    const actionKey = normalizeActionKey(branchInput.actionKey, `branches[${index}].actionKey`, legalKeys);
    if (branchInput.initialStateSha256 !== scenario.initialStateSha256
        || branchInput.rosterSha256 !== scenario.rosterSha256
        || branchInput.legalActionSetSha256 !== scenario.legalActionSetSha256
        || branchInput.opponentPolicyKey !== decision.opponentPolicyKey
        || branchInput.continuationPolicyKey !== decision.continuationPolicyKey
        || branchInput.simulatorVersion !== simulatorVersion) {
      throw new TypeError(`branch ${branchId} is not paired on the same state, roster, legal actions, opponent, continuation policy and simulator`);
    }
    if (kind === 'historical_action' && actionKey !== historical.actionKey) {
      throw new TypeError('historical_action branch does not reproduce the exact captured historical action');
    }
    if (kind === 'policy_action' && !policyCandidates.some(candidate => candidate.actionKey === actionKey)) {
      throw new TypeError(`policy_action branch ${branchId} is not one of the frozen policy candidates`);
    }
    let policyKey = null;
    if (kind === 'policy_action') {
      policyKey = requiredDigest(branchInput.policyKey, `branch ${branchId}.policyKey`);
      const candidate = policyCandidates.find(item => item.policy.policyKey === policyKey);
      if (!candidate || candidate.actionKey !== actionKey) {
        throw new TypeError(`policy_action branch ${branchId} does not match its exact frozen policy identity and selected action`);
      }
    }
    const outcomeSummary = summarizeOutcomes(branchInput, utilityEvaluatorId, seeds);
    if (requiredDigest(branchInput.outcomes.noLuck.projectionConfigSha256,
      `branch ${branchId}.outcomes.noLuck.projectionConfigSha256`) !== noLuckProjectionConfigSha256) {
      throw new TypeError(`branch ${branchId} uses a different no-luck projection configuration`);
    }
    branchById.set(branchId, { branchId, kind, actionKey, policyKey, ...outcomeSummary });
  }

  const historicalBranches = [...branchById.values()].filter(branch => branch.kind === 'historical_action');
  const policyBranches = [...branchById.values()].filter(branch => branch.kind === 'policy_action');
  if (historicalBranches.length !== 1 || policyBranches.length !== policyCandidates.length
      || new Set(policyBranches.map(branch => branch.policyKey)).size !== policyCandidates.length) {
    throw new TypeError('benchmark requires exactly one observed historical action and exactly one branch per frozen policy identity');
  }
  const historicalResult = historicalBranches[0];
  const policyResults = policyBranches.map(branch => {
    const candidate = policyCandidates.find(item => item.policy.policyKey === branch.policyKey);
    if (!candidate) throw new TypeError(`no frozen policy candidate is registered for branch ${branch.branchId}`);
    const historicalBySeed = new Map(historicalResult.luckSamples.map(sample => [sample.seed, sample]));
    const pairedDeltas = branch.luckSamples.map(sample => sample.utility - historicalBySeed.get(sample.seed).utility);
    const expectedUtilityDelta = branch.expectedLuckUtility - historicalResult.expectedLuckUtility;
    const deterministicUtilityDelta = branch.noLuck.utility - historicalResult.noLuck.utility;
    const pairedMean = mean(pairedDeltas);
    const pairedSd = standardDeviation(pairedDeltas, pairedMean);
    const seedOutcomes = pairedDeltas.reduce((acc, delta) => {
      if (delta > 0) acc.candidateAhead += 1;
      else if (delta < 0) acc.historicalAhead += 1;
      else acc.tied += 1;
      return acc;
    }, { candidateAhead: 0, historicalAhead: 0, tied: 0 });
    return {
      branchId: branch.branchId,
      policy: candidate.policy,
      selectedActionKey: candidate.actionKey,
      decisionBasis: candidate.decisionBasis,
      searchDepth: candidate.searchDepth,
      nodeBudget: candidate.nodeBudget,
      rankedLegalActionCount: candidate.rankedLegalActionCount,
      searchComplete: candidate.searchComplete,
      deterministicUtility: branch.noLuck.utility,
      expectedLuckUtility: branch.expectedLuckUtility,
      luckContribution: branch.luckContribution,
      luckStandardDeviation: branch.luckStandardDeviation,
      luckStandardError: branch.luckStandardError,
      deterministicUtilityDeltaVsHistorical: deterministicUtilityDelta,
      expectedLuckUtilityDeltaVsHistorical: expectedUtilityDelta,
      pairedLuckDeltaMeanVsHistorical: pairedMean,
      pairedLuckDeltaStandardErrorVsHistorical: pairedSd / Math.sqrt(pairedDeltas.length),
      pairedSeedOutcomesVsHistorical: seedOutcomes
    };
  });

  return {
    schemaVersion: 'strategic_decision_benchmark_result_v1',
    benchmarkId,
    status: 'validated_terminal_outcome_packet',
    sourceVerificationBoundary: 'source_status_and_digests_are_upstream_assertions_not_authenticated_by_this_module',
    randomizationVerificationBoundary: 'event_keyed_common_random_number_attestation_is_an_upstream_simulator_assertion_not_authenticated_by_this_module',
    publicationStatus: 'internal_diagnostic_only_not_ranking_eligible',
    simulatorVersion,
    utilityEvaluatorId,
    source,
    scenario,
    decision: {
      ...decision,
      historicalAction: historical,
      policyCandidates
    },
    randomization: {
      protocol: randomizationInput.protocol,
      verified: true,
      eventKeySchemeVersion,
      seeds,
      noLuckProjectionConfigSha256
    },
    baseline: {
      kind: 'observed_historical_action_not_optimal_label',
      actionKey: historical.actionKey,
      deterministicUtility: historicalResult.noLuck.utility,
      expectedLuckUtility: historicalResult.expectedLuckUtility,
      luckContribution: historicalResult.luckContribution,
      luckStandardDeviation: historicalResult.luckStandardDeviation
    },
    policyComparisons: policyResults,
    interpretation: {
      positiveUtilityDeltaMeans: 'policy action outperformed the captured historical action under the shared evaluator',
      deterministicDelta: 'difference under the declared no-luck projection',
      expectedLuckDelta: 'difference in mean utility over the paired event-keyed luck seeds',
      pairedLuckDelta: 'per-seed utility differences with shared event-keyed random streams',
      optimalityClaim: 'none; a selected/search-best move is bounded by the supplied legal actions, observation model, simulator, search horizon, node budget and evaluator'
    }
  };
}

module.exports = {
  FACTOR_KEYS,
  canonicalJson,
  sha256,
  evaluateStrategicDecisionBenchmark
};

