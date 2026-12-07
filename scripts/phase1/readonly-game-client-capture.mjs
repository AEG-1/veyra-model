#!/usr/bin/env node
'use strict';

/*
 * Plan 07 Phase 1 read-only capture.
 *
 * The only permitted write is one same-origin navigation POST to the sign-in
 * form. Everything else must be GET/HEAD, same-origin, and free of mutation
 * path/query markers. Battle-page navigation is opt-in and defaults off.
 *
 * The report contains only allowlisted JSON property names/types, coarse cost
 * categories, static script hashes and boolean source indicators. It never
 * retains values, unknown property names, source excerpts, URLs, HTML, inline
 * scripts, cookies, headers, request bodies, raw responses, HAR or screenshots.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ORIGIN = 'https://demonicscans.org';
const SIGN_IN_PATH = '/signin.php';
const PVP_PATH = '/pvp.php';
const BATTLE_PATH = '/pvp_battle.php';
const ACTION_PATH = '/pvp_battle_action.php';
const STATE_PATH = '/pvp_battle_state.php';
const READ_ENDPOINT_QUERY_KEYS = new Map([
  [SIGN_IN_PATH, new Set()],
  ['/login.php', new Set()],
  ['/game_dash.php', new Set()],
  [PVP_PATH, new Set(['id', 'match_id', 'ladder', 'mode', 'tab'])],
  [BATTLE_PATH, new Set(['id', 'match_id', 'mode'])],
  [STATE_PATH, new Set(['match_id', 'since_log_id', 'fresh'])]
]);
const STATIC_ASSET_QUERY_KEYS = new Set(['v', 'ver', 'version', 'hash']);
const IDENTITY_INPUT_SELECTOR = 'input[type="email"], input[name="email"], input[name="username"], input[type="text"]';
const PASSWORD_INPUT_SELECTOR = 'input[type="password"]';
const SUBMIT_CONTROL_SELECTOR = 'button[type="submit"], input[type="submit"]';
const MAX_REDIRECT_HOPS = 5;
const STATIC_ASSET_PATH = /\.(?:js|mjs|css|png|jpe?g|gif|svg|webp|woff2?|ttf|ico|map)$/i;
const MUTATING_PATH = /(?:action|submit|attack|skill|auto.?play|queue|join|create|start|leave|cancel|toggle|challenge|invite|purchase|buy|equip|upgrade|delete|claim|accept|decline|execute|perform)/i;
const MUTATION_TERM = /(?:action|submit|attack|skill|auto.?play|queue|join|create|start|leave|cancel|toggle|challenge|invite|purchase|buy|equip|upgrade|delete|claim|accept|decline|execute|perform)/i;
const MAX_SCRIPT_BYTES = 5 * 1024 * 1024;
const MAX_SCRIPT_ASSETS = 60;
const MAX_SHAPE_PATHS = 500;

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
  authPostPath,
  authPostConsumed,
  isNavigationRequest,
  allowedOrigin = ORIGIN
}) {
  const normalizedMethod = String(method || '').toUpperCase();
  if (origin !== allowedOrigin) return { allow: false, reason: 'cross_origin' };
  if (isBlockedMutationPath(pathname, searchParams)) {
    return { allow: false, reason: 'mutation_route_or_query' };
  }
  if (normalizedMethod === 'GET' || normalizedMethod === 'HEAD') {
    return { allow: true, consumeAuthPost: false, reason: 'read_only_method' };
  }
  if (
    normalizedMethod === 'POST' &&
    typeof authPostPath === 'string' &&
    pathname === authPostPath &&
    authPostConsumed !== true &&
    isNavigationRequest === true
  ) {
    return { allow: true, consumeAuthPost: true, reason: 'single_sign_in_post' };
  }
  return { allow: false, reason: 'non_read_method' };
}

export function validateSignInFormCandidates(candidates) {
  if (!Array.isArray(candidates) || candidates.length !== 1) {
    return { allow: false, reason: 'ambiguous_sign_in_form' };
  }
  const candidate = candidates[0];
  if (candidate.passwordCount !== 1) return { allow: false, reason: 'ambiguous_password_field' };
  if (candidate.identityCount !== 1) return { allow: false, reason: 'ambiguous_identity_field' };
  if (candidate.submitCount > 1) return { allow: false, reason: 'ambiguous_submit_control' };
  if (String(candidate.method || '').toUpperCase() !== 'POST') {
    return { allow: false, reason: 'sign_in_form_not_post' };
  }
  return { allow: true, reason: 'unique_sign_in_form' };
}

export function redirectTargetDecision(currentUrl, status, location, method, authPostPath, allowBattlePage = false, allowedOrigin = ORIGIN) {
  if (![301, 302, 303, 307, 308].includes(status) || typeof location !== 'string' || !location) {
    return { allow: false, reason: 'unsupported_redirect' };
  }

  let target;
  try {
    target = new URL(location, currentUrl);
  } catch {
    return { allow: false, reason: 'invalid_redirect_target' };
  }

  if (target.origin !== allowedOrigin) {
    return { allow: false, reason: 'cross_origin_redirect' };
  }
  if (target.pathname === BATTLE_PATH && allowBattlePage !== true) {
    return { allow: false, reason: 'battle_page_opt_in_required' };
  }

  let nextMethod = String(method || '').toUpperCase();
  if (status === 303 && nextMethod !== 'HEAD') nextMethod = 'GET';
  if ((status === 301 || status === 302) && nextMethod === 'POST') nextMethod = 'GET';

  const decision = classifyRequestPolicy({
    origin: target.origin,
    method: nextMethod,
    pathname: target.pathname,
    searchParams: target.searchParams,
    authPostPath,
    authPostConsumed: true,
    isNavigationRequest: false,
    allowedOrigin
  });
  if (!decision.allow) return { allow: false, reason: 'redirect_target_denied' };
  if (nextMethod !== 'GET' && nextMethod !== 'HEAD') {
    return { allow: false, reason: 'redirect_write_denied' };
  }

  return { allow: true, url: target, method: nextMethod };
}

export async function followRedirectsWithPolicy(initialUrl, initialMethod, authPostPath, fetchOnce, { allowBattlePage = false, allowedOrigin = ORIGIN } = {}) {
  let currentUrl = new URL(initialUrl);
  let currentMethod = String(initialMethod || '').toUpperCase();
  let redirectsInspected = 0;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    if (currentUrl.origin === allowedOrigin && currentUrl.pathname === BATTLE_PATH && allowBattlePage !== true) {
      return { allow: false, response: null, redirectsInspected, reason: 'battle_page_opt_in_required' };
    }
    const response = await fetchOnce(currentUrl.href, currentMethod, hop === 0);
    const status = response.status();
    const location = response.headers().location;

    if (status < 300 || status > 399 || !location) {
      return { allow: true, response, redirectsInspected, finalUrl: currentUrl.href, finalMethod: currentMethod, reason: 'final_response' };
    }

    redirectsInspected += 1;
    const next = redirectTargetDecision(currentUrl.href, status, location, currentMethod, authPostPath, allowBattlePage, allowedOrigin);
    if (!next.allow) {
      return { allow: false, response: null, redirectsInspected, reason: next.reason };
    }

    currentUrl = next.url;
    currentMethod = next.method;
  }

  return { allow: false, response: null, redirectsInspected, reason: 'redirect_limit_exceeded' };
}

export function isSuccessfulNavigationOutcome(outcome, expectedPath) {
  if (!outcome || !Number.isInteger(outcome.status) || outcome.status < 200 || outcome.status >= 300) return false;
  return canonicalPath(outcome.finalUrl) === expectedPath;
}

const COLLABORATOR_CAPTURE_ACTORS = Object.freeze([
  'WerewuIf',
  'replithater',
  'dusk-wolf'
]);

export function isAuthorizedCaptureContext({
  eventName,
  actor,
  triggeringActor,
  ref,
  runAttempt = 1,
  priorDelegatedCaptureRuns = 0,
  captureBattlePage
} = {}) {
  if (eventName !== 'workflow_dispatch' || ref !== 'refs/heads/main') return false;

  // Preserve the existing owner dispatch/rerun path.
  if (actor === 'AEG-1' && triggeringActor === 'AEG-1') return true;

  // Collaborators may initiate exactly one fresh run. A collaborator cannot
  // inherit an owner run by rerunning it, rerun their own run, or re-dispatch
  // after the shared one-time delegation has been consumed.
  return COLLABORATOR_CAPTURE_ACTORS.includes(actor) &&
    triggeringActor === actor &&
    runAttempt === 1 &&
    priorDelegatedCaptureRuns === 0 &&
    captureBattlePage === false;
}

export function isSingleUseDelegationAvailable({ actor, currentRunId, runsByActor } = {}) {
  if (!COLLABORATOR_CAPTURE_ACTORS.includes(actor) || currentRunId == null || !runsByActor) {
    return false;
  }

  for (const collaborator of COLLABORATOR_CAPTURE_ACTORS) {
    const history = runsByActor[collaborator];
    if (
      !history ||
      !Number.isInteger(history.total_count) ||
      !Array.isArray(history.workflow_runs)
    ) {
      return false;
    }

    if (collaborator !== actor) {
      if (history.total_count !== 0 || history.workflow_runs.length !== 0) return false;
      continue;
    }

    if (history.total_count !== 1 || history.workflow_runs.length !== 1) return false;
    const [run] = history.workflow_runs;
    if (
      String(run?.id) !== String(currentRunId) ||
      run?.actor?.login !== actor ||
      run?.event !== 'workflow_dispatch' ||
      run?.head_branch !== 'main'
    ) {
      return false;
    }
  }

  return true;
}

export async function verifySingleUseDelegation() {
  const token = process.env.VEYRA_GITHUB_TOKEN;
  const repository = process.env.GITHUB_REPOSITORY;
  const apiBase = process.env.GITHUB_API_URL;
  const actor = process.env.GITHUB_ACTOR;
  const triggeringActor = process.env.VEYRA_TRIGGERING_ACTOR;
  const captureBattlePage = process.env.VEYRA_CAPTURE_BATTLE_PAGE === 'false' ? false : true;
  const currentRunId = process.env.GITHUB_RUN_ID;
  const runAttempt = Number(process.env.GITHUB_RUN_ATTEMPT);
  const eventName = process.env.GITHUB_EVENT_NAME;
  const ref = process.env.GITHUB_REF;

  if (
    !token ||
    repository !== 'AEG-1/veyra-model' ||
    apiBase !== 'https://api.github.com' ||
    !COLLABORATOR_CAPTURE_ACTORS.includes(actor) ||
    !currentRunId ||
    !Number.isInteger(runAttempt) ||
    !isAuthorizedCaptureContext({
      eventName,
      actor,
      triggeringActor,
      ref,
      runAttempt,
      captureBattlePage
    })
  ) {
    throw safeFailure('capture_delegation_context_invalid');
  }

  const endpoint = new URL(
    '/repos/' + repository + '/actions/workflows/phase1-readonly-client-capture.yml/runs',
    apiBase
  );
  const runsByActor = {};

  for (const collaborator of COLLABORATOR_CAPTURE_ACTORS) {
    const url = new URL(endpoint);
    url.searchParams.set('actor', collaborator);
    url.searchParams.set('event', 'workflow_dispatch');
    url.searchParams.set('branch', 'main');
    url.searchParams.set('per_page', '1');

    let response;
    try {
      response = await fetch(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + token,
          'X-GitHub-Api-Version': '2022-11-28'
        }
      });
    } catch {
      throw safeFailure('delegation_history_unavailable');
    }

    if (!response.ok) throw safeFailure('delegation_history_unavailable');

    try {
      runsByActor[collaborator] = await response.json();
    } catch {
      throw safeFailure('delegation_history_unavailable');
    }
  }

  if (!isSingleUseDelegationAvailable({ actor, currentRunId, runsByActor })) {
    throw safeFailure('one_time_delegation_already_used_or_unverifiable');
  }

  process.stdout.write('One-time Phase 1 collaborator delegation verified as unused\n');
}

export function validateWorkflowGate(workflowText) {
  const text = String(workflowText);
  const dispatchOnly = /^on:\s*\n\s+workflow_dispatch:/m.test(text) &&
    !/^\s{2}(?:push|pull_request):/m.test(text);
  const captureJobGate = text.match(/^\\s{4}if:\\s*.+$/m)?.[0] || '';
  const authorizedMainGate = /if:\\s*github\\.event_name == 'workflow_dispatch' && github\\.ref == 'refs\\/heads\\/main' && \\(\\(github\\.actor == 'AEG-1' && github\\.triggering_actor == 'AEG-1'\\) \\|\\| \\(\\(github\\.actor == 'WerewuIf' \\|\\| github\\.actor == 'replithater' \\|\\| github\\.actor == 'dusk-wolf'\\) && github\\.triggering_actor == github\\.actor && github\\.run_attempt == 1\\)\\)/m.test(captureJobGate) && captureJobGate.includes('inputs.capture_battle_page != true');
  const oneTimeDelegationCheck =
    text.includes('node scripts/phase1/readonly-game-client-capture.mjs --check-one-time-delegation') &&
    text.includes('VEYRA_GITHUB_TOKEN: ' + '$' + '{{ github.token }}') &&
    text.includes('VEYRA_TRIGGERING_ACTOR: ' + '$' + '{{ github.triggering_actor }}') &&
    text.includes('VEYRA_CAPTURE_BATTLE_PAGE: ' + '$' + '{{ inputs.capture_battle_page }}') &&
    text.includes('inputs.capture_battle_page != true') &&
    text.includes('github.run_attempt == 1');
  const delegationHistoryPermission =
    /readonly-capture:[\s\S]*?permissions:\s*\n\s+contents:\s*read\s*\n\s+actions:\s*read/m.test(text);
  const secretsBoundWithoutEscapes =
    text.includes('DEMONICSCANS_LOGIN_USER: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_USER }}') &&
    text.includes('DEMONICSCANS_LOGIN_PASSWORD: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_PASSWORD }}');
  const exactPlaywrightPin = text.includes('playwright@1.65.2');
  const oneDayRetention = text.includes('retention-days: 1');
  const noFeatureMarker = !text.includes('.capture/phase1-readonly-authorized.txt');
  const actionRefs = [...text.matchAll(/^\s*uses:\s*(\S+)/gm)].map((match) => match[1]);
  const immutableActionPins = actionRefs.length === 5 &&
    actionRefs.filter((ref) => ref === 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9').length === 1;
  const checkoutCredentialsNotPersisted =
    (text.match(/^\s+persist-credentials:\s*false\s*$/gm) || []).length === 2;
  return {
    allow: dispatchOnly && authorizedMainGate && oneTimeDelegationCheck &&
      delegationHistoryPermission && secretsBoundWithoutEscapes &&
      exactPlaywrightPin && oneDayRetention && noFeatureMarker &&
      immutableActionPins && checkoutCredentialsNotPersisted,
    dispatchOnly,
    authorizedMainGate,
    oneTimeDelegationCheck,
    delegationHistoryPermission,
    secretsBoundWithoutEscapes,
    exactPlaywrightPin,
    oneDayRetention,
    noFeatureMarker,
    immutableActionPins,
    checkoutCredentialsNotPersisted
  };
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
  const paths = [];

  function visit(current, currentPath, depth) {
    if (paths.length >= MAX_SHAPE_PATHS) return;
    if (depth < 0) {
      paths.push(currentPath + ':depth_limited');
      return;
    }

    if (Array.isArray(current)) {
      paths.push(currentPath + ':array');
      if (current.length > 0) visit(current[0], currentPath + '[]', depth - 1);
      else paths.push(currentPath + '[]:empty');
      return;
    }

    if (current !== null && typeof current === 'object') {
      const entries = Object.entries(current);
      if (entries.length === 0) paths.push(currentPath + ':empty_object');
      for (const [rawKey, child] of entries) {
        const key = SAFE_SCHEMA_KEYS.has(rawKey) ? rawKey : '*';
        const childPath = currentPath ? currentPath + '.' + key : key;
        paths.push(childPath + ':' + typeName(child));
        if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(key)) {
          paths.push(childPath + ':class=' + costClass(child));
        }
        if (child !== null && typeof child === 'object') visit(child, childPath, depth - 1);
        if (paths.length >= MAX_SHAPE_PATHS) break;
      }
      return;
    }

    paths.push(currentPath + ':' + typeName(current));
    if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(currentPath.split('.').at(-1) || '')) {
      paths.push(currentPath + ':class=' + costClass(current));
    }
  }

  visit(value, '$', 6);
  return [...new Set(paths)].slice(0, MAX_SHAPE_PATHS);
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
    costDescriptor: /\bcost\b/i.test(text)
  };
}

function safeFailure(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function checkEnvironment() {
  if (!process.env.DEMONICSCANS_LOGIN_USER || !process.env.DEMONICSCANS_LOGIN_PASSWORD) {
    throw safeFailure('missing_required_repository_secrets');
  }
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

export async function runLocalTransportIntegrationTest() {
  let playwright;
  try {
    ({ chromium: playwright } = await import('playwright'));
  } catch {
    throw safeFailure('playwright_dependency_unavailable');
  }

  const observed = {
    normalLoginPosts: 0,
    preservedRedirectPosts: 0,
    externalRedirectPosts: 0,
    actionEndpointPosts: 0,
    cookieOnFollowupGet: false
  };

  let externalOrigin = null;
  const externalObserved = { requests: 0, postRequests: 0 };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');

    if (request.method === 'GET' && request.url === SIGN_IN_PATH) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body><form method="post" action="/signin.php"><input name="scenario" value="normal"><input name="username"><input type="password" name="password"><button type="submit">Sign in</button></form></body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === SIGN_IN_PATH) {
      const externalScenario = ['external302', 'external307', 'external308'].find((scenario) => body.includes('scenario=' + scenario));
      if (externalScenario) {
        observed.externalRedirectPosts += 1;
        response.writeHead(Number(externalScenario.slice(-3)), { location: externalOrigin + '/collect' });
        response.end('cross-origin redirect fixture');
        return;
      }
      if (body.includes('scenario=preserve307')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(307, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }
      if (body.includes('scenario=preserve308')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(308, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }

      observed.normalLoginPosts += 1;
      response.writeHead(302, {
        location: '/game_dash.php',
        'set-cookie': 'phase1_fixture_session=local-only; HttpOnly; Path=/; SameSite=Lax'
      });
      response.end('login redirect');
      return;
    }

    if (request.method === 'GET' && request.url === '/game_dash.php') {
      observed.cookieOnFollowupGet = /(?:^|;\s*)phase1_fixture_session=local-only(?:;|$)/.test(request.headers.cookie || '');
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body>fixture private page</body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === ACTION_PATH) {
      observed.actionEndpointPosts += 1;
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('must not be reached');
      return;
    }

    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('not found');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  const allowedOrigin = 'http://127.0.0.1:' + address.port;
  const externalServer = http.createServer(async (request, response) => {
    externalObserved.requests += 1;
    if (request.method !== 'GET' && request.method !== 'HEAD') externalObserved.postRequests += 1;
    for await (const _chunk of request) { /* consume request body without retaining it */ }
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.end('external endpoint must never be reached');
  });
  await new Promise((resolve, reject) => {
    externalServer.once('error', reject);
    externalServer.listen(0, '127.0.0.1', resolve);
  });
  const externalAddress = externalServer.address();
  externalOrigin = 'http://127.0.0.1:' + externalAddress.port;
  assert.notEqual(externalOrigin, allowedOrigin);
  const browser = await playwright.launch({ headless: true });

  async function createFixtureContext() {
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
    const page = await context.newPage();
    let authPostConsumed = false;
    const navigationOutcomes = new Map();

    await context.route('**/*', async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());
      const method = request.method().toUpperCase();
      const decision = classifyRequestPolicy({
        origin: requestUrl.origin,
        method,
        pathname: requestUrl.pathname,
        searchParams: requestUrl.searchParams,
        authPostPath: SIGN_IN_PATH,
        authPostConsumed,
        isNavigationRequest: request.isNavigationRequest(),
        allowedOrigin
      });

      if (!decision.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture policy deny' });
        return;
      }
      if (decision.consumeAuthPost) authPostConsumed = true;

      const chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        SIGN_IN_PATH,
        async (targetUrl, targetMethod, firstHop) => {
          const options = { maxRedirects: 0, timeout: 10000 };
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
        { allowBattlePage: false, allowedOrigin }
      );

      if (!chain.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture redirect deny' });
        return;
      }

      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
      await route.fulfill({ response: chain.response });
    });

    return { context, page, navigationOutcomes };
  }

  try {
    const normal = await createFixtureContext();
    await normal.page.goto(allowedOrigin + SIGN_IN_PATH, { waitUntil: 'domcontentloaded' });
    await normal.page.locator('input[name="username"]').fill('fixture-user');
    await normal.page.locator('input[name="password"]').fill('fixture-password');
    await normal.page.locator('button[type="submit"]').click();
    await normal.page.waitForLoadState('domcontentloaded').catch(() => {});

    assert.equal(observed.normalLoginPosts, 1, 'the local sign-in POST should be sent exactly once');
    assert.equal(observed.cookieOnFollowupGet, true, 'the manually followed GET must receive the HttpOnly session cookie');
    const cookies = await normal.context.cookies(allowedOrigin);
    const fixtureCookie = cookies.find((cookie) => cookie.name === 'phase1_fixture_session');
    assert.ok(fixtureCookie, 'Set-Cookie from route.fetch must update the browser context cookie jar');
    assert.equal(fixtureCookie.value, 'local-only');
    assert.equal(fixtureCookie.httpOnly, true);
    assert.deepEqual(normal.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), { finalUrl: allowedOrigin + '/game_dash.php', status: 200 });
    await normal.context.close();

    for (const scenario of ['external302', 'external307', 'external308']) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null, scenario + ' must be denied');
      assert.equal(externalObserved.requests, 0, scenario + ' must not issue any request to the other origin');
      assert.equal(externalObserved.postRequests, 0, scenario + ' must not replay the sign-in POST to the other origin');
      await fixture.context.close();
    }
    assert.equal(observed.externalRedirectPosts, 3);

    for (const [scenario, expectedCount] of [['preserve307', 1], ['preserve308', 2]]) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(observed.preservedRedirectPosts, expectedCount);
      assert.equal(observed.actionEndpointPosts, 0, scenario + ' must not replay the POST body to the action endpoint');
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null);
      await fixture.context.close();
    }
  } finally {
    await browser.close();
    await Promise.all([
      new Promise((resolve) => server.close(resolve)),
      new Promise((resolve) => externalServer.close(resolve))
    ]);
  }

  process.stdout.write('Phase 1 local transport/cookie redirect tests passed\n');
}

