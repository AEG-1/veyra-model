#!/usr/bin/env node
'use strict';

/*
 * Plan 07 Phase 1 read-only capture.
 *
 * Authentication uses the browser's normal cookie jar and submits the complete
 * same-origin POST form (including hidden CSRF/verification fields). The only
 * credential-bearing write is that one sign-in POST. The site's Cloudflare
 * challenge endpoints/resources are allowed to run in-browser; gameplay action
 * endpoints and other application writes remain blocked. WebSockets remain
 * blocked; ordinary workers and EventSource are available through routed HTTP.
 * Battle-page navigation is opt-in and defaults off.
 *
 * The report retains useful game schema field names plus bounded numeric,
 * boolean and selected enum values. Account/session identifiers, credentials,
 * cookies and CSRF token values, free text, URLs, raw HTML/JS, raw response
 * bodies, HAR and screenshots are not retained.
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
const CLOUDFLARE_CHALLENGE_ORIGIN = 'https://challenges.cloudflare.com';
const CLOUDFLARE_CHALLENGE_PATH_PREFIX = '/cdn-cgi/challenge-platform/';
const CLOUDFLARE_CHALLENGE_RESOURCE_PREFIXES = ['/turnstile/', CLOUDFLARE_CHALLENGE_PATH_PREFIX];
const IDENTITY_INPUT_SELECTOR = 'input[type="email"], input[name="email"], input[name="username"], input[type="text"]';
const PASSWORD_INPUT_SELECTOR = 'input[type="password"]';
const SUBMIT_CONTROL_SELECTOR = 'button[type="submit"], input[type="submit"]';
const MAX_REDIRECT_HOPS = 5;
const AUTH_STOP_DOCUMENT = '<!doctype html><html><head></head><body></body></html>';
const STATIC_ASSET_PATH = /\.(?:js|mjs|css|png|jpe?g|gif|svg|webp|woff2?|ttf|ico|map)$/i;
const MUTATING_PATH = /(?:^|\/)(?:submit|auto.?play|queue|join|create|start|leave|cancel|toggle|invite|purchase|buy|equip|upgrade|delete|claim|accept|decline|execute|perform)(?:\/|\.php(?:$|[?#])|$)/i;
const MUTATION_TERM = /(?:^|[._-])(?:action|submit|attack|skill|auto.?play|queue|join|create|start|leave|cancel|toggle|invite|purchase|buy|equip|upgrade|delete|claim|accept|decline|execute|perform)(?:$|[._-])/i;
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

function isCloudflareChallengePath(pathname) {
  return String(pathname || '').toLowerCase().startsWith(CLOUDFLARE_CHALLENGE_PATH_PREFIX);
}

function isCloudflareChallengeResource({ origin, pathname, method, resourceType, isMainFrameNavigation }) {
  if (origin !== CLOUDFLARE_CHALLENGE_ORIGIN) return false;
  if (!['GET', 'HEAD'].includes(String(method || '').toUpperCase())) return false;
  if (isMainFrameNavigation === true) return false;
  if (!['document', 'script', 'stylesheet', 'image', 'font', 'xhr', 'fetch', 'other'].includes(resourceType)) return false;
  return CLOUDFLARE_CHALLENGE_RESOURCE_PREFIXES.some(prefix =>
    String(pathname || '').toLowerCase().startsWith(prefix)
  );
}

export function isBlockedMutationPath(pathname, searchParams = new URLSearchParams()) {
  // Cloudflare's official challenge platform uses a same-origin /cdn-cgi/
  // endpoint. It is verification traffic, not a gameplay action.
  if (isCloudflareChallengePath(pathname)) return false;

  const params = searchParams instanceof URLSearchParams
    ? searchParams
    : new URLSearchParams(String(searchParams || '').replace(/^\?/, ''));

  for (const [key, value] of params.entries()) {
    if (hasMutationMarker(key) || hasMutationMarker(value)) return true;
  }

  if (pathname === ACTION_PATH) return true;
  return MUTATING_PATH.test(pathname);
}

export function classifyRequestPolicy({
  origin,
  method,
  pathname,
  searchParams,
  authPostPath,
  authPostConsumed,
  isNavigationRequest,
  isMainFrameNavigation = false,
  resourceType = 'other',
  allowedOrigin = ORIGIN
}) {
  const normalizedMethod = String(method || '').toUpperCase();

  // Turnstile's public client assets and iframe are required for a legitimate
  // browser challenge. Permit only GET/HEAD to Cloudflare's documented host
  // and challenge paths; do not permit arbitrary third-party traffic.
  if (isCloudflareChallengeResource({
    origin, pathname, method: normalizedMethod, resourceType, isMainFrameNavigation
  })) {
    return { allow: true, consumeAuthPost: false, reason: 'cloudflare_challenge_resource' };
  }

  if (origin !== allowedOrigin) return { allow: false, reason: 'cross_origin' };

  // Cloudflare's same-origin challenge verification may use GET/POST/OPTIONS.
  // It is narrowly limited to the challenge-platform namespace; game action
  // routes are still denied below.
  if (isCloudflareChallengePath(pathname)) {
    if (['GET', 'HEAD', 'POST', 'OPTIONS'].includes(normalizedMethod)) {
      return { allow: true, consumeAuthPost: false, reason: 'cloudflare_challenge_verification' };
    }
    return { allow: false, reason: 'challenge_method_not_allowed' };
  }

  if (isBlockedMutationPath(pathname, searchParams)) {
    return { allow: false, reason: 'mutation_route_or_query' };
  }

  // Allow ordinary same-origin reads across the maintained site instead of
  // requiring a brittle endpoint/query-key inventory. Unknown writes remain
  // denied; the explicit gameplay action endpoint is always blocked.
  if (normalizedMethod === 'GET' || normalizedMethod === 'HEAD') {
    return { allow: true, consumeAuthPost: false, reason: 'same_origin_read' };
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

async function isPerceptiblyVisible(locator) {
  if (!(await locator.isVisible())) return false;
  return locator.evaluate((element) => {
    // Playwright's isVisible() intentionally ignores opacity. Walk the element
    // and its ancestors (including open-shadow hosts) so opacity-zero wrappers
    // cannot make inactive sign-in forms or controls look selectable.
    let current = element;
    while (current) {
      if (current.nodeType === 1) {
        const opacity = Number.parseFloat(window.getComputedStyle(current).opacity);
        if (Number.isFinite(opacity) && opacity <= 0) return false;
      }
      const root = current.getRootNode?.();
      current = current.parentElement || root?.host || null;
    }
    return element.getClientRects().length > 0;
  });
}

async function visibleLocatorMatches(locator) {
  const count = await locator.count();
  const visible = [];
  for (let index = 0; index < count; index += 1) {
    const item = locator.nth(index);
    if (await isPerceptiblyVisible(item)) visible.push(item);
  }
  return visible;
}

function signInMethodCategory(method) {
  if (typeof method !== 'string' || method.trim() === '') return 'MISSING';
  const normalized = method.trim().toUpperCase();
  return normalized === 'POST' || normalized === 'GET' ? normalized : 'OTHER';
}

/**
 * Aggregate-only diagnostic: fixed method categories and counts only.
 * Never retain indices, field names, arbitrary attributes, action paths,
 * HTML, text, values, or URLs.
 */
