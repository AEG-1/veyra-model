#!/usr/bin/env node
'use strict';

/*
 * Plan 07 Phase 1 read-only lobby-first capture.
 *
 * Capture begins with one same-origin GET to the PvP lobby. No sign-in route is
 * requested, no credentials are read, and no POST is permitted. HTTP redirects
 * to sign-in are classified from response metadata but never followed. Any
 * later sign-in navigation/request is blocked. Only the lobby page is navigated.
 * WebSocket and alternate transports are blocked entirely.
 *
 * The report contains only allowlisted JSON property names/types, coarse cost
 * categories, static script hashes and boolean source indicators. It never
 * retains values, unknown property names, source excerpts, URLs, HTML, inline
 * scripts, cookies, headers, request bodies, raw responses, HAR or screenshots.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ORIGIN = 'https://demonicscans.org';
const SIGN_IN_PATH = '/signin.php';
const PVP_PATH = '/pvp.php';
const ACTION_PATH = '/pvp_battle_action.php';
const STATE_PATH = '/pvp_battle_state.php';
const READ_ENDPOINT_QUERY_KEYS = new Map([
  [PVP_PATH, new Set(['id', 'match_id', 'ladder', 'mode', 'tab'])],
  [STATE_PATH, new Set(['match_id', 'since_log_id', 'fresh'])]
]);
const STATIC_ASSET_QUERY_KEYS = new Set(['v', 'ver', 'version', 'hash']);
const MAX_REDIRECT_HOPS = 5;
const STATIC_ASSET_PATH = /\.(?:js|mjs|css|png|jpe?g|gif|svg|webp|woff2?|ttf|ico|map)$/i;
const MUTATING_PATH = /(?:action|submit|attack|skill|auto.?play|queue|join|create|start|leave|cancel|toggle|challenge|invite|purchase|buy|equip|upgrade|delete|claim|accept|decline|execute|perform)/i;
const MUTATION_TERM = /(?:action|submit|attack|skill|auto.?play|queue|join|create|start|leave|cancel|toggle|challenge|invite|purchase|buy|equip|upgrade|delete|claim|accept|decline|execute|perform)/i;
const MAX_SCRIPT_BYTES = 5 * 1024 * 1024;
const MAX_SCRIPT_ASSETS = 60;
const MAX_SHAPE_PATHS = 500;
const MAX_ARRAY_ITEMS = 100;
const MAX_SHAPE_NODES = 2000;
const PATH_SAMPLE_TRUNCATION_MARKER = '$:path_sample_truncated';

const SAFE_SCHEMA_KEYS = new Set([
  'data', 'state', 'result', 'response', 'success', 'error', 'reason',
  'me', 'viewer', 'match', 'season_match', 'turn', 'current_turn',
  'user_id', 'turn_user_id', 'turn_id', 'match_id', 'side', 'team',
  'is_party_leader', 'can_toggle_auto', 'is_spectator', 'can_act', 'alive',
  'skills', 'skill', 'skill_id', 'id', 'name', 'type', 'kind', 'class',
  'cost', 'mana', 'energy', 'resource', 'resource_cost',
  'hp', 'max_hp', 'health', 'max_health',
  'target', 'target_id', 'targets', 'actions', 'action',
  'logs', 'new_logs', 'events', 'cursor', 'since_log_id', 'last_log_id',
  'roster', 'players', 'teams', 'party', 'members', 'opponents', 'allies',
  'characters', 'inventory', 'statuses', 'status', 'effects', 'effect',
  'available', 'count', 'accepted', 'rejected', 'pending', 'message'
]);

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function canonicalPath(input) {
  try {
    const url = new URL(input, ORIGIN);
    if (url.origin !== ORIGIN) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

function hasMutationMarker(value) {
  return MUTATION_TERM.test(String(value || '').replace(/\+/g, ' '));
}

export function isBlockedMutationPath(pathname, searchParams = new URLSearchParams()) {
  const params = searchParams instanceof URLSearchParams
    ? searchParams
    : new URLSearchParams(String(searchParams || '').replace(/^\?/, ''));

  for (const [key, value] of params.entries()) {
    if (hasMutationMarker(key) || hasMutationMarker(value)) return true;
  }

  if (pathname === ACTION_PATH) return true;

  // Static assets are read-only, but their query strings are allowlisted too.
  if (STATIC_ASSET_PATH.test(pathname)) {
    for (const key of params.keys()) {
      if (!STATIC_ASSET_QUERY_KEYS.has(key.toLowerCase())) return true;
    }
    return false;
  }

  if (MUTATING_PATH.test(pathname)) return true;

  const allowedQueryKeys = READ_ENDPOINT_QUERY_KEYS.get(pathname);
  if (!allowedQueryKeys) return true;

  for (const key of params.keys()) {
    if (!allowedQueryKeys.has(key.toLowerCase())) return true;
  }
  return false;
}

export function classifyRequestPolicy({
  origin,
  method,
  pathname,
  searchParams,
  isNavigationRequest = false,
  allowedOrigin = ORIGIN
} = {}) {
  const normalizedMethod = String(method || '').toUpperCase();
  if (origin !== allowedOrigin) return { allow: false, reason: 'cross_origin' };
  if (isNavigationRequest && (normalizedMethod !== 'GET' || pathname !== PVP_PATH)) {
    return { allow: false, reason: 'non_lobby_navigation' };
  }
  if (normalizedMethod !== 'GET' && normalizedMethod !== 'HEAD') return { allow: false, reason: 'non_read_method' };
  if (isBlockedMutationPath(pathname, searchParams)) return { allow: false, reason: 'mutation_route_or_query' };
  return { allow: true, reason: 'read_only_method' };
}

function signInLocationCategory(value, expectedOrigin = ORIGIN) {
  try {
    const url = new URL(value);
    if (url.origin !== expectedOrigin) return 'other_origin';
    if (url.pathname === SIGN_IN_PATH) return 'sign_in';
    if (url.pathname === '/login.php') return 'login';
    if (url.pathname === PVP_PATH) return 'lobby';
    if (url.pathname === '/game_dash.php') return 'dashboard';
    if (url.pathname === '/') return 'root';
    return 'other_same_origin';
  } catch {
    return 'unknown';
  }
}

export function redirectTargetDecision(currentUrl, status, location, method, allowedOrigin = ORIGIN) {
  if (![301,302,303,307,308].includes(status) || typeof location !== 'string' || !location) return {allow:false,reason:'unsupported_redirect'};
  let target; try {target=new URL(location,currentUrl);} catch {return {allow:false,reason:'invalid_redirect_target'};}
  if (target.origin!==allowedOrigin) return {allow:false,reason:'cross_origin_redirect'};
  if ([SIGN_IN_PATH,'/login.php'].includes(target.pathname)) return {allow:false,reason:'sign_in_redirect_blocked'};
  let nextMethod=String(method||'').toUpperCase();
  if(status===303&&nextMethod!=='HEAD')nextMethod='GET';
  if((status===301||status===302)&&nextMethod==='POST')nextMethod='GET';
  const decision=classifyRequestPolicy({origin:target.origin,method:nextMethod,pathname:target.pathname,searchParams:target.searchParams,allowedOrigin});
  if(!decision.allow)return {allow:false,reason:'redirect_target_denied'};
  if(nextMethod!=='GET'&&nextMethod!=='HEAD')return {allow:false,reason:'redirect_write_denied'};
  return {allow:true,url:target,method:nextMethod};
}
export async function followRedirectsWithPolicy(initialUrl,initialMethod,fetchOnce,{allowedOrigin=ORIGIN}={}) {
  let currentUrl=new URL(initialUrl),currentMethod=String(initialMethod||'').toUpperCase(),redirectsInspected=0;
  for(let hop=0;hop<=MAX_REDIRECT_HOPS;hop+=1){
    const response=await fetchOnce(currentUrl.href,currentMethod,hop===0);
    const status=response.status(),location=response.headers().location;
    if(status<300||status>399||!location)return {allow:true,response,redirectsInspected,finalUrl:currentUrl.href,finalMethod:currentMethod,reason:'final_response'};
    redirectsInspected+=1;
    const next=redirectTargetDecision(currentUrl.href,status,location,currentMethod,allowedOrigin);
    if(!next.allow)return {allow:false,response:null,redirectsInspected,reason:next.reason};
    currentUrl=next.url;currentMethod=next.method;
  }
  return {allow:false,response:null,redirectsInspected,reason:'redirect_limit_exceeded'};
}

export function isSuccessfulNavigationOutcome(outcome, expectedPath) {
  if (!outcome || !Number.isInteger(outcome.status) || outcome.status < 200 || outcome.status >= 300) return false;
  return canonicalPath(outcome.finalUrl) === expectedPath;
}


export function summarizeLobbyNavigationResponse({
  requestUrl,
  status,
  contentType,
  location = null,
  allowedOrigin = ORIGIN
} = {}) {
  let requestedPageKind = 'unknown';
  try {
    const request = new URL(requestUrl);
    if (request.origin === allowedOrigin && request.pathname === PVP_PATH) requestedPageKind = 'pvp_lobby';
  } catch {}

  const numericStatus = Number.isInteger(status) ? status : null;
  let redirectTargetCategory = null;
  let redirectTargetSameOrigin = null;
  let redirectTargetSecure = null;
  if (typeof location === 'string' && location !== '') {
    try {
      const target = new URL(location, requestUrl);
      redirectTargetSameOrigin = target.origin === allowedOrigin;
      redirectTargetSecure = target.protocol === 'https:';
      redirectTargetCategory = redirectTargetSameOrigin
        ? signInLocationCategory(target.href, allowedOrigin)
        : 'other_origin';
    } catch {
      redirectTargetCategory = 'unknown';
    }
  }

  const httpSuccess = numericStatus !== null && numericStatus >= 200 && numericStatus < 300;
  return {
    requestedPageKind,
    httpStatus: numericStatus,
    httpStatusClass: numericStatus === null ? 'unknown' :
      numericStatus >= 200 && numericStatus < 300 ? '2xx' :
      numericStatus >= 300 && numericStatus < 400 ? '3xx' :
      numericStatus >= 400 && numericStatus < 500 ? '4xx' :
      numericStatus >= 500 && numericStatus < 600 ? '5xx' : 'other',
    contentTypeCategory: safeMediaType(contentType),
    redirectPresent: redirectTargetCategory !== null,
    redirectTargetCategory,
    redirectTargetSameOrigin,
    redirectTargetSecure,
    httpSuccess,
    finalPageKind: httpSuccess ? requestedPageKind :
      redirectTargetCategory === 'sign_in' || redirectTargetCategory === 'login'
        ? 'sign_in'
        : 'other',
    redirectedToSignIn: redirectTargetCategory === 'sign_in' || redirectTargetCategory === 'login'
  };
}

/**
 * Fetch exactly one lobby navigation response. The caller supplies a
 * fetcher configured with maxRedirects=0; the response Location is reduced to
 * fixed same-origin/category booleans and is never followed or retained.
 */
