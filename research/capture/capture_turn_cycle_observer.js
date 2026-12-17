
'use strict';

/**
 * R439: observation-only owner-turn / repeated-order / skill-sequence ledger.
 *
 * Built on R247's resolved log stream and R430's event tick layer. This module
 * deliberately does not infer a configured AI rotation, blank rotation slot,
 * future skill, backend availability, or action legality. Missing/no-action
 * observations remain unknown; explicit skips and timeout-to-AI events are
 * separate categories. Repeated sequences are hypotheses about observed
 * chronology only.
 */

const CaptureObservationAdapter = __require('research/capture/capture_observation_adapter.js');
const CaptureTickReconciler = __require('research/capture/capture_tick_reconciler.js');

const ACTION_KINDS = setFromArray(['attack', 'support', 'heal', 'revive', 'npc_support', 'npc_skill_damage']);
const MAX_ROTATION_PERIOD = 8;
const MAX_ORDER_PERIOD = 10;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

// Keep the live observation path independent of page-realm Array iteration.
// Set/Map materialization uses forEach and indexed array reads, never iterators.
function setFromArray(values) {
  const result = new Set();
  for (let index = 0; index < values.length; index += 1) result.add(values[index]);
  return result;
}
function valuesFromSet(set) {
  const result = [];
  set.forEach(value => { result[result.length] = value; });
  return result;
}
function valuesFromMap(map) {
  const result = [];
  map.forEach(value => { result[result.length] = value; });
  return result;
}
function entriesFromMap(map) {
  const result = [];
  map.forEach((value, key) => { result[result.length] = [key, value]; });
  return result;
}

function normalizeName(value) {
  return value == null ? '' : String(value).trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
}

function getDetails(row) {
  if (isRecord(row?.details)) return row.details;
  if (isRecord(row?.rawDetails)) return row.rawDetails;
  return null;
}

function getContent(row) {
  const value = row?.content ?? row?.text;
  return value == null ? '' : String(value);
}

function getKind(row, details) {
  // R246 normalized rows may use the sentinel kind while rawDetails still
  // carries the concrete source kind. Prefer the source detail when present.
  const detailKind = details?.kind;
  const rowKind = row?.kind;
  const kind = detailKind != null && String(detailKind) !== ''
    ? detailKind
    : rowKind;
  return kind == null ? 'untyped_or_no_details' : String(kind);
}

function manifestLoadoutEvidence(member, manifest) {
  if (!member || !member.loadoutCoverage) return null;
  const context = manifest?.observerContext && typeof manifest.observerContext === 'object'
    ? manifest.observerContext : {};
  const observerSide = ['ally', 'enemy'].includes(context.mySide) ? context.mySide : null;
  const observerKey = typeof context.myKey === 'string' && context.myKey.trim()
    ? context.myKey : null;
  const allowedPerspectiveStatuses = setFromArray([
    'manifest_observer_mapping_present',
    'manifest_observer_mapping_incomplete',
    'manifest_observer_mapping_invalid',
    'manifest_observer_mapping_unresolved'
  ]);
  const observerPerspectiveStatus = allowedPerspectiveStatuses.has(context.perspectiveStatus)
    ? context.perspectiveStatus : 'manifest_observer_mapping_unresolved';
  const observerKeySeparator = observerKey == null ? -1 : observerKey.indexOf(':');
  const observerKeySide = observerKeySeparator > 0
    ? observerKey.slice(0, observerKeySeparator) : null;
  const observerKeySuffix = observerKeySeparator > 0
    ? observerKey.slice(observerKeySeparator + 1) : '';
  const hasStructuralObserverKey = observerKeySide !== null && observerKeySuffix.trim() !== '';
  const observerSideKeyCoherence = observerSide && observerKey
    ? hasStructuralObserverKey && observerKeySide === observerSide
      ? 'observer_side_matches_structural_key_prefix'
      : 'observer_side_key_prefix_mismatch'
    : 'observer_side_or_key_unavailable';
  return {
    schema: 'veyra.historical_actor_manifest_loadout.r247.v1',
    values: clone(member.loadout),
    coverage: clone(member.loadoutCoverage),
    provenance: {
      sourcePath: 'matches.d.roster[unitKey].loadout',
      matchId: manifest?.matchId == null ? null : String(manifest.matchId),
      manifestFirstSeenAtMs: manifest?.matchFirstSeenAtMs ?? null,
      fieldTimestampStatus: member.loadoutCoverage.timestampStatus,
      observerContext: {
        side: observerSide,
        unitKey: observerKey,
        perspectiveStatus: observerPerspectiveStatus,
        sideLabelsSemantics: typeof context.sideLabelsSemantics === 'string'
          ? context.sideLabelsSemantics : 'observer_side_label_semantics_not_observed',
        sideKeyCoherence: observerSideKeyCoherence
      }
    },
    temporalScope: 'historical_first_seen_match_manifest_only',
    currentStatePromotion: 'not_permitted_without_time_ordered_lifecycle_reconstruction',
    decisionEligible: false
  };
}

function rosterEntriesFromCapture(manifest) {
  const roster = manifest?.roster;
  if (!Array.isArray(roster)) return [];
  return roster.map(member => ({
    unitKey: member?.unitKey == null ? null : String(member.unitKey),
    side: member?.side == null ? null : String(member.side),
    slot: member?.slot ?? null,
    name: member?.name == null ? null : String(member.name),
    className: member?.className == null ? null : String(member.className),
    manifestLoadoutEvidence: manifestLoadoutEvidence(member, manifest)
  })).filter(member => member.unitKey);
}

