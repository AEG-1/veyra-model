'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const ROOT_GENERATOR_VERSION = 'r557.3';
const TRAINING_RECEIPT_SCHEMA = 'veyra.plan07.stage_d.training_run.r557_v3.v1';
const TRAINING_LOCK_SCHEMA = 'veyra.plan07.stage_d.training_run_lock.r557_v3.v2';
const PLAN_SCHEMA = 'veyra.plan07.stage_d.model_selection_plan.r494.v1';
const ATTEMPT_SCHEMA = 'veyra.plan07.stage_d.model_selection_attempt.r494.v1';
const RECEIPT_SCHEMA = 'veyra.plan07.stage_d.model_selection_receipt.r494.v1';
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
  if (training.runScope !== 'r557_v3_training_partition_only'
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
      || training.source.rootCount !== 12
      || !isRecord(split)
      || split.trainingClusters.length !== 12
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
function validatePrerequisites(training, lock, Stack) {
  if (!isRecord(lock) || lock.schema !== TRAINING_LOCK_SCHEMA || lock.status !== 'preregistered'
      || lock.frozenScope !== 'training_only_development'
      || lock.protocolIdentity?.issueNumber !== 488
      || lock.r557?.rootGeneratorVersion !== ROOT_GENERATOR_VERSION
      || lock.r557?.trainingRootCount !== 12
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
function validateTrainingModelRows(cell, policyKey, modelEntry, lockCell, manifestCell, Stack, providerIdentity) {
  if (!isRecord(modelEntry) || modelEntry.disposition !== 'trained_development_only_uncalibrated'
      || !isRecord(modelEntry.model) || !Array.isArray(modelEntry.rollouts)) {
    fail('trained WPR model entry is not an immutable development fit for ' + policyKey,
      'R494_MODEL_SELECTION_TRAINING_MODEL_INVALID');
  }
  const model = modelEntry.model;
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
  if (trainingClusters.size !== 12) {
    fail('training root manifest cell does not contain twelve distinct training clusters',
      'R494_MODEL_SELECTION_TRAINING_PARTITION_INVALID');
  }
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
      fail('training WPR rollout is not bound to the exact cell/provider/12-root training partition',
        'R494_MODEL_SELECTION_TRAINING_ROLLOUT_PROVENANCE_MISMATCH');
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
      for (const policyKey of Object.keys(cell.wpr || {}).sort()) {
        const modelEntry = cell.wpr[policyKey];
        if (!modelEntry || modelEntry.disposition !== 'trained_development_only_uncalibrated') continue;
        validateTrainingModelRows(
          cell, policyKey, modelEntry, checkedLockCell, manifestCell, Stack, providerIdentity
        );
        modelRows.push({ policyKey, modelEntry });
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
          const boundModel = Stack.R419.bindWprModelToPopulation({
            model: candidateModel,
            trainingRollouts: item.modelEntry.rollouts,
            domainContract: cell.populationContract.contract
          });
          const candidateCore = {
            candidateId: key + '::' + item.policyKey + '::lambda-' + lambda.toFixed(3),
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
            model: candidateModel,
            boundModel
          });
        }
        if (candidates.filter(row => row.descriptor.baselineCandidate).length !== 1) {
          fail('each policy-bound candidate set must contain exactly one original training-fit baseline',
            'R494_MODEL_SELECTION_BASELINE_CANDIDATE_MISSING');
        }
        const candidateDescriptors = candidates.map(row => row.descriptor);
        const groupCore = {
          cellKey: key,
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
function validateSelectionSeedInventory(seedManifest, lock, Stack = loadModules()) {
  if (!isRecord(seedManifest) || !Array.isArray(seedManifest.seeds)) {
    fail('R557 seed manifest is invalid', 'R494_MODEL_SELECTION_SEED_MANIFEST_INVALID');
  }
  const seeds = seedManifest.seeds;
  const selection = seeds.filter(row => row.splitPartition === 'model_selection');
  const training = seeds.filter(row => row.splitPartition === 'training');
  const calibration = seeds.filter(row => row.splitPartition === 'calibration');
  const finalTest = seeds.filter(row => row.splitPartition === 'final_test');
  if (seeds.length !== 48 || selection.length !== 12 || training.length !== 12
      || calibration.length !== 12 || finalTest.length !== 12
      || selection.some(row => !Number.isSafeInteger(row.seed) || !row.seedId)) {
    fail('R557 v3 source seed inventory must contain four disjoint twelve-root partitions',
      'R494_MODEL_SELECTION_SEED_MANIFEST_INVALID');
  }
  if (Stack.RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION) !== lock.r557.seedManifestSha256) {
    fail('current source seed manifest differs from the training preregistration',
      'R494_MODEL_SELECTION_SEED_MANIFEST_MISMATCH');
  }
  const ids = selection.map(row => row.seedId).sort();
  if (ids.some(id => lock.r557.trainingSeedIds.includes(id))) {
    fail('model-selection seed inventory overlaps the preregistered training seed IDs',
      'R494_MODEL_SELECTION_PARTITION_OVERLAP');
  }
  return selection.slice().sort((a, b) => a.seedId.localeCompare(b.seedId));
}
function sourceDependencies() {
  return [
    'scripts/run_stage_d_model_selection.js',
    'scripts/run_stage_d_training.js',
    'training/pipeline/engine_selfplay_runner.js',
    'training/pipeline/engine_selfplay_learning.js',
    'training/pipeline/engine_simulator_root_source.js',
    'training/wpr/engine_selfplay_wpr_population.js',
    'training/opponents/game_ai_behavior_policy_r376.js',
    'training/opponents/engine_hybrid_policy_r377.js',
    'src/core/turn_scheduler.js',
    'scripts/candidate_coverage_bridge.js',
    'src/strategy/strategic_counterfactual_runner.js',
    'data/skill_book.json',
    'data/plan07_simulator_root_seed_manifest_r557_v3.json'
  ];
}
function currentSourceIdentity() {
  const files = {};
  for (const relative of sourceDependencies()) {
    const absolute = path.join(ROOT, relative);
    if (!fs.existsSync(absolute)) {
      fail('selection dependency is missing: ' + relative, 'R494_MODEL_SELECTION_SOURCE_MISSING');
    }
    files[relative] = digestFile(absolute);
  }
  return files;
}
function validateSourceAgainstTrainingLock(lock, files) {
  for (const relative of sourceDependencies()) {
    if (relative === 'scripts/run_stage_d_model_selection.js') continue;
    const expected = lock.sourceSha256 && lock.sourceSha256[relative];
    if (typeof expected !== 'string' || expected !== files[relative]) {
      fail('selection dependency differs from exact R557 training preregistration: ' + relative,
        'R494_MODEL_SELECTION_SOURCE_IDENTITY_MISMATCH');
    }
  }
}
function buildSelectionPlan(training, lock, runtime = loadModules()) {
  validatePrerequisites(training, lock, runtime);
  const selectionSeeds = validateSelectionSeedInventory(
    runtime.RootSource.getSeedManifest(ROOT_GENERATOR_VERSION), lock, runtime
  );
  const sourceFiles = currentSourceIdentity();
  validateSourceAgainstTrainingLock(lock, sourceFiles);
  const shortlist = buildCandidateShortlist(training, lock, runtime);
  if (shortlist.policyGroupCount === 0 || shortlist.candidateCount === 0) {
    fail('no trained policy-bound WPR models exist for a finite model-selection shortlist',
      'R494_MODEL_SELECTION_NO_CANDIDATES');
  }
  const planCore = {
    schema: PLAN_SCHEMA,
    status: 'frozen_pre_read',
    sourceCommit: training.sourceCommit,
    selectionRunnerCommit: process.env.GITHUB_SHA || null,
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
  return Object.freeze(Object.assign({}, planCore, {
    planSha256: runtime.Learning.digest(planCore)
  }));
}
function validateSelectionPlan(plan, training, lock, runtime = loadModules()) {
  if (!isRecord(plan) || plan.schema !== PLAN_SCHEMA || plan.status !== 'frozen_pre_read') {
    fail('one-shot selection requires the exact frozen pre-read model-selection plan',
      'R494_MODEL_SELECTION_PLAN_INVALID');
  }
  const core = Object.assign({}, plan);
  delete core.planSha256;
  if (runtime.Learning.digest(core) !== requireSha(plan.planSha256, 'planSha256')) {
    fail('selection plan digest does not reproduce',
      'R494_MODEL_SELECTION_PLAN_DIGEST_MISMATCH');
  }
  const rebuilt = buildSelectionPlan(training, lock, runtime);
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