export async function inspectLobbyNavigationWithoutRedirects(requestUrl, fetchOnce, { allowedOrigin = ORIGIN } = {}) {
  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return { allow: false, reason: 'invalid_lobby_navigation_url' };
  }
  if (parsed.origin !== allowedOrigin) return { allow: false, reason: 'cross_origin' };
  if (parsed.pathname !== PVP_PATH) {
    return { allow: false, reason: 'non_lobby_navigation' };
  }
  if (isBlockedMutationPath(parsed.pathname, parsed.searchParams)) {
    return { allow: false, reason: 'mutation_route_or_query' };
  }
  if (typeof fetchOnce !== 'function') return { allow: false, reason: 'missing_lobby_fetcher' };

  const response = await fetchOnce(parsed.href);
  return {
    allow: true,
    response,
    summary: summarizeLobbyNavigationResponse({
      requestUrl: parsed.href,
      status: response.status(),
      contentType: response.headers()['content-type'] || null,
      location: response.headers().location || null,
      allowedOrigin
    })
  };
}

const COLLABORATOR_CAPTURE_ACTORS = Object.freeze([
  'WerewuIf',
  'replithater',
  'dusk-wolf'
]);

export function isAuthorizedCaptureContext({eventName,actor,triggeringActor,ref,runAttempt=1}={}) {
  if(ref!=='refs/heads/main')return false;
  if(eventName!=='push'&&eventName!=='workflow_dispatch')return false;
  const authorizedActor=actor==='AEG-1'||COLLABORATOR_CAPTURE_ACTORS.includes(actor);
  return authorizedActor&&triggeringActor===actor&&runAttempt===1;
}

