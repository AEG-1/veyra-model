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
      || String(eventEvidence.matchId) !== String(matchId)
      || Number(eventEvidence.turnNo) !== Number(turnNo)
      || !Array.isArray(eventEvidence.supportObservations)) return null;

  const nativeByBattleKey = new Map();
  for (const [nativeId, battleKeyValue] of Object.entries(nativeIdToBattleKey)) {
    const battleKey = String(battleKeyValue ?? '');
    if (!battleKey || nativeByBattleKey.has(battleKey)) {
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
    if (prior && prior.protectorId !== protectorId) {
      // The Engine permits refresh only for the same protector/recipient pair.
      // Replacement priority between different active protectors is unresolved;
      // never discard one relation and rank only the most recent protector.
      return null;
    }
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

  const hypothesisGroups = [...latestAegisByRecipient.values()]
    .sort((a, b) => a.logId - b.logId)
    .slice(-3)
    .map(row => {
      const link = actionsRemaining => [{
        protectorId: row.protectorId,
        actionsRemaining,
        // A two-action clock requires the Engine's Sacred Oath extension bit.
        // After one observed protector action, the remaining one-action world
        // retains that provenance so the Engine's link validator still accepts it.
        sacredOathExtended: actionsRemaining > 1 || (observedActions > 0 && actionsRemaining > 0),
        source: row.skillName
      }];
      const evidenceRef = liveRef(matchId, row.logId);
      const observedActions = row.observedProtectorActions || 0;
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
          : actionsRemaining > 1
            ? 'Simulator alternative: the logged Aegis intervention may have an unobserved Sacred Oath extension, allowing two further protector-owned actions; no current-client extension evidence is claimed.'
            : observedActions > 0
              ? 'Simulator alternative: after the observed protector-owned action, one action may remain from an unobserved Sacred Oath extension; preserve the Engine extension marker.'
              : 'Cross-source alternative: the logged actor may protect the recipient for one further observed protector-owned action; unobserved events may shorten this window.',
        evidenceClass: actionsRemaining === 1 && observedActions === 0
          ? 'cross_source_inference' : 'simulator_assumption',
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
 * lifetime. Only typed actor/target/skill/log identities are retained; no raw
 * response bodies, player names, account fields or full log content survive a
 * poll. Subsequent actor-bound attack/support log rows reduce duration worlds.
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

  function makeCoverageError(reason) {
    const error = new Error('live mechanics hypothesis session coverage is incomplete: ' + reason);
    error.code = 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE';
    error.coverageFailure = reason;
    return error;
  }

  function failCoverage(reason) {
    if (coverageFailure == null) coverageFailure = reason;
    throw makeCoverageError(coverageFailure);
  }

  function throwIfCoverageIncomplete() {
    if (coverageFailure != null) throw makeCoverageError(coverageFailure);
  }

  function reset() {
    activeMatchId = null;
    activeActorId = null;
    lastCursor = null;
    relations.clear();
    coverageFailure = null;
  }

  function provide(input = {}) {
    const matchId = String(input.matchId ?? '');
    const actorId = typeof input.actorId === 'string' && input.actorId.trim()
      ? input.actorId : null;
    const evidence = input.eventEvidence;
    const cursor = evidence?.cursor;
    if (evidence?.cursor?.status !== 'contiguous_response_batch_only'
        || !Number.isSafeInteger(cursor.sinceLogId) || !Number.isSafeInteger(cursor.lastLogId)
        || cursor.sinceLogId > cursor.lastLogId
        || String(evidence.matchId) !== matchId
        || !actorId
        || Number(evidence.turnNo) !== Number(input.turnNo)
        || !Array.isArray(evidence.supportObservations)
        || !Array.isArray(evidence.attackObservations)) {
      reset();
      return null;
    }
    const sessionOwnerChanged = activeMatchId !== matchId || activeActorId !== actorId;
    if (sessionOwnerChanged) {
      // A validated new match/actor is a clean evidence-session boundary.
      relations.clear();
      coverageFailure = null;
      activeMatchId = matchId;
      activeActorId = actorId;
    } else if ((lastCursor != null && cursor.sinceLogId !== lastCursor)
        || (lastCursor != null && cursor.lastLogId < lastCursor)) {
      relations.clear();
    }
    throwIfCoverageIncomplete();

    const roster = Array.isArray(input.currentRoster) ? input.currentRoster : [];
    const nativeByBattleKey = new Map();
    const battleKeyByNativeId = new Map();
    for (const [nativeId, battleKeyValue] of Object.entries(input.nativeIdToBattleKey || {})) {
      const battleKey = String(battleKeyValue ?? '');
      if (!nativeId || !battleKey || nativeByBattleKey.has(battleKey)
          || battleKeyByNativeId.has(String(nativeId))) {
        reset();
        return null;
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
      if (!recipient || Object.prototype.hasOwnProperty.call(recipient, 'aegisProtections')) {
        relations.delete(recipientId);
        continue;
      }
      if (cursor.lastLogId - relation.eventLogId > maxLogSpan) {
        relations.delete(recipientId);
        continue;
      }
      const protectorId = nativeByBattleKey.get(relation.protectorKey);
      const protector = protectorId ? units.get(protectorId) : null;
      if (!protector || protectorId !== relation.protectorId
          || protectorId === recipientId
          || battleKeyByNativeId.get(recipientId) !== relation.recipientKey
          || protector.side !== recipient.side) {
        relations.delete(recipientId);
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
          || protectorId === recipientId
          || Object.prototype.hasOwnProperty.call(recipient, 'aegisProtections')) continue;
      const prior = relations.get(recipientId);
      if (prior && prior.protectorId !== protectorId) {
        // Keep the previously observed relation intact and permanently withhold
        // this session's ranking until an explicit reset or verified new owner.
        failCoverage('aegis_foreign_protector_conflict');
      }
      if (!prior || Number(row.logId) > prior.eventLogId) {
        // Same-protector casts follow the Engine's pair-refresh rule: refresh
        // that pair's event cursor and restart its action clock.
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

    while (relations.size > maxTrackedRecipients) {
      const oldest = [...relations.entries()].sort((a, b) =>
        a[1].eventLogId - b[1].eventLogId)[0];
      if (!oldest) break;
      relations.delete(oldest[0]);
    }
    lastCursor = cursor.lastLogId;
    if (relations.size === 0) return null;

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
