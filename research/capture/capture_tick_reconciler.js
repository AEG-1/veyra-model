
'use strict';

/**
 * R430: event-tick reconstruction for imperfect spectator captures.
 *
 * R247 remains the source-family normalizer and duplicate/cursor authority.
 * This module layers a chronological, observation-only tick ledger over its
 * resolved log rows. Repeated same-match formula observations can confirm a
 * base-stat regime; a single anomalous value cannot silently replace a
 * confirmed value. Snapshot families remain separate checkpoints and no
 * historical value is promoted into a current live combatant/root.
 */

const CaptureObservationAdapter = __require('research/capture/capture_observation_adapter.js');
const CAPTURE_ARRAY_IS_ARRAY = Array.isArray;
const CAPTURE_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const CAPTURE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const CAPTURE_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const CAPTURE_REFLECT_APPLY = Reflect.apply;
const CAPTURE_NUMBER_CONSTRUCTOR = Number;
const CAPTURE_NUMBER_IS_FINITE = Number.isFinite;
const CAPTURE_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const CAPTURE_STRUCTURED_CLONE = typeof globalThis.structuredClone === 'function' ? globalThis.structuredClone : null;
const CAPTURE_STRING = String;

function appendCaptureArrayValue(array, value) {
  const index = array.length;
  CAPTURE_OBJECT_DEFINE_PROPERTY(array, index, {
    configurable: true,
    enumerable: true,
    writable: true,
    value
  });
}

const CAPTURE_TICK_SET = Set;
const CAPTURE_TICK_SET_ADD = CAPTURE_TICK_SET.prototype.add;
const CAPTURE_TICK_SET_HAS = CAPTURE_TICK_SET.prototype.has;
const CAPTURE_TICK_REFLECT_APPLY = Reflect.apply;
const CAPTURE_TICK_MAP = Map;
const CAPTURE_TICK_MAP_SET = CAPTURE_TICK_MAP.prototype.set;

function captureTickMapSet(map, key, value) {
  CAPTURE_TICK_REFLECT_APPLY(CAPTURE_TICK_MAP_SET, map, [key, value]);
}

function captureTickMapFromEntries(entries) {
  const result = new CAPTURE_TICK_MAP();
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    captureTickMapSet(result, entry[0], entry[1]);
  }
  return result;
}

function captureTickSetAdd(set, value) {
  CAPTURE_TICK_REFLECT_APPLY(CAPTURE_TICK_SET_ADD, set, [value]);
}

function captureTickSetHas(set, value) {
  return CAPTURE_TICK_REFLECT_APPLY(CAPTURE_TICK_SET_HAS, set, [value]);
}

function captureTickSetFromArray(values) {
  const result = new CAPTURE_TICK_SET();
  for (let index = 0; index < values.length; index += 1) captureTickSetAdd(result, values[index]);
  return result;
}

const PROFILE_FIELDS = Object.freeze({
  attackCoreBase: Object.freeze({ role: 'actor', formulaKey: 'attack_core_base', manifestPath: ['attack', 'base'] }),
  attackEquipmentBase: Object.freeze({ role: 'actor', formulaKey: 'equipment_attack_base', manifestPath: ['attack', 'equipment'] }),
  petAttackBase: Object.freeze({ role: 'actor', formulaKey: 'pet_attack_base', manifestPath: ['attack', 'pet'] }),
  defenseCoreBase: Object.freeze({ role: 'target', formulaKey: 'defense_core_base', manifestPath: ['defense', 'base'] }),
  defenseEquipmentBase: Object.freeze({ role: 'target', formulaKey: 'equipment_defense_base', manifestPath: ['defense', 'equipment'] }),
  petDefenseBase: Object.freeze({ role: 'target', formulaKey: 'pet_defense_base', manifestPath: ['defense', 'pet'] })
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !CAPTURE_ARRAY_IS_ARRAY(value);
}

function clone(value) {
  if (value == null) return value;
  if (typeof CAPTURE_STRUCTURED_CLONE !== 'function') {
    throw new TypeError('R430 capture cloning requires the module-captured structuredClone intrinsic');
  }
  return CAPTURE_STRUCTURED_CLONE(value);
}

function own(value, key) {
  return CAPTURE_REFLECT_APPLY(CAPTURE_OBJECT_HAS_OWN_PROPERTY, value, [key]);
}

function manifestValue(member, path) {
  let cursor = member?.loadout;
  for (let index = 0; index < path.length; index += 1) {
    const key = path[index];
    if (!isRecord(cursor) || !own(cursor, key)) return { present: false, value: undefined };
    cursor = cursor[key];
  }
  return { present: true, value: cursor };
}

function normalizedNonnegativeNumber(value) {
  if (typeof value === 'number' && CAPTURE_NUMBER_IS_FINITE(value) && value >= 0) return value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
      const parsed = CAPTURE_NUMBER_CONSTRUCTOR(text);
      if (CAPTURE_NUMBER_IS_FINITE(parsed) && parsed >= 0) return parsed;
    }
  }
  return null;
}

function classifyObservation(value) {
  if (value === null) return 'explicit_null';
  if (typeof value === 'number') return normalizedNonnegativeNumber(value) === null ? 'malformed' : 'valid_number';
  if (typeof value === 'string') return normalizedNonnegativeNumber(value) === null ? 'malformed' : 'valid_numeric_string';
  return 'malformed';
}

function valuesEqual(a, b) {
  return Object.is(a, b);
}

function createFieldState() {
  return {
    observationCount: 0,
    confirmedRegimes: [],
    confirmedValue: null,
    confirmedSourceLogId: null,
    pending: null,
    invalidObservationCount: 0,
    explicitNullCount: 0,
    validObservationCount: 0,
    latestObservation: null
  };
}

function applyFieldObservation(state, rawValue, logId) {
  const classification = classifyObservation(rawValue);
  const observation = {
    logId,
    status: classification,
    rawValue: clone(rawValue),
    normalizedValue: classification.startsWith('valid_') ? normalizedNonnegativeNumber(rawValue) : null
  };
  state.latestObservation = observation;
  state.observationCount += 1;

  if (classification === 'explicit_null') {
    state.explicitNullCount += 1;
    state.pending = null;
    return { status: 'explicit_null', rawValue: null };
  }
  if (classification === 'malformed') {
    state.invalidObservationCount += 1;
    state.pending = null;
    return { status: 'malformed_preserved', rawValue: clone(rawValue) };
  }

  state.validObservationCount += 1;
  const normalizedValue = normalizedNonnegativeNumber(rawValue);
  if (state.confirmedValue !== null && valuesEqual(normalizedValue, state.confirmedValue)) {
    const regime = state.confirmedRegimes[state.confirmedRegimes.length - 1];
    regime.lastLogId = logId;
    regime.observationCount += 1;
    state.confirmedSourceLogId = logId;
    state.pending = null;
    return { status: 'confirmed_repeat', rawValue, confirmedValue: state.confirmedValue };
  }

  if (state.pending && valuesEqual(normalizedValue, state.pending.value)) {
    state.pending.observationCount += 1;
    state.pending.lastLogId = logId;
  } else {
    state.pending = {
      value: normalizedValue,
      firstLogId: logId,
      lastLogId: logId,
      observationCount: 1
    };
  }

  if (state.pending.observationCount >= 2) {
    const regime = {
      value: state.pending.value,
      firstLogId: state.pending.firstLogId,
      lastLogId: state.pending.lastLogId,
      observationCount: state.pending.observationCount
    };
    appendCaptureArrayValue(state.confirmedRegimes, regime);
    state.confirmedValue = regime.value;
    state.confirmedSourceLogId = logId;
    state.pending = null;
    return {
      status: state.confirmedRegimes.length > 1 ? 'new_regime_confirmed' : 'initial_regime_confirmed',
      rawValue,
      normalizedValue,
      confirmedValue: state.confirmedValue
    };
  }

  return {
    status: 'candidate_pending_repeat',
    rawValue,
    normalizedValue,
    candidateValue: state.pending.value,
    confirmedValue: state.confirmedValue
  };
}

