'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(process.env.VEYRA_CALIBRATION_SOURCE_ROOT || path.resolve(__dirname, '..'));
process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
const ROOT_GENERATOR_VERSION = 'r557.4';
const PROVIDER_ID = 'veyra-public-state-win-features';
const POPULATIONS = Object.freeze([
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
]);
const MODES = Object.freeze(['1v1', '5v5']);
const PLAN_SCHEMA = 'veyra.plan07.stage_d.calibration_plan.r495_v4.v1';
const ATTEMPT_SCHEMA = 'veyra.plan07.stage_d.calibration_attempt.r495_v4.v1';
const RECEIPT_SCHEMA = 'veyra.plan07.stage_d.calibration_receipt.r495_v4.v1';
const CALIBRATION_ONCE_TAG = 'veyra-plan07-r557-v4-model-calibration-r495-once';
const MIN_DECISIVE_ROLLOUTS = 20;
const MIN_DECISIVE_CLUSTERS = 5;
const BOOTSTRAP_REPLICATES = 500;
const CALIBRATION_UNCERTAINTY_INTERVALS = Object.freeze([
  'prevalence', 'brier', 'brier_baseline', 'brier_skill_score',
  'log_loss', 'log_loss_baseline', 'log_loss_skill_score',
  'fixed_bin_ece', 'adaptive_equal_mass_ece', 'calibration_intercept',
  'calibration_slope', 'roc_auc', 'precision_recall_average_precision'
]);
const TRAINING_ROOT_COUNT = 20;
const MODEL_SELECTION_ROOT_COUNT = 12;
const CALIBRATION_ROOT_COUNT = 12;
const FINAL_TEST_ROOT_COUNT = 12;
const MIN_TRAINING_ROOT_CLUSTERS = 12;
const MAX_CROSSFIT_FOLDS = 5;
const MIN_ROOTS_PER_FOLD = 5;
const MIN_OOF_ROWS_PER_FOLD = 2;
const MIN_OOF_ROWS_PER_CLASS_PER_FOLD = 1;
const MIN_OOF_DECISIVE_CLUSTERS_PER_FOLD = 2;
const R557_V4_CALIBRATION_AUTHORIZATION_BY_PLAN = new WeakMap();
const CROSSFIT_FOLD_PROTOCOL = Object.freeze({ id:'r557_v4_balanced_independent_source_root_crossfit_v1',
  unit:'independent_source_root_cluster', partitions:['training','calibration'], minimumIndependentClustersPerFold:5,
  maximumFoldCount:5, foldCountRule:'min(5, floor(combined_independent_root_clusters / 5))',
  distribution:'balanced_cluster_count_difference_at_most_one', minimumOofRowsPerFold:2,
  minimumOofRowsPerClassPerFold:1, minimumOofDecisiveClustersPerFold:2, clusterOverlapAllowed:false });
const CALIBRATION_EVALUATOR_DEPENDENCIES = Object.freeze([
  'package.json','package-lock.json','scripts/run_stage_d_training.js','scripts/run_stage_d_training_r557_v4.js',
  'scripts/run_stage_d_model_selection.js','scripts/run_stage_d_model_selection_r557_v4.js',
  'scripts/candidate_coverage_bridge.js','training/pipeline/engine_selfplay_learning.js',
  'training/pipeline/engine_learning_pipeline.js','training/pipeline/engine_selfplay_runner.js',
  'training/pipeline/engine_simulator_root_source.js','training/wpr/engine_selfplay_wpr_population.js',
  'training/opponents/game_ai_behavior_policy_r376.js','training/opponents/engine_hybrid_policy_r377.js',
  'src/strategy/strategic_counterfactual_runner.js','src/core/turn_scheduler.js',
  'data/skill_book.json','data/skill_riders.json','dist/veyra-headless-runtime-r508.cjs']);

function fail(message, code = 'R495_V4_MODEL_CALIBRATION_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a nonempty string', 'R495_V4_IDENTITY_INVALID');
  return value.trim();
}
function requireSha(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail(label + ' must be a SHA-256 digest', 'R495_V4_IDENTITY_INVALID');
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
  if (!fs.existsSync(resolved)) fail(label + ' artifact does not exist: ' + resolved, 'R495_V4_INPUT_MISSING');
  try {
    return JSON.parse(fs.readFileSync(resolved, 'utf8'));
  } catch (_error) {
    fail(label + ' artifact is not valid JSON', 'R495_V4_INPUT_INVALID');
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
        code || 'R495_V4_ALREADY_EXISTS');
    }
    throw error;
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
  return resolved;
}
function loadModules() {
  process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
  global.nativeRequire = require;
  global.__nativeRequire = require;
  global.__require = moduleId => require(path.resolve(ROOT, moduleId));
  const Learning = require(path.join(ROOT, 'training/pipeline/engine_selfplay_learning.js'));
  const R419 = require(path.join(ROOT, 'training/wpr/engine_selfplay_wpr_population.js'));
  const RootSourceModule = require(path.join(ROOT, 'training/pipeline/engine_simulator_root_source.js'));
  const RootSource = Object.freeze({
    getRootGeneratorConfig: RootSourceModule.getRootGeneratorConfig,
    getRootGeneratorConfigSha256: RootSourceModule.getRootGeneratorConfigSha256,
    getSeedManifestSha256: RootSourceModule.getSeedManifestSha256,
    getTrainingSeedInventory: RootSourceModule.getTrainingSeedInventory,
    validateR557V4SelectionReceipt: RootSourceModule.validateR557V4SelectionReceipt,
    getCalibrationSeedInventory: RootSourceModule.getCalibrationSeedInventory,
    authorizeR557V4Calibration: RootSourceModule.authorizeR557V4Calibration,
    generateSourceRoot: RootSourceModule.generateSourceRoot,
    generatePopulationRoot: RootSourceModule.generatePopulationRoot
  });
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
  if (!isRecord(artifact)) fail(label + ' must be an object', 'R495_V4_ARTIFACT_INVALID');
  const core = Object.assign({}, artifact);
  delete core[digestKey];
  if (requireSha(artifact[digestKey], label + '.' + digestKey) !== Stack.Learning.digest(core)) {
    fail(label + ' digest does not reproduce its immutable artifact', 'R495_V4_ARTIFACT_DIGEST_MISMATCH');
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
    'R495_V4_PROVIDER_IDENTITY_MISSING');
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
      'R495_V4_PROVIDER_INVALID');
  }
  return scenario.initialState.map(unit => {
    const canonicalKit = skillBook.kits && skillBook.kits[unit.class];
    if (!Array.isArray(canonicalKit) || canonicalKit.length === 0) {
      fail('R557 roster class has no canonical reference kit', 'R495_V4_LOADOUT_KIT_MISSING');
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
    'R495_V4_INITIAL_ACTOR_MISSING');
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
        'R495_V4_PARTITION_INVALID');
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
  const trainingManifest=training?.source?.rootClusterManifest, selectionManifest=selectionReceipt?.rootClusterManifest;
  const trainingSplit=trainingManifest?.splitManifest, selectionSplit=selectionManifest?.splitManifest;
  const valid=(rows,n)=>Array.isArray(rows)&&rows.length===n&&rows.every(x=>typeof x==='string'&&x.trim())&&new Set(rows).size===n;
  const trainingSplitCore = isRecord(trainingSplit) ? {
    trainingClusters: trainingSplit.trainingClusters,
    modelSelectionClusters: trainingSplit.modelSelectionClusters,
    calibrationClusters: trainingSplit.calibrationClusters,
    finalTestClusters: trainingSplit.finalTestClusters
  } : null;
  const selectionSplitCore = isRecord(selectionSplit) ? {
    trainingClusters: selectionSplit.trainingClusters,
    modelSelectionClusters: selectionSplit.modelSelectionClusters,
    calibrationClusters: selectionSplit.calibrationClusters,
    finalTestClusters: selectionSplit.finalTestClusters
  } : null;
  const trainingManifestCore = isRecord(trainingManifest) ? { ...trainingManifest } : null;
  const selectionManifestCore = isRecord(selectionManifest) ? { ...selectionManifest } : null;
  if (trainingManifestCore) delete trainingManifestCore.sha256;
  if (selectionManifestCore) delete selectionManifestCore.sha256;
  if(!isRecord(trainingManifest)||trainingManifest.splitPartitionScope!=='training'||!isRecord(trainingSplit)
    ||!valid(trainingSplit.trainingClusters,TRAINING_ROOT_COUNT)||trainingSplit.modelSelectionClusters?.length!==0
    ||trainingSplit.calibrationClusters?.length!==0||trainingSplit.finalTestClusters?.length!==0
    ||Stack.Learning.digest(trainingSplitCore)!==trainingSplit.sha256
    ||Stack.Learning.digest(trainingManifestCore)!==trainingManifest.sha256
    ||!isRecord(selectionManifest)||selectionManifest.splitPartitionScope!=='model_selection'||!isRecord(selectionSplit)
    ||!valid(selectionSplit.modelSelectionClusters,MODEL_SELECTION_ROOT_COUNT)||selectionSplit.trainingClusters?.length!==0
    ||selectionSplit.calibrationClusters?.length!==0||selectionSplit.finalTestClusters?.length!==0
    ||Stack.Learning.digest(selectionSplitCore)!==selectionSplit.sha256
    ||Stack.Learning.digest(selectionManifestCore)!==selectionManifest.sha256)
    fail('R557.4 upstream manifests must prove digest-valid training-only 20-root and selection-only 12-root scopes','R495_V4_ROOT_CLUSTER_MATRIX_INVALID');
  const a=new Set(trainingSplit.trainingClusters);
  if(selectionSplit.modelSelectionClusters.some(cluster=>a.has(cluster)))fail('training and selection roots overlap','R495_V4_ROOT_PARTITION_OVERLAP');
  return {trainingClusters:trainingSplit.trainingClusters.slice().sort(),selectionClusters:selectionSplit.modelSelectionClusters.slice().sort()};
}