function rosterEntriesFromLive(payload) {
  const teams = payload?.teams;
  if (!isRecord(teams)) return [];
  const entries = [];
  const sides = ['ally', 'enemy'];
  for (let sideIndex = 0; sideIndex < sides.length; sideIndex += 1) {
    const side = sides[sideIndex];
    const players = teams?.[side]?.players_by_num;
    if (!isRecord(players)) continue;
    const playerEntries = Object.entries(players);
    for (let entryIndex = 0; entryIndex < playerEntries.length; entryIndex += 1) {
      const entry = playerEntries[entryIndex];
      const slot = entry[0], raw = entry[1];
      if (!isRecord(raw)) continue;
      const unitKey = raw.key == null ? null : String(raw.key);
      if (!unitKey) continue;
      entries.push({
        unitKey,
        side,
        slot: raw.slot ?? Number(slot),
        name: raw.username == null ? null : String(raw.username)
      });
    }
  }
  return entries;
}

function buildNameIndex(rosterEntries) {
  const byName = new Map();
  const byKey = new Map();
  for (let memberIndex = 0; memberIndex < rosterEntries.length; memberIndex += 1) {
    const member = rosterEntries[memberIndex];
    if (!member?.unitKey) continue;
    byKey.set(String(member.unitKey), member);
    const normalized = normalizeName(member.name);
    if (!normalized) continue;
    const values = byName.get(normalized) || [];
    values.push(String(member.unitKey));
    byName.set(normalized, values);
  }
  return { byName, byKey };
}

function resolveName(name, nameIndex) {
  const normalized = normalizeName(name);
  if (!normalized) return { status: 'marker_name_missing', unitKey: null };
  const matches = nameIndex.byName.get(normalized) || [];
  if (matches.length === 1) return { status: 'resolved_unique_manifest_name', unitKey: matches[0] };
  if (matches.length > 1) return { status: 'ambiguous_duplicate_roster_name', unitKey: null, candidateUnitKeys: matches.slice() };
  return { status: 'name_not_in_roster', unitKey: null };
}

function findTurnMarker(content) {
  const match = /^\s*(.*?)\s+takes the turn\.\s*$/i.exec(content);
  return match ? match[1] : null;
}

function findTimeout(content) {
  return /\bruns out of time and lets the battle AI act\b/i.test(content);
}

function findExplicitSkip(content, details) {
  const formula = isRecord(details?.formula) ? details.formula : {};
  if (details?.kind === 'stun_skip' || formula.stun_skip === true || formula.skip_reason === 'stun') {
    return { status: 'explicit', reason: 'stun_skip' };
  }
  if (/\b(?:is stunned and cannot act|is stunned and skips (?:the|this) turn|cannot take (?:their|his|her) turn|skips (?:their|his|her) turn)\b/i.test(content)) {
    return { status: 'explicit', reason: 'stun_or_turn_skip_text' };
  }
  if (/\b(?:already active|still active|cannot be applied again|not reapplied)\b/i.test(content)) {
    return { status: 'candidate_only', reason: 'possible_skip_if_effect_active' };
  }
  return null;
}

function parseTextSkill(content) {
  const patterns = [
    /^\s*.+?\s+used\s+(.+?)\s+on\s+.+?(?:\s+-|$)/i,
    /^\s*.+?\s+cast\s+(.+?)\s+(?:on\s+.+?)?(?:\.|$)/i
  ];
  for (let patternIndex = 0; patternIndex < patterns.length; patternIndex += 1) {
    const match = patterns[patternIndex].exec(content);
    if (match && match[1]) return match[1].trim();
  }
  return null;
}

function extractAction(row, currentTurn, nameIndex) {
  const details = getDetails(row);
  const content = getContent(row);
  const kind = getKind(row, details);
  const skill = isRecord(details?.skill) ? details.skill : null;
  const structuredSkillName = skill?.name ?? skill?.source_name ?? null;
  const textSkillName = parseTextSkill(content);
  const actionLike = ACTION_KINDS.has(kind) || Boolean(textSkillName);
  if (!actionLike) return null;
  const explicitActorKey = details?.actor?.key == null ? null : String(details.actor.key);
  const textActorMatch = /^\s*(.+?)\s+(?:used|cast)\s+/i.exec(content);
  const textActorResolution = textActorMatch ? resolveName(textActorMatch[1], nameIndex) : null;
  const hasTextActor = Boolean(textActorMatch?.[1]);
  const textActorResolved = textActorResolution?.status === 'resolved_unique_manifest_name';
  const actorKey = explicitActorKey
    || (textActorResolved ? textActorResolution.unitKey : null)
    || (!hasTextActor ? currentTurn?.actorResolution?.unitKey : null)
    || null;
  const actorBinding = explicitActorKey
    ? (textActorResolved && explicitActorKey !== textActorResolution.unitKey
      ? 'event_structured_actor_conflicts_with_action_text'
      : currentTurn?.actorResolution?.unitKey && explicitActorKey !== currentTurn.actorResolution.unitKey
        ? 'event_actor_conflicts_with_turn_marker' : 'event_actor_key')
    : hasTextActor
      ? textActorResolved
        ? (currentTurn?.actorResolution?.unitKey && textActorResolution.unitKey !== currentTurn.actorResolution.unitKey
          ? 'event_text_actor_conflicts_with_turn_marker' : 'action_text_actor_name')
        : 'event_text_actor_unresolved'
      : actorKey ? 'inferred_from_unique_turn_marker_name' : 'actor_unresolved';
  const skillName = structuredSkillName == null || String(structuredSkillName).trim() === ''
    ? textSkillName : String(structuredSkillName).trim();
  return {
    logId: Number(row.logId),
    kind,
    actorKey,
    actorBinding,
    skillName: skillName || null,
    skillEvidence: structuredSkillName ? 'structured_details_skill' : textSkillName ? 'action_text_parse' : 'skill_name_missing',
    skillId: skill?.id ?? null,
    observedTokenCost: skill?.cost ?? null,
    isSupportFollowup: skill?.is_support_followup ?? null,
    targetKey: details?.target?.key == null ? null : String(details.target.key),
    contentPreserved: content,
    temporalScope: 'historical_action_observation_not_policy_label_or_future_action'
  };
}

