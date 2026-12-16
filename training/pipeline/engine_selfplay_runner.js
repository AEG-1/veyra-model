
'use strict';

// End-to-end, simulator-native data generation. Historical actions/results are
// never ingested. The simulator sees full state; policy callbacks receive only
// the actor-observable projection. Any unsupported/incomplete branch is held
// out of training and recorded as a blocker.
const crypto = __nativeRequire("crypto");
let counterfactualModule = null;
const { EngineSelfPlayElo } = __require("training/evaluation/engine_selfplay_elo.js");
const Learning = __require("training/pipeline/engine_selfplay_learning.js");
const RootSource = __require("training/pipeline/engine_simulator_root_source.js");
const EngineSimulatorIdentity = __require("src/strategy/engine_simulator_identity.js");
const { buildPublicStateValueObservation } = __require("src/strategy/strategic_value_observation.js");

const REGISTERED_ROLLOUT_FEATURE_PROVIDERS = Object.freeze({
  'veyra-public-state-win-features': Object.freeze({
    moduleId: 'src/strategy/public_state_win_feature_provider.js',
    exportName: 'buildPublicStateWinFeatures',
    version: '1.0.0',
    sourceSha256: '323b36bb8b5ade6e93d422c9cae854c3ee9d93d2a1826eef3e61b8867cfe3f87'
  })
});

const REGISTERED_CANDIDATE_CONTINUATION_FEATURE_PROVIDERS = Object.freeze({
  'veyra-candidate-continuation-public-sequence-features': Object.freeze({
    moduleId: 'src/strategy/candidate_continuation_feature_provider.js',
    exportName: 'buildCandidateContinuationFeatures',
    version: '7.0.0',
    schema: 'veyra.wpr.candidate_continuation_public_sequence_features.r419.v7',
    sourceSha256: '967cf947c91c84f1f59b79fe15ee4e626a8dd49f881a6787d18d75f1ac88f946'
  })
});

const clone = value => structuredClone(value);
const stable = value => Array.isArray(value) ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object' ? `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`
    : JSON.stringify(value);
const sha256 = value => crypto.createHash('sha256').update(typeof value === 'string' ? value : stable(value)).digest('hex');
const sides = Object.freeze({ ally: 'enemy', enemy: 'ally' });

