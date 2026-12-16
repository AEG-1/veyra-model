'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
require('../training/pipeline/engine_selfplay_learning.js');
require('../training/wpr/engine_selfplay_wpr_population.js');
const trainingRunner = require('../scripts/run_stage_d_training.js');
const selectionRunner = require('../scripts/run_stage_d_model_selection.js');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const manifest = require('../data/plan07_simulator_root_seed_manifest_r557_v4.json');
const rootSource = require('../training/pipeline/engine_simulator_root_source.js');
const lock = trainingRunner.createTrainingRunLock(api);
const runtime = selectionRunner.loadModules();

const trainingClusters = Array.from({ length: 20 }, (_, i) => 'v4-training-cluster-' + String(i + 1).padStart(2, '0'));
const receiptCore = {
  schema: 'veyra.plan07.stage_d.training_run.r557_v4.v1',
  runScope: 'r557_v4_training_partition_only',
  qualificationEligible: false,
  finalTestAccessed: false,
  calibrationAccessed: false,
  modelSelectionAccessed: false,
  actionSubmissionEnabled: false,
  trainingLockSha256: lock.lockSha256,
  trainingLockIdentitySha256: lock.identitySha256,
  source: {
    rootCount: 20,
    rootGeneratorVersion: 'r557.4',
    seedManifestSha256: lock.r557.seedManifestSha256,
    rootClusterManifest: {
      splitPartitionScope: 'training',
      splitManifest: {
        trainingClusters,
        modelSelectionClusters: [],
        calibrationClusters: [],
        finalTestClusters: []
      }
    }
  },
  candidateCoverage: {
    scope: 'known_subset_diagnostic',
    disposition: 'NOT_ESTABLISHED_KNOWN_SUBSET_DIAGNOSTIC_ONLY',
    receiptSha256: null
  }
};
const training = Object.assign({}, receiptCore, {
  receiptSha256: runtime.Learning.digest(receiptCore)
});
assert.equal(selectionRunner.validatePrerequisites(training, lock, runtime), true);
const selectedSeeds = selectionRunner.validateSelectionSeedInventory(manifest, lock, runtime);
assert.equal(selectedSeeds.length, 12);
assert.ok(selectedSeeds.every(row => row.splitPartition === 'model_selection'));
assert.ok(selectedSeeds.every(row => !lock.r557.trainingSeedIds.includes(row.seedId)));
assert.equal(rootSource.getSeedManifestSha256('r557.4'), lock.r557.seedManifestSha256);
assert.equal(selectionRunner.PLAN_SCHEMA || 'veyra.plan07.stage_d.model_selection_plan.r494_v4.v1',
  'veyra.plan07.stage_d.model_selection_plan.r494_v4.v1');
assert.throws(() => selectionRunner.validateSelectionSeedInventory({
  ...manifest,
  seeds: manifest.seeds.filter(row => row.splitPartition !== 'training')
}, lock, runtime), /seed inventory|partition counts|manifest/i);
assert.equal(selectionRunner.ATTEMPT_SCHEMA,
  'veyra.plan07.stage_d.model_selection_attempt.r494_v4.v1');
assert.equal(selectionRunner.RECEIPT_SCHEMA,
  'veyra.plan07.stage_d.model_selection_receipt.r494_v4.v1');

// The dedicated v4 command rejects implicit partition reads and malformed
// commands before any attempt marker or selection-root generation.
const selectionCli = path.join(ROOT, 'scripts/run_stage_d_model_selection_r557_v4.js');
const implicitSelection = spawnSync(process.execPath, [selectionCli], {
  cwd: ROOT, encoding: 'utf8', timeout: 15000
});
assert.equal(implicitSelection.error, undefined);
assert.equal(implicitSelection.status, 2);
assert.match(implicitSelection.stderr, /requires an explicit/i);

const malformedSelection = spawnSync(process.execPath, [selectionCli, '--not-a-command'], {
  cwd: ROOT, encoding: 'utf8', timeout: 15000
});
assert.equal(malformedSelection.error, undefined);
assert.equal(malformedSelection.status, 1);
assert.match(malformedSelection.stderr, /R494_MODEL_SELECTION_ARGUMENT_INVALID/);

process.stdout.write('R557 v4 model-selection prerequisite contract passed\n');