function projectRowsToOwnerTurns(rows, rosterEntries, { matchId = null, cursorGaps = [], conflictedLogIds = [] } = {}) {
  const nameIndex = buildNameIndex(rosterEntries);
  const ordered = rows.slice().sort((a, b) => Number(a.logId) - Number(b.logId));
  const ownerTurns = [];
  const unassignedEvents = [];
  const barriers = [];
  const gapRanges = Array.isArray(cursorGaps) ? cursorGaps : [];
  const conflictIds = setFromArray((Array.isArray(conflictedLogIds) ? conflictedLogIds : []).map(Number));
  let gapIndex = 0;
  let current = null;
  let previousLogId = null;
  let continuitySegmentId = 0;

  function closeCurrent() {
    if (!current) return;
    const actorKeys = setFromArray(current.actions.map(action => action.actorKey).filter(Boolean));
    const explicitMismatch = current.actions.some(action => ['event_actor_conflicts_with_turn_marker', 'event_text_actor_conflicts_with_turn_marker', 'event_structured_actor_conflicts_with_action_text'].includes(action.actorBinding));
    const unresolvedActionActor = current.actions.some(action => !action.actorKey || action.actorBinding === 'event_text_actor_unresolved');
    const allActionsHaveSameOwner = actorKeys.size <= 1 && !explicitMismatch;
    let classification;
    if (!current.actorResolution.unitKey) classification = 'owner_unresolved';
    else if (!allActionsHaveSameOwner) classification = 'owner_actor_mismatch';
    else if (unresolvedActionActor) classification = 'owner_action_actor_unresolved';
    else if (current.actions.length > 1) classification = current.timeoutObservations.length ? 'timeout_ai_multiple_actions_observed' : 'multiple_actions_observed';
    else if (current.actions.length === 1) classification = current.timeoutObservations.length ? 'timeout_ai_action_observed' : 'action_observed';
    else if (current.skipObservations.some(item => item.status === 'explicit')) classification = 'explicit_skip_observed';
    else if (current.timeoutObservations.length) classification = 'timeout_no_action_observed';
    else classification = 'no_action_observed';

    const matchingHints = current.resourceHints.filter(hint => hint.skillName
      && current.actions.some(action => normalizeName(action.skillName) === normalizeName(hint.skillName)
        && (!hint.actorKey || !action.actorKey || hint.actorKey === action.actorKey)));
    for (let actionIndex = 0; actionIndex < current.actions.length; actionIndex += 1) {
      const action = current.actions[actionIndex];
      action.associatedResourceHintLogIds = matchingHints
        .filter(hint => normalizeName(hint.skillName) === normalizeName(action.skillName))
        .map(hint => hint.logId);
    }

    current.classification = classification;
    current.blankRotationSlot = 'unknown_not_inferred_from_no_action_observation';
    current.configuredRotationSlot = 'unknown_not_observed';
    current.rotationPredictionAuthorized = false;
    current.eventLogIdRange = current.lastLogId == null
      ? null : { first: current.firstLogId, last: current.lastLogId };
    current.actionCount = current.actions.length;
    current.resourceHintCount = current.resourceHints.length;
    current.explicitSkipCount = current.skipObservations.filter(item => item.status === 'explicit').length;
    current.skipIfEffectActiveCandidates = current.skipObservations.filter(item => item.status === 'candidate_only');
    current.actorKeysOnActions = valuesFromSet(actorKeys).sort();
    current.ownerTurnScope = 'observed_turn_marker_segment_not_authoritative_scheduler_turn';
    ownerTurns.push(current);
    current = null;
  }

  for (let rowIndex = 0; rowIndex < ordered.length; rowIndex += 1) {
    const row = ordered[rowIndex];
    const logId = Number(row.logId);
    if (!Number.isSafeInteger(logId) || logId <= 0) continue;
    while (gapIndex < gapRanges.length && Number(gapRanges[gapIndex].to) < logId) {
      const gap = gapRanges[gapIndex++];
      closeCurrent();
      continuitySegmentId += 1;
      barriers.push({ type: 'cursor_gap', fromLogId: Number(gap.from), toLogId: Number(gap.to), breaksOwnerTurnAndCycleContinuity: true });
    }
    const priorConflictIds = valuesFromSet(conflictIds).filter(id => id < logId).sort((a, b) => a - b);
    for (let conflictIndex = 0; conflictIndex < priorConflictIds.length; conflictIndex += 1) {
      const conflictedId = priorConflictIds[conflictIndex];
      closeCurrent();
      continuitySegmentId += 1;
      barriers.push({ type: 'conflicted_log_id', logId: conflictedId, breaksOwnerTurnAndCycleContinuity: true });
      conflictIds.delete(conflictedId);
    }
    if (previousLogId != null && logId <= previousLogId) {
      fail('R439_LOG_ORDER_INVALID', 'turn-cycle observer requires unique ascending log IDs', { matchId, logId, previousLogId });
    }
    previousLogId = logId;
    const content = getContent(row);
    const details = getDetails(row);
    const markerName = findTurnMarker(content);
    if (markerName !== null) {
      closeCurrent();
      const detailActorKey = details?.actor?.key == null ? null : String(details.actor.key);
      const actorResolution = detailActorKey != null
        ? (nameIndex.byKey.has(detailActorKey)
          ? { status: 'resolved_from_marker_details', unitKey: detailActorKey }
          : { status: 'marker_actor_key_not_in_roster', unitKey: null, candidateUnitKey: detailActorKey })
        : resolveName(markerName, nameIndex);
      current = {
        matchId: matchId == null ? null : String(matchId),
        markerLogId: logId,
        markerTurnNo: row.turnNo == null ? null : Number(row.turnNo),
        markerCapturedAtMs: row.capturedAtMs ?? null,
        markerName,
        actorResolution,
        actorKey: actorResolution.unitKey ?? null,
        continuitySegmentId,
        side: actorResolution.unitKey ? (nameIndex.byKey.get(actorResolution.unitKey)?.side ?? null) : null,
        firstLogId: logId,
        lastLogId: logId,
        actions: [],
        resourceHints: [],
        timeoutObservations: [],
        skipObservations: [],
        eventLogIds: [logId]
      };
      continue;
    }

    if (!current) {
      if (content || details) unassignedEvents.push({ logId, kind: getKind(row, details), reason: 'no_preceding_unambiguous_takes_turn_marker', contentPreserved: content });
      continue;
    }
    current.lastLogId = logId;
    current.eventLogIds.push(logId);
    if (findTimeout(content)) current.timeoutObservations.push({ logId, content });
    const skip = findExplicitSkip(content, details);
    if (skip) current.skipObservations.push({ logId, ...skip, content });

    const kind = getKind(row, details);
    if (kind === 'advanced_resource') {
      const resourceSkill = details?.skill?.name ?? details?.skill?.source_name ?? null;
      current.resourceHints.push({
        logId,
        actorKey: details?.actor?.key == null ? current.actorKey : String(details.actor.key),
        skillName: resourceSkill == null ? null : String(resourceSkill),
        resource: details?.formula?.resource ?? null,
        before: details?.formula?.before ?? null,
        after: details?.formula?.after ?? null,
        max: details?.formula?.max ?? null,
        consumedBeforeGain: details?.formula?.consumed_before_gain ?? null,
        scope: 'pre_action_resource_observation_not_skill_readiness_or_legality'
      });
    }

    const action = extractAction(row, current, nameIndex);
    if (action) current.actions.push(action);
  }
  closeCurrent();
  while (gapIndex < gapRanges.length) {
    const gap = gapRanges[gapIndex++];
    barriers.push({ type: 'cursor_gap', fromLogId: Number(gap.from), toLogId: Number(gap.to), breaksOwnerTurnAndCycleContinuity: true });
  }
  const remainingConflictIds = valuesFromSet(conflictIds).sort((a, b) => a - b);
  for (let conflictIndex = 0; conflictIndex < remainingConflictIds.length; conflictIndex += 1) {
    const conflictedId = remainingConflictIds[conflictIndex];
    closeCurrent();
    continuitySegmentId += 1;
    barriers.push({ type: 'conflicted_log_id', logId: conflictedId, breaksOwnerTurnAndCycleContinuity: true });
  }
  return { ownerTurns, unassignedEvents, barriers };
}