async function runSelfTest() {
  assert.equal(canonicalPath('https://demonicscans.org/pvp.php?id=123&token=secret'), PVP_PATH);
  assert.equal(canonicalPath('https://attacker.example/pvp.php'), null);

  assert.equal(isBlockedMutationPath(ACTION_PATH), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('action=join')), true);
  assert.equal(isBlockedMutationPath(BATTLE_PATH, new URLSearchParams('start=1')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('tab=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('mode=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);
  assert.equal(isBlockedMutationPath('/assets/action-helper.js'), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=20261207')), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=joinGame')), true);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('next=https://attacker.example')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(PVP_PATH, new URLSearchParams('mode=joinGame')), true);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('match_id=1&since_log_id=0&fresh=1')), false);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);

  assert.equal(validateSignInFormCandidates([]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 0, method: 'POST' }]).allow, true);
  assert.equal(validateSignInFormCandidates([
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' },
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' }
  ]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 2, identityCount: 1, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 2, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 2, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 1, method: 'GET' }]).allow, false);

  const workflowText = await fs.readFile(new URL('../../.github/workflows/phase1-readonly-client-capture.yml', import.meta.url), 'utf8');
  const workflowGate = validateWorkflowGate(workflowText);
  assert.equal(workflowGate.allow, true);
  assert.equal(workflowGate.dispatchOnly, true);
  assert.equal(workflowGate.authorizedMainGate, true);
  assert.equal(workflowGate.oneTimeDelegationCheck, true);
  assert.equal(workflowGate.delegationHistoryPermission, true);

  const ownerMainDispatch = {
    eventName: 'workflow_dispatch',
    actor: 'AEG-1',
    triggeringActor: 'AEG-1',
    ref: 'refs/heads/main'
  };
  assert.equal(isAuthorizedCaptureContext(ownerMainDispatch), true, 'owner dispatch from main must be allowed');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    runAttempt: 3,
    captureBattlePage: true
  }), true, 'owner retains the separately authorized battle-page opt-in');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'WerewuIf',
    triggeringActor: 'WerewuIf',
    captureBattlePage: false
  }), true, 'collaborator dispatch with battle-page capture disabled must be allowed');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'WerewuIf',
    triggeringActor: 'WerewuIf',
    captureBattlePage: true
  }), false, 'collaborator dispatch with battle-page capture enabled must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'WerewuIf',
    triggeringActor: 'WerewuIf'
  }), false, 'collaborator dispatch must fail closed when battle-page input is missing');

  for (const collaborator of COLLABORATOR_CAPTURE_ACTORS) {
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      captureBattlePage: false
    }), true, 'first collaborator dispatch must be allowed for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      captureBattlePage: false,
      runAttempt: 2
    }), false, 'collaborator rerun must be denied for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      captureBattlePage: false,
      priorDelegatedCaptureRuns: 1
    }), false, 'a second delegated capture must be denied for ' + collaborator);
  }

  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'unknown-collaborator',
    triggeringActor: 'unknown-collaborator'
  }), false, 'unlisted collaborators must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    triggeringActor: 'replithater'
  }), false, 'collaborator rerun of owner-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'replithater',
    triggeringActor: 'AEG-1'
  }), false, 'owner rerun of collaborator-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    ref: 'refs/heads/work/unreviewed'
  }), false, 'capture from an unreviewed ref must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    eventName: 'push'
  }), false, 'non-dispatch events must be denied');

  const freshDelegationHistory = {
    WerewuIf: {
      total_count: 1,
      workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'main' }]
    },
    replithater: { total_count: 0, workflow_runs: [] },
    'dusk-wolf': { total_count: 0, workflow_runs: [] }
  };
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: freshDelegationHistory
  }), true, 'the only matching collaborator run must be the current run');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'replithater',
    currentRunId: 9002,
    runsByActor: {
      ...freshDelegationHistory,
      replithater: {
        total_count: 1,
        workflow_runs: [{ id: 9002, actor: { login: 'replithater' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a prior collaborator dispatch must consume the shared delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      'dusk-wolf': {
        total_count: 1,
        workflow_runs: [{ id: 8999, actor: { login: 'dusk-wolf' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a different collaborator cannot reuse an already-consumed delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: { ...freshDelegationHistory, replithater: undefined }
  }), false, 'missing workflow history must fail closed');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      WerewuIf: {
        total_count: 1,
        workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'work/unreviewed' }]
      }
    }
  }), false, 'the current run must be a main-branch dispatch by the collaborator');

  const bypassedTriggerGate = workflowText.replace(
    'github.triggering_actor == github.actor && github.run_attempt == 1',
    'github.run_attempt == 1'
  );
  assert.equal(validateWorkflowGate(bypassedTriggerGate).allow, false, 'collaborator runs must bind original and triggering actors');
  const removedDelegationCheck = workflowText.replace(
    'node scripts/phase1/readonly-game-client-capture.mjs --check-one-time-delegation',
    'node scripts/phase1/readonly-game-client-capture.mjs'
  );
  assert.equal(validateWorkflowGate(removedDelegationCheck).allow, false, 'collaborator dispatch must enforce the shared one-time allowance');
  const removedBattleInputGate = workflowText.replace(' && inputs.capture_battle_page != true', '');
  assert.equal(validateWorkflowGate(removedBattleInputGate).allow, false, 'collaborator dispatch must remain unable to opt into battle-page capture');
  const unboundBattleInput = workflowText.replace(
    'VEYRA_CAPTURE_BATTLE_PAGE: ${{ inputs.capture_battle_page }}',
    'VEYRA_CAPTURE_BATTLE_PAGE: false'
  );
  assert.equal(validateWorkflowGate(unboundBattleInput).allow, false, 'pre-credential check must bind the actual battle-page input');
  assert.equal(workflowGate.secretsBoundWithoutEscapes, true);
  assert.equal(workflowGate.exactPlaywrightPin, true);
  assert.equal(workflowGate.oneDayRetention, true);
  assert.equal(workflowGate.noFeatureMarker, true);
  assert.equal(workflowGate.immutableActionPins, true);
  assert.equal(workflowGate.checkoutCredentialsNotPersisted, true);
  const mutableCheckout = workflowText.replace(
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    'actions/checkout@v7'
  );
  assert.equal(validateWorkflowGate(mutableCheckout).allow, false, 'credentialed workflow must reject mutable action tags');
  const persistedCheckout = workflowText.replace('persist-credentials: false', 'persist-credentials: true');
  assert.equal(validateWorkflowGate(persistedCheckout).allow, false, 'checkout credentials must not persist into later steps');

  const readGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: PVP_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(readGet.allow, true);

  const firstSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(firstSignInPost.allow, true);
  assert.equal(firstSignInPost.consumeAuthPost, true);

  const repeatedSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: true, isNavigationRequest: true
  });
  assert.equal(repeatedSignInPost.allow, false);

  const xhrSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: false
  });
  assert.equal(xhrSignInPost.allow, false);

  const otherPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: '/other.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(otherPost.allow, false);

  for (const method of ['PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const write = classifyRequestPolicy({
      origin: ORIGIN, method, pathname: PVP_PATH,
      searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
      authPostConsumed: false, isNavigationRequest: true
    });
    assert.equal(write.allow, false);
  }

  const actionGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionGet.allow, false);

  const actionPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionPost.allow, false);

  const crossOrigin = classifyRequestPolicy({
    origin: 'https://attacker.example', method: 'GET', pathname: '/read.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(crossOrigin.allow, false);

  const externalRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: 'https://attacker.example/collect' }) })
  );
  assert.equal(externalRedirect.allow, false);
  assert.equal(externalRedirect.redirectsInspected, 1);

  const actionRedirectAfterLogin = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 307, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(actionRedirectAfterLogin.allow, false);
  assert.equal(actionRedirectAfterLogin.redirectsInspected, 1);

  const postActionRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(postActionRedirect.allow, false);

  const mutationQueryRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/pvp.php?mode=joinGame', 'GET', SIGN_IN_PATH
  );
  assert.equal(mutationQueryRedirect.allow, false);

  const redirectMethods = [];
  const safePostRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      redirectMethods.push(method);
      if (redirectMethods.length === 1) {
        return { status: () => 302, headers: () => ({ location: PVP_PATH }) };
      }
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(safePostRedirect.allow, true);
  assert.equal(safePostRedirect.finalUrl, ORIGIN + PVP_PATH);
  assert.deepEqual(redirectMethods, ['POST', 'GET']);

  const unauthenticatedPvPRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async (url) => url.endsWith(PVP_PATH)
      ? { status: () => 302, headers: () => ({ location: SIGN_IN_PATH }) }
      : { status: () => 200, headers: () => ({}) }
  );
  assert.equal(unauthenticatedPvPRedirect.allow, true, 'PvP-to-sign-in redirect should reach the sign-in response');
  assert.equal(unauthenticatedPvPRedirect.finalUrl, ORIGIN + SIGN_IN_PATH);

  let directBattleFetchCount = 0;
  const directBattleDenied = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => {
      directBattleFetchCount += 1;
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(directBattleDenied.allow, false, 'battle page must be denied on the initial request by default');
  assert.equal(directBattleDenied.reason, 'battle_page_opt_in_required');
  assert.equal(directBattleFetchCount, 0, 'deny battle page before issuing the request');

  const directBattleAllowed = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 200, headers: () => ({}) }),
    { allowBattlePage: true }
  );
  assert.equal(directBattleAllowed.allow, true);
  assert.equal(directBattleAllowed.finalUrl, ORIGIN + BATTLE_PATH);

  const deniedBattleRedirectCalls = [];
  const deniedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      deniedBattleRedirectCalls.push({ url, method });
      return { status: () => 302, headers: () => ({ location: BATTLE_PATH }) };
    }
  );
  assert.equal(deniedBattleRedirect.allow, false);
  assert.equal(deniedBattleRedirect.reason, 'battle_page_opt_in_required');
  assert.equal(deniedBattleRedirectCalls.length, 1);

  const allowedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url) => url.endsWith(SIGN_IN_PATH)
      ? { status: () => 302, headers: () => ({ location: BATTLE_PATH }) }
      : { status: () => 200, headers: () => ({}) },
    { allowBattlePage: true }
  );
  assert.equal(allowedBattleRedirect.allow, true);
  assert.equal(allowedBattleRedirect.finalUrl, ORIGIN + BATTLE_PATH);

  const unknownRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/private-user-profile.php', 'GET', SIGN_IN_PATH
  );
  assert.equal(unknownRedirect.allow, false);

  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 200 }, PVP_PATH), true);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 403 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 500 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + SIGN_IN_PATH, status: 200 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 302 }, PVP_PATH), false);

  const shape = summarizeJsonShape({
    me: { user_id: 12345, skills: [{ id: 99, name: 'private-name', cost: 0 }] },
    match: { match_id: 456, resource_cost: null },
    players_by_num: { '987654': { id: 987654, name: 'private-player-name' } },
    csrf_token: 'never-retain-this'
  });
  assert.ok(shape.includes('$.me.user_id:number'));
  assert.ok(shape.includes('$.me.skills[].cost:number'));
  assert.ok(shape.includes('$.me.skills[].cost:class=explicit_zero'));
  assert.ok(shape.includes('$.match.resource_cost:class=null'));
  assert.ok(!shape.some((entry) => /12345|456|99|987654|private-name|private-player-name|never-retain-this|players_by_num/.test(entry)));

  const signals = detectScriptSignals(
    'fetch("pvp_battle_state.php"); since_log_id; is_party_leader; can_toggle_auto; me.skills; cost'
  );
  assert.equal(signals.stateEndpoint, true);
  assert.equal(signals.actionEndpoint, false);
  assert.equal(signals.logCursor, true);
  assert.equal(signals.partyLeaderFlag, true);
  assert.equal(signals.teamControlPermission, true);
  assert.equal(signals.currentActorSkills, true);
  assert.equal(signals.costDescriptor, true);

  await runLocalTransportIntegrationTest();
  process.stdout.write('Phase 1 capture safety contract tests passed\n');
}

