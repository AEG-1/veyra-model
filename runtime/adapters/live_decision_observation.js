
'use strict';

/**
 * Research248: bind the current viewer-relative battle state (R244) and the
 * ordered detailed event observations from the same state response (R246).
 *
 * This is a live observation frame, not a deterministic simulator state.
 * It never imports historical R247 manifest loadouts into a live decision and
 * never promotes exchange-scoped formula values into current combat stats.
 */

const gameClientState = __require("runtime/adapters/game_client_state_adapter.js");
const { normalizeGameClientBattleState, resolveGameClientMatchIdentity } = gameClientState;
const { extractLiveCombatStatObservationsResearch246 } = __require("runtime/adapters/live_combat_stat_observation.js");
const EFFECT_MEMBER_FIELDS = Object.freeze(['key', 'kind', 'label', 'turns', 'value']);
const CONTROLLED_ACTOR_PROFILE_SOURCE_FIELDS = Object.freeze([
  Object.freeze({ channel: 'attackCore', sourceField: 'attack_core_effective' }),
  Object.freeze({ channel: 'attackEquipment', sourceField: 'equipment_attack' }),
  Object.freeze({ channel: 'petAttackContribution', sourceField: 'pet_attack_contribution' }),
  Object.freeze({ channel: 'defenseCore', sourceField: 'defense_core_effective' }),
  Object.freeze({ channel: 'defenseEquipment', sourceField: 'equipment_defense' }),
  Object.freeze({ channel: 'petDefenseContribution', sourceField: 'pet_defense_contribution' }),
  Object.freeze({ channel: 'petDefenseRaw', sourceField: 'pet_defense_raw_total' })
]);

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireMatchIdentity(payload, expectedMatchId = null) {
  try {
    return resolveGameClientMatchIdentity(payload, { expectedMatchId });
  } catch (error) {
    const codes = {
      GAME_CLIENT_MATCH_IDENTITY_INVALID: 'R248_MATCH_ID_INVALID',
      GAME_CLIENT_MATCH_IDENTITY_REQUIRED: 'R248_MATCH_ID_REQUIRED',
      GAME_CLIENT_MATCH_IDENTITY_CONFLICT: 'R248_MATCH_ID_CONFLICT',
      GAME_CLIENT_MATCH_IDENTITY_MISMATCH: 'R248_MATCH_ID_MISMATCH'
    };
    if (codes[error && error.code]) error.code = codes[error.code];
    throw error;
  }
}

function optionalNonNegative(value, path) {
  if (value == null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    fail('R248_DISPLAY_NUMBER_INVALID', `${path} must be a finite nonnegative number when present`, { path, value });
  }
  return number;
}

function requireSinceLogId(value) {
  if (value == null || value === '') {
    fail('R248_SINCE_LOG_ID_REQUIRED', 'the exact since_log_id used for this poll is required', { value: value ?? null });
  }
  const sinceLogId = Number(value);
  if (!Number.isSafeInteger(sinceLogId) || sinceLogId < 0) {
    fail('R248_SINCE_LOG_ID_REQUIRED', 'the exact since_log_id used for this poll is required', { value: value ?? null });
  }
  return sinceLogId;
}

function appendUnitEvidence(target, unitKey, evidence) {
  if (!unitKey) return false;
  const unit = target.get(String(unitKey));
  if (!unit) return false;
  unit.exchangeEvidence.push(evidence);
  return true;
}

