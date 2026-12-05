'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

const identity = {
  scenarioId: 'r520-additional-r182-pairs',
  initialStateCluster: 'r520-three-new-class-resource-pairs'
};
const rosterActorIds = [
  ...Array.from({ length: 5 }, (_, i) => `ally-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `enemy-${i + 1}`)
];

function makeRoster({ actorId, actorClass, resourceName, resource, variant }) {
  const makeUnit = (side, index) => {
    const id = `${side}-${index + 1}`;
    const isActor = id === actorId;
    const enemy = side === 'enemy';
    return {
      id,
      side,
      class: isActor ? actorClass : 'Paladin',
      position: index + 1 + (variant % 2),
      alive: true,
      hp: 100 - (variant * 2) - (enemy ? index : 0),
      maxHP: 100,
      shield: enemy ? variant + index : index,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: isActor ? resourceName : 'Oath',
      resource: isActor ? resource : 25,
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
    assumption: 'Tier 1 synthetic R520 actor-bound skill subset; not an authenticated game loadout'
  }));
}

const configurations = [
  {
    actorId: 'ally-1',
    actorClass: 'Grand Mage',
    resourceName: 'Arcane Charge',
    resource: 25,
    skills: ['Elemental Dominion', 'Meteor Sigil'],
    complete: ['Elemental Dominion', 'Meteor Sigil'],
    quarantined: null,
    exactPairs: [
      ['Elemental Dominion', 'Arcane Charge', 'R182'],
      ['Meteor Sigil', 'Arcane Charge', 'R182']
    ]
  },
  {
    actorId: 'ally-2',
    actorClass: 'Assassin',
    resourceName: 'Speed Energy',
    resource: 50,
    skills: ['Death Mark', 'Venom Rend'],
    complete: ['Death Mark', 'Venom Rend'],
    quarantined: null,
    exactPairs: [
      ['Death Mark', 'Speed Energy', 'R182'],
      ['Venom Rend', 'Speed Energy', 'R182']
    ]
  },
  {
    actorId: 'ally-3',
    actorClass: 'Inquisitor',
    resourceName: 'Zeal',
    resource: 75,
    skills: ['Confession Breaker', 'Brand of Guilt'],
    complete: ['Confession Breaker', 'Brand of Guilt'],
    quarantined: null,
    exactPairs: [
      ['Confession Breaker', 'Zeal', 'R182'],
      ['Brand of Guilt', 'Zeal', 'R182']
    ]
  },
  {
    actorId: 'ally-4',
    actorClass: 'Inquisitor',
    resourceName: 'Grace',
    resource: 50,
    skills: ['Judgment Seal', 'Brand of Guilt'],
    complete: ['Judgment Seal'],
    quarantined: 'Brand of Guilt',
    exactPairs: [
      ['Judgment Seal', 'Grace', 'R182'],
      ['Brand of Guilt', 'Zeal', 'R182']
    ]
  }
];

const rootSpecs = configurations.map((config, index) => {
  const seed = 52001 + index;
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
assert.equal(cluster.summary.rootCount, 4);
assert.equal(cluster.summary.distinctSeedCount, 4);
assert.equal(cluster.summary.distinctDecisionStateCount, 4);
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.variationReport.actorIds.varied, true);
assert.equal(cluster.variationReport.actorSides.varied, false);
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
assert.equal(exactSiblingCount, 35);
assert.equal(quarantinedSkillCount, 1);

console.log('R520 R182 5v5 pair audit passed: Grand Mage/Arcane Charge, Assassin/Speed Energy and Inquisitor/Zeal exact; Inquisitor/Grace retains Judgment Seal and quarantines Brand of Guilt; 35 exact siblings, Tier 1 only');


// R530: exact Blood Pact R182 Oath 5v5 action pair and caster-owned exchange
// modifier. This remains Tier 1 synthetic evidence only.
const r530Book = require('../data/skill_book.json');
const r530R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const R530_SKILL = 'Blood Pact';
assert.equal(r530Book.skills[R530_SKILL].kind, 'atk');
assert.equal(r530Book.skills[R530_SKILL].cost, 5);
assert.ok(r530Book.kits.Paladin.includes(R530_SKILL));
assert.ok(r530Book.kits.Berserker.includes(R530_SKILL));
assert.equal(r530R182.researchId, 'NONULTIMATE-ZERO-ADVANCED-RESOURCE-ACTION-PAIRING-R182');
assert.deepEqual(r530R182.skills[R530_SKILL].resourceNames, ['Oath']);
assert.equal(r530R182.skills[R530_SKILL].fiveV5ActionPairs, 1);
assert.equal(r530R182.skills[R530_SKILL].uniqueMatches, 1);
assert.deepEqual(r530R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});

const r530Identity = {
  scenarioId: 'r530-blood-pact-r182-oath',
  initialStateCluster: 'r530-oath-pair-and-applier-owned-exchange-effect'
};
const r530RosterIds = [
  ...Array.from({ length: 5 }, (_, i) => 'ally-' + (i + 1)),
  ...Array.from({ length: 5 }, (_, i) => 'enemy-' + (i + 1))
];
const r530Configs = [
  { actorId: 'ally-1', resourceName: 'Oath', resource: 0, exact: true },
  { actorId: 'enemy-1', resourceName: 'Oath', resource: 0, exact: true },
  { actorId: 'ally-2', resourceName: 'Grace', resource: 0, exact: false }
];

function r530MakeRoster(config, variant) {
  return r530RosterIds.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const isActor = id === config.actorId;
    return {
      id,
      side,
      class: 'Paladin',
      position: (index % 5) + 1 + (variant % 2),
      alive: true,
      hp: 100 - variant * 3 - (side === 'enemy' ? index % 5 : 0),
      maxHP: 100,
      shield: variant + (index % 3),
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: isActor ? config.resourceName : 'Oath',
      resource: isActor ? config.resource : 25,
      resourceMax: 100,
      stunTurns: 0
    };
  });
}
function r530MakeManifests(roster, config, seed) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...r530Identity,
    seed,
    skillNames: unit.id === config.actorId ? [R530_SKILL] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R530 actor-bound inventory; not an authenticated game loadout'
  }));
}
const r530RootSpecs = r530Configs.map((config, index) => {
  const seed = 53001 + index;
  const roster = r530MakeRoster(config, index);
  return {
    seed,
    actorId: config.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: r530RosterIds,
    offlineActorLoadoutManifests: r530MakeManifests(roster, config, seed)
  };
});
const r530Cluster = clusterFactory({
  scenarioId: r530Identity.scenarioId,
  initialStateCluster: r530Identity.initialStateCluster,
  mode: '5v5',
  rootSpecs: r530RootSpecs
});
assert.equal(r530Cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(r530Cluster.summary.rootCount, 3);
assert.equal(r530Cluster.summary.distinctSeedCount, 3);
assert.equal(r530Cluster.summary.distinctDecisionStateCount, 3);
assert.equal(r530Cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(r530Cluster.qualificationEligible, false);
assert.equal(r530Cluster.rootAdmissionEnabled, false);
assert.equal(r530Cluster.tier0Eligible, false);
assert.equal(r530Cluster.summary.allLegalSiblingsProven, false);
assert.equal(r530Cluster.variationReport.actorIds.varied, true);
assert.equal(r530Cluster.variationReport.actorSides.varied, true);
assert.equal(r530Cluster.variationReport.skillInventories.varied, true);
assert.equal(r530Cluster.variationReport.advancedResources.varied, true);

let r530ExactSiblingCount = 0;
for (let index = 0; index < r530Cluster.roots.length; index += 1) {
  const config = r530Configs[index];
  const spec = r530RootSpecs[index];
  const receipt = r530Cluster.roots[index].receipt;
  const actor = spec.roster.find(unit => unit.id === config.actorId);
  const enemyIds = spec.roster
    .filter(unit => unit.side !== actor.side && unit.slotVacant !== true && unit.alive === true && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const actions = receipt.legalActions.filter(action => action.skill.name === R530_SKILL);
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === R530_SKILL);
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
    assert.ok(disposition);
    assert.notEqual(disposition.status, 'legal_candidates');
    assert.deepEqual(audit.independentlyCompleteSkills, []);
    const quarantined = audit.perSkill.find(row => row.skillName === R530_SKILL);
    assert.ok(quarantined);
    assert.equal(quarantined.status, 'quarantined');
    assert.equal(quarantined.reason, 'exact_skill_resource_mode_pair_not_established');
    assert.equal(quarantined.matched, null);
    assert.deepEqual(quarantined.expected, []);
    assert.deepEqual(quarantined.actual, []);
    continue;
  }

  assert.ok(disposition);
  assert.equal(disposition.status, 'legal_candidates');
  assert.equal(disposition.legalActionCount, 5);
  assert.equal(disposition.targetCandidateCount, 5);
  assert.equal(actions.length, 5);
  assert.deepEqual(audit.independentlyCompleteSkills, [R530_SKILL]);
  assert.deepEqual(audit.quarantinedSkills, []);
  assert.equal(audit.summary.independentlyCompleteSkillCount, 1);
  assert.equal(audit.summary.quarantinedSkillCount, 0);
  assert.equal(audit.summary.expectedCandidateCount, 5);
  assert.equal(audit.summary.returnedCandidateCount, 5);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);

  const row = audit.perSkill.find(item => item.skillName === R530_SKILL);
  assert.ok(row);
  assert.equal(row.status, 'exact');
  assert.equal(row.matched, true);
  assert.equal(row.targetDomain, 'ordinary_living_enemy_targets');
  assert.equal(row.envelopeReevaluatedIndependently, true);
  assert.equal(row.expected.length, 5);
  assert.equal(row.actual.length, 5);
  assert.deepEqual(row.expected.map(item => item.targetId).sort(), enemyIds);
  assert.deepEqual(actions.map(action => String(action.targetId)).sort(), enemyIds);
  for (const action of actions) {
    assert.equal(action.actorId, config.actorId);
    assert.deepEqual(action.targetIds, []);
    assert.equal(action.tokenTransition.cost, 5);
    assert.equal(action.turnBonus, 1);
    const gates = action.legalityEvidence && action.legalityEvidence.availabilityGates;
    assert.ok(gates);
    assert.equal(gates.resourceReadiness.status, 'not_applicable');
    assert.ok(['satisfied', 'not_applicable'].includes(gates.statusRestrictions.status));
  }
  r530ExactSiblingCount += row.expected.length;
}
assert.equal(r530ExactSiblingCount, 10);

// The native engine applies Blood Pact after the initiating exchange. The
// 1.10 exchange_damage modifier is owned by the caster and is consumed by
// that caster's next two actions, not by either combatant's owner-turn clock.
function r530Fighter({ id, side, attack = 1200 }) {
  return api.effects.makeCombatant({
    id,
    side,
    maxHP: 100000,
    hp: 100000,
    shield: 0,
    resource: 0,
    resourceMax: 100,
    advancedResourceName: 'Oath',
    class: 'Paladin',
    attackCore: attack,
    attackEquipment: Math.round(attack * 0.2),
    defenseCore: 500,
    defenseEquipment: 100,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    tokens: 100,
    tokensMax: 100,
    chaosMarks: 0
  });
}
const r530Caster = r530Fighter({ id: 'r530-caster', side: 'ally' });
const r530Target = r530Fighter({ id: 'r530-target', side: 'enemy', attack: 100 });
const r530Result = api.engine.resolveAttack({
  attacker: r530Caster,
  defender: r530Target,
  skill: { name: R530_SKILL },
  eventKey: 'r530-blood-pact-connected',
  rng: new api.triggers.RandomStream(53020),
  resourceTransition: { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true },
  riderOutcomes: {},
  procConfig: [],
  combatants: [r530Caster, r530Target]
});
assert.equal(r530Result.damage.evasion.triggered, false);
assert.ok(r530Result.damage.target.dealt > 0);
assert.equal(r530Caster.resource, 25);
const r530ExchangeEffect = r530Caster.effects.find(effect => effect.key === 'exchange_damage');
assert.ok(r530ExchangeEffect);
assert.equal(r530ExchangeEffect.multiplier, 1.10);
assert.equal(r530ExchangeEffect.turns, 2);
assert.equal(r530ExchangeEffect.source, R530_SKILL);
assert.equal(r530ExchangeEffect.applierId, r530Caster.id);
assert.equal(api.effects.activeModifier(r530Caster, 'exchange_damage'), 1.10);
assert.equal(api.effects.activeModifier(r530Target, 'exchange_damage'), 1);

// Owner-turn advancement does not consume an applier-owned action modifier.
api.effects.advanceOwnerTurn(r530Caster);
api.effects.advanceOwnerTurn(r530Target);
assert.equal(r530ExchangeEffect.turns, 2);
assert.equal(api.effects.activeModifier(r530Caster, 'exchange_damage'), 1.10);

const r530FirstExpiry = api.effects.advanceApplierAction([r530Caster, r530Target], r530Caster.id);
assert.equal(r530FirstExpiry.some(row => row.source === R530_SKILL && row.key === 'exchange_damage'), false);
assert.equal(r530ExchangeEffect.turns, 1);
assert.equal(api.effects.activeModifier(r530Caster, 'exchange_damage'), 1.10);
const r530SecondExpiry = api.effects.advanceApplierAction([r530Caster, r530Target], r530Caster.id);
assert.equal(r530SecondExpiry.some(row => row.source === R530_SKILL && row.key === 'exchange_damage'), true);
assert.equal(r530Caster.effects.some(effect => effect.key === 'exchange_damage' && effect.source === R530_SKILL), false);
assert.equal(api.effects.activeModifier(r530Caster, 'exchange_damage'), 1);

console.log('R530 Blood Pact R182 audit passed: exact Oath 5v5 pair on two sides, 10 exact enemy-target siblings, wrong Grace quarantined; caster-owned 1.10 exchange_damage lasts two applier actions and ignores owner-turn advancement; Tier 1 only');
