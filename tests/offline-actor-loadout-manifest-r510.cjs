'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const factory = provider.actorLoadoutManifestFactory;
const validate = provider.actorLoadoutManifestValidator;
assert.equal(typeof factory, 'function');
assert.equal(typeof validate, 'function');

const roster = [
  {
    id: 'ally-1', side: 'ally', class: 'Mage', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 50, tokensMax: 100,
    resource: 0, resourceMax: 100, advancedResourceName: 'Arcane Charge', stunTurns: 0
  },
  {
    id: 'enemy-1', side: 'enemy', class: 'Warrior', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 50, tokensMax: 100,
    resource: 0, resourceMax: 100, advancedResourceName: 'Rage', stunTurns: 0
  }
];

const root = { scenarioId: 'synthetic-scenario-001', initialStateCluster: 'synthetic-cluster-001', seed: 101 };
const manifests = [
  factory({
    actorId: 'ally-1', className: 'Mage', side: 'ally', mode: '1v1', ...root,
    skillNames: ['Slash'],
    assumption: 'Tier 1 synthetic assumption: this Mage has Slash as its known decision-time skill set'
  }),
  factory({
    actorId: 'enemy-1', className: 'Warrior', side: 'enemy', mode: '1v1', ...root,
    skillNames: ['Slash', 'Ironclad Strike'],
    assumption: 'Tier 1 synthetic assumption: this Warrior has the declared two-skill decision-time set'
  })
];

assert.equal(manifests.every(row => row.evidenceTier === 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'), true);
assert.equal(manifests.every(row => row.actorLoadoutAuthenticated === false && row.tier0Eligible === false), true);
assert.equal(manifests.every(row => /^[a-f0-9]{64}$/.test(row.sha256)), true);
assert.equal(validate(manifests[0], { actor: roster[0], mode: '1v1' }), true);
assert.equal(validate(manifests[1], { actor: roster[1], mode: '1v1' }), true);
assert.equal(validate(manifests[0], { actor: roster[1], mode: '1v1' }), false);
assert.equal(validate(manifests[0], { actor: roster[0], mode: '5v5' }), false);

const context = { mode: '1v1', offlineActorLoadoutManifests: manifests };
const allyActions = provider(roster, 'ally-1', context);
const enemyActions = provider(roster, 'enemy-1', context);
assert.ok(Array.isArray(allyActions) && Array.isArray(enemyActions));
const allyMeta = allyActions._nativeDecisionMetadata;
const enemyMeta = enemyActions._nativeDecisionMetadata;
assert.deepEqual(allyMeta.runtimeInventory.skillNames, ['Slash']);
assert.deepEqual(enemyMeta.runtimeInventory.skillNames, ['Slash', 'Ironclad Strike']);
assert.match(allyMeta.runtimeInventory.evidence.source, /TIER1_SYNTHETIC_ASSUMPTION_ONLY/);
assert.match(allyMeta.runtimeInventory.evidence.source, /actorId=ally-1/);
assert.match(allyMeta.runtimeInventory.evidence.source, /initialStateCluster=synthetic-cluster-001/);
assert.match(allyMeta.runtimeInventory.evidence.source, /actorLoadoutAuthenticated=false/);
assert.match(enemyMeta.runtimeInventory.evidence.source, /actorId=enemy-1/);
assert.notEqual(
  allyMeta.decisionBinding.decisionStateSha256,
  enemyMeta.decisionBinding.decisionStateSha256,
  'decision hashes are actor-bound'
);

const changedManifests = [
  factory({
    actorId: 'ally-1', className: 'Mage', side: 'ally', mode: '1v1', ...root,
    skillNames: ['Slash', 'Fireball'],
    assumption: 'Tier 1 synthetic sensitivity variant with an additional canonical Mage skill'
  }),
  manifests[1]
];
const changedActions = provider(roster, 'ally-1', {
  mode: '1v1', offlineActorLoadoutManifests: changedManifests
});
assert.notEqual(
  allyMeta.decisionBinding.decisionStateSha256,
  changedActions._nativeDecisionMetadata.decisionBinding.decisionStateSha256,
  'the complete manifest set is included in the Engine decision-state digest'
);

assert.throws(() => provider(roster, 'ally-1', {
  mode: '1v1', offlineActorLoadoutManifests: [manifests[0]]
}), /exactly one manifest for every roster actor/);
assert.throws(() => provider(roster, 'ally-1', {
  mode: '1v1', offlineActorLoadoutManifests: [manifests[0], { ...manifests[1], actorId: 'missing' }]
}), /missing, duplicate or non-roster actor identity/);
assert.throws(() => provider(roster, 'ally-1', {
  mode: '1v1', offlineActorLoadoutManifests: [manifests[0], factory({
    actorId: 'enemy-1', className: 'Warrior', side: 'enemy', mode: '1v1',
    scenarioId: 'different-scenario', initialStateCluster: 'synthetic-cluster-001', seed: 101,
    skillNames: ['Slash'],
    assumption: 'Tier 1 synthetic assumption with mismatched root identity'
  })]
}), /must share one scenarioId, initialStateCluster and seed/);
assert.throws(() => factory({
  actorId: 'ally-1', className: 'Mage', side: 'ally', mode: '1v1', ...root,
  skillNames: ['Revive'],
  assumption: 'Invalid skill outside class kit'
}), /outside Mage canonical kit/);

const tampered = { ...manifests[0], skillNames: ['Fireball'] };
assert.equal(validate(tampered, { actor: roster[0], mode: '1v1' }), false);

const fallback = provider(roster, 'ally-1', { mode: '1v1' });
assert.equal(fallback._nativeDecisionMetadata.runtimeInventory.skillNames.length, 4);
assert.match(fallback._nativeDecisionMetadata.runtimeInventory.evidence.source, /reference class kit Mage/);
assert.doesNotMatch(fallback._nativeDecisionMetadata.runtimeInventory.evidence.source, /actor-bound synthetic loadout manifest/);

console.log('actor-bound synthetic loadout manifest tests passed; manifests stay Tier 1 and enter the decision digest');
