'use strict';

const STATE_ENDPOINT = 'pvp_battle_state.php';
const BROWSER_RUN_STOPPED = Symbol('veyra.browser.runStopped');

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function validRecord(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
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
  error.requestSent = false;
  return error;
}

function browserRunStoppedError() {
  const error = new Error('browser shadow session stopped before Engine input was ready');
  error.code = 'VEYRA_BROWSER_RUN_STOPPED';
  error.requestSent = false;
  error[BROWSER_RUN_STOPPED] = true;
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
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      });
    } catch (cause) {
      const error = responseFailure('VEYRA_BROWSER_STATE_FETCH_FAILED', 'same-origin state read failed');
      error.cause = String(cause?.message || cause);
      throw error;
    }

    const status = response && response.status;
    if (!response || response.ok !== true || !Number.isInteger(status) || status < 200 || status >= 300
        || response.redirected === true || response.type === 'opaqueredirect' || response.type === 'opaque') {
      throw responseFailure('VEYRA_BROWSER_STATE_RESPONSE_UNVERIFIABLE', 'state response was not a verifiable same-origin 2xx response');
    }
    if (response.url) {
      let finalUrl;
      try { finalUrl = new URLCtor(response.url); }
      catch { throw responseFailure('VEYRA_BROWSER_STATE_FINAL_URL_INVALID', 'state response final URL is invalid'); }
      if (finalUrl.origin !== pageUrl.origin || finalUrl.pathname !== stateUrl.pathname) {
        throw responseFailure('VEYRA_BROWSER_STATE_REDIRECT_BLOCKED', 'state response left the pinned same-origin endpoint');
      }
    }
    return response;
  };
}

