'use strict';
const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const riders = require('../data/skill_riders.json');
const book = require('../data/skill_book.json');

const SKILL = 'Killer Instinct';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(book.skills[SKILL].kind, 'atk');
assert.equal(book.skills[SKILL].cost, 5);
assert.equal(book.skills[SKILL].mult, 6);
assert.ok(book.kits.Archer.includes(SKILL));
assert.ok(book.kits.Assassin.includes(SKILL));
assert.ok(book.kits.Hunter.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames, ['Focus', 'Speed Energy']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 20);
assert.equal(R182.skills[SKILL].uniqueMatches, 18);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});
assert.deepEqual(riders.skills[SKILL], {
  critDamageBonus: 1,
  poisonedCritDamageBonus: 0.5
});

const identity = {
  scenarioId: 'r543-killer-instinct-r182-critical-damage',
  initialStateCluster: 'r543-killer-instinct-focus-speed-energy-scope'
};
const ids = [
  ...Array.from({ length: 5 }, (_, i) => 'ally-' + (i + 1)),
  ...Array.from({ length: 5 }, (_, i) => 'enemy-' + (i + 1))
];

// R182 records the skill-level resource-name set, not a complete
// class-to-resource map. All actor kits/resources below are explicit Tier 1
// scenario inputs, not claims about authenticated class loadouts.
const configurations = [
  { actorId: 'ally-1', resourceName: 'Focus', resource: 0, exact: true },
  { actorId: 'enemy-1', resourceName: 'Speed Energy', resource: 0, exact: true },
  { actorId: 'ally-2', resourceName: 'Focus', resource: 0, exact: true },
  { actorId: 'ally-1', resourceName: 'Oath', resource: 0, exact: false }
];

function makeRoster(config, variant) {
  return ids.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === config.actorId;
    return {
      id,
      side,
      class: actor ? 'Archer' : 'Paladin',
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
    assumption: 'Tier 1 synthetic R543 actor-bound inventory; class-kit membership and resource name are explicit scenario inputs, not authenticated'
  }));
}
const rootSpecs = configurations.map((config, index) => {
  const seed = 54301 + index;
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
    assert.equal(action.tokenTransition.cost, 5);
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

// The recorded R182 scope is 5v5 only. Reuse the same explicit synthetic
// Focus inventory in 1v1 and require the action to remain quarantined.
const soloRoster = [
  {
    id: 'solo-archer', side: 'ally', class: 'Archer', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Focus',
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
  scenarioId: 'r543-killer-instinct-r182-one-v-one-canary',
  initialStateCluster: 'r543-killer-instinct-r182-one-v-one-canary'
};
const soloManifests = soloRoster.map(unit => manifestFactory({
  actorId: unit.id,
  className: unit.class,
  side: unit.side,
  mode: '1v1',
  ...soloIdentity,
  seed: 54310,
  skillNames: unit.id === 'solo-archer' ? [SKILL] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic unsupported-mode canary; not authenticated'
}));
const solo = provider.decisionRootReceiptFactory({
  roster: soloRoster,
  mode: '1v1',
  sideOrder: ['ally', 'enemy'],
  actorId: 'solo-archer',
  phase: 'action_decision',
  ...soloIdentity,
  seed: 54310,
  offlineActorLoadoutManifests: soloManifests,
  initialCycleEligibleActorIds: soloRoster.map(unit => unit.id)
});
assert.equal(solo.legalActions.filter(action => action.skill.name === SKILL).length, 0);
assert.notEqual(solo.skillDispositionReport.find(row => row.skillName === SKILL).status, 'legal_candidates');

function fighter({ id, side, className, resourceName, resource = 0, poisonTurns = 0,
  critChance = 1, critMultiplier = 1.5, attackCore = 1800, attackEquipment = 360,
  defenseCore = 500, defenseEquipment = 100 }) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000000, hp: 100000000, shield: 0,
    resource, resourceMax: 100, advancedResourceName: resourceName, class: className,
    attackCore, attackEquipment, defenseCore, defenseEquipment,
    critChance, critMultiplier, retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, poisonTurns, tokens: 100, tokensMax: 100, chaosMarks: 0
  });
}
const transition = { gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true };
function resolveAtPoisonState(poisonTurns, resourceName, seed) {
  const attacker = fighter({
    id: 'killer-instinct-archer-' + seed,
    side: 'ally',
    className: 'Archer',
    resourceName,
    resource: 0,
    critChance: 1,
    critMultiplier: 1.5
  });
  const defender = fighter({
    id: 'killer-instinct-target-' + seed,
    side: 'enemy',
    className: 'Paladin',
    resourceName: 'Oath',
    resource: 25,
    poisonTurns,
    critChance: 0
  });
  const result = api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: SKILL },
    eventKey: 'r543-killer-instinct-' + poisonTurns + '-' + seed,
    rng: new api.triggers.RandomStream(seed),
    resourceTransition: transition,
    riderOutcomes: {},
    procConfig: [],
    combatants: [attacker, defender]
  });
  return { attacker, defender, result };
}

// These formula probes hold crit chance at 100%. They test only the
// source-defined critical-damage additions, not a change to proc probability.
for (const row of [
  { poisonTurns: 0, resourceName: 'Focus', expectedMultiplier: 2.5, seed: 54320 },
  { poisonTurns: 1, resourceName: 'Speed Energy', expectedMultiplier: 3.0, seed: 54321 }
]) {
  const { attacker, result } = resolveAtPoisonState(row.poisonTurns, row.resourceName, row.seed);
  assert.equal(result.damage.targetCrit.triggered, true);
  assert.equal(result.damage.evasion.triggered, false);
  assert.ok(result.damage.targetPreCrit > 0);
  assert.equal(result.damage.targetPostCrit,
    Math.floor(result.damage.targetPreCrit * row.expectedMultiplier + 0.5));
  assert.equal(attacker.resource, 25);
  assert.equal(result.resourceEvent.beforeAction, 0);
  assert.equal(result.resourceEvent.after, 25);
  assert.equal(result.resourceEvent.consumedBeforeGain, false);
}

console.log('R543 Killer Instinct audit passed: 15 exact 5v5 Focus/Speed Energy target siblings; Oath and 1v1 quarantined; direct Engine probes isolate +1.0 critical-damage bonus and poisoned-target +0.5 while crit chance is held at 100%; Tier 1 only, no class-to-resource inference');
