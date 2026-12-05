'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const riders = require('../data/skill_riders.json');
const book = require('../data/skill_book.json');

const SKILL = 'Death Mark';
const RESOURCE = 'Speed Energy';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(book.skills[SKILL].kind, 'atk');
assert.equal(book.skills[SKILL].cost, 8);
assert.equal(book.skills[SKILL].mult, 12);
assert.ok(book.kits.Assassin.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames, [RESOURCE]);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 138);
assert.equal(R182.skills[SKILL].uniqueMatches, 115);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});
assert.deepEqual(riders.skills[SKILL], {
  poisonedCritDamageBonus: 0.5,
  applyNextCasterActionMark: 0.25
});

const identity = {
  scenarioId: 'r552-death-mark-r182-speed-energy',
  initialStateCluster: 'r552-death-mark-varied-5v5-root-cohort'
};
const ids = [
  ...Array.from({ length: 5 }, (_, index) => 'ally-' + (index + 1)),
  ...Array.from({ length: 5 }, (_, index) => 'enemy-' + (index + 1))
];
const configurations = [
  { actorId: 'ally-1', resourceName: RESOURCE, resource: 0, exact: true },
  { actorId: 'enemy-2', resourceName: RESOURCE, resource: 0, exact: true },
  { actorId: 'ally-3', resourceName: RESOURCE, resource: 0, exact: true }
];

function makeRoster(config, variant) {
  return ids.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === config.actorId;
    return {
      id,
      side,
      class: actor ? 'Assassin' : 'Paladin',
      position: Number(id.slice(-1)) + (variant % 2),
      alive: true,
      hp: actor ? 100 - variant * 9 : 62 + ((index * 7 + variant * 11) % 39),
      maxHP: 100,
      shield: (index + variant) % 4 * 5,
      tokens: 75 + ((index * 3 + variant * 5) % 26),
      tokensMax: 100,
      advancedResourceName: actor ? config.resourceName : 'Oath',
      resource: actor ? config.resource : 25,
      resourceMax: 100,
      stunTurns: 0
    };
  });
}
function makeManifests(roster, config, seed, rootIdentity = identity) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...rootIdentity,
    seed,
    skillNames: unit.id === config.actorId ? [SKILL] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R552 actor-bound inventory; class membership and resource are declared scenario inputs, not authenticated loadout evidence'
  }));
}

const rootSpecs = configurations.map((config, index) => {
  const seed = 55201 + index;
  const roster = makeRoster(config, index);
  return {
    seed,
    actorId: config.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: roster.map(unit => unit.id),
    offlineActorLoadoutManifests: makeManifests(roster, config, seed)
  };
});

const cluster = clusterFactory({
  ...identity,
  mode: '5v5',
  rootSpecs
});
assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.rootCount, 3);
assert.equal(cluster.summary.distinctSeedCount, 3);
assert.equal(cluster.summary.distinctDecisionStateCount, 3);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.independence.status, 'distinct_seed_and_decision_state_signatures_verified');
assert.equal(cluster.independence.statisticalIndependenceClaimed, false);
for (const axis of [
  'actorIds','actorSides','advancedResources','initiativeOrders',
  'positions','hitPoints','shields','tokens','skillInventories'
]) {
  assert.ok(cluster.summary.variedAxes.includes(axis), 'R552 cohort must vary ' + axis);
}

let exactCandidateCount = 0;
const rootDecisionDigests = new Set();
for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configurations[index];
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  rootDecisionDigests.add(receipt.rootIdentity.decisionStateSha256);
  const actor = spec.roster.find(unit => unit.id === config.actorId);
  const enemyIds = spec.roster
    .filter(unit => unit.side !== actor.side && unit.slotVacant !== true
      && unit.alive === true && typeof unit.hp === 'number' && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const actions = receipt.legalActions.filter(action => action.skill.name === SKILL);
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === SKILL);
  assert.ok(disposition);
  assert.equal(disposition.status, 'legal_candidates');
  assert.equal(disposition.legalActionCount, 5);
  assert.equal(disposition.targetCandidateCount, 5);
  assert.equal(actions.length, 5);
  assert.equal(receipt.rootIdentity.actorId, config.actorId);
  assert.equal(receipt.rootIdentity.mode, '5v5');
  assert.equal(receipt.scheduler.state.currentActorId, config.actorId);
  assert.equal(receipt.inventory.actorLoadoutAuthenticated, false);
  assert.equal(receipt.inventory.tier0Eligible, false);

  const audit = auditFactory({
    receipt,
    roster: spec.roster,
    mode: '5v5',
    offlineActorLoadoutManifests: spec.offlineActorLoadoutManifests
  });
  assert.equal(audit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
  assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(audit.summary.allLegalSiblingsProven, false);
  assert.deepEqual(audit.independentlyCompleteSkills, [SKILL]);
  const row = audit.perSkill.find(item => item.skillName === SKILL);
  assert.ok(row);
  assert.equal(row.status, 'exact');
  assert.equal(row.envelopeReevaluatedIndependently, true);
  assert.equal(row.expected.length, 5);
  assert.equal(row.actual.length, 5);
  assert.deepEqual(row.expected.map(item => String(item.targetId)).sort(), enemyIds);
  assert.deepEqual(row.actual.map(item => String(item.targetId)).sort(), enemyIds);

  for (const action of actions) {
    assert.equal(action.actorId, config.actorId);
    assert.deepEqual(action.targetIds, []);
    assert.equal(action.tokenTransition.cost, book.skills[SKILL].cost);
    assert.deepEqual(action.resourceTransition, {
      gain: 25,
      max: 100,
      consumeAtMax: false,
      gainOnlyIfAlive: true
    });
    assert.equal(action.procCatalogComplete, true);
    assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length, 10);
    assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(), enemyIds);
  }
  assert.equal(audit.summary.expectedCandidateCount, 5);
  assert.equal(audit.summary.returnedCandidateCount, 5);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);
  exactCandidateCount += audit.summary.expectedCandidateCount;
}
assert.equal(rootDecisionDigests.size, 3);
assert.equal(exactCandidateCount, 15);

