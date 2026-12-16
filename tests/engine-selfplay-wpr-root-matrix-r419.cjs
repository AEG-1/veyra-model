#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const Pipeline = require('../training/pipeline/engine_learning_pipeline.js');
const R419 = require('../training/wpr/engine_selfplay_wpr_population.js');
const ContinuationModel = require('../training/wpr/candidate_continuation_wpr_model.js');
const POPULATIONS = [
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
];

// Direct Learning.trainWpr() fixtures must use the same explicit provider
// identity contract as the maintained R273 rollout path.
const rolloutFeatureProviderIdentity = Object.freeze({
  schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
  id: 'r419-logloss-diagnostic-fixture-provider',
  version: 'fixture-v1',
  configSha256: 'c'.repeat(64),
  sourceSha256: 'd'.repeat(64)
});
const rolloutFeatureProviderIdentitySha256 = Learning.digest(rolloutFeatureProviderIdentity);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
  return out;
}

function splitCore() {
  return {
    trainingClusters: [Learning.digest({ cluster: 'train-root-cluster' })],
    modelSelectionClusters: [Learning.digest({ cluster: 'model-root-cluster' })],
    calibrationClusters: [Learning.digest({ cluster: 'calibration-root-cluster' })],
    finalTestClusters: [Learning.digest({ cluster: 'final-root-cluster' })]
  };
}

function sealManifest(core) {
  const sortedCells = core.cells.map(cell => ({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContractSha256: cell.populationContractSha256,
    roots: cell.roots.slice().sort((a, b) =>
      a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256))
  })).sort((a, b) =>
    (a.populationId + '::' + a.matchMode).localeCompare(b.populationId + '::' + b.matchMode));
  const rootRegistry = sortedCells[0].roots.map(root => ({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    clusterId: root.clusterId
  }));
  const source = {
    simulatorVersion: core.source.simulatorVersion,
    rootGeneratorId: core.source.rootGeneratorId,
    rootGeneratorVersion: core.source.rootGeneratorVersion,
    seedManifestSha256: core.source.seedManifestSha256,
    sourceRootRegistrySha256: Learning.digest(canonical(rootRegistry))
  };
  const splitCoreValue = {
    trainingClusters: core.splitManifest.trainingClusters.slice().sort(),
    modelSelectionClusters: core.splitManifest.modelSelectionClusters.slice().sort(),
    calibrationClusters: core.splitManifest.calibrationClusters.slice().sort(),
    finalTestClusters: core.splitManifest.finalTestClusters.slice().sort()
  };
  const splitManifest = {
    ...splitCoreValue,
    sha256: R419.finalSplitManifestSha256V2(splitCoreValue)
  };
  const populationMatrixSha256 = Learning.digest(canonical(sortedCells.map(cell => ({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContractSha256: cell.populationContractSha256
  }))));
  const normalizedCore = {
    schema: 'veyra.wpr.v2.cross_population_root_cluster_manifest.v1',
    source,
    populationMatrixSha256,
    cells: sortedCells,
    splitManifest
  };
  return { ...normalizedCore, sha256: Learning.digest(canonical(normalizedCore)) };
}

