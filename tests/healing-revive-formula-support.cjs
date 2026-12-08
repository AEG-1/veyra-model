'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R246 = require('../runtime/adapters/live_combat_stat_observation_research246.js');

const HISTORICAL_HEAL_REVIVE_FIELDS = [
  'actor_cleric_passive_heal',
  'actual_healed',
  'heal_amount',
  'heal_rate',
  'healed',
  'healing_reduction',
  'max_hp_rate',
  'raw_heal',
  'recipient_max_hp',
  'revive_hp',
  'revive_rate',
  'source_max_hp',
  'target_hp_max'
];

function makePayload(formula, kind = 'attack') {
  return {
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: 1,
    new_logs: [{
      id: 1,
      datetime: 'synthetic-clock-unverified',
      details: {
        kind,
        formula,
        actor: { key: 'synthetic-actor', side: 'ally', name: 'actor' },
        target: { key: 'synthetic-target', side: 'enemy', name: 'target' },
        skill: { name: 'Synthetic healing/revive probe' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' }, '2': { key: 'synthetic-enemy' } } }
    }
  };
}

function makeCombatant(id, side, { hp = 1000, maxHP = 1000, tokens = 100, shield = 0, className = 'Cleric' } = {}) {
  return api.effects.makeCombatant({
    id,
    side,
    class: className,
    hp,
    maxHP,
    tokens,
    tokensMax: 100,
    shield
  });
}

function tokenTransition(cost) {
  return {
    cost,
    gain: 25,
    max: 100,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  };
}

function baseAction({ actorId, targetId, name, kind, cost }) {
  return {
    actorId,
    targetId,
    skill: { name, kind, cost, ultimate: false },
    tokenTransition: tokenTransition(cost),
    resourceTransition: null,
    resourceTransitionDeclared: true,
    turnBonus: 1,
    turnBonusDeclared: true
  };
}

function execute(roster, action, seed) {
  const transition = api.nativeTransition.createNativeActionTransition();
  return transition(roster, action, {
    rng: new api.triggers.RandomStream(seed),
    eventKey: 'heal-revive-support-contract:' + seed
  });
}

async function main() {
  // All 13 candidate fields stay in the R246 raw formula snapshot. None is
  // promoted into attack/defense/exchange/resolution semantics by name alone.
  const formula = {
    actor_cleric_passive_heal: 0,
    actual_healed: 55,
    heal_amount: 65,
    heal_rate: 0.05,
    healed: 45,
    healing_reduction: 0.5,
    max_hp_rate: 0.10,
    raw_heal: 50,
    recipient_max_hp: 1000,
    revive_hp: 100,
    revive_rate: 0.10,
    source_max_hp: 800,
    target_hp_max: 900
  };
  assert.deepEqual(Object.keys(formula), HISTORICAL_HEAL_REVIVE_FIELDS);
  const payload = makePayload(formula);
  const before = structuredClone(payload);
  const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
  assert.equal(batch.attackObservations.length, 1);
  const observation = batch.attackObservations[0];
  assert.deepEqual(observation.rawFormula, formula);
  assert.deepEqual(observation.formulaFieldsPresent, HISTORICAL_HEAL_REVIVE_FIELDS);
  assert.deepEqual(observation.actorCombatStats, { attack: {}, defense: {} });
  assert.deepEqual(observation.targetCombatStats, { attack: {}, defense: {} });
  assert.deepEqual(observation.exchange, {});
  assert.deepEqual(observation.resolution, {});
  assert.deepEqual(payload, before, 'R246 observation must not mutate the source formula');

  // Missing fields stay absent; supplied zero and null remain distinct.
  const partialFormula = {
    actor_cleric_passive_heal: 0,
    actual_healed: null,
    healed: 0,
    revive_rate: 0
  };
  const partial = R246.extractLiveCombatStatObservationsResearch246(
    makePayload(partialFormula)
  ).attackObservations[0];
  assert.deepEqual(partial.rawFormula, partialFormula);
  assert.deepEqual(partial.formulaFieldsPresent, Object.keys(partialFormula));
  assert.equal(Object.prototype.hasOwnProperty.call(partial.rawFormula, 'heal_rate'), false);
  assert.equal(partial.rawFormula.actual_healed, null);
  assert.equal(partial.rawFormula.healed, 0);

  const nonAttack = R246.extractLiveCombatStatObservationsResearch246(
    makePayload(formula, 'status')
  );
  assert.equal(nonAttack.attackObservations.length, 0);
  assert.equal(nonAttack.logRows[0].hasFormula, true);
  assert.equal(nonAttack.logRows[0].rawDetails.formula.heal_rate, 0.05);

  // Current native Heal resolver consumes the canonical 5% skill rate and a
  // caller-supplied complete pre-Poison multiplier. This is a model contract,
  // not proof that any historical row used the same source fields.
  const healActor = makeCombatant('heal-actor', 'ally', { className: 'Cleric' });
  const healTarget = makeCombatant('heal-target', 'ally', { hp: 200, className: 'Paladin' });
  const healRoster = [healActor, healTarget];
  const healAction = baseAction({
    actorId: healActor.id, targetId: healTarget.id, name: 'Heal', kind: 'heal', cost: 5
  });
  healAction.skill.healRate = 0.05;
  healAction.healMultiplier = 1.3;
  healAction.healMultiplierComplete = true;
  healAction.healMultiplierStage = 'pre_poison';
  const healed = execute(healRoster, healAction, 61001);
  const healedTarget = healed.afterState.find(unit => unit.id === 'heal-target');
  assert.equal(healedTarget.hp, 265);
  assert.equal(healedTarget.alive, true);
  assert.equal(healed.uncertainty.length, 0);
  assert.equal(healed.afterState.find(unit => unit.id === 'heal-actor').tokens, 100);

  // Recipient-side Poison is applied after the complete pre-Poison multiplier.
  const poisonedActor = makeCombatant('poisoned-heal-actor', 'ally', { className: 'Cleric' });
  const poisonedTarget = makeCombatant('poisoned-heal-target', 'ally', { hp: 200, className: 'Paladin' });
  poisonedTarget.poisonTurns = 1;
  const poisonedAction = baseAction({
    actorId: poisonedActor.id, targetId: poisonedTarget.id, name: 'Heal', kind: 'heal', cost: 5
  });
  Object.assign(poisonedAction.skill, { healRate: 0.05 });
  Object.assign(poisonedAction, {
    healMultiplier: 1.3,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison'
  });
  const poisonedResult = execute([poisonedActor, poisonedTarget], poisonedAction, 61002);
  assert.equal(poisonedResult.afterState.find(unit => unit.id === poisonedTarget.id).hp, 233,
    'Math.round(Math.round(1000 * 0.05 * 1.3) * 0.5) is 33');

  // Missing state-derived multiplier fails closed before the caller's roster
  // is committed; no neutral multiplier is silently substituted.
  const blockedActor = makeCombatant('blocked-heal-actor', 'ally', { className: 'Cleric' });
  const blockedTarget = makeCombatant('blocked-heal-target', 'ally', { hp: 200, className: 'Paladin' });
  const blockedRoster = [blockedActor, blockedTarget];
  const blockedAction = baseAction({
    actorId: blockedActor.id, targetId: blockedTarget.id, name: 'Heal', kind: 'heal', cost: 5
  });
  blockedAction.skill.healRate = 0.05;
  assert.throws(
    () => execute(blockedRoster, blockedAction, 61003),
    error => error.code === 'STRATEGY_HEAL_MULTIPLIER_INCOMPLETE'
  );
  assert.equal(blockedTarget.hp, 200);
  assert.equal(blockedActor.tokens, 100);

  // Generic healing and event-time applied healing are distinct entry points:
  // the former applies current status reductions; the latter takes an explicit
  // already-applied amount and must not multiply it a second time.
  const genericTarget = makeCombatant('generic-heal-target', 'ally', { hp: 200 });
  genericTarget.poisonTurns = 1;
  genericTarget.miracleThreadHealCut = 1;
  const genericHeal = api.effects.applyHeal(genericTarget, 100, { source: 'synthetic-generic-heal' });
  assert.equal(genericHeal.input, 100);
  assert.equal(genericHeal.healed, 25);
  const loggedTarget = makeCombatant('logged-heal-target', 'ally', { hp: 200 });
  loggedTarget.poisonTurns = 1;
  const loggedHeal = api.effects.applyLoggedHeal(loggedTarget, {
    healed: 40,
    source: 'synthetic-applied-heal'
  });
  assert.equal(loggedHeal.input, 40);
  assert.equal(loggedHeal.healed, 40);
  assert.equal(loggedHeal.observedAppliedAmount, true);

  // The native Revive resolver uses a fixed 10% max-HP restoration and 10%
  // shield, with one recipient-owner-turn shield clock. Historical field names
  // remain candidates, not proven aliases to these outputs.
  const reviveActor = makeCombatant('revive-actor', 'ally', { className: 'Cleric' });
  const reviveTarget = makeCombatant('revive-target', 'ally', { hp: 0, className: 'Paladin' });
  const reviveAction = baseAction({
    actorId: reviveActor.id, targetId: reviveTarget.id, name: 'Revive', kind: 'revive', cost: 10
  });
  Object.assign(reviveAction, {
    expiryClock: 'recipient_owner_turn',
    hpRate: 0.10,
    shieldRate: 0.10,
    durationFullTurns: 1
  });
  const revived = execute([reviveActor, reviveTarget], reviveAction, 61004);
  const revivedTarget = revived.afterState.find(unit => unit.id === reviveTarget.id);
  assert.equal(revivedTarget.hp, 100);
  assert.equal(revivedTarget.shield, 100);
  assert.equal(revivedTarget.alive, true);
  assert.equal(revivedTarget.reviveShieldTurns, 1);
  assert.equal(revived.uncertainty.length, 0);

  const shieldedActor = makeCombatant('shielded-revive-actor', 'ally', { className: 'Cleric' });
  const shieldedTarget = makeCombatant('shielded-revive-target', 'ally', { hp: 0, shield: 10 });
  const shieldedRoster = [shieldedActor, shieldedTarget];
  const shieldedAction = baseAction({
    actorId: shieldedActor.id, targetId: shieldedTarget.id, name: 'Revive', kind: 'revive', cost: 10
  });
  Object.assign(shieldedAction, {
    expiryClock: 'recipient_owner_turn',
    hpRate: 0.10,
    shieldRate: 0.10,
    durationFullTurns: 1
  });
  assert.throws(
    () => execute(shieldedRoster, shieldedAction, 61005),
    error => error.code === 'STRATEGY_REVIVE_PREEXISTING_SHIELD_UNRESOLVED'
  );
  assert.equal(shieldedTarget.hp, 0);
  assert.equal(shieldedTarget.shield, 10);
  assert.equal(shieldedActor.tokens, 100);

  console.log('Healing/revive formula support contract passed: 13 raw-only fields preserved; native Heal/Revive resolver boundaries, status reductions, explicit multiplier and shield fail-closed behavior verified');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