// Wrong-resource negative: R182's Death Mark pair is Speed Energy only.
// Keep this outside the positive root cluster so a no-candidate diagnostic
// cannot be mistaken for an independent action-decision observation.
const wrongResourceIdentity = {
  scenarioId: 'r552-death-mark-wrong-resource',
  initialStateCluster: 'r552-death-mark-wrong-resource',
  seed: 55210
};
const wrongRoster = makeRoster({
  actorId: 'ally-1', resourceName: 'Oath', resource: 0
}, 4);
const wrongManifests = makeManifests(wrongRoster, {
  actorId: 'ally-1', resourceName: 'Oath', resource: 0
}, wrongResourceIdentity.seed, wrongResourceIdentity);
const wrongReceipt = provider.decisionRootReceiptFactory({
  roster: wrongRoster,
  mode: '5v5',
  sideOrder: ['ally', 'enemy'],
  actorId: 'ally-1',
  phase: 'action_decision',
  ...wrongResourceIdentity,
  offlineActorLoadoutManifests: wrongManifests,
  initialCycleEligibleActorIds: wrongRoster.map(unit => unit.id)
});
assert.equal(wrongReceipt.legalActions.filter(action => action.skill.name === SKILL).length, 0);
assert.notEqual(
  wrongReceipt.skillDispositionReport.find(row => row.skillName === SKILL).status,
  'legal_candidates'
);
const wrongAudit = auditFactory({
  receipt: wrongReceipt,
  roster: wrongRoster,
  mode: '5v5',
  offlineActorLoadoutManifests: wrongManifests
});
assert.deepEqual(wrongAudit.independentlyCompleteSkills, []);
assert.equal(wrongAudit.summary.allLegalSiblingsProven, false);

// R182 supplies 5v5 evidence only. The exact same actor/skill/resource pair is
// not admitted in 1v1 by this fixture.
const soloRoster = [
  {
    id: 'solo-assassin', side: 'ally', class: 'Assassin', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    advancedResourceName: RESOURCE, resource: 0, resourceMax: 100, stunTurns: 0
  },
  {
    id: 'solo-target', side: 'enemy', class: 'Paladin', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    advancedResourceName: 'Oath', resource: 25, resourceMax: 100, stunTurns: 0
  }
];
const soloIdentity = {
  scenarioId: 'r552-death-mark-unsupported-1v1',
  initialStateCluster: 'r552-death-mark-unsupported-1v1',
  seed: 55211
};
const soloManifests = soloRoster.map(unit => manifestFactory({
  actorId: unit.id,
  className: unit.class,
  side: unit.side,
  mode: '1v1',
  ...soloIdentity,
  skillNames: unit.id === 'solo-assassin' ? [SKILL] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic R552 unsupported-mode negative control'
}));
const soloReceipt = provider.decisionRootReceiptFactory({
  roster: soloRoster,
  mode: '1v1',
  sideOrder: ['ally', 'enemy'],
  actorId: 'solo-assassin',
  phase: 'action_decision',
  ...soloIdentity,
  offlineActorLoadoutManifests: soloManifests,
  initialCycleEligibleActorIds: soloRoster.map(unit => unit.id)
});
assert.equal(soloReceipt.legalActions.filter(action => action.skill.name === SKILL).length, 0);
assert.notEqual(
  soloReceipt.skillDispositionReport.find(row => row.skillName === SKILL).status,
  'legal_candidates'
);

console.log('R552 Death Mark R182 5v5 audit passed: three distinct Speed Energy roots / 15 exact enemy-target siblings, wrong Oath and 1v1 quarantined; Tier 1 only, Death Mark rider lifecycle and full-domain qualification not claimed');
