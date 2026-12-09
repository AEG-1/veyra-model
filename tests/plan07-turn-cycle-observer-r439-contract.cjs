'use strict';

const assert = require('node:assert/strict');

// R439's pure row and live-cursor contracts do not call the capture-bundle
// adapters. Stub only those top-level imports so this test remains offline and
// does not load archive, browser, transport or network code.
const originalLoader = global.__require;
global.__require = (path) => {
  if (path === 'research/capture/capture_observation_adapter_research247.js') {
    return { buildCaptureObservationBundleResearch247() {
      throw new Error('capture adapter must not be called by this contract test');
    } };
  }
  if (path === 'research/capture/capture_tick_reconciler_r430.js') {
    return { buildCaptureTickLedgerResearch430() {
      throw new Error('tick reconciler must not be called by this contract test');
    } };
  }
  throw new Error(`Unexpected R439 dependency: ${path}`);
};

let r439;
try {
  r439 = require('../research/capture/capture_turn_cycle_observer_r439.js');
} finally {
  if (originalLoader === undefined) delete global.__require;
  else global.__require = originalLoader;
}

const {
  buildTurnCycleLedgerFromRowsResearch439,
  createLiveTurnCycleObservationLedgerResearch439
} = r439;

function roster() {
  return [
    { unitKey: 'unit-a', side: 'ally', slot: 1, name: 'Hero Alpha' },
    { unitKey: 'unit-b', side: 'enemy', slot: 1, name: 'Hero Beta' }
  ];
}

function marker(logId, name, turnNo = 7) {
  return { logId, content: `${name} takes the turn.`, turnNo };
}

function action(logId, actorKey = 'unit-a', actorName = 'Hero Alpha') {
  return {
    logId,
    kind: 'attack',
    content: `${actorName} used Solar Slash on Hero Beta - hit.`,
    details: {
      actor: { key: actorKey },
      skill: { id: 'solar-slash', name: 'Solar Slash' }
    }
  };
}

// Exact timeout-to-AI phrase is retained as an observation. The later action
// classification does not claim who controlled the backend action.
const timeoutRows = [
  marker(1, 'Hero Alpha'),
  { logId: 2, content: 'Hero Alpha runs out of time and lets the battle AI act.' },
  action(3)
];
const timeoutLedger = buildTurnCycleLedgerFromRowsResearch439(timeoutRows, roster(), {
  matchId: 'fixture-match'
});
assert.equal(timeoutLedger.schema, 'veyra.capture_turn_cycle_ledger.r439.v1');
assert.equal(timeoutLedger.ownerTurns.length, 1);
assert.equal(timeoutLedger.ownerTurns[0].classification, 'timeout_ai_action_observed');
assert.equal(timeoutLedger.ownerTurns[0].timeoutObservations.length, 1);
assert.equal(timeoutLedger.ownerTurns[0].actions.length, 1);
assert.equal(timeoutLedger.ownerTurns[0].actions[0].actorKey, 'unit-a');
assert.equal(timeoutLedger.ownerTurns[0].actions[0].skillName, 'Solar Slash');
assert.equal(timeoutLedger.ownerTurns[0].blankRotationSlot, 'unknown_not_inferred_from_no_action_observation');
assert.equal(timeoutLedger.ownerTurns[0].rotationPredictionAuthorized, false);
assert.equal(timeoutLedger.qualification.observationOnly, true);
assert.equal(timeoutLedger.qualification.configuredOpponentRotationEstablished, false);
assert.equal(timeoutLedger.qualification.futureOpponentActionPredictionAuthorized, false);
assert.equal(timeoutLedger.qualification.serverLegalActionsEstablished, false);
assert.equal(timeoutLedger.qualification.trainingEligible, false);
assert.equal(timeoutLedger.qualification.realMatchQualified, false);

