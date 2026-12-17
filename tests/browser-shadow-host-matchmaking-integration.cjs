'use strict';

const assert = require('node:assert/strict');

async function main() {
  const [{ createVeyraBrowserShadowHost }, { createUnattendedMatchmakingController }] =
    await Promise.all([
      import('../ui/src/browser-shadow-host.mjs'),
      import('../ui/src/unattended_matchmaking_controller.mjs')
    ]);

  const timers = [];
  const calls = [];
  const adapter = {
    async readStatus() {
      calls.push('readStatus');
      return { status: 'idle' };
    },
    async joinQueue({ requestId }) {
      calls.push('joinQueue:' + requestId);
      return { status: 'queued' };
    },
    async startMatch() {
      calls.push('startMatch');
      return { status: 'started' };
    },
    async reconcile() {
      calls.push('reconcile');
      return { status: 'unavailable' };
    }
  };
  const host = createVeyraBrowserShadowHost({
    engineApi: {
      createGameClientActionTransport() { throw new Error('shadow transport is not started by this test'); },
      createGameClientAutoPlayer() { throw new Error('shadow auto-player is not started by this test'); },
      createCurrentViewerNativeLegalActionProvider() { throw new Error('not expected'); },
      productionSubmissionStatus: {
        enabled: false,
        code: 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED'
      },
      production: { submissionEnabled: false, modelAccepted: false }
    },
    locationRef: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    getStartContext() { return null; },
    fetchImpl: async () => { throw new Error('no live request is permitted in this test'); },
    AbortControllerImpl: AbortController,
    reflectApplyImpl: Reflect.apply,
    URLCtor: URL,
    URLSearchParamsCtor: URLSearchParams,
    setTimeoutImpl(callback, delay) {
      const timer = { callback, delay, cancelled: false };
      timers.push(timer);
      return timer;
    },
    clearTimeoutImpl(timer) { timer.cancelled = true; },
    nowImpl: () => 1000,
    matchmakingApi: { createUnattendedMatchmakingController },
    matchmakingAdapter: adapter,
    createMatchmakingRequestId: () => 'browser-host-request-1'
  });

  const initial = host.getStatus();
  assert.equal(initial.shadowAvailable, true);
  assert.deepEqual(initial.matchmaking, {
    status: 'disabled',
    adapterAvailable: true,
    enabled: false,
    queueState: 'not_observed',
    pendingOperation: null,
    requestOutcome: 'not_sent',
    lastErrorCode: null
  });

  assert.equal(host.startUnattendedMatchmaking(), true);
  const startStatus = host.getStatus().matchmaking;
  assert.equal(startStatus.enabled, true);
  assert.equal(startStatus.status, 'checking_queue');

  const scheduled = timers.find(timer => !timer.cancelled);
  assert.ok(scheduled, 'the browser host uses the coordinator scheduler');
  assert.equal(scheduled.delay, 0);
  assert.equal(host.stopShadow(), false,
    'stopping Shadow observation does not stop an independent matchmaking session');
  assert.equal(host.getStatus().matchmaking.enabled, true,
    'the unattended controller remains enabled after Shadow stops');
  assert.equal(scheduled.cancelled, false,
    'Shadow stop leaves the matchmaking controller timer scheduled');
  scheduled.callback();
  for (let index = 0; index < 16; index += 1) await Promise.resolve();

  const afterQueue = host.getStatus().matchmaking;
  assert.equal(afterQueue.enabled, true);
  assert.equal(afterQueue.status, 'queued');
  assert.equal(afterQueue.requestOutcome, 'accepted');
  assert.deepEqual(calls, ['readStatus', 'joinQueue:browser-host-request-1']);

  assert.equal(host.stop(), true,
    'global Stop reports the active matchmaking controller it actually stopped');
  assert.equal(host.getStatus().matchmaking.enabled, false,
    'the global host Stop disables the independent matchmaking controller');
  assert.equal(host.getStatus().matchmaking.status, 'disabled');
  assert.equal(host.startUnattendedMatchmaking(), true,
    'the separate matchmaking control can restart after an explicit Stop');
  assert.equal(host.stopUnattendedMatchmaking(), true);
  assert.equal(host.getStatus().matchmaking.enabled, false);
  assert.equal(host.stop(), false);

  console.log('Browser host matchmaking integration passed: Shadow-only stop isolation, fake queue adapter, explicit independent enable/disable and global Stop');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
