'use strict';
const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const riders = require('../data/skill_riders.json');
const book = require('../data/skill_book.json');

const SKILL = 'Venom Rend';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(book.skills[SKILL].kind, 'atk');
assert.equal(book.skills[SKILL].cost, 8);
assert.equal(book.skills[SKILL].mult, 7.66);
assert.ok(book.kits.Assassin.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames, ['Speed Energy']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 2);
assert.equal(R182.skills[SKILL].uniqueMatches, 2);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});
assert.deepEqual(riders.skills[SKILL], {
  noBarBonus: true,
  targetMaxHpDamage: 0.03,
  poisonedTargetMaxHpDamage: 0.06
});
assert.equal(book.barBonus.Assassin, 2);

const identity = {
  scenarioId: 'r544-venom-rend-r182-speed-energy',
  initialStateCluster: 'r544-venom-rend-target-max-hp-and-no-bar-bonus'
};
const ids = [
  ...Array.from({ length: 5 }, (_, i) => 'ally-' + (i + 1)),
  ...Array.from({ length: 5 }, (_, i) => 'enemy-' + (i + 1))
];

// R182 contains only two 5v5 pairs/two unique matches. This is a narrow
// pair fixture, not a broad readiness estimate or a class/resource mapping.
const configurations = [
  { actorId: 'ally-1', resourceName: 'Speed Energy', resource: 0, exact: true },
  { actorId: 'enemy-1', resourceName: 'Speed Energy', resource: 0, exact: true },
  { actorId: 'ally-2', resourceName: 'Speed Energy', resource: 0, exact: true },
  { actorId: 'ally-1', resourceName: 'Focus', resource: 0, exact: false }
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
    assumption: 'Tier 1 synthetic R544 actor-bound inventory; class-kit membership and resource name are explicit scenario inputs, not authenticated'
  }));
}
const rootSpecs = configurations.map((config, index) => {
  const seed = 54401 + index;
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
assert.equal(cluster.variationReport.actorIds.varied, true);
assert.equal(cluster.variationReport.actorSides.varied, true);
assert.equal(cluster.variationReport.skillInventories.varied, true);
assert.equal(cluster.variationReport.advancedResources.varied, true);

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
    assert.equal(action.tokenTransition.cost, 8);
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

// R182 only supplies 5v5 evidence. The same explicitly declared skill/resource
// canary in 1v1 must not be treated as an admitted candidate pair.
const soloRoster = [
  {
    id: 'solo-assassin', side: 'ally', class: 'Assassin', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Speed Energy',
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
  scenarioId: 'r544-venom-rend-r182-one-v-one-canary',
  initialStateCluster: 'r544-venom-rend-r182-one-v-one-canary'
};
const soloManifests = soloRoster.map(unit => manifestFactory({
  actorId: unit.id,
  className: unit.class,
  side: unit.side,
  mode: '1v1',
  ...soloIdentity,
  seed: 54410,
  skillNames: unit.id === 'solo-assassin' ? [SKILL] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic unsupported-mode canary; not authenticated'
}));
const solo = provider.decisionRootReceiptFactory({
  roster: soloRoster,
  mode: '1v1',
  sideOrder: ['ally', 'enemy'],
  actorId: 'solo-assassin',
  phase: 'action_decision',
  ...soloIdentity,
  seed: 54410,
  offlineActorLoadoutManifests: soloManifests,
  initialCycleEligibleActorIds: soloRoster.map(unit => unit.id)
});
assert.equal(solo.legalActions.filter(action => action.skill.name === SKILL).length, 0);
assert.notEqual(solo.skillDispositionReport.find(row => row.skillName === SKILL).status, 'legal_candidates');

function fighter({ id, side, className, resource, poisonTurns = 0, skillNoBarOverride,
  maxHP = 1000000 }) {
  return api.effects.makeCombatant({
    id, side, class: className, maxHP, hp: maxHP, shield: 0,
    resource, resourceMax: 100,
    advancedResourceName: side === 'ally' ? 'Speed Energy' : 'Oath',
    attackCore: 1800, attackEquipment: 360,
    defenseCore: 500, defenseEquipment: 100,
    critChance: 0, critMultiplier: 1.5,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, poisonTurns,
    tokens: 100, tokensMax: 100, chaosMarks: 0
  });
}
const transition = { gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true };
function resolveDamage({ resource, poisonTurns, seed, noBarOverride }) {
  const attacker = fighter({
    id: 'venom-assassin-' + seed,
    side: 'ally',
    className: 'Assassin',
    resource
  });
  const defender = fighter({
    id: 'venom-target-' + seed,
    side: 'enemy',
    className: 'Paladin',
    resource: 25,
    poisonTurns
  });
  const skill = { name: SKILL };
  if (noBarOverride !== undefined) skill.noBarBonus = noBarOverride;
  const result = api.engine.resolveAttack({
    attacker,
    defender,
    skill,
    eventKey: 'r544-venom-damage-' + poisonTurns + '-' + resource + '-' + seed,
    rng: new api.triggers.RandomStream(seed),
    resourceTransition: resource === 0 ? transition : null,
    modifiers: { globalDamageMultiplier: 1 },
    riderOutcomes: {},
    procConfig: [],
    combatants: [attacker, defender]
  });
  return { attacker, defender, result };
}

// The fixed target max HP is 1,000,000. With global damage multiplier fixed
// at 1 and no crit/evade, the source Engine formula is exactly 30,000 or
// 60,000. These are formula probes, not new R182 readiness observations.
for (const poisonTurns of [0, 1]) {
  const expected = poisonTurns > 0 ? 60000 : 30000;
  const zeroBar = resolveDamage({ resource: 0, poisonTurns, seed: 54420 + poisonTurns });
  assert.equal(zeroBar.result.damage.targetCrit.triggered, false);
  assert.equal(zeroBar.result.damage.evasion.triggered, false);
  assert.equal(zeroBar.result.damage.targetPreCrit, expected);
  assert.equal(zeroBar.result.damage.targetPostCrit, expected);
  assert.equal(zeroBar.result.damage.target.dealt, expected);
  assert.equal(zeroBar.defender.hp, 1000000 - expected);
  assert.equal(zeroBar.attacker.resource, 25);
  assert.equal(zeroBar.result.resourceEvent.beforeAction, 0);
  assert.equal(zeroBar.result.resourceEvent.after, 25);
  assert.equal(zeroBar.result.resourceEvent.consumedBeforeGain, false);

  // At a full Speed Energy bar, the actual Venom Rend noBarBonus=true
  // property suppresses Assassin's 2x class bar bonus. Keep this separate
  // from R182's zero-resource action pair.
  const fullBar = resolveDamage({ resource: 100, poisonTurns, seed: 54430 + poisonTurns });
  assert.equal(fullBar.result.damage.targetPostCrit, expected);
  assert.equal(fullBar.attacker.resource, 100);

  // Positive control: deliberately overriding the skill metadata to false
  // restores Assassin's 2x full-bar class bonus, proving the canary is live.
  const bonusControl = resolveDamage({
    resource: 100,
    poisonTurns,
    seed: 54440 + poisonTurns,
    noBarOverride: false
  });
  assert.equal(bonusControl.result.damage.targetPostCrit, expected * 2);
}

console.log('R544 Venom Rend audit passed: 15 exact Tier 1 synthetic 5v5 Speed Energy target siblings; Focus and 1v1 quarantined; 3%/6% target-max-HP formulas reproduced; full-bar Assassin 2x bonus suppressed by noBarBonus and restored by an explicit negative control; only two R182 unique matches, no broader readiness or mapping claim');