// Timeout without a subsequent action is a distinct observation, not proof of
// a configured blank slot. A near-match phrase must not be promoted to a
// timeout marker.
const timeoutNoAction = buildTurnCycleLedgerFromRowsResearch439([
  marker(1, 'Hero Alpha'),
  { logId: 2, content: 'Hero Alpha runs out of time and lets the battle AI act.' }
], roster());
assert.equal(timeoutNoAction.ownerTurns[0].classification, 'timeout_no_action_observed');
assert.equal(timeoutNoAction.ownerTurns[0].blankRotationSlot, 'unknown_not_inferred_from_no_action_observation');

const genericTimeoutText = buildTurnCycleLedgerFromRowsResearch439([
  marker(1, 'Hero Alpha'),
  { logId: 2, content: 'Hero Alpha timed out.' }
], roster());
assert.equal(genericTimeoutText.ownerTurns[0].timeoutObservations.length, 0);
assert.equal(genericTimeoutText.ownerTurns[0].classification, 'no_action_observed');

// Explicit skip remains distinguishable from no-action/blank-slot inference.
const explicitSkip = buildTurnCycleLedgerFromRowsResearch439([
  marker(1, 'Hero Alpha'),
  { logId: 2, content: 'Hero Alpha is stunned and cannot act.' }
], roster());
assert.equal(explicitSkip.ownerTurns[0].classification, 'explicit_skip_observed');
assert.equal(explicitSkip.ownerTurns[0].blankRotationSlot, 'unknown_not_inferred_from_no_action_observation');

// Duplicate manifest names cannot be silently assigned to one actor.
const duplicateNameRoster = [
  { unitKey: 'unit-a', side: 'ally', slot: 1, name: 'Hero Alpha' },
  { unitKey: 'unit-c', side: 'ally', slot: 2, name: 'Hero Alpha' }
];
const ambiguousOwner = buildTurnCycleLedgerFromRowsResearch439([
  marker(1, 'Hero Alpha'),
  action(2)
], duplicateNameRoster);
assert.equal(ambiguousOwner.ownerTurns[0].actorResolution.status, 'ambiguous_duplicate_roster_name');
assert.equal(ambiguousOwner.ownerTurns[0].classification, 'owner_unresolved');

// Explicit event actor disagreement with the turn marker must be preserved as
// a mismatch, not treated as a valid action under the marker owner.
const mismatchedOwner = buildTurnCycleLedgerFromRowsResearch439([
  marker(1, 'Hero Alpha'),
  action(2, 'unit-b', 'Hero Beta')
], roster());
assert.equal(mismatchedOwner.ownerTurns[0].classification, 'owner_actor_mismatch');
assert.equal(mismatchedOwner.ownerTurns[0].actions[0].actorBinding, 'event_structured_actor_conflicts_with_action_text');

// Repeated A/B owner-marker order is only a chronology hypothesis. A common
// captured turnNo does not upgrade it to an authoritative scheduler cycle.
const repeatedOrderRows = [];
let logId = 1;
for (let repeat = 0; repeat < 3; repeat += 1) {
  repeatedOrderRows.push(marker(logId++, 'Hero Alpha', 12));
  repeatedOrderRows.push(marker(logId++, 'Hero Beta', 12));
}
const repeatedOrder = buildTurnCycleLedgerFromRowsResearch439(repeatedOrderRows, roster());
assert.ok(repeatedOrder.observedOrderCycles.length > 0);
for (const cycle of repeatedOrder.observedOrderCycles) {
  assert.equal(cycle.status, 'repeated_observed_owner_order_period_not_authoritative_scheduler_cycle');
  assert.equal(cycle.schedulerOrderCertified, false);
  assert.equal(cycle.eligibilitySetCertified, false);
  assert.equal(cycle.blankSlotsInferred, false);
  assert.equal(cycle.allManifestRosterMembersObserved, true);
}
assert.ok(repeatedOrder.ownerTurns.every(turn =>
  turn.ownerTurnScope === 'observed_turn_marker_segment_not_authoritative_scheduler_turn'));
assert.ok(repeatedOrder.ownerTurns.every(turn =>
  turn.blankRotationSlot === 'unknown_not_inferred_from_no_action_observation'));

