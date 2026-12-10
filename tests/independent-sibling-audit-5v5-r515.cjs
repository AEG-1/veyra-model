'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;
assert.equal(typeof clusterFactory, 'function');
assert.equal(typeof auditFactory, 'function');

const identity = {
  scenarioId: 'r516-expanded-5v5-sibling-audit',
  initialStateCluster: 'r516-expanded-5v5-exact-resource-pairs'
};
const actorIds = [
  ...Array.from({ length: 5 }, (_, i) => `ally-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `enemy-${i + 1}`)
];

function makeRoster({ actorId, actorClass, actorResourceName, actorResource, variant = 0 }) {
  const makeUnit = (side, index) => {
    const id = `${side}-${index + 1}`;
    const isAuditActor = id === actorId;
    const enemy = side === 'enemy';
    return {
      id,
      side,
      class: isAuditActor ? actorClass : 'Paladin',
      position: index + 1 + (variant % 2),
      alive: true,
      hp: 100 - (variant * 3) - (enemy ? index : 0),
      maxHP: 100,
      shield: enemy ? (variant * 2 + index) : (variant + index),
      tokens: 100,
      tokensMax: 100,
      sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
      advancedResourceName: isAuditActor ? actorResourceName : 'Oath',
      resource: isAuditActor ? actorResource : 0,
      resourceMax: 100,
      stunTurns: 0
    };
  };
  return [
    ...Array.from({ length: 5 }, (_, i) => makeUnit('ally', i)),
    ...Array.from({ length: 5 }, (_, i) => makeUnit('enemy', i))
  ];
}

function makeManifests(roster, seed, actorId, actorSkillNames) {
  return roster.map(unit => {
    const skillNames = unit.id === actorId ? actorSkillNames : ['Judgment Bash'];
    return manifestFactory({
      actorId: unit.id,
      className: unit.class,
      side: unit.side,
      mode: '5v5',
      ...identity,
      seed,
      skillNames,
      assumption: 'Tier 1 synthetic R516 actor-bound test loadout; not an authenticated game loadout'
    });
  });
}

const configurations = [
  ...[25, 50, 75, 100].map((resource, index) => ({
    actorId: `ally-${index + 1}`,
    actorClass: 'Paladin',
    actorResourceName: 'Oath',
    actorResource: resource,
    skillNames: ['Judgment Bash', 'Slash'],
    exactPairs: [
      { skill: 'Judgment Bash', resource: 'Oath', source: 'R190' },
      { skill: 'Slash', resource: 'Oath', source: 'R182' }
    ]
  })),
  { actorId: 'ally-1', actorClass: 'Archer', actorResourceName: 'Focus', actorResource: 25,
    skillNames: ['Back Stab', 'Power Slash'],
    exactPairs: [
      { skill: 'Back Stab', resource: 'Focus', source: 'R182' },
      { skill: 'Power Slash', resource: 'Focus', source: 'R182' }
    ] },
  { actorId: 'ally-2', actorClass: 'Archer', actorResourceName: 'Focus', actorResource: 75,
    skillNames: ['Back Stab', 'Power Slash'],
    exactPairs: [
      { skill: 'Back Stab', resource: 'Focus', source: 'R182' },
      { skill: 'Power Slash', resource: 'Focus', source: 'R182' }
    ] },
  { actorId: 'ally-3', actorClass: 'Berserker', actorResourceName: 'Rage', actorResource: 25,
    skillNames: ['Skullsplitter', 'Power Slash'],
    exactPairs: [
      { skill: 'Skullsplitter', resource: 'Rage', source: 'R182' },
      { skill: 'Power Slash', resource: 'Rage', source: 'R182' }
    ] },
  { actorId: 'ally-4', actorClass: 'Mage', actorResourceName: 'Arcane Charge', actorResource: 25,
    skillNames: ['Fireball', 'Power Slash'],
    exactPairs: [
      { skill: 'Fireball', resource: 'Arcane Charge', source: 'R182' },
      { skill: 'Power Slash', resource: 'Arcane Charge', source: 'R182' }
    ] }
];

const rootSpecs = configurations.map((config, index) => {
  const seed = 51601 + index;
  const roster = makeRoster({ ...config, variant: index });
  return {
    seed,
    actorId: config.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: actorIds,
    offlineActorLoadoutManifests: makeManifests(roster, seed, config.actorId, config.skillNames)
  };
});

const cluster = clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '5v5',
  rootSpecs
});
assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.rootCount, 8);
assert.equal(cluster.summary.distinctSeedCount, 8);
assert.equal(cluster.summary.distinctDecisionStateCount, 8);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.variationReport.actorIds.varied, true);
assert.equal(cluster.variationReport.advancedResources.varied, true);
assert.equal(cluster.variationReport.positions.varied, true);
assert.equal(cluster.variationReport.hitPoints.varied, true);
assert.equal(cluster.variationReport.shields.varied, true);
assert.equal(cluster.variationReport.skillInventories.varied, true);
assert.equal(cluster.roots.every(row => row.actionCount === 10), true);

let totalExactSiblings = 0;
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
  assert.equal(audit.summary.inventorySkillCount, 2);
  if (index === 0) console.log('R515_AUDIT_DEBUG', JSON.stringify(audit.perSkill.map(row => ({ skillName: row.skillName, reason: row.reason, status: row.status, expected: row.expected.length, actual: row.actual.length }))));
  assert.equal(audit.summary.independentlyCompleteSkillCount, 2);
  assert.equal(audit.summary.quarantinedSkillCount, 0);
  assert.equal(audit.summary.expectedCandidateCount, 10);
  assert.equal(audit.summary.returnedCandidateCount, 10);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);
  assert.equal(audit.summary.allLegalSiblingsProven, false);
  assert.deepEqual(audit.independentlyCompleteSkills, config.skillNames);
  for (const skillName of config.skillNames) {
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
    totalExactSiblings += row.expected.length;
  }
}
assert.equal(totalExactSiblings, 80);
assert.deepEqual(
  configurations.slice(0, 4).map(row => row.actorResource),
  [25, 50, 75, 100]
);
assert.deepEqual(
  configurations[0].exactPairs.map(row => row.source),
  ['R190', 'R182']
);
assert.deepEqual(
  configurations[4].exactPairs.map(row => [row.skill, row.resource, row.source]),
  [
    ['Back Stab', 'Focus', 'R182'],
    ['Power Slash', 'Focus', 'R182']
  ]
);
assert.deepEqual(
  configurations[6].exactPairs.map(row => [row.skill, row.resource, row.source]),
  [
    ['Skullsplitter', 'Rage', 'R182'],
    ['Power Slash', 'Rage', 'R182']
  ]
);
assert.deepEqual(
  configurations[7].exactPairs.map(row => [row.skill, row.resource, row.source]),
  [
    ['Fireball', 'Arcane Charge', 'R182'],
    ['Power Slash', 'Arcane Charge', 'R182']
  ]
);

const canaryRoot = cluster.roots[0];
const canarySpec = rootSpecs[0];
const omittedReceipt = structuredClone(canaryRoot.receipt);
const omittedSibling = omittedReceipt.legalActions.pop();
assert.ok(omittedSibling, 'the 5v5 omission canary requires an emitted sibling');
const omittedAudit = auditFactory({
  receipt: omittedReceipt,
  roster: canarySpec.roster,
  mode: '5v5',
  offlineActorLoadoutManifests: canarySpec.offlineActorLoadoutManifests
});
assert.equal(omittedAudit.summary.missingCandidateCount, 1);
assert.equal(omittedAudit.summary.extraCandidateCount, 0);
assert.equal(omittedAudit.summary.duplicateCandidateCount, 0);
assert.equal(omittedAudit.summary.unverifiedCandidateCount, 0);
assert.equal(omittedAudit.candidateComparison.status, 'mismatch');
assert.equal(omittedAudit.summary.allLegalSiblingsProven, false);

console.log('R516 5v5 sibling audit passed: eight distinct roots across four classes, 80 exact siblings, and the missing-sibling canary detected the omitted candidate; Tier 1 only');
