'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.nativeRequire = require;
global.__nativeRequire = require;

const assert = require('node:assert/strict');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const R419 = require('../training/wpr/engine_selfplay_wpr_population.js');
const inference = global.__require('src/strategy/wpr_model_inference.js');
const CurrentBeliefProvider = global.__require('src/strategy/opponent_runtime_state_belief.js');
assert.equal(CurrentBeliefProvider.FEATURE_SCHEMA, 'veyra.opponent_runtime_state_features.v1.13.0',
  'WPR inference contract must track the exact maintained R246 belief producer schema');

assert.equal(typeof inference.createPopulationBoundWprEvaluator, 'function');
assert.equal(typeof inference.evaluateWprConditionalWorldMatrix, 'function');

const digest = Learning.digest;
const providerIdentity = Object.freeze({
  schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
  id: 'r558-synthetic-belief-sequence-features',
  version: '1.0.0',
  configSha256: '1'.repeat(64),
  sourceSha256: '2'.repeat(64)
});
const providerIdentitySha256 = digest(providerIdentity);
const ownPolicy = Object.freeze({
  id: 'r558-synthetic-own-policy',
  version: '1.0.0',
  configSha256: '3'.repeat(64)
});
const simulatorIdentity = Object.freeze({
  id: 'r558-synthetic-simulator',
  version: 'r558-sim.1',
  configSha256: '4'.repeat(64),
  sourceSha256: '5'.repeat(64)
});
const controllerCounts = {
  ally: { engine: 1, gameAi: 0, player: 0 },
  enemy: { engine: 1, gameAi: 0, player: 0 }
};
const startingAliveCounts = { ally: 1, enemy: 1 };

function makeDomain(opponentId, configChar, identityBound = false) {
  return {
    schema: identityBound ? 'veyra.wpr.population_domain.r419.v2' : 'veyra.wpr.population_domain.r419.v1',
    ...(identityBound ? {
      simulatorIdentity,
      simulatorIdentitySha256: digest(simulatorIdentity)
    } : {}),
    populationId: 'engine_vs_engine',
    matchMode: '1v1',
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId: ownPolicy.id,
    policyVersion: ownPolicy.version,
    policyConfigSha256: ownPolicy.configSha256,
    simulatorVersion: simulatorIdentity.version,
    opponentPolicyId: opponentId,
    opponentPolicyVersion: '1.0.0',
    opponentPolicyConfigSha256: configChar.repeat(64),
    teammatePolicyId: null,
    teammatePolicyVersion: null,
    teammatePolicyConfigSha256: null,
    controllerCounts,
    startingAliveCounts
  };
}

function makeRows(domain) {
  const verifiedDomain = R419.validatePopulationDomain(domain);
  const rows = [];
  for (let index = 0; index < 20; index++) {
    const cluster = 'r558-world-root-cluster-' + String(index).padStart(2, '0');
    const snapshot = {
      schema: 'r558.synthetic.training-root.v1',
      cluster,
      fixtureVersion: 1
    };
    const initialStateSha256 = digest(snapshot);
    for (const outcome of ['ally', 'enemy']) {
      const features = {
        self_hp_fraction: outcome === 'ally' ? 0.85 : 0.25,
        opponent_pressure: outcome === 'ally' ? 0.15 : 0.80
      };
      rows.push({
        provenance: {
          kind: 'engine_self_play',
          historicalWinnerLabel: false,
          humanActionLabels: false
        },
        complete: true,
        terminal: true,
        outcome,
        policyId: ownPolicy.id,
        policyVersion: ownPolicy.version,
        policyConfigSha256: ownPolicy.configSha256,
        simulatorVersion: simulatorIdentity.version,
        ...(verifiedDomain.identityBound ? {
          simulatorIdentity: verifiedDomain.contract.simulatorIdentity,
          simulatorIdentitySha256: verifiedDomain.contract.simulatorIdentitySha256
        } : {}),
        deterministicNoLuck: true,
        initialStateCluster: cluster,
        initialStateSha256,
        initialStateSnapshot: snapshot,
        stateFeaturesSha256: digest(features),
        features,
        rolloutFeatureProviderIdentity: providerIdentity,
        rolloutFeatureProviderIdentitySha256: providerIdentitySha256,
        populationContractSha256: verifiedDomain.sha256,
        populationId: domain.populationId,
        matchMode: domain.matchMode,
        controllerCounts,
        startingAliveCounts
      });
    }
  }
  return rows;
}

function makeBoundModel(opponentId, configChar, identityBound = false) {
  const domain = makeDomain(opponentId, configChar, identityBound);
  const trainingRollouts = makeRows(domain);
  const model = Learning.trainWpr({
    rollouts: trainingRollouts,
    featureNames: ['self_hp_fraction', 'opponent_pressure'],
    policyId: ownPolicy.id,
    policyVersion: ownPolicy.version,
    policyConfigSha256: ownPolicy.configSha256,
    epochs: 120,
    learningRate: 0.05,
    lambda: 0.01
  });
  const calibration = R419.fitWprPopulationCalibration({
    model,
    trainingRollouts,
    domainContract: domain,
    method: 'platt',
    trainingOptions: { epochs: 120, learningRate: 0.05, lambda: 0.01 }
  });
  const boundModel = R419.bindWprModelToPopulation({
    model,
    trainingRollouts,
    domainContract: domain,
    calibration
  });
  return { domain, trainingRollouts, model, calibration, boundModel };
}

const opponentA = Object.freeze({
  id: 'r558-opponent-aggressive',
  version: '1.0.0',
  configSha256: '6'.repeat(64)
});
const opponentB = Object.freeze({
  id: 'r558-opponent-defensive',
  version: '1.0.0',
  configSha256: '7'.repeat(64)
});
const boundA = makeBoundModel(opponentA.id, '6');
const boundB = makeBoundModel(opponentB.id, '7');
const boundV2 = makeBoundModel(opponentA.id, '6', true);
const boundV2B = makeBoundModel(opponentB.id, '7', true);

assert.equal(boundA.model.version, 6, 'R419 v1 must retain the existing WPR v6 model');
assert.equal(inference.validateWprModel(boundA.model).modelVersion, 6);
assert.equal(boundV2.model.version, 7, 'R419 v2 must train the full-identity-bound WPR v7 model');
assert.equal(inference.validateWprModel(boundV2.model).modelVersion, 7);
assert.equal(inference.validateWprModel(boundV2B.model).modelVersion, 7);
assert.equal(boundV2.domain.schema, 'veyra.wpr.population_domain.r419.v2');
assert.equal(boundV2.boundModel.schema, 'veyra.wpr.population_bound_model.r419.v2');
assert.equal(boundV2.boundModel.simulatorIdentitySha256, digest(simulatorIdentity));
assert.deepEqual(boundV2.model.simulatorIdentity, simulatorIdentity);
assert.equal(boundV2.model.simulatorIdentitySha256, digest(simulatorIdentity));
assert.equal(inference.validateWprModel(boundV2.model).simulatorIdentitySha256, digest(simulatorIdentity));
assert.equal(inference.verifyBoundWprModel(boundV2.boundModel).domain.identityBound, true);
assert.deepEqual(inference.verifyBoundWprModel(boundV2.boundModel).modelIdentity.simulatorIdentity, simulatorIdentity);

