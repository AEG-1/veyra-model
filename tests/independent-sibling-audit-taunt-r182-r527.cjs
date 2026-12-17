'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const skillBook = require('../data/skill_book.json');

const SKILL = 'Taunt';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;

assert.equal(skillBook.skills[SKILL].kind, 'atk');
assert.equal(skillBook.skills[SKILL].cost, 10);
assert.ok(skillBook.kits.Paladin.includes(SKILL));
assert.ok(skillBook.kits.Berserker.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames.slice().sort(), ['Oath', 'Rage']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs, 65);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0, consumedBeforeGain: 0, after: 25, max: 100, actionKind: 'attack'
});

const identity = {
  scenarioId: 'r527-taunt-r182-owner-clock',
  initialStateCluster: 'r527-taunt-caster-owned-aura-clock'
};
const rosterIds = [
  ...Array.from({ length: 5 }, (_, i) => 'ally-' + (i + 1)),
  ...Array.from({ length: 5 }, (_, i) => 'enemy-' + (i + 1))
];
const configs = [
  { actorId: 'ally-1', actorClass: 'Paladin', resourceName: 'Oath', resource: 0, exact: true },
  { actorId: 'enemy-1', actorClass: 'Berserker', resourceName: 'Rage', resource: 0, exact: true },
  { actorId: 'ally-3', actorClass: 'Berserker', resourceName: 'Oath', resource: 25, exact: true },
  { actorId: 'ally-1', actorClass: 'Paladin', resourceName: 'Grace', resource: 0, exact: false }
];

function makeRoster(config, variant) {
  return rosterIds.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === config.actorId;
    return {
      id, side, class: actor ? config.actorClass : 'Paladin',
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
    assumption: 'Tier 1 synthetic R527 actor-bound inventory; reference kits are not authenticated current loadouts'
  }));
}
const rootSpecs = configs.map((config, index) => {
  const seed = 52701 + index;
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
assert.equal(cluster.variationReport.skillInventories.varied, true);
assert.equal(cluster.variationReport.advancedResources.varied, true);
assert.equal(cluster.variationReport.actorSides.varied, true);

let exactActionCount = 0;
for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configs[index];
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
    assert.equal(action.turnBonus, 1);
    assert.equal(action.tokenTransition.cost, 10);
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

// R182 does not establish Taunt/Oath readiness for 1v1.
const soloRoster = [
  { id: 'solo-paladin', side: 'ally', class: 'Paladin', position: 1, alive: true, hp: 100, maxHP: 100,
    shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: 'Oath', resource: 0, resourceMax: 100, stunTurns: 0 },
  { id: 'solo-enemy', side: 'enemy', class: 'Paladin', position: 1, alive: true, hp: 100, maxHP: 100,
    shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: 'Oath', resource: 25, resourceMax: 100, stunTurns: 0 }
];
const soloManifests = soloRoster.map(unit => manifestFactory({
  actorId: unit.id, className: unit.class, side: unit.side, mode: '1v1',
  ...identity, seed: 52709,
  skillNames: unit.id === 'solo-paladin' ? [SKILL] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic R527 wrong-mode canary'
}));
const soloReceipt = provider.decisionRootReceiptFactory({
  roster: soloRoster, mode: '1v1', sideOrder: ['ally', 'enemy'],
  actorId: 'solo-paladin', phase: 'action_decision',
  ...identity, seed: 52709,
  offlineActorLoadoutManifests: soloManifests,
  initialCycleEligibleActorIds: soloRoster.map(unit => unit.id)
});
assert.equal(soloReceipt.legalActions.filter(row => row.skill.name === SKILL).length, 0);
assert.notEqual(soloReceipt.skillDispositionReport.find(row => row.skillName === SKILL).status, 'legal_candidates');

function fighter({ id, side, className, hp = 100000, attack = 1500, resourceName = 'Oath', resource = 0, evadeChance = 0 }) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp, shield: 0, resource, resourceMax: 100,
    advancedResourceName: resourceName, class: className,
    attackCore: attack, attackEquipment: Math.round(attack * 0.2),
    defenseCore: 500, defenseEquipment: 100,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance,
    tokens: 100, tokensMax: 100, chaosMarks: 0
  });
}
const rng = seed => new api.triggers.RandomStream(seed);
const transition = { gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true };

