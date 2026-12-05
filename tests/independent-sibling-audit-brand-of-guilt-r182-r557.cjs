'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const skillBook = require('../data/skill_book.json');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const skillRiders = require('../data/skill_riders.json');

const SKILL = 'Brand of Guilt';
const RESOURCE = 'Zeal';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(skillBook.skills[SKILL].kind, 'atk');
assert.equal(skillBook.skills[SKILL].cost, 8);
assert.deepEqual(skillBook.kits.Inquisitor.includes(SKILL), true);
assert.equal(Object.entries(skillBook.kits).filter(([, names]) => names.includes(SKILL)).length, 1);
assert.deepEqual(R182.skills[SKILL].resourceNames, [RESOURCE]);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 33);
assert.equal(R182.skills[SKILL].uniqueMatches, 31);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});
assert.deepEqual(skillRiders.skills[SKILL], {
  applyNextCasterActionMark: 0.25
});

const identity = {
  scenarioId: 'r557-brand-of-guilt-r182-zeal',
  initialStateCluster: 'r557-brand-of-guilt-caster-mark-lifecycle'
};
const rosterIds = [
  ...Array.from({ length: 5 }, (_, i) => 'ally-' + (i + 1)),
  ...Array.from({ length: 5 }, (_, i) => 'enemy-' + (i + 1))
];
const configs = [
  { actorId: 'ally-1', resourceName: RESOURCE, exact: true },
  { actorId: 'enemy-1', resourceName: RESOURCE, exact: true },
  { actorId: 'ally-3', resourceName: RESOURCE, exact: true },
  { actorId: 'ally-4', resourceName: 'Speed Energy', exact: false }
];

function makeRoster(config, variant) {
  return rosterIds.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const isActor = id === config.actorId;
    const withinSideIndex = Number(id.slice(-1)) - 1;
    return {
      id,
      side,
      class: isActor ? 'Inquisitor' : 'Paladin',
      position: (withinSideIndex + variant) % 5 + 1,
      alive: true,
      hp: 100000 - variant * 271 - index * 31,
      maxHP: 100000,
      shield: variant * 11 + index * 3,
      tokens: 100 - variant * 2 - index,
      tokensMax: 100,
      advancedResourceName: isActor ? config.resourceName : 'Oath',
      resource: isActor ? 0 : 25 + (variant % 2) * 25,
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
    assumption: 'Tier 1 synthetic R557 actor-bound inventory; reference kits are not authenticated current loadouts'
  }));
}

const rootSpecs = configs.map((config, index) => {
  const seed = 55701 + index;
  const roster = makeRoster(config, index);
  return {
    seed,
    actorId: config.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: rosterIds,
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
assert.equal(cluster.variationReport.actorIds.varied, true);
assert.equal(cluster.variationReport.actorSides.varied, true);
assert.equal(cluster.variationReport.skillInventories.varied, true);
assert.equal(cluster.variationReport.advancedResources.varied, true);
assert.equal(cluster.variationReport.positions.varied, true);
assert.equal(cluster.variationReport.hitPoints.varied, true);
assert.equal(cluster.variationReport.shields.varied, true);

let exactSiblingCount = 0;
for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configs[index];
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  const actor = spec.roster.find(unit => unit.id === config.actorId);
  const enemyIds = spec.roster
    .filter(unit => unit.side !== actor.side && unit.slotVacant !== true && unit.alive === true && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const actions = receipt.legalActions.filter(action => action.skill.name === SKILL);
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === SKILL);
  assert.ok(disposition);

  const audit = auditFactory({
    receipt,
    roster: spec.roster,
    mode: '5v5',
    offlineActorLoadoutManifests: spec.offlineActorLoadoutManifests
  });
  assert.equal(audit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
  assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(audit.summary.allLegalSiblingsProven, false);

  if (!config.exact) {
    assert.equal(actions.length, 0);
    assert.notEqual(disposition.status, 'legal_candidates');
    assert.deepEqual(audit.independentlyCompleteSkills, []);
    const row = audit.perSkill.find(item => item.skillName === SKILL);
    assert.ok(row);
    assert.equal(row.status, 'quarantined');
    assert.equal(row.reason, 'exact_skill_resource_mode_pair_not_established');
    assert.equal(row.matched, null);
    assert.deepEqual(row.expected, []);
    assert.deepEqual(row.actual, []);
    continue;
  }

  assert.equal(disposition.status, 'legal_candidates');
  assert.equal(disposition.legalActionCount, 5);
  assert.equal(disposition.targetCandidateCount, 5);
  assert.equal(actions.length, 5);
  assert.deepEqual(actions.map(action => String(action.targetId)).sort(), enemyIds);
  assert.deepEqual(audit.independentlyCompleteSkills, [SKILL]);
  assert.equal(audit.summary.independentlyCompleteSkillCount, 1);
  assert.equal(audit.summary.quarantinedSkillCount, 0);
  assert.equal(audit.summary.expectedCandidateCount, 5);
  assert.equal(audit.summary.returnedCandidateCount, 5);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);

  const row = audit.perSkill.find(item => item.skillName === SKILL);
  assert.ok(row);
  assert.equal(row.status, 'exact');
  assert.equal(row.targetDomain, 'ordinary_living_enemy_targets');
  assert.equal(row.envelopeReevaluatedIndependently, true);
  assert.deepEqual(row.expected.map(item => String(item.targetId)).sort(), enemyIds);
  assert.deepEqual(row.actual.map(item => String(item.targetId)).sort(), enemyIds);
  for (const action of actions) {
    assert.equal(action.actorId, config.actorId);
    assert.deepEqual(action.targetIds, []);
    assert.equal(action.tokenTransition.cost, 8);
    assert.equal(action.turnBonus, 1);
    assert.deepEqual(action.resourceTransition, {
      gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
    });
    assert.equal(action.procCatalogComplete, true);
    assert.deepEqual(action.procConfig, []);
    assert.equal(action.legalityEvidence.availabilityGates.resourceReadiness.status, 'not_applicable');
    assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(), enemyIds);
    assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length, 10);
  }
  exactSiblingCount += row.expected.length;
}
assert.equal(exactSiblingCount, 15);

