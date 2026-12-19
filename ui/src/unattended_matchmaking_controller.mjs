'use strict';

// Capture realm primitives before any adapter descriptor Proxy can mutate the
// page. The controller is intentionally usable after the page replaces these
// globals; its safety decisions must not inherit those replacements.
const MATCHMAKING_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const MATCHMAKING_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const MATCHMAKING_ARRAY_IS_ARRAY = Array.isArray;
const MATCHMAKING_OBJECT_FREEZE = Object.freeze;
const MATCHMAKING_OBJECT_CREATE = Object.create;
const MATCHMAKING_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const MATCHMAKING_STRING_CHAR_CODE_AT = String.prototype.charCodeAt;
const MATCHMAKING_REFLECT_APPLY = Reflect.apply;
const MATCHMAKING_ERROR_CONSTRUCTOR = Error;
const MATCHMAKING_PROMISE = Promise;
const MATCHMAKING_PROMISE_RESOLVE = MATCHMAKING_PROMISE.resolve;
const MATCHMAKING_PROMISE_THEN = MATCHMAKING_PROMISE.prototype.then;
const MATCHMAKING_PROMISE_SPECIES = Symbol.species;
const MATCHMAKING_PROMISE_CONSTRUCTOR_DESCRIPTOR =
  MATCHMAKING_GET_OWN_PROPERTY_DESCRIPTOR(MATCHMAKING_PROMISE.prototype, 'constructor');
const MATCHMAKING_PROMISE_SPECIES_DESCRIPTOR =
  MATCHMAKING_GET_OWN_PROPERTY_DESCRIPTOR(MATCHMAKING_PROMISE, MATCHMAKING_PROMISE_SPECIES);

function matchmakingHasOwn(value, key) {
  return MATCHMAKING_REFLECT_APPLY(MATCHMAKING_HAS_OWN_PROPERTY, value, [key]);
}

function matchmakingSameOwnDescriptor(target, key, expected) {
  const actual = MATCHMAKING_GET_OWN_PROPERTY_DESCRIPTOR(target, key);
  if (!actual || !expected
      || actual.configurable !== expected.configurable
      || actual.enumerable !== expected.enumerable) return false;
  const actualIsData = matchmakingHasOwn(actual, 'value');
  const expectedIsData = matchmakingHasOwn(expected, 'value');
  if (actualIsData !== expectedIsData) return false;
  if (actualIsData) {
    return actual.value === expected.value && actual.writable === expected.writable;
  }
  return actual.get === expected.get && actual.set === expected.set;
}

function matchmakingPromiseIntrinsicsIntact() {
  return matchmakingSameOwnDescriptor(
    MATCHMAKING_PROMISE.prototype, 'constructor', MATCHMAKING_PROMISE_CONSTRUCTOR_DESCRIPTOR
  ) && matchmakingSameOwnDescriptor(
    MATCHMAKING_PROMISE, MATCHMAKING_PROMISE_SPECIES, MATCHMAKING_PROMISE_SPECIES_DESCRIPTOR
  );
}

function assertMatchmakingPromiseIntrinsicsIntact() {
  if (!matchmakingPromiseIntrinsicsIntact()) {
    const error = new MATCHMAKING_ERROR_CONSTRUCTOR(
      'The page changed Promise species/constructor intrinsics used by the matchmaking coordinator'
    );
    error.code = 'MATCHMAKING_PROMISE_INTRINSICS_CHANGED';
    throw error;
  }
}

function matchmakingPromiseResolve(value) {
  assertMatchmakingPromiseIntrinsicsIntact();
  return MATCHMAKING_REFLECT_APPLY(MATCHMAKING_PROMISE_RESOLVE, MATCHMAKING_PROMISE, [value]);
}

function matchmakingPromiseThen(promise, onFulfilled, onRejected) {
  assertMatchmakingPromiseIntrinsicsIntact();
  return MATCHMAKING_REFLECT_APPLY(
    MATCHMAKING_PROMISE_THEN, promise, [onFulfilled, onRejected]);
}

// Request and match IDs use a fixed ASCII alphabet. Validate code units
// directly instead of RegExp.prototype.test, whose internal RegExpExec step
// performs a mutable lookup of RegExp.prototype.exec after caller callbacks.
function matchmakingIdIsValid(value) {
  if (typeof value !== 'string') return false;
  const length = value.length;
  if (length < 1 || length > 128) return false;
  for (let index = 0; index < length; index += 1) {
    const code = MATCHMAKING_REFLECT_APPLY(
      MATCHMAKING_STRING_CHAR_CODE_AT, value, [index]
    );
    const alphaNumeric = (code >= 48 && code <= 57)
      || (code >= 65 && code <= 90)
      || (code >= 97 && code <= 122);
    if (!alphaNumeric && code !== 45 && code !== 95) return false;
  }
  return true;
}

