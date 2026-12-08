'use strict';

const assert = require('node:assert/strict');
const {
  buildGameClientNativeEngineInputResearch244,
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
  const expectedMemberObservations = entry.state === 'empty_array' ? [] : null;
  if (entry.state === 'nonempty_array') {
    assert.deepEqual(unit.effectMemberFieldObservations, [{
      sourceFieldStates: {
        key: 'nonempty_string',
        kind: 'nonempty_string',
        label: 'nonempty_string',
        turns: 'number_positive',
        value: 'number_positive'
      },
      unmodeledMemberCount: 0
    }], entry.name + ' per-member source field states');
  } else {
    assert.deepEqual(unit.effectMemberFieldObservations, expectedMemberObservations,
      entry.name + ' per-member source field state disposition');
  }
}

// Member-level field states must retain absent vs null, empty vs nonempty,
// explicit numeric zero vs string "0", false booleans and unmodeled key counts.
const memberStatePayload = battlePayload([
  { kind: null, label: '', turns: 0, value: false },
  { key: 0, kind: true, label: [], turns: '0', value: { fixture: true } },
  { key: '', kind: 'Burn', label: 'Burn', turns: null, value: null, unmodeled_member: 'private-value' },
  { key: undefined, kind: 'Frostfire', label: 'Frostfire', turns: 1, value: 0 },
  { key: '  ', kind: 'Burn', label: '  ', turns: 1, value: {} },
  { key: ['opaque-key'], kind: [], label: { fixture: true }, turns: 1, value: -2 },
  { key: 'Shield', kind: 'Shield', label: 'Shield', turns: 1, value: Number.POSITIVE_INFINITY }
]);
const memberStateUnit = normalize(memberStatePayload);
assert.deepEqual(memberStateUnit.effectMemberFieldObservations, [
  {
    sourceFieldStates: {
      key: 'absent',
      kind: 'null',
      label: 'empty_string',
      turns: 'number_zero',
      value: 'boolean_false'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'number_zero',
      kind: 'boolean_true',
      label: 'empty_array',
      turns: 'nonempty_string',
      value: 'nonempty_object'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'empty_string',
      kind: 'nonempty_string',
      label: 'nonempty_string',
      turns: 'null',
      value: 'null'
    },
    unmodeledMemberCount: 1
  },
  {
    sourceFieldStates: {
      key: 'undefined',
      kind: 'nonempty_string',
      label: 'nonempty_string',
      turns: 'number_positive',
      value: 'number_zero'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'empty_string',
      kind: 'nonempty_string',
      label: 'empty_string',
      turns: 'number_positive',
      value: 'empty_object'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'nonempty_array',
      kind: 'empty_array',
      label: 'nonempty_object',
      turns: 'number_positive',
      value: 'number_negative'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'nonempty_string',
      kind: 'nonempty_string',
      label: 'nonempty_string',
      turns: 'number_positive',
      value: 'non_finite_number'
    },
    unmodeledMemberCount: 0
  }
]);
assert.equal(memberStateUnit.effects[0].turns, 0,
  'the existing normalized value remains unchanged when its source state is explicit numeric zero');
assert.equal(memberStateUnit.effects[0].value, 'false',
  'the existing normalized display value remains backward-compatible while its boolean source type is explicit');
assert.equal(memberStateUnit.effects[1].turns, 0,
  'string zero keeps its existing normalized numeric behavior while remaining distinguishable in source state');
const memberObservationsJson = JSON.stringify(memberStateUnit.effectMemberFieldObservations);
assert.equal(memberObservationsJson.includes('unmodeled_member'), false,
  'unmodeled source member names are not emitted');
assert.equal(memberObservationsJson.includes('private-value'), false,
  'unmodeled source member values are not emitted');

// Source member-state metadata is diagnostic-only and must not enter Engine rules.
const nativePayload = battlePayload([{
  key: 'poison:1', kind: 'Poison', label: 'Poison', turns: 2, value: 10
}]);
const nativeInput = buildGameClientNativeEngineInputResearch244({
  payload: nativePayload,
  pageUserId: 'viewer-1',
  myBattleSide: 'ally'
});
const nativeActor = nativeInput.roster.find(unit => unit.side === 'ally');
assert.ok(nativeActor);
assert.equal(nativeActor.effectsFieldState, 'nonempty_array');
assert.deepEqual(nativeActor.effects, [expectedObservedEffect]);
assert.equal(Object.prototype.hasOwnProperty.call(nativeActor, 'effectMemberFieldObservations'), false,
  'source member-state metadata is not forwarded into the Engine input');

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
