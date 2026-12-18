'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const BUNDLE_PATH = path.join(ROOT, 'dist', 'veyra-headless-runtime-r508.cjs');
const REQUESTED_PROTOCOL_VERSION = process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION || 'r557.3';
if (!['r557.3', 'r557.4'].includes(REQUESTED_PROTOCOL_VERSION)) {
  throw new TypeError('unsupported Stage D root protocol version: ' + REQUESTED_PROTOCOL_VERSION);
}
const ROOT_GENERATOR_VERSION = REQUESTED_PROTOCOL_VERSION;
const IS_R557_V4 = ROOT_GENERATOR_VERSION === 'r557.4';
const TRAINING_ROOT_COUNT = IS_R557_V4 ? 20 : 12;
const TRAINING_LOCK_SCHEMA = IS_R557_V4
  ? 'veyra.plan07.stage_d.training_run_lock.r557_v4.v1'
  : 'veyra.plan07.stage_d.training_run_lock.r557_v3.v2';
const TRAINING_RECEIPT_SCHEMA = IS_R557_V4
  ? 'veyra.plan07.stage_d.training_run.r557_v4.v1'
  : 'veyra.plan07.stage_d.training_run.r557_v3.v1';
const TRAINING_RUN_SCOPE = IS_R557_V4
  ? 'r557_v4_training_partition_only'
  : 'r557_v3_training_partition_only';
const TRAINING_SPLIT = 'training';
const POPULATIONS = Object.freeze([
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
]);
const MODES = Object.freeze(['1v1', '5v5']);
const WPR_FEATURE_PROVIDER_ID = IS_R557_V4
  ? 'veyra-public-state-win-features-v2'
  : 'veyra-public-state-win-features';
const GAME_AI_VERSION = 'stage-d-game-ai-r376-rotation-with-legal-fallback-v1';
const ENGINE_FIRST_VERSION = 'stage-d-engine-first-legal-baseline-v1';
const ENGINE_LAST_VERSION = 'stage-d-engine-last-legal-baseline-v1';
const ACTION_FEATURE_SCHEMA = 'veyra.stage_d.actor_observable_action_features.v3';

let STACK = null;
function resetTrainingModulesForTest() {
  STACK = null;
}
function trainingModules() {
  if (STACK) return STACK;
  global.nativeRequire = require;
  global.__nativeRequire = require;
  global.__require = moduleId => require(path.resolve(ROOT, moduleId));
  const Learning = require(path.join(ROOT, 'training/pipeline/engine_selfplay_learning.js'));
  const R419 = require(path.join(ROOT, 'training/wpr/engine_selfplay_wpr_population.js'));
  const RootSource = require(path.join(ROOT, 'training/pipeline/engine_simulator_root_source.js'));
  const SelfPlay = require(path.join(ROOT, 'training/pipeline/engine_selfplay_runner.js'));
  const CandidateWpr = require(path.join(ROOT, 'training/pipeline/engine_stage1_candidate_wpr.js'));
  const AdvancedResource = require(path.join(ROOT, 'src/core/advanced_resource.js'));
  const StrategicObservation = require(path.join(ROOT, 'src/strategy/strategic_observation.js'));
  const Counterfactual = require(path.join(ROOT, 'src/strategy/strategic_counterfactual_runner.js'));
  const GameAI = require(path.join(ROOT, 'training/opponents/game_ai_behavior_policy_r376.js'));
  const Hybrid = require(path.join(ROOT, 'training/opponents/engine_hybrid_policy_r377.js'));
  const TurnScheduler = require(path.join(ROOT, 'src/core/turn_scheduler.js'));
  const R550 = require(path.join(ROOT, 'scripts/candidate_coverage_bridge.js'));
  STACK = Object.freeze({ Learning, R419, RootSource, SelfPlay, CandidateWpr, AdvancedResource, StrategicObservation, Counterfactual, GameAI, Hybrid, TurnScheduler, R550 });
  return STACK;
}


function fail(message, code = 'STAGE_D_TRAINING_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function digest(value) {
  return crypto.createHash('sha256').update(stable(value), 'utf8').digest('hex');
}
function sealTrainingReceipt(receiptCore) {
  // The stored artifact is JSON. Use the same canonical digest as the
  // R494 consumer so omitted undefined object fields and null array slots
  // reproduce after JSON.stringify/parse instead of hashing pre-serialization
  // JavaScript-only values.
  return {
    ...receiptCore,
    receiptSha256: trainingModules().Learning.digest(receiptCore)
  };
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

function readOwnReceiptDataField(record, key) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return { present: false };
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch (_reflectionError) {
    return { present: false };
  }
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { present: false };
  }
  return { present: true, value: descriptor.value };
}

function projectTerminalBlockerDiagnostic(value) {
  const schema = readOwnReceiptDataField(value, 'schema');
  const disposition = readOwnReceiptDataField(value, 'disposition');
  const outcomeEntry = readOwnReceiptDataField(value, 'outcome');
  if (!schema.present || schema.value !== 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1'
      || !disposition.present || disposition.value !== 'unknown_terminal_outcome_not_scored'
      || !outcomeEntry.present) return null;
  const winnerSide = readOwnReceiptDataField(outcomeEntry.value, 'winnerSide');
  const draw = readOwnReceiptDataField(outcomeEntry.value, 'draw');
  const outcomeKnown = readOwnReceiptDataField(outcomeEntry.value, 'outcomeKnown');
  if (!winnerSide.present || winnerSide.value !== null
      || !draw.present || draw.value !== null
      || !outcomeKnown.present || outcomeKnown.value !== false) return null;

  const projected = {
    schema: schema.value,
    disposition: disposition.value,
    outcome: { winnerSide: null, draw: null, outcomeKnown: false }
  };
  const reason = readOwnReceiptDataField(value, 'terminalReason');
  if (reason.present && typeof reason.value === 'string'
      && reason.value.length > 0 && reason.value.length <= 128) {
    projected.terminalReason = reason.value;
  }
  const actionCount = readOwnReceiptDataField(value, 'actionCount');
  if (actionCount.present && Number.isSafeInteger(actionCount.value) && actionCount.value >= 0) {
    projected.actionCount = actionCount.value;
  }
  const aliveEntry = readOwnReceiptDataField(value, 'aliveBySide');
  if (aliveEntry.present) {
    const ally = readOwnReceiptDataField(aliveEntry.value, 'ally');
    const enemy = readOwnReceiptDataField(aliveEntry.value, 'enemy');
    if (ally.present && enemy.present
        && Number.isSafeInteger(ally.value) && ally.value >= 0
        && Number.isSafeInteger(enemy.value) && enemy.value >= 0) {
      projected.aliveBySide = { ally: ally.value, enemy: enemy.value };
    }
  }
  return projected;
}

