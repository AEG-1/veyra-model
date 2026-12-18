
'use strict';

// Detail projections run on page-sourced objects. Capture descriptor
// primitives before any caller Proxy trap can mutate the same realm.
const LOG_ARRAY_IS_ARRAY = Array.isArray;
const LOG_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const LOG_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const LOG_REFLECT_APPLY = Reflect.apply;
const LOG_STRING = String;

/**
 * Read-only adapter for the current Solo PvP state's new_logs[].details payloads.
 *
 * The browser page does not make a second request when a log row is clicked:
 * appendLogs() stores each returned log.details object in logDetailsMap, and
 * openLogDetail() renders that cached object. This adapter consumes the same
 * structured response data. It preserves formula snapshots with log/cursor
 * provenance; it does not promote a historical exchange snapshot to current
 * combatant state or mutate the V4 simulator input.
 */

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !LOG_ARRAY_IS_ARRAY(value);
}

function requireRecord(value, path) {
  if (!isRecord(value)) fail('GAME_CLIENT_LOG_RECORD_INVALID', `${path} must be an object`, { path });
  return value;
}

function safeNonNegativeInteger(value, path) {
  // Accept JSON integer numbers and decimal digit strings, but never coerce
  // booleans, null, empty strings or arbitrary objects into cursor/log IDs.
  const isDecimalString = typeof value === 'string' && /^[0-9]+$/.test(value);
  const isNumber = typeof value === 'number';
  const number = isNumber || isDecimalString ? Number(value) : NaN;
  if (!Number.isSafeInteger(number) || number < 0) {
    fail('GAME_CLIENT_LOG_INTEGER_INVALID', `${path} must be a nonnegative safe integer or decimal digit string`, { path, value });
  }
  return number;
}

function optionalString(value) {
  return value == null ? null : String(value);
}

function pickPresent(source, keys) {
  const result = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== null && source[key] !== undefined) {
      result[key] = source[key];
    }
  }
  return result;
}

const ACTOR_ATTACK_FIELDS = Object.freeze([
  'attack_core_base',
  'attack_core_legacy_bonus',
  'attack_core_before_live_buffs',
  'attack_slot_buff_pct',
  'attack_skill_buff_pct',
  'attack_live_bonus',
  'attack_core_effective',
  'equipment_attack_base',
  'equipment_attack_legacy_bonus',
  'equipment_attack',
  'pet_attack_base',
  'pet_attack_legacy_bonus_raw',
  'pet_attack_contribution_base',
  'pet_attack_contribution_legacy_bonus',
  'pet_attack_contribution',
  'pet_attack_raw_total'
]);

const ACTOR_DEFENSE_FIELDS = Object.freeze([
  'attacker_defense_core_effective',
  'attacker_equipment_defense',
  'attacker_pet_defense_raw_total'
]);

const TARGET_DEFENSE_FIELDS = Object.freeze([
  'defense_core_base',
  'defense_core_legacy_bonus',
  'defense_core_before_live_buffs',
  'defense_slot_buff_pct',
  'defense_skill_buff_pct',
  'defense_live_bonus',
  'defense_core_effective',
  'equipment_defense_base',
  'equipment_defense_legacy_bonus',
  'equipment_defense',
  'pet_defense_base',
  'pet_defense_legacy_bonus_raw',
  'pet_defense_contribution_base',
  'pet_defense_contribution_legacy_bonus',
  'pet_defense_contribution',
  'pet_defense_raw_total'
]);

const TARGET_ATTACK_FIELDS = Object.freeze([
  'defender_attack_core_effective',
  'defender_equipment_attack',
  'defender_pet_attack_raw_total'
]);

