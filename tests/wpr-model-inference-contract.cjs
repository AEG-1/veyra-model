'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.nativeRequire = require;
global.__nativeRequire = require;

const assert = require('node:assert/strict');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const R419 = require('../training/wpr/engine_selfplay_wpr_population.js');
const PublicStateWinFeatures = require('../training/wpr/policy_win_features.js');
const inference = global.__require('src/strategy/wpr_model_inference.js');

assert.equal(typeof inference.createPopulationBoundWprEvaluator, 'function');
assert.equal(typeof inference.evaluateWprConditionalWorldMatrix, 'function');
assert.equal(typeof inference.buildCandidateContinuationFeatures, 'function');
assert.equal(inference.CANDIDATE_CONTINUATION_FEATURE_PROVIDER.featureProvider, inference.buildCandidateContinuationFeatures);
assert.equal(inference.CANDIDATE_CONTINUATION_FEATURE_PROVIDER.identity.sourceSha256.length, 64);

const digest = Learning.digest;
function rehashBoundCalibration(boundModel) {
  const calibrationBinding = boundModel.calibrationBinding;
  const calibration = calibrationBinding.calibration;
  const modelBinding = calibration.modelBinding;
  const { bindingSha256: ignoredModelBindingSha256, ...modelBindingCore } = modelBinding;
  modelBinding.bindingSha256 = digest(modelBindingCore);
  const { calibrationSha256: ignoredCalibrationSha256, ...calibrationCore } = calibration;
  calibration.calibrationSha256 = digest(calibrationCore);
  calibrationBinding.calibrationSha256 = calibration.calibrationSha256;
  const { bindingSha256: ignoredCalibrationBindingSha256, ...calibrationBindingCore } = calibrationBinding;
  calibrationBinding.bindingSha256 = digest(calibrationBindingCore);
  boundModel.calibrationBindingSha256 = calibrationBinding.bindingSha256;
  const { bindingSha256: ignoredBoundModelSha256, ...boundModelCore } = boundModel;
  boundModel.bindingSha256 = digest(boundModelCore);
  return boundModel;
}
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
    schema: identityBound
      ? 'veyra.wpr.population_domain.r419.v2'
      : 'veyra.wpr.population_domain.r419.v1',
    populationId: 'engine_vs_engine',
    matchMode: '1v1',
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId: ownPolicy.id,
    policyVersion: ownPolicy.version,
    policyConfigSha256: ownPolicy.configSha256,
    simulatorVersion: simulatorIdentity.version,
    ...(identityBound ? {
      simulatorIdentity,
      simulatorIdentitySha256: digest(simulatorIdentity)
    } : {}),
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
        ...(domain.schema === 'veyra.wpr.population_domain.r419.v2' ? {
          simulatorIdentity,
          simulatorIdentitySha256: digest(simulatorIdentity)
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
const boundV7A = makeBoundModel(opponentA.id, '6', true);
const boundV7B = makeBoundModel(opponentB.id, '7', true);

assert.equal(inference.validateWprModel(boundA.model).modelSha256, boundA.model.modelSha256);
assert.equal(inference.verifyBoundWprModel(boundA.boundModel).domain.sha256,
  boundA.boundModel.populationContractSha256);

assert.throws(() => inference.verifyBoundWprModel({
  ...boundA.boundModel,
  calibrationBindingSha256: 'f'.repeat(64)
}), error => error.code === 'WPR_RUNTIME_POPULATION_BINDING_MISMATCH',
'R419 calibrationBindingSha256 must match the nested calibration artifact digest');

assert.equal(boundV7A.model.version, 7);
assert.equal(boundV7A.domain.schema, 'veyra.wpr.population_domain.r419.v2');
assert.equal(boundV7A.calibration.calibration.modelBinding.schema, 'veyra.r369.wpr_calibration_model_binding.v2');
assert.equal(boundV7A.boundModel.schema, 'veyra.wpr.population_bound_model.r419.v2');
assert.equal(boundV7A.boundModel.calibrationBinding.schema, 'veyra.wpr.population_calibration_binding.r419.v2');
assert.deepEqual(boundV7A.boundModel.calibrationBinding.calibration, boundV7A.calibration.calibration);
assert.equal(boundV7A.boundModel.calibrationBinding.calibration.modelBinding.schema, 'veyra.r369.wpr_calibration_model_binding.v2');
assert.deepEqual(boundV7A.boundModel.calibrationBinding.simulatorIdentity, simulatorIdentity);
assert.equal(boundV7A.boundModel.calibrationBinding.simulatorIdentitySha256, digest(simulatorIdentity));
assert.equal(inference.validateWprModel(boundV7A.model).modelVersion, 7);
assert.equal(inference.verifyBoundWprModel(boundV7A.boundModel).domain.identityBound, true);

// Model v6 remains bound to the original version-only R369 contract.
assert.equal(boundA.model.version, 6);
assert.equal(boundA.calibration.calibration.modelBinding.schema, 'veyra.r369.wpr_calibration_model_binding.v1');
assert.equal(boundA.boundModel.calibrationBinding.calibration.modelBinding.schema,
  'veyra.r369.wpr_calibration_model_binding.v1');
assert.equal(inference.verifyBoundWprModel(boundA.boundModel).domain.identityBound, false);

// Rehash every enclosing envelope after each mutation so that failures exercise
// the v6/v7 contract itself, rather than stopping at a stale outer digest.
const downgradedV7Calibration = structuredClone(boundV7A.boundModel);
downgradedV7Calibration.calibrationBinding.calibration.modelBinding.schema =
  'veyra.r369.wpr_calibration_model_binding.v1';
rehashBoundCalibration(downgradedV7Calibration);
assert.throws(
  () => inference.verifyBoundWprModel(downgradedV7Calibration),
  error => error.code === 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID',
  'WPR v7 rejects a downgraded R369 v1 calibration binding'
);

const missingV7CalibrationIdentity = structuredClone(boundV7A.boundModel);
const missingV7ModelBinding = missingV7CalibrationIdentity.calibrationBinding.calibration.modelBinding;
delete missingV7ModelBinding.simulatorIdentity;
delete missingV7ModelBinding.simulatorIdentitySha256;
rehashBoundCalibration(missingV7CalibrationIdentity);
assert.throws(
  () => inference.verifyBoundWprModel(missingV7CalibrationIdentity),
  error => /simulatorIdentity/i.test(String(error.message)),
  'WPR v7 rejects a missing full simulator identity in the R369 binding'
);

const wrongV7CalibrationSource = structuredClone(boundV7A.boundModel);
const wrongV7SourceBinding = wrongV7CalibrationSource.calibrationBinding.calibration.modelBinding;
wrongV7SourceBinding.simulatorIdentity.sourceSha256 = 'f'.repeat(64);
wrongV7SourceBinding.simulatorIdentitySha256 = digest(wrongV7SourceBinding.simulatorIdentity);
rehashBoundCalibration(wrongV7CalibrationSource);
assert.throws(
  () => inference.verifyBoundWprModel(wrongV7CalibrationSource),
  error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH',
  'WPR v7 rejects an otherwise self-consistent R369 binding for another R173 source identity'
);

const wrongV7CalibrationConfig = structuredClone(boundV7A.boundModel);
const wrongV7ConfigBinding = wrongV7CalibrationConfig.calibrationBinding.calibration.modelBinding;
wrongV7ConfigBinding.simulatorIdentity.configSha256 = 'e'.repeat(64);
wrongV7ConfigBinding.simulatorIdentitySha256 = digest(wrongV7ConfigBinding.simulatorIdentity);
rehashBoundCalibration(wrongV7CalibrationConfig);
assert.throws(
  () => inference.verifyBoundWprModel(wrongV7CalibrationConfig),
  error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH',
  'WPR v7 rejects an otherwise self-consistent R369 binding for another R173 semantic configuration'
);

const wrongV7CalibrationIdentityDigest = structuredClone(boundV7A.boundModel);
wrongV7CalibrationIdentityDigest.calibrationBinding.calibration.modelBinding.simulatorIdentitySha256 =
  'f'.repeat(64);
rehashBoundCalibration(wrongV7CalibrationIdentityDigest);
assert.throws(
  () => inference.verifyBoundWprModel(wrongV7CalibrationIdentityDigest),
  error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH',
  'WPR v7 rejects a valid descriptor with a mismatched canonical simulator identity digest'
);

const unexpectedV6CalibrationIdentity = structuredClone(boundA.boundModel);
const unexpectedV6ModelBinding = unexpectedV6CalibrationIdentity.calibrationBinding.calibration.modelBinding;
unexpectedV6ModelBinding.simulatorIdentity = simulatorIdentity;
unexpectedV6ModelBinding.simulatorIdentitySha256 = digest(simulatorIdentity);
rehashBoundCalibration(unexpectedV6CalibrationIdentity);
assert.throws(
  () => inference.verifyBoundWprModel(unexpectedV6CalibrationIdentity),
  error => error.code === 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID',
  'WPR v6 rejects unexpected full simulator identity fields in the R369 v1 binding'
);

const unexpectedV6BindingSchema = structuredClone(boundA.boundModel);
unexpectedV6BindingSchema.calibrationBinding.calibration.modelBinding.schema =
  'veyra.r369.wpr_calibration_model_binding.v2';
rehashBoundCalibration(unexpectedV6BindingSchema);
assert.throws(
  () => inference.verifyBoundWprModel(unexpectedV6BindingSchema),
  error => error.code === 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID',
  'WPR v6 rejects the R369 v2 calibration binding schema'
);

assert.throws(() => Learning.trainWpr({
  rollouts: boundV7A.trainingRollouts.map((row, index) => {
    if (index !== 0) return row;
    const copy = { ...row };
    delete copy.simulatorIdentity;
    delete copy.simulatorIdentitySha256;
    return copy;
  }),
  featureNames: ['self_hp_fraction', 'opponent_pressure'],
  policyId: ownPolicy.id,
  policyVersion: ownPolicy.version,
  policyConfigSha256: ownPolicy.configSha256,
  epochs: 10
}), error => error.code === 'SELFPLAY_WPR_SIMULATOR_IDENTITY_MIXED',
'mixed version-only and full-identity training rows are rejected');

assert.throws(() => Learning.trainWpr({
  rollouts: boundV7A.trainingRollouts.map((row, index) => index === 0
    ? { ...row, simulatorIdentitySha256: 'f'.repeat(64) } : row),
  featureNames: ['self_hp_fraction', 'opponent_pressure'],
  policyId: ownPolicy.id,
  policyVersion: ownPolicy.version,
  policyConfigSha256: ownPolicy.configSha256,
  epochs: 10
}), error => error.code === 'SELFPLAY_WPR_SIMULATOR_IDENTITY_MISMATCH',
'training rows with an incorrect full simulator identity digest are rejected');

const versionOnlyDomain = makeDomain(opponentA.id, '6', false);
const versionOnlyDomainIdentity = R419.validatePopulationDomain(versionOnlyDomain);
const fullIdentityRowsUnderVersionOnlyDomain = boundV7A.trainingRollouts.map(row => ({
  ...row,
  populationContractSha256: versionOnlyDomainIdentity.sha256
}));
assert.throws(() => R419.bindWprModelToPopulation({
  model: boundV7A.model,
  trainingRollouts: fullIdentityRowsUnderVersionOnlyDomain,
  domainContract: versionOnlyDomain,
  calibration: null
}), error => error.code === 'WPR_SIMULATOR_IDENTITY_VERSION_MISMATCH',
'a version-only R419 v1 population rejects full-identity WPR v7 rollout rows');

assert.throws(() => R419.validatePopulationDomain({
  ...boundV7A.domain,
  simulatorIdentity: { ...simulatorIdentity, sourceSha256: 'f'.repeat(64) }
}), error => error.code === 'WPR_SIMULATOR_IDENTITY_MISMATCH',
'R419 v2 population validates the four-field descriptor digest');

// A v7 model may be internally self-consistent and still belong to another
// simulator implementation. R419 must compare the complete model identity to
// the population contract before examining rollout rows or binding it.
const foreignSimulatorModel = structuredClone(boundV7A.model);
foreignSimulatorModel.simulatorIdentity.configSha256 = 'e'.repeat(64);
foreignSimulatorModel.simulatorIdentitySha256 = digest(foreignSimulatorModel.simulatorIdentity);
const foreignSimulatorModelCore = {
  policyId: foreignSimulatorModel.policyId,
  policyVersion: foreignSimulatorModel.policyVersion,
  policyConfigSha256: foreignSimulatorModel.policyConfigSha256,
  simulatorVersion: foreignSimulatorModel.simulatorVersion,
  simulatorIdentity: foreignSimulatorModel.simulatorIdentity,
  simulatorIdentitySha256: foreignSimulatorModel.simulatorIdentitySha256,
  rolloutFeatureProviderIdentity: foreignSimulatorModel.rolloutFeatureProviderIdentity,
  rolloutFeatureProviderIdentitySha256: foreignSimulatorModel.rolloutFeatureProviderIdentitySha256,
  featureNames: foreignSimulatorModel.featureNames,
  coefficients: foreignSimulatorModel.coefficients,
  outcomeTarget: foreignSimulatorModel.outcomeTarget,
  drawTreatment: foreignSimulatorModel.drawTreatment,
  trainingOutcomeCounts: foreignSimulatorModel.trainingOutcomeCounts,
  trainingDecisiveInitialStateClusterCount: foreignSimulatorModel.trainingDecisiveInitialStateClusterCount,
  trainingDecisiveInitialStateClustersSha256: foreignSimulatorModel.trainingDecisiveInitialStateClustersSha256,
  trainingDrawOnlyInitialStateClusterCount: foreignSimulatorModel.trainingDrawOnlyInitialStateClusterCount,
  trainingRowsSha256: foreignSimulatorModel.trainingRowsSha256,
  trainingInitialStateClusters: foreignSimulatorModel.trainingInitialStateClusters,
  trainingInitialStateHashes: foreignSimulatorModel.trainingInitialStateHashes,
  ...(foreignSimulatorModel.trainingRootIdentities
    ? { trainingRootIdentities: foreignSimulatorModel.trainingRootIdentities } : {}),
  ...(foreignSimulatorModel.trainerOptions
    ? { trainerOptions: foreignSimulatorModel.trainerOptions } : {})
};
foreignSimulatorModel.modelSha256 = digest(foreignSimulatorModelCore);
assert.equal(inference.validateWprModel(foreignSimulatorModel).modelVersion, 7);
assert.throws(() => R419.bindWprModelToPopulation({
  model: foreignSimulatorModel,
  trainingRollouts: boundV7A.trainingRollouts,
  domainContract: boundV7A.domain,
  calibration: null
}), error => error.code === 'WPR_SIMULATOR_IDENTITY_MISMATCH',
'R419 v2 rejects a self-consistent WPR v7 model from another simulator configuration before row validation');

assert.throws(() => inference.verifyBoundWprModel({
  ...boundV7A.boundModel,
  simulatorIdentity: { ...simulatorIdentity, configSha256: 'f'.repeat(64) }
}), error => error.code === 'WPR_RUNTIME_POPULATION_BINDING_MISMATCH'
  || error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH',
'bound WPR v7 cannot replace its full semantic simulator identity');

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
let decisionIneligibleFeatureRowsDeliveredToProvider = 0;
let nonPublicOrConditionalFeatureRowsDeliveredToProvider = 0;
let featureProviderInvocationCount = 0;
let rawEventTemporalScopeRowsDeliveredToProvider = 0;
let rawEventFeatureRowsDeliveredToProvider = 0;
function isNonPublicOrConditionalTestFeature(row) {
  return ['private.', 'private_', 'skill_inventory.', 'actor_skill.',
    'observed_combat_stat.', 'latent_profile.', 'current_status.', 'event.', 'event_']
    .some(prefix => row.field.startsWith(prefix))
    || row.temporalScope?.startsWith('current_same_response_') === true
    || row.temporalScope?.startsWith('current_profile_') === true
    || row.temporalScope?.startsWith('conditional_') === true
    || row.temporalScope?.startsWith('event_') === true;
}
function featureProvider(observation) {
  featureProviderInvocationCount += 1;
  if (Array.isArray(observation.features)) {
    exchangeFeatureRowsDeliveredToProvider += observation.features.filter(row =>
      /^exchange(?:_|\.)/.test(row.field) || row.temporalScope === 'this_exchange_only').length;
    decisionIneligibleFeatureRowsDeliveredToProvider += observation.features.filter(row =>
      row.decisionEligible === false).length;
    nonPublicOrConditionalFeatureRowsDeliveredToProvider += observation.features.filter(
      isNonPublicOrConditionalTestFeature
    ).length;
    rawEventTemporalScopeRowsDeliveredToProvider += observation.features.filter(row =>
      row.temporalScope?.startsWith('event_') === true
    ).length;
    rawEventFeatureRowsDeliveredToProvider += observation.features.filter(row =>
      row.field.startsWith('event_') || row.field.startsWith('event.')
    ).length;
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

// Prepared WPR features are bound to the complete immutable source observation,
// not only its world/cursor labels. A prepared vector cannot be relabelled onto
// a different payload that happens to reuse the same declared world identity.
const preparedWorldA = observations.get(worldA.worldId);
const preparedContextA = makeContext(boundA.domain, opponentA, worldA);
const preparedFeaturesA = evaluatorA.extractFeatures(preparedWorldA, preparedContextA);
const preparedPredictionA = evaluatorA.evaluateWithPreparedFeatures(
  preparedFeaturesA, preparedFeaturesA.observation, preparedContextA
);
const ordinaryPredictionA = evaluatorA.evaluate(preparedWorldA, preparedContextA);
assert.equal(preparedPredictionA.probability, ordinaryPredictionA.probability,
  'exact immutable prepared-observation reuse preserves WPR prediction parity');

// The low-level evaluator is independently callable, so it must not rely on
// the belief-projection adapter to strip private or exchange-only feature rows.
const directPrivacyLeakObservation = {
  ...preparedWorldA,
  features: [
    ...Object.entries(preparedWorldA.features).map(([field, value]) => ({ field, value })),
    {
      field: 'private.attackCore',
      value: 999,
      knownness: 'observed_numeric_positive',
      evidenceClass: 'observed_context',
      temporalScope: 'current_decision_state'
    },
    {
      field: 'exchange.damage_formula_value',
      value: 123,
      knownness: 'observed_value',
      evidenceClass: 'observed_context'
    },
    {
      field: 'event.effect.duration_full_turns',
      value: 3,
      knownness: 'observed_numeric_positive',
      evidenceClass: 'observed_context',
      temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer'
    },
    {
      field: 'event.support.raw_outcome',
      value: 'heal',
      knownness: 'observed_text',
      evidenceClass: 'observed_context',
      temporalScope: 'event_outcome_raw_detail_requires_type_specific_projection'
    },
    {
      field: 'future.runtime_event_snapshot',
      value: 17,
      knownness: 'observed_numeric_positive',
      evidenceClass: 'observed_context',
      temporalScope: 'event_unclassified_future_snapshot_requires_reducer'
    },
    {
      field: 'event.raw_support_result',
      value: 'shield',
      knownness: 'observed_text',
      evidenceClass: 'observed_context'
    },
    {
      field: 'event_unregistered_damage.amount',
      value: 25,
      knownness: 'observed_numeric_positive',
      evidenceClass: 'observed_context'
    }
  ]
};
const directPrivateRowsBefore = nonPublicOrConditionalFeatureRowsDeliveredToProvider;
const directEventScopeRowsBefore = rawEventTemporalScopeRowsDeliveredToProvider;
const directEventFeatureRowsBefore = rawEventFeatureRowsDeliveredToProvider;
const directExchangeRowsBefore = exchangeFeatureRowsDeliveredToProvider;
const directSanitizedPrediction = evaluatorA.evaluate(
  directPrivacyLeakObservation, preparedContextA
);
assert.equal(directSanitizedPrediction.probability, ordinaryPredictionA.probability,
  'direct WPR evaluation must preserve the public feature vector when non-public rows are appended');
assert.equal(nonPublicOrConditionalFeatureRowsDeliveredToProvider - directPrivateRowsBefore, 0,
  'direct WPR evaluation strips unflagged private rows before the feature provider');
assert.equal(exchangeFeatureRowsDeliveredToProvider - directExchangeRowsBefore, 0,
  'direct WPR evaluation strips field-only exchange rows before the feature provider');
assert.equal(rawEventTemporalScopeRowsDeliveredToProvider - directEventScopeRowsBefore, 0,
  'direct WPR evaluation strips every event temporal scope, including unregistered future kinds, before the feature provider');
assert.equal(rawEventFeatureRowsDeliveredToProvider - directEventFeatureRowsBefore, 0,
  'direct WPR evaluation strips raw event-namespaced fields even when temporalScope is absent');

const directForgedPrivateEligibility = {
  ...directPrivacyLeakObservation,
  features: [
    ...directPrivacyLeakObservation.features,
    {
      field: 'private.attackCore',
      value: 999,
      knownness: 'observed_numeric_positive',
      evidenceClass: 'observed_context',
      temporalScope: 'current_decision_state',
      decisionEligible: true
    }
  ]
};
const directProviderCallsBeforeForgedEligibility = featureProviderInvocationCount;
assert.throws(
  () => evaluatorA.evaluate(directForgedPrivateEligibility, preparedContextA),
  error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
  'direct WPR evaluation rejects a caller Boolean that promotes a private field to decision eligible'
);
assert.equal(featureProviderInvocationCount, directProviderCallsBeforeForgedEligibility,
  'the direct WPR feature provider is not invoked for a forged private eligibility claim');

const directForgedEventEligibility = {
  ...directPrivacyLeakObservation,
  features: [
    ...directPrivacyLeakObservation.features,
    {
      field: 'event.raw_outcome',
      value: 'damage',
      knownness: 'observed_text',
      evidenceClass: 'observed_context',
      decisionEligible: true
    }
  ]
};
const directProviderCallsBeforeForgedEvent = featureProviderInvocationCount;
assert.throws(
  () => evaluatorA.evaluate(directForgedEventEligibility, preparedContextA),
  error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
  'direct WPR evaluation rejects a raw event field forged as decision eligible'
);
assert.equal(featureProviderInvocationCount, directProviderCallsBeforeForgedEvent,
  'the feature provider is not invoked for forged raw-event eligibility');

const directForgedEventScopeEligibility = {
  ...directPrivacyLeakObservation,
  features: [
    ...directPrivacyLeakObservation.features,
    {
      field: 'observed_effect_duration',
      value: 3,
      knownness: 'observed_numeric_positive',
      evidenceClass: 'observed_context',
      temporalScope: 'event_unregistered_state_projection',
      decisionEligible: true
    }
  ]
};
const directProviderCallsBeforeForgedEventScope = featureProviderInvocationCount;
assert.throws(
  () => evaluatorA.evaluate(directForgedEventScopeEligibility, preparedContextA),
  error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
  'direct WPR evaluation rejects an ordinary field forged with an unregistered event scope'
);
assert.equal(featureProviderInvocationCount, directProviderCallsBeforeForgedEventScope,
  'the feature provider is not invoked for forged unregistered event-scope eligibility');

const sameWorldDifferentPayload = {
  ...preparedWorldA,
  features: { ...preparedWorldA.features, self_hp_fraction: 0.01 }
};
assert.throws(() => evaluatorA.evaluateWithPreparedFeatures(
  preparedFeaturesA, sameWorldDifferentPayload, preparedContextA
), error => error.code === 'WPR_RUNTIME_OBSERVATION_PROVENANCE_MISMATCH',
'prepared features reject another payload with the same world and decision-point identities');

// WPR owns a private same-process capability check. A clone or caller-authored
// object cannot be promoted by supplying a validator callback.
assert.equal(typeof evaluatorA.evaluateCandidateContinuation, 'function');
assert.throws(
  () => evaluatorA.evaluateCandidateContinuation({ receipt: {}, expectedBindings: {} }),
  error => error.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
  'browser-safe WPR rejects receipts not issued by the loaded R824 producer'
);
assert.throws(
  () => inference.evaluateCandidateContinuation({
    receipt: {}, expectedBindings: {}, receiptValidator: () => ({})
  }),
  error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_VALIDATION_INPUT_INVALID',
  'WPR rejects caller-supplied receipt validator injection'
);
assert.throws(
  () => inference.createPopulationBoundWprEvaluator({ continuationReceiptValidator: () => ({}) }),
  error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_VALIDATOR_INJECTION_REJECTED',
  'population-bound WPR factory rejects caller-supplied receipt validator injection'
);
assert.throws(
  () => inference.createPopulationBoundWprEvaluator({ receiptValidator: () => ({}) }),
  error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_VALIDATOR_INJECTION_REJECTED',
  'population-bound WPR factory also rejects legacy receiptValidator injection'
);

// The browser entry exposes the maintained WPR surface, not the internal
// producer-only continuation receipt issuer capability. External browser callers can validate
// genuine R824 objects but cannot claim the one-time issuer or mint receipts.
const browserDecisionKernel = global.__require('src/entry/player_decision_kernel.js');
const browserReceiptVerifier = global.__require(
  'src/strategy/candidate_continuation_receipt_verifier.js'
);
const browserStrategicPolicy = global.__require('src/strategy/strategic_policy.js');
assert.equal(browserDecisionKernel.wprModelInference, inference);
assert.deepEqual(Object.keys(browserReceiptVerifier).sort(), [
  'assertSimulatorCreatedCandidateSetBindingReceipt',
  'assertSimulatorCreatedContinuationReceipt',
  'isSimulatorCreatedCandidateSetBindingReceipt',
  'isSimulatorCreatedContinuationReceipt',
  'validateSimulatorCreatedContinuationReceipt'
]);
assert.equal(Object.hasOwn(browserReceiptVerifier,
  'createCandidateContinuationReceiptIssuer'), false);
assert.equal(Object.hasOwn(browserReceiptVerifier,
  'createCandidateSetBindingReceiptIssuer'), false);
assert.equal(Object.hasOwn(browserStrategicPolicy,
  'createCandidateContinuationReceiptIssuer'), false);
assert.equal(Object.hasOwn(browserStrategicPolicy,
  'createCandidateSetBindingReceiptIssuer'), false);
const wprSource = require('node:fs').readFileSync(
  require.resolve('../src/strategy/wpr_model_inference.js'), 'utf8'
);
assert.match(wprSource, /candidate_continuation_receipt_verifier\.js/);
assert.doesNotMatch(wprSource, /candidate_continuation_receipt_capability\.js/,
  'browser WPR imports only the verify-only facade, never the producer capability module');

// Traverse the complete value graph exposed by the browser entry point, not
// only the WPR object itself. The internal issuer module is not in this public
// object graph; browser consumers receive only the verify-only facade.
function assertNoReceiptMintCapability(value, seen = new WeakSet()) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')
      || seen.has(value)) return;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    const name = String(key);
    assert.equal(
      /createCandidateContinuationReceiptIssuer|register.*continuation.*receipt|mint.*continuation.*receipt/i.test(name),
      false,
      'browser-reachable exports must not expose a receipt mint/registration capability'
    );
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && Object.hasOwn(descriptor, 'value')) {
      assertNoReceiptMintCapability(descriptor.value, seen);
    }
  }
}
assertNoReceiptMintCapability(browserDecisionKernel);
// Root-state WPR remains available and unchanged; only the unsupported
// candidate-conditioned continuation API is fail-closed.
assert.equal(evaluatorA.evaluate(
  preparedWorldA,
  preparedContextA
).probability, ordinaryPredictionA.probability);

