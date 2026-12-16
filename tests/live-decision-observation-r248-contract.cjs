'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');

global.__require = id => require(path.resolve(__dirname, '..', id));

const { buildLiveDecisionObservationResearch248 } =
  require('../runtime/adapters/live_decision_observation.js');

function battlePayload() {
  return {
    ok: true,
    match_id: 7001,
    season_match: { id: 7001 },
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: { user_id: 'u-1', in_match: true, alive: true, skills: [] },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: {
        players_by_num: {
          '1': {
            key: 'ally:1', user_id: 'u-1', alive: true,
            hp: 100, hp_max: 100, tokens: 0, tokens_max: 40,
            advanced_resource: 0, advanced_resource_max: 100,
            advanced_class_name: 'Warrior', advanced_resource_name: 'Rage',
            effects: []
          },
          '2': { key: 'ally:2', alive: true, hp: 80, hp_max: 100 }
        }
      },
      enemy: {
        players_by_num: {
          '1': {
            key: 'enemy:1', user_id: 'enemy-1', alive: true,
            hp: 90, hp_max: 100, role: 'Mage', effects: []
          }
        }
      }
    },
    last_log_id: 12,
    new_logs: []
  };
}

function observe(payload) {
  return buildLiveDecisionObservationResearch248(payload, {
    pageUserId: 'u-1', myBattleSide: 'ally', sinceLogId: 12,
    expectedMatchId: 7001, expectedTurnNo: 4
  });
}

// R244 captures each effect member through own data descriptors. R248 must
// preserve the typed per-member knownness on the same actor row, not only the
// normalized display values.
{
  const payload = battlePayload();
  payload.teams.ally.players_by_num['1'].effects = [
    {
      key: 'poison', kind: 'status', label: 'Poison', turns: 0, value: 0,
      futureSourceField: 'kept-only-as-an-unmodeled-count'
    },
    { key: 'burn', kind: 'status', label: 'Burn', value: false }
  ];
  const before = structuredClone(payload);
  const frame = observe(payload);

  assert.equal(frame.schemaVersion, '1.1.0');
  assert.equal(frame.matchId, 7001);
  assert.equal(frame.currentObservation.turnNo, 4);
  assert.equal(frame.currentObservation.lastLogId, 12);
  assert.equal(frame.qualification.nativeCurrentStateComplete, false);
  assert.equal(frame.qualification.strategicDecisionReady, false);
  assert.equal(frame.qualification.canSubmitStrategicActionFromThisFrame, false);

  const actor = frame.units.find(unit => unit.unitKey === 'ally:1');
  assert.ok(actor);
  assert.equal(actor.side, 'ally');
  assert.equal(actor.slot, '1');
  assert.equal(actor.displayState.effectsFieldPresent, true);
  assert.equal(actor.displayState.effectsFieldState, 'nonempty_array');
  assert.deepEqual(actor.displayState.effects, [
    { key: 'poison', kind: 'status', label: 'Poison', turns: 0, value: '0' },
    { key: 'burn', kind: 'status', label: 'Burn', turns: null, value: 'false' }
  ]);

  assert.deepEqual(actor.effectMemberObservations, [
    {
      observationKind: 'current_roster_effect_member_fields',
      source: 'pvp_battle_state.php',
      temporalScope: 'same_response_roster_snapshot',
      matchId: 7001,
      turnNo: 4,
      observedAtLogId: 12,
      unitKey: 'ally:1',
      side: 'ally',
      slot: '1',
      effectIndex: 0,
      sourcePath: 'teams.ally.players_by_num.1.effects[0]',
      sourceFieldStates: {
        key: 'nonempty_string', kind: 'nonempty_string', label: 'nonempty_string',
        turns: 'number_zero', value: 'number_zero'
      },
      unmodeledMemberCount: 1,
      semantics: 'observed_member_fields_only_no_engine_owner_phase_or_expiry_inference'
    },
    {
      observationKind: 'current_roster_effect_member_fields',
      source: 'pvp_battle_state.php',
      temporalScope: 'same_response_roster_snapshot',
      matchId: 7001,
      turnNo: 4,
      observedAtLogId: 12,
      unitKey: 'ally:1',
      side: 'ally',
      slot: '1',
      effectIndex: 1,
      sourcePath: 'teams.ally.players_by_num.1.effects[1]',
      sourceFieldStates: {
        key: 'nonempty_string', kind: 'nonempty_string', label: 'nonempty_string',
        turns: 'absent', value: 'boolean_false'
      },
      unmodeledMemberCount: 0,
      semantics: 'observed_member_fields_only_no_engine_owner_phase_or_expiry_inference'
    }
  ]);

  for (const row of actor.effectMemberObservations) {
    assert.equal(row.matchId, frame.matchId);
    assert.equal(row.turnNo, frame.currentObservation.turnNo);
    assert.equal(row.observedAtLogId, frame.currentObservation.lastLogId);
    assert.equal(row.unitKey, actor.unitKey);
    assert.equal(row.side, actor.side);
    assert.deepEqual(Object.keys(row.sourceFieldStates).sort(),
      ['key', 'kind', 'label', 'turns', 'value'].sort());
    assert.ok(actor.displayState.effects[row.effectIndex]);
  }

  const allyWithoutEffects = frame.units.find(unit => unit.unitKey === 'ally:2');
  assert.equal(allyWithoutEffects.displayState.effectsFieldPresent, false);
  assert.equal(allyWithoutEffects.displayState.effectsFieldState, 'missing');
  assert.equal(allyWithoutEffects.effectMemberObservations, null,
    'missing effect collection remains unknown, not observed-empty');

  const enemyWithEmptyEffects = frame.units.find(unit => unit.unitKey === 'enemy:1');
  assert.equal(enemyWithEmptyEffects.displayState.effectsFieldPresent, true);
  assert.equal(enemyWithEmptyEffects.displayState.effectsFieldState, 'empty_array');
  assert.deepEqual(enemyWithEmptyEffects.effectMemberObservations, [],
    'explicit empty effect collection remains a complete empty observation');

  assert.deepEqual(payload, before, 'R248 observation must not mutate the same-response source');
}

// Null remains distinct from an absent collection and from an observed [].
{
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'].effects = null;
  const frame = observe(payload);
  const enemy = frame.units.find(unit => unit.unitKey === 'enemy:1');
  assert.equal(enemy.displayState.effectsFieldPresent, true);
  assert.equal(enemy.displayState.effectsFieldState, 'null');
  assert.equal(enemy.displayState.effects, null);
  assert.equal(enemy.effectMemberObservations, null);
}

console.log('R248 actor-bound current-roster effect-member observation contract passed.');
