'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
global.__require = id => require(path.resolve(ROOT, id));

const R246 = require('../runtime/adapters/live_combat_stat_observation_research246.js');
const effects = require('../src/core/effects.js');
const { createCaptureBackedActionResolvers } = require('../src/core/native_transition.js');

const HEAL_FORMULA = {
  actor_cleric_passive_heal: 0,
  actual_healed: 64,
  heal_amount: 65,
  heal_rate: 0.05,
  healed: 64,
  healing_reduction: 0.5,
  max_hp_rate: 0.05,
  raw_heal: 65,
  recipient_max_hp: 1000,
  source_max_hp: 1200,
  target_hp_max: 1000
};
const REVIVE_FORMULA = {
  revive_hp: 100,
  revive_rate: 0.10,
  recipient_max_hp: 1000,
  source_max_hp: 1200,
  target_hp_max: 1000,
  max_hp_rate: 0.10
};

function sourcePayload() {
  return {
    ok: true,
    season_match: { id: 88001 },
    match: { turn_no: 12, ended: false },
    last_log_id: 2,
    new_logs: [
      {
        id: 1,
        datetime: null,
        details: {
          kind: 'heal',
          actor: { key: 'ally-cleric', side: 'ally', name: null },
          target: { key: 'ally-recipient', side: 'ally', name: null },
          skill: { id: 'heal', name: 'Heal', cost: 5 },
          formula: { ...HEAL_FORMULA }
        }
      },
      {
        id: 2,
        datetime: null,
        details: {
          kind: 'revive',
          actor: { key: 'ally-cleric', side: 'ally', name: null },
          target: { key: 'ally-fallen', side: 'ally', name: null },
          skill: { id: 'revive', name: 'Revive', cost: 10 },
          formula: { ...REVIVE_FORMULA }
        }
      }
    ],
    teams: {
      ally: {
        players_by_num: {
          '1': { key: 'ally-cleric' },
          '2': { key: 'ally-recipient' },
          '3': { key: 'ally-fallen' }
        }
      },
      enemy: { players_by_num: { '1': { key: 'enemy-unit' } } }
    }
  };
}

function combatant({ id, side = 'ally', className = 'Cleric', hp = 1000, maxHP = 1000, ...rest }) {
  return effects.makeCombatant({
    id, side, class: className, hp, maxHP,
    tokens: 100, tokensMax: 100,
    ...rest
  });
}

function healAction(target, overrides = {}) {
  const skill = require('../src/core/skill_rules.js').getSkill('Heal');
  return {
    skill: {
      name: 'Heal',
      kind: skill.kind,
      cost: skill.cost,
      ultimate: skill.ultimate,
      healRate: skill.healRate
    },
    targetId: target.id,
    targetIds: [],
    tokenTransition: { cost: 5 },
    resourceTransition: null,
    healMultiplier: 1.30,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    ...overrides
  };
}

function reviveAction(target, overrides = {}) {
  return {
    skill: { name: 'Revive', kind: 'heal', cost: 10, ultimate: false },
    targetId: target.id,
    tokenTransition: { cost: 10 },
    resourceTransition: null,
    expiryClock: 'recipient_owner_turn',
    hpRate: 0.10,
    shieldRate: 0.10,
    durationFullTurns: 1,
    ...overrides
  };
}

// R246 deliberately treats heal/revive logs as support observations, not
// attack-resolution projections. All formula fields remain raw event data.
{
  const payload = sourcePayload();
  const before = structuredClone(payload);
  const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
  assert.equal(batch.attackObservations.length, 0);
  assert.equal(batch.effectObservations.length, 0);
  assert.equal(batch.resourceObservations.length, 0);
  assert.equal(batch.supportObservations.length, 2);
  assert.deepEqual(batch.supportObservations.map(row => row.kind), ['heal', 'revive']);
  assert.deepEqual(batch.supportObservations[0].formula, HEAL_FORMULA);
  assert.deepEqual(batch.supportObservations[1].formula, REVIVE_FORMULA);
  assert.deepEqual(batch.supportObservations[0].rawDetails.formula, HEAL_FORMULA);
  assert.deepEqual(batch.supportObservations[1].rawDetails.formula, REVIVE_FORMULA);
  assert.deepEqual(batch.supportObservations[0].actor, {
    key: 'ally-cleric', name: null, side: 'ally'
  });
  assert.deepEqual(batch.supportObservations[0].target, {
    key: 'ally-recipient', name: null, side: 'ally'
  });
  assert.equal(batch.supportObservations[0].temporalScope,
    'event_outcome_raw_detail_requires_type_specific_projection');
  assert.deepEqual(payload, before, 'R246 must not mutate heal/revive source events');
}

