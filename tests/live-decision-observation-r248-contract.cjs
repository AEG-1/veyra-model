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

  assert.equal(frame.schemaVersion, '1.2.0');
  assert.equal(frame.matchId, 7001);
  assert.equal(frame.currentObservation.turnNo, 4);
  assert.equal(frame.currentObservation.lastLogId, 12);
  assert.equal(frame.qualification.nativeCurrentStateComplete, false);
  assert.equal(frame.qualification.strategicDecisionReady, false);
  assert.equal(frame.qualification.canSubmitStrategicActionFromThisFrame, false);
  assert.equal(frame.controlledActorProfile.status, 'no_source_channel_values_observed');
  assert.equal(frame.controlledActorProfile.completeness.observedChannelCount, 0);
  assert.equal(frame.controlledActorProfile.readiness.nativeEngineBaseInputsReady, false);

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


 // A complete source row is projected only for the exact current viewer actor.
 // The seven values retain their source-field identity, same-response watermark,
 // and zero/positive distinction; they are not native Engine base-stat inputs.
{
  const payload = battlePayload();
  const actor = payload.teams.ally.players_by_num['1'];
  Object.assign(actor, {
    attack_core_effective: 0,
    equipment_attack: 24,
    pet_attack_contribution: 3,
    defense_core_effective: 17,
    equipment_defense: 12,
    pet_defense_contribution: 2,
    pet_defense_raw_total: 4
  });
  payload.teams.enemy.players_by_num['1'].attack_core_effective = 999999;
  const before = structuredClone(payload);
  const frame = observe(payload);
  const profile = frame.controlledActorProfile;

  assert.equal(profile.schemaVersion, '1.0.0');
  assert.equal(profile.observationKind, 'controlled_actor_combat_profile_channels');
  assert.equal(profile.status, 'all_required_source_channels_observed');
  assert.equal(profile.matchId, frame.matchId);
  assert.equal(profile.turnNo, frame.currentObservation.turnNo);
  assert.equal(profile.observedAtLogId, frame.currentObservation.lastLogId);
  assert.deepEqual(profile.actor, { unitKey: 'ally:1', side: 'ally', slot: '1' });
  assert.equal(profile.completeness.requiredChannelCount, 7);
  assert.equal(profile.completeness.observedChannelCount, 7);
  assert.equal(profile.completeness.allRequiredSourceChannelsObserved, true);
  assert.deepEqual(profile.completeness.unavailableChannels, []);

  assert.deepEqual(profile.channels.attackCore, {
    sourceField: 'attack_core_effective',
    sourceFieldState: 'number_zero',
    sourcePath: 'teams.ally.players_by_num.1.attack_core_effective',
    knownness: 'observed_numeric_zero',
    value: 0,
    evidenceClass: 'observed_context',
    temporalScope: 'same_response_roster_snapshot',
    semantics: 'current_roster_profile_value_not_native_engine_base_stat_input'
  });
  assert.equal(profile.channels.attackEquipment.value, 24);
  assert.equal(profile.channels.petAttackContribution.value, 3);
  assert.equal(profile.channels.defenseCore.value, 17);
  assert.equal(profile.channels.defenseEquipment.value, 12);
  assert.equal(profile.channels.petDefenseContribution.value, 2);
  assert.equal(profile.channels.petDefenseRaw.value, 4);
  assert.equal(profile.channels.attackEquipment.knownness, 'observed_numeric_positive');

  assert.equal(profile.readiness.currentViewerTurnBound, true);
  assert.equal(profile.readiness.sourceChannelsReadyForObservation, true);
  assert.equal(profile.readiness.nativeEngineBaseInputsReady, false);
  assert.equal(profile.readiness.nativeCandidateEligibilityGateReady, false);
  assert.equal(frame.qualification.controlledActorProfileSourceChannelsObserved, 7);
  assert.equal(frame.qualification.controlledActorProfileSourceChannelsComplete, true);
  assert.equal(frame.qualification.currentCombatantBaseStatsComplete, false);
  assert.equal(frame.qualification.nativeCurrentStateComplete, false);
  assert.equal(frame.qualification.serverLegalActionSetVerified, false);
  assert.equal(frame.qualification.strategicDecisionReady, false);
  assert.equal(frame.qualification.canSubmitStrategicActionFromThisFrame, false);
  assert.ok(frame.units.every(unit =>
    unit.combatStats.status === 'unknown_not_reconstructed_from_current_state_response'
      && unit.combatStats.attack === null
      && unit.combatStats.defense === null
  ), 'profile channels must not silently populate the per-unit Engine combat-stat projection');
  assert.deepEqual(payload, before, 'profile projection must not mutate its same-response source');
}

