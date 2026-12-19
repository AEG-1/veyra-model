'use strict';

const assert = require('node:assert/strict');
const { createUnattendedMatchmakingController } = require('../ui/src/unattended_matchmaking_controller.mjs');

async function drainMicrotasks() {
  for (let index = 0; index < 16; index += 1) await Promise.resolve();
}

function harness(adapter, requestIds = ['join-request-1', 'start-request-1'], reflectApplyImpl = Reflect.apply, requestTimeoutMs = 15000) {
  const timers = [];
  const controller = createUnattendedMatchmakingController({
    adapter,
    AbortControllerImpl: AbortController,
    reflectApplyImpl: typeof reflectApplyImpl === 'function' ? reflectApplyImpl : Reflect.apply,
    createRequestId: () => requestIds.shift() || 'request-fallback',
    pollIntervalMs: 2000,
    requestTimeoutMs,
    setTimeoutImpl(callback, delay) {
      const timer = { callback, delay, cancelled: false, fired: false };
      timers.push(timer);
      return timer;
    },
    clearTimeoutImpl(timer) { timer.cancelled = true; }
  });
  return {
    controller,
    timers,
    async fireNext() {
      const timer = timers.find(row => !row.cancelled && !row.fired);
      assert.ok(timer, 'an enabled matchmaking controller schedules its next bounded tick');
      timer.fired = true;
      timer.callback();
      await drainMicrotasks();
    }
  };
}

async function main() {
// A revoked Proxy can throw from Array.isArray itself. Adapter admission must
// treat it as unavailable rather than letting reflection escape construction.
{
  const revoked = Proxy.revocable({
    readStatus() { throw new Error('revoked adapter must never be invoked'); },
    joinQueue() { throw new Error('revoked adapter must never be invoked'); },
    startMatch() { throw new Error('revoked adapter must never be invoked'); },
    reconcile() { throw new Error('revoked adapter must never be invoked'); }
  }, {});
  revoked.revoke();
  const h = harness(revoked.proxy);
  assert.equal(h.controller.getStatus().adapterAvailable, false);
  assert.equal(h.controller.getStatus().status, 'adapter_unavailable');
  assert.equal(h.controller.start(), false);
  assert.equal(h.controller.tickNow(), false);
  h.controller.stop();
}
// A scheduler that silently returns no timer handle must fail closed.
// The controller cannot report itself enabled when there is no way to poll.
{
  let adapterCalls = 0;
  const adapter = {
    async readStatus() { adapterCalls += 1; return { status: 'idle' }; },
    async joinQueue() { adapterCalls += 1; return { status: 'queued' }; },
    async startMatch() { adapterCalls += 1; return { status: 'started' }; },
    async reconcile() { adapterCalls += 1; return { status: 'not_applied' }; }
  };
  const controller = createUnattendedMatchmakingController({
    adapter,
    AbortControllerImpl: AbortController,
    reflectApplyImpl: Reflect.apply,
    createRequestId: () => 'scheduler-unavailable-request',
    pollIntervalMs: 2000,
    requestTimeoutMs: 15000,
    setTimeoutImpl() { return null; },
    clearTimeoutImpl() {}
  });
  assert.equal(controller.start(), false);
  assert.equal(controller.getStatus().enabled, false);
  assert.equal(controller.getStatus().status, 'adapter_error');
  assert.equal(controller.getStatus().lastErrorCode, 'MATCHMAKING_SCHEDULER_UNAVAILABLE');
  assert.equal(adapterCalls, 0,
    'no adapter operation may begin when the poll scheduler has no usable handle');
  controller.stop();
}

// Missing or malformed adapters are visibly unavailable. No call is made and
// enabling the feature cannot accidentally fall back to a guessed endpoint.
{
  let calls = 0;
  const absent = harness(null);
  assert.deepEqual(absent.controller.getStatus(), {
    status: 'adapter_unavailable',
    adapterAvailable: false,
    enabled: false,
    queueState: 'not_observed',
    pendingOperation: null,
    requestOutcome: 'not_sent',
    lastErrorCode: null
  });
  assert.equal(absent.controller.start(), false);
  assert.equal(absent.controller.tickNow(), false);
  assert.equal(calls, 0);

  const accessorAdapter = Object.create(null);
  Object.defineProperty(accessorAdapter, 'readStatus', {
    enumerable: true,
    get() { calls += 1; return () => ({ status: 'idle' }); }
  });
  assert.equal(harness(accessorAdapter).controller.start(), false);
  assert.equal(calls, 0, 'adapter accessors are not executed during interface admission');
}

// One complete unattended lifecycle, including both queue and match-start
// ambiguity. Each ambiguous request is reconciled using its exact id before
// another state-changing operation can occur.
{
  const calls = [];
  let readCount = 0;
  const adapter = {
    async readStatus() {
      calls.push({ method: 'readStatus' });
      readCount += 1;
      if (readCount === 1) return { status: 'idle' };
      if (readCount === 2) return { status: 'matched', matchId: 'match-7' };
      return { status: 'in_match' };
    },
    async joinQueue({ requestId }) {
      calls.push({ method: 'joinQueue', requestId });
      return { status: 'ambiguous' };
    },
    async startMatch({ requestId, matchId }) {
      calls.push({ method: 'startMatch', requestId, matchId });
      return { status: 'ambiguous' };
    },
    async reconcile({ operation, requestId, matchId }) {
      calls.push({ method: 'reconcile', operation, requestId, matchId: matchId || null });
      return operation === 'join'
        ? { status: 'queued' }
        : { status: 'in_match', matchId };
    }
  };
  const h = harness(adapter);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'join');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'queued');
  assert.equal(h.controller.getStatus().pendingOperation, null);

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'in_match');
  assert.equal(h.controller.getStatus().pendingOperation, null);

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'in_match');
  assert.deepEqual(calls.map(row => row.method), [
    'readStatus', 'joinQueue', 'reconcile', 'readStatus',
    'startMatch', 'reconcile', 'readStatus'
  ]);
  assert.deepEqual(calls[1], { method: 'joinQueue', requestId: 'join-request-1' });
  assert.deepEqual(calls[2], {
    method: 'reconcile', operation: 'join', requestId: 'join-request-1', matchId: null
  });
  assert.deepEqual(calls[4], {
    method: 'startMatch', requestId: 'start-request-1', matchId: 'match-7'
  });
  assert.deepEqual(calls[5], {
    method: 'reconcile', operation: 'start', requestId: 'start-request-1', matchId: 'match-7'
  });

  assert.equal(h.controller.stop(), true);
  assert.equal(h.controller.getStatus().enabled, false);
  assert.equal(h.controller.getStatus().status, 'disabled');
}

