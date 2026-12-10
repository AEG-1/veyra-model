'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const BUNDLE_PATH = path.join(ROOT, 'dist', 'veyra-headless-runtime-r508.cjs');
const ROOT_GENERATOR_VERSION = 'r557.2';
const TRAINING_SPLIT = 'training';
const POPULATIONS = Object.freeze([
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
]);
const MODES = Object.freeze(['1v1', '5v5']);
const WPR_FEATURE_PROVIDER_ID = 'veyra-public-state-win-features';
const GAME_AI_VERSION = 'stage-d-game-ai-r376-rotation-with-legal-fallback-v1';
const ENGINE_FIRST_VERSION = 'stage-d-engine-first-legal-baseline-v1';
const ENGINE_LAST_VERSION = 'stage-d-engine-last-legal-baseline-v1';
const ACTION_FEATURE_SCHEMA = 'veyra.stage_d.actor_observable_action_features.v1';

function fail(message, code = 'STAGE_D_TRAINING_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function digest(value) {
  return crypto.createHash('sha256').update(stable(value), 'utf8').digest('hex');
}
function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}
function safeCode(error, fallback = 'STAGE_D_TRAINING_ERROR') {
  return typeof error?.code === 'string' && /^[A-Z0-9_]{1,100}$/.test(error.code)
    ? error.code : fallback;
}
function policyIdentity(policy) {
  return {
    id: policy.id,
    version: policy.version,
    configSha256: policy.configSha256
  };
}
function makeEnginePolicy({ id, version, choice }) {
  const config = Object.freeze({
    schema: 'veyra.stage_d.engine_baseline_policy.v1',
    id,
    version,
    choice,
    legalActionBoundary: 'select_only_from_current_engine_candidates'
  });
  return Object.freeze({
    id,
    version,
    configSha256: digest(config),
    selectAction(input) {
      const candidates = input?.candidates;
      if (!Array.isArray(candidates) || candidates.length === 0) {
        throw new TypeError('Engine baseline requires a nonempty current legal-action list');
      }
      const selected = choice === 'last' ? candidates[candidates.length - 1] : candidates[0];
      if (typeof selected?.handle !== 'string') {
        throw new TypeError('Engine baseline candidate is missing its structural handle');
      }
      return selected.handle;
    }
  });
}
function makeGameAiBaseline(GameAI, Learning, { id, seed }) {
  const base = GameAI.createGameAiBehaviorPolicy({
    id: id + '.r376',
    version: 'r376-user-rotation-sticky-target-v1',
    seed,
    defaultProfile: { rotationSlots: ['Slash', 'Power Slash'] },
    configuration: { tauntAwareTargetPreference: true }
  });
  const version = GAME_AI_VERSION;
  const config = {
    schema: 'veyra.stage_d.game_ai_baseline_wrapper.v1',
    id,
    version,
    rotationPolicy: policyIdentity(base),
    fallback: 'first_current_legal_candidate_when_neither_slash_rotation_slot_is_legal',
    candidateAuthority: 'current_R501_native_candidates_only'
  };
  return Object.freeze({
    id,
    version,
    configSha256: Learning.digest(config),
    selectAction(input) {
      const candidates = input?.candidates;
      if (!Array.isArray(candidates) || candidates.length === 0) {
        throw new TypeError('game-AI baseline requires a nonempty current legal-action list');
      }
      const hasRotationChoice = candidates.some(row =>
        row?.skill === 'Slash' || row?.skill === 'Power Slash');
      if (hasRotationChoice) return base.selectAction(input);
      // R376's explicit rotation model falls back only to Slash. This wrapper
      // supplies a deterministic first-legal fallback for synthetic domains
      // where the supported native subset contains no configured rotation slot.
      return candidates[0].handle;
    },
    snapshotState() { return base.snapshotState(); },
    restoreState(snapshot) { return base.restoreState(snapshot); },
    describe() { return { ...config, scope: 'synthetic simulator baseline, not server AI parity' }; }
  });
}
function makeCellPolicies(api, populationId, matchMode) {
  const slots = matchMode === '1v1' ? 1 : 5;
  const prefix = 'veyra.stage-d.' + populationId + '.' + matchMode;
  const engineA = makeEnginePolicy({
    id: prefix + '.engine-first',
    version: ENGINE_FIRST_VERSION,
    choice: 'first'
  });
  const engineB = makeEnginePolicy({
    id: prefix + '.engine-last',
    version: ENGINE_LAST_VERSION,
    choice: 'last'
  });
  const gameAiB = makeGameAiBaseline(api.core.gameAiBehaviorPolicyR376,
    api.core.engineSelfPlayLearning, { id: prefix + '.defense-ai', seed: 3760101 });
  if (populationId === 'engine_vs_defense_ai') {
    return { policyA: engineA, policyB: gameAiB, teammatePolicy: null };
  }
  if (populationId === 'engine_plus_game_ai_teammates_vs_defense_ai') {
    const teammatePolicy = makeGameAiBaseline(api.core.gameAiBehaviorPolicyR376,
      api.core.engineSelfPlayLearning, { id: prefix + '.game-ai-teammates', seed: 3760102 });
    const policyA = api.core.engineHybridPolicyR377.createEnginePlusGameManagedSidePolicy({
      id: prefix + '.engine-plus-game-ai-teammates',
      version: 'r377-engine-plus-game-managed-side-v1',
      engineActorRef: 'self:1',
      rosterSize: slots,
      enginePolicy: engineA,
      gameManagedPolicy: teammatePolicy
    });
    return { policyA, policyB: gameAiB, teammatePolicy };
  }
  return { policyA: engineA, policyB: engineB, teammatePolicy: null };
}
function makePopulationContract(api, populationId, matchMode, policies) {
  const slots = matchMode === '1v1' ? 1 : 5;
  let controllerCounts;
  if (populationId === 'engine_vs_defense_ai') {
    controllerCounts = {
      ally: { engine: slots, gameAi: 0, player: 0 },
      enemy: { engine: 0, gameAi: slots, player: 0 }
    };
  } else if (populationId === 'engine_plus_game_ai_teammates_vs_defense_ai') {
    controllerCounts = {
      ally: { engine: 1, gameAi: slots - 1, player: 0 },
      enemy: { engine: 0, gameAi: slots, player: 0 }
    };
  } else {
    controllerCounts = {
      ally: { engine: slots, gameAi: 0, player: 0 },
      enemy: { engine: slots, gameAi: 0, player: 0 }
    };
  }
  const contract = {
    schema: 'veyra.wpr.population_domain.r419.v1',
    populationId,
    matchMode,
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId: policies.policyA.id,
    policyVersion: policies.policyA.version,
    policyConfigSha256: policies.policyA.configSha256,
    simulatorVersion: api.core.strategicCounterfactualRunnerResearch173.SIMULATION_VERSION,
    opponentPolicyId: policies.policyB.id,
    opponentPolicyVersion: policies.policyB.version,
    opponentPolicyConfigSha256: policies.policyB.configSha256,
    ...(policies.teammatePolicy ? {
      teammatePolicyId: policies.teammatePolicy.id,
      teammatePolicyVersion: policies.teammatePolicy.version,
      teammatePolicyConfigSha256: policies.teammatePolicy.configSha256
    } : {}),
    controllerCounts,
    startingAliveCounts: { ally: slots, enemy: slots }
  };
  return { contract, sha256: api.core.engineSelfPlayLearning.digest(contract) };
}
function createFeatureSchema(skillNames) {
  const names = [
    'self_alive_true_count', 'self_alive_false_count', 'self_alive_unknown_count',
    'opponent_alive_true_count', 'opponent_alive_false_count', 'opponent_alive_unknown_count',
    'self_hp_fraction_mean', 'self_hp_fraction_known_count',
    'opponent_hp_fraction_mean', 'opponent_hp_fraction_known_count',
    'actor_hp_known', 'actor_hp_fraction',
    'actor_shield_known', 'actor_shield',
    'actor_tokens_known', 'actor_tokens',
    'actor_resource_known', 'actor_resource_fraction',
    'candidate_cost_known', 'candidate_cost',
    'candidate_resource_cost_known', 'candidate_resource_cost',
    'candidate_target_count',
    'candidate_target_is_self', 'candidate_target_is_opponent',
    'candidate_kind_attack', 'candidate_kind_heal',
    'candidate_kind_revive', 'candidate_kind_support', 'candidate_kind_other',
    'mode_1v1', 'mode_5v5'
  ];
  for (const skill of skillNames) names.push('skill_' + skill.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  return Object.freeze(names);
}
function numeric(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
function buildActionFeatures(observation, candidate, mode, featureNames, skillNames) {
  if (!observation || !Array.isArray(observation.units) || !candidate) {
    throw new TypeError('actor-observable state and candidate are required');
  }
  const values = Object.fromEntries(featureNames.map(name => [name, 0]));
  const sideStats = {
    self: { aliveKnown: 0, aliveUnknown: 0, hpFractions: [] },
    opponent: { aliveKnown: 0, aliveUnknown: 0, hpFractions: [] }
  };
  for (const unit of observation.units) {
    if (!['self', 'opponent'].includes(unit.side)) continue;
    const alive = unit.public?.alive;
    if (typeof alive === 'boolean') {
      sideStats[unit.side].aliveKnown += 1;
      if (alive) values[unit.side + '_alive_true_count'] += 1;
      else values[unit.side + '_alive_false_count'] += 1;
    } else {
      sideStats[unit.side].aliveUnknown += 1;
    }
    const hp = numeric(unit.public?.hp);
    const maxHp = numeric(unit.public?.maxHP);
    if (hp !== null && maxHp !== null && maxHp > 0) {
      sideStats[unit.side].hpFractions.push(Math.max(0, Math.min(1, hp / maxHp)));
    }
  }
  values.self_alive_unknown_count = sideStats.self.aliveUnknown;
  values.opponent_alive_unknown_count = sideStats.opponent.aliveUnknown;
  values.self_hp_fraction_known_count = sideStats.self.hpFractions.length;
  values.opponent_hp_fraction_known_count = sideStats.opponent.hpFractions.length;
  values.self_hp_fraction_mean = sideStats.self.hpFractions.length
    ? sideStats.self.hpFractions.reduce((sum, row) => sum + row, 0) / sideStats.self.hpFractions.length : 0;
  values.opponent_hp_fraction_mean = sideStats.opponent.hpFractions.length
    ? sideStats.opponent.hpFractions.reduce((sum, row) => sum + row, 0) / sideStats.opponent.hpFractions.length : 0;
  const actorRef = observation.perspective?.actorRef;
  const actor = observation.units.find(unit => unit.ref === actorRef);
  if (actor && actor.side === 'self') {
    const hp = numeric(actor.public?.hp);
    const maxHp = numeric(actor.public?.maxHP);
    const shield = numeric(actor.public?.shield);
    const tokens = numeric(actor.public?.tokens);
    const resource = numeric(actor.public?.resource ?? actor.public?.advancedResource);
    const resourceMax = numeric(actor.public?.resourceMax ?? actor.public?.advancedResourceMax);
    if (hp !== null && maxHp !== null && maxHp > 0) {
      values.actor_hp_known = 1;
      values.actor_hp_fraction = Math.max(0, Math.min(1, hp / maxHp));
    }
    if (shield !== null) {
      values.actor_shield_known = 1;
      values.actor_shield = shield;
    }
    if (tokens !== null) {
      values.actor_tokens_known = 1;
      values.actor_tokens = tokens;
    }
    if (resource !== null && resourceMax !== null && resourceMax > 0) {
      values.actor_resource_known = 1;
      values.actor_resource_fraction = Math.max(0, Math.min(1, resource / resourceMax));
    }
  }
  const tokenCost = numeric(candidate.tokenCost ?? candidate.cost);
  const resourceCost = numeric(candidate.resourceCost);
  if (tokenCost !== null) {
    values.candidate_cost_known = 1;
    values.candidate_cost = tokenCost;
  }
  if (resourceCost !== null) {
    values.candidate_resource_cost_known = 1;
    values.candidate_resource_cost = resourceCost;
  }
  const targets = [];
  if (typeof candidate.target === 'string') targets.push(candidate.target);
  if (Array.isArray(candidate.targets)) targets.push(...candidate.targets.filter(value => typeof value === 'string'));
  values.candidate_target_count = numeric(candidate.targetCount) ?? targets.length;
  values.candidate_target_is_self = targets.some(ref => ref.startsWith('self:')) ? 1 : 0;
  values.candidate_target_is_opponent = targets.some(ref => ref.startsWith('opponent:')) ? 1 : 0;
  const kind = String(candidate.kind ?? '').toLowerCase();
  values.candidate_kind_attack = ['attack', 'atk', 'skill'].includes(kind) ? 1 : 0;
  values.candidate_kind_heal = kind === 'heal' ? 1 : 0;
  values.candidate_kind_revive = kind === 'revive' ? 1 : 0;
  values.candidate_kind_support = kind === 'support' ? 1 : 0;
  values.candidate_kind_other = values.candidate_kind_attack + values.candidate_kind_heal
      + values.candidate_kind_revive + values.candidate_kind_support === 0 ? 1 : 0;
  values.mode_1v1 = mode === '1v1' ? 1 : 0;
  values.mode_5v5 = mode === '5v5' ? 1 : 0;
  const chosenSkill = String(candidate.skill ?? '');
  if (skillNames.includes(chosenSkill)) {
    const key = 'skill_' + chosenSkill.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    values[key] = 1;
  }
  return values;
}
function errorReceipt(error) {
  return { code: safeCode(error), disposition: 'not_run' };
}
function buildLoadoutManifests(api, provider, scenario) {
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  const factory = provider.actorLoadoutManifestFactory;
  return scenario.initialState.map(unit => {
    const skillNames = skillBook.kits?.[unit.class];
    if (!Array.isArray(skillNames) || skillNames.length === 0) {
      fail('R557 roster class has no canonical reference kit', 'STAGE_D_LOADOUT_KIT_MISSING');
    }
    return factory({
      actorId: String(unit.id),
      className: String(unit.class),
      side: String(unit.side),
      mode: scenario.matchMode,
      scenarioId: scenario.scenarioId,
      initialStateCluster: scenario.initialStateCluster,
      seed: scenario.randomSeed,
      skillNames: skillNames.slice(),
      assumption: 'Tier 1 synthetic simulator loadout assumption from the canonical class reference kit; not an authenticated current-player inventory or equipped skill set.'
    });
  });
}
function createCellLegalProvider(api, provider, mode, manifestsByScenarioId) {
  return (roster, actorId, context = {}) => {
    const scenarioId = String(context.scenarioId ?? '');
    const baseId = scenarioId.replace(/:branch-\d+$/, '');
    const manifests = manifestsByScenarioId.get(scenarioId) || manifestsByScenarioId.get(baseId);
    if (!manifests) {
      const error = new Error('no R510 actor-loadout manifest set is bound to this R557 training scenario');
      error.code = 'STAGE_D_LOADOUT_SCENARIO_BINDING_MISSING';
      throw error;
    }
    return provider(roster, actorId, {
      ...context,
      mode,
      gameMode: mode,
      offlineActorLoadoutManifests: manifests
    });
  };
}
function prepareTrainingRunInputs(api = require(BUNDLE_PATH)) {
  const RootSource = api.core?.engineSimulatorRootSourceR557;
  const Learning = api.core?.engineSelfPlayLearning;
  const SelfPlay = api.core?.engineSelfPlayRunnerResearch273;
  const GameAI = api.core?.gameAiBehaviorPolicyR376;
  const Hybrid = api.core?.engineHybridPolicyR377;
  const Counterfactual = api.core?.strategicCounterfactualRunnerResearch173;
  if (!RootSource || !Learning || !SelfPlay || !GameAI || !Hybrid || !Counterfactual) {
    fail('Headless bundle does not expose the maintained Stage D R557/R273/R369/R376/R377 modules',
      'STAGE_D_TRAINING_API_MISSING');
  }
  const seedManifest = RootSource.getSeedManifest(ROOT_GENERATOR_VERSION);
  const trainingSeeds = seedManifest.seeds.filter(row => row.splitPartition === TRAINING_SPLIT);
  if (trainingSeeds.length !== 12) {
    fail('Pinned R557 v2 manifest must declare exactly 12 training roots', 'STAGE_D_TRAINING_SEED_COUNT_INVALID');
  }
  const contracts = [];
  const policyByCell = new Map();
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const key = populationId + '::' + matchMode;
      const policies = makeCellPolicies(api, populationId, matchMode);
      const descriptor = makePopulationContract(api, populationId, matchMode, policies);
      contracts.push(descriptor);
      policyByCell.set(key, policies);
    }
  }
  const bundle = RootSource.buildRootClusterManifest({
    populationContracts: contracts,
    rootGeneratorVersion: ROOT_GENERATOR_VERSION,
    splitPartition: TRAINING_SPLIT
  });
  const rootsPerSplit = bundle.rootClusterManifest.splitManifest;
  if (bundle.summary.sourceRootCount !== 12
      || bundle.summary.rootsPerSplit.training !== 12
      || bundle.summary.rootsPerSplit.modelSelection !== 0
      || bundle.summary.rootsPerSplit.calibration !== 0
      || bundle.summary.rootsPerSplit.finalTest !== 0
      || rootsPerSplit.trainingClusters.length !== 12
      || rootsPerSplit.modelSelectionClusters.length !== 0
      || rootsPerSplit.calibrationClusters.length !== 0
      || rootsPerSplit.finalTestClusters.length !== 0) {
    fail('Training-only R557 manifest unexpectedly materialized a later split root',
      'STAGE_D_LATER_SPLIT_ROOT_PRESENT');
  }
  const preparedCells = [];
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const key = populationId + '::' + matchMode;
      const scenarios = bundle.cellScenarios[key];
      if (!Array.isArray(scenarios) || scenarios.length !== 12
          || scenarios.some(scenario => scenario.splitPartition !== TRAINING_SPLIT
            || scenario.rootClusterManifestSha256 !== bundle.rootClusterManifest.sha256)) {
        fail('R557 cell scenario list is not exactly training-only and bound to the training manifest',
          'STAGE_D_TRAINING_CELL_ROOT_MISMATCH');
      }
      const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501({
        unresolvedAvailabilityPolicy: 'exclude_skill'
      });
      const manifestsByScenarioId = new Map();
      const rootDecisionReceipts = [];
      const actionOracleScenarios = [];
      for (const scenario of scenarios) {
        const manifests = buildLoadoutManifests(api, offlineProvider, scenario);
        manifestsByScenarioId.set(scenario.scenarioId, manifests);
        const sideOrder = scenario.initialState.find(unit =>
          String(unit.id) === String(scenario.initialActorId)).side === 'ally'
          ? ['ally', 'enemy'] : ['enemy', 'ally'];
        const rootInitiativeOrder = api.core.turnScheduler.buildInterleavedTurnOrder(
          scenario.initialState,
          { sideOrder, positionField: 'position' }
        );
        const initialCycleEligibleActorIds = rootInitiativeOrder.filter(actorId => {
          const unit = scenario.initialState.find(row => String(row.id) === String(actorId));
          return unit?.alive === true && Number(unit.hp) > 0;
        }).map(String);
        const legalActionsProvider = createCellLegalProvider(api, offlineProvider, matchMode, manifestsByScenarioId);
        const rootReceipt = offlineProvider.decisionRootReceiptFactory({
          legalActionsProvider,
          roster: scenario.initialState,
          mode: matchMode,
          sideOrder,
          actorId: scenario.initialActorId,
          phase: 'root_before_action',
          scenarioId: scenario.scenarioId,
          initialStateCluster: scenario.initialStateCluster,
          seed: scenario.randomSeed,
          offlineActorLoadoutManifests: manifests,
          initialCycleEligibleActorIds
        });
        rootDecisionReceipts.push({
          scenarioId: scenario.scenarioId,
          seed: scenario.randomSeed,
          initialStateCluster: scenario.initialStateCluster,
          receipt: rootReceipt
        });
        const branches = RootSource.createDeterministicNoLuckBranchesR557(scenario, 2);
        for (const branchScenario of branches) {
          manifestsByScenarioId.set(branchScenario.scenarioId, manifests);
          actionOracleScenarios.push(branchScenario);
        }
      }
      const legalActionsProvider = createCellLegalProvider(api, offlineProvider, matchMode, manifestsByScenarioId);
      preparedCells.push({
        key,
        populationId,
        matchMode,
        contract: contracts.find(row => row.contract.populationId === populationId
          && row.contract.matchMode === matchMode),
        policies: policyByCell.get(key),
        offlineProvider,
        legalActionsProvider,
        scenarios,
        actionOracleScenarios,
        rootDecisionReceipts
      });
    }
  }
  return {
    seedManifestSha256: bundle.seedManifestSha256,
    rootClusterManifest: bundle.rootClusterManifest,
    sourceRootRegistry: bundle.sourceRootRegistry,
    sourceRootReceiptRegistrySha256: bundle.sourceRootReceiptRegistrySha256,
    populationRootReceiptRegistrySha256: bundle.populationRootReceiptRegistrySha256,
    trainingSeeds: trainingSeeds.map(row => ({ seedId: row.seedId, seed: row.seed })),
    preparedCells
  };
}
function runPreparedCell(api, cell, options) {
  const Learning = api.core.engineSelfPlayLearning;
  const SelfPlay = api.core.engineSelfPlayRunnerResearch273;
  const featureProvider = SelfPlay.resolveRegisteredRolloutFeatureProvider(WPR_FEATURE_PROVIDER_ID);
  if (!featureProvider) fail('Registered WPR public-state feature provider is unavailable', 'STAGE_D_WPR_FEATURE_PROVIDER_MISSING');
  const featureIdentity = {
    id: featureProvider.id,
    version: featureProvider.version,
    configSha256: featureProvider.configSha256,
    sourceSha256: featureProvider.sourceSha256
  };
  const tournament = SelfPlay.runSelfPlayTournament({
    scenarios: cell.scenarios,
    policies: { A: cell.policies.policyA, B: cell.policies.policyB },
    legalActionsProvider: cell.legalActionsProvider,
    legalActionProviderId: cell.offlineProvider.providerId,
    legalActionProviderConfigHash: cell.offlineProvider.providerConfigSha256,
    rolloutFeatureProvider: featureProvider.provider,
    rolloutFeatureProviderIdentity: featureIdentity,
    maxPlies: options.maxPlies,
    maxPairs: 12
  });
  const wpr = {};
  for (const [policyKey, rows] of Object.entries(tournament.rolloutsByPolicy || {})) {
    const first = rows[0];
    try {
      const model = Learning.trainWpr({
        rollouts: rows,
        featureNames: featureProvider.featureNames,
        policyVersion: first.policyVersion,
        policyId: first.policyId,
        policyConfigSha256: first.policyConfigSha256
      });
      wpr[policyKey] = {
        disposition: 'trained_development_only_uncalibrated',
        metricsScope: 'training_partition_in_sample_diagnostic_only',
        model,
        metrics: Learning.evaluateWpr({ model, rollouts: rows }),
        denominators: {
          rolloutCount: rows.length,
          decisiveRolloutCount: rows.filter(row => row.outcome !== 'draw').length,
          drawRolloutCount: rows.filter(row => row.outcome === 'draw').length,
          trainingRootCount: new Set(rows.map(row => row.initialStateCluster)).size,
          outcomeCounts: rows.reduce((counts, row) => {
            if (row.outcome === 'ally') counts.policySideWins += 1;
            else if (row.outcome === 'enemy') counts.opponentSideWins += 1;
            else if (row.outcome === 'draw') counts.draws += 1;
            return counts;
          }, { policySideWins: 0, opponentSideWins: 0, draws: 0 })
        },
        rollouts
      };
    } catch (error) {
      wpr[policyKey] = {
        disposition: 'NOT_QUALIFIED',
        blocker: errorReceipt(error),
        rolloutCount: rows.length,
        decisiveCount: rows.filter(row => row.outcome !== 'draw').length,
        rootClusterCount: new Set(rows.map(row => row.initialStateCluster)).size
      };
    }
  }
  const actionOracleEligibleScenarios = cell.actionOracleScenarios.filter(branchScenario => {
    const rootActor = branchScenario.initialState.find(unit =>
      String(unit.id) === String(branchScenario.initialActorId));
    return rootActor?.side === 'ally';
  });
  const actionOracle = { disposition: 'NOT_RUN', eligibleRootCount: 0, rowCount: 0 };
  let actionRows = [];
  let actionModel = null;
  const featureNames = options.actionFeatureNames;
  const rootCount = new Set(actionOracleEligibleScenarios.map(scenario => scenario.initialStateCluster)).size;
  actionOracle.eligibleRootCount = rootCount;
  if (rootCount >= 5) {
    try {
      const generated = SelfPlay.generateActionValueRows({
        scenarios: actionOracleEligibleScenarios,
        legalActionsProvider: cell.legalActionsProvider,
        legalActionProviderId: cell.offlineProvider.providerId,
        legalActionProviderConfigHash: cell.offlineProvider.providerConfigSha256,
        opponentPolicy: input => cell.policies.policyB.selectAction(input),
        opponentPolicyId: cell.policies.policyB.id,
        opponentPolicyVersion: cell.policies.policyB.version,
        opponentPolicyConfigHash: cell.policies.policyB.configSha256,
        continuationPolicy: 'actor_observable_policy',
        actorObservablePolicy: input => cell.policies.policyA.selectAction(input),
        actorObservablePolicyId: cell.policies.policyA.id,
        actorObservablePolicyVersion: cell.policies.policyA.version,
        actorObservablePolicyConfigHash: cell.policies.policyA.configSha256,
        actionFeatureProvider: (observation, candidate) =>
          buildActionFeatures(observation, candidate, cell.matchMode, featureNames, options.skillNames),
        perspectiveSide: 'ally',
        maxPlies: Math.min(options.maxPlies, 120),
        searchPlies: 4,
        nodeBudget: 1500,
        maxCandidates: 128
      });
      actionRows = generated.rows;
      actionOracle.rowCount = generated.rows.length;
      actionOracle.blockedRootCount = generated.blocked.length;
      actionOracle.disposition = generated.blocked.length === 0 && generated.rows.length > 0
        ? 'generated_known_subset_diagnostic_rows' : 'generated_with_blocked_roots';
      actionOracle.generation = {
        metadata: generated.metadata,
        blocked: generated.blocked,
        terminalUtilityRunAudit: generated.terminalUtilityRunAudit
      };
      if (generated.rows.length > 0) {
        try {
          actionModel = Learning.trainActionValueModel({
            rows: generated.rows,
            featureNames,
            policyVersion: cell.policies.policyA.version,
            continuationPolicyId: cell.policies.policyA.id,
            continuationPolicyConfigSha256: cell.policies.policyA.configSha256,
            candidateSetMode: 'known_subset_diagnostic'
          });
          actionOracle.modelDisposition = 'trained_known_subset_diagnostic_only';
          actionOracle.candidateSetQualificationEligible = actionModel.candidateSetQualificationEligible;
        } catch (error) {
          actionOracle.modelDisposition = 'NOT_QUALIFIED';
          actionOracle.modelBlocker = errorReceipt(error);
        }
      } else {
        actionOracle.modelDisposition = 'NOT_RUN';
      }
    } catch (error) {
      actionOracle.disposition = 'NOT_RUN';
      actionOracle.blocker = errorReceipt(error);
    }
  } else {
    actionOracle.blocker = { code: 'ACTION_VALUE_REQUIRES_FIVE_INDEPENDENT_TRAINING_ROOTS', disposition: 'not_run' };
  }
  const pairResults = tournament.pairs.map(row => ({
    pair: row.pair,
    results: row.results,
    games: row.games
  }));
  return {
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContract: cell.contract,
    legalActionProvider: {
      id: cell.offlineProvider.providerId,
      configSha256: cell.offlineProvider.providerConfigSha256,
      evidenceScope: cell.offlineProvider.inventoryEvidenceScope,
      actorLoadoutAuthenticated: false,
      tier0Eligible: false
    },
    policyIdentities: {
      policyA: policyIdentity(cell.policies.policyA),
      policyB: policyIdentity(cell.policies.policyB),
      teammatePolicy: cell.policies.teammatePolicy ? policyIdentity(cell.policies.teammatePolicy) : null
    },
    sourceRootCount: cell.scenarios.length,
    rootDecisionReceipts: cell.rootDecisionReceipts,
    tournament: {
      metadata: tournament.metadata,
      scheduledPairCount: cell.scenarios.length,
      completedPairCount: pairResults.length,
      blockedPairCount: tournament.blockedMatches.length,
      pairResults,
      blockedMatches: tournament.blockedMatches,
      terminalOutcomeCounts: pairResults.reduce((counts, row) => {
        for (const result of row.results || []) {
          if (result.winner === 'A') counts.policyAWins += 1;
          else if (result.winner === 'B') counts.policyBWins += 1;
          else if (result.winner === 'draw') counts.draws += 1;
          else counts.unclassified += 1;
        }
        return counts;
      }, { policyAWins: 0, policyBWins: 0, draws: 0, unclassified: 0 }),
      elo: tournament.elo
    },
    wpr,
    actionOracle: {
      ...actionOracle,
      model: actionModel,
      rows: actionRows
    }
  };
}
function parseArgs(argv) {
  const options = { output: null, maxPlies: 160 };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--output') {
      options.output = argv[++index];
      if (!options.output) fail('--output requires a path', 'STAGE_D_ARGUMENT_INVALID');
    } else if (arg === '--max-plies') {
      const value = Number(argv[++index]);
      if (!Number.isSafeInteger(value) || value < 10 || value > 1000) {
        fail('--max-plies must be an integer from 10 through 1000', 'STAGE_D_ARGUMENT_INVALID');
      }
      options.maxPlies = value;
    } else {
      fail('unsupported command-line option: ' + arg, 'STAGE_D_ARGUMENT_INVALID');
    }
  }
  return options;
}
function runTrainingRun(api = require(BUNDLE_PATH), rawOptions = {}) {
  const options = {
    maxPlies: Number.isSafeInteger(rawOptions.maxPlies) ? rawOptions.maxPlies : 160,
    actionFeatureNames: null,
    skillNames: null
  };
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  const skillNames = Object.keys(skillBook.skills || {}).sort();
  const featureNames = createFeatureSchema(skillNames);
  if (new Set(featureNames).size !== featureNames.length) {
    fail('Actor-observable action feature names must be unique after canonical skill slugging', 'STAGE_D_FEATURE_NAME_COLLISION');
  }
  options.actionFeatureNames = featureNames;
  options.skillNames = skillNames;
  const prepared = prepareTrainingRunInputs(api);
  const cells = prepared.preparedCells.map(cell => runPreparedCell(api, cell, options));
  const receiptCore = {
    schema: 'veyra.plan07.stage_d.training_run.r557_v2.v1',
    createdAt: new Date().toISOString(),
    runnerSourceSha256: crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),
    sourceCommit: process.env.GITHUB_SHA || null,
    runScope: 'r557_v2_training_partition_only',
    evidenceClassification: 'engine_simulator_self_play_development',
    qualificationEligible: false,
    finalTestAccessed: false,
    calibrationAccessed: false,
    modelSelectionAccessed: false,
    actionSubmissionEnabled: false,
    productionActivationEnabled: false,
    source: {
      seedManifestSha256: prepared.seedManifestSha256,
      rootClusterManifest: prepared.rootClusterManifest,
      sourceRootRegistrySha256: prepared.sourceRootReceiptRegistrySha256,
      populationRootReceiptRegistrySha256: prepared.populationRootReceiptRegistrySha256,
      rootCount: prepared.trainingSeeds.length,
      trainingSeeds: prepared.trainingSeeds,
      simulatorVersion: api.core.strategicCounterfactualRunnerResearch173.SIMULATION_VERSION,
      rootGeneratorVersion: ROOT_GENERATOR_VERSION
    },
    providers: {
      legalActionProvider: {
        ids: [...new Set(cells.map(cell => cell.legalActionProvider.id))].sort(),
        configSha256s: [...new Set(cells.map(cell => cell.legalActionProvider.configSha256))].sort(),
        evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
        actorLoadoutAuthenticated: false,
        tier0Eligible: false
      },
      rolloutFeatureProvider: WPR_FEATURE_PROVIDER_ID,
      actionFeatureProvider: {
        schema: ACTION_FEATURE_SCHEMA,
        featureNames,
        featureNamesSha256: LearningDigest(api, featureNames),
        sourceSha256: crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),
        informationBoundary: 'actor-observable public roster + current legal candidate; no IDs or private opponent inventory'
      }
    },
    cells
  };
  const receipt = { ...receiptCore, receiptSha256: digest(receiptCore) };
  if (rawOptions.output) {
    const output = path.resolve(ROOT, rawOptions.output);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 });
  }
  return receipt;
}
function LearningDigest(api, value) {
  return api.core.engineSelfPlayLearning.digest(value);
}
function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const receipt = runTrainingRun(require(BUNDLE_PATH), options);
  const counts = {
    cells: receipt.cells.length,
    trainingRoots: receipt.source.rootCount,
    selfPlayPairs: receipt.cells.reduce((sum, cell) => sum + cell.tournament.pairResults.length, 0),
    blockedPairs: receipt.cells.reduce((sum, cell) => sum + cell.tournament.blockedMatches.length, 0),
    trainedWprModels: receipt.cells.reduce((sum, cell) =>
      sum + Object.values(cell.wpr).filter(row => row.disposition === 'trained_development_only_uncalibrated').length, 0),
    trainedActionModels: receipt.cells.filter(cell => cell.actionOracle.modelDisposition === 'trained_known_subset_diagnostic_only').length
  };
  process.stdout.write(JSON.stringify({
    schema: receipt.schema,
    receiptSha256: receipt.receiptSha256,
    counts,
    output: parseArgs(argv).output || 'stdout_only'
  }, null, 2) + '\n');
  return 0;
}
if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(JSON.stringify({
      code: safeCode(error),
      message: String(error?.message || error).slice(0, 500)
    }) + '\n');
    process.exitCode = 1;
  }
}
module.exports = Object.freeze({
  ACTION_FEATURE_SCHEMA,
  createFeatureSchema,
  buildActionFeatures,
  prepareTrainingRunInputs,
  runTrainingRun,
  parseArgs
});