// The live ledger accepts a contiguous same-match batch, makes an exact replay
// idempotent, rejects gaps/chain mismatches before state mutation, and never
// certifies full-history coverage or issues another network request.
const live = createLiveTurnCycleObservationLedgerResearch439({ matchId: 'live-match' });
const liveRows = [
  { logId: 1, content: 'Hero Alpha takes the turn.', kind: 'turn', rawDetails: null },
  { logId: 2, content: 'Hero Alpha runs out of time and lets the battle AI act.', kind: 'system', rawDetails: null },
  {
    logId: 3,
    content: 'Hero Alpha used Solar Slash on Hero Beta - hit.',
    kind: 'attack',
    rawDetails: { actor: { key: 'unit-a' }, skill: { id: 'solar-slash', name: 'Solar Slash' } }
  }
];
const firstBatch = {
  matchId: 'live-match',
  cursor: { status: 'contiguous_response_batch_only', assessed: true, sinceLogId: 0, lastLogId: 3 },
  logRows: liveRows
};
const accepted = live.ingest(firstBatch, { roster: roster() });
assert.equal(accepted.status, 'accepted');
assert.equal(accepted.snapshot.batchCount, 1);
assert.equal(accepted.snapshot.acceptedHighWaterLogId, 3);
assert.equal(accepted.snapshot.historyBeginsAtLogZero, true);
assert.equal(accepted.snapshot.fullMatchHistoryCertified, false);
assert.equal(accepted.snapshot.extraNetworkRequests, 0);
assert.equal(accepted.snapshot.ownerTurns[0].classification, 'timeout_ai_action_observed');

const replay = live.ingest(firstBatch, { roster: roster() });
assert.equal(replay.status, 'exact_replay_idempotent');
assert.equal(replay.snapshot.batchCount, 1);
assert.equal(replay.snapshot.acceptedHighWaterLogId, 3);

assert.throws(() => live.ingest({
  matchId: 'live-match',
  cursor: { status: 'cursor_gap', assessed: true, sinceLogId: 3, lastLogId: 5 },
  logRows: []
}), error => error?.code === 'R439_LIVE_CURSOR_GAP');
assert.equal(live.snapshot().acceptedHighWaterLogId, 3,
  'a rejected gap cannot advance the accepted cursor');

assert.throws(() => live.ingest({
  matchId: 'live-match',
  cursor: { status: 'contiguous_response_batch_only', assessed: true, sinceLogId: 4, lastLogId: 5 },
  logRows: [{ logId: 5, content: 'next batch', kind: 'system', rawDetails: null }]
}), error => error?.code === 'R439_LIVE_CURSOR_CHAIN_MISMATCH');
assert.equal(live.snapshot().acceptedHighWaterLogId, 3,
  'a rejected cursor-chain mismatch cannot mutate the high-water mark');

assert.throws(() => live.ingest({
  matchId: 'other-match',
  cursor: { status: 'contiguous_response_batch_only', assessed: true, sinceLogId: 3, lastLogId: 4 },
  logRows: [{ logId: 4, content: 'next batch', kind: 'system', rawDetails: null }]
}), error => error?.code === 'R439_LIVE_BATCH_INVALID');
assert.equal(live.snapshot().acceptedHighWaterLogId, 3,
  'a different match cannot extend the ledger');

const nextBatch = live.ingest({
  matchId: 'live-match',
  cursor: { status: 'contiguous_response_batch_only', assessed: true, sinceLogId: 3, lastLogId: 4 },
  logRows: [{ logId: 4, content: 'Hero Beta takes the turn.', kind: 'turn', rawDetails: null }]
}, { roster: roster() });
assert.equal(nextBatch.status, 'accepted');
assert.equal(nextBatch.snapshot.acceptedHighWaterLogId, 4);
assert.equal(nextBatch.snapshot.batchCount, 2);

const reset = live.reset();
assert.deepEqual(reset, { matchId: 'live-match', reset: true });
assert.equal(live.snapshot().batchCount, 0);
assert.equal(live.snapshot().acceptedHighWaterLogId, null);
assert.equal(live.snapshot().ownerTurns.length, 0);

console.log('R439 observer contracts passed: timeout/skip/mismatch, chronology-only order, and cursor-safe live observation');