// A start request is permanently bound to the match observed before the
// write. An out-of-contract "matched" start response must remain ambiguous and
// reconcile the original request; it must never retarget a later start.
{
  const calls = [];
  let startCount = 0;
  const adapter = {
    async readStatus() {
      calls.push({ method: 'readStatus' });
      return { status: 'matched', matchId: 'match-bound' };
    },
    async joinQueue() { throw new Error('not expected'); },
    async startMatch({ requestId, matchId }) {
      calls.push({ method: 'startMatch', requestId, matchId });
      startCount += 1;
      return startCount === 1
        ? { status: 'matched', matchId: 'match-other' }
        : { status: 'started' };
    },
    async reconcile({ operation, requestId, matchId }) {
      calls.push({ method: 'reconcile', operation, requestId, matchId });
      return { status: 'not_applied' };
    }
  };
  const h = harness(adapter, ['start-original', 'start-retry']);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'adapter_error');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_ADAPTER_RESULT_INVALID');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  await h.fireNext();
  assert.equal(calls.filter(row => row.method === 'reconcile').length, 1);
  assert.deepEqual(calls.find(row => row.method === 'reconcile'), {
    method: 'reconcile',
    operation: 'start',
    requestId: 'start-original',
    matchId: 'match-bound'
  });
  await h.fireNext();
  const startCalls = calls.filter(row => row.method === 'startMatch');
  assert.deepEqual(startCalls.map(row => row.matchId), ['match-bound', 'match-bound']);
  assert.equal(h.controller.getStatus().status, 'in_match');
  h.controller.stop();
}

// A direct start acknowledgement is also match-bound. An explicit response
// for another match must retain the original request until exact reconciliation.
for (const acknowledgementStatus of ['started', 'in_match']) {
  const calls = [];
  let reconcileCount = 0;
  const requestId = 'start-response-mismatch-' + acknowledgementStatus;
  const adapter = {
    async readStatus() {
      calls.push({ method: 'readStatus' });
      return { status: 'matched', matchId: 'match-bound' };
    },
    async joinQueue() { throw new Error('not expected'); },
    async startMatch(args) {
      calls.push({
        method: 'startMatch',
        requestId: args.requestId,
        matchId: args.matchId
      });
      return { status: acknowledgementStatus, matchId: 'match-other' };
    },
    async reconcile(args) {
      calls.push({
        method: 'reconcile',
        operation: args.operation,
        requestId: args.requestId,
        matchId: args.matchId
      });
      reconcileCount += 1;
      return reconcileCount === 1
        ? { status: 'in_match', matchId: 'match-other' }
        : { status: 'in_match', matchId: 'match-bound' };
    }
  };
  const h = harness(adapter, [requestId]);

  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required',
    acknowledgementStatus + ' for another match cannot confirm the bound start');
  assert.equal(h.controller.getStatus().lastErrorCode,
    'MATCHMAKING_START_RESPONSE_MATCH_ID_MISMATCH');
  assert.equal(h.controller.getStatus().pendingOperation, 'start',
    'the possibly-sent request identity remains pending after a mismatched acknowledgement');
  assert.equal(h.controller.getStatus().requestOutcome, 'ambiguous');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required',
    'a reconciliation observation for another match cannot resolve the original start');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().lastErrorCode,
    'MATCHMAKING_RECONCILIATION_MATCH_ID_MISMATCH');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'in_match',
    'only a reconciliation for the originally requested match may resolve the start');
  assert.equal(h.controller.getStatus().pendingOperation, null);
  assert.equal(h.controller.getStatus().requestOutcome, 'reconciled');
  assert.deepEqual(calls.filter(row => row.method === 'startMatch'), [{
    method: 'startMatch',
    requestId,
    matchId: 'match-bound'
  }]);
  assert.deepEqual(calls.filter(row => row.method === 'reconcile'), [
    { method: 'reconcile', operation: 'start', requestId, matchId: 'match-bound' },
    { method: 'reconcile', operation: 'start', requestId, matchId: 'match-bound' }
  ], 'both reconciliations preserve the original idempotency identity and match binding');
  h.controller.stop();
}

// A malformed own match ID is not the same as an omitted echo. Reject
// non-string IDs and accessor-backed echoes without invoking their getters;
// keep the original start pending until exact-match reconciliation.
for (const acknowledgementKind of ['numeric-match-id', 'accessor-match-id']) {
  const calls = [];
  let getterCalls = 0;
  const requestId = 'start-malformed-echo-' + acknowledgementKind;
  const adapter = {
    async readStatus() {
      return { status: 'matched', matchId: 'match-bound' };
    },
    async joinQueue() { throw new Error('not expected'); },
    async startMatch() {
      const acknowledgement = { status: 'started' };
      if (acknowledgementKind === 'numeric-match-id') {
        acknowledgement.matchId = 17;
      } else {
        Object.defineProperty(acknowledgement, 'matchId', {
          enumerable: true,
          get() {
            getterCalls += 1;
            return 'match-other';
          }
        });
      }
      calls.push('startMatch');
      return acknowledgement;
    },
    async reconcile(args) {
      calls.push({
        method: 'reconcile',
        operation: args.operation,
        requestId: args.requestId,
        matchId: args.matchId
      });
      return { status: 'in_match', matchId: 'match-bound' };
    }
  };
  const h = harness(adapter, [requestId]);

  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required',
    acknowledgementKind + ' cannot confirm the bound start');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_ADAPTER_RESULT_INVALID');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().requestOutcome, 'ambiguous');
  assert.equal(getterCalls, 0, 'an accessor-backed match ID is never invoked');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'in_match',
    'exact-match reconciliation resolves the malformed acknowledgement');
  assert.equal(h.controller.getStatus().pendingOperation, null);
  assert.equal(h.controller.getStatus().requestOutcome, 'reconciled');
  assert.deepEqual(calls, [
    'startMatch',
    {
      method: 'reconcile',
      operation: 'start',
      requestId,
      matchId: 'match-bound'
    }
  ]);
  assert.equal(getterCalls, 0);
  h.controller.stop();
}