// A connected Taunt action applies a caster-owned one-turn aura after the
// action's applier-effect advancement. The fresh flag protects it from the
// casting action's own owner-turn finalizer.
const taunter = fighter({ id: 'taunter', side: 'ally', className: 'Paladin', resourceName: 'Oath' });
const target = fighter({ id: 'taunt-target', side: 'enemy', className: 'Mage', attack: 100 });
const tauntResult = api.engine.resolveAttack({
  attacker: taunter, defender: target, skill: { name: SKILL },
  eventKey: 'r527-taunt-connected', rng: rng(52720),
  resourceTransition: transition, riderOutcomes: {}, procConfig: [],
  combatants: [taunter, target]
});
assert.equal(tauntResult.damage.evasion.triggered, false);
assert.ok(tauntResult.damage.target.dealt > 0);
const aura = tauntResult.riderEvents.find(row => row.effect === 'taunt_aura_applied');
assert.ok(aura);
assert.equal(aura.recipientId, 'taunter');
assert.equal(aura.source, 'Taunt');
assert.equal(aura.turns, 1);
assert.equal(aura.expiryClock, 'caster_owner_action_end_after_full_opposing_turn');
assert.equal(taunter.tauntTurnsRemaining, 1);
assert.equal(taunter.tauntSkipNextOwnerEnd, true);
assert.equal(taunter.tauntSource, 'Taunt');

const castingOwnerEnd = api.effects.advanceOwnerTurn(taunter);
assert.equal(taunter.tauntTurnsRemaining, 1);
assert.equal(taunter.tauntSkipNextOwnerEnd, false);
api.effects.advanceOwnerTurn(target);
assert.equal(taunter.tauntTurnsRemaining, 1);
assert.equal(taunter.tauntSource, 'Taunt');
const nextTaunterOwnerEnd = api.effects.advanceOwnerTurn(taunter);
assert.equal(taunter.tauntTurnsRemaining, 0);
assert.equal(taunter.tauntSource, null);
assert.equal(nextTaunterOwnerEnd && taunter.tauntSkipNextOwnerEnd, false);

// Evaded Taunt does not apply or refresh the caster aura.
const evadedTaunter = fighter({ id: 'evaded-taunter', side: 'ally', className: 'Paladin' });
const evadingAssassin = fighter({
  id: 'taunt-evading-assassin', side: 'enemy', className: 'Assassin', attack: 100, evadeChance: 1
});
const evadedResult = api.engine.resolveAttack({
  attacker: evadedTaunter, defender: evadingAssassin, skill: { name: SKILL },
  eventKey: 'r527-taunt-evaded', rng: rng(52721),
  resourceTransition: transition, riderOutcomes: {}, procConfig: [],
  combatants: [evadedTaunter, evadingAssassin]
});
assert.equal(evadedResult.damage.evasion.triggered, true);
assert.equal(evadedResult.riderEvents.some(row => row.effect === 'taunt_aura_applied'), false);
assert.equal(evadedTaunter.tauntTurnsRemaining, 0);
assert.equal(evadedTaunter.tauntSource, null);

// Stale or malformed caster-clock state is rejected rather than inferred.
assert.throws(() => api.effects.validateTauntState({
  id: 'invalid-taunt-state', tauntTurnsRemaining: 0,
  tauntSkipNextOwnerEnd: true, tauntSource: 'Taunt'
}), /stale Taunt source\/clock state/);
assert.throws(() => api.effects.applyTaunt(
  fighter({ id: 'invalid-taunt-duration', side: 'ally', className: 'Paladin' }),
  { source: 'Taunt', turns: 3 }
), /duration must be one or two owner actions/);


function captureTauntDescriptors(target) {
  const descriptors = {};
  for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
    descriptors[field] = Object.getOwnPropertyDescriptor(target, field);
  }
  return descriptors;
}
function assertTauntTransitionFailure(run, field, reason) {
  let error;
  try { run(); } catch (caught) { error = caught; }
  assert.ok(error, 'Taunt transition must reject a non-committed ' + field + ' update');
  assert.equal(error.code, 'STRATEGY_TAUNT_STATE_INVALID');
  assert.equal(error.field, field);
  assert.equal(error.reason, reason);
  for (const key of ['code', 'field', 'reason']) {
    assert.equal(Object.getOwnPropertyDescriptor(error, key).enumerable, true,
      'Taunt diagnostics retain their established enumerable error shape');
  }
}

