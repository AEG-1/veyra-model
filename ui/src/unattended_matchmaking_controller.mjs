'use strict';

/*
 * The browser owns the orchestration lifecycle; a target-page adapter owns
 * endpoint details. This module deliberately knows no URL, header, payload or
 * server permission. With no approved adapter it remains unavailable and
 * performs no network or matchmaking operation.
 *
 * Adapter contract (all methods are own data functions):
 *   readStatus({ signal }) -> idle | queued | matched(matchId) | in_match | unavailable
 *   joinQueue({ requestId, signal }) -> queued | matched(matchId) | ambiguous | rejected | unavailable
 *   startMatch({ requestId, matchId, signal }) -> started | in_match | ambiguous | rejected | unavailable
 *   reconcile({ operation, requestId, matchId, signal })
 *     -> queued | matched(matchId) | started | in_match | not_applied
 *        | ambiguous | rejected | unavailable
 *
 * An ambiguous result is never retried blindly. Its exact request identity is
 * retained and reconciliation must establish the outcome before another
 * operation may be created. Adapter calls are deadline-bounded so a hung
 * promise cannot permanently hold the orchestration slot.
 */
export function createUnattendedMatchmakingController({
  adapter = null,
  AbortControllerImpl = globalThis.AbortController,
  reflectApplyImpl = null,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  createRequestId = null,
  pollIntervalMs = 2500,
  requestTimeoutMs = 15000,
  onStatus = () => {}
} = {}) {
  const MIN_POLL_INTERVAL_MS = 1000;
  const MAX_POLL_INTERVAL_MS = 30000;
  const MIN_REQUEST_TIMEOUT_MS = 1000;
  const MAX_REQUEST_TIMEOUT_MS = 60000;
  const MATCH_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
  const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
  const ADAPTER_STATUSES = new Set([
    'idle', 'queued', 'matched', 'in_match', 'started',
    'ambiguous', 'not_applied', 'rejected', 'unavailable'
  ]);

  function ownData(record, key) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return undefined;
    try {
      const descriptor = Object.getOwnPropertyDescriptor(record, key);
      return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
        ? descriptor.value : undefined;
    } catch (_) {
      return undefined;
    }
  }

  function adapterMethod(name) {
    const value = ownData(adapter, name);
    return typeof value === 'function' ? value : null;
  }

  const methods = Object.freeze({
    readStatus: adapterMethod('readStatus'),
    joinQueue: adapterMethod('joinQueue'),
    startMatch: adapterMethod('startMatch'),
    reconcile: adapterMethod('reconcile')
  });
  const adapterAvailable = Boolean(adapter && Object.values(methods).every(value => value !== null)
    && typeof AbortControllerImpl === 'function'
    && typeof setTimeoutImpl === 'function'
    && typeof clearTimeoutImpl === 'function'
    && typeof reflectApplyImpl === 'function'
    && typeof createRequestId === 'function'
    && Number.isSafeInteger(pollIntervalMs)
    && pollIntervalMs >= MIN_POLL_INTERVAL_MS
    && pollIntervalMs <= MAX_POLL_INTERVAL_MS
    && Number.isSafeInteger(requestTimeoutMs)
    && requestTimeoutMs >= MIN_REQUEST_TIMEOUT_MS
    && requestTimeoutMs <= MAX_REQUEST_TIMEOUT_MS);

  let enabled = false;
  let generation = 0;
  let timer = null;
  let inFlightGeneration = null;
  let abortController = null;
  const activeInvocationTimeouts = new Set();
  let pending = null;
  const usedRequestIds = new Set();
  let matchedMatchId = null;
  let status = adapterAvailable ? 'disabled' : 'adapter_unavailable';
  let queueState = 'not_observed';
  let lastErrorCode = null;
  let lastRequestOutcome = 'not_sent';

  function snapshot() {
    return Object.freeze({
      status,
      adapterAvailable,
      enabled,
      queueState,
      pendingOperation: pending?.operation ?? null,
      requestOutcome: lastRequestOutcome,
      lastErrorCode
    });
  }

  function publish() {
    const current = snapshot();
    try { onStatus(current); } catch (_) { /* observers cannot control the state machine */ }
    return current;
  }

  function cancelTimer() {
    if (timer == null) return false;
    const current = timer;
    timer = null;
    try { clearTimeoutImpl(current); } catch (_) { /* stop remains authoritative */ }
    return true;
  }

  function failScheduler() {
    status = 'adapter_error';
    lastErrorCode = 'MATCHMAKING_SCHEDULER_UNAVAILABLE';
    enabled = false;
    generation += 1;
    cancelTimer();
    inFlightGeneration = null;
    for (const invocation of activeInvocationTimeouts) {
      try { invocation.controller?.abort(); } catch (_) { /* generation invalidation remains authoritative */ }
      try { invocation.resolve(Object.freeze({ kind: 'cancelled' })); } catch (_) {}
    }
    const controller = abortController;
    abortController = null;
    if (controller && controller.signal?.aborted !== true) {
      try { controller.abort(); } catch (_) { /* scheduler remains unavailable */ }
    }
    publish();
    return false;
  }

  function schedule(expectedGeneration, delay = pollIntervalMs) {
    if (!enabled || generation !== expectedGeneration || timer != null) return false;
    let scheduled;
    try {
      scheduled = setTimeoutImpl(() => {
        timer = null;
        void tick(expectedGeneration);
      }, delay);
    } catch (_) {
      return failScheduler();
    }
    if (scheduled == null) return failScheduler();
    timer = scheduled;
    return true;
  }

  function makeRequestId() {
    let value;
    try { value = createRequestId(); } catch (_) { value = null; }
    if (typeof value !== 'string' || !REQUEST_ID_PATTERN.test(value) || usedRequestIds.has(value)) {
      return null;
    }
    usedRequestIds.add(value);
    return value;
  }

  function readAdapterResult(value, { requireMatchId = false } = {}) {
    const resultStatus = ownData(value, 'status');
    if (typeof resultStatus !== 'string' || !ADAPTER_STATUSES.has(resultStatus)) return null;
    const rawMatchId = ownData(value, 'matchId');
    const matchId = typeof rawMatchId === 'string' && MATCH_ID_PATTERN.test(rawMatchId)
      ? rawMatchId : null;
    if (requireMatchId && resultStatus === 'matched' && matchId === null) return null;
    return Object.freeze({ status: resultStatus, matchId });
  }

  async function invoke(name, args, expectedGeneration) {
    if (!enabled || generation !== expectedGeneration || !abortController?.signal) return null;
    const method = methods[name];
    if (!method) return null;
    const previousPending = pending;
    let operationController;
    try { operationController = new AbortControllerImpl(); } catch (_) { operationController = null; }
    if (!operationController || !operationController.signal || typeof operationController.abort !== 'function') {
      status = pending ? 'ambiguous_reconciliation_required' : 'adapter_error';
      lastErrorCode = 'MATCHMAKING_ABORT_CONTROLLER_UNAVAILABLE';
      if (pending) lastRequestOutcome = 'ambiguous';
      return null;
    }
    const actionOperation = name === 'joinQueue' ? 'join'
      : name === 'startMatch' ? 'start' : null;
    if (actionOperation && typeof args.requestId === 'string') {
      // Record the request before crossing the adapter boundary. Stop or a
      // lost response can then only leave a pending operation to reconcile;
      // it can never silently erase a possibly-sent request.
      pending = Object.freeze({
        operation: actionOperation,
        requestId: args.requestId,
        matchId: typeof args.matchId === 'string' ? args.matchId : null
      });
      lastRequestOutcome = 'pending';
    }

    let timeoutHandle = null;
    let timeoutRecord = null;
    let resolveTimeout;
    const timeoutToken = Object.freeze({ kind: 'timeout' });
    const timeoutPromise = new Promise(resolve => { resolveTimeout = resolve; });
    try {
      timeoutHandle = setTimeoutImpl(() => {
        try { operationController.abort(); } catch (_) { /* timeout still releases invoke */ }
        resolveTimeout(timeoutToken);
      }, requestTimeoutMs);
      if (timeoutHandle == null) throw new Error('request timeout scheduler returned no handle');
      timeoutRecord = { handle: timeoutHandle, resolve: resolveTimeout, controller: operationController };
      activeInvocationTimeouts.add(timeoutRecord);
    } catch (_) {
      try { operationController.abort(); } catch (_) { /* no adapter call was made */ }
      // No adapter method has been called yet, so a new action request is
      // known not to have been sent. Existing pending operations stay pending.
      if (actionOperation) pending = previousPending;
      status = pending ? 'ambiguous_reconciliation_required' : 'adapter_error';
      lastErrorCode = 'MATCHMAKING_REQUEST_TIMEOUT_UNAVAILABLE';
      lastRequestOutcome = pending ? 'ambiguous' : 'not_sent';
      return null;
    }

    try {
      const operationPromise = Promise.resolve(
        reflectApplyImpl(method, adapter, [{ ...args, signal: operationController.signal }])
      ).then(
        value => ({ kind: 'value', value }),
        () => ({ kind: 'error' })
      );
      const outcome = await Promise.race([operationPromise, timeoutPromise]);
      if (!enabled || generation !== expectedGeneration) return null;
      if (outcome === timeoutToken) {
        status = pending ? 'ambiguous_reconciliation_required' : 'adapter_error';
        lastErrorCode = 'MATCHMAKING_ADAPTER_TIMEOUT';
        if (pending) lastRequestOutcome = 'ambiguous';
        return null;
      }
      if (outcome.kind === 'error') {
        status = pending ? 'ambiguous_reconciliation_required' : 'adapter_error';
        lastErrorCode = 'MATCHMAKING_ADAPTER_CALL_FAILED';
        if (pending) lastRequestOutcome = 'ambiguous';
        return null;
      }
      const result = readAdapterResult(outcome.value, { requireMatchId: true });
      if (!result) {
        status = pending ? 'ambiguous_reconciliation_required' : 'adapter_error';
        lastErrorCode = 'MATCHMAKING_ADAPTER_RESULT_INVALID';
        if (pending) lastRequestOutcome = 'ambiguous';
        return null;
      }
      return result;
    } catch (_) {
      if (!enabled || generation !== expectedGeneration) return null;
      status = pending ? 'ambiguous_reconciliation_required' : 'adapter_error';
      lastErrorCode = 'MATCHMAKING_ADAPTER_CALL_FAILED';
      if (pending) lastRequestOutcome = 'ambiguous';
      return null;
    } finally {
      if (timeoutRecord) activeInvocationTimeouts.delete(timeoutRecord);
      if (timeoutHandle != null) {
        try { clearTimeoutImpl(timeoutHandle); } catch (_) { /* timeout cleanup must not block recovery */ }
      }
    }
  }

  function applyResult(result, operation, requestId, matchId = null) {
    if (!result) return;
    queueState = result.status;
    lastErrorCode = null;

    if (result.status === 'unavailable') {
      if (operation === 'join' || operation === 'start') {
        pending = Object.freeze({ operation, requestId, matchId });
        status = 'ambiguous_reconciliation_required';
        lastRequestOutcome = 'ambiguous';
      } else {
        status = 'adapter_unavailable';
        lastRequestOutcome = requestId ? 'ambiguous' : 'not_sent';
      }
      return;
    }
    if (result.status === 'rejected') {
      status = 'rejected';
      lastRequestOutcome = 'rejected';
      pending = null;
      enabled = false;
      cancelTimer();
      return;
    }
    if (result.status === 'ambiguous') {
      const pendingOperation = operation === 'reconcile'
        ? pending?.operation || 'reconcile' : operation;
      pending = Object.freeze({ operation: pendingOperation, requestId, matchId });
      status = 'ambiguous_reconciliation_required';
      lastRequestOutcome = 'ambiguous';
      return;
    }
    if (operation === 'join') {
      if (result.status === 'queued') {
        pending = null;
        matchedMatchId = null;
        status = 'queued';
        lastRequestOutcome = 'accepted';
        return;
      }
      if (result.status === 'matched' && result.matchId) {
        pending = null;
        matchedMatchId = result.matchId;
        queueState = 'matched';
        status = 'matched';
        lastRequestOutcome = 'accepted';
        return;
      }
    } else if (operation === 'start') {
      if (result.status === 'started' || result.status === 'in_match') {
        pending = null;
        matchedMatchId = null;
        status = 'in_match';
        queueState = 'in_match';
        lastRequestOutcome = 'accepted';
        return;
      }
      // startMatch is bound to the match selected by the preceding readStatus.
      // A "matched" response is outside the adapter contract; leave the original
      // request pending so only reconciliation can establish its outcome.
    } else if (operation === 'reconcile') {
      if (result.status === 'not_applied') {
        pending = null;
        matchedMatchId = matchId || null;
        status = matchId ? 'matched' : 'idle';
        queueState = status;
        lastRequestOutcome = 'not_applied';
        return;
      }
      if (result.status === 'queued') {
        pending = null;
        matchedMatchId = null;
        status = 'queued';
        queueState = 'queued';
        lastRequestOutcome = 'reconciled';
        return;
      }
      if (result.status === 'matched' && result.matchId) {
        // A pending start is permanently bound to the match ID captured before
        // the write. A reconcile response may discover a new match after join,
        // but it cannot retarget an already-issued start request.
        const expectedMatchId = pending?.operation === 'start' ? pending.matchId : null;
        if (expectedMatchId !== null && result.matchId !== expectedMatchId) {
          status = 'ambiguous_reconciliation_required';
          lastErrorCode = 'MATCHMAKING_ADAPTER_RESULT_INVALID';
          lastRequestOutcome = 'ambiguous';
          return;
        }
        pending = null;
        matchedMatchId = result.matchId;
        status = 'matched';
        queueState = 'matched';
        lastRequestOutcome = 'reconciled';
        return;
      }
      if (result.status === 'started' || result.status === 'in_match') {
        pending = null;
        matchedMatchId = null;
        status = 'in_match';
        queueState = 'in_match';
        lastRequestOutcome = 'reconciled';
        return;
      }
    }

    status = 'adapter_error';
    lastErrorCode = 'MATCHMAKING_ADAPTER_RESULT_INVALID';
    lastRequestOutcome = requestId ? 'ambiguous' : lastRequestOutcome;
  }

  async function reconcilePending(expectedGeneration) {
    const operation = pending;
    if (!operation) return false;
    status = 'reconciling';
    publish();
    const result = await invoke('reconcile', operation, expectedGeneration);
    if (!result || !enabled || generation !== expectedGeneration) return true;
    applyResult(result, 'reconcile', operation.requestId, operation.matchId);
    return true;
  }

  async function joinQueue(expectedGeneration) {
    const requestId = makeRequestId();
    if (!requestId) {
      status = 'adapter_error';
      lastErrorCode = 'MATCHMAKING_REQUEST_ID_UNAVAILABLE';
      enabled = false;
      return;
    }
    status = 'joining_queue';
    lastRequestOutcome = 'pending';
    publish();
    const result = await invoke('joinQueue', { requestId }, expectedGeneration);
    if (!result || !enabled || generation !== expectedGeneration) return;
    applyResult(result, 'join', requestId);
  }

  async function startMatch(matchId, expectedGeneration) {
    const requestId = makeRequestId();
    if (!requestId) {
      status = 'adapter_error';
      lastErrorCode = 'MATCHMAKING_REQUEST_ID_UNAVAILABLE';
      enabled = false;
      return;
    }
    status = 'starting_match';
    lastRequestOutcome = 'pending';
    publish();
    const result = await invoke('startMatch', { requestId, matchId }, expectedGeneration);
    if (!result || !enabled || generation !== expectedGeneration) return;
    applyResult(result, 'start', requestId, matchId);
  }

  async function tick(expectedGeneration) {
    if (!enabled || generation !== expectedGeneration) return false;
    if (inFlightGeneration != null) {
      schedule(expectedGeneration, Math.min(250, pollIntervalMs));
      return false;
    }
    inFlightGeneration = expectedGeneration;
    try {
      if (pending) {
        await reconcilePending(expectedGeneration);
        return true;
      }
      if (status === 'matched' && matchedMatchId) {
        await startMatch(matchedMatchId, expectedGeneration);
        return true;
      }
      status = 'checking_queue';
      publish();
      const observed = await invoke('readStatus', {}, expectedGeneration);
      if (!observed || !enabled || generation !== expectedGeneration) return true;
      queueState = observed.status;
      lastErrorCode = null;
      if (observed.status === 'idle') {
        status = 'idle';
        await joinQueue(expectedGeneration);
      } else if (observed.status === 'queued') {
        status = 'queued';
        lastRequestOutcome = 'not_sent';
      } else if (observed.status === 'matched' && observed.matchId) {
        status = 'matched';
        matchedMatchId = observed.matchId;
        await startMatch(observed.matchId, expectedGeneration);
      } else if (observed.status === 'in_match' || observed.status === 'started') {
        status = 'in_match';
        queueState = 'in_match';
        lastRequestOutcome = 'not_sent';
      } else if (observed.status === 'unavailable') {
        status = 'adapter_unavailable';
        lastRequestOutcome = 'not_sent';
      } else if (observed.status === 'rejected') {
        status = 'rejected';
        enabled = false;
        lastRequestOutcome = 'rejected';
      } else {
        status = 'adapter_error';
        lastErrorCode = 'MATCHMAKING_ADAPTER_RESULT_INVALID';
      }
      return true;
    } finally {
      if (inFlightGeneration === expectedGeneration) inFlightGeneration = null;
      if (enabled && generation === expectedGeneration) {
        publish();
        schedule(expectedGeneration);
      }
    }
  }

  function start() {
    if (!adapterAvailable || enabled || status === 'rejected') return false;
    let controller;
    try { controller = new AbortControllerImpl(); } catch (_) { controller = null; }
    if (!controller || !controller.signal || typeof controller.abort !== 'function') {
      status = 'adapter_error';
      lastErrorCode = 'MATCHMAKING_ABORT_CONTROLLER_UNAVAILABLE';
      publish();
      return false;
    }
    abortController = controller;
    enabled = true;
    generation += 1;
    status = pending ? 'reconciling' : 'checking_queue';
    lastErrorCode = null;
    publish();
    return schedule(generation, 0);
  }

  function stop() {
    const wasEnabled = enabled || timer != null || abortController != null;
    enabled = false;
    generation += 1;
    cancelTimer();
    // A page adapter may ignore AbortSignal and never settle its Promise.
    // Free this generation's in-flight slot immediately; any possibly-sent
    // request identity remains pending and must be reconciled before a new write.
    inFlightGeneration = null;
    for (const invocation of activeInvocationTimeouts) {
      try { invocation.controller?.abort(); } catch (_) { /* cancellation still releases invoke */ }
      try { invocation.resolve(Object.freeze({ kind: 'cancelled' })); } catch (_) {}
    }
    const controller = abortController;
    abortController = null;
    if (controller && controller.signal?.aborted !== true) {
      try { controller.abort(); } catch (_) { /* generation invalidation remains authoritative */ }
    }
    status = !adapterAvailable ? 'adapter_unavailable'
      : pending ? 'stopped_pending_reconciliation' : 'disabled';
    publish();
    return wasEnabled;
  }

  function tickNow() {
    if (!enabled || inFlightGeneration != null) return false;
    cancelTimer();
    void tick(generation);
    return true;
  }

  return Object.freeze({
    start,
    stop,
    tickNow,
    getStatus: snapshot
  });
}
