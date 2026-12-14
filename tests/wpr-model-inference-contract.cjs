'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.nativeRequire = require;
global.__nativeRequire = require;

const assert = require('node:assert/strict');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const R419 = require('../training/wpr/engine_selfplay_wpr_population.js');
const inference = global.__require('src/strategy/wpr_model_inference.js');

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

function makeDomain(opponentId, configChar) {
  return {
    schema: 'veyra.wpr.population_domain.r419.v1',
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

function makeBoundModel(opponentId, configChar) {
  const domain = makeDomain(opponentId, configChar);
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
  schema: 'veyra.opponent_runtime_state_features.v1.4.0',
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
assert.equal(projectedMatrix.simulatorTrainingBinding.trainingBoundField, 'simulatorVersion');
assert.equal(projectedMatrix.simulatorTrainingBinding.exactSimulatorSourceIdentityBoundToTraining, false);
assert.equal(projectedMatrix.qualification,
  'not_qualified_without_source_bound_simulator_training_identity_and_independent_wpr_match_quality_validation');

assert.throws(() => inference.evaluateWprBeliefProjection({
  featureProjection: { ...beliefProjection, decisionPointReady: false },
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY');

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

console.log('WPR R558 runtime inference passed: exact R419 model/population/calibration/provider binding, exclusive decision-time cursor, #823 world provenance, R419 probability parity, complete #823-world × #824-policy matrix and probability-free conditional ranges (synthetic fixtures only; no WPR qualification).');
