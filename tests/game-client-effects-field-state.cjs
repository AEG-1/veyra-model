'use strict';

const assert = require('node:assert/strict');
const {
  normalizeGameClientBattleState
} = require('../runtime/adapters/game_client_state_adapter_research244.js');

function battlePayload(effects, { present = true } = {}) {
  const ally = {
    key: 'ally:1',
    alive: true,
    hp: 100,
    hp_max: 100
  };
  if (present) ally.effects = effects;
  return {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'viewer-1',
      in_match: true,
      alive: true,
      skills: []
    },
    turn: { user_id: 'viewer-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: { '1': ally } },
      enemy: { players_by_num: {
        '1': { key: 'enemy:1', alive: true, hp: 100, hp_max: 100, effects: [] }
      } }
    }
  };
}

function normalize(payload) {
  return normalizeGameClientBattleState(payload, {
    myBattleSide: 'ally',
    pageUserId: 'viewer-1'
  }).teams.ally[0];
}

const expectedObservedEffect = {
  key: 'poison:1',
  kind: 'Poison',
  label: 'Poison',
  turns: 2,
  value: '10'
};

const cases = [
  {
    name: 'missing',
    payload: battlePayload(undefined, { present: false }),
    state: 'missing',
    present: false,
    effects: null
  },
  {
    name: 'null',
    payload: battlePayload(null),
    state: 'null',
    present: true,
    effects: null
  },
  {
    name: 'empty array',
    payload: battlePayload([]),
    state: 'empty_array',
    present: true,
    effects: []
  },
  {
    name: 'nonempty array',
    payload: battlePayload([{
      key: 'poison:1', kind: 'Poison', label: 'Poison', turns: 2, value: 10
    }]),
    state: 'nonempty_array',
    present: true,
    effects: [expectedObservedEffect]
  }
];

for (const entry of cases) {
  const unit = normalize(entry.payload);
  assert.equal(unit.effectsFieldPresent, entry.present, entry.name + ' presence');
  assert.equal(unit.effectsFieldState, entry.state, entry.name + ' state');
  assert.deepEqual(unit.effects, entry.effects, entry.name + ' normalized observation');
}

// JSON-compatible but invalid top-level wire shapes remain distinguishable
// from absence/null/empty and never silently become an empty effects list.
for (const malformed of [false, 0, '', {}, 'Poison']) {
  const unit = normalize(battlePayload(malformed));
  assert.equal(unit.effectsFieldPresent, true);
  assert.equal(unit.effectsFieldState, 'malformed_type');
  assert.equal(unit.effects, null);
}

// A malformed array element is rejected rather than converted into a plausible
// status object or silently discarded.
assert.throws(
  () => normalize(battlePayload([null])),
  error => error && error.code === 'GAME_CLIENT_STATE_OBJECT_MISSING'
);

console.log('R244 effects field-state preservation passed');
