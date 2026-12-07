#!/usr/bin/env node
'use strict';

/*
 * Phase 1 read-only capture for Issue #152.
 *
 * This script never writes to game endpoints. It allows at most one POST to the
 * sign-in form selected from the sign-in page, then permits only GET/HEAD.
 * The pvp_battle_action.php endpoint is denied for every method.
 *
 * Only a minimized JSON report is written: static same-origin script hashes and
 * short redacted excerpts, plus key/type-only summaries for state responses.
 * No HTML, response bodies, cookies, headers, request bodies, HAR or screenshots
 * are saved.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ORIGIN = 'https://demonicscans.org';
const SIGN_IN_PATH = '/signin.php';
const PVP_PATHS = ['/pvp.php', '/pvp_battle.php'];
const ACTION_PATH = '/pvp_battle_action.php';
const STATE_PATH = '/pvp_battle_state.php';
const STATIC_ASSET_PATH = /\.(?:js|mjs|css|png|jpe?g|gif|svg|webp|woff2?|ttf|ico|map)$/i;
const MUTATING_PATH = /(?:action|submit|attack|skill|auto.?play|queue|join|create|start|leave|cancel|toggle|challenge|invite|purchase|buy|equip|upgrade|delete|claim|accept|decline)/i;
const MAX_SCRIPT_BYTES = 5 * 1024 * 1024;
const MAX_SOURCES = 40;
const MAX_EXCERPTS_PER_SOURCE = 18;
const MAX_SHAPE_PATHS = 500;

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function safePathLabel(pathname) {
  return String(pathname).split('/').map((segment) => {
    if (/^\d+$/.test(segment) || /^[a-f0-9-]{16,}$/i.test(segment) || segment.includes('@')) return '[ID]';
    return segment.replace(/\d{6,}/g, '[ID]');
  }).join('/');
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

export function isBlockedMutationPath(pathname) {
  if (pathname === ACTION_PATH) return true;
  if (STATIC_ASSET_PATH.test(pathname)) return false;
  return MUTATING_PATH.test(pathname);
}

export function isBlockedMutationRequest(input) {
  let url;
  try {
    url = new URL(input, ORIGIN);
  } catch {
    return true;
  }
  if (url.origin !== ORIGIN || isBlockedMutationPath(url.pathname)) return true;
  const mutationQueryKey = /(?:^|_)(?:action|submit|attack|skill|target|command|move|queue|join|toggle|auto_play|use_skill|cast|execute)(?:$|_)/i;
  for (const key of url.searchParams.keys()) {
    if (mutationQueryKey.test(key)) return true;
  }
  return false;
}

function typeName(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

const KEYED_MAP_CONTAINERS = new Set([
  'players', 'roster', 'members', 'users', 'opponents', 'allies',
  'characters', 'inventory', 'players_by_num', 'players_by_id',
  'members_by_id', 'users_by_id', 'participants_by_id', 'accounts_by_id',
  'units_by_id', 'by_user_id', 'by_match_id', 'by_id'
]);

function safeShapeKey(key, parentPath) {
  const value = String(key);
  const parent = String(parentPath || '').split('.').at(-1);
  const dynamicIdentifier =
    /^\d+$/.test(value) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ||
    /^[A-Za-z0-9_-]{32,}$/.test(value) ||
    value.includes('@') ||
    value.length > 80;
  if (dynamicIdentifier || KEYED_MAP_CONTAINERS.has(parent)) return '[dynamic-key]';
  return value.replace(/\d{6,}/g, '[ID]').slice(0, 96);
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
      for (const [key, child] of entries) {
        const safeKey = safeShapeKey(key, currentPath);
        const childPath = currentPath ? currentPath + '.' + safeKey : safeKey;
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

function redactExcerpt(input, secrets = []) {
  let output = String(input)
    .replace(/((?:csrf|token|password|cookie|authorization|session)[\w-]*\s*[:=]\s*)["'\x60][^"'\x60]*["'\x60]/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED]')
    .replace(/((?:user|player|character|account|match|battle|team)[_-]?id\s*[:=]\s*)(?:"[^"]*"|'[^']*'|`[^`]*`|\d+)/gi, '$1[IDENTIFIER_REDACTED]')
    .replace(/((?:user|player|character|account|display)[_-]?(?:name|email)\s*[:=]\s*)["'\x60][^"'\x60]*["'\x60]/gi, '$1[PERSONAL_VALUE_REDACTED]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[EMAIL_REDACTED]')
    .replace(/\b\d{6,}\b/g, '[NUMERIC_ID_REDACTED]')
    .replace(/([?&](?:csrf|token|session|auth|key|signature)=)[^&\s"'<>]+/gi, '$1[REDACTED]')
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[LONG_VALUE_REDACTED]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, (candidate) => {
      try {
        const url = new URL(candidate);
        return url.origin + safePathLabel(url.pathname);
      } catch {
        return '[URL_REDACTED]';
      }
    })
    .replace(/\s+/g, ' ')
    .trim();

  for (const secret of secrets) {
    if (secret) output = output.split(secret).join('[REDACTED]');
  }
  return output.slice(0, 320);
}

export function extractSourceExcerpts(source, secrets = []) {
  const text = String(source);
  const pattern = /pvp_battle_state|pvp_battle_action|since_log_id|is_party_leader|can_toggle_auto|user_id|turn_id|csrf|cost|me\.skills|\.skills\b/gi;
  const excerpts = [];

  if (text.includes('\n')) {
    const lines = text.split(/\r?\n/);
    for (let index = 0; index < lines.length && excerpts.length < MAX_EXCERPTS_PER_SOURCE; index += 1) {
      if (pattern.test(lines[index])) {
        pattern.lastIndex = 0;
        excerpts.push({ line: index + 1, excerpt: redactExcerpt(lines[index], secrets) });
      }
      pattern.lastIndex = 0;
    }
    return excerpts;
  }

  let match;
  while ((match = pattern.exec(text)) && excerpts.length < MAX_EXCERPTS_PER_SOURCE) {
    const start = Math.max(0, match.index - 150);
    const end = Math.min(text.length, match.index + match[0].length + 150);
    excerpts.push({
      offset: match.index,
      excerpt: redactExcerpt(text.slice(start, end), secrets)
    });
  }
  return excerpts;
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

async function collectScripts(page, secrets) {
  const entries = await page.locator('script[src]').evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('src')).filter(Boolean)
  );
  const unique = [...new Set(entries)].slice(0, MAX_SOURCES);
  const result = [];

  for (const rawUrl of unique) {
    let resourceUrl;
    try {
      resourceUrl = new URL(rawUrl, page.url());
    } catch {
      continue;
    }
    const safePath = canonicalPath(resourceUrl.toString());
    if (!safePath || !/\.js$/i.test(safePath) || isBlockedMutationRequest(resourceUrl)) continue;

    let response;
    try {
      response = await page.request.get(resourceUrl.toString(), { timeout: 10000 });
    } catch {
      result.push({ path: safePathLabel(safePath), status: 'fetch_failed' });
      continue;
    }

    const contentType = (response.headers()['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!response.ok() || !/(?:javascript|ecmascript|text\/plain)/i.test(contentType)) {
      result.push({ path: safePathLabel(safePath), status: response.status(), contentType });
      continue;
    }

    const body = await response.body();
    if (body.length > MAX_SCRIPT_BYTES) {
      result.push({ path: safePathLabel(safePath), status: response.status(), contentType, omitted: 'size_limit' });
      continue;
    }

    const source = body.toString('utf8');
    result.push({
      path: safePathLabel(safePath),
      status: response.status(),
      contentType,
      bytes: body.length,
      sha256: sha256(body),
      excerpts: extractSourceExcerpts(source, secrets)
    });
  }
  return result;
}

function summarizeBlocked(blocked) {
  const counts = new Map();
  for (const item of blocked) {
    const key = item.method + ' ' + item.path;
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
  assert.equal(canonicalPath('https://demonicscans.org/pvp.php?id=123&token=secret'), '/pvp.php');
  assert.equal(canonicalPath('https://attacker.example/pvp.php'), null);
  assert.equal(isBlockedMutationPath('/pvp_battle_action.php'), true);
  assert.equal(isBlockedMutationPath('/api/match/join'), true);
  assert.equal(isBlockedMutationPath('/assets/action-helper.js'), false);
  assert.equal(isBlockedMutationPath('/pvp_battle_state.php'), false);
  assert.equal(isBlockedMutationRequest('https://demonicscans.org/pvp_battle.php?match_id=123&since_log_id=0'), false);
  assert.equal(isBlockedMutationRequest('https://demonicscans.org/pvp_battle.php?action=use_skill&skill_id=1'), true);
  assert.equal(isBlockedMutationRequest('https://attacker.example/pvp.php'), true);

  const shape = summarizeJsonShape({
    me: { user_id: 12345, skills: [{ id: 99, name: 'hidden-name', cost: 0 }] },
    match: { match_id: 456, resource_cost: null },
    teams: {
      ally: {
        players_by_num: {
          '987654321': { user_id: 987654321, display_name: 'private-player-name' }
        }
      }
    },
    csrf_token: 'never-retain-this'
  });
  assert.ok(shape.includes('$.me.user_id:number'));
  assert.ok(shape.includes('$.me.skills[].cost:number'));
  assert.ok(shape.includes('$.me.skills[].cost:class=explicit_zero'));
  assert.ok(shape.includes('$.match.resource_cost:class=null'));
  assert.ok(shape.includes('$.teams.ally.players_by_num.[dynamic-key]:object'));
  assert.ok(!JSON.stringify(shape).includes('private-player-name'));
  assert.ok(!shape.some((entry) => /12345|987654321|456|99|hidden-name|never-retain-this/.test(entry)));

  const excerpts = extractSourceExcerpts(
    'const csrfToken = "private-token-value"; const user_id = 987654321; const email = "player@example.com"; fetch("/pvp_battle_state.php?csrf=private-token-value");'
  );
  assert.ok(excerpts.length > 0);
  const serialized = JSON.stringify(excerpts);
  assert.ok(!serialized.includes('private-token-value'));
  assert.ok(!serialized.includes('987654321'));
  assert.ok(!serialized.includes('player@example.com'));
  assert.ok(serialized.includes('[REDACTED]'));

  process.stdout.write('Phase 1 capture safety contract tests passed\n');
}

async function runCapture() {
  checkEnvironment();

  const secrets = [
    process.env.DEMONICSCANS_LOGIN_USER,
    process.env.DEMONICSCANS_LOGIN_PASSWORD
  ];
  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.cwd(), 'phase1-capture-output');
  const report = {
    schema: 'veyra.phase1.readonly_capture.v1',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'manual_read_only_authenticated_capture',
    origin: ORIGIN,
    authentication: { attempted: false, succeeded: false },
    pages: [],
    scripts: [],
    stateResponses: [],
    blockedNonReadRequests: [],
    actionEndpointBlocked: true,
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
      accountOrMatchIdentifiers: false
    }
  };

  let playwright;
  try {
    ({ chromium: playwright } = await import('playwright'));
  } catch {
    throw safeFailure('playwright_dependency_unavailable');
  }

  const browser = await playwright.launch({ headless: true });
  let authPostPath = null;
  let authPostConsumed = false;
  const blocked = [];
  const stateResponseTasks = [];
  const stateResponses = [];
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  const page = await context.newPage();

  await context.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    const method = request.method().toUpperCase();
    const requestPath = requestUrl.origin === ORIGIN ? safePathLabel(requestUrl.pathname) : '[external-origin]';

    if (requestUrl.origin !== ORIGIN) {
      blocked.push({ method, path: requestPath });
      await route.abort();
      return;
    }

    if (isBlockedMutationRequest(request.url())) {
      blocked.push({ method, path: safePathLabel(requestUrl.pathname) });
      await route.abort();
      return;
    }

    if (method === 'GET' || method === 'HEAD') {
      await route.continue();
      return;
    }

    if (
      method === 'POST' &&
      authPostPath !== null &&
      requestUrl.pathname === authPostPath &&
      request.isNavigationRequest() &&
      !authPostConsumed
    ) {
      authPostConsumed = true;
      await route.continue();
      return;
    }

    blocked.push({ method, path: requestPath });
    await route.abort();
  });

  page.on('response', (response) => {
    const task = (async () => {
      const url = new URL(response.url());
      if (
        url.origin !== ORIGIN ||
        url.pathname !== STATE_PATH ||
        response.request().method().toUpperCase() !== 'GET'
      ) return;

      let parsed;
      try {
        parsed = await response.json();
      } catch {
        stateResponses.push({
          method: 'GET',
          path: STATE_PATH,
          status: response.status(),
          contentType: (response.headers()['content-type'] || '').split(';')[0],
          parseableJson: false
        });
        return;
      }

      stateResponses.push({
        method: 'GET',
        path: STATE_PATH,
        status: response.status(),
        contentType: (response.headers()['content-type'] || '').split(';')[0],
        parseableJson: true,
        shape: summarizeJsonShape(parsed)
      });
    })().catch(() => {
      stateResponses.push({ method: 'GET', path: STATE_PATH, parseableJson: false });
    });
    stateResponseTasks.push(task);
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
    await page.waitForTimeout(1500);

    for (const pagePath of PVP_PATHS) {
      let navigationSucceeded = false;
      try {
        await page.goto(ORIGIN + pagePath, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.waitForTimeout(1200);
        navigationSucceeded = true;
      } catch {
        // Keep a sanitized status only; never print the original error or URL.
      }

      const currentPath = canonicalPath(page.url());
      const reachedRequestedPage = navigationSucceeded && currentPath === pagePath;
      if (pagePath === PVP_PATHS[0]) {
        report.authentication.succeeded = reachedRequestedPage || currentPath === PVP_PATHS[1];
      }

      const pageRecord = {
        requestedPath: pagePath,
        reached: reachedRequestedPage,
        finalPath: currentPath ? safePathLabel(currentPath) : null,
        redirectedToSignIn: currentPath === SIGN_IN_PATH
      };
      report.pages.push(pageRecord);

      if (!reachedRequestedPage) continue;
      const scripts = await collectScripts(page, secrets);
      report.scripts.push({ pagePath, resources: scripts });
    }

    await Promise.allSettled(stateResponseTasks);
    report.stateResponses = stateResponses.slice(0, 20);
    report.blockedNonReadRequests = summarizeBlocked(blocked);
    report.securitySummary = {
      signInPostAllowedAtMostOnce: true,
      signInPostConsumed: authPostConsumed,
      onlyGetHeadAfterSignIn: true,
      actionEndpointNeverAllowed: true,
      crossOriginRequestsBlocked: true,
      blockedRequestCount: blocked.length
    };

    await writeReport(report, outputDir);
    if (!report.authentication.succeeded) throw safeFailure('authenticated_pvp_page_not_reached');
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  process.stdout.write('Sanitized Phase 1 read-only capture written\n');
}

const directExecution = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (directExecution) {
  const mode = process.argv[2];
  const task = mode === '--self-test' ? runSelfTest() : runCapture();
  task.catch(async (error) => {
    const code = /^[a-z0-9_]+$/.test(error?.code || '') ? error.code : 'capture_failed';
    process.stderr.write('Phase 1 read-only capture failed: ' + code + '\n');
    if (mode === '--self-test' && error?.code === 'ERR_ASSERTION') {
      process.stderr.write('Self-test assertion: ' + String(error.message || '').replace(/\\s+/g, ' ').slice(0, 240) + '\n');
    }
    process.exitCode = 1;
  });
}