function readOwnDataProperty(record, key) {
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

// Preserve the existing unknown terminal disposition and only the diagnostic
// facts emitted by the terminal resolver. A blocked match is never promoted to
// a draw or winner, and caller-controlled accessors are not evaluated while
// projecting the error into a durable training receipt.
function buildSelfPlayBlockerFailure(error) {
  const code = readOwnDataProperty(error, 'code');
  const message = readOwnDataProperty(error, 'message');
  return {
    code: code.present && typeof code.value === 'string' && /^[A-Z0-9_]{1,100}$/.test(code.value)
      ? code.value : 'ENGINE_SELF_PLAY_BLOCKED',
    message: message.present && typeof message.value === 'string' && message.value.length > 0
      ? message.value.slice(0, 1000) : 'self-play match blocked; error message unavailable'
  };
}

function buildTerminalBlockerDiagnostic(error) {
  const code = readOwnDataProperty(error, 'code');
  if (!code.present || code.value !== 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN') return null;

  const diagnostic = {
    schema: 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1',
    disposition: 'unknown_terminal_outcome_not_scored',
    outcome: { winnerSide: null, draw: null, outcomeKnown: false }
  };
  const reason = readOwnDataProperty(error, 'terminalReason');
  if (reason.present && typeof reason.value === 'string'
      && reason.value.length > 0 && reason.value.length <= 128) {
    diagnostic.terminalReason = reason.value;
  }
  const actionCount = readOwnDataProperty(error, 'actionCount');
  if (actionCount.present && Number.isSafeInteger(actionCount.value) && actionCount.value >= 0) {
    diagnostic.actionCount = actionCount.value;
  }
  const aliveEntry = readOwnDataProperty(error, 'aliveBySide');
  if (aliveEntry.present) {
    const ally = readOwnDataProperty(aliveEntry.value, 'ally');
    const enemy = readOwnDataProperty(aliveEntry.value, 'enemy');
    if (ally.present && enemy.present
        && Number.isSafeInteger(ally.value) && ally.value >= 0
        && Number.isSafeInteger(enemy.value) && enemy.value >= 0) {
      diagnostic.aliveBySide = { ally: ally.value, enemy: enemy.value };
    }
  }
  return diagnostic;
}

function getCounterfactual() {
  if (counterfactualModule) return counterfactualModule;
  const loaded = __require("src/strategy/strategic_counterfactual_runner.js");
  const hasOwnVersion = !!loaded && Object.prototype.hasOwnProperty.call(loaded, 'SIMULATION_VERSION');
  const version = loaded?.SIMULATION_VERSION;
  if (typeof version !== 'string' || !version.trim()) {
    const error = new Error('R273 maintained simulator export is unavailable after module initialization: '
      + JSON.stringify({ type: typeof version, ownProperty: hasOwnVersion, value: version ?? null }));
    error.code = 'R273_SIMULATOR_VERSION_UNAVAILABLE';
    throw error;
  }
  counterfactualModule = loaded;
  return counterfactualModule;
}

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${label} is required`);
  return value.trim();
}
function requireDigest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) throw new TypeError(`${label} must be a SHA-256 digest`);
  return value.toLowerCase();
}
const resolvedRegisteredRolloutFeatureProviders = new Map();

function resolveRegisteredRolloutFeatureProvider(providerId) {
  const id = requireText(providerId, 'rolloutFeatureProviderId');
  const cached = resolvedRegisteredRolloutFeatureProviders.get(id);
  if (cached) return cached;
  const registered = REGISTERED_ROLLOUT_FEATURE_PROVIDERS[id];
  if (!registered) return null;
  const providerModule = __require(registered.moduleId);
  const provider = providerModule[registered.exportName];
  const configSha256 = Learning.digest(providerModule.PUBLIC_STATE_WIN_FEATURE_CONFIG);
  const version = providerModule.PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION;
  if (typeof provider !== 'function'
      || version !== registered.version
      || !Array.isArray(providerModule.PUBLIC_STATE_WIN_FEATURE_NAMES)
      || !providerModule.PUBLIC_STATE_WIN_FEATURE_NAMES.length) {
    throw new TypeError('registered public-state rollout feature provider module/export/config differs from its static registry');
  }
  const resolved = Object.freeze({
    id,
    moduleId: registered.moduleId,
    exportName: registered.exportName,
    provider,
    version,
    configSha256,
    sourceSha256: registered.sourceSha256,
    featureNames: Object.freeze(providerModule.PUBLIC_STATE_WIN_FEATURE_NAMES.slice())
  });
  // Some Engine test/build hosts provide a module resolver that returns a
  // fresh module instance for each lookup. Cache the exact registered export
  // so a callback returned to a caller remains referentially identical when
  // normalizeRolloutFeatureProviderIdentity resolves the registry again.
  resolvedRegisteredRolloutFeatureProviders.set(id, resolved);
  return resolved;
}

function resolveRegisteredCandidateContinuationFeatureProvider(
  providerId = 'veyra-candidate-continuation-public-sequence-features'
) {
  const id = requireText(providerId, 'candidateContinuationFeatureProviderId');
  const registered = REGISTERED_CANDIDATE_CONTINUATION_FEATURE_PROVIDERS[id];
  if (!registered) return null;
  const providerModule = __require(registered.moduleId);
  const provider = providerModule[registered.exportName];
  const configSha256 = Learning.digest(providerModule.FEATURE_CONFIG);
  const version = providerModule.FEATURE_PROVIDER_VERSION;
  const schema = providerModule.FEATURE_SCHEMA;
  const featureNames = providerModule.FEATURE_NAMES;
  if (typeof provider !== 'function'
      || providerModule.FEATURE_PROVIDER_ID !== id
      || version !== registered.version
      || schema !== registered.schema
      || !Array.isArray(featureNames) || !featureNames.length
      || featureNames.some(name => typeof name !== 'string' || !name.trim())
      || new Set(featureNames).size !== featureNames.length
      || !/^[a-f0-9]{64}$/.test(configSha256)
      || !/^[a-f0-9]{64}$/.test(registered.sourceSha256)) {
    throw new TypeError('registered candidate-continuation feature provider module/export/config/source differs from its static registry');
  }
  return Object.freeze({
    id,
    moduleId: registered.moduleId,
    exportName: registered.exportName,
    provider,
    version,
    schema,
    configSha256,
    sourceSha256: registered.sourceSha256,
    featureNames: Object.freeze(featureNames.slice())
  });
}

function normalizeRolloutFeatureProviderIdentity(provider, identity) {
  if (provider == null) {
    if (identity != null) throw new TypeError('rolloutFeatureProviderIdentity requires a rolloutFeatureProvider callback');
    return null;
  }
  if (typeof provider !== 'function') throw new TypeError('rolloutFeatureProvider must be a function');
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) {
    throw new TypeError('rolloutFeatureProviderIdentity is required when emitting WPR rollout rows');
  }
  const normalized = {
    schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
    id: requireText(identity.id, 'rolloutFeatureProviderIdentity.id'),
    version: requireText(identity.version, 'rolloutFeatureProviderIdentity.version'),
    configSha256: requireDigest(identity.configSha256, 'rolloutFeatureProviderIdentity.configSha256'),
    sourceSha256: requireDigest(identity.sourceSha256, 'rolloutFeatureProviderIdentity.sourceSha256')
  };

  // The maintained public-state provider is anchored to a registered module
  // and exact export, rather than trusting a caller-supplied digest. Other
  // injected research callbacks retain the generic declared-identity contract
  // and are not thereby source-attested or qualification-eligible.
  const registered = resolveRegisteredRolloutFeatureProvider(normalized.id);
  if (registered && (provider !== registered.provider
      || normalized.version !== registered.version
      || normalized.configSha256 !== registered.configSha256
      || normalized.sourceSha256 !== registered.sourceSha256)) {
    throw new TypeError('public-state rollout feature provider callback/version/config/source differs from its registered module');
  }
  return Object.freeze(normalized);
}
function policyDescriptor(policy, label) {
  if (!policy || typeof policy !== 'object') throw new TypeError(`${label} is required`);
  const hasSnapshot = typeof policy.snapshotState === 'function';
  const hasRestore = typeof policy.restoreState === 'function';
  if (hasSnapshot !== hasRestore) throw new TypeError(`${label} must provide both snapshotState and restoreState, or neither`);
  const descriptor = {
    id: requireText(policy.id, `${label}.id`),
    version: requireText(policy.version, `${label}.version`),
    configSha256: requireDigest(policy.configSha256, `${label}.configSha256`),
    selectAction: policy.selectAction
  };
  if (hasSnapshot) {
    descriptor.snapshotState = () => clone(policy.snapshotState());
    descriptor.restoreState = state => policy.restoreState(clone(state));
  }
  return descriptor;
}
function capturePolicyRuntimeState(policy, label) {
  const hasSnapshot = typeof policy?.snapshotState === 'function';
  const hasRestore = typeof policy?.restoreState === 'function';
  if (hasSnapshot !== hasRestore) throw new TypeError(`${label} must provide both snapshotState and restoreState, or neither`);
  return { policy, label, stateful: hasSnapshot, state: hasSnapshot ? clone(policy.snapshotState()) : null };
}
function restorePolicyRuntimeStates(snapshots) {
  for (const snapshot of snapshots) {
    if (snapshot.stateful) snapshot.policy.restoreState(clone(snapshot.state));
  }
}
function policyKey(policy) {
  return `${policy.id}@${policy.version}:${policy.configSha256}`;
}

function validateDecisionBaselinePolicies(policies = []) {
  if (!Array.isArray(policies)) throw new TypeError('decisionBaselinePolicies must be an array');
  const identities = new Set();
  return policies.map((baseline, index) => {
    if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline)) {
      throw new TypeError(`decisionBaselinePolicies[${index}] must be a descriptor`);
    }
    const descriptor = {
      id: requireText(baseline.id, `decisionBaselinePolicies[${index}].id`),
      version: requireText(baseline.version, `decisionBaselinePolicies[${index}].version`),
      configSha256: requireDigest(baseline.configSha256, `decisionBaselinePolicies[${index}].configSha256`),
      createPolicy: baseline.createPolicy
    };
    if (typeof descriptor.createPolicy !== 'function') {
      throw new TypeError(`decisionBaselinePolicies[${index}].createPolicy must be a factory`);
    }
    const key = policyKey(descriptor);
    if (identities.has(key)) throw new Error(`duplicate decision baseline identity: ${descriptor.id}`);
    identities.add(key);
    return Object.freeze(descriptor);
  });
}

function selectDecisionBaselineActions({ policies = [], selectorInput, actionIdByHandle } = {}) {
  const baselines = validateDecisionBaselinePolicies(policies);
  if (!selectorInput || typeof selectorInput !== 'object' || !selectorInput.observation
      || !Array.isArray(selectorInput.candidates) || !selectorInput.candidates.length) {
    throw new TypeError('decision baseline selection requires the exact actor-observable root candidates');
  }
  if (!(actionIdByHandle instanceof Map) || actionIdByHandle.size !== selectorInput.candidates.length) {
    throw new TypeError('decision baseline handle mapping must cover the exact root candidate list');
  }
  const seenHandles = new Set();
  for (const candidate of selectorInput.candidates) {
    if (typeof candidate?.handle !== 'string' || !actionIdByHandle.has(candidate.handle)
        || seenHandles.has(candidate.handle)) {
      throw new Error('decision baseline candidate handles must be unique and mapped to oracle action identities');
    }
    seenHandles.add(candidate.handle);
  }
  return baselines.map(expected => {
    // A new policy instance is created for each decision root so stateful R376
    // rotation and R377 hybrid components cannot leak between evaluation roots.
    const policy = expected.createPolicy();
    const actual = policyDescriptor(policy, `decision baseline ${expected.id}`);
    if (actual.id !== expected.id || actual.version !== expected.version
        || actual.configSha256 !== expected.configSha256) {
      const error = new Error(`decision baseline factory identity mismatch for ${expected.id}`);
      error.code = 'SELFPLAY_BASELINE_POLICY_IDENTITY_MISMATCH';
      throw error;
    }
    let status = 'selection_failed';
    let selectedActionId = null;
    let failureCode = null;
    try {
      const selectedHandle = actual.selectAction(clone(selectorInput));
      if (selectedHandle && typeof selectedHandle.then === 'function') {
        // Async selection is unsupported, but consume rejection so a failed
        // baseline cannot turn its local disposition into a process-level
        // unhandled rejection after the synchronous evaluator returns.
        void Promise.resolve(selectedHandle).catch(() => {});
        status = 'async_not_supported';
        failureCode = 'BASELINE_ASYNC_SELECTOR_NOT_SUPPORTED';
      } else if (typeof selectedHandle !== 'string') {
        status = 'invalid_selection';
        failureCode = 'BASELINE_SELECTOR_HANDLE_INVALID';
      } else if (!actionIdByHandle.has(selectedHandle)) {
        status = 'out_of_set';
        failureCode = 'BASELINE_SELECTOR_OUTSIDE_CURRENT_CANDIDATES';
      } else {
        status = 'selected';
        selectedActionId = actionIdByHandle.get(selectedHandle);
      }
    } catch (error) {
      // R377 exposes the rejected structural handle on its explicit out-of-set
      // error; count it without serializing the handle or error text.
      if (error?.code === 'R377_HYBRID_SELECTION_OUTSIDE_CANDIDATES'
          && typeof error.selectedHandle === 'string'
          && !actionIdByHandle.has(error.selectedHandle)) {
        status = 'out_of_set';
        failureCode = 'BASELINE_SELECTOR_OUTSIDE_CURRENT_CANDIDATES';
      } else {
        status = 'selection_failed';
        failureCode = typeof error?.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)
          ? error.code : 'BASELINE_SELECTION_FAILED';
      }
    }
    return {
      policyId: expected.id,
      policyVersion: expected.version,
      policyConfigSha256: expected.configSha256,
      status,
      selectedActionId,
      failureCode
    };
  });
}

function actionSetDisposition(rootActionSet) {
  const coverage = rootActionSet?.coverage || {};
  const unresolvedSkills = Array.isArray(coverage.unresolvedSkills) ? coverage.unresolvedSkills : [];
  const unresolvedNativeActions = Array.isArray(coverage.unresolvedNativeActions) ? coverage.unresolvedNativeActions : [];
  const partiallyRestrictedSkills = Array.isArray(coverage.partiallyRestrictedSkills) ? coverage.partiallyRestrictedSkills : [];
  const unresolvedGateCount = Number(coverage.unresolvedAvailabilityGateCount ?? 0);
  const complete = rootActionSet?.completeUnderProviderContract === true
    && coverage.actionSetCompleteness === 'complete'
    && unresolvedGateCount === 0
    && unresolvedSkills.length === 0
    && unresolvedNativeActions.length === 0
    && partiallyRestrictedSkills.length === 0;
  const scope = complete ? 'complete_catalog_action_set'
    : (unresolvedSkills.length && unresolvedNativeActions.length
      ? 'known_candidates_with_unresolved_attack_and_native_action_exclusions'
      : unresolvedNativeActions.length ? 'known_candidates_with_unresolved_native_action_exclusions'
        : unresolvedSkills.length && partiallyRestrictedSkills.length
          ? 'known_candidates_with_unresolved_and_client_restricted_skill_exclusions'
          : unresolvedSkills.length ? 'known_candidates_with_unresolved_skill_exclusions'
            : partiallyRestrictedSkills.length ? 'known_candidates_with_client_restricted_skill_exclusions'
              : 'provider_complete_but_global_catalog_completeness_unproven');
  return { candidateSetComplete: complete, candidateSetScope: scope };
}
function validateR557NoLuckBranchGroup(group) {
  const declared = group.scenarios.filter(scenario => scenario?.scenarioBranch != null);
  if (!declared.length) return null;
  const reject = message => {
    const error = new Error(message);
    error.code = 'SELFPLAY_R557_BRANCH_GROUP_INCOMPLETE';
    throw error;
  };
  if (declared.length !== group.scenarios.length) {
    reject('an R557 deterministic branch group cannot mix branched and unbranched scenarios');
  }
  const first = declared[0].scenarioBranch;
  const branchCount = first?.branchCount;
  if (!Number.isSafeInteger(branchCount) || branchCount < 2 || branchCount > 99
      || branchCount !== group.scenarios.length) {
    reject('R557 branchCount must equal the complete same-root scenario group size');
  }
  const sourceScenarioId = first.sourceScenarioId;
  const rootSeed = first.rootSeed;
  const protocol = first.protocol;
  const branchIndexes = new Set();
  const branchIds = new Set();
  const scenarioIds = new Set();
  let receiptBindingDigest = null;
  for (const scenario of group.scenarios) {
    const branch = scenario.scenarioBranch;
    if (!branch || branch.branchCount !== branchCount
        || branch.sourceScenarioId !== sourceScenarioId
        || branch.rootSeed !== rootSeed || branch.protocol !== protocol
        || !Number.isSafeInteger(branch.branchIndex)
        || branch.branchIndex < 1 || branch.branchIndex > branchCount
        || branchIndexes.has(branch.branchIndex) || branchIds.has(branch.branchId)
        || scenarioIds.has(String(scenario.scenarioId))) {
      reject('R557 branch set must contain each unique branch index exactly once');
    }
    const receiptBindings = RootSource.getWprRootReceiptBindings(scenario, scenario.initialState);
    if (!receiptBindings) reject('R557 branches require verified immutable source/population receipt bindings');
    const currentDigest = sha256(receiptBindings);
    if (receiptBindingDigest != null && currentDigest !== receiptBindingDigest) {
      reject('R557 branch group changed immutable source/population receipt bindings');
    }
    receiptBindingDigest = currentDigest;
    branchIndexes.add(branch.branchIndex);
    branchIds.add(branch.branchId);
    scenarioIds.add(String(scenario.scenarioId));
  }
  if (branchIndexes.size !== branchCount
      || Array.from({ length: branchCount }, (_, index) => index + 1)
        .some(index => !branchIndexes.has(index))) {
    reject('R557 branch group is missing one or more declared branch indexes');
  }
  return Object.freeze({
    kind: 'deterministic_no_luck_branch_identity_only',
    protocol,
    branchCount,
    independentStochasticReplications: false,
    rootSeed
  });
}

function scenarioIdentitySha256(scenario) {
  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) throw new TypeError('scenario is required for scenario identity');
  if (!Array.isArray(scenario.initialState) || !Array.isArray(scenario.initiativeOrder)) throw new TypeError('scenario identity requires initialState and initiativeOrder');
  const rootReceiptBindings = RootSource.getWprRootReceiptBindings(scenario, scenario.initialState);
  return sha256({
    scenarioId: requireText(scenario.scenarioId, 'scenario.scenarioId'),
    initialState: scenario.initialState,
    initialActorId: requireText(String(scenario.initialActorId ?? ''), 'scenario.initialActorId'),
    initiativeOrder: scenario.initiativeOrder.map(String),
    randomSeed: scenario.randomSeed,
    syntheticOnly: scenario.syntheticOnly,
    sourceEvidenceSha256: scenario.syntheticOnly === true ? null : String(scenario.sourceEvidenceSha256 || '').toLowerCase(),
    rootProvenance: rootReceiptBindings ? {
      sourceRootIdentitySha256: rootReceiptBindings.sourceRootIdentitySha256,
      sourceRootReceiptSha256: rootReceiptBindings.sourceRootReceiptSha256,
      populationRootReceiptSha256: rootReceiptBindings.populationRootReceiptSha256,
      rootClusterManifestSha256: rootReceiptBindings.rootClusterManifestSha256
    } : { status: 'unverified_legacy_caller_scenario' }
  });
}
function swapScenarioSides(scenario) {
  const swapped = clone(scenario);
  swapped.initialState = swapped.initialState.map(unit => {
    if (!Object.hasOwn(sides, String(unit.side))) throw new TypeError(`cannot seat-swap unknown side ${unit.side}`);
    return { ...unit, side: sides[String(unit.side)] };
  });
  return swapped;
}
function firstLivingActor(roster, side) {
  const row = roster.find(unit => String(unit.side) === side && unit.alive === true && Number(unit.hp) > 0 && unit.slotVacant !== true);
  if (!row) throw new Error(`no living actor is available for side ${side}`);
  return String(row.id);
}
function sideObservation(roster, side) {
  const actorId = firstLivingActor(roster, side);
  return getCounterfactual().buildActorObservableSelectorInput({
    roster, actorId, legalActions: [], perspectiveSide: side, ply: 0
  }).observation;
}
function checkedFeatures(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${label} must return a feature object`);
  const keys = Object.keys(value).sort();
  if (!keys.length || keys.some(key => !Number.isFinite(value[key]))) throw new TypeError(`${label} must contain finite numeric features`);
  return Object.fromEntries(keys.map(key => [key, value[key]]));
}
function resultWinnerForA(winnerSide, policyASeat) {
  if (winnerSide === 'draw') return 'draw';
  return winnerSide === policyASeat ? 'A' : 'B';
}
function matchOutcomeForPolicy(winnerSide, policySeat) {
  if (winnerSide === 'draw') return 'draw';
  return winnerSide === policySeat ? 'ally' : 'enemy';
}
function terminalResult(match, policyASeat, policyBSeat, initialStateSha256, scenarioSha256, seed, simulatorConfigSha256) {
  return {
    complete: match.row.complete === true,
    terminal: match.row.terminal === true,
    winner: resultWinnerForA(match.row.winnerSide, policyASeat),
    policyASeat,
    policyBSeat,
    initialStateSha256,
    scenarioSha256,
    seed,
    simulatorConfigSha256,
    terminalStateSha256: match.row.finalStateHash
  };
}
function buildRollouts({
  policy, policySeat, match, initialState, scenario, rolloutFeatureProvider,
  rolloutFeatureProviderIdentity, rolloutFeatureProviderIdentitySha256, pairId
}) {
  if (rolloutFeatureProvider == null) {
    if (rolloutFeatureProviderIdentity != null || rolloutFeatureProviderIdentitySha256 != null) {
      throw new TypeError('rolloutFeatureProviderIdentity requires a rolloutFeatureProvider callback');
    }
    return [];
  }
  const featureProviderIdentity = normalizeRolloutFeatureProviderIdentity(
    rolloutFeatureProvider, rolloutFeatureProviderIdentity
  );
  const featureProviderIdentitySha256 = sha256(featureProviderIdentity);
  if (rolloutFeatureProviderIdentitySha256 !== featureProviderIdentitySha256) {
    throw new TypeError('rolloutFeatureProviderIdentitySha256 does not match the declared provider identity');
  }
  const rootReceiptBindings = RootSource.getWprRootReceiptBindings(scenario, initialState);
  const maintainedSimulatorIdentity = EngineSimulatorIdentity.getSimulatorIdentity();
  // Keep foreign/synthetic simulator fixtures on the legacy v6 version-only
  // path. A full-identity v7 row is emitted only when the match's own simulator
  // version exactly identifies the maintained R173 implementation.
  const simulatorIdentity = match.row.simulatorVersion === maintainedSimulatorIdentity.version
    ? maintainedSimulatorIdentity : null;
  const simulatorIdentitySha256 = simulatorIdentity
    ? Learning.digest(simulatorIdentity) : null;
  const initialStateSha256 = Learning.digest(initialState);
  if (match.row.initialStateHash !== initialStateSha256) {
    throw new Error('WPR rollout initial-state snapshot does not match the simulator match root');
  }
  const decisions = (match.trace?.decisionObservations || [])
    .filter(row => row.side === policySeat && row.policyId === policy.id);
  // A side can have no decision before an immediate terminal (e.g. a legal
  // first strike). Keep one root observation so the paired policy still gets
  // a correctly labelled outcome row, without fabricating a decision event.
  const snapshots = decisions.length ? decisions : [{
    ply: -1, side: policySeat, policyId: policy.id,
    stateSha256: Learning.digest(buildPublicStateValueObservation(initialState, policySeat)),
    observation: buildPublicStateValueObservation(initialState, policySeat),
    fallback: 'initial_state_no_decision_before_terminal'
  }];
  const unique = new Map();
  for (const snapshot of snapshots) {
    if (!unique.has(snapshot.stateSha256)) unique.set(snapshot.stateSha256, snapshot);
  }
  return [...unique.values()].map(snapshot => {
    const initialActor = initialState.find(unit => String(unit.id) === String(scenario.initialActorId));
    if (!initialActor || !['ally', 'enemy'].includes(String(initialActor.side))) {
      throw new Error('WPR rollout root does not resolve its exact initial actor side');
    }
    const features = checkedFeatures(rolloutFeatureProvider(snapshot.observation, {
      policy: { id: policy.id, version: policy.version, configSha256: policy.configSha256 },
      perspective: 'self',
      initialStateCluster: String(scenario.initialStateCluster || scenario.scenarioId),
      scenarioId: String(scenario.scenarioId),
      randomSeed: scenario.randomSeed,
      pairId,
      decisionPly: snapshot.ply,
      decisionStateSha256: snapshot.stateSha256,
      // Public simulator-root context: whether this policy's side owns the
      // exact initial actor/first scheduled action on the unchanged root.
      initialInitiativeForPolicy: initialActor.side === policySeat ? 1 : 0,
      fallback: snapshot.fallback || null
    }), `rolloutFeatureProvider for ${policy.id}`);
    return {
      provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
      complete: true,
      terminal: true,
      policyVersion: policy.version,
      policyId: policy.id,
      policyConfigSha256: policy.configSha256,
      initialStateCluster: rootReceiptBindings
        ? rootReceiptBindings.clusterId : String(scenario.initialStateCluster || scenario.scenarioId),
      cluster: rootReceiptBindings
        ? rootReceiptBindings.clusterId : String(scenario.initialStateCluster || scenario.scenarioId),
      ...(rootReceiptBindings ? {
        sourceRootIdentitySha256: rootReceiptBindings.sourceRootIdentitySha256,
        sourceRootReceipt: structuredClone(scenario.sourceRootReceipt),
        sourceRootReceiptSha256: rootReceiptBindings.sourceRootReceiptSha256,
        populationRootReceipt: structuredClone(scenario.populationRootReceipt),
        populationRootReceiptSha256: rootReceiptBindings.populationRootReceiptSha256,
        seedManifestSha256: rootReceiptBindings.seedManifestSha256,
        rootGeneratorId: rootReceiptBindings.rootGeneratorId,
        rootGeneratorVersion: rootReceiptBindings.rootGeneratorVersion,
        rootGeneratorConfigSha256: rootReceiptBindings.rootGeneratorConfigSha256,
        populationId: rootReceiptBindings.populationId,
        matchMode: rootReceiptBindings.matchMode,
        populationContractSha256: rootReceiptBindings.populationContractSha256,
        rootClusterManifestSha256: rootReceiptBindings.rootClusterManifestSha256,
        rootProvenanceStatus: 'source_generated_r557'
      } : { rootProvenanceStatus: 'unverified_legacy_caller_scenario' }),
      rolloutFeatureProviderIdentity: clone(featureProviderIdentity),
      rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256,
      stateFeaturesSha256: Learning.digest(features),
      decisionStateSha256: snapshot.stateSha256,
      decisionPly: snapshot.ply,
      decisionSource: snapshot.fallback ? 'initial_state_root_fallback' : 'actual_decision',
      features,
      outcome: matchOutcomeForPolicy(match.row.winnerSide, policySeat),
      pairId,
      scenarioId: String(scenario.scenarioId),
      initialStateSha256,
      initialStateSnapshot: structuredClone(initialState),
      terminalStateSha256: match.row.finalStateHash,
      simulatorVersion: match.row.simulatorVersion,
      ...(simulatorIdentity ? {
        simulatorIdentity: clone(simulatorIdentity),
        simulatorIdentitySha256
      } : {}),
      deterministicNoLuck: true
    };
  });
}


