'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const Population = require('../training/wpr/engine_selfplay_wpr_population.js');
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

function makeCrossFitFixtureRollouts() {
  const policy = {
    id: 'r369-cross-fit-contract-policy',
    version: 'synthetic-fixture-v1',
    configSha256: Learning.digest('r369-cross-fit-contract-policy-v1')
  };
  const providerIdentity = Object.freeze({
    schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
    id: 'r369-cross-fit-contract-feature-provider',
    version: 'fixture-v1',
    configSha256: Learning.digest('r369-cross-fit-contract-feature-config-v1'),
    sourceSha256: Learning.digest('r369-cross-fit-contract-feature-source-v1')
  });
  const providerIdentitySha256 = Learning.digest(providerIdentity);
  const rows = [];
  for (let clusterIndex = 0; clusterIndex < 14; clusterIndex++) {
    const cluster = 'r369-cross-fit-root-' + String(clusterIndex).padStart(2, '0');
    const snapshot = {
      schema: 'r369.cross_fit.synthetic_root.v1',
      rootIndex: clusterIndex,
      simulatorVersion: 'r557-cross-fit-fixture-v1'
    };
    const initialStateSha256 = Learning.digest(snapshot);
    for (let rowIndex = 0; rowIndex < 10; rowIndex++) {
      const outcome = rowIndex < 4 ? 'ally' : rowIndex < 8 ? 'enemy' : 'draw';
      const features = {
        signal: outcome === 'ally' ? 0.8 + clusterIndex * 0.002
          : outcome === 'enemy' ? -0.8 - clusterIndex * 0.002 : 0,
        rootOffset: (clusterIndex - 6.5) / 14
      };
      rows.push({
        provenance: { kind: 'engine_self_play', historicalWinnerLabel: false, humanActionLabels: false },
        complete: true,
        terminal: true,
        outcome,
        policyId: policy.id,
        policyVersion: policy.version,
        policyConfigSha256: policy.configSha256,
        simulatorVersion: 'r557-cross-fit-fixture-v1',
        deterministicNoLuck: true,
        initialStateCluster: cluster,
        initialStateSha256,
        initialStateSnapshot: structuredClone(snapshot),
        stateFeaturesSha256: Learning.digest(features),
        features,
        rolloutFeatureProviderIdentity: structuredClone(providerIdentity),
        rolloutFeatureProviderIdentitySha256: providerIdentitySha256
      });
    }
  }
  return { rows, policy, providerIdentity, providerIdentitySha256 };
}

