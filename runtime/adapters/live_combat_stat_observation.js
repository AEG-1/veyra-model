
'use strict';

const { classifySourceFieldState } = __require("runtime/adapters/source_field_state.js");
const SourceResponseIdentity = __require("runtime/adapters/source_response_identity.js");

/**
 * Read-only ingestion of the live PvP state endpoint's action-formula snapshots.
 *
 * pvp_battle_state.php returns current display state in `teams.*.players_by_num`
 * and (for newly observed attack logs) detailed machine-readable values in
 * `new_logs[].details.formula`. Those formula values are observations at one
 * specific exchange. They are not silently promoted to current/persistent
 * combatant stats, and missing formula fields are never filled from HP, class,
 * damage outcomes, or a previous exchange.
 */

const SOURCE = 'pvp_battle_state.php';
const SIDES = Object.freeze(['ally', 'enemy']);
const issuedObservationBatches = new WeakMap();
const LIVE_OBSERVATION_SET_CONSTRUCTOR = Set;
const LIVE_OBSERVATION_SET_ADD = Set.prototype.add;
const LIVE_OBSERVATION_SET_HAS = Set.prototype.has;
const LIVE_OBSERVATION_REFLECT_APPLY = Reflect.apply;
const LIVE_OBSERVATION_ARRAY_IS_ARRAY = Array.isArray;
const LIVE_OBSERVATION_STRING = String;
const LIVE_OBSERVATION_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const LIVE_OBSERVATION_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const LIVE_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const LIVE_OBSERVATION_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;

function liveObservationSetAdd(set, value) {
  LIVE_OBSERVATION_REFLECT_APPLY(LIVE_OBSERVATION_SET_ADD, set, [value]);
}

function liveObservationSetHas(set, value) {
  return LIVE_OBSERVATION_REFLECT_APPLY(LIVE_OBSERVATION_SET_HAS, set, [value]);
}

function liveObservationSetFromIndexedValues(values) {
  const result = new LIVE_OBSERVATION_SET_CONSTRUCTOR();
  for (let index = 0; index < values.length; index += 1) {
    liveObservationSetAdd(result, values[index]);
  }
  return result;
}

function appendOwnArrayValue(array, value) {
  const index = array.length;
  LIVE_OBSERVATION_OBJECT_DEFINE_PROPERTY(array, index, {
    value, writable: true, enumerable: true, configurable: true
  });
}

function objectFromIndexedEntries(entries) {
  const result = {};
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    result[entry[0]] = entry[1];
  }
  return result;
}

function freezeObservationSnapshot(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  const prototype = Object.getPrototypeOf(value);
  if (!LIVE_OBSERVATION_ARRAY_IS_ARRAY(value) && prototype !== Object.prototype && prototype !== null) {
    fail('R246_OBSERVATION_SNAPSHOT_VALUE_UNSUPPORTED',
      'R246 issued observation snapshots may contain only plain objects and arrays');
  }
  const ownKeys = Reflect.ownKeys(value);
  for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
    const key = ownKeys[keyIndex];
    if (typeof key !== 'string') {
      fail('R246_OBSERVATION_SNAPSHOT_SYMBOL_KEY',
        'R246 issued observation snapshots may not contain symbol-keyed data');
    }
    const descriptor = LIVE_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    const descriptorIsData = descriptor && LIVE_OBSERVATION_REFLECT_APPLY(
      LIVE_OBSERVATION_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value']);
    if (!descriptorIsData) {
      fail('R246_OBSERVATION_SNAPSHOT_ACCESSOR',
        'R246 issued observation snapshots may contain only own data properties');
    }
    freezeObservationSnapshot(descriptor.value, seen);
  }
  return Object.freeze(value);
}

function readIssuedObservationR246Batch(observationBatch, normalizedR244State = null) {
  if (observationBatch === null || typeof observationBatch !== 'object') return null;
  const issued = issuedObservationBatches.get(observationBatch);
  if (!issued || issued.snapshot !== observationBatch) return null;
  if (normalizedR244State !== null
      && !SourceResponseIdentity.areSameSourceResponse(normalizedR244State, issued.sourcePayload)) {
    return null;
  }
  return issued.snapshot;
}
const RESPONSE_EVENT_SEQUENCE_SCHEMA = 'veyra.live_response_event_sequence.r246.v1';
const RESPONSE_EVENT_KINDS = Object.freeze([
  'attack', 'passive', 'status', 'advanced_resource',
  'support', 'npc_support', 'heal', 'revive', 'splash', 'npc_skill_damage'
]);

/**
 * Project the exact R246-issued response batch into a compact, actor-bound
 * event sequence. responseOrdinal is only the zero-based position in that
 * response's new_logs array: it is not an authenticated action index or
 * gameplay event order. The projection deliberately keeps decision/WPR
 * readiness false until a separate exclusive owner-action cursor exists.
 */
function isSupportedResponseEventKind(kind) {
  if (typeof kind !== 'string') return false;
  for (let index = 0; index < RESPONSE_EVENT_KINDS.length; index += 1) {
    if (RESPONSE_EVENT_KINDS[index] === kind) return true;
  }
  return false;
}

function projectResponseEventSequenceR246(observationBatch, normalizedR244State = null) {
  const batch = readIssuedObservationR246Batch(observationBatch, normalizedR244State);
  if (!batch) {
    fail('R246_RESPONSE_EVENT_SEQUENCE_BATCH_NOT_ISSUED',
      'response event sequence requires the exact immutable R246-issued batch and, when supplied, its matching R244 response snapshot');
  }
  if (batch.matchId == null) {
    fail('R246_RESPONSE_EVENT_SEQUENCE_MATCH_ID_REQUIRED',
      'response event sequence requires a source-observed match identity');
  }
  if (!LIVE_OBSERVATION_ARRAY_IS_ARRAY(batch.logRows) || !LIVE_OBSERVATION_ARRAY_IS_ARRAY(batch.rosterState)) {
    fail('R246_RESPONSE_EVENT_SEQUENCE_SOURCE_SHAPE_INVALID',
      'R246 batch must carry its response log rows and same-response roster projection');
  }

  function participantBinding(details, participantField) {
    if (!details) return { ref: null, knownness: 'not_observed_no_details' };
    const participantDescriptor =
      LIVE_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(details, participantField);
    if (!participantDescriptor) return { ref: null, knownness: 'not_present_in_event' };
    const participantIsData = LIVE_OBSERVATION_REFLECT_APPLY(
      LIVE_OBSERVATION_OBJECT_HAS_OWN_PROPERTY, participantDescriptor, ['value']);
    if (!participantIsData) {
      return { ref: null, knownness: 'unread_event_participant_accessor' };
    }
    const participant = participantDescriptor.value;
    if (participant === null) {
      return { ref: null, knownness: 'observed_explicit_null' };
    }
    if (!isRecord(participant)) {
      return { ref: null, knownness: 'malformed_event_participant' };
    }
    const side = participant.side;
    const unitKey = participant.key;
    let knownSide = false;
    for (let sideIndex = 0; sideIndex < SIDES.length; sideIndex += 1) {
      if (SIDES[sideIndex] === side) knownSide = true;
    }
    if (typeof side !== 'string' || !knownSide) {
      return { ref: null, knownness: 'invalid_event_participant_side' };
    }
    if (typeof unitKey !== 'string' || unitKey.trim() === '') {
      return { ref: null, knownness: 'invalid_event_participant_key' };
    }
    if (batch.rosterState.length === 0) {
      return { ref: null, knownness: 'same_response_roster_not_included' };
    }
    let matchCount = 0;
    let ref = null;
    for (let rosterIndex = 0; rosterIndex < batch.rosterState.length; rosterIndex += 1) {
      const unit = batch.rosterState[rosterIndex];
      if (unit.side === side && unit.unitKey === unitKey) {
        matchCount += 1;
        ref = side + ':' + unit.slot;
      }
    }
    if (matchCount === 1) {
      return { ref, knownness: 'observed_same_response_roster_identity' };
    }
    return {
      ref: null,
      knownness: matchCount === 0
        ? 'not_found_in_same_response_roster'
        : 'ambiguous_same_response_roster_identity'
    };
  }

  const events = [];
  const coverage = {
    eventCount: batch.logRows.length,
    actorRosterBoundCount: 0,
    targetRosterBoundCount: 0,
    actorIdentityUnresolvedCount: 0,
    targetIdentityUnresolvedCount: 0
  };
  for (let index = 0; index < batch.logRows.length; index += 1) {
    const row = batch.logRows[index];
    if (!row || !LIVE_OBSERVATION_NUMBER_IS_SAFE_INTEGER(row.logId) || row.logId < 1) {
      fail('R246_RESPONSE_EVENT_SEQUENCE_LOG_ID_INVALID',
        'R246 response log rows must carry unique positive log IDs');
    }
    const details = isRecord(row.rawDetailsSnapshot) ? row.rawDetailsSnapshot : null;
    const actor = participantBinding(details, 'actor');
    const target = participantBinding(details, 'target');
    if (actor.ref !== null) coverage.actorRosterBoundCount += 1;
    else coverage.actorIdentityUnresolvedCount += 1;
    if (target.ref !== null) coverage.targetRosterBoundCount += 1;
    else coverage.targetIdentityUnresolvedCount += 1;

    const kindDescriptor = details
      ? LIVE_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(details, 'kind')
      : null;
    const kindIsData = kindDescriptor && LIVE_OBSERVATION_REFLECT_APPLY(
      LIVE_OBSERVATION_OBJECT_HAS_OWN_PROPERTY, kindDescriptor, ['value']);
    const rawKind = kindIsData ? kindDescriptor.value : undefined;
    const kindValueObserved = kindIsData && rawKind !== null && rawKind !== undefined;
    const supportedKind = kindValueObserved && typeof row.kind === 'string'
      && isSupportedResponseEventKind(row.kind);
    const eventKind = supportedKind ? row.kind
      : kindValueObserved ? 'other_kind' : null;
    const eventKindKnownness = supportedKind ? 'observed_supported_kind'
      : !details ? 'untyped_or_no_details'
        : !kindDescriptor ? 'details_present_kind_absent'
          : !kindIsData ? 'details_kind_accessor_unread'
            : rawKind === null ? 'observed_explicit_null'
              : rawKind === undefined ? 'observed_explicit_undefined'
                : 'observed_unrecognized_kind';
    events[events.length] = {
      eventRef: 'live-response:' + LIVE_OBSERVATION_STRING(batch.matchId) + ':log:' + LIVE_OBSERVATION_STRING(row.logId),
      responseOrdinal: index,
      logId: row.logId,
      eventKind,
      eventKindKnownness,
      sourcePath: 'new_logs[id=' + LIVE_OBSERVATION_STRING(row.logId) + '].details',
      detailsPresent: row.hasDetails === true,
      formulaPresent: row.hasFormula === true,
      actorRef: actor.ref,
      actorIdentityKnownness: actor.knownness,
      targetRef: target.ref,
      targetIdentityKnownness: target.knownness,
      temporalScope: 'this_source_response_only',
      actionIndex: null,
      actionIndexKnownness: 'not_exposed_by_current_source_contract',
      eventOrder: null,
      eventOrderKnownness: 'not_exposed_by_current_source_contract',
      decisionEligible: false
    };
  }

  const sourceCursor = batch.cursor || {};
  const missingLogIds = [];
  if (LIVE_OBSERVATION_ARRAY_IS_ARRAY(sourceCursor.missingLogIds)) {
    for (let index = 0; index < sourceCursor.missingLogIds.length; index += 1) {
      missingLogIds[missingLogIds.length] = sourceCursor.missingLogIds[index];
    }
  }
  return freezeObservationSnapshot({
    schema: RESPONSE_EVENT_SEQUENCE_SCHEMA,
    source: SOURCE,
    sourcePath: 'new_logs',
    sourceResponse: {
      identityKnownness: normalizedR244State === null
        ? 'r246_issued_response_batch'
        : 'same_exact_response_as_r244_snapshot',
      matchId: batch.matchId,
      turnNo: batch.turnNo,
      lastLogId: batch.lastLogId
    },
    responseCursor: {
      assessed: sourceCursor.assessed === true,
      sinceLogId: sourceCursor.sinceLogId == null ? null : sourceCursor.sinceLogId,
      lastLogId: batch.lastLogId,
      status: sourceCursor.status || 'unassessed_no_since_log_id',
      expectedLogCount: sourceCursor.expectedLogCount == null ? null : sourceCursor.expectedLogCount,
      observedLogCount: sourceCursor.observedLogCount == null ? batch.logRows.length : sourceCursor.observedLogCount,
      missingLogIds
    },
    ordering: {
      ordinalField: 'responseOrdinal',
      ordinalBase: 0,
      ordinalSource: 'new_logs_array_position',
      semantics: 'observed_response_array_order_only_not_gameplay_chronology',
      actionChronologyAuthenticated: false
    },
    decisionCursor: {
      turnNo: batch.turnNo,
      actionIndex: null,
      eventOrder: null,
      actionIndexKnownness: 'not_exposed_by_current_source_contract',
      eventOrderKnownness: 'not_exposed_by_current_source_contract'
    },
    events,
    coverage,
    readiness: {
      decisionPointReady: false,
      wprReady: false,
      likelihoodsAssigned: false,
      reason: 'response_array_position_is_not_an_authenticated_exclusive_owner_action_cursor'
    }
  });
}



