'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const skillBook = require('../data/skill_book.json');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

const identity = {
  scenarioId: 'r521-final-four-class-r182-audit',
  initialStateCluster: 'r521-final-four-class-exact-pairs'
};
const rosterActorIds = [
  ...Array.from({ length: 5 }, (_, i) => `ally-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `enemy-${i + 1}`)
];

function makeRoster({ actorId, actorClass, resourceName, resource, variant }) {
  const makeUnit = (side, index) => {
    const id = `${side}-${index + 1}`;
    const selectedActor = id === actorId;
    const enemy = side === 'enemy';
    return {
      id,
      side,
      class: selectedActor ? actorClass : 'Paladin',
      position: index + 1 + (variant % 2),
      alive: true,
      hp: 100 - variant * 2 - (enemy ? index : 0),
      maxHP: 100,
      shield: enemy ? variant + index : index,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: selectedActor ? resourceName : 'Oath',
      resource: selectedActor ? resource : 25,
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
    assumption: 'Tier 1 synthetic R521 actor-bound skill subset; not an authenticated game loadout'
  }));
}

const configurations = [
  {
    actorId: 'ally-1',
    actorClass: 'Cleric',
    resourceName: 'Grace',
    resource: 25,
    skills: ['Judgment Seal', 'Power Slash'],
    complete: ['Judgment Seal', 'Power Slash'],
    quarantined: null,
    exactPairs: [
      ['Judgment Seal', 'Grace', 'R182'],
      ['Power Slash', 'Grace', 'R182']
    ]
  },
  {
    actorId: 'ally-2',
    actorClass: 'Hunter',
    resourceName: 'Focus',
    resource: 50,
    skills: ['Back Stab', 'Killer Instinct'],
    complete: ['Back Stab', 'Killer Instinct'],
    quarantined: null,
    exactPairs: [
      ['Back Stab', 'Focus', 'R182'],
      ['Killer Instinct', 'Focus', 'R182']
    ]
  },
  {
    actorId: 'ally-3',
    actorClass: 'Magic Knight',
    resourceName: 'Runic Energy',
    resource: 75,
    skills: ['Runebound Slash', 'Fireball'],
    complete: ['Runebound Slash', 'Fireball'],
    quarantined: null,
    exactPairs: [
      ['Runebound Slash', 'Runic Energy', 'R182'],
      ['Fireball', 'Runic Energy', 'R182']
    ]
  },
  {
    actorId: 'ally-4',
    actorClass: 'Saint',
    resourceName: 'Grace',
    resource: 50,
    skills: ['Judgment Seal', 'Slash'],
    complete: ['Judgment Seal', 'Slash'],
    quarantined: null,
    exactPairs: [
      ['Judgment Seal', 'Grace', 'R182'],
      ['Slash', 'Grace', 'R182']
    ]
  },
  {
    actorId: 'ally-5',
    actorClass: 'Hunter',
    resourceName: 'Rage',
    resource: 75,
    skills: ['Back Stab', 'Power Slash'],
    complete: ['Power Slash'],
    quarantined: 'Back Stab',
    exactPairs: [
      ['Back Stab', 'Focus', 'R182'],
      ['Power Slash', 'Rage', 'R182']
    ]
  }
];

for (const config of configurations) {
  assert.ok(Array.isArray(skillBook.kits[config.actorClass]), `missing reference class kit for ${config.actorClass}`);
  for (const [skill, resource, source] of config.exactPairs) {
    assert.equal(source, 'R182');
    assert.ok(skillBook.kits[config.actorClass].includes(skill),
      `${config.actorClass} reference kit does not list ${skill}`);
    assert.ok(R182.skills[skill]?.resourceNames?.includes(resource),
      `R182 does not list exact ${skill}/${resource} pair`);
  }
}

const rootSpecs = configurations.map((config, index) => {
  const seed = 52101 + index;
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
assert.equal(cluster.summary.rootCount, 5);
assert.equal(cluster.summary.distinctSeedCount, 5);
assert.equal(cluster.summary.distinctDecisionStateCount, 5);
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.variationReport.actorIds.varied, true);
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
assert.equal(exactSiblingCount, 45);
assert.equal(quarantinedSkillCount, 1);



// R524: active-actor Stun availability is a fail-closed decision-root boundary.
// Positive Stun cannot reach legal-action generation before owner-start preparation;
// absent Stun remains unknown (never zero) and is excluded/quarantined per skill.
const stunBoundaryConfig = configurations[0];
function makeStunBoundaryFixture(stunState, seed) {
  const roster = structuredClone(rootSpecs[0].roster);
  const actor = roster.find(unit => unit.id === stunBoundaryConfig.actorId);
  assert.ok(actor, 'R524 current actor must exist in the R521 source roster');
  if (stunState === 'missing') delete actor.stunTurns;
  else actor.stunTurns = stunState;
  const manifests = makeManifests(
    roster, seed, stunBoundaryConfig.actorId, stunBoundaryConfig.skills
  );
  return {
    roster,
    manifests,
    rootArgs: {
      roster,
      mode: '5v5',
      sideOrder: ['ally', 'enemy'],
      actorId: stunBoundaryConfig.actorId,
      phase: 'action_decision',
      scenarioId: identity.scenarioId,
      initialStateCluster: identity.initialStateCluster,
      seed,
      offlineActorLoadoutManifests: manifests,
      initialCycleEligibleActorIds: rosterActorIds
    }
  };
}

const positiveStun = makeStunBoundaryFixture(1, 52401);
assert.throws(
  () => provider.decisionRootReceiptFactory(positiveStun.rootArgs),
  error => error?.code === 'STRATEGY_ACTOR_STUNNED_OWNER_START_REQUIRED',
  'positive active-actor Stun must block action-decision root creation before owner-start preparation'
);

const malformedStun = makeStunBoundaryFixture(-1, 52402);
assert.throws(
  () => provider.decisionRootReceiptFactory(malformedStun.rootArgs),
  error => error?.code === 'STRATEGY_STUN_STATE_INVALID',
  'malformed active-actor Stun must fail closed rather than normalize to zero'
);

const missingStun = makeStunBoundaryFixture('missing', 52403);
const missingStunReceipt = provider.decisionRootReceiptFactory(missingStun.rootArgs);
assert.equal(missingStunReceipt.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(missingStunReceipt.rootAdmissionEnabled, false);
assert.deepEqual(missingStunReceipt.legalActions, [],
  'missing active-actor Stun must not emit legal candidates');
assert.equal(missingStunReceipt.siblingEnumeration.unresolvedSkillCount, stunBoundaryConfig.skills.length);
for (const skillName of stunBoundaryConfig.skills) {
  const disposition = missingStunReceipt.skillDispositionReport.find(row => row.skillName === skillName);
  assert.ok(disposition, `missing-Stun disposition must include ${skillName}`);
  assert.equal(disposition.status, 'unresolved');
  assert.equal(disposition.reasonCode, 'unknown_availability_gate');
  assert.deepEqual(disposition.unresolvedGates, ['statusRestrictions']);
}

const missingStunAudit = auditFactory({
  receipt: missingStunReceipt,
  roster: missingStun.roster,
  mode: '5v5',
  offlineActorLoadoutManifests: missingStun.manifests
});
assert.equal(missingStunAudit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(missingStunAudit.summary.independentlyCompleteSkillCount, 0);
assert.equal(missingStunAudit.summary.quarantinedSkillCount, stunBoundaryConfig.skills.length);
assert.equal(missingStunAudit.summary.unverifiedCandidateCount, 0);
assert.equal(missingStunAudit.summary.allLegalSiblingsProven, false);
for (const skillName of stunBoundaryConfig.skills) {
  const row = missingStunAudit.perSkill.find(item => item.skillName === skillName);
  assert.ok(row, `missing-Stun independent audit must include ${skillName}`);
  assert.equal(row.status, 'quarantined');
  assert.equal(row.reason, 'actor_stun_turn_state_unknown');
  assert.deepEqual(row.expected, []);
  assert.deepEqual(row.actual, []);
  assert.equal(row.matched, null);
}

console.log('R524 active-actor Stun boundary passed: positive/malformed Stun block root creation; missing Stun remains unknown and both declared skills stay quarantined; Tier 1 only');

console.log('R521 R182 5v5 pair audit passed: Cleric/Grace, Hunter/Focus, Magic Knight/Runic Energy and Saint/Grace exact; wrong Hunter/Rage keeps Back Stab quarantined while Power Slash remains complete; 45 exact siblings, Tier 1 only');
