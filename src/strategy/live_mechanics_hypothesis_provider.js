'use strict';

const PartyApHypothesis = __require('src/strategy/party_ap_reapplication_hypothesis_provider.js');
const Effects = __require('src/core/effects.js');

function liveRef(matchId, logId) {
  return `live-response:${String(matchId)}:log:${String(logId)}`;
}

function liveRosterRef(matchId, turnNo) {
  return `live-response:${String(matchId)}:turn:${String(turnNo)}:roster`;
}

const SESSION_RETAINED_AEGIS_ROWS = new WeakSet();

function readOwnNonemptyText(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, field);
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || typeof descriptor.value !== 'string' || !descriptor.value.trim()) return null;
    return descriptor.value;
  } catch (_) {
    return null;
  }
}

function resolveAegisInterventionRow(row, cursor, sourceLogById, nativeByBattleKey, unitsById) {
  if (!row || typeof row !== 'object' || row.skill?.name !== 'Aegis Intervention') {
    return { recognized: false };
  }
  const invalid = () => ({ recognized: true, valid: false });
  const retained = SESSION_RETAINED_AEGIS_ROWS.has(row);
  const logId = row.logId;
  if (!Number.isSafeInteger(logId) || logId < 1) return invalid();
  if (!retained) {
    if (logId <= cursor.sinceLogId || logId > cursor.lastLogId) return invalid();
    const sourceLog = sourceLogById.get(logId);
    if (!sourceLog || sourceLog.kind !== 'support'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true) return invalid();
  }

  const actorKey = readObservationUnitKey(row.actor);
  const targetKey = readObservationUnitKey(row.target);
  const actorSide = readOwnNonemptyText(row.actor, 'side');
  const targetSide = readOwnNonemptyText(row.target, 'side');
  if (typeof actorKey !== 'string' || !actorKey.trim()
      || typeof targetKey !== 'string' || !targetKey.trim()
      || !['ally', 'enemy'].includes(actorSide)
      || !['ally', 'enemy'].includes(targetSide)
      || actorSide !== targetSide) return invalid();

  const protectorId = nativeByBattleKey.get(actorKey);
  const recipientId = nativeByBattleKey.get(targetKey);
  if (!protectorId || !recipientId || protectorId === recipientId) return invalid();
  const protector = unitsById.get(protectorId);
  const recipient = unitsById.get(recipientId);
  const protectorSide = readOwnNonemptyText(protector, 'side');
  const recipientSide = readOwnNonemptyText(recipient, 'side');
  if (!protector || !recipient
      || protectorSide !== actorSide || recipientSide !== targetSide
      || protector.alive !== true || recipient.alive !== true
      || !Number.isFinite(Number(protector.hp)) || !(Number(protector.hp) > 0)
      || !Number.isFinite(Number(recipient.hp)) || !(Number(recipient.hp) > 0)) return invalid();

  return { recognized: true, valid: true, logId, protectorId, recipientId, protector, recipient };
}

const PARTY_AP_BASELINE_SOURCE_PATHS = Object.freeze([
  'currentRoster.sameSideLivingRecipients[*].id',
  'currentRoster.sameSideLivingRecipients[*].side',
  'currentRoster.sameSideLivingRecipients[*].alive',
  'currentRoster.sameSideLivingRecipients[*].hp',
  'currentRoster.sameSideLivingRecipients[*].armorPenBuff',
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenBuff',
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenTurns',
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenApplierId',
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenSkipNextOwnerEnd'
]);

const PROJECTED_SOURCE_FIELD_STATES = new Set([
  'absent', 'undefined', 'null', 'empty_string', 'nonempty_string',
  'non_finite_number', 'number_zero', 'number_positive', 'number_negative',
  'boolean_true', 'boolean_false', 'empty_array', 'nonempty_array',
  'empty_object', 'nonempty_object', 'malformed_type', 'accessor', 'inherited'
]);

function inspectProjectedOwnField(unit, field) {
  try {
    const valueDescriptor = Object.getOwnPropertyDescriptor(unit, field);
    if (valueDescriptor && !Object.prototype.hasOwnProperty.call(valueDescriptor, 'value')) {
      return { valid: false, present: true, value: undefined };
    }
    const stateMapDescriptor = Object.getOwnPropertyDescriptor(unit, 'sourceFieldStates');
    if (!stateMapDescriptor
        || !Object.prototype.hasOwnProperty.call(stateMapDescriptor, 'value')) {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const stateMap = stateMapDescriptor.value;
    if (!stateMap || typeof stateMap !== 'object' || Array.isArray(stateMap)) {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const stateDescriptor = Object.getOwnPropertyDescriptor(stateMap, field);
    if (!stateDescriptor
        || !Object.prototype.hasOwnProperty.call(stateDescriptor, 'value')
        || typeof stateDescriptor.value !== 'string'
        || !PROJECTED_SOURCE_FIELD_STATES.has(stateDescriptor.value)) {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const sourceState = stateDescriptor.value;
    if (sourceState === 'accessor' || sourceState === 'inherited') {
      return { valid: false, present: Boolean(valueDescriptor), value: valueDescriptor?.value };
    }
    const present = Boolean(valueDescriptor);
    if ((sourceState === 'absent') === present) {
      // A source "absent" state with a projected own value, or a source-present
      // state without its safely captured own data value, is inconsistent.
      return { valid: false, present, value: valueDescriptor?.value };
    }
    return { valid: true, present, value: valueDescriptor?.value };
  } catch (_) {
    // Proxies or reflection failures are not evidence that a field was absent.
    return { valid: false, present: false, value: undefined };
  }
}

function readObservationUnitKey(participant) {
  if (!participant || typeof participant !== 'object' || Array.isArray(participant)) return null;
  try {
    const primary = Object.getOwnPropertyDescriptor(participant, 'unitKey');
    const legacy = Object.getOwnPropertyDescriptor(participant, 'key');
    for (const descriptor of [primary, legacy]) {
      if (descriptor && !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return null;
      if (descriptor && descriptor.value != null
          && (typeof descriptor.value !== 'string' || !descriptor.value.trim())) return null;
    }
    if (primary?.value != null && legacy?.value != null && primary.value !== legacy.value) return null;
    return primary?.value ?? legacy?.value ?? null;
  } catch (_) {
    return null;
  }
}

function cloneOwnDataGraph(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  let descriptors;
  let prototype;
  try {
    // Descriptor enumeration never invokes getters. Accessor properties are
    // intentionally omitted from the scenario baseline after their source
    // presence has already been classified by inspectProjectedOwnField().
    descriptors = Object.getOwnPropertyDescriptors(value);
    prototype = Object.getPrototypeOf(value);
  } catch (_) {
    throw new TypeError('live hypothesis baseline contains an uninspectable object');
  }
  if (Array.isArray(value)) {
    const lengthDescriptor = descriptors.length;
    if (!lengthDescriptor || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
        || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0) {
      throw new TypeError('live hypothesis baseline contains an invalid array length');
    }
    const copy = new Array(lengthDescriptor.value);
    seen.set(value, copy);
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) continue;
      copy[index] = cloneOwnDataGraph(descriptor.value, seen);
    }
    return copy;
  }
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError('live hypothesis baseline contains a non-plain object');
  }
  const copy = prototype === null ? Object.create(null) : {};
  seen.set(value, copy);
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (!descriptor.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) continue;
    Object.defineProperty(copy, key, {
      value: cloneOwnDataGraph(descriptor.value, seen),
      enumerable: true,
      writable: true,
      configurable: true
    });
  }
  return copy;
}