/** Build an actor-observable policy from a frozen action-value model. */
function createActionValueSelector({ model, featureProvider, tieBreak = 'first_structural_handle' } = {}) {
  Learning.validateActionValueModel(model);
  if (typeof featureProvider !== 'function') throw new TypeError('featureProvider is required');
  if (tieBreak !== 'first_structural_handle') throw new TypeError('unsupported tieBreak rule');
  return Object.freeze({
    id: `action-value-${model.modelSha256}`,
    version: model.policyVersion,
    modelSha256: model.modelSha256,
    selectAction(input) {
      if (input?.schema !== 'r266_actor_observable_selector_input_v1' || !Array.isArray(input.candidates) || !input.candidates.length) {
        throw new TypeError('selector requires a nonempty actor-observable candidate input');
      }
      let best = null;
      for (let index = 0; index < input.candidates.length; index += 1) {
        const candidate = input.candidates[index];
        const features = featureProvider(input.observation, candidate);
        const value = Learning.predictActionValue(model, checkedFeatures(features, 'action value features'));
        if (!best || value > best.value + 1e-12) best = { handle: candidate.handle, value, index };
      }
      return best.handle;
    }
  });
}

/**
 * Play policy A vs B twice, swapping seats on the exact same source state and
 * seed. Elo is simulator-relative and only updated after both terminal games.
 */