const TAUNT_LIFECYCLE_CONTEXT_SCHEMA = 'veyra.taunt_lifecycle_context.r246.v1';
const TAUNT_LIFECYCLE_STATE_FIELDS = Object.freeze([
  'tauntTurnsRemaining',
  'tauntSkipNextOwnerEnd',
  'tauntSource'
]);

/**
 * Join exact Taunt/Rampage Howl event labels to the event actor/target's
 * current same-response Taunt tuple. This is a co-occurrence observation only:
 * it does not infer that the event applied the effect, who received it, which
 * participant owns it, or how/when it expires.
 */
function projectTauntLifecycleContextR246(observationBatch, normalizedR244State = null) {
  const batch = readIssuedObservationR246Batch(observationBatch, normalizedR244State);
  if (!batch) {
    fail('R246_TAUNT_LIFECYCLE_CONTEXT_BATCH_NOT_ISSUED',
      'Taunt lifecycle context requires the exact immutable R246-issued batch and, when supplied, its matching R244 response snapshot');
  }
  const sequence = projectResponseEventSequenceR246(batch, normalizedR244State);
  if (!LIVE_OBSERVATION_ARRAY_IS_ARRAY(batch.logRows)
      || !LIVE_OBSERVATION_ARRAY_IS_ARRAY(batch.rosterState)) {
    fail('R246_TAUNT_LIFECYCLE_CONTEXT_SOURCE_SHAPE_INVALID',
      'Taunt lifecycle context requires the R246 log and roster projections');
  }

  function readOwnText(record, field) {
    if (record === null || typeof record !== 'object') return null;
    const descriptor = LIVE_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
    if (!descriptor) return null;
    const isData = LIVE_OBSERVATION_REFLECT_APPLY(
      LIVE_OBSERVATION_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value']);
    return isData && typeof descriptor.value === 'string' ? descriptor.value : null;
  }

  function eventSignals(row) {
    const signals = [];
    const details = row.rawDetailsSnapshot;
    if (details === null || typeof details !== 'object') return signals;

    const skillDescriptor = LIVE_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(details, 'skill');
    const skillIsData = skillDescriptor && LIVE_OBSERVATION_REFLECT_APPLY(
      LIVE_OBSERVATION_OBJECT_HAS_OWN_PROPERTY, skillDescriptor, ['value']);
    const skill = skillIsData ? skillDescriptor.value : null;
    const skillName = readOwnText(skill, 'name');
    if (skillName === 'Taunt' || skillName === 'Rampage Howl') {
      appendOwnArrayValue(signals, {
        signal: skillName,
        signalKind: 'skill_name',
        sourcePath: 'new_logs[id=' + LIVE_OBSERVATION_STRING(row.logId) + '].details.skill.name'
      });
    }

    if (row.kind === 'passive' || row.kind === 'status') {
      const formulaDescriptor = LIVE_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(details, 'formula');
      const formulaIsData = formulaDescriptor && LIVE_OBSERVATION_REFLECT_APPLY(
        LIVE_OBSERVATION_OBJECT_HAS_OWN_PROPERTY, formulaDescriptor, ['value']);
      const formula = formulaIsData ? formulaDescriptor.value : null;
      if (formula !== null && typeof formula === 'object') {
        const candidates = ['effect', 'curse', 'status'];
        let presentCount = 0;
        let selectedField = null;
        let selectedValue = null;
        for (let fieldIndex = 0; fieldIndex < candidates.length; fieldIndex += 1) {
          const field = candidates[fieldIndex];
          const descriptor = LIVE_OBSERVATION_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(formula, field);
          if (!descriptor) continue;
          presentCount += 1;
          const isData = LIVE_OBSERVATION_REFLECT_APPLY(
            LIVE_OBSERVATION_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value']);
          if (isData) {
            selectedField = field;
            selectedValue = descriptor.value;
          }
        }
        // Multiple aliases remain ambiguous even if their values agree.
        if (presentCount === 1
            && (selectedValue === 'Taunt' || selectedValue === 'Rampage Howl')) {
          appendOwnArrayValue(signals, {
            signal: selectedValue,
            signalKind: 'effect_discriminator',
            sourcePath: 'new_logs[id=' + LIVE_OBSERVATION_STRING(row.logId)
              + '].details.formula.' + selectedField
          });
        }
      }
    }
    return signals;
  }

  function roleState(ref, identityKnownness) {
    let rosterRow = null;
    if (ref !== null) {
      for (let rosterIndex = 0; rosterIndex < batch.rosterState.length; rosterIndex += 1) {
        const candidate = batch.rosterState[rosterIndex];
        const candidateRef = LIVE_OBSERVATION_STRING(candidate.side)
          + ':' + LIVE_OBSERVATION_STRING(candidate.slot);
        if (candidateRef === ref) {
          rosterRow = candidate;
          break;
        }
      }
    }

    const fields = [];
    let mechanicStateIncluded = false;
    if (rosterRow !== null
        && LIVE_OBSERVATION_ARRAY_IS_ARRAY(rosterRow.mechanicStateObservations)) {
      mechanicStateIncluded = true;
    }
    for (let fieldIndex = 0; fieldIndex < TAUNT_LIFECYCLE_STATE_FIELDS.length; fieldIndex += 1) {
      const field = TAUNT_LIFECYCLE_STATE_FIELDS[fieldIndex];
      let observation = null;
      if (rosterRow !== null) {
        const collections = [
          rosterRow.mechanicStateObservations,
          rosterRow.statusObservations
        ];
        for (let collectionIndex = 0; collectionIndex < collections.length; collectionIndex += 1) {
          const collection = collections[collectionIndex];
          if (!LIVE_OBSERVATION_ARRAY_IS_ARRAY(collection)) continue;
          for (let observationIndex = 0; observationIndex < collection.length; observationIndex += 1) {
            const candidate = collection[observationIndex];
            if (candidate && candidate.field === field) {
              observation = candidate;
              break;
            }
          }
          if (observation !== null) break;
        }
      }

      let knownness;
      if (observation !== null && typeof observation.knownness === 'string') {
        knownness = observation.knownness;
      } else if (rosterRow !== null && mechanicStateIncluded) {
        knownness = 'not_emitted_by_r246_projection';
      } else if (identityKnownness === 'same_response_roster_not_included') {
        knownness = 'same_response_roster_not_included';
      } else if (ref === null) {
        knownness = 'participant_identity_unresolved';
      } else {
        knownness = 'same_response_roster_state_unavailable';
      }

      appendOwnArrayValue(fields, {
        field,
        knownness,
        value: observation && observation.value !== undefined ? observation.value : null,
        sourceFieldState: observation && typeof observation.sourceFieldState === 'string'
          ? observation.sourceFieldState : null,
        sourcePath: observation && typeof observation.sourcePath === 'string'
          ? observation.sourcePath : null
      });
    }

    return {
      ref,
      identityKnownness,
      stateKnownness: rosterRow === null
        ? (identityKnownness === 'same_response_roster_not_included'
          ? 'same_response_roster_not_included'
          : 'participant_identity_or_state_unresolved')
        : 'current_same_response_roster_state',
      temporalScope: 'current_same_response_roster_not_event_time',
      fields
    };
  }

  const events = [];
  let actorStateBoundCount = 0;
  let targetStateBoundCount = 0;
  let unresolvedActorStateCount = 0;
  let unresolvedTargetStateCount = 0;
  for (let eventIndex = 0; eventIndex < sequence.events.length; eventIndex += 1) {
    const sequenceEvent = sequence.events[eventIndex];
    const row = batch.logRows[eventIndex];
    if (!row || row.logId !== sequenceEvent.logId) {
      fail('R246_TAUNT_LIFECYCLE_CONTEXT_EVENT_ALIGNMENT_INVALID',
        'R246 event and log projections must retain the same response-row alignment');
    }
    const signals = eventSignals(row);
    if (signals.length === 0) continue;

    const actorState = roleState(
      sequenceEvent.actorRef, sequenceEvent.actorIdentityKnownness);
    const targetState = roleState(
      sequenceEvent.targetRef, sequenceEvent.targetIdentityKnownness);
    if (actorState.stateKnownness === 'current_same_response_roster_state') actorStateBoundCount += 1;
    else unresolvedActorStateCount += 1;
    if (targetState.stateKnownness === 'current_same_response_roster_state') targetStateBoundCount += 1;
    else unresolvedTargetStateCount += 1;

    appendOwnArrayValue(events, {
      eventRef: sequenceEvent.eventRef,
      responseOrdinal: sequenceEvent.responseOrdinal,
      logId: sequenceEvent.logId,
      eventKind: sequenceEvent.eventKind,
      signals,
      eventActor: actorState,
      eventTarget: targetState,
      temporalScope: 'same_response_event_and_current_roster_cooccurrence_only',
      lifecycle: {
        application: 'not_established',
        applier: 'not_established',
        recipient: 'not_established',
        effectOwner: 'not_established',
        duration: 'not_established',
        refresh: 'not_established',
        ownerClock: 'not_established',
        expiry: 'not_established',
        cleanse: 'not_established',
        targetRedirection: 'not_established'
      },
      decisionEligible: false,
      likelihood: null
    });
  }

  return freezeObservationSnapshot({
    schema: TAUNT_LIFECYCLE_CONTEXT_SCHEMA,
    source: SOURCE,
    sourceResponse: sequence.sourceResponse,
    responseCursor: sequence.responseCursor,
    ordering: sequence.ordering,
    events,
    coverage: {
      responseEventCount: sequence.events.length,
      tauntSignalEventCount: events.length,
      actorStateBoundCount,
      targetStateBoundCount,
      unresolvedActorStateCount,
      unresolvedTargetStateCount
    },
    readiness: {
      decisionPointReady: false,
      wprReady: false,
      likelihoodsAssigned: false,
      reason: 'same_response_event_and_roster_cooccurrence_does_not_establish_effect_application_or_owner_action_chronology'
    }
  });
}

const CURRENT_COMBAT_STAT_FIELDS = Object.freeze([
  'attack_core', 'attack_core_base', 'attack_core_effective', 'equipment_attack', 'equipment_attack_base',
  'defense_core', 'defense_core_base', 'defense_core_effective', 'equipment_defense', 'equipment_defense_base',
  'pet_attack', 'pet_attack_raw_total', 'pet_attack_contribution', 'pet_defense', 'pet_defense_raw_total',
  'pet_defense_contribution'
]);

const ACTOR_ATTACK_FIELDS = Object.freeze({
  core: {
    base: 'attack_core_base',
    beforeLiveBuffs: 'attack_core_before_live_buffs',
    legacyBonus: 'attack_core_legacy_bonus',
    slotBuffPct: 'attack_slot_buff_pct',
    skillBuffPct: 'attack_skill_buff_pct',
    liveBonus: 'attack_live_bonus',
    effective: 'attack_core_effective'
  },
  equipment: {
    base: 'equipment_attack_base',
    legacyBonus: 'equipment_attack_legacy_bonus',
    effective: 'equipment_attack'
  },
  pet: {
    rawTotal: 'pet_attack_raw_total',
    base: 'pet_attack_base',
    legacyBonusRaw: 'pet_attack_legacy_bonus_raw',
    contributionBase: 'pet_attack_contribution_base',
    contributionLegacyBonus: 'pet_attack_contribution_legacy_bonus',
    contribution: 'pet_attack_contribution'
  }
});

const ACTOR_DEFENSE_FIELDS = Object.freeze({
  coreEffective: 'attacker_defense_core_effective',
  equipmentEffective: 'attacker_equipment_defense',
  petDefenseRawTotal: 'attacker_pet_defense_raw_total'
});

const TARGET_ATTACK_FIELDS = Object.freeze({
  coreEffective: 'defender_attack_core_effective',
  equipmentEffective: 'defender_equipment_attack',
  petAttackRawTotal: 'defender_pet_attack_raw_total'
});

const TARGET_DEFENSE_FIELDS = Object.freeze({
  core: {
    base: 'defense_core_base',
    beforeLiveBuffs: 'defense_core_before_live_buffs',
    legacyBonus: 'defense_core_legacy_bonus',
    slotBuffPct: 'defense_slot_buff_pct',
    skillBuffPct: 'defense_skill_buff_pct',
    liveBonus: 'defense_live_bonus',
    effective: 'defense_core_effective'
  },
  equipment: {
    base: 'equipment_defense_base',
    legacyBonus: 'equipment_defense_legacy_bonus',
    effective: 'equipment_defense'
  },
  pet: {
    rawTotal: 'pet_defense_raw_total',
    base: 'pet_defense_base',
    legacyBonusRaw: 'pet_defense_legacy_bonus_raw',
    contributionBase: 'pet_defense_contribution_base',
    contributionLegacyBonus: 'pet_defense_contribution_legacy_bonus',
    contribution: 'pet_defense_contribution'
  }
});

function flattenExchangeComponentFields(mapping, prefix = []) {
  // The lazy observation adapter is imported in the page realm after install.
  // Build this static projection without destructuring, flatMap, or spread:
  // each can consult the page-owned Array iterator during module evaluation.
  const entries = Object.entries(mapping);
  const rows = [];
  for (let entryIndex = 0; entryIndex < entries.length; entryIndex += 1) {
    const entry = entries[entryIndex];
    const component = entry[0];
    const source = entry[1];
    const path = new Array(prefix.length + 1);
    for (let prefixIndex = 0; prefixIndex < prefix.length; prefixIndex += 1) {
      path[prefixIndex] = prefix[prefixIndex];
    }
    path[prefix.length] = component;
    if (typeof source === 'string') {
      rows[rows.length] = { componentPath: path.join('.'), sourceField: source };
      continue;
    }
    const nestedRows = flattenExchangeComponentFields(source, path);
    for (let nestedIndex = 0; nestedIndex < nestedRows.length; nestedIndex += 1) {
      rows[rows.length] = nestedRows[nestedIndex];
    }
  }
  return rows;
}

function combineIndexedRows(left, right) {
  const combined = new Array(left.length + right.length);
  for (let index = 0; index < left.length; index += 1) combined[index] = left[index];
  for (let index = 0; index < right.length; index += 1) combined[left.length + index] = right[index];
  for (let index = 0; index < combined.length; index += 1) Object.freeze(combined[index]);
  return Object.freeze(combined);
}

const EXCHANGE_COMBAT_STAT_COMPONENT_FIELDS = Object.freeze({
  actor: combineIndexedRows(
    flattenExchangeComponentFields(ACTOR_ATTACK_FIELDS, ['attack']),
    flattenExchangeComponentFields(ACTOR_DEFENSE_FIELDS, ['defense'])
  ),
  target: combineIndexedRows(
    flattenExchangeComponentFields(TARGET_ATTACK_FIELDS, ['attack']),
    flattenExchangeComponentFields(TARGET_DEFENSE_FIELDS, ['defense'])
  )
});

const EXCHANGE_FIELDS = Object.freeze({
  attackerScore: 'exchange_attacker_score',
  defenderScore: 'exchange_defender_score',
  advantage: 'exchange_advantage_score',
  winner: 'exchange_winner',
  attackerCoreUsed: 'score_attacker_attack_core',
  attackerEquipmentUsed: 'score_attacker_equipment_attack',
  defenderCoreUsed: 'score_defender_defense_core',
  defenderEquipmentUsed: 'score_defender_equipment_defense',
  targetDamageBase: 'exchange_target_damage_base',
  selfDamageBase: 'exchange_self_damage_base',
  advancedDamageBaseToTarget: 'advanced_damage_base_to_target'
});

const RESOLUTION_FIELDS = Object.freeze({
  skillMultiplier: 'skill_exchange_multiplier',
  skillExtraDamage: 'skill_extra_damage',
  retaliationTokenMultiplier: 'retaliation_token_multiplier',
  clashRetaliationTokenMultiplier: 'clash_retaliation_token_multiplier',
  preOutgoingTargetDamage: 'pre_outgoing_target_damage',
  preOutgoingSelfDamage: 'pre_outgoing_self_damage',
  combatOutgoingMultiplier: 'combat_outgoing_multiplier',
  outgoingMultiplier: 'outgoing_multiplier',
  powerSlashMultiplier: 'power_slash_multiplier',
  turnBonusSteps: 'turn_bonus_steps',
  turnBonusInterval: 'turn_bonus_interval',
  turnBonusMultiplier: 'turn_bonus_multiplier',
  globalDamageMultiplier: 'global_damage_multiplier',
  actorExchangeDamageMultiplier: 'actor_exchange_damage_multiplier',
  targetExchangeDamageMultiplier: 'target_exchange_damage_multiplier',
  targetDamageTakenMultiplier: 'target_damage_taken_multiplier',
  actorDamageTakenMultiplier: 'actor_damage_taken_multiplier',
  preCriticalTargetDamage: 'pre_critical_target_damage',
  preCriticalSelfDamage: 'pre_critical_self_damage',
  criticalChance: 'critical_chance',
  criticalTriggered: 'critical_triggered',
  criticalMultiplier: 'critical_multiplier',
  retaliationCriticalChance: 'retaliation_critical_chance',
  retaliationCriticalTriggered: 'retaliation_critical_triggered',
  retaliationCriticalMultiplier: 'retaliation_critical_multiplier',
  targetDamageInput: 'target_damage_input',
  selfDamageInput: 'self_damage_input',
  targetBlocked: 'target_blocked',
  targetDamageDealt: 'target_damage_dealt',
  selfBlocked: 'self_blocked',
  selfDamageDealt: 'self_damage_dealt'
});

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !LIVE_OBSERVATION_ARRAY_IS_ARRAY(value);
}

function recordAt(value, path) {
  if (!isRecord(value)) fail('R246_OBJECT_REQUIRED', `${path} must be an object`, { path });
  return value;
}


const LOG_GRAPH_PROTOCOL_FIELDS = Object.freeze([
  'id', 'datetime', 'details', 'content', 'kind', 'formula',
  'actor', 'target', 'skill', 'auto', 'side', 'key', 'name',
  'hp_before', 'hp_after', 'shield_before', 'shield_after',
  'source_name', 'cost', 'is_support_followup', 'attack_notes', 'defense_notes',
  'effect', 'curse', 'status', 'duration_full_turns', 'duration_turns',
  'resource', 'before', 'after', 'max', 'consumed_before_gain',
  'attack_core_base', 'attack_core_before_live_buffs', 'attack_core_legacy_bonus',
  'attack_slot_buff_pct', 'attack_skill_buff_pct', 'attack_live_bonus', 'attack_core_effective',
  'equipment_attack_base', 'equipment_attack_legacy_bonus', 'equipment_attack',
  'pet_attack_raw_total', 'pet_attack_base', 'pet_attack_legacy_bonus_raw',
  'pet_attack_contribution_base', 'pet_attack_contribution_legacy_bonus', 'pet_attack_contribution',
  'attacker_defense_core_effective', 'attacker_equipment_defense',
  'attacker_pet_defense_raw_total', 'defender_attack_core_effective',
  'defender_equipment_attack', 'defender_pet_attack_raw_total',
  'defense_core_base', 'defense_core_before_live_buffs', 'defense_core_legacy_bonus',
  'defense_slot_buff_pct', 'defense_skill_buff_pct', 'defense_live_bonus', 'defense_core_effective',
  'equipment_defense_base', 'equipment_defense_legacy_bonus', 'equipment_defense',
  'pet_defense_raw_total', 'pet_defense_base', 'pet_defense_legacy_bonus_raw',
  'pet_defense_contribution_base', 'pet_defense_contribution_legacy_bonus', 'pet_defense_contribution',
  'exchange_attacker_score', 'exchange_defender_score', 'exchange_advantage_score',
  'exchange_winner', 'score_attacker_attack_core', 'score_attacker_equipment_attack',
  'score_defender_defense_core', 'score_defender_equipment_defense',
  'exchange_target_damage_base', 'exchange_self_damage_base', 'advanced_damage_base_to_target',
  'skill_exchange_multiplier', 'skill_extra_damage', 'retaliation_token_multiplier',
  'clash_retaliation_token_multiplier', 'pre_outgoing_target_damage', 'pre_outgoing_self_damage',
  'combat_outgoing_multiplier', 'outgoing_multiplier', 'power_slash_multiplier',
  'turn_bonus_steps', 'turn_bonus_interval', 'turn_bonus_multiplier', 'global_damage_multiplier',
  'actor_exchange_damage_multiplier', 'target_exchange_damage_multiplier',
  'target_damage_taken_multiplier', 'actor_damage_taken_multiplier',
  'pre_critical_target_damage', 'pre_critical_self_damage', 'critical_chance',
  'critical_triggered', 'critical_multiplier', 'retaliation_critical_chance',
  'retaliation_critical_triggered', 'retaliation_critical_multiplier',
  'target_damage_input', 'self_damage_input', 'target_blocked', 'target_damage_dealt',
  'self_blocked', 'self_damage_dealt'
]);

// Capture every value in new_logs through one own-data descriptor snapshot per
// object before interpreting any event. Accessors, inherited protocol fields, cyclic graphs, sparse arrays and
// unsupported source values fail closed; cross-realm JSON records are accepted.
function captureLogGraphDescriptorTree(value, path, descriptorGraph, seen, active, depth = 0) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
      fail('R246_LOG_GRAPH_SOURCE_DATA_INVALID',
        path + ' is not JSON-compatible source data', { path });
    }
    return;
  }
  if (active.has(value)) {
    fail('R246_LOG_GRAPH_CYCLE_INVALID',
      path + ' contains a cyclic source reference', { path });
  }
  if (seen.has(value)) return;
  if (depth >= 128) {
    fail('R246_LOG_GRAPH_DEPTH_LIMIT',
      path + ' exceeds the bounded JSON data depth', { path });
  }
  seen.add(value);
  active.add(value);

  let isArray;
  let prototype;
  let descriptors;
  try {
    isArray = Array.isArray(value);
    prototype = Object.getPrototypeOf(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch (_) {
    fail('R246_LOG_GRAPH_REFLECTION_INVALID',
      path + ' could not be captured through own data descriptors', { path });
  }

  descriptorGraph.set(value, descriptors);

  // Browser state can be created in a different JavaScript realm, so native
  // Object.prototype/Array.prototype identity is not a valid trust test. Walk
  // the actual prototype chain through descriptors instead. Only own values
  // are ever materialized; any inherited field the adapter may consume makes
  // the whole log graph invalid, regardless of the prototype's realm.
  const inheritedFields = liveObservationSetFromIndexedValues(LOG_GRAPH_PROTOCOL_FIELDS.filter(field =>
    !Object.prototype.hasOwnProperty.call(descriptors, field)));
  const prototypeSeen = liveObservationSetFromIndexedValues([value]);
  let prototypeDepth = 0;
  while (prototype !== null) {
    if (liveObservationSetHas(prototypeSeen, prototype) || prototypeDepth >= 128) {
      fail('R246_LOG_GRAPH_PROTOTYPE_INVALID',
        path + ' has a cyclic or excessively deep prototype chain', { path });
    }
    liveObservationSetAdd(prototypeSeen, prototype);
    prototypeDepth += 1;
    let prototypeDescriptors;
    try {
      prototypeDescriptors = Object.getOwnPropertyDescriptors(prototype);
    } catch (_) {
      fail('R246_LOG_GRAPH_REFLECTION_INVALID',
        path + ' prototype could not be inspected through own data descriptors', { path });
    }
    const inherited = [];
    for (let fieldIndex = 0; fieldIndex < LOG_GRAPH_PROTOCOL_FIELDS.length; fieldIndex += 1) {
      const field = LOG_GRAPH_PROTOCOL_FIELDS[fieldIndex];
      if (liveObservationSetHas(inheritedFields, field)
          && Object.prototype.hasOwnProperty.call(prototypeDescriptors, field)) {
        inherited[inherited.length] = field;
      }
    }
    if (inherited.length) {
      fail('R246_LOG_GRAPH_INHERITED_FIELD',
        path + ' relies on inherited protocol field(s): ' + inherited.join(', '),
        { path, fields: inherited });
    }
    try {
      prototype = Object.getPrototypeOf(prototype);
    } catch (_) {
      fail('R246_LOG_GRAPH_REFLECTION_INVALID',
        path + ' prototype chain could not be inspected', { path });
    }
  }

  if (isArray) {
    const lengthDescriptor = descriptors.length;
    if (!lengthDescriptor
        || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
        || !Number.isSafeInteger(lengthDescriptor.value)
        || lengthDescriptor.value < 0) {
      fail('R246_LOG_GRAPH_ARRAY_INVALID',
        path + ' must have an own safe-integer array length', { path });
    }
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(descriptors, String(index))) {
        fail('R246_LOG_GRAPH_ARRAY_SLOT_INVALID',
          path + '[' + index + '] is a missing array slot', { path, index });
      }
    }
  }

  const descriptorKeys = Reflect.ownKeys(descriptors);
  for (let keyIndex = 0; keyIndex < descriptorKeys.length; keyIndex += 1) {
    const key = descriptorKeys[keyIndex];
    if (typeof key === 'symbol') {
      fail('R246_LOG_GRAPH_SYMBOL_KEY_INVALID',
        path + ' contains a symbol-keyed source property', { path });
    }
    const descriptor = descriptors[key];
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      fail('R246_LOG_GRAPH_ACCESSOR_INVALID',
        path + '.' + key + ' must be an own data property; source accessors are never invoked',
        { path: path + '.' + key, valueType: 'accessor' });
    }
    captureLogGraphDescriptorTree(
      descriptor.value, path + '.' + key, descriptorGraph, seen, active, depth + 1);
  }
  active.delete(value);
}

