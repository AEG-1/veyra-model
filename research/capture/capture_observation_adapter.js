
'use strict';

/**
 * Research247: bridge historical capture streams into the same observation
 * semantics used by the R246 live detail projector.
 *
 * This adapter deliberately keeps four source families separate:
 *   - matches: first-seen roster/build manifest (not necessarily turn zero)
 *   - turns: chronological display/resource/effect snapshots
 *   - logs: ordered event rows with exchange-specific details
 *   - raw first/final: state anchors and embedded first-snapshot log copies
 *
 * It never promotes a captured loadout or a historical formula snapshot into
 * current V4 state. Duplicate (matchId, logId) rows are coalesced only when
 * their semantic content agrees; conflicting details fail closed.
 */

const {
  extractGameClientLogObservationsResearch246
} = __require("runtime/adapters/game_client_log_observation.js");

const SCHEMA_VERSION = '1.0.0';
const LOADOUT_FIELDS = Object.freeze({
  attack: {
    base: 'atkBase',
    equipment: 'eqAtk',
    pet: 'petAtk'
  },
  defense: {
    base: 'defBase',
    equipment: 'eqDef',
    pet: 'petDef'
  },
  criticalChance: 'critChance'
});
function appendLoadoutFieldSpecs(target, group, fields) {
  const entries = Object.entries(fields);
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    target.push({ group, property: entry[0], sourceField: entry[1] });
  }
}

const loadoutFieldSpecs = [];
appendLoadoutFieldSpecs(loadoutFieldSpecs, 'attack', LOADOUT_FIELDS.attack);
appendLoadoutFieldSpecs(loadoutFieldSpecs, 'defense', LOADOUT_FIELDS.defense);
loadoutFieldSpecs.push({
  group: 'criticalChance',
  property: 'value',
  sourceField: LOADOUT_FIELDS.criticalChance
});
const LOADOUT_FIELD_SPECS = Object.freeze(loadoutFieldSpecs);

function inspectManifestLoadoutContainer(member, unitKey) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(member, 'loadout');
  } catch (_reflectionError) {
    fail('R247_LOADOUT_REFLECTION_FAILURE', 'could not inspect the own loadout field', {
      unitKey: String(unitKey)
    });
  }
  if (!descriptor) return { state: 'absent', value: null };
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('R247_LOADOUT_CONTAINER_ACCESSOR', 'loadout must be an own data property', {
      unitKey: String(unitKey)
    });
  }
  if (descriptor.value === null) return { state: 'explicit_null', value: null };
  if (!isRecord(descriptor.value)) return { state: 'invalid_type', value: null };
  return { state: 'present', value: descriptor.value };
}

function inspectManifestLoadoutField(loadout, containerState, sourceField, unitKey) {
  const sourcePath = `matches.d.roster[${unitKey}].loadout.${sourceField}`;
  if (containerState !== 'present') {
    return { state: `container_${containerState}`, present: false, value: undefined, sourcePath };
  }
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(loadout, sourceField);
  } catch (_reflectionError) {
    fail('R247_LOADOUT_REFLECTION_FAILURE', 'could not inspect a loadout field', {
      unitKey: String(unitKey), sourceField
    });
  }
  if (!descriptor) return { state: 'absent', present: false, value: undefined, sourcePath };
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { state: 'accessor', present: true, value: undefined, sourcePath };
  }
  const value = descriptor.value;
  if (value === null) return { state: 'explicit_null', present: true, value: undefined, sourcePath };
  if (typeof value !== 'number') {
    return { state: 'invalid_type', present: true, value: undefined, sourcePath };
  }
  if (!Number.isFinite(value)) {
    return { state: 'non_finite', present: true, value: undefined, sourcePath };
  }
  return {
    state: value === 0 ? 'numeric_zero' : 'numeric_nonzero',
    present: true,
    value,
    sourcePath
  };
}

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireRecord(value, path) {
  if (!isRecord(value)) fail('R247_RECORD_REQUIRED', `${path} must be an object`, { path });
  return value;
}

function requireId(value, path) {
  if (value == null || String(value).trim() === '') {
    fail('R247_ID_REQUIRED', `${path} must be present`, { path, value });
  }
  return String(value);
}

function optionalNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeTokenBalanceObservation(source, field, sourcePath) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(source, field);
  } catch (_reflectionError) {
    return {
      status: 'reflection_failure',
      rawValue: null,
      rawType: 'unreadable',
      normalizedValue: null,
      sourcePath
    };
  }
  if (!descriptor) {
    return { status: 'absent', rawValue: null, rawType: 'absent',
      normalizedValue: null, sourcePath };
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { status: 'accessor', rawValue: null, rawType: 'accessor',
      normalizedValue: null, sourcePath };
  }
  const value = descriptor.value;
  if (value === null) {
    return { status: 'explicit_null', rawValue: null, rawType: 'null',
      normalizedValue: null, sourcePath };
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      return { status: 'malformed', rawValue: Number.isFinite(value) ? value : null,
        rawType: 'number', normalizedValue: null, sourcePath };
    }
    return {
      status: value === 0 ? 'numeric_zero' : 'numeric_positive',
      rawValue: value,
      rawType: 'number',
      normalizedValue: value,
      sourcePath
    };
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^\d+$/.test(text)) {
      const normalizedValue = Number(text);
      if (Number.isSafeInteger(normalizedValue) && normalizedValue >= 0) {
        return {
          status: normalizedValue === 0 ? 'numeric_string_zero' : 'numeric_string_positive',
          rawValue: value,
          rawType: 'string',
          normalizedValue,
          sourcePath
        };
      }
    }
    return { status: 'malformed', rawValue: value, rawType: 'string',
      normalizedValue: null, sourcePath };
  }
  return {
    status: 'malformed',
    rawValue: typeof value === 'boolean' ? value : null,
    rawType: Array.isArray(value) ? 'array' : typeof value,
    normalizedValue: null,
    sourcePath
  };
}

function present(source, keys) {
  const out = {};
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined && source[key] !== null) {
      out[key] = source[key];
    }
  }
  return out;
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function envelopeParts(envelope, expectedStream) {
  requireRecord(envelope, 'captureEnvelope');
  if (envelope.s !== expectedStream) {
    fail('R247_STREAM_MISMATCH', `expected stream ${expectedStream}`, {
      expectedStream, actualStream: envelope.s
    });
  }
  return requireRecord(envelope.d, `${expectedStream}.d`);
}

function sourceRef(envelope, stream, defaults = {}) {
  const data = envelope.d || {};
  const supplied = isRecord(envelope._source) ? envelope._source : {};
  return {
    stream,
    archiveMember: supplied.archiveMember ?? defaults.archiveMember ?? null,
    sourceRecordId: data.id == null ? null : String(data.id),
    recordTimestampMs: optionalNumber(data.t),
    manifestFirstSeenAtMs: stream === 'matches' ? optionalNumber(data.firstSeen) : null,
    collectorSource: data.src == null ? null : String(data.src),
    sessionId: defaults.sessionId == null ? null : String(defaults.sessionId),
    observerSide: defaults.observerSide ?? null,
    observerKey: defaults.observerKey == null ? null : String(defaults.observerKey),
    observerPerspectiveStatus: defaults.observerPerspectiveStatus ?? 'unresolved'
  };
}

function normalizeManifestMember(unitKey, value) {
  requireRecord(value, `matches.roster[${unitKey}]`);
  const raw = isRecord(value.raw) ? value.raw : {};
  const loadoutContainer = inspectManifestLoadoutContainer(value, unitKey);
  const loadout = loadoutContainer.value;
  const sideFromKey = String(unitKey).split(':')[0];
  const side = value.side ?? sideFromKey;
  const loadoutProjection = { attack: {}, defense: {} };
  const loadoutFieldStates = { attack: {}, defense: {}, criticalChance: null };
  let presentFieldCount = 0;
  let validNumericFieldCount = 0;
  let invalidFieldCount = 0;
  for (let specIndex = 0; specIndex < LOADOUT_FIELD_SPECS.length; specIndex += 1) {
    const spec = LOADOUT_FIELD_SPECS[specIndex];
    const group = spec.group;
    const property = spec.property;
    const sourceField = spec.sourceField;
    const field = inspectManifestLoadoutField(
      loadout, loadoutContainer.state, sourceField, unitKey
    );
    if (field.present) presentFieldCount += 1;
    const valid = field.state === 'numeric_zero' || field.state === 'numeric_nonzero';
    if (valid) {
      validNumericFieldCount += 1;
      if (group === 'criticalChance') loadoutProjection.criticalChance = field.value;
      else loadoutProjection[group][property] = field.value;
    } else if (field.present) {
      invalidFieldCount += 1;
    }
    const state = {
      state: field.state,
      sourceField,
      sourcePath: field.sourcePath
    };
    if (group === 'criticalChance') loadoutFieldStates.criticalChance = state;
    else loadoutFieldStates[group][property] = state;
  }
  const expectedLoadoutFieldCount = 7;
  return {
    unitKey: String(unitKey),
    side: side == null ? null : String(side),
    slot: value.slot ?? raw.slot ?? null,
    name: value.name ?? raw.username ?? raw.name ?? null,
    className: value.cls ?? raw.role ?? value.className ?? null,
    userId: raw.user_id ?? null,
    npcId: raw.npc_id ?? null,
    hpMaxAtCapture: value.hpMax ?? raw.hp_max ?? null,
    advancedClassNameAtCapture: raw.advanced_class_name ?? null,
    advancedClassSlugAtCapture: raw.advanced_class_slug ?? null,
    advancedResourceNameAtCapture: raw.advanced_resource_name ?? null,
    loadout: validNumericFieldCount ? loadoutProjection : null,
    loadoutFieldStates,
    loadoutCoverage: {
      containerState: loadoutContainer.state,
      // observedFieldCount counts finite numeric projected channels; presentFieldCount
      // separately records all own non-missing observations.
      observedFieldCount: validNumericFieldCount,
      validNumericFieldCount,
      presentFieldCount,
      invalidFieldCount,
      expectedFieldCount: expectedLoadoutFieldCount,
      complete: validNumericFieldCount === expectedLoadoutFieldCount,
      fieldStates: loadoutFieldStates,
      provenance: 'matches.d.roster[unitKey].loadout',
      timestampStatus: 'no_field_specific_observation_timestamp'
    }
  };
}

