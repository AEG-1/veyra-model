'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function fighter(id, side, effects = []) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0, effects
  });
}

function timedRow(turns, applierId = 'caster') {
  return { key: 'attack_core', multiplier: 0.80, turns, source: 'test', applierId };
}

// Safe owner-action clocks continue to decrement and expire in the existing
// order. MAX_SAFE_INTEGER is still exactly decrementable.
{
  const maximum = fighter('timed-safe-maximum', 'enemy', [timedRow(Number.MAX_SAFE_INTEGER)]);
  const first = api.effects.advanceApplierAction([maximum], 'caster');
  assert.deepEqual(first, []);
  assert.equal(maximum.effects[0].turns, Number.MAX_SAFE_INTEGER - 1);

  const short = fighter('timed-safe-two-turns', 'enemy', [timedRow(2)]);
  assert.deepEqual(api.effects.advanceApplierAction([short], 'caster'), []);
  assert.equal(short.effects[0].turns, 1);
  assert.deepEqual(api.effects.advanceApplierAction([short], 'caster'), [
    { targetId: 'timed-safe-two-turns', source: 'test', key: 'attack_core' }
  ]);
  assert.deepEqual(short.effects, []);
}

// An imported/legacy unsafe counter is rejected before any earlier unit's
// otherwise-valid counter can be consumed.
for (const turns of [2 ** 53, 2 ** 54]) {
  const first = fighter('timed-preflight-first-' + String(turns), 'ally', [timedRow(2)]);
  const malformed = fighter('timed-preflight-late-' + String(turns), 'enemy', [timedRow(turns)]);
  const before = structuredClone([first, malformed]);

  assert.throws(() => api.effects.advanceApplierAction([first, malformed], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 1
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'not_nonnegative_safe_integer');
  assert.deepEqual([first, malformed], before,
    'a later invalid timer must not partially consume an earlier valid timer');
}

// Accessor-backed counters are rejected without invoking their getter.
{
  const target = fighter('timed-accessor-counter', 'enemy');
  let getterCalls = 0;
  const row = timedRow(2);
  Object.defineProperty(row, 'turns', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 2; }
  });
  target.effects = [row];

  assert.throws(() => api.effects.advanceApplierAction([target], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'turns' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
}

// A read-only counter must be rejected before any other row is decremented.
{
  const first = fighter('timed-readonly-first', 'ally', [timedRow(2)]);
  const lockedRow = timedRow(2);
  Object.defineProperty(lockedRow, 'turns', {
    configurable: true, enumerable: true, writable: false, value: 2
  });
  const second = fighter('timed-readonly-second', 'enemy', [lockedRow]);
  const before = structuredClone([first, second]);

  assert.throws(() => api.effects.advanceApplierAction([first, second], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'turns' && error.reason === 'not_writable');
  assert.deepEqual([first, second], before);
}

// The maintained Engine already runs expiry on a detached preview before
// applying the real exchange. Unsafe imported timers must be caught there.
{
  const attackerId = 'timed-engine-imported-attacker';
  const attacker = fighter(attackerId, 'ally', [{
    key: 'attack_core', multiplier: 0.80, turns: 2 ** 53,
    source: 'imported', applierId: attackerId
  }]);
  const defender = fighter('timed-engine-imported-defender', 'enemy');
  const before = structuredClone([attacker, defender]);

  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'timed-engine-imported-duration',
    rng: new api.triggers.RandomStream(56301),
    procConfig: [],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
    && error.field === 'turns' && error.reason === 'not_nonnegative_safe_integer');
  assert.deepEqual([attacker, defender], before,
    'invalid imported timer must reject before the original attack exchange mutates');
}

console.log('Timed modifier consumption contract passed: stored clocks are own-data safe integers and reject atomically before expiry/exchange mutation.');
