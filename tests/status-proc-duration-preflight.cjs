'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function fighter(id, side) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
}

// Proc configuration must apply the same decrementable owner-turn duration
// invariant as the Frostfire effect transition before any primary hit mutates
// the participants. Number.isInteger() alone admits 2**53 and 2**54.
for (const invalidDuration of [2 ** 53, 2 ** 54]) {
  const eventKey = 'frostfire-proc-unsafe-duration-' + String(invalidDuration);
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const before = structuredClone([attacker, defender]);

  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55142),
    procConfig: [{
      name: 'frostfire-proc-unsafe-duration',
      chance: 1,
      effect: 'frostfire',
      totalDamage: 15,
      duration: invalidDuration
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error instanceof TypeError
    && error.code === 'STRATEGY_STATUS_PROC_INPUT_INVALID'
    && error.effect === 'frostfire'
    && error.field === 'duration'
    && /positive safe integer/.test(error.message));
  assert.deepEqual([attacker, defender], before,
    'unsafe Frostfire proc duration must reject before any exchange mutation');
}

// Normal safe-integer proc durations and explicit damage continue to apply.
{
  const attacker = fighter('frostfire-proc-valid-attacker', 'ally');
  const defender = fighter('frostfire-proc-valid-defender', 'enemy');
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'frostfire-proc-valid',
    rng: new api.triggers.RandomStream(55143),
    procConfig: [{
      name: 'frostfire-proc-valid',
      chance: 1,
      effect: 'frostfire',
      totalDamage: 15,
      duration: 2
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'frostfire').applied.turns, 2);
  assert.equal(defender.frostfireEffects.length, 1);
  assert.equal(defender.frostfireEffects[0].remainingDamage, 15);
  assert.equal(defender.frostfireEffects[0].turnsRemaining, 2);
}

console.log('Status proc duration preflight passed: unsafe Bleed/Frostfire clocks reject before exchange mutation.');