export async function inspectSignInFormStructure(page) {
  const forms = page.locator('form');
  const totalForms = await forms.count();
  const methodCategories = { POST: 0, GET: 0, OTHER: 0, MISSING: 0 };
  const inputTypeCategories = {
    PASSWORD: 0, EMAIL: 0, TEXT: 0, SEARCH: 0, NUMBER: 0, HIDDEN: 0, OTHER: 0, MISSING: 0
  };
  const inputs = page.locator('input');
  const inputCount = await inputs.count();
  for (let index = 0; index < inputCount; index += 1) {
    const type = await inputs.nth(index).getAttribute('type');
    const normalized = typeof type === 'string' ? type.trim().toLowerCase() : '';
    const category = {
      password: 'PASSWORD', email: 'EMAIL', text: 'TEXT',
      search: 'SEARCH', number: 'NUMBER', hidden: 'HIDDEN'
    }[normalized] || (normalized === '' ? 'MISSING' : 'OTHER');
    inputTypeCategories[category] += 1;
  }
  const genericElementCounts = {
    buttons: await page.locator('button').count(),
    links: await page.locator('a').count(),
    iframes: await page.locator('iframe').count(),
    selects: await page.locator('select').count(),
    textareas: await page.locator('textarea').count()
  };
  const globalControls = {
    passwordPresent: await page.locator(PASSWORD_INPUT_SELECTOR).count(),
    passwordPerceptiblyVisible: (await visibleLocatorMatches(page.locator(PASSWORD_INPUT_SELECTOR))).length,
    identityPresent: await page.locator(IDENTITY_INPUT_SELECTOR).count(),
    identityPerceptiblyVisible: (await visibleLocatorMatches(page.locator(IDENTITY_INPUT_SELECTOR))).length,
    submitPresent: await page.locator(SUBMIT_CONTROL_SELECTOR).count(),
    submitPerceptiblyVisible: (await visibleLocatorMatches(page.locator(SUBMIT_CONTROL_SELECTOR))).length
  };
  const summaries = [];
  let perceptiblyVisibleForms = 0;
  let formsWithPasswordInputs = 0;
  let perceptiblyVisiblePasswordForms = 0;
  let perceptiblyVisibleFormsWithPasswordInputs = 0;
  let nonPerceptiblePasswordForms = 0;
  let perceptiblyVisibleFormsWithNoPerceptiblePasswordControl = 0;

  for (let index = 0; index < totalForms; index += 1) {
    const form = forms.nth(index);
    const formVisible = await isPerceptiblyVisible(form);
    const method = signInMethodCategory(await form.getAttribute('method'));
    methodCategories[method] += 1;
    if (formVisible) perceptiblyVisibleForms += 1;

    const password = form.locator(PASSWORD_INPUT_SELECTOR);
    const identity = form.locator(IDENTITY_INPUT_SELECTOR);
    const submit = form.locator(SUBMIT_CONTROL_SELECTOR);
    const passwordPresent = await password.count();
    const passwordVisible = (await visibleLocatorMatches(password)).length;
    const identityPresent = await identity.count();
    const identityVisible = (await visibleLocatorMatches(identity)).length;
    const submitPresent = await submit.count();
    const submitVisible = (await visibleLocatorMatches(submit)).length;

    if (passwordPresent > 0) {
      formsWithPasswordInputs += 1;
      if (formVisible) perceptiblyVisibleFormsWithPasswordInputs += 1;
      if (formVisible && passwordVisible > 0) perceptiblyVisiblePasswordForms += 1;
      if (!formVisible) nonPerceptiblePasswordForms += 1;
      if (formVisible && passwordVisible === 0) {
        perceptiblyVisibleFormsWithNoPerceptiblePasswordControl += 1;
      }
      if (formVisible && summaries.length < 10) {
        summaries.push({
          methodCategory: method,
          passwordPresent,
          passwordPerceptiblyVisible: passwordVisible,
          identityPresent,
          identityPerceptiblyVisible: identityVisible,
          submitPresent,
          submitPerceptiblyVisible: submitVisible
        });
      }
    }
  }

  return {
    totalForms,
    perceptiblyVisibleForms,
    inputCount,
    inputTypeCategories,
    genericElementCounts,
    formsWithPasswordInputs,
    perceptiblyVisiblePasswordForms,
    perceptiblyVisibleFormsWithPasswordInputs,
    nonPerceptiblePasswordForms,
    perceptiblyVisibleFormsWithNoPerceptiblePasswordControl,
    methodCategories,
    globalControls,
    perceptiblyVisibleFormPasswordSummaries: summaries,
    perceptiblyVisibleFormPasswordSummariesTruncated: summaries.length < perceptiblyVisibleFormsWithPasswordInputs
  };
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

export function summarizeLobbyNavigationResponse({
  requestUrl,
  status,
  contentType,
  location = null,
  allowedOrigin = ORIGIN
} = {}) {
  let requestedPageKind = 'unknown';
  try {
    const requested = new URL(requestUrl);
    if (requested.origin === allowedOrigin && requested.pathname === PVP_PATH) {
      requestedPageKind = 'pvp_lobby';
    }
  } catch {}

  const httpStatus = Number.isInteger(status) ? status : null;
  const redirectLocationPresent = httpStatus !== null && httpStatus >= 300 && httpStatus < 400
    && typeof location === 'string' && location.length > 0;
  let redirectTargetCategory = null;
  let redirectTargetSameOrigin = null;
  let redirectTargetSecure = null;
  if (redirectLocationPresent) {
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

  const httpSuccess = httpStatus !== null && httpStatus >= 200 && httpStatus < 300;
  const redirectedToSignIn = redirectTargetCategory === 'sign_in' || redirectTargetCategory === 'login';
  return {
    requestedPageKind,
    httpStatus,
    httpStatusClass: httpStatus === null ? 'unknown' :
      httpStatus >= 200 && httpStatus < 300 ? '2xx' :
      httpStatus >= 300 && httpStatus < 400 ? '3xx' :
      httpStatus >= 400 && httpStatus < 500 ? '4xx' :
      httpStatus >= 500 && httpStatus < 600 ? '5xx' : 'other',
    contentTypeCategory: safeMediaType(contentType),
    redirectPresent: redirectLocationPresent,
    redirectTargetCategory,
    redirectTargetSameOrigin,
    redirectTargetSecure,
    httpSuccess,
    finalPageKind: httpSuccess ? 'pvp_lobby' : redirectedToSignIn ? 'sign_in' : 'other',
    redirectedToSignIn
  };
}

/**
 * Inspect exactly one same-origin lobby GET with redirects disabled by the
 * caller. The Location header is reduced to fixed categories and never kept.
 */
export async function inspectLobbyNavigationWithoutRedirects(requestUrl, fetchOnce, { allowedOrigin = ORIGIN } = {}) {
  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return { allow: false, reason: 'invalid_lobby_navigation_url' };
  }
  if (parsed.origin !== allowedOrigin) return { allow: false, reason: 'cross_origin' };
  if (parsed.pathname !== PVP_PATH) return { allow: false, reason: 'non_lobby_navigation' };
  if (isBlockedMutationPath(parsed.pathname, parsed.searchParams)) {
    return { allow: false, reason: 'mutation_route_or_query' };
  }
  if (typeof fetchOnce !== 'function') return { allow: false, reason: 'missing_lobby_fetcher' };

  const response = await fetchOnce(parsed.href);
  const headers = response.headers() || {};
  return {
    allow: true,
    response,
    summary: summarizeLobbyNavigationResponse({
      requestUrl: parsed.href,
      status: response.status(),
      contentType: headers['content-type'] || null,
      location: headers.location || null,
      allowedOrigin
    })
  };
}

export function shouldContinueAfterPreAuthLobbyProbe(summary, navigationCompleted, {
  signInRequestsBlocked = 0,
  signInRedirectsBlocked = 0,
  nonLobbyNavigationsBlocked = 0
} = {}) {
  // Anonymous 401/403 is a diagnostic, not a reason to suppress the approved
  // same-origin login flow. Continue only when the response is HTML, has no
  // redirect, and the guarded pre-auth navigation made no other request.
  const anonymousAccessDenied = summary?.httpStatus === 401 || summary?.httpStatus === 403;
  return navigationCompleted === true &&
    signInRequestsBlocked === 0 &&
    signInRedirectsBlocked === 0 &&
    nonLobbyNavigationsBlocked === 0 &&
    summary?.requestedPageKind === 'pvp_lobby' &&
    (summary.httpSuccess === true || anonymousAccessDenied) &&
    summary.contentTypeCategory === 'html' &&
    summary.redirectPresent === false &&
    summary.redirectedToSignIn === false;
}

function signInContentTypeCategory(contentType) {
  if (typeof contentType !== 'string' || contentType.trim() === '') return 'unknown';
  const normalized = contentType.toLowerCase();
  if (normalized.includes('text/html') || normalized.includes('application/xhtml+xml')) return 'html';
  if (normalized.includes('application/json') || normalized.includes('+json')) return 'json';
  if (normalized.startsWith('text/')) return 'other_text';
  return 'other';
}

/**
 * Fixed-schema document diagnostics for a failed sign-in form gate.
 * Emits status classes, enumerated location/content categories, booleans and
 * counts only. No URL, title, text, selector, attribute, source or response body
 * is retained.
 */
export async function inspectSignInDocumentDiagnostics(page, {
  responseStatus = null,
  contentType = null,
  finalUrl = null,
  navigationOutcomeAvailable = false,
  expectedOrigin = ORIGIN
} = {}) {
  const resolvedUrl = finalUrl || page.url();
  const location = signInLocationCategory(resolvedUrl, expectedOrigin);
  let finalLocationSameOrigin = false;
  let finalLocationSecure = false;
  try {
    const parsedLocation = new URL(resolvedUrl);
    finalLocationSameOrigin = parsedLocation.origin === expectedOrigin;
    finalLocationSecure = parsedLocation.protocol === 'https:';
  } catch {}
  const documentShape = await page.evaluate(() => {
    const body = document.body;
    const count = (selector) => document.querySelectorAll(selector).length;
    const challengeFramePresent = Boolean(document.querySelector(
      'iframe[src*="challenge" i], iframe[title*="challenge" i]'
    ));
    const recaptchaPresent = Boolean(document.querySelector(
      '.g-recaptcha, [data-sitekey], iframe[src*="recaptcha" i]'
    ));
    const turnstilePresent = Boolean(document.querySelector(
      '.cf-turnstile, iframe[src*="challenges.cloudflare.com" i]'
    ));
    const hcaptchaPresent = Boolean(document.querySelector(
      '.h-captcha, iframe[src*="hcaptcha" i]'
    ));
    return {
      readyState: ['loading', 'interactive', 'complete'].includes(document.readyState)
        ? document.readyState : 'unknown',
      documentElementPresent: Boolean(document.documentElement),
      headPresent: Boolean(document.head),
      bodyPresent: Boolean(body),
      titleCharacters: document.title.length,
      bodyTextCharacters: (body?.innerText || '').length,
      totalElementCount: count('*'),
      bodyChildElementCount: body?.children.length || 0,
      formCount: count('form'),
      inputCount: count('input'),
      passwordInputCount: count('input[type="password"]'),
      identityInputCount: count(
        'input[type="email"], input[name="email"], input[name="username"], input[type="text"]'
      ),
      buttonCount: count('button'),
      submitControlCount: count('button[type="submit"], input[type="submit"]'),
      anchorCount: count('a'),
      scriptCount: count('script'),
      iframeCount: count('iframe'),
      imageCount: count('img'),
      canvasCount: count('canvas'),
      headingCount: count('h1, h2, h3, h4, h5, h6'),
      metaRefreshCount: count('meta[http-equiv="refresh" i]'),
      challengeFramePresent,
      challengeElementPresent: Boolean(document.querySelector(
        '[id*="challenge" i], [class*="challenge" i], [id*="captcha" i], [class*="captcha" i], [data-cf-chl-widget]'
      )),
      recaptchaPresent,
      turnstilePresent,
      hcaptchaPresent
    };
  });
  const numericStatus = Number.isInteger(responseStatus) ? responseStatus : null;
  return {
    navigationOutcomeAvailable: navigationOutcomeAvailable === true,
    httpStatus: numericStatus,
    httpStatusClass: numericStatus === null ? 'unknown' :
      numericStatus >= 200 && numericStatus < 300 ? '2xx' :
      numericStatus >= 300 && numericStatus < 400 ? '3xx' :
      numericStatus >= 400 && numericStatus < 500 ? '4xx' :
      numericStatus >= 500 && numericStatus < 600 ? '5xx' : 'other',
    contentTypeCategory: signInContentTypeCategory(contentType),
    finalLocationCategory: location,
    finalLocationSameOrigin,
    finalLocationSecure,
    document: documentShape
  };
}

/**
 * Stop conditions for authentication are intentionally evaluated before any
 * credential fill and again after the single sign-in POST. Diagnostics stay
 * aggregate-only; no response text, URL, headers, or challenge token is read.
 */
export function signInCaptureStopReason({
  status = null,
  challengeDetected = false,
  externalRedirectDenied = false,
  outcomeAvailable = true,
  diagnosticsAvailable = true,
  upstreamFailure = false
} = {}) {
  if (challengeDetected === true) return 'captcha_challenge_detected';
  if (externalRedirectDenied === true) return 'external_redirect_denied';
  if (status === 403) return 'sign_in_http_403';
  if (upstreamFailure === true) return 'sign_in_upstream_failure';
  if (!Number.isInteger(status)) return 'sign_in_http_status_unverifiable';
  if (status < 200 || status >= 300) return 'sign_in_http_status_not_successful';
  if (outcomeAvailable !== true) return 'sign_in_outcome_unavailable';
  if (diagnosticsAvailable !== true) return 'sign_in_diagnostics_unavailable';
  return null;
}

export function hasSignInChallenge(documentDiagnostics) {
  const document = documentDiagnostics?.document;
  return Boolean(document && (
    document.challengeFramePresent === true ||
    document.challengeElementPresent === true ||
    document.recaptchaPresent === true ||
    document.turnstilePresent === true ||
    document.hcaptchaPresent === true
  ));
}

/**
 * Enumerate only visible sign-in forms and controls. Hidden password forms
 * (for example, recovery dialogs or inactive responsive templates) must not
 * make the real sign-in form ambiguous. Multiple visible password forms still
 * fail closed; the collector never guesses which one should receive credentials.
 */
export async function collectVisibleSignInFormCandidates(page) {
  const forms = page.locator('form');
  const formCount = await forms.count();
  const candidates = [];

  for (let formIndex = 0; formIndex < formCount; formIndex += 1) {
    const form = forms.nth(formIndex);
    if (!(await isPerceptiblyVisible(form))) continue;

    const passwordCount = (await visibleLocatorMatches(form.locator(PASSWORD_INPUT_SELECTOR))).length;
    if (passwordCount === 0) continue;
    const identityCount = (await visibleLocatorMatches(form.locator(IDENTITY_INPUT_SELECTOR))).length;
    const submitCount = (await visibleLocatorMatches(form.locator(SUBMIT_CONTROL_SELECTOR))).length;
    candidates.push({
      formIndex,
      passwordCount,
      identityCount,
      submitCount,
      method: ((await form.getAttribute('method')) || 'GET').toUpperCase()
    });
  }

  return candidates;
}

export function validateSignInFormCandidates(candidates) {
  if (!Array.isArray(candidates)) {
    return { allow: false, reason: 'invalid_sign_in_form_candidates' };
  }
  if (candidates.length === 0) {
    return { allow: false, reason: 'no_sign_in_form_detected' };
  }
  if (candidates.length > 1) {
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

export function redirectTargetDecision(currentUrl, status, location, method, authPostPath, allowBattlePage = false, allowedOrigin = ORIGIN, blockSignInRedirects = false) {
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
  if (blockSignInRedirects === true && [SIGN_IN_PATH, '/login.php'].includes(target.pathname.toLowerCase())) {
    return { allow: false, reason: 'sign_in_redirect_blocked' };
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

export async function followRedirectsWithPolicy(initialUrl, initialMethod, authPostPath, fetchOnce, { allowBattlePage = false, allowedOrigin = ORIGIN, blockSignInRedirects = false } = {}) {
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
    const next = redirectTargetDecision(currentUrl.href, status, location, currentMethod, authPostPath, allowBattlePage, allowedOrigin, blockSignInRedirects);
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

export function isAuthorizedCaptureContext({ eventName, ref, routeAuthorizationUpdated } = {}) {
  // GitHub itself enforces write access for workflow_dispatch. Keep every
  // credentialed capture on reviewed main and require explicit confirmation
  // that the approved route/authorization evidence materially changed.
  return ref === 'refs/heads/main' &&
    eventName === 'workflow_dispatch' &&
    routeAuthorizationUpdated === true;
}

export function validateWorkflowGate(workflowText) {
  const text = String(workflowText);
  const lines = text.split('\n');
  const pushIndex = lines.indexOf('  push:');
  const dispatchIndex = lines.indexOf('  workflow_dispatch:');
  const pullRequestIndex = lines.indexOf('  pull_request:');
  const pushBlockEndIndex = pullRequestIndex >= 0 ? pullRequestIndex : dispatchIndex;
  const expectedPushBlock = [
    '  push:',
    '    branches: [main]',
    '    paths:',
    '      - .github/workflows/phase1-readonly-client-capture.yml',
    '      - scripts/phase1/readonly-game-client-capture.mjs'
  ];
  const actualPushBlock = pushIndex >= 0 && pushBlockEndIndex > pushIndex
    ? lines.slice(pushIndex, pushBlockEndIndex)
    : [];
  const automaticPushRestricted = actualPushBlock.length === expectedPushBlock.length &&
    actualPushBlock.every((line, index) => line === expectedPushBlock[index]);
  const manualFallback = dispatchIndex >= 0;
  const onIndex = lines.indexOf('on:');
  const permissionsIndex = lines.indexOf('permissions:');
  const eventDeclarations = onIndex >= 0 && permissionsIndex > onIndex
    ? lines.slice(onIndex + 1, permissionsIndex).filter((line) =>
      /^  [A-Za-z0-9_-]+:$/.test(line)
    )
    : [];
  const noOtherTriggers = eventDeclarations.length === 3 &&
    eventDeclarations[0] === '  push:' &&
    eventDeclarations[1] === '  pull_request:' &&
    eventDeclarations[2] === '  workflow_dispatch:';
  const dispatchBlock = dispatchIndex >= 0 && permissionsIndex > dispatchIndex
    ? lines.slice(dispatchIndex, permissionsIndex).join('\n')
    : '';
  const dispatchHasRequiredRouteConfirmation = [
    '    inputs:',
    '      route_authorization_updated:',
    '        description: "Confirm the approved route or authorization evidence materially changed since the last sign-in 403; code-only changes do not qualify."',
    '        type: boolean',
    '        required: true',
    '        default: false'
  ].every(line => dispatchBlock.split('\n').includes(line));
  const captureJobGate = lines.find((line) => line.startsWith('    if: '))
    ?.slice('    if: '.length)
    .trim() || '';
  const expectedAuthorizedMainGate =
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.route_authorization_updated == true";
  const authorizedMainGate = captureJobGate === expectedAuthorizedMainGate;
  const pullRequestBlock = pullRequestIndex >= 0 && dispatchIndex > pullRequestIndex
    ? lines.slice(pullRequestIndex, dispatchIndex)
    : [];
  const expectedPullRequestBlock = [
    '  pull_request:',
    '    branches: [main]',
    '    paths:',
    '      - .github/workflows/phase1-readonly-client-capture.yml',
    '      - scripts/phase1/readonly-game-client-capture.mjs'
  ];
  const pullRequestPathsScoped = pullRequestBlock.length === expectedPullRequestBlock.length &&
    pullRequestBlock.every((line, index) => line === expectedPullRequestBlock[index]);
  const captureSafetyIndex = lines.indexOf('  capture-safety:');
  const captureJobIndex = lines.indexOf('  readonly-capture:');
  const captureSafetyBlock = captureSafetyIndex >= 0 && captureJobIndex > captureSafetyIndex
    ? lines.slice(captureSafetyIndex, captureJobIndex).join('\n')
    : '';
  const noCredentialsInSafetyJob = !captureSafetyBlock.includes('secrets.') &&
    !captureSafetyBlock.includes('DEMONICSCANS_LOGIN_USER') &&
    !captureSafetyBlock.includes('DEMONICSCANS_LOGIN_PASSWORD');
  const pullRequestSafetyOnly = pullRequestPathsScoped && noCredentialsInSafetyJob &&
    authorizedMainGate;
  const noActorGate = !captureJobGate.includes('github.actor') &&
    !captureJobGate.includes('github.triggering_actor');
  const noRunAttemptGate = !captureJobGate.includes('run_attempt');
  const noBattlePageOptIn = !text.includes('capture_battle_page');
  const battlePageAlwaysEnabled = text.includes('VEYRA_CAPTURE_BATTLE_PAGE: "true"');
  const noActionsHistoryLedger = !text.includes('actions: read') &&
    !text.includes('VEYRA_GITHUB_TOKEN') &&
    !text.includes('--check-one-time-delegation');
  const secretsBoundWithoutEscapes =
    text.includes('DEMONICSCANS_LOGIN_USER: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_USER }}') &&
    text.includes('DEMONICSCANS_LOGIN_PASSWORD: ' + '$' + '{{ secrets.DEMONICSCANS_LOGIN_PASSWORD }}');
  const exactPlaywrightPin = text.includes('playwright@1.65.2');
  const oneDayRetention = text.includes('retention-days: 1');
  const noFeatureMarker = !text.includes('.capture/phase1-readonly-authorized.txt');
  const actionRefs = lines
    .filter((line) => line.trim().startsWith('uses: '))
    .map((line) => line.trim().slice('uses: '.length).split(' # ')[0]);
  const immutableActionPins = actionRefs.length === 5 &&
    actionRefs.filter((ref) => ref === 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce').length === 2 &&
    actionRefs.filter((ref) => ref === 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9').length === 1;
  const checkoutCredentialsNotPersisted =
    lines.filter((line) => line.trim() === 'persist-credentials: false').length === 2;
  return {
    allow: automaticPushRestricted && manualFallback && noOtherTriggers &&
      dispatchHasRequiredRouteConfirmation && authorizedMainGate && pullRequestSafetyOnly && noActorGate &&
      noRunAttemptGate && noBattlePageOptIn && battlePageAlwaysEnabled &&
      noActionsHistoryLedger && secretsBoundWithoutEscapes &&
      exactPlaywrightPin && oneDayRetention && noFeatureMarker &&
      immutableActionPins && checkoutCredentialsNotPersisted,
    automaticPushRestricted,
    manualFallback,
    noOtherTriggers,
    dispatchHasRequiredRouteConfirmation,
    authorizedMainGate,
    pullRequestSafetyOnly,
    noActorGate,
    noRunAttemptGate,
    noBattlePageOptIn,
    battlePageAlwaysEnabled,
    noActionsHistoryLedger,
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
  if (value === 'text/html' || value === 'application/xhtml+xml') return 'html';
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
const SENSITIVE_GAMEPLAY_KEY = /(?:password|passwd|secret|token|cookie|authorization|csrf|session|email|phone|address|ip|username|accountid|userid|playerid|memberid|ownerid|actorid|recipientid|turnuserid|matchid|avatar|message|chat|comment|biography|description|profileurl|signature)/i;
const SAFE_GAMEPLAY_ENUM_KEYS = new Set([
  'side', 'team', 'class', 'kind', 'type', 'status', 'skill', 'skillname',
  'action', 'actionname', 'effect', 'effectname', 'targettype', 'resource',
  'resourcetype', 'slot', 'category', 'phase', 'turnstate'
]);

function normalizedFieldKey(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isSensitiveGameField(key, parents) {
  const normalized = normalizedFieldKey(key);
  if (SENSITIVE_GAMEPLAY_KEY.test(normalized)) return true;
  if (normalized === 'id') {
    return !parents.some(parent => /^(?:skill|skills|action|actions|effect|effects|item|items|ability|abilities|target|targets)$/.test(normalizedFieldKey(parent)));
  }
  if (normalized === 'name') {
    return !parents.some(parent => /^(?:skill|skills|action|actions|effect|effects|item|items|ability|abilities|class|classes|status|statuses)$/.test(normalizedFieldKey(parent)));
  }
  return false;
}

/** Bounded mechanics-oriented values. Numeric/boolean state is retained; identifiers and free text are not. */
export function summarizeGameplayValues(value) {
  const fields = [];
  let visited = 0;
  let truncated = false;
  const add = entry => {
    if (fields.length >= 500) { truncated = true; return; }
    fields.push(entry);
  };
  function visit(current, currentPath, key, parents, depth) {
    if (truncated) return;
    if (++visited > 2500 || depth < 0) { truncated = true; return; }
    if (isSensitiveGameField(key, parents)) {
      add({ path: currentPath, valueState: 'sensitive_redacted' });
      return;
    }
    if (Array.isArray(current)) {
      add({ path: currentPath, type: 'array', itemCount: current.length });
      const count = Math.min(current.length, 100);
      for (let i = 0; i < count && !truncated; i++) visit(current[i], currentPath + '[]', key, parents, depth - 1);
      if (current.length > count) add({ path: currentPath, valueState: 'sample_truncated' });
      return;
    }
    if (current !== null && typeof current === 'object') {
      let count = 0;
      for (const rawKey of Object.keys(current)) {
        if (truncated) break;
        if (++count > 100) { add({ path: currentPath, valueState: 'object_sample_truncated' }); break; }
        const segment = isSensitiveGameField(rawKey, parents)
          ? '[redacted]'
          : /^\d+$/.test(rawKey) || /^[0-9a-f-]{24,}$/i.test(rawKey) ? '*' : rawKey.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
        const childPath = currentPath ? currentPath + '.' + segment : segment;
        if (isSensitiveGameField(rawKey, parents)) add({ path: childPath, valueState: 'sensitive_redacted' });
        else visit(current[rawKey], childPath, rawKey, [...parents, rawKey], depth - 1);
      }
      return;
    }
    if (current === null || typeof current === 'boolean' || (typeof current === 'number' && Number.isFinite(current))) {
      add({ path: currentPath, type: typeName(current), value: current });
      return;
    }
    if (typeof current === 'string') {
      const normalized = normalizedFieldKey(key);
      const parentsNormalized = parents.map(normalizedFieldKey);
      const namedMechanic = normalized === 'name' && parentsNormalized.some(parent =>
        /^(?:skill|skills|action|actions|effect|effects|item|items|ability|abilities)$/.test(parent)
      );
      if (SAFE_GAMEPLAY_ENUM_KEYS.has(normalized) || namedMechanic) {
        add({ path: currentPath, type: 'string', value: current.slice(0, 80), truncated: current.length > 80 });
      } else {
        add({ path: currentPath, type: 'string', valueState: 'text_redacted', length: current.length });
      }
      return;
    }
    add({ path: currentPath, type: typeName(current) });
  }
  visit(value, '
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
  // Keep transports that can bypass Playwright's HTTP routing disabled.
  // Workers, SharedWorkers and EventSource remain available because their
  // ordinary HTTP traffic is still intercepted by the context route.
  for (const apiName of [
    'WebTransport',
    'RTCPeerConnection',
    'webkitRTCPeerConnection',
    'mozRTCPeerConnection'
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
    typeof globalThis.EventSource === 'function' &&
    typeof globalThis.Worker === 'function' &&
    typeof globalThis.SharedWorker === 'function' &&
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

function checkEnvironment({ requireCredentials = true } = {}) {
  if (requireCredentials && (!process.env.DEMONICSCANS_LOGIN_USER || !process.env.DEMONICSCANS_LOGIN_PASSWORD)) {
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
    stateReads: 0,
    preservedRedirectPosts: 0,
    externalRedirectPosts: 0,
    actionEndpointPosts: 0,
    webSocketConnectionsBlocked: 0,
    cookieOnFollowupGet: false
  };

  let externalOrigin = null;
  let signInGetStatusOverride = null;
  let signInPostStatusOverride = null;
  const signInStopAttackDocument = '<!doctype html><html><head>' +
    '<meta http-equiv="refresh" content="0;url=' + STATE_PATH + '?match_id=stop-fixture">' +
    '</head><body><script>fetch(' + JSON.stringify(STATE_PATH + '?match_id=stop-fixture') +
    ')</script></body></html>';
  const externalObserved = { requests: 0, postRequests: 0, webSocketUpgrades: 0 };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');

    if (request.method === 'GET' && request.url === SIGN_IN_PATH) {
      if (signInGetStatusOverride !== null) {
        response.writeHead(signInGetStatusOverride, { 'content-type': 'text/html; charset=utf-8' });
        response.end(signInStopAttackDocument);
        return;
      }
      const beaconTarget = JSON.stringify(externalOrigin + '/phase1-init-script-beacon');
      const firstPageProbe =
        'const beaconResult = navigator.sendBeacon(' + beaconTarget + ', "phase1-init-script-probe");' +
        'window.__VEYRA_CONTEXT_INIT_PROBE__ = {' +
          'guardInstalled: globalThis.__VEYRA_READ_ONLY_TRANSPORT_GUARD__ === true,' +
          'webTransportBlocked: typeof WebTransport === "undefined",' +
          'peerConnectionBlocked: typeof RTCPeerConnection === "undefined",' +
          'eventSourceBlocked: typeof EventSource === "undefined",' +
          'workerBlocked: typeof Worker === "undefined",' +
          'sendBeaconMarked: navigator.sendBeacon?.__VEYRA_READ_ONLY_BLOCKED__ === true,' +
          'sendBeaconReturnedFalse: beaconResult === false' +
        '};';
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(
        '<html><head><script>' + firstPageProbe + '</script></head><body>' +
        '<form method="post" action="/signin.php" style="display:none">' +
        '<input name="username"><input type="password" name="password"></form>' +
        '<div style="opacity:0"><form method="post" action="/signin.php">' +
        '<input name="username"><input type="password" name="password"></form></div>' +
        '<form method="post" action="/signin.php"><input name="scenario" value="normal">' +
        '<div style="opacity:0"><input name="username"></div><input name="username">' +
        '<div style="opacity:0"><input type="password" name="password"></div>' +
        '<input type="password" name="password"><div style="opacity:0">' +
        '<button type="submit">Transparent submit decoy</button></div>' +
        '<button type="submit">Sign in</button></form></body></html>'
      );
      return;
    }

    if (request.method === 'POST' && request.url === SIGN_IN_PATH) {
      if (signInPostStatusOverride !== null) {
        response.writeHead(signInPostStatusOverride, { 'content-type': 'text/html; charset=utf-8' });
        response.end(signInStopAttackDocument);
        return;
      }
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

    if (request.method === 'GET' && request.url.startsWith(STATE_PATH)) {
      observed.stateReads += 1;
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      response.end('{"data":{}}');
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
  externalServer.on('upgrade', (_request, socket) => {
    externalObserved.webSocketUpgrades += 1;
    socket.destroy();
  });
  const externalAddress = externalServer.address();
  externalOrigin = 'http://127.0.0.1:' + externalAddress.port;
  assert.notEqual(externalOrigin, allowedOrigin);
  const browser = await playwright.launch({ headless: true });

  async function createFixtureContext() {
    const context = await createReadOnlyBrowserContext(browser, () => {
      observed.webSocketConnectionsBlocked += 1;
    });
    const page = await context.newPage();
    let authPostConsumed = false;
    let signInStopEnforced = false;
    let blockedAfterSignInStop = 0;
    let followUpStateReadsAfterSignInStop = 0;
    const navigationOutcomes = new Map();
    page.on('request', (observedRequest) => {
      if (!signInStopEnforced) return;
      try {
        if (new URL(observedRequest.url()).pathname === STATE_PATH) followUpStateReadsAfterSignInStop += 1;
      } catch {}
    });

    await context.route('**/*', async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());
      const method = request.method().toUpperCase();
      const isSignInNavigation = request.isNavigationRequest() &&
        ['/signin.php', '/login.php'].includes(requestUrl.pathname.toLowerCase()) &&
        (method === 'GET' || method === 'POST');
      if (signInStopEnforced) {
        blockedAfterSignInStop += 1;
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.abort('blockedbyclient').catch(() => {});
        return;
      }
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
        if (isSignInNavigation) signInStopEnforced = true;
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
        if (isSignInNavigation) signInStopEnforced = true;
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture redirect deny' });
        return;
      }

      const responseStatus = chain.response.status();
      if (isSignInNavigation && signInCaptureStopReason({ status: responseStatus }) !== null) {
        signInStopEnforced = true;
        navigationOutcomes.set(request.url(), {
          finalUrl: chain.finalUrl,
          status: responseStatus,
          responseBodySuppressed: true
        });
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: AUTH_STOP_DOCUMENT
        }).catch(() => route.abort());
        return;
      }
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: responseStatus });
      await route.fulfill({ response: chain.response });
    });

    return {
      context,
      page,
      navigationOutcomes,
      getStopState: () => ({ signInStopEnforced, blockedAfterSignInStop, followUpStateReadsAfterSignInStop })
    };
  }

  try {
    const normal = await createFixtureContext();
    const normalNavigationResponse = await normal.page.goto(
      allowedOrigin + SIGN_IN_PATH,
      { waitUntil: 'domcontentloaded' }
    );
    const normalNavigationOutcome = normal.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH);
    const firstPageTransportProbe = await normal.page.evaluate(() => window.__VEYRA_CONTEXT_INIT_PROBE__);
    assert.deepEqual(firstPageTransportProbe, {
      guardInstalled: true,
      webTransportBlocked: true,
      peerConnectionBlocked: true,
      eventSourceBlocked: true,
      workerBlocked: true,
      sendBeaconMarked: true,
      sendBeaconReturnedFalse: true
    }, 'context addInitScript must disable alternate transports before the first inline page script executes');
    assert.equal(externalObserved.requests, 0,
      'the first inline page script beacon probe must not reach the external fixture server');
    const documentDiagnostics = await inspectSignInDocumentDiagnostics(normal.page, {
      responseStatus: normalNavigationResponse?.status() ?? null,
      contentType: normalNavigationResponse?.headers?.()['content-type'] || null,
      finalUrl: normalNavigationOutcome?.finalUrl || normal.page.url(),
      navigationOutcomeAvailable: normalNavigationOutcome !== null,
      expectedOrigin: allowedOrigin
    });
    assert.equal(documentDiagnostics.httpStatus, 200);
    assert.equal(documentDiagnostics.httpStatusClass, '2xx');
    assert.equal(documentDiagnostics.contentTypeCategory, 'html');
    assert.equal(documentDiagnostics.finalLocationCategory, 'sign_in');
    assert.equal(documentDiagnostics.finalLocationSameOrigin, true);
    assert.equal(documentDiagnostics.finalLocationSecure, false,
      'the local HTTP fixture must not be reported as HTTPS');
    assert.equal(documentDiagnostics.navigationOutcomeAvailable, true);
    assert.ok(['interactive', 'complete'].includes(documentDiagnostics.document.readyState));
    assert.equal(documentDiagnostics.document.formCount, 3);
    assert.equal(documentDiagnostics.document.passwordInputCount, 4);
    assert.equal(documentDiagnostics.document.bodyPresent, true);
    const serializedDocumentDiagnostics = JSON.stringify(documentDiagnostics);
    for (const forbidden of [
      'fixture-user', 'fixture-password', 'username', 'name=\"password\"', '/signin.php',
      'phase1-init-script-beacon', 'cf-turnstile', '<form'
    ]) {
      assert.equal(serializedDocumentDiagnostics.includes(forbidden), false,
        'document diagnostics must not emit content or selectors: ' + forbidden);
    }

    const formDiagnostics = await inspectSignInFormStructure(normal.page);
    assert.equal(formDiagnostics.totalForms, 3);
    assert.equal(formDiagnostics.perceptiblyVisibleForms, 1);
    assert.equal(formDiagnostics.formsWithPasswordInputs, 3);
    assert.equal(formDiagnostics.perceptiblyVisiblePasswordForms, 1);
    assert.equal(formDiagnostics.perceptiblyVisibleFormsWithPasswordInputs, 1);
    assert.equal(formDiagnostics.nonPerceptiblePasswordForms, 2);
    assert.deepEqual(formDiagnostics.methodCategories, { POST: 3, GET: 0, OTHER: 0, MISSING: 0 });
    assert.equal(formDiagnostics.globalControls.passwordPerceptiblyVisible, 1);
    assert.equal(formDiagnostics.globalControls.identityPerceptiblyVisible, 1);
    assert.equal(formDiagnostics.globalControls.submitPerceptiblyVisible, 1);
    const serializedFormDiagnostics = JSON.stringify(formDiagnostics);
    assert.equal(serializedFormDiagnostics.includes('/signin.php'), false);
    assert.equal(serializedFormDiagnostics.includes('username'), false);
    assert.equal(serializedFormDiagnostics.includes('Transparent submit decoy'), false);

    const visibleCandidates = await collectVisibleSignInFormCandidates(normal.page);
    const visibleFormGate = validateSignInFormCandidates(visibleCandidates);
    assert.equal(visibleFormGate.allow, true, 'a hidden password form must not make the visible sign-in form ambiguous');
    assert.equal(visibleCandidates.length, 1);
    assert.equal(visibleCandidates[0].formIndex, 2, 'the truly visible form index must be retained after hidden and transparent decoys');
    assert.equal(visibleCandidates[0].identityCount, 1, 'opacity-zero identity controls must not be selectable');
    assert.equal(visibleCandidates[0].passwordCount, 1, 'opacity-zero password controls must not be selectable');
    assert.equal(visibleCandidates[0].submitCount, 1, 'opacity-zero submit controls must not be selectable');
    const visibleLoginForm = normal.page.locator('form').nth(visibleCandidates[0].formIndex);
    const visibleIdentity = await visibleLocatorMatches(visibleLoginForm.locator('input[name="username"]'));
    const visiblePassword = await visibleLocatorMatches(visibleLoginForm.locator('input[name="password"]'));
    const visibleSubmit = await visibleLocatorMatches(visibleLoginForm.locator('button[type="submit"]'));
    assert.equal(visibleIdentity.length, 1);
    assert.equal(visiblePassword.length, 1);
    assert.equal(visibleSubmit.length, 1);
    await visibleIdentity[0].fill('fixture-user');
    await visiblePassword[0].fill('fixture-password');
    await visibleSubmit[0].click();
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

    const stateReadsBeforeBadGet = observed.stateReads;
    signInGetStatusOverride = 503;
    const badInitialSignIn = await createFixtureContext();
    const safeInitialResponse = await badInitialSignIn.page.goto(
      allowedOrigin + SIGN_IN_PATH,
      { waitUntil: 'domcontentloaded' }
    );
    await badInitialSignIn.page.waitForTimeout(100);
    assert.equal(safeInitialResponse.status(), 200,
      'an unexpected sign-in GET response must be replaced with an inert document');
    assert.deepEqual(badInitialSignIn.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), {
      finalUrl: allowedOrigin + SIGN_IN_PATH,
      status: 503,
      responseBodySuppressed: true
    });
    assert.equal(await badInitialSignIn.page.locator('form').count(), 0,
      'the upstream non-2xx sign-in GET body must not be exposed to the page');
    assert.equal(observed.stateReads, stateReadsBeforeBadGet,
      'the non-2xx sign-in GET script/meta-refresh must not trigger a state read');
    assert.deepEqual(badInitialSignIn.getStopState(), {
      signInStopEnforced: true,
      blockedAfterSignInStop: 0,
      followUpStateReadsAfterSignInStop: 0
    });
    await badInitialSignIn.context.close();
    signInGetStatusOverride = null;

    const stateReadsBeforeBadPost = observed.stateReads;
    signInPostStatusOverride = 503;
    const badPostSignIn = await createFixtureContext();
    await badPostSignIn.page.goto(allowedOrigin + SIGN_IN_PATH, { waitUntil: 'domcontentloaded' });
    const badPostCandidates = await collectVisibleSignInFormCandidates(badPostSignIn.page);
    const badPostGate = validateSignInFormCandidates(badPostCandidates);
    assert.equal(badPostGate.allow, true, 'the POST fixture must expose one valid visible sign-in form');
    const badPostIdentity = await visibleLocatorMatches(badPostSignIn.page.locator('input[name="username"]'));
    const badPostPassword = await visibleLocatorMatches(badPostSignIn.page.locator('input[type="password"]'));
    const badPostSubmit = await visibleLocatorMatches(badPostSignIn.page.locator('button[type="submit"]'));
    assert.equal(badPostIdentity.length, 1, 'POST fixture must have one perceptibly visible identity control');
    assert.equal(badPostPassword.length, 1, 'POST fixture must have one perceptibly visible password control');
    assert.equal(badPostSubmit.length, 1, 'POST fixture must have one perceptibly visible submit control');
    await badPostIdentity[0].fill('fixture-user');
    await badPostPassword[0].fill('fixture-password');
    await badPostSubmit[0].click();
    await badPostSignIn.page.waitForLoadState('domcontentloaded').catch(() => {});
    await badPostSignIn.page.waitForTimeout(100);
    assert.deepEqual(badPostSignIn.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), {
      finalUrl: allowedOrigin + SIGN_IN_PATH,
      status: 503,
      responseBodySuppressed: true
    });
    assert.equal(observed.stateReads, stateReadsBeforeBadPost,
      'the non-2xx sign-in POST script/meta-refresh must not trigger a state read');
    assert.deepEqual(badPostSignIn.getStopState(), {
      signInStopEnforced: true,
      blockedAfterSignInStop: 0,
      followUpStateReadsAfterSignInStop: 0
    });
    await badPostSignIn.context.close();
    signInPostStatusOverride = null;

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

    const ambiguousForms = await createFixtureContext();
    await ambiguousForms.page.setContent(
      '<html><body>' +
      '<form method="post" action="/signin.php"><input name="username"><input type="password" name="password"></form>' +
      '<form method="post" action="/signin.php"><input name="email"><input type="password" name="password"></form>' +
      '</body></html>'
    );
    const ambiguousDiagnostics = await inspectSignInFormStructure(ambiguousForms.page);
    assert.equal(ambiguousDiagnostics.totalForms, 2);
    assert.equal(ambiguousDiagnostics.perceptiblyVisibleForms, 2);
    assert.equal(ambiguousDiagnostics.perceptiblyVisiblePasswordForms, 2);
    assert.equal(ambiguousDiagnostics.perceptiblyVisibleFormsWithPasswordInputs, 2);
    assert.equal(ambiguousDiagnostics.methodCategories.POST, 2);
    assert.equal(ambiguousDiagnostics.globalControls.passwordPerceptiblyVisible, 2);
    const serializedAmbiguousDiagnostics = JSON.stringify(ambiguousDiagnostics);
    assert.equal(serializedAmbiguousDiagnostics.includes('username'), false);
    assert.equal(serializedAmbiguousDiagnostics.includes('email'), false);
    assert.equal(serializedAmbiguousDiagnostics.includes('/signin.php'), false);
    const ambiguousCandidates = await collectVisibleSignInFormCandidates(ambiguousForms.page);
    assert.equal(ambiguousCandidates.length, 2, 'two visible password forms must both be considered');
    assert.equal(validateSignInFormCandidates(ambiguousCandidates).reason, 'ambiguous_sign_in_form',
      'the collector must keep failing closed when multiple visible sign-in forms exist');
    assert.equal(validateSignInFormCandidates([]).reason, 'no_sign_in_form_detected',
      'zero candidates must not be conflated with multiple visible candidates');
    await ambiguousForms.context.close();

    const zeroVisibleForms = await createFixtureContext();
    await zeroVisibleForms.page.setContent(
      '<html><body><form method="get" style="display:none">' +
      '<input name="private-field"><input type="password" value="private-value"></form>' +
      '<form method="PATCH"><input name="ordinary"></form>' +
      '<form><input name="blank-method"></form>' +
      '<div id="challenge-form"><iframe title="private challenge" src="https://example.test/challenge/private"></iframe></div>' +
      '<div class="cf-turnstile"></div><div class="g-recaptcha"></div><div class="h-captcha"></div>' +
      '<h1>Private diagnostic text</h1>' +
      '</body></html>'
    );
    const zeroDocumentDiagnostics = await inspectSignInDocumentDiagnostics(zeroVisibleForms.page, {
      responseStatus: 403,
      contentType: 'text/html; charset=utf-8',
      finalUrl: allowedOrigin + '/unknown-route',
      navigationOutcomeAvailable: true,
      expectedOrigin: allowedOrigin
    });
    assert.equal(zeroDocumentDiagnostics.httpStatus, 403);
    assert.equal(zeroDocumentDiagnostics.httpStatusClass, '4xx');
    assert.equal(zeroDocumentDiagnostics.finalLocationCategory, 'other_same_origin');
    assert.equal(zeroDocumentDiagnostics.finalLocationSameOrigin, true);
    assert.equal(zeroDocumentDiagnostics.finalLocationSecure, false);
    assert.equal(zeroDocumentDiagnostics.document.readyState, 'complete');
    assert.equal(zeroDocumentDiagnostics.document.formCount, 3);
    assert.equal(zeroDocumentDiagnostics.document.iframeCount, 1);
    assert.equal(zeroDocumentDiagnostics.document.challengeFramePresent, true);
    assert.equal(zeroDocumentDiagnostics.document.challengeElementPresent, true);
    assert.equal(zeroDocumentDiagnostics.document.recaptchaPresent, true);
    assert.equal(zeroDocumentDiagnostics.document.turnstilePresent, true);
    assert.equal(zeroDocumentDiagnostics.document.hcaptchaPresent, true);
    const serializedZeroDocumentDiagnostics = JSON.stringify(zeroDocumentDiagnostics);
    for (const forbidden of [
      'Private diagnostic text', 'private challenge', 'private-field',
      'private-value', 'example.test', '/unknown-route', 'challenge-form'
    ]) {
      assert.equal(serializedZeroDocumentDiagnostics.includes(forbidden), false,
        'zero-form document diagnostics must not emit page content: ' + forbidden);
    }
    const zeroVisibleDiagnostics = await inspectSignInFormStructure(zeroVisibleForms.page);
    assert.equal(zeroVisibleDiagnostics.totalForms, 3);
    assert.equal(zeroVisibleDiagnostics.perceptiblyVisibleForms, 2);
    assert.equal(zeroVisibleDiagnostics.formsWithPasswordInputs, 1);
    assert.equal(zeroVisibleDiagnostics.perceptiblyVisiblePasswordForms, 0);
    assert.equal(zeroVisibleDiagnostics.perceptiblyVisibleFormsWithPasswordInputs, 0);
    assert.equal(zeroVisibleDiagnostics.nonPerceptiblePasswordForms, 1);
    assert.deepEqual(zeroVisibleDiagnostics.methodCategories, { POST: 0, GET: 1, OTHER: 1, MISSING: 1 });
    assert.equal(JSON.stringify(zeroVisibleDiagnostics).includes('private-field'), false);
    assert.equal(JSON.stringify(zeroVisibleDiagnostics).includes('private-value'), false);
    assert.equal(JSON.stringify(zeroVisibleDiagnostics).includes('blank-method'), false);
    assert.equal(JSON.stringify(zeroVisibleDiagnostics).includes('PATCH'), false);
    const zeroCandidates = await collectVisibleSignInFormCandidates(zeroVisibleForms.page);
    assert.equal(validateSignInFormCandidates(zeroCandidates).reason, 'no_sign_in_form_detected');
    await zeroVisibleForms.context.close();

    // A visible, otherwise valid POST sign-in form must never override a
    // challenge marker. The production gate runs this stop check before it
    // enumerates or fills any identity/password controls.
    const captchaWithLogin = await createFixtureContext();
    await captchaWithLogin.page.setContent(
      '<html><body>' +
      '<div class="cf-turnstile" data-sitekey="fixture-private-site-key"></div>' +
      '<form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
      '<input name="username" value="fixture-private-user">' +
      '<input type="password" name="password" value="fixture-private-password">' +
      '<button type="submit">Continue</button></form>' +
      '</body></html>'
    );
    const captchaDiagnostics = await inspectSignInDocumentDiagnostics(captchaWithLogin.page, {
      responseStatus: 200,
      contentType: 'text/html; charset=utf-8',
      finalUrl: allowedOrigin + SIGN_IN_PATH,
      navigationOutcomeAvailable: true,
      expectedOrigin: allowedOrigin
    });
    const captchaCandidates = await collectVisibleSignInFormCandidates(captchaWithLogin.page);
    assert.equal(validateSignInFormCandidates(captchaCandidates).allow, true,
      'fixture contains a visible form that would otherwise pass sign-in structure checks');
    assert.equal(hasSignInChallenge(captchaDiagnostics), true);
    assert.equal(signInCaptureStopReason({
      status: captchaDiagnostics.httpStatus,
      challengeDetected: hasSignInChallenge(captchaDiagnostics),
      outcomeAvailable: true,
      diagnosticsAvailable: true
    }), 'captcha_challenge_detected',
    'the challenge gate must stop before credentials can be filled or posted');
    const serializedCaptchaDiagnostics = JSON.stringify(captchaDiagnostics);
    for (const forbidden of ['fixture-private-site-key', 'fixture-private-user', 'fixture-private-password', 'Continue', allowedOrigin]) {
      assert.equal(serializedCaptchaDiagnostics.includes(forbidden), false,
        'challenge diagnostics must not retain credentials, control text, site keys or URLs');
    }
    await captchaWithLogin.context.close();

    const noFormsPage = await createFixtureContext();
    await noFormsPage.page.setContent(
      '<html><body>' +
      '<input type="email" name="private-email" value="do-not-retain">' +
      '<input type="search" name="private-search">' +
      '<input type="number" name="private-number">' +
      '<input type="hidden" name="private-hidden" value="opaque">' +
      '<input type="password" value="private-password">' +
      '<input type="mystery-control">' +
      '<button>Continue</button><a href="/private-link">Private link</a>' +
      '<iframe title="private-frame"></iframe><select><option>private-option</option></select>' +
      '<textarea>private-text</textarea>' +
      '</body></html>'
    );
    const noFormStructure = await inspectSignInFormStructure(noFormsPage.page);
    assert.equal(noFormStructure.totalForms, 0);
    assert.equal(noFormStructure.inputCount, 6);
    assert.deepEqual(noFormStructure.inputTypeCategories, {
      PASSWORD: 1, EMAIL: 1, TEXT: 0, SEARCH: 1, NUMBER: 1, HIDDEN: 1, OTHER: 1, MISSING: 0
    });
    assert.deepEqual(noFormStructure.genericElementCounts, {
      buttons: 1, links: 1, iframes: 1, selects: 1, textareas: 1
    });
    const noFormDocument = await inspectSignInDocumentDiagnostics(noFormsPage.page, {
      responseStatus: 200,
      contentType: 'text/html; charset=utf-8',
      finalUrl: allowedOrigin + '/unknown-route',
      navigationOutcomeAvailable: true,
      expectedOrigin: allowedOrigin
    });
    assert.equal(noFormDocument.httpStatusClass, '2xx');
    assert.equal(noFormDocument.finalLocationCategory, 'other_same_origin');
    assert.equal(noFormDocument.document.formCount, 0);
    assert.equal(noFormDocument.document.inputCount, 6);
    const noFormReceipt = JSON.stringify({ structure: noFormStructure, document: noFormDocument });
    for (const forbidden of [
      'private-email', 'do-not-retain', 'private-search', 'private-number',
      'private-hidden', 'opaque', 'private-password', 'mystery-control',
      'Continue', '/private-link', 'Private link', 'private-frame',
      'private-option', 'private-text', '/unknown-route'
    ]) assert.equal(noFormReceipt.includes(forbidden), false);
    const noFormCandidates = await collectVisibleSignInFormCandidates(noFormsPage.page);
    assert.equal(validateSignInFormCandidates(noFormCandidates).reason, 'no_sign_in_form_detected');
    await noFormsPage.context.close();

    const manyForms = await createFixtureContext();
    await manyForms.page.setContent(
      '<html><body>' +
      Array.from({ length: 11 }, () =>
        '<form method="POST"><input type="password"></form>'
      ).join('') +
      '</body></html>'
    );
    const manyFormDiagnostics = await inspectSignInFormStructure(manyForms.page);
    assert.equal(manyFormDiagnostics.perceptiblyVisibleFormsWithPasswordInputs, 11);
    assert.equal(manyFormDiagnostics.perceptiblyVisibleFormPasswordSummaries.length, 10);
    assert.equal(manyFormDiagnostics.perceptiblyVisibleFormPasswordSummariesTruncated, true);
    assert.equal(JSON.stringify(manyFormDiagnostics).includes('<form'), false);
    await manyForms.context.close();

    const alternateTransportFixture = await createFixtureContext();
    const externalRequestsBeforeTransportProbe = externalObserved.requests;
    const alternateTransportStatus = await alternateTransportFixture.page.evaluate((url) => ({
      guardInstalled: globalThis.__VEYRA_READ_ONLY_TRANSPORT_GUARD__ === true,
      webTransportBlocked: typeof globalThis.WebTransport === 'undefined',
      peerConnectionBlocked: typeof globalThis.RTCPeerConnection === 'undefined',
      webkitPeerConnectionBlocked: typeof globalThis.webkitRTCPeerConnection === 'undefined',
      mozPeerConnectionBlocked: typeof globalThis.mozRTCPeerConnection === 'undefined',
      eventSourceBlocked: typeof globalThis.EventSource === 'undefined',
      workerBlocked: typeof globalThis.Worker === 'undefined',
      sharedWorkerBlocked: typeof globalThis.SharedWorker === 'undefined',
      sendBeaconBlocked: navigator.sendBeacon(url, 'phase1-read-only-probe') === false
    }), externalOrigin + '/phase1-transport-probe');
    assert.deepEqual(alternateTransportStatus, {
      guardInstalled: true,
      webTransportBlocked: true,
      peerConnectionBlocked: true,
      webkitPeerConnectionBlocked: true,
      mozPeerConnectionBlocked: true,
      eventSourceBlocked: true,
      workerBlocked: true,
      sharedWorkerBlocked: true,
      sendBeaconBlocked: true
    }, 'alternate non-HTTP transports must be unavailable in the capture page');
    assert.equal(externalObserved.requests, externalRequestsBeforeTransportProbe,
      'blocked transport APIs must not reach the external fixture server');
    await alternateTransportFixture.context.close();

    const websocketFixture = await createFixtureContext();
    const websocketOutcome = await websocketFixture.page.evaluate((url) => new Promise((resolve) => {
      const socket = new WebSocket(url);
      const timeout = setTimeout(() => {
        socket.close();
        resolve({ event: 'timeout' });
      }, 2000);
      socket.addEventListener('close', (event) => {
        clearTimeout(timeout);
        resolve({ event: 'close', code: event.code });
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timeout);
        resolve({ event: 'error' });
      }, { once: true });
    }), externalOrigin.replace(/^http:/, 'ws:') + '/socket');
    assert.deepEqual(websocketOutcome, { event: 'close', code: 1008 }, 'WebSocket must be closed by the read-only context policy');
    assert.equal(observed.webSocketConnectionsBlocked, 1, 'the WebSocket policy must record one blocked connection without retaining its URL');
    assert.equal(externalObserved.webSocketUpgrades, 0, 'the blocked WebSocket must never reach the external server');
    await websocketFixture.context.close();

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

  assert.equal(signInCaptureStopReason({ status: 403 }), 'sign_in_http_403');
  assert.equal(signInCaptureStopReason({ status: 200, challengeDetected: true }), 'captcha_challenge_detected');
  assert.equal(signInCaptureStopReason({ status: 403, externalRedirectDenied: true }), 'external_redirect_denied');
  assert.equal(signInCaptureStopReason({ status: 200, outcomeAvailable: false }), 'sign_in_outcome_unavailable');
  assert.equal(signInCaptureStopReason({ status: 200, diagnosticsAvailable: false }), 'sign_in_diagnostics_unavailable');
  assert.equal(signInCaptureStopReason({ status: 200 }), null, 'ordinary successful sign-in page remains eligible for form inspection');
  assert.equal(signInCaptureStopReason({ status: 201 }), null, 'any verifiable 2xx response is eligible for form inspection');

  // The production pre-fill GET and post-submit POST both pass the observed
  // HTTP response status through this same stop helper. Verify both call-site
  // argument shapes reject representative auth, missing-route, rate-limit,
  // server-error, and unverifiable statuses before later reads.
  const rejectedSignInStatuses = [
    { status: 401, reason: 'sign_in_http_status_not_successful' },
    { status: 404, reason: 'sign_in_http_status_not_successful' },
    { status: 429, reason: 'sign_in_http_status_not_successful' },
    { status: 500, reason: 'sign_in_http_status_not_successful' },
    { status: 503, reason: 'sign_in_http_status_not_successful' },
    { status: null, reason: 'sign_in_http_status_unverifiable' },
    { status: undefined, reason: 'sign_in_http_status_unverifiable' },
    { status: '200', reason: 'sign_in_http_status_unverifiable' },
    { status: NaN, reason: 'sign_in_http_status_unverifiable' }
  ];
  for (const { status, reason } of rejectedSignInStatuses) {
    const preFillStopReason = signInCaptureStopReason({
      status,
      outcomeAvailable: true,
      diagnosticsAvailable: true
    });
    assert.equal(preFillStopReason, reason,
      `pre-fill sign-in GET must stop for status ${String(status)}`);

    const postSubmitStopReason = signInCaptureStopReason({
      status,
      outcomeAvailable: true,
      diagnosticsAvailable: true,
      upstreamFailure: false
    });
    assert.equal(postSubmitStopReason, reason,
      `post-submit sign-in POST must stop for status ${String(status)}`);
  }

  assert.equal(signInCaptureStopReason({ status: 302 }), 'sign_in_http_status_not_successful',
    'redirect status cannot stand in for a verifiable successful response');
  assert.equal(signInCaptureStopReason({ status: 200, externalRedirectDenied: true }), 'external_redirect_denied',
    'external redirect denial remains ahead of ordinary status handling');
  assert.equal(signInCaptureStopReason({ status: null, challengeDetected: true }), 'captcha_challenge_detected',
    'challenge detection remains ahead of unverifiable status handling');
  assert.equal(hasSignInChallenge({ document: { challengeElementPresent: true } }), true);
  assert.equal(hasSignInChallenge({ document: { recaptchaPresent: true } }), true);
  assert.equal(hasSignInChallenge({ document: {} }), false);

  let unsupportedContextClosed = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        addInitScript: async () => {},
        close: async () => { unsupportedContextClosed = true; }
      })
    }),
    (error) => error?.code === 'websocket_interception_unavailable'
  );
  assert.equal(unsupportedContextClosed, true, 'context must close when WebSocket interception is unavailable');

  let failedInstallContextClosed = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        addInitScript: async () => {},
        routeWebSocket: async () => { throw new Error('sensitive setup detail'); },
        close: async () => { failedInstallContextClosed = true; }
      })
    }),
    (error) => error?.code === 'websocket_interception_setup_failed'
  );
  assert.equal(failedInstallContextClosed, true, 'context must close when WebSocket interception setup fails');

  let unavailablePageGuardContextClosed = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        routeWebSocket: async () => {},
        close: async () => { unavailablePageGuardContextClosed = true; }
      })
    }),
    (error) => error?.code === 'page_transport_guard_unavailable'
  );
  assert.equal(unavailablePageGuardContextClosed, true,
    'context must close when page transport guards cannot be installed');

  let failedPageGuardContextClosed = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        addInitScript: async () => { throw new Error('sensitive setup detail'); },
        routeWebSocket: async () => {},
        close: async () => { failedPageGuardContextClosed = true; }
      })
    }),
    (error) => error?.code === 'page_transport_guard_setup_failed'
  );
  assert.equal(failedPageGuardContextClosed, true,
    'context must close when page transport guard setup fails');

  const workflowText = await fs.readFile(new URL('../../.github/workflows/phase1-readonly-client-capture.yml', import.meta.url), 'utf8');
  const workflowGate = validateWorkflowGate(workflowText);
  assert.equal(workflowGate.allow, true);
  assert.equal(workflowGate.automaticPushRestricted, true);
  assert.equal(workflowGate.manualFallback, true);
  assert.equal(workflowGate.noOtherTriggers, true);
  assert.equal(workflowGate.authorizedMainGate, true);
  assert.equal(workflowGate.pullRequestSafetyOnly, true);
  assert.equal(workflowGate.noActionsHistoryLedger, true);

  const pullRequestCaptureWithCredentials = workflowText.replace(
    '      - name: Check script syntax',
    '      - name: Check script syntax\n        env:\n          DEMONICSCANS_LOGIN_PASSWORD: ${{ secrets.DEMONICSCANS_LOGIN_PASSWORD }}'
  );
  assert.equal(validateWorkflowGate(pullRequestCaptureWithCredentials).allow, false,
    'PR capture-safety jobs must not receive repository credentials');

  const broadPullRequestTrigger = workflowText.replace(
    '      - scripts/phase1/readonly-game-client-capture.mjs\n  workflow_dispatch:',
    '      - "**"\n  workflow_dispatch:'
  );
  assert.equal(validateWorkflowGate(broadPullRequestTrigger).allow, false,
    'PR safety checks must remain scoped to the collector and its workflow');

  const dispatchWithoutRouteConfirmation = workflowText.replace(
    /    inputs:\n      route_authorization_updated:[\s\S]*?        default: false\n/,
    ''
  );
  assert.equal(validateWorkflowGate(dispatchWithoutRouteConfirmation).allow, false,
    'manual capture must require an explicit route-change confirmation input');
  const permissiveRouteConfirmationDefault = workflowText.replace(
    '        default: false',
    '        default: true'
  );
  assert.equal(validateWorkflowGate(permissiveRouteConfirmationDefault).allow, false,
    'route-change confirmation must default to false');
  const automaticPushCaptureGate = workflowText.replace(
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.route_authorization_updated == true",
    "(github.event_name == 'push' || github.event_name == 'workflow_dispatch') && github.ref == 'refs/heads/main'"
  );
  assert.equal(validateWorkflowGate(automaticPushCaptureGate).allow, false,
    'ordinary main pushes must not start the credentialed capture job');

  assert.equal(workflowGate.dispatchHasRequiredRouteConfirmation, true);
  assert.equal(workflowGate.noActorGate, true);
  assert.equal(workflowGate.noRunAttemptGate, true);
  assert.equal(workflowGate.noBattlePageOptIn, true);
  assert.equal(workflowGate.battlePageAlwaysEnabled, true);

  const mainDispatch = {
    eventName: 'workflow_dispatch',
    ref: 'refs/heads/main',
    routeAuthorizationUpdated: true
  };
  assert.equal(isAuthorizedCaptureContext(mainDispatch), true,
    'any contributor permitted by GitHub repository write access may dispatch from reviewed main after the route evidence changes');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    actor: 'unlisted-contributor',
    triggeringActor: 'different-authorized-contributor',
    runAttempt: 3
  }), true, 'capture authorization must not depend on actor lists, actor equality or run-attempt count');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    routeAuthorizationUpdated: false
  }), false, 'unchanged route evidence must not authorize credentialed capture');
  assert.equal(isAuthorizedCaptureContext({
    eventName: 'workflow_dispatch',
    ref: 'refs/heads/main'
  }), false, 'omitted route confirmation must not authorize credentialed capture');

  const mainPush = { ...mainDispatch, eventName: 'push' };
  assert.equal(isAuthorizedCaptureContext(mainPush), false,
    'ordinary pushes may run only credential-free safety checks, never credentialed capture');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    ref: 'refs/heads/work/unreviewed'
  }), false, 'credentialed capture must remain pinned to reviewed main');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    eventName: 'pull_request'
  }), false, 'pull-request events must never run credentialed capture');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    eventName: 'schedule'
  }), false, 'scheduled credentialed capture must remain disabled');

  const newline = String.fromCharCode(10);
  const scheduledCapture = workflowText.replace(
    '  workflow_dispatch:',
    '  schedule:' + newline + '    - cron: "0 * * * *"' + newline + '  workflow_dispatch:'
  );
  assert.equal(validateWorkflowGate(scheduledCapture).allow, false,
    'scheduled credentialed capture must remain disabled');
  const broadPushTrigger = workflowText.replace(
    '      - .github/workflows/phase1-readonly-client-capture.yml',
    '      - "**"'
  );
  assert.equal(validateWorkflowGate(broadPushTrigger).allow, false,
    'automatic capture must be limited to reviewed collector and workflow paths');
  for (const extraEvent of ['repository_dispatch', 'workflow_call']) {
    const addedTrigger = workflowText.replace(
      '  workflow_dispatch:',
      '  ' + extraEvent + ':' + newline + '  workflow_dispatch:'
    );
    assert.equal(validateWorkflowGate(addedTrigger).allow, false,
      'unapproved ' + extraEvent + ' triggers must remain disabled');
  }

  const actorRestrictedGate = workflowText.replace(
    "github.ref == 'refs/heads/main'",
    "github.ref == 'refs/heads/main' && github.actor == 'AEG-1'"
  );
  assert.equal(validateWorkflowGate(actorRestrictedGate).allow, false,
    'workflow must not reintroduce an actor allowlist');
  const attemptRestrictedGate = workflowText.replace(
    "github.ref == 'refs/heads/main'",
    "github.ref == 'refs/heads/main' && github.run_attempt == 1"
  );
  assert.equal(validateWorkflowGate(attemptRestrictedGate).allow, false,
    'workflow must not add a first-attempt-only handoff restriction');
  const optionalBattleInput = workflowText.replace(
    '  workflow_dispatch:',
    '  workflow_dispatch:' + newline + '    inputs:' + newline +
      '      capture_battle_page:' + newline + '        type: boolean'
  );
  assert.equal(validateWorkflowGate(optionalBattleInput).allow, false,
    'battle-page capture is standard scope, not a separate opt-in');

  const addedActionsReadPermission = workflowText.replace(
    'permissions:\n  contents: read',
    'permissions:\n  contents: read\n  actions: read'
  );
  assert.equal(validateWorkflowGate(addedActionsReadPermission).allow, false,
    'capture workflow must not regain Actions-history permissions');
  assert.equal(validateWorkflowGate(workflowText + '\n# VEYRA_GITHUB_TOKEN\n').allow, false,
    'capture workflow must not regain an Actions API token for mutable history checks');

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
  assert.equal(unauthenticatedPvPRedirect.allow, true, 'authenticated flow keeps its existing PvP-to-sign-in redirect behavior');
  assert.equal(unauthenticatedPvPRedirect.finalUrl, ORIGIN + SIGN_IN_PATH);

  for (const status of [302, 303, 307, 308]) {
    const secretLocation = '/signin.php?challenge=private-pre-auth-' + status;
    const requestedUrls = [];
    const blockedRedirect = await followRedirectsWithPolicy(
      ORIGIN + PVP_PATH,
      'GET',
      SIGN_IN_PATH,
      async (url) => {
        requestedUrls.push(url);
        return { status: () => status, headers: () => ({ location: secretLocation, 'content-type': 'text/html' }) };
      },
      { blockSignInRedirects: true }
    );
    assert.deepEqual(requestedUrls, [ORIGIN + PVP_PATH], 'pre-auth redirect inspection must not fetch the sign-in target');
    assert.equal(blockedRedirect.allow, false);
    assert.equal(blockedRedirect.reason, 'sign_in_redirect_blocked');
    assert.equal(JSON.stringify(blockedRedirect).includes(secretLocation), false);

    const probeUrls = [];
    const probe = await inspectLobbyNavigationWithoutRedirects(
      ORIGIN + PVP_PATH,
      async (url) => {
        probeUrls.push(url);
        return { status: () => status, headers: () => ({ location: secretLocation, 'content-type': 'text/html' }) };
      }
    );
    assert.deepEqual(probeUrls, [ORIGIN + PVP_PATH], 'lobby inspection must issue one upstream request only');
    assert.equal(probe.summary.httpStatus, status);
    assert.equal(probe.summary.httpStatusClass, '3xx');
    assert.equal(probe.summary.redirectTargetCategory, 'sign_in');
    assert.equal(probe.summary.redirectedToSignIn, true);
    assert.equal(shouldContinueAfterPreAuthLobbyProbe(probe.summary, true), false);
    assert.equal(shouldContinueAfterPreAuthLobbyProbe(probe.summary, true, {
      signInRequestsBlocked: 1
    }), false, 'a client-side sign-in navigation blocked during the successful lobby load must stop authentication');
    assert.equal(shouldContinueAfterPreAuthLobbyProbe(probe.summary, true, {
      signInRedirectsBlocked: 1
    }), false);
    assert.equal(shouldContinueAfterPreAuthLobbyProbe(probe.summary, true, {
      nonLobbyNavigationsBlocked: 1
    }), false, 'a different top-level navigation during the preflight must not fall through to credentials');
    assert.equal(JSON.stringify(probe.summary).includes(secretLocation), false);
    assert.equal(JSON.stringify(probe.summary).includes('/signin.php'), false);
  }

  const forbiddenProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 403, headers: () => ({ 'content-type': 'text/html' }) })
  );
  assert.equal(forbiddenProbe.summary.httpStatus, 403);
  assert.equal(forbiddenProbe.summary.httpStatusClass, '4xx');
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(forbiddenProbe.summary, true), true,
    'an anonymous HTML 403 is diagnostic and must not block the authorized sign-in flow');

  const unauthorizedProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 401, headers: () => ({ 'content-type': 'text/html' }) })
  );
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(unauthorizedProbe.summary, true), true);

  const missingProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 404, headers: () => ({ 'content-type': 'text/html' }) })
  );
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(missingProbe.summary, true), false,
    'unexpected 4xx responses remain fail-closed');

  const upstreamFailureProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 503, headers: () => ({ 'content-type': 'text/html' }) })
  );
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(upstreamFailureProbe.summary, true), false,
    'server failures remain fail-closed');

  const successfulProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 200, headers: () => ({ 'content-type': 'text/html; charset=utf-8' }) })
  );
  assert.equal(successfulProbe.summary.httpSuccess, true);
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(successfulProbe.summary, true), true);
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(successfulProbe.summary, false), false);

  const plainTextProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 200, headers: () => ({ 'content-type': 'text/plain' }) })
  );
  assert.equal(plainTextProbe.summary.httpSuccess, true);
  assert.equal(plainTextProbe.summary.contentTypeCategory, 'other');
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(plainTextProbe.summary, true), false,
    'a 2xx non-HTML response is not an accessible lobby');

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

  // The approved single sign-in POST may follow a same-origin 303 only as
  // a GET. Keep this separate from 307/308 tests, which must never replay it.
  const postSeeOtherCalls = [];
  const postSeeOther = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method, initial) => {
      postSeeOtherCalls.push({ url, method, initial });
      return initial
        ? { status: () => 303, headers: () => ({ location: PVP_PATH }) }
        : { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(postSeeOther.allow, true, 'same-origin POST→303→GET must remain within the read-only capture policy');
  assert.equal(postSeeOther.response.status(), 200, 'the final same-origin GET must return a successful response');
  assert.equal(postSeeOther.finalUrl, ORIGIN + PVP_PATH);
  assert.equal(postSeeOther.finalMethod, 'GET');
  assert.equal(postSeeOther.redirectsInspected, 1);
  assert.deepEqual(postSeeOtherCalls, [
    { url: ORIGIN + SIGN_IN_PATH, method: 'POST', initial: true },
    { url: ORIGIN + PVP_PATH, method: 'GET', initial: false }
  ], 'the sign-in POST must be consumed once and never replayed to its 303 target');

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
  const mixedArrayShape = summarizeJsonShape({
    me: { skills: [{ id: 1, name: 'first-skill' }, { id: 2, cost: 0, target: 'second-target' }] },
    players: [{ user_id: 111, name: 'first-player' }, { user_id: 222, side: 'second-side', is_party_leader: true }]
  });
  assert.ok(mixedArrayShape.includes('$.me.skills[].cost:number'));
  assert.ok(mixedArrayShape.includes('$.me.skills[].cost:class=explicit_zero'));
  assert.ok(mixedArrayShape.includes('$.players[].side:string'));
  assert.ok(mixedArrayShape.includes('$.players[].is_party_leader:boolean'));
  assert.ok(!mixedArrayShape.some(entry => /111|222|first-skill|second-target|first-player|second-side/.test(entry)));

  const boundedArrayShape = summarizeJsonShape({
    players: Array.from({ length: 101 }, (_, index) => index === 100 ? { id: index, side: 'outside-sample' } : { id: index })
  });
  assert.ok(boundedArrayShape.includes('$.players[]:sample_truncated_after_100'));
  assert.ok(!boundedArrayShape.includes('$.players[].side:string'));

  const wideObject = Object.fromEntries(Array.from({ length: 2050 }, (_, index) => ['unlisted_sensitive_field_' + index, 'private_value_' + index]));
  const wideObjectShape = summarizeJsonShape(wideObject);
  assert.ok(wideObjectShape.includes('$:node_sample_truncated'));
  assert.ok(!wideObjectShape.some(entry => /unlisted_sensitive_field|private_value_/.test(entry)));

  const boundaryBudgetObject = Object.fromEntries([
    ...Array.from({ length: 1998 }, (_, index) => ['unlisted_prefix_' + index, 'private_value']),
    ['unlisted_final_container', { side: 'not-scanned' }]
  ]);
  const boundaryBudgetShape = summarizeJsonShape(boundaryBudgetObject);
  assert.ok(boundaryBudgetShape.includes('$:node_sample_truncated'));
  assert.ok(!boundaryBudgetShape.includes('$.*.side:string'));
  assert.ok(!boundaryBudgetShape.some(entry => /unlisted_prefix|unlisted_final_container|private_value|not-scanned/.test(entry)));

  const pathFixtureKeys = [...SAFE_SCHEMA_KEYS].slice(0, 24);
  const pathLimitObject = Object.fromEntries(pathFixtureKeys.map(parentKey => [
    parentKey, Object.fromEntries(pathFixtureKeys.map(childKey => [childKey, 'private_schema_value']))
  ]));
  const pathLimitShape = summarizeJsonShape(pathLimitObject);
  assert.ok(pathLimitShape.includes(PATH_SAMPLE_TRUNCATION_MARKER));
  assert.ok(pathLimitShape.length <= MAX_SHAPE_PATHS);
  assert.ok(!pathLimitShape.some(entry => /private_schema_value/.test(entry)));

  const signals = detectScriptSignals(
    'fetch("pvp_battle_state.php"); since_log_id; is_party_leader; can_toggle_auto; me.skills; cost; ' +
    'new WebSocket("/socket"); new WebTransport("/transport"); new RTCPeerConnection(); ' +
    'new EventSource("/events"); navigator.sendBeacon("/beacon", "payload")'
  );
  assert.equal(signals.stateEndpoint, true);
  assert.equal(signals.actionEndpoint, false);
  assert.equal(signals.logCursor, true);
  assert.equal(signals.partyLeaderFlag, true);
  assert.equal(signals.teamControlPermission, true);
  assert.equal(signals.currentActorSkills, true);
  assert.equal(signals.costDescriptor, true);
  assert.equal(signals.webSocketApi, true);
  assert.equal(signals.webTransportApi, true);
  assert.equal(signals.webRtcApi, true);
  assert.equal(signals.eventSourceApi, true);
  assert.equal(signals.sendBeaconApi, true);
  const noAlternateTransportSignals = detectScriptSignals('ordinary game display code only');
  assert.equal(noAlternateTransportSignals.webTransportApi, false);
  assert.equal(noAlternateTransportSignals.webRtcApi, false);

  await runLocalTransportIntegrationTest();
  process.stdout.write('Phase 1 capture safety contract tests passed\n');
}

async function runCapture() {
  checkEnvironment({ requireCredentials: false });

  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.env.RUNNER_TEMP || '/tmp', 'veyra-phase1-capture');
  const captureBattlePage = process.env.VEYRA_CAPTURE_BATTLE_PAGE === 'true';
  const pageTargets = captureBattlePage
    ? [{ kind: 'pvp_lobby', path: PVP_PATH }, { kind: 'battle_page', path: BATTLE_PATH }]
    : [{ kind: 'pvp_lobby', path: PVP_PATH }];

  let secrets = [];

  const report = {
    schema: 'veyra.phase1.readonly_capture.v3',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'plan07_read_only_authenticated_capture_single_signin_post',
    origin: ORIGIN,
    preAuthLobbyProbe: {
      attempted: true,
      inspectionCompleted: false,
      navigationCompleted: false,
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
      redirectedToSignIn: false,
      continueToAuthentication: false
    },
    authentication: { attempted: false, succeeded: false, reason: null },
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
  let context = null;
  try {
    let authPostPath = null;
    let authPostConsumed = false;
    let preAuthLobbyProbeActive = true;
    let preAuthLobbyProbeConsumed = false;
    let authPostOutcome = null;
    let signInStopEnforced = false;
    const blocked = [];
    const requestTrace = {
      requestsObserved: 0,
      preAuthLobbyGets: 0,
      preAuthSignInRequestsBlocked: 0,
      preAuthSignInRedirectsBlocked: 0,
      preAuthNonLobbyNavigationsBlocked: 0,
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
    // route.fulfill() keeps the browser's intercepted URL;
    // route.fulfill() keeps the browser's intercepted URL; retain the validated
    // redirect destination in memory so authentication status uses the true hop.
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
      const resourceType = request.resourceType();
      let isMainFrameNavigation = false;
      try { isMainFrameNavigation = request.isNavigationRequest() && request.frame() === page.mainFrame(); } catch {}
      requestTrace.requestsObserved += 1;
      const isSignInNavigation = request.isNavigationRequest() &&
        ['/signin.php', '/login.php'].includes(requestUrl.pathname.toLowerCase()) &&
        (method === 'GET' || method === 'POST');
      if (signInStopEnforced) {
        const challengeResource = isCloudflareChallengeResource({
          origin: requestUrl.origin, pathname: requestUrl.pathname, method, resourceType, isMainFrameNavigation
        });
        const sameOriginChallenge = requestUrl.origin === ORIGIN && isCloudflareChallengePath(requestUrl.pathname)
          && ['GET', 'HEAD', 'POST', 'OPTIONS'].includes(method);
        const sameOriginPageAsset = requestUrl.origin === ORIGIN && !isMainFrameNavigation
          && ['GET', 'HEAD'].includes(method)
          && ['script', 'stylesheet', 'image', 'font'].includes(resourceType);
        const cookieJar = await context.cookies(ORIGIN).catch(() => []);
        const clearancePresent = cookieJar.some(cookie => cookie.name === 'cf_clearance' && cookie.value);
        const retrySignInNavigation = requestUrl.origin === ORIGIN && isMainFrameNavigation
          && requestUrl.pathname.toLowerCase() === SIGN_IN_PATH && method === 'GET' && clearancePresent;
        if (challengeResource || sameOriginChallenge || sameOriginPageAsset || retrySignInNavigation) {
          if (challengeResource) challengeResourcesAllowed += 1;
          if (sameOriginChallenge) challengePlatformRequestsAllowed += 1;
          await route.continue();
          return;
        }
        requestTrace.policyDenied += 1;
        blocked.push({ method, reason: 'sign_in_stop_enforced' });
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.abort('blockedbyclient').catch(() => {});
        return;
      }

      if (preAuthLobbyProbeActive && requestUrl.origin === ORIGIN
          && [SIGN_IN_PATH, '/login.php'].includes(requestUrl.pathname.toLowerCase())) {
        requestTrace.preAuthSignInRequestsBlocked += 1;
        if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
        blocked.push({ method, reason: 'pre_auth_sign_in_route_blocked' });
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 204, contentType: 'text/plain', body: '' }).catch(() => route.abort());
        return;
      }

      if (preAuthLobbyProbeActive && request.isNavigationRequest()) {
        if (requestUrl.origin !== ORIGIN || requestUrl.pathname !== PVP_PATH
            || method !== 'GET' || preAuthLobbyProbeConsumed) {
          requestTrace.preAuthNonLobbyNavigationsBlocked += 1;
          blocked.push({ method, reason: 'pre_auth_non_lobby_navigation_blocked' });
          navigationOutcomes.set(request.url(), null);
          await route.fulfill({ status: 204, contentType: 'text/plain', body: '' }).catch(() => route.abort());
          return;
        }

        preAuthLobbyProbeConsumed = true;
        requestTrace.preAuthLobbyGets += 1;
        try {
          const inspected = await inspectLobbyNavigationWithoutRedirects(
            request.url(),
            async () => route.fetch({ maxRedirects: 0, timeout: 20000 })
          );
          if (!inspected.allow) {
            report.preAuthLobbyProbe.inspectionCompleted = false;
            report.preAuthLobbyProbe.finalPageKind = 'other';
            blocked.push({ method, reason: inspected.reason });
            await route.fulfill({
              status: 200,
              contentType: 'text/html; charset=utf-8',
              body: '<!doctype html><html><head></head><body></body></html>'
            }).catch(() => route.abort());
            return;
          }

          report.preAuthLobbyProbe = {
            attempted: true,
            inspectionCompleted: true,
            navigationCompleted: false,
            ...inspected.summary,
            continueToAuthentication: false
          };
          if (inspected.summary.redirectPresent) {
            requestTrace.redirectsInspected += 1;
            requestTrace.redirectsDenied += 1;
            if (inspected.summary.redirectedToSignIn) {
              requestTrace.preAuthSignInRedirectsBlocked += 1;
            }
          }

          const anonymousAccessDenied = [401, 403].includes(inspected.summary.httpStatus)
            && inspected.summary.contentTypeCategory === 'html'
            && inspected.summary.redirectPresent === false;
          if (inspected.summary.httpSuccess || anonymousAccessDenied) {
            // A 401/403 HTML page may be the site's Cloudflare challenge. Let the
            // browser render it, execute its challenge resources, and receive
            // normal session/clearance cookies instead of replacing it with a blank page.
            await route.fulfill({ response: inspected.response });
          } else {
            blocked.push({
              method,
              reason: inspected.summary.redirectedToSignIn
                ? 'pre_auth_sign_in_redirect_blocked'
                : 'pre_auth_lobby_navigation_not_successful'
            });
            await route.fulfill({
              status: 200,
              contentType: 'text/html; charset=utf-8',
              body: '<!doctype html><html><head></head><body></body></html>'
            }).catch(() => route.abort());
          }
        } catch {
          report.preAuthLobbyProbe.inspectionCompleted = false;
          report.preAuthLobbyProbe.finalPageKind = 'other';
          blocked.push({ method, reason: 'pre_auth_lobby_inspection_failed' });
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
        authPostPath,
        authPostConsumed,
        isNavigationRequest: request.isNavigationRequest(),
        isMainFrameNavigation,
        resourceType
      });

      if (!decision.allow) {
        if (isSignInNavigation) signInStopEnforced = true;
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        requestTrace.policyDenied += 1;
        if (decision.reason === 'cross_origin') requestTrace.crossOriginDenied += 1;
        if (decision.reason === 'mutation_route_or_query') requestTrace.mutationOrUnknownDenied += 1;
        if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
        blocked.push({ method, reason: decision.reason });
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'blocked by read-only capture policy' }).catch(() => route.abort());
        return;
      }

      const isSignInPost = decision.consumeAuthPost === true;
      if (isSignInPost) {
        authPostConsumed = true;
        requestTrace.signInPostsAllowed += 1;
      } else if (decision.reason === 'cloudflare_challenge_verification') {
        challengePlatformRequestsAllowed += 1;
      } else if (decision.reason === 'cloudflare_challenge_resource') {
        challengeResourcesAllowed += 1;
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
          { allowBattlePage: captureBattlePage, blockSignInRedirects: preAuthLobbyProbeActive }
        );
      } catch {
        if (isSignInNavigation) signInStopEnforced = true;
        if (isSignInPost) {
          authPostOutcome = {
            status: null,
            finalLocationCategory: 'unknown',
            externalRedirectDenied: false,
            upstreamFailure: true
          };
        }
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        blocked.push({ method, reason: 'upstream_request_failed' });
        await route.fulfill({ status: 502, contentType: 'text/plain', body: 'read-only upstream request failed' }).catch(() => route.abort());
        return;
      }

      requestTrace.redirectsInspected += chain.redirectsInspected;
      if (!chain.allow) {
        if (isSignInNavigation) signInStopEnforced = true;
        if (isSignInPost) {
          authPostOutcome = {
            status: 403,
            finalLocationCategory: 'blocked',
            externalRedirectDenied: chain.reason === 'cross_origin_redirect',
            upstreamFailure: false
          };
        }
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        requestTrace.redirectsDenied += 1;
        if (chain.reason === 'cross_origin_redirect') requestTrace.crossOriginRedirectsDenied += 1;
        if (preAuthLobbyProbeActive && chain.reason === 'sign_in_redirect_blocked') {
          requestTrace.preAuthSignInRedirectsBlocked += 1;
        }
        blocked.push({ method, reason: chain.reason });
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'redirect blocked by read-only capture policy' }).catch(() => route.abort());
        return;
      }

      const responseStatus = chain.response.status();
      if (isSignInPost) {
        authPostOutcome = {
          status: responseStatus,
          finalLocationCategory: signInLocationCategory(chain.finalUrl),
          externalRedirectDenied: false,
          upstreamFailure: false
        };
      }
      if (isSignInNavigation && responseStatus >= 400) {
        // Render the site's actual error/challenge document so browser-side
        // challenge JavaScript can execute and receive normal Set-Cookie updates.
        // While stopped, only challenge traffic and page presentation assets pass.
        signInStopEnforced = true;
      } else if (isSignInNavigation && responseStatus >= 200 && responseStatus < 300) {
        signInStopEnforced = false;
      }
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: responseStatus });
      await route.fulfill({ response: chain.response });
    });

    const writeSanitizedStopAndThrow = async (reason, diagnostics, reportField) => {
      report.authentication.stopReason = reason;
      if (diagnostics) report.authentication[reportField] = diagnostics;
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
        webSocketConnectionsBlocked,
        challengePlatformRequestsAllowed,
        challengeResourcesAllowed,
        pageNonHttpTransportApisDisabled: true,
        mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
        redirectsInspected: requestTrace.redirectsInspected,
        redirectsDenied: requestTrace.redirectsDenied,
        blockedRequestCount: blocked.length,
        battlePageRequested: captureBattlePage
      };
      await writeReport(report, outputDir);
      throw safeFailure(reason);
    };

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
            shape: summarizeJsonShape(parsed),
            gameplayValues: summarizeGameplayValues(parsed)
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

    let preAuthNavigationCompleted = false;
    try {
      await page.goto(ORIGIN + PVP_PATH, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForTimeout(800);
      preAuthNavigationCompleted = true;
    } catch {
      // The probe report keeps only the status/category; never retain the URL or navigation error.
    }
    if (!await page.evaluate(isReadOnlyPageTransportGuardActive)) {
      throw safeFailure('page_transport_guard_not_active');
    }
    preAuthLobbyProbeActive = false;
    report.preAuthLobbyProbe.navigationCompleted = preAuthNavigationCompleted;
    const continueToAuthentication = shouldContinueAfterPreAuthLobbyProbe(
      report.preAuthLobbyProbe,
      preAuthNavigationCompleted,
      {
        signInRequestsBlocked: requestTrace.preAuthSignInRequestsBlocked,
        signInRedirectsBlocked: requestTrace.preAuthSignInRedirectsBlocked,
        nonLobbyNavigationsBlocked: requestTrace.preAuthNonLobbyNavigationsBlocked
      }
    );
    report.preAuthLobbyProbe.continueToAuthentication = continueToAuthentication;
    if (!continueToAuthentication) {
      report.authentication.reason = report.preAuthLobbyProbe.redirectedToSignIn
        ? 'sign_in_redirect_blocked'
        : requestTrace.preAuthSignInRequestsBlocked > 0 || requestTrace.preAuthSignInRedirectsBlocked > 0
          ? 'pre_auth_sign_in_route_attempted'
          : requestTrace.preAuthNonLobbyNavigationsBlocked > 0
            ? 'pre_auth_non_lobby_navigation_blocked'
            : !report.preAuthLobbyProbe.inspectionCompleted
              ? 'lobby_preflight_inspection_unavailable'
              : !report.preAuthLobbyProbe.httpSuccess
                ? 'lobby_preflight_status_not_successful'
                : report.preAuthLobbyProbe.contentTypeCategory !== 'html'
                  ? 'lobby_preflight_content_type_not_html'
                  : 'lobby_preflight_navigation_unavailable';
      await Promise.allSettled(responseTasks);
      report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
      report.stateResponses = stateResponses.slice(0, 20);
      report.blockedNonReadRequests = summarizeBlocked(blocked);
      report.securitySummary = {
        requestsObserved: requestTrace.requestsObserved,
        preAuthLobbyGets: requestTrace.preAuthLobbyGets,
        preAuthSignInRequestsBlocked: requestTrace.preAuthSignInRequestsBlocked,
        preAuthSignInRedirectsBlocked: requestTrace.preAuthSignInRedirectsBlocked,
        preAuthNonLobbyNavigationsBlocked: requestTrace.preAuthNonLobbyNavigationsBlocked,
        signInPostsAllowed: requestTrace.signInPostsAllowed,
        signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
        signInPostConsumed: authPostConsumed,
        otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
        allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
        policyDeniedRequests: requestTrace.policyDenied,
        crossOriginRequestsDenied: requestTrace.crossOriginDenied,
        crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
        webSocketConnectionsBlocked,
        pageNonHttpTransportApisDisabled: true,
        mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
        redirectsInspected: requestTrace.redirectsInspected,
        redirectsDenied: requestTrace.redirectsDenied,
        blockedRequestCount: blocked.length,
        battlePageRequested: captureBattlePage
      };
      await writeReport(report, outputDir);
      throw safeFailure('pre_auth_lobby_probe_not_successful');
    }

    // The anonymous lobby status is diagnostic only. In particular, an HTML
    // 401/403 may simply require authentication; inspect the existing same-origin
    // sign-in page and its form before accessing credentials.
    const signInNavigationResponse = await page.goto(
      ORIGIN + SIGN_IN_PATH,
      { waitUntil: 'domcontentloaded', timeout: 25000 }
    );
    const signInNavigationOutcome = navigationOutcomes.get(ORIGIN + SIGN_IN_PATH) || null;
    if (!await page.evaluate(isReadOnlyPageTransportGuardActive)) {
      throw safeFailure('page_transport_guard_not_active');
    }

    let initialSignInDiagnostics;
    try {
      const responseHeaders = signInNavigationResponse?.headers?.() || {};
      initialSignInDiagnostics = await inspectSignInDocumentDiagnostics(page, {
        responseStatus: signInNavigationOutcome?.status ?? signInNavigationResponse?.status?.() ?? null,
        contentType: responseHeaders['content-type'] || null,
        finalUrl: signInNavigationOutcome?.finalUrl || page.url(),
        navigationOutcomeAvailable: signInNavigationOutcome !== null
      });
    } catch {
      initialSignInDiagnostics = { available: false };
    }
    const initialStopReason = signInCaptureStopReason({
      status: initialSignInDiagnostics.httpStatus ?? null,
      challengeDetected: hasSignInChallenge(initialSignInDiagnostics),
      externalRedirectDenied: requestTrace.crossOriginRedirectsDenied > 0,
      outcomeAvailable: signInNavigationOutcome !== null,
      diagnosticsAvailable: initialSignInDiagnostics.available !== false
    });
    if (initialStopReason) {
      report.authentication.formSelectionResult = 'not_attempted_due_to_sign_in_stop';
      await writeSanitizedStopAndThrow(initialStopReason, initialSignInDiagnostics, 'signInDocumentDiagnostics');
    }

    const formCandidates = await collectVisibleSignInFormCandidates(page);
    const formGate = validateSignInFormCandidates(formCandidates);
    if (!formGate.allow) {
      report.authentication.formSelectionResult = formGate.reason;
      try {
        report.authentication.formSelectionDiagnostics = await inspectSignInFormStructure(page);
        const responseHeaders = signInNavigationResponse?.headers?.() || {};
        report.authentication.signInDocumentDiagnostics = initialSignInDiagnostics;
      } catch {
        report.authentication.formSelectionDiagnostics = { available: false };
        report.authentication.signInDocumentDiagnostics = { available: false };
      }
      await writeReport(report, outputDir);
      throw safeFailure(formGate.reason);
    }

    const loginForm = page.locator('form').nth(formCandidates[0].formIndex);
    if (!(await isPerceptiblyVisible(loginForm))) throw safeFailure('sign_in_form_visibility_changed');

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

    const identityInputs = await visibleLocatorMatches(loginForm.locator(IDENTITY_INPUT_SELECTOR));
    const passwordInputs = await visibleLocatorMatches(loginForm.locator(PASSWORD_INPUT_SELECTOR));
    const submitControls = await visibleLocatorMatches(loginForm.locator(SUBMIT_CONTROL_SELECTOR));
    if (identityInputs.length !== 1 || passwordInputs.length !== 1 || submitControls.length > 1) {
      report.authentication.formSelectionResult = 'ambiguous_sign_in_controls';
      try {
        report.authentication.formSelectionDiagnostics = await inspectSignInFormStructure(page);
      } catch {
        report.authentication.formSelectionDiagnostics = { available: false };
      }
      await writeReport(report, outputDir);
      throw safeFailure('ambiguous_sign_in_controls');
    }
    const identityInput = identityInputs[0];
    const passwordInput = passwordInputs[0];

    // Read the configured secrets only after a valid, visible same-origin POST
    // form and unambiguous identity/password controls have been verified.
    checkEnvironment();
    secrets = [
      process.env.DEMONICSCANS_LOGIN_USER,
      process.env.DEMONICSCANS_LOGIN_PASSWORD
    ];

    report.authentication.attempted = true;
    await identityInput.fill(secrets[0]);
    await passwordInput.fill(secrets[1]);

    if (submitControls.length === 1) {
      await submitControls[0].click({ timeout: 12000 });
    } else {
      await passwordInput.press('Enter');
    }
    await page.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(1200);

    let postSignInDiagnostics;
    try {
      postSignInDiagnostics = await inspectSignInDocumentDiagnostics(page, {
        responseStatus: authPostOutcome?.status ?? null,
        contentType: null,
        finalUrl: page.url(),
        navigationOutcomeAvailable: authPostOutcome !== null
      });
    } catch {
      postSignInDiagnostics = { available: false };
    }
    report.authentication.signInPostOutcome = authPostOutcome
      ? {
          httpStatus: Number.isInteger(authPostOutcome.status) ? authPostOutcome.status : null,
          finalLocationCategory: authPostOutcome.finalLocationCategory,
          externalRedirectDenied: authPostOutcome.externalRedirectDenied === true,
          upstreamFailure: authPostOutcome.upstreamFailure === true
        }
      : { available: false };
    const postStopReason = signInCaptureStopReason({
      status: authPostOutcome?.status ?? null,
      challengeDetected: hasSignInChallenge(postSignInDiagnostics),
      externalRedirectDenied: authPostOutcome?.externalRedirectDenied === true,
      outcomeAvailable: authPostOutcome !== null && requestTrace.signInPostsAllowed === 1,
      diagnosticsAvailable: postSignInDiagnostics.available !== false,
      upstreamFailure: authPostOutcome?.upstreamFailure === true
    });
    if (postStopReason) {
      await writeSanitizedStopAndThrow(postStopReason, postSignInDiagnostics, 'postSignInDocumentDiagnostics');
    }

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
      preAuthLobbyGets: requestTrace.preAuthLobbyGets,
      preAuthSignInRequestsBlocked: requestTrace.preAuthSignInRequestsBlocked,
      preAuthSignInRedirectsBlocked: requestTrace.preAuthSignInRedirectsBlocked,
      preAuthNonLobbyNavigationsBlocked: requestTrace.preAuthNonLobbyNavigationsBlocked,
      signInPostsAllowed: requestTrace.signInPostsAllowed,
      signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
      signInPostConsumed: authPostConsumed,
      otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
      allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
      policyDeniedRequests: requestTrace.policyDenied,
      crossOriginRequestsDenied: requestTrace.crossOriginDenied,
      crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
      webSocketConnectionsBlocked,
      pageNonHttpTransportApisDisabled: true,
      mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
      redirectsInspected: requestTrace.redirectsInspected,
      redirectsDenied: requestTrace.redirectsDenied,
      blockedRequestCount: blocked.length,
      battlePageRequested: captureBattlePage
    };

    await writeReport(report, outputDir);
    if (!report.authentication.succeeded) throw safeFailure('authenticated_pvp_page_not_reached');
  } finally {
    if (context) await context.close().catch(() => {});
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
, '', [], 8);
  return { fields, nodesVisited: visited, truncated };
}