const tamperedV2Rows = makeRows(boundV2.domain);
tamperedV2Rows[0].simulatorIdentitySha256 = 'f'.repeat(64);
assert.throws(() => Learning.trainWpr({
  rollouts: tamperedV2Rows,
  featureNames: ['self_hp_fraction', 'opponent_pressure'],
  policyId: ownPolicy.id,
  policyVersion: ownPolicy.version,
  policyConfigSha256: ownPolicy.configSha256,
  epochs: 120,
  learningRate: 0.05,
  lambda: 0.01
}), error => error.code === 'SELFPLAY_SIMULATOR_IDENTITY_DIGEST_MISMATCH',
'WPR training must reject a rollout whose full simulator identity digest is forged');

const evaluationRowsV2 = makeRows(boundV2.domain).map(row => {
  const initialStateSnapshot = { ...row.initialStateSnapshot, evaluationHoldout: 'r419-v2-runtime-contract' };
  return {
    ...row,
    initialStateCluster: 'heldout-' + row.initialStateCluster,
    initialStateSnapshot,
    initialStateSha256: digest(initialStateSnapshot)
  };
});
const v2Evaluation = Learning.evaluateWpr({
  model: boundV2.model,
  rollouts: evaluationRowsV2
});
assert.equal(v2Evaluation.simulatorVersion, simulatorIdentity.version);
assert.equal(v2Evaluation.count, evaluationRowsV2.filter(row => row.outcome !== 'draw').length,
  'WPR v7 evaluation must consume independent-root rollouts carrying the same full simulator identity');
const mismatchedEvaluationRowsV2 = structuredClone(evaluationRowsV2);
mismatchedEvaluationRowsV2[0].simulatorIdentity = {
  ...simulatorIdentity,
  sourceSha256: 'f'.repeat(64)
};
mismatchedEvaluationRowsV2[0].simulatorIdentitySha256 =
  digest(mismatchedEvaluationRowsV2[0].simulatorIdentity);
assert.throws(() => Learning.evaluateWpr({
  model: boundV2.model,
  rollouts: mismatchedEvaluationRowsV2
}), error => error.code === 'SELFPLAY_SIMULATOR_IDENTITY_MISMATCH',
'WPR v7 evaluation must reject an independently valid but different simulator implementation');

assert.equal(inference.validateWprModel(boundA.model).modelSha256, boundA.model.modelSha256);
assert.equal(inference.verifyBoundWprModel(boundA.boundModel).domain.sha256,
  boundA.boundModel.populationContractSha256);

assert.throws(() => inference.verifyBoundWprModel({
  ...boundA.boundModel,
  calibrationBindingSha256: 'f'.repeat(64)
}), error => error.code === 'WPR_RUNTIME_POPULATION_BINDING_MISMATCH',
'R419 calibrationBindingSha256 must match the nested calibration artifact digest');

const decisionPointIdentity = Object.freeze({
  schema: 'veyra.strategic_move.decision_point_identity.r558.v1',
  actorId: 'r558-live-actor',
  side: 'ally',
  decisionCursor: { turnNo: 9, actionIndex: 1, eventOrder: 44 },
  rootStateSha256: digest({ root: 'r558-decision-root' }),
  candidateSetSha256: digest([
    { candidateHandle: 'candidate:0' },
    { candidateHandle: 'candidate:1' }
  ]),
  candidateCount: 2
});

function world(worldId, evidenceClass, hpFraction, opponentPressure) {
  return Object.freeze({
    worldId,
    worldStateSha256: digest({ worldId, hpFraction, opponentPressure }),
    evidenceClass,
    evidenceRef: 'fixture://r558/' + worldId,
    evidenceSha256: digest({ evidenceRef: 'fixture://r558/' + worldId }),
    beliefProviderIdentity: Object.freeze({
      id: 'r558-synthetic-actor-belief-provider',
      version: '1.0.0',
      configSha256: '8'.repeat(64),
      sourceSha256: '9'.repeat(64)
    }),
    knownnessSha256: digest({ knownFields: ['self_hp_fraction', 'opponent_pressure'] })
  });
}

const worldA = world('world-observed-high-hp', 'observed_context', 0.9, 0.1);
const worldB = world('world-inferred-low-hp', 'cross_source_inference', 0.3, 0.75);
const worlds = [worldA, worldB];
const beliefProviderIdentity = worldA.beliefProviderIdentity;

function makeContext(domain, opponentPolicyIdentity, worldIdentity) {
  const normalizedDomain = R419.validatePopulationDomain(domain);
  return {
    schema: 'veyra.wpr.decision_time_context.r558.v1',
    decisionPointIdentity,
    observationCursor: decisionPointIdentity.decisionCursor,
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false,
    populationContractSha256: normalizedDomain.sha256,
    matchMode: domain.matchMode,
    controllerCounts,
    startingAliveCounts,
    opponentPolicyIdentity,
    simulatorIdentity,
    worldIdentity
  };
}
let exchangeFeatureRowsDeliveredToProvider = 0;
function featureProvider(observation) {
  if (Array.isArray(observation.features)) {
    exchangeFeatureRowsDeliveredToProvider += observation.features.filter(row =>
      /^exchange(?:_|\\.)/.test(row.field) || row.temporalScope === 'this_exchange_only').length;
    return Object.fromEntries(observation.features.map(row => [row.field, row.value]));
  }
  return observation.features;
}
const evaluatorA = inference.createPopulationBoundWprEvaluator({
  boundModel: boundA.boundModel,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256,
  id: 'r558-wpr-evaluator-opponent-a'
});
const evaluatorB = inference.createPopulationBoundWprEvaluator({
  boundModel: boundB.boundModel,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256,
  id: 'r558-wpr-evaluator-opponent-b'
});
const evaluatorV2 = inference.createPopulationBoundWprEvaluator({
  boundModel: boundV2.boundModel,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256,
  id: 'r419-wpr-v7-identity-bound-evaluator'
});

// A real page can replace Array iteration before the WPR module is loaded.
// Reload the public module in that same realm, then exercise the bound-model
// verifier and evaluator constructor before restoring the exact page descriptor.
// This covers bootstrap and first-call behavior together, not only a preloaded
// module whose intrinsic snapshot predates the page mutation.
{
  const iteratorDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  const wprModulePath = require.resolve('../src/strategy/wpr_model_inference.js');
  const previouslyCachedModule = require.cache[wprModulePath];
  let pageIteratorCalls = 0;
  Object.defineProperty(Array.prototype, Symbol.iterator, {
    value() {
      pageIteratorCalls += 1;
      throw new Error('page replaced Array.prototype iterator before WPR module load');
    },
    enumerable: iteratorDescriptor.enumerable,
    configurable: iteratorDescriptor.configurable,
    writable: iteratorDescriptor.writable
  });
  delete require.cache[wprModulePath];
  try {
    const pageContextInference = global.__require('src/strategy/wpr_model_inference.js');
    const pageContextEvaluator = pageContextInference.createPopulationBoundWprEvaluator({
      boundModel: boundA.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256,
      id: 'r558-page-iterator-preloaded-evaluator'
    });
    assert.equal(typeof pageContextEvaluator.evaluate, 'function',
      'a fresh WPR module must construct a usable evaluator with the page iterator already replaced');
    assert.equal(pageIteratorCalls, 0,
      'WPR module bootstrap and bound-model verification must not dispatch the page Array iterator');
  } finally {
    Object.defineProperty(Array.prototype, Symbol.iterator, iteratorDescriptor);
    if (previouslyCachedModule) require.cache[wprModulePath] = previouslyCachedModule;
    else delete require.cache[wprModulePath];
  }
}

