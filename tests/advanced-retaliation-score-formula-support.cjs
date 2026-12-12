'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const R246 = require('../runtime/adapters/live_combat_stat_observation_research246.js');

const FIELDS = [
  'advanced_retaliation_score_attacker',
  'advanced_retaliation_score_defender',
  'advanced_retaliation_score_advantage',
  'advanced_retaliation_score_winner',
  'advanced_retaliation_uses_own_stats'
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
        skill: { name: 'Synthetic advanced-retaliation score probe' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

for (const field of FIELDS) {
  assert.equal(Object.values(R246.EXCHANGE_FIELDS).includes(field), false,
    field + ' must not be mapped into ordinary exchange scores');
  assert.equal(Object.values(R246.RESOLUTION_FIELDS).includes(field), false,
    field + ' must not be mapped into damage-retaliation resolution');
}

const formula = {
  advanced_retaliation_score_attacker: 120,
  advanced_retaliation_score_defender: 110,
  advanced_retaliation_score_advantage: 10,
  advanced_retaliation_score_winner: 'synthetic-winner-label',
  advanced_retaliation_uses_own_stats: 1
};
assert.deepEqual(Object.keys(formula), FIELDS);

const attackPayload = makePayload(formula, 'attack');
const attackBefore = structuredClone(attackPayload);
const attackBatch = R246.extractLiveCombatStatObservationsResearch246(attackPayload);
assert.equal(attackBatch.attackObservations.length, 1);
const attackObservation = attackBatch.attackObservations[0];
assert.deepEqual(attackObservation.rawFormula, formula);
assert.deepEqual(attackObservation.formulaFieldsPresent, FIELDS);
assert.deepEqual(attackObservation.exchange, {});
assert.deepEqual(attackObservation.resolution, {});
assert.deepEqual(attackObservation.sourceNotes, { attack: [], defense: [] });
assert.deepEqual(attackPayload, attackBefore, 'R246 must not mutate the source payload');

const zeroFormula = {
  advanced_retaliation_score_attacker: 0,
  advanced_retaliation_score_defender: 0,
  advanced_retaliation_score_advantage: 0,
  advanced_retaliation_score_winner: '',
  advanced_retaliation_uses_own_stats: 0
};
const zeroPayload = makePayload(zeroFormula, 'attack');
const zeroObservation = R246.extractLiveCombatStatObservationsResearch246(zeroPayload).attackObservations[0];
assert.deepEqual(zeroObservation.rawFormula, zeroFormula);
assert.deepEqual(zeroObservation.formulaFieldsPresent, FIELDS);
assert.equal(typeof zeroObservation.rawFormula.advanced_retaliation_uses_own_stats, 'number');
assert.equal(zeroObservation.rawFormula.advanced_retaliation_uses_own_stats, 0);
assert.equal(zeroObservation.rawFormula.advanced_retaliation_score_winner, '');

const nonAttackPayload = makePayload(formula, 'status');
const nonAttackBefore = structuredClone(nonAttackPayload);
const nonAttackBatch = R246.extractLiveCombatStatObservationsResearch246(nonAttackPayload);
assert.equal(nonAttackBatch.attackObservations.length, 0);
assert.equal(nonAttackBatch.logRows.length, 1);
assert.equal(nonAttackBatch.logRows[0].hasFormula, true);
assert.deepEqual(nonAttackBatch.logRows[0].rawDetails.formula, formula);
assert.deepEqual(nonAttackPayload, nonAttackBefore,
  'non-attack extraction must not mutate the source payload');

console.log('Advanced-retaliation score support passed: five fields raw-preserved; numeric own-stats type, empty winner and zero scores remain unchanged; no ordinary exchange or resolution mapping inferred');