// Reconciliation may discover a match for an ambiguous join, but it may not
// replace or silently release the identity of a pending start. A same-ID
// "matched" observation, just like a different match or a queue observation,
// is not proof that the original start was not applied. Only explicit
// not_applied permits a new start request.
{
  const calls = [];
  let reconcileCount = 0;
  let startCount = 0;
  const adapter = {
    async readStatus() {
      calls.push({ method: 'readStatus' });
      return { status: 'matched', matchId: 'match-bound' };
    },
    async joinQueue() { throw new Error('not expected'); },
    async startMatch({ requestId, matchId }) {
      calls.push({ method: 'startMatch', requestId, matchId });
      startCount += 1;
      return startCount === 1 ? { status: 'ambiguous' } : { status: 'started' };
    },
    async reconcile({ operation, requestId, matchId }) {
      calls.push({ method: 'reconcile', operation, requestId, matchId });
      reconcileCount += 1;
      if (reconcileCount === 1) return { status: 'matched', matchId: 'match-other' };
      if (reconcileCount === 2) return { status: 'matched', matchId: 'match-bound' };
      if (reconcileCount === 3) return { status: 'queued' };
      if (reconcileCount === 4) return { status: 'rejected' };
      return { status: 'not_applied' };
    }
  };
  const h = harness(adapter, ['start-before-reconcile', 'start-after-reconcile']);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().requestOutcome, 'ambiguous');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().lastErrorCode, null,
    'a same-ID matched observation remains inconclusive rather than releasing the request');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start',
    'a queued observation cannot prove an earlier start was not applied');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start',
    'a rejected reconciliation request cannot erase the original possibly-sent start');
  assert.equal(h.controller.getStatus().requestOutcome, 'ambiguous');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_RECONCILIATION_REJECTED');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'matched');
  assert.equal(h.controller.getStatus().pendingOperation, null);
  assert.equal(h.controller.getStatus().requestOutcome, 'not_applied');

  await h.fireNext();
  const startCalls = calls.filter(row => row.method === 'startMatch');
  assert.deepEqual(startCalls.map(row => row.matchId), ['match-bound', 'match-bound']);
  assert.equal(h.controller.getStatus().status, 'in_match');
  assert.deepEqual(calls.filter(row => row.method === 'reconcile').map(row => row.requestId),
    ['start-before-reconcile', 'start-before-reconcile', 'start-before-reconcile',
      'start-before-reconcile', 'start-before-reconcile'],
    'all reconciliation polls refer to the original ambiguous start request');
  h.controller.stop();
}

// An `in_match` state must be tied to the exact match from a pending start.
// A global or different-match observation cannot acknowledge the original
// state-changing request; retain its request identity until it is reconciled.
{
  const calls = [];
  let reconcileCount = 0;
  const adapter = {
    async readStatus() {
      calls.push({ method: 'readStatus' });
      return { status: 'matched', matchId: 'match-bound' };
    },
    async joinQueue() { throw new Error('not expected'); },
    async startMatch({ requestId, matchId }) {
      calls.push({ method: 'startMatch', requestId, matchId });
      return { status: 'ambiguous' };
    },
    async reconcile({ operation, requestId, matchId }) {
      calls.push({ method: 'reconcile', operation, requestId, matchId });
      reconcileCount += 1;
      if (reconcileCount === 1) return { status: 'in_match' };
      if (reconcileCount === 2) return { status: 'in_match', matchId: 'match-other' };
      if (reconcileCount === 3) return { status: 'started' };
      if (reconcileCount === 4) return { status: 'started', matchId: 'match-other' };
      return { status: 'started', matchId: 'match-bound' };
    }
  };
  const h = harness(adapter, ['start-bound-request']);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().requestOutcome, 'ambiguous');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_RECONCILIATION_MATCH_ID_MISSING',
    'a global in-match flag does not identify the match started by this request');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_RECONCILIATION_MATCH_ID_MISMATCH',
    'an unrelated active match cannot resolve the pending start');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_RECONCILIATION_MATCH_ID_MISSING',
    'a generic started acknowledgement without match identity cannot resolve a pending start');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_RECONCILIATION_MATCH_ID_MISMATCH',
    'a started acknowledgement for a different match cannot resolve a pending start');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'in_match');
  assert.equal(h.controller.getStatus().pendingOperation, null);
  assert.equal(h.controller.getStatus().requestOutcome, 'reconciled');
  assert.deepEqual(calls.filter(row => row.method === 'startMatch').map(row => row.matchId),
    ['match-bound'], 'the start remains bound to its original match throughout reconciliation');
  assert.deepEqual(calls.filter(row => row.method === 'reconcile').map(row => row.matchId),
    ['match-bound', 'match-bound', 'match-bound', 'match-bound', 'match-bound'],
    'every reconciliation query retains the original match identity');
  h.controller.stop();
}

// Reconcile rejection is equally inconclusive for a possibly-sent join. The
// join request identity must survive until the adapter explicitly says the
// original request was not applied.
{
  const calls = [];
  let joinCount = 0;
  let reconcileCount = 0;
  const adapter = {
    async readStatus() {
      calls.push({ method: 'readStatus' });
      return { status: 'idle' };
    },
    async joinQueue({ requestId }) {
      calls.push({ method: 'joinQueue', requestId });
      joinCount += 1;
      return joinCount === 1 ? { status: 'ambiguous' } : { status: 'queued' };
    },
    async startMatch() { throw new Error('not expected'); },
    async reconcile({ operation, requestId, matchId }) {
      calls.push({ method: 'reconcile', operation, requestId, matchId });
      reconcileCount += 1;
      return reconcileCount === 1 ? { status: 'rejected' } : { status: 'not_applied' };
    }
  };
  const h = harness(adapter, ['join-before-reconcile', 'join-after-reconcile']);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().pendingOperation, 'join');
  const queueStateBeforeRejectedReconcile = h.controller.getStatus().queueState;
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'join',
    'a rejected join reconciliation must retain the original join request');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_RECONCILIATION_REJECTED');
  assert.equal(h.controller.getStatus().queueState, queueStateBeforeRejectedReconcile,
    'a rejected reconcile call must not overwrite the prior queue observation');
  assert.deepEqual(calls.filter(row => row.method === 'reconcile').map(row => row.requestId),
    ['join-before-reconcile']);
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'idle');
  assert.equal(h.controller.getStatus().pendingOperation, null);
  assert.equal(h.controller.getStatus().requestOutcome, 'not_applied');
  await h.fireNext();
  assert.deepEqual(calls.filter(row => row.method === 'joinQueue').map(row => row.requestId),
    ['join-before-reconcile', 'join-after-reconcile'],
    'only explicit not_applied permits a new join request');
  assert.deepEqual(calls.filter(row => row.method === 'reconcile').map(row => row.requestId),
    ['join-before-reconcile', 'join-before-reconcile']);
  h.controller.stop();
}

