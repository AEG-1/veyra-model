'use strict';
const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const riders = require('../data/skill_riders.json');
const book = require('../data/skill_book.json');

const SKILL = 'Judgment Seal';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(book.skills[SKILL].kind, 'atk');
assert.equal(book.skills[SKILL].cost, 3);
assert.equal(book.skills[SKILL].mult, 4);
assert.equal(book.skills[SKILL].ult, false);
for (const className of ['Cleric', 'Inquisitor', 'Saint']) {
  assert.ok(book.kits[className].includes(SKILL));
}
assert.deepEqual(R182.skills[SKILL].resourceNames, ['Grace', 'Zeal']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 29);
assert.equal(R182.skills[SKILL].uniqueMatches, 27);
assert.deepEqual(riders.skills[SKILL] || null, null);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});

const identity = {
  scenarioId: 'r545-judgment-seal-r182-grace-zeal',
  initialStateCluster: 'r545-judgment-seal-exact-5v5-resource-pairs'
};
const ids = [
  ...Array.from({ length: 5 }, (_, i) => 'ally-' + (i + 1)),
  ...Array.from({ length: 5 }, (_, i) => 'enemy-' + (i + 1))
];

// R182 establishes skill-level Grace/Zeal pairs. It does not establish a
// class-to-resource map. Actor class kits and resource identities below are
// explicit Tier 1 scenario inputs, not authenticated actor inventories.
const configurations = [
  { actorId: 'ally-1', className: 'Cleric', resourceName: 'Grace', resource: 0, exact: true },
  { actorId: 'enemy-1', className: 'Inquisitor', resourceName: 'Zeal', resource: 0, exact: true },
  { actorId: 'ally-2', className: 'Saint', resourceName: 'Grace', resource: 0, exact: true },
  { actorId: 'ally-1', className: 'Cleric', resourceName: 'Oath', resource: 0, exact: false }
];

function makeRoster(config, variant) {
  return ids.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === config.actorId;
    return {
      id,
      side,
      class: actor ? config.className : 'Paladin',
      position: Number(id.slice(-1)) + (variant % 2),
      alive: true,
      hp: 100 - variant * 2 - (side === 'enemy' ? index % 5 : 0),
      maxHP: 100,
      shield: 0,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: actor ? config.resourceName : 'Oath',
      resource: actor ? config.resource : 25,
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
    assumption: 'Tier 1 synthetic R545 actor-bound inventory; class-kit membership and resource name are explicit inputs, not authenticated'
  }));
}

const rootSpecs = configurations.map((config, index) => {
  const seed = 54501 + index;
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

let exactCandidateCount = 0;
for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configurations[index];
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  const actor = spec.roster.find(unit => unit.id === config.actorId);
  const enemyIds = spec.roster
    .filter(unit => unit.side !== actor.side && unit.slotVacant !== true
      && unit.alive === true && typeof unit.hp === 'number' && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const actions = receipt.legalActions.filter(action => action.skill.name === SKILL);
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === SKILL);
  assert.ok(disposition);

  if (!config.exact) {
    assert.equal(actions.length, 0);
    assert.notEqual(disposition.status, 'legal_candidates');
    const audit = auditFactory({
      receipt,
      roster: spec.roster,
      mode: '5v5',
      offlineActorLoadoutManifests: spec.offlineActorLoadoutManifests
    });
    assert.deepEqual(audit.independentlyCompleteSkills, []);
    const quarantined = audit.perSkill.find(row => row.skillName === SKILL);
    assert.ok(quarantined);
    assert.equal(quarantined.status, 'quarantined');
    assert.equal(quarantined.reason, 'exact_skill_resource_mode_pair_not_established');
    continue;
  }

  assert.equal(disposition.status, 'legal_candidates');
  assert.equal(disposition.legalActionCount, 5);
  assert.equal(disposition.targetCandidateCount, 5);
  assert.equal(actions.length, 5);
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
  assert.deepEqual(actions.map(action => String(action.targetId)).sort(), enemyIds);

  for (const action of actions) {
    assert.equal(action.actorId, config.actorId);
    assert.deepEqual(action.targetIds, []);
    assert.equal(action.tokenTransition.cost, 3);
    assert.equal(action.turnBonus, 1);
    assert.deepEqual(action.resourceTransition, {
      gain: 25,
      max: 100,
      consumeAtMax: false,
      gainOnlyIfAlive: true
    });
    assert.equal(action.procCatalogComplete, true);
    assert.deepEqual(action.procConfig, []);
    assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length, 10);
    assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(), enemyIds);
  }
  exactCandidateCount += actions.length;
}
assert.equal(exactCandidateCount, 15);

// The source evidence is 5v5-only. Even with a supplied Grace identity, a
// 1v1 roster does not inherit the R182 exception.
const soloRoster = [
  {
    id: 'solo-cleric', side: 'ally', class: 'Cleric', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Grace',
    resource: 0, resourceMax: 100, stunTurns: 0
  },
  {
    id: 'solo-target', side: 'enemy', class: 'Paladin', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
    resource: 25, resourceMax: 100, stunTurns: 0
  }
];
const soloIdentity = {
  scenarioId: 'r545-judgment-seal-r182-one-v-one-canary',
  initialStateCluster: 'r545-judgment-seal-r182-one-v-one-canary'
};
const soloManifests = soloRoster.map(unit => manifestFactory({
  actorId: unit.id,
  className: unit.class,
  side: unit.side,
  mode: '1v1',
  ...soloIdentity,
  seed: 54510,
  skillNames: unit.id === 'solo-cleric' ? [SKILL] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic unsupported-mode canary; not authenticated'
}));
const solo = provider.decisionRootReceiptFactory({
  roster: soloRoster,
  mode: '1v1',
  sideOrder: ['ally', 'enemy'],
  actorId: 'solo-cleric',
  phase: 'action_decision',
  ...soloIdentity,
  seed: 54510,
  offlineActorLoadoutManifests: soloManifests,
  initialCycleEligibleActorIds: soloRoster.map(unit => unit.id)
});
assert.equal(solo.legalActions.filter(action => action.skill.name === SKILL).length, 0);
assert.notEqual(solo.skillDispositionReport.find(row => row.skillName === SKILL).status, 'legal_candidates');

console.log('R545 Judgment Seal audit passed: 15 exact Tier 1 synthetic 5v5 Grace/Zeal target siblings; Oath and 1v1 quarantined; 29 recorded pairs / 27 unique matches retained as skill-level scope; no class-to-resource inference, authenticated inventory, Tier 0 admission or qualification claim');