// Build new data only from the captured descriptor records, never from a source
// [[Get]]. Fresh ordinary records prevent source prototypes or a literal "__proto__"
// field from changing the meaning of later projection operations.
function materializeCapturedLogGraph(value, descriptorGraph, materialized = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (materialized.has(value)) return materialized.get(value);
  const descriptors = descriptorGraph.get(value);
  if (!descriptors) {
    fail('R246_LOG_GRAPH_SNAPSHOT_INVALID',
      'a source graph object was not present in the captured descriptor snapshot');
  }
  const isArray = Array.isArray(value);
  const output = isArray ? [] : {};
  materialized.set(value, output);
  const descriptorKeys = Reflect.ownKeys(descriptors);
  for (let keyIndex = 0; keyIndex < descriptorKeys.length; keyIndex += 1) {
    const key = descriptorKeys[keyIndex];
    if (isArray && key === 'length') continue;
    const descriptor = descriptors[key];
    Object.defineProperty(output, key, {
      value: materializeCapturedLogGraph(descriptor.value, descriptorGraph, materialized),
      enumerable: descriptor.enumerable,
      writable: true,
      configurable: true
    });
  }
  return output;
}

function snapshotOwnLogSource(payload) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(payload, 'new_logs');
  } catch (_) {
    fail('R246_LOG_GRAPH_REFLECTION_INVALID',
      'new_logs could not be inspected through its own property descriptor', { path: 'new_logs' });
  }
  if (!descriptor) {
    fail('R246_NEW_LOGS_REQUIRED',
      'new_logs must be an own data property containing the response log array');
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('R246_LOG_GRAPH_ACCESSOR_INVALID',
      'new_logs must be an own data property; its accessor is never invoked',
      { path: 'new_logs', valueType: 'accessor' });
  }
  const rawLogs = descriptor.value;
  let isArray;
  try {
    isArray = Array.isArray(rawLogs);
  } catch (_) {
    fail('R246_LOG_GRAPH_REFLECTION_INVALID',
      'new_logs array identity could not be inspected', { path: 'new_logs' });
  }
  if (!isArray) fail('R246_NEW_LOGS_REQUIRED', 'new_logs must be an array');

  const descriptorGraph = new WeakMap();
  captureLogGraphDescriptorTree(
    rawLogs, 'new_logs', descriptorGraph, new WeakSet(), new WeakSet());

  // As on the already-established roster boundary, structuredClone is used
  // only after descriptor capture as a native Proxy detector. The resulting
  // issued content is materialized exclusively from descriptorGraph above.
  if (typeof structuredClone !== 'function') {
    fail('R246_LOG_GRAPH_SNAPSHOT_UNSUPPORTED',
      'this runtime cannot verify the new_logs graph as ordinary JSON data');
  }
  try {
    structuredClone(rawLogs);
  } catch (_) {
    fail('R246_LOG_GRAPH_PROXY_UNSUPPORTED',
      'new_logs contains a Proxy-backed or uncloneable source object; no observations were emitted',
      { path: 'new_logs' });
  }
  return materializeCapturedLogGraph(rawLogs, descriptorGraph);
}

