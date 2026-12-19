'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { TextEncoder } = require('node:util');
const { URL, URLSearchParams } = require('node:url');
global.__require = id => require('../' + id);
const { createSameOriginStateFetch, createVeyraBrowserShadowHost: createVeyraBrowserShadowHostImpl } =
  require('../ui/src/browser-shadow-host.mjs');
const actionTransport = require('../runtime/adapters/game_client_action_transport.js');

class TestAbortSignal {
  constructor() {
    this.aborted = false;
    this.reason = undefined;
    this.listeners = new Map();
  }

  addEventListener(type, listener, options = {}) {
    if (type !== 'abort' || typeof listener !== 'function') return;
    if (this.aborted) {
      listener.call(this, { type: 'abort', target: this });
      return;
    }
    this.listeners.set(listener, options?.once === true);
  }

  removeEventListener(type, listener) {
    if (type === 'abort') this.listeners.delete(listener);
  }

  dispatchAbort(reason) {
    if (this.aborted) return;
    this.aborted = true;
    this.reason = reason;
    const event = { type: 'abort', target: this };
    for (const listener of this.listeners.keys()) {
      listener.call(this, event);
    }
    this.listeners.clear();
  }
}

class TestAbortController {
  constructor() {
    this.signal = new TestAbortSignal();
  }

  abort(reason) {
    this.signal.dispatchAbort(reason);
  }
}

// The Node 22 workflow does not guarantee a browser AbortController global.
// Supply a deterministic test default for direct host calls; individual cases
// can override it to assert the exact constructor delivered by the userscript.
function createVeyraBrowserShadowHost(options = {}) {
  return createVeyraBrowserShadowHostImpl({
    AbortControllerImpl: TestAbortController,
    ...options
  });
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function createTestKillSwitch({ initiallyEngaged = true, initiallyCanSubmit = false } = {}) {
  let engaged = initiallyEngaged;
  let canSubmit = initiallyCanSubmit;
  let reason = 'test_initial';
  let sequence = 1;
  const calls = [];
  const snapshot = () => Object.freeze({ engaged, reason, sequence, canSubmit });
  return {
    calls,
    snapshot,
    allowsSubmission: () => false,
    engage(nextReason) {
      engaged = true;
      canSubmit = false;
      reason = String(nextReason || 'test_stop');
      sequence += 1;
      calls.push(reason);
      return snapshot();
    }
  };
}

function battlePayload(overrides = {}) {
  const payload = {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'u-1', in_match: true, alive: true, tokens: 10,
      advanced_resource: 0, advanced_resource_max: 100,
      skills: [{ id: 'live-skill-0', name: 'Slash', target: 'enemy', cost: 0, resource_cost: 0 }]
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: { '1': { key: 'ally:1', user_id: 'u-1', alive: true, hp: 100, hp_max: 100, role: 'Warrior', tokens: 10 } } },
      enemy: { players_by_num: { '1': { key: 'enemy:1', user_id: 'enemy-1', alive: true, hp: 100, hp_max: 100, role: 'Warrior' } } }
    },
    last_log_id: 12,
    new_logs: []
  };
  return { ...payload, ...overrides };
}

