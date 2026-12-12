'use strict';

const R267 = __require('src/strategy/strategic_observable_counterfactual_research267.js');

function liveRef(matchId, logId) {
  return `live-response:${String(matchId)}:log:${String(logId)}`;
}

function buildLiveMechanicsHypothesisSet({
  matchId, turnNo, actorId, currentRoster, nativeIdToBattleKey, eventEvidence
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
    if (!prior || Number(row.logId) > Number(prior.logId)) {
      latestAegisByRecipient.set(recipientId, {
        logId: Number(row.logId), protectorId, recipientId, skillName: row.skill.name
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
        sacredOathExtended: false,
        source: row.skillName
      }];
      const evidenceRef = liveRef(matchId, row.logId);
      return {
        id: `aegis-recipient-${row.recipientId}-${row.logId}`,
        rationale: 'The current response logs an Aegis Intervention actor/target, while the Engine roster has no recipient protection ledger. The event binds participants; the active relation and protector-action duration remain hypotheses.',
        evidenceRefs: [evidenceRef],
        options: [
          {
            id: 'no-active-protection-at-current-cursor',
            assumption: 'The logged intervention is no longer active at the current state cursor.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs: [evidenceRef],
            patches: [{ unitId: row.recipientId, path: ['aegisProtections'], op: 'set', value: [] }]
          },
          {
            id: 'protector-action-duration-one',
            assumption: 'The logged actor protects the logged recipient until one protector-owned action is consumed.',
            evidenceClass: 'cross_source_inference',
            confidenceBand: 'low',
            evidenceRefs: [evidenceRef],
            patches: [{ unitId: row.recipientId, path: ['aegisProtections'], op: 'set', value: link(1) }]
          },
          {
            id: 'protector-action-duration-two',
            assumption: 'The logged actor protects the logged recipient for two protector-owned actions.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            evidenceRefs: [evidenceRef],
            patches: [{ unitId: row.recipientId, path: ['aegisProtections'], op: 'set', value: link(2) }]
          }
        ]
      };
    });

  if (hypothesisGroups.length === 0) return null;
  const initiativeOrder = currentRoster.slice()
    .sort((a, b) => Number(a.position ?? a.slot ?? 0) - Number(b.position ?? b.slot ?? 0))
    .map(unit => String(unit.id));
  const lastLogId = eventEvidence.cursor.lastLogId;
  return R267.buildHypothesisCompletionSetR267({
    hypothesisSetId: `live-mechanics-${String(matchId)}-${String(turnNo)}-${String(lastLogId)}`,
    baselineScenario: {
      scenarioId: `live-decision-${String(matchId)}-${String(turnNo)}`,
      sourceMatchId: `live-match-${String(matchId)}`,
      sourceMatchStartedAtMs: 0,
      sourceMatchFinalAtMs: 0,
      scenarioStartedAtMs: 0,
      randomSeed: 0,
      initialActorId: actorId,
      initiativeOrder,
      syntheticOnly: false,
      sourceEvidenceRef: `live-state:${String(matchId)}:${String(lastLogId)}`,
      initialStateEvidenceRef: `live-state:${String(matchId)}:${String(lastLogId)}`,
      initialState: currentRoster
    },
    hypothesisGroups,
    maxScenarioCount: 64
  });
}

module.exports = { buildLiveMechanicsHypothesisSet };