function tokenForOwnerTurn(turn) {
  if (turn.classification === 'action_observed' || turn.classification === 'timeout_ai_action_observed') {
    const action = turn.actions[0];
    return action?.skillName ? `skill:${normalizeName(action.skillName)}` : null;
  }
  if (turn.classification === 'explicit_skip_observed') {
    const reason = turn.skipObservations.find(item => item.status === 'explicit')?.reason || 'explicit_skip';
    return `skip:${reason}`;
  }
  return null;
}

function findRepeatedSequenceHypotheses(turns, tokenForTurn, maxPeriod, minimumRepeats = 3) {
  const hypotheses = [];
  let segment = [];
  const flush = () => {
    let index = 0;
    while (index < segment.length) {
      let found = null;
      const remaining = segment.length - index;
      for (let period = 1; period <= Math.min(maxPeriod, Math.floor(remaining / minimumRepeats)); period++) {
        const pattern = segment.slice(index, index + period).map(item => item.token);
        if (pattern.some(token => token == null)) continue;
        let repeats = 1;
        while (index + (repeats + 1) * period <= segment.length) {
          let match = true;
          for (let offset = 0; offset < period; offset++) {
            if (segment[index + repeats * period + offset].token !== pattern[offset]) { match = false; break; }
          }
          if (!match) break;
          repeats += 1;
        }
        if (repeats >= minimumRepeats) {
          found = { period, repeats, pattern };
          break;
        }
      }
      if (!found) { index += 1; continue; }
      const usedTurns = segment.slice(index, index + found.period * found.repeats).map(item => item.turn);
      hypotheses.push({
        period: found.period,
        repeatedCount: found.repeats,
        sequence: found.pattern,
        firstMarkerLogId: usedTurns[0].markerLogId,
        lastMarkerLogId: usedTurns[usedTurns.length - 1].markerLogId,
        sourceMarkerLogIds: usedTurns.map(turn => turn.markerLogId),
        status: 'repeated_observed_sequence_hypothesis',
        configuredRotationEstablished: false,
        blankSlotsEstablished: false,
        skipIfEffectActiveRuleEstablished: false,
        futureActionPredictionAuthorized: false
      });
      index += found.period * found.repeats;
    }
    segment = [];
  };
  for (let turnIndex = 0; turnIndex < turns.length; turnIndex += 1) {
    const turn = turns[turnIndex];
    const token = tokenForTurn(turn);
    if (token == null) { flush(); continue; }
    segment.push({ turn, token });
  }
  flush();
  return hypotheses;
}

