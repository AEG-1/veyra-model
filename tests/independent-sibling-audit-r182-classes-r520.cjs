'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

const identity = {
  scenarioId: 'r520-additional-r182-pairs',
  initialStateCluster: 'r520-three-new-class-resource-pairs'
};
const rosterActorIds = [
  ...Array.from({ length: 5 }, (_, i) => `ally-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `enemy-${i + 1}`)
];

function makeRoster({ actorId, actorClass, resourceName, resource, variant }) {
  const makeUnit = (side, index) => {
    const id = `${side}-${index + 1}`;
    const isActor = id === actorId;
    const enemy = side === 'enemy';
    return {
      id,
      side,
      class: isActor ? actorClass : 'Paladin',
      position: index + 1 + (variant % 2),
      alive: true,
      hp: 100 - (variant * 2) - (enemy ? index : 0),
      maxHP: 100,
      shield: enemy ? variant + index : index,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: isActor ? resourceName : 'Oath',
      resource: isActor ? resource : 25,
      resourceMax: 100,
      stunTurns: 0
    };
  };
  return [
    ...Array.from({ length: 5 }, (_, i) => makeUnit('ally', i)),
    ...Array.from({ length: 5 }, (_, i) => makeUnit('enemy', i))
  ];
}

function makeManifests(roster, seed, actorId, actorSkills) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === actorId ? actorSkills : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R520 actor-bound skill subset; not an authenticated game loadout'
  }));
}

const configurations = [
  {
    actorId: 'ally-1',
    actorClass: 'Grand Mage',
    resourceName: 'Arcane Charge',
    resource: 25,
    skills: ['Elemental Dominion', 'Meteor Sigil'],
    complete: ['Elemental Dominion', 'Meteor Sigil'],
    quarantined: null,
    exactPairs: [
      ['Elemental Dominion', 'Arcane Charge', 'R182'],
      ['Meteor Sigil', 'Arcane Charge', 'R182']
    ]
  },
  {
    actorId: 'ally-2',
    actorClass: 'Assassin',
    resourceName: 'Speed Energy',
    resource: 50,
    skills: ['Death Mark', 'Venom Rend'],
    complete: ['Death Mark', 'Venom Rend'],
    quarantined: null,
    exactPairs: [
      ['Death Mark', 'Speed Energy', 'R182'],
      ['Venom Rend', 'Speed Energy', 'R182']
    ]
  },
  {
    actorId: 'ally-3',
    actorClass: 'Inquisitor',
    resourceName: 'Zeal',
    resource: 75,
    skills: ['Confession Breaker', 'Brand of Guilt'],
    complete: ['Confession Breaker', 'Brand of Guilt'],
    quarantined: null,
    exactPairs: [
      ['Confession Breaker', 'Zeal', 'R182'],
      ['Brand of Guilt', 'Zeal', 'R182']
    ]
  },
  {
    actorId: 'ally-4',
    actorClass: 'Inquisitor',
    resourceName: 'Grace',
    resource: 50,
    skills: ['Judgment Seal', 'Brand of Guilt'],
    complete: ['Judgment Seal'],
    quarantined: 'Brand of Guilt',
    exactPairs: [
      ['Judgment Seal', 'Grace', 'R182'],
      ['Brand of Guilt', 'Zeal', 'R182']
    ]
  }
];

const rootSpecs = configurations.map((config, index) => {
  const seed = 52001 + index;
  const roster = makeRoster({ ...config, variant: index });
  return {
    seed,
    actorId: config.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: rosterActorIds,
    offlineActorLoadoutManifests: makeManifests(roster, seed, config.actorId, config.skills)
  };
});

const cluster = clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '5v5',
  rootSpecs
});
assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.summary.rootCount, 4);
assert.equal(cluster.summary.distinctSeedCount, 4);
assert.equal(cluster.summary.distinctDecisionStateCount, 4);
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.variationReport.actorIds.varied, true);
assert.equal(cluster.variationReport.actorSides.varied, false);
assert.equal(cluster.variationReport.skillInventories.varied, true);
assert.equal(cluster.variationReport.advancedResources.varied, true);
assert.equal(cluster.variationReport.positions.varied, true);
assert.equal(cluster.variationReport.hitPoints.varied, true);
assert.equal(cluster.variationReport.shields.varied, true);

let exactSiblingCount = 0;
let quarantinedSkillCount = 0;
for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configurations[index];
  const spec = rootSpecs[index];
  const { receipt } = cluster.roots[index];
  const audit = auditFactory({
    receipt,
    roster: spec.roster,
    mode: '5v5',
    offlineActorLoadoutManifests: spec.offlineActorLoadoutManifests
  });

  assert.equal(audit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
  assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.deepEqual(audit.independentlyCompleteSkills, config.complete);
  assert.equal(audit.summary.independentlyCompleteSkillCount, config.complete.length);
  assert.equal(audit.summary.quarantinedSkillCount, config.quarantined ? 1 : 0);
  assert.equal(audit.summary.expectedCandidateCount, config.complete.length * 5);
  assert.equal(audit.summary.returnedCandidateCount, config.complete.length * 5);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);
  assert.equal(audit.summary.allLegalSiblingsProven, false);

  for (const skillName of config.complete) {
    const row = audit.perSkill.find(item => item.skillName === skillName);
    assert.equal(row.status, 'exact');
    assert.equal(row.matched, true);
    assert.equal(row.expected.length, 5);
    assert.equal(row.actual.length, 5);
    assert.equal(row.targetDomain, 'ordinary_living_enemy_targets');
    assert.equal(row.envelopeReevaluatedIndependently, true);
    assert.deepEqual(
      row.expected.map(item => item.targetId).sort(),
      spec.roster.filter(unit => unit.side === 'enemy').map(unit => unit.id).sort()
    );
    exactSiblingCount += row.expected.length;
  }

  if (config.quarantined) {
    const row = audit.perSkill.find(item => item.skillName === config.quarantined);
    assert.equal(row.status, 'quarantined');
    assert.equal(row.matched, null);
    assert.equal(row.reason, 'exact_skill_resource_mode_pair_not_established');
    quarantinedSkillCount += 1;
  }
}
assert.equal(exactSiblingCount, 35);
assert.equal(quarantinedSkillCount, 1);

console.log('R520 R182 5v5 pair audit passed: Grand Mage/Arcane Charge, Assassin/Speed Energy and Inquisitor/Zeal exact; Inquisitor/Grace retains Judgment Seal and quarantines Brand of Guilt; 35 exact siblings, Tier 1 only');