// Adapter calls use the function captured by the userscript bootstrap,
// not a later page replacement of the mutable Reflect.apply global. The
// receiver is also fixed to the admitted adapter object.
{
  const nativeApply = Reflect.apply;
  let capturedApplyCalls = 0;
  const adapter = {
    async readStatus() {
      assert.strictEqual(this, adapter);
      return { status: 'idle' };
    },
    async joinQueue() {
      assert.strictEqual(this, adapter);
      return { status: 'queued' };
    },
    async startMatch() { throw new Error('not expected'); },
    async reconcile() { throw new Error('not expected'); }
  };
  const capturedApply = (method, receiver, args) => {
    capturedApplyCalls += 1;
    return nativeApply(method, receiver, args);
  };
  const h = harness(adapter, ['captured-apply-request'], capturedApply);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'queued');
  assert.equal(capturedApplyCalls, 2,
    'readStatus and joinQueue both use the bootstrap-captured Reflect.apply');
  h.controller.stop();
}

// Repeated ambiguous reconciliation retains the original operation
// identity. It must not turn a pending join into an adapter "reconcile" operation.
{
  const calls = [];
  let reconciliations = 0;
  const adapter = {
    async readStatus() {
      calls.push('read');
      return { status: 'idle' };
    },
    async joinQueue({ requestId }) {
      calls.push('join:' + requestId);
      return { status: 'ambiguous' };
    },
    async startMatch() { throw new Error('not expected'); },
    async reconcile({ operation, requestId }) {
      calls.push('reconcile:' + operation + ':' + requestId);
      reconciliations += 1;
      return reconciliations === 1
        ? { status: 'ambiguous' }
        : { status: 'queued' };
    }
  };
  const h = harness(adapter, ['join-stays-join']);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().pendingOperation, 'join');
  await h.fireNext();
  assert.equal(h.controller.getStatus().pendingOperation, 'join');
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  await h.fireNext();
  assert.equal(h.controller.getStatus().pendingOperation, null);
  assert.equal(h.controller.getStatus().status, 'queued');
  assert.deepEqual(calls, [
    'read',
    'join:join-stays-join',
    'reconcile:join:join-stays-join',
    'reconcile:join:join-stays-join'
  ]);
  h.controller.stop();
}

// A rejected transport after an idempotent request is treated as ambiguous,
// not as permission to repeat it. Only an explicit not_applied reconciliation
// permits the next fresh queue attempt.
{
  const calls = [];
  let reads = 0;
  let joins = 0;
  const adapter = {
    async readStatus() {
      calls.push('read');
      reads += 1;
      return { status: 'idle' };
    },
    async joinQueue({ requestId }) {
      joins += 1;
      calls.push('join:' + requestId);
      if (joins === 1) throw new Error('connection lost after send');
      return { status: 'queued' };
    },
    async startMatch() { throw new Error('not expected'); },
    async reconcile({ operation, requestId }) {
      calls.push('reconcile:' + operation + ':' + requestId);
      return { status: 'not_applied' };
    }
  };
  const h = harness(adapter, ['join-before-ambiguous', 'join-after-reconcile']);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'join');
  assert.equal(joins, 1);

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'idle');
  assert.equal(h.controller.getStatus().pendingOperation, null);
  assert.equal(joins, 1, 'not_applied reconciliation does not retry in the same tick');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'queued');
  assert.equal(joins, 2);
  assert.deepEqual(calls, [
    'read',
    'join:join-before-ambiguous',
    'reconcile:join:join-before-ambiguous',
    'read',
    'join:join-after-reconcile'
  ]);
  h.controller.stop();
}

// A timeout callback that was already queued before Stop may still run
// after Start creates a new generation. It must not clear the newer timer slot;
// otherwise the second Stop cannot cancel that active scheduler handle.
{
  const calls = [];
  const h = harness({
    async readStatus() {
      calls.push('readStatus');
      return { status: 'in_match' };
    },
    async joinQueue() { calls.push('joinQueue'); return { status: 'queued' }; },
    async startMatch() { calls.push('startMatch'); return { status: 'started' }; },
    async reconcile() { calls.push('reconcile'); return { status: 'in_match' }; }
  });
  assert.equal(h.controller.start(), true);
  const staleTimer = h.timers[0];
  assert.ok(staleTimer, 'the first generation owns an immediate scheduler handle');

  assert.equal(h.controller.stop(), true);
  assert.equal(staleTimer.cancelled, true,
    'Stop cancels the first generation timer');
  assert.equal(h.controller.start(), true);
  const restartedTimer = h.timers.find(row => row !== staleTimer && !row.cancelled);
  assert.ok(restartedTimer, 'restart owns a distinct live scheduler handle');

  // Simulate a browser task that was queued before clearTimeout() completed.
  staleTimer.callback();
  assert.equal(h.controller.getStatus().enabled, true,
    'the stale callback cannot stop the restarted generation');
  assert.equal(h.controller.stop(), true);
  assert.equal(restartedTimer.cancelled, true,
    'the stale callback cannot detach the restarted handle from Stop');
  assert.deepEqual(calls, [],
    'the cancelled generation callback cannot initiate an adapter operation');
}

// Stop during a potentially-sent queue request retains its identity. A
// late "queued" response from the stopped generation is ignored; the next
// enable reconciles the original operation before any new state-changing call.
{
  let resolveJoin;
  let joinSignal;
  const calls = [];
  const adapter = {
    async readStatus() {
      calls.push('readStatus');
      return { status: 'idle' };
    },
    joinQueue({ requestId, signal }) {
      calls.push('joinQueue:' + requestId);
      joinSignal = signal;
      return new Promise(resolve => { resolveJoin = resolve; });
    },
    async startMatch() { throw new Error('not expected'); },
    async reconcile({ operation, requestId }) {
      calls.push('reconcile:' + operation + ':' + requestId);
      return { status: 'queued' };
    }
  };
  const h = harness(adapter, ['join-in-flight']);
  assert.equal(h.controller.start(), true);
  const firstTimer = h.timers.find(row => !row.cancelled && !row.fired);
  assert.ok(firstTimer);
  firstTimer.fired = true;
  firstTimer.callback();
  await drainMicrotasks();
  assert.equal(typeof resolveJoin, 'function');
  assert.equal(h.controller.getStatus().pendingOperation, 'join');

  assert.equal(h.controller.stop(), true);
  assert.equal(h.controller.getStatus().status, 'stopped_pending_reconciliation');
  assert.equal(h.controller.getStatus().pendingOperation, 'join');
  resolveJoin({ status: 'queued' });
  await drainMicrotasks();
  assert.equal(h.controller.getStatus().status, 'stopped_pending_reconciliation',
    'a late completion from the stopped generation cannot clear the outstanding request');

  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'queued');
  assert.deepEqual(calls, [
    'readStatus',
    'joinQueue:join-in-flight',
    'reconcile:join:join-in-flight'
  ], 'the restarted controller reconciles first and never submits a duplicate join');
  h.controller.stop();
}

