'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const skillBook = require('../data/skill_book.json');

const SKILL = 'Radiant Guard';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;

assert.equal(skillBook.skills[SKILL].kind, 'atk');
assert.equal(skillBook.skills[SKILL].cost, 8);
assert.ok(skillBook.kits.Paladin.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames, ['Oath']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 9);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0, consumedBeforeGain: 0, after: 25, max: 100, actionKind: 'attack'
});

const identity = {
  scenarioId: 'r526-radiant-guard-r182',
  initialStateCluster: 'r526-paladin-oath-fixed-reduction-and-optional-shield'
};
const rosterIds = [
  ...Array.from({ length: 5 }, (_, i) => 'ally-' + (i + 1)),
  ...Array.from({ length: 5 }, (_, i) => 'enemy-' + (i + 1))
];
const configurations = [
  { actorId: 'ally-1', resourceName: 'Oath', resource: 0, exact: true },
  { actorId: 'enemy-1', resourceName: 'Oath', resource: 0, exact: true },
  { actorId: 'ally-3', resourceName: 'Oath', resource: 0, exact: true },
  { actorId: 'ally-1', resourceName: 'Grace', resource: 0, exact: false }
];

function makeRoster(config, variant) {
  return rosterIds.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === config.actorId;
    return {
      id, side, class: actor ? 'Paladin' : 'Paladin',
      position: Number(id.slice(-1)) + (variant % 2),
      alive: true, hp: 100 - variant * 2 - (side === 'enemy' ? index % 5 : 0),
      maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
      advancedResourceName: actor ? config.resourceName : 'Oath',
      resource: actor ? config.resource : 25, resourceMax: 100, stunTurns: 0
    };
  });
}
function makeManifests(roster, actorId, seed, mode) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id, className: unit.class, side: unit.side, mode,
    ...identity, seed,
    skillNames: unit.id === actorId ? [SKILL] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R526 actor-bound inventory; Paladin kit membership is reference-only and not an authenticated game loadout'
  }));
}
const rootSpecs = configurations.map((config, index) => {
  const seed = 52601 + index;
  const roster = makeRoster(config, index);
  return {
    seed, actorId: config.actorId, phase: 'action_decision', roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: roster.map(unit => unit.id),
    offlineActorLoadoutManifests: makeManifests(roster, config.actorId, seed, '5v5')
  };
});
const cluster = clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '5v5', rootSpecs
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
assert.equal(cluster.variationReport.advancedResources.varied, true);
assert.equal(cluster.variationReport.positions.varied, true);
assert.equal(cluster.variationReport.hitPoints.varied, true);

let exactActionCount = 0;
for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configurations[index];
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  const actor = spec.roster.find(unit => String(unit.id) === String(config.actorId));
  const enemyIds = spec.roster.filter(unit =>
    unit.side !== actor.side && unit.alive === true && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const actions = receipt.legalActions.filter(row => row.skill.name === SKILL);
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === SKILL);
  if (!config.exact) {
    assert.equal(actions.length, 0);
    assert.ok(disposition);
    assert.notEqual(disposition.status, 'legal_candidates');
    assert.ok(['unknown_availability_gate', 'action_envelope_input_unknown'].includes(disposition.reasonCode));
    continue;
  }
  assert.ok(disposition);
  assert.equal(disposition.status, 'legal_candidates');
  assert.equal(disposition.legalActionCount, 5);
  assert.equal(disposition.targetCandidateCount, 5);
  assert.equal(actions.length, 5);
  assert.deepEqual(actions.map(action => String(action.targetId)).sort(), enemyIds);
  for (const action of actions) {
    assert.deepEqual(action.targetIds, []);
    assert.deepEqual(action.riderOutcomes, {
      radiantGuardReduction: { recipientId: String(actor.id), reductionPct: 30 }
    });
    assert.equal(Object.prototype.hasOwnProperty.call(action.riderOutcomes, 'radiantGuardShield'), false);
    assert.equal(action.turnBonus, 1);
    assert.equal(action.tokenTransition.cost, 8);
    assert.deepEqual(action.resourceTransition, {
      gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
    });
    assert.equal(action.procCatalogComplete, true);
    assert.deepEqual(action.procConfig, []);
    assert.equal(action.legalityEvidence.availabilityGates.resourceReadiness.status, 'not_applicable');
    assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(), enemyIds);
    assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length, 10);
  }
  exactActionCount += actions.length;
}
assert.equal(exactActionCount, 15);