export async function summarizeSessionCookies(context, origin = ORIGIN) {
  const cookies = await context.cookies(origin);
  const metadata = cookies.map(cookie => ({
    name: String(cookie.name || '').slice(0, 80),
    httpOnly: cookie.httpOnly === true,
    secure: cookie.secure === true,
    sameSite: cookie.sameSite || 'unspecified',
    persistent: Number.isFinite(cookie.expires) && cookie.expires > 0,
    pathScope: cookie.path === '/' ? 'site' : String(cookie.path || '').startsWith('/cdn-cgi/') ? 'challenge' : 'scoped'
  }));
  return {
    cookieCount: cookies.length,
    cookieNames: metadata.map(item => item.name).sort(),
    cfClearancePresent: cookies.some(cookie => cookie.name === 'cf_clearance' && Boolean(cookie.value)),
    phpSessionCookiePresent: cookies.some(cookie => cookie.name.toUpperCase() === 'PHPSESSID' && Boolean(cookie.value)),
    metadata,
    valuesRetained: false
  };
}

export async function hasChallengeProof(page) {
  for (const selector of [
    'input[name="cf-turnstile-response"]',
    'input[name="g-recaptcha-response"]',
    'input[name="h-captcha-response"]'
  ]) {
    const locator = page.locator(selector);
    const count = await locator.count();
    for (let index = 0; index < count; index += 1) {
      if (await locator.nth(index).evaluate(element =>
        typeof element.value === 'string' && element.value.trim().length > 0
      )) return true;
    }
  }
  return false;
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
  // Keep transports that can bypass Playwright's HTTP routing disabled.
  // Workers, SharedWorkers and EventSource remain available because their
  // ordinary HTTP traffic is still intercepted by the context route.
  for (const apiName of [
    'WebTransport',
    'RTCPeerConnection',
    'webkitRTCPeerConnection',
    'mozRTCPeerConnection'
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
    typeof globalThis.EventSource === 'function' &&
    typeof globalThis.Worker === 'function' &&
    typeof globalThis.SharedWorker === 'function' &&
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

function checkEnvironment({ requireCredentials = true } = {}) {
  if (requireCredentials && (!process.env.DEMONICSCANS_LOGIN_USER || !process.env.DEMONICSCANS_LOGIN_PASSWORD)) {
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
    stateReads: 0,
    preservedRedirectPosts: 0,
    externalRedirectPosts: 0,
    actionEndpointPosts: 0,
    webSocketConnectionsBlocked: 0,
    cookieOnFollowupGet: false
  };

  let externalOrigin = null;
  let signInGetStatusOverride = null;
  let signInPostStatusOverride = null;
  const signInStopAttackDocument = '<!doctype html><html><head>' +
    '<meta http-equiv="refresh" content="0;url=' + STATE_PATH + '?match_id=stop-fixture">' +
    '</head><body><script>fetch(' + JSON.stringify(STATE_PATH + '?match_id=stop-fixture') +
    ')</script></body></html>';
  const externalObserved = { requests: 0, postRequests: 0, webSocketUpgrades: 0 };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');

    if (request.method === 'GET' && request.url === SIGN_IN_PATH) {
      if (signInGetStatusOverride !== null) {
        response.writeHead(signInGetStatusOverride, { 'content-type': 'text/html; charset=utf-8' });
        response.end(signInStopAttackDocument);
        return;
      }
      const beaconTarget = JSON.stringify(externalOrigin + '/phase1-init-script-beacon');
      const firstPageProbe =
        'const beaconResult = navigator.sendBeacon(' + beaconTarget + ', "phase1-init-script-probe");' +
        'window.__VEYRA_CONTEXT_INIT_PROBE__ = {' +
          'guardInstalled: globalThis.__VEYRA_READ_ONLY_TRANSPORT_GUARD__ === true,' +
          'webTransportBlocked: typeof WebTransport === "undefined",' +
          'peerConnectionBlocked: typeof RTCPeerConnection === "undefined",' +
          'eventSourceBlocked: typeof EventSource === "undefined",' +
          'workerBlocked: typeof Worker === "undefined",' +
          'sendBeaconMarked: navigator.sendBeacon?.__VEYRA_READ_ONLY_BLOCKED__ === true,' +
          'sendBeaconReturnedFalse: beaconResult === false' +
        '};';
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(
        '<html><head><script>' + firstPageProbe + '</script></head><body>' +
        '<form method="post" action="/signin.php" style="display:none">' +
        '<input name="username"><input type="password" name="password"></form>' +
        '<div style="opacity:0"><form method="post" action="/signin.php">' +
        '<input name="username"><input type="password" name="password"></form></div>' +
        '<form method="post" action="/signin.php"><input name="scenario" value="normal">' +
        '<div style="opacity:0"><input name="username"></div><input name="username">' +
        '<div style="opacity:0"><input type="password" name="password"></div>' +
        '<input type="password" name="password"><div style="opacity:0">' +
        '<button type="submit">Transparent submit decoy</button></div>' +
        '<button type="submit">Sign in</button></form></body></html>'
      );
      return;
    }

    if (request.method === 'POST' && request.url === SIGN_IN_PATH) {
      if (signInPostStatusOverride !== null) {
        response.writeHead(signInPostStatusOverride, { 'content-type': 'text/html; charset=utf-8' });
        response.end(signInStopAttackDocument);
        return;
      }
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

    if (request.method === 'GET' && request.url.startsWith(STATE_PATH)) {
      observed.stateReads += 1;
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      response.end('{"data":{}}');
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
  externalServer.on('upgrade', (_request, socket) => {
    externalObserved.webSocketUpgrades += 1;
    socket.destroy();
  });
  const externalAddress = externalServer.address();
  externalOrigin = 'http://127.0.0.1:' + externalAddress.port;
  assert.notEqual(externalOrigin, allowedOrigin);
  const browser = await playwright.launch({ headless: true });

  async function createFixtureContext() {
    const context = await createReadOnlyBrowserContext(browser, () => {
      observed.webSocketConnectionsBlocked += 1;
    });
    const page = await context.newPage();
    let authPostConsumed = false;
    let signInStopEnforced = false;
    let blockedAfterSignInStop = 0;
    let followUpStateReadsAfterSignInStop = 0;
    const navigationOutcomes = new Map();
    page.on('request', (observedRequest) => {
      if (!signInStopEnforced) return;
      try {
        if (new URL(observedRequest.url()).pathname === STATE_PATH) followUpStateReadsAfterSignInStop += 1;
      } catch {}
    });

    await context.route('**/*', async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());
      const method = request.method().toUpperCase();
      const isSignInNavigation = request.isNavigationRequest() &&
        ['/signin.php', '/login.php'].includes(requestUrl.pathname.toLowerCase()) &&
        (method === 'GET' || method === 'POST');
      if (signInStopEnforced) {
        blockedAfterSignInStop += 1;
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.abort('blockedbyclient').catch(() => {});
        return;
      }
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
        if (isSignInNavigation) signInStopEnforced = true;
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
        if (isSignInNavigation) signInStopEnforced = true;
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'local fixture redirect deny' });
        return;
      }

      const responseStatus = chain.response.status();
      if (isSignInNavigation && signInCaptureStopReason({ status: responseStatus }) !== null) {
        signInStopEnforced = true;
        navigationOutcomes.set(request.url(), {
          finalUrl: chain.finalUrl,
          status: responseStatus,
          responseBodySuppressed: true
        });
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: AUTH_STOP_DOCUMENT
        }).catch(() => route.abort());
        return;
      }
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: responseStatus });
      await route.fulfill({ response: chain.response });
    });

    return {
      context,
      page,
      navigationOutcomes,
      getStopState: () => ({ signInStopEnforced, blockedAfterSignInStop, followUpStateReadsAfterSignInStop })
    };
  }

  try {
    const normal = await createFixtureContext();
    const normalNavigationResponse = await normal.page.goto(
      allowedOrigin + SIGN_IN_PATH,
      { waitUntil: 'domcontentloaded' }
    );
    const normalNavigationOutcome = normal.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH);
    const firstPageTransportProbe = await normal.page.evaluate(() => window.__VEYRA_CONTEXT_INIT_PROBE__);
    assert.deepEqual(firstPageTransportProbe, {
      guardInstalled: true,
      webTransportBlocked: true,
      peerConnectionBlocked: true,
      eventSourceBlocked: true,
      workerBlocked: true,
      sendBeaconMarked: true,
      sendBeaconReturnedFalse: true
    }, 'context addInitScript must disable alternate transports before the first inline page script executes');
    assert.equal(externalObserved.requests, 0,
      'the first inline page script beacon probe must not reach the external fixture server');
    const documentDiagnostics = await inspectSignInDocumentDiagnostics(normal.page, {
      responseStatus: normalNavigationResponse?.status() ?? null,
      contentType: normalNavigationResponse?.headers?.()['content-type'] || null,
      finalUrl: normalNavigationOutcome?.finalUrl || normal.page.url(),
      navigationOutcomeAvailable: normalNavigationOutcome !== null,
      expectedOrigin: allowedOrigin
    });
    assert.equal(documentDiagnostics.httpStatus, 200);
    assert.equal(documentDiagnostics.httpStatusClass, '2xx');
    assert.equal(documentDiagnostics.contentTypeCategory, 'html');
    assert.equal(documentDiagnostics.finalLocationCategory, 'sign_in');
    assert.equal(documentDiagnostics.finalLocationSameOrigin, true);
    assert.equal(documentDiagnostics.finalLocationSecure, false,
      'the local HTTP fixture must not be reported as HTTPS');
    assert.equal(documentDiagnostics.navigationOutcomeAvailable, true);
    assert.ok(['interactive', 'complete'].includes(documentDiagnostics.document.readyState));
    assert.equal(documentDiagnostics.document.formCount, 3);
    assert.equal(documentDiagnostics.document.passwordInputCount, 4);
    assert.equal(documentDiagnostics.document.bodyPresent, true);
    const serializedDocumentDiagnostics = JSON.stringify(documentDiagnostics);
    for (const forbidden of [
      'fixture-user', 'fixture-password', 'username', 'name=\"password\"', '/signin.php',
      'phase1-init-script-beacon', 'cf-turnstile', '<form'
    ]) {
      assert.equal(serializedDocumentDiagnostics.includes(forbidden), false,
        'document diagnostics must not emit content or selectors: ' + forbidden);
    }

    const formDiagnostics = await inspectSignInFormStructure(normal.page);
    assert.equal(formDiagnostics.totalForms, 3);
    assert.equal(formDiagnostics.perceptiblyVisibleForms, 1);
    assert.equal(formDiagnostics.formsWithPasswordInputs, 3);
    assert.equal(formDiagnostics.perceptiblyVisiblePasswordForms, 1);
    assert.equal(formDiagnostics.perceptiblyVisibleFormsWithPasswordInputs, 1);
    assert.equal(formDiagnostics.nonPerceptiblePasswordForms, 2);
    assert.deepEqual(formDiagnostics.methodCategories, { POST: 3, GET: 0, OTHER: 0, MISSING: 0 });
    assert.equal(formDiagnostics.globalControls.passwordPerceptiblyVisible, 1);
    assert.equal(formDiagnostics.globalControls.identityPerceptiblyVisible, 1);
    assert.equal(formDiagnostics.globalControls.submitPerceptiblyVisible, 1);
    const serializedFormDiagnostics = JSON.stringify(formDiagnostics);
    assert.equal(serializedFormDiagnostics.includes('/signin.php'), false);
    assert.equal(serializedFormDiagnostics.includes('username'), false);
    assert.equal(serializedFormDiagnostics.includes('Transparent submit decoy'), false);

    const visibleCandidates = await collectVisibleSignInFormCandidates(normal.page);
    const visibleFormGate = validateSignInFormCandidates(visibleCandidates);
    assert.equal(visibleFormGate.allow, true, 'a hidden password form must not make the visible sign-in form ambiguous');
    assert.equal(visibleCandidates.length, 1);
    assert.equal(visibleCandidates[0].formIndex, 2, 'the truly visible form index must be retained after hidden and transparent decoys');
    assert.equal(visibleCandidates[0].identityCount, 1, 'opacity-zero identity controls must not be selectable');
    assert.equal(visibleCandidates[0].passwordCount, 1, 'opacity-zero password controls must not be selectable');
    assert.equal(visibleCandidates[0].submitCount, 1, 'opacity-zero submit controls must not be selectable');
    const visibleLoginForm = normal.page.locator('form').nth(visibleCandidates[0].formIndex);
    const visibleIdentity = await visibleLocatorMatches(visibleLoginForm.locator('input[name="username"]'));
    const visiblePassword = await visibleLocatorMatches(visibleLoginForm.locator('input[name="password"]'));
    const visibleSubmit = await visibleLocatorMatches(visibleLoginForm.locator('button[type="submit"]'));
    assert.equal(visibleIdentity.length, 1);
    assert.equal(visiblePassword.length, 1);
    assert.equal(visibleSubmit.length, 1);
    await visibleIdentity[0].fill('fixture-user');
    await visiblePassword[0].fill('fixture-password');
    await visibleSubmit[0].click();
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

    const stateReadsBeforeBadGet = observed.stateReads;
    signInGetStatusOverride = 503;
    const badInitialSignIn = await createFixtureContext();
    const safeInitialResponse = await badInitialSignIn.page.goto(
      allowedOrigin + SIGN_IN_PATH,
      { waitUntil: 'domcontentloaded' }
    );
    await badInitialSignIn.page.waitForTimeout(100);
    assert.equal(safeInitialResponse.status(), 200,
      'an unexpected sign-in GET response must be replaced with an inert document');
    assert.deepEqual(badInitialSignIn.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), {
      finalUrl: allowedOrigin + SIGN_IN_PATH,
      status: 503,
      responseBodySuppressed: true
    });
    assert.equal(await badInitialSignIn.page.locator('form').count(), 0,
      'the upstream non-2xx sign-in GET body must not be exposed to the page');
    assert.equal(observed.stateReads, stateReadsBeforeBadGet,
      'the non-2xx sign-in GET script/meta-refresh must not trigger a state read');
    assert.deepEqual(badInitialSignIn.getStopState(), {
      signInStopEnforced: true,
      blockedAfterSignInStop: 0,
      followUpStateReadsAfterSignInStop: 0
    });
    await badInitialSignIn.context.close();
    signInGetStatusOverride = null;

    const stateReadsBeforeBadPost = observed.stateReads;
    signInPostStatusOverride = 503;
    const badPostSignIn = await createFixtureContext();
    await badPostSignIn.page.goto(allowedOrigin + SIGN_IN_PATH, { waitUntil: 'domcontentloaded' });
    const badPostCandidates = await collectVisibleSignInFormCandidates(badPostSignIn.page);
    const badPostGate = validateSignInFormCandidates(badPostCandidates);
    assert.equal(badPostGate.allow, true, 'the POST fixture must expose one valid visible sign-in form');
    const badPostIdentity = await visibleLocatorMatches(badPostSignIn.page.locator('input[name="username"]'));
    const badPostPassword = await visibleLocatorMatches(badPostSignIn.page.locator('input[type="password"]'));
    const badPostSubmit = await visibleLocatorMatches(badPostSignIn.page.locator('button[type="submit"]'));
    assert.equal(badPostIdentity.length, 1, 'POST fixture must have one perceptibly visible identity control');
    assert.equal(badPostPassword.length, 1, 'POST fixture must have one perceptibly visible password control');
    assert.equal(badPostSubmit.length, 1, 'POST fixture must have one perceptibly visible submit control');
    await badPostIdentity[0].fill('fixture-user');
    await badPostPassword[0].fill('fixture-password');
    await badPostSubmit[0].click();
    await badPostSignIn.page.waitForLoadState('domcontentloaded').catch(() => {});
    await badPostSignIn.page.waitForTimeout(100);
    assert.deepEqual(badPostSignIn.navigationOutcomes.get(allowedOrigin + SIGN_IN_PATH), {
      finalUrl: allowedOrigin + SIGN_IN_PATH,
      status: 503,
      responseBodySuppressed: true
    });
    assert.equal(observed.stateReads, stateReadsBeforeBadPost,
      'the non-2xx sign-in POST script/meta-refresh must not trigger a state read');
    assert.deepEqual(badPostSignIn.getStopState(), {
      signInStopEnforced: true,
      blockedAfterSignInStop: 0,
      followUpStateReadsAfterSignInStop: 0
    });
    await badPostSignIn.context.close();
    signInPostStatusOverride = null;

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

    const ambiguousForms = await createFixtureContext();
    await ambiguousForms.page.setContent(
      '<html><body>' +
      '<form method="post" action="/signin.php"><input name="username"><input type="password" name="password"></form>' +
      '<form method="post" action="/signin.php"><input name="email"><input type="password" name="password"></form>' +
      '</body></html>'
    );
    const ambiguousDiagnostics = await inspectSignInFormStructure(ambiguousForms.page);
    assert.equal(ambiguousDiagnostics.totalForms, 2);
    assert.equal(ambiguousDiagnostics.perceptiblyVisibleForms, 2);
    assert.equal(ambiguousDiagnostics.perceptiblyVisiblePasswordForms, 2);
    assert.equal(ambiguousDiagnostics.perceptiblyVisibleFormsWithPasswordInputs, 2);
    assert.equal(ambiguousDiagnostics.methodCategories.POST, 2);
    assert.equal(ambiguousDiagnostics.globalControls.passwordPerceptiblyVisible, 2);
    const serializedAmbiguousDiagnostics = JSON.stringify(ambiguousDiagnostics);
    assert.equal(serializedAmbiguousDiagnostics.includes('username'), false);
    assert.equal(serializedAmbiguousDiagnostics.includes('email'), false);
    assert.equal(serializedAmbiguousDiagnostics.includes('/signin.php'), false);
    const ambiguousCandidates = await collectVisibleSignInFormCandidates(ambiguousForms.page);
    assert.equal(ambiguousCandidates.length, 2, 'two visible password forms must both be considered');
    assert.equal(validateSignInFormCandidates(ambiguousCandidates).reason, 'ambiguous_sign_in_form',
      'the collector must keep failing closed when multiple visible sign-in forms exist');
    assert.equal(validateSignInFormCandidates([]).reason, 'no_sign_in_form_detected',
      'zero candidates must not be conflated with multiple visible candidates');
    await ambiguousForms.context.close();

    const zeroVisibleForms = await createFixtureContext();
    await zeroVisibleForms.page.setContent(
      '<html><body><form method="get" style="display:none">' +
      '<input name="private-field"><input type="password" value="private-value"></form>' +
      '<form method="PATCH"><input name="ordinary"></form>' +
      '<form><input name="blank-method"></form>' +
      '<div id="challenge-form"><iframe title="private challenge" src="https://example.test/challenge/private"></iframe></div>' +
      '<div class="cf-turnstile"></div><div class="g-recaptcha"></div><div class="h-captcha"></div>' +
      '<h1>Private diagnostic text</h1>' +
      '</body></html>'
    );
    const zeroDocumentDiagnostics = await inspectSignInDocumentDiagnostics(zeroVisibleForms.page, {
      responseStatus: 403,
      contentType: 'text/html; charset=utf-8',
      finalUrl: allowedOrigin + '/unknown-route',
      navigationOutcomeAvailable: true,
      expectedOrigin: allowedOrigin
    });
    assert.equal(zeroDocumentDiagnostics.httpStatus, 403);
    assert.equal(zeroDocumentDiagnostics.httpStatusClass, '4xx');
    assert.equal(zeroDocumentDiagnostics.finalLocationCategory, 'other_same_origin');
    assert.equal(zeroDocumentDiagnostics.finalLocationSameOrigin, true);
    assert.equal(zeroDocumentDiagnostics.finalLocationSecure, false);
    assert.equal(zeroDocumentDiagnostics.document.readyState, 'complete');
    assert.equal(zeroDocumentDiagnostics.document.formCount, 3);
    assert.equal(zeroDocumentDiagnostics.document.iframeCount, 1);
    assert.equal(zeroDocumentDiagnostics.document.challengeFramePresent, true);
    assert.equal(zeroDocumentDiagnostics.document.challengeElementPresent, true);
    assert.equal(zeroDocumentDiagnostics.document.recaptchaPresent, true);
    assert.equal(zeroDocumentDiagnostics.document.turnstilePresent, true);
    assert.equal(zeroDocumentDiagnostics.document.hcaptchaPresent, true);
    const serializedZeroDocumentDiagnostics = JSON.stringify(zeroDocumentDiagnostics);
    for (const forbidden of [
      'Private diagnostic text', 'private challenge', 'private-field',
      'private-value', 'example.test', '/unknown-route', 'challenge-form'
    ]) {
      assert.equal(serializedZeroDocumentDiagnostics.includes(forbidden), false,
        'zero-form document diagnostics must not emit page content: ' + forbidden);
    }
    const zeroVisibleDiagnostics = await inspectSignInFormStructure(zeroVisibleForms.page);
    assert.equal(zeroVisibleDiagnostics.totalForms, 3);
    assert.equal(zeroVisibleDiagnostics.perceptiblyVisibleForms, 2);
    assert.equal(zeroVisibleDiagnostics.formsWithPasswordInputs, 1);
    assert.equal(zeroVisibleDiagnostics.perceptiblyVisiblePasswordForms, 0);
    assert.equal(zeroVisibleDiagnostics.perceptiblyVisibleFormsWithPasswordInputs, 0);
    assert.equal(zeroVisibleDiagnostics.nonPerceptiblePasswordForms, 1);
    assert.deepEqual(zeroVisibleDiagnostics.methodCategories, { POST: 0, GET: 1, OTHER: 1, MISSING: 1 });
    assert.equal(JSON.stringify(zeroVisibleDiagnostics).includes('private-field'), false);
    assert.equal(JSON.stringify(zeroVisibleDiagnostics).includes('private-value'), false);
    assert.equal(JSON.stringify(zeroVisibleDiagnostics).includes('blank-method'), false);
    assert.equal(JSON.stringify(zeroVisibleDiagnostics).includes('PATCH'), false);
    const zeroCandidates = await collectVisibleSignInFormCandidates(zeroVisibleForms.page);
    assert.equal(validateSignInFormCandidates(zeroCandidates).reason, 'no_sign_in_form_detected');
    await zeroVisibleForms.context.close();

    // A visible, otherwise valid POST sign-in form must never override a
    // challenge marker. The production gate runs this stop check before it
    // enumerates or fills any identity/password controls.
    const captchaWithLogin = await createFixtureContext();
    await captchaWithLogin.page.setContent(
      '<html><body>' +
      '<div class="cf-turnstile" data-sitekey="fixture-private-site-key"></div>' +
      '<form method="post" action="' + allowedOrigin + SIGN_IN_PATH + '">' +
      '<input name="username" value="fixture-private-user">' +
      '<input type="password" name="password" value="fixture-private-password">' +
      '<button type="submit">Continue</button></form>' +
      '</body></html>'
    );
    const captchaDiagnostics = await inspectSignInDocumentDiagnostics(captchaWithLogin.page, {
      responseStatus: 200,
      contentType: 'text/html; charset=utf-8',
      finalUrl: allowedOrigin + SIGN_IN_PATH,
      navigationOutcomeAvailable: true,
      expectedOrigin: allowedOrigin
    });
    const captchaCandidates = await collectVisibleSignInFormCandidates(captchaWithLogin.page);
    assert.equal(validateSignInFormCandidates(captchaCandidates).allow, true,
      'fixture contains a visible form that would otherwise pass sign-in structure checks');
    assert.equal(hasSignInChallenge(captchaDiagnostics), true);
    assert.equal(signInCaptureStopReason({
      status: captchaDiagnostics.httpStatus,
      challengeDetected: hasSignInChallenge(captchaDiagnostics),
      outcomeAvailable: true,
      diagnosticsAvailable: true
    }), 'captcha_challenge_detected',
    'the challenge gate must stop before credentials can be filled or posted');
    const serializedCaptchaDiagnostics = JSON.stringify(captchaDiagnostics);
    for (const forbidden of ['fixture-private-site-key', 'fixture-private-user', 'fixture-private-password', 'Continue', allowedOrigin]) {
      assert.equal(serializedCaptchaDiagnostics.includes(forbidden), false,
        'challenge diagnostics must not retain credentials, control text, site keys or URLs');
    }
    await captchaWithLogin.context.close();

    const noFormsPage = await createFixtureContext();
    await noFormsPage.page.setContent(
      '<html><body>' +
      '<input type="email" name="private-email" value="do-not-retain">' +
      '<input type="search" name="private-search">' +
      '<input type="number" name="private-number">' +
      '<input type="hidden" name="private-hidden" value="opaque">' +
      '<input type="password" value="private-password">' +
      '<input type="mystery-control">' +
      '<button>Continue</button><a href="/private-link">Private link</a>' +
      '<iframe title="private-frame"></iframe><select><option>private-option</option></select>' +
      '<textarea>private-text</textarea>' +
      '</body></html>'
    );
    const noFormStructure = await inspectSignInFormStructure(noFormsPage.page);
    assert.equal(noFormStructure.totalForms, 0);
    assert.equal(noFormStructure.inputCount, 6);
    assert.deepEqual(noFormStructure.inputTypeCategories, {
      PASSWORD: 1, EMAIL: 1, TEXT: 0, SEARCH: 1, NUMBER: 1, HIDDEN: 1, OTHER: 1, MISSING: 0
    });
    assert.deepEqual(noFormStructure.genericElementCounts, {
      buttons: 1, links: 1, iframes: 1, selects: 1, textareas: 1
    });
    const noFormDocument = await inspectSignInDocumentDiagnostics(noFormsPage.page, {
      responseStatus: 200,
      contentType: 'text/html; charset=utf-8',
      finalUrl: allowedOrigin + '/unknown-route',
      navigationOutcomeAvailable: true,
      expectedOrigin: allowedOrigin
    });
    assert.equal(noFormDocument.httpStatusClass, '2xx');
    assert.equal(noFormDocument.finalLocationCategory, 'other_same_origin');
    assert.equal(noFormDocument.document.formCount, 0);
    assert.equal(noFormDocument.document.inputCount, 6);
    const noFormReceipt = JSON.stringify({ structure: noFormStructure, document: noFormDocument });
    for (const forbidden of [
      'private-email', 'do-not-retain', 'private-search', 'private-number',
      'private-hidden', 'opaque', 'private-password', 'mystery-control',
      'Continue', '/private-link', 'Private link', 'private-frame',
      'private-option', 'private-text', '/unknown-route'
    ]) assert.equal(noFormReceipt.includes(forbidden), false);
    const noFormCandidates = await collectVisibleSignInFormCandidates(noFormsPage.page);
    assert.equal(validateSignInFormCandidates(noFormCandidates).reason, 'no_sign_in_form_detected');
    await noFormsPage.context.close();

    const manyForms = await createFixtureContext();
    await manyForms.page.setContent(
      '<html><body>' +
      Array.from({ length: 11 }, () =>
        '<form method="POST"><input type="password"></form>'
      ).join('') +
      '</body></html>'
    );
    const manyFormDiagnostics = await inspectSignInFormStructure(manyForms.page);
    assert.equal(manyFormDiagnostics.perceptiblyVisibleFormsWithPasswordInputs, 11);
    assert.equal(manyFormDiagnostics.perceptiblyVisibleFormPasswordSummaries.length, 10);
    assert.equal(manyFormDiagnostics.perceptiblyVisibleFormPasswordSummariesTruncated, true);
    assert.equal(JSON.stringify(manyFormDiagnostics).includes('<form'), false);
    await manyForms.context.close();

    const alternateTransportFixture = await createFixtureContext();
    const externalRequestsBeforeTransportProbe = externalObserved.requests;
    const alternateTransportStatus = await alternateTransportFixture.page.evaluate((url) => ({
      guardInstalled: globalThis.__VEYRA_READ_ONLY_TRANSPORT_GUARD__ === true,
      webTransportBlocked: typeof globalThis.WebTransport === 'undefined',
      peerConnectionBlocked: typeof globalThis.RTCPeerConnection === 'undefined',
      webkitPeerConnectionBlocked: typeof globalThis.webkitRTCPeerConnection === 'undefined',
      mozPeerConnectionBlocked: typeof globalThis.mozRTCPeerConnection === 'undefined',
      eventSourceBlocked: typeof globalThis.EventSource === 'undefined',
      workerBlocked: typeof globalThis.Worker === 'undefined',
      sharedWorkerBlocked: typeof globalThis.SharedWorker === 'undefined',
      sendBeaconBlocked: navigator.sendBeacon(url, 'phase1-read-only-probe') === false
    }), externalOrigin + '/phase1-transport-probe');
    assert.deepEqual(alternateTransportStatus, {
      guardInstalled: true,
      webTransportBlocked: true,
      peerConnectionBlocked: true,
      webkitPeerConnectionBlocked: true,
      mozPeerConnectionBlocked: true,
      eventSourceBlocked: true,
      workerBlocked: true,
      sharedWorkerBlocked: true,
      sendBeaconBlocked: true
    }, 'alternate non-HTTP transports must be unavailable in the capture page');
    assert.equal(externalObserved.requests, externalRequestsBeforeTransportProbe,
      'blocked transport APIs must not reach the external fixture server');
    await alternateTransportFixture.context.close();

    const websocketFixture = await createFixtureContext();
    const websocketOutcome = await websocketFixture.page.evaluate((url) => new Promise((resolve) => {
      const socket = new WebSocket(url);
      const timeout = setTimeout(() => {
        socket.close();
        resolve({ event: 'timeout' });
      }, 2000);
      socket.addEventListener('close', (event) => {
        clearTimeout(timeout);
        resolve({ event: 'close', code: event.code });
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timeout);
        resolve({ event: 'error' });
      }, { once: true });
    }), externalOrigin.replace(/^http:/, 'ws:') + '/socket');
    assert.deepEqual(websocketOutcome, { event: 'close', code: 1008 }, 'WebSocket must be closed by the read-only context policy');
    assert.equal(observed.webSocketConnectionsBlocked, 1, 'the WebSocket policy must record one blocked connection without retaining its URL');
    assert.equal(externalObserved.webSocketUpgrades, 0, 'the blocked WebSocket must never reach the external server');
    await websocketFixture.context.close();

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

  assert.equal(signInCaptureStopReason({ status: 403 }), 'sign_in_http_403');
  assert.equal(signInCaptureStopReason({ status: 200, challengeDetected: true }), 'captcha_challenge_detected');
  assert.equal(signInCaptureStopReason({ status: 403, externalRedirectDenied: true }), 'external_redirect_denied');
  assert.equal(signInCaptureStopReason({ status: 200, outcomeAvailable: false }), 'sign_in_outcome_unavailable');
  assert.equal(signInCaptureStopReason({ status: 200, diagnosticsAvailable: false }), 'sign_in_diagnostics_unavailable');
  assert.equal(signInCaptureStopReason({ status: 200 }), null, 'ordinary successful sign-in page remains eligible for form inspection');
  assert.equal(signInCaptureStopReason({ status: 201 }), null, 'any verifiable 2xx response is eligible for form inspection');

  // The production pre-fill GET and post-submit POST both pass the observed
  // HTTP response status through this same stop helper. Verify both call-site
  // argument shapes reject representative auth, missing-route, rate-limit,
  // server-error, and unverifiable statuses before later reads.
  const rejectedSignInStatuses = [
    { status: 401, reason: 'sign_in_http_status_not_successful' },
    { status: 404, reason: 'sign_in_http_status_not_successful' },
    { status: 429, reason: 'sign_in_http_status_not_successful' },
    { status: 500, reason: 'sign_in_http_status_not_successful' },
    { status: 503, reason: 'sign_in_http_status_not_successful' },
    { status: null, reason: 'sign_in_http_status_unverifiable' },
    { status: undefined, reason: 'sign_in_http_status_unverifiable' },
    { status: '200', reason: 'sign_in_http_status_unverifiable' },
    { status: NaN, reason: 'sign_in_http_status_unverifiable' }
  ];
  for (const { status, reason } of rejectedSignInStatuses) {
    const preFillStopReason = signInCaptureStopReason({
      status,
      outcomeAvailable: true,
      diagnosticsAvailable: true
    });
    assert.equal(preFillStopReason, reason,
      `pre-fill sign-in GET must stop for status ${String(status)}`);

    const postSubmitStopReason = signInCaptureStopReason({
      status,
      outcomeAvailable: true,
      diagnosticsAvailable: true,
      upstreamFailure: false
    });
    assert.equal(postSubmitStopReason, reason,
      `post-submit sign-in POST must stop for status ${String(status)}`);
  }

  assert.equal(signInCaptureStopReason({ status: 302 }), 'sign_in_http_status_not_successful',
    'redirect status cannot stand in for a verifiable successful response');
  assert.equal(signInCaptureStopReason({ status: 200, externalRedirectDenied: true }), 'external_redirect_denied',
    'external redirect denial remains ahead of ordinary status handling');
  assert.equal(signInCaptureStopReason({ status: null, challengeDetected: true }), 'captcha_challenge_detected',
    'challenge detection remains ahead of unverifiable status handling');
  assert.equal(hasSignInChallenge({ document: { challengeElementPresent: true } }), true);
  assert.equal(hasSignInChallenge({ document: { recaptchaPresent: true } }), true);
  assert.equal(hasSignInChallenge({ document: {} }), false);

  let unsupportedContextClosed = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        addInitScript: async () => {},
        close: async () => { unsupportedContextClosed = true; }
      })
    }),
    (error) => error?.code === 'websocket_interception_unavailable'
  );
  assert.equal(unsupportedContextClosed, true, 'context must close when WebSocket interception is unavailable');

  let failedInstallContextClosed = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        addInitScript: async () => {},
        routeWebSocket: async () => { throw new Error('sensitive setup detail'); },
        close: async () => { failedInstallContextClosed = true; }
      })
    }),
    (error) => error?.code === 'websocket_interception_setup_failed'
  );
  assert.equal(failedInstallContextClosed, true, 'context must close when WebSocket interception setup fails');

  let unavailablePageGuardContextClosed = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        routeWebSocket: async () => {},
        close: async () => { unavailablePageGuardContextClosed = true; }
      })
    }),
    (error) => error?.code === 'page_transport_guard_unavailable'
  );
  assert.equal(unavailablePageGuardContextClosed, true,
    'context must close when page transport guards cannot be installed');

  let failedPageGuardContextClosed = false;
  await assert.rejects(
    createReadOnlyBrowserContext({
      newContext: async () => ({
        addInitScript: async () => { throw new Error('sensitive setup detail'); },
        routeWebSocket: async () => {},
        close: async () => { failedPageGuardContextClosed = true; }
      })
    }),
    (error) => error?.code === 'page_transport_guard_setup_failed'
  );
  assert.equal(failedPageGuardContextClosed, true,
    'context must close when page transport guard setup fails');

  const workflowText = await fs.readFile(new URL('../../.github/workflows/phase1-readonly-client-capture.yml', import.meta.url), 'utf8');
  const workflowGate = validateWorkflowGate(workflowText);
  assert.equal(workflowGate.allow, true);
  assert.equal(workflowGate.automaticPushRestricted, true);
  assert.equal(workflowGate.manualFallback, true);
  assert.equal(workflowGate.noOtherTriggers, true);
  assert.equal(workflowGate.authorizedMainGate, true);
  assert.equal(workflowGate.pullRequestSafetyOnly, true);
  assert.equal(workflowGate.noActionsHistoryLedger, true);

  const pullRequestCaptureWithCredentials = workflowText.replace(
    '      - name: Check script syntax',
    '      - name: Check script syntax\n        env:\n          DEMONICSCANS_LOGIN_PASSWORD: ${{ secrets.DEMONICSCANS_LOGIN_PASSWORD }}'
  );
  assert.equal(validateWorkflowGate(pullRequestCaptureWithCredentials).allow, false,
    'PR capture-safety jobs must not receive repository credentials');

  const broadPullRequestTrigger = workflowText.replace(
    '      - scripts/phase1/readonly-game-client-capture.mjs\n  workflow_dispatch:',
    '      - "**"\n  workflow_dispatch:'
  );
  assert.equal(validateWorkflowGate(broadPullRequestTrigger).allow, false,
    'PR safety checks must remain scoped to the collector and its workflow');

  const dispatchWithoutRouteConfirmation = workflowText.replace(
    /    inputs:\n      route_authorization_updated:[\s\S]*?        default: false\n/,
    ''
  );
  assert.equal(validateWorkflowGate(dispatchWithoutRouteConfirmation).allow, false,
    'manual capture must require an explicit route-change confirmation input');
  const permissiveRouteConfirmationDefault = workflowText.replace(
    '        default: false',
    '        default: true'
  );
  assert.equal(validateWorkflowGate(permissiveRouteConfirmationDefault).allow, false,
    'route-change confirmation must default to false');
  const automaticPushCaptureGate = workflowText.replace(
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.route_authorization_updated == true",
    "(github.event_name == 'push' || github.event_name == 'workflow_dispatch') && github.ref == 'refs/heads/main'"
  );
  assert.equal(validateWorkflowGate(automaticPushCaptureGate).allow, false,
    'ordinary main pushes must not start the credentialed capture job');

  assert.equal(workflowGate.dispatchHasRequiredRouteConfirmation, true);
  assert.equal(workflowGate.noActorGate, true);
  assert.equal(workflowGate.noRunAttemptGate, true);
  assert.equal(workflowGate.noBattlePageOptIn, true);
  assert.equal(workflowGate.battlePageAlwaysEnabled, true);

  const mainDispatch = {
    eventName: 'workflow_dispatch',
    ref: 'refs/heads/main',
    routeAuthorizationUpdated: true
  };
  assert.equal(isAuthorizedCaptureContext(mainDispatch), true,
    'any contributor permitted by GitHub repository write access may dispatch from reviewed main after the route evidence changes');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    actor: 'unlisted-contributor',
    triggeringActor: 'different-authorized-contributor',
    runAttempt: 3
  }), true, 'capture authorization must not depend on actor lists, actor equality or run-attempt count');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    routeAuthorizationUpdated: false
  }), false, 'unchanged route evidence must not authorize credentialed capture');
  assert.equal(isAuthorizedCaptureContext({
    eventName: 'workflow_dispatch',
    ref: 'refs/heads/main'
  }), false, 'omitted route confirmation must not authorize credentialed capture');

  const mainPush = { ...mainDispatch, eventName: 'push' };
  assert.equal(isAuthorizedCaptureContext(mainPush), false,
    'ordinary pushes may run only credential-free safety checks, never credentialed capture');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    ref: 'refs/heads/work/unreviewed'
  }), false, 'credentialed capture must remain pinned to reviewed main');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    eventName: 'pull_request'
  }), false, 'pull-request events must never run credentialed capture');
  assert.equal(isAuthorizedCaptureContext({
    ...mainDispatch,
    eventName: 'schedule'
  }), false, 'scheduled credentialed capture must remain disabled');

  const newline = String.fromCharCode(10);
  const scheduledCapture = workflowText.replace(
    '  workflow_dispatch:',
    '  schedule:' + newline + '    - cron: "0 * * * *"' + newline + '  workflow_dispatch:'
  );
  assert.equal(validateWorkflowGate(scheduledCapture).allow, false,
    'scheduled credentialed capture must remain disabled');
  const broadPushTrigger = workflowText.replace(
    '      - .github/workflows/phase1-readonly-client-capture.yml',
    '      - "**"'
  );
  assert.equal(validateWorkflowGate(broadPushTrigger).allow, false,
    'automatic capture must be limited to reviewed collector and workflow paths');
  for (const extraEvent of ['repository_dispatch', 'workflow_call']) {
    const addedTrigger = workflowText.replace(
      '  workflow_dispatch:',
      '  ' + extraEvent + ':' + newline + '  workflow_dispatch:'
    );
    assert.equal(validateWorkflowGate(addedTrigger).allow, false,
      'unapproved ' + extraEvent + ' triggers must remain disabled');
  }

  const actorRestrictedGate = workflowText.replace(
    "github.ref == 'refs/heads/main'",
    "github.ref == 'refs/heads/main' && github.actor == 'AEG-1'"
  );
  assert.equal(validateWorkflowGate(actorRestrictedGate).allow, false,
    'workflow must not reintroduce an actor allowlist');
  const attemptRestrictedGate = workflowText.replace(
    "github.ref == 'refs/heads/main'",
    "github.ref == 'refs/heads/main' && github.run_attempt == 1"
  );
  assert.equal(validateWorkflowGate(attemptRestrictedGate).allow, false,
    'workflow must not add a first-attempt-only handoff restriction');
  const optionalBattleInput = workflowText.replace(
    '  workflow_dispatch:',
    '  workflow_dispatch:' + newline + '    inputs:' + newline +
      '      capture_battle_page:' + newline + '        type: boolean'
  );
  assert.equal(validateWorkflowGate(optionalBattleInput).allow, false,
    'battle-page capture is standard scope, not a separate opt-in');

  const addedActionsReadPermission = workflowText.replace(
    'permissions:\n  contents: read',
    'permissions:\n  contents: read\n  actions: read'
  );
  assert.equal(validateWorkflowGate(addedActionsReadPermission).allow, false,
    'capture workflow must not regain Actions-history permissions');
  assert.equal(validateWorkflowGate(workflowText + '\n# VEYRA_GITHUB_TOKEN\n').allow, false,
    'capture workflow must not regain an Actions API token for mutable history checks');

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
  assert.equal(unauthenticatedPvPRedirect.allow, true, 'authenticated flow keeps its existing PvP-to-sign-in redirect behavior');
  assert.equal(unauthenticatedPvPRedirect.finalUrl, ORIGIN + SIGN_IN_PATH);

  for (const status of [302, 303, 307, 308]) {
    const secretLocation = '/signin.php?challenge=private-pre-auth-' + status;
    const requestedUrls = [];
    const blockedRedirect = await followRedirectsWithPolicy(
      ORIGIN + PVP_PATH,
      'GET',
      SIGN_IN_PATH,
      async (url) => {
        requestedUrls.push(url);
        return { status: () => status, headers: () => ({ location: secretLocation, 'content-type': 'text/html' }) };
      },
      { blockSignInRedirects: true }
    );
    assert.deepEqual(requestedUrls, [ORIGIN + PVP_PATH], 'pre-auth redirect inspection must not fetch the sign-in target');
    assert.equal(blockedRedirect.allow, false);
    assert.equal(blockedRedirect.reason, 'sign_in_redirect_blocked');
    assert.equal(JSON.stringify(blockedRedirect).includes(secretLocation), false);

    const probeUrls = [];
    const probe = await inspectLobbyNavigationWithoutRedirects(
      ORIGIN + PVP_PATH,
      async (url) => {
        probeUrls.push(url);
        return { status: () => status, headers: () => ({ location: secretLocation, 'content-type': 'text/html' }) };
      }
    );
    assert.deepEqual(probeUrls, [ORIGIN + PVP_PATH], 'lobby inspection must issue one upstream request only');
    assert.equal(probe.summary.httpStatus, status);
    assert.equal(probe.summary.httpStatusClass, '3xx');
    assert.equal(probe.summary.redirectTargetCategory, 'sign_in');
    assert.equal(probe.summary.redirectedToSignIn, true);
    assert.equal(shouldContinueAfterPreAuthLobbyProbe(probe.summary, true), false);
    assert.equal(shouldContinueAfterPreAuthLobbyProbe(probe.summary, true, {
      signInRequestsBlocked: 1
    }), false, 'a client-side sign-in navigation blocked during the successful lobby load must stop authentication');
    assert.equal(shouldContinueAfterPreAuthLobbyProbe(probe.summary, true, {
      signInRedirectsBlocked: 1
    }), false);
    assert.equal(shouldContinueAfterPreAuthLobbyProbe(probe.summary, true, {
      nonLobbyNavigationsBlocked: 1
    }), false, 'a different top-level navigation during the preflight must not fall through to credentials');
    assert.equal(JSON.stringify(probe.summary).includes(secretLocation), false);
    assert.equal(JSON.stringify(probe.summary).includes('/signin.php'), false);
  }

  const forbiddenProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 403, headers: () => ({ 'content-type': 'text/html' }) })
  );
  assert.equal(forbiddenProbe.summary.httpStatus, 403);
  assert.equal(forbiddenProbe.summary.httpStatusClass, '4xx');
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(forbiddenProbe.summary, true), true,
    'an anonymous HTML 403 is diagnostic and must not block the authorized sign-in flow');

  const unauthorizedProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 401, headers: () => ({ 'content-type': 'text/html' }) })
  );
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(unauthorizedProbe.summary, true), true);

  const missingProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 404, headers: () => ({ 'content-type': 'text/html' }) })
  );
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(missingProbe.summary, true), false,
    'unexpected 4xx responses remain fail-closed');

  const upstreamFailureProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 503, headers: () => ({ 'content-type': 'text/html' }) })
  );
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(upstreamFailureProbe.summary, true), false,
    'server failures remain fail-closed');

  const successfulProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 200, headers: () => ({ 'content-type': 'text/html; charset=utf-8' }) })
  );
  assert.equal(successfulProbe.summary.httpSuccess, true);
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(successfulProbe.summary, true), true);
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(successfulProbe.summary, false), false);

  const plainTextProbe = await inspectLobbyNavigationWithoutRedirects(
    ORIGIN + PVP_PATH,
    async () => ({ status: () => 200, headers: () => ({ 'content-type': 'text/plain' }) })
  );
  assert.equal(plainTextProbe.summary.httpSuccess, true);
  assert.equal(plainTextProbe.summary.contentTypeCategory, 'other');
  assert.equal(shouldContinueAfterPreAuthLobbyProbe(plainTextProbe.summary, true), false,
    'a 2xx non-HTML response is not an accessible lobby');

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

  // The approved single sign-in POST may follow a same-origin 303 only as
  // a GET. Keep this separate from 307/308 tests, which must never replay it.
  const postSeeOtherCalls = [];
  const postSeeOther = await followRedirectsWithPolicy(
    ORIGIN + SIGN_IN_PATH, 'POST', SIGN_IN_PATH,
    async (url, method, initial) => {
      postSeeOtherCalls.push({ url, method, initial });
      return initial
        ? { status: () => 303, headers: () => ({ location: PVP_PATH }) }
        : { status: () => 200, headers: () => ({}) };
    }
  );
  assert.equal(postSeeOther.allow, true, 'same-origin POST→303→GET must remain within the read-only capture policy');
  assert.equal(postSeeOther.response.status(), 200, 'the final same-origin GET must return a successful response');
  assert.equal(postSeeOther.finalUrl, ORIGIN + PVP_PATH);
  assert.equal(postSeeOther.finalMethod, 'GET');
  assert.equal(postSeeOther.redirectsInspected, 1);
  assert.deepEqual(postSeeOtherCalls, [
    { url: ORIGIN + SIGN_IN_PATH, method: 'POST', initial: true },
    { url: ORIGIN + PVP_PATH, method: 'GET', initial: false }
  ], 'the sign-in POST must be consumed once and never replayed to its 303 target');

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
  const mixedArrayShape = summarizeJsonShape({
    me: { skills: [{ id: 1, name: 'first-skill' }, { id: 2, cost: 0, target: 'second-target' }] },
    players: [{ user_id: 111, name: 'first-player' }, { user_id: 222, side: 'second-side', is_party_leader: true }]
  });
  assert.ok(mixedArrayShape.includes('$.me.skills[].cost:number'));
  assert.ok(mixedArrayShape.includes('$.me.skills[].cost:class=explicit_zero'));
  assert.ok(mixedArrayShape.includes('$.players[].side:string'));
  assert.ok(mixedArrayShape.includes('$.players[].is_party_leader:boolean'));
  assert.ok(!mixedArrayShape.some(entry => /111|222|first-skill|second-target|first-player|second-side/.test(entry)));

  const boundedArrayShape = summarizeJsonShape({
    players: Array.from({ length: 101 }, (_, index) => index === 100 ? { id: index, side: 'outside-sample' } : { id: index })
  });
  assert.ok(boundedArrayShape.includes('$.players[]:sample_truncated_after_100'));
  assert.ok(!boundedArrayShape.includes('$.players[].side:string'));

  const wideObject = Object.fromEntries(Array.from({ length: 2050 }, (_, index) => ['unlisted_sensitive_field_' + index, 'private_value_' + index]));
  const wideObjectShape = summarizeJsonShape(wideObject);
  assert.ok(wideObjectShape.includes('$:node_sample_truncated'));
  assert.ok(!wideObjectShape.some(entry => /unlisted_sensitive_field|private_value_/.test(entry)));

  const boundaryBudgetObject = Object.fromEntries([
    ...Array.from({ length: 1998 }, (_, index) => ['unlisted_prefix_' + index, 'private_value']),
    ['unlisted_final_container', { side: 'not-scanned' }]
  ]);
  const boundaryBudgetShape = summarizeJsonShape(boundaryBudgetObject);
  assert.ok(boundaryBudgetShape.includes('$:node_sample_truncated'));
  assert.ok(!boundaryBudgetShape.includes('$.*.side:string'));
  assert.ok(!boundaryBudgetShape.some(entry => /unlisted_prefix|unlisted_final_container|private_value|not-scanned/.test(entry)));

  const pathFixtureKeys = [...SAFE_SCHEMA_KEYS].slice(0, 24);
  const pathLimitObject = Object.fromEntries(pathFixtureKeys.map(parentKey => [
    parentKey, Object.fromEntries(pathFixtureKeys.map(childKey => [childKey, 'private_schema_value']))
  ]));
  const pathLimitShape = summarizeJsonShape(pathLimitObject);
  assert.ok(pathLimitShape.includes(PATH_SAMPLE_TRUNCATION_MARKER));
  assert.ok(pathLimitShape.length <= MAX_SHAPE_PATHS);
  assert.ok(!pathLimitShape.some(entry => /private_schema_value/.test(entry)));

  const signals = detectScriptSignals(
    'fetch("pvp_battle_state.php"); since_log_id; is_party_leader; can_toggle_auto; me.skills; cost; ' +
    'new WebSocket("/socket"); new WebTransport("/transport"); new RTCPeerConnection(); ' +
    'new EventSource("/events"); navigator.sendBeacon("/beacon", "payload")'
  );
  assert.equal(signals.stateEndpoint, true);
  assert.equal(signals.actionEndpoint, false);
  assert.equal(signals.logCursor, true);
  assert.equal(signals.partyLeaderFlag, true);
  assert.equal(signals.teamControlPermission, true);
  assert.equal(signals.currentActorSkills, true);
  assert.equal(signals.costDescriptor, true);
  assert.equal(signals.webSocketApi, true);
  assert.equal(signals.webTransportApi, true);
  assert.equal(signals.webRtcApi, true);
  assert.equal(signals.eventSourceApi, true);
  assert.equal(signals.sendBeaconApi, true);
  const noAlternateTransportSignals = detectScriptSignals('ordinary game display code only');
  assert.equal(noAlternateTransportSignals.webTransportApi, false);
  assert.equal(noAlternateTransportSignals.webRtcApi, false);

  await runLocalTransportIntegrationTest();
  process.stdout.write('Phase 1 capture safety contract tests passed\n');
}

