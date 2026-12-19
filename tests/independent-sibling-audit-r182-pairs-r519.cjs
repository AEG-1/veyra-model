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
  scenarioId: 'r519-r182-pair-audit',
  initialStateCluster: 'r519-exact-5v5-resource-pairs'
};
const rosterActorIds = [
  ...Array.from({ length: 5 }, (_, i) => `ally-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `enemy-${i + 1}`)
];

function makeRoster({ actorId, actorClass, resourceName, resource, secondaryResourceName, variant }) {
  const unit = (side, index) => {
    const id = `${side}-${index + 1}`;
    const selectedActor = id === actorId;
    const enemy = side === 'enemy';
    return {
      id,
      side,
      class: selectedActor ? actorClass : 'Paladin',
      position: index + 1 + (variant % 2),
      alive: true,
      hp: 100 - (variant * 2) - (enemy ? index : 0),
      maxHP: 100,
      shield: enemy ? variant + index : index,
      tokens: 100,
      tokensMax: 100,
      sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
      advancedResourceName: selectedActor ? resourceName : 'Oath',
      ...(selectedActor && secondaryResourceName !== undefined
        ? { advanced_resource_name: secondaryResourceName } : {}),
      resource: selectedActor ? resource : 0,
      resourceMax: 100,
      stunTurns: 0
    };
  };
  return [
    ...Array.from({ length: 5 }, (_, i) => unit('ally', i)),
    ...Array.from({ length: 5 }, (_, i) => unit('enemy', i))
  ];
}

function makeManifests(roster, seed, actorId, actorSkillNames) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === actorId ? actorSkillNames : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R519 actor-bound test subset; not an authenticated game loadout'
  }));
}

const configurations = [
  {
    actorId: 'ally-3',
    actorClass: 'Berserker',
    resourceName: 'Rage',
    resource: 50,
    skillNames: ['Skullsplitter', 'Power Slash'],
    expectedCompleteSkills: ['Skullsplitter', 'Power Slash'],
    expectedQuarantinedSkill: null,
    exactPairs: [
      { skill: 'Skullsplitter', resource: 'Rage', source: 'R182' },
      { skill: 'Power Slash', resource: 'Rage', source: 'R182' }
    ]
  },
  {
    actorId: 'ally-4',
    actorClass: 'Warrior',
    resourceName: 'Rage',
    resource: 75,
    skillNames: ['Ironclad Strike', 'Warrior Aura'],
    expectedCompleteSkills: ['Ironclad Strike', 'Warrior Aura'],
    expectedQuarantinedSkill: null,
    exactPairs: [
      { skill: 'Ironclad Strike', resource: 'Rage', source: 'R182' },
      { skill: 'Warrior Aura', resource: 'Rage', source: 'R182' }
    ]
  },
  {
    actorId: 'ally-3',
    actorClass: 'Berserker',
    resourceName: 'Oath',
    resource: 50,
    skillNames: ['Skullsplitter', 'Power Slash'],
    expectedCompleteSkills: ['Power Slash'],
    expectedQuarantinedSkill: 'Skullsplitter',
    exactPairs: [
      { skill: 'Skullsplitter', resource: 'Rage', source: 'R182' },
      { skill: 'Power Slash', resource: 'Oath', source: 'R182' }
    ]
  },
  {
    actorId: 'ally-5',
    actorClass: 'Berserker',
    resourceName: 'Rage',
    secondaryResourceName: null,
    expectedQuarantineReason: 'canonical_action_envelope_has_unresolved_inputs',
    resource: 50,
    skillNames: ['Skullsplitter'],
    expectedCompleteSkills: [],
    expectedQuarantinedSkill: 'Skullsplitter',
    exactPairs: [
      { skill: 'Skullsplitter', resource: 'Rage', source: 'R182' }
    ]
  }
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
    initialCycleEligibleActorIds: rosterActorIds,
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
assert.equal(cluster.summary.rootCount, 4);
assert.equal(cluster.summary.distinctSeedCount, 4);
assert.equal(cluster.summary.distinctDecisionStateCount, 4);
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.variationReport.actorIds.varied, true);
assert.equal(cluster.variationReport.skillInventories.varied, true);
assert.equal(cluster.variationReport.advancedResources.varied, true);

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
  assert.deepEqual(audit.independentlyCompleteSkills, config.expectedCompleteSkills);
  assert.equal(audit.summary.independentlyCompleteSkillCount, config.expectedCompleteSkills.length);
  assert.equal(audit.summary.quarantinedSkillCount, config.expectedQuarantinedSkill ? 1 : 0);
  assert.equal(audit.summary.expectedCandidateCount, config.expectedCompleteSkills.length * 5);
  assert.equal(audit.summary.returnedCandidateCount, config.expectedCompleteSkills.length * 5);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);
  assert.equal(audit.summary.allLegalSiblingsProven, false);
  assert.deepEqual(audit.perSkill.filter(row => row.status === 'exact').map(row => row.skillName), config.expectedCompleteSkills);
  if (config.expectedQuarantinedSkill) {
    const quarantined = audit.perSkill.find(row => row.skillName === config.expectedQuarantinedSkill);
    assert.equal(quarantined.status, 'quarantined');
    assert.equal(quarantined.reason,
      config.expectedQuarantineReason || 'exact_skill_resource_mode_pair_not_established');
    assert.equal(quarantined.matched, null);
  }
  for (const skillName of config.expectedCompleteSkills) {
    const row = audit.perSkill.find(item => item.skillName === skillName);
    assert.equal(row.status, 'exact');
    assert.equal(row.expected.length, 5);
    assert.equal(row.actual.length, 5);
    assert.equal(row.envelopeReevaluatedIndependently, true);
    assert.deepEqual(
      row.expected.map(item => item.targetId).sort(),
      spec.roster.filter(unit => unit.side === 'enemy').map(unit => unit.id).sort()
    );
  }
}

console.log('R519 R182 5v5 pair audit passed: matching Rage/Oath pairs remain exact; wrong and null-conflicting resource identities quarantine their candidates; Tier 0 remains disabled');