function runSeatSwappedSelfPlayPair({
  scenario,
  policyA,
  policyB,
  legalActionsProvider,
  legalActionProviderId,
  legalActionProviderConfigHash,
  maxPlies = 160,
  eloBoard = null,
  rolloutFeatureProvider = null,
  rolloutFeatureProviderIdentity = null,
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null
} = {}) {
  const A = policyDescriptor(policyA, 'policyA');
  const B = policyDescriptor(policyB, 'policyB');
  if (policyKey(A) === policyKey(B)) throw new TypeError('policyA and policyB must be distinct frozen policies');
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required');
  const featureProviderIdentity = normalizeRolloutFeatureProviderIdentity(
    rolloutFeatureProvider, rolloutFeatureProviderIdentity
  );
  const featureProviderIdentitySha256 = featureProviderIdentity ? sha256(featureProviderIdentity) : null;
  requireText(scenario.initialStateCluster, 'scenario.initialStateCluster');
  const rootReceiptBindings = RootSource.getWprRootReceiptBindings(scenario, scenario.initialState);
  const initialStateSha256 = getCounterfactual().hashJson(scenario.initialState);
  const scenarioSha256 = scenarioIdentitySha256(scenario);
  const simulatorConfigSha256 = sha256({
    simulationVersion: getCounterfactual().SIMULATION_VERSION,
    legalActionProviderId,
    legalActionProviderConfigHash: requireDigest(legalActionProviderConfigHash, 'legalActionProviderConfigHash'),
    maxPlies,
    deterministicNoLuck: true,
    chaosOwnerStartProviderId: chaosOwnerStartProviderId || null,
    chaosOwnerStartProviderConfigHash: chaosOwnerStartProviderConfigHash || null
  });
  const canonicalPolicies = [A, B].map(policy => ({ id: policy.id, version: policy.version, configSha256: policy.configSha256 }))
    .sort((left, right) => policyKey(left).localeCompare(policyKey(right)));
  const pairIdentity = {
    policies: canonicalPolicies, initialStateSha256, scenarioSha256, simulatorConfigSha256, seed: scenario.randomSeed
  };
  if (featureProviderIdentity) pairIdentity.rolloutFeatureProviderIdentity = featureProviderIdentity;
  const pairId = sha256(pairIdentity);

  const policyRuntimeBaselines = [
    capturePolicyRuntimeState(policyA, 'policyA'),
    capturePolicyRuntimeState(policyB, 'policyB')
  ];
  // A true seat swap keeps the exact source state and initiative fixed; only
  // the policy-to-side assignment changes. Flipping unit.side as well would
  // double-swap the roster and preserve policy A's original initiative seat.
  const swappedScenario = clone(scenario);
  const swappedReceiptBindings = RootSource.getWprRootReceiptBindings(swappedScenario, swappedScenario.initialState);
  if ((rootReceiptBindings === null) !== (swappedReceiptBindings === null)
      || (rootReceiptBindings && (rootReceiptBindings.sourceRootReceiptSha256 !== swappedReceiptBindings.sourceRootReceiptSha256
        || rootReceiptBindings.populationRootReceiptSha256 !== swappedReceiptBindings.populationRootReceiptSha256))) {
    throw new Error('seat-swapped R273 scenario changed its immutable source/population root receipts');
  }
  let first;
  let second;
  try {
    restorePolicyRuntimeStates(policyRuntimeBaselines);
    first = getCounterfactual().runEngineSelfPlayMatch({
      scenario,
      policies: { ally: A, enemy: B },
      legalActionsProvider,
      legalActionProviderId,
      legalActionProviderConfigHash,
      maxPlies,
      chaosEruptionInputsProvider,
      chaosRecoveryHealMultiplierProvider,
      chaosOwnerStartProviderId,
      chaosOwnerStartProviderConfigHash,
      branchId: `${scenario.scenarioId}:seat-A-ally:${pairId.slice(0, 12)}`
    });
    restorePolicyRuntimeStates(policyRuntimeBaselines);
    second = getCounterfactual().runEngineSelfPlayMatch({
      scenario: swappedScenario,
      policies: { ally: B, enemy: A },
      legalActionsProvider,
      legalActionProviderId,
      legalActionProviderConfigHash,
      maxPlies,
      chaosEruptionInputsProvider,
      chaosRecoveryHealMultiplierProvider,
      chaosOwnerStartProviderId,
      chaosOwnerStartProviderConfigHash,
      branchId: `${scenario.scenarioId}:seat-A-enemy:${pairId.slice(0, 12)}`
    });
  } finally {
    restorePolicyRuntimeStates(policyRuntimeBaselines);
  }
  const results = [
    terminalResult(first, 'ally', 'enemy', initialStateSha256, scenarioSha256, scenario.randomSeed, simulatorConfigSha256),
    terminalResult(second, 'enemy', 'ally', initialStateSha256, scenarioSha256, scenario.randomSeed, simulatorConfigSha256)
  ];
  const pair = {
    provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
    complete: true,
    terminal: true,
    policyA: { id: A.id, version: A.version, configSha256: A.configSha256 },
    policyB: { id: B.id, version: B.version, configSha256: B.configSha256 },
    initialStateSha256,
    scenarioSha256,
    simulatorConfigSha256,
    seed: scenario.randomSeed,
    ...(rootReceiptBindings ? {
      sourceRootIdentitySha256: rootReceiptBindings.sourceRootIdentitySha256,
      sourceRootReceiptSha256: rootReceiptBindings.sourceRootReceiptSha256,
      populationRootReceiptSha256: rootReceiptBindings.populationRootReceiptSha256,
      rootClusterManifestSha256: rootReceiptBindings.rootClusterManifestSha256
    } : { rootProvenanceStatus: 'unverified_legacy_caller_scenario' }),
    ...(featureProviderIdentity ? {
      rolloutFeatureProviderIdentity: featureProviderIdentity,
      rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256
    } : {}),
    pairId
  };
  const rollouts = [];
  if (rolloutFeatureProvider) {
    rollouts.push(...buildRollouts({
      policy: A, policySeat: 'ally', match: first, initialState: scenario.initialState, scenario,
      rolloutFeatureProvider, rolloutFeatureProviderIdentity: featureProviderIdentity,
      rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256, pairId
    }));
    rollouts.push(...buildRollouts({
      policy: B, policySeat: 'enemy', match: first, initialState: scenario.initialState, scenario,
      rolloutFeatureProvider, rolloutFeatureProviderIdentity: featureProviderIdentity,
      rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256, pairId
    }));
    rollouts.push(...buildRollouts({
      policy: B, policySeat: 'ally', match: second, initialState: swappedScenario.initialState, scenario,
      rolloutFeatureProvider, rolloutFeatureProviderIdentity: featureProviderIdentity,
      rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256, pairId
    }));
    rollouts.push(...buildRollouts({
      policy: A, policySeat: 'enemy', match: second, initialState: swappedScenario.initialState, scenario,
      rolloutFeatureProvider, rolloutFeatureProviderIdentity: featureProviderIdentity,
      rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256, pairId
    }));
  }
  // Mutate ratings only after both terminal games and every requested WPR
  // feature row have validated; a feature failure cannot leave a partial Elo update.
  const elo = eloBoard ? eloBoard.recordPair(pair, results) : null;
  return {
    pair,
    results,
    elo,
    games: [first.row, second.row],
    selectorAudits: [first.trace.selectorAudit, second.trace.selectorAudit],
    rollouts
  };
}

/** Run seat-swapped matches over scenarios; a failed seat or unsupported mechanic blocks the whole pair. */
function runSelfPlayTournament({
  scenarios,
  policies,
  legalActionsProvider,
  legalActionProviderId,
  legalActionProviderConfigHash,
  rolloutFeatureProvider,
  rolloutFeatureProviderIdentity = null,
  maxPlies = 160,
  maxPairs = 1000,
  eloBoard = new EngineSelfPlayElo(),
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null
} = {}) {
  if (!Array.isArray(scenarios) || scenarios.length === 0) throw new TypeError('scenarios must be a nonempty array');
  if (scenarios.length > maxPairs) throw new RangeError(`scenario count exceeds maxPairs=${maxPairs}`);
  const featureProviderIdentity = normalizeRolloutFeatureProviderIdentity(
    rolloutFeatureProvider, rolloutFeatureProviderIdentity
  );
  const featureProviderIdentitySha256 = featureProviderIdentity ? sha256(featureProviderIdentity) : null;
  const A = policyDescriptor(policies?.A, 'policies.A');
  const B = policyDescriptor(policies?.B, 'policies.B');
  const pairs = [], blockedMatches = [], rolloutsByPolicy = {};
  for (const scenario of scenarios) {
    try {
      const result = runSeatSwappedSelfPlayPair({
        scenario, policyA: A, policyB: B,
        legalActionsProvider, legalActionProviderId, legalActionProviderConfigHash,
        maxPlies, eloBoard, rolloutFeatureProvider,
        rolloutFeatureProviderIdentity: featureProviderIdentity,
        chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider,
        chaosOwnerStartProviderId, chaosOwnerStartProviderConfigHash
      });
      pairs.push({ pair: result.pair, results: result.results, elo: result.elo, games: result.games });
      for (const rollout of result.rollouts) {
        const key = `${rollout.policyId}@${rollout.policyVersion}:${rollout.policyConfigSha256}`;
        if (!rolloutsByPolicy[key]) rolloutsByPolicy[key] = [];
        rolloutsByPolicy[key].push(rollout);
      }
    } catch (error) {
      const terminalDiagnostic = buildTerminalBlockerDiagnostic(error);
      const failure = buildSelfPlayBlockerFailure(error);
      blockedMatches.push({
        scenarioId: String(scenario?.scenarioId ?? '(unknown)'),
        initialStateCluster: String(scenario?.initialStateCluster ?? scenario?.scenarioId ?? '(unknown)'),
        ...failure,
        ...(terminalDiagnostic ? { terminalDiagnostic } : {})
      });
    }
  }
  return {
    metadata: {
      schema: 'veyra.engine_selfplay_tournament_research274.v1',
      provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
      simulatorVersion: getCounterfactual().SIMULATION_VERSION,
      legalActionProvider: { id: legalActionProviderId, configSha256: legalActionProviderConfigHash },
      ...(featureProviderIdentity ? {
        rolloutFeatureProviderIdentity: featureProviderIdentity,
        rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256
      } : {}),
      policies: { A: { id: A.id, version: A.version, configSha256: A.configSha256 }, B: { id: B.id, version: B.version, configSha256: B.configSha256 } },
      randomization: 'deterministic_no_luck_channels; exact same seed and canonical initial state; policy seats swapped',
      selectionBoundary: 'both sides receive actor-observable projection and structural candidate handles only',
      qualification: {
        simulatorRelativeOnly: true,
        liveServerParityAuthenticated: false,
        completeRulesetCoverageAuthenticated: false,
        externalPolicyCodeSandboxed: false,
        ratingQualifiedForRealPlayers: false
      }
    },
    pairs,
    rolloutsByPolicy,
    blockedMatches,
    elo: { leaderboard: eloBoard.leaderboard(), history: eloBoard.history }
  };
}

/**
 * Round-robin policy league. Every scheduled policy pair is played twice on
 * each same root/seed with seats swapped; only fully completed pairs are rated.
 */
