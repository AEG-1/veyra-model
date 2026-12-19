'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { setImmediate: nextTurn } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');
global.__require = id => require(path.join(root, id));

const observationAdapter = require('../runtime/adapters/game_client_observation_transport.js');
const { createLiveCombatStatObservationLedgerResearch246 } = require('../runtime/adapters/live_combat_stat_observation.js');
const decisionKernel = require('../src/entry/player_decision_kernel.js');
const { createVeyraBrowserShadowHost } = require('../ui/src/browser-shadow-host.mjs');

function battlePayload(logs, lastLogId) {
  return {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'u-1',
      in_match: true,
      alive: true,
      tokens: 10,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills: [{
        id: 'live-skill-0',
        name: 'Slash',
        target: 'enemy',
        cost: 0,
        resource_cost: 0,
        requires_full_resource: 0
      }]
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: { '1': {
        key: 'ally:1',
        user_id: 'u-1',
        username: 'Hero Alpha',
        alive: true,
        hp: 100,
        hp_max: 100,
        role: 'Warrior',
        advanced_class_name: 'Warrior',
        tokens: 10,
        tokens_max: 10,
        advanced_resource: 0,
        advanced_resource_max: 100,
        advanced_resource_name: 'Rage'
      } } },
      enemy: { players_by_num: { '1': {
        key: 'enemy:1',
        username: 'Hero Beta',
        alive: true,
        hp: 100,
        hp_max: 100,
        role: 'Warrior',
        advanced_class_name: 'Warrior'
      } } }
    },
    last_log_id: lastLogId,
    new_logs: logs
  };
}

function timeoutThenActionRows() {
  return [
    { id: 1, kind: 'turn', content: 'Hero Alpha takes the turn.' },
    { id: 2, kind: 'system', content: 'Hero Alpha runs out of time and lets the battle AI act.' },
    {
      id: 3,
      kind: 'attack',
      content: 'Hero Alpha used Slash on Hero Beta - hit.',
      details: {
        kind: 'attack',
        actor: { key: 'ally:1', side: 'ally', name: 'Hero Alpha' },
        target: { key: 'enemy:1', side: 'enemy', name: 'Hero Beta' },
        skill: { id: 'live-skill-0', name: 'Slash' }
      }
    }
  ];
}