const evaluatorV7A = inference.createPopulationBoundWprEvaluator({
  boundModel: boundV7A.boundModel,
  featureProvider,
  featureProviderIdentity: providerIdentity,
  featureProviderIdentitySha256: providerIdentitySha256,
  id: 'r558-wpr-v7-evaluator-opponent-a'
});
const v7Prediction = evaluatorV7A.evaluate(
  observations.get(worldA.worldId),
  makeContext(boundV7A.domain, opponentA, worldA)
);
assert.equal(v7Prediction.modelVersion, 7);
assert.equal(v7Prediction.simulatorTrainingBinding.trainingBoundField,
  'full_r173_semantic_identity_v1');
assert.equal(v7Prediction.simulatorTrainingBinding.exactSimulatorSourceIdentityBoundToTraining, true);
assert.deepEqual(v7Prediction.simulatorIdentity, simulatorIdentity);

const populationV7Evaluator = R419.createWprPopulationEvaluator({
  boundModel: boundV7A.boundModel,
  featureProvider: observation => observation.features
});
const v7PopulationContext = {
  populationContractSha256: boundV7A.boundModel.populationContractSha256,
  matchMode: boundV7A.domain.matchMode,
  controllerCounts,
  startingAliveCounts,
  simulatorIdentity
};
const v7PopulationPrediction = populationV7Evaluator.evaluate({
  features: { self_hp_fraction: 0.82, opponent_pressure: 0.21 }
}, v7PopulationContext);
assert.equal(typeof v7PopulationPrediction.probability, 'number');
assert.equal(populationV7Evaluator.simulatorTrainingBinding.modelVersion, 7);
assert.equal(populationV7Evaluator.simulatorTrainingBinding.exactSimulatorSourceIdentityBoundToTraining, true);
assert.deepEqual(populationV7Evaluator.simulatorIdentity, simulatorIdentity);

