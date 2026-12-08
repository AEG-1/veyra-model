'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

const direct = effects.makeCombatant({
  id: 'stun-duration-direct', side: 'enemy', maxHP: 1000, hp: 1000
});
for (const invalidTurns of [0, -1, 1.5, NaN, Infinity, -Infinity, '2', '', null, true, false]) {
  assert.throws(
    () => effects.addStun(direct, invalidTurns),
    error => error instanceof TypeError && /Stun duration must be a positive integer/.test(error.message)
  );
  assert.equal(direct.stunTurns, 0, 'rejected duration must not mutate the recipient');
}
effects.addStun(direct);
assert.equal(direct.stunTurns, 1, 'omitted duration retains the one-turn default');
effects.addStun(direct, undefined);
assert.equal(direct.stunTurns, 1, 'undefined retains the default parameter');
effects.addStun(direct, 3);
assert.equal(direct.stunTurns, 3, 'valid duration extends Stun');
effects.addStun(direct, 2);
assert.equal(direct.stunTurns, 3, 'shorter reapplication does not reduce Stun');
effects.addStun(direct, 5);
assert.equal(direct.stunTurns, 5, 'longer reapplication refreshes to the maximum');

function fighter(id, side) {
  return effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
}

function applyEngineStun(eventKey, hasDuration, duration) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const proc = { name: 'stun-duration-boundary', chance: 1, effect: 'stun' };
  if (hasDuration) proc.duration = duration;
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55001),
    procConfig: [proc], combatants: [attacker, defender],
    resourceTransition: null, riderOutcomes: {}
  });
  return { attacker, defender, result };
}

const omitted = applyEngineStun('stun-duration-engine-omitted', false);
assert.equal(omitted.defender.stunTurns, 1);
const undefinedDuration = applyEngineStun('stun-duration-engine-undefined', true, undefined);
assert.equal(undefinedDuration.defender.stunTurns, 1);
const valid = applyEngineStun('stun-duration-engine-valid', true, 4);
assert.equal(valid.defender.stunTurns, 4);

for (const invalidDuration of [0, null, false, NaN, 1.5, '2']) {
  const eventKey = 'stun-duration-engine-invalid-' + String(invalidDuration);
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const attackerBefore = structuredClone(attacker);
  const defenderBefore = structuredClone(defender);

  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey,
    rng: new api.triggers.RandomStream(55002),
    procConfig: [{ name: 'stun-duration-boundary', chance: 1, effect: 'stun', duration: invalidDuration }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error instanceof TypeError && /Stun duration must be a positive integer/.test(error.message));

  assert.deepEqual(attacker, attackerBefore, 'invalid Stun config must not mutate the acting combatant');
  assert.deepEqual(defender, defenderBefore, 'invalid Stun config must not mutate the target combatant');
}

console.log('Stun duration boundary passed: direct and Engine proc paths validate positive integer durations, preserve default/max refresh, and reject malformed values before either combatant is mutated');