function normalizeManifestObserverContext(data) {
  const hasRawSide = data.mySide !== null && data.mySide !== undefined;
  const hasRawKey = data.myKey !== null && data.myKey !== undefined;
  const side = data.mySide === 'ally' || data.mySide === 'enemy' ? data.mySide : null;
  const key = typeof data.myKey === 'string' && data.myKey.trim()
    ? data.myKey : null;
  const separator = key == null ? -1 : key.indexOf(':');
  const keyPrefix = separator > 0 ? key.slice(0, separator) : null;
  const keySuffix = separator > 0 ? key.slice(separator + 1) : '';
  const coherent = side !== null && key !== null
    && keyPrefix === side && keySuffix.trim() !== '';

  let perspectiveStatus;
  if (coherent) perspectiveStatus = 'manifest_observer_mapping_present';
  else if (!hasRawSide && !hasRawKey) perspectiveStatus = 'manifest_observer_mapping_unresolved';
  else if (!hasRawSide || !hasRawKey) perspectiveStatus = 'manifest_observer_mapping_incomplete';
  else perspectiveStatus = 'manifest_observer_mapping_invalid';

  let sideLabelsSemantics = 'ally_enemy_labels_are_capture_labels_not_proven_observer_relative';
  if (coherent) {
    sideLabelsSemantics = 'manifest_mySide_identifies_observer_side_for_this_capture_context';
  } else if (side !== null && key !== null && keyPrefix !== side) {
    sideLabelsSemantics = 'observer_side_key_prefix_mismatch';
  } else if (perspectiveStatus !== 'manifest_observer_mapping_unresolved') {
    sideLabelsSemantics = 'observer_mapping_not_established';
  }

  return { mySide: side, myKey: key, perspectiveStatus, sideLabelsSemantics };
}

function normalizeCaptureMatchResearch247(envelope, { archiveMember = null } = {}) {
  const data = envelopeParts(envelope, 'matches');
  const matchId = requireId(data.matchId, 'matches.d.matchId');
  const observerContext = normalizeManifestObserverContext(data);
  const roster = requireRecord(data.roster, 'matches.d.roster');
  const rosterEntries = Object.entries(roster);
  const members = [];
  for (let index = 0; index < rosterEntries.length; index += 1) {
    const entry = rosterEntries[index];
    members.push(normalizeManifestMember(entry[0], entry[1]));
  }
  const sides = {
    ally: members.filter(member => member.side === 'ally'),
    enemy: members.filter(member => member.side === 'enemy')
  };
  return {
    matchId,
    sessionId: data.sessionId == null ? null : String(data.sessionId),
    mode: data.mode == null ? null : String(data.mode),
    matchFirstSeenAtMs: optionalNumber(data.firstSeen),
    mySide: observerContext.mySide,
    myKey: observerContext.myKey,
    roster: members,
    sides,
    skillManifest: Array.isArray(data.skills) ? data.skills : null,
    collectorSummary: present(data, [
      'turns', 'lastTurnNo', 'turnSeenTs', 'ended', 'result', 'logsSeen',
      'attackLogs', 'logsComplete', 'endedAt', 'winner', 'reward', 'watchEnd'
    ]),
    provenance: sourceRef(envelope, 'matches', {
      archiveMember,
      sessionId: data.sessionId,
      observerSide: observerContext.mySide,
      observerKey: observerContext.myKey,
      observerPerspectiveStatus: observerContext.perspectiveStatus
    }),
    observerContext: {
      sessionId: data.sessionId == null ? null : String(data.sessionId),
      ...observerContext
    },
    semantics: {
      rosterBuilds: 'present_in_match_manifest_but_field_specific_capture_time_is_not_recorded',
      manifestFirstSeen: 'enclosing_match_manifest_timestamp_only_not_a_per_field_loadout_observation_time',
      livePolicyUse: 'not_available_until_the_same_information_is_observed_by_the_actor',
      currentStatePromotion: 'forbidden_without_time_ordered_lifecycle_reconstruction'
    }
  };
}