function snapshotFieldState(state, tickStatus) {
  if (tickStatus) {
    return {
      status: tickStatus.status,
      rawValue: clone(tickStatus.rawValue),
      candidateValue: own(tickStatus, 'candidateValue') ? tickStatus.candidateValue : null,
      confirmedValue: state.confirmedValue,
      confirmedSourceLogId: state.confirmedSourceLogId,
      pendingObservationCount: state.pending?.observationCount ?? 0
    };
  }
  if (state.confirmedValue !== null) {
    return {
      status: state.pending ? 'carried_confirmed_with_pending_candidate' : 'carried_confirmed',
      rawValue: null,
      candidateValue: state.pending?.value ?? null,
      confirmedValue: state.confirmedValue,
      confirmedSourceLogId: state.confirmedSourceLogId,
      pendingObservationCount: state.pending?.observationCount ?? 0
    };
  }
  if (state.pending) {
    return {
      status: 'carried_provisional_candidate',
      rawValue: null,
      candidateValue: state.pending.value,
      confirmedValue: null,
      confirmedSourceLogId: null,
      pendingObservationCount: state.pending.observationCount
    };
  }
  return {
    status: 'unknown', rawValue: null, candidateValue: null,
    confirmedValue: null, confirmedSourceLogId: null, pendingObservationCount: 0
  };
}

function comparisonToManifest(manifest, regimes, validCount) {
  if (!manifest.present) return 'manifest_field_absent';
  const manifestNumber = normalizedNonnegativeNumber(manifest.value);
  if (manifestNumber === null) return 'manifest_field_malformed_or_non_numeric';
  if (!validCount) return 'manifest_reference_only_no_formula_observation';
  const values = regimes.map(regime => regime.value);
  if (!values.length) return 'formula_observations_not_yet_repeated';
  const matches = values.some(value => valuesEqual(value, manifestNumber));
  const differs = values.some(value => !valuesEqual(value, manifestNumber));
  if (matches && differs) return 'formula_regimes_include_and_contradict_manifest';
  if (matches) return 'formula_confirms_manifest';
  return 'formula_observations_contradict_manifest';
}

function summarizeField(state, manifest) {
  const regimes = clone(state.confirmedRegimes);
  const manifestComparison = comparisonToManifest(manifest, regimes, state.validObservationCount);
  let status = 'unobserved';
  if (!state.validObservationCount) {
    status = manifest.present ? 'manifest_reference_only' : 'unobserved';
  } else if (regimes.length > 1) {
    status = 'multiple_confirmed_regimes';
  } else if (regimes.length === 1) {
    status = 'formula_regime_repeated_and_confirmed';
  } else {
    status = 'formula_observed_but_not_repeated';
  }
  return {
    status,
    confirmedValue: state.confirmedValue,
    confirmedSourceLogId: state.confirmedSourceLogId,
    pendingCandidate: clone(state.pending),
    latestObservation: clone(state.latestObservation),
    observationCount: state.observationCount,
    validObservationCount: state.validObservationCount,
    explicitNullCount: state.explicitNullCount,
    invalidObservationCount: state.invalidObservationCount,
    confirmedRegimes: regimes,
    manifestReference: manifest.present ? clone(manifest.value) : null,
    manifestComparison,
    currentRootPromotion: 'forbidden_historical_match_tick_evidence_only'
  };
}

function getParticipant(details, role) {
  const participant = details?.[role];
  if (!isRecord(participant) || participant.key == null || CAPTURE_STRING(participant.key).trim() === '') return null;
  const side = participant.side == null ? null : CAPTURE_STRING(participant.side);
  if (side !== 'ally' && side !== 'enemy') return null;
  return {
    unitKey: CAPTURE_STRING(participant.key), side,
    name: participant.name == null ? null : CAPTURE_STRING(participant.name)
  };
}

function getOrCreateProfile(profiles, manifestMembers, unitKey, side) {
  if (!profiles.has(unitKey)) {
    const manifestMember = manifestMembers.get(unitKey) ?? null;
    const fieldStates = {};
    const fieldNames = Object.keys(PROFILE_FIELDS);
    for (let index = 0; index < fieldNames.length; index += 1) {
      fieldStates[fieldNames[index]] = createFieldState();
    }
    profiles.set(unitKey, {
      unitKey,
      side: side ?? manifestMember?.side ?? null,
      manifestMember: manifestMember ? clone(manifestMember) : null,
      fieldStates,
      baseFieldObservationCount: 0
    });
  }
  return profiles.get(unitKey);
}

const TOKEN_ACTION_KINDS = captureTickSetFromArray([
  'attack', 'support', 'heal', 'revive', 'npc_support', 'npc_skill_damage'
]);
const TOKEN_DESCRIPTOR_OBSERVATION_SCHEMA =
  'veyra.capture_token_descriptor_observations.r430.v1';
const TOKEN_DESCRIPTOR_OBSERVATION_SOURCE_FIELDS = Object.freeze([
  'cost',
  'cost_base',
  'cost_scaled',
  'cost_multiplier',
  'free_token_chance',
  'free_token_chance_mode'
]);
const TOKEN_VALID_OBSERVATION_STATUSES = captureTickSetFromArray([
  'numeric_zero', 'numeric_positive', 'numeric_string_zero', 'numeric_string_positive'
]);
const TOKEN_NONVALUE_OBSERVATION_STATUSES = captureTickSetFromArray([
  'absent', 'accessor', 'reflection_failure', 'explicit_null', 'malformed'
]);
const TOKEN_NONVALUE_RAW_TYPES = Object.freeze({
  absent: 'absent',
  accessor: 'accessor',
  reflection_failure: 'unreadable',
  explicit_null: 'null'
});
const TOKEN_MALFORMED_RAW_TYPES = captureTickSetFromArray([
  'number', 'string', 'boolean', 'array', 'object', 'function', 'symbol', 'bigint', 'undefined'
]);

function ownDataValue(record, key) {
  if (!isRecord(record)) return { status: 'missing_container', value: undefined };
  let descriptor;
  try {
    descriptor = CAPTURE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
  } catch (_reflectionError) {
    return { status: 'reflection_failure', value: undefined };
  }
  if (!descriptor) return { status: 'absent', value: undefined };
  if (!own(descriptor, 'value')) return { status: 'accessor', value: undefined };
  return { status: 'present', value: descriptor.value };
}

function normalizeObservedNonnegativeInteger(read) {
  if (read.status !== 'present') {
    return { status: read.status, rawValue: null, normalizedValue: null };
  }
  const value = read.value;
  if (value === null) {
    return { status: 'explicit_null', rawValue: null, normalizedValue: null };
  }
  if (typeof value === 'number') {
    if (!CAPTURE_NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
      return { status: 'malformed', rawValue: CAPTURE_NUMBER_IS_FINITE(value) ? value : null, normalizedValue: null };
    }
    return {
      status: value === 0 ? 'numeric_zero' : 'numeric_positive',
      rawValue: value,
      normalizedValue: value
    };
  }
  if (typeof value === 'string') {
    if (/^\d+$/.test(value.trim())) {
      const normalizedValue = CAPTURE_NUMBER_CONSTRUCTOR(value.trim());
      if (CAPTURE_NUMBER_IS_SAFE_INTEGER(normalizedValue) && normalizedValue >= 0) {
        return {
          status: normalizedValue === 0 ? 'numeric_string_zero' : 'numeric_string_positive',
          rawValue: value,
          normalizedValue
        };
      }
    }
    return { status: 'malformed', rawValue: value, normalizedValue: null };
  }
  return {
    status: 'malformed',
    rawValue: typeof value === 'boolean' ? value : null,
    normalizedValue: null
  };
}

