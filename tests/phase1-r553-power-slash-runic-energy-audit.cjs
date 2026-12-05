'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book = require('../data/skill_book.json');

const SKILL = 'Power Slash';
const RESOURCE = 'Runic Energy';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(book.skills[SKILL].kind, 'atk');
assert.equal(book.skills[SKILL].cost, 9);
assert.equal(book.skills[SKILL].mult, 12);
assert.ok(book.kits['Magic Knight'].includes(SKILL));
assert.ok(R182.skills[SKILL].resourceNames.includes(RESOURCE));
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 444);
assert.equal(R182.skills[SKILL].uniqueMatches, 150);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});

const identity = {
  scenarioId: 'r553-power-slash-r182-runic-energy',
  initialStateCluster: 'r553-power-slash-runic-energy-root-cohort'
};
const ids = [
  ...Array.from({ length: 5 }, (_, index) => 'ally-' + (index + 1)),
  ...Array.from({ length: 5 }, (_, index) => 'enemy-' + (index + 1))
];
const configurations = [
  { actorId: 'ally-1', resourceName: RESOURCE, resource: 0 },
  { actorId: 'enemy-2', resourceName: RESOURCE, resource: 0 },
  { actorId: 'ally-3', resourceName: RESOURCE, resource: 0 }
];

function makeRoster(config, variant) {
  return ids.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === config.actorId;
    return {
      id,
      side,
      class: actor ? 'Magic Knight' : 'Paladin',
      position: Number(id.slice(-1)) + (variant % 2),
      alive: true,
      hp: actor ? 94 - variant * 7 : 58 + ((index * 9 + variant * 13) % 43),
      maxHP: 100,
      shield: (index + variant * 2) % 5 * 4,
      tokens: 72 + ((index * 5 + variant * 3) % 29),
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
    assumption: 'Tier 1 synthetic R553 inventory: Magic Knight and Runic Energy are explicit scenario inputs; no class-to-resource mapping is inferred'
  }));
}

const rootSpecs = configurations.map((config, index) => {
  const seed = 55301 + index;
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
  assert.ok(cluster.summary.variedAxes.includes(axis), 'R553 cohort must vary ' + axis);
}

let exactSiblingCount = 0;
const decisionDigests = new Set();
for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configurations[index];
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  decisionDigests.add(receipt.rootIdentity.decisionStateSha256);
  const actor = spec.roster.find(unit => unit.id === config.actorId);
  const enemyIds = spec.roster
    .filter(unit => unit.side !== actor.side && unit.slotVacant !== true
      && unit.alive === true && typeof unit.hp === 'number' && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const candidates = receipt.legalActions.filter(action => action.skill.name === SKILL);
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === SKILL);
  assert.ok(disposition);
  assert.equal(disposition.status, 'legal_candidates');
  assert.equal(disposition.legalActionCount, 5);
  assert.equal(disposition.targetCandidateCount, 5);
  assert.equal(candidates.length, 5);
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

  for (const action of candidates) {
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
  exactSiblingCount += audit.summary.expectedCandidateCount;
}
assert.equal(decisionDigests.size, 3);
assert.equal(exactSiblingCount, 15);

// Negative control: Runic Energy is an R182 Power Slash resource, but an
// explicitly unsupported resource label must remain non-legal. This is a
// synthetic input guard, not evidence for a global class/resource mapping.
const wrongIdentity = {
  scenarioId: 'r553-power-slash-unknown-resource',
  initialStateCluster: 'r553-power-slash-unknown-resource',
  seed: 55310
};
const wrongConfig = {
  actorId: 'ally-1', resourceName: 'Unassigned Resource', resource: 0
};
const wrongRoster = makeRoster(wrongConfig, 4);
const wrongManifests = makeManifests(
  wrongRoster, wrongConfig, wrongIdentity.seed, wrongIdentity
);
const wrongReceipt = provider.decisionRootReceiptFactory({
  roster: wrongRoster,
  mode: '5v5',
  sideOrder: ['ally', 'enemy'],
  actorId: wrongConfig.actorId,
  phase: 'action_decision',
  ...wrongIdentity,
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

// R182 is a 5v5 action-pair source. The corresponding solo mode is kept out.
const soloRoster = [
  {
    id: 'solo-magic-knight', side: 'ally', class: 'Magic Knight', position: 1,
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
  scenarioId: 'r553-power-slash-unsupported-1v1',
  initialStateCluster: 'r553-power-slash-unsupported-1v1',
  seed: 55311
};
const soloManifests = soloRoster.map(unit => manifestFactory({
  actorId: unit.id,
  className: unit.class,
  side: unit.side,
  mode: '1v1',
  ...soloIdentity,
  skillNames: unit.id === 'solo-magic-knight' ? [SKILL] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic R553 unsupported-mode negative control'
}));
const soloReceipt = provider.decisionRootReceiptFactory({
  roster: soloRoster,
  mode: '1v1',
  sideOrder: ['ally', 'enemy'],
  actorId: 'solo-magic-knight',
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

console.log('R553 Power Slash R182 5v5 audit passed: three Runic Energy roots / 15 exact enemy-target siblings; synthetic class/resource assumption explicit; unassigned resource and 1v1 quarantined; Tier 1 only');
