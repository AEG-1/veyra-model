

'use strict';

// R369: one engine-owned orchestration path over the existing simulator,
// counterfactual oracle, action-value trainer, WPR trainer, and tournament Elo.
// This does not create a parallel model stack and does not authenticate source
// evidence, server legality, or production qualification.

const SelfPlay = __require('training/pipeline/engine_selfplay_runner.js');
const Learning = __require('training/pipeline/engine_selfplay_learning.js');
const MoveElo = __require('training/evaluation/strategic_move_elo.js');
const DecisionBenchmark = __require('training/evaluation/strategic_decision_benchmark.js');
const CaptureObservationAdapter = __require('research/capture/capture_observation_adapter.js');
const HybridPolicy = __require('training/opponents/engine_hybrid_policy_r377.js');
const Counterfactual = __require('src/strategy/strategic_counterfactual_runner.js');

function fail(message, code = 'ENGINE_LEARNING_PIPELINE_INVALID', details = null) {
  const error = new Error(message);
  error.code = code;
  if (details != null) error.details = details;
  throw error;
}

function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(`${label} must be a nonempty string`);
  return value.trim();
}

function digest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail(`${label} must be a SHA-256 digest`);
  }
  return value.toLowerCase();
}

function callbackBinding(provider, providerId, configSha256, label) {
  if (typeof provider !== 'function') fail(`${label} must be a function`);
  const id = text(providerId, `${label} providerId`);
  const configHash = digest(configSha256, `${label} configSha256`);
  return Object.freeze({
    id,
    configSha256: configHash,
    implementationSha256: Learning.digest({
      schema: 'veyra.callback_implementation_binding_r370.v1',
      id, configSha256: configHash, implementationSource: Function.prototype.toString.call(provider)
    })
  });
}

function checkedRolloutFeatures(provider, observation, context = {}, expectedFeatureNames = null) {
  if (typeof provider !== 'function') fail('checked rollout feature provider must be a function');
  const features = provider(observation, context);
  if (!features || typeof features !== 'object' || Array.isArray(features)) {
    fail('WPR feature provider must return a feature object', 'SELFPLAY_FEATURE_SCHEMA_MISMATCH');
  }
  const keys = Object.keys(features).sort();
  if (!keys.length || keys.some(key => !key)) {
    fail('WPR feature provider must return at least one named feature', 'SELFPLAY_FEATURE_SCHEMA_MISMATCH');
  }
  if (expectedFeatureNames != null) {
    if (!Array.isArray(expectedFeatureNames) || !expectedFeatureNames.length
        || new Set(expectedFeatureNames).size !== expectedFeatureNames.length
        || expectedFeatureNames.some(key => typeof key !== 'string' || !key.trim())) {
      fail('expected WPR feature names must be a unique nonempty string array', 'SELFPLAY_FEATURE_SCHEMA_MISMATCH');
    }
    if (JSON.stringify(keys) !== JSON.stringify(expectedFeatureNames.slice().sort())) {
      fail('WPR feature provider output differs from the model-bound feature schema',
        'SELFPLAY_FEATURE_SCHEMA_MISMATCH', { expected: expectedFeatureNames.slice().sort(), actual: keys });
    }
  }
  const ordered = {};
  for (const key of keys) {
    if (!Number.isFinite(features[key])) {
      fail(`WPR feature provider returned a non-finite value for ${key}`, 'SELFPLAY_FEATURE_VALUE_INVALID');
    }
    ordered[key] = features[key];
  }
  return ordered;
}

function resolveWprRolloutFeatureProviderBinding({
  provider, providerId, providerVersion, providerConfigSha256
} = {}) {
  if (typeof provider !== 'function') fail('wprFeatureProvider must be a function');
  const id = text(providerId, 'wprFeatureProviderId');
  const version = text(providerVersion, 'wprFeatureProviderVersion');
  const configSha256 = digest(providerConfigSha256, 'wprFeatureProviderConfigSha256');
  const registered = SelfPlay.resolveRegisteredRolloutFeatureProvider(id);
  if (registered) {
    if (provider !== registered.provider
        || version !== registered.version
        || configSha256 !== registered.configSha256) {
      fail('registered WPR feature provider requires the exact registered export, version and configuration',
        'SELFPLAY_FEATURE_PROVIDER_IDENTITY_MISMATCH');
    }
    const identity = Object.freeze({
      schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
      id,
      version,
      configSha256,
      sourceSha256: registered.sourceSha256
    });
    return Object.freeze({
      provider,
      identity,
      identitySha256: Learning.digest(identity),
      binding: Object.freeze({
        id, configSha256, implementationSha256: registered.sourceSha256,
        sourceAttested: true, sourceBinding: 'registered_module_file_sha256'
      }),
      sourceAttested: true,
      featureNames: registered.featureNames
    });
  }

  const binding = callbackBinding(provider, id, configSha256, 'wprFeatureProvider');
  const identity = Object.freeze({
    schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
    id,
    version,
    configSha256,
    sourceSha256: binding.implementationSha256
  });
  return Object.freeze({
    provider,
    identity,
    identitySha256: Learning.digest(identity),
    binding: Object.freeze({
      ...binding,
      sourceAttested: false,
      sourceBinding: 'caller_declared_function_implementation'
    }),
    sourceAttested: false,
    featureNames: null
  });
}

function createWprRolloutFeatureProviderCallback(binding, expectedFeatureNames = null) {
  if (!binding || typeof binding.provider !== 'function'
      || typeof binding.sourceAttested !== 'boolean') {
    fail('WPR rollout feature provider binding is invalid', 'SELFPLAY_FEATURE_PROVIDER_IDENTITY_INVALID');
  }
  if (expectedFeatureNames != null && (!Array.isArray(expectedFeatureNames)
      || !expectedFeatureNames.length || new Set(expectedFeatureNames).size !== expectedFeatureNames.length
      || expectedFeatureNames.some(name => typeof name !== 'string' || !name.trim()))) {
    fail('expected WPR feature names must be a unique nonempty string array', 'SELFPLAY_FEATURE_SCHEMA_MISMATCH');
  }
  if (binding.sourceAttested === true) {
    if (expectedFeatureNames != null
        && JSON.stringify(binding.featureNames.slice().sort()) !== JSON.stringify(expectedFeatureNames.slice().sort())) {
      fail('registered WPR feature schema differs from the requested feature names',
        'SELFPLAY_FEATURE_SCHEMA_MISMATCH');
    }
    // Do not wrap the registered export: R273 compares the callback reference
    // to this exact module export before it emits a rollout row.
    return binding.provider;
  }
  return (observation, context) => checkedRolloutFeatures(
    binding.provider, observation, context, expectedFeatureNames
  );
}

function descriptor(policy, label) {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) fail(`${label} is required`);
  const result = {
    id: text(policy.id, `${label}.id`),
    version: text(policy.version, `${label}.version`),
    configSha256: digest(policy.configSha256, `${label}.configSha256`),
    selectAction: policy.selectAction
  };
  if (typeof result.selectAction !== 'function') fail(`${label}.selectAction must be a function`);
  const hasSnapshot = typeof policy.snapshotState === 'function';
  const hasRestore = typeof policy.restoreState === 'function';
  if (hasSnapshot !== hasRestore) fail(`${label} must provide both snapshotState and restoreState, or neither`);
  if (hasSnapshot) {
    result.snapshotState = () => structuredClone(policy.snapshotState());
    result.restoreState = state => policy.restoreState(structuredClone(state));
  }
  if (typeof policy.describe === 'function') result.describe = () => structuredClone(policy.describe());
  return result;
}

function balancedMode(scenario, label) {
  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) fail(`${label} must be a scenario object`);
  if (!Array.isArray(scenario.initialState)) fail(`${label}.initialState must be a roster array`);
  const counts = { ally: 0, enemy: 0 };
  for (const [index, unit] of scenario.initialState.entries()) {
    if (!unit || typeof unit !== 'object' || !['ally', 'enemy'].includes(String(unit.side))) {
      fail(`${label}.initialState[${index}] has an invalid side`);
    }
    counts[String(unit.side)] += 1;
  }
  if (counts.ally !== counts.enemy || ![1, 5].includes(counts.ally)) {
    fail(`${label} must be a balanced 1v1 or 5v5 roster`, 'ENGINE_LEARNING_MODE_UNSUPPORTED', counts);
  }
  if (!Array.isArray(scenario.initiativeOrder) || scenario.initiativeOrder.length !== scenario.initialState.length) {
    fail(`${label}.initiativeOrder must cover the full roster`);
  }
  if (scenario.initialActorId == null || !String(scenario.initialActorId).trim()) {
    fail(`${label}.initialActorId is required`);
  }
  if (scenario.randomSeed == null || !['string', 'number'].includes(typeof scenario.randomSeed)) {
    fail(`${label}.randomSeed is required`);
  }
  if (scenario.syntheticOnly !== true) {
    fail(`${label} is not explicitly marked syntheticOnly; source-backed training requires an independent source-admission path`,
      'ENGINE_LEARNING_SOURCE_ADMISSION_REQUIRED');
  }
  text(String(scenario.scenarioId ?? ''), `${label}.scenarioId`);
  text(String(scenario.initialStateCluster ?? ''), `${label}.initialStateCluster`);
  text(String(scenario.sourceMatchId ?? ''), `${label}.sourceMatchId`);
  return counts.ally === 1 ? '1v1' : '5v5';
}

function validateScenarioSet(scenarios, label, minimumClusters) {
  if (!Array.isArray(scenarios) || !scenarios.length) fail(`${label} must be a nonempty scenario array`);
  const ids = new Set();
  const roots = new Map();
  const clusterRoots = new Map();
  const modes = new Set();
  for (const [index, scenario] of scenarios.entries()) {
    const mode = balancedMode(scenario, `${label}[${index}]`);
    modes.add(mode);
    const id = String(scenario.scenarioId);
    if (ids.has(id)) fail(`${label} contains duplicate scenarioId ${id}`);
    ids.add(id);
    const rootHash = Learning.digest({ initialState: scenario.initialState, initialSchedulerState: scenario.initialSchedulerState ?? null });
    const cluster = String(scenario.initialStateCluster);
    if (!roots.has(rootHash)) roots.set(rootHash, { cluster, rows: [] });
    const root = roots.get(rootHash);
    if (root.cluster !== cluster) {
      fail(`${label} assigns one initial state to multiple clusters`, 'SELFPLAY_CLUSTER_IDENTITY_MISMATCH', { rootHash, clusters: [root.cluster, cluster] });
    }
    root.rows.push(scenario);
    if (!clusterRoots.has(cluster)) clusterRoots.set(cluster, new Set());
    clusterRoots.get(cluster).add(rootHash);
  }
  if (modes.size !== 1) fail(`${label} cannot mix 1v1 and 5v5 roots in one qualification run`);
  const unpairedRoots = [...roots.entries()].filter(([, root]) => root.rows.length < 2
    || new Set(root.rows.map(row => String(row.randomSeed))).size < 2);
  if (unpairedRoots.length) {
    fail(`${label} has roots without at least two distinct paired seed scenarios`,
      'SELFPLAY_PAIRED_ROOTS_INCOMPLETE', unpairedRoots.map(([rootHash, root]) => ({ rootHash, scenarioIds: root.rows.map(row => row.scenarioId) })));
  }
  if (clusterRoots.size < minimumClusters) {
    fail(`${label} requires at least ${minimumClusters} independent root clusters`, 'SELFPLAY_CLUSTER_COUNT_INSUFFICIENT', {
      observed: clusterRoots.size, required: minimumClusters
    });
  }
  return {
    modes: [...modes],
    clusterIds: [...clusterRoots.keys()].sort(),
    rootHashes: [...roots.keys()].sort(),
    rootCount: roots.size,
    scenarioCount: scenarios.length
  };
}

function assertDisjointSplits(training, evaluation) {
  const trainClusters = new Set(training.clusterIds);
  const trainRoots = new Set(training.rootHashes);
  const clusterOverlap = evaluation.clusterIds.filter(value => trainClusters.has(value));
  const rootOverlap = evaluation.rootHashes.filter(value => trainRoots.has(value));
  if (clusterOverlap.length || rootOverlap.length) {
    fail('training and evaluation roots must be disjoint by both cluster and canonical initial-state hash',
      'SELFPLAY_EVALUATION_LEAKAGE', { clusterOverlap, rootOverlap });
  }
}

function validateFeatureSchema(rows, explicitNames, label) {
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(rows[0]?.actions) || !rows[0].actions.length) {
    fail(`${label} has no action feature rows`);
  }
  const names = explicitNames == null ? Object.keys(rows[0].actions[0].features).sort() : explicitNames.slice();
  if (!names.length || new Set(names).size !== names.length || names.some(name => typeof name !== 'string' || !name)) {
    fail(`${label} feature names must be unique, nonempty strings`);
  }
  const expected = names.slice().sort();
  for (const row of rows) {
    for (const action of row.actions || []) {
      const actual = Object.keys(action.features || {}).sort();
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        fail(`${label} contains inconsistent actor-observable feature schemas`, 'SELFPLAY_FEATURE_SCHEMA_MISMATCH', {
          expected, actual, stateHash: row.stateHash, actionId: action.actionId
        });
      }
      if (expected.some(key => !Number.isFinite(action.features[key]))) fail(`${label} contains a non-finite feature value`);
    }
  }
  return names;
}

const DEFAULT_WPR_BASE_FEATURE_NAMES = Object.freeze([
  'ownHpFraction', 'opponentHpFraction', 'hpFractionAdvantage',
  'ownAliveFraction', 'opponentAliveFraction', 'aliveFractionAdvantage',
  'ownShieldFraction', 'opponentShieldFraction', 'shieldFractionAdvantage',
  'ownTokenFraction', 'opponentTokenFraction', 'tokenFractionAdvantage',
  'ownResourceFraction', 'opponentResourceFraction', 'resourceFractionAdvantage',
  'ownDamageDealtFraction', 'opponentDamageDealtFraction', 'damageDealtFractionAdvantage'
]);
const DEFAULT_WPR_CLASSES = Object.freeze([
  Object.freeze({ name: 'Archer', key: 'archer' }),
  Object.freeze({ name: 'Assassin', key: 'assassin' }),
  Object.freeze({ name: 'Berserker', key: 'berserker' }),
  Object.freeze({ name: 'Cleric', key: 'cleric' }),
  Object.freeze({ name: 'Grand Mage', key: 'grandMage' }),
  Object.freeze({ name: 'Hunter', key: 'hunter' }),
  Object.freeze({ name: 'Inquisitor', key: 'inquisitor' }),
  Object.freeze({ name: 'Mage', key: 'mage' }),
  Object.freeze({ name: 'Magic Knight', key: 'magicKnight' }),
  Object.freeze({ name: 'Paladin', key: 'paladin' }),
  Object.freeze({ name: 'Saint', key: 'saint' }),
  Object.freeze({ name: 'Warrior', key: 'warrior' })
]);
const DEFAULT_WPR_ROSTER_FEATURE_NAMES = Object.freeze(
  ['own', 'opponent'].flatMap(side => DEFAULT_WPR_CLASSES.map(row => `${side}LivingClass${row.key[0].toUpperCase()}${row.key.slice(1)}Fraction`))
);
const DEFAULT_WPR_ACTOR_FEATURE_NAMES = Object.freeze([
  'ownActorHpFraction', 'ownActorShieldFraction', 'ownActorTokenFraction',
  'ownActorResourceFraction', 'ownActorDamageDealtFraction', 'ownActorAlive', 'ownActorAvailable'
]);
const DEFAULT_WPR_FEATURE_NAMES = Object.freeze([
  ...DEFAULT_WPR_BASE_FEATURE_NAMES,
  ...DEFAULT_WPR_ROSTER_FEATURE_NAMES,
  ...DEFAULT_WPR_ACTOR_FEATURE_NAMES
]);

const DEFAULT_PUBLIC_WPR_PROVIDER_ID = 'R458_LIVING_ROSTER_AND_ACTOR_PUBLIC_WPR_FEATURES';
const DEFAULT_PUBLIC_WPR_PROVIDER_CONFIG_SHA256 = Learning.digest({
  schema: 'veyra.default_public_wpr_feature_binding_r458.v1',
  classes: DEFAULT_WPR_CLASSES,
  featureNames: DEFAULT_WPR_FEATURE_NAMES,
  featureSemantics: 'side-level living class composition plus exact current-actor public HP/shield/token/resource/damage/survival attributes bound through a validated decision root; no private profile or identity fields'
});

function defaultPublicWprFeatures(observation) {
  if (!observation || observation.schema !== 'veyra_public_state_value_observation_v3' || !Array.isArray(observation.units)) {
    fail('default WPR features require a public-state value observation', 'SELFPLAY_WPR_OBSERVATION_INVALID');
  }
  const own = observation.units.filter(unit => unit.side === 'self');
  const opponent = observation.units.filter(unit => unit.side === 'opponent');
  if (!own.length || !opponent.length) fail('public WPR observation must contain both sides');
  const aggregate = rows => {
    const sum = field => rows.reduce((total, row) => total + (Number.isFinite(row[field]) ? Math.max(0, row[field]) : 0), 0);
    const hp = sum('hp');
    const maxHp = sum('maxHP');
    const shield = sum('shield');
    const tokens = sum('tokens');
    const tokensMax = sum('tokensMax');
    const resource = sum('resource');
    const resourceMax = sum('resourceMax');
    const damage = sum('damageDealt');
    const living = rows.filter(row => row.alive === true && Number(row.hp) > 0);
    return {
      hpFraction: maxHp > 0 ? hp / maxHp : 0,
      aliveFraction: living.length / rows.length,
      shieldFraction: maxHp > 0 ? shield / maxHp : 0,
      tokenFraction: tokensMax > 0 ? tokens / tokensMax : 0,
      resourceFraction: resourceMax > 0 ? resource / resourceMax : 0,
      damageDealtFraction: maxHp > 0 ? damage / maxHp : 0,
      living
    };
  };
  const a = aggregate(own), b = aggregate(opponent);
  const features = {
    ownHpFraction: a.hpFraction, opponentHpFraction: b.hpFraction, hpFractionAdvantage: a.hpFraction - b.hpFraction,
    ownAliveFraction: a.aliveFraction, opponentAliveFraction: b.aliveFraction, aliveFractionAdvantage: a.aliveFraction - b.aliveFraction,
    ownShieldFraction: a.shieldFraction, opponentShieldFraction: b.shieldFraction, shieldFractionAdvantage: a.shieldFraction - b.shieldFraction,
    ownTokenFraction: a.tokenFraction, opponentTokenFraction: b.tokenFraction, tokenFractionAdvantage: a.tokenFraction - b.tokenFraction,
    ownResourceFraction: a.resourceFraction, opponentResourceFraction: b.resourceFraction, resourceFractionAdvantage: a.resourceFraction - b.resourceFraction,
    ownDamageDealtFraction: a.damageDealtFraction, opponentDamageDealtFraction: b.damageDealtFraction,
    damageDealtFractionAdvantage: a.damageDealtFraction - b.damageDealtFraction
  };
  for (const [prefix, rows, living] of [['own', own, a.living], ['opponent', opponent, b.living]]) {
    const livingDenominator = Math.max(1, living.length);
    for (const row of DEFAULT_WPR_CLASSES) {
      const count = living.filter(unit => String(unit.class || '') === row.name).length;
      const key = `${prefix}LivingClass${row.key[0].toUpperCase()}${row.key.slice(1)}Fraction`;
      features[key] = count / livingDenominator;
    }
  }
  const actorRef = observation.decision?.available === true && typeof observation.decision.actorRef === 'string'
    ? observation.decision.actorRef : null;
  const actor = actorRef ? own.find(unit => String(unit.ref) === actorRef) : null;
  const actorMaxHp = Number.isFinite(actor?.maxHP) && actor.maxHP > 0 ? actor.maxHP : 0;
  const actorTokensMax = Number.isFinite(actor?.tokensMax) && actor.tokensMax > 0 ? actor.tokensMax : 0;
  const actorResourceMax = Number.isFinite(actor?.resourceMax) && actor.resourceMax > 0 ? actor.resourceMax : 0;
  features.ownActorHpFraction = actor && actorMaxHp > 0 && Number.isFinite(actor.hp) ? Math.max(0, actor.hp) / actorMaxHp : 0;
  features.ownActorShieldFraction = actor && actorMaxHp > 0 && Number.isFinite(actor.shield) ? Math.max(0, actor.shield) / actorMaxHp : 0;
  features.ownActorTokenFraction = actor && actorTokensMax > 0 && Number.isFinite(actor.tokens) ? Math.max(0, actor.tokens) / actorTokensMax : 0;
  features.ownActorResourceFraction = actor && actorResourceMax > 0 && Number.isFinite(actor.resource) ? Math.max(0, actor.resource) / actorResourceMax : 0;
  features.ownActorDamageDealtFraction = actor && actorMaxHp > 0 && Number.isFinite(actor.damageDealt) ? Math.max(0, actor.damageDealt) / actorMaxHp : 0;
  features.ownActorAlive = actor?.alive === true && Number(actor.hp) > 0 ? 1 : 0;
  features.ownActorAvailable = actor ? 1 : 0;
  return features;
}

function logisticSigmoid(value) {
  if (value >= 0) { const e = Math.exp(-value); return 1 / (1 + e); }
  const e = Math.exp(value); return e / (1 + e);
}

function probabilityLogit(value) {
  const p = Math.min(1 - 1e-6, Math.max(1e-6, value));
  return Math.log(p / (1 - p));
}

const WPR_CALIBRATION_MODEL_BINDING_SCHEMA = 'veyra.r369.wpr_calibration_model_binding.v1';
const WPR_CALIBRATION_EVALUATOR_SCHEMA = 'veyra.r369.wpr_calibration_evaluator_identity.v2';

function normalizedWprCalibrationTrainerOptions(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    fail('WPR calibration training options must be an object',
      'SELFPLAY_WPR_TRAINER_OPTIONS_INVALID');
  }
  let descriptors, ownKeys, prototype;
  try {
    prototype = Object.getPrototypeOf(options);
    ownKeys = Reflect.ownKeys(options);
    descriptors = Object.getOwnPropertyDescriptors(options);
  } catch (_) {
    fail('WPR calibration training options must be safely inspectable own data',
      'SELFPLAY_WPR_TRAINER_OPTIONS_INVALID');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    fail('WPR calibration training options must not inherit values',
      'SELFPLAY_WPR_TRAINER_OPTIONS_INVALID');
  }
  const allowed = new Set(['epochs', 'learningRate', 'lambda']);
  for (const key of ownKeys) {
    if (typeof key !== 'string' || !allowed.has(key)) {
      fail('WPR calibration training options contain an unsupported key',
        'SELFPLAY_WPR_TRAINER_OPTIONS_INVALID');
    }
    const descriptor = descriptors[key];
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      fail('WPR calibration training options must use own data descriptors',
        'SELFPLAY_WPR_TRAINER_OPTIONS_INVALID');
    }
  }
  const read = (key, fallback) => {
    const descriptor = descriptors[key];
    return descriptor ? (descriptor.value ?? fallback) : fallback;
  };
  const resolved = {
    epochs: read('epochs', 1200),
    learningRate: read('learningRate', 0.05),
    lambda: read('lambda', 0.01)
  };
  if (!Number.isSafeInteger(resolved.epochs) || resolved.epochs < 1
      || !Number.isFinite(resolved.learningRate) || resolved.learningRate <= 0
      || !Number.isFinite(resolved.lambda) || resolved.lambda < 0) {
    fail('WPR calibration trainer options are invalid', 'SELFPLAY_WPR_TRAINER_OPTIONS_INVALID');
  }
  return resolved;
}

function buildWprCalibrationFoldAssignments(clusters, foldCount) {
  const ordered = clusters.map(cluster => ({
    cluster, key: Learning.digest({ schema: 'R369_WPR_CAL_FOLD', cluster })
  })).sort((left, right) => left.key.localeCompare(right.key));
  const foldByCluster = new Map();
  ordered.forEach((row, index) => foldByCluster.set(row.cluster, index % foldCount));
  return clusters.slice().sort().map(cluster => ({ cluster, foldIndex: foldByCluster.get(cluster) }));
}

function currentWprCalibrationEvaluatorIdentity() {
  const localFunctions = {
    fail, logisticSigmoid, probabilityLogit, meanWpr,
    reliabilityBinsFixedWpr, reliabilityBinsAdaptiveWpr, summarizeLogitCalibrationWpr,
    summarizeWprPredictionRows, clusterBootstrapIntervalsWpr,
    summarizeWeightedLogitCalibrationWpr, weightedReliabilityBinsFixedWpr,
    weightedReliabilityBinsAdaptiveWpr, summarizeClusterBalancedWprPredictionRows,
    clusterBalancedBootstrapIntervalsWpr,
    normalizeTrainerOptions: normalizedWprCalibrationTrainerOptions,
    buildFoldAssignments: buildWprCalibrationFoldAssignments,
    fit: fitCrossFittedWprCalibration,
    apply: applyWprCalibration,
    evaluate: evaluateCalibratedWpr,
    validateArtifact: validateWprCalibrationArtifact,
    validateModelBindingArtifact: validateWprCalibrationModelBindingArtifact,
    validateModelBinding: validateWprCalibrationModelBinding,
    buildModelBinding: buildWprCalibrationModelBinding
  };
  const localImplementation = Object.fromEntries(Object.entries(localFunctions).map(([name, fn]) => [
    name, Function.prototype.toString.call(fn)
  ]));
  const learnerApiFunctions = {
    digest: Learning.digest,
    validateRollout: Learning.validateRollout,
    validateRolloutFeatureProviderIdentity: Learning.validateRolloutFeatureProviderIdentity,
    validateWprModel: Learning.validateWprModel,
    trainWpr: Learning.trainWpr,
    predictWpr: Learning.predictWpr,
    evaluateWpr: Learning.evaluateWpr
  };
  const learnerApiImplementation = Object.fromEntries(Object.entries(learnerApiFunctions).map(([name, fn]) => [
    name, Function.prototype.toString.call(fn)
  ]));
  const learnerDependencyManifest = Learning.getWprCalibrationDependencyImplementationIdentity();
  const core = {
    schema: WPR_CALIBRATION_EVALUATOR_SCHEMA,
    id: 'engine_learning_pipeline.r369.cross_fitted_wpr_calibration',
    version: 2,
    implementationSha256: Learning.digest({
      evaluatorIdentityBuilder: Function.prototype.toString.call(currentWprCalibrationEvaluatorIdentity),
      learnerDependencyManifestGetter: Function.prototype.toString.call(
        Learning.getWprCalibrationDependencyImplementationIdentity
      ),
      learnerDependencyManifest,
      learnerApiImplementation,
      localImplementation
    })
  };
  return Object.freeze({ ...core, identitySha256: Learning.digest(core) });
}

function buildWprCalibrationModelBinding({
  model, trainingRowsSha256, trainingInitialStateClusters, trainingInitialStateHashes,
  trainingRootIdentities, featureNames, policy, simulatorVersion, trainerOptions,
  rolloutFeatureProviderIdentity, rolloutFeatureProviderIdentitySha256,
  foldCount, foldAssignments, method
}) {
  const core = {
    schema: WPR_CALIBRATION_MODEL_BINDING_SCHEMA,
    modelSha256: model.modelSha256,
    trainingRowsSha256,
    trainingInitialStateClusters,
    trainingInitialStateHashes,
    trainingRootIdentities,
    trainingRootIdentitiesSha256: Learning.digest(trainingRootIdentities),
    featureNames: featureNames.slice(),
    featureNamesSha256: Learning.digest(featureNames),
    policyIdentity: {
      id: policy.id, version: policy.version, configSha256: policy.configSha256
    },
    simulatorVersion,
    trainerOptions,
    trainerOptionsSha256: Learning.digest(trainerOptions),
    rolloutFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256,
    foldCount,
    foldAssignments,
    foldAssignmentsSha256: Learning.digest(foldAssignments),
    calibrationMethod: method,
    evaluatorIdentity: currentWprCalibrationEvaluatorIdentity()
  };
  return Object.freeze({ ...core, bindingSha256: Learning.digest(core) });
}