function observeTokenDescriptorField(skill, field) {
  const read = ownDataValue(skill, field);
  const propertyPresent = read.status === 'present' || read.status === 'accessor'
    ? true : read.status === 'absent' ? false : null;
  const dataPresent = read.status === 'present';
  let valueType = read.status;
  let value = null;

  if (read.status === 'present') {
    const rawValue = read.value;
    if (rawValue === null) {
      valueType = 'null';
    } else if (typeof rawValue === 'number') {
      valueType = CAPTURE_NUMBER_IS_FINITE(rawValue) ? 'number' : 'non_finite_number';
      if (valueType === 'number') value = rawValue;
    } else if (typeof rawValue === 'string') {
      valueType = rawValue.length <= 128 ? 'string' : 'string_too_long';
      if (valueType === 'string') value = rawValue;
    } else if (typeof rawValue === 'boolean') {
      valueType = 'boolean';
      value = rawValue;
    } else if (typeof rawValue === 'undefined') {
      valueType = 'undefined';
    } else if (typeof rawValue === 'object') {
      try {
        valueType = CAPTURE_ARRAY_IS_ARRAY(rawValue) ? 'array' : 'object';
      } catch (_reflectionError) {
        valueType = 'reflection_failure';
      }
    } else if (typeof rawValue === 'function') {
      valueType = 'function';
    } else if (typeof rawValue === 'symbol') {
      valueType = 'symbol';
    } else if (typeof rawValue === 'bigint') {
      valueType = 'bigint';
    } else {
      valueType = 'unsupported';
    }
  }

  return {
    field,
    readStatus: read.status,
    propertyPresent,
    dataPresent,
    valueType,
    value
  };
}

function inspectTokenDescriptorSkillContainer(skillRead) {
  const readStatus = skillRead?.status || 'missing_container';
  let valueType = readStatus;
  let skill = null;

  if (readStatus === 'present') {
    const rawValue = skillRead.value;
    if (rawValue === null) {
      valueType = 'null';
    } else if (typeof rawValue === 'undefined') {
      valueType = 'undefined';
    } else if (typeof rawValue === 'object') {
      try {
        if (CAPTURE_ARRAY_IS_ARRAY(rawValue)) {
          valueType = 'array';
        } else {
          valueType = 'object';
          skill = rawValue;
        }
      } catch (_reflectionError) {
        valueType = 'reflection_failure';
      }
    } else {
      valueType = typeof rawValue;
    }
  }

  return {
    skill,
    observation: {
      readStatus,
      propertyPresent: readStatus === 'present' || readStatus === 'accessor'
        ? true : readStatus === 'absent' ? false : null,
      dataPresent: readStatus === 'present',
      valueType
    }
  };
}

function observeTokenDescriptorFields(skill, skillContainer) {
  const fields = [];
  for (let index = 0; index < TOKEN_DESCRIPTOR_OBSERVATION_SOURCE_FIELDS.length; index += 1) {
    appendCaptureArrayValue(fields, observeTokenDescriptorField(
      skill, TOKEN_DESCRIPTOR_OBSERVATION_SOURCE_FIELDS[index]
    ));
  }
  return {
    schema: TOKEN_DESCRIPTOR_OBSERVATION_SCHEMA,
    source: 'capture_log.details.skill',
    scope: 'historical_event_skill_payload_only_not_live_skill_descriptor_or_debit_proof',
    skillContainer,
    fields
  };
}

// The event-tick payload keeps a bounded diagnostic skill summary. Never
// structuredClone a caller-owned skill record: it evaluates accessors and
// defeats the descriptor-only token observation contract before the sidecar
// can report those fields as accessor/reflection_failure.
const TOKEN_EVENT_SKILL_FIELDS = Object.freeze([
  'name',
  'cost',
  'cost_base',
  'cost_scaled',
  'cost_multiplier',
  'free_token_chance',
  'free_token_chance_mode'
]);

function snapshotTokenEventSkill(skill) {
  if (!isRecord(skill)) return null;
  const snapshot = {};
  for (let index = 0; index < TOKEN_EVENT_SKILL_FIELDS.length; index += 1) {
    const field = TOKEN_EVENT_SKILL_FIELDS[index];
    const read = ownDataValue(skill, field);
    if (read.status !== 'present') continue;
    const value = read.value;
    if (value === null || typeof value === 'boolean'
        || (typeof value === 'number' && CAPTURE_NUMBER_IS_FINITE(value))
        || (typeof value === 'string' && value.length <= 128)) {
      CAPTURE_OBJECT_DEFINE_PROPERTY(snapshot, field, {
        configurable: true, enumerable: true, writable: true, value
      });
    }
  }
  return snapshot;
}

function tokenObservationForUnit(unit, sourceFamily, snapshotIndex, unitIndex) {
  const rawMapKeyRead = ownDataValue(unit, 'sourcePlayerMapKey');
  const rawMapKey = rawMapKeyRead.status === 'present'
    && typeof rawMapKeyRead.value === 'string' && rawMapKeyRead.value.trim()
      ? rawMapKeyRead.value : null;
  const fallbackSourcePath = sourceFamily === 'turns'
    ? 'turns.d.units[unitIndex=' + CAPTURE_STRING(unitIndex) + '].tok'
    : rawMapKey == null
      ? 'raw.d.state.teams[side].players_by_num[unitKey=' + CAPTURE_STRING(unit?.unitKey ?? '') + '].tokens'
      : 'raw.d.state.teams.' + CAPTURE_STRING(unit?.side ?? '') + '.players_by_num.' + rawMapKey + '.tokens';
  const observationRead = ownDataValue(unit, 'tokenBalanceObservation');
  if (observationRead.status === 'present' && isRecord(observationRead.value)) {
    const source = observationRead.value;
    const statusRead = ownDataValue(source, 'status');
    const rawRead = ownDataValue(source, 'rawValue');
    const rawTypeRead = ownDataValue(source, 'rawType');
    const normalizedRead = ownDataValue(source, 'normalizedValue');
    const pathRead = ownDataValue(source, 'sourcePath');
    const tokensRead = ownDataValue(unit, 'tokens');
    const status = statusRead.status === 'present' && typeof statusRead.value === 'string'
      ? statusRead.value : 'malformed_observation_metadata';
    const rawValueIsScalar = rawRead.status === 'present'
      && (rawRead.value === null || ['string', 'number', 'boolean'].includes(typeof rawRead.value));
    const rawValue = rawValueIsScalar ? rawRead.value : null;
    const rawType = rawTypeRead.status === 'present' && typeof rawTypeRead.value === 'string'
      ? rawTypeRead.value : null;
    const candidateValue = normalizedRead.status === 'present'
      && CAPTURE_NUMBER_IS_SAFE_INTEGER(normalizedRead.value) && normalizedRead.value >= 0
      ? normalizedRead.value : null;
    const normalizedIsNull = normalizedRead.status === 'present'
      && normalizedRead.value === null;
    const validStatusConsistent = status === 'numeric_zero'
      ? rawType === 'number' && rawValue === 0 && candidateValue === 0
      : status === 'numeric_positive'
        ? rawType === 'number' && CAPTURE_NUMBER_IS_SAFE_INTEGER(rawValue)
          && rawValue > 0 && candidateValue === rawValue
        : status === 'numeric_string_zero'
          ? rawType === 'string' && typeof rawValue === 'string'
            && /^\d+$/.test(rawValue.trim()) && CAPTURE_NUMBER_CONSTRUCTOR(rawValue.trim()) === 0
            && candidateValue === 0
          : status === 'numeric_string_positive'
            ? rawType === 'string' && typeof rawValue === 'string'
              && /^\d+$/.test(rawValue.trim())
              && CAPTURE_NUMBER_IS_SAFE_INTEGER(CAPTURE_NUMBER_CONSTRUCTOR(rawValue.trim()))
              && CAPTURE_NUMBER_CONSTRUCTOR(rawValue.trim()) > 0 && candidateValue === CAPTURE_NUMBER_CONSTRUCTOR(rawValue.trim())
            : false;
    const knownNonvalueStatusConsistent = captureTickSetHas(TOKEN_NONVALUE_OBSERVATION_STATUSES, status)
      && normalizedIsNull
      && (status === 'malformed'
        ? captureTickSetHas(TOKEN_MALFORMED_RAW_TYPES, rawType)
        : rawType === TOKEN_NONVALUE_RAW_TYPES[status]
          && rawValue === null);
    const path = pathRead.status === 'present' && typeof pathRead.value === 'string'
      ? pathRead.value : '';
    const sourcePathMatches = sourceFamily === 'turns'
      ? path === 'turns.d.units[' + CAPTURE_STRING(unitIndex) + '].tok'
      : rawMapKey != null
        && path === 'raw.d.state.teams.' + CAPTURE_STRING(unit?.side ?? '')
          + '.players_by_num.' + rawMapKey + '.tokens';
    const rawFieldMatches = tokensRead.status === 'present'
      && rawValueIsScalar && Object.is(tokensRead.value, rawValue);
    const metadataConsistent = (validStatusConsistent || knownNonvalueStatusConsistent)
      && sourcePathMatches && rawFieldMatches;
    return {
      status: metadataConsistent ? status : 'malformed_observation_metadata',
      rawValue: metadataConsistent ? rawValue : null,
      rawType,
      normalizedValue: metadataConsistent && validStatusConsistent ? candidateValue : null,
      sourcePath: sourcePathMatches ? path : fallbackSourcePath,
      sourceFamily,
      snapshotIndex
    };
  }
  const raw = ownDataValue(unit, 'tokens');
  const normalized = normalizeObservedNonnegativeInteger(raw);
  const rawType = raw.status === 'present'
    ? raw.value === null ? 'null'
      : CAPTURE_ARRAY_IS_ARRAY(raw.value) ? 'array' : typeof raw.value
    : raw.status === 'reflection_failure' ? 'unreadable' : raw.status;
  return {
    ...normalized,
    rawType,
    sourcePath: fallbackSourcePath,
    sourceFamily,
    snapshotIndex,
    status: raw.status === 'present' ? normalized.status : raw.status
  };
}

