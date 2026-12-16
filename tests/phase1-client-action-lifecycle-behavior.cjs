'use strict';

// Plan 07 Phase 1: exercise the complete synthetic read -> request -> outcome ->
// fresh-state lifecycle. This test deliberately has no fetch/POST path and makes
// no claim about current-game server behavior.
const assert = require('node:assert/strict');
const path = require('node:path');

const repositoryRoot = path.resolve(__dirname, '..');
global.__require = id => require(path.join(repositoryRoot, id));

const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const actionTransport = require('../runtime/adapters/game_client_action_transport.js');
const R459 = require('../runtime/safety/production_runtime_controls.js');

const PAGE_USER_ID = 'synthetic-user-1';
const MATCH_ID = 7001;
const SINCE_LOG_ID = 12;
const NATIVE_ACTOR_ID = 'native-ally-1';
const NATIVE_TARGET_ID = 'native-enemy-1';
const ACTOR_BATTLE_KEY = 'ally:1';
const TARGET_BATTLE_KEY = 'enemy:1';

function battlePayload({ turnNo = 4, lastLogId = SINCE_LOG_ID, newLogs = [], turnUserId = PAGE_USER_ID } = {}) {
  return {
    ok: true,
    season_match: { id: MATCH_ID },
    match_id: MATCH_ID,
    match: { match_id: MATCH_ID, turn_no: turnNo, ended: false },
    me: {
      user_id: PAGE_USER_ID,
      in_match: true,
      alive: true,
      tokens: 10,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills: [{
        id: 'live-skill-17',
        name: 'Slash',
        target: 'enemy',
        cost: 0,
        resource_cost: 0
      }]
    },
    turn: { user_id: turnUserId, side: 'ally', key: ACTOR_BATTLE_KEY },
    teams: {
      ally: {
        players_by_num: {
          '1': { key: ACTOR_BATTLE_KEY, user_id: PAGE_USER_ID, alive: true, hp: 100, hp_max: 100, tokens: 10 }
        }
      },
      enemy: {
        players_by_num: {
          '1': { key: TARGET_BATTLE_KEY, alive: true, hp: 100, hp_max: 100 }
        }
      }
    },
    last_log_id: lastLogId,
    new_logs: newLogs
  };
}

function normalize(payload) {
  const state = gameClientState.normalizeGameClientBattleState(payload, {
    myBattleSide: 'ally',
    pageUserId: PAGE_USER_ID
  });
  assert.equal(state.decision.isViewerTurn, true);
  assert.equal(state.decision.canSubmitServerRequest, true);
  assert.equal(state.match.matchId, MATCH_ID);
  assert.equal(state.me.userId, PAGE_USER_ID);
  assert.equal(state.me.skills.length, 1);
  assert.equal(state.me.skills[0].id, 'live-skill-17');
  assert.equal(state.me.skills[0].costEvidence.tokenCost.fallbackApplied, false);
  return state;
}

function buildRequest(payload) {
  return actionTransport.buildGameClientUseSkillRequest({
    payload,
    action: {
      actorId: NATIVE_ACTOR_ID,
      skill: { name: 'Slash', cost: 0 },
      targetId: NATIVE_TARGET_ID
    },
    pageUserId: PAGE_USER_ID,
    myBattleSide: 'ally',
    nativeActorId: NATIVE_ACTOR_ID,
    actorBattleKey: ACTOR_BATTLE_KEY,
    nativeIdToBattleKey: {
      [NATIVE_ACTOR_ID]: ACTOR_BATTLE_KEY,
      [NATIVE_TARGET_ID]: TARGET_BATTLE_KEY
    },
    matchId: MATCH_ID,
    lastLogId: SINCE_LOG_ID
  });
}

function cursorEvidence(payload) {
  return actionTransport.requireContiguousResponseLogCursor(payload, {
    matchId: MATCH_ID,
    sinceLogId: SINCE_LOG_ID
  });
}

function applySyntheticOutcome(ledger, outcome, request) {
  if (outcome === 'accepted') ledger.markAccepted(request.matchId, Number(request.expectedTurn), Number(request.sinceLogId));
  else if (outcome === 'rejected') ledger.markRejected(request.matchId, Number(request.expectedTurn), Number(request.sinceLogId));
  else ledger.markUnknown(request.matchId, Number(request.expectedTurn), Number(request.sinceLogId));
}