function makeManifest() {
  const split = splitCore();
  const clusterIds = [
    split.trainingClusters[0],
    split.modelSelectionClusters[0],
    split.calibrationClusters[0],
    split.finalTestClusters[0]
  ];
  const rootIdentities = clusterIds.map((_, index) =>
    Learning.digest({ seedManifestRootIndex: index, fixtureVersion: 1 }));
  const baseSource = {
    simulatorVersion: 'simulator-fixture-v1',
    rootGeneratorId: 'deterministic-selfplay-root-generator',
    rootGeneratorVersion: 'fixture-root-generator-v1',
    seedManifestSha256: Learning.digest({ sourceSeedManifest: 'fixture-only-v1' }),
    sourceRootRegistrySha256: ''
  };
  const cells = [];
  const initialStateDigests = new Map();
  for (const populationId of POPULATIONS) {
    for (const matchMode of ['1v1', '5v5']) {
      const cellKey = populationId + '::' + matchMode;
      const populationContractSha256 = Learning.digest({ populationId, matchMode, contractVersion: 1 });
      const roots = rootIdentities.map((sourceRootIdentitySha256, index) => {
        const snapshot = {
          schema: 'fixture.initial-state.v1',
          sourceRootIdentitySha256,
          populationId,
          matchMode,
          simulatorVersion: baseSource.simulatorVersion,
          rosterSize: matchMode === '1v1' ? 1 : 5,
          fixtureRoot: index
        };
        const initialStateSha256 = Learning.digest(canonical(snapshot));
        initialStateDigests.set(cellKey + '::' + sourceRootIdentitySha256, initialStateSha256);
        return { sourceRootIdentitySha256, clusterId: clusterIds[index], initialStateSha256 };
      });
      cells.push({ populationId, matchMode, populationContractSha256, roots });
    }
  }
  return {
    manifest: sealManifest({ source: baseSource, cells, splitManifest: split }),
    initialStateDigests,
    rootIdentities,
    clusterIds
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function resealAfterSourceMappingChange(manifest) {
  const cells = manifest.cells;
  const sortedCells = cells.map(cell => ({
    ...cell,
    roots: cell.roots.slice().sort((a, b) =>
      a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256))
  })).sort((a, b) =>
    (a.populationId + '::' + a.matchMode).localeCompare(b.populationId + '::' + b.matchMode));
  const rootRegistry = sortedCells[0].roots.map(root => ({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    clusterId: root.clusterId
  }));
  manifest.source.sourceRootRegistrySha256 = Learning.digest(canonical(rootRegistry));
  const populationMatrix = sortedCells.map(cell => ({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContractSha256: cell.populationContractSha256
  }));
  manifest.populationMatrixSha256 = Learning.digest(canonical(populationMatrix));
  const core = {
    schema: manifest.schema,
    source: manifest.source,
    populationMatrixSha256: manifest.populationMatrixSha256,
    cells: sortedCells,
    splitManifest: manifest.splitManifest
  };
  manifest.sha256 = Learning.digest(canonical(core));
  return manifest;
}

function test(name, fn) {
  try {
    fn();
    process.stdout.write('ok - ' + name + '\n');
  } catch (error) {
    process.stderr.write('not ok - ' + name + '\n' + (error.stack || error) + '\n');
    process.exitCode = 1;
  }
}

test('six-cell manifest shares source-root and cluster mappings with population-specific snapshots', () => {
  const { manifest } = makeManifest();
  const validated = R419.validateCrossPopulationRootClusterManifestV2(manifest);
  assert.equal(validated.cells.length, 6);
  assert.equal(validated.sourceRootCount, 4);
  assert.equal(validated.rootClusterCount, 4);
  const byRoot = new Map();
  for (const cell of validated.cells) {
    for (const root of cell.roots) {
      if (!byRoot.has(root.sourceRootIdentitySha256)) byRoot.set(root.sourceRootIdentitySha256, new Set());
      byRoot.get(root.sourceRootIdentitySha256).add(root.clusterId);
    }
  }
  for (const clusters of byRoot.values()) assert.equal(clusters.size, 1);
});

test('missing population/mode cell is rejected', () => {
  const { manifest } = makeManifest();
  const damaged = clone(manifest);
  damaged.cells.pop();
  assert.throws(() => R419.validateCrossPopulationRootClusterManifestV2(damaged),
    error => error.code === 'WPR_V2_ROOT_MATRIX_INCOMPLETE');
});

test('same source root cannot change cluster across populations or match modes', () => {
  const { manifest } = makeManifest();
  const damaged = clone(manifest);
  const firstIdentity = damaged.cells[0].roots[0].sourceRootIdentitySha256;
  damaged.cells[1].roots.find(root => root.sourceRootIdentitySha256 === firstIdentity).clusterId =
    Learning.digest({ changedCluster: true });
  resealAfterSourceMappingChange(damaged);
  assert.throws(() => R419.validateCrossPopulationRootClusterManifestV2(damaged),
    error => error.code === 'WPR_V2_ROOT_CLUSTER_MAPPING_MISMATCH');
});

test('same source root must have a distinct population/mode initial-state digest', () => {
  const { manifest } = makeManifest();
  const damaged = clone(manifest);
  damaged.cells[1].roots[0].initialStateSha256 = damaged.cells[0].roots[0].initialStateSha256;
  assert.throws(() => R419.validateCrossPopulationRootClusterManifestV2(damaged),
    error => error.code === 'WPR_V2_ROOT_POPULATION_SNAPSHOT_DUPLICATE');
});

test('shared split manifest must assign every cluster and reject overlap', () => {
  const { manifest } = makeManifest();
  const unassigned = clone(manifest);
  unassigned.splitManifest.trainingClusters = [];
  unassigned.splitManifest.sha256 = R419.finalSplitManifestSha256V2({
    trainingClusters: [],
    modelSelectionClusters: unassigned.splitManifest.modelSelectionClusters,
    calibrationClusters: unassigned.splitManifest.calibrationClusters,
    finalTestClusters: unassigned.splitManifest.finalTestClusters
  });
  assert.throws(() => R419.validateCrossPopulationRootClusterManifestV2(unassigned),
    error => error.code === 'WPR_V2_SPLIT_MANIFEST_INVALID' || error.code === 'WPR_V2_ROOT_SPLIT_COVERAGE_MISMATCH');

  const overlapping = clone(manifest);
  overlapping.splitManifest.trainingClusters.push(overlapping.splitManifest.finalTestClusters[0]);
  overlapping.splitManifest.sha256 = R419.finalSplitManifestSha256V2({
    trainingClusters: overlapping.splitManifest.trainingClusters.slice().sort(),
    modelSelectionClusters: overlapping.splitManifest.modelSelectionClusters.slice().sort(),
    calibrationClusters: overlapping.splitManifest.calibrationClusters.slice().sort(),
    finalTestClusters: overlapping.splitManifest.finalTestClusters.slice().sort()
  });
  assert.throws(() => R419.validateCrossPopulationRootClusterManifestV2(overlapping),
    error => error.code === 'WPR_V2_SPLIT_LEAKAGE');
});

test('final-holdout rows bind to the exact source-root digest and shared split', () => {
  const { manifest, initialStateDigests } = makeManifest();
  const populationId = POPULATIONS[0];
  const matchMode = '1v1';
  const cell = manifest.cells.find(item => item.populationId === populationId && item.matchMode === matchMode);
  const root = cell.roots.find(item => item.clusterId === manifest.splitManifest.finalTestClusters[0]);
  const row = {
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    initialStateSha256: root.initialStateSha256,
    simulatorVersion: manifest.source.simulatorVersion,
    cluster: root.clusterId
  };
  assert.equal(initialStateDigests.get(populationId + '::' + matchMode + '::' + root.sourceRootIdentitySha256), root.initialStateSha256);
  const binding = R419.validateWprCellRootBindingsV2({
    rootClusterManifest: manifest,
    populationId,
    matchMode,
    rows: [row],
    splitManifest: manifest.splitManifest,
    populationContractSha256: cell.populationContractSha256
  });
  assert.equal(binding.finalTestRootCount, 1);
  assert.equal(binding.finalTestClusterCount, 1);
  assert.equal(binding.rootClusterManifestSha256, manifest.sha256);
});

test('root, snapshot, cluster and simulator-version row bindings fail closed', () => {
  const { manifest } = makeManifest();
  const populationId = POPULATIONS[0];
  const matchMode = '1v1';
  const cell = manifest.cells.find(item => item.populationId === populationId && item.matchMode === matchMode);
  const root = cell.roots.find(item => item.clusterId === manifest.splitManifest.finalTestClusters[0]);
  const baseRow = {
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    initialStateSha256: root.initialStateSha256,
    simulatorVersion: manifest.source.simulatorVersion,
    cluster: root.clusterId
  };
  const call = row => R419.validateWprCellRootBindingsV2({
    rootClusterManifest: manifest, populationId, matchMode, rows: [row],
    splitManifest: manifest.splitManifest, populationContractSha256: cell.populationContractSha256
  });
  assert.throws(() => call({ ...baseRow, sourceRootIdentitySha256: Learning.digest('unknown-root') }),
    error => error.code === 'WPR_V2_ROOT_IDENTITY_UNKNOWN');
  assert.throws(() => call({ ...baseRow, initialStateSha256: Learning.digest('wrong-state') }),
    error => error.code === 'WPR_V2_ROOT_SNAPSHOT_DIGEST_MISMATCH');
  assert.throws(() => call({ ...baseRow, cluster: Learning.digest('wrong-cluster') }),
    error => error.code === 'WPR_V2_ROOT_CLUSTER_MAPPING_MISMATCH');
  const assertSimulatorMismatch = row => assert.throws(() => call(row),
    error => error.code === 'WPR_V2_ROOT_SIMULATOR_MISMATCH');
  assertSimulatorMismatch({ ...baseRow, simulatorVersion: 'other-simulator' });
  const missingSimulatorVersion = { ...baseRow };
  delete missingSimulatorVersion.simulatorVersion;
  assertSimulatorMismatch(missingSimulatorVersion);
  for (const malformedSimulatorVersion of [null, '', '   ', 42, {}]) {
    assertSimulatorMismatch({ ...baseRow, simulatorVersion: malformedSimulatorVersion });
  }
});

test('missing final-test root descendants and cell split divergence fail closed', () => {
  const { manifest } = makeManifest();
  const populationId = POPULATIONS[0];
  const matchMode = '1v1';
  const cell = manifest.cells.find(item => item.populationId === populationId && item.matchMode === matchMode);
  const root = cell.roots.find(item => item.clusterId === manifest.splitManifest.finalTestClusters[0]);
  const row = {
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    initialStateSha256: root.initialStateSha256,
    simulatorVersion: manifest.source.simulatorVersion,
    cluster: root.clusterId
  };
  const call = (rows, split) => R419.validateWprCellRootBindingsV2({
    rootClusterManifest: manifest, populationId, matchMode, rows,
    splitManifest: split, populationContractSha256: cell.populationContractSha256
  });
  assert.throws(() => call([], manifest.splitManifest),
    error => error.code === 'WPR_V2_ROOT_ROWS_MISSING');
  const divergentSplitCore = {
    trainingClusters: manifest.splitManifest.modelSelectionClusters,
    modelSelectionClusters: manifest.splitManifest.trainingClusters,
    calibrationClusters: manifest.splitManifest.calibrationClusters,
    finalTestClusters: manifest.splitManifest.finalTestClusters
  };
  const divergentSplit = {
    ...divergentSplitCore,
    sha256: R419.finalSplitManifestSha256V2(divergentSplitCore)
  };
  assert.throws(() => call([row], divergentSplit),
    error => error.code === 'WPR_V2_CROSS_POPULATION_SPLIT_MISMATCH');
});


test('R419 v1 reports raw/calibrated log-loss skill and cluster-bootstrap intervals without adding a qualification gate', () => {
  const policyId = 'r419-logloss-metric-fixture-policy';
  const policyVersion = 'metric-fixture-v1';
  const policyConfigSha256 = Learning.digest({ policyId, policyVersion });
  const simulatorVersion = 'r419-logloss-metric-fixture-simulator-v1';
  const domainContract = {
    schema: 'veyra.wpr.population_domain.r419.v1',
    populationId: 'engine_vs_defense_ai',
    matchMode: '1v1',
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId,
    policyVersion,
    policyConfigSha256,
    simulatorVersion,
    opponentPolicyId: 'r419-logloss-metric-fixture-opponent',
    opponentPolicyVersion: 'metric-fixture-opponent-v1',
    opponentPolicyConfigSha256: Learning.digest('r419-logloss-metric-fixture-opponent'),
    teammatePolicyId: null,
    teammatePolicyVersion: null,
    teammatePolicyConfigSha256: null,
    controllerCounts: {
      ally: { engine: 1, gameAi: 0, player: 0 },
      enemy: { engine: 0, gameAi: 1, player: 0 }
    },
    startingAliveCounts: { ally: 1, enemy: 1 }
  };
  const populationContractSha256 = R419.populationContractSha256(domainContract);
  function makeRollout(clusterId, outcome, signal) {
    const initialStateSnapshot = {
      schema: 'r419.logloss-metric-fixture-root.v1',
      clusterId
    };
    const features = { signal };
    return {
      provenance: { kind: 'engine_self_play' },
      complete: true,
      terminal: true,
      outcome,
      policyId,
      policyVersion,
      policyConfigSha256,
      simulatorVersion,
      deterministicNoLuck: true,
      initialStateCluster: clusterId,
      initialStateSha256: Learning.digest(initialStateSnapshot),
      initialStateSnapshot,
      stateFeaturesSha256: Learning.digest(features),
      features,
      rolloutFeatureProviderIdentity,
      rolloutFeatureProviderIdentitySha256,
      populationId: domainContract.populationId,
      matchMode: domainContract.matchMode,
      populationContractSha256,
      controllerCounts: structuredClone(domainContract.controllerCounts),
      startingAliveCounts: structuredClone(domainContract.startingAliveCounts)
    };
  }
  const trainingRollouts = [];
  for (let clusterIndex = 0; clusterIndex < 10; clusterIndex++) {
    const clusterId = 'r419-metric-training-root-' + clusterIndex;
    for (let rowIndex = 0; rowIndex < 10; rowIndex++) {
      const outcome = rowIndex === 9 ? 'draw' : rowIndex < 5 ? 'enemy' : 'ally';
      const signal = outcome === 'ally' ? 0.85 + (rowIndex - 5) * 0.03
        : outcome === 'enemy' ? -0.85 - rowIndex * 0.03 : 0;
      trainingRollouts.push(makeRollout(clusterId, outcome, signal));
    }
  }
  const model = Learning.trainWpr({
    rollouts: trainingRollouts,
    featureNames: ['signal'],
    policyVersion,
    policyId,
    policyConfigSha256,
    epochs: 500
  });
  let accessorTrainerOptionReads = 0;
  const accessorTrainerOptions = Object.defineProperties({}, {
    epochs: { enumerable: true, get() { accessorTrainerOptionReads++; return 500; } },
    learningRate: { enumerable: true, value: 0.05 },
    lambda: { enumerable: true, value: 0.01 }
  });
  assert.throws(() => Pipeline.fitCrossFittedWprCalibration({
    model,
    rollouts: trainingRollouts,
    featureNames: ['signal'],
    policy: { id: policyId, version: policyVersion, configSha256: policyConfigSha256 },
    trainingOptions: accessorTrainerOptions,
    method: 'platt'
  }), error => error?.code === 'SELFPLAY_WPR_TRAINER_OPTIONS_INVALID',
  'an accessor-backed trainer option is rejected without invoking its getter');
  assert.equal(accessorTrainerOptionReads, 0);

  let proxyTrainerOptionReads = 0;
  const proxyTrainerOptions = new Proxy({ epochs: 500 }, {
    get(target, key, receiver) {
      proxyTrainerOptionReads++;
      return Reflect.get(target, key, receiver);
    }
  });
  const calibration = R419.fitWprPopulationCalibration({
    model,
    trainingRollouts,
    domainContract,
    method: 'platt',
    trainingOptions: proxyTrainerOptions
  });
  assert.equal(proxyTrainerOptionReads, 0,
    'calibration trainer options are captured from own data descriptors, not ordinary Proxy [[Get]]');


  // Bind the calibration receipt back to the exact training root/hash set
  // and its cluster mapping, not just the number or names of clusters.
  const expectedTrainingRootByHash = new Map();
  for (const row of trainingRollouts) {
    const rootHash = row.initialStateSha256.toLowerCase();
    const priorCluster = expectedTrainingRootByHash.get(rootHash);
    assert.ok(priorCluster == null || priorCluster === row.initialStateCluster,
      'the fixture must not assign one initial state to multiple training clusters');
    expectedTrainingRootByHash.set(rootHash, row.initialStateCluster);
  }
  const expectedTrainingRootIdentities = [...expectedTrainingRootByHash.entries()]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([initialStateSha256, cluster]) => ({ initialStateSha256, cluster }));
  const expectedTrainingRootHashes = expectedTrainingRootIdentities.map(row => row.initialStateSha256);
  const expectedTrainingClusters = [...new Set(trainingRollouts.map(row => row.initialStateCluster))].sort();
  assert.deepEqual(model.trainingRootIdentities, expectedTrainingRootIdentities,
    'the exact root-to-cluster mapping is included in final WPR model provenance');
  assert.equal(calibration.modelSha256, model.modelSha256);
  assert.equal(calibration.calibration.version, 2);
  assert.equal(calibration.calibration.modelBinding.modelSha256, model.modelSha256);
  assert.equal(calibration.calibration.modelBinding.trainingRowsSha256, model.trainingRowsSha256);
  assert.equal(calibration.calibration.modelBinding.trainingRootIdentitiesSha256,
    Learning.digest(expectedTrainingRootIdentities));
  assert.equal(calibration.calibration.modelBinding.foldAssignmentsSha256,
    Learning.digest(calibration.calibration.modelBinding.foldAssignments));
  assert.match(calibration.calibration.modelBinding.evaluatorIdentity.identitySha256, /^[a-f0-9]{64}$/);
  assert.equal(calibration.calibration.modelBinding.evaluatorIdentity.version, 2);
  assert.equal(calibration.calibration.modelBinding.calibrationMethod, 'platt');

  const originalPredictWpr = Learning.predictWpr;
  try {
    Learning.predictWpr = function alteredWprPredictorForEvaluatorIdentity(model, features) {
      return originalPredictWpr(model, features);
    };
    assert.throws(() => Pipeline.validateWprCalibrationArtifact(calibration.calibration),
      error => error?.code === 'SELFPLAY_WPR_CALIBRATION_INVALID',
      'a calibration receipt is rejected when a callable imported prediction dependency changes');
  } finally {
    Learning.predictWpr = originalPredictWpr;
  }
  assert.equal(Pipeline.validateWprCalibrationArtifact(calibration.calibration), true,
    'restoring the exact imported learner function restores the original evaluator identity');
  assert.equal(calibration.trainingRowsSha256, model.trainingRowsSha256);
  assert.equal(calibration.featureNamesSha256, Learning.digest(model.featureNames));
  assert.equal(calibration.populationContractSha256, populationContractSha256);
  assert.deepEqual(calibration.trainingInitialStateClusters, expectedTrainingClusters);
  assert.deepEqual(calibration.calibration.trainingClusters, expectedTrainingClusters);
  assert.deepEqual(calibration.calibration.trainingInitialStateHashes, expectedTrainingRootHashes);
  assert.deepEqual(calibration.calibration.trainingRootIdentities, expectedTrainingRootIdentities,
    'R419 must carry every exact source-root hash and its cluster mapping through cross-fit calibration');

  function rehashCalibrationBinding(candidate) {
    const { bindingSha256, ...bindingCore } = candidate.modelBinding;
    candidate.modelBinding.bindingSha256 = Learning.digest(bindingCore);
    const { calibrationSha256, ...artifactCore } = candidate;
    candidate.calibrationSha256 = Learning.digest(artifactCore);
    return candidate;
  }

  const tamperedFold = structuredClone(calibration.calibration);
  tamperedFold.modelBinding.foldAssignments[0].foldIndex =
    (tamperedFold.modelBinding.foldAssignments[0].foldIndex + 1) % tamperedFold.modelBinding.foldCount;
  tamperedFold.foldAssignments = structuredClone(tamperedFold.modelBinding.foldAssignments);
  tamperedFold.modelBinding.foldAssignmentsSha256 = Learning.digest(tamperedFold.modelBinding.foldAssignments);
  rehashCalibrationBinding(tamperedFold);
  assert.throws(() => Pipeline.validateWprCalibrationArtifact(tamperedFold),
    error => error?.code === 'SELFPLAY_WPR_CALIBRATION_INVALID',
    'rehashed fold membership fails deterministic recomputation');

  const tamperedFoldCount = structuredClone(calibration.calibration);
  tamperedFoldCount.modelBinding.foldCount += 1;
  const orderedClusters = tamperedFoldCount.trainingClusters.map(cluster => ({
    cluster, key: Learning.digest({ schema: 'R369_WPR_CAL_FOLD', cluster })
  })).sort((left, right) => left.key.localeCompare(right.key));
  const noncanonicalAssignments = orderedClusters.map((row, index) => ({
    cluster: row.cluster, foldIndex: index % tamperedFoldCount.modelBinding.foldCount
  })).sort((left, right) => left.cluster.localeCompare(right.cluster));
  tamperedFoldCount.modelBinding.foldAssignments = noncanonicalAssignments;
  tamperedFoldCount.modelBinding.foldAssignmentsSha256 = Learning.digest(noncanonicalAssignments);
  tamperedFoldCount.foldAssignments = structuredClone(noncanonicalAssignments);
  tamperedFoldCount.foldCount = tamperedFoldCount.modelBinding.foldCount;
  rehashCalibrationBinding(tamperedFoldCount);
  assert.throws(() => Pipeline.validateWprCalibrationArtifact(tamperedFoldCount),
    error => error?.code === 'SELFPLAY_WPR_CALIBRATION_INVALID',
    'rehashed fold-count changes fail for the exact training root count');

  const tamperedRootMap = structuredClone(calibration.calibration);
  const forgedRootIdentities = tamperedRootMap.modelBinding.trainingRootIdentities.map((row, index) =>
    index === 0 ? { ...row, cluster: 'not-a-training-root-cluster' } : row);
  tamperedRootMap.modelBinding.trainingRootIdentities = forgedRootIdentities;
  tamperedRootMap.trainingRootIdentities = structuredClone(forgedRootIdentities);
  tamperedRootMap.modelBinding.trainingRootIdentitiesSha256 = Learning.digest(forgedRootIdentities);
  rehashCalibrationBinding(tamperedRootMap);
  assert.throws(() => Pipeline.validateWprCalibrationArtifact(tamperedRootMap),
    error => error?.code === 'SELFPLAY_WPR_CALIBRATION_INVALID',
    'rehashed root-map edits cannot assign a root outside the declared clusters');

  const swappedRootMap = structuredClone(calibration.calibration);
  const swapped = swappedRootMap.modelBinding.trainingRootIdentities.slice();
  const firstCluster = swapped[0].cluster;
  const otherIndex = swapped.findIndex(row => row.cluster !== firstCluster);
  assert.ok(otherIndex > 0);
  [swapped[0].cluster, swapped[otherIndex].cluster] = [swapped[otherIndex].cluster, swapped[0].cluster];
  swappedRootMap.modelBinding.trainingRootIdentities = swapped;
  swappedRootMap.trainingRootIdentities = structuredClone(swapped);
  swappedRootMap.modelBinding.trainingRootIdentitiesSha256 = Learning.digest(swapped);
  rehashCalibrationBinding(swappedRootMap);
  assert.equal(Pipeline.validateWprCalibrationArtifact(swappedRootMap), true,
    'a rehashed root map can remain structurally valid without the model context');
  assert.throws(() => Pipeline.validateWprCalibrationModelBinding({ model, calibration: swappedRootMap }),
    error => error?.code === 'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_MISMATCH',
    'the shared R369 evaluator rejects a root-to-cluster mapping swapped between known clusters');
  // R419 wraps the raw R369 calibrator for population binding. The R369
  // evaluator consumes the nested immutable artifact, not that outer wrapper.
  const rawCalibratedEvaluation = Pipeline.evaluateCalibratedWpr({
    model,
    calibration: calibration.calibration,
    rollouts: makeEvaluationRows(false)
  });
  assert.notEqual(rawCalibratedEvaluation.rawMetrics, rawCalibratedEvaluation.calibratedMetrics,
    'R369 retains separate raw and calibrated metric objects');
  assert.equal(rawCalibratedEvaluation.rawMetrics.count, rawCalibratedEvaluation.calibratedMetrics.count);
  assert.equal(rawCalibratedEvaluation.raw.logLoss, rawCalibratedEvaluation.rawMetrics.logLoss);
  assert.equal(rawCalibratedEvaluation.logLoss, rawCalibratedEvaluation.calibratedMetrics.logLoss);
  assert.equal(rawCalibratedEvaluation.calibration.foldCount, calibration.calibration.foldCount,
    'R369 evaluates the nested raw calibrator artifact carried by the R419 population binding');
  assert.throws(() => Pipeline.evaluateCalibratedWpr({
    model,
    calibration: calibration.calibration,
    rollouts: trainingRollouts
  }), error => error?.code === 'SELFPLAY_EVALUATION_LEAKAGE',
  'calibration and model development roots cannot be reused for evaluation');

  const changedModel = Learning.trainWpr({
    rollouts: trainingRollouts,
    featureNames: ['signal'],
    policyVersion,
    policyId,
    policyConfigSha256,
    epochs: 50,
    learningRate: 0.01
  });
  assert.notEqual(changedModel.modelSha256, model.modelSha256);
  assert.equal(changedModel.trainingRowsSha256, model.trainingRowsSha256,
    'the mismatch fixture uses identical training rows but a different trainer/model digest');
  assert.throws(() => Pipeline.evaluateCalibratedWpr({
    model: changedModel,
    calibration: calibration.calibration,
    rollouts: makeEvaluationRows(false)
  }), error => error?.code === 'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_MISMATCH',
  'the shared R369 evaluator rejects a calibrator fitted for another model');
  const runtimePolicyKey = `${policyId}@${policyVersion}:${policyConfigSha256}`;
  const runtimePolicy = { id: policyId, version: policyVersion, configSha256: policyConfigSha256 };
  const mismatchedRuntimeResult = {
    schema: 'veyra.engine_learning_pipeline_r369.v1',
    artifacts: {
      wprByPolicy: { [runtimePolicyKey]: { model: changedModel } },
      wprCalibrationByPolicy: { [runtimePolicyKey]: calibration.calibration }
    },
    _runtime: {
      trainedPolicy: runtimePolicy, wprPolicy: runtimePolicy, continuationPolicy: runtimePolicy,
      actionFeatureProvider: () => ({}), wprFeatureProvider: () => ({ signal: 0 }),
      rolloutFeatureProviderIdentity: model.rolloutFeatureProviderIdentity,
      rolloutFeatureProviderIdentitySha256: model.rolloutFeatureProviderIdentitySha256
    }
  };
  assert.throws(() => Pipeline.createResearchCandidateRuntime(mismatchedRuntimeResult, { includeWpr: true }),
    error => error?.code === 'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_MISMATCH',
    'the research-candidate runtime rejects a calibrator before constructing a runtime for another model');
  assert.throws(() => R419.bindWprModelToPopulation({
    model: changedModel,
    trainingRollouts,
    domainContract,
    calibration
  }), error => error?.code === 'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_MISMATCH',
  'a calibration binding cannot be reused against a different frozen model identity');

  const boundModel = R419.bindWprModelToPopulation({
    model,
    trainingRollouts,
    domainContract,
    calibration
  });
  assert.deepEqual(
    boundModel.calibrationBinding.calibration.trainingRootIdentities,
    expectedTrainingRootIdentities,
    'the population-bound WPR model must preserve the exact cross-fit root-to-cluster mapping'
  );
  function makeEvaluationRows(singleClass = false) {
    const rows = [];
    for (let clusterIndex = 0; clusterIndex < 8; clusterIndex++) {
      const clusterId = 'r419-metric-evaluation-root-' + clusterIndex;
      for (let rowIndex = 0; rowIndex < 20; rowIndex++) {
        const outcome = singleClass ? 'ally' : rowIndex < 10 ? 'enemy' : 'ally';
        const signal = outcome === 'ally' ? 0.72 + (rowIndex % 5) * 0.025
          : -0.72 - (rowIndex % 5) * 0.025;
        rows.push(makeRollout(clusterId, outcome, signal));
      }
      // Draws remain in the rollout denominator but not in binary WPR scoring.
      rows.push(makeRollout(clusterId, 'draw', 0));
      rows.push(makeRollout(clusterId, 'draw', 0));
    }
    return rows;
  }

  const balancedRows = makeEvaluationRows(false);
  const report = R419.evaluateWprPopulation({
    boundModel,
    rollouts: balancedRows,
    domainContract,
    bootstrapSeed: 'r419-logloss-skill-diagnostic-test',
    bootstrapReplicates: 200
  });
  assert.equal(report.rawR408Metrics.rolloutStateCount, 176);
  assert.equal(report.rawR408Metrics.drawCount, 16);
  assert.equal(report.simulatorIdentity, null);
  assert.deepEqual(report.simulatorTrainingBinding, {
    modelVersion: 6,
    trainingBoundField: 'simulatorVersion',
    exactSimulatorSourceIdentityBoundToTraining: false
  }, 'R419 v1 population evaluation keeps its explicit version-only training provenance');
  assert.equal(report.rawMetrics.count, 160);
  assert.equal(report.calibratedMetrics.count, 160);
  for (const metricSet of [report.rawMetrics, report.calibratedMetrics]) {
    assert.equal(metricSet.prevalence, 0.5);
    assert.ok(Math.abs(metricSet.logLossBaseline - Math.log(2)) < 1e-12);
    assert.ok(Number.isFinite(metricSet.logLossSkillScore));
    assert.ok(Math.abs(metricSet.logLossSkillScore - (1 - metricSet.logLoss / metricSet.logLossBaseline)) < 1e-12);
  }
  assert.equal(report.metrics.logLossSkillScore, report.calibratedMetrics.logLossSkillScore);
  assert.ok(report.clusterBootstrap.intervals.logLossBaseline);
  assert.ok(report.clusterBootstrap.intervals.logLossSkillScore);
  assert.equal(report.clusterBootstrap.intervals.logLossSkillScore.validReplicates, 200);
  assert.equal(report.thresholds.minimumIndependentClusters, 10);
  assert.equal(report.gates.minimumIndependentClustersMet, false);
  assert.equal(report.gates.populationWprQualified, false);
  assert.equal(Object.prototype.hasOwnProperty.call(report.gates, 'positiveLogLossSkill'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(report.thresholds, 'minimumLogLossSkillScore'), false);

  const singleClassReport = R419.evaluateWprPopulation({
    boundModel,
    rollouts: makeEvaluationRows(true),
    domainContract,
    bootstrapSeed: 'r419-logloss-skill-degenerate-test',
    bootstrapReplicates: 200
  });
  assert.equal(singleClassReport.rawMetrics.prevalence, 1);
  assert.equal(singleClassReport.rawMetrics.logLossBaseline, null);
  assert.equal(singleClassReport.rawMetrics.logLossSkillScore, null);
  assert.equal(singleClassReport.calibratedMetrics.logLossBaseline, null);
  assert.equal(singleClassReport.calibratedMetrics.logLossSkillScore, null);
  assert.equal(singleClassReport.clusterBootstrap.intervals.logLossBaseline, null);
  assert.equal(singleClassReport.clusterBootstrap.intervals.logLossSkillScore, null);
  assert.equal(singleClassReport.gates.bothTerminalOutcomesPresent, false);
  assert.equal(singleClassReport.gates.populationWprQualified, false);
});

test('V2 WPR metrics preserve mathematically undefined one-class metrics without inventing zero skill', () => {
  const makeRows = (outcome, prediction) => Array.from({ length: 1000 }, (_, index) => ({
    y: outcome,
    p: prediction,
    rawP: prediction,
    cluster: 'v2-one-class-root-' + String(index % 100).padStart(3, '0')
  }));

  const allNegative = R419.summarizeWprMetricsV2(makeRows(0, 0.2));
  assert.equal(allNegative.count, 1000);
  assert.equal(allNegative.prevalence, 0);
  assert.ok(Math.abs(allNegative.brier - 0.04) < 1e-12);
  assert.ok(Math.abs(allNegative.logLoss + Math.log(0.8)) < 1e-12);
  assert.ok(Math.abs(allNegative.eceFixed20 - 0.2) < 1e-12);
  assert.ok(Math.abs(allNegative.eceAdaptive20 - 0.2) < 1e-12);
  assert.equal(allNegative.brierSkillScore, null);
  assert.equal(allNegative.logLossBaseline, null);
  assert.equal(allNegative.logLossSkillScore, null);
  assert.equal(allNegative.rocAuc, null);
  assert.equal(allNegative.averagePrecision, null);
  assert.equal(allNegative.averagePrecisionSkill, null,
    'no positive class means average-precision skill is undefined, not zero');
  assert.equal(allNegative.calibrationSlope, null);
  assert.equal(allNegative.calibrationIntercept, null);
  assert.equal(allNegative.calibrationFitConverged, false);

  const allPositive = R419.summarizeWprMetricsV2(makeRows(1, 0.8));
  assert.equal(allPositive.prevalence, 1);
  assert.ok(Math.abs(allPositive.brier - 0.04) < 1e-12);
  assert.ok(Math.abs(allPositive.logLoss + Math.log(0.8)) < 1e-12);
  assert.equal(allPositive.logLossBaseline, null);
  assert.equal(allPositive.logLossSkillScore, null);
  assert.equal(allPositive.rocAuc, null);
  assert.equal(allPositive.averagePrecision, 1);
  assert.equal(allPositive.averagePrecisionSkill, null);
  assert.equal(allPositive.calibrationSlope, null);
  assert.equal(allPositive.calibrationIntercept, null);

  const constantScores = makeRows(0, 0.5).map((row, index) => ({
    ...row, y: index % 2
  }));
  const constantScoreMetrics = R419.summarizeWprMetricsV2(constantScores);
  assert.equal(constantScoreMetrics.prevalence, 0.5);
  assert.ok(Math.abs(constantScoreMetrics.brier - 0.25) < 1e-12);
  assert.ok(Math.abs(constantScoreMetrics.logLoss - Math.log(2)) < 1e-12);
  assert.equal(constantScoreMetrics.rocAuc, 0.5);
  assert.equal(constantScoreMetrics.averagePrecision, 0.5);
  assert.equal(constantScoreMetrics.averagePrecisionSkill, 0);
  assert.equal(constantScoreMetrics.calibrationSlope, null,
    'constant predictions do not identify a calibration slope');
  assert.equal(constantScoreMetrics.calibrationIntercept, null);
  assert.equal(constantScoreMetrics.calibrationFitConverged, false);
});

test('V2 WPR average precision is nullable only when prevalence is zero', () => {
  const makeRows = (outcome, prediction) => Array.from({ length: 1000 }, (_, index) => ({
    y: outcome(index),
    p: prediction(index),
    cluster: 'v2-ap-validation-root-' + String(index % 100).padStart(3, '0')
  }));
  const allNegative = R419.summarizeWprMetricsV2(makeRows(() => 0, () => 0.2));
  assert.equal(allNegative.prevalence, 0);
  assert.equal(allNegative.averagePrecision, null);
  assert.doesNotThrow(() => R419.validateWprMetricSummaryV2(allNegative));

  const allPositive = R419.summarizeWprMetricsV2(makeRows(() => 1, () => 0.8));
  assert.equal(allPositive.prevalence, 1);
  assert.equal(allPositive.averagePrecision, 1);
  assert.doesNotThrow(() => R419.validateWprMetricSummaryV2(allPositive));
  assert.throws(
    () => R419.validateWprMetricSummaryV2({ ...allPositive, averagePrecision: null }),
    error => error?.code === 'WPR_V2_METRIC_UNDEFINED',
    'AP must not be null when all outcomes are positive'
  );

  const mixedRows = makeRows(index => index % 2, index => index % 2 ? 0.8 : 0.2);
  const mixed = R419.summarizeWprMetricsV2(mixedRows);
  assert.ok(Number.isFinite(mixed.averagePrecision));
  assert.doesNotThrow(() => R419.validateWprMetricSummaryV2(mixed));

  const mixedBootstrap = R419.clusterBootstrapWprV2(mixedRows, {
    replicates: 200,
    seed: 'v2-average-precision-bootstrap-contract'
  });
  const averagePrecisionInterval = mixedBootstrap.intervals.averagePrecision;
  assert.ok(averagePrecisionInterval,
    'estimable average precision must receive a root-cluster bootstrap interval');
  assert.ok(averagePrecisionInterval.validReplicates >= 199);
  assert.ok(Number.isFinite(averagePrecisionInterval.lower99));
  assert.ok(Number.isFinite(averagePrecisionInterval.upper99));
  assert.equal(
    mixedBootstrap.samples.averagePrecision.length,
    averagePrecisionInterval.validReplicates
  );
  for (const outcome of [0, 1]) {
    const oneClassRows = makeRows(() => outcome, () => outcome === 1 ? 0.8 : 0.2);
    const oneClassBootstrap = R419.clusterBootstrapWprV2(oneClassRows, {
      replicates: 200,
      seed: 'v2-average-precision-one-class-' + String(outcome)
    });
    assert.equal(oneClassBootstrap.validReplicates, 0);
    assert.equal(oneClassBootstrap.samples.averagePrecision.length, 0);
    assert.equal(oneClassBootstrap.intervals.averagePrecision, null,
      'one-class bootstrap samples are not estimable and must not be coerced to AP zero');
  }

  assert.ok(R419.v2BootstrapMetricKeys.includes('averagePrecision'),
    'the descriptive bootstrap report includes average precision');
  assert.deepEqual(R419.v2QualificationBootstrapMetricKeys,
    ['eceFixed20','brierSkillScore','logLossSkillScore','calibrationSlope'],
    'qualification requires exactly the four pre-existing interval metrics, not all descriptive metrics');
  // Isolate the locked completeness predicate from the small descriptive
  // AP fixture above (which intentionally cannot populate 1,000-row gap bins).
  // Every pre-existing required interval is present here; AP is not required.
  const qualificationIntervals = Object.fromEntries(
    R419.v2QualificationBootstrapMetricKeys.map(key => [key, { lower99: 0, upper99: 1 }])
  );
  const qualificationBootstrapWithoutAp = {
    replicatesRequested: R419.v2Thresholds.bootstrapReplicates,
    validReplicates: R419.v2Thresholds.bootstrapReplicates,
    minimumValidReplicates: Math.ceil(R419.v2Thresholds.bootstrapReplicates * 0.995),
    intervals: qualificationIntervals
  };
  assert.equal(Object.hasOwn(qualificationBootstrapWithoutAp.intervals, 'averagePrecision'), false);
  assert.equal(R419.hasCompleteWprQualificationBootstrapV2(qualificationBootstrapWithoutAp), true,
    'an unavailable descriptive AP interval does not change existing qualification-bound completeness');
  const missingQualificationInterval = {
    ...qualificationBootstrapWithoutAp,
    intervals: { ...qualificationBootstrapWithoutAp.intervals }
  };
  delete missingQualificationInterval.intervals.brierSkillScore;
  assert.equal(R419.hasCompleteWprQualificationBootstrapV2(missingQualificationInterval), false,
    'missing the existing Brier-skill qualification interval remains incomplete');
  assert.equal(Object.hasOwn(R419.v2Thresholds.point, 'averagePrecision'), false,
    'reporting AP uncertainty must not introduce a new point qualification threshold');
  assert.equal(Object.hasOwn(R419.v2Thresholds.confidence, 'averagePrecision'), false,
    'reporting AP uncertainty must not introduce a new confidence qualification threshold');

  for (const invalid of [null, NaN, Infinity, -Infinity]) {
    assert.throws(
      () => R419.validateWprMetricSummaryV2({ ...mixed, averagePrecision: invalid }),
      error => error?.code === 'WPR_V2_METRIC_UNDEFINED',
      'AP must be finite for mixed outcomes'
    );
  }
  for (const invalid of [NaN, Infinity, -Infinity]) {
    assert.throws(
      () => R419.validateWprMetricSummaryV2({ ...allNegative, averagePrecision: invalid }),
      error => error?.code === 'WPR_V2_METRIC_UNDEFINED',
      'no-positive-class AP may be null, but never non-finite'
    );
  }
});

test('V2 WPR subgroup evaluation isolates one-class and constant-score strata without aborting predeclared siblings', () => {
  const singleClassId = 'all-negative-outcomes';
  const constantScoreId = 'constant-score-mixed-outcomes';
  const descriptiveOnlyId = 'below-subgroup-floor';
  const splitSha256 = 'a'.repeat(64);
  const makeSubgroupRows = (stratumId, count, clusters, outcomeAndPrediction) =>
    Array.from({ length: count }, (_, index) => {
      const { y, p } = outcomeAndPrediction(index);
      return {
        observationId: stratumId + '-observation-' + String(index).padStart(5, '0'),
        cluster: stratumId + '-root-' + String(Math.floor(index / (count / clusters))).padStart(3, '0'),
        y, p, rawP: p
      };
    });
  const singleClassRows = makeSubgroupRows(singleClassId, 5000, 500,
    () => ({ y: 0, p: 0.2 }));
  const constantScoreRows = makeSubgroupRows(constantScoreId, 5000, 500,
    index => ({ y: index % 2, p: 0.5 }));
  const descriptiveOnlyRows = makeSubgroupRows(descriptiveOnlyId, 300, 30,
    index => ({ y: index % 2, p: index % 2 ? 0.8 : 0.2 }));
  const stratumIds = [singleClassId, constantScoreId, descriptiveOnlyId];
  const manifestCore = {
    predeclaredStrataIds: stratumIds.slice().sort(),
    finalHoldoutSplitSha256: splitSha256,
    predeclaredBeforeFinalHoldout: true,
    allApplicableStrataEnumerated: true,
    noPostHocMerging: true
  };
  const subgroupManifest = {
    ...manifestCore,
    sha256: R419.subgroupManifestSha256V2(manifestCore)
  };
  const report = R419.evaluateWprSubgroupsV2({
    predeclaredStrataIds: stratumIds,
    subgroups: [
      { stratumId: singleClassId, rows: singleClassRows },
      { stratumId: constantScoreId, rows: constantScoreRows },
      { stratumId: descriptiveOnlyId, rows: descriptiveOnlyRows }
    ],
    subgroupManifest,
    finalHoldoutSplitSha256: splitSha256
  });
  assert.equal(report.status, 'complete');
  assert.equal(report.qualified, false);
  assert.equal(report.eligibleStrataCount, 2);
  assert.equal(report.descriptiveOnlyStrataCount, 1);
  assert.equal(report.strata.length, 3);

  const singleClass = report.strata.find(row => row.stratumId === singleClassId);
  assert.equal(singleClass.status, 'not_estimable');
  assert.equal(singleClass.eligible, true);
  assert.equal(singleClass.qualified, false);
  assert.equal(singleClass.reasonCode, 'single_class_outcomes');
  assert.equal(singleClass.outcomeCount, 5000);
  assert.equal(singleClass.rootClusterCount, 500);
  assert.ok(Math.abs(singleClass.metrics.brier - 0.04) < 1e-12);
  assert.equal(singleClass.metrics.logLossSkillScore, null);
  assert.equal(singleClass.metrics.averagePrecisionSkill, null);
  assert.equal(singleClass.metrics.rocAuc, null);
  assert.equal(singleClass.bootstrap, null,
    'single-class strata do not waste 20,000 bootstrap replicates on undefined skill metrics');

  const constantScore = report.strata.find(row => row.stratumId === constantScoreId);
  assert.equal(constantScore.status, 'not_estimable');
  assert.equal(constantScore.eligible, true);
  assert.equal(constantScore.qualified, false);
  assert.equal(constantScore.reasonCode, 'calibration_diagnostic_not_estimable');
  assert.equal(constantScore.outcomeCount, 5000);
  assert.equal(constantScore.rootClusterCount, 500);
  assert.equal(constantScore.metrics.rocAuc, 0.5);
  assert.equal(constantScore.metrics.calibrationSlope, null);
  assert.equal(constantScore.rawMetrics.calibrationSlope, null);
  assert.equal(constantScore.bootstrap, null,
    'constant-score strata do not waste 20,000 bootstrap replicates without an estimable calibration fit');

  const descriptiveOnly = report.strata.find(row => row.stratumId === descriptiveOnlyId);
  assert.equal(descriptiveOnly.status, 'descriptive_only');
  assert.equal(descriptiveOnly.eligible, false);
  assert.equal(descriptiveOnly.qualified, null);
});
function makeCrossFitFixtureRollouts({ clusterCount = 14, drawOnlyClusters = [], outcomeByCluster = null } = {}) {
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
  const drawOnly = new Set(drawOnlyClusters);
  const rows = [];
  for (let clusterIndex = 0; clusterIndex < clusterCount; clusterIndex++) {
    const cluster = 'r369-cross-fit-root-' + String(clusterIndex).padStart(2, '0');
    const snapshot = {
      schema: 'r369.cross_fit.synthetic_root.v1',
      rootIndex: clusterIndex,
      simulatorVersion: 'r557-cross-fit-fixture-v1'
    };
    const initialStateSha256 = Learning.digest(snapshot);
    for (let rowIndex = 0; rowIndex < 10; rowIndex++) {
      let outcome;
      if (drawOnly.has(cluster)) outcome = 'draw';
      else if (outcomeByCluster && outcomeByCluster[cluster]) outcome = outcomeByCluster[cluster][rowIndex % outcomeByCluster[cluster].length];
      else outcome = rowIndex < 4 ? 'ally' : rowIndex < 8 ? 'enemy' : 'draw';
      const features = {
        signal: outcome === 'ally' ? 0.8 + clusterIndex * 0.002
          : outcome === 'enemy' ? -0.8 - clusterIndex * 0.002 : 0,
        rootOffset: (clusterIndex - (clusterCount - 1) / 2) / clusterCount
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

function expectedR369CrossFitFolds(clusterIds) {
  const foldCount = Math.min(5, Math.floor(clusterIds.length / 5));
  const ordered = clusterIds.map(cluster => ({
    cluster,
    key: Learning.digest({ schema: 'R369_WPR_CAL_FOLD', cluster })
  })).sort((left, right) => left.key.localeCompare(right.key));
  const folds = Array.from({ length: foldCount }, () => new Set());
  ordered.forEach((row, index) => folds[index % foldCount].add(row.cluster));
  return folds;
}

function trainR369CrossFitFixtureModel(rollouts, policy, trainingOptions = {}) {
  return Learning.trainWpr({
    ...trainingOptions,
    rollouts,
    featureNames: ['signal', 'rootOffset'],
    policyVersion: policy.version,
    policyId: policy.id,
    policyConfigSha256: policy.configSha256
  });
}

function fitR369CrossFitFixture(fixture, { model = null, trainingOptions = null, method = 'platt' } = {}) {
  const resolvedTrainingOptions = trainingOptions || { epochs: 250, learningRate: 0.05, lambda: 0.01 };
  const finalModel = model || trainR369CrossFitFixtureModel(fixture.rows, fixture.policy, resolvedTrainingOptions);
  return Pipeline.fitCrossFittedWprCalibration({
    model: finalModel,
    rollouts: fixture.rows,
    featureNames: ['signal', 'rootOffset'],
    policy: fixture.policy,
    trainingOptions: resolvedTrainingOptions,
    method
  });
}

function captureR369CrossFitTrainingSets(rollouts, policy, method = 'platt') {
  const model = trainR369CrossFitFixtureModel(rollouts, policy,
    { epochs: 250, learningRate: 0.05, lambda: 0.01 });
  const originalTrainWpr = Learning.trainWpr;
  const fitCalls = [];
  Learning.trainWpr = options => {
    const fitRows = options.rollouts;
    fitCalls.push({
      clusters: [...new Set(fitRows.map(row => row.initialStateCluster))].sort(),
      decisiveClusters: [...new Set(fitRows.filter(row => row.outcome !== 'draw')
        .map(row => row.initialStateCluster))].sort(),
      decisiveRows: fitRows.filter(row => row.outcome !== 'draw').length,
      allyRows: fitRows.filter(row => row.outcome === 'ally').length,
      enemyRows: fitRows.filter(row => row.outcome === 'enemy').length,
      drawRows: fitRows.filter(row => row.outcome === 'draw').length
    });
    return originalTrainWpr(options);
  };
  try {
    const calibration = Pipeline.fitCrossFittedWprCalibration({
      model, rollouts,
      featureNames: ['signal', 'rootOffset'],
      policy,
      trainingOptions: { epochs: 250, learningRate: 0.05, lambda: 0.01 },
      method
    });
    return { model, calibration, fitCalls };
  } finally {
    Learning.trainWpr = originalTrainWpr;
  }
}

test('R369 cross-fit deterministically isolates complete root clusters and checks every fit complement', () => {
  const initial = makeCrossFitFixtureRollouts();
  const clusterIds = [...new Set(initial.rows.map(row => row.initialStateCluster))].sort();
  const expectedFolds = expectedR369CrossFitFolds(clusterIds);
  assert.equal(expectedFolds.length, 2);
  assert.equal(expectedFolds[0].size, 7);
  assert.equal(expectedFolds[1].size, 7);

  const drawOnlyClusters = [expectedFolds[0].values().next().value, expectedFolds[1].values().next().value];
  const fixture = makeCrossFitFixtureRollouts({ drawOnlyClusters });
  const { calibration, fitCalls } = captureR369CrossFitTrainingSets(fixture.rows, fixture.policy);
  assert.equal(calibration.foldCount, 2);
  assert.equal(calibration.trainingClusters.length, 14);
  assert.deepEqual(calibration.trainingClusters, clusterIds);
  assert.equal(calibration.trainingInitialStateHashes.length, 14);
  assert.equal(calibration.trainingRootIdentities.length, 14);
  assert.equal(calibration.outOfFoldCount, 96,
    'draws remain in the source clusters but are excluded from binary out-of-fold calibration rows');
  assert.match(calibration.outOfFoldSha256, /^[a-f0-9]{64}$/);
  assert.match(calibration.calibrationSha256, /^[a-f0-9]{64}$/);
  const { calibrationSha256, ...calibrationBody } = calibration;
  assert.equal(calibrationSha256, Learning.digest(calibrationBody));
  assert.equal(fitCalls.length, 2);

  // R557.3's current development design is 24 independent roots per cell.
  // This synthetic contract checks four deterministic folds and an 18-root
  // training complement for every held-out group.
  const scaleFixture = makeCrossFitFixtureRollouts({ clusterCount: 24 });
  const scaleResult = captureR369CrossFitTrainingSets(scaleFixture.rows, scaleFixture.policy);
  assert.equal(scaleResult.calibration.foldCount, 4);
  assert.equal(scaleResult.calibration.modelBinding.foldCount, 4);
  assert.equal(scaleResult.calibration.modelBinding.foldAssignments.length, 24);
  assert.deepEqual(scaleResult.fitCalls.map(row => row.clusters.length), [18, 18, 18, 18]);

  const isotonic = fitR369CrossFitFixture(initial, { method: 'isotonic' });
  assert.equal(isotonic.modelBinding.calibrationMethod, 'isotonic');
  assert.equal(Pipeline.validateWprCalibrationArtifact(isotonic), true);

  for (let foldIndex = 0; foldIndex < expectedFolds.length; foldIndex++) {
    const heldClusters = expectedFolds[foldIndex];
    const expectedFitClusters = clusterIds.filter(cluster => !heldClusters.has(cluster));
    const call = fitCalls[foldIndex];
    assert.deepEqual(call.clusters, expectedFitClusters,
      'fold ' + foldIndex + ' training complement must exclude every held root cluster');
    assert.equal(call.clusters.length, 7);
    assert.equal(call.decisiveClusters.length, 6,
      'a draw-only root is not counted toward the five decisive-cluster floor');
    assert.ok(call.decisiveRows >= 20,
      'each fold-fit complement independently meets the decisive-row floor');
    assert.ok(call.allyRows > 0 && call.enemyRows > 0,
      'each fold-fit complement independently retains both policy-side classes');
    assert.equal(call.drawRows, 22,
      'source draws remain present in each fit complement while excluded from the binary fit');
  }

  // Reordering input rows must not change which whole root clusters are held out.
  const shuffled = fixture.rows.slice().reverse();
  const repeated = captureR369CrossFitTrainingSets(shuffled, fixture.policy);
  assert.deepEqual(repeated.fitCalls.map(call => call.clusters), fitCalls.map(call => call.clusters));
});

test('R369 cross-fit rejects fewer than ten development clusters before model fitting', () => {
  const fixture = makeCrossFitFixtureRollouts({ clusterCount: 9 });
  assert.throws(
    () => fitR369CrossFitFixture(fixture),
    error => error?.code === 'SELFPLAY_WPR_CALIBRATION_CLUSTERS_INSUFFICIENT'
  );
});
test('R369 cross-fit rejects a fold complement below the decisive-row floor while both classes remain', () => {
  const outcomeByCluster = Object.fromEntries(Array.from({ length: 10 }, (_, index) => {
    const cluster = 'r369-cross-fit-root-' + String(index).padStart(2, '0');
    return [cluster, ['ally', 'enemy', ...Array(8).fill('draw')]];
  }));
  const fixture = makeCrossFitFixtureRollouts({ clusterCount: 10, outcomeByCluster });
  assert.throws(
    () => fitR369CrossFitFixture(fixture, { trainingOptions: { epochs: 100 } }),
    error => error?.code === 'SELFPLAY_DATA_INVALID'
      && /at least 20 decisive non-draw rollouts/.test(error.message),
    'the five-root fit complement has both classes but only ten decisive rows'
  );
});


test('R369 cross-fit rejects one initial-state hash assigned to multiple clusters', () => {
  const fixture = makeCrossFitFixtureRollouts();
  const model = trainR369CrossFitFixtureModel(fixture.rows, fixture.policy);
  const duplicate = structuredClone(fixture.rows[0]);
  duplicate.initialStateCluster = 'forged-second-cluster-for-same-root';
  fixture.rows.push(duplicate);
  assert.throws(
    () => fitR369CrossFitFixture(fixture, { model }),
    error => error?.code === 'SELFPLAY_CLUSTER_IDENTITY_MISMATCH'
  );
});

test('R369 cross-fit fails when a fold-fit complement loses one outcome class', () => {
  const clusterIds = Array.from({ length: 14 }, (_, index) =>
    'r369-cross-fit-root-' + String(index).padStart(2, '0'));
  const folds = expectedR369CrossFitFolds(clusterIds);
  const outcomeByCluster = {};
  for (const cluster of folds[0]) outcomeByCluster[cluster] = ['ally'];
  for (const cluster of folds[1]) outcomeByCluster[cluster] = ['enemy'];
  const fixture = makeCrossFitFixtureRollouts({ outcomeByCluster });
  assert.throws(
    () => fitR369CrossFitFixture(fixture),
    /both policy-side-win and opponent-side-win outcomes/
  );
});

test('R369 cross-fit fails when a fold-fit complement has fewer than five decisive roots', () => {
  const clusterIds = Array.from({ length: 14 }, (_, index) =>
    'r369-cross-fit-root-' + String(index).padStart(2, '0'));
  const folds = expectedR369CrossFitFolds(clusterIds);
  const drawOnlyClusters = [...folds[0]].slice(0, 3);
  const fixture = makeCrossFitFixtureRollouts({ drawOnlyClusters });
  assert.throws(
    () => fitR369CrossFitFixture(fixture),
    /at least five independent initial-state clusters with decisive non-draw outcomes/
  );
});

test('R369 cross-fit rejects mixed feature-provider and policy identities', () => {
  const providerFixture = makeCrossFitFixtureRollouts();
  const providerModel = trainR369CrossFitFixtureModel(providerFixture.rows, providerFixture.policy);
  const changedProvider = structuredClone(providerFixture.rows[0].rolloutFeatureProviderIdentity);
  changedProvider.id = 'unregistered-other-provider';
  providerFixture.rows[0].rolloutFeatureProviderIdentity = changedProvider;
  providerFixture.rows[0].rolloutFeatureProviderIdentitySha256 = Learning.digest(changedProvider);
  assert.throws(
    () => fitR369CrossFitFixture(providerFixture, { model: providerModel }),
    error => error?.code === 'SELFPLAY_FEATURE_PROVIDER_IDENTITY_MISMATCH'
  );

  const policyFixture = makeCrossFitFixtureRollouts();
  const policyModel = trainR369CrossFitFixtureModel(policyFixture.rows, policyFixture.policy);
  const changedPolicyRow = policyFixture.rows.find(row => row.initialStateCluster === 'r369-cross-fit-root-00');
  changedPolicyRow.policyVersion = 'stale-policy-version';
  assert.throws(
    () => fitR369CrossFitFixture(policyFixture, { model: policyModel }),
    error => error?.code === 'SELFPLAY_WPR_CALIBRATION_MODEL_BINDING_MISMATCH',
  );
});



test('R419 continuation target keeps all candidate branches in one source-match cluster', () => {
  const SimulatorIdentity = require('../src/strategy/engine_simulator_identity.js');
  const simulatorIdentity = SimulatorIdentity.getSimulatorIdentity();
  const base = R419.validatePopulationDomain({
    schema: R419.SCHEMA_V2, populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    sourceKind: 'engine_simulator', labelSource: 'engine_terminal_outcome', seedProtocol: 'deterministic_no_luck',
    policyId: 'candidate-policy', policyVersion: 'v1', policyConfigSha256: '1'.repeat(64),
    simulatorVersion: simulatorIdentity.version, simulatorIdentity,
    simulatorIdentitySha256: Learning.digest(simulatorIdentity),
    opponentPolicyId: 'opponent-policy', opponentPolicyVersion: 'v1', opponentPolicyConfigSha256: '2'.repeat(64),
    teammatePolicyId: null, teammatePolicyVersion: null, teammatePolicyConfigSha256: null,
    controllerCounts: { ally: { engine: 1, gameAi: 0, player: 0 }, enemy: { engine: 0, gameAi: 1, player: 0 } },
    startingAliveCounts: { ally: 1, enemy: 1 }
  });
  const utility = { id: 'r824-known-terminal-outcome-utility', version: 'v1', configSha256: '3'.repeat(64) };
  const contract = {
    schema: R419.CANDIDATE_CONTINUATION_POPULATION_SCHEMA,
    target: R419.CANDIDATE_CONTINUATION_TARGET,
    labelSource: 'r824_same_process_simulator_terminal_state_outcome',
    drawTreatment: 'excluded_from_binary_fit_and_binary_metrics',
    receiptSchema: 'veyra.strategic_move.candidate_continuation_receipt.r824.v3',
    rootActionSemantics: 'exogenous_verified_candidate_not_policy_selected',
    targetPolicySemantics: 'controlled_actor_continuation_policy_after_root_action',
    policyIdentitySource: 'r824_rollout_configuration.continuationPolicyIdentity',
    basePopulationContract: base.contract, basePopulationContractSha256: base.sha256,
    featureProviderIdentity: rolloutFeatureProviderIdentity,
    featureProviderIdentitySha256: rolloutFeatureProviderIdentitySha256,
    featureNames: ['continuation_health', 'continuation_pressure'],
    utilityEvaluatorIdentity: utility, rolloutConfigurationSha256: '4'.repeat(64),
    branchGrouping: 'source_match_cluster_shared_across_candidate_branches_and_roots',
    minimumIndependentMatchClusters: 5
  };
  const validDomain = R419.validateCandidateContinuationPopulationContract(contract);
  assert.equal(validDomain.contract.basePopulationContractSha256, base.sha256);
  assert.throws(() => R419.validateCandidateContinuationPopulationContract({
    ...contract, receiptSchema: 'veyra.strategic_move.candidate_continuation_receipt.r824.v2'
  }), error => error.code === 'WPR_CONTINUATION_TARGET_CONTRACT_INVALID',
  'the continuation population cannot silently downgrade its supervised label binding to R824 v2');

  const generatedMatchIds = [];
  function rowsForMatch(index) {
    const matchId = 'synthetic-match-' + index;
    generatedMatchIds.push(matchId);
    const matchSha = Learning.digest({ schema: 'veyra.wpr.candidate_continuation_source_match_id.r419.v1', matchId });
    const clusterId = Learning.digest({ schema: 'veyra.wpr.candidate_continuation_source_match_cluster.r419.v1',
      sourceMatchIdSha256: matchSha });
    const worldId = 'world-' + index, worldStateSha256 = Learning.digest({ worldId });
    const material = { schema: 'veyra.opponent_runtime_state.engine_scenario_materialization.r824.v1',
      id: 'fixture', version: 'v1', configSha256: '5'.repeat(64), sourceSha256: '6'.repeat(64),
      matchId, worldId, inputWorldStateSha256: worldStateSha256, scenarioSha256: Learning.digest({ matchId, worldId }) };
    const world = { worldId, worldStateSha256, knownnessSha256: Learning.digest({ worldId }),
      evidenceClass: 'simulator_assumption', evidenceRef: 'fixture://wpr/' + matchId,
      evidenceSha256: Learning.digest({ evidence: matchId }),
      beliefProviderIdentity: { id: 'fixture-belief', version: 'v1', configSha256: '7'.repeat(64), sourceSha256: '8'.repeat(64) },
      scenarioMaterializationIdentity: material };
    const point = { schema: 'veyra.strategic_move.decision_point_identity.r558.v1',
      actorId: 'ally-1', side: 'ally', decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
      rootStateSha256: Learning.digest({ root: matchId }),
      candidateSetSha256: Learning.digest(['candidate:0', 'candidate:1']), candidateCount: 2 };
    const pointSha = Learning.digest(canonical(point));
    const observation = { schema: 'fixture.continuation.v1', matchId, worldId,
      featureCutoff: 'pre_action_exclusive', postDecisionOutcomeIncluded: false };
    const observationSha = Learning.digest(canonical(observation));
    const cursor = { schema: 'veyra.r824.simulated_continuation_decision_point.v1',
      rootDecisionCursor: point.decisionCursor, simulatedActionIndex: 3, exclusiveEventOrder: 6,
      sameActorDecisionIndex: 1, actorId: point.actorId, side: point.side };
    const continuation = { schema: cursor.schema, rootDecisionPointSha256: pointSha,
      actorId: point.actorId, side: point.side, cursor,
      stateSha256: Learning.digest({ state: matchId }), observationSha256: observationSha,
      candidateSetSha256: Learning.digest({ legal: matchId }), candidateCount: 2 };
    return [0, 1].map(candidate => ({
      schema: R419.CANDIDATE_CONTINUATION_ROW_SCHEMA, target: R419.CANDIDATE_CONTINUATION_TARGET,
      labelSource: contract.labelSource,
      receiptSchema: 'veyra.strategic_move.candidate_continuation_receipt.r824.v3',
      rootActionSemantics: contract.rootActionSemantics,
      targetPolicySemantics: contract.targetPolicySemantics,
      policyIdentitySource: contract.policyIdentitySource,
      receiptSha256: Learning.digest({ matchId, candidate }), syntheticOnly: true,
      terminalOutcome: candidate === 0 ? 'policy_side_win' : 'opponent_side_win',
      terminalOutcomeSide: 'ally', terminalStateSha256: Learning.digest({ terminal: matchId, candidate }),
      terminalOutcomeIdentity: {
        schema: 'veyra.strategic_move.candidate_continuation_terminal_outcome.r824.v1',
        rootActorSide: 'ally', winnerSide: candidate === 0 ? 'ally' : 'enemy',
        outcome: candidate === 0 ? 'policy_side_win' : 'opponent_side_win',
        terminalStateSha256: Learning.digest({ terminal: matchId, candidate })
      },
      sourceMatchIdSha256: matchSha, sourceMatchClusterId: clusterId,
      populationContractSha256: base.sha256, populationId: base.contract.populationId, matchMode: base.contract.matchMode,
      policyIdentity: { id: base.contract.policyId, version: base.contract.policyVersion, configSha256: base.contract.policyConfigSha256 },
      rootDecisionPointIdentity: point, rootDecisionPointSha256: pointSha,
      rootCandidateSetIdentity: { candidateSetSha256: point.candidateSetSha256, candidateCount: 2 },
      candidateHandle: 'candidate:' + candidate, rootActionSha256: Learning.digest({ matchId, candidate }),
      verifiedRootActionSha256: Learning.digest({ verifiedRootAction: matchId, candidate }),
      sourceWorldIdentity: world,
      opponentPolicyIdentity: { id: base.contract.opponentPolicyId, version: base.contract.opponentPolicyVersion,
        configSha256: base.contract.opponentPolicyConfigSha256 },
      simulatorIdentity, rolloutConfigurationSha256: contract.rolloutConfigurationSha256,
      utilityEvaluatorIdentity: utility, continuationDecisionPointIdentity: continuation, continuationCursor: cursor,
      continuationObservationSha256: observationSha, continuationObservation: observation,
      featureCutoff: 'pre_action_exclusive', postDecisionOutcomeIncluded: false,
      featureProviderIdentity: rolloutFeatureProviderIdentity,
      featureProviderIdentitySha256: rolloutFeatureProviderIdentitySha256,
      featureNames: contract.featureNames, features: { continuation_health: 0.7, continuation_pressure: 0.2 }
    }));
  }
  // Development code receives only nine declared development matches.
  // The one frozen final-test cluster is generated from its pre-registered
  // match-ID/cluster metadata; no final-test receipt, outcome, observation,
  // feature vector or row object is constructed in this fixture.
  const developmentRows = Array.from({ length: 12 }, (_, i) => rowsForMatch(i)).flat();
  const developmentClusterIds = [...new Set(
    developmentRows.map(row => row.sourceMatchClusterId)
  )].sort();
  const finalTestMatchId = 'synthetic-match-12';
  const finalTestMatchIdSha256 = Learning.digest({
    schema: 'veyra.wpr.candidate_continuation_source_match_id.r419.v1',
    matchId: finalTestMatchId
  });
  const finalTestClusterId = Learning.digest({
    schema: 'veyra.wpr.candidate_continuation_source_match_cluster.r419.v1',
    sourceMatchIdSha256: finalTestMatchIdSha256
  });
  assert.ok(!developmentClusterIds.includes(finalTestClusterId));
  assert.ok(!generatedMatchIds.includes(finalTestMatchId),
    'the held-out final-test match is never materialized as a training/test fixture row');

  const splitManifestCore = {
    schema: R419.CANDIDATE_CONTINUATION_SPLIT_MANIFEST_SCHEMA,
    target: R419.CANDIDATE_CONTINUATION_TARGET,
    populationContractSha256: validDomain.sha256,
    splitPolicyIdentity: {
      id: 'r419-continuation-source-match-split',
      version: 'v1',
      configSha256: '9'.repeat(64)
    },
    trainingClusters: developmentClusterIds.slice(0, 6),
    modelSelectionClusters: developmentClusterIds.slice(6, 9),
    calibrationClusters: developmentClusterIds.slice(9, 12),
    finalTestClusters: [finalTestClusterId]
  };
  const splitManifest = {
    ...splitManifestCore,
    sha256: R419.candidateContinuationSplitManifestSha256(splitManifestCore)
  };
  const result = R419.validateCandidateContinuationTrainingRows(
    developmentRows, contract, { splitManifest, allowSyntheticFixtures: true }
  );
  assert.equal(result.rowCount, 24);
  assert.equal(result.sourceMatchClusterCount, 12);
  assert.equal(result.completeWorldPolicyCellCount, 12);
  assert.deepEqual(result.sourceMatchClusterIds, developmentClusterIds);
  assert.deepEqual(result.splitManifest.finalTestClusters, [finalTestClusterId]);

  function appendWorldVariant(variant, { changeWorldId = false, changeSemanticState = false } = {}) {
    return developmentRows.concat(developmentRows.slice(0, 2).map((row, index) => {
      const originalWorld = row.sourceWorldIdentity;
      const worldId = changeWorldId ? originalWorld.worldId + '-alias' : originalWorld.worldId;
      const worldStateSha256 = changeSemanticState
        ? Learning.digest({ variant, worldId, index, state: 'different' })
        : originalWorld.worldStateSha256;
      const knownnessSha256 = changeSemanticState
        ? Learning.digest({ variant, worldId, index, knownness: 'different' })
        : originalWorld.knownnessSha256;
      const scenarioMaterializationIdentity = {
        ...originalWorld.scenarioMaterializationIdentity,
        worldId,
        inputWorldStateSha256: worldStateSha256,
        scenarioSha256: Learning.digest({ variant, worldId, worldStateSha256, index })
      };
      return {
        ...row,
        receiptSha256: Learning.digest({ original: row.receiptSha256, variant, index }),
        sourceWorldIdentity: {
          ...originalWorld,
          worldId,
          worldStateSha256,
          knownnessSha256,
          evidenceRef: 'fixture://wpr/' + variant,
          evidenceSha256: Learning.digest({ variant, worldId, index }),
          scenarioMaterializationIdentity
        }
      };
    }));
  }

  const reusedWorldIdRows = appendWorldVariant('same-id-different-payload', {
    changeSemanticState: true
  });
  assert.throws(() => R419.validateCandidateContinuationTrainingRows(
    reusedWorldIdRows, contract, { splitManifest, allowSyntheticFixtures: true }
  ), error => error.code === 'WPR_CONTINUATION_WORLD_IDENTITY_MISMATCH',
  'one world ID cannot name different state/evidence/materializations for the same root decision point');

  const aliasedWorldRows = appendWorldVariant('same-semantic-world-under-two-ids', {
    changeWorldId: true
  });
  assert.throws(() => R419.validateCandidateContinuationTrainingRows(
    aliasedWorldRows, contract, { splitManifest, allowSyntheticFixtures: true }
  ), error => error.code === 'WPR_CONTINUATION_WORLD_ALIAS_DUPLICATE',
  'two source IDs cannot double-count the same state+knownness world for one root decision point');

  const missingVerifiedRootDigest = structuredClone(developmentRows);
  delete missingVerifiedRootDigest[0].verifiedRootActionSha256;
  assert.throws(() => R419.validateCandidateContinuationTrainingRows(
    missingVerifiedRootDigest, contract, { splitManifest, allowSyntheticFixtures: true }
  ), error => error.code === 'WPR_CONTINUATION_CONTRACT_INVALID',
  'R419 rows must preserve the R824 v3 independently verified root-candidate digest');
  const malformedVerifiedRootDigest = structuredClone(developmentRows);
  malformedVerifiedRootDigest[0].verifiedRootActionSha256 = 'not-a-sha256';
  assert.throws(() => R419.validateCandidateContinuationTrainingRows(
    malformedVerifiedRootDigest, contract, { splitManifest, allowSyntheticFixtures: true }
  ), /verifiedRootActionSha256 must be a SHA-256 digest/,
  'R419 validates the preserved root-candidate proof digest instead of only accepting its field name');
  assert.equal(result.trainingEligible, false);
  assert.equal(result.syntheticFixtureCount, 24);
  assert.throws(() => R419.validateCandidateContinuationTrainingRows(
    developmentRows, contract, { splitManifest }
  ), error => error.code === 'WPR_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED');
  const callerAuthored = structuredClone(developmentRows);
  callerAuthored.forEach(row => { row.syntheticOnly = false; });
  assert.throws(() => R419.validateCandidateContinuationTrainingRows(
    callerAuthored, contract, { splitManifest }
  ), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_ROW_NOT_AUTHENTICATED');
  const missingBranch = developmentRows.filter((row, i) => i !== 1);
  assert.throws(() => R419.validateCandidateContinuationTrainingRows(
    missingBranch, contract, { splitManifest, allowSyntheticFixtures: true }
  ), error => error.code === 'WPR_CONTINUATION_CANDIDATE_BRANCH_COVERAGE_INCOMPLETE');
  const split = structuredClone(developmentRows);
  split[1].sourceMatchClusterId = Learning.digest({ forged: true });
  assert.throws(() => R419.validateCandidateContinuationTrainingRows(
    split, contract, { splitManifest, allowSyntheticFixtures: true }
  ), error => error.code === 'WPR_CONTINUATION_SPLIT_CLUSTER_MISMATCH',
  'source-match cluster metadata cannot be relabelled before row outcome/feature validation');

  // The final-test cluster is present only as immutable split metadata. There
  // is no finalTest row array, row count, outcome summary or feature reference
  // in the development partition returned to fit/selection/calibration.
  const partition = R419.partitionCandidateContinuationTrainingRows({
    developmentRows,
    populationContract: contract,
    splitManifest,
    allowSyntheticFixtures: true
  });
  assert.equal(partition.groupKey, 'sourceMatchClusterId');
  assert.equal(partition.developmentSourceMatchClusterCount, 12);
  assert.equal(partition.schema, 'veyra.wpr.candidate_continuation_development_split_assignment.r419.v3');
  assert.deepEqual(Object.keys(partition.splits).sort(), ['calibration', 'modelSelection', 'training']);
  assert.equal(Object.hasOwn(partition.splits, 'finalTest'), false);
  assert.equal(partition.finalTestRowsAvailable, false);
  assert.deepEqual(partition.finalTestClusterIds, splitManifest.finalTestClusters);
  for (const forbiddenField of [
    'finalTestRows', 'finalTestRowCount', 'finalTestOutcomeCounts',
    'finalTestRootDecisionPointCount', 'finalTestCompleteWorldPolicyCellCount',
    'finalTestFeatureNames', 'finalTestFeatures'
  ]) {
    assert.equal(Object.hasOwn(partition, forbiddenField), false,
      'development partition must not expose held-out final-test field ' + forbiddenField);
  }
  assert.equal(Object.hasOwn(partition.splitManifest, 'finalTestRows'), false);
  assert.equal(Object.hasOwn(partition.splitManifest, 'finalTestOutcomeCounts'), false);
  assert.equal(partition.cohortTrainingEligible, false,
    'synthetic source-match clusters never qualify a production training cohort');
  assert.equal(partition.trainingEligible, false,
    'synthetic source-match clusters can test split mechanics but never become training-eligible');
  assert.equal(partition.trainingSplitSupport.status, 'insufficient_training_partition_support');
  assert.equal(partition.trainingSplitSupport.decisiveRowCount, 12);
  assert.equal(partition.trainingSplitSupport.minimumDecisiveRows, 20);
  assert.deepEqual(partition.trainingSplitSupport.reasonCodes, ['decisive_rows_below_floor']);
  assert.equal(partition.nonTrainingSplitSupportStatus,
    'not_assessed_role_specific_floors_not_declared');
  assert.equal(partition.modelStatus, 'development_fit_and_calibration_not_performed');
  assert.equal(partition.calibrationStatus, 'development_calibration_not_performed');
  assert.equal(partition.scoringAvailable, false);
  assert.deepEqual(partition.splits.training.sourceMatchClusterIds, splitManifest.trainingClusters);
  assert.deepEqual(partition.splits.modelSelection.sourceMatchClusterIds, splitManifest.modelSelectionClusters);
  assert.deepEqual(partition.splits.calibration.sourceMatchClusterIds, splitManifest.calibrationClusters);
  assert.equal(partition.splits.training.rowCount, 12);
  assert.equal(partition.splits.modelSelection.rowCount, 6);
  assert.equal(partition.splits.calibration.rowCount, 6);
  for (const row of developmentRows) {
    assert.ok(partition.clusterRoleById[row.sourceMatchClusterId],
      'every supplied development branch inherits the frozen source-match cluster role');
  }
  assert.equal(partition.clusterRoleById[finalTestClusterId], 'finalTest',
    'the final-test role is known from manifest metadata without materializing any final-test row');

  // The held-out artifact is independent and is never passed to the model fit
  // or calibration APIs. Sentinel getters make any accidental inspection
  // immediately visible; exact input-key contracts reject attempts to attach
  // this artifact to a development operation.
  let heldOutTouches = 0;
  const heldOutFinalTestArtifact = new Proxy({}, {
    get() { heldOutTouches += 1; throw new Error('held-out final-test artifact was inspected'); },
    ownKeys() { heldOutTouches += 1; throw new Error('held-out final-test artifact was enumerated'); },
    getOwnPropertyDescriptor() { heldOutTouches += 1; throw new Error('held-out final-test descriptor was inspected'); }
  });
  assert.throws(() => ContinuationModel.fitCandidateContinuationWprModel({
    developmentRows, populationContract: contract, splitManifest,
    finalTestArtifact: heldOutFinalTestArtifact
  }), error => error.code === 'WPR_CONTINUATION_MODEL_INVALID');
  assert.throws(() => ContinuationModel.fitCandidateContinuationWprCalibration({
    model: {}, developmentRows, populationContract: contract, splitManifest,
    finalTestArtifact: heldOutFinalTestArtifact
  }), error => error.code === 'WPR_CONTINUATION_MODEL_INVALID');
  assert.equal(heldOutTouches, 0,
    'fit and calibration reject held-out artifacts without reading their row properties');
  const heldOutRowSentinel = new Proxy({}, {
    get(_target, property) {
      // Array.concat probes this protocol symbol before inserting the row;
      // it is not a row-data read and must not trip the held-out sentinel.
      if (property === Symbol.isConcatSpreadable) return false;
      if (property === 'sourceMatchIdSha256') return finalTestMatchIdSha256;
      if (property === 'sourceMatchClusterId') return finalTestClusterId;
      heldOutTouches += 1;
      throw new Error('held-out row outcome/feature property was inspected: ' + String(property));
    }
  });
  assert.throws(() => R419.validateCandidateContinuationTrainingRows(
    developmentRows.concat(heldOutRowSentinel), contract,
    { splitManifest, allowSyntheticFixtures: true }
  ), error => error.code === 'WPR_CONTINUATION_DEVELOPMENT_CLUSTER_COVERAGE_MISMATCH');
  assert.equal(heldOutTouches, 0,
    'the development validator rejects a final-test cluster after reading only its source-match metadata, before outcome/feature access');

  let forbiddenReceiptValidatorCalls = 0;
  let forbiddenFeatureProviderCalls = 0;
  assert.throws(() => R419.createCandidateContinuationTrainingRows({
    developmentReceiptEntries: [{
      receipt: {},
      expectedBindings: {
        sourceWorldIdentity: {
          scenarioMaterializationIdentity: { matchId: finalTestMatchId }
        }
      }
    }],
    receiptValidator() { forbiddenReceiptValidatorCalls += 1; return {}; },
    populationContract: contract,
    splitManifest,
    featureProvider() { forbiddenFeatureProviderCalls += 1; return {}; },
    featureProviderIdentity: rolloutFeatureProviderIdentity,
    featureProviderIdentitySha256: rolloutFeatureProviderIdentitySha256,
    featureNames: contract.featureNames
  }), error => error.code === 'WPR_CONTINUATION_FINAL_TEST_RECEIPT_FORBIDDEN');
  assert.equal(forbiddenReceiptValidatorCalls, 0,
    'final-test receipt candidates are rejected before invoking R824 receipt validation');
  assert.equal(forbiddenFeatureProviderCalls, 0,
    'final-test receipt candidates are rejected before constructing continuation features');

  const overlappingSplitCore = {
    ...splitManifestCore,
    trainingClusters: [...splitManifestCore.trainingClusters, splitManifestCore.finalTestClusters[0]].sort()
  };
  const overlappingSplit = {
    ...overlappingSplitCore,
    sha256: R419.candidateContinuationSplitManifestSha256(overlappingSplitCore)
  };
  assert.throws(() => R419.partitionCandidateContinuationTrainingRows({
    developmentRows, populationContract: contract, splitManifest: overlappingSplit, allowSyntheticFixtures: true
  }), error => error.code === 'WPR_CONTINUATION_SPLIT_LEAKAGE');

  const omittedClusterSplitCore = {
    ...splitManifestCore,
    modelSelectionClusters: splitManifestCore.modelSelectionClusters.slice(0, 1)
  };
  const omittedClusterSplit = {
    ...omittedClusterSplitCore,
    sha256: R419.candidateContinuationSplitManifestSha256(omittedClusterSplitCore)
  };
  assert.throws(() => R419.partitionCandidateContinuationTrainingRows({
    developmentRows, populationContract: contract, splitManifest: omittedClusterSplit, allowSyntheticFixtures: true
  }), error => error.code === 'WPR_CONTINUATION_DEVELOPMENT_CLUSTER_COVERAGE_MISMATCH');

  const tamperedDigestSplit = { ...splitManifest, sha256: '8'.repeat(64) };
  assert.throws(() => R419.partitionCandidateContinuationTrainingRows({
    developmentRows, populationContract: contract, splitManifest: tamperedDigestSplit, allowSyntheticFixtures: true
  }), error => error.code === 'WPR_CONTINUATION_SPLIT_MANIFEST_DIGEST_MISMATCH');

  const wrongPopulationCore = {
    ...splitManifestCore,
    populationContractSha256: '7'.repeat(64)
  };
  const wrongPopulationSplit = {
    ...wrongPopulationCore,
    sha256: R419.candidateContinuationSplitManifestSha256(wrongPopulationCore)
  };
  assert.throws(() => R419.partitionCandidateContinuationTrainingRows({
    developmentRows, populationContract: contract, splitManifest: wrongPopulationSplit, allowSyntheticFixtures: true
  }), error => error.code === 'WPR_CONTINUATION_SPLIT_MANIFEST_BINDING_MISMATCH');

  const unsortedSplitCore = {
    ...splitManifestCore,
    trainingClusters: splitManifestCore.trainingClusters.slice().reverse()
  };
  const unsortedSplit = {
    ...unsortedSplitCore,
    sha256: R419.candidateContinuationSplitManifestSha256(unsortedSplitCore)
  };
  assert.throws(() => R419.partitionCandidateContinuationTrainingRows({
    developmentRows, populationContract: contract, splitManifest: unsortedSplit, allowSyntheticFixtures: true
  }), error => error.code === 'WPR_CONTINUATION_SPLIT_MANIFEST_INVALID');

  // The numerical solver is a deterministic weighted binary-logistic core.
  // The source-bound model entry point below still rejects these synthetic
  // receipt rows; this fixture tests only the optimizer, not model admission.
  const numericFitInput = {
    featureVectors: [[-2], [-1], [1], [2]],
    labels: [0, 0, 1, 1],
    sampleWeights: [1, 1, 1, 1],
    epochs: 400,
    learningRate: 0.05,
    lambda: 0.01
  };
  const numericFitA = ContinuationModel.fitWeightedBinaryLogistic(numericFitInput);
  const numericFitB = ContinuationModel.fitWeightedBinaryLogistic(numericFitInput);
  assert.deepEqual(numericFitA, numericFitB, 'identical vectors/options produce identical coefficients');
  assert.equal(numericFitA.coefficients.length, 2);
  assert.ok(numericFitA.coefficients.every(Number.isFinite));
  assert.ok(numericFitA.coefficients[1] > 0, 'the positive feature tracks the positive training label');
  assert.ok(Number.isFinite(numericFitA.objective));
  assert.throws(() => ContinuationModel.fitWeightedBinaryLogistic({
    ...numericFitInput, featureVectors: [[-2], [NaN], [1], [2]]
  }), error => error.code === 'WPR_CONTINUATION_MODEL_TRAINING_DATA_INVALID');

  // Synthetic fixture receipts can validate cohort/split mechanics, but never
  // cross the actual candidate-continuation model-fit boundary.
  assert.throws(() => ContinuationModel.fitCandidateContinuationWprModel({
    developmentRows, populationContract: contract, splitManifest
  }), error => error.code === 'WPR_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED');


});

process.stdout.write('R419 cross-population root-cluster matrix and population metric checks complete\n');
