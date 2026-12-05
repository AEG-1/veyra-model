'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book = require('../data/skill_book.json');

const SKILL = 'Slash';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(book.skills[SKILL].kind, 'atk');
assert.equal(book.skills[SKILL].cost, 0);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 560);
assert.equal(R182.skills[SKILL].uniqueMatches, 225);
assert.deepEqual(R182.skills[SKILL].resourceNames, [
  'Arcane Charge','Focus','Grace','Oath','Rage','Runic Energy','Speed Energy','Zeal'
]);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0, consumedBeforeGain: 0, after: 25, max: 100, actionKind: 'attack'
});

const identity = {
  scenarioId: 'r555-slash-r182-resource-sweep',
  initialStateCluster: 'r555-slash-r182-six-resource-root-cohort'
};

// R516/R521 already contain scoped Oath and Grace examples. This sweep probes
// the remaining six resource names. Each class/resource pair is deliberately
// an explicit Tier 1 scenario input; R182 records Slash/resource names but not
// a canonical class-to-resource map.
const scenarios = [
  { resourceName: 'Focus', actorClass: 'Archer' },
  { resourceName: 'Rage', actorClass: 'Berserker' },
  { resourceName: 'Arcane Charge', actorClass: 'Mage' },
  { resourceName: 'Runic Energy', actorClass: 'Magic Knight' },
  { resourceName: 'Speed Energy', actorClass: 'Assassin' },
  { resourceName: 'Zeal', actorClass: 'Inquisitor' }
];
for (const scenario of scenarios) {
  assert.ok(book.kits[scenario.actorClass].includes(SKILL));
  assert.ok(R182.skills[SKILL].resourceNames.includes(scenario.resourceName));
}
const ids = [
  ...Array.from({ length: 5 }, (_, index) => 'ally-' + (index + 1)),
  ...Array.from({ length: 5 }, (_, index) => 'enemy-' + (index + 1))
];

function makeRoster(config, variant) {
  return ids.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === config.actorId;
    return {
      id,
      side,
      class: actor ? config.actorClass : 'Paladin',
      position: Number(id.slice(-1)) + (variant % 2),
      alive: true,
      hp: actor ? 98 - (variant % 3) * 8 : 54 + ((index * 13 + variant * 9) % 46),
      maxHP: 100,
      shield: (index * 3 + variant) % 7 * 3,
      tokens: 71 + ((index * 5 + variant * 7) % 29),
      tokensMax: 100,
      advancedResourceName: actor ? config.resourceName : 'Oath',
      resource: actor ? 0 : 25,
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
    assumption: 'Tier 1 synthetic R555 actor/resource scenario; no class-to-resource mapping or authenticated loadout is asserted'
  }));
}
const rootConfigs = scenarios.flatMap((scenario, pairIndex) =>
  Array.from({ length: 3 }, (_, replicate) => {
    const rootIndex = pairIndex * 3 + replicate;
    const side = rootIndex % 2 === 0 ? 'ally' : 'enemy';
    const position = (rootIndex % 5) + 1;
    return {
      ...scenario,
      actorId: side + '-' + position,
      seed: 55501 + rootIndex,
      variant: rootIndex
    };
  })
);
const rootSpecs = rootConfigs.map(config => {
  const roster = makeRoster(config, config.variant);
  return {
    seed: config.seed,
    actorId: config.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: config.variant % 2 === 0 ? ['ally','enemy'] : ['enemy','ally'],
    initialCycleEligibleActorIds: roster.map(unit => unit.id),
    offlineActorLoadoutManifests: makeManifests(roster, config, config.seed)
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
assert.equal(cluster.summary.rootCount, 18);
assert.equal(cluster.summary.distinctSeedCount, 18);
assert.equal(cluster.summary.distinctDecisionStateCount, 18);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.independence.status, 'distinct_seed_and_decision_state_signatures_verified');
assert.equal(cluster.independence.statisticalIndependenceClaimed, false);

let exactSiblings = 0;
const digests = new Set();
const siblingsByResource = new Map(scenarios.map(row => [row.resourceName, 0]));
for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = rootConfigs[index];
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  digests.add(receipt.rootIdentity.decisionStateSha256);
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
  assert.equal(audit.summary.expectedCandidateCount, 5);
  assert.equal(audit.summary.returnedCandidateCount, 5);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);

  for (const action of candidates) {
    assert.equal(action.actorId, config.actorId);
    assert.deepEqual(action.targetIds, []);
    assert.equal(action.tokenTransition.cost, book.skills[SKILL].cost);
    assert.deepEqual(action.resourceTransition, {
      gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
    });
    assert.equal(action.procCatalogComplete, true);
    assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length, 10);
    assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(), enemyIds);
  }
  exactSiblings += audit.summary.expectedCandidateCount;
  siblingsByResource.set(config.resourceName, siblingsByResource.get(config.resourceName) + 5);
}
assert.equal(digests.size, 18);
assert.equal(exactSiblings, 90);
assert.deepEqual([...siblingsByResource.entries()].sort(), [
  ['Arcane Charge',15],
  ['Focus',15],
  ['Rage',15],
  ['Runic Energy',15],
  ['Speed Energy',15],
  ['Zeal',15]
]);

const wrongIdentity = {
  scenarioId: 'r555-slash-unassigned-resource',
  initialStateCluster: 'r555-slash-unassigned-resource',
  seed: 55530
};
const wrongConfig = {
  actorId: 'ally-1', actorClass: 'Archer',
  resourceName: 'Unassigned Resource'
};
const wrongRoster = makeRoster({ ...wrongConfig, variant: 20 }, 20);
const wrongManifests = makeManifests(wrongRoster, wrongConfig, wrongIdentity.seed, wrongIdentity);
const wrongReceipt = provider.decisionRootReceiptFactory({
  roster: wrongRoster,
  mode: '5v5',
  sideOrder: ['ally','enemy'],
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

console.log('R555 Slash R182 5v5 resource sweep passed: six additional resource-name scenarios / 90 exact target siblings across 18 roots; class/resource associations remain Tier 1 assumptions; unassigned resource quarantined');