function projectSelfPlayBlockedMatch(row) {
  const projected = {
    scenarioId: row.scenarioId,
    initialStateCluster: row.initialStateCluster,
    code: safeCode(row, 'SELFPLAY_BLOCKED'),
    message: String(row.message || '').slice(0, 400)
  };
  const diagnosticEntry = readOwnReceiptDataField(row, 'terminalDiagnostic');
  if (diagnosticEntry.present) {
    const diagnostic = projectTerminalBlockerDiagnostic(diagnosticEntry.value);
    if (diagnostic) projected.terminalDiagnostic = diagnostic;
  }
  return projected;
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
function makeCellPolicies(populationId, matchMode) {
  const Stack = trainingModules();
  const slots = matchMode === '1v1' ? 1 : 5;
  const prefix = 'veyra.stage-d.' + populationId + '.' + matchMode;
  const engineA = makeEnginePolicy({ id: prefix + '.engine-first', version: ENGINE_FIRST_VERSION, choice: 'first' });
  const engineB = makeEnginePolicy({ id: prefix + '.engine-last', version: ENGINE_LAST_VERSION, choice: 'last' });
  const gameAiB = makeGameAiBaseline(Stack.GameAI, Stack.Learning, { id: prefix + '.defense-ai', seed: 3760101 });
  if (populationId === 'engine_vs_defense_ai') {
    return { policyA: engineA, policyB: gameAiB, teammatePolicy: null };
  }
  if (populationId === 'engine_plus_game_ai_teammates_vs_defense_ai') {
    const teammatePolicy = makeGameAiBaseline(Stack.GameAI, Stack.Learning,
      { id: prefix + '.game-ai-teammates', seed: 3760102 });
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
function makeActorObservableSelectionCallback(policy) {
  const callback = input => policy.selectAction(input);
  if (typeof policy.snapshotState === 'function') {
    callback.snapshotState = () => policy.snapshotState();
    callback.restoreState = state => policy.restoreState(state);
  }
  return callback;
}

function makeActionOracleOpponentPolicy(policy) {
  const callback = (actions, context = {}) => {
    const input = context?.actorObservableInput;
    if (!input || input.schema !== 'r266_actor_observable_selector_input_v1'
        || !Array.isArray(input.candidates) || input.candidates.length !== actions.length) {
      const error = new Error('action-oracle opponent requires the exact actor-observable candidate projection');
      error.code = 'STAGE_D_OPPONENT_INPUT_INVALID';
      throw error;
    }
    const handle = policy.selectAction(input);
    if (typeof handle !== 'string' || !/^candidate:\d+$/.test(handle)) {
      const error = new Error('action-oracle opponent must return a structural candidate handle');
      error.code = 'STAGE_D_OPPONENT_HANDLE_INVALID';
      throw error;
    }
    const index = Number(handle.slice('candidate:'.length));
    if (!Number.isSafeInteger(index) || index < 0 || index >= actions.length
        || input.candidates[index]?.handle !== handle) {
      const error = new Error('action-oracle opponent selected outside the current legal candidate list');
      error.code = 'STAGE_D_OPPONENT_HANDLE_INVALID';
      throw error;
    }
    return actions[index];
  };
  if (typeof policy.snapshotState === 'function') {
    callback.snapshotState = () => policy.snapshotState();
    callback.restoreState = state => policy.restoreState(state);
  }
  return callback;
}

function makePopulationContract(populationId, matchMode, policies) {
  const Stack = trainingModules();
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
  };
  return Stack.R419.validatePopulationDomain(contract);
}
const DEFAULT_TRAINING_LOCK_PATH = path.join(ROOT, 'data', IS_R557_V4
  ? 'plan07_stage_d_training_run_lock_r557_v4.json'
  : 'plan07_stage_d_training_run_lock_r557_v3.json');
const DEFAULT_CANDIDATE_COVERAGE_RECEIPT_PATH = path.join(ROOT, 'data', IS_R557_V4
  ? 'plan07_stage_d_candidate_coverage_receipt_r489_v4.json'
  : 'plan07_stage_d_candidate_coverage_receipt_r489.json');
const CANDIDATE_COVERAGE_SCHEMA = 'veyra.plan07.stage_d.candidate_coverage_receipt.r489.v1';
const CANDIDATE_COVERAGE_SCOPE = IS_R557_V4 ? 'r557_v4_training_only' : 'r557_v3_training_only';
const CANDIDATE_COVERAGE_APPROVAL_SCOPE = IS_R557_V4
  ? 'r557_v4_training_only_candidate_coverage'
  : 'r557_v3_training_only_candidate_coverage';
const CANDIDATE_COVERAGE_SOURCE_PATHS = Object.freeze([
  'src/entry/headless_automator_entry.js',
  'scripts/candidate_coverage_bridge.js',
  'src/strategy/strategic_counterfactual_runner.js',
  'src/core/turn_scheduler.js',
  'src/core/skill_rules.js',
  'src/core/effects.js',
  'runtime/adapters/game_client_state_adapter.js',
  'src/actions/current_viewer_target_provider.js',
  'src/actions/native_availability_evidence_adapter.js',
  'src/actions/current_viewer_action_envelope_provider.js',
  'src/actions/current_viewer_native_legal_action_provider.js',
  'src/actions/native_action_catalog.js',
  'training/pipeline/engine_simulator_root_source.js',
  'data/skill_book.json',
  'data/nonultimate_advanced_resource_readiness_rules_research182.json',
  'data/nonultimate_advanced_resource_readiness_rules_research188.json',
  'data/skill_riders.json',
  'build/module-registry.json',
  'dist/veyra-headless-runtime-r508.cjs'
]);
const CANDIDATE_COVERAGE_TEST_PATHS = Object.freeze([
  'tests/offline-candidate-bridge-r550.cjs',
  'tests/offline-action-domain-matrix-r509.cjs',
  'tests/game-client-action-transport-r250-contract.cjs',
  // R514 is a separate 1v1 Paladin boundary: Bash/Oath is solo-only; Slash stays quarantined.
  'tests/independent-sibling-audit-r514.cjs',
  'tests/independent-sibling-audit-aegis-intervention-r524.cjs',
  'tests/independent-sibling-audit-revive-r517.cjs',
  // R514/R182 per-class/resource sibling audits. These are exact test
  // identities for the 5v5 resource-pair evidence lane; their Tier-1 synthetic
  // loadouts do not authenticate actor inventories or promote complete domains.
  'tests/independent-sibling-audit-5v5-r515.cjs',
  'tests/independent-sibling-audit-r182-pairs-r519.cjs',
  'tests/independent-sibling-audit-r182-classes-r520.cjs',
  'tests/independent-sibling-audit-r182-classes-r521.cjs',
  'tests/independent-sibling-audit-killer-instinct-r182-r543.cjs',
  'tests/independent-sibling-audit-venom-rend-r182-r544.cjs',
  'tests/independent-sibling-audit-judgment-seal-r182-r545.cjs',
  // Additional skill-specific R182 audits: exact 5v5 siblings plus wrong-resource
  // and/or 1v1 canaries. These identities remain Tier-1 and non-promotable.
  'tests/independent-sibling-audit-taunt-r182-r527.cjs',
  'tests/independent-sibling-audit-rampage-howl-r182-r528.cjs',
  'tests/independent-sibling-audit-elemental-dominion-r182-r529.cjs',
  'tests/independent-sibling-audit-mana-collapse-r182-r532.cjs',
  'tests/independent-sibling-audit-arcane-sacrifice-r182-r533.cjs',
  'tests/independent-sibling-audit-purifying-flame-r182-r534.cjs',
  'tests/independent-sibling-audit-meteor-sigil-r182-r535.cjs',
  'tests/independent-sibling-audit-black-sky-volley-r182-r536.cjs',
  'tests/independent-sibling-audit-poison-bloom-r182-r537.cjs',
  'tests/independent-sibling-audit-deadeye-release-r182-r538.cjs',
  'tests/independent-sibling-audit-skullsplitter-r182-r539.cjs',
  'tests/independent-sibling-audit-blessed-recovery-r182-r540.cjs',
  'tests/independent-sibling-audit-fireball-r182-r541.cjs',
  'tests/independent-sibling-audit-mirror-aegis-r182-r542.cjs'
]);
const LOCKED_SOURCE_PATHS = Object.freeze([
  'PLAN.md',
  'docs/PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md',
  'scripts/run_stage_d_training.js',
  'scripts/candidate_coverage_bridge.js',
  'tests/offline-candidate-bridge-r550.cjs',
  'tests/offline-action-domain-matrix-r509.cjs',
  'tests/game-client-action-transport-r250-contract.cjs',
  'tests/independent-sibling-audit-r514.cjs',
  'tests/independent-sibling-audit-aegis-intervention-r524.cjs',
  'tests/independent-sibling-audit-revive-r517.cjs',
  'tests/independent-sibling-audit-5v5-r515.cjs',
  'tests/independent-sibling-audit-r182-pairs-r519.cjs',
  'tests/independent-sibling-audit-r182-classes-r520.cjs',
  'tests/independent-sibling-audit-r182-classes-r521.cjs',
  'tests/independent-sibling-audit-killer-instinct-r182-r543.cjs',
  'tests/independent-sibling-audit-venom-rend-r182-r544.cjs',
  'tests/independent-sibling-audit-judgment-seal-r182-r545.cjs',
  'tests/independent-sibling-audit-taunt-r182-r527.cjs',
  'tests/independent-sibling-audit-rampage-howl-r182-r528.cjs',
  'tests/independent-sibling-audit-elemental-dominion-r182-r529.cjs',
  'tests/independent-sibling-audit-mana-collapse-r182-r532.cjs',
  'tests/independent-sibling-audit-arcane-sacrifice-r182-r533.cjs',
  'tests/independent-sibling-audit-purifying-flame-r182-r534.cjs',
  'tests/independent-sibling-audit-meteor-sigil-r182-r535.cjs',
  'tests/independent-sibling-audit-black-sky-volley-r182-r536.cjs',
  'tests/independent-sibling-audit-poison-bloom-r182-r537.cjs',
  'tests/independent-sibling-audit-deadeye-release-r182-r538.cjs',
  'tests/independent-sibling-audit-skullsplitter-r182-r539.cjs',
  'tests/independent-sibling-audit-blessed-recovery-r182-r540.cjs',
  'tests/independent-sibling-audit-fireball-r182-r541.cjs',
  'tests/independent-sibling-audit-mirror-aegis-r182-r542.cjs',
  'tests/plan07-stage-d-one-cell-integration.cjs',
  'tests/plan07-stage-d-training-runner-contract.cjs',
  'src/entry/headless_automator_entry.js',
  'src/strategy/strategic_counterfactual_runner.js',
  'src/core/turn_scheduler.js',
  'src/core/skill_rules.js',
  'src/core/effects.js',
  'runtime/adapters/game_client_state_adapter.js',
  'src/actions/current_viewer_target_provider.js',
  'src/actions/native_availability_evidence_adapter.js',
  'src/actions/current_viewer_action_envelope_provider.js',
  'src/actions/current_viewer_native_legal_action_provider.js',
  'src/actions/native_action_catalog.js',
  'training/pipeline/engine_simulator_root_source.js',
  'training/pipeline/engine_selfplay_runner.js',
  'training/pipeline/engine_selfplay_learning.js',
  'training/wpr/engine_selfplay_wpr_population.js',
  'training/wpr/policy_win_features.js',
  'training/opponents/game_ai_behavior_policy_r376.js',
  'training/opponents/engine_hybrid_policy_r377.js',
  'data/plan07_simulator_root_seed_manifest_r557_v3.json',
  'data/skill_book.json',
  'data/nonultimate_advanced_resource_readiness_rules_research182.json',
  'data/nonultimate_advanced_resource_readiness_rules_research188.json',
  'data/skill_riders.json',
  'build/module-registry.json',
  'dist/veyra-headless-runtime-r508.cjs',
  'scripts/build-headless-runtime.js',
  'scripts/test-groups.js',
  'package.json',
  'package-lock.json',
  '.github/workflows/plan07-stage-d-training.yml'
]);
const LOCKED_SOURCE_PATHS_V4 = Object.freeze([
  ...LOCKED_SOURCE_PATHS,
  'config/engine-module-inventory.json',
  'src/core/native_token_transition_contract.js',
  'src/core/native_transition.js',
  'src/core/advanced_resource.js',
  'src/core/engine.js',
  'tests/current-viewer-token-cost-evidence.cjs',
  'tests/advanced-resource-alias-consistency.cjs',
  'tests/cost-resource-formula-support.cjs',
  'tests/native-action-target-identity-contract-r817.cjs',
  'tests/native-token-ledger-settlement-transaction-contract.cjs',
  'tests/engine-rider-outcome-own-data-contract.cjs',
  'tests/frostfire-state-boundary-r548.cjs',
  'tests/timed-modifier-safe-integer-consumption.cjs',
  'tests/opponent-policy-engine-shield-synergy-r824.cjs',
  // Bind the direct multi-policy continuation test body that exercises R389
  // candidate selection and its complete world-policy receipt grid.
  'tests/opponent-policy-engine-multiturn-r824.cjs',
  'data/unit_frostfire_profiles.json',
  'src/actions/current_viewer_skill_descriptor_metadata.js',
  'src/core/frostfire_profiles.js',
  'src/strategy/live_hypothesis_decision.js',
  'src/strategy/live_mechanics_hypothesis_provider.js',
  'src/strategy/strategic_policy.js',
  'src/strategy/opponent_runtime_state_belief.js',
  'src/strategy/opponent_policy_ensemble.js',
  'src/strategy/strategic_mechanics_r824_continuation_consumer.js',
  'tests/frostfire-profile-current-loadout-gate-r549.cjs',
  'tests/game-client-state-roster-own-data-contract.cjs',
  'tests/live-hypothesis-decision-contract.cjs',
  'tests/live-mechanics-hypothesis-provider-contract.cjs',
  'tests/opponent-runtime-state-belief-contract.cjs',
  'tests/strategic-mechanics-r824-continuation-consumer.cjs',
  'tests/opponent-policy-engine-poison-synergy-r824.cjs',
  'data/plan07_simulator_root_seed_manifest_r557_v4.json',
  'scripts/run_stage_d_training_r557_v4.js',
  'tests/plan07-stage-d-r557-v4-training-lock-contract.cjs',
  'scripts/run_stage_d_model_selection.js',
  'scripts/run_stage_d_model_selection_r557_v4.js',
  'tests/plan07-stage-d-r557-v4-selection-contract.cjs',
  'src/strategy/strategic_observation.js',
  'src/strategy/strategic_value_observation.js',
  'training/wpr/policy_win_features_r557_v2.js',
  'tests/public-state-win-features-r557-v2-contract.cjs',
  'tests/strategic-observation-source-snapshot-contract.cjs'
]);
function lockedSourcePathsForProtocol() {
  return IS_R557_V4 ? LOCKED_SOURCE_PATHS_V4 : LOCKED_SOURCE_PATHS;
}
function sha256File(relativePath) {
  const absolutePath = path.resolve(ROOT, relativePath);
  if (!fs.existsSync(absolutePath)) fail('locked source file is missing: ' + relativePath, 'STAGE_D_LOCK_SOURCE_MISSING');
  return crypto.createHash('sha256').update(fs.readFileSync(absolutePath)).digest('hex');
}
function readTrainingSeedRows(RootSource) {
  if (IS_R557_V4) {
    const seedInventory = RootSource.getTrainingSeedInventory(ROOT_GENERATOR_VERSION);
    const seeds = seedInventory?.seeds;
    if (!seedInventory || seedInventory.splitPartitionScope !== TRAINING_SPLIT
        || !Array.isArray(seeds) || seeds.length !== TRAINING_ROOT_COUNT
        || seeds.some(row => !row || row.splitPartition !== TRAINING_SPLIT
          || typeof row.seedId !== 'string' || !row.seedId.trim()
          || !Number.isSafeInteger(row.seed) || row.seed < 1 || row.seed > 0xffffffff)) {
      fail('R557.4 training inventory is not the exact source-issued training partition',
        'STAGE_D_TRAINING_SEED_INVENTORY_INVALID');
    }
    return { seeds, seedInventory };
  }
  const seedManifest = RootSource.getSeedManifest(ROOT_GENERATOR_VERSION);
  const seeds = seedManifest.seeds.filter(row => row.splitPartition === TRAINING_SPLIT);
  if (seeds.length !== TRAINING_ROOT_COUNT) {
    fail('training lock requires exactly ' + TRAINING_ROOT_COUNT + ' pinned '
      + ROOT_GENERATOR_VERSION + ' training seeds', 'STAGE_D_LOCK_SEED_COUNT_INVALID');
  }
  return { seeds, seedInventory: null };
}

function createTrainingRunLock(api = require(BUNDLE_PATH)) {
  const Stack = trainingModules();
  const RootSource = Stack.RootSource;
  const rootGeneratorConfig = RootSource.getRootGeneratorConfig(ROOT_GENERATOR_VERSION);
  const { seeds: trainingSeeds } = readTrainingSeedRows(RootSource);
  if (trainingSeeds.length !== TRAINING_ROOT_COUNT) {
    fail('training lock requires exactly ' + TRAINING_ROOT_COUNT + ' pinned '
      + ROOT_GENERATOR_VERSION + ' training seeds', 'STAGE_D_LOCK_SEED_COUNT_INVALID');
  }
  const cells = [];
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const policies = makeCellPolicies(populationId, matchMode);
      const population = makePopulationContract(populationId, matchMode, policies);
      cells.push({
        cellKey: populationId + '::' + matchMode,
        populationContract: population.contract,
        populationContractSha256: population.sha256,
        policies: {
          A: policyIdentity(policies.policyA),
          B: policyIdentity(policies.policyB),
          teammate: policies.teammatePolicy ? policyIdentity(policies.teammatePolicy) : null
        }
      });
    }
  }
  const legalProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501({
    unresolvedAvailabilityPolicy: 'exclude_skill'
  });
  const featureProvider = Stack.SelfPlay.resolveRegisteredRolloutFeatureProvider(WPR_FEATURE_PROVIDER_ID);
  if (!featureProvider) fail('registered WPR public-state feature provider is unavailable for lock', 'STAGE_D_LOCK_WPR_PROVIDER_MISSING');
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  const skillNames = Object.keys(skillBook.skills || {}).sort();
  const actionFeatureNames = createFeatureSchema(skillNames);
  if (new Set(actionFeatureNames).size !== actionFeatureNames.length) {
    fail('action feature schema has colliding feature names', 'STAGE_D_LOCK_ACTION_FEATURE_COLLISION');
  }
  const sourceSha256 = Object.fromEntries(lockedSourcePathsForProtocol().map(relativePath => [
    relativePath, sha256File(relativePath)
  ]));
  const lockIdentityCore = {
    schema: TRAINING_LOCK_SCHEMA,
    version: 1,
    frozenScope: 'training_only_development',
    protocolIdentity: {
      issueNumber: 488,
      planSha256: sourceSha256['PLAN.md'],
      stageDProtocolSha256: sourceSha256['docs/PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md']
    },
    r557: {
      rootGeneratorId: rootGeneratorConfig.rootGeneratorId,
      rootGeneratorVersion: ROOT_GENERATOR_VERSION,
      rootGeneratorConfigSha256: RootSource.getRootGeneratorConfigSha256(ROOT_GENERATOR_VERSION),
      seedManifestSha256: RootSource.getSeedManifestSha256(ROOT_GENERATOR_VERSION),
      trainingSeedIds: trainingSeeds.map(row => row.seedId),
      trainingRootCount: trainingSeeds.length
    },
    cells: cells.sort((a, b) => a.cellKey.localeCompare(b.cellKey)),
    providers: {
      legalAction: {
        id: legalProvider.providerId,
        configSha256: legalProvider.providerConfigSha256,
        evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
        actorLoadoutAuthenticated: false,
        tier0Eligible: false,
        candidateBridge: 'R550_R511_R514_to_R173',
        candidateCompletenessMode: 'known_subset_diagnostic'
      },
      rolloutFeatures: {
        schema: featureProvider.schema ?? null,
        id: featureProvider.id,
        version: featureProvider.version,
        configSha256: featureProvider.configSha256,
        sourceSha256: featureProvider.sourceSha256,
        featureNames: featureProvider.featureNames
      },
      actionFeatures: {
        schema: ACTION_FEATURE_SCHEMA,
        featureNames: actionFeatureNames,
        featureNamesSha256: Stack.Learning.digest(actionFeatureNames),
        skillInventorySource: 'data/skill_book.json'
      }
    },
    budgets: {
      selfPlay: {
        maxPairs: TRAINING_ROOT_COUNT,
        maxPlies: 160,
        seatSwapped: true
      },
      actionValue: {
        maxPlies: 120,
        searchPlies: 4,
        nodeBudget: 1500,
        maxCandidates: 128,
        candidateSetMode: 'known_subset_diagnostic'
      },
      wprFit: { epochs: 1200, learningRate: 0.05, lambda: 0.01 },
      actionValueFit: { lambda: 1 },
      floors: {
        wpr: {
          completeRollouts: 20,
          decisiveRollouts: 20,
          independentTrainingClusters: 5,
          decisiveClusters: 5,
          bothPolicySideOutcomesRequired: true
        },
        actionValue: {
          independentTrainingClusters: 5,
          nonTiedWithinStateComparisons: 1,
          candidateSetMode: 'known_subset_diagnostic'
        }
      },
      ciIntegration: {
        populationId: 'engine_vs_defense_ai',
        matchMode: '5v5',
        trainingRootCount: 11,
        maxPlies: 160,
        disposition: 'test_only_not_candidate_selection_or_qualification'
      }
    },
    failureHandling: {
      noFabricatedRows: true,
      noRepeatedRootsToSatisfyFloors: true,
      preserveBlockedAndInvalidPairs: true,
      persistExactNotRunAndNotQualifiedBlockers: true,
      doNotCallHeldOutEvaluatorOnTrainingRows: true,
      unknownCandidateDomainsFailClosed: true
    },
    dataAccess: {
      training: true,
      modelSelection: false,
      calibration: false,
      finalTest: false,
      qualification: false,
      productionSubmission: false
    },
    sourceSha256
  };
  const identitySha256 = Stack.Learning.digest(lockIdentityCore);
  const preregisteredCore = {
    ...lockIdentityCore,
    identitySha256,
    status: 'preregistered'
  };
  return Object.freeze({ ...preregisteredCore, lockSha256: Stack.Learning.digest(preregisteredCore) });
}
const PROJECT_REVIEWER_LOGINS = new Set([
  'aeg-1',
  'werewuif',
  'replithater',
  'dusk-wolf'
]);
function isProjectReviewerLogin(login) {
  return typeof login === 'string'
    && login.length > 0
    && login.trim() === login
    && !/[\s/]/.test(login)
    && PROJECT_REVIEWER_LOGINS.has(login.toLowerCase());
}

async function validateTrainingRunLock(api = require(BUNDLE_PATH), lockPath = DEFAULT_TRAINING_LOCK_PATH) {
  if (!fs.existsSync(lockPath)) {
    fail('automatically preregistered training lock is missing: ' + path.relative(ROOT, lockPath)
      + '; generate it from the current source identity before starting training',
    'STAGE_D_LOCK_MISSING');
  }
  let lock;
  try {
    lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  } catch {
    fail('training-run preregistration lock is not valid JSON', 'STAGE_D_LOCK_INVALID_JSON');
  }
  const expected = createTrainingRunLock(api);
  if (!lock || lock.schema !== expected.schema || lock.version !== expected.version
      || lock.status !== 'preregistered'
      || lock.frozenScope !== 'training_only_development') {
    fail('training lock is not an exact, automatically preregistered training-only identity',
      'STAGE_D_LOCK_NOT_PREREGISTERED');
  }
  const normalizedLock = { ...lock };
  for (const key of ['status', 'lockSha256']) delete normalizedLock[key];
  const normalizedExpected = { ...expected };
  for (const key of ['status', 'lockSha256']) delete normalizedExpected[key];
  if (stable(normalizedLock) !== stable(normalizedExpected)) {
    fail('training lock is stale or differs from the exact R557, six-cell, provider, source and budget identity',
      'STAGE_D_LOCK_IDENTITY_MISMATCH');
  }
  const lockBody = { ...lock };
  delete lockBody.lockSha256;
  if (StackDigest(api, lockBody) !== lock.lockSha256) {
    fail('training preregistration lock digest does not match its immutable contents',
      'STAGE_D_LOCK_DIGEST_MISMATCH');
  }
  return lock;
}
function StackDigest(api, value) {
  return trainingModules().Learning.digest(value);
}

function validateLockedCandidateWprBudget(trainingLock) {
  const budget = trainingLock?.budgets?.candidateWpr ?? null;
  if (budget == null) return null;
  return trainingModules().CandidateWpr.validateCandidateWprBudget(
    budget, trainingLock?.r557?.trainingRootCount
  );
}

function candidateCoverageTargetSemantics(skillName, descriptor) {
  if (skillName === 'Aegis Intervention') return 'unsupported_aegis_target_rule';
  if (skillName === 'Sanctified Breach' || descriptor.kind === 'support') return 'support_party_recipient_set_unverified';
  if (descriptor.kind === 'heal') return 'heal_target_semantics_unverified';
  if (descriptor.kind === 'revive') return 'ally_dead';
  if (descriptor.kind === 'atk') return 'enemy';
  return 'unsupported_native_target_semantics';
}