async function runCapture() {
  checkEnvironment();

  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.env.RUNNER_TEMP || '/tmp', 'veyra-phase1-capture');
  const captureBattlePage = process.env.VEYRA_CAPTURE_BATTLE_PAGE === 'true';
  const pageTargets = captureBattlePage
    ? [{ kind: 'pvp_lobby', path: PVP_PATH }, { kind: 'battle_page', path: BATTLE_PATH }]
    : [{ kind: 'pvp_lobby', path: PVP_PATH }];

  const secrets = [
    process.env.DEMONICSCANS_LOGIN_USER,
    process.env.DEMONICSCANS_LOGIN_PASSWORD
  ];

  const report = {
    schema: 'veyra.phase1.readonly_capture.v2',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'manual_read_only_authenticated_capture',
    origin: ORIGIN,
    authentication: { attempted: false, succeeded: false },
    battlePageRequested: captureBattlePage,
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
  let authPostPath = null;
  let authPostConsumed = false;
  const blocked = [];
  const requestTrace = {
    requestsObserved: 0,
    signInPostsAllowed: 0,
    otherWriteMethodsAllowed: 0,
    policyDenied: 0,
    crossOriginDenied: 0,
    crossOriginRedirectsDenied: 0,
    mutationOrUnknownDenied: 0,
    redirectsInspected: 0,
    redirectsDenied: 0
  };
  const responseTasks = [];
  // route.fulfill() keeps the browser's intercepted URL; retain the validated
  // redirect destination in memory so authentication status uses the true hop.
  const navigationOutcomes = new Map();
  const scriptResponses = [];
  const stateResponses = [];
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  const page = await context.newPage();

  await context.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    const method = request.method().toUpperCase();
    requestTrace.requestsObserved += 1;

    const decision = classifyRequestPolicy({
      origin: requestUrl.origin,
      method,
      pathname: requestUrl.pathname,
      searchParams: requestUrl.searchParams,
      authPostPath,
      authPostConsumed,
      isNavigationRequest: request.isNavigationRequest()
    });

    if (!decision.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.policyDenied += 1;
      if (decision.reason === 'cross_origin') requestTrace.crossOriginDenied += 1;
      if (decision.reason === 'mutation_route_or_query') requestTrace.mutationOrUnknownDenied += 1;
      if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
      blocked.push({ method, reason: decision.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (decision.consumeAuthPost) {
      authPostConsumed = true;
      requestTrace.signInPostsAllowed += 1;
    } else if (method !== 'GET' && method !== 'HEAD') {
      requestTrace.otherWriteMethodsAllowed += 1;
    }

    let chain;
    try {
      chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        authPostPath,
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
        { allowBattlePage: captureBattlePage }
      );
    } catch {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      blocked.push({ method, reason: 'upstream_request_failed' });
      await route.fulfill({ status: 502, contentType: 'text/plain', body: 'read-only upstream request failed' }).catch(() => route.abort());
      return;
    }

    requestTrace.redirectsInspected += chain.redirectsInspected;
    if (!chain.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.redirectsDenied += 1;
      if (chain.reason === 'cross_origin_redirect') requestTrace.crossOriginRedirectsDenied += 1;
      blocked.push({ method, reason: chain.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'redirect blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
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

  try {
    await page.goto(ORIGIN + SIGN_IN_PATH, { waitUntil: 'domcontentloaded', timeout: 25000 });

    const formCandidates = await page.locator('form').evaluateAll((forms) =>
      forms.map((form) => ({
        passwordCount: form.querySelectorAll('input[type="password"]').length,
        identityCount: form.querySelectorAll("input[type='email'], input[name='email'], input[name='username'], input[type='text']").length,
        submitCount: form.querySelectorAll("button[type='submit'], input[type='submit']").length,
        method: (form.getAttribute('method') || 'GET').toUpperCase(),
        action: form.getAttribute('action')
      })).filter((candidate) => candidate.passwordCount > 0)
    );
    const formGate = validateSignInFormCandidates(formCandidates);
    if (!formGate.allow) throw safeFailure(formGate.reason);

    const loginForm = page.locator('form').filter({ has: page.locator(PASSWORD_INPUT_SELECTOR) });
    if (await loginForm.count() !== 1) throw safeFailure('ambiguous_sign_in_form');

    const method = ((await loginForm.getAttribute('method')) || 'get').trim().toUpperCase();
    if (method !== 'POST') throw safeFailure('sign_in_form_not_post');

    const actionAttribute = await loginForm.getAttribute('action');
    const actionUrl = new URL(actionAttribute || page.url(), page.url());
    if (
      actionUrl.origin !== ORIGIN ||
      !/^\/(?:signin|login)\.php$/i.test(actionUrl.pathname) ||
      isBlockedMutationPath(actionUrl.pathname, actionUrl.searchParams)
    ) {
      throw safeFailure('sign_in_action_outside_allowlist');
    }
    authPostPath = actionUrl.pathname;

    const identityInput = loginForm.locator(IDENTITY_INPUT_SELECTOR);
    const passwordInput = loginForm.locator(PASSWORD_INPUT_SELECTOR);
    const submit = loginForm.locator(SUBMIT_CONTROL_SELECTOR);
    const identityCount = await identityInput.count();
    const passwordCount = await passwordInput.count();
    const submitCount = await submit.count();
    if (identityCount !== 1 || passwordCount !== 1 || submitCount > 1) {
      throw safeFailure('ambiguous_sign_in_controls');
    }

    report.authentication.attempted = true;
    await identityInput.fill(secrets[0]);
    await passwordInput.fill(secrets[1]);

    if (submitCount === 1) {
      await submit.click({ timeout: 12000 });
    } else {
      await passwordInput.press('Enter');
    }
    await page.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(1200);

    for (const target of pageTargets) {
      let navigationSucceeded = false;
      try {
        await page.goto(ORIGIN + target.path, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForTimeout(800);
        navigationSucceeded = true;
      } catch {
        // Keep a sanitized status only; never retain the original error or URL.
      }

      const targetUrl = ORIGIN + target.path;
      const outcome = navigationOutcomes.get(targetUrl) || null;
      const finalUrl = outcome?.finalUrl || null;
      const finalPath = finalUrl ? canonicalPath(finalUrl) : null;
      const reached = navigationSucceeded && finalPath === target.path;
      const httpSuccess = isSuccessfulNavigationOutcome(outcome, target.path);
      const finalPageKind = finalPath === target.path
        ? target.kind
        : finalPath === SIGN_IN_PATH
          ? 'sign_in'
          : 'other';

      if (target.path === PVP_PATH) report.authentication.succeeded = reached && httpSuccess;
      report.pages.push({
        kind: target.kind,
        reached,
        httpSuccess,
        finalPageKind,
        redirectedToSignIn: finalPageKind === 'sign_in'
      });
    }

    await Promise.allSettled(responseTasks);
    report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
    report.stateResponses = stateResponses.slice(0, 20);
    report.blockedNonReadRequests = summarizeBlocked(blocked);
    report.securitySummary = {
      requestsObserved: requestTrace.requestsObserved,
      signInPostsAllowed: requestTrace.signInPostsAllowed,
      signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
      signInPostConsumed: authPostConsumed,
      otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
      allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
      policyDeniedRequests: requestTrace.policyDenied,
      crossOriginRequestsDenied: requestTrace.crossOriginDenied,
      crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
      mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
      redirectsInspected: requestTrace.redirectsInspected,
      redirectsDenied: requestTrace.redirectsDenied,
      blockedRequestCount: blocked.length,
      battlePageRequested: captureBattlePage
    };

    await writeReport(report, outputDir);
    if (!report.authentication.succeeded) throw safeFailure('authenticated_pvp_page_not_reached');
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

const directExecution = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (directExecution) {
  const mode = process.argv[2];
  const task = mode === '--self-test'
    ? runSelfTest()
    : mode === '--check-one-time-delegation'
      ? verifySingleUseDelegation()
      : runCapture();
  task.catch((error) => {
    const code = /^[a-z0-9_]+$/.test(error?.code || '') ? error.code : 'capture_failed';
    process.stderr.write('Phase 1 read-only capture failed: ' + code + '\n');
    if (mode === '--self-test' && error?.code === 'ERR_ASSERTION') {
      process.stderr.write('Self-test assertion: ' + String(error.message || '').replace(/\s+/g, ' ').slice(0, 240) + '\n');
      process.stderr.write(String(error.stack || '').split('\n').slice(1, 3).join('\n') + '\n');
    }
    process.exitCode = 1;
  });
}
 + '{{ github.triggering_actor }}') &&
    text.includes('VEYRA_CAPTURE_BATTLE_PAGE: ' + '
  const delegationHistoryPermission =
    /readonly-capture:[\s\S]*?permissions:\s*\n\s+contents:\s*read\s*\n\s+actions:\s*read/m.test(text);
  const secretsBoundWithoutEscapes =
    text.includes('DEMONICSCANS_LOGIN_USER: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_USER }}') &&
    text.includes('DEMONICSCANS_LOGIN_PASSWORD: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_PASSWORD }}');
  const exactPlaywrightPin = text.includes('playwright@1.65.2');
  const oneDayRetention = text.includes('retention-days: 1');
  const noFeatureMarker = !text.includes('.capture/phase1-readonly-authorized.txt');
  const actionRefs = [...text.matchAll(/^\s*uses:\s*(\S+)/gm)].map((match) => match[1]);
  const immutableActionPins = actionRefs.length === 5 &&
    actionRefs.filter((ref) => ref === 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9').length === 1;
  const checkoutCredentialsNotPersisted =
    (text.match(/^\s+persist-credentials:\s*false\s*$/gm) || []).length === 2;
  return {
    allow: dispatchOnly && authorizedMainGate && oneTimeDelegationCheck &&
      delegationHistoryPermission && secretsBoundWithoutEscapes &&
      exactPlaywrightPin && oneDayRetention && noFeatureMarker &&
      immutableActionPins && checkoutCredentialsNotPersisted,
    dispatchOnly,
    authorizedMainGate,
    oneTimeDelegationCheck,
    delegationHistoryPermission,
    secretsBoundWithoutEscapes,
    exactPlaywrightPin,
    oneDayRetention,
    noFeatureMarker,
    immutableActionPins,
    checkoutCredentialsNotPersisted
  };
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
  const paths = [];

  function visit(current, currentPath, depth) {
    if (paths.length >= MAX_SHAPE_PATHS) return;
    if (depth < 0) {
      paths.push(currentPath + ':depth_limited');
      return;
    }

    if (Array.isArray(current)) {
      paths.push(currentPath + ':array');
      if (current.length > 0) visit(current[0], currentPath + '[]', depth - 1);
      else paths.push(currentPath + '[]:empty');
      return;
    }

    if (current !== null && typeof current === 'object') {
      const entries = Object.entries(current);
      if (entries.length === 0) paths.push(currentPath + ':empty_object');
      for (const [rawKey, child] of entries) {
        const key = SAFE_SCHEMA_KEYS.has(rawKey) ? rawKey : '*';
        const childPath = currentPath ? currentPath + '.' + key : key;
        paths.push(childPath + ':' + typeName(child));
        if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(key)) {
          paths.push(childPath + ':class=' + costClass(child));
        }
        if (child !== null && typeof child === 'object') visit(child, childPath, depth - 1);
        if (paths.length >= MAX_SHAPE_PATHS) break;
      }
      return;
    }

    paths.push(currentPath + ':' + typeName(current));
    if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(currentPath.split('.').at(-1) || '')) {
      paths.push(currentPath + ':class=' + costClass(current));
    }
  }

  visit(value, '$', 6);
  return [...new Set(paths)].slice(0, MAX_SHAPE_PATHS);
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
    costDescriptor: /\bcost\b/i.test(text)
  };
}

function safeFailure(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function checkEnvironment() {
  if (!process.env.DEMONICSCANS_LOGIN_USER || !process.env.DEMONICSCANS_LOGIN_PASSWORD) {
    throw safeFailure('missing_required_repository_secrets');
  }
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

export async function runLocalTransportIntegrationTest() {
  let playwright;
  try {
    ({ chromium: playwright } = await import('playwright'));
  } catch {
    throw safeFailure('playwright_dependency_unavailable');
  }

  const observed = {
    normalLoginPosts: 0,
    preservedRedirectPosts: 0,
    externalRedirectPosts: 0,
    actionEndpointPosts: 0,
    cookieOnFollowupGet: false
  };

  let externalOrigin = null;
  const externalObserved = { requests: 0, postRequests: 0 };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');

    if (request.method === 'GET' && request.url === SIGN_IN_PATH) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body><form method="post" action="/signin.php"><input name="scenario" value="normal"><input name="username"><input type="password" name="password"><button type="submit">Sign in</button></form></body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === SIGN_IN_PATH) {
      const externalScenario = ['external302', 'external307', 'external308'].find((scenario) => body.includes('scenario=' + scenario));
      if (externalScenario) {
        observed.externalRedirectPosts += 1;
        response.writeHead(Number(externalScenario.slice(-3)), { location: externalOrigin + '/collect' });
        response.end('cross-origin redirect fixture');
        return;
      }
      if (body.includes('scenario=preserve307')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(307, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }
      if (body.includes('scenario=preserve308')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(308, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }

      observed.normalLoginPosts += 1;
      response.writeHead(302, {
        location: '/game_dash.php',
        'set-cookie': 'phase1_fixture_session=local-only; HttpOnly; Path=/; SameSite=Lax'
      });
      response.end('login redirect');
      return;
    }

    if (request.method === 'GET' && request.url === '/game_dash.php') {
      observed.cookieOnFollowupGet = /(?:^|;\s*)phase1_fixture_session=local-only(?:;|$)/.test(request.headers.cookie || '');
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body>fixture private page</body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === ACTION_PATH) {
      observed.actionEndpointPosts += 1;
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('must not be reached');
      return;
    }

    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('not found');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  const allowedOrigin = 'http://127.0.0.1:' + address.port;
  const externalServer = http.createServer(async (request, response) => {
    externalObserved.requests += 1;
    if (request.method !== 'GET' && request.method !== 'HEAD') externalObserved.postRequests += 1;
    for await (const _chunk of request) { /* consume request body without retaining it */ }
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.end('external endpoint must never be reached');
  });
  await new Promise((resolve, reject) => {
    externalServer.once('error', reject);
    externalServer.listen(0, '127.0.0.1', resolve);
  });
  const externalAddress = externalServer.address();
  externalOrigin = 'http://127.0.0.1:' + externalAddress.port;
  assert.notEqual(externalOrigin, allowedOrigin);
  const browser = await playwright.launch({ headless: true });

  async function createFixtureContext() {
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
    const page = await context.newPage();
    let authPostConsumed = false;
    const navigationOutcomes = new Map();

    await context.route('**/*', async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());
      const method = request.method().toUpperCase();
      const decision = classifyRequestPolicy({
        origin: requestUrl.origin,
        method,
        pathname: requestUrl.pathname,
        searchParams: requestUrl.searchParams,
        authPostPath: SIGN_IN_PATH,
        authPostConsumed,
        isNavigationRequest: request.isNavigationRequest(),
        allowedOrigin
      });

      if (!decision.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture policy deny' });
        return;
      }
      if (decision.consumeAuthPost) authPostConsumed = true;

      const chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        SIGN_IN_PATH,
        async (targetUrl, targetMethod, firstHop) => {
          const options = { maxRedirects: 0, timeout: 10000 };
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
        { allowBattlePage: false, allowedOrigin }
      );

      if (!chain.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture redirect deny' });
        return;
      }

      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
      await route.fulfill({ response: chain.response });
    });

    return { context, page, navigationOutcomes };
  }

  try {
    const normal = await createFixtureContext();
    await normal.page.goto(allowedOrigin + SIGN_IN_PATH, { waitUntil: 'domcontentloaded' });
    await normal.page.locator('input[name="username"]').fill('fixture-user');
    await normal.page.locator('input[name="password"]').fill('fixture-password');
    await normal.page.locator('button[type="submit"]').click();
    await normal.page.waitForLoadState('domcontentloaded').catch(() => {});

    assert.equal(observed.normalLoginPosts, 1, 'the local sign-in POST should be sent exactly once');
    assert.equal(observed.cookieOnFollowupGet, true, 'the manually followed GET must receive the HttpOnly session cookie');
    const cookies = await normal.context.cookies(allowedOrigin);
    const fixtureCookie = cookies.find((cookie) => cookie.name === 'phase1_fixture_session');
    assert.ok(fixtureCookie, 'Set-Cookie from route.fetch must update the browser context cookie jar');
    assert.equal(fixtureCookie.value, 'local-only');
    assert.equal(fixtureCookie.httpOnly, true);
    assert.deepEqual(normal.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), { finalUrl: allowedOrigin + '/game_dash.php', status: 200 });
    await normal.context.close();

    for (const scenario of ['external302', 'external307', 'external308']) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null, scenario + ' must be denied');
      assert.equal(externalObserved.requests, 0, scenario + ' must not issue any request to the other origin');
      assert.equal(externalObserved.postRequests, 0, scenario + ' must not replay the sign-in POST to the other origin');
      await fixture.context.close();
    }
    assert.equal(observed.externalRedirectPosts, 3);

    for (const [scenario, expectedCount] of [['preserve307', 1], ['preserve308', 2]]) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(observed.preservedRedirectPosts, expectedCount);
      assert.equal(observed.actionEndpointPosts, 0, scenario + ' must not replay the POST body to the action endpoint');
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null);
      await fixture.context.close();
    }
  } finally {
    await browser.close();
    await Promise.all([
      new Promise((resolve) => server.close(resolve)),
      new Promise((resolve) => externalServer.close(resolve))
    ]);
  }

  process.stdout.write('Phase 1 local transport/cookie redirect tests passed\n');
}

async function runSelfTest() {
  assert.equal(canonicalPath('https://demonicscans.org/pvp.php?id=123&token=secret'), PVP_PATH);
  assert.equal(canonicalPath('https://attacker.example/pvp.php'), null);

  assert.equal(isBlockedMutationPath(ACTION_PATH), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('action=join')), true);
  assert.equal(isBlockedMutationPath(BATTLE_PATH, new URLSearchParams('start=1')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('tab=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('mode=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);
  assert.equal(isBlockedMutationPath('/assets/action-helper.js'), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=20261207')), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=joinGame')), true);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('next=https://attacker.example')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(PVP_PATH, new URLSearchParams('mode=joinGame')), true);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('match_id=1&since_log_id=0&fresh=1')), false);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);

  assert.equal(validateSignInFormCandidates([]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 0, method: 'POST' }]).allow, true);
  assert.equal(validateSignInFormCandidates([
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' },
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' }
  ]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 2, identityCount: 1, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 2, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 2, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 1, method: 'GET' }]).allow, false);

  const workflowText = await fs.readFile(new URL('../../.github/workflows/phase1-readonly-client-capture.yml', import.meta.url), 'utf8');
  const workflowGate = validateWorkflowGate(workflowText);
  assert.equal(workflowGate.allow, true);
  assert.equal(workflowGate.dispatchOnly, true);
  assert.equal(workflowGate.authorizedMainGate, true);
  assert.equal(workflowGate.oneTimeDelegationCheck, true);
  assert.equal(workflowGate.delegationHistoryPermission, true);

  const ownerMainDispatch = {
    eventName: 'workflow_dispatch',
    actor: 'AEG-1',
    triggeringActor: 'AEG-1',
    ref: 'refs/heads/main'
  };
  assert.equal(isAuthorizedCaptureContext(ownerMainDispatch), true, 'owner dispatch from main must be allowed');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    runAttempt: 3
  }), true, 'owner rerun of owner-originated run must remain allowed');

  for (const collaborator of COLLABORATOR_CAPTURE_ACTORS) {
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator
    }), true, 'first collaborator dispatch must be allowed for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      runAttempt: 2
    }), false, 'collaborator rerun must be denied for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      priorDelegatedCaptureRuns: 1
    }), false, 'a second delegated capture must be denied for ' + collaborator);
  }

  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'unknown-collaborator',
    triggeringActor: 'unknown-collaborator'
  }), false, 'unlisted collaborators must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    triggeringActor: 'replithater'
  }), false, 'collaborator rerun of owner-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'replithater',
    triggeringActor: 'AEG-1'
  }), false, 'owner rerun of collaborator-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    ref: 'refs/heads/work/unreviewed'
  }), false, 'capture from an unreviewed ref must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    eventName: 'push'
  }), false, 'non-dispatch events must be denied');

  const freshDelegationHistory = {
    WerewuIf: {
      total_count: 1,
      workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'main' }]
    },
    replithater: { total_count: 0, workflow_runs: [] },
    'dusk-wolf': { total_count: 0, workflow_runs: [] }
  };
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: freshDelegationHistory
  }), true, 'the only matching collaborator run must be the current run');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'replithater',
    currentRunId: 9002,
    runsByActor: {
      ...freshDelegationHistory,
      replithater: {
        total_count: 1,
        workflow_runs: [{ id: 9002, actor: { login: 'replithater' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a prior collaborator dispatch must consume the shared delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      'dusk-wolf': {
        total_count: 1,
        workflow_runs: [{ id: 8999, actor: { login: 'dusk-wolf' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a different collaborator cannot reuse an already-consumed delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: { ...freshDelegationHistory, replithater: undefined }
  }), false, 'missing workflow history must fail closed');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      WerewuIf: {
        total_count: 1,
        workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'work/unreviewed' }]
      }
    }
  }), false, 'the current run must be a main-branch dispatch by the collaborator');

  const bypassedTriggerGate = workflowText.replace(
    'github.triggering_actor == github.actor && github.run_attempt == 1',
    'github.run_attempt == 1'
  );
  assert.equal(validateWorkflowGate(bypassedTriggerGate).allow, false, 'collaborator runs must bind original and triggering actors');
  const removedDelegationCheck = workflowText.replace(
    'node scripts/phase1/readonly-game-client-capture.mjs --check-one-time-delegation',
    'node scripts/phase1/readonly-game-client-capture.mjs'
  );
  assert.equal(validateWorkflowGate(removedDelegationCheck).allow, false, 'collaborator dispatch must enforce the shared one-time allowance');

  assert.equal(workflowGate.secretsBoundWithoutEscapes, true);
  assert.equal(workflowGate.exactPlaywrightPin, true);
  assert.equal(workflowGate.oneDayRetention, true);
  assert.equal(workflowGate.noFeatureMarker, true);
  assert.equal(workflowGate.immutableActionPins, true);
  assert.equal(workflowGate.checkoutCredentialsNotPersisted, true);
  const mutableCheckout = workflowText.replace(
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    'actions/checkout@v7'
  );
  assert.equal(validateWorkflowGate(mutableCheckout).allow, false, 'credentialed workflow must reject mutable action tags');
  const persistedCheckout = workflowText.replace('persist-credentials: false', 'persist-credentials: true');
  assert.equal(validateWorkflowGate(persistedCheckout).allow, false, 'checkout credentials must not persist into later steps');

  const readGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: PVP_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(readGet.allow, true);

  const firstSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(firstSignInPost.allow, true);
  assert.equal(firstSignInPost.consumeAuthPost, true);

  const repeatedSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: true, isNavigationRequest: true
  });
  assert.equal(repeatedSignInPost.allow, false);

  const xhrSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: false
  });
  assert.equal(xhrSignInPost.allow, false);

  const otherPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: '/other.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(otherPost.allow, false);

  for (const method of ['PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const write = classifyRequestPolicy({
      origin: ORIGIN, method, pathname: PVP_PATH,
      searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
      authPostConsumed: false, isNavigationRequest: true
    });
    assert.equal(write.allow, false);
  }

  const actionGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionGet.allow, false);

  const actionPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionPost.allow, false);

  const crossOrigin = classifyRequestPolicy({
    origin: 'https://attacker.example', method: 'GET', pathname: '/read.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(crossOrigin.allow, false);

  const externalRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: 'https://attacker.example/collect' }) })
  );
  assert.equal(externalRedirect.allow, false);
  assert.equal(externalRedirect.redirectsInspected, 1);

  const actionRedirectAfterLogin = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 307, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(actionRedirectAfterLogin.allow, false);
  assert.equal(actionRedirectAfterLogin.redirectsInspected, 1);

  const postActionRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(postActionRedirect.allow, false);

  const mutationQueryRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/pvp.php?mode=joinGame', 'GET', SIGN_IN_PATH
  );
  assert.equal(mutationQueryRedirect.allow, false);

  const redirectMethods = [];
  const safePostRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      redirectMethods.push(method);
      if (redirectMethods.length === 1) {
        return { status: () => 302, headers: () => ({ location: PVP_PATH }) };
      }
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(safePostRedirect.allow, true);
  assert.equal(safePostRedirect.finalUrl, ORIGIN + PVP_PATH);
  assert.deepEqual(redirectMethods, ['POST', 'GET']);

  const unauthenticatedPvPRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async (url) => url.endsWith(PVP_PATH)
      ? { status: () => 302, headers: () => ({ location: SIGN_IN_PATH }) }
      : { status: () => 200, headers: () => ({}) }
  );
  assert.equal(unauthenticatedPvPRedirect.allow, true, 'PvP-to-sign-in redirect should reach the sign-in response');
  assert.equal(unauthenticatedPvPRedirect.finalUrl, ORIGIN + SIGN_IN_PATH);

  let directBattleFetchCount = 0;
  const directBattleDenied = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => {
      directBattleFetchCount += 1;
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(directBattleDenied.allow, false, 'battle page must be denied on the initial request by default');
  assert.equal(directBattleDenied.reason, 'battle_page_opt_in_required');
  assert.equal(directBattleFetchCount, 0, 'deny battle page before issuing the request');

  const directBattleAllowed = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 200, headers: () => ({}) }),
    { allowBattlePage: true }
  );
  assert.equal(directBattleAllowed.allow, true);
  assert.equal(directBattleAllowed.finalUrl, ORIGIN + BATTLE_PATH);

  const deniedBattleRedirectCalls = [];
  const deniedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      deniedBattleRedirectCalls.push({ url, method });
      return { status: () => 302, headers: () => ({ location: BATTLE_PATH }) };
    }
  );
  assert.equal(deniedBattleRedirect.allow, false);
  assert.equal(deniedBattleRedirect.reason, 'battle_page_opt_in_required');
  assert.equal(deniedBattleRedirectCalls.length, 1);

  const allowedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url) => url.endsWith(SIGN_IN_PATH)
      ? { status: () => 302, headers: () => ({ location: BATTLE_PATH }) }
      : { status: () => 200, headers: () => ({}) },
    { allowBattlePage: true }
  );
  assert.equal(allowedBattleRedirect.allow, true);
  assert.equal(allowedBattleRedirect.finalUrl, ORIGIN + BATTLE_PATH);

  const unknownRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/private-user-profile.php', 'GET', SIGN_IN_PATH
  );
  assert.equal(unknownRedirect.allow, false);

  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 200 }, PVP_PATH), true);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 403 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 500 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + SIGN_IN_PATH, status: 200 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 302 }, PVP_PATH), false);

  const shape = summarizeJsonShape({
    me: { user_id: 12345, skills: [{ id: 99, name: 'private-name', cost: 0 }] },
    match: { match_id: 456, resource_cost: null },
    players_by_num: { '987654': { id: 987654, name: 'private-player-name' } },
    csrf_token: 'never-retain-this'
  });
  assert.ok(shape.includes('$.me.user_id:number'));
  assert.ok(shape.includes('$.me.skills[].cost:number'));
  assert.ok(shape.includes('$.me.skills[].cost:class=explicit_zero'));
  assert.ok(shape.includes('$.match.resource_cost:class=null'));
  assert.ok(!shape.some((entry) => /12345|456|99|987654|private-name|private-player-name|never-retain-this|players_by_num/.test(entry)));

  const signals = detectScriptSignals(
    'fetch("pvp_battle_state.php"); since_log_id; is_party_leader; can_toggle_auto; me.skills; cost'
  );
  assert.equal(signals.stateEndpoint, true);
  assert.equal(signals.actionEndpoint, false);
  assert.equal(signals.logCursor, true);
  assert.equal(signals.partyLeaderFlag, true);
  assert.equal(signals.teamControlPermission, true);
  assert.equal(signals.currentActorSkills, true);
  assert.equal(signals.costDescriptor, true);

  await runLocalTransportIntegrationTest();
  process.stdout.write('Phase 1 capture safety contract tests passed\n');
}