function validateCalibrationSeedInventory(
  calibrationInventory,lock,training,selectionPlan,selectionReceipt,Stack,calibrationAuthorization
) {
  if (!isRecord(calibrationInventory)
      || calibrationInventory.schema !== 'veyra.plan07.simulator_root_seed_inventory.r557.v4.calibration.v1'
      || calibrationInventory.rootGeneratorVersion !== ROOT_GENERATOR_VERSION
      || calibrationInventory.splitPartitionScope !== 'calibration'
      || !Array.isArray(calibrationInventory.seeds)
      || calibrationInventory.seeds.length !== CALIBRATION_ROOT_COUNT
      || calibrationInventory.selectionReceiptSha256 !== selectionReceipt?.receiptSha256
      || calibrationInventory.selectionPlanSha256 !== selectionPlan?.planSha256
      || calibrationInventory.selectionWorkflowCommit !== selectionReceipt?.selectionWorkflowCommit
      || calibrationInventory.trainingReceiptSha256 !== training?.receiptSha256) {
    fail('R557.4 calibration inventory is not bound to the completed attested R494 selection receipt',
      'R495_V4_CALIBRATION_INVENTORY_INVALID');
  }
  if (lock?.r557?.rootGeneratorVersion !== ROOT_GENERATOR_VERSION
      || Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION) !== lock.r557.seedManifestSha256
      || calibrationInventory.seedManifestSha256 !== lock.r557.seedManifestSha256) {
    fail('R557.4 calibration inventory differs from the frozen training lock',
      'R495_V4_SEED_MANIFEST_MISMATCH');
  }
  const trainingInventory = Stack.RootSource.getTrainingSeedInventory(ROOT_GENERATOR_VERSION);
  if (!Array.isArray(lock.r557.trainingSeedIds)
      || trainingInventory.seeds.length !== TRAINING_ROOT_COUNT
      || !same(trainingInventory.seeds.map(row => row.seedId).sort(),
        lock.r557.trainingSeedIds.slice().sort(), Stack)) {
    fail('training seed IDs differ from exact preregistration',
      'R495_V4_TRAINING_SEED_MISMATCH');
  }
  // Calibration consumes the signed R494 receipt's source-root identities.
  // It never re-opens or re-issues the model-selection seed inventory.
  const selectedSeedIds = selectionPlan.modelSelectionSeeds.map(row => row.seedId).sort();
  const receiptSeedIds = new Set();
  for (const cell of selectionReceipt.rootClusterManifest.cells) {
    for (const root of cell.roots) receiptSeedIds.add(root.sourceRootReceipt.identity.seedId);
  }
  if (selectedSeedIds.length !== MODEL_SELECTION_ROOT_COUNT
      || receiptSeedIds.size !== MODEL_SELECTION_ROOT_COUNT
      || !same(selectedSeedIds, [...receiptSeedIds].sort(), Stack)) {
    fail('R494 plan does not bind the exact twelve model-selection root receipts',
      'R495_V4_SELECTION_SEED_MISMATCH');
  }
  const expectedInventory = Stack.RootSource.getCalibrationSeedInventory(
    ROOT_GENERATOR_VERSION, selectionReceipt, calibrationAuthorization
  );
  if (!same(calibrationInventory, expectedInventory, Stack)) {
    fail('calibration inventory differs from the exact receipt-attested partition source',
      'R495_V4_CALIBRATION_INVENTORY_INVALID');
  }
  validateUpstreamRootClusterPartitions(training,selectionReceipt,Stack);
  return calibrationInventory.seeds.slice().sort((a,b)=>a.seedId.localeCompare(b.seedId));
}
function selectedGroupRecords(training, lock, selectionPlan, selectionReceipt, Stack) {
  const shortlist = Stack.Selector.buildCandidateShortlist(training, lock, Stack);
  if (shortlist.candidateManifestSha256 !== selectionPlan.candidateManifestSha256
      || shortlist.candidateManifestSha256 !== selectionReceipt.candidateManifestSha256
      || shortlist.candidateCount !== selectionReceipt.candidateSet.candidateCount
      || shortlist.policyGroupCount !== selectionReceipt.candidateSet.policyGroups) {
    fail('R494 selected candidate manifest no longer reproduces the exact training/preregistration source',
      'R495_V4_SELECTION_CANDIDATE_MANIFEST_MISMATCH');
  }
  const records = [];
  const summaries = [];
  for (const cell of selectionPlan.cells) {
    const receiptCell = selectionReceipt.cells.find(row => row.cellKey === cell.cellKey);
    if (!receiptCell) fail('R494 receipt omits a preregistered cell', 'R495_V4_SELECTION_CELL_MATRIX_INVALID');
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
          'R495_V4_SELECTION_GROUP_BINDING_MISMATCH');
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
          'R495_V4_SELECTED_MODEL_BINDING_MISMATCH');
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
function validateFrozenSelectionPlan(selectionPlan, training, lock, selectionReceipt, Stack = loadModules()) {
  if (!isRecord(selectionPlan)
      || selectionPlan.schema !== Stack.Selector.PLAN_SCHEMA
      || selectionPlan.status !== 'frozen_pre_read') {
    fail('R494 frozen plan must be the exact immutable pre-read candidate plan',
      'R495_V4_SELECTION_PLAN_INVALID');
  }
  const planCore = { ...selectionPlan };
  delete planCore.planSha256;
  if (Stack.Learning.digest(planCore) !== selectionPlan.planSha256) {
    fail('R494 frozen selection plan digest does not reproduce',
      'R495_V4_SELECTION_PLAN_DIGEST_MISMATCH');
  }
  if (selectionPlan.trainingReceiptSha256 !== training?.receiptSha256
      || selectionPlan.trainingSourceCommit !== training?.sourceCommit
      || selectionPlan.trainingLockSha256 !== lock?.lockSha256
      || selectionPlan.trainingLockIdentitySha256 !== lock?.identitySha256
      || !/^[a-f0-9]{40}$/.test(selectionPlan.selectionRunnerCommit || '')
      || !/^[a-f0-9]{40}$/.test(selectionPlan.selectionWorkflowCommit || '')
      || !Array.isArray(selectionPlan.modelSelectionSeeds)
      || selectionPlan.modelSelectionSeeds.length !== MODEL_SELECTION_ROOT_COUNT
      || selectionPlan.modelSelectionSeeds.some(row =>
        !isRecord(row) || typeof row.seedId !== 'string' || !row.seedId.trim()
        || !Number.isSafeInteger(row.seed))
      || new Set(selectionPlan.modelSelectionSeeds.map(row => row.seedId)).size !== MODEL_SELECTION_ROOT_COUNT) {
    fail('R494 frozen plan does not bind the exact training/lock and twelve selection identities',
      'R495_V4_SELECTION_PLAN_BINDING_MISMATCH');
  }
  Stack.RootSource.validateR557V4SelectionReceipt(selectionReceipt);
  if (selectionReceipt.planSha256 !== selectionPlan.planSha256
      || selectionReceipt.candidateManifestSha256 !== selectionPlan.candidateManifestSha256
      || selectionReceipt.trainingReceiptSha256 !== training.receiptSha256
      || selectionReceipt.trainingSourceCommit !== training.sourceCommit
      || selectionReceipt.trainingLockSha256 !== lock.lockSha256
      || selectionReceipt.trainingLockIdentitySha256 !== lock.identitySha256
      || selectionReceipt.selectionRunnerCommit !== selectionPlan.selectionRunnerCommit
      || selectionReceipt.selectionWorkflowCommit !== selectionPlan.selectionWorkflowCommit
      || selectionReceipt.modelSelectionSeedCount !== MODEL_SELECTION_ROOT_COUNT) {
    fail('signed R494 receipt does not bind the exact frozen plan and upstream training identities',
      'R495_V4_SELECTION_RECEIPT_PLAN_MISMATCH');
  }
  const manifest = selectionReceipt.rootClusterManifest;
  const receiptSeedIds = new Set();
  for (const cell of manifest.cells) {
    for (const root of cell.roots) {
      const seedId = root?.sourceRootReceipt?.identity?.seedId;
      if (typeof seedId !== 'string' || !seedId.trim()) {
        fail('signed R494 root receipt is missing its source seed identity',
          'R495_V4_SELECTION_ROOT_SEED_ID_INVALID');
      }
      receiptSeedIds.add(seedId);
    }
  }
  const planSeedIds = selectionPlan.modelSelectionSeeds.map(row => row.seedId).sort();
  if (receiptSeedIds.size !== MODEL_SELECTION_ROOT_COUNT
      || !same([...receiptSeedIds].sort(), planSeedIds, Stack)) {
    fail('R494 frozen plan selection seed IDs differ from the signed selection-root receipts',
      'R495_V4_SELECTION_SEED_MISMATCH');
  }
  return selectionPlan;
}
function buildCalibrationEvaluatorIdentity(Stack=loadModules()) {
  const dependencyFiles=CALIBRATION_EVALUATOR_DEPENDENCIES.map(relativePath=>{const file=path.resolve(ROOT,relativePath);
    if(!fs.existsSync(file)||!fs.statSync(file).isFile())fail('missing evaluator dependency '+relativePath,'R495_V4_EVALUATOR_DEPENDENCY_MISSING');
    return {path:relativePath,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')};});
  const implementation={crossFit:String(Stack.Pipeline.fitCrossFittedWprCalibration),
    validateCalibration:String(Stack.Pipeline.validateWprCalibrationArtifact),
    validateModelBinding:String(Stack.Pipeline.validateWprCalibrationModelBinding),
    trainWpr:String(Stack.Learning.trainWpr),predictWpr:String(Stack.Learning.predictWpr),
    validateWprModel:String(Stack.Learning.validateWprModel),validateRollout:String(Stack.Learning.validateRollout),
    runSelfPlay:String(Stack.SelfPlay.runSelfPlayTournament),generateSourceRoot:String(Stack.RootSource.generateSourceRoot),
    generatePopulationRoot:String(Stack.RootSource.generatePopulationRoot)};
  const core={schema:'veyra.plan07.stage_d.calibration_evaluator_identity.r557_v4.v1',protocolVersion:ROOT_GENERATOR_VERSION,
    calibrationRunnerPath:'scripts/run_stage_d_calibration_r557_v4.js',
    calibrationRunnerSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),
    calibrationWorkflowCommit:process.env.VEYRA_CALIBRATION_WORKFLOW_SHA||process.env.GITHUB_SHA||null,trainingSourceCommit:process.env.VEYRA_CALIBRATION_TRAINING_SOURCE_COMMIT||null,
    dependencyFiles,implementationSha256:Stack.Learning.digest(implementation),
    learnerCalibrationDependencyIdentity:Stack.Learning.getWprCalibrationDependencyImplementationIdentity()};
  return Object.freeze({...core,identitySha256:Stack.Learning.digest(core)});
}

function validateRegisteredFeatureProvider(Stack,providerIdentity) {
  if(!isRecord(providerIdentity))fail('locked R273 feature-provider identity is required','R495_V4_PROVIDER_IDENTITY_MISSING');
  const featureProvider=Stack.SelfPlay.resolveRegisteredRolloutFeatureProvider(PROVIDER_ID);
  if(!featureProvider||featureProvider.id!==providerIdentity.id||featureProvider.version!==providerIdentity.version
    ||featureProvider.configSha256!==providerIdentity.configSha256||featureProvider.sourceSha256!==providerIdentity.sourceSha256)
    fail('registered R273 WPR provider differs from the immutable training-lock identity',
      'R495_V4_FEATURE_PROVIDER_MISMATCH');
  return featureProvider;
}
function buildCalibrationPlan(
  training,lock,selectionPlan,selectionReceipt,Stack=loadModules(),
  trainingReceiptPath=null,selectionReceiptPath=null
) {
  Stack.Selector.validatePrerequisites(training,lock,Stack);
  Stack.Selector.validateCurrentMainSourceAgainstTrainingLock(lock,ROOT);
  const frozen=validateFrozenSelectionPlan(selectionPlan,training,lock,selectionReceipt,Stack);
  if(!isRecord(selectionReceipt)||selectionReceipt.schema!==Stack.Selector.RECEIPT_SCHEMA)fail('exact R494 v4 receipt required','R495_V4_SELECTION_RECEIPT_INVALID');
  verifyArtifactDigest(selectionReceipt,'receiptSha256','selection receipt',Stack);
  const split=selectionReceipt.rootClusterManifest?.splitManifest;
  if(selectionReceipt.planSha256!==frozen.planSha256||selectionReceipt.trainingReceiptSha256!==training.receiptSha256
    ||selectionReceipt.trainingLockSha256!==lock.lockSha256||selectionReceipt.trainingLockIdentitySha256!==lock.identitySha256
    ||selectionReceipt.trainingSourceCommit!==frozen.trainingSourceCommit||selectionReceipt.selectionRunnerCommit!==frozen.selectionRunnerCommit
    ||selectionReceipt.selectionWorkflowCommit!==frozen.selectionWorkflowCommit
    ||selectionReceipt.modelSelectionPartitionAccessed!==true||selectionReceipt.calibrationPartitionAccessed!==false
    ||selectionReceipt.finalTestPartitionAccessed!==false||selectionReceipt.qualificationEligible!==false
    ||selectionReceipt.actionSelectionQualified!==false||selectionReceipt.actionSubmissionEnabled!==false
    ||selectionReceipt.modelSelectionSeedCount!==12||!isRecord(split)||split.trainingClusters?.length!==0
    ||split.modelSelectionClusters?.length!==12||split.calibrationClusters?.length!==0||split.finalTestClusters?.length!==0)
    fail('R494 receipt differs from frozen upstream or crosses split boundary','R495_V4_SELECTION_UPSTREAM_SCOPE_INVALID');
  const calibrationAuthorization = Stack.RootSource.authorizeR557V4Calibration(
    training, lock, trainingReceiptPath, selectionReceipt, selectionReceiptPath
  );
  const calibrationInventory=Stack.RootSource.getCalibrationSeedInventory(
    ROOT_GENERATOR_VERSION,selectionReceipt,calibrationAuthorization
  );
  const calibrationSeeds=validateCalibrationSeedInventory(
    calibrationInventory,lock,training,frozen,selectionReceipt,Stack,calibrationAuthorization
  );
  const selection=selectedGroupRecords(training,lock,frozen,selectionReceipt,Stack);
  if(!selection.records.length)fail('no selected development models; do not reserve calibration roots','R495_V4_NO_SELECTED_DEVELOPMENT_MODELS');
  const providerIdentity=providerIdentityFromLock(lock);
  validateRegisteredFeatureProvider(Stack,providerIdentity);
  const trainingPolicyCoverage=validateSelectedTrainingCoverage(selection,training,lock,selectionReceipt,providerIdentity,Stack);
  const evaluatorIdentity=buildCalibrationEvaluatorIdentity(Stack);
  const cells=selection.cells.map(cell=>{const upstream=frozen.cells.find(row=>row.cellKey===cell.cellKey);return {
    cellKey:cell.cellKey,populationId:cell.populationId,matchMode:cell.matchMode,disposition:cell.disposition,
    selectedPolicyGroupCount:cell.selectedPolicyGroupCount,policyGroups:cell.policyGroups,
    trainingPolicyDispositions:clone(upstream?.policyDispositions||[])};});
  const core={schema:PLAN_SCHEMA,status:'frozen_pre_read',protocolVersion:ROOT_GENERATOR_VERSION,
    splitAllocation:{training:20,modelSelection:12,calibration:12,finalTest:12},
    trainingReceiptSha256:training.receiptSha256,trainingLockSha256:lock.lockSha256,trainingLockIdentitySha256:lock.identitySha256,
    trainingSourceCommit:frozen.trainingSourceCommit,trainingSourceSha256:clone(training.runnerSourceSha256||{}),
    selectionPlanSha256:frozen.planSha256,selectionReceiptSha256:selectionReceipt.receiptSha256,
    selectionRunnerCommit:selectionReceipt.selectionRunnerCommit,calibrationRunnerCommit:process.env.VEYRA_CALIBRATION_WORKFLOW_SHA||process.env.GITHUB_SHA||null,
    candidateManifestSha256:selection.shortlist.candidateManifestSha256,providerIdentity,rootGeneratorVersion:ROOT_GENERATOR_VERSION,
    rootGeneratorConfigSha256:Stack.RootSource.getRootGeneratorConfigSha256(ROOT_GENERATOR_VERSION),
    seedManifestSha256:Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION),trainingRootInventoryCount:20,
    minimumIndependentTrainingClustersPerPolicy:12,calibrationSeedCount:calibrationSeeds.length,
    calibrationSeedIds:calibrationSeeds.map(row=>row.seedId),generatedCalibrationSourceRootCount:0,
    generatedCalibrationPopulationRootCount:0,finalTestSeedCount:12,finalTestRootGenerationCount:0,finalTestRootReadCount:0,
    selectedPolicyGroupCount:selection.records.length,selectedPolicyGroupsSha256:Stack.Learning.digest(selection.records.map(r=>r.plan)),
    trainingPolicyCoverage,evaluatorIdentity,evaluatorIdentitySha256:evaluatorIdentity.identitySha256,
    metrics:{outcome:'binary_policy_side_win_probability',predictionRows:'independent_source_root_cluster_cross_fitted_out_of_fold',
      baseline:'constant_prevalence_estimated_only_from_combined_oof_rows',
      baselineComparisons:['brier_skill_score_vs_constant_prevalence','log_loss_skill_score_vs_constant_prevalence'],
      scores:['brier','log_loss','fixed_bin_ece','adaptive_equal_mass_ece','calibration_intercept','calibration_slope','roc_auc','precision_recall_average_precision'],
      reliability:{fixedBinCount:10,adaptiveTargetBinCount:10,adaptiveTieHandling:'identical_probability_values_are_never_split'},
      denominators:['all_decisive_oof_rows','positive_policy_side_wins','negative_opponent_side_wins','training_clusters','calibration_clusters','combined_clusters','fold_fit_rows','fold_held_out_rows'],
      draws:'retained_in_match_totals_excluded_only_from_binary_metrics',scope:'development_diagnostic_not_confirmation'},
    uncertainty:{method:'deterministic_independent_source_root_cluster_percentile_bootstrap_v1',confidenceLevel:0.95,
      requestedReplicates:500,minimumValidReplicates:400,resamplingUnit:'independent_source_root_cluster',
      intervals:CALIBRATION_UNCERTAINTY_INTERVALS.slice()},
    crossFit:CROSSFIT_FOLD_PROTOCOL,thresholds:{minimumValidTrainingClustersPerPolicy:12,exactCalibrationRootClustersPerSelectedPolicy:12,
      minimumCombinedIndependentClusters:24,minimumCompleteRollouts:20,minimumDecisiveRollouts:20,minimumDecisiveClusters:5,
      requireBothOutcomes:true,minimumOofRowsPerFold:2,minimumOofRowsPerClassPerFold:1,minimumOofDecisiveClustersPerFold:2,
      qualityThresholds:null,interpretation:'sample_and_fold_floors_only_not_model_qualification'},
    subgroups:{unit:'population_id_by_match_mode_by_policy_identity',populationIds:POPULATIONS.slice(),matchModes:MODES.slice(),
      preserveAllSixCells:true,preserveEveryPolicyDisposition:true,aggregateMayNotHideUnsupportedOrUnderSampledCells:true},
    exclusions:['Selection is frozen before calibration; calibration rows never reselect model hyperparameters.',
      'Cross-fit unit is independent source-root cluster; seat swaps and projections do not increase sample size.',
      'No root, rollout, outcome or policy row is duplicated, imputed or relabelled.',
      'Cells and policies without selected models remain NOT_RUN with source blocker dispositions preserved.',
      'R509 coverage remains NOT_ESTABLISHED where no accepted receipt exists.',
      'Source-authenticated exclusive action chronology remains NOT_ESTABLISHED; synthetic rows do not establish it.',
      'Final-test seed identities are counted in the manifest only; no final-test root is generated or read.'],
    cells,modelSelectionPartitionConsumedUpstream:true,calibrationPartitionAccessed:false,finalTestPartitionAccessed:false,
    qualificationEligible:false,actionSelectionQualified:false,actionSubmissionEnabled:false,
    candidateCoverageDisposition:training.candidateCoverage?.disposition||'NOT_ESTABLISHED_KNOWN_SUBSET_DIAGNOSTIC_ONLY',
    authenticActionChronologyDisposition:'NOT_ESTABLISHED_SOURCE_AUTHENTICATED_EXCLUSIVE_CURSOR_MISSING'};
  const frozenPlan = Object.freeze({...core,planSha256:Stack.Learning.digest(core)});
  R557_V4_CALIBRATION_AUTHORIZATION_BY_PLAN.set(frozenPlan, {
    calibrationAuthorization
  });
  return frozenPlan;
}

function validateCalibrationPlan(
  plan,training,lock,selectionPlan,selectionReceipt,Stack=loadModules(),
  trainingReceiptPath=null,selectionReceiptPath=null
) {
  if(!isRecord(plan)||plan.schema!==PLAN_SCHEMA||plan.status!=='frozen_pre_read'||plan.protocolVersion!==ROOT_GENERATOR_VERSION
    ||plan.evaluatorIdentitySha256!==plan.evaluatorIdentity?.identitySha256)fail('invalid R557.4 frozen plan','R495_V4_PLAN_INVALID');
  const expected=buildCalibrationPlan(
    training,lock,selectionPlan,selectionReceipt,Stack,trainingReceiptPath,selectionReceiptPath
  );
  if(plan.planSha256!==expected.planSha256||!same(plan,expected,Stack))fail('frozen plan differs from upstream/evaluator/fold/metric identities','R495_V4_PLAN_BINDING_MISMATCH');
  return expected;
}

function verifyCalibrationPlanIntegrity(plan, Stack = loadModules()) {
  // Object.freeze(plan) is shallow. Reproduce the canonical digest whenever
  // the source-issued plan capability is consumed.
  verifyArtifactDigest(plan, 'planSha256', 'frozen calibration plan', Stack);
  return true;
}

function requireCalibrationPlanCapability(plan, operation, Stack = loadModules()) {
  const capability = isRecord(plan)
    ? R557_V4_CALIBRATION_AUTHORIZATION_BY_PLAN.get(plan)
    : null;
  if (!capability || !capability.calibrationAuthorization) {
    fail(operation + ' requires the exact source-authorized frozen calibration plan',
      'R495_V4_PLAN_CAPABILITY_REQUIRED');
  }
  verifyCalibrationPlanIntegrity(plan, Stack);
  return capability;
}

function reserveCalibrationAttempt(plan, markerPath, Stack = loadModules()) {
  requireCalibrationPlanCapability(plan, 'calibration attempt reservation', Stack);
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
  writeJsonExclusive(markerPath, marker, 'R495_V4_ATTEMPT_ALREADY_EXISTS');
  return marker;
}
function validateAttemptMarker(marker, plan, Stack = loadModules()) {
  requireCalibrationPlanCapability(plan, 'calibration attempt validation', Stack);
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
      'R495_V4_ATTEMPT_BINDING_MISMATCH');
  }
  verifyArtifactDigest(marker, 'attemptSha256', 'calibration attempt marker', Stack);
  return true;
}
function makeCalibrationRootBundle(seedInventory,activeCells,training,selectionReceipt,Stack) {
  const upstream=validateUpstreamRootClusterPartitions(training,selectionReceipt,Stack);
  const seeds=seedInventory?.seeds;
  if(!seedInventory||!Array.isArray(seeds)||seeds.length!==12||seeds.some(row=>row.splitPartition!=='calibration'))
    fail('only the source-issued twelve-seed calibration inventory may be generated','R495_V4_CALIBRATION_PARTITION_INVALID');
  const sourceRoots=seeds.map(row=>Stack.RootSource.generateSourceRoot(row.seedId,{
    rootGeneratorVersion:ROOT_GENERATOR_VERSION,seedInventory
  }));
  if(sourceRoots.length!==12||sourceRoots.some(row=>row.seedEntry.splitPartition!=='calibration'))
    fail('source roots crossed calibration split','R495_V4_CALIBRATION_PARTITION_INVALID');
  const byCluster=new Map(sourceRoots.map(root=>[root.clusterId,root]));
  if(byCluster.size!==12)fail('calibration source-root clusters are not unique','R495_V4_CALIBRATION_ROOT_DUPLICATE');
  const scenariosByCell=new Map(),cells=[];
  const sourceRootRegistry=sourceRoots.map(root=>({sourceRootIdentitySha256:root.sourceRootIdentitySha256,clusterId:root.clusterId,
    sourceRootReceiptSha256:root.sourceRootReceipt.sha256})).sort((a,b)=>a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  for(const cell of activeCells){const scenarios=sourceRoots.map(root=>Stack.RootSource.generatePopulationRoot({seedId:root.seedEntry.seedId,
      populationContract:cell.populationContract,rootGeneratorVersion:ROOT_GENERATOR_VERSION,seedInventory}));
    if(scenarios.length!==12||scenarios.some(row=>{const root=byCluster.get(row.initialStateCluster);return !root
      ||row.splitPartition!=='calibration'||row.populationId!==cell.populationId||row.matchMode!==cell.matchMode
      ||row.populationContractSha256!==cell.populationContract.sha256||row.sourceRootIdentitySha256!==root.sourceRootIdentitySha256
      ||row.sourceRootReceiptSha256!==root.sourceRootReceipt.sha256||!same(row.sourceRootReceipt,root.sourceRootReceipt,Stack)
      ||row.initialStateCluster!==root.clusterId;}))
      fail('population root does not reproduce calibration source-root receipt/cell contract','R495_V4_CALIBRATION_POPULATION_ROOT_INVALID');
    scenariosByCell.set(cell.key,scenarios);
    cells.push({cellKey:cell.key,populationId:cell.populationId,matchMode:cell.matchMode,
      populationContractSha256:cell.populationContract.sha256,roots:scenarios.map(row=>({clusterId:row.initialStateCluster,
        sourceRootIdentitySha256:row.sourceRootIdentitySha256,initialStateSha256:row.initialStateSha256,
        sourceRootReceiptSha256:row.sourceRootReceiptSha256,populationRootReceiptSha256:row.populationRootReceiptSha256,
        sourceRootReceipt:row.sourceRootReceipt,populationRootReceipt:row.populationRootReceipt})).sort((a,b)=>a.clusterId.localeCompare(b.clusterId))});}
  const calibrationClusters=sourceRoots.map(root=>root.clusterId).sort();
  const sets=[upstream.trainingClusters,upstream.selectionClusters,calibrationClusters].map(rows=>new Set(rows));
  if(sets[0].size!==20||sets[1].size!==12||sets[2].size!==12||[0,1,2].some(i=>[0,1,2].some(j=>j>i&&[...sets[i]].some(x=>sets[j].has(x)))))
    fail('training, selection and calibration clusters must be complete and pairwise disjoint','R495_V4_ROOT_PARTITION_OVERLAP');
  const splitCore={trainingClusters:upstream.trainingClusters,modelSelectionClusters:upstream.selectionClusters,calibrationClusters,finalTestClusters:[]};
  const splitManifest={...splitCore,sha256:Stack.Learning.digest(splitCore)};
  const populationRootReceiptRegistry=cells.flatMap(cell=>cell.roots.map(row=>({cellKey:cell.cellKey,clusterId:row.clusterId,
    sourceRootIdentitySha256:row.sourceRootIdentitySha256,populationRootReceiptSha256:row.populationRootReceiptSha256,
    initialStateSha256:row.initialStateSha256}))).sort((a,b)=>(a.cellKey+'::'+a.clusterId).localeCompare(b.cellKey+'::'+b.clusterId));
  const core={schema:'veyra.plan07.stage_d.calibration_root_manifest.r495_v4.v1',rootGeneratorVersion:ROOT_GENERATOR_VERSION,
    rootGeneratorConfigSha256:Stack.RootSource.getRootGeneratorConfigSha256(ROOT_GENERATOR_VERSION),
    seedManifestSha256:Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION),sourceRootCount:12,
    populationRootCount:cells.length*12,generatedPartitions:['calibration'],trainingRootManifestSha256:training.source.rootClusterManifest.sha256,
    selectionRootManifestSha256:selectionReceipt.rootClusterManifest.sha256,sourceRootRegistry,
    sourceRootRegistrySha256:Stack.Learning.digest(sourceRootRegistry),populationRootReceiptRegistry,
    populationRootReceiptRegistrySha256:Stack.Learning.digest(populationRootReceiptRegistry),splitManifest,
    cells:cells.sort((a,b)=>a.cellKey.localeCompare(b.cellKey)),finalTest:{expectedSeedCount:12,generatedSourceRootCount:0,
      generatedPopulationRootCount:0,accessed:false}};
  const manifest={...core,rootClusterManifestSha256:Stack.Learning.digest(core)};
  for(const [key,rows] of scenariosByCell.entries())scenariosByCell.set(key,rows.map(row=>Object.freeze({...row,rootClusterManifestSha256:manifest.rootClusterManifestSha256})));
  return {sourceRoots,scenariosByCell,rootClusterManifest:manifest};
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
      if (!lockCell) fail('R557 preregistration omits an active population/mode cell', 'R495_V4_CELL_BINDING_MISMATCH');
      const policies = makeCellPolicies(Stack, populationId, matchMode);
      const populationContract = makePopulationContract(Stack, populationId, matchMode, policies);
      if (populationContract.sha256 !== lockCell.populationContractSha256
          || !same(populationContract.contract, lockCell.populationContract, Stack)) {
        fail('current Stage D policy factory no longer reproduces the frozen R419 cell contract: ' + key,
          'R495_V4_POLICY_CONTRACT_CHANGED');
      }
      activeCells.push({ key, populationId, matchMode, policies, populationContract, selectedGroups });
    }
  }
  return activeCells;
}
function validatePolicyRollouts(rows,expected,roots,cell,providerIdentity,Stack,partition) {
  if(!Array.isArray(rows))fail('rollout rows must be array','R495_V4_ROLLOUTS_INVALID');
  const clusters=new Set(),hashes=new Map();
  for(const row of rows){Stack.Learning.validateRollout(row);const root=roots.get(row.initialStateCluster);
    if(!root||root.splitPartition!==partition||row.cluster!==row.initialStateCluster||row.policyId!==expected.id
      ||row.policyVersion!==expected.version||row.policyConfigSha256!==expected.configSha256
      ||row.populationId!==cell.populationId||row.matchMode!==cell.matchMode
      ||row.populationContractSha256!==cell.populationContract.sha256||row.initialStateSha256!==root.initialStateSha256
      ||row.sourceRootIdentitySha256!==root.sourceRootIdentitySha256||row.sourceRootReceiptSha256!==root.sourceRootReceiptSha256
      ||row.populationRootReceiptSha256!==root.populationRootReceiptSha256||!same(row.sourceRootReceipt,root.sourceRootReceipt,Stack)
      ||!same(row.populationRootReceipt,root.populationRootReceipt,Stack)||Stack.Learning.digest(row.initialStateSnapshot)!==row.initialStateSha256
      ||row.rolloutFeatureProviderIdentitySha256!==Stack.Learning.digest(providerIdentity)||!same(row.rolloutFeatureProviderIdentity,providerIdentity,Stack))
      fail('rollout escaped exact policy/provider/cell/root receipt lineage','R495_V4_ROLLOUT_PROVENANCE_MISMATCH');
    for(const key of ['rootGeneratorId','rootGeneratorVersion','rootGeneratorConfigSha256','seedManifestSha256','simulatorVersion','rootClusterManifestSha256'])
      if(root[key]!=null&&row[key]!==root[key])fail('rollout root source identity differs at '+key,'R495_V4_ROOT_SOURCE_IDENTITY_MISMATCH');
    const prior=hashes.get(row.initialStateSha256);if(prior&&prior!==row.initialStateCluster)fail('one root hash aliases clusters','R495_V4_ROOT_CLUSTER_ALIAS');
    hashes.set(row.initialStateSha256,row.initialStateCluster);clusters.add(row.initialStateCluster);}
  return {rootClusterCount:clusters.size,rootClusters:[...clusters].sort(),counts:countOutcomes(rows)};
}

