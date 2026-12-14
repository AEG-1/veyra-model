'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const policyRuntime = require('../src/strategy/policy_runtime.js');
const { sha256Hex } = require('../src/core/sha256.js');

function test(name, fn) {
  try {
    fn();
    process.stdout.write('ok - ' + name + '\n');
  } catch (error) {
    process.stderr.write('not ok - ' + name + '\n' + (error.stack || error) + '\n');
    process.exitCode = 1;
  }
}
function providerIdentity() {
  return {
    schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
    id: 'r558-public-state-feature-fixture',
    version: 'fixture-v1',
    configSha256: 'a'.repeat(64),
    sourceSha256: 'b'.repeat(64)
  };
}
function makeBundle(opponentId, coefficientScale = 1) {
  const provider = providerIdentity();
  const providerSha = Learning.digest(provider);
  const featureNames = ['ownHpFraction', 'opponentHpFraction'];
  const clusters = Array.from({ length: 10 }, (_, index) => 'fixture-root-cluster-' + String(index).padStart(2, '0')).sort();
  const roots = clusters.map((cluster, index) => ({
    cluster,
    initialStateSha256: sha256Hex({ schema: 'fixture-r558-root', cluster, index })
  })).sort((left, right) => left.initialStateSha256.localeCompare(right.initialStateSha256));
  const hashes = roots.map(row => row.initialStateSha256);
  const trainingRowsSha256 = sha256Hex({ schema: 'synthetic-r558-training-rows', opponentId });
  const trainerOptions = { epochs: 100, learningRate: 0.05, lambda: 0.01 };
  const policyIdentity = {
    id: 'own-engine-policy',
    version: 'own-v1',
    configSha256: 'c'.repeat(64)
  };
  const simulatorIdentity = {
    schema: 'veyra.engine.simulator_identity.r558.v1',
    id: 'maintained-engine-simulator',
    version: 'simulator-v1',
    configSha256: 'd'.repeat(64),
    sourceSha256: 'e'.repeat(64)
  };
  const populationContract = {
    schema: 'veyra.wpr.population_domain.r419.v1',
    populationId: 'engine_vs_defense_ai',
    matchMode: '1v1',
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId: policyIdentity.id,
    policyVersion: policyIdentity.version,
    policyConfigSha256: policyIdentity.configSha256,
    simulatorVersion: simulatorIdentity.version,
    opponentPolicyId: opponentId,
    opponentPolicyVersion: 'opponent-v1',
    opponentPolicyConfigSha256: sha256Hex({ opponentId }),
    teammatePolicyId: null,
    teammatePolicyVersion: null,
    teammatePolicyConfigSha256: null,
    controllerCounts: {
      ally: { engine: 1, gameAi: 0, player: 0 },
      enemy: { engine: 0, gameAi: 1, player: 0 }
    },
    startingAliveCounts: { ally: 1, enemy: 1 }
  };
  const coefficients = [0.05 * coefficientScale, 2.2 * coefficientScale, -1.7 * coefficientScale];
  const counts = {
    totalRollouts: 200,
    decisiveRollouts: 180,
    drawRollouts: 20,
    policySideWins: 90,
    opponentSideWins: 90
  };
  const modelCore = {
    policyId: policyIdentity.id,
    policyVersion: policyIdentity.version,
    policyConfigSha256: policyIdentity.configSha256,
    simulatorVersion: simulatorIdentity.version,
    rolloutFeatureProviderIdentity: provider,
    rolloutFeatureProviderIdentitySha256: providerSha,
    featureNames,
    coefficients,
    outcomeTarget: 'policy_side_win_conditional_on_non_draw',
    drawTreatment: 'excluded_from_binary_fit_and_binary_metrics',
    trainingOutcomeCounts: counts,
    trainingDecisiveInitialStateClusterCount: clusters.length,
    trainingDecisiveInitialStateClustersSha256: sha256Hex(clusters),
    trainingDrawOnlyInitialStateClusterCount: 0,
    trainingRowsSha256,
    trainingInitialStateClusters: clusters,
    trainingInitialStateHashes: hashes,
    trainingRootIdentities: roots,
    trainerOptions
  };
  const model = {
    kind: 'engine_self_play_wpr',
    version: 6,
    policyId: policyIdentity.id,
    policyVersion: policyIdentity.version,
    policyConfigSha256: policyIdentity.configSha256,
    simulatorVersion: simulatorIdentity.version,
    rolloutFeatureProviderIdentity: provider,
    rolloutFeatureProviderIdentitySha256: providerSha,
    featureNames,
    coefficients,
    outcomeTarget: modelCore.outcomeTarget,
    drawTreatment: modelCore.drawTreatment,
    trainingOutcomeCounts: counts,
    trainingDecisiveInitialStateClusterCount: clusters.length,
    trainingDecisiveInitialStateClustersSha256: modelCore.trainingDecisiveInitialStateClustersSha256,
    trainingDrawOnlyInitialStateClusterCount: 0,
    trainingRolloutCount: counts.totalRollouts,
    trainingRowsSha256,
    trainingInitialStateClusters: clusters,
    trainingInitialStateHashes: hashes,
    trainingRootIdentities: roots,
    trainerOptions,
    modelSha256: sha256Hex(modelCore)
  };

  const foldCount = 2;
  const orderedFoldKeys = clusters.map(cluster => ({
    cluster,
    key: Learning.digest({ schema: 'R369_WPR_CAL_FOLD', cluster })
  })).sort((left, right) => left.key.localeCompare(right.key));
  const foldByCluster = new Map();
  orderedFoldKeys.forEach((row, index) => foldByCluster.set(row.cluster, index % foldCount));
  const foldAssignments = clusters.map(cluster => ({ cluster, foldIndex: foldByCluster.get(cluster) }));
  const evaluatorCore = {
    schema: 'veyra.r369.wpr_calibration_evaluator_identity.v2',
    id: 'engine_learning_pipeline.r369.cross_fitted_wpr_calibration',
    version: 2,
    implementationSha256: 'f'.repeat(64)
  };
  const evaluatorIdentity = {
    ...evaluatorCore,
    identitySha256: Learning.digest(evaluatorCore)
  };
  const modelBindingCore = {
    schema: 'veyra.r369.wpr_calibration_model_binding.v1',
    modelSha256: model.modelSha256,
    trainingRowsSha256,
    trainingInitialStateClusters: clusters,
    trainingInitialStateHashes: hashes,
    trainingRootIdentities: roots,
    trainingRootIdentitiesSha256: Learning.digest(roots),
    featureNames,
    featureNamesSha256: Learning.digest(featureNames),
    policyIdentity,
    simulatorVersion: simulatorIdentity.version,
    trainerOptions,
    trainerOptionsSha256: Learning.digest(trainerOptions),
    rolloutFeatureProviderIdentity: provider,
    rolloutFeatureProviderIdentitySha256: providerSha,
    foldCount,
    foldAssignments,
    foldAssignmentsSha256: Learning.digest(foldAssignments),
    calibrationMethod: 'platt',
    evaluatorIdentity
  };
  const calibration = {
    version: 2,
    kind: 'cluster_cross_fitted_platt',
    coefficients: { intercept: 0.08, slope: 1.04 },
    trainingClusters: clusters,
    trainingInitialStateHashes: hashes,
    trainingRootIdentities: roots,
    outOfFoldCount: 100,
    foldCount,
    foldAssignments,
    rolloutFeatureProviderIdentity: provider,
    rolloutFeatureProviderIdentitySha256: providerSha,
    modelBinding: {
      ...modelBindingCore,
      bindingSha256: Learning.digest(modelBindingCore)
    }
  };
  calibration.calibrationSha256 = Learning.digest(calibration);
  const populationContractSha256 = Learning.digest(populationContract);
  const calibrationBindingCore = {
    schema: 'veyra.wpr.population_calibration_binding.r419.v1',
    modelSha256: model.modelSha256,
    trainingRowsSha256,
    featureNamesSha256: Learning.digest(featureNames),
    populationContractSha256,
    trainingInitialStateClusters: clusters,
    calibrationSha256: calibration.calibrationSha256
  };
  const calibrationBinding = {
    ...calibrationBindingCore,
    calibration,
    bindingSha256: Learning.digest(calibrationBindingCore)
  };
  const boundCore = {
    schema: 'veyra.wpr.population_bound_model.r419.v1',
    modelSha256: model.modelSha256,
    trainingRowsSha256,
    populationContract,
    populationContractSha256,
    trainingInitialStateClusters: clusters,
    trainingInitialStateHashes: hashes,
    calibrationBindingSha256: calibrationBinding.bindingSha256
  };
  const boundModel = {
    ...boundCore,
    calibrationBinding,
    model,
    bindingSha256: Learning.digest(boundCore)
  };
  return {
    id: 'bundle-' + opponentId,
    boundModel,
    featureProviderIdentity: provider,
    featureProviderIdentitySha256: providerSha,
    featureProvider: observation => ({
      ownHpFraction: observation.ownHpFraction,
      opponentHpFraction: observation.opponentHpFraction
    }),
    simulatorIdentity
  };
}
const point = {
  schema: 'veyra.strategic_move.decision_point_identity.r558.v1',
  actorId: 'own-actor',
  side: 'ally',
  decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 19 },
  rootStateSha256: sha256Hex({ fixture: 'root-state' }),
  candidateSetSha256: sha256Hex({ fixture: 'same-candidate-set' }),
  candidateCount: 2
};
const beliefProviderIdentity = {
  schema: 'veyra.opponent_state_belief_provider.r558.v1',
  id: 'actor-specific-opponent-belief-fixture',
  version: 'fixture-v1',
  configSha256: '1'.repeat(64),
  sourceSha256: '2'.repeat(64)
};
const simulatorIdentity = {
  schema: 'veyra.engine.simulator_identity.r558.v1',
  id: 'maintained-engine-simulator',
  version: 'simulator-v1',
  configSha256: 'd'.repeat(64),
  sourceSha256: 'e'.repeat(64)
};
const knownness = {
  schema: 'veyra.opponent_state.belief_knownness.r558.v1',
  status: 'latent',
  totalFields: 4,
  knownFields: 2,
  unknownFields: 1,
  latentFields: 1,
  summarySha256: sha256Hex({ known: 2, unknown: 1, latent: 1 })
};
const modelBundles = [
  makeBundle('defense-policy-alpha', 1),
  makeBundle('defense-policy-beta', 1.15)
];
function buildCells() {
  const cells = [];
  const worlds = [
    { id: 'state-world-a', ownHpFraction: 0.85, opponentHpFraction: 0.72 },
    { id: 'state-world-b', ownHpFraction: 0.62, opponentHpFraction: 0.48 }
  ];
  for (const world of worlds) {
    for (const bundle of modelBundles) {
      const domain = bundle.boundModel.populationContract;
      cells.push({
        worldId: world.id,
        worldStateSha256: sha256Hex({ world: world.id, ownHp: world.ownHpFraction, opponentHp: world.opponentHpFraction }),
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r558/' + world.id,
        evidenceSha256: sha256Hex({ evidence: world.id }),
        beliefProviderIdentity,
        knownness,
        decisionCursor: point.decisionCursor,
        decisionPoint: point,
        ownPolicyIdentity: {
          id: domain.policyId, version: domain.policyVersion, configSha256: domain.policyConfigSha256
        },
        opponentPolicyIdentity: {
          id: domain.opponentPolicyId, version: domain.opponentPolicyVersion,
          configSha256: domain.opponentPolicyConfigSha256
        },
        simulatorIdentity,
        modelBundleId: bundle.id,
        horizonPlies: 6,
        observation: {
          ownHpFraction: world.ownHpFraction,
          opponentHpFraction: world.opponentHpFraction
        },
        populationContext: {
          controllerCounts: domain.controllerCounts,
          startingAliveCounts: domain.startingAliveCounts,
          populationContractSha256: bundle.boundModel.populationContractSha256,
          matchMode: domain.matchMode
        }
      });
    }
  }
  return cells;
}
function gridInput(overrides = {}) {
  const worldCells = buildCells();
  return {
    decisionPoint: point,
    worldInventory: { complete: false },
    coverage: {
      expectedCellCount: 4,
      completedCellCount: 4,
      missingCellKeys: [],
      gridComplete: true
    },
    worldCells,
    ...overrides
  };
}
function evaluator() {
  return policyRuntime.createWprMultiWorldEvaluator({ modelBundles, maxCells: 16 });
}