function findOwnerOrderCycles(ownerTurns, rosterCount) {
  const cycles = [];
  const annotated = ownerTurns.map(turn => ({ ...turn, observedOrderCycleIndex: null }));
  const maxPeriod = Math.max(2, Math.min(MAX_ORDER_PERIOD, rosterCount || MAX_ORDER_PERIOD));
  let segment = [];
  let activeSegmentId = null;
  const flush = () => {
    let index = 0;
    while (index < segment.length) {
      let found = null;
      const remaining = segment.length - index;
      for (let period = 2; period <= Math.min(maxPeriod, Math.floor(remaining / 3)); period++) {
        const pattern = segment.slice(index, index + period).map(item => item.actorKey);
        if (pattern.some(key => !key) || setFromArray(pattern).size !== pattern.length) continue;
        let repeats = 1;
        while (index + (repeats + 1) * period <= segment.length) {
          let matches = true;
          for (let offset = 0; offset < period; offset++) {
            if (segment[index + repeats * period + offset].actorKey !== pattern[offset]) { matches = false; break; }
          }
          if (!matches) break;
          repeats += 1;
        }
        if (repeats >= 3) { found = { period, repeats, pattern }; break; }
      }
      if (!found) { index += 1; continue; }
      for (let repeatIndex = 0; repeatIndex < found.repeats; repeatIndex++) {
        const group = segment.slice(index + repeatIndex * found.period, index + (repeatIndex + 1) * found.period);
        const cycleIndex = cycles.length + 1;
        const cycleActors = group.map(item => item.actorKey);
        for (let groupIndex = 0; groupIndex < group.length; groupIndex += 1) {
          group[groupIndex].observedOrderCycleIndex = cycleIndex;
        }
        const observedRosterActorCount = setFromArray(cycleActors).size;
        const observedTurnNumbers = setFromArray(
          group.map(item => item.markerTurnNo).filter(value => Number.isFinite(value))
        );
        cycles.push({
          observedOrderCycleIndex: cycleIndex,
          continuitySegmentId: group[0].continuitySegmentId ?? null,
          firstMarkerLogId: group[0].markerLogId,
          lastMarkerLogId: group[group.length - 1].markerLogId,
          periodLength: found.period,
          repeatedPatternOccurrenceIndex: repeatIndex + 1,
          repeatedPatternOccurrenceCount: found.repeats,
          actorOrder: cycleActors,
          repeatedPattern: found.pattern,
          observedRosterActorCount,
          expectedRosterCount: rosterCount || null,
          allManifestRosterMembersObserved: rosterCount ? observedRosterActorCount === rosterCount : null,
          turnNoValues: valuesFromSet(observedTurnNumbers),
          status: 'repeated_observed_owner_order_period_not_authoritative_scheduler_cycle',
          schedulerOrderCertified: false,
          eligibilitySetCertified: false,
          blankSlotsInferred: false
        });
      }
      index += found.period * found.repeats;
    }
    segment = [];
  };
  for (let turnIndex = 0; turnIndex < annotated.length; turnIndex += 1) {
    const turn = annotated[turnIndex];
    if (!turn.actorKey) { flush(); activeSegmentId = null; continue; }
    if (activeSegmentId !== null && turn.continuitySegmentId !== activeSegmentId) flush();
    activeSegmentId = turn.continuitySegmentId;
    segment.push(turn);
  }
  flush();
  return { cycles, annotatedOwnerTurns: annotated };
}

function summarizeActorTimelines(ownerTurns) {
  const byActor = new Map();
  for (let turnIndex = 0; turnIndex < ownerTurns.length; turnIndex += 1) {
    const turn = ownerTurns[turnIndex];
    if (!turn.actorKey) continue;
    const values = byActor.get(turn.actorKey) || [];
    values.push(turn);
    byActor.set(turn.actorKey, values);
  }
  const result = {};
  const actorEntries = entriesFromMap(byActor);
  for (let actorIndex = 0; actorIndex < actorEntries.length; actorIndex += 1) {
    const actorEntry = actorEntries[actorIndex];
    const actorKey = actorEntry[0], turns = actorEntry[1];
    const hypotheses = [];
    const grouped = new Map();
    for (let turnIndex = 0; turnIndex < turns.length; turnIndex += 1) {
      const turn = turns[turnIndex];
      const segmentId = turn.continuitySegmentId ?? 0;
      const segmentTurns = grouped.get(segmentId) || [];
      segmentTurns.push(turn);
      grouped.set(segmentId, segmentTurns);
    }
    const groupedEntries = entriesFromMap(grouped);
    for (let groupIndex = 0; groupIndex < groupedEntries.length; groupIndex += 1) {
      const groupEntry = groupedEntries[groupIndex];
      const segmentId = groupEntry[0], segmentTurns = groupEntry[1];
      const segmentHypotheses = findRepeatedSequenceHypotheses(segmentTurns, tokenForOwnerTurn, MAX_ROTATION_PERIOD, 3);
      for (let hypothesisIndex = 0; hypothesisIndex < segmentHypotheses.length; hypothesisIndex += 1) {
        hypotheses.push({ continuitySegmentId: segmentId, ...segmentHypotheses[hypothesisIndex] });
      }
    }
    result[actorKey] = {
      actorKey,
      ownerTurnCount: turns.length,
      executedActionTurnCount: turns.filter(turn => turn.actions.length > 0).length,
      explicitSkipTurnCount: turns.filter(turn => turn.classification === 'explicit_skip_observed').length,
      timeoutTurnCount: turns.filter(turn => turn.timeoutObservations.length > 0).length,
      noActionObservedTurnCount: turns.filter(turn => turn.classification === 'no_action_observed' || turn.classification === 'timeout_no_action_observed').length,
      observedTurns: turns.map(turn => ({
        markerLogId: turn.markerLogId,
        markerTurnNo: turn.markerTurnNo,
        continuitySegmentId: turn.continuitySegmentId,
        classification: turn.classification,
        skillNames: turn.actions.map(action => action.skillName),
        observedActionLogIds: turn.actions.map(action => action.logId),
        configuredBlankSlot: 'unknown'
      })),
      repeatedSequenceHypotheses: hypotheses
    };
  }
  return result;
}