// The R419 evaluation report uses the same verified v7 identity binding as
// the runtime evaluator. These small synthetic rows test the report contract
// only; the evaluation remains below its independent-outcome qualification floor.
const uncalibratedV7Binding = R419.bindWprModelToPopulation({
  model: boundV7A.model,
  trainingRollouts: boundV7A.trainingRollouts,
  domainContract: boundV7A.domain,
  calibration: null
});
const v7EvaluationRows = boundV7A.trainingRollouts.map((row, index) => {
  const cluster = 'r558-v7-evaluation-cluster-' + String(Math.floor(index / 2)).padStart(2, '0');
  const initialStateSnapshot = {
    schema: 'r558.synthetic.training-root.v1',
    cluster,
    fixtureVersion: 2
  };
  const features = {
    ...row.features,
    self_hp_fraction: Math.max(0.05, Math.min(0.95,
      row.features.self_hp_fraction + (index % 2 ? 0.01 : -0.01)))
  };
  return {
    ...row,
    initialStateCluster: cluster,
    initialStateSha256: digest(initialStateSnapshot),
    initialStateSnapshot,
    stateFeaturesSha256: digest(features),
    features
  };
});
const v7PopulationReport = R419.evaluateWprPopulation({
  boundModel: uncalibratedV7Binding,
  rollouts: v7EvaluationRows,
  domainContract: boundV7A.domain,
  bootstrapReplicates: 200,
  minimumEvaluationOutcomes: 100,
  minimumIndependentClusters: 10,
  minimumClusterBootstrapReplicates: 200
});
assert.deepEqual(v7PopulationReport.simulatorIdentity, simulatorIdentity);
assert.deepEqual(v7PopulationReport.simulatorTrainingBinding, {
  modelVersion: 7,
  trainingBoundField: 'full_r173_semantic_identity_v1',
  exactSimulatorSourceIdentityBoundToTraining: true
});
assert.equal(v7PopulationReport.calibration, null);
assert.equal(v7PopulationReport.gates.populationWprQualified, false,
  'small synthetic v7 evaluation rows cannot qualify WPR quality');
assert.throws(() => populationV7Evaluator.evaluate({
  features: { self_hp_fraction: 0.82, opponent_pressure: 0.21 }
}, {
  ...v7PopulationContext,
  simulatorIdentity: { ...simulatorIdentity, sourceSha256: 'f'.repeat(64) }
}), error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH',
'R419 v2 runtime evaluator rejects a simulator source digest that differs from training');

assert.throws(() => evaluatorV7A.evaluate(
  observations.get(worldA.worldId),
  {
    ...makeContext(boundV7A.domain, opponentA, worldA),
    simulatorIdentity: { ...simulatorIdentity, sourceSha256: 'f'.repeat(64) }
  }
), error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH',
'WPR v7 inference rejects a runtime source digest that differs from training');

assert.throws(() => evaluatorV7A.evaluate(
  observations.get(worldA.worldId),
  makeContext(boundV7A.domain, opponentB, worldA)
), error => error.code === 'WPR_RUNTIME_OPPONENT_POLICY_MISMATCH',
'WPR v7 inference remains bound to its exact opponent-policy training population');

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

// Snapshot budgets apply to the complete graph, not independently to each
// container. The legal maximum depth remains usable; the next level is rejected.
function nestedSnapshot(depth) {
  let value = {};
  for (let index = 0; index < depth; index += 1) value = { child: value };
  return value;
}
assert.doesNotThrow(() => inference.immutableSnapshot(nestedSnapshot(64)),
  'the declared maximum JSON nesting depth remains accepted');
assert.throws(() => inference.immutableSnapshot(nestedSnapshot(65)),
  error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
  'one level beyond the global nesting limit is rejected before deeper recursion');

// Every individual child array is far below the per-container ceiling. The
// second case exceeds only the aggregate node budget, proving that nested
// containers cannot multiply the amount of snapshot work without bound.
const withinAggregateSnapshotBudget = Array.from(
  { length: 127 }, () => new Array(1024).fill(0)
);
assert.doesNotThrow(() => inference.immutableSnapshot(withinAggregateSnapshotBudget),
  'a multi-container graph below the aggregate entry limit remains accepted');
const overAggregateSnapshotBudget = Array.from(
  { length: 128 }, () => new Array(1024).fill(0)
);
assert.throws(() => inference.immutableSnapshot(overAggregateSnapshotBudget),
  error => error.code === 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID',
  'many individually small containers cannot exceed the aggregate entry budget');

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
assert.equal(matrix.schema, 'veyra.wpr.conditional_world_matrix.r558.v2');
assert.equal(matrix.stateWorldCount, 2);
assert.equal(matrix.worldIdCount, 2);
assert.equal(matrix.expectedCellCount, 4);
assert.equal(matrix.completedCellCount, 4);
assert.equal(matrix.probabilitiesAssigned, false);
assert.equal(matrix.worldLikelihoodsAssigned, false);
assert.equal(matrix.weightedProbability, null);
assert.equal(matrix.predictions.length, 4);
assert.equal(matrix.perWorld.length, 2);
assert.deepEqual(matrix.worldKnownness, worlds.map(world => ({
  worldId: world.worldId,
  worldStateSha256: world.worldStateSha256,
  knownnessSha256: world.knownnessSha256
})), 'the normalized WPR matrix must preserve each exact source-world state and knownness identity');
assert.equal(matrix.predictions.every(row => {
  const sourceWorld = worlds.find(world => world.worldId === row.worldId);
  return typeof row.worldStateSha256 === 'string'
    && row.worldStateSha256 === sourceWorld.worldStateSha256
    && typeof row.knownnessSha256 === 'string'
    && row.knownnessSha256 === sourceWorld.knownnessSha256
    && ['cluster_cross_fitted_identity_fallback', 'cluster_cross_fitted_platt',
      'cluster_cross_fitted_isotonic'].includes(row.calibrationKind);
}), true, 'per-cell WPR predictions must retain exact state/knownness identity and calibration kind');
assert.deepEqual(matrix.perWorld.map(row => ({
  worldId: row.worldId,
  worldStateSha256: row.worldStateSha256,
  knownnessSha256: row.knownnessSha256,
  cellCount: row.cellCount
})), worlds.map(world => ({
  worldId: world.worldId,
  worldStateSha256: world.worldStateSha256,
  knownnessSha256: world.knownnessSha256,
  cellCount: 2
})));
assert.equal(matrix.liveSubmissionAuthorized, false);
assert.ok(matrix.probabilityRange.min >= 0 && matrix.probabilityRange.max <= 1);