test('R558 browser-runtime WPR evaluates the exact R419 v6 model/calibration identity per policy-world cell', () => {
  const result = evaluator().evaluateGrid(gridInput());
  assert.equal(result.schema, 'veyra.wpr.multi_world_conditional_inference.r558.v1');
  assert.equal(result.worldCount, 2);
  assert.equal(result.opponentPolicyCount, 2);
  assert.equal(result.enumeratedCellCount, 4);
  assert.equal(result.worldInventoryComplete, false,
    'a bounded latent-world inventory cannot be represented as exhaustive');
  assert.equal(result.worldPolicyGridComplete, true);
  assert.equal(result.cells.every(row => Number.isFinite(row.conditionalProbability)
    && row.conditionalProbability >= 0 && row.conditionalProbability <= 1), true);
  assert.equal(result.conditionalPredictionRange.minimum,
    Math.min(...result.cells.map(row => row.conditionalProbability)));
  assert.equal(result.conditionalPredictionRange.maximum,
    Math.max(...result.cells.map(row => row.conditionalProbability)));
  assert.equal(result.conditionalPredictionRange.worldLikelihoodsAssigned, false);
  assert.equal(result.conditionalPredictionRange.opponentPolicyLikelihoodsAssigned, false);
  assert.equal(result.conditionalPredictionRange.weightedExpectationComputed, false);
  assert.equal(result.qualification, 'not_qualified_no_live_match_prediction_claim');
  assert.equal(result.trainingRootsAccessed, false);
  assert.equal(result.untouchedPartitionsAccessed, false);
  assert.equal(result.liveSubmissionAuthorized, false);
  assert.equal(Object.hasOwn(result, 'overallWinProbability'), false);
});

