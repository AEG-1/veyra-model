'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(process.env.VEYRA_SELECTION_SOURCE_ROOT || path.resolve(__dirname, '..'));
const REQUESTED_PROTOCOL_VERSION = process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION || 'r557.3';
if (!['r557.3', 'r557.4'].includes(REQUESTED_PROTOCOL_VERSION)) {
  throw new TypeError('unsupported Stage D selection root protocol: ' + REQUESTED_PROTOCOL_VERSION);
}
const ROOT_GENERATOR_VERSION = REQUESTED_PROTOCOL_VERSION;
const IS_R557_V4 = ROOT_GENERATOR_VERSION === 'r557.4';
const TRAINING_ROOT_COUNT = IS_R557_V4 ? 20 : 12;
const MANIFEST_SEED_COUNT = IS_R557_V4 ? 56 : 48;
const TRAINING_RECEIPT_SCHEMA = IS_R557_V4
  ? 'veyra.plan07.stage_d.training_run.r557_v4.v1'
  : 'veyra.plan07.stage_d.training_run.r557_v3.v1';
const TRAINING_LOCK_SCHEMA = IS_R557_V4
  ? 'veyra.plan07.stage_d.training_run_lock.r557_v4.v1'
  : 'veyra.plan07.stage_d.training_run_lock.r557_v3.v2';
const PLAN_SCHEMA = IS_R557_V4
  ? 'veyra.plan07.stage_d.model_selection_plan.r494_v4.v2'
  : 'veyra.plan07.stage_d.model_selection_plan.r494.v1';
const ATTEMPT_SCHEMA = IS_R557_V4
  ? 'veyra.plan07.stage_d.model_selection_attempt.r494_v4.v1'
  : 'veyra.plan07.stage_d.model_selection_attempt.r494.v1';
const RECEIPT_SCHEMA = IS_R557_V4
  ? 'veyra.plan07.stage_d.model_selection_receipt.r494_v4.v2'
  : 'veyra.plan07.stage_d.model_selection_receipt.r494.v1';
const PRESELECTION_GATE_SCHEMA = 'veyra.plan07.stage_d.preselection_gate.r494_v4.v2';
const PROVIDER_ID = 'veyra-public-state-win-features';
const POPULATIONS = Object.freeze([
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
]);
const MODES = Object.freeze(['1v1', '5v5']);
const CANDIDATE_LAMBDAS = Object.freeze([0.003, 0.01, 0.03]);
const SELF_PLAY_MAX_PAIRS = 12;
const SELF_PLAY_MAX_PLIES = 160;
const MIN_DECISIVE_ROLLOUTS = 20;
const MIN_DECISIVE_CLUSTERS = 5;
const MIN_V4_TRAINING_SOURCE_CLUSTERS = 12;
const R557_V4_SELECTION_AUTHORIZATION_BY_PLAN = new WeakMap();