async function main() {
  // One same-response actor snapshot is the source for normalization and request
  // construction. The generated request must bind that actor, target, skill ID,
  // match, cursor and turn exactly.
  const decisionPayload = battlePayload();
  const normalized = normalize(decisionPayload);
  const request = buildRequest(decisionPayload);

  assert.equal(normalized.turn.key, ACTOR_BATTLE_KEY);
  assert.equal(request.matchId, String(MATCH_ID));
  assert.equal(request.sinceLogId, String(SINCE_LOG_ID));
  assert.equal(request.expectedTurn, '4');
  assert.equal(request.skillId, 'live-skill-17');
  assert.equal(request.targetKey, TARGET_BATTLE_KEY);
  assert.equal(request.actorNativeId, NATIVE_ACTOR_ID);
  assert.equal(request.actorBattleKey, ACTOR_BATTLE_KEY);

  const requestReceipt = R459.inspectActionRequestContractR459({
    request,
    requestId: 'a'.repeat(32)
  });
  assert.equal(requestReceipt.valid, true);
  assert.equal(requestReceipt.request.skillId, 'live-skill-17');

  // Simulate server outcomes in memory. No HTTP client is constructed and no
  // action is sent. Accepted/rejected/ambiguous are classified by the same
  // production response classifier used by actionTransport.
  const scenarios = [
    {
      name: 'accepted',
      httpOk: true,
      data: { ok: true, match: { match_id: MATCH_ID, turn_no: 4 } },
      expectedBlock: 'already_accepted_this_turn'
    },
    {
      name: 'rejected',
      httpOk: false,
      data: { ok: false, error: 'synthetic rejection' },
      expectedBlock: 'server_rejected_this_turn'
    },
    {
      name: 'ambiguous',
      httpOk: true,
      data: { ok: true },
      expectedBlock: 'outcome_unknown_requires_fresh_state'
    }
  ];

  for (const scenario of scenarios) {
    const classification = R459.classifyActionResponseR459({
      httpOk: scenario.httpOk,
      data: scenario.data
    });
    assert.equal(classification, scenario.name, scenario.name + ' response classification');

    if (classification === 'accepted') {
      const responseIdentity = actionTransport.resolveGameClientResponseMatchIdentity(
        scenario.data,
        MATCH_ID,
        'synthetic accepted action response',
        { allowMissing: true }
      );
      assert.equal(responseIdentity.matchId, MATCH_ID);
    }

    const ledger = R459.createSubmissionLedgerR459();
    applySyntheticOutcome(ledger, classification, request);
    assert.equal(ledger.blockStatus(MATCH_ID, 4), scenario.expectedBlock,
      scenario.name + ' must prevent same-turn duplicate submission');

    // A same-turn poll is not enough to reconcile any recorded outcome.
    const sameTurn = normalize(battlePayload());
    assert.equal(sameTurn.match.turnNo, 4);
    const sameTurnResult = ledger.reconcileFreshState(MATCH_ID, 4, cursorEvidence(battlePayload()));
    assert.equal(sameTurnResult.clearedUnknownOutcome, false);
    assert.equal(ledger.blockStatus(MATCH_ID, 4), scenario.expectedBlock);

    // A matching cursor from turn 4 is still stale when paired with a caller
    // claim that the snapshot is now turn 5. The turn comes from the same
    // response as the cursor; it cannot be supplied independently.
    const staleTurnEvidence = cursorEvidence(battlePayload({ turnNo: 4 }));
    const staleTurnResult = ledger.reconcileFreshState(MATCH_ID, 5, staleTurnEvidence);
    assert.equal(staleTurnResult.reconciliationBlocked, true);
    assert.equal(staleTurnResult.clearedUnknownOutcome, false);

    // Only a fresh, same-match, contiguous cursor response on an advanced turn
    // clears the outcome guard (including ambiguity).
    const freshPayload = battlePayload({ turnNo: 5 });
    normalize(freshPayload);
    const freshEvidence = cursorEvidence(freshPayload);
    const reconciled = ledger.reconcileFreshState(MATCH_ID, 5, freshEvidence);
    assert.equal(reconciled.reconciliationBlocked, false, scenario.name + ' fresh-state reconciliation');
    assert.equal(reconciled.acceptedTurnNo, null);
    assert.equal(reconciled.rejectedTurnNo, null);
    assert.equal(reconciled.unknownOutcomeTurnNo, null);
    assert.equal(ledger.blockStatus(MATCH_ID, 5), null);
    assert.equal(reconciled.clearedUnknownOutcome, classification === 'ambiguous');
  }

  // A cursor gap must not clear an ambiguous outcome, even when the observed
  // turn has advanced. This protects against blind retries on incomplete logs.
  const ambiguousLedger = R459.createSubmissionLedgerR459();
  ambiguousLedger.markUnknown(MATCH_ID, 4, SINCE_LOG_ID);
  const gappedPayload = battlePayload({ turnNo: 5, lastLogId: 14, newLogs: [{ id: 14 }] });
  assert.throws(
    () => cursorEvidence(gappedPayload),
    error => error && error.code === 'GAME_CLIENT_ACTION_LOG_CURSOR_GAP'
  );
  const blockedReconciliation = ambiguousLedger.reconcileFreshState(MATCH_ID, 5);
  assert.equal(blockedReconciliation.reconciliationBlocked, true);
  assert.equal(blockedReconciliation.unknownOutcomeTurnNo, 4,
    'an advanced turn without same-match contiguous cursor evidence must retain the original ambiguous outcome');
  assert.equal(ambiguousLedger.blockStatus(MATCH_ID, 4), 'outcome_unknown_requires_fresh_state');

  // Conflicting response identities and mismatched viewer turns fail before a
  // selected action can be represented as a request.
  const conflictPayload = battlePayload();
  conflictPayload.match_id = MATCH_ID + 1;
  assert.throws(
    () => normalize(conflictPayload),
    error => error && error.code === 'GAME_CLIENT_MATCH_IDENTITY_CONFLICT'
  );
  assert.throws(
    () => buildRequest(battlePayload({ turnUserId: 'different-user' })),
    error => error && error.code === 'GAME_CLIENT_ACTION_NOT_CURRENT_ACTOR_TURN'
  );

  // The poll loop itself must use the same strict source-turn validator,
  // before cursor reconciliation or any poll state/Engine work is mutated.
  for (const invalidTurnNo of [true, false, null, undefined, '', '4', [], {}]) {
    const malformed = battlePayload();
    // Assign directly so undefined remains an explicit malformed wire value.
    // The battlePayload helper's turnNo argument has a default value.
    malformed.match.turn_no = invalidTurnNo;
    let resolvePollError;
    const pollError = new Promise(resolve => { resolvePollError = resolve; });
    const poller = actionTransport.createGameClientAutoPlayer({
      matchId: MATCH_ID,
      pageUserId: PAGE_USER_ID,
      myBattleSide: 'ally',
      transport: {
        readBattleState: async () => malformed,
        reconcileFreshState: () => {
          throw new Error('malformed source turn must reject before reconciliation');
        },
        submit: async () => {
          throw new Error('malformed source turn must reject before submission');
        }
      },
      initialSinceLogId: SINCE_LOG_ID,
      onError: resolvePollError,
      setTimeoutImpl: () => 1,
      clearTimeoutImpl: () => {}
    });
    poller.start();
    const error = await pollError;
    assert.equal(error?.code, 'GAME_CLIENT_ACTION_INTEGER_INVALID',
      'poll tick rejects malformed match.turn_no before invoking R246 or reconciliation');
    poller.stop();
  }

  // The synthetic lifecycle does not relax either independent production lock.
  assert.equal(actionTransport.PRODUCTION_SUBMISSION_RELEASE_LOCK.enabled, false);
  assert.equal(actionTransport.PRODUCTION_SUBMISSION_RELEASE_LOCK.modelQualification, false);

  console.log('Plan 07 Phase 1 synthetic action lifecycle passed: normalized current actor -> exact request -> accepted/rejected/ambiguous classification -> fresh contiguous-state reconciliation; no network or gameplay action');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