function validateTrainingRows(rows,training,lock,cell,expected,providerIdentity,policyKey,Stack,rootInventory=null) {
  const inventory=rootInventory||Stack.Selector.validateTrainingRootManifest(training,lock,Stack);
  const trainingCell=training.cells.find(row=>row.populationId===cell.populationId&&row.matchMode===cell.matchMode);
  const manifestCell=training.source.rootClusterManifest.cells.find(row=>row.populationId===cell.populationId&&row.matchMode===cell.matchMode);
  const lockCell=lock.cells.find(row=>row.populationContract.populationId===cell.populationId&&row.populationContract.matchMode===cell.matchMode);
  if(!trainingCell||!manifestCell||!lockCell||!Array.isArray(rows))fail('selected WPR policy lacks exact training cell/root manifest','R495_V4_TRAINING_CELL_MISSING');
  const entry=trainingCell.wpr?.[policyKey];
  if(!entry||!Array.isArray(entry.rollouts)||Stack.Learning.digest(rows)!==Stack.Learning.digest(entry.rollouts))
    fail('selected WPR rows differ from immutable training receipt','R495_V4_TRAINING_ROWS_DIGEST_MISMATCH');
  const checked={...lockCell,_featureNames:lock.providers.rolloutFeatures.featureNames,_wprFit:lock.budgets.wprFit};
  Stack.Selector.validateTrainingModelRows(trainingCell,policyKey,entry,checked,manifestCell,Stack,providerIdentity,inventory);
  const clusters=[...new Set(rows.map(row=>row.initialStateCluster))].sort();
  if(clusters.length<12||clusters.length>20)fail('each selected policy needs 12-20 valid source-root training clusters','R495_V4_TRAINING_CLUSTER_FLOOR_NOT_MET');
  if(rows.some(row=>row.policyId!==expected.id||row.policyVersion!==expected.version||row.policyConfigSha256!==expected.configSha256
    ||row.rolloutFeatureProviderIdentitySha256!==Stack.Learning.digest(providerIdentity)))
    fail('training policy/provider identity differs from selected candidate','R495_V4_TRAINING_POLICY_IDENTITY_MISMATCH');
  const floors=meetsWprFitFloors(rows);if(!floors.completeRollouts||!floors.decisiveRollouts||!floors.bothOutcomes)
    fail('selected training rows do not meet WPR fit sample/class floors','R495_V4_TRAINING_WPR_FIT_FLOOR_NOT_MET');
  return {rootClusterCount:clusters.length,rootClusters:clusters,rootHashes:[...new Set(rows.map(row=>row.initialStateSha256.toLowerCase()))].sort(),counts:countOutcomes(rows)};
}

