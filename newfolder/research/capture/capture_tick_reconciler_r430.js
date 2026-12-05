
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

const CaptureObservationAdapter = __require('research/capture/capture_observation_adapter_research247.js');

const PROFILE_FIELDS = Object.freeze({
  attackCoreBase: Object.freeze({ role: 'actor', formulaKey: 'attack_core_base', manifestPath: ['attack', 'base'] }),
  attackEquipmentBase: Object.freeze({ role: 'actor', formulaKey: 'equipment_attack_base', manifestPath: ['attack', 'equipment'] }),
  petAttackBase: Object.freeze({ role: 'actor', formulaKey: 'pet_attack_base', manifestPath: ['attack', 'pet'] }),
  defenseCoreBase: Object.freeze({ role: 'target', formulaKey: 'defense_core_base', manifestPath: ['defense', 'base'] }),
  defenseEquipmentBase: Object.freeze({ role: 'target', formulaKey: 'equipment_defense_base', manifestPath: ['defense', 'equipment'] }),
  petDefenseBase: Object.freeze({ role: 'target', formulaKey: 'pet_defense_base', manifestPath: ['defense', 'pet'] })
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function own(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function manifestValue(member, path) {
  let cursor = member?.loadout;
  for (const key of path) {
    if (!isRecord(cursor) || !own(cursor, key)) return { present: false, value: undefined };
    cursor = cursor[key];
  }
  return { present: true, value: cursor };
}

function normalizedNonnegativeNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
      const parsed = Number(text);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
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
    state.confirmedRegimes.push(regime);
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
  if (!isRecord(participant) || participant.key == null || String(participant.key).trim() === '') return null;
  const side = participant.side == null ? null : String(participant.side);
  if (side !== 'ally' && side !== 'enemy') return null;
  return {
    unitKey: String(participant.key), side,
    name: participant.name == null ? null : String(participant.name)
  };
}

function getOrCreateProfile(profiles, manifestMembers, unitKey, side) {
  if (!profiles.has(unitKey)) {
    const manifestMember = manifestMembers.get(unitKey) ?? null;
    const fieldStates = {};
    for (const fieldName of Object.keys(PROFILE_FIELDS)) fieldStates[fieldName] = createFieldState();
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
  if (!isRecord(bundle) || bundle.matchId == null || !Array.isArray(bundle.logRows)) {
    const error = new TypeError('R430 requires one normalized R247 capture observation bundle');
    error.code = 'R430_CAPTURE_BUNDLE_INVALID';
    throw error;
  }

  const matchId = String(bundle.matchId);
  const manifestMembers = new Map((bundle.manifest?.roster || []).map(member => [String(member.unitKey), member]));
  const profiles = new Map();
  for (const member of manifestMembers.values()) {
    getOrCreateProfile(profiles, manifestMembers, String(member.unitKey), member.side ?? null);
  }
  const conflictedLogIds = new Set((bundle.conflicts || []).map(item => Number(item.logId)).filter(Number.isSafeInteger));
  const eventTicks = [];
  const sortedRows = [...bundle.logRows].sort((a, b) => Number(a.logId) - Number(b.logId));
  let previousLogId = null;

  for (const row of sortedRows) {
    const logId = Number(row.logId);
    if (!Number.isSafeInteger(logId) || logId <= 0 || conflictedLogIds.has(logId)) continue;
    if (previousLogId !== null && logId <= previousLogId) {
      const error = new Error('R430 log rows must have unique, strictly increasing log IDs after R247 conflict resolution');
      error.code = 'R430_LOG_ORDER_INVALID';
      error.logId = logId;
      throw error;
    }
    previousLogId = logId;

    const details = isRecord(row.details) ? row.details : null;
    const formula = isRecord(details?.formula) ? details.formula : {};
    const actor = getParticipant(details, 'actor');
    const target = getParticipant(details, 'target');
    const roleParticipants = { actor, target };
    const touched = {};

    for (const [fieldName, definition] of Object.entries(PROFILE_FIELDS)) {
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
    for (const unitKey of new Set([actor?.unitKey, target?.unitKey].filter(Boolean))) {
      const profile = getOrCreateProfile(profiles, manifestMembers, unitKey,
        roleParticipants.actor?.unitKey === unitKey ? roleParticipants.actor.side : roleParticipants.target?.side);
      const fieldAfter = {};
      for (const [fieldName, state] of Object.entries(profile.fieldStates)) {
        const justObserved = touched[unitKey]?.fields?.[fieldName];
        fieldAfter[fieldName] = justObserved?.after ?? snapshotFieldState(state, null);
      }
      unitProfileAfter[unitKey] = fieldAfter;
    }

    eventTicks.push({
      tickId: `${matchId}:${logId}`,
      matchId,
      logId,
      turnNo: row.turnNo ?? null,
      capturedAtMs: row.capturedAtMs ?? null,
      datetime: row.datetime ?? null,
      kind: row.kind ?? details?.kind ?? null,
      actor,
      target,
      skill: isRecord(details?.skill) ? clone(details.skill) : null,
      formulaPresent: Object.keys(formula).length > 0,
      rawFormula: clone(formula),
      profileUpdates: touched,
      profileAfter: unitProfileAfter,
      sourceProvenance: clone(row.provenance ?? []),
      sourceScope: 'ordered_match_event_observation_not_historical_action_label'
    });
  }

  const unitProfiles = {};
  for (const [unitKey, profile] of profiles.entries()) {
    const fields = {};
    for (const [fieldName, state] of Object.entries(profile.fieldStates)) {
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
  return {
    schema: 'veyra.capture_tick_ledger.r430.v1',
    matchId,
    archiveSha256: bundle.archiveSha256 ?? null,
    sourceAdapter: 'R247_resolved_capture_observation_bundle',
    eventTicks,
    ...snapshots,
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
  if (!Array.isArray(matchGroups)) {
    const error = new TypeError('matchGroups must be an array of { matchId, records } groups');
    error.code = 'R430_MATCH_GROUPS_INVALID';
    throw error;
  }
  const matches = {};
  const rejectedMatches = [];
  let inputRecordCount = 0;
  for (const group of matchGroups) {
    const matchId = group?.matchId == null ? null : String(group.matchId);
    if (!matchId || !Array.isArray(group.records)) {
      rejectedMatches.push({ matchId, code: 'R430_MATCH_GROUP_INVALID', message: 'group requires a matchId and records array' });
      continue;
    }
    inputRecordCount += group.records.length;
    if (Object.prototype.hasOwnProperty.call(matches, matchId)) {
      rejectedMatches.push({ matchId, code: 'R430_DUPLICATE_MATCH_GROUP', message: 'duplicate match group was not merged implicitly' });
      continue;
    }
    try {
      const built = buildCaptureObservationTickBundleResearch430(group.records, { matchId, archiveSha256 });
      matches[matchId] = built.tickLedger;
    } catch (error) {
      rejectedMatches.push({
        matchId,
        code: error?.code || 'R430_MATCH_GROUP_REJECTED',
        message: String(error?.message || error)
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
      matchesWithFormulaTicks: ledgers.filter(ledger => ledger.counts.unitsWithFormulaObservedFields > 0).length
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

