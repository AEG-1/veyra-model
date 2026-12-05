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
  scenarioId: 'r515-5v5-sibling-audit',
  initialStateCluster: 'r515-5v5-oath-cohort'
};
const actorIds = [
  ...Array.from({ length: 5 }, (_, i) => `ally-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `enemy-${i + 1}`)
];
const auditedSkillNames = ['Judgment Bash', 'Slash'];

function makeRoster({ actorId, actorResource, variant = 0 }) {
  const makeUnit = (side, index) => {
    const id = `${side}-${index + 1}`;
    const isAuditActor = id === actorId;
    const enemy = side === 'enemy';
    return {
      id,
      side,
      class: 'Paladin',
      position: index + 1 + (variant % 2),
      alive: true,
      hp: 100 - (variant * 3) - (enemy ? index : 0),
      maxHP: 100,
      shield: enemy ? (variant * 2 + index) : (variant + index),
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: 'Oath',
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

function makeManifests(roster, seed) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: auditedSkillNames,
    assumption: 'Tier 1 synthetic R515 test loadout; exact actor-bound Paladin subset, not an authenticated game loadout'
  }));
}

const supportedOathValues = [25, 50, 75, 100];
const rootSpecs = supportedOathValues.map((resource, index) => {
  const actorId = `ally-${index + 1}`;
  const seed = 51501 + index;
  const roster = makeRoster({ actorId, actorResource: resource, variant: index });
  return {
    seed,
    actorId,
    phase: 'action_decision',
    roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: actorIds,
    offlineActorLoadoutManifests: makeManifests(roster, seed)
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
assert.equal(cluster.summary.rootCount, 4);
assert.equal(cluster.summary.distinctSeedCount, 4);
assert.equal(cluster.summary.distinctDecisionStateCount, 4);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.variationReport.actorIds.varied, true);
assert.equal(cluster.variationReport.advancedResources.varied, true);
assert.equal(cluster.variationReport.positions.varied, true);
assert.equal(cluster.variationReport.hitPoints.varied, true);
assert.equal(cluster.variationReport.shields.varied, true);
assert.equal(cluster.roots.every(row => row.actionCount === 10), true);

for (let index = 0; index < cluster.roots.length; index += 1) {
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
  assert.equal(audit.summary.independentlyCompleteSkillCount, 2);
  assert.equal(audit.summary.quarantinedSkillCount, 0);
  assert.equal(audit.summary.expectedCandidateCount, 10);
  assert.equal(audit.summary.returnedCandidateCount, 10);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);
  assert.equal(audit.summary.allLegalSiblingsProven, false);
  assert.deepEqual(audit.independentlyCompleteSkills, auditedSkillNames);
  for (const skillName of auditedSkillNames) {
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
  }
}

const unsupportedOneVOne = makeRoster({
  actorId: 'ally-1', actorResource: 25, variant: 0
}).slice(0, 2);
unsupportedOneVOne[0].advancedResourceName = 'Oath';
const unsupportedManifests = [
  manifestFactory({
    actorId: unsupportedOneVOne[0].id, className: 'Paladin', side: 'ally', mode: '1v1',
    scenarioId: 'r515-negative-scope', initialStateCluster: 'r515-negative-scope', seed: 51599,
    skillNames: ['Slash'],
    assumption: 'Tier 1 synthetic negative-scope fixture'
  }),
  manifestFactory({
    actorId: unsupportedOneVOne[1].id, className: 'Paladin', side: 'enemy', mode: '1v1',
    scenarioId: 'r515-negative-scope', initialStateCluster: 'r515-negative-scope', seed: 51599,
    skillNames: ['Judgment Bash'],
    assumption: 'Tier 1 synthetic negative-scope fixture'
  })
];
const unsupportedReceipt = provider.decisionRootReceiptFactory({
  roster: unsupportedOneVOne,
  mode: '1v1',
  sideOrder: ['ally', 'enemy'],
  actorId: 'ally-1',
  phase: 'action_decision',
  scenarioId: 'r515-negative-scope',
  initialStateCluster: 'r515-negative-scope',
  seed: 51599,
  initialCycleEligibleActorIds: ['ally-1', 'enemy-1'],
  offlineActorLoadoutManifests: unsupportedManifests
});
const unsupportedAudit = auditFactory({
  receipt: unsupportedReceipt,
  roster: unsupportedOneVOne,
  mode: '1v1',
  offlineActorLoadoutManifests: unsupportedManifests
});
assert.equal(unsupportedAudit.summary.independentlyCompleteSkillCount, 0);
assert.equal(
  unsupportedAudit.perSkill.find(row => row.skillName === 'Slash').reason,
  'exact_skill_resource_mode_pair_not_established'
);

console.log('R515 5v5 sibling audit passed: four roots cover R190 Oath values 25/50/75/100 and R182 Slash/Oath; 10/10 siblings independently matched per root; global qualification remains disabled');