function fail(message, code) {
  const error = new Error(message);
  error.code = code || 'R494_MODEL_SELECTION_INVALID';
  throw error;
}
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}
function digestFile(filePath) {
  return sha256(fs.readFileSync(filePath));
}
function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (!isRecord(value)) return JSON.stringify(value);
  return '{' + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
}
function digest(value) {
  return sha256(Buffer.from(stable(value), 'utf8'));
}
function same(left, right) {
  return digest(left) === digest(right);
}
function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    fail(label + ' must be a nonempty string', 'R494_MODEL_SELECTION_IDENTITY_INVALID');
  }
  return value.trim();
}
function requireSha(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail(label + ' must be a SHA-256 digest', 'R494_MODEL_SELECTION_IDENTITY_INVALID');
  }
  return value.toLowerCase();
}
function readJson(filePath, label) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    fail(label + ' file does not exist: ' + resolved, 'R494_MODEL_SELECTION_INPUT_MISSING');
  }
  try {
    return JSON.parse(fs.readFileSync(resolved, 'utf8'));
  } catch (_error) {
    fail(label + ' file is not valid JSON', 'R494_MODEL_SELECTION_INPUT_INVALID');
  }
}
function writeJsonExclusive(filePath, value, code) {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  let fd;
  try {
    fd = fs.openSync(resolved, 'wx', 0o600);
    fs.writeFileSync(fd, JSON.stringify(value, null, 2) + '\n', 'utf8');
    fs.fsyncSync(fd);
  } catch (error) {
    if (error && error.code === 'EEXIST') {
      fail('refusing to overwrite an immutable Stage D selection artifact: ' + resolved,
        code || 'R494_MODEL_SELECTION_ALREADY_EXISTS');
    }
    throw error;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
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
  return Object.freeze({
    Learning, R419, RootSource, SelfPlay, Counterfactual, GameAI, Hybrid, TurnScheduler, R550
  });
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
      if (typeof selected.handle !== 'string') {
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
function buildDiagnosticLoadoutManifests(api, offlineProvider, scenario) {
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  if (!offlineProvider || typeof offlineProvider.actorLoadoutManifestFactory !== 'function') {
    fail('R501 offline provider does not expose its actor loadout manifest factory',
      'R494_MODEL_SELECTION_PROVIDER_INVALID');
  }
  return scenario.initialState.map(unit => {
    const canonicalKit = skillBook.kits && skillBook.kits[unit.class];
    if (!Array.isArray(canonicalKit) || canonicalKit.length === 0) {
      fail('R557 roster class has no canonical reference kit', 'R494_MODEL_SELECTION_LOADOUT_KIT_MISSING');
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
    'R494_MODEL_SELECTION_INITIAL_ACTOR_MISSING');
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
function createCellLegalActionsProvider(Stack, api, offlineProvider, bindingsByScenarioId) {
  return Stack.R550.createR173LegalActionsProvider({
    runtimeApi: api,
    offlineProvider,
    scenarioBindings: bindingsByScenarioId
  });
}
function providerIdentityFromLock(lock) {
  const row = lock.providers && lock.providers.rolloutFeatures;
  if (!isRecord(row)) fail('training preregistration has no rollout-feature provider identity',
    'R494_MODEL_SELECTION_PROVIDER_IDENTITY_MISSING');
  return {
    schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
    id: requireText(row.id, 'providers.rolloutFeatures.id'),
    version: requireText(row.version, 'providers.rolloutFeatures.version'),
    configSha256: requireSha(row.configSha256, 'providers.rolloutFeatures.configSha256'),
    sourceSha256: requireSha(row.sourceSha256, 'providers.rolloutFeatures.sourceSha256')
  };
}
function normalizeCellKey(populationId, matchMode) {
  return populationId + '::' + matchMode;
}
function verifyTrainingReceipt(training, lock, Stack) {
  if (!isRecord(training) || training.schema !== TRAINING_RECEIPT_SCHEMA) {
    fail('training artifact schema is unsupported', 'R494_MODEL_SELECTION_TRAINING_RECEIPT_INVALID');
  }
  const receiptCore = Object.assign({}, training);
  delete receiptCore.receiptSha256;
  if (requireSha(training.receiptSha256, 'training.receiptSha256') !== Stack.Learning.digest(receiptCore)) {
    fail('training receipt digest does not reproduce the immutable artifact',
      'R494_MODEL_SELECTION_TRAINING_RECEIPT_DIGEST_MISMATCH');
  }
  if (training.runScope !== (IS_R557_V4 ? 'r557_v4_training_partition_only' : 'r557_v3_training_partition_only')
      || training.qualificationEligible !== false
      || training.finalTestAccessed !== false
      || training.calibrationAccessed !== false
      || training.modelSelectionAccessed !== false
      || training.actionSubmissionEnabled !== false) {
    fail('training receipt must be the exact development-only training-partition artifact',
      'R494_MODEL_SELECTION_TRAINING_SCOPE_INVALID');
  }
  const split = training.source && training.source.rootClusterManifest
    && training.source.rootClusterManifest.splitManifest;
  if (!isRecord(training.source) || !isRecord(training.source.rootClusterManifest)
      || training.source.rootClusterManifest.splitPartitionScope !== 'training'
      || training.source.rootCount !== TRAINING_ROOT_COUNT
      || !isRecord(split)
      || split.trainingClusters.length !== TRAINING_ROOT_COUNT
      || split.modelSelectionClusters.length !== 0
      || split.calibrationClusters.length !== 0
      || split.finalTestClusters.length !== 0) {
    fail('training artifact does not prove strict 12-root training-only partition isolation',
      'R494_MODEL_SELECTION_TRAINING_PARTITION_INVALID');
  }
  if (training.trainingLockSha256 !== lock.lockSha256
      || training.trainingLockIdentitySha256 !== lock.identitySha256
      || training.source.seedManifestSha256 !== lock.r557.seedManifestSha256
      || training.source.rootGeneratorVersion !== lock.r557.rootGeneratorVersion) {
    fail('training receipt and preregistration identity do not match exactly',
      'R494_MODEL_SELECTION_UPSTREAM_BINDING_MISMATCH');
  }
  if (!training.candidateCoverage
      || training.candidateCoverage.scope !== 'known_subset_diagnostic'
      || training.candidateCoverage.disposition !== 'NOT_ESTABLISHED_KNOWN_SUBSET_DIAGNOSTIC_ONLY'
      || training.candidateCoverage.receiptSha256 !== null) {
    fail('current known-subset training disposition changed; a present R509 receipt requires a new exact selection plan',
      'R494_MODEL_SELECTION_COVERAGE_SCOPE_CHANGED');
  }
  return true;
}
function validateTrainingRootManifest(training, lock, Stack = loadModules()) {
  const manifest = training?.source?.rootClusterManifest;
  const source = manifest?.source;
  const split = manifest?.splitManifest;
  const requiredSplitFields = ['trainingClusters', 'modelSelectionClusters', 'calibrationClusters', 'finalTestClusters'];
  if (!isRecord(manifest) || manifest.schema !== Stack.RootSource.ROOT_CLUSTER_MANIFEST_SCHEMA
      || manifest.splitPartitionScope !== 'training' || !isRecord(source)
      || source.splitPartitionScope !== 'training' || !isRecord(split)
      || requiredSplitFields.some(key => !Array.isArray(split[key]))) {
    fail('R557.4 training receipt must carry the complete source-backed training-only root manifest',
      'R494_MODEL_SELECTION_TRAINING_ROOT_MANIFEST_INVALID');
  }

  const manifestCore = { ...manifest };
  delete manifestCore.sha256;
  if (Stack.Learning.digest(manifestCore) !== requireSha(manifest.sha256, 'training.rootClusterManifest.sha256')) {
    fail('R557.4 training root manifest digest does not reproduce',
      'R494_MODEL_SELECTION_TRAINING_ROOT_MANIFEST_DIGEST_MISMATCH');
  }
  const splitCore = Object.fromEntries(requiredSplitFields.map(key => [key, split[key]]));
  if (Stack.Learning.digest(splitCore) !== requireSha(split.sha256, 'training.rootClusterManifest.splitManifest.sha256')) {
    fail('R557.4 split manifest digest does not reproduce',
      'R494_MODEL_SELECTION_TRAINING_SPLIT_MANIFEST_DIGEST_MISMATCH');
  }
  const sortedUnique = (values, label) => {
    if (!Array.isArray(values) || values.some(value => typeof value !== 'string' || !value.trim())
        || new Set(values).size !== values.length) {
      fail(label + ' must be a duplicate-free list of nonempty identities',
        'R494_MODEL_SELECTION_TRAINING_ROOT_MANIFEST_INVALID');
    }
    return values.slice().sort();
  };
  const trainingClusters = sortedUnique(split.trainingClusters, 'trainingClusters');
  if (trainingClusters.length !== TRAINING_ROOT_COUNT
      || split.modelSelectionClusters.length !== 0
      || split.calibrationClusters.length !== 0
      || split.finalTestClusters.length !== 0) {
    fail('R557.4 source manifest must contain exactly 20 training clusters and no later-split roots',
      'R494_MODEL_SELECTION_TRAINING_PARTITION_INVALID');
  }

  if (source.rootGeneratorId !== lock.r557.rootGeneratorId
      || source.rootGeneratorVersion !== lock.r557.rootGeneratorVersion
      || source.rootGeneratorConfigSha256 !== lock.r557.rootGeneratorConfigSha256
      || source.seedManifestSha256 !== lock.r557.seedManifestSha256
      || source.simulatorVersion !== Stack.Counterfactual.SIMULATION_VERSION
      || source.seedManifestSha256 !== Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION)) {
    fail('R557.4 training root source identity differs from the exact pinned generator/seed/simulator',
      'R494_MODEL_SELECTION_TRAINING_ROOT_SOURCE_MISMATCH');
  }

  const seedInventory = Stack.RootSource.getTrainingSeedInventory(ROOT_GENERATOR_VERSION);
  if (!isRecord(seedInventory)
      || seedInventory.schema !== 'veyra.plan07.simulator_root_seed_inventory.r557.v4.training.v1'
      || seedInventory.rootGeneratorId !== lock.r557.rootGeneratorId
      || seedInventory.rootGeneratorVersion !== lock.r557.rootGeneratorVersion
      || seedInventory.simulatorVersion !== Stack.Counterfactual.SIMULATION_VERSION
      || seedInventory.seedProtocol !== 'deterministic_no_luck'
      || seedInventory.splitProtocol !== 'frozen_root_cluster_partition_v4'
      || seedInventory.splitPartitionScope !== 'training'
      || seedInventory.seedManifestSha256 !== lock.r557.seedManifestSha256
      || !Array.isArray(seedInventory.seeds)
      || seedInventory.seeds.length !== TRAINING_ROOT_COUNT
      || seedInventory.seeds.some(row => row.splitPartition !== 'training')) {
    fail('R557.4 source API did not return the exact pinned training-only seed inventory',
      'R494_MODEL_SELECTION_TRAINING_SEED_INVENTORY_MISMATCH');
  }
  const trainingSeeds = seedInventory.seeds;
  const expectedSeedIds = sortedUnique(lock.r557.trainingSeedIds, 'lock.r557.trainingSeedIds');
  const seedById = new Map(trainingSeeds.map(row => [row.seedId, row]));
  if (trainingSeeds.length !== TRAINING_ROOT_COUNT
      || expectedSeedIds.length !== TRAINING_ROOT_COUNT
      || !same(trainingSeeds.map(row => row.seedId).sort(), expectedSeedIds)) {
    fail('R557.4 training seed inventory differs from the exact preregistered 20-root set',
      'R494_MODEL_SELECTION_TRAINING_SEED_INVENTORY_MISMATCH');
  }

  const expectedCellKeys = POPULATIONS.flatMap(populationId =>
    MODES.map(matchMode => normalizeCellKey(populationId, matchMode)));
  if (!Array.isArray(manifest.cells) || manifest.cells.length !== expectedCellKeys.length) {
    fail('R557.4 training root manifest must contain exactly the six preregistered population/mode cells',
      'R494_MODEL_SELECTION_TRAINING_ROOT_CELL_MATRIX_INVALID');
  }
  const manifestCells = new Map();
  for (const cell of manifest.cells) {
    const key = normalizeCellKey(cell?.populationId, cell?.matchMode);
    if (!expectedCellKeys.includes(key) || manifestCells.has(key)) {
      fail('R557.4 training root manifest contains an unknown or duplicated population/mode cell',
        'R494_MODEL_SELECTION_TRAINING_ROOT_CELL_MATRIX_INVALID');
    }
    manifestCells.set(key, cell);
  }

  const sourceRootsByIdentity = new Map();
  const sourceRootIdentityByCluster = new Map();
  const seedIdBySourceRootIdentity = new Map();
  const rootsByCell = new Map();
  const sourceRootRegistry = [];
  const populationRootReceiptRegistry = [];
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const cellKey = normalizeCellKey(populationId, matchMode);
      const manifestCell = manifestCells.get(cellKey);
      const lockCell = lock.cells.find(row => row.cellKey === cellKey);
      if (!manifestCell || !lockCell
          || manifestCell.populationContractSha256 !== lockCell.populationContractSha256
          || !Array.isArray(manifestCell.roots)
          || manifestCell.roots.length !== TRAINING_ROOT_COUNT) {
        fail('R557.4 training root cell does not match its exact preregistered population contract/root count: ' + cellKey,
          'R494_MODEL_SELECTION_TRAINING_ROOT_CELL_MISMATCH');
      }

      const rootsByCluster = new Map();
      const identities = new Set();
      const seedIds = new Set();
      const stateClusterByHash = new Map();
      for (const rawRoot of manifestCell.roots) {
        const identitySha256 = requireSha(rawRoot?.sourceRootIdentitySha256,
          cellKey + '.sourceRootIdentitySha256');
        const clusterId = requireSha(rawRoot?.clusterId, cellKey + '.clusterId');
        const initialStateSha256 = requireSha(rawRoot?.initialStateSha256, cellKey + '.initialStateSha256');
        if (identities.has(identitySha256) || rootsByCluster.has(clusterId)) {
          fail('R557.4 training root cell duplicates a source-root or independent-cluster identity: ' + cellKey,
            'R494_MODEL_SELECTION_TRAINING_ROOT_DUPLICATE');
        }
        identities.add(identitySha256);
        const seedId = rawRoot.sourceRootReceipt?.identity?.seedId;
        const seed = seedById.get(seedId);
        if (!seed || seed.splitPartition !== 'training' || seedIds.has(seedId)) {
          fail('R557.4 training root receipt does not bind a unique seed in the pinned training partition: ' + cellKey,
            'R494_MODEL_SELECTION_TRAINING_ROOT_SEED_MISMATCH');
        }
        seedIds.add(seedId);

        const sourceRoot = Stack.RootSource.generateSourceRoot(seedId, {
          rootGeneratorVersion: ROOT_GENERATOR_VERSION,
          seedInventory
        });
        const populationScenario = Stack.RootSource.generatePopulationRoot({
          seedId,
          populationContract: {
            contract: lockCell.populationContract,
            sha256: lockCell.populationContractSha256
          },
          rootGeneratorVersion: ROOT_GENERATOR_VERSION,
          seedInventory
        });
        if (populationScenario.splitPartition !== 'training'
            || sourceRoot.sourceRootIdentitySha256 !== identitySha256
            || sourceRoot.clusterId !== clusterId
            || sourceRoot.sourceRootReceipt.sha256 !== rawRoot.sourceRootReceiptSha256
            || !same(sourceRoot.sourceRootReceipt, rawRoot.sourceRootReceipt)
            || populationScenario.initialStateSha256 !== initialStateSha256
            || populationScenario.initialStateCluster !== clusterId
            || populationScenario.sourceRootIdentitySha256 !== identitySha256
            || populationScenario.sourceRootReceiptSha256 !== rawRoot.sourceRootReceiptSha256
            || populationScenario.populationRootReceiptSha256 !== rawRoot.populationRootReceiptSha256
            || !same(populationScenario.populationRootReceipt, rawRoot.populationRootReceipt)) {
          fail('R557.4 training root receipt or population snapshot does not reproduce from its pinned seed and exact cell contract: ' + cellKey,
            'R494_MODEL_SELECTION_TRAINING_ROOT_RECEIPT_MISMATCH');
        }

        const previousCluster = stateClusterByHash.get(initialStateSha256);
        if (previousCluster !== undefined && previousCluster !== clusterId) {
          fail('identical training initial states cannot be counted as distinct independent source-root clusters',
            'R494_MODEL_SELECTION_TRAINING_ROOT_ALIAS');
        }
        stateClusterByHash.set(initialStateSha256, clusterId);
        const priorIdentityForCluster = sourceRootIdentityByCluster.get(clusterId);
        if (priorIdentityForCluster !== undefined && priorIdentityForCluster !== identitySha256) {
          fail('one training source-root cluster cannot alias multiple pinned source-root identities',
            'R494_MODEL_SELECTION_TRAINING_ROOT_ALIAS');
        }
        const priorSource = sourceRootsByIdentity.get(identitySha256);
        if (priorSource && (priorSource.clusterId !== clusterId
            || priorSource.seedId !== seedId
            || !same(priorSource.sourceRootReceipt, sourceRoot.sourceRootReceipt))) {
          fail('the same source-root identity changed across population/mode cells',
            'R494_MODEL_SELECTION_TRAINING_ROOT_CROSS_CELL_MISMATCH');
        }
        if (priorSource && !same(priorSource.seedEntry, sourceRoot.seedEntry)) {
          fail('the same source-root identity changed its pinned seed entry across cells',
            'R494_MODEL_SELECTION_TRAINING_ROOT_CROSS_CELL_MISMATCH');
        }
        if (!priorSource) {
          sourceRootsByIdentity.set(identitySha256, {
            clusterId,
            seedId,
            seedEntry: sourceRoot.seedEntry,
            sourceRootReceipt: sourceRoot.sourceRootReceipt
          });
        }
        sourceRootIdentityByCluster.set(clusterId, identitySha256);
        seedIdBySourceRootIdentity.set(identitySha256, seedId);
        rootsByCluster.set(clusterId, {
          sourceRootIdentitySha256: identitySha256,
          clusterId,
          initialStateSha256,
          sourceRootReceiptSha256: rawRoot.sourceRootReceiptSha256,
          populationRootReceiptSha256: rawRoot.populationRootReceiptSha256,
          sourceRootReceipt: sourceRoot.sourceRootReceipt,
          populationRootReceipt: populationScenario.populationRootReceipt,
          initialStateSnapshot: populationScenario.initialState,
          syntheticOnly: populationScenario.syntheticOnly === true,
          scenario: populationScenario
        });
        populationRootReceiptRegistry.push({
          cellKey,
          sourceRootIdentitySha256: identitySha256,
          populationRootReceiptSha256: rawRoot.populationRootReceiptSha256,
          initialStateSha256
        });
      }
      if (seedIds.size !== TRAINING_ROOT_COUNT
          || !same([...seedIds].sort(), expectedSeedIds)
          || !same([...rootsByCluster.keys()].sort(), trainingClusters)) {
        fail('R557.4 cell roots do not reconcile to the complete 20-root training seed/cluster inventory: ' + cellKey,
          'R494_MODEL_SELECTION_TRAINING_ROOT_CELL_INVENTORY_MISMATCH');
      }
      const referenceIdentities = new Set([...sourceRootsByIdentity.keys()]);
      if (referenceIdentities.size !== TRAINING_ROOT_COUNT) {
        fail('R557.4 source-root identity registry is not exactly 20 roots',
          'R494_MODEL_SELECTION_TRAINING_ROOT_REGISTRY_INVALID');
      }
      rootsByCell.set(cellKey, rootsByCluster);
      if (cellKey === expectedCellKeys[0]) {
        for (const root of rootsByCluster.values()) {
          sourceRootRegistry.push({
            sourceRootIdentitySha256: root.sourceRootIdentitySha256,
            clusterId: root.clusterId,
            sourceRootReceiptSha256: root.sourceRootReceiptSha256
          });
        }
      } else if (!same([...rootsByCluster.keys()].sort(), trainingClusters)) {
        fail('R557.4 cross-cell source-root clusters are not aligned',
          'R494_MODEL_SELECTION_TRAINING_ROOT_CROSS_CELL_MISMATCH');
      }
    }
  }

  sourceRootRegistry.sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  populationRootReceiptRegistry.sort((a, b) =>
    (a.cellKey + '::' + a.sourceRootIdentitySha256)
      .localeCompare(b.cellKey + '::' + b.sourceRootIdentitySha256));
  const sourceRootRegistrySha256 = Stack.Learning.digest(sourceRootRegistry);
  const populationRootReceiptRegistrySha256 = Stack.Learning.digest(populationRootReceiptRegistry);
  const populationMatrixSha256 = Stack.Learning.digest(manifest.cells.map(cell => ({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContractSha256: cell.populationContractSha256
  })).sort((left, right) =>
    normalizeCellKey(left.populationId, left.matchMode)
      .localeCompare(normalizeCellKey(right.populationId, right.matchMode))));
  if (source.sourceRootRegistrySha256 !== sourceRootRegistrySha256
      || training.source.sourceRootRegistrySha256 !== sourceRootRegistrySha256
      || training.source.populationRootReceiptRegistrySha256 !== populationRootReceiptRegistrySha256
      || manifest.populationMatrixSha256 !== populationMatrixSha256) {
    fail('R557.4 training root, source-root and population-root receipt registries do not reconcile',
      'R494_MODEL_SELECTION_TRAINING_ROOT_REGISTRY_MISMATCH');
  }
  return Object.freeze({
    manifestSha256: manifest.sha256,
    source,
    trainingClusters: Object.freeze(trainingClusters),
    rootsByCell
  });
}

function validatePrerequisites(training, lock, Stack) {
  if (!isRecord(lock) || lock.schema !== TRAINING_LOCK_SCHEMA || lock.status !== 'preregistered'
      || lock.frozenScope !== 'training_only_development'
      || lock.protocolIdentity?.issueNumber !== 488
      || lock.r557?.rootGeneratorVersion !== ROOT_GENERATOR_VERSION
      || lock.r557?.trainingRootCount !== TRAINING_ROOT_COUNT
      || lock.dataAccess?.training !== true
      || lock.dataAccess?.modelSelection !== false
      || lock.dataAccess?.calibration !== false
      || lock.dataAccess?.finalTest !== false
      || lock.dataAccess?.qualification !== false
      || lock.dataAccess?.productionSubmission !== false) {
    fail('model selection requires the exact automatically generated R557 v3 training preregistration',
      'R494_MODEL_SELECTION_PREREGISTRATION_INVALID');
  }
  const lockCore = Object.assign({}, lock);
  delete lockCore.lockSha256;
  if (Stack.Learning.digest(lockCore) !== requireSha(lock.lockSha256, 'lock.lockSha256')) {
    fail('training preregistration lock digest does not reproduce',
      'R494_MODEL_SELECTION_PREREGISTRATION_DIGEST_MISMATCH');
  }
  verifyTrainingReceipt(training, lock, Stack);
  return true;
}
function validateModelPolicyKey(policyKey, model) {
  const expected = model && typeof model.policyId === 'string'
      && typeof model.policyVersion === 'string'
      && typeof model.policyConfigSha256 === 'string'
    ? `${model.policyId}@${model.policyVersion}:${model.policyConfigSha256}`
    : null;
  if (typeof policyKey !== 'string' || !policyKey || expected === null || policyKey !== expected) {
    fail('trained WPR model identity does not match the exact policy key under which it was stored',
      'R494_MODEL_SELECTION_POLICY_KEY_MISMATCH');
  }
  return true;
}
function validateTrainingModelRows(cell, policyKey, modelEntry, lockCell, manifestCell, Stack,
  providerIdentity, rootInventory = null) {
  if (!isRecord(modelEntry) || modelEntry.disposition !== 'trained_development_only_uncalibrated'
      || !isRecord(modelEntry.model) || !Array.isArray(modelEntry.rollouts)) {
    fail('trained WPR model entry is not an immutable development fit for ' + policyKey,
      'R494_MODEL_SELECTION_TRAINING_MODEL_INVALID');
  }
  const model = modelEntry.model;
  validateModelPolicyKey(policyKey, model);
  Stack.Learning.validateWprModel(model);
  if (Stack.Learning.digest(modelEntry.rollouts) !== model.trainingRowsSha256
      || modelEntry.rollouts.length !== model.trainingRolloutCount) {
    fail('training rollouts do not reproduce their WPR model digest/count',
      'R494_MODEL_SELECTION_TRAINING_ROWS_DIGEST_MISMATCH');
  }
  if (model.rolloutFeatureProviderIdentitySha256 !== Stack.Learning.digest(providerIdentity)
      || !same(model.rolloutFeatureProviderIdentity, providerIdentity)
      || !same(model.featureNames, lockCell._featureNames)) {
    fail('trained WPR model feature provider/schema differs from the exact preregistration',
      'R494_MODEL_SELECTION_FEATURE_PROVIDER_MISMATCH');
  }
  const trainingClusters = new Set(manifestCell.roots.map(row => row.clusterId));
  const trainingHashes = new Set(manifestCell.roots.map(row => row.initialStateSha256.toLowerCase()));
  if (trainingClusters.size !== TRAINING_ROOT_COUNT) {
    fail('training root manifest cell does not contain the exact declared training cluster count',
      'R494_MODEL_SELECTION_TRAINING_PARTITION_INVALID');
  }

  const expectedRoots = rootInventory?.rootsByCell?.get(normalizeCellKey(cell.populationId, cell.matchMode)) || null;
  const observedClusters = new Set();
  const stateHashByCluster = new Map();
  const clusterByStateHash = new Map();
  const decisiveClusters = new Set();
  for (const row of modelEntry.rollouts) {
    Stack.Learning.validateRollout(row);
    if (row.populationId !== cell.populationId
        || row.matchMode !== cell.matchMode
        || row.populationContractSha256 !== cell.populationContract.sha256
        || row.populationContractSha256 !== lockCell.populationContractSha256
        || typeof row.initialStateCluster !== 'string'
        || !trainingClusters.has(row.initialStateCluster)
        || !trainingHashes.has(String(row.initialStateSha256).toLowerCase())
        || row.rolloutFeatureProviderIdentitySha256 !== Stack.Learning.digest(providerIdentity)
        || !same(row.rolloutFeatureProviderIdentity, providerIdentity)) {
      fail('training WPR rollout is not bound to the exact cell/provider/training partition',
        'R494_MODEL_SELECTION_TRAINING_ROLLOUT_PROVENANCE_MISMATCH');
    }
    if (IS_R557_V4) {
      const root = expectedRoots?.get(row.initialStateCluster);
      const stateHash = String(row.initialStateSha256).toLowerCase();
      const existingStateHash = stateHashByCluster.get(row.initialStateCluster);
      const existingCluster = clusterByStateHash.get(stateHash);
      if (!root || row.rootProvenanceStatus !== 'source_generated_r557'
          || root.syntheticOnly !== true
          || row.syntheticOnly !== true
          || row.sourceEvidenceSha256 !== null
          || row.cluster !== row.initialStateCluster
          || stateHash !== root.initialStateSha256
          || row.sourceRootIdentitySha256 !== root.sourceRootIdentitySha256
          || row.sourceRootReceiptSha256 !== root.sourceRootReceiptSha256
          || row.populationRootReceiptSha256 !== root.populationRootReceiptSha256
          || !same(row.sourceRootReceipt, root.sourceRootReceipt)
          || !same(row.populationRootReceipt, root.populationRootReceipt)
          || !same(row.initialStateSnapshot, root.initialStateSnapshot)
          || Stack.Learning.digest(row.initialStateSnapshot) !== stateHash
          || row.rootClusterManifestSha256 !== rootInventory.manifestSha256
          || row.seedManifestSha256 !== rootInventory.source.seedManifestSha256
          || row.rootGeneratorId !== rootInventory.source.rootGeneratorId
          || row.rootGeneratorVersion !== rootInventory.source.rootGeneratorVersion
          || row.rootGeneratorConfigSha256 !== rootInventory.source.rootGeneratorConfigSha256
          || row.simulatorVersion !== rootInventory.source.simulatorVersion
          || existingStateHash !== undefined && existingStateHash !== stateHash
          || existingCluster !== undefined && existingCluster !== row.initialStateCluster) {
        fail('R557.4 WPR training row is not bound to its exact source-root receipt, population receipt, snapshot and independent cluster',
          'R494_MODEL_SELECTION_TRAINING_ROW_LINEAGE_MISMATCH');
      }
      stateHashByCluster.set(row.initialStateCluster, stateHash);
      clusterByStateHash.set(stateHash, row.initialStateCluster);
      observedClusters.add(row.initialStateCluster);
      if (row.outcome !== 'draw') decisiveClusters.add(row.initialStateCluster);
    }
  }

  if (IS_R557_V4) {
    const observedClusterList = [...observedClusters].sort();
    const observedHashList = [...stateHashByCluster.values()].sort();
    const expectedRootIdentities = [...stateHashByCluster.entries()]
      .map(([cluster, initialStateSha256]) => ({ initialStateSha256, cluster }))
      .sort((left, right) => left.initialStateSha256.localeCompare(right.initialStateSha256));
    const decisiveClusterList = [...decisiveClusters].sort();
    if (observedClusters.size < MIN_V4_TRAINING_SOURCE_CLUSTERS) {
      fail('R557.4 model-selection preflight requires at least 12 distinct valid independent training clusters for every policy',
        'R494_MODEL_SELECTION_INDEPENDENT_TRAINING_CLUSTER_FLOOR');
    }
    if (!same(model.trainingInitialStateClusters, observedClusterList)
        || !same(model.trainingInitialStateHashes, observedHashList)
        || !same(model.trainingRootIdentities, expectedRootIdentities)
        || model.trainingDecisiveInitialStateClusterCount !== decisiveClusters.size
        || model.trainingDecisiveInitialStateClustersSha256 !== Stack.Learning.digest(decisiveClusterList)
        || model.trainingDrawOnlyInitialStateClusterCount !== observedClusters.size - decisiveClusters.size) {
      fail('R557.4 WPR model training cluster identities/counts differ from its actual validated rows',
        'R494_MODEL_SELECTION_TRAINING_MODEL_CLUSTER_IDENTITY_MISMATCH');
    }
  }

  const policy = lockCell.policies &&
    [lockCell.policies.A, lockCell.policies.B].find(value =>
      value && value.id === model.policyId && value.version === model.policyVersion
        && value.configSha256 === model.policyConfigSha256);
  if (!policy) {
    fail('trained WPR model policy identity differs from the exact population/mode preregistration',
      'R494_MODEL_SELECTION_POLICY_MISMATCH');
  }
  if (model.simulatorVersion !== cell.populationContract.contract.simulatorVersion
      || model.trainerOptions.epochs !== lockCell._wprFit.epochs
      || model.trainerOptions.learningRate !== lockCell._wprFit.learningRate
      || model.trainerOptions.lambda !== lockCell._wprFit.lambda) {
    fail('trained WPR model simulator/trainer identity differs from the frozen training protocol',
      'R494_MODEL_SELECTION_TRAINER_OPTIONS_MISMATCH');
  }
  return true;
}
function buildCandidateShortlist(training, lock, Stack = loadModules()) {
  const providerIdentity = providerIdentityFromLock(lock);
  const cellsByKey = new Map(training.cells.map(cell => [
    normalizeCellKey(cell.populationId, cell.matchMode), cell
  ]));
  const lockCells = new Map(lock.cells.map(cell => [cell.cellKey, cell]));
  const manifestCells = new Map(training.source.rootClusterManifest.cells.map(cell => [
    normalizeCellKey(cell.populationId, cell.matchMode), cell
  ]));
  if (training.cells.length !== 6 || lock.cells.length !== 6 || manifestCells.size !== 6) {
    fail('training, preregistration and root-manifest cells must exactly cover the six Stage D cells',
      'R494_MODEL_SELECTION_CELL_MATRIX_INVALID');
  }
  const rootInventory = IS_R557_V4 ? validateTrainingRootManifest(training, lock, Stack) : null;
  const candidateGroups = [];
  const cellSummaries = [];
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const key = normalizeCellKey(populationId, matchMode);
      const cell = cellsByKey.get(key);
      const lockCell = lockCells.get(key);
      const manifestCell = manifestCells.get(key);
      if (!cell || !lockCell || !manifestCell
          || !same(cell.populationContract.contract, lockCell.populationContract)
          || cell.populationContract.sha256 !== lockCell.populationContractSha256
          || cell.populationContract.sha256 !== manifestCell.populationContractSha256) {
        fail('training cell does not reproduce its exact preregistered population contract: ' + key,
          'R494_MODEL_SELECTION_CELL_BINDING_MISMATCH');
      }
      const checkedLockCell = Object.assign({}, lockCell, {
        _featureNames: lock.providers.rolloutFeatures.featureNames,
        _wprFit: lock.budgets.wprFit
      });
      const modelRows = [];
      const policyDispositions = [];
      if (IS_R557_V4) {
        const declaredPolicies = ['A', 'B'].map(role => ({
          role,
          identity: lockCell.policies?.[role]
        }));
        const expectedPolicyKeys = new Set();
        for (const descriptor of declaredPolicies) {
          const policy = descriptor.identity;
          if (!isRecord(policy) || typeof policy.id !== 'string' || !policy.id.trim()
              || typeof policy.version !== 'string' || !policy.version.trim()
              || !/^[a-f0-9]{64}$/i.test(policy.configSha256 || '')) {
            fail('R557.4 selection cell has an incomplete declared training policy identity: ' + key,
              'R494_MODEL_SELECTION_POLICY_IDENTITY_INVALID');
          }
          const policyKey = `${policy.id}@${policy.version}:${policy.configSha256}`;
          if (expectedPolicyKeys.has(policyKey)) {
            fail('R557.4 selection cell repeats a policy identity: ' + key,
              'R494_MODEL_SELECTION_POLICY_IDENTITY_DUPLICATE');
          }
          expectedPolicyKeys.add(policyKey);
          const modelEntry = cell.wpr?.[policyKey];
          if (!modelEntry) {
            policyDispositions.push({
              policyRole: descriptor.role,
              policyKey,
              policyIdentity: { id: policy.id, version: policy.version, configSha256: policy.configSha256 },
              disposition: 'NOT_RUN',
              reasonCode: 'STAGE_D_POLICY_TRAINING_ENTRY_MISSING',
              reason: 'The training receipt contains no WPR training entry for this preregistered policy.',
              blocker: null,
              rolloutCount: null,
              decisiveCount: null,
              rootClusterCount: null
            });
            continue;
          }
          if (modelEntry.disposition === 'trained_development_only_uncalibrated') {
            validateTrainingModelRows(
              cell, policyKey, modelEntry, checkedLockCell, manifestCell, Stack, providerIdentity,
              rootInventory
            );
            modelRows.push({ policyKey, modelEntry });
            const trainingClusterIds = modelEntry.model.trainingInitialStateClusters.slice().sort();
            const trainingRootIdentities = modelEntry.model.trainingRootIdentities.map(root => ({
              cluster: root.cluster,
              initialStateSha256: String(root.initialStateSha256).toLowerCase()
            })).sort((left, right) => left.cluster.localeCompare(right.cluster));
            policyDispositions.push({
              policyRole: descriptor.role,
              policyKey,
              policyIdentity: { id: policy.id, version: policy.version, configSha256: policy.configSha256 },
              disposition: 'READY_FOR_MODEL_SELECTION',
              trainingRolloutCount: modelEntry.model.trainingRolloutCount,
              trainingClusterCount: trainingClusterIds.length,
              trainingRowsSha256: modelEntry.model.trainingRowsSha256,
              trainingBaselineModelSha256: modelEntry.model.modelSha256,
              trainingClusterIds,
              trainingClusterIdsSha256: Stack.Learning.digest(trainingClusterIds),
              trainingRootIdentities,
              trainingRootIdentitiesSha256: Stack.Learning.digest(trainingRootIdentities),
              evidenceScope: 'engine_simulator',
              observedSourceMatchClusterCount: 0
            });
            continue;
          }
          if (modelEntry.disposition !== 'NOT_QUALIFIED' && modelEntry.disposition !== 'NOT_RUN') {
            fail('R557.4 training receipt contains an unknown WPR policy disposition: ' + policyKey,
              'R494_MODEL_SELECTION_POLICY_DISPOSITION_INVALID');
          }
          const blocker = isRecord(modelEntry.blocker) ? modelEntry.blocker : null;
          const reasonCode = typeof blocker?.code === 'string' && blocker.code.trim()
            ? blocker.code.trim()
            : modelEntry.disposition === 'NOT_RUN'
              ? 'STAGE_D_POLICY_TRAINING_ENTRY_NOT_RUN'
              : 'STAGE_D_POLICY_TRAINING_NOT_QUALIFIED';
          const reason = typeof blocker?.message === 'string' && blocker.message.trim()
            ? blocker.message.trim()
            : modelEntry.disposition === 'NOT_RUN'
              ? 'The preregistered policy has an explicit NOT_RUN training disposition.'
              : 'The preregistered policy has an explicit NOT_QUALIFIED training disposition.';
          policyDispositions.push({
            policyRole: descriptor.role,
            policyKey,
            policyIdentity: { id: policy.id, version: policy.version, configSha256: policy.configSha256 },
            disposition: modelEntry.disposition,
            reasonCode,
            reason,
            blocker: blocker ? {
              code: typeof blocker.code === 'string' ? blocker.code : null,
              message: typeof blocker.message === 'string' ? blocker.message : null
            } : null,
            rolloutCount: Number.isSafeInteger(modelEntry.rolloutCount) ? modelEntry.rolloutCount : null,
            decisiveCount: Number.isSafeInteger(modelEntry.decisiveCount) ? modelEntry.decisiveCount : null,
            rootClusterCount: Number.isSafeInteger(modelEntry.rootClusterCount) ? modelEntry.rootClusterCount : null
          });
        }
        for (const policyKey of Object.keys(cell.wpr || {})) {
          if (!expectedPolicyKeys.has(policyKey)) {
            fail('R557.4 training receipt contains a WPR entry outside the two preregistered policy identities: ' + policyKey,
              'R494_MODEL_SELECTION_POLICY_KEY_MISMATCH');
          }
        }
      } else {
        for (const policyKey of Object.keys(cell.wpr || {}).sort()) {
          const modelEntry = cell.wpr[policyKey];
          if (!modelEntry || modelEntry.disposition !== 'trained_development_only_uncalibrated') continue;
          validateTrainingModelRows(
            cell, policyKey, modelEntry, checkedLockCell, manifestCell, Stack, providerIdentity
          );
          modelRows.push({ policyKey, modelEntry });
        }
      }
      const policyGroups = [];
      for (const item of modelRows) {
        const model = item.modelEntry.model;
        const candidates = [];
        for (const lambda of CANDIDATE_LAMBDAS) {
          const candidateModel = Stack.Learning.trainWpr({
            rollouts: item.modelEntry.rollouts,
            featureNames: model.featureNames,
            policyId: model.policyId,
            policyVersion: model.policyVersion,
            policyConfigSha256: model.policyConfigSha256,
            epochs: lock.budgets.wprFit.epochs,
            learningRate: lock.budgets.wprFit.learningRate,
            lambda
          });
          if (lambda === lock.budgets.wprFit.lambda
              && candidateModel.modelSha256 !== model.modelSha256) {
            fail('retrained baseline candidate does not reproduce the immutable training model digest',
              'R494_MODEL_SELECTION_BASELINE_RETRAIN_MISMATCH');
          }
          const candidateCore = {
            candidateId: key + '::' + item.policyKey + '::lambda-' + lambda.toFixed(3),
            cellKey: key,
            policyKey: item.policyKey,
            policyIdentity: {
              id: candidateModel.policyId,
              version: candidateModel.policyVersion,
              configSha256: candidateModel.policyConfigSha256
            },
            populationId,
            matchMode,
            populationContractSha256: cell.populationContract.sha256,
            featureNamesSha256: Stack.Learning.digest(candidateModel.featureNames),
            featureProviderIdentity: candidateModel.rolloutFeatureProviderIdentity,
            featureProviderIdentitySha256: candidateModel.rolloutFeatureProviderIdentitySha256,
            trainingRowsSha256: candidateModel.trainingRowsSha256,
            trainingInitialStateClusters: candidateModel.trainingInitialStateClusters,
            baselineTrainingModelSha256: model.modelSha256,
            modelSha256: candidateModel.modelSha256,
            trainerOptions: candidateModel.trainerOptions,
            baselineCandidate: lambda === lock.budgets.wprFit.lambda
          };
          candidates.push({
            descriptor: Object.assign({}, candidateCore, {
              candidateSha256: Stack.Learning.digest(candidateCore)
            }),
            model: candidateModel
          });
        }
        if (candidates.filter(row => row.descriptor.baselineCandidate).length !== 1) {
          fail('each policy-bound candidate set must contain exactly one original training-fit baseline',
            'R494_MODEL_SELECTION_BASELINE_CANDIDATE_MISSING');
        }
        const candidateDescriptors = candidates.map(row => row.descriptor);
        const groupCore = {
          cellKey: key,
          populationId,
          matchMode,
          policyKey: item.policyKey,
          policyIdentity: candidateDescriptors[0].policyIdentity,
          populationContractSha256: cell.populationContract.sha256,
          candidateCount: candidateDescriptors.length,
          candidateSetSha256: Stack.Learning.digest(candidateDescriptors),
          candidates: candidateDescriptors
        };
        policyGroups.push({
          descriptor: Object.assign({}, groupCore, {
            groupSha256: Stack.Learning.digest(groupCore)
          }),
          candidates
        });
      }
      candidateGroups.push(...policyGroups);
      cellSummaries.push({
        cellKey: key,
        populationId,
        matchMode,
        populationContractSha256: cell.populationContract.sha256,
        disposition: policyGroups.length ? 'CANDIDATE_SET_FROZEN' : 'NOT_RUN_NO_TRAINED_WPR_MODELS',
        policyGroupCount: policyGroups.length,
        candidateCount: policyGroups.reduce((sum, group) => sum + group.descriptor.candidateCount, 0),
        ...(IS_R557_V4 ? { policyDispositions } : {}),
        policyGroups: policyGroups.map(group => group.descriptor)
      });
    }
  }
  const ordered = candidateGroups.slice().sort((a, b) =>
    (a.descriptor.cellKey + '::' + a.descriptor.policyKey)
      .localeCompare(b.descriptor.cellKey + '::' + b.descriptor.policyKey));
  const descriptors = ordered.map(group => group.descriptor);
  return Object.freeze({
    providerIdentity,
    cellSummaries: Object.freeze(cellSummaries),
    candidateGroups: Object.freeze(ordered),
    candidateManifestSha256: Stack.Learning.digest(descriptors),
    candidateCount: descriptors.reduce((sum, group) => sum + group.candidateCount, 0),
    policyGroupCount: descriptors.length
  });
}

function buildR557V4PreselectionGate(training, lock, shortlist, Stack = loadModules()) {
  if (!IS_R557_V4) {
    fail('the separately versioned R557.4 preselection gate cannot run under the R557.3 protocol',
      'R494_PRESELECTION_GATE_PROTOCOL_MISMATCH');
  }
  if (!isRecord(training) || !isRecord(lock) || !isRecord(shortlist)
      || !Array.isArray(shortlist.cellSummaries) || !Array.isArray(shortlist.candidateGroups)) {
    fail('R557.4 preselection gate requires the validated training receipt, lock and maintained shortlist',
      'R494_PRESELECTION_GATE_INPUT_INVALID');
  }
  const manifest = training.source?.rootClusterManifest;
  const split = manifest?.splitManifest;
  const source = manifest?.source;
  if (!isRecord(manifest) || !isRecord(split) || !isRecord(source)
      || manifest.splitPartitionScope !== 'training'
      || split.trainingClusters?.length !== TRAINING_ROOT_COUNT
      || split.modelSelectionClusters?.length !== 0
      || split.calibrationClusters?.length !== 0
      || split.finalTestClusters?.length !== 0
      || training.source.rootCount !== TRAINING_ROOT_COUNT) {
    fail('R557.4 preselection gate requires the exact 20-root training-only manifest',
      'R494_PRESELECTION_GATE_TRAINING_MANIFEST_INVALID');
  }
  const trainingRunnerSourceSha256 = requireSha(
    training.runnerSourceSha256, 'training.runnerSourceSha256'
  );
  const lockedTrainingRunnerSourceSha256 = requireSha(
    lock.sourceSha256?.['scripts/run_stage_d_training.js'],
    'lock.sourceSha256.scripts/run_stage_d_training.js'
  );
  if (trainingRunnerSourceSha256 !== lockedTrainingRunnerSourceSha256) {
    fail('R557.4 training receipt runner source differs from the exact preregistered build',
      'R494_PRESELECTION_GATE_TRAINING_RUNNER_SOURCE_MISMATCH');
  }
  const providerIdentity = providerIdentityFromLock(lock);
  if (!same(shortlist.providerIdentity, providerIdentity)) {
    fail('preselection shortlist provider identity differs from the exact preregistration',
      'R494_PRESELECTION_GATE_PROVIDER_IDENTITY_MISMATCH');
  }
  const expectedCellKeys = POPULATIONS.flatMap(populationId =>
    MODES.map(matchMode => normalizeCellKey(populationId, matchMode)));
  if (shortlist.cellSummaries.length !== expectedCellKeys.length
      || lock.cells.length !== expectedCellKeys.length
      || manifest.cells.length !== expectedCellKeys.length) {
    fail('R557.4 preselection gate must account for all six population/mode cells',
      'R494_PRESELECTION_GATE_CELL_COVERAGE_INCOMPLETE');
  }
  const summaries = new Map();
  for (const summary of shortlist.cellSummaries) {
    if (!isRecord(summary) || typeof summary.cellKey !== 'string'
        || summaries.has(summary.cellKey)) {
      fail('preselection shortlist has a missing, malformed or duplicate cell summary',
        'R494_PRESELECTION_GATE_CELL_COVERAGE_INVALID');
    }
    summaries.set(summary.cellKey, summary);
  }
  const lockCells = new Map(lock.cells.map(cell => [cell.cellKey, cell]));
  const manifestCells = new Map(manifest.cells.map(cell => [
    normalizeCellKey(cell.populationId, cell.matchMode), cell
  ]));
  if (lockCells.size !== expectedCellKeys.length || manifestCells.size !== expectedCellKeys.length) {
    fail('preselection source matrices contain duplicate or missing population/mode cells',
      'R494_PRESELECTION_GATE_CELL_COVERAGE_INVALID');
  }
  const orderedCandidateGroups = shortlist.candidateGroups.slice().sort((left, right) =>
    (left.descriptor.cellKey + '::' + left.descriptor.policyKey)
      .localeCompare(right.descriptor.cellKey + '::' + right.descriptor.policyKey));
  const candidateManifestDescriptors = orderedCandidateGroups.map(group => group.descriptor);
  const actualCandidateCount = shortlist.candidateGroups.reduce(
    (sum, group) => sum + (Array.isArray(group?.candidates) ? group.candidates.length : 0), 0
  );
  if (!same(shortlist.candidateGroups, orderedCandidateGroups)
      || shortlist.candidateManifestSha256 !== Stack.Learning.digest(candidateManifestDescriptors)
      || shortlist.candidateCount !== actualCandidateCount) {
    fail('R557.4 candidate manifest order, digest or count does not reproduce from its exact policy groups',
      'R494_PRESELECTION_GATE_CANDIDATE_MANIFEST_DIGEST_MISMATCH');
  }
  const groupsByKey = new Map();
  for (const group of shortlist.candidateGroups) {
    const descriptor = group?.descriptor;
    if (!isRecord(descriptor) || typeof descriptor.cellKey !== 'string'
        || typeof descriptor.policyKey !== 'string') {
      fail('preselection candidate group has no exact cell/policy identity',
        'R494_PRESELECTION_GATE_CANDIDATE_GROUP_INVALID');
    }
    const key = descriptor.cellKey + '\u0000' + descriptor.policyKey;
    if (groupsByKey.has(key)) {
      fail('preselection shortlist duplicates a cell/policy candidate group',
        'R494_PRESELECTION_GATE_CANDIDATE_GROUP_DUPLICATE');
    }
    groupsByKey.set(key, group);
  }

  let readyPolicyCount = 0;
  let notQualifiedPolicyCount = 0;
  let notRunPolicyCount = 0;
  const cells = [];
  for (const cellKey of expectedCellKeys) {
    const summary = summaries.get(cellKey);
    const lockCell = lockCells.get(cellKey);
    const manifestCell = manifestCells.get(cellKey);
    if (!summary || !lockCell || !manifestCell
        || summary.populationId !== lockCell.populationContract.populationId
        || summary.matchMode !== lockCell.populationContract.matchMode
        || summary.populationContractSha256 !== lockCell.populationContractSha256
        || manifestCell.populationContractSha256 !== lockCell.populationContractSha256
        || !Array.isArray(manifestCell.roots)
        || manifestCell.roots.length !== TRAINING_ROOT_COUNT
        || !Array.isArray(summary.policyDispositions)
        || summary.policyDispositions.length !== 2) {
      fail('preselection cell does not bind its exact contract, 20-root manifest and two policy dispositions: ' + cellKey,
        'R494_PRESELECTION_GATE_CELL_BINDING_MISMATCH');
    }
    const rootsByCluster = new Map();
    for (const root of manifestCell.roots) {
      const clusterId = requireSha(root.clusterId, cellKey + '.root.clusterId');
      const initialStateSha256 = requireSha(root.initialStateSha256, cellKey + '.root.initialStateSha256');
      if (rootsByCluster.has(clusterId)) {
        fail('preselection training root manifest duplicates an independent cluster: ' + cellKey,
          'R494_PRESELECTION_GATE_TRAINING_ROOT_DUPLICATE');
      }
      rootsByCluster.set(clusterId, initialStateSha256);
    }
    if (rootsByCluster.size !== TRAINING_ROOT_COUNT) {
      fail('preselection training root manifest does not contain 20 distinct source clusters: ' + cellKey,
        'R494_PRESELECTION_GATE_TRAINING_ROOT_INVALID');
    }

    const expectedPolicies = ['A', 'B'].map(policyRole => {
      const identity = lockCell.policies?.[policyRole];
      if (!isRecord(identity) || typeof identity.id !== 'string' || !identity.id.trim()
          || typeof identity.version !== 'string' || !identity.version.trim()
          || !/^[a-f0-9]{64}$/i.test(identity.configSha256 || '')) {
        fail('preselection preregistration has an incomplete policy identity: ' + cellKey,
          'R494_PRESELECTION_GATE_POLICY_IDENTITY_INVALID');
      }
      return {
        policyRole,
        policyKey: identity.id + '@' + identity.version + ':' + identity.configSha256,
        policyIdentity: {
          id: identity.id,
          version: identity.version,
          configSha256: identity.configSha256.toLowerCase()
        }
      };
    });
    if (expectedPolicies[0].policyKey === expectedPolicies[1].policyKey) {
      fail('preselection cell repeats a policy identity: ' + cellKey,
        'R494_PRESELECTION_GATE_POLICY_IDENTITY_DUPLICATE');
    }
    const dispositions = [];
    const summaryGroups = [];
    let readyInCell = 0;
    let candidateCountInCell = 0;
    for (const expected of expectedPolicies) {
      const matches = summary.policyDispositions.filter(row => row?.policyRole === expected.policyRole);
      if (matches.length !== 1) {
        fail('preselection must retain exactly one disposition for each declared policy: ' + cellKey,
          'R494_PRESELECTION_GATE_POLICY_DISPOSITION_INCOMPLETE');
      }
      const row = matches[0];
      if (!isRecord(row) || row.policyKey !== expected.policyKey
          || !same(row.policyIdentity, expected.policyIdentity)) {
        fail('preselection policy disposition differs from its exact preregistered policy identity: ' + cellKey,
          'R494_PRESELECTION_GATE_POLICY_IDENTITY_MISMATCH');
      }
      const groupKey = cellKey + '\u0000' + expected.policyKey;
      const group = groupsByKey.get(groupKey) || null;
      if (row.disposition === 'READY_FOR_MODEL_SELECTION') {
        const clusterIds = row.trainingClusterIds;
        const rootIdentities = row.trainingRootIdentities;
        if (!Array.isArray(clusterIds) || !Array.isArray(rootIdentities)
            || clusterIds.some(value => typeof value !== 'string' || !value.trim())
            || new Set(clusterIds).size !== clusterIds.length
            || clusterIds.length < MIN_V4_TRAINING_SOURCE_CLUSTERS
            || row.evidenceScope !== 'engine_simulator'
            || !Number.isSafeInteger(row.observedSourceMatchClusterCount)
            || row.observedSourceMatchClusterCount !== 0
            || row.trainingClusterCount !== clusterIds.length
            || !Array.isArray(rootIdentities)
            || rootIdentities.length !== clusterIds.length
            || row.trainingClusterIdsSha256 !== Stack.Learning.digest(clusterIds)
            || row.trainingRootIdentitiesSha256 !== Stack.Learning.digest(rootIdentities)
            || !/^[a-f0-9]{64}$/i.test(row.trainingRowsSha256 || '')
            || !/^[a-f0-9]{64}$/i.test(row.trainingBaselineModelSha256 || '')
            || !Number.isSafeInteger(row.trainingRolloutCount) || row.trainingRolloutCount < 1
            || !group || group.candidates?.length !== CANDIDATE_LAMBDAS.length
            || group.descriptor.candidateCount !== CANDIDATE_LAMBDAS.length
            || group.descriptor.cellKey !== cellKey
            || group.descriptor.policyKey !== expected.policyKey
            || !same(group.descriptor.policyIdentity, expected.policyIdentity)) {
          fail('R557.4 READY policy lacks 12 validated independent training source-root clusters, simulator evidence scope, row digest or exact candidate group: ' + cellKey,
            'R494_PRESELECTION_GATE_POLICY_LINEAGE_INVALID');
        }
        const seenRootIdentities = new Set();
        const seenClusters = new Set();
        for (const rootIdentity of rootIdentities) {
          if (!isRecord(rootIdentity)
              || Object.keys(rootIdentity).sort().join('|') !== 'cluster|initialStateSha256') {
            fail('preselection root-to-cluster map has an invalid exact row shape: ' + cellKey,
              'R494_PRESELECTION_GATE_ROOT_CLUSTER_MAP_INVALID');
          }
          const cluster = rootIdentity.cluster;
          const stateSha256 = requireSha(rootIdentity.initialStateSha256,
            cellKey + '.trainingRootIdentity.initialStateSha256');
          if (typeof cluster !== 'string' || !cluster.trim()
              || seenClusters.has(cluster) || seenRootIdentities.has(stateSha256)
              || rootsByCluster.get(cluster) !== stateSha256) {
            fail('preselection training row cluster mapping does not match the pinned 20-root manifest: ' + cellKey,
              'R494_PRESELECTION_GATE_ROOT_CLUSTER_MAP_MISMATCH');
          }
          seenClusters.add(cluster);
          seenRootIdentities.add(stateSha256);
        }
        if (!same([...seenClusters].sort(), clusterIds.slice().sort())
            || clusterIds.some(cluster => !rootsByCluster.has(cluster))) {
          fail('preselection policy training cluster list differs from its exact root-to-cluster map: ' + cellKey,
            'R494_PRESELECTION_GATE_ROOT_CLUSTER_MAP_MISMATCH');
        }
        const candidateDescriptors = [];
        for (let candidateIndex = 0; candidateIndex < group.candidates.length; candidateIndex += 1) {
          const candidate = group.candidates[candidateIndex];
          const descriptor = candidate?.descriptor;
          const model = candidate?.model;
          if (!isRecord(descriptor) || !isRecord(model)) {
            fail('preselection candidate must retain its exact descriptor and fitted model: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_MODEL_BINDING_MISMATCH');
          }
          const descriptorCore = { ...descriptor };
          delete descriptorCore.candidateSha256;
          const expectedLambda = CANDIDATE_LAMBDAS[candidateIndex];
          try {
            Stack.Learning.validateWprModel(model);
          } catch (_modelValidationError) {
            fail('R557.4 candidate fitted model fails its maintained WPR digest/schema validator: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_MODEL_BINDING_MISMATCH');
          }
          const normalizedModelRootIdentities = Array.isArray(model.trainingRootIdentities)
            ? model.trainingRootIdentities.map(root => ({
              cluster: root.cluster,
              initialStateSha256: typeof root.initialStateSha256 === 'string'
                ? root.initialStateSha256.toLowerCase() : root.initialStateSha256
            })).sort((left, right) => String(left.cluster).localeCompare(String(right.cluster)))
            : null;
          if (descriptor.candidateSha256 !== Stack.Learning.digest(descriptorCore)) {
            fail('R557.4 candidate descriptor digest does not reproduce: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_DESCRIPTOR_DIGEST_MISMATCH');
          }
          if (!same(group.descriptor.candidates[candidateIndex], descriptor)) {
            fail('candidate descriptor differs from the containing candidate-set manifest: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_DESCRIPTOR_MANIFEST_MISMATCH');
          }
          if (!same(descriptor.trainerOptions, model.trainerOptions)) {
            fail('candidate trainer options differ from the fitted WPR model: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_TRAINER_OPTIONS_MISMATCH');
          }
          if (!Number.isFinite(descriptor.trainerOptions?.lambda)
              || descriptor.trainerOptions.lambda !== expectedLambda) {
            fail('candidate lambda/order differs from the frozen R557.4 shortlist: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_LAMBDA_ORDER_MISMATCH');
          }
          if (descriptor.candidateId !== cellKey + '::' + expected.policyKey
              + '::lambda-' + expectedLambda.toFixed(3)) {
            fail('candidate ID differs from its exact cell/policy/lambda identity: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_IDENTITY_MISMATCH');
          }
          if (descriptor.policyKey !== expected.policyKey
              || !same(descriptor.policyIdentity, expected.policyIdentity)
              || model.policyId !== expected.policyIdentity.id
              || model.policyVersion !== expected.policyIdentity.version
              || model.policyConfigSha256 !== expected.policyIdentity.configSha256) {
            fail('candidate policy identity differs from the exact preregistered policy: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_POLICY_IDENTITY_MISMATCH');
          }
          if (descriptor.populationId !== lockCell.populationContract.populationId
              || descriptor.matchMode !== lockCell.populationContract.matchMode
              || descriptor.populationContractSha256 !== lockCell.populationContractSha256) {
            fail('candidate population/mode identity differs from the pinned training cell: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_CELL_IDENTITY_MISMATCH');
          }
          if (descriptor.trainingRowsSha256 !== row.trainingRowsSha256
              || model.trainingRowsSha256 !== row.trainingRowsSha256) {
            fail('candidate training-row digest differs from the receipt-backed policy rows: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_TRAINING_ROWS_MISMATCH');
          }
          if (descriptor.baselineTrainingModelSha256 !== row.trainingBaselineModelSha256) {
            fail('candidate baseline-model digest differs from the immutable training model: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_BASELINE_MODEL_MISMATCH');
          }
          if (descriptor.baselineCandidate !== (expectedLambda === lock.budgets?.wprFit?.lambda)) {
            fail('candidate baseline flag differs from the exact locked training lambda: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_BASELINE_FLAG_MISMATCH');
          }
          if (descriptor.modelSha256 !== model.modelSha256) {
            fail('candidate fitted-model digest differs from its descriptor: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_MODEL_DIGEST_MISMATCH');
          }
          if (!Array.isArray(model.featureNames)
              || descriptor.featureNamesSha256 !== Stack.Learning.digest(model.featureNames)) {
            fail('candidate feature-name digest differs from its fitted model: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_FEATURE_NAMES_MISMATCH');
          }
          if (!same(descriptor.featureProviderIdentity, providerIdentity)
              || descriptor.featureProviderIdentitySha256 !== Stack.Learning.digest(providerIdentity)
              || !same(model.rolloutFeatureProviderIdentity, providerIdentity)
              || model.rolloutFeatureProviderIdentitySha256 !== Stack.Learning.digest(providerIdentity)) {
            fail('candidate feature-provider identity differs from the exact preregistered R273 provider: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_FEATURE_PROVIDER_MISMATCH');
          }
          if (!same(model.trainingInitialStateClusters?.slice().sort(), clusterIds)
              || !same(normalizedModelRootIdentities, rootIdentities)) {
            fail('candidate fitted model root/cluster lineage differs from the training receipt map: ' + cellKey,
              'R494_PRESELECTION_GATE_CANDIDATE_ROOT_CLUSTER_MAP_MISMATCH');
          }
          candidateDescriptors.push(descriptor);
        }
        if (group.descriptor.groupSha256 !== Stack.Learning.digest((({ groupSha256, ...core }) => core)(group.descriptor))
            || !same(group.descriptor.candidates, candidateDescriptors)
            || group.descriptor.candidateSetSha256 !== Stack.Learning.digest(candidateDescriptors)) {
          fail('preselection candidate group digest does not reproduce: ' + cellKey,
            'R494_PRESELECTION_GATE_CANDIDATE_GROUP_DIGEST_MISMATCH');
        }
        readyPolicyCount += 1;
        readyInCell += 1;
        candidateCountInCell += group.candidates.length;
        summaryGroups.push(group.descriptor);
        groupsByKey.delete(groupKey);
        dispositions.push({
          policyRole: expected.policyRole,
          policyKey: expected.policyKey,
          policyIdentity: expected.policyIdentity,
          disposition: row.disposition,
          trainingRolloutCount: row.trainingRolloutCount,
          trainingClusterCount: clusterIds.length,
          trainingRowsSha256: row.trainingRowsSha256.toLowerCase(),
          trainingBaselineModelSha256: row.trainingBaselineModelSha256.toLowerCase(),
          trainingClusterIds: clusterIds.slice().sort(),
          trainingClusterIdsSha256: row.trainingClusterIdsSha256.toLowerCase(),
          trainingRootIdentities: rootIdentities.map(root => ({
            cluster: root.cluster,
            initialStateSha256: root.initialStateSha256.toLowerCase()
          })).sort((left, right) => left.cluster.localeCompare(right.cluster)),
          trainingRootIdentitiesSha256: row.trainingRootIdentitiesSha256.toLowerCase(),
          candidateGroupSha256: group.descriptor.groupSha256,
          candidateSetSha256: group.descriptor.candidateSetSha256,
          candidateCount: group.candidates.length,
          evidenceScope: row.evidenceScope,
          observedSourceMatchClusterCount: row.observedSourceMatchClusterCount
        });
      } else if (row.disposition === 'NOT_QUALIFIED' || row.disposition === 'NOT_RUN') {
        if (group || typeof row.reasonCode !== 'string' || !row.reasonCode.trim()
            || typeof row.reason !== 'string' || !row.reason.trim()
            || (row.disposition === 'NOT_QUALIFIED' && row.blocker != null
              && (!isRecord(row.blocker) || typeof row.blocker.code !== 'string'
                || typeof row.blocker.message !== 'string'))) {
          fail('blocked or unrun policy disposition must be explicit and cannot carry a candidate group: ' + cellKey,
            'R494_PRESELECTION_GATE_BLOCKED_DISPOSITION_INVALID');
        }
        if (row.disposition === 'NOT_QUALIFIED') notQualifiedPolicyCount += 1;
        else notRunPolicyCount += 1;
        dispositions.push({
          policyRole: expected.policyRole,
          policyKey: expected.policyKey,
          policyIdentity: expected.policyIdentity,
          disposition: row.disposition,
          reasonCode: row.reasonCode,
          reason: row.reason,
          blocker: row.blocker || null,
          rolloutCount: Number.isSafeInteger(row.rolloutCount) ? row.rolloutCount : null,
          decisiveCount: Number.isSafeInteger(row.decisiveCount) ? row.decisiveCount : null,
          rootClusterCount: Number.isSafeInteger(row.rootClusterCount) ? row.rootClusterCount : null
        });
      } else {
        fail('preselection found an invalid, excluded or unsupported policy disposition: ' + cellKey,
          'R494_PRESELECTION_GATE_POLICY_DISPOSITION_INVALID');
      }
    }
    if (summary.policyGroupCount !== readyInCell
        || summary.candidateCount !== candidateCountInCell
        || !Array.isArray(summary.policyGroups)
        || summary.policyGroups.length !== readyInCell
        || !same(summary.policyGroups, summaryGroups)
        || summary.disposition !== (readyInCell ? 'CANDIDATE_SET_FROZEN' : 'NOT_RUN_NO_TRAINED_WPR_MODELS')) {
      fail('cell shortlist aggregate differs from its complete two-policy disposition set: ' + cellKey,
        'R494_PRESELECTION_GATE_CELL_AGGREGATE_MISMATCH');
    }
    cells.push({
      cellKey,
      populationId: lockCell.populationContract.populationId,
      matchMode: lockCell.populationContract.matchMode,
      populationContractSha256: lockCell.populationContractSha256,
      candidateSetDisposition: summary.disposition,
      policyDispositions: dispositions
    });
  }
  if (groupsByKey.size !== 0 || shortlist.policyGroupCount !== readyPolicyCount
      || shortlist.candidateCount !== shortlist.candidateGroups.reduce(
        (sum, group) => sum + group.candidates.length, 0)
      || readyPolicyCount < 1) {
    fail('R557.4 preselection gate cannot pass with unbound, omitted or zero eligible policy groups',
      'R494_PRESELECTION_GATE_CANDIDATE_COVERAGE_MISMATCH');
  }
  const core = {
    schema: PRESELECTION_GATE_SCHEMA,
    status: 'passed_with_explicit_policy_dispositions',
    protocolVersion: 'r557.4',
    trainingReceiptSha256: requireSha(training.receiptSha256, 'training.receiptSha256'),
    trainingSourceCommit: /^[a-f0-9]{40}$/i.test(training.sourceCommit || '')
      ? training.sourceCommit.toLowerCase()
      : fail('R557.4 training receipt must be bound to an exact source commit SHA',
        'R494_PRESELECTION_GATE_SOURCE_COMMIT_INVALID'),
    trainingRunnerSourceSha256,
    trainingLockSha256: requireSha(lock.lockSha256, 'training.lockSha256'),
    trainingLockIdentitySha256: requireSha(lock.identitySha256, 'training.identitySha256'),
    trainingSourceInventorySha256: Stack.Learning.digest(lock.sourceSha256),
    rootGeneratorId: requireText(source.rootGeneratorId, 'training.rootGeneratorManifest.source.rootGeneratorId'),
    rootGeneratorVersion: requireText(source.rootGeneratorVersion, 'training.rootGeneratorManifest.source.rootGeneratorVersion'),
    rootGeneratorConfigSha256: requireSha(source.rootGeneratorConfigSha256, 'training.rootGeneratorManifest.source.rootGeneratorConfigSha256'),
    seedManifestSha256: requireSha(source.seedManifestSha256, 'training.rootGeneratorManifest.source.seedManifestSha256'),
    simulatorVersion: requireText(source.simulatorVersion, 'training.rootClusterManifest.source.simulatorVersion'),
    populationMatrixSha256: requireSha(
      manifest.populationMatrixSha256, 'training.rootClusterManifest.populationMatrixSha256'
    ),
    trainingRootCount: TRAINING_ROOT_COUNT,
    minimumIndependentTrainingRootClustersPerPolicy: MIN_V4_TRAINING_SOURCE_CLUSTERS,
    evidenceScope: 'engine_simulator',
    // v4's roots and their admitted WPR rows are all synthetic simulator
    // evidence; never represent their cluster IDs as observed game matches.
    observedSourceMatchClusterCount: 0,
    observedGameWprQualification: 'NOT_QUALIFIED',
    trainingRootManifestSha256: requireSha(manifest.sha256, 'training.rootClusterManifest.sha256'),
    trainingSplitManifestSha256: requireSha(split.sha256, 'training.rootClusterManifest.splitManifest.sha256'),
    sourceRootRegistrySha256: requireSha(source.sourceRootRegistrySha256, 'training.rootClusterManifest.source.sourceRootRegistrySha256'),
    populationRootReceiptRegistrySha256: requireSha(
      training.source.populationRootReceiptRegistrySha256,
      'training.source.populationRootReceiptRegistrySha256'
    ),
    providerIdentity,
    cellCount: cells.length,
    policyDispositionCount: cells.reduce((sum, cell) => sum + cell.policyDispositions.length, 0),
    readyPolicyCount,
    notQualifiedPolicyCount,
    notRunPolicyCount,
    candidateCount: shortlist.candidateCount,
    candidateManifestSha256: requireSha(shortlist.candidateManifestSha256, 'shortlist.candidateManifestSha256'),
    cells,
    selectionPartitionRead: false,
    selectionRootsGenerated: false,
    attemptReserved: false,
    calibrationPartitionRead: false,
    finalTestPartitionRead: false,
    modelQualification: 'not_qualified'
  };
  return Object.freeze(Object.assign({}, core, {
    gateSha256: Stack.Learning.digest(core)
  }));
}

function validateSelectionSeedInventory(seedManifest, lock, Stack = loadModules()) {
  if (IS_R557_V4) {
    const selection = seedManifest?.seeds;
    if (!isRecord(seedManifest)
        || seedManifest.schema !== 'veyra.plan07.simulator_root_seed_inventory.r557.v4.model_selection.v2'
        || seedManifest.evidenceScope !== 'engine_simulator'
        || seedManifest.observedSourceMatchClusterCount !== 0
        || seedManifest.observedGameWprQualification !== 'NOT_QUALIFIED'
        || seedManifest.rootGeneratorId !== lock.r557.rootGeneratorId
        || seedManifest.rootGeneratorVersion !== lock.r557.rootGeneratorVersion
        || seedManifest.simulatorVersion !== Stack.Counterfactual.SIMULATION_VERSION
        || seedManifest.seedProtocol !== 'deterministic_no_luck'
        || seedManifest.splitProtocol !== 'frozen_root_cluster_partition_v4'
        || seedManifest.splitPartitionScope !== 'model_selection'
        || seedManifest.seedManifestSha256 !== lock.r557.seedManifestSha256
        || !Array.isArray(selection) || selection.length !== 12
        || selection.some(row => !isRecord(row) || row.splitPartition !== 'model_selection'
          || typeof row.seedId !== 'string' || !row.seedId.trim()
          || !Number.isSafeInteger(row.seed) || row.seed < 1 || row.seed > 0xffffffff)) {
      fail('R557.4 model-selection source API must return exactly its pinned 12-row partition',
        'R494_MODEL_SELECTION_SEED_MANIFEST_INVALID');
    }
    if (Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION) !== lock.r557.seedManifestSha256) {
      fail('current source seed manifest differs from the training preregistration',
        'R494_MODEL_SELECTION_SEED_MANIFEST_MISMATCH');
    }
    const ids = selection.map(row => row.seedId);
    const values = selection.map(row => row.seed);
    const trainingIds = lock.r557.trainingSeedIds;
    if (!Array.isArray(trainingIds) || trainingIds.length !== TRAINING_ROOT_COUNT
        || new Set(ids).size !== 12 || new Set(values).size !== 12
        || new Set(trainingIds).size !== TRAINING_ROOT_COUNT
        || ids.some(id => trainingIds.includes(id))) {
      fail('model-selection seed inventory overlaps or duplicates the preregistered training set',
        'R494_MODEL_SELECTION_PARTITION_OVERLAP');
    }
    return selection.slice().sort((a, b) => a.seedId.localeCompare(b.seedId));
  }
  if (!isRecord(seedManifest) || !Array.isArray(seedManifest.seeds)) {
    fail('R557 seed manifest is invalid', 'R494_MODEL_SELECTION_SEED_MANIFEST_INVALID');
  }
  const seeds = seedManifest.seeds;
  const selection = seeds.filter(row => row.splitPartition === 'model_selection');
  const training = seeds.filter(row => row.splitPartition === 'training');
  const calibration = seeds.filter(row => row.splitPartition === 'calibration');
  const finalTest = seeds.filter(row => row.splitPartition === 'final_test');
  if (seeds.length !== MANIFEST_SEED_COUNT || selection.length !== 12
      || training.length !== TRAINING_ROOT_COUNT || calibration.length !== 12 || finalTest.length !== 12
      || selection.some(row => !Number.isSafeInteger(row.seed) || !row.seedId)) {
    fail('R557 ' + ROOT_GENERATOR_VERSION + ' source inventory must contain its exact disjoint partition counts',
      'R494_MODEL_SELECTION_SEED_MANIFEST_INVALID');
  }
  if (Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION) !== lock.r557.seedManifestSha256) {
    fail('current source seed manifest differs from the training preregistration',
      'R494_MODEL_SELECTION_SEED_MANIFEST_MISMATCH');
  }
  const ids = selection.map(row => row.seedId).sort();
  const trainingIds = training.map(row => row.seedId).sort();
  if (!Array.isArray(lock.r557.trainingSeedIds)
      || trainingIds.length !== TRAINING_ROOT_COUNT
      || !same(trainingIds, lock.r557.trainingSeedIds.slice().sort())
      || ids.some(id => trainingIds.includes(id))) {
    fail('model-selection seed inventory overlaps the preregistered training seed IDs',
      'R494_MODEL_SELECTION_PARTITION_OVERLAP');
  }
  return selection.slice().sort((a, b) => a.seedId.localeCompare(b.seedId));
}
function sourceDependencies() {
  // Required runtime/model dependencies must all be represented by the
  // training lock. The full lock inventory below is then checked, including
  // Engine mechanics, legal-action adapters, build inputs and training tests.
  return [
    'scripts/run_stage_d_training.js',
    'training/pipeline/engine_selfplay_runner.js',
    'training/pipeline/engine_selfplay_learning.js',
    'training/pipeline/engine_simulator_root_source.js',
    'training/wpr/engine_selfplay_wpr_population.js',
    'training/wpr/policy_win_features.js',
    'training/opponents/game_ai_behavior_policy_r376.js',
    'training/opponents/engine_hybrid_policy_r377.js',
    'src/core/turn_scheduler.js',
    'src/core/effects.js',
    'scripts/candidate_coverage_bridge.js',
    'src/strategy/strategic_counterfactual_runner.js',
    'data/skill_book.json',
    (IS_R557_V4 ? 'data/plan07_simulator_root_seed_manifest_r557_v4.json' : 'data/plan07_simulator_root_seed_manifest_r557_v3.json'),
    ...(IS_R557_V4 ? ['scripts/run_stage_d_training_r557_v4.js'] : [])
  ];
}
function currentSourceIdentity(lock) {
  if (!isRecord(lock.sourceSha256)) {
    fail('R557 training lock has no complete source identity inventory',
      'R494_MODEL_SELECTION_SOURCE_IDENTITY_MISSING');
  }
  const lockedPaths = Object.keys(lock.sourceSha256).sort();
  const lockedSet = new Set(lockedPaths);
  const missingRequired = sourceDependencies().filter(relative => !lockedSet.has(relative));
  if (missingRequired.length) {
    fail('R557 training lock omits required selection dependencies: ' + missingRequired.join(', '),
      'R494_MODEL_SELECTION_SOURCE_IDENTITY_MISSING');
  }
  const files = {};
  for (const relative of lockedPaths) {
    const absolute = path.join(ROOT, relative);
    if (!fs.existsSync(absolute)) {
      fail('selection source tree is missing a preregistered dependency: ' + relative,
        'R494_MODEL_SELECTION_SOURCE_MISSING');
    }
    files[relative] = digestFile(absolute);
  }
  // The selection runner is new orchestration code, so it cannot appear in
  // the prior R557 training lock. Its exact digest is still retained by plan.
  files['scripts/run_stage_d_model_selection.js'] = digestFile(__filename);
  return files;
}
function validateSourceAgainstTrainingLock(lock, files) {
  for (const relative of Object.keys(lock.sourceSha256).sort()) {
    const expected = requireSha(lock.sourceSha256[relative], 'lock.sourceSha256.' + relative);
    if (expected !== files[relative]) {
      fail('selection source differs from the exact R557 training preregistration: ' + relative,
        'R494_MODEL_SELECTION_SOURCE_IDENTITY_MISMATCH');
    }
  }
}
function validateCurrentMainSourceAgainstTrainingLock(lock, currentMainRoot = path.resolve(__dirname, '..')) {
  // Refuse a stale training candidate when any source the preregistration
  // depended on has changed on the current main branch since that run.
  currentMainRoot = path.resolve(currentMainRoot);
  for (const relative of Object.keys(lock.sourceSha256).sort()) {
    const absolute = path.join(currentMainRoot, relative);
    if (!fs.existsSync(absolute)
        || requireSha(lock.sourceSha256[relative], 'lock.sourceSha256.' + relative) !== digestFile(absolute)) {
      fail('current main source no longer matches the latest successful training run: ' + relative,
        'R494_MODEL_SELECTION_STALE_TRAINING_SOURCE');
    }
  }
}
function buildSelectionPlan(training, lock, runtime = loadModules(), trainingReceiptPath = null) {
  validatePrerequisites(training, lock, runtime);
  const sourceFiles = currentSourceIdentity(lock);
  validateSourceAgainstTrainingLock(lock, sourceFiles);
  validateCurrentMainSourceAgainstTrainingLock(lock);
  const shortlist = buildCandidateShortlist(training, lock, runtime);
  const preselectionGate = IS_R557_V4
    ? buildR557V4PreselectionGate(training, lock, shortlist, runtime)
    : null;
  const selectionAuthorization = IS_R557_V4
    ? runtime.RootSource.authorizeR557V4ModelSelection(
      training, lock, preselectionGate, shortlist, trainingReceiptPath)
    : null;
  const selectionInventory = IS_R557_V4
    ? runtime.RootSource.getModelSelectionSeedInventory(ROOT_GENERATOR_VERSION, selectionAuthorization)
    : runtime.RootSource.getSeedManifest(ROOT_GENERATOR_VERSION);
  const selectionSeeds = validateSelectionSeedInventory(selectionInventory, lock, runtime);
  if (shortlist.policyGroupCount === 0 || shortlist.candidateCount === 0) {
    fail('no trained policy-bound WPR models exist for a finite model-selection shortlist',
      'R494_MODEL_SELECTION_NO_CANDIDATES');
  }
  const planCore = {
    schema: PLAN_SCHEMA,
    ...(IS_R557_V4 ? {
      evidenceScope: 'engine_simulator',
      observedSourceMatchClusterCount: 0,
      observedGameWprQualification: 'NOT_QUALIFIED'
    } : {}),
    status: 'frozen_pre_read',
    sourceCommit: training.sourceCommit,
    selectionRunnerCommit: process.env.GITHUB_SHA || null,
    selectionWorkflowCommit: process.env.VEYRA_SELECTION_WORKFLOW_COMMIT || null,
    trainingReceiptSha256: training.receiptSha256,
    trainingSourceCommit: training.sourceCommit,
    trainingLockSha256: lock.lockSha256,
    trainingLockIdentitySha256: lock.identitySha256,
    protocolIdentity: lock.protocolIdentity,
    rootGenerator: {
      id: lock.r557.rootGeneratorId,
      version: lock.r557.rootGeneratorVersion,
      configSha256: lock.r557.rootGeneratorConfigSha256,
      seedManifestSha256: lock.r557.seedManifestSha256
    },
    sourceFiles,
    providerIdentity: shortlist.providerIdentity,
    modelSelectionSeedCount: selectionSeeds.length,
    modelSelectionSeeds: selectionSeeds.map(row => ({
      seedId: row.seedId,
      seed: row.seed
    })),
    trainingSeedIds: lock.r557.trainingSeedIds.slice().sort(),
    candidateManifestSha256: shortlist.candidateManifestSha256,
    ...(IS_R557_V4 ? { preselectionGate } : {}),
    candidateCount: shortlist.candidateCount,
    policyGroupCount: shortlist.policyGroupCount,
    cells: shortlist.cellSummaries,
    scoring: {
      metric: 'logLoss',
      direction: 'minimize',
      evaluatedOn: 'policy_matched_model_selection_root_rollouts_only',
      excludedOutcomes: ['draw'],
      tieBreakers: [
        { metric: 'brier', direction: 'minimize' },
        { key: 'candidateId', direction: 'lexicographic_ascending' }
      ],
      noCrossPolicyRanking: true,
      noCrossPopulationOrModeRanking: true
    },
    floors: {
      minimumDecisiveRollouts: MIN_DECISIVE_ROLLOUTS,
      minimumDecisiveRootClusters: MIN_DECISIVE_CLUSTERS,
      ...(IS_R557_V4 ? { minimumIndependentTrainingRootClustersPerPolicy: MIN_V4_TRAINING_SOURCE_CLUSTERS } : {}),
      requirePolicySideWins: true,
      requireOpponentSideWins: true,
      insufficientDisposition: 'NOT_QUALIFIED_NO_WINNER'
    },
    budget: {
      selfPlayMaxPairsPerActiveCell: SELF_PLAY_MAX_PAIRS,
      selfPlayMaxPlies: SELF_PLAY_MAX_PLIES,
      seatSwapped: true,
      generatedSourceRoots: 12,
      populationRootCellBudget: shortlist.cellSummaries.filter(row =>
        row.disposition === 'CANDIDATE_SET_FROZEN').length,
      candidateEvaluations: shortlist.candidateCount,
      noAdaptiveExpansion: true
    },
    exclusions: [
      'R509 candidate coverage is absent; all R557 action/candidate completeness claims remain known-subset diagnostic and NOT_QUALIFIED.',
      'No action-value or action-policy candidate tournament is performed by this WPR model-selection stage.',
      'Models with different frozen policy identities are selected independently and are never ranked against each other.',
      'Different population/mode cells are separate domains and are never ranked against each other.',
      'Cells/policy identities with no trained WPR model remain NOT_RUN; no model is invented or imputed.',
      'Draws are recorded in denominators and excluded only from the binary log-loss/Brier score.',
      'Only the twelve model_selection roots may be generated or evaluated; training, calibration and final_test roots are excluded.'
    ],
    dataAccess: {
      trainingArtifactRead: true,
      modelSelection: true,
      calibration: false,
      finalTest: false,
      qualification: false,
      productionSubmission: false
    },
    candidateGroups: shortlist.candidateGroups.map(group => group.descriptor)
  };
  const frozenPlan = Object.freeze(Object.assign({}, planCore, {
    planSha256: runtime.Learning.digest(planCore)
  }));
  if (IS_R557_V4) {
    R557_V4_SELECTION_AUTHORIZATION_BY_PLAN.set(frozenPlan, selectionAuthorization);
  }
  return frozenPlan;
}
function getR557V4SelectionTrainingAuthorization(plan) {
  const authorization = plan && R557_V4_SELECTION_AUTHORIZATION_BY_PLAN.get(plan);
  if (!authorization) {
    fail('selection plan has no verified protected-main training authorization',
      'R557_MODEL_SELECTION_AUTHORIZATION_REQUIRED');
  }
  return authorization;
}
function validateSelectionPlan(plan, training, lock, runtime = loadModules(), trainingReceiptPath = null) {
  if (!isRecord(plan) || plan.schema !== PLAN_SCHEMA || plan.status !== 'frozen_pre_read'
      || (IS_R557_V4 && (plan.evidenceScope !== 'engine_simulator'
        || plan.observedSourceMatchClusterCount !== 0
        || plan.observedGameWprQualification !== 'NOT_QUALIFIED'))) {
    fail('one-shot selection requires the exact frozen pre-read model-selection plan',
      'R494_MODEL_SELECTION_PLAN_INVALID');
  }
  const core = Object.assign({}, plan);
  delete core.planSha256;
  if (runtime.Learning.digest(core) !== requireSha(plan.planSha256, 'planSha256')) {
    fail('selection plan digest does not reproduce',
      'R494_MODEL_SELECTION_PLAN_DIGEST_MISMATCH');
  }
  const rebuilt = buildSelectionPlan(training, lock, runtime, trainingReceiptPath);
  if (rebuilt.planSha256 !== plan.planSha256
      || !same(rebuilt.candidateGroups, plan.candidateGroups)
      || !same(rebuilt.cells, plan.cells)) {
    fail('frozen shortlist/source identity differs from the exact training/preregistration artifacts',
      'R494_MODEL_SELECTION_PLAN_UPSTREAM_MISMATCH');
  }
  return rebuilt;
}
function reserveSelectionAttempt(plan, markerPath, runtime = loadModules()) {
  const markerCore = {
    schema: ATTEMPT_SCHEMA,
    planSha256: requireSha(plan.planSha256, 'planSha256'),
    trainingReceiptSha256: requireSha(plan.trainingReceiptSha256, 'trainingReceiptSha256'),
    preregistrationLockSha256: requireSha(plan.trainingLockSha256, 'trainingLockSha256'),
    sourceCommit: plan.sourceCommit,
    disposition: 'reserved_before_model_selection_root_generation',
    selectionRootsGenerated: false
  };
  const marker = Object.assign({}, markerCore, {
    markerSha256: runtime.Learning.digest(markerCore)
  });
  writeJsonExclusive(markerPath, marker, 'R494_MODEL_SELECTION_ALREADY_RESERVED');
  return marker;
}
function validateAttemptMarker(marker, plan, runtime = loadModules()) {
  if (!isRecord(marker) || marker.schema !== ATTEMPT_SCHEMA
      || marker.disposition !== 'reserved_before_model_selection_root_generation'
      || marker.selectionRootsGenerated !== false
      || marker.planSha256 !== plan.planSha256) {
    fail('selection attempt marker is not bound to this exact frozen plan',
      'R494_MODEL_SELECTION_ATTEMPT_MARKER_INVALID');
  }
  const core = Object.assign({}, marker);
  delete core.markerSha256;
  if (runtime.Learning.digest(core) !== marker.markerSha256) {
    fail('selection attempt marker digest does not reproduce',
      'R494_MODEL_SELECTION_ATTEMPT_MARKER_INVALID');
  }
  return true;
}