function normalizeTurnUnit(unit, index, matchId) {
  requireRecord(unit, `turns.d.units[${index}]`);
  const key = requireId(unit.key, `turns.d.units[${index}].key`);
  const tokenBalanceObservation = normalizeTokenBalanceObservation(
    unit, 'tok', `turns.d.units[${index}].tok`);
  return {
    matchId,
    unitKey: key,
    side: unit.side == null ? null : String(unit.side),
    slot: unit.slot ?? null,
    name: unit.name ?? null,
    className: unit.cls ?? null,
    level: unit.lvl ?? null,
    hp: unit.hp ?? null,
    hpMax: unit.hpMax ?? null,
    tokens: tokenBalanceObservation.rawValue,
    tokenBalanceObservation,
    alive: unit.alive ?? null,
    advancedResource: unit.res ?? null,
    advancedResourceMax: unit.resMax ?? null,
    effects: Array.isArray(unit.fx) ? unit.fx : [],
    semantics: 'time_indexed_turn_snapshot_not_base_build'
  };
}

function normalizeCaptureTurnResearch247(envelope, { archiveMember = null } = {}) {
  const data = envelopeParts(envelope, 'turns');
  const matchId = requireId(data.matchId, 'turns.d.matchId');
  if (!Array.isArray(data.units)) fail('R247_TURN_UNITS_REQUIRED', 'turns.d.units must be an array');
  const units = data.units.map((unit, index) => normalizeTurnUnit(unit, index, matchId));
  const unitKeys = units.map(unit => unit.unitKey);
  const distinctUnitKeys = new Set();
  for (let index = 0; index < unitKeys.length; index += 1) {
    distinctUnitKeys.add(unitKeys[index]);
  }
  if (distinctUnitKeys.size !== unitKeys.length) {
    fail('R247_TURN_DUPLICATE_UNIT', 'a turn snapshot contains duplicate unit keys', { matchId, turnNo: data.turnNo });
  }
  return {
    matchId,
    observationId: data.id == null ? null : String(data.id),
    turnNo: optionalNumber(data.turnNo),
    capturedAtMs: optionalNumber(data.t),
    activeTurn: isRecord(data.turn) ? {
      unitKey: data.turn.key == null ? null : String(data.turn.key),
      side: data.turn.side ?? null,
      userId: data.turn.userId ?? null,
      slot: data.turn.slot ?? null,
      name: data.turn.name ?? null,
      secondsLeft: data.turn.secondsLeft ?? null
    } : null,
    myTurn: data.myTurn ?? null,
    units,
    me: isRecord(data.me) ? { ...data.me } : null,
    provenance: sourceRef(envelope, 'turns', { archiveMember }),
    completeness: {
      unitCount: units.length,
      allyCount: units.filter(unit => unit.side === 'ally').length,
      enemyCount: units.filter(unit => unit.side === 'enemy').length,
      combatBuildIncluded: false,
      effectsPreservedRaw: true
    }
  };
}