// R182 is 5v5-only; there is no Radiant Guard/Oath 1v1 exception.
const soloRoster = [
  { id: 'solo-paladin', side: 'ally', class: 'Paladin', position: 1, alive: true, hp: 100, maxHP: 100,
    shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: 'Oath', resource: 0, resourceMax: 100, stunTurns: 0 },
  { id: 'solo-enemy', side: 'enemy', class: 'Paladin', position: 1, alive: true, hp: 100, maxHP: 100,
    shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: 'Oath', resource: 25, resourceMax: 100, stunTurns: 0 }
];
const soloManifests = soloRoster.map(unit => manifestFactory({
  actorId: unit.id, className: unit.class, side: unit.side, mode: '1v1',
  ...identity, seed: 52609,
  skillNames: unit.id === 'solo-paladin' ? [SKILL] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic R526 wrong-mode canary'
}));
const soloReceipt = provider.decisionRootReceiptFactory({
  roster: soloRoster, mode: '1v1', sideOrder: ['ally', 'enemy'],
  actorId: 'solo-paladin', phase: 'action_decision',
  ...identity, seed: 52609, offlineActorLoadoutManifests: soloManifests,
  initialCycleEligibleActorIds: soloRoster.map(unit => unit.id)
});
assert.equal(soloReceipt.legalActions.filter(row => row.skill.name === SKILL).length, 0);
assert.notEqual(soloReceipt.skillDispositionReport.find(row => row.skillName === SKILL).status, 'legal_candidates');

function fighter({ id, side, className, hp = 100000, attack = 1500, defense = 500, resourceName = 'Oath', resource = 0 }) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp, shield: 0, resource, resourceMax: 100,
    advancedResourceName: resourceName, class: className,
    attackCore: attack, attackEquipment: Math.round(attack * 0.2),
    defenseCore: defense, defenseEquipment: Math.round(defense * 0.2),
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0,
    tokens: 100, tokensMax: 100, chaosMarks: 0
  });
}
const rng = seed => new api.triggers.RandomStream(seed);
const transition = { gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true };
const fixedReduction = {
  radiantGuardReduction: { recipientId: 'guard-paladin', reductionPct: 30 }
};

// The base Radiant Guard action emits the fixed reduction only; it never
// silently includes the optional shield outcome.
const guardPaladin = fighter({ id: 'guard-paladin', side: 'ally', className: 'Paladin' });
const firstEnemy = fighter({ id: 'first-enemy', side: 'enemy', className: 'Mage', attack: 100 });
const fixedResult = api.engine.resolveAttack({
  attacker: guardPaladin, defender: firstEnemy, skill: { name: SKILL },
  eventKey: 'r526-fixed-reduction', rng: rng(52620),
  resourceTransition: transition, riderOutcomes: fixedReduction,
  procConfig: [], combatants: [guardPaladin, firstEnemy]
});
assert.equal(fixedResult.damage.evasion.triggered, false);
assert.ok(fixedResult.damage.target.dealt > 0);
const reductionEvent = fixedResult.riderEvents.find(row => row.effect === 'radiant_guard_incoming_reduction');
assert.ok(reductionEvent);
assert.equal(reductionEvent.recipientId, 'guard-paladin');
assert.equal(reductionEvent.reductionPct, 30);
assert.equal(reductionEvent.ownerActions, 1);
assert.equal(api.effects.activeModifier(guardPaladin, 'damage_taken'), 0.70);
assert.equal(guardPaladin.shield, 0);
assert.equal(guardPaladin.radiantGuardShieldLayer, null);
assert.equal(guardPaladin.resource, 25);

// The fixed modifier stays active through the opponent action and is consumed
// at the start of the Paladin's next owner action.
const guardedTarget = structuredClone(guardPaladin);
const incomingMage = fighter({ id: 'incoming-mage', side: 'enemy', className: 'Mage', attack: 1500 });
const guardedExchange = api.engine.resolveAttack({
  attacker: incomingMage, defender: guardedTarget, skill: { name: 'Slash' },
  eventKey: 'r526-incoming-with-guard', rng: rng(52621),
  combatants: [incomingMage, guardedTarget], riderOutcomes: {}
});
const baselineMage = fighter({ id: 'incoming-mage', side: 'enemy', className: 'Mage', attack: 1500 });
const baselineTarget = structuredClone(guardedTarget);
baselineTarget.effects = [];
const baselineExchange = api.engine.resolveAttack({
  attacker: baselineMage, defender: baselineTarget, skill: { name: 'Slash' },
  eventKey: 'r526-incoming-baseline', rng: rng(52621),
  combatants: [baselineMage, baselineTarget], riderOutcomes: {}
});
assert.equal(api.effects.activeModifier(guardedTarget, 'damage_taken'), 0.70);
assert.ok(guardedExchange.damage.target.dealt < baselineExchange.damage.target.dealt);
api.effects.advanceApplierAction([guardedTarget], guardedTarget.id);
assert.equal(api.effects.activeModifier(guardedTarget, 'damage_taken'), 1);

