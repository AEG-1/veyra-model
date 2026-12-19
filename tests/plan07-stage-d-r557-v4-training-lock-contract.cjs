'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
require('../training/pipeline/engine_selfplay_learning.js');
require('../training/wpr/engine_selfplay_wpr_population.js');
const rootSource = require('../training/pipeline/engine_simulator_root_source.js');
const runner = require('../scripts/run_stage_d_training.js');
const { TEST_GROUPS } = require('../scripts/test-groups.js');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const lock = runner.createTrainingRunLock(api);
assert.ok(TEST_GROUPS['historical-data'].includes('tests/r509-token-cost-evidence-tranche-contract.cjs'),
  'the R509 evidence contract must be registered in the historical-data group');
const testGroupsSha256 = crypto.createHash('sha256')
  .update(fs.readFileSync(path.join(ROOT, 'scripts/test-groups.js')))
  .digest('hex');
assert.equal(lock.sourceSha256['scripts/test-groups.js'], testGroupsSha256,
  'the R557.4 training lock must bind the exact test-group registry that runs the R509 evidence contract');
assert.match(lock.sourceSha256['tests/timed-modifier-safe-integer-consumption.cjs'], /^[a-f0-9]{64}$/,
  'the R557.4 lock contract must explicitly bind the timed-modifier read-set and rollback regressions');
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
  'scripts/run_stage_d_training.js',
  'scripts/run_stage_d_training_r557_v4.js',
  'scripts/test-groups.js',
  'scripts/run_stage_d_model_selection.js',
  'scripts/run_stage_d_model_selection_r557_v4.js',
  'tests/plan07-stage-d-r557-v4-training-lock-contract.cjs',
  'tests/plan07-stage-d-training-runner-contract.cjs',
  'tests/plan07-stage-d-r557-v4-selection-contract.cjs',
  'src/strategy/strategic_observation.js',
  'src/strategy/strategic_value_observation.js',
  'training/wpr/policy_win_features_r557_v2.js',
  'tests/public-state-win-features-r557-v2-contract.cjs',
  'tests/strategic-observation-source-snapshot-contract.cjs',
  'src/core/native_token_transition_contract.js',
  'src/core/native_transition.js',
  'src/core/advanced_resource.js',
  'src/core/engine.js',
  'tests/current-viewer-token-cost-evidence.cjs',
  'tests/advanced-resource-alias-consistency.cjs',
  'tests/cost-resource-formula-support.cjs',
  'tests/native-action-target-identity-contract-r817.cjs',
  'tests/native-token-ledger-settlement-transaction-contract.cjs',
  'tests/engine-rider-outcome-own-data-contract.cjs',
  'tests/frostfire-state-boundary-r548.cjs',
  'tests/timed-modifier-safe-integer-consumption.cjs',
  'tests/opponent-policy-engine-multiturn-r824.cjs',
  'data/unit_frostfire_profiles.json',
  'src/actions/current_viewer_skill_descriptor_metadata.js',
  'src/core/frostfire_profiles.js',
  'src/strategy/live_hypothesis_decision.js',
  'src/strategy/live_mechanics_hypothesis_provider.js',
  'src/strategy/strategic_counterfactual_runner.js',
  'src/strategy/strategic_policy.js',
  'src/strategy/opponent_runtime_state_belief.js',
  'src/strategy/opponent_policy_ensemble.js',
  'src/strategy/strategic_mechanics_r824_continuation_consumer.js',
  'training/opponents/game_ai_behavior_policy_r376.js',
  'runtime/adapters/game_client_state_adapter.js',
  'tests/frostfire-profile-current-loadout-gate-r549.cjs',
  'tests/game-client-state-roster-own-data-contract.cjs',
  'tests/live-hypothesis-decision-contract.cjs',
  'tests/live-mechanics-hypothesis-provider-contract.cjs',
  'tests/opponent-runtime-state-belief-contract.cjs',
  'tests/opponent-policy-engine-shield-synergy-r824.cjs',
  'tests/strategic-mechanics-r824-continuation-consumer.cjs',
  'tests/opponent-policy-engine-poison-synergy-r824.cjs',
  'tests/opponent-policy-engine-revive-response-r824.cjs',
]) {
  assert.match(lock.sourceSha256[file], /^[a-f0-9]{64}$/);
}
assert.equal(lock.providers.rolloutFeatures.id, 'veyra-public-state-win-features-v2');
assert.equal(lock.providers.rolloutFeatures.version, '2.0.0');
const v2ProviderSource = fs.readFileSync(
  path.join(ROOT, 'training/wpr/policy_win_features_r557_v2.js')
);
const v2ProviderSha256 = crypto.createHash('sha256').update(v2ProviderSource).digest('hex');
assert.equal(lock.providers.rolloutFeatures.sourceSha256, v2ProviderSha256,
  'the v4 model lock must bind the exact v2 WPR provider bytes');
assert.equal(lock.sourceSha256['training/wpr/policy_win_features_r557_v2.js'], v2ProviderSha256);
assert.match(lock.sourceSha256['src/strategy/strategic_observation.js'], /^[a-f0-9]{64}$/);
assert.match(lock.sourceSha256['src/strategy/strategic_value_observation.js'], /^[a-f0-9]{64}$/);
const second = runner.createTrainingRunLock(api);
assert.equal(second.lockSha256, lock.lockSha256,
  'v4 preregistration is deterministic for an unchanged source tree');
assert.equal(lock.r557.trainingRootCount, 20,
  'manifest inventory is not evidence of valid rows; calibration preflight still requires >=12 actual distinct valid clusters');

// Exercise the separate v4 CLI entry point. Lock writing/checking remain
// preregistration-only; no-argument execution must not start training.
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-r557-v4-lock-'));
try {
  const lockPath = path.join(tempDir, 'training-lock.json');
  const runnerPath = path.join(ROOT, 'scripts/run_stage_d_training_r557_v4.js');
  const write = spawnSync(process.execPath, [runnerPath, '--write-lock', lockPath], {
    cwd: ROOT, encoding: 'utf8', timeout: 60000
  });
  assert.equal(write.error, undefined, 'v4 lock writer must spawn');
  assert.equal(write.status, 0, 'v4 lock writer must succeed: ' + (write.stderr || write.stdout));
  const written = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  assert.equal(written.schema, 'veyra.plan07.stage_d.training_run_lock.r557_v4.v1');
  assert.equal(written.lockSha256, lock.lockSha256);

  const verify = spawnSync(process.execPath, [runnerPath, '--check-lock', '--lock-path', lockPath], {
    cwd: ROOT, encoding: 'utf8', timeout: 60000
  });
  assert.equal(verify.error, undefined, 'v4 lock verifier must spawn');
  assert.equal(verify.status, 0, 'v4 lock verifier must succeed: ' + (verify.stderr || verify.stdout));
  const verified = JSON.parse(verify.stdout);
  assert.equal(verified.schema, written.schema);
  assert.equal(verified.lockSha256, written.lockSha256);

  const implicit = spawnSync(process.execPath, [runnerPath], {
    cwd: ROOT, encoding: 'utf8', timeout: 15000
  });
  assert.equal(implicit.error, undefined, 'v4 default invocation must spawn');
  assert.equal(implicit.status, 2);
  assert.match(implicit.stderr, /training execution is not implicit/i);
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

process.stdout.write('R557 v4 training preregistration lock contract passed\n');
