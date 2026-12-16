'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(process.env.VEYRA_CALIBRATION_SOURCE_ROOT || path.resolve(__dirname, '..'));
const ROOT_GENERATOR_VERSION = 'r557.3';
const PROVIDER_ID = 'veyra-public-state-win-features';
const POPULATIONS = Object.freeze([
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
]);
const MODES = Object.freeze(['1v1', '5v5']);
const PLAN_SCHEMA = 'veyra.plan07.stage_d.calibration_plan.r495.v1';
const ATTEMPT_SCHEMA = 'veyra.plan07.stage_d.calibration_attempt.r495.v1';
const RECEIPT_SCHEMA = 'veyra.plan07.stage_d.calibration_receipt.r495.v1';
const CALIBRATION_ONCE_TAG = 'veyra-plan07-r557-v3-model-calibration-r495-once';
const MIN_DECISIVE_ROLLOUTS = 20;
const MIN_DECISIVE_CLUSTERS = 5;
const BOOTSTRAP_REPLICATES = 200;

function fail(message, code = 'R495_MODEL_CALIBRATION_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a nonempty string', 'R495_IDENTITY_INVALID');
  return value.trim();
}
function requireSha(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail(label + ' must be a SHA-256 digest', 'R495_IDENTITY_INVALID');
  }
  return value.toLowerCase();
}
function same(left, right, Stack) {
  return Stack.Learning.digest(left) === Stack.Learning.digest(right);
}
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
function readJson(filePath, label) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) fail(label + ' artifact does not exist: ' + resolved, 'R495_INPUT_MISSING');
  try {
    return JSON.parse(fs.readFileSync(resolved, 'utf8'));
  } catch (_error) {
    fail(label + ' artifact is not valid JSON', 'R495_INPUT_INVALID');
  }
}
function writeJsonExclusive(filePath, value, code) {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  let descriptor;
  try {
    descriptor = fs.openSync(resolved, 'wx', 0o600);
    fs.writeFileSync(descriptor, JSON.stringify(value, null, 2) + '\n', 'utf8');
    fs.fsyncSync(descriptor);
  } catch (error) {
    if (error && error.code === 'EEXIST') {
      fail('refusing to overwrite an immutable Stage D calibration artifact: ' + resolved,
        code || 'R495_ALREADY_EXISTS');
    }
    throw error;
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
  return resolved;
}
function loadModules() {
  global.nativeRequire = require;
  global.__nativeRequire = require;
  global.__require = moduleId => require(path.resolve(ROOT, moduleId));
  const Learning = require(path.join(ROOT, 'training/pipeline/engine_selfplay_learning.js'));
  const R419 = require(path.join(ROOT, 'training/wpr/engine_selfplay_wpr_population.js'));
  const RootSource = require(path.join(ROOT, 'training/pipeline/engine_simulator_root_source.js'));
  const SelfPlay = require(path.join(ROOT, 'training/pipeline/engine_selfplay_runner.js'));
  const Counterfactual = require(path.join(ROOT, 'src/strategy/strategic_counterfactual_runner.js'));
  const GameAI = require(path.join(ROOT, 'training/opponents/game_ai_behavior_policy_r376.js'));
  const Hybrid = require(path.join(ROOT, 'training/opponents/engine_hybrid_policy_r377.js'));
  const TurnScheduler = require(path.join(ROOT, 'src/core/turn_scheduler.js'));
  const R550 = require(path.join(ROOT, 'scripts/candidate_coverage_bridge.js'));
  const Pipeline = require(path.join(ROOT, 'training/pipeline/engine_learning_pipeline.js'));
  const Selector = require(path.join(ROOT, 'scripts/run_stage_d_model_selection.js'));
  return Object.freeze({
    Learning, R419, RootSource, SelfPlay, Counterfactual, GameAI,
    Hybrid, TurnScheduler, R550, Pipeline, Selector
  });
}
function verifyArtifactDigest(artifact, digestKey, label, Stack) {
  if (!isRecord(artifact)) fail(label + ' must be an object', 'R495_ARTIFACT_INVALID');
  const core = Object.assign({}, artifact);
  delete core[digestKey];
  if (requireSha(artifact[digestKey], label + '.' + digestKey) !== Stack.Learning.digest(core)) {
    fail(label + ' digest does not reproduce its immutable artifact', 'R495_ARTIFACT_DIGEST_MISMATCH');
  }
  return true;
}
function policyIdentity(policy) {
  return {
    id: policy.id,
    version: policy.version,
    configSha256: policy.configSha256
  };
}
function makeEnginePolicy(Learning, { id, version, choice }) {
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
    configSha256: Learning.digest(config),
    selectAction(input) {
      const candidates = input && input.candidates;
      if (!Array.isArray(candidates) || candidates.length === 0) {
        throw new TypeError('Engine baseline requires a nonempty current legal-action list');
      }
      const selected = choice === 'last' ? candidates[candidates.length - 1] : candidates[0];
      if (!selected || typeof selected.handle !== 'string') {
        throw new TypeError('Engine baseline candidate is missing its structural handle');
      }
      return selected.handle;
    }
  });
}
function makeGameAiBaseline(Stack, { id, seed }) {
  const base = Stack.GameAI.createGameAiBehaviorPolicy({
    id: id + '.r376',
    version: 'r376-user-rotation-sticky-target-v1',
    seed,
    defaultProfile: { rotationSlots: ['Slash', 'Power Slash'] },
    configuration: { tauntAwareTargetPreference: true }
  });
  const version = 'stage-d-game-ai-r376-rotation-with-legal-fallback-v1';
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
    configSha256: Stack.Learning.digest(config),
    selectAction(input) {
      const candidates = input && input.candidates;
      if (!Array.isArray(candidates) || candidates.length === 0) {
        throw new TypeError('game-AI baseline requires a nonempty current legal-action list');
      }
      const hasRotationChoice = candidates.some(row =>
        row && (row.skill === 'Slash' || row.skill === 'Power Slash'));
      if (hasRotationChoice) return base.selectAction(input);
      return candidates[0].handle;
    },
    snapshotState() { return base.snapshotState(); },
    restoreState(snapshot) { return base.restoreState(snapshot); },
    describe() { return Object.assign({}, config, { scope: 'synthetic simulator baseline, not server AI parity' }); }
  });
}
function makeCellPolicies(Stack, populationId, matchMode) {
  const slots = matchMode === '1v1' ? 1 : 5;
  const prefix = 'veyra.stage-d.' + populationId + '.' + matchMode;
  const engineA = makeEnginePolicy(Stack.Learning, {
    id: prefix + '.engine-first',
    version: 'stage-d-engine-first-legal-baseline-v1',
    choice: 'first'
  });
  const engineB = makeEnginePolicy(Stack.Learning, {
    id: prefix + '.engine-last',
    version: 'stage-d-engine-last-legal-baseline-v1',
    choice: 'last'
  });
  const gameAiB = makeGameAiBaseline(Stack, { id: prefix + '.defense-ai', seed: 3760101 });
  if (populationId === 'engine_vs_defense_ai') {
    return { policyA: engineA, policyB: gameAiB, teammatePolicy: null };
  }
  if (populationId === 'engine_plus_game_ai_teammates_vs_defense_ai') {
    const teammatePolicy = makeGameAiBaseline(Stack, {
      id: prefix + '.game-ai-teammates',
      seed: 3760102
    });
    const policyA = Stack.Hybrid.createEnginePlusGameManagedSidePolicy({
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
function makePopulationContract(Stack, populationId, matchMode, policies) {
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
  return Stack.R419.validatePopulationDomain({
    schema: 'veyra.wpr.population_domain.r419.v1',
    populationId,
    matchMode,
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId: policies.policyA.id,
    policyVersion: policies.policyA.version,
    policyConfigSha256: policies.policyA.configSha256,
    simulatorVersion: Stack.Counterfactual.SIMULATION_VERSION,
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
  });
}
function providerIdentityFromLock(lock) {
  const row = lock.providers && lock.providers.rolloutFeatures;
  if (!isRecord(row)) fail('training preregistration has no rollout-feature provider identity',
    'R495_PROVIDER_IDENTITY_MISSING');
  return {
    schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
    id: requireText(row.id, 'providers.rolloutFeatures.id'),
    version: requireText(row.version, 'providers.rolloutFeatures.version'),
    configSha256: requireSha(row.configSha256, 'providers.rolloutFeatures.configSha256'),
    sourceSha256: requireSha(row.sourceSha256, 'providers.rolloutFeatures.sourceSha256')
  };
}
function makeDiagnosticLoadoutManifests(api, offlineProvider, scenario) {
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  if (!offlineProvider || typeof offlineProvider.actorLoadoutManifestFactory !== 'function') {
    fail('R501 offline provider does not expose its actor loadout manifest factory',
      'R495_PROVIDER_INVALID');
  }
  return scenario.initialState.map(unit => {
    const canonicalKit = skillBook.kits && skillBook.kits[unit.class];
    if (!Array.isArray(canonicalKit) || canonicalKit.length === 0) {
      fail('R557 roster class has no canonical reference kit', 'R495_LOADOUT_KIT_MISSING');
    }
    return offlineProvider.actorLoadoutManifestFactory({
      actorId: String(unit.id),
      className: String(unit.class),
      side: String(unit.side),
      mode: scenario.matchMode,
      scenarioId: scenario.scenarioId,
      initialStateCluster: scenario.initialStateCluster,
      seed: scenario.randomSeed,
      skillNames: canonicalKit.slice().sort(),
      assumption: 'PR-only known_subset_diagnostic from canonical reference kit; not candidate-completeness evidence and never a protected training allowlist.'
    });
  });
}
function makeScenarioBinding(Stack, scenario, manifests) {
  const initialActor = scenario.initialState.find(unit =>
    String(unit.id) === String(scenario.initialActorId));
  if (!initialActor) fail('R557 scenario initial actor is missing from its roster',
    'R495_INITIAL_ACTOR_MISSING');
  const sideOrder = String(initialActor.side) === 'ally' ? ['ally', 'enemy'] : ['enemy', 'ally'];
  const initialTurnOrder = Stack.TurnScheduler.buildInterleavedTurnOrder(
    scenario.initialState, { sideOrder, positionField: 'position' }
  );
  const initialCycleEligibleActorIds = initialTurnOrder.filter(actorId => {
    const unit = scenario.initialState.find(row => String(row.id) === String(actorId));
    return unit && unit.alive === true && Number(unit.hp) > 0;
  }).map(String);
  return Object.freeze({
    scenarioId: String(scenario.scenarioId),
    initialStateCluster: String(scenario.initialStateCluster),
    seed: scenario.randomSeed,
    mode: scenario.matchMode,
    sideOrder,
    initialCycleEligibleActorIds,
    positionField: 'position',
    offlineActorLoadoutManifests: manifests
  });
}
function buildCellRuntime(Stack, api, scenarios) {
  const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501({
    unresolvedAvailabilityPolicy: 'exclude_skill'
  });
  const scenarioBindingsByScenarioId = new Map();
  for (const scenario of scenarios) {
    if (scenario.splitPartition !== 'calibration') {
      fail('only calibration population roots may enter the calibration tournament',
        'R495_PARTITION_INVALID');
    }
    const manifests = makeDiagnosticLoadoutManifests(api, offlineProvider, scenario);
    scenarioBindingsByScenarioId.set(
      scenario.scenarioId, makeScenarioBinding(Stack, scenario, manifests)
    );
  }
  const legalActionsProvider = Stack.R550.createR173LegalActionsProvider({
    runtimeApi: api,
    offlineProvider,
    scenarioBindings: scenarioBindingsByScenarioId
  });
  return Object.freeze({ offlineProvider, legalActionsProvider });
}
function normalizeCellKey(populationId, matchMode) {
  return populationId + '::' + matchMode;
}
function countOutcomes(rows) {
  const result = {
    totalRollouts: rows.length,
    decisiveRollouts: 0,
    drawRollouts: 0,
    policySideWins: 0,
    opponentSideWins: 0,
    rootClusterCount: new Set(rows.map(row => row.initialStateCluster)).size,
    decisiveRootClusterCount: new Set(rows.filter(row => row.outcome !== 'draw')
      .map(row => row.initialStateCluster)).size
  };
  for (const row of rows) {
    if (row.outcome === 'draw') result.drawRollouts += 1;
    else if (row.outcome === 'ally') result.policySideWins += 1;
    else if (row.outcome === 'enemy') result.opponentSideWins += 1;
  }
  result.decisiveRollouts = result.policySideWins + result.opponentSideWins;
  return result;
}
function meetsWprFitFloors(rows) {
  const counts = countOutcomes(rows);
  return {
    completeRollouts: counts.totalRollouts >= 20,
    decisiveRollouts: counts.decisiveRollouts >= MIN_DECISIVE_ROLLOUTS,
    independentClusters: counts.rootClusterCount >= 5,
    decisiveClusters: counts.decisiveRootClusterCount >= MIN_DECISIVE_CLUSTERS,
    bothOutcomes: counts.policySideWins >= 1 && counts.opponentSideWins >= 1,
    counts
  };
}
function validateUpstreamRootClusterPartitions(training, selectionReceipt, Stack) {
  const trainingClusters = training?.source?.rootClusterManifest?.splitManifest?.trainingClusters;
  const selectionClusters = selectionReceipt?.rootClusterManifest?.splitManifest?.modelSelectionClusters;
  const validClusterSet = rows => Array.isArray(rows)
    && rows.length === 12
    && rows.every(value => typeof value === 'string' && value.trim().length > 0)
    && new Set(rows).size === 12;
  if (!validClusterSet(trainingClusters) || !validClusterSet(selectionClusters)) {
    fail('training and model-selection receipts must each bind twelve distinct root clusters',
      'R495_ROOT_CLUSTER_MATRIX_INVALID');
  }
  const trainingSet = new Set(trainingClusters);
  if (selectionClusters.some(cluster => trainingSet.has(cluster))) {
    fail('training and model-selection root clusters must be disjoint before calibration is reserved or generated',
      'R495_ROOT_PARTITION_OVERLAP');
  }
  return {
    trainingClusters: trainingClusters.slice().sort(),
    selectionClusters: selectionClusters.slice().sort()
  };
}
function validateCalibrationSeedInventory(seedManifest, lock, training, selectionPlan, selectionReceipt, Stack) {
  if (!isRecord(seedManifest) || !Array.isArray(seedManifest.seeds)
      || seedManifest.rootGeneratorVersion !== ROOT_GENERATOR_VERSION
      || seedManifest.seeds.length !== 48) {
    fail('R557 v3 seed inventory is not the exact 48-seed frozen manifest', 'R495_SEED_MANIFEST_INVALID');
  }
  const byPartition = new Map(['training', 'model_selection', 'calibration', 'final_test']
    .map(partition => [partition, seedManifest.seeds.filter(row => row.splitPartition === partition)]));
  if ([...byPartition.values()].some(rows => rows.length !== 12)) {
    fail('R557 v3 seed inventory must retain four disjoint 12-seed partitions', 'R495_SEED_PARTITION_INVALID');
  }
  const allIds = seedManifest.seeds.map(row => row.seedId);
  if (allIds.some(id => typeof id !== 'string' || !id.trim())
      || new Set(allIds).size !== 48
      || seedManifest.seeds.some(row => !Number.isSafeInteger(row.seed))) {
    fail('R557 seed inventory has duplicate or malformed seed identities', 'R495_SEED_IDENTITY_INVALID');
  }
  const trainingIds = byPartition.get('training').map(row => row.seedId).sort();
  if (!same(trainingIds, lock.r557.trainingSeedIds.slice().sort(), Stack)) {
    fail('R557 training seed IDs differ from the exact preregistration', 'R495_TRAINING_SEED_MISMATCH');
  }
  const manifestById = new Map(seedManifest.seeds.map(row => [row.seedId, row]));
  const plannedSelectionIds = selectionPlan.modelSelectionSeeds.map(row => row.seedId).sort();
  validateUpstreamRootClusterPartitions(training, selectionReceipt, Stack);
  if (plannedSelectionIds.length !== 12
      || selectionPlan.modelSelectionSeeds.some(row =>
        manifestById.get(row.seedId)?.splitPartition !== 'model_selection'
        || manifestById.get(row.seedId)?.seed !== row.seed)
      || !same(byPartition.get('model_selection').map(row => row.seedId).sort(), plannedSelectionIds, Stack)) {
    fail('R494 receipt and plan do not bind the exact model-selection seed partition', 'R495_SELECTION_SEED_MISMATCH');
  }
  const calibrationSeeds = byPartition.get('calibration').slice()
    .sort((left, right) => left.seedId.localeCompare(right.seedId));
  const finalTestSeedCount = byPartition.get('final_test').length;
  if (calibrationSeeds.length !== 12 || finalTestSeedCount !== 12) {
    fail('calibration/final-test partition inventory is malformed', 'R495_SEED_PARTITION_INVALID');
  }
  // This preflight returns only calibration seeds. It never calls generateSourceRoot
  // or generatePopulationRoot; final-test seeds are counted only as manifest metadata.
  return calibrationSeeds;
}
function selectedGroupRecords(training, lock, selectionPlan, selectionReceipt, Stack) {
  const shortlist = Stack.Selector.buildCandidateShortlist(training, lock, Stack);
  if (shortlist.candidateManifestSha256 !== selectionPlan.candidateManifestSha256
      || shortlist.candidateManifestSha256 !== selectionReceipt.candidateManifestSha256
      || shortlist.candidateCount !== selectionReceipt.candidateSet.candidateCount
      || shortlist.policyGroupCount !== selectionReceipt.candidateSet.policyGroups) {
    fail('R494 selected candidate manifest no longer reproduces the exact training/preregistration source',
      'R495_SELECTION_CANDIDATE_MANIFEST_MISMATCH');
  }
  const records = [];
  const summaries = [];
  for (const cell of selectionPlan.cells) {
    const receiptCell = selectionReceipt.cells.find(row => row.cellKey === cell.cellKey);
    if (!receiptCell) fail('R494 receipt omits a preregistered cell', 'R495_SELECTION_CELL_MATRIX_INVALID');
    const cellRecords = [];
    for (const groupReceipt of receiptCell.policyGroups) {
      const candidateGroup = shortlist.candidateGroups.find(group =>
        group.descriptor.cellKey === cell.cellKey
        && group.descriptor.policyKey === groupReceipt.policyKey);
      if (!candidateGroup || groupReceipt.groupSha256 !== candidateGroup.descriptor.groupSha256
          || groupReceipt.candidateSetSha256 !== candidateGroup.descriptor.candidateSetSha256
          || !same(groupReceipt.policyIdentity, candidateGroup.descriptor.policyIdentity, Stack)
          || groupReceipt.populationContractSha256 !== candidateGroup.descriptor.populationContractSha256) {
        fail('R494 policy group differs from the rebuilt immutable candidate shortlist',
          'R495_SELECTION_GROUP_BINDING_MISMATCH');
      }
      if (groupReceipt.disposition !== 'SELECTED_DEVELOPMENT_CANDIDATE'
          || !isRecord(groupReceipt.selectedCandidate)) {
        cellRecords.push({
          cellKey: cell.cellKey,
          populationId: cell.populationId,
          matchMode: cell.matchMode,
          policyKey: groupReceipt.policyKey,
          policyIdentity: clone(groupReceipt.policyIdentity),
          disposition: 'NOT_RUN_NO_SELECTED_DEVELOPMENT_CANDIDATE',
          blocker: clone(groupReceipt.blocker || [])
        });
        continue;
      }
      const selected = groupReceipt.selectedCandidate;
      const candidate = candidateGroup.candidates.find(row =>
        row.descriptor.candidateId === selected.candidateId);
      if (!candidate || candidate.descriptor.candidateSha256 !== selected.candidateSha256
          || candidate.descriptor.modelSha256 !== selected.modelSha256
          || !same(candidate.descriptor.trainerOptions, selected.trainerOptions, Stack)
          || !isRecord(selected.model) || selected.model.modelSha256 !== candidate.model.modelSha256) {
        fail('R494 selected WPR model does not match its exact frozen candidate descriptor',
          'R495_SELECTED_MODEL_BINDING_MISMATCH');
      }
      Stack.Learning.validateWprModel(selected.model);
      const record = {
        cellKey: cell.cellKey,
        populationId: cell.populationId,
        matchMode: cell.matchMode,
        populationContractSha256: candidateGroup.descriptor.populationContractSha256,
        policyKey: groupReceipt.policyKey,
        policyIdentity: clone(groupReceipt.policyIdentity),
        groupSha256: candidateGroup.descriptor.groupSha256,
        candidateSetSha256: candidateGroup.descriptor.candidateSetSha256,
        selectedCandidateId: selected.candidateId,
        selectedCandidateSha256: selected.candidateSha256,
        selectedTrainingModelSha256: selected.modelSha256,
        trainerOptions: clone(selected.trainerOptions),
        trainingRowsSha256: candidate.model.trainingRowsSha256,
        trainingRootClusters: candidate.model.trainingInitialStateClusters.slice().sort(),
        featureNamesSha256: Stack.Learning.digest(candidate.model.featureNames),
        featureProviderIdentity: clone(candidate.model.rolloutFeatureProviderIdentity),
        featureProviderIdentitySha256: candidate.model.rolloutFeatureProviderIdentitySha256,
        disposition: 'CANDIDATE_FROZEN_FOR_CROSS_FITTED_CALIBRATION'
      };
      cellRecords.push(record);
      records.push({
        plan: record,
        model: candidate.model,
        trainingRollouts: clone(training.cells.find(row =>
          row.populationId === cell.populationId && row.matchMode === cell.matchMode)
          .wpr[groupReceipt.policyKey].rollouts),
        selectedModel: clone(selected.model)
      });
    }
    summaries.push({
      cellKey: cell.cellKey,
      populationId: cell.populationId,
      matchMode: cell.matchMode,
      disposition: cellRecords.some(row => row.disposition === 'CANDIDATE_FROZEN_FOR_CROSS_FITTED_CALIBRATION')
        ? 'CALIBRATION_CANDIDATES_FROZEN'
        : 'NOT_RUN_NO_SELECTED_DEVELOPMENT_CANDIDATE',
      selectedPolicyGroupCount: cellRecords.filter(row =>
        row.disposition === 'CANDIDATE_FROZEN_FOR_CROSS_FITTED_CALIBRATION').length,
      policyGroups: cellRecords
    });
  }
  return { shortlist, records, cells: summaries };
}
function validateFrozenSelectionPlan(selectionPlan, training, lock, Stack = loadModules()) {
  // R494's immutable plan digest includes selectionRunnerCommit, which R494
  // reconstructs from process.env.GITHUB_SHA. During R495 that environment
  // variable is the current main commit, not the original selection commit.
  // Replay the exact commit recorded in the frozen R494 plan only for this
  // synchronous validation call, then restore the R495 workflow identity.
  const frozenRunnerCommit = selectionPlan?.selectionRunnerCommit;
  if (typeof frozenRunnerCommit !== 'string' || !/^[a-f0-9]{40}$/.test(frozenRunnerCommit)) {
    fail('R494 frozen plan must carry its exact selection runner commit',
      'R495_SELECTION_RUNNER_COMMIT_INVALID');
  }
  const currentWorkflowCommit = process.env.GITHUB_SHA;
  try {
    process.env.GITHUB_SHA = frozenRunnerCommit;
    return Stack.Selector.validateSelectionPlan(selectionPlan, training, lock, Stack);
  } finally {
    if (currentWorkflowCommit === undefined) delete process.env.GITHUB_SHA;
    else process.env.GITHUB_SHA = currentWorkflowCommit;
  }
}

function buildCalibrationPlan(training, lock, selectionPlan, selectionReceipt, Stack = loadModules()) {
  Stack.Selector.validatePrerequisites(training, lock, Stack);
  Stack.Selector.validateCurrentMainSourceAgainstTrainingLock(lock, ROOT);
  const frozenSelectionPlan = validateFrozenSelectionPlan(selectionPlan, training, lock, Stack);
  if (!isRecord(selectionReceipt) || selectionReceipt.schema !== Stack.Selector.RECEIPT_SCHEMA) {
    fail('R495 requires the exact immutable R494 selection receipt', 'R495_SELECTION_RECEIPT_INVALID');
  }
  verifyArtifactDigest(selectionReceipt, 'receiptSha256', 'selection receipt', Stack);
  if (selectionReceipt.planSha256 !== frozenSelectionPlan.planSha256
      || selectionReceipt.trainingReceiptSha256 !== training.receiptSha256
      || selectionReceipt.trainingLockSha256 !== lock.lockSha256
      || selectionReceipt.trainingLockIdentitySha256 !== lock.identitySha256
      || selectionReceipt.trainingSourceCommit !== frozenSelectionPlan.trainingSourceCommit
      || selectionReceipt.modelSelectionPartitionAccessed !== true
      || selectionReceipt.calibrationPartitionAccessed !== false
      || selectionReceipt.finalTestPartitionAccessed !== false
      || selectionReceipt.qualificationEligible !== false
      || selectionReceipt.actionSelectionQualified !== false
      || selectionReceipt.actionSubmissionEnabled !== false
      || frozenSelectionPlan.selectionRunnerCommit !== selectionReceipt.selectionRunnerCommit
      || selectionReceipt.modelSelectionSeedCount !== 12
      || selectionReceipt.rootClusterManifest?.splitManifest?.modelSelectionClusters?.length !== 12
      || selectionReceipt.rootClusterManifest?.splitManifest?.calibrationClusters?.length !== 0
      || selectionReceipt.rootClusterManifest?.splitManifest?.finalTestClusters?.length !== 0) {
    fail('R494 receipt does not preserve the exact no-calibration/no-final-test selection boundary',
      'R495_SELECTION_UPSTREAM_SCOPE_INVALID');
  }
  const seedManifest = Stack.RootSource.getSeedManifest(ROOT_GENERATOR_VERSION);
  if (Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION) !== lock.r557.seedManifestSha256) {
    fail('current R557 seed manifest differs from the locked training source', 'R495_SEED_MANIFEST_MISMATCH');
  }
  const calibrationSeeds = validateCalibrationSeedInventory(
    seedManifest, lock, training, frozenSelectionPlan, selectionReceipt, Stack
  );
  const selection = selectedGroupRecords(training, lock, frozenSelectionPlan, selectionReceipt, Stack);
  if (selection.records.length === 0) {
    fail('R494 produced no selected development WPR model; calibration must remain NOT_RUN without consuming its one-shot attempt',
      'R495_NO_SELECTED_DEVELOPMENT_MODELS');
  }
  const providerIdentity = providerIdentityFromLock(lock);
  // This is deliberately a pre-read, pre-reservation gate. A twelve-seed
  // manifest is not enough: every frozen selected policy must have valid
  // rollout rows for every exact declared training cluster, with the locked
  // minimum of twelve independent clusters. No calibration root is generated
  // and no one-shot marker/tag is written until this passes.
  const trainingPolicyCoverage = validateSelectedTrainingCoverage(
    selection, training, lock, selectionReceipt, providerIdentity, Stack
  );
  const cellRows = selection.cells.map(cell => ({
    cellKey: cell.cellKey,
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    disposition: cell.disposition,
    selectedPolicyGroupCount: cell.selectedPolicyGroupCount,
    policyGroups: cell.policyGroups
  }));
  const core = {
    schema: PLAN_SCHEMA,
    trainingReceiptSha256: training.receiptSha256,
    trainingLockSha256: lock.lockSha256,
    trainingLockIdentitySha256: lock.identitySha256,
    trainingSourceCommit: frozenSelectionPlan.trainingSourceCommit,
    trainingSourceSha256: clone(training.runnerSourceSha256 ? { trainingRunner: training.runnerSourceSha256 } : {}),
    selectionPlanSha256: frozenSelectionPlan.planSha256,
    selectionReceiptSha256: selectionReceipt.receiptSha256,
    selectionRunnerCommit: selectionReceipt.selectionRunnerCommit,
    candidateManifestSha256: selection.shortlist.candidateManifestSha256,
    providerIdentity,
    rootGeneratorVersion: ROOT_GENERATOR_VERSION,
    rootGeneratorConfigSha256: Stack.RootSource.getRootGeneratorConfigSha256(ROOT_GENERATOR_VERSION),
    seedManifestSha256: Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION),
    calibrationSeedCount: calibrationSeeds.length,
    calibrationSeedIds: calibrationSeeds.map(row => row.seedId),
    generatedCalibrationSourceRootCount: 0,
    generatedCalibrationPopulationRootCount: 0,
    finalTestSeedCount: 12,
    finalTestRootGenerationCount: 0,
    selectedPolicyGroupCount: selection.records.length,
    selectedPolicyGroupsSha256: Stack.Learning.digest(selection.records.map(row => row.plan)),
    trainingPolicyCoverage,
    cells: cellRows,
    modelSelectionPartitionConsumedUpstream: true,
    calibrationPartitionAccessed: false,
    finalTestPartitionAccessed: false,
    qualificationEligible: false,
    actionSelectionQualified: false,
    actionSubmissionEnabled: false
  };
  const plan = Object.assign({}, core, { planSha256: Stack.Learning.digest(core) });
  return Object.freeze(plan);
}
function validateCalibrationPlan(plan, training, lock, selectionPlan, selectionReceipt, Stack = loadModules()) {
  if (!isRecord(plan) || plan.schema !== PLAN_SCHEMA) fail('R495 calibration plan schema is invalid', 'R495_PLAN_INVALID');
  const expected = buildCalibrationPlan(training, lock, selectionPlan, selectionReceipt, Stack);
  if (plan.planSha256 !== expected.planSha256 || !same(plan, expected, Stack)) {
    fail('R495 frozen calibration plan differs from the exact upstream candidate/partition identities',
      'R495_PLAN_BINDING_MISMATCH');
  }
  return expected;
}
function reserveCalibrationAttempt(plan, markerPath, Stack = loadModules()) {
  const markerCore = {
    schema: ATTEMPT_SCHEMA,
    planSha256: plan.planSha256,
    trainingReceiptSha256: plan.trainingReceiptSha256,
    selectionReceiptSha256: plan.selectionReceiptSha256,
    selectedPolicyGroupsSha256: plan.selectedPolicyGroupsSha256,
    calibrationSeedIds: plan.calibrationSeedIds.slice(),
    finalTestRootGenerationCount: 0,
    reservedAt: new Date().toISOString(),
    qualificationEligible: false,
    actionSubmissionEnabled: false
  };
  const marker = Object.assign({}, markerCore, { attemptSha256: Stack.Learning.digest(markerCore) });
  writeJsonExclusive(markerPath, marker, 'R495_ATTEMPT_ALREADY_EXISTS');
  return marker;
}
function validateAttemptMarker(marker, plan, Stack = loadModules()) {
  if (!isRecord(marker) || marker.schema !== ATTEMPT_SCHEMA
      || marker.planSha256 !== plan.planSha256
      || marker.trainingReceiptSha256 !== plan.trainingReceiptSha256
      || marker.selectionReceiptSha256 !== plan.selectionReceiptSha256
      || marker.selectedPolicyGroupsSha256 !== plan.selectedPolicyGroupsSha256
      || !same(marker.calibrationSeedIds, plan.calibrationSeedIds, Stack)
      || marker.finalTestRootGenerationCount !== 0
      || marker.qualificationEligible !== false
      || marker.actionSubmissionEnabled !== false) {
    fail('R495 attempt marker does not bind the exact frozen calibration plan',
      'R495_ATTEMPT_BINDING_MISMATCH');
  }
  verifyArtifactDigest(marker, 'attemptSha256', 'calibration attempt marker', Stack);
  return true;
}
function makeCalibrationRootBundle(calibrationSeeds, activeCells, training, selectionReceipt, Stack) {
  // Reject every checkable upstream partition conflict before generating even
  // the first calibration source root. A one-shot reservation must not be
  // burned by a training/model-selection overlap that is already knowable.
  const upstreamPartitions = validateUpstreamRootClusterPartitions(training, selectionReceipt, Stack);
  const sourceRoots = calibrationSeeds.map(row =>
    Stack.RootSource.generateSourceRoot(row.seedId, { rootGeneratorVersion: ROOT_GENERATOR_VERSION }));
  if (sourceRoots.length !== 12 || sourceRoots.some(root =>
      root.seedEntry.splitPartition !== 'calibration')) {
    fail('R495 may generate exactly twelve calibration source roots and no other split',
      'R495_CALIBRATION_PARTITION_INVALID');
  }
  const scenariosByCell = new Map();
  const cells = [];
  const sourceRootsByCluster = new Map(sourceRoots.map(root => [root.clusterId, root]));
  const sourceRootRegistry = sourceRoots.map(root => ({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    clusterId: root.clusterId,
    sourceRootReceiptSha256: root.sourceRootReceipt.sha256
  })).sort((left, right) => left.sourceRootIdentitySha256.localeCompare(right.sourceRootIdentitySha256));
  for (const cell of activeCells) {
    const scenarios = sourceRoots.map(root => Stack.RootSource.generatePopulationRoot({
      seedId: root.seedEntry.seedId,
      populationContract: cell.populationContract,
      rootGeneratorVersion: ROOT_GENERATOR_VERSION
    }));
    if (scenarios.length !== 12 || scenarios.some(row => {
      const sourceRoot = sourceRootsByCluster.get(row.initialStateCluster);
      return !sourceRoot
        || row.splitPartition !== 'calibration' || row.populationId !== cell.populationId
        || row.matchMode !== cell.matchMode
        || row.populationContractSha256 !== cell.populationContract.sha256
        || row.sourceRootIdentitySha256 !== sourceRoot.sourceRootIdentitySha256
        || row.sourceRootReceiptSha256 !== sourceRoot.sourceRootReceipt.sha256
        || row.initialStateCluster !== sourceRoot.clusterId;
    })) {
      fail('R495 population roots must reproduce the exact calibration source-root registry and cell contract',
        'R495_CALIBRATION_POPULATION_ROOT_INVALID');
    }
    scenariosByCell.set(cell.key, scenarios);
    const roots = scenarios.map(scenario => ({
      clusterId: scenario.initialStateCluster,
      sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
      initialStateSha256: scenario.initialStateSha256,
      sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
      populationRootReceiptSha256: scenario.populationRootReceiptSha256,
      sourceRootReceipt: scenario.sourceRootReceipt,
      populationRootReceipt: scenario.populationRootReceipt
    })).sort((left, right) => left.clusterId.localeCompare(right.clusterId));
    cells.push({
      cellKey: cell.key,
      populationId: cell.populationId,
      matchMode: cell.matchMode,
      populationContractSha256: cell.populationContract.sha256,
      roots
    });
  }
  const trainingClusters = upstreamPartitions.trainingClusters;
  const selectionClusters = upstreamPartitions.selectionClusters;
  const calibrationClusters = sourceRoots.map(root => root.clusterId).sort();
  if (trainingClusters.length !== 12 || selectionClusters.length !== 12
      || calibrationClusters.length !== 12 || new Set(calibrationClusters).size !== 12) {
    fail('R495 upstream and calibration root partitions must retain twelve clusters each',
      'R495_ROOT_CLUSTER_MATRIX_INVALID');
  }
  const trainingClusterSet = new Set(trainingClusters);
  const selectionClusterSet = new Set(selectionClusters);
  const calibrationClusterSet = new Set(calibrationClusters);
  const intersects = (left, right) => [...left].some(value => right.has(value));
  if (trainingClusterSet.size !== 12 || selectionClusterSet.size !== 12
      || calibrationClusterSet.size !== 12
      || intersects(trainingClusterSet, selectionClusterSet)
      || intersects(trainingClusterSet, calibrationClusterSet)
      || intersects(selectionClusterSet, calibrationClusterSet)) {
    fail('training, model-selection and calibration root clusters must be pairwise disjoint',
      'R495_ROOT_PARTITION_OVERLAP');
  }
  const splitManifestCore = {
    trainingClusters,
    modelSelectionClusters: selectionClusters,
    calibrationClusters,
    finalTestClusters: []
  };
  const splitManifest = Object.assign({}, splitManifestCore, {
    sha256: Stack.Learning.digest(splitManifestCore)
  });
  const populationRootReceiptRegistry = cells.flatMap(cell => cell.roots.map(root => ({
    cellKey: cell.cellKey,
    clusterId: root.clusterId,
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    populationRootReceiptSha256: root.populationRootReceiptSha256,
    initialStateSha256: root.initialStateSha256
  }))).sort((left, right) =>
    (left.cellKey + '::' + left.clusterId).localeCompare(right.cellKey + '::' + right.clusterId));
  const core = {
    schema: 'veyra.plan07.stage_d.calibration_root_manifest.r495.v1',
    rootGeneratorVersion: ROOT_GENERATOR_VERSION,
    rootGeneratorConfigSha256: Stack.RootSource.getRootGeneratorConfigSha256(ROOT_GENERATOR_VERSION),
    seedManifestSha256: Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION),
    sourceRootCount: 12,
    populationRootCount: cells.length * 12,
    generatedPartitions: ['calibration'],
    trainingRootManifestSha256: training.source.rootClusterManifest.rootClusterManifestSha256
      || training.source.rootClusterManifest.sha256 || Stack.Learning.digest(training.source.rootClusterManifest),
    selectionRootManifestSha256: selectionReceipt.rootClusterManifest.rootClusterManifestSha256
      || selectionReceipt.rootClusterManifest.sha256 || Stack.Learning.digest(selectionReceipt.rootClusterManifest),
    sourceRootRegistry,
    sourceRootRegistrySha256: Stack.Learning.digest(sourceRootRegistry),
    populationRootReceiptRegistry,
    populationRootReceiptRegistrySha256: Stack.Learning.digest(populationRootReceiptRegistry),
    splitManifest,
    cells: cells.sort((left, right) => left.cellKey.localeCompare(right.cellKey)),
    finalTest: { expectedSeedCount: 12, generatedSourceRootCount: 0, generatedPopulationRootCount: 0, accessed: false }
  };
  const manifest = Object.assign({}, core, { rootClusterManifestSha256: Stack.Learning.digest(core) });
  for (const [cellKey, scenarios] of scenariosByCell.entries()) {
    // RootSource returns recursively frozen scenarios. Bind the manifest by
    // creating a new immutable envelope; never mutate a source receipt object.
    scenariosByCell.set(cellKey, scenarios.map(scenario => Object.freeze({
      ...scenario,
      rootClusterManifestSha256: manifest.rootClusterManifestSha256
    })));
  }
  return { sourceRoots, scenariosByCell, rootClusterManifest: manifest };
}
function buildCalibrationCells(training, lock, selectionReceipt, selection, Stack) {
  const lockCells = new Map(lock.cells.map(row => [row.cellKey, row]));
  const activeCells = [];
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const key = normalizeCellKey(populationId, matchMode);
      const selectedGroups = selection.records.filter(row => row.plan.cellKey === key);
      if (!selectedGroups.length) continue;
      const lockCell = lockCells.get(key);
      if (!lockCell) fail('R557 preregistration omits an active population/mode cell', 'R495_CELL_BINDING_MISMATCH');
      const policies = makeCellPolicies(Stack, populationId, matchMode);
      const populationContract = makePopulationContract(Stack, populationId, matchMode, policies);
      if (populationContract.sha256 !== lockCell.populationContractSha256
          || !same(populationContract.contract, lockCell.populationContract, Stack)) {
        fail('current Stage D policy factory no longer reproduces the frozen R419 cell contract: ' + key,
          'R495_POLICY_CONTRACT_CHANGED');
      }
      activeCells.push({ key, populationId, matchMode, policies, populationContract, selectedGroups });
    }
  }
  return activeCells;
}
function validatePolicyRollouts(rows, expected, rootsByCluster, cell, providerIdentity, Stack, partition) {
  if (!Array.isArray(rows)) fail('WPR rollouts must be an array', 'R495_ROLLOUTS_INVALID');
  const clusters = new Set();
  const rootHashes = new Map();
  for (const row of rows) {
    Stack.Learning.validateRollout(row);
    const root = rootsByCluster.get(row.initialStateCluster);
    if (!root || root.splitPartition !== partition
        || row.policyId !== expected.id || row.policyVersion !== expected.version
        || row.policyConfigSha256 !== expected.configSha256
        || row.populationId !== cell.populationId || row.matchMode !== cell.matchMode
        || row.populationContractSha256 !== cell.populationContract.sha256
        || row.initialStateSha256 !== root.initialStateSha256
        || row.sourceRootIdentitySha256 !== root.sourceRootIdentitySha256
        || row.sourceRootReceiptSha256 !== root.sourceRootReceiptSha256
        || row.populationRootReceiptSha256 !== root.populationRootReceiptSha256
        || row.rolloutFeatureProviderIdentitySha256 !== Stack.Learning.digest(providerIdentity)
        || !same(row.rolloutFeatureProviderIdentity, providerIdentity, Stack)) {
      fail('rollout escaped its exact policy/provider/cell/source-root partition',
        partition === 'training' ? 'R495_TRAINING_ROLLOUT_PROVENANCE_MISMATCH'
          : 'R495_CALIBRATION_ROLLOUT_PROVENANCE_MISMATCH');
    }
    if (row.initialStateSnapshot == null
        || Stack.Learning.digest(row.initialStateSnapshot) !== String(row.initialStateSha256).toLowerCase()) {
      fail('rollout initial-state snapshot does not match its source root digest',
        'R495_ROLLOUT_ROOT_HASH_MISMATCH');
    }
    clusters.add(row.initialStateCluster);
    const previous = rootHashes.get(row.initialStateSha256);
    if (previous && previous !== row.initialStateCluster) {
      fail('one WPR initial-state hash was represented by multiple cluster IDs',
        'R495_ROLLOUT_CLUSTER_ALIAS');
    }
    rootHashes.set(row.initialStateSha256, row.initialStateCluster);
  }
  return { rootClusterCount: clusters.size, rootClusters: [...clusters].sort(), counts: countOutcomes(rows) };
}
function validateTrainingRows(rows, training, cell, expected, providerIdentity, Stack) {
  const splitClusters = training?.source?.rootClusterManifest?.splitManifest?.trainingClusters;
  const manifestCell = training?.source?.rootClusterManifest?.cells?.find(row =>
    row.populationId === cell.populationId && row.matchMode === cell.matchMode);
  if (!Array.isArray(splitClusters) || splitClusters.length !== 12
      || new Set(splitClusters).size !== splitClusters.length
      || !manifestCell || !Array.isArray(manifestCell.roots)
      || manifestCell.roots.length !== splitClusters.length) {
    fail('training artifact must declare at least twelve unique training clusters and one exact root per cluster/cell',
      'R495_TRAINING_PARTITION_INVALID');
  }
  const rootsByCluster = new Map(manifestCell.roots.map(root => [root.clusterId, {
    splitPartition: 'training',
    initialStateSha256: root.initialStateSha256,
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    sourceRootReceiptSha256: root.sourceRootReceiptSha256,
    populationRootReceiptSha256: root.populationRootReceiptSha256
  }]));
  if (rootsByCluster.size !== splitClusters.length
      || splitClusters.some(clusterId => !rootsByCluster.has(clusterId))) {
    fail('training root manifest cell does not map every declared training cluster exactly once',
      'R495_TRAINING_PARTITION_INVALID');
  }
  const report = validatePolicyRollouts(rows, expected, rootsByCluster, cell,
    providerIdentity, Stack, 'training');
  if (report.rootClusterCount < 12
      || report.rootClusterCount !== splitClusters.length
      || !same(report.rootClusters, splitClusters.slice().sort(), Stack)) {
    fail('selected WPR training rows must cover every exact declared training root cluster and retain the twelve-cluster minimum',
      'R495_TRAINING_PARTITION_INVALID');
  }
  return report;
}