function tokenSnapshotRows(bundle) {
  const turnRows = (bundle.turnSnapshots || []).map((snapshot, index) => ({
      sourceFamily: 'turns',
      snapshotIndex: index,
      observationId: snapshot.observationId ?? null,
      matchId: snapshot.matchId,
      turnNo: snapshot.turnNo ?? null,
      capturedAtMs: snapshot.capturedAtMs ?? null,
      lastLogId: null,
      units: snapshot.units || [],
      provenance: clone(snapshot.provenance || null)
  }));
  const rawRows = (bundle.rawSnapshots || []).map((snapshot, index) => ({
      sourceFamily: 'raw',
      snapshotIndex: index,
      observationId: snapshot.kind ?? null,
      matchId: snapshot.matchId,
      turnNo: snapshot.turnNo ?? null,
      capturedAtMs: snapshot.capturedAtMs ?? null,
      lastLogId: snapshot.lastLogId ?? null,
      units: snapshot.units || [],
      provenance: clone(snapshot.provenance || null)
  }));
  return turnRows.concat(rawRows);
}

function actionLikeTokenLog(row) {
  const detailsRead = ownDataValue(row, 'details');
  const details = detailsRead.status === 'present' && isRecord(detailsRead.value)
    ? detailsRead.value : null;
  const detailKindRead = ownDataValue(details, 'kind');
  const rowKindRead = ownDataValue(row, 'kind');
  const detailKind = detailKindRead.status === 'present'
    && typeof detailKindRead.value === 'string' ? detailKindRead.value : null;
  const rowKind = rowKindRead.status === 'present'
    && typeof rowKindRead.value === 'string' ? rowKindRead.value : null;
  const kind = detailKind || rowKind || '';
  const contentRead = ownDataValue(row, 'content');
  const textRead = ownDataValue(row, 'text');
  const content = contentRead.status === 'present' && typeof contentRead.value === 'string'
    ? contentRead.value
    : textRead.status === 'present' && typeof textRead.value === 'string'
      ? textRead.value : '';

  if (captureTickSetHas(TOKEN_ACTION_KINDS, kind) || /\b(?:used|cast)\b/i.test(content)) {
    return true;
  }
  const skillRead = ownDataValue(details, 'skill');
  return skillRead.status === 'present' && isRecord(skillRead.value);
}

function observedActionTokenCost(row) {
  const detailsRead = ownDataValue(row, 'details');
  const details = detailsRead.status === 'present' && isRecord(detailsRead.value)
    ? detailsRead.value : null;
  const skillRead = ownDataValue(details, 'skill');
  const skillContainer = inspectTokenDescriptorSkillContainer(skillRead);
  const skill = skillContainer.skill;
  const actorRead = ownDataValue(details, 'actor');
  const actor = actorRead.status === 'present' && isRecord(actorRead.value)
    ? actorRead.value : null;
  const actorKeyRead = ownDataValue(actor, 'key');
  const actorKey = actorKeyRead.status === 'present'
    && (typeof actorKeyRead.value === 'string' || typeof actorKeyRead.value === 'number')
    && CAPTURE_STRING(actorKeyRead.value).trim() !== ''
      ? CAPTURE_STRING(actorKeyRead.value) : null;
  const actorSideRead = ownDataValue(actor, 'side');
  const actorSide = actorSideRead.status === 'present'
    && ['ally', 'enemy'].includes(CAPTURE_STRING(actorSideRead.value))
      ? CAPTURE_STRING(actorSideRead.value) : null;
  const skillNameRead = ownDataValue(skill, 'name');
  const skillName = skillNameRead.status === 'present'
    && typeof skillNameRead.value === 'string' && skillNameRead.value.trim()
      ? skillNameRead.value : null;
  const costRead = ownDataValue(skill, 'cost');
  const cost = normalizeObservedNonnegativeInteger(costRead);
  const rowKindRead = ownDataValue(row, 'kind');
  const detailKindRead = ownDataValue(details, 'kind');
  const observedKind = rowKindRead.status === 'present' && rowKindRead.value != null
    ? rowKindRead.value
    : detailKindRead.status === 'present' ? detailKindRead.value ?? null : null;
  return {
    logId: CAPTURE_NUMBER_CONSTRUCTOR(row.logId),
    kind: observedKind,
    actorKey,
    actorSide,
    actorBinding: actorKey == null ? 'actor_unresolved' : 'structured_event_actor_key',
    skillName,
    skillIdentityStatus: skillName == null ? 'missing_or_malformed' : 'observed_structured_skill_name',
    observedTokenCost: cost.normalizedValue,
    observedTokenCostStatus: cost.status,
    rawObservedTokenCost: clone(cost.rawValue),
    costSemantics: 'observed_skill_cost_field_not_proven_token_debit',
    tokenDescriptorObservations: observeTokenDescriptorFields(skill, skillContainer.observation),
    provenance: clone(row.provenance || [])
  };
}
function resolveIntervalActionActorIdentity(row, beforeIndex, afterIndex, expectedActorSide) {
  if (row.actorKey == null) {
    return { status: 'actor_identity_key_missing', beforeSide: null, afterSide: null };
  }
  const unitKey = row.actorKey;
  if (beforeIndex.ambiguous.has(unitKey) || afterIndex.ambiguous.has(unitKey)) {
    return { status: 'actor_identity_ambiguous_in_snapshot_pair', beforeSide: null, afterSide: null };
  }
  const beforeEntry = beforeIndex.unique.get(unitKey);
  const afterEntry = afterIndex.unique.get(unitKey);
  if (!beforeEntry || !afterEntry) {
    return { status: 'actor_identity_not_unique_in_snapshot_pair', beforeSide: null, afterSide: null };
  }
  const beforeSide = beforeEntry.unit?.side == null ? null : CAPTURE_STRING(beforeEntry.unit.side);
  const afterSide = afterEntry.unit?.side == null ? null : CAPTURE_STRING(afterEntry.unit.side);
  const sideMismatch = (beforeSide != null && afterSide != null && beforeSide !== afterSide)
    || (row.actorSide != null
      && ((beforeSide != null && beforeSide !== row.actorSide)
        || (afterSide != null && afterSide !== row.actorSide)))
    || (unitKey === row.reconciliationActorKey && expectedActorSide != null
      && ((beforeSide != null && beforeSide !== expectedActorSide)
        || (afterSide != null && afterSide !== expectedActorSide)));
  return {
    status: sideMismatch ? 'actor_side_identity_mismatch' : 'resolved_unique_snapshot_actor',
    beforeSide,
    afterSide,
    beforeUnitIndex: beforeEntry.unitIndex,
    afterUnitIndex: afterEntry.unitIndex
  };
}