// The optional 12% self-shield is a separate explicit connected-hit outcome.
const shieldPaladin = fighter({ id: 'shield-paladin', side: 'ally', className: 'Paladin' });
const shieldTarget = fighter({ id: 'shield-target', side: 'enemy', className: 'Mage', attack: 100 });
const shieldResult = api.engine.resolveAttack({
  attacker: shieldPaladin, defender: shieldTarget, skill: { name: SKILL },
  eventKey: 'r526-optional-shield', rng: rng(52622),
  resourceTransition: transition,
  riderOutcomes: {
    radiantGuardReduction: { recipientId: 'shield-paladin', reductionPct: 30 },
    radiantGuardShield: { recipientId: 'shield-paladin' }
  },
  procConfig: [], combatants: [shieldPaladin, shieldTarget]
});
assert.equal(shieldResult.damage.evasion.triggered, false);
assert.ok(shieldResult.damage.target.dealt > 0 || shieldResult.damage.target.blocked > 0);
assert.ok(shieldPaladin.hp > shieldResult.damage.retaliationPostCrit);
assert.equal(shieldPaladin.shield, api.effects.radiantGuardShieldAmount(shieldPaladin.maxHP));
assert.equal(shieldPaladin.radiantGuardShieldLayer.rate, 0.12);
assert.equal(shieldPaladin.radiantGuardShieldLayer.expiryClock, 'recipient_owner_turn_start');
const expired = api.effects.expireRadiantGuardShieldAtOwnerTurnStart(shieldPaladin);
assert.equal(expired.expired, true);
assert.equal(expired.shieldAfter, 0);
assert.equal(shieldPaladin.radiantGuardShieldLayer, null);

// An evaded attack cannot grant the optional connected-hit shield.
const evadePaladin = fighter({ id: 'evade-paladin', side: 'ally', className: 'Paladin' });
const evadingAssassin = fighter({ id: 'evading-assassin', side: 'enemy', className: 'Assassin', attack: 100 });
evadingAssassin.evadeChance = 1;
assert.throws(() => api.engine.resolveAttack({
  attacker: evadePaladin, defender: evadingAssassin, skill: { name: SKILL },
  eventKey: 'r526-evaded-optional-shield', rng: rng(52623),
  resourceTransition: transition,
  riderOutcomes: {
    radiantGuardReduction: { recipientId: 'evade-paladin', reductionPct: 30 },
    radiantGuardShield: { recipientId: 'evade-paladin' }
  },
  procConfig: [], combatants: [evadePaladin, evadingAssassin]
}), error => error.code === 'STRATEGY_SUPPORT_SHIELD_OUTCOME_UNRESOLVED');
assert.equal(evadePaladin.shield, 0);
assert.equal(evadePaladin.radiantGuardShieldLayer, null);

// Reduction attribution and percentage are identity-bound to the acting Paladin.
const wrongOwner = fighter({ id: 'wrong-owner-paladin', side: 'ally', className: 'Paladin' });
const wrongOwnerEnemy = fighter({ id: 'wrong-owner-enemy', side: 'enemy', className: 'Mage', attack: 100 });
assert.throws(() => api.engine.resolveAttack({
  attacker: wrongOwner, defender: wrongOwnerEnemy, skill: { name: SKILL },
  eventKey: 'r526-wrong-reduction-owner', rng: rng(52624),
  resourceTransition: transition,
  riderOutcomes: {
    radiantGuardReduction: { recipientId: 'someone-else', reductionPct: 30 }
  },
  combatants: [wrongOwner, wrongOwnerEnemy]
}), error => error.code === 'STRATEGY_RADIANT_GUARD_REDUCTION_OUTCOME_UNRESOLVED');

console.log('R526 Radiant Guard R182/R447 audit passed: 15 exact 5v5 Oath candidates; Grace and 1v1 quarantined; fixed 30% self reduction expires at next owner action; optional 12% shield requires connected hit/survival and is a separate outcome; evaded optional shield and wrong reduction owner fail closed; Tier 1 only');