function isAdapterStatus(value) {
  switch (value) {
    case 'idle':
    case 'queued':
    case 'matched':
    case 'in_match':
    case 'started':
    case 'ambiguous':
    case 'not_applied':
    case 'rejected':
    case 'unavailable':
      return true;
    default:
      return false;
  }
}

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
 * For a pending start, a `started` or `in_match` reconciliation must
 * include the exact matchId from the original start request. A global state
 * observation cannot resolve a start bound to a different or unknown match.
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
  function ownData(record, key) {
    if (!record || typeof record !== 'object') return undefined;
    try {
      if (MATCHMAKING_ARRAY_IS_ARRAY(record)) return undefined;
      const descriptor = MATCHMAKING_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
      return descriptor && matchmakingHasOwn(descriptor, 'value')
        ? descriptor.value : undefined;
    } catch (_) {
      // Revoked Proxies and hostile page reflection fail closed at admission.
      return undefined;
    }
  }

  function adapterMethod(name) {
    const value = ownData(adapter, name);
    return typeof value === 'function' ? value : null;
  }

  const methods = MATCHMAKING_OBJECT_FREEZE({
    readStatus: adapterMethod('readStatus'),
    joinQueue: adapterMethod('joinQueue'),
    startMatch: adapterMethod('startMatch'),
    reconcile: adapterMethod('reconcile')
  });
  const adapterAvailable = !!(adapter
    && methods.readStatus !== null
    && methods.joinQueue !== null
    && methods.startMatch !== null
    && methods.reconcile !== null
    && typeof AbortControllerImpl === 'function'
    && typeof setTimeoutImpl === 'function'
    && typeof clearTimeoutImpl === 'function'
    && typeof reflectApplyImpl === 'function'
    && typeof createRequestId === 'function'
    && matchmakingPromiseIntrinsicsIntact()
    && MATCHMAKING_NUMBER_IS_SAFE_INTEGER(pollIntervalMs)
    && pollIntervalMs >= MIN_POLL_INTERVAL_MS
    && pollIntervalMs <= MAX_POLL_INTERVAL_MS
    && MATCHMAKING_NUMBER_IS_SAFE_INTEGER(requestTimeoutMs)
    && requestTimeoutMs >= MIN_REQUEST_TIMEOUT_MS
    && requestTimeoutMs <= MAX_REQUEST_TIMEOUT_MS);

  let enabled = false;
  let generation = 0;
  let timer = null;
  let inFlightGeneration = null;
  let abortController = null;
  // Indexed registries avoid ambient Set methods and iterator dispatch. These
  // arrays are private, dense and touched only by bounded numeric loops.
  const activeInvocationTimeouts = MATCHMAKING_OBJECT_CREATE(null);
  let activeInvocationTimeoutCount = 0;
  let pending = null;
  // Validated ASCII request IDs are dictionary keys on a null-prototype
  // object. This keeps permanent request-identity de-duplication O(1) across
  // long unattended sessions without ambient Map/Set methods or iteration.
  const usedRequestIds = MATCHMAKING_OBJECT_CREATE(null);

  function hasUsedRequestId(value) {
    return matchmakingHasOwn(usedRequestIds, value) && usedRequestIds[value] === true;
  }

  function rememberRequestId(value) {
    usedRequestIds[value] = true;
  }

  function addActiveInvocationTimeout(record) {
    activeInvocationTimeouts[activeInvocationTimeoutCount] = record;
    activeInvocationTimeoutCount += 1;
  }

  function removeActiveInvocationTimeout(record) {
    let foundIndex = -1;
    for (let index = 0; index < activeInvocationTimeoutCount; index += 1) {
      if (activeInvocationTimeouts[index] === record) {
        foundIndex = index;
        break;
      }
    }
    if (foundIndex < 0) return false;
    for (let index = foundIndex; index < activeInvocationTimeoutCount - 1; index += 1) {
      activeInvocationTimeouts[index] = activeInvocationTimeouts[index + 1];
    }
    delete activeInvocationTimeouts[activeInvocationTimeoutCount - 1];
    activeInvocationTimeoutCount -= 1;
    return true;
  }

  function cancelActiveInvocationTimeouts() {
    for (let index = 0; index < activeInvocationTimeoutCount; index += 1) {
      const invocation = activeInvocationTimeouts[index];
      try { invocation.controller?.abort(); } catch (_) { /* generation invalidation remains authoritative */ }
      try { invocation.resolve(MATCHMAKING_OBJECT_FREEZE({ kind: 'cancelled' })); } catch (_) {}
    }
  }
  let matchedMatchId = null;
  let status = adapterAvailable ? 'disabled' : 'adapter_unavailable';
  let queueState = 'not_observed';
  let lastErrorCode = null;
  let lastRequestOutcome = 'not_sent';

  function snapshot() {
    return MATCHMAKING_OBJECT_FREEZE({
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
    // The scheduler slot carries a unique generation-local token as well as
    // the host timer handle. A callback already queued before clearTimeout()
    // must not clear a newer session's slot.
    try { clearTimeoutImpl(current.handle); } catch (_) { /* stop remains authoritative */ }
    return true;
  }

  function failScheduler() {
    status = 'adapter_error';
    lastErrorCode = 'MATCHMAKING_SCHEDULER_UNAVAILABLE';
    enabled = false;
    generation += 1;
    cancelTimer();
    inFlightGeneration = null;
    cancelActiveInvocationTimeouts();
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
    // Keep a unique slot token separate from the host timer handle. Some
    // schedulers can have a callback queued even after clearTimeoutImpl()
    // returns; that stale callback must not detach a timer from a restarted
    // generation (or an explicit tickNow()).
    const scheduledTimer = { handle: null };
    timer = scheduledTimer;
    let handle;
    try {
      handle = setTimeoutImpl(() => {
        if (timer !== scheduledTimer) return;
        timer = null;
        void tick(expectedGeneration);
      }, delay);
    } catch (_) {
      if (timer === scheduledTimer) timer = null;
      return failScheduler();
    }
    if (handle == null) {
      if (timer === scheduledTimer) timer = null;
      return failScheduler();
    }
    scheduledTimer.handle = handle;
    return true;
  }

  function makeRequestId() {
    let value;
    try { value = createRequestId(); } catch (_) { value = null; }
    if (typeof value !== 'string'
        || !matchmakingIdIsValid(value)
        || hasUsedRequestId(value)) {
      return null;
    }
    rememberRequestId(value);
    return value;
  }

  function readAdapterResult(value, { requireMatchId = false } = {}) {
    const resultStatus = ownData(value, 'status');
    if (typeof resultStatus !== 'string' || !isAdapterStatus(resultStatus)) return null;
    let matchIdField;
    try {
      const descriptor = MATCHMAKING_GET_OWN_PROPERTY_DESCRIPTOR(value, 'matchId');
      matchIdField = !descriptor
        ? { present: false, valid: true, value: undefined }
        : matchmakingHasOwn(descriptor, 'value')
          ? { present: true, valid: true, value: descriptor.value }
          : { present: true, valid: false, value: undefined };
    } catch (_) {
      matchIdField = { present: true, valid: false, value: undefined };
    }
    // An omitted/null echo is permitted for direct start acknowledgements.
    // An explicitly present malformed ID or accessor is not omission: reject
    // the adapter result rather than letting it masquerade as an unbound ack.
    if (!matchIdField.valid
        || (matchIdField.present && matchIdField.value != null
          && !matchmakingIdIsValid(matchIdField.value))) return null;
    const matchId = matchmakingIdIsValid(matchIdField.value)
      ? matchIdField.value : null;
    if (requireMatchId && resultStatus === 'matched' && matchId === null) return null;
    return MATCHMAKING_OBJECT_FREEZE({ status: resultStatus, matchId });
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
      pending = MATCHMAKING_OBJECT_FREEZE({
        operation: actionOperation,
        requestId: args.requestId,
        matchId: typeof args.matchId === 'string' ? args.matchId : null
      });
      lastRequestOutcome = 'pending';
    }

    let timeoutHandle = null;
    let timeoutRecord = null;
    let resolveTimeout;
    const timeoutToken = MATCHMAKING_OBJECT_FREEZE({ kind: 'timeout' });
    const timeoutPromise = new MATCHMAKING_PROMISE(resolve => { resolveTimeout = resolve; });
    try {
      timeoutHandle = setTimeoutImpl(() => {
        try { operationController.abort(); } catch (_) { /* timeout still releases invoke */ }
        resolveTimeout(timeoutToken);
      }, requestTimeoutMs);
      if (timeoutHandle == null) throw new Error('request timeout scheduler returned no handle');
      timeoutRecord = { handle: timeoutHandle, resolve: resolveTimeout, controller: operationController };
      addActiveInvocationTimeout(timeoutRecord);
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
      const operationPromise = matchmakingPromiseThen(
        matchmakingPromiseResolve(
          reflectApplyImpl(method, adapter, [{ ...args, signal: operationController.signal }])
        ),
        value => ({ kind: 'value', value }),
        () => ({ kind: 'error' })
      );
      // Promise.race(iterable) consumes its input through the mutable
      // same-realm Array iterator. A page that poisons that iterator must not
      // prevent the bounded adapter call from settling. Attach both outcomes
      // directly and let the first callback win instead.
      const outcome = await new MATCHMAKING_PROMISE(resolve => {
        let settled = false;
        const settleOnce = value => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        matchmakingPromiseThen(operationPromise, settleOnce,
          () => settleOnce({ kind: 'error' }));
        matchmakingPromiseThen(timeoutPromise, settleOnce,
          () => settleOnce({ kind: 'error' }));
      });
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
      if (timeoutRecord) removeActiveInvocationTimeout(timeoutRecord);
      if (timeoutHandle != null) {
        try { clearTimeoutImpl(timeoutHandle); } catch (_) { /* timeout cleanup must not block recovery */ }
      }
    }
  }

  function applyResult(result, operation, requestId, matchId = null) {
    if (!result) return;
    lastErrorCode = null;

    if (result.status === 'rejected' && operation === 'reconcile' && pending) {
      // The reconciliation endpoint rejected its own request; it did not
      // establish the queue state or reject the original possibly-sent write.
      // Preserve the last queue observation with the pending operation identity.
      status = 'ambiguous_reconciliation_required';
      lastErrorCode = 'MATCHMAKING_RECONCILIATION_REJECTED';
      lastRequestOutcome = 'ambiguous';
      return;
    }

    queueState = result.status;
    if (result.status === 'unavailable') {
      if (operation === 'join' || operation === 'start') {
        pending = MATCHMAKING_OBJECT_FREEZE({ operation, requestId, matchId });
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
      pending = MATCHMAKING_OBJECT_FREEZE({ operation: pendingOperation, requestId, matchId });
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
        // The request is bound to the match selected before the write. A direct
        // acknowledgement may omit an echoed ID, but an explicit different ID
        // cannot confirm this request or release its idempotency identity.
        if (result.matchId !== null && result.matchId !== matchId) {
          status = 'ambiguous_reconciliation_required';
          lastErrorCode = 'MATCHMAKING_START_RESPONSE_MATCH_ID_MISMATCH';
          lastRequestOutcome = 'ambiguous';
          return;
        }
        pending = null;
        matchedMatchId = null;
        status = 'in_match';
        queueState = 'in_match';
        lastRequestOutcome = 'accepted';
        return;
      }
      // startMatch is bound to the match selected by the preceding readStatus.
      // An out-of-contract or mismatched response leaves the original request
      // pending so only exact-match reconciliation can establish its outcome.
    } else if (operation === 'reconcile') {
      if ((result.status === 'started' || result.status === 'in_match')
          && pending?.operation === 'start' && result.matchId !== pending.matchId) {
        // Reconciliation of a state-changing start is match-bound. A generic
        // in-match observation (or a different match) must not resolve the
        // original possibly-sent request or release its idempotency identity.
        status = 'ambiguous_reconciliation_required';
        lastErrorCode = result.matchId === null
          ? 'MATCHMAKING_RECONCILIATION_MATCH_ID_MISSING'
          : 'MATCHMAKING_RECONCILIATION_MATCH_ID_MISMATCH';
        lastRequestOutcome = 'ambiguous';
        return;
      }
      if (result.status === 'not_applied') {
        pending = null;
        matchedMatchId = matchId || null;
        status = matchId ? 'matched' : 'idle';
        queueState = status;
        lastRequestOutcome = 'not_applied';
        return;
      }
      if (result.status === 'queued') {
        if (pending?.operation === 'start') {
          // A queue/match observation is not proof that the exact start request
          // was not applied. Only an explicit not_applied result permits retry.
          status = 'ambiguous_reconciliation_required';
          lastRequestOutcome = 'ambiguous';
          return;
        }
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
        if (expectedMatchId !== null) {
          // Seeing the same match still marked "matched" does not prove that
          // the previous start request was not processed. Keep its identity
          // pending until reconciliation says not_applied or confirms start.
          status = 'ambiguous_reconciliation_required';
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
      schedule(expectedGeneration, pollIntervalMs < 250 ? pollIntervalMs : 250);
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
    cancelActiveInvocationTimeouts();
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

  return MATCHMAKING_OBJECT_FREEZE({
    start,
    stop,
    tickNow,
    getStatus: snapshot
  });
}