function readOwnDataField(record, field) {
  if (record === null || typeof record !== 'object') return { present: false, value: undefined };
  try {
    const descriptor = LOG_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
    if (!descriptor || !LOG_REFLECT_APPLY(LOG_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      return { present: false, value: undefined };
    }
    return { present: true, value: descriptor.value };
  } catch (_reflectionError) {
    return { present: false, value: undefined };
  }
}

function optionalScalarString(value) {
  if (value == null) return null;
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return null;
  return LOG_STRING(value);
}

function projectSkill(details) {
  const container = readOwnDataField(details, 'skill');
  if (!container.present || !isRecord(container.value)) return null;
  const skill = container.value;
  const scalar = field => {
    const result = readOwnDataField(skill, field);
    if (!result.present) return null;
    const value = result.value;
    return value === null || typeof value === 'string'
      || typeof value === 'number' || typeof value === 'boolean' ? value : null;
  };
  return {
    id: scalar('id'),
    name: optionalScalarString(scalar('name')),
    sourceName: optionalScalarString(scalar('source_name')),
    cost: scalar('cost'),
    isSupportFollowup: scalar('is_support_followup')
  };
}

function participantRef(participant, path) {
  if (participant == null) return null;
  requireRecord(participant, path);
  return {
    key: optionalString(participant.key),
    name: optionalString(participant.name),
    side: optionalString(participant.side)
  };
}

function exchangeOutcome(details, formula) {
  const actor = details.actor || {};
  const target = details.target || {};
  return {
    actor: {
      hpBefore: actor.hp_before ?? null,
      hpAfter: actor.hp_after ?? null,
      shieldBefore: actor.shield_before ?? null,
      shieldAfter: actor.shield_after ?? null
    },
    target: {
      hpBefore: target.hp_before ?? null,
      hpAfter: target.hp_after ?? null,
      shieldBefore: target.shield_before ?? null,
      shieldAfter: target.shield_after ?? null
    },
    damage: pickPresent(formula, [
      'exchange_target_damage_base', 'exchange_self_damage_base',
      'target_damage_input', 'self_damage_input', 'target_blocked',
      'target_damage_dealt', 'self_blocked', 'self_damage_dealt'
    ])
  };
}

function projectDetailedLog(log, matchId) {
  requireRecord(log, 'new_logs[]');
  const logId = safeNonNegativeInteger(log.id, 'new_logs[].id');
  if (logId <= 0) fail('GAME_CLIENT_LOG_ID_INVALID', 'new_logs[].id must be > 0', { logId });
  const details = isRecord(log.details) ? log.details : null;
  const base = {
    matchId,
    logId,
    datetime: optionalString(log.datetime),
    content: optionalString(log.content) || '',
    kind: details ? optionalString(details.kind) : null,
    detailsPresent: Boolean(details),
    actor: details ? participantRef(details.actor, `new_logs[${logId}].details.actor`) : null,
    target: details ? participantRef(details.target, `new_logs[${logId}].details.target`) : null,
    skill: details ? projectSkill(details) : null,
    formula: details && isRecord(details.formula) ? details.formula : {},
    rawDetails: details
  };

  const formula = base.formula;
  const hasStatSnapshot = base.kind === 'attack'
    && (Object.keys(pickPresent(formula, ACTOR_ATTACK_FIELDS)).length > 0
      || Object.keys(pickPresent(formula, TARGET_DEFENSE_FIELDS)).length > 0);

  if (hasStatSnapshot) {
    base.statObservation = {
      semantics: 'historical_exchange_formula_snapshot_not_current_state',
      observedAtLogId: logId,
      actor: base.actor ? {
        participant: base.actor,
        attackBuild: pickPresent(formula, ACTOR_ATTACK_FIELDS),
        defenseBuild: pickPresent(formula, ACTOR_DEFENSE_FIELDS)
      } : null,
      target: base.target ? {
        participant: base.target,
        attackBuild: pickPresent(formula, TARGET_ATTACK_FIELDS),
        defenseBuild: pickPresent(formula, TARGET_DEFENSE_FIELDS)
      } : null,
      sourceNotes: {
        attack: Array.isArray(formula.attack_notes) ? formula.attack_notes.slice() : [],
        defense: Array.isArray(formula.defense_notes) ? formula.defense_notes.slice() : []
      },
      exchangeOutcome: exchangeOutcome(details, formula)
    };
  } else {
    base.statObservation = null;
  }

  if (details && (base.kind === 'passive' || base.kind === 'status')) {
    base.effectObservation = {
      observedAtLogId: logId,
      actor: base.actor,
      target: base.target,
      effect: formula.effect ?? formula.curse ?? null,
      durationFullTurns: formula.duration_full_turns ?? formula.duration_turns ?? null,
      formula
    };
  } else {
    base.effectObservation = null;
  }

  if (details && base.kind === 'advanced_resource') {
    base.resourceObservation = {
      observedAtLogId: logId,
      actor: base.actor,
      resource: formula.resource ?? null,
      before: formula.before ?? null,
      after: formula.after ?? null,
      max: formula.max ?? null,
      consumedBeforeGain: formula.consumed_before_gain ?? null
    };
  } else {
    base.resourceObservation = null;
  }

  if (details && ['support', 'npc_support', 'heal', 'revive', 'splash', 'npc_skill_damage'].includes(base.kind)) {
    base.supportObservation = {
      observedAtLogId: logId,
      kind: base.kind,
      actor: base.actor,
      target: base.target,
      skill: base.skill,
      formula,
      semantics: 'raw_support_or_multi_target_event_not_assumed_effect_application'
    };
  } else {
    base.supportObservation = null;
  }
  return base;
}

function computeGapRanges(afterLogId, reportedLastLogId, observedIds) {
  if (afterLogId == null || reportedLastLogId <= afterLogId) return [];
  const gaps = [];
  let expected = afterLogId + 1;
  for (const id of observedIds) {
    if (id < expected) continue;
    if (id > expected) gaps.push({ from: expected, to: id - 1 });
    expected = id + 1;
  }
  if (expected <= reportedLastLogId) gaps.push({ from: expected, to: reportedLastLogId });
  return gaps;
}

/**
 * Extract evidence from one pvp_battle_state.php response.
 * `afterLogId` must be the since_log_id used for that request if cursor
 * continuity is to be assessed. Without it, this function never claims that
 * the returned new_logs[] is a complete match history.
 */
function extractGameClientLogObservationsResearch246(payload, {
  expectedMatchId = null,
  afterLogId = null
} = {}) {
  requireRecord(payload, 'battleState');
  if (payload.ok !== true) fail('GAME_CLIENT_LOG_STATE_NOT_OK', 'battle state must have ok:true');
  requireRecord(payload.match, 'match');
  const seasonMatch = requireRecord(payload.season_match, 'season_match');
  const matchId = safeNonNegativeInteger(seasonMatch.id, 'season_match.id');
  if (matchId <= 0) fail('GAME_CLIENT_LOG_MATCH_ID_INVALID', 'season_match.id must be > 0');
  if (expectedMatchId != null && String(matchId) !== String(expectedMatchId)) {
    fail('GAME_CLIENT_LOG_MATCH_ID_MISMATCH', 'state response belongs to a different match', {
      expectedMatchId: String(expectedMatchId), actualMatchId: String(matchId)
    });
  }
  const reportedLastLogId = safeNonNegativeInteger(payload.last_log_id, 'last_log_id');
  const cursor = afterLogId == null ? null : safeNonNegativeInteger(afterLogId, 'afterLogId');
  const logs = Array.isArray(payload.new_logs) ? payload.new_logs : null;
  if (!logs) fail('GAME_CLIENT_LOG_ARRAY_MISSING', 'pvp_battle_state response must include new_logs[]');

  const records = [];
  const observedIds = [];
  let previousId = cursor;
  for (const log of logs) {
    requireRecord(log, 'new_logs[]');
    const logId = safeNonNegativeInteger(log.id, 'new_logs[].id');
    if (logId <= 0) fail('GAME_CLIENT_LOG_ID_INVALID', 'new_logs[].id must be > 0', { logId });
    if (previousId != null && logId <= previousId) {
      fail('GAME_CLIENT_LOG_ORDER_INVALID', 'new_logs[] must be strictly increasing and newer than the supplied cursor', {
        previousId, logId, afterLogId: cursor
      });
    }
    previousId = logId;
    observedIds.push(logId);
    records.push(projectDetailedLog(log, matchId));
  }
  if (observedIds.length && observedIds[observedIds.length - 1] > reportedLastLogId) {
    fail('GAME_CLIENT_LOG_CURSOR_BEHIND_ROWS', 'last_log_id is earlier than a row returned in new_logs[]', {
      reportedLastLogId, lastObservedLogId: observedIds[observedIds.length - 1]
    });
  }

  const gapRanges = computeGapRanges(cursor, reportedLastLogId, observedIds);
  const coverageKnown = cursor != null;
  const contiguousFromCursor = coverageKnown && gapRanges.length === 0;
  return {
    matchId,
    requestedAfterLogId: cursor,
    reportedLastLogId,
    firstObservedLogId: observedIds.length ? observedIds[0] : null,
    lastObservedLogId: observedIds.length ? observedIds[observedIds.length - 1] : null,
    observedLogCount: records.length,
    coverageKnown,
    contiguousFromCursor,
    gapRanges,
    records,
    statObservations: records.filter(record => record.statObservation).map(record => record.statObservation),
    effectObservations: records.filter(record => record.effectObservation).map(record => record.effectObservation),
    resourceObservations: records.filter(record => record.resourceObservation).map(record => record.resourceObservation),
    supportObservations: records.filter(record => record.supportObservation).map(record => record.supportObservation),
    qualification: 'observed_event_evidence_only_not_full_current_state_reconstruction'
  };
}

module.exports = {
  ACTOR_ATTACK_FIELDS,
  ACTOR_DEFENSE_FIELDS,
  TARGET_ATTACK_FIELDS,
  TARGET_DEFENSE_FIELDS,
  extractGameClientLogObservationsResearch246,
  projectDetailedLog
};