function createCandidateCoverageBinding(api = require(BUNDLE_PATH)) {
  const expected = createTrainingRunLock(api);
  const providerSources = Object.fromEntries(CANDIDATE_COVERAGE_SOURCE_PATHS.map(relativePath => [
    relativePath,
    expected.sourceSha256[relativePath]
  ]));
  const coverageTests = Object.fromEntries(CANDIDATE_COVERAGE_TEST_PATHS.map(relativePath => [
    relativePath,
    expected.sourceSha256[relativePath]
  ]));
  if (Object.values(providerSources).some(value => typeof value !== 'string')
      || Object.values(coverageTests).some(value => typeof value !== 'string')) {
    fail('candidate-coverage source and test identities are not fully bound by the Stage D lock',
      'STAGE_D_CANDIDATE_COVERAGE_BINDING_INCOMPLETE');
  }
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  if (!skillBook.kits || !skillBook.skills || typeof skillBook.kits !== 'object'
      || typeof skillBook.skills !== 'object') {
    fail('canonical class kits and skill descriptors are required to bind candidate coverage',
      'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_MANIFEST_INVALID');
  }
  const classSkillDomains = [];
  for (const [className, skillNames] of Object.entries(skillBook.kits).sort(([a], [b]) => a.localeCompare(b))) {
    if (!Array.isArray(skillNames) || skillNames.length === 0
        || new Set(skillNames).size !== skillNames.length) {
      fail('canonical class kit is empty or contains duplicate skills: ' + className,
        'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_MANIFEST_INVALID');
    }
    for (const skillName of skillNames) {
      const descriptor = skillBook.skills[skillName];
      if (!descriptor || typeof descriptor !== 'object' || Array.isArray(descriptor)) {
        fail('canonical class kit references a missing skill descriptor: ' + className + '::' + skillName,
          'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_MANIFEST_INVALID');
      }
      classSkillDomains.push({
        domainId: className + '::' + skillName,
        skillId: className + '::' + skillName,
        className,
        skillName,
        skillDescriptorSha256: digest(descriptor),
        descriptorKind: typeof descriptor.kind === 'string' ? descriptor.kind : null,
        targetSemantics: candidateCoverageTargetSemantics(skillName, descriptor)
      });
    }
  }
  if (!classSkillDomains.length) {
    fail('canonical class-skill domain manifest is empty',
      'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_MANIFEST_INVALID');
  }
  classSkillDomains.sort((a, b) => a.domainId.localeCompare(b.domainId));
  const cellKeys = expected.cells.map(cell => cell.cellKey).sort();
  return Object.freeze({
    schema: 'veyra.plan07.stage_d.candidate_coverage_binding.r489.v1',
    stageDLockIdentitySha256: expected.identitySha256,
    stageDProtocolSha256: expected.protocolIdentity.stageDProtocolSha256,
    r557: {
      rootGeneratorId: expected.r557.rootGeneratorId,
      rootGeneratorVersion: expected.r557.rootGeneratorVersion,
      rootGeneratorConfigSha256: expected.r557.rootGeneratorConfigSha256,
      seedManifestSha256: expected.r557.seedManifestSha256,
      trainingSeedIdsSha256: digest(expected.r557.trainingSeedIds)
    },
    legalActionProvider: {
      id: expected.providers.legalAction.id,
      configSha256: expected.providers.legalAction.configSha256,
      sourceIdentitySha256: digest(providerSources)
    },
    coverageTestIdentitySha256: digest(coverageTests),
    sourceFiles: {
      provider: providerSources,
      independentTests: coverageTests
    },
    classSkillDomains,
    classSkillDomainInventorySha256: digest(classSkillDomains),
    cellKeys
  });
}

function candidateCoverageFieldValues(body, label) {
  return String(body || '').split(/\r?\n/).flatMap(line => {
    const normalized = line.trim().replace(/^[-*]\s*/, '');
    const separator = normalized.indexOf(':');
    if (separator < 0 || normalized.slice(0, separator).trim().toLowerCase() !== label.toLowerCase()) return [];
    return [normalized.slice(separator + 1).trim()];
  });
}

async function verifyCandidateCoverageAcceptanceEvidence(approval, binding, receiptSha256, {
  fetchImpl = globalThis.fetch,
  githubToken = process.env.GITHUB_TOKEN
} = {}) {
  const urlMatch = typeof approval?.evidenceUrl === 'string'
    ? approval.evidenceUrl.match(/^https:\/\/github\.com\/AEG-1\/veyra-model\/issues\/489#issuecomment-(\d+)$/)
    : null;
  const commentId = urlMatch ? Number(urlMatch[1]) : NaN;
  if (!urlMatch || !Number.isSafeInteger(commentId) || commentId <= 0
      || typeof githubToken !== 'string' || !githubToken
      || typeof fetchImpl !== 'function') {
    fail('independent #489 coverage acceptance cannot be verified without an exact issue-comment ID and read-only GitHub token',
      'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED');
  }
  let response;
  let comment;
  try {
    response = await fetchImpl('https://api.github.com/repos/AEG-1/veyra-model/issues/comments/' + commentId, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + githubToken,
        'X-GitHub-Api-Version': '2022-11-28'
      }
    });
    if (!response || response.ok !== true || typeof response.json !== 'function') {
      fail('GitHub did not return the referenced #489 coverage acceptance comment',
        'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED');
    }
    comment = await response.json();
  } catch (error) {
    if (error?.code === 'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED') throw error;
    fail('the referenced #489 coverage acceptance comment could not be read from GitHub',
      'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED');
  }
  let issue;
  try {
    const issueResponse = await fetchImpl('https://api.github.com/repos/AEG-1/veyra-model/issues/489', {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + githubToken,
        'X-GitHub-Api-Version': '2022-11-28'
      }
    });
    if (!issueResponse || issueResponse.ok !== true || typeof issueResponse.json !== 'function') {
      fail('GitHub did not return the canonical #489 workstream ownership for peer-review verification',
        'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED');
    }
    issue = await issueResponse.json();
  } catch (error) {
    if (error?.code === 'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED') throw error;
    fail('the canonical #489 workstream ownership could not be verified',
      'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED');
  }
  if (!issue || issue.number !== 489 || !Array.isArray(issue.assignees)) {
    fail('the canonical #489 workstream ownership is missing or malformed',
      'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED');
  }
  const assignedOwnerLogins = issue.assignees
    .map(assignee => assignee?.login)
    .filter(login => typeof login === 'string' && login.trim())
    .map(login => login.toLowerCase());
  const reviewerIsCurrentOwner = assignedOwnerLogins.includes(
    String(comment?.user?.login || '').toLowerCase()
  );
  const uniqueFieldEquals = (label, expectedValue) => {
    const values = candidateCoverageFieldValues(comment?.body, label);
    return values.length === 1 && values[0] === expectedValue;
  };
  const createdAt = typeof comment?.created_at === 'string' ? Date.parse(comment.created_at) : NaN;
  const acceptedAt = typeof approval?.acceptedAt === 'string' ? Date.parse(approval.acceptedAt) : NaN;
  const expectedFields = [
    ['Decision', 'ACCEPTED'],
    ['Scope', CANDIDATE_COVERAGE_APPROVAL_SCOPE],
    ['Receipt SHA-256', receiptSha256],
    ['Reviewed Stage D Identity SHA-256', binding.stageDLockIdentitySha256],
    ['Reviewed Stage D Protocol SHA-256', binding.stageDProtocolSha256],
    ['Reviewed Legal Action Provider ID', binding.legalActionProvider.id],
    ['Reviewed Legal Action Provider Config SHA-256', binding.legalActionProvider.configSha256],
    ['Reviewed Provider Source Identity SHA-256', binding.legalActionProvider.sourceIdentitySha256],
    ['Reviewed R557 Seed Manifest SHA-256', binding.r557.seedManifestSha256],
    ['Reviewed Class-skill Domain Inventory SHA-256', binding.classSkillDomainInventorySha256],
    ['Reviewed Coverage Test Identity SHA-256', binding.coverageTestIdentitySha256],
    ['Reviewed Cell Keys', binding.cellKeys.join(',')],
    ['Reviewed Class-skill Domain Count', String(binding.classSkillDomains.length)]
  ];
  if (!comment || comment.id !== commentId
      || comment.issue_url !== 'https://api.github.com/repos/AEG-1/veyra-model/issues/489'
      || comment.html_url !== approval.evidenceUrl
      || comment.user?.login !== approval.reviewerLogin
      || !isProjectReviewerLogin(comment.user?.login)
      || reviewerIsCurrentOwner
      || typeof comment.updated_at !== 'string' || comment.updated_at !== comment.created_at
      || !expectedFields.every(([label, value]) => uniqueFieldEquals(label, value))
      || !Number.isFinite(createdAt) || !Number.isFinite(acceptedAt) || createdAt !== acceptedAt) {
    fail('the referenced #489 comment does not prove cross-reviewed acceptance of this exact bounded candidate-coverage receipt by a contributor other than its current assignee',
      'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED');
  }
  return Object.freeze({
    commentId,
    reviewerLogin: comment.user.login,
    acceptedAt: comment.created_at,
    evidenceUrl: comment.html_url
  });
}

function validateCandidateCoverageDomains(receipt, binding, skillBook) {
  const expectedCells = binding.cellKeys;
  const expectedDomains = binding.classSkillDomains;
  const expectedById = new Map(expectedDomains.map(row => [row.domainId, row]));
  if (!Array.isArray(receipt.cells) || receipt.cells.length !== expectedCells.length) {
    fail('candidate-coverage receipt must disposition all six Stage D cells',
      'STAGE_D_CANDIDATE_COVERAGE_CELL_MISMATCH');
  }
  const byCell = new Map();
  for (const cell of receipt.cells) {
    if (!cell || typeof cell !== 'object' || Array.isArray(cell)
        || typeof cell.cellKey !== 'string' || byCell.has(cell.cellKey)) {
      fail('candidate-coverage receipt contains an invalid or duplicate cell disposition',
        'STAGE_D_CANDIDATE_COVERAGE_CELL_MISMATCH');
    }
    byCell.set(cell.cellKey, cell);
  }
  if (byCell.size !== expectedCells.length || expectedCells.some(key => !byCell.has(key))) {
    fail('candidate-coverage receipt is missing or adds a Stage D population/mode cell',
      'STAGE_D_CANDIDATE_COVERAGE_CELL_MISMATCH');
  }

  const summary = [];
  for (const cellKey of expectedCells) {
    const cell = byCell.get(cellKey);
    if (!Array.isArray(cell.domains) || cell.domains.length !== expectedDomains.length
        || cell.declaredDomainCount !== expectedDomains.length) {
      fail('every cell must enumerate every canonical class::skill domain exactly once: ' + cellKey,
        'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_INCOMPLETE');
    }
    const seenDomainIds = new Set();
    const seenClassSkillPairs = new Set();
    const supportedSkillNamesByClass = Object.fromEntries(
      Object.keys(skillBook.kits).map(className => [className, []])
    );
    const supportedDomains = [];
    const inventoryRows = [];
    let completeCount = 0;
    let excludedCount = 0;

    for (const domain of cell.domains) {
      if (!domain || typeof domain !== 'object' || Array.isArray(domain)
          || typeof domain.domainId !== 'string' || !domain.domainId.trim()) {
        fail('candidate-coverage domain must have a nonempty canonical ID: ' + cellKey,
          'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_INCOMPLETE');
      }
      if (seenDomainIds.has(domain.domainId)) {
        fail('candidate-coverage domain IDs must be unique within every cell: ' + cellKey,
          'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_DUPLICATE');
      }
      const expected = expectedById.get(domain.domainId);
      if (!expected || domain.className !== expected.className
          || domain.skillName !== expected.skillName
          || domain.skillId !== expected.skillId
          || domain.skillDescriptorSha256 !== expected.skillDescriptorSha256
          || domain.descriptorKind !== expected.descriptorKind
          || domain.targetSemantics !== expected.targetSemantics) {
        fail('candidate-coverage row does not match the exact canonical class-skill descriptor: '
          + String(domain.domainId), 'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_IDENTITY_MISMATCH');
      }
      const pairKey = domain.className + '::' + domain.skillName;
      if (seenClassSkillPairs.has(pairKey)) {
        fail('a canonical class-skill membership is duplicated under another domain identity: ' + pairKey,
          'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_DUPLICATE');
      }
      seenDomainIds.add(domain.domainId);
      seenClassSkillPairs.add(pairKey);
      inventoryRows.push(expected);

      const sourceEvidence = domain.evidence?.sourceContract;
      const testEvidence = domain.evidence?.independentCoverageTest;
      const validSourceEvidence = sourceEvidence && typeof sourceEvidence === 'object'
        && Object.hasOwn(binding.sourceFiles.provider, sourceEvidence.sourcePath)
        && sourceEvidence.sha256 === binding.sourceFiles.provider[sourceEvidence.sourcePath]
        && sourceEvidence.domainId === expected.domainId
        && sourceEvidence.className === expected.className
        && sourceEvidence.skillName === expected.skillName
        && typeof sourceEvidence.contractId === 'string' && sourceEvidence.contractId.trim()
        && typeof sourceEvidence.sourceRef === 'string'
        && sourceEvidence.sourceRef.startsWith(sourceEvidence.sourcePath + '#L');
      const validTestEvidence = testEvidence && typeof testEvidence === 'object'
        && Object.hasOwn(binding.sourceFiles.independentTests, testEvidence.sourcePath)
        && testEvidence.sha256 === binding.sourceFiles.independentTests[testEvidence.sourcePath]
        && testEvidence.domainId === expected.domainId
        && testEvidence.className === expected.className
        && testEvidence.skillName === expected.skillName
        && typeof testEvidence.testId === 'string' && testEvidence.testId.trim()
        && typeof testEvidence.testRef === 'string'
        && testEvidence.testRef.startsWith(testEvidence.sourcePath + '#L')
        && testEvidence.sourcePath !== sourceEvidence?.sourcePath;
      if (!validSourceEvidence || !validTestEvidence) {
        fail('every domain must bind exact locked source and independent test evidence to its class-skill identity: '
          + expected.domainId, 'STAGE_D_CANDIDATE_COVERAGE_EVIDENCE_MISSING');
      }

      const mandatoryExcluded =
        expected.skillName === 'Aegis Intervention'
          ? { disposition: 'excluded_unsupported', reasonCode: 'R423_AEGIS_TARGET_SEMANTICS_UNRESOLVED' }
          : (expected.skillName === 'Heal' || expected.descriptorKind === 'heal')
            ? { disposition: 'excluded_incomplete', reasonCode: 'R550_HEAL_TARGET_SET_INPUT_UNKNOWN' }
            : expected.skillName === 'Sanctified Breach' || expected.descriptorKind === 'support'
              ? { disposition: 'excluded_unsupported', reasonCode: 'R423_SUPPORT_PARTY_TARGET_SET_UNVERIFIED' }
              : null;
      if (mandatoryExcluded
          && (domain.disposition !== mandatoryExcluded.disposition
            || domain.reasonCode !== mandatoryExcluded.reasonCode)) {
        fail('this skill-specific source gap cannot be promoted by an action-kind alias: ' + expected.domainId,
          'STAGE_D_CANDIDATE_COVERAGE_SKILL_SEMANTICS_UNRESOLVED');
      }

      if (domain.disposition === 'supported_complete') {
        if (expected.targetSemantics === 'unsupported_aegis_target_rule'
            || expected.targetSemantics === 'support_party_recipient_set_unverified'
            || expected.targetSemantics === 'heal_target_semantics_unverified'
            || expected.targetSemantics === 'unsupported_native_target_semantics') {
          fail('skill target semantics are not complete enough to admit this candidate domain: ' + expected.domainId,
            'STAGE_D_CANDIDATE_COVERAGE_SKILL_SEMANTICS_UNRESOLVED');
        }
        if (domain.candidateCompleteness !== 'complete'
            || !Array.isArray(domain.candidateSet) || domain.candidateSet.length === 0
            || !Number.isSafeInteger(domain.candidateCount)
            || domain.candidateCount !== domain.candidateSet.length
            || typeof domain.candidateSetSha256 !== 'string'
            || !/^[a-f0-9]{64}$/.test(domain.candidateSetSha256)
            || domain.reasonCode != null || domain.reason != null) {
          fail('supported candidate domain must include its actual nonempty candidate rows and digest: ' + expected.domainId,
            'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_INCOMPLETE');
        }
        const candidateIds = new Set();
        const candidateRows = [];
        const recipientCoverage = expected.skillName === 'Revive'
          ? validateReviveRecipientStateCoverage(domain, expected)
          : null;
        const recipientTargetByKey = recipientCoverage
          ? new Map(recipientCoverage.targets.map(target => [target.targetKey, target])) : null;
        for (const candidate of domain.candidateSet) {
          if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)
              || candidate.domainId !== expected.domainId
              || candidate.className !== expected.className
              || candidate.skillName !== expected.skillName
              || candidate.skillId !== expected.skillId
              || candidate.skillDescriptorSha256 !== expected.skillDescriptorSha256
              || candidate.descriptorKind !== expected.descriptorKind
              || typeof candidate.candidateId !== 'string' || !candidate.candidateId.trim()
              || candidateIds.has(candidate.candidateId)
              || typeof candidate.targetKey !== 'string' || !candidate.targetKey.trim()
              || candidate.targetType !== expected.targetSemantics
              || typeof candidate.decisionStateSha256 !== 'string'
              || !/^[a-f0-9]{64}$/.test(candidate.decisionStateSha256)
              || typeof candidate.sourceActionId !== 'string' || !candidate.sourceActionId.trim()
              || typeof candidate.sourceReceiptSha256 !== 'string'
              || !/^[a-f0-9]{64}$/.test(candidate.sourceReceiptSha256)) {
            fail('candidate rows must bind unique, typed source actions to the exact canonical domain: '
              + expected.domainId, 'STAGE_D_CANDIDATE_COVERAGE_CANDIDATE_IDENTITY_MISMATCH');
          }
          if (recipientTargetByKey) {
            const target = recipientTargetByKey.get(candidate.targetKey);
            if (!target || target.hpSourceState !== 'number_zero'
                || target.aliveSourceState !== 'boolean_false'
                || candidate.descriptorBindingSha256 !== recipientCoverage.descriptorBindingSha256
                || candidate.responseIdentitySha256 !== recipientCoverage.responseIdentitySha256
                || candidate.turnIdentitySha256 !== recipientCoverage.turnIdentitySha256
                || candidate.actorIdentitySha256 !== recipientCoverage.actorIdentitySha256
                || candidate.actorSide !== target.actorSide
                || candidate.actorSideSourcePath !== target.actorSideSourcePath
                || candidate.targetSide !== target.targetSide
                || candidate.targetSideSourcePath !== target.targetSideSourcePath
                || candidate.sameSideAsActor !== true
                || target.sameSideAsActor !== true
                || candidate.recipientSetSha256 !== recipientCoverage.recipientSetSha256) {
              fail('Revive candidate must bind the dead target to the same actor/turn/response and complete recipient set: '
                + candidate.targetKey, 'STAGE_D_CANDIDATE_COVERAGE_REVIVE_TARGET_STATE_INCOMPLETE');
            }
          }
          candidateIds.add(candidate.candidateId);
          candidateRows.push(candidate);
        }
        candidateRows.sort((a, b) => a.candidateId.localeCompare(b.candidateId));
        if (digest(candidateRows) !== domain.candidateSetSha256) {
          fail('actual candidate row digest does not match the declared complete set: ' + expected.domainId,
            'STAGE_D_CANDIDATE_COVERAGE_CANDIDATE_DIGEST_MISMATCH');
        }
        supportedSkillNamesByClass[expected.className].push(expected.skillName);
        supportedDomains.push({
          domainId: expected.domainId,
          skillId: expected.skillId,
          className: expected.className,
          skillName: expected.skillName,
          skillDescriptorSha256: expected.skillDescriptorSha256,
          descriptorKind: expected.descriptorKind,
          targetSemantics: expected.targetSemantics,
          candidateCount: candidateRows.length,
          candidateSetSha256: domain.candidateSetSha256,
          ...(recipientCoverage ? { recipientStateCoverage: recipientCoverage } : {})
        });
        completeCount += 1;
      } else if (domain.disposition === 'excluded_incomplete'
          || domain.disposition === 'excluded_unsupported') {
        if (!['incomplete', 'unknown'].includes(domain.candidateCompleteness)
            || domain.candidateSet != null
            || domain.candidateCount != null
            || domain.candidateSetSha256 != null
            || typeof domain.reasonCode !== 'string' || !domain.reasonCode.trim()
            || typeof domain.reason !== 'string' || !domain.reason.trim()) {
          fail('excluded domain must remain explicitly incomplete/unknown and cannot carry candidate rows: '
            + expected.domainId, 'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_INCOMPLETE');
        }
        excludedCount += 1;
      } else {
        fail('candidate domain disposition must be supported_complete, excluded_incomplete or excluded_unsupported: '
          + expected.domainId, 'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_INCOMPLETE');
      }
    }

    if (seenDomainIds.size !== expectedDomains.length
        || expectedDomains.some(row => !seenDomainIds.has(row.domainId))) {
      fail('cell candidate-coverage inventory omits or adds one or more canonical class-skill memberships: ' + cellKey,
        'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_INCOMPLETE');
    }
    if (completeCount === 0) {
      fail('every Stage D cell must support at least one complete candidate domain; all-excluded cells are not complete: '
        + cellKey, 'STAGE_D_CANDIDATE_COVERAGE_ALL_EXCLUDED');
    }
    for (const [className, names] of Object.entries(supportedSkillNamesByClass)) {
      names.sort();
      if (names.length === 0) {
        fail('every R557 class must retain at least one explicitly supported skill; no full-kit fallback is allowed: '
          + className, 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST');
      }
    }
    const expectedDisposition = completeCount === cell.domains.length
      ? 'all_declared_domains_supported_complete' : 'complete_with_explicit_exclusions';
    const inventoryDigest = digest(expectedDomains);
    if (cell.domainInventorySha256 !== inventoryDigest
        || cell.classSkillDomainInventorySha256 !== binding.classSkillDomainInventorySha256
        || cell.disposition !== expectedDisposition
        || cell.supportedDomainCount !== completeCount
        || cell.excludedDomainCount !== excludedCount) {
      fail('candidate-coverage cell summary/digest does not match the exact canonical class-skill inventory: '
        + cellKey, 'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_DIGEST_MISMATCH');
    }
    supportedDomains.sort((a, b) => a.domainId.localeCompare(b.domainId));
    summary.push({
      cellKey,
      disposition: expectedDisposition,
      declaredDomainCount: cell.domains.length,
      supportedDomainCount: completeCount,
      excludedDomainCount: excludedCount,
      supportedDomains,
      supportedSkillNamesByClass
    });
  }
  return summary;
}