const observations = new Map([
  [worldA.worldId, {
    worldIdentity: worldA,
    decisionPointIdentity,
    features: { self_hp_fraction: 0.9, opponent_pressure: 0.1 }
  }],
  [worldB.worldId, {
    worldIdentity: worldB,
    decisionPointIdentity,
    features: { self_hp_fraction: 0.3, opponent_pressure: 0.75 }
  }]
]);
const v2Prediction = evaluatorV2.evaluate(
  observations.get(worldA.worldId),
  makeContext(boundV2.domain, opponentA, worldA)
);
assert.ok(v2Prediction.probability >= 0 && v2Prediction.probability <= 1);
assert.deepEqual(v2Prediction.simulatorIdentity, simulatorIdentity);
assert.equal(v2Prediction.simulatorIdentitySha256, digest(simulatorIdentity));
const tamperedV2Context = makeContext(boundV2.domain, opponentA, worldA);
tamperedV2Context.simulatorIdentity = {
  ...simulatorIdentity,
  sourceSha256: 'f'.repeat(64)
};
assert.throws(() => evaluatorV2.evaluate(
  observations.get(worldA.worldId), tamperedV2Context
), error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH',
'R419 v2 runtime must reject a same-version but different simulator implementation');
const tamperedV2Binding = structuredClone(boundV2.boundModel);
tamperedV2Binding.simulatorIdentity = {
  ...simulatorIdentity,
  configSha256: 'f'.repeat(64)
};
assert.throws(() => inference.verifyBoundWprModel(tamperedV2Binding),
  error => error.code === 'WPR_RUNTIME_POPULATION_BINDING_MISMATCH',
  'the v2 bound envelope must match its full simulator identity');
const v1WithIdentity = structuredClone(boundA.domain);
v1WithIdentity.simulatorIdentity = simulatorIdentity;
v1WithIdentity.simulatorIdentitySha256 = digest(simulatorIdentity);
assert.throws(() => inference.validatePopulationContract(v1WithIdentity),
  error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MISMATCH',
  'R419 v1 must not silently accept v2 simulator identity fields');
// The evaluator owns an immutable, verified copy of its model and calibration.
// Mutating the caller's original JSON objects after construction must not alter
// the prediction or invalidate the evaluator's prevalidated model identity.
const mutableBoundModel = structuredClone(boundA.boundModel);
const snapshotEvaluator = inference.createPopulationBoundWprEvaluator({
  boundModel: mutableBoundModel,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256,
  id: 'r558-immutable-model-snapshot'
});
const snapshotReferenceProbability = evaluatorA.evaluate(
  observations.get(worldA.worldId),
  makeContext(boundA.domain, opponentA, worldA)
).probability;
const initialSnapshotProbability = snapshotEvaluator.evaluate(
  observations.get(worldA.worldId),
  makeContext(boundA.domain, opponentA, worldA)
).probability;
assert.equal(initialSnapshotProbability, snapshotReferenceProbability);
mutableBoundModel.model.coefficients[0] += 10;
mutableBoundModel.calibrationBinding.calibration.coefficients.intercept += 10;
const afterCallerMutationProbability = snapshotEvaluator.evaluate(
  observations.get(worldA.worldId),
  makeContext(boundA.domain, opponentA, worldA)
).probability;
assert.equal(afterCallerMutationProbability, snapshotReferenceProbability,
  'model weights and calibration must be isolated after the evaluator validates its snapshot');


