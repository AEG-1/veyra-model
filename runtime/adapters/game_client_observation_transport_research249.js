
'use strict';

/**
 * Research249: observe an existing game-client state transport without adding
 * a poller or network request. The wrapper decorates the caller's existing
 * readBattleState() response with the R248 same-response frame and an R246
 * cursor-checked event ledger, then returns the original payload unchanged.
 *
 * This is compatible with createGameClientAutoPlayerResearch245() and can
 * also decorate another host transport that exposes the same read/submit
 * contract. It is not the user's separate all-match capture executable and
 * does not modify or replace that collector.
 *
 * The observation callback is read-only. Errors in observation, ledger
 * ingestion, or callback persistence are reported through status/callbacks;
 * they do not mutate the source payload or alter action submission behavior.
 */

const { buildLiveDecisionObservationResearch248 } = __require("runtime/adapters/live_decision_observation_research248.js");
const { resolveGameClientMatchIdentityResearch244 } = __require("runtime/adapters/game_client_state_adapter_research244.js");
const { createLiveCombatStatObservationLedgerResearch246 } = __require("runtime/adapters/live_combat_stat_observation_research246.js");
const { createLiveTurnCycleObservationLedgerResearch439 } = __require("research/capture/capture_turn_cycle_observer_r439.js");

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function nonEmptyFunction(value, path) {
  if (typeof value !== 'function') {
    fail('R249_CALLBACK_INVALID', `${path} must be a function`);
  }
  return value;
}