function makeBundle(opponentId) {
  const fixture = makeCrossFitFixtureRollouts();
  const simulatorIdentity = {
    schema: 'veyra.engine.simulator_identity.r558.v1',
    id: 'maintained-engine-simulator',
    version: 'r557-cross-fit-fixture-v1',
    configSha256: Learning.digest('r558-simulator-config-v1'),
    sourceSha256: Learning.digest('r558-simulator-source-v1')
  };
  const domainContract = {
    schema: 'veyra.wpr.population_domain.r419.v1',
    populationId: 'engine_vs_defense_ai',
    matchMode: '1v1',
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId: fixture.policy.id,
    policyVersion: fixture.policy.version,
    policyConfigSha256: fixture.policy.configSha256,
    simulatorVersion: simulatorIdentity.version,
    opponentPolicyId: opponentId,
    opponentPolicyVersion: 'opponent-v1',
    opponentPolicyConfigSha256: Learning.digest({ opponentId }),
    teammatePolicyId: null,
    teammatePolicyVersion: null,
    teammatePolicyConfigSha256: null,
    controllerCounts: {
      ally: { engine: 1, gameAi: 0, player: 0 },
      enemy: { engine: 0, gameAi: 1, player: 0 }
    },
    startingAliveCounts: { ally: 1, enemy: 1 }
  };
  const validatedDomain = Population.validatePopulationDomain(domainContract);
  const rows = fixture.rows.map(row => ({
    ...row,
    populationContractSha256: validatedDomain.sha256,
    populationId: domainContract.populationId,
    matchMode: domainContract.matchMode,
    controllerCounts: domainContract.controllerCounts,
    startingAliveCounts: domainContract.startingAliveCounts
  }));
  const model = Learning.trainWpr({
    rollouts: rows,
    featureNames: ['signal', 'rootOffset'],
    policyId: fixture.policy.id,
    policyVersion: fixture.policy.version,
    policyConfigSha256: fixture.policy.configSha256,
    epochs: 250,
    learningRate: 0.05,
    lambda: 0.01
  });
  const calibration = Population.fitWprPopulationCalibration({
    model,
    trainingRollouts: rows,
    domainContract,
    method: 'platt',
    trainingOptions: { epochs: 250, learningRate: 0.05, lambda: 0.01 }
  });
  const boundModel = Population.bindWprModelToPopulation({
    model,
    trainingRollouts: rows,
    domainContract,
    calibration
  });
  const featureProvider = observation => ({
    signal: observation.signal,
    rootOffset: observation.rootOffset
  });
  return {
    id: 'bundle-' + opponentId,
    boundModel,
    featureProviderIdentity: fixture.providerIdentity,
    featureProviderIdentitySha256: fixture.providerIdentitySha256,
    featureProvider,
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
  makeBundle('defense-policy-alpha'),
  makeBundle('defense-policy-beta')
];

function buildCells() {
  const cells = [];
  const worlds = [
    { id: 'state-world-a', signal: 0.82, rootOffset: -0.25, ownHp: 0.85, opponentHp: 0.72 },
    { id: 'state-world-b', signal: -0.68, rootOffset: 0.25, ownHp: 0.62, opponentHp: 0.48 }
  ];
  for (const world of worlds) {
    for (const bundle of modelBundles) {
      const domain = bundle.boundModel.populationContract;
      cells.push({
        worldId: world.id,
        worldStateSha256: sha256Hex({ world: world.id, ownHp: world.ownHp, opponentHp: world.opponentHp }),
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
        simulatorIdentity: bundle.simulatorIdentity,
        modelBundleId: bundle.id,
        horizonPlies: 6,
        observation: { signal: world.signal, rootOffset: world.rootOffset },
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

function resealBoundCalibration(boundModel) {
  const calibrationBinding = boundModel.calibrationBinding;
  const calibration = calibrationBinding.calibration;
  const { calibrationSha256: ignored, ...calibrationBody } = calibration;
  calibration.calibrationSha256 = Learning.digest(calibrationBody);
  calibrationBinding.calibrationSha256 = calibration.calibrationSha256;
  const calibrationCore = {
    schema: calibrationBinding.schema,
    modelSha256: calibrationBinding.modelSha256,
    trainingRowsSha256: calibrationBinding.trainingRowsSha256,
    featureNamesSha256: calibrationBinding.featureNamesSha256,
    populationContractSha256: calibrationBinding.populationContractSha256,
    trainingInitialStateClusters: calibrationBinding.trainingInitialStateClusters,
    calibrationSha256: calibrationBinding.calibrationSha256
  };
  calibrationBinding.bindingSha256 = Learning.digest(calibrationCore);
  boundModel.calibrationBindingSha256 = calibrationBinding.bindingSha256;
  const boundCore = {
    schema: boundModel.schema,
    modelSha256: boundModel.modelSha256,
    trainingRowsSha256: boundModel.trainingRowsSha256,
    populationContract: boundModel.populationContract,
    populationContractSha256: boundModel.populationContractSha256,
    trainingInitialStateClusters: boundModel.trainingInitialStateClusters,
    trainingInitialStateHashes: boundModel.trainingInitialStateHashes,
    calibrationBindingSha256: calibrationBinding.bindingSha256
  };
  boundModel.bindingSha256 = Learning.digest(boundCore);
  return boundModel;
}

test('R558 browser-runtime WPR evaluates real R369/R419-bound synthetic models per policy-world cell', () => {
  const result = evaluator().evaluateGrid(gridInput());
  assert.equal(result.schema, 'veyra.wpr.multi_world_conditional_inference.r558.v1');
  assert.equal(result.worldCount, 2);
  assert.equal(result.opponentPolicyCount, 2);
  assert.equal(result.enumeratedCellCount, 4);
  assert.equal(result.worldInventoryComplete, false);
  assert.equal(result.worldPolicyGridComplete, true);
  assert.equal(result.cells.every(row => Number.isFinite(row.conditionalProbability)
    && row.conditionalProbability >= 0 && row.conditionalProbability <= 1), true);
  assert.equal(result.conditionalPredictionRange.minimum,
    Math.min(...result.cells.map(row => row.conditionalProbability)));
  assert.equal(result.conditionalPredictionRange.maximum,
    Math.max(...result.cells.map(row => row.conditionalProbability)));
  assert.equal(result.conditionalPredictionRange.span > 0, true);
  assert.equal(result.conditionalPredictionRange.worldLikelihoodsAssigned, false);
  assert.equal(result.conditionalPredictionRange.opponentPolicyLikelihoodsAssigned, false);
  assert.equal(result.conditionalPredictionRange.weightedExpectationComputed, false);
  assert.equal(result.qualification, 'not_qualified_no_live_match_prediction_claim');
  assert.equal(result.trainingRootsAccessed, false);
  assert.equal(result.untouchedPartitionsAccessed, false);
  assert.equal(result.liveSubmissionAuthorized, false);
  assert.equal(Object.hasOwn(result, 'overallWinProbability'), false);
  process.stdout.write('R558 R369 evaluator implementation SHA-256: '
    + modelBundles[0].boundModel.calibrationBinding.calibration.modelBinding.evaluatorIdentity.implementationSha256 + '\n');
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
    simulatorIdentity: { ...wrongSimulator.worldCells[0].simulatorIdentity, configSha256: '9'.repeat(64) }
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
  const badBundle = { ...modelBundles[0], boundModel: tampered };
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

test('R558 WPR rejects a calibration whose top-level fold assignments diverge from its signed model binding', () => {
  const tampered = structuredClone(modelBundles[0].boundModel);
  const calibration = tampered.calibrationBinding.calibration;
  calibration.foldAssignments = calibration.foldAssignments.map((row, index) => ({
    cluster: row.cluster,
    foldIndex: (row.foldIndex + 1) % calibration.foldCount
  }));
  const resealed = resealBoundCalibration(tampered);
  assert.throws(() => policyRuntime.createWprMultiWorldEvaluator({
    modelBundles: [{ ...modelBundles[0], boundModel: resealed }, modelBundles[1]]
  }), error => error.code === 'WPR_MULTI_WORLD_CALIBRATION_BINDING_MISMATCH');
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

console.log('R558 WPR multi-world inference contract passed; fixtures are synthetic and are not training, calibration-quality or qualification evidence.');