function runRoundRobinSelfPlayTournament({
  scenarios,
  policies,
  legalActionsProvider,
  legalActionProviderId,
  legalActionProviderConfigHash,
  rolloutFeatureProvider,
  rolloutFeatureProviderIdentity = null,
  maxPlies = 160,
  maxPairs = 10000,
  eloBoard = new EngineSelfPlayElo(),
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null
} = {}) {
  if (!Array.isArray(scenarios) || !scenarios.length) throw new TypeError('scenarios must be a nonempty array');
  if (!Array.isArray(policies) || policies.length < 2) throw new TypeError('at least two policies are required');
  const featureProviderIdentity = normalizeRolloutFeatureProviderIdentity(
    rolloutFeatureProvider, rolloutFeatureProviderIdentity
  );
  const featureProviderIdentitySha256 = featureProviderIdentity ? sha256(featureProviderIdentity) : null;
  const frozen = policies.map((p, i) => policyDescriptor(p, `policies[${i}]`));
  if (new Set(frozen.map(policyKey)).size !== frozen.length) throw new TypeError('round-robin policies must be unique frozen configurations');
  const schedule = [];
  for (let i = 0; i < frozen.length; i++) for (let j = i + 1; j < frozen.length; j++) {
    for (const scenario of scenarios) schedule.push({ policyA: frozen[i], policyB: frozen[j], scenario });
  }
  if (schedule.length > maxPairs) throw new RangeError(`round-robin schedule ${schedule.length} exceeds maxPairs=${maxPairs}`);
  const pairs = [], blockedMatches = [], rolloutsByPolicy = {};
  for (const entry of schedule) {
    const { policyA, policyB, scenario } = entry;
    try {
      const result = runSeatSwappedSelfPlayPair({
        scenario, policyA, policyB,
        legalActionsProvider, legalActionProviderId, legalActionProviderConfigHash,
        maxPlies, eloBoard, rolloutFeatureProvider,
        rolloutFeatureProviderIdentity: featureProviderIdentity,
        chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider,
        chaosOwnerStartProviderId, chaosOwnerStartProviderConfigHash
      });
      pairs.push({ pair: result.pair, results: result.results, elo: result.elo, games: result.games });
      for (const rollout of result.rollouts) {
        const key = `${rollout.policyId}@${rollout.policyVersion}:${rollout.policyConfigSha256}`;
        if (!rolloutsByPolicy[key]) rolloutsByPolicy[key] = [];
        rolloutsByPolicy[key].push(rollout);
      }
    } catch (error) {
      const terminalDiagnostic = buildTerminalBlockerDiagnostic(error);
      const failure = buildSelfPlayBlockerFailure(error);
      blockedMatches.push({
        scenarioId: String(scenario?.scenarioId ?? '(unknown)'),
        initialStateCluster: String(scenario?.initialStateCluster ?? scenario?.scenarioId ?? '(unknown)'),
        policyA: policyKey(policyA), policyB: policyKey(policyB),
        ...failure,
        ...(terminalDiagnostic ? { terminalDiagnostic } : {})
      });
    }
  }
  return {
    metadata: {
      schema: 'veyra.engine_selfplay_round_robin_research274.v1',
      provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
      simulatorVersion: getCounterfactual().SIMULATION_VERSION,
      legalActionProvider: { id: legalActionProviderId, configSha256: legalActionProviderConfigHash },
      ...(featureProviderIdentity ? {
        rolloutFeatureProviderIdentity: featureProviderIdentity,
        rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256
      } : {}),
      policies: frozen.map(p => ({ id: p.id, version: p.version, configSha256: p.configSha256 })),
      schedule: 'all unordered policy pairs x each scenario x both seat assignments',
      pairCountPlanned: schedule.length,
      pairCountComplete: pairs.length,
      pairCountBlocked: blockedMatches.length,
      randomization: 'deterministic_no_luck_channels; same root and seed; policy seats swapped',
      qualification: {
        simulatorRelativeOnly: true,
        liveServerParityAuthenticated: false,
        completeRulesetCoverageAuthenticated: false,
        externalPolicyCodeSandboxed: false,
        ratingQualifiedForRealPlayers: false
      }
    },
    pairs, rolloutsByPolicy, blockedMatches,
    elo: { leaderboard: eloBoard.leaderboard(), history: eloBoard.history }
  };
}

/** Build action-value rows from multi-seed terminal counterfactual oracles. */
const PRIMARY_TERMINAL_UTILITY_EVALUATOR = Object.freeze({
  id: 'r173-terminal-predicate-winner-map',
  version: '1'
});
const INDEPENDENT_TERMINAL_UTILITY_EVALUATOR = Object.freeze({
  id: 'r273-final-roster-survivor-recount',
  version: '1'
});

// Independent scoring implementation: recompute the winning side from the
// final roster's living units. This intentionally does not call the R173
// evaluateTerminalState() predicate or trust its winnerSide/terminalUtility.
function evaluateTerminalUtilityFromFinalRoster(finalRoster, perspectiveSide) {
  if (!Array.isArray(finalRoster) || finalRoster.length === 0) {
    const error = new TypeError('independent terminal utility evaluator requires a nonempty final roster');
    error.code = 'ACTION_ORACLE_FINAL_ROSTER_INVALID';
    throw error;
  }
  if (!['ally', 'enemy'].includes(perspectiveSide)) {
    throw new TypeError('independent terminal utility perspectiveSide must be ally or enemy');
  }
  const livingBySide = { ally: 0, enemy: 0 };
  for (let index = 0; index < finalRoster.length; index++) {
    const unit = finalRoster[index];
    if (!unit || typeof unit !== 'object' || Array.isArray(unit)
        || !['ally', 'enemy'].includes(unit.side)
        || typeof unit.alive !== 'boolean'
        || typeof unit.hp !== 'number' || !Number.isFinite(unit.hp) || unit.hp < 0
        || unit.alive !== (unit.hp > 0)) {
      const error = new TypeError(`independent terminal utility evaluator received an invalid final combatant at index ${index}`);
      error.code = 'ACTION_ORACLE_FINAL_ROSTER_INVALID';
      throw error;
    }
    if (unit.alive) livingBySide[unit.side]++;
  }
  if (livingBySide.ally > 0 && livingBySide.enemy > 0) {
    const error = new Error('independent terminal utility evaluator received a nonterminal final roster');
    error.code = 'ACTION_ORACLE_FINAL_ROSTER_NOT_TERMINAL';
    error.livingBySide = livingBySide;
    throw error;
  }
  if (livingBySide.ally === 0 && livingBySide.enemy === 0) {
    const error = new Error('simultaneous elimination has no independently knowable winner or confirmed draw');
    error.code = 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN';
    error.livingBySide = livingBySide;
    throw error;
  }
  const winnerSide = livingBySide.ally > 0 ? 'ally' : 'enemy';
  return {
    status: 'known_terminal_winner',
    winnerSide,
    perspectiveSide,
    utility: winnerSide === perspectiveSide ? 1 : 0,
    livingBySide
  };
}

function validatePrimaryActionTerminalTrace(row, trace, actionKey = 'candidate') {
  const reject = message => {
    const error = new Error(message);
    error.code = 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH';
    throw error;
  };
  if (!row || typeof row.branchId !== 'string' || !row.branchId.trim()
      || !trace || typeof trace.branchId !== 'string'
      || trace.branchId !== row.branchId || !Array.isArray(trace.events)
      || trace.events.length === 0) {
    reject('terminal trace is missing, malformed, or not bound to the candidate branch');
  }
  const terminalEvent = trace.events[trace.events.length - 1];
  const expectedTerminalEventId = trace.branchId + ':terminal';
  if (!terminalEvent || terminalEvent.type !== 'terminal'
      || (terminalEvent.branchId != null && terminalEvent.branchId !== trace.branchId)
      || terminalEvent.eventId !== expectedTerminalEventId
      || row.terminalEventId !== expectedTerminalEventId) {
    reject('last branch event is missing, non-terminal, or not the registered terminal event for this exact branch');
  }
  const terminalFinalStateSha256 = getCounterfactual().hashJson(trace.finalState);
  if (!/^[a-f0-9]{64}$/i.test(row.finalStateHash || '')
      || !terminalEvent.finalStateHash
      || terminalEvent.finalStateHash !== row.finalStateHash
      || terminalFinalStateSha256 !== row.finalStateHash) {
    reject('terminal event does not bind to the actual branch final state for action ' + actionKey);
  }
  return terminalEvent;
}

function projectPrimaryActionTerminalOutcome(rankedAction, terminalEvent) {
  const reject = (message, code = 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH') => {
    const error = new Error(message);
    error.code = code;
    throw error;
  };
  // The terminal trace shape is validated before outcome knownness is
  // interpreted. An ordinary/missing last event cannot be downgraded into
  // an excluded "unknown outcome" candidate.
  if (!terminalEvent || terminalEvent.type !== 'terminal') {
    reject('the last branch event must be a structurally valid terminal event');
  }
  if (terminalEvent.outcomeKnown === false) {
    const completeUnknownEvent = Object.prototype.hasOwnProperty.call(terminalEvent, 'winnerSide')
      && terminalEvent.winnerSide === null
      && Object.prototype.hasOwnProperty.call(terminalEvent, 'draw')
      && terminalEvent.draw === null;
    const completeUnknownSummary = rankedAction
      && Object.prototype.hasOwnProperty.call(rankedAction, 'winnerSide')
      && rankedAction.winnerSide === null
      && Object.prototype.hasOwnProperty.call(rankedAction, 'draw')
      && rankedAction.draw === null
      && Object.prototype.hasOwnProperty.call(rankedAction, 'outcomeKnown')
      && rankedAction.outcomeKnown === false;
    if (!completeUnknownEvent || !completeUnknownSummary) {
      reject('unknown terminal event/summary must carry the exact winnerSide:null/draw:null/outcomeKnown:false tuple');
    }
    reject('primary terminal trace event explicitly marks its outcome unresolved',
      'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN');
  }
  if (terminalEvent.outcomeKnown !== true
      || !['ally', 'enemy', 'draw'].includes(terminalEvent.winnerSide)
      || typeof terminalEvent.draw !== 'boolean'
      || terminalEvent.draw !== (terminalEvent.winnerSide === 'draw')) {
    reject('primary terminal trace event does not carry a complete winnerSide/draw/outcomeKnown tuple');
  }
  if (rankedAction?.outcomeKnown === false) {
    reject('ranked action marks outcome unknown while its bound terminal event is complete');
  }
  if (!rankedAction || !['ally', 'enemy', 'draw'].includes(rankedAction.winnerSide)
      || rankedAction.winnerSide !== terminalEvent.winnerSide) {
    reject('ranked action winnerSide disagrees with its primary terminal trace event');
  }
  const rankedDrawPresent = Object.prototype.hasOwnProperty.call(rankedAction, 'draw');
  if (rankedDrawPresent
      && (typeof rankedAction.draw !== 'boolean' || rankedAction.draw !== terminalEvent.draw)) {
    reject('ranked action draw flag disagrees with its primary terminal trace event');
  }
  const rankedOutcomeKnownPresent = Object.prototype.hasOwnProperty.call(rankedAction, 'outcomeKnown');
  if (rankedOutcomeKnownPresent
      && (typeof rankedAction.outcomeKnown !== 'boolean' || rankedAction.outcomeKnown !== true)) {
    reject('ranked action outcomeKnown flag is not true');
  }
  return {
    winnerSide: terminalEvent.winnerSide,
    draw: terminalEvent.draw,
    outcomeKnown: terminalEvent.outcomeKnown
  };
}

