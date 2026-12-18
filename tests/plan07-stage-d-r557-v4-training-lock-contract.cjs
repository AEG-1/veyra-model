'use strict';

async function main() {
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
const rootSourceModulePath = require.resolve('../training/pipeline/engine_simulator_root_source.js');
const rootSourceImplementation = require(rootSourceModulePath);
let isolateTrainingSeedInventory = false;
let trainingSeedInventoryRequests = 0;
let sourceRootGenerationRequests = 0;
let populationRootGenerationRequests = 0;
const rootSourceBacking = Object.freeze({
  ...rootSourceImplementation,
  getSeedManifest(...args) {
    if (isolateTrainingSeedInventory) {
      throw new Error('R557.4 training must not request the full 56-row seed manifest');
    }
    return rootSourceImplementation.getSeedManifest(...args);
  },
  getTrainingSeedInventory(...args) {
    if (!isolateTrainingSeedInventory) {
      return rootSourceImplementation.getTrainingSeedInventory(...args);
    }
    trainingSeedInventoryRequests += 1;
    const inventory = rootSourceImplementation.getTrainingSeedInventory(...args);
    assert.equal(inventory.splitPartitionScope, 'training');
    assert.equal(inventory.seeds.length, 20);
    assert.ok(inventory.seeds.every(row => row.splitPartition === 'training'));
    return inventory;
  },
  generateSourceRoot(...args) {
    sourceRootGenerationRequests += 1;
    throw new Error('PR contract must not generate source roots');
  },
  generatePopulationRoot(...args) {
    populationRootGenerationRequests += 1;
    throw new Error('PR contract must not generate population roots');
  }
});
const forbiddenRootSourceCapabilityReads = [];
const rootSource = new Proxy(rootSourceBacking, {
  get(target, property, receiver) {
    if (isolateTrainingSeedInventory
        && (property === 'getSeedManifest' || property === 'getModelSelectionSeedInventory')) {
      forbiddenRootSourceCapabilityReads.push(String(property));
    }
    return Reflect.get(target, property, receiver);
  }
});
// Install the instrumented module before the runner first constructs its
// cached training-module stack. The source module is frozen, so use a distinct
// wrapper rather than mutating its exported API.
require.cache[rootSourceModulePath].exports = rootSource;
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
assert.equal(lock.schema, 'veyra.plan07.stage_d.training_run_lock.r557_v4.v1');
assert.equal(lock.r557.rootGeneratorVersion, 'r557.4');
assert.equal(lock.r557.trainingRootCount, 20);
const legalProviderFactory = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501;
assert.equal(legalProviderFactory.providerId, lock.providers.legalAction.id,
  'lock creation reads the static legal provider identity without constructing the provider');
assert.equal(legalProviderFactory.providerConfigSha256, lock.providers.legalAction.configSha256);
for (const field of ['providerId', 'providerConfigSha256']) {
  const descriptor = Object.getOwnPropertyDescriptor(legalProviderFactory, field);
  assert.equal(descriptor?.writable, false);
  assert.equal(descriptor?.configurable, false);
}
const v2ProviderSourceSha256 = crypto.createHash('sha256')
  .update(fs.readFileSync(path.join(ROOT, 'training/wpr/policy_win_features_r557_v2.js')))
  .digest('hex');
assert.equal(lock.providers.rolloutFeatures.id, 'veyra-public-state-win-features-v2');
assert.equal(lock.providers.rolloutFeatures.version, '2.0.0');
assert.equal(lock.providers.rolloutFeatures.sourceSha256, v2ProviderSourceSha256);
assert.equal(lock.sourceSha256['training/wpr/policy_win_features_r557_v2.js'], v2ProviderSourceSha256,
  'R557.4 model identity binds the actual v2 public-state feature source');
assert.equal(lock.budgets.selfPlay.maxPairs, 20,
  'R557.4 self-play must schedule one pair for every exact training root');
assert.equal(lock.budgets.selfPlay.maxPlies, 160);
assert.equal(lock.budgets.selfPlay.seatSwapped, true);
assert.equal(lock.r557.trainingSeedIds.length, 20);
assert.equal(lock.r557.seedManifestSha256, rootSource.getSeedManifestSha256('r557.4'));
assert.equal(lock.frozenScope, 'training_only_development');
assert.equal(lock.protocolIdentity.stageDProtocolSha256,
  lock.sourceSha256['docs/PLAN07_STAGE_D_R557_V4_PREREGISTRATION.md'],
  'R557.4 lock identity must bind the versioned v4 protocol rather than the historical v3 document');
assert.equal(Object.prototype.hasOwnProperty.call(lock.sourceSha256,
  'docs/PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md'), false,
'R557.4 source lock must not inherit the retired v3 protocol document');
assert.equal(Object.prototype.hasOwnProperty.call(lock.sourceSha256,
  'data/plan07_simulator_root_seed_manifest_r557_v3.json'), false,
'R557.4 source lock must not inherit the retired v3 seed manifest');
assert.equal(lock.dataAccess.training, true);
assert.equal(lock.dataAccess.modelSelection, false);
assert.equal(lock.dataAccess.calibration, false);
assert.equal(lock.dataAccess.finalTest, false);
assert.equal(lock.dataAccess.qualification, false);
assert.equal(lock.dataAccess.productionSubmission, false);
for (const file of [
  'config/engine-module-inventory.json',
  'docs/PLAN07_STAGE_D_R557_V4_PREREGISTRATION.md',
  'data/plan07_simulator_root_seed_manifest_r557_v4.json',
  'scripts/run_stage_d_training.js',
  'scripts/run_stage_d_training_r557_v4.js',
  'scripts/test-groups.js',
  'scripts/run_stage_d_model_selection.js',
  'scripts/run_stage_d_model_selection_r557_v4.js',
  'tests/plan07-stage-d-r557-v4-training-lock-contract.cjs',
  'tests/plan07-stage-d-r557-v4-selection-contract.cjs',
  'tests/supported-subset-1v1-wpr-integration.cjs',
  'tests/witch-hunt-mark-own-data-contract.cjs',
  'tests/party-armor-penetration-atomic-commit-contract.cjs',
  'tests/poison-counter-own-data-contract.cjs',
  'tests/bleed-counter-own-data-contract.cjs',
  'tests/native-token-ledger-settlement-transaction-contract.cjs',
  'tests/current-viewer-token-cost-evidence.cjs',
  'tests/native-action-target-identity-contract-r817.cjs',
  'tests/engine-skill-riders-own-data-contract.cjs',
  'tests/live-hypothesis-decision-contract.cjs',
  'tests/live-mechanics-hypothesis-provider-contract.cjs',
  'tests/opponent-policy-engine-poison-bloom-r824.cjs',
  'tests/opponent-policy-ensemble-r824.cjs',
  'tests/opponent-policy-r377-component-identity-contract.cjs',
  'scripts/run_stage_d_calibration_r557_v4.js',
  'tests/plan07-stage-d-calibration-runner-r557-v4.cjs',
  'src/core/native_turn_preparation.js',
  'src/core/shield_ledger.js',
  'src/core/advanced_resource.js',
  'tests/native-turn-counter-own-data-contract.cjs',
  'tests/advanced-resource-alias-consistency.cjs',
  'tests/chaos-eruption-recipient-contract.cjs',
  'tests/native-turn-support-shield-transaction-contract.cjs',
  'tests/shield-damage-formula-support.cjs',
  'tests/independent-sibling-audit-meteor-sigil-r182-r535.cjs',
  'scripts/audit_model_selection_readiness.js',
  'tests/plan07-model-selection-readiness-r494.cjs',
  'src/actions/aegis_recipient_sets_shared.js',
  'src/actions/current_viewer_skill_descriptor_metadata.js',
  'src/core/native_transition.js',
  'tests/aegis-intervention-lifecycle-hypothesis-sensitivity.cjs',
  'tests/game-client-state-roster-own-data-contract.cjs',
  'tests/witch-hunt-live-source-noninference-contract.cjs',
  'tests/witch-hunt-native-owner-flag-descriptor-contract.cjs',
  'tests/feature-boundary-canaries-r513.cjs',
  'tests/cost-resource-formula-support.cjs',
  'tests/healing-revive-formula-support.cjs',
  'tests/strategic-observable-hypothesis-scenario-r267.cjs',
  'tests/timed-modifier-safe-integer-consumption.cjs',
  'tests/independent-sibling-audit-black-sky-volley-r182-r536.cjs',
  'tests/aegis-recipient-sets-iterator-independent-contract.cjs',
  'src/core/sha256.js',
  'tests/sha256-stable-iterator-contract.cjs',
  'tests/offline-scheduler-bound-root-r511.cjs'
]) {
  assert.match(lock.sourceSha256[file], /^[a-f0-9]{64}$/);
}
const second = runner.createTrainingRunLock(api);
assert.equal(second.lockSha256, lock.lockSha256,
  'v4 preregistration is deterministic for an unchanged source tree');
assert.equal(lock.r557.trainingRootCount, 20,
  'manifest inventory is not evidence of valid rows; calibration preflight still requires >=12 actual distinct valid clusters');

// The training data boundary is an inventory boundary, not a post-fetch
// filter. A v4 lock may read only the dedicated 20-row training inventory,
// and CI validation of every event type must stop before source or population
// root generation. Root bundles are constructed only inside the protected
// production execution path after explicit command/lock validation.
{
  const requestsBefore = trainingSeedInventoryRequests;
  isolateTrainingSeedInventory = true;
  try {
    const isolatedLock = runner.createTrainingRunLock(api);
    assert.equal(isolatedLock.r557.trainingSeedIds.length, 20);
    assert.equal(trainingSeedInventoryRequests, requestsBefore + 1,
      'v4 lock creation requests exactly the dedicated training-only inventory');

    const previousGithubActions = process.env.GITHUB_ACTIONS;
    const previousGithubEventName = process.env.GITHUB_EVENT_NAME;
    try {
      for (const eventName of ['pull_request', 'push']) {
        process.env.GITHUB_ACTIONS = 'true';
        process.env.GITHUB_EVENT_NAME = eventName;
        assert.throws(() => runner.prepareTrainingRunInputsForIntegrationTest(api),
          error => error?.code === 'STAGE_D_TEST_ONLY_ROOT_PREPARATION_NOT_AUTHORIZED',
          eventName + ' validation must not expose a test-only training-root preparation path');
      }
    } finally {
      if (previousGithubActions === undefined) delete process.env.GITHUB_ACTIONS;
      else process.env.GITHUB_ACTIONS = previousGithubActions;
      if (previousGithubEventName === undefined) delete process.env.GITHUB_EVENT_NAME;
      else process.env.GITHUB_EVENT_NAME = previousGithubEventName;
    }
  } finally {
    isolateTrainingSeedInventory = false;
  }
  assert.equal(trainingSeedInventoryRequests, requestsBefore + 1,
    'the guarded test helper must reject before another seed inventory request');
  assert.equal(sourceRootGenerationRequests, 0,
    'PR/push validation must not generate any R557.4 source roots');
  assert.equal(populationRootGenerationRequests, 0,
    'PR/push validation must not generate any R557.4 population-root scenarios');
  assert.deepEqual(forbiddenRootSourceCapabilityReads, [],
    'R557.4 training must not even read the full-manifest or post-gate selection inventory APIs');
}

// Exercise the separate v4 CLI entry point. Lock writing/checking remain
// preregistration-only; no-argument execution must not start training.
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-r557-v4-lock-'));
try {
  const lockPath = path.join(tempDir, 'training-lock.json');
  const trainingOutput = path.join(tempDir, 'training-run.json');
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

  // The exported preparation API can build the 20 R557.4 training roots. It
  // must not provide a second route around the explicit training command.
  // Instrument the inventory boundary so the test proves rejection happens
  // before even requesting a training seed row, not merely before file output.
  const directPrepareRequests = trainingSeedInventoryRequests;
  isolateTrainingSeedInventory = true;
  try {
    await assert.rejects(
      runner.prepareTrainingRunInputs(api, lockPath, trainingOutput),
      error => error?.code === 'STAGE_D_EXECUTION_EXPLICIT_REQUIRED',
      'the exported v4 preparation API must not materialize training roots outside the explicit execution path'
    );
  } finally {
    isolateTrainingSeedInventory = false;
  }
  assert.equal(trainingSeedInventoryRequests, directPrepareRequests,
    'rejected direct v4 preparation must not request the training inventory or build roots');
  assert.deepEqual(forbiddenRootSourceCapabilityReads, [],
    'direct v4 preparation must not read full-manifest or selection inventory capabilities');

  const implicit = spawnSync(process.execPath, [runnerPath], {
    cwd: ROOT, encoding: 'utf8', timeout: 15000
  });
  assert.equal(implicit.error, undefined, 'v4 default invocation must spawn');
  assert.equal(implicit.status, 2);
  assert.match(implicit.stderr, /training execution is not implicit/i);

  assert.throws(() => runner.parseArgs([
    '--write-lock', path.join(tempDir, 'first-lock.json'),
    '--write-lock', path.join(tempDir, 'second-lock.json')
  ]), error => error?.code === 'STAGE_D_ARGUMENT_INVALID',
  'the shared runner must reject duplicate preregistration output paths');

  // The shared CLI is also an executable surface. A valid lock and output
  // path must not bypass the v4 wrapper's explicit execution capability.
  const sharedRunnerPath = path.join(ROOT, 'scripts/run_stage_d_training.js');
  const directImplicit = spawnSync(process.execPath,
    [sharedRunnerPath, '--lock-path', lockPath, '--output', trainingOutput], {
      cwd: ROOT, encoding: 'utf8', timeout: 15000,
      env: { ...process.env, VEYRA_STAGE_D_R557_PROTOCOL_VERSION: 'r557.4' }
    });
  assert.equal(directImplicit.error, undefined, 'shared v4 runner without explicit execution must spawn');
  assert.equal(directImplicit.status, 1,
    'shared v4 runner must reject implicit execution even with a valid lock and output path');
  assert.match(directImplicit.stderr, /STAGE_D_EXECUTION_EXPLICIT_REQUIRED/);
  assert.equal(fs.existsSync(trainingOutput), false,
    'shared v4 runner must not create roots or a receipt without explicit execution');

  // Importing the shared module exposes a JavaScript function as well as its
  // CLI. That API must not bypass the same explicit execution capability, even
  // when the caller supplies a valid lock and a writable receipt path.
  const directApiProgram = [
    "process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';",
    `const runner = require(${JSON.stringify(sharedRunnerPath)});`,
    `runner.runTrainingRun({}, { lockPath: ${JSON.stringify(lockPath)}, output: ${JSON.stringify(trainingOutput)} }).then(() => {`,
    "  process.stderr.write('direct runTrainingRun unexpectedly entered training\\n');",
    "  process.exitCode = 1;",
    "}).catch(error => {",
    "  process.stdout.write(String(error && error.code || 'UNKNOWN') + '\\n');",
    "  if (!error || error.code !== 'STAGE_D_EXECUTION_EXPLICIT_REQUIRED') process.exitCode = 1;",
    "});"
  ].join('\n');
  const directApi = spawnSync(process.execPath, ['-e', directApiProgram], {
    cwd: ROOT, encoding: 'utf8', timeout: 15000
  });
  assert.equal(directApi.error, undefined, 'direct shared API invocation must spawn');
  assert.equal(directApi.status, 0,
    'runTrainingRun must require the private explicit-execution capability: '
      + (directApi.stderr || directApi.stdout));
  assert.match(directApi.stdout, /STAGE_D_EXECUTION_EXPLICIT_REQUIRED/);
  assert.equal(fs.existsSync(trainingOutput), false,
    'a direct module API call must not materialize training roots or overwrite a receipt');


  // The exported shared parser is another direct execution surface. Reject
  // duplicate paths before main() can load a lock or start any root generation.
  assert.throws(() => runner.parseArgs([
    '--execute-training',
    '--lock-path', path.join(tempDir, 'first-lock.json'),
    '--lock-path', path.join(tempDir, 'second-lock.json'),
    '--output', trainingOutput
  ]), error => error?.code === 'STAGE_D_ARGUMENT_INVALID',
  'the shared v4 runner must reject duplicate lock paths');
  assert.throws(() => runner.parseArgs([
    '--execute-training',
    '--lock-path', lockPath,
    '--output', path.join(tempDir, 'first-output.json'),
    '--output', path.join(tempDir, 'second-output.json')
  ]), error => error?.code === 'STAGE_D_ARGUMENT_INVALID',
  'the shared v4 runner must reject duplicate output paths');

  const noLock = spawnSync(process.execPath,
    [runnerPath, '--execute-training', '--output', trainingOutput], {
      cwd: ROOT, encoding: 'utf8', timeout: 15000
    });
  assert.equal(noLock.error, undefined, 'v4 explicit training without a lock must spawn');
  assert.equal(noLock.status, 2, 'explicit execution requires a lock path before calling the runner');
  assert.match(noLock.stderr, /requires exactly one.*--lock-path.*--output/i);

  const noOutput = spawnSync(process.execPath,
    [runnerPath, '--execute-training', '--lock-path', lockPath], {
      cwd: ROOT, encoding: 'utf8', timeout: 15000
    });
  assert.equal(noOutput.error, undefined, 'v4 explicit training without an output must spawn');
  assert.equal(noOutput.status, 2, 'explicit execution requires an immutable receipt output path');

  const missingLock = path.join(tempDir, 'missing-training-lock.json');
  const preflightOnly = spawnSync(process.execPath,
    [runnerPath, '--execute-training', '--lock-path', missingLock, '--output', trainingOutput], {
      cwd: ROOT, encoding: 'utf8', timeout: 15000
    });
  assert.equal(preflightOnly.error, undefined, 'v4 explicit execution with a missing lock must spawn');
  assert.equal(preflightOnly.status, 1, 'the runner must fail closed on a missing source-bound lock');
  assert.match(preflightOnly.stderr, /STAGE_D_LOCK_MISSING/,
    'a missing lock must fail before any training root is generated');
  assert.equal(fs.existsSync(trainingOutput), false,
    'failed lock preflight must not emit a training receipt or materialize roots');

  // R557.3 has a consumed one-shot namespace. Preserve programmatic historical
  // lock fixtures, but retire the shared CLI's ability to mint a new v3 lock or
  // execute training from either its default protocol or an explicit v3 mode.
  const legacyLockPath = path.join(tempDir, 'legacy-r557-v3-lock.json');
  const legacyOutput = path.join(tempDir, 'legacy-r557-v3-training-run.json');
  const legacyRecreatedLockPath = path.join(tempDir, 'recreated-r557-v3-lock.json');
  const protocolEnv = process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION;
  const sharedRunnerModulePath = require.resolve('../scripts/run_stage_d_training.js');
  try {
    process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.3';
    delete require.cache[sharedRunnerModulePath];
    const legacyRunner = require('../scripts/run_stage_d_training.js');
    const legacyLock = legacyRunner.createTrainingRunLock(api);
    assert.equal(legacyLock.schema, 'veyra.plan07.stage_d.training_run_lock.r557_v3.v2');
    fs.writeFileSync(legacyLockPath, JSON.stringify(legacyLock, null, 2) + '\n');
  } finally {
    if (protocolEnv === undefined) delete process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION;
    else process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = protocolEnv;
    delete require.cache[sharedRunnerModulePath];
  }

  const legacyProtocols = [
    { label: 'default v3 protocol', env: (() => {
      const env = { ...process.env };
      delete env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION;
      return env;
    })() },
    { label: 'explicit v3 protocol', env: {
      ...process.env,
      VEYRA_STAGE_D_R557_PROTOCOL_VERSION: 'r557.3'
    } }
  ];
  for (const protocol of legacyProtocols) {
    const retiredExecution = spawnSync(process.execPath,
      [sharedRunnerPath, '--lock-path', legacyLockPath, '--output', legacyOutput], {
        cwd: ROOT, encoding: 'utf8', timeout: 15000, env: protocol.env
      });
    assert.equal(retiredExecution.error, undefined, protocol.label + ' must spawn');
    assert.equal(retiredExecution.status, 1,
      protocol.label + ' must reject root execution after the v3 namespace was consumed');
    assert.match(retiredExecution.stderr, /STAGE_D_R557_V3_RETIRED/);
    assert.equal(fs.existsSync(legacyOutput), false,
      protocol.label + ' must not create a training receipt or materialize roots');
  }

  const recreateLegacyLock = spawnSync(process.execPath,
    [sharedRunnerPath, '--write-lock', legacyRecreatedLockPath], {
      cwd: ROOT, encoding: 'utf8', timeout: 15000,
      env: legacyProtocols[0].env
    });
  assert.equal(recreateLegacyLock.error, undefined, 'retired v3 lock recreation must spawn');
  assert.equal(recreateLegacyLock.status, 1,
    'the shared CLI must not create a replacement v3 preregistration lock');
  assert.match(recreateLegacyLock.stderr, /STAGE_D_R557_V3_RETIRED/);
  assert.equal(fs.existsSync(legacyRecreatedLockPath), false,
    'retired v3 lock recreation must fail before writing a lock');

  const inspectLegacyLock = spawnSync(process.execPath,
    [sharedRunnerPath, '--check-lock', '--lock-path', legacyLockPath], {
      cwd: ROOT, encoding: 'utf8', timeout: 60000,
      env: legacyProtocols[1].env
    });
  assert.equal(inspectLegacyLock.error, undefined, 'historical v3 lock inspection must spawn');
  assert.equal(inspectLegacyLock.status, 0,
    'read-only inspection of an existing historical v3 lock remains available: '
      + (inspectLegacyLock.stderr || inspectLegacyLock.stdout));
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

process.stdout.write('R557 v4 training preregistration lock contract passed\n');
}

main().catch(error => {
  process.stderr.write(String(error?.stack || error) + '\n');
  process.exitCode = 1;
});