function normalizeRawSnapshotResearch247(envelope, { archiveMember = null } = {}) {
  const data = envelopeParts(envelope, 'raw');
  const state = requireRecord(data.state, 'raw.d.state');
  const matchId = requireId(data.matchId, 'raw.d.matchId');
  const match = isRecord(state.match) ? state.match : {};
  const viewer = isRecord(state.viewer) ? state.viewer : {};
  const me = isRecord(state.me) ? state.me : {};
  const teams = isRecord(state.teams) ? state.teams : {};
  const observedFields = (record, fieldNames) => {
    const fields = {};
    for (let index = 0; index < fieldNames.length; index += 1) {
      const fieldName = fieldNames[index];
      const isPresent = Object.prototype.hasOwnProperty.call(record, fieldName);
      fields[fieldName] = {
        present: isPresent,
        value: isPresent ? record[fieldName] : null
      };
    }
    return fields;
  };
  const spectatorView = viewer.is_spectator === true || viewer.side === 'spectator';
  const controlContextObservation = {
    match: observedFields(match, [
      'auto_play', 'party_auto_play', 'solo_control_mode', 'fast_enemy_turns', 'fully_player_controlled'
    ]),
    viewer: observedFields(viewer, [
      'side', 'is_spectator', 'can_act', 'can_toggle_auto', 'is_party_leader'
    ]),
    me: observedFields(me, ['in_match', 'caravan_auto_play']),
    spectatorView,
    autoplayInterpretation: spectatorView
      ? 'observer_context_only; a reported_false_auto_play_or_party_auto_play_is_not_proof_that_client_side_autoplay_is_disabled'
      : 'captured_client_context_only; not_server_authenticated',
    canToggleAutoInterpretation: 'permission_flag_only; does_not_report_whether_autoplay_is_currently_active',
    authority: 'preserved_raw_client_or_spectator_observation_not_server_authority'
  };
  const units = [];
  const sides = ['ally', 'enemy'];
  for (let sideIndex = 0; sideIndex < sides.length; sideIndex += 1) {
    const side = sides[sideIndex];
    const sideData = isRecord(teams[side]) ? teams[side] : {};
    const players = isRecord(sideData.players_by_num) ? sideData.players_by_num : {};
    const playerEntries = Object.entries(players);
    for (let playerIndex = 0; playerIndex < playerEntries.length; playerIndex += 1) {
      const playerEntry = playerEntries[playerIndex];
      const slot = playerEntry[0];
      const unitValue = playerEntry[1];
      const unit = requireRecord(unitValue, `raw.d.state.teams.${side}.players_by_num.${slot}`);
      const tokenBalanceObservation = normalizeTokenBalanceObservation(
        unit, 'tokens', `raw.d.state.teams.${side}.players_by_num.${slot}.tokens`);
      units.push({
        unitKey: unit.key == null ? null : String(unit.key),
        side,
        sourcePlayerMapKey: String(slot),
        slot: unit.slot ?? Number(slot),
        name: unit.username ?? null,
        role: unit.role ?? null,
        hp: unit.hp ?? null,
        hpMax: unit.hp_max ?? null,
        tokens: tokenBalanceObservation.rawValue,
        tokenBalanceObservation,
        alive: unit.alive ?? null,
        shield: unit.shield ?? null,
        advancedClassName: unit.advanced_class_name ?? null,
        advancedClassSlug: unit.advanced_class_slug ?? null,
        advancedResourceName: unit.advanced_resource_name ?? null,
        advancedResource: unit.advanced_resource ?? null,
        advancedResourceMax: unit.advanced_resource_max ?? null,
        effects: Array.isArray(unit.effects) ? unit.effects : [],
        effectBadge: unit.effect_badge ?? null
      });
    }
  }
  return {
    matchId,
    kind: String(data.kind ?? 'unknown'),
    capturedAtMs: optionalNumber(data.t),
    turnNo: optionalNumber(match.turn_no),
    lastLogId: optionalNumber(state.last_log_id),
    ended: match.ended ?? null,
    controlContextObservation,
    units,
    embeddedLogCount: Array.isArray(state.new_logs) ? state.new_logs.length : 0,
    embeddedLogs: Array.isArray(state.new_logs) ? state.new_logs : [],
    provenance: sourceRef(envelope, 'raw', { archiveMember }),
    semantics: 'captured_display_state_anchor_not_complete_native_combat_state'
  };
}

function normalizeLogCandidate(matchId, row, provenance) {
  requireRecord(row, 'capture log row');
  const rawId = row.logId ?? row.id;
  const logId = Number(rawId);
  if (!Number.isSafeInteger(logId) || logId <= 0) {
    fail('R247_LOG_ID_INVALID', 'capture log row must have a positive numeric logId/id', {
      matchId, rawId, source: provenance
    });
  }
  const details = isRecord(row.details) ? row.details : null;
  const contentValue = row.text ?? row.content;
  return {
    matchId: String(matchId),
    logId,
    projectionRow: {
      id: logId,
      datetime: row.dt ?? row.datetime ?? null,
      content: contentValue == null ? '' : String(contentValue),
      details
    },
    kind: row.kind ?? (details && details.kind) ?? null,
    turnNo: optionalNumber(row.turnNo),
    capturedAtMs: optionalNumber(row.t),
    collectorSource: row.src == null ? null : String(row.src),
    provenance: [provenance]
  };
}

function candidateSemantic(candidate) {
  return {
    content: candidate.projectionRow.content,
    details: candidate.projectionRow.details,
    kind: candidate.kind
  };
}

function candidateScore(candidate) {
  const details = candidate.projectionRow.details;
  const detailWeight = details ? 10000 : 0;
  const streamWeight = candidate.provenance.some(ref => ref.stream === 'logs') ? 1000 : 0;
  const turnWeight = candidate.turnNo == null ? 0 : 100;
  return detailWeight + streamWeight + turnWeight + candidate.projectionRow.content.length;
}

