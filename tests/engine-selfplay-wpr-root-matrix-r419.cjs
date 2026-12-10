#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const R419 = require('../training/wpr/engine_selfplay_wpr_population_r419.js');
const R369 = require('../training/pipeline/engine_learning_pipeline.js');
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
  const calibration = R419.fitWprPopulationCalibration({
    model,
    trainingRollouts,
    domainContract,
    method: 'platt',
    trainingOptions: { epochs: 500 }
  });
  const boundModel = R419.bindWprModelToPopulation({
    model,
    trainingRollouts,
    domainContract,
    calibration
  });
  // Exercise the existing R369 cross-fit implementation using synthetic rows
  // only. No R557 calibration or final-test roots are materialized here.
  const expectedTrainingClusters = [...new Set(trainingRollouts.map(row => row.initialStateCluster))].sort();
  const deterministicFoldOrder = expectedTrainingClusters.map(cluster => ({
    cluster,
    key: Learning.digest({ schema: 'R369_WPR_CAL_FOLD', cluster })
  })).sort((left, right) => left.key.localeCompare(right.key));
  const expectedFoldByCluster = new Map(
    deterministicFoldOrder.map((row, index) => [row.cluster, index % 2])
  );
  const originalTrainWpr = Learning.trainWpr;
  const observedFitCalls = [];
  let repeatedCalibration;
  Learning.trainWpr = options => {
    observedFitCalls.push(options.rollouts);
    return originalTrainWpr(options);
  };
  try {
    repeatedCalibration = R419.fitWprPopulationCalibration({
      model,
      trainingRollouts,
      domainContract,
      method: 'platt',
      trainingOptions: { epochs: 500 }
    });
  } finally {
    Learning.trainWpr = originalTrainWpr;
  }
  assert.equal(repeatedCalibration.calibrationSha256, calibration.calibrationSha256,
    'cross-fit artifact identity is deterministic for fixed roots, rows, provider and settings');
  assert.equal(repeatedCalibration.calibration.foldCount, 2,
    'ten independent roots produce the maintained two-fold minimum');
  assert.equal(repeatedCalibration.trainingInitialStateClusters.length, 10);
  assert.equal(repeatedCalibration.calibration.outOfFoldCount, 90,
    'draw rows remain in the source denominator but are excluded from binary calibration');
  assert.equal(observedFitCalls.length, 2, 'the maintained fitter trains one model per held-out fold');
  observedFitCalls.forEach((fitRows, foldIndex) => {
    const fitClusters = new Set(fitRows.map(row => row.initialStateCluster));
    const heldClusters = expectedTrainingClusters.filter(cluster =>
      expectedFoldByCluster.get(cluster) === foldIndex);
    assert.equal(heldClusters.length, 5);
    assert.equal(fitClusters.size, 5);
    assert.ok(heldClusters.every(cluster => !fitClusters.has(cluster)),
      'no held-out root cluster may enter its fold model');
    assert.ok(expectedTrainingClusters.filter(cluster => !fitClusters.has(cluster))
      .every(cluster => heldClusters.includes(cluster)),
    'each deterministic fold excludes exactly its assigned root clusters');
    const decisive = fitRows.filter(row => row.outcome !== 'draw');
    assert.ok(decisive.length >= 20, 'every fold complement independently meets the decisive-row floor');
    assert.equal(new Set(decisive.map(row => row.outcome)).size, 2,
      'every fold complement independently retains both outcome classes');
    assert.ok(new Set(decisive.map(row => row.initialStateCluster)).size >= 5,
      'every fold complement independently meets the decisive-root floor');
  });

  assert.throws(() => R369.fitCrossFittedWprCalibration({
    rollouts: trainingRollouts.filter(row => row.initialStateCluster !== expectedTrainingClusters[9]),
    featureNames: ['signal'],
    policy: { id: policyId, version: policyVersion, configSha256: policyConfigSha256 },
    method: 'platt',
    trainingOptions: { epochs: 100 }
  }), error => error.code === 'SELFPLAY_WPR_CALIBRATION_CLUSTERS_INSUFFICIENT',
  'fewer than ten independent roots cannot create two cross-fit folds');

  const underFloorRows = trainingRollouts.filter((row, index) =>
    row.outcome !== 'draw' && [0, 5, 6].includes(index % 10));
  assert.throws(() => R369.fitCrossFittedWprCalibration({
    rollouts: underFloorRows,
    featureNames: ['signal'],
    policy: { id: policyId, version: policyVersion, configSha256: policyConfigSha256 },
    method: 'platt',
    trainingOptions: { epochs: 100 }
  }), error => error.code === 'SELFPLAY_DATA_INVALID',
  'a fold complement with fewer than twenty decisive rows must fail in the maintained trainer');

  const singleClassPerFoldRows = trainingRollouts.map(row => ({
    ...row,
    outcome: row.outcome === 'draw' ? 'draw'
      : expectedFoldByCluster.get(row.initialStateCluster) === 0 ? 'ally' : 'enemy'
  }));
  assert.throws(() => R369.fitCrossFittedWprCalibration({
    rollouts: singleClassPerFoldRows,
    featureNames: ['signal'],
    policy: { id: policyId, version: policyVersion, configSha256: policyConfigSha256 },
    method: 'platt',
    trainingOptions: { epochs: 100 }
  }), error => error.code === 'SELFPLAY_DATA_INVALID',
  'each fold complement must contain both decisive outcome classes');

  const mixedProviderRows = trainingRollouts.map((row, index) => index === 0 ? {
    ...row,
    rolloutFeatureProviderIdentity: {
      ...rolloutFeatureProviderIdentity,
      configSha256: 'e'.repeat(64)
    },
    rolloutFeatureProviderIdentitySha256: Learning.digest({
      ...rolloutFeatureProviderIdentity,
      configSha256: 'e'.repeat(64)
    })
  } : row);
  assert.throws(() => R369.fitCrossFittedWprCalibration({
    rollouts: mixedProviderRows,
    featureNames: ['signal'],
    policy: { id: policyId, version: policyVersion, configSha256: policyConfigSha256 },
    method: 'platt',
    trainingOptions: { epochs: 100 }
  }), error => error.code === 'SELFPLAY_FEATURE_PROVIDER_IDENTITY_MISMATCH',
  'a fold cannot mix rollout feature-provider identities');

  const crossClusterRootReuse = trainingRollouts.map((row, index) => index === 10 ? {
    ...row,
    initialStateCluster: expectedTrainingClusters[1],
    initialStateSha256: trainingRollouts[0].initialStateSha256,
    initialStateSnapshot: trainingRollouts[0].initialStateSnapshot
  } : row);
  assert.throws(() => R369.fitCrossFittedWprCalibration({
    rollouts: crossClusterRootReuse,
    featureNames: ['signal'],
    policy: { id: policyId, version: policyVersion, configSha256: policyConfigSha256 },
    method: 'platt',
    trainingOptions: { epochs: 100 }
  }), error => error.code === 'SELFPLAY_CLUSTER_IDENTITY_MISMATCH',
  'one source-root hash cannot be relabelled into a second fold cluster');

  const evaluation = R369.evaluateCalibratedWpr({
    model,
    calibration: calibration.calibration,
    rollouts: makeEvaluationRows(false)
  });
  assert.notEqual(evaluation.rawMetrics, evaluation.calibratedMetrics,
    'raw and calibrated predictions retain separate metric objects');
  assert.equal(evaluation.rawMetrics.count, evaluation.calibratedMetrics.count);
  assert.equal(evaluation.raw.logLoss, evaluation.rawMetrics.logLoss);
  assert.equal(evaluation.logLoss, evaluation.calibratedMetrics.logLoss);
  assert.equal(evaluation.calibration.foldCount, calibration.calibration.foldCount);
  assert.throws(() => R369.evaluateCalibratedWpr({
    model,
    calibration: calibration.calibration,
    rollouts: trainingRollouts
  }), error => error.code === 'SELFPLAY_EVALUATION_LEAKAGE',
  'model/calibration training roots cannot be reused as evaluation roots');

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
  assert.throws(() => R419.bindWprModelToPopulation({
    model: changedModel,
    trainingRollouts,
    domainContract,
    calibration
  }), error => error.code === 'WPR_CALIBRATION_PROVENANCE_MISMATCH',
  'a calibrator cannot be rebound to a different frozen model identity');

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

process.stdout.write('R419 cross-population root-cluster matrix and population metric checks complete\n');