function integerAt(value, path, min = 0) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min) {
    fail('R246_INTEGER_INVALID', `${path} must be a safe integer >= ${min}`, { path, value });
  }
  return number;
}

// Turn numbers are used as evidence to clear previously ambiguous submission
// outcomes. Unlike legacy ID/cursor projections, a turn must be an actual
// JSON-number safe integer; Number(true), Number(null) and Number('') are not
// valid source evidence.
function exactTurnNumberAt(value, path, min = 0) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) {
    fail('R246_INTEGER_INVALID', `${path} must be a JSON-number safe integer >= ${min}`, { path, value });
  }
  return value;
}

function requiredText(value, path) {
  if (value == null || String(value).trim() === '') {
    fail('R246_TEXT_REQUIRED', `${path} must be a nonempty value`, { path, value });
  }
  return String(value);
}

function copyMappedFields(source, mapping) {
  const output = {};
  const mappingEntries = Object.entries(mapping);
  for (let entryIndex = 0; entryIndex < mappingEntries.length; entryIndex += 1) {
    const destination = mappingEntries[entryIndex][0];
    const field = mappingEntries[entryIndex][1];
    if (Object.prototype.hasOwnProperty.call(source, field)) output[destination] = source[field];
  }
  return output;
}

function copyNestedMappedFields(source, mapping) {
  const output = {};
  const mappingEntries = Object.entries(mapping);
  for (let entryIndex = 0; entryIndex < mappingEntries.length; entryIndex += 1) {
    const destination = mappingEntries[entryIndex][0];
    const nested = mappingEntries[entryIndex][1];
    const value = copyMappedFields(source, nested);
    if (Object.keys(value).length) output[destination] = value;
  }
  return output;
}

