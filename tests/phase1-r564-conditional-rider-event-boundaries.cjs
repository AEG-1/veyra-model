'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const skillBook = require('../data/skill_book.json');
const skillRiders = require('../data/skill_riders.json');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const rootReceiptFactory = provider.decisionRootReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

const scenarios = [
  {
    skill: 'Blessed Recovery',
    actorClass: 'Saint',
    resourceName: 'Grace',
    fiveV5ActionPairs: 18,
    uniqueMatches: 17,
    unresolvedInput: 'eventTimeBlessedRecoveryCleanseAndAppliedHealOutcome'
  },
  {
    skill: 'Spellbreaker Cut',
    actorClass: 'Magic Knight',
    resourceName: 'Runic Energy',
    fiveV5ActionPairs: 10,
    uniqueMatches: 10,
    unresolvedInput: 'eventTimeSpellbreakerCutBonusAppliedOutcome'
  }
];

assert.equal(skillBook.skills.Slash.kind, 'atk');
assert.equal(skillBook.skills.Slash.cost, 0);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});
for (const scenario of scenarios) {
  assert.equal(skillBook.skills[scenario.skill].kind, 'atk');
  assert.equal(skillBook.skills[scenario.skill].cost, 8);
  assert.ok(skillBook.kits[scenario.actorClass].includes(scenario.skill));
  assert.ok(skillBook.kits[scenario.actorClass].includes('Slash'));
  assert.equal(R182.skills[scenario.skill].fiveV5ActionPairs, scenario.fiveV5ActionPairs);
  assert.equal(R182.skills[scenario.skill].uniqueMatches, scenario.uniqueMatches);
  assert.deepEqual(R182.skills[scenario.skill].resourceNames, [scenario.resourceName]);
}
assert.deepEqual(skillRiders.skills['Spellbreaker Cut'], {
  bonusWhenBuffRemoved: 0.5,
  triggerStatus: 'unknown_trigger_eligibility'
});

const ids = [
  ...Array.from({ length: 5 }, (_, index) => 'ally-' + (index + 1)),
  ...Array.from({ length: 5 }, (_, index) => 'enemy-' + (index + 1))
];

function makeRoot(scenario, index) {
  const seed = 56401 + index;
  const actorId = 'ally-1';
  const identity = {
    scenarioId: 'r564-' + scenario.skill.toLowerCase().replaceAll(' ', '-') + '-event-time',
    initialStateCluster: 'r564-' + scenario.skill.toLowerCase().replaceAll(' ', '-') + '-event-time-cluster'
  };
  const roster = ids.map((id, positionIndex) => {
    const isActor = id === actorId;
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    return {
      id,
      side,
      class: isActor ? scenario.actorClass : 'Paladin',
      position: positionIndex % 5 + 1,
      alive: true,
      hp: 100000 - index * 701 - positionIndex * 37,
      maxHP: 100000,
      shield: index * 11 + positionIndex,
      tokens: 100 - positionIndex,
      tokensMax: 100,
      stunTurns: 0,
      advancedResourceName: isActor ? scenario.resourceName : 'Oath',
      resource: isActor ? 0 : 25,
      resourceMax: 100
    };
  });
  const manifests = roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === actorId ? [scenario.skill, 'Slash'] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R564 actor-bound inventory; exact R182 pair is not a canonical class/resource map'
  }));
  const receipt = rootReceiptFactory({
    roster,
    mode: '5v5',
    sideOrder: ['ally', 'enemy'],
    actorId,
    phase: 'action_decision',
    ...identity,
    seed,
    offlineActorLoadoutManifests: manifests,
    initialCycleEligibleActorIds: roster.map(unit => unit.id)
  });
  return { scenario, seed, identity, roster, manifests, receipt };
}

const roots = scenarios.map(makeRoot);
assert.equal(roots.length, 2);
assert.equal(new Set(roots.map(row => row.identity.scenarioId)).size, 2);