async function testR249DelegatesExactlyOnceAndPreservesAbortSignal() {
  const payload = battlePayload(timeoutThenActionRows(), 3);
  const requests = [];
  const observations = [];
  const errors = [];
  const r246 = createLiveCombatStatObservationLedgerResearch246();
  const observedBatches = [];
  const ledger = {
    ingest(...args) {
      const batch = r246.ingest(...args);
      observedBatches.push(batch);
      return batch;
    },
    snapshot(...args) { return r246.snapshot(...args); },
    reset(...args) { return r246.reset?.(...args); }
  };
  const baseTransport = {
    async readBattleState(matchId, sinceLogId, options) {
      requests.push({ matchId, sinceLogId, options });
      return payload;
    },
    async reconcileFreshState(...args) { return { args, reconciliationBlocked: false }; },
    async submit(...args) { return { status: 'delegated', args }; }
  };
  const observed = observationAdapter.createGameClientObservationTransportResearch249({
    transport: baseTransport,
    matchId: 7001,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    ledger,
    onObservation: observation => observations.push(observation),
    onObservationError: error => errors.push(error)
  });
  const controller = new AbortController();
  const returned = await observed.readBattleState(7001, 0, { signal: controller.signal });

  assert.strictEqual(returned, payload,
    'R249 returns the exact R245 payload object; it does not clone, replace or decorate it');
  assert.equal(requests.length, 1, 'one R249 read delegates to exactly one existing state read');
  assert.equal(requests[0].matchId, 7001);
  assert.equal(requests[0].sinceLogId, 0);
  assert.strictEqual(requests[0].options.signal, controller.signal,
    'the exact lifecycle AbortSignal reaches the underlying R245 state read');
  assert.equal(observations.length, 1);
  assert.equal(errors.length, 0);
  assert.equal(observations[0].turnCycleObservation.status, 'accepted');
  assert.equal(observations[0].turnCycleObservation.accepted, true);
  assert.equal(observedBatches.length, 1, 'R249 must ingest one normalized R246 response batch');
  assert.deepEqual(observedBatches[0].logRows.map(row => ({ logId: row.logId, content: row.content })), [
    { logId: 1, content: 'Hero Alpha takes the turn.' },
    { logId: 2, content: 'Hero Alpha runs out of time and lets the battle AI act.' },
    { logId: 3, content: 'Hero Alpha used Slash on Hero Beta - hit.' }
  ], 'R246 must preserve the same-response marker, timeout and action text for R439');
  assert.equal(observations[0].turnCycleObservation.ledger.roster.length, 2,
    'R439 must resolve the owner marker against the same-response two-unit roster');
  assert.ok(Array.isArray(observations[0].turnCycleObservation.ledger?.ownerTurns),
    'R439 snapshot must expose ownerTurns; keys=' + JSON.stringify(Object.keys(observations[0].turnCycleObservation.ledger || {}))
      + '; frameLogCount=' + String(observations[0].frame?.eventEvidence?.logRows?.length ?? 'not-exposed'));
  assert.equal(observations[0].turnCycleObservation.ledger.ownerTurns[0].classification,
    'timeout_ai_action_observed');
  const responseSequence = observations[0].frame?.eventEvidence?.responseEventSequence;
  assert.ok(responseSequence,
    'R249 must surface the same-response R246 event sequence through its R248 frame');
  assert.equal(responseSequence.sourceResponse.identityKnownness,
    'same_exact_response_as_r244_snapshot');
  assert.deepEqual(responseSequence.events.map(event => ({
    logId: event.logId,
    responseOrdinal: event.responseOrdinal,
    eventKind: event.eventKind,
    actorRef: event.actorRef,
    targetRef: event.targetRef,
    actionIndex: event.actionIndex,
    eventOrder: event.eventOrder,
    decisionEligible: event.decisionEligible
  })), [
    { logId: 1, responseOrdinal: 0, eventKind: null, actorRef: null, targetRef: null,
      actionIndex: null, eventOrder: null, decisionEligible: false },
    { logId: 2, responseOrdinal: 1, eventKind: null, actorRef: null, targetRef: null,
      actionIndex: null, eventOrder: null, decisionEligible: false },
    { logId: 3, responseOrdinal: 2, eventKind: 'attack', actorRef: 'ally:1', targetRef: 'enemy:1',
      actionIndex: null, eventOrder: null, decisionEligible: false }
  ], 'R249 event evidence must preserve response-local position and roster binding without inventing chronology');
  assert.equal(responseSequence.ordering.actionChronologyAuthenticated, false);
  assert.equal(responseSequence.readiness.decisionPointReady, false);
  assert.equal(responseSequence.readiness.wprReady, false);
  assert.equal(observations[0].qualification.extraNetworkRequests, 0);
  assert.equal(observations[0].qualification.transportPayloadReturnedUnchanged, true);
  assert.equal(observations[0].qualification.strategicDecisionAuthorized, false);
  assert.equal(observations[0].qualification.productionReady, false);

  const delegatedSubmission = await observed.submit({ synthetic: true });
  assert.equal(delegatedSubmission.status, 'delegated');
  const delegatedReconciliation = await observed.reconcileFreshState(payload);
  assert.strictEqual(delegatedReconciliation.args[0], payload);
  assert.equal(requests.length, 1,
    'reconciliation and submit delegation do not issue another state read');
}

async function waitForObservation(host) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const value = host.getStatus().turnCycleObservation;
    if (value?.status === 'accepted' || value?.status === 'rejected_observation_only') return value;
    await nextTurn();
  }
  return host.getStatus().turnCycleObservation;
}