async function runCapture() {
  checkEnvironment();

  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.env.RUNNER_TEMP || '/tmp', 'veyra-phase1-capture');
  const captureBattlePage = process.env.VEYRA_CAPTURE_BATTLE_PAGE === 'true';
  const pageTargets = captureBattlePage
    ? [{ kind: 'pvp_lobby', path: PVP_PATH }, { kind: 'battle_page', path: BATTLE_PATH }]
    : [{ kind: 'pvp_lobby', path: PVP_PATH }];

  const secrets = [
    process.env.DEMONICSCANS_LOGIN_USER,
    process.env.DEMONICSCANS_LOGIN_PASSWORD
  ];

  const report = {
    schema: 'veyra.phase1.readonly_capture.v2',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'manual_read_only_authenticated_capture',
    origin: ORIGIN,
    authentication: { attempted: false, succeeded: false },
    battlePageRequested: captureBattlePage,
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
  let authPostPath = null;
  let authPostConsumed = false;
  const blocked = [];
  const requestTrace = {
    requestsObserved: 0,
    signInPostsAllowed: 0,
    otherWriteMethodsAllowed: 0,
    policyDenied: 0,
    crossOriginDenied: 0,
    crossOriginRedirectsDenied: 0,
    mutationOrUnknownDenied: 0,
    redirectsInspected: 0,
    redirectsDenied: 0
  };
  const responseTasks = [];
  // route.fulfill() keeps the browser's intercepted URL; retain the validated
  // redirect destination in memory so authentication status uses the true hop.
  const navigationOutcomes = new Map();
  const scriptResponses = [];
  const stateResponses = [];
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  const page = await context.newPage();

  await context.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    const method = request.method().toUpperCase();
    requestTrace.requestsObserved += 1;

    const decision = classifyRequestPolicy({
      origin: requestUrl.origin,
      method,
      pathname: requestUrl.pathname,
      searchParams: requestUrl.searchParams,
      authPostPath,
      authPostConsumed,
      isNavigationRequest: request.isNavigationRequest()
    });

    if (!decision.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.policyDenied += 1;
      if (decision.reason === 'cross_origin') requestTrace.crossOriginDenied += 1;
      if (decision.reason === 'mutation_route_or_query') requestTrace.mutationOrUnknownDenied += 1;
      if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
      blocked.push({ method, reason: decision.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (decision.consumeAuthPost) {
      authPostConsumed = true;
      requestTrace.signInPostsAllowed += 1;
    } else if (method !== 'GET' && method !== 'HEAD') {
      requestTrace.otherWriteMethodsAllowed += 1;
    }

    let chain;
    try {
      chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        authPostPath,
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
        { allowBattlePage: captureBattlePage }
      );
    } catch {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      blocked.push({ method, reason: 'upstream_request_failed' });
      await route.fulfill({ status: 502, contentType: 'text/plain', body: 'read-only upstream request failed' }).catch(() => route.abort());
      return;
    }

    requestTrace.redirectsInspected += chain.redirectsInspected;
    if (!chain.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.redirectsDenied += 1;
      if (chain.reason === 'cross_origin_redirect') requestTrace.crossOriginRedirectsDenied += 1;
      blocked.push({ method, reason: chain.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'redirect blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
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

  try {
    await page.goto(ORIGIN + SIGN_IN_PATH, { waitUntil: 'domcontentloaded', timeout: 25000 });

    const formCandidates = await page.locator('form').evaluateAll((forms) =>
      forms.map((form) => ({
        passwordCount: form.querySelectorAll('input[type="password"]').length,
        identityCount: form.querySelectorAll("input[type='email'], input[name='email'], input[name='username'], input[type='text']").length,
        submitCount: form.querySelectorAll("button[type='submit'], input[type='submit']").length,
        method: (form.getAttribute('method') || 'GET').toUpperCase(),
        action: form.getAttribute('action')
      })).filter((candidate) => candidate.passwordCount > 0)
    );
    const formGate = validateSignInFormCandidates(formCandidates);
    if (!formGate.allow) throw safeFailure(formGate.reason);

    const loginForm = page.locator('form').filter({ has: page.locator(PASSWORD_INPUT_SELECTOR) });
    if (await loginForm.count() !== 1) throw safeFailure('ambiguous_sign_in_form');

    const method = ((await loginForm.getAttribute('method')) || 'get').trim().toUpperCase();
    if (method !== 'POST') throw safeFailure('sign_in_form_not_post');

    const actionAttribute = await loginForm.getAttribute('action');
    const actionUrl = new URL(actionAttribute || page.url(), page.url());
    if (
      actionUrl.origin !== ORIGIN ||
      !/^\/(?:signin|login)\.php$/i.test(actionUrl.pathname) ||
      isBlockedMutationPath(actionUrl.pathname, actionUrl.searchParams)
    ) {
      throw safeFailure('sign_in_action_outside_allowlist');
    }
    authPostPath = actionUrl.pathname;

    const identityInput = loginForm.locator(IDENTITY_INPUT_SELECTOR);
    const passwordInput = loginForm.locator(PASSWORD_INPUT_SELECTOR);
    const submit = loginForm.locator(SUBMIT_CONTROL_SELECTOR);
    const identityCount = await identityInput.count();
    const passwordCount = await passwordInput.count();
    const submitCount = await submit.count();
    if (identityCount !== 1 || passwordCount !== 1 || submitCount > 1) {
      throw safeFailure('ambiguous_sign_in_controls');
    }

    report.authentication.attempted = true;
    await identityInput.fill(secrets[0]);
    await passwordInput.fill(secrets[1]);

    if (submitCount === 1) {
      await submit.click({ timeout: 12000 });
    } else {
      await passwordInput.press('Enter');
    }
    await page.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(1200);

    for (const target of pageTargets) {
      let navigationSucceeded = false;
      try {
        await page.goto(ORIGIN + target.path, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForTimeout(800);
        navigationSucceeded = true;
      } catch {
        // Keep a sanitized status only; never retain the original error or URL.
      }

      const targetUrl = ORIGIN + target.path;
      const outcome = navigationOutcomes.get(targetUrl) || null;
      const finalUrl = outcome?.finalUrl || null;
      const finalPath = finalUrl ? canonicalPath(finalUrl) : null;
      const reached = navigationSucceeded && finalPath === target.path;
      const httpSuccess = isSuccessfulNavigationOutcome(outcome, target.path);
      const finalPageKind = finalPath === target.path
        ? target.kind
        : finalPath === SIGN_IN_PATH
          ? 'sign_in'
          : 'other';

      if (target.path === PVP_PATH) report.authentication.succeeded = reached && httpSuccess;
      report.pages.push({
        kind: target.kind,
        reached,
        httpSuccess,
        finalPageKind,
        redirectedToSignIn: finalPageKind === 'sign_in'
      });
    }

    await Promise.allSettled(responseTasks);
    report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
    report.stateResponses = stateResponses.slice(0, 20);
    report.blockedNonReadRequests = summarizeBlocked(blocked);
    report.securitySummary = {
      requestsObserved: requestTrace.requestsObserved,
      signInPostsAllowed: requestTrace.signInPostsAllowed,
      signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
      signInPostConsumed: authPostConsumed,
      otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
      allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
      policyDeniedRequests: requestTrace.policyDenied,
      crossOriginRequestsDenied: requestTrace.crossOriginDenied,
      crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
      mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
      redirectsInspected: requestTrace.redirectsInspected,
      redirectsDenied: requestTrace.redirectsDenied,
      blockedRequestCount: blocked.length,
      battlePageRequested: captureBattlePage
    };

    await writeReport(report, outputDir);
    if (!report.authentication.succeeded) throw safeFailure('authenticated_pvp_page_not_reached');
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

const directExecution = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (directExecution) {
  const mode = process.argv[2];
  const task = mode === '--self-test'
    ? runSelfTest()
    : mode === '--check-one-time-delegation'
      ? verifySingleUseDelegation()
      : runCapture();
  task.catch((error) => {
    const code = /^[a-z0-9_]+$/.test(error?.code || '') ? error.code : 'capture_failed';
    process.stderr.write('Phase 1 read-only capture failed: ' + code + '\n');
    if (mode === '--self-test' && error?.code === 'ERR_ASSERTION') {
      process.stderr.write('Self-test assertion: ' + String(error.message || '').replace(/\s+/g, ' ').slice(0, 240) + '\n');
      process.stderr.write(String(error.stack || '').split('\n').slice(1, 3).join('\n') + '\n');
    }
    process.exitCode = 1;
  });
}
 + '{{ inputs.capture_battle_page }}') &&
    text.includes('inputs.capture_battle_page != true') &&
    text.includes('github.run_attempt == 1');
  const delegationHistoryPermission =
    /readonly-capture:[\s\S]*?permissions:\s*\n\s+contents:\s*read\s*\n\s+actions:\s*read/m.test(text);
  const secretsBoundWithoutEscapes =
    text.includes('DEMONICSCANS_LOGIN_USER: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_USER }}') &&
    text.includes('DEMONICSCANS_LOGIN_PASSWORD: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_PASSWORD }}');
  const exactPlaywrightPin = text.includes('playwright@1.65.2');
  const oneDayRetention = text.includes('retention-days: 1');
  const noFeatureMarker = !text.includes('.capture/phase1-readonly-authorized.txt');
  const actionRefs = [...text.matchAll(/^\s*uses:\s*(\S+)/gm)].map((match) => match[1]);
  const immutableActionPins = actionRefs.length === 5 &&
    actionRefs.filter((ref) => ref === 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9').length === 1;
  const checkoutCredentialsNotPersisted =
    (text.match(/^\s+persist-credentials:\s*false\s*$/gm) || []).length === 2;
  return {
    allow: dispatchOnly && authorizedMainGate && oneTimeDelegationCheck &&
      delegationHistoryPermission && secretsBoundWithoutEscapes &&
      exactPlaywrightPin && oneDayRetention && noFeatureMarker &&
      immutableActionPins && checkoutCredentialsNotPersisted,
    dispatchOnly,
    authorizedMainGate,
    oneTimeDelegationCheck,
    delegationHistoryPermission,
    secretsBoundWithoutEscapes,
    exactPlaywrightPin,
    oneDayRetention,
    noFeatureMarker,
    immutableActionPins,
    checkoutCredentialsNotPersisted
  };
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
  const paths = [];

  function visit(current, currentPath, depth) {
    if (paths.length >= MAX_SHAPE_PATHS) return;
    if (depth < 0) {
      paths.push(currentPath + ':depth_limited');
      return;
    }

    if (Array.isArray(current)) {
      paths.push(currentPath + ':array');
      if (current.length > 0) visit(current[0], currentPath + '[]', depth - 1);
      else paths.push(currentPath + '[]:empty');
      return;
    }

    if (current !== null && typeof current === 'object') {
      const entries = Object.entries(current);
      if (entries.length === 0) paths.push(currentPath + ':empty_object');
      for (const [rawKey, child] of entries) {
        const key = SAFE_SCHEMA_KEYS.has(rawKey) ? rawKey : '*';
        const childPath = currentPath ? currentPath + '.' + key : key;
        paths.push(childPath + ':' + typeName(child));
        if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(key)) {
          paths.push(childPath + ':class=' + costClass(child));
        }
        if (child !== null && typeof child === 'object') visit(child, childPath, depth - 1);
        if (paths.length >= MAX_SHAPE_PATHS) break;
      }
      return;
    }

    paths.push(currentPath + ':' + typeName(current));
    if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(currentPath.split('.').at(-1) || '')) {
      paths.push(currentPath + ':class=' + costClass(current));
    }
  }

  visit(value, '$', 6);
  return [...new Set(paths)].slice(0, MAX_SHAPE_PATHS);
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
    costDescriptor: /\bcost\b/i.test(text)
  };
}

function safeFailure(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function checkEnvironment() {
  if (!process.env.DEMONICSCANS_LOGIN_USER || !process.env.DEMONICSCANS_LOGIN_PASSWORD) {
    throw safeFailure('missing_required_repository_secrets');
  }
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

export async function runLocalTransportIntegrationTest() {
  let playwright;
  try {
    ({ chromium: playwright } = await import('playwright'));
  } catch {
    throw safeFailure('playwright_dependency_unavailable');
  }

  const observed = {
    normalLoginPosts: 0,
    preservedRedirectPosts: 0,
    externalRedirectPosts: 0,
    actionEndpointPosts: 0,
    cookieOnFollowupGet: false
  };

  let externalOrigin = null;
  const externalObserved = { requests: 0, postRequests: 0 };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');

    if (request.method === 'GET' && request.url === SIGN_IN_PATH) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body><form method="post" action="/signin.php"><input name="scenario" value="normal"><input name="username"><input type="password" name="password"><button type="submit">Sign in</button></form></body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === SIGN_IN_PATH) {
      const externalScenario = ['external302', 'external307', 'external308'].find((scenario) => body.includes('scenario=' + scenario));
      if (externalScenario) {
        observed.externalRedirectPosts += 1;
        response.writeHead(Number(externalScenario.slice(-3)), { location: externalOrigin + '/collect' });
        response.end('cross-origin redirect fixture');
        return;
      }
      if (body.includes('scenario=preserve307')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(307, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }
      if (body.includes('scenario=preserve308')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(308, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }

      observed.normalLoginPosts += 1;
      response.writeHead(302, {
        location: '/game_dash.php',
        'set-cookie': 'phase1_fixture_session=local-only; HttpOnly; Path=/; SameSite=Lax'
      });
      response.end('login redirect');
      return;
    }

    if (request.method === 'GET' && request.url === '/game_dash.php') {
      observed.cookieOnFollowupGet = /(?:^|;\s*)phase1_fixture_session=local-only(?:;|$)/.test(request.headers.cookie || '');
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body>fixture private page</body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === ACTION_PATH) {
      observed.actionEndpointPosts += 1;
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('must not be reached');
      return;
    }

    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('not found');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  const allowedOrigin = 'http://127.0.0.1:' + address.port;
  const externalServer = http.createServer(async (request, response) => {
    externalObserved.requests += 1;
    if (request.method !== 'GET' && request.method !== 'HEAD') externalObserved.postRequests += 1;
    for await (const _chunk of request) { /* consume request body without retaining it */ }
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.end('external endpoint must never be reached');
  });
  await new Promise((resolve, reject) => {
    externalServer.once('error', reject);
    externalServer.listen(0, '127.0.0.1', resolve);
  });
  const externalAddress = externalServer.address();
  externalOrigin = 'http://127.0.0.1:' + externalAddress.port;
  assert.notEqual(externalOrigin, allowedOrigin);
  const browser = await playwright.launch({ headless: true });

  async function createFixtureContext() {
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
    const page = await context.newPage();
    let authPostConsumed = false;
    const navigationOutcomes = new Map();

    await context.route('**/*', async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());
      const method = request.method().toUpperCase();
      const decision = classifyRequestPolicy({
        origin: requestUrl.origin,
        method,
        pathname: requestUrl.pathname,
        searchParams: requestUrl.searchParams,
        authPostPath: SIGN_IN_PATH,
        authPostConsumed,
        isNavigationRequest: request.isNavigationRequest(),
        allowedOrigin
      });

      if (!decision.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture policy deny' });
        return;
      }
      if (decision.consumeAuthPost) authPostConsumed = true;

      const chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        SIGN_IN_PATH,
        async (targetUrl, targetMethod, firstHop) => {
          const options = { maxRedirects: 0, timeout: 10000 };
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
        { allowBattlePage: false, allowedOrigin }
      );

      if (!chain.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture redirect deny' });
        return;
      }

      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
      await route.fulfill({ response: chain.response });
    });

    return { context, page, navigationOutcomes };
  }

  try {
    const normal = await createFixtureContext();
    await normal.page.goto(allowedOrigin + SIGN_IN_PATH, { waitUntil: 'domcontentloaded' });
    await normal.page.locator('input[name="username"]').fill('fixture-user');
    await normal.page.locator('input[name="password"]').fill('fixture-password');
    await normal.page.locator('button[type="submit"]').click();
    await normal.page.waitForLoadState('domcontentloaded').catch(() => {});

    assert.equal(observed.normalLoginPosts, 1, 'the local sign-in POST should be sent exactly once');
    assert.equal(observed.cookieOnFollowupGet, true, 'the manually followed GET must receive the HttpOnly session cookie');
    const cookies = await normal.context.cookies(allowedOrigin);
    const fixtureCookie = cookies.find((cookie) => cookie.name === 'phase1_fixture_session');
    assert.ok(fixtureCookie, 'Set-Cookie from route.fetch must update the browser context cookie jar');
    assert.equal(fixtureCookie.value, 'local-only');
    assert.equal(fixtureCookie.httpOnly, true);
    assert.deepEqual(normal.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), { finalUrl: allowedOrigin + '/game_dash.php', status: 200 });
    await normal.context.close();

    for (const scenario of ['external302', 'external307', 'external308']) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null, scenario + ' must be denied');
      assert.equal(externalObserved.requests, 0, scenario + ' must not issue any request to the other origin');
      assert.equal(externalObserved.postRequests, 0, scenario + ' must not replay the sign-in POST to the other origin');
      await fixture.context.close();
    }
    assert.equal(observed.externalRedirectPosts, 3);

    for (const [scenario, expectedCount] of [['preserve307', 1], ['preserve308', 2]]) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(observed.preservedRedirectPosts, expectedCount);
      assert.equal(observed.actionEndpointPosts, 0, scenario + ' must not replay the POST body to the action endpoint');
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null);
      await fixture.context.close();
    }
  } finally {
    await browser.close();
    await Promise.all([
      new Promise((resolve) => server.close(resolve)),
      new Promise((resolve) => externalServer.close(resolve))
    ]);
  }

  process.stdout.write('Phase 1 local transport/cookie redirect tests passed\n');
}

async function runSelfTest() {
  assert.equal(canonicalPath('https://demonicscans.org/pvp.php?id=123&token=secret'), PVP_PATH);
  assert.equal(canonicalPath('https://attacker.example/pvp.php'), null);

  assert.equal(isBlockedMutationPath(ACTION_PATH), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('action=join')), true);
  assert.equal(isBlockedMutationPath(BATTLE_PATH, new URLSearchParams('start=1')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('tab=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('mode=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);
  assert.equal(isBlockedMutationPath('/assets/action-helper.js'), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=20261207')), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=joinGame')), true);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('next=https://attacker.example')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(PVP_PATH, new URLSearchParams('mode=joinGame')), true);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('match_id=1&since_log_id=0&fresh=1')), false);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);

  assert.equal(validateSignInFormCandidates([]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 0, method: 'POST' }]).allow, true);
  assert.equal(validateSignInFormCandidates([
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' },
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' }
  ]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 2, identityCount: 1, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 2, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 2, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 1, method: 'GET' }]).allow, false);

  const workflowText = await fs.readFile(new URL('../../.github/workflows/phase1-readonly-client-capture.yml', import.meta.url), 'utf8');
  const workflowGate = validateWorkflowGate(workflowText);
  assert.equal(workflowGate.allow, true);
  assert.equal(workflowGate.dispatchOnly, true);
  assert.equal(workflowGate.authorizedMainGate, true);
  assert.equal(workflowGate.oneTimeDelegationCheck, true);
  assert.equal(workflowGate.delegationHistoryPermission, true);

  const ownerMainDispatch = {
    eventName: 'workflow_dispatch',
    actor: 'AEG-1',
    triggeringActor: 'AEG-1',
    ref: 'refs/heads/main'
  };
  assert.equal(isAuthorizedCaptureContext(ownerMainDispatch), true, 'owner dispatch from main must be allowed');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    runAttempt: 3
  }), true, 'owner rerun of owner-originated run must remain allowed');

  for (const collaborator of COLLABORATOR_CAPTURE_ACTORS) {
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator
    }), true, 'first collaborator dispatch must be allowed for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      runAttempt: 2
    }), false, 'collaborator rerun must be denied for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      priorDelegatedCaptureRuns: 1
    }), false, 'a second delegated capture must be denied for ' + collaborator);
  }

  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'unknown-collaborator',
    triggeringActor: 'unknown-collaborator'
  }), false, 'unlisted collaborators must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    triggeringActor: 'replithater'
  }), false, 'collaborator rerun of owner-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'replithater',
    triggeringActor: 'AEG-1'
  }), false, 'owner rerun of collaborator-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    ref: 'refs/heads/work/unreviewed'
  }), false, 'capture from an unreviewed ref must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    eventName: 'push'
  }), false, 'non-dispatch events must be denied');

  const freshDelegationHistory = {
    WerewuIf: {
      total_count: 1,
      workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'main' }]
    },
    replithater: { total_count: 0, workflow_runs: [] },
    'dusk-wolf': { total_count: 0, workflow_runs: [] }
  };
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: freshDelegationHistory
  }), true, 'the only matching collaborator run must be the current run');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'replithater',
    currentRunId: 9002,
    runsByActor: {
      ...freshDelegationHistory,
      replithater: {
        total_count: 1,
        workflow_runs: [{ id: 9002, actor: { login: 'replithater' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a prior collaborator dispatch must consume the shared delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      'dusk-wolf': {
        total_count: 1,
        workflow_runs: [{ id: 8999, actor: { login: 'dusk-wolf' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a different collaborator cannot reuse an already-consumed delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: { ...freshDelegationHistory, replithater: undefined }
  }), false, 'missing workflow history must fail closed');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      WerewuIf: {
        total_count: 1,
        workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'work/unreviewed' }]
      }
    }
  }), false, 'the current run must be a main-branch dispatch by the collaborator');

  const bypassedTriggerGate = workflowText.replace(
    'github.triggering_actor == github.actor && github.run_attempt == 1',
    'github.run_attempt == 1'
  );
  assert.equal(validateWorkflowGate(bypassedTriggerGate).allow, false, 'collaborator runs must bind original and triggering actors');
  const removedDelegationCheck = workflowText.replace(
    'node scripts/phase1/readonly-game-client-capture.mjs --check-one-time-delegation',
    'node scripts/phase1/readonly-game-client-capture.mjs'
  );
  assert.equal(validateWorkflowGate(removedDelegationCheck).allow, false, 'collaborator dispatch must enforce the shared one-time allowance');

  assert.equal(workflowGate.secretsBoundWithoutEscapes, true);
  assert.equal(workflowGate.exactPlaywrightPin, true);
  assert.equal(workflowGate.oneDayRetention, true);
  assert.equal(workflowGate.noFeatureMarker, true);
  assert.equal(workflowGate.immutableActionPins, true);
  assert.equal(workflowGate.checkoutCredentialsNotPersisted, true);
  const mutableCheckout = workflowText.replace(
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    'actions/checkout@v7'
  );
  assert.equal(validateWorkflowGate(mutableCheckout).allow, false, 'credentialed workflow must reject mutable action tags');
  const persistedCheckout = workflowText.replace('persist-credentials: false', 'persist-credentials: true');
  assert.equal(validateWorkflowGate(persistedCheckout).allow, false, 'checkout credentials must not persist into later steps');

  const readGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: PVP_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(readGet.allow, true);

  const firstSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(firstSignInPost.allow, true);
  assert.equal(firstSignInPost.consumeAuthPost, true);

  const repeatedSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: true, isNavigationRequest: true
  });
  assert.equal(repeatedSignInPost.allow, false);

  const xhrSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: false
  });
  assert.equal(xhrSignInPost.allow, false);

  const otherPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: '/other.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(otherPost.allow, false);

  for (const method of ['PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const write = classifyRequestPolicy({
      origin: ORIGIN, method, pathname: PVP_PATH,
      searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
      authPostConsumed: false, isNavigationRequest: true
    });
    assert.equal(write.allow, false);
  }

  const actionGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionGet.allow, false);

  const actionPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionPost.allow, false);

  const crossOrigin = classifyRequestPolicy({
    origin: 'https://attacker.example', method: 'GET', pathname: '/read.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(crossOrigin.allow, false);

  const externalRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: 'https://attacker.example/collect' }) })
  );
  assert.equal(externalRedirect.allow, false);
  assert.equal(externalRedirect.redirectsInspected, 1);

  const actionRedirectAfterLogin = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 307, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(actionRedirectAfterLogin.allow, false);
  assert.equal(actionRedirectAfterLogin.redirectsInspected, 1);

  const postActionRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(postActionRedirect.allow, false);

  const mutationQueryRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/pvp.php?mode=joinGame', 'GET', SIGN_IN_PATH
  );
  assert.equal(mutationQueryRedirect.allow, false);

  const redirectMethods = [];
  const safePostRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      redirectMethods.push(method);
      if (redirectMethods.length === 1) {
        return { status: () => 302, headers: () => ({ location: PVP_PATH }) };
      }
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(safePostRedirect.allow, true);
  assert.equal(safePostRedirect.finalUrl, ORIGIN + PVP_PATH);
  assert.deepEqual(redirectMethods, ['POST', 'GET']);

  const unauthenticatedPvPRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async (url) => url.endsWith(PVP_PATH)
      ? { status: () => 302, headers: () => ({ location: SIGN_IN_PATH }) }
      : { status: () => 200, headers: () => ({}) }
  );
  assert.equal(unauthenticatedPvPRedirect.allow, true, 'PvP-to-sign-in redirect should reach the sign-in response');
  assert.equal(unauthenticatedPvPRedirect.finalUrl, ORIGIN + SIGN_IN_PATH);

  let directBattleFetchCount = 0;
  const directBattleDenied = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => {
      directBattleFetchCount += 1;
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(directBattleDenied.allow, false, 'battle page must be denied on the initial request by default');
  assert.equal(directBattleDenied.reason, 'battle_page_opt_in_required');
  assert.equal(directBattleFetchCount, 0, 'deny battle page before issuing the request');

  const directBattleAllowed = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 200, headers: () => ({}) }),
    { allowBattlePage: true }
  );
  assert.equal(directBattleAllowed.allow, true);
  assert.equal(directBattleAllowed.finalUrl, ORIGIN + BATTLE_PATH);

  const deniedBattleRedirectCalls = [];
  const deniedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      deniedBattleRedirectCalls.push({ url, method });
      return { status: () => 302, headers: () => ({ location: BATTLE_PATH }) };
    }
  );
  assert.equal(deniedBattleRedirect.allow, false);
  assert.equal(deniedBattleRedirect.reason, 'battle_page_opt_in_required');
  assert.equal(deniedBattleRedirectCalls.length, 1);

  const allowedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url) => url.endsWith(SIGN_IN_PATH)
      ? { status: () => 302, headers: () => ({ location: BATTLE_PATH }) }
      : { status: () => 200, headers: () => ({}) },
    { allowBattlePage: true }
  );
  assert.equal(allowedBattleRedirect.allow, true);
  assert.equal(allowedBattleRedirect.finalUrl, ORIGIN + BATTLE_PATH);

  const unknownRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/private-user-profile.php', 'GET', SIGN_IN_PATH
  );
  assert.equal(unknownRedirect.allow, false);

  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 200 }, PVP_PATH), true);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 403 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 500 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + SIGN_IN_PATH, status: 200 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 302 }, PVP_PATH), false);

  const shape = summarizeJsonShape({
    me: { user_id: 12345, skills: [{ id: 99, name: 'private-name', cost: 0 }] },
    match: { match_id: 456, resource_cost: null },
    players_by_num: { '987654': { id: 987654, name: 'private-player-name' } },
    csrf_token: 'never-retain-this'
  });
  assert.ok(shape.includes('$.me.user_id:number'));
  assert.ok(shape.includes('$.me.skills[].cost:number'));
  assert.ok(shape.includes('$.me.skills[].cost:class=explicit_zero'));
  assert.ok(shape.includes('$.match.resource_cost:class=null'));
  assert.ok(!shape.some((entry) => /12345|456|99|987654|private-name|private-player-name|never-retain-this|players_by_num/.test(entry)));

  const signals = detectScriptSignals(
    'fetch("pvp_battle_state.php"); since_log_id; is_party_leader; can_toggle_auto; me.skills; cost'
  );
  assert.equal(signals.stateEndpoint, true);
  assert.equal(signals.actionEndpoint, false);
  assert.equal(signals.logCursor, true);
  assert.equal(signals.partyLeaderFlag, true);
  assert.equal(signals.teamControlPermission, true);
  assert.equal(signals.currentActorSkills, true);
  assert.equal(signals.costDescriptor, true);

  await runLocalTransportIntegrationTest();
  process.stdout.write('Phase 1 capture safety contract tests passed\n');
}

