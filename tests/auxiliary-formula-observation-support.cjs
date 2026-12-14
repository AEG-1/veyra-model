'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const R246 = require('../runtime/adapters/live_combat_stat_observation.js');

const HISTORICAL_FIELDS = [
  'attack_notes',
  'buff_rate',
  'cleric_passive_disabled_mirror',
  'curse',
  'damage',
  'defense_notes',
  'kuraihong_pvp_damage_rate',
  'main_hit_damage',
  'outgoing_damage_reduction',
  'source',
  'sovereign_reprisal_followup',
  'stacks',
  'support_followup',
  'support_source_skill_name',
  'target_count'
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
        skill: {
          name: 'Synthetic support fixture',
          is_support_followup: true,
          source_name: 'synthetic-skill-descriptor-source'
        }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

const formula = {
  attack_notes: ['synthetic-attack-note'],
  buff_rate: 0.15,
  cleric_passive_disabled_mirror: 1,
  curse: 'synthetic-opaque-curse',
  damage: 42,
  defense_notes: ['synthetic-defense-note'],
  kuraihong_pvp_damage_rate: 0.2,
  main_hit_damage: 12,
  outgoing_damage_reduction: 0.1,
  source: 'synthetic-formula-source',
  sovereign_reprisal_followup: 0,
  stacks: 2,
  support_followup: 0,
  support_source_skill_name: 'synthetic-formula-support-source',
  target_count: 2
};
assert.deepEqual(Object.keys(formula), HISTORICAL_FIELDS);

const payload = makePayload(formula);
const payloadBefore = structuredClone(payload);
const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
assert.equal(batch.attackObservations.length, 1);
const [observation] = batch.attackObservations;

assert.deepEqual(observation.formulaFieldsPresent, HISTORICAL_FIELDS);
assert.deepEqual(observation.rawFormula, formula);
assert.deepEqual(observation.actorCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.targetCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.exchange, {});
assert.deepEqual(observation.resolution, {});

// The existing diagnostic note projection is a copy, not a mutation/alias.
// The full historical formula remains available separately as raw evidence.
assert.deepEqual(observation.sourceNotes, {
  attack: formula.attack_notes,
  defense: formula.defense_notes
});
assert.notEqual(observation.sourceNotes.attack, formula.attack_notes);
assert.notEqual(observation.sourceNotes.defense, formula.defense_notes);
assert.equal(Object.isFrozen(observation.sourceNotes), true);
assert.equal(Object.isFrozen(observation.sourceNotes.attack), true);
assert.throws(() => observation.sourceNotes.attack.push('synthetic-local-only-note'), TypeError,
  'detached observation note arrays are immutable after issuance');
assert.deepEqual(payload, payloadBefore, 'source note projection must not mutate the payload');
assert.deepEqual(observation.rawFormula, formula);

// The formula-level follow-up fields are not the distinct skill descriptor
// fields exposed by the attack observation.
assert.equal(observation.skill.isSupportFollowup, true);
assert.equal(observation.skill.sourceName, 'synthetic-skill-descriptor-source');
assert.equal(observation.rawFormula.support_followup, 0);
assert.equal(
  observation.rawFormula.support_source_skill_name,
  'synthetic-formula-support-source'
);

// A passive/status curse is used only by the existing generic effect-label
// fallback; it does not prove the historical curse value is a current outcome.
const statusFormula = { curse: 'synthetic-opaque-status-curse', damage: 0 };
const statusPayload = makePayload(statusFormula, 'status');
const statusBefore = structuredClone(statusPayload);
const statusBatch = R246.extractLiveCombatStatObservationsResearch246(statusPayload);
assert.equal(statusBatch.effectObservations.length, 1);
assert.equal(statusBatch.effectObservations[0].effect, statusFormula.curse);
assert.deepEqual(statusBatch.effectObservations[0].formula, statusFormula);
assert.deepEqual(statusBatch.effectObservations[0].rawDetailsSnapshot.formula, statusFormula);
assert.deepEqual(statusPayload, statusBefore, 'status observation must not mutate source details');

// Support events retain the entire formula and raw detail object. The adapter's
// top-level endpoint source label is not the separate formula.source path.
const supportPayload = makePayload(formula, 'support');
const supportBefore = structuredClone(supportPayload);
const supportBatch = R246.extractLiveCombatStatObservationsResearch246(supportPayload);
assert.equal(supportBatch.supportObservations.length, 1);
const [supportObservation] = supportBatch.supportObservations;
assert.equal(supportObservation.source, 'pvp_battle_state.php');
assert.equal(supportObservation.formula.source, formula.source);
assert.deepEqual(supportObservation.formula, formula);
assert.deepEqual(supportObservation.rawDetailsSnapshot.formula, formula);
assert.deepEqual(supportPayload, supportBefore, 'support observation must not mutate source details');

// Preserve sparse and malformed synthetic source states without coercion. The
// only typed note arrays stay empty unless the source value is actually an array.
const partialFormula = {
  attack_notes: 'malformed-not-an-array',
  defense_notes: null,
  buff_rate: 0,
  cleric_passive_disabled_mirror: false,
  curse: '',
  damage: null,
  source: '',
  stacks: [],
  target_count: 0
};
const partialPayload = makePayload(partialFormula);
const partialBefore = structuredClone(partialPayload);
const partialBatch = R246.extractLiveCombatStatObservationsResearch246(partialPayload);
assert.equal(partialBatch.attackObservations.length, 1);
const [partial] = partialBatch.attackObservations;
assert.deepEqual(partial.formulaFieldsPresent, Object.keys(partialFormula));
assert.deepEqual(partial.rawFormula, partialFormula);
assert.deepEqual(partial.sourceNotes, { attack: [], defense: [] });
assert.equal(partial.rawFormula.buff_rate, 0);
assert.equal(partial.rawFormula.cleric_passive_disabled_mirror, false);
assert.equal(partial.rawFormula.curse, '');
assert.equal(partial.rawFormula.damage, null);
assert.equal(partial.rawFormula.source, '');
assert.deepEqual(partial.rawFormula.stacks, []);
assert.equal(partial.rawFormula.target_count, 0);
assert.equal(Object.hasOwn(partial.rawFormula, 'outgoing_damage_reduction'), false);
assert.equal(Object.hasOwn(partial.rawFormula, 'support_followup'), false);
assert.deepEqual(partialPayload, partialBefore, 'sparse/malformed observation must not mutate source details');

console.log('Auxiliary formula observation support passed: 15 residual paths, note diagnostics, curse fallback, support metadata separation and raw-state preservation');