export function validateWorkflowGate(workflowText) {
  const text=String(workflowText),lines=text.split('\n'),pushIndex=lines.indexOf('  push:'),dispatchIndex=lines.indexOf('  workflow_dispatch:');
  const expectedPushBlock=['  push:','    branches: [main]','    paths:','      - .github/workflows/phase1-readonly-client-capture.yml','      - scripts/phase1/readonly-game-client-capture.mjs'];
  const actualPushBlock=pushIndex>=0&&dispatchIndex>pushIndex?lines.slice(pushIndex,dispatchIndex):[];
  const automaticPushRestricted=actualPushBlock.length===expectedPushBlock.length&&actualPushBlock.every((line,index)=>line===expectedPushBlock[index]);
  const onIndex=lines.indexOf('on:'),permissionsIndex=lines.indexOf('permissions:');
  const dispatchBlock=dispatchIndex>=0&&permissionsIndex>dispatchIndex?lines.slice(dispatchIndex+1,permissionsIndex):['invalid_dispatch_block'];
  const manualFallback=dispatchIndex>=0&&permissionsIndex>dispatchIndex&&dispatchBlock.every(line=>line.trim()==='');
  const eventDeclarations=onIndex>=0&&permissionsIndex>onIndex?lines.slice(onIndex+1,permissionsIndex).filter(line=>/^  [A-Za-z0-9_-]+:$/.test(line)):[];
  const noOtherTriggers=eventDeclarations.length===2&&eventDeclarations[0]==='  push:'&&eventDeclarations[1]==='  workflow_dispatch:';
  const captureJobGate=lines.find(line=>line.startsWith('    if: '))?.slice('    if: '.length).trim()||'';
  const expectedAuthorizedMainGate="(github.event_name == 'push' || github.event_name == 'workflow_dispatch') && github.ref == 'refs/heads/main' && github.run_attempt == 1 && (github.actor == 'AEG-1' || github.actor == 'WerewuIf' || github.actor == 'replithater' || github.actor == 'dusk-wolf') && github.actor == github.triggering_actor";
  const authorizedMainGate=captureJobGate===expectedAuthorizedMainGate;
  const noActionsHistoryLedger=!text.includes('actions: read')&&!text.includes('VEYRA_GITHUB_TOKEN')&&!text.includes('--check-one-time-delegation');
  const credentialsNotInjected=!/DEMONICSCANS_LOGIN_/i.test(text)&&!/secrets\./i.test(text);
  const singleLobbyOnlyPath=!text.includes('capture_mode')&&!text.includes('capture_battle_page')&&!text.includes('VEYRA_CAPTURE_MODE')&&!text.includes('VEYRA_CAPTURE_BATTLE_PAGE')&&!text.includes('BATTLE_PATH');
  const exactPlaywrightPin=text.includes('playwright@1.65.2'),oneDayRetention=text.includes('retention-days: 1');
  const noFeatureMarker=!text.includes('.capture/phase1-readonly-authorized.txt');
  const actionRefs=lines.filter(line=>line.trim().startsWith('uses: ')).map(line=>line.trim().slice('uses: '.length).split(' # ')[0]);
  const immutableActionPins=actionRefs.length===5&&actionRefs.filter(ref=>ref==='actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1').length===2&&actionRefs.filter(ref=>ref==='actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce').length===2&&actionRefs.filter(ref=>ref==='actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9').length===1;
  const checkoutCredentialsNotPersisted=lines.filter(line=>line.trim()==='persist-credentials: false').length===2;
  return {allow:automaticPushRestricted&&manualFallback&&noOtherTriggers&&authorizedMainGate&&noActionsHistoryLedger&&credentialsNotInjected&&singleLobbyOnlyPath&&exactPlaywrightPin&&oneDayRetention&&noFeatureMarker&&immutableActionPins&&checkoutCredentialsNotPersisted,
    automaticPushRestricted,manualFallback,noOtherTriggers,authorizedMainGate,noActionsHistoryLedger,credentialsNotInjected,singleLobbyOnlyPath,exactPlaywrightPin,oneDayRetention,noFeatureMarker,immutableActionPins,checkoutCredentialsNotPersisted};
}

function typeName(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function safeMediaType(headerValue) {
  const value = String(headerValue || '').split(';')[0].trim().toLowerCase();
  if (value === 'application/json' || value.endsWith('+json')) return 'json';
  if (value === 'application/javascript' || value === 'text/javascript' || value === 'application/ecmascript') return 'javascript';
  if (value === 'text/html') return 'html';
  if (value === 'text/css') return 'css';
  if (value.startsWith('image/')) return 'image';
  if (value.startsWith('font/')) return 'font';
  return 'other';
}

function costClass(value) {
  if (value === null) return 'null';
  if (typeof value === 'number') return value === 0 ? 'explicit_zero' : 'nonzero_number';
  if (typeof value === 'string') return value.length === 0 ? 'explicit_empty_string' : 'nonempty_string';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return typeName(value);
}

export function summarizeJsonShape(value) {
  const paths = new Set();
  let nodesVisited = 0;
  let pathSampleTruncated = false;

  function addMarker(entry) {
    if (!paths.has(entry) && paths.size < MAX_SHAPE_PATHS) paths.add(entry);
  }

  function addPath(entry) {
    if (paths.has(entry) || pathSampleTruncated) return;
    if (paths.size < MAX_SHAPE_PATHS - 2) paths.add(entry);
    else {
      pathSampleTruncated = true;
      paths.add(PATH_SAMPLE_TRUNCATION_MARKER);
    }
  }

  function visit(current, currentPath, depth) {
    if (pathSampleTruncated) return;
    if (nodesVisited >= MAX_SHAPE_NODES) {
      addMarker('$:node_sample_truncated');
      return;
    }
    nodesVisited += 1;

    if (depth < 0) {
      addPath(currentPath + ':depth_limited');
      return;
    }

    if (Array.isArray(current)) {
      addPath(currentPath + ':array');
      if (current.length === 0) addPath(currentPath + '[]:empty');
      else {
        const sampledItems = Math.min(current.length, MAX_ARRAY_ITEMS);
        for (let index = 0; index < sampledItems; index += 1) {
          if (pathSampleTruncated || nodesVisited >= MAX_SHAPE_NODES) break;
          visit(current[index], currentPath + '[]', depth - 1);
        }
        if (current.length > sampledItems) addPath(currentPath + '[]:sample_truncated_after_' + MAX_ARRAY_ITEMS);
        if (nodesVisited >= MAX_SHAPE_NODES) addMarker('$:node_sample_truncated');
      }
      return;
    }

    if (current !== null && typeof current === 'object') {
      let hasOwnProperties = false;
      for (const rawKey in current) {
        if (!Object.hasOwn(current, rawKey)) continue;
        hasOwnProperties = true;
        if (pathSampleTruncated) break;
        if (nodesVisited >= MAX_SHAPE_NODES) {
          addMarker('$:node_sample_truncated');
          break;
        }
        nodesVisited += 1;
        const child = current[rawKey];
        const key = SAFE_SCHEMA_KEYS.has(rawKey) ? rawKey : '*';
        const childPath = currentPath ? currentPath + '.' + key : key;
        addPath(childPath + ':' + typeName(child));
        if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(key)) addPath(childPath + ':class=' + costClass(child));
        if (child !== null && typeof child === 'object') visit(child, childPath, depth - 1);
      }
      if (!hasOwnProperties) addPath(currentPath + ':empty_object');
      return;
    }

    addPath(currentPath + ':' + typeName(current));
    if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(currentPath.split('.').at(-1) || '')) {
      addPath(currentPath + ':class=' + costClass(current));
    }
  }

  visit(value, '$', 6);
  return [...paths];
}
export function detectScriptSignals(source) {
  const text = String(source);
  return {
    stateEndpoint: /pvp_battle_state\.php/i.test(text),
    actionEndpoint: /pvp_battle_action\.php/i.test(text),
    logCursor: /\bsince_log_id\b/i.test(text),
    turnUserIdentity: /\bturn_user_id\b|\bturn\.user_id\b/i.test(text),
    partyLeaderFlag: /\bis_party_leader\b/i.test(text),
    teamControlPermission: /\bcan_toggle_auto\b/i.test(text),
    currentActorSkills: /\bme\.skills\b/i.test(text),
    costDescriptor: /\bcost\b/i.test(text),
    webSocketApi: /\bWebSocket\b/i.test(text),
    webTransportApi: /\bWebTransport\b/i.test(text),
    webRtcApi: /\bRTCPeerConnection\b|\bwebkitRTCPeerConnection\b/i.test(text),
    eventSourceApi: /\bEventSource\b/i.test(text),
    sendBeaconApi: /\bsendBeacon\b/i.test(text)
  };
}