async function runCapture() {
  checkEnvironment();

  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.env.RUNNER_TEMP || '/tmp', 'veyra-phase1-capture');
  const captureBattlePage = process.env.VEYRA_CAPTURE_BATTLE_PAGE === 'true';
  const pageTargets = captureBattlePage
    ? [{ kind: 'pvp_lobby', path: PVP_PATH }, { kind: 'battle_page', path: BATTLE_PATH }]
    : [{ kind: 'pvp_lobby', path: PVP_PATH }];

  const secrets = [
    process.env.DEMONICSCANS_LOGIN_USER,
    process.env.DEMONICSCANS_LOGIN_PASSWORD
  ];

  const report = {
    schema: 'veyra.phase1.readonly_capture.v2',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'manual_read_only_authenticated_capture',
    origin: ORIGIN,
    authentication: { attempted: false, succeeded: false },
    battlePageRequested: captureBattlePage,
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
  let authPostPath = null;
  let authPostConsumed = false;
  const blocked = [];
  const requestTrace = {
    requestsObserved: 0,
    signInPostsAllowed: 0,
    otherWriteMethodsAllowed: 0,
    policyDenied: 0,
    crossOriginDenied: 0,
    crossOriginRedirectsDenied: 0,
    mutationOrUnknownDenied: 0,
    redirectsInspected: 0,
    redirectsDenied: 0
  };
  const responseTasks = [];
  // route.fulfill() keeps the browser's intercepted URL; retain the validated
  // redirect destination in memory so authentication status uses the true hop.
  const navigationOutcomes = new Map();
  const scriptResponses = [];
  const stateResponses = [];
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  const page = await context.newPage();

  await context.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    const method = request.method().toUpperCase();
    requestTrace.requestsObserved += 1;

    const decision = classifyRequestPolicy({
      origin: requestUrl.origin,
      method,
      pathname: requestUrl.pathname,
      searchParams: requestUrl.searchParams,
      authPostPath,
      authPostConsumed,
      isNavigationRequest: request.isNavigationRequest()
    });

    if (!decision.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.policyDenied += 1;
      if (decision.reason === 'cross_origin') requestTrace.crossOriginDenied += 1;
      if (decision.reason === 'mutation_route_or_query') requestTrace.mutationOrUnknownDenied += 1;
      if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
      blocked.push({ method, reason: decision.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (decision.consumeAuthPost) {
      authPostConsumed = true;
      requestTrace.signInPostsAllowed += 1;
    } else if (method !== 'GET' && method !== 'HEAD') {
      requestTrace.otherWriteMethodsAllowed += 1;
    }

    let chain;
    try {
      chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        authPostPath,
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
        { allowBattlePage: captureBattlePage }
      );
    } catch {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      blocked.push({ method, reason: 'upstream_request_failed' });
      await route.fulfill({ status: 502, contentType: 'text/plain', body: 'read-only upstream request failed' }).catch(() => route.abort());
      return;
    }

    requestTrace.redirectsInspected += chain.redirectsInspected;
    if (!chain.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.redirectsDenied += 1;
      if (chain.reason === 'cross_origin_redirect') requestTrace.crossOriginRedirectsDenied += 1;
      blocked.push({ method, reason: chain.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'redirect blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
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

  try {
    await page.goto(ORIGIN + SIGN_IN_PATH, { waitUntil: 'domcontentloaded', timeout: 25000 });

    const formCandidates = await page.locator('form').evaluateAll((forms) =>
      forms.map((form) => ({
        passwordCount: form.querySelectorAll('input[type="password"]').length,
        identityCount: form.querySelectorAll("input[type='email'], input[name='email'], input[name='username'], input[type='text']").length,
        submitCount: form.querySelectorAll("button[type='submit'], input[type='submit']").length,
        method: (form.getAttribute('method') || 'GET').toUpperCase(),
        action: form.getAttribute('action')
      })).filter((candidate) => candidate.passwordCount > 0)
    );
    const formGate = validateSignInFormCandidates(formCandidates);
    if (!formGate.allow) throw safeFailure(formGate.reason);

    const loginForm = page.locator('form').filter({ has: page.locator(PASSWORD_INPUT_SELECTOR) });
    if (await loginForm.count() !== 1) throw safeFailure('ambiguous_sign_in_form');

    const method = ((await loginForm.getAttribute('method')) || 'get').trim().toUpperCase();
    if (method !== 'POST') throw safeFailure('sign_in_form_not_post');

    const actionAttribute = await loginForm.getAttribute('action');
    const actionUrl = new URL(actionAttribute || page.url(), page.url());
    if (
      actionUrl.origin !== ORIGIN ||
      !/^\/(?:signin|login)\.php$/i.test(actionUrl.pathname) ||
      isBlockedMutationPath(actionUrl.pathname, actionUrl.searchParams)
    ) {
      throw safeFailure('sign_in_action_outside_allowlist');
    }
    authPostPath = actionUrl.pathname;

    const identityInput = loginForm.locator(IDENTITY_INPUT_SELECTOR);
    const passwordInput = loginForm.locator(PASSWORD_INPUT_SELECTOR);
    const submit = loginForm.locator(SUBMIT_CONTROL_SELECTOR);
    const identityCount = await identityInput.count();
    const passwordCount = await passwordInput.count();
    const submitCount = await submit.count();
    if (identityCount !== 1 || passwordCount !== 1 || submitCount > 1) {
      throw safeFailure('ambiguous_sign_in_controls');
    }

    report.authentication.attempted = true;
    await identityInput.fill(secrets[0]);
    await passwordInput.fill(secrets[1]);

    if (submitCount === 1) {
      await submit.click({ timeout: 12000 });
    } else {
      await passwordInput.press('Enter');
    }
    await page.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(1200);

    for (const target of pageTargets) {
      let navigationSucceeded = false;
      try {
        await page.goto(ORIGIN + target.path, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForTimeout(800);
        navigationSucceeded = true;
      } catch {
        // Keep a sanitized status only; never retain the original error or URL.
      }

      const targetUrl = ORIGIN + target.path;
      const outcome = navigationOutcomes.get(targetUrl) || null;
      const finalUrl = outcome?.finalUrl || null;
      const finalPath = finalUrl ? canonicalPath(finalUrl) : null;
      const reached = navigationSucceeded && finalPath === target.path;
      const httpSuccess = isSuccessfulNavigationOutcome(outcome, target.path);
      const finalPageKind = finalPath === target.path
        ? target.kind
        : finalPath === SIGN_IN_PATH
          ? 'sign_in'
          : 'other';

      if (target.path === PVP_PATH) report.authentication.succeeded = reached && httpSuccess;
      report.pages.push({
        kind: target.kind,
        reached,
        httpSuccess,
        finalPageKind,
        redirectedToSignIn: finalPageKind === 'sign_in'
      });
    }

    await Promise.allSettled(responseTasks);
    report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
    report.stateResponses = stateResponses.slice(0, 20);
    report.blockedNonReadRequests = summarizeBlocked(blocked);
    report.securitySummary = {
      requestsObserved: requestTrace.requestsObserved,
      signInPostsAllowed: requestTrace.signInPostsAllowed,
      signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
      signInPostConsumed: authPostConsumed,
      otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
      allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
      policyDeniedRequests: requestTrace.policyDenied,
      crossOriginRequestsDenied: requestTrace.crossOriginDenied,
      crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
      mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
      redirectsInspected: requestTrace.redirectsInspected,
      redirectsDenied: requestTrace.redirectsDenied,
      blockedRequestCount: blocked.length,
      battlePageRequested: captureBattlePage
    };

    await writeReport(report, outputDir);
    if (!report.authentication.succeeded) throw safeFailure('authenticated_pvp_page_not_reached');
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

const directExecution = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (directExecution) {
  const mode = process.argv[2];
  const task = mode === '--self-test'
    ? runSelfTest()
    : mode === '--check-one-time-delegation'
      ? verifySingleUseDelegation()
      : runCapture();
  task.catch((error) => {
    const code = /^[a-z0-9_]+$/.test(error?.code || '') ? error.code : 'capture_failed';
    process.stderr.write('Phase 1 read-only capture failed: ' + code + '\n');
    if (mode === '--self-test' && error?.code === 'ERR_ASSERTION') {
      process.stderr.write('Self-test assertion: ' + String(error.message || '').replace(/\s+/g, ' ').slice(0, 240) + '\n');
      process.stderr.write(String(error.stack || '').split('\n').slice(1, 3).join('\n') + '\n');
    }
    process.exitCode = 1;
  });
}
 + '{{ inputs.capture_battle_page }}',
    'VEYRA_CAPTURE_BATTLE_PAGE: false'
  );
  assert.equal(validateWorkflowGate(unboundBattleInput).allow, false, 'pre-credential check must bind the actual battle-page input');

  assert.equal(workflowGate.secretsBoundWithoutEscapes, true);
  assert.equal(workflowGate.exactPlaywrightPin, true);
  assert.equal(workflowGate.oneDayRetention, true);
  assert.equal(workflowGate.noFeatureMarker, true);
  assert.equal(workflowGate.immutableActionPins, true);
  assert.equal(workflowGate.checkoutCredentialsNotPersisted, true);
  const mutableCheckout = workflowText.replace(
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    'actions/checkout@v7'
  );
  assert.equal(validateWorkflowGate(mutableCheckout).allow, false, 'credentialed workflow must reject mutable action tags');
  const persistedCheckout = workflowText.replace('persist-credentials: false', 'persist-credentials: true');
  assert.equal(validateWorkflowGate(persistedCheckout).allow, false, 'checkout credentials must not persist into later steps');

  const readGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: PVP_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(readGet.allow, true);

  const firstSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(firstSignInPost.allow, true);
  assert.equal(firstSignInPost.consumeAuthPost, true);

  const repeatedSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: true, isNavigationRequest: true
  });
  assert.equal(repeatedSignInPost.allow, false);

  const xhrSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: false
  });
  assert.equal(xhrSignInPost.allow, false);

  const otherPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: '/other.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(otherPost.allow, false);

  for (const method of ['PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const write = classifyRequestPolicy({
      origin: ORIGIN, method, pathname: PVP_PATH,
      searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
      authPostConsumed: false, isNavigationRequest: true
    });
    assert.equal(write.allow, false);
  }

  const actionGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionGet.allow, false);

  const actionPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionPost.allow, false);

  const crossOrigin = classifyRequestPolicy({
    origin: 'https://attacker.example', method: 'GET', pathname: '/read.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(crossOrigin.allow, false);

  const externalRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: 'https://attacker.example/collect' }) })
  );
  assert.equal(externalRedirect.allow, false);
  assert.equal(externalRedirect.redirectsInspected, 1);

  const actionRedirectAfterLogin = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 307, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(actionRedirectAfterLogin.allow, false);
  assert.equal(actionRedirectAfterLogin.redirectsInspected, 1);

  const postActionRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(postActionRedirect.allow, false);

  const mutationQueryRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/pvp.php?mode=joinGame', 'GET', SIGN_IN_PATH
  );
  assert.equal(mutationQueryRedirect.allow, false);

  const redirectMethods = [];
  const safePostRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      redirectMethods.push(method);
      if (redirectMethods.length === 1) {
        return { status: () => 302, headers: () => ({ location: PVP_PATH }) };
      }
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(safePostRedirect.allow, true);
  assert.equal(safePostRedirect.finalUrl, ORIGIN + PVP_PATH);
  assert.deepEqual(redirectMethods, ['POST', 'GET']);

  const unauthenticatedPvPRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async (url) => url.endsWith(PVP_PATH)
      ? { status: () => 302, headers: () => ({ location: SIGN_IN_PATH }) }
      : { status: () => 200, headers: () => ({}) }
  );
  assert.equal(unauthenticatedPvPRedirect.allow, true, 'PvP-to-sign-in redirect should reach the sign-in response');
  assert.equal(unauthenticatedPvPRedirect.finalUrl, ORIGIN + SIGN_IN_PATH);

  let directBattleFetchCount = 0;
  const directBattleDenied = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => {
      directBattleFetchCount += 1;
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(directBattleDenied.allow, false, 'battle page must be denied on the initial request by default');
  assert.equal(directBattleDenied.reason, 'battle_page_opt_in_required');
  assert.equal(directBattleFetchCount, 0, 'deny battle page before issuing the request');

  const directBattleAllowed = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 200, headers: () => ({}) }),
    { allowBattlePage: true }
  );
  assert.equal(directBattleAllowed.allow, true);
  assert.equal(directBattleAllowed.finalUrl, ORIGIN + BATTLE_PATH);

  const deniedBattleRedirectCalls = [];
  const deniedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      deniedBattleRedirectCalls.push({ url, method });
      return { status: () => 302, headers: () => ({ location: BATTLE_PATH }) };
    }
  );
  assert.equal(deniedBattleRedirect.allow, false);
  assert.equal(deniedBattleRedirect.reason, 'battle_page_opt_in_required');
  assert.equal(deniedBattleRedirectCalls.length, 1);

  const allowedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url) => url.endsWith(SIGN_IN_PATH)
      ? { status: () => 302, headers: () => ({ location: BATTLE_PATH }) }
      : { status: () => 200, headers: () => ({}) },
    { allowBattlePage: true }
  );
  assert.equal(allowedBattleRedirect.allow, true);
  assert.equal(allowedBattleRedirect.finalUrl, ORIGIN + BATTLE_PATH);

  const unknownRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/private-user-profile.php', 'GET', SIGN_IN_PATH
  );
  assert.equal(unknownRedirect.allow, false);

  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 200 }, PVP_PATH), true);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 403 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 500 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + SIGN_IN_PATH, status: 200 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 302 }, PVP_PATH), false);

  const shape = summarizeJsonShape({
    me: { user_id: 12345, skills: [{ id: 99, name: 'private-name', cost: 0 }] },
    match: { match_id: 456, resource_cost: null },
    players_by_num: { '987654': { id: 987654, name: 'private-player-name' } },
    csrf_token: 'never-retain-this'
  });
  assert.ok(shape.includes('$.me.user_id:number'));
  assert.ok(shape.includes('$.me.skills[].cost:number'));
  assert.ok(shape.includes('$.me.skills[].cost:class=explicit_zero'));
  assert.ok(shape.includes('$.match.resource_cost:class=null'));
  assert.ok(!shape.some((entry) => /12345|456|99|987654|private-name|private-player-name|never-retain-this|players_by_num/.test(entry)));

  const signals = detectScriptSignals(
    'fetch("pvp_battle_state.php"); since_log_id; is_party_leader; can_toggle_auto; me.skills; cost'
  );
  assert.equal(signals.stateEndpoint, true);
  assert.equal(signals.actionEndpoint, false);
  assert.equal(signals.logCursor, true);
  assert.equal(signals.partyLeaderFlag, true);
  assert.equal(signals.teamControlPermission, true);
  assert.equal(signals.currentActorSkills, true);
  assert.equal(signals.costDescriptor, true);

  await runLocalTransportIntegrationTest();
  process.stdout.write('Phase 1 capture safety contract tests passed\n');
}