async function testInstalledShadowHostDisplaysSanitizedTurnCycleObservation() {
  const location = { href: 'https://game.example/pvp_battle.php?match_id=7001' };
  const payload = battlePayload(timeoutThenActionRows(), 3);
  const requests = [];
  const timers = [];
  let nextTimerId = 1;
  const host = createVeyraBrowserShadowHost({
    engineApi: decisionKernel,
    locationRef: location,
    URLCtor: URL,
    URLSearchParamsCtor: URLSearchParams,
    fetchImpl: async (url, options) => {
      requests.push({ url, method: options?.method });
      return {
        ok: true,
        status: 200,
        redirected: false,
        type: 'basic',
        url,
        json: async () => payload
      };
    },
    getStartContext: () => ({
      matchId: 7001,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      initialSinceLogId: 0
    }),
    setTimeoutImpl: (callback, delay) => {
      const timer = { id: nextTimerId++, callback, delay };
      timers.push(timer);
      return timer.id;
    },
    clearTimeoutImpl: id => {
      const index = timers.findIndex(timer => timer.id === id);
      if (index >= 0) timers.splice(index, 1);
    }
  });

  assert.equal(host.startShadow(), true);
  const observation = await waitForObservation(host);
  assert.equal(observation?.status, 'accepted');
  assert.equal(observation.accepted, true);
  assert.equal(observation.observedOwnerTurnCount, 1);
  assert.equal(observation.actionCount, 1);
  assert.equal(observation.timeoutMarkerCount, 1);
  assert.equal(observation.classificationCounts.timeout_ai_action_observed, 1);
  assert.equal(observation.historyBeginsAtLogZero, true);
  assert.equal(observation.fullMatchHistoryCertified, false);
  assert.equal(observation.extraNetworkRequests, 0);
  assert.equal(observation.observationOnly, true);
  assert.equal(observation.schedulerOrderCertified, false);
  assert.equal(observation.blankRotationInferred, false);
  assert.equal(observation.rotationPredictionAuthorized, false);
  assert.equal(observation.futureOpponentActionPredictionAuthorized, false);
  assert.equal(observation.serverLegalActionsEstablished, false);
  assert.equal(observation.trainingEligible, false);
  assert.equal(observation.realMatchQualified, false);

  assert.equal(requests.length, 1,
    'the installed host observes the existing poll response without adding another fetch');
  assert.deepEqual(requests.map(row => row.method), ['GET']);
  const status = host.getStatus();
  assert.equal(status.requestSent, false);
  assert.equal(status.productionSubmissionEnabled, false);
  assert.equal(status.modelAccepted, false);
  assert.equal(Object.hasOwn(status, 'activationAuthorized'), false,
    'read-only Shadow exposes the model-acceptance state without a separate activation approval field');
  assert.equal(status.turnCycleObservation.status, 'accepted');
  assert.deepEqual(status.turnCycleObservation, observation,
    'a second host status read preserves the same immutable sanitized R439 summary');
  assert.equal(status.turnCycleObservation.classificationCounts.timeout_ai_action_observed, 1,
    'the sanitized summary is exposed at host status, independently of the decision result');

  assert.deepEqual(status.responseEventSequence, {
    status: 'observed',
    sameResponseBound: true,
    responseCursorStatus: 'contiguous_response_batch_only',
    eventCount: 3,
    supportedEventKindCount: 1,
    unrecognizedEventKindCount: 0,
    unresolvedEventKindCount: 2,
    actorRosterBoundCount: 1,
    actorIdentityUnresolvedCount: 2,
    targetRosterBoundCount: 1,
    targetIdentityUnresolvedCount: 2,
    actionChronologyAuthenticated: false,
    decisionPointReady: false,
    wprReady: false,
    likelihoodsAssigned: false,
    observationOnly: true,
    extraNetworkRequests: 0,
    strategicDecisionAuthorized: false,
    fullMatchHistoryCertified: false,
    trainingEligible: false,
    realMatchQualified: false
  }, 'Shadow status publishes only bounded response-event counts and explicit non-readiness');
  assert.equal(Object.isFrozen(status.responseEventSequence), true);
  const publicEventSummary = JSON.stringify(status.responseEventSequence);
  for (const privateValue of ['7001', 'live-response:', 'ally:1', 'enemy:1',
    'Hero Alpha', 'Hero Beta', 'Slash', 'live-skill-0']) {
    assert.equal(publicEventSummary.includes(privateValue), false,
      'response-event browser summary excludes IDs, actor/target refs, names and skill identities: ' + privateValue);
  }

  const publicStatus = JSON.stringify(status);
  for (const privateValue of ['u-1', 'ally:1', 'enemy:1', 'Hero Alpha', 'Hero Beta', 'Slash', 'live-skill-0']) {
    assert.equal(publicStatus.includes(privateValue), false,
      'browser diagnostics do not expose raw account, actor, target, skill or client inventory values: ' + privateValue);
  }

  // The host must not retain a previous successful sequence after the next
  // response fails R246 sequence validation. This prevents stale evidence from
  // being displayed as if it were bound to the most recent poll.
  payload.new_logs[2].id = payload.new_logs[1].id;
  assert.equal(host.tickNow(), true,
    'the installed Shadow poller accepts a refresh after the first response');
  let rejectedSequenceCleared = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const afterRejectedObservation = host.getStatus();
    if (afterRejectedObservation.responseEventSequence === null
        && afterRejectedObservation.turnCycleObservationError?.status === 'rejected_observation_only') {
      rejectedSequenceCleared = true;
      break;
    }
    await nextTurn();
  }
  assert.equal(rejectedSequenceCleared, true,
    'a rejected next-response sequence clears the previous sanitized response summary');
  const rejectedStatus = host.getStatus();
  assert.equal(rejectedStatus.requestSent, false);
  assert.equal(rejectedStatus.productionSubmissionEnabled, false);
  assert.equal(rejectedStatus.modelAccepted, false);
  assert.equal(requests.length, 2,
    'one rejected refresh performs only its ordinary state GET');

  assert.equal(host.stop(), true);
  assert.equal(host.getStatus().killSwitchEngaged, true);
  assert.equal(host.getStatus().requestSent, false);
  assert.equal(requests.length, 2,
    'Stop does not trigger a follow-up read or action request');
}

(async () => {
  await testR249DelegatesExactlyOnceAndPreservesAbortSignal();
  await testInstalledShadowHostDisplaysSanitizedTurnCycleObservation();
  console.log('R249/R439 browser integration contract passed: same GET, unchanged payload, AbortSignal preserved, sanitized diagnostics only.');
})().catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.exitCode = 1;
});
