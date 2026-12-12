'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const R246 = require('../runtime/adapters/live_combat_stat_observation_research246.js');

const EXCHANGE_SNAPSHOT_FIELDS = [
  'exchange_attacker_attack_core',
  'exchange_attacker_defense_core',
  'exchange_attacker_equipment_attack',
  'exchange_attacker_equipment_defense',
  'exchange_attacker_pet_attack_raw_total',
  'exchange_attacker_pet_defense_raw_total',
  'exchange_defender_attack_core',
  'exchange_defender_defense_core_raw',
  'exchange_defender_defense_core_used',
  'exchange_defender_equipment_attack',
  'exchange_defender_equipment_defense_raw',
  'exchange_defender_equipment_defense_used',
  'exchange_defender_pet_attack_raw_total',
  'exchange_defender_pet_defense_raw_total',
  'exchange_defender_pet_defense_used_total',
  'exchange_target_damage_after_skill'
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
        skill: { name: 'Synthetic exchange snapshot' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

for (const field of EXCHANGE_SNAPSHOT_FIELDS) {
  assert.equal(Object.values(R246.ACTOR_ATTACK_FIELDS || {}).includes(field), false);
  assert.equal(Object.values(R246.TARGET_DEFENSE_FIELDS || {}).includes(field), false);
  assert.equal(Object.values(R246.EXCHANGE_FIELDS).includes(field), false,
    field + ' must remain outside the existing typed exchange projection');
  assert.equal(Object.values(R246.RESOLUTION_FIELDS).includes(field), false,
    field + ' must remain outside the damage-resolution projection');
}

const formula = Object.fromEntries(EXCHANGE_SNAPSHOT_FIELDS.map((field, i) => [field, i + 1]));
const payload = makePayload(formula);
const before = structuredClone(payload);
const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
assert.equal(batch.attackObservations.length, 1);
const observation = batch.attackObservations[0];
assert.deepEqual(observation.rawFormula, formula);
assert.deepEqual(observation.formulaFieldsPresent, EXCHANGE_SNAPSHOT_FIELDS);
assert.deepEqual(observation.actorCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.targetCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.exchange, {});
assert.deepEqual(observation.resolution, {});
assert.deepEqual(payload, before, 'R246 must not mutate exchange snapshot source fields');

// Raw vs used paths remain independent fields even when their test values happen
// to be equal. The adapter must preserve explicit zeroes and not infer equality.
const zeroFormula = Object.fromEntries(EXCHANGE_SNAPSHOT_FIELDS.map(field => [field, 0]));
const zeroObservation = R246.extractLiveCombatStatObservationsResearch246(
  makePayload(zeroFormula)
).attackObservations[0];
assert.deepEqual(zeroObservation.rawFormula, zeroFormula);
assert.deepEqual(zeroObservation.formulaFieldsPresent, EXCHANGE_SNAPSHOT_FIELDS);
for (const field of EXCHANGE_SNAPSHOT_FIELDS) {
  assert.equal(typeof zeroObservation.rawFormula[field], 'number');
  assert.equal(zeroObservation.rawFormula[field], 0);
}

// The post-skill historical path is not populated from the model's current
// targetAfterSkill result; ordinary typed projections remain empty.
const ordinary = R246.extractLiveCombatStatObservationsResearch246(makePayload({
  exchange_target_damage_base: 80,
  target_damage_input: 80
})).attackObservations[0];
assert.equal(ordinary.exchange.targetDamageBase, 80);
assert.equal(ordinary.resolution.targetDamageInput, 80);
assert.equal(Object.hasOwn(ordinary.rawFormula, 'exchange_target_damage_after_skill'), false);

// On non-attack rows, the full snapshot remains generic raw formula data.
const nonAttackPayload = makePayload(formula, 'status');
const nonAttackBefore = structuredClone(nonAttackPayload);
const nonAttack = R246.extractLiveCombatStatObservationsResearch246(nonAttackPayload);
assert.equal(nonAttack.attackObservations.length, 0);
assert.equal(nonAttack.logRows.length, 1);
assert.equal(nonAttack.logRows[0].hasFormula, true);
assert.deepEqual(nonAttack.logRows[0].rawDetails.formula, formula);
assert.deepEqual(nonAttackPayload, nonAttackBefore,
  'non-attack extraction must not mutate the source payload');

console.log('Exchange participant snapshot support passed: 16 fields raw-preserved; actor/target/exchange/resolution projections remain separate; numeric zero values retained');
