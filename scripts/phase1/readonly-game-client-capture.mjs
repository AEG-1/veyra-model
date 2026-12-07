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
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ORIGIN = 'https://demonicscans.org';
const SIGN_IN_PATH = '/signin.php';
const PVP_PATH = '/pvp.php';
const BATTLE_PATH = '/pvp_battle.php';
const ACTION_PATH = '/pvp_battle_action.php';
const STATE_PATH = '/pvp_battle_state.php';
const READ_ENDPOINT_QUERY_KEYS = new Map([
  [SIGN_IN_PATH, new Set(['next', 'return', 'redirect', 'redirect_to'])],
  ['/login.php', new Set(['next', 'return', 'redirect', 'redirect_to'])],
  ['/game_dash.php', new Set()],
  [PVP_PATH, new Set(['id', 'match_id', 'ladder', 'mode', 'tab'])],
  [BATTLE_PATH, new Set(['id', 'match_id', 'mode'])],
  [STATE_PATH, new Set(['match_id', 'since_log_id', 'fresh'])]
]);
const STATIC_ASSET_PATH = /\.(?:js|mjs|css|png|jpe?g|gif|svg|webp|woff2?|ttf|ico|map)$/i;
const MUTATING_PATH = /(?:action|submit|attack|skill|auto.?play|queue|join|create|start|leave|cancel|toggle|challenge|invite|purchase|buy|equip|upgrade|delete|claim|accept|decline|execute|perform)/i;
const MUTATION_TERM = /(?:^|[^a-z0-9])(?:action|submit|attack|skill|auto.?play|queue|join|create|start|leave|cancel|toggle|challenge|invite|purchase|buy|equip|upgrade|delete|claim|accept|decline|execute|perform)(?:$|[^a-z0-9])/i;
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

  // Static same-origin assets are read-only resources. Query mutation markers
  // above remain blocked, even when the path has a static extension.
  if (STATIC_ASSET_PATH.test(pathname)) return false;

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
  isNavigationRequest
}) {
  const normalizedMethod = String(method || '').toUpperCase();
  if (origin !== ORIGIN) return { allow: false, reason: 'cross_origin' };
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

function typeName(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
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
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('match_id=1&since_log_id=0&fresh=1')), false);
  assert.equal(isBlockedMutationPath(STATE_PATH, new URLSearchParams('operation=attack')), true);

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
  const responseTasks = [];
  const scriptResponses = [];
  const stateResponses = [];
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  const page = await context.newPage();

  await context.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    const decision = classifyRequestPolicy({
      origin: requestUrl.origin,
      method: request.method(),
      pathname: requestUrl.pathname,
      searchParams: requestUrl.searchParams,
      authPostPath,
      authPostConsumed,
      isNavigationRequest: request.isNavigationRequest()
    });

    if (!decision.allow) {
      blocked.push({ method: request.method().toUpperCase(), reason: decision.reason });
      await route.abort();
      return;
    }

    if (decision.consumeAuthPost) authPostConsumed = true;
    await route.continue();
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
            contentType: (response.headers()['content-type'] || '').split(';')[0],
            parseableJson: false
          });
          return;
        }

        stateResponses.push({
          method: 'GET',
          status: response.status(),
          contentType: (response.headers()['content-type'] || '').split(';')[0],
          parseableJson: true,
          shape: summarizeJsonShape(parsed)
        });
        return;
      }

      if (!/\.m?js$/i.test(pathname)) return;
      const contentType = (response.headers()['content-type'] || '').split(';')[0].trim().toLowerCase();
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
    const loginForm = page.locator('form').filter({ has: page.locator('input[type="password"]') }).first();
    if (await loginForm.count() === 0) throw safeFailure('sign_in_form_not_found');

    const method = ((await loginForm.getAttribute('method')) || 'get').trim().toLowerCase();
    if (method !== 'post') throw safeFailure('sign_in_form_not_post');

    const actionAttribute = await loginForm.getAttribute('action');
    const actionUrl = new URL(actionAttribute || page.url(), page.url());
    if (actionUrl.origin !== ORIGIN || !/^\/(?:signin|login)\.php$/i.test(actionUrl.pathname)) {
      throw safeFailure('sign_in_action_outside_allowlist');
    }
    authPostPath = actionUrl.pathname;

    const identityInput = loginForm.locator(
      'input[type="email"], input[name="email"], input[name="username"], input[type="text"]'
    ).first();
    const passwordInput = loginForm.locator('input[type="password"]').first();
    if (await identityInput.count() === 0 || await passwordInput.count() === 0) {
      throw safeFailure('sign_in_fields_not_found');
    }

    report.authentication.attempted = true;
    await identityInput.fill(secrets[0]);
    await passwordInput.fill(secrets[1]);

    const submit = loginForm.locator('button[type="submit"], input[type="submit"]').first();
    if (await submit.count() > 0) {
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

      const finalPath = canonicalPath(page.url());
      const reached = navigationSucceeded && finalPath === target.path;
      const finalPageKind = finalPath === target.path
        ? target.kind
        : finalPath === SIGN_IN_PATH
          ? 'sign_in'
          : 'other';

      if (target.path === PVP_PATH) report.authentication.succeeded = reached;
      report.pages.push({
        kind: target.kind,
        reached,
        finalPageKind,
        redirectedToSignIn: finalPageKind === 'sign_in'
      });
    }

    await Promise.allSettled(responseTasks);
    report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
    report.stateResponses = stateResponses.slice(0, 20);
    report.blockedNonReadRequests = summarizeBlocked(blocked);
    report.securitySummary = {
      signInPostAllowedAtMostOnce: true,
      signInPostConsumed: authPostConsumed,
      allOtherWritesBlocked: true,
      mutationPathsAndQueryMarkersBlocked: true,
      crossOriginRequestsBlocked: true,
      blockedRequestCount: blocked.length,
      battlePageVisitedOnlyByExplicitDispatchInput: true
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
  const task = mode === '--self-test' ? runSelfTest() : runCapture();
  task.catch((error) => {
    const code = /^[a-z0-9_]+$/.test(error?.code || '') ? error.code : 'capture_failed';
    process.stderr.write('Phase 1 read-only capture failed: ' + code + '\n');
    if (mode === '--self-test' && error?.code === 'ERR_ASSERTION') {
      process.stderr.write('Self-test assertion: ' + String(error.message || '').replace(/\s+/g, ' ').slice(0, 240) + '\n');
    }
    process.exitCode = 1;
  });
}
