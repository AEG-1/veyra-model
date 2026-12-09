'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const SelfPlay = require('../training/pipeline/engine_selfplay_runner_research273.js');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const R369 = require('../training/pipeline/engine_learning_pipeline.js');
const PublicFeatures = require('../training/wpr/policy_win_features.js');

const providerId = 'veyra-public-state-win-features';
const registered = SelfPlay.getRegisteredRolloutFeatureProviderBinding(providerId);
assert.ok(registered, 'R273 must expose a trusted binding for its registered provider');
assert.strictEqual(registered.provider, PublicFeatures.buildPublicStateWinFeatures);
assert.strictEqual(registered.identity.id, providerId);
assert.strictEqual(registered.identity.version, PublicFeatures.PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION);
assert.strictEqual(
  registered.identity.configSha256,
  Learning.digest(PublicFeatures.PUBLIC_STATE_WIN_FEATURE_CONFIG)
);
assert.strictEqual(registered.identitySha256, Learning.digest(registered.identity));
assert.match(registered.identity.sourceSha256, /^[a-f0-9]{64}$/);

const implementationBindingDigest = Learning.digest({
  schema: 'test.r369.callback.binding.fixture.v1',
  providerId,
  implementation: Function.prototype.toString.call(PublicFeatures.buildPublicStateWinFeatures)
});
const contract = R369.resolveR369WprRolloutProviderBinding({
  provider: PublicFeatures.buildPublicStateWinFeatures,
  providerId,
  providerVersion: PublicFeatures.PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION,
  providerConfigSha256: registered.identity.configSha256,
  implementationSha256: implementationBindingDigest
});

assert.strictEqual(contract.registeredModuleProvider, true);
assert.strictEqual(contract.provider, PublicFeatures.buildPublicStateWinFeatures);
assert.strictEqual(contract.identity, registered.identity);
assert.deepEqual(contract.identity, registered.identity);
assert.strictEqual(contract.identitySha256, registered.identitySha256);

// Both orchestration stages must hand R273 the exact registered export. A
// stage wrapper would fail R273's strict function-reference allow-list.
const trainingWrapper = (observation, context) =>
  PublicFeatures.buildPublicStateWinFeatures(observation, context);
const evaluationWrapper = (observation, context) =>
  PublicFeatures.buildPublicStateWinFeatures(observation, context);
assert.notStrictEqual(trainingWrapper, registered.provider);
assert.notStrictEqual(evaluationWrapper, registered.provider);
assert.strictEqual(
  R369.selectR369WprRolloutStageProvider(contract, trainingWrapper),
  registered.provider
);
assert.strictEqual(
  R369.selectR369WprRolloutStageProvider(contract, evaluationWrapper),
  registered.provider
);

// R369 must fail closed if an identified registered provider is substituted
// with a closure, or its pinned version/config is altered.
assert.throws(
  () => R369.resolveR369WprRolloutProviderBinding({
    provider: trainingWrapper,
    providerId,
    providerVersion: PublicFeatures.PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION,
    providerConfigSha256: registered.identity.configSha256,
    implementationSha256: implementationBindingDigest
  }),
  /exact registered module export/
);
assert.throws(
  () => R369.resolveR369WprRolloutProviderBinding({
    provider: registered.provider,
    providerId,
    providerVersion: '9.9.9',
    providerConfigSha256: registered.identity.configSha256,
    implementationSha256: implementationBindingDigest
  }),
  /version differs/
);
assert.throws(
  () => R369.resolveR369WprRolloutProviderBinding({
    provider: registered.provider,
    providerId,
    providerVersion: registered.identity.version,
    providerConfigSha256: '0'.repeat(64),
    implementationSha256: implementationBindingDigest
  }),
  /config digest differs/
);

// An unregistered legacy provider retains the existing wrapped-callback
// path and R370 callback implementation digest as its source binding.
const legacyProvider = () => ({ legacy_feature: 1 });
const legacyWrapper = (observation, context) => legacyProvider(observation, context);
const legacyContract = R369.resolveR369WprRolloutProviderBinding({
  provider: legacyProvider,
  providerId: 'legacy-custom-provider',
  providerVersion: 'legacy-v1',
  providerConfigSha256: '1'.repeat(64),
  implementationSha256: '2'.repeat(64)
});
assert.strictEqual(legacyContract.registeredModuleProvider, false);
assert.strictEqual(legacyContract.provider, legacyProvider);
assert.strictEqual(legacyContract.identity.sourceSha256, '2'.repeat(64));
assert.strictEqual(
  R369.selectR369WprRolloutStageProvider(legacyContract, legacyWrapper),
  legacyWrapper
);

process.stdout.write('R369 registered WPR provider orchestration contract passed\n');
