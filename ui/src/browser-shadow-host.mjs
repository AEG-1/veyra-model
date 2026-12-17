'use strict';

const STATE_ENDPOINT = 'pvp_battle_state.php';
const STATE_READ_RETRY_MAX_DELAY_MS = 30000;
const BROWSER_ERROR_CODES = new WeakMap();
const BROWSER_RUN_STOPPED_ERRORS = new WeakSet();
const HOST_SET = Set;
const HOST_SET_ADD = HOST_SET.prototype.add;
const HOST_REFLECT_APPLY = Reflect.apply;

function hostSetFromArray(values) {
  const result = new HOST_SET();
  for (let index = 0; index < values.length; index += 1) {
    HOST_REFLECT_APPLY(HOST_SET_ADD, result, [values[index]]);
  }
  return result;
}

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  BROWSER_ERROR_CODES.set(error, code);
  Object.assign(error, details);
  throw error;
}

function isStartContextArray(value, path, errorCode) {
  try {
    return Array.isArray(value);
  } catch {
    fail(errorCode, path + ' array identity could not be inspected', { field: path });
  }
}

function validRecord(value, path) {
  if (!value || typeof value !== 'object'
      || isStartContextArray(value, path, 'VEYRA_BROWSER_CONTEXT_INVALID')) {
    fail('VEYRA_BROWSER_CONTEXT_INVALID', path + ' must be an object');
  }
  return value;
}

function positiveMatchId(value) {
  const text = typeof value === 'number' ? String(value) : value;
  if (!(typeof text === 'string' && /^\d+$/.test(text))) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function safeCursor(value) {
  const text = typeof value === 'number' ? String(value) : value;
  if (!(typeof text === 'string' && /^\d+$/.test(text))) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function responseFailure(code, message) {
  const error = new Error(message);
  error.code = code;
  BROWSER_ERROR_CODES.set(error, code);
  error.requestSent = false;
  return error;
}

function safeThrownErrorCode(error) {
  const trustedCode = BROWSER_ERROR_CODES.get(error);
  if (typeof trustedCode === 'string') return trustedCode;
  if (error === null || (typeof error !== 'object' && typeof error !== 'function')) return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(error, 'code');
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || typeof descriptor.value !== 'string') return undefined;
    return descriptor.value;
  } catch (_reflectionError) {
    // A Proxy descriptor trap can execute, but the thrown value is never read.
    return undefined;
  }
}

function browserRunStoppedError() {
  const error = new Error('browser shadow session stopped before Engine input was ready');
  error.code = 'VEYRA_BROWSER_RUN_STOPPED';
  BROWSER_ERROR_CODES.set(error, 'VEYRA_BROWSER_RUN_STOPPED');
  BROWSER_RUN_STOPPED_ERRORS.add(error);
  error.requestSent = false;
  return error;
}

/**
 * Constrain the browser transport to one same-origin, read-only state route.
 * The R245 transport receives this function as its fetch implementation, so
 * even an accidental future POST or endpoint override is rejected here.
 */
export function createSameOriginStateFetch({
  pageHref,
  matchId,
  fetchImpl = globalThis.fetch,
  URLCtor = globalThis.URL
} = {}) {
  const expectedMatchId = positiveMatchId(matchId);
  if (!expectedMatchId) fail('VEYRA_BROWSER_MATCH_ID_INVALID', 'matchId must be a positive safe integer');
  if (typeof fetchImpl !== 'function') fail('VEYRA_BROWSER_FETCH_REQUIRED', 'fetchImpl must be a function');
  if (typeof URLCtor !== 'function') fail('VEYRA_BROWSER_URL_REQUIRED', 'URLCtor must be available');

  let pageUrl;
  let stateUrl;
  try {
    pageUrl = new URLCtor(pageHref);
    stateUrl = new URLCtor(STATE_ENDPOINT, pageUrl.href);
  } catch {
    fail('VEYRA_BROWSER_PAGE_URL_INVALID', 'the pinned page URL must be valid');
  }
  if (!['http:', 'https:'].includes(pageUrl.protocol) || pageUrl.username || pageUrl.password || pageUrl.hash
      || !/\/pvp_battle\.php$/.test(pageUrl.pathname)) {
    fail('VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED', 'only credential-free HTTP(S) pvp_battle.php pages are supported');
  }
  const pageMatchIds = pageUrl.searchParams.getAll('match_id');
  if (pageMatchIds.length > 1 || (pageMatchIds.length === 1 && pageMatchIds[0] !== String(expectedMatchId))) {
    fail('VEYRA_BROWSER_PAGE_MATCH_MISMATCH', 'page match_id must agree with the explicitly pinned match');
  }

  return async function sameOriginStateFetch(input, init = {}) {
    const rawUrl = typeof input === 'string' ? input : input?.url;
    let requestUrl;
    try {
      requestUrl = new URLCtor(rawUrl, pageUrl.href);
    } catch {
      throw responseFailure('VEYRA_BROWSER_STATE_URL_INVALID', 'state request URL is invalid');
    }
    const method = String(init.method || input?.method || 'GET').toUpperCase();
    if (method !== 'GET' || init.body != null) {
      throw responseFailure('VEYRA_BROWSER_READ_ONLY_METHOD_BLOCKED', 'browser shadow host permits read-only GET requests only');
    }
    if (requestUrl.origin !== pageUrl.origin || requestUrl.username || requestUrl.password || requestUrl.hash
        || requestUrl.pathname !== stateUrl.pathname) {
      throw responseFailure('VEYRA_BROWSER_ENDPOINT_BLOCKED', 'browser shadow host permits only the same-origin battle-state endpoint');
    }
    const matchIds = requestUrl.searchParams.getAll('match_id');
    const cursors = requestUrl.searchParams.getAll('since_log_id');
    const freshFlags = requestUrl.searchParams.getAll('fresh');
    const queryKeys = [...requestUrl.searchParams.keys()];
    if (matchIds.length !== 1 || matchIds[0] !== String(expectedMatchId)
        || cursors.length !== 1 || safeCursor(cursors[0]) == null
        || freshFlags.length !== 1 || freshFlags[0] !== '1'
        || queryKeys.length !== 3 || queryKeys.some(key => !['match_id', 'since_log_id', 'fresh'].includes(key))) {
      throw responseFailure('VEYRA_BROWSER_STATE_QUERY_INVALID', 'state request must bind one pinned match, one exact log cursor and fresh=1 only');
    }

    let response;
    try {
      response = await fetchImpl(requestUrl.href, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'manual',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        signal: init.signal
      });
    } catch {
      // The rejected value belongs to the injected fetch implementation.
      // Do not inspect its message, coerce it, or retain it as error.cause:
      // a thrown object/Proxy can execute code during those operations and
      // can carry private transport details into the exported error.
      throw responseFailure('VEYRA_BROWSER_STATE_FETCH_FAILED', 'same-origin state read failed');
    }

    const status = response && response.status;
    if (!response || response.ok !== true || !Number.isInteger(status) || status < 200 || status >= 300
        || response.redirected === true || response.type === 'opaqueredirect' || response.type === 'opaque') {
      throw responseFailure('VEYRA_BROWSER_STATE_RESPONSE_UNVERIFIABLE', 'state response was not a verifiable same-origin 2xx response');
    }
    if (typeof response.url !== 'string' || response.url.length === 0) {
      throw responseFailure('VEYRA_BROWSER_STATE_FINAL_URL_INVALID',
        'state response did not report a verifiable final URL');
    }
    let finalUrl;
    try { finalUrl = new URLCtor(response.url); }
    catch { throw responseFailure('VEYRA_BROWSER_STATE_FINAL_URL_INVALID', 'state response final URL is invalid'); }
    if (finalUrl.origin !== pageUrl.origin || finalUrl.username || finalUrl.password
        || finalUrl.pathname !== stateUrl.pathname || finalUrl.hash
        || finalUrl.search !== requestUrl.search) {
      throw responseFailure('VEYRA_BROWSER_STATE_REDIRECT_BLOCKED',
        'state response did not preserve the exact pinned same-origin request URL');
    }
    return response;
  };
}