function buildTurnCycleLedgerFromRowsResearch439(rows, rosterEntries, {
  matchId = null,
  cursorGaps = [],
  conflictedLogIds = [],
  coverageStartLogId = null,
  terminalLogId = null,
  source = 'R247_capture_logs'
} = {}) {
  if (!Array.isArray(rows)) fail('R439_LOG_ROWS_REQUIRED', 'rows must be an array of normalized log rows');
  const projected = projectRowsToOwnerTurns(rows, rosterEntries, { matchId, cursorGaps, conflictedLogIds });
  const rosterCount = setFromArray(rosterEntries.map(item => item.unitKey).filter(Boolean)).size;
  const order = findOwnerOrderCycles(projected.ownerTurns, rosterCount);
  const actorTimelines = summarizeActorTimelines(order.annotatedOwnerTurns);
  const classifiable = order.annotatedOwnerTurns.filter(turn => turn.actorKey);
  const executed = order.annotatedOwnerTurns.reduce((sum, turn) => sum + turn.actions.length, 0);
  const uniqueActorSkillMemberships = new Set();
  for (let turnIndex = 0; turnIndex < order.annotatedOwnerTurns.length; turnIndex += 1) {
    const turn = order.annotatedOwnerTurns[turnIndex];
    for (let actionIndex = 0; actionIndex < turn.actions.length; actionIndex += 1) {
      const action = turn.actions[actionIndex];
      if (turn.actorKey && action.actorKey === turn.actorKey && action.skillName
          && !['event_actor_conflicts_with_turn_marker', 'event_text_actor_conflicts_with_turn_marker', 'event_structured_actor_conflicts_with_action_text', 'event_text_actor_unresolved'].includes(action.actorBinding)) {
        uniqueActorSkillMemberships.add(`${turn.actorKey}\u0000${normalizeName(action.skillName)}`);
      }
    }
  }
  return {
    schema: 'veyra.capture_turn_cycle_ledger.r439.v1',
    matchId: matchId == null ? null : String(matchId),
    source,
    coverageStartLogId,
    terminalLogId,
    roster: rosterEntries.map(item => ({
      unitKey: item.unitKey,
      side: item.side,
      slot: item.slot,
      name: item.name,
      ...(item.className == null ? {} : { className: item.className }),
      ...(item.manifestLoadoutEvidence == null
        ? {} : { manifestLoadoutEvidence: clone(item.manifestLoadoutEvidence) })
    })),
    ownerTurns: order.annotatedOwnerTurns,
    observedOrderCycles: order.cycles,
    actorTimelines,
    unassignedEvents: projected.unassignedEvents,
    continuityBarriers: projected.barriers,
    cursorGaps: clone(cursorGaps),
    conflictedLogIds: clone(conflictedLogIds),
    counts: {
      observedOwnerTurnMarkers: order.annotatedOwnerTurns.length,
      ownerTurnsWithResolvedActor: classifiable.length,
      ownerTurnsWithAction: order.annotatedOwnerTurns.filter(turn => turn.actions.length > 0).length,
      ownerTurnsWithExplicitSkip: order.annotatedOwnerTurns.filter(turn => turn.classification === 'explicit_skip_observed').length,
      timeoutMarkers: order.annotatedOwnerTurns.reduce((sum, turn) => sum + turn.timeoutObservations.length, 0),
      noActionObserved: order.annotatedOwnerTurns.filter(turn => turn.classification === 'no_action_observed').length,
      unassignedEvents: projected.unassignedEvents.length,
      repeatedObservedOrderCycles: order.cycles.length,
      distinctActorSkillMemberships: uniqueActorSkillMemberships.size,
      executedActionTicks: executed,
      actorsWithRepeatedSequenceHypothesis: Object.values(actorTimelines).filter(item => item.repeatedSequenceHypotheses.length > 0).length
    },
    semantics: {
      ownerTurnBoundary: 'explicit_takes_the_turn_text_marker_only; actor identity must resolve uniquely from same-match roster name or structured actor key',
      observedOrderCycle: 'repeated owner-marker order pattern of at least two distinct actors repeated three or more times; not game turnNo or backend scheduler truth',
      turnNo: 'preserved as marker metadata only; capture examples show a single turnNo can span many owner-turn markers',
      action: 'structured action details preferred; otherwise parsed from observed used/cast text; no_action_observed is not a configured blank rotation slot',
      timeout: 'runs_out_of_time marker retained separately; a later action is tagged timeout_ai_action_observed without inferring backend controller identity',
      skip: 'explicit skip text / structured marker only; effect-active wording remains a candidate, not a proven rotation rule',
      resource: 'advanced_resource skill hints and before/after values are pre-action observations, not readiness/availability proof',
      manifestLoadouts: 'typed actor-specific historical match-manifest values only; no field-specific timestamp, no current-live promotion, and no decision eligibility',
      recurrence: 'repeated executed skill/explicit skip tokens are hypotheses only; not configured AI rotations, optimal actions, or future action predictions'
    },
    qualification: {
      observationOnly: true,
      configuredOpponentRotationEstablished: false,
      futureOpponentActionPredictionAuthorized: false,
      blankRotationSlotsEstablished: false,
      skipIfEffectActiveRuleEstablished: false,
      serverLegalActionsEstablished: false,
      trainingEligible: false,
      strategicMoveEloEligible: false,
      winProbabilityEligible: false,
      realMatchQualified: false
    }
  };
}

