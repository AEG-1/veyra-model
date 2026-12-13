'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const {
  extractLiveCombatStatObservationsResearch246,
  RESOLUTION_FIELDS
} = require('../runtime/adapters/live_combat_stat_observation.js');

const HISTORICAL_RESOLUTION_FIELDS = [
  "skill_exchange_multiplier",
  "skill_extra_damage",
  "retaliation_token_multiplier",
  "clash_retaliation_token_multiplier",
  "pre_outgoing_target_damage",
  "pre_outgoing_self_damage",
  "combat_outgoing_multiplier",
  "outgoing_multiplier",
  "power_slash_multiplier",
  "turn_bonus_steps",
  "turn_bonus_interval",
  "turn_bonus_multiplier",
  "global_damage_multiplier",
  "actor_exchange_damage_multiplier",
  "target_exchange_damage_multiplier",
  "target_damage_taken_multiplier",
  "actor_damage_taken_multiplier",
  "pre_critical_target_damage",
  "pre_critical_self_damage",
  "critical_chance",
  "critical_triggered",
  "critical_multiplier",
  "retaliation_critical_chance",
  "retaliation_critical_triggered",
  "retaliation_critical_multiplier",
  "target_damage_input",
  "self_damage_input",
  "target_blocked",
  "target_damage_dealt",
  "self_blocked",
  "self_damage_dealt"
];
assert.equal(HISTORICAL_RESOLUTION_FIELDS.length, 31);
assert.deepEqual(Object.values(RESOLUTION_FIELDS).slice().sort(),
  HISTORICAL_RESOLUTION_FIELDS.slice().sort(),
  'R246 resolution map must match this bounded 31-path historical slice exactly');

function makePayload(formula, kind = 'attack') {
  return {
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: 2,
    new_logs: [{
      id: 2,
      datetime: 'synthetic-clock-unverified',
      details: {
        kind,
        formula,
        actor: { key: 'synthetic-actor', side: 'ally', name: 'actor' },
        target: { key: 'synthetic-target', side: 'enemy', name: 'target' },
        skill: { name: 'Synthetic Attack' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

const formula = Object.fromEntries(HISTORICAL_RESOLUTION_FIELDS.map((field, index) => [
  field,
  field === 'critical_triggered' ? true
    : field === 'retaliation_critical_triggered' ? false
      : 1.125 + index
]));
formula.unmapped_synthetic_marker = 'retained-without-projection';
const payload = makePayload(formula);
const before = structuredClone(payload);
const batch = extractLiveCombatStatObservationsResearch246(payload);
assert.equal(batch.attackObservations.length, 1);
const [observation] = batch.attackObservations;
assert.equal(observation.observationKind, 'attack_exchange_formula_snapshot');
assert.equal(observation.temporalScope, 'this_exchange_only');
assert.equal(observation.currentStatsPromotion,
  'forbidden_without_newer_observation_or_explicit_state_rule');
assert.deepEqual(observation.resolution, Object.fromEntries(
  Object.entries(RESOLUTION_FIELDS).map(([destination, field]) => [destination, formula[field]])
));
assert.deepEqual(observation.formulaFieldsPresent, Object.keys(formula));
assert.deepEqual(observation.rawFormula, formula);
assert.equal(observation.resolution.criticalTriggered, true);
assert.equal(observation.resolution.retaliationCriticalTriggered, false);
assert.deepEqual(payload, before, 'resolution observation must not mutate the source response');

const partialFormula = {
  skill_exchange_multiplier: 0,
  pre_critical_target_damage: null,
  critical_triggered: false,
  target_blocked: 0,
  self_damage_dealt: 0,
  unmapped_synthetic_marker: 0
};
const partial = extractLiveCombatStatObservationsResearch246(makePayload(partialFormula)).attackObservations[0];
assert.deepEqual(partial.resolution, {
  skillMultiplier: 0,
  preCriticalTargetDamage: null,
  criticalTriggered: false,
  targetBlocked: 0,
  selfDamageDealt: 0
}, 'explicit zero, null and false survive; absent fields remain absent');
assert.deepEqual(partial.formulaFieldsPresent, Object.keys(partialFormula));
assert.equal(partial.rawFormula.unmapped_synthetic_marker, 0);

const nonAttack = extractLiveCombatStatObservationsResearch246(makePayload(formula, 'status'));
assert.equal(nonAttack.attackObservations.length, 0,
  'resolution fields are not projected as an attack exchange for status/passive/support events');
assert.equal(nonAttack.logRows[0].hasFormula, true);
assert.equal(nonAttack.effectObservations[0].formula.critical_triggered, true,
  'non-attack formula data remains an event observation without resolution interpretation');

// R246 exposes the typed passive/status event's name and application-time
// duration without claiming this is the current remaining counter.
{
  const poisonBatch = extractLiveCombatStatObservationsResearch246(
    makePayload({
      effect: 'Poison',
      duration_full_turns: 3
    }, 'status'),
    { sinceLogId: 1 }
  );
  assert.equal(poisonBatch.cursor.status, 'contiguous_response_batch_only');
  assert.equal(poisonBatch.effectObservations.length, 1);
  const [poison] = poisonBatch.effectObservations;
  assert.equal(poison.source, 'pvp_battle_state.php');
  assert.equal(poison.kind, 'status');
  assert.equal(poison.effect, 'Poison');
  assert.equal(poison.durationFullTurns, 3);
  assert.equal(poison.temporalScope,
    'event_application_or_refresh_requires_lifecycle_reducer');
  assert.equal(poison.actor.key, 'synthetic-actor');
  assert.equal(poison.target.key, 'synthetic-target');
  assert.equal(poison.matchId, 90210);
  assert.equal(poison.logId, 2);
}

// A typed passive/status event exposes event-time application duration
// without promoting it to a current remaining Poison clock.
{
  const poisonBatch = extractLiveCombatStatObservationsResearch246(
    makePayload({
      effect: 'Poison',
      duration_full_turns: 3
    }, 'status'),
    { sinceLogId: 1 }
  );
  assert.equal(poisonBatch.cursor.status, 'contiguous_response_batch_only');
  assert.equal(poisonBatch.effectObservations.length, 1);
  const [poison] = poisonBatch.effectObservations;
  assert.equal(poison.source, 'pvp_battle_state.php');
  assert.equal(poison.kind, 'status');
  assert.equal(poison.effect, 'Poison');
  assert.equal(poison.durationFullTurns, 3);
  assert.equal(poison.temporalScope,
    'event_application_or_refresh_requires_lifecycle_reducer');
  assert.equal(poison.actor.key, 'synthetic-actor');
  assert.equal(poison.target.key, 'synthetic-target');
  assert.equal(poison.matchId, 90210);
  assert.equal(poison.logId, 2);
}

const { resolveCrit } = require('../src/core/combat_math.js');
assert.equal(resolveCrit(101, false, 1.5), 101);
assert.equal(resolveCrit(101, true, 1.5), 152);
assert.equal(resolveCrit(101, true, 1), 101);
assert.throws(() => resolveCrit(Number.NaN, true, 1.5), /Invalid crit inputs/);
assert.throws(() => resolveCrit(101, true, Number.POSITIVE_INFINITY), /Invalid crit inputs/);

console.log('R246 resolution-stage projection contract passed; 31 fields, absent/null/zero/false, non-attack exclusion and crit helper boundaries verified');