function classifyCapturedRosterFieldValue(field, value) {
  if (value !== null && typeof value === 'object') {
    let isArray;
    try {
      isArray = Array.isArray(value);
    } catch (_) {
      return 'reflection_error';
    }
    if (isArray) {
      let lengthDescriptor;
      try {
        lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
      } catch (_) {
        return 'reflection_error';
      }
      if (!lengthDescriptor || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
          || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0) {
        return 'reflection_error';
      }
      return lengthDescriptor.value === 0 ? 'empty_array' : 'nonempty_array';
    }
    let keys;
    try {
      keys = Object.keys(value);
    } catch (_) {
      return 'reflection_error';
    }
    return keys.length === 0 ? 'empty_object' : 'nonempty_object';
  }
  const capturedSource = Object.create(null);
  Object.defineProperty(capturedSource, field, {
    value, enumerable: true, configurable: true
  });
  try {
    return classifySourceFieldState(capturedSource, field);
  } catch (_) {
    return 'reflection_error';
  }
}

const CURRENT_STATUS_FIELDS = Object.freeze([
  { field: 'poisonTurns', valueType: 'nonnegative_safe_integer' },
  { field: 'poisoned', valueType: 'boolean' },
  { field: 'bleedStacks', valueType: 'nonnegative_safe_integer' },
  { field: 'bleedTurns', valueType: 'nonnegative_safe_integer' },
  { field: 'reviveShieldAmount', valueType: 'nonnegative_finite_number' },
  { field: 'reviveShieldTurns', valueType: 'nonnegative_safe_integer' }
]);

const MECHANIC_STATE_FIELDS = Object.freeze([
  { field: 'chaosMarks', valueType: 'nonnegative_safe_integer' },
  { field: 'stunTurns', valueType: 'nonnegative_safe_integer' },
  { field: 'burnTurns', valueType: 'nonnegative_safe_integer' },
  { field: 'burnDamagePenaltyActive', valueType: 'boolean' },
  { field: 'burnActionPending', valueType: 'boolean' },
  { field: 'tauntTurnsRemaining', valueType: 'nonnegative_safe_integer', maxValue: 2 },
  { field: 'tauntSkipNextOwnerEnd', valueType: 'boolean' },
  { field: 'tauntSource', valueType: 'nullable_taunt_source' }
]);
const TAUNT_SOURCE_VALUES = liveObservationSetFromIndexedValues(['Taunt', 'Rampage Howl', 'Observed']);

const PUBLIC_ROSTER_FIELD_MAP = Object.freeze({
  username: 'username',
  role: 'role',
  hp: 'hp',
  hpMax: 'hp_max',
  alive: 'alive',
  shield: 'shield',
  tokens: 'tokens',
  tokensMax: 'tokens_max',
  advancedClassName: 'advanced_class_name',
  advancedClassSlug: 'advanced_class_slug',
  advancedResourceName: 'advanced_resource_name',
  advancedResource: 'advanced_resource',
  advancedResourceMax: 'advanced_resource_max',
  effects: 'effects'
});

const ROSTER_ROW_SOURCE_FIELDS = (() => {
  const result = [];
  const seen = new LIVE_OBSERVATION_SET_CONSTRUCTOR();
  function appendUnique(value) {
    if (liveObservationSetHas(seen, value)) return;
    liveObservationSetAdd(seen, value);
    appendOwnArrayValue(result, value);
  }
  const publicFieldNames = Object.keys(PUBLIC_ROSTER_FIELD_MAP);
  for (let index = 0; index < publicFieldNames.length; index += 1) {
    appendUnique(PUBLIC_ROSTER_FIELD_MAP[publicFieldNames[index]]);
  }
  for (let index = 0; index < CURRENT_STATUS_FIELDS.length; index += 1) {
    appendUnique(CURRENT_STATUS_FIELDS[index].field);
  }
  for (let index = 0; index < MECHANIC_STATE_FIELDS.length; index += 1) {
    appendUnique(MECHANIC_STATE_FIELDS[index].field);
  }
  for (let index = 0; index < CURRENT_COMBAT_STAT_FIELDS.length; index += 1) {
    appendUnique(CURRENT_COMBAT_STAT_FIELDS[index]);
  }
  // Actor identity is intentionally captured last. A hostile key descriptor
  // trap cannot mutate any public/status/combat field that remains to be read.
  appendUnique('key');
  return Object.freeze(result);
})();

// Capture the row's own descriptors once, before deriving any actor, public,
// status, token or combat-stat projection. Proxy descriptor/prototype traps may
// re-enter and mutate the source row; every output below comes only from this
// one captured own-descriptor map, never a later rawUnit read.
// Capture the complete own-data descriptor graph before building a roster row.
// This rejects accessors without invoking them and records the root's descriptors
// exactly once. The subsequent native structured-clone check is a trust-boundary
// guard: native structured clone rejects Proxy objects before calling their traps.
// A Proxy trap can mutate a later field while descriptors are being enumerated;
// the clone guard rejects that row rather than publishing a mixed-version snapshot.
function captureOwnRosterDescriptorGraph(value, path, root, descriptorGraph, seen, depth = 0) {
  if (value === null || typeof value !== 'object') return;
  if (seen.has(value)) return;
  if (depth >= 128) {
    fail('R246_ROSTER_ROW_DESCRIPTOR_DEPTH_LIMIT',
      path + ' exceeds the bounded JSON data depth', { path });
  }
  seen.add(value);

  let descriptors;
  try {
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch (_) {
    fail('R246_ROSTER_ROW_REFLECTION_INVALID',
      path + ' could not be captured through own data descriptors', { path });
  }
  descriptorGraph.set(value, descriptors);

  const descriptorKeys = Reflect.ownKeys(descriptors);
  for (let keyIndex = 0; keyIndex < descriptorKeys.length; keyIndex += 1) {
    const key = descriptorKeys[keyIndex];
    const descriptor = descriptors[key];
    const property = typeof key === 'symbol' ? key.toString() : key;
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      const code = value === root && key === 'key'
        ? 'R246_ROSTER_UNIT_KEY_INVALID' : 'R246_ROSTER_ROW_ACCESSOR_INVALID';
      fail(code,
        path + '.' + property + ' must be a data property; accessors are never invoked',
        { path: path + '.' + property, valueType: 'accessor' });
    }
    if (typeof descriptor.value === 'function' || typeof descriptor.value === 'symbol') {
      fail('R246_ROSTER_ROW_SOURCE_DATA_INVALID',
        path + '.' + property + ' is not JSON-compatible source data',
        { path: path + '.' + property });
    }
    if (descriptor.value !== null && typeof descriptor.value === 'object') {
      captureOwnRosterDescriptorGraph(
        descriptor.value, path + '.' + property, root, descriptorGraph, seen, depth + 1);
    }
  }
}

function snapshotOwnRosterFields(rawUnit, rowPath) {
  const descriptorGraph = new WeakMap();
  captureOwnRosterDescriptorGraph(
    rawUnit, rowPath, rawUnit, descriptorGraph, new WeakSet());

  // Descriptor traps have already had their one opportunity to run. For a
  // genuine JSON.parse/Response.json object this succeeds without getters. For
  // a Proxy anywhere in the row graph, native structuredClone throws a
  // DataCloneError; fail closed before any actor or field state can escape.
  if (typeof structuredClone !== 'function') {
    fail('R246_ROSTER_ROW_SNAPSHOT_UNSUPPORTED',
      rowPath + ' cannot be verified as ordinary JSON data in this runtime', { path: rowPath });
  }
  try {
    structuredClone(rawUnit);
  } catch (_) {
    fail('R246_ROSTER_ROW_PROXY_UNSUPPORTED',
      rowPath + ' is Proxy-backed or not safely cloneable; no roster state was emitted', {
        path: rowPath
      });
  }

  const ownDescriptors = descriptorGraph.get(rawUnit) || Object.create(null);
  const inheritedFields = new LIVE_OBSERVATION_SET_CONSTRUCTOR();
  let prototypeFailure = false;
  let prototype;
  try {
    prototype = Object.getPrototypeOf(rawUnit);
  } catch (_) {
    prototypeFailure = true;
    prototype = null;
  }

  const seen = liveObservationSetFromIndexedValues([rawUnit]);
  let depth = 0;
  while (!prototypeFailure && prototype !== null) {
    if (liveObservationSetHas(seen, prototype) || depth >= 128) {
      prototypeFailure = true;
      break;
    }
    liveObservationSetAdd(seen, prototype);
    depth += 1;
    let prototypeDescriptors;
    try {
      prototypeDescriptors = Object.getOwnPropertyDescriptors(prototype);
    } catch (_) {
      prototypeFailure = true;
      break;
    }
    for (let fieldIndex = 0; fieldIndex < ROSTER_ROW_SOURCE_FIELDS.length; fieldIndex += 1) {
      const field = ROSTER_ROW_SOURCE_FIELDS[fieldIndex];
      if (!Object.prototype.hasOwnProperty.call(ownDescriptors, field)
          && !liveObservationSetHas(inheritedFields, field)
          && Object.prototype.hasOwnProperty.call(prototypeDescriptors, field)) {
        liveObservationSetAdd(inheritedFields, field);
      }
    }
    try {
      prototype = Object.getPrototypeOf(prototype);
    } catch (_) {
      prototypeFailure = true;
    }
  }

  const snapshots = {};
  for (let fieldIndex = 0; fieldIndex < ROSTER_ROW_SOURCE_FIELDS.length; fieldIndex += 1) {
    const field = ROSTER_ROW_SOURCE_FIELDS[fieldIndex];
    const descriptor = ownDescriptors[field];
    if (!descriptor) {
      snapshots[field] = {
        present: false,
        state: liveObservationSetHas(inheritedFields, field) ? 'inherited'
          : prototypeFailure ? 'reflection_error' : 'absent',
        value: undefined
      };
      continue;
    }
    // Accessors are rejected during the graph capture above.
    snapshots[field] = {
      present: true,
      state: classifyCapturedRosterFieldValue(field, descriptor.value),
      value: descriptor.value
    };
  }
  return snapshots;
}