function validateTrainingModelClusterCoverage(record,training,Stack=loadModules()) {
  const declared=training?.source?.rootClusterManifest?.splitManifest?.trainingClusters;
  const fitted=record?.model?.trainingInitialStateClusters||record?.selectedModel?.trainingInitialStateClusters||record?.plan?.trainingRootClusters;
  if(!Array.isArray(declared)||declared.length!==20||new Set(declared).size!==20||!Array.isArray(fitted)
    ||fitted.length<12||fitted.length>20||new Set(fitted).size!==fitted.length||fitted.some(cluster=>!declared.includes(cluster)))
    fail('selected model must identify 12-20 unique roots from the exact twenty-root training manifest','R495_V4_TRAINING_MODEL_CLUSTER_INVALID');
  const sorted=fitted.slice().sort();for(const model of [record.model,record.selectedModel].filter(Boolean))
    if(!Array.isArray(model.trainingInitialStateClusters)||!same(model.trainingInitialStateClusters.slice().sort(),sorted,Stack))
      fail('selected model metadata differs from candidate training clusters','R495_V4_TRAINING_MODEL_CLUSTER_MISMATCH');
  return sorted;
}

function validateSelectedTrainingCoverage(selection,training,lock,selectionReceipt,providerIdentity,Stack=loadModules(),rootInventory=null) {
  if(!selection||!Array.isArray(selection.records)||!selection.records.length)fail('no selected WPR training groups','R495_V4_NO_SELECTED_DEVELOPMENT_MODELS');
  const inventory=rootInventory||Stack.Selector.validateTrainingRootManifest(training,lock,Stack);
  const cells=buildCalibrationCells(training,lock,selectionReceipt,selection,Stack),byKey=new Map(cells.map(cell=>[cell.key,cell]));
  const groups=selection.records.map(record=>{const plan=record.plan,active=byKey.get(plan.cellKey);
    if(!active)fail('selected group has no registered population/mode cell','R495_V4_CELL_BINDING_MISMATCH');
    const report=validateTrainingRows(record.trainingRollouts,training,lock,{populationId:plan.populationId,matchMode:plan.matchMode,
      populationContract:active.populationContract},plan.policyIdentity,providerIdentity,plan.policyKey,Stack,inventory);
    const modelClusters=validateTrainingModelClusterCoverage(record,training,Stack);
    if(!same(report.rootClusters,modelClusters,Stack))fail('actual training rows do not reproduce model root identities','R495_V4_TRAINING_MODEL_CLUSTER_MISMATCH');
    if(record.selectedModel?.trainingRowsSha256!==Stack.Learning.digest(record.trainingRollouts))
      fail('selected candidate model is not bound to exact training rows','R495_V4_TRAINING_MODEL_ROWS_MISMATCH');
    return {cellKey:plan.cellKey,populationId:plan.populationId,matchMode:plan.matchMode,policyKey:plan.policyKey,
      policyIdentity:clone(plan.policyIdentity),selectedCandidateId:plan.selectedCandidateId,
      selectedTrainingModelSha256:plan.selectedTrainingModelSha256,trainingRolloutCount:record.trainingRollouts.length,
      trainingRowsSha256:Stack.Learning.digest(record.trainingRollouts),trainingRootClusterCount:report.rootClusterCount,
      trainingRootClusters:report.rootClusters,trainingRootHashes:report.rootHashes,trainingCounts:report.counts,
      modelTrainingRootClusters:modelClusters,disposition:'PREFLIGHT_VALID'};
  }).sort((a,b)=>(a.cellKey+'::'+a.policyKey).localeCompare(b.cellKey+'::'+b.policyKey));
  const core={schema:'veyra.r495_v4.selected_training_coverage.v1',trainingRootInventoryCount:20,
    minimumIndependentRootClustersPerPolicy:12,selectedPolicyGroupCount:groups.length,groups};
  return Object.freeze({...core,coverageSha256:Stack.Learning.digest(core)});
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
    if (!Array.isArray(knots) || !knots.length) fail('isotonic calibration knots are missing', 'R495_V4_CALIBRATION_ARTIFACT_INVALID');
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
    fail('unsupported cross-fitted calibration artifact kind', 'R495_V4_CALIBRATION_ARTIFACT_INVALID');
  }
  return logisticSigmoid(calibration.coefficients.intercept + calibration.coefficients.slope * x);
}
function validateFoldAssignments(calibration,rollouts,Stack) {
  const assignments=calibration?.modelBinding?.foldAssignments,published=calibration?.foldAssignments;
  const clusters=[...new Set(rollouts.map(row=>row.initialStateCluster))].sort();
  const foldCount=Math.min(5,Math.floor(clusters.length/5));
  if(clusters.length<24||foldCount<2||!Array.isArray(assignments)||!Array.isArray(published)
    ||assignments.length!==clusters.length||published.length!==clusters.length||calibration.foldCount!==foldCount
    ||calibration.modelBinding.foldCount!==foldCount)
    fail('R557.4 dynamic cross-fit requires 24-32 independent roots and deterministic fold count','R495_V4_FOLD_MATRIX_INVALID');
  const ordered=clusters.map(cluster=>({cluster,key:Stack.Learning.digest({schema:'R369_WPR_CAL_FOLD',cluster})})).sort((a,b)=>a.key.localeCompare(b.key));
  const foldByCluster=new Map(ordered.map((row,index)=>[row.cluster,index%foldCount]));
  const expected=clusters.map(cluster=>({cluster,foldIndex:foldByCluster.get(cluster)}));
  if(!same(assignments,expected,Stack)||!same(published,expected,Stack))
    fail('fold assignment does not reproduce the exact deterministic source-cluster partition','R495_V4_FOLD_ASSIGNMENT_INVALID');
  const counts=Array.from({length:foldCount},()=>0);for(const row of expected)counts[row.foldIndex]++;
  const min=Math.floor(clusters.length/foldCount),max=Math.ceil(clusters.length/foldCount);
  if(counts.some(n=>n<5||n<min||n>max))fail('folds must be balanced with at least five independent clusters','R495_V4_FOLD_ASSIGNMENT_INVALID');
  return expected;
}

