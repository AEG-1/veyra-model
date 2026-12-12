'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R246 = require('../runtime/adapters/live_combat_stat_observation_research246.js');

const FIELDS = ['attack_core_used', 'rate', 'flat_bonus'];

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
        skill: { name: 'Synthetic Mana Shield input probe' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

for (const field of FIELDS) {
  for (const projection of [
    R246.ACTOR_ATTACK_FIELDS,
    R246.ACTOR_DEFENSE_FIELDS,
    R246.TARGET_ATTACK_FIELDS,
    R246.TARGET_DEFENSE_FIELDS,
    R246.EXCHANGE_FIELDS,
    R246.RESOLUTION_FIELDS
  ]) {
    assert.equal(Object.values(projection).includes(field), false,
      field + ' must remain outside typed R246 projections');
  }
}

// The currently exported helper is explicit, deterministic arithmetic. This
// tests the helper's own contract only, not historical event integration.
assert.equal(typeof api.effects.manaShieldAmount, 'function');
assert.equal(api.effects.manaShieldAmount(120, 0.25, 7.5), 37.5);
assert.equal(api.effects.manaShieldAmount(120, 0.25), 31,
  'current helper default flatBonus is 1');
assert.equal(api.effects.manaShieldAmount(0, 0, 0), 0);
assert.throws(() => api.effects.manaShieldAmount(-1, 0.25, 1), /Invalid Mana Shield inputs/);
assert.throws(() => api.effects.manaShieldAmount(120, -0.25, 1), /Invalid Mana Shield inputs/);
assert.throws(() => api.effects.manaShieldAmount(120, 0.25, -1), /Invalid Mana Shield inputs/);

// Each amount parameter is strictly numeric and finite. Relational coercion
// must not turn booleans or numeric strings into shield amounts.
const invalidManaShieldValues = [
  true, false, '0', '0.25', null, -1, NaN, Infinity, -Infinity
];
// Required operands cannot be omitted. The optional flatBonus's
// documented undefined/default behavior is intentionally different.
for (const field of ['coreAttackUsed', 'rate']) {
  const args = { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 };
  args[field] = undefined;
  assert.throws(
    () => api.effects.manaShieldAmount(args.coreAttackUsed, args.rate, args.flatBonus),
    error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
  );
}
assert.equal(api.effects.manaShieldAmount(120, 0.25, undefined), 31,
  'an undefined optional flatBonus retains the default value of 1');

const defaultActivationOwner = api.effects.makeCombatant({
  id: 'mana-shield-default-flat-bonus',
  side: 'ally',
  maxHP: 100,
  hp: 100,
  shield: 0,
  class: 'Warrior'
});
const defaultActivation = api.effects.activateManaShield(
  defaultActivationOwner, 120, 0.25, undefined
);
assert.equal(defaultActivation.status, 'activated');
assert.equal(defaultActivation.grantAmount, 31);
assert.equal(defaultActivationOwner.shield, 31);
assert.deepEqual(defaultActivationOwner.manaShieldLayer, {
  remaining: 31, grantedTotal: 31, turnsRemaining: 5
});

for (const field of ['coreAttackUsed', 'rate', 'flatBonus']) {
  for (const value of invalidManaShieldValues) {
    const args = { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 };
    args[field] = value;
    assert.throws(
      () => api.effects.manaShieldAmount(args.coreAttackUsed, args.rate, args.flatBonus),
      error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
    );
  }
}

// Finite operands can still overflow during multiplication or addition.
assert.throws(
  () => api.effects.manaShieldAmount(Number.MAX_VALUE, 2, 0),
  error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
);
assert.throws(
  () => api.effects.manaShieldAmount(Number.MAX_VALUE, 1, Number.MAX_VALUE),
  error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
);

// The activation path calls the same validator before touching aggregate
// shield, Mana Shield layer state, or duration counters.
for (const field of ['coreAttackUsed', 'rate']) {
  const owner = api.effects.makeCombatant({
    id: 'mana-shield-missing-' + field,
    side: 'ally',
    maxHP: 100,
    hp: 100,
    shield: 0,
    class: 'Warrior'
  });
  const before = structuredClone(owner);
  const args = { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 };
  args[field] = undefined;
  assert.throws(
    () => api.effects.activateManaShield(owner, args.coreAttackUsed, args.rate, args.flatBonus),
    error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
  );
  assert.deepEqual(owner, before,
    'missing required Mana Shield operands must fail before owner mutation');
}

for (const field of ['coreAttackUsed', 'rate', 'flatBonus']) {
  for (const value of invalidManaShieldValues) {
    const owner = api.effects.makeCombatant({
      id: 'mana-shield-invalid-' + field,
      side: 'ally',
      maxHP: 100,
      hp: 100,
      shield: 0,
      class: 'Warrior'
    });
    const before = structuredClone(owner);
    const args = { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 };
    args[field] = value;
    assert.throws(
      () => api.effects.activateManaShield(
        owner, args.coreAttackUsed, args.rate, args.flatBonus
      ),
      error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
    );
    assert.deepEqual(owner, before,
      'invalid Mana Shield amount must fail before aggregate/layer mutation');
  }
}

for (const [coreAttackUsed, rate, flatBonus] of [
  [Number.MAX_VALUE, 2, 0],
  [Number.MAX_VALUE, 1, Number.MAX_VALUE]
]) {
  const owner = api.effects.makeCombatant({
    id: 'mana-shield-overflow-owner',
    side: 'ally',
    maxHP: 100,
    hp: 100,
    shield: 0,
    class: 'Warrior'
  });
  const before = structuredClone(owner);
  assert.throws(
    () => api.effects.activateManaShield(owner, coreAttackUsed, rate, flatBonus),
    error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
  );
  assert.deepEqual(owner, before,
    'overflowed Mana Shield grant must fail before aggregate/layer mutation');
}


// Each historical leaf remains in the complete raw formula and presence list;
// matching marginals do not make them typed inputs or prove same-row linkage.
const historicalFormula = {
  attack_core_used: 120,
  rate: 0.25,
  flat_bonus: 7.5
};
const payload = makePayload(historicalFormula);
const before = structuredClone(payload);
const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
assert.equal(batch.attackObservations.length, 1);
const observation = batch.attackObservations[0];
assert.deepEqual(observation.rawFormula, historicalFormula);
assert.deepEqual(observation.formulaFieldsPresent, FIELDS);
assert.deepEqual(observation.actorCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.targetCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.exchange, {});
assert.deepEqual(observation.resolution, {});
assert.deepEqual(payload, before, 'R246 must not mutate source formula fields');

// Zero values remain present even though the pinned manifest's observed
// present-value state for these paths is nonzero numeric.
const zeroFormula = { attack_core_used: 0, rate: 0, flat_bonus: 0 };
const zero = R246.extractLiveCombatStatObservationsResearch246(makePayload(zeroFormula)).attackObservations[0];
assert.deepEqual(zero.rawFormula, zeroFormula);
assert.deepEqual(zero.formulaFieldsPresent, FIELDS);
for (const field of FIELDS) {
  assert.equal(typeof zero.rawFormula[field], 'number');
  assert.equal(zero.rawFormula[field], 0);
}

// The three fields remain generic formula metadata for non-attack rows.
const nonAttackPayload = makePayload(historicalFormula, 'status');
const nonAttackBefore = structuredClone(nonAttackPayload);
const nonAttack = R246.extractLiveCombatStatObservationsResearch246(nonAttackPayload);
assert.equal(nonAttack.attackObservations.length, 0);
assert.equal(nonAttack.logRows.length, 1);
assert.equal(nonAttack.logRows[0].hasFormula, true);
assert.deepEqual(nonAttack.logRows[0].rawDetails.formula, historicalFormula);
assert.deepEqual(nonAttackPayload, nonAttackBefore,
  'non-attack extraction must not mutate source formula fields');

console.log('Mana Shield input support passed: helper arithmetic/defaults/validation and three historical paths raw-preserved outside typed R246 projections');