function normalizeStartContext(value) {
  const context = validRecord(value, 'startContext');
  const matchId = positiveMatchId(context.matchId);
  if (!matchId) fail('VEYRA_BROWSER_MATCH_ID_INVALID', 'startContext.matchId must be a positive safe integer');
  const pageUserId = context.pageUserId;
  if ((typeof pageUserId !== 'string' && typeof pageUserId !== 'number')
      || String(pageUserId).trim() === '' || typeof pageUserId === 'boolean'
      || (typeof pageUserId === 'number' && !Number.isSafeInteger(pageUserId))) {
    fail('VEYRA_BROWSER_PAGE_USER_REQUIRED', 'startContext.pageUserId must be the explicit page account identity');
  }
  if (!['ally', 'enemy'].includes(context.myBattleSide)) {
    fail('VEYRA_BROWSER_SIDE_INVALID', 'startContext.myBattleSide must be ally or enemy');
  }
  if (context.engineInputProvider != null && typeof context.engineInputProvider !== 'function') {
    fail('VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID', 'engineInputProvider must be a function when a custom page adapter is supplied');
  }
  const sinceLogId = safeCursor(context.initialSinceLogId ?? 0);
  if (sinceLogId == null) fail('VEYRA_BROWSER_CURSOR_INVALID', 'initialSinceLogId must be a nonnegative safe integer');

  // Do not accept caller-supplied transport/fetch/endpoints: the host owns the
  // read-only transport and its one-route allowlist.
  for (const forbidden of ['transport', 'fetchImpl', 'endpoints', 'submit', 'actionEndpoint', 'legalActionsProvider']) {
    if (Object.prototype.hasOwnProperty.call(context, forbidden)) {
      fail('VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED', forbidden + ' cannot override the host-owned transport or legality boundary', { field: forbidden });
    }
  }
  return Object.freeze({
    matchId,
    pageUserId,
    myBattleSide: context.myBattleSide,
    pageLayout: context.pageLayout && typeof context.pageLayout === 'object' ? context.pageLayout : undefined,
    isSoloBattle: typeof context.isSoloBattle === 'boolean' ? context.isSoloBattle : undefined,
    engineInputProvider: context.engineInputProvider,
    actionResolvers: context.actionResolvers && typeof context.actionResolvers === 'object' ? context.actionResolvers : {},
    strategyOptions: context.strategyOptions && typeof context.strategyOptions === 'object' ? context.strategyOptions : {},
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
  URLCtor = globalThis.URL,
  URLSearchParamsCtor = globalThis.URLSearchParams,
  pollIntervalMs = 650,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  nowImpl = () => globalThis.performance?.now?.() ?? Date.now(),
  onResult = () => {},
  onError = () => {}
} = {}) {
  if (!engineApi || typeof engineApi.createGameClientActionTransport !== 'function'
      || typeof engineApi.createGameClientAutoPlayer !== 'function'
      || typeof engineApi.createCurrentViewerNativeLegalActionProvider !== 'function') {
    fail('VEYRA_BROWSER_ENGINE_API_REQUIRED', 'the browser decision kernel must expose the R245 transport, auto-player and canonical current-viewer legality provider');
  }
  if (engineApi.productionSubmissionStatus?.enabled !== false
      || engineApi.productionSubmissionStatus?.code !== 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED'
      || engineApi.production?.submissionEnabled !== false
      || engineApi.production?.activationAuthorized !== false) {
    fail('VEYRA_BROWSER_PRODUCTION_LOCK_REQUIRED', 'browser shadow host requires the canonical production submission lock to remain engaged');
  }
  if (typeof getStartContext !== 'function') fail('VEYRA_BROWSER_START_CONTEXT_REQUIRED', 'getStartContext must explicitly supply the pinned account/match context');
  if (!locationRef || typeof locationRef.href !== 'string') fail('VEYRA_BROWSER_LOCATION_REQUIRED', 'a browser page location is required');
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 250 || pollIntervalMs > 10000) {
    fail('VEYRA_BROWSER_POLL_INTERVAL_INVALID', 'pollIntervalMs must be an integer between 250 and 10000');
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

  function localStateReadAgeMs() {
    const now = localNow();
    if (lastStateReadAtMs == null || now == null) return null;
    return Math.max(0, Math.round(now - lastStateReadAtMs));
  }

  function safeDiagnosticCode(value, fallback = 'not_observed') {
    return typeof value === 'string' && /^[a-z][a-z0-9_]{0,79}$/.test(value)
      ? value : fallback;
  }

  // Runtime errors can originate in the page-supplied Engine input provider.
  // Forward only bounded symbolic codes from maintained internal contracts;
  // arbitrary caller-provided strings may contain account IDs, URLs or tokens.
  // Codes are allowlisted exactly because error.code may originate in a
  // page-supplied provider. Prefix matching would still let that provider
  // smuggle IDs, URLs or tokens inside a syntactically valid symbolic string.
  const SAFE_RUNTIME_ERROR_CODES = new Set([
    'VEYRA_BROWSER_CONTEXT_INVALID',
    'VEYRA_BROWSER_MATCH_ID_INVALID',
    'VEYRA_BROWSER_FETCH_REQUIRED',
    'VEYRA_BROWSER_URL_REQUIRED',
    'VEYRA_BROWSER_PAGE_URL_INVALID',
    'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED',
    'VEYRA_BROWSER_PAGE_MATCH_MISMATCH',
    'VEYRA_BROWSER_PAGE_USER_REQUIRED',
    'VEYRA_BROWSER_SIDE_INVALID',
    'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_REQUIRED',
    'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_NOT_CURRENT_ACTOR',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_BATTLE_KEY_DUPLICATE',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_NATIVE_ID_DUPLICATE',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MISSING',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_SIDE_MISMATCH',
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
    'GAME_CLIENT_ACTION_LOG_CURSOR_REQUIRED',
    'R385_AVAILABILITY_REQUEST_INVALID',
    'R385_AVAILABILITY_CURRENT_VIEWER_DECISION_MISMATCH',
    'R385_AVAILABILITY_CURRENT_VIEWER_CONTEXT_MISSING',
    'R385_AVAILABILITY_ACTOR_MAPPING_MISMATCH',
    'R385_AVAILABILITY_VIEWER_UNIT_MISSING',
    'R385_AVAILABILITY_CLASS_IDENTITY_MISMATCH',
    'R385_AVAILABILITY_DESCRIPTOR_ARRAY_MISSING',
    'R385_AVAILABILITY_DESCRIPTOR_NOT_UNIQUE',
    'R385_AVAILABILITY_DESCRIPTOR_ID_MISSING',
    'R385_AVAILABILITY_DESCRIPTOR_ID_AMBIGUOUS',
    'R423_TARGET_NATIVE_ROSTER_INCOMPLETE',
    'R445_ACTION_ENVELOPE_CALLBACK_BINDING_MISSING',
    'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE',
    'GAME_CLIENT_ACTION_ACTOR_BATTLE_KEY_MISMATCH',
    'GAME_CLIENT_ACTION_ACTOR_ID_MAP_MISMATCH',
    'GAME_CLIENT_ACTION_ACTOR_ID_MISMATCH',
    'GAME_CLIENT_ACTION_ACTOR_SIDE_MISMATCH',
    'GAME_CLIENT_ACTION_CRYPTO_REQUIRED',
    'GAME_CLIENT_ACTION_CSRF_NOT_FOUND',
    'GAME_CLIENT_ACTION_CSRF_PAGE_FETCH_FAILED',
    'GAME_CLIENT_ACTION_DUPLICATE_BATTLE_KEY',
    'GAME_CLIENT_ACTION_FIELD_MISSING',
    'GAME_CLIENT_ACTION_ID_MAP_REQUIRED',
    'GAME_CLIENT_ACTION_INTEGER_INVALID',
    'GAME_CLIENT_ACTION_LOG_CURSOR_GAP',
    'GAME_CLIENT_ACTION_LOG_MATCH_ID_MISMATCH',
    'GAME_CLIENT_ACTION_MULTI_TARGET_NOT_REPRESENTABLE',
    'GAME_CLIENT_ACTION_NOT_CURRENT_ACTOR_TURN',
    'GAME_CLIENT_ACTION_OBJECT_MISSING',
    'GAME_CLIENT_ACTION_PAGE_USER_ID_REQUIRED',
    'GAME_CLIENT_ACTION_RESPONSE_UNREADABLE',
    'GAME_CLIENT_ACTION_SKILL_COST_MISMATCH',
    'GAME_CLIENT_ACTION_SKILL_COST_UNVERIFIED',
    'GAME_CLIENT_ACTION_SKILL_ID_DUPLICATE',
    'GAME_CLIENT_ACTION_SKILL_INVENTORY_MISSING',
    'GAME_CLIENT_ACTION_STATE_FETCH_FAILED',
    'GAME_CLIENT_ACTION_STATE_NOT_OK',
    'GAME_CLIENT_ACTION_STATE_RESPONSE_UNREADABLE',
    'GAME_CLIENT_ACTION_TARGET_IDS_INVALID',
    'GAME_CLIENT_ACTION_TARGET_LIFE_STATE_MISMATCH',
    'GAME_CLIENT_ACTION_TARGET_NOT_IN_LIVE_STATE',
    'GAME_CLIENT_ACTION_TARGET_REQUIRED',
    'GAME_CLIENT_ACTION_TARGET_SIDE_MISMATCH',
    'GAME_CLIENT_ACTION_TARGET_SPEC_AMBIGUOUS',
    'GAME_CLIENT_ACTION_TARGET_TYPE_UNSUPPORTED',
    'GAME_CLIENT_ACTOR_ALIVE_MISMATCH',
    'GAME_CLIENT_ACTOR_MAPPING_MISMATCH',
    'GAME_CLIENT_BATTLE_KEY_MAPPING_MISMATCH',
    'GAME_CLIENT_ENGINE_ACTION_ACTOR_MISMATCH',
    'GAME_CLIENT_ENGINE_ACTOR_SIDE_MISMATCH',
    'GAME_CLIENT_ENGINE_CHOSEN_ACTION_NOT_IN_LEGAL_SET',
    'GAME_CLIENT_ENGINE_DUPLICATE_LIVE_BATTLE_KEY',
    'GAME_CLIENT_ENGINE_DUPLICATE_NATIVE_BATTLE_KEY',
    'GAME_CLIENT_ENGINE_DUPLICATE_NATIVE_ID',
    'GAME_CLIENT_ENGINE_GATE_NOT_SATISFIED',
    'GAME_CLIENT_ENGINE_LEGAL_ACTOR_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_HP_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_MAX_HP_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_RESOURCE_MAX_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_RESOURCE_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_RESOURCE_NAME_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_SHIELD_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_TOKEN_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_TOKEN_MISSING',
    'GAME_CLIENT_ENGINE_PROVIDER_ECHO_REQUIRED',
    'GAME_CLIENT_ENGINE_SEVEN_GATES_INCOMPLETE',
    'GAME_CLIENT_FORMATION_LAYOUT_DUPLICATE_SLOT',
    'GAME_CLIENT_FORMATION_LAYOUT_MISSING',
    'GAME_CLIENT_MATCH_IDENTITY_CONFLICT',
    'GAME_CLIENT_MATCH_IDENTITY_INVALID',
    'GAME_CLIENT_MATCH_IDENTITY_MISMATCH',
    'GAME_CLIENT_MATCH_IDENTITY_REQUIRED',
    'GAME_CLIENT_NATIVE_ROSTER_REQUIRED',
    'GAME_CLIENT_PAGE_USER_ID_MISMATCH',
    'GAME_CLIENT_PAGE_USER_ID_REQUIRED',
    'GAME_CLIENT_SKILL_ARRAY_MISSING',
    'GAME_CLIENT_SKILL_DUPLICATE_ID',
    'GAME_CLIENT_SKILL_NAME_MAPPING_AMBIGUOUS',
    'GAME_CLIENT_SKILL_NUMBER_INVALID',
    'GAME_CLIENT_STATE_BOOLEAN_INVALID',
    'GAME_CLIENT_STATE_FIELD_MISSING',
    'GAME_CLIENT_STATE_NOT_OK',
    'GAME_CLIENT_STATE_NUMBER_INVALID',
    'GAME_CLIENT_STATE_OBJECT_MISSING',
    'GAME_CLIENT_TURN_KEY_NOT_IN_TEAM_ROSTER',
    'GAME_CLIENT_TURN_SIDE_INVALID',
    'GAME_CLIENT_UNIT_LIFE_STATE_MISSING',
    'GAME_CLIENT_USER_MAPPING_MISMATCH',
    'GAME_CLIENT_VIEWER_NOT_CURRENT_ALIVE_ACTOR',
    'R385_AVAILABILITY_ACTOR_NOT_UNIQUE',
    'R385_AVAILABILITY_ALIAS_CONFLICT',
    'R385_AVAILABILITY_BOOLEAN_FIELD_INVALID',
    'R385_AVAILABILITY_DECISION_BINDING_INVALID',
    'R385_AVAILABILITY_DECISION_BINDING_MISSING',
    'R385_AVAILABILITY_NUMERIC_FIELD_INVALID',
    'R385_AVAILABILITY_RESOURCE_STATE_INVALID',
    'R385_AVAILABILITY_ROSTER_INVALID',
    'R441_CANONICAL_SKILL_RULE_MISSING',
    'R441_UNIMPLEMENTED_CANONICAL_SKILL_GATE_RULE',
  ]);

  function safeRuntimeErrorCode(value) {
    return typeof value === 'string' && SAFE_RUNTIME_ERROR_CODES.has(value)
      ? value : 'VEYRA_BROWSER_RUNTIME_ERROR';
  }

  const TURN_REASON_CODES = new Set([
    'match_ended', 'match_end_state_unavailable', 'viewer_not_in_match',
    'viewer_match_membership_state_unavailable', 'account_identity_mismatch',
    'not_viewer_user_turn_strict_identity', 'turn_side_mismatch',
    'viewer_not_alive', 'viewer_alive_state_unavailable', 'not_match_leader',
    'match_leader_status_unavailable', 'turn_number_changed'
  ]);
  const PARTY_LEADERSHIP_CODES = new Set([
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

  let agent = null;
  let pinned = null;
  let running = false;
  // A new session gets a distinct token so an older async provider cannot
  // resume work after Stop or become active again after a quick restart.
  let sessionGeneration = 0;
  let lastResult = null;
  let lastError = null;
  let pollCount = 0;
  let lastStateReadAtMs = null;
  let lastStateReadTurnNo = null;
  let lastReconciliation = null;

  function summarizeResult(result) {
    const chosenAction = result?.chosenAction != null && typeof result.chosenAction === 'object';
    const selectedSkill = result?.chosenAction?.skill != null;
    const legalActionCount = Number.isSafeInteger(result?.legalActionCount)
      && result.legalActionCount >= 0 ? result.legalActionCount : null;
    const targetCount = Array.isArray(result?.chosenAction?.targetIds)
      ? result.chosenAction.targetIds.length
      : result?.chosenAction?.targetId == null ? 0 : 1;
    const hasMappedActor = typeof result?.actorId === 'string' && result.actorId.length > 0
      && typeof result?.actorBattleKey === 'string' && result.actorBattleKey.length > 0;
    const reasons = Array.isArray(result?.reasons)
      ? [...new Set(result.reasons.filter(reason => TURN_REASON_CODES.has(reason)))] : [];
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
      localStateReadAgeMs: localStateReadAgeMs(),
      candidateAvailability: legalActionCount == null ? 'not_observed'
        : legalActionCount > 0 ? 'available' : 'none',
      legalActionCount,
      candidateSetStatus: legalActionCount == null ? 'not_observed' : 'verified_complete',
      selectedAction: Object.freeze({
        status: chosenAction ? 'selected' : 'not_selected',
        actionType: chosenAction
          ? selectedSkill ? 'skill' : 'other' : 'not_observed',
        targetCount
      }),
      requestOutcome: Object.freeze({
        status: safeDiagnosticCode(result?.submission?.status, 'not_attempted'),
        requestSent: result?.submission?.requestSent === true
      }),
      reconciliation: lastReconciliation
        ? Object.freeze({ ...lastReconciliation }) : Object.freeze({ status: 'not_observed' }),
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
    if (error?.[BROWSER_RUN_STOPPED] === true) return;
    const summary = Object.freeze({ code: safeRuntimeErrorCode(error?.code) });
    lastError = summary;
    try { onError(summary); } catch (_) { /* observer callbacks cannot alter the loop */ }
  }

  function startShadow() {
    if (running) return false;
    const currentSessionGeneration = ++sessionGeneration;
    const isCurrentSession = () => running && sessionGeneration === currentSessionGeneration;
    let context;
    try {
      context = normalizeStartContext(getStartContext());
      const safeFetch = createSameOriginStateFetch({
        pageHref: locationRef.href, matchId: context.matchId, fetchImpl, URLCtor
      });
      const legalActionsProvider = engineApi.createCurrentViewerNativeLegalActionProvider();
      if (typeof legalActionsProvider !== 'function') {
        fail('VEYRA_BROWSER_LEGALITY_PROVIDER_INVALID',
          'the browser kernel did not construct the canonical current-viewer seven-gate provider');
      }
      const baseTransport = engineApi.createGameClientActionTransport({
        fetchImpl: safeFetch,
        URLSearchParamsCtor
      });
      if (!baseTransport || typeof baseTransport.readBattleState !== 'function'
          || typeof baseTransport.reconcileFreshState !== 'function'
          || typeof baseTransport.submit !== 'function') {
        fail('VEYRA_BROWSER_TRANSPORT_DIAGNOSTICS_REQUIRED',
          'R245 transport must expose readBattleState(), reconcileFreshState() and submit()');
      }
      // Observe only the result of the existing state decoder and reconciliation
      // ledger. The wrapper never changes payloads, requests or submission behavior.
      const transport = {
        readBattleState: async (...args) => {
          const payload = await baseTransport.readBattleState(...args);
          // A stopped/superseded poller may finish an already-issued GET after a
          // later session has started. Discard it before reconciliation or shared
          // host diagnostics can be touched by the old session.
          if (!isCurrentSession()) throw browserRunStoppedError();
          lastStateReadAtMs = localNow();
          lastStateReadTurnNo = Number.isSafeInteger(payload?.match?.turn_no)
            ? payload.match.turn_no : null;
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
        submit: (...args) => baseTransport.submit(...args)
      };
      const pageEngineInputProvider = context.engineInputProvider || (
        typeof engineApi.buildGameClientNativeEngineInputResearch244 === 'function'
          ? ({ payload, pageUserId, myBattleSide }) => engineApi.buildGameClientNativeEngineInputResearch244({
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
        if (!isCurrentSession()) throw browserRunStoppedError();
        let provided;
        try {
          provided = pageEngineInputProvider(providerContext);
        } catch (error) {
          if (!isCurrentSession()) throw browserRunStoppedError();
          throw error;
        }
        if (provided && typeof provided.then === 'function') {
          return Promise.resolve(provided).then(value => {
            if (!isCurrentSession()) throw browserRunStoppedError();
            return value;
          }, error => {
            if (!isCurrentSession()) throw browserRunStoppedError();
            throw error;
          });
        }
        if (!isCurrentSession()) throw browserRunStoppedError();
        return provided;
      };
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
        transport,
        fetchImpl: safeFetch,
        pollIntervalMs,
        initialSinceLogId: context.initialSinceLogId,
        onResult: reportResult,
        onError: reportError,
        setTimeoutImpl,
        clearTimeoutImpl
      });
      pinned = Object.freeze({
        matchId: context.matchId,
        pageUserId: context.pageUserId,
        myBattleSide: context.myBattleSide
      });
      lastResult = null;
      lastError = null;
      lastStateReadAtMs = null;
      lastStateReadTurnNo = null;
      lastReconciliation = null;
      // Set host state before start(): test adapters and already-resolved
      // provider paths may invoke the input provider synchronously.
      running = true;
      const started = agent.start() === true;
      running = started;
      if (!started) sessionGeneration += 1;
      return running;
    } catch (error) {
      running = false;
      sessionGeneration += 1;
      reportError(error);
      agent = null;
      pinned = null;
      return false;
    }
  }

  function stop() {
    const wasRunning = running;
    running = false;
    sessionGeneration += 1;
    if (agent) {
      try { agent.stop(); } catch (error) { reportError(error); }
    }
    agent = null;
    pinned = null;
    return wasRunning;
  }

  function tickNow() {
    if (!running || !agent) return false;
    return agent.tickNow() === true;
  }

  return Object.freeze({
    startShadow,
    stop,
    tickNow,
    getStatus() {
      return Object.freeze({
        status: running ? 'shadow_running' : lastError ? 'shadow_stopped_error' : 'shadow_stopped',
        mode: 'shadow_only',
        shadowAvailable: true,
        shadowRunning: running,
        productionSubmissionEnabled: false,
        activationAuthorized: false,
        requestSent: false,
        pollCount,
        localStateReadAgeMs: localStateReadAgeMs(),
        stateReadAgeBasis: 'local_elapsed_since_successfully_decoded_state_response',
        serverTimestampUsed: false,
        lastStateReadTurnNo,
        lastReconciliation,
        lastResult,
        lastError
      });
    }
  });
}
