'use strict';

function liveRef(matchId, logId) {
  return `live-response:${String(matchId)}:log:${String(logId)}`;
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
        && !Array.isArray(eventEvidence.effectObservations))) return null;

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
  const latestAegisByRecipient = new Map();

  // R246 same-response support rows bind actor, target, skill and log cursor.
  // Use only the maintained Aegis mechanic with an explicit Engine state
  // contract; do not invent arbitrary effect objects from untyped page fields.
  for (const row of eventEvidence.supportObservations) {
    if (row?.skill?.name !== 'Aegis Intervention'
        || !Number.isSafeInteger(Number(row.logId))
        || !row.actor?.key || !row.target?.key) continue;
    const protectorId = nativeByBattleKey.get(String(row.actor.key));
    const recipientId = nativeByBattleKey.get(String(row.target.key));
    if (!protectorId || !recipientId || protectorId === recipientId) continue;
    const protector = unitsById.get(protectorId);
    const recipient = unitsById.get(recipientId);
    if (!protector || !recipient || protector.side !== recipient.side
        || protector.alive !== true || recipient.alive !== true
        || !(Number(protector.hp) > 0) || !(Number(recipient.hp) > 0)) continue;
    // An explicitly present ledger, including [], is source state and is never
    // overwritten. Only a missing ledger is eligible for a hypothesis patch.
    if (Object.prototype.hasOwnProperty.call(recipient, 'aegisProtections')) continue;
    const prior = latestAegisByRecipient.get(recipientId);
    // The Engine permits refresh only for the same protector/recipient pair.
    // A different protector on an unresolved recipient has no established
    // replacement priority; never let a later row erase the earlier relation.
    if (prior && prior.protectorId !== protectorId) return null;
    if (!prior || Number(row.logId) > Number(prior.logId)) {
      latestAegisByRecipient.set(recipientId, {
        logId: Number(row.logId),
        protectorId,
        recipientId,
        skillName: row.skill.name,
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

  // R246 passive/status events report application or refresh duration, not a
  // proven current remaining clock. Bind the typed row to the log row in this
  // exact contiguous response, and require unambiguous source aliases.
  const sourceLogById = new Map(eventEvidence.logRows.map(row => [row?.logId, row]));
  const latestPoisonByRecipient = new Map();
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
      && (row.effect === 'Poison' || row.effect === 'Bleed'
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

    // An ambiguous source-field identity may represent Poison or Bleed, but
    // the privacy-preserving projection intentionally omits raw alias values.
    // Do not score a partial response world when this status could add either
    // effect to a recipient whose state is otherwise being hypothesized.
    if (effectSource?.status === 'ambiguous_multiple_fields') return null;
    if (row.effect !== 'Poison') continue;
    if (effectSource?.status !== 'single_field'
        || !['effect', 'curse', 'status'].includes(effectSource.field)
        || effectSource.fieldState !== 'nonempty_string'
        || durationSource?.status !== 'single_field'
        || !['duration_full_turns', 'duration_turns'].includes(durationSource.field)
        || durationSource.fieldState !== 'number_positive'
        || !Number.isSafeInteger(row.durationFullTurns)
        || row.durationFullTurns < 1) {
      // A recognized Poison application with ambiguous/malformed duration
      // cannot be combined with other observations without omitting a
      // possible recipient clock.
      return null;
    }
    const actorId = nativeByBattleKey.get(row.actor.key);
    const recipientId = nativeByBattleKey.get(row.target.key);
    const actor = actorId ? unitsById.get(actorId) : null;
    const recipient = recipientId ? unitsById.get(recipientId) : null;
    if (!actor || !recipient || row.actor.side !== actor.side || row.target.side !== recipient.side) {
      return null;
    }
    const sourceFieldStates = recipient.sourceFieldStates;
    const poisonStateObserved = ['poisonTurns', 'poisoned'].some(field =>
      Object.prototype.hasOwnProperty.call(recipient, field)
      || (sourceFieldStates && Object.prototype.hasOwnProperty.call(sourceFieldStates, field)
        && sourceFieldStates[field] !== 'absent'));
    if (poisonStateObserved) continue;
    const prior = latestPoisonByRecipient.get(recipientId);
    if (prior) {
      // Multiple same-response Poison applications need a lifecycle/refresh
      // reducer to establish the remaining clock. Selecting only the latest
      // row can omit a longer earlier application; combining durations would
      // invent stack/refresh semantics. Refuse the entire hypothesis set.
      return null;
    }
    latestPoisonByRecipient.set(recipientId, {
      logId: row.logId,
      recipientId,
      durationFullTurns: row.durationFullTurns
    });
  }
  const poisonRows = [...latestPoisonByRecipient.values()]
    .sort((a, b) => a.logId - b.logId);
  // The event-time duration is an upper bound, not a current remaining clock.
  // Preserve every eligible recipient and every discrete remaining-counter
  // alternative from expired (0) through the full observed duration, plus the
  // unchanged source baseline. Refuse a product that exceeds the global
  // 64-world ceiling; never sample or silently omit a recipient or clock state.
  if (poisonRows.some(row => row.durationFullTurns > 62)) return null;
  const poisonHypothesisGroups = poisonRows.map(row => {
    const evidenceRef = liveRef(matchId, row.logId);
    const remainingTurnOptions = Array.from(
      { length: row.durationFullTurns + 1 },
      (_, remainingTurns) => ({
        id: remainingTurns === 0
          ? 'poison-expired-at-current-cursor'
          : 'poison-active-with-' + remainingTurns + '-turns',
        assumption: remainingTurns === 0
          ? 'Simulator alternative: the event duration may have elapsed before this response cursor, so no Poison turns remain.'
          : 'Simulator alternative: Poison may have ' + remainingTurns
            + ' turn(s) remaining at this response cursor; the event-time duration is not proven to be the current clock.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: [evidenceRef],
        patches: [{
          unitId: row.recipientId,
          path: ['poisonTurns'],
          op: 'set',
          value: remainingTurns
        }]
      })
    );
    return {
      id: 'poison-recipient-' + row.recipientId + '-' + row.logId,
      rationale: 'A contiguous same-response R246 status event names Poison and its positive event-time duration for this mapped recipient. The current remaining counter and lifecycle are not established, so preserve the source baseline and enumerate every bounded integer remaining-duration alternative.',
      evidenceRefs: [evidenceRef],
      options: [
        {
          id: 'poison-current-baseline-unresolved',
          assumption: 'The event-time Poison application is observed, but its current remaining state is unknown; preserve the observed Engine baseline unchanged.',
          evidenceClass: 'observed_context',
          evidenceRefs: [evidenceRef],
          patches: []
        },
        ...remainingTurnOptions
      ]
    };
  });
  // Bleed observations identify the applied effect and an event-time
  // duration, but neither the recipient's current remaining clock nor stack
  // count. Keep every Engine-valid stack/clock combination as a simulator
  // alternative; never promote a guessed stack to observed context.
  const latestBleedByRecipient = new Map();
  const seenBleedRecipients = new Set();
  for (const row of eventEvidence.effectObservations || []) {
    const effectSource = row?.effectSource;
    const durationSource = row?.durationFullTurnsSource;
    const sourceLog = row && Number.isSafeInteger(row.logId)
      ? sourceLogById.get(row.logId) : null;
    const potentialBleedRow = row
      && row.source === 'pvp_battle_state.php'
      && ['passive', 'status'].includes(row.kind)
      && row.temporalScope === 'event_application_or_refresh_requires_lifecycle_reducer'
      && Number.isSafeInteger(row.matchId) && row.matchId === Number(matchId)
      && Number.isSafeInteger(row.logId)
      && row.logId > eventEvidence.cursor.sinceLogId
      && row.logId <= eventEvidence.cursor.lastLogId
      && (row.effect === 'Bleed' || effectSource?.status === 'ambiguous_multiple_fields');
    if (potentialBleedRow) {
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

    if (effectSource?.status === 'ambiguous_multiple_fields') return null;
    if (row.effect !== 'Bleed') continue;
    if (effectSource?.status !== 'single_field'
        || !['effect', 'curse', 'status'].includes(effectSource.field)
        || effectSource.fieldState !== 'nonempty_string'
        || durationSource?.status !== 'single_field'
        || !['duration_full_turns', 'duration_turns'].includes(durationSource.field)
        || durationSource.fieldState !== 'number_positive'
        || !Number.isSafeInteger(row.durationFullTurns)
        || row.durationFullTurns < 1) {
      // A recognized Bleed application with ambiguous/malformed duration
      // cannot be combined with another observation while omitting its clock.
      return null;
    }
    const actorId = nativeByBattleKey.get(row.actor.key);
    const recipientId = nativeByBattleKey.get(row.target.key);
    const actor = actorId ? unitsById.get(actorId) : null;
    const recipient = recipientId ? unitsById.get(recipientId) : null;
    if (!actor || !recipient || row.actor.side !== actor.side || row.target.side !== recipient.side) {
      return null;
    }
    if (seenBleedRecipients.has(recipientId)) {
      // Same-response reapplication requires a Bleed lifecycle reducer to
      // combine stack and duration semantics, even when a live field is present.
      return null;
    }
    seenBleedRecipients.add(recipientId);
    const sourceFieldStates = recipient.sourceFieldStates;
    const bleedStateObserved = ['bleedStacks', 'bleedTurns'].some(field =>
      Object.prototype.hasOwnProperty.call(recipient, field)
      || (sourceFieldStates && Object.prototype.hasOwnProperty.call(sourceFieldStates, field)
        && sourceFieldStates[field] !== 'absent'));
    if (bleedStateObserved) continue;

    latestBleedByRecipient.set(recipientId, {
      logId: row.logId,
      recipientId,
      durationFullTurns: row.durationFullTurns
    });
  }
  const bleedRows = [...latestBleedByRecipient.values()]
    .sort((a, b) => a.logId - b.logId);
  // One group has 2 + 3*D alternatives (baseline, expired, and each active
  // stack/remaining-clock pair). D=20 is the largest single group that fits
  // under the 64-world ceiling; larger groups are refused, never sampled.
  if (bleedRows.some(row => row.durationFullTurns > 20)) return null;
  const bleedHypothesisGroups = bleedRows.map(row => {
    const evidenceRef = liveRef(matchId, row.logId);
    const activeOptions = [];
    for (let stacks = 1; stacks <= 3; stacks++) {
      for (let remainingTurns = 1; remainingTurns <= row.durationFullTurns; remainingTurns++) {
        activeOptions.push({
          id: 'bleed-' + stacks + '-stacks-with-' + remainingTurns + '-turns',
          assumption: 'Simulator alternative: Bleed may have ' + stacks
            + ' active stack(s) and ' + remainingTurns
            + ' owner turn(s) remaining; the observation reports event duration but not current clock or stack count.',
          evidenceClass: 'simulator_assumption',
          evidenceRefs: [evidenceRef],
          patches: [{
            unitId: row.recipientId,
            path: ['bleedStacks', 'bleedTurns'],
            op: 'set',
            value: { bleedStacks: stacks, bleedTurns: remainingTurns }
          }]
        });
      }
    }
    return {
      id: 'bleed-recipient-' + row.recipientId + '-' + row.logId,
      rationale: 'A contiguous same-response R246 status event names Bleed and its positive event-time duration for this mapped recipient. Current remaining turns and stack count are not established; preserve the source baseline and enumerate every bounded Engine-valid paired state.',
      evidenceRefs: [evidenceRef],
      options: [
        {
          id: 'bleed-current-baseline-unresolved',
          assumption: 'The Bleed application is observed, but current recipient state is unknown; preserve the observed Engine baseline unchanged.',
          evidenceClass: 'observed_context',
          evidenceRefs: [evidenceRef],
          patches: []
        },
        {
          id: 'bleed-expired-at-current-cursor',
          assumption: 'Simulator alternative: Bleed has expired before this response cursor; both Engine state fields are zero.',
          evidenceClass: 'simulator_assumption',
          evidenceRefs: [evidenceRef],
          patches: [{
            unitId: row.recipientId,
            path: ['bleedStacks', 'bleedTurns'],
            op: 'set',
            value: { bleedStacks: 0, bleedTurns: 0 }
          }]
        },
        ...activeOptions
      ]
    };
  });

  const hypothesisGroups = [...aegisHypothesisGroups, ...poisonHypothesisGroups, ...bleedHypothesisGroups];

  if (hypothesisGroups.length === 0) return null;
  if (!decisionModule || typeof decisionModule.buildLiveHypothesisSet !== 'function') {
    throw new TypeError('live hypothesis decision module must be injected by the registered player kernel');
  }
  return decisionModule.buildLiveHypothesisSet({
    matchId,
    turnNo,
    actorId,
    baselineState: currentRoster,
    sourceCursor: eventEvidence.cursor,
    hypothesisGroups,
    maxScenarioCount: 64
  });
}
 
/**
 * Keep a bounded match-scoped Aegis evidence ledger for one auto-player
 * lifetime. Poison duration alternatives are emitted only from the current
 * contiguous R246 effect-observation batch and are never retained across polls.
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
    const newAegisRows = evidence.supportObservations
      .filter(row => row?.skill?.name === 'Aegis Intervention'
        && Number.isSafeInteger(Number(row.logId))
        && Number(row.logId) > cursor.sinceLogId
        && row.actor?.key && row.target?.key)
      .slice().sort((a, b) => Number(a.logId) - Number(b.logId));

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

    const rememberedAegis = [...relations.entries()].map(([recipientId, row]) => ({
      logId: row.eventLogId,
      actor: { key: row.protectorKey },
      target: { key: row.recipientKey },
      skill: { name: row.skillName },
      observedProtectorActions: row.observedProtectorActions
    }));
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