function validateWprCalibrationModelBindingArtifact(calibration) {
  const binding = calibration?.modelBinding;
  if (!binding || typeof binding !== 'object' || Array.isArray(binding)
      || binding.schema !== WPR_CALIBRATION_MODEL_BINDING_SCHEMA
      || !/^[a-f0-9]{64}$/i.test(binding.modelSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(binding.trainingRowsSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(binding.trainingRootIdentitiesSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(binding.featureNamesSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(binding.trainerOptionsSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(binding.rolloutFeatureProviderIdentitySha256 || '')
      || !/^[a-f0-9]{64}$/i.test(binding.foldAssignmentsSha256 || '')
      || !Number.isInteger(binding.foldCount) || binding.foldCount < 2 || binding.foldCount > 5
      || !Array.isArray(binding.trainingInitialStateClusters)
      || !Array.isArray(binding.trainingInitialStateHashes)
      || !Array.isArray(binding.trainingRootIdentities)
      || !Array.isArray(binding.featureNames) || !binding.featureNames.length
      || new Set(binding.featureNames).size !== binding.featureNames.length
      || binding.featureNames.some(name => typeof name !== 'string' || !name.trim())
      || !binding.policyIdentity || typeof binding.policyIdentity.id !== 'string'
      || !binding.policyIdentity.id.trim() || typeof binding.policyIdentity.version !== 'string'
      || !binding.policyIdentity.version.trim()
      || !/^[a-f0-9]{64}$/i.test(binding.policyIdentity.configSha256 || '')
      || typeof binding.simulatorVersion !== 'string' || !binding.simulatorVersion.trim()
      || !binding.trainerOptions || typeof binding.trainerOptions !== 'object'
      || !Number.isSafeInteger(binding.trainerOptions.epochs) || binding.trainerOptions.epochs < 1
      || !Number.isFinite(binding.trainerOptions.learningRate) || binding.trainerOptions.learningRate <= 0
      || !Number.isFinite(binding.trainerOptions.lambda) || binding.trainerOptions.lambda < 0
      || !Array.isArray(binding.foldAssignments)
      || !['platt', 'isotonic'].includes(binding.calibrationMethod)
      || !binding.rolloutFeatureProviderIdentity
      || !binding.evaluatorIdentity || typeof binding.bindingSha256 !== 'string') return false;

  const clusters = binding.trainingInitialStateClusters;
  const hashes = binding.trainingInitialStateHashes;
  const roots = binding.trainingRootIdentities;
  if (clusters.length < 10 || new Set(clusters).size !== clusters.length
      || clusters.some(value => typeof value !== 'string' || !value.trim())
      || hashes.length !== roots.length || !hashes.length
      || hashes.some(value => !/^[a-f0-9]{64}$/i.test(value))
      || new Set(hashes.map(value => value.toLowerCase())).size !== hashes.length
      || JSON.stringify(hashes) !== JSON.stringify(hashes.map(value => value.toLowerCase()).sort())
      || roots.some(row => !row || typeof row.cluster !== 'string' || !row.cluster.trim()
        || !/^[a-f0-9]{64}$/i.test(row.initialStateSha256 || ''))
      || new Set(roots.map(row => row.initialStateSha256.toLowerCase())).size !== roots.length
      || roots.some(row => !clusters.includes(row.cluster))
      || JSON.stringify([...new Set(roots.map(row => row.cluster))].sort()) !== JSON.stringify(clusters.slice().sort())
      || JSON.stringify(roots.map(row => row.initialStateSha256.toLowerCase()).sort()) !== JSON.stringify(hashes)
      || Learning.digest(roots) !== binding.trainingRootIdentitiesSha256
      || Learning.digest(binding.featureNames) !== binding.featureNamesSha256
      || Learning.digest(binding.trainerOptions) !== binding.trainerOptionsSha256
      || Learning.digest(binding.foldAssignments) !== binding.foldAssignmentsSha256
      || Learning.digest(binding.evaluatorIdentity) !== Learning.digest(currentWprCalibrationEvaluatorIdentity())) return false;

  const expectedFoldCount = Math.min(5, Math.floor(clusters.length / 5));
  if (binding.foldCount !== expectedFoldCount) return false;
  const expectedFoldAssignments = buildWprCalibrationFoldAssignments(clusters.slice().sort(), binding.foldCount);
  if (Learning.digest(expectedFoldAssignments) !== Learning.digest(binding.foldAssignments)
      || Learning.digest(clusters) !== Learning.digest(calibration.trainingClusters)
      || Learning.digest(hashes) !== Learning.digest(calibration.trainingInitialStateHashes)
      || Learning.digest(roots) !== Learning.digest(calibration.trainingRootIdentities)
      || Learning.digest(binding.foldAssignments) !== Learning.digest(calibration.foldAssignments)
      || binding.foldCount !== calibration.foldCount
      || binding.calibrationMethod !== (calibration.kind === 'cluster_cross_fitted_isotonic' ? 'isotonic' : 'platt')) return false;

  const { bindingSha256, ...core } = binding;
  return Learning.digest(core) === bindingSha256;
}

function validateWprCalibrationModelBinding({ model, calibration } = {}) {
  Learning.validateWprModel(model);
  if (!validateWprCalibrationModelBindingArtifact(calibration)) {
    fail('WPR calibration model-binding receipt is invalid', 'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_INVALID');
  }
  const binding = calibration.modelBinding;
  const modelClusters = model.trainingInitialStateClusters.slice().sort();
  const modelHashes = model.trainingInitialStateHashes.map(value => value.toLowerCase()).sort();
  const matches = binding.modelSha256 === model.modelSha256
    && binding.trainingRowsSha256 === model.trainingRowsSha256
    && Learning.digest(binding.trainingInitialStateClusters) === Learning.digest(modelClusters)
    && Learning.digest(binding.trainingInitialStateHashes) === Learning.digest(modelHashes)
    && Array.isArray(model.trainingRootIdentities)
    && Learning.digest(binding.trainingRootIdentities) === Learning.digest(model.trainingRootIdentities)
    && binding.featureNamesSha256 === Learning.digest(model.featureNames)
    && Learning.digest(binding.featureNames) === Learning.digest(model.featureNames)
    && binding.policyIdentity.id === model.policyId
    && binding.policyIdentity.version === model.policyVersion
    && binding.policyIdentity.configSha256 === model.policyConfigSha256
    && binding.simulatorVersion === model.simulatorVersion
    && Learning.digest(binding.trainerOptions) === Learning.digest(model.trainerOptions)
    && binding.trainerOptionsSha256 === Learning.digest(model.trainerOptions)
    && binding.rolloutFeatureProviderIdentitySha256 === model.rolloutFeatureProviderIdentitySha256
    && Learning.digest(binding.rolloutFeatureProviderIdentity) === Learning.digest(model.rolloutFeatureProviderIdentity);
  if (!matches) {
    fail('WPR calibration is not bound to this exact model, training rows, roots, policy, simulator, feature schema and trainer options',
      'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  return true;
}

function fitCrossFittedWprCalibration({ model, rollouts, featureNames, policy, trainingOptions = {}, method = 'platt' }) {
  if (!model) fail('cross-fitted WPR calibration requires the exact final WPR model', 'SELFPLAY_WPR_CALIBRATION_MODEL_REQUIRED');
  Learning.validateWprModel(model);
  if (!['platt', 'isotonic'].includes(method)) fail('WPR calibration method must be platt or isotonic');
  if (!Array.isArray(rollouts) || !rollouts.length) fail('cross-fitted WPR calibration requires rollout rows');
  let rolloutFeatureProviderIdentity = null;
  let rolloutFeatureProviderIdentitySha256 = null;
  for (const row of rollouts) {
    Learning.validateRollout(row);
    if (JSON.stringify(Object.keys(row.features).sort())
        !== JSON.stringify(model.featureNames.slice().sort())) {
      fail('WPR calibration rollout features differ from the exact model feature schema',
        'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_MISMATCH');
    }
    const identity = Learning.validateRolloutFeatureProviderIdentity(
      row.rolloutFeatureProviderIdentity, row.rolloutFeatureProviderIdentitySha256, 'WPR calibration rollout'
    );
    if (rolloutFeatureProviderIdentitySha256 == null) {
      rolloutFeatureProviderIdentity = identity.identity;
      rolloutFeatureProviderIdentitySha256 = identity.identitySha256;
    } else if (identity.identitySha256 !== rolloutFeatureProviderIdentitySha256
        || Learning.digest(identity.identity) !== Learning.digest(rolloutFeatureProviderIdentity)) {
      fail('WPR calibration rows must use one immutable feature provider identity',
        'SELFPLAY_FEATURE_PROVIDER_IDENTITY_MISMATCH');
    }
  }
  const clusters = [...new Set(rollouts.map(row => row.initialStateCluster))].sort();
  const rootClusterByHash = new Map();
  for (const row of rollouts) {
    const hash = row.initialStateSha256.toLowerCase();
    const priorCluster = rootClusterByHash.get(hash);
    if (priorCluster && priorCluster !== row.initialStateCluster) {
      fail('the same initial state cannot be split across WPR calibration clusters',
        'SELFPLAY_CLUSTER_IDENTITY_MISMATCH');
    }
    rootClusterByHash.set(hash, row.initialStateCluster);
  }
  const trainingRootIdentities = [...rootClusterByHash.entries()]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([initialStateSha256, cluster]) => ({ initialStateSha256, cluster }));
  const trainingInitialStateHashes = trainingRootIdentities.map(row => row.initialStateSha256);
  if (!Array.isArray(model.trainingRootIdentities)
      || Learning.digest(trainingRootIdentities) !== Learning.digest(model.trainingRootIdentities)) {
    fail('WPR calibration root-to-cluster mapping does not reproduce the exact final model provenance',
      'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  const simulatorVersions = [...new Set(rollouts.map(row => row.simulatorVersion))];
  const simulatorVersion = simulatorVersions.length === 1 ? simulatorVersions[0] : null;
  const trainingRowsSha256 = Learning.digest(rollouts);
  const effectiveTrainerOptions = normalizedWprCalibrationTrainerOptions(trainingOptions);
  if (simulatorVersion == null
      || model.trainingRowsSha256 !== trainingRowsSha256
      || model.policyId !== policy?.id
      || model.policyVersion !== policy?.version
      || model.policyConfigSha256 !== policy?.configSha256
      || model.simulatorVersion !== simulatorVersion
      || Learning.digest(model.featureNames) !== Learning.digest(featureNames)
      || Learning.digest(model.trainerOptions) !== Learning.digest(effectiveTrainerOptions)
      || model.rolloutFeatureProviderIdentitySha256 !== rolloutFeatureProviderIdentitySha256
      || Learning.digest(model.rolloutFeatureProviderIdentity) !== Learning.digest(rolloutFeatureProviderIdentity)
      || Learning.digest(model.trainingInitialStateClusters.slice().sort()) !== Learning.digest(clusters)
      || Learning.digest(model.trainingInitialStateHashes.map(value => value.toLowerCase()).sort())
        !== Learning.digest(trainingInitialStateHashes)) {
    fail('WPR model does not match the exact rows, roots, policy, simulator, feature schema and trainer options used for cross-fit calibration',
      'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  const foldCount = Math.min(5, Math.floor(clusters.length / 5));
  if (foldCount < 2) fail('cross-fitted WPR calibration requires at least ten independent training clusters', 'SELFPLAY_WPR_CALIBRATION_CLUSTERS_INSUFFICIENT');
  const foldAssignments = buildWprCalibrationFoldAssignments(clusters, foldCount);
  const folds = Array.from({ length: foldCount }, () => new Set());
  for (const assignment of foldAssignments) folds[assignment.foldIndex].add(assignment.cluster);
  const modelBinding = buildWprCalibrationModelBinding({
    model, trainingRowsSha256, trainingInitialStateClusters: clusters,
    trainingInitialStateHashes, trainingRootIdentities, featureNames,
    policy, simulatorVersion, trainerOptions: effectiveTrainerOptions,
    rolloutFeatureProviderIdentity, rolloutFeatureProviderIdentitySha256,
    foldCount, foldAssignments, method
  });
  const outOfFold = [];
  for (let foldIndex = 0; foldIndex < foldCount; foldIndex++) {
    const heldClusters = folds[foldIndex];
    const fitRows = rollouts.filter(row => !heldClusters.has(row.initialStateCluster));
    const heldRows = rollouts.filter(row => heldClusters.has(row.initialStateCluster));
    const foldModel = Learning.trainWpr({
      ...effectiveTrainerOptions,
      rollouts: fitRows, featureNames, policyId: policy.id, policyVersion: policy.version,
      policyConfigSha256: policy.configSha256
    });
    for (const row of heldRows) {
      if (row.outcome === 'draw') continue;
      outOfFold.push({
        cluster: row.initialStateCluster,
        x: probabilityLogit(Learning.predictWpr(foldModel, row.features)),
        y: row.outcome === 'ally' ? 1 : 0
      });
    }
  }
  const outcomes = new Set(outOfFold.map(row => row.y));
  if (outOfFold.length < 20 || outcomes.size !== 2) {
    fail('cross-fitted WPR calibration needs at least 20 non-draw rows and both outcomes', 'SELFPLAY_WPR_CALIBRATION_OUTCOMES_INSUFFICIENT', {
      rowCount: outOfFold.length, outcomeCount: outcomes.size
    });
  }
  const perCluster = new Map();
  for (const row of outOfFold) perCluster.set(row.cluster, (perCluster.get(row.cluster) || 0) + 1);
  const totalClusters = perCluster.size;
  if (method === 'isotonic') {
    // Weighted pool-adjacent-violators on out-of-fold logits. Each independent
    // initial-state cluster has equal total influence, regardless of match length.
    const orderedRows = outOfFold.map(row => ({
      x: row.x, y: row.y, weight: 1 / (totalClusters * perCluster.get(row.cluster))
    })).sort((a, b) => a.x - b.x);
    const uniqueRows = [];
    for (const row of orderedRows) {
      const prior = uniqueRows[uniqueRows.length - 1];
      if (prior && prior.x === row.x) {
        prior.weight += row.weight;
        prior.weightedY += row.weight * row.y;
        prior.weightedX += row.weight * row.x;
      } else {
        uniqueRows.push({ x: row.x, weight: row.weight, weightedY: row.weight * row.y, weightedX: row.weight * row.x });
      }
    }
    const blocks = [];
    for (const row of uniqueRows) {
      blocks.push({ weight: row.weight, weightedY: row.weightedY, weightedX: row.weightedX });
      while (blocks.length >= 2) {
        const right = blocks[blocks.length - 1];
        const left = blocks[blocks.length - 2];
        if (left.weightedY / left.weight <= right.weightedY / right.weight) break;
        blocks.splice(-2, 2, {
          weight: left.weight + right.weight,
          weightedY: left.weightedY + right.weightedY,
          weightedX: left.weightedX + right.weightedX
        });
      }
    }
    const knots = blocks.map(block => ({
      x: block.weightedX / block.weight,
      p: Math.min(1 - 1e-6, Math.max(1e-6, block.weightedY / block.weight))
    }));
    const body = {
      kind: 'cluster_cross_fitted_isotonic', version: 2, foldCount, modelBinding, foldAssignments,
      rolloutFeatureProviderIdentity, rolloutFeatureProviderIdentitySha256,
      trainingClusters: clusters, trainingInitialStateHashes, trainingRootIdentities, outOfFoldCount: outOfFold.length,
      outOfFoldSha256: Learning.digest(outOfFold), knots
    };
    return Object.freeze({ ...body, calibrationSha256: Learning.digest(body) });
  }

  let intercept = 0;
  let slope = 1;
  const regularization = 0.03;
  for (let epoch = 0; epoch < 4000; epoch++) {
    let g0 = 0, g1 = 0;
    for (const row of outOfFold) {
      const weight = 1 / (totalClusters * perCluster.get(row.cluster));
      const error = logisticSigmoid(intercept + slope * row.x) - row.y;
      g0 += weight * error;
      g1 += weight * error * row.x;
    }
    g1 += regularization * slope;
    const rate = 0.08;
    const nextIntercept = Math.max(-12, Math.min(12, intercept - rate * g0));
    const nextSlope = Math.max(-12, Math.min(12, slope - rate * g1));
    const change = Math.max(Math.abs(nextIntercept - intercept), Math.abs(nextSlope - slope));
    intercept = nextIntercept;
    slope = nextSlope;
    if (change < 1e-9) break;
  }
  if (slope < 0) {
    // A probability calibrator must not reverse the model's learned ranking.
    // Preserve the raw predictor rather than turning a negative cross-fit slope
    // into an apparently well-calibrated but rank-inverted constant-like model.
    const body = {
      kind: 'cluster_cross_fitted_identity_fallback', version: 2, foldCount, modelBinding, foldAssignments,
      rolloutFeatureProviderIdentity, rolloutFeatureProviderIdentitySha256,
      trainingClusters: clusters, trainingInitialStateHashes, trainingRootIdentities, outOfFoldCount: outOfFold.length,
      outOfFoldSha256: Learning.digest(outOfFold),
      fallbackReason: 'negative_platt_slope_would_reverse_raw_model_ranking'
    };
    return Object.freeze({ ...body, calibrationSha256: Learning.digest(body) });
  }
  const body = {
    kind: 'cluster_cross_fitted_platt', version: 2, foldCount, modelBinding, foldAssignments,
    rolloutFeatureProviderIdentity, rolloutFeatureProviderIdentitySha256,
    trainingClusters: clusters, trainingInitialStateHashes, trainingRootIdentities, outOfFoldCount: outOfFold.length,
    outOfFoldSha256: Learning.digest(outOfFold), coefficients: { intercept, slope },
    regularization
  };
  return Object.freeze({ ...body, calibrationSha256: Learning.digest(body) });
}

function applyWprCalibration(rawProbability, calibration) {
  const x = probabilityLogit(rawProbability);
  if (calibration.kind === 'cluster_cross_fitted_identity_fallback') return rawProbability;
  if (calibration.kind === 'cluster_cross_fitted_isotonic') {
    const knots = calibration.knots;
    if (!Array.isArray(knots) || !knots.length) fail('isotonic WPR calibration knots are missing');
    if (x <= knots[0].x) return knots[0].p;
    if (x >= knots[knots.length - 1].x) return knots[knots.length - 1].p;
    let rightIndex = 1;
    while (rightIndex < knots.length && knots[rightIndex].x < x) rightIndex++;
    const left = knots[rightIndex - 1], right = knots[rightIndex];
    const span = right.x - left.x;
    const fraction = span > 0 ? (x - left.x) / span : 0;
    return Math.min(1 - 1e-6, Math.max(1e-6, left.p + fraction * (right.p - left.p)));
  }
  if (calibration.kind !== 'cluster_cross_fitted_platt') fail('unsupported WPR calibration kind');
  return logisticSigmoid(calibration.coefficients.intercept + calibration.coefficients.slope * x);
}


function meanWpr(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function reliabilityBinsFixedWpr(rows, requestedBins) {
  const bins = Array.from({ length: requestedBins }, (_, index) => ({
    bin: index, lower: index / requestedBins, upper: (index + 1) / requestedBins,
    count: 0, probabilitySum: 0, positiveCount: 0
  }));
  for (const row of rows) {
    const index = Math.min(requestedBins - 1, Math.floor(row.p * requestedBins));
    bins[index].count++;
    bins[index].probabilitySum += row.p;
    bins[index].positiveCount += row.y;
  }
  let ece = 0;
  const reliability = bins.map(bin => {
    if (!bin.count) return Object.freeze({
      bin: bin.bin, lower: bin.lower, upper: bin.upper, count: 0,
      meanProbability: null, observedRate: null
    });
    const meanProbability = bin.probabilitySum / bin.count;
    const observedRate = bin.positiveCount / bin.count;
    ece += bin.count / rows.length * Math.abs(meanProbability - observedRate);
    return Object.freeze({
      bin: bin.bin, lower: bin.lower, upper: bin.upper, count: bin.count,
      meanProbability, observedRate
    });
  });
  return Object.freeze({ ece, reliabilityBins: Object.freeze(reliability) });
}

function reliabilityBinsAdaptiveWpr(rows, requestedBins) {
  const sorted = rows.slice().sort((left, right) => left.p - right.p);
  const groups = [];
  for (const row of sorted) {
    const prior = groups[groups.length - 1];
    if (prior && prior.p === row.p) {
      prior.count++;
      prior.positiveCount += row.y;
    } else {
      groups.push({ p: row.p, count: 1, positiveCount: row.y });
    }
  }
  const effectiveBins = Math.min(requestedBins, groups.length);
  const prefixCounts = new Array(groups.length + 1).fill(0);
  for (let index = 0; index < groups.length; index++) {
    prefixCounts[index + 1] = prefixCounts[index] + groups[index].count;
  }
  const reliability = [];
  let firstGroup = 0, ece = 0;
  for (let binIndex = 0; binIndex < effectiveBins; binIndex++) {
    const remainingBins = effectiveBins - binIndex - 1;
    let endGroup;
    if (remainingBins === 0) {
      endGroup = groups.length;
    } else {
      const minimumEnd = firstGroup + 1;
      const maximumEnd = groups.length - remainingBins;
      const target = rows.length * (binIndex + 1) / effectiveBins;
      let low = minimumEnd, high = maximumEnd;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (prefixCounts[middle] < target) low = middle + 1;
        else high = middle;
      }
      const candidates = [...new Set([
        Math.max(minimumEnd, Math.min(maximumEnd, low - 1)),
        Math.max(minimumEnd, Math.min(maximumEnd, low))
      ])];
      endGroup = candidates.reduce((best, candidate) => {
        const candidateGap = Math.abs(prefixCounts[candidate] - target);
        const bestGap = Math.abs(prefixCounts[best] - target);
        return candidateGap < bestGap || (candidateGap === bestGap && candidate < best)
          ? candidate : best;
      }, candidates[0]);
    }
    let count = 0, positiveCount = 0, probabilitySum = 0;
    for (let groupIndex = firstGroup; groupIndex < endGroup; groupIndex++) {
      const group = groups[groupIndex];
      count += group.count;
      positiveCount += group.positiveCount;
      probabilitySum += group.p * group.count;
    }
    const meanProbability = probabilitySum / count;
    const observedRate = positiveCount / count;
    ece += count / rows.length * Math.abs(meanProbability - observedRate);
    reliability.push(Object.freeze({
      bin: binIndex, count, meanProbability, observedRate,
      firstPrediction: groups[firstGroup].p,
      lastPrediction: groups[endGroup - 1].p,
      tiesPreserved: true
    }));
    firstGroup = endGroup;
  }
  return Object.freeze({
    ece,
    reliabilityBins: Object.freeze(reliability),
    binning: Object.freeze({
      algorithm: 'equal_frequency_indivisible_probability_ties_v1',
      requestedBins, effectiveBinCount: effectiveBins,
      uniqueProbabilityCount: groups.length, tiesPreserved: true
    })
  });
}

function summarizeLogitCalibrationWpr(rows) {
  const positives = rows.reduce((sum, row) => sum + row.y, 0);
  const negatives = rows.length - positives;
  if (!positives || !negatives) {
    return Object.freeze({ intercept: null, slope: null, converged: false });
  }
  const inputs = rows.map(row => ({ x: probabilityLogit(row.p), y: row.y }));
  let intercept = 0, slope = 1;
  const lossAt = (a, b) => inputs.reduce((sum, row) => {
    const probability = logisticSigmoid(a + b * row.x);
    return sum - row.y * Math.log(Math.max(1e-15, probability))
      - (1 - row.y) * Math.log(Math.max(1e-15, 1 - probability));
  }, 0);
  let converged = false;
  for (let iteration = 0; iteration < 100; iteration++) {
    let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
    for (const row of inputs) {
      const probability = logisticSigmoid(intercept + slope * row.x);
      const error = probability - row.y;
      const weight = probability * (1 - probability);
      g0 += error;
      g1 += error * row.x;
      h00 += weight;
      h01 += weight * row.x;
      h11 += weight * row.x * row.x;
    }
    if (Math.max(Math.abs(g0), Math.abs(g1)) < 1e-8) {
      converged = true;
      break;
    }
    const determinant = h00 * h11 - h01 * h01;
    if (!(Number.isFinite(determinant) && determinant > 1e-14)) break;
    const step0 = (g0 * h11 - g1 * h01) / determinant;
    const step1 = (g1 * h00 - g0 * h01) / determinant;
    if (!Number.isFinite(step0) || !Number.isFinite(step1)) break;
    const priorLoss = lossAt(intercept, slope);
    let scale = 1;
    let nextIntercept = intercept - step0;
    let nextSlope = slope - step1;
    while (scale > 1 / 1024 && lossAt(nextIntercept, nextSlope) > priorLoss + 1e-10) {
      scale /= 2;
      nextIntercept = intercept - scale * step0;
      nextSlope = slope - scale * step1;
    }
    if (scale <= 1 / 1024) break;
    intercept = nextIntercept;
    slope = nextSlope;
    if (Math.max(Math.abs(scale * step0), Math.abs(scale * step1)) < 1e-8) {
      converged = true;
      break;
    }
  }
  if (!converged || !Number.isFinite(intercept) || !Number.isFinite(slope)) {
    return Object.freeze({ intercept: null, slope: null, converged: false });
  }
  return Object.freeze({ intercept, slope, converged: true });
}

function summarizeWprPredictionRows(rows) {
  if (!Array.isArray(rows) || !rows.length
      || rows.some(row => ![0, 1].includes(row.y)
        || !Number.isFinite(row.p) || row.p < 0 || row.p > 1
        || typeof row.cluster !== 'string' || !row.cluster.trim())) {
    fail('WPR metric rows must contain binary outcomes, probabilities in [0,1], and root clusters',
      'SELFPLAY_WPR_METRIC_ROWS_INVALID');
  }
  const count = rows.length;
  const positives = rows.reduce((sum, row) => sum + row.y, 0);
  const negatives = count - positives;
  const prevalence = positives / count;
  const clipped = rows.map(row => ({ ...row, p: Math.min(1 - 1e-15, Math.max(1e-15, row.p)) }));
  const logLoss = meanWpr(clipped.map(row =>
    -(row.y * Math.log(row.p) + (1 - row.y) * Math.log(1 - row.p))));
  const brier = meanWpr(clipped.map(row => (row.y - row.p) ** 2));
  const accuracy = meanWpr(clipped.map(row => (row.p >= 0.5 ? 1 : 0) === row.y ? 1 : 0));
  const brierBaseline = prevalence * (1 - prevalence);
  const logLossBaseline = prevalence > 0 && prevalence < 1
    ? -(prevalence * Math.log(prevalence) + (1 - prevalence) * Math.log(1 - prevalence))
    : null;

  const ascending = clipped.slice().sort((left, right) => left.p - right.p);
  const ascendingGroups = [];
  for (const row of ascending) {
    const prior = ascendingGroups[ascendingGroups.length - 1];
    if (prior && prior.p === row.p) {
      prior.positives += row.y;
      prior.negatives += 1 - row.y;
    } else {
      ascendingGroups.push({ p: row.p, positives: row.y, negatives: 1 - row.y });
    }
  }
  let aucWins = 0, negativesBelow = 0;
  for (const group of ascendingGroups) {
    aucWins += group.positives * (negativesBelow + group.negatives / 2);
    negativesBelow += group.negatives;
  }
  const rocAuc = positives && negatives ? aucWins / (positives * negatives) : null;

  let truePositives = 0, falsePositives = 0, averagePrecision = 0;
  if (positives) {
    for (const group of ascendingGroups.slice().reverse()) {
      truePositives += group.positives;
      falsePositives += group.negatives;
      if (group.positives) {
        averagePrecision += group.positives / positives
          * truePositives / (truePositives + falsePositives);
      }
    }
  } else {
    averagePrecision = null;
  }
  const averagePrecisionSkill = averagePrecision !== null && prevalence < 1
    ? (averagePrecision - prevalence) / (1 - prevalence) : null;
  const fixed20 = reliabilityBinsFixedWpr(clipped, 20);
  const fixed50 = reliabilityBinsFixedWpr(clipped, 50);
  const adaptive20 = reliabilityBinsAdaptiveWpr(clipped, 20);
  const adaptive50 = reliabilityBinsAdaptiveWpr(clipped, 50);
  const calibration = summarizeLogitCalibrationWpr(clipped);
  const reportableGaps = fixed50.reliabilityBins.filter(bin => bin.count > 0);
  const maxAbsoluteCalibrationGap50 = reportableGaps.length
    ? reportableGaps.reduce((maximum, bin) => Math.max(maximum,
      Math.abs(bin.meanProbability - bin.observedRate)), 0)
    : null;
  return Object.freeze({
    count, positives, negatives, prevalence,
    logLoss, logLossBaseline,
    logLossSkillScore: logLossBaseline > 0 ? 1 - logLoss / logLossBaseline : null,
    brier, brierBaseline,
    brierSkillScore: brierBaseline > 0 ? 1 - brier / brierBaseline : null,
    accuracy, rocAuc, averagePrecision, averagePrecisionSkill,
    eceFixed20: fixed20.ece, eceFixed50: fixed50.ece,
    eceAdaptive20: adaptive20.ece, eceAdaptive50: adaptive50.ece,
    maxAbsoluteCalibrationGap50,
    calibrationIntercept: calibration.intercept,
    calibrationSlope: calibration.slope,
    calibrationFitConverged: calibration.converged,
    reliabilityFixed20: fixed20.reliabilityBins,
    reliabilityFixed50: fixed50.reliabilityBins,
    reliabilityAdaptive20: adaptive20.reliabilityBins,
    reliabilityAdaptive50: adaptive50.reliabilityBins,
    adaptive20Binning: adaptive20.binning,
    adaptive50Binning: adaptive50.binning
  });
}


function summarizeWeightedLogitCalibrationWpr(rows) {
  const positiveWeight = rows.reduce((sum, row) => sum + row.weight * row.y, 0);
  const negativeWeight = rows.reduce((sum, row) => sum + row.weight * (1 - row.y), 0);
  if (!(positiveWeight > 0) || !(negativeWeight > 0)) {
    return Object.freeze({ intercept: null, slope: null, converged: false });
  }
  const inputs = rows.map(row => ({
    x: probabilityLogit(row.p), y: row.y, weight: row.weight
  }));
  let intercept = 0, slope = 1;
  const lossAt = (a, b) => inputs.reduce((sum, row) => {
    const probability = logisticSigmoid(a + b * row.x);
    return sum - row.weight * (
      row.y * Math.log(Math.max(1e-15, probability))
      + (1 - row.y) * Math.log(Math.max(1e-15, 1 - probability))
    );
  }, 0);
  let converged = false;
  for (let iteration = 0; iteration < 100; iteration++) {
    let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
    for (const row of inputs) {
      const probability = logisticSigmoid(intercept + slope * row.x);
      const error = probability - row.y;
      const curvature = row.weight * probability * (1 - probability);
      g0 += row.weight * error;
      g1 += row.weight * error * row.x;
      h00 += curvature;
      h01 += curvature * row.x;
      h11 += curvature * row.x * row.x;
    }
    if (Math.max(Math.abs(g0), Math.abs(g1)) < 1e-9) {
      converged = true;
      break;
    }
    const determinant = h00 * h11 - h01 * h01;
    if (!(Number.isFinite(determinant) && determinant > 1e-14)) break;
    const step0 = (g0 * h11 - g1 * h01) / determinant;
    const step1 = (g1 * h00 - g0 * h01) / determinant;
    if (!Number.isFinite(step0) || !Number.isFinite(step1)) break;
    const priorLoss = lossAt(intercept, slope);
    let scale = 1;
    let nextIntercept = intercept - step0;
    let nextSlope = slope - step1;
    while (scale > 1 / 1024
        && lossAt(nextIntercept, nextSlope) > priorLoss + 1e-12) {
      scale /= 2;
      nextIntercept = intercept - scale * step0;
      nextSlope = slope - scale * step1;
    }
    if (scale <= 1 / 1024) break;
    intercept = nextIntercept;
    slope = nextSlope;
    if (Math.max(Math.abs(scale * step0), Math.abs(scale * step1)) < 1e-8) {
      converged = true;
      break;
    }
  }
  return Object.freeze({
    intercept: converged ? intercept : null,
    slope: converged ? slope : null,
    converged
  });
}

function weightedReliabilityBinsFixedWpr(rows, requestedBins) {
  const bins = Array.from({ length: requestedBins }, (_, index) => ({
    bin: index, lower: index / requestedBins, upper: (index + 1) / requestedBins,
    count: 0, weight: 0, weightedProbability: 0, weightedPositive: 0
  }));
  for (const row of rows) {
    const index = Math.min(requestedBins - 1, Math.floor(row.p * requestedBins));
    const bin = bins[index];
    bin.count++;
    bin.weight += row.weight;
    bin.weightedProbability += row.weight * row.p;
    bin.weightedPositive += row.weight * row.y;
  }
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0);
  let ece = 0;
  const reliability = bins.map(bin => {
    if (!(bin.weight > 0)) return Object.freeze({
      bin: bin.bin, lower: bin.lower, upper: bin.upper, count: 0,
      weight: 0, meanProbability: null, observedRate: null
    });
    const meanProbability = bin.weightedProbability / bin.weight;
    const observedRate = bin.weightedPositive / bin.weight;
    ece += bin.weight / totalWeight * Math.abs(meanProbability - observedRate);
    return Object.freeze({
      bin: bin.bin, lower: bin.lower, upper: bin.upper, count: bin.count,
      weight: bin.weight, meanProbability, observedRate
    });
  });
  return Object.freeze({ ece, reliabilityBins: Object.freeze(reliability) });
}

function weightedReliabilityBinsAdaptiveWpr(rows, requestedBins) {
  const ordered = rows.slice().sort((left, right) => left.p - right.p);
  const groups = [];
  for (const row of ordered) {
    const prior = groups[groups.length - 1];
    if (prior && prior.p === row.p) {
      prior.count++;
      prior.weight += row.weight;
      prior.weightedPositive += row.weight * row.y;
    } else {
      groups.push({
        p: row.p, count: 1, weight: row.weight,
        weightedPositive: row.weight * row.y
      });
    }
  }
  const effectiveBins = Math.min(requestedBins, groups.length);
  const prefixWeights = new Array(groups.length + 1).fill(0);
  for (let index = 0; index < groups.length; index++) {
    prefixWeights[index + 1] = prefixWeights[index] + groups[index].weight;
  }
  const totalWeight = prefixWeights[groups.length];
  const reliability = [];
  let firstGroup = 0, ece = 0;
  for (let binIndex = 0; binIndex < effectiveBins; binIndex++) {
    const remainingBins = effectiveBins - binIndex - 1;
    let endGroup;
    if (remainingBins === 0) {
      endGroup = groups.length;
    } else {
      const minimumEnd = firstGroup + 1;
      const maximumEnd = groups.length - remainingBins;
      const target = totalWeight * (binIndex + 1) / effectiveBins;
      let low = minimumEnd, high = maximumEnd;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (prefixWeights[middle] < target) low = middle + 1;
        else high = middle;
      }
      const candidates = [...new Set([
        Math.max(minimumEnd, Math.min(maximumEnd, low - 1)),
        Math.max(minimumEnd, Math.min(maximumEnd, low))
      ])];
      endGroup = candidates.reduce((best, candidate) => {
        const candidateGap = Math.abs(prefixWeights[candidate] - target);
        const bestGap = Math.abs(prefixWeights[best] - target);
        return candidateGap < bestGap || (candidateGap === bestGap && candidate < best)
          ? candidate : best;
      }, candidates[0]);
    }
    let count = 0, weight = 0, weightedPositive = 0, weightedProbability = 0;
    for (let groupIndex = firstGroup; groupIndex < endGroup; groupIndex++) {
      const group = groups[groupIndex];
      count += group.count;
      weight += group.weight;
      weightedPositive += group.weightedPositive;
      weightedProbability += group.weight * group.p;
    }
    const meanProbability = weightedProbability / weight;
    const observedRate = weightedPositive / weight;
    ece += weight / totalWeight * Math.abs(meanProbability - observedRate);
    reliability.push(Object.freeze({
      bin: binIndex, count, weight, meanProbability, observedRate,
      firstPrediction: groups[firstGroup].p,
      lastPrediction: groups[endGroup - 1].p,
      tiesPreserved: true
    }));
    firstGroup = endGroup;
  }
  return Object.freeze({
    ece,
    reliabilityBins: Object.freeze(reliability),
    binning: Object.freeze({
      algorithm: 'equal_weight_frequency_indivisible_probability_ties_v1',
      requestedBins, effectiveBinCount: effectiveBins,
      uniqueProbabilityCount: groups.length, tiesPreserved: true
    })
  });
}

function summarizeClusterBalancedWprPredictionRows(rows) {
  if (!Array.isArray(rows) || !rows.length
      || rows.some(row => ![0, 1].includes(row.y)
        || !Number.isFinite(row.p) || row.p < 0 || row.p > 1
        || typeof row.cluster !== 'string' || !row.cluster.trim())) {
    fail('cluster-balanced WPR rows must contain binary outcomes, probabilities in [0,1], and root clusters',
      'SELFPLAY_WPR_METRIC_ROWS_INVALID');
  }
  const perClusterCount = new Map();
  for (const row of rows) {
    perClusterCount.set(row.cluster, (perClusterCount.get(row.cluster) || 0) + 1);
  }
  const clusterCount = perClusterCount.size;
  const weightedRows = rows.map(row => ({
    y: row.y,
    p: Math.min(1 - 1e-15, Math.max(1e-15, row.p)),
    cluster: row.cluster,
    weight: 1 / (clusterCount * perClusterCount.get(row.cluster))
  }));
  const totalWeight = weightedRows.reduce((sum, row) => sum + row.weight, 0);
  const positives = weightedRows.reduce((sum, row) => sum + row.weight * row.y, 0);
  const negatives = totalWeight - positives;
  const prevalence = positives / totalWeight;
  const logLoss = weightedRows.reduce((sum, row) =>
    sum - row.weight * (row.y * Math.log(row.p) + (1 - row.y) * Math.log(1 - row.p)), 0) / totalWeight;
  const brier = weightedRows.reduce((sum, row) =>
    sum + row.weight * ((row.y - row.p) ** 2), 0) / totalWeight;
  const accuracy = weightedRows.reduce((sum, row) =>
    sum + row.weight * ((row.p >= 0.5 ? 1 : 0) === row.y ? 1 : 0), 0) / totalWeight;
  const brierBaseline = prevalence * (1 - prevalence);
  const logLossBaseline = prevalence > 0 && prevalence < 1
    ? -(prevalence * Math.log(prevalence) + (1 - prevalence) * Math.log(1 - prevalence))
    : null;

  const ascending = weightedRows.slice().sort((left, right) => left.p - right.p);
  const ascendingGroups = [];
  for (const row of ascending) {
    const prior = ascendingGroups[ascendingGroups.length - 1];
    if (prior && prior.p === row.p) {
      prior.positiveWeight += row.weight * row.y;
      prior.negativeWeight += row.weight * (1 - row.y);
    } else {
      ascendingGroups.push({
        p: row.p,
        positiveWeight: row.weight * row.y,
        negativeWeight: row.weight * (1 - row.y)
      });
    }
  }
  let aucWins = 0, negativeWeightBelow = 0;
  for (const group of ascendingGroups) {
    aucWins += group.positiveWeight * (negativeWeightBelow + group.negativeWeight / 2);
    negativeWeightBelow += group.negativeWeight;
  }
  const rocAuc = positives > 0 && negatives > 0 ? aucWins / (positives * negatives) : null;

  let truePositiveWeight = 0, falsePositiveWeight = 0, averagePrecision = 0;
  if (positives > 0) {
    for (let index = ascendingGroups.length - 1; index >= 0; index--) {
      const group = ascendingGroups[index];
      truePositiveWeight += group.positiveWeight;
      falsePositiveWeight += group.negativeWeight;
      if (group.positiveWeight > 0) {
        averagePrecision += group.positiveWeight / positives
          * truePositiveWeight / (truePositiveWeight + falsePositiveWeight);
      }
    }
  } else {
    averagePrecision = null;
  }
  const averagePrecisionSkill = averagePrecision !== null && prevalence < 1
    ? (averagePrecision - prevalence) / (1 - prevalence) : null;
  const fixed20 = weightedReliabilityBinsFixedWpr(weightedRows, 20);
  const fixed50 = weightedReliabilityBinsFixedWpr(weightedRows, 50);
  const adaptive20 = weightedReliabilityBinsAdaptiveWpr(weightedRows, 20);
  const adaptive50 = weightedReliabilityBinsAdaptiveWpr(weightedRows, 50);
  const calibration = summarizeWeightedLogitCalibrationWpr(weightedRows);
  const reportableGaps = fixed50.reliabilityBins.filter(bin => bin.weight > 0);
  const maxAbsoluteCalibrationGap50 = reportableGaps.length
    ? reportableGaps.reduce((maximum, bin) => Math.max(maximum,
      Math.abs(bin.meanProbability - bin.observedRate)), 0)
    : null;
  return Object.freeze({
    estimand: 'equal_total_weight_per_initial_state_cluster',
    weightingFormula: '1 / (decisiveClusterCount * decisiveRowsInInitialStateCluster)',
    // Explicit binary denominators make the estimand's unit visible; the
    // compatibility aliases above/below remain for compact report consumers.
    count: rows.length,
    clusterCount,
    decisiveRowCount: rows.length,
    decisiveClusterCount: clusterCount,
    decisivePositiveRowCount: rows.reduce((sum, row) => sum + row.y, 0),
    decisiveNegativeRowCount: rows.length - rows.reduce((sum, row) => sum + row.y, 0),
    totalWeight,
    positiveCount: rows.reduce((sum, row) => sum + row.y, 0),
    negativeCount: rows.length - rows.reduce((sum, row) => sum + row.y, 0),
    positiveWeight: positives,
    negativeWeight: negatives,
    prevalence,
    logLoss, logLossBaseline,
    logLossSkillScore: logLossBaseline > 0 ? 1 - logLoss / logLossBaseline : null,
    brier, brierBaseline,
    brierSkillScore: brierBaseline > 0 ? 1 - brier / brierBaseline : null,
    accuracy, rocAuc, averagePrecision, averagePrecisionSkill,
    eceFixed20: fixed20.ece, eceFixed50: fixed50.ece,
    eceAdaptive20: adaptive20.ece, eceAdaptive50: adaptive50.ece,
    maxAbsoluteCalibrationGap50,
    calibrationIntercept: calibration.intercept,
    calibrationSlope: calibration.slope,
    calibrationFitConverged: calibration.converged,
    reliabilityFixed20: fixed20.reliabilityBins,
    reliabilityFixed50: fixed50.reliabilityBins,
    reliabilityAdaptive20: adaptive20.reliabilityBins,
    reliabilityAdaptive50: adaptive50.reliabilityBins,
    adaptive20Binning: adaptive20.binning,
    adaptive50Binning: adaptive50.binning
  });
}

function clusterBalancedBootstrapIntervalsWpr(rows, requestedReplicates = 200) {
  const byCluster = new Map();
  for (const row of rows) {
    if (!byCluster.has(row.cluster)) byCluster.set(row.cluster, []);
    byCluster.get(row.cluster).push(row);
  }
  const clusters = [...byCluster.keys()].sort();
  const metricKeys = [
    'prevalence', 'brier', 'brierSkillScore', 'logLoss', 'logLossSkillScore', 'accuracy',
    'rocAuc', 'averagePrecision', 'averagePrecisionSkill',
    'eceFixed20', 'eceFixed50', 'eceAdaptive20', 'eceAdaptive50',
    'calibrationIntercept', 'calibrationSlope'
  ];
  const emptyIntervals = Object.freeze(Object.fromEntries(metricKeys.map(key => [key, null])));
  if (clusters.length < 2) {
    return Object.freeze({
      method: 'deterministic_equal_root_cluster_bootstrap_percentile_v1',
      status: 'insufficient_independent_clusters',
      requestedReplicates,
      validReplicates: 0,
      independentRootClusterCount: clusters.length,
      samplingUnit: 'initialStateCluster_occurrence',
      weighting: 'equal_total_weight_per_sampled_cluster_occurrence',
      intervals: emptyIntervals
    });
  }
  const seedRows = rows.slice()
    .sort((left, right) => left.cluster.localeCompare(right.cluster)
      || left.p - right.p || left.y - right.y)
    .map(row => [row.cluster, row.y, row.p]);
  let randomState = Number.parseInt(Learning.digest(seedRows).slice(0, 8), 16) >>> 0;
  if (randomState === 0) randomState = 0x9e3779b9;
  const random = () => {
    randomState ^= randomState << 13;
    randomState ^= randomState >>> 17;
    randomState ^= randomState << 5;
    return (randomState >>> 0) / 0x100000000;
  };
  const values = Object.fromEntries(metricKeys.map(key => [key, []]));
  let validReplicates = 0;
  for (let replicate = 0; replicate < requestedReplicates; replicate++) {
    const sampleRows = [];
    for (let draw = 0; draw < clusters.length; draw++) {
      const selected = clusters[Math.floor(random() * clusters.length)];
      const clusterRows = byCluster.get(selected);
      const occurrenceId = 'bootstrap-occurrence-' + String(draw);
      for (const row of clusterRows) {
        sampleRows.push({ ...row, cluster: occurrenceId });
      }
    }
    let summary;
    try {
      summary = summarizeClusterBalancedWprPredictionRows(sampleRows);
    } catch {
      continue;
    }
    validReplicates++;
    for (const key of metricKeys) {
      if (Number.isFinite(summary[key])) values[key].push(summary[key]);
    }
  }
  const minimumValidReplicates = Math.ceil(requestedReplicates * 0.8);
  const percentile = (sorted, probability) => {
    const position = (sorted.length - 1) * probability;
    const lowerIndex = Math.floor(position);
    const upperIndex = Math.ceil(position);
    const fraction = position - lowerIndex;
    return sorted[lowerIndex] * (1 - fraction) + sorted[upperIndex] * fraction;
  };
  const intervals = {};
  for (const key of metricKeys) {
    const sorted = values[key].slice().sort((left, right) => left - right);
    intervals[key] = sorted.length >= minimumValidReplicates
      ? Object.freeze({
        lower: percentile(sorted, 0.025),
        upper: percentile(sorted, 0.975),
        validReplicates: sorted.length
      })
      : null;
  }
  const status = validReplicates < minimumValidReplicates
    ? 'insufficient_valid_replicates'
    : clusters.length < 10 ? 'low_cluster_count' : 'available';
  return Object.freeze({
    method: 'deterministic_equal_root_cluster_bootstrap_percentile_v1',
    status,
    confidenceLevel: 0.95,
    requestedReplicates,
    validReplicates,
    independentRootClusterCount: clusters.length,
    samplingUnit: 'initialStateCluster_occurrence',
    weighting: 'equal_total_weight_per_sampled_cluster_occurrence',
    intervals: Object.freeze(intervals)
  });
}

function clusterBootstrapIntervalsWpr(rows, requestedReplicates = 200) {
  const byCluster = new Map();
  for (const row of rows) {
    if (!byCluster.has(row.cluster)) byCluster.set(row.cluster, []);
    byCluster.get(row.cluster).push(row);
  }
  const clusters = [...byCluster.keys()].sort();
  for (const clusterRows of byCluster.values()) {
    clusterRows.sort((left, right) => left.p - right.p || left.y - right.y);
  }
  const metricKeys = [
    'brier', 'brierSkillScore', 'logLoss', 'logLossSkillScore', 'accuracy',
    'rocAuc', 'averagePrecision', 'averagePrecisionSkill',
    'eceFixed20', 'eceFixed50', 'eceAdaptive20', 'eceAdaptive50',
    'calibrationIntercept', 'calibrationSlope'
  ];
  const emptyIntervals = Object.freeze(Object.fromEntries(metricKeys.map(key => [key, null])));
  if (clusters.length < 2) {
    return Object.freeze({
      method: 'deterministic_initial_state_cluster_bootstrap_percentile_v1',
      status: 'insufficient_independent_clusters',
      confidenceLevel: 0.95,
      requestedReplicates,
      validReplicates: 0,
      independentRootClusterCount: clusters.length,
      samplingUnit: 'initialStateCluster',
      intervals: emptyIntervals
    });
  }
  const seedRows = rows.slice()
    .sort((left, right) => left.cluster.localeCompare(right.cluster)
      || left.p - right.p || left.y - right.y)
    .map(row => [row.cluster, row.y, row.p]);
  let randomState = Number.parseInt(Learning.digest(seedRows).slice(0, 8), 16) >>> 0;
  if (randomState === 0) randomState = 0x9e3779b9;
  const random = () => {
    randomState ^= randomState << 13;
    randomState ^= randomState >>> 17;
    randomState ^= randomState << 5;
    return (randomState >>> 0) / 0x100000000;
  };
  const values = Object.fromEntries(metricKeys.map(key => [key, []]));
  let validReplicates = 0;
  for (let replicate = 0; replicate < requestedReplicates; replicate++) {
    const sampleRows = [];
    for (let draw = 0; draw < clusters.length; draw++) {
      const selected = clusters[Math.floor(random() * clusters.length)];
      sampleRows.push(...byCluster.get(selected));
    }
    let summary;
    try {
      summary = summarizeWprPredictionRows(sampleRows);
    } catch {
      continue;
    }
    validReplicates++;
    for (const key of metricKeys) {
      if (Number.isFinite(summary[key])) values[key].push(summary[key]);
    }
  }
  const minimumValidReplicates = Math.ceil(requestedReplicates * 0.8);
  const percentile = (sorted, probability) => {
    const position = (sorted.length - 1) * probability;
    const lowerIndex = Math.floor(position);
    const upperIndex = Math.ceil(position);
    const fraction = position - lowerIndex;
    return sorted[lowerIndex] * (1 - fraction) + sorted[upperIndex] * fraction;
  };
  const intervals = {};
  for (const key of metricKeys) {
    const sorted = values[key].slice().sort((left, right) => left - right);
    intervals[key] = sorted.length >= minimumValidReplicates
      ? Object.freeze({
        lower: percentile(sorted, 0.025),
        upper: percentile(sorted, 0.975),
        validReplicates: sorted.length
      })
      : null;
  }
  const status = validReplicates < minimumValidReplicates
    ? 'insufficient_valid_replicates'
    : clusters.length < 10 ? 'low_cluster_count' : 'available';
  return Object.freeze({
    method: 'deterministic_initial_state_cluster_bootstrap_percentile_v1',
    status,
    confidenceLevel: 0.95,
    requestedReplicates,
    validReplicates,
    independentRootClusterCount: clusters.length,
    samplingUnit: 'initialStateCluster',
    intervals: Object.freeze(intervals)
  });
}

function buildPlan07WprCalibrationAssessment(metrics) {
  if (!metrics || !Number.isInteger(metrics.count) || metrics.count < 0
      || !Number.isInteger(metrics.initialStateClusterCount) || metrics.initialStateClusterCount < 0
      || !Number.isInteger(metrics.outcomeEligibleInitialStateClusterCount)
      || metrics.outcomeEligibleInitialStateClusterCount < 0
      || metrics.outcomeEligibleInitialStateClusterCount > metrics.initialStateClusterCount) {
    fail('Plan 07 WPR assessment requires consistent descriptive outcome and cluster metrics',
      'PLAN07_WPR_ASSESSMENT_INPUT_INVALID');
  }
  return Object.freeze({
    schema: 'veyra.plan07_wpr_calibration_assessment.v1',
    status: 'descriptive_only',
    qualificationDecision: 'not_assessed',
    thresholdsFrozen: false,
    thresholdSource: 'pilot_evidence_required',
    metricBasis: 'engine_self_play_terminal_outcomes',
    outcomeCount: metrics.count,
    independentRootClusterCount: metrics.outcomeEligibleInitialStateClusterCount,
    outcomeEligibleInitialStateClusterCount: metrics.outcomeEligibleInitialStateClusterCount,
    allRolloutInitialStateClusterCount: metrics.initialStateClusterCount,
    reason: 'plan07_pilot_thresholds_not_frozen'
  });
}

function evaluateCalibratedWpr({ model, calibration, rollouts }) {
  validateWprCalibrationArtifact(calibration);
  validateWprCalibrationModelBinding({ model, calibration });
  // The base evaluator checks model-training roots. Calibration-training roots
  // are a separate provenance boundary and must also be disjoint from holdout.
  const raw = Learning.evaluateWpr({ model, rollouts });
  const calibrationProviderIdentity = Learning.validateRolloutFeatureProviderIdentity(
    calibration.rolloutFeatureProviderIdentity, calibration.rolloutFeatureProviderIdentitySha256, 'WPR calibration'
  );
  if (calibrationProviderIdentity.identitySha256 !== model.rolloutFeatureProviderIdentitySha256
      || Learning.digest(calibrationProviderIdentity.identity) !== Learning.digest(model.rolloutFeatureProviderIdentity)) {
    fail('WPR calibration feature provider identity does not match the trained model',
      'SELFPLAY_FEATURE_PROVIDER_IDENTITY_MISMATCH');
  }
  const calibrationClusters = new Set(calibration.trainingClusters);
  const evaluationClusters = new Set(rollouts.map(row => row.initialStateCluster));
  const overlap = [...calibrationClusters].filter(cluster => evaluationClusters.has(cluster));
  const calibrationRootHashes = new Set(calibration.trainingInitialStateHashes.map(value => value.toLowerCase()));
  const evaluationRootHashes = new Set(rollouts.map(row => row.initialStateSha256.toLowerCase()));
  const rootHashOverlapCount = [...calibrationRootHashes].filter(hash => evaluationRootHashes.has(hash)).length;
  if (overlap.length || rootHashOverlapCount) {
    fail('WPR calibration training roots overlap evaluation roots',
      'SELFPLAY_EVALUATION_LEAKAGE', {
        overlapClusterCount: overlap.length,
        overlapRootHashCount: rootHashOverlapCount
      });
  }
  const rows = rollouts.filter(row => row.outcome !== 'draw').map(row => {
    const rawProbability = Learning.predictWpr(model, row.features);
    return {
      y: row.outcome === 'ally' ? 1 : 0,
      raw: rawProbability,
      p: applyWprCalibration(rawProbability, calibration),
      cluster: row.initialStateCluster
    };
  });
  const rawMetricRows = rows.map(row => ({ y: row.y, p: row.raw, cluster: row.cluster }));
  const calibratedMetricRows = rows.map(row => ({ y: row.y, p: row.p, cluster: row.cluster }));
  const rawMetrics = Object.freeze({
    ...summarizeWprPredictionRows(rawMetricRows),
    uncertainty: clusterBootstrapIntervalsWpr(rawMetricRows),
    clusterBalancedMetrics: Object.freeze({
      ...summarizeClusterBalancedWprPredictionRows(rawMetricRows),
      uncertainty: clusterBalancedBootstrapIntervalsWpr(rawMetricRows)
    })
  });
  const calibratedMetrics = Object.freeze({
    ...summarizeWprPredictionRows(calibratedMetricRows),
    uncertainty: clusterBootstrapIntervalsWpr(calibratedMetricRows),
    clusterBalancedMetrics: Object.freeze({
      ...summarizeClusterBalancedWprPredictionRows(calibratedMetricRows),
      uncertainty: clusterBalancedBootstrapIntervalsWpr(calibratedMetricRows)
    })
  });
  const outcomeEligibleInitialStateClusterCount = new Set(rows.map(row => row.cluster)).size;
  const bins = Array.from({ length: 10 }, (_, index) => {
    const lo = index / 10, hi = (index + 1) / 10;
    const part = rows.filter(row => row.p >= lo && (index === 9 ? row.p <= hi : row.p < hi));
    return { lower: lo, upper: hi, count: part.length, meanProbability: meanWpr(part.map(row => row.p)), observedRate: meanWpr(part.map(row => row.y)) };
  });
  const ece = bins.reduce((sum, bin) => sum + (bin.count ? bin.count / rows.length * Math.abs(bin.meanProbability - bin.observedRate) : 0), 0);
  return Object.freeze({
    ...raw,
    metricBasis: `engine_self_play_terminal_outcomes_with_${calibration.kind}_calibration`,
    // Compatibility: this remains the all-rollout cluster count, including draws.
    initialStateClusterCount: evaluationClusters.size,
    // Binary-outcome metrics and their cluster bootstrap exclude draw-only clusters.
    outcomeEligibleInitialStateClusterCount,
    calibration: Object.freeze({
      kind: calibration.kind, version: calibration.version, foldCount: calibration.foldCount,
      trainingClusterCount: calibration.trainingClusters.length,
      trainingRootHashCount: calibration.trainingInitialStateHashes.length,
      outOfFoldCount: calibration.outOfFoldCount, outOfFoldSha256: calibration.outOfFoldSha256,
      calibrationSha256: calibration.calibrationSha256,
      coefficients: calibration.coefficients || null, knots: calibration.knots || null
    }),
    raw: Object.freeze({
      logLoss: rawMetrics.logLoss, brier: rawMetrics.brier, accuracy: rawMetrics.accuracy,
      auc: rawMetrics.rocAuc, expectedCalibrationError: raw.expectedCalibrationError
    }),
    rawMetrics, calibratedMetrics,
    logLoss: calibratedMetrics.logLoss,
    brier: calibratedMetrics.brier,
    accuracy: calibratedMetrics.accuracy,
    auc: calibratedMetrics.rocAuc,
    expectedCalibrationError: ece,
    calibrationBins: Object.freeze(bins)
  });
}
function runScheduledActionOracleR390({ scenarios, legalActionsProvider, legalActionProviderId,
  legalActionProviderConfigHash, continuation, gameManaged, actionFeatureProvider, options = {}, scheduledCounterfactualRunner,
  perspectiveSide = 'ally', decisionBaselinePolicies = [] } = {}) {
  if (typeof scheduledCounterfactualRunner !== 'function') fail('R390 scheduled counterfactual runner is required');
  if (typeof legalActionsProvider !== 'function') fail('R390 legalActionsProvider is required');
  if (typeof actionFeatureProvider !== 'function') fail('R390 actionFeatureProvider is required');
  if (!['ally', 'enemy'].includes(perspectiveSide)) fail('R390 perspectiveSide must be ally or enemy');
  const baselineDescriptors = SelfPlay.validateDecisionBaselinePolicies(decisionBaselinePolicies);
  const nativeProviderDescriptor = typeof legalActionsProvider.describe === 'function'
    ? legalActionsProvider.describe() : null;
  if (!nativeProviderDescriptor
      || nativeProviderDescriptor.source !== 'native_catalog_provider_to_r351_scheduled_provider_adapter'
      || nativeProviderDescriptor.id !== legalActionProviderId
      || nativeProviderDescriptor.configSha256 !== String(legalActionProviderConfigHash).toLowerCase()) {
    fail('R390 requires the exact R384 native-catalog-to-R351 scheduled provider identity and configuration',
      'R390_NATIVE_CATALOG_PROVIDER_REQUIRED', { observedSource: nativeProviderDescriptor?.source || null });
  }
  const groups = new Map();
  for (const scenario of scenarios) {
    const stateHash = Learning.digest({ initialState: scenario.initialState, initialSchedulerState: scenario.initialSchedulerState ?? null });
    const cluster = text(String(scenario.initialStateCluster ?? ''), 'R390 initialStateCluster');
    if (!groups.has(stateHash)) groups.set(stateHash, { cluster, scenarios: [] });
    const group = groups.get(stateHash);
    if (group.cluster !== cluster) fail('R390 paired root assigned to multiple clusters', 'SELFPLAY_CLUSTER_IDENTITY_MISMATCH');
    group.scenarios.push(scenario);
  }
  const rows = [];
  const blocked = [];
  const maxCandidates = options.maxCandidates ?? 128;
  const maxPlies = options.maxPlies ?? 120;
  for (const [initialStateSha256, group] of groups) {
    try {
      if (group.scenarios.length < 2
          || new Set(group.scenarios.map(row => String(row.randomSeed))).size < 2) {
        fail('R390 requires at least two distinct deterministic branch identifiers for each identical initial state', 'SELFPLAY_PAIRED_ROOTS_INCOMPLETE');
      }
      if (group.scenarios.some(row => !Number.isInteger(row.randomSeed))) {
        fail('R390 deterministic branch identifiers must be integer R351 randomSeed values', 'R390_BRANCH_ID_INVALID');
      }
      const sidePolicies = perspectiveSide === 'ally'
        ? { ally: continuation, enemy: gameManaged }
        : { ally: gameManaged, enemy: continuation };
      const paired = [];
      for (const scenario of group.scenarios) {
        const rootProviderAudits = [];
        const rootBranchesSeen = new Set();
        const trackedNativeProvider = function (roster, actorId, context = {}) {
          const decision = legalActionsProvider(roster, actorId, context);
          if (String(actorId) === String(scenario.initialActorId)) {
            const branchKey = String(context.branchId || `${scenario.scenarioId}:root`);
            if (!rootBranchesSeen.has(branchKey)) {
              rootBranchesSeen.add(branchKey);
              rootProviderAudits.push({
                branchId: branchKey,
                complete: decision?.complete === true,
                actions: Array.isArray(decision?.actions) ? structuredClone(decision.actions) : null,
                coverage: decision?.coverage && typeof decision.coverage === 'object'
                  ? structuredClone(decision.coverage) : null
              });
            }
          }
          return decision;
        };
        const comparison = scheduledCounterfactualRunner({
          scenario,
          policies: sidePolicies,
          legalActionsProvider: trackedNativeProvider,
          legalActionProviderId,
          legalActionProviderConfigHash,
          maxPlies,
          schedulerMode: 'cycle_frozen',
          cycleStartConfirmed: true,
          initialSchedulerState: scenario.initialSchedulerState ?? null,
          maxCandidates,
          chaosEruptionInputsProvider: options.chaosEruptionInputsProvider || null,
          chaosRecoveryHealMultiplierProvider: options.chaosRecoveryHealMultiplierProvider || null,
          chaosOwnerStartProviderId: options.chaosOwnerStartProviderId || null,
          chaosOwnerStartProviderConfigHash: options.chaosOwnerStartProviderConfigHash || null,
          branchId: `${String(scenario.scenarioId)}:R390-cycle-frozen-oracle`
        });
        if (comparison?.metadata?.schedulerMode !== 'cycle_frozen'
            || comparison.metadata.deterministicNoLuck !== true
            || comparison.metadata.syntheticOnly !== true) {
          fail('R390 requires deterministic synthetic cycle-frozen scheduler counterfactuals', 'R390_COUNTERFACTUAL_QUALIFICATION_MISMATCH');
        }
        const observation = comparison.root?.observation;
        const candidates = comparison.root?.candidates;
        const scheduler = observation?.turn?.scheduler;
        if (!observation || observation.schema !== 'veyra_decision_observation_v1'
            || !Array.isArray(candidates) || !candidates.length
            || scheduler?.schema !== 'veyra_cycle_frozen_scheduler_observation_v1') {
          fail('R390 root must include actor-observable candidates and sanitized cycle-frozen scheduler context', 'R390_SCHEDULER_OBSERVATION_MISSING');
        }
        if (comparison.metadata.preparedRootObservationSha256 !== comparison.root.observationSha256
            || comparison.metadata.preparedRootCandidateSetSha256 !== comparison.root.candidateSetSha256
            || comparison.root.observationSha256 !== Learning.digest(observation)
            || comparison.root.candidateSetSha256 !== Learning.digest(candidates)
            || comparison.metadata.schedulerContextSha256 !== Learning.digest(scheduler)) {
          fail('R390 root observation, exact native candidates, and scheduler projection are not hash-bound to the R352 prepared decision',
            'R390_ROOT_HASH_BINDING_MISMATCH');
        }
        const expectedRootProviderCalls = candidates.length + 1; // capture + one strictly forced branch per candidate
        if (rootProviderAudits.length !== expectedRootProviderCalls) {
          fail('R390 did not observe the native catalog provider at the capture root and every forced-action root',
            'R390_NATIVE_ROOT_AUDIT_INCOMPLETE', { expected: expectedRootProviderCalls, observed: rootProviderAudits.length });
        }
        const nativeActionEnvelopeHashes = [];
        const nativeCoverageHashes = [];
        const nativeActionSemanticHashes = [];
        const nativeCoverageSemanticHashes = [];
        const normalizedActionSets = [];
        const normalizedCoverageSets = [];
        for (const audit of rootProviderAudits) {
          const coverage = audit.coverage;
          const unresolvedSkills = Array.isArray(coverage?.unresolvedSkills) ? coverage.unresolvedSkills : null;
          const unresolvedNativeActions = Array.isArray(coverage?.unresolvedNativeActions) ? coverage.unresolvedNativeActions : null;
          const partiallyRestrictedSkills = Array.isArray(coverage?.partiallyRestrictedSkills)
            ? coverage.partiallyRestrictedSkills : null;
          const unresolvedGateCount = [...(unresolvedSkills || []), ...(unresolvedNativeActions || [])].reduce((sum, row) =>
            sum + (Array.isArray(row?.unresolvedGates) ? row.unresolvedGates.length : 0), 0);
          if (audit.complete !== true || !Array.isArray(audit.actions) || !audit.actions.length
              || !coverage || unresolvedSkills == null || unresolvedNativeActions == null || partiallyRestrictedSkills == null
              || !Array.isArray(coverage.excludedSkills)
              || !Number.isInteger(coverage.unresolvedAvailabilityGateCount)
              || coverage.unresolvedAvailabilityGateCount !== unresolvedGateCount
              || !['complete', 'known_candidates_with_unresolved_skill_exclusions',
                'known_candidates_with_unresolved_native_action_exclusions',
                'known_candidates_with_unresolved_skill_and_native_action_exclusions'].includes(coverage.actionSetCompleteness)) {
            fail('R390 native catalog root did not provide a valid nonempty, evidence-bearing known-candidate action set',
              'R390_NATIVE_ACTION_SET_INVALID', { branchId: audit.branchId,
                actionSetCompleteness: coverage?.actionSetCompleteness || null,
                unresolvedAvailabilityGateCount: coverage?.unresolvedAvailabilityGateCount ?? null });
          }
          const unresolvedNames = new Set([...unresolvedSkills, ...unresolvedNativeActions].map(row => String(row.skillName)));
          const emittedNames = new Set(audit.actions.map(action => String(action.skill?.name ?? '')));
          if ([...unresolvedNames].some(name => emittedNames.has(name))) {
            fail('R390 native catalog emitted an action for a skill whose availability remains unresolved',
              'R390_UNRESOLVED_SKILL_ACTION_EMITTED', { branchId: audit.branchId,
                unresolvedSkillNames: [...unresolvedNames] });
          }
          // Invocation-bound evidence is expected to differ by forced branch.
          // Compare the full semantic action envelope after removing only those
          // per-invocation bindings; R352 separately hashes structural handles.
          const canonicalActions = audit.actions.map(raw => {
            const action = structuredClone(raw);
            delete action.actionId;
            delete action.actorId;
            if (action.legalityEvidence && typeof action.legalityEvidence === 'object') {
              delete action.legalityEvidence.runtimeDecisionBinding;
              delete action.legalityEvidence.runtimeSkillInventoryDecisionBinding;
              if (action.legalityEvidence.runtimeSkillInventory
                  && typeof action.legalityEvidence.runtimeSkillInventory === 'object') {
                delete action.legalityEvidence.runtimeSkillInventory.decisionKey;
              }
            }
            return action;
          });
          const normalizeCoverageEvidence = value => {
            if (Array.isArray(value)) return value.map(normalizeCoverageEvidence);
            if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
              .filter(([key]) => key !== 'evidence')
              .map(([key, child]) => [key, normalizeCoverageEvidence(child)]));
            return value;
          };
          const semanticCoverage = normalizeCoverageEvidence(coverage);
          normalizedActionSets.push(canonicalActions);
          normalizedCoverageSets.push(semanticCoverage);
          nativeActionEnvelopeHashes.push(Learning.digest(audit.actions));
          nativeCoverageHashes.push(Learning.digest(coverage));
          nativeActionSemanticHashes.push(Learning.digest(canonicalActions));
          nativeCoverageSemanticHashes.push(Learning.digest(semanticCoverage));
        }
        if (rootProviderAudits.some(audit => audit.actions.length !== candidates.length)) {
          fail('R390 native catalog raw action count disagrees with the exact R352 structural candidate set',
            'R390_NATIVE_ROOT_ACTION_COUNT_MISMATCH', { actionCounts: rootProviderAudits.map(audit => audit.actions?.length ?? null),
              candidateCount: candidates.length });
        }
        const nativeActionIds = rootProviderAudits[0].actions.map((action, index) => {
          const actionId = action?.actionId;
          if (typeof actionId !== 'string' || !actionId.trim() || actionId.trim() !== actionId) {
            fail('R390 audited native action IDs must be nonempty, trimmed strings',
              'R390_NATIVE_ACTION_ID_INVALID', { branchId: rootProviderAudits[0].branchId, actionIndex: index });
          }
          return actionId;
        });
        if (new Set(nativeActionIds).size !== nativeActionIds.length) {
          fail('R390 audited native action IDs must be unique within the complete candidate set',
            'R390_NATIVE_ACTION_ID_DUPLICATE', { branchId: rootProviderAudits[0].branchId });
        }
        for (const audit of rootProviderAudits.slice(1)) {
          const auditedIds = audit.actions.map((action, index) => {
            const actionId = action?.actionId;
            if (typeof actionId !== 'string' || !actionId.trim() || actionId.trim() !== actionId) {
              fail('R390 forced-root native action IDs must remain nonempty, trimmed strings',
                'R390_NATIVE_ACTION_ID_INVALID', { branchId: audit.branchId, actionIndex: index });
            }
            return actionId;
          });
          if (new Set(auditedIds).size !== auditedIds.length) {
            fail('R390 forced-root native action IDs must remain unique',
              'R390_NATIVE_ACTION_ID_DUPLICATE', { branchId: audit.branchId });
          }
          if (auditedIds.length !== nativeActionIds.length
              || auditedIds.some((actionId, index) => actionId !== nativeActionIds[index])) {
            fail('R390 native action IDs must preserve the exact ordered mapping across capture and forced-root audits',
              'R390_NATIVE_ACTION_ID_MAPPING_MISMATCH', { branchId: audit.branchId });
          }
        }
        if (new Set(nativeActionSemanticHashes).size !== 1 || new Set(nativeCoverageSemanticHashes).size !== 1) {
          fail('R390 native action semantics or skill/target completeness changed across the forced root branches',
            'R390_NATIVE_ROOT_SEMANTIC_MISMATCH', { nativeActionSemanticHashes, nativeCoverageSemanticHashes });
        }
        if (!Array.isArray(comparison.outcomes) || comparison.outcomes.length !== candidates.length) {
          fail('R390 counterfactual result omitted one or more root candidate outcomes', 'R390_COUNTERFACTUAL_SET_INCOMPLETE');
        }
        function diffPaths(left, right, prefix = '$', output = []) {
          if (output.length >= 32) return output;
          if (Object.is(left, right)) return output;
          if (left == null || right == null || typeof left !== 'object' || typeof right !== 'object') {
            output.push(prefix); return output;
          }
          if (Array.isArray(left) !== Array.isArray(right)) { output.push(prefix); return output; }
          const leftKeys = Object.keys(left).sort(), rightKeys = Object.keys(right).sort();
          for (const key of [...new Set([...leftKeys, ...rightKeys])].sort()) {
            if (!Object.prototype.hasOwnProperty.call(left, key) || !Object.prototype.hasOwnProperty.call(right, key)) {
              output.push(`${prefix}.${key}`);
            } else diffPaths(left[key], right[key], `${prefix}.${key}`, output);
            if (output.length >= 32) break;
          }
          return output;
        }
        const candidateSetSha256 = Learning.digest(candidates);
        paired.push({ scenario, observation, candidates, candidateSetSha256, comparison,
          nativeRootProviderAudit: {
            branchCount: rootProviderAudits.length,
            completeBranchCount: rootProviderAudits.filter(audit => audit.complete).length,
            candidateCount: candidates.length,
            nativeActionIds: nativeActionIds.slice(),
            coverageSnapshot: structuredClone(rootProviderAudits[0].coverage),
            distinctRawActionEnvelopeHashes: new Set(nativeActionEnvelopeHashes).size,
            distinctCoverageHashes: new Set(nativeCoverageHashes).size,
            distinctNormalizedActionEnvelopeHashes: new Set(nativeActionSemanticHashes).size,
            distinctNormalizedCoverageHashes: new Set(nativeCoverageSemanticHashes).size,
            actionEnvelopeDiffPaths: normalizedActionSets.slice(1).flatMap(set => diffPaths(normalizedActionSets[0],set)).slice(0,32),
            coverageDiffPaths: normalizedCoverageSets.slice(1).flatMap(set => diffPaths(normalizedCoverageSets[0],set)).slice(0,32)
          }
        });
      }
      const first = paired[0];
      const observationSha256 = Learning.digest(first.observation);
      const nativeActionIds = first.nativeRootProviderAudit.nativeActionIds;
      if (!Array.isArray(nativeActionIds) || nativeActionIds.length !== first.candidates.length
          || nativeActionIds.some(actionId => typeof actionId !== 'string' || !actionId.trim() || actionId.trim() !== actionId)
          || new Set(nativeActionIds).size !== nativeActionIds.length) {
        fail('R390 first paired root has no complete unique native action identity set',
          'R390_NATIVE_ACTION_ID_SET_INVALID');
      }
      for (const item of paired.slice(1)) {
        if (Learning.digest(item.observation) !== observationSha256
            || item.candidateSetSha256 !== first.candidateSetSha256) {
          fail('R390 paired seeds did not reproduce the same actor observation, scheduler state and generated legal set',
            'R390_PAIRED_ROOT_OBSERVATION_MISMATCH');
        }
        const itemNativeActionIds = item.nativeRootProviderAudit.nativeActionIds;
        if (!Array.isArray(itemNativeActionIds) || itemNativeActionIds.length !== nativeActionIds.length
            || itemNativeActionIds.some((actionId, index) => actionId !== nativeActionIds[index])) {
          fail('R390 paired seeds did not preserve the ordered native action identity mapping',
            'R390_PAIRED_NATIVE_ACTION_ID_MISMATCH');
        }
      }
      const firstCoverage = first.nativeRootProviderAudit.coverageSnapshot;
      const unresolvedSkillNames = firstCoverage.unresolvedSkills.map(row => String(row.skillName)).sort();
      const unresolvedNativeActionNames = firstCoverage.unresolvedNativeActions.map(row => String(row.skillName)).sort();
      const partiallyRestrictedSkillNames = firstCoverage.partiallyRestrictedSkills
        .map(row => String(row.skillName)).sort();
      const hasUnresolvedNative = unresolvedNativeActionNames.length > 0;
      const candidateSetComplete = firstCoverage.actionSetCompleteness === 'complete'
        && firstCoverage.unresolvedAvailabilityGateCount === 0
        && unresolvedSkillNames.length === 0 && !hasUnresolvedNative && partiallyRestrictedSkillNames.length === 0;
      const candidateSetScope = candidateSetComplete ? 'complete_catalog_action_set'
        : (unresolvedSkillNames.length && hasUnresolvedNative
          ? 'known_candidates_with_unresolved_attack_and_native_action_exclusions'
          : hasUnresolvedNative ? 'known_candidates_with_unresolved_native_action_exclusions'
            : unresolvedSkillNames.length && partiallyRestrictedSkillNames.length
              ? 'known_candidates_with_unresolved_and_client_restricted_skill_exclusions'
              : unresolvedSkillNames.length ? 'known_candidates_with_unresolved_skill_exclusions'
                : 'known_candidates_with_client_restricted_skill_exclusions');
      const actionIdByHandle = new Map();
      for (let candidateIndex = 0; candidateIndex < first.candidates.length; candidateIndex++) {
        const handle = first.candidates[candidateIndex]?.handle;
        if (handle !== `candidate:${candidateIndex}` || actionIdByHandle.has(handle)) {
          fail('R390 selector handles must be unique and preserve native candidate ordering',
            'R390_CANDIDATE_HANDLE_INVALID', { candidateIndex, handle: handle ?? null });
        }
        const nativeActionId = nativeActionIds[candidateIndex];
        if (typeof nativeActionId !== 'string' || !nativeActionId.trim() || nativeActionId.trim() !== nativeActionId) {
          fail('R390 selector handle has no valid corresponding native action ID',
            'R390_NATIVE_ACTION_ID_MAPPING_INCOMPLETE', { candidateIndex, handle });
        }
        actionIdByHandle.set(handle, nativeActionId);
      }
      if (actionIdByHandle.size !== nativeActionIds.length) {
        fail('R390 selector handles and audited native action IDs are not a complete one-to-one mapping',
          'R390_NATIVE_ACTION_ID_MAPPING_INCOMPLETE');
      }
      const decisionBaselineSelections = SelfPlay.selectDecisionBaselineActions({
        policies: baselineDescriptors,
        selectorInput: { observation: first.observation, candidates: first.candidates },
        actionIdByHandle
      });
      const actions = [];
      for (let candidateIndex = 0; candidateIndex < first.candidates.length; candidateIndex++) {
        const candidate = first.candidates[candidateIndex];
        if (candidate?.handle !== `candidate:${candidateIndex}`) {
          fail('R390 candidate handles must preserve their native generated ordering', 'R390_CANDIDATE_HANDLE_INVALID');
        }
        const values = [];
        for (const item of paired) {
          const outcome = item.comparison.outcomes.find(row => row.candidateIndex === candidateIndex);
          if (!outcome || outcome.candidateHandle !== candidate.handle
              || outcome.complete !== true || outcome.terminal !== true
              || outcome.forcedAtRoot !== true || !Number.isFinite(outcome.terminalUtility)
              || !/^[a-f0-9]{64}$/i.test(outcome.finalStateSha256 || '')) {
            fail(`R390 missing complete terminal counterfactual for ${candidate.handle}`, 'R390_COUNTERFACTUAL_BRANCH_INCOMPLETE');
          }
          values.push({ scenarioId: String(item.scenario.scenarioId), utility: outcome.terminalUtility,
            branchId: outcome.branchId, terminalStateSha256: outcome.finalStateSha256 });
        }
        const featureValue = actionFeatureProvider(first.observation, candidate, {
          initialStateCluster: group.cluster,
          rootStateSha256: observationSha256,
          sourceInitialStateSha256: initialStateSha256,
          perspective: 'self',
          schedulerContext: structuredClone(first.observation.turn.scheduler),
          oracle: 'R390_cycle_frozen_scheduled_terminal_counterfactuals'
        });
        if (!featureValue || typeof featureValue !== 'object' || Array.isArray(featureValue)) {
          fail('R390 actionFeatureProvider must return a feature object');
        }
        const featureKeys = Object.keys(featureValue).sort();
        if (!featureKeys.length || featureKeys.some(key => !Number.isFinite(featureValue[key]))) {
          fail('R390 action features must be nonempty finite numeric values');
        }
        actions.push({
          actionId: actionIdByHandle.get(candidate.handle),
          features: Object.fromEntries(featureKeys.map(key => [key, featureValue[key]])),
          pairedScenarioCount: values.length,
          meanUtility: values.reduce((sum, row) => sum + row.utility, 0) / values.length,
          scenarioUtilities: values
        });
      }
      const sourceInitialStateSnapshot = structuredClone(group.scenarios[0].initialState);
      const sourceInitialStateSha256 = Learning.digest(sourceInitialStateSnapshot);
      rows.push({
        provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
        complete: true,
        terminal: true,
        candidateOutcomesComplete: true,
        candidateSetComplete,
        candidateSetScope,
        unresolvedSkillNames,
        unresolvedNativeActionNames,
        partiallyRestrictedSkillNames,
        globalOptimalActionLabelEligible: candidateSetComplete,
        decisionBaselineSelections,
        stateHash: observationSha256,
        sourceInitialStateSha256,
        sourceInitialStateSnapshot,
        sourceInitialStateDecisionRootSha256: initialStateSha256,
        initialStateCluster: group.cluster,
        continuationPolicyId: continuation.id,
        continuationPolicyVersion: continuation.version,
        continuationPolicyConfigSha256: continuation.configSha256,
        simulatorVersion: Counterfactual.SIMULATION_VERSION,
        informationMode: 'full_information_diagnostic',
        actorObservableActionFeatures: true,
        schedulerContextSha256: Learning.digest(first.observation.turn.scheduler),
        nativeRootProviderAudit: structuredClone(first.nativeRootProviderAudit),
        schedulerMode: 'cycle_frozen',
        sourceScenarioProvenance: group.scenarios.map(scenario => ({
          scenarioId: String(scenario.scenarioId),
          sourceMatchId: String(scenario.sourceMatchId),
          syntheticOnly: scenario.syntheticOnly === true,
          sourceEvidenceRef: null,
          sourceEvidenceSha256: null,
          initialStateEvidenceRef: null
        })),
        actions
      });
    } catch (error) {
      blocked.push({ stateHash: initialStateSha256, initialStateCluster: group.cluster,
        code: error.code || 'R390_ACTION_ORACLE_BLOCKED', message: String(error.message || error) });
    }
  }
  return {
    metadata: {
      schema: 'veyra.r390_cycle_frozen_action_oracle.v1',
      provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false, syntheticOnly: true },
      metricBasis: 'paired_terminal_counterfactual_oracle_using_r351_cycle_frozen_scheduler',
      randomness: 'deterministic_no_luck; distinct integer randomSeed values are R351 branch identifiers only, not independent stochastic replications',
      informationMode: 'full_information_diagnostic_with_actor_observable_features_only',
      featureBoundary: 'only sanitized actor-relative scheduler structure and actor-observable combat state reach features; full state remains inside transition kernel',
      qualification: { syntheticTrainingRows: true, serverLegalActionParityAuthenticated: false,
        fullRulesetCoverageAuthenticated: false, sourceBackedTraining: false },
      partialActionSetHandling: 'evaluate every emitted evidenced-available action; preserve unresolved sibling-skill exclusions; disallow global-optimal action labels for incomplete candidate domains'
    },
    rows,
    blocked
  };
}

function runActionOracle({ scenarios, legalActionsProvider, legalActionProviderId,
  legalActionProviderConfigHash, continuationPolicy, gameManagedPolicy, actionFeatureProvider, options = {},
  scheduledCounterfactualRunner = null, decisionBaselinePolicies = [] } = {}) {
  const baselineDescriptors = SelfPlay.validateDecisionBaselinePolicies(decisionBaselinePolicies);
  const continuation = descriptor(continuationPolicy, 'continuationPolicy');
  const gameManaged = descriptor(gameManagedPolicy, 'gameManagedPolicy');
  const perspectiveSide = options.perspectiveSide || 'ally';
  const mode = balancedMode(scenarios[0], 'actionOracle.scenarios[0]');
  if (mode === '5v5') {
    const hybrid = typeof continuation.describe === 'function' ? continuation.describe() : null;
    if (hybrid?.schema !== 'veyra.engine_plus_game_managed_side_policy_r377_v1'
        || hybrid.rosterSize !== 5 || typeof hybrid.engineActorRef !== 'string') {
      fail('5v5 action-value continuation must be the R377 one-Engine-actor/four-game-managed-ally hybrid',
        'ENGINE_LEARNING_5V5_HYBRID_CONTINUATION_REQUIRED', {
          continuationPolicyId: continuation.id, observedSchema: hybrid?.schema || null
        });
    }
    for (const scenario of scenarios) {
      const rootActor = scenario.initialState.find(unit => String(unit.id) === String(scenario.initialActorId));
      if (!rootActor || String(rootActor.side) !== perspectiveSide) {
        fail('5v5 action-value root actor must belong to the configured Engine perspective side',
          'ENGINE_LEARNING_5V5_ROOT_ACTOR_INVALID', { scenarioId: scenario.scenarioId });
      }
      const sideRows = scenario.initialState.filter(unit => String(unit.side) === perspectiveSide)
        .slice().sort((a, b) => Number(a.position ?? a.slot) - Number(b.position ?? b.slot));
      const rootSlot = sideRows.findIndex(unit => String(unit.id) === String(rootActor.id)) + 1;
      if (hybrid.engineActorRef !== `self:${rootSlot}`) {
        fail('5v5 action-value root actor must be the exact actor routed to the Engine policy',
          'ENGINE_LEARNING_5V5_ROOT_ENGINE_ACTOR_MISMATCH', {
            scenarioId: scenario.scenarioId, expectedEngineActorRef: `self:${rootSlot}`,
            configuredEngineActorRef: hybrid.engineActorRef
          });
      }
    }
  }
  if (scheduledCounterfactualRunner != null) {
    return runScheduledActionOracleR390({
      scenarios, legalActionsProvider, legalActionProviderId, legalActionProviderConfigHash,
      continuation, gameManaged, actionFeatureProvider, options, scheduledCounterfactualRunner,
      perspectiveSide, decisionBaselinePolicies: baselineDescriptors
    });
  }
  const actorObservablePolicy = input => continuation.selectAction(input);
  const opponentPolicy = (actions, context) => {
    const input = context?.actorObservableInput;
    if (!input || input.schema !== 'r266_actor_observable_selector_input_v1'
        || !Array.isArray(input.candidates) || input.candidates.length !== actions.length) {
      fail('game-managed opponent requires a same-branch actor-observable legal-candidate projection',
        'ENGINE_LEARNING_OPPONENT_OBSERVATION_MISSING');
    }
    const selectedHandle = gameManaged.selectAction(input);
    if (typeof selectedHandle !== 'string' || !/^candidate:\d+$/.test(selectedHandle)) {
      fail('game-managed opponent must return one structural candidate handle', 'ENGINE_LEARNING_OPPONENT_HANDLE_INVALID');
    }
    const index = Number(selectedHandle.slice('candidate:'.length));
    if (!Number.isSafeInteger(index) || index < 0 || index >= actions.length
        || input.candidates[index]?.handle !== selectedHandle) {
      fail('game-managed opponent selected outside the exact actor-observable candidate list',
        'ENGINE_LEARNING_OPPONENT_SELECTED_UNKNOWN_ACTION', { selectedHandle });
    }
    return actions[index];
  };
  if (typeof continuation.snapshotState === 'function') {
    actorObservablePolicy.snapshotState = () => continuation.snapshotState();
    actorObservablePolicy.restoreState = state => continuation.restoreState(state);
  }
  if (typeof gameManaged.snapshotState === 'function') {
    opponentPolicy.snapshotState = () => gameManaged.snapshotState();
    opponentPolicy.restoreState = state => gameManaged.restoreState(state);
  }
  const result = SelfPlay.generateActionValueRows({
    scenarios,
    legalActionsProvider,
    legalActionProviderId,
    legalActionProviderConfigHash,
    opponentPolicy,
    opponentPolicyId: gameManaged.id,
    opponentPolicyVersion: gameManaged.version,
    opponentPolicyConfigHash: gameManaged.configSha256,
    continuationPolicy: 'actor_observable_policy',
    actorObservablePolicy,
    actorObservablePolicyId: continuation.id,
    actorObservablePolicyVersion: continuation.version,
    actorObservablePolicyConfigHash: continuation.configSha256,
    actionFeatureProvider,
    perspectiveSide,
    searchPlies: options.searchPlies ?? 2,
    nodeBudget: options.nodeBudget ?? 1200,
    maxPlies: options.maxPlies ?? 120,
    maxCandidates: options.maxCandidates ?? 128,
    maxTotalBranches: options.maxTotalBranches ?? 20000,
    weights: options.weights || {},
    chaosEruptionInputsProvider: options.chaosEruptionInputsProvider || null,
    chaosRecoveryHealMultiplierProvider: options.chaosRecoveryHealMultiplierProvider || null,
    chaosOwnerStartProviderId: options.chaosOwnerStartProviderId || null,
    chaosOwnerStartProviderConfigHash: options.chaosOwnerStartProviderConfigHash || null,
    decisionBaselinePolicies: baselineDescriptors
  });
  if (result.blocked.length) {
    fail('action-value oracle could not complete every root; incomplete roots are never trained',
      'SELFPLAY_ACTION_ORACLE_BLOCKED', result.blocked);
  }
  return result;
}


function evaluateDecisionBaselines(rows, policies = []) {
  if (!Array.isArray(rows)) fail('decision baseline evaluation rows must be an array');
  const baselines = SelfPlay.validateDecisionBaselinePolicies(policies);
  if (!baselines.length) return Object.freeze([]);
  if (!rows.length) fail('decision baseline evaluation requires matched root rows');
  const summaries = baselines.map(policy => ({
    policy: Object.freeze({ id: policy.id, version: policy.version, configSha256: policy.configSha256 }),
    rootCount: 0,
    candidateSetCoverage: { completeRootCount: 0, incompleteRootCount: 0, completeRate: null, denominator: rows.length },
    selection: {
      attemptCount: 0, completeCandidateSetAttemptCount: 0, selectedCount: 0,
      observedSynchronousOutcomeCount: 0, completeCandidateSetOutcomeCount: 0,
      asyncCount: 0, failureCount: 0, invalidSelectionCount: 0, outOfSetCount: 0,
      illegalSelectionCount: 0, illegalSelectionDenominator: 0, illegalSelectionRate: null
    },
    top1: { optimalCount: 0, sampleCount: 0, eligibleDenominator: 0, rate: null },
    absoluteRegret: { mean: null, p95: null, p99: null, worst: null, sampleCount: 0, eligibleDenominator: 0 },
    normalizedRegret: {
      mean: null, p95: null, p99: null, worst: null, sampleCount: 0, eligibleDenominator: 0,
      excludedZeroUtilityRangeRootCount: 0, disposition: 'not_measured_no_eligible_complete_selection'
    },
    _top1Values: [], _absoluteRegrets: [], _normalizedRegrets: []
  }));
  function percentile(values, fraction) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const position = (sorted.length - 1) * fraction;
    const lower = Math.floor(position), upper = Math.ceil(position);
    if (lower === upper) return sorted[lower];
    return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
  }
  for (const [rowIndex, row] of rows.entries()) {
    const selections = row && row.decisionBaselineSelections;
    if (!Array.isArray(selections) || selections.length !== baselines.length) {
      fail('decision baseline row ' + rowIndex + ' does not contain exactly one result for every configured baseline',
        'SELFPLAY_BASELINE_RESULT_MISSING');
    }
    const complete = row.candidateSetComplete === true && row.globalOptimalActionLabelEligible === true;
    let actionUtilities = null;
    if (complete) {
      if (!Array.isArray(row.actions) || !row.actions.length) {
        fail('complete decision baseline row ' + rowIndex + ' has no legal candidate utilities',
          'SELFPLAY_BASELINE_CANDIDATE_SET_INVALID');
      }
      actionUtilities = new Map();
      for (const action of row.actions) {
        if (!action || typeof action.actionId !== 'string' || !action.actionId
            || !Number.isFinite(action.meanUtility) || actionUtilities.has(action.actionId)) {
          fail('complete decision baseline row ' + rowIndex + ' has duplicate or malformed candidate utility identities',
            'SELFPLAY_BASELINE_CANDIDATE_SET_INVALID');
        }
        actionUtilities.set(action.actionId, action.meanUtility);
      }
    }
    for (let index = 0; index < baselines.length; index++) {
      const expected = baselines[index], selection = selections[index];
      if (!selection || selection.policyId !== expected.id || selection.policyVersion !== expected.version
          || selection.policyConfigSha256 !== expected.configSha256) {
        fail('decision baseline row ' + rowIndex + ' identity/order does not match the frozen baseline descriptor',
          'SELFPLAY_BASELINE_POLICY_IDENTITY_MISMATCH');
      }
      const summary = summaries[index];
      summary.rootCount++;
      summary.selection.attemptCount++;
      if (complete) {
        summary.candidateSetCoverage.completeRootCount++;
        summary.selection.completeCandidateSetAttemptCount++;
      } else summary.candidateSetCoverage.incompleteRootCount++;
      const status = selection.status;
      if (status === 'selected') {
        summary.selection.selectedCount++;
        summary.selection.observedSynchronousOutcomeCount++;
        if (!complete) continue;
        summary.selection.completeCandidateSetOutcomeCount++;
        summary.selection.illegalSelectionDenominator++;
        const utility = actionUtilities.get(selection.selectedActionId);
        if (typeof selection.selectedActionId !== 'string' || utility === undefined) {
          summary.selection.invalidSelectionCount++;
          summary.selection.illegalSelectionCount++;
          continue;
        }
        const best = Math.max(...actionUtilities.values()), worst = Math.min(...actionUtilities.values());
        const rawRegret = Math.max(0, best - utility), range = best - worst;
        summary._top1Values.push(Math.abs(utility - best) <= 1e-12 ? 1 : 0);
        summary._absoluteRegrets.push(rawRegret);
        if (range > 1e-12) summary._normalizedRegrets.push(Math.max(0, Math.min(1, rawRegret / range)));
        else summary.normalizedRegret.excludedZeroUtilityRangeRootCount++;
      } else if (status === 'out_of_set') {
        summary.selection.outOfSetCount++;
        summary.selection.observedSynchronousOutcomeCount++;
        if (complete) {
          summary.selection.completeCandidateSetOutcomeCount++;
          summary.selection.illegalSelectionDenominator++;
          summary.selection.illegalSelectionCount++;
        }
      } else if (status === 'invalid_selection') {
        summary.selection.invalidSelectionCount++;
        summary.selection.observedSynchronousOutcomeCount++;
        if (complete) {
          summary.selection.completeCandidateSetOutcomeCount++;
          summary.selection.illegalSelectionDenominator++;
          summary.selection.illegalSelectionCount++;
        }
      } else if (status === 'async_not_supported') summary.selection.asyncCount++;
      else if (status === 'selection_failed') summary.selection.failureCount++;
      else fail('decision baseline row ' + rowIndex + ' has unsupported selection status ' + String(status),
        'SELFPLAY_BASELINE_SELECTION_STATUS_INVALID');
    }
  }
  return Object.freeze(summaries.map(summary => {
    const roots = summary.rootCount, completeRoots = summary.candidateSetCoverage.completeRootCount;
    const top1Count = summary._top1Values.length, absoluteCount = summary._absoluteRegrets.length;
    const normalizedCount = summary._normalizedRegrets.length;
    const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    summary.candidateSetCoverage.completeRate = roots ? completeRoots / roots : null;
    summary.top1.optimalCount = summary._top1Values.reduce((sum, value) => sum + value, 0);
    summary.top1.sampleCount = top1Count; summary.top1.eligibleDenominator = top1Count;
    summary.top1.rate = mean(summary._top1Values);
    summary.absoluteRegret.mean = mean(summary._absoluteRegrets);
    summary.absoluteRegret.p95 = percentile(summary._absoluteRegrets, 0.95);
    summary.absoluteRegret.p99 = percentile(summary._absoluteRegrets, 0.99);
    summary.absoluteRegret.worst = absoluteCount ? Math.max(...summary._absoluteRegrets) : null;
    summary.absoluteRegret.sampleCount = absoluteCount; summary.absoluteRegret.eligibleDenominator = absoluteCount;
    summary.normalizedRegret.mean = mean(summary._normalizedRegrets);
    summary.normalizedRegret.p95 = percentile(summary._normalizedRegrets, 0.95);
    summary.normalizedRegret.p99 = percentile(summary._normalizedRegrets, 0.99);
    summary.normalizedRegret.worst = normalizedCount ? Math.max(...summary._normalizedRegrets) : null;
    summary.normalizedRegret.sampleCount = normalizedCount; summary.normalizedRegret.eligibleDenominator = normalizedCount;
    summary.normalizedRegret.disposition = normalizedCount ? 'measured'
      : absoluteCount ? 'non_discriminating_all_eligible_roots_have_zero_utility_range'
        : 'not_measured_no_eligible_complete_selection';
    summary.selection.illegalSelectionRate = summary.selection.illegalSelectionDenominator
      ? summary.selection.illegalSelectionCount / summary.selection.illegalSelectionDenominator : null;
    delete summary._top1Values; delete summary._absoluteRegrets; delete summary._normalizedRegrets;
    return Object.freeze(summary);
  }));
}

function completeTournament(result, label) {
  const planned = result?.metadata?.pairCountPlanned;
  const completed = result?.metadata?.pairCountComplete;
  if (!result || !Array.isArray(result.blockedMatches) || result.blockedMatches.length
      || !Number.isInteger(planned) || completed !== planned || !Array.isArray(result.pairs) || result.pairs.length !== planned) {
    fail(`${label} must contain only complete terminal policy pairs`, 'SELFPLAY_TOURNAMENT_INCOMPLETE', {
      planned, completed, blockedMatches: result?.blockedMatches || []
    });
  }
}

// Gate C consumes outcomes from a frozen policy, so it must not quietly
// promote a match whose policy was offered only a known subset of a decision
// root's legal actions. Keep normal simulator execution subtractive: callers
// can still evaluate the independently known siblings, but strict WPR rows
// require a complete action-domain declaration at every actor decision.
function inspectWprDecisionActionSet(supplied, actorId, context = {}, decisionState = null) {
  const coverage = supplied && typeof supplied === 'object' && !Array.isArray(supplied)
    ? supplied.coverage : null;
  const actions = Array.isArray(supplied?.actions) ? supplied.actions : null;
  const unresolvedSkills = Array.isArray(coverage?.unresolvedSkills) ? coverage.unresolvedSkills : null;
  const unresolvedNativeActions = Array.isArray(coverage?.unresolvedNativeActions)
    ? coverage.unresolvedNativeActions : null;
  const partiallyRestrictedSkills = Array.isArray(coverage?.partiallyRestrictedSkills)
    ? coverage.partiallyRestrictedSkills : null;
  const unresolvedSkillNames = unresolvedSkills
    ? unresolvedSkills.map(row => String(row?.skillName ?? '(unknown)')).sort() : null;
  const unresolvedNativeActionNames = unresolvedNativeActions
    ? unresolvedNativeActions.map(row => String(row?.skillName ?? '(unknown)')).sort() : null;
  const partiallyRestrictedSkillNames = partiallyRestrictedSkills
    ? partiallyRestrictedSkills.map(row => String(row?.skillName ?? '(unknown)')).sort() : null;
  const complete = supplied?.complete === true
    && typeof supplied?.evidence === 'string' && supplied.evidence.trim().length > 0
    && actions != null && actions.length > 0
    && coverage != null && unresolvedSkills != null && unresolvedNativeActions != null
    && partiallyRestrictedSkills != null
    && unresolvedSkills.length === 0 && unresolvedNativeActions.length === 0
    && partiallyRestrictedSkills.length === 0
    && coverage.actionSetCompleteness === 'complete'
    && coverage.trainingEligible === true
    && coverage.counterfactualTrainingAdmission?.eligible === true
    && coverage.unresolvedAvailabilityGateCount === 0
    && coverage.unresolvedActionEnvelopeCount === 0
    && coverage.unresolvedActionEnvelopeInputCount === 0
    && coverage.unresolvedTargetEnumerationCount === 0
    && coverage.clientCandidateIntersection == null;
  const core = {
    schema: 'veyra.r458_wpr_decision_action_set_audit.v1',
    actorId: actorId == null ? null : String(actorId),
    phase: typeof context?.phase === 'string' ? context.phase : null,
    ply: Number.isSafeInteger(context?.ply) ? context.ply : null,
    branchId: typeof context?.branchId === 'string' ? context.branchId : null,
    decisionStateSha256: decisionState == null ? null : Learning.digest(decisionState),
    actionCount: actions == null ? null : actions.length,
    actionSetSha256: actions == null ? null : Learning.digest(actions),
    evidenceSha256: typeof supplied?.evidence === 'string' ? Learning.digest(supplied.evidence) : null,
    actionSetCompleteness: coverage?.actionSetCompleteness ?? null,
    trainingEligible: coverage?.trainingEligible === true,
    counterfactualTrainingAdmissionEligible: coverage?.counterfactualTrainingAdmission?.eligible === true,
    unresolvedSkillNames,
    unresolvedNativeActionNames,
    partiallyRestrictedSkillNames,
    coverageSha256: coverage && typeof coverage === 'object' && !Array.isArray(coverage)
      ? Learning.digest(coverage) : null,
    complete
  };
  return { ...core, decisionAuditSha256: Learning.digest(core) };
}

function summarizeWprActionSetCoverageAudit(rows, scenarioId, pairId = null) {
  const audits = Array.isArray(rows) ? rows.slice() : [];
  const branchIds = [...new Set(audits.map(row => row?.branchId).filter(value => typeof value === 'string' && value.length))].sort();
  const incomplete = audits.filter(row => row?.complete !== true);
  const pairToken = pairId == null ? null : String(pairId).slice(0, 12);
  const expectedSeatSwapBranches = pairToken ? [
    `${String(scenarioId ?? '(unknown)')}:seat-A-ally:${pairToken}`,
    `${String(scenarioId ?? '(unknown)')}:seat-A-enemy:${pairToken}`
  ] : [];
  const seatSwapBranchCoverageComplete = expectedSeatSwapBranches.length === 2
    && expectedSeatSwapBranches.every(branchRoot => audits.some(row => {
      const match = new RegExp(`^${branchRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:ply:(\\d+)$`).exec(String(row?.branchId ?? ''));
      return match && Number(match[1]) === row?.ply;
    }))
    && audits.every(row => expectedSeatSwapBranches.some(branchRoot => {
      const match = new RegExp(`^${branchRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:ply:(\\d+)$`).exec(String(row?.branchId ?? ''));
      return Boolean(match && Number(match[1]) === row?.ply);
    }));
  const decisionAuditIntegrityComplete = audits.length > 0 && audits.every(row => {
    if (!row || row.schema !== 'veyra.r458_wpr_decision_action_set_audit.v1'
        || !/^[a-f0-9]{64}$/i.test(row.decisionAuditSha256 || '')
        || (row.actionSetSha256 != null && !/^[a-f0-9]{64}$/i.test(row.actionSetSha256))
        || (row.evidenceSha256 != null && !/^[a-f0-9]{64}$/i.test(row.evidenceSha256))
        || (row.coverageSha256 != null && !/^[a-f0-9]{64}$/i.test(row.coverageSha256))) return false;
    const { decisionAuditSha256, ...decisionCore } = row;
    return Learning.digest(decisionCore) === decisionAuditSha256;
  });
  const core = {
    schema: 'veyra.r458_wpr_action_set_coverage_audit.v1',
    scenarioId: String(scenarioId ?? '(unknown)'),
    pairId: pairId == null ? null : String(pairId),
    decisionCount: audits.length,
    distinctSeatSwappedBranchCount: seatSwapBranchCoverageComplete ? 2 : 0,
    seatSwapBranchIds: expectedSeatSwapBranches,
    completeDecisionCount: audits.length - incomplete.length,
    incompleteDecisionCount: incomplete.length,
    decisionAuditIntegrityComplete,
    branchIds,
    seatSwapBranchCoverageComplete,
    decisionAuditsSha256: Learning.digest(audits),
    decisionAudits: audits,
    allDecisionActionSetsComplete: audits.length > 0 && decisionAuditIntegrityComplete
      && incomplete.length === 0 && seatSwapBranchCoverageComplete
  };
  return { ...core, auditSha256: Learning.digest(core) };
}

function validateWprActionSetCoverageAudit(rows, scenarioId, pairId = null) {
  const audit = summarizeWprActionSetCoverageAudit(rows, scenarioId, pairId);
  if (audit.decisionAuditIntegrityComplete !== true && audit.decisionCount > 0) {
    const error = new Error(`WPR scenario ${String(scenarioId)} contains a decision audit whose digest does not match its exact state, action list and coverage`);
    error.code = 'SELFPLAY_WPR_ACTION_AUDIT_INTEGRITY_INVALID';
    error.details = { actionSetCoverageAudit: audit };
    throw error;
  }
  if (audit.allDecisionActionSetsComplete !== true) {
    const error = new Error(`WPR scenario ${String(scenarioId)} contains a decision root with unresolved or incompletely declared legal actions`);
    error.code = 'SELFPLAY_WPR_ACTION_DOMAIN_INCOMPLETE';
    error.details = {
      actionSetCoverageAudit: audit,
      incompleteDecisions: (Array.isArray(rows) ? rows : []).filter(row => row?.complete !== true)
        .map(row => ({ actorId: row?.actorId ?? null, ply: row?.ply ?? null,
          branchId: row?.branchId ?? null, unresolvedSkillNames: row?.unresolvedSkillNames ?? null,
          unresolvedNativeActionNames: row?.unresolvedNativeActionNames ?? null,
          actionSetCompleteness: row?.actionSetCompleteness ?? null }))
    };
    throw error;
  }
  return audit;
}

function runPairedWprMatches({ scenarios, candidatePolicy, opponentPolicy, legalActionsProvider,
  legalActionProviderId, legalActionProviderConfigHash, rolloutFeatureProvider,
  rolloutFeatureProviderIdentity,
  maxPlies = 160, maxPairs = 20000, chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null, chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null, requireCompleteActionSets = false } = {}) {
  if (!Array.isArray(scenarios) || !scenarios.length) fail('WPR scenarios must be a nonempty array');
  if (scenarios.length > maxPairs) fail(`WPR scenario count exceeds maxPairs=${maxPairs}`);
  if (typeof rolloutFeatureProvider !== 'function') fail('WPR rolloutFeatureProvider is required');
  const providerIdentity = Learning.validateRolloutFeatureProviderIdentity(
    rolloutFeatureProviderIdentity,
    rolloutFeatureProviderIdentity ? Learning.digest(rolloutFeatureProviderIdentity) : null,
    'WPR matchup feature provider'
  );
  rolloutFeatureProviderIdentity = providerIdentity.identity;
  const rolloutFeatureProviderIdentitySha256 = providerIdentity.identitySha256;
  const candidateKey = SelfPlay.policyKey(candidatePolicy);
  const opponentKey = SelfPlay.policyKey(opponentPolicy);
  if (candidateKey === opponentKey) fail('WPR candidate and opponent policies must be distinct');
  const pairs = [];
  const rollouts = [];
  const blockedMatches = [];
  const actionSetCoverageAudits = [];
  for (const scenario of scenarios) {
    const decisionActionSetAudits = [];
    let observedPairId = null;
    const trackedLegalActionsProvider = (state, actorId, context = {}) => {
      const supplied = legalActionsProvider(state, actorId, context);
      if (requireCompleteActionSets === true) {
        decisionActionSetAudits.push(inspectWprDecisionActionSet(supplied, actorId, context, state));
      }
      return supplied;
    };
    try {
      const pair = SelfPlay.runSeatSwappedSelfPlayPair({
        scenario,
        policyA: candidatePolicy,
        policyB: opponentPolicy,
        legalActionsProvider: requireCompleteActionSets === true ? trackedLegalActionsProvider : legalActionsProvider,
        legalActionProviderId,
        legalActionProviderConfigHash,
        maxPlies,
        rolloutFeatureProvider,
        rolloutFeatureProviderIdentity,
        chaosEruptionInputsProvider,
        chaosRecoveryHealMultiplierProvider,
        chaosOwnerStartProviderId,
        chaosOwnerStartProviderConfigHash
      });
      observedPairId = pair.pair?.pairId ?? null;
      const actionSetCoverageAudit = requireCompleteActionSets === true
        ? validateWprActionSetCoverageAudit(decisionActionSetAudits, scenario.scenarioId, observedPairId)
        : null;
      const candidateRows = pair.rollouts.filter(row => row.policyId === candidatePolicy.id
        && row.policyVersion === candidatePolicy.version
        && row.policyConfigSha256 === candidatePolicy.configSha256);
      if (!candidateRows.length) fail(`WPR pair ${scenario.scenarioId} produced no candidate-side terminal outcomes`,
        'SELFPLAY_WPR_CANDIDATE_ROLLOUTS_MISSING');
      if (candidateRows.some(row => row.complete !== true || row.terminal !== true
          || row.provenance?.humanActionLabels !== false || row.provenance?.historicalWinnerLabel !== false)) {
        fail(`WPR pair ${scenario.scenarioId} contains incomplete or non-engine outcome rows`,
          'SELFPLAY_WPR_ROLLOUT_PROVENANCE_INVALID');
      }
      const opponentIdentity = { id: opponentPolicy.id, version: opponentPolicy.version,
        configSha256: opponentPolicy.configSha256 };
      rollouts.push(...candidateRows.map(row => ({ ...row, opponentPolicy: opponentIdentity,
        matchupMode: scenario.initialState.filter(unit => unit.side === 'ally').length === 5 ? '5v5_hybrid_vs_game_managed' : '1v1_engine_vs_configured_policy',
        ...(actionSetCoverageAudit ? {
          wprActionSetCoverageAuditSha256: actionSetCoverageAudit.auditSha256,
          wprActionSetCoverageDecisionCount: actionSetCoverageAudit.decisionCount,
          wprActionSetCoverageComplete: actionSetCoverageAudit.allDecisionActionSetsComplete
        } : {}) })));
      if (actionSetCoverageAudit) actionSetCoverageAudits.push(actionSetCoverageAudit);
      pairs.push({ pair: pair.pair, results: pair.results, games: pair.games,
        ...(actionSetCoverageAudit ? { actionSetCoverageAudit } : {}) });
    } catch (error) {
      const actionSetCoverageAudit = requireCompleteActionSets === true
        ? summarizeWprActionSetCoverageAudit(decisionActionSetAudits, scenario?.scenarioId, observedPairId)
        : null;
      if (actionSetCoverageAudit) actionSetCoverageAudits.push(actionSetCoverageAudit);
      const details = error.details == null ? null : structuredClone(error.details);
      const mergedDetails = actionSetCoverageAudit
        ? { ...(details && typeof details === 'object' && !Array.isArray(details) ? details : { cause: details }),
            actionSetCoverageAudit }
        : details;
      blockedMatches.push({ scenarioId: String(scenario?.scenarioId ?? '(unknown)'),
        initialStateCluster: String(scenario?.initialStateCluster ?? scenario?.scenarioId ?? '(unknown)'),
        code: error.code || 'SELFPLAY_WPR_PAIR_BLOCKED', message: String(error.message || error),
        details: mergedDetails });
    }
  }
  return {
    metadata: {
      schema: 'veyra.engine_selfplay_paired_wpr_matches_r388.v1',
      pairCountPlanned: scenarios.length, pairCountComplete: pairs.length,
      pairCountBlocked: blockedMatches.length,
      candidatePolicy: { id: candidatePolicy.id, version: candidatePolicy.version, configSha256: candidatePolicy.configSha256 },
      opponentPolicy: { id: opponentPolicy.id, version: opponentPolicy.version, configSha256: opponentPolicy.configSha256 },
      seatSwap: 'same initial state and seed; both sides evaluated once; policy state restored before each seat',
      outcomeSource: 'complete engine-simulated terminal matches only',
      actionSetCoveragePolicy: requireCompleteActionSets === true
        ? 'every actor decision in both seat-swapped branches must declare complete legal-action coverage with hash-bound state/action/evidence audits'
        : 'not_enforced_by_this_call',
      actionSetCoverageAuditCount: actionSetCoverageAudits.length,
      actionSetCoverageCompleteCount: actionSetCoverageAudits.filter(row => row.allDecisionActionSetsComplete === true).length,
      rolloutFeatureProviderIdentity: rolloutFeatureProviderIdentity || null,
      rolloutFeatureProviderIdentitySha256: rolloutFeatureProviderIdentity ? Learning.digest(rolloutFeatureProviderIdentity) : null
    },
    pairs, rollouts, blockedMatches, actionSetCoverageAudits
  };
}


function validateStrategicMovePolicies({ policies, mode }) {
  if (!Array.isArray(policies) || policies.length < 2) fail('strategic Move Elo requires at least two explicitly configured competing policies');
  const frozen = policies.map((policy, index) => descriptor(policy, `strategicMovePolicies[${index}]`));
  if (new Set(frozen.map(SelfPlay.policyKey)).size !== frozen.length) fail('strategic Move Elo policies must have unique frozen identities');
  if (mode === '5v5') {
    for (const [index, policy] of frozen.entries()) {
      const info = typeof policy.describe === 'function' ? policy.describe() : null;
      if (info?.schema !== 'veyra.engine_plus_game_managed_side_policy_r377_v1' || info.rosterSize !== 5) {
        fail(`strategicMovePolicies[${index}] must be a five-player hybrid Engine/game-managed side policy`,
          'STRATEGIC_MOVE_ELO_5V5_POLICY_ROLE_INVALID', { policyId: policy.id, describe: info });
      }
    }
  }
  return frozen;
}

function resolveWprCalibrationMethod(mode, requested = null) {
  if (!['1v1', '5v5'].includes(mode)) fail('WPR calibration mode must be 1v1 or 5v5');
  const resolved = requested || (mode === '5v5' ? 'isotonic' : 'platt');
  if (!['platt', 'isotonic'].includes(resolved)) fail('WPR calibration method must be platt or isotonic');
  return resolved;
}

function validateWprCalibrationArtifact(calibration) {
  const { calibrationSha256, ...calibrationBody } = calibration || {};
  const trainingClustersValid = Array.isArray(calibration?.trainingClusters)
    && calibration.trainingClusters.length >= 2
    && calibration.trainingClusters.every(value => typeof value === 'string' && value.trim())
    && new Set(calibration.trainingClusters).size === calibration.trainingClusters.length;
  const trainingHashesValid = Array.isArray(calibration?.trainingInitialStateHashes)
    && calibration.trainingInitialStateHashes.length > 0
    && calibration.trainingInitialStateHashes.every(value => /^[a-f0-9]{64}$/i.test(value))
    && new Set(calibration.trainingInitialStateHashes.map(value => value.toLowerCase())).size
      === calibration.trainingInitialStateHashes.length;
  const trainingRootIdentities = calibration?.trainingRootIdentities;
  const rootIdentitiesValid = Array.isArray(trainingRootIdentities)
    && trainingRootIdentities.length === calibration?.trainingInitialStateHashes?.length
    && trainingRootIdentities.every(row => typeof row?.cluster === 'string' && row.cluster.trim()
      && /^[a-f0-9]{64}$/i.test(row.initialStateSha256 || ''))
    && new Set(trainingRootIdentities.map(row => row.initialStateSha256.toLowerCase())).size
      === trainingRootIdentities.length
    && JSON.stringify([...new Set(trainingRootIdentities.map(row => row.cluster))].sort())
      === JSON.stringify(calibration?.trainingClusters?.slice().sort())
    && JSON.stringify(trainingRootIdentities.map(row => row.initialStateSha256.toLowerCase()).sort())
      === JSON.stringify(calibration?.trainingInitialStateHashes?.map(value => value.toLowerCase()).sort());
  let providerIdentityValid = false;
  try {
    Learning.validateRolloutFeatureProviderIdentity(
      calibration?.rolloutFeatureProviderIdentity, calibration?.rolloutFeatureProviderIdentitySha256, 'WPR calibration'
    );
    providerIdentityValid = true;
  } catch (_) { providerIdentityValid = false; }
  const modelBindingValid = validateWprCalibrationModelBindingArtifact(calibration);
  const calibrationKindValid = calibration?.version === 2 && providerIdentityValid && trainingClustersValid && modelBindingValid && (
    (calibration.kind === 'cluster_cross_fitted_platt'
      && Number.isFinite(calibration.coefficients?.intercept)
      && Number.isFinite(calibration.coefficients?.slope)
      && calibration.coefficients.slope >= 0)
    || (calibration.kind === 'cluster_cross_fitted_identity_fallback'
      && calibration.fallbackReason === 'negative_platt_slope_would_reverse_raw_model_ranking')
    || (calibration.kind === 'cluster_cross_fitted_isotonic'
      && Array.isArray(calibration.knots) && calibration.knots.length >= 2
      && calibration.knots.every((row, index) => Number.isFinite(row.x) && Number.isFinite(row.p)
        && row.p > 0 && row.p < 1
        && (index === 0 || (calibration.knots[index - 1].x < row.x
          && calibration.knots[index - 1].p <= row.p))))
  );
  if (!trainingHashesValid || !rootIdentitiesValid || !calibrationKindValid
      || Learning.digest(calibrationBody) !== calibrationSha256) {
    fail('WPR calibration artifact digest or schema is invalid', 'SELFPLAY_WPR_CALIBRATION_INVALID');
  }
  return true;
}

function runEngineLearningPipeline({
  trainingScenarios,
  evaluationScenarios,
  legalActionsProvider,
  legalActionProviderId,
  legalActionProviderConfigSha256,
  continuationPolicy,
  gameManagedPolicy,
  teammateGameManagedPolicy = null,
  baselinePolicy = null,
  opponentPolicies = [],
  decisionBaselinePolicies = [],
  actionFeatureProvider,
  actionFeatureNames = null,
  actionFeatureProviderId = null,
  actionFeatureProviderConfigSha256 = null,
  wprFeatureProvider = defaultPublicWprFeatures,
  wprFeatureNames = null,
  wprFeatureProviderId = null,
  wprFeatureProviderVersion = null,
  wprFeatureProviderConfigSha256 = null,
  actionValueLambda = 1,
  candidateSetMode = 'complete_catalog_only',
  actionOracleOptions = {},
  scheduledCounterfactualRunner = null,
  tournamentOptions = {},
  wprTrainingOptions = {},
  wprCalibrationMethod = null,
  candidatePolicyId = null,
  candidatePolicyVersion = '0.1.0'
} = {}) {
  if (typeof legalActionsProvider !== 'function') fail('legalActionsProvider is required');
  text(legalActionProviderId, 'legalActionProviderId');
  const legalActionProviderConfigHash = digest(legalActionProviderConfigSha256, 'legalActionProviderConfigSha256');
  if (typeof actionFeatureProvider !== 'function') fail('actionFeatureProvider is required');
  if (typeof wprFeatureProvider !== 'function') fail('wprFeatureProvider must be a function');
  const actionFeatureBinding = actionFeatureProviderId && actionFeatureProviderConfigSha256
    ? callbackBinding(actionFeatureProvider, actionFeatureProviderId, actionFeatureProviderConfigSha256, 'actionFeatureProvider') : null;
  const resolvedWprProviderId = wprFeatureProviderId || (wprFeatureProvider === defaultPublicWprFeatures ? DEFAULT_PUBLIC_WPR_PROVIDER_ID : null);
  const resolvedWprProviderConfig = wprFeatureProviderConfigSha256
    || (wprFeatureProvider === defaultPublicWprFeatures ? DEFAULT_PUBLIC_WPR_PROVIDER_CONFIG_SHA256 : null);
  const resolvedWprProviderVersion = wprFeatureProviderVersion
    || (wprFeatureProvider === defaultPublicWprFeatures ? 'r458-v1' : null);
  if (!resolvedWprProviderId || !resolvedWprProviderConfig || !resolvedWprProviderVersion) {
    fail('WPR feature provider requires immutable id, version, config digest and source binding',
      'SELFPLAY_FEATURE_PROVIDER_IDENTITY_REQUIRED');
  }
  const wprProviderBinding = resolveWprRolloutFeatureProviderBinding({
    provider: wprFeatureProvider,
    providerId: resolvedWprProviderId,
    providerVersion: resolvedWprProviderVersion,
    providerConfigSha256: resolvedWprProviderConfig
  });
  if (wprFeatureNames != null && (!Array.isArray(wprFeatureNames)
      || !wprFeatureNames.length || new Set(wprFeatureNames).size !== wprFeatureNames.length
      || wprFeatureNames.some(name => typeof name !== 'string' || !name.trim()))) {
    fail('wprFeatureNames must be a unique nonempty string array', 'SELFPLAY_FEATURE_SCHEMA_MISMATCH');
  }
  if (wprProviderBinding.sourceAttested && wprFeatureNames != null
      && JSON.stringify(wprProviderBinding.featureNames.slice().sort())
        !== JSON.stringify(wprFeatureNames.slice().sort())) {
    fail('wprFeatureNames differs from the registered provider feature schema', 'SELFPLAY_FEATURE_SCHEMA_MISMATCH');
  }
  const wprFeatureBinding = wprProviderBinding.binding;
  const rolloutFeatureProviderIdentity = wprProviderBinding.identity;
  const rolloutFeatureProviderIdentitySha256 = wprProviderBinding.identitySha256;
  const legalActionBinding = callbackBinding(legalActionsProvider, legalActionProviderId, legalActionProviderConfigHash, 'legalActionsProvider');
  if (!Number.isFinite(actionValueLambda) || actionValueLambda < 0) fail('actionValueLambda must be a nonnegative finite number');
  if (!['complete_catalog_only', 'known_subset_diagnostic'].includes(candidateSetMode)) fail('candidateSetMode must be complete_catalog_only or known_subset_diagnostic');

  const continuation = descriptor(continuationPolicy, 'continuationPolicy');
  const gameManaged = descriptor(gameManagedPolicy, 'gameManagedPolicy');
  const baseline = descriptor(baselinePolicy || continuationPolicy, 'baselinePolicy');
  const decisionBaselineDescriptors = SelfPlay.validateDecisionBaselinePolicies(decisionBaselinePolicies);
  if (!Array.isArray(opponentPolicies)) fail('opponentPolicies must be an array of frozen policy descriptors');
  const additionalOpponents = opponentPolicies.map((policy, index) => descriptor(policy, `opponentPolicies[${index}]`));
  const leaguePolicies = [baseline, ...additionalOpponents];
  const leagueKeys = leaguePolicies.map(policy => SelfPlay.policyKey(policy));
  if (new Set(leagueKeys).size !== leagueKeys.length) fail('baseline and opponentPolicies must have unique frozen identities', 'SELFPLAY_POLICY_LEAGUE_DUPLICATE');
  // The baseline may be the same frozen policy used for counterfactual continuation;
  // only the newly trained contestant must have a distinct identity.

  const trainMeta = validateScenarioSet(trainingScenarios, 'trainingScenarios', 5);
  const evaluationMeta = validateScenarioSet(evaluationScenarios, 'evaluationScenarios', 2);
  assertDisjointSplits(trainMeta, evaluationMeta);
  if (trainMeta.modes[0] !== evaluationMeta.modes[0]) fail('training and evaluation mode must match');
  const resolvedWprCalibrationMethod = resolveWprCalibrationMethod(trainMeta.modes[0], wprCalibrationMethod);

  const trainingOracle = runActionOracle({
    scenarios: trainingScenarios, legalActionsProvider, legalActionProviderId, legalActionProviderConfigHash,
    continuationPolicy: continuation, gameManagedPolicy: gameManaged, actionFeatureProvider, options: actionOracleOptions,
    scheduledCounterfactualRunner
  });
  const inferredActionFeatureNames = validateFeatureSchema(trainingOracle.rows, actionFeatureNames, 'training action oracle');
  const actionContinuationPolicy = Object.freeze({
    id: text(trainingOracle.rows[0].continuationPolicyId, 'generated action continuation id'),
    version: text(trainingOracle.rows[0].continuationPolicyVersion, 'generated action continuation version'),
    configSha256: digest(trainingOracle.rows[0].continuationPolicyConfigSha256, 'generated action continuation config'),
    // The model is trained against the engine's exact forced-root continuation
    // contract. This callable is retained solely for the runtime descriptor;
    // its identity/config are verified against the immutable training rows.
    selectAction: continuation.selectAction
  });
  if (trainingOracle.rows.some(row => row.continuationPolicyId !== actionContinuationPolicy.id
      || row.continuationPolicyVersion !== actionContinuationPolicy.version
      || row.continuationPolicyConfigSha256 !== actionContinuationPolicy.configSha256)) {
    fail('training rows mix exact action-continuation configurations', 'SELFPLAY_CONTINUATION_CONFIG_MISMATCH');
  }
  const actionValueModel = Learning.trainActionValueModel({
    rows: trainingOracle.rows,
    featureNames: inferredActionFeatureNames,
    lambda: actionValueLambda,
    policyVersion: actionContinuationPolicy.version,
    continuationPolicyId: actionContinuationPolicy.id,
    continuationPolicyConfigSha256: actionContinuationPolicy.configSha256,
    candidateSetMode
  });

  const evaluationOracle = runActionOracle({
    scenarios: evaluationScenarios, legalActionsProvider, legalActionProviderId, legalActionProviderConfigHash,
    continuationPolicy: continuation, gameManagedPolicy: gameManaged, actionFeatureProvider, options: actionOracleOptions,
    scheduledCounterfactualRunner, decisionBaselinePolicies: decisionBaselineDescriptors
  });
  validateFeatureSchema(evaluationOracle.rows, inferredActionFeatureNames, 'evaluation action oracle');
  if (evaluationOracle.rows.some(row => row.continuationPolicyId !== actionContinuationPolicy.id
      || row.continuationPolicyVersion !== actionContinuationPolicy.version
      || row.continuationPolicyConfigSha256 !== actionContinuationPolicy.configSha256)) {
    fail('evaluation rows do not share the exact training action-continuation configuration', 'SELFPLAY_CONTINUATION_CONFIG_MISMATCH');
  }
  const actionEvaluation = Learning.evaluateActionPolicy({
    model: actionValueModel, rows: evaluationOracle.rows, featureNames: inferredActionFeatureNames
  });
  const decisionBaselineEvaluation = evaluateDecisionBaselines(evaluationOracle.rows, decisionBaselineDescriptors);

  const selector = SelfPlay.createActionValueSelector({ model: actionValueModel, featureProvider: actionFeatureProvider });
  const generatedPolicyId = candidatePolicyId || `r369-action-value-${actionValueModel.modelSha256.slice(0, 12)}`;
  const learnedConfigSha256 = Learning.digest({
    schema: 'veyra.r369.learned_policy_config.v1',
    continuationPolicy: { id: actionContinuationPolicy.id, version: actionContinuationPolicy.version, configSha256: actionContinuationPolicy.configSha256 },
    actionValueModelSha256: actionValueModel.modelSha256,
    featureNames: inferredActionFeatureNames
  });
  const trainedPolicy = Object.freeze({
    id: text(generatedPolicyId, 'candidatePolicyId'),
    version: text(candidatePolicyVersion, 'candidatePolicyVersion'),
    configSha256: learnedConfigSha256,
    selectAction: selector.selectAction
  });
  if (SelfPlay.policyKey(trainedPolicy) === SelfPlay.policyKey(baseline)) {
    fail('learned policy identity must differ from the baseline policy identity');
  }

  const trainedPolicyKey = SelfPlay.policyKey(trainedPolicy);
  if (leagueKeys.includes(trainedPolicyKey)) fail('learned policy identity must be unique within the opponent league', 'SELFPLAY_POLICY_LEAGUE_DUPLICATE');
  const tournamentPolicies = Object.freeze([...leaguePolicies, trainedPolicy]);
  let trainingTournament = null;
  let evaluationTournament = null;
  let trainingRollouts = [];
  let evaluationRollouts = [];
  if (wprFeatureNames != null && (!Array.isArray(wprFeatureNames)
      || !wprFeatureNames.length || new Set(wprFeatureNames).size !== wprFeatureNames.length
      || wprFeatureNames.some(name => typeof name !== 'string' || !name.trim()))) {
    fail('wprFeatureNames must be a unique nonempty string array', 'SELFPLAY_FEATURE_SCHEMA_MISMATCH');
  }
  let inferredWprFeatureNames = wprFeatureNames == null
    ? (wprProviderBinding.featureNames ? wprProviderBinding.featureNames.slice() : null)
    : wprFeatureNames.slice();
  let wprModel = null;
  let wprCalibration = null;
  let wprEvaluation = null;
  let wprStatus = { status: 'blocked', code: 'SELFPLAY_WPR_NOT_RUN', message: 'WPR matches did not run' };
  let simulatorPolicyElo = null;
  let simulatorPolicyEloStatus = { status: 'not_run', code: 'SIMULATOR_POLICY_ELO_NOT_RUN' };
  let strategicMoveEloStatus = { status: 'blocked', code: 'STRATEGIC_MOVE_ELO_VERIFIED_SOURCE_CONTESTS_REQUIRED',
    boardApiAvailable: typeof MoveElo.StrategicMoveEloBoard === 'function', sourceContestCount: 0,
    message: 'The synthetic round-robin below is simulator-policy diagnostics. Strategic Move Elo requires verified-source, complete paired seat-swapped contests and must be recorded through StrategicMoveEloBoard.' };
  let wprCandidatePolicy = trainedPolicy;
  try {
    if (trainMeta.modes[0] === '5v5') {
      const continuationDescription = typeof continuation.describe === 'function' ? continuation.describe() : null;
      if (continuationDescription?.schema !== 'veyra.engine_plus_game_managed_side_policy_r377_v1'
          || continuationDescription.rosterSize !== 5
          || typeof continuationDescription.engineActorRef !== 'string') {
        fail('5v5 WPR requires the exact one-Engine-actor/four-game-managed continuation composition',
          'SELFPLAY_WPR_HYBRID_CONTINUATION_REQUIRED', { continuationDescription });
      }
      if (!teammateGameManagedPolicy) {
        fail('5v5 WPR requires a separate per-actor game-managed teammate policy; the opponent policy cannot be shared across both sides',
          'SELFPLAY_WPR_TEAMMATE_POLICY_REQUIRED');
      }
      const teammate = descriptor(teammateGameManagedPolicy, 'teammateGameManagedPolicy');
      if (SelfPlay.policyKey(teammate) === SelfPlay.policyKey(gameManaged)) {
        fail('teammate and opposing game-managed policies must have distinct identities and independent rotation state',
          'SELFPLAY_WPR_GAME_MANAGED_ROLE_COLLISION');
      }
      wprCandidatePolicy = HybridPolicy.createEnginePlusGameManagedSidePolicy({
        id: `${trainedPolicy.id}-hybrid-side`, version: trainedPolicy.version,
        engineActorRef: continuationDescription.engineActorRef, rosterSize: 5,
        enginePolicy: trainedPolicy, gameManagedPolicy: teammate
      });
    }

    const trainingRolloutProvider = createWprRolloutFeatureProviderCallback(wprProviderBinding);
    trainingTournament = runPairedWprMatches({
      scenarios: trainingScenarios, candidatePolicy: wprCandidatePolicy, opponentPolicy: gameManaged,
      legalActionsProvider, legalActionProviderId, legalActionProviderConfigHash,
      rolloutFeatureProvider: trainingRolloutProvider,
      rolloutFeatureProviderIdentity,
      maxPlies: tournamentOptions.maxPlies ?? actionOracleOptions.maxPlies ?? 120,
      maxPairs: tournamentOptions.maxPairs ?? 20000,
      chaosEruptionInputsProvider: tournamentOptions.chaosEruptionInputsProvider || null,
      chaosRecoveryHealMultiplierProvider: tournamentOptions.chaosRecoveryHealMultiplierProvider || null,
      chaosOwnerStartProviderId: tournamentOptions.chaosOwnerStartProviderId || null,
      chaosOwnerStartProviderConfigHash: tournamentOptions.chaosOwnerStartProviderConfigHash || null
    });
    completeTournament(trainingTournament, 'training WPR matchup');
    trainingRollouts = trainingTournament.rollouts;
    if (!trainingRollouts.length) fail('training WPR matchup produced no candidate-side rollouts');
    inferredWprFeatureNames ||= Object.keys(trainingRollouts[0].features).sort();
    for (const rollout of trainingRollouts) {
      const keys = Object.keys(rollout.features).sort();
      if (JSON.stringify(keys) !== JSON.stringify(inferredWprFeatureNames.slice().sort())) {
        fail('training WPR rollout feature schema is inconsistent', 'SELFPLAY_FEATURE_SCHEMA_MISMATCH', { expected: inferredWprFeatureNames, actual: keys });
      }
    }
    const outcomes = Object.fromEntries(['ally', 'enemy', 'draw'].map(outcome => [outcome,
      trainingRollouts.filter(row => row.outcome === outcome).length]));
    try {
      wprModel = Learning.trainWpr({ ...wprTrainingOptions, rollouts: trainingRollouts,
        featureNames: inferredWprFeatureNames, policyVersion: wprCandidatePolicy.version,
        policyId: wprCandidatePolicy.id, policyConfigSha256: wprCandidatePolicy.configSha256 });
      wprCalibration = fitCrossFittedWprCalibration({
        model: wprModel, rollouts: trainingRollouts, featureNames: inferredWprFeatureNames,
        policy: { id: wprCandidatePolicy.id, version: wprCandidatePolicy.version, configSha256: wprCandidatePolicy.configSha256 },
        trainingOptions: wprTrainingOptions, method: resolvedWprCalibrationMethod
      });
      const evaluationRolloutProvider = createWprRolloutFeatureProviderCallback(wprProviderBinding, inferredWprFeatureNames);
      evaluationTournament = runPairedWprMatches({
        scenarios: evaluationScenarios, candidatePolicy: wprCandidatePolicy, opponentPolicy: gameManaged,
        legalActionsProvider, legalActionProviderId, legalActionProviderConfigHash,
        rolloutFeatureProvider: evaluationRolloutProvider,
        rolloutFeatureProviderIdentity,
        maxPlies: tournamentOptions.maxPlies ?? actionOracleOptions.maxPlies ?? 120,
        maxPairs: tournamentOptions.maxPairs ?? 20000,
        chaosEruptionInputsProvider: tournamentOptions.chaosEruptionInputsProvider || null,
        chaosRecoveryHealMultiplierProvider: tournamentOptions.chaosRecoveryHealMultiplierProvider || null,
        chaosOwnerStartProviderId: tournamentOptions.chaosOwnerStartProviderId || null,
        chaosOwnerStartProviderConfigHash: tournamentOptions.chaosOwnerStartProviderConfigHash || null
      });
      completeTournament(evaluationTournament, 'evaluation WPR matchup');
      evaluationRollouts = evaluationTournament.rollouts;
      if (!evaluationRollouts.length) fail('evaluation WPR matchup produced no candidate-side rollouts');
      wprEvaluation = evaluateCalibratedWpr({ model: wprModel, calibration: wprCalibration, rollouts: evaluationRollouts });
      wprStatus = {
        status: 'heldout_evaluated', trainingRolloutCount: trainingRollouts.length,
        rolloutFeatureProviderIdentity, rolloutFeatureProviderIdentitySha256,
        trainingOutcomeCounts: outcomes, evaluationRolloutCount: evaluationRollouts.length,
        evaluationClusterCount: wprEvaluation.initialStateClusterCount,
        evaluationOutcomeEligibleClusterCount: wprEvaluation.outcomeEligibleInitialStateClusterCount,
        opponentPolicy: { id: gameManaged.id, version: gameManaged.version, configSha256: gameManaged.configSha256 },
        matchupMode: trainMeta.modes[0] === '5v5' ? '5v5_hybrid_vs_game_managed' : '1v1_engine_vs_configured_policy',
        calibrationMethod: wprCalibration.kind === 'cluster_cross_fitted_identity_fallback'
          ? 'raw_identity_fallback_from_platt' : resolvedWprCalibrationMethod,
        calibration: wprEvaluation,
        calibrationQualityPassed: null,
        calibrationAssessment: buildPlan07WprCalibrationAssessment(wprEvaluation)
      };
    } catch (error) {
      wprStatus = { status: 'blocked', code: error.code || 'SELFPLAY_WPR_BLOCKED', message: String(error.message || error),
        details: error.details == null ? null : structuredClone(error.details),
        trainingRolloutCount: trainingRollouts.length, trainingOutcomeCounts: outcomes,
        trainingClusterCount: new Set(trainingRollouts.map(row => row.initialStateCluster)).size };
      wprModel = null;
      wprCalibration = null;
    }
  } catch (error) {
    wprStatus = { status: 'blocked', code: error.code || 'SELFPLAY_WPR_TOURNAMENT_BLOCKED',
      message: String(error.message || error), details: error.details == null ? null : structuredClone(error.details) };
    wprModel = null;
    wprCalibration = null;
  }

  // Strategic Move Elo is a distinct all-pairs policy competition. It does not
  // supply WPR labels: WPR above is trained only against the separately named
  // game-managed opponent matchup.
  try {
    const strategicPolicies = validateStrategicMovePolicies({ policies: [...leaguePolicies, wprCandidatePolicy], mode: trainMeta.modes[0] });
    const eloTournament = SelfPlay.runRoundRobinSelfPlayTournament({
      scenarios: evaluationScenarios, policies: strategicPolicies,
      legalActionsProvider, legalActionProviderId, legalActionProviderConfigHash,
      maxPlies: tournamentOptions.maxPlies ?? actionOracleOptions.maxPlies ?? 120,
      maxPairs: tournamentOptions.maxPairs ?? 20000,
      chaosEruptionInputsProvider: tournamentOptions.chaosEruptionInputsProvider || null,
      chaosRecoveryHealMultiplierProvider: tournamentOptions.chaosRecoveryHealMultiplierProvider || null,
      chaosOwnerStartProviderId: tournamentOptions.chaosOwnerStartProviderId || null,
      chaosOwnerStartProviderConfigHash: tournamentOptions.chaosOwnerStartProviderConfigHash || null
    });
    completeTournament(eloTournament, 'Strategic Move Elo evaluation');
    simulatorPolicyElo = eloTournament.elo;
    simulatorPolicyEloStatus = { status: 'simulator_diagnostic_only', pairCount: eloTournament.pairs.length,
      policies: strategicPolicies.map(policy => ({ id: policy.id, version: policy.version, configSha256: policy.configSha256 })),
      qualification: eloTournament.metadata.qualification, sourceBacked: false,
      note: 'Useful for simulator policy diagnostics; not Strategic Move Elo publication or real-match qualification.' };
  } catch (error) {
    simulatorPolicyEloStatus = { status: 'blocked', code: error.code || 'SIMULATOR_POLICY_ELO_BLOCKED',
      message: String(error.message || error), details: error.details == null ? null : structuredClone(error.details) };
  }

  const wprPolicyKey = SelfPlay.policyKey(wprCandidatePolicy);
  const artifacts = Object.freeze({
    schema: 'veyra.engine_selfplay_models_research274.v1',
    generatedBy: 'engine_learning_pipeline_r369',
    provenance: Object.freeze({ kind: 'engine_self_play', syntheticOnly: true, humanActionLabels: false, historicalWinnerLabel: false }),
    actionValue: Object.freeze({ model: actionValueModel }),
    wprByPolicy: Object.freeze(wprModel ? { [wprPolicyKey]: Object.freeze({ model: wprModel }) } : {}),
    wprCalibrationByPolicy: Object.freeze(wprCalibration ? { [wprPolicyKey]: wprCalibration } : {}),
    wprMatchup: Object.freeze({ candidatePolicy: { id: wprCandidatePolicy.id, version: wprCandidatePolicy.version, configSha256: wprCandidatePolicy.configSha256 }, opponentPolicy: { id: gameManaged.id, version: gameManaged.version, configSha256: gameManaged.configSha256 }, mode: trainMeta.modes[0] }),
    qualification: Object.freeze({
      sourceBacked: false,
      serverLegalActionParityAuthenticated: false,
      fullRulesetCoverageAuthenticated: false,
      simulatorWprTraining: Boolean(wprModel),
      simulatorWprHeldoutCalibration: Boolean(wprEvaluation),
      simulatorWprCalibrationQualified: false,
      simulatorWprCalibrationAssessment: wprEvaluation
        ? 'descriptive_only_pilot_thresholds_not_frozen' : 'not_evaluated',
      realMatchCalibration: false,
      strategicMoveEloQualified: false,
      productionSubmissionQualified: false
    }),
    promotion: Object.freeze({ qualified: false, status: 'research_candidate_only', reasons: Object.freeze([
      'synthetic_only_training_roots',
      'server_legal_action_parity_not_authenticated',
      'full_ruleset_coverage_not_authenticated',
      ...(wprEvaluation ? ['simulator_wpr_pilot_thresholds_not_frozen']
        : ['simulator_wpr_heldout_evaluation_not_completed']),
      'real_match_wpr_calibration_not_completed',
      'source_backed_strategic_move_elo_not_completed',
      'production_submission_gates_not_completed'
    ]) })
  });

  return Object.freeze({
    schema: 'veyra.engine_learning_pipeline_r369.v1',
    mode: trainMeta.modes[0],
    provenance: Object.freeze({ kind: 'engine_self_play', sourceMode: 'synthetic_research', humanActionLabels: false, historicalWinnerLabel: false }),
    training: Object.freeze({
      scenarioCount: trainMeta.scenarioCount, initialStateRootCount: trainMeta.rootCount,
      initialStateClusterCount: trainMeta.clusterIds.length, oracleRows: trainingOracle.rows.length,
      featureNames: Object.freeze(inferredActionFeatureNames.slice()),
      candidateSetMode,
      actionDomain: Object.freeze({ totalRows: trainingOracle.rows.length,
        completeRows: trainingOracle.rows.filter(row => row.candidateSetComplete === true).length,
        incompleteRows: trainingOracle.rows.filter(row => row.candidateSetComplete !== true).length,
        scopes: Object.freeze(Object.fromEntries([...trainingOracle.rows.reduce((map,row) => map.set(row.candidateSetScope,(map.get(row.candidateSetScope)||0)+1),new Map()).entries()].sort((a,b)=>a[0].localeCompare(b[0])))) }),
      actionValueModel, tournamentPairCount: trainingTournament?.pairs?.length ?? 0,
      wprRolloutCount: trainingRollouts.length,
      wprClusterCount: new Set(trainingRollouts.map(row => row.initialStateCluster)).size
    }),
    evaluation: Object.freeze({
      scenarioCount: evaluationMeta.scenarioCount, initialStateRootCount: evaluationMeta.rootCount,
      initialStateClusterCount: evaluationMeta.clusterIds.length, oracleRows: evaluationOracle.rows.length,
      actionDomain: Object.freeze({ totalRows: evaluationOracle.rows.length,
        completeRows: evaluationOracle.rows.filter(row => row.candidateSetComplete === true).length,
        incompleteRows: evaluationOracle.rows.filter(row => row.candidateSetComplete !== true).length }),
      actionValue: actionEvaluation,
      decisionBaselines: decisionBaselineEvaluation,
      wprRolloutCount: evaluationRollouts.length,
      wpr: wprEvaluation,
      tournamentPairCount: evaluationTournament?.pairs?.length ?? 0,
      wprMatchupPairCount: evaluationTournament?.metadata?.pairCountComplete ?? 0,
      simulatorPolicyElo,
      simulatorPolicyEloPairCount: simulatorPolicyElo?.history?.length ?? 0,
      strategicMoveEloPairCount: 0
    }),
    policies: Object.freeze({
      league: Object.freeze(tournamentPolicies.map(policy => Object.freeze({ id: policy.id, version: policy.version, configSha256: policy.configSha256 }))),
      continuation: Object.freeze({ id: continuation.id, version: continuation.version, configSha256: continuation.configSha256 }),
      actionValueContinuation: Object.freeze({ id: actionContinuationPolicy.id, version: actionContinuationPolicy.version, configSha256: actionContinuationPolicy.configSha256 }),
      baseline: Object.freeze({ id: baseline.id, version: baseline.version, configSha256: baseline.configSha256 }),
      decisionBaselines: Object.freeze(decisionBaselineDescriptors.map(policy => Object.freeze({
        id: policy.id, version: policy.version, configSha256: policy.configSha256
      }))),
      trained: Object.freeze({ id: trainedPolicy.id, version: trainedPolicy.version, configSha256: trainedPolicy.configSha256 }),
      wprCandidate: Object.freeze({ id: wprCandidatePolicy.id, version: wprCandidatePolicy.version, configSha256: wprCandidatePolicy.configSha256 })
    }),
    artifacts,
    wprStatus: Object.freeze(wprStatus),
    simulatorPolicyEloStatus: Object.freeze(simulatorPolicyEloStatus),
    strategicMoveEloStatus: Object.freeze(strategicMoveEloStatus),
    qualification: artifacts.qualification,
    providerBindings: Object.freeze({
      legalActions: legalActionBinding, actionFeatures: actionFeatureBinding, wprFeatures: wprFeatureBinding,
      wprFeatureProviderIdentity, wprFeatureProviderIdentitySha256
    }),
    releaseGates: Object.freeze({
      engineGeneratedSyntheticActionValueTraining: true,
      engineGeneratedSyntheticWprTraining: Boolean(wprModel),
      simulatorWprCalibrationMetrics: Boolean(wprEvaluation),
      simulatorWprCalibrationQualified: false,
      simulatorWprCalibrationAssessment: wprEvaluation
        ? 'descriptive_only_pilot_thresholds_not_frozen' : 'not_evaluated',
      sourceBackedTraining: false,
      sourceBackedStrategicMoveElo: false,
      realMatchWprCalibration: false,
      realMatchDecisionBenchmark: false,
      productionSubmission: false
    }),
    _runtime: Object.freeze({ trainedPolicy, wprPolicy: wprCandidatePolicy, continuationPolicy: actionContinuationPolicy,
      actionFeatureProvider, wprFeatureProvider, rolloutFeatureProviderIdentity, rolloutFeatureProviderIdentitySha256 })
  });
}

function createResearchCandidateRuntime(result, { includeWpr = result?.wprStatus?.status === 'heldout_evaluated' } = {}) {
  if (!result || result.schema !== 'veyra.engine_learning_pipeline_r369.v1' || !result.artifacts) {
    fail('a completed R369 learning-pipeline result is required');
  }
  const runtime = result._runtime;
  if (!runtime || typeof runtime.actionFeatureProvider !== 'function' || typeof runtime.wprFeatureProvider !== 'function') {
    fail('candidate runtime callbacks were not retained in this result');
  }

  let model = null;
  let calibration = null;
  let wprPolicy = null;
  let calibrationSha256 = null;
  if (includeWpr) {
    wprPolicy = runtime.wprPolicy || runtime.trainedPolicy;
    const key = SelfPlay.policyKey(wprPolicy);
    model = result.artifacts.wprByPolicy?.[key]?.model;
    calibration = result.artifacts.wprCalibrationByPolicy?.[key];
    if (!model || !calibration) fail('a cross-fitted, held-out-evaluated WPR model and calibrator are required', 'SELFPLAY_WPR_NOT_QUALIFIED');
    Learning.validateWprModel(model);
    validateWprCalibrationArtifact(calibration);
    validateWprCalibrationModelBinding({ model, calibration });
    const calibrationProviderIdentity = Learning.validateRolloutFeatureProviderIdentity(
      calibration.rolloutFeatureProviderIdentity, calibration.rolloutFeatureProviderIdentitySha256, 'WPR runtime calibration'
    );
    if (calibrationProviderIdentity.identitySha256 !== model.rolloutFeatureProviderIdentitySha256
        || Learning.digest(calibrationProviderIdentity.identity) !== Learning.digest(model.rolloutFeatureProviderIdentity)) {
      fail('candidate runtime calibration provider does not match the trained model identity',
        'SELFPLAY_FEATURE_PROVIDER_IDENTITY_MISMATCH');
    }
    const runtimeProviderBinding = resolveWprRolloutFeatureProviderBinding({
      provider: runtime.wprFeatureProvider,
      providerId: model.rolloutFeatureProviderIdentity.id,
      providerVersion: model.rolloutFeatureProviderIdentity.version,
      providerConfigSha256: model.rolloutFeatureProviderIdentity.configSha256
    });
    const runtimeProviderSourceSha256 = runtimeProviderBinding.identity.sourceSha256;
    if (!runtime.rolloutFeatureProviderIdentity
        || runtime.rolloutFeatureProviderIdentitySha256 !== model.rolloutFeatureProviderIdentitySha256
        || Learning.digest(runtime.rolloutFeatureProviderIdentity) !== Learning.digest(model.rolloutFeatureProviderIdentity)
        || runtimeProviderSourceSha256 !== model.rolloutFeatureProviderIdentity.sourceSha256) {
      fail('candidate runtime WPR provider does not match the model-bound feature provider identity',
        'SELFPLAY_FEATURE_PROVIDER_IDENTITY_MISMATCH');
    }
    calibrationSha256 = calibration.calibrationSha256;
  }

  // Validate the complete WPR model/calibrator pair before constructing any
  // candidate runtime, so a stale calibrator cannot partially activate WPR.
  const baseRuntime = SelfPlay.createTrainedPolicyRuntime({
    artifacts: result.artifacts,
    policy: runtime.trainedPolicy,
    actionValueContinuationPolicy: runtime.continuationPolicy,
    actionFeatureProvider: runtime.actionFeatureProvider,
    wprFeatureProvider: runtime.wprFeatureProvider,
    allowResearchCandidate: true,
    includeWpr: false
  });
  if (!includeWpr) return baseRuntime;

  const outcomeEvaluator = Object.freeze({
    type: 'observable_win_probability',
    id: `r369-calibrated-wpr-${runtime.trainedPolicy.id}-${runtime.trainedPolicy.version}`,
    version: runtime.trainedPolicy.version,
    evaluate(observation, context = {}) {
      const features = checkedRolloutFeatures(runtime.wprFeatureProvider, observation, context, model.featureNames);
      const rawProbability = Learning.predictWpr(model, features);
      const probability = applyWprCalibration(rawProbability, calibration);
      return {
        probability, rawProbability, calibrationMethod: calibration.kind,
        modelKind: model.kind, policyVersion: model.policyVersion,
        modelSha256: model.modelSha256, calibrationSha256
      };
    }
  });
  return Object.freeze({
    ...baseRuntime,
    wprModel: model,
    wprCalibration: calibration,
    outcomeEvaluator,
    strategyOptions: Object.freeze({ ...baseRuntime.strategyOptions, outcomeEvaluator })
  });
}
function getReleaseGateStatus() {
  return Object.freeze({
    engineGeneratedTraining: Object.freeze({ enabled: true, sourceMode: 'synthetic_research_only' }),
    simulatorRelativeWpr: Object.freeze({ enabled: true, crossFittedCalibration: true, heldoutMetrics: true,
      calibrationAssessment: 'descriptive_only_until_plan07_pilot_thresholds_are_frozen',
      thresholdSource: 'pilot_evidence_required',
      realMatchCalibration: false }),
    strategicMoveElo: Object.freeze({ apiAvailable: typeof MoveElo.StrategicMoveEloBoard === 'function',
      sourceAdmissionRequired: true, admissionRegistryEntries: 0, callerSelfAttestedSourceRejected: true, currentlySourceQualified: false }),
    realMatchEvaluation: Object.freeze({ apiAvailable: typeof DecisionBenchmark.evaluateStrategicDecisionBenchmark === 'function',
      verifiedSourceAndCompleteTerminalOutcomesRequired: true, currentlyQualified: false, admissionRegistryEntries: 0, callerSelfAttestedSourceRejected: true }),
    productionSubmission: Object.freeze({ transportApiAvailable: true, enabled: false, hardTransportLock: true,
      reason: 'Canonical rule-derived action domain is trusted; production remains locked pending independently admitted source/controller evidence, accepted-action records, complete replay/reconciliation, and final model qualification',
      sourceAdmissionRegistryEntries: 0, canonicalActionDomainTrusted: true, serverExportedLegalActionSetRequired: false,
      acceptedActionEvidenceComplete: false, realMatchQualification: false,
      modelQualification: false, reconciliationQualification: false })
  });
}

// R371: pinned historical-capture admission. This verifies the canonical
// archive-extract manifest and the exact selected-match NDJSON bytes, then
// delegates event normalization/cursor checks to the existing R247 adapter.
// It deliberately does not elevate archive integrity into server authority.
const R371_CAPTURE_SOURCE_MANIFEST_SHA256 = '9ffccc4f90c5f070c2ac3c9d75a4325498d8c8d988492767badf2d133fc53e15';
const R371_CAPTURE_ARCHIVE_SHA256 = '0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053';
const R371_CAPTURE_COHORT_IDS = Object.freeze([
  '4964457', '4965916', '4966701', '4967224', '4967405',
  '4971664', '4971990', '4972745', '4974509', '4975367'
]);

function admitPinnedHistoricalCaptureMatch({ sourceManifestText, matchFileText, matchId } = {}) {
  if (typeof sourceManifestText !== 'string' || typeof matchFileText !== 'string') {
    fail('sourceManifestText and matchFileText must be exact UTF-8 source-file contents',
      'CAPTURE_SOURCE_INPUT_TEXT_REQUIRED');
  }
  const requestedId = text(String(matchId ?? ''), 'matchId');
  const observedManifestSha256 = Learning.digest(sourceManifestText);
  if (observedManifestSha256 !== R371_CAPTURE_SOURCE_MANIFEST_SHA256) {
    fail('capture source manifest does not match the pinned R334 manifest bytes',
      'CAPTURE_SOURCE_MANIFEST_DIGEST_MISMATCH', {
        expected: R371_CAPTURE_SOURCE_MANIFEST_SHA256, actual: observedManifestSha256
      });
  }
  let sourceManifest;
  try { sourceManifest = JSON.parse(sourceManifestText); }
  catch (error) {
    fail('pinned capture source manifest is not valid JSON', 'CAPTURE_SOURCE_MANIFEST_INVALID',
      { message: String(error?.message ?? error) });
  }
  if (sourceManifest?.schema !== 'veyra.r334.full_capture_cohort_source_manifest.v1'
      || sourceManifest.source_archive_filename !== 'ezyZip.zip'
      || sourceManifest.source_archive_sha256 !== R371_CAPTURE_ARCHIVE_SHA256
      || sourceManifest.source_archive_bytes !== 502170934
      || sourceManifest.scanned_all_20_parts !== true
      || !Array.isArray(sourceManifest.scanned_ndjson_parts)
      || sourceManifest.scanned_ndjson_parts.length !== 20
      || JSON.stringify(sourceManifest.cohort_match_ids) !== JSON.stringify(R371_CAPTURE_COHORT_IDS)) {
    fail('pinned capture source manifest fields do not match the R334 source contract',
      'CAPTURE_SOURCE_MANIFEST_CONTRACT_MISMATCH');
  }
  if (!R371_CAPTURE_COHORT_IDS.includes(requestedId)) {
    fail('match is outside the exact R334 full-capture cohort', 'CAPTURE_SOURCE_MATCH_OUTSIDE_COHORT',
      { matchId: requestedId });
  }
  const matchRecord = sourceManifest.matches?.[requestedId];
  if (!matchRecord || !Array.isArray(matchRecord.metadata) || matchRecord.metadata.length !== 1) {
    fail('pinned manifest has no unique match record', 'CAPTURE_SOURCE_MATCH_MANIFEST_INVALID',
      { matchId: requestedId });
  }
  const expectedBytes = matchRecord.bytes;
  const observedBytes = new TextEncoder().encode(matchFileText).length;
  const observedMatchSha256 = Learning.digest(matchFileText);
  if (observedBytes !== expectedBytes || observedMatchSha256 !== matchRecord.sha256) {
    fail('selected match file does not match the exact bytes pinned by the capture manifest',
      'CAPTURE_SOURCE_MATCH_FILE_DIGEST_MISMATCH', {
        matchId: requestedId, expectedBytes, observedBytes,
        expectedSha256: matchRecord.sha256, observedSha256: observedMatchSha256
      });
  }
  const expectedMetadata = matchRecord.metadata[0];
  if (String(expectedMetadata.matchId) !== requestedId || expectedMetadata.logsComplete !== true
      || matchRecord.first_log_id !== 1 || matchRecord.last_log_id !== expectedMetadata.logsSeen
      || matchRecord.unique_log_ids !== expectedMetadata.logsSeen || (matchRecord.gaps || []).length !== 0) {
    fail('selected match does not meet the pinned contiguous-history source manifest contract',
      'CAPTURE_SOURCE_MATCH_HISTORY_MANIFEST_INVALID', { matchId: requestedId });
  }
  const lines = matchFileText.split(/\r?\n/).filter(line => line.length > 0);
  const records = [];
  for (let index = 0; index < lines.length; index += 1) {
    let row;
    try { row = JSON.parse(lines[index]); }
    catch (error) {
      fail('selected match NDJSON contains an invalid source row', 'CAPTURE_SOURCE_NDJSON_INVALID', {
        matchId: requestedId, line: index + 1, message: String(error?.message ?? error)
      });
    }
    if (!row || typeof row !== 'object' || String(row.d?.matchId ?? '') !== requestedId) {
      fail('selected match NDJSON contains a row for another match', 'CAPTURE_SOURCE_CROSS_MATCH_ROW', {
        matchId: requestedId, line: index + 1, observedMatchId: row?.d?.matchId ?? null
      });
    }
    // This path describes the byte-verified R334 extracted file, not an
    // assertion that each row was individually timestamped by a server.
    row._source = { archiveMember: `R334/source/${requestedId}.ndjson` };
    records.push(row);
  }
  if (records.length !== matchRecord.records) {
    fail('selected match NDJSON record count differs from the pinned manifest',
      'CAPTURE_SOURCE_RECORD_COUNT_MISMATCH', {
        matchId: requestedId, expected: matchRecord.records, actual: records.length
      });
  }
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247(records, {
    matchId: requestedId, archiveSha256: R371_CAPTURE_ARCHIVE_SHA256
  });
  const cursor = bundle.cursorAudit;
  const expectedLogCount = matchRecord.unique_log_ids;
  const observedLogIds = bundle.logRows.map(row => Number(row.logId));
  const logRangeContiguousFromOne = cursor.contiguousLogRangeFromOne === true
    && observedLogIds.length === expectedLogCount
    && observedLogIds[0] === 1
    && observedLogIds[observedLogIds.length - 1] === matchRecord.last_log_id
    && observedLogIds.every((id, index) => id === index + 1);
  const noConflicts = Array.isArray(bundle.conflicts) && bundle.conflicts.length === 0;
  const logsComplete = bundle.manifest?.collectorSummary?.logsComplete === true;
  if (!logRangeContiguousFromOne || !noConflicts || !logsComplete) {
    fail('R247 normalization did not reproduce the pinned complete contiguous match history',
      'CAPTURE_SOURCE_NORMALIZED_HISTORY_MISMATCH', {
        matchId: requestedId, logRangeContiguousFromOne, noConflicts, logsComplete,
        normalizedLogCount: observedLogIds.length, expectedLogCount
      });
  }
  const sideCounts = {
    ally: bundle.manifest.sides.ally.length,
    enemy: bundle.manifest.sides.enemy.length
  };
  const derivedMode = sideCounts.ally === 1 && sideCounts.enemy === 1 ? '1v1'
    : sideCounts.ally === 5 && sideCounts.enemy === 5 ? '5v5' : null;
  const rosterMembers = Array.isArray(bundle.manifest.roster) ? bundle.manifest.roster : [];
  const classifyRosterController = member => {
    const hasAccount = member?.userId != null && String(member.userId).trim() !== '' && String(member.userId) !== '0';
    const npcId = Number(member?.npcId);
    const hasNpc = Number.isSafeInteger(npcId) && npcId > 0;
    if (hasAccount === hasNpc) return 'unresolved';
    return hasNpc ? 'game_managed_npc' : 'account_bound';
  };
  const controllerRows = rosterMembers.map(member => ({
    side: member.side === 'ally' || member.side === 'enemy' ? member.side : null,
    controller: classifyRosterController(member)
  }));
  const controllerAttributionComplete = rosterMembers.length === sideCounts.ally + sideCounts.enemy
    && controllerRows.length > 0 && controllerRows.every(row => row.side && row.controller !== 'unresolved');
  const controllerAttributionBySide = Object.freeze(Object.fromEntries(['ally', 'enemy'].map(side => {
    const labels = [...new Set(controllerRows.filter(row => row.side === side).map(row => row.controller))].sort();
    return [side, labels.length === 1 ? labels[0] : labels.length ? 'mixed' : 'unresolved'];
  })));
  const actorBoundRuntimeSkillInventorySnapshotCount = bundle.turnSnapshots.filter(snapshot => {
    const activeUserId = snapshot.activeTurn?.userId;
    const me = snapshot.me;
    return activeUserId != null && me?.user_id != null
      && String(activeUserId) === String(me.user_id) && Array.isArray(me.skills);
  }).length;
  const sourceLinkedAcceptedActionEventCount = bundle.logRows.filter(row => {
    const details = row?.details;
    const actor = details?.actor;
    const skill = details?.skill;
    return isObject(actor) && typeof actor.key === 'string' && actor.key.length > 0
      && isObject(skill) && (skill.id != null || (typeof skill.name === 'string' && skill.name.length > 0))
      && ['attack', 'heal', 'skill', 'revive', 'support'].includes(String(details.kind || row.kind || ''));
  }).length;
  const reasons = [];
  if (!cursor.snapshotCursorsMonotonic) reasons.push('snapshot_cursors_missing_or_regressed');
  if (!cursor.exactTerminalLogRange) reasons.push('normalized_log_range_does_not_exactly_cover_one_through_final_cursor');
  if (!cursor.openingStateObserved) reasons.push('opening_state_not_observed_at_turn_zero_or_one');
  if (!cursor.strictEventHistoryCertified) reasons.push('strict_event_history_certification_not_met');
  if (!cursor.fullMatchReplayCertified) reasons.push('full_match_replay_certification_not_met');
  if (bundle.observerContext?.perspectiveStatus !== 'manifest_observer_mapping_present') reasons.push('observer_side_mapping_unresolved');
  if (!derivedMode) reasons.push('exact_roster_does_not_identify_supported_1v1_or_5v5_mode');
  if (!controllerAttributionComplete) reasons.push('controller_attribution_not_established_from_roster_identity_fields');
  if (sourceLinkedAcceptedActionEventCount === 0) reasons.push('source_linked_accepted_action_events_not_observed');
  const body = {
    schema: 'veyra.historical_capture_source_admission_r371.v1',
    status: 'archive_and_log_integrity_verified_replay_not_certified',
    matchId: requestedId,
    source: {
      archiveFilename: sourceManifest.source_archive_filename,
      archiveSha256: R371_CAPTURE_ARCHIVE_SHA256,
      archiveBytes: sourceManifest.source_archive_bytes,
      sourceManifestSha256: observedManifestSha256,
      extractedMatchFileSha256: observedMatchSha256,
      extractedMatchFileBytes: observedBytes,
      extractedRecordCount: records.length
    },
    match: {
      logsComplete,
      logsSeen: expectedMetadata.logsSeen,
      extractedLogRows: matchRecord.log_rows,
      deduplicatedLogRows: bundle.logRows.length,
      duplicateSourceRowsCollapsed: bundle.duplicateSourceRowsCollapsed,
      firstLogId: observedLogIds[0],
      finalLogId: observedLogIds[observedLogIds.length - 1],
      contiguousLogRangeFromOne: logRangeContiguousFromOne,
      conflictingRows: bundle.conflicts.length,
      firstSnapshotCursor: cursor.firstSnapshotCursor,
      finalSnapshotCursor: cursor.finalSnapshotCursor,
      firstSnapshotTurnNo: cursor.firstSnapshotTurnNo,
      finalSnapshotTurnNo: cursor.finalSnapshotTurnNo,
      strictEventHistoryCertified: cursor.strictEventHistoryCertified,
      openingStateObserved: cursor.openingStateObserved,
      fullMatchReplayCertified: cursor.fullMatchReplayCertified,
      observerPerspectiveStatus: bundle.observerContext?.perspectiveStatus ?? 'unknown',
      battleRosterShape: sideCounts.ally === 5 && sideCounts.enemy === 5 ? 'five_per_side' :
        sideCounts.ally === 1 && sideCounts.enemy === 1 ? 'one_per_side' : 'other_or_incomplete',
      mode: derivedMode,
      modeDerivation: 'exact_manifest_roster_side_counts_not_spectator_mode_flag',
      controllerAttribution: controllerAttributionBySide,
      controllerAttributionComplete,
      actorBoundRuntimeSkillInventorySnapshotCount,
      sourceLinkedAcceptedActionEventCount,
      actionDomainAuthority: Object.freeze({
        status: 'trusted_canonical_engine_generated_domain',
        source: 'canonical_skill_book_class_kit_actor_state_tokens_resources_and_full_roster',
        serverExportedLegalActionSetRequired: false,
        actorBoundRuntimeMeSkillsUsedWhenPresent: true,
        spectatorMeSkillsRelabeledAsActorInventory: false
      })
    },
    eligibility: {
      archiveIntegrityVerified: true,
      historicalLogAnalysisEligible: true,
      completeReplayRootEligible: false,
      sourceBackedTraining: false,
      strategicMoveElo: false,
      realMatchWprCalibration: false,
      realMatchDecisionBenchmark: false,
      productionSubmission: false
    },
    reasons
  };
  const admission = Object.freeze({ ...body, admissionSha256: Learning.digest(body) });
  return Object.freeze({ admission, observationBundle: bundle });
}

function validateHistoricalCaptureAdmission(admission) {
  if (!admission || admission.schema !== 'veyra.historical_capture_source_admission_r371.v1') {
    fail('invalid historical capture admission record', 'CAPTURE_SOURCE_ADMISSION_INVALID');
  }
  const { admissionSha256, ...body } = admission;
  if (Learning.digest(body) !== admissionSha256) {
    fail('historical capture admission digest does not match its content', 'CAPTURE_SOURCE_ADMISSION_DIGEST_MISMATCH');
  }
  if (admission.source?.archiveSha256 !== R371_CAPTURE_ARCHIVE_SHA256
      || admission.source?.sourceManifestSha256 !== R371_CAPTURE_SOURCE_MANIFEST_SHA256
      || admission.eligibility?.completeReplayRootEligible !== false
      || admission.eligibility?.sourceBackedTraining !== false
      || admission.eligibility?.strategicMoveElo !== false
      || admission.eligibility?.realMatchWprCalibration !== false
      || admission.eligibility?.realMatchDecisionBenchmark !== false
      || admission.eligibility?.productionSubmission !== false) {
    fail('historical capture admission cannot promote archive evidence into source-qualified use',
      'CAPTURE_SOURCE_ADMISSION_PROMOTION_INVALID');
  }
  return Object.freeze({ valid: true, matchId: admission.matchId, admissionSha256 });
}


function collectEngineGeneratedDecisionRootsR391({
  matchResults, perspectiveSide = 'ally', engineActorOnly = true, maxRoots = 1024, minimumCandidates = 2
} = {}) {
  if (!Array.isArray(matchResults) || matchResults.length === 0) fail('R391 matchResults must be a nonempty array');
  if (!['ally', 'enemy'].includes(perspectiveSide)) fail('R391 perspectiveSide must be ally or enemy');
  if (!Number.isSafeInteger(maxRoots) || maxRoots < 1 || maxRoots > 100000) fail('R391 maxRoots must be an integer in [1,100000]');
  if (!Number.isSafeInteger(minimumCandidates) || minimumCandidates < 1) fail('R391 minimumCandidates must be a positive integer');
  const roots = [];
  const rootHashes = new Set();
  const skipped = { nonPerspectiveActor: 0, nonEngineActor: 0, belowCandidateMinimum: 0 };
  for (const [matchIndex, matchResult] of matchResults.entries()) {
    const row = matchResult?.row;
    const trace = matchResult?.trace;
    if (!row || row.complete !== true || row.terminal !== true || row.syntheticOnly !== true
        || !trace || trace.traceComplete !== true || !Array.isArray(trace.schedulerAudit)
        || String(trace.finalState ? Learning.digest(trace.finalState) : '') !== String(row.finalStateHash)) {
      fail(`R391 matchResults[${matchIndex}] is not a complete, hash-bound synthetic engine self-play trace`,
        'R391_SOURCE_MATCH_TRACE_INCOMPLETE', { scenarioId: row?.scenarioId ?? null });
    }
    for (const audit of trace.schedulerAudit) {
      const root = audit?.decisionRoot;
      if (root == null) continue;
      if (root.schema !== 'veyra.engine_generated_decision_root.r391.v1' || root.syntheticOnly !== true
          || root.schedulerMode !== 'cycle_frozen') {
        fail('R391 decision root has an unsupported schema or source mode', 'R391_DECISION_ROOT_SCHEMA_INVALID');
      }
      if (root.actorSide !== perspectiveSide) { skipped.nonPerspectiveActor++; continue; }
      if (engineActorOnly && (!root.engineActorRef || root.actorRef !== root.engineActorRef)) {
        skipped.nonEngineActor++; continue;
      }
      const prep = root.preparationInputStateSnapshot;
      const prepared = root.preparedStateSnapshot;
      const scheduler = root.schedulerState;
      const observation = root.actorObservation;
      const candidates = root.candidateDescriptors;
      const actorBefore = Array.isArray(prep) ? prep.find(unit => String(unit?.id) === String(root.actorId)) : null;
      const actorPrepared = Array.isArray(prepared) ? prepared.find(unit => String(unit?.id) === String(root.actorId)) : null;
      if (!Array.isArray(prep) || !Array.isArray(prepared)
          || Learning.digest(prep) !== root.preparationInputStateSha256
          || Learning.digest(prepared) !== root.preparedStateSha256
          || !scheduler || scheduler.schema !== 'veyra.turn-cycle.v1'
          || Learning.digest(scheduler) !== root.schedulerStateSha256
          || !observation || observation.schema !== 'veyra_decision_observation_v1'
          || Learning.digest(observation) !== root.actorObservationSha256
          || !Array.isArray(candidates) || Learning.digest(candidates) !== root.candidateSetSha256
          || !actorBefore || !actorPrepared || String(actorBefore.side) !== perspectiveSide
          || String(actorPrepared.side) !== perspectiveSide || actorBefore.slotVacant === true
          || actorPrepared.alive !== true || !(Number(actorPrepared.hp) > 0)
          || String(scheduler.currentActorId) !== String(root.actorId)
          || !Array.isArray(scheduler.order) || !Array.isArray(root.initiativeOrder)
          || scheduler.order.map(String).join('|') !== root.initiativeOrder.map(String).join('|')
          || !Number.isSafeInteger(scheduler.currentIndex)
          || (String(scheduler.order[scheduler.currentIndex]) !== String(root.actorId)
            && !(scheduler.pendingTurnGrant?.kind === 'revive_immediate'
              && String(scheduler.pendingTurnGrant?.actorId) === String(root.actorId)))
          || observation.perspective?.actorRef !== root.actorRef
          || root.sidePolicy?.schema !== 'veyra.engine_plus_game_managed_side_policy_r377_v1'
          || root.sidePolicy?.description?.engineActorRef !== root.engineActorRef
          || (engineActorOnly && root.engineActorRef !== root.actorRef)
          || (!engineActorOnly && root.engineActorRef == null)
          || typeof root.legalActionProviderId !== 'string' || !root.legalActionProviderId.trim()
          || !/^[a-f0-9]{64}$/i.test(root.legalActionProviderConfigSha256 || '')
          || !Number.isSafeInteger(root.randomSeed)
          || candidates.length < minimumCandidates) {
        if (Array.isArray(candidates) && candidates.length < minimumCandidates) {
          skipped.belowCandidateMinimum++;
          continue;
        }
        fail('R391 decision root failed roster/scheduler/observation/candidate/provider binding checks',
          'R391_DECISION_ROOT_BINDING_INVALID', { actorId: root.actorId, ply: root.ply });
      }
      const handles = candidates.map((candidate, index) => candidate?.handle === `candidate:${index}` ? candidate.handle : null);
      if (handles.some(handle => handle == null) || new Set(handles).size !== handles.length) {
        fail('R391 decision root candidate handles are malformed or unordered', 'R391_DECISION_ROOT_CANDIDATES_INVALID');
      }
      const rootId = Learning.digest({ sourceMatchId: root.sourceMatchId, sourceScenarioId: root.sourceScenarioId,
        ply: root.ply, preparationInputStateSha256: root.preparationInputStateSha256,
        schedulerStateSha256: root.schedulerStateSha256, candidateSetSha256: root.candidateSetSha256 });
      if (rootHashes.has(rootId)) continue;
      rootHashes.add(rootId);
      const cluster = `R391_ENGINE_SOURCE_MATCH_${String(root.sourceMatchId)}`;
      roots.push({
        rootId,
        sourceMatchId: String(root.sourceMatchId),
        sourceScenarioId: String(root.sourceScenarioId),
        ply: root.ply,
        actorId: String(root.actorId),
        actorRef: root.actorRef,
        engineActorRef: root.engineActorRef,
        candidateCount: candidates.length,
        candidateSetSha256: root.candidateSetSha256,
        schedulerStateSha256: root.schedulerStateSha256,
        actorObservationSha256: root.actorObservationSha256,
        provider: { id: root.legalActionProviderId, configSha256: root.legalActionProviderConfigSha256 },
        scenario: {
          scenarioId: `${cluster}_${rootId.slice(0, 12)}`,
          initialStateCluster: cluster,
          sourceMatchId: String(root.sourceMatchId),
          sourceMatchStartedAtMs: root.sourceMatchStartedAtMs,
          sourceMatchFinalAtMs: root.sourceMatchFinalAtMs,
          scenarioStartedAtMs: root.scenarioStartedAtMs,
          randomSeed: root.randomSeed,
          syntheticOnly: true,
          initialState: structuredClone(prep),
          initialActorId: String(root.actorId),
          initiativeOrder: root.initiativeOrder.map(String),
          initialSchedulerState: structuredClone(scheduler)
        },
        provenance: { kind: 'engine_self_play', historicalPlayerActionLabel: false,
          historicalWinnerLabel: false, syntheticOnly: true, selectedActionStored: false }
      });
      if (roots.length > maxRoots) fail(`R391 generated roots exceed maxRoots=${maxRoots}`, 'R391_ROOT_LIMIT_EXCEEDED');
    }
  }
  return { schema: 'veyra.engine_generated_decision_root_cohort.r391.v1', roots, skipped,
    provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabels: false,
      syntheticOnly: true, selectedPlayerActionsNotUsed: true } };
}

module.exports = Object.freeze({
  DEFAULT_WPR_FEATURE_NAMES,
  DEFAULT_PUBLIC_WPR_PROVIDER_ID,
  DEFAULT_PUBLIC_WPR_PROVIDER_CONFIG_SHA256,
  admitPinnedHistoricalCaptureMatch,
  validateHistoricalCaptureAdmission,
  historicalCaptureSourceContract: Object.freeze({
    archiveSha256: R371_CAPTURE_ARCHIVE_SHA256,
    sourceManifestSha256: R371_CAPTURE_SOURCE_MANIFEST_SHA256,
    cohortMatchIds: R371_CAPTURE_COHORT_IDS
  }),
  defaultPublicWprFeatures,
  fitCrossFittedWprCalibration,
  evaluateCalibratedWpr,
  summarizeClusterBalancedWprPredictionRows,
  clusterBalancedBootstrapIntervalsWpr,
  buildPlan07WprCalibrationAssessment,
  resolveWprCalibrationMethod,
  validateWprCalibrationArtifact,
  validateWprCalibrationModelBinding,
  runActionOracle,
  runScheduledActionOracleR390,
  evaluateDecisionBaselines,
  collectEngineGeneratedDecisionRootsR391,
  inspectWprDecisionActionSet,
  summarizeWprActionSetCoverageAudit,
  validateWprActionSetCoverageAudit,
  runPairedWprMatches,
  checkedRolloutFeatures,
  resolveWprRolloutFeatureProviderBinding,
  createWprRolloutFeatureProviderCallback,
  runEngineLearningPipeline,
  createResearchCandidateRuntime,
  assembleEngineLearningPortfolio,
  validateEngineLearningPortfolioArtifact,
  createEngineLearningPortfolioRuntime,
  createEngineLearningPortfolioRuntimeFromArtifact,
  getReleaseGateStatus: getReleaseGateStatusR370,
  strategicMoveElo: MoveElo,
  realMatchDecisionBenchmark: DecisionBenchmark
});

// R370: one persisted portfolio registry for the two supported team formats.
// Both entries reuse the exact R369 trainer/oracle/calibrator; this is not a
// parallel model stack and it never promotes synthetic results into source-backed gates.
const SUPPORTED_PORTFOLIO_MODES = Object.freeze(['1v1', '5v5']);

function modeSummary(mode, result) {
  const wpr = result.evaluation?.wpr || null;
  const elo = result.evaluation?.simulatorPolicyElo?.leaderboard || [];
  return Object.freeze({
    mode,
    training: Object.freeze({
      roots: result.training.initialStateRootCount,
      clusters: result.training.initialStateClusterCount,
      scenarios: result.training.scenarioCount,
      actionOracleRows: result.training.oracleRows,
      wprRollouts: result.training.wprRolloutCount,
      wprClusters: result.training.wprClusterCount
    }),
    evaluation: Object.freeze({
      roots: result.evaluation.initialStateRootCount,
      clusters: result.evaluation.initialStateClusterCount,
      scenarios: result.evaluation.scenarioCount,
      actionOracleRows: result.evaluation.oracleRows,
      actionValue: result.evaluation.actionValue ? Object.freeze({
        stateCount: result.evaluation.actionValue.stateCount,
        top1OptimalActionRate: result.evaluation.actionValue.top1OptimalActionRate,
        pairwiseActionRankingAccuracy: result.evaluation.actionValue.pairwiseActionRankingAccuracy,
        pairwiseActionComparisons: result.evaluation.actionValue.pairwiseActionComparisons,
        meanTerminalUtilityRegret: result.evaluation.actionValue.meanTerminalUtilityRegret,
        meanPairedTerminalUtilityRegret: result.evaluation.actionValue.meanPairedTerminalUtilityRegret
      }) : null,
      wprRollouts: result.evaluation.wprRolloutCount,
      wpr: wpr ? Object.freeze({
        count: wpr.count,
        clusters: wpr.initialStateClusterCount,
        outcomeEligibleClusters: wpr.outcomeEligibleInitialStateClusterCount,
        raw: wpr.raw,
        rawMetrics: wpr.rawMetrics,
        calibrated: Object.freeze({
          logLoss: wpr.logLoss, brier: wpr.brier, accuracy: wpr.accuracy,
          auc: wpr.auc, ece: wpr.expectedCalibrationError
        }),
        calibratedMetrics: wpr.calibratedMetrics,
        calibration: wpr.calibration
      }) : null,
      simulatorPolicyElo: Object.freeze(elo.map(row => Object.freeze({
        id: row.policy?.id, version: row.policy?.version, rating: row.rating
      })))
    }),
    wprStatus: result.wprStatus,
    simulatorWprCalibrationQualified: Boolean(result.releaseGates?.simulatorWprCalibrationQualified)
  });
}

function assembleEngineLearningPortfolio({ modeResults } = {}) {
  if (!modeResults || typeof modeResults !== 'object' || Array.isArray(modeResults)) {
    fail('modeResults must contain one completed learning result for each supported mode', 'SELFPLAY_MODE_PORTFOLIO_INVALID');
  }
  const keys = Object.keys(modeResults).sort();
  const expected = SUPPORTED_PORTFOLIO_MODES.slice().sort();
  const unsupported = keys.filter(key => !expected.includes(key));
  const missing = expected.filter(key => !keys.includes(key));
  if (unsupported.length) fail('learning portfolio contains unsupported team modes', 'SELFPLAY_MODE_PORTFOLIO_UNSUPPORTED_MODE', { unsupported });
  if (missing.length) fail('learning portfolio requires both 1v1 and 5v5 model entries', 'SELFPLAY_MODE_PORTFOLIO_INCOMPLETE', { missing });

  const summaries = {};
  const modeArtifacts = {};
  const modeBindings = {};
  const runtimeResults = {};
  const policyIdentities = new Set();
  for (const mode of SUPPORTED_PORTFOLIO_MODES) {
    const result = modeResults[mode];
    if (!result || result.schema !== 'veyra.engine_learning_pipeline_r369.v1' || result.mode !== mode) {
      fail(`portfolio mode ${mode} must be a completed R369 engine-learning result for that exact mode`,
        'SELFPLAY_MODE_PORTFOLIO_RESULT_INVALID', { mode, actualMode: result?.mode, schema: result?.schema });
    }
    const provenance = result.artifacts?.provenance;
    const qualification = result.artifacts?.qualification;
    if (!result.artifacts?.actionValue?.model || provenance?.kind !== 'engine_self_play'
        || provenance?.syntheticOnly !== true || provenance?.humanActionLabels !== false
        || provenance?.historicalWinnerLabel !== false || qualification?.sourceBacked !== false
        || qualification?.serverLegalActionParityAuthenticated !== false
        || qualification?.fullRulesetCoverageAuthenticated !== false
        || qualification?.realMatchCalibration !== false
        || qualification?.strategicMoveEloQualified !== false
        || qualification?.productionSubmissionQualified !== false) {
      fail(`portfolio mode ${mode} has missing or contaminated provenance/qualification metadata`,
        'SELFPLAY_MODE_PORTFOLIO_PROVENANCE_INVALID', { mode });
    }
    const policy = result.policies?.trained;
    const continuation = result.policies?.actionValueContinuation;
    const providerBindings = result.providerBindings;
    if (!providerBindings?.legalActions?.implementationSha256
        || !providerBindings?.actionFeatures?.implementationSha256
        || !providerBindings?.wprFeatures?.implementationSha256) {
      fail(`portfolio mode ${mode} requires implementation-bound legal-action, action-feature and WPR-feature callbacks`,
        'SELFPLAY_MODE_PORTFOLIO_PROVIDER_BINDING_MISSING', { mode });
    }
    if (!policy?.id || !policy?.version || !policy?.configSha256
        || !continuation?.id || !continuation?.version || !continuation?.configSha256) {
      fail(`portfolio mode ${mode} has no bound trained policy identity`, 'SELFPLAY_MODE_PORTFOLIO_POLICY_INVALID', { mode });
    }
    const identity = `${policy.id}@${policy.version}:${policy.configSha256}`;
    if (policyIdentities.has(identity)) fail('1v1 and 5v5 portfolio entries cannot share one policy identity', 'SELFPLAY_MODE_PORTFOLIO_POLICY_COLLISION', { mode, identity });
    policyIdentities.add(identity);
    summaries[mode] = modeSummary(mode, result);
    modeArtifacts[mode] = JSON.parse(JSON.stringify(result.artifacts));
    modeBindings[mode] = {
      trainedPolicy: { id: policy.id, version: policy.version, configSha256: policy.configSha256 },
      actionValueContinuationPolicy: { id: continuation.id, version: continuation.version, configSha256: continuation.configSha256 },
      providers: JSON.parse(JSON.stringify(providerBindings))
    };
    runtimeResults[mode] = result;
  }

  const body = {
    schema: 'veyra.engine_selfplay_model_portfolio_r370.v1',
    generatedBy: 'engine_learning_pipeline_r370',
    supportedModes: SUPPORTED_PORTFOLIO_MODES.slice(),
    provenance: {
      kind: 'engine_self_play_model_portfolio', syntheticOnly: true,
      humanActionLabels: false, historicalWinnerLabel: false,
      sourceAuthentication: 'not_established', serverLegalActionParity: 'not_established'
    },
    modes: modeArtifacts,
    bindings: modeBindings,
    metrics: summaries,
    qualification: {
      syntheticActionValueTrainingByMode: Object.fromEntries(SUPPORTED_PORTFOLIO_MODES.map(mode => [mode, Boolean(modeArtifacts[mode].actionValue?.model)])),
      simulatorWprTrainingByMode: Object.fromEntries(SUPPORTED_PORTFOLIO_MODES.map(mode => [mode, Boolean(modeArtifacts[mode].qualification?.simulatorWprTraining)])),
      simulatorWprCalibrationQualifiedByMode: Object.fromEntries(SUPPORTED_PORTFOLIO_MODES.map(mode => [mode, Boolean(summaries[mode].simulatorWprCalibrationQualified)])),
      sourceBackedTraining: false,
      sourceBackedStrategicMoveElo: false,
      realMatchCalibration: false,
      realMatchDecisionBenchmark: false,
      productionSubmission: false
    },
    promotion: {
      qualified: false,
      status: 'synthetic_multi_mode_research_portfolio_only',
      reasons: [
        'both_modes_are_synthetic_research_only',
        'server_legal_action_parity_not_authenticated',
        'full_ruleset_coverage_not_authenticated',
        'source_backed_training_not_completed',
        'strategic_move_elo_source_admission_not_completed',
        'real_match_decision_benchmark_not_completed',
        'production_submission_gates_not_completed',
        ...SUPPORTED_PORTFOLIO_MODES.filter(mode => !summaries[mode].simulatorWprCalibrationQualified)
          .map(mode => `${mode}_simulator_wpr_pilot_thresholds_not_frozen`)
      ]
    }
  };
  const artifact = Object.freeze({ ...body, artifactSha256: Learning.digest(body) });
  return Object.freeze({
    schema: 'veyra.engine_learning_portfolio_r370.v1',
    supportedModes: SUPPORTED_PORTFOLIO_MODES,
    summaries: Object.freeze(summaries),
    artifact,
    releaseGates: Object.freeze({
      syntheticActionValueTraining: true,
      syntheticWprTraining: SUPPORTED_PORTFOLIO_MODES.every(mode => Boolean(summaries[mode].wprStatus?.status === 'heldout_evaluated')),
      simulatorWprCalibrationQualified: SUPPORTED_PORTFOLIO_MODES.every(mode => summaries[mode].simulatorWprCalibrationQualified),
      sourceBackedTraining: false,
      sourceBackedStrategicMoveElo: false,
      realMatchWprCalibration: false,
      realMatchDecisionBenchmark: false,
      productionSubmission: false
    }),
    _modeResults: Object.freeze(runtimeResults)
  });
}

function validateEngineLearningPortfolioArtifact(artifact) {
  if (!artifact || artifact.schema !== 'veyra.engine_selfplay_model_portfolio_r370.v1') {
    fail('invalid R370 engine learning portfolio artifact', 'SELFPLAY_MODE_PORTFOLIO_ARTIFACT_INVALID');
  }
  const modes = artifact.supportedModes;
  if (!Array.isArray(modes) || JSON.stringify(modes) !== JSON.stringify(SUPPORTED_PORTFOLIO_MODES)
      || !artifact.modes || Object.keys(artifact.modes).sort().join(',') !== '1v1,5v5') {
    fail('portfolio artifact must contain exactly the supported 1v1 and 5v5 entries', 'SELFPLAY_MODE_PORTFOLIO_ARTIFACT_MODES_INVALID');
  }
  if (artifact.provenance?.syntheticOnly !== true || artifact.provenance?.humanActionLabels !== false
      || artifact.provenance?.historicalWinnerLabel !== false
      || artifact.qualification?.sourceBackedTraining !== false
      || artifact.qualification?.sourceBackedStrategicMoveElo !== false
      || artifact.qualification?.realMatchCalibration !== false
      || artifact.qualification?.realMatchDecisionBenchmark !== false
      || artifact.qualification?.productionSubmission !== false
      || artifact.promotion?.qualified !== false) {
    fail('portfolio artifact cannot claim source-backed or production qualification', 'SELFPLAY_MODE_PORTFOLIO_ARTIFACT_QUALIFICATION_INVALID');
  }
  const { artifactSha256, ...body } = artifact;
  if (typeof artifactSha256 !== 'string' || Learning.digest(body) !== artifactSha256) {
    fail('portfolio artifact digest does not match its content', 'SELFPLAY_MODE_PORTFOLIO_ARTIFACT_DIGEST_MISMATCH');
  }
  for (const mode of SUPPORTED_PORTFOLIO_MODES) {
    if (!artifact.modes[mode]?.actionValue?.model?.modelSha256) {
      fail(`portfolio artifact ${mode} entry has no action-value model`, 'SELFPLAY_MODE_PORTFOLIO_MODEL_MISSING', { mode });
    }
    const binding = artifact.bindings?.[mode];
    if (!binding?.trainedPolicy?.id || !binding?.trainedPolicy?.version || !binding?.trainedPolicy?.configSha256
        || !binding?.actionValueContinuationPolicy?.id || !binding?.actionValueContinuationPolicy?.version
        || !binding?.actionValueContinuationPolicy?.configSha256
        || !binding?.providers?.actionFeatures?.implementationSha256
        || !binding?.providers?.wprFeatures?.implementationSha256
        || !binding?.providers?.legalActions?.implementationSha256) {
      fail(`portfolio artifact ${mode} entry has incomplete runtime provider bindings`, 'SELFPLAY_MODE_PORTFOLIO_BINDINGS_INVALID', { mode });
    }
  }
  return Object.freeze({ valid: true, artifactSha256, modes: SUPPORTED_PORTFOLIO_MODES.slice() });
}

function createEngineLearningPortfolioRuntime(portfolio, mode, options = {}) {
  if (!portfolio || portfolio.schema !== 'veyra.engine_learning_portfolio_r370.v1') {
    fail('a completed R370 engine-learning portfolio is required', 'SELFPLAY_MODE_PORTFOLIO_RUNTIME_INVALID');
  }
  if (!SUPPORTED_PORTFOLIO_MODES.includes(mode)) {
    fail('runtime mode must be 1v1 or 5v5', 'SELFPLAY_MODE_PORTFOLIO_RUNTIME_MODE_INVALID', { mode });
  }
  validateEngineLearningPortfolioArtifact(portfolio.artifact);
  const result = portfolio._modeResults?.[mode];
  if (!result) fail('runtime callbacks are not available from a serialized artifact alone; retain the completed in-memory training result',
    'SELFPLAY_MODE_PORTFOLIO_RUNTIME_BINDINGS_MISSING', { mode });
  return createResearchCandidateRuntime(result, options);
}

function createEngineLearningPortfolioRuntimeFromArtifact(artifact, mode, {
  continuationPolicy,
  actionFeatureProvider,
  actionFeatureProviderId,
  actionFeatureProviderConfigSha256,
  wprFeatureProvider = defaultPublicWprFeatures,
  wprFeatureProviderId = DEFAULT_PUBLIC_WPR_PROVIDER_ID,
  wprFeatureProviderConfigSha256 = DEFAULT_PUBLIC_WPR_PROVIDER_CONFIG_SHA256,
  includeWpr = true
} = {}) {
  validateEngineLearningPortfolioArtifact(artifact);
  if (!SUPPORTED_PORTFOLIO_MODES.includes(mode)) {
    fail('runtime mode must be 1v1 or 5v5', 'SELFPLAY_MODE_PORTFOLIO_RUNTIME_MODE_INVALID', { mode });
  }
  const binding = artifact.bindings[mode];
  const actionBinding = callbackBinding(actionFeatureProvider, actionFeatureProviderId,
    actionFeatureProviderConfigSha256, 'actionFeatureProvider');
  const wprBinding = callbackBinding(wprFeatureProvider, wprFeatureProviderId,
    wprFeatureProviderConfigSha256, 'wprFeatureProvider');
  for (const [name, actual, expected] of [
    ['actionFeatures', actionBinding, binding.providers.actionFeatures],
    ['wprFeatures', wprBinding, binding.providers.wprFeatures]
  ]) {
    if (actual.id !== expected.id || actual.configSha256 !== expected.configSha256
        || actual.implementationSha256 !== expected.implementationSha256) {
      fail(`${mode} ${name} callback does not match the exact implementation bound into the model artifact`,
        'SELFPLAY_MODE_PORTFOLIO_PROVIDER_BINDING_MISMATCH', { mode, provider: name, expected, actual });
    }
  }
  const continuation = descriptor(continuationPolicy, 'continuationPolicy');
  const expectedContinuation = binding.actionValueContinuationPolicy;
  if (continuation.id !== expectedContinuation.id || continuation.version !== expectedContinuation.version
      || continuation.configSha256 !== expectedContinuation.configSha256) {
    fail(`${mode} runtime continuation policy does not match the model training contract`,
      'SELFPLAY_MODE_PORTFOLIO_CONTINUATION_MISMATCH', { mode, expected: expectedContinuation,
        actual: { id: continuation.id, version: continuation.version, configSha256: continuation.configSha256 } });
  }
  const artifacts = artifact.modes[mode];
  const actionModel = artifacts.actionValue.model;
  const selector = SelfPlay.createActionValueSelector({ model: actionModel, featureProvider: actionFeatureProvider });
  const trainedPolicy = Object.freeze({ ...binding.trainedPolicy, selectAction: selector.selectAction });
  const syntheticResult = {
    schema: 'veyra.engine_learning_pipeline_r369.v1',
    artifacts,
    wprStatus: { status: 'heldout_evaluated' },
    _runtime: Object.freeze({ trainedPolicy, continuationPolicy: continuation, actionFeatureProvider, wprFeatureProvider })
  };
  return createResearchCandidateRuntime(syntheticResult, { includeWpr });
}

const priorGetReleaseGateStatus = getReleaseGateStatus;
function getReleaseGateStatusR370() {
  const base = priorGetReleaseGateStatus();
  return Object.freeze({
    ...base,
    learningPortfolio: Object.freeze({
      apiAvailable: true,
      supportedModes: SUPPORTED_PORTFOLIO_MODES,
      integratedTrainer: true,
      oneCanonicalArtifactForBothModes: true,
      sourceBackedQualification: false,
      productionSubmission: false
    }),
    historicalCaptureAdmission: Object.freeze({
      apiAvailable: true,
      pinnedArchiveIntegrity: true,
      pinnedExtractedMatchFileIntegrity: true,
      reusesCanonicalR247ObservationAdapter: true,
      strictReplayQualification: false,
      serverLegalActionAuthority: false,
      sourceBackedTraining: false,
      strategicMoveElo: false,
      realMatchDecisionBenchmark: false,
      productionSubmission: false
    })
  });
}