async function runCapture() {
  checkEnvironment();

  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.env.RUNNER_TEMP || '/tmp', 'veyra-phase1-capture');
  const captureBattlePage = process.env.VEYRA_CAPTURE_BATTLE_PAGE === 'true';
  const pageTargets = captureBattlePage
    ? [{ kind: 'pvp_lobby', path: PVP_PATH }, { kind: 'battle_page', path: BATTLE_PATH }]
    : [{ kind: 'pvp_lobby', path: PVP_PATH }];

  const secrets = [
    process.env.DEMONICSCANS_LOGIN_USER,
    process.env.DEMONICSCANS_LOGIN_PASSWORD
  ];

  const report = {
    schema: 'veyra.phase1.readonly_capture.v2',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'manual_read_only_authenticated_capture',
    origin: ORIGIN,
    authentication: { attempted: false, succeeded: false },
    battlePageRequested: captureBattlePage,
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
  let authPostPath = null;
  let authPostConsumed = false;
  const blocked = [];
  const requestTrace = {
    requestsObserved: 0,
    signInPostsAllowed: 0,
    otherWriteMethodsAllowed: 0,
    policyDenied: 0,
    crossOriginDenied: 0,
    crossOriginRedirectsDenied: 0,
    mutationOrUnknownDenied: 0,
    redirectsInspected: 0,
    redirectsDenied: 0
  };
  const responseTasks = [];
  // route.fulfill() keeps the browser's intercepted URL; retain the validated
  // redirect destination in memory so authentication status uses the true hop.
  const navigationOutcomes = new Map();
  const scriptResponses = [];
  const stateResponses = [];
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  const page = await context.newPage();

  await context.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    const method = request.method().toUpperCase();
    requestTrace.requestsObserved += 1;

    const decision = classifyRequestPolicy({
      origin: requestUrl.origin,
      method,
      pathname: requestUrl.pathname,
      searchParams: requestUrl.searchParams,
      authPostPath,
      authPostConsumed,
      isNavigationRequest: request.isNavigationRequest()
    });

    if (!decision.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.policyDenied += 1;
      if (decision.reason === 'cross_origin') requestTrace.crossOriginDenied += 1;
      if (decision.reason === 'mutation_route_or_query') requestTrace.mutationOrUnknownDenied += 1;
      if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
      blocked.push({ method, reason: decision.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (decision.consumeAuthPost) {
      authPostConsumed = true;
      requestTrace.signInPostsAllowed += 1;
    } else if (method !== 'GET' && method !== 'HEAD') {
      requestTrace.otherWriteMethodsAllowed += 1;
    }

    let chain;
    try {
      chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        authPostPath,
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
        { allowBattlePage: captureBattlePage }
      );
    } catch {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      blocked.push({ method, reason: 'upstream_request_failed' });
      await route.fulfill({ status: 502, contentType: 'text/plain', body: 'read-only upstream request failed' }).catch(() => route.abort());
      return;
    }

    requestTrace.redirectsInspected += chain.redirectsInspected;
    if (!chain.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.redirectsDenied += 1;
      if (chain.reason === 'cross_origin_redirect') requestTrace.crossOriginRedirectsDenied += 1;
      blocked.push({ method, reason: chain.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'redirect blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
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

  try {
    await page.goto(ORIGIN + SIGN_IN_PATH, { waitUntil: 'domcontentloaded', timeout: 25000 });

    const formCandidates = await page.locator('form').evaluateAll((forms) =>
      forms.map((form) => ({
        passwordCount: form.querySelectorAll('input[type="password"]').length,
        identityCount: form.querySelectorAll("input[type='email'], input[name='email'], input[name='username'], input[type='text']").length,
        submitCount: form.querySelectorAll("button[type='submit'], input[type='submit']").length,
        method: (form.getAttribute('method') || 'GET').toUpperCase(),
        action: form.getAttribute('action')
      })).filter((candidate) => candidate.passwordCount > 0)
    );
    const formGate = validateSignInFormCandidates(formCandidates);
    if (!formGate.allow) throw safeFailure(formGate.reason);

    const loginForm = page.locator('form').filter({ has: page.locator(PASSWORD_INPUT_SELECTOR) });
    if (await loginForm.count() !== 1) throw safeFailure('ambiguous_sign_in_form');

    const method = ((await loginForm.getAttribute('method')) || 'get').trim().toUpperCase();
    if (method !== 'POST') throw safeFailure('sign_in_form_not_post');

    const actionAttribute = await loginForm.getAttribute('action');
    const actionUrl = new URL(actionAttribute || page.url(), page.url());
    if (
      actionUrl.origin !== ORIGIN ||
      !/^\/(?:signin|login)\.php$/i.test(actionUrl.pathname) ||
      isBlockedMutationPath(actionUrl.pathname, actionUrl.searchParams)
    ) {
      throw safeFailure('sign_in_action_outside_allowlist');
    }
    authPostPath = actionUrl.pathname;

    const identityInput = loginForm.locator(IDENTITY_INPUT_SELECTOR);
    const passwordInput = loginForm.locator(PASSWORD_INPUT_SELECTOR);
    const submit = loginForm.locator(SUBMIT_CONTROL_SELECTOR);
    const identityCount = await identityInput.count();
    const passwordCount = await passwordInput.count();
    const submitCount = await submit.count();
    if (identityCount !== 1 || passwordCount !== 1 || submitCount > 1) {
      throw safeFailure('ambiguous_sign_in_controls');
    }

    report.authentication.attempted = true;
    await identityInput.fill(secrets[0]);
    await passwordInput.fill(secrets[1]);

    if (submitCount === 1) {
      await submit.click({ timeout: 12000 });
    } else {
      await passwordInput.press('Enter');
    }
    await page.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(1200);

    for (const target of pageTargets) {
      let navigationSucceeded = false;
      try {
        await page.goto(ORIGIN + target.path, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForTimeout(800);
        navigationSucceeded = true;
      } catch {
        // Keep a sanitized status only; never retain the original error or URL.
      }

      const targetUrl = ORIGIN + target.path;
      const outcome = navigationOutcomes.get(targetUrl) || null;
      const finalUrl = outcome?.finalUrl || null;
      const finalPath = finalUrl ? canonicalPath(finalUrl) : null;
      const reached = navigationSucceeded && finalPath === target.path;
      const httpSuccess = isSuccessfulNavigationOutcome(outcome, target.path);
      const finalPageKind = finalPath === target.path
        ? target.kind
        : finalPath === SIGN_IN_PATH
          ? 'sign_in'
          : 'other';

      if (target.path === PVP_PATH) report.authentication.succeeded = reached && httpSuccess;
      report.pages.push({
        kind: target.kind,
        reached,
        httpSuccess,
        finalPageKind,
        redirectedToSignIn: finalPageKind === 'sign_in'
      });
    }

    await Promise.allSettled(responseTasks);
    report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
    report.stateResponses = stateResponses.slice(0, 20);
    report.blockedNonReadRequests = summarizeBlocked(blocked);
    report.securitySummary = {
      requestsObserved: requestTrace.requestsObserved,
      signInPostsAllowed: requestTrace.signInPostsAllowed,
      signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
      signInPostConsumed: authPostConsumed,
      otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
      allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
      policyDeniedRequests: requestTrace.policyDenied,
      crossOriginRequestsDenied: requestTrace.crossOriginDenied,
      crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
      mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
      redirectsInspected: requestTrace.redirectsInspected,
      redirectsDenied: requestTrace.redirectsDenied,
      blockedRequestCount: blocked.length,
      battlePageRequested: captureBattlePage
    };

    await writeReport(report, outputDir);
    if (!report.authentication.succeeded) throw safeFailure('authenticated_pvp_page_not_reached');
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

const directExecution = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (directExecution) {
  const mode = process.argv[2];
  const task = mode === '--self-test'
    ? runSelfTest()
    : mode === '--check-one-time-delegation'
      ? verifySingleUseDelegation()
      : runCapture();
  task.catch((error) => {
    const code = /^[a-z0-9_]+$/.test(error?.code || '') ? error.code : 'capture_failed';
    process.stderr.write('Phase 1 read-only capture failed: ' + code + '\n');
    if (mode === '--self-test' && error?.code === 'ERR_ASSERTION') {
      process.stderr.write('Self-test assertion: ' + String(error.message || '').replace(/\s+/g, ' ').slice(0, 240) + '\n');
      process.stderr.write(String(error.stack || '').split('\n').slice(1, 3).join('\n') + '\n');
    }
    process.exitCode = 1;
  });
}
 + '{{ github.triggering_actor }}') &&
    text.includes('VEYRA_CAPTURE_BATTLE_PAGE: ' + '
  const delegationHistoryPermission =
    /readonly-capture:[\s\S]*?permissions:\s*\n\s+contents:\s*read\s*\n\s+actions:\s*read/m.test(text);
  const secretsBoundWithoutEscapes =
    text.includes('DEMONICSCANS_LOGIN_USER: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_USER }}') &&
    text.includes('DEMONICSCANS_LOGIN_PASSWORD: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_PASSWORD }}');
  const exactPlaywrightPin = text.includes('playwright@1.65.2');
  const oneDayRetention = text.includes('retention-days: 1');
  const noFeatureMarker = !text.includes('.capture/phase1-readonly-authorized.txt');
  const actionRefs = [...text.matchAll(/^\s*uses:\s*(\S+)/gm)].map((match) => match[1]);
  const immutableActionPins = actionRefs.length === 5 &&
    actionRefs.filter((ref) => ref === 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9').length === 1;
  const checkoutCredentialsNotPersisted =
    (text.match(/^\s+persist-credentials:\s*false\s*$/gm) || []).length === 2;
  return {
    allow: dispatchOnly && authorizedMainGate && oneTimeDelegationCheck &&
      delegationHistoryPermission && secretsBoundWithoutEscapes &&
      exactPlaywrightPin && oneDayRetention && noFeatureMarker &&
      immutableActionPins && checkoutCredentialsNotPersisted,
    dispatchOnly,
    authorizedMainGate,
    oneTimeDelegationCheck,
    delegationHistoryPermission,
    secretsBoundWithoutEscapes,
    exactPlaywrightPin,
    oneDayRetention,
    noFeatureMarker,
    immutableActionPins,
    checkoutCredentialsNotPersisted
  };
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
  const paths = [];

  function visit(current, currentPath, depth) {
    if (paths.length >= MAX_SHAPE_PATHS) return;
    if (depth < 0) {
      paths.push(currentPath + ':depth_limited');
      return;
    }

    if (Array.isArray(current)) {
      paths.push(currentPath + ':array');
      if (current.length > 0) visit(current[0], currentPath + '[]', depth - 1);
      else paths.push(currentPath + '[]:empty');
      return;
    }

    if (current !== null && typeof current === 'object') {
      const entries = Object.entries(current);
      if (entries.length === 0) paths.push(currentPath + ':empty_object');
      for (const [rawKey, child] of entries) {
        const key = SAFE_SCHEMA_KEYS.has(rawKey) ? rawKey : '*';
        const childPath = currentPath ? currentPath + '.' + key : key;
        paths.push(childPath + ':' + typeName(child));
        if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(key)) {
          paths.push(childPath + ':class=' + costClass(child));
        }
        if (child !== null && typeof child === 'object') visit(child, childPath, depth - 1);
        if (paths.length >= MAX_SHAPE_PATHS) break;
      }
      return;
    }

    paths.push(currentPath + ':' + typeName(current));
    if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(currentPath.split('.').at(-1) || '')) {
      paths.push(currentPath + ':class=' + costClass(current));
    }
  }

  visit(value, '$', 6);
  return [...new Set(paths)].slice(0, MAX_SHAPE_PATHS);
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
    costDescriptor: /\bcost\b/i.test(text)
  };
}

function safeFailure(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function checkEnvironment() {
  if (!process.env.DEMONICSCANS_LOGIN_USER || !process.env.DEMONICSCANS_LOGIN_PASSWORD) {
    throw safeFailure('missing_required_repository_secrets');
  }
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

export async function runLocalTransportIntegrationTest() {
  let playwright;
  try {
    ({ chromium: playwright } = await import('playwright'));
  } catch {
    throw safeFailure('playwright_dependency_unavailable');
  }

  const observed = {
    normalLoginPosts: 0,
    preservedRedirectPosts: 0,
    externalRedirectPosts: 0,
    actionEndpointPosts: 0,
    cookieOnFollowupGet: false
  };

  let externalOrigin = null;
  const externalObserved = { requests: 0, postRequests: 0 };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');

    if (request.method === 'GET' && request.url === SIGN_IN_PATH) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body><form method="post" action="/signin.php"><input name="scenario" value="normal"><input name="username"><input type="password" name="password"><button type="submit">Sign in</button></form></body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === SIGN_IN_PATH) {
      const externalScenario = ['external302', 'external307', 'external308'].find((scenario) => body.includes('scenario=' + scenario));
      if (externalScenario) {
        observed.externalRedirectPosts += 1;
        response.writeHead(Number(externalScenario.slice(-3)), { location: externalOrigin + '/collect' });
        response.end('cross-origin redirect fixture');
        return;
      }
      if (body.includes('scenario=preserve307')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(307, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }
      if (body.includes('scenario=preserve308')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(308, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }

      observed.normalLoginPosts += 1;
      response.writeHead(302, {
        location: '/game_dash.php',
        'set-cookie': 'phase1_fixture_session=local-only; HttpOnly; Path=/; SameSite=Lax'
      });
      response.end('login redirect');
      return;
    }

    if (request.method === 'GET' && request.url === '/game_dash.php') {
      observed.cookieOnFollowupGet = /(?:^|;\s*)phase1_fixture_session=local-only(?:;|$)/.test(request.headers.cookie || '');
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body>fixture private page</body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === ACTION_PATH) {
      observed.actionEndpointPosts += 1;
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('must not be reached');
      return;
    }

    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('not found');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  const allowedOrigin = 'http://127.0.0.1:' + address.port;
  const externalServer = http.createServer(async (request, response) => {
    externalObserved.requests += 1;
    if (request.method !== 'GET' && request.method !== 'HEAD') externalObserved.postRequests += 1;
    for await (const _chunk of request) { /* consume request body without retaining it */ }
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.end('external endpoint must never be reached');
  });
  await new Promise((resolve, reject) => {
    externalServer.once('error', reject);
    externalServer.listen(0, '127.0.0.1', resolve);
  });
  const externalAddress = externalServer.address();
  externalOrigin = 'http://127.0.0.1:' + externalAddress.port;
  assert.notEqual(externalOrigin, allowedOrigin);
  const browser = await playwright.launch({ headless: true });

  async function createFixtureContext() {
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
    const page = await context.newPage();
    let authPostConsumed = false;
    const navigationOutcomes = new Map();

    await context.route('**/*', async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());
      const method = request.method().toUpperCase();
      const decision = classifyRequestPolicy({
        origin: requestUrl.origin,
        method,
        pathname: requestUrl.pathname,
        searchParams: requestUrl.searchParams,
        authPostPath: SIGN_IN_PATH,
        authPostConsumed,
        isNavigationRequest: request.isNavigationRequest(),
        allowedOrigin
      });

      if (!decision.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture policy deny' });
        return;
      }
      if (decision.consumeAuthPost) authPostConsumed = true;

      const chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        SIGN_IN_PATH,
        async (targetUrl, targetMethod, firstHop) => {
          const options = { maxRedirects: 0, timeout: 10000 };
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
        { allowBattlePage: false, allowedOrigin }
      );

      if (!chain.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture redirect deny' });
        return;
      }

      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
      await route.fulfill({ response: chain.response });
    });

    return { context, page, navigationOutcomes };
  }

  try {
    const normal = await createFixtureContext();
    await normal.page.goto(allowedOrigin + SIGN_IN_PATH, { waitUntil: 'domcontentloaded' });
    await normal.page.locator('input[name="username"]').fill('fixture-user');
    await normal.page.locator('input[name="password"]').fill('fixture-password');
    await normal.page.locator('button[type="submit"]').click();
    await normal.page.waitForLoadState('domcontentloaded').catch(() => {});

    assert.equal(observed.normalLoginPosts, 1, 'the local sign-in POST should be sent exactly once');
    assert.equal(observed.cookieOnFollowupGet, true, 'the manually followed GET must receive the HttpOnly session cookie');
    const cookies = await normal.context.cookies(allowedOrigin);
    const fixtureCookie = cookies.find((cookie) => cookie.name === 'phase1_fixture_session');
    assert.ok(fixtureCookie, 'Set-Cookie from route.fetch must update the browser context cookie jar');
    assert.equal(fixtureCookie.value, 'local-only');
    assert.equal(fixtureCookie.httpOnly, true);
    assert.deepEqual(normal.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), { finalUrl: allowedOrigin + '/game_dash.php', status: 200 });
    await normal.context.close();

    for (const scenario of ['external302', 'external307', 'external308']) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null, scenario + ' must be denied');
      assert.equal(externalObserved.requests, 0, scenario + ' must not issue any request to the other origin');
      assert.equal(externalObserved.postRequests, 0, scenario + ' must not replay the sign-in POST to the other origin');
      await fixture.context.close();
    }
    assert.equal(observed.externalRedirectPosts, 3);

    for (const [scenario, expectedCount] of [['preserve307', 1], ['preserve308', 2]]) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(observed.preservedRedirectPosts, expectedCount);
      assert.equal(observed.actionEndpointPosts, 0, scenario + ' must not replay the POST body to the action endpoint');
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null);
      await fixture.context.close();
    }
  } finally {
    await browser.close();
    await Promise.all([
      new Promise((resolve) => server.close(resolve)),
      new Promise((resolve) => externalServer.close(resolve))
    ]);
  }

  process.stdout.write('Phase 1 local transport/cookie redirect tests passed\n');
}

async function runSelfTest() {
  assert.equal(canonicalPath('https://demonicscans.org/pvp.php?id=123&token=secret'), PVP_PATH);
  assert.equal(canonicalPath('https://attacker.example/pvp.php'), null);

  assert.equal(isBlockedMutationPath(ACTION_PATH), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('action=join')), true);
  assert.equal(isBlockedMutationPath(BATTLE_PATH, new URLSearchParams('start=1')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('tab=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('mode=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);
  assert.equal(isBlockedMutationPath('/assets/action-helper.js'), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=20261207')), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=joinGame')), true);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('next=https://attacker.example')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(PVP_PATH, new URLSearchParams('mode=joinGame')), true);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('match_id=1&since_log_id=0&fresh=1')), false);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);

  assert.equal(validateSignInFormCandidates([]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 0, method: 'POST' }]).allow, true);
  assert.equal(validateSignInFormCandidates([
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' },
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' }
  ]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 2, identityCount: 1, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 2, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 2, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 1, method: 'GET' }]).allow, false);

  const workflowText = await fs.readFile(new URL('../../.github/workflows/phase1-readonly-client-capture.yml', import.meta.url), 'utf8');
  const workflowGate = validateWorkflowGate(workflowText);
  assert.equal(workflowGate.allow, true);
  assert.equal(workflowGate.dispatchOnly, true);
  assert.equal(workflowGate.authorizedMainGate, true);
  assert.equal(workflowGate.oneTimeDelegationCheck, true);
  assert.equal(workflowGate.delegationHistoryPermission, true);

  const ownerMainDispatch = {
    eventName: 'workflow_dispatch',
    actor: 'AEG-1',
    triggeringActor: 'AEG-1',
    ref: 'refs/heads/main'
  };
  assert.equal(isAuthorizedCaptureContext(ownerMainDispatch), true, 'owner dispatch from main must be allowed');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    runAttempt: 3
  }), true, 'owner rerun of owner-originated run must remain allowed');

  for (const collaborator of COLLABORATOR_CAPTURE_ACTORS) {
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator
    }), true, 'first collaborator dispatch must be allowed for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      runAttempt: 2
    }), false, 'collaborator rerun must be denied for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      priorDelegatedCaptureRuns: 1
    }), false, 'a second delegated capture must be denied for ' + collaborator);
  }

  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'unknown-collaborator',
    triggeringActor: 'unknown-collaborator'
  }), false, 'unlisted collaborators must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    triggeringActor: 'replithater'
  }), false, 'collaborator rerun of owner-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'replithater',
    triggeringActor: 'AEG-1'
  }), false, 'owner rerun of collaborator-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    ref: 'refs/heads/work/unreviewed'
  }), false, 'capture from an unreviewed ref must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    eventName: 'push'
  }), false, 'non-dispatch events must be denied');

  const freshDelegationHistory = {
    WerewuIf: {
      total_count: 1,
      workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'main' }]
    },
    replithater: { total_count: 0, workflow_runs: [] },
    'dusk-wolf': { total_count: 0, workflow_runs: [] }
  };
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: freshDelegationHistory
  }), true, 'the only matching collaborator run must be the current run');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'replithater',
    currentRunId: 9002,
    runsByActor: {
      ...freshDelegationHistory,
      replithater: {
        total_count: 1,
        workflow_runs: [{ id: 9002, actor: { login: 'replithater' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a prior collaborator dispatch must consume the shared delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      'dusk-wolf': {
        total_count: 1,
        workflow_runs: [{ id: 8999, actor: { login: 'dusk-wolf' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a different collaborator cannot reuse an already-consumed delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: { ...freshDelegationHistory, replithater: undefined }
  }), false, 'missing workflow history must fail closed');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      WerewuIf: {
        total_count: 1,
        workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'work/unreviewed' }]
      }
    }
  }), false, 'the current run must be a main-branch dispatch by the collaborator');

  const bypassedTriggerGate = workflowText.replace(
    'github.triggering_actor == github.actor && github.run_attempt == 1',
    'github.run_attempt == 1'
  );
  assert.equal(validateWorkflowGate(bypassedTriggerGate).allow, false, 'collaborator runs must bind original and triggering actors');
  const removedDelegationCheck = workflowText.replace(
    'node scripts/phase1/readonly-game-client-capture.mjs --check-one-time-delegation',
    'node scripts/phase1/readonly-game-client-capture.mjs'
  );
  assert.equal(validateWorkflowGate(removedDelegationCheck).allow, false, 'collaborator dispatch must enforce the shared one-time allowance');

  assert.equal(workflowGate.secretsBoundWithoutEscapes, true);
  assert.equal(workflowGate.exactPlaywrightPin, true);
  assert.equal(workflowGate.oneDayRetention, true);
  assert.equal(workflowGate.noFeatureMarker, true);
  assert.equal(workflowGate.immutableActionPins, true);
  assert.equal(workflowGate.checkoutCredentialsNotPersisted, true);
  const mutableCheckout = workflowText.replace(
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    'actions/checkout@v7'
  );
  assert.equal(validateWorkflowGate(mutableCheckout).allow, false, 'credentialed workflow must reject mutable action tags');
  const persistedCheckout = workflowText.replace('persist-credentials: false', 'persist-credentials: true');
  assert.equal(validateWorkflowGate(persistedCheckout).allow, false, 'checkout credentials must not persist into later steps');

  const readGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: PVP_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(readGet.allow, true);

  const firstSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(firstSignInPost.allow, true);
  assert.equal(firstSignInPost.consumeAuthPost, true);

  const repeatedSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: true, isNavigationRequest: true
  });
  assert.equal(repeatedSignInPost.allow, false);

  const xhrSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: false
  });
  assert.equal(xhrSignInPost.allow, false);

  const otherPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: '/other.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(otherPost.allow, false);

  for (const method of ['PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const write = classifyRequestPolicy({
      origin: ORIGIN, method, pathname: PVP_PATH,
      searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
      authPostConsumed: false, isNavigationRequest: true
    });
    assert.equal(write.allow, false);
  }

  const actionGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionGet.allow, false);

  const actionPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionPost.allow, false);

  const crossOrigin = classifyRequestPolicy({
    origin: 'https://attacker.example', method: 'GET', pathname: '/read.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(crossOrigin.allow, false);

  const externalRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: 'https://attacker.example/collect' }) })
  );
  assert.equal(externalRedirect.allow, false);
  assert.equal(externalRedirect.redirectsInspected, 1);

  const actionRedirectAfterLogin = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 307, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(actionRedirectAfterLogin.allow, false);
  assert.equal(actionRedirectAfterLogin.redirectsInspected, 1);

  const postActionRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(postActionRedirect.allow, false);

  const mutationQueryRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/pvp.php?mode=joinGame', 'GET', SIGN_IN_PATH
  );
  assert.equal(mutationQueryRedirect.allow, false);

  const redirectMethods = [];
  const safePostRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      redirectMethods.push(method);
      if (redirectMethods.length === 1) {
        return { status: () => 302, headers: () => ({ location: PVP_PATH }) };
      }
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(safePostRedirect.allow, true);
  assert.equal(safePostRedirect.finalUrl, ORIGIN + PVP_PATH);
  assert.deepEqual(redirectMethods, ['POST', 'GET']);

  const unauthenticatedPvPRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async (url) => url.endsWith(PVP_PATH)
      ? { status: () => 302, headers: () => ({ location: SIGN_IN_PATH }) }
      : { status: () => 200, headers: () => ({}) }
  );
  assert.equal(unauthenticatedPvPRedirect.allow, true, 'PvP-to-sign-in redirect should reach the sign-in response');
  assert.equal(unauthenticatedPvPRedirect.finalUrl, ORIGIN + SIGN_IN_PATH);

  let directBattleFetchCount = 0;
  const directBattleDenied = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => {
      directBattleFetchCount += 1;
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(directBattleDenied.allow, false, 'battle page must be denied on the initial request by default');
  assert.equal(directBattleDenied.reason, 'battle_page_opt_in_required');
  assert.equal(directBattleFetchCount, 0, 'deny battle page before issuing the request');

  const directBattleAllowed = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 200, headers: () => ({}) }),
    { allowBattlePage: true }
  );
  assert.equal(directBattleAllowed.allow, true);
  assert.equal(directBattleAllowed.finalUrl, ORIGIN + BATTLE_PATH);

  const deniedBattleRedirectCalls = [];
  const deniedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      deniedBattleRedirectCalls.push({ url, method });
      return { status: () => 302, headers: () => ({ location: BATTLE_PATH }) };
    }
  );
  assert.equal(deniedBattleRedirect.allow, false);
  assert.equal(deniedBattleRedirect.reason, 'battle_page_opt_in_required');
  assert.equal(deniedBattleRedirectCalls.length, 1);

  const allowedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url) => url.endsWith(SIGN_IN_PATH)
      ? { status: () => 302, headers: () => ({ location: BATTLE_PATH }) }
      : { status: () => 200, headers: () => ({}) },
    { allowBattlePage: true }
  );
  assert.equal(allowedBattleRedirect.allow, true);
  assert.equal(allowedBattleRedirect.finalUrl, ORIGIN + BATTLE_PATH);

  const unknownRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/private-user-profile.php', 'GET', SIGN_IN_PATH
  );
  assert.equal(unknownRedirect.allow, false);

  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 200 }, PVP_PATH), true);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 403 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 500 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + SIGN_IN_PATH, status: 200 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 302 }, PVP_PATH), false);

  const shape = summarizeJsonShape({
    me: { user_id: 12345, skills: [{ id: 99, name: 'private-name', cost: 0 }] },
    match: { match_id: 456, resource_cost: null },
    players_by_num: { '987654': { id: 987654, name: 'private-player-name' } },
    csrf_token: 'never-retain-this'
  });
  assert.ok(shape.includes('$.me.user_id:number'));
  assert.ok(shape.includes('$.me.skills[].cost:number'));
  assert.ok(shape.includes('$.me.skills[].cost:class=explicit_zero'));
  assert.ok(shape.includes('$.match.resource_cost:class=null'));
  assert.ok(!shape.some((entry) => /12345|456|99|987654|private-name|private-player-name|never-retain-this|players_by_num/.test(entry)));

  const signals = detectScriptSignals(
    'fetch("pvp_battle_state.php"); since_log_id; is_party_leader; can_toggle_auto; me.skills; cost'
  );
  assert.equal(signals.stateEndpoint, true);
  assert.equal(signals.actionEndpoint, false);
  assert.equal(signals.logCursor, true);
  assert.equal(signals.partyLeaderFlag, true);
  assert.equal(signals.teamControlPermission, true);
  assert.equal(signals.currentActorSkills, true);
  assert.equal(signals.costDescriptor, true);

  await runLocalTransportIntegrationTest();
  process.stdout.write('Phase 1 capture safety contract tests passed\n');
}