// A never-settling state-changing call is bounded. Timeout preserves the
// exact operation/request ID and the controller reconciles it before any
// later queue/start request; a late response cannot overwrite reconciliation.
{
  let resolveJoin;
  let joinSignal;
  const calls = [];
  const adapter = {
    async readStatus() {
      calls.push('readStatus');
      return { status: 'idle' };
    },
    joinQueue({ requestId, signal }) {
      calls.push('joinQueue:' + requestId);
      joinSignal = signal;
      return new Promise(resolve => { resolveJoin = resolve; });
    },
    async startMatch() { throw new Error('not expected'); },
    async reconcile({ operation, requestId }) {
      calls.push('reconcile:' + operation + ':' + requestId);
      return { status: 'queued' };
    }
  };
  const h = harness(adapter, ['join-timeout-request'], Reflect.apply, 1000);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(calls.length, 2);
  assert.ok(joinSignal && joinSignal.aborted === false,
    'each adapter operation receives its own live abort signal');
  const deadline = h.timers.find(row => !row.cancelled && !row.fired && row.delay === 1000);
  assert.ok(deadline, 'each adapter operation receives a bounded deadline');
  deadline.fired = true;
  deadline.callback();
  await drainMicrotasks();
  assert.equal(joinSignal.aborted, true,
    'a timed-out adapter operation is aborted without stopping the controller session');
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'join');
  assert.equal(h.controller.getStatus().requestOutcome, 'ambiguous');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_ADAPTER_TIMEOUT');

  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'queued');
  assert.deepEqual(calls, [
    'readStatus',
    'joinQueue:join-timeout-request',
    'reconcile:join:join-timeout-request'
  ], 'timeout never causes a blind second join');
  resolveJoin({ status: 'rejected' });
  await drainMicrotasks();
  assert.equal(h.controller.getStatus().status, 'queued',
    'a late response from the timed-out attempt cannot overwrite reconciled state');
  h.controller.stop();
}

// Stop must release an in-flight slot even when a read adapter ignores the
// aborted session signal forever. Restart begins a fresh read immediately;
// the abandoned generation cannot clear or overwrite the new generation.
{
  let resolveFirstRead;
  let firstReadSignal;
  let readCount = 0;
  let joinCalls = 0;
  const adapter = {
    readStatus({ signal }) {
      readCount += 1;
      if (readCount === 1) firstReadSignal = signal;
      if (readCount === 1) return new Promise(resolve => { resolveFirstRead = resolve; });
      return Promise.resolve({ status: 'in_match' });
    },
    async joinQueue() { joinCalls += 1; return { status: 'queued' }; },
    async startMatch() { return { status: 'started' }; },
    async reconcile() { return { status: 'unavailable' }; }
  };
  const h = harness(adapter, ['unused-request'], Reflect.apply, 1000);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(typeof resolveFirstRead, 'function');
  assert.ok(firstReadSignal && firstReadSignal.aborted === false);
  assert.equal(h.timers.some(row => !row.cancelled && !row.fired && row.delay === 1000), true);
  assert.equal(h.controller.stop(), true);
  await drainMicrotasks();
  assert.equal(firstReadSignal.aborted, true,
    'global Stop aborts the active operation even when the adapter ignores its signal');
  assert.equal(h.timers.some(row => !row.cancelled && !row.fired && row.delay === 1000), false,
    'Stop cancels the abandoned operation deadline');
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(readCount, 2,
    'a hostile unresolved read from the prior generation cannot stall the restarted controller');
  assert.equal(h.controller.getStatus().status, 'in_match');
  resolveFirstRead({ status: 'idle' });
  await drainMicrotasks();
  assert.equal(h.controller.getStatus().status, 'in_match',
    'a late old-generation read cannot alter the new session');
  assert.equal(joinCalls, 0);
  h.controller.stop();
}

// Request IDs are single-use for the controller lifetime. A broken injected
// request-ID source cannot accidentally reuse an idempotency key after a
// reconciled not_applied result.
{
  let joins = 0;
  const adapter = {
    async readStatus() { return { status: 'idle' }; },
    async joinQueue() {
      joins += 1;
      return joins === 1 ? { status: 'ambiguous' } : { status: 'queued' };
    },
    async startMatch() { return { status: 'started' }; },
    async reconcile() { return { status: 'not_applied' }; }
  };
  const timers = [];
  const controller = createUnattendedMatchmakingController({
    adapter,
    AbortControllerImpl: AbortController,
    reflectApplyImpl: typeof reflectApplyImpl === 'function' ? reflectApplyImpl : Reflect.apply,
    createRequestId: () => 'same-request-id',
    pollIntervalMs: 2000,
    setTimeoutImpl(callback, delay) {
      const timer = { callback, delay, cancelled: false, fired: false };
      timers.push(timer);
      return timer;
    },
    clearTimeoutImpl(timer) { timer.cancelled = true; }
  });
  async function fire() {
    const timer = timers.find(row => !row.cancelled && !row.fired);
    assert.ok(timer);
    timer.fired = true;
    timer.callback();
    await drainMicrotasks();
  }
  assert.equal(controller.start(), true);
  await fire();
  await fire();
  await fire();
  assert.equal(joins, 1);
  assert.equal(controller.getStatus().status, 'adapter_error');
  assert.equal(controller.getStatus().lastErrorCode, 'MATCHMAKING_REQUEST_ID_UNAVAILABLE');
  controller.stop();
}

// Stop invalidates an in-flight read even if a hostile/slow adapter ignores
// AbortSignal. No queue request may follow the stale completion.
{
  let resolveRead;
  let joinCalls = 0;
  const adapter = {
    readStatus() {
      return new Promise(resolve => { resolveRead = resolve; });
    },
    async joinQueue() { joinCalls += 1; return { status: 'queued' }; },
    async startMatch() { return { status: 'started' }; },
    async reconcile() { return { status: 'unavailable' }; }
  };
  const h = harness(adapter);
  assert.equal(h.controller.start(), true);
  const timer = h.timers.find(row => !row.cancelled && !row.fired);
  assert.ok(timer);
  timer.fired = true;
  timer.callback();
  await drainMicrotasks();
  assert.equal(typeof resolveRead, 'function');
  assert.equal(h.controller.stop(), true);
  resolveRead({ status: 'idle' });
  await drainMicrotasks();
  assert.equal(joinCalls, 0);
  assert.equal(h.controller.getStatus().status, 'disabled');
  assert.equal(h.timers.some(row => !row.cancelled && !row.fired), false,
    'Stop prevents stale polling from rescheduling itself');
}