function safeFailure(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

export function installReadOnlyPageTransportGuards() {
  if (globalThis.__VEYRA_READ_ONLY_TRANSPORT_GUARD__ === true) return;

  // These browser APIs can create network paths that Playwright's HTTP request
  // routing cannot reliably mediate (notably WebTransport and WebRTC/ICE).
  // Workers are disabled too, so page code cannot move those APIs off-thread.
  for (const apiName of [
    'WebTransport',
    'RTCPeerConnection',
    'webkitRTCPeerConnection',
    'mozRTCPeerConnection',
    'EventSource',
    'Worker',
    'SharedWorker'
  ]) {
    Object.defineProperty(globalThis, apiName, {
      configurable: false,
      enumerable: false,
      writable: false,
      value: undefined
    });
  }

  if (!globalThis.navigator) throw new Error('read_only_navigator_unavailable');
  const blockedSendBeacon = function veyraReadOnlySendBeaconBlocked() { return false; };
  Object.defineProperty(blockedSendBeacon, '__VEYRA_READ_ONLY_BLOCKED__', { value: true });
  Object.defineProperty(globalThis.navigator, 'sendBeacon', {
    configurable: false,
    enumerable: false,
    writable: false,
    value: blockedSendBeacon
  });

  Object.defineProperty(globalThis, '__VEYRA_READ_ONLY_TRANSPORT_GUARD__', {
    configurable: false,
    enumerable: false,
    writable: false,
    value: true
  });
}

export function isReadOnlyPageTransportGuardActive() {
  return globalThis.__VEYRA_READ_ONLY_TRANSPORT_GUARD__ === true &&
    typeof globalThis.WebTransport === 'undefined' &&
    typeof globalThis.RTCPeerConnection === 'undefined' &&
    typeof globalThis.webkitRTCPeerConnection === 'undefined' &&
    typeof globalThis.mozRTCPeerConnection === 'undefined' &&
    typeof globalThis.EventSource === 'undefined' &&
    typeof globalThis.Worker === 'undefined' &&
    typeof globalThis.SharedWorker === 'undefined' &&
    globalThis.navigator?.sendBeacon?.__VEYRA_READ_ONLY_BLOCKED__ === true;
}

async function createReadOnlyBrowserContext(browser, onWebSocketBlocked = () => {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  try {
    if (typeof context.addInitScript !== 'function') {
      throw safeFailure('page_transport_guard_unavailable');
    }
    try {
      await context.addInitScript(installReadOnlyPageTransportGuards);
    } catch {
      throw safeFailure('page_transport_guard_setup_failed');
    }

    if (typeof context.routeWebSocket !== 'function') {
      throw safeFailure('websocket_interception_unavailable');
    }

    // Do not call connectToServer(): routed sockets remain local mocks and
    // never reach the game server. This closes the connection before page
    // code can send a message over it.
    await context.routeWebSocket('**/*', async (websocket) => {
      onWebSocketBlocked();
      await websocket.close({ code: 1008, reason: 'blocked by read-only capture policy' });
    });
    return context;
  } catch (error) {
    await context.close().catch(() => {});
    if (error?.code) throw error;
    throw safeFailure('websocket_interception_setup_failed');
  }
}

function checkEnvironment() {
  if (!/^[0-9a-f]{40}$/i.test(process.env.GITHUB_SHA || '')) {
    throw safeFailure('missing_commit_identity');
  }
}

function summarizeBlocked(blocked) {
  const counts = new Map();
  for (const item of blocked) {
    const key = item.method + ' ' + item.reason;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()].map(([request, count]) => ({ request, count }));
}

async function writeReport(report, outputDir) {
  await fs.mkdir(outputDir, { recursive: true });
  const target = path.join(outputDir, 'phase1-readonly-capture.json');
  await fs.writeFile(target, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
}

async function runSelfTest() {
  assert.equal(canonicalPath('https://demonicscans.org/pvp.php?id=123&token=secret'),PVP_PATH);
  assert.equal(canonicalPath('https://attacker.example/pvp.php'),null);
  assert.equal(isBlockedMutationPath(ACTION_PATH),true);
  assert.equal(isBlockedMutationPath('/pvp.php',new URLSearchParams('action=join')),true);
  assert.equal(isBlockedMutationPath('/pvp.php',new URLSearchParams('tab=join')),true);
  assert.equal(isBlockedMutationPath('/pvp.php',new URLSearchParams('mode=join')),true);
  assert.equal(isBlockedMutationPath('/pvp.php',new URLSearchParams('unknown=1')),true);
  assert.equal(isBlockedMutationPath('/signin.php'),true);
  assert.equal(isBlockedMutationPath('/login.php'),true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'),true);
  assert.equal(isBlockedMutationPath('/assets/action-helper.js'),false);
  assert.equal(isBlockedMutationPath('/assets/app.js',new URLSearchParams('v=20261207')),false);
  assert.equal(isBlockedMutationPath('/assets/app.js',new URLSearchParams('unknown=1')),true);
  assert.equal(isBlockedMutationPath(STATE_PATH,new URLSearchParams('match_id=1&since_log_id=0&fresh=1')),false);
  assert.equal(isBlockedMutationPath(STATE_PATH,new URLSearchParams('operation=attack')),true);
  const workflowText=await fs.readFile(new URL('../../.github/workflows/phase1-readonly-client-capture.yml',import.meta.url),'utf8');
  const gate=validateWorkflowGate(workflowText);assert.equal(gate.allow,true);
  for(const key of ['automaticPushRestricted','manualFallback','noOtherTriggers','authorizedMainGate','noActionsHistoryLedger','credentialsNotInjected','singleLobbyOnlyPath','exactPlaywrightPin','oneDayRetention','noFeatureMarker','immutableActionPins','checkoutCredentialsNotPersisted'])assert.equal(gate[key],true);
  const userSecret=workflowText.replace('          VEYRA_CAPTURE_DIR:','          DEMONICSCANS_LOGIN_USER: ${{ secrets.DEMONICSCANS_LOGIN_USER }}\n          VEYRA_CAPTURE_DIR:');
  assert.equal(validateWorkflowGate(userSecret).allow,false);
  const passwordSecret=workflowText.replace('          VEYRA_CAPTURE_DIR:','          DEMONICSCANS_LOGIN_PASSWORD: ${{ secrets.DEMONICSCANS_LOGIN_PASSWORD }}\n          VEYRA_CAPTURE_DIR:');
  assert.equal(validateWorkflowGate(passwordSecret).allow,false);
  const genericSecret=workflowText.replace('          VEYRA_CAPTURE_DIR:','          UNREVIEWED_CAPTURE_TOKEN: ${{ secrets.UNREVIEWED_CAPTURE_TOKEN }}\\n          VEYRA_CAPTURE_DIR:');
  assert.equal(validateWorkflowGate(genericSecret).allow,false);
  const blankSeparatedDispatchInput=workflowText.replace(
    '  workflow_dispatch:\\n\\npermissions:',
    '  workflow_dispatch:\\n\\n    inputs:\\n      diagnostic_label:\\n        required: false\\n\\npermissions:'
  );
  assert.equal(validateWorkflowGate(blankSeparatedDispatchInput).allow,false);
  assert.equal(validateWorkflowGate(workflowText.replace('  workflow_dispatch:','  workflow_dispatch:\n    inputs:\n      capture_mode: pre_auth_lobby_probe')).allow,false);
  assert.equal(validateWorkflowGate(workflowText.replace('          VEYRA_CAPTURE_DIR:','          VEYRA_CAPTURE_BATTLE_PAGE: true\n          VEYRA_CAPTURE_DIR:')).allow,false);
  const owner={eventName:'workflow_dispatch',actor:'AEG-1',triggeringActor:'AEG-1',ref:'refs/heads/main',runAttempt:1};
  assert.equal(isAuthorizedCaptureContext(owner),true);assert.equal(isAuthorizedCaptureContext({...owner,eventName:'push'}),true);
  for(const actor of COLLABORATOR_CAPTURE_ACTORS){const a={...owner,actor,triggeringActor:actor};assert.equal(isAuthorizedCaptureContext(a),true);assert.equal(isAuthorizedCaptureContext({...a,eventName:'push'}),true);assert.equal(isAuthorizedCaptureContext({...a,runAttempt:2}),false);assert.equal(isAuthorizedCaptureContext({...a,triggeringActor:'AEG-1'}),false);}
  assert.equal(isAuthorizedCaptureContext({...owner,actor:'unknown',triggeringActor:'unknown'}),false);
  assert.equal(isAuthorizedCaptureContext({...owner,ref:'refs/heads/work/unreviewed'}),false);
  assert.equal(isAuthorizedCaptureContext({...owner,eventName:'pull_request'}),false);
  assert.equal(isAuthorizedCaptureContext({...owner,runAttempt:2}),false);
  assert.equal(isAuthorizedCaptureContext({...owner,triggeringActor:'dusk-wolf'}),false);
  assert.equal(classifyRequestPolicy({origin:ORIGIN,method:'GET',pathname:PVP_PATH,searchParams:new URLSearchParams(),isNavigationRequest:true}).allow,true);
  assert.equal(classifyRequestPolicy({origin:ORIGIN,method:'GET',pathname:STATE_PATH,searchParams:new URLSearchParams('match_id=1&since_log_id=0&fresh=1')}).allow,true,
    'state endpoint remains readable as a subresource');
  assert.equal(classifyRequestPolicy({origin:ORIGIN,method:'GET',pathname:STATE_PATH,searchParams:new URLSearchParams('match_id=1&since_log_id=0&fresh=1'),isNavigationRequest:true}).allow,false,
    'state endpoint cannot become a top-level page navigation');
  assert.equal(classifyRequestPolicy({origin:ORIGIN,method:'GET',pathname:'/assets/app.js',searchParams:new URLSearchParams(),isNavigationRequest:true}).allow,false,
    'static assets cannot become top-level page navigations');
  assert.equal(classifyRequestPolicy({origin:ORIGIN,method:'HEAD',pathname:PVP_PATH,searchParams:new URLSearchParams(),isNavigationRequest:true}).allow,false,
    'the lobby navigation must use GET');
  for(const method of ['POST','PUT','PATCH','DELETE','OPTIONS'])assert.equal(classifyRequestPolicy({origin:ORIGIN,method,pathname:PVP_PATH,searchParams:new URLSearchParams()}).allow,false);
  assert.equal(classifyRequestPolicy({origin:ORIGIN,method:'GET',pathname:SIGN_IN_PATH,searchParams:new URLSearchParams()}).allow,false);
  assert.equal(classifyRequestPolicy({origin:'https://attacker.example',method:'GET',pathname:PVP_PATH,searchParams:new URLSearchParams()}).allow,false);
  const signIn=redirectTargetDecision(ORIGIN+PVP_PATH,302,'/signin.php?challenge=private','GET');assert.equal(signIn.allow,false);assert.equal(signIn.reason,'sign_in_redirect_blocked');
  assert.equal(redirectTargetDecision(ORIGIN+PVP_PATH,302,'https://attacker.example/collect','GET').allow,false);
  assert.equal(redirectTargetDecision(ORIGIN+PVP_PATH,302,'/pvp.php?mode=joinGame','GET').allow,false);
  let followCount=0;const stopped=await followRedirectsWithPolicy(ORIGIN+PVP_PATH,'GET',async()=>{followCount++;return {status:()=>302,headers:()=>({location:'/signin.php?token=private'})};});
  assert.equal(followCount,1);assert.equal(stopped.allow,false);assert.equal(stopped.reason,'sign_in_redirect_blocked');
  let lobbyCount=0;const receipt=await inspectLobbyNavigationWithoutRedirects(ORIGIN+PVP_PATH,async()=>{lobbyCount++;return {status:()=>302,headers:()=>({'content-type':'text/html; charset=utf-8',location:'/signin.php?challenge=must-not-be-retained'})};});
  assert.equal(lobbyCount,1);assert.equal(receipt.allow,true);assert.equal(receipt.summary.requestedPageKind,'pvp_lobby');assert.equal(receipt.summary.httpStatus,302);
  assert.equal(receipt.summary.httpStatusClass,'3xx');assert.equal(receipt.summary.redirectedToSignIn,true);assert.equal(receipt.summary.redirectTargetCategory,'sign_in');
  assert.equal(receipt.summary.redirectTargetSameOrigin,true);assert.equal(JSON.stringify(receipt.summary).includes('must-not-be-retained'),false);
  assert.equal(JSON.stringify(receipt.summary).includes('/signin.php'),false);
  const battle=await inspectLobbyNavigationWithoutRedirects(ORIGIN+'/pvp_battle.php',async()=>{throw new Error('must not fetch battle');});
  assert.equal(battle.allow,false);assert.equal(battle.reason,'non_lobby_navigation');
  assert.equal((await inspectLobbyNavigationWithoutRedirects(ORIGIN+STATE_PATH,async()=>{throw new Error('state is not navigation');})).allow,false);
  assert.equal(isSuccessfulNavigationOutcome({finalUrl:ORIGIN+PVP_PATH,status:200},PVP_PATH),true);
  assert.equal(isSuccessfulNavigationOutcome({finalUrl:ORIGIN+PVP_PATH,status:403},PVP_PATH),false);
  assert.equal(isSuccessfulNavigationOutcome({finalUrl:ORIGIN+SIGN_IN_PATH,status:200},PVP_PATH),false);
  const shape=summarizeJsonShape({me:{skills:[{id:'private-id',name:'private-name',cost:0}]},viewer:{is_party_leader:true},state:{current_turn:{user_id:'private-user'}}});
  const encoded=JSON.stringify(shape);assert.equal(encoded.includes('private-id'),false);assert.equal(encoded.includes('private-name'),false);assert.equal(encoded.includes('private-user'),false);assert.equal(encoded.includes('is_party_leader'),true);
  assert.equal(costClass(0),'explicit_zero');assert.equal(costClass(null),'null');assert.equal(costClass(''),'explicit_empty_string');assert.equal(costClass(false),'false');
  const signals=detectScriptSignals('fetch("pvp_battle_state.php"); since_log_id; is_party_leader; can_toggle_auto; me.skills; cost; new WebSocket("/x"); new WebTransport("/x"); new RTCPeerConnection(); new EventSource("/x"); navigator.sendBeacon("/x","p")');
  assert.equal(signals.stateEndpoint,true);assert.equal(signals.actionEndpoint,false);assert.equal(signals.logCursor,true);assert.equal(signals.partyLeaderFlag,true);assert.equal(signals.teamControlPermission,true);
  assert.equal(signals.currentActorSkills,true);assert.equal(signals.costDescriptor,true);assert.equal(signals.webSocketApi,true);assert.equal(signals.webTransportApi,true);assert.equal(signals.webRtcApi,true);assert.equal(signals.eventSourceApi,true);assert.equal(signals.sendBeaconApi,true);
  let unavailable = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        addInitScript: async () => {},
        close: async () => { unavailable = true; }
      })
    }),
    error => error?.code === 'websocket_interception_unavailable'
  );
  assert.equal(unavailable, true);

  let setupFailed = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        addInitScript: async () => { throw new Error('private detail'); },
        routeWebSocket: async () => {},
        close: async () => { setupFailed = true; }
      })
    }),
    error => error?.code === 'page_transport_guard_setup_failed'
  );
  assert.equal(setupFailed, true);
  process.stdout.write('Phase 1 lobby-only capture safety contract tests passed\n');
}

