
'use strict';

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

const GAME_CLIENT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const GAME_CLIENT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const GAME_CLIENT_REFLECT_APPLY = Reflect.apply;
const GAME_CLIENT_NUMBER = Number;
const GAME_CLIENT_NUMBER_IS_SAFE_INTEGER = GAME_CLIENT_NUMBER.isSafeInteger;
const GAME_CLIENT_NUMBER_MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const GAME_CLIENT_ARRAY_PUSH = Array.prototype.push;
const GAME_CLIENT_ARRAY_FILTER = Array.prototype.filter;
const GAME_CLIENT_ARRAY_MAP = Array.prototype.map;
const GAME_CLIENT_ARRAY_IS_ARRAY = Array.isArray;
const GAME_CLIENT_STRING = String;

function gameClientArrayPush(array, value) {
  return GAME_CLIENT_REFLECT_APPLY(GAME_CLIENT_ARRAY_PUSH, array, [value]);
}
function gameClientArrayFilter(array, callback) {
  return GAME_CLIENT_REFLECT_APPLY(GAME_CLIENT_ARRAY_FILTER, array, [callback]);
}
function gameClientArrayMap(array, callback) {
  return GAME_CLIENT_REFLECT_APPLY(GAME_CLIENT_ARRAY_MAP, array, [callback]);
}
function ownDataValueOrFallback(source, key, fallback = null) {
  if (source === null || (typeof source !== 'object' && typeof source !== 'function')) return fallback;
  try {
    const descriptor = GAME_CLIENT_GET_OWN_PROPERTY_DESCRIPTOR(source, key);
    if (!descriptor || !GAME_CLIENT_REFLECT_APPLY(GAME_CLIENT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      return fallback;
    }
    return descriptor.value;
  } catch (_reflectionError) {
    // A hostile Proxy descriptor trap is unavailable evidence, never a reason
    // to abort the shared read-only projection before rawDetails is retained.
    return fallback;
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !GAME_CLIENT_ARRAY_IS_ARRAY(value);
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
  const number = isNumber || isDecimalString ? GAME_CLIENT_NUMBER(value) : NaN;
  if (!GAME_CLIENT_NUMBER_IS_SAFE_INTEGER(number) || number < 0) {
    fail('GAME_CLIENT_LOG_INTEGER_INVALID', `${path} must be a nonnegative safe integer or decimal digit string`, { path, value });
  }
  return number;
}

function optionalString(value) {
  return value == null ? null : GAME_CLIENT_STRING(value);
}

function pickPresent(source, keys) {
  const result = {};
  for (const key of keys) {
    if (GAME_CLIENT_REFLECT_APPLY(GAME_CLIENT_HAS_OWN_PROPERTY, source, [key]) && source[key] !== null && source[key] !== undefined) {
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
  // Project only own data properties from the untrusted response payload.
  // In particular, a details.skill accessor must remain an accessor in rawDetails
  // for downstream evidence classification; never execute it while projecting.
  const detailsValue = ownDataValueOrFallback(log, 'details');
  const details = isRecord(detailsValue) ? detailsValue : null;
  const skillValue = details ? ownDataValueOrFallback(details, 'skill') : null;
  const skill = isRecord(skillValue) ? {
    id: ownDataValueOrFallback(skillValue, 'id') ?? null,
    name: optionalString(ownDataValueOrFallback(skillValue, 'name')),
    sourceName: optionalString(ownDataValueOrFallback(skillValue, 'source_name')),
    cost: ownDataValueOrFallback(skillValue, 'cost') ?? null,
    isSupportFollowup: ownDataValueOrFallback(skillValue, 'is_support_followup') ?? null
  } : null;
  const base = {
    matchId,
    logId,
    datetime: optionalString(log.datetime),
    content: optionalString(log.content) || '',
    kind: details ? optionalString(ownDataValueOrFallback(details, 'kind')) : null,
    detailsPresent: Boolean(details),
    actor: details ? participantRef(ownDataValueOrFallback(details, 'actor'), `new_logs[${logId}].details.actor`) : null,
    target: details ? participantRef(ownDataValueOrFallback(details, 'target'), `new_logs[${logId}].details.target`) : null,
    skill,
    formula: details && isRecord(ownDataValueOrFallback(details, 'formula'))
      ? ownDataValueOrFallback(details, 'formula') : {},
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
        attack: GAME_CLIENT_ARRAY_IS_ARRAY(formula.attack_notes) ? formula.attack_notes.slice() : [],
        defense: GAME_CLIENT_ARRAY_IS_ARRAY(formula.defense_notes) ? formula.defense_notes.slice() : []
      },
      exchangeOutcome: exchangeOutcome(details, formula)
    };
  } else {
    base.statObservation = null;
  }

  if (details && (base.kind === 'passive' || base.kind === 'status')) {
    // The effect consumer may model only these exact public Taunt-producing
    // skill identities. Carry a minimized allowlisted scalar from the same
    // own-data skill snapshot above; never forward arbitrary/private skill
    // labels or the raw nested skill record into the effect observation.
    const observedEffect = formula.effect ?? formula.curse ?? null;
    const tauntSkill = observedEffect === 'Taunt'
      && (base.skill?.name === 'Taunt' || base.skill?.name === 'Rampage Howl')
      ? base.skill.name : undefined;
    base.effectObservation = {
      observedAtLogId: logId,
      actor: base.actor,
      target: base.target,
      effect: observedEffect,
      durationFullTurns: formula.duration_full_turns ?? formula.duration_turns ?? null,
      ...(tauntSkill ? { tauntSkill } : {}),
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
    if (id > expected) gameClientArrayPush(gaps, { from: expected, to: id - 1 });
    expected = id + 1;
  }
  if (expected <= reportedLastLogId) gameClientArrayPush(gaps, { from: expected, to: reportedLastLogId });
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
  if (expectedMatchId != null && GAME_CLIENT_STRING(matchId) !== GAME_CLIENT_STRING(expectedMatchId)) {
    fail('GAME_CLIENT_LOG_MATCH_ID_MISMATCH', 'state response belongs to a different match', {
      expectedMatchId: GAME_CLIENT_STRING(expectedMatchId), actualMatchId: GAME_CLIENT_STRING(matchId)
    });
  }
  const reportedLastLogId = safeNonNegativeInteger(payload.last_log_id, 'last_log_id');
  const cursor = afterLogId == null ? null : safeNonNegativeInteger(afterLogId, 'afterLogId');
  const logs = GAME_CLIENT_ARRAY_IS_ARRAY(payload.new_logs) ? payload.new_logs : null;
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
    gameClientArrayPush(observedIds, logId);
    gameClientArrayPush(records, projectDetailedLog(log, matchId));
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
    statObservations: gameClientArrayMap(gameClientArrayFilter(records, record => record.statObservation), record => record.statObservation),
    effectObservations: gameClientArrayMap(gameClientArrayFilter(records, record => record.effectObservation), record => record.effectObservation),
    resourceObservations: gameClientArrayMap(gameClientArrayFilter(records, record => record.resourceObservation), record => record.resourceObservation),
    supportObservations: gameClientArrayMap(gameClientArrayFilter(records, record => record.supportObservation), record => record.supportObservation),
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