for (const row of roots) {
  const { scenario, receipt, roster, manifests } = row;
  const actor = roster.find(unit => unit.id === 'ally-1');
  assert.equal(receipt.rootIdentity.actorId, actor.id);
  assert.equal(receipt.rootIdentity.mode, '5v5');
  assert.equal(receipt.inventory.actorLoadoutAuthenticated, false);
  assert.equal(receipt.inventory.tier0Eligible, false);
  assert.deepEqual(receipt.inventory.evidence.skillNames, [scenario.skill, 'Slash']);
  assert.equal(manifests.length, 10);

  const conditionalActions = receipt.legalActions.filter(action => action.skill.name === scenario.skill);
  assert.equal(conditionalActions.length, 0,
    scenario.skill + ' must not infer its post-action rider outcome from pre-action state');

  const conditionalDisposition = receipt.skillDispositionReport.find(item => item.skillName === scenario.skill);
  assert.ok(conditionalDisposition);
  assert.equal(conditionalDisposition.status, 'unresolved');
  assert.equal(conditionalDisposition.reasonCode, 'action_envelope_input_unknown');
  assert.ok(conditionalDisposition.unresolvedInputs.includes(scenario.unresolvedInput));
  // The catalog stops at the first unresolved event-time envelope and then removes all partial candidates.
  assert.equal(conditionalDisposition.envelopeRejections.length, 1);
  assert.equal(conditionalDisposition.legalActionCount, 0);
  assert.equal(conditionalDisposition.targetCandidateCount, 5);
  for (const rejection of conditionalDisposition.envelopeRejections) {
    assert.equal(rejection.reasonCode, 'action_envelope_input_unknown');
    assert.ok(rejection.unresolvedInputs.includes(scenario.unresolvedInput));
  }

  // Independent Slash siblings must remain usable even though the conditional
  // rider-bearing skill is quarantined. This pins skill-local quarantine.
  const slashActions = receipt.legalActions.filter(action => action.skill.name === 'Slash');
  assert.equal(slashActions.length, 5);
  assert.deepEqual(slashActions.map(action => String(action.targetId)).sort(),
    ids.filter(id => id.startsWith('enemy-')).sort());
  const slashDisposition = receipt.skillDispositionReport.find(item => item.skillName === 'Slash');
  assert.ok(slashDisposition);
  assert.equal(slashDisposition.status, 'legal_candidates');
  assert.equal(slashDisposition.legalActionCount, 5);
  assert.equal(slashDisposition.targetCandidateCount, 5);

  const audit = auditFactory({
    receipt,
    roster,
    mode: '5v5',
    offlineActorLoadoutManifests: manifests
  });
  assert.equal(audit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
  assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(audit.summary.allLegalSiblingsProven, false);
  assert.ok(audit.independentlyCompleteSkills.includes('Slash'));
  assert.ok(audit.quarantinedSkills.some(item => item.skillName === scenario.skill));
  const slashRow = audit.perSkill.find(item => item.skillName === 'Slash');
  assert.ok(slashRow);
  assert.equal(slashRow.status, 'exact');
  assert.equal(slashRow.expected.length, 5);
  assert.equal(slashRow.actual.length, 5);
  assert.deepEqual(slashRow.expected.map(item => String(item.targetId)).sort(),
    ids.filter(id => id.startsWith('enemy-')).sort());
  const conditionalRow = audit.perSkill.find(item => item.skillName === scenario.skill);
  assert.ok(conditionalRow);
  assert.equal(conditionalRow.status, 'quarantined');
  assert.equal(conditionalRow.matched, null);
}

console.log('R564 conditional event-time rider boundaries passed: Blessed Recovery and Spellbreaker Cut remain skill-locally quarantined without their explicit post-action outcomes; five independent Slash siblings remain emitted and independently exact in each 5v5 root; Tier 1 only');