function observeCurrentStatusField(rowSnapshot, spec, identity, matchId, lastLogId, turnNo) {
  const field = spec.field;
  const captured = rowSnapshot[field] || {
    present: false, state: 'reflection_error', value: undefined
  };
  const base = {
    field,
    value: null,
    knownness: captured.state,
    sourceFieldState: captured.state,
    evidenceClass: 'unknown',
    temporalScope: 'current_same_response_roster',
    sourcePath: 'teams.' + identity.side + '.players_by_num.' + identity.slot + '.' + field,
    matchId, turnNo, observedAtLogId: lastLogId
  };
  if (!captured.present || captured.state === 'accessor'
      || captured.state === 'reflection_error' || captured.state === 'inherited') {
    return base;
  }

  const rawValue = captured.value;
  const typeValid = spec.valueType === 'boolean'
    ? typeof rawValue === 'boolean'
    : spec.valueType === 'nonnegative_finite_number'
      ? typeof rawValue === 'number' && Number.isFinite(rawValue) && rawValue >= 0
      : spec.valueType === 'nullable_taunt_source'
        ? rawValue === null || (typeof rawValue === 'string' && liveObservationSetHas(TAUNT_SOURCE_VALUES, rawValue))
        : typeof rawValue === 'number' && Number.isSafeInteger(rawValue) && rawValue >= 0
          && (spec.maxValue == null || rawValue <= spec.maxValue);
  if (!typeValid) {
    return {
      ...base,
      knownness: rawValue === null ? 'malformed_explicit_null'
        : rawValue === undefined ? 'malformed_explicit_undefined'
          : captured.state === 'non_finite_number' ? 'malformed_non_finite_number'
            : spec.valueType === 'boolean' ? 'malformed_boolean_value'
              : spec.valueType === 'nullable_taunt_source' ? 'malformed_enum_value'
                : typeof rawValue === 'number' && spec.maxValue != null
                  && Number.isSafeInteger(rawValue) && rawValue > spec.maxValue
                  ? 'malformed_safe_integer_out_of_range'
                  : typeof rawValue === 'number' ? 'malformed_nonnegative_safe_integer'
                    : 'malformed_numeric_value'
    };
  }

  return {
    ...base,
    value: rawValue,
    knownness: spec.valueType === 'boolean'
      ? rawValue ? 'observed_boolean_true' : 'observed_boolean_false'
      : spec.valueType === 'nullable_taunt_source'
        ? rawValue === null ? 'observed_explicit_null' : 'observed_enum_value'
        : rawValue === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive',
    evidenceClass: 'observed_context'
  };
}

function normalizeRosterState(payload, matchId, lastLogId, turnNo) {
  const teams = recordAt(payload.teams, 'teams');
  const units = [];
  for (let sideIndex = 0; sideIndex < SIDES.length; sideIndex += 1) {
    const side = SIDES[sideIndex];
    const sidePayload = recordAt(teams[side], `teams.${side}`);
    const players = recordAt(sidePayload.players_by_num, `teams.${side}.players_by_num`);
    const playerEntries = Object.entries(players);
    for (let playerIndex = 0; playerIndex < playerEntries.length; playerIndex += 1) {
      const slot = playerEntries[playerIndex][0];
      const rawUnitValue = playerEntries[playerIndex][1];
      const rawUnit = recordAt(rawUnitValue, `teams.${side}.players_by_num.${slot}`);
      const rowPath = `teams.${side}.players_by_num.${slot}`;
      const rowSnapshot = snapshotOwnRosterFields(rawUnit, rowPath);
      const unitKeySnapshot = rowSnapshot.key;
      if (!unitKeySnapshot.present || unitKeySnapshot.state === 'accessor'
          || unitKeySnapshot.state === 'reflection_error') {
        fail('R246_ROSTER_UNIT_KEY_INVALID',
          rowPath + '.key must be an own data property so actor identity can be bound without invoking accessors', {
            path: rowPath + '.key', valueType: unitKeySnapshot.state
          });
      }
      const unitKey = requiredText(unitKeySnapshot.value, rowPath + '.key');
      const unit = {
        matchId,
        observedAtLogId: lastLogId,
        turnNo,
        source: SOURCE,
        observationKind: 'current_roster_display_snapshot',
        unitKey,
        unitKeyFieldState: unitKeySnapshot.state,
        side,
        slot: String(slot),
        statusObservations: CURRENT_STATUS_FIELDS.map(spec =>
          observeCurrentStatusField(rowSnapshot, spec, { side, slot: String(slot) },
            matchId, lastLogId, turnNo)),
        mechanicStateObservations: MECHANIC_STATE_FIELDS.map(spec =>
          observeCurrentStatusField(rowSnapshot, spec, { side, slot: String(slot) },
            matchId, lastLogId, turnNo)),
        // Every public field is captured from one own descriptor. Accessors are
        // represented in fieldStates and are never evaluated.
        tokenFieldStates: { tokens: 'not_captured', tokensMax: 'not_captured' },
        fields: {},
        fieldStates: {}
      };
      const fieldSnapshotPairs = Object.entries(PUBLIC_ROSTER_FIELD_MAP)
        .map(entry => [entry[0], rowSnapshot[entry[1]]]);
      const fieldSnapshots = objectFromIndexedEntries(fieldSnapshotPairs);
      const fieldSnapshotEntries = Object.entries(fieldSnapshots);
      for (let snapshotIndex = 0; snapshotIndex < fieldSnapshotEntries.length; snapshotIndex += 1) {
        const destination = fieldSnapshotEntries[snapshotIndex][0];
        const snapshot = fieldSnapshotEntries[snapshotIndex][1];
        unit.fieldStates[destination] = snapshot.state;
        // The raw effects array is intentionally not projected here. Its
        // nested members are owned by the exact-response R244 sanitized sidecar.
        if (destination !== 'effects' && snapshot.present
            && snapshot.state !== 'accessor' && snapshot.state !== 'reflection_error') {
          unit.fields[destination] = snapshot.value;
        }
      }
      unit.tokenFieldStates = {
        tokens: fieldSnapshots.tokens.state,
        tokensMax: fieldSnapshots.tokensMax.state
      };
      const combatStatSnapshots = objectFromIndexedEntries(CURRENT_COMBAT_STAT_FIELDS.map(field => [
        field, rowSnapshot[field]
      ]));
      unit.combatStatFieldsPresent = CURRENT_COMBAT_STAT_FIELDS.filter(field =>
        combatStatSnapshots[field].present);
      unit.combatStatFieldStates = objectFromIndexedEntries(CURRENT_COMBAT_STAT_FIELDS.map(field => [
        field, combatStatSnapshots[field].state
      ]));
      unit.combatStatValues = objectFromIndexedEntries(CURRENT_COMBAT_STAT_FIELDS
        .filter(field => combatStatSnapshots[field].present)
        .map(field => [field, combatStatSnapshots[field].value]));
      // Deliberately do not infer core attack/defense, equipment, or pet stats
      // from visible card values; only explicitly present server fields are listed.
      units.push(unit);
    }
  }
  return units;
}

function buildAttackObservation(log, matchId) {
  const details = recordAt(log.details, `new_logs[${log.id}].details`);
  const formula = recordAt(details.formula, `new_logs[${log.id}].details.formula`);
  const actor = recordAt(details.actor, `new_logs[${log.id}].details.actor`);
  const target = recordAt(details.target, `new_logs[${log.id}].details.target`);
  const skill = recordAt(details.skill, `new_logs[${log.id}].details.skill`);
  const actorSide = requiredText(actor.side, `new_logs[${log.id}].details.actor.side`);
  const targetSide = requiredText(target.side, `new_logs[${log.id}].details.target.side`);
  if (!SIDES.includes(actorSide) || !SIDES.includes(targetSide)) {
    fail('R246_ATTACK_SIDE_INVALID', `attack log ${log.id} must identify valid actor/target sides`, {
      logId: log.id, actorSide, targetSide
    });
  }
  const actorKey = requiredText(actor.key, `new_logs[${log.id}].details.actor.key`);
  const targetKey = requiredText(target.key, `new_logs[${log.id}].details.target.key`);
  const fieldNames = Object.keys(formula);
  // Keep a typed event-duration observation separate from any current
  // remaining-turn clock. Judgment Seal's duration is not proof that the
  // modifier landed and is not a recipient/source-owned expiry state.
  const durationFullTurnsSource = projectSingleSourceField(formula, ['duration_full_turns']);
  const durationFullTurns = durationFullTurnsSource.status === 'single_field'
      && durationFullTurnsSource.fieldState === 'number_positive'
      && Number.isSafeInteger(durationFullTurnsSource.value)
    ? durationFullTurnsSource.value : null;
  return {
    matchId,
    logId: log.id,
    datetime: log.datetime == null ? null : String(log.datetime),
    source: SOURCE,
    sourcePath: `new_logs[id=${log.id}].details.formula`,
    observationKind: 'attack_exchange_formula_snapshot',
    temporalScope: 'this_exchange_only',
    currentStatsPromotion: 'forbidden_without_newer_observation_or_explicit_state_rule',
    actor: {
      unitKey: actorKey,
      side: actorSide,
      name: actor.name == null ? null : String(actor.name),
      hpBefore: Object.prototype.hasOwnProperty.call(actor, 'hp_before') ? actor.hp_before : undefined,
      hpAfter: Object.prototype.hasOwnProperty.call(actor, 'hp_after') ? actor.hp_after : undefined,
      shieldBefore: Object.prototype.hasOwnProperty.call(actor, 'shield_before') ? actor.shield_before : undefined,
      shieldAfter: Object.prototype.hasOwnProperty.call(actor, 'shield_after') ? actor.shield_after : undefined
    },
    target: {
      unitKey: targetKey,
      side: targetSide,
      name: target.name == null ? null : String(target.name),
      hpBefore: Object.prototype.hasOwnProperty.call(target, 'hp_before') ? target.hp_before : undefined,
      hpAfter: Object.prototype.hasOwnProperty.call(target, 'hp_after') ? target.hp_after : undefined,
      shieldBefore: Object.prototype.hasOwnProperty.call(target, 'shield_before') ? target.shield_before : undefined,
      shieldAfter: Object.prototype.hasOwnProperty.call(target, 'shield_after') ? target.shield_after : undefined
    },
    skill: {
      id: Object.prototype.hasOwnProperty.call(skill, 'id') ? skill.id : undefined,
      name: requiredText(skill.name, `new_logs[${log.id}].details.skill.name`),
      sourceName: skill.source_name == null ? null : String(skill.source_name),
      cost: Object.prototype.hasOwnProperty.call(skill, 'cost') ? skill.cost : undefined,
      isSupportFollowup: Object.prototype.hasOwnProperty.call(skill, 'is_support_followup') ? skill.is_support_followup : undefined
    },
    auto: Object.prototype.hasOwnProperty.call(details, 'auto') ? details.auto : undefined,
    formulaFieldsPresent: fieldNames,
    durationFullTurns,
    durationFullTurnsSource,
    actorCombatStats: {
      attack: copyNestedMappedFields(formula, ACTOR_ATTACK_FIELDS),
      defense: copyMappedFields(formula, ACTOR_DEFENSE_FIELDS)
    },
    targetCombatStats: {
      attack: copyMappedFields(formula, TARGET_ATTACK_FIELDS),
      defense: copyNestedMappedFields(formula, TARGET_DEFENSE_FIELDS)
    },
    exchange: copyMappedFields(formula, EXCHANGE_FIELDS),
    resolution: copyMappedFields(formula, RESOLUTION_FIELDS),
    sourceNotes: {
      attack: Array.isArray(formula.attack_notes) ? formula.attack_notes.slice() : [],
      defense: Array.isArray(formula.defense_notes) ? formula.defense_notes.slice() : []
    },
    // Keep the complete source formula as well as the stable named projections.
    // New server fields therefore survive without waiting for an adapter update.
    rawFormula: { ...formula }
  };
}