const accessorBoundModel = structuredClone(boundA.boundModel);
let modelGetterCalls = 0;
Object.defineProperty(accessorBoundModel.model, 'coefficients', {
  enumerable: true,
  configurable: true,
  get() {
    modelGetterCalls += 1;
    throw new Error('model getter must not run during snapshot');
  }
});
assert.throws(() => inference.createPopulationBoundWprEvaluator({
  boundModel: accessorBoundModel,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256
}), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID');
assert.equal(modelGetterCalls, 0,
  'model accessors must be rejected from descriptors without executing the getter');

const accessorCalibration = structuredClone(boundA.boundModel);
let calibrationGetterCalls = 0;
Object.defineProperty(accessorCalibration.calibrationBinding.calibration, 'coefficients', {
  enumerable: true,
  configurable: true,
  get() {
    calibrationGetterCalls += 1;
    throw new Error('calibration getter must not run during snapshot');
  }
});
assert.throws(() => inference.createPopulationBoundWprEvaluator({
  boundModel: accessorCalibration,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256
}), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID');
assert.equal(calibrationGetterCalls, 0,
  'calibration accessors must be rejected from descriptors without executing the getter');

const sparseModelArray = structuredClone(boundA.boundModel);
delete sparseModelArray.model.coefficients[0];
assert.throws(() => inference.createPopulationBoundWprEvaluator({
  boundModel: sparseModelArray,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256
}), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
'a sparse model array must fail closed');

const customArrayPrototype = structuredClone(boundA.boundModel);
Object.setPrototypeOf(customArrayPrototype.model.coefficients, Object.create(Array.prototype));
assert.throws(() => inference.createPopulationBoundWprEvaluator({
  boundModel: customArrayPrototype,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256
}), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
'a custom array prototype must fail closed');
 
// The per-container ceiling must not multiply across a nested caller graph.
// Each child Proxy stays below the local cap, but the aggregate own-data entry
// count exceeds the single snapshot budget. Stop before the final child is copied.
{
  const aggregateKeys = Array.from({ length: 50000 }, (_, index) => 'aggregate_' + index);
  const makeAggregateProxy = () => new Proxy(Object.create(null), {
    ownKeys() { return aggregateKeys; },
    getOwnPropertyDescriptor(_target, _key) {
      return { value: null, enumerable: true, configurable: true, writable: true };
    }
  });
  const aggregateOversizedGraph = [
    makeAggregateProxy(), makeAggregateProxy(), makeAggregateProxy()
  ];
  assert.throws(() => inference.createPopulationBoundWprEvaluator({
    boundModel: aggregateOversizedGraph,
    featureProvider,
    featureProviderIdentity: providerIdentity,
    featureProviderIdentitySha256: providerIdentitySha256
  }), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
  'a graph that exceeds the aggregate snapshot entry budget must fail before schema validation');
}

const excessiveDepthGraph = {};
let excessiveDepthCursor = excessiveDepthGraph;
for (let depth = 0; depth < 130; depth += 1) {
  const next = {};
  excessiveDepthCursor.next = next;
  excessiveDepthCursor = next;
}
assert.throws(() => inference.createPopulationBoundWprEvaluator({
  boundModel: excessiveDepthGraph,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256
}), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
'explicit maximum snapshot depth must reject deeply nested inputs before schema validation');


let proxyGetCalls = 0;
const getterTrappingProxy = new Proxy(structuredClone(boundA.boundModel), {
  get(target, key, receiver) {
    proxyGetCalls += 1;
    return Reflect.get(target, key, receiver);
  }
});
assert.doesNotThrow(() => inference.createPopulationBoundWprEvaluator({
  boundModel: getterTrappingProxy,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256
}));
assert.equal(proxyGetCalls, 0,
  'descriptor-only snapshotting must not invoke proxy property-get traps');

const reflectionTrappingProxy = new Proxy(structuredClone(boundA.boundModel), {
  ownKeys() {
    throw new Error('proxy ownKeys trap rejected');
  }
});

const hostileReflectionError = {};
let hostileErrorGetterCalls = 0;
Object.defineProperty(hostileReflectionError, 'code', {
  get() {
    hostileErrorGetterCalls += 1;
    throw new Error('snapshotter must not inspect a caller-thrown error');
  }
});
const hostileReflectionProxy = new Proxy(structuredClone(boundA.boundModel), {
  ownKeys() {
    throw hostileReflectionError;
  }
});
assert.throws(() => inference.createPopulationBoundWprEvaluator({
  boundModel: hostileReflectionProxy,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256
}), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
'hostile proxy reflection errors must be normalized without inspecting the thrown object');
assert.equal(hostileErrorGetterCalls, 0,
  'snapshot error normalization must not execute properties on a caller-thrown object');

// Proxy reflection can execute page code in this same realm. Poison an Array
// validator, an Array iterator, and Function#call together: no untrusted mutation
// may reach the snapshot's validation or the caller after it rejects the input.
{
  const poisonTargets = [
    { target: Array.prototype, key: 'some' },
    { target: Array.prototype, key: Symbol.iterator },
    { target: Array.prototype, key: 'constructor' },
    { target: Array, key: Symbol.species },
    { target: Function.prototype, key: 'call' },
    { target: RegExp.prototype, key: 'exec' }
  ];
  for (let index = 0; index < poisonTargets.length; index += 1) {
    poisonTargets[index].original = Object.getOwnPropertyDescriptor(
      poisonTargets[index].target, poisonTargets[index].key
    );
  }
  let poisonedIntrinsicCalls = 0;
  let snapshotError = null;
  const intrinsicPoisoningProxy = new Proxy(structuredClone(boundA.boundModel), {
    ownKeys(target) {
      for (let index = 0; index < poisonTargets.length; index += 1) {
        const entry = poisonTargets[index];
        Object.defineProperty(entry.target, entry.key, {
          value() {
            poisonedIntrinsicCalls += 1;
            throw new Error('poisoned same-realm intrinsic must never run');
          },
          enumerable: entry.original.enumerable,
          configurable: entry.original.configurable,
          writable: entry.original.writable === undefined ? true : entry.original.writable
        });
      }
      return Reflect.ownKeys(target);
    }
  });
  try {
    inference.createPopulationBoundWprEvaluator({
      boundModel: intrinsicPoisoningProxy,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    });
  } catch (error) {
    snapshotError = error;
  } finally {
    for (let index = 0; index < poisonTargets.length; index += 1) {
      const entry = poisonTargets[index];
      Object.defineProperty(entry.target, entry.key, entry.original);
    }
  }
  assert.equal(snapshotError?.code, 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
    'intrinsic mutation during caller-owned reflection must fail closed at the snapshot boundary');
  assert.equal(poisonedIntrinsicCalls, 0,
    'the snapshot and its error path must not dispatch through poisoned Array or Function intrinsics');
}

// WPR must not depend on iterator-prototype next methods either. Poisoning
// those methods during caller reflection must not change model validation or
// invoke the replacements: all WPR traversal is indexed after the snapshot.
{
  const iteratorTargets = [
    { target: Object.getPrototypeOf([][Symbol.iterator]()), key: 'next' },
    { target: Object.getPrototypeOf(new Map().values()), key: 'next' },
    { target: Object.getPrototypeOf(new Set().values()), key: 'next' }
  ];
  for (let index = 0; index < iteratorTargets.length; index += 1) {
    iteratorTargets[index].original = Object.getOwnPropertyDescriptor(
      iteratorTargets[index].target, iteratorTargets[index].key
    );
  }
  let poisonedIteratorCalls = 0;
  let iteratorEvaluator = null;
  const iteratorPoisoningProxy = new Proxy(structuredClone(boundA.boundModel), {
    ownKeys(target) {
      for (let index = 0; index < iteratorTargets.length; index += 1) {
        const entry = iteratorTargets[index];
        Object.defineProperty(entry.target, entry.key, {
          value() {
            poisonedIteratorCalls += 1;
            throw new Error('poisoned iterator next must not be dispatched');
          },
          enumerable: entry.original.enumerable,
          configurable: entry.original.configurable,
          writable: entry.original.writable
        });
      }
      return Reflect.ownKeys(target);
    }
  });
  try {
    iteratorEvaluator = inference.createPopulationBoundWprEvaluator({
      boundModel: iteratorPoisoningProxy,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    });
  } finally {
    for (let index = 0; index < iteratorTargets.length; index += 1) {
      const entry = iteratorTargets[index];
      Object.defineProperty(entry.target, entry.key, entry.original);
    }
  }
  assert.ok(iteratorEvaluator, 'the WPR consumer must work without Array/Map/Set iterator traversal');
  assert.equal(poisonedIteratorCalls, 0,
    'indexed WPR snapshot and validator paths must not dispatch through iterator next replacements');
}

// The R558 grid validator uses Map#size after snapshotting. Protect that
// native accessor descriptor against a Proxy callback replacing its getter.
{
  const originalSize = Object.getOwnPropertyDescriptor(Map.prototype, 'size');
  let poisonedSizeGetterCalls = 0;
  let snapshotError = null;
  const mapSizePoisoningProxy = new Proxy(structuredClone(boundA.boundModel), {
    ownKeys(target) {
      Object.defineProperty(Map.prototype, 'size', {
        get() {
          poisonedSizeGetterCalls += 1;
          throw new Error('poisoned Map.prototype.size getter must never run');
        },
        enumerable: originalSize.enumerable,
        configurable: originalSize.configurable
      });
      return Reflect.ownKeys(target);
    }
  });
  try {
    inference.createPopulationBoundWprEvaluator({
      boundModel: mapSizePoisoningProxy,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    });
  } catch (error) {
    snapshotError = error;
  } finally {
    Object.defineProperty(Map.prototype, 'size', originalSize);
  }
  assert.equal(snapshotError?.code, 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
    'a Proxy-time Map size accessor replacement must fail closed at the snapshot boundary');
  assert.equal(poisonedSizeGetterCalls, 0,
    'downstream world-grid validation must never dispatch through a poisoned Map size getter');
}

let providerOutputGetterCalls = 0;
const accessorOutputProvider = (observation, context) => {
  const output = { ...featureProvider(observation, context) };
  Object.defineProperty(output, 'hostile_provider_output', {
    enumerable: true,
    configurable: true,
    get() {
      providerOutputGetterCalls += 1;
      throw new Error('provider output getter must not execute');
    }
  });
  return output;
};
const accessorOutputEvaluator = inference.createPopulationBoundWprEvaluator({
  boundModel: boundA.boundModel,
  featureProvider: accessorOutputProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256,
  id: 'r558-provider-output-own-data-only'
});
assert.throws(() => accessorOutputEvaluator.evaluate(
  observations.get(worldA.worldId),
  makeContext(boundA.domain, opponentA, worldA)
), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
'provider output accessors must fail closed before feature validation');
assert.equal(providerOutputGetterCalls, 0,
  'descriptor-only provider output snapshotting must not execute accessor getters');

const customIteratorArray = structuredClone(boundA.boundModel);
Object.defineProperty(customIteratorArray.model.coefficients, Symbol.iterator, {
  configurable: true,
  value() {
    throw new Error('custom iterator must never execute');
  }
});
assert.throws(() => inference.createPopulationBoundWprEvaluator({
  boundModel: customIteratorArray,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256
}), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
'array symbol/custom-iterator properties must be rejected from own-key inspection');
assert.throws(() => inference.createPopulationBoundWprEvaluator({
  boundModel: reflectionTrappingProxy,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256
}), error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
'proxy reflection failures must become a stable WPR input error');


const predictionRows = [];
for (const stateWorld of worlds) {
  const predictionA = evaluatorA.evaluate(observations.get(stateWorld.worldId),
    makeContext(boundA.domain, opponentA, stateWorld));
  const predictionB = evaluatorB.evaluate(observations.get(stateWorld.worldId),
    makeContext(boundB.domain, opponentB, stateWorld));
  predictionRows.push({ worldId: stateWorld.worldId, opponentPolicyIdentity: opponentA, prediction: predictionA });
  predictionRows.push({ worldId: stateWorld.worldId, opponentPolicyIdentity: opponentB, prediction: predictionB });
}

// Exact numerical compatibility with the maintained R419 population evaluator.
const canonicalEvaluatorA = R419.createWprPopulationEvaluator({
  boundModel: boundA.boundModel,
  featureProvider,
  id: 'canonical-r419-reference'
});
const canonicalPrediction = canonicalEvaluatorA.evaluate(
  observations.get(worldA.worldId),
  {
    controllerCounts,
    startingAliveCounts,
    populationContractSha256: boundA.boundModel.populationContractSha256,
    matchMode: '1v1'
  }
);
assert.equal(predictionRows[0].prediction.probability, canonicalPrediction.probability);
assert.equal(predictionRows[0].prediction.rawProbability,
  Learning.predictWpr(boundA.model, observations.get(worldA.worldId).features));
assert.equal(predictionRows.every(row => row.prediction.qualification
  === 'conditional_population_bound_prediction_not_a_model_qualification_or_live_winrate'), true);

const matrix = inference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity,
  stateWorlds: worlds,
  opponentPolicies: [opponentA, opponentB],
  predictions: predictionRows
});
assert.equal(matrix.status, 'complete_conditional_world_matrix');
assert.equal(matrix.expectedCellCount, 4);
assert.equal(matrix.completedCellCount, 4);
assert.equal(matrix.probabilitiesAssigned, false);
assert.equal(matrix.worldLikelihoodsAssigned, false);
assert.equal(matrix.weightedProbability, null);
assert.equal(matrix.predictions.length, 4);
assert.equal(matrix.perWorld.length, 2);
assert.equal(matrix.liveSubmissionAuthorized, false);
assert.ok(matrix.probabilityRange.min >= 0 && matrix.probabilityRange.max <= 1);