function buildCaptureTurnCycleLedgerResearch439(bundle) {
  if (!isRecord(bundle) || bundle.matchId == null || !Array.isArray(bundle.logRows) || !isRecord(bundle.manifest)) {
    fail('R439_CAPTURE_BUNDLE_INVALID', 'R439 requires an R247 capture bundle with a match manifest and resolved logs');
  }
  const tickLedger = CaptureTickReconciler.buildCaptureTickLedgerResearch430(bundle);
  const ledger = buildTurnCycleLedgerFromRowsResearch439(bundle.logRows, rosterEntriesFromCapture(bundle.manifest), {
    matchId: bundle.matchId,
    cursorGaps: bundle.cursorAudit?.gapRanges ?? [],
    conflictedLogIds: (bundle.conflicts || []).map(item => item.logId),
    coverageStartLogId: 0,
    terminalLogId: bundle.cursorAudit?.terminalCursor ?? null,
    source: 'R247_resolved_capture_logs_R430_event_tick_linked'
  });
  return { ...ledger, linkedR430TickLedgerSchema: tickLedger.schema, linkedR430ResolvedEventTicks: tickLedger.counts.resolvedEventTicks };
}

function buildCaptureObservationTurnCycleBundleResearch439(records, options = {}) {
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247(records, options);
  const tickLedger = CaptureTickReconciler.buildCaptureTickLedgerResearch430(bundle);
  const turnCycleLedger = buildTurnCycleLedgerFromRowsResearch439(bundle.logRows, rosterEntriesFromCapture(bundle.manifest), {
    matchId: bundle.matchId,
    cursorGaps: bundle.cursorAudit?.gapRanges ?? [],
    conflictedLogIds: (bundle.conflicts || []).map(item => item.logId),
    coverageStartLogId: 0,
    terminalLogId: bundle.cursorAudit?.terminalCursor ?? null,
    source: 'R247_resolved_capture_logs_R430_event_tick_linked'
  });
  return { ...bundle, tickLedger, turnCycleLedger };
}

function buildCaptureObservationTurnCycleLedgerSetResearch439(matchInputs, { archiveSha256 = null } = {}) {
  if (!Array.isArray(matchInputs)) fail('R439_MATCH_INPUTS_REQUIRED', 'matchInputs must be an array of {matchId, records} entries');
  const matches = {};
  const rejectedMatches = [];
  const seen = new Set();
  for (let inputIndex = 0; inputIndex < matchInputs.length; inputIndex += 1) {
    const input = matchInputs[inputIndex];
    const matchId = input?.matchId == null ? null : String(input.matchId);
    if (!matchId || !Array.isArray(input.records)) {
      rejectedMatches.push({ matchId, reason: 'match_id_or_records_missing' });
      continue;
    }
    if (seen.has(matchId)) {
      rejectedMatches.push({ matchId, reason: 'duplicate_match_input' });
      continue;
    }
    seen.add(matchId);
    try {
      const bundle = buildCaptureObservationTurnCycleBundleResearch439(input.records, {
        matchId,
        ...(archiveSha256 ? { archiveSha256 } : {})
      });
      matches[matchId] = {
        tickLedger: bundle.tickLedger,
        turnCycleLedger: bundle.turnCycleLedger,
        manifest: bundle.manifest,
        cursorAudit: bundle.cursorAudit,
        conflicts: bundle.conflicts
      };
    } catch (error) {
      rejectedMatches.push({
        matchId,
        reason: 'match_rejected_without_affecting_siblings',
        error: { code: error?.code || null, message: String(error?.message || error) }
      });
    }
  }
  const ledgers = Object.values(matches).map(item => item.turnCycleLedger);
  const aggregate = ledgers.reduce((total, ledger) => {
    const countKeys = [
      'observedOwnerTurnMarkers', 'ownerTurnsWithResolvedActor', 'ownerTurnsWithAction',
      'ownerTurnsWithExplicitSkip', 'timeoutMarkers', 'noActionObserved', 'unassignedEvents',
      'repeatedObservedOrderCycles', 'executedActionTicks'
    ];
    for (let keyIndex = 0; keyIndex < countKeys.length; keyIndex += 1) {
      const key = countKeys[keyIndex];
      total[key] += Number(ledger.counts[key] || 0);
    }
    total.actorSkillMembershipsSummedPerMatch += Number(ledger.counts.distinctActorSkillMemberships || 0);
    total.actorHypothesisOccurrencesSummedPerMatch += Number(ledger.counts.actorsWithRepeatedSequenceHypothesis || 0);
    total.matchesWithObservedOrderCycles += Number(ledger.counts.repeatedObservedOrderCycles > 0);
    total.matchesWithCursorGaps += Number((ledger.cursorGaps || []).length > 0);
    return total;
  }, {
    observedOwnerTurnMarkers: 0, ownerTurnsWithResolvedActor: 0, ownerTurnsWithAction: 0,
    ownerTurnsWithExplicitSkip: 0, timeoutMarkers: 0, noActionObserved: 0, unassignedEvents: 0,
    repeatedObservedOrderCycles: 0, executedActionTicks: 0,
    actorSkillMembershipsSummedPerMatch: 0, actorHypothesisOccurrencesSummedPerMatch: 0,
    matchesWithObservedOrderCycles: 0, matchesWithCursorGaps: 0
  });
  return {
    schema: 'veyra.capture_turn_cycle_ledger_set.r439.v1',
    archiveSha256,
    matches,
    rejectedMatches,
    counts: {
      inputMatches: matchInputs.length,
      acceptedMatches: Object.keys(matches).length,
      rejectedMatches: rejectedMatches.length,
      ...aggregate
    },
    qualification: {
      observationOnly: true,
      configuredOpponentRotationEstablished: false,
      serverLegalActionsEstablished: false,
      trainingEligible: false,
      strategicMoveEloEligible: false,
      winProbabilityEligible: false,
      realMatchQualified: false
    }
  };
}