async function runCapture() {
  checkEnvironment();

  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.env.RUNNER_TEMP || '/tmp', 'veyra-phase1-capture');
  const captureBattlePage = process.env.VEYRA_CAPTURE_BATTLE_PAGE === 'true';
  const pageTargets = captureBattlePage
    ? [{ kind: 'pvp_lobby', path: PVP_PATH }, { kind: 'battle_page', path: BATTLE_PATH }]
    : [{ kind: 'pvp_lobby', path: PVP_PATH }];

  const secrets = [
    process.env.DEMONICSCANS_LOGIN_USER,
    process.env.DEMONICSCANS_LOGIN_PASSWORD
  ];

  const report = {
    schema: 'veyra.phase1.readonly_capture.v2',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'manual_read_only_authenticated_capture',
    origin: ORIGIN,
    authentication: { attempted: false, succeeded: false },
    battlePageRequested: captureBattlePage,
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
  let authPostPath = null;
  let authPostConsumed = false;
  const blocked = [];
  const requestTrace = {
    requestsObserved: 0,
    signInPostsAllowed: 0,
    otherWriteMethodsAllowed: 0,
    policyDenied: 0,
    crossOriginDenied: 0,
    crossOriginRedirectsDenied: 0,
    mutationOrUnknownDenied: 0,
    redirectsInspected: 0,
    redirectsDenied: 0
  };
  const responseTasks = [];
  // route.fulfill() keeps the browser's intercepted URL; retain the validated
  // redirect destination in memory so authentication status uses the true hop.
  const navigationOutcomes = new Map();
  const scriptResponses = [];
  const stateResponses = [];
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  const page = await context.newPage();

  await context.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    const method = request.method().toUpperCase();
    requestTrace.requestsObserved += 1;

    const decision = classifyRequestPolicy({
      origin: requestUrl.origin,
      method,
      pathname: requestUrl.pathname,
      searchParams: requestUrl.searchParams,
      authPostPath,
      authPostConsumed,
      isNavigationRequest: request.isNavigationRequest()
    });

    if (!decision.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.policyDenied += 1;
      if (decision.reason === 'cross_origin') requestTrace.crossOriginDenied += 1;
      if (decision.reason === 'mutation_route_or_query') requestTrace.mutationOrUnknownDenied += 1;
      if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
      blocked.push({ method, reason: decision.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (decision.consumeAuthPost) {
      authPostConsumed = true;
      requestTrace.signInPostsAllowed += 1;
    } else if (method !== 'GET' && method !== 'HEAD') {
      requestTrace.otherWriteMethodsAllowed += 1;
    }

    let chain;
    try {
      chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        authPostPath,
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
        { allowBattlePage: captureBattlePage }
      );
    } catch {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      blocked.push({ method, reason: 'upstream_request_failed' });
      await route.fulfill({ status: 502, contentType: 'text/plain', body: 'read-only upstream request failed' }).catch(() => route.abort());
      return;
    }

    requestTrace.redirectsInspected += chain.redirectsInspected;
    if (!chain.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.redirectsDenied += 1;
      if (chain.reason === 'cross_origin_redirect') requestTrace.crossOriginRedirectsDenied += 1;
      blocked.push({ method, reason: chain.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'redirect blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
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

  try {
    await page.goto(ORIGIN + SIGN_IN_PATH, { waitUntil: 'domcontentloaded', timeout: 25000 });

    const formCandidates = await page.locator('form').evaluateAll((forms) =>
      forms.map((form) => ({
        passwordCount: form.querySelectorAll('input[type="password"]').length,
        identityCount: form.querySelectorAll("input[type='email'], input[name='email'], input[name='username'], input[type='text']").length,
        submitCount: form.querySelectorAll("button[type='submit'], input[type='submit']").length,
        method: (form.getAttribute('method') || 'GET').toUpperCase(),
        action: form.getAttribute('action')
      })).filter((candidate) => candidate.passwordCount > 0)
    );
    const formGate = validateSignInFormCandidates(formCandidates);
    if (!formGate.allow) throw safeFailure(formGate.reason);

    const loginForm = page.locator('form').filter({ has: page.locator(PASSWORD_INPUT_SELECTOR) });
    if (await loginForm.count() !== 1) throw safeFailure('ambiguous_sign_in_form');

    const method = ((await loginForm.getAttribute('method')) || 'get').trim().toUpperCase();
    if (method !== 'POST') throw safeFailure('sign_in_form_not_post');

    const actionAttribute = await loginForm.getAttribute('action');
    const actionUrl = new URL(actionAttribute || page.url(), page.url());
    if (
      actionUrl.origin !== ORIGIN ||
      !/^\/(?:signin|login)\.php$/i.test(actionUrl.pathname) ||
      isBlockedMutationPath(actionUrl.pathname, actionUrl.searchParams)
    ) {
      throw safeFailure('sign_in_action_outside_allowlist');
    }
    authPostPath = actionUrl.pathname;

    const identityInput = loginForm.locator(IDENTITY_INPUT_SELECTOR);
    const passwordInput = loginForm.locator(PASSWORD_INPUT_SELECTOR);
    const submit = loginForm.locator(SUBMIT_CONTROL_SELECTOR);
    const identityCount = await identityInput.count();
    const passwordCount = await passwordInput.count();
    const submitCount = await submit.count();
    if (identityCount !== 1 || passwordCount !== 1 || submitCount > 1) {
      throw safeFailure('ambiguous_sign_in_controls');
    }

    report.authentication.attempted = true;
    await identityInput.fill(secrets[0]);
    await passwordInput.fill(secrets[1]);

    if (submitCount === 1) {
      await submit.click({ timeout: 12000 });
    } else {
      await passwordInput.press('Enter');
    }
    await page.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(1200);

    for (const target of pageTargets) {
      let navigationSucceeded = false;
      try {
        await page.goto(ORIGIN + target.path, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForTimeout(800);
        navigationSucceeded = true;
      } catch {
        // Keep a sanitized status only; never retain the original error or URL.
      }

      const targetUrl = ORIGIN + target.path;
      const outcome = navigationOutcomes.get(targetUrl) || null;
      const finalUrl = outcome?.finalUrl || null;
      const finalPath = finalUrl ? canonicalPath(finalUrl) : null;
      const reached = navigationSucceeded && finalPath === target.path;
      const httpSuccess = isSuccessfulNavigationOutcome(outcome, target.path);
      const finalPageKind = finalPath === target.path
        ? target.kind
        : finalPath === SIGN_IN_PATH
          ? 'sign_in'
          : 'other';

      if (target.path === PVP_PATH) report.authentication.succeeded = reached && httpSuccess;
      report.pages.push({
        kind: target.kind,
        reached,
        httpSuccess,
        finalPageKind,
        redirectedToSignIn: finalPageKind === 'sign_in'
      });
    }

    await Promise.allSettled(responseTasks);
    report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
    report.stateResponses = stateResponses.slice(0, 20);
    report.blockedNonReadRequests = summarizeBlocked(blocked);
    report.securitySummary = {
      requestsObserved: requestTrace.requestsObserved,
      signInPostsAllowed: requestTrace.signInPostsAllowed,
      signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
      signInPostConsumed: authPostConsumed,
      otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
      allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
      policyDeniedRequests: requestTrace.policyDenied,
      crossOriginRequestsDenied: requestTrace.crossOriginDenied,
      crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
      mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
      redirectsInspected: requestTrace.redirectsInspected,
      redirectsDenied: requestTrace.redirectsDenied,
      blockedRequestCount: blocked.length,
      battlePageRequested: captureBattlePage
    };

    await writeReport(report, outputDir);
    if (!report.authentication.succeeded) throw safeFailure('authenticated_pvp_page_not_reached');
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

const directExecution = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (directExecution) {
  const mode = process.argv[2];
  const task = mode === '--self-test'
    ? runSelfTest()
    : mode === '--check-one-time-delegation'
      ? verifySingleUseDelegation()
      : runCapture();
  task.catch((error) => {
    const code = /^[a-z0-9_]+$/.test(error?.code || '') ? error.code : 'capture_failed';
    process.stderr.write('Phase 1 read-only capture failed: ' + code + '\n');
    if (mode === '--self-test' && error?.code === 'ERR_ASSERTION') {
      process.stderr.write('Self-test assertion: ' + String(error.message || '').replace(/\s+/g, ' ').slice(0, 240) + '\n');
      process.stderr.write(String(error.stack || '').split('\n').slice(1, 3).join('\n') + '\n');
    }
    process.exitCode = 1;
  });
}
 + '{{ inputs.capture_battle_page }}') &&
    text.includes('inputs.capture_battle_page != true') &&
    text.includes('github.run_attempt == 1');
  const delegationHistoryPermission =
    /readonly-capture:[\s\S]*?permissions:\s*\n\s+contents:\s*read\s*\n\s+actions:\s*read/m.test(text);
  const secretsBoundWithoutEscapes =
    text.includes('DEMONICSCANS_LOGIN_USER: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_USER }}') &&
    text.includes('DEMONICSCANS_LOGIN_PASSWORD: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_PASSWORD }}');
  const exactPlaywrightPin = text.includes('playwright@1.65.2');
  const oneDayRetention = text.includes('retention-days: 1');
  const noFeatureMarker = !text.includes('.capture/phase1-readonly-authorized.txt');
  const actionRefs = [...text.matchAll(/^\s*uses:\s*(\S+)/gm)].map((match) => match[1]);
  const immutableActionPins = actionRefs.length === 5 &&
    actionRefs.filter((ref) => ref === 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9').length === 1;
  const checkoutCredentialsNotPersisted =
    (text.match(/^\s+persist-credentials:\s*false\s*$/gm) || []).length === 2;
  return {
    allow: dispatchOnly && authorizedMainGate && oneTimeDelegationCheck &&
      delegationHistoryPermission && secretsBoundWithoutEscapes &&
      exactPlaywrightPin && oneDayRetention && noFeatureMarker &&
      immutableActionPins && checkoutCredentialsNotPersisted,
    dispatchOnly,
    authorizedMainGate,
    oneTimeDelegationCheck,
    delegationHistoryPermission,
    secretsBoundWithoutEscapes,
    exactPlaywrightPin,
    oneDayRetention,
    noFeatureMarker,
    immutableActionPins,
    checkoutCredentialsNotPersisted
  };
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
  const paths = [];

  function visit(current, currentPath, depth) {
    if (paths.length >= MAX_SHAPE_PATHS) return;
    if (depth < 0) {
      paths.push(currentPath + ':depth_limited');
      return;
    }

    if (Array.isArray(current)) {
      paths.push(currentPath + ':array');
      if (current.length > 0) visit(current[0], currentPath + '[]', depth - 1);
      else paths.push(currentPath + '[]:empty');
      return;
    }

    if (current !== null && typeof current === 'object') {
      const entries = Object.entries(current);
      if (entries.length === 0) paths.push(currentPath + ':empty_object');
      for (const [rawKey, child] of entries) {
        const key = SAFE_SCHEMA_KEYS.has(rawKey) ? rawKey : '*';
        const childPath = currentPath ? currentPath + '.' + key : key;
        paths.push(childPath + ':' + typeName(child));
        if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(key)) {
          paths.push(childPath + ':class=' + costClass(child));
        }
        if (child !== null && typeof child === 'object') visit(child, childPath, depth - 1);
        if (paths.length >= MAX_SHAPE_PATHS) break;
      }
      return;
    }

    paths.push(currentPath + ':' + typeName(current));
    if (/(?:^|_)(?:cost|mana|energy|resource)(?:$|_)/i.test(currentPath.split('.').at(-1) || '')) {
      paths.push(currentPath + ':class=' + costClass(current));
    }
  }

  visit(value, '$', 6);
  return [...new Set(paths)].slice(0, MAX_SHAPE_PATHS);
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
    costDescriptor: /\bcost\b/i.test(text)
  };
}

function safeFailure(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function checkEnvironment() {
  if (!process.env.DEMONICSCANS_LOGIN_USER || !process.env.DEMONICSCANS_LOGIN_PASSWORD) {
    throw safeFailure('missing_required_repository_secrets');
  }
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

export async function runLocalTransportIntegrationTest() {
  let playwright;
  try {
    ({ chromium: playwright } = await import('playwright'));
  } catch {
    throw safeFailure('playwright_dependency_unavailable');
  }

  const observed = {
    normalLoginPosts: 0,
    preservedRedirectPosts: 0,
    externalRedirectPosts: 0,
    actionEndpointPosts: 0,
    cookieOnFollowupGet: false
  };

  let externalOrigin = null;
  const externalObserved = { requests: 0, postRequests: 0 };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');

    if (request.method === 'GET' && request.url === SIGN_IN_PATH) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body><form method="post" action="/signin.php"><input name="scenario" value="normal"><input name="username"><input type="password" name="password"><button type="submit">Sign in</button></form></body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === SIGN_IN_PATH) {
      const externalScenario = ['external302', 'external307', 'external308'].find((scenario) => body.includes('scenario=' + scenario));
      if (externalScenario) {
        observed.externalRedirectPosts += 1;
        response.writeHead(Number(externalScenario.slice(-3)), { location: externalOrigin + '/collect' });
        response.end('cross-origin redirect fixture');
        return;
      }
      if (body.includes('scenario=preserve307')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(307, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }
      if (body.includes('scenario=preserve308')) {
        observed.preservedRedirectPosts += 1;
        response.writeHead(308, { location: ACTION_PATH });
        response.end('preserve method/body');
        return;
      }

      observed.normalLoginPosts += 1;
      response.writeHead(302, {
        location: '/game_dash.php',
        'set-cookie': 'phase1_fixture_session=local-only; HttpOnly; Path=/; SameSite=Lax'
      });
      response.end('login redirect');
      return;
    }

    if (request.method === 'GET' && request.url === '/game_dash.php') {
      observed.cookieOnFollowupGet = /(?:^|;\s*)phase1_fixture_session=local-only(?:;|$)/.test(request.headers.cookie || '');
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><body>fixture private page</body></html>');
      return;
    }

    if (request.method === 'POST' && request.url === ACTION_PATH) {
      observed.actionEndpointPosts += 1;
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('must not be reached');
      return;
    }

    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('not found');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  const allowedOrigin = 'http://127.0.0.1:' + address.port;
  const externalServer = http.createServer(async (request, response) => {
    externalObserved.requests += 1;
    if (request.method !== 'GET' && request.method !== 'HEAD') externalObserved.postRequests += 1;
    for await (const _chunk of request) { /* consume request body without retaining it */ }
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.end('external endpoint must never be reached');
  });
  await new Promise((resolve, reject) => {
    externalServer.once('error', reject);
    externalServer.listen(0, '127.0.0.1', resolve);
  });
  const externalAddress = externalServer.address();
  externalOrigin = 'http://127.0.0.1:' + externalAddress.port;
  assert.notEqual(externalOrigin, allowedOrigin);
  const browser = await playwright.launch({ headless: true });

  async function createFixtureContext() {
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
    const page = await context.newPage();
    let authPostConsumed = false;
    const navigationOutcomes = new Map();

    await context.route('**/*', async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());
      const method = request.method().toUpperCase();
      const decision = classifyRequestPolicy({
        origin: requestUrl.origin,
        method,
        pathname: requestUrl.pathname,
        searchParams: requestUrl.searchParams,
        authPostPath: SIGN_IN_PATH,
        authPostConsumed,
        isNavigationRequest: request.isNavigationRequest(),
        allowedOrigin
      });

      if (!decision.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture policy deny' });
        return;
      }
      if (decision.consumeAuthPost) authPostConsumed = true;

      const chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        SIGN_IN_PATH,
        async (targetUrl, targetMethod, firstHop) => {
          const options = { maxRedirects: 0, timeout: 10000 };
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
        { allowBattlePage: false, allowedOrigin }
      );

      if (!chain.allow) {
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture redirect deny' });
        return;
      }

      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
      await route.fulfill({ response: chain.response });
    });

    return { context, page, navigationOutcomes };
  }

  try {
    const normal = await createFixtureContext();
    await normal.page.goto(allowedOrigin + SIGN_IN_PATH, { waitUntil: 'domcontentloaded' });
    await normal.page.locator('input[name="username"]').fill('fixture-user');
    await normal.page.locator('input[name="password"]').fill('fixture-password');
    await normal.page.locator('button[type="submit"]').click();
    await normal.page.waitForLoadState('domcontentloaded').catch(() => {});

    assert.equal(observed.normalLoginPosts, 1, 'the local sign-in POST should be sent exactly once');
    assert.equal(observed.cookieOnFollowupGet, true, 'the manually followed GET must receive the HttpOnly session cookie');
    const cookies = await normal.context.cookies(allowedOrigin);
    const fixtureCookie = cookies.find((cookie) => cookie.name === 'phase1_fixture_session');
    assert.ok(fixtureCookie, 'Set-Cookie from route.fetch must update the browser context cookie jar');
    assert.equal(fixtureCookie.value, 'local-only');
    assert.equal(fixtureCookie.httpOnly, true);
    assert.deepEqual(normal.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), { finalUrl: allowedOrigin + '/game_dash.php', status: 200 });
    await normal.context.close();

    for (const scenario of ['external302', 'external307', 'external308']) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null, scenario + ' must be denied');
      assert.equal(externalObserved.requests, 0, scenario + ' must not issue any request to the other origin');
      assert.equal(externalObserved.postRequests, 0, scenario + ' must not replay the sign-in POST to the other origin');
      await fixture.context.close();
    }
    assert.equal(observed.externalRedirectPosts, 3);

    for (const [scenario, expectedCount] of [['preserve307', 1], ['preserve308', 2]]) {
      const fixture = await createFixtureContext();
      await fixture.page.setContent(
        '<html><body><form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
        '<input type="hidden" name="scenario" value="' + scenario + '">' +
        '<input name="username" value="fixture-user">' +
        '<input type="password" name="password" value="fixture-password">' +
        '<button type="submit">Submit</button></form></body></html>'
      );
      await fixture.page.locator('button[type="submit"]').click();
      await fixture.page.waitForLoadState('domcontentloaded').catch(() => {});
      assert.equal(observed.preservedRedirectPosts, expectedCount);
      assert.equal(observed.actionEndpointPosts, 0, scenario + ' must not replay the POST body to the action endpoint');
      assert.equal(fixture.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), null);
      await fixture.context.close();
    }
  } finally {
    await browser.close();
    await Promise.all([
      new Promise((resolve) => server.close(resolve)),
      new Promise((resolve) => externalServer.close(resolve))
    ]);
  }

  process.stdout.write('Phase 1 local transport/cookie redirect tests passed\n');
}

async function runSelfTest() {
  assert.equal(canonicalPath('https://demonicscans.org/pvp.php?id=123&token=secret'), PVP_PATH);
  assert.equal(canonicalPath('https://attacker.example/pvp.php'), null);

  assert.equal(isBlockedMutationPath(ACTION_PATH), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('action=join')), true);
  assert.equal(isBlockedMutationPath(BATTLE_PATH, new URLSearchParams('start=1')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('tab=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('mode=join')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/pvp.php', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);
  assert.equal(isBlockedMutationPath('/assets/action-helper.js'), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=20261207')), false);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('v=joinGame')), true);
  assert.equal(isBlockedMutationPath('/assets/app.js', new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('next=https://attacker.example')), true);
  assert.equal(isBlockedMutationPath(SIGN_IN_PATH, new URLSearchParams('unknown=1')), true);
  assert.equal(isBlockedMutationPath(PVP_PATH, new URLSearchParams('mode=joinGame')), true);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('match_id=1&since_log_id=0&fresh=1')), false);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('operation=attack')), true);
  assert.equal(isBlockedMutationPath('/unregistered-endpoint.php'), true);

  assert.equal(validateSignInFormCandidates([]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 0, method: 'POST' }]).allow, true);
  assert.equal(validateSignInFormCandidates([
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' },
    { passwordCount: 1, identityCount: 1, submitCount: 1, method: 'POST' }
  ]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 2, identityCount: 1, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 2, submitCount: 1, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 2, method: 'POST' }]).allow, false);
  assert.equal(validateSignInFormCandidates([{ passwordCount: 1, identityCount: 1, submitCount: 1, method: 'GET' }]).allow, false);

  const workflowText = await fs.readFile(new URL('../../.github/workflows/phase1-readonly-client-capture.yml', import.meta.url), 'utf8');
  const workflowGate = validateWorkflowGate(workflowText);
  assert.equal(workflowGate.allow, true);
  assert.equal(workflowGate.dispatchOnly, true);
  assert.equal(workflowGate.authorizedMainGate, true);
  assert.equal(workflowGate.oneTimeDelegationCheck, true);
  assert.equal(workflowGate.delegationHistoryPermission, true);

  const ownerMainDispatch = {
    eventName: 'workflow_dispatch',
    actor: 'AEG-1',
    triggeringActor: 'AEG-1',
    ref: 'refs/heads/main'
  };
  assert.equal(isAuthorizedCaptureContext(ownerMainDispatch), true, 'owner dispatch from main must be allowed');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    runAttempt: 3
  }), true, 'owner rerun of owner-originated run must remain allowed');

  for (const collaborator of COLLABORATOR_CAPTURE_ACTORS) {
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator
    }), true, 'first collaborator dispatch must be allowed for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      runAttempt: 2
    }), false, 'collaborator rerun must be denied for ' + collaborator);
    assert.equal(isAuthorizedCaptureContext({
      ...ownerMainDispatch,
      actor: collaborator,
      triggeringActor: collaborator,
      priorDelegatedCaptureRuns: 1
    }), false, 'a second delegated capture must be denied for ' + collaborator);
  }

  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'unknown-collaborator',
    triggeringActor: 'unknown-collaborator'
  }), false, 'unlisted collaborators must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    triggeringActor: 'replithater'
  }), false, 'collaborator rerun of owner-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    actor: 'replithater',
    triggeringActor: 'AEG-1'
  }), false, 'owner rerun of collaborator-originated run must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    ref: 'refs/heads/work/unreviewed'
  }), false, 'capture from an unreviewed ref must be denied');
  assert.equal(isAuthorizedCaptureContext({
    ...ownerMainDispatch,
    eventName: 'push'
  }), false, 'non-dispatch events must be denied');

  const freshDelegationHistory = {
    WerewuIf: {
      total_count: 1,
      workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'main' }]
    },
    replithater: { total_count: 0, workflow_runs: [] },
    'dusk-wolf': { total_count: 0, workflow_runs: [] }
  };
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: freshDelegationHistory
  }), true, 'the only matching collaborator run must be the current run');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'replithater',
    currentRunId: 9002,
    runsByActor: {
      ...freshDelegationHistory,
      replithater: {
        total_count: 1,
        workflow_runs: [{ id: 9002, actor: { login: 'replithater' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a prior collaborator dispatch must consume the shared delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      'dusk-wolf': {
        total_count: 1,
        workflow_runs: [{ id: 8999, actor: { login: 'dusk-wolf' }, event: 'workflow_dispatch', head_branch: 'main' }]
      }
    }
  }), false, 'a different collaborator cannot reuse an already-consumed delegation');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: { ...freshDelegationHistory, replithater: undefined }
  }), false, 'missing workflow history must fail closed');
  assert.equal(isSingleUseDelegationAvailable({
    actor: 'WerewuIf',
    currentRunId: 9001,
    runsByActor: {
      ...freshDelegationHistory,
      WerewuIf: {
        total_count: 1,
        workflow_runs: [{ id: 9001, actor: { login: 'WerewuIf' }, event: 'workflow_dispatch', head_branch: 'work/unreviewed' }]
      }
    }
  }), false, 'the current run must be a main-branch dispatch by the collaborator');

  const bypassedTriggerGate = workflowText.replace(
    'github.triggering_actor == github.actor && github.run_attempt == 1',
    'github.run_attempt == 1'
  );
  assert.equal(validateWorkflowGate(bypassedTriggerGate).allow, false, 'collaborator runs must bind original and triggering actors');
  const removedDelegationCheck = workflowText.replace(
    'node scripts/phase1/readonly-game-client-capture.mjs --check-one-time-delegation',
    'node scripts/phase1/readonly-game-client-capture.mjs'
  );
  assert.equal(validateWorkflowGate(removedDelegationCheck).allow, false, 'collaborator dispatch must enforce the shared one-time allowance');

  assert.equal(workflowGate.secretsBoundWithoutEscapes, true);
  assert.equal(workflowGate.exactPlaywrightPin, true);
  assert.equal(workflowGate.oneDayRetention, true);
  assert.equal(workflowGate.noFeatureMarker, true);
  assert.equal(workflowGate.immutableActionPins, true);
  assert.equal(workflowGate.checkoutCredentialsNotPersisted, true);
  const mutableCheckout = workflowText.replace(
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    'actions/checkout@v7'
  );
  assert.equal(validateWorkflowGate(mutableCheckout).allow, false, 'credentialed workflow must reject mutable action tags');
  const persistedCheckout = workflowText.replace('persist-credentials: false', 'persist-credentials: true');
  assert.equal(validateWorkflowGate(persistedCheckout).allow, false, 'checkout credentials must not persist into later steps');

  const readGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: PVP_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(readGet.allow, true);

  const firstSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(firstSignInPost.allow, true);
  assert.equal(firstSignInPost.consumeAuthPost, true);

  const repeatedSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: true, isNavigationRequest: true
  });
  assert.equal(repeatedSignInPost.allow, false);

  const xhrSignInPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: SIGN_IN_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: false
  });
  assert.equal(xhrSignInPost.allow, false);

  const otherPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: '/other.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(otherPost.allow, false);

  for (const method of ['PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const write = classifyRequestPolicy({
      origin: ORIGIN, method, pathname: PVP_PATH,
      searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
      authPostConsumed: false, isNavigationRequest: true
    });
    assert.equal(write.allow, false);
  }

  const actionGet = classifyRequestPolicy({
    origin: ORIGIN, method: 'GET', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionGet.allow, false);

  const actionPost = classifyRequestPolicy({
    origin: ORIGIN, method: 'POST', pathname: ACTION_PATH,
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(actionPost.allow, false);

  const crossOrigin = classifyRequestPolicy({
    origin: 'https://attacker.example', method: 'GET', pathname: '/read.php',
    searchParams: new URLSearchParams(), authPostPath: SIGN_IN_PATH,
    authPostConsumed: false, isNavigationRequest: true
  });
  assert.equal(crossOrigin.allow, false);

  const externalRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: 'https://attacker.example/collect' }) })
  );
  assert.equal(externalRedirect.allow, false);
  assert.equal(externalRedirect.redirectsInspected, 1);

  const actionRedirectAfterLogin = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 307, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(actionRedirectAfterLogin.allow, false);
  assert.equal(actionRedirectAfterLogin.redirectsInspected, 1);

  const postActionRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async () => ({ status: () => 302, headers: () => ({ location: ACTION_PATH }) })
  );
  assert.equal(postActionRedirect.allow, false);

  const mutationQueryRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/pvp.php?mode=joinGame', 'GET', SIGN_IN_PATH
  );
  assert.equal(mutationQueryRedirect.allow, false);

  const redirectMethods = [];
  const safePostRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      redirectMethods.push(method);
      if (redirectMethods.length === 1) {
        return { status: () => 302, headers: () => ({ location: PVP_PATH }) };
      }
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(safePostRedirect.allow, true);
  assert.equal(safePostRedirect.finalUrl, ORIGIN + PVP_PATH);
  assert.deepEqual(redirectMethods, ['POST', 'GET']);

  const unauthenticatedPvPRedirect = await followRedirectsWithPolicy(
    ORIGIN + PVP_PATH, 'GET', SIGN_IN_PATH,
    async (url) => url.endsWith(PVP_PATH)
      ? { status: () => 302, headers: () => ({ location: SIGN_IN_PATH }) }
      : { status: () => 200, headers: () => ({}) }
  );
  assert.equal(unauthenticatedPvPRedirect.allow, true, 'PvP-to-sign-in redirect should reach the sign-in response');
  assert.equal(unauthenticatedPvPRedirect.finalUrl, ORIGIN + SIGN_IN_PATH);

  let directBattleFetchCount = 0;
  const directBattleDenied = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => {
      directBattleFetchCount += 1;
      return { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(directBattleDenied.allow, false, 'battle page must be denied on the initial request by default');
  assert.equal(directBattleDenied.reason, 'battle_page_opt_in_required');
  assert.equal(directBattleFetchCount, 0, 'deny battle page before issuing the request');

  const directBattleAllowed = await followRedirectsWithPolicy(
    ORIGIN + BATTLE_PATH, 'GET', SIGN_IN_PATH,
    async () => ({ status: () => 200, headers: () => ({}) }),
    { allowBattlePage: true }
  );
  assert.equal(directBattleAllowed.allow, true);
  assert.equal(directBattleAllowed.finalUrl, ORIGIN + BATTLE_PATH);

  const deniedBattleRedirectCalls = [];
  const deniedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method) => {
      deniedBattleRedirectCalls.push({ url, method });
      return { status: () => 302, headers: () => ({ location: BATTLE_PATH }) };
    }
  );
  assert.equal(deniedBattleRedirect.allow, false);
  assert.equal(deniedBattleRedirect.reason, 'battle_page_opt_in_required');
  assert.equal(deniedBattleRedirectCalls.length, 1);

  const allowedBattleRedirect = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url) => url.endsWith(SIGN_IN_PATH)
      ? { status: () => 302, headers: () => ({ location: BATTLE_PATH }) }
      : { status: () => 200, headers: () => ({}) },
    { allowBattlePage: true }
  );
  assert.equal(allowedBattleRedirect.allow, true);
  assert.equal(allowedBattleRedirect.finalUrl, ORIGIN + BATTLE_PATH);

  const unknownRedirect = redirectTargetDecision(
    ORIGIN + PVP_PATH, 302, '/private-user-profile.php', 'GET', SIGN_IN_PATH
  );
  assert.equal(unknownRedirect.allow, false);

  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 200 }, PVP_PATH), true);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 403 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 500 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + SIGN_IN_PATH, status: 200 }, PVP_PATH), false);
  assert.equal(isSuccessfulNavigationOutcome({ finalUrl: ORIGIN + PVP_PATH, status: 302 }, PVP_PATH), false);

  const shape = summarizeJsonShape({
    me: { user_id: 12345, skills: [{ id: 99, name: 'private-name', cost: 0 }] },
    match: { match_id: 456, resource_cost: null },
    players_by_num: { '987654': { id: 987654, name: 'private-player-name' } },
    csrf_token: 'never-retain-this'
  });
  assert.ok(shape.includes('$.me.user_id:number'));
  assert.ok(shape.includes('$.me.skills[].cost:number'));
  assert.ok(shape.includes('$.me.skills[].cost:class=explicit_zero'));
  assert.ok(shape.includes('$.match.resource_cost:class=null'));
  assert.ok(!shape.some((entry) => /12345|456|99|987654|private-name|private-player-name|never-retain-this|players_by_num/.test(entry)));

  const signals = detectScriptSignals(
    'fetch("pvp_battle_state.php"); since_log_id; is_party_leader; can_toggle_auto; me.skills; cost'
  );
  assert.equal(signals.stateEndpoint, true);
  assert.equal(signals.actionEndpoint, false);
  assert.equal(signals.logCursor, true);
  assert.equal(signals.partyLeaderFlag, true);
  assert.equal(signals.teamControlPermission, true);
  assert.equal(signals.currentActorSkills, true);
  assert.equal(signals.costDescriptor, true);

  await runLocalTransportIntegrationTest();
  process.stdout.write('Phase 1 capture safety contract tests passed\n');
}