// A single fully enumerated state/policy cell remains a valid conditional
// forecast. The output must not imply world likelihoods or a weighted result.
const knownSubsetMatrix = inference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity,
  stateWorlds: [worldA],
  opponentPolicies: [opponentA],
  predictions: [predictionRows[0]]
});
assert.equal(knownSubsetMatrix.status, 'complete_conditional_world_matrix');
assert.equal(knownSubsetMatrix.expectedCellCount, 1);
assert.equal(knownSubsetMatrix.completedCellCount, 1);
assert.equal(knownSubsetMatrix.stateWorldCount, 1);
assert.equal(knownSubsetMatrix.opponentPolicyCount, 1);
assert.equal(knownSubsetMatrix.probabilitiesAssigned, false);
assert.equal(knownSubsetMatrix.worldLikelihoodsAssigned, false);
assert.equal(knownSubsetMatrix.weightedProbability, null);
assert.equal(knownSubsetMatrix.predictions.length, 1);
assert.equal(knownSubsetMatrix.liveSubmissionAuthorized, false);

// The feature payload itself must be bound to the declared state world
// and exclusive decision point, not merely accompanied by side metadata.
assert.throws(() => evaluatorA.evaluate({
  worldIdentity: worldB,
  decisionPointIdentity,
  features: observations.get(worldA.worldId).features
}, makeContext(boundA.domain, opponentA, worldA)),
error => error.code === 'WPR_RUNTIME_OBSERVATION_PROVENANCE_MISMATCH');

assert.throws(() => evaluatorA.evaluate({
  worldIdentity: worldA,
  decisionPointIdentity: { ...decisionPointIdentity, candidateSetSha256: digest({ another: 'candidate-set' }) },
  features: observations.get(worldA.worldId).features
}, makeContext(boundA.domain, opponentA, worldA)),
error => error.code === 'WPR_RUNTIME_OBSERVATION_PROVENANCE_MISMATCH');

// A caller cannot replace the actor/decision cutoff with a post-action snapshot.
assert.throws(() => evaluatorA.evaluate(observations.get(worldA.worldId), {
  ...makeContext(boundA.domain, opponentA, worldA),
  postDecisionOutcomeIncluded: true
}), error => error.code === 'WPR_RUNTIME_SCHEMA_INVALID'
  || error.code === 'WPR_RUNTIME_DECISION_CUTOFF_INVALID');

// The cursor is exclusive: any later event/order is a different decision.
assert.throws(() => evaluatorA.evaluate(observations.get(worldA.worldId), {
  ...makeContext(boundA.domain, opponentA, worldA),
  observationCursor: { ...decisionPointIdentity.decisionCursor, eventOrder: 45 }
}), error => error.code === 'WPR_RUNTIME_DECISION_CURSOR_MISMATCH');

// Runtime feature provider identity must be the exact trained provider.
assert.throws(() => inference.createPopulationBoundWprEvaluator({
  boundModel: boundA.boundModel,
  featureProvider,
  featureProviderIdentity: { ...providerIdentity, sourceSha256: 'a'.repeat(64) },
  featureProviderIdentitySha256: providerIdentitySha256
}), error => error.code === 'WPR_RUNTIME_FEATURE_PROVIDER_DIGEST_MISMATCH'
  || error.code === 'WPR_RUNTIME_FEATURE_PROVIDER_MISMATCH');

// Every world-policy cell must be present exactly once.
assert.throws(() => inference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity,
  stateWorlds: worlds,
  opponentPolicies: [opponentA, opponentB],
  predictions: predictionRows.slice(1)
}), error => error.code === 'WPR_RUNTIME_WORLD_GRID_INCOMPLETE');

// Extra fields (such as invented world weights) are not accepted in the matrix.
assert.throws(() => inference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity,
  stateWorlds: worlds,
  opponentPolicies: [opponentA, opponentB],
  predictions: predictionRows.map((row, index) => index === 0
    ? { ...row, worldProbability: 0.8 } : row)
}), error => error.code === 'WPR_RUNTIME_SCHEMA_INVALID');