function validateTrainingModelClusterCoverage(record, training, Stack = loadModules()) {
  const declared = training?.source?.rootClusterManifest?.splitManifest?.trainingClusters;
  const fitted = record?.plan?.trainingRootClusters;
  if (!Array.isArray(declared) || declared.length !== 12
      || declared.some(value => typeof value !== 'string' || !value.trim())
      || new Set(declared).size !== declared.length
      || !Array.isArray(fitted) || fitted.length !== declared.length
      || fitted.some(value => typeof value !== 'string' || !value.trim())
      || new Set(fitted).size !== fitted.length
      || !same(fitted.slice().sort(), declared.slice().sort(), Stack)) {
    fail('selected WPR model training-cluster metadata does not bind every exact declared training root cluster',
      'R495_TRAINING_PARTITION_INVALID');
  }
  return fitted.slice().sort();
}

function validateSelectedTrainingCoverage(selection, training, lock, selectionReceipt,
  providerIdentity, Stack = loadModules()) {
  if (!selection || !Array.isArray(selection.records) || selection.records.length === 0) {
    fail('selected WPR training coverage requires at least one frozen development candidate',
      'R495_NO_SELECTED_DEVELOPMENT_MODELS');
  }
  const activeCells = buildCalibrationCells(training, lock, selectionReceipt, selection, Stack);
  const activeByKey = new Map(activeCells.map(cell => [cell.key, cell]));
  const groups = selection.records.map(record => {
    const plan = record.plan;
    const modelTrainingClusters = validateTrainingModelClusterCoverage(record, training, Stack);
    const active = activeByKey.get(plan.cellKey);
    if (!active) {
      fail('selected WPR policy group has no exact preregistered population/mode contract',
        'R495_CELL_BINDING_MISMATCH');
    }
    const report = validateTrainingRows(record.trainingRollouts, training, {
      populationId: plan.populationId,
      matchMode: plan.matchMode,
      populationContract: active.populationContract
    }, plan.policyIdentity, providerIdentity, Stack);
    return {
      cellKey: plan.cellKey,
      populationId: plan.populationId,
      matchMode: plan.matchMode,
      policyKey: plan.policyKey,
      policyIdentity: clone(plan.policyIdentity),
      selectedCandidateId: plan.selectedCandidateId,
      selectedTrainingModelSha256: plan.selectedTrainingModelSha256,
      trainingRolloutCount: record.trainingRollouts.length,
      trainingRowsSha256: Stack.Learning.digest(record.trainingRollouts),
      trainingRootClusterCount: report.rootClusterCount,
      trainingRootClusters: report.rootClusters,
      modelTrainingRootClusters: modelTrainingClusters
    };
  }).sort((left, right) =>
    JSON.stringify([left.cellKey, left.policyKey]).localeCompare(
      JSON.stringify([right.cellKey, right.policyKey])
    ));
  const core = {
    schema: 'veyra.r495.selected_training_coverage.v1',
    minimumIndependentRootClusters: 12,
    selectedPolicyGroupCount: groups.length,
    groups
  };
  return Object.freeze({ ...core, coverageSha256: Stack.Learning.digest(core) });
}
function summarizeCalibrationFloors(trainingRows, calibrationRows, combinedRows, Stack) {
  const training = meetsWprFitFloors(trainingRows);
  const calibration = countOutcomes(calibrationRows);
  const combined = meetsWprFitFloors(combinedRows);
  const independentCombinedClusters = new Set(combinedRows.map(row => row.initialStateCluster));
  const trainingClusters = new Set(trainingRows.map(row => row.initialStateCluster));
  const calibrationClusters = new Set(calibrationRows.map(row => row.initialStateCluster));
  const trainingRootHashes = new Set(trainingRows.map(row => String(row.initialStateSha256).toLowerCase()));
  const calibrationRootHashes = new Set(calibrationRows.map(row => String(row.initialStateSha256).toLowerCase()));
  const disjointClusters = [...trainingClusters].every(cluster => !calibrationClusters.has(cluster));
  const disjointRootHashes = [...trainingRootHashes].every(hash => !calibrationRootHashes.has(hash));
  return {
    training,
    calibration,
    combined,
    clusterCounts: {
      training: trainingClusters.size,
      calibration: calibrationClusters.size,
      combined: independentCombinedClusters.size,
      trainingCalibrationDisjoint: disjointClusters,
      trainingCalibrationRootHashesDisjoint: disjointRootHashes
    }
  };
}
function probabilityLogit(probability) {
  const clipped = Math.max(1e-6, Math.min(1 - 1e-6, probability));
  return Math.log(clipped / (1 - clipped));
}
function logisticSigmoid(value) {
  if (value >= 0) {
    const exp = Math.exp(-value);
    return 1 / (1 + exp);
  }
  const exp = Math.exp(value);
  return exp / (1 + exp);
}
function applyCalibration(rawProbability, calibration) {
  const x = probabilityLogit(rawProbability);
  if (calibration.kind === 'cluster_cross_fitted_identity_fallback') return rawProbability;
  if (calibration.kind === 'cluster_cross_fitted_isotonic') {
    const knots = calibration.knots;
    if (!Array.isArray(knots) || !knots.length) fail('isotonic calibration knots are missing', 'R495_CALIBRATION_ARTIFACT_INVALID');
    if (x <= knots[0].x) return knots[0].p;
    if (x >= knots[knots.length - 1].x) return knots[knots.length - 1].p;
    let right = 1;
    while (right < knots.length && knots[right].x < x) right++;
    const left = knots[right - 1];
    const next = knots[right];
    const fraction = (x - left.x) / (next.x - left.x);
    return Math.min(1 - 1e-6, Math.max(1e-6, left.p + fraction * (next.p - left.p)));
  }
  if (calibration.kind !== 'cluster_cross_fitted_platt'
      || !Number.isFinite(calibration.coefficients?.intercept)
      || !Number.isFinite(calibration.coefficients?.slope)) {
    fail('unsupported cross-fitted calibration artifact kind', 'R495_CALIBRATION_ARTIFACT_INVALID');
  }
  return logisticSigmoid(calibration.coefficients.intercept + calibration.coefficients.slope * x);
}
function validateFoldAssignments(calibration, rollouts, Stack) {
  const assignments = calibration?.modelBinding?.foldAssignments;
  const publishedAssignments = calibration?.foldAssignments;
  const clusters = [...new Set(rollouts.map(row => row.initialStateCluster))].sort();
  if (!Array.isArray(assignments) || !Array.isArray(publishedAssignments)
      || assignments.length !== 24 || publishedAssignments.length !== 24
      || clusters.length !== 24
      || calibration.foldCount !== 4 || calibration.modelBinding.foldCount !== 4) {
    fail('R495 requires exactly four deterministic folds over 24 distinct root clusters',
      'R495_FOLD_MATRIX_INVALID');
  }
  const byCluster = new Map();
  const counts = [0, 0, 0, 0];
  for (const assignment of assignments) {
    if (!isRecord(assignment) || !clusters.includes(assignment.cluster)
        || !Number.isInteger(assignment.foldIndex) || assignment.foldIndex < 0 || assignment.foldIndex > 3
        || byCluster.has(assignment.cluster)) {
      fail('R369 fold assignment is duplicated, incomplete or out of range', 'R495_FOLD_ASSIGNMENT_INVALID');
    }
    byCluster.set(assignment.cluster, assignment.foldIndex);
    counts[assignment.foldIndex]++;
  }
  if (counts.some(count => count !== 6)
      || clusters.some(cluster => !byCluster.has(cluster))
      || !same(assignments, publishedAssignments, Stack)) {
    fail('R369 calibration folds must hold exactly six independent root clusters each',
      'R495_FOLD_ASSIGNMENT_INVALID');
  }
  return assignments;
}
function summarizeBinaryPredictionRows(rows) {
  const count = rows.length;
  if (!count) return {
    count: 0, positives: 0, negatives: 0, prevalence: null,
    brier: null, brierBaseline: null, brierSkillScore: null,
    logLoss: null, logLossBaseline: null, logLossSkillScore: null,
    ece: null, rocAuc: null, calibrationIntercept: null, calibrationSlope: null,
    reliabilityBins: []
  };
  const positives = rows.reduce((sum, row) => sum + row.y, 0);
  const negatives = count - positives;
  const prevalence = positives / count;
  const brier = rows.reduce((sum, row) => sum + Math.pow(row.y - row.p, 2), 0) / count;
  const logLoss = rows.reduce((sum, row) => {
    const p = Math.max(1e-15, Math.min(1 - 1e-15, row.p));
    return sum - (row.y * Math.log(p) + (1 - row.y) * Math.log(1 - p));
  }, 0) / count;
  const brierBaseline = prevalence * (1 - prevalence);
  const logLossBaseline = prevalence > 0 && prevalence < 1
    ? -(prevalence * Math.log(prevalence) + (1 - prevalence) * Math.log(1 - prevalence))
    : null;
  const eceBins = Array.from({ length: 10 }, (_, index) => ({
    bin: index, lower: index / 10, upper: (index + 1) / 10,
    count: 0, probabilitySum: 0, positiveCount: 0
  }));
  for (const row of rows) {
    if (typeof row.y !== 'number' || ![0, 1].includes(row.y)
        || typeof row.p !== 'number' || !Number.isFinite(row.p) || row.p <= 0 || row.p >= 1
        || typeof row.cluster !== 'string' || !row.cluster) {
      fail('calibration diagnostic rows require binary labels, open-unit probabilities and root clusters',
        'R495_METRIC_INPUT_INVALID');
    }
    const bin = Math.min(9, Math.floor(row.p * 10));
    eceBins[bin].count++;
    eceBins[bin].probabilitySum += row.p;
    eceBins[bin].positiveCount += row.y;
  }
  let ece = 0;
  const reliabilityBins = eceBins.map(bin => {
    if (!bin.count) return {
      bin: bin.bin, lower: bin.lower, upper: bin.upper, count: 0,
      meanProbability: null, observedRate: null
    };
    const meanProbability = bin.probabilitySum / bin.count;
    const observedRate = bin.positiveCount / bin.count;
    ece += bin.count / count * Math.abs(meanProbability - observedRate);
    return {
      bin: bin.bin, lower: bin.lower, upper: bin.upper, count: bin.count,
      meanProbability, observedRate
    };
  });
  let rocAuc = null;
  if (positives > 0 && negatives > 0) {
    const sorted = rows.slice().sort((left, right) => left.p - right.p || left.y - right.y);
    let rank = 1;
    let positiveRankSum = 0;
    for (let start = 0; start < sorted.length;) {
      let end = start + 1;
      while (end < sorted.length && sorted[end].p === sorted[start].p) end++;
      const averageRank = (rank + rank + (end - start) - 1) / 2;
      for (let index = start; index < end; index++) {
        if (sorted[index].y === 1) positiveRankSum += averageRank;
      }
      rank += end - start;
      start = end;
    }
    rocAuc = (positiveRankSum - positives * (positives + 1) / 2) / (positives * negatives);
  }
  const calibrationRegression = fitLogitCalibrationRegression(rows);
  return {
    count, positives, negatives, prevalence,
    brier, brierBaseline, brierSkillScore: brierBaseline > 0 ? 1 - brier / brierBaseline : null,
    logLoss, logLossBaseline, logLossSkillScore: logLossBaseline > 0 ? 1 - logLoss / logLossBaseline : null,
    ece, rocAuc,
    calibrationIntercept: calibrationRegression.intercept,
    calibrationSlope: calibrationRegression.slope,
    calibrationRegressionConverged: calibrationRegression.converged,
    reliabilityBins
  };
}
function fitLogitCalibrationRegression(rows) {
  if (rows.length < 3 || !rows.some(row => row.y === 1) || !rows.some(row => row.y === 0)) {
    return { intercept: null, slope: null, converged: false };
  }
  const values = rows.map(row => ({ x: probabilityLogit(row.p), y: row.y }));
  let intercept = 0;
  let slope = 1;
  let converged = false;
  for (let iteration = 0; iteration < 80; iteration++) {
    let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
    for (const row of values) {
      const p = logisticSigmoid(intercept + slope * row.x);
      const weight = Math.max(1e-12, p * (1 - p));
      const residual = row.y - p;
      g0 += residual;
      g1 += residual * row.x;
      h00 += weight;
      h01 += weight * row.x;
      h11 += weight * row.x * row.x;
    }
    const determinant = h00 * h11 - h01 * h01;
    if (!Number.isFinite(determinant) || determinant <= 1e-12) break;
    const deltaIntercept = (g0 * h11 - g1 * h01) / determinant;
    const deltaSlope = (g1 * h00 - g0 * h01) / determinant;
    if (!Number.isFinite(deltaIntercept) || !Number.isFinite(deltaSlope)) break;
    intercept += deltaIntercept;
    slope += deltaSlope;
    if (Math.abs(deltaIntercept) + Math.abs(deltaSlope) < 1e-8) {
      converged = true;
      break;
    }
  }
  return {
    intercept: Number.isFinite(intercept) ? intercept : null,
    slope: Number.isFinite(slope) ? slope : null,
    converged
  };
}
function percentile(sorted, probability) {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * probability;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const fraction = position - lower;
  return sorted[lower] * (1 - fraction) + sorted[upper] * fraction;
}
function clusterBootstrapIntervals(rows, requestedReplicates = BOOTSTRAP_REPLICATES) {
  const byCluster = new Map();
  for (const row of rows) {
    if (!byCluster.has(row.cluster)) byCluster.set(row.cluster, []);
    byCluster.get(row.cluster).push(row);
  }
  const clusters = [...byCluster.keys()].sort();
  if (clusters.length < 2) {
    return {
      method: 'deterministic_root_cluster_percentile_bootstrap_v1',
      status: 'insufficient_independent_clusters',
      confidenceLevel: 0.95,
      independentRootClusterCount: clusters.length,
      requestedReplicates,
      validReplicates: 0,
      intervals: null
    };
  }
  const seedRows = rows.slice().sort((left, right) =>
    left.cluster.localeCompare(right.cluster) || left.p - right.p || left.y - right.y);
  let state = Number.parseInt(crypto.createHash('sha256')
    .update(JSON.stringify(seedRows)).digest('hex').slice(0, 8), 16) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
  const metrics = {
    brier: [], logLoss: [], ece: [], rocAuc: [], calibrationIntercept: [], calibrationSlope: []
  };
  let validReplicates = 0;
  for (let replicate = 0; replicate < requestedReplicates; replicate++) {
    const sample = [];
    for (let draw = 0; draw < clusters.length; draw++) {
      const cluster = clusters[Math.floor(random() * clusters.length)];
      sample.push(...byCluster.get(cluster));
    }
    const summary = summarizeBinaryPredictionRows(sample);
    if (!Number.isFinite(summary.brier) || !Number.isFinite(summary.logLoss)
        || !Number.isFinite(summary.ece)) continue;
    validReplicates++;
    for (const key of Object.keys(metrics)) {
      if (Number.isFinite(summary[key])) metrics[key].push(summary[key]);
    }
  }
  const minimumValid = Math.ceil(requestedReplicates * 0.8);
  const intervals = {};
  for (const key of Object.keys(metrics)) {
    const values = metrics[key].slice().sort((left, right) => left - right);
    intervals[key] = values.length >= minimumValid ? {
      lower: percentile(values, 0.025),
      upper: percentile(values, 0.975),
      validReplicates: values.length
    } : null;
  }
  return {
    method: 'deterministic_root_cluster_percentile_bootstrap_v1',
    status: validReplicates < minimumValid ? 'insufficient_valid_replicates'
      : clusters.length < 10 ? 'low_cluster_count' : 'available',
    confidenceLevel: 0.95,
    independentRootClusterCount: clusters.length,
    requestedReplicates,
    validReplicates,
    intervals
  };
}
function summarizeOofPredictions(rows, calibration, Stack) {
  const rawRows = rows.map(row => ({
    cluster: row.cluster,
    y: row.y,
    p: logisticSigmoid(row.x)
  }));
  const calibratedRows = rows.map((row, index) => ({
    cluster: row.cluster,
    y: row.y,
    p: applyCalibration(rawRows[index].p, calibration)
  }));
  const raw = summarizeBinaryPredictionRows(rawRows);
  const calibrated = summarizeBinaryPredictionRows(calibratedRows);
  return {
    metricScope: 'crossfit_out_of_fold_calibration_fit_rows_descriptive_only_not_independent_holdout_evaluation',
    outcomeCounts: {
      total: rows.length,
      decisive: rows.length,
      policySideWins: rows.filter(row => row.y === 1).length,
      opponentSideWins: rows.filter(row => row.y === 0).length,
      drawRowsExcluded: true
    },
    raw: {
      ...raw,
      clusterBootstrap: clusterBootstrapIntervals(rawRows)
    },
    calibrated: {
      ...calibrated,
      clusterBootstrap: clusterBootstrapIntervals(calibratedRows)
    },
    calibrationSkill: {
      brierSkillScore: calibrated.brierSkillScore,
      logLossSkillScore: calibrated.logLossSkillScore,
      interpretation: 'descriptive_vs_constant_prevalence_baseline_not_independent_confirmation'
    }
  };
}
function buildOutOfFoldDiagnostics(model, calibration, rollouts, Stack) {
  const assignments = validateFoldAssignments(calibration, rollouts, Stack);
  const foldByCluster = new Map(assignments.map(row => [row.cluster, row.foldIndex]));
  const foldReports = [];
  const outOfFold = [];
  for (let foldIndex = 0; foldIndex < 4; foldIndex++) {
    const heldClusters = new Set(assignments.filter(row => row.foldIndex === foldIndex)
      .map(row => row.cluster));
    const fitRows = rollouts.filter(row => !heldClusters.has(row.initialStateCluster));
    const heldRows = rollouts.filter(row => heldClusters.has(row.initialStateCluster));
    const floorReport = meetsWprFitFloors(fitRows);
    if (!Object.values(floorReport).filter(value => typeof value === 'boolean').every(Boolean)) {
      fail('R369 fold ' + foldIndex + ' no longer meets its locked fit-side WPR floors',
        'R495_FOLD_FIT_FLOOR_NOT_MET');
    }
    const foldModel = Stack.Learning.trainWpr({
      ...model.trainerOptions,
      rollouts: fitRows,
      featureNames: model.featureNames,
      policyId: model.policyId,
      policyVersion: model.policyVersion,
      policyConfigSha256: model.policyConfigSha256
    });
    const foldRows = [];
    for (const row of heldRows) {
      if (row.outcome === 'draw') continue;
      const probability = Stack.Learning.predictWpr(foldModel, row.features);
      const oofRow = {
        cluster: row.initialStateCluster,
        x: probabilityLogit(probability),
        y: row.outcome === 'ally' ? 1 : 0
      };
      outOfFold.push(oofRow);
      foldRows.push(oofRow);
    }
    foldReports.push({
      foldIndex,
      fitClusters: [...new Set(fitRows.map(row => row.initialStateCluster))].sort(),
      fitRootCount: new Set(fitRows.map(row => row.initialStateCluster)).size,
      fitFloors: floorReport,
      heldOutClusters: [...heldClusters].sort(),
      heldOutRootCount: heldClusters.size,
      heldOutRolloutCount: heldRows.length,
      heldOutDecisiveRolloutCount: heldRows.filter(row => row.outcome !== 'draw').length,
      heldOutPolicySideWins: heldRows.filter(row => row.outcome === 'ally').length,
      heldOutOpponentSideWins: heldRows.filter(row => row.outcome === 'enemy').length,
      heldOutOofRowCount: foldRows.length,
      heldOutStatus: foldRows.length ? 'oof_predictions_generated' : 'no_decisive_held_out_rows'
    });
  }
  if (Stack.Learning.digest(outOfFold) !== calibration.outOfFoldSha256
      || outOfFold.length !== calibration.outOfFoldCount) {
    fail('R369 OOF predictions do not reproduce the frozen calibration digest/count',
      'R495_OOF_DIGEST_MISMATCH');
  }
  const outcomeCounts = {
    total: outOfFold.length,
    positive: outOfFold.filter(row => row.y === 1).length,
    negative: outOfFold.filter(row => row.y === 0).length
  };
  if (outcomeCounts.total < 20 || outcomeCounts.positive < 1 || outcomeCounts.negative < 1) {
    fail('combined cross-fit OOF rows do not meet the R369 calibration floor',
      'R495_OOF_FLOOR_NOT_MET');
  }
  const summary = summarizeOofPredictions(outOfFold, calibration, Stack);
  return { foldReports, outOfFoldSha256: calibration.outOfFoldSha256, outOfFoldCount: outOfFold.length,
    outcomeCounts, metrics: summary };
}
function calibratePolicyGroup(record, selectedGroupReceipt, trainingRows, calibrationRows,
  cell, providerIdentity, Stack) {
  const expected = record.plan.policyIdentity;
  const trainingReport = validateTrainingRows(trainingRows, { source: cell.trainingSource }, cell,
    expected, providerIdentity, Stack);
  const rootsByCluster = cell.rootsByCluster;
  const calibrationReport = validatePolicyRollouts(calibrationRows, expected, rootsByCluster,
    cell, providerIdentity, Stack, 'calibration');
  const floors = summarizeCalibrationFloors(trainingRows, calibrationRows,
    trainingRows.concat(calibrationRows), Stack);
  if (!floors.clusterCounts.trainingCalibrationDisjoint
      || !floors.clusterCounts.trainingCalibrationRootHashesDisjoint
      || floors.clusterCounts.training !== 12 || floors.clusterCounts.calibration !== 12
      || floors.clusterCounts.combined !== 24) {
    fail('R495 requires twelve disjoint training and twelve calibration root clusters',
      'R495_ROOT_PARTITION_OVERLAP');
  }
  if (!floors.combined.completeRollouts || !floors.combined.decisiveRollouts
      || !floors.combined.independentClusters || !floors.combined.decisiveClusters
      || !floors.combined.bothOutcomes) {
    return {
      disposition: 'NOT_QUALIFIED_COMBINED_WPR_FLOOR_NOT_MET',
      blocker: ['COMBINED_TRAINING_CALIBRATION_WPR_FLOOR_NOT_MET'],
      floors,
      trainingRootCount: trainingReport.rootClusterCount,
      calibrationRootCount: calibrationReport.rootClusterCount,
      calibrationRolloutSha256: Stack.Learning.digest(calibrationRows),
      selectedCandidate: {
        candidateId: record.plan.selectedCandidateId,
        candidateSha256: record.plan.selectedCandidateSha256,
        trainingModelSha256: record.plan.selectedTrainingModelSha256
      }
    };
  }
  const selectedModel = record.selectedModel;
  const combinedRows = trainingRows.concat(calibrationRows);
  const model = Stack.Learning.trainWpr({
    ...record.plan.trainerOptions,
    rollouts: combinedRows,
    featureNames: selectedModel.featureNames,
    policyId: expected.id,
    policyVersion: expected.version,
    policyConfigSha256: expected.configSha256
  });
  Stack.Learning.validateWprModel(model);
  if (model.trainingRowsSha256 !== Stack.Learning.digest(combinedRows)
      || model.trainingInitialStateClusters.length !== 24
      || model.trainingInitialStateHashes.length !== 24
      || model.modelSha256 === selectedModel.modelSha256) {
    fail('R495 combined WPR model does not bind the exact 24 training+calibration root rows',
      'R495_COMBINED_MODEL_BINDING_MISMATCH');
  }
  const method = Stack.Pipeline.resolveWprCalibrationMethod(cell.matchMode);
  const calibration = Stack.Pipeline.fitCrossFittedWprCalibration({
    model,
    rollouts: combinedRows,
    featureNames: model.featureNames,
    policy: expected,
    trainingOptions: model.trainerOptions,
    method
  });
  Stack.Pipeline.validateWprCalibrationArtifact(calibration);
  Stack.Pipeline.validateWprCalibrationModelBinding({ model, calibration });
  const oofDiagnostics = buildOutOfFoldDiagnostics(model, calibration, combinedRows, Stack);
  return {
    disposition: 'CROSS_FITTED_CALIBRATION_COMPLETED_DEVELOPMENT_ONLY',
    blocker: [],
    floors,
    trainingRolloutCount: trainingRows.length,
    trainingRolloutSha256: Stack.Learning.digest(trainingRows),
    trainingRootCount: trainingReport.rootClusterCount,
    calibrationRolloutCount: calibrationRows.length,
    calibrationRolloutSha256: Stack.Learning.digest(calibrationRows),
    calibrationRootCount: calibrationReport.rootClusterCount,
    combinedRolloutCount: combinedRows.length,
    combinedRolloutSha256: model.trainingRowsSha256,
    combinedModel: model,
    calibration,
    foldReports: oofDiagnostics.foldReports,
    outOfFold: {
      count: oofDiagnostics.outOfFoldCount,
      sha256: oofDiagnostics.outOfFoldSha256,
      outcomeCounts: oofDiagnostics.outcomeCounts,
      metrics: oofDiagnostics.metrics
    },
    selectedCandidate: {
      candidateId: record.plan.selectedCandidateId,
      candidateSha256: record.plan.selectedCandidateSha256,
      selectedTrainingModelSha256: record.plan.selectedTrainingModelSha256,
      trainerOptions: record.plan.trainerOptions
    },
    qualification: 'development_cross_fitted_calibration_only_not_qualified'
  };
}
function readOwnTerminalDiagnosticField(record, key) {
  if (!isRecord(record)) return { valid: false, present: false };
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch (_reflectionError) {
    return { valid: false, present: false };
  }
  if (!descriptor) return { valid: true, present: false };
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { valid: false, present: true };
  }
  return { valid: true, present: true, value: descriptor.value };
}

