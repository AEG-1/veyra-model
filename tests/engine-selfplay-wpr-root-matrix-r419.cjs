#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const R419 = require('../training/wpr/engine_selfplay_wpr_population_r419.js');
const POPULATIONS = [
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
];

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

process.stdout.write('R419 cross-population root-cluster matrix checks complete\n');