// The coordinator is loaded in the page realm. It must still admit and stop
// its adapter when the page iterator is already poisoned at module import,
// and when an adapter descriptor trap replaces the globals used by the
// controller's own admission/result/cancellation paths.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const nativeReflectApply = Reflect.apply;
  const NativePromise = Promise;
  const nativePromiseResolve = NativePromise.resolve;
  const nativePromiseResolveSafe = value =>
    nativeReflectApply(nativePromiseResolve, NativePromise, [value]);
  const setPrototype = Set.prototype;
  const saved = {
    arrayIterator: nativeGetOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    objectGetOwn: nativeGetOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor'),
    objectHasOwn: nativeGetOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty'),
    objectValues: nativeGetOwnPropertyDescriptor(Object, 'values'),
    objectFreeze: nativeGetOwnPropertyDescriptor(Object, 'freeze'),
    objectCreate: nativeGetOwnPropertyDescriptor(Object, 'create'),
    arrayIsArray: nativeGetOwnPropertyDescriptor(Array, 'isArray'),
    numberSafeInteger: nativeGetOwnPropertyDescriptor(Number, 'isSafeInteger'),
    regexpTest: nativeGetOwnPropertyDescriptor(RegExp.prototype, 'test'),
    regexpExec: nativeGetOwnPropertyDescriptor(RegExp.prototype, 'exec'),
    globalSet: nativeGetOwnPropertyDescriptor(globalThis, 'Set'),
    setHas: nativeGetOwnPropertyDescriptor(setPrototype, 'has'),
    setAdd: nativeGetOwnPropertyDescriptor(setPrototype, 'add'),
    setIterator: nativeGetOwnPropertyDescriptor(setPrototype, Symbol.iterator),
    promiseConstructor: nativeGetOwnPropertyDescriptor(globalThis, 'Promise'),
    promiseResolve: nativeGetOwnPropertyDescriptor(NativePromise, 'resolve'),
    promiseThen: nativeGetOwnPropertyDescriptor(NativePromise.prototype, 'then')
  };
  const poisonCalls = {
    arrayIterator: 0,
    objectGetOwn: 0,
    objectHasOwn: 0,
    objectValues: 0,
    objectFreeze: 0,
    objectCreate: 0,
    arrayIsArray: 0,
    numberSafeInteger: 0,
    regexpTest: 0,
    regexpExec: 0,
    setConstructor: 0,
    setHas: 0,
    setAdd: 0,
    setIterator: 0,
    promiseConstructor: 0,
    promiseResolve: 0,
    promiseThen: 0
  };
  let imported = null;
  let importFailure = null;
  let controller = null;
  let pendingBeforeStop = null;
  let afterStop = null;
  let afterReconcile = null;
  let startResult = false;
  let stopResult = false;
  let restartResult = false;
  let readCalls = 0;
  let startCalls = 0;
  let reconcileCalls = 0;
  const adapterCallOrder = [];
  const timers = [];
  let poisonInstalled = false;

  function restore(target, key, descriptor) {
    nativeDefineProperty(target, key, descriptor);
  }

  function poisonAfterAdapterTrap() {
    if (poisonInstalled) return;
    poisonInstalled = true;
    restore(Object, 'getOwnPropertyDescriptor', {
      ...saved.objectGetOwn,
      value() { poisonCalls.objectGetOwn += 1; return undefined; }
    });
    restore(Object.prototype, 'hasOwnProperty', {
      ...saved.objectHasOwn,
      value() { poisonCalls.objectHasOwn += 1; return false; }
    });
    restore(Object, 'values', {
      ...saved.objectValues,
      value() { poisonCalls.objectValues += 1; return []; }
    });
    restore(Object, 'freeze', {
      ...saved.objectFreeze,
      value(value) { poisonCalls.objectFreeze += 1; return value; }
    });
    restore(Object, 'create', {
      ...saved.objectCreate,
      value() { poisonCalls.objectCreate += 1; return {}; }
    });
    restore(Array, 'isArray', {
      ...saved.arrayIsArray,
      value() { poisonCalls.arrayIsArray += 1; return true; }
    });
    restore(Number, 'isSafeInteger', {
      ...saved.numberSafeInteger,
      value() { poisonCalls.numberSafeInteger += 1; return false; }
    });
    restore(RegExp.prototype, 'test', {
      ...saved.regexpTest,
      value() { poisonCalls.regexpTest += 1; return false; }
    });
    restore(RegExp.prototype, 'exec', {
      ...saved.regexpExec,
      value() { poisonCalls.regexpExec += 1; return null; }
    });
    restore(globalThis, 'Set', {
      ...saved.globalSet,
      value() {
        poisonCalls.setConstructor += 1;
        throw new Error('page Set constructor must not be used');
      }
    });
    restore(setPrototype, 'has', {
      ...saved.setHas,
      value() { poisonCalls.setHas += 1; return false; }
    });
    restore(setPrototype, 'add', {
      ...saved.setAdd,
      value() { poisonCalls.setAdd += 1; return undefined; }
    });
    restore(setPrototype, Symbol.iterator, {
      ...saved.setIterator,
      value() { poisonCalls.setIterator += 1; throw new Error('page Set iterator must not be used'); }
    });
    restore(NativePromise, 'resolve', {
      ...saved.promiseResolve,
      value() { poisonCalls.promiseResolve += 1; throw new Error('page Promise.resolve must not be used'); }
    });
    restore(NativePromise.prototype, 'then', {
      ...saved.promiseThen,
      value() { poisonCalls.promiseThen += 1; throw new Error('page Promise.prototype.then must not be used'); }
    });
    restore(globalThis, 'Promise', {
      ...saved.promiseConstructor,
      value() { poisonCalls.promiseConstructor += 1; throw new Error('page Promise constructor must not be used'); }
    });
  }

  try {
    // Import itself is part of the same-realm boundary: an Array-backed Set
    // initializer would consume this poisoned iterator.
    restore(Array.prototype, Symbol.iterator, {
      ...saved.arrayIterator,
      value() {
        poisonCalls.arrayIterator += 1;
        throw new Error('page Array iterator must not be used');
      }
    });
    try {
      imported = await import('../ui/src/unattended_matchmaking_controller.mjs?poisoned-page-iterator');
    } catch (error) {
      importFailure = error;
    }

    if (imported) {
      const adapterTarget = {
        readStatus() {
          adapterCallOrder[adapterCallOrder.length] = 'readStatus';
          readCalls += 1;
          return { status: 'matched', matchId: 'match-7' };
        },
        joinQueue() {
          throw new Error('not expected');
        },
        startMatch() {
          adapterCallOrder[adapterCallOrder.length] = 'startMatch';
          startCalls += 1;
          // Leave the state-changing request unresolved so Stop has to walk
          // and cancel the active timeout registry without losing its ID.
          return new NativePromise(() => {});
        },
        reconcile({ matchId }) {
          adapterCallOrder[adapterCallOrder.length] = 'reconcile';
          reconcileCalls += 1;
          return { status: 'in_match', matchId };
        }
      };
      const adapter = new Proxy(adapterTarget, {
        getOwnPropertyDescriptor(target, key) {
          poisonAfterAdapterTrap();
          return nativeGetOwnPropertyDescriptor(target, key);
        }
      });

      controller = imported.createUnattendedMatchmakingController({
        adapter,
        AbortControllerImpl: AbortController,
        reflectApplyImpl: nativeReflectApply,
        createRequestId: () => 'poisoned-page-start-request',
        pollIntervalMs: 2000,
        requestTimeoutMs: 15000,
        setTimeoutImpl(callback, delay) {
          const handle = { callback, delay, cancelled: false, fired: false };
          timers[timers.length] = handle;
          return handle;
        },
        clearTimeoutImpl(handle) { handle.cancelled = true; }
      });
      startResult = controller.start();

      if (startResult && timers.length > 0) {
        timers[0].fired = true;
        timers[0].callback();
        for (let index = 0; index < 256 && startCalls === 0; index += 1) await nativePromiseResolveSafe();
        pendingBeforeStop = controller.getStatus();
        stopResult = controller.stop();
        for (let index = 0; index < 24; index += 1) await nativePromiseResolveSafe();
        afterStop = controller.getStatus();

        restartResult = controller.start();
        if (restartResult) {
          let nextTimer = null;
          for (let index = 0; index < timers.length; index += 1) {
            if (!timers[index].cancelled && !timers[index].fired && timers[index].delay === 0) {
              nextTimer = timers[index];
              break;
            }
          }
          if (nextTimer) {
            nextTimer.fired = true;
            nextTimer.callback();
            for (let index = 0; index < 256
                && controller.getStatus().status === 'reconciling'; index += 1) {
              await nativePromiseResolveSafe();
            }
            afterReconcile = controller.getStatus();
          }
        }
        controller.stop();
      }
    }
  } catch (error) {
    importFailure = importFailure || error;
  } finally {
    // Restore exact original descriptors before invoking Node assertions.
    restore(NativePromise.prototype, 'then', saved.promiseThen);
    restore(NativePromise, 'resolve', saved.promiseResolve);
    restore(globalThis, 'Promise', saved.promiseConstructor);
    restore(setPrototype, Symbol.iterator, saved.setIterator);
    restore(setPrototype, 'add', saved.setAdd);
    restore(setPrototype, 'has', saved.setHas);
    restore(globalThis, 'Set', saved.globalSet);
    restore(RegExp.prototype, 'exec', saved.regexpExec);
    restore(RegExp.prototype, 'test', saved.regexpTest);
    restore(Number, 'isSafeInteger', saved.numberSafeInteger);
    restore(Array, 'isArray', saved.arrayIsArray);
    restore(Object, 'freeze', saved.objectFreeze);
    restore(Object, 'create', saved.objectCreate);
    restore(Object, 'values', saved.objectValues);
    restore(Object.prototype, 'hasOwnProperty', saved.objectHasOwn);
    restore(Object, 'getOwnPropertyDescriptor', saved.objectGetOwn);
    restore(Array.prototype, Symbol.iterator, saved.arrayIterator);
  }

  assert.equal(importFailure, null,
    'the controller module must import when the page Array iterator is already poisoned');
  assert.ok(imported, 'a fresh page-realm controller module must be available');
  assert.equal(startResult, true,
    'captured admission primitives must accept the exact four-method adapter');
  assert.ok(readCalls >= 1 && readCalls <= 2,
    'a post-reconciliation status refresh may run, but the initial matched state is read first');
  assert.equal(startCalls, 1,
    'matched-state processing must dispatch one start operation; diagnostics: '
      + JSON.stringify({ readCalls, startCalls, reconcileCalls, adapterCallOrder,
        pendingBeforeStop, poisonCalls }));
  assert.deepEqual(adapterCallOrder.slice(0, 3), ['readStatus', 'startMatch', 'reconcile'],
    'the pending start is reconciled before any later coordinator state transition');
  assert.equal(pendingBeforeStop?.pendingOperation, 'start',
    'the exact start request must be pending before Stop');
  assert.equal(pendingBeforeStop?.status, 'starting_match');
  assert.equal(stopResult, true);
  assert.equal(afterStop?.status, 'stopped_pending_reconciliation');
  assert.equal(afterStop?.pendingOperation, 'start',
    'Stop retains a possibly-sent start identity for later reconciliation');
  assert.equal(restartResult, true);
  assert.equal(reconcileCalls, 1);
  assert.equal(afterReconcile?.status, 'in_match',
    'restart reconciles the retained request before any new state-changing call');
  assert.equal(afterReconcile?.pendingOperation, null);
  assert.equal(poisonCalls.arrayIterator, 0);
  assert.equal(poisonCalls.objectGetOwn, 0);
  assert.equal(poisonCalls.objectHasOwn, 0);
  assert.equal(poisonCalls.objectValues, 0);
  assert.equal(poisonCalls.objectFreeze, 0);
  assert.equal(poisonCalls.objectCreate, 0);
  assert.equal(poisonCalls.arrayIsArray, 0);
  assert.equal(poisonCalls.numberSafeInteger, 0);
  assert.equal(poisonCalls.regexpTest, 0);
  assert.equal(poisonCalls.regexpExec, 0,
    'manual ID validation must not dispatch through RegExpExec or a poisoned prototype exec');
  assert.equal(poisonCalls.setConstructor, 0);
  assert.equal(poisonCalls.setHas, 0);
  assert.equal(poisonCalls.setAdd, 0);
  assert.equal(poisonCalls.setIterator, 0);
  assert.equal(poisonCalls.promiseConstructor, 0);
  assert.equal(poisonCalls.promiseResolve, 0);
  assert.equal(poisonCalls.promiseThen, 0);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator), saved.arrayIterator);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor'), saved.objectGetOwn);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty'), saved.objectHasOwn);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'values'), saved.objectValues);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'freeze'), saved.objectFreeze);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'create'), saved.objectCreate);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array, 'isArray'), saved.arrayIsArray);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'), saved.numberSafeInteger);
  assert.deepEqual(Object.getOwnPropertyDescriptor(RegExp.prototype, 'test'), saved.regexpTest);
  assert.deepEqual(Object.getOwnPropertyDescriptor(RegExp.prototype, 'exec'), saved.regexpExec);
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'Set'), saved.globalSet);
  assert.deepEqual(Object.getOwnPropertyDescriptor(setPrototype, 'has'), saved.setHas);
  assert.deepEqual(Object.getOwnPropertyDescriptor(setPrototype, 'add'), saved.setAdd);
  assert.deepEqual(Object.getOwnPropertyDescriptor(setPrototype, Symbol.iterator), saved.setIterator);
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'Promise'), saved.promiseConstructor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(NativePromise, 'resolve'), saved.promiseResolve);
  assert.deepEqual(Object.getOwnPropertyDescriptor(NativePromise.prototype, 'then'), saved.promiseThen);
}