function generateActionValueRows({
  scenarios,
  legalActionsProvider,
  legalActionProviderId,
  legalActionProviderConfigHash,
  opponentPolicy,
  opponentPolicyId,
  opponentPolicyVersion,
  opponentPolicyConfigHash,
  continuationPolicy = 'actor_observable_policy',
  actorObservablePolicy = null,
  actorObservablePolicyId = null,
  actorObservablePolicyVersion = null,
  actorObservablePolicyConfigHash = null,
  actionFeatureProvider,
  perspectiveSide = 'ally',
  searchPlies = 4,
  nodeBudget = 1500,
  maxPlies = 120,
  maxCandidates = 128,
  maxTotalBranches = 10000,
  weights = {},
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null,
  decisionBaselinePolicies = []
} = {}) {
  if (!Array.isArray(scenarios) || scenarios.length < 2) throw new TypeError('at least two paired decision scenarios are required');
  if (typeof actionFeatureProvider !== 'function') throw new TypeError('actor-observable actionFeatureProvider is required');
  if (continuationPolicy !== 'actor_observable_policy' || typeof actorObservablePolicy !== 'function') {
    throw new TypeError('action oracle generation requires an explicit actor-observable continuation policy');
  }
  requireText(actorObservablePolicyId, 'actorObservablePolicyId');
  requireText(actorObservablePolicyVersion, 'actorObservablePolicyVersion');
  requireDigest(actorObservablePolicyConfigHash, 'actorObservablePolicyConfigHash');
  const baselineDescriptors = validateDecisionBaselinePolicies(decisionBaselinePolicies);
  const rootReceiptBindingsByScenarioId = new Map();
  const stateGroups = new Map();
  for (const scenario of scenarios) {
    // R557 descendants must pass the pinned producer verifier before entering
    // the paired action oracle. Non-R557 diagnostic scenarios remain supported.
    const rootReceiptBindings = RootSource.getWprRootReceiptBindings(scenario, scenario.initialState);
    if (rootReceiptBindings) {
      rootReceiptBindingsByScenarioId.set(String(scenario.scenarioId), rootReceiptBindings);
    }
    const stateHash = getCounterfactual().hashJson(scenario.initialState);
    const cluster = requireText(scenario.initialStateCluster, `scenario ${scenario.scenarioId}.initialStateCluster`);
    if (!stateGroups.has(stateHash)) stateGroups.set(stateHash, { cluster, scenarios: [] });
    const group = stateGroups.get(stateHash);
    if (group.cluster !== cluster) throw new Error('same root state was assigned to different initialStateCluster values');
    group.scenarios.push(scenario);
  }
  for (const [stateHash, group] of stateGroups) {
    if (group.scenarios.length < 2) throw new Error(`root ${stateHash} has fewer than two paired scenarios`);
  }
  const outputRows = [], blocked = [];
  const terminalUtilityRunAudit = {
    expectedComparisonCount: 0,
    comparisonsAttempted: 0,
    matchedCount: 0,
    rejectedCount: 0,
    unresolvedCount: 0,
    rootsAccepted: 0,
    rootsRejected: 0
  };
  for (const [stateHash, group] of stateGroups) {
    const rootTerminalAudit = {
      expectedComparisonCount: 0,
      comparisonsAttempted: 0,
      matchedCount: 0,
      rejectedCount: 0,
      unresolvedCount: 0
    };
    try {
      const scenarioPairing = validateR557NoLuckBranchGroup(group);
      const comparison = getCounterfactual().runCounterfactualActionComparison({
        scenarios: group.scenarios,
        legalActionsProvider,
        opponentPolicy, opponentPolicyId, opponentPolicyVersion, opponentPolicyConfigHash,
        legalActionProviderId, legalActionProviderConfigHash,
        continuationPolicy,
        informationMode: 'full_information_diagnostic',
        actorObservablePolicy, actorObservablePolicyId, actorObservablePolicyVersion, actorObservablePolicyConfigHash,
        perspectiveSide, searchPlies, nodeBudget, maxPlies, maxCandidates, maxTotalBranches, weights,
        chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider,
        chaosOwnerStartProviderId, chaosOwnerStartProviderConfigHash
      });
      const declaredPrimaryUtilityEvaluator = comparison.metadata?.terminalUtilityEvaluator;
      if (declaredPrimaryUtilityEvaluator?.id !== PRIMARY_TERMINAL_UTILITY_EVALUATOR.id
          || declaredPrimaryUtilityEvaluator?.version !== PRIMARY_TERMINAL_UTILITY_EVALUATOR.version) {
        const error = new Error('counterfactual runner did not declare the maintained primary terminal utility evaluator identity');
        error.code = 'ACTION_ORACLE_PRIMARY_UTILITY_EVALUATOR_UNBOUND';
        throw error;
      }
      const byScenario = new Map();
      for (const decision of comparison.decisions) byScenario.set(decision.scenarioId, decision);
      const reference = group.scenarios.map(s => byScenario.get(String(s.scenarioId)));
      if (reference.some(row => !row)) throw new Error('counterfactual runner omitted one paired decision scenario');
      const firstDecision = reference[0];
      rootTerminalAudit.expectedComparisonCount = firstDecision.rankedActions.length * reference.length;
      terminalUtilityRunAudit.expectedComparisonCount += rootTerminalAudit.expectedComparisonCount;
      const actorId = firstDecision.actorId;
      const preparedDecisionStateHash = String(firstDecision.initialStateHash);
      if (reference.some(decision => decision.initialStateHash !== preparedDecisionStateHash)) {
        throw new Error('paired seeds do not produce an identical post-owner-start decision state');
      }
      const rootLegalActions = firstDecision.rootLegalActions;
      if (!Array.isArray(rootLegalActions) || rootLegalActions.length !== firstDecision.rootActionSet.legalActionCount) {
        throw new Error('counterfactual result does not retain its exact preflight legal actions');
      }
      const selectorInput = getCounterfactual().buildActorObservableSelectorInput({
        roster: firstDecision.rootDecisionState,
        actorId,
        legalActions: rootLegalActions,
        perspectiveSide,
        ply: 0
      });
      const candidateKeys = new Set(firstDecision.rankedActions.map(row => row.actionKey));
      const actionIdByHandle = new Map(firstDecision.rankedActions.map(row => [
        selectorInput.candidates[row.candidateIndex]?.handle, row.actionKey
      ]));
      const decisionBaselineSelections = selectDecisionBaselineActions({
        policies: baselineDescriptors, selectorInput, actionIdByHandle
      });
      const candidateSet = actionSetDisposition(firstDecision.rootActionSet);
      if (!Array.isArray(comparison.traces)) {
        throw new Error('independent terminal utility audit requires the complete branch trace set');
      }
      const enumeratedCandidateIdentities = firstDecision.rankedActions.map(ranked => {
        const candidate = selectorInput.candidates[ranked.candidateIndex];
        if (!candidate) throw new Error('enumerated candidate identity is missing from the root selector projection');
        const skillName = typeof candidate.skill === 'string' && candidate.skill.trim()
          ? candidate.skill
          : (typeof candidate.skill?.name === 'string' && candidate.skill.name.trim()
            ? candidate.skill.name : null);
        return { actionId: ranked.actionKey, skillName };
      });
      if (new Set(enumeratedCandidateIdentities.map(row => row.actionId)).size
          !== enumeratedCandidateIdentities.length) {
        throw new Error('enumerated candidate identity manifest contains duplicate action IDs');
      }
      const actions = [];
      const terminalUtilityAudits = [];
      const excludedCandidateOutcomes = [];
      for (const ranked of firstDecision.rankedActions) {
        const index = ranked.candidateIndex;
        const candidate = selectorInput.candidates[index];
        if (!candidate) throw new Error(`actor-observable candidate projection missing index ${index}`);
        const features = checkedFeatures(actionFeatureProvider(selectorInput.observation, candidate, {
          initialStateCluster: group.cluster,
          rootStateSha256: preparedDecisionStateHash,
          perspective: 'self'
        }), 'actionFeatureProvider');
        const scenarioUtilities = [];
        const unresolvedScenarioIds = [];
        for (const decision of reference) {
          rootTerminalAudit.comparisonsAttempted++;
          terminalUtilityRunAudit.comparisonsAttempted++;
          let row = null;
          let trace = null;
          let terminalEvent = null;
          let fullBranchRow = null;
          try {
            row = decision.rankedActions.find(candidateRow => candidateRow.actionKey === ranked.actionKey);
            if (!row || row.branchTraceComplete !== true
                || !Number.isSafeInteger(row.traceIndex) || row.traceIndex < 0
                || row.traceIndex >= comparison.traces.length) {
              const error = new Error(`paired terminal branch missing, incomplete, or not bound to a trace for action ${ranked.actionKey}`);
              error.code = 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH';
              throw error;
            }
            trace = comparison.traces[row.traceIndex];
            const fullBranchRows = Array.isArray(comparison.rows)
              ? comparison.rows.filter(branchRow => branchRow?.branchId === row.branchId) : [];
            fullBranchRow = fullBranchRows.length === 1 ? fullBranchRows[0] : null;
            const expectedTerminalEventId = `${row.branchId}:terminal`;
            if (!trace || trace.branchId !== row.branchId || !Array.isArray(trace.finalState)
                || !Array.isArray(trace.events) || trace.events.length === 0
                || !fullBranchRow
                || fullBranchRow.terminalEventId !== expectedTerminalEventId
                || fullBranchRow.finalStateHash !== row.finalStateHash) {
              const error = new Error(`terminal trace/full branch receipt identity missing or mismatched for action ${ranked.actionKey}`);
              error.code = 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH';
              throw error;
            }
            terminalEvent = validatePrimaryActionTerminalTrace(fullBranchRow, trace, ranked.actionKey);
            // Only after the final event is proven to be the terminal event
            // bound to this branch and final state may explicit unknownness be
            // classified as a candidate-level exclusion.
            const primaryOutcome = projectPrimaryActionTerminalOutcome(row, terminalEvent);
            if (!Number.isFinite(row.terminalUtility)) {
              const error = new Error(`terminal utility is missing or non-finite for action ${ranked.actionKey}`);
              error.code = 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH';
              throw error;
            }
            const finalStateSha256 = getCounterfactual().hashJson(trace.finalState);
            if (terminalEvent.finalStateHash !== row.finalStateHash
                || finalStateSha256 !== row.finalStateHash) {
              const error = new Error(`terminal trace does not bind to the primary final-state receipt for action ${ranked.actionKey}`);
              error.code = 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH';
              throw error;
            }
            const independent = evaluateTerminalUtilityFromFinalRoster(trace.finalState, perspectiveSide);
            const primaryUtility = row.terminalUtility;
            const primaryWinnerSide = primaryOutcome.winnerSide;
            const expectedPrimaryUtility = primaryWinnerSide === 'draw' ? 0.5
              : (primaryWinnerSide === perspectiveSide ? 1 : 0);
            if (!['ally', 'enemy', 'draw'].includes(primaryWinnerSide)
                || primaryUtility !== expectedPrimaryUtility
                || independent.winnerSide !== primaryWinnerSide
                || independent.utility !== primaryUtility) {
              const error = new Error(`independent terminal utility disagreement for action ${ranked.actionKey} in scenario ${decision.scenarioId}`);
              error.code = 'ACTION_ORACLE_TERMINAL_UTILITY_DISAGREEMENT';
              error.primaryEvaluator = {
                id: PRIMARY_TERMINAL_UTILITY_EVALUATOR.id,
                version: PRIMARY_TERMINAL_UTILITY_EVALUATOR.version,
                winnerSide: primaryWinnerSide,
                utility: primaryUtility
              };
              error.independentEvaluator = {
                id: INDEPENDENT_TERMINAL_UTILITY_EVALUATOR.id,
                version: INDEPENDENT_TERMINAL_UTILITY_EVALUATOR.version,
                winnerSide: independent.winnerSide,
                utility: independent.utility
              };
              throw error;
            }
            terminalUtilityAudits.push({
              scenarioId: String(decision.scenarioId),
              actionId: ranked.actionKey,
              branchId: row.branchId,
              terminalEventId: terminalEvent.eventId,
              finalStateSha256,
              primaryWinnerSide,
              primaryDraw: primaryOutcome.draw,
              primaryOutcomeKnown: primaryOutcome.outcomeKnown,
              primaryUtility,
              independentWinnerSide: independent.winnerSide,
              independentUtility: independent.utility,
              agreement: true
            });
            rootTerminalAudit.matchedCount++;
            terminalUtilityRunAudit.matchedCount++;
            scenarioUtilities.push({ scenarioId: String(decision.scenarioId), utility: primaryUtility });
          } catch (error) {
            const unresolved = error.code === 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN';
            if (unresolved) {
              rootTerminalAudit.unresolvedCount++;
              terminalUtilityRunAudit.unresolvedCount++;
              unresolvedScenarioIds.push({
                scenarioId: String(decision.scenarioId),
                reasonCode: typeof error.code === 'string'
                  ? error.code : 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN',
                // Persist the exact terminal branch identity that justified
                // candidate-local exclusion. The trainer can then revalidate
                // event/branch/final-state provenance without inventing utility.
                branchId: fullBranchRow.branchId,
                terminalEventId: terminalEvent.eventId,
                finalStateSha256: fullBranchRow.finalStateHash,
                terminalEventType: terminalEvent.type,
                outcomeKnown: terminalEvent.outcomeKnown,
                winnerSide: terminalEvent.winnerSide,
                draw: terminalEvent.draw
              });
              // A single unknown candidate outcome does not invalidate the
              // independently terminal-verified siblings at this root. Keep
              // the candidate excluded from fitting; do not invent a utility.
              continue;
            }
            rootTerminalAudit.rejectedCount++;
            terminalUtilityRunAudit.rejectedCount++;
            error.terminalUtilityAudit = {
              comparisonsAttempted: rootTerminalAudit.comparisonsAttempted,
              matchedCount: rootTerminalAudit.matchedCount,
              rejectedCount: rootTerminalAudit.rejectedCount,
              unresolvedCount: rootTerminalAudit.unresolvedCount
            };
            throw error;
          }
        }
        if (unresolvedScenarioIds.length > 0) {
          excludedCandidateOutcomes.push({
            actionId: ranked.actionKey,
            skillName: typeof candidate.skill === 'string'
              ? candidate.skill
              : (typeof candidate.skill?.name === 'string' ? candidate.skill.name : null),
            status: 'excluded_unresolved_terminal_outcome',
            reasonCode: 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN',
            unresolvedScenarioIds
          });
          continue;
        }
        if (scenarioUtilities.length !== reference.length) {
          const error = new Error('scoreable action does not have one verified terminal outcome for every paired scenario');
          error.code = 'ACTION_ORACLE_CANDIDATE_OUTCOME_COVERAGE_INCOMPLETE';
          throw error;
        }
        actions.push({
          actionId: ranked.actionKey,
          features,
          pairedScenarioCount: scenarioUtilities.length,
          meanUtility: scenarioUtilities.reduce((sum, row) => sum + row.utility, 0) / scenarioUtilities.length,
          scenarioUtilities
        });
      }
      if (actions.length === 0) {
        const everyEnumeratedCandidateExcludedForUnknownOutcome =
          firstDecision.rankedActions.length > 0
          && excludedCandidateOutcomes.length === firstDecision.rankedActions.length
          && rootTerminalAudit.rejectedCount === 0
          && rootTerminalAudit.unresolvedCount > 0;
        const error = new Error(everyEnumeratedCandidateExcludedForUnknownOutcome
          ? 'every enumerated action has an unresolved terminal outcome; no candidate label can be emitted'
          : 'no action has complete, independently verified terminal outcomes across every paired scenario');
        error.code = everyEnumeratedCandidateExcludedForUnknownOutcome
          ? 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN'
          : 'ACTION_ORACLE_NO_SCOREABLE_CANDIDATES';
        throw error;
      }
      const candidateOutcomesComplete = actions.every(action =>
        action.pairedScenarioCount === reference.length
        && action.scenarioUtilities.length === reference.length);
      if (!candidateOutcomesComplete) {
        const error = new Error('an emitted action row is missing a verified terminal outcome for a paired scenario');
        error.code = 'ACTION_ORACLE_CANDIDATE_OUTCOME_COVERAGE_INCOMPLETE';
        throw error;
      }
      for (const decision of reference) {
        const keys = new Set(decision.rankedActions.map(row => row.actionKey));
        if (keys.size !== candidateKeys.size || [...candidateKeys].some(key => !keys.has(key))) {
          throw new Error('paired scenarios did not reproduce the identical root legal action set');
        }
      }
      terminalUtilityRunAudit.rootsAccepted++;
      outputRows.push({
        provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
        complete: true,
        terminal: true,
        candidateSetComplete: candidateSet.candidateSetComplete,
        candidateSetScope: candidateSet.candidateSetScope,
        globalOptimalActionLabelEligible: candidateSet.candidateSetComplete
          && excludedCandidateOutcomes.length === 0,
        // This boolean covers only candidates emitted in this row. The full
        // enumerated set can still be partial and unresolved outcomes remain
        // separately counted/excluded below.
        candidateOutcomesComplete: true,
        candidateOutcomeScope: 'complete_terminal_pairs_for_emitted_candidates_only',
        enumeratedCandidateIdentities,
        candidateOutcomeCoverage: {
          schema: 'veyra.action_candidate_outcome_coverage.r390.v1',
          enumeratedCandidateCount: firstDecision.rankedActions.length,
          scoredCandidateCount: actions.length,
          excludedUnresolvedCandidateCount: excludedCandidateOutcomes.length,
          pairedScenarioCount: reference.length,
          emittedCandidateOutcomesComplete: true,
          allEnumeratedCandidateOutcomesComplete: excludedCandidateOutcomes.length === 0,
          globalOptimalActionLabelEligible: candidateSet.candidateSetComplete
            && excludedCandidateOutcomes.length === 0,
          qualificationEligible: false
        },
        excludedCandidateOutcomes,
        decisionBaselineSelections,
        stateHash: preparedDecisionStateHash,
        sourceInitialStateSha256: getCounterfactual().hashJson(group.scenarios[0].initialState),
        sourceInitialStateSnapshot: structuredClone(group.scenarios[0].initialState),
        initialStateCluster: group.cluster,
        ...(scenarioPairing ? { scenarioPairing } : {}),
        continuationPolicyId: comparison.metadata.continuationPolicy.id,
        continuationPolicyVersion: comparison.metadata.continuationPolicy.version,
        continuationPolicyConfigSha256: comparison.metadata.continuationPolicy.configSha256,
        simulatorVersion: comparison.metadata.simulationVersion,
        informationMode: 'full_information_diagnostic',
        actorObservableActionFeatures: true,
        terminalUtilityEvaluatorAgreement: {
          schema: 'veyra.action_terminal_utility_agreement.r390.v1',
          primaryEvaluator: PRIMARY_TERMINAL_UTILITY_EVALUATOR,
          independentEvaluator: INDEPENDENT_TERMINAL_UTILITY_EVALUATOR,
          comparisonUnit: 'one_terminal_counterfactual_per_candidate_per_paired_scenario',
          expectedComparisonCount: rootTerminalAudit.expectedComparisonCount,
          comparisonsAttempted: rootTerminalAudit.comparisonsAttempted,
          matchedCount: rootTerminalAudit.matchedCount,
          rejectedCount: rootTerminalAudit.rejectedCount,
          unresolvedCount: rootTerminalAudit.unresolvedCount,
          comparedBranchCount: terminalUtilityAudits.length,
          allBranchesAgree: rootTerminalAudit.comparisonsAttempted === firstDecision.rankedActions.length * reference.length
            && rootTerminalAudit.matchedCount === firstDecision.rankedActions.length * reference.length
            && rootTerminalAudit.rejectedCount === 0 && rootTerminalAudit.unresolvedCount === 0,
          disposition: excludedCandidateOutcomes.length > 0
            ? 'scoreable_candidate_subset_only_unresolved_candidates_excluded'
            : 'all_candidate_seed_branches_matched',
          branchAudits: terminalUtilityAudits
        },
        sourceScenarioProvenance: group.scenarios.map(scenario => ({
          scenarioId: String(scenario.scenarioId),
          sourceMatchId: String(scenario.sourceMatchId),
          syntheticOnly: scenario.syntheticOnly === true,
          sourceEvidenceRef: scenario.syntheticOnly ? null : scenario.sourceEvidenceRef,
          sourceEvidenceSha256: scenario.syntheticOnly ? null : String(scenario.sourceEvidenceSha256).toLowerCase(),
          initialStateEvidenceRef: scenario.syntheticOnly ? null : scenario.initialStateEvidenceRef,
          rootReceiptBindings: rootReceiptBindingsByScenarioId.get(String(scenario.scenarioId)) || null
        })),
        actions
      });
    } catch (error) {
      terminalUtilityRunAudit.rootsRejected++;
      blocked.push({
        stateHash,
        initialStateCluster: group.cluster,
        code: error.code || 'ACTION_ORACLE_BLOCKED',
        message: String(error.message || error),
        terminalUtilityAudit: {
          primaryEvaluator: PRIMARY_TERMINAL_UTILITY_EVALUATOR,
          independentEvaluator: INDEPENDENT_TERMINAL_UTILITY_EVALUATOR,
          expectedComparisonCount: rootTerminalAudit.expectedComparisonCount,
          comparisonsAttempted: rootTerminalAudit.comparisonsAttempted,
          matchedCount: rootTerminalAudit.matchedCount,
          rejectedCount: rootTerminalAudit.rejectedCount,
          unresolvedCount: rootTerminalAudit.unresolvedCount,
          disposition: rootTerminalAudit.unresolvedCount > 0 ? 'root_quarantined_unresolved_outcome'
            : rootTerminalAudit.rejectedCount > 0 ? 'root_quarantined_rejected_comparison'
              : rootTerminalAudit.matchedCount > 0 ? 'root_quarantined_after_terminal_utility_checks'
                : 'root_quarantined_before_terminal_utility_comparison'
        }
      });
    }
  }
  return {
    metadata: {
      schema: 'veyra.engine_selfplay_action_oracle_research274.v2',
      provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
      metricBasis: 'paired_terminal_counterfactual_oracle_from_engine_generated_actions',
      randomness: 'deterministic_no_luck_channels; seed scenarios paired by identical root state and action execution key',
      informationMode: 'full_information_diagnostic',
      featureBoundary: 'action features are derived from actor-observable projections; full-information simulator is still used for branch transitions',
      terminalUtilityEvaluators: {
        primary: PRIMARY_TERMINAL_UTILITY_EVALUATOR,
        independent: INDEPENDENT_TERMINAL_UTILITY_EVALUATOR,
        agreementRequired: true,
        independentMethod: 'recount living ally/enemy combatants from each trace finalState without calling the primary terminal-state predicate',
        supportedOutcomeScope: 'known single-side elimination only',
        confirmedDrawDisposition: 'not_emitted_by_current_R173_elimination_only_branch_runner; any future draw source requires an explicit independently verifiable draw receipt',
        unresolvedOutcomeDisposition: 'blocked_not_draw'
      },
      terminalUtilityAuditSummary: {
        schema: 'veyra.action_terminal_utility_audit_summary.r390.v1',
        comparisonUnit: 'one_terminal_counterfactual_per_candidate_per_paired_scenario',
        expectedComparisonCount: terminalUtilityRunAudit.expectedComparisonCount,
        comparisonsAttempted: terminalUtilityRunAudit.comparisonsAttempted,
        matchedCount: terminalUtilityRunAudit.matchedCount,
        rejectedCount: terminalUtilityRunAudit.rejectedCount,
        unresolvedCount: terminalUtilityRunAudit.unresolvedCount,
        rootsAccepted: terminalUtilityRunAudit.rootsAccepted,
        rootsRejected: terminalUtilityRunAudit.rootsRejected,
        disposition: terminalUtilityRunAudit.rootsRejected === 0 ? 'all_roots_terminal_utility_verified'
          : 'one_or_more_roots_quarantined'
      },
      qualification: { serverLegalActionParityAuthenticated: false, fullRulesetCoverageAuthenticated: false, actorObservableFeatureBoundary: true, policyQualified: false }
    },
    rows: outputRows,
    blocked
  };
}

