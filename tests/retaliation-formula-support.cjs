'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const {
  extractLiveCombatStatObservationsResearch246
} = require('../runtime/adapters/live_combat_stat_observation_research246.js');

function target(id = 'synthetic-last-dawn-target') {
  return api.effects.makeCombatant({
    id, side: 'enemy', maxHP: 1000, hp: 1000,
    shield: 0, resource: 0, resourceMax: 100
  });
}

// This directly tests the currently exported helper contract. It does not
// claim that the helper is called by the attack Engine or activated in a match.
const explicitTarget = target();
const explicit = api.effects.kaelanHealRetaliation(explicitTarget, {
  retaliationBase: 200,
  retaliationRate: 0.25,
  globalDamageMultiplier: 0.5,
  targetDamageTakenMultiplier: 1.2
});
assert.equal(explicit.source, "Kaelan's Last Dawn");
assert.equal(explicit.tag, 'heal_retaliation');
assert.equal(explicit.input, 30);
assert.equal(explicit.dealt, 30);
assert.equal(explicitTarget.hp, 970);
assert.deepEqual(explicit.formula, {
  retaliationBase: 200,
  retaliationRate: 0.25,
  globalDamageMultiplier: 0.5,
  targetDamageTakenMultiplier: 1.2,
  roundedDamage: 30
});

// The maintained helper defaults are explicit and invalid/missing inputs fail
// closed without mutating the target.
const defaultTarget = target('synthetic-default-target');
const defaults = api.effects.kaelanHealRetaliation(defaultTarget, {
  retaliationBase: 200,
  retaliationRate: 0.1
});
assert.equal(defaults.input, 10);
assert.equal(defaults.dealt, 10);
assert.equal(defaultTarget.hp, 990);
assert.equal(defaults.formula.globalDamageMultiplier, 0.5);
assert.equal(defaults.formula.targetDamageTakenMultiplier, 1);

const missingTarget = target('synthetic-missing-target');
const missing = api.effects.kaelanHealRetaliation(missingTarget, {});
assert.equal(missing.status, 'unknown_retaliation_inputs');
assert.equal(missing.damage, 0);
assert.equal(missingTarget.hp, 1000);

const negativeTarget = target('synthetic-negative-target');
const negative = api.effects.kaelanHealRetaliation(negativeTarget, {
  retaliationBase: -1,
  retaliationRate: 1
});
assert.equal(negative.status, 'unknown_retaliation_inputs');
assert.equal(negative.damage, 0);
assert.equal(negativeTarget.hp, 1000);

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
        skill: { name: 'Synthetic Last Dawn' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

// The candidate historical leaves stay raw-only: an attack event carries
// them in rawFormula but does not promote them to exchange/resolution inputs.
const historicalFormula = {
  retaliation_base: 200,
  retaliation_rate: 0.25
};
const attackPayload = makePayload(historicalFormula, 'attack');
const attackBefore = structuredClone(attackPayload);
const attackBatch = extractLiveCombatStatObservationsResearch246(attackPayload);
assert.equal(attackBatch.attackObservations.length, 1);
const attackObservation = attackBatch.attackObservations[0];
assert.deepEqual(attackObservation.rawFormula, historicalFormula);
assert.deepEqual(attackObservation.formulaFieldsPresent, Object.keys(historicalFormula));
for (const field of ['retaliationBase', 'retaliationRate']) {
  assert.equal(Object.hasOwn(attackObservation.exchange || {}, field), false);
  assert.equal(Object.hasOwn(attackObservation.resolution || {}, field), false);
}
assert.deepEqual(attackPayload, attackBefore, 'R246 extraction must not mutate the input');

// Non-attack rows retain the same values as generic effect observations,
// without being reclassified as attack arithmetic.
const effectPayload = makePayload(historicalFormula, 'status');
const effectBefore = structuredClone(effectPayload);
const effectBatch = extractLiveCombatStatObservationsResearch246(effectPayload);
assert.equal(effectBatch.attackObservations.length, 0);
assert.equal(effectBatch.effectObservations.length, 1);
assert.deepEqual(effectBatch.effectObservations[0].formula, historicalFormula);
assert.deepEqual(effectPayload, effectBefore, 'effect extraction must not mutate the input');

console.log('Last Dawn retaliation formula support passed: standalone helper arithmetic/defaults/fail-closed inputs and raw-only R246 path preservation; no historical binding or Engine activation claim');