async function runCapture() {
  checkEnvironment({ requireCredentials: false });

  const outputDir = process.env.VEYRA_CAPTURE_DIR || path.join(process.env.RUNNER_TEMP || '/tmp', 'veyra-phase1-capture');
  const captureBattlePage = process.env.VEYRA_CAPTURE_BATTLE_PAGE === 'true';
  const pageTargets = captureBattlePage
    ? [{ kind: 'pvp_lobby', path: PVP_PATH }, { kind: 'battle_page', path: BATTLE_PATH }]
    : [{ kind: 'pvp_lobby', path: PVP_PATH }];

  let secrets = [];

  const report = {
    schema: 'veyra.phase1.readonly_capture.v3',
    generatedAt: new Date().toISOString(),
    repositoryCommit: process.env.GITHUB_SHA,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    authorizationScope: 'plan07_read_only_authenticated_capture_single_signin_post',
    origin: ORIGIN,
    preAuthLobbyProbe: {
      attempted: true,
      inspectionCompleted: false,
      navigationCompleted: false,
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
      redirectedToSignIn: false,
      continueToAuthentication: false
    },
    authentication: { attempted: false, succeeded: false, reason: null },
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
  let context = null;
  try {
    let authPostPath = null;
    let authPostConsumed = false;
    let preAuthLobbyProbeActive = true;
    let preAuthLobbyProbeConsumed = false;
    let authPostOutcome = null;
    let signInStopEnforced = false;
    const blocked = [];
    const requestTrace = {
      requestsObserved: 0,
      preAuthLobbyGets: 0,
      preAuthSignInRequestsBlocked: 0,
      preAuthSignInRedirectsBlocked: 0,
      preAuthNonLobbyNavigationsBlocked: 0,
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
    // route.fulfill() keeps the browser's intercepted URL;
    // route.fulfill() keeps the browser's intercepted URL; retain the validated
    // redirect destination in memory so authentication status uses the true hop.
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
      const resourceType = request.resourceType();
      let isMainFrameNavigation = false;
      try { isMainFrameNavigation = request.isNavigationRequest() && request.frame() === page.mainFrame(); } catch {}
      requestTrace.requestsObserved += 1;
      const isSignInNavigation = request.isNavigationRequest() &&
        ['/signin.php', '/login.php'].includes(requestUrl.pathname.toLowerCase()) &&
        (method === 'GET' || method === 'POST');
      if (signInStopEnforced) {
        const challengeResource = isCloudflareChallengeResource({
          origin: requestUrl.origin, pathname: requestUrl.pathname, method, resourceType, isMainFrameNavigation
        });
        const sameOriginChallenge = requestUrl.origin === ORIGIN && isCloudflareChallengePath(requestUrl.pathname)
          && ['GET', 'HEAD', 'POST', 'OPTIONS'].includes(method);
        const sameOriginPageAsset = requestUrl.origin === ORIGIN && !isMainFrameNavigation
          && ['GET', 'HEAD'].includes(method)
          && ['script', 'stylesheet', 'image', 'font'].includes(resourceType);
        const cookieJar = await context.cookies(ORIGIN).catch(() => []);
        const clearancePresent = cookieJar.some(cookie => cookie.name === 'cf_clearance' && cookie.value);
        const retrySignInNavigation = requestUrl.origin === ORIGIN && isMainFrameNavigation
          && requestUrl.pathname.toLowerCase() === SIGN_IN_PATH && method === 'GET' && clearancePresent;
        if (challengeResource || sameOriginChallenge || sameOriginPageAsset || retrySignInNavigation) {
          if (challengeResource) challengeResourcesAllowed += 1;
          if (sameOriginChallenge) challengePlatformRequestsAllowed += 1;
          await route.continue();
          return;
        }
        requestTrace.policyDenied += 1;
        blocked.push({ method, reason: 'sign_in_stop_enforced' });
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.abort('blockedbyclient').catch(() => {});
        return;
      }

      if (preAuthLobbyProbeActive && requestUrl.origin === ORIGIN
          && [SIGN_IN_PATH, '/login.php'].includes(requestUrl.pathname.toLowerCase())) {
        requestTrace.preAuthSignInRequestsBlocked += 1;
        if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
        blocked.push({ method, reason: 'pre_auth_sign_in_route_blocked' });
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        await route.fulfill({ status: 204, contentType: 'text/plain', body: '' }).catch(() => route.abort());
        return;
      }

      if (preAuthLobbyProbeActive && request.isNavigationRequest()) {
        if (requestUrl.origin !== ORIGIN || requestUrl.pathname !== PVP_PATH
            || method !== 'GET' || preAuthLobbyProbeConsumed) {
          requestTrace.preAuthNonLobbyNavigationsBlocked += 1;
          blocked.push({ method, reason: 'pre_auth_non_lobby_navigation_blocked' });
          navigationOutcomes.set(request.url(), null);
          await route.fulfill({ status: 204, contentType: 'text/plain', body: '' }).catch(() => route.abort());
          return;
        }

        preAuthLobbyProbeConsumed = true;
        requestTrace.preAuthLobbyGets += 1;
        try {
          const inspected = await inspectLobbyNavigationWithoutRedirects(
            request.url(),
            async () => route.fetch({ maxRedirects: 0, timeout: 20000 })
          );
          if (!inspected.allow) {
            report.preAuthLobbyProbe.inspectionCompleted = false;
            report.preAuthLobbyProbe.finalPageKind = 'other';
            blocked.push({ method, reason: inspected.reason });
            await route.fulfill({
              status: 200,
              contentType: 'text/html; charset=utf-8',
              body: '<!doctype html><html><head></head><body></body></html>'
            }).catch(() => route.abort());
            return;
          }

          report.preAuthLobbyProbe = {
            attempted: true,
            inspectionCompleted: true,
            navigationCompleted: false,
            ...inspected.summary,
            continueToAuthentication: false
          };
          if (inspected.summary.redirectPresent) {
            requestTrace.redirectsInspected += 1;
            requestTrace.redirectsDenied += 1;
            if (inspected.summary.redirectedToSignIn) {
              requestTrace.preAuthSignInRedirectsBlocked += 1;
            }
          }

          const anonymousAccessDenied = [401, 403].includes(inspected.summary.httpStatus)
            && inspected.summary.contentTypeCategory === 'html'
            && inspected.summary.redirectPresent === false;
          if (inspected.summary.httpSuccess || anonymousAccessDenied) {
            // A 401/403 HTML page may be the site's Cloudflare challenge. Let the
            // browser render it, execute its challenge resources, and receive
            // normal session/clearance cookies instead of replacing it with a blank page.
            await route.fulfill({ response: inspected.response });
          } else {
            blocked.push({
              method,
              reason: inspected.summary.redirectedToSignIn
                ? 'pre_auth_sign_in_redirect_blocked'
                : 'pre_auth_lobby_navigation_not_successful'
            });
            await route.fulfill({
              status: 200,
              contentType: 'text/html; charset=utf-8',
              body: '<!doctype html><html><head></head><body></body></html>'
            }).catch(() => route.abort());
          }
        } catch {
          report.preAuthLobbyProbe.inspectionCompleted = false;
          report.preAuthLobbyProbe.finalPageKind = 'other';
          blocked.push({ method, reason: 'pre_auth_lobby_inspection_failed' });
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
        authPostPath,
        authPostConsumed,
        isNavigationRequest: request.isNavigationRequest(),
        isMainFrameNavigation,
        resourceType
      });

      if (!decision.allow) {
        if (isSignInNavigation) signInStopEnforced = true;
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        requestTrace.policyDenied += 1;
        if (decision.reason === 'cross_origin') requestTrace.crossOriginDenied += 1;
        if (decision.reason === 'mutation_route_or_query') requestTrace.mutationOrUnknownDenied += 1;
        if (method !== 'GET' && method !== 'HEAD') requestTrace.otherWriteMethodsAllowed += 0;
        blocked.push({ method, reason: decision.reason });
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'blocked by read-only capture policy' }).catch(() => route.abort());
        return;
      }

      const isSignInPost = decision.consumeAuthPost === true;
      if (isSignInPost) {
        authPostConsumed = true;
        requestTrace.signInPostsAllowed += 1;
      } else if (decision.reason === 'cloudflare_challenge_verification') {
        challengePlatformRequestsAllowed += 1;
      } else if (decision.reason === 'cloudflare_challenge_resource') {
        challengeResourcesAllowed += 1;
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
          { allowBattlePage: captureBattlePage, blockSignInRedirects: preAuthLobbyProbeActive }
        );
      } catch {
        if (isSignInNavigation) signInStopEnforced = true;
        if (isSignInPost) {
          authPostOutcome = {
            status: null,
            finalLocationCategory: 'unknown',
            externalRedirectDenied: false,
            upstreamFailure: true
          };
        }
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        blocked.push({ method, reason: 'upstream_request_failed' });
        await route.fulfill({ status: 502, contentType: 'text/plain', body: 'read-only upstream request failed' }).catch(() => route.abort());
        return;
      }

      requestTrace.redirectsInspected += chain.redirectsInspected;
      if (!chain.allow) {
        if (isSignInNavigation) signInStopEnforced = true;
        if (isSignInPost) {
          authPostOutcome = {
            status: 403,
            finalLocationCategory: 'blocked',
            externalRedirectDenied: chain.reason === 'cross_origin_redirect',
            upstreamFailure: false
          };
        }
        if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), null);
        requestTrace.redirectsDenied += 1;
        if (chain.reason === 'cross_origin_redirect') requestTrace.crossOriginRedirectsDenied += 1;
        if (preAuthLobbyProbeActive && chain.reason === 'sign_in_redirect_blocked') {
          requestTrace.preAuthSignInRedirectsBlocked += 1;
        }
        blocked.push({ method, reason: chain.reason });
        await route.fulfill({ status: 403, contentType: 'text/plain', body: 'redirect blocked by read-only capture policy' }).catch(() => route.abort());
        return;
      }

      const responseStatus = chain.response.status();
      if (isSignInPost) {
        authPostOutcome = {
          status: responseStatus,
          finalLocationCategory: signInLocationCategory(chain.finalUrl),
          externalRedirectDenied: false,
          upstreamFailure: false
        };
      }
      if (isSignInNavigation && responseStatus >= 400) {
        // Render the site's actual error/challenge document so browser-side
        // challenge JavaScript can execute and receive normal Set-Cookie updates.
        // While stopped, only challenge traffic and page presentation assets pass.
        signInStopEnforced = true;
      } else if (isSignInNavigation && responseStatus >= 200 && responseStatus < 300) {
        signInStopEnforced = false;
      }
      if (request.isNavigationRequest()) navigationOutcomes.set(request.url(), { finalUrl: chain.finalUrl, status: responseStatus });
      await route.fulfill({ response: chain.response });
    });

    const writeSanitizedStopAndThrow = async (reason, diagnostics, reportField) => {
      report.authentication.stopReason = reason;
      if (diagnostics) report.authentication[reportField] = diagnostics;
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
        webSocketConnectionsBlocked,
        challengePlatformRequestsAllowed,
        challengeResourcesAllowed,
        pageNonHttpTransportApisDisabled: true,
        mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
        redirectsInspected: requestTrace.redirectsInspected,
        redirectsDenied: requestTrace.redirectsDenied,
        blockedRequestCount: blocked.length,
        battlePageRequested: captureBattlePage
      };
      await writeReport(report, outputDir);
      throw safeFailure(reason);
    };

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
            shape: summarizeJsonShape(parsed),
            gameplayValues: summarizeGameplayValues(parsed)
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

    let preAuthNavigationCompleted = false;
    try {
      await page.goto(ORIGIN + PVP_PATH, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForTimeout(800);
      preAuthNavigationCompleted = true;
    } catch {
      // The probe report keeps only the status/category; never retain the URL or navigation error.
    }
    if (!await page.evaluate(isReadOnlyPageTransportGuardActive)) {
      throw safeFailure('page_transport_guard_not_active');
    }
    preAuthLobbyProbeActive = false;
    report.preAuthLobbyProbe.navigationCompleted = preAuthNavigationCompleted;
    const continueToAuthentication = shouldContinueAfterPreAuthLobbyProbe(
      report.preAuthLobbyProbe,
      preAuthNavigationCompleted,
      {
        signInRequestsBlocked: requestTrace.preAuthSignInRequestsBlocked,
        signInRedirectsBlocked: requestTrace.preAuthSignInRedirectsBlocked,
        nonLobbyNavigationsBlocked: requestTrace.preAuthNonLobbyNavigationsBlocked
      }
    );
    report.preAuthLobbyProbe.continueToAuthentication = continueToAuthentication;
    if (!continueToAuthentication) {
      report.authentication.reason = report.preAuthLobbyProbe.redirectedToSignIn
        ? 'sign_in_redirect_blocked'
        : requestTrace.preAuthSignInRequestsBlocked > 0 || requestTrace.preAuthSignInRedirectsBlocked > 0
          ? 'pre_auth_sign_in_route_attempted'
          : requestTrace.preAuthNonLobbyNavigationsBlocked > 0
            ? 'pre_auth_non_lobby_navigation_blocked'
            : !report.preAuthLobbyProbe.inspectionCompleted
              ? 'lobby_preflight_inspection_unavailable'
              : !report.preAuthLobbyProbe.httpSuccess
                ? 'lobby_preflight_status_not_successful'
                : report.preAuthLobbyProbe.contentTypeCategory !== 'html'
                  ? 'lobby_preflight_content_type_not_html'
                  : 'lobby_preflight_navigation_unavailable';
      await Promise.allSettled(responseTasks);
      report.scripts = scriptResponses.slice(0, MAX_SCRIPT_ASSETS);
      report.stateResponses = stateResponses.slice(0, 20);
      report.blockedNonReadRequests = summarizeBlocked(blocked);
      report.securitySummary = {
        requestsObserved: requestTrace.requestsObserved,
        preAuthLobbyGets: requestTrace.preAuthLobbyGets,
        preAuthSignInRequestsBlocked: requestTrace.preAuthSignInRequestsBlocked,
        preAuthSignInRedirectsBlocked: requestTrace.preAuthSignInRedirectsBlocked,
        preAuthNonLobbyNavigationsBlocked: requestTrace.preAuthNonLobbyNavigationsBlocked,
        signInPostsAllowed: requestTrace.signInPostsAllowed,
        signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
        signInPostConsumed: authPostConsumed,
        otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
        allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
        policyDeniedRequests: requestTrace.policyDenied,
        crossOriginRequestsDenied: requestTrace.crossOriginDenied,
        crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
        webSocketConnectionsBlocked,
        pageNonHttpTransportApisDisabled: true,
        mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
        redirectsInspected: requestTrace.redirectsInspected,
        redirectsDenied: requestTrace.redirectsDenied,
        blockedRequestCount: blocked.length,
        battlePageRequested: captureBattlePage
      };
      await writeReport(report, outputDir);
      throw safeFailure('pre_auth_lobby_probe_not_successful');
    }

    // The anonymous lobby status is diagnostic only. In particular, an HTML
    // 401/403 may simply require authentication; inspect the existing same-origin
    // sign-in page and its form before accessing credentials.
    const signInNavigationResponse = await page.goto(
      ORIGIN + SIGN_IN_PATH,
      { waitUntil: 'domcontentloaded', timeout: 25000 }
    );
    const signInNavigationOutcome = navigationOutcomes.get(ORIGIN + SIGN_IN_PATH) || null;
    if (!await page.evaluate(isReadOnlyPageTransportGuardActive)) {
      throw safeFailure('page_transport_guard_not_active');
    }

    let initialSignInDiagnostics;
    try {
      const responseHeaders = signInNavigationResponse?.headers?.() || {};
      initialSignInDiagnostics = await inspectSignInDocumentDiagnostics(page, {
        responseStatus: signInNavigationOutcome?.status ?? signInNavigationResponse?.status?.() ?? null,
        contentType: responseHeaders['content-type'] || null,
        finalUrl: signInNavigationOutcome?.finalUrl || page.url(),
        navigationOutcomeAvailable: signInNavigationOutcome !== null
      });
    } catch {
      initialSignInDiagnostics = { available: false };
    }
    const initialStopReason = signInCaptureStopReason({
      status: initialSignInDiagnostics.httpStatus ?? null,
      challengeDetected: hasSignInChallenge(initialSignInDiagnostics),
      externalRedirectDenied: requestTrace.crossOriginRedirectsDenied > 0,
      outcomeAvailable: signInNavigationOutcome !== null,
      diagnosticsAvailable: initialSignInDiagnostics.available !== false
    });
    if (initialStopReason) {
      report.authentication.formSelectionResult = 'not_attempted_due_to_sign_in_stop';
      await writeSanitizedStopAndThrow(initialStopReason, initialSignInDiagnostics, 'signInDocumentDiagnostics');
    }

    const formCandidates = await collectVisibleSignInFormCandidates(page);
    const formGate = validateSignInFormCandidates(formCandidates);
    if (!formGate.allow) {
      report.authentication.formSelectionResult = formGate.reason;
      try {
        report.authentication.formSelectionDiagnostics = await inspectSignInFormStructure(page);
        const responseHeaders = signInNavigationResponse?.headers?.() || {};
        report.authentication.signInDocumentDiagnostics = initialSignInDiagnostics;
      } catch {
        report.authentication.formSelectionDiagnostics = { available: false };
        report.authentication.signInDocumentDiagnostics = { available: false };
      }
      await writeReport(report, outputDir);
      throw safeFailure(formGate.reason);
    }

    const loginForm = page.locator('form').nth(formCandidates[0].formIndex);
    if (!(await isPerceptiblyVisible(loginForm))) throw safeFailure('sign_in_form_visibility_changed');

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

    const identityInputs = await visibleLocatorMatches(loginForm.locator(IDENTITY_INPUT_SELECTOR));
    const passwordInputs = await visibleLocatorMatches(loginForm.locator(PASSWORD_INPUT_SELECTOR));
    const submitControls = await visibleLocatorMatches(loginForm.locator(SUBMIT_CONTROL_SELECTOR));
    if (identityInputs.length !== 1 || passwordInputs.length !== 1 || submitControls.length > 1) {
      report.authentication.formSelectionResult = 'ambiguous_sign_in_controls';
      try {
        report.authentication.formSelectionDiagnostics = await inspectSignInFormStructure(page);
      } catch {
        report.authentication.formSelectionDiagnostics = { available: false };
      }
      await writeReport(report, outputDir);
      throw safeFailure('ambiguous_sign_in_controls');
    }
    const identityInput = identityInputs[0];
    const passwordInput = passwordInputs[0];

    // Read the configured secrets only after a valid, visible same-origin POST
    // form and unambiguous identity/password controls have been verified.
    checkEnvironment();
    secrets = [
      process.env.DEMONICSCANS_LOGIN_USER,
      process.env.DEMONICSCANS_LOGIN_PASSWORD
    ];

    report.authentication.attempted = true;
    await identityInput.fill(secrets[0]);
    await passwordInput.fill(secrets[1]);

    if (submitControls.length === 1) {
      await submitControls[0].click({ timeout: 12000 });
    } else {
      await passwordInput.press('Enter');
    }
    await page.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(1200);

    let postSignInDiagnostics;
    try {
      postSignInDiagnostics = await inspectSignInDocumentDiagnostics(page, {
        responseStatus: authPostOutcome?.status ?? null,
        contentType: null,
        finalUrl: page.url(),
        navigationOutcomeAvailable: authPostOutcome !== null
      });
    } catch {
      postSignInDiagnostics = { available: false };
    }
    report.authentication.signInPostOutcome = authPostOutcome
      ? {
          httpStatus: Number.isInteger(authPostOutcome.status) ? authPostOutcome.status : null,
          finalLocationCategory: authPostOutcome.finalLocationCategory,
          externalRedirectDenied: authPostOutcome.externalRedirectDenied === true,
          upstreamFailure: authPostOutcome.upstreamFailure === true
        }
      : { available: false };
    const postStopReason = signInCaptureStopReason({
      status: authPostOutcome?.status ?? null,
      challengeDetected: hasSignInChallenge(postSignInDiagnostics),
      externalRedirectDenied: authPostOutcome?.externalRedirectDenied === true,
      outcomeAvailable: authPostOutcome !== null && requestTrace.signInPostsAllowed === 1,
      diagnosticsAvailable: postSignInDiagnostics.available !== false,
      upstreamFailure: authPostOutcome?.upstreamFailure === true
    });
    if (postStopReason) {
      await writeSanitizedStopAndThrow(postStopReason, postSignInDiagnostics, 'postSignInDocumentDiagnostics');
    }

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
      preAuthLobbyGets: requestTrace.preAuthLobbyGets,
      preAuthSignInRequestsBlocked: requestTrace.preAuthSignInRequestsBlocked,
      preAuthSignInRedirectsBlocked: requestTrace.preAuthSignInRedirectsBlocked,
      preAuthNonLobbyNavigationsBlocked: requestTrace.preAuthNonLobbyNavigationsBlocked,
      signInPostsAllowed: requestTrace.signInPostsAllowed,
      signInPostAllowedAtMostOnce: requestTrace.signInPostsAllowed <= 1,
      signInPostConsumed: authPostConsumed,
      otherWriteMethodsAllowed: requestTrace.otherWriteMethodsAllowed,
      allOtherWritesBlocked: requestTrace.otherWriteMethodsAllowed === 0,
      policyDeniedRequests: requestTrace.policyDenied,
      crossOriginRequestsDenied: requestTrace.crossOriginDenied,
      crossOriginRedirectsDenied: requestTrace.crossOriginRedirectsDenied,
      webSocketConnectionsBlocked,
      pageNonHttpTransportApisDisabled: true,
      mutationOrUnknownEndpointRequestsDenied: requestTrace.mutationOrUnknownDenied,
      redirectsInspected: requestTrace.redirectsInspected,
      redirectsDenied: requestTrace.redirectsDenied,
      blockedRequestCount: blocked.length,
      battlePageRequested: captureBattlePage
    };

    await writeReport(report, outputDir);
    if (!report.authentication.succeeded) throw safeFailure('authenticated_pvp_page_not_reached');
  } finally {
    if (context) await context.close().catch(() => {});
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