// R182 evidence for Brand of Guilt is 5v5-only. The solo profile remains
// quarantined even when an explicit synthetic Zeal identity is present.
const soloRoster = [
  {
    id: 'r557-solo-inquisitor', side: 'ally', class: 'Inquisitor', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    advancedResourceName: RESOURCE, resource: 0, resourceMax: 100, stunTurns: 0
  },
  {
    id: 'r557-solo-target', side: 'enemy', class: 'Paladin', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    advancedResourceName: 'Oath', resource: 25, resourceMax: 100, stunTurns: 0
  }
];
const soloIdentity = {
  scenarioId: 'r557-brand-of-guilt-r182-1v1-negative',
  initialStateCluster: 'r557-brand-of-guilt-r182-1v1-negative'
};
const soloManifests = soloRoster.map(unit => manifestFactory({
  actorId: unit.id,
  className: unit.class,
  side: unit.side,
  mode: '1v1',
  ...soloIdentity,
  seed: 55710,
  skillNames: unit.id === 'r557-solo-inquisitor' ? [SKILL] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic R557 unsupported-mode canary; not authenticated'
}));
const soloReceipt = provider.decisionRootReceiptFactory({
  roster: soloRoster,
  mode: '1v1',
  sideOrder: ['ally', 'enemy'],
  actorId: 'r557-solo-inquisitor',
  phase: 'action_decision',
  ...soloIdentity,
  seed: 55710,
  offlineActorLoadoutManifests: soloManifests,
  initialCycleEligibleActorIds: soloRoster.map(unit => unit.id)
});
assert.equal(soloReceipt.legalActions.filter(action => action.skill.name === SKILL).length, 0);
assert.notEqual(soloReceipt.skillDispositionReport.find(row => row.skillName === SKILL).status, 'legal_candidates');

// Direct Engine probes verify the source-defined mark belongs to the Inquisitor
// and is consumed only by that caster's next action. No evasion/capture-timing
// inference is made by this bounded probe.
function fighter({
  id, side, className, resourceName, resource = 0,
  attackCore = 1800, attackEquipment = 360,
  defenseCore = 500, defenseEquipment = 100
}) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000000, hp: 100000000, shield: 0,
    resource, resourceMax: 100, advancedResourceName: resourceName,
    class: className,
    attackCore, attackEquipment, defenseCore, defenseEquipment,
    critChance: 0, critMultiplier: 1.5,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, tokens: 100, tokensMax: 100, chaosMarks: 0
  });
}
const transition = { gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true };
const markCaster = fighter({
  id: 'r557-mark-inquisitor', side: 'ally', className: 'Inquisitor', resourceName: RESOURCE
});
const otherCaster = fighter({
  id: 'r557-other-paladin', side: 'ally', className: 'Paladin', resourceName: 'Oath'
});
const markTarget = fighter({
  id: 'r557-mark-target', side: 'enemy', className: 'Paladin', resourceName: 'Oath'
});

const applied = api.engine.resolveAttack({
  attacker: markCaster,
  defender: markTarget,
  skill: { name: SKILL },
  eventKey: 'r557-brand-of-guilt-apply',
  rng: new api.triggers.RandomStream(55720),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants: [markCaster, otherCaster, markTarget]
});
assert.equal(applied.damage.evasion.triggered, false);
assert.deepEqual(markTarget.targetMarks, [{
  applierId: markCaster.id, multiplier: 1.25, turns: 1, source: SKILL
}]);
assert.ok(applied.riderEvents.some(row =>
  row.effect === 'next_caster_action_mark' && row.targetId === markTarget.id && row.multiplier === 1.25
));

const otherAction = api.engine.resolveAttack({
  attacker: otherCaster,
  defender: markTarget,
  skill: { name: 'Slash' },
  eventKey: 'r557-intervening-other-caster-action',
  rng: new api.triggers.RandomStream(55721),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants: [markCaster, otherCaster, markTarget]
});
assert.equal(otherAction.skillRiders.markMultiplier, 1);
assert.deepEqual(markTarget.targetMarks, [{
  applierId: markCaster.id, multiplier: 1.25, turns: 1, source: SKILL
}]);

const nextApplierAction = api.engine.resolveAttack({
  attacker: markCaster,
  defender: markTarget,
  skill: { name: 'Slash' },
  eventKey: 'r557-next-inquisitor-action',
  rng: new api.triggers.RandomStream(55722),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants: [markCaster, otherCaster, markTarget]
});
assert.equal(nextApplierAction.skillRiders.markMultiplier, 1.25);
assert.equal(markTarget.targetMarks.some(mark =>
  mark.applierId === markCaster.id && mark.source === SKILL), false);

console.log('R557 Brand of Guilt R182 audit passed: three exact Zeal 5v5 roots / 15 target siblings; wrong-resource and 1v1 quarantined; source-defined +25% target mark is owned and consumed by the original Inquisitor next action; Tier 1 only');