function sidePerspectiveOnlyConflict(left, right) {
  const a = left?.projectionRow?.details;
  const b = right?.projectionRow?.details;
  if (!isRecord(a) || !isRecord(b)) return false;
  if (!isRecord(a.actor) || !isRecord(a.target) || !isRecord(b.actor) || !isRecord(b.target)) return false;
  const sides = [a.actor.side, a.target.side, b.actor.side, b.target.side];
  if (sides.some(value => value == null)) return false;
  const swapped = a.actor.side === b.target.side
    && a.target.side === b.actor.side
    && a.actor.side !== a.target.side;
  if (!swapped) return false;
  const stripParticipantSides = value => {
    if (Array.isArray(value)) return value.map(stripParticipantSides);
    if (!isRecord(value)) return value;
    const out = {};
    const entries = Object.entries(value);
    for (let index = 0; index < entries.length; index += 1) {
      const key = entries[index][0];
      const child = entries[index][1];
      if ((value === a.actor || value === a.target || value === b.actor || value === b.target) && key === 'side') continue;
      out[key] = stripParticipantSides(child);
    }
    return out;
  };
  return stableStringify(stripParticipantSides(a)) === stableStringify(stripParticipantSides(b));
}

function resolveLogCandidates(candidates) {
  const byLogId = new Map();
  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
    const candidate = candidates[candidateIndex];
    const list = byLogId.get(candidate.logId) || [];
    list.push(candidate);
    byLogId.set(candidate.logId, list);
  }
  const resolved = [];
  const conflicts = [];
  let duplicateSourceRowsCollapsed = 0;
  const groupedEntries = [];
  byLogId.forEach((list, logId) => { groupedEntries.push([logId, list]); });
  groupedEntries.sort((left, right) => left[0] - right[0]);
  for (let groupIndex = 0; groupIndex < groupedEntries.length; groupIndex += 1) {
    const logId = groupedEntries[groupIndex][0];
    const list = groupedEntries[groupIndex][1];
    const sorted = list.slice().sort((a, b) => candidateScore(b) - candidateScore(a));
    const selected = { ...sorted[0], provenance: sorted[0].provenance.slice() };
    let conflict = false;
    for (let otherIndex = 1; otherIndex < sorted.length; otherIndex += 1) {
      const other = sorted[otherIndex];
      const left = candidateSemantic(selected);
      const right = candidateSemantic(other);
      const contentConflict = left.content && right.content && left.content !== right.content;
      const detailsConflict = left.details && right.details
        && stableStringify(left.details) !== stableStringify(right.details);
      const kindConflict = left.kind && right.kind && left.kind !== right.kind;
      if (contentConflict || detailsConflict || kindConflict) {
        conflict = true;
        conflicts.push({
          matchId: selected.matchId,
          logId,
          conflictType: detailsConflict
            ? (sidePerspectiveOnlyConflict(selected, other) ? 'side_perspective' : 'details')
            : contentConflict ? 'content' : 'kind',
          sources: selected.provenance.concat(other.provenance)
        });
        continue;
      }
      // One source may carry detail while another only has a text shell. The
      // detailed record enriches the shell; it does not create a second event.
      if (!selected.projectionRow.details && other.projectionRow.details) {
        selected.projectionRow.details = other.projectionRow.details;
      }
      if (!selected.projectionRow.content && other.projectionRow.content) {
        selected.projectionRow.content = other.projectionRow.content;
      }
      if (!selected.kind && other.kind) selected.kind = other.kind;
      if (selected.turnNo == null && other.turnNo != null) selected.turnNo = other.turnNo;
      if (selected.capturedAtMs == null && other.capturedAtMs != null) selected.capturedAtMs = other.capturedAtMs;
      for (let provenanceIndex = 0; provenanceIndex < other.provenance.length; provenanceIndex += 1) {
        selected.provenance.push(other.provenance[provenanceIndex]);
      }
      duplicateSourceRowsCollapsed += 1;
    }
    if (!conflict) resolved.push(selected);
  }
  return { resolved, conflicts, duplicateSourceRowsCollapsed };
}