function deepFreezeModelSnapshot(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreezeModelSnapshot(value[key]);
    Object.freeze(value);
  }
  return value;
}

function immutableModelSnapshot(model, kind) {
  if (!model || typeof model !== 'object' || Array.isArray(model)) throw new TypeError(`${kind} model must be an object`);
  return deepFreezeModelSnapshot(clone(model));
}

/**
 * Bind a trainer output to both the live decision function and the simulator
 * policy descriptor. Exact policy identity prevents a WPR model trained for one
 * frozen strategy from being attached to another. Candidate artifacts require
 * an explicit research opt-in; this does not mark them production-qualified.
 */
function createTrainedPolicyRuntime({
  artifacts, policy, actionValueContinuationPolicy, actionFeatureProvider, wprFeatureProvider,
  wprFeatureProviderIdentity = null, wprFeatureProviderIdentitySha256 = null,
  allowResearchCandidate = false, includeWpr = true
} = {}) {
  const descriptor = policyDescriptor(policy, 'policy');
  const continuation = policyDescriptor(actionValueContinuationPolicy, 'actionValueContinuationPolicy');
  if (allowResearchCandidate !== true) {
    const error = new Error('trained artifacts are research candidates; pass allowResearchCandidate:true to execute them');
    error.code = 'ENGINE_SELF_PLAY_MODEL_NOT_QUALIFIED';
    throw error;
  }
  if (!artifacts || artifacts.schema !== 'veyra.engine_selfplay_models_research274.v1'
      || artifacts.promotion?.qualified !== false) throw new TypeError('valid Research274 candidate artifacts are required');
  if (typeof actionFeatureProvider !== 'function') throw new TypeError('actionFeatureProvider is required');
  const actionModel = immutableModelSnapshot(artifacts.actionValue?.model, 'action-value');
  Learning.validateActionValueModel(actionModel);
  if (actionModel?.kind !== 'engine_action_value'
      || actionModel.policyVersion !== continuation.version
      || actionModel.continuationPolicyId !== continuation.id
      || actionModel.continuationPolicyConfigSha256 !== continuation.configSha256
      || actionModel.simulatorVersion !== getCounterfactual().SIMULATION_VERSION) {
    throw new TypeError('action-value model provenance must match the declared continuation policy id/version/configuration');
  }
  const strategyOptions = {
    actionValueModel: actionModel,
    actionFeatureProvider: ({ observation, candidate }) => checkedFeatures(
      actionFeatureProvider(observation, candidate), 'live actionFeatureProvider')
  };
  let wprModel = null;
  let outcomeEvaluator = null;
  if (includeWpr) {
    if (typeof wprFeatureProvider !== 'function') throw new TypeError('wprFeatureProvider is required when includeWpr is true');
    const runtimeProviderIdentity = Learning.validateRolloutFeatureProviderIdentity(
      wprFeatureProviderIdentity,
      wprFeatureProviderIdentitySha256,
      'Research274 runtime WPR feature provider'
    );
    const callbackProviderIdentity = normalizeRolloutFeatureProviderIdentity(
      wprFeatureProvider,
      runtimeProviderIdentity.identity
    );
    if (stable(callbackProviderIdentity) !== stable(runtimeProviderIdentity.identity)) {
      throw new TypeError('runtime WPR callback identity does not match its validated descriptor');
    }

    const key = policyKey(descriptor);
    const suppliedWprModel = artifacts.wprByPolicy?.[key]?.model;
    if (!suppliedWprModel) throw new TypeError('WPR model must belong to this exact frozen policy id/version/configuration');
    wprModel = immutableModelSnapshot(suppliedWprModel, 'WPR');
    Learning.validateWprModel(wprModel);
    const modelProviderIdentity = Learning.validateRolloutFeatureProviderIdentity(
      wprModel.rolloutFeatureProviderIdentity,
      wprModel.rolloutFeatureProviderIdentitySha256,
      'selected candidate WPR model'
    );
    if (runtimeProviderIdentity.identitySha256 !== modelProviderIdentity.identitySha256
        || stable(runtimeProviderIdentity.identity) !== stable(modelProviderIdentity.identity)) {
      const error = new TypeError('runtime WPR feature provider identity must match the selected candidate WPR model');
      error.code = 'R274_WPR_FEATURE_PROVIDER_IDENTITY_MISMATCH';
      throw error;
    }
    if (wprModel?.kind !== 'engine_self_play_wpr'
        || wprModel.policyId !== descriptor.id
        || wprModel.policyVersion !== descriptor.version
        || wprModel.policyConfigSha256 !== descriptor.configSha256
        || wprModel.simulatorVersion !== getCounterfactual().SIMULATION_VERSION) {
      throw new TypeError('WPR model must belong to this exact frozen policy id/version/configuration');
    }
    outcomeEvaluator = Learning.createWprOutcomeEvaluator({
      model: wprModel,
      id: `research274-wpr-${descriptor.id}-${descriptor.version}`,
      featureProvider: (observation, context) => checkedFeatures(
        wprFeatureProvider(observation, context), 'live wprFeatureProvider')
    });
    strategyOptions.outcomeEvaluator = outcomeEvaluator;
  }
  const actionSelector = createActionValueSelector({
    model: actionModel,
    featureProvider: actionFeatureProvider
  });
  const simulatorPolicy = Object.freeze({
    id: descriptor.id,
    version: descriptor.version,
    configSha256: descriptor.configSha256,
    selectAction: actionSelector.selectAction
  });
  return Object.freeze({
    policy: simulatorPolicy,
    strategyOptions: Object.freeze(strategyOptions),
    actionValueModel: actionModel,
    actionValueContinuationPolicy: Object.freeze({ id: continuation.id, version: continuation.version, configSha256: continuation.configSha256 }),
    wprModel,
    outcomeEvaluator,
    wprFeatureProviderBinding: includeWpr ? Object.freeze({
      identity: deepFreezeModelSnapshot(clone(wprModel.rolloutFeatureProviderIdentity)),
      identitySha256: wprModel.rolloutFeatureProviderIdentitySha256
    }) : null,
    qualification: Object.freeze({
      status: 'research_candidate_only',
      productionQualified: false,
      simulatorRelative: true,
      liveTransferEstablished: false
    })
  });
}

module.exports = {
  sha256,
  policyKey,
  createActionValueSelector,
  validateDecisionBaselinePolicies,
  selectDecisionBaselineActions,
  actionSetDisposition,
  swapScenarioSides,
  runSeatSwappedSelfPlayPair,
  runSelfPlayTournament,
  runRoundRobinSelfPlayTournament,
  buildTerminalBlockerDiagnostic,
  buildSelfPlayBlockerFailure,
  generateActionValueRows,
  projectPrimaryActionTerminalOutcome,
  validatePrimaryActionTerminalTrace,
  scenarioIdentitySha256,
  buildRollouts,
  resolveRegisteredRolloutFeatureProvider,
  resolveRegisteredCandidateContinuationFeatureProvider,
  createTrainedPolicyRuntime
};

