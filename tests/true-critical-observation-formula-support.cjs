'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const R246 = require('../runtime/adapters/live_combat_stat_observation_research246.js');

const TRUE_CRITICAL_FIELDS = [
  'true_critical_hit',
  'true_critical_pet_def_ignored',
  'true_critical_streak'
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
        skill: { name: 'Synthetic true-critical observation' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

// Historical true-critical names are not aliases for ordinary critical
// chance/trigger/multiplier projections or the separate penetration path.
for (const field of TRUE_CRITICAL_FIELDS) {
  assert.equal(Object.values(R246.RESOLUTION_FIELDS).includes(field), false,
    field + ' must remain outside the ordinary resolution projection');
  assert.equal(Object.values(R246.EXCHANGE_FIELDS).includes(field), false,
    field + ' must remain outside the ordinary exchange projection');
}

const rarePositiveFormula = {
  true_critical_hit: true,
  true_critical_pet_def_ignored: 17,
  true_critical_streak: 3
};
const payload = makePayload(rarePositiveFormula);
const before = structuredClone(payload);
const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
assert.equal(batch.attackObservations.length, 1);
const observation = batch.attackObservations[0];
assert.deepEqual(observation.rawFormula, rarePositiveFormula);
assert.deepEqual(observation.formulaFieldsPresent, TRUE_CRITICAL_FIELDS);
assert.deepEqual(observation.exchange, {});
assert.deepEqual(observation.resolution, {});
assert.deepEqual(payload, before, 'R246 must preserve and not mutate true-critical source fields');

// Explicit false/zero values are still present observations, not missing fields.
const negativeObservationFormula = {
  true_critical_hit: false,
  true_critical_pet_def_ignored: 0,
  true_critical_streak: 0
};
const negativeObservation = R246.extractLiveCombatStatObservationsResearch246(
  makePayload(negativeObservationFormula)
).attackObservations[0];
assert.deepEqual(negativeObservation.rawFormula, negativeObservationFormula);
assert.deepEqual(negativeObservation.formulaFieldsPresent, TRUE_CRITICAL_FIELDS);
assert.equal(negativeObservation.rawFormula.true_critical_hit, false);
assert.equal(negativeObservation.rawFormula.true_critical_pet_def_ignored, 0);
assert.equal(negativeObservation.rawFormula.true_critical_streak, 0);

// Ordinary critical fields remain a separate, already typed Engine contract.
const ordinaryCritical = R246.extractLiveCombatStatObservationsResearch246(makePayload({
  critical_chance: 0.25,
  critical_triggered: true,
  critical_multiplier: 1.5
})).attackObservations[0];
assert.equal(ordinaryCritical.resolution.criticalChance, 0.25);
assert.equal(ordinaryCritical.resolution.criticalTriggered, true);
assert.equal(ordinaryCritical.resolution.criticalMultiplier, 1.5);
for (const field of TRUE_CRITICAL_FIELDS) {
  assert.equal(Object.hasOwn(ordinaryCritical.rawFormula, field), false,
    'ordinary critical evidence must not fabricate ' + field);
}

// On non-attack rows, these leaves remain generic raw formula observations.
const nonAttackPayload = makePayload(rarePositiveFormula, 'status');
const nonAttackBefore = structuredClone(nonAttackPayload);
const nonAttack = R246.extractLiveCombatStatObservationsResearch246(nonAttackPayload);
assert.equal(nonAttack.attackObservations.length, 0);
assert.equal(nonAttack.logRows.length, 1);
assert.equal(nonAttack.logRows[0].hasFormula, true);
assert.deepEqual(nonAttack.logRows[0].rawDetails.formula, rarePositiveFormula);
assert.deepEqual(nonAttackPayload, nonAttackBefore,
  'non-attack extraction must not mutate the source payload');

console.log('True-critical observation support passed: three fields raw-preserved; boolean/numeric state distinctions retained; ordinary critical projection remains separate');