function actionIntervalForTokenTransition(bundle, before, after, actorKey, actorSide) {
  const allRows = CAPTURE_ARRAY_IS_ARRAY(bundle.logRows) ? bundle.logRows : [];
  const conflicts = captureTickSetFromArray((bundle.conflicts || []).map(item => CAPTURE_NUMBER_CONSTRUCTOR(item.logId))
    .filter(CAPTURE_NUMBER_IS_SAFE_INTEGER));
  const beforeCursor = before.sourceFamily === 'raw' ? before.lastLogId : null;
  const afterCursor = after.sourceFamily === 'raw' ? after.lastLogId : null;
  let intervalRows = [];
  let intervalStatus = 'timestamp_window_only_not_complete';
  let intervalReason = 'raw_snapshot_cursor_pair_unavailable';
  if (CAPTURE_NUMBER_IS_SAFE_INTEGER(beforeCursor) && beforeCursor >= 0
      && CAPTURE_NUMBER_IS_SAFE_INTEGER(afterCursor) && afterCursor >= beforeCursor) {
    const audit = bundle.cursorAudit || {};
    const rangeSize = afterCursor - beforeCursor;
    if (rangeSize > 250000) {
      intervalReason = 'cursor_interval_exceeds_reconciliation_limit';
    } else {
      intervalRows = allRows.filter(row => CAPTURE_NUMBER_IS_SAFE_INTEGER(CAPTURE_NUMBER_CONSTRUCTOR(row.logId))
        && CAPTURE_NUMBER_CONSTRUCTOR(row.logId) > beforeCursor && CAPTURE_NUMBER_CONSTRUCTOR(row.logId) <= afterCursor)
        .sort((left, right) => CAPTURE_NUMBER_CONSTRUCTOR(left.logId) - CAPTURE_NUMBER_CONSTRUCTOR(right.logId));
      const expectedIds = Array.from({ length: rangeSize }, (_, index) => beforeCursor + index + 1);
      const actualIds = intervalRows.map(row => CAPTURE_NUMBER_CONSTRUCTOR(row.logId));
      const exactIds = actualIds.length === expectedIds.length
        && actualIds.every((id, index) => id === expectedIds[index]);
      const intervalHasConflict = [...conflicts].some(id => id > beforeCursor && id <= afterCursor);
      const strictHistory = audit.strictEventHistoryCertified === true
        && audit.snapshotCursorsMonotonic === true
        && audit.exactTerminalLogRange === true
        && audit.contiguousLogRangeFromOne === true
        && conflicts.size === 0;
      if (exactIds && !intervalHasConflict && strictHistory) {
        intervalStatus = 'cursor_interval_contiguous_and_source_certified';
        intervalReason = null;
      } else {
        intervalStatus = 'cursor_interval_not_certified_complete';
        intervalReason = intervalHasConflict ? 'conflicted_log_id_in_cursor_interval'
          : !exactIds ? 'resolved_log_ids_do_not_cover_cursor_interval'
            : 'strict_event_history_certificate_unavailable';
      }
    }
  } else {
    const beforeTime = before.capturedAtMs;
    const afterTime = after.capturedAtMs;
    if (CAPTURE_NUMBER_IS_FINITE(beforeTime) && CAPTURE_NUMBER_IS_FINITE(afterTime) && afterTime > beforeTime) {
      intervalRows = allRows.filter(row => CAPTURE_NUMBER_IS_FINITE(row.capturedAtMs)
        && row.capturedAtMs > beforeTime && row.capturedAtMs <= afterTime)
        .sort((left, right) => CAPTURE_NUMBER_CONSTRUCTOR(left.logId) - CAPTURE_NUMBER_CONSTRUCTOR(right.logId));
    } else {
      intervalReason = 'strict_capture_timestamp_window_unavailable';
    }
  }
  const beforeActorIndex = indexSnapshotUnitsByKey(before.units);
  const afterActorIndex = indexSnapshotUnitsByKey(after.units);
  const actionRows = intervalRows.filter(actionLikeTokenLog).map(observedActionTokenCost)
    .map(row => {
      const resolution = resolveIntervalActionActorIdentity({
        ...row,
        reconciliationActorKey: actorKey
      }, beforeActorIndex, afterActorIndex, actorSide);
      return { ...row, actorIdentityStatus: resolution.status, actorIdentity: resolution };
    });
  const unresolvedActorRows = actionRows.filter(row =>
    row.actorIdentityStatus !== 'resolved_unique_snapshot_actor');
  const actorRows = actionRows.filter(row =>
    row.actorIdentityStatus === 'resolved_unique_snapshot_actor' && row.actorKey === actorKey);
  const actorSideMismatches = actionRows.filter(row =>
    row.actorKey === actorKey && row.actorIdentityStatus === 'actor_side_identity_mismatch');
  const actorSideIdentityMatches = actorSideMismatches.length === 0;
  const allActionActorsResolved = unresolvedActorRows.length === 0;
  const allActionCostsObserved = actionRows.every(row =>
    captureTickSetHas(TOKEN_VALID_OBSERVATION_STATUSES, row.observedTokenCostStatus));
  const actorActionCostsObserved = actorRows.every(row =>
    captureTickSetHas(TOKEN_VALID_OBSERVATION_STATUSES, row.observedTokenCostStatus));
  const intervalComplete = intervalStatus === 'cursor_interval_contiguous_and_source_certified';
  const reportedSkillCostTotal = intervalComplete && allActionActorsResolved
      && actorActionCostsObserved && actorSideIdentityMatches
    ? actorRows.reduce((sum, row) => sum + row.observedTokenCost, 0)
    : null;
  return {
    status: intervalComplete ? 'cursor_interval_observed'
      : CAPTURE_NUMBER_IS_SAFE_INTEGER(beforeCursor) && CAPTURE_NUMBER_IS_SAFE_INTEGER(afterCursor)
        && afterCursor >= beforeCursor && intervalRows.length
        ? 'cursor_interval_rows_observed_not_complete'
        : intervalRows.length ? 'timestamp_window_actions_observed_not_complete' : intervalStatus,
    coverage: {
      status: intervalStatus,
      reasonCode: intervalReason,
      beforeLogId: beforeCursor,
      afterLogId: afterCursor,
      observedRowCount: intervalRows.length,
      observedActionCount: actionRows.length,
      unresolvedActorActionCount: unresolvedActorRows.length,
      allActionActorsResolved,
      allActionCostsObserved,
      actorActionCostsObserved,
      actorSideIdentityMatches,
      actorSideMismatchCount: actorSideMismatches.length
    },
    actionRows,
    actorActionRows: actorRows,
    reportedSkillCostTotal,
    reportedSkillCostTotalStatus: reportedSkillCostTotal == null
      ? 'not_established_from_complete_actor_action_interval'
      : 'sum_of_observed_skill_cost_fields_not_proven_token_debit',
    actorActionCostsObserved,
    actorSideIdentityMatches
  };
}

function indexSnapshotUnitsByKey(units) {
  const occurrences = new Map();
  for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
    const unit = units[unitIndex];
    const key = typeof unit?.unitKey === 'string' && unit.unitKey.trim() ? unit.unitKey : null;
    if (!key) continue;
    const rows = occurrences.get(key) || [];
    appendCaptureArrayValue(rows, { unit, unitIndex });
    occurrences.set(key, rows);
  }
  const unique = new Map();
  const ambiguous = new Map();
  for (const entry of occurrences.entries()) {
    const unitKey = entry[0];
    const rows = entry[1];
    if (rows.length === 1) unique.set(unitKey, rows[0]);
    else ambiguous.set(unitKey, rows);
  }
  return { unique, ambiguous };
}

function snapshotIdentityRows(rows) {
  return rows.map(({ unit, unitIndex }) => ({
    unitIndex,
    side: unit?.side == null ? null : CAPTURE_STRING(unit.side),
    sourcePlayerMapKey: typeof unit?.sourcePlayerMapKey === 'string'
      ? unit.sourcePlayerMapKey : null
  }));
}