function buildCaptureObservationBundleResearch247(records, {
  matchId: requestedMatchId = null,
  archiveSha256 = null
} = {}) {
  if (!Array.isArray(records)) fail('R247_RECORDS_ARRAY_REQUIRED', 'records must be an array of capture envelopes');
  const wanted = requestedMatchId == null ? null : String(requestedMatchId);
  const selected = records.filter(envelope => {
    if (!isRecord(envelope) || !isRecord(envelope.d)) return false;
    const id = envelope.d.matchId;
    return id != null && (wanted == null || String(id) === wanted);
  });
  if (!selected.length) fail('R247_MATCH_RECORDS_NOT_FOUND', 'no capture records matched the requested match', { matchId: wanted });
  const ids = new Set();
  for (let index = 0; index < selected.length; index += 1) {
    ids.add(String(selected[index].d.matchId));
  }
  if (ids.size !== 1) {
    const matchIds = [];
    ids.forEach(id => { matchIds.push(id); });
    fail('R247_MULTIPLE_MATCHES', 'one bundle may contain records for exactly one match', { matchIds });
  }
  let matchId = null;
  ids.forEach(id => { if (matchId === null) matchId = id; });

  const manifests = selected.filter(envelope => envelope.s === 'matches');
  if (manifests.length > 1) fail('R247_MULTIPLE_MATCH_MANIFESTS', 'multiple match manifests were supplied for one bundle', { matchId, count: manifests.length });
  const manifest = manifests.length ? normalizeCaptureMatchResearch247(manifests[0]) : null;
  const observerContext = manifest?.observerContext ?? {
    sessionId: null,
    mySide: null,
    myKey: null,
    perspectiveStatus: 'manifest_missing',
    sideLabelsSemantics: 'capture_side_labels_not_proven_observer_relative'
  };
  const turnSnapshots = selected.filter(envelope => envelope.s === 'turns')
    .map(envelope => normalizeCaptureTurnResearch247(envelope))
    .sort((a, b) => (a.turnNo ?? 0) - (b.turnNo ?? 0) || (a.capturedAtMs ?? 0) - (b.capturedAtMs ?? 0));
  const rawSnapshots = selected.filter(envelope => envelope.s === 'raw')
    .map(envelope => normalizeRawSnapshotResearch247(envelope))
    .sort((a, b) => (a.capturedAtMs ?? 0) - (b.capturedAtMs ?? 0));
  const firstSnapshots = rawSnapshots.filter(snapshot => snapshot.kind === 'first');
  const finalSnapshots = rawSnapshots.filter(snapshot => snapshot.kind === 'final');
  const firstSnapshot = firstSnapshots[0] ?? null;
  const finalSnapshot = finalSnapshots[finalSnapshots.length - 1] ?? null;

  const candidates = [];
  const logEnvelopes = selected.filter(item => item.s === 'logs');
  for (let envelopeIndex = 0; envelopeIndex < logEnvelopes.length; envelopeIndex += 1) {
    const envelope = logEnvelopes[envelopeIndex];
    const data = envelope.d;
    candidates.push(normalizeLogCandidate(matchId, data, {
      stream: 'logs',
      archiveMember: envelope._source?.archiveMember ?? null,
      sourceRecordId: data.id == null ? null : String(data.id),
      recordTimestampMs: optionalNumber(data.t),
      collectorSource: data.src == null ? null : String(data.src)
    }));
  }
  const firstRawEnvelopes = selected.filter(item => item.s === 'raw' && item.d.kind === 'first');
  for (let envelopeIndex = 0; envelopeIndex < firstRawEnvelopes.length; envelopeIndex += 1) {
    const envelope = firstRawEnvelopes[envelopeIndex];
    const state = envelope.d.state || {};
    const embeddedLogs = Array.isArray(state.new_logs) ? state.new_logs : [];
    for (let embeddedIndex = 0; embeddedIndex < embeddedLogs.length; embeddedIndex += 1) {
      const embedded = embeddedLogs[embeddedIndex];
      candidates.push(normalizeLogCandidate(matchId, embedded, {
        stream: 'raw.first.new_logs',
        archiveMember: envelope._source?.archiveMember ?? null,
        sourceRecordId: `raw:first:${embedded.id ?? 'unknown'}`,
        sourceRecordTimestampMs: optionalNumber(envelope.d.t),
        collectorSource: envelope.d.src == null ? null : String(envelope.d.src)
      }));
    }
  }
  const resolution = resolveLogCandidates(candidates);
  const observedLogIds = resolution.resolved.map(row => row.logId);
  let maximumObservedLogId = 0;
  for (let index = 0; index < observedLogIds.length; index += 1) {
    if (observedLogIds[index] > maximumObservedLogId) maximumObservedLogId = observedLogIds[index];
  }
  const terminalCursor = finalSnapshot && finalSnapshot.lastLogId != null
    ? finalSnapshot.lastLogId
    : maximumObservedLogId;
  const cursorSource = finalSnapshot && finalSnapshot.lastLogId != null
    ? 'raw_final_state.last_log_id' : 'maximum_observed_log_id_fallback';

  let logProjection = null;
  if (resolution.conflicts.length === 0) {
    logProjection = extractGameClientLogObservationsResearch246({
      ok: true,
      match: {
        turn_no: finalSnapshot?.turnNo ?? firstSnapshot?.turnNo ?? 0,
        ended: finalSnapshot?.ended ?? manifest?.collectorSummary?.ended ?? false
      },
      season_match: { id: Number(matchId) },
      last_log_id: terminalCursor,
      new_logs: resolution.resolved.map(row => row.projectionRow)
    }, { expectedMatchId: matchId, afterLogId: 0 });
  }

  const firstCursor = firstSnapshot?.lastLogId ?? null;
  const finalCursor = finalSnapshot?.lastLogId ?? null;
  // Snapshot cursors normally advance during a match. Equality is not a
  // completeness condition; the evidence must instead be monotonic and the
  // normalized event rows must cover exactly log IDs 1..finalCursor.
  const snapshotCursorsMonotonic = Boolean(
    firstSnapshot && finalSnapshot
    && Number.isSafeInteger(firstCursor) && firstCursor >= 0
    && Number.isSafeInteger(finalCursor) && finalCursor >= firstCursor
  );
  const exactTerminalLogRange = Boolean(
    Number.isSafeInteger(finalCursor) && finalCursor > 0
    && observedLogIds.length === finalCursor
    && observedLogIds[0] === 1
    && observedLogIds[observedLogIds.length - 1] === finalCursor
    && observedLogIds.every((logId, index) => logId === index + 1)
  );
  const contiguousFromStart = Boolean(
    logProjection && logProjection.gapRanges.length === 0 && exactTerminalLogRange
  );
  const strictEventHistoryCertified = Boolean(
    manifest?.collectorSummary?.logsComplete === true
    && firstSnapshot
    && finalSnapshot
    && snapshotCursorsMonotonic
    && contiguousFromStart
    && resolution.conflicts.length === 0
  );
  // A complete event ledger does not imply an opening state. The first raw
  // snapshot must itself be at the initial cursor/turn boundary before this
  // bundle can be called a complete match-start replay input.
  const openingStateObserved = Boolean(
    firstSnapshot
    && firstSnapshot.turnNo != null
    && firstSnapshot.turnNo <= 1
    && contiguousFromStart
  );
  const fullMatchReplayCertified = strictEventHistoryCertified && openingStateObserved;
  return {
    schemaVersion: SCHEMA_VERSION,
    matchId,
    archiveSha256,
    manifest,
    observerContext,
    turnSnapshots,
    rawSnapshots: rawSnapshots.map(snapshot => ({ ...snapshot, embeddedLogs: undefined })),
    logRows: resolution.resolved.map(row => ({
      matchId: row.matchId,
      logId: row.logId,
      ...row.projectionRow,
      kind: row.kind,
      turnNo: row.turnNo,
      capturedAtMs: row.capturedAtMs,
      collectorSource: row.collectorSource,
      provenance: row.provenance
    })),
    duplicateSourceRowsCollapsed: resolution.duplicateSourceRowsCollapsed,
    conflicts: resolution.conflicts,
    logProjection,
    cursorAudit: {
      firstSnapshotCursor: firstCursor,
      finalSnapshotCursor: finalCursor,
      snapshotCursorsMonotonic,
      exactTerminalLogRange,
      terminalCursor,
      terminalCursorSource: cursorSource,
      firstSnapshotTurnNo: firstSnapshot?.turnNo ?? null,
      finalSnapshotTurnNo: finalSnapshot?.turnNo ?? null,
      contiguousLogRangeFromOne: contiguousFromStart,
      gapRanges: logProjection?.gapRanges ?? null,
      strictEventHistoryCertified,
      openingStateObserved,
      fullMatchReplayCertified,
      certificationRule: 'event_history_requires_logsComplete_true_and_monotonic_first_final_cursors_exact_contiguous_log_ids_1_through_final_cursor_and_no_conflicting_duplicate_rows; full_match_replay_also_requires_first_snapshot_at_turn_0_or_1',
      reason: fullMatchReplayCertified ? 'complete_event_history_and_opening_state' : strictEventHistoryCertified ? 'event_history_complete_but_opening_state_not_observed' : 'one_or_more_strict_event_history_conditions_not_met'
    },
    semantics: {
      manifestLoadouts: 'historical_capture_record_with_no_field_specific_timestamp_or_proven_live_visibility',
      turnSnapshots: 'time_indexed_hp_resource_effect_display_state',
      formulaObservations: 'historical_exchange_snapshots_only',
      conflictingDuplicateLogIds: 'fail_closed_no_log_projection',
      perspectiveSpecificSideConflicts: 'classified_and_preserved_as_conflicts_not_collapsed',
      observerContext: 'manifest_level_context_only_untagged_turn_log_raw_rows_are_not_individually_attributed_to_another_session',
      sourceFamiliesRemainSeparate: true
    }
  };
}

module.exports = {
  buildCaptureObservationBundleResearch247,
  normalizeCaptureMatchResearch247,
  normalizeCaptureTurnResearch247,
  normalizeRawSnapshotResearch247,
  resolveLogCandidatesResearch247: resolveLogCandidates,
  sidePerspectiveOnlyConflictResearch247: sidePerspectiveOnlyConflict
};