function summarizeBinaryPredictionRows(rows) {
  const count=rows.length;if(!count)return {count:0,positives:0,negatives:0,prevalence:null,brier:null,brierBaseline:null,
    brierSkillScore:null,logLoss:null,logLossBaseline:null,logLossSkillScore:null,ece:null,adaptiveEce:null,rocAuc:null,
    precisionRecallAuc:null,calibrationIntercept:null,calibrationSlope:null,reliabilityBins:[],adaptiveReliabilityBins:[]};
  for(const row of rows)if(![0,1].includes(row.y)||!Number.isFinite(row.p)||row.p<=0||row.p>=1||typeof row.cluster!=='string'||!row.cluster)
    fail('binary metric rows require binary labels, probabilities in (0,1), and source-root clusters','R495_V4_METRIC_INPUT_INVALID');
  const positives=rows.reduce((sum,row)=>sum+row.y,0),negatives=count-positives,prevalence=positives/count;
  const brier=rows.reduce((sum,row)=>sum+(row.y-row.p)**2,0)/count;
  const logLoss=rows.reduce((sum,row)=>{const p=Math.max(1e-15,Math.min(1-1e-15,row.p));return sum-(row.y*Math.log(p)+(1-row.y)*Math.log(1-p));},0)/count;
  const brierBaseline=prevalence*(1-prevalence);
  // Binary entropy is defined at the boundaries by continuity: a constant
  // prevalence forecast of 0 or 1 has exactly zero log loss on a one-class
  // resample. The corresponding skill score remains undefined because its
  // reference denominator is zero.
  const negativePrevalenceLog=prevalence===0?0:prevalence*Math.log(prevalence);
  const negativeComplementLog=prevalence===1?0:(1-prevalence)*Math.log(1-prevalence);
  const logLossBaseline=prevalence===0||prevalence===1?0:-(negativePrevalenceLog+negativeComplementLog);
  const fixed=Array.from({length:10},(_,bin)=>({bin,lower:bin/10,upper:(bin+1)/10,count:0,sum:0,pos:0}));
  for(const row of rows){const bin=Math.min(9,Math.floor(row.p*10));fixed[bin].count++;fixed[bin].sum+=row.p;fixed[bin].pos+=row.y;}
  let ece=0;const reliabilityBins=fixed.map(bin=>{if(!bin.count)return {bin:bin.bin,lower:bin.lower,upper:bin.upper,count:0,meanProbability:null,observedRate:null};
    const meanProbability=bin.sum/bin.count,observedRate=bin.pos/bin.count;ece+=bin.count/count*Math.abs(meanProbability-observedRate);
    return {bin:bin.bin,lower:bin.lower,upper:bin.upper,count:bin.count,meanProbability,observedRate};});
  const sorted=rows.slice().sort((a,b)=>a.p-b.p||a.y-b.y),groups=[];
  for(let start=0;start<count;){let end=Math.min(count,start+Math.ceil(count/10)),boundary=sorted[end-1].p;
    while(end<count&&sorted[end].p===boundary)end++;groups.push(sorted.slice(start,end));start=end;}
  let adaptiveEce=0;const adaptiveReliabilityBins=groups.map((group,bin)=>{const meanProbability=group.reduce((s,r)=>s+r.p,0)/group.length,
    observedRate=group.reduce((s,r)=>s+r.y,0)/group.length;adaptiveEce+=group.length/count*Math.abs(meanProbability-observedRate);
    return {bin,count:group.length,lowerProbability:group[0].p,upperProbability:group[group.length-1].p,meanProbability,observedRate};});
  let rocAuc=null,precisionRecallAuc=null;
  if(positives&&negatives){let rank=1,positiveRankSum=0;for(let start=0;start<count;){let end=start+1;
      while(end<count&&sorted[end].p===sorted[start].p)end++;const average=(rank+rank+(end-start)-1)/2;
      for(let i=start;i<end;i++)if(sorted[i].y===1)positiveRankSum+=average;rank+=end-start;start=end;}
    rocAuc=(positiveRankSum-positives*(positives+1)/2)/(positives*negatives);
    const descending=rows.slice().sort((a,b)=>b.p-a.p||b.y-a.y);let tp=0,fp=0,priorRecall=0;precisionRecallAuc=0;
    for(let start=0;start<count;){let end=start+1;while(end<count&&descending[end].p===descending[start].p)end++;
      for(let i=start;i<end;i++){if(descending[i].y===1)tp++;else fp++;}const recall=tp/positives,precision=tp/(tp+fp);
      precisionRecallAuc+=(recall-priorRecall)*precision;priorRecall=recall;start=end;}}
  const regression=fitLogitCalibrationRegression(rows);
  return {count,positives,negatives,prevalence,brier,brierBaseline,brierSkillScore:brierBaseline>0?1-brier/brierBaseline:null,
    logLoss,logLossBaseline,logLossSkillScore:logLossBaseline>0?1-logLoss/logLossBaseline:null,ece,adaptiveEce,rocAuc,
    precisionRecallAuc,calibrationIntercept:regression.intercept,calibrationSlope:regression.slope,
    calibrationRegressionConverged:regression.converged,reliabilityBins,adaptiveReliabilityBins};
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
  if (!converged || !Number.isFinite(intercept) || !Number.isFinite(slope)) {
    return { intercept: null, slope: null, converged: false };
  }
  return { intercept, slope, converged: true };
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
      method: 'deterministic_independent_source_root_cluster_percentile_bootstrap_v1',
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
  // Recompute skill scores against each resample's own prevalence baseline.
  // This keeps the uncertainty interval paired with the natural-prevalence forecast.
  const metrics = {
    prevalence: [], brier: [], brierBaseline: [], brierSkillScore: [],
    logLoss: [], logLossBaseline: [], logLossSkillScore: [],
    ece: [], adaptiveEce: [], rocAuc: [], precisionRecallAuc: [],
    calibrationIntercept: [], calibrationSlope: []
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
        || !Number.isFinite(summary.ece) || !Number.isFinite(summary.adaptiveEce)) continue;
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
    method: 'deterministic_independent_source_root_cluster_percentile_bootstrap_v1',
    status: validReplicates < minimumValid ? 'insufficient_valid_replicates'
      : clusters.length < 10 ? 'low_cluster_count' : 'available',
    confidenceLevel: 0.95,
    independentRootClusterCount: clusters.length,
    requestedReplicates,
    validReplicates,
    intervals
  };
}
function summarizeOofPredictions(rows,calibration,Stack) {
  const rawRows=rows.map(row=>({cluster:row.cluster,y:row.y,p:logisticSigmoid(row.x)}));
  const calibratedRows=rows.map((row,i)=>({cluster:row.cluster,y:row.y,p:applyCalibration(rawRows[i].p,calibration)}));
  const raw=summarizeBinaryPredictionRows(rawRows),calibrated=summarizeBinaryPredictionRows(calibratedRows);
  return {metricScope:'crossfit_oof_fit_rows_descriptive_only_not_independent_holdout_evaluation',
    outcomeCounts:{total:rows.length,decisive:rows.length,policySideWins:rows.filter(r=>r.y===1).length,
      opponentSideWins:rows.filter(r=>r.y===0).length,decisiveRootClusters:new Set(rows.map(r=>r.cluster)).size,drawRowsExcluded:true},
    raw:{...raw,clusterBootstrap:clusterBootstrapIntervals(rawRows)},
    calibrated:{...calibrated,clusterBootstrap:clusterBootstrapIntervals(calibratedRows)},
    calibrationSkill:{brierSkillScore:calibrated.brierSkillScore,logLossSkillScore:calibrated.logLossSkillScore,
      interpretation:'descriptive_vs_constant_oof_prevalence_not_independent_confirmation'}};
}