function buildTokenBalanceReconciliation(bundle) {
  const snapshots = tokenSnapshotRows(bundle);
  const byFamily = new Map();
  for (let snapshotIndex = 0; snapshotIndex < snapshots.length; snapshotIndex += 1) {
    const snapshot = snapshots[snapshotIndex];
    const list = byFamily.get(snapshot.sourceFamily) || [];
    appendCaptureArrayValue(list, snapshot);
    byFamily.set(snapshot.sourceFamily, list);
  }
  const transitions = [];
  const pairGaps = [];
  const actorIdentityAmbiguities = [];
  let sourceSnapshotPairCount = 0;
  let reconciledSnapshotPairCount = 0;
  for (const familyEntry of byFamily.entries()) {
    const sourceFamily = familyEntry[0];
    const rows = familyEntry[1];
    rows.sort((left, right) => {
      const leftTime = CAPTURE_NUMBER_IS_FINITE(left.capturedAtMs) ? left.capturedAtMs : Infinity;
      const rightTime = CAPTURE_NUMBER_IS_FINITE(right.capturedAtMs) ? right.capturedAtMs : Infinity;
      return leftTime - rightTime || left.snapshotIndex - right.snapshotIndex;
    });
    for (let index = 1; index < rows.length; index += 1) {
      const before = rows[index - 1];
      const after = rows[index];
      sourceSnapshotPairCount += 1;
      const pairId = CAPTURE_STRING(bundle.matchId) + ':' + sourceFamily + ':'
        + CAPTURE_STRING(before.snapshotIndex) + '->' + CAPTURE_STRING(after.snapshotIndex);
      if (!CAPTURE_NUMBER_IS_FINITE(before.capturedAtMs) || !CAPTURE_NUMBER_IS_FINITE(after.capturedAtMs)
          || after.capturedAtMs <= before.capturedAtMs) {
        appendCaptureArrayValue(pairGaps, {
          pairId, sourceFamily,
          status: 'snapshot_chronology_not_established',
          beforeCapturedAtMs: before.capturedAtMs,
          afterCapturedAtMs: after.capturedAtMs
        });
        continue;
      }
      reconciledSnapshotPairCount += 1;
      const beforeIndex = indexSnapshotUnitsByKey(before.units);
      const afterIndex = indexSnapshotUnitsByKey(after.units);
      const ambiguousKeys = captureTickSetFromArray([
        ...beforeIndex.ambiguous.keys(), ...afterIndex.ambiguous.keys()
      ]);
      const sortedAmbiguousKeys = [...ambiguousKeys].sort();
      for (let ambiguousIndex = 0; ambiguousIndex < sortedAmbiguousKeys.length; ambiguousIndex += 1) {
        const unitKey = sortedAmbiguousKeys[ambiguousIndex];
        const beforeRows = beforeIndex.ambiguous.get(unitKey) || [];
        const afterRows = afterIndex.ambiguous.get(unitKey) || [];
        appendCaptureArrayValue(actorIdentityAmbiguities, {
          pairId,
          sourceFamily,
          unitKey,
          status: 'duplicate_actor_key_within_snapshot',
          before: {
            occurrenceCount: beforeRows.length,
            sourceRows: snapshotIdentityRows(beforeRows)
          },
          after: {
            occurrenceCount: afterRows.length,
            sourceRows: snapshotIdentityRows(afterRows)
          },
          balanceDeltaReported: false,
          costAttributionReported: false
        });
      }
      // A duplicated unit key is excluded only for that actor in this pair.
      // Unique actors in the same snapshots remain independently reconcilable.
      const beforeByKey = beforeIndex.unique;
      const afterByKey = afterIndex.unique;
      for (const actorEntry of beforeByKey.entries()) {
        const unitKey = actorEntry[0];
        const beforeEntry = actorEntry[1];
        const afterEntry = afterByKey.get(unitKey);
        if (!afterEntry) continue;
        const beforeUnit = beforeEntry.unit;
        const afterUnit = afterEntry.unit;
        const beforeBalance = tokenObservationForUnit(
          beforeUnit, sourceFamily, before.snapshotIndex, beforeEntry.unitIndex);
        const afterBalance = tokenObservationForUnit(
          afterUnit, sourceFamily, after.snapshotIndex, afterEntry.unitIndex);
        const beforeValid = captureTickSetHas(TOKEN_VALID_OBSERVATION_STATUSES, beforeBalance.status)
          && CAPTURE_NUMBER_IS_SAFE_INTEGER(beforeBalance.normalizedValue) && beforeBalance.normalizedValue >= 0;
        const afterValid = captureTickSetHas(TOKEN_VALID_OBSERVATION_STATUSES, afterBalance.status)
          && CAPTURE_NUMBER_IS_SAFE_INTEGER(afterBalance.normalizedValue) && afterBalance.normalizedValue >= 0;
        const sideMatches = beforeUnit.side == null || afterUnit.side == null
          || CAPTURE_STRING(beforeUnit.side) === CAPTURE_STRING(afterUnit.side);
        const observedBalanceDelta = beforeValid && afterValid && sideMatches
          ? afterBalance.normalizedValue - beforeBalance.normalizedValue : null;
        const costEvidence = actionIntervalForTokenTransition(bundle, before, after, unitKey,
          afterUnit.side ?? beforeUnit.side ?? null);
        const netResidual = observedBalanceDelta != null && costEvidence.reportedSkillCostTotal != null
          ? observedBalanceDelta + costEvidence.reportedSkillCostTotal : null;
        appendCaptureArrayValue(transitions, {
          transitionId: pairId + ':' + unitKey,
          matchId: CAPTURE_STRING(bundle.matchId),
          unitKey,
          side: afterUnit.side ?? beforeUnit.side ?? null,
          sourceFamily,
          beforeSnapshot: {
            observationId: before.observationId,
            turnNo: before.turnNo,
            capturedAtMs: before.capturedAtMs,
            lastLogId: before.lastLogId,
            provenance: clone(before.provenance)
          },
          afterSnapshot: {
            observationId: after.observationId,
            turnNo: after.turnNo,
            capturedAtMs: after.capturedAtMs,
            lastLogId: after.lastLogId,
            provenance: clone(after.provenance)
          },
          beforeBalance,
          afterBalance,
          balanceStatus: !sideMatches ? 'actor_side_identity_mismatch'
            : beforeValid && afterValid ? 'observed_balance_delta'
              : !beforeValid ? 'before_balance_not_numeric_known'
                : 'after_balance_not_numeric_known',
          observedBalanceDelta,
          costEvidence,
          netResidualAfterObservedCosts: netResidual,
          netResidualInterpretation: netResidual == null ? 'not_established'
            : 'unattributed_residual_not_yet_refund_proc_or_gain',
          sourceScope: 'historical_capture_snapshot_and_action_reconciliation_only_not_live_state',
          decisionEligible: false
        });
      }
    }
  }
  return {
    schema: 'veyra.capture_token_balance_reconciliation.r430.v1',
    status: 'observation_only',
    transitions,
    pairGaps,
    actorIdentityAmbiguities,
    counts: {
      sourceSnapshots: snapshots.length,
      sourceSnapshotPairs: sourceSnapshotPairCount,
      reconciledSnapshotPairs: reconciledSnapshotPairCount,
      rejectedSnapshotPairs: pairGaps.length,
      actorTransitions: transitions.length,
      actorIdentityAmbiguityCount: actorIdentityAmbiguities.length,
      observedBalanceDeltas: transitions.filter(row => row.observedBalanceDelta != null).length,
      costTotalsEstablished: transitions.filter(row => row.costEvidence.reportedSkillCostTotal != null).length,
      residualsEstablished: transitions.filter(row => row.netResidualAfterObservedCosts != null).length
    },
    semantics: {
      snapshotBalances: 'actor_bound_time_indexed_observations_only',
      snapshotPairCounts: 'adjacent_time_valid_source_snapshot_pairs; actorTransitions_is_a_separate_unit_level_count',
      duplicateActorKeys: 'a duplicated unitKey within either snapshot is reported and excluded for that actor only; other uniquely keyed actors remain reconcilable',
      balanceDelta: 'after_balance_minus_before_balance',
      reportedSkillCostTotal: 'sum_of_observed_skill_cost_fields_over_a_complete_cursor_certified_event_interval_not_proven_token_debit',
      residual: 'balance_delta_plus_observed_skill_cost_total; unattributed_only_not_refund_proc_gain_regeneration_or_other_mechanic',
      missingAndNull: 'absent_explicit_null_accessor_and_malformed_remain_distinct_not_zero',
      timeScope: 'historical_capture_reconciliation_only_not_current_root_authority',
      policyUse: 'not_decision_eligible_and_not_a_wpr_feature'
    },
    qualification: {
      observationReconciliationOnly: true,
      currentCombatantStateEstablished: false,
      decisionEligible: false,
      trainingEligible: false,
      winProbabilityEligible: false,
      sourceAuthenticated: false
    }
  };
}