async function runCapture() {
  checkEnvironment();

  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.env.RUNNER_TEMP || '/tmp', 'veyra-phase1-capture');
  const captureBattlePage = process.env.VEYRA_CAPTURE_BATTLE_PAGE === 'true';
  const pageTargets = captureBattlePage
    ? [{ kind: 'pvp_lobby', path: PVP_PATH }, { kind: 'battle_page', path: BATTLE_PATH }]
    : [{ kind: 'pvp_lobby', path: PVP_PATH }];

  const secrets = [
    process.env.DEMONICSCANS_LOGIN_USER,
    process.env.DEMONICSCANS_LOGIN_PASSWORD
  ];

  const report = {
    schema: 'veyra.phase1.readonly_capture.v2',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'manual_read_only_authenticated_capture',
    origin: ORIGIN,
    authentication: { attempted: false, succeeded: false },
    battlePageRequested: captureBattlePage,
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
  let authPostPath = null;
  let authPostConsumed = false;
  const blocked = [];
  const requestTrace = {
    requestsObserved: 0,
    signInPostsAllowed: 0,
    otherWriteMethodsAllowed: 0,
    policyDenied: 0,
    crossOriginDenied: 0,
    crossOriginRedirectsDenied: 0,
    mutationOrUnknownDenied: 0,
    redirectsInspected: 0,
    redirectsDenied: 0
  };
  const responseTasks = [];
  // route.fulfill() keeps the browser's intercepted URL; retain the validated
  // redirect destination in memory so authentication status uses the true hop.
  const navigationOutcomes = new Map();
  const scriptResponses = [];
  const stateResponses = [];
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  const page = await context.newPage();

  await context.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    const method = request.method().toUpperCase();
    requestTrace.requestsObserved += 1;

    const decision = classifyRequestPolicy({
      origin: requestUrl.origin,
      method,
      pathname: requestUrl.pathname,
      searchParams: requestUrl.searchParams,
      authPostPath,
      authPostConsumed,
      isNavigationRequest: request.isNavigationRequest()
    });

    if (!decision.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.policyDenied += 1;
      if (decision.reason === 'cross_origin') requestTrace.crossOriginDenied += 1;
      if (decision.reason === 'mutation_route_or_query') requestTrace.mutationOrUnknownDenied += 1;
      if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
      blocked.push({ method, reason: decision.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (decision.consumeAuthPost) {
      authPostConsumed = true;
      requestTrace.signInPostsAllowed += 1;
    } else if (method !== 'GET' && method !== 'HEAD') {
      requestTrace.otherWriteMethodsAllowed += 1;
    }

    let chain;
    try {
      chain = await followRedirectsWithPolicy(
        request.url(),
        method,
        authPostPath,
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
        { allowBattlePage: captureBattlePage }
      );
    } catch {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      blocked.push({ method, reason: 'upstream_request_failed' });
      await route.fulfill({ status: 502, contentType: 'text/plain', body: 'read-only upstream request failed' }).catch(() => route.abort());
      return;
    }

    requestTrace.redirectsInspected += chain.redirectsInspected;
    if (!chain.allow) {
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
      requestTrace.redirectsDenied += 1;
      if (chain.reason === 'cross_origin_redirect') requestTrace.crossOriginRedirectsDenied += 1;
      blocked.push({ method, reason: chain.reason });
      await route.fulfill({ status: 403, contentType: 'text/plain', body: 'redirect blocked by read-only capture policy' }).catch(() => route.abort());
      return;
    }

    if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: chain.response.status() });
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

  try {
    await page.goto(ORIGIN + SIGN_IN_PATH, { waitUntil: 'domcontentloaded', timeout: 25000 });

    const formCandidates = await page.locator('form').evaluateAll((forms) =>
      forms.map((form) => ({
        passwordCount: form.querySelectorAll('input[type="password"]').length,
        identityCount: form.querySelectorAll("input[type='email'], input[name='email'], input[name='username'], input[type='text']").length,
        submitCount: form.querySelectorAll("button[type='submit'], input[type='submit']").length,
        method: (form.getAttribute('method') || 'GET').toUpperCase(),
        action: form.getAttribute('action')
      })).filter((candidate) => candidate.passwordCount > 0)
    );
    const formGate = validateSignInFormCandidates(formCandidates);
    if (!formGate.allow) throw safeFailure(formGate.reason);

    const loginForm = page.locator('form').filter({ has: page.locator(PASSWORD_INPUT_SELECTOR) });
    if (await loginForm.count() !== 1) throw safeFailure('ambiguous_sign_in_form');

    const method = ((await loginForm.getAttribute('method')) || 'get').trim().toUpperCase();
    if (method !== 'POST') throw safeFailure('sign_in_form_not_post');

    const actionAttribute = await loginForm.getAttribute('action');
    const actionUrl = new URL(actionAttribute || page.url(), page.url());
    if (
      actionUrl.origin !== ORIGIN ||
      !/^\/(?:signin|login)\.php$/i.test(actionUrl.pathname) ||
      isBlockedMutationPath(actionUrl.pathname, actionUrl.searchParams)
    ) {
      throw safeFailure('sign_in_action_outside_allowlist');
    }
    authPostPath = actionUrl.pathname;

    const identityInput = loginForm.locator(IDENTITY_INPUT_SELECTOR);
    const passwordInput = loginForm.locator(PASSWORD_INPUT_SELECTOR);
    const submit = loginForm.locator(SUBMIT_CONTROL_SELECTOR);
    const identityCount = await identityInput.count();
    const passwordCount = await passwordInput.count();
    const submitCount = await submit.count();
    if (identityCount !== 1 || passwordCount !== 1 || submitCount > 1) {
      throw safeFailure('ambiguous_sign_in_controls');
    }

    report.authentication.attempted = true;
    await identityInput.fill(secrets[0]);
    await passwordInput.fill(secrets[1]);

    if (submitCount === 1) {
      await submit.click({ timeout: 12000 });
    } else {
      await passwordInput.press('Enter');
    }
    await page.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(1200);

    for (const target of pageTargets) {
      let navigationSucceeded = false;
      try {
        await page.goto(ORIGIN + target.path, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForTimeout(800);
        navigationSucceeded = true;
      } catch {
        // Keep a sanitized status only; never retain the original error or URL.
      }

      const targetUrl = ORIGIN + target.path;
      const outcome = navigationOutcomes.get(targetUrl) || null;
      const finalUrl = outcome?.finalUrl || null;
      const finalPath = finalUrl ? canonicalPath(finalUrl) : null;
      const reached = navigationSucceeded && finalPath === target.path;
      const httpSuccess = isSuccessfulNavigationOutcome(outcome, target.path);
      const finalPageKind = finalPath === target.path
        ? target.kind
        : finalPath === SIGN_IN_PATH
          ? 'sign_in'
          : 'other';

      if (target.path === PVP_PATH) report.authentication.succeeded = reached && httpSuccess;
      report.pages.push({
        kind: target.kind,
        reached,
        httpSuccess,
        finalPageKind,
        redirectedToSignIn: finalPageKind === 'sign_in'
      });
    }

    await Promise.allSettled(responseTasks);
    report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
    report.stateResponses = stateResponses.slice(0, 20);
    report.blockedNonReadRequests = summarizeBlocked(blocked);
    report.securitySummary = {
      requestsObserved: requestTrace.requestsObserved,
      signInPostsAllowed: requestTrace.signInPostsAllowed,
      signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
      signInPostConsumed: authPostConsumed,
      otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
      allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
      policyDeniedRequests: requestTrace.policyDenied,
      crossOriginRequestsDenied: requestTrace.crossOriginDenied,
      crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
      mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
      redirectsInspected: requestTrace.redirectsInspected,
      redirectsDenied: requestTrace.redirectsDenied,
      blockedRequestCount: blocked.length,
      battlePageRequested: captureBattlePage
    };

    await writeReport(report, outputDir);
    if (!report.authentication.succeeded) throw safeFailure('authenticated_pvp_page_not_reached');
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

const directExecution = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (directExecution) {
  const mode = process.argv[2];
  const task = mode === '--self-test'
    ? runSelfTest()
    : mode === '--check-one-time-delegation'
      ? verifySingleUseDelegation()
      : runCapture();
  task.catch((error) => {
    const code = /^[a-z0-9_]+$/.test(error?.code || '') ? error.code : 'capture_failed';
    process.stderr.write('Phase 1 read-only capture failed: ' + code + '\n');
    if (mode === '--self-test' && error?.code === 'ERR_ASSERTION') {
      process.stderr.write('Self-test assertion: ' + String(error.message || '').replace(/\s+/g, ' ').slice(0, 240) + '\n');
      process.stderr.write(String(error.stack || '').split('\n').slice(1, 3).join('\n') + '\n');
    }
    process.exitCode = 1;
  });
}