function buildOutOfFoldDiagnostics(model,calibration,rollouts,Stack) {
  const assignments=validateFoldAssignments(calibration,rollouts,Stack),foldCount=calibration.foldCount;
  const reports=[],outOfFold=[];
  for(let foldIndex=0;foldIndex<foldCount;foldIndex++){
    const held=new Set(assignments.filter(row=>row.foldIndex===foldIndex).map(row=>row.cluster));
    const fitRows=rollouts.filter(row=>!held.has(row.initialStateCluster)),heldRows=rollouts.filter(row=>held.has(row.initialStateCluster));
    const floors=meetsWprFitFloors(fitRows);
    if(!floors.completeRollouts||!floors.decisiveRollouts||!floors.independentClusters||!floors.decisiveClusters||!floors.bothOutcomes)
      fail('fold '+foldIndex+' training rows miss the maintained WPR fit floors','R495_V4_FOLD_FIT_FLOOR_NOT_MET');
    const decisive=heldRows.filter(row=>row.outcome!=='draw'),positive=decisive.filter(row=>row.outcome==='ally').length,
      negative=decisive.filter(row=>row.outcome==='enemy').length,decisiveClusters=new Set(decisive.map(row=>row.initialStateCluster));
    if(decisive.length<2||positive<1||negative<1||decisiveClusters.size<2)
      fail('fold '+foldIndex+' held-out rows miss frozen per-fold OOF row/class/root floors','R495_V4_FOLD_OOF_FLOOR_NOT_MET');
    const foldModel=Stack.Learning.trainWpr({...model.trainerOptions,rollouts:fitRows,featureNames:model.featureNames,
      policyId:model.policyId,policyVersion:model.policyVersion,policyConfigSha256:model.policyConfigSha256});
    const foldRows=[];for(const row of heldRows){if(row.outcome==='draw')continue;
      const oof={cluster:row.initialStateCluster,x:probabilityLogit(Stack.Learning.predictWpr(foldModel,row.features)),y:row.outcome==='ally'?1:0};
      outOfFold.push(oof);foldRows.push(oof);}
    reports.push({foldIndex,fitRootCount:new Set(fitRows.map(row=>row.initialStateCluster)).size,fitRolloutCount:fitRows.length,
      fitDecisiveRolloutCount:floors.counts.decisiveRollouts,fitFloors:floors,heldOutRootCount:held.size,
      heldOutClusters:[...held].sort(),heldOutRolloutCount:heldRows.length,heldOutDecisiveRolloutCount:decisive.length,
      heldOutPolicySideWins:positive,heldOutOpponentSideWins:negative,heldOutDecisiveClusterCount:decisiveClusters.size,
      heldOutOofRowCount:foldRows.length,heldOutStatus:'per_fold_oof_floors_met'});
  }
  if(Stack.Learning.digest(outOfFold)!==calibration.outOfFoldSha256||outOfFold.length!==calibration.outOfFoldCount)
    fail('recomputed OOF predictions differ from frozen calibration digest/count','R495_V4_OOF_DIGEST_MISMATCH');
  const counts={total:outOfFold.length,positive:outOfFold.filter(row=>row.y===1).length,
    negative:outOfFold.filter(row=>row.y===0).length,decisiveRootClusters:new Set(outOfFold.map(row=>row.cluster)).size};
  if(counts.total<20||counts.positive<1||counts.negative<1||counts.decisiveRootClusters<5)
    fail('combined OOF rows miss frozen row/class/root floors','R495_V4_OOF_FLOOR_NOT_MET');
  return {foldReports:reports,foldProtocol:CROSSFIT_FOLD_PROTOCOL,foldCount,outOfFoldSha256:calibration.outOfFoldSha256,
    outOfFoldCount:calibration.outOfFoldCount,outcomeCounts:counts,metrics:summarizeOofPredictions(outOfFold,calibration,Stack)};
}