function projectSnapshotTicks(bundle) {
  const turnTicks = (bundle.turnSnapshots || []).map(snapshot => ({
    sourceFamily: 'turns',
    observationId: snapshot.observationId,
    matchId: snapshot.matchId,
    turnNo: snapshot.turnNo,
    capturedAtMs: snapshot.capturedAtMs,
    activeTurn: clone(snapshot.activeTurn),
    units: clone(snapshot.units),
    provenance: clone(snapshot.provenance),
    stateScope: 'time_indexed_display_hp_resource_effect_snapshot_not_base_combat_profile'
  }));
  const rawTicks = (bundle.rawSnapshots || []).map(snapshot => ({
    sourceFamily: 'raw',
    kind: snapshot.kind,
    matchId: snapshot.matchId,
    turnNo: snapshot.turnNo,
    capturedAtMs: snapshot.capturedAtMs,
    lastLogId: snapshot.lastLogId,
    ended: snapshot.ended,
    controlContextObservation: clone(snapshot.controlContextObservation),
    units: clone(snapshot.units),
    provenance: clone(snapshot.provenance),
    stateScope: 'captured_display_state_anchor_not_complete_native_combat_state'
  }));
  return { turnTicks, rawSnapshotTicks: rawTicks };
}

function buildCaptureTickLedgerResearch430(bundle) {
  if (!isRecord(bundle) || bundle.matchId == null || !CAPTURE_ARRAY_IS_ARRAY(bundle.logRows)) {
    const error = new TypeError('R430 requires one normalized R247 capture observation bundle');
    error.code = 'R430_CAPTURE_BUNDLE_INVALID';
    throw error;
  }

  const matchId = CAPTURE_STRING(bundle.matchId);
  const manifestMembers = captureTickMapFromEntries((bundle.manifest?.roster || [])
    .map(member => [CAPTURE_STRING(member.unitKey), member]));
  const profiles = new Map();
  for (const member of manifestMembers.values()) {
    getOrCreateProfile(profiles, manifestMembers, CAPTURE_STRING(member.unitKey), member.side ?? null);
  }
  const conflictedLogIds = captureTickSetFromArray((bundle.conflicts || []).map(item => CAPTURE_NUMBER_CONSTRUCTOR(item.logId))
    .filter(CAPTURE_NUMBER_IS_SAFE_INTEGER));
  const eventTicks = [];
  const sortedRows = bundle.logRows.slice().sort((a, b) => CAPTURE_NUMBER_CONSTRUCTOR(a.logId) - CAPTURE_NUMBER_CONSTRUCTOR(b.logId));
  let previousLogId = null;

  for (let rowIndex = 0; rowIndex < sortedRows.length; rowIndex += 1) {
    const row = sortedRows[rowIndex];
    const logId = CAPTURE_NUMBER_CONSTRUCTOR(row.logId);
    if (!CAPTURE_NUMBER_IS_SAFE_INTEGER(logId) || logId <= 0 || captureTickSetHas(conflictedLogIds, logId)) continue;
    if (previousLogId !== null && logId <= previousLogId) {
      const error = new Error('R430 log rows must have unique, strictly increasing log IDs after R247 conflict resolution');
      error.code = 'R430_LOG_ORDER_INVALID';
      error.logId = logId;
      throw error;
    }
    previousLogId = logId;

    const detailsRead = ownDataValue(row, 'details');
    const details = detailsRead.status === 'present' && isRecord(detailsRead.value)
      ? detailsRead.value : null;
    const formulaRead = ownDataValue(details, 'formula');
    const formula = formulaRead.status === 'present' && isRecord(formulaRead.value)
      ? formulaRead.value : {};
    const actor = getParticipant(details, 'actor');
    const target = getParticipant(details, 'target');
    const roleParticipants = { actor, target };
    const touched = {};

    const profileFieldEntries = Object.entries(PROFILE_FIELDS);
    for (let fieldIndex = 0; fieldIndex < profileFieldEntries.length; fieldIndex += 1) {
      const profileFieldEntry = profileFieldEntries[fieldIndex];
      const fieldName = profileFieldEntry[0];
      const definition = profileFieldEntry[1];
      const participant = roleParticipants[definition.role];
      if (!participant || !own(formula, definition.formulaKey)) continue;
      const profile = getOrCreateProfile(profiles, manifestMembers, participant.unitKey, participant.side);
      profile.baseFieldObservationCount += 1;
      const fieldState = profile.fieldStates[fieldName];
      const update = applyFieldObservation(fieldState, formula[definition.formulaKey], logId);
      if (!touched[participant.unitKey]) {
        touched[participant.unitKey] = {
          unitKey: participant.unitKey,
          side: participant.side,
          role: definition.role,
          fields: {}
        };
      }
      touched[participant.unitKey].fields[fieldName] = {
        ...update,
        after: snapshotFieldState(fieldState, update)
      };
    }

    const unitProfileAfter = {};
    const touchedUnitKeys = [];
    if (actor?.unitKey) appendCaptureArrayValue(touchedUnitKeys, actor.unitKey);
    if (target?.unitKey && target.unitKey !== actor?.unitKey) {
      appendCaptureArrayValue(touchedUnitKeys, target.unitKey);
    }
    for (let touchedIndex = 0; touchedIndex < touchedUnitKeys.length; touchedIndex += 1) {
      const unitKey = touchedUnitKeys[touchedIndex];
      const profile = getOrCreateProfile(profiles, manifestMembers, unitKey,
        roleParticipants.actor?.unitKey === unitKey ? roleParticipants.actor.side : roleParticipants.target?.side);
      const fieldAfter = {};
      const fieldStateEntries = Object.entries(profile.fieldStates);
      for (let fieldIndex = 0; fieldIndex < fieldStateEntries.length; fieldIndex += 1) {
        const fieldStateEntry = fieldStateEntries[fieldIndex];
        const fieldName = fieldStateEntry[0];
        const state = fieldStateEntry[1];
        const justObserved = touched[unitKey]?.fields?.[fieldName];
        fieldAfter[fieldName] = justObserved?.after ?? snapshotFieldState(state, null);
      }
      unitProfileAfter[unitKey] = fieldAfter;
    }

    appendCaptureArrayValue(eventTicks, {
      tickId: `${matchId}:${logId}`,
      matchId,
      logId,
      turnNo: row.turnNo ?? null,
      capturedAtMs: row.capturedAtMs ?? null,
      datetime: row.datetime ?? null,
      kind: row.kind ?? details?.kind ?? null,
      actor,
      target,
      skill: snapshotTokenEventSkill(inspectTokenDescriptorSkillContainer(
        ownDataValue(details, 'skill')
      ).skill),
      formulaPresent: Object.keys(formula).length > 0,
      rawFormula: clone(formula),
      profileUpdates: touched,
      profileAfter: unitProfileAfter,
      sourceProvenance: clone(row.provenance ?? []),
      sourceScope: 'ordered_match_event_observation_not_historical_action_label'
    });
  }

  const unitProfiles = {};
  for (const profileEntry of profiles.entries()) {
    const unitKey = profileEntry[0];
    const profile = profileEntry[1];
    const fields = {};
    const fieldStateEntries = Object.entries(profile.fieldStates);
    for (let fieldIndex = 0; fieldIndex < fieldStateEntries.length; fieldIndex += 1) {
      const fieldStateEntry = fieldStateEntries[fieldIndex];
      const fieldName = fieldStateEntry[0];
      const state = fieldStateEntry[1];
      const definition = PROFILE_FIELDS[fieldName];
      const manifest = manifestValue(profile.manifestMember, definition.manifestPath);
      fields[fieldName] = summarizeField(state, manifest);
    }
    unitProfiles[unitKey] = {
      unitKey,
      side: profile.side,
      manifestReference: profile.manifestMember ? {
        source: 'matches.d.roster[unitKey].loadout',
        firstSeenAtMs: bundle.manifest?.matchFirstSeenAtMs ?? null,
        fieldSpecificTimestampAvailable: false,
        currentLiveAuthority: false,
        loadout: clone(profile.manifestMember.loadout ?? null),
        loadoutCoverage: clone(profile.manifestMember.loadoutCoverage ?? null)
      } : null,
      fields,
      baseFieldObservationCount: profile.baseFieldObservationCount,
      profileScope: 'within_match_formula_tick_reconciliation_only_not_current_root_authority'
    };
  }

  const snapshots = projectSnapshotTicks(bundle);
  const tokenBalanceReconciliation = buildTokenBalanceReconciliation(bundle);
  return {
    schema: 'veyra.capture_tick_ledger.r430.v1',
    matchId,
    archiveSha256: bundle.archiveSha256 ?? null,
    sourceAdapter: 'R247_resolved_capture_observation_bundle',
    eventTicks,
    ...snapshots,
    tokenBalanceReconciliation,
    unitProfiles,
    cursorGaps: clone(bundle.cursorAudit?.gapRanges ?? null),
    conflictedLogIds: [...conflictedLogIds].sort((a, b) => a - b),
    counts: {
      resolvedEventTicks: eventTicks.length,
      unitProfiles: Object.keys(unitProfiles).length,
      unitsWithFormulaObservedFields: Object.values(unitProfiles).filter(profile =>
        Object.values(profile.fields).some(field => field.validObservationCount > 0)).length,
      turnSnapshotTicks: snapshots.turnTicks.length,
      rawSnapshotTicks: snapshots.rawSnapshotTicks.length,
      tokenSnapshotPairs: tokenBalanceReconciliation.counts.reconciledSnapshotPairs,
      ambiguousTokenActorIdentities: tokenBalanceReconciliation.counts.actorIdentityAmbiguityCount,
      observedTokenBalanceDeltas: tokenBalanceReconciliation.counts.observedBalanceDeltas,
      tokenCostTotalsEstablished: tokenBalanceReconciliation.counts.costTotalsEstablished,
      unattributedTokenResiduals: tokenBalanceReconciliation.counts.residualsEstablished,
      conflictedLogIds: conflictedLogIds.size
    },
    semantics: {
      formulaBaseFields: 'only actor attack and target defense base channels mapped; other formula values remain tick-local raw observations',
      repeatedValueRule: 'two consecutive identical valid observations confirm a base-stat regime; one differing observation remains a pending candidate and cannot replace the confirmed regime',
      missingFields: 'do not overwrite; last confirmed value remains explicitly marked as carried within this match',
      explicitNull: 'preserved as a censored observation; does not invent zero or erase a prior confirmed regime',
      malformedValues: 'preserved as anomalies; do not overwrite a confirmed regime',
      changedValues: 'a new regime becomes confirmed only after two consecutive identical valid observations; prior regimes remain in history',
      snapshots: 'turn and raw snapshots remain separate from event ticks and are never used to infer base combat stats',
      tokenBalances: 'actor-bound before/after snapshot deltas remain historical observations; only strict cursor-certified intervals may report observed skill-cost totals, and residuals remain unattributed',
      manifestLoadout: 'historical reference only; formula tick regimes may confirm or contradict it; never promoted to live root',
      training: 'historical player actions and match outcomes are not policy labels or engine counterfactual outcomes'
    },
    qualification: {
      observationReconciliationOnly: true,
      currentCombatantProfileEstablished: false,
      manualRootQualified: false,
      trainingEligible: false,
      winProbabilityEligible: false,
      sourceAuthenticated: false
    }
  };
}