function projectSingleSourceField(source, candidateFields) {
  const fieldStates = objectFromIndexedEntries(candidateFields.map(field => [
    field, classifySourceFieldState(source, field)
  ]));
  const presentFields = candidateFields.filter(field =>
    Object.prototype.hasOwnProperty.call(source, field));
  const field = presentFields.length === 1 ? presentFields[0] : null;
  const status = presentFields.length === 0 ? 'absent'
    : presentFields.length === 1 ? 'single_field' : 'ambiguous_multiple_fields';
  return Object.freeze({
    status,
    field,
    fieldState: field === null ? null : fieldStates[field],
    fieldStates: Object.freeze(fieldStates),
    value: field === null ? null : source[field]
  });
}

function buildDetailedEventObservations(logRows, matchId) {
  const effectObservations = [];
  const resourceObservations = [];
  const supportObservations = [];
  for (let rowIndex = 0; rowIndex < logRows.length; rowIndex += 1) {
    const row = logRows[rowIndex];
    if (!row.rawDetailsSnapshot) continue;
    const details = row.rawDetailsSnapshot;
    const formula = isRecord(details.formula) ? details.formula : {};
    const actor = isRecord(details.actor) ? details.actor : null;
    const target = isRecord(details.target) ? details.target : null;
    const skill = isRecord(details.skill) ? details.skill : null;
    const event = {
      matchId,
      logId: row.logId,
      datetime: row.datetime,
      kind: row.kind,
      source: SOURCE,
      actor: actor ? { key: actor.key ?? null, name: actor.name ?? null, side: actor.side ?? null } : null,
      target: target ? { key: target.key ?? null, name: target.name ?? null, side: target.side ?? null } : null,
      skill: skill ? { id: skill.id ?? null, name: skill.name ?? null, cost: skill.cost ?? null } : null,
      formula: { ...formula },
      rawDetailsSnapshot: details
    };
    if (['passive', 'status'].includes(row.kind)) {
      const effectSource = projectSingleSourceField(formula, ['effect', 'curse', 'status']);
      const durationFullTurnsSource = projectSingleSourceField(
        formula, ['duration_full_turns', 'duration_turns']);
      effectObservations.push({
        ...event,
        effect: effectSource.value,
        effectSource,
        // Preserve the convenience duration only when exactly one wire field
        // supplied it. Multiple aliases are ambiguous even when one is null
        // or both values happen to agree; consumers must not infer precedence.
        durationFullTurns: durationFullTurnsSource.value,
        durationFullTurnsSource,
        temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer'
      });
    } else if (row.kind === 'advanced_resource') {
      resourceObservations.push({
        ...event,
        resource: formula.resource ?? null,
        before: formula.before ?? null,
        after: formula.after ?? null,
        max: formula.max ?? null,
        consumedBeforeGain: formula.consumed_before_gain ?? null,
        temporalScope: 'event_transition_not_inferred_current_resource'
      });
    } else if (['support', 'npc_support', 'heal', 'revive', 'splash', 'npc_skill_damage'].includes(row.kind)) {
      supportObservations.push({
        ...event,
        temporalScope: 'event_outcome_raw_detail_requires_type_specific_projection'
      });
    }
  }
  return { effectObservations, resourceObservations, supportObservations };
}

function auditBatchCursor(logIds, sinceLogId, lastLogId) {
  if (sinceLogId == null) {
    return {
      assessed: false,
      status: 'unassessed_no_since_log_id',
      sinceLogId: null,
      lastLogId,
      expectedLogCount: null,
      observedLogCount: logIds.length,
      missingLogIds: []
    };
  }
  const since = integerAt(sinceLogId, 'sinceLogId', 0);
  if (since > lastLogId) fail('R246_CURSOR_REVERSED', 'sinceLogId cannot exceed payload.last_log_id', { sinceLogId: since, lastLogId });
  const expectedLogCount = lastLogId - since;
  const missingLogIds = [];
  let expected = since + 1;
  for (let idIndex = 0; idIndex < logIds.length; idIndex += 1) {
    const id = logIds[idIndex];
    while (expected < id && expected <= lastLogId) {
      missingLogIds.push(expected);
      expected += 1;
    }
    if (id >= expected) expected = id + 1;
  }
  while (expected <= lastLogId) {
    missingLogIds.push(expected);
    expected += 1;
  }
  const inRangeIds = logIds.filter(id => id > since && id <= lastLogId);
  const observedInRange = liveObservationSetFromIndexedValues(inRangeIds).size;
  const contiguous = missingLogIds.length === 0 && observedInRange === expectedLogCount;
  return {
    assessed: true,
    status: contiguous ? 'contiguous_response_batch_only' : 'response_batch_has_cursor_gaps',
    sinceLogId: since,
    lastLogId,
    expectedLogCount,
    observedLogCount: observedInRange,
    missingLogIds
  };
}

function extractLiveCombatStatObservationsResearch246(payload, {
  sinceLogId = null,
  includeRosterState = true
} = {}) {
  recordAt(payload, 'battleState');
  if (payload.ok !== true) fail('R246_STATE_NOT_OK', 'state response must have ok:true', { ok: payload.ok });
  const match = recordAt(payload.match, 'match');
  const seasonMatch = isRecord(payload.season_match) ? payload.season_match : null;
  const matchIdValue = seasonMatch && seasonMatch.id != null ? seasonMatch.id : (payload.match_id ?? payload.match?.match_id);
  const matchId = matchIdValue == null ? null : integerAt(matchIdValue, 'season_match.id', 1);
  const lastLogId = integerAt(payload.last_log_id, 'last_log_id', 0);
  const turnNo = exactTurnNumberAt(match.turn_no, 'match.turn_no', 0);
  const normalizedSinceLogId = sinceLogId == null ? null : integerAt(sinceLogId, 'sinceLogId', 0);
  const logSourceSnapshot = snapshotOwnLogSource(payload);
  const logs = logSourceSnapshot.map((raw, index) => {
    recordAt(raw, `new_logs[${index}]`);
    return { raw, id: integerAt(raw.id, `new_logs[${index}].id`, 1) };
  });
  const seenIds = new LIVE_OBSERVATION_SET_CONSTRUCTOR();
  let previousId = normalizedSinceLogId;
  for (let logIndex = 0; logIndex < logs.length; logIndex += 1) {
    const log = logs[logIndex];
    if (liveObservationSetHas(seenIds, log.id)) fail('R246_DUPLICATE_LOG_ID', `new_logs contains duplicate log id ${log.id}`, { logId: log.id });
    liveObservationSetAdd(seenIds, log.id);
    if (previousId != null && log.id <= previousId) {
      fail('R246_LOG_ORDER_INVALID', `new_logs must be strictly increasing and after sinceLogId; saw ${log.id} after ${previousId}`, {
        logId: log.id, previousId, sinceLogId: normalizedSinceLogId
      });
    }
    if (log.id > lastLogId) fail('R246_LOG_AFTER_CURSOR', `log ${log.id} is beyond last_log_id ${lastLogId}`, { logId: log.id, lastLogId });
    previousId = log.id;
  }
  const logIds = logs.map(log => log.id);
  const cursor = auditBatchCursor(logIds, normalizedSinceLogId, lastLogId);
  const attackObservations = [];
  const logRows = [];
  for (let entryIndex = 0; entryIndex < logs.length; entryIndex += 1) {
    const entry = logs[entryIndex];
    const details = isRecord(entry.raw.details) ? entry.raw.details : null;
    const kind = details && details.kind != null ? String(details.kind) : 'untyped_or_no_details';
    logRows.push({
      logId: entry.id,
      datetime: entry.raw.datetime == null ? null : String(entry.raw.datetime),
      kind,
      content: entry.raw.content == null ? null : String(entry.raw.content),
      hasDetails: details !== null,
      hasFormula: Boolean(details && isRecord(details.formula)),
      // Retain the exact cached modal payload so non-attack records are not reduced
      // to a text-only placeholder and conflicting replays cannot pass unnoticed.
      rawDetailsSnapshot: details
    });
    if (kind === 'attack' && details && isRecord(details.formula)) {
      attackObservations.push(buildAttackObservation(entry.raw, matchId));
    }
  }

  const eventObservations = buildDetailedEventObservations(logRows, matchId);
  const rosterState = includeRosterState
    ? normalizeRosterState(payload, matchId, lastLogId, turnNo) : []; 
  const observationBatch = {
    schemaVersion: '1.3.0',
    source: SOURCE,
    matchId,
    turnNo,
    matchEnded: Boolean(match.ended),
    lastLogId,
    cursor,
    logRows,
    rosterState,
    attackObservations,
    effectObservations: eventObservations.effectObservations,
    resourceObservations: eventObservations.resourceObservations,
    supportObservations: eventObservations.supportObservations,
    completeness: {
      responseBatchOnly: true,
      fullMatchHistoryCertified: false,
      combatantBaseStatsComplete: false,
      liveCurrentStatsEstablishedByHistoricalFormulaRows: false,
      missingFormulaFieldsInvented: false,
      rosterDisplayStateIsNotCombatStatProfile: true
    }
  };
  let detachedSnapshot;
  try {
    // Detach every nested roster, formula, event and log value from the raw
    // caller-owned response graph before issuing this immutable batch.
    detachedSnapshot = structuredClone(observationBatch);
  } catch (cause) {
    fail('R246_OBSERVATION_SNAPSHOT_DETACH_FAILED',
      'R246 observation batch could not be detached from the source response',
      { causeName: cause && cause.name ? String(cause.name) : 'unknown' });
  }
  freezeObservationSnapshot(detachedSnapshot);
  issuedObservationBatches.set(detachedSnapshot, {
    sourcePayload: payload,
    snapshot: detachedSnapshot
  });
  return detachedSnapshot;
}

