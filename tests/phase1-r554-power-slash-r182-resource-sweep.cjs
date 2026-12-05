'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book = require('../data/skill_book.json');

const SKILL = 'Power Slash';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(book.skills[SKILL].kind, 'atk');
assert.equal(book.skills[SKILL].cost, 9);
assert.equal(book.skills[SKILL].mult, 12);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 444);
assert.equal(R182.skills[SKILL].uniqueMatches, 150);
assert.deepEqual(R182.skills[SKILL].resourceNames, [
  'Arcane Charge','Focus','Grace','Oath','Rage','Runic Energy','Speed Energy','Zeal'
]);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0, consumedBeforeGain: 0, after: 25, max: 100, actionKind: 'attack'
});

const identity = {
  scenarioId: 'r554-power-slash-r182-remaining-resource-pairs',
  initialStateCluster: 'r554-power-slash-r182-resource-sweep'
};
const ids = [
  ...Array.from({ length: 5 }, (_, index) => 'ally-' + (index + 1)),
  ...Array.from({ length: 5 }, (_, index) => 'enemy-' + (index + 1))
];

// These are explicit synthetic actor/resource scenarios. R182 establishes
// Power Slash's observed resource-name set, but does not provide a canonical
// class-to-resource mapping. Each fixture remains Tier 1.
const pairScenarios = [
  { resourceName: 'Oath', actorClass: 'Paladin' },
  { resourceName: 'Speed Energy', actorClass: 'Assassin' },
  { resourceName: 'Zeal', actorClass: 'Inquisitor' }
];
for (const scenario of pairScenarios) {
  assert.ok(book.kits[scenario.actorClass].includes(SKILL),
    scenario.actorClass + ' reference kit must list ' + SKILL);
  assert.ok(R182.skills[SKILL].resourceNames.includes(scenario.resourceName));
}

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
      hp: actor ? 96 - (variant % 3) * 7 : 57 + ((index * 11 + variant * 7) % 44),
      maxHP: 100,
      shield: (index * 2 + variant) % 6 * 3,
      tokens: 70 + ((index * 7 + variant * 5) % 30),
      tokensMax: 100,
      advancedResourceName: actor ? config.resourceName : 'Oath',
      resource: actor ? 0 : 25,
      resourceMax: 100,
      stunTurns: 0
    };
  });
}
function makeManifests(roster, config, seed) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === config.actorId ? [SKILL] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R554 actor/resource scenario; no class-to-resource mapping or current loadout authentication'
  }));
}

const configurations = pairScenarios.flatMap((scenario, pairIndex) =>
  Array.from({ length: 3 }, (_, replicate) => {
    const rootIndex = pairIndex * 3 + replicate;
    const side = rootIndex % 2 === 0 ? 'ally' : 'enemy';
    const position = (rootIndex % 5) + 1;
    return {
      ...scenario,
      actorId: side + '-' + position,
      seed: 55401 + rootIndex,
      variant: rootIndex
    };
  })
);
const rootSpecs = configurations.map(config => {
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
assert.equal(cluster.summary.rootCount, 9);
assert.equal(cluster.summary.distinctSeedCount, 9);
assert.equal(cluster.summary.distinctDecisionStateCount, 9);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.independence.status, 'distinct_seed_and_decision_state_signatures_verified');
assert.equal(cluster.independence.statisticalIndependenceClaimed, false);

let exactSiblingCount = 0;
const byResource = new Map(pairScenarios.map(row => [row.resourceName, 0]));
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
  byResource.set(config.resourceName, byResource.get(config.resourceName) + 5);
  exactSiblingCount += audit.summary.expectedCandidateCount;
}
assert.equal(decisionDigests.size, 9);
assert.equal(exactSiblingCount, 45);
assert.deepEqual([...byResource.entries()].sort(), [
  ['Oath',15],['Speed Energy',15],['Zeal',15]
]);

// Unassigned resource negative control: none of the R182-listed resources is
// replaced with a synthetic default when the explicit identity is unknown.
const wrongIdentity = {
  scenarioId: 'r554-power-slash-unassigned-resource',
  initialStateCluster: 'r554-power-slash-unassigned-resource',
  seed: 55420
};
const wrongConfig = {
  actorId: 'ally-1', actorClass: 'Paladin',
  resourceName: 'Unassigned Resource', resource: 0
};
const wrongRoster = makeRoster({ ...wrongConfig, variant: 10 }, 10);
const wrongManifests = wrongRoster.map(unit => manifestFactory({
  actorId: unit.id,
  className: unit.class,
  side: unit.side,
  mode: '5v5',
  ...wrongIdentity,
  skillNames: unit.id === wrongConfig.actorId ? [SKILL] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic R554 unassigned resource negative control'
}));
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

console.log('R554 Power Slash R182 remaining-resource sweep passed: Oath, Speed Energy and Zeal each produced 15 exact 5v5 target siblings across three roots; actor/resource pairings remain Tier 1 scenarios, not canonical class-to-resource rules');
