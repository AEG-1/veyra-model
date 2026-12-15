'use strict';

// This is a synthetic negative-contract fixture, not a capture of the game's
// Witch Hunt payload format. Until the current-client source contract exposes
// mark state and owner eligibility, neither may be inferred from generic rows.
require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');

function battlePayload() {
  return {
    ok: true,
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'u-1',
      in_match: true,
      alive: true,
      skills: []
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: {
        players_by_num: {
          '1': {
            key: 'ally:1',
            user_id: 'u-1',
            alive: true,
            hp: 100,
            hp_max: 100,
            advanced_class_name: 'Inquisitor',
            effects: []
          }
        }
      },
      enemy: {
        players_by_num: {
          '1': {
            key: 'enemy:1',
            user_id: 'enemy-1',
            alive: true,
            hp: 90,
            hp_max: 100,
            role: 'Mage',
            effects: []
          }
        }
      }
    },
    last_log_id: 12,
    new_logs: []
  };
}

function build(payload) {
  return gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
}

function assertNoWitchHuntNativeState(roster, label) {
  assert.equal(roster.length, 2, label + ': complete 1v1 roster');
  for (const unit of roster) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(unit, 'witchHuntEnabled'),
      false,
      label + ': current-client bridge must not synthesize an owner eligibility flag'
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(unit, 'witchMarks'),
      false,
      label + ': current-client bridge must not synthesize a target mark counter'
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(unit.sourceFieldStates, 'witchHuntEnabled'),
      false,
      label + ': unsupported owner flag is not claimed as a mapped source field'
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(unit.sourceFieldStates, 'witchMarks'),
      false,
      label + ': unsupported target counter is not claimed as a mapped source field'
    );
    assert.deepEqual(
      unit.effects,
      [],
      label + ': raw display effects are not installed as Engine-owned effect state'
    );
  }
}

// The normal current-client fixture contains no Witch Hunt fields. Absence
// remains absence in the Native roster rather than becoming false/zero state.
{
  const input = build(battlePayload());
  assertNoWitchHuntNativeState(input.roster, 'absent source fields');
}

// Even adversarial, same-named JSON members do not become trusted Witch Hunt
// source fields merely because a payload contains them. A future projection
// must first add a source-backed allow-list, typed field-state rules and tests.
{
  const payload = battlePayload();
  const ally = payload.teams.ally.players_by_num['1'];
  const enemy = payload.teams.enemy.players_by_num['1'];
  ally.witchHuntEnabled = true;
  enemy.witchMarks = 0;
  ally.effects = [{
    key: 'witch_hunt',
    kind: 'status',
    label: 'Witch Hunt',
    turns: 1,
    value: 'active'
  }];
  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  assert.deepEqual(normalized.teams.ally[0].effects, [{
    key: 'witch_hunt',
    kind: 'status',
    label: 'Witch Hunt',
    turns: 1,
    value: 'active'
  }], 'generic source effect rows remain in the observation projection');
  const input = build(payload);
  assertNoWitchHuntNativeState(input.roster, 'unsupported same-named fields');
  assert.equal(
    Object.prototype.hasOwnProperty.call(input.roster.find(unit => unit.side === 'ally'), 'witchHuntEnabled'),
    false,
    'a generic effect row cannot manufacture an active Witch Hunt owner'
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(input.roster.find(unit => unit.side === 'enemy'), 'witchMarks'),
    false,
    'a raw zero-like counter cannot manufacture a source-backed target mark'
  );
}

console.log('Witch Hunt live-source non-inference contract passed.');
