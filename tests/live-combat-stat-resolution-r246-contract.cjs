'use strict';

const assert = require('node:assert/strict');
const R246 = require('../runtime/adapters/live_combat_stat_observation_research246.js');

// Exact 31-leaf intersection between the pinned 192-name historical formula
// inventory and R246 RESOLUTION_FIELDS. This proves projection only, not
// historical numeric parity or same-row co-occurrence.
const EXPECTED_RESOLUTION_FIELDS = Object.freeze({
  skillMultiplier: 'skill_exchange_multiplier',
  skillExtraDamage: 'skill_extra_damage',
  retaliationTokenMultiplier: 'retaliation_token_multiplier',
  clashRetaliationTokenMultiplier: 'clash_retaliation_token_multiplier',
  preOutgoingTargetDamage: 'pre_outgoing_target_damage',
  preOutgoingSelfDamage: 'pre_outgoing_self_damage',
  combatOutgoingMultiplier: 'combat_outgoing_multiplier',
  outgoingMultiplier: 'outgoing_multiplier',
  powerSlashMultiplier: 'power_slash_multiplier',
  turnBonusSteps: 'turn_bonus_steps',
  turnBonusInterval: 'turn_bonus_interval',
  turnBonusMultiplier: 'turn_bonus_multiplier',
  globalDamageMultiplier: 'global_damage_multiplier',
  actorExchangeDamageMultiplier: 'actor_exchange_damage_multiplier',
  targetExchangeDamageMultiplier: 'target_exchange_damage_multiplier',
  targetDamageTakenMultiplier: 'target_damage_taken_multiplier',
  actorDamageTakenMultiplier: 'actor_damage_taken_multiplier',
  preCriticalTargetDamage: 'pre_critical_target_damage',
  preCriticalSelfDamage: 'pre_critical_self_damage',
  criticalChance: 'critical_chance',
  criticalTriggered: 'critical_triggered',
  criticalMultiplier: 'critical_multiplier',
  retaliationCriticalChance: 'retaliation_critical_chance',
  retaliationCriticalTriggered: 'retaliation_critical_triggered',
  retaliationCriticalMultiplier: 'retaliation_critical_multiplier',
  targetDamageInput: 'target_damage_input',
  selfDamageInput: 'self_damage_input',
  targetBlocked: 'target_blocked',
  targetDamageDealt: 'target_damage_dealt',
  selfBlocked: 'self_blocked',
  selfDamageDealt: 'self_damage_dealt'
});

function ownKeys(object) {
  return Object.keys(object);
}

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
        actor: { key: 'synthetic-actor', side: 'ally', name: null },
        target: { key: 'synthetic-target', side: 'enemy', name: null },
        skill: { name: 'Synthetic resolution probe' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

function extract(formula, kind = 'attack') {
  return R246.extractLiveCombatStatObservationsResearch246(makePayload(formula, kind));
}

function buildSentinelFormula() {
  const formula = {};
  let numeric = 201;
  for (const [destination, sourceField] of Object.entries(EXPECTED_RESOLUTION_FIELDS)) {
    if (destination === 'criticalTriggered') formula[sourceField] = false;
    else if (destination === 'retaliationCriticalTriggered') formula[sourceField] = true;
    else formula[sourceField] = numeric++;
  }
  formula.unmapped_future_resolution_marker = { preserved: true };
  return formula;
}

function assertResolutionMapsOneToOne(formula, resolution) {
  const expected = {};
  for (const [destination, sourceField] of Object.entries(EXPECTED_RESOLUTION_FIELDS)) {
    if (Object.prototype.hasOwnProperty.call(formula, sourceField)) {
      expected[destination] = formula[sourceField];
    }
  }
  assert.deepEqual(resolution, expected);
}

async function main() {
  assert.deepEqual(R246.RESOLUTION_FIELDS, EXPECTED_RESOLUTION_FIELDS,
    'the maintained R246 resolution projection is the exact 31-path inventory');
  const entries = Object.entries(EXPECTED_RESOLUTION_FIELDS);
  assert.equal(entries.length, 31);
  assert.equal(new Set(entries.map(([, field]) => field)).size, 31);
  assert.equal(entries.filter(([key]) => !key.toLowerCase().includes('triggered')).length, 29);
  assert.deepEqual(
    entries.filter(([key]) => key.toLowerCase().includes('triggered')).map(([, field]) => field).sort(),
    ['critical_triggered', 'retaliation_critical_triggered']
  );

  // All 31 values reach the exact mapped observation field without coercion.
  const formula = buildSentinelFormula();
  const payload = makePayload(formula);
  const before = structuredClone(payload);
  const result = R246.extractLiveCombatStatObservationsResearch246(payload);
  assert.equal(result.attackObservations.length, 1);
  const observation = result.attackObservations[0];
  assert.equal(observation.observationKind, 'attack_exchange_formula_snapshot');
  assert.equal(observation.temporalScope, 'this_exchange_only');
  assertResolutionMapsOneToOne(formula, observation.resolution);
  assert.deepEqual(observation.rawFormula, formula,
    'unmapped/future formula entries remain available only as raw source observation');
  assert.deepEqual(observation.formulaFieldsPresent, ownKeys(formula));
  assert.deepEqual(payload, before, 'R246 must not mutate the source payload');

  // Explicit state preservation: absence differs from null, zero and false.
  const partialFormula = {
    skill_exchange_multiplier: null,
    skill_extra_damage: 0,
    critical_chance: 0,
    critical_triggered: false,
    retaliation_critical_triggered: true,
    target_blocked: 0,
    self_damage_dealt: null,
    unmapped_future_resolution_marker: false
  };
  const partial = extract(partialFormula).attackObservations[0];
  assertResolutionMapsOneToOne(partialFormula, partial.resolution);
  assert.deepEqual(partial.resolution, {
    skillMultiplier: null,
    skillExtraDamage: 0,
    criticalChance: 0,
    criticalTriggered: false,
    retaliationCriticalTriggered: true,
    targetBlocked: 0,
    selfDamageDealt: null
  });
  assert.equal(Object.prototype.hasOwnProperty.call(partial.resolution, 'outgoingMultiplier'), false,
    'an absent source field must not receive an inferred default');
  assert.equal(Object.prototype.hasOwnProperty.call(partial.resolution, 'criticalMultiplier'), false);
  assert.deepEqual(partial.rawFormula, partialFormula);
  assert.deepEqual(partial.formulaFieldsPresent, ownKeys(partialFormula));

  // The 31-field resolution mapping is an attack observation projection.
  // Non-attack formula payloads remain in generic log observation and are not
  // reinterpreted as attack damage stages.
  const nonAttack = extract(formula, 'status');
  assert.equal(nonAttack.attackObservations.length, 0);
  assert.equal(nonAttack.logRows.length, 1);
  assert.equal(nonAttack.logRows[0].kind, 'status');
  assert.deepEqual(nonAttack.logRows[0].rawDetails.formula, formula);
  assert.equal(nonAttack.logRows[0].hasFormula, true);
  assert.equal(nonAttack.effectObservations[0].formula.skill_exchange_multiplier,
    formula.skill_exchange_multiplier,
    'non-attack formulas remain raw event observations; no resolution projection is applied');

  console.log('R246 31-field resolution projection contract passed; exact keys, absence/null/zero/boolean states and non-attack routing verified');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