function readStartContextFieldDescriptor(context, field, errorCode) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(context, field);
  } catch {
    fail(errorCode, 'startContext.' + field + ' could not be inspected', { field });
  }
  if (descriptor) return descriptor;

  // An absent own field is not permission to consume a prototype value.
  // Walk descriptors rather than using property lookup so inherited getters
  // are never invoked. Reflection failures are a rejected context.
  let prototype;
  try {
    prototype = Object.getPrototypeOf(context);
  } catch {
    fail(errorCode, 'startContext prototype could not be inspected', { field });
  }
  const visited = new Set();
  let depth = 0;
  while (prototype !== null) {
    if (depth >= 32 || visited.has(prototype)) {
      fail(errorCode, 'startContext prototype chain is invalid', { field });
    }
    visited.add(prototype);
    depth += 1;
    let inherited;
    try {
      inherited = Object.getOwnPropertyDescriptor(prototype, field);
    } catch {
      fail(errorCode, 'startContext prototype field could not be inspected', { field });
    }
    if (inherited) {
      fail(errorCode, 'startContext.' + field + ' must not be inherited', { field });
    }
    try {
      prototype = Object.getPrototypeOf(prototype);
    } catch {
      fail(errorCode, 'startContext prototype chain could not be inspected', { field });
    }
  }
  return undefined;
}

function readStartContextDataField(context, field, errorCode, required = false) {
  const descriptor = readStartContextFieldDescriptor(context, field, errorCode);
  if (!descriptor) {
    if (required) fail(errorCode, 'startContext.' + field + ' is required', { field });
    return undefined;
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail(errorCode, 'startContext.' + field + ' must be an own data property', { field });
  }
  return descriptor.value;
}

function assertStartContextFieldAbsent(context, field) {
  const descriptor = readStartContextFieldDescriptor(
    context, field, 'VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED'
  );
  if (descriptor) {
    fail('VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED',
      field + ' cannot override the host-owned transport or legality boundary', { field });
  }
}

function snapshotStartContextValue(value, path, errorCode, state, depth) {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 12 || state.nodes >= 2048 || state.seen.has(value)) {
    fail(errorCode, path + ' contains an over-deep, oversized or cyclic value', { field: path });
  }
  state.nodes += 1;
  state.seen.add(value);

  let snapshot;
  if (isStartContextArray(value, path, errorCode)) {
    let lengthDescriptor;
    let keys;
    try {
      lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
      keys = Reflect.ownKeys(value);
    } catch {
      fail(errorCode, path + ' array could not be inspected', { field: path });
    }
    const length = lengthDescriptor && lengthDescriptor.value;
    if (!lengthDescriptor
        || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
        || !Number.isSafeInteger(length) || length < 0 || length > 256) {
      fail(errorCode, path + ' array must have a bounded own length', { field: path });
    }
    snapshot = new Array(length);
    for (let index = 0; index < length; index += 1) {
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      } catch {
        fail(errorCode, path + '[' + index + '] could not be inspected', { field: path });
      }
      if (!descriptor) {
        snapshot[index] = undefined;
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        fail(errorCode, path + '[' + index + '] must be an own data property', { field: path });
      }
      snapshot[index] = snapshotStartContextValue(
        descriptor.value, path + '[' + index + ']', errorCode, state, depth + 1
      );
    }
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (key === 'length') continue;
      const numericIndex = typeof key === 'string' && /^(0|[1-9][0-9]*)$/.test(key)
        ? Number(key) : -1;
      if (numericIndex >= 0 && numericIndex < length) continue;
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, key);
      } catch {
        fail(errorCode, path + ' contains an uninspectable field', { field: path });
      }
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        fail(errorCode, path + ' fields must be own data properties', { field: path });
      }
      Object.defineProperty(snapshot, key, {
        value: snapshotStartContextValue(
          descriptor.value, path + '.' + String(key), errorCode, state, depth + 1
        ),
        enumerable: descriptor.enumerable,
        writable: true,
        configurable: true
      });
    }
  } else {
    let prototype;
    let keys;
    try {
      prototype = Object.getPrototypeOf(value);
      keys = Reflect.ownKeys(value);
    } catch {
      fail(errorCode, path + ' could not be inspected', { field: path });
    }
    if (prototype !== Object.prototype && prototype !== null) {
      fail(errorCode, path + ' must not inherit configuration fields', { field: path });
    }
    snapshot = Object.create(null);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, key);
      } catch {
        fail(errorCode, path + ' contains an uninspectable field', { field: path });
      }
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        fail(errorCode, path + ' fields must be own data properties', { field: path });
      }
      Object.defineProperty(snapshot, key, {
        value: snapshotStartContextValue(
          descriptor.value, path + '.' + String(key), errorCode, state, depth + 1
        ),
        enumerable: descriptor.enumerable,
        writable: true,
        configurable: true
      });
    }
  }
  state.seen.delete(value);
  return snapshot;
}

function snapshotStartContextRecord(value, path, errorCode) {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'object' || isStartContextArray(value, path, errorCode)) {
    fail(errorCode, path + ' must be a plain object when supplied', { field: path });
  }
  return snapshotStartContextValue(value, path, errorCode, {
    seen: new Set(),
    nodes: 0
  }, 0);
}

function snapshotStartContextLayoutArray(value, path) {
  if (value === undefined || value === null
      || !isStartContextArray(value, path, 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID')) return value;
  let lengthDescriptor;
  try {
    lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  } catch {
    fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID', path + ' length could not be inspected', { field: path });
  }
  const length = lengthDescriptor && lengthDescriptor.value;
  if (!lengthDescriptor
      || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
      || !Number.isSafeInteger(length) || length < 0 || length > 64) {
    fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID', path + ' must have a bounded own array length', { field: path });
  }

  const snapshot = new Array(length);
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    } catch {
      fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
        path + '[' + index + '] could not be inspected', { field: path });
    }
    if (!descriptor) {
      // Materialize holes as own undefined values so inherited numeric
      // properties can never leak into Array#filter during layout diagnostics.
      snapshot[index] = undefined;
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
        path + '[' + index + '] must be an own data property', { field: path });
    }
    if (typeof descriptor.value !== 'number' && typeof descriptor.value !== 'string') {
      fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
        path + '[' + index + '] must be a primitive slot value', { field: path });
    }
    snapshot[index] = descriptor.value;
  }
  return snapshot;
}