// Explicit null, undefined, absent, inherited and malformed values remain
// distinct. A malformed/partial profile never reports readiness or fills an
// unavailable channel with a default.
{
  const payload = battlePayload();
  const actor = payload.teams.ally.players_by_num['1'];
  actor.attack_core_effective = null;
  actor.equipment_attack = 0;
  actor.pet_attack_contribution = '5';
  actor.defense_core_effective = 11;
  actor.equipment_defense = undefined;
  actor.pet_defense_contribution = -1;
  Object.setPrototypeOf(actor, { pet_defense_raw_total: 88 });
  const frame = observe(payload);
  const profile = frame.controlledActorProfile;

  assert.equal(profile.status, 'partial_source_channels_observed');
  assert.equal(profile.completeness.observedChannelCount, 2);
  assert.equal(profile.completeness.allRequiredSourceChannelsObserved, false);
  assert.equal(profile.channels.attackCore.knownness, 'explicit_null');
  assert.equal(profile.channels.attackCore.value, null);
  assert.equal(profile.channels.attackEquipment.knownness, 'observed_numeric_zero');
  assert.equal(profile.channels.attackEquipment.value, 0);
  assert.equal(profile.channels.petAttackContribution.knownness, 'malformed_non_numeric_value');
  assert.equal(profile.channels.petAttackContribution.value, null);
  assert.equal(profile.channels.defenseCore.knownness, 'observed_numeric_positive');
  assert.equal(profile.channels.defenseCore.value, 11);
  assert.equal(profile.channels.defenseEquipment.knownness, 'explicit_undefined');
  assert.equal(profile.channels.defenseEquipment.value, null);
  assert.equal(profile.channels.petDefenseContribution.knownness, 'malformed_nonnegative_numeric_value');
  assert.equal(profile.channels.petDefenseContribution.value, null);
  assert.equal(profile.channels.petDefenseRaw.knownness, 'inherited_not_own_data');
  assert.equal(profile.channels.petDefenseRaw.value, null);
  assert.deepEqual(profile.completeness.unavailableChannels, [
    'attackCore', 'petAttackContribution', 'defenseEquipment',
    'petDefenseContribution', 'petDefenseRaw'
  ]);
  assert.equal(profile.readiness.sourceChannelsReadyForObservation, false);
  assert.equal(profile.readiness.nativeEngineBaseInputsReady, false);
  assert.equal(frame.qualification.controlledActorProfileSourceChannelsComplete, false);
  assert.equal(frame.qualification.currentCombatantBaseStatsComplete, false);
  assert.equal(frame.qualification.strategicDecisionReady, false);
}

// On an opponent turn, even an explicit opponent profile stays private. The
// R248 decision frame exposes no roster profile values without viewer binding.
{
  const payload = battlePayload();
  payload.teams.ally.players_by_num['1'].attack_core_effective = 222;
  payload.teams.enemy.players_by_num['1'].attack_core_effective = 987654;
  payload.turn = { user_id: 'enemy-1', side: 'enemy', key: 'enemy:1' };
  const frame = observe(payload);
  const profile = frame.controlledActorProfile;

  assert.equal(frame.observer.isViewerTurn, false);
  assert.equal(profile.status, 'not_current_viewer_turn');
  assert.equal(profile.actor, null);
  assert.equal(profile.channels, null);
  assert.equal(profile.completeness.observedChannelCount, 0);
  assert.equal(profile.readiness.currentViewerTurnBound, false);
  assert.equal(profile.readiness.nativeEngineBaseInputsReady, false);
  assert.equal(frame.qualification.controlledActorProfileSourceChannelsObserved, 0);
  assert.equal(frame.qualification.controlledActorProfileSourceChannelsComplete, false);
  assert.ok(frame.units.every(unit =>
    unit.combatStats.status === 'unknown_not_reconstructed_from_current_state_response'
  ));
}

console.log('R248 actor-bound current-roster effect-member and controlled-profile observation contract passed.');