function calibratePolicyGroup(record,_selectedReceipt,trainingRows,calibrationRows,cell,providerIdentity,Stack) {
  const expected=record.plan.policyIdentity;
  const trainingReport=validateTrainingRows(trainingRows,cell.training,cell.lock,{populationId:cell.populationId,
    matchMode:cell.matchMode,populationContract:cell.populationContract},expected,providerIdentity,record.plan.policyKey,Stack,cell.rootInventory);
  const calibrationReport=validatePolicyRollouts(calibrationRows,expected,cell.rootsByCluster,{populationId:cell.populationId,
    matchMode:cell.matchMode,populationContract:cell.populationContract},providerIdentity,Stack,'calibration');
  const combined=trainingRows.concat(calibrationRows),floors=summarizeCalibrationFloors(trainingRows,calibrationRows,combined,Stack);
  if(!floors.clusterCounts.trainingCalibrationDisjoint||!floors.clusterCounts.trainingCalibrationRootHashesDisjoint
    ||floors.clusterCounts.training<12||floors.clusterCounts.training>20||floors.clusterCounts.calibration!==12
    ||floors.clusterCounts.combined!==floors.clusterCounts.training+12)
    fail('v4 calibration requires 12-20 valid training clusters plus exactly 12 disjoint calibration roots','R495_V4_ROOT_PARTITION_OVERLAP');
  if(!floors.combined.completeRollouts||!floors.combined.decisiveRollouts||!floors.combined.independentClusters
    ||!floors.combined.decisiveClusters||!floors.combined.bothOutcomes)
    return {disposition:'NOT_QUALIFIED_COMBINED_WPR_FLOOR_NOT_MET',blocker:['COMBINED_TRAINING_CALIBRATION_WPR_FLOOR_NOT_MET'],
      floors,trainingRootCount:trainingReport.rootClusterCount,calibrationRootCount:calibrationReport.rootClusterCount,
      calibrationRolloutSha256:Stack.Learning.digest(calibrationRows)};
  const clusters=[...new Set(combined.map(row=>row.initialStateCluster))].sort(),foldCount=Math.min(5,Math.floor(clusters.length/5));
  if(clusters.length<24||foldCount<2)fail('combined fit has insufficient independent clusters','R495_V4_FOLD_MATRIX_INVALID');
  const model=Stack.Learning.trainWpr({...record.plan.trainerOptions,rollouts:combined,featureNames:record.selectedModel.featureNames,
    policyId:expected.id,policyVersion:expected.version,policyConfigSha256:expected.configSha256});
  Stack.Learning.validateWprModel(model);
  const hashes=[...new Set(combined.map(row=>row.initialStateSha256.toLowerCase()))].sort();
  const identities=[...new Map(combined.map(row=>[row.initialStateCluster,{initialStateSha256:row.initialStateSha256.toLowerCase(),
    cluster:row.initialStateCluster}])).values()].sort((a,b)=>a.initialStateSha256.localeCompare(b.initialStateSha256));
  if(model.trainingRowsSha256!==Stack.Learning.digest(combined)||!same(model.trainingInitialStateClusters.slice().sort(),clusters,Stack)
    ||!same(model.trainingInitialStateHashes.map(x=>x.toLowerCase()).sort(),hashes,Stack)||!same(model.trainingRootIdentities,identities,Stack)
    ||model.modelSha256===record.selectedModel.modelSha256)
    fail('combined model does not bind exact training+calibration rows/roots','R495_V4_COMBINED_MODEL_BINDING_MISMATCH');
  const method=Stack.Pipeline.resolveWprCalibrationMethod(cell.matchMode);
  let calibration;
  try {
    calibration=Stack.Pipeline.fitCrossFittedWprCalibration({model,rollouts:combined,featureNames:model.featureNames,
      policy:expected,trainingOptions:model.trainerOptions,method});
  } catch(error) {
    if(['SELFPLAY_WPR_CALIBRATION_OUTCOMES_INSUFFICIENT','SELFPLAY_WPR_CALIBRATION_CLUSTERS_INSUFFICIENT'].includes(error.code))
      return {disposition:'NOT_QUALIFIED_CROSSFIT_OUTCOMES_FLOOR_NOT_MET',blocker:[error.code],floors,
        trainingRootCount:trainingReport.rootClusterCount,calibrationRootCount:calibrationReport.rootClusterCount,
        combinedRootClusterCount:clusters.length,combinedRolloutSha256:model.trainingRowsSha256,combinedModel:model};
    throw error;
  }
  Stack.Pipeline.validateWprCalibrationArtifact(calibration);
  Stack.Pipeline.validateWprCalibrationModelBinding({model,calibration});
  let oof;
  try { oof=buildOutOfFoldDiagnostics(model,calibration,combined,Stack); }
  catch(error) {
    if(['R495_V4_FOLD_FIT_FLOOR_NOT_MET','R495_V4_FOLD_OOF_FLOOR_NOT_MET','R495_V4_OOF_FLOOR_NOT_MET'].includes(error.code))
      return {disposition:'NOT_QUALIFIED_CROSSFIT_FOLD_FLOOR_NOT_MET',blocker:[error.code],floors,
        trainingRootCount:trainingReport.rootClusterCount,calibrationRootCount:calibrationReport.rootClusterCount,
        combinedRootClusterCount:clusters.length,combinedRolloutSha256:model.trainingRowsSha256,combinedModel:model,calibration};
    throw error;
  }
  return {disposition:'CROSS_FITTED_CALIBRATION_COMPLETED_DEVELOPMENT_ONLY',blocker:[],floors,
    trainingRolloutCount:trainingRows.length,trainingRolloutSha256:Stack.Learning.digest(trainingRows),
    trainingRootCount:trainingReport.rootClusterCount,calibrationRolloutCount:calibrationRows.length,
    calibrationRolloutSha256:Stack.Learning.digest(calibrationRows),calibrationRootCount:calibrationReport.rootClusterCount,
    combinedRolloutCount:combined.length,combinedRootClusterCount:clusters.length,combinedRolloutSha256:model.trainingRowsSha256,
    combinedModel:model,calibration,foldProtocol:CROSSFIT_FOLD_PROTOCOL,foldReports:oof.foldReports,
    outOfFold:{count:oof.outOfFoldCount,sha256:oof.outOfFoldSha256,outcomeCounts:oof.outcomeCounts,metrics:oof.metrics},
    selectedCandidate:{candidateId:record.plan.selectedCandidateId,candidateSha256:record.plan.selectedCandidateSha256,
      selectedTrainingModelSha256:record.plan.selectedTrainingModelSha256,trainerOptions:record.plan.trainerOptions},
    qualification:'development_cross_fitted_calibration_only_not_qualified'};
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
    fail('self-play blocked-match diagnostics must be an array', 'R495_V4_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
  }
  const entries = blockedMatches.map(row => {
    if (!isRecord(row)) {
      fail('self-play blocked-match diagnostic must be an object', 'R495_V4_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
    }
    const requiredTextFields = ['scenarioId', 'initialStateCluster', 'code', 'message'];
    if (requiredTextFields.some(key =>
      typeof row[key] !== 'string' || row[key].trim().length === 0)) {
      fail('self-play blocked-match diagnostic is missing a required identity or reason field',
        'R495_V4_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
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
        'R495_V4_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
    }
    if (terminalEntry.present) {
      const terminalDiagnostic = projectTerminalBlockerDiagnostic(terminalEntry.value);
      if (!terminalDiagnostic) {
        fail('self-play terminal blocker diagnostic has an invalid unknown-outcome tuple',
          'R495_V4_BLOCKED_MATCH_DIAGNOSTICS_INVALID');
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
  outputPath, api, Stack = loadModules(), trainingReceiptPath = null, selectionReceiptPath = null) {
  const frozenPlan = validateCalibrationPlan(
    plan, training, lock, selectionPlan, selectionReceipt, Stack,
    trainingReceiptPath, selectionReceiptPath
  );
  validateAttemptMarker(marker, frozenPlan, Stack);
  const output = path.resolve(outputPath);
  if (fs.existsSync(output)) {
    fail('calibration receipt path already exists; the one-shot stage cannot be overwritten',
      'R495_V4_ALREADY_EXECUTED');
  }
  const selection = selectedGroupRecords(training, lock, selectionPlan, selectionReceipt, Stack);
  const providerIdentity = providerIdentityFromLock(lock);
  const rootInventory = Stack.Selector.validateTrainingRootManifest(training, lock, Stack);
  const trainingPolicyCoverage = validateSelectedTrainingCoverage(selection, training, lock, selectionReceipt, providerIdentity, Stack, rootInventory);
  if (trainingPolicyCoverage.coverageSha256 !== frozenPlan.trainingPolicyCoverage.coverageSha256) fail('training coverage changed after plan freeze', 'R495_V4_TRAINING_COVERAGE_CHANGED');
  const activeCells = buildCalibrationCells(training, lock, selectionReceipt, selection, Stack);
  const authorization = requireCalibrationPlanCapability(
    frozenPlan, 'calibration execution', Stack
  );
  const calibrationInventory = Stack.RootSource.getCalibrationSeedInventory(
    ROOT_GENERATOR_VERSION, selectionReceipt, authorization.calibrationAuthorization
  );
  const calibrationSeeds = validateCalibrationSeedInventory(
    calibrationInventory, lock, training, selectionPlan, selectionReceipt, Stack,
    authorization.calibrationAuthorization
  );
  if (calibrationSeeds.length !== CALIBRATION_ROOT_COUNT
      || !same(calibrationSeeds.map(row => row.seedId), frozenPlan.calibrationSeedIds, Stack)) {
    fail('R495 calibration seed IDs changed after immutable plan freeze', 'R495_V4_SEED_SET_CHANGED');
  }
  const featureProvider = validateRegisteredFeatureProvider(Stack,providerIdentity);
  const rootBundle = makeCalibrationRootBundle(calibrationInventory, activeCells, training,
    selectionReceipt, Stack);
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
        trainingPolicyDispositions: cellSummary.trainingPolicyDispositions,
        tournament: {
          scheduledPairCount: 0, completedPairCount: 0, blockedPairCount: 0,
          blockedReasonCounts: {}, blockedMatches: []
        },
        policyGroups: cellSummary.policyGroups
      });
      continue;
    }
    const scenarios = rootBundle.scenariosByCell.get(activeCell.key) || [];
    if (scenarios.length !== CALIBRATION_ROOT_COUNT || scenarios.some(row => row.splitPartition !== 'calibration')) {
      fail('active calibration cell does not contain exactly twelve calibration scenarios',
        'R495_V4_CALIBRATION_SCENARIO_COUNT_INVALID');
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
      populationRootReceiptSha256: scenario.populationRootReceiptSha256,
      sourceRootReceipt: scenario.sourceRootReceipt, populationRootReceipt: scenario.populationRootReceipt,
      rootGeneratorId: scenario.rootGeneratorId, rootGeneratorVersion: scenario.rootGeneratorVersion,
      rootGeneratorConfigSha256: scenario.rootGeneratorConfigSha256, seedManifestSha256: scenario.seedManifestSha256,
      simulatorVersion: scenario.simulatorVersion, rootClusterManifestSha256: scenario.rootClusterManifestSha256
    }]));
    const blockedDiagnostics = summarizeBlockedMatches(tournament.blockedMatches);
    const completeTournament = tournament.pairs.length === CALIBRATION_ROOT_COUNT
      && blockedDiagnostics.count === 0
      && tournament.pairs.every(pair => pair.games?.length === 2);
    const policyResults = [];
    for (const record of records) {
      const trainingCell = trainingCellsByKey.get(cellSummary.cellKey);
      const modelEntry = trainingCell?.wpr?.[record.plan.policyKey];
      if (!modelEntry || !Array.isArray(modelEntry.rollouts)) {
        fail('training receipt is missing the selected policy-bound WPR rows', 'R495_V4_TRAINING_POLICY_ROWS_MISSING');
      }
      const expectedPolicy = record.plan.policyIdentity;
      const trainingCheck = validateTrainingRows(modelEntry.rollouts, training, lock, {
        populationId: cellSummary.populationId, matchMode: cellSummary.matchMode, populationContract: activeCell.populationContract
      }, expectedPolicy, providerIdentity, record.plan.policyKey, Stack, rootInventory);
      const calibrationRows = tournament.rolloutsByPolicy?.[record.plan.policyKey] || [];
      const calibrationCheck = validatePolicyRollouts(calibrationRows, expectedPolicy,
        rootsByCluster, {
          populationId: cellSummary.populationId,
          matchMode: cellSummary.matchMode,
          populationContract: activeCell.populationContract
        }, providerIdentity, Stack, 'calibration');
      if (!completeTournament || calibrationCheck.rootClusterCount !== CALIBRATION_ROOT_COUNT) {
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
        populationId: cellSummary.populationId, matchMode: cellSummary.matchMode, populationContract: activeCell.populationContract,
        training, lock, rootsByCluster, rootInventory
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
      calibrationRootCount: CALIBRATION_ROOT_COUNT,
      calibrationRootClusters: scenarios.map(row => row.initialStateCluster).sort(),
      calibrationRootManifestCell: rootBundle.rootClusterManifest.cells.find(row => row.cellKey === cellSummary.cellKey),
      trainingPolicyDispositions: cellSummary.trainingPolicyDispositions,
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
    protocolVersion: ROOT_GENERATOR_VERSION,
    evaluatorIdentity: frozenPlan.evaluatorIdentity,
    evaluatorIdentitySha256: frozenPlan.evaluatorIdentitySha256,
    foldProtocol: frozenPlan.crossFit,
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
    trainingRootCount: TRAINING_ROOT_COUNT,
    trainingRootClusterInventoryCount: TRAINING_ROOT_COUNT,
    modelSelectionRootCount: MODEL_SELECTION_ROOT_COUNT,
    calibrationSeedCount: CALIBRATION_ROOT_COUNT,
    calibrationSourceRootCount: CALIBRATION_ROOT_COUNT,
    calibrationPopulationRootCount: rootBundle.rootClusterManifest.populationRootCount,
    calibrationRootManifest: rootBundle.rootClusterManifest,
    sourceRootReceiptRegistrySha256: rootBundle.rootClusterManifest.sourceRootRegistrySha256,
    populationRootReceiptRegistrySha256: rootBundle.rootClusterManifest.populationRootReceiptRegistrySha256,
    selectedCandidateCount: frozenPlan.selectedPolicyGroupCount,
    trainingPolicyCoverage: frozenPlan.trainingPolicyCoverage,
    completedCalibrationGroupCount: completedGroups.length,
    providerIdentity,
    metrics: frozenPlan.metrics,
    uncertainty: frozenPlan.uncertainty,
    crossFit: frozenPlan.crossFit,
    thresholds: frozenPlan.thresholds,
    subgroups: frozenPlan.subgroups,
    candidateCoverageDisposition: frozenPlan.candidateCoverageDisposition,
    authenticActionChronologyDisposition: frozenPlan.authenticActionChronologyDisposition,
    cells: receiptCells,
    qualification: 'development_calibration_only_not_model_confirmation_or_action_selection_qualification'
  };
  const receipt = Object.assign({}, receiptCore, {
    receiptSha256: Stack.Learning.digest(receiptCore)
  });
  writeJsonExclusive(output, receipt, 'R495_V4_ALREADY_EXECUTED');
  return receipt;
}
function prepareAndWritePlan(args) {
  const Stack = loadModules();
  const training = readJson(args.training, 'training receipt');
  const lock = readJson(args.preregistration, 'training preregistration');
  const selectionPlan = readJson(args.selectionPlan, 'R494 frozen selection plan');
  const selectionReceipt = readJson(args.selectionReceipt, 'R494 selection receipt');
  const plan = buildCalibrationPlan(
    training, lock, selectionPlan, selectionReceipt, Stack, args.training, args.selectionReceipt
  );
  writeJsonExclusive(args.planOutput, plan, 'R495_V4_PLAN_ALREADY_EXISTS');
  return plan;
}
function reserveAndWriteMarker(args) {
  const Stack = loadModules();
  const training = readJson(args.training, 'training receipt');
  const lock = readJson(args.preregistration, 'training preregistration');
  const selectionPlan = readJson(args.selectionPlan, 'R494 frozen selection plan');
  const selectionReceipt = readJson(args.selectionReceipt, 'R494 selection receipt');
  const plan = readJson(args.plan, 'frozen R495 calibration plan');
  const validated = validateCalibrationPlan(
    plan, training, lock, selectionPlan, selectionReceipt, Stack, args.training, args.selectionReceipt
  );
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
    args.output, api, Stack, args.training, args.selectionReceipt);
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
      if (options[name] !== undefined) fail('duplicate ' + arg + ' argument', 'R495_V4_ARGUMENT_INVALID');
      options[name] = argv[++index];
      if (!options[name]) fail(arg + ' requires a path', 'R495_V4_ARGUMENT_INVALID');
    } else {
      fail('unsupported command-line option: ' + arg, 'R495_V4_ARGUMENT_INVALID');
    }
  }
  if ([options.preparePlan, options.reserve, options.execute].filter(Boolean).length !== 1) {
    fail('exactly one of --prepare-plan, --reserve or --execute is required', 'R495_V4_ARGUMENT_INVALID');
  }
  const common = ['training', 'preregistration', 'selectionPlan', 'selectionReceipt'];
  if (common.some(key => !options[key])) fail('upstream #487/#488/#494 artifact paths are required', 'R495_V4_ARGUMENT_INVALID');
  if (options.preparePlan && !options.planOutput) fail('--prepare-plan requires --plan-output', 'R495_V4_ARGUMENT_INVALID');
  if (options.reserve && (!options.plan || !options.attemptMarker)) fail('--reserve requires --plan and --attempt-marker', 'R495_V4_ARGUMENT_INVALID');
  if (options.execute && (!options.plan || !options.attemptMarker || !options.output)) {
    fail('--execute requires --plan, --attempt-marker and --output', 'R495_V4_ARGUMENT_INVALID');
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
  CALIBRATION_UNCERTAINTY_INTERVALS,
  TRAINING_ROOT_COUNT, MODEL_SELECTION_ROOT_COUNT, CALIBRATION_ROOT_COUNT, FINAL_TEST_ROOT_COUNT,
  validateRegisteredFeatureProvider, providerIdentityFromLock,
  MIN_TRAINING_ROOT_CLUSTERS, CROSSFIT_FOLD_PROTOCOL, buildCalibrationEvaluatorIdentity,
  loadModules, validateCalibrationSeedInventory, validateUpstreamRootClusterPartitions,
  countOutcomes, meetsWprFitFloors, summarizeBlockedMatches,
  selectedGroupRecords, validateTrainingRows, validateTrainingModelClusterCoverage,
  validateSelectedTrainingCoverage, validateFrozenSelectionPlan,
  buildCalibrationPlan, validateCalibrationPlan, verifyCalibrationPlanIntegrity,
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
      code: typeof error.code === 'string' ? error.code : 'R495_V4_UNHANDLED_ERROR',
      message: error.message
    }) + '\n');
    process.exitCode = 1;
  }
}