function createReviveRecipientStateCoverageR489(projection) {
  const invalid = (code, message) => fail(message, code);
  const incomplete = message => invalid('R489_REVIVE_RECIPIENT_PROJECTION_INCOMPLETE',
    message || 'R489 requires a complete same-response R423 Revive recipient-state projection');
  const bindingError = message => invalid('R489_REVIVE_RECIPIENT_BINDING_INVALID',
    message || 'R489 Revive recipient projection has invalid actor, descriptor, roster or source bindings');
  const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  const projectionFields = [
    'schema', 'completeness', 'descriptorBindingSha256', 'responseIdentitySha256',
    'turnIdentitySha256', 'actorIdentitySha256', 'actorSide', 'actorSideSourcePath',
    'targetSide', 'targetSideSourcePath', 'targetCount', 'unresolvedFields', 'recipients', 'evidence'
  ].sort();
  if (!projection || typeof projection !== 'object' || Array.isArray(projection)
      || Object.keys(projection).sort().join('|') !== projectionFields.join('|')
      || projection.schema !== 'veyra.current_viewer_r244_revive_recipient_projection.r423.v2'
      || projection.completeness !== 'complete'
      || !Array.isArray(projection.unresolvedFields) || projection.unresolvedFields.length !== 0
      || !Array.isArray(projection.recipients) || projection.recipients.length === 0
      || projection.targetCount !== projection.recipients.length) {
    incomplete();
  }
  const actorSide = projection.actorSide;
  if (!['ally', 'enemy'].includes(actorSide)
      || projection.actorSideSourcePath !== 'turn.side'
      || projection.targetSide !== actorSide
      || projection.targetSideSourcePath !== 'teams.' + actorSide + '.players_by_num'
      || !isDigest(projection.responseIdentitySha256)
      || !isDigest(projection.turnIdentitySha256)
      || !isDigest(projection.actorIdentitySha256)
      || typeof projection.evidence !== 'string' || !projection.evidence.trim()) {
    bindingError();
  }
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  const descriptorBindingSha256 = digest(skillBook.skills?.Revive);
  if (!isDigest(descriptorBindingSha256)
      || projection.descriptorBindingSha256 !== descriptorBindingSha256) {
    bindingError('R489 Revive projection must bind the exact canonical data/skill_book.json descriptor digest');
  }

  const recipientFields = [
    'targetKey', 'hpSourceState', 'aliveSourceState', 'maxHpSourceState',
    'shieldSourceState', 'reviveShieldAmountSourceState', 'reviveShieldTurnsSourceState',
    'targetSide', 'targetSideSourcePath', 'sameSideAsActor'
  ].sort();
  const seen = new Set();
  const rows = [];
  let defeatedRecipientCount = 0;
  for (const recipient of projection.recipients) {
    if (!recipient || typeof recipient !== 'object' || Array.isArray(recipient)
        || Object.keys(recipient).sort().join('|') !== recipientFields.join('|')
        || !isDigest(recipient.targetKey) || seen.has(recipient.targetKey)
        || recipient.targetSide !== actorSide
        || recipient.targetSideSourcePath !== projection.targetSideSourcePath
        || recipient.sameSideAsActor !== true) {
      bindingError('R489 Revive projection rejects missing, duplicate, raw, or cross-side recipient identities');
    }
    seen.add(recipient.targetKey);
    if (!['number_zero', 'number_positive'].includes(recipient.hpSourceState)
        || !['boolean_true', 'boolean_false', 'number_zero', 'number_one'].includes(recipient.aliveSourceState)
        || recipient.maxHpSourceState !== 'number_positive'
        || !['number_zero', 'number_positive'].includes(recipient.shieldSourceState)
        || typeof recipient.reviveShieldAmountSourceState !== 'string'
        || !recipient.reviveShieldAmountSourceState
        || typeof recipient.reviveShieldTurnsSourceState !== 'string'
        || !recipient.reviveShieldTurnsSourceState) {
      incomplete('R489 Revive coverage cannot promote absent, null, malformed or non-JSON-number recipient states');
    }
    const defeated = recipient.sameSideAsActor === true
      && ['boolean_false', 'number_zero'].includes(recipient.aliveSourceState)
      && recipient.hpSourceState === 'number_zero';
    if (defeated) {
      defeatedRecipientCount += 1;
      if (!['number_zero', 'number_positive'].includes(recipient.reviveShieldAmountSourceState)
          || !['number_zero', 'number_positive'].includes(recipient.reviveShieldTurnsSourceState)) {
        incomplete('R489 Revive coverage requires typed prior amount and owner-turn clock on every defeated recipient');
      }
    }
    rows.push({
      targetKey: recipient.targetKey,
      hpSourceState: recipient.hpSourceState,
      aliveSourceState: recipient.aliveSourceState,
      maxHpSourceState: recipient.maxHpSourceState,
      shieldSourceState: recipient.shieldSourceState,
      reviveShieldAmountSourceState: recipient.reviveShieldAmountSourceState,
      reviveShieldTurnsSourceState: recipient.reviveShieldTurnsSourceState,
      descriptorBindingSha256,
      responseIdentitySha256: projection.responseIdentitySha256,
      turnIdentitySha256: projection.turnIdentitySha256,
      actorIdentitySha256: projection.actorIdentitySha256,
      actorSide,
      actorSideSourcePath: 'turn.side',
      targetSide: recipient.targetSide,
      targetSideSourcePath: recipient.targetSideSourcePath,
      sameSideAsActor: true
    });
  }
  if (defeatedRecipientCount === 0) {
    incomplete('R489 prior-Revive state coverage requires at least one defeated same-side recipient');
  }
  rows.sort((left, right) => left.targetKey.localeCompare(right.targetKey));
  const recipientSetSha256 = digest(rows);
  return {
    schema: 'veyra.r489.revive_recipient_state_coverage.v3',
    completeness: 'complete',
    descriptorBindingSha256,
    responseIdentitySha256: projection.responseIdentitySha256,
    turnIdentitySha256: projection.turnIdentitySha256,
    actorIdentitySha256: projection.actorIdentitySha256,
    actorSide,
    actorSideSourcePath: 'turn.side',
    targetCount: rows.length,
    recipientSetSha256,
    targets: rows.map(row => ({ ...row, recipientBindingSha256: recipientSetSha256 }))
  };
}

function validateReviveRecipientStateCoverage(domain, expected) {
  const coverage = domain.recipientStateCoverage;
  const invalid = () => fail('Revive requires the exact same-response, typed recipient-state set and descriptor bindings',
    'STAGE_D_CANDIDATE_COVERAGE_REVIVE_TARGET_STATE_INCOMPLETE');
  if (!coverage || coverage.schema !== 'veyra.r489.revive_recipient_state_coverage.v3'
      || coverage.completeness !== 'complete'
      || coverage.descriptorBindingSha256 !== expected.skillDescriptorSha256
      || typeof coverage.responseIdentitySha256 !== 'string' || !/^[a-f0-9]{64}$/.test(coverage.responseIdentitySha256)
      || typeof coverage.turnIdentitySha256 !== 'string' || !/^[a-f0-9]{64}$/.test(coverage.turnIdentitySha256)
      || typeof coverage.actorIdentitySha256 !== 'string' || !/^[a-f0-9]{64}$/.test(coverage.actorIdentitySha256)
      || !['ally', 'enemy'].includes(coverage.actorSide)
      || coverage.actorSideSourcePath !== 'turn.side'
      || !Array.isArray(coverage.targets) || coverage.targets.length === 0
      || coverage.targetCount !== coverage.targets.length
      || typeof coverage.recipientSetSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(coverage.recipientSetSha256)) {
    invalid();
  }
  const targetKeys = new Set();
  const targetRows = [];
  for (const target of coverage.targets) {
    if (!target || typeof target !== 'object' || Array.isArray(target)
        || typeof target.targetKey !== 'string' || !target.targetKey.trim()
        || targetKeys.has(target.targetKey)
        || !['number_zero', 'number_positive'].includes(target.hpSourceState)
        || !['boolean_true', 'boolean_false', 'number_zero', 'number_one'].includes(target.aliveSourceState)
        || target.maxHpSourceState !== 'number_positive'
        || !['number_zero', 'number_positive'].includes(target.shieldSourceState)
        || typeof target.reviveShieldAmountSourceState !== 'string'
        || !target.reviveShieldAmountSourceState
        || typeof target.reviveShieldTurnsSourceState !== 'string'
        || !target.reviveShieldTurnsSourceState
        || target.descriptorBindingSha256 !== expected.skillDescriptorSha256
        || target.responseIdentitySha256 !== coverage.responseIdentitySha256
        || target.turnIdentitySha256 !== coverage.turnIdentitySha256
        || target.actorIdentitySha256 !== coverage.actorIdentitySha256
        || target.actorSide !== coverage.actorSide
        || target.actorSideSourcePath !== coverage.actorSideSourcePath
        || !['ally', 'enemy'].includes(target.targetSide)
        || target.targetSideSourcePath !== 'teams.' + target.targetSide + '.players_by_num'
        || target.sameSideAsActor !== (target.targetSide === coverage.actorSide)
        || typeof target.recipientBindingSha256 !== 'string'
        || !/^[a-f0-9]{64}$/.test(target.recipientBindingSha256)) {
      invalid();
    }
    targetKeys.add(target.targetKey);
    const defeated = target.sameSideAsActor === true
      && ['boolean_false', 'number_zero'].includes(target.aliveSourceState)
      && target.hpSourceState === 'number_zero';
    if (defeated && (!['number_zero', 'number_positive'].includes(target.reviveShieldAmountSourceState)
        || !['number_zero', 'number_positive'].includes(target.reviveShieldTurnsSourceState))) invalid();
    targetRows.push({
      targetKey: target.targetKey,
      hpSourceState: target.hpSourceState,
      aliveSourceState: target.aliveSourceState,
      maxHpSourceState: target.maxHpSourceState,
      shieldSourceState: target.shieldSourceState,
      reviveShieldAmountSourceState: target.reviveShieldAmountSourceState,
      reviveShieldTurnsSourceState: target.reviveShieldTurnsSourceState,
      descriptorBindingSha256: target.descriptorBindingSha256,
      responseIdentitySha256: target.responseIdentitySha256,
      turnIdentitySha256: target.turnIdentitySha256,
      actorIdentitySha256: target.actorIdentitySha256,
      actorSide: target.actorSide,
      actorSideSourcePath: target.actorSideSourcePath,
      targetSide: target.targetSide,
      targetSideSourcePath: target.targetSideSourcePath,
      sameSideAsActor: target.sameSideAsActor,
      recipientBindingSha256: target.recipientBindingSha256
    });
  }
  targetRows.sort((a, b) => a.targetKey.localeCompare(b.targetKey));
  const recipientSetRows = targetRows.map(({ recipientBindingSha256, ...target }) => target);
  if (digest(recipientSetRows) !== coverage.recipientSetSha256
      || coverage.targets.some(target => target.recipientBindingSha256 !== coverage.recipientSetSha256)
      ) {
    invalid();
  }
  return {
    schema: coverage.schema,
    targetCount: coverage.targetCount,
    recipientSetSha256: coverage.recipientSetSha256,
    responseIdentitySha256: coverage.responseIdentitySha256,
    turnIdentitySha256: coverage.turnIdentitySha256,
    actorIdentitySha256: coverage.actorIdentitySha256,
    actorSide: coverage.actorSide,
    actorSideSourcePath: coverage.actorSideSourcePath,
    descriptorBindingSha256: coverage.descriptorBindingSha256,
    targets: targetRows
  };
}