function projectTerminalBlockerDiagnostic(value) {
  const schema = readOwnTerminalDiagnosticField(value, 'schema');
  const disposition = readOwnTerminalDiagnosticField(value, 'disposition');
  const outcomeEntry = readOwnTerminalDiagnosticField(value, 'outcome');
  if (![schema, disposition, outcomeEntry].every(row => row.valid && row.present)) return null;
  if (schema.value !== 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1'
      || disposition.value !== 'unknown_terminal_outcome_not_scored') return null;
  const winnerSide = readOwnTerminalDiagnosticField(outcomeEntry.value, 'winnerSide');
  const draw = readOwnTerminalDiagnosticField(outcomeEntry.value, 'draw');
  const outcomeKnown = readOwnTerminalDiagnosticField(outcomeEntry.value, 'outcomeKnown');
  if (![winnerSide, draw, outcomeKnown].every(row => row.valid && row.present)
      || winnerSide.value !== null || draw.value !== null || outcomeKnown.value !== false) return null;

  const projected = {
    schema: schema.value,
    disposition: disposition.value,
    outcome: { winnerSide: null, draw: null, outcomeKnown: false }
  };
  const reason = readOwnTerminalDiagnosticField(value, 'terminalReason');
  if (reason.valid && reason.present && typeof reason.value === 'string'
      && reason.value.length > 0 && reason.value.length <= 128) {
    projected.terminalReason = reason.value;
  }
  const actionCount = readOwnTerminalDiagnosticField(value, 'actionCount');
  if (actionCount.valid && actionCount.present
      && Number.isSafeInteger(actionCount.value) && actionCount.value >= 0) {
    projected.actionCount = actionCount.value;
  }
  const aliveEntry = readOwnTerminalDiagnosticField(value, 'aliveBySide');
  if (aliveEntry.valid && aliveEntry.present && isRecord(aliveEntry.value)) {
    const ally = readOwnTerminalDiagnosticField(aliveEntry.value, 'ally');
    const enemy = readOwnTerminalDiagnosticField(aliveEntry.value, 'enemy');
    if ([ally, enemy].every(row => row.valid && row.present)
        && Number.isSafeInteger(ally.value) && ally.value >= 0
        && Number.isSafeInteger(enemy.value) && enemy.value >= 0) {
      projected.aliveBySide = { ally: ally.value, enemy: enemy.value };
    }
  }
  return projected;
}