function projectCurrentRosterEffectMemberObservations(unit, { matchId, turnNo, lastLogId }) {
  // R244 has already normalized and own-data-validated these aligned arrays.
  // Missing/null/malformed effects remain unavailable; [] remains observed-empty.
  if (!Array.isArray(unit.effects)
      || !Array.isArray(unit.effectMemberFieldObservations)) return null;
  if (unit.effects.length !== unit.effectMemberFieldObservations.length) {
    fail('R248_EFFECT_OBSERVATION_INCONSISTENT',
      'R244 normalized effect values and source-field observations must remain index-aligned', {
        unitKey: unit.key, side: unit.side
      });
  }

  return unit.effectMemberFieldObservations.map((member, effectIndex) => {
    if (!isRecord(member) || !isRecord(member.sourceFieldStates)
        || !Number.isSafeInteger(member.unmodeledMemberCount)
        || member.unmodeledMemberCount < 0) {
      fail('R248_EFFECT_OBSERVATION_INCONSISTENT',
        'R244 effect-member provenance must have the normalized field-state shape', {
          unitKey: unit.key, side: unit.side, effectIndex
        });
    }

    const sourceFieldStates = {};
    for (const field of EFFECT_MEMBER_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(member.sourceFieldStates, field)
          || typeof member.sourceFieldStates[field] !== 'string') {
        fail('R248_EFFECT_OBSERVATION_INCONSISTENT',
          'R244 effect-member provenance is missing a recognized source-field state', {
            unitKey: unit.key, side: unit.side, effectIndex, field
          });
      }
      sourceFieldStates[field] = member.sourceFieldStates[field];
    }

    return {
      observationKind: 'current_roster_effect_member_fields',
      source: 'pvp_battle_state.php',
      temporalScope: 'same_response_roster_snapshot',
      matchId,
      turnNo,
      observedAtLogId: lastLogId,
      unitKey: unit.key,
      side: unit.side,
      slot: unit.slot,
      effectIndex,
      sourcePath: 'teams.' + unit.side + '.players_by_num.' + unit.slot
        + '.effects[' + effectIndex + ']',
      sourceFieldStates,
      unmodeledMemberCount: member.unmodeledMemberCount,
      semantics: 'observed_member_fields_only_no_engine_owner_phase_or_expiry_inference'
    };
  });
}