async function validateCandidateCoverageReceiptR489(api = require(BUNDLE_PATH),
  receiptPath = DEFAULT_CANDIDATE_COVERAGE_RECEIPT_PATH, {
    fetchImpl = globalThis.fetch,
    githubToken = process.env.GITHUB_TOKEN
  } = {}) {
  if (!fs.existsSync(receiptPath)) {
    fail('peer-reviewed #489 candidate-coverage receipt is missing: '
      + path.relative(ROOT, receiptPath), 'STAGE_D_CANDIDATE_COVERAGE_RECEIPT_MISSING');
  }
  let receipt;
  try {
    receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
  } catch {
    fail('candidate-coverage receipt is not valid JSON',
      'STAGE_D_CANDIDATE_COVERAGE_RECEIPT_INVALID_JSON');
  }
  const binding = createCandidateCoverageBinding(api);
  if (!receipt || receipt.schema !== CANDIDATE_COVERAGE_SCHEMA || receipt.version !== 1
      || receipt.status !== 'accepted'
      || receipt.scope !== CANDIDATE_COVERAGE_SCOPE
      || receipt.coverageMode !== 'complete_declared_domain_inventory_with_explicit_exclusions'
      || receipt.candidateCompletenessMode !== 'complete_declared_class_skill_domain_inventory'
      || receipt.claim !== 'complete_for_all_declared_training_domains'
      || stable(receipt.binding) !== stable(binding)) {
    fail('candidate-coverage receipt is draft, diagnostic-only, or bound to a different Stage D/provider/source identity',
      'STAGE_D_CANDIDATE_COVERAGE_BINDING_MISMATCH');
  }
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  const cellSummary = validateCandidateCoverageDomains(receipt, binding, skillBook);
  const receiptPayload = { ...receipt };
  delete receiptPayload.receiptSha256;
  delete receiptPayload.approval;
  const computedReceiptSha256 = digest(receiptPayload);
  if (receipt.receiptSha256 !== computedReceiptSha256) {
    fail('candidate-coverage receipt digest does not match its immutable contents',
      'STAGE_D_CANDIDATE_COVERAGE_DIGEST_MISMATCH');
  }
  const approval = receipt.approval;
  if (!approval || approval.issueNumber !== 489 || approval.decision !== 'ACCEPTED'
      || approval.scope !== CANDIDATE_COVERAGE_APPROVAL_SCOPE
      || !isProjectReviewerLogin(approval.reviewerLogin)
      || approval.reviewedReceiptSha256 !== receipt.receiptSha256
      || approval.reviewedStageDIdentitySha256 !== binding.stageDLockIdentitySha256
      || approval.reviewedStageDProtocolSha256 !== binding.stageDProtocolSha256
      || approval.reviewedLegalActionProviderId !== binding.legalActionProvider.id
      || approval.reviewedLegalActionProviderConfigSha256 !== binding.legalActionProvider.configSha256
      || approval.reviewedProviderSourceIdentitySha256 !== binding.legalActionProvider.sourceIdentitySha256
      || approval.reviewedSeedManifestSha256 !== binding.r557.seedManifestSha256
      || approval.reviewedClassSkillDomainInventorySha256 !== binding.classSkillDomainInventorySha256
      || approval.reviewedCoverageTestIdentitySha256 !== binding.coverageTestIdentitySha256
      || stable(approval.reviewedCellKeys) !== stable(binding.cellKeys)
      || approval.reviewedClassSkillDomainCount !== binding.classSkillDomains.length
      || typeof approval.acceptedAt !== 'string' || !Number.isFinite(Date.parse(approval.acceptedAt))) {
    fail('candidate-coverage receipt lacks independent #489 acceptance bound to its exact digest and runner scope',
      'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_MISSING');
  }
  const verifiedApproval = await verifyCandidateCoverageAcceptanceEvidence(
    approval, binding, receipt.receiptSha256, { fetchImpl, githubToken }
  );
  return Object.freeze({
    schema: receipt.schema,
    scope: receipt.scope,
    coverageMode: receipt.coverageMode,
    receiptSha256: receipt.receiptSha256,
    binding,
    approval: verifiedApproval,
    cells: cellSummary.map(cell => ({ ...cell, receiptSha256: receipt.receiptSha256 }))
  });
}

async function loadCandidateCoverageForDevelopment(api = require(BUNDLE_PATH),
  receiptPath = DEFAULT_CANDIDATE_COVERAGE_RECEIPT_PATH, verificationOptions = {}) {
  // An absent R509 receipt does not stop development WPR or known-subset
  // action-value experiments. Such runs remain explicitly unqualified.
  // A present but invalid/stale receipt is an error, never silently downgraded.
  if (!fs.existsSync(receiptPath)) return null;
  return validateCandidateCoverageReceiptR489(api, receiptPath, verificationOptions);
}