test('R558 WPR rejects a changed decision cutoff or root identity', () => {
  const changedCursor = gridInput();
  changedCursor.worldCells[0] = {
    ...changedCursor.worldCells[0],
    decisionCursor: { ...point.decisionCursor, eventOrder: point.decisionCursor.eventOrder + 1 }
  };
  assert.throws(() => evaluator().evaluateGrid(changedCursor),
    error => error.code === 'WPR_MULTI_WORLD_DECISION_POINT_MISMATCH');
  const changedRoot = gridInput();
  changedRoot.decisionPoint = { ...point, rootStateSha256: sha256Hex('different-root') };
  assert.throws(() => evaluator().evaluateGrid(changedRoot),
    error => error.code === 'WPR_MULTI_WORLD_DECISION_POINT_MISMATCH');
});

test('R558 WPR rejects a wrong policy, simulator or population binding for a world cell', () => {
  const wrongPolicy = gridInput();
  wrongPolicy.worldCells[0] = {
    ...wrongPolicy.worldCells[0],
    opponentPolicyIdentity: { ...wrongPolicy.worldCells[0].opponentPolicyIdentity, version: 'stale' }
  };
  assert.throws(() => evaluator().evaluateGrid(wrongPolicy),
    error => error.code === 'WPR_MULTI_WORLD_POLICY_SIMULATOR_MISMATCH');
  const wrongSimulator = gridInput();
  wrongSimulator.worldCells[0] = {
    ...wrongSimulator.worldCells[0],
    simulatorIdentity: { ...simulatorIdentity, configSha256: '9'.repeat(64) }
  };
  assert.throws(() => evaluator().evaluateGrid(wrongSimulator),
    error => error.code === 'WPR_MULTI_WORLD_POLICY_SIMULATOR_MISMATCH');
  const wrongPopulation = gridInput();
  wrongPopulation.worldCells[0] = {
    ...wrongPopulation.worldCells[0],
    populationContext: {
      ...wrongPopulation.worldCells[0].populationContext,
      populationContractSha256: sha256Hex('wrong-population')
    }
  };
  assert.throws(() => evaluator().evaluateGrid(wrongPopulation),
    error => error.code === 'WPR_MULTI_WORLD_POPULATION_MISMATCH');
});

