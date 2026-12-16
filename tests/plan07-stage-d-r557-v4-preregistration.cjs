'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Learning = require('../training/pipeline/engine_selfplay_learning.js');
require('../training/wpr/engine_selfplay_wpr_population.js');
const RootSource = require('../training/pipeline/engine_simulator_root_source.js');
const v3Manifest = require('../data/plan07_simulator_root_seed_manifest_r557_v3.json');
const v4Manifest = require('../data/plan07_simulator_root_seed_manifest_r557_v4.json');

assert.deepEqual(RootSource.getSeedManifest('r557.3'), v3Manifest,
  'introducing v4 must not mutate the frozen v3 manifest');
assert.deepEqual(RootSource.getSeedManifest('r557.4'), v4Manifest,
  'v4 root source must return only its separately pinned manifest');
assert.equal(RootSource.getSeedManifestSha256('r557.3'), Learning.digest(v3Manifest));
assert.equal(RootSource.getSeedManifestSha256('r557.4'), Learning.digest(v4Manifest));
assert.equal(RootSource.getRootGeneratorConfig('r557.4').splitProtocol,
  'frozen_root_cluster_partition_v4');
assert.deepEqual(RootSource.getRootGeneratorConfig('r557.4').splitAllocation, {
  training: 20,
  model_selection: 12,
  calibration: 12,
  final_test: 12
});
assert.equal(RootSource.getRootGeneratorConfig('r557.4').tokenInitialization.initialBalance, 40);
assert.equal(RootSource.getRootGeneratorConfig('r557.4').tokenInitialization.maximum, 40);

const expectedCounts = { training: 20, model_selection: 12, calibration: 12, final_test: 12 };
const observedCounts = Object.fromEntries(Object.keys(expectedCounts).map(split => [
  split, v4Manifest.seeds.filter(row => row.splitPartition === split).length
]));
assert.deepEqual(observedCounts, expectedCounts);
assert.equal(v4Manifest.seeds.length, 56);
assert.equal(new Set(v4Manifest.seeds.map(row => row.seedId)).size, 56);
assert.equal(new Set(v4Manifest.seeds.map(row => row.seed)).size, 56);
assert.ok(v4Manifest.seeds.every(row => row.seedId.startsWith('plan07-r557-v4-root-')));
assert.ok(v4Manifest.seeds.every(row => row.seed >= 5574001 && row.seed <= 5574056));

const v3Ids = new Set(v3Manifest.seeds.map(row => row.seedId));
const v3Seeds = new Set(v3Manifest.seeds.map(row => row.seed));
assert.ok(v4Manifest.seeds.every(row => !v3Ids.has(row.seedId)));
assert.ok(v4Manifest.seeds.every(row => !v3Seeds.has(row.seed)),
  'v4 one-shot roots must not reuse v3 seed identities');

const trainingSeeds = v4Manifest.seeds.filter(row => row.splitPartition === 'training');
const generatedTrainingRoots = trainingSeeds.map(row =>
  RootSource.generateSourceRoot(row.seedId, { rootGeneratorVersion: 'r557.4' }));
assert.equal(generatedTrainingRoots.length, 20);
assert.equal(new Set(generatedTrainingRoots.map(root => root.clusterId)).size, 20);
assert.ok(generatedTrainingRoots.every(root =>
  root.seedEntry.splitPartition === 'training'
  && root.sourceRootReceipt.identity.rootGeneratorVersion === 'r557.4'));
assert.ok(generatedTrainingRoots.every(root =>
  root.initialState.every(unit => unit.tokens === 40 && unit.tokensMax === 40)),
'v4 preserves the exact 40/40 v3 match-start token baseline');
assert.ok(generatedTrainingRoots.every(root =>
  root.sourceRootReceipt.schema === RootSource.getReceiptSchemas('r557.4').sourceReceipt),
'v4 source roots use their own receipt schema');

const generatedV3Training = v3Manifest.seeds.filter(row => row.splitPartition === 'training')
  .map(row => RootSource.generateSourceRoot(row.seedId, { rootGeneratorVersion: 'r557.3' }));
assert.equal(generatedV3Training.length, 12);
assert.ok(generatedV3Training.every(root => root.seedEntry.splitPartition === 'training'));
assert.ok(generatedTrainingRoots.every(root =>
  !generatedV3Training.some(previous => previous.clusterId === root.clusterId)),
  'v4 generated source-root clusters must not collide with v3');

assert.throws(() => RootSource.validatePinnedSeedManifest({
  ...v4Manifest,
  seeds: v4Manifest.seeds.slice(1)
}, 'r557.4'), /R557.*seed-count|R557.*cardinality|seed-count/i,
'v4 split manifest cannot be shortened or replaced');
assert.throws(() => RootSource.validatePinnedSeedManifest(v4Manifest, 'r557.3'),
  /schema|manifest/i,
'v4 manifest cannot be supplied under the v3 generator identity');

process.stdout.write(JSON.stringify({
  protocol: 'r557.4',
  splitAllocation: observedCounts,
  totalDistinctSeedIds: new Set(v4Manifest.seeds.map(row => row.seedId)).size,
  trainingRootsGenerated: generatedTrainingRoots.length,
  trainingClustersDistinct: new Set(generatedTrainingRoots.map(root => root.clusterId)).size,
  v3TrainingManifestPreserved: true,
  finalTest: 'inventory_only_not_generated',
  execution: 'not_run'
}, null, 2) + '\n');