async function runPreAuthLobbyProbe() {
  checkEnvironment();

  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.env.RUNNER_TEMP || '/tmp', 'veyra-phase1-capture');
  const pageTargets = [{ kind: 'pvp_lobby', path: PVP_PATH }];

  const report = {
    schema: 'veyra.phase1.readonly_capture.v2',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'owner_approved_read_only_lobby_first_capture',
    captureMode: 'lobby_first_no_authentication',
    origin: ORIGIN,
    captureStatus: 'not_started',
    authentication: {
      attempted: false,
      succeeded: false,
      reason: 'not_attempted_lobby_first_mode'
    },
    pages: [],
    scripts: [],
    stateResponses: [],
    blockedNonReadRequests: [],
    securitySummary: null,
    retainedData: {
      pageHtml: false,
      inlineScriptBodies: false,
      responseBodies: false,
      cookies: false,
      authorizationHeaders: false,
      csrfValues: false,
      requestBodies: false,
      rawHar: false,
      screenshots: false,
      sourceExcerpts: false,
      externalAssetPaths: false,
      accountOrMatchIdentifiers: false
    }
  };

  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    throw safeFailure('playwright_dependency_unavailable');
  }

  const browser = await chromium.launch({ headless: true });
  let context = null;
  try {
    const blocked = [];
    const requestTrace = {
      requestsObserved: 0,
      signInRequestsBlocked: 0,
      signInRedirectsBlocked: 0,
      writeRequestsBlocked: 0,
      policyDenied: 0,
      crossOriginDenied: 0,
      crossOriginRedirectsDenied: 0,
      mutationOrUnknownDenied: 0,
      redirectsInspected: 0,
      redirectsDenied: 0
    };
    const responseTasks = [];
    let webSocketConnectionsBlocked = 0;
    const navigationOutcomes = new Map();
    const scriptResponses = [];
    const stateResponses = [];

    context = await createReadOnlyBrowserContext(browser, () => {
      webSocketConnectionsBlocked += 1;
    });
    const page = await context.newPage();
    await page.evaluate(installReadOnlyPageTransportGuards);
    if (!await page.evaluate(isReadOnlyPageTransportGuardActive)) {
      throw safeFailure('page_transport_guard_not_active');
    }

    await context.route('**/*', async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());
      const method = request.method().toUpperCase();
      requestTrace.requestsObserved += 1;

      // Never request the sign-in endpoint. This also blocks client-side meta
      // refresh/navigation attempts after a lobby page has loaded.
      if (requestUrl.origin === ORIGIN && [SIGN_IN_PATH, '/login.php'].includes(requestUrl.pathname)) {
        requestTrace.signInRequestsBlocked += 1;
        if (method !== 'GET' && method !== 'HEAD') requestTrace.writeRequestsBlocked += 1;
        blocked.push({ method, reason: 'sign_in_route_blocked' });
        if (request.isNavigationRequest()) {
          navigationOutcomes.set(request.url(), {
            requestedPageKind: 'sign_in',
            httpStatus: null,
            httpStatusClass: 'blocked',
            contentTypeCategory: 'unknown',
            redirectPresent: false,
            redirectTargetCategory: null,
            redirectTargetSameOrigin: null,
            redirectTargetSecure: null,
            httpSuccess: false,
            finalPageKind: 'sign_in',
            redirectedToSignIn: true
          });
        }
        await route.fulfill({ status: 204, contentType: 'text/plain', body: '' }).catch(() => route.abort());
        return;
      }

      // Inspect page navigations with redirects disabled. If the server returns
      // a redirect/non-2xx response, render only an inert local stub so Chromium
      // cannot follow the sign-in Location or execute an access-denied document.
      if (
        requestUrl.origin === ORIGIN &&
        method === 'GET' &&
        request.isNavigationRequest() &&
        requestUrl.pathname === PVP_PATH
      ) {
        try {
          const inspected = await inspectLobbyNavigationWithoutRedirects(
            request.url(),
            async () => route.fetch({ maxRedirects: 0, timeout: 20000 })
          );
          if (!inspected.allow) {
            requestTrace.policyDenied += 1;
            blocked.push({ method, reason: inspected.reason });
            navigationOutcomes.set(request.url(), null);
            await route.fulfill({ status: 204, contentType: 'text/plain', body: '' }).catch(() => route.abort());
            return;
          }
          navigationOutcomes.set(request.url(), inspected.summary);
          if (inspected.summary.redirectPresent) {
            requestTrace.redirectsInspected += 1;
            requestTrace.redirectsDenied += 1;
            if (inspected.summary.redirectTargetCategory === 'sign_in' ||
                inspected.summary.redirectTargetCategory === 'login') {
              requestTrace.signInRedirectsBlocked += 1;
            }
          }
          if (inspected.summary.httpSuccess) {
            await route.fulfill({ response: inspected.response });
          } else {
            blocked.push({ method, reason: inspected.summary.redirectedToSignIn
              ? 'sign_in_redirect_blocked'
              : 'lobby_navigation_not_successful' });
            await route.fulfill({
              status: 200,
              contentType: 'text/html; charset=utf-8',
              body: '<!doctype html><html><head></head><body></body></html>'
            });
          }
        } catch {
          navigationOutcomes.set(request.url(), {
            requestedPageKind: 'pvp_lobby',
            httpStatus: null,
            httpStatusClass: 'unknown',
            contentTypeCategory: 'unknown',
            redirectPresent: false,
            redirectTargetCategory: null,
            redirectTargetSameOrigin: null,
            redirectTargetSecure: null,
            httpSuccess: false,
            finalPageKind: 'other',
            redirectedToSignIn: false
          });
          blocked.push({ method, reason: 'lobby_navigation_fetch_failed' });
          await route.fulfill({
            status: 200,
            contentType: 'text/html; charset=utf-8',
            body: '<!doctype html><html><head></head><body></body></html>'
          }).catch(() => route.abort());
        }
        return;
      }

      const decision = classifyRequestPolicy({
        origin: requestUrl.origin,
        method,
        pathname: requestUrl.pathname,
        searchParams: requestUrl.searchParams,
        isNavigationRequest: request.isNavigationRequest()
      });

      if (!decision.allow) {
        requestTrace.policyDenied += 1;
        if (method !== 'GET' && method !== 'HEAD') requestTrace.writeRequestsBlocked += 1;
        if (decision.reason === 'cross_origin') requestTrace.crossOriginDenied += 1;
        if (decision.reason === 'mutation_route_or_query') requestTrace.mutationOrUnknownDenied += 1;
        blocked.push({ method, reason: decision.reason });
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'blocked by read-only capture policy' }).catch(() => route.abort());
        return;
      }

      let chain;
      try {
        chain = await followRedirectsWithPolicy(
          request.url(),
          method,
          async (targetUrl, targetMethod, firstHop) => {
            const options = {
              maxRedirects: 0,
              timeout: 20000
            };
            if (!firstHop) {
              options.url = targetUrl;
              options.method = targetMethod;
              if (targetMethod === 'GET' || targetMethod === 'HEAD') {
                options.postData = Buffer.alloc(0);
                const headers = { ...request.headers() };
                delete headers['content-length'];
                delete headers['content-type'];
                delete headers['transfer-encoding'];
                delete headers['cookie'];
                options.headers = headers;
              }
            }
            return route.fetch(options);
          },
          {}
        );
      } catch {
        blocked.push({ method, reason: 'upstream_request_failed' });
        await route.fulfill({ status: 502, contentType: 'text/plain', body: 'read-only upstream request failed' }).catch(() => route.abort());
        return;
      }

      requestTrace.redirectsInspected += chain.redirectsInspected;
      if (!chain.allow) {
        requestTrace.redirectsDenied += 1;
        if (chain.reason === 'cross_origin_redirect') requestTrace.crossOriginRedirectsDenied += 1;
        if (chain.reason === 'sign_in_redirect_blocked') requestTrace.signInRedirectsBlocked += 1;
        blocked.push({ method, reason: chain.reason });
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'redirect blocked by read-only capture policy' }).catch(() => route.abort());
        return;
      }

      await route.fulfill({ response: chain.response });
    });

    page.on('response', (response) => {
      const task = (async () => {
        const url = new URL(response.url());
        if (url.origin !== ORIGIN || response.request().method().toUpperCase() !== 'GET') return;

        const pathname = canonicalPath(url.toString());
        if (!pathname) return;

        if (pathname === STATE_PATH) {
          let parsed;
          try {
            parsed = await response.json();
          } catch {
            stateResponses.push({
              method: 'GET',
              status: response.status(),
              contentType: safeMediaType(response.headers()['content-type']),
              parseableJson: false
            });
            return;
          }

          stateResponses.push({
            method: 'GET',
            status: response.status(),
            contentType: safeMediaType(response.headers()['content-type']),
            parseableJson: true,
            shape: summarizeJsonShape(parsed)
          });
          return;
        }

        if (!/\.m?js$/i.test(pathname)) return;
        const contentType = safeMediaType(response.headers()['content-type']);
        if (!/(?:javascript|ecmascript)/i.test(contentType)) return;

        const body = await response.body();
        const index = scriptResponses.length + 1;
        if (body.length > MAX_SCRIPT_BYTES || scriptResponses.length >= MAX_SCRIPT_ASSETS) {
          scriptResponses.push({ index, omitted: 'size_or_count_limit' });
          return;
        }

        scriptResponses.push({
          index,
          contentType,
          bytes: body.length,
          sha256: sha256(body),
          signals: detectScriptSignals(body.toString('utf8'))
        });
      })().catch(() => {
        // Keep no URL, body, error text or response details from a failed inspection.
      });
      responseTasks.push(task);
    });

    for (const target of pageTargets) {
      let navigationSucceeded = false;
      try {
        await page.goto(ORIGIN + target.path, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForTimeout(800);
        navigationSucceeded = true;
      } catch {
        // Keep a sanitized status only; never retain the original error or URL.
      }
      if (!await page.evaluate(isReadOnlyPageTransportGuardActive)) {
        throw safeFailure('page_transport_guard_not_active');
      }

      const outcome = navigationOutcomes.get(ORIGIN + target.path) || null;
      const httpSuccess = navigationSucceeded && outcome?.httpSuccess === true;
      const finalPageKind = outcome?.finalPageKind || 'other';
      const redirectedToSignIn = outcome?.redirectedToSignIn === true ||
        requestTrace.signInRequestsBlocked > 0 ||
        requestTrace.signInRedirectsBlocked > 0;
      report.pages.push({
        kind: target.kind,
        attempted: true,
        reached: httpSuccess,
        httpSuccess,
        finalPageKind,
        redirectedToSignIn,
        responseStatus: outcome?.httpStatus ?? null,
        responseStatusClass: outcome?.httpStatusClass || 'unknown',
        contentTypeCategory: outcome?.contentTypeCategory || 'unknown',
        redirectPresent: outcome?.redirectPresent === true,
        redirectTargetCategory: outcome?.redirectTargetCategory || null,
        redirectTargetSameOrigin: outcome?.redirectTargetSameOrigin ?? null,
        redirectTargetSecure: outcome?.redirectTargetSecure ?? null,
        navigationError: navigationSucceeded ? null : 'navigation_failed'
      });
    }

    await Promise.allSettled(responseTasks);
    report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
    report.stateResponses = stateResponses.slice(0, 20);
    report.blockedNonReadRequests = summarizeBlocked(blocked);
    const lobbyPage = report.pages.find(item => item.kind === 'pvp_lobby');
    const signInBlocked = requestTrace.signInRequestsBlocked > 0 ||
      requestTrace.signInRedirectsBlocked > 0 ||
      lobbyPage?.redirectedToSignIn === true;
    report.captureStatus = lobbyPage?.httpSuccess === true
      ? (signInBlocked ? 'lobby_reached_sign_in_redirect_blocked' : 'lobby_reached')
      : (signInBlocked ? 'sign_in_redirect_blocked' : 'lobby_not_reached');
    report.securitySummary = {
      requestsObserved: requestTrace.requestsObserved,
      signInRequestsBlocked: requestTrace.signInRequestsBlocked,
      signInRedirectsBlocked: requestTrace.signInRedirectsBlocked,
      writeRequestsBlocked: requestTrace.writeRequestsBlocked,
      allWriteRequestsBlocked: true,
      policyDeniedRequests: requestTrace.policyDenied,
      crossOriginRequestsDenied: requestTrace.crossOriginDenied,
      crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
      webSocketConnectionsBlocked,
      pageNonHttpTransportApisDisabled: true,
      mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
      redirectsInspected: requestTrace.redirectsInspected,
      redirectsDenied: requestTrace.redirectsDenied,
      blockedRequestCount: blocked.length,
    };

    await writeReport(report, outputDir);
  } finally {
    if (context) await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

async function runCapture() {
  return runPreAuthLobbyProbe();
}
const directExecution = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (directExecution) {
  const mode = process.argv[2];
  const task = mode === '--self-test' ? runSelfTest() : runCapture();
  task.catch((error) => {
    const code = /^[a-z0-9_]+$/.test(error?.code || '') ? error.code : 'capture_failed';
    process.stderr.write('Phase 1 read-only capture failed: ' + code + '\n');
    if (mode === '--self-test') {
      if (error?.code === 'ERR_ASSERTION') {
        process.stderr.write('Self-test assertion: ' + String(error.message || '').replace(/\s+/g, ' ').slice(0, 240) + '\n');
      } else {
        const knownTypes = new Set(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TimeoutError']);
        const errorType = knownTypes.has(error?.name) ? error.name : 'OtherError';
        process.stderr.write('Self-test failure type: ' + errorType + '\n');
      }
      const frames = String(error?.stack || '').split('\n').slice(1, 8).map((line) => {
        const match = line.match(/(?:^|\()([^()\s]*readonly-game-client-capture\.mjs):(\d+):(\d+)\)?$/);
        return match ? 'readonly-game-client-capture.mjs:' + match[2] : null;
      }).filter(Boolean).slice(0, 3);
      if (frames.length) process.stderr.write('Self-test source frames: ' + frames.join(', ') + '\n');
    }
    process.exitCode = 1;
  });
}