function summarizeBlockedMatches(blockedMatches) {
  if (!Array.isArray(blockedMatches)) {
    fail('self-play blocked-match diagnostics must be an array', 'R495_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
  }
  const entries = blockedMatches.map(row => {
    if (!isRecord(row)) {
      fail('self-play blocked-match diagnostic must be an object', 'R495_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
    }
    const requiredTextFields = ['scenarioId', 'initialStateCluster', 'code', 'message'];
    if (requiredTextFields.some(key =>
      typeof row[key] !== 'string' || row[key].trim().length === 0)) {
      fail('self-play blocked-match diagnostic is missing a required identity or reason field',
        'R495_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
    }
    const entry = {
      scenarioId: row.scenarioId,
      initialStateCluster: row.initialStateCluster,
      code: row.code,
      message: row.message
    };
    const terminalEntry = readOwnTerminalDiagnosticField(row, 'terminalDiagnostic');
    if (!terminalEntry.valid) {
      fail('self-play terminal blocker diagnostic must use own data properties',
        'R495_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
    }
    if (terminalEntry.present) {
      const terminalDiagnostic = projectTerminalBlockerDiagnostic(terminalEntry.value);
      if (!terminalDiagnostic) {
        fail('self-play terminal blocker diagnostic has an invalid unknown-outcome tuple',
          'R495_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
      }
      entry.terminalDiagnostic = terminalDiagnostic;
    }
    return entry;
  }).sort((left, right) =>
    left.code.localeCompare(right.code)
      || left.initialStateCluster.localeCompare(right.initialStateCluster)
      || left.scenarioId.localeCompare(right.scenarioId));
  const reasonCounts = {};
  for (const entry of entries) {
    reasonCounts[entry.code] = (reasonCounts[entry.code] || 0) + 1;
  }
  return {
    count: entries.length,
    reasonCounts,
    entries
  };
}
function executeCalibration(training, lock, selectionPlan, selectionReceipt, plan, marker,
  outputPath, api, Stack = loadModules()) {
  const frozenPlan = validateCalibrationPlan(plan, training, lock, selectionPlan, selectionReceipt, Stack);
  validateAttemptMarker(marker, frozenPlan, Stack);
  const output = path.resolve(outputPath);
  if (fs.existsSync(output)) {
    fail('calibration receipt path already exists; the one-shot stage cannot be overwritten',
      'R495_ALREADY_EXECUTED');
  }
  const selection = selectedGroupRecords(training, lock, selectionPlan, selectionReceipt, Stack);
  const providerIdentity = providerIdentityFromLock(lock);
  const activeCells = buildCalibrationCells(training, lock, selectionReceipt, selection, Stack);
  const calibrationSeeds = Stack.RootSource.getSeedManifest(ROOT_GENERATOR_VERSION).seeds
    .filter(row => row.splitPartition === 'calibration')
    .sort((left, right) => left.seedId.localeCompare(right.seedId));
  if (calibrationSeeds.length !== 12
      || !same(calibrationSeeds.map(row => row.seedId), frozenPlan.calibrationSeedIds, Stack)) {
    fail('R495 calibration seed IDs changed after immutable plan freeze', 'R495_SEED_SET_CHANGED');
  }
  const rootBundle = makeCalibrationRootBundle(calibrationSeeds, activeCells, training,
    selectionReceipt, Stack);
  const featureProvider = Stack.SelfPlay.resolveRegisteredRolloutFeatureProvider(PROVIDER_ID);
  if (!featureProvider || featureProvider.id !== providerIdentity.id
      || featureProvider.version !== providerIdentity.version
      || featureProvider.configSha256 !== providerIdentity.configSha256
      || featureProvider.sourceSha256 !== providerIdentity.sourceSha256) {
    fail('R273 runtime WPR provider differs from the immutable training preregistration',
      'R495_FEATURE_PROVIDER_MISMATCH');
  }
  const trainingCellsByKey = new Map(training.cells.map(cell => [
    normalizeCellKey(cell.populationId, cell.matchMode), cell
  ]));
  const recordsByCell = new Map();
  for (const record of selection.records) {
    if (!recordsByCell.has(record.plan.cellKey)) recordsByCell.set(record.plan.cellKey, []);
    recordsByCell.get(record.plan.cellKey).push(record);
  }
  const receiptCells = [];
  const activeCellsByKey = new Map(activeCells.map(cell => [cell.key, cell]));
  for (const cellSummary of frozenPlan.cells) {
    const activeCell = activeCellsByKey.get(cellSummary.cellKey);
    const records = recordsByCell.get(cellSummary.cellKey) || [];
    if (!activeCell || !records.length) {
      receiptCells.push({
        cellKey: cellSummary.cellKey,
        populationId: cellSummary.populationId,
        matchMode: cellSummary.matchMode,
        disposition: 'NOT_RUN_NO_SELECTED_DEVELOPMENT_CANDIDATE',
        calibrationRootCount: 0,
        tournament: {
          scheduledPairCount: 0, completedPairCount: 0, blockedPairCount: 0,
          blockedReasonCounts: {}, blockedMatches: []
        },
        policyGroups: cellSummary.policyGroups
      });
      continue;
    }
    const scenarios = rootBundle.scenariosByCell.get(activeCell.key) || [];
    if (scenarios.length !== 12 || scenarios.some(row => row.splitPartition !== 'calibration')) {
      fail('active calibration cell does not contain exactly twelve calibration scenarios',
        'R495_CALIBRATION_SCENARIO_COUNT_INVALID');
    }
    const runtime = buildCellRuntime(Stack, api, scenarios);
    const tournament = Stack.SelfPlay.runSelfPlayTournament({
      scenarios,
      policies: { A: activeCell.policies.policyA, B: activeCell.policies.policyB },
      legalActionsProvider: runtime.legalActionsProvider,
      legalActionProviderId: runtime.offlineProvider.providerId,
      legalActionProviderConfigHash: runtime.offlineProvider.providerConfigSha256,
      rolloutFeatureProvider: featureProvider.provider,
      rolloutFeatureProviderIdentity: providerIdentity,
      maxPlies: lock.budgets.selfPlay.maxPlies,
      maxPairs: lock.budgets.selfPlay.maxPairs
    });
    const rootsByCluster = new Map(scenarios.map(scenario => [scenario.initialStateCluster, {
      splitPartition: scenario.splitPartition,
      initialStateSha256: scenario.initialStateSha256,
      sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
      sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
      populationRootReceiptSha256: scenario.populationRootReceiptSha256
    }]));
    const blockedDiagnostics = summarizeBlockedMatches(tournament.blockedMatches);
    const completeTournament = tournament.pairs.length === 12
      && blockedDiagnostics.count === 0
      && tournament.pairs.every(pair => pair.games?.length === 2);
    const policyResults = [];
    for (const record of records) {
      const trainingCell = trainingCellsByKey.get(cellSummary.cellKey);
      const modelEntry = trainingCell?.wpr?.[record.plan.policyKey];
      if (!modelEntry || !Array.isArray(modelEntry.rollouts)) {
        fail('training receipt is missing the selected policy-bound WPR rows', 'R495_TRAINING_POLICY_ROWS_MISSING');
      }
      const expectedPolicy = record.plan.policyIdentity;
      const trainingCheck = validateTrainingRows(modelEntry.rollouts, training, {
        populationId: cellSummary.populationId,
        matchMode: cellSummary.matchMode,
        populationContract: activeCell.populationContract,
        trainingSource: training.source
      }, expectedPolicy, providerIdentity, Stack);
      const calibrationRows = tournament.rolloutsByPolicy?.[record.plan.policyKey] || [];
      const calibrationCheck = validatePolicyRollouts(calibrationRows, expectedPolicy,
        rootsByCluster, {
          populationId: cellSummary.populationId,
          matchMode: cellSummary.matchMode,
          populationContract: activeCell.populationContract
        }, providerIdentity, Stack, 'calibration');
      if (!completeTournament || calibrationCheck.rootClusterCount !== 12) {
        policyResults.push({
          cellKey: cellSummary.cellKey,
          populationId: cellSummary.populationId,
          matchMode: cellSummary.matchMode,
          policyKey: record.plan.policyKey,
          policyIdentity: record.plan.policyIdentity,
          disposition: 'NOT_QUALIFIED_INCOMPLETE_CALIBRATION_TOURNAMENT',
          blocker: blockedDiagnostics.count
            ? [...new Set(blockedDiagnostics.entries.map(row => row.code))]
            : ['CALIBRATION_TOURNAMENT_DID_NOT_COMPLETE_ALL_TWELVE_ROOT_PAIRS'],
          tournament: {
            scheduledPairCount: tournament.pairs.length + tournament.blockedMatches.length,
            completedPairCount: tournament.pairs.length,
            blockedPairCount: tournament.blockedMatches.length
          },
          calibrationRootCount: calibrationCheck.rootClusterCount,
          calibrationRolloutCount: calibrationRows.length,
          calibrationRolloutSha256: Stack.Learning.digest(calibrationRows),
          trainingRootCount: trainingCheck.rootClusterCount,
          trainingRolloutSha256: Stack.Learning.digest(modelEntry.rollouts)
        });
        continue;
      }
      const result = calibratePolicyGroup(record, null, modelEntry.rollouts, calibrationRows, {
        populationId: cellSummary.populationId,
        matchMode: cellSummary.matchMode,
        populationContract: activeCell.populationContract,
        trainingSource: training.source,
        rootsByCluster
      }, providerIdentity, Stack);
      policyResults.push(Object.assign({
        cellKey: cellSummary.cellKey,
        populationId: cellSummary.populationId,
        matchMode: cellSummary.matchMode,
        policyKey: record.plan.policyKey,
        policyDirection: record.plan.policyIdentity.id === activeCell.policies.policyA.id ? 'A' : 'B',
        policyIdentity: record.plan.policyIdentity,
        populationContractSha256: activeCell.populationContract.sha256,
        opponentPolicyIdentity: policyIdentity(
          record.plan.policyIdentity.id === activeCell.policies.policyA.id
            ? activeCell.policies.policyB : activeCell.policies.policyA
        ),
        tournament: {
          scheduledPairCount: tournament.pairs.length + tournament.blockedMatches.length,
          completedPairCount: tournament.pairs.length,
          blockedPairCount: tournament.blockedMatches.length
        }
      }, result));
    }
    receiptCells.push({
      cellKey: cellSummary.cellKey,
      populationId: cellSummary.populationId,
      matchMode: cellSummary.matchMode,
      disposition: policyResults.some(row => row.disposition === 'CROSS_FITTED_CALIBRATION_COMPLETED_DEVELOPMENT_ONLY')
        ? 'CALIBRATION_COMPLETED_WITH_DEVELOPMENT_CANDIDATES'
        : 'NOT_QUALIFIED_OR_NOT_RUN',
      calibrationRootCount: 12,
      calibrationRootClusters: scenarios.map(row => row.initialStateCluster).sort(),
      calibrationRootManifestCell: rootBundle.rootClusterManifest.cells.find(row => row.cellKey === cellSummary.cellKey),
      tournament: {
        scheduledPairCount: tournament.pairs.length + blockedDiagnostics.count,
        completedPairCount: tournament.pairs.length,
        blockedPairCount: blockedDiagnostics.count,
        blockedReasonCounts: blockedDiagnostics.reasonCounts,
        blockedMatches: blockedDiagnostics.entries
      },
      policyGroups: policyResults
    });
  }
  const completedGroups = receiptCells.flatMap(cell => cell.policyGroups || [])
    .filter(group => group.disposition === 'CROSS_FITTED_CALIBRATION_COMPLETED_DEVELOPMENT_ONLY');
  const receiptCore = {
    schema: RECEIPT_SCHEMA,
    planSha256: frozenPlan.planSha256,
    trainingReceiptSha256: frozenPlan.trainingReceiptSha256,
    trainingLockSha256: frozenPlan.trainingLockSha256,
    trainingLockIdentitySha256: frozenPlan.trainingLockIdentitySha256,
    trainingSourceCommit: frozenPlan.trainingSourceCommit,
    selectionPlanSha256: frozenPlan.selectionPlanSha256,
    selectionReceiptSha256: frozenPlan.selectionReceiptSha256,
    selectionRunnerCommit: frozenPlan.selectionRunnerCommit,
    calibrationRunnerSourceSha256: crypto.createHash('sha256')
      .update(fs.readFileSync(__filename)).digest('hex'),
    evidenceClassification: 'engine_self_play_cross_fitted_wpr_calibration_development',
    qualificationEligible: false,
    actionSelectionQualified: false,
    actionSubmissionEnabled: false,
    trainingPartitionAccessed: true,
    modelSelectionPartitionConsumedUpstream: true,
    calibrationPartitionAccessed: true,
    finalTestPartitionAccessed: false,
    finalTestRootGenerationCount: 0,
    finalTestRootReadCount: 0,
    trainingRootCount: 12,
    modelSelectionRootCount: 12,
    calibrationSeedCount: 12,
    calibrationSourceRootCount: 12,
    calibrationPopulationRootCount: rootBundle.rootClusterManifest.populationRootCount,
    calibrationRootManifest: rootBundle.rootClusterManifest,
    sourceRootReceiptRegistrySha256: rootBundle.rootClusterManifest.sourceRootRegistrySha256,
    populationRootReceiptRegistrySha256: rootBundle.rootClusterManifest.populationRootReceiptRegistrySha256,
    selectedCandidateCount: frozenPlan.selectedPolicyGroupCount,
    completedCalibrationGroupCount: completedGroups.length,
    providerIdentity,
    cells: receiptCells,
    qualification: 'development_calibration_only_not_model_confirmation_or_action_selection_qualification'
  };
  const receipt = Object.assign({}, receiptCore, {
    receiptSha256: Stack.Learning.digest(receiptCore)
  });
  writeJsonExclusive(output, receipt, 'R495_ALREADY_EXECUTED');
  return receipt;
}
function prepareAndWritePlan(args) {
  const Stack = loadModules();
  const training = readJson(args.training, 'training receipt');
  const lock = readJson(args.preregistration, 'training preregistration');
  const selectionPlan = readJson(args.selectionPlan, 'R494 frozen selection plan');
  const selectionReceipt = readJson(args.selectionReceipt, 'R494 selection receipt');
  const plan = buildCalibrationPlan(training, lock, selectionPlan, selectionReceipt, Stack);
  writeJsonExclusive(args.planOutput, plan, 'R495_PLAN_ALREADY_EXISTS');
  return plan;
}
function reserveAndWriteMarker(args) {
  const Stack = loadModules();
  const training = readJson(args.training, 'training receipt');
  const lock = readJson(args.preregistration, 'training preregistration');
  const selectionPlan = readJson(args.selectionPlan, 'R494 frozen selection plan');
  const selectionReceipt = readJson(args.selectionReceipt, 'R494 selection receipt');
  const plan = readJson(args.plan, 'frozen R495 calibration plan');
  const validated = validateCalibrationPlan(plan, training, lock, selectionPlan, selectionReceipt, Stack);
  return reserveCalibrationAttempt(validated, args.attemptMarker, Stack);
}
function reserveAndExecute(args) {
  const Stack = loadModules();
  const training = readJson(args.training, 'training receipt');
  const lock = readJson(args.preregistration, 'training preregistration');
  const selectionPlan = readJson(args.selectionPlan, 'R494 frozen selection plan');
  const selectionReceipt = readJson(args.selectionReceipt, 'R494 selection receipt');
  const plan = readJson(args.plan, 'frozen R495 calibration plan');
  const marker = readJson(args.attemptMarker, 'R495 calibration attempt marker');
  const api = require(path.join(ROOT, 'dist/veyra-headless-runtime-r508.cjs'));
  return executeCalibration(training, lock, selectionPlan, selectionReceipt, plan, marker,
    args.output, api, Stack);
}
function parseArgs(argv) {
  const options = { preparePlan: false, reserve: false, execute: false };
  const keys = new Map([
    ['--training', 'training'],
    ['--preregistration', 'preregistration'],
    ['--selection-plan', 'selectionPlan'],
    ['--selection-receipt', 'selectionReceipt'],
    ['--plan', 'plan'],
    ['--plan-output', 'planOutput'],
    ['--attempt-marker', 'attemptMarker'],
    ['--output', 'output']
  ]);
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--prepare-plan') options.preparePlan = true;
    else if (arg === '--reserve') options.reserve = true;
    else if (arg === '--execute') options.execute = true;
    else if (keys.has(arg)) {
      const name = keys.get(arg);
      options[name] = argv[++index];
      if (!options[name]) fail(arg + ' requires a path', 'R495_ARGUMENT_INVALID');
    } else {
      fail('unsupported command-line option: ' + arg, 'R495_ARGUMENT_INVALID');
    }
  }
  if ([options.preparePlan, options.reserve, options.execute].filter(Boolean).length !== 1) {
    fail('exactly one of --prepare-plan, --reserve or --execute is required', 'R495_ARGUMENT_INVALID');
  }
  const common = ['training', 'preregistration', 'selectionPlan', 'selectionReceipt'];
  if (common.some(key => !options[key])) fail('upstream #487/#488/#494 artifact paths are required', 'R495_ARGUMENT_INVALID');
  if (options.preparePlan && !options.planOutput) fail('--prepare-plan requires --plan-output', 'R495_ARGUMENT_INVALID');
  if (options.reserve && (!options.plan || !options.attemptMarker)) fail('--reserve requires --plan and --attempt-marker', 'R495_ARGUMENT_INVALID');
  if (options.execute && (!options.plan || !options.attemptMarker || !options.output)) {
    fail('--execute requires --plan, --attempt-marker and --output', 'R495_ARGUMENT_INVALID');
  }
  return options;
}
function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.preparePlan) return prepareAndWritePlan(options);
  if (options.reserve) return reserveAndWriteMarker(options);
  return reserveAndExecute(options);
}

module.exports = Object.freeze({
  PLAN_SCHEMA, ATTEMPT_SCHEMA, RECEIPT_SCHEMA, CALIBRATION_ONCE_TAG,
  loadModules, validateCalibrationSeedInventory, validateUpstreamRootClusterPartitions,
  countOutcomes, meetsWprFitFloors, summarizeBlockedMatches,
  selectedGroupRecords, validateTrainingRows, validateTrainingModelClusterCoverage,
  validateSelectedTrainingCoverage, validateFrozenSelectionPlan,
  buildCalibrationPlan, validateCalibrationPlan,
  reserveCalibrationAttempt, validateAttemptMarker, makeCalibrationRootBundle,
  validatePolicyRollouts, validateFoldAssignments, summarizeBinaryPredictionRows,
  fitLogitCalibrationRegression, clusterBootstrapIntervals, applyCalibration,
  buildOutOfFoldDiagnostics, calibratePolicyGroup, executeCalibration,
  parseArgs, main
});

if (require.main === module) {
  try {
    const result = main();
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    process.stderr.write(JSON.stringify({
      ok: false,
      code: typeof error.code === 'string' ? error.code : 'R495_UNHANDLED_ERROR',
      message: error.message
    }) + '\n');
    process.exitCode = 1;
  }
}