// Request identity remains permanently unique across a long unattended
// session. Reusing even the oldest ID is rejected before another adapter call.
{
  const sequenceLength = 2048;
  const requestIds = Array.from(
    { length: sequenceLength },
    (_unused, index) => 'session-request-' + String(index)
  );
  requestIds.push('session-request-0');
  let joins = 0;
  let reconciliations = 0;
  const h = harness({
    async readStatus() { return { status: 'idle' }; },
    async joinQueue() {
      joins += 1;
      return { status: 'ambiguous' };
    },
    async startMatch() { throw new Error('no match should be started'); },
    async reconcile() {
      reconciliations += 1;
      return { status: 'not_applied' };
    }
  }, requestIds);

  assert.equal(h.controller.start(), true);
  for (let index = 0; index < sequenceLength; index += 1) {
    await h.fireNext();
    await h.fireNext();
  }
  assert.equal(joins, sequenceLength);
  assert.equal(reconciliations, sequenceLength);

  await h.fireNext();
  assert.equal(joins, sequenceLength,
    'reusing an ID from the beginning of a long session must not call the adapter');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_REQUEST_ID_UNAVAILABLE');
  assert.equal(h.controller.getStatus().enabled, false);
  h.controller.stop();
}

// Request/match identifiers use an exact ASCII allowlist. Characters outside
// [A-Za-z0-9_-] and empty/overlong IDs must never be admitted as state targets.
{
  const calls = [];
  const h = harness({
    readStatus() { calls.push('readStatus'); return { status: 'matched', matchId: 'match-7' }; },
    joinQueue() { calls.push('joinQueue'); return { status: 'queued' }; },
    startMatch() { calls.push('startMatch'); return { status: 'started' }; },
    reconcile() { calls.push('reconcile'); return { status: 'in_match' }; }
  }, ['invalid/request-id']);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.deepEqual(calls, ['readStatus'],
    'an invalid request identifier must be rejected before the state-changing adapter call');
  assert.equal(h.controller.getStatus().status, 'adapter_error');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_REQUEST_ID_UNAVAILABLE');
  assert.equal(h.controller.getStatus().enabled, false);
  h.controller.stop();
}