function createLiveTurnCycleObservationLedgerResearch439({ matchId } = {}) {
  if (matchId == null || String(matchId).trim() === '') fail('R439_LIVE_MATCH_ID_REQUIRED', 'live cycle ledger requires a matchId');
  const expectedMatchId = String(matchId);
  let lastLogId = null;
  let coverageStartLogId = null;
  let rosterEntries = [];
  const rowsByLogId = new Map();
  const batches = [];

  function ingest(batch, { roster = null, payload = null } = {}) {
    if (!isRecord(batch) || String(batch.matchId) !== expectedMatchId || !isRecord(batch.cursor) || !Array.isArray(batch.logRows)) {
      fail('R439_LIVE_BATCH_INVALID', 'live cycle ingestion requires a matching R246 batch with cursor and logRows', { expectedMatchId });
    }
    const cursor = batch.cursor;
    if (cursor.status !== 'contiguous_response_batch_only' || cursor.assessed !== true) {
      fail('R439_LIVE_CURSOR_GAP', 'gapped or unassessed batches cannot extend the live owner-turn/cycle ledger', { cursor: clone(cursor) });
    }
    const sinceLogId = Number(cursor.sinceLogId);
    const batchLastLogId = Number(cursor.lastLogId);
    if (!Number.isSafeInteger(sinceLogId) || sinceLogId < 0 || !Number.isSafeInteger(batchLastLogId) || batchLastLogId < sinceLogId) {
      fail('R439_LIVE_CURSOR_INVALID', 'live cycle batch cursor values must be valid nonnegative integers', { cursor: clone(cursor) });
    }
    const rows = batch.logRows.map(row => ({
      logId: Number(row.logId),
      content: row.content == null ? '' : String(row.content),
      kind: row.kind,
      rawDetails: clone(row.rawDetails),
      datetime: row.datetime ?? null
    }));
    const ids = rows.map(row => row.logId);
    if (ids.some((id, index) => !Number.isSafeInteger(id) || id <= sinceLogId || id > batchLastLogId || (index > 0 && id <= ids[index - 1]))) {
      fail('R439_LIVE_LOG_ORDER_INVALID', 'live log rows must be strictly ordered inside the R246 cursor window');
    }
    const signature = JSON.stringify({ sinceLogId, batchLastLogId, rows });
    if (lastLogId != null && sinceLogId !== lastLogId) {
      const replay = batches.find(item => item.sinceLogId === sinceLogId && item.lastLogId === batchLastLogId && item.signature === signature);
      if (replay) return { status: 'exact_replay_idempotent', accepted: true, snapshot: snapshot() };
      fail('R439_LIVE_CURSOR_CHAIN_MISMATCH', 'new live cycle batch must start at the accepted high-water cursor', {
        expectedSinceLogId: lastLogId, suppliedSinceLogId: sinceLogId
      });
    }
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      const prior = rowsByLogId.get(row.logId);
      if (prior && JSON.stringify(prior) !== JSON.stringify(row)) {
        fail('R439_LIVE_ROW_CONFLICT', 'previously observed log row changed', { logId: row.logId });
      }
    }
    const derivedRoster = Array.isArray(roster) ? roster : (payload ? rosterEntriesFromLive(payload) : rosterEntries);
    const nextRoster = derivedRoster;
    const cleanRoster = nextRoster.map(item => ({
      unitKey: item.unitKey == null ? null : String(item.unitKey),
      side: item.side == null ? null : String(item.side),
      slot: item.slot ?? null,
      name: item.name == null ? null : String(item.name)
    })).filter(item => item.unitKey);
    if (rosterEntries.length && cleanRoster.length) {
      const priorKeys = setFromArray(rosterEntries.map(item => item.unitKey));
      const nextKeys = setFromArray(cleanRoster.map(item => item.unitKey));
      let rosterChanged = priorKeys.size !== nextKeys.size;
      const priorKeyValues = valuesFromSet(priorKeys);
      for (let keyIndex = 0; !rosterChanged && keyIndex < priorKeyValues.length; keyIndex += 1) {
        if (!nextKeys.has(priorKeyValues[keyIndex])) rosterChanged = true;
      }
      if (rosterChanged) {
        fail('R439_LIVE_ROSTER_CHANGED', 'same-match roster identity changed during live observation');
      }
    }
    // Commit only after all cursor, row and roster checks have completed.
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      rowsByLogId.set(row.logId, row);
    }
    if (cleanRoster.length) rosterEntries = cleanRoster;
    if (coverageStartLogId == null) coverageStartLogId = sinceLogId;
    lastLogId = batchLastLogId;
    batches.push({ sinceLogId, lastLogId: batchLastLogId, observedLogIds: ids, signature });
    return {
      status: 'accepted',
      accepted: true,
      snapshot: snapshot(),
      batch: { sinceLogId, lastLogId: batchLastLogId, observedLogCount: rows.length }
    };
  }

  function snapshot() {
    const orderedRows = valuesFromMap(rowsByLogId).sort((a, b) => a.logId - b.logId);
    const ledger = buildTurnCycleLedgerFromRowsResearch439(orderedRows, rosterEntries, {
      matchId: expectedMatchId,
      coverageStartLogId,
      terminalLogId: lastLogId,
      source: 'R249_same_response_state_transport_R246_cursor_ledger'
    });
    return {
      ...ledger,
      batchCount: batches.length,
      acceptedHighWaterLogId: lastLogId,
      historyBeginsAtLogZero: coverageStartLogId === 0,
      fullMatchHistoryCertified: false,
      extraNetworkRequests: 0
    };
  }

  return Object.freeze({
    ingest,
    snapshot,
    reset() {
      lastLogId = null;
      coverageStartLogId = null;
      rosterEntries = [];
      rowsByLogId.clear();
      batches.length = 0;
      return { matchId: expectedMatchId, reset: true };
    }
  });
}

module.exports = {
  buildTurnCycleLedgerFromRowsResearch439,
  buildCaptureTurnCycleLedgerResearch439,
  buildCaptureObservationTurnCycleBundleResearch439,
  buildCaptureObservationTurnCycleLedgerSetResearch439,
  createLiveTurnCycleObservationLedgerResearch439
};