const beliefProjection = {
  // This fixture models the accepted R558 v1.11 WPR schema. The current
  // R246 provider v1.12 projection remains WPR-unready until an authenticated
  // exclusive action cursor exists; its rejection is tested below.
  schema: 'veyra.opponent_runtime_state_features.v1.11.0',
  provider: beliefProviderIdentity,
  decisionPointIdentity,
  decisionPointReady: true,
  wprReady: true,
  decisionCursor: decisionPointIdentity.decisionCursor,
  decisionCursorSha256: digest(decisionPointIdentity.decisionCursor),
  coverage: {
    worldCount: worlds.length,
    theoreticalWorldCount: worlds.length,
    worldsComplete: true,
    worldEnumerationStatus: 'complete_enumeration',
    worldsOmitted: 0
  },
  worldObservations: worlds.map((world, index) => {
    const observation = observations.get(world.worldId);
    const knownnessMap = {
      knownFields: ['self_hp_fraction', 'opponent_pressure']
    };
    return {
      schema: 'veyra.opponent_runtime_state.world_observation.r558.v1',
      worldIdentity: world,
      decisionPointIdentity,
      observationCursor: decisionPointIdentity.decisionCursor,
      featureCutoff: 'pre_action_exclusive',
      postDecisionOutcomeIncluded: false,
      knownnessMap,
      knownnessSha256: digest(knownnessMap),
      features: [
        {
          field: 'self_hp_fraction',
          value: observation.features.self_hp_fraction,
          knownness: 'observed_value',
          evidenceClass: 'observed_context',
          temporalScope: 'current_decision_state'
        },
        {
          field: 'opponent_pressure',
          value: observation.features.opponent_pressure,
          knownness: 'observed_value',
          evidenceClass: 'observed_context',
          temporalScope: 'current_decision_state'
        }
      ]
    };
  })
};
const projectedMatrix = inference.evaluateWprBeliefProjection({
  featureProjection: beliefProjection,
  modelBundles: [
    {
      id: 'projected-opponent-a',
      boundModel: boundA.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'projected-opponent-b',
      boundModel: boundB.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
});
assert.equal(projectedMatrix.expectedCellCount, 4);
assert.equal(projectedMatrix.completedCellCount, 4);
assert.equal(projectedMatrix.stateWorldCount, 2);
assert.equal(projectedMatrix.opponentPolicyCount, 2);
assert.equal(projectedMatrix.worldInventory.complete, true);
assert.equal(projectedMatrix.worldInventory.generatedWorldCount, 2);
assert.equal(projectedMatrix.beliefProviderIdentity.id, beliefProviderIdentity.id);
assert.equal(projectedMatrix.probabilityRange.min, matrix.probabilityRange.min);
assert.equal(projectedMatrix.probabilityRange.max, matrix.probabilityRange.max);
assert.equal(projectedMatrix.simulatorTrainingBinding.modelVersion, 6);
assert.equal(projectedMatrix.simulatorTrainingBinding.trainingBoundField, 'simulatorVersion');
assert.deepEqual(projectedMatrix.simulatorTrainingBinding.runtimeDescriptorFieldsCompared,
  ['version'],
  'v6 reports only the simulator version actually bound to the training artifact');
assert.equal(projectedMatrix.simulatorTrainingBinding.exactSimulatorSourceIdentityBoundToTraining, false);
assert.equal(projectedMatrix.qualification,
  'not_qualified_without_source_bound_simulator_training_identity_and_independent_wpr_match_quality_validation');

// Legacy v6 binds only simulatorVersion. A same-version runtime may have a
// different source/config identity; v6 must remain usable while clearly
// reporting that the exact training source identity is not bound.
const legacyRuntimeSimulatorIdentity = {
  ...simulatorIdentity,
  id: 'r558-synthetic-legacy-runtime',
  configSha256: 'a'.repeat(64),
  sourceSha256: 'b'.repeat(64)
};
const legacyV6RuntimeMatrix = inference.evaluateWprBeliefProjection({
  featureProjection: beliefProjection,
  modelBundles: [
    {
      id: 'projected-v6-legacy-runtime-a',
      boundModel: boundA.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'projected-v6-legacy-runtime-b',
      boundModel: boundB.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity: legacyRuntimeSimulatorIdentity
});
assert.equal(legacyV6RuntimeMatrix.completedCellCount, 4);
assert.deepEqual(legacyV6RuntimeMatrix.simulatorIdentity, legacyRuntimeSimulatorIdentity);
assert.equal(legacyV6RuntimeMatrix.simulatorTrainingBinding.modelVersion, 6);
assert.equal(legacyV6RuntimeMatrix.simulatorTrainingBinding.trainingBoundField, 'simulatorVersion');
assert.deepEqual(legacyV6RuntimeMatrix.simulatorTrainingBinding.runtimeDescriptorFieldsCompared,
  ['version'],
  'same-version legacy v6 runtimes may differ in source/config without a false training-binding claim');
assert.equal(legacyV6RuntimeMatrix.simulatorTrainingBinding.exactSimulatorSourceIdentityBoundToTraining, false);

// R419 v7 must carry the full simulator binding through the multi-policy
// belief adapter, not merely through each evaluator's eventual cell check.
let v7ProviderCalls = 0;
const v7FeatureProvider = (observation, context) => {
  v7ProviderCalls += 1;
  return featureProvider(observation, context);
};
const v7ModelBundles = [
  {
    id: 'projected-v7-opponent-a',
    boundModel: boundV2.boundModel,
    featureProvider: v7FeatureProvider,
    featureProviderIdentity: providerIdentity,
    featureProviderIdentitySha256: providerIdentitySha256
  },
  {
    id: 'projected-v7-opponent-b',
    boundModel: boundV2B.boundModel,
    featureProvider: v7FeatureProvider,
    featureProviderIdentity: providerIdentity,
    featureProviderIdentitySha256: providerIdentitySha256
  }
];
const v7ProjectionSession = inference.createWprBeliefProjectionEvaluator({
  modelBundles: v7ModelBundles,
  simulatorIdentity
});
const v7ProjectionMatrix = v7ProjectionSession.evaluate(beliefProjection);
assert.equal(v7ProjectionMatrix.expectedCellCount, 4);
assert.equal(v7ProjectionMatrix.completedCellCount, 4);
assert.equal(v7ProjectionMatrix.simulatorTrainingBinding.modelVersion, 7);
assert.equal(v7ProjectionMatrix.simulatorTrainingBinding.trainingBoundField, 'simulatorIdentity');
assert.deepEqual(v7ProjectionMatrix.simulatorTrainingBinding.runtimeDescriptorFieldsCompared,
  ['id', 'version', 'configSha256', 'sourceSha256']);
assert.equal(v7ProjectionMatrix.simulatorTrainingBinding.exactSimulatorSourceIdentityBoundToTraining, true);
assert.equal(v7ProjectionMatrix.simulatorTrainingBinding.simulatorIdentitySha256, digest(simulatorIdentity));
assert.equal(v7ProjectionMatrix.qualification,
  'not_qualified_without_independent_wpr_match_quality_validation');
assert.equal(v7ProviderCalls, worlds.length,
  'the exact shared feature provider runs once per world after all v7 simulator identities validate');

// A same-version runtime with a different source digest must be rejected by
// adapter preparation before any caller-supplied feature-provider callback.
const wrongSourceSimulatorIdentity = {
  ...simulatorIdentity,
  sourceSha256: 'f'.repeat(64)
};
assert.throws(() => inference.createWprBeliefProjectionEvaluator({
  modelBundles: v7ModelBundles,
  simulatorIdentity: wrongSourceSimulatorIdentity
}), error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH',
'v7 belief adapter must reject a same-version but different simulator source before provider execution');
assert.equal(v7ProviderCalls, worlds.length,
  'rejected v7 simulator identity must not invoke the feature provider');

// A matrix may not mix version-only v6 models with full-identity v7 models;
// otherwise the aggregate binding strength would be ambiguous.
assert.throws(() => inference.createWprBeliefProjectionEvaluator({
  modelBundles: [
    v7ModelBundles[0],
    {
      id: 'projected-v6-opponent-b',
      boundModel: boundB.boundModel,
      featureProvider: v7FeatureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MIXED',
'multi-policy WPR must reject mixed simulator identity-binding generations');


let sharedProviderCalls = 0;
let providerMutationBlocks = 0;
const mutationAttemptingProvider = (observation, context) => {
  sharedProviderCalls += 1;
  assert.equal(Object.isFrozen(observation), true);
  assert.equal(Object.isFrozen(observation.features), true);
  assert.equal(Object.isFrozen(context), true);
  try {
    observation.features.push({ field: 'caller_mutation', value: 999 });
  } catch (_) {
    providerMutationBlocks += 1;
  }
  try {
    context.matchMode = '5v5';
  } catch (_) {
    providerMutationBlocks += 1;
  }
  return featureProvider(observation, context);
};
const originalFeatureRowCount = beliefProjection.worldObservations[0].features.length;
const sharedProviderMatrix = inference.evaluateWprBeliefProjection({
  featureProjection: beliefProjection,
  modelBundles: [
    {
      id: 'shared-provider-opponent-a',
      boundModel: boundA.boundModel,
      featureProvider: mutationAttemptingProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'shared-provider-opponent-b',
      boundModel: boundB.boundModel,
      featureProvider: mutationAttemptingProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
});
assert.equal(sharedProviderMatrix.completedCellCount, 4);
assert.equal(sharedProviderCalls, worlds.length,
  'one exact provider implementation must extract features once per world, not once per policy cell');
assert.equal(providerMutationBlocks, worlds.length * 2,
  'the provider must receive immutable copies of observation and common population context');
assert.equal(beliefProjection.worldObservations[0].features.length, originalFeatureRowCount,
  'provider mutation attempts must not alter the caller-owned feature projection');

const distinctProviderImplementation = (observation, context) => featureProvider(observation, context);
assert.throws(() => inference.createWprBeliefProjectionEvaluator({
  modelBundles: [
    {
      id: 'distinct-provider-opponent-a',
      boundModel: boundA.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'distinct-provider-opponent-b',
      boundModel: boundB.boundModel,
      featureProvider: distinctProviderImplementation,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_FEATURE_PROVIDER_IMPLEMENTATION_MIXED',
'equal descriptors alone must not disguise two different runtime provider implementations');


// A reusable world evaluator snapshots all policy-bound model/calibration
// bundles once, then reuses those verified evaluators across decision frames.
// It still validates the entire incoming belief projection on every call.
const mutableSessionBoundModel = structuredClone(boundA.boundModel);
const projectionSession = inference.createWprBeliefProjectionEvaluator({
  modelBundles: [
    {
      id: 'session-opponent-a',
      boundModel: mutableSessionBoundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'session-opponent-b',
      boundModel: boundB.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
});
assert.equal(projectionSession.schema,
  'veyra.wpr.population_bound_world_evaluator_session.r558.v1');
assert.equal(projectionSession.modelBundleCount, 2);
const sessionPredictionBeforeMutation = projectionSession.evaluate(beliefProjection);
assert.equal(sessionPredictionBeforeMutation.expectedCellCount, 4);
assert.deepEqual(sessionPredictionBeforeMutation.predictions, projectedMatrix.predictions);
mutableSessionBoundModel.model.coefficients[0] += 10;
mutableSessionBoundModel.calibrationBinding.calibration.coefficients.intercept += 10;
const sessionPredictionAfterMutation = projectionSession.evaluate(beliefProjection);
assert.deepEqual(sessionPredictionAfterMutation.predictions, sessionPredictionBeforeMutation.predictions,
  'a prepared session must isolate every bound model/calibration snapshot from caller mutation');
assert.equal(sessionPredictionAfterMutation.probabilityRange.min,
  sessionPredictionBeforeMutation.probabilityRange.min);
assert.equal(sessionPredictionAfterMutation.probabilityRange.max,
  sessionPredictionBeforeMutation.probabilityRange.max);

assert.throws(() => inference.evaluateWprBeliefProjection({
  featureProjection: { ...beliefProjection, decisionPointReady: false },
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY');

// The current R246 projection exposes public runtime-state features, but it
// still has no authenticated exclusive decision cursor and remains WPR-unready.
assert.throws(() => inference.evaluateWprBeliefProjection({
  featureProjection: {
    ...beliefProjection,
    schema: CurrentBeliefProvider.FEATURE_SCHEMA,
    decisionPointReady: false,
    wprReady: false,
    decisionPointIdentity: null,
    worldObservations: []
  },
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY');

// Version admission stays exact: retired v1.4/v1.10 and not-yet-integrated
// future projections cannot borrow the current v1.12 decision-time contract.
for (const unsupportedSchema of [
  'veyra.opponent_runtime_state_features.v1.4.0',
  'veyra.opponent_runtime_state_features.v1.10.0',
  'veyra.opponent_runtime_state_features.v1.12.0'
]) {
  assert.throws(() => inference.evaluateWprBeliefProjection({
    featureProjection: { ...beliefProjection, schema: unsupportedSchema },
    modelBundles: [
      { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
      { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
    ],
    simulatorIdentity
  }), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
  'unsupported WPR feature schema must remain rejected: ' + unsupportedSchema);
}

const tamperedKnownness = structuredClone(beliefProjection);
tamperedKnownness.worldObservations[0].knownnessMap.extraLatentField = 'unknown';
assert.throws(() => inference.evaluateWprBeliefProjection({
  featureProjection: tamperedKnownness,
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_KNOWNNESS_DIGEST_MISMATCH');

const exchangeLeak = structuredClone(beliefProjection);
exchangeLeak.worldObservations[0].features.push({
  field: 'exchange.damage_formula_value',
  value: 123,
  knownness: 'observed_value',
  evidenceClass: 'observed_context',
  temporalScope: 'this_exchange_only'
});
const exchangeLeakResult = inference.evaluateWprBeliefProjection({
  featureProjection: exchangeLeak,
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
});
assert.equal(exchangeLeakResult.decisionEligibility.exchangeScopedFeatureRowsExcluded, 1);
assert.equal(exchangeLeakResult.decisionEligibility.exchangeScopedFeatureRowsIncludedInPredictions, false);
assert.equal(exchangeFeatureRowsDeliveredToProvider, 0,
  'diagnostic exchange-scoped fields must be stripped before invoking any model feature provider');

const partialWorldInventory = structuredClone(beliefProjection);
partialWorldInventory.coverage = {
  worldCount: 2,
  theoreticalWorldCount: 3,
  worldsComplete: false,
  worldEnumerationStatus: 'incomplete_product_not_enumerated',
  worldsOmitted: 1
};
const partialMatrix = inference.evaluateWprBeliefProjection({
  featureProjection: partialWorldInventory,
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
});
assert.equal(partialMatrix.worldPolicyGridComplete, true);
assert.equal(partialMatrix.worldInventory.complete, false,
  'a complete policy grid over enumerated worlds must not imply complete state-world enumeration');
const inconsistentWorldInventory = structuredClone(partialWorldInventory);
inconsistentWorldInventory.coverage.worldsOmitted = 0;
assert.throws(() => inference.evaluateWprBeliefProjection({
  featureProjection: inconsistentWorldInventory,
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_WORLD_COVERAGE_INVALID',
'world inventory omission count must reconcile to the theoretical and emitted world counts');

assert.throws(() => inference.evaluateWprBeliefProjection({
  featureProjection: beliefProjection,
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_POLICY_DUPLICATE');

assert.throws(() => inference.evaluateWprBeliefProjection({
  featureProjection: beliefProjection,
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity,
  maxWorldPolicyCells: 3
}), error => error.code === 'WPR_RUNTIME_WORLD_WORKLOAD_EXCEEDED');

// Exercise the full declared 32-world × 8-opponent-policy budget. The fixture
// is synthetic; this measures only the maintained browser-portable WPR consumer
// on the CI Node host and does not qualify live latency or model quality.
const scaleBoundModels = [boundA, boundB];
const scaleConfigChars = ['8', '9', 'a', 'b', 'c', 'd'];
for (let index = 0; index < scaleConfigChars.length; index++) {
  const policyIndex = index + 2;
  scaleBoundModels.push(makeBoundModel(
    'r558-scale-opponent-policy-' + policyIndex,
    scaleConfigChars[index]
  ));
}
const scaleEvidenceClasses = [
  'observed_context', 'cross_source_inference',
  'historical_inference', 'simulator_assumption'
];
const scaleWorldObservations = [];
for (let index = 0; index < 32; index++) {
  const hpFraction = 0.25 + (index % 8) * 0.09;
  const opponentPressure = 0.75 - (index % 8) * 0.08;
  const worldIdentity = world(
    'r558-scale-world-' + String(index).padStart(2, '0'),
    scaleEvidenceClasses[index % scaleEvidenceClasses.length],
    hpFraction,
    opponentPressure
  );
  const knownnessMap = {
    knownFields: ['self_hp_fraction', 'opponent_pressure']
  };
  scaleWorldObservations.push({
    schema: 'veyra.opponent_runtime_state.world_observation.r558.v1',
    worldIdentity,
    decisionPointIdentity,
    observationCursor: decisionPointIdentity.decisionCursor,
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false,
    knownnessMap,
    knownnessSha256: digest(knownnessMap),
    features: [
      {
        field: 'self_hp_fraction',
        value: hpFraction,
        knownness: 'observed_value',
        evidenceClass: worldIdentity.evidenceClass,
        temporalScope: 'current_decision_state'
      },
      {
        field: 'opponent_pressure',
        value: opponentPressure,
        knownness: 'observed_value',
        evidenceClass: worldIdentity.evidenceClass,
        temporalScope: 'current_decision_state'
      }
    ]
  });
}
const scaleProjection = {
  schema: 'veyra.opponent_runtime_state_features.v1.11.0',
  provider: beliefProviderIdentity,
  decisionPointIdentity,
  decisionPointReady: true,
  wprReady: true,
  decisionCursor: decisionPointIdentity.decisionCursor,
  decisionCursorSha256: digest(decisionPointIdentity.decisionCursor),
  coverage: {
    worldCount: scaleWorldObservations.length,
    theoreticalWorldCount: scaleWorldObservations.length,
    worldsComplete: true,
    worldEnumerationStatus: 'complete_enumeration',
    worldsOmitted: 0
  },
  worldObservations: scaleWorldObservations
};
const scaleWorkload = {
  featureProjection: scaleProjection,
  modelBundles: scaleBoundModels.map((bound, index) => ({
    id: 'r558-scale-wpr-evaluator-' + index,
    boundModel: bound.boundModel,
    featureProvider,
    featureProviderIdentity: providerIdentity,
    featureProviderIdentitySha256: providerIdentitySha256
  })),
  simulatorIdentity
};
const sessionPreparationStart = process.hrtime.bigint();
const scaleSession = inference.createWprBeliefProjectionEvaluator({
  modelBundles: scaleWorkload.modelBundles,
  simulatorIdentity,
  maxWorldPolicyCells: 256
});
const sessionPreparationMs = Number(process.hrtime.bigint() - sessionPreparationStart) / 1e6;
const coldCallStart = process.hrtime.bigint();
const coldCallResult = inference.evaluateWprBeliefProjection(scaleWorkload);
const coldOneShotLatencyMs = Number(process.hrtime.bigint() - coldCallStart) / 1e6;
const sessionParityResult = scaleSession.evaluate(scaleProjection);
assert.deepEqual(sessionParityResult.predictions, coldCallResult.predictions,
  'prepared-session predictions must exactly match one-shot population-bound evaluation');

const scaleLatenciesMs = [];
const scaleCpuStart = process.cpuUsage();
const scaleMemoryStart = process.memoryUsage();
const scaleWallStart = process.hrtime.bigint();
for (let attempt = 0; attempt < 55; attempt++) {
  const started = process.hrtime.bigint();
  const result = scaleSession.evaluate(scaleProjection);
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  assert.equal(result.expectedCellCount, 256);
  assert.equal(result.completedCellCount, 256);
  assert.equal(result.worldPolicyGridComplete, true);
  assert.equal(result.probabilitiesAssigned, false);
  assert.equal(result.worldLikelihoodsAssigned, false);
  assert.equal(result.weightedProbability, null);
  assert.equal(result.predictions.length, 256);
  if (attempt >= 5) scaleLatenciesMs.push(elapsedMs);
}
const scaleWallMs = Number(process.hrtime.bigint() - scaleWallStart) / 1e6;
const scaleCpu = process.cpuUsage(scaleCpuStart);
const scaleMemoryEnd = process.memoryUsage();
function nearestRankPercentile(values, fraction) {
  const sorted = values.slice().sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)];
}
const scaleTotalCells = 256 * scaleLatenciesMs.length;
const scaleTotalMeasuredMs = scaleLatenciesMs.reduce((sum, value) => sum + value, 0);
const scaleBenchmark = {
  evidenceClass: 'synthetic_development_host_only',
  qualification: 'not_qualified',
  worlds: 32,
  opponentPolicies: 8,
  expectedCellsPerRun: 256,
  completedCellsPerRun: 256,
  warmupRepetitions: 5,
  measuredRepetitions: scaleLatenciesMs.length,
  sessionPreparationMs,
  coldOneShotLatencyMs,
  steadyStateSessionLatencyMs: {
    p50: nearestRankPercentile(scaleLatenciesMs, 0.50),
    p95: nearestRankPercentile(scaleLatenciesMs, 0.95),
    p99: nearestRankPercentile(scaleLatenciesMs, 0.99),
    mean: scaleTotalMeasuredMs / scaleLatenciesMs.length
  },
  throughputCellsPerSecond: scaleTotalCells / (scaleTotalMeasuredMs / 1000),
  cpuMsIncludingWarmup: (scaleCpu.user + scaleCpu.system) / 1000,
  rssBytesAfter: scaleMemoryEnd.rss,
  heapUsedDeltaBytes: scaleMemoryEnd.heapUsed - scaleMemoryStart.heapUsed,
  totalHarnessWallMs: scaleWallMs,
  simulatorSourceTrainingBound: false,
  worldProbabilitiesAssigned: false,
  weightedExpectationsAssigned: false
};
assert.ok(scaleLatenciesMs.every(value => Number.isFinite(value) && value > 0));
console.log('WPR synthetic max-grid reusable-session development benchmark: ' + JSON.stringify(scaleBenchmark));

console.log('WPR R558 runtime inference passed: exact R419 model/population/calibration/provider binding, exclusive decision-time cursor, #823 world provenance, R419 probability parity, complete #823-world × #824-policy matrix and probability-free conditional ranges (synthetic fixtures only; no WPR qualification).');