// Distinct source IDs can be aliases of the same semantic state/knownness
// materialization. Preserve both source-ID × policy cells and provenance rows,
// but report one semantic state world to consumers.
const aliasWorldId = 'world-observed-high-hp-alias';
const aliasEvidenceRef = 'fixture://r558/' + aliasWorldId;
const aliasWorldA = Object.freeze({
  ...worldA,
  worldId: aliasWorldId,
  evidenceRef: aliasEvidenceRef,
  evidenceSha256: digest({ evidenceRef: aliasEvidenceRef })
});
const aliasObservationA = Object.freeze({
  ...observations.get(worldA.worldId),
  worldIdentity: aliasWorldA
});
const aliasPredictionA = evaluatorA.evaluate(
  aliasObservationA, makeContext(boundA.domain, opponentA, aliasWorldA)
);
const aliasPredictionB = evaluatorB.evaluate(
  aliasObservationA, makeContext(boundB.domain, opponentB, aliasWorldA)
);
const aliasMatrix = inference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity,
  stateWorlds: [worldA, aliasWorldA],
  opponentPolicies: [opponentA, opponentB],
  predictions: [
    predictionRows[0],
    predictionRows[1],
    { worldId: aliasWorldId, opponentPolicyIdentity: opponentA, prediction: aliasPredictionA },
    { worldId: aliasWorldId, opponentPolicyIdentity: opponentB, prediction: aliasPredictionB }
  ]
});
assert.equal(aliasMatrix.stateWorldCount, 1,
  'identical state and knownness digests count as one semantic WPR world');
assert.equal(aliasMatrix.worldIdCount, 2,
  'distinct source IDs remain present for exact WPR prediction/provenance joins');
assert.equal(aliasMatrix.expectedCellCount, 4);
assert.equal(aliasMatrix.completedCellCount, 4);
assert.equal(aliasMatrix.worldKnownness.length, 2);
assert.equal(aliasMatrix.perWorld.length, 2);
assert.deepEqual(aliasMatrix.worldKnownness.map(row => row.worldId),
  [worldA.worldId, aliasWorldId]);
assert.deepEqual(aliasMatrix.worldKnownness[0], {
  worldId: worldA.worldId,
  worldStateSha256: worldA.worldStateSha256,
  knownnessSha256: worldA.knownnessSha256
});
assert.deepEqual(aliasMatrix.worldKnownness[1], {
  worldId: aliasWorldId,
  worldStateSha256: aliasWorldA.worldStateSha256,
  knownnessSha256: aliasWorldA.knownnessSha256
});
assert.equal(aliasMatrix.probabilitiesAssigned, false);
assert.equal(aliasMatrix.worldLikelihoodsAssigned, false);
assert.equal(aliasMatrix.weightedProbability, null);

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

// Each opponent policy remains bound to one exact trained model,
 // calibration and population contract across every enumerated state world.
const mixedModelBindingRows = predictionRows.map((row, index) => index === 2
  ? { ...row, prediction: { ...row.prediction, modelSha256: '9'.repeat(64) } }
  : row);
assert.throws(() => inference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity,
  stateWorlds: worlds,
  opponentPolicies: [opponentA, opponentB],
  predictions: mixedModelBindingRows
}), error => error.code === 'WPR_RUNTIME_POLICY_MODEL_BINDING_MIXED',
'one opponent policy cannot switch model weights between state worlds');

const mixedCalibrationBindingRows = predictionRows.map((row, index) => index === 2
  ? { ...row, prediction: { ...row.prediction, calibrationSha256: '8'.repeat(64) } }
  : row);
assert.throws(() => inference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity,
  stateWorlds: worlds,
  opponentPolicies: [opponentA, opponentB],
  predictions: mixedCalibrationBindingRows
}), error => error.code === 'WPR_RUNTIME_POLICY_MODEL_BINDING_MIXED',
'one opponent policy cannot switch calibration between state worlds');

const mixedPopulationBindingRows = predictionRows.map((row, index) => index === 2
  ? { ...row, prediction: { ...row.prediction, populationContractSha256: '7'.repeat(64) } }
  : row);
assert.throws(() => inference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity,
  stateWorlds: worlds,
  opponentPolicies: [opponentA, opponentB],
  predictions: mixedPopulationBindingRows
}), error => error.code === 'WPR_RUNTIME_POLICY_MODEL_BINDING_MIXED',
'one opponent policy cannot switch the trained population contract between worlds');

const unsupportedCalibrationKindRows = predictionRows.map((row, index) => index === 0
  ? { ...row, prediction: { ...row.prediction, calibrationKind: 'uncalibrated_guess' } }
  : row);
assert.throws(() => inference.evaluateWprConditionalWorldMatrix({
  decisionPointIdentity,
  stateWorlds: worlds,
  opponentPolicies: [opponentA, opponentB],
  predictions: unsupportedCalibrationKindRows
}), error => error.code === 'WPR_RUNTIME_PREDICTION_INVALID',
'conditional WPR rows must carry one declared supported calibration kind');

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