// A Proxy that acknowledges a dropped source write cannot make the aura
// application appear successful. All three original descriptors are restored.
{
  const target = fighter({ id: 'taunt-noop-apply-source', side: 'ally', className: 'Paladin' });
  const before = captureTauntDescriptors(target);
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      if (field === 'tauntSource') return true;
      return Reflect.set(inner, field, value, inner);
    }
  });
  assertTauntTransitionFailure(() => api.effects.applyTaunt(proxy),
    'tauntSource', 'write_failure');
  assert.deepEqual(captureTauntDescriptors(target), before);
}

// A later source setter that re-enters and changes an already written clock
// invalidates the complete tuple, even though each local setter acknowledged.
{
  const target = fighter({ id: 'taunt-cross-field-apply', side: 'ally', className: 'Paladin' });
  const before = captureTauntDescriptors(target);
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      const accepted = Reflect.set(inner, field, value, inner);
      if (accepted && field === 'tauntSource') Reflect.set(inner, 'tauntTurnsRemaining', 0, inner);
      return accepted;
    }
  });
  assertTauntTransitionFailure(() => api.effects.applyTaunt(proxy),
    'tauntTurnsRemaining', 'write_failure');
  assert.deepEqual(captureTauntDescriptors(target), before,
    'cross-field reentrancy must roll back every original Taunt descriptor');
}

// The final owner-end expiry is one tuple transition: a dropped source clear
// must also restore the counter to its still-active pre-expiry value.
{
  const target = fighter({ id: 'taunt-noop-expiry-source', side: 'ally', className: 'Paladin' });
  api.effects.applyTaunt(target);
  target.tauntSkipNextOwnerEnd = false;
  const before = captureTauntDescriptors(target);
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      if (field === 'tauntSource' && value === null) return true;
      return Reflect.set(inner, field, value, inner);
    }
  });
  assertTauntTransitionFailure(() => api.effects.advanceOwnerTurn(proxy),
    'tauntSource', 'write_failure');
  assert.deepEqual(captureTauntDescriptors(target), before,
    'failed final expiry must restore both the clock and source');
}

// The fresh-cast skip guard is also a verified tuple write, not a bare latch
// assignment that can be silently swallowed at the first owner end.
{
  const target = fighter({ id: 'taunt-noop-fresh-skip', side: 'ally', className: 'Paladin' });
  api.effects.applyTaunt(target);
  const before = captureTauntDescriptors(target);
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      if (field === 'tauntSkipNextOwnerEnd' && value === false) return true;
      return Reflect.set(inner, field, value, inner);
    }
  });
  assertTauntTransitionFailure(() => api.effects.advanceOwnerTurn(proxy),
    'tauntSkipNextOwnerEnd', 'write_failure');
  assert.deepEqual(captureTauntDescriptors(target), before,
    'failed fresh-cast skip consumption must preserve the aura and its latch');
}

// A rollback trap can mutate a field after an earlier descriptor has been
// restored. The writer must report rollback_failure instead of claiming an
// atomic transition that left a different source behind.
{
  const target = fighter({ id: 'taunt-rollback-side-effect', side: 'ally', className: 'Paladin' });
  const before = captureTauntDescriptors(target);
  const proxy = new Proxy(target, {
    set(inner, field, value) {
      if (field === 'tauntSource') return true;
      return Reflect.set(inner, field, value, inner);
    },
    defineProperty(inner, field, descriptor) {
      const restored = Reflect.defineProperty(inner, field, descriptor);
      if (restored && field === 'tauntTurnsRemaining' && descriptor.value === 0) {
        const sourceDescriptor = Object.getOwnPropertyDescriptor(inner, 'tauntSource');
        Reflect.defineProperty(inner, 'tauntSource', { ...sourceDescriptor, value: 'Observed' });
      }
      return restored;
    }
  });
  assertTauntTransitionFailure(() => api.effects.applyTaunt(proxy),
    'tauntSource', 'rollback_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'tauntTurnsRemaining'),
    before.tauntTurnsRemaining);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'tauntSkipNextOwnerEnd'),
    before.tauntSkipNextOwnerEnd);
  assert.equal(target.tauntSource, 'Observed',
    'the deliberate rollback trap mutation remains visible as a failed rollback');
}

console.log('R527 Taunt R182 audit passed: 15 exact 5v5 Oath/Rage candidates; Grace and 1v1 quarantined; connected Taunt applies a caster-owned one-action aura with fresh-cast skip guard; it survives the opposing owner turn and expires at the caster next owner end; evaded Taunt and malformed clocks fail closed; no forced target redirection claim; Tier 1 only');