function readProjectedCombatClass(unit) {
  if (!unit || typeof unit !== 'object' || Array.isArray(unit)) return null;
  for (const field of ['advanced_class_name', 'advancedClassName', 'class', 'role']) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(unit, field);
    } catch (_) {
      return null;
    }
    if (!descriptor) continue;
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) return null;
    if (descriptor.value == null || descriptor.value === '') continue;
    return typeof descriptor.value === 'string' && descriptor.value.trim()
      ? descriptor.value : null;
  }
  return null;
}

function buildLiveMechanicsHypothesisSet({
  matchId, turnNo, actorId, currentRoster, nativeIdToBattleKey, eventEvidence, decisionModule
} = {}) {
  if (matchId == null || !Number.isSafeInteger(Number(matchId)) || Number(matchId) < 1) {
    throw new TypeError('live hypothesis provider requires the pinned positive match id');
  }
  if (!Number.isSafeInteger(Number(turnNo)) || Number(turnNo) < 0) {
    throw new TypeError('live hypothesis provider requires the current turn number');
  }
  if (typeof actorId !== 'string' || !actorId.trim()) {
    throw new TypeError('live hypothesis provider requires the bound current actor id');
  }
  if (!Array.isArray(currentRoster) || currentRoster.length === 0
      || !nativeIdToBattleKey || typeof nativeIdToBattleKey !== 'object'
      || !eventEvidence || typeof eventEvidence !== 'object') {
    throw new TypeError('live hypothesis provider requires the current roster, native/page mapping and same-response event evidence');
  }
  if (eventEvidence.cursor?.status !== 'contiguous_response_batch_only'
      || !Number.isSafeInteger(eventEvidence.cursor.sinceLogId)
      || !Number.isSafeInteger(eventEvidence.cursor.lastLogId)
      || eventEvidence.cursor.sinceLogId > eventEvidence.cursor.lastLogId
      || String(eventEvidence.matchId) !== String(matchId)
      || Number(eventEvidence.turnNo) !== Number(turnNo)
      || !Array.isArray(eventEvidence.logRows)
      || !Array.isArray(eventEvidence.supportObservations)
      || (eventEvidence.effectObservations != null
        && !Array.isArray(eventEvidence.effectObservations))
      || (eventEvidence.attackObservations != null
        && !Array.isArray(eventEvidence.attackObservations))) return null;

  const nativeByBattleKey = new Map();
  for (const [nativeId, battleKeyValue] of Object.entries(nativeIdToBattleKey)) {
    const battleKey = String(battleKeyValue ?? '');
    if (!nativeId || !battleKey || nativeByBattleKey.has(battleKey)
        || [...nativeByBattleKey.values()].includes(String(nativeId))) {
      throw new TypeError('live hypothesis provider requires a one-to-one native id / page battle-key map');
    }
    nativeByBattleKey.set(battleKey, String(nativeId));
  }
  const unitsById = new Map(currentRoster.map(unit => [String(unit?.id ?? ''), unit]));
  const sourceLogById = new Map(eventEvidence.logRows.map(row => [row?.logId, row]));
  const latestAegisByRecipient = new Map();
  const sourcePresentActiveAegisEvidenceRefs = new Set();

  // R246 same-response support rows bind actor, target, skill and log cursor.
  // Use only the maintained Aegis mechanic with an explicit Engine state
  // contract; do not invent arbitrary effect objects from untyped page fields.

  const seenAegisLogIds = new Set();
  for (const row of eventEvidence.supportObservations) {
    const resolved = resolveAegisInterventionRow(
      row, eventEvidence.cursor, sourceLogById, nativeByBattleKey, unitsById);
    if (!resolved.recognized) continue;
    // A recognized Aegis row is part of the same response contract. An
    // incomplete identity, duplicate cursor or unmappable participant
    // invalidates the full set; it cannot be silently skipped while other
    // rows generate a partial Aegis/Party AP scenario product.
    if (!resolved.valid || seenAegisLogIds.has(resolved.logId)) return null;
    seenAegisLogIds.add(resolved.logId);
    const { logId, protectorId, recipientId, protector, recipient } = resolved;

    // An explicitly present ledger, including [], is source state and is never
    // overwritten. Validate it with the maintained Engine contract; an active
    // matching protector relation still supports the independent overkill
    // allocation alternatives even though no duration hypothesis is needed.
    if (Object.prototype.hasOwnProperty.call(recipient, 'aegisProtections')) {
      let links;
      try {
        links = Effects.validateAegisProtectionState(recipient);
      } catch (_) {
        // A malformed source-present ledger is not a basis for any hypothesis.
        return null;
      }
      if (links.some(link => String(link.protectorId) === protectorId
          && link.actionsRemaining > 0)) {
        sourcePresentActiveAegisEvidenceRefs.add(liveRef(matchId, logId));
      }
      continue;
    }
    const prior = latestAegisByRecipient.get(recipientId);
    // The Engine permits refresh only for the same protector/recipient pair.
    // A different protector on an unresolved recipient has no established
    // replacement priority; never let a later row erase the earlier relation.
    if (prior && prior.protectorId !== protectorId) return null;
    if (!prior || logId > prior.logId) {
      latestAegisByRecipient.set(recipientId, {
        logId,
        protectorId,
        recipientId,
        skillName: 'Aegis Intervention',
        observedProtectorActions: Number.isSafeInteger(row.observedProtectorActions)
          ? Math.max(0, row.observedProtectorActions) : 0
      });
    }
  }

  const aegisHypothesisGroups = [...latestAegisByRecipient.values()]
    .sort((a, b) => a.logId - b.logId)
    .map(row => {
      const evidenceRef = liveRef(matchId, row.logId);
      const observedActions = row.observedProtectorActions || 0;
      const isExtendedDuration = actionsRemaining => actionsRemaining > 1
        || (observedActions > 0 && actionsRemaining > 0);
      const link = actionsRemaining => [{
        protectorId: row.protectorId,
        actionsRemaining,
        // A two-action link is legal only under the Engine's explicit
        // Sacred Oath extension flag. If one protector action was already
        // observed, a one-action remainder can still be the extended world.
        sacredOathExtended: isExtendedDuration(actionsRemaining),
        source: row.skillName
      }];
      const remaining = [...new Set([
        0,
        Math.max(0, 1 - observedActions),
        Math.max(0, 2 - observedActions)
      ])];
      const options = remaining.map(actionsRemaining => ({
        id: actionsRemaining === 0 ? 'no-active-protection-at-current-cursor'
          : 'protector-action-duration-' + actionsRemaining,
        assumption: actionsRemaining === 0
          ? 'The logged intervention has expired or is no longer active at the current state cursor.'
          : isExtendedDuration(actionsRemaining)
            ? 'Simulator alternative: an unobserved Sacred Oath extension may have granted two protector-owned actions; after '
              + observedActions + ' observed protector action(s), ' + actionsRemaining
              + ' may remain. Extension eligibility and state are not established.'
            : 'The logged actor may protect the logged recipient for ' + actionsRemaining
              + ' further observed protector-owned action(s); unobserved events may shorten this window.',
        evidenceClass: isExtendedDuration(actionsRemaining)
          ? 'simulator_assumption'
          : actionsRemaining === 1 ? 'cross_source_inference' : 'simulator_assumption',
        confidenceBand: 'unrated',
        evidenceRefs: [evidenceRef],
        patches: [{
          unitId: row.recipientId,
          path: ['aegisProtections'],
          op: 'set',
          value: actionsRemaining === 0 ? [] : link(actionsRemaining)
        }]
      }));
      if (options.length < 2) return null;
      return {
        id: 'aegis-recipient-' + row.recipientId + '-' + row.logId,
        rationale: 'A same-response or retained match-scoped Aegis actor/target log is known. The Engine roster still lacks an observed recipient protection ledger; candidate duration alternatives are reduced only by subsequent actor-bound action logs and remain hypotheses.',
        evidenceRefs: [evidenceRef],
        options
      };
    })
    .filter(Boolean);

  // Redirect/overkill allocation has no source-backed rule. Keep the two
  // explicit allocation alternatives in the same live Engine hypothesis path
  // as the observed recipient relation; they are simulator assumptions only.
  const aegisOverkillEvidenceRefs = [...new Set([
    ...aegisHypothesisGroups.flatMap(group => group.evidenceRefs),
    ...sourcePresentActiveAegisEvidenceRefs
  ])].sort();
  const aegisOverkillPolicyGroups = aegisOverkillEvidenceRefs.length === 0 ? [] : [{
    id: 'aegis-redirect-overkill-allocation',
    rationale: 'The maintained Engine preserves the incoming 50/50 floor/remainder split and rejects when either participant share exceeds available HP. No source evidence selects cap versus overflow redistribution; both are explicit simulator-only alternatives and carry no probability.',
    evidenceRefs: aegisOverkillEvidenceRefs,
    options: [
      {
        id: 'cap_each_participant_at_available_hp',
        assumption: 'Simulator assumption: retain each initial half-share and cap that participant at available HP; damage in excess of both participants’ capacities is discarded.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: aegisOverkillEvidenceRefs,
        patches: [],
        engineAssumptions: { aegisOverkillPolicy: 'cap_at_each_participant_hp' }
      },
      {
        id: 'redistribute_overflow_to_other_participant',
        assumption: 'Simulator assumption: retain the initial half-share, then transfer only a participant’s excess share to the other participant; any amount beyond both participants’ remaining HP is discarded.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: aegisOverkillEvidenceRefs,
        patches: [],
        engineAssumptions: { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' }
      }
    ]
  }];

  // R246 status observations describe an application or refresh. The maintained
  // Engine preserves the larger existing clock for both Poison and Bleed, so
  // event duration is not a bound on current remaining state. Keep such rows
  // visible as unmodeled mechanics instead of inventing a finite clock range.
  const unmodeledByMechanicRecipient = new Map();
  function recordUnmodeledMechanic(mechanic, recipientId, logId, rationale,
    sourceActorId = null, disposition = 'unbounded_application_or_refresh_clock') {
    const key = mechanic + ':' + recipientId + ':' + (sourceActorId ?? '') + ':' + disposition;
    let unmodeled = unmodeledByMechanicRecipient.get(key);
    if (!unmodeled) {
      unmodeled = {
        mechanic,
        recipientId,
        ...(sourceActorId == null ? {} : { sourceActorId }),
        disposition,
        rationale,
        eventLogIds: [],
        evidenceRefs: []
      };
      unmodeledByMechanicRecipient.set(key, unmodeled);
    }
    if (!unmodeled.eventLogIds.includes(logId)) unmodeled.eventLogIds.push(logId);
    const evidenceRef = liveRef(matchId, logId);
    if (!unmodeled.evidenceRefs.includes(evidenceRef)) unmodeled.evidenceRefs.push(evidenceRef);
    return true;
  }
  for (const row of eventEvidence.effectObservations || []) {
    const effectSource = row?.effectSource;
    const durationSource = row?.durationFullTurnsSource;
    const sourceLog = row && Number.isSafeInteger(row.logId)
      ? sourceLogById.get(row.logId) : null;
    const potentialStatusEffectRow = row
      && row.source === 'pvp_battle_state.php'
      && ['passive', 'status'].includes(row.kind)
      && row.temporalScope === 'event_application_or_refresh_requires_lifecycle_reducer'
      && Number.isSafeInteger(row.matchId) && row.matchId === Number(matchId)
      && Number.isSafeInteger(row.logId)
      && row.logId > eventEvidence.cursor.sinceLogId
      && row.logId <= eventEvidence.cursor.lastLogId
      && (row.effect === 'Poison' || row.effect === 'Bleed' || row.effect === 'Burn'
        || row.effect === 'Judgment Seal'
        || effectSource?.status === 'ambiguous_multiple_fields');
    if (potentialStatusEffectRow) {
      const actorId = typeof row.actor?.key === 'string'
        ? nativeByBattleKey.get(row.actor.key) : null;
      const recipientId = typeof row.target?.key === 'string'
        ? nativeByBattleKey.get(row.target.key) : null;
      const actor = actorId ? unitsById.get(actorId) : null;
      const recipient = recipientId ? unitsById.get(recipientId) : null;
      if (!sourceLog || sourceLog.kind !== row.kind
          || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
          || !actor || !recipient
          || row.actor.side !== actor.side || row.target.side !== recipient.side) {
        return null;
      }
    }
    if (!row || !sourceLog
        || sourceLog.kind !== row.kind || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
        || row.source !== 'pvp_battle_state.php'
        || !['passive', 'status'].includes(row.kind)
        || row.temporalScope !== 'event_application_or_refresh_requires_lifecycle_reducer'
        || !Number.isSafeInteger(row.matchId) || row.matchId !== Number(matchId)
        || !Number.isSafeInteger(row.logId)
        || row.logId <= eventEvidence.cursor.sinceLogId
        || row.logId > eventEvidence.cursor.lastLogId
        || typeof row.actor?.key !== 'string' || !row.actor.key.trim()
        || !['ally', 'enemy'].includes(row.actor.side)
        || typeof row.target?.key !== 'string' || !row.target.key.trim()
        || !['ally', 'enemy'].includes(row.target.side)) continue;

    // The source projection intentionally omits ambiguous raw aliases. If a
    // row could be either Poison or Bleed, fail closed rather than classifying
    // it as an unrelated status and scoring a partial response.
    if (effectSource?.status === 'ambiguous_multiple_fields') return null;
    if (row.effect === 'Judgment Seal') {
      if (effectSource?.status !== 'single_field'
          || !['effect', 'curse', 'status'].includes(effectSource.field)
          || effectSource.fieldState !== 'nonempty_string'
          || durationSource?.status !== 'single_field'
          || !['duration_full_turns', 'duration_turns'].includes(durationSource.field)
          || durationSource.fieldState !== 'number_positive'
          || !Number.isSafeInteger(row.durationFullTurns)
          || row.durationFullTurns < 1) return null;
      const sourceActorId = nativeByBattleKey.get(row.actor.key);
      const recipientId = nativeByBattleKey.get(row.target.key);
      const sourceActor = sourceActorId ? unitsById.get(sourceActorId) : null;
      const recipient = recipientId ? unitsById.get(recipientId) : null;
      if (!sourceActor || !recipient
          || row.actor.side !== sourceActor.side
          || row.target.side !== recipient.side) return null;
      recordUnmodeledMechanic('Judgment Seal', recipientId, row.logId,
        'A same-response status event identifies a Judgment Seal candidate application and binds source actor, recipient, log cursor, and positive event-duration provenance. The event duration is not a remaining clock and does not prove the damage_taken modifier landed. The source-owned clock and applier-death expiry remain unresolved; no finite state patch or candidate is emitted.',
        sourceActorId, 'application_and_source_owned_clock_unresolved');
      continue;
    }
    if (row.effect !== 'Poison' && row.effect !== 'Bleed' && row.effect !== 'Burn') continue;
    if (effectSource?.status !== 'single_field'
        || !['effect', 'curse', 'status'].includes(effectSource.field)
        || effectSource.fieldState !== 'nonempty_string') {
      return null;
    }
    if (durationSource?.status !== 'single_field'
        || !['duration_full_turns', 'duration_turns'].includes(durationSource.field)
        || durationSource.fieldState !== 'number_positive'
        || !Number.isSafeInteger(row.durationFullTurns)
        || row.durationFullTurns < 1) {
      return null;
    }
    const actorKey = readObservationUnitKey(row.actor);
    const targetKey = readObservationUnitKey(row.target);
    const actorId = nativeByBattleKey.get(actorKey);
    const recipientId = nativeByBattleKey.get(targetKey);
    const actor = actorId ? unitsById.get(actorId) : null;
    const recipient = recipientId ? unitsById.get(recipientId) : null;
    if (!actor || !recipient || row.actor.side !== actor.side || row.target.side !== recipient.side) {
      return null;
    }

    if (row.effect === 'Burn') {
      // The maintained R244 browser roster bridge does not bind Burn's full
      // clock/latch tuple (burnTurns, burnDamagePenaltyActive,
      // burnActionPending). Burn refresh preserves max(existing, applied)
      // duration, so this event cannot bound the prior clock or latch state.
      // Preserve the actor/recipient/cursor-bound event as unmodeled evidence;
      // do not manufacture a finite Burn world from its application duration.
      recordUnmodeledMechanic('Burn', recipientId, row.logId,
        'The Engine applies Burn with max(existing burnTurns, applied duration) and updates burnDamagePenaltyActive/burnActionPending together. The current R244 response projection does not bind all three Burn state fields, so this application/refresh cannot bound the prior clock or latch state; no finite counterfactual range is emitted.');
      continue;
    }

    let currentStatusStateKnown = false;
    if (row.effect === 'Poison') {
      const turns = inspectProjectedOwnField(recipient, 'poisonTurns');
      const poisoned = inspectProjectedOwnField(recipient, 'poisoned');
      const invalidPoisonState = !turns.valid || !poisoned.valid
        || (turns.present && (!Number.isSafeInteger(turns.value) || turns.value < 0))
        || (poisoned.present && typeof poisoned.value !== 'boolean')
        || (turns.present && poisoned.present
          && ((turns.value > 0) !== poisoned.value));
      if (invalidPoisonState) {
        recordUnmodeledMechanic('Poison', recipientId, row.logId,
          'The current same-response Poison turns/flag projection is malformed or internally inconsistent. This event cannot be used to create duration alternatives or overwrite current state; retain it as unmodeled event evidence.',
          null, 'current_roster_status_state_invalid');
        continue;
      }
      // The legacy boolean can establish inactive state, but "true" does not
      // identify the remaining clock and therefore cannot bound the worlds.
      currentStatusStateKnown = turns.present || (poisoned.present && poisoned.value === false);
    } else {
      const stacks = inspectProjectedOwnField(recipient, 'bleedStacks');
      const turns = inspectProjectedOwnField(recipient, 'bleedTurns');
      const invalidBleedState = !stacks.valid || !turns.valid
        || (stacks.present && (!Number.isInteger(stacks.value)
          || stacks.value < 0 || stacks.value > 3))
        || (turns.present && (!Number.isSafeInteger(turns.value) || turns.value < 0))
        || (stacks.present && turns.present
          && ((stacks.value === 0) !== (turns.value === 0)));
      if (invalidBleedState) {
        recordUnmodeledMechanic('Bleed', recipientId, row.logId,
          'The current same-response Bleed stack/turn projection is malformed or internally inconsistent. This event cannot be used to create paired state alternatives or overwrite current state; retain it as unmodeled event evidence.',
          null, 'current_roster_status_state_invalid');
        continue;
      }
      // Bleed's stack count and owner-turn counter are one atomic Engine
      // state. A partial source projection cannot be patched or scored as if
      // the missing partner were known.
      currentStatusStateKnown = stacks.present && turns.present;
    }
    if (currentStatusStateKnown) continue;

    recordUnmodeledMechanic(row.effect, recipientId, row.logId,
      row.effect === 'Poison'
        ? 'The Engine applies Poison with max(existing poisonTurns, applied duration). This observation may be a refresh, so its event duration cannot bound a previously longer remaining clock; no finite counterfactual range is emitted.'
        : 'The Engine applies Bleed with max(existing bleedTurns, applied duration) while incrementing stacks. This observation may be a refresh, so its event duration cannot bound a previously longer remaining clock; no finite paired state is emitted.');
  }
  // Runic Momentum is a Magic Knight passive and Runebound Slash is a
  // skill rider. An attack row identifies only a candidate event: it does
  // not prove a connected outcome, full Runic Energy consumption, shield
  // grant, or the unresolved recipient-owner-turn residual clock.
  for (const row of eventEvidence.attackObservations || []) {
    const skillName = row?.skill?.name;
    const actorKey = readObservationUnitKey(row?.actor);
    const actorId = actorKey ? nativeByBattleKey.get(actorKey) : null;
    const actor = actorId ? unitsById.get(actorId) : null;
    const combatClass = actor ? readProjectedCombatClass(actor) : null;
    const runicMomentumCandidate = combatClass === 'Magic Knight';
    const runeboundSlashCandidate = skillName === 'Runebound Slash'
      && combatClass === 'Magic Knight';
    const runeboundClassUnresolved = skillName === 'Runebound Slash' && combatClass === null;
    if (!runicMomentumCandidate && !runeboundSlashCandidate && !runeboundClassUnresolved) continue;

    const sourceLog = Number.isSafeInteger(row?.logId)
      ? sourceLogById.get(row.logId) : null;
    const targetKey = readObservationUnitKey(row?.target);
    const recipientId = actorId;
    const targetId = targetKey ? nativeByBattleKey.get(targetKey) : null;
    const target = targetId ? unitsById.get(targetId) : null;
    if (!sourceLog || sourceLog.kind !== 'attack'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
        || row.source !== 'pvp_battle_state.php'
        || row.observationKind !== 'attack_exchange_formula_snapshot'
        || row.temporalScope !== 'this_exchange_only'
        || row.matchId !== Number(matchId)
        || !Number.isSafeInteger(row.logId)
        || row.logId <= eventEvidence.cursor.sinceLogId
        || row.logId > eventEvidence.cursor.lastLogId
        || !Array.isArray(row.formulaFieldsPresent)
        || typeof skillName !== 'string' || !skillName.trim()
        || !actor || !target || !recipientId || !targetId || recipientId === targetId
        || !['ally', 'enemy'].includes(row.actor?.side)
        || !['ally', 'enemy'].includes(row.target?.side)
        || row.actor.side !== actor.side || row.target.side !== target.side
        || actor.side === target.side) return null;

    if (runicMomentumCandidate) {
      recordUnmodeledMechanic('Runic Momentum', recipientId, row.logId,
        'A same-response attack exchange is bound to a Magic Knight, but this attack row does not prove that Runic Energy was full and consumed before the action, that the hit connected under the passive trigger rule, or that a shield was granted. Even an applied residual has unresolved recipient-owner-turn expiry; no shield layer, amount or clock is patched.',
        recipientId, 'trigger_and_recipient_owner_turn_expiry_unresolved');
    }
    if (runeboundSlashCandidate || runeboundClassUnresolved) {
      recordUnmodeledMechanic('Runebound Slash', recipientId, row.logId,
        'A same-response Runebound Slash attack row is only a candidate application event. The source projection does not prove Magic Knight eligibility, a connected outcome or that the 25% rider was applied, and the residual recipient-owner-turn expiry is unresolved; no shield layer, amount or clock is patched.',
        recipientId, 'class_eligibility_application_and_recipient_owner_turn_expiry_unresolved');
    }
    if (runicMomentumCandidate && skillName === 'Runebound Slash') {
      recordUnmodeledMechanic('Runic/skill co-grant', recipientId, row.logId,
        'A Magic Knight Runebound Slash attack may involve the Runic Momentum and skill-rider co-grant path, but the attack row does not establish full Runic Energy consumption, both applied components, component allocation or residual expiry; no composite ledger is synthesized.',
        recipientId, 'co_grant_membership_component_allocation_and_expiry_unresolved');
    }
  }
  // Judgment Seal is identified by a same-response attack/skill row, not
  // a status-effect row. An attack row is only a candidate application event:
  // it does not prove the modifier landed, expose its recipient clock, or
  // establish what happens if the applier is defeated before expiry.
  for (const row of eventEvidence.attackObservations || []) {
    if (row?.skill?.name !== 'Judgment Seal') continue;
    const sourceLog = Number.isSafeInteger(row.logId)
      ? sourceLogById.get(row.logId) : null;
    if (!sourceLog || sourceLog.kind !== 'attack'
        || sourceLog.hasDetails !== true || sourceLog.hasFormula !== true
        || row.source !== 'pvp_battle_state.php'
        || row.observationKind !== 'attack_exchange_formula_snapshot'
        || row.temporalScope !== 'this_exchange_only'
        || !Number.isSafeInteger(row.matchId) || row.matchId !== Number(matchId)
        || !Number.isSafeInteger(row.logId)
        || row.logId <= eventEvidence.cursor.sinceLogId
        || row.logId > eventEvidence.cursor.lastLogId
        || !Array.isArray(row.formulaFieldsPresent)
        || !readObservationUnitKey(row.actor)
        || !readObservationUnitKey(row.target)
        || !['ally', 'enemy'].includes(row.actor.side)
        || !['ally', 'enemy'].includes(row.target.side)) return null;

    const actorId = nativeByBattleKey.get(readObservationUnitKey(row.actor));
    const recipientId = nativeByBattleKey.get(readObservationUnitKey(row.target));
    const actor = actorId ? unitsById.get(actorId) : null;
    const recipient = recipientId ? unitsById.get(recipientId) : null;
    if (!actor || !recipient
        || row.actor.side !== actor.side
        || row.target.side !== recipient.side) return null;

    recordUnmodeledMechanic('Judgment Seal', recipientId, row.logId,
      'The current-client attack/skill row is only a candidate Judgment Seal application event. It does not prove that the modifier was applied, expose a recipient/source-owned remaining clock, or establish expiry when the applier is defeated before acting; no finite recipient-state patch or death-cleanup rule is inferred.',
      actorId, 'application_and_source_owned_clock_unresolved');
  }
  let unmodeledMechanics = [...unmodeledByMechanicRecipient.values()]
    .map(row => ({
      ...row,
      eventLogIds: row.eventLogIds.sort((a, b) => a - b),
      evidenceRefs: row.evidenceRefs.sort()
    }))
    .sort((a, b) => a.mechanic.localeCompare(b.mechanic)
      || a.recipientId.localeCompare(b.recipientId)
      || String(a.sourceActorId ?? '').localeCompare(String(b.sourceActorId ?? '')));

  const hypothesisGroups = [...aegisHypothesisGroups, ...aegisOverkillPolicyGroups];

  // A repeated Party AP cast is unresolved, but the maintained R187 baseline
  // supports bounded alternatives when the current five-recipient ledger is
  // complete and explicitly active. Missing/malformed ledgers do not become
  // empty-state assumptions and do not suppress independent Aegis worlds.
  let partyApReapplicationGroup = null;
  try {
    PartyApHypothesis.validateReapplicationBaseline(currentRoster, actorId);
    partyApReapplicationGroup = PartyApHypothesis.buildPartyApReapplicationHypothesisGroup();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    // This code is emitted only after every required own-data field and the
    // exact five-recipient partition have been validated. It is the one
    // admissible result that proves Party AP is explicitly inactive.
    if (error.code !== 'PARTY_AP_HYPOTHESIS_NO_ACTIVE_RECIPIENT') {
      unmodeledMechanics.push({
        mechanic: 'Party AP reapplication',
        recipientId: actorId,
        sourceActorId: actorId,
        disposition: 'current_roster_baseline_unresolved',
        rationale: 'The current same-response roster does not expose a complete, descriptor-safe five-recipient Party AP ledger. This is unknown state, not an explicitly inactive ledger; no Party AP worlds are generated.',
        eventLogIds: [],
        baselineSourcePaths: PARTY_AP_BASELINE_SOURCE_PATHS,
        evidenceRefs: [liveRosterRef(matchId, turnNo)]
      });
    }
  }
  if (partyApReapplicationGroup) {
    const existingWorldCount = hypothesisGroups.reduce(
      (count, group) => count * group.options.length, 1
    );
    if (existingWorldCount * partyApReapplicationGroup.options.length <= 64) {
      hypothesisGroups.push(partyApReapplicationGroup);
    } else {
      // Preserve the global 64-world bound; an omitted valid mechanic must
      // remain an explicit coverage gap rather than an invisible no-group case.
      unmodeledMechanics.push({
        mechanic: 'Party AP reapplication',
        recipientId: actorId,
        sourceActorId: actorId,
        disposition: 'scenario_product_limit_exceeded',
        rationale: 'The Party AP baseline is valid and active, but its four unweighted alternatives would expand the existing world product beyond the 64-world limit. No alternatives are truncated or weighted; Party AP remains explicitly unmodeled for this set.',
        eventLogIds: [],
        baselineSourcePaths: PARTY_AP_BASELINE_SOURCE_PATHS,
        evidenceRefs: [...partyApReapplicationGroup.evidenceRefs, liveRosterRef(matchId, turnNo)]
      });
    }
  }

  if (hypothesisGroups.length === 0 && unmodeledMechanics.length === 0) return null;
  if (!decisionModule || typeof decisionModule.buildLiveHypothesisSet !== 'function') {
    throw new TypeError('live hypothesis decision module must be injected by the registered player kernel');
  }
  let baselineState;
  try {
    // The decision module deep-clones its baseline. Do not pass the source
    // roster directly: structuredClone would execute accessor-backed fields
    // even after inspectProjectedOwnField() had rejected them. Preserve only
    // descriptor-safe own data values in the hypothesis scenario snapshot.
    baselineState = cloneOwnDataGraph(currentRoster);
  } catch (_) {
    return null;
  }
  return decisionModule.buildLiveHypothesisSet({
    matchId,
    turnNo,
    actorId,
    baselineState,
    sourceCursor: eventEvidence.cursor,
    hypothesisGroups,
    unmodeledMechanics,
    maxScenarioCount: 64
  });
}
 
/**
 * Keep a bounded match-scoped Aegis evidence ledger for one auto-player
 * lifetime. Poison and Bleed application/refresh observations remain explicitly
 * unmodeled until a source-backed lifecycle reducer bounds their prior clocks.
 * Only typed identities/cursors survive in the Aegis session; no raw response
 * bodies, player names, account fields or full log content are retained.
 */
function createLiveMechanicsHypothesisSession({
  decisionModule,
  maxTrackedRecipients = 5,
  maxLogSpan = 128
} = {}) {
  if (!decisionModule || typeof decisionModule.buildLiveHypothesisSet !== 'function') {
    throw new TypeError('session requires the registered live hypothesis decision module');
  }
  if (!Number.isSafeInteger(maxTrackedRecipients) || maxTrackedRecipients < 1 || maxTrackedRecipients > 20
      || !Number.isSafeInteger(maxLogSpan) || maxLogSpan < 2 || maxLogSpan > 2048) {
    throw new RangeError('session bounds are invalid');
  }
  let activeMatchId = null;
  let activeActorId = null;
  let lastCursor = null;
  const relations = new Map();
  let coverageFailure = null;

  function markCoverageIncomplete(reason) {
    if (coverageFailure == null) coverageFailure = reason;
  }

  function throwIfCoverageIncomplete() {
    if (coverageFailure == null) return;
    const error = new Error('live mechanics hypothesis session coverage is incomplete: ' + coverageFailure);
    error.code = 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE';
    error.coverageFailure = coverageFailure;
    throw error;
  }

  function reset() {
    activeMatchId = null;
    activeActorId = null;
    lastCursor = null;
    relations.clear();
    coverageFailure = null;
  }

  // Invalid input cannot silently turn an active session into a fresh one.
  // The retained Aegis relations describe events before this batch; without a
  // verifiable contiguous response they cannot be safely carried or expired.
  function rejectUnverifiableInput(reason, verifiedOwnerChanged = false) {
    if (verifiedOwnerChanged) {
      reset();
      return null;
    }
    const hasSessionHistory = activeMatchId !== null || activeActorId !== null
      || lastCursor !== null || relations.size > 0 || coverageFailure !== null;
    if (hasSessionHistory) {
      markCoverageIncomplete(reason);
      throwIfCoverageIncomplete();
    }
    reset();
    return null;
  }

  function provide(input = {}) {
    const matchId = String(input.matchId ?? '');
    const actorId = typeof input.actorId === 'string' && input.actorId.trim()
      ? input.actorId : null;
    const evidence = input.eventEvidence;
    const cursor = evidence?.cursor;
    const incomingOwnerIsBound = Boolean(matchId.trim() && actorId
      && typeof evidence?.matchId === 'string' && evidence.matchId === matchId
      && Number.isSafeInteger(Number(input.turnNo))
      && Number(evidence.turnNo) === Number(input.turnNo));
    const sessionOwnerChanged = activeMatchId !== matchId || activeActorId !== actorId;
    const verifiedOwnerChanged = activeMatchId !== null && activeActorId !== null
      && sessionOwnerChanged && incomingOwnerIsBound;
    if (evidence?.cursor?.status !== 'contiguous_response_batch_only'
        || !Number.isSafeInteger(cursor.sinceLogId) || !Number.isSafeInteger(cursor.lastLogId)
        || cursor.sinceLogId > cursor.lastLogId
        || String(evidence.matchId) !== matchId
        || !actorId
        || Number(evidence.turnNo) !== Number(input.turnNo)
        || !Array.isArray(evidence.logRows)
        || !Array.isArray(evidence.supportObservations)
        || !Array.isArray(evidence.attackObservations)
        || (evidence.effectObservations != null && !Array.isArray(evidence.effectObservations))) {
      return rejectUnverifiableInput('aegis_session_evidence_unverifiable', verifiedOwnerChanged);
    }
    const cursorDiscontinuity = !sessionOwnerChanged && lastCursor != null
      && (cursor.sinceLogId !== lastCursor || cursor.lastLogId < lastCursor);
    if (sessionOwnerChanged) {
      relations.clear();
      coverageFailure = null;
      lastCursor = null;
    } else if (cursorDiscontinuity) {
      // A gap invalidates the action clocks for every retained relation.
      // Do not clear the relations and then rank a misleading remainder.
      relations.clear();
      markCoverageIncomplete('aegis_session_cursor_discontinuity');
    }
    activeMatchId = matchId;
    activeActorId = actorId;

    const roster = Array.isArray(input.currentRoster) ? input.currentRoster : [];
    const nativeByBattleKey = new Map();
    const battleKeyByNativeId = new Map();
    for (const [nativeId, battleKeyValue] of Object.entries(input.nativeIdToBattleKey || {})) {
      const battleKey = String(battleKeyValue ?? '');
      if (!nativeId || !battleKey || nativeByBattleKey.has(battleKey)
          || battleKeyByNativeId.has(String(nativeId))) {
        return rejectUnverifiableInput('aegis_session_mapping_unverifiable');
      }
      nativeByBattleKey.set(battleKey, String(nativeId));
      battleKeyByNativeId.set(String(nativeId), battleKey);
    }
    const units = new Map(roster.map(unit => [String(unit?.id ?? ''), unit]));
    const sourceLogById = new Map(evidence.logRows.map(row => [row?.logId, row]));
    const recognizedAegisRows = evidence.supportObservations
      .filter(row => row?.skill?.name === 'Aegis Intervention');
    const seenAegisLogIds = new Set();
    for (const row of recognizedAegisRows) {
      const resolved = resolveAegisInterventionRow(
        row, cursor, sourceLogById, nativeByBattleKey, units);
      if (!resolved.valid || seenAegisLogIds.has(resolved.logId)) {
        markCoverageIncomplete('aegis_event_identity_unresolved');
        throwIfCoverageIncomplete();
      }
      seenAegisLogIds.add(resolved.logId);
    }
    const actionRowsByLogId = new Map();
    const ambiguousActionLogIds = new Set();
    for (const row of [...evidence.attackObservations, ...evidence.supportObservations]) {
      if (!Number.isSafeInteger(Number(row?.logId)) || !row?.actor?.key
          || typeof row?.skill?.name !== 'string' || !row.skill.name.trim()) continue;
      const logId = Number(row.logId);
      if (ambiguousActionLogIds.has(logId)) continue;
      const observation = { logId, actorKey: String(row.actor.key), skillName: row.skill.name };
      const prior = actionRowsByLogId.get(logId);
      if (!prior) {
        actionRowsByLogId.set(logId, observation);
      } else if (prior.actorKey !== observation.actorKey
          || prior.skillName !== observation.skillName) {
        actionRowsByLogId.delete(logId);
        ambiguousActionLogIds.add(logId);
      }
    }
    const actionRows = [...actionRowsByLogId.values()].sort((a, b) => a.logId - b.logId);
    const newAegisRows = recognizedAegisRows
      .slice().sort((a, b) => a.logId - b.logId);

    // Advance existing relation clocks using only subsequent, uniquely keyed
    // protector-owned action rows from the contiguous response batch.
    for (const [recipientId, relation] of relations) {
      const recipient = units.get(recipientId);
      if (!recipient) {
        markCoverageIncomplete('aegis_relation_recipient_missing');
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(recipient, 'aegisProtections')) {
        // The exact source field now supersedes the retained hypothesis.
        relations.delete(recipientId);
        continue;
      }
      const protectorId = nativeByBattleKey.get(relation.protectorKey);
      const protector = protectorId ? units.get(protectorId) : null;
      if (!protector || protectorId !== relation.protectorId
          || protectorId === recipientId
          || battleKeyByNativeId.get(recipientId) !== relation.recipientKey
          || protector.side !== recipient.side) {
        markCoverageIncomplete('aegis_relation_identity_lost');
        continue;
      }
      let consumed = 0;
      for (const action of actionRows) {
        if (action.logId > relation.lastProcessedLogId
            && action.logId > relation.eventLogId
            && action.actorKey === relation.protectorKey
            && action.skillName !== 'Aegis Intervention') {
          consumed += 1;
        }
      }
      relation.observedProtectorActions += consumed;
      relation.lastProcessedLogId = cursor.lastLogId;
      if (relation.observedProtectorActions >= 2) relations.delete(recipientId);
    }

    // A later observed Aegis cast supersedes the previous live relation for
    // that recipient. If further protector actions appear later in this same
    // response batch, count them against the newly observed relation below.
    for (const row of newAegisRows) {
      const protectorId = nativeByBattleKey.get(String(row.actor.key));
      const recipientId = nativeByBattleKey.get(String(row.target.key));
      const protector = protectorId ? units.get(protectorId) : null;
      const recipient = recipientId ? units.get(recipientId) : null;
      if (!protector || !recipient || protector.side !== recipient.side
          || protectorId === recipientId) {
        markCoverageIncomplete('aegis_event_identity_unresolved');
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(recipient, 'aegisProtections')) continue;
      const prior = relations.get(recipientId);
      if (prior && prior.protectorId !== protectorId) {
        // The Engine rejects an active foreign protector and has no
        // replacement-priority rule. Preserve the original relation and
        // withhold every hypothesis world instead of choosing the latest cast.
        markCoverageIncomplete('aegis_multiple_protectors_unresolved');
        continue;
      }
      if (!prior && relations.size >= maxTrackedRecipients) {
        // Keep the stored set bounded, but never evict an unresolved recipient
        // or return a ranking over the retained subset.
        markCoverageIncomplete('aegis_recipient_tracking_limit_exceeded');
        continue;
      }
      // Same-protector refresh is the only replacement the Engine contract
      // permits. It restarts this pair's event cursor and action clock.
      relations.set(recipientId, {
        protectorId,
        protectorKey: String(row.actor.key),
        recipientKey: String(row.target.key),
        eventLogId: Number(row.logId),
        lastProcessedLogId: Number(row.logId),
        observedProtectorActions: 0,
        skillName: row.skill.name
      });
    }

    // Count subsequent protector actions after any newly observed casts. The
    // previous cursor ensures the same row is never consumed twice.
    for (const [recipientId, relation] of relations) {
      if (relation.lastProcessedLogId < cursor.lastLogId) {
        for (const action of actionRows) {
          if (action.logId > relation.lastProcessedLogId
              && action.logId > relation.eventLogId
              && action.actorKey === relation.protectorKey
              && action.skillName !== 'Aegis Intervention') {
            relation.observedProtectorActions += 1;
          }
        }
        relation.lastProcessedLogId = cursor.lastLogId;
        if (relation.observedProtectorActions >= 2) relations.delete(recipientId);
      }
    }

    for (const relation of relations.values()) {
      if (cursor.lastLogId - relation.eventLogId > maxLogSpan) {
        // A retention bound is not proof that the modeled two-action clock
        // expired. The relation remains retained and this session is fail-closed.
        markCoverageIncomplete('aegis_relation_retention_span_exceeded');
      }
    }
    lastCursor = cursor.lastLogId;
    throwIfCoverageIncomplete();
    const effectObservations = Array.isArray(evidence.effectObservations)
      ? evidence.effectObservations : [];
    if (relations.size === 0 && effectObservations.length === 0) return null;

    const rememberedAegis = [...relations.entries()].map(([recipientId, row]) => {
      const protector = units.get(row.protectorId);
      const recipient = units.get(recipientId);
      if (!protector || !recipient) {
        markCoverageIncomplete('aegis_relation_identity_lost');
        throwIfCoverageIncomplete();
      }
      const retained = {
        logId: row.eventLogId,
        actor: { key: row.protectorKey, side: protector.side },
        target: { key: row.recipientKey, side: recipient.side },
        skill: { name: row.skillName },
        observedProtectorActions: row.observedProtectorActions
      };
      SESSION_RETAINED_AEGIS_ROWS.add(retained);
      return retained;
    });
    const augmentedEvidence = {
      ...evidence,
      supportObservations: [
        ...evidence.supportObservations.filter(row => row?.skill?.name !== 'Aegis Intervention'),
        ...rememberedAegis
      ]
    };
    return buildLiveMechanicsHypothesisSet({
      ...input,
      eventEvidence: augmentedEvidence,
      decisionModule
    });
  }

  provide.reset = reset;
  provide.getStatus = () => Object.freeze({
    matchId: activeMatchId,
    lastCursor,
    activeRecipientCount: relations.size,
    coverageComplete: coverageFailure == null,
    coverageFailure
  });
  return provide;
}

module.exports = { buildLiveMechanicsHypothesisSet, createLiveMechanicsHypothesisSession };