const beliefProjectionSourceResponseRef = 'fixture://r558/single-source-response';
const beliefProjectionSourceResponseSha256 = digest({
  responseRef: beliefProjectionSourceResponseRef,
  matchId: decisionPointIdentity.actorId,
  fixture: 'one-response-many-state-worlds'
});
const beliefProjection = {
  schema: 'veyra.opponent_runtime_state_features.v1.6.0',
  provider: beliefProviderIdentity,
  sourceEvidence: {
    source: 'synthetic_r558_source_response_fixture',
    responseRef: beliefProjectionSourceResponseRef,
    responseCursor: {
      sinceLogId: 3,
      lastLogId: 5,
      status: 'contiguous_response_batch_only',
      contiguous: true
    },
    evidenceClass: 'observed_context',
    sha256: beliefProjectionSourceResponseSha256,
    evidenceRefs: []
  },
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
      worldIdentity: {
        ...world,
        evidenceRef: beliefProjectionSourceResponseRef,
        evidenceSha256: beliefProjectionSourceResponseSha256
      },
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


// Trusted integration path: train on the maintained R273 public-state provider,
// then let R558 resolve that exact provider from its pinned source identity. No
// callback or feature-provider descriptor is supplied by the runtime caller.
function buildPublicStateTrainingObservation(selfHp, opponentHp) {
  return {
    schema: 'veyra_public_state_value_observation_v3',
    perspectiveSide: 'self',
    units: [
      { side: 'self', ref: 'self:1', hp: selfHp, maxHP: 100, alive: selfHp > 0 },
      { side: 'opponent', ref: 'opponent:1', hp: opponentHp, maxHP: 100, alive: opponentHp > 0 }
    ]
  };
}
function makeTrustedPublicStateBoundModel(opponentId, configChar) {
  const domain = makeDomain(opponentId, configChar, true);
  const verifiedDomain = R419.validatePopulationDomain(domain);
  const featureProviderIdentity = inference.PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY;
  const featureProviderIdentitySha256 = inference.PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY_SHA256;
  const featureNames = PublicStateWinFeatures.PUBLIC_STATE_WIN_FEATURE_NAMES;
  const trainingRollouts = [];
  for (let index = 0; index < 20; index++) {
    const cluster = 'r558-public-state-root-cluster-' + String(index).padStart(2, '0');
    const snapshot = {
      schema: 'r558.synthetic.public-state-training-root.v1',
      cluster,
      fixtureVersion: 1
    };
    const initialStateSha256 = digest(snapshot);
    for (const outcome of ['ally', 'enemy']) {
      const observation = outcome === 'ally'
        ? buildPublicStateTrainingObservation(90, 20)
        : buildPublicStateTrainingObservation(20, 90);
      const features = PublicStateWinFeatures.buildPublicStateWinFeatures(observation);
      trainingRollouts.push({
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
        simulatorIdentity,
        simulatorIdentitySha256: digest(simulatorIdentity),
        deterministicNoLuck: true,
        initialStateCluster: cluster,
        initialStateSha256,
        initialStateSnapshot: snapshot,
        stateFeaturesSha256: digest(features),
        features,
        rolloutFeatureProviderIdentity,
        rolloutFeatureProviderIdentitySha256,
        populationContractSha256: verifiedDomain.sha256,
        populationId: domain.populationId,
        matchMode: domain.matchMode,
        controllerCounts,
        startingAliveCounts
      });
    }
  }
  const model = Learning.trainWpr({
    rollouts: trainingRollouts,
    featureNames,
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
const trustedBoundA = makeTrustedPublicStateBoundModel(opponentA.id, '6');
const trustedBoundB = makeTrustedPublicStateBoundModel(opponentB.id, '7');
assert.deepEqual(trustedBoundA.model.featureNames, PublicStateWinFeatures.PUBLIC_STATE_WIN_FEATURE_NAMES);
assert.equal(trustedBoundA.model.rolloutFeatureProviderIdentitySha256,
  inference.PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY_SHA256);

function publicStateFeatureRow(actorRef, actorRole, field, value, knownness, sourceField) {
  const [side, slot] = actorRef.split(':');
  return {
    actorRef,
    actorRole,
    field: 'public.' + field,
    value,
    knownness,
    evidenceClass: 'observed_context',
    temporalScope: 'current_same_response_roster',
    sourcePath: 'teams.' + side + '.players_by_num.' + slot + '.' + sourceField
  };
}
const trustedKnownnessMap = {
  knownFields: ['public.alive', 'public.hp', 'public.maxHP']
};
const trustedKnownnessSha256 = digest(trustedKnownnessMap);
const trustedWorldObservations = worlds.map((world, index) => {
  const selfHp = index === 0 ? 90 : 20;
  const opponentHp = index === 0 ? 20 : 90;
  const worldIdentity = {
    ...world,
    worldStateSha256: digest({ worldId: world.worldId, selfHp, opponentHp }),
    evidenceRef: beliefProjectionSourceResponseRef,
    evidenceSha256: beliefProjectionSourceResponseSha256,
    knownnessSha256: trustedKnownnessSha256
  };
  const features = [
    publicStateFeatureRow('ally:1', 'controlled_actor', 'hp', selfHp,
      'observed_numeric_positive', 'hp'),
    publicStateFeatureRow('ally:1', 'controlled_actor', 'maxHP', 100,
      'observed_numeric_positive', 'hp_max'),
    publicStateFeatureRow('ally:1', 'controlled_actor', 'alive', true,
      'observed_boolean_true', 'alive'),
    publicStateFeatureRow('enemy:1', 'opponent', 'hp', opponentHp,
      'observed_numeric_positive', 'hp'),
    publicStateFeatureRow('enemy:1', 'opponent', 'maxHP', 100,
      'observed_numeric_positive', 'hp_max'),
    publicStateFeatureRow('enemy:1', 'opponent', 'alive', true,
      'observed_boolean_true', 'alive')
  ];
  return {
    schema: 'veyra.opponent_runtime_state.world_observation.r558.v1',
    worldIdentity,
    decisionPointIdentity,
    observationCursor: decisionPointIdentity.decisionCursor,
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false,
    knownnessMap: trustedKnownnessMap,
    knownnessSha256: trustedKnownnessSha256,
    features
  };
});
const trustedBeliefProjection = {
  ...beliefProjection,
  worldObservations: trustedWorldObservations
};
const trustedModelBundles = [
  { id: 'trusted-r273-public-state-opponent-a', boundModel: trustedBoundA.boundModel },
  { id: 'trusted-r273-public-state-opponent-b', boundModel: trustedBoundB.boundModel }
];
const trustedProjectionSession = inference.createWprBeliefProjectionEvaluator({
  modelBundles: trustedModelBundles,
  simulatorIdentity
});
assert.equal(inference.isTrustedWprBeliefProjectionEvaluatorSession(trustedProjectionSession), true);
const trustedProjectionResult = trustedProjectionSession.evaluate(trustedBeliefProjection);
assert.equal(trustedProjectionResult.completedCellCount, 4);
assert.equal(trustedProjectionResult.expectedCellCount, 4);
assert.equal(trustedProjectionResult.predictions.length, 4);
assert.equal(inference.isTrustedWprBeliefProjectionResult(trustedProjectionResult), true);
assert.equal(inference.isTrustedWprBeliefProjectionEvaluatorSession({ ...trustedProjectionSession }), false);
assert.equal(inference.isTrustedWprBeliefProjectionResult({ ...trustedProjectionResult }), false);
assert.throws(
  () => inference.assertTrustedWprBeliefProjectionEvaluatorSession({ ...trustedProjectionSession }),
  error => error.code === 'WPR_RUNTIME_TRUSTED_EVALUATOR_SESSION_REQUIRED'
);
assert.throws(
  () => inference.assertTrustedWprBeliefProjectionResult({ ...trustedProjectionResult }),
  error => error.code === 'WPR_RUNTIME_TRUSTED_EVALUATION_REQUIRED'
);
assert.throws(() => inference.createWprBeliefProjectionEvaluator({
  modelBundles: [
    { ...trustedModelBundles[0], featureProvider: observation => observation.features },
    trustedModelBundles[1]
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_SCHEMA_INVALID',
'trusted evaluator bundles reject caller-supplied feature providers even with a valid trained model');

const unregisteredProviderModel = structuredClone(trustedBoundA.boundModel);
unregisteredProviderModel.model.rolloutFeatureProviderIdentity.id = 'caller-defined-feature-provider';
const unregisteredProviderModelCore = {
  policyId: unregisteredProviderModel.model.policyId,
  policyVersion: unregisteredProviderModel.model.policyVersion,
  policyConfigSha256: unregisteredProviderModel.model.policyConfigSha256,
  simulatorVersion: unregisteredProviderModel.model.simulatorVersion,
  simulatorIdentity: unregisteredProviderModel.model.simulatorIdentity,
  simulatorIdentitySha256: unregisteredProviderModel.model.simulatorIdentitySha256,
  rolloutFeatureProviderIdentity: unregisteredProviderModel.model.rolloutFeatureProviderIdentity,
  rolloutFeatureProviderIdentitySha256: digest(unregisteredProviderModel.model.rolloutFeatureProviderIdentity),
  featureNames: unregisteredProviderModel.model.featureNames,
  coefficients: unregisteredProviderModel.model.coefficients,
  outcomeTarget: unregisteredProviderModel.model.outcomeTarget,
  drawTreatment: unregisteredProviderModel.model.drawTreatment,
  trainingOutcomeCounts: unregisteredProviderModel.model.trainingOutcomeCounts,
  trainingDecisiveInitialStateClusterCount: unregisteredProviderModel.model.trainingDecisiveInitialStateClusterCount,
  trainingDecisiveInitialStateClustersSha256: unregisteredProviderModel.model.trainingDecisiveInitialStateClustersSha256,
  trainingDrawOnlyInitialStateClusterCount: unregisteredProviderModel.model.trainingDrawOnlyInitialStateClusterCount,
  trainingRowsSha256: unregisteredProviderModel.model.trainingRowsSha256,
  trainingInitialStateClusters: unregisteredProviderModel.model.trainingInitialStateClusters,
  trainingInitialStateHashes: unregisteredProviderModel.model.trainingInitialStateHashes,
  trainingRootIdentities: unregisteredProviderModel.model.trainingRootIdentities,
  trainerOptions: unregisteredProviderModel.model.trainerOptions
};
unregisteredProviderModel.model.modelSha256 = digest(unregisteredProviderModelCore);

// The v1.9 teammate projection schema is accepted only when the complete
// R558 decision-point and world-observation contract is also present. This is
// a synthetic adapter-boundary test, not evidence that the live producer has
// authenticated a decision cursor or is currently WPR-ready.
const teammateV19BeliefProjection = structuredClone(beliefProjection);
teammateV19BeliefProjection.schema = 'veyra.opponent_runtime_state_features.v1.9.0';
const v19TeammateCombatStatFields = [
  'attack_core', 'attack_core_base', 'attack_core_effective',
  'equipment_attack', 'equipment_attack_base',
  'defense_core', 'defense_core_base', 'defense_core_effective',
  'equipment_defense', 'equipment_defense_base',
  'pet_attack', 'pet_attack_raw_total', 'pet_attack_contribution',
  'pet_defense', 'pet_defense_raw_total', 'pet_defense_contribution'
];
teammateV19BeliefProjection.worldObservations[0].features.push(
  ...v19TeammateCombatStatFields.map(field => ({
    actorRef: 'ally:2',
    actorRole: 'teammate',
    field: 'observed_combat_stat.' + field,
    value: 10,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context',
    temporalScope: 'current_same_response_roster',
    sourcePath: 'teams.ally.players_by_num.2.' + field,
    decisionEligible: false
  })),
  {
    actorRef: 'ally:2',
    actorRole: 'teammate',
    field: 'exchange.teammate_formula_operand',
    value: 42,
    knownness: 'observed_value',
    evidenceClass: 'observed_context',
    temporalScope: 'this_exchange_only'
  }
);
const evaluateTeammateV19Projection = featureProjection => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection,
  modelBundles: [
    {
      id: 'teammate-v1.9-opponent-a',
      boundModel: boundA.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'teammate-v1.9-opponent-b',
      boundModel: boundB.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
});
const ineligibleProviderRowsBeforeV19 = decisionIneligibleFeatureRowsDeliveredToProvider;
const exchangeProviderRowsBeforeV19 = exchangeFeatureRowsDeliveredToProvider;
const teammateV19ProjectedMatrix = evaluateTeammateV19Projection(teammateV19BeliefProjection);
assert.equal(teammateV19ProjectedMatrix.worldPolicyGridComplete, true);
assert.equal(teammateV19ProjectedMatrix.decisionEligibility.eventCursorBindingsAccepted, false);
assert.equal(teammateV19ProjectedMatrix.decisionEligibility.exchangeScopedFeatureRowsIncludedInPredictions, false);
assert.equal(teammateV19ProjectedMatrix.decisionEligibility.decisionIneligibleFeatureRowsIncludedInPredictions, false);
assert.equal(teammateV19ProjectedMatrix.decisionEligibility.decisionIneligibleFeatureRowsExcluded, 16);
assert.equal(decisionIneligibleFeatureRowsDeliveredToProvider - ineligibleProviderRowsBeforeV19, 0,
  'the 16 v1.9 teammate direct-stat rows remain diagnostic and never reach the R419 feature provider');
assert.equal(teammateV19ProjectedMatrix.decisionEligibility.exchangeScopedFeatureRowsExcluded, 1);
assert.equal(exchangeFeatureRowsDeliveredToProvider - exchangeProviderRowsBeforeV19, 0,
  'v1.9 exchange-only teammate operands are stripped before the R419 feature provider');

// The expanded allowlist does not bypass any R558 ready/cursor/actor/provider
// or source-world coverage checks. Reuse the v1.9 schema on each invalid case.
const v19DecisionNotReady = structuredClone(teammateV19BeliefProjection);
v19DecisionNotReady.decisionPointReady = false;
assert.throws(() => evaluateTeammateV19Projection(v19DecisionNotReady),
  error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY');

const v19CursorMismatch = structuredClone(teammateV19BeliefProjection);
v19CursorMismatch.decisionCursor = {
  ...v19CursorMismatch.decisionCursor,
  eventOrder: v19CursorMismatch.decisionCursor.eventOrder + 1
};
assert.throws(() => evaluateTeammateV19Projection(v19CursorMismatch),
  error => error.code === 'WPR_RUNTIME_DECISION_CURSOR_MISMATCH');

const v19ActorMismatch = structuredClone(teammateV19BeliefProjection);
v19ActorMismatch.decisionPointIdentity = {
  ...v19ActorMismatch.decisionPointIdentity,
  actorId: 'r558-other-actor'
};
assert.throws(() => evaluateTeammateV19Projection(v19ActorMismatch),
  error => error.code === 'WPR_RUNTIME_DECISION_POINT_MISMATCH');

const v19ProviderMismatch = structuredClone(teammateV19BeliefProjection);
v19ProviderMismatch.provider = {
  ...v19ProviderMismatch.provider,
  sourceSha256: 'a'.repeat(64)
};
assert.throws(() => evaluateTeammateV19Projection(v19ProviderMismatch),
  error => error.code === 'WPR_RUNTIME_BELIEF_PROVIDER_MISMATCH');

const v19ResponseIdentityMismatch = structuredClone(teammateV19BeliefProjection);
const mixedResponseRef = 'fixture://r558/another-source-response';
v19ResponseIdentityMismatch.worldObservations[1].worldIdentity.evidenceRef = mixedResponseRef;
v19ResponseIdentityMismatch.worldObservations[1].worldIdentity.evidenceSha256 = digest({
  responseRef: mixedResponseRef,
  fixture: 'different-response'
});
assert.throws(() => evaluateTeammateV19Projection(v19ResponseIdentityMismatch),
  error => error.code === 'WPR_RUNTIME_SOURCE_RESPONSE_MISMATCH',
  'a v1.9 world from a different source response cannot be mixed into this decision projection');

const v19CoverageMismatch = structuredClone(teammateV19BeliefProjection);
v19CoverageMismatch.coverage.worldCount += 1;
assert.throws(() => evaluateTeammateV19Projection(v19CoverageMismatch),
  error => error.code === 'WPR_RUNTIME_BELIEF_WORLD_COVERAGE_INVALID');
assert.equal(teammateV19ProjectedMatrix.qualification,
  'not_qualified_without_independent_source_bound_wpr_evaluation_and_integrated_match_quality_validation');

// v1.9 does not bypass the source-authenticated decision-time readiness gates.
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: { ...teammateV19BeliefProjection, wprReady: false },
  modelBundles: [
    { id: 'not-ready-v1.9-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'not-ready-v1.9-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
'v1.9 schema acceptance must not make an unready producer projection consumable');

// v1.10 adds typed null/unknown private-domain rows. Schema admission must
// not weaken readiness, and the private_ namespace must remain excluded from
// every trained feature-provider invocation.
const v110PrivateDimensionProjection = structuredClone(teammateV19BeliefProjection);
v110PrivateDimensionProjection.schema = 'veyra.opponent_runtime_state_features.v1.10.0';
v110PrivateDimensionProjection.worldObservations[0].features.push(
  {
    field: 'private_unobserved_dimension.equipment.itemLevel',
    value: null,
    knownness: 'not_exposed_in_current_source_contract',
    evidenceClass: 'unknown',
    temporalScope: 'current_decision_state',
    decisionEligible: false
  },
  {
    field: 'actor_skill.0.descriptor.rate',
    value: 0,
    knownness: 'observed_numeric_zero',
    evidenceClass: 'observed_context',
    temporalScope: 'current_same_response_actor_inventory',
    decisionEligible: false,
    sourcePath: 'me.skills[0].rate',
    evidenceRef: 'live-response:match-1:me.skills@last_log_id:20',
    serverActionAcceptance: 'not_established_by_skill_descriptor'
  },
  {
    field: 'unregistered_roster_extension.status',
    value: 999,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context',
    temporalScope: 'current_same_response_roster_extension'
  },
  {
    field: 'unregistered_profile_extension.skill',
    value: 999,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context',
    temporalScope: 'current_profile_snapshot_extension'
  },
  {
    field: 'unreduced_event_application.duration',
    value: 3,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context',
    temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer'
  },
  {
    field: 'untyped_event_outcome.amount',
    value: 42,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context',
    temporalScope: 'event_outcome_raw_detail_requires_type_specific_projection'
  },
  {
    field: 'unclassified.runtime_event_snapshot',
    value: 17,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context',
    temporalScope: 'event_damage_resolution_snapshot'
  },
  {
    field: 'event.raw_support_result',
    value: 'shield',
    knownness: 'observed_text',
    evidenceClass: 'observed_context'
  },
  {
    field: 'event_unregistered_damage.amount',
    value: 25,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context'
  }
);
const v110IneligibleRowsBefore = decisionIneligibleFeatureRowsDeliveredToProvider;
const v110NonPublicRowsBefore = nonPublicOrConditionalFeatureRowsDeliveredToProvider;
const v110EventScopeRowsBefore = rawEventTemporalScopeRowsDeliveredToProvider;
const v110EventFeatureRowsBefore = rawEventFeatureRowsDeliveredToProvider;
const v110ProjectedMatrix = inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v110PrivateDimensionProjection,
  modelBundles: [
    { id: 'private-dimension-v1.10-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'private-dimension-v1.10-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
});
assert.equal(v110ProjectedMatrix.worldPolicyGridComplete, true);
assert.equal(v110ProjectedMatrix.decisionEligibility.decisionIneligibleFeatureRowsExcluded, 25,
  'R558 must exclude known and future event scopes plus unscoped raw event feature names');
assert.equal(decisionIneligibleFeatureRowsDeliveredToProvider - v110IneligibleRowsBefore, 0,
  'v1.10 private unknown and actor descriptor rows must not reach the trained feature provider');
assert.equal(nonPublicOrConditionalFeatureRowsDeliveredToProvider - v110NonPublicRowsBefore, 0,
  'no private, current-response, profile, conditional or unresolved event-scope row may reach the trained feature provider');
assert.equal(rawEventTemporalScopeRowsDeliveredToProvider - v110EventScopeRowsBefore, 0,
  'R558 must not deliver any event temporal scope to the trained feature provider');
assert.equal(rawEventFeatureRowsDeliveredToProvider - v110EventFeatureRowsBefore, 0,
  'R558 must not deliver raw event-namespaced fields without temporal metadata to the trained feature provider');

const v110ForgedRawEventEligibility = structuredClone(teammateV19BeliefProjection);
v110ForgedRawEventEligibility.schema = 'veyra.opponent_runtime_state_features.v1.10.0';
v110ForgedRawEventEligibility.worldObservations[0].features.push({
  field: 'event_unregistered_damage.amount',
  value: 42,
  knownness: 'observed_numeric_positive',
  evidenceClass: 'observed_context',
  temporalScope: 'current_decision_state',
  decisionEligible: true
});
const v110RawEventForgedProviderCallsBefore = featureProviderInvocationCount;
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v110ForgedRawEventEligibility,
  modelBundles: [
    { id: 'forged-raw-event-v1.10-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'forged-raw-event-v1.10-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
'raw event feature namespaces cannot be promoted by caller decisionEligible metadata');
assert.equal(featureProviderInvocationCount, v110RawEventForgedProviderCallsBefore,
  'the feature provider is not invoked for a caller-forged raw event eligibility claim');

const v110DecisionNotReady = structuredClone(v110PrivateDimensionProjection);
v110DecisionNotReady.decisionPointReady = false;
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v110DecisionNotReady,
  modelBundles: [
    { id: 'not-ready-v1.10-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'not-ready-v1.10-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
'v1.10 schema acceptance must not bypass decisionPointReady');

const v110WprNotReady = structuredClone(v110PrivateDimensionProjection);
v110WprNotReady.wprReady = false;
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v110WprNotReady,
  modelBundles: [
    { id: 'wpr-not-ready-v1.10-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'wpr-not-ready-v1.10-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
'v1.10 schema acceptance must not bypass wprReady');

const v110ForgedPrivateEligibility = structuredClone(teammateV19BeliefProjection);
v110ForgedPrivateEligibility.schema = 'veyra.opponent_runtime_state_features.v1.10.0';
v110ForgedPrivateEligibility.worldObservations[0].features.push({
  field: 'private_unobserved_dimension.pet.passives',
  value: null,
  knownness: 'not_exposed_in_current_source_contract',
  evidenceClass: 'unknown',
  temporalScope: 'current_decision_state',
  decisionEligible: true
});
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v110ForgedPrivateEligibility,
  modelBundles: [
    { id: 'forged-private-v1.10-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'forged-private-v1.10-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
'v1.10 private-domain unknown rows cannot be promoted to WPR decision eligibility');

const v110ForgedActorSkillEligibility = structuredClone(teammateV19BeliefProjection);
v110ForgedActorSkillEligibility.schema = 'veyra.opponent_runtime_state_features.v1.10.0';
v110ForgedActorSkillEligibility.worldObservations[0].features.push({
  field: 'actor_skill.0.descriptor.rate',
  value: 0.75,
  knownness: 'observed_numeric_positive',
  evidenceClass: 'observed_context',
  temporalScope: 'current_same_response_actor_inventory',
  decisionEligible: true,
  sourcePath: 'me.skills[0].rate',
  evidenceRef: 'live-response:match-1:me.skills@last_log_id:20',
  serverActionAcceptance: 'not_established_by_skill_descriptor'
});
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v110ForgedActorSkillEligibility,
  modelBundles: [
    { id: 'forged-actor-skill-v1.10-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'forged-actor-skill-v1.10-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
'the v1.10 actor_skill namespace cannot be caller-promoted into WPR decision eligibility');

// v1.11 adds same-response actor-local status observations. They are
// roster-bound diagnostics, not source-authenticated decision-time inputs.
// Preserve the row values for audit, but never pass these rows to the trained
// feature provider until an authenticated exclusive decision cursor exists.
const v111CurrentStatusProjection = structuredClone(v110PrivateDimensionProjection);
v111CurrentStatusProjection.schema = 'veyra.opponent_runtime_state_features.v1.11.0';
const v111CurrentStatusRows = [
  ['poisonTurns', 2, 'observed_numeric_positive', 'number_positive'],
  ['poisoned', true, 'observed_boolean_true', 'boolean_true'],
  ['bleedStacks', 1, 'observed_numeric_positive', 'number_positive'],
  ['bleedTurns', 3, 'observed_numeric_positive', 'number_positive'],
  ['reviveShieldAmount', 18, 'observed_numeric_positive', 'number_positive'],
  ['reviveShieldTurns', 1, 'observed_numeric_positive', 'number_positive']
].map(([field, value, knownness, sourceFieldState]) => ({
  actorRef: 'enemy:1',
  actorRole: 'opponent',
  field: 'current_status.' + field,
  value,
  knownness,
  sourceFieldState,
  evidenceClass: 'observed_context',
  temporalScope: 'current_same_response_roster',
  sourcePath: 'teams.enemy.players_by_num.1.' + field,
  matchId: '7001',
  turnNo: 7,
  observedAtLogId: 5,
  decisionEligible: false
}));
v111CurrentStatusProjection.worldObservations[0].features.push(...v111CurrentStatusRows);
const v111IneligibleRowsBefore = decisionIneligibleFeatureRowsDeliveredToProvider;
const v111NonPublicRowsBefore = nonPublicOrConditionalFeatureRowsDeliveredToProvider;
const v111ProjectedMatrix = inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v111CurrentStatusProjection,
  modelBundles: [
    { id: 'current-status-v1.11-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'current-status-v1.11-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
});
assert.equal(v111ProjectedMatrix.worldPolicyGridComplete, true);
assert.equal(v111ProjectedMatrix.decisionEligibility.decisionIneligibleFeatureRowsExcluded, 31,
  'R558 must count current-status, private/actor-skill, future namespace and raw event fields/scopes as excluded');
assert.equal(decisionIneligibleFeatureRowsDeliveredToProvider - v111IneligibleRowsBefore, 0,
  'same-response current_status rows must never reach the trained feature provider');
assert.equal(nonPublicOrConditionalFeatureRowsDeliveredToProvider - v111NonPublicRowsBefore, 0,
  'same-response current_status rows must remain excluded by the roster temporal-scope guard');

const v111ForgedCurrentStatusEligibility = structuredClone(v111CurrentStatusProjection);
const forgedCurrentStatusRow = v111ForgedCurrentStatusEligibility.worldObservations[0].features
  .find(row => row.field === 'current_status.poisonTurns');
assert.ok(forgedCurrentStatusRow, 'the v1.11 fixture must contain its source-bound current status row');
forgedCurrentStatusRow.decisionEligible = true;
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v111ForgedCurrentStatusEligibility,
  modelBundles: [
    { id: 'forged-current-status-v1.11-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'forged-current-status-v1.11-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
'caller-forged decision eligibility on current_same_response_roster must be rejected');

for (const [label, mutate] of [
  ['decision-time-scope substitution', row => { row.temporalScope = 'current_decision_state'; }],
  ['removed temporal scope', row => { delete row.temporalScope; }]
]) {
  const forged = structuredClone(v111CurrentStatusProjection);
  const row = forged.worldObservations[0].features
    .find(feature => feature.field === 'current_status.poisonTurns');
  assert.ok(row, label + ': expected the v1.11 status row');
  row.decisionEligible = true;
  mutate(row);
  assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
    featureProjection: forged,
    modelBundles: [
      { id: 'forged-current-status-scope-v1.11-a', boundModel: boundA.boundModel, featureProvider,
        featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
      { id: 'forged-current-status-scope-v1.11-b', boundModel: boundB.boundModel, featureProvider,
        featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
    ],
    simulatorIdentity
  }), error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
  'current_status namespace must remain non-public when temporal scope is forged/removed');
}

const v111DecisionNotReady = structuredClone(v111CurrentStatusProjection);
v111DecisionNotReady.decisionPointReady = false;
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v111DecisionNotReady,
  modelBundles: [
    { id: 'decision-not-ready-v1.11-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'decision-not-ready-v1.11-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
'v1.11 schema acceptance must not bypass decisionPointReady');

const v111WprNotReady = structuredClone(v111CurrentStatusProjection);
v111WprNotReady.wprReady = false;
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: v111WprNotReady,
  modelBundles: [
    { id: 'wpr-not-ready-v1.11-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'wpr-not-ready-v1.11-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
'v1.11 schema acceptance must not bypass wprReady');

// Unknown intermediate/forward schemas stay closed until explicitly reviewed.
const unsupportedBeliefProjection = {
  ...beliefProjection,
  schema: 'veyra.opponent_runtime_state_features.v1.8.0'
};
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: unsupportedBeliefProjection,
  modelBundles: [
    { id: 'unsupported-v1.8-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'unsupported-v1.8-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
'WPR inference rejects unsupported #823 projection schema versions');

// v1.5 is retired. This synthetic receipt exercises schema admission only;
// it does not assert that the live producer has an authenticated cursor.
const legacyBeliefProjection = {
  ...beliefProjection,
  schema: 'veyra.opponent_runtime_state_features.v1.5.0'
};
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: legacyBeliefProjection,
  modelBundles: [
    {
      id: 'legacy-v1.5-opponent-a',
      boundModel: boundA.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'legacy-v1.5-opponent-b',
      boundModel: boundB.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY',
'WPR inference rejects the retired #823 v1.5 projection schema');

const projectedMatrix = inference.evaluateDiagnosticWprBeliefProjection({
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
assert.equal(projectedMatrix.worldIdCount, 2);
assert.equal(projectedMatrix.opponentPolicyCount, 2);
assert.equal(projectedMatrix.worldInventory.complete, true);
assert.equal(projectedMatrix.worldInventory.generatedWorldCount, 2);
assert.equal(projectedMatrix.beliefProviderIdentity.id, beliefProviderIdentity.id);
assert.equal(projectedMatrix.probabilityRange.min, matrix.probabilityRange.min);
assert.equal(projectedMatrix.probabilityRange.max, matrix.probabilityRange.max);
assert.equal(projectedMatrix.simulatorTrainingBinding.trainingBoundField, 'simulatorVersion');
assert.equal(projectedMatrix.simulatorTrainingBinding.exactSimulatorSourceIdentityBoundToTraining, false);
assert.equal(projectedMatrix.qualification,
  'not_qualified_without_independent_source_bound_wpr_evaluation_and_integrated_match_quality_validation');
assert.deepEqual(teammateV19ProjectedMatrix.predictions, projectedMatrix.predictions,
  'v1.9 schema synchronization does not change model inputs or prediction semantics');

// Exercise semantic alias counting through the maintained belief-projection
// inference path, not only the lower-level matrix constructor. Both source IDs
// intentionally reference one identical state/knownness materialization. The
// WPR producer must preserve both ID × policy cells and their provenance rows.
const aliasedBeliefProjection = structuredClone(beliefProjection);
const aliasedSourceObservation = aliasedBeliefProjection.worldObservations[0];
const projectedAliasWorldId = 'r558-projection-alias-world-a';
const projectedAliasWorldIdentity = Object.freeze({
  ...aliasedSourceObservation.worldIdentity,
  worldId: projectedAliasWorldId,
  evidenceRef: beliefProjectionSourceResponseRef,
  evidenceSha256: beliefProjectionSourceResponseSha256
});
aliasedBeliefProjection.worldObservations[1] = {
  ...structuredClone(aliasedSourceObservation),
  worldIdentity: projectedAliasWorldIdentity
};
const aliasedProjectedMatrix = inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: aliasedBeliefProjection,
  modelBundles: [
    {
      id: 'projected-alias-opponent-a',
      boundModel: boundA.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'projected-alias-opponent-b',
      boundModel: boundB.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
});
assert.equal(aliasedProjectedMatrix.schema, 'veyra.wpr.conditional_world_matrix.r558.v2');
assert.equal(aliasedProjectedMatrix.stateWorldCount, 1,
  'the projection path counts identical state/knownness materializations once');
assert.equal(aliasedProjectedMatrix.worldIdCount, 2,
  'the projection path retains the distinct source IDs');
assert.equal(aliasedProjectedMatrix.opponentPolicyCount, 2);
assert.equal(aliasedProjectedMatrix.expectedCellCount, 4);
assert.equal(aliasedProjectedMatrix.completedCellCount, 4);
assert.equal(aliasedProjectedMatrix.worldPolicyGridComplete, true);
assert.equal(aliasedProjectedMatrix.worldInventory.generatedWorldCount, 2,
  'world inventory is measured by source IDs, not semantic materializations');
assert.equal(aliasedProjectedMatrix.worldInventory.complete, true);
assert.deepEqual(aliasedProjectedMatrix.worldKnownness.map(row => row.worldId), [
  aliasedSourceObservation.worldIdentity.worldId,
  projectedAliasWorldId
]);
assert.equal(aliasedProjectedMatrix.worldKnownness[0].worldStateSha256,
  aliasedProjectedMatrix.worldKnownness[1].worldStateSha256);
assert.equal(aliasedProjectedMatrix.worldKnownness[0].knownnessSha256,
  aliasedProjectedMatrix.worldKnownness[1].knownnessSha256);
assert.equal(aliasedProjectedMatrix.perWorld.length, 2);
assert.equal(aliasedProjectedMatrix.predictions.length, 4);
assert.equal(aliasedProjectedMatrix.predictions.every(row =>
  row.worldStateSha256 === aliasedProjectedMatrix.worldKnownness.find(world =>
    world.worldId === row.worldId).worldStateSha256), true);
assert.equal(aliasedProjectedMatrix.probabilitiesAssigned, false);
assert.equal(aliasedProjectedMatrix.worldLikelihoodsAssigned, false);
assert.equal(aliasedProjectedMatrix.weightedProbability, null);
assert.equal(aliasedProjectedMatrix.liveSubmissionAuthorized, false);

// Full-grid R419 v2 inference is separately trained and calibrated under the
// exact R173 semantic simulator identity. Every opponent-policy model must use
// the same training-identity version and exact runtime simulator descriptor.
const projectedV7Matrix = inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: beliefProjection,
  modelBundles: [
    {
      id: 'projected-v7-opponent-a',
      boundModel: boundV7A.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'projected-v7-opponent-b',
      boundModel: boundV7B.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
});
assert.equal(projectedV7Matrix.expectedCellCount, 4);
assert.equal(projectedV7Matrix.completedCellCount, 4);
assert.equal(projectedV7Matrix.predictions.length, 4);
assert.equal(projectedV7Matrix.simulatorTrainingBinding.modelVersion, 7);
assert.equal(projectedV7Matrix.simulatorTrainingBinding.trainingBoundField,
  'full_r173_semantic_identity_v1');
assert.equal(projectedV7Matrix.simulatorTrainingBinding.exactSimulatorSourceIdentityBoundToTraining, true);

assert.throws(() => inference.createDiagnosticWprBeliefProjectionEvaluator({
  modelBundles: [
    {
      id: 'mixed-v6-opponent-a',
      boundModel: boundA.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'mixed-v7-opponent-b',
      boundModel: boundV7B.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MIXED',
'one WPR world-policy grid cannot mix version-only and full-simulator-identity training contracts');

assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: beliefProjection,
  modelBundles: [
    {
      id: 'wrong-simulator-v7-opponent-a',
      boundModel: boundV7A.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    },
    {
      id: 'wrong-simulator-v7-opponent-b',
      boundModel: boundV7B.boundModel,
      featureProvider,
      featureProviderIdentity: providerIdentity,
      featureProviderIdentitySha256: providerIdentitySha256
    }
  ],
  simulatorIdentity: { ...simulatorIdentity, sourceSha256: 'f'.repeat(64) }
}), error => error.code === 'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH',
'the WPR v7 world-policy session rejects a runtime simulator source digest that differs from training');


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
const sharedProviderMatrix = inference.evaluateDiagnosticWprBeliefProjection({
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
assert.throws(() => inference.createDiagnosticWprBeliefProjectionEvaluator({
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
const projectionSession = inference.createDiagnosticWprBeliefProjectionEvaluator({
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

assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: { ...beliefProjection, decisionPointReady: false },
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY');

const tamperedKnownness = structuredClone(beliefProjection);
tamperedKnownness.worldObservations[0].knownnessMap.extraLatentField = 'unknown';
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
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
const exchangeLeakResult = inference.evaluateDiagnosticWprBeliefProjection({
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

// The field prefix alone is authoritative for exchange scope. Optional
// temporalScope/decisionEligible metadata must not be needed to keep a
// same-exchange formula operand out of the decision-time feature provider.
const prefixOnlyExchangeLeak = structuredClone(beliefProjection);
prefixOnlyExchangeLeak.worldObservations[0].features.push({
  field: 'exchange.damage_formula_value',
  value: 123,
  knownness: 'observed_value',
  evidenceClass: 'observed_context'
});
const exchangeProviderRowsBeforePrefixOnlyLeak = exchangeFeatureRowsDeliveredToProvider;
const prefixOnlyExchangeLeakResult = inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: prefixOnlyExchangeLeak,
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
});
assert.equal(prefixOnlyExchangeLeakResult.decisionEligibility.exchangeScopedFeatureRowsExcluded, 1,
  'an exchange.-prefixed row is excluded even without temporalScope metadata');
assert.equal(prefixOnlyExchangeLeakResult.decisionEligibility.exchangeScopedFeatureRowsIncludedInPredictions, false);
assert.equal(exchangeFeatureRowsDeliveredToProvider - exchangeProviderRowsBeforePrefixOnlyLeak, 0,
  'an exchange.-prefixed row without optional scope metadata never reaches either model feature provider');

const conditionalLatestExchangeProfileRow = {
  actorRef: 'enemy:1',
  actorRole: 'opponent',
  field: 'latent_profile.conditional-latest-exchange-profile',
  value: null,
  knownness: 'conditional_hypothesis',
  evidenceClass: 'simulator_assumption',
  temporalScope: 'conditional_composite_exchange_profile',
  decisionEligible: false,
  profileValues: { attackCore: 80, defenseCore: 44 },
  missingEngineFields: ['petAttackContribution'],
  alternativeKind: 'conditional_latest_exchange_profile',
  sourceEventChronologyAuthenticated: false,
  probability: null,
  probabilityStatus: 'uncalibrated_not_assigned'
};
const conditionalProfileLeak = structuredClone(beliefProjection);
conditionalProfileLeak.worldObservations[0].features.push({
  ...conditionalLatestExchangeProfileRow
});
const conditionalProfileResult = inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: conditionalProfileLeak,
  modelBundles: [
    { id: 'conditional-profile-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'conditional-profile-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
});
assert.equal(conditionalProfileResult.decisionEligibility.decisionIneligibleFeatureRowsExcluded, 1);
assert.equal(conditionalProfileResult.decisionEligibility.decisionIneligibleFeatureRowsIncludedInPredictions, false);
assert.equal(decisionIneligibleFeatureRowsDeliveredToProvider, 0,
  'conditional exchange-derived profile hypotheses must be removed before any trained WPR feature provider');

const malformedConditionalProfileVariants = [
  {
    name: 'decision-eligible latest-exchange profile',
    alter: row => ({ ...row, decisionEligible: true })
  },
  {
    name: 'latest-exchange profile missing decision eligibility',
    alter: row => {
      const altered = { ...row };
      delete altered.decisionEligible;
      return altered;
    }
  },
  {
    name: 'latest-exchange profile with asserted chronology',
    alter: row => ({ ...row, sourceEventChronologyAuthenticated: true })
  },
  {
    name: 'latest-exchange profile with assigned probability',
    alter: row => ({ ...row, probability: 0.5, probabilityStatus: 'calibrated' })
  },
  {
    name: 'latest-exchange profile relabelled as observed',
    alter: row => ({ ...row, evidenceClass: 'observed_context' })
  },
  {
    name: 'latest-exchange profile with downgraded temporal scope',
    alter: row => ({ ...row, temporalScope: 'current_profile_unresolved' })
  }
];
for (const variant of malformedConditionalProfileVariants) {
  const malformed = structuredClone(beliefProjection);
  malformed.worldObservations[0].features.push(
    variant.alter(conditionalLatestExchangeProfileRow)
  );
  assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
    featureProjection: malformed,
    modelBundles: [
      { id: 'malformed-conditional-a', boundModel: boundA.boundModel, featureProvider,
        featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
      { id: 'malformed-conditional-b', boundModel: boundB.boundModel, featureProvider,
        featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
    ],
    simulatorIdentity
  }), error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
  variant.name + ' must fail closed before WPR feature projection');
}

const malformedDecisionEligibility = structuredClone(beliefProjection);
malformedDecisionEligibility.worldObservations[0].features.push({
  field: 'latent_profile.malformed-decision-eligibility',
  value: 1,
  decisionEligible: 'false'
});
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: malformedDecisionEligibility,
  modelBundles: [
    { id: 'malformed-eligibility-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'malformed-eligibility-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
'non-Boolean decisionEligible feature flags must fail closed');

// The frozen R557 WPR provider is public-state-only. R246 can also emit
// actor-private inventory/stat rows and chronology-unverified profile
// hypotheses; those rows must be stripped even when decisionEligible is absent.
const nonPublicAndConditionalLeak = structuredClone(beliefProjection);
const singleExchangeProfileRow = {
  actorRef: 'enemy:1',
  actorRole: 'opponent',
  field: 'latent_profile.conditional-exchange-profile-log-4-attacker',
  value: null,
  knownness: 'conditional_hypothesis',
  evidenceClass: 'simulator_assumption',
  temporalScope: 'conditional_single_exchange_profile',
  decisionEligible: false,
  alternativeKind: 'conditional_exchange_snapshot_profile',
  sourceEventChronologyAuthenticated: false,
  probability: null,
  probabilityStatus: 'uncalibrated_not_assigned'
};
const nonPublicAndConditionalRows = [
  {
    field: 'actor_skill.0.name',
    value: 'Hidden Loadout Skill',
    knownness: 'observed_text',
    evidenceClass: 'observed_context',
    temporalScope: 'current_same_response_actor_inventory'
  },
  {
    field: 'skill_inventory.status',
    value: 'complete',
    knownness: 'observed_context',
    evidenceClass: 'observed_context',
    temporalScope: 'current_same_response_actor_inventory'
  },
  {
    field: 'private.attackCore',
    value: 999,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context',
    temporalScope: 'current_decision_state'
  },
  {
    field: 'private_skill_inventory.status',
    value: 'complete',
    knownness: 'observed_context',
    evidenceClass: 'observed_context',
    temporalScope: 'current_same_response_actor_inventory'
  },
  {
    field: 'observed_combat_stat.pet_attack_contribution',
    value: 200,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context',
    temporalScope: 'current_same_response_roster'
  },
  singleExchangeProfileRow,
  {
    field: 'latent_profile.unresolved-build',
    value: null,
    knownness: 'unknown',
    evidenceClass: 'unknown',
    temporalScope: 'current_profile_unresolved'
  },
  {
    field: 'resource_transition.after',
    value: 50,
    knownness: 'observed_numeric_positive',
    evidenceClass: 'observed_context',
    temporalScope: 'event_transition_not_inferred_current_resource'
  }
];
nonPublicAndConditionalLeak.worldObservations[0].features.push(...nonPublicAndConditionalRows);
const nonPublicRowsBefore = nonPublicOrConditionalFeatureRowsDeliveredToProvider;
const nonPublicLeakMatrix = inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: nonPublicAndConditionalLeak,
  modelBundles: [
    { id: 'public-boundary-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'public-boundary-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
});
assert.equal(nonPublicLeakMatrix.worldPolicyGridComplete, true);
assert.equal(
  nonPublicLeakMatrix.decisionEligibility.decisionIneligibleFeatureRowsExcluded,
  nonPublicAndConditionalRows.length,
  'private, inventory, conditional profile, unresolved profile and event-transition rows are all excluded'
);
assert.equal(
  nonPublicOrConditionalFeatureRowsDeliveredToProvider - nonPublicRowsBefore,
  0,
  'unflagged actor-private and conditional values never reach either trained WPR feature provider'
);
assert.equal(
  nonPublicLeakMatrix.decisionEligibility.decisionIneligibleFeatureRowsIncludedInPredictions,
  false
);

const forgedPrivateEligibility = structuredClone(beliefProjection);
forgedPrivateEligibility.worldObservations[0].features.push({
  field: 'private.attackCore',
  value: 999,
  evidenceClass: 'observed_context',
  temporalScope: 'current_decision_state',
  decisionEligible: true
});
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: forgedPrivateEligibility,
  modelBundles: [
    { id: 'forged-private-a', boundModel: boundA.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'forged-private-b', boundModel: boundB.boundModel, featureProvider,
      featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
'actor-private stats cannot be promoted into WPR decision features with a caller Boolean');

const malformedSingleExchangeProfiles = [
  { name: 'single-exchange profile made decision eligible', alter: row => ({ ...row, decisionEligible: true }) },
  { name: 'single-exchange profile relabelled observed', alter: row => ({ ...row, evidenceClass: 'observed_context' }) },
  { name: 'single-exchange profile asserts chronology', alter: row => ({ ...row, sourceEventChronologyAuthenticated: true }) },
  { name: 'single-exchange profile assigns a probability', alter: row => ({ ...row, probability: 0.5, probabilityStatus: 'calibrated' }) },
  { name: 'single-exchange profile changes temporal scope', alter: row => ({ ...row, temporalScope: 'current_decision_state' }) }
];
for (const variant of malformedSingleExchangeProfiles) {
  const malformed = structuredClone(beliefProjection);
  malformed.worldObservations[0].features.push(variant.alter(singleExchangeProfileRow));
  assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
    featureProjection: malformed,
    modelBundles: [
      { id: 'single-exchange-invalid-a', boundModel: boundA.boundModel, featureProvider,
        featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
      { id: 'single-exchange-invalid-b', boundModel: boundB.boundModel, featureProvider,
        featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
    ],
    simulatorIdentity
  }), error => error.code === 'WPR_RUNTIME_FEATURE_PROJECTION_INVALID',
  variant.name + ' must fail closed before reaching the WPR feature provider');
}

const partialWorldInventory = structuredClone(beliefProjection);
partialWorldInventory.coverage = {
  worldCount: 2,
  theoreticalWorldCount: 3,
  worldsComplete: false,
  worldEnumerationStatus: 'incomplete_product_not_enumerated',
  worldsOmitted: 1
};
const partialMatrix = inference.evaluateDiagnosticWprBeliefProjection({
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
assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: inconsistentWorldInventory,
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundB.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_BELIEF_WORLD_COVERAGE_INVALID',
'world inventory omission count must reconcile to the theoretical and emitted world counts');

assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
  featureProjection: beliefProjection,
  modelBundles: [
    { id: 'projected-a', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 },
    { id: 'projected-b', boundModel: boundA.boundModel, featureProvider, featureProviderIdentity: providerIdentity, featureProviderIdentitySha256: providerIdentitySha256 }
  ],
  simulatorIdentity
}), error => error.code === 'WPR_RUNTIME_POLICY_DUPLICATE');

assert.throws(() => inference.evaluateDiagnosticWprBeliefProjection({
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
  const sourceBoundWorldIdentity = Object.freeze({
    ...world(
      'r558-scale-world-' + String(index).padStart(2, '0'),
      scaleEvidenceClasses[index % scaleEvidenceClasses.length],
      hpFraction,
      opponentPressure
    ),
    evidenceRef: beliefProjection.sourceEvidence.responseRef,
    evidenceSha256: beliefProjection.sourceEvidence.sha256
  });
  const worldIdentity = sourceBoundWorldIdentity;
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
  schema: 'veyra.opponent_runtime_state_features.v1.6.0',
  provider: beliefProviderIdentity,
  sourceEvidence: beliefProjection.sourceEvidence,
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
const scaleSession = inference.createDiagnosticWprBeliefProjectionEvaluator({
  modelBundles: scaleWorkload.modelBundles,
  simulatorIdentity,
  maxWorldPolicyCells: 256
});
const sessionPreparationMs = Number(process.hrtime.bigint() - sessionPreparationStart) / 1e6;
assert.equal(inference.isTrustedWprBeliefProjectionEvaluatorSession(scaleSession), false,
  'caller-callback diagnostic evaluator sessions never receive a same-realm trust capability');
assert.equal(inference.isTrustedWprBeliefProjectionEvaluatorSession({ ...scaleSession }), false,
  'a copied evaluator-shaped object does not inherit the private session capability');
assert.throws(() => inference.assertTrustedWprBeliefProjectionEvaluatorSession({ ...scaleSession }),
  error => error.code === 'WPR_RUNTIME_TRUSTED_EVALUATOR_SESSION_REQUIRED');
const coldCallStart = process.hrtime.bigint();
const coldCallResult = inference.evaluateDiagnosticWprBeliefProjection(scaleWorkload);
const coldOneShotLatencyMs = Number(process.hrtime.bigint() - coldCallStart) / 1e6;
const sessionProviderCallsBefore = featureProviderInvocationCount;
const sessionParityResult = scaleSession.evaluate(scaleProjection);
assert.equal(featureProviderInvocationCount - sessionProviderCallsBefore, scaleWorldObservations.length,
  'the prepared session extracts and vectorizes one feature projection per world, not once per policy cell');
assert.deepEqual(sessionParityResult.predictions, coldCallResult.predictions,
  'prepared-session predictions must exactly match one-shot population-bound evaluation');
assert.equal(inference.isTrustedWprBeliefProjectionResult(sessionParityResult), false,
  'caller-callback diagnostic projection results never receive a trust capability');
assert.equal(Object.isFrozen(sessionParityResult), true);
assert.equal(Object.isFrozen(sessionParityResult.decisionPointIdentity), true);
assert.equal(Object.isFrozen(sessionParityResult.decisionPointIdentity.decisionCursor), true);
assert.equal(Object.isFrozen(sessionParityResult.predictions), true);
assert.equal(Object.isFrozen(sessionParityResult.predictions[0]), true);
assert.equal(Object.isFrozen(sessionParityResult.predictions[0].opponentPolicyIdentity), true);
assert.equal(Object.getPrototypeOf(sessionParityResult.predictions[0].opponentPolicyIdentity), Object.prototype,
  'trusted results preserve the established plain-object public data shape');
assert.equal(Object.isFrozen(sessionParityResult.worldInventory), true);
assert.throws(() => {
  sessionParityResult.predictions[0].probability = 0.0001;
}, TypeError, 'a trusted probability cell cannot be rewritten after evaluation');
assert.throws(() => {
  sessionParityResult.decisionPointIdentity.decisionCursor.turnNo = 999;
}, TypeError, 'trusted decision-cursor provenance cannot be rewritten after evaluation');
assert.throws(() => {
  sessionParityResult.predictions.push(sessionParityResult.predictions[0]);
}, TypeError, 'the trusted matrix cannot have cells appended after evaluation');
assert.equal(inference.isTrustedWprBeliefProjectionResult(coldCallResult), false,
  'one-shot callback-backed diagnostic evaluation remains untrusted');
assert.equal(inference.isTrustedWprBeliefProjectionResult({ ...sessionParityResult }), false,
  'a spread/JSON-style copy of the prediction grid cannot retain its private trust capability');
assert.throws(() => inference.assertTrustedWprBeliefProjectionResult({ ...sessionParityResult }),
  error => error.code === 'WPR_RUNTIME_TRUSTED_EVALUATION_REQUIRED');

const scaleBaselineEvaluators = scaleWorkload.modelBundles.map((bundle, index) => {
  const domain = scaleBoundModels[index].domain;
  const opponentPolicyIdentity = {
    id: domain.opponentPolicyId,
    version: domain.opponentPolicyVersion,
    configSha256: domain.opponentPolicyConfigSha256
  };
  const contextTemplate = makeContext(domain, opponentPolicyIdentity, scaleWorldObservations[0].worldIdentity);
  const { worldIdentity: ignoredWorldIdentity, ...contextBase } = contextTemplate;
  return {
    id: bundle.id,
    domain,
    opponentPolicyIdentity,
    contextBase: Object.freeze(contextBase),
    evaluator: inference.createPopulationBoundWprEvaluator({
      boundModel: bundle.boundModel,
      featureProvider: bundle.featureProvider,
      featureProviderIdentity: bundle.featureProviderIdentity,
      featureProviderIdentitySha256: bundle.featureProviderIdentitySha256,
      id: bundle.id
    })
  };
});
function evaluateScalePerPolicyBaseline() {
  const predictions = [];
  for (const observation of scaleWorldObservations) {
    for (const bundle of scaleBaselineEvaluators) {
      const prediction = bundle.evaluator.evaluate(observation, {
        ...bundle.contextBase,
        worldIdentity: observation.worldIdentity
      });
      predictions.push({
        worldId: observation.worldIdentity.worldId,
        opponentPolicyIdentity: bundle.opponentPolicyIdentity,
        prediction
      });
    }
  }
  return inference.evaluateWprConditionalWorldMatrix({
    decisionPointIdentity,
    stateWorlds: scaleWorldObservations.map(observation => observation.worldIdentity),
    opponentPolicies: scaleBaselineEvaluators.map(bundle => bundle.opponentPolicyIdentity),
    predictions
  });
}
const baselineProviderCallsBefore = featureProviderInvocationCount;
const scalePerPolicyBaseline = evaluateScalePerPolicyBaseline();
assert.equal(featureProviderInvocationCount - baselineProviderCallsBefore, 256,
  'the direct per-policy evaluator rebuilds the feature projection for every world-policy cell');
assert.deepEqual(scalePerPolicyBaseline.predictions, sessionParityResult.predictions,
  'shared numeric-vector preparation preserves every per-policy WPR prediction exactly');
assert.equal(scalePerPolicyBaseline.completedCellCount, 256);

const scaleLatenciesMs = [];
const baselineLatenciesMs = [];
const scaleCpuStart = process.cpuUsage();
const scaleMemoryStart = process.memoryUsage();
const scaleWallStart = process.hrtime.bigint();
for (let attempt = 0; attempt < 55; attempt++) {
  let callsBefore = featureProviderInvocationCount;
  let started = process.hrtime.bigint();
  const result = scaleSession.evaluate(scaleProjection);
  let elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  assert.equal(featureProviderInvocationCount - callsBefore, 32);
  assert.equal(result.expectedCellCount, 256);
  assert.equal(result.completedCellCount, 256);
  assert.equal(result.worldPolicyGridComplete, true);
  assert.equal(result.probabilitiesAssigned, false);
  assert.equal(result.worldLikelihoodsAssigned, false);
  assert.equal(result.weightedProbability, null);
  assert.equal(result.predictions.length, 256);
  if (attempt >= 5) scaleLatenciesMs.push(elapsedMs);

  callsBefore = featureProviderInvocationCount;
  started = process.hrtime.bigint();
  const baseline = evaluateScalePerPolicyBaseline();
  elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  assert.equal(featureProviderInvocationCount - callsBefore, 256);
  assert.equal(baseline.completedCellCount, 256);
  assert.deepEqual(baseline.predictions, result.predictions,
    'the per-policy reference remains prediction-identical to the shared-vector path');
  if (attempt >= 5) baselineLatenciesMs.push(elapsedMs);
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
const baselineTotalMeasuredMs = baselineLatenciesMs.reduce((sum, value) => sum + value, 0);
const sessionP50 = nearestRankPercentile(scaleLatenciesMs, 0.50);
const baselineP50 = nearestRankPercentile(baselineLatenciesMs, 0.50);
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
  featureProviderExtractionsPerRun: {
    sharedSession: 32,
    directPerPolicyReference: 256,
    reductionPercent: 87.5
  },
  steadyStateSessionLatencyMs: {
    p50: sessionP50,
    p95: nearestRankPercentile(scaleLatenciesMs, 0.95),
    p99: nearestRankPercentile(scaleLatenciesMs, 0.99),
    mean: scaleTotalMeasuredMs / scaleLatenciesMs.length
  },
  directPerPolicyReferenceLatencyMs: {
    p50: baselineP50,
    p95: nearestRankPercentile(baselineLatenciesMs, 0.95),
    p99: nearestRankPercentile(baselineLatenciesMs, 0.99),
    mean: baselineTotalMeasuredMs / baselineLatenciesMs.length
  },
  p50SpeedupAgainstDirectPerPolicyReference: baselineP50 / sessionP50,
  throughputCellsPerSecond: scaleTotalCells / (scaleTotalMeasuredMs / 1000),
  directPerPolicyReferenceCellsPerSecond: (256 * baselineLatenciesMs.length) / (baselineTotalMeasuredMs / 1000),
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
