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
        : { status: 'in_match' };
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

// Reconciliation may discover a match for an ambiguous join, but it may not
// replace the identity of a pending start. A changed ID keeps the original
// start unresolved; a later same-ID reconciliation can safely resume it.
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
      return reconcileCount === 1
        ? { status: 'matched', matchId: 'match-other' }
        : { status: 'matched', matchId: 'match-bound' };
    }
  };
  const h = harness(adapter, ['start-before-reconcile', 'start-after-reconcile']);
  assert.equal(h.controller.start(), true);
  await h.fireNext();
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  await h.fireNext();
  assert.equal(h.controller.getStatus().status, 'ambiguous_reconciliation_required');
  assert.equal(h.controller.getStatus().pendingOperation, 'start');
  assert.equal(h.controller.getStatus().lastRequestOutcome, 'ambiguous');
  await h.fireNext();
  const reconcileCalls = calls.filter(row => row.method === 'reconcile');
  assert.deepEqual(reconcileCalls.map(row => row.matchId), ['match-bound', 'match-bound']);
  assert.equal(h.controller.getStatus().status, 'matched');
  assert.equal(h.controller.getStatus().pendingOperation, null);
  await h.fireNext();
  const startCalls = calls.filter(row => row.method === 'startMatch');
  assert.deepEqual(startCalls.map(row => row.matchId), ['match-bound', 'match-bound']);
  assert.equal(h.controller.getStatus().status, 'in_match');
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

console.log('Unattended matchmaking contract passed: typed adapter admission, explicit state transitions, idempotent reconciliation and stale-session cancellation');


}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