function buildCaptureObservationTickBundleResearch430(records, options = {}) {
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247(records, options);
  return {
    ...bundle,
    tickLedger: buildCaptureTickLedgerResearch430(bundle)
  };
}

/**
 * Process independently indexed match groups. The caller may stream/extract one
 * match at a time from the large archive index; a malformed match is quarantined
 * locally so it cannot discard valid sibling match ledgers.
 */
function buildCaptureObservationTickLedgerSetResearch430(matchGroups, { archiveSha256 = null } = {}) {
  if (!CAPTURE_ARRAY_IS_ARRAY(matchGroups)) {
    const error = new TypeError('matchGroups must be an array of { matchId, records } groups');
    error.code = 'R430_MATCH_GROUPS_INVALID';
    throw error;
  }
  const matches = {};
  const rejectedMatches = [];
  let inputRecordCount = 0;
  for (let groupIndex = 0; groupIndex < matchGroups.length; groupIndex += 1) {
    const group = matchGroups[groupIndex];
    const matchId = group?.matchId == null ? null : CAPTURE_STRING(group.matchId);
    if (!matchId || !CAPTURE_ARRAY_IS_ARRAY(group.records)) {
      appendCaptureArrayValue(rejectedMatches, { matchId, code: 'R430_MATCH_GROUP_INVALID', message: 'group requires a matchId and records array' });
      continue;
    }
    inputRecordCount += group.records.length;
    if (own(matches, matchId)) {
      appendCaptureArrayValue(rejectedMatches, { matchId, code: 'R430_DUPLICATE_MATCH_GROUP', message: 'duplicate match group was not merged implicitly' });
      continue;
    }
    try {
      const built = buildCaptureObservationTickBundleResearch430(group.records, { matchId, archiveSha256 });
      matches[matchId] = built.tickLedger;
    } catch (error) {
      appendCaptureArrayValue(rejectedMatches, {
        matchId,
        code: error?.code || 'R430_MATCH_GROUP_REJECTED',
        message: CAPTURE_STRING(error?.message || error)
      });
    }
  }
  const ledgers = Object.values(matches);
  return {
    schema: 'veyra.capture_tick_ledger_set.r430.v1',
    archiveSha256,
    matches,
    rejectedMatches,
    counts: {
      inputMatchGroups: matchGroups.length,
      acceptedMatches: ledgers.length,
      rejectedMatches: rejectedMatches.length,
      inputRecordCount,
      eventTicks: ledgers.reduce((sum, ledger) => sum + ledger.counts.resolvedEventTicks, 0),
      unitProfiles: ledgers.reduce((sum, ledger) => sum + ledger.counts.unitProfiles, 0),
      matchesWithFormulaTicks: ledgers.filter(ledger => ledger.counts.unitsWithFormulaObservedFields > 0).length,
      tokenSnapshotPairs: ledgers.reduce((sum, ledger) => sum + CAPTURE_NUMBER_CONSTRUCTOR(ledger.counts.tokenSnapshotPairs || 0), 0),
      ambiguousTokenActorIdentities: ledgers.reduce((sum, ledger) =>
        sum + CAPTURE_NUMBER_CONSTRUCTOR(ledger.counts.ambiguousTokenActorIdentities || 0), 0),
      observedTokenBalanceDeltas: ledgers.reduce((sum, ledger) => sum + CAPTURE_NUMBER_CONSTRUCTOR(ledger.counts.observedTokenBalanceDeltas || 0), 0),
      tokenCostTotalsEstablished: ledgers.reduce((sum, ledger) => sum + CAPTURE_NUMBER_CONSTRUCTOR(ledger.counts.tokenCostTotalsEstablished || 0), 0),
      unattributedTokenResiduals: ledgers.reduce((sum, ledger) => sum + CAPTURE_NUMBER_CONSTRUCTOR(ledger.counts.unattributedTokenResiduals || 0), 0)
    },
    qualification: {
      observationReconciliationOnly: true,
      invalidMatchIsolation: true,
      currentCombatantProfilesEstablished: false,
      trainingEligible: false,
      winProbabilityEligible: false,
      sourceAuthenticated: false
    }
  };
}

module.exports = {
  PROFILE_FIELDS,
  buildCaptureTickLedgerResearch430,
  buildCaptureObservationTickBundleResearch430,
  buildCaptureObservationTickLedgerSetResearch430
};