function projectCurrentViewerCombatProfile(state, eventEvidence, myBattleSide) {
  const requiredChannelCount = CONTROLLED_ACTOR_PROFILE_SOURCE_FIELDS.length;
  const profileIdentity = {
    source: 'pvp_battle_state.php_via_R246_current_roster_snapshot',
    temporalScope: 'same_response_roster_snapshot',
    matchId: eventEvidence.matchId,
    turnNo: eventEvidence.turnNo,
    observedAtLogId: eventEvidence.lastLogId,
    requiredChannelCount
  };

  // Never expose a roster profile for an opponent merely because that unit is
  // currently acting. All four viewer/turn bindings must hold first.
  if (state.decision.isViewerTurn !== true
      || state.decision.meUserIdMatchesPageUserId !== true
      || state.turn.side !== myBattleSide
      || typeof state.turn.key !== 'string') {
    const unavailableChannels = [];
    for (let index = 0; index < CONTROLLED_ACTOR_PROFILE_SOURCE_FIELDS.length; index += 1) {
      unavailableChannels.push(CONTROLLED_ACTOR_PROFILE_SOURCE_FIELDS[index].channel);
    }
    return {
      schemaVersion: '1.0.0',
      observationKind: 'controlled_actor_combat_profile_channels',
      ...profileIdentity,
      status: 'not_current_viewer_turn',
      actor: null,
      channels: null,
      completeness: {
        requiredChannelCount,
        observedChannelCount: 0,
        allRequiredSourceChannelsObserved: false,
        unavailableChannels
      },
      readiness: {
        currentViewerTurnBound: false,
        sourceChannelsReadyForObservation: false,
        nativeEngineBaseInputsReady: false,
        nativeCandidateEligibilityGateReady: false,
        reasonCode: 'current_turn_is_not_bound_to_the_current_viewer'
      },
      semantics: 'no_roster_profile_values_are_exported_outside_the_exact_current_viewer_turn'
    };
  }

  let stateActor = null;
  let stateActorMatches = 0;
  const viewerSideRoster = state.teams[myBattleSide];
  for (let index = 0; index < viewerSideRoster.length; index += 1) {
    const candidate = viewerSideRoster[index];
    if (candidate.key === state.turn.key) {
      stateActor = candidate;
      stateActorMatches += 1;
    }
  }
  if (stateActorMatches !== 1 || !stateActor) {
    fail('R248_CONTROLLED_PROFILE_ACTOR_BINDING_INVALID',
      'the current viewer turn key must resolve to exactly one unit on the viewer side', {
        actorUnitKey: state.turn.key,
        actorSide: myBattleSide,
        matchCount: stateActorMatches
      });
  }

  let sourceRow = null;
  let sourceRows = 0;
  for (let index = 0; index < eventEvidence.rosterState.length; index += 1) {
    const candidate = eventEvidence.rosterState[index];
    if (candidate.unitKey === stateActor.key
        && candidate.side === myBattleSide
        && String(candidate.slot) === String(stateActor.slot)) {
      sourceRow = candidate;
      sourceRows += 1;
    }
  }
  if (sourceRows !== 1 || !sourceRow
      || sourceRow.matchId !== eventEvidence.matchId
      || sourceRow.turnNo !== eventEvidence.turnNo
      || sourceRow.observedAtLogId !== eventEvidence.lastLogId) {
    fail('R248_CONTROLLED_PROFILE_SOURCE_BINDING_INVALID',
      'the R246 profile row must match the exact R244 viewer actor and same-response watermark', {
        actorUnitKey: stateActor.key,
        actorSide: stateActor.side,
        actorSlot: stateActor.slot,
        sourceRowCount: sourceRows
      });
  }

  const fieldStates = isRecord(sourceRow.combatStatFieldStates)
    ? sourceRow.combatStatFieldStates : {};
  const values = isRecord(sourceRow.combatStatValues) ? sourceRow.combatStatValues : {};
  const channels = {};
  const unavailableChannels = [];
  let observedChannelCount = 0;

  for (let index = 0; index < CONTROLLED_ACTOR_PROFILE_SOURCE_FIELDS.length; index += 1) {
    const spec = CONTROLLED_ACTOR_PROFILE_SOURCE_FIELDS[index];
    const sourceFieldState = Object.prototype.hasOwnProperty.call(fieldStates, spec.sourceField)
      ? fieldStates[spec.sourceField] : 'not_captured';
    const hasOwnValue = Object.prototype.hasOwnProperty.call(values, spec.sourceField);
    const rawValue = hasOwnValue ? values[spec.sourceField] : undefined;
    let knownness = 'not_captured';
    let observedValue = null;

    if (sourceFieldState === 'absent') {
      knownness = 'absent';
    } else if (sourceFieldState === 'inherited') {
      knownness = 'inherited_not_own_data';
    } else if (sourceFieldState === 'reflection_error') {
      knownness = 'reflection_error';
    } else if (!hasOwnValue) {
      knownness = 'not_captured';
    } else if (rawValue === null) {
      knownness = 'explicit_null';
    } else if (rawValue === undefined) {
      knownness = 'explicit_undefined';
    } else if (typeof rawValue === 'number' && Number.isFinite(rawValue) && rawValue >= 0) {
      knownness = rawValue === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive';
      observedValue = rawValue;
      observedChannelCount += 1;
    } else {
      knownness = typeof rawValue === 'number'
        ? 'malformed_nonnegative_numeric_value' : 'malformed_non_numeric_value';
    }

    if (knownness !== 'observed_numeric_zero' && knownness !== 'observed_numeric_positive') {
      unavailableChannels.push(spec.channel);
    }
    channels[spec.channel] = {
      sourceField: spec.sourceField,
      sourceFieldState,
      sourcePath: 'teams.' + myBattleSide + '.players_by_num.' + String(stateActor.slot)
        + '.' + spec.sourceField,
      knownness,
      value: observedValue,
      evidenceClass: observedValue === null ? 'unknown' : 'observed_context',
      temporalScope: 'same_response_roster_snapshot',
      semantics: 'current_roster_profile_value_not_native_engine_base_stat_input'
    };
  }

  const allRequiredSourceChannelsObserved = observedChannelCount === requiredChannelCount;
  return {
    schemaVersion: '1.0.0',
    observationKind: 'controlled_actor_combat_profile_channels',
    ...profileIdentity,
    status: allRequiredSourceChannelsObserved ? 'all_required_source_channels_observed'
      : observedChannelCount > 0 ? 'partial_source_channels_observed'
        : 'no_source_channel_values_observed',
    actor: {
      unitKey: stateActor.key,
      side: myBattleSide,
      slot: String(stateActor.slot)
    },
    channels,
    completeness: {
      requiredChannelCount,
      observedChannelCount,
      allRequiredSourceChannelsObserved,
      unavailableChannels
    },
    readiness: {
      currentViewerTurnBound: true,
      sourceChannelsReadyForObservation: allRequiredSourceChannelsObserved,
      nativeEngineBaseInputsReady: false,
      nativeCandidateEligibilityGateReady: false,
      reasonCode: 'current_roster_profile_channels_are_not_validated_native_engine_base_stat_inputs'
    },
    semantics: 'effective_roster_profile_values_are_source_observed_but_not_promoted_to_engine_base_stats_or_action_gates'
  };
}

