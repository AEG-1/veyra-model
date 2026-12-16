'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
require('../training/pipeline/engine_selfplay_learning.js');
require('../training/wpr/engine_selfplay_wpr_population.js');
const rootSource = require('../training/pipeline/engine_simulator_root_source.js');
const runner = require('../scripts/run_stage_d_training.js');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const lock = runner.createTrainingRunLock(api);
assert.equal(lock.schema, 'veyra.plan07.stage_d.training_run_lock.r557_v4.v1');
assert.equal(lock.r557.rootGeneratorVersion, 'r557.4');
assert.equal(lock.r557.trainingRootCount, 20);
assert.equal(lock.r557.trainingSeedIds.length, 20);
assert.equal(lock.r557.seedManifestSha256, rootSource.getSeedManifestSha256('r557.4'));
assert.equal(lock.frozenScope, 'training_only_development');
assert.equal(lock.dataAccess.training, true);
assert.equal(lock.dataAccess.modelSelection, false);
assert.equal(lock.dataAccess.calibration, false);
assert.equal(lock.dataAccess.finalTest, false);
assert.equal(lock.dataAccess.qualification, false);
assert.equal(lock.dataAccess.productionSubmission, false);
for (const file of [
  'config/engine-module-inventory.json',
  'data/plan07_simulator_root_seed_manifest_r557_v4.json',
  'scripts/run_stage_d_training_r557_v4.js',
  'tests/plan07-stage-d-r557-v4-training-lock-contract.cjs'
]) {
  assert.match(lock.sourceSha256[file], /^[a-f0-9]{64}$/);
}
const second = runner.createTrainingRunLock(api);
assert.equal(second.lockSha256, lock.lockSha256,
  'v4 preregistration is deterministic for an unchanged source tree');
assert.equal(lock.r557.trainingRootCount, 20,
  'manifest inventory is not evidence of valid rows; calibration preflight still requires >=12 actual distinct valid clusters');

process.stdout.write('R557 v4 training preregistration lock contract passed\n');