// The captured native Heal resolver requires the complete pre-poison multiplier
// and uses the canonical skill-book rate. It never assumes a neutral multiplier.
{
  const resolvers = createCaptureBackedActionResolvers();
  const actor = combatant({ id: 'healer', className: 'Cleric' });
  const cleanTarget = combatant({
    id: 'clean-recipient', hp: 500, poisonTurns: 0, miracleThreadHealCut: 0
  });
  const state = [actor, cleanTarget];
  const result = resolvers.Heal({
    state,
    action: healAction(cleanTarget),
    actor,
    target: cleanTarget
  });
  assert.equal(result.heal.rate, 0.05);
  assert.equal(result.heal.rawHeal, 50);
  assert.equal(result.heal.amplifiedHeal, 65);
  assert.equal(result.heal.afterPoison, 65);
  assert.equal(result.heal.appliedInput, 65);
  assert.equal(result.heal.healed, 65);
  assert.equal(cleanTarget.hp, 565);

  const poisonedTarget = combatant({
    id: 'poisoned-recipient',
    hp: 500,
    poisonTurns: 1,
    miracleThreadHealCut: 1
  });
  const poisoned = resolvers.Heal({
    state: [actor, poisonedTarget],
    action: healAction(poisonedTarget),
    actor,
    target: poisonedTarget
  });
  assert.equal(poisoned.heal.rawHeal, 50);
  assert.equal(poisoned.heal.amplifiedHeal, 65);
  assert.equal(poisoned.heal.afterPoison, 33);
  assert.equal(poisoned.heal.appliedInput, 17);
  assert.equal(poisoned.heal.healed, 17);
  assert.equal(poisonedTarget.hp, 517);

  const blockedTarget = combatant({ id: 'blocked-recipient', hp: 500 });
  const before = structuredClone(blockedTarget);
  assert.throws(() => resolvers.Heal({
    state: [actor, blockedTarget],
    action: healAction(blockedTarget, { healMultiplierComplete: false }),
    actor,
    target: blockedTarget
  }), error => error && error.code === 'STRATEGY_HEAL_MULTIPLIER_INCOMPLETE');
  assert.deepEqual(blockedTarget, before,
    'an incomplete heal multiplier must fail before mutating recipient HP');
}

// Event-time applied amounts are consumed as already reduced results. A second
// generic heal operation is not allowed to infer/apply the same reductions.
{
  const poisonedTarget = combatant({
    id: 'logged-heal-recipient',
    hp: 500,
    poisonTurns: 3,
    miracleThreadHealCut: 1
  });
  const logged = effects.applyLoggedHeal(poisonedTarget, {
    healed: 17,
    source: 'synthetic already-applied event'
  });
  assert.equal(logged.healed, 17);
  assert.equal(poisonedTarget.hp, 517);
}

// Revive's current native resolver is a separate bounded contract: same-side
// defeated target, explicit recipient-owner-turn shield clock, captured rates,
// and token cost. Existing shields remain a fail-closed precondition.
{
  const resolvers = createCaptureBackedActionResolvers();
  const actor = combatant({ id: 'reviver', className: 'Cleric' });
  const fallen = combatant({
    id: 'fallen-ally', className: 'Warrior', hp: 0, shield: 0
  });
  const result = resolvers.Revive({
    state: [actor, fallen],
    action: reviveAction(fallen),
    actor,
    target: fallen
  });
  assert.equal(result.revive.revived, true);
  assert.equal(result.revive.hpAdded, 100);
  assert.equal(result.revive.shieldAdded, 100);
  assert.equal(result.revive.hpRate, 0.10);
  assert.equal(result.revive.shieldRate, 0.10);
  assert.equal(result.revive.shieldDurationFullTurns, 1);
  assert.equal(result.revive.expiryClock, 'recipient_owner_turn');
  assert.equal(fallen.hp, 100);
  assert.equal(fallen.shield, 100);
  assert.equal(fallen.reviveShieldTurns, 1);
  assert.equal(fallen.alive, true);

  const shieldedFallen = combatant({
    id: 'shielded-fallen', className: 'Warrior', hp: 0, shield: 1
  });
  const before = structuredClone(shieldedFallen);
  assert.throws(() => resolvers.Revive({
    state: [actor, shieldedFallen],
    action: reviveAction(shieldedFallen),
    actor,
    target: shieldedFallen
  }), error => error && error.code === 'STRATEGY_REVIVE_PREEXISTING_SHIELD_UNRESOLVED');
  assert.deepEqual(shieldedFallen, before,
    'Revive must not overwrite an existing unresolved shield layer');
}

// The Cleric passive helper exists in effects.js, but is not called by the
// current Engine/native action transition. Pin its narrow direct helper behavior
// without claiming that the historical all-zero actor field fired.
{
  const defender = combatant({ id: 'cleric-defender', side: 'ally', hp: 500, className: 'Cleric' });
  const attacker = combatant({ id: 'paladin-attacker', side: 'enemy', className: 'Paladin' });
  const passive = effects.clericPassive(defender, attacker, {
    mirror: false,
    incomingDamage: 100
  });
  assert.equal(passive.healed, 15);
  assert.equal(defender.hp, 515);

  const mirrorDefender = combatant({ id: 'mirror-cleric', side: 'ally', hp: 500, className: 'Cleric' });
  assert.equal(effects.clericPassive(mirrorDefender, attacker, {
    mirror: true,
    incomingDamage: 100
  }), null);
  assert.equal(mirrorDefender.hp, 500);
}

console.log('Healing/revive native helper and R246 raw support-observation contracts passed; historical formula values remain unjoined');
