'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const clusterFactory = provider.rootClusterReceiptFactory;
const manifestFactory = provider.actorLoadoutManifestFactory;
assert.equal(typeof clusterFactory, 'function');

const identity = { scenarioId: 'cluster-scenario-512', initialStateCluster: 'cluster-512-a' };
function makeRoster({
  allyHp = 100, enemyShield = 0, allyPosition = 1, enemyPosition = 1,
  allyResource = 0, enemyResource = 0, enemyTokens = 50, allyStunTurns = 0
} = {}) {
  return [
    {
      id: 'ally-1', side: 'ally', class: 'Paladin', position: allyPosition,
      alive: true, hp: allyHp, maxHP: 100, shield: 0, tokens: 50, tokensMax: 100,
      resource: allyResource, resourceMax: 100, advancedResourceName: 'Oath', stunTurns: allyStunTurns
    },
    {
      id: 'enemy-1', side: 'enemy', class: 'Paladin', position: enemyPosition,
      alive: true, hp: 100, maxHP: 100, shield: enemyShield, tokens: enemyTokens, tokensMax: 100,
      resource: enemyResource, resourceMax: 100, advancedResourceName: 'Oath', stunTurns: 0
    }
  ];
}
function makeManifests(seed, { allySkills = ['Judgment Bash'], enemySkills = ['Judgment Bash'] } = {}) {
  return [
    manifestFactory({
      actorId: 'ally-1', className: 'Paladin', side: 'ally', mode: '1v1',
      ...identity, seed, skillNames: allySkills,
      assumption: 'Tier 1 synthetic cluster assumption for the Paladin ally loadout'
    }),
    manifestFactory({
      actorId: 'enemy-1', className: 'Paladin', side: 'enemy', mode: '1v1',
      ...identity, seed, skillNames: enemySkills,
      assumption: 'Tier 1 synthetic cluster assumption for the Paladin enemy loadout'
    })
  ];
}

const specs = [
  {
    seed: 1001, actorId: 'ally-1', phase: 'action_decision',
    roster: makeRoster(),
    sideOrder: ['ally', 'enemy'],
    initialCycleEligibleActorIds: ['ally-1', 'enemy-1'],
    offlineActorLoadoutManifests: makeManifests(1001)
  },
  {
    seed: 1002, actorId: 'enemy-1', phase: 'action_decision',
    roster: makeRoster({
      allyHp: 75, enemyShield: 10, allyPosition: 2, enemyPosition: 2,
      allyResource: 25, enemyResource: 0, enemyTokens: 75, allyStunTurns: 1
    }),
    sideOrder: ['enemy', 'ally'],
    initialCycleEligibleActorIds: ['ally-1', 'enemy-1'],
    offlineActorLoadoutManifests: makeManifests(1002, { enemySkills: ['Judgment Bash', 'Slash'] })
  }
];
const cluster = clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '1v1',
  rootSpecs: specs
});

assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.rootCount, 2);
assert.equal(cluster.summary.distinctSeedCount, 2);
assert.equal(cluster.summary.distinctDecisionStateCount, 2);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.deepEqual(cluster.summary.variedAxes.sort(), [
  'actorIds', 'actorSides', 'advancedResources', 'candidateActions', 'hitPoints',
  'initiativeOrders', 'positions', 'shields', 'skillInventories', 'stunTurns',
  'targetSets', 'tokens'
].sort());
assert.equal(cluster.independence.status, 'distinct_seed_and_decision_state_signatures_verified');
assert.equal(cluster.independence.statisticalIndependenceClaimed, false);
assert.match(cluster.clusterReceiptSha256, /^[a-f0-9]{64}$/);
assert.equal(cluster.roots.every(row => row.receipt.evidenceTier === 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'), true);
assert.equal(cluster.roots.every(row => row.allLegalSiblingsProven === false), true);
assert.equal(cluster.roots.every(row => row.actionCount > 0), true);
assert.equal(cluster.roots[0].actionCount, 1);
assert.equal(cluster.roots[1].unresolvedSkillCount, 1);
assert.notEqual(cluster.roots[0].decisionStateSha256, cluster.roots[1].decisionStateSha256);

assert.throws(() => clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '1v1',
  rootSpecs: [specs[0], { ...specs[0], seed: 1003, offlineActorLoadoutManifests: makeManifests(1003) }]
}), /seed-only or duplicate decision states/);

assert.throws(() => clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '1v1',
  rootSpecs: [specs[0]]
}), /at least two explicit decision-root/);

assert.throws(() => clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '1v1',
  rootSpecs: [specs[0], { ...specs[1], seed: 1001, offlineActorLoadoutManifests: makeManifests(1001) }]
}), /seeds must be unique/);

console.log('synthetic root cluster tests passed; distinct states, exact R188 action, and independent sibling quarantine verified; no statistical/Tier 0 claim');