function buildTrainingOnlyRootBundle(populationContracts, trainingSeedRows = null) {
  const Stack = trainingModules();
  const RootSource = Stack.RootSource;
  const version = ROOT_GENERATOR_VERSION;
  const config = RootSource.getRootGeneratorConfig(version);
  const configSha256 = RootSource.getRootGeneratorConfigSha256(version);
  const seedManifestSha256 = RootSource.getSeedManifestSha256(version);
  const sourceTrainingRows = trainingSeedRows || readTrainingSeedRows(RootSource);
  const trainingSeeds = sourceTrainingRows.seeds;
  const seedInventory = sourceTrainingRows.seedInventory;
  if (trainingSeeds.length !== TRAINING_ROOT_COUNT) {
    fail('Pinned ' + ROOT_GENERATOR_VERSION + ' manifest must contain exactly '
      + TRAINING_ROOT_COUNT + ' training seeds', 'STAGE_D_TRAINING_SEED_COUNT_INVALID');
  }
  const expectedKeys = POPULATIONS.flatMap(populationId => MODES.map(matchMode => populationId + '::' + matchMode));
  const contractsByCell = new Map(populationContracts.map(descriptor => [
    descriptor.contract.populationId + '::' + descriptor.contract.matchMode, descriptor
  ]));
  if (contractsByCell.size !== expectedKeys.length || expectedKeys.some(key => !contractsByCell.has(key))) {
    fail('R419 population/mode contract matrix is incomplete or duplicated', 'STAGE_D_R419_CELL_MATRIX_INVALID');
  }

  // R557 owns seed, source-root and population-root generation. Its all-splits
  // manifest builder has no partition filter, so compose the same canonical
  // receipt envelope from the existing R557 APIs over training seeds only.
  const sourceRoots = trainingSeeds.map(seed => RootSource.generateSourceRoot(seed.seedId, {
    rootGeneratorVersion: version,
    ...(IS_R557_V4 ? { seedInventory } : {})
  }));
  if (sourceRoots.some(root => root.seedEntry.splitPartition !== TRAINING_SPLIT)) {
    fail('R557 source generator returned a root outside training', 'STAGE_D_LATER_SPLIT_ROOT_PRESENT');
  }

  const cellScenarios = {};
  const cells = [];
  for (const key of expectedKeys) {
    const descriptor = contractsByCell.get(key);
    const scenarios = sourceRoots.map(root => RootSource.generatePopulationRoot({
      seedId: root.seedEntry.seedId,
      populationContract: descriptor,
      rootGeneratorVersion: version,
      ...(IS_R557_V4 ? { seedInventory } : {})
    }));
    if (scenarios.some(scenario => scenario.splitPartition !== TRAINING_SPLIT)) {
      fail('R557 population projection returned a root outside training', 'STAGE_D_LATER_SPLIT_ROOT_PRESENT');
    }
    cellScenarios[key] = scenarios;
    const roots = scenarios.map(scenario => ({
      sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
      clusterId: scenario.initialStateCluster,
      initialStateSha256: scenario.initialStateSha256,
      sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
      populationRootReceiptSha256: scenario.populationRootReceiptSha256,
      sourceRootReceipt: scenario.sourceRootReceipt,
      populationRootReceipt: scenario.populationRootReceipt,
      // Preserve the exact training-time projection needed for receipt-only
      // selection validation. The selection workflow must not regenerate roots
      // to reconstruct a blocked pair's initial state or scenario identity.
      scenarioId: scenario.scenarioId,
      initialActorId: scenario.initialActorId,
      initiativeOrder: scenario.initiativeOrder,
      initiativeOrderSha256: LearningDigest(Stack, scenario.initiativeOrder),
      randomSeed: scenario.randomSeed,
      initialStateSnapshot: scenario.initialState,
      syntheticOnly: scenario.syntheticOnly === true,
      sourceEvidenceSha256: scenario.syntheticOnly === true
        ? null : String(scenario.sourceEvidenceSha256 || '').toLowerCase()
    })).sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
    cells.push({
      populationId: descriptor.contract.populationId,
      matchMode: descriptor.contract.matchMode,
      populationContractSha256: descriptor.sha256,
      roots
    });
  }

  const splitCore = {
    trainingClusters: sourceRoots.map(root => root.clusterId).sort(),
    modelSelectionClusters: [],
    calibrationClusters: [],
    finalTestClusters: []
  };
  const splitManifest = Object.freeze({ ...splitCore, sha256: LearningDigest(Stack, splitCore) });
  const sourceRootRegistry = sourceRoots.map(root => ({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    clusterId: root.clusterId,
    sourceRootReceiptSha256: root.sourceRootReceipt.sha256
  })).sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  const sourceRootReceiptRegistrySha256 = LearningDigest(Stack, sourceRootRegistry);
  const populationRootReceiptRegistry = cells.flatMap(cell => cell.roots.map(root => ({
    cellKey: cell.populationId + '::' + cell.matchMode,
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    populationRootReceiptSha256: root.populationRootReceiptSha256,
    initialStateSha256: root.initialStateSha256
  }))).sort((a, b) => (a.cellKey + '::' + a.sourceRootIdentitySha256)
    .localeCompare(b.cellKey + '::' + b.sourceRootIdentitySha256));
  const populationRootReceiptRegistrySha256 = LearningDigest(Stack, populationRootReceiptRegistry);
  const sortedCells = cells.sort((a, b) =>
    (a.populationId + '::' + a.matchMode).localeCompare(b.populationId + '::' + b.matchMode));
  const populationMatrixSha256 = LearningDigest(Stack, sortedCells.map(cell => ({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContractSha256: cell.populationContractSha256
  })));
  const source = {
    simulatorVersion: Stack.Counterfactual.SIMULATION_VERSION,
    rootGeneratorId: config.rootGeneratorId,
    rootGeneratorVersion: config.rootGeneratorVersion,
    rootGeneratorConfigSha256: configSha256,
    seedManifestSha256,
    sourceRootRegistrySha256: sourceRootReceiptRegistrySha256
  };
  const manifestCore = {
    schema: RootSource.ROOT_CLUSTER_MANIFEST_SCHEMA,
    splitPartitionScope: TRAINING_SPLIT,
    source: { ...source, splitPartitionScope: TRAINING_SPLIT },
    populationMatrixSha256,
    cells: sortedCells,
    splitManifest
  };
  const rootClusterManifest = Object.freeze({
    ...manifestCore,
    sha256: LearningDigest(Stack, manifestCore)
  });
  for (const key of Object.keys(cellScenarios)) {
    cellScenarios[key] = cellScenarios[key].map(scenario => Object.freeze({
      ...scenario,
      rootClusterManifestSha256: rootClusterManifest.sha256
    }));
  }
  const summary = Object.freeze({
    sourceRootCount: sourceRoots.length,
    populationCellCount: sortedCells.length,
    populationScenarioCount: sortedCells.length * sourceRoots.length,
    rootsPerSplit: { training: TRAINING_ROOT_COUNT, modelSelection: 0, calibration: 0, finalTest: 0 },
    rootGeneratorVersion: version,
    splitPartitionScope: TRAINING_SPLIT,
    sourceDomain: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    sourceDomainAuthenticated: false,
    qualificationEligible: false,
    productionSubmissionQualified: false
  });
  return {
    rootClusterManifest,
    seedManifestSha256,
    sourceRootRegistry,
    sourceRootReceiptRegistrySha256,
    populationRootReceiptRegistry,
    populationRootReceiptRegistrySha256,
    cellScenarios,
    trainingSeeds: trainingSeeds.map(row => ({ seedId: row.seedId, seed: row.seed })),
    summary
  };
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
    'candidate_resource_transition_state_known',
    'candidate_resource_transition_state_missing',
    'candidate_resource_transition_state_explicit_null',
    'candidate_resource_transition_state_own_data_valid',
    'candidate_resource_transition_state_inherited',
    'candidate_resource_transition_state_accessor',
    'candidate_resource_transition_state_malformed',
    'candidate_resource_transition_state_reflection_failed',
    'candidate_resource_transition_known', 'candidate_resource_transition_present',
    'candidate_resource_transition_preview_blocked_by_actor_state',
    'candidate_resource_transition_delta_known', 'candidate_resource_transition_delta',
    'candidate_resource_transition_max_known', 'candidate_resource_transition_max',
    'candidate_resource_transition_consumed_before_gain_known',
    'candidate_resource_transition_consumed_before_gain',
    'candidate_resource_transition_gain_allowed_known', 'candidate_resource_transition_gain_allowed',
    'candidate_resource_transition_requested_gain_known', 'candidate_resource_transition_requested_gain',
    'candidate_resource_transition_applied_gain_known', 'candidate_resource_transition_applied_gain',
    'candidate_target_known', 'candidate_target_count_known', 'candidate_kind_known',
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
  const resourceTransitionActor = actor && actor.side === 'self' ? actor : null;
  let actorResourceSnapshot = null;
  let actorResourceSnapshotAttempted = false;
  if (actor && actor.side === 'self') {
    const hp = numeric(actor.public?.hp);
    const maxHp = numeric(actor.public?.maxHP);
    const shield = numeric(actor.public?.shield);
    const tokens = numeric(actor.public?.tokens);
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
    // Resource state is populated below from the same read set as a valid
    // candidate transition preview, or from one standalone reducer snapshot.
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

  // Read the source disposition retained by the trusted observation
  // WeakMap. For direct helper callers without a projected candidate, the
  // same descriptor-only inspector classifies the candidate; a caller field
  // named resourceTransitionState is never used as evidence.
  const StrategicObservation = trainingModules().StrategicObservation;
  const transitionDispositionNames = [
    'missing', 'explicit_null', 'own_data_valid',
    'inherited', 'accessor', 'malformed', 'reflection_failed'
  ];
  const sourceTransitionDisposition =
    StrategicObservation.getActorObservableResourceTransitionDisposition(candidate);
  // Unknown producer values are normalized without mutating the source result;
  // the fallback stays executable even across a feature/selector version skew.
  const transitionDisposition = transitionDispositionNames.includes(sourceTransitionDisposition)
    ? sourceTransitionDisposition : 'malformed';
  const setTransitionDisposition = disposition => {
    values.candidate_resource_transition_state_known = 1;
    for (const name of transitionDispositionNames) {
      values['candidate_resource_transition_state_' + name] =
        name === disposition ? 1 : 0;
    }
    values.candidate_resource_transition_known =
      ['explicit_null', 'own_data_valid', 'malformed'].includes(disposition) ? 1 : 0;
    values.candidate_resource_transition_present =
      ['own_data_valid', 'malformed', 'accessor', 'inherited'].includes(disposition) ? 1 : 0;
  };
  setTransitionDisposition(transitionDisposition);

  if (transitionDisposition === 'explicit_null') {
    values.candidate_resource_transition_delta_known = 1;
    values.candidate_resource_transition_delta = 0;
  } else if (transitionDisposition === 'own_data_valid') {
    const transitionDescriptor = Object.getOwnPropertyDescriptor(candidate, 'resourceTransition');
    if (!transitionDescriptor
        || !Object.prototype.hasOwnProperty.call(transitionDescriptor, 'value')
        || transitionDescriptor.value == null) {
      setTransitionDisposition('malformed');
    } else if (!resourceTransitionActor) {
      values.candidate_resource_transition_preview_blocked_by_actor_state = 1;
    } else {
      let safeTransition;
      try {
        safeTransition = trainingModules().AdvancedResource.snapshotResourceTransition(
          transitionDescriptor.value
        );
      } catch (error) {
        const reason = ['accessor', 'inherited', 'reflection_failed'].includes(error?.reason)
          ? error.reason : 'malformed';
        setTransitionDisposition(reason);
        safeTransition = null;
      }
      if (safeTransition !== null) {
        const formulaDescriptor = Object.getOwnPropertyDescriptor(safeTransition, 'formula');
        const formulaTransition = !!formulaDescriptor
          && Object.prototype.hasOwnProperty.call(formulaDescriptor, 'value')
          && !!formulaDescriptor.value;
        const gainOnlyIfAliveDescriptor =
          Object.getOwnPropertyDescriptor(safeTransition, 'gainOnlyIfAlive');
        const gainOnlyIfAlive = !gainOnlyIfAliveDescriptor
          || !Object.prototype.hasOwnProperty.call(gainOnlyIfAliveDescriptor, 'value')
          || gainOnlyIfAliveDescriptor.value !== false;
        const requiresAliveKnown = !formulaTransition && gainOnlyIfAlive;
        let actorAliveKnown = !requiresAliveKnown;
        if (requiresAliveKnown) {
          try {
            const aliveDescriptor = Object.getOwnPropertyDescriptor(
              resourceTransitionActor.public, 'alive'
            );
            actorAliveKnown = !!aliveDescriptor
              && Object.prototype.hasOwnProperty.call(aliveDescriptor, 'value')
              && typeof aliveDescriptor.value === 'boolean';
          } catch (_aliveDescriptorError) {
            actorAliveKnown = false;
          }
        }
        if (!actorAliveKnown) {
          values.candidate_resource_transition_preview_blocked_by_actor_state = 1;
        } else {
          try {
            actorResourceSnapshotAttempted = true;
            const preview = trainingModules().AdvancedResource.previewResourceTransition(
              resourceTransitionActor.public, safeTransition
            );
            if (preview) {
              actorResourceSnapshot = { value: preview.before, max: preview.max };
              values.candidate_resource_transition_delta_known = 1;
              values.candidate_resource_transition_delta = preview.delta;
              values.candidate_resource_transition_max_known = 1;
              values.candidate_resource_transition_max = preview.max;
              if (typeof preview.consumedBeforeGain === 'boolean') {
                values.candidate_resource_transition_consumed_before_gain_known = 1;
                values.candidate_resource_transition_consumed_before_gain =
                  preview.consumedBeforeGain ? 1 : 0;
              }
              if (typeof preview.gainAllowed === 'boolean') {
                values.candidate_resource_transition_gain_allowed_known = 1;
                values.candidate_resource_transition_gain_allowed = preview.gainAllowed ? 1 : 0;
              }
              if (typeof preview.requestedGain === 'number') {
                values.candidate_resource_transition_requested_gain_known = 1;
                values.candidate_resource_transition_requested_gain = preview.requestedGain;
              }
              if (typeof preview.appliedGain === 'number') {
                values.candidate_resource_transition_applied_gain_known = 1;
                values.candidate_resource_transition_applied_gain = preview.appliedGain;
              }
            }
          } catch (error) {
            // Actor-ledger unknownness/conflicts block a valid transition
            // preview; malformed formulas/operands stay in a separate class.
            const actorResourceFields = [
              'resource', 'advancedResource', 'advanced_resource',
              'resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max',
              'sourceFieldStates', 'sourceFieldStates.advanced_resource',
              'sourceFieldStates.advanced_resource_max', 'alive'
            ];
            const actorSourceReadSetRejected =
              error?.code === 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID'
              && ['source_changed_during_snapshot', 'snapshot_read_set_limit'].includes(error?.reason)
              && actorResourceFields.includes(error?.field);
            if (error?.code === 'RESOURCE_STATE_UNKNOWN'
                || error?.code === 'RESOURCE_STATE_ALIAS_CONFLICT'
                || actorSourceReadSetRejected) {
              values.candidate_resource_transition_preview_blocked_by_actor_state = 1;
            } else {
              // The transition operands can be malformed independently of
              // the actor's own resource ledger. In that case keep the useful
              // actor resource feature from one standalone reducer snapshot.
              actorResourceSnapshotAttempted = false;
              setTransitionDisposition('malformed');
            }
          }
        }
      }
    }
  }
  // Candidate action effects and actor resource fraction must describe the
  // same decision-time snapshot. A successful transition preview already
  // carries the actor's before/max values from its combined read set; do not
  // re-read those aliases and risk pairing a different state with the preview.
  // When no preview was attempted, use one standalone Engine reducer snapshot.
  if (resourceTransitionActor && !actorResourceSnapshotAttempted) {
    try {
      actorResourceSnapshot = trainingModules().AdvancedResource.readAdvancedResource(
        resourceTransitionActor.public
      );
    } catch (_unknownResourceState) {
      // Preserve unknownness for absent, malformed or conflicting aliases.
    }
  }
  if (actorResourceSnapshot && typeof actorResourceSnapshot.value === 'number'
      && Number.isFinite(actorResourceSnapshot.value)
      && typeof actorResourceSnapshot.max === 'number'
      && Number.isFinite(actorResourceSnapshot.max) && actorResourceSnapshot.max > 0) {
    values.actor_resource_known = 1;
    values.actor_resource_fraction = Math.max(
      0, Math.min(1, actorResourceSnapshot.value / actorResourceSnapshot.max)
    );
  }

  const targets = [];
  if (typeof candidate.target === 'string') targets.push(candidate.target);
  if (Array.isArray(candidate.targets)) targets.push(...candidate.targets.filter(value => typeof value === 'string'));
  const hasTargetEvidence = typeof candidate.target === 'string'
    || Array.isArray(candidate.targets)
    || Number.isSafeInteger(candidate.targetCount);
  values.candidate_target_known = hasTargetEvidence ? 1 : 0;
  const explicitTargetCount = numeric(candidate.targetCount);
  values.candidate_target_count_known = explicitTargetCount !== null || targets.length > 0 ? 1 : 0;
  values.candidate_target_count = explicitTargetCount ?? targets.length;
  values.candidate_target_is_self = targets.some(ref => ref.startsWith('self:')) ? 1 : 0;
  values.candidate_target_is_opponent = targets.some(ref => ref.startsWith('opponent:')) ? 1 : 0;
  const kindKnown = typeof candidate.kind === 'string' && candidate.kind.trim() !== '';
  values.candidate_kind_known = kindKnown ? 1 : 0;
  const kind = kindKnown ? candidate.kind.toLowerCase() : '';
  values.candidate_kind_attack = ['attack', 'atk', 'skill'].includes(kind) ? 1 : 0;
  values.candidate_kind_heal = kind === 'heal' ? 1 : 0;
  values.candidate_kind_revive = kind === 'revive' ? 1 : 0;
  values.candidate_kind_support = kind === 'support' ? 1 : 0;
  values.candidate_kind_other = kindKnown && values.candidate_kind_attack + values.candidate_kind_heal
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
function buildLoadoutManifests(api, provider, scenario, coverageCell = null,
  { allowKnownSubsetDiagnostic = false } = {}) {
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  const factory = provider.actorLoadoutManifestFactory;
  if (!allowKnownSubsetDiagnostic && (!coverageCell || typeof coverageCell.cellKey !== 'string'
      || !coverageCell.supportedSkillNamesByClass)) {
    fail('production loadout manifests require an accepted R489 cell scope',
      'STAGE_D_CANDIDATE_COVERAGE_LOADOUT_SCOPE_MISSING');
  }
  return scenario.initialState.map(unit => {
    const canonicalKit = skillBook.kits?.[unit.class];
    if (!Array.isArray(canonicalKit) || canonicalKit.length === 0) {
      fail('R557 roster class has no canonical reference kit', 'STAGE_D_LOADOUT_KIT_MISSING');
    }
    const skillNames = allowKnownSubsetDiagnostic
      ? canonicalKit.slice()
      : coverageCell.supportedSkillNamesByClass[String(unit.class)];
    if (!Array.isArray(skillNames) || skillNames.length === 0
        || new Set(skillNames).size !== skillNames.length
        || skillNames.some(name => !canonicalKit.includes(name))) {
      fail('accepted R489 scope must provide a nonempty canonical subset for every roster class; full-kit fallback is forbidden',
        'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST');
    }
    return factory({
      actorId: String(unit.id),
      className: String(unit.class),
      side: String(unit.side),
      mode: scenario.matchMode,
      scenarioId: scenario.scenarioId,
      initialStateCluster: scenario.initialStateCluster,
      seed: scenario.randomSeed,
      skillNames: skillNames.slice().sort(),
      assumption: allowKnownSubsetDiagnostic
        ? 'PR-only known_subset_diagnostic from canonical reference kit; not candidate-completeness evidence and never a protected training allowlist.'
        : 'Only the explicitly supported class-skill subset in accepted R489 receipt '
          + coverageCell.receiptSha256 + ' for cell ' + coverageCell.cellKey
          + '; no canonical full-kit fallback and no authenticated current-player inventory claim.'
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
function createCoverageBoundLegalActionsProvider(rawLegalActionsProvider, coverageCell) {
  const COVERAGE_ERROR = 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST';
  const PROVIDER_ERROR = 'STAGE_D_CANDIDATE_COVERAGE_RUNTIME_PROVIDER_INCOMPLETE';
  const MAX_ROSTER_SLOTS = 64;
  const MAX_CLASS_SKILLS = 256;
  const MAX_LEGAL_ACTIONS = 4096;

  const failCoverage = message => fail(message, COVERAGE_ERROR);
  const failProvider = message => fail(message, PROVIDER_ERROR);
  const readOwnDataDescriptor = (target, key, failure, message, optional = false) => {
    if (!target || (typeof target !== 'object' && typeof target !== 'function')) {
      if (optional) return null;
      failure(message);
    }
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(target, key);
    } catch (_reflectionError) {
      failure(message);
    }
    if (!descriptor) {
      if (optional) return null;
      failure(message);
    }
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) failure(message);
    return descriptor;
  };
  const readBoundedArrayLength = (value, maximum, minimum, failure, label) => {
    let isArray;
    try {
      isArray = Array.isArray(value);
    } catch (_reflectionError) {
      failure(label + ' array identity could not be inspected');
    }
    if (!isArray) failure(label + ' must be an array');
    const lengthDescriptor = readOwnDataDescriptor(
      value, 'length', failure, label + ' length must be an inspectable own data property'
    );
    const length = lengthDescriptor.value;
    if (!Number.isSafeInteger(length) || length < minimum || length > maximum) {
      failure(label + ' length is outside its safe bounded range');
    }
    return length;
  };

  if (typeof rawLegalActionsProvider !== 'function'
      || !coverageCell || typeof coverageCell !== 'object') {
    failCoverage('accepted R489 coverage scope is not bound to a legal-action provider');
  }
  const scopesDescriptor = readOwnDataDescriptor(
    coverageCell, 'supportedSkillNamesByClass', failCoverage,
    'accepted R489 cell has no inspectable own class-skill allowlist'
  );
  const supportedSkillNamesByClass = scopesDescriptor.value;
  let scopesAreArray;
  try {
    scopesAreArray = Array.isArray(supportedSkillNamesByClass);
  } catch (_reflectionError) {
    scopesAreArray = true;
  }
  if (!supportedSkillNamesByClass || typeof supportedSkillNamesByClass !== 'object'
      || scopesAreArray) {
    failCoverage('accepted R489 cell has no inspectable own class-skill allowlist');
  }

  return (roster, actorId, context = {}) => {
    if (typeof actorId !== 'string' && !(typeof actorId === 'number' && Number.isSafeInteger(actorId))) {
      failCoverage('current R173 actor ID must be a primitive string or safe integer');
    }
    const actorIdKey = String(actorId);
    const rosterLength = readBoundedArrayLength(
      roster, MAX_ROSTER_SLOTS, 0, failProvider, 'current R173 roster'
    );
    let actor = null;
    for (let index = 0; index < rosterLength; index += 1) {
      const unitDescriptor = readOwnDataDescriptor(
        roster, String(index), failProvider,
        'current R173 roster contains an uninspectable or sparse unit slot'
      );
      const unit = unitDescriptor.value;
      const idDescriptor = readOwnDataDescriptor(
        unit, 'id', failProvider, 'current R173 roster unit has no inspectable own ID', true
      );
      if (!idDescriptor) continue;
      const unitId = idDescriptor.value;
      if (typeof unitId !== 'string'
          && !(typeof unitId === 'number' && Number.isSafeInteger(unitId))) continue;
      if (String(unitId) === actorIdKey) {
        if (actor !== null) failCoverage('current R173 actor ID is ambiguous in the roster');
        actor = unit;
      }
    }
    const classDescriptor = readOwnDataDescriptor(
      actor, 'class', failCoverage,
      'current R173 actor has no own, inspectable class identity for its accepted skill allowlist'
    );
    if (typeof classDescriptor.value !== 'string' || classDescriptor.value.length === 0) {
      failCoverage('current R173 actor has no own, inspectable class identity for its accepted skill allowlist');
    }
    const allowedDescriptor = readOwnDataDescriptor(
      supportedSkillNamesByClass, classDescriptor.value, failCoverage,
      'current R173 actor has no own accepted class-skill allowlist: ' + classDescriptor.value
    );
    const allowed = allowedDescriptor.value;
    const allowedLength = readBoundedArrayLength(
      allowed, MAX_CLASS_SKILLS, 1, failCoverage, 'accepted R489 class-skill allowlist'
    );
    const allowedSet = new Set();
    for (let index = 0; index < allowedLength; index += 1) {
      const skillDescriptor = readOwnDataDescriptor(
        allowed, String(index), failCoverage,
        'accepted R489 class-skill allowlist must be dense own data slots'
      );
      const skillName = skillDescriptor.value;
      if (typeof skillName !== 'string' || skillName.length === 0 || allowedSet.has(skillName)) {
        failCoverage('accepted R489 class-skill allowlist must be a dense, unique set of nonempty skill names');
      }
      allowedSet.add(skillName);
    }

    const result = rawLegalActionsProvider(roster, actorId, context);
    if (!result || typeof result !== 'object') {
      failProvider('R550 candidate provider did not return a complete structured action set');
    }
    const completeDescriptor = readOwnDataDescriptor(
      result, 'complete', failProvider,
      'R550 candidate provider completeness must be an own data property'
    );
    if (completeDescriptor.value !== true) {
      failProvider('R550 candidate provider did not return a complete structured action set');
    }
    const actionsDescriptor = readOwnDataDescriptor(
      result, 'actions', failProvider,
      'R550 candidate action array must be an own data property'
    );
    const actions = actionsDescriptor.value;
    const actionCount = readBoundedArrayLength(
      actions, MAX_LEGAL_ACTIONS, 0, failProvider, 'R550 candidate action set'
    );

    const readActionSkillName = action => {
      const actionSkillDescriptor = readOwnDataDescriptor(
        action, 'skill', failProvider,
        'R550 candidate action skill metadata must be own data properties', true
      );
      let actionSkillName;
      let actionSkillNameResolved = false;
      if (actionSkillDescriptor) {
        const skillValue = actionSkillDescriptor.value;
        if (typeof skillValue === 'string') {
          actionSkillName = skillValue;
          actionSkillNameResolved = true;
        } else if (skillValue && (typeof skillValue === 'object' || typeof skillValue === 'function')) {
          const skillNameDescriptor = readOwnDataDescriptor(
            skillValue, 'name', failProvider,
            'R550 candidate skill name must be an own data property', true
          );
          if (skillNameDescriptor && typeof skillNameDescriptor.value === 'string') {
            actionSkillName = skillNameDescriptor.value;
            actionSkillNameResolved = true;
          }
        }
      }
      if (!actionSkillNameResolved) {
        const fallbackDescriptor = readOwnDataDescriptor(
          action, 'skillName', failProvider,
          'R550 candidate skillName must be an own data property', true
        );
        if (fallbackDescriptor && typeof fallbackDescriptor.value === 'string') {
          actionSkillName = fallbackDescriptor.value;
          actionSkillNameResolved = true;
        }
      }
      return actionSkillNameResolved ? actionSkillName : null;
    };

    for (let index = 0; index < actionCount; index += 1) {
      const actionDescriptor = readOwnDataDescriptor(
        actions, String(index), failProvider,
        'R550 candidate result contains an uninspectable or sparse action slot'
      );
      const actionSkillName = readActionSkillName(actionDescriptor.value);
      if (!actionSkillName || !allowedSet.has(actionSkillName)) {
        fail('R550 emitted an action outside the exact accepted class-skill allowlist: '
          + String(actionSkillName), 'STAGE_D_CANDIDATE_COVERAGE_RUNTIME_SKILL_LEAK');
      }
    }
    return result;
  };
}
function makeScenarioBinding(Stack, scenario, mode, manifests) {
  const initialActor = scenario.initialState.find(unit =>
    String(unit.id) === String(scenario.initialActorId));
  if (!initialActor) fail('R557 scenario initial actor is missing from its roster', 'STAGE_D_INITIAL_ACTOR_MISSING');
  const sideOrder = String(initialActor.side) === 'ally'
    ? ['ally', 'enemy'] : ['enemy', 'ally'];
  const initialTurnOrder = Stack.TurnScheduler.buildInterleavedTurnOrder(
    scenario.initialState,
    { sideOrder, positionField: 'position' }
  );
  const initialCycleEligibleActorIds = initialTurnOrder.filter(actorId => {
    const unit = scenario.initialState.find(row => String(row.id) === String(actorId));
    return unit?.alive === true && Number(unit.hp) > 0;
  }).map(String);
  return Object.freeze({
    scenarioId: String(scenario.scenarioId),
    initialStateCluster: String(scenario.initialStateCluster),
    seed: scenario.randomSeed,
    mode,
    sideOrder,
    initialCycleEligibleActorIds,
    positionField: 'position',
    offlineActorLoadoutManifests: manifests
  });
}

function prepareTrainingRunInputsInternal(api = require(BUNDLE_PATH), candidateCoverage = null,
  { allowKnownSubsetDiagnostic = false } = {}) {
  if (!allowKnownSubsetDiagnostic) {
    if (!candidateCoverage || candidateCoverage.scope !== CANDIDATE_COVERAGE_SCOPE
        || typeof candidateCoverage.receiptSha256 !== 'string'
        || !Array.isArray(candidateCoverage.cells) || candidateCoverage.cells.length !== POPULATIONS.length * MODES.length) {
      fail('protected R557 preparation requires a validated accepted #489 candidate-coverage receipt',
        'STAGE_D_CANDIDATE_COVERAGE_NOT_VALIDATED');
    }
  } else if (candidateCoverage != null) {
    fail('known-subset development cannot be mixed with an accepted candidate-completeness receipt',
      'STAGE_D_CANDIDATE_COVERAGE_DIAGNOSTIC_MIXED_WITH_ACCEPTANCE');
  }
  const coverageByCell = new Map((candidateCoverage?.cells || []).map(cell => [cell.cellKey, cell]));
  const Stack = trainingModules();
  const RootSource = Stack.RootSource;
  const trainingSeedRows = readTrainingSeedRows(RootSource);
  const trainingSeeds = trainingSeedRows.seeds;
  const contracts = [];
  const policyByCell = new Map();
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const key = populationId + '::' + matchMode;
      const policies = makeCellPolicies(populationId, matchMode);
      const descriptor = makePopulationContract(populationId, matchMode, policies);
      contracts.push(descriptor);
      policyByCell.set(key, policies);
    }
  }
  const bundle = buildTrainingOnlyRootBundle(contracts, trainingSeedRows);
  const rootsPerSplit = bundle.rootClusterManifest.splitManifest;
  if (bundle.summary.sourceRootCount !== TRAINING_ROOT_COUNT
      || bundle.summary.rootsPerSplit.training !== TRAINING_ROOT_COUNT
      || bundle.summary.rootsPerSplit.modelSelection !== 0
      || bundle.summary.rootsPerSplit.calibration !== 0
      || bundle.summary.rootsPerSplit.finalTest !== 0
      || rootsPerSplit.trainingClusters.length !== TRAINING_ROOT_COUNT
      || rootsPerSplit.modelSelectionClusters.length !== 0
      || rootsPerSplit.calibrationClusters.length !== 0
      || rootsPerSplit.finalTestClusters.length !== 0) {
    fail('Training-only R557 manifest unexpectedly materialized a later split root', 'STAGE_D_LATER_SPLIT_ROOT_PRESENT');
  }
  const preparedCells = [];
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const key = populationId + '::' + matchMode;
      const scenarios = bundle.cellScenarios[key];
      const coverageCell = allowKnownSubsetDiagnostic ? null : coverageByCell.get(key);
      if (!allowKnownSubsetDiagnostic && (!coverageCell || coverageCell.cellKey !== key)) {
        fail('accepted R489 receipt is missing the exact population/mode cell scope: ' + key,
          'STAGE_D_CANDIDATE_COVERAGE_CELL_MISMATCH');
      }
      if (!Array.isArray(scenarios) || scenarios.length !== TRAINING_ROOT_COUNT
          || scenarios.some(scenario => scenario.splitPartition !== TRAINING_SPLIT
            || scenario.rootClusterManifestSha256 !== bundle.rootClusterManifest.sha256)) {
        fail('R557 cell scenario list is not exactly training-only and bound to the training manifest', 'STAGE_D_TRAINING_CELL_ROOT_MISMATCH');
      }
      const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501({
        unresolvedAvailabilityPolicy: 'exclude_skill'
      });
      const manifestsByScenarioId = new Map();
      const scenarioBindingsByScenarioId = new Map();
      const rootDecisionReceipts = [];
      const actionOracleScenarios = [];
      for (const scenario of scenarios) {
        const manifests = buildLoadoutManifests(api, offlineProvider, scenario, coverageCell, { allowKnownSubsetDiagnostic });
        manifestsByScenarioId.set(scenario.scenarioId, manifests);
        const scenarioBinding = makeScenarioBinding(Stack, scenario, matchMode, manifests);
        scenarioBindingsByScenarioId.set(scenario.scenarioId, scenarioBinding);
        // The setup receipt is a root-level diagnostic from the original R501
        // provider. R273 decisions below use R550's R511+R514 -> R173 bridge.
        const rawLegalActionsProvider = createCellLegalProvider(api, offlineProvider, matchMode, manifestsByScenarioId);
        const rootReceipt = offlineProvider.decisionRootReceiptFactory({
          legalActionsProvider: rawLegalActionsProvider,
          roster: scenario.initialState,
          mode: matchMode,
          sideOrder: scenarioBinding.sideOrder,
          actorId: scenario.initialActorId,
          phase: 'root_before_action',
          scenarioId: scenario.scenarioId,
          initialStateCluster: scenario.initialStateCluster,
          seed: scenario.randomSeed,
          offlineActorLoadoutManifests: manifests,
          initialCycleEligibleActorIds: scenarioBinding.initialCycleEligibleActorIds
        });
        rootDecisionReceipts.push({
          scenarioId: scenario.scenarioId,
          seed: scenario.randomSeed,
          initialStateCluster: scenario.initialStateCluster,
          receipt: rootReceipt
        });
        const branches = RootSource.createDeterministicNoLuckBranchesR557(scenario, 2);
        for (const branchScenario of branches) {
          // R510 manifests and R550 scheduler bindings are scoped to the exact
          // no-luck branch identity; no base-root aliasing is permitted.
          const branchManifests = buildLoadoutManifests(api, offlineProvider, branchScenario, coverageCell, { allowKnownSubsetDiagnostic });
          manifestsByScenarioId.set(branchScenario.scenarioId, branchManifests);
          scenarioBindingsByScenarioId.set(
            branchScenario.scenarioId,
            makeScenarioBinding(Stack, branchScenario, matchMode, branchManifests)
          );
          actionOracleScenarios.push(branchScenario);
        }
      }
      const rawLegalActionsProvider = Stack.R550.createR173LegalActionsProvider({
        runtimeApi: api,
        offlineProvider,
        scenarioBindings: scenarioBindingsByScenarioId
      });
      const legalActionsProvider = allowKnownSubsetDiagnostic
        ? rawLegalActionsProvider
        : createCoverageBoundLegalActionsProvider(rawLegalActionsProvider, coverageCell);
      preparedCells.push({
        key,
        populationId,
        matchMode,
        contract: contracts.find(row => row.contract.populationId === populationId && row.contract.matchMode === matchMode),
        policies: policyByCell.get(key),
        offlineProvider,
        legalActionsProvider,
        scenarios,
        actionOracleScenarios,
        rootDecisionReceipts,
        scenarioBindingsByScenarioId,
        actorLoadoutManifestsByScenarioId: manifestsByScenarioId,
        candidateCoverage: coverageCell ? structuredClone(coverageCell) : {
          scope: 'known_subset_diagnostic',
          completeness: 'not_established',
          source: 'development_training_known_subset_diagnostic'
        }
      });
    }
  }
  return {
    runScope: TRAINING_SPLIT,
    seedManifestSha256: bundle.seedManifestSha256,
    rootClusterManifest: bundle.rootClusterManifest,
    sourceRootRegistry: bundle.sourceRootRegistry,
    sourceRootReceiptRegistrySha256: bundle.sourceRootReceiptRegistrySha256,
    populationRootReceiptRegistry: bundle.populationRootReceiptRegistry,
    populationRootReceiptRegistrySha256: bundle.populationRootReceiptRegistrySha256,
    trainingSeeds: trainingSeeds.map(row => ({ seedId: row.seedId, seed: row.seed })),
    preparedCells,
    candidateCoverageReceiptSha256: candidateCoverage?.receiptSha256 ?? null,
    candidateCoverageScope: candidateCoverage?.scope ?? 'known_subset_diagnostic',
    summary: bundle.summary
  };
}
/** Training uses the exact automatically preregistered #488 protocol identity; no human approval comment is required. */
async function prepareTrainingRunInputs(api = require(BUNDLE_PATH), lockPath = DEFAULT_TRAINING_LOCK_PATH,
  receiptPath = DEFAULT_CANDIDATE_COVERAGE_RECEIPT_PATH, verificationOptions = {}) {
  const trainingLock = await validateTrainingRunLock(api, lockPath);
  validateLockedCandidateWprBudget(trainingLock);
  const candidateCoverage = await loadCandidateCoverageForDevelopment(api, receiptPath, verificationOptions);
  return prepareTrainingRunInputsInternal(api, candidateCoverage, {
    allowKnownSubsetDiagnostic: !candidateCoverage
  });
}

/**
 * The bounded one-cell integration test may exercise only R557 training roots
 * in pull-request CI. This path is not exported as a production execution
 * command, cannot run on workflow_dispatch/main, and never persists artifacts.
 */
function prepareTrainingRunInputsForIntegrationTest(api = require(BUNDLE_PATH)) {
  if (process.env.GITHUB_ACTIONS !== 'true'
      || process.env.GITHUB_EVENT_NAME !== 'pull_request') {
    fail('test-only R557 root preparation is restricted to pull-request CI',
      'STAGE_D_TEST_ONLY_ROOT_PREPARATION_NOT_AUTHORIZED');
  }
  const prepared = prepareTrainingRunInputsInternal(api, null, { allowKnownSubsetDiagnostic: true });
  const preparedCells = new WeakSet(prepared.preparedCells);
  const executedCells = new WeakSet();
  Object.defineProperty(prepared, 'runCellForIntegrationTest', {
    configurable: false,
    enumerable: false,
    writable: false,
    value: cell => {
      if (process.env.GITHUB_ACTIONS !== 'true'
          || process.env.GITHUB_EVENT_NAME !== 'pull_request') {
        fail('test-only cell execution is restricted to pull-request CI',
          'STAGE_D_TEST_ONLY_CELL_EXECUTION_NOT_AUTHORIZED');
      }
      if (!cell || typeof cell !== 'object' || !preparedCells.has(cell)) {
        fail('test-only execution accepts only a cell from this exact prepared integration object',
          'STAGE_D_TEST_ONLY_CELL_NOT_FROM_PREPARATION');
      }
      if (executedCells.has(cell)) {
        fail('the bounded one-cell integration diagnostic may execute a prepared cell only once',
          'STAGE_D_TEST_ONLY_CELL_ALREADY_EXECUTED');
      }
      if (cell.key !== 'engine_vs_defense_ai::5v5'
          || !Array.isArray(cell.scenarios) || cell.scenarios.length !== 12) {
        fail('test-only execution is limited to the fixed engine_vs_defense_ai 5v5 training cell',
          'STAGE_D_TEST_ONLY_CELL_SCOPE_INVALID');
      }
      const selectedRoots = cell.scenarios.slice(0, 11);
      if (selectedRoots.length !== 11
          || selectedRoots.some(scenario => scenario.splitPartition !== TRAINING_SPLIT
            || scenario.rootClusterManifestSha256 !== prepared.rootClusterManifest.sha256)) {
        fail('test-only execution roots are not the fixed eleven training roots bound to the R557 manifest',
          'STAGE_D_TEST_ONLY_ROOT_SCOPE_INVALID');
      }
      const selectedClusters = new Set(selectedRoots.map(scenario => scenario.initialStateCluster));
      if (selectedClusters.size !== 11) {
        fail('test-only execution requires eleven distinct training root clusters',
          'STAGE_D_TEST_ONLY_ROOT_SCOPE_INVALID');
      }
      const testCell = {
        ...cell,
        scenarios: selectedRoots,
        rootDecisionReceipts: cell.rootDecisionReceipts.filter(row =>
          selectedClusters.has(row.initialStateCluster)),
        actionOracleScenarios: cell.actionOracleScenarios.filter(scenario =>
          selectedClusters.has(scenario.initialStateCluster))
      };
      if (testCell.rootDecisionReceipts.length !== 11
          || testCell.actionOracleScenarios.length !== 22) {
        fail('test-only execution receipts do not reconcile to the fixed eleven-root subset',
          'STAGE_D_TEST_ONLY_ROOT_SCOPE_INVALID');
      }
      const skillNames = Object.keys(require(path.join(ROOT, 'data', 'skill_book.json')).skills).sort();
      executedCells.add(cell);
      return runPreparedCell(api, testCell, {
        maxPlies: 160,
        actionFeatureNames: createFeatureSchema(skillNames),
        skillNames
      });
    }
  });
  return prepared;
}
function runPreparedCell(api, cell, options) {
  const Stack = trainingModules();
  const Learning = Stack.Learning;
  const SelfPlay = Stack.SelfPlay;
  const featureProvider = SelfPlay.resolveRegisteredRolloutFeatureProvider(WPR_FEATURE_PROVIDER_ID);
  if (!featureProvider) fail('Registered WPR public-state feature provider is unavailable', 'STAGE_D_WPR_FEATURE_PROVIDER_MISSING');
  const featureIdentity = {
    schema: featureProvider.schema,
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
    maxPairs: Number.isSafeInteger(options.maxPairs) ? options.maxPairs : TRAINING_ROOT_COUNT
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
        metricsScope: 'training_partition_in_sample_fit_summary_only',
        model,
        // R369's evaluateWpr() is a held-out evaluator and correctly rejects
        // any root cluster used to fit this model. Do not call it on the same
        // rows or discard a successful training artifact as "leakage".
        metrics: { status: 'NOT_RUN_TRAINING_ONLY',
          reason: 'No disjoint evaluation partition is authorized at the initial training stage.' },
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
        rollouts: rows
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
  const rolloutSummary = Object.fromEntries(Object.entries(tournament.rolloutsByPolicy || {}).map(([policyKey, rows]) => [
    policyKey,
    {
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
    }
  ]));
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
        opponentPolicy: makeActionOracleOpponentPolicy(cell.policies.policyB),
        opponentPolicyId: cell.policies.policyB.id,
        opponentPolicyVersion: cell.policies.policyB.version,
        opponentPolicyConfigHash: cell.policies.policyB.configSha256,
        continuationPolicy: 'actor_observable_policy',
        actorObservablePolicy: makeActorObservableSelectionCallback(cell.policies.policyA),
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
      actionOracle.candidateCoverage = {
        generatedRows: generated.rows.length,
        completeCatalogRows: generated.rows.filter(row => row.candidateSetComplete === true).length,
        knownSubsetRows: generated.rows.filter(row => row.candidateSetComplete !== true).length,
        qualificationEligibleRows: generated.rows.filter(row => row.globalOptimalActionLabelEligible === true).length
      };
      actionOracle.generation = {
        metadata: generated.metadata,
        blocked: generated.blocked.map(row => ({
          scenarioId: row.scenarioId ?? null,
          initialStateCluster: row.initialStateCluster ?? null,
          stateHash: row.stateHash ?? null,
          code: safeCode(row, 'ACTION_ORACLE_BLOCKED'),
          message: String(row.message || '').slice(0, 400),
          terminalUtilityAudit: row.terminalUtilityAudit ? {
            expectedComparisonCount: row.terminalUtilityAudit.expectedComparisonCount,
            comparisonsAttempted: row.terminalUtilityAudit.comparisonsAttempted,
            matchedCount: row.terminalUtilityAudit.matchedCount,
            rejectedCount: row.terminalUtilityAudit.rejectedCount,
            unresolvedCount: row.terminalUtilityAudit.unresolvedCount,
            disposition: row.terminalUtilityAudit.disposition,
            primaryEvaluator: row.terminalUtilityAudit.primaryEvaluator?.id ?? null,
            independentEvaluator: row.terminalUtilityAudit.independentEvaluator?.id ?? null
          } : null
        })),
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

  // A second candidate-vs-baseline tournament is additional compute beyond the
  // preregistered baseline self-play cap. No candidateWpr budget is currently
  // defined, so this path remains NOT_RUN with zero extra pairs until a new
  // versioned study budget includes it.
  let candidateWpr;
  if (!actionModel) {
    candidateWpr = {
      disposition: 'NOT_RUN',
      blocker: { code: 'STAGE_D_CANDIDATE_WPR_ACTION_MODEL_NOT_AVAILABLE' },
      metrics: { status: 'NOT_RUN_TRAINING_ONLY' }
    };
  } else {
    candidateWpr = Stack.CandidateWpr.runCandidateWprResearch274({
      RootSource: Stack.RootSource,
      Learning,
      R273: SelfPlay,
      actionValueModel: actionModel,
      continuationPolicy: cell.policies.policyA,
      baselinePolicy: cell.policies.policyB,
      actionFeatureProvider: (observation, candidate) =>
        buildActionFeatures(observation, candidate, cell.matchMode, featureNames, options.skillNames),
      actionFeatureNames: featureNames,
      rolloutFeatureProvider: featureProvider.provider,
      rolloutFeatureProviderIdentity: featureIdentity,
      rolloutFeatureProviderIdentitySha256: Learning.digest(featureIdentity),
      rolloutFeatureNames: featureProvider.featureNames,
      wprTrainerOptions: options.wprTrainerOptions,
      scenarios: cell.scenarios,
      legalActionsProvider: cell.legalActionsProvider,
      legalActionProviderId: cell.offlineProvider.providerId,
      legalActionProviderConfigHash: cell.offlineProvider.providerConfigSha256,
      candidateWprBudget: options.candidateWprBudget ?? null,
      runTournament: SelfPlay.runSelfPlayTournament
    });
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
      blockedMatches: tournament.blockedMatches.map(projectSelfPlayBlockedMatch),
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
    rolloutSummary,
    wpr,
    actionOracle: {
      ...actionOracle,
      model: actionModel,
      rows: actionRows
    },
    candidateWpr,
    actionFeatureProvider: {
      schema: ACTION_FEATURE_SCHEMA,
      featureNames: options.actionFeatureNames.slice(),
      featureNamesSha256: LearningDigest(Stack, options.actionFeatureNames),
      supportedSkillNames: options.skillNames.slice(),
      candidateCoverageReceiptSha256: cell.candidateCoverage?.receiptSha256 ?? null,
      candidateCoverageCellKey: cell.candidateCoverage?.cellKey ?? cell.key ?? null,
      informationBoundary: 'actor-observable public roster + current legal candidate; no IDs or private opponent inventory'
    },
    candidateCoverage: {
      scope: cell.candidateCoverage?.scope ?? 'known_subset_diagnostic',
      receiptSha256: cell.candidateCoverage?.receiptSha256 ?? null,
      cellKey: cell.candidateCoverage?.cellKey ?? cell.key,
      completeness: cell.candidateCoverage ? 'accepted_declared_domain_scope' : 'not_established',
      supportedDomains: cell.candidateCoverage?.supportedDomains ?? [],
      supportedSkillNamesByClass: cell.candidateCoverage?.supportedSkillNamesByClass ?? {}
    }
  };
}
function parseArgs(argv) {
  const options = { output: null, writeLock: null, lockPath: null, checkLock: false, verifyPreregistration: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check-lock') {
      options.checkLock = true;
    } else if (arg === '--verify-preregistration') {
      options.verifyPreregistration = true;
    } else if (arg === '--write-lock') {
      options.writeLock = argv[++index];
      if (!options.writeLock) fail('--write-lock requires a path', 'STAGE_D_ARGUMENT_INVALID');
    } else if (arg === '--lock-path') {
      options.lockPath = argv[++index];
      if (!options.lockPath) fail('--lock-path requires a path', 'STAGE_D_ARGUMENT_INVALID');
    } else if (arg === '--output') {
      options.output = argv[++index];
      if (!options.output) fail('--output requires a path', 'STAGE_D_ARGUMENT_INVALID');
    } else {
      fail('unsupported command-line option: ' + arg, 'STAGE_D_ARGUMENT_INVALID');
    }
  }
  return options;
}
async function runTrainingRun(api = require(BUNDLE_PATH), rawOptions = {}) {
  // The preregistered identity is checked before any R557 root or R273 match is created.
  // Execution budgets come only from this exact source-bound lock; CLI overrides are not accepted.
  const trainingLock = await validateTrainingRunLock(api, rawOptions.lockPath || DEFAULT_TRAINING_LOCK_PATH);
  const candidateWprBudget = validateLockedCandidateWprBudget(trainingLock);
  const candidateCoverage = await loadCandidateCoverageForDevelopment(
    api, rawOptions.candidateCoverageReceiptPath || DEFAULT_CANDIDATE_COVERAGE_RECEIPT_PATH,
    rawOptions.candidateCoverageVerificationOptions || {}
  );
  const baseOptions = {
    maxPlies: trainingLock.budgets.selfPlay.maxPlies,
    maxPairs: trainingLock.budgets.selfPlay.maxPairs,
    actionOracleSearchPlies: trainingLock.budgets.actionValue.searchPlies,
    actionOracleNodeBudget: trainingLock.budgets.actionValue.nodeBudget,
    actionOracleMaxCandidates: trainingLock.budgets.actionValue.maxCandidates,
    // The current training preregistration deliberately omits this additional
    // tournament budget. A future versioned tuple is preflighted before roots;
    // null keeps the tournament disabled.
    candidateWprBudget,
    wprTrainerOptions: trainingLock.budgets.wprFit
  };
  const prepared = prepareTrainingRunInputsInternal(api, candidateCoverage, {
    allowKnownSubsetDiagnostic: !candidateCoverage
  });
  const coverageByCell = new Map((candidateCoverage?.cells || []).map(cell => [cell.cellKey, cell]));
  const fullSkillBookNames = Object.keys(require(path.join(ROOT, 'data', 'skill_book.json')).skills || {}).sort();
  const cells = prepared.preparedCells.map(cell => {
    const coverageCell = coverageByCell.get(cell.key) || null;
    if (candidateCoverage && (!coverageCell || !cell.candidateCoverage
        || cell.candidateCoverage.receiptSha256 !== candidateCoverage.receiptSha256)) {
      fail('prepared R557 cell is not bound to the accepted R489 receipt',
        'STAGE_D_CANDIDATE_COVERAGE_CELL_MISMATCH');
    }
    const skillNames = coverageCell
      ? [...new Set(Object.values(coverageCell.supportedSkillNamesByClass).flat())].sort()
      : fullSkillBookNames;
    if (skillNames.length === 0) {
      fail('R489 cell yields no action-feature skills; refusing a vacuous feature schema',
        'STAGE_D_CANDIDATE_COVERAGE_ALL_EXCLUDED');
    }
    const actionFeatureNames = createFeatureSchema(skillNames);
    if (new Set(actionFeatureNames).size !== actionFeatureNames.length) {
      fail('Actor-observable action feature names must be unique after canonical skill slugging',
        'STAGE_D_FEATURE_NAME_COLLISION');
    }
    return runPreparedCell(api, cell, {
      ...baseOptions,
      skillNames,
      actionFeatureNames
    });
  });
  const receiptCore = {
    schema: TRAINING_RECEIPT_SCHEMA,
    trainingLockSha256: trainingLock.lockSha256,
    trainingLockIdentitySha256: trainingLock.identitySha256,
    candidateCoverage: candidateCoverage ? {
      disposition: 'accepted_declared_domain_scope',
      receiptSha256: candidateCoverage.receiptSha256,
      scope: candidateCoverage.scope,
      coverageMode: candidateCoverage.coverageMode,
      review: structuredClone(candidateCoverage.approval),
      cells: structuredClone(candidateCoverage.cells)
    } : {
      disposition: 'NOT_ESTABLISHED_KNOWN_SUBSET_DIAGNOSTIC_ONLY',
      receiptSha256: null,
      scope: 'known_subset_diagnostic',
      coverageMode: null,
      review: null,
      cells: []
    },
    createdAt: new Date().toISOString(),
    runnerSourceSha256: crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),
    sourceCommit: process.env.GITHUB_SHA || null,
    runScope: TRAINING_RUN_SCOPE,
    evidenceClassification: 'engine_simulator_self_play_development',
    qualificationEligible: false,
    finalTestAccessed: false,
    calibrationAccessed: false,
    modelSelectionAccessed: false,
    actionSubmissionEnabled: false,
    source: {
      seedManifestSha256: prepared.seedManifestSha256,
      rootClusterManifest: prepared.rootClusterManifest,
      sourceRootRegistrySha256: prepared.sourceRootReceiptRegistrySha256,
      populationRootReceiptRegistrySha256: prepared.populationRootReceiptRegistrySha256,
      rootCount: prepared.trainingSeeds.length,
      trainingSeeds: prepared.trainingSeeds,
      simulatorVersion: trainingModules().Counterfactual.SIMULATION_VERSION,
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
        perCell: cells.map(cell => ({
          populationId: cell.populationId,
          matchMode: cell.matchMode,
          featureNames: cell.actionFeatureProvider.featureNames,
          featureNamesSha256: cell.actionFeatureProvider.featureNamesSha256,
          supportedSkillNames: cell.actionFeatureProvider.supportedSkillNames,
          candidateCoverageReceiptSha256: cell.actionFeatureProvider.candidateCoverageReceiptSha256
        })),
        sourceSha256: crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),
        informationBoundary: 'actor-observable public roster + current legal candidate; no IDs or private opponent inventory'
      }
    },
    cells
  };
  const receipt = sealTrainingReceipt(receiptCore);
  if (rawOptions.output) {
    const output = path.resolve(ROOT, rawOptions.output);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 });
  }
  return receipt;
}
function LearningDigest(Stack, value) {
  return Stack.Learning.digest(value);
}
async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.verifyPreregistration) {
    const api = require(BUNDLE_PATH);
    const lock = await validateTrainingRunLock(api, options.lockPath || DEFAULT_TRAINING_LOCK_PATH);
    const coverage = await loadCandidateCoverageForDevelopment(api);
    process.stdout.write(JSON.stringify({
      status: 'preregistration_verified',
      trainingLockSha256: lock.lockSha256,
      trainingLockIdentitySha256: lock.identitySha256,
      candidateCoverageReceiptSha256: coverage?.receiptSha256 ?? null,
      candidateCoverageScope: coverage?.scope ?? 'known_subset_diagnostic',
      candidateCoverageCells: coverage?.cells ?? [],
      actionSelectionQualification: coverage ? 'accepted_declared_domain_scope' : 'NOT_QUALIFIED_COVERAGE_NOT_ESTABLISHED'
    }, null, 2) + '\\n');
    return 0;
  }
  if (options.checkLock) {
    const lock = await validateTrainingRunLock(require(BUNDLE_PATH), options.lockPath || DEFAULT_TRAINING_LOCK_PATH);
    process.stdout.write(JSON.stringify({
      status: lock.status,
      schema: lock.schema,
      lockSha256: lock.lockSha256,
      frozenScope: lock.frozenScope,
      preregistered: true
    }, null, 2) + '\n');
    return 0;
  }
  if (options.writeLock) {
    const lock = createTrainingRunLock(require(BUNDLE_PATH));
    const output = path.resolve(ROOT, options.writeLock);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(lock, null, 2) + '\n', { mode: 0o600 });
    process.stdout.write(JSON.stringify({ status: lock.status, schema: lock.schema, lockSha256: lock.lockSha256, output: options.writeLock }) + '\n');
    return 0;
  }
  const receipt = await runTrainingRun(require(BUNDLE_PATH), options);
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
  main().then(code => {
    process.exitCode = code;
  }).catch(error => {
    process.stderr.write(JSON.stringify({
      code: safeCode(error),
      message: String(error?.message || error).slice(0, 500)
    }) + '\n');
    process.exitCode = 1;
  });
}
function validatePrimaryActionTerminalTrace(row, trace, actionKey) {
  return trainingModules().SelfPlay.validatePrimaryActionTerminalTrace(row, trace, actionKey);
}
function projectPrimaryActionTerminalOutcome(row, terminalEvent) {
  return trainingModules().SelfPlay.projectPrimaryActionTerminalOutcome(row, terminalEvent);
}