function buildLiveDecisionObservationResearch248(payload, {
  myBattleSide,
  pageUserId,
  allyLayout,
  enemyLayout,
  isSoloBattle,
  sinceLogId,
  expectedMatchId = null,
  expectedTurnNo = null
} = {}) {
  if (!isRecord(payload)) fail('R248_STATE_PAYLOAD_REQUIRED', 'payload must be the current pvp_battle_state response');
  const requestCursor = requireSinceLogId(sinceLogId);
  const matchIdentity = requireMatchIdentity(payload, expectedMatchId);
  const matchId = matchIdentity.matchId;

  const state = normalizeGameClientBattleState(payload, {
    myBattleSide, pageUserId, allyLayout, enemyLayout, isSoloBattle
  });
  const eventEvidence = extractLiveCombatStatObservationsResearch246(payload, { sinceLogId: requestCursor });
  if (String(eventEvidence.matchId) !== String(matchId)) {
    fail('R248_CROSS_ADAPTER_MATCH_MISMATCH', 'R244 and R246 resolved different match identities', {
      stateMatchId: matchId, eventMatchId: eventEvidence.matchId
    });
  }
  if (state.match.turnNo !== eventEvidence.turnNo) {
    fail('R248_TURN_CURSOR_MISMATCH', 'R244 and R246 resolved different turn numbers from the same payload', {
      stateTurnNo: state.match.turnNo, eventTurnNo: eventEvidence.turnNo
    });
  }
  if (state.stream.lastLogId !== eventEvidence.lastLogId) {
    fail('R248_LOG_CURSOR_MISMATCH', 'R244 and R246 resolved different last-log cursors', {
      stateLastLogId: state.stream.lastLogId, eventLastLogId: eventEvidence.lastLogId
    });
  }
  if (expectedTurnNo != null && Number(expectedTurnNo) !== state.match.turnNo) {
    fail('R248_TURN_CHANGED', 'current state turn differs from the caller expected turn', {
      expectedTurnNo: Number(expectedTurnNo), actualTurnNo: state.match.turnNo
    });
  }
  const controlledActorProfile = projectCurrentViewerCombatProfile(state, eventEvidence, myBattleSide);

  const allUnits = [...state.teams.ally, ...state.teams.enemy];
  const byUnitKey = new Map();
  for (const unit of allUnits) {
    if (byUnitKey.has(unit.key)) {
      fail('R248_DUPLICATE_CURRENT_UNIT_KEY', 'the current roster contains a duplicate battle key', {
        unitKey: unit.key, firstSide: byUnitKey.get(unit.key).side, secondSide: unit.side
      });
    }
    const rawUnit = payload.teams?.[unit.side]?.players_by_num?.[unit.slot] ?? {};
    const shield = optionalNonNegative(rawUnit.shield, `teams.${unit.side}.players_by_num.${unit.slot}.shield`);
    byUnitKey.set(unit.key, {
      unitKey: unit.key,
      side: unit.side,
      slot: unit.slot,
      displayState: {
        username: unit.username,
        role: rawUnit.role == null ? null : String(rawUnit.role),
        hp: unit.hp,
        hpMax: unit.hpMax,
        alive: unit.alive,
        shield,
        shieldObservationScope: rawUnit.shield == null
          ? 'not_present_in_current_roster_payload'
          : 'current_aggregate_value_not_source_owned_shield_layer_ledger',
        tokens: unit.tokens,
        advancedClassName: unit.advancedClassName,
        advancedResourceName: unit.advancedResourceName,
        advancedResource: unit.advancedResource,
        advancedResourceMax: unit.advancedResourceMax,
        effects: unit.effects,
        effectsFieldPresent: unit.effectsFieldPresent === true,
        effectsFieldState: unit.effectsFieldState || 'unknown'
      },
      effectMemberObservations: projectCurrentRosterEffectMemberObservations(unit, {
        matchId,
        turnNo: state.match.turnNo,
        lastLogId: state.stream.lastLogId
      }),
      combatStats: {
        status: 'unknown_not_reconstructed_from_current_state_response',
        attack: null,
        defense: null,
        equipment: null,
        pet: null
      },
      exchangeEvidence: [],
      nonAttackEventRefs: []
    });
  }

  let matchedFormulaRoles = 0;
  let unmatchedFormulaRoles = 0;
  for (const attack of eventEvidence.attackObservations) {
    const actorMatched = appendUnitEvidence(byUnitKey, attack.actor.unitKey, {
      logId: attack.logId,
      role: 'actor',
      skillName: attack.skill.name,
      temporalScope: attack.temporalScope,
      attack: attack.actorCombatStats.attack,
      defense: attack.actorCombatStats.defense,
      source: 'R246_attack_formula_snapshot'
    });
    const targetMatched = appendUnitEvidence(byUnitKey, attack.target.unitKey, {
      logId: attack.logId,
      role: 'target',
      skillName: attack.skill.name,
      temporalScope: attack.temporalScope,
      attack: attack.targetCombatStats.attack,
      defense: attack.targetCombatStats.defense,
      source: 'R246_attack_formula_snapshot'
    });
    matchedFormulaRoles += Number(actorMatched) + Number(targetMatched);
    unmatchedFormulaRoles += Number(!actorMatched) + Number(!targetMatched);
  }

  const eventCollections = [
    ['effect', eventEvidence.effectObservations],
    ['resource', eventEvidence.resourceObservations],
    ['support', eventEvidence.supportObservations]
  ];
  let matchedNonAttackEventRefs = 0;
  let unmatchedNonAttackEventRefs = 0;
  for (const [eventType, rows] of eventCollections) {
    for (const row of rows) {
      const ref = { eventType, logId: row.logId, temporalScope: row.temporalScope };
      const actorKey = row.actor?.key == null ? null : String(row.actor.key);
      const targetKey = row.target?.key == null ? null : String(row.target.key);
      const keys = [...new Set([actorKey, targetKey].filter(Boolean))];
      if (!keys.length) {
        unmatchedNonAttackEventRefs += 1;
        continue;
      }
      for (const key of keys) {
        const unit = byUnitKey.get(key);
        if (!unit) {
          unmatchedNonAttackEventRefs += 1;
          continue;
        }
        unit.nonAttackEventRefs.push(ref);
        matchedNonAttackEventRefs += 1;
      }
    }
  }

  const units = [...byUnitKey.values()].map(unit => ({
    ...unit,
    exchangeEvidence: unit.exchangeEvidence.sort((a, b) => a.logId - b.logId),
    nonAttackEventRefs: unit.nonAttackEventRefs.sort((a, b) => a.logId - b.logId)
  }));
  const responseBatchContiguous = eventEvidence.cursor.status === 'contiguous_response_batch_only';
  const blockers = [
    'current_roster_profile_channels_are_not_validated_native_engine_base_stat_inputs',
    'exchange_formula_observations_are_historical_exchange_snapshots_not_current_stat_profiles',
    'aggregate_shield_value_is_not_source_owned_shield_layer_ownership_or_expiry',
    'status_effect_current_display_does_not_supply_all_source_owner_and_scheduler_lifecycle_fields',
    'current_me_skills_is_the_viewer_inventory_not_the_opponent_private_inventory',
    'client_target_affordances_are_not_server_authoritative_legal_action_parity'
  ];
  if (!responseBatchContiguous) blockers.unshift('current_response_log_batch_has_cursor_gaps');
  if (controlledActorProfile.status === 'not_current_viewer_turn') {
    blockers.push('current_viewer_profile_not_bound_on_non_viewer_turn');
  } else if (!controlledActorProfile.completeness.allRequiredSourceChannelsObserved) {
    blockers.push('current_viewer_profile_has_unknown_or_malformed_source_channels');
  }
  if (unmatchedFormulaRoles) blockers.push('some_formula_actor_or_target_keys_do_not_match_the_current_roster');
  if (unmatchedNonAttackEventRefs) blockers.push('some_detailed_event_actor_or_target_keys_do_not_match_the_current_roster');

  return {
    schemaVersion: '1.2.0',
    source: 'shared_live_decision_observation_research248',
    matchId,
    matchIdentity,
    currentObservation: {
      turnNo: state.match.turnNo,
      lastLogId: eventEvidence.lastLogId,
      requestedSinceLogId: requestCursor,
      observedAtMs: null,
      timestampStatus: 'no_server_response_timestamp_supplied_to_this_adapter'
    },
    observer: {
      myBattleSide,
      opponentSide: myBattleSide === 'ally' ? 'enemy' : 'ally',
      pageUserId: String(pageUserId),
      pageUserIdType: typeof pageUserId,
      turnUnitKey: state.turn.key,
      isViewerTurn: state.decision.isViewerTurn,
      canSubmitManualAction: state.decision.canSubmitManualAction,
      canSubmitServerRequest: state.decision.canSubmitServerRequest,
      sideOrientationSource: 'explicit_current_game_page_context_not_historical_manifest'
    },
    currentMatch: state.match,
    currentViewer: {
      ...state.me,
      skillInventoryScope: 'current_viewer_only',
      opponentPrivateSkillInventory: null
    },
    currentTurn: state.turn,
    controlledActorProfile,
    teams: {
      ally: state.teams.ally.map(unit => unit.key),
      enemy: state.teams.enemy.map(unit => unit.key)
    },
    units,
    clientAffordances: {
      selectableTargetPools: state.clientSelectableTargetPools,
      actionCandidates: state.clientActionCandidates,
      evidenceScope: 'frontend_optimistic_affordances_not_server_authoritative_legality'
    },
    eventEvidence: {
      cursor: eventEvidence.cursor,
      logRows: eventEvidence.logRows,
      attackObservations: eventEvidence.attackObservations,
      effectObservations: eventEvidence.effectObservations,
      resourceObservations: eventEvidence.resourceObservations,
      supportObservations: eventEvidence.supportObservations,
      matchedFormulaRoles,
      unmatchedFormulaRoles,
      matchedNonAttackEventRefs,
      unmatchedNonAttackEventRefs
    },
    qualification: {
      currentRosterObserved: true,
      viewerPerspectiveResolved: true,
      responseBatchContiguous,
      responseBatchOnly: true,
      fullMatchHistoryCertified: false,
      currentCombatantBaseStatsComplete: false,
      controlledActorProfileSourceChannelsObserved: controlledActorProfile.completeness.observedChannelCount,
      controlledActorProfileSourceChannelsComplete: controlledActorProfile.completeness.allRequiredSourceChannelsObserved,
      sourceOwnedEffectAndShieldLifecycleComplete: false,
      nativeCurrentStateComplete: false,
      serverLegalActionSetVerified: false,
      strategicDecisionReady: false,
      canSubmitStrategicActionFromThisFrame: false,
      blockers
    },
    semantics: {
      currentRoster: 'viewer-relative_state_response_observation_at_last_log_cursor',
      controlledActorProfile: 'same_response_current_viewer_turn_profile_fields_only_effective_values_no_engine_base_stat_binding',
      rosterEffects: 'same-response_actor-bound_member_field_states_only_not_engine_ledger_state',
      aggregateShield: 'current_observed_aggregate_only_not_source_owned_layer_ledger',
      formulaEvidence: 'per-exchange_evidence_only_no_current_stat_promotion',
      historicalR247Loadouts: 'not_imported_into_live_decision_frame',
      enemySkillInventory: 'not_visible_through_current_me.skills_contract',
      actionCandidates: 'page_button_affordances_only_not_server_legality'
    }
  };
}

module.exports = { buildLiveDecisionObservationResearch248 };