function buildModelSelectionRootBundle(selectionInventoryOrSeeds, activeCells, Stack) {
  const seedInventory = IS_R557_V4 ? selectionInventoryOrSeeds : null;
  const selectionSeeds = IS_R557_V4
    ? seedInventory?.seeds
    : selectionInventoryOrSeeds;
  if (!Array.isArray(selectionSeeds) || selectionSeeds.length !== 12
      || selectionSeeds.some(row => row.splitPartition !== 'model_selection')) {
    fail('selection root generation is restricted to the twelve model_selection seed rows',
      'R494_MODEL_SELECTION_PARTITION_INVALID');
  }
  const config = Stack.RootSource.getRootGeneratorConfig(ROOT_GENERATOR_VERSION);
  const configSha256 = Stack.RootSource.getRootGeneratorConfigSha256(ROOT_GENERATOR_VERSION);
  const sourceRoots = selectionSeeds.map(row =>
    Stack.RootSource.generateSourceRoot(row.seedId, {
      rootGeneratorVersion: ROOT_GENERATOR_VERSION,
      ...(IS_R557_V4 ? { seedInventory } : {})
    }));
  if (sourceRoots.length !== 12
      || sourceRoots.some(root => root.seedEntry.splitPartition !== 'model_selection')) {
    fail('R557 generated source roots crossed the frozen model_selection partition',
      'R494_MODEL_SELECTION_PARTITION_INVALID');
  }
  const scenariosByCell = new Map();
  const cells = [];
  for (const cell of activeCells) {
    const scenarios = sourceRoots.map(root => Stack.RootSource.generatePopulationRoot({
      seedId: root.seedEntry.seedId,
      populationContract: cell.populationContract,
      rootGeneratorVersion: ROOT_GENERATOR_VERSION,
      ...(IS_R557_V4 ? { seedInventory } : {})
    }));
    if (scenarios.length !== 12 || scenarios.some(row =>
      row.splitPartition !== 'model_selection'
      || row.populationContractSha256 !== cell.populationContract.sha256)) {
      fail('population roots differ from the exact selection partition or R419 cell contract',
        'R494_MODEL_SELECTION_POPULATION_ROOT_INVALID');
    }
    scenariosByCell.set(cell.key, scenarios);
    const roots = scenarios.map(scenario => ({
      sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
      clusterId: scenario.initialStateCluster,
      initialStateSha256: scenario.initialStateSha256,
      sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
      populationRootReceiptSha256: scenario.populationRootReceiptSha256,
      sourceRootReceipt: scenario.sourceRootReceipt,
      populationRootReceipt: scenario.populationRootReceipt
    })).sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
    cells.push({
      populationId: cell.populationId,
      matchMode: cell.matchMode,
      populationContractSha256: cell.populationContract.sha256,
      roots
    });
  }
  const modelSelectionClusters = sourceRoots.map(root => root.clusterId).sort();
  const splitCore = {
    trainingClusters: [],
    modelSelectionClusters,
    calibrationClusters: [],
    finalTestClusters: []
  };
  const splitManifest = Object.freeze(Object.assign({}, splitCore, {
    sha256: Stack.Learning.digest(splitCore)
  }));
  const sourceRootRegistry = sourceRoots.map(root => ({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    clusterId: root.clusterId,
    sourceRootReceiptSha256: root.sourceRootReceipt.sha256
  })).sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  const sourceRootReceiptRegistrySha256 = Stack.Learning.digest(sourceRootRegistry);
  const populationRootReceiptRegistry = cells.flatMap(cell => cell.roots.map(root => ({
    cellKey: normalizeCellKey(cell.populationId, cell.matchMode),
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    populationRootReceiptSha256: root.populationRootReceiptSha256,
    initialStateSha256: root.initialStateSha256
  }))).sort((a, b) =>
    (a.cellKey + '::' + a.sourceRootIdentitySha256)
      .localeCompare(b.cellKey + '::' + b.sourceRootIdentitySha256));
  const populationRootReceiptRegistrySha256 = Stack.Learning.digest(populationRootReceiptRegistry);
  const sortedCells = cells.slice().sort((a, b) =>
    normalizeCellKey(a.populationId, a.matchMode)
      .localeCompare(normalizeCellKey(b.populationId, b.matchMode)));
  const populationMatrixSha256 = Stack.Learning.digest(sortedCells.map(cell => ({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContractSha256: cell.populationContractSha256
  })));
  const source = {
    simulatorVersion: Stack.Counterfactual.SIMULATION_VERSION,
    rootGeneratorId: config.rootGeneratorId,
    rootGeneratorVersion: config.rootGeneratorVersion,
    rootGeneratorConfigSha256: configSha256,
    seedManifestSha256: Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION),
    sourceRootRegistrySha256: sourceRootReceiptRegistrySha256,
    splitPartitionScope: 'model_selection'
  };
  const manifestCore = {
    schema: Stack.RootSource.ROOT_CLUSTER_MANIFEST_SCHEMA,
    source,
    populationMatrixSha256,
    cells: sortedCells,
    splitManifest,
    splitPartitionScope: 'model_selection'
  };
  const rootClusterManifest = Object.freeze(Object.assign({}, manifestCore, {
    sha256: Stack.Learning.digest(manifestCore)
  }));
  for (const [key, scenarios] of scenariosByCell.entries()) {
    scenariosByCell.set(key, scenarios.map(scenario =>
      Object.freeze(Object.assign({}, scenario, {
        rootClusterManifestSha256: rootClusterManifest.sha256
      }))));
  }
  return Object.freeze({
    sourceRoots: Object.freeze(sourceRoots),
    scenariosByCell,
    rootClusterManifest,
    sourceRootRegistry,
    sourceRootReceiptRegistrySha256,
    populationRootReceiptRegistry,
    populationRootReceiptRegistrySha256
  });
}
function buildCellRuntime(api, cell, scenarios, Stack) {
  const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501({
    unresolvedAvailabilityPolicy: 'exclude_skill'
  });
  const manifestsByScenarioId = new Map();
  const scenarioBindingsByScenarioId = new Map();
  for (const scenario of scenarios) {
    if (scenario.splitPartition !== 'model_selection') {
      fail('only model-selection population roots may enter the selection tournament',
        'R494_MODEL_SELECTION_PARTITION_INVALID');
    }
    const manifests = buildDiagnosticLoadoutManifests(api, offlineProvider, scenario);
    manifestsByScenarioId.set(scenario.scenarioId, manifests);
    scenarioBindingsByScenarioId.set(
      scenario.scenarioId, makeScenarioBinding(Stack, scenario, manifests)
    );
  }
  const legalActionsProvider = createCellLegalActionsProvider(
    Stack, api, offlineProvider, scenarioBindingsByScenarioId
  );
  return Object.freeze({ offlineProvider, legalActionsProvider });
}
function countOutcomes(rows) {
  const counts = {
    totalRollouts: rows.length,
    decisiveRollouts: 0,
    drawRollouts: 0,
    policySideWins: 0,
    opponentSideWins: 0
  };
  for (const row of rows) {
    if (row.outcome === 'draw') counts.drawRollouts += 1;
    else if (row.outcome === 'ally') counts.policySideWins += 1;
    else if (row.outcome === 'enemy') counts.opponentSideWins += 1;
  }
  counts.decisiveRollouts = counts.policySideWins + counts.opponentSideWins;
  return counts;
}
function selectCandidateWinner(rows) {
  return rows.slice().sort((a, b) =>
    a.metrics.logLoss - b.metrics.logLoss
    || a.metrics.brier - b.metrics.brier
    || a.candidateId.localeCompare(b.candidateId))[0] || null;
}
function evaluateCandidateGroup(group, rows, Stack) {
  const counts = countOutcomes(rows);
  const allClusters = [...new Set(rows.map(row => row.initialStateCluster))].sort();
  const decisiveClusters = [...new Set(rows.filter(row => row.outcome !== 'draw')
    .map(row => row.initialStateCluster))].sort();
  const floorFailures = [];
  if (counts.decisiveRollouts < MIN_DECISIVE_ROLLOUTS) {
    floorFailures.push('MINIMUM_DECISIVE_ROLLOUTS_NOT_MET');
  }
  if (decisiveClusters.length < MIN_DECISIVE_CLUSTERS) {
    floorFailures.push('MINIMUM_DECISIVE_ROOT_CLUSTERS_NOT_MET');
  }
  if (counts.policySideWins < 1) floorFailures.push('POLICY_SIDE_OUTCOME_ABSENT');
  if (counts.opponentSideWins < 1) floorFailures.push('OPPONENT_SIDE_OUTCOME_ABSENT');
  const evaluation = {
    policyKey: group.descriptor.policyKey,
    policyIdentity: group.descriptor.policyIdentity,
    rolloutCount: rows.length,
    rolloutSha256: Stack.Learning.digest(rows),
    outcomeCounts: counts,
    evaluationClusters: allClusters,
    decisiveEvaluationClusters: decisiveClusters,
    decisiveEvaluationClusterCount: decisiveClusters.length,
    floorFailures
  };
  if (floorFailures.length > 0) {
    return {
      disposition: 'NOT_QUALIFIED_NO_WINNER',
      blocker: floorFailures,
      evaluation,
      candidates: group.candidates.map(candidate => ({
        candidateId: candidate.descriptor.candidateId,
        candidateSha256: candidate.descriptor.candidateSha256,
        modelSha256: candidate.descriptor.modelSha256,
        baselineCandidate: candidate.descriptor.baselineCandidate,
        disposition: 'NOT_RUN_SAMPLE_FLOOR'
      })),
      selectedCandidate: null
    };
  }
  const candidates = [];
  for (const candidate of group.candidates) {
    const metrics = Stack.Learning.evaluateWpr({
      model: candidate.model,
      rollouts: rows
    });
    candidates.push({
      candidateId: candidate.descriptor.candidateId,
      candidateSha256: candidate.descriptor.candidateSha256,
      modelSha256: candidate.descriptor.modelSha256,
      trainerOptions: candidate.descriptor.trainerOptions,
      baselineCandidate: candidate.descriptor.baselineCandidate,
      metrics: {
        logLoss: metrics.logLoss,
        brier: metrics.brier,
        accuracy: metrics.accuracy,
        auc: metrics.auc,
        expectedCalibrationError: metrics.expectedCalibrationError,
        rolloutCount: metrics.rolloutStateCount,
        decisiveRolloutCount: metrics.decisiveOutcomeCount,
        drawCount: metrics.drawCount,
        rootClusterCount: metrics.initialStateClusterCount,
        decisiveRootClusterCount: metrics.decisiveInitialStateClusterCount,
        outcomeCounts: metrics.evaluationOutcomeCounts
      }
    });
  }
  const winner = selectCandidateWinner(candidates);
  if (!winner) {
    fail('eligible candidate group produced no metric rows', 'R494_MODEL_SELECTION_SCORE_MISSING');
  }
  const selected = group.candidates.find(candidate =>
    candidate.descriptor.candidateId === winner.candidateId);
  return {
    disposition: 'SELECTED_DEVELOPMENT_CANDIDATE',
    blocker: [],
    evaluation,
    candidates,
    selectedCandidate: {
      candidateId: selected.descriptor.candidateId,
      candidateSha256: selected.descriptor.candidateSha256,
      modelSha256: selected.descriptor.modelSha256,
      trainerOptions: selected.descriptor.trainerOptions,
      model: selected.model,
      selectionMetrics: winner.metrics,
      qualification: 'development_selection_only_not_qualified'
    }
  };
}
function validateEvaluationRollouts(rows, rootsByCluster, cell, trainingClusters, Stack,
  expectedPolicyIdentity) {
  if (!Array.isArray(rows)) {
    fail('selection WPR rollouts must be an array', 'R494_MODEL_SELECTION_ROLLOUTS_INVALID');
  }
  if (!isRecord(expectedPolicyIdentity)
      || typeof expectedPolicyIdentity.id !== 'string'
      || !expectedPolicyIdentity.id
      || typeof expectedPolicyIdentity.version !== 'string'
      || !expectedPolicyIdentity.version
      || !/^[a-f0-9]{64}$/i.test(expectedPolicyIdentity.configSha256 || '')) {
    fail('selection rollouts require an exact expected policy identity',
      'R494_MODEL_SELECTION_POLICY_IDENTITY_INVALID');
  }
  for (const row of rows) {
    Stack.Learning.validateRollout(row);
    if (row.policyId !== expectedPolicyIdentity.id
        || row.policyVersion !== expectedPolicyIdentity.version
        || row.policyConfigSha256 !== expectedPolicyIdentity.configSha256) {
      fail('selection rollout policy identity differs from the model-selection policy group',
        'R494_MODEL_SELECTION_POLICY_PROVENANCE_MISMATCH');
    }
    const root = rootsByCluster.get(row.initialStateCluster);
    if (!root || root.splitPartition !== 'model_selection'
        || trainingClusters.has(row.initialStateCluster)
        || row.populationId !== cell.populationId
        || row.matchMode !== cell.matchMode
        || row.populationContractSha256 !== cell.populationContract.sha256
        || row.initialStateSha256 !== root.initialStateSha256
        || row.sourceRootIdentitySha256 !== root.sourceRootIdentitySha256
        || row.sourceRootReceiptSha256 !== root.sourceRootReceiptSha256
        || row.populationRootReceiptSha256 !== root.populationRootReceiptSha256) {
      fail('selection rollout escaped the exact model-selection source/population root set',
        'R494_MODEL_SELECTION_ROLLOUT_PROVENANCE_MISMATCH');
    }
  }
  return true;
}
function executeSelection(training, lock, plan, marker, outputPath, api,
  runtime = loadModules(), trainingReceiptPath = null) {
  const frozenPlan = validateSelectionPlan(plan, training, lock, runtime, trainingReceiptPath);
  validateAttemptMarker(marker, frozenPlan, runtime);
  const output = path.resolve(outputPath);
  if (fs.existsSync(output)) {
    fail('selection receipt path already exists; the one-shot stage cannot be overwritten',
      'R494_MODEL_SELECTION_ALREADY_EXECUTED');
  }
  const shortlist = buildCandidateShortlist(training, lock, runtime);
  const activeKeys = new Set(frozenPlan.cells.filter(cell =>
    cell.disposition === 'CANDIDATE_SET_FROZEN').map(cell => cell.cellKey));
  const trainingClusters = new Set(
    training.source.rootClusterManifest.splitManifest.trainingClusters
  );
  const selectionAuthorization = IS_R557_V4
    ? runtime.RootSource.authorizeR557V4ModelSelection(
      training, lock, frozenPlan.preselectionGate, shortlist, trainingReceiptPath)
    : null;
  const selectionInventory = IS_R557_V4
    ? runtime.RootSource.getModelSelectionSeedInventory(ROOT_GENERATOR_VERSION, selectionAuthorization)
    : runtime.RootSource.getSeedManifest(ROOT_GENERATOR_VERSION);
  const selectionSeeds = validateSelectionSeedInventory(selectionInventory, lock, runtime);
  if (selectionSeeds.length !== 12
      || selectionSeeds.some(row => !frozenPlan.modelSelectionSeeds.some(seed =>
        seed.seedId === row.seedId && seed.seed === row.seed))) {
    fail('exact twelve model-selection seed set changed after shortlist freeze',
      'R494_MODEL_SELECTION_SEED_SET_CHANGED');
  }
  const activeCells = [];
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const key = normalizeCellKey(populationId, matchMode);
      if (!activeKeys.has(key)) continue;
      const policies = makeCellPolicies(runtime, populationId, matchMode);
      const populationContract = makePopulationContract(runtime, populationId, matchMode, policies);
      const lockCell = lock.cells.find(row => row.cellKey === key);
      if (!lockCell || !same(populationContract.contract, lockCell.populationContract)
          || populationContract.sha256 !== lockCell.populationContractSha256) {
        fail('current policy factory no longer reproduces the frozen R419 cell contract: ' + key,
          'R494_MODEL_SELECTION_POLICY_CONTRACT_CHANGED');
      }
      activeCells.push({ key, populationId, matchMode, policies, populationContract });
    }
  }
  const rootBundle = buildModelSelectionRootBundle(
    IS_R557_V4 ? selectionInventory : selectionSeeds, activeCells, runtime
  );
  if (rootBundle.rootClusterManifest.splitManifest.modelSelectionClusters.length !== 12
      || rootBundle.rootClusterManifest.splitManifest.trainingClusters.length !== 0
      || rootBundle.rootClusterManifest.splitManifest.calibrationClusters.length !== 0
      || rootBundle.rootClusterManifest.splitManifest.finalTestClusters.length !== 0) {
    fail('selection root manifest is not restricted to the twelve model-selection roots',
      'R494_MODEL_SELECTION_PARTITION_INVALID');
  }
  const cells = [];
  for (const cell of activeCells) {
    const scenarios = rootBundle.scenariosByCell.get(cell.key) || [];
    if (scenarios.length !== 12) {
      fail('each active population/mode cell must consume exactly twelve model-selection roots',
        'R494_MODEL_SELECTION_CELL_ROOT_COUNT_INVALID');
    }
    const cellRuntime = buildCellRuntime(api, cell, scenarios, runtime);
    const featureProvider = runtime.SelfPlay.resolveRegisteredRolloutFeatureProvider(PROVIDER_ID);
    if (!featureProvider) {
      fail('registered R273 rollout feature provider is unavailable',
        'R494_MODEL_SELECTION_FEATURE_PROVIDER_MISSING');
    }
    const featureIdentity = providerIdentityFromLock(lock);
    if (!same(featureIdentity, frozenPlan.providerIdentity)
        || featureProvider.id !== featureIdentity.id
        || featureProvider.version !== featureIdentity.version
        || featureProvider.configSha256 !== featureIdentity.configSha256
        || featureProvider.sourceSha256 !== featureIdentity.sourceSha256) {
      fail('runtime registered rollout feature provider differs from the frozen candidate shortlist',
        'R494_MODEL_SELECTION_FEATURE_PROVIDER_MISMATCH');
    }
    const tournament = runtime.SelfPlay.runSelfPlayTournament({
      scenarios,
      policies: { A: cell.policies.policyA, B: cell.policies.policyB },
      legalActionsProvider: cellRuntime.legalActionsProvider,
      legalActionProviderId: cellRuntime.offlineProvider.providerId,
      legalActionProviderConfigHash: cellRuntime.offlineProvider.providerConfigSha256,
      rolloutFeatureProvider: featureProvider.provider,
      rolloutFeatureProviderIdentity: featureIdentity,
      maxPlies: SELF_PLAY_MAX_PLIES,
      maxPairs: SELF_PLAY_MAX_PAIRS
    });
    const rootsByCluster = new Map(scenarios.map(scenario => [
      scenario.initialStateCluster,
      {
        splitPartition: scenario.splitPartition,
        initialStateSha256: scenario.initialStateSha256,
        sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
        sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
        populationRootReceiptSha256: scenario.populationRootReceiptSha256
      }
    ]));
    const declaredPoliciesByKey = new Map([
      cell.policies.policyA,
      cell.policies.policyB
    ].map(policy => {
      const identity = {
        id: policy.id,
        version: policy.version,
        configSha256: policy.configSha256
      };
      return [`${identity.id}@${identity.version}:${identity.configSha256}`, identity];
    }));
    if (declaredPoliciesByKey.size !== 2) {
      fail('selection tournament requires two distinct declared policy identities',
        'R494_MODEL_SELECTION_POLICY_IDENTITY_INVALID');
    }
    const policyGroups = [];
    for (const [policyKey, rows] of Object.entries(tournament.rolloutsByPolicy || {}).sort((a, b) =>
      a[0].localeCompare(b[0]))) {
      const expectedPolicyIdentity = declaredPoliciesByKey.get(policyKey);
      if (!expectedPolicyIdentity) {
        fail('selection tournament emitted rollouts for an undeclared policy identity',
          'R494_MODEL_SELECTION_POLICY_PROVENANCE_MISMATCH');
      }
      validateEvaluationRollouts(rows, rootsByCluster, cell, trainingClusters, runtime,
        expectedPolicyIdentity);
    }
    for (const group of shortlist.candidateGroups.filter(row =>
      row.descriptor.cellKey === cell.key)) {
      const expectedPolicyIdentity = declaredPoliciesByKey.get(group.descriptor.policyKey);
      if (!expectedPolicyIdentity || !same(expectedPolicyIdentity, group.descriptor.policyIdentity)) {
        fail('trained WPR candidate group is not bound to either declared tournament policy',
          'R494_MODEL_SELECTION_POLICY_PROVENANCE_MISMATCH');
      }
      const policyRows = tournament.rolloutsByPolicy[group.descriptor.policyKey] || [];
      validateEvaluationRollouts(policyRows, rootsByCluster, cell, trainingClusters, runtime,
        expectedPolicyIdentity);
      const evaluation = evaluateCandidateGroup(group, policyRows, runtime);
      policyGroups.push(Object.assign({}, group.descriptor, evaluation));
    }
    const rootRows = [...rootsByCluster.entries()].map(([clusterId, root]) =>
      Object.assign({ clusterId }, root)).sort((a, b) => a.clusterId.localeCompare(b.clusterId));
    cells.push({
      cellKey: cell.key,
      populationId: cell.populationId,
      matchMode: cell.matchMode,
      populationContractSha256: cell.populationContract.sha256,
      disposition: policyGroups.every(group =>
        group.disposition === 'SELECTED_DEVELOPMENT_CANDIDATE')
        ? 'SELECTION_COMPLETED_WITH_DEVELOPMENT_CANDIDATES'
        : 'SELECTION_COMPLETED_WITH_NOT_QUALIFIED_POLICY_GROUPS',
      selectionRoots: rootRows,
      tournament: {
        scheduledPairCount: tournament.pairs.length + tournament.blockedMatches.length,
        completedPairCount: tournament.pairs.length,
        blockedPairCount: tournament.blockedMatches.length,
        completedGameCount: tournament.pairs.reduce((sum, pair) => sum + pair.games.length, 0),
        blockedMatches: tournament.blockedMatches
      },
      policyGroups
    });
  }
  const notRunCells = frozenPlan.cells.filter(cell =>
    cell.disposition === 'NOT_RUN_NO_TRAINED_WPR_MODELS').map(cell => ({
      cellKey: cell.cellKey,
      populationId: cell.populationId,
      matchMode: cell.matchMode,
      disposition: 'NOT_RUN_NO_TRAINED_WPR_MODELS',
      selectionRoots: [],
      tournament: { scheduledPairCount: 0, completedPairCount: 0, blockedPairCount: 0, completedGameCount: 0, blockedMatches: [] },
      policyGroups: []
    }));
  const combinedCells = frozenPlan.cells.map(planCell => {
    const result = cells.find(cell => cell.cellKey === planCell.cellKey)
      || notRunCells.find(cell => cell.cellKey === planCell.cellKey);
    if (!result) {
      fail('selection receipt omits a preregistered population/mode cell',
        'R494_MODEL_SELECTION_CELL_MATRIX_INCOMPLETE');
    }
    return result;
  });
  const receiptCore = {
    schema: RECEIPT_SCHEMA,
    planSha256: frozenPlan.planSha256,
    candidateManifestSha256: frozenPlan.candidateManifestSha256,
    trainingReceiptSha256: frozenPlan.trainingReceiptSha256,
    trainingLockSha256: frozenPlan.trainingLockSha256,
    trainingLockIdentitySha256: frozenPlan.trainingLockIdentitySha256,
    trainingSourceCommit: frozenPlan.trainingSourceCommit,
    selectionRunnerCommit: frozenPlan.selectionRunnerCommit,
    selectionWorkflowCommit: process.env.VEYRA_SELECTION_WORKFLOW_COMMIT || null,
    evidenceClassification: 'engine_self_play_model_selection_development',
    ...(IS_R557_V4 ? {
      evidenceScope: frozenPlan.evidenceScope,
      observedSourceMatchClusterCount: frozenPlan.observedSourceMatchClusterCount,
      observedGameWprQualification: frozenPlan.observedGameWprQualification
    } : {}),
    qualificationEligible: false,
    actionSelectionQualified: false,
    actionSubmissionEnabled: false,
    modelSelectionPartitionAccessed: true,
    calibrationPartitionAccessed: false,
    finalTestPartitionAccessed: false,
    trainingPartitionReusedForScoring: false,
    modelSelectionSeedCount: 12,
    generatedSourceRootCount: rootBundle.sourceRoots.length,
    generatedPopulationRootCount: rootBundle.sourceRoots.length * activeCells.length,
    rootClusterManifest: rootBundle.rootClusterManifest,
    sourceRootReceiptRegistrySha256: rootBundle.sourceRootReceiptRegistrySha256,
    populationRootReceiptRegistrySha256: rootBundle.populationRootReceiptRegistrySha256,
    candidateSet: {
      modelVariant: 'R273 public-state WPR logistic model',
      hyperparameterAxis: 'L2 lambda only',
      candidatesPerPolicy: CANDIDATE_LAMBDAS.length,
      lambdas: CANDIDATE_LAMBDAS.slice(),
      policyGroups: shortlist.policyGroupCount,
      candidateCount: shortlist.candidateCount,
      manifestSha256: shortlist.candidateManifestSha256
    },
    scoring: frozenPlan.scoring,
    floors: frozenPlan.floors,
    budget: frozenPlan.budget,
    candidateCoverage: {
      disposition: training.candidateCoverage.disposition,
      scope: training.candidateCoverage.scope,
      receiptSha256: null,
      actionSelectionQualification: 'NOT_QUALIFIED_COVERAGE_NOT_ESTABLISHED'
    },
    cells: combinedCells
  };
  const receipt = Object.freeze(Object.assign({}, receiptCore, {
    receiptSha256: runtime.Learning.digest(receiptCore)
  }));
  writeJsonExclusive(output, receipt, 'R494_MODEL_SELECTION_ALREADY_EXECUTED');
  return receipt;
}
function prepareAndWritePlan(args) {
  const runtime = loadModules();
  const training = readJson(args.training, 'training receipt');
  const lock = readJson(args.preregistration, 'training preregistration');
  const plan = buildSelectionPlan(training, lock, runtime, args.training);
  writeJsonExclusive(args.planOutput, plan, 'R494_MODEL_SELECTION_PLAN_ALREADY_EXISTS');
  return plan;
}
function reserveAndWriteMarker(args) {
  const runtime = loadModules();
  const training = readJson(args.training, 'training receipt');
  const lock = readJson(args.preregistration, 'training preregistration');
  const plan = readJson(args.plan, 'frozen model-selection plan');
  validateSelectionPlan(plan, training, lock, runtime, args.training);
  return reserveSelectionAttempt(plan, args.attemptMarker, runtime);
}
function reserveAndExecute(args) {
  const runtime = loadModules();
  const training = readJson(args.training, 'training receipt');
  const lock = readJson(args.preregistration, 'training preregistration');
  const plan = readJson(args.plan, 'frozen model-selection plan');
  const marker = readJson(args.attemptMarker, 'model-selection attempt marker');
  validateSelectionPlan(plan, training, lock, runtime, args.training);
  validateAttemptMarker(marker, plan, runtime);
  const api = require(path.join(ROOT, 'dist/veyra-headless-runtime-r508.cjs'));
  return executeSelection(training, lock, plan, marker, args.output, api, runtime, args.training);
}
function parseArgs(argv) {
  const options = { preparePlan: false, reserve: false, execute: false };
  const keys = new Map([
    ['--training', 'training'],
    ['--preregistration', 'preregistration'],
    ['--plan', 'plan'],
    ['--plan-output', 'planOutput'],
    ['--attempt-marker', 'attemptMarker'],
    ['--output', 'output']
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--prepare-plan') options.preparePlan = true;
    else if (arg === '--reserve') options.reserve = true;
    else if (arg === '--execute') options.execute = true;
    else if (keys.has(arg)) {
      const name = keys.get(arg);
      options[name] = argv[++index];
      if (!options[name]) fail(arg + ' requires a path', 'R494_MODEL_SELECTION_ARGUMENT_INVALID');
    } else {
      fail('unsupported command-line option: ' + arg, 'R494_MODEL_SELECTION_ARGUMENT_INVALID');
    }
  }
  if ([options.preparePlan, options.reserve, options.execute].filter(Boolean).length !== 1) {
    fail('select exactly one of --prepare-plan, --reserve or --execute',
      'R494_MODEL_SELECTION_ARGUMENT_INVALID');
  }
  if (!options.training || !options.preregistration) {
    fail('training and preregistration artifact paths are required', 'R494_MODEL_SELECTION_ARGUMENT_INVALID');
  }
  if (options.preparePlan && !options.planOutput) {
    fail('--prepare-plan requires --plan-output', 'R494_MODEL_SELECTION_ARGUMENT_INVALID');
  }
  if (options.reserve && (!options.plan || !options.attemptMarker)) {
    fail('--reserve requires --plan and --attempt-marker', 'R494_MODEL_SELECTION_ARGUMENT_INVALID');
  }
  if (options.execute && (!options.plan || !options.attemptMarker || !options.output)) {
    fail('--execute requires --plan, --attempt-marker and --output',
      'R494_MODEL_SELECTION_ARGUMENT_INVALID');
  }
  return options;
}
function main(argv) {
  const options = parseArgs(argv || process.argv.slice(2));
  let result;
  if (options.preparePlan) result = prepareAndWritePlan(options);
  else if (options.reserve) result = reserveAndWriteMarker(options);
  else result = reserveAndExecute(options);
  const summary = options.preparePlan ? {
    status: result.status,
    planSha256: result.planSha256,
    candidateManifestSha256: result.candidateManifestSha256,
    modelSelectionSeedCount: result.modelSelectionSeedCount,
    candidateCount: result.candidateCount,
    policyGroupCount: result.policyGroupCount,
    output: options.planOutput
  } : options.reserve ? {
    status: result.disposition,
    markerSha256: result.markerSha256,
    planSha256: result.planSha256,
    output: options.attemptMarker
  } : {
    status: 'selection_receipt_written',
    receiptSha256: result.receiptSha256,
    modelSelectionPartitionAccessed: true,
    calibrationPartitionAccessed: false,
    finalTestPartitionAccessed: false,
    output: options.output
  };
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  return 0;
}
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) {
    process.stderr.write(JSON.stringify({
      code: error.code || 'R494_MODEL_SELECTION_FAILED',
      message: String(error.message || error).slice(0, 700)
    }) + '\n');
    process.exitCode = 1;
  }
}
module.exports = Object.freeze({
  PLAN_SCHEMA,
  ATTEMPT_SCHEMA,
  RECEIPT_SCHEMA,
  loadModules,
  CANDIDATE_LAMBDAS,
  MIN_DECISIVE_ROLLOUTS,
  MIN_DECISIVE_CLUSTERS,
  MIN_V4_TRAINING_SOURCE_CLUSTERS,
  PRESELECTION_GATE_SCHEMA,
  providerIdentityFromLock,
  buildR557V4PreselectionGate,
  validatePrerequisites,
  verifyTrainingReceipt,
  validateTrainingRootManifest,
  validateTrainingModelRows,
  validateSelectionSeedInventory,
  validateModelPolicyKey,
  buildCandidateShortlist,
  buildSelectionPlan,
  getR557V4SelectionTrainingAuthorization,
  validateSelectionPlan,
  validateCurrentMainSourceAgainstTrainingLock,
  reserveSelectionAttempt,
  validateAttemptMarker,
  buildModelSelectionRootBundle,
  buildCellRuntime,
  countOutcomes,
  selectCandidateWinner,
  evaluateCandidateGroup,
  validateEvaluationRollouts,
  executeSelection,
  parseArgs,
  main
});