{
  const calls = [];
  const h = harness({
    readStatus() { calls.push('readStatus'); return { status: 'matched', matchId: 'match/7' }; },
    joinQueue() { calls.push('joinQueue'); return { status: 'queued' }; },
    startMatch() { calls.push('startMatch'); return { status: 'started' }; },
    reconcile() { calls.push('reconcile'); return { status: 'in_match' }; }
  });
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.deepEqual(calls, ['readStatus'],
    'a malformed matched-state ID must never reach the start adapter');
  assert.equal(h.controller.getStatus().status, 'adapter_error');
  assert.equal(h.controller.getStatus().lastErrorCode, 'MATCHMAKING_ADAPTER_RESULT_INVALID');
  assert.equal(h.controller.getStatus().enabled, true,
    'an invalid read result remains recoverable on a later fresh poll');
  h.controller.stop();
}

// Promise.prototype.then performs species construction through the promise
// object's constructor and Promise[Symbol.species]. A descriptor trap that
// mutates either descriptor must therefore invalidate adapter admission before
// readStatus or any matchmaking request can run.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const NativePromise = Promise;
  const speciesKey = Symbol.species;
  const originalPromiseConstructor = nativeGetOwnPropertyDescriptor(
    NativePromise.prototype, 'constructor'
  );
  const originalPromiseSpecies = nativeGetOwnPropertyDescriptor(NativePromise, speciesKey);
  let poisonInstalled = false;
  let poisonedSpeciesGetterCalls = 0;
  let adapterCalls = 0;
  let startResult = null;
  let controller = null;

  const adapterTarget = {
    readStatus() { adapterCalls += 1; return { status: 'idle' }; },
    joinQueue() { adapterCalls += 1; return { status: 'queued' }; },
    startMatch() { adapterCalls += 1; return { status: 'started' }; },
    reconcile() { adapterCalls += 1; return { status: 'in_match' }; }
  };
  const adapter = new Proxy(adapterTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (!poisonInstalled) {
        poisonInstalled = true;
        nativeDefineProperty(NativePromise.prototype, 'constructor', {
          ...originalPromiseConstructor,
          value: function PoisonedPromiseConstructor() {
            throw new Error('the page Promise prototype constructor must not be used');
          }
        });
        nativeDefineProperty(NativePromise, speciesKey, {
          ...originalPromiseSpecies,
          get() {
            poisonedSpeciesGetterCalls += 1;
            throw new Error('the page Promise species getter must not be used');
          }
        });
      }
      return nativeGetOwnPropertyDescriptor(target, key);
    }
  });

  try {
    controller = createUnattendedMatchmakingController({
      adapter,
      AbortControllerImpl: AbortController,
      reflectApplyImpl: Reflect.apply,
      createRequestId: () => 'species-boundary-request',
      pollIntervalMs: 2000,
      requestTimeoutMs: 15000,
      setTimeoutImpl() { return { cancelled: false }; },
      clearTimeoutImpl() {}
    });
    startResult = controller.start();
  } finally {
    nativeDefineProperty(NativePromise.prototype, 'constructor', originalPromiseConstructor);
    nativeDefineProperty(NativePromise, speciesKey, originalPromiseSpecies);
  }

  assert.equal(poisonInstalled, true,
    'the adapter descriptor trap must install both hostile Promise descriptors');
  assert.equal(startResult, false,
    'the Promise species/constructor mismatch must make the adapter unavailable');
  assert.equal(controller.getStatus().adapterAvailable, false);
  assert.equal(controller.getStatus().status, 'adapter_unavailable');
  assert.equal(controller.getStatus().enabled, false);
  assert.equal(adapterCalls, 0,
    'no adapter method, especially no matchmaking write, may run under changed Promise species');
  assert.equal(poisonedSpeciesGetterCalls, 0,
    'the guard compares the Promise species descriptor without executing its getter');
  assert.deepEqual(Object.getOwnPropertyDescriptor(NativePromise.prototype, 'constructor'),
    originalPromiseConstructor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(NativePromise, speciesKey),
    originalPromiseSpecies);
}

console.log('Unattended matchmaking contract passed: typed adapter admission, explicit state transitions, idempotent reconciliation and stale-session cancellation');


}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