function createLiveCombatStatObservationLedgerResearch246() {
  const matches = new Map();

  function ingest(payload, options = {}) {
    if (options.sinceLogId == null) {
      fail('R246_LEDGER_CURSOR_REQUIRED', 'the match-scoped ledger requires the exact since_log_id used for this state poll');
    }
    const batch = extractLiveCombatStatObservationsResearch246(payload, options);
    if (batch.matchId == null) fail('R246_MATCH_ID_REQUIRED_FOR_LEDGER', 'season_match.id or match_id is required to accumulate a ledger');
    const key = LIVE_OBSERVATION_STRING(batch.matchId);
    let state = matches.get(key);
    if (!state) {
      state = {
        matchId: batch.matchId,
        lastLogId: null,
        batches: [],
        logRowsById: new Map(),
        attacksByLogId: new Map(),
        effectsByLogId: new Map(),
        resourcesByLogId: new Map(),
        supportByLogId: new Map(),
        rosterSnapshots: []
      };
      matches.set(key, state);
    }

    let replayOfStoredBatch = false;
    if (state.lastLogId != null && options.sinceLogId != null) {
      const requestedSince = integerAt(options.sinceLogId, 'sinceLogId', 0);
      if (requestedSince !== state.lastLogId) {
        replayOfStoredBatch = batch.lastLogId <= state.lastLogId
          && state.batches.some(priorBatch =>
            priorBatch.sinceLogId === batch.cursor.sinceLogId
            && priorBatch.lastLogId === batch.lastLogId
            && JSON.stringify(priorBatch.observedLogIds) === JSON.stringify(batch.logRows.map(row => row.logId))
          );
        if (!replayOfStoredBatch) {
          fail('R246_LEDGER_CURSOR_CHAIN_MISMATCH', 'a new batch must start from the ledger high-water log id; only a fully stored exact replay may use an older cursor', {
            matchId: batch.matchId, expectedSinceLogId: state.lastLogId, suppliedSinceLogId: requestedSince
          });
        }
      }
    }
    if (batch.cursor.assessed && batch.cursor.status !== 'contiguous_response_batch_only' && !replayOfStoredBatch) {
      fail('R246_LEDGER_BATCH_GAP', 'cannot append a cursor-gapped batch to the observation ledger', {
        matchId: batch.matchId, cursor: batch.cursor
      });
    }

    // R353 transactional preflight: detect every row/formula/event conflict
    // before mutating any ledger Map. This keeps the prior high-water cursor
    // and all stored evidence intact when an incremental response is rejected.
    const incomingAttackByLogId = new Map();
    for (let attackIndex = 0; attackIndex < batch.attackObservations.length; attackIndex += 1) {
      const attack = batch.attackObservations[attackIndex];
      incomingAttackByLogId.set(attack.logId, attack);
    }
    for (let rowIndex = 0; rowIndex < batch.logRows.length; rowIndex += 1) {
      const row = batch.logRows[rowIndex];
      const prior = state.logRowsById.get(row.logId);
      const incomingAttack = incomingAttackByLogId.get(row.logId) || null;
      if (prior && JSON.stringify(prior) !== JSON.stringify(row)) {
        const code = row.kind === 'attack' && row.hasFormula
          ? 'R246_ATTACK_OBSERVATION_CONFLICT'
          : row.hasDetails
            ? 'R246_EVENT_OBSERVATION_CONFLICT'
            : 'R246_LOG_OBSERVATION_CONFLICT';
        fail(code, `log ${row.logId} changed across repeated state responses`, {
          matchId: batch.matchId, logId: row.logId
        });
      }
      const existingAttack = state.attacksByLogId.get(row.logId) || null;
      if (prior && JSON.stringify(existingAttack) !== JSON.stringify(incomingAttack)) {
        fail('R246_ATTACK_OBSERVATION_CONFLICT', `attack formula snapshot for log ${row.logId} changed`, {
          matchId: batch.matchId, logId: row.logId
        });
      }
    }
    for (let attackIndex = 0; attackIndex < batch.attackObservations.length; attackIndex += 1) {
      const attack = batch.attackObservations[attackIndex];
      const prior = state.attacksByLogId.get(attack.logId);
      if (prior && JSON.stringify(prior) !== JSON.stringify(attack)) {
        fail('R246_ATTACK_OBSERVATION_CONFLICT', `attack formula snapshot for log ${attack.logId} changed`, {
          matchId: batch.matchId, logId: attack.logId
        });
      }
    }
    const observationCollections = [
      ['effectsByLogId', batch.effectObservations],
      ['resourcesByLogId', batch.resourceObservations],
      ['supportByLogId', batch.supportObservations]
    ];
    for (let collectionIndex = 0; collectionIndex < observationCollections.length; collectionIndex += 1) {
      const collection = observationCollections[collectionIndex][0];
      const observations = observationCollections[collectionIndex][1];
      for (let observationIndex = 0; observationIndex < observations.length; observationIndex += 1) {
        const observation = observations[observationIndex];
        const prior = state[collection].get(observation.logId);
        if (prior && JSON.stringify(prior) !== JSON.stringify(observation)) {
          fail('R246_EVENT_OBSERVATION_CONFLICT', `detailed event ${observation.logId} changed`, {
            matchId: batch.matchId, logId: observation.logId, collection
          });
        }
      }
    }

    for (let rowIndex = 0; rowIndex < batch.logRows.length; rowIndex += 1) {
      const row = batch.logRows[rowIndex];
      const prior = state.logRowsById.get(row.logId);
      if (prior) {
        const existingAttack = state.attacksByLogId.get(row.logId) || null;
        const incomingAttack = batch.attackObservations.find(item => item.logId === row.logId) || null;
        if (JSON.stringify(prior) !== JSON.stringify(row)) {
          const code = row.kind === 'attack' && row.hasFormula
            ? 'R246_ATTACK_OBSERVATION_CONFLICT'
            : row.hasDetails
              ? 'R246_EVENT_OBSERVATION_CONFLICT'
              : 'R246_LOG_OBSERVATION_CONFLICT';
          fail(code, `log ${row.logId} changed across repeated state responses`, {
            matchId: batch.matchId, logId: row.logId
          });
        }
        if (JSON.stringify(existingAttack) !== JSON.stringify(incomingAttack)) {
          fail('R246_ATTACK_OBSERVATION_CONFLICT', `attack formula snapshot for log ${row.logId} changed`, {
            matchId: batch.matchId, logId: row.logId
          });
        }
        continue;
      }
      state.logRowsById.set(row.logId, row);
    }
    for (let attackIndex = 0; attackIndex < batch.attackObservations.length; attackIndex += 1) {
      const attack = batch.attackObservations[attackIndex];
      const prior = state.attacksByLogId.get(attack.logId);
      if (prior && JSON.stringify(prior) !== JSON.stringify(attack)) {
        fail('R246_ATTACK_OBSERVATION_CONFLICT', `attack formula snapshot for log ${attack.logId} changed`, {
          matchId: batch.matchId, logId: attack.logId
        });
      }
      state.attacksByLogId.set(attack.logId, attack);
    }
    const settlementCollections = [
      ['effectsByLogId', batch.effectObservations],
      ['resourcesByLogId', batch.resourceObservations],
      ['supportByLogId', batch.supportObservations]
    ];
    for (let collectionIndex = 0; collectionIndex < settlementCollections.length; collectionIndex += 1) {
      const collection = settlementCollections[collectionIndex][0];
      const observations = settlementCollections[collectionIndex][1];
      for (let observationIndex = 0; observationIndex < observations.length; observationIndex += 1) {
        const observation = observations[observationIndex];
        const prior = state[collection].get(observation.logId);
        if (prior && JSON.stringify(prior) !== JSON.stringify(observation)) {
          fail('R246_EVENT_OBSERVATION_CONFLICT', `detailed event ${observation.logId} changed`, {
            matchId: batch.matchId, logId: observation.logId, collection
          });
        }
        state[collection].set(observation.logId, observation);
      }
    }
    if (replayOfStoredBatch) return batch;
    for (let rosterIndex = 0; rosterIndex < batch.rosterState.length; rosterIndex += 1) {
      state.rosterSnapshots.push(batch.rosterState[rosterIndex]);
    }
    state.batches.push({
      sinceLogId: batch.cursor.sinceLogId,
      lastLogId: batch.lastLogId,
      observedLogIds: batch.logRows.map(row => row.logId),
      cursorStatus: batch.cursor.status,
      attackObservationCount: batch.attackObservations.length,
      effectObservationCount: batch.effectObservations.length,
      resourceObservationCount: batch.resourceObservations.length,
      supportObservationCount: batch.supportObservations.length
    });
    state.lastLogId = Math.max(state.lastLogId == null ? 0 : state.lastLogId, batch.lastLogId);
    return batch;
  }

  function snapshot(matchId) {
    const state = matches.get(String(matchId));
    if (!state) return null;
    const logRows = [...state.logRowsById.values()].sort((a, b) => a.logId - b.logId);
    const attackObservations = [...state.attacksByLogId.values()].sort((a, b) => a.logId - b.logId);
    const effectObservations = [...state.effectsByLogId.values()].sort((a, b) => a.logId - b.logId);
    const resourceObservations = [...state.resourcesByLogId.values()].sort((a, b) => a.logId - b.logId);
    const supportObservations = [...state.supportByLogId.values()].sort((a, b) => a.logId - b.logId);
    const unitCombatHistory = new Map();
    for (let observationIndex = 0; observationIndex < attackObservations.length; observationIndex += 1) {
      const observation = attackObservations[observationIndex];
      const roles = ['actor', 'target'];
      for (let roleIndex = 0; roleIndex < roles.length; roleIndex += 1) {
        const role = roles[roleIndex];
        const unitKey = observation[role].unitKey;
        if (!unitCombatHistory.has(unitKey)) unitCombatHistory.set(unitKey, []);
        unitCombatHistory.get(unitKey).push({
          logId: observation.logId,
          role,
          skillName: observation.skill.name,
          temporalScope: observation.temporalScope,
          attack: role === 'actor' ? observation.actorCombatStats.attack : observation.targetCombatStats.attack,
          defense: role === 'actor' ? observation.actorCombatStats.defense : observation.targetCombatStats.defense,
          sourceNotes: role === 'actor' ? observation.sourceNotes.attack : observation.sourceNotes.defense
        });
      }
    }
    return {
      schemaVersion: '1.0.0',
      matchId: state.matchId,
      lastLogId: state.lastLogId,
      batches: state.batches.slice(),
      logRows,
      attackObservations,
      effectObservations,
      resourceObservations,
      supportObservations,
      rosterSnapshots: state.rosterSnapshots.slice(),
      unitCombatHistory: [...unitCombatHistory.entries()].map(([unitKey, observations]) => ({ unitKey, observations }))
    };
  }

  return Object.freeze({
    ingest,
    snapshot,
    reset(matchId) {
      if (matchId == null || String(matchId).trim() === '') {
        fail('R246_LEDGER_RESET_MATCH_REQUIRED', 'reset requires an explicit matchId');
      }
      return matches.delete(String(matchId));
    },
    listMatchIds: () => [...matches.keys()]
  });
}

module.exports = {
  extractLiveCombatStatObservationsResearch246,
  readIssuedObservationR246Batch,
  projectResponseEventSequenceR246,
  projectTauntLifecycleContextR246,
  createLiveCombatStatObservationLedgerResearch246,
  ACTOR_ATTACK_FIELDS,
  ACTOR_DEFENSE_FIELDS,
  TARGET_ATTACK_FIELDS,
  TARGET_DEFENSE_FIELDS,
  EXCHANGE_COMBAT_STAT_COMPONENT_FIELDS,
  EXCHANGE_FIELDS,
  RESOLUTION_FIELDS
};

