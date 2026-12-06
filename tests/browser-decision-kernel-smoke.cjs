'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { TextEncoder } = require('node:util');
const bundle = fs.readFileSync(require('node:path').join(__dirname, '../dist/veyra-player-decision-kernel-r508.js'), 'utf8');
const context = vm.createContext({ TextEncoder });
vm.runInContext(bundle, context, { timeout: 15000 });
const api = context.VEYRA_DECISION_KERNEL_R508;
function assertExactOwnKeys(value, expected, message) {
  assert.deepEqual(Object.getOwnPropertySymbols(value), [], message + ' (no symbol-keyed exports)');
  assert.deepEqual(Object.getOwnPropertyNames(value).sort(), expected.slice().sort(), message);
}
const mechanicsKernel = require('../dist/veyra-engine-kernel-r508.cjs');
assertExactOwnKeys(mechanicsKernel, ['clashScore', 'resolveAttack'],
  'mechanics kernel must expose exactly its documented own properties');
assert.equal(typeof mechanicsKernel.resolveAttack, 'function');
assert.equal(typeof mechanicsKernel.clashScore, 'function');
assert.ok(api);
assertExactOwnKeys(api, [
  'actionEnvelope', 'availability', 'buildInfo', 'engine', 'modelInference',
  'nativeActions', 'policy', 'production', 'sha256', 'targetProvider'
], 'browser decision global must expose exactly its documented own namespaces');
assert.doesNotMatch(bundle, /\b__nativeRequire\s*\(/);
assert.doesNotMatch(bundle, /\brequire\s*\(/);
assert.doesNotMatch(bundle, /node:crypto|training\/pipeline\/engine_selfplay_learning|training\/receipts|qualification\/receipts/);
assert.equal(api.buildInfo.target, 'browser-decision-kernel');
assert.equal(api.buildInfo.includesTrainingPipeline, false);
assert.equal(api.buildInfo.includesTrainingReceipt, false);
assert.equal(api.buildInfo.includesWprReceipt, false);
assert.equal(api.production.submissionEnabled, false);
assert.equal(api.production.activationAuthorized, false);
const publicMembers = {
  buildInfo: [
    'browserPortableSha256', 'engineVersion', 'includesTrainingPipeline',
    'includesTrainingReceipt', 'includesWprReceipt', 'target'
  ],
  engine: ['clashScore', 'resolveAttack'],
  nativeActions: [
    'createNativeCatalogStochasticSearchRuntime',
    'createNativeLegalActionProvider',
    'validateNativeTargetCoverage'
  ],
  availability: [
    'AVAILABILITY_GATES',
    'assessSkillAvailabilityR385',
    'createCurrentViewerAvailabilityEvidenceProviderR385'
  ],
  targetProvider: ['SCHEMA', 'createCurrentViewerR244TargetProviderR423'],
  actionEnvelope: [
    'SCHEMA',
    'createCurrentViewerActionEnvelopeProviderR447',
    'createCurrentViewerActionEnvelopeProviderR453',
    'inspectRuleCoverage',
    'inspectRuleCoverageR453'
  ],
  policy: [
    'assertActorKnownness', 'buildFeatures', 'chooseStrategicMove', 'model', 'modelInfo'
  ],
  modelInference: ['predictActionUtility', 'predictActionValue', 'validateActionValueModel'],
  sha256: ['sha256Hex', 'stable', 'stableValue'],
  production: ['activationAuthorized', 'qualificationStatus', 'submissionEnabled']
};
const callableMembers = {
  engine: ['clashScore', 'resolveAttack'],
  nativeActions: [
    'createNativeCatalogStochasticSearchRuntime',
    'createNativeLegalActionProvider',
    'validateNativeTargetCoverage'
  ],
  availability: ['assessSkillAvailabilityR385', 'createCurrentViewerAvailabilityEvidenceProviderR385'],
  targetProvider: ['createCurrentViewerR244TargetProviderR423'],
  actionEnvelope: [
    'createCurrentViewerActionEnvelopeProviderR447',
    'createCurrentViewerActionEnvelopeProviderR453',
    'inspectRuleCoverage',
    'inspectRuleCoverageR453'
  ],
  policy: ['assertActorKnownness', 'buildFeatures', 'chooseStrategicMove'],
  modelInference: ['predictActionUtility', 'predictActionValue', 'validateActionValueModel'],
  sha256: ['sha256Hex', 'stable', 'stableValue']
};
for (const [namespace, members] of Object.entries(publicMembers)) {
  assert.ok(api[namespace] && typeof api[namespace] === 'object' && !Array.isArray(api[namespace]),
    'documented browser namespace must exist: ' + namespace);
  assertExactOwnKeys(api[namespace], members,
    'documented browser namespace must expose exactly its listed own members: ' + namespace);
}
for (const namespace of [
  'buildInfo', 'availability', 'targetProvider', 'actionEnvelope',
  'policy', 'modelInference', 'sha256', 'production'
]) {
  assert.equal(Object.isFrozen(api[namespace]), true,
    'documented immutable browser namespace must remain frozen: ' + namespace);
}
for (const [namespace, functions] of Object.entries(callableMembers)) {
  for (const name of functions) {
    assert.equal(typeof api[namespace][name], 'function',
      'documented browser export must be callable: ' + namespace + '.' + name);
  }
}
assert.ok(Array.isArray(api.availability.AVAILABILITY_GATES));
assert.deepEqual(Array.from(api.availability.AVAILABILITY_GATES), [
  'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
  'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
]);
assert.equal(api.targetProvider.SCHEMA, 'veyra.current_viewer_r244_target_provider.r423.v1');
assert.equal(api.actionEnvelope.SCHEMA, 'veyra.current_viewer_native_action_envelope_provider.r447.v1');
assert.equal(api.actionEnvelope.createCurrentViewerActionEnvelopeProviderR453,
  api.actionEnvelope.createCurrentViewerActionEnvelopeProviderR447);
assert.equal(api.actionEnvelope.inspectRuleCoverageR453, api.actionEnvelope.inspectRuleCoverage);
assert.equal(api.buildInfo.engineVersion, 'R508');
assert.equal(api.buildInfo.browserPortableSha256, true);
assert.equal(api.production.qualificationStatus, 'NOT_QUALIFIED_PLAN06_LOCKED');
assert.equal(Object.isFrozen(api), true);
assert.equal(api.policy.modelInfo.featureCount, 66);
assert.equal(api.modelInference.validateActionValueModel(api.policy.model), true);
const modelFeatures = Object.fromEntries(api.policy.model.featureNames.map((name, index) => [name, (index - 22) / 19]));
assert.equal(api.modelInference.predictActionValue(api.policy.model, modelFeatures), -0.5043815544167276);
assert.equal(api.policy.modelInfo.status, 'frozen_synthetic_research_policy');
assert.equal(api.sha256.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
assert.equal(api.sha256.sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
assert.equal(api.sha256.sha256Hex('VEYRA 🔒'), '1c818246eae7fcb8ca882bf82b8a96cc9a0483be6ea48c2d87b5c53eae07187a');
for (const [length, expectedDigest] of [
  [55, '9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318'],
  [56, 'b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a'],
  [64, 'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb'],
  [65, '635361c48bb9eab14198e76ea8ab7f1a41685d6ad62aa9146d301d4f17eb0ae0'],
  [1000, '41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3']
]) {
  assert.equal(api.sha256.sha256Hex('a'.repeat(length)), expectedDigest,
    'SHA-256 padding and block handling must match the standard at length ' + length);
}
const canonicalHashInput = {
  z: 0,
  rows: [{ z: 4, a: 3 }, [{ q: 9, b: 8 }, 5]],
  nested: { y: 2, x: 1 }
};
const reorderedHashInput = {
  nested: { x: 1, y: 2 },
  rows: [{ a: 3, z: 4 }, [{ b: 8, q: 9 }, 5]],
  z: 0
};
const expectedCanonicalHashText =
  '{"nested":{"x":1,"y":2},"rows":[{"a":3,"z":4},[{"b":8,"q":9},5]],"z":0}';
const expectedCanonicalHash = '400f0b92e8933d4cd26761ed3b95aff7e20a22d32d8974527b3605c0b4cf3e51';
assert.equal(api.sha256.stable(canonicalHashInput), expectedCanonicalHashText);
assert.equal(JSON.stringify(api.sha256.stableValue(canonicalHashInput)), expectedCanonicalHashText);
assert.equal(api.sha256.stable(reorderedHashInput), expectedCanonicalHashText,
  'recursive key ordering must make equivalent objects independent of insertion order');
assert.equal(api.sha256.sha256Hex(canonicalHashInput), expectedCanonicalHash);
assert.equal(api.sha256.sha256Hex(reorderedHashInput), expectedCanonicalHash);
assert.equal(api.sha256.sha256Hex(expectedCanonicalHashText), expectedCanonicalHash,
  'a pre-serialized string must hash as its exact UTF-8 bytes');
assert.equal(api.sha256.stable('abc'), '"abc"');
assert.notEqual(api.sha256.sha256Hex('abc'), api.sha256.sha256Hex(api.sha256.stable('abc')),
  'raw string hashing must remain distinct from JSON serialization of that string');
assert.deepEqual(Object.keys(canonicalHashInput), ['z', 'rows', 'nested'],
  'stable-value normalization must not mutate the caller object');
assert.deepEqual(Object.keys(canonicalHashInput.nested), ['y', 'x'],
  'recursive normalization must not mutate nested caller objects');
assert.doesNotThrow(() => api.policy.assertActorKnownness({ actorId: 'actor', state: { combatants: [{ id: 'actor', tokens: 0, tokensMax: 100 }] } }));
assert.throws(() => api.policy.assertActorKnownness({ actorId: 'actor', state: { combatants: [{ id: 'actor', tokens: null, tokensMax: 100 }] } }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE');
console.log('browser decision kernel smoke passed; no Node built-ins; production remains locked');