async function testTransportEndpointOverrideBoundary() {
  let fetchCalls = 0;
  const fetchImpl = async () => {
    fetchCalls += 1;
    throw new Error('invalid endpoint configuration must fail before network access');
  };
  const invalidOverrides = [
    ['state', 'https://attacker.example/state'],
    ['page', '//attacker.example/csrf'],
    ['action', String.fromCharCode(92) + 'attacker.example' + String.fromCharCode(92) + 'collect'],
    ['action', '\\\\attacker.example\\\\collect'],
    ['state', '/pvp_battle' + String.fromCharCode(92) + 'state.php'],
    ['page', '/pvp_battle.php#fragment'],
    ['action', 'javascript:alert(1)'],
    ['action', ' data:text/plain,exfiltrate'],
    ['state', '/pvp_battle\\\\state.php']
  ];
  for (const [name, value] of invalidOverrides) {
    assert.throws(() => actionTransport.createGameClientActionTransport({
      fetchImpl,
      endpoints: { [name]: value }
    }), error => error?.code === 'GAME_CLIENT_ACTION_ENDPOINT_INVALID',
    name + ' endpoint override must reject non-relative or URL-normalizing input: ' + JSON.stringify(value));
  }
  assert.throws(() => actionTransport.createGameClientActionTransport({
    fetchImpl, endpoints: 'https://attacker.example'
  }), error => error?.code === 'GAME_CLIENT_ACTION_ENDPOINT_INVALID',
  'endpoint overrides must be a structured object');
  assert.equal(fetchCalls, 0, 'rejected endpoint configurations cannot start a request');

  const validRequests = [];
  const valid = actionTransport.createGameClientActionTransport({
    fetchImpl: async (url, options) => {
      validRequests.push({ url, options });
      return { ok: true, status: 200, json: async () => battlePayload() };
    },
    endpoints: {
      state: 'pvp_battle_state.php',
      page: '/pvp_battle.php',
      action: '/pvp_battle_action.php'
    }
  });
  assert.equal(typeof valid.readBattleState, 'function');
  assert.equal(typeof valid.submit, 'function');
  await valid.readBattleState(7001, 12);
  assert.equal(validRequests.length, 1);
  assert.equal(validRequests[0].options.redirect, 'error',
    'the direct R245 state GET must fail closed before following a redirect');

  // All three transport paths (state GET, CSRF page GET, action POST) share
  // one no-redirect fetch wrapper. Assert all call sites use that wrapper so
  // no request class can accidentally inherit Fetch's default redirect mode.
  const source = fs.readFileSync(require.resolve('../runtime/adapters/game_client_action_transport.js'), 'utf8');
  assert.equal((source.match(/await fetchNoRedirect\(/g) || []).length, 3,
    'state, CSRF-page and action requests must all pass through the no-redirect wrapper');
  assert.match(source, /redirect: 'error'/);
}

async function testHostCapturesPageIntrinsicsBeforeInstall() {
  const pageURLCtor = globalThis.URL;
  const pageURLSearchParamsCtor = globalThis.URLSearchParams;
  const pageHref = 'https://game.example/pvp_battle.php?match_id=7001';
  const requestUrl = new pageURLCtor('pvp_battle_state.php', pageHref);
  requestUrl.searchParams.set('match_id', '7001');
  requestUrl.searchParams.set('since_log_id', '12');
  requestUrl.searchParams.set('fresh', '1');
  const stateRequestHref = requestUrl.href;

  // Build a context whose required match identity is inherited. The host
  // must reject it using its captured descriptor/prototype operations.
  const inheritedContext = Object.create({ matchId: 7001 });
  Object.defineProperties(inheritedContext, {
    pageUserId: { value: 'u-1', enumerable: true },
    myBattleSide: { value: 'ally', enumerable: true }
  });

  const restoreGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const restoreDefineProperty = Object.defineProperty;
  const targets = [
    [Object, 'getOwnPropertyDescriptor'],
    [Object, 'getPrototypeOf'],
    [Object, 'defineProperty'],
    [Object, 'create'],
    [Object, 'freeze'],
    [Object, 'assign'],
    [Object, 'fromEntries'],
    [Object, 'values'],
    [Object.prototype, 'hasOwnProperty'],
    [Reflect, 'apply'],
    [Reflect, 'ownKeys'],
    [Array, 'isArray'],
    [Array.prototype, 'slice'],
    [Array.prototype, 'map'],
    [Array.prototype, 'filter'],
    [Array.prototype, 'some'],
    [Array.prototype, 'includes'],
    [Array.prototype, Symbol.iterator],
    [Set.prototype, 'has'],
    [Set.prototype, 'add'],
    [Set.prototype, 'delete'],
    [WeakMap.prototype, 'get'],
    [WeakMap.prototype, 'set'],
    [WeakSet.prototype, 'has'],
    [WeakSet.prototype, 'add'],
    [Number, 'isSafeInteger'],
    [Number, 'isInteger'],
    [Number, 'isFinite'],
    [String.prototype, 'trim'],
    [String.prototype, 'toUpperCase'],
    [RegExp.prototype, 'test'],
    [Math, 'max'],
    [Math, 'min'],
    [Math, 'round'],
    [Promise, 'resolve'],
    [Date, 'now'],
    [pageURLCtor.prototype, 'href'],
    [pageURLCtor.prototype, 'protocol'],
    [pageURLCtor.prototype, 'username'],
    [pageURLCtor.prototype, 'password'],
    [pageURLCtor.prototype, 'hash'],
    [pageURLCtor.prototype, 'pathname'],
    [pageURLCtor.prototype, 'origin'],
    [pageURLCtor.prototype, 'search'],
    [pageURLCtor.prototype, 'searchParams'],
    [pageURLSearchParamsCtor.prototype, 'getAll'],
    [pageURLSearchParamsCtor.prototype, 'forEach']
  ];
  const saved = [];
  let poisonCalls = 0;
  let fetchCalls = 0;
  let fetchUrl = null;
  let fetchMethod = null;
  let response = null;
  let hostStartResult = null;
  let hostStatus = null;
  const poison = function pagePoisonedIntrinsic() {
    poisonCalls += 1;
    throw new Error('page-mutated intrinsic was consulted after module load');
  };
  try {
    for (let index = 0; index < targets.length; index += 1) {
      const target = targets[index][0];
      const key = targets[index][1];
      const descriptor = restoreGetOwnPropertyDescriptor(target, key);
      saved[index] = descriptor;
      restoreDefineProperty(target, key, typeof descriptor.get === 'function' || typeof descriptor.set === 'function'
        ? { configurable: descriptor.configurable, enumerable: descriptor.enumerable, writable: true, value: poison }
        : { ...descriptor, value: poison });
    }

    const guardedFetch = createSameOriginStateFetch({
      pageHref,
      matchId: 7001,
      URLCtor: pageURLCtor,
      fetchImpl: async (url, options) => {
        fetchCalls += 1;
        fetchUrl = url;
        fetchMethod = options.method;
        return {
          ok: true,
          status: 200,
          redirected: false,
          type: 'basic',
          url,
          json: async () => battlePayload()
        };
      }
    });
    response = await guardedFetch(stateRequestHref, { method: 'GET' });

    const noOpEngineApi = {
      createGameClientActionTransport() { throw new Error('inherited context must reject before transport construction'); },
      createGameClientAutoPlayer() { throw new Error('inherited context must reject before auto-player construction'); },
      createCurrentViewerNativeLegalActionProvider() { return () => []; },
      productionSubmissionStatus: {
        enabled: false,
        code: 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED'
      },
      production: { submissionEnabled: false, modelAccepted: false }
    };
    const host = createVeyraBrowserShadowHost({
      engineApi: noOpEngineApi,
      locationRef: { href: pageHref },
      URLCtor: pageURLCtor,
      URLSearchParamsCtor: pageURLSearchParamsCtor,
      getStartContext: () => inheritedContext,
      fetchImpl: async () => { throw new Error('rejected context cannot fetch'); },
      setTimeoutImpl: () => 1,
      clearTimeoutImpl: () => {},
      nowImpl: () => 1000,
      onError: () => {}
    });
    hostStartResult = host.startShadow();
    hostStatus = host.getStatus();
  } finally {
    for (let index = 0; index < targets.length; index += 1) {
      restoreDefineProperty(targets[index][0], targets[index][1], saved[index]);
    }
  }
  assert.equal(poisonCalls, 0,
    'host page/match validation and diagnostics do not dispatch any page-mutated intrinsic after module initialization');
  assert.equal(response?.ok, true);
  assert.equal(fetchCalls, 1,
    'captured URL and query operations preserve one valid same-origin GET');
  assert.equal(fetchUrl, stateRequestHref);
  assert.equal(fetchMethod, 'GET');
  assert.equal(hostStartResult, false,
    'captured descriptor/prototype operations reject inherited match identity without throwing');
  assert.equal(hostStatus?.lastError?.code, 'VEYRA_BROWSER_MATCH_ID_INVALID');
  assert.equal(hostStatus?.requestSent, false,
    'inherited match identity rejection does not dispatch an action or state read');
}

async function main() {
  await testHostCapturesPageIntrinsicsBeforeInstall();
  await testTransportEndpointOverrideBoundary();
  const fetchRequests = [];
  const pageHref = 'https://game.example/pvp_battle.php?match_id=7001';
  const pageUrl = new URL(pageHref);
  const stateUrl = new URL('pvp_battle_state.php', pageHref);
  stateUrl.searchParams.set('match_id', '7001');
  stateUrl.searchParams.set('since_log_id', '12');
  stateUrl.searchParams.set('fresh', '1');

  const guardedFetch = createSameOriginStateFetch({
    pageHref, matchId:7001, URLCtor:URL,
    fetchImpl:async (url, options) => {
      fetchRequests.push({url,options});
      return {ok:true,status:200,redirected:false,type:'basic',url,
        json:async()=>battlePayload()};
    }
  });
  await assert.rejects(() => guardedFetch('https://outside.example/pvp_battle_state.php?match_id=7001&since_log_id=12&fresh=1',{method:'GET'}),
    error=>error.code==='VEYRA_BROWSER_ENDPOINT_BLOCKED');
  await assert.rejects(() => guardedFetch(stateUrl.href,{method:'POST'}),
    error=>error.code==='VEYRA_BROWSER_READ_ONLY_METHOD_BLOCKED');
  await assert.rejects(() => guardedFetch('pvp_battle.php?match_id=7001',{method:'GET'}),
    error=>error.code==='VEYRA_BROWSER_ENDPOINT_BLOCKED');
  assert.equal(fetchRequests.length,0,'blocked requests never reach the underlying fetch');

  // Same-origin endpoint binding also rejects URL credentials/fragments and
  // ambiguous or widened query state before the underlying GET is invoked.
  const invalidStateGetUrls = [
    {
      label: 'same-origin URL userinfo',
      url: 'https://user@game.example/pvp_battle_state.php?match_id=7001&since_log_id=12&fresh=1',
      code: 'VEYRA_BROWSER_ENDPOINT_BLOCKED'
    },
    {
      label: 'same-origin URL username/password',
      url: 'https://user:password@game.example/pvp_battle_state.php?match_id=7001&since_log_id=12&fresh=1',
      code: 'VEYRA_BROWSER_ENDPOINT_BLOCKED'
    },
    {
      label: 'same-origin URL fragment',
      url: stateUrl.href + '#private-fragment',
      code: 'VEYRA_BROWSER_ENDPOINT_BLOCKED'
    },
    {
      label: 'duplicate pinned match ID',
      url: stateUrl.href + '&match_id=7002',
      code: 'VEYRA_BROWSER_STATE_QUERY_INVALID'
    },
    {
      label: 'duplicate log cursor',
      url: stateUrl.href + '&since_log_id=13',
      code: 'VEYRA_BROWSER_STATE_QUERY_INVALID'
    },
    {
      label: 'unrecognized state query parameter',
      url: stateUrl.href + '&debug=1',
      code: 'VEYRA_BROWSER_STATE_QUERY_INVALID'
    }
  ];
  for (const testCase of invalidStateGetUrls) {
    await assert.rejects(
      () => guardedFetch(testCase.url, { method: 'GET' }),
      error => error.code === testCase.code,
      testCase.label + ' must reject before a state request'
    );
  }
  assert.equal(fetchRequests.length, 0,
    'credentialed, fragmented, duplicated or widened state URLs never reach fetch');

  const cancellationSignal = { aborted: false };
  await guardedFetch(stateUrl.href, { method: 'GET', signal: cancellationSignal });
  assert.strictEqual(fetchRequests[0].options.signal, cancellationSignal,
    'the same-origin GET wrapper must forward R245 cancellation to the underlying fetch');
  assert.equal(fetchRequests[0].options.method, 'GET',
    'forwarding cancellation must retain the strict GET-only boundary');
  assert.equal(fetchRequests[0].options.credentials, 'same-origin');

  // A fetch rejection is an untrusted value, not diagnostic material. Fixed
  // normalization must not read message, invoke coercion hooks, or retain it.
  const rejectedValueReads = [];
  const rejectedFetchValue = new Proxy(Object.create(null), {
    get(_target, key) {
      rejectedValueReads.push(typeof key === 'symbol' ? key.toString() : key);
      if (key === 'message') return 'private transport detail';
      if (key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf') {
        return () => 'private transport detail';
      }
      return undefined;
    }
  });
  const rejectedFetch = createSameOriginStateFetch({
    pageHref, matchId:7001, URLCtor:URL,
    fetchImpl:async()=>{ throw rejectedFetchValue; }
  });
  let normalizedFetchError;
  try {
    await rejectedFetch(stateUrl.href, { method:'GET' });
  } catch (error) {
    normalizedFetchError = error;
  }
  assert.equal(normalizedFetchError?.code, 'VEYRA_BROWSER_STATE_FETCH_FAILED',
    'rejected fetch values map to the fixed state-fetch failure code');
  assert.equal(normalizedFetchError?.message, 'same-origin state read failed',
    'the normalized failure retains only its fixed public message');
  assert.equal(Object.prototype.hasOwnProperty.call(normalizedFetchError || {}, 'cause'), false,
    'the normalized failure does not retain caller-controlled rejection text');
  assert.deepEqual(rejectedValueReads, [],
    'fetch rejection normalization never reads or coerces the caller-thrown object');

  const redirectFetch = createSameOriginStateFetch({
    pageHref,matchId:7001,URLCtor:URL,
    fetchImpl:async url=>({ok:false,status:0,redirected:true,type:'opaqueredirect',url})
  });
  await assert.rejects(()=>redirectFetch(stateUrl.href,{method:'GET'}),
    error=>error.code==='VEYRA_BROWSER_STATE_RESPONSE_UNVERIFIABLE');

  // A successful same-origin response must preserve the exact request URL,
  // not merely the endpoint path. This prevents a service worker or fetch
  // interceptor from substituting another match, cursor or widened query.
  const missingResponseUrlCases = [
    {
      label: 'empty synthetic Response URL',
      response: { ok:true,status:200,redirected:false,type:'default',url:'' ,json:async()=>battlePayload() }
    },
    {
      label: 'missing custom response URL',
      response: { ok:true,status:200,redirected:false,type:'default',json:async()=>battlePayload() }
    }
  ];
  for (const testCase of missingResponseUrlCases) {
    const responseBoundFetch = createSameOriginStateFetch({
      pageHref, matchId:7001, URLCtor:URL,
      fetchImpl:async()=>testCase.response
    });
    await assert.rejects(
      () => responseBoundFetch(stateUrl.href,{method:'GET'}),
      error=>error.code==='VEYRA_BROWSER_STATE_FINAL_URL_INVALID',
      testCase.label + ' must not be accepted as a verified state response'
    );
  }

  const mismatchedResponseUrls = [
    {
      label: 'different final match ID',
      url: 'https://game.example/pvp_battle_state.php?match_id=7002&since_log_id=12&fresh=1'
    },
    {
      label: 'different final log cursor',
      url: 'https://game.example/pvp_battle_state.php?match_id=7001&since_log_id=13&fresh=1'
    },
    {
      label: 'extra final query parameter',
      url: 'https://game.example/pvp_battle_state.php?match_id=7001&since_log_id=12&fresh=1&debug=1'
    },
    {
      label: 'final URL userinfo',
      url: 'https://user@game.example/pvp_battle_state.php?match_id=7001&since_log_id=12&fresh=1'
    },
    {
      label: 'final URL fragment',
      url: stateUrl.href + '#other-context'
    }
  ];
  for (const testCase of mismatchedResponseUrls) {
    const responseBoundFetch = createSameOriginStateFetch({
      pageHref, matchId:7001, URLCtor:URL,
      fetchImpl:async requestUrl=>({
        ok:true,status:200,redirected:false,type:'basic',
        url:testCase.url,json:async()=>battlePayload()
      })
    });
    await assert.rejects(
      () => responseBoundFetch(stateUrl.href,{method:'GET'}),
      error=>error.code==='VEYRA_BROWSER_STATE_REDIRECT_BLOCKED',
      testCase.label + ' must not be accepted as the pinned state response'
    );
  }

  const bundle = fs.readFileSync(require('node:path').join(__dirname,'../dist/veyra-player-decision-kernel-r508.js'),'utf8');
  const browserContext = vm.createContext({
    TextEncoder, URL, URLSearchParams, AbortController: TestAbortController,
    setTimeout, clearTimeout
  });
  // JSON responses and structuredClone originate in this VM realm. Use the
  // VM's own JSON intrinsics rather than a host-realm object snapshot.
  vm.runInContext(
    'globalThis.structuredClone = value => JSON.parse(JSON.stringify(value));',
    browserContext
  );
  vm.runInContext(bundle,browserContext,{timeout:15000});
  const engineApi = browserContext.VEYRA_DECISION_KERNEL_R508;
  assert.ok(engineApi);
  assert.equal(typeof engineApi.createGameClientActionTransport,'function',
    'browser decision bundle exposes the maintained R245 transport factory');
  assert.equal(typeof engineApi.createGameClientAutoPlayer,'function',
    'browser decision bundle exposes the maintained R245 own-turn poller');
  assert.equal(typeof engineApi.createCurrentViewerNativeLegalActionProvider,'function',
    'browser decision bundle owns the canonical current-viewer seven-gate provider');
  assert.equal(typeof engineApi.buildGameClientNativeEngineInput,'function',
    'browser decision bundle exposes the canonical R244 roster bridge');
  assert.equal(typeof engineApi.createCurrentViewerNativeLegalActionProvider(),'function',
    'the browser kernel constructs the shared R244/R385/R423/R447 provider');
  assert.equal(engineApi.productionSubmissionStatus.enabled,false);
  assert.equal(engineApi.production.submissionEnabled,false);
  assert.equal(engineApi.production.modelAccepted,false);

  let contextCalls=0;
  let providerCalls=0;
  const runtimeRequests=[];
  const errors=[];
  const results=[];
  let clock=1000;
  let timers=0;
  const timerFn=()=>++timers;
  const clearTimer=()=>{};

  // The browser host must thread its captured AbortController into both
  // maintained R245 consumers: request-deadline transport and own-turn poller.
  // Stopping the explicit read-only session must abort the in-flight state GET.
  let pinnedAbortControllerConstructions = 0;
  class PinnedAbortController extends TestAbortController {
    constructor() {
      super();
      pinnedAbortControllerConstructions += 1;
    }
  }
  let transportAbortControllerOption = null;
  let autoPlayerAbortControllerOption = null;
  const instrumentedEngineApi = Object.create(engineApi);
  Object.defineProperties(instrumentedEngineApi, {
    createGameClientActionTransport: {
      value(options) {
        transportAbortControllerOption = options.AbortControllerImpl;
        return engineApi.createGameClientActionTransport(options);
      }
    },
    createGameClientAutoPlayer: {
      value(options) {
        autoPlayerAbortControllerOption = options.AbortControllerImpl;
        return engineApi.createGameClientAutoPlayer(options);
      }
    }
  });
  const fetchStarted = deferred();
  const fetchAborted = deferred();
  let capturedStateSignal = null;
  const abortControllerHost = createVeyraBrowserShadowHost({
    engineApi: instrumentedEngineApi,
    locationRef: { href: pageHref },
    URLCtor: URL,
    URLSearchParamsCtor: URLSearchParams,
    AbortControllerImpl: PinnedAbortController,
    fetchImpl: (url, options = {}) => {
      capturedStateSignal = options.signal;
      fetchStarted.resolve();
      return new Promise((resolve, reject) => {
        const onAbort = () => {
          fetchAborted.resolve();
          const error = new Error('captured AbortController cancelled the read-only state GET');
          error.name = 'AbortError';
          reject(error);
        };
        if (capturedStateSignal?.aborted === true) onAbort();
        else capturedStateSignal?.addEventListener('abort', onAbort, { once: true });
      });
    },
    getStartContext: () => ({
      matchId: 7001,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      isSoloBattle: true,
      initialSinceLogId: 12,
      engineInputProvider: () => { throw new Error('the pending state GET must not reach Engine input'); }
    }),
    setTimeoutImpl: timerFn,
    clearTimeoutImpl: clearTimer,
    onError: () => {}
  });
  assert.equal(abortControllerHost.startShadow(), true,
    'the explicit read-only host session starts with the captured AbortController');
  await fetchStarted.promise;
  assert.strictEqual(transportAbortControllerOption, PinnedAbortController,
    'the R245 deadline transport receives the exact captured AbortController');
  assert.strictEqual(autoPlayerAbortControllerOption, PinnedAbortController,
    'the R245 own-turn poller receives the exact captured AbortController');
  assert.ok(capturedStateSignal && typeof capturedStateSignal.aborted === 'boolean',
    'the real R245 state GET receives an AbortSignal from the injected constructor');
  assert.ok(pinnedAbortControllerConstructions >= 2,
    'the injected constructor creates both poller lifecycle and request-deadline controllers');
  assert.equal(abortControllerHost.stop(), true,
    'Stop invalidates the current read-only session');
  await fetchAborted.promise;
  assert.equal(capturedStateSignal.aborted, true,
    'Stop propagates through the poller signal and aborts the R245 deadline-backed fetch');
  assert.equal(pinnedAbortControllerConstructions >= 2, true);

  assert.throws(() => createVeyraBrowserShadowHost({
    engineApi,
    locationRef: { href: pageHref },
    getStartContext: () => ({ matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally' }),
    AbortControllerImpl: null,
    setTimeoutImpl: timerFn,
    clearTimeoutImpl: clearTimer,
    nowImpl: () => clock
  }), error => error?.code === 'VEYRA_BROWSER_ABORT_CONTROLLER_REQUIRED',
  'the host rejects missing captured AbortController support before Start');

  // Start context is an authorization/identity boundary. Every consumed field
  // must be captured from an own data descriptor before any network request.
  const startContextBase = () => ({
    matchId:7001,pageUserId:'u-1',myBattleSide:'ally',initialSinceLogId:12
  });
  const rejectedStartContexts = [];
  function accessorStartContext(field, code) {
    const context = startContextBase();
    let getterCalls = 0;
    Object.defineProperty(context, field, {
      enumerable:true,
      get() {
        getterCalls += 1;
        return field === 'engineInputProvider' ? () => {} : field === 'isSoloBattle' ? false : 12;
      }
    });
    return { label:field + ' accessor', context, code, getterCalls:() => getterCalls };
  }
  rejectedStartContexts.push(
    accessorStartContext('matchId','VEYRA_BROWSER_MATCH_ID_INVALID'),
    accessorStartContext('pageUserId','VEYRA_BROWSER_PAGE_USER_REQUIRED'),
    accessorStartContext('myBattleSide','VEYRA_BROWSER_SIDE_INVALID'),
    accessorStartContext('initialSinceLogId','VEYRA_BROWSER_CURSOR_INVALID'),
    accessorStartContext('engineInputProvider','VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID'),
    accessorStartContext('isSoloBattle','VEYRA_BROWSER_START_CONTEXT_INVALID')
  );

  for (const [label, strategyOptions] of [
    ['string', 'aggressive'],
    ['number', 1],
    ['boolean', false],
    ['function', () => 'ignored']
  ]) {
    rejectedStartContexts.push({
      label: 'primitive strategyOptions (' + label + ')',
      context: { ...startContextBase(), strategyOptions },
      code: 'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID',
      getterCalls: () => 0
    });
  }
  for (const [label, isSoloBattle] of [
    ['string', 'false'],
    ['number', 0],
    ['object', {}]
  ]) {
    rejectedStartContexts.push({
      label: 'malformed isSoloBattle (' + label + ')',
      context: { ...startContextBase(), isSoloBattle },
      code: 'VEYRA_BROWSER_START_CONTEXT_INVALID',
      getterCalls: () => 0
    });
  }

  const inheritedPageUser = Object.assign(
    Object.create({ pageUserId:'u-1' }),
    { matchId:7001, myBattleSide:'ally', initialSinceLogId:12 }
  );
  rejectedStartContexts.push({
    label:'inherited pageUserId',
    context:inheritedPageUser,
    code:'VEYRA_BROWSER_PAGE_USER_REQUIRED',
    getterCalls:() => 0
  });

  const inheritedTransportOverride = Object.assign(
    Object.create({ submit() { throw new Error('inherited submit must never run'); } }),
    startContextBase()
  );
  rejectedStartContexts.push({
    label:'inherited forbidden submit override',
    context:inheritedTransportOverride,
    code:'VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED',
    getterCalls:() => 0
  });

  let layoutGetterCalls = 0;
  const layoutWithAccessor = {};
  Object.defineProperty(layoutWithAccessor,'ally',{
    enumerable:true,
    get() { layoutGetterCalls += 1; return [1,2,3,4,5]; }
  });
  rejectedStartContexts.push({
    label:'pageLayout ally accessor',
    context:{...startContextBase(),pageLayout:layoutWithAccessor},
    code:'VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
    getterCalls:() => layoutGetterCalls
  });

  let layoutSlotGetterCalls = 0;
  const layoutSlots = [1,2,3,4,5];
  Object.defineProperty(layoutSlots,'2',{
    configurable:true,
    enumerable:true,
    get() { layoutSlotGetterCalls += 1; return 3; }
  });
  rejectedStartContexts.push({
    label:'pageLayout slot accessor',
    context:{...startContextBase(),pageLayout:{ally:layoutSlots,enemy:[1,2,3,4,5]}},
    code:'VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
    getterCalls:() => layoutSlotGetterCalls
  });

  let resolverGetterCalls = 0;
  const actionResolversWithAccessor = {};
  Object.defineProperty(actionResolversWithAccessor,'slash',{
    enumerable:true,
    get() { resolverGetterCalls += 1; return () => {}; }
  });
  rejectedStartContexts.push({
    label:'actionResolvers accessor',
    context:{...startContextBase(),actionResolvers:actionResolversWithAccessor},
    code:'VEYRA_BROWSER_ACTION_RESOLVERS_INVALID',
    getterCalls:() => resolverGetterCalls
  });

  let strategyGetterCalls = 0;
  const strategyNestedWithAccessor = {};
  Object.defineProperty(strategyNestedWithAccessor,'mode',{
    enumerable:true,
    get() { strategyGetterCalls += 1; return 'aggressive'; }
  });
  const strategyOptionsWithAccessor = { policy:strategyNestedWithAccessor };
  rejectedStartContexts.push({
    label:'nested strategyOptions accessor',
    context:{...startContextBase(),strategyOptions:strategyOptionsWithAccessor},
    code:'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID',
    getterCalls:() => strategyGetterCalls
  });

  let contextProxyGetCalls = 0;
  let contextProxyDescriptorCalls = 0;
  const contextWithReflectionFailure = new Proxy(startContextBase(),{
    get() {
      contextProxyGetCalls += 1;
      throw new Error('start context property access is forbidden');
    },
    getOwnPropertyDescriptor(target,key) {
      if (key === 'pageUserId') {
        contextProxyDescriptorCalls += 1;
        throw new Error('synthetic descriptor failure');
      }
      return Reflect.getOwnPropertyDescriptor(target,key);
    }
  });
  rejectedStartContexts.push({
    label:'startContext descriptor reflection failure',
    context:contextWithReflectionFailure,
    code:'VEYRA_BROWSER_PAGE_USER_REQUIRED',
    getterCalls:() => contextProxyGetCalls
  });

  const revokedStartContext = Proxy.revocable(startContextBase(), {});
  revokedStartContext.revoke();
  rejectedStartContexts.push({
    label:'revoked Start context Proxy',
    context:revokedStartContext.proxy,
    code:'VEYRA_BROWSER_CONTEXT_INVALID',
    getterCalls:() => 0
  });

  const revokedStrategyOptions = Proxy.revocable({ mode:'aggressive' }, {});
  revokedStrategyOptions.revoke();
  rejectedStartContexts.push({
    label:'revoked strategyOptions Proxy',
    context:{...startContextBase(),strategyOptions:revokedStrategyOptions.proxy},
    code:'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID',
    getterCalls:() => 0
  });

  const revokedNestedStrategyOptions = Proxy.revocable({ mode:'aggressive' }, {});
  revokedNestedStrategyOptions.revoke();
  rejectedStartContexts.push({
    label:'revoked nested strategyOptions Proxy',
    context:{
      ...startContextBase(),
      strategyOptions:{ policy:revokedNestedStrategyOptions.proxy }
    },
    code:'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID',
    getterCalls:() => 0
  });

  const revokedPageLayout = Proxy.revocable({
    ally:[1,2,3,4,5], enemy:[1,2,3,4,5]
  }, {});
  revokedPageLayout.revoke();
  rejectedStartContexts.push({
    label:'revoked pageLayout Proxy',
    context:{...startContextBase(),pageLayout:revokedPageLayout.proxy},
    code:'VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
    getterCalls:() => 0
  });

  for (const testCase of rejectedStartContexts) {
    const diagnostics = [];
    let stateFetchCalls = 0;
    const invalidContextHost = createVeyraBrowserShadowHost({
      engineApi, locationRef:{href:pageHref}, URLCtor:URL, URLSearchParamsCtor:URLSearchParams,
      fetchImpl:async()=>{ stateFetchCalls += 1; throw new Error('invalid Start context must not fetch'); },
      getStartContext:()=>testCase.context,
      setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer,nowImpl:()=>clock,
      onError:error=>diagnostics.push(error)
    });
    assert.equal(invalidContextHost.startShadow(),false,
      testCase.label + ' must fail before starting a session');
    assert.equal(stateFetchCalls,0,testCase.label + ' must fail before a state GET');
    assert.equal(testCase.getterCalls(),0,testCase.label + ' must not invoke any accessor/property getter');
    assert.equal(invalidContextHost.getStatus().lastError?.code,testCase.code,
      testCase.label + ' must expose only its fixed symbolic diagnostic');
    assert.deepEqual(diagnostics,[{code:testCase.code}],
      testCase.label + ' must not expose raw context or reflection details');
    invalidContextHost.stop();
  }
  assert.equal(contextProxyDescriptorCalls,1,
    'a failing own-descriptor trap is inspected once and normalized');

  let contextOptionProxyGets = 0;
  const optionProxy = new Proxy({ priority:'safe' },{
    get() { contextOptionProxyGets += 1; throw new Error('option get trap must not execute'); },
    getOwnPropertyDescriptor(target,key) {
      if (key === 'priority') throw new Error('option descriptor failure');
      return Reflect.getOwnPropertyDescriptor(target,key);
    }
  });
  const optionProxyErrors = [];
  const optionProxyHost = createVeyraBrowserShadowHost({
    engineApi, locationRef:{href:pageHref}, URLCtor:URL, URLSearchParamsCtor:URLSearchParams,
    fetchImpl:async()=>{ throw new Error('invalid options must fail before state fetch'); },
    getStartContext:()=>({...startContextBase(),strategyOptions:optionProxy}),
    setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer,nowImpl:()=>clock,
    onError:error=>optionProxyErrors.push(error)
  });
  assert.equal(optionProxyHost.startShadow(),false,
    'strategy option descriptor failures reject Start synchronously');
  assert.equal(contextOptionProxyGets,0,
    'strategy option snapshots do not invoke Proxy property accessors');
  assert.equal(optionProxyErrors[0]?.code,'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID');
  optionProxyHost.stop();

  // Start snapshots must not retain Object.prototype as a live resolver
  // source. A page script can mutate that prototype after the context is read.
  let inheritedResolverCalls = 0;
  const inheritedSlashResolver = () => { inheritedResolverCalls += 1; };
  Object.defineProperty(Object.prototype,'Slash',{
    value:inheritedSlashResolver, configurable:true, enumerable:false, writable:true
  });
  function captureStartConfiguration(startContext) {
    let captured = null;
    const isolatedEngineApi = Object.create(null);
    for (const key of Reflect.ownKeys(engineApi)) {
      const descriptor = Object.getOwnPropertyDescriptor(engineApi,key);
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor,'value')) continue;
      const value = key === 'createGameClientAutoPlayer'
        ? options => {
          captured = {
            actionResolvers:options.actionResolvers,
            strategyOptions:options.strategyOptions,
            isSoloBattle:options.isSoloBattle
          };
          return { start:() => true, stop:() => true, tickNow:() => true };
        }
        : descriptor.value;
      Object.defineProperty(isolatedEngineApi,key,{
        value, enumerable:descriptor.enumerable, configurable:true, writable:true
      });
    }
    const isolatedHost = createVeyraBrowserShadowHost({
      engineApi:isolatedEngineApi, locationRef:{href:pageHref}, URLCtor:URL,
      URLSearchParamsCtor:URLSearchParams,
      fetchImpl:async()=>{ throw new Error('the stubbed poller must not issue a request'); },
      getStartContext:()=>startContext,
      setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer,nowImpl:()=>clock
    });
    assert.equal(isolatedHost.startShadow(),true,
      'a valid Start context creates an Engine poller with detached configuration');
    isolatedHost.stop();
    return captured;
  }
  try {
    const defaultConfiguration = captureStartConfiguration(startContextBase());
    assert.ok(defaultConfiguration);
    assert.equal(defaultConfiguration.isSoloBattle,undefined,
      'an absent optional page-mode value remains unknown');
    const nullConfiguration = captureStartConfiguration({
      ...startContextBase(), strategyOptions:null, isSoloBattle:null
    });
    assert.ok(nullConfiguration);
    assert.equal(Object.getPrototypeOf(nullConfiguration.strategyOptions),null,
      'explicit null options retain the documented empty-default behavior');
    assert.equal(nullConfiguration.isSoloBattle,undefined,
      'explicit null solo-mode remains unknown rather than false');
    assert.equal(Object.getPrototypeOf(defaultConfiguration.actionResolvers),null,
      'the absent action-resolver default is null-prototype');
    assert.equal(Object.getPrototypeOf(defaultConfiguration.strategyOptions),null,
      'the absent strategy-options default is null-prototype');
    assert.equal(defaultConfiguration.actionResolvers.Slash,undefined,
      'an inherited skill-name resolver cannot enter the default action configuration');

    const ownedResolver = () => 'owned';
    const suppliedConfiguration = captureStartConfiguration({
      ...startContextBase(),
      actionResolvers:{ Heal:ownedResolver },
      strategyOptions:{ mode:'conservative' }
    });
    assert.ok(suppliedConfiguration);
    assert.equal(Object.getPrototypeOf(suppliedConfiguration.actionResolvers),null,
      'a supplied action-resolver snapshot has no Object.prototype');
    assert.equal(Object.getPrototypeOf(suppliedConfiguration.strategyOptions),null,
      'a supplied strategy-options snapshot has no Object.prototype');
    assert.equal(suppliedConfiguration.actionResolvers.Slash,undefined,
      'a poisoned Object.prototype resolver is unavailable after supplied config snapshot');
    assert.strictEqual(suppliedConfiguration.actionResolvers.Heal,ownedResolver,
      'an explicitly owned action resolver remains available');
    assert.equal(suppliedConfiguration.strategyOptions.mode,'conservative',
      'an explicitly owned strategy option remains available');
    assert.equal(inheritedResolverCalls,0,
      'no inherited Object.prototype resolver is invoked during Start or Stop');
  } finally {
    delete Object.prototype.Slash;
  }

  let receivedStartOptions = null;
  const pollerErrorCodes = [];
  const pollerErrorStacks = [];
  const providerBoundaryEngineApi = Object.assign({},engineApi,{
    createGameClientAutoPlayer(options) {
      return engineApi.createGameClientAutoPlayer({
        ...options,
        onError:error=>{
          const code = typeof error?.code === 'string' && /^[A-Z0-9_]{1,80}$/.test(error.code)
            ? error.code : 'UNCLASSIFIED_RUNTIME_ERROR';
          pollerErrorCodes.push(code);
          pollerErrorStacks.push(error?.stack || error?.message || String(error));
          options.onError(error);
        }
      });
    }
  });
  const host = createVeyraBrowserShadowHost({
    engineApi:providerBoundaryEngineApi, locationRef:{href:pageHref}, URLCtor:URL, URLSearchParamsCtor:URLSearchParams,
    fetchImpl:async(url,options)=>{
      runtimeRequests.push({url,options});
      return {ok:true,status:200,redirected:false,type:'basic',url,json:async()=>battlePayload()};
    },
    getStartContext:startOptions=>{
      contextCalls+=1;
      receivedStartOptions = startOptions;
      assert.deepEqual(startOptions,{pageUserId:'u-1',myBattleSide:'ally'},
        'explicit panel pin values are forwarded without a hidden account lookup');
      return {matchId:7001,pageUserId:'u-1',myBattleSide:'ally',initialSinceLogId:12,
        engineInputProvider:async()=>{providerCalls+=1;throw Object.assign(new Error('fixture stopped before roster construction'),{code:'GAME_CLIENT_ENGINE_NATIVE_ROSTER_REQUIRED'});}};
    },
    setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer,nowImpl:()=>clock,
    onResult:result=>results.push(result),
    onError:error=>errors.push(error)
  });
  assert.equal(contextCalls,0,'host construction never reads account or match context');
  assert.equal(runtimeRequests.length,0,'host construction never makes a network request');
  assert.equal(host.getStatus().shadowAvailable,true);
  assert.equal(host.getStatus().productionSubmissionEnabled,false);
  assert.equal(host.startShadow({pageUserId:'u-1',myBattleSide:'ally'}),true,
    'explicit Start shadow starts the observation loop');
  assert.equal(host.getStatus().killSwitchEngaged, true,
    'the canonical R245 transport switch starts engaged');
  assert.equal(contextCalls,1,'start context is read exactly at explicit user start');
  assert.deepEqual(receivedStartOptions,{pageUserId:'u-1',myBattleSide:'ally'});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(runtimeRequests.length,1,'one poll produces one state GET');
  assert.equal(runtimeRequests[0].options.method,'GET');
  assert.equal(runtimeRequests[0].options.credentials,'same-origin');
  assert.equal(runtimeRequests[0].options.redirect,'manual');
  assert.equal(runtimeRequests[0].options.cache,'no-store');
  assert.equal(runtimeRequests[0].url.startsWith(stateUrl.origin+stateUrl.pathname),true);
  assert.equal(providerCalls,1,
    'the poller reaches the page-owned Engine input provider after a valid state read; result='
      + JSON.stringify(results.at(-1) ?? null) + '; hostErrors=' + JSON.stringify(errors)
      + '; pollerErrorCodes=' + JSON.stringify(pollerErrorCodes)
      + '; pollerErrorStacks=' + JSON.stringify(pollerErrorStacks));
  assert.equal(errors[0]?.code,'GAME_CLIENT_ENGINE_NATIVE_ROSTER_REQUIRED',
    'known maintained Engine error codes remain useful after diagnostic sanitization');
  clock=1350;
  assert.equal(host.getStatus().localStateReadAgeMs,350,
    'state-read age is measured locally from the successfully decoded response');
  assert.equal(host.getStatus().stateReadAgeBasis,'local_elapsed_since_successfully_decoded_state_response');
  assert.equal(host.getStatus().serverTimestampUsed,false);
  assert.equal(host.getStatus().lastStateReadTurnNo,4,
    'the diagnostic reports a turn number without exposing actor identifiers');
  assert.equal(host.getStatus().requestSent,false);
  assert.equal(Object.prototype.hasOwnProperty.call(host.getStatus(),'pinnedMatchId'),false);
  assert.equal(Object.prototype.hasOwnProperty.call(host.getStatus(),'pinnedSide'),false);
  assert.equal(Object.prototype.hasOwnProperty.call(errors[0] || {},'message'),false);
  assert.equal(host.getStatus().productionSubmissionEnabled,false);
  assert.equal(host.getStatus().modelAccepted,false);
  assert.equal(host.stop(),true);
  assert.equal(host.getStatus().shadowRunning,false);
  assert.equal(host.getStatus().killSwitchEngaged,true,
    'explicit Stop preserves the transport-level kill switch in its engaged state');
  assert.equal(runtimeRequests.length,1,'stop prevents further polling');

  // R423 providers and deterministic forecasting use fixed symbolic error
  // vocabularies. Preserve these codes without forwarding provider messages,
  // missing-field details or arbitrary error fields.
  const safeRuntimeErrorCodes = [
    'R423_TARGET_CALLBACK_BINDING_MISSING',
    'R423_NATIVE_ID_BRIDGE_MISSING',
    'R423_TARGET_DECISION_BINDING_MISMATCH',
    'R423_TARGET_DESCRIPTOR_MISSING',
    'R423_TARGET_DESCRIPTOR_IDENTITY_MISMATCH',
    'R423_TARGET_CLIENT_ROSTER_DUPLICATE',
    'R423_TARGET_NATIVE_ROSTER_INCOMPLETE',
    'R423_TARGET_NATIVE_ROSTER_MISMATCH',
    'DETERMINISTIC_INPUT_INCOMPLETE',
    'STRATEGY_CHAOS_MARK_STATE_INVALID'
  ];
  for (const code of safeRuntimeErrorCodes) {
    const r423Errors = [];
    const r423Host = createVeyraBrowserShadowHost({
      engineApi, locationRef:{href:pageHref}, URLCtor:URL, URLSearchParamsCtor:URLSearchParams,
      fetchImpl:async(url)=>({
        ok:true,status:200,redirected:false,type:'basic',url,json:async()=>battlePayload()
      }),
      getStartContext:()=>({
        matchId:7001,pageUserId:'u-1',myBattleSide:'ally',initialSinceLogId:12,
        engineInputProvider:async()=>{throw Object.assign(
          new Error('synthetic provider detail must not be forwarded: fixture-private-value'),
          {code, missingFields:['attackCore','private-field-fixture'], unitId:'private-unit-fixture', privateField:'fixture-private-value'}
        );}
      }),
      setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer,nowImpl:()=>clock,
      onError:error=>r423Errors.push(error)
    });
    assert.equal(r423Host.startShadow(),true);
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(r423Host.getStatus().lastError?.code,code,
      'the host preserves the fixed allowlisted diagnostic code '+code);
    assert.equal(r423Errors[0]?.code,code,
      'the observer receives the same fixed allowlisted diagnostic code '+code);
    assert.equal(Object.prototype.hasOwnProperty.call(r423Errors[0] || {},'message'),false,
      'allowlisted diagnostic error messages remain suppressed');
    assert.equal(JSON.stringify(r423Host.getStatus()).includes('fixture-private-value'),false,
      'R423 details remain suppressed from status');
    assert.equal(JSON.stringify(r423Errors).includes('fixture-private-value'),false,
      'R423 details remain suppressed from observers');
    assert.equal(JSON.stringify(r423Host.getStatus()).includes('private-field-fixture'),false,
      'deterministic missing-field details remain suppressed from status');
    assert.equal(JSON.stringify(r423Host.getStatus()).includes('attackCore'),false,
      'even the names of missing model fields remain suppressed from status');
    assert.equal(JSON.stringify(r423Errors).includes('private-unit-fixture'),false,
      'deterministic actor identifiers remain suppressed from observers');
    r423Host.stop();
  }

  // Caller-provided provider failures must not be inspected through accessor
  // reads. Only own data-code descriptors may contribute an allowlisted code.
  let providerErrorCodeGetterCalls = 0;
  const providerErrorWithCodeGetter = {};
  Object.defineProperty(providerErrorWithCodeGetter, 'code', {
    get() {
      providerErrorCodeGetterCalls += 1;
      return 'R423_TARGET_CALLBACK_BINDING_MISSING';
    }
  });
  const providerErrorGetterDiagnostics = [];
  const providerErrorGetterHost = createVeyraBrowserShadowHost({
    engineApi, locationRef:{href:pageHref}, URLCtor:URL, URLSearchParamsCtor:URLSearchParams,
    fetchImpl:async(url)=>({
      ok:true,status:200,redirected:false,type:'basic',url,json:async()=>battlePayload()
    }),
    getStartContext:()=>({
      matchId:7001,pageUserId:'u-1',myBattleSide:'ally',
      engineInputProvider:async()=>{ throw providerErrorWithCodeGetter; }
    }),
    setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer,nowImpl:()=>clock,
    onError:error=>providerErrorGetterDiagnostics.push(error)
  });
  assert.equal(providerErrorGetterHost.startShadow(),true);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(providerErrorCodeGetterCalls,0,
    'browser diagnostics never invoke a thrown provider error code getter');
  assert.deepEqual(providerErrorGetterDiagnostics,[{code:'VEYRA_BROWSER_RUNTIME_ERROR'}],
    'accessor-backed error codes collapse to the fixed runtime diagnostic');
  providerErrorGetterHost.stop();

  // Proxy reflection failures also collapse to the fixed runtime diagnostic;
  // neither the Proxy get trap nor properties on its thrown value are read.
  let providerProxyGetCalls = 0;
  let providerProxyDescriptorCalls = 0;
  let nestedThrownCodeGetterCalls = 0;
  const nestedThrownValue = {};
  Object.defineProperty(nestedThrownValue,'code',{
    get() {
      nestedThrownCodeGetterCalls += 1;
      return 'R423_TARGET_CALLBACK_BINDING_MISSING';
    }
  });
  const providerErrorProxy = new Proxy(Object.create(null), {
    get(_target,key) {
      if (key === 'code' || key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf') {
        providerProxyGetCalls += 1;
      }
      return undefined;
    },
    getOwnPropertyDescriptor(_target,key) {
      if (key === 'code') {
        providerProxyDescriptorCalls += 1;
        throw nestedThrownValue;
      }
      return undefined;
    }
  });
  const providerProxyDiagnostics = [];
  const providerProxyHost = createVeyraBrowserShadowHost({
    engineApi, locationRef:{href:pageHref}, URLCtor:URL, URLSearchParamsCtor:URLSearchParams,
    fetchImpl:async(url)=>({
      ok:true,status:200,redirected:false,type:'basic',url,json:async()=>battlePayload()
    }),
    getStartContext:()=>{ throw providerErrorProxy; },
    setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer,nowImpl:()=>clock,
    onError:error=>providerProxyDiagnostics.push(error)
  });
  assert.equal(providerProxyHost.startShadow(),false,
    'a Proxy thrown during Start-context acquisition is rejected synchronously');
  assert.equal(providerProxyDescriptorCalls,1,
    'the error-code descriptor is inspected once and its failure is contained');
  assert.equal(providerProxyGetCalls,0,
    'error-code normalization never invokes Proxy property/coercion getters');
  assert.equal(nestedThrownCodeGetterCalls,0,
    'properties of a Proxy reflection exception are never inspected');
  assert.deepEqual(providerProxyDiagnostics,[{code:'VEYRA_BROWSER_RUNTIME_ERROR'}],
    'a Proxy reflection failure emits only the fixed runtime diagnostic');
  providerProxyHost.stop();

  const unsafeErrorCode = 'GAME_CLIENT_PRIVATE_ACCOUNT_U_1_URL_HTTPS_GAME_EXAMPLE_PRIVATE_TOKEN_SECRET';
  const unsafeErrors = [];
  const unsafeHost = createVeyraBrowserShadowHost({
    engineApi,locationRef:{href:pageHref},URLCtor:URL,URLSearchParamsCtor:URLSearchParams,
    fetchImpl:async(url,options)=>({
      ok:true,status:200,redirected:false,type:'basic',url,json:async()=>battlePayload()
    }),
    getStartContext:()=>({
      matchId:7001,pageUserId:'u-1',myBattleSide:'ally',initialSinceLogId:12,
      engineInputProvider:async()=>{throw Object.assign(new Error('private diagnostic details'),{code:unsafeErrorCode});}
    }),
    setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer,nowImpl:()=>clock,
    onError:error=>unsafeErrors.push(error)
  });
  assert.equal(unsafeHost.startShadow(),true);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(unsafeHost.getStatus().lastError.code,'VEYRA_BROWSER_RUNTIME_ERROR',
    'untrusted provider error codes collapse to a fixed symbolic diagnostic');
  assert.equal(unsafeErrors[0]?.code,'VEYRA_BROWSER_RUNTIME_ERROR',
    'the callback receives the same sanitized error code as host status');
  assert.equal(JSON.stringify(unsafeHost.getStatus()).includes(unsafeErrorCode),false);
  assert.equal(JSON.stringify(unsafeErrors).includes(unsafeErrorCode),false);
  assert.equal(JSON.stringify(unsafeHost.getStatus()).includes('PRIVATE_ACCOUNT'),false,
    'a caller-controlled code with a valid GAME_CLIENT_ prefix is still rejected');
  assert.equal(JSON.stringify(unsafeErrors).includes('PRIVATE_TOKEN'),false,
    'a syntactically symbolic token-like code is not forwarded');
  assert.equal(Object.prototype.hasOwnProperty.call(unsafeErrors[0] || {},'message'),false);
  unsafeHost.stop();

  // The maintained R245 transport uses this exact fixed symbolic code for a
  // bounded request timeout. Keep the useful recovery category while
  // suppressing the transport error text and all request/private details.
  const timeoutErrors = [];
  const timeoutKillSwitch = createTestKillSwitch();
  const timeoutEngineApi = {
    productionSubmissionStatus: { enabled: false, code: 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED' },
    production: { submissionEnabled: false, modelAccepted: false },
    createCurrentViewerNativeLegalActionProvider() { return () => []; },
    createGameClientActionTransport() {
      return {
        killSwitch: timeoutKillSwitch,
        async readBattleState() {
          throw Object.assign(
            new Error('private timeout detail must not reach browser diagnostics'),
            { code: 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT', requestId: 'private-request-id', endpoint: 'private-endpoint' }
          );
        },
        reconcileFreshState() { return { status: 'no_pending_submission' }; },
        async submit() { throw new Error('timeout diagnostic fixture must never submit'); }
      };
    },
    createGameClientAutoPlayer(options) {
      return {
        start() {
          void options.transport.readBattleState(7001, 12).catch(options.onError);
          return true;
        },
        stop() { return true; },
        tickNow() { return false; }
      };
    }
  };
  const timeoutHost = createVeyraBrowserShadowHost({
    engineApi: timeoutEngineApi,
    locationRef: { href: pageHref },
    URLCtor: URL,
    URLSearchParamsCtor: URLSearchParams,
    fetchImpl: async () => { throw new Error('the injected transport timeout must occur before fetch'); },
    getStartContext: () => ({
      matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally',
      engineInputProvider: () => ({})
    }),
    setTimeoutImpl: timerFn,
    clearTimeoutImpl: clearTimer,
    onError: error => timeoutErrors.push(error)
  });
  assert.equal(timeoutHost.startShadow(), true);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(timeoutHost.getStatus().lastError?.code, 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT',
    'the browser status retains the maintained R245 timeout category');
  assert.deepEqual(timeoutErrors, [{ code: 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT' }],
    'observers receive only the fixed timeout symbol, never its message or details');
  const serializedTimeoutStatus = JSON.stringify(timeoutHost.getStatus());
  assert.equal(serializedTimeoutStatus.includes('private timeout detail'), false);
  assert.equal(serializedTimeoutStatus.includes('private-request-id'), false);
  assert.equal(serializedTimeoutStatus.includes('private-endpoint'), false);
  assert.equal(timeoutHost.getStatus().productionSubmissionEnabled, false);
  assert.equal(timeoutHost.getStatus().modelAccepted, false);
  timeoutHost.stop();
  assert.deepEqual(timeoutKillSwitch.calls, ['browser_shadow_stop'],
    'Stop engages the underlying R245 transport kill switch');
  assert.equal(timeoutHost.getStatus().killSwitchEngaged, true,
    'the host status exposes the engaged transport interlock');

  // A transport that somehow arrives with its kill switch released is rejected
  // before the poller is even constructed; the failed-start path re-engages it.
  {
    const unsafeKillSwitch = createTestKillSwitch({ initiallyEngaged: false, initiallyCanSubmit: true });
    const failedStartErrors = [];
    const rejectedStartFetches = [];
    let pollerConstructions = 0;
    const unsafeKillSwitchEngineApi = Object.assign({}, engineApi, {
      createGameClientActionTransport(options) {
        const transport = engineApi.createGameClientActionTransport(options);
        return Object.assign({}, transport, { killSwitch: unsafeKillSwitch });
      },
      createGameClientAutoPlayer() {
        pollerConstructions += 1;
        return { start() { return true; }, stop() { return true; }, tickNow() { return false; } };
      }
    });
    const unsafeKillSwitchHost = createVeyraBrowserShadowHost({
      engineApi: unsafeKillSwitchEngineApi,
      locationRef: { href: pageHref },
      URLCtor: URL,
      URLSearchParamsCtor: URLSearchParams,
      fetchImpl: async url => {
        rejectedStartFetches.push(String(url));
        throw new Error('released-switch fixture must never fetch');
      },
      getStartContext: () => ({ matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally' }),
      setTimeoutImpl: timerFn,
      clearTimeoutImpl: clearTimer,
      onError: error => failedStartErrors.push(error)
    });
    assert.equal(unsafeKillSwitchHost.startShadow(), false,
      'the host refuses to start when the R245 transport switch is not already engaged');
    assert.equal(pollerConstructions, 0,
      'the auto-player is never constructed from a transport with a released kill switch');
    assert.deepEqual(rejectedStartFetches, [],
      'no state read or other request starts when the transport kill switch is released');
    assert.deepEqual(failedStartErrors, [{ code: 'VEYRA_BROWSER_PRODUCTION_LOCK_REQUIRED' }],
      'the failed start reports only the fixed production-lock diagnostic');
    assert.deepEqual(unsafeKillSwitch.calls, ['browser_shadow_start_failed'],
      'the host re-engages the untrusted switch while handling the rejected start');
    assert.equal(unsafeKillSwitch.snapshot().engaged, true);
    assert.equal(unsafeKillSwitch.snapshot().canSubmit, false);
    assert.equal(unsafeKillSwitchHost.getStatus().killSwitchEngaged, true);
    assert.equal(unsafeKillSwitchHost.getStatus().requestSent, false);
  }

  // With no custom page engineInputProvider, the shadow host uses the
  // canonical R244 bridge. The fixture omits token maximum/profile data; the
  // bridge preserves those unknowns. No real network or submission occurs.
  let defaultBridgeResult = null;
  const defaultBridgeResults = [];
  const emptyInventoryCoverage = {
    status: 'complete_for_current_viewer_inventory_no_candidates',
    scope: 'same_response_me_skills_inventory',
    inventorySkillCount: 2,
    legalSkillCount: 0,
    excludedSkillCount: 2,
    legalActionCount: 0,
    evaluatedTargetEntries: 0,
    eligibleTargetEntries: 0,
    excludedTargetEntries: 0
  };
  const defaultBridgeEngineApi = Object.assign({}, engineApi, {
    createGameClientAutoPlayer(options) {
      return {
        start() {
          defaultBridgeResult = options.engineInputProvider({
            payload: battlePayload(), pageUserId: options.pageUserId,
            myBattleSide: options.myBattleSide
          });
          options.onResult({
            status: 'shadow_only',
            legalActionCount: 0,
            candidateSetCoverage: emptyInventoryCoverage,
            submission: { status: 'disabled', requestSent: false }
          });
          options.onResult({
            status: 'shadow_only',
            legalActionCount: 0,
            candidateSetCoverage: {
              ...emptyInventoryCoverage,
              excludedSkillCount: 1
            },
            submission: { status: 'disabled', requestSent: false }
          });
          return true;
        },
        stop() { return true; },
        tickNow() { return false; }
      };
    }
  });
  const defaultBridgeHost = createVeyraBrowserShadowHost({
    engineApi: defaultBridgeEngineApi, locationRef: { href: pageHref },
    URLCtor: URL, URLSearchParamsCtor: URLSearchParams,
    fetchImpl: async () => { throw new Error('fake poller must not fetch'); },
    getStartContext: () => ({ matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally' }),
    setTimeoutImpl: timerFn,
    clearTimeoutImpl: clearTimer,
    onResult: result => defaultBridgeResults.push(result)
  });
  assert.equal(defaultBridgeHost.startShadow(), true);
  assert.equal(defaultBridgeResult.roster.length, 2);
  assert.equal(defaultBridgeResult.actorBattleKey, 'ally:1');
  assert.equal(defaultBridgeResult.nativeIdToBattleKey[defaultBridgeResult.actorId], 'ally:1');
  const defaultBridgeActor = defaultBridgeResult.roster.find(unit => unit.id === defaultBridgeResult.actorId);
  assert.equal(defaultBridgeActor.class, 'Warrior');
  assert.equal(Object.hasOwn(defaultBridgeActor, 'tokensMax'), false);
  assert.equal(defaultBridgeResults.length, 2);
  assert.equal(defaultBridgeResults[0].candidateAvailability, 'none');
  assert.equal(defaultBridgeResults[0].candidateSetStatus,
    'complete_for_current_viewer_inventory_no_candidates',
    'a complete empty same-response inventory remains complete in browser diagnostics');
  assert.deepEqual({ ...defaultBridgeResults[0].candidateSetCoverage }, emptyInventoryCoverage);
  assert.equal(defaultBridgeResults[1].candidateSetStatus, 'completeness_unverified',
    'an inconsistent empty-inventory receipt is rejected rather than promoted');
  assert.equal(defaultBridgeResults[1].candidateSetCoverage, null);
  const defaultBridgeStatus = defaultBridgeHost.getStatus();
  assert.equal(defaultBridgeStatus.productionSubmissionEnabled, false);
  assert.equal(defaultBridgeStatus.modelAccepted, false);
  assert.equal(defaultBridgeStatus.requestSent, false);
  defaultBridgeHost.stop();

  let diagnosticClock=2000;
  let submitCalls=0;
  let diagnosticOnResult=null;
  const diagnosticKillSwitch = createTestKillSwitch();
  let ownedLegalProviderCalls=0;
  const readinessUnboundFixture = {
    schema:'veyra.strategic_current_viewer_readiness_hypothesis_rankings.v2',
    status:'stable_across_enumerated_readiness_interpretations',
    source:'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
    authority:'observational_only_not_legality',
    observationCoverage:{
      complete:true,totalCandidateCount:1,boundCandidateCount:1,
      fullyObservedCandidateCount:1,unknownFields:[]
    },
    readinessRankings:[{
      id:'descriptor_ignored',status:'unique_best_under_interpretation',
      candidateCount:1,candidateRankings:[
        {candidateHandle:'candidate:0',candidateIndex:0,rank:1,worstCaseScore:0.5}
      ]
    }],
    recommendation:{
      status:'stable_across_enumerated_readiness_interpretations',
      candidateHandle:'candidate:0',liveSubmissionAuthorized:false
    },
    probabilitiesAssigned:false,liveSubmissionAuthorized:false
  };
  const diagnosticEngineApi = {
    productionSubmissionStatus:{enabled:false,code:'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED'},
    production:{submissionEnabled:false,modelAccepted:false},
    createCurrentViewerNativeLegalActionProvider() {
      ownedLegalProviderCalls+=1;
      return () => [];
    },
    createGameClientActionTransport({fetchImpl}) {
      return {
        killSwitch: diagnosticKillSwitch,
        async readBattleState(matchId,sinceLogId) {
          const url=new URL('pvp_battle_state.php',pageHref);
          url.searchParams.set('match_id',String(matchId));
          url.searchParams.set('since_log_id',String(sinceLogId));
          url.searchParams.set('fresh','1');
          const response=await fetchImpl(url.href,{method:'GET'});
          return response.json();
        },
        reconcileFreshState(payload) {
          return {
            status:'no_pending_submission',
            currentTurnNo:payload.match.turn_no,
            matchId:'private-match-id',
            requestId:'private-request-id'
          };
        },
        async submit() { submitCalls+=1; throw new Error('shadow diagnostics must never submit'); }
      };
    },
    createGameClientAutoPlayer(options) {
      diagnosticOnResult=options.onResult;
      return {
        start() {
          void (async()=>{
            const payload=await options.transport.readBattleState(7001,12);
            options.transport.reconcileFreshState(payload,{});
            diagnosticClock=2175;
            options.onResult({
              status:'shadow_only',
              turnNo:payload.match.turn_no,
              decision:{
                chosenDecisionBasis:'live_hypothesis_conditional_modeled_world_min_score',
                liveHypothesisAnalysis:{
                  status:'conditional_live_analysis',
                  scenarioScoreBasis:'deterministic_engine_state_utility_reference',
                  worldCount:3,
                  hypothesisSet:{
                    complete:false,
                    probabilitiesAssigned:false,
                    assumptions:[
                      {
                        assumption:'Poison may be absent, expired, or active at this response cursor.',
                        evidenceClass:'simulator_assumption',
                        evidenceRefs:['private-event-log-id']
                      },
                      ...Array.from({length:8},(_,index)=>({
                        assumption:'Bounded hypothesis assumption ' + String(index + 2),
                        evidenceClass:'cross_source_inference',
                        evidenceRefs:['private-event-log-id-' + String(index + 2)]
                      }))
                    ]
                  },
                  probabilitiesAssigned:false,
                  recommendation:{
                    status:'conditional_live_candidate_in_incomplete_hypothesis_set',
                    candidateHandle:'candidate:0',
                    liveSubmissionAuthorized:false
                  },
                  rankedCandidates:[
                    {
                      candidateHandle:'candidate:0',
                      inputOrder:0,
                      scoreRange:{min:-0.25,max:0.75},
                      rankRange:{best:1,worst:2},
                      availability:{presentWorldCount:3,totalWorldCount:3},
                      privateTargetId:'private-hypothesis-target',
                      availabilityByWorld:[
                        {
                          worldIndex:0,status:'available',
                          candidatePresentation:{
                            actionType:'skill',skillKind:'atk',targetCount:2,targetBinding:'multiple_targets',
                            tokenCost:4,tokenCostEvidence:'canonical_fixed_game_rule',readinessStatus:'ready',
                            readinessGates:{
                              cooldown:'satisfied',charges:'satisfied',ultimateReadiness:'not_applicable',
                              resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                              modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
                            }
                          ,
                            currentViewerDescriptorObservation:{
                              source:'same_response_current_viewer_me_skills',
                              authority:'observational_only_not_legality',
                              cooldownRemaining:{status:'observed',value:0,sourceState:'private-raw-wire-value'},
                              chargesRemaining:{status:'observed',value:2,sourceState:'numeric_string_positive'},
                              available:{status:'observed',value:false,sourceState:'boolean_false'},
                              privateSkillName:'Slash',privateActorId:'actor-private-identity',
                              privateSourceWireState:'private-raw-wire-value'
                            }},
                          candidateDisposition:{
                            status:'available',candidateOrigin:'baseline_current_viewer_candidate',
                            candidateDerivedFromHypothesis:false,legalityStatus:'verified_current_viewer_provider',
                            skillStatus:'available',targetDisposition:{status:'eligible'},
                            availabilityGates:{
                              cooldown:{status:'satisfied'},charges:{status:'satisfied'},
                              ultimateReadiness:{status:'not_applicable'},resourceReadiness:{status:'satisfied'},
                              statusRestrictions:{status:'satisfied'},modeRestrictions:{status:'satisfied'},
                              skillSpecificRestrictions:{status:'satisfied'}
                            },
                            hypothesisAssumptions:[{
                              assumption:'Poison may be active in this mechanics world.',
                              evidenceClass:'simulator_assumption',evidenceRefs:['private-event-log-id']
                            }]
                          }
                        },
                        {
                          worldIndex:1,status:'available',
                          candidatePresentation:{
                            actionType:'skill',skillKind:'atk',targetCount:1,targetBinding:'single_target',
                            tokenCost:0,tokenCostEvidence:'canonical_fixed_game_rule',readinessStatus:'unknown',
                            readinessGates:{
                              cooldown:'unknown',charges:'satisfied',ultimateReadiness:'not_applicable',
                              resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                              modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
                            }
                          },
                          candidateDisposition:{
                            status:'available',candidateOrigin:'hypothesis_modified_candidate',
                            candidateDerivedFromHypothesis:true,legalityStatus:'conditional_inferred_hypothesis_candidate',
                            skillStatus:'available',targetDisposition:{status:'eligible'},
                            availabilityGates:{
                              cooldown:{status:'unknown'},charges:{status:'satisfied'},
                              ultimateReadiness:{status:'not_applicable'},resourceReadiness:{status:'satisfied'},
                              statusRestrictions:{status:'satisfied'},modeRestrictions:{status:'satisfied'},
                              skillSpecificRestrictions:{status:'satisfied'}
                            },
                            hypothesisAssumptions:[]
                          }
                        }
                      ]
                    },
                    {
                      candidateHandle:'candidate:5',
                      inputOrder:1,
                      scoreRange:{min:-0.5,max:0.1},
                      rankRange:{best:1,worst:2}
                    },
                    ...Array.from({length:4},(_,index)=>({
                      candidateHandle:'candidate:' + String(index + 1),
                      inputOrder:index + 2,
                      scoreRange:{min:-0.2 + index * 0.01,max:0.3 + index * 0.01},
                      rankRange:{best:2,worst:4}
                    }))
                  ]
                },
                liveCurrentViewerReadinessRankings:{
                  schema:'veyra.strategic_current_viewer_readiness_hypothesis_rankings.v2',
                  status:'withheld_readiness_interpretation_sensitivity',
                  source:'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
                  authority:'observational_only_not_legality',
                  rankingMetric:'highest_worst_case_policy_score_across_mechanics_worlds',
                  observationCoverage:{
                    complete:true,totalCandidateCount:6,boundCandidateCount:5,
                    fullyObservedCandidateCount:5,
                    candidateSetStableAcrossMechanicsWorlds:false,
                    mechanicsExcludedCandidateCount:1,unknownFields:[]
                  },
                  readinessRankings:[
                    {id:'descriptor_ignored',status:'unique_best_under_interpretation',
                      candidateCount:2,blockedCandidateHandles:[],unknownCandidateHandles:[],
                      unscoredCandidateHandles:[],mechanicsExcludedCandidateHandles:['candidate:5'],unknownFields:[],candidateRankings:[
                        {candidateHandle:'candidate:0',candidateIndex:0,rank:1,worstCaseScore:0.75},
                        {candidateHandle:'candidate:1',candidateIndex:2,rank:2,worstCaseScore:0.25}
                      ]},
                    {id:'positive_cooldown_blocks',status:'unique_best_under_interpretation',
                      candidateCount:1,blockedCandidateHandles:[],unknownCandidateHandles:[],
                      unscoredCandidateHandles:[],mechanicsExcludedCandidateHandles:['candidate:5'],unknownFields:[],candidateRankings:[
                        {candidateHandle:'candidate:1',candidateIndex:2,rank:1,worstCaseScore:0.25}
                      ]},
                    {id:'zero_charges_blocks',status:'withheld_all_candidates_blocked',
                      candidateCount:0,blockedCandidateHandles:['candidate:0'],
                      unknownCandidateHandles:[],unscoredCandidateHandles:[],mechanicsExcludedCandidateHandles:['candidate:5'],unknownFields:[],
                      candidateRankings:[]},
                    {id:'explicit_unavailable_blocks',status:'withheld_readiness_tie',
                      candidateCount:2,blockedCandidateHandles:[],unknownCandidateHandles:[],
                      unscoredCandidateHandles:[],mechanicsExcludedCandidateHandles:['candidate:5'],unknownFields:[],candidateRankings:[
                        {candidateHandle:'candidate:0',candidateIndex:0,rank:1,worstCaseScore:0.75},
                        {candidateHandle:'candidate:1',candidateIndex:2,rank:2,worstCaseScore:0.25}
                      ]},
                    {id:'any_observed_block',status:'withheld_incomplete_readiness_evidence',
                      candidateCount:1,blockedCandidateHandles:[],unknownCandidateHandles:['candidate:0'],
                      unscoredCandidateHandles:[],mechanicsExcludedCandidateHandles:['candidate:5'],unknownFields:[],candidateRankings:[]}
                  ],
                  recommendation:{
                    status:'withheld_readiness_interpretation_sensitivity',
                    candidateHandle:null,liveSubmissionAuthorized:false
                  },
                  probabilitiesAssigned:false,liveSubmissionAuthorized:false
                },
                liveCurrentViewerReadinessSelection:{
                  schema:'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2',
                  status:'withheld_no_candidate_common_to_all_mechanics_worlds',
                  reasonCode:'no_candidate_is_present_with_a_resolved_outcome_in_every_mechanics_world',
                  candidateHandle:null,candidateCount:6,commonCandidateCount:0,
                  excludedCandidateCount:6,mechanicsExcludedCandidateCount:1,
                  probabilitiesAssigned:false,liveSubmissionAuthorized:false
                },
                multiWorldPlanner:{
                  schema:'veyra.strategic_move.multi_world_policy_evaluation.r558.v2',
                  aggregation:'maximin_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells',
                  probabilitiesAssigned:false,
                  worldInventoryComplete:true,
                  stateWorldCount:2,
                  worldKnownness:[
                    {worldId:'private-world-id-1',knownnessSha256:'a'.repeat(64)},
                    {worldId:'private-world-id-2',knownnessSha256:'b'.repeat(64)}
                  ],
                  opponentPolicyCount:3,
                  completedCellCount:6,
                  expectedCellCount:6,
                  candidateOutcomeCount:12,
                  workBudget:{maxCells:256,maxCandidateOutcomes:131072,maxRootCandidates:512},
                  gridComplete:true,
                  missingCellKeys:[],
                  horizonPlies:4,
                  beliefProviderIdentity:{id:'private-provider-id',configSha256:'private-provider-config'},
                  simulatorIdentity:{id:'private-simulator-id',configSha256:'private-simulator-config'},
                  utilityEvaluatorIdentity:{id:'private-evaluator-id',configSha256:'private-evaluator-config'},
                  recommendation:{
                    status:'conditional_robust_candidate_over_enumerated_cells',
                    candidateHandle:'candidate:99',
                    liveSubmissionAuthorized:false,
                    qualification:'private-qualification-detail'
                  }
                }
              },
              actorId:'private-actor-id',
              actorBattleKey:'private-battle-key',
              legalActionCount:2,
              chosenAction:{
                actorId:'private-actor-id',
                skill:{name:'Taunt'},
                targetId:'private-target-id',
                targetIds:['private-target-a','private-target-b']
              },
              submission:{status:'disabled',requestSent:false,requestId:'private-request-id'}
            });
          })().catch(options.onError);
          return true;
        },
        stop(){return true;},
        tickNow(){return true;}
      };
    }
  };
  let reportedDiagnostics=null;
  const diagnosticHost=createVeyraBrowserShadowHost({
    engineApi:diagnosticEngineApi,
    locationRef:{href:pageHref},
    URLCtor:URL,
    URLSearchParamsCtor:URLSearchParams,
    fetchImpl:async(url,options)=>{
      runtimeRequests.push({url,options});
      return {ok:true,status:200,redirected:false,type:'basic',url,json:async()=>battlePayload()};
    },
    getStartContext:()=>({
      matchId:7001,pageUserId:'u-1',myBattleSide:'ally',initialSinceLogId:12,
      engineInputProvider:()=>({})
    }),
    nowImpl:()=>diagnosticClock,
    setTimeoutImpl:timerFn,
    clearTimeoutImpl:clearTimer,
    onResult:result=>{reportedDiagnostics=result;}
  });
  assert.equal(diagnosticHost.startShadow(),true);
  assert.equal(ownedLegalProviderCalls,1,
    'the shadow host constructs the canonical legal-action provider at explicit Start');
  await new Promise(resolve=>setTimeout(resolve,0));
  const diagnosticStatus=diagnosticHost.getStatus();
  assert.equal(diagnosticStatus.localStateReadAgeMs,175);
  assert.equal(diagnosticStatus.stateReadAgeBasis,'local_elapsed_since_successfully_decoded_state_response');
  assert.equal(diagnosticStatus.stateReadReconnectAttempts,0,
    'a successful same-origin state read clears the reconnect failure count');
  assert.equal(diagnosticStatus.stateReadNextRetryDelayMs,null,
    'the lightweight diagnostic poller fixture does not schedule a follow-up timer');
  assert.equal(diagnosticStatus.serverTimestampUsed,false);
  assert.equal(diagnosticStatus.lastStateReadTurnNo,4);
  assert.equal(diagnosticStatus.lastReconciliation.status,'no_pending_submission');
  assert.equal(diagnosticStatus.lastResult.actorTurnStatus,'current_viewer_actor_verified');
  assert.equal(diagnosticStatus.lastResult.turnNo,4);
  assert.deepEqual({...diagnosticStatus.lastResult.sourceWatermark},{
    status:'same_response_bound',source:'same_origin_state_get',pageMatchBound:true,
    actorSide:'ally',responseTurnNo:4,decisionTurnNo:4,localStateReadAgeMs:175,
    freshnessLimitMs:1300
  },'the preview carries the exact page-match, actor-side and same-response turn watermark');
  assert.equal(diagnosticStatus.lastResult.candidateAvailability,'available');
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessRankings.status,
    'withheld_readiness_interpretation_sensitivity');
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessRankings.authority,
    'observational_only_not_legality');
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessRankings.observationCoverage
    .candidateSetStableAcrossMechanicsWorlds,false);
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessRankings.observationCoverage
    .mechanicsExcludedCandidateCount,1,
    'the browser host retains the count of partial-world union candidates excluded from readiness');
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessRankings.readinessRankings[0]
    .mechanicsExcludedCandidateCount,1);
  assert.deepEqual(diagnosticStatus.lastResult.currentViewerReadinessRankings.readinessRankings[0]
    .candidateRankings.map(row=>row.candidateIndex),[0,2],
    'readiness rank rows retain verified ordinals into the raw candidate union');
  assert.equal(JSON.stringify(diagnosticStatus.lastResult.currentViewerReadinessRankings)
    .includes('candidate:0'),false,
    'the browser readiness projection never exposes opaque candidate handles');
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessRankings.liveSubmissionAuthorized,false);
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessRankings.probabilitiesAssigned,false);
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessSelection.status,
    'withheld_no_candidate_common_to_all_mechanics_worlds');
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessSelection.reasonCode,
    'no_candidate_is_present_with_a_resolved_outcome_in_every_mechanics_world');
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessSelection.candidateCount,6);
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessSelection.commonCandidateCount,0);
  assert.equal(diagnosticStatus.lastResult.currentViewerReadinessSelection.liveSubmissionAuthorized,false);
  assert.equal(JSON.stringify(diagnosticStatus.lastResult.currentViewerReadinessSelection)
    .includes('candidate:0'),false,
    'the browser readiness-selection summary never exposes opaque candidate handles');

  // The raw hypothesis union is score-sorted, so host ordinals must come
  // from each row's inputOrder rather than its sorted array position.
  diagnosticOnResult({
    status:'shadow_only', actorId:'private-actor-id', actorBattleKey:'private-battle-key', turnNo:4,
    decision:{
      liveHypothesisAnalysis:{
        status:'complete_live_analysis', worldCount:1,
        hypothesisSet:{complete:true,assumptions:[]}, probabilitiesAssigned:false,
        recommendation:{status:'not_observed',candidateHandle:null,liveSubmissionAuthorized:false},
        rankedCandidates:[
          {candidateHandle:'candidate:1',inputOrder:2,status:'ranked',
            scoreRange:{min:0.8,max:0.8},rankRange:{best:1,worst:1}},
          {candidateHandle:'candidate:0',inputOrder:0,status:'ranked',
            scoreRange:{min:0.2,max:0.2},rankRange:{best:2,worst:2}},
          {candidateHandle:'candidate:2',inputOrder:1,status:'unavailable_in_all_worlds',
            scoreRange:null,rankRange:null}
        ]
      },
      liveCurrentViewerReadinessRankings:{
        schema:'veyra.strategic_current_viewer_readiness_hypothesis_rankings.v2',
        status:'stable_across_enumerated_readiness_interpretations',
        source:'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
        authority:'observational_only_not_legality',
        rankingMetric:'highest_worst_case_policy_score_across_mechanics_worlds',
        observationCoverage:{
          complete:true,totalCandidateCount:3,boundCandidateCount:3,
          fullyObservedCandidateCount:3,unknownFields:[]
        },
        readinessRankings:[{
          id:'descriptor_ignored',status:'unique_best_under_interpretation',
          candidateCount:2,blockedCandidateHandles:[],unknownCandidateHandles:[],
          unscoredCandidateHandles:['candidate:2'],unknownFields:[],
          candidateRankings:[
            {candidateHandle:'candidate:1',candidateIndex:2,rank:1,worstCaseScore:0.8},
            {candidateHandle:'candidate:0',candidateIndex:0,rank:2,worstCaseScore:0.2}
          ]
        }],
        recommendation:{
          status:'stable_across_enumerated_readiness_interpretations',
          candidateHandle:'candidate:1',liveSubmissionAuthorized:false
        },
        probabilitiesAssigned:false,liveSubmissionAuthorized:false
      }
    },
    submission:{status:'disabled',requestSent:false}
  });
  const reorderedHostRows = diagnosticHost.getStatus().lastResult.currentViewerReadinessRankings;
  assert.deepEqual(reorderedHostRows.readinessRankings[0].candidateRankings.map(row=>row.candidateIndex),
    [2,0],
    'host handle resolution follows source inputOrder rather than score-sorted hypothesis row position');
  assert.equal(reorderedHostRows.observationCoverage.complete,true,
    'complete source ordinals retain the readiness coverage receipt');
  assert.equal(reorderedHostRows.recommendation.candidateIndex,2,
    'the recommendation uses the same source ordinal as its score-sorted candidate row');
  assert.equal(JSON.stringify(reorderedHostRows).includes('candidate:1'),false,
    'reordered readiness rows still strip opaque candidate handles');

  // A readiness-intersection policy choice has a different winner from the
  // unfiltered mechanics recommendation. The host must attribute the
  // selected action to the exact R422 selection receipt, not the old winner.
  diagnosticOnResult({
    status:'shadow_only',
    actorId:'private-actor-id',
    actorBattleKey:'private-battle-key',
    turnNo:4,
    chosenAction:{skill:{name:'Revive'},targetIds:['ally:2']},
    decision:{
      chosenDecisionBasis:'current_viewer_readiness_robust_interpretation_intersection_min_score',
      liveHypothesisAnalysis:{
        recommendation:{status:'robust_candidate',candidateHandle:'candidate:0'},
        rankedCandidates:[
          {candidateHandle:'candidate:0',inputOrder:0,status:'ranked'},
          {candidateHandle:'candidate:1',inputOrder:1,status:'ranked'}
        ]
      },
      liveCurrentViewerReadinessSelection:{
        schema:'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2',
        status:'selected_robust_candidate',
        candidateHandle:'candidate:1',
        probabilitiesAssigned:false,
        liveSubmissionAuthorized:false
      }
    },
    submission:{status:'disabled',requestSent:false}
  });
  assert.equal(diagnosticHost.getStatus().lastResult.selectedAction.candidateHandle,'candidate:1',
    'the UI binds the chosen action to the readiness intersection receipt, not the mechanics-only recommendation');
  assert.equal(diagnosticHost.getStatus().lastResult.selectedAction.selectionBasis,
    'current_viewer_readiness_robust_interpretation_intersection_min_score',
    'the action surface shows the readiness-conditioned selection basis');


  // Duplicate source ordinals make candidate identity ambiguous. Fail closed
  // rather than emitting a partial ranking under a complete-coverage label.
  diagnosticOnResult({
    status:'shadow_only', actorId:'private-actor-id', actorBattleKey:'private-battle-key', turnNo:4,
    decision:{
      liveHypothesisAnalysis:{
        status:'complete_live_analysis',worldCount:1,
        hypothesisSet:{complete:true,assumptions:[]},probabilitiesAssigned:false,
        recommendation:{status:'not_observed',candidateHandle:null,liveSubmissionAuthorized:false},
        rankedCandidates:[
          {candidateHandle:'candidate:1',inputOrder:0,status:'ranked'},
          {candidateHandle:'candidate:0',inputOrder:0,status:'ranked'}
        ]
      },
      liveCurrentViewerReadinessRankings:{
        schema:'veyra.strategic_current_viewer_readiness_hypothesis_rankings.v2',
        status:'stable_across_enumerated_readiness_interpretations',
        source:'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
        authority:'observational_only_not_legality',
        rankingMetric:'highest_worst_case_policy_score_across_mechanics_worlds',
        observationCoverage:{
          complete:true,totalCandidateCount:2,boundCandidateCount:2,
          fullyObservedCandidateCount:2,unknownFields:[]
        },
        readinessRankings:[{
          id:'descriptor_ignored',status:'unique_best_under_interpretation',
          candidateCount:2,blockedCandidateHandles:[],unknownCandidateHandles:[],
          unscoredCandidateHandles:[],unknownFields:[],
          candidateRankings:[
            {candidateHandle:'candidate:1',candidateIndex:0,rank:1,worstCaseScore:0.8},
            {candidateHandle:'candidate:0',candidateIndex:0,rank:2,worstCaseScore:0.2}
          ]
        }],
        recommendation:{
          status:'stable_across_enumerated_readiness_interpretations',
          candidateHandle:'candidate:1',liveSubmissionAuthorized:false
        },
        probabilitiesAssigned:false,liveSubmissionAuthorized:false
      }
    },
    submission:{status:'disabled',requestSent:false}
  });
  const duplicateOrdinalReadiness = diagnosticHost.getStatus().lastResult.currentViewerReadinessRankings;
  assert.equal(duplicateOrdinalReadiness.status,'withheld_incomplete_candidate_coverage');
  assert.equal(duplicateOrdinalReadiness.observationCoverage.complete,false);
  assert.deepEqual(duplicateOrdinalReadiness.readinessRankings,[],
    'ambiguous source ordinals withdraw the whole readiness ranking set');

  assert.equal(diagnosticStatus.lastResult.candidateSetStatus,'completeness_unverified',
    'an observed candidate count is not itself a completeness receipt');
  assert.equal(diagnosticStatus.lastResult.legalActionCount,2);
  assert.deepEqual({...diagnosticStatus.lastResult.selectedAction},
    {status:'selected',actionType:'skill',candidateHandle:'candidate:0',
      selectionBasis:'live_hypothesis_conditional_modeled_world_min_score',targetCount:2});
  assert.deepEqual({...diagnosticStatus.lastResult.requestOutcome},
    {status:'disabled',requestSent:false});
  assert.equal(diagnosticStatus.lastResult.reconciliation.status,'no_pending_submission');
  assert.equal(diagnosticStatus.lastResult.localStateReadAgeMs,175);
  assert.deepEqual({...diagnosticStatus.lastResult.multiWorldAnalysis},{
    schema:'r558_v2',
    aggregation:'maximin_over_enumerated_cells',
    probabilitiesAssigned:false,
    worldInventoryComplete:true,
    stateWorldCount:2,
    knownnessDigestWorldCount:2,
    opponentPolicyCount:3,
    completedCellCount:6,
    expectedCellCount:6,
    candidateOutcomeCount:12,
    gridComplete:true,
    missingCellCount:0,
    horizonPlies:4,
    recommendationStatus:'conditional_robust_candidate',
    qualification:'research_only_unqualified',
    liveSubmissionAuthorized:false
  },'the browser retains bounded R558 world/policy coverage without identities or recommendation handles');
  const serializedMultiWorldDiagnostics=JSON.stringify(diagnosticStatus)+JSON.stringify(reportedDiagnostics);
  for (const secret of ['private-world-id-1','private-world-id-2','private-provider-id',
    'private-simulator-id','private-evaluator-id','private-provider-config',
    'private-simulator-config','private-evaluator-config','private-qualification-detail',
    'candidate:99','a'.repeat(64),'b'.repeat(64)]) {
    assert.equal(serializedMultiWorldDiagnostics.includes(secret),false,
      'multi-world browser diagnostics exclude raw identities, digests and candidate handles');
  }
  assert.equal(diagnosticStatus.lastResult.multiWorldAnalysis.liveSubmissionAuthorized,false);

  // Revoked provider proxies must degrade to unavailable diagnostics, not
  // throw out of the browser host's result projection.
  assert.equal(typeof diagnosticOnResult,'function');
  const revokedPlanner=Proxy.revocable({}, {});
  revokedPlanner.revoke();
  diagnosticOnResult({
    status:'shadow_only',
    decision:{multiWorldPlanner:revokedPlanner.proxy}
  });
  assert.equal(diagnosticHost.getStatus().lastResult.multiWorldAnalysis,null,
    'a revoked multi-world planner proxy is treated as unavailable');

  const revokedWorldKnownness=Proxy.revocable([], {});
  revokedWorldKnownness.revoke();
  diagnosticOnResult({
    status:'shadow_only',
    decision:{
      multiWorldPlanner:{
        schema:'veyra.strategic_move.multi_world_policy_evaluation.r558.v2',
        worldKnownness:revokedWorldKnownness.proxy
      }
    }
  });
  assert.equal(diagnosticHost.getStatus().lastResult.multiWorldAnalysis.knownnessDigestWorldCount,0,
    'a revoked world-knownness array is treated as unavailable without breaking the summary');

  assert.deepEqual({...diagnosticStatus.lastResult.hypothesisAnalysis}, {
    status:'conditional_live_analysis',
    diagnosticCode:'not_observed',
    scenarioScoreBasis:'deterministic_engine_state_utility_reference',
    worldCount:3,
    hypothesisSetComplete:false,
    probabilitiesAssigned:false,
    recommendation:{
      status:'conditional_live_candidate_in_incomplete_hypothesis_set',
      candidateHandle:'candidate:0',
      liveSubmissionAuthorized:false
    },
    rankedCandidates:[
      {
        candidateHandle:'candidate:0',
        scoreRange:{min:-0.25,max:0.75},
        rankRange:{best:1,worst:2},
        availability:{presentWorldCount:3,totalWorldCount:3},
        availabilityByWorldCount:2,
        availabilityByWorld:[
          {
            worldIndex:0,status:'available',reasonCode:'not_observed',
            candidatePresentation:{
              actionType:'skill',skillKind:'atk',targetCount:2,targetBinding:'multiple_targets',
              tokenCost:4,tokenCostEvidence:'canonical_fixed_game_rule',readinessStatus:'ready',
              readinessGates:{
                cooldown:'satisfied',charges:'satisfied',ultimateReadiness:'not_applicable',
                resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
              }
            ,
              currentViewerDescriptorObservation:{
                source:'same_response_current_viewer_me_skills',
                authority:'observational_only_not_legality',
                cooldownRemaining:{status:'observed',value:0},
                chargesRemaining:{status:'observed',value:2,sourceState:'numeric_string_positive'},
                available:{status:'observed',value:false,sourceState:'boolean_false'}
              }},
            candidateDisposition:{
              status:'available',candidateOrigin:'baseline_current_viewer_candidate',
              candidateDerivedFromHypothesis:false,legalityStatus:'verified_current_viewer_provider',
              skillStatus:'available',targetStatus:'eligible',
              readinessGates:{
                cooldown:'satisfied',charges:'satisfied',ultimateReadiness:'not_applicable',
                resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
              },
              hypothesisAssumptions:[{
                assumption:'Poison may be active in this mechanics world.',
                evidenceClass:'simulator_assumption'
              }]
            }
          },
          {
            worldIndex:1,status:'available',reasonCode:'not_observed',
            candidatePresentation:{
              actionType:'skill',skillKind:'atk',targetCount:1,targetBinding:'single_target',
              tokenCost:0,tokenCostEvidence:'canonical_fixed_game_rule',readinessStatus:'unknown',
              readinessGates:{
                cooldown:'unknown',charges:'satisfied',ultimateReadiness:'not_applicable',
                resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
              }
            },
            candidateDisposition:{
              status:'available',candidateOrigin:'hypothesis_modified_candidate',
              candidateDerivedFromHypothesis:true,legalityStatus:'conditional_inferred_hypothesis_candidate',
              skillStatus:'available',targetStatus:'eligible',
              readinessGates:{
                cooldown:'unknown',charges:'satisfied',ultimateReadiness:'not_applicable',
                resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
              },
              hypothesisAssumptions:[]
            }
          }
        ]
      },
      {
        candidateHandle:'candidate:5',
        scoreRange:{min:-0.5,max:0.1},
        rankRange:{best:1,worst:2}
      },
      ...Array.from({length:3},(_,index)=>({
        candidateHandle:'candidate:' + String(index + 1),
        scoreRange:{min:-0.2 + index * 0.01,max:0.3 + index * 0.01},
        rankRange:{best:2,worst:4}
      }))
    ],
    assumptions:[
      {
        assumption:'Poison may be absent, expired, or active at this response cursor.',
        evidenceClass:'simulator_assumption'
      },
      ...Array.from({length:7},(_,index)=>({
        assumption:'Bounded hypothesis assumption ' + String(index + 2),
        evidenceClass:'cross_source_inference'
      }))
    ]
  }, 'browser diagnostics retain hypothesis ranges and assumption trace, but only stable candidate handles and safe fields');
  assert.equal(diagnosticStatus.lastResult.hypothesisAnalysis.rankedCandidates.length,5,
    'the browser status bounds visible candidate ranges to five');
  assert.equal(diagnosticStatus.lastResult.hypothesisAnalysis.assumptions.length,8,
    'the browser status bounds visible assumption traces to eight');
  // A decision whose Engine turn does not equal the turn watermark from the
  // same-response GET is withheld, even if the Engine returned a candidate.
  diagnosticOnResult({
    status:'shadow_only',
    actorId:'private-actor-id',
    actorBattleKey:'private-battle-key',
    turnNo:5,
    legalActionCount:1,
    chosenAction:{actorId:'private-actor-id',skill:{name:'Taunt'},targetId:'private-target-id'},
    decision:{
      liveHypothesisAnalysis:{
        status:'conditional_live_analysis',
        worldCount:1,
        hypothesisSet:{complete:false,assumptions:[]},
        probabilitiesAssigned:false,
        recommendation:{
          status:'conditional_live_candidate_in_incomplete_hypothesis_set',
          candidateHandle:'candidate:0',liveSubmissionAuthorized:false
        },
        rankedCandidates:[{
          candidateHandle:'candidate:0',status:'ranked',
          scoreRange:{min:0.5,max:0.5},rankRange:{best:1,worst:1}
        }]
      },
      liveCurrentViewerReadinessRankings:readinessUnboundFixture
    },
    submission:{status:'disabled',requestSent:false}
  });
  const mismatchedStatus=diagnosticHost.getStatus().lastResult;
  assert.equal(mismatchedStatus.sourceWatermark.status,'turn_mismatch');
  assert.equal(mismatchedStatus.selectedAction.status,'withheld_unbound_source');
  assert.equal(mismatchedStatus.hypothesisAnalysis.recommendation.status,'withheld_unbound_source');
  assert.equal(mismatchedStatus.hypothesisAnalysis.recommendation.candidateHandle,null);
  assert.equal(mismatchedStatus.hypothesisAnalysis.rankedCandidates.length,0,
    'a stale or mismatched source watermark cannot expose an actionable ranked candidate');
  assert.equal(mismatchedStatus.currentViewerReadinessRankings.status,'withheld_unbound_source');
  assert.deepEqual(mismatchedStatus.currentViewerReadinessRankings.readinessRankings,[],
    'readiness rankings are removed when the exact response watermark does not bind');
  assert.equal(mismatchedStatus.requestOutcome.requestSent,false);
  assert.equal(JSON.stringify(mismatchedStatus).includes('private-actor-id'),false);
  assert.equal(JSON.stringify(mismatchedStatus).includes('Taunt'),false);

  // Re-publish a same-turn decision, then age its exact source response past
  // the poll-cadence limit. The cached ranking must be withdrawn dynamically.
  diagnosticOnResult({
    status:'shadow_only',
    actorId:'private-actor-id',
    actorBattleKey:'private-battle-key',
    turnNo:4,
    legalActionCount:1,
    chosenAction:{actorId:'private-actor-id',skill:{name:'Taunt'},targetId:'private-target-id'},
    decision:{
      liveHypothesisAnalysis:{
        status:'conditional_live_analysis',
        worldCount:1,
        hypothesisSet:{complete:false,assumptions:[]},
        probabilitiesAssigned:false,
        recommendation:{
          status:'conditional_live_candidate_in_incomplete_hypothesis_set',
          candidateHandle:'candidate:0',liveSubmissionAuthorized:false
        },
        rankedCandidates:[{
          candidateHandle:'candidate:0',status:'ranked',
          scoreRange:{min:0.5,max:0.5},rankRange:{best:1,worst:1}
        }]
      },
      liveCurrentViewerReadinessRankings:readinessUnboundFixture
    },
    submission:{status:'disabled',requestSent:false}
  });
  assert.equal(diagnosticHost.getStatus().lastResult.sourceWatermark.status,'same_response_bound',
    'a recent same-turn result remains visible inside the source freshness window');
  diagnosticClock=3301;
  const expiredStatus=diagnosticHost.getStatus().lastResult;
  assert.equal(expiredStatus.sourceWatermark.localStateReadAgeMs,1301);
  assert.equal(expiredStatus.sourceWatermark.freshnessLimitMs,1300);
  assert.equal(expiredStatus.sourceWatermark.status,'stale_response',
    'cached decisions become stale as local time advances, even without a turn change');
  assert.equal(expiredStatus.selectedAction.status,'withheld_unbound_source');
  assert.equal(expiredStatus.selectedAction.candidateHandle,null);
  assert.equal(expiredStatus.hypothesisAnalysis.recommendation.status,'withheld_unbound_source');
  assert.equal(expiredStatus.hypothesisAnalysis.recommendation.candidateHandle,null);
  assert.deepEqual(expiredStatus.hypothesisAnalysis.rankedCandidates,[],
    'a stale cached result exposes no ranked candidate rows');
  assert.equal(expiredStatus.currentViewerReadinessRankings.status,'withheld_unbound_source');
  assert.deepEqual(expiredStatus.currentViewerReadinessRankings.readinessRankings,[],
    'a cached readiness ranking is withdrawn when the source response ages out');
  assert.equal(expiredStatus.requestOutcome.requestSent,false);

  assert.equal(diagnosticStatus.lastResult.hypothesisAnalysis.rankedCandidates.some(
    row=>row.candidateHandle==='candidate:4'),false,
    'candidates beyond the diagnostic display cap are not emitted');
  const safeCandidate = diagnosticStatus.lastResult.hypothesisAnalysis.rankedCandidates[0];
  assert.equal(safeCandidate.candidatePresentation,undefined,
    'union rows do not flatten the first world action into a global descriptor');
  assert.deepEqual({ ...safeCandidate.availability }, { presentWorldCount: 3, totalWorldCount: 3 },
    'the host preserves aggregate candidate presence across modeled worlds');
  assert.equal(safeCandidate.availabilityByWorld[0].candidatePresentation.skillKind,'atk');
  assert.equal(safeCandidate.availabilityByWorld[0].candidatePresentation.targetCount,2);
  assert.equal(safeCandidate.availabilityByWorld[0].candidatePresentation.tokenCost,4);
  assert.equal(safeCandidate.availabilityByWorld[0].candidatePresentation.readinessStatus,'ready');
  assert.deepEqual(safeCandidate.availabilityByWorld[0].candidatePresentation.currentViewerDescriptorObservation,{
    source:'same_response_current_viewer_me_skills',
    authority:'observational_only_not_legality',
    cooldownRemaining:{status:'observed',value:0},
    chargesRemaining:{status:'observed',value:2,sourceState:'numeric_string_positive'},
    available:{status:'observed',value:false,sourceState:'boolean_false'}
  });
  assert.equal(JSON.stringify(safeCandidate).includes('Slash'),false,
    'private skill identity is removed from the current-viewer descriptor projection');
  assert.equal(JSON.stringify(safeCandidate).includes('actor-private-identity'),false,
    'private actor identity is removed from the current-viewer descriptor projection');
  assert.equal(JSON.stringify(safeCandidate).includes('private-raw-wire-value'),false,
    'unrecognized source-wire labels and extra descriptor fields are removed');
  assert.equal(JSON.stringify(safeCandidate).includes('Slash'),false);
  assert.equal(JSON.stringify(safeCandidate).includes('actor-private-identity'),false);
  assert.equal(safeCandidate.availabilityByWorld[0].candidateDisposition.targetStatus,'eligible');
  assert.equal(safeCandidate.availabilityByWorld[1].candidatePresentation.targetCount,1,
    'the second mechanics world keeps its own target cardinality');
  assert.equal(safeCandidate.availabilityByWorld[1].candidatePresentation.tokenCost,0,
    'the second mechanics world keeps its own fixed-rule cost');
  assert.equal(safeCandidate.availabilityByWorld[1].candidatePresentation.readinessStatus,'unknown',
    'the second mechanics world keeps its own unresolved readiness');
  assert.equal(safeCandidate.availabilityByWorld[1].candidateDisposition.legalityStatus,
    'conditional_inferred_hypothesis_candidate');
  assert.deepEqual(safeCandidate.availabilityByWorld[0].candidateDisposition.hypothesisAssumptions,[{
    assumption:'Poison may be active in this mechanics world.',evidenceClass:'simulator_assumption'
  }],'per-world assumptions are retained without evidence references or private IDs');
  assert.equal(submitCalls,0,'the diagnostic transport is never asked to submit in shadow mode');
  const serializedDiagnostics=JSON.stringify(diagnosticStatus);
  const serializedCallback=JSON.stringify(reportedDiagnostics);
  assert.equal(serializedDiagnostics.includes('Taunt'),false,
    'selected skill names from private me.skills must not appear in host status');
  assert.equal(serializedCallback.includes('Taunt'),false,
    'caller-supplied observers receive the same inventory-safe summary');
  assert.deepEqual({...diagnosticStatus.lastResult.selectedAction},
    {status:'selected',actionType:'skill',candidateHandle:'candidate:0',
      selectionBasis:'live_hypothesis_conditional_modeled_world_min_score',targetCount:2});
  for (const secret of ['private-match-id','private-request-id','private-actor-id',
    'private-battle-key','private-target-id','private-target-a','private-target-b',
    'private-hypothesis-target','private-event-log-id']) {
    assert.equal(serializedDiagnostics.includes(secret),false,'diagnostics must omit private IDs');
    assert.equal(serializedCallback.includes(secret),false,'callbacks must omit private IDs');
  }
  diagnosticHost.stop();
  assert.deepEqual(diagnosticKillSwitch.calls, ['browser_shadow_stop'],
    'the diagnostic host Stop engages its R245 transport kill switch');
  assert.equal(diagnosticHost.getStatus().killSwitchEngaged, true);

  function clockBoundEngineApi(killSwitch) {
    return {
      ...diagnosticEngineApi,
      createGameClientActionTransport(options) {
        return {
          ...diagnosticEngineApi.createGameClientActionTransport(options),
          killSwitch
        };
      }
    };
  }
  async function exerciseClockFreshness(label, readClock, afterFreshRead, initiallyFresh = true) {
    const killSwitch = createTestKillSwitch();
    const clockHost = createVeyraBrowserShadowHost({
      engineApi:clockBoundEngineApi(killSwitch),
      locationRef:{href:pageHref},URLCtor:URL,URLSearchParamsCtor:URLSearchParams,
      fetchImpl:async url=>({
        ok:true,status:200,redirected:false,type:'basic',url,
        json:async()=>battlePayload()
      }),
      getStartContext:()=>({
        matchId:7001,pageUserId:'u-1',myBattleSide:'ally',initialSinceLogId:12,
        engineInputProvider:async()=>({})
      }),
      setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer,nowImpl:readClock
    });
    assert.equal(clockHost.startShadow(),true,label+': the read-only shadow host remains available');
    await new Promise(resolve=>setTimeout(resolve,0));
    const initiallyBound = clockHost.getStatus().lastResult;
    if (initiallyFresh) {
      assert.equal(initiallyBound.sourceWatermark.status,'same_response_bound',
        label+': a usable monotonic clock binds a fresh decision');
      assert.equal(initiallyBound.hypothesisAnalysis.rankedCandidates.length > 0,true);
    } else {
      assert.equal(initiallyBound.sourceWatermark.status,'freshness_unavailable',
        label+': an absent monotonic source cannot bind a fresh decision');
      assert.equal(initiallyBound.selectedAction.status,'withheld_unbound_source');
      assert.deepEqual(initiallyBound.hypothesisAnalysis.rankedCandidates,[]);
    }
    afterFreshRead();
    const invalidated = clockHost.getStatus().lastResult;
    assert.equal(invalidated.sourceWatermark.status,'freshness_unavailable',
      label+': invalid monotonic time fails freshness closed');
    assert.equal(invalidated.selectedAction.status,'withheld_unbound_source');
    assert.equal(invalidated.selectedAction.candidateHandle,null);
    assert.equal(invalidated.hypothesisAnalysis.recommendation.candidateHandle,null);
    assert.deepEqual(invalidated.hypothesisAnalysis.rankedCandidates,[],
      label+': invalid monotonic time withdraws every cached candidate row');
    assert.equal(invalidated.requestOutcome.requestSent,false);
    clockHost.stop();
  }

  let rollbackClock = 2000;
  await exerciseClockFreshness('monotonic clock rollback',()=>rollbackClock,()=>{
    rollbackClock = 1999;
  });
  await exerciseClockFreshness('unavailable monotonic clock',()=>null,()=>{},false);

  // An incomplete live-mechanics hypothesis set must remain visible to the
  // browser UI with a fixed cause category, while hostile lookalike codes are
  // collapsed and the baseline candidate remains observable.
  const coverageDiagnosticKillSwitch = createTestKillSwitch();
  let coverageDiagnosticSubmitCalls = 0;
  const coverageDiagnosticCallbacks = [];
  const coverageDiagnosticEngineApi = {
    productionSubmissionStatus:{enabled:false,code:'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED'},
    production:{submissionEnabled:false,modelAccepted:false},
    createCurrentViewerNativeLegalActionProvider() { return () => []; },
    createGameClientActionTransport() {
      return {
        killSwitch:coverageDiagnosticKillSwitch,
        async readBattleState() { throw new Error('coverage diagnostic fixture must not poll'); },
        reconcileFreshState() { return {status:'no_pending_submission'}; },
        async submit() {
          coverageDiagnosticSubmitCalls += 1;
          throw new Error('coverage diagnostic fixture must not submit');
        }
      };
    },
    createGameClientAutoPlayer(options) {
      const baselineResult = {
        status:'shadow_only',
        turnNo:4,
        actorId:'private-actor-id',
        actorBattleKey:'ally:1',
        legalActionCount:2,
        chosenAction:{actorId:'private-actor-id',skill:{name:'Slash'},targetId:'private-target-id'},
        candidateSetCoverage:{
          status:'complete_for_current_viewer_inventory',
          scope:'same_response_me_skills_inventory',
          inventorySkillCount:2,
          legalSkillCount:1,
          excludedSkillCount:1,
          legalActionCount:2,
          evaluatedTargetEntries:10,
          eligibleTargetEntries:2,
          excludedTargetEntries:8,
          actorId:'private-actor-id',
          skillNames:['Slash']
        },
        submission:{status:'disabled',requestSent:false,requestId:'private-request-id'}
      };
      return {
        start() {
          options.onResult({
            ...baselineResult,
            decision:{liveHypothesisAnalysisStatus:{
              status:'incomplete_coverage',
              code:'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
            }}
          });
          options.onResult({
            ...baselineResult,
            candidateSetCoverage:{
              ...baselineResult.candidateSetCoverage,
              status:'complete_for_current_viewer_inventory_PRIVATE_ACCOUNT_4401',
              actorId:'private-actor-id',
              skillNames:['Private Skill']
            },
            decision:{chosenDecisionBasis:'live_hypothesis_robust_min_score_PRIVATE_ACCOUNT_4401',
              liveHypothesisAnalysisStatus:{
              status:'incomplete_coverage',
              code:'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE_PRIVATE_ACCOUNT_4401',
              scenarioScoreBasis:'PRIVATE_ACCOUNT_4401_SCORE'
            }}
          });
          options.onResult({
            ...baselineResult,
            chosenAction:null,
            decision:{
              selectionStatus:'abstain_unresolved_action_outcomes',
              selectionBlockers:[{
                reasonCode:'heal_multiplier_incomplete',
                unresolvedInputs:['eventTimeHealMultiplier'],
                privateTargetId:'private-unresolved-target'
              }],
              liveHypothesisAnalysis:{
                status:'conditional_live_analysis',
                worldCount:3,
                hypothesisSet:{complete:false,probabilitiesAssigned:false,assumptions:[]},
                probabilitiesAssigned:false,
                recommendation:{
                  status:'withheld_unresolved_action_outcomes',
                  candidateHandle:null,
                  unresolvedCandidates:[{
                    candidateHandle:'candidate:0',
                    reasonCode:'heal_multiplier_incomplete'
                  }],
                  liveSubmissionAuthorized:false
                },
                rankedCandidates:[
                  {
                    candidateHandle:'candidate:0',
                    status:'outcome_unresolved',
                    scoreRange:{min:-999,max:999},
                    rankRange:{best:1,worst:99},
                    reasonCode:'heal_multiplier_incomplete',
                    unresolvedInputs:['eventTimeHealMultiplier'],
                    privateTargetId:'private-unresolved-target'
                  },
                  {
                    candidateHandle:'candidate:1',
                    scoreRange:{min:-0.5,max:0.1},
                    rankRange:{best:2,worst:3}
                  }
                ]
              },
                multiWorldPlanner:{
                  schema:'veyra.strategic_move.multi_world_policy_evaluation.r558.v2',
                  aggregation:'maximin_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells',
                  probabilitiesAssigned:false,
                  worldInventoryComplete:false,
                  stateWorldCount:3,
                  worldKnownness:[
                    {worldId:'private-synthetic-world',knownnessSha256:null}
                  ],
                  opponentPolicyCount:2,
                  completedCellCount:5,
                  expectedCellCount:6,
                  candidateOutcomeCount:10,
                  gridComplete:false,
                  missingCellKeys:['private-missing-world-policy-cell'],
                  horizonPlies:4,
                  recommendation:{
                    status:'withheld_robust_tie',
                    candidateHandle:null,
                    liveSubmissionAuthorized:false,
                    qualification:'private-tie-detail'
                  }
              }
            }
          });
          return true;
        },
        stop() { return true; },
        tickNow() { return false; }
      };
    }
  };
  const coverageDiagnosticHost = createVeyraBrowserShadowHost({
    engineApi:coverageDiagnosticEngineApi,
    locationRef:{href:pageHref},
    URLCtor:URL,
    URLSearchParamsCtor:URLSearchParams,
    fetchImpl:async()=>{throw new Error('coverage diagnostic fixture must not fetch');},
    getStartContext:()=>({
      matchId:7001,pageUserId:'u-1',myBattleSide:'ally',initialSinceLogId:12,
      engineInputProvider:()=>({})
    }),
    setTimeoutImpl:timerFn,
    clearTimeoutImpl:clearTimer,
    onResult:result=>coverageDiagnosticCallbacks.push(result)
  });
  assert.equal(coverageDiagnosticHost.startShadow(),true);
  assert.equal(coverageDiagnosticCallbacks.length,3,
    'coverage and unresolved-outcome results reach the sanitized observer');
  assert.equal(coverageDiagnosticCallbacks[0].multiWorldAnalysis,null,
    'the browser does not invent a multi-world summary when the Engine did not supply one');
  const trustedCoverageStatus=coverageDiagnosticCallbacks[0].hypothesisAnalysis;
  assert.equal(trustedCoverageStatus.status,'incomplete_coverage');
  assert.equal(trustedCoverageStatus.diagnosticCode,'mechanics_coverage_incomplete',
    'the exact mechanics coverage code maps to a bounded browser diagnostic');
  assert.equal(trustedCoverageStatus.hypothesisSetComplete,false);
  assert.equal(trustedCoverageStatus.probabilitiesAssigned,false);
  assert.equal(coverageDiagnosticCallbacks[0].candidateAvailability,'available',
    'incomplete hypothesis coverage does not erase the independently verified baseline candidate');
  assert.equal(coverageDiagnosticCallbacks[0].candidateSetStatus,'complete_for_current_viewer_inventory',
    'the browser exposes the validated same-response current-viewer inventory scope');
  assert.deepEqual({ ...coverageDiagnosticCallbacks[0].candidateSetCoverage }, {
    status:'complete_for_current_viewer_inventory',
    scope:'same_response_me_skills_inventory',
    inventorySkillCount:2,
    legalSkillCount:1,
    excludedSkillCount:1,
    legalActionCount:2,
    evaluatedTargetEntries:10,
    eligibleTargetEntries:2,
    excludedTargetEntries:8
  }, 'browser diagnostics retain only the bounded candidate-set receipt fields');
  assert.equal(coverageDiagnosticCallbacks[1].candidateSetStatus,'completeness_unverified',
    'malformed or caller-controlled candidate-set proof is not promoted');
  assert.equal(coverageDiagnosticCallbacks[1].candidateSetCoverage,null);

  assert.equal(coverageDiagnosticCallbacks[0].sourceWatermark.status,'unresolved',
    'a synchronous Engine result without a completed same-origin state GET has no source watermark');
  assert.equal(coverageDiagnosticCallbacks[0].selectedAction.status,'withheld_unbound_source',
    'configured-policy selections remain withheld until the exact response is bound');
  assert.equal(coverageDiagnosticCallbacks[0].selectedAction.candidateHandle,null,
    'an unbound configured-policy baseline cannot expose a hypothesis candidate handle');
  assert.equal(coverageDiagnosticCallbacks[0].selectedAction.selectionBasis,'not_observed',
    'the selection basis is withheld without a same-response state watermark');
  assert.equal(coverageDiagnosticCallbacks[1].selectedAction.candidateHandle,null,
    'an unrecognized caller-controlled decision basis cannot attach a candidate handle');
  assert.equal(coverageDiagnosticCallbacks[1].selectedAction.selectionBasis,'not_observed',
    'unrecognized decision basis strings are collapsed to a fixed diagnostic');
  assert.equal(coverageDiagnosticCallbacks[0].requestOutcome.requestSent,false);
  assert.equal(coverageDiagnosticCallbacks[1].hypothesisAnalysis.status,'incomplete_coverage');
  assert.equal(coverageDiagnosticCallbacks[1].hypothesisAnalysis.diagnosticCode,'not_observed',
    'lookalike codes cannot smuggle account or other private values into browser diagnostics');
  assert.equal(coverageDiagnosticCallbacks[1].hypothesisAnalysis.scenarioScoreBasis,null,
    'caller-controlled score-basis strings are not reflected into browser diagnostics');
  const unresolvedOutcomeDiagnostics=coverageDiagnosticCallbacks[2];
  assert.deepEqual({...unresolvedOutcomeDiagnostics.multiWorldAnalysis},{
    schema:'r558_v2',
    aggregation:'maximin_over_enumerated_cells',
    probabilitiesAssigned:false,
    worldInventoryComplete:false,
    stateWorldCount:3,
    knownnessDigestWorldCount:0,
    opponentPolicyCount:2,
    completedCellCount:5,
    expectedCellCount:6,
    candidateOutcomeCount:10,
    gridComplete:false,
    missingCellCount:1,
    horizonPlies:4,
    recommendationStatus:'withheld_robust_tie',
    qualification:'research_only_unqualified',
    liveSubmissionAuthorized:false
  },'incomplete/tied world-policy coverage remains visible but never becomes a recommendation');
  const unresolvedMultiWorldJson=JSON.stringify(unresolvedOutcomeDiagnostics);
  for (const secret of ['private-synthetic-world','private-missing-world-policy-cell',
    'private-tie-detail']) {
    assert.equal(unresolvedMultiWorldJson.includes(secret),false,
      'withheld multi-world diagnostics omit raw world and missing-cell identities');
  }
  assert.equal(unresolvedOutcomeDiagnostics.sourceWatermark.status,'unresolved',
    'this synchronous callback has no same-origin state GET watermark');
  assert.equal(unresolvedOutcomeDiagnostics.selectedAction.status,'withheld_unbound_source',
    'source binding takes precedence over any action-outcome abstention detail');
  assert.deepEqual({...unresolvedOutcomeDiagnostics.selectedAction},{
    status:'withheld_unbound_source',
    actionType:'not_observed',
    candidateHandle:null,
    selectionBasis:'not_observed',
    targetCount:null
  });
  assert.equal(unresolvedOutcomeDiagnostics.hypothesisAnalysis.recommendation.status,
    'withheld_unbound_source');
  assert.deepEqual(unresolvedOutcomeDiagnostics.hypothesisAnalysis.rankedCandidates,[],
    'unbound source responses expose no candidate rows, even unresolved ones');
  assert.equal(unresolvedOutcomeDiagnostics.requestOutcome.requestSent,false);
  const coverageDiagnosticJson=JSON.stringify(coverageDiagnosticHost.getStatus())
    + JSON.stringify(coverageDiagnosticCallbacks);
  assert.equal(coverageDiagnosticJson.includes('LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'),false,
    'internal uppercase failure codes are not forwarded into the page');
  assert.equal(coverageDiagnosticJson.includes('PRIVATE_ACCOUNT_4401'),false,
    'caller-controlled diagnostic suffixes are not forwarded');
  assert.equal(coverageDiagnosticJson.includes('private-actor-id'),false);
  assert.equal(coverageDiagnosticJson.includes('private-target-id'),false);
  assert.equal(coverageDiagnosticJson.includes('private-unresolved-target'),false);
  assert.equal(coverageDiagnosticJson.includes('eventTimeHealMultiplier'),false);
  assert.equal(coverageDiagnosticJson.includes('heal_multiplier_incomplete'),false);
  assert.equal(coverageDiagnosticSubmitCalls,0,
    'surfacing incomplete hypothesis coverage does not invoke submission');
  coverageDiagnosticHost.stop();
  assert.equal(coverageDiagnosticHost.getStatus().killSwitchEngaged,true);
  assert.deepEqual(coverageDiagnosticKillSwitch.calls,['browser_shadow_stop']);

  // Consecutive same-origin state GET failures back off at the host timer
  // boundary. A successful decoded GET resets the delay even if the following
  // Engine-input step fails; manual Tick bypasses the pending delay and Stop
  // cancels the next scheduled poll.
  const reconnectHostTimers = [];
  const reconnectHostErrors = [];
  let reconnectHostFetches = 0;
  const expectedRetryDelays = [1000, 2000, 4000, 8000, 16000, 30000, 30000];
  const reconnectHost = createVeyraBrowserShadowHost({
    engineApi,
    locationRef: { href: pageHref },
    URLCtor: URL,
    URLSearchParamsCtor: URLSearchParams,
    fetchImpl: async url => {
      reconnectHostFetches += 1;
      if (reconnectHostFetches <= expectedRetryDelays.length) {
        throw new Error('synthetic temporary network failure');
      }
      return { ok: true, status: 200, redirected: false, type: 'basic', url,
        json: async () => battlePayload() };
    },
    getStartContext: () => ({
      matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally',
      initialSinceLogId: 12,
      engineInputProvider: () => {
        throw Object.assign(new Error('synthetic post-read Engine boundary'), {
          code: 'GAME_CLIENT_ENGINE_NATIVE_ROSTER_REQUIRED'
        });
      }
    }),
    pollIntervalMs: 1000,
    setTimeoutImpl(callback, delay) {
      const handle = { callback, delay, cleared: false };
      reconnectHostTimers.push(handle);
      return handle;
    },
    clearTimeoutImpl(handle) { if (handle) handle.cleared = true; },
    onError: error => reconnectHostErrors.push(error)
  });
  assert.equal(reconnectHost.startShadow(), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reconnectHostFetches, 1);
  assert.equal(reconnectHostTimers[0].delay, expectedRetryDelays[0],
    'the first state-read failure uses the configured base interval');
  assert.equal(reconnectHost.getStatus().stateReadReconnectAttempts, 1);
  assert.equal(reconnectHost.getStatus().stateReadNextRetryDelayMs, expectedRetryDelays[0]);

  for (let attempts = 2; attempts <= expectedRetryDelays.length; attempts += 1) {
    reconnectHostTimers[attempts - 2].callback();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reconnectHostFetches, attempts,
      'each retry timer performs exactly one same-origin state read');
    assert.equal(reconnectHostTimers[attempts - 1].delay, expectedRetryDelays[attempts - 1],
      'the retry delay doubles and then remains capped at 30 seconds');
    assert.equal(reconnectHost.getStatus().stateReadReconnectAttempts, attempts);
    assert.equal(reconnectHost.getStatus().stateReadNextRetryDelayMs,
      expectedRetryDelays[attempts - 1]);
  }

  const pendingLongRetry = reconnectHostTimers.at(-1);
  assert.equal(pendingLongRetry.delay, 30000);
  assert.equal(reconnectHost.tickNow(), true,
    'an explicit manual Tick bypasses the pending long retry delay');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(pendingLongRetry.cleared, true,
    'manual Tick cancels the pending retry timer before reading immediately');
  assert.equal(reconnectHostFetches, expectedRetryDelays.length + 1,
    'manual Tick performs the next state GET without waiting for the 30-second timer');
  assert.equal(reconnectHost.getStatus().stateReadReconnectAttempts, 0,
    'a successfully decoded state response resets the failure count before Engine evaluation');
  assert.equal(reconnectHostTimers.at(-1).delay, 1000,
    'an Engine-input error after a successful GET returns normal polling to the base interval');
  assert.equal(reconnectHost.getStatus().stateReadNextRetryDelayMs, null,
    'a successful read leaves no retry delay, even though normal polling continues');
  assert.equal(reconnectHost.getStatus().productionSubmissionEnabled, false);
  assert.equal(reconnectHost.getStatus().modelAccepted, false);
  assert.equal(reconnectHost.stop(), true);
  assert.equal(reconnectHostTimers.at(-1).cleared, true,
    'Stop cancels the next scheduled poll');
  assert.equal(reconnectHost.getStatus().stateReadNextRetryDelayMs, null);
  assert.equal(reconnectHostFetches, expectedRetryDelays.length + 1,
    'the retry test makes state GETs only and never submits an action');
  assert.equal(reconnectHostErrors.length, expectedRetryDelays.length + 1,
    'seven transport failures plus one post-read Engine error are surfaced');

  // Stop must invalidate an async provider result from its exact start
  // generation. A quick restart must not make the old result current again.
  let stopContextCalls = 0;
  let stopStateReads = 0;
  let stopTimerSchedules = 0;
  let stopLegalActionEvaluations = 0;
  const stopProviderRuns = [];
  const stoppedProviderErrors = [];
  const stopLifecycleEngineApi = Object.assign({}, engineApi, {
    createCurrentViewerNativeLegalActionProvider() {
      const provider = engineApi.createCurrentViewerNativeLegalActionProvider();
      return (...args) => {
        stopLegalActionEvaluations += 1;
        return provider(...args);
      };
    }
  });
  const stopLifecycleHost = createVeyraBrowserShadowHost({
    engineApi: stopLifecycleEngineApi,
    locationRef: { href: pageHref },
    URLCtor: URL,
    URLSearchParamsCtor: URLSearchParams,
    fetchImpl: async (url, options) => {
      stopStateReads += 1;
      return { ok: true, status: 200, redirected: false, type: 'basic', url,
        json: async () => battlePayload() };
    },
    getStartContext: () => {
      stopContextCalls += 1;
      const started = deferred();
      const result = deferred();
      stopProviderRuns.push({ started, result });
      return {
        matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally',
        isSoloBattle: true, initialSinceLogId: 12,
        engineInputProvider: () => {
          started.resolve();
          return result.promise;
        }
      };
    },
    setTimeoutImpl: () => ++stopTimerSchedules,
    clearTimeoutImpl: () => {},
    onError: error => stoppedProviderErrors.push(error)
  });

  assert.equal(stopLifecycleHost.startShadow(), true);
  await stopProviderRuns[0].started.promise;
  assert.equal(stopLifecycleHost.stop(), true,
    'Stop invalidates a provider that is currently awaiting page data');
  assert.equal(stopLifecycleHost.startShadow(), true,
    'a new explicit session can start while the previous provider is still pending');
  await stopProviderRuns[1].started.promise;

  stopProviderRuns[0].result.resolve({ roster: [] });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(stopLegalActionEvaluations, 0,
    'a stale provider result cannot advance into native legal-action evaluation after restart');
  assert.equal(stopLifecycleHost.getStatus().shadowRunning, true,
    'the old provider completion does not stop or overwrite the newer session');
  assert.equal(stoppedProviderErrors.length, 0,
    'a stale completion from a user-stopped session is not reported as a runtime fault');
  assert.equal(stopTimerSchedules, 0,
    'a stopped session does not schedule another poll');

  assert.equal(stopLifecycleHost.stop(), true);
  stopProviderRuns[1].result.resolve({ roster: [] });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(stopLegalActionEvaluations, 0,
    'the latest provider result is also discarded when its own session is stopped');
  assert.equal(stopContextCalls, 2);
  assert.equal(stopStateReads, 2);
  assert.equal(stopTimerSchedules, 0);
  assert.equal(stoppedProviderErrors.length, 0);
  assert.equal(stopLifecycleHost.getStatus().status, 'shadow_stopped');
  assert.equal(stopLifecycleHost.getStatus().lastError, null);

  // A GET can be in flight before Stop, just like the async Engine input
  // provider tested above. Its completion must be discarded before the old
  // poller reconciles state or updates diagnostics shared with a later session.
  function createDeferredReadHarness() {
    const pendingReads = [];
    const counts = { reconciliationCalls: 0, providerCalls: 0, timerSchedules: 0, timerClears: 0 };
    const errors = [];
    const instrumentedEngineApi = Object.assign({}, engineApi, {
      createGameClientActionTransport(options) {
        const baseTransport = engineApi.createGameClientActionTransport(options);
        return Object.assign({}, baseTransport, {
          reconcileFreshState(...args) {
            counts.reconciliationCalls += 1;
            const result = baseTransport.reconcileFreshState(...args);
            return {
              ...(result && typeof result === 'object' ? result : {}),
              status: 'fixture_reconciled',
              currentTurnNo: args[0]?.match?.turn_no ?? null
            };
          }
        });
      }
    });
    const host = createVeyraBrowserShadowHost({
      engineApi: instrumentedEngineApi,
      locationRef: { href: pageHref },
      URLCtor: URL,
      URLSearchParamsCtor: URLSearchParams,
      fetchImpl: async url => {
        const read = deferred();
        pendingReads.push({ ...read, url });
        return read.promise;
      },
      getStartContext: () => ({
        matchId: 7001,
        pageUserId: 'u-1',
        myBattleSide: 'ally',
        initialSinceLogId: 12,
        engineInputProvider: () => {
          counts.providerCalls += 1;
          throw Object.assign(new Error('synthetic provider stop'), {
            code: 'GAME_CLIENT_ENGINE_NATIVE_ROSTER_REQUIRED'
          });
        }
      }),
      setTimeoutImpl: () => ++counts.timerSchedules,
      clearTimeoutImpl: () => { counts.timerClears += 1; },
      nowImpl: () => 2000,
      onError: error => errors.push(error)
    });
    return { host, pendingReads, counts, errors };
  }

  function resolveDeferredRead(read, turnNo) {
    read.resolve({
      ok: true,
      status: 200,
      redirected: false,
      type: 'basic',
      url: read.url,
      json: async () => battlePayload({
        match: { match_id: 7001, turn_no: turnNo, ended: false }
      })
    });
  }

  // Start must synchronously reach fetch after deadline installation. An
  // immediate Stop must not leave a deferred microtask that starts a GET later.
  const immediateStop = createDeferredReadHarness();
  assert.equal(immediateStop.host.startShadow(), true);
  assert.equal(immediateStop.pendingReads.length, 1,
    'the explicit Start begins its deadline-bound GET before returning');
  assert.equal(immediateStop.host.stop(), true,
    'an immediate Stop invalidates the already-started request session');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(immediateStop.pendingReads.length, 1,
    'Stop is never followed by a deferred late-started GET');
  resolveDeferredRead(immediateStop.pendingReads[0], 5);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(immediateStop.counts.reconciliationCalls, 0,
    'the already-started GET cannot reconcile after an immediate Stop');
  assert.equal(immediateStop.counts.providerCalls, 0,
    'the already-started GET cannot enter the Engine provider after Stop');
  assert.equal(immediateStop.counts.timerSchedules, 0,
    'the stopped poller does not schedule another timer');

  const stopDuringRead = createDeferredReadHarness();
  assert.equal(stopDuringRead.host.startShadow(), true);
  assert.equal(stopDuringRead.pendingReads.length, 1,
    'the explicit start issues one state GET before Stop');
  assert.equal(stopDuringRead.host.stop(), true,
    'Stop invalidates a session while its state GET is still pending');
  resolveDeferredRead(stopDuringRead.pendingReads[0], 6);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopDuringRead.counts.reconciliationCalls, 0,
    'a state GET completed after Stop cannot enter reconciliation');
  assert.equal(stopDuringRead.counts.providerCalls, 0,
    'a state GET completed after Stop cannot enter the Engine input provider');
  assert.equal(stopDuringRead.counts.timerSchedules, 0,
    'a stopped poller does not schedule another timer after its GET settles');
  assert.equal(stopDuringRead.host.getStatus().lastStateReadTurnNo, null,
    'a stopped session cannot publish diagnostics from its late state response');
  assert.equal(stopDuringRead.host.getStatus().lastReconciliation, null);
  assert.equal(stopDuringRead.errors.length, 0,
    'the internal stopped-session sentinel is not reported as a runtime failure');

  const readAcrossRestart = createDeferredReadHarness();
  assert.equal(readAcrossRestart.host.startShadow(), true);
  await new Promise(resolve => setImmediate(resolve));
  const oldRead = readAcrossRestart.pendingReads[0];
  assert.ok(oldRead);
  assert.equal(readAcrossRestart.host.stop(), true);
  assert.equal(readAcrossRestart.host.startShadow(), true,
    'a new explicit session can start while the old state GET is still pending');
  await new Promise(resolve => setImmediate(resolve));
  const newRead = readAcrossRestart.pendingReads[1];
  assert.ok(newRead);
  resolveDeferredRead(newRead, 8);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(readAcrossRestart.counts.reconciliationCalls, 1,
    'the current session reconciles its own fresh state');
  assert.equal(readAcrossRestart.counts.providerCalls, 1,
    'the current session proceeds to its own Engine input provider');
  assert.equal(readAcrossRestart.host.getStatus().lastStateReadTurnNo, 8);
  const currentReconciliation = readAcrossRestart.host.getStatus().lastReconciliation;
  assert.equal(currentReconciliation.currentTurnNo, 8);
  assert.equal(readAcrossRestart.counts.timerSchedules, 1,
    'only the current poller schedules its next timer');

  resolveDeferredRead(oldRead, 4);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(readAcrossRestart.counts.reconciliationCalls, 1,
    'the superseded GET cannot reconcile after the replacement session starts');
  assert.equal(readAcrossRestart.counts.providerCalls, 1,
    'the superseded GET cannot enter the Engine input provider');
  assert.equal(readAcrossRestart.host.getStatus().lastStateReadTurnNo, 8,
    'the old response cannot overwrite the replacement session state-read diagnostics');
  assert.deepEqual(readAcrossRestart.host.getStatus().lastReconciliation, currentReconciliation,
    'the old response cannot overwrite replacement-session reconciliation diagnostics');
  assert.equal(readAcrossRestart.counts.timerSchedules, 1,
    'the superseded poller cannot schedule a timer after its GET settles');
  assert.equal(readAcrossRestart.host.stop(), true);
  assert.equal(readAcrossRestart.counts.timerClears, 1,
    'Stop still clears the replacement poller timer exactly once');

  const badHost = createVeyraBrowserShadowHost({
    engineApi,locationRef:{href:pageHref},URLCtor:URL,URLSearchParamsCtor:URLSearchParams,
    fetchImpl:async()=>{throw new Error('must not run');},
    getStartContext:()=>({matchId:7001,pageUserId:'u-1',myBattleSide:'ally',
      transport:{submit:async()=>{throw new Error('caller transport must never be accepted');}},
      engineInputProvider:()=>({})}),
    setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer
  });
  assert.equal(badHost.startShadow(),false);
  assert.equal(badHost.getStatus().lastError.code,'VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED');

  const providerOverrideHost = createVeyraBrowserShadowHost({
    engineApi,locationRef:{href:pageHref},URLCtor:URL,URLSearchParamsCtor:URLSearchParams,
    fetchImpl:async()=>{throw new Error('must not run');},
    getStartContext:()=>({matchId:7001,pageUserId:'u-1',myBattleSide:'ally',
      engineInputProvider:()=>({}),legalActionsProvider:()=>[]}),
    setTimeoutImpl:timerFn,clearTimeoutImpl:clearTimer
  });
  assert.equal(providerOverrideHost.startShadow(),false);
  assert.equal(providerOverrideHost.getStatus().lastError.code,'VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED',
    'page adapters cannot replace the canonical seven-gate legal-action provider');

  // A route change while the same-origin state GET is in flight invalidates
  // the response before it reaches actor mapping or candidate evaluation.
  const navigationReadStarted = deferred();
  const navigationReadResult = deferred();
  const navigationReadLocation = { href: pageHref };
  const navigationReadErrors = [];
  let navigationReadCount = 0;
  let navigationReadInputProviderCalls = 0;
  let navigationReadLegalEvaluations = 0;
  const navigationReadEngineApi = Object.assign({}, engineApi, {
    createCurrentViewerNativeLegalActionProvider() {
      return () => {
        navigationReadLegalEvaluations += 1;
        return [];
      };
    }
  });
  const navigationReadHost = createVeyraBrowserShadowHost({
    engineApi: navigationReadEngineApi,
    locationRef: navigationReadLocation,
    URLCtor: URL,
    URLSearchParamsCtor: URLSearchParams,
    fetchImpl: async () => {
      navigationReadCount += 1;
      navigationReadStarted.resolve();
      return navigationReadResult.promise;
    },
    getStartContext: () => ({
      matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally', initialSinceLogId: 12,
      engineInputProvider: () => {
        navigationReadInputProviderCalls += 1;
        return { roster: [] };
      }
    }),
    setTimeoutImpl: timerFn,
    clearTimeoutImpl: clearTimer,
    onError: error => navigationReadErrors.push(error)
  });
  assert.equal(navigationReadHost.startShadow(), true);
  await navigationReadStarted.promise;
  navigationReadLocation.href = 'https://game.example/pvp_battle.php?match_id=7002';
  navigationReadResult.resolve({
    ok: true, status: 200, redirected: false, type: 'basic', url: stateUrl.href,
    json: async () => battlePayload()
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(navigationReadCount, 1, 'navigation never starts a second state GET');
  assert.equal(navigationReadInputProviderCalls, 0,
    'a state response received after navigation is discarded before Engine input');
  assert.equal(navigationReadLegalEvaluations, 0,
    'a stale response cannot reach the canonical legal-action provider');
  assert.equal(navigationReadHost.getStatus().shadowRunning, false,
    'navigation stops the pinned shadow session');
  assert.equal(navigationReadHost.getStatus().lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
  assert.equal(navigationReadErrors.at(-1)?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
  assert.equal(navigationReadHost.getStatus().requestSent, false);
  assert.equal(navigationReadHost.stop(), false, 'the navigated session is already stopped');

  // Navigation must also stop the retry path when the state request itself
  // rejects; otherwise a failed GET could keep polling the previously pinned
  // match after the browser moved to another page.
  const rejectedNavigationStarted = deferred();
  let rejectNavigationRead;
  const rejectedNavigationResult = new Promise((resolve, reject) => {
    rejectNavigationRead = reject;
  });
  // Keep the intentionally rejected fixture promise observed even if the
  // test schedules rejection before the transport's await continuation runs.
  rejectedNavigationResult.catch(() => {});
  const rejectedNavigationLocation = { href: pageHref };
  const rejectedNavigationErrors = [];
  let rejectedNavigationReads = 0;
  let rejectedNavigationInputCalls = 0;
  const rejectedNavigationHost = createVeyraBrowserShadowHost({
    engineApi,
    locationRef: rejectedNavigationLocation,
    URLCtor: URL,
    URLSearchParamsCtor: URLSearchParams,
    fetchImpl: async () => {
      rejectedNavigationReads += 1;
      rejectedNavigationStarted.resolve();
      return rejectedNavigationResult.promise;
    },
    getStartContext: () => ({
      matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally', initialSinceLogId: 12,
      engineInputProvider: () => {
        rejectedNavigationInputCalls += 1;
        return { roster: [] };
      }
    }),
    setTimeoutImpl: timerFn,
    clearTimeoutImpl: clearTimer,
    onError: error => rejectedNavigationErrors.push(error)
  });
  assert.equal(rejectedNavigationHost.startShadow(), true);
  await rejectedNavigationStarted.promise;
  rejectedNavigationLocation.href = 'https://game.example/pvp_battle.php?match_id=7002';
  rejectNavigationRead(new Error('synthetic network failure'));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(rejectedNavigationReads, 1,
    'a rejected state read after navigation cannot trigger another poll');
  assert.equal(rejectedNavigationInputCalls, 0,
    'a rejected state read cannot reach Engine input');
  assert.equal(rejectedNavigationHost.getStatus().shadowRunning, false,
    'navigation stops the host even when the in-flight state read rejects');
  assert.equal(rejectedNavigationHost.getStatus().lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
  assert.equal(rejectedNavigationErrors.at(-1)?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
  assert.equal(rejectedNavigationHost.getStatus().requestSent, false);
  assert.equal(rejectedNavigationHost.stop(), false);

  // The same page binding is checked after an asynchronous page adapter as
  // well; an adapter result cannot be applied to the newly displayed match.
  const navigationProviderResult = deferred();
  const navigationProviderLocation = { href: pageHref };
  const navigationProviderErrors = [];
  let navigationInputProviderCalls = 0;
  let navigationProviderLegalEvaluations = 0;
  let pendingNavigationProvider = null;
  const navigationProviderEngineApi = Object.create(engineApi);
  Object.defineProperty(navigationProviderEngineApi, 'createGameClientAutoPlayer', {
    value(options) {
      return {
        start() {
          pendingNavigationProvider = options.engineInputProvider({
            payload: battlePayload(),
            pageUserId: 'u-1',
            myBattleSide: 'ally'
          });
          return true;
        },
        stop() { return true; },
        tickNow() { return false; },
        getStatus() { return { running: true, inFlight: false }; }
      };
    }
  });
  const navigationProviderHost = createVeyraBrowserShadowHost({
    engineApi: navigationProviderEngineApi,
    locationRef: navigationProviderLocation,
    URLCtor: URL,
    URLSearchParamsCtor: URLSearchParams,
    fetchImpl: async () => { throw new Error('the promise continuation fixture does not poll'); },
    getStartContext: () => ({
      matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally', initialSinceLogId: 12,
      engineInputProvider: () => {
        navigationInputProviderCalls += 1;
        return navigationProviderResult.promise;
      }
    }),
    setTimeoutImpl: timerFn,
    clearTimeoutImpl: clearTimer,
    onError: error => navigationProviderErrors.push(error)
  });
  const originalPromiseThen = Object.getOwnPropertyDescriptor(Promise.prototype, 'then');
  let poisonedPromiseThenCalls = 0;
  Object.defineProperty(Promise.prototype, 'then', {
    ...originalPromiseThen,
    value() {
      poisonedPromiseThenCalls += 1;
      throw new Error('page-mutated Promise.prototype.then was consulted after host initialization');
    }
  });
  try {
    assert.equal(navigationProviderHost.startShadow(), true);
    assert.equal(navigationInputProviderCalls, 1,
      'the fake auto-player synchronously enters the host Engine-input promise boundary');
    assert.ok(pendingNavigationProvider && typeof pendingNavigationProvider === 'object',
      'the host returns its own continuation promise');
  } finally {
    Object.defineProperty(Promise.prototype, 'then', originalPromiseThen);
  }
  assert.equal(poisonedPromiseThenCalls, 0,
    'the host attaches the Engine-input continuation through its captured Promise.prototype.then');
  navigationProviderLocation.href = 'https://game.example/pvp_battle.php?match_id=7002';
  navigationProviderResult.resolve({ roster: [] });
  await assert.rejects(
    () => pendingNavigationProvider,
    error => error?.code === 'VEYRA_BROWSER_RUN_STOPPED',
    'a resolved stale adapter result is rejected after the page/match binding changes'
  );
  assert.equal(navigationProviderLegalEvaluations, 0,
    'the resolved stale adapter result cannot advance to legal-action evaluation');
  assert.equal(navigationProviderHost.getStatus().shadowRunning, false);
  assert.equal(navigationProviderHost.getStatus().lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
  assert.equal(navigationProviderErrors.at(-1)?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
  assert.equal(navigationProviderHost.getStatus().requestSent, false);
  assert.equal(navigationProviderHost.stop(), false);

  // The host revalidates its exact page/match pin at the transport boundary,
  // independently of the poller's Stop generation and R245's own-turn checks.
  // This synthetic transport never sends a request; it proves stale page state
  // cannot reach the delegated submit implementation.
  {
    const submitGuardLocation = { href: pageHref };
    const submitGuardErrors = [];
    let delegatedSubmitCalls = 0;
    let guardedTransport = null;
    const submitGuardKillSwitch = createTestKillSwitch();
    const submitGuardEngineApi = Object.assign({}, engineApi, {
      createGameClientActionTransport() {
        return {
          killSwitch: submitGuardKillSwitch,
          readBattleState() { throw new Error('the submit-boundary fixture does not poll'); },
          reconcileFreshState() { return { reconciliationBlocked: false }; },
          submit() {
            delegatedSubmitCalls += 1;
            return { status: 'synthetic_delegation' };
          }
        };
      },
      createGameClientAutoPlayer({ transport }) {
        guardedTransport = transport;
        return {
          start() { return true; },
          stop() { return true; },
          tickNow() { return true; },
          getStatus() { return { running: false, inFlight: false }; }
        };
      }
    });
    const submitGuardHost = createVeyraBrowserShadowHost({
      engineApi: submitGuardEngineApi,
      locationRef: submitGuardLocation,
      URLCtor: URL,
      URLSearchParamsCtor: URLSearchParams,
      fetchImpl: async () => { throw new Error('no state request is expected in this fixture'); },
      getStartContext: () => ({
        matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally', initialSinceLogId: 12
      }),
      setTimeoutImpl: timerFn,
      clearTimeoutImpl: clearTimer,
      onError: error => submitGuardErrors.push(error)
    });
    assert.equal(submitGuardHost.startShadow(), true);
    assert.ok(guardedTransport, 'the host binds its wrapper transport into the poller');
    submitGuardLocation.href = 'https://game.example/pvp_battle.php?match_id=7002';
    assert.throws(
      () => guardedTransport.submit({ action: { type: 'synthetic-only' } }),
      error => error?.code === 'VEYRA_BROWSER_RUN_STOPPED',
      'a changed page/match context is invalidated before delegated submission'
    );
    assert.equal(delegatedSubmitCalls, 0,
      'stale page context never reaches the underlying transport submit method');
    assert.equal(submitGuardHost.getStatus().shadowRunning, false,
      'a page-context mismatch stops the pinned browser session');
    assert.equal(submitGuardHost.getStatus().lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
    assert.equal(submitGuardErrors.at(-1)?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
    assert.equal(submitGuardHost.getStatus().productionSubmissionEnabled, false);
    assert.equal(submitGuardHost.getStatus().modelAccepted, false);
    assert.deepEqual(submitGuardKillSwitch.calls, ['browser_shadow_stop'],
      'route-change Stop engages the underlying transport kill switch');
    assert.equal(submitGuardHost.getStatus().killSwitchEngaged, true);
  }


  // A real transport may yield after the submit-boundary page check while it
  // acquires CSRF state. Revalidate again at the injected fetch seam so an SPA
  // navigation in that gap cannot dispatch even a same-match state request.
  {
    const asyncBoundaryLocation = { href: pageHref };
    const asyncBoundaryErrors = [];
    let asyncBoundaryFetchCalls = 0;
    let asyncBoundaryTransport = null;
    const asyncBoundaryKillSwitch = createTestKillSwitch();
    const asyncBoundaryEngineApi = Object.assign({}, engineApi, {
      createGameClientActionTransport({ fetchImpl }) {
        return {
          killSwitch: asyncBoundaryKillSwitch,
          readBattleState() { throw new Error('the async boundary fixture does not poll'); },
          reconcileFreshState() { return { reconciliationBlocked: false }; },
          submit() {
            // Model the asynchronous boundary inside actionTransport.submit() (for
            // example, its awaited CSRF lookup) after the host's early check.
            return Promise.resolve().then(() => fetchImpl(
              'https://game.example/pvp_battle_state.php?match_id=7001&since_log_id=12&fresh=1',
              { method: 'GET' }
            ));
          }
        };
      },
      createGameClientAutoPlayer({ transport }) {
        asyncBoundaryTransport = transport;
        return {
          start() { return true; },
          stop() { return true; },
          tickNow() { return false; },
          getStatus() { return { running: false, inFlight: false }; }
        };
      }
    });
    const asyncBoundaryHost = createVeyraBrowserShadowHost({
      engineApi: asyncBoundaryEngineApi,
      locationRef: asyncBoundaryLocation,
      URLCtor: URL,
      URLSearchParamsCtor: URLSearchParams,
      fetchImpl: async url => {
        asyncBoundaryFetchCalls += 1;
        return {
          ok: true, status: 200, redirected: false, type: 'basic', url: String(url),
          json: async () => battlePayload()
        };
      },
      getStartContext: () => ({
        matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally', initialSinceLogId: 12
      }),
      setTimeoutImpl: timerFn,
      clearTimeoutImpl: clearTimer,
      onError: error => asyncBoundaryErrors.push(error)
    });
    assert.equal(asyncBoundaryHost.startShadow(), true);
    assert.ok(asyncBoundaryTransport, 'the host passes its guarded transport into the poller');
    const pendingSubmission = asyncBoundaryTransport.submit({ action: { type: 'synthetic-only' } });
    // This happens after the submit wrapper's synchronous check but before
    // the transport reaches its next-tick fetch call.
    asyncBoundaryLocation.href = 'https://game.example/pvp_battle.php?match_id=7002';
    await assert.rejects(
      pendingSubmission,
      error => error?.code === 'VEYRA_BROWSER_RUN_STOPPED',
      'a page change during an asynchronous transport gap stops before fetch'
    );
    assert.equal(asyncBoundaryFetchCalls, 0,
      'the injected network implementation is never called after the pinned page changes');
    assert.equal(asyncBoundaryHost.getStatus().shadowRunning, false);
    assert.equal(asyncBoundaryHost.getStatus().lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
    assert.equal(asyncBoundaryErrors.at(-1)?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
    assert.equal(asyncBoundaryHost.getStatus().requestSent, false);
    assert.deepEqual(asyncBoundaryKillSwitch.calls, ['browser_shadow_stop'],
      'navigation during the asynchronous transport boundary engages the kill switch');
    assert.equal(asyncBoundaryHost.getStatus().killSwitchEngaged, true);
  }

  // A same-response explicit match-ended flag terminates Shadow before the
  // poller can reconcile a now-unusable turn or run another Engine decision.
  // Outcome fields are intentionally ignored until their source semantics map
  // to canonical ally/enemy/draw values.
  {
    const privateWinnerValue = 'PRIVATE_UNMAPPED_WINNER_VALUE';
    const terminalPayload = battlePayload({
      match: {
        match_id: 7001,
        turn_no: 5,
        ended: true,
        winner_side: privateWinnerValue
      }
    });
    let stateReadCalls = 0;
    let reconciliationCalls = 0;
    let engineInputCalls = 0;
    let matchmakingRunning = false;
    let matchmakingStopCalls = 0;
    const terminalResults = [];
    const terminalErrors = [];
    const terminalEngineApi = Object.create(engineApi);
    Object.defineProperty(terminalEngineApi, 'createGameClientActionTransport', {
      value(options) {
        const transport = engineApi.createGameClientActionTransport(options);
        return Object.assign({}, transport, {
          reconcileFreshState(...args) {
            reconciliationCalls += 1;
            return transport.reconcileFreshState(...args);
          }
        });
      }
    });
    // Drive the decorated transport directly so this contract isolates the
    // host's terminal-result publication from the poller's normal post-read
    // lifecycle (which correctly aborts its decision path after session Stop).
    Object.defineProperty(terminalEngineApi, 'createGameClientAutoPlayer', {
      value(options) {
        return {
          start() {
            options.transport.readBattleState(7001, 12).catch(error => {
              terminalErrors.push({ error, phase: 'terminal_transport_read' });
            });
            return true;
          },
          stop() { return true; },
          tickNow() { return false; },
          getStatus() { return { running: true, inFlight: false }; }
        };
      }
    });
    const terminalMatchmakingApi = {
      createUnattendedMatchmakingController() {
        return {
          start() {
            matchmakingRunning = true;
            return true;
          },
          stop() {
            matchmakingStopCalls += 1;
            const wasRunning = matchmakingRunning;
            matchmakingRunning = false;
            return wasRunning;
          },
          getStatus() {
            return {
              status: matchmakingRunning ? 'checking_queue' : 'disabled',
              adapterAvailable: true,
              enabled: matchmakingRunning,
              queueState: 'not_observed',
              pendingOperation: null,
              requestOutcome: 'not_sent',
              lastErrorCode: null
            };
          }
        };
      }
    };
    const terminalHost = createVeyraBrowserShadowHost({
      engineApi: terminalEngineApi,
      matchmakingApi: terminalMatchmakingApi,
      locationRef: { href: pageHref },
      URLCtor: URL,
      URLSearchParamsCtor: URLSearchParams,
      fetchImpl: async (url, options) => {
        stateReadCalls += 1;
        assert.equal(options.method, 'GET');
        return {
          ok: true,
          status: 200,
          redirected: false,
          type: 'basic',
          url: String(url),
          json: async () => terminalPayload
        };
      },
      getStartContext: () => ({
        matchId: 7001,
        pageUserId: 'u-1',
        myBattleSide: 'ally',
        initialSinceLogId: 12,
        engineInputProvider() {
          engineInputCalls += 1;
          throw new Error('a terminal response must stop before Engine input');
        },
      }),
      setTimeoutImpl: timerFn,
      clearTimeoutImpl: clearTimer,
      onResult: result => terminalResults.push(result),
      onError: error => terminalErrors.push(error)
    });

    assert.equal(terminalHost.startUnattendedMatchmaking(), true,
      'the independent matchmaking controller is active before the battle ends');
    assert.equal(terminalHost.startShadow(), true);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(stateReadCalls, 1,
      'the explicitly ended match is observed by one same-origin state GET');
    assert.equal(terminalHost.getStatus().shadowRunning, false,
      'an explicit same-response ended flag stops Shadow immediately');
    assert.equal(terminalHost.getStatus().killSwitchEngaged, true,
      'match-end stop leaves the gameplay submission interlock engaged');
    assert.equal(matchmakingRunning, true,
      'match-end stops only Shadow observation, not independent matchmaking');
    assert.equal(matchmakingStopCalls, 0);
    assert.equal(reconciliationCalls, 0,
      'the terminal payload is not sent through turn reconciliation');
    assert.equal(engineInputCalls, 0,
      'the terminal payload is not sent through Engine input construction');
    assert.equal(terminalErrors.length, 0,
      'terminal stop must not report expected cancellation errors');
    assert.equal(terminalResults.length, 1,
      'terminal result callback must publish exactly once');
    assert.equal(terminalResults[0].status, 'not_ready');
    assert.deepEqual(terminalResults[0].eligibilityReasons, ['match_ended']);
    assert.deepEqual(terminalResults[0].terminalOutcome, {
      status: 'ended_outcome_unmapped',
      outcomeKnown: false,
      winnerSide: null,
      draw: null
    });
    assert.equal(terminalResults[0].requestOutcome.requestSent, false);
    const terminalStatusJson = JSON.stringify(terminalHost.getStatus());
    assert.equal(terminalStatusJson.includes(privateWinnerValue), false,
      'the browser diagnostic never reads or exposes an unverified winner value');
    assert.equal(terminalHost.getStatus().matchmaking.enabled, true);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(stateReadCalls, 1,
      'a terminal match does not schedule another Shadow state poll');
    assert.equal(terminalHost.stop(), true,
      'global cleanup can still stop the independent matchmaking controller');
    assert.equal(matchmakingStopCalls, 1);
  }

  assert.equal(pageUrl.origin,'https://game.example');
  console.log('browser shadow host smoke passed; explicit start, same-origin GET-only, stop-generation invalidation, terminal-match stop and submission lock verified');
}

main().catch(error=>{console.error(error);process.exitCode=1;});
