'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const skillBook = require('../data/skill_book.json');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

const SKILL = 'Warrior Aura';
const RESOURCE = 'Rage';
assert.equal(skillBook.skills[SKILL].kind, 'atk');
assert.ok(skillBook.kits.Warrior.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames, ['Oath', 'Rage']);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});

const rosterIds = [
  ...Array.from({ length: 5 }, (_, i) => 'ally-' + (i + 1)),
  ...Array.from({ length: 5 }, (_, i) => 'enemy-' + (i + 1))
];

const rootClusterSpecs = [
  {
    suffix: 'alpha',
    initialStateCluster: 'r556-independent-start-alpha',
    roots: [
      { actorId: 'ally-1', seed: 55601, variant: 0, sideOrder: ['ally', 'enemy'] },
      { actorId: 'enemy-2', seed: 55602, variant: 1, sideOrder: ['enemy', 'ally'] }
    ]
  },
  {
    suffix: 'bravo',
    initialStateCluster: 'r556-independent-start-bravo',
    roots: [
      { actorId: 'ally-3', seed: 55611, variant: 2, sideOrder: ['enemy', 'ally'] },
      { actorId: 'enemy-4', seed: 55612, variant: 3, sideOrder: ['ally', 'enemy'] }
    ]
  },
  {
    suffix: 'charlie',
    initialStateCluster: 'r556-independent-start-charlie',
    roots: [
      { actorId: 'ally-5', seed: 55621, variant: 4, sideOrder: ['ally', 'enemy'] },
      { actorId: 'enemy-1', seed: 55622, variant: 5, sideOrder: ['enemy', 'ally'] }
    ]
  }
];

function makeRoster(root, variant) {
  return rosterIds.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === root.actorId;
    const withinSideIndex = Number(id.slice(-1)) - 1;
    return {
      id,
      side,
      class: actor ? 'Warrior' : 'Paladin',
      position: (withinSideIndex + variant) % 5 + 1,
      alive: true,
      hp: 100000 - variant * 211 - index * 29,
      maxHP: 100000,
      shield: variant * 7 + index,
      tokens: 100 - (variant % 3) * 3 - index,
      tokensMax: 100,
      advancedResourceName: actor ? RESOURCE : 'Oath',
      resource: actor ? 0 : 25 + (variant % 2) * 25,
      resourceMax: 100,
      stunTurns: 0
    };
  });
}

function makeManifests(roster, identity, root) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    scenarioId: identity.scenarioId,
    initialStateCluster: identity.initialStateCluster,
    seed: root.seed,
    skillNames: unit.id === root.actorId ? [SKILL] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R556 actor-bound inventory; not an authenticated game loadout'
  }));
}

const clusters = rootClusterSpecs.map(group => {
  const identity = {
    scenarioId: 'r556-warrior-aura-' + group.suffix,
    initialStateCluster: group.initialStateCluster
  };
  const rootSpecs = group.roots.map(root => {
    const roster = makeRoster(root, root.variant);
    return {
      seed: root.seed,
      actorId: root.actorId,
      phase: 'action_decision',
      roster,
      sideOrder: root.sideOrder,
      initialCycleEligibleActorIds: roster.map(unit => unit.id),
      offlineActorLoadoutManifests: makeManifests(roster, identity, root)
    };
  });
  return {
    identity,
    rootSpecs,
    receipt: clusterFactory({
      scenarioId: identity.scenarioId,
      initialStateCluster: identity.initialStateCluster,
      mode: '5v5',
      rootSpecs
    })
  };
});

assert.equal(clusters.length, 3);
assert.equal(new Set(clusters.map(group => group.identity.scenarioId)).size, 3);
assert.equal(new Set(clusters.map(group => group.identity.initialStateCluster)).size, 3);

const rootClusterDigests = new Set();
const decisionStateDigests = new Set();
let exactSiblingCount = 0;