function snapshotStartContextPageLayout(value) {
  if (value === undefined || value === null || typeof value !== 'object'
      || isStartContextArray(value, 'pageLayout', 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID')) {
    return undefined;
  }
  const ally = readStartContextDataField(
    value, 'ally', 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID'
  );
  const enemy = readStartContextDataField(
    value, 'enemy', 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID'
  );
  return {
    ally: snapshotStartContextLayoutArray(ally, 'pageLayout.ally'),
    enemy: snapshotStartContextLayoutArray(enemy, 'pageLayout.enemy')
  };
}

function readStartContextActionResolvers(context) {
  const value = readStartContextDataField(
    context, 'actionResolvers', 'VEYRA_BROWSER_ACTION_RESOLVERS_INVALID'
  );
  if (value === undefined) return Object.create(null);
  if (value === null) {
    fail('VEYRA_BROWSER_ACTION_RESOLVERS_INVALID',
      'startContext.actionResolvers must be a plain object when supplied');
  }
  return snapshotStartContextRecord(
    value, 'startContext.actionResolvers', 'VEYRA_BROWSER_ACTION_RESOLVERS_INVALID'
  );
}

function normalizeStartContext(value) {
  const context = validRecord(value, 'startContext');

  // Pin all host-controlled identity, adapter and option fields from own data
  // descriptors once. Neither accessors nor inherited values participate in
  // the browser session's account, match, turn-side or transport context.
  const matchIdValue = readStartContextDataField(
    context, 'matchId', 'VEYRA_BROWSER_MATCH_ID_INVALID', true
  );
  const pageUserId = readStartContextDataField(
    context, 'pageUserId', 'VEYRA_BROWSER_PAGE_USER_REQUIRED', true
  );
  const myBattleSide = readStartContextDataField(
    context, 'myBattleSide', 'VEYRA_BROWSER_SIDE_INVALID', true
  );
  const engineInputProvider = readStartContextDataField(
    context, 'engineInputProvider', 'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID'
  );
  const initialSinceLogId = readStartContextDataField(
    context, 'initialSinceLogId', 'VEYRA_BROWSER_CURSOR_INVALID'
  );
  const pageLayoutValue = readStartContextDataField(
    context, 'pageLayout', 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID'
  );
  const isSoloBattleValue = readStartContextDataField(
    context, 'isSoloBattle', 'VEYRA_BROWSER_START_CONTEXT_INVALID'
  );
  const strategyOptionsValue = readStartContextDataField(
    context, 'strategyOptions', 'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID'
  );
  const actionResolvers = readStartContextActionResolvers(context);

  const matchId = positiveMatchId(matchIdValue);
  if (!matchId) fail('VEYRA_BROWSER_MATCH_ID_INVALID', 'startContext.matchId must be a positive safe integer');
  if ((typeof pageUserId !== 'string' && typeof pageUserId !== 'number')
      || String(pageUserId).trim() === '' || typeof pageUserId === 'boolean'
      || (typeof pageUserId === 'number' && !Number.isSafeInteger(pageUserId))) {
    fail('VEYRA_BROWSER_PAGE_USER_REQUIRED', 'startContext.pageUserId must be the explicit page account identity');
  }
  if (!['ally', 'enemy'].includes(myBattleSide)) {
    fail('VEYRA_BROWSER_SIDE_INVALID', 'startContext.myBattleSide must be ally or enemy');
  }
  if (engineInputProvider != null && typeof engineInputProvider !== 'function') {
    fail('VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID',
      'engineInputProvider must be a function when a custom page adapter is supplied');
  }
  const sinceLogId = safeCursor(initialSinceLogId ?? 0);
  if (sinceLogId == null) fail('VEYRA_BROWSER_CURSOR_INVALID', 'initialSinceLogId must be a nonnegative safe integer');

  // Do not accept caller-supplied transport/fetch/endpoints: the host owns the
  // read-only transport and its one-route allowlist. Check the prototype chain
  // as well as own properties without invoking lookup or property access traps.
  const forbiddenStartContextFields = [
    'transport', 'fetchImpl', 'endpoints', 'submit', 'actionEndpoint', 'legalActionsProvider'
  ];
  for (let forbiddenIndex = 0; forbiddenIndex < forbiddenStartContextFields.length; forbiddenIndex += 1) {
    assertStartContextFieldAbsent(context, forbiddenStartContextFields[forbiddenIndex]);
  }

  if (isSoloBattleValue != null && typeof isSoloBattleValue !== 'boolean') {
    fail('VEYRA_BROWSER_START_CONTEXT_INVALID',
      'startContext.isSoloBattle must be a boolean when supplied', { field: 'isSoloBattle' });
  }
  const pageLayout = snapshotStartContextPageLayout(pageLayoutValue);
  // Missing/null options mean "use defaults"; any other supplied value must
  // be an actual plain record. Do not turn malformed configuration into an
  // empty object, because that silently changes the selected strategy.
  const strategyOptions = strategyOptionsValue == null
    ? Object.create(null)
    : snapshotStartContextRecord(
      strategyOptionsValue, 'startContext.strategyOptions', 'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID'
    );
  return Object.freeze({
    matchId,
    pageUserId,
    myBattleSide,
    pageLayout,
    isSoloBattle: isSoloBattleValue == null ? undefined : isSoloBattleValue,
    engineInputProvider,
    actionResolvers,
    strategyOptions,
    initialSinceLogId: sinceLogId
  });
}

/**
 * Explicit-start browser shadow host.
 *
 * getStartContext is invoked only by startShadow(), normally from the user's
 * Start shadow button. Identity and side are pinned for that session. Polling
 * is GET-only and the R245 Engine path returns shadow_only while its production
 * release lock is closed; this host additionally blocks every non-GET request.
 */
export function createVeyraBrowserShadowHost({
  engineApi,
  getStartContext,
  locationRef = globalThis.location,
  fetchImpl = globalThis.fetch,
  AbortControllerImpl = globalThis.AbortController,
  reflectApplyImpl = null,
  URLCtor = globalThis.URL,
  URLSearchParamsCtor = globalThis.URLSearchParams,
  pollIntervalMs = 650,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  nowImpl = () => globalThis.performance?.now?.() ?? Date.now(),
  onResult = () => {},
  onError = () => {},
  matchmakingApi = null,
  matchmakingAdapter = null,
  createMatchmakingRequestId = null
} = {}) {
  if (!engineApi || typeof engineApi.createGameClientActionTransport !== 'function'
      || typeof engineApi.createGameClientAutoPlayer !== 'function'
      || typeof engineApi.createCurrentViewerNativeLegalActionProvider !== 'function') {
    fail('VEYRA_BROWSER_ENGINE_API_REQUIRED', 'the browser decision kernel must expose the R245 transport, auto-player and canonical current-viewer legality provider');
  }
  if (engineApi.productionSubmissionStatus?.enabled !== false
      || engineApi.productionSubmissionStatus?.code !== 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED'
      || engineApi.production?.submissionEnabled !== false
      || engineApi.production?.modelAccepted !== false) {
    fail('VEYRA_BROWSER_PRODUCTION_LOCK_REQUIRED', 'browser shadow host requires the canonical production submission lock to remain engaged');
  }
  if (typeof getStartContext !== 'function') fail('VEYRA_BROWSER_START_CONTEXT_REQUIRED', 'getStartContext must explicitly supply the pinned account/match context');
  if (!locationRef || typeof locationRef.href !== 'string') fail('VEYRA_BROWSER_LOCATION_REQUIRED', 'a browser page location is required');
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 250 || pollIntervalMs > 10000) {
    fail('VEYRA_BROWSER_POLL_INTERVAL_INVALID', 'pollIntervalMs must be an integer between 250 and 10000');
  }
  if (typeof AbortControllerImpl !== 'function') {
    fail('VEYRA_BROWSER_ABORT_CONTROLLER_REQUIRED', 'a captured AbortController constructor is required');
  }
  if (typeof setTimeoutImpl !== 'function' || typeof clearTimeoutImpl !== 'function') {
    fail('VEYRA_BROWSER_TIMERS_REQUIRED', 'browser timeout functions are required');
  }
  if (typeof nowImpl !== 'function') {
    fail('VEYRA_BROWSER_CLOCK_REQUIRED', 'nowImpl must provide a local monotonic clock');
  }

  function localNow() {
    try {
      const value = nowImpl();
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    } catch {
      return null;
    }
  }

  if (matchmakingApi != null
      && typeof matchmakingApi.createUnattendedMatchmakingController !== 'function') {
    fail('VEYRA_BROWSER_MATCHMAKING_CONTROLLER_INVALID',
      'the browser host requires the bundled typed matchmaking coordinator');
  }
  const matchmakingController = matchmakingApi
    ? matchmakingApi.createUnattendedMatchmakingController({
      adapter: matchmakingAdapter,
      AbortControllerImpl,
      reflectApplyImpl,
      setTimeoutImpl,
      clearTimeoutImpl,
      createRequestId: createMatchmakingRequestId
    })
    : null;

  function matchmakingStatus() {
    return matchmakingController ? matchmakingController.getStatus() : Object.freeze({
      status: 'adapter_unavailable',
      adapterAvailable: false,
      enabled: false,
      queueState: 'not_observed',
      pendingOperation: null,
      requestOutcome: 'not_sent',
      lastErrorCode: null
    });
  }

  function localStateReadAgeMs() {
    const now = localNow();
    if (lastStateReadAtMs == null || now == null) return null;
    return Math.max(0, Math.round(now - lastStateReadAtMs));
  }

  function safeDiagnosticCode(value, fallback = 'not_observed') {
    return typeof value === 'string' && /^[a-z][a-z0-9_]{0,79}$/.test(value)
      ? value : fallback;
  }

  // The mechanics session publishes one fixed coverage failure category.
  // Map only that exact internal code to a bounded browser diagnostic; never
  // reflect arbitrary error.code values from providers into the page.
  function safeHypothesisDiagnosticCode(value) {
    return value === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      ? 'mechanics_coverage_incomplete' : 'not_observed';
  }

  // Keep the scorer's semantics visible without reflecting arbitrary
  // caller-provided text into browser diagnostics.
  function safeHypothesisScoreBasis(value) {
    return value === 'deterministic_engine_state_utility_reference'
      || value === 'same_policy_as_baseline'
      || value === 'caller_supplied_hypothesis_chooser'
      ? value : null;
  }

  // R558 v2 planner summaries are display-only. Read own data descriptors
  // and project fixed fields so IDs, identities, digests and caller strings
  // cannot cross the browser diagnostic boundary.
  function ownDataValue(record, key) {
    if (!record || typeof record !== 'object') return undefined;
    try {
      const descriptor = Object.getOwnPropertyDescriptor(record, key);
      return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
        ? descriptor.value : undefined;
    } catch (_) {
      return undefined;
    }
  }

  function boundedDiagnosticInteger(value, min, max) {
    return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
  }

  function isDiagnosticArray(value) {
    try {
      return Array.isArray(value);
    } catch (_) {
      // Array.isArray throws for revoked proxies. Treat an uninspectable
      // provider value as unavailable rather than letting diagnostics stop
      // the browser host.
      return false;
    }
  }

  function boundedDiagnosticArrayLength(value, max) {
    if (!isDiagnosticArray(value)) return null;
    return boundedDiagnosticInteger(ownDataValue(value, 'length'), 0, max);
  }

  function summarizeMultiWorldPlanner(raw) {
    if (!raw || typeof raw !== 'object' || isDiagnosticArray(raw)
        || ownDataValue(raw, 'schema') !== 'veyra.strategic_move.multi_world_policy_evaluation.r558.v2') {
      return null;
    }
    const recommendation = ownDataValue(raw, 'recommendation');
    const rawRecommendationStatus = ownDataValue(recommendation, 'status');
    const recommendationStatus = rawRecommendationStatus === 'conditional_robust_candidate_over_enumerated_cells'
      ? 'conditional_robust_candidate'
      : rawRecommendationStatus === 'withheld_robust_tie' ? 'withheld_robust_tie' : 'not_observed';
    const rawWorldKnownness = ownDataValue(raw, 'worldKnownness');
    const worldKnownnessLength = boundedDiagnosticArrayLength(rawWorldKnownness, 256);
    let knownnessDigestWorldCount = 0;
    if (worldKnownnessLength !== null) {
      for (let index = 0; index < worldKnownnessLength; index += 1) {
        const row = ownDataValue(rawWorldKnownness, String(index));
        const digest = ownDataValue(row, 'knownnessSha256');
        if (typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest)) {
          knownnessDigestWorldCount += 1;
        }
      }
    }
    const rawMissingCellKeys = ownDataValue(raw, 'missingCellKeys');
    const missingCellCount = boundedDiagnosticArrayLength(rawMissingCellKeys, 256);
    const completedCellCount = boundedDiagnosticInteger(ownDataValue(raw, 'completedCellCount'), 0, 256);
    const expectedCellCount = boundedDiagnosticInteger(ownDataValue(raw, 'expectedCellCount'), 0, 256);
    const gridComplete = ownDataValue(raw, 'gridComplete') === true
      && missingCellCount === 0
      && expectedCellCount !== null
      && completedCellCount === expectedCellCount;
    return Object.freeze({
      schema: 'r558_v2',
      aggregation: ownDataValue(raw, 'aggregation')
          === 'maximin_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells'
        ? 'maximin_over_enumerated_cells' : 'not_observed',
      probabilitiesAssigned: ownDataValue(raw, 'probabilitiesAssigned') === false ? false : null,
      worldInventoryComplete: typeof ownDataValue(raw, 'worldInventoryComplete') === 'boolean'
        ? ownDataValue(raw, 'worldInventoryComplete') : null,
      stateWorldCount: boundedDiagnosticInteger(ownDataValue(raw, 'stateWorldCount'), 1, 256),
      knownnessDigestWorldCount,
      opponentPolicyCount: boundedDiagnosticInteger(ownDataValue(raw, 'opponentPolicyCount'), 1, 256),
      completedCellCount,
      expectedCellCount,
      candidateOutcomeCount: boundedDiagnosticInteger(ownDataValue(raw, 'candidateOutcomeCount'), 0, 131072),
      gridComplete,
      missingCellCount,
      horizonPlies: boundedDiagnosticInteger(ownDataValue(raw, 'horizonPlies'), 1, 160),
      recommendationStatus,
      qualification: 'research_only_unqualified',
      liveSubmissionAuthorized: false
    });
  }

  // Runtime errors can originate in the page-supplied Engine input provider.
  // Forward only bounded symbolic codes from maintained internal contracts;
  // arbitrary caller-provided strings may contain account IDs, URLs or tokens.
  // Codes are allowlisted exactly because error.code may originate in a
  // page-supplied provider. Prefix matching would still let that provider
  // smuggle IDs, URLs or tokens inside a syntactically valid symbolic string.
  const SAFE_RUNTIME_ERROR_CODES = hostSetFromArray([
    'VEYRA_BROWSER_CONTEXT_INVALID',
    'VEYRA_BROWSER_START_CONTEXT_INVALID',
    'VEYRA_BROWSER_ACTION_RESOLVERS_INVALID',
    'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID',
    'VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
    'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID',
    'VEYRA_BROWSER_MATCH_ID_INVALID',
    'VEYRA_BROWSER_FETCH_REQUIRED',
    'VEYRA_BROWSER_URL_REQUIRED',
    'VEYRA_BROWSER_PAGE_URL_INVALID',
    'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED',
    'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
    'VEYRA_BROWSER_PAGE_MATCH_MISMATCH',
    'VEYRA_BROWSER_PAGE_USER_REQUIRED',
    'VEYRA_BROWSER_SIDE_INVALID',
    'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_REQUIRED',
    'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_NOT_CURRENT_ACTOR',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_BATTLE_KEY_DUPLICATE',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_NATIVE_ID_DUPLICATE',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MISSING',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MAPPING_MISMATCH',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_ROSTER_INVALID',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_SLOT_INVALID',
    'VEYRA_BROWSER_CURSOR_INVALID',
    'VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED',
    'VEYRA_BROWSER_ENGINE_API_REQUIRED',
    'VEYRA_BROWSER_PRODUCTION_LOCK_REQUIRED',
    'VEYRA_BROWSER_START_CONTEXT_REQUIRED',
    'VEYRA_BROWSER_LOCATION_REQUIRED',
    'VEYRA_BROWSER_POLL_INTERVAL_INVALID',
    'VEYRA_BROWSER_TIMERS_REQUIRED',
    'VEYRA_BROWSER_CLOCK_REQUIRED',
    'VEYRA_BROWSER_LEGALITY_PROVIDER_INVALID',
    'VEYRA_BROWSER_TRANSPORT_DIAGNOSTICS_REQUIRED',
    'GAME_CLIENT_ENGINE_NATIVE_ROSTER_REQUIRED',
    'GAME_CLIENT_ENGINE_ACTOR_MAPPING_MISMATCH',
    'GAME_CLIENT_ENGINE_ROSTER_COVERAGE_INCOMPLETE',
    'GAME_CLIENT_ENGINE_ACTOR_STATE_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_UNIT_NOT_IN_LIVE_STATE',
    'GAME_CLIENT_ENGINE_NATIVE_UNIT_STATE_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_CLASS_MISMATCH',
    'GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS',
    'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
    'GAME_CLIENT_ENGINE_DECISION_CHOICE_REQUIRED',
    'GAME_CLIENT_ENGINE_CHOSEN_ACTION_NOT_IN_VERIFIED_WORLD_SET',
    'GAME_CLIENT_HYPOTHESIS_WORLD_INVENTORY_MISMATCH',
    'LIVE_HYPOTHESIS_SCENARIO_COVERAGE_INCOMPLETE',
    'LIVE_HYPOTHESIS_ACTOR_IDENTITY_MISMATCH',
    'LIVE_HYPOTHESIS_CANDIDATE_ACTOR_MISMATCH',
    'LIVE_HYPOTHESIS_DUPLICATE_WORLD_CANDIDATE',
    'LIVE_HYPOTHESIS_SCORE_ASYNC_UNSUPPORTED',
    'LIVE_HYPOTHESIS_SCORE_COVERAGE_INCOMPLETE',
    'LIVE_HYPOTHESIS_SCORE_ROW_MALFORMED',
    'LIVE_HYPOTHESIS_SCORE_CONTRACT_MISMATCH',
    'LIVE_HYPOTHESIS_SCORE_VALUE_INVALID',
    'GAME_CLIENT_ACTION_LOG_CURSOR_REQUIRED',
    'GAME_CLIENT_ACTION_REQUEST_TIMEOUT',
    'VEYRA_BROWSER_STATE_RESPONSE_UNVERIFIABLE',
    'R385_AVAILABILITY_REQUEST_INVALID',
    'R423_TARGET_CALLBACK_BINDING_MISSING',
    'R423_NATIVE_ID_BRIDGE_MISSING',
    'R423_TARGET_DECISION_BINDING_MISMATCH',
    'R423_TARGET_DESCRIPTOR_MISSING',
    'R423_TARGET_DESCRIPTOR_IDENTITY_MISMATCH',
    'R423_TARGET_CLIENT_ROSTER_DUPLICATE',
    'R423_TARGET_NATIVE_ROSTER_INCOMPLETE',
    'R423_TARGET_NATIVE_ROSTER_MISMATCH',
    'R445_ACTION_ENVELOPE_CALLBACK_BINDING_MISSING',
    'DETERMINISTIC_INPUT_INCOMPLETE',
    'STRATEGY_CHAOS_MARK_STATE_INVALID',
    'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  ]);

  function safeRuntimeErrorCode(value) {
    return typeof value === 'string' && SAFE_RUNTIME_ERROR_CODES.has(value)
      ? value : 'VEYRA_BROWSER_RUNTIME_ERROR';
  }

  const TURN_REASON_CODES = hostSetFromArray([
    'match_ended', 'match_end_state_unavailable', 'viewer_not_in_match',
    'viewer_match_membership_state_unavailable', 'account_identity_mismatch',
    'not_viewer_user_turn_strict_identity', 'turn_roster_user_identity_mismatch', 'turn_side_mismatch',
    'turn_key_roster_membership_missing_or_ambiguous', 'turn_key_side_mismatch',
    'viewer_not_alive', 'viewer_alive_state_unavailable', 'not_match_leader',
    'match_leader_status_unavailable', 'turn_number_changed'
  ]);
  const PARTY_LEADERSHIP_CODES = hostSetFromArray([
    'not_required_1v1', 'verified_match_leader', 'not_match_leader',
    'match_leader_status_unavailable'
  ]);

  function summarizeReconciliation(value) {
    return Object.freeze({
      status: safeDiagnosticCode(value?.status),
      currentTurnNo: Number.isSafeInteger(value?.currentTurnNo) ? value.currentTurnNo : null,
      accepted: value?.accepted === true,
      reconciled: value?.reconciled === true
    });
  }

  const TURN_CYCLE_CLASSIFICATIONS = Object.freeze([
    'owner_unresolved',
    'owner_actor_mismatch',
    'owner_action_actor_unresolved',
    'timeout_ai_multiple_actions_observed',
    'multiple_actions_observed',
    'timeout_ai_action_observed',
    'action_observed',
    'explicit_skip_observed',
    'timeout_no_action_observed',
    'no_action_observed'
  ]);
  const TURN_CYCLE_STATUSES = hostSetFromArray([
    'accepted', 'exact_replay_idempotent', 'rejected_observation_only', 'not_attempted'
  ]);
  const TURN_CYCLE_ERROR_PHASES = hostSetFromArray([
    'r248_frame', 'r246_ledger', 'r439_turn_cycle',
    'observation_callback', 'observation_callback_async'
  ]);

  // R439 keeps identity-bearing owner/action rows internally. The browser only
  // publishes bounded counts and fixed classifications; names, IDs, skills,
  // log ranges, raw text and the underlying observation payload never escape.
  function summarizeTurnCycleObservation(observation) {
    const cycle = observation?.turnCycleObservation;
    const ledger = cycle?.ledger;
    if (!cycle || typeof cycle !== 'object' || !ledger || typeof ledger !== 'object') return null;
    const ownerTurns = Array.isArray(ledger.ownerTurns) ? ledger.ownerTurns : [];
    const classificationCounts = Object.fromEntries(TURN_CYCLE_CLASSIFICATIONS.map(code => [code, 0]));
    let actionCount = 0;
    let timeoutMarkerCount = 0;
    let explicitSkipCount = 0;
    for (let turnIndex = 0; turnIndex < ownerTurns.length; turnIndex += 1) {
      const turn = ownerTurns[turnIndex];
      if (Object.prototype.hasOwnProperty.call(classificationCounts, turn?.classification)) {
        classificationCounts[turn.classification] += 1;
      }
      actionCount += Array.isArray(turn?.actions) ? turn.actions.length : 0;
      timeoutMarkerCount += Array.isArray(turn?.timeoutObservations) ? turn.timeoutObservations.length : 0;
      if (Array.isArray(turn?.skipObservations)) {
        for (let skipIndex = 0; skipIndex < turn.skipObservations.length; skipIndex += 1) {
          if (turn.skipObservations[skipIndex]?.status === 'explicit') explicitSkipCount += 1;
        }
      }
    }
    const cycleCount = Array.isArray(ledger.observedOrderCycles) ? ledger.observedOrderCycles.length : 0;
    const unassignedEventCount = Number.isSafeInteger(ledger.counts?.unassignedEvents)
      && ledger.counts.unassignedEvents >= 0 ? ledger.counts.unassignedEvents : null;
    return Object.freeze({
      status: TURN_CYCLE_STATUSES.has(cycle.status) ? cycle.status : 'not_observed',
      accepted: cycle.accepted === true,
      observedOwnerTurnCount: ownerTurns.length,
      actionCount,
      timeoutMarkerCount,
      explicitSkipCount,
      unassignedEventCount,
      observedOrderCycleCount: cycleCount,
      classificationCounts: Object.freeze(classificationCounts),
      historyBeginsAtLogZero: ledger.historyBeginsAtLogZero === true,
      fullMatchHistoryCertified: false,
      observationOnly: true,
      extraNetworkRequests: 0,
      strategicDecisionAuthorized: false,
      schedulerOrderCertified: false,
      blankRotationInferred: false,
      rotationPredictionAuthorized: false,
      futureOpponentActionPredictionAuthorized: false,
      serverLegalActionsEstablished: false,
      trainingEligible: false,
      realMatchQualified: false
    });
  }

  function summarizeTurnCycleObservationError(value) {
    return Object.freeze({
      status: 'rejected_observation_only',
      phase: TURN_CYCLE_ERROR_PHASES.has(value?.phase) ? value.phase : 'not_observed',
      requestSent: false
    });
  }

  let agent = null;
  let pinned = null;
  let running = false;
  let activeKillSwitch = null;
  let lastKillSwitchEngaged = null;
  // A new session gets a distinct token so an older async provider cannot
  // resume work after Stop or become active again after a quick restart.
  let sessionGeneration = 0;
  let lastResult = null;
  let lastError = null;
  let pollCount = 0;
  let stateReadReconnectAttempts = 0;
  let stateReadNextRetryDelayMs = null;
  let lastStateReadAtMs = null;
  let lastStateReadTurnNo = null;
  let lastReconciliation = null;
  let lastTurnCycleObservation = null;
  let lastTurnCycleObservationError = null;

  function engageActiveKillSwitch(reason) {
    const control = activeKillSwitch;
    activeKillSwitch = null;
    if (!control) return false;
    try {
      const snapshot = control.engage(reason);
      lastKillSwitchEngaged = snapshot?.engaged === true;
      return lastKillSwitchEngaged;
    } catch (error) {
      lastKillSwitchEngaged = false;
      reportError(error);
      return false;
    }
  }


  function summarizeCandidateSetCoverage(value, legalActionCount) {
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || value.status !== 'complete_for_current_viewer_inventory'
        || value.scope !== 'same_response_me_skills_inventory') return null;
    const fields = [
      'inventorySkillCount', 'legalSkillCount', 'excludedSkillCount',
      'legalActionCount', 'evaluatedTargetEntries', 'eligibleTargetEntries', 'excludedTargetEntries'
    ];
    if (fields.some(field => !Number.isSafeInteger(value[field]) || value[field] < 0)
        || value.inventorySkillCount < 1
        || value.legalSkillCount < 1
        || value.legalSkillCount + value.excludedSkillCount !== value.inventorySkillCount
        || value.legalActionCount !== legalActionCount
        || value.legalActionCount < 1
        || value.eligibleTargetEntries + value.excludedTargetEntries !== value.evaluatedTargetEntries) {
      return null;
    }
    return Object.freeze({
      status: value.status,
      scope: value.scope,
      inventorySkillCount: value.inventorySkillCount,
      legalSkillCount: value.legalSkillCount,
      excludedSkillCount: value.excludedSkillCount,
      legalActionCount: value.legalActionCount,
      evaluatedTargetEntries: value.evaluatedTargetEntries,
      eligibleTargetEntries: value.eligibleTargetEntries,
      excludedTargetEntries: value.excludedTargetEntries
    });
  }

  function summarizeResult(result) {
    const chosenAction = result?.chosenAction != null && typeof result.chosenAction === 'object';
    const selectedSkill = result?.chosenAction?.skill != null;
    const legalActionCount = Number.isSafeInteger(result?.legalActionCount)
      && result.legalActionCount >= 0 ? result.legalActionCount : null;
    const candidateSetCoverage = summarizeCandidateSetCoverage(result?.candidateSetCoverage, legalActionCount);
    const targetCount = Array.isArray(result?.chosenAction?.targetIds)
      ? result.chosenAction.targetIds.length
      : result?.chosenAction?.targetId == null ? 0 : 1;
    const hasMappedActor = typeof result?.actorId === 'string' && result.actorId.length > 0
      && typeof result?.actorBattleKey === 'string' && result.actorBattleKey.length > 0;
    const decision = ownDataValue(result, 'decision');
    const rawHypothesis = ownDataValue(decision, 'liveHypothesisAnalysis');
    const rawHypothesisStatus = ownDataValue(decision, 'liveHypothesisAnalysisStatus');
    const multiWorldAnalysis = summarizeMultiWorldPlanner(ownDataValue(decision, 'multiWorldPlanner'));
    const hypothesisDiagnosticCode = rawHypothesis && typeof rawHypothesis === 'object'
      ? 'not_observed' : safeHypothesisDiagnosticCode(rawHypothesisStatus?.code);
    const hypothesisAnalysis = rawHypothesis && typeof rawHypothesis === 'object'
      ? Object.freeze({
        status: safeDiagnosticCode(rawHypothesis.status, 'not_observed'),
        diagnosticCode: hypothesisDiagnosticCode,
        scenarioScoreBasis: safeHypothesisScoreBasis(
          rawHypothesis.scenarioScoreBasis ?? rawHypothesisStatus?.scenarioScoreBasis),
        worldCount: Number.isSafeInteger(rawHypothesis.worldCount) ? rawHypothesis.worldCount : null,
        hypothesisSetComplete: rawHypothesis.hypothesisSet?.complete === true,
        probabilitiesAssigned: rawHypothesis.probabilitiesAssigned === true,
        recommendation: Object.freeze({
          status: safeDiagnosticCode(rawHypothesis.recommendation?.status, 'not_observed'),
          candidateHandle: typeof rawHypothesis.recommendation?.candidateHandle === 'string'
            && /^candidate:[0-9]+$/.test(rawHypothesis.recommendation.candidateHandle)
            ? rawHypothesis.recommendation.candidateHandle : null,
          liveSubmissionAuthorized: rawHypothesis.recommendation?.liveSubmissionAuthorized === true
        }),
        rankedCandidates: Object.freeze((Array.isArray(rawHypothesis.rankedCandidates)
          ? rawHypothesis.rankedCandidates.slice(0, 5) : []).map(row => {
          const outcomeUnresolved = row?.status === 'outcome_unresolved';
          return Object.freeze({
            candidateHandle: typeof row?.candidateHandle === 'string' && /^candidate:[0-9]+$/.test(row.candidateHandle)
              ? row.candidateHandle : null,
            ...(outcomeUnresolved ? { status: 'outcome_unresolved' } : {}),
            scoreRange: !outcomeUnresolved && row?.scoreRange && Number.isFinite(row.scoreRange.min)
              && Number.isFinite(row.scoreRange.max)
              ? Object.freeze({ min: row.scoreRange.min, max: row.scoreRange.max }) : null,
            rankRange: !outcomeUnresolved && row?.rankRange && Number.isSafeInteger(row.rankRange.best)
              && Number.isSafeInteger(row.rankRange.worst)
              ? Object.freeze({ best: row.rankRange.best, worst: row.rankRange.worst }) : null
          });
        })),
        assumptions: Object.freeze((Array.isArray(rawHypothesis.hypothesisSet?.assumptions)
          ? rawHypothesis.hypothesisSet.assumptions : []).slice(0, 8).map(row => Object.freeze({
          assumption: typeof row?.assumption === 'string' ? row.assumption.slice(0, 240) : 'unavailable',
          evidenceClass: safeDiagnosticCode(row?.evidenceClass, 'unavailable')
        })))
      })
      : Object.freeze({
        status: safeDiagnosticCode(rawHypothesisStatus?.status, 'not_configured'),
        diagnosticCode: hypothesisDiagnosticCode,
        scenarioScoreBasis: safeHypothesisScoreBasis(rawHypothesisStatus?.scenarioScoreBasis),
        worldCount: null,
        hypothesisSetComplete: false,
        probabilitiesAssigned: false,
        recommendation: Object.freeze({ status: 'not_observed', candidateHandle: null, liveSubmissionAuthorized: false }),
        rankedCandidates: Object.freeze([]),
        assumptions: Object.freeze([])
      });
    const chosenDecisionBasis = result?.decision?.chosenDecisionBasis;
    const isRecognizedHypothesisSelection = chosenDecisionBasis === 'live_hypothesis_robust_min_score'
      || chosenDecisionBasis === 'live_hypothesis_conditional_modeled_world_min_score'
      || chosenDecisionBasis === 'live_hypothesis_world_union_robust_min_score'
      || chosenDecisionBasis === 'live_hypothesis_conditional_world_union_min_score';
    const recommendedCandidateHandle = rawHypothesis?.recommendation?.candidateHandle;
    const selectedCandidateHandle = chosenAction && isRecognizedHypothesisSelection
      && typeof recommendedCandidateHandle === 'string'
      && /^candidate:(0|[1-9][0-9]*)$/.test(recommendedCandidateHandle)
      ? recommendedCandidateHandle : null;
    // The maintained transport sets chosenDecisionBasis only after mapping
    // that exact candidate handle back into the verified legal-action array.
    // Unknown basis strings never reach the browser diagnostic surface.
    const selectionBasis = !chosenAction ? 'not_observed'
      : selectedCandidateHandle !== null ? chosenDecisionBasis
        : chosenDecisionBasis == null ? 'configured_policy' : 'not_observed';
    const unresolvedOutcomeAbstention = !chosenAction
      && result?.decision?.selectionStatus === 'abstain_unresolved_action_outcomes'
      && Array.isArray(result?.decision?.selectionBlockers)
      && result.decision.selectionBlockers.length > 0;
    const reasons = [];
    if (Array.isArray(result?.reasons)) {
      const seenReasons = new HOST_SET();
      for (let reasonIndex = 0; reasonIndex < result.reasons.length; reasonIndex += 1) {
        const reason = result.reasons[reasonIndex];
        if (!TURN_REASON_CODES.has(reason) || seenReasons.has(reason)) continue;
        HOST_REFLECT_APPLY(HOST_SET_ADD, seenReasons, [reason]);
        reasons[reasons.length] = reason;
      }
    }
    const partyLeadershipStatus = PARTY_LEADERSHIP_CODES.has(result?.partyLeadershipStatus)
      ? result.partyLeadershipStatus : 'not_observed';
    return Object.freeze({
      status: safeDiagnosticCode(result?.status, 'unknown'),
      actorTurnStatus: result?.status === 'not_ready' ? 'not_eligible'
        : hasMappedActor ? 'current_viewer_actor_verified' : 'not_observed',
      eligibilityReasons: Object.freeze(reasons),
      partyLeadershipStatus,
      turnNo: Number.isSafeInteger(result?.turnNo) ? result.turnNo : null,
      stateReadTurnNo: lastStateReadTurnNo,
      ...(reasons.includes('match_ended') ? {
        terminalOutcome: Object.freeze({
          status: 'ended_outcome_unmapped',
          outcomeKnown: false,
          winnerSide: null,
          draw: null
        })
      } : {}),
      localStateReadAgeMs: localStateReadAgeMs(),
      candidateAvailability: legalActionCount == null ? 'not_observed'
        : legalActionCount > 0 ? 'available' : 'none',
      legalActionCount,
      candidateSetStatus: candidateSetCoverage?.status
        ?? (legalActionCount == null ? 'not_observed' : 'completeness_unverified'),
      candidateSetCoverage,
      selectedAction: Object.freeze({
        status: chosenAction ? 'selected'
          : unresolvedOutcomeAbstention ? 'withheld_unresolved_outcome' : 'not_selected',
        actionType: chosenAction
          ? selectedSkill ? 'skill' : 'other' : 'not_observed',
        candidateHandle: selectedCandidateHandle,
        selectionBasis,
        targetCount
      }),
      requestOutcome: Object.freeze({
        status: safeDiagnosticCode(result?.submission?.status, 'not_attempted'),
        requestSent: result?.submission?.requestSent === true
      }),
      reconciliation: lastReconciliation
        ? Object.freeze({ ...lastReconciliation }) : Object.freeze({ status: 'not_observed' }),
      hypothesisAnalysis,
      multiWorldAnalysis,
      turnCycleObservation: lastTurnCycleObservation,
      turnCycleObservationError: lastTurnCycleObservationError,
      serverTimestampUsed: false
    });
  }

  function reportResult(result) {
    pollCount += 1;
    lastResult = summarizeResult(result);
    lastError = null;
    try { onResult(lastResult, { pollCount }); } catch (_) { /* callbacks receive only the sanitized summary */ }
  }

  function reportError(error) {
    // A caller-requested Stop is not a runtime failure and must not surface as
    // an error after the stopped session's pending provider promise settles.
    if (BROWSER_RUN_STOPPED_ERRORS.has(error)) return;
    const summary = Object.freeze({ code: safeRuntimeErrorCode(safeThrownErrorCode(error)) });
    lastError = summary;
    try { onError(summary); } catch (_) { /* observer callbacks cannot alter the loop */ }
  }

  function startShadow(startOptions = null) {
    if (running) return false;
    const currentSessionGeneration = ++sessionGeneration;
    const isCurrentSession = () => running && sessionGeneration === currentSessionGeneration;
    let context;
    try {
      context = normalizeStartContext(getStartContext(startOptions));
      let startPageUrl;
      try {
        startPageUrl = new URLCtor(locationRef.href);
      } catch {
        fail('VEYRA_BROWSER_PAGE_CONTEXT_CHANGED', 'the browser page is no longer the pinned battle page');
      }
      const startPageMatchIds = startPageUrl.searchParams.getAll('match_id');
      const assertCurrentPageContext = () => {
        let currentPageUrl;
        try {
          currentPageUrl = new URLCtor(locationRef.href);
        } catch {
          fail('VEYRA_BROWSER_PAGE_CONTEXT_CHANGED', 'the browser page is no longer the pinned battle page');
        }
        const currentMatchIds = currentPageUrl.searchParams.getAll('match_id');
        if (currentPageUrl.origin !== startPageUrl.origin
            || currentPageUrl.pathname !== startPageUrl.pathname
            || currentPageUrl.username || currentPageUrl.password || currentPageUrl.hash
            || currentMatchIds.length !== startPageMatchIds.length
            || currentMatchIds.some((value, index) => value !== startPageMatchIds[index])
            || (currentMatchIds.length === 1 && currentMatchIds[0] !== String(context.matchId))) {
          fail('VEYRA_BROWSER_PAGE_CONTEXT_CHANGED', 'the browser page no longer matches the explicitly started battle context');
        }
      };
      const enforceCurrentPageContext = () => {
        if (!isCurrentSession()) throw browserRunStoppedError();
        try {
          assertCurrentPageContext();
        } catch (error) {
          if (safeThrownErrorCode(error) === 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED' && isCurrentSession()) {
            reportError(error);
            stop();
            throw browserRunStoppedError();
          }
          throw error;
        }
      };
      const safeFetch = createSameOriginStateFetch({
        pageHref: locationRef.href, matchId: context.matchId, fetchImpl, URLCtor
      });
      const legalActionsProvider = engineApi.createCurrentViewerNativeLegalActionProvider();
      if (typeof legalActionsProvider !== 'function') {
        fail('VEYRA_BROWSER_LEGALITY_PROVIDER_INVALID',
          'the browser kernel did not construct the canonical current-viewer seven-gate provider');
      }
      // The host submit wrapper checks the page pin before delegation, but
      // R245 may await CSRF acquisition before it invokes fetch. Recheck at
      // the actual network seam too, so an SPA navigation during that async
      // gap cannot carry a prepared decision into another battle context.
      const guardedTransportFetch = (...args) => {
        enforceCurrentPageContext();
        return safeFetch(...args);
      };
      const baseTransport = engineApi.createGameClientActionTransport({
        fetchImpl: guardedTransportFetch,
        URLSearchParamsCtor,
        AbortControllerImpl
      });
      if (!baseTransport || typeof baseTransport.readBattleState !== 'function'
          || typeof baseTransport.reconcileFreshState !== 'function'
          || typeof baseTransport.submit !== 'function'
          || !baseTransport.killSwitch || typeof baseTransport.killSwitch.engage !== 'function'
          || typeof baseTransport.killSwitch.snapshot !== 'function') {
        fail('VEYRA_BROWSER_TRANSPORT_DIAGNOSTICS_REQUIRED',
          'R245 transport must expose readBattleState(), reconcileFreshState(), submit() and killSwitch.engage()/snapshot()');
      }
      activeKillSwitch = baseTransport.killSwitch;
      const initialKillSwitchSnapshot = activeKillSwitch.snapshot();
      lastKillSwitchEngaged = initialKillSwitchSnapshot?.engaged === true;
      if (lastKillSwitchEngaged !== true || initialKillSwitchSnapshot?.canSubmit !== false) {
        fail('VEYRA_BROWSER_PRODUCTION_LOCK_REQUIRED',
          'R245 browser transport must start with its kill switch engaged and submission disabled');
      }
      // Observe only the result of the existing state decoder and reconciliation
      // ledger. The wrapper never changes payloads, requests or submission behavior.
      const transport = {
        readBattleState: async (...args) => {
          enforceCurrentPageContext();
          let payload;
          try {
            payload = await baseTransport.readBattleState(...args);
          } catch (error) {
            // A failed/rejected state request can otherwise be retried by the
            // poller. Recheck the page before propagating that failure so a
            // route change also stops the retry loop.
            enforceCurrentPageContext();
            // Explicit Stop aborts the session-owned state GET. It is a
            // lifecycle cancellation, not a reconnect failure and must not
            // increment diagnostics or influence retry backoff.
            if (safeThrownErrorCode(error) === 'GAME_CLIENT_ACTION_REQUEST_ABORTED') throw error;
            stateReadReconnectAttempts = Math.min(stateReadReconnectAttempts + 1, Number.MAX_SAFE_INTEGER);
            throw error;
          }
          // Discard responses fetched during SPA navigation before they can be
          // reconciled or reach the Engine. Page identity is independent of the
          // response's own match identifier and must still match the explicit
          // Start context after the asynchronous read completes.
          enforceCurrentPageContext();
          stateReadReconnectAttempts = 0;
          stateReadNextRetryDelayMs = null;
          lastStateReadAtMs = localNow();
          lastStateReadTurnNo = Number.isSafeInteger(payload?.match?.turn_no)
            ? payload.match.turn_no : null;

          // An explicit same-response terminal flag ends this observation
          // session. Stop before R245 reconciliation or candidate evaluation:
          // the terminal response may no longer carry a usable turn, and a
          // later GET is not needed to establish that this match has ended.
          // Do not inspect winner fields or infer a win/loss/draw; the accepted
          // source contract does not map their values to canonical sides.
          const sourceMatch = ownDataValue(payload, 'match');
          if (ownDataValue(sourceMatch, 'ended') === true) {
            reportResult({
              status: 'not_ready',
              reasons: ['match_ended'],
              turnNo: lastStateReadTurnNo
            });
            stopShadow();
          }
          return payload;
        },
        reconcileFreshState: (...args) => {
          try {
            const value = baseTransport.reconcileFreshState(...args);
            lastReconciliation = summarizeReconciliation(value);
            return value;
          } catch (error) {
            lastReconciliation = Object.freeze({ status: 'reconciliation_error' });
            throw error;
          }
        },
        // The poller rechecks its lifecycle before submission, but the
        // host also owns the browser page/match pin. Revalidate that pin at
        // the final transport boundary so a same-tab SPA route change cannot
        // carry a prepared decision into a different battle context.
        submit: (...args) => {
          enforceCurrentPageContext();
          return baseTransport.submit(...args);
        }
      };
      const pageEngineInputProvider = context.engineInputProvider || (
        typeof engineApi.buildGameClientNativeEngineInput === 'function'
          ? ({ payload, pageUserId, myBattleSide }) => engineApi.buildGameClientNativeEngineInput({
            payload, pageUserId, myBattleSide,
            allyLayout: context.pageLayout?.ally,
            enemyLayout: context.pageLayout?.enemy,
            isSoloBattle: context.isSoloBattle
          })
          : null
      );
      if (typeof pageEngineInputProvider !== 'function') {
        fail('VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_REQUIRED',
          'supply a supported page engineInputProvider or use a browser kernel with the canonical R244 roster bridge');
      }
      // The poller's Stop clears future timers but cannot cancel an already
      // awaiting page adapter. Bind the provider to this exact host session and
      // reject its result if Stop/restart happened while it was pending.
      const engineInputProvider = providerContext => {
        enforceCurrentPageContext();
        let provided;
        try {
          provided = pageEngineInputProvider(providerContext);
        } catch (error) {
          enforceCurrentPageContext();
          throw error;
        }
        if (provided && typeof provided.then === 'function') {
          return Promise.resolve(provided).then(value => {
            enforceCurrentPageContext();
            return value;
          }, error => {
            enforceCurrentPageContext();
            throw error;
          });
        }
        enforceCurrentPageContext();
        return provided;
      };
      const schedulePoll = (callback, delayMs) => {
        const baseDelayMs = Number.isSafeInteger(delayMs) && delayMs >= 0 ? delayMs : pollIntervalMs;
        const retryExponent = Math.min(Math.max(0, stateReadReconnectAttempts - 1), 20);
        const scheduledDelayMs = stateReadReconnectAttempts > 0
          ? Math.min(STATE_READ_RETRY_MAX_DELAY_MS, baseDelayMs * (2 ** retryExponent))
          : baseDelayMs;
        stateReadNextRetryDelayMs = stateReadReconnectAttempts > 0
          ? scheduledDelayMs : null;
        return setTimeoutImpl(() => {
          stateReadNextRetryDelayMs = null;
          callback();
        }, scheduledDelayMs);
      };
      // R249 wraps the exact host-owned R245 transport. It sees the same
      // response once, forwards the AbortSignal and returns the identical
      // payload; the callback publishes only an identity-minimized R439 summary.
      const observationTransport = typeof engineApi.createGameClientObservationTransportResearch249 === 'function'
        ? engineApi.createGameClientObservationTransportResearch249({
          transport,
          matchId: context.matchId,
          pageUserId: context.pageUserId,
          myBattleSide: context.myBattleSide,
          pageLayout: context.pageLayout,
          isSoloBattle: context.isSoloBattle,
          onObservation: observation => {
            lastTurnCycleObservation = summarizeTurnCycleObservation(observation);
            lastTurnCycleObservationError = null;
          },
          onObservationError: observationError => {
            lastTurnCycleObservationError = summarizeTurnCycleObservationError(observationError);
          }
        }) : transport;
      if (!observationTransport || typeof observationTransport.readBattleState !== 'function'
          || typeof observationTransport.reconcileFreshState !== 'function'
          || typeof observationTransport.submit !== 'function') {
        fail('VEYRA_BROWSER_OBSERVATION_TRANSPORT_INVALID',
          'R249 observer must preserve the host-owned readBattleState(), reconcileFreshState() and submit() contract');
      }
      agent = engineApi.createGameClientAutoPlayer({
        matchId: context.matchId,
        pageUserId: context.pageUserId,
        myBattleSide: context.myBattleSide,
        pageLayout: context.pageLayout,
        isSoloBattle: context.isSoloBattle,
        engineInputProvider,
        legalActionsProvider,
        actionResolvers: context.actionResolvers,
        strategyOptions: context.strategyOptions,
        transport: observationTransport,
        fetchImpl: safeFetch,
        pollIntervalMs,
        initialSinceLogId: context.initialSinceLogId,
        onResult: reportResult,
        onError: reportError,
        setTimeoutImpl: schedulePoll,
        clearTimeoutImpl,
        AbortControllerImpl
      });
      pinned = Object.freeze({
        matchId: context.matchId,
        pageUserId: context.pageUserId,
        myBattleSide: context.myBattleSide
      });
      lastResult = null;
      lastError = null;
      stateReadReconnectAttempts = 0;
      stateReadNextRetryDelayMs = null;
      lastStateReadAtMs = null;
      lastStateReadTurnNo = null;
      lastReconciliation = null;
      lastTurnCycleObservation = null;
      lastTurnCycleObservationError = null;
      // Set host state before start(): test adapters and already-resolved
      // provider paths may invoke the input provider synchronously.
      running = true;
      const started = agent.start() === true;
      running = started;
      if (!started) {
        sessionGeneration += 1;
        engageActiveKillSwitch('browser_shadow_start_rejected');
      }
      return running;
    } catch (error) {
      running = false;
      sessionGeneration += 1;
      engageActiveKillSwitch('browser_shadow_start_failed');
      reportError(error);
      agent = null;
      pinned = null;
      return false;
    }
  }

  function stopShadow() {
    const wasRunning = running;
    // Shadow owns only the foreground observation lifecycle. Keep the action
    // interlock engaged, but do not cancel the independent matchmaking loop.
    engageActiveKillSwitch('browser_shadow_stop');
    running = false;
    sessionGeneration += 1;
    if (agent) {
      try { agent.stop(); } catch (error) { reportError(error); }
    }
    agent = null;
    pinned = null;
    stateReadNextRetryDelayMs = null;
    return wasRunning;
  }

  function stop() {
    // Global Stop and page teardown remain full shutdowns. Visibility changes
    // call stopShadow() directly so unattended matchmaking can continue.
    let wasMatchmakingRunning = false;
    try {
      wasMatchmakingRunning = matchmakingController?.stop() === true;
    } catch (_) { /* gameplay Stop remains independent */ }
    const wasShadowRunning = stopShadow();
    return wasShadowRunning || wasMatchmakingRunning;
  }

  function startUnattendedMatchmaking() {
    return matchmakingController ? matchmakingController.start() === true : false;
  }

  function stopUnattendedMatchmaking() {
    return matchmakingController ? matchmakingController.stop() === true : false;
  }

  function tickNow() {
    if (!running || !agent) return false;
    const started = agent.tickNow() === true;
    if (started) stateReadNextRetryDelayMs = null;
    return started;
  }

  return Object.freeze({
    startShadow,
    startUnattendedMatchmaking,
    stopUnattendedMatchmaking,
    stopShadow,
    stop,
    tickNow,
    getStatus() {
      return Object.freeze({
        status: running ? 'shadow_running' : lastError ? 'shadow_stopped_error' : 'shadow_stopped',
        mode: 'shadow_only',
        shadowAvailable: true,
        shadowRunning: running,
        productionSubmissionEnabled: false,
        modelAccepted: false,
        killSwitchEngaged: lastKillSwitchEngaged,
        requestSent: false,
        pollCount,
        stateReadReconnectAttempts,
        stateReadNextRetryDelayMs,
        localStateReadAgeMs: localStateReadAgeMs(),
        matchmaking: matchmakingStatus(),
        stateReadAgeBasis: 'local_elapsed_since_successfully_decoded_state_response',
        serverTimestampUsed: false,
        lastStateReadTurnNo,
        lastReconciliation,
        turnCycleObservation: lastTurnCycleObservation,
        turnCycleObservationError: lastTurnCycleObservationError,
        lastResult,
        lastError
      });
    }
  });
}