function createGameClientObservationTransportResearch249({
  transport,
  matchId,
  pageUserId,
  myBattleSide,
  pageLayout,
  isSoloBattle,
  onObservation = () => {},
  onObservationError = () => {},
  ledger = null
} = {}) {
  if (!transport || typeof transport.readBattleState !== 'function' || typeof transport.submit !== 'function') {
    fail('R249_TRANSPORT_INVALID', 'transport must expose readBattleState() and submit()');
  }
  const expectedMatchId = Number(matchId);
  if (!Number.isSafeInteger(expectedMatchId) || expectedMatchId <= 0) {
    fail('R249_MATCH_ID_INVALID', 'matchId must be a positive safe integer', { matchId: matchId ?? null });
  }
  if (pageUserId == null) fail('R249_PAGE_USER_ID_REQUIRED', 'pageUserId must be supplied from the host page context');
  if (!['ally', 'enemy'].includes(myBattleSide)) fail('R249_SIDE_INVALID', 'myBattleSide must be ally or enemy');
  // Formation layout and page solo flags are optional diagnostics. The
  // observation frame derives actor/target structure from the full roster.
  nonEmptyFunction(onObservation, 'onObservation');
  nonEmptyFunction(onObservationError, 'onObservationError');

  const eventLedger = ledger || createLiveCombatStatObservationLedgerResearch246();
  if (!eventLedger || typeof eventLedger.ingest !== 'function' || typeof eventLedger.snapshot !== 'function') {
    fail('R249_LEDGER_INVALID', 'ledger must expose ingest() and snapshot()');
  }
  const turnCycleLedger = createLiveTurnCycleObservationLedgerResearch439({ matchId: expectedMatchId });

  let pollCount = 0;
  let lastObservation = null;
  let lastObservationError = null;
  let lastLedgerError = null;
  let lastTurnCycleLedgerError = null;
  let lastCallbackError = null;
  let ledgerHalted = false;
  let firstLedgerCursor = null;
  let lastPoll = null;

  function reportError(error, phase, metadata) {
    const details = {
      phase,
      matchId: expectedMatchId,
      error: {
        name: error?.name || 'Error',
        code: error?.code || null,
        message: String(error?.message || error)
      },
      poll: metadata || null
    };
    try {
      const result = onObservationError(details);
      if (result && typeof result.then === 'function') {
        result.catch(callbackError => {
          lastCallbackError = String(callbackError?.message || callbackError);
        });
      }
    } catch (callbackError) {
      lastCallbackError = String(callbackError?.message || callbackError);
    }
  }

  async function readBattleState(requestMatchId, sinceLogId) {
    const requestedMatchId = Number(requestMatchId);
    const requestedSinceLogId = sinceLogId == null || sinceLogId === '' ? NaN : Number(sinceLogId);
    if (!Number.isSafeInteger(requestedMatchId) || requestedMatchId !== expectedMatchId) {
      fail('R249_REQUEST_MATCH_MISMATCH', 'readBattleState matchId differs from the decorated transport match', {
        expectedMatchId, requestedMatchId: requestMatchId ?? null
      });
    }
    if (!Number.isSafeInteger(requestedSinceLogId) || requestedSinceLogId < 0) {
      fail('R249_REQUEST_CURSOR_INVALID', 'readBattleState must provide the exact nonnegative since_log_id used for this request', {
        sinceLogId: sinceLogId ?? null
      });
    }

    // Delegate exactly once; no endpoint, fetch implementation, or payload is
    // recreated here. The returned object is passed through unchanged.
    const payload = await transport.readBattleState(requestMatchId, sinceLogId);
    pollCount += 1;
    let responseMatchIdentity = null;
    let responseMatchIdentityError = null;
    try {
      responseMatchIdentity = resolveGameClientMatchIdentityResearch244(payload, {
        expectedMatchId,
        allowMissing: true,
        context: 'R249 observed state response'
      });
    } catch (error) {
      responseMatchIdentityError = {
        code: error?.code || null,
        message: String(error?.message || error)
      };
    }
    const metadata = {
      sequence: pollCount,
      requestedMatchId,
      requestedSinceLogId,
      responseMatchId: responseMatchIdentity?.matchId ?? null,
      responseMatchIdentity,
      responseMatchIdentityError,
      responseTurnNo: payload?.match?.turn_no ?? null,
      responseLastLogId: payload?.last_log_id ?? null
    };
    lastPoll = metadata;

    let frame = null;
    let frameError = null;
    try {
      frame = buildLiveDecisionObservationResearch248(payload, {
        myBattleSide,
        pageUserId,
        allyLayout: Array.isArray(pageLayout?.ally) ? pageLayout.ally : undefined,
        enemyLayout: Array.isArray(pageLayout?.enemy) ? pageLayout.enemy : undefined,
        isSoloBattle: typeof isSoloBattle === 'boolean' ? isSoloBattle : undefined,
        sinceLogId: requestedSinceLogId,
        expectedMatchId,
        expectedTurnNo: payload?.match?.turn_no
      });
      lastObservation = frame;
      lastObservationError = null;
    } catch (error) {
      frameError = error;
      lastObservationError = String(error?.message || error);
      reportError(error, 'r248_frame', metadata);
    }

    let cycleResult = { status: 'not_attempted', accepted: false, snapshot: turnCycleLedger.snapshot() };
    let ledgerResult = {
      status: frameError ? 'not_attempted_frame_rejected' : 'not_attempted',
      accepted: false,
      firstCursor: firstLedgerCursor,
      snapshotAvailable: false
    };
    if (!frameError) {
      try {
        const batch = eventLedger.ingest(payload, { sinceLogId: requestedSinceLogId });
        if (firstLedgerCursor == null) firstLedgerCursor = requestedSinceLogId;
        lastLedgerError = null;
        try {
          cycleResult = turnCycleLedger.ingest(batch, { payload });
          lastTurnCycleLedgerError = null;
        } catch (cycleError) {
          lastTurnCycleLedgerError = String(cycleError?.message || cycleError);
          cycleResult = {
            status: 'rejected_observation_only', accepted: false,
            error: { code: cycleError?.code || null, message: lastTurnCycleLedgerError },
            snapshot: turnCycleLedger.snapshot()
          };
          reportError(cycleError, 'r439_turn_cycle', metadata);
        }
        ledgerResult = {
          status: 'accepted',
          accepted: true,
          cursor: batch.cursor,
          firstCursor: firstLedgerCursor,
          historyBeginsAtLogZero: firstLedgerCursor === 0,
          snapshotAvailable: true
        };
      } catch (error) {
        // Do not latch the match ledger. No cursor is advanced by R245 when
        // strictTransport rejects this response, so the same poll can be retried.
        lastLedgerError = String(error?.message || error);
        ledgerResult = {
          status: 'rejected_retryable',
          accepted: false,
          error: {
            code: error?.code || null,
            message: String(error?.message || error)
          },
          firstCursor: firstLedgerCursor,
          snapshotAvailable: true
        };
        reportError(error, 'r246_ledger', metadata);
      }
    }

    if (frame) {
      const observation = {
        schemaVersion: '1.0.0',
        source: 'research249_existing_transport_observation_hook',
        frame,
        ledger: {
          status: ledgerResult.status,
          accepted: ledgerResult.accepted,
          cursor: ledgerResult.cursor || frame.eventEvidence.cursor,
          firstCursor: ledgerResult.firstCursor,
          historyBeginsAtLogZero: ledgerResult.historyBeginsAtLogZero === true,
          halted: ledgerHalted,
          error: ledgerResult.error || null,
          snapshotAvailable: ledgerResult.snapshotAvailable === true
        },
        poll: metadata,
        turnCycleObservation: {
          status: cycleResult.status,
          accepted: cycleResult.accepted === true,
          error: cycleResult.error || null,
          ledger: cycleResult.snapshot || turnCycleLedger.snapshot(),
          source: 'same_response_new_logs_via_R246_cursor_ledger_and_R439_owner_turn_cycle_observer'
        },
        qualification: {
          observationCallbackOnly: true,
          transportPayloadReturnedUnchanged: true,
          extraNetworkRequests: 0,
          collectorExecutablePatched: false,
          strategicDecisionAuthorized: false,
          productionReady: false
        }
      };
      try {
        const result = onObservation(observation, { payload, request: metadata });
        if (result && typeof result.then === 'function') {
          result.catch(error => {
            lastCallbackError = String(error?.message || error);
            reportError(error, 'observation_callback_async', metadata);
          });
        }
      } catch (error) {
        lastCallbackError = String(error?.message || error);
        reportError(error, 'observation_callback', metadata);
      }
      lastObservation = frame;
    } else if (frameError && !ledgerResult.accepted && !ledgerHalted) {
      // Both adapters may reject the same malformed response. Their distinct
      // errors are reported separately; neither is allowed to change payload.
    }

    return payload;
  }

  const observedTransport = {
    readBattleState,
    submit(...args) {
      return transport.submit(...args);
    },
    reconcileFreshState(...args) {
      if (typeof transport.reconcileFreshState !== 'function') return undefined;
      return transport.reconcileFreshState(...args);
    },
    getLedgerSnapshot() {
      return eventLedger.snapshot(expectedMatchId);
    },
    resetObservationHistory() {
      if (typeof eventLedger.reset !== 'function') {
        fail('R249_LEDGER_RESET_UNSUPPORTED', 'the configured R246 ledger does not expose a scoped reset method');
      }
      eventLedger.reset(expectedMatchId);
      turnCycleLedger.reset();
      firstLedgerCursor = null;
      lastObservation = null;
      lastObservationError = null;
      lastLedgerError = null;
      lastTurnCycleLedgerError = null;
      lastCallbackError = null;
      ledgerHalted = false;
      lastPoll = null;
      return Object.freeze({ matchId: expectedMatchId, reset: true, nextRequiredSinceLogId: 0 });
    },
    getTurnCycleSnapshot() {
      return turnCycleLedger.snapshot();
    },
    getObservationStatus() {
      return {
        matchId: expectedMatchId,
        pollCount,
        lastPoll,
        lastObservation,
        lastObservationError,
        lastLedgerError,
        lastTurnCycleLedgerError,
        lastCallbackError,
        ledgerHalted: false,
        ledgerFirstCursor: firstLedgerCursor,
        ledgerSnapshot: eventLedger.snapshot(expectedMatchId),
        turnCycleSnapshot: turnCycleLedger.snapshot()
      };
    }
  };

  return Object.freeze(observedTransport);
}

module.exports = { createGameClientObservationTransportResearch249 };