for (const group of clusters) {
  const cluster = group.receipt;
  assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
  assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(cluster.summary.rootCount, 2);
  assert.equal(cluster.summary.distinctSeedCount, 2);
  assert.equal(cluster.summary.distinctDecisionStateCount, 2);
  assert.equal(cluster.independence.status, 'distinct_seed_and_decision_state_signatures_verified');
  assert.equal(cluster.independence.statisticalIndependenceClaimed, false);
  assert.equal(cluster.qualificationEligible, false);
  assert.equal(cluster.rootAdmissionEnabled, false);
  assert.equal(cluster.tier0Eligible, false);
  assert.equal(cluster.summary.allLegalSiblingsProven, false);

  for (let index = 0; index < cluster.roots.length; index += 1) {
    const rootReceipt = cluster.roots[index].receipt;
    const spec = group.rootSpecs[index];
    const actor = spec.roster.find(unit => unit.id === spec.actorId);
    const enemyIds = spec.roster
      .filter(unit => unit.side !== actor.side && unit.slotVacant !== true
        && unit.alive === true && unit.hp > 0)
      .map(unit => String(unit.id)).sort();

    assert.equal(rootReceipt.rootIdentity.scenarioId, group.identity.scenarioId);
    assert.equal(rootReceipt.rootIdentity.initialStateCluster, group.identity.initialStateCluster);
    assert.equal(rootReceipt.rootIdentity.seed, spec.seed);
    assert.equal(rootReceipt.rootIdentity.actorId, spec.actorId);
    assert.equal(rootReceipt.rootIdentity.actorSide, actor.side);
    assert.equal(rootReceipt.rootIdentity.mode, '5v5');
    assert.equal(rootReceipt.scheduler.state.currentActorId, spec.actorId);
    assert.equal(rootReceipt.inventory.actorLoadoutAuthenticated, false);
    assert.equal(rootReceipt.inventory.tier0Eligible, false);
    assert.equal(rootReceipt.inventory.evidence.actorId, spec.actorId);
    assert.deepEqual(rootReceipt.inventory.evidence.skillNames, [SKILL]);
    assert.equal(spec.offlineActorLoadoutManifests.length, 10);
    assert.equal(new Set(spec.offlineActorLoadoutManifests.map(row => row.actorId)).size, 10);

    const decisionStateSha = cluster.roots[index].decisionStateSha256;
    assert.match(decisionStateSha, /^[a-f0-9]{64}$/);
    assert.equal(decisionStateDigests.has(decisionStateSha), false);
    decisionStateDigests.add(decisionStateSha);

    const rootClusterIdentity = rootReceipt.rootIdentity.initialStateCluster;
    assert.equal(rootClusterIdentity, group.identity.initialStateCluster);
    rootClusterDigests.add(rootClusterIdentity);

    const actions = rootReceipt.legalActions.filter(action => action.skill.name === SKILL);
    assert.equal(actions.length, 5);
    assert.deepEqual(actions.map(action => String(action.targetId)).sort(), enemyIds);
    for (const action of actions) {
      assert.equal(action.actorId, spec.actorId);
      assert.equal(action.skill.name, SKILL);
      assert.equal(action.resourceTransition.gain, 25);
      assert.equal(action.resourceTransition.consumeAtMax, false);
    }

    const audit = auditFactory({
      receipt: rootReceipt,
      roster: spec.roster,
      mode: '5v5',
      offlineActorLoadoutManifests: spec.offlineActorLoadoutManifests
    });
    assert.equal(audit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
    assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
    assert.deepEqual(audit.independentlyCompleteSkills, [SKILL]);
    assert.equal(audit.summary.independentlyCompleteSkillCount, 1);
    assert.equal(audit.summary.expectedCandidateCount, 5);
    assert.equal(audit.summary.returnedCandidateCount, 5);
    assert.equal(audit.summary.missingCandidateCount, 0);
    assert.equal(audit.summary.extraCandidateCount, 0);
    assert.equal(audit.summary.duplicateCandidateCount, 0);
    assert.equal(audit.summary.unverifiedCandidateCount, 0);
    assert.equal(audit.summary.allLegalSiblingsProven, false);

    const row = audit.perSkill.find(item => item.skillName === SKILL);
    assert.ok(row);
    assert.equal(row.status, 'exact');
    assert.equal(row.targetDomain, 'ordinary_living_enemy_targets');
    assert.equal(row.envelopeReevaluatedIndependently, true);
    assert.deepEqual(row.expected.map(item => item.targetId).sort(), enemyIds);
    assert.deepEqual(row.actual.map(item => item.targetId).sort(), enemyIds);
    exactSiblingCount += row.expected.length;
  }
}

assert.equal(rootClusterDigests.size, 3);
assert.equal(decisionStateDigests.size, 6);
assert.equal(exactSiblingCount, 30);

console.log('R556 passed: 3 separately identified Tier 1 root clusters, 6 distinct decision-state receipts and 30 exact Warrior Aura/Rage 5v5 target siblings; structural identity only, no statistical-independence or Tier 0 claim');