test('R558 WPR requires exact state-world x opponent-policy coverage and consistent evidence', () => {
  const missing = gridInput();
  missing.worldCells.pop();
  missing.coverage = {
    expectedCellCount: 4, completedCellCount: 3,
    missingCellKeys: ['missing-cell'], gridComplete: false
  };
  assert.throws(() => evaluator().evaluateGrid(missing),
    error => error.code === 'WPR_MULTI_WORLD_COVERAGE_INCOMPLETE');
  const mixedEvidence = gridInput();
  mixedEvidence.worldCells[1] = {
    ...mixedEvidence.worldCells[1],
    evidenceSha256: sha256Hex('different-evidence-for-same-world')
  };
  assert.throws(() => evaluator().evaluateGrid(mixedEvidence),
    /changes evidence, belief or knownness identity/);
});

test('R558 WPR rejects tampered calibration/model/provider identities before inference', () => {
  const tampered = structuredClone(modelBundles[0].boundModel);
  tampered.calibrationBinding.calibration.coefficients.intercept += 0.1;
  const badBundle = {
    ...modelBundles[0],
    boundModel: tampered
  };
  assert.throws(() => policyRuntime.createWprMultiWorldEvaluator({
    modelBundles: [badBundle, modelBundles[1]]
  }), error => error.code === 'WPR_MULTI_WORLD_CALIBRATION_INVALID');
  const wrongProvider = {
    ...modelBundles[0],
    featureProviderIdentity: { ...modelBundles[0].featureProviderIdentity, version: 'stale' }
  };
  assert.throws(() => policyRuntime.createWprMultiWorldEvaluator({
    modelBundles: [wrongProvider, modelBundles[1]]
  }), error => error.code === 'WPR_MULTI_WORLD_FEATURE_PROVIDER_MISMATCH');
});

test('R558 WPR rejects incomplete/malformed belief knownness and unknown cell fields', () => {
  const brokenKnownness = gridInput();
  brokenKnownness.worldCells[0] = {
    ...brokenKnownness.worldCells[0],
    knownness: { ...knownness, totalFields: 5 }
  };
  assert.throws(() => evaluator().evaluateGrid(brokenKnownness),
    /field counts do not reconcile/);
  const extra = gridInput();
  extra.worldCells[0] = { ...extra.worldCells[0], unboundProbability: 0.5 };
  assert.throws(() => evaluator().evaluateGrid(extra),
    /must contain exactly/);
});

test('R558 WPR does not accept a claimed exhaustive hidden-state inventory without its evidence receipt', () => {
  const claimed = gridInput({ worldInventory: { complete: true } });
  assert.throws(() => evaluator().evaluateGrid(claimed),
    /worldInventory must declare false or include an exact completeness receipt/);
});

console.log('R558 WPR multi-world inference contract passed; synthetic model/calibration fixtures are not training or qualification evidence.');