module.exports = Object.freeze({
  ACTION_FEATURE_SCHEMA,
  createFeatureSchema,
  buildActionFeatures,
  makeActorObservableSelectionCallback,
  makeActionOracleOpponentPolicy,
  createTrainingRunLock,
  isProjectReviewerLogin,
  validateTrainingRunLock,
  createCandidateCoverageBinding,
  candidateCoverageTargetSemantics,
  candidateCoverageFieldValues,
  validateCandidateCoverageDomains,
  validateReviveRecipientStateCoverage,
  createReviveRecipientStateCoverageR489,
  buildLoadoutManifests,
  createCoverageBoundLegalActionsProvider,
  verifyCandidateCoverageAcceptanceEvidence,
  validateCandidateCoverageReceiptR489,
  loadCandidateCoverageForDevelopment,
  digest,
  sealTrainingReceipt,
  projectTerminalBlockerDiagnostic,
  projectSelfPlayBlockedMatch,
  validatePrimaryActionTerminalTrace,
  projectPrimaryActionTerminalOutcome,
  prepareTrainingRunInputs,
  prepareTrainingRunInputsForIntegrationTest,
  buildTrainingOnlyRootBundleForTest: buildTrainingOnlyRootBundle,
  resetTrainingModulesForTest,
  runTrainingRun,
  parseArgs,
  main
});
