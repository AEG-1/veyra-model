'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { URL, URLSearchParams } = require('node:url');
const { TextEncoder } = require('node:util');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
global.__require = id => require(path.join(root, id));
const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const builder = path.join(root, 'scripts/build-userscript.js');
const outputPath = path.join(root, 'dist/veyra-shadow-controller-r508.user.js');
const manifestPath = outputPath + '.manifest.json';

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

execFileSync(process.execPath, [builder], { cwd: root, stdio: 'pipe' });
const bundle = fs.readFileSync(outputPath, 'utf8');

const metadataEnd = bundle.indexOf('// ==/UserScript==');
assert.ok(bundle.startsWith('// ==UserScript==\n') && metadataEnd > 0,
  'the installable shadow artifact begins with one userscript metadata block');
const metadataBlock = bundle.slice(0, metadataEnd + '// ==/UserScript=='.length);
const metadataLines = metadataBlock.split('\n');
const metadataValues = name => metadataLines
  .filter(line => line.startsWith('// @' + name + ' '))
  .map(line => line.slice(('// @' + name).length).trim());
assert.deepEqual(metadataValues('match'), ['https://demonicscans.org/pvp_battle.php*'],
  'the development userscript is scoped to exactly the supported battle page');
assert.deepEqual(metadataValues('grant'), ['none'],
  'the development userscript requests no privileged userscript APIs');
assert.deepEqual(metadataValues('connect'), ['none'],
  'the development userscript declares no cross-origin host access');
assert.deepEqual(metadataValues('run-at'), ['document-idle']);
assert.equal(metadataValues('name').length, 1);
assert.equal(metadataValues('version').length, 1);
assert.equal(metadataLines.filter(line => line === '// @noframes').length, 1);
assert.equal(metadataLines.filter(line => line === '// ==UserScript==').length, 1);
assert.doesNotMatch(metadataBlock, /^\/\/ @(?:require|resource|include|exclude|downloadURL|updateURL)\b/m,
  'the shadow artifact has no external script, resource, broad include or auto-update source');


const manifestText = fs.readFileSync(manifestPath, 'utf8');
const manifest = JSON.parse(manifestText);
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
assert.equal(manifest.schema, 'veyra.browser_userscript_build_manifest.v1');
assert.equal(manifest.artifactStatus, 'development_shadow_only_not_release');
assert.equal(manifest.userscript.name, 'VEYRA Browser Controller (R508 Development)');
assert.deepEqual(manifest.components, {
  browserDecisionKernel: {
    file: 'dist/veyra-player-decision-kernel-r508.js',
    embedded: true
  },
  browserHost: {
    source: 'ui/src/browser-shadow-host.mjs',
    export: 'createVeyraBrowserShadowHost',
    embedded: true
  },
  statusControlPanel: {
    source: 'ui/src/panel.mjs',
    export: 'mountVeyraStatusPanel',
    embedded: true,
    isolation: 'Shadow DOM'
  },
  unattendedMatchmakingController: {
    source: 'ui/src/unattended_matchmaking_controller.mjs',
    export: 'createUnattendedMatchmakingController',
    embedded: true,
    pageAdapter: 'unavailable_without_approved_matchmaking_contract'
  }
}, 'the installable browser artifact explicitly contains the decision kernel, host, UI panel and typed matchmaking controller');
assert.deepEqual(manifest.build, {
  commitSha: process.env.GITHUB_SHA || null,
  sourceCommitSha: process.env.VEYRA_SOURCE_COMMIT_SHA || process.env.GITHUB_SHA || null,
  ref: process.env.GITHUB_REF || null,
  event: process.env.GITHUB_EVENT_NAME || null
}, 'the manifest identifies the exact tested workflow tree and PR source head');
assert.equal(manifest.userscript.output, 'dist/veyra-shadow-controller-r508.user.js');
assert.equal(manifest.userscript.version, '0.0.0-r508-shadow');
assert.equal(manifest.userscript.bytes, Buffer.byteLength(bundle, 'utf8'));
assert.equal(manifest.userscript.sha256, sha256(Buffer.from(bundle, 'utf8')),
  'the provenance manifest binds the exact installable userscript bytes');
assert.equal(manifest.userscript.match, 'https://demonicscans.org/pvp_battle.php*');
assert.equal(manifest.engine.decisionBundle, 'dist/veyra-player-decision-kernel-r508.js');
assert.equal(manifest.engine.bytes, fs.statSync(path.join(root, manifest.engine.decisionBundle)).size);
assert.equal(manifest.engine.sha256, sha256(fs.readFileSync(path.join(root, manifest.engine.decisionBundle))));
assert.equal(manifest.engine.moduleRegistrySha256,
  sha256(fs.readFileSync(path.join(root, 'build/module-registry.json'))));
assert.equal(manifest.engine.sourceChecksumsSha256,
  sha256(fs.readFileSync(path.join(root, 'SHA256SUMS_SOURCE.txt'))));
assert.deepEqual(manifest.safety, {
  mode: 'shadow_only',
  allowedRequestMethods: ['GET'],
  productionSubmissionEnabled: false,
  modelAccepted: false
});
assert.deepEqual(manifest.sources.map(row => row.path), [
  'package.json',
  'scripts/build-headless-runtime.js',
  'scripts/build-userscript.js',
  'src/userscript/entry.js',
  'ui/src/browser-shadow-host.mjs',
  'ui/src/panel.mjs',
  'ui/src/unattended_matchmaking_controller.mjs',
  '.github/workflows/publish-shadow-userscript.yml'
]);
for (const source of manifest.sources) {
  const bytes = fs.readFileSync(path.join(root, source.path));
  assert.equal(source.bytes, bytes.byteLength, source.path + ' byte count is exact');
  assert.equal(source.sha256, sha256(bytes), source.path + ' source digest is exact');
}

for (const marker of [
  '// ==UserScript==',
  '// @match        https://demonicscans.org/pvp_battle.php*',
  '// @grant        none',
  'VEYRA_DECISION_KERNEL_R508',
  'createVeyraBrowserShadowHost',
  'mountVeyraStatusPanel',
  'createUnattendedMatchmakingController',
  '__VEYRA_MATCHMAKING_CONTROLLER_R508',
  'Enable unattended matchmaking',
  'VEYRA controller status',
  'Start shadow',
  'data-veyra-account-pin',
  'data-veyra-side-pin',
  'Shadow mode is read-only for gameplay actions',
  '__VEYRA_SHADOW_CONTROLLER_R508__',
  'matchmakingAdapter: null'
]) {
  assert.ok(bundle.includes(marker), 'userscript bundle contains ' + marker);
}
assert.match(bundle, /productionSubmissionEnabled:\s*false/);
assert.match(bundle, /modelAccepted:\s*false/);
assert.match(bundle, /@description\s+Bundled browser decision kernel \+ embedded status\/control panel/);
assert.ok(!bundle.includes('GM_xmlhttpRequest'));
assert.ok(!bundle.includes('unsafeWindow'));
assert.ok(!bundle.includes('root.prompt'), 'the installable shadow UI does not invoke native browser prompts');
assert.ok(!bundle.includes('https://outside.example'));
assert.equal(fs.existsSync(path.join(root, 'dist/veyra-player-userscript-r508.js')), false,
  'the shadow build is not the production userscript release artifact');

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.listeners = {};
    this.attrs = {};
    this.disabled = false;
    this.textContent = '';
    this.value = '';
    this.removed = false;
  }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  append(...items) {
    for (const item of items) this.appendChild(item);
  }
  appendChild(item) {
    this.children.push(item);
    item.parentElement = this;
    return item;
  }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  attachShadow() { return this; }
  remove() {
    this.removed = true;
    if (this.parentElement) {
      this.parentElement.children = this.parentElement.children.filter(item => item !== this);
    }
  }
  click() { if (!this.disabled) this.listeners.click?.(); }
}

function testBootstrapFailureVisibility() {
  const entrySource = fs.readFileSync(path.join(root, 'src/userscript/entry.js'), 'utf8');

  function exercise({
    expectedCode, kernel = {}, hostFactory, panelMount,
    schedulersAvailable = true, abortControllerAvailable = true, abortControllerAccessor = false,
    fetchAvailable = true, fetchAccessor = false,
    reflectApplyAvailable = true, reflectApplyAccessor = false
  }) {
    const body = new Element('body');
    const doc = { body, createElement: tag => new Element(tag) };
    let requests = 0;
    let stopCalls = 0;
    let abortControllerGetterCalls = 0;
    let fetchGetterCalls = 0;
    let reflectApplyGetterCalls = 0;
    const sandbox = {
      document: doc,
      location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
      URL,
      URLSearchParams,
      Reflect: { apply: Reflect.apply },
      Date,
      AbortController: TestAbortController,
      performance: { now: () => 1000 },
      setTimeout: () => 1,
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
      fetch: () => { requests += 1; throw new Error('unexpected bootstrap network request'); }
    };
    if (!reflectApplyAvailable) sandbox.Reflect = {};
    if (reflectApplyAccessor) {
      Object.defineProperty(sandbox.Reflect, 'apply', {
        configurable: true,
        get() {
          reflectApplyGetterCalls += 1;
          throw new Error('Reflect.apply accessor must not execute during bootstrap');
        }
      });
    }
    if (!abortControllerAvailable) delete sandbox.AbortController;
    if (!fetchAvailable) delete sandbox.fetch;
    if (fetchAccessor) {
      Object.defineProperty(sandbox, 'fetch', {
        configurable: true,
        get() {
          fetchGetterCalls += 1;
          throw new Error('fetch accessor must not execute during bootstrap');
        }
      });
    }
    if (abortControllerAccessor) {
      Object.defineProperty(sandbox, 'AbortController', {
        configurable: true,
        get() {
          abortControllerGetterCalls += 1;
          throw new Error('AbortController accessor must not execute during bootstrap');
        }
      });
    }
    if (!schedulersAvailable) delete sandbox.setInterval;
    const context = vm.createContext(sandbox);
    context.VEYRA_DECISION_KERNEL_R508 = kernel;
    context.__VEYRA_BROWSER_SHADOW_HOST_R508 = expectedCode === 'VEYRA_BOOTSTRAP_HOST_UNAVAILABLE'
      ? null : {
        createVeyraBrowserShadowHost: hostFactory || (() => ({ stop() { stopCalls += 1; } }))
      };
    context.__VEYRA_STATUS_PANEL_R508 = expectedCode === 'VEYRA_BOOTSTRAP_PANEL_UNAVAILABLE'
      ? null : {
        mountVeyraStatusPanel: panelMount || (() => ({ refresh() {}, destroy() {} }))
      };
    context.__VEYRA_MATCHMAKING_CONTROLLER_R508 =
      expectedCode === 'VEYRA_BOOTSTRAP_MATCHMAKING_CONTROLLER_UNAVAILABLE'
        ? null : {
          createUnattendedMatchmakingController: () => ({
            start() { return false; },
            stop() { return false; },
            getStatus() {
              return { status: 'adapter_unavailable', adapterAvailable: false, enabled: false };
            }
          })
        };

    vm.runInContext(entrySource, context, { timeout: 5000 });
    assert.equal(body.children.length, 1, 'a failed userscript bootstrap keeps one visible fallback');
    const mountRoot = body.children[0];
    assert.equal(mountRoot.attrs['data-veyra-bootstrap-status'], expectedCode);
    const status = mountRoot.children[0];
    assert.equal(status.attrs.role, 'alert');
    assert.equal(status.attrs['aria-label'], 'VEYRA initialization status');
    assert.equal(status.children[0].textContent, 'VEYRA could not initialize');
    assert.equal(status.children[2].textContent, expectedCode);
    const visibleText = status.children.map(child => child.textContent).join(' ');
    assert.match(visibleText, /No game action was taken/);
    assert.equal(visibleText.includes('PRIVATE_ACCOUNT_VALUE'), false,
      'bootstrap diagnostics never expose raw initialization exceptions or account values');

    const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
    assert.ok(installed, 'a fallback exposes a minimal status/teardown handle');
    assert.equal(installed.getStatus().status, 'bootstrap_error');
    assert.equal(installed.getStatus().bootstrapErrorCode, expectedCode);
    assert.equal(installed.getStatus().productionSubmissionEnabled, false);
    assert.equal(installed.getStatus().modelAccepted, false);
    assert.equal(installed.getStatus().requestSent, false);
    assert.equal(installed.refresh(), false);
    assert.equal(requests, 0, 'bootstrap failure cannot initiate network activity');

    vm.runInContext(entrySource, context, { timeout: 5000 });
    assert.equal(body.children.length, 1, 'a repeated injection cannot duplicate the fallback');
    assert.equal(installed.destroy(), true);
    assert.equal(body.children.length, 0, 'fallback teardown removes its static status surface');
    assert.equal(installed.destroy(), false, 'fallback teardown is idempotent');
    assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
      'fallback teardown releases the duplicate-install guard');
    return { stopCalls, abortControllerGetterCalls, fetchGetterCalls, reflectApplyGetterCalls };
  }

  exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_KERNEL_UNAVAILABLE',
    kernel: null
  });
  exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_SCHEDULERS_UNAVAILABLE',
    schedulersAvailable: false
  });
  exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_FETCH_UNAVAILABLE',
    fetchAvailable: false
  });
  exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_REFLECT_APPLY_UNAVAILABLE',
    reflectApplyAvailable: false
  });
  const reflectApplyAccessorFailure = exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_REFLECT_APPLY_UNAVAILABLE',
    reflectApplyAccessor: true
  });
  assert.equal(reflectApplyAccessorFailure.reflectApplyGetterCalls, 0,
    'the Reflect.apply accessor is rejected from its descriptor without invoking the getter');
  const fetchAccessorFailure = exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_FETCH_UNAVAILABLE',
    fetchAccessor: true
  });
  assert.equal(fetchAccessorFailure.fetchGetterCalls, 0,
    'the fetch accessor is rejected from its descriptor without invoking the getter');
  exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_ABORT_CONTROLLER_UNAVAILABLE',
    abortControllerAvailable: false
  });
  const abortControllerAccessorFailure = exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_ABORT_CONTROLLER_UNAVAILABLE',
    abortControllerAccessor: true
  });
  assert.equal(abortControllerAccessorFailure.abortControllerGetterCalls, 0,
    'the AbortController accessor is rejected from its descriptor without invoking the getter');
  exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_HOST_UNAVAILABLE',
    hostFactory: null
  });
  exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_PANEL_UNAVAILABLE',
    panelMount: null
  });
  exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_MATCHMAKING_CONTROLLER_UNAVAILABLE'
  });
  const hostFailure = exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_INITIALIZATION_FAILED',
    hostFactory() { throw new Error('PRIVATE_ACCOUNT_VALUE initialization failure'); }
  });
  assert.equal(hostFailure.stopCalls, 0,
    'a host that throws before returning cannot be stopped as though it had started');

  const panelFailure = exercise({
    expectedCode: 'VEYRA_BOOTSTRAP_INITIALIZATION_FAILED',
    panelMount() { throw new Error('PRIVATE_ACCOUNT_VALUE panel failure'); }
  });
  assert.equal(panelFailure.stopCalls, 1,
    'a host created before panel failure is stopped before the fallback is shown');
}

function testUnavailableMonotonicClock() {
  const entrySource = fs.readFileSync(path.join(root, 'src/userscript/entry.js'), 'utf8');
  const body = new Element('body');
  const doc = { body, createElement: tag => new Element(tag) };
  let capturedNowImpl = null;
  let wallClockCalls = 0;
  let hostStopCalls = 0;
  const context = vm.createContext({
    document: doc,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    Reflect: { apply: Reflect.apply },
    Date: { now() { wallClockCalls += 1; return 9000; } },
    performance: undefined,
    AbortController: TestAbortController,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    fetch: async () => { throw new Error('clock-unavailable bootstrap must not fetch before Start'); }
  });
  context.VEYRA_DECISION_KERNEL_R508 = {};
  context.__VEYRA_BROWSER_SHADOW_HOST_R508 = {
    createVeyraBrowserShadowHost(options) {
      capturedNowImpl = options.nowImpl;
      return {
        getStatus: () => ({
          shadowAvailable: true,
          productionSubmissionEnabled: false,
          modelAccepted: false,
          requestSent: false
        }),
        stop() { hostStopCalls += 1; },
        startShadow() { return false; },
        startUnattendedMatchmaking() { return false; },
        stopUnattendedMatchmaking() { return false; },
        tickNow() { return false; }
      };
    }
  };
  context.__VEYRA_STATUS_PANEL_R508 = {
    mountVeyraStatusPanel() { return { refresh() {}, destroy() {} }; }
  };
  context.__VEYRA_MATCHMAKING_CONTROLLER_R508 = {
    createUnattendedMatchmakingController() {
      return {
        start() { return false; },
        stop() { return false; },
        getStatus() { return { status: 'adapter_unavailable', adapterAvailable: false, enabled: false }; }
      };
    }
  };

  vm.runInContext(entrySource, context, { timeout: 5000 });
  assert.equal(body.children.length, 1,
    'a missing monotonic clock does not block the read-only panel from mounting');
  assert.equal(typeof capturedNowImpl, 'function',
    'the browser host always receives a clock callback with an explicit unavailable state');
  assert.equal(capturedNowImpl(), null,
    'the userscript reports freshness unavailable instead of substituting wall-clock time');
  assert.equal(wallClockCalls, 0,
    'Date.now is never consulted as a freshness source');
  assert.ok(context.__VEYRA_SHADOW_CONTROLLER_R508__,
    'the mounted read-only panel retains its normal teardown handle');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__.destroy(), true);
  assert.equal(hostStopCalls, 1);
  assert.equal(body.children.length, 0);
}

function makeBattlePayload({
  meUserId = 'another-account',
  omitMeUserId = false,
  turnUserId = meUserId,
  turnRosterUserId = turnUserId,
  turnSide = 'ally',
  duplicateTurnKey = false,
  duplicateTurnKeyAcrossSides = false,
  teamMode = false,
  viewerClass = 'Paladin',
  advancedResourceName = 'Oath',
  currentResource = 0,
  skillRows = null
} = {}) {
  const playersPerSide = teamMode ? 5 : 1;
  const teams = {};
  for (const side of ['ally', 'enemy']) {
    const players = {};
    for (let slot = 1; slot <= playersPerSide; slot += 1) {
      const viewerActor = side === 'ally' && slot === 1;
      players[String(slot)] = {
        key: side + ':' + slot,
        ...(side === turnSide && slot === 1 ? { user_id: turnRosterUserId } : {}),
        alive: true,
        hp: 100,
        hp_max: 100,
        shield: 0,
        role: viewerActor ? viewerClass : 'Warrior',
        tokens: 10,
        ...(viewerActor ? {
          advanced_class_name: viewerClass,
          tokens_max: 20,
          advanced_resource: currentResource,
          advanced_resource_max: 100,
          advanced_resource_name: advancedResourceName
        } : {})
      };
    }
    if (duplicateTurnKey && side === turnSide) {
      players.duplicate_turn_key = { ...players['1'] };
    }
    if (duplicateTurnKeyAcrossSides && side !== turnSide) {
      players.duplicate_turn_key = { key: turnSide + ':1' };
    }
    teams[side] = { players_by_num: players };
  }

  // The default solo/team cases preserve their original Paladin fixtures.
  // Optional rows let the installed-userscript matrix exercise a common
  // evidence-backed skill or a supported sibling plus an unresolved family.
  const skillName = teamMode ? 'Ironclad Strike' : 'Judgment Bash';
  const skillCost = teamMode ? 6 : 5;
  const currentSkillRows = Array.isArray(skillRows) ? skillRows : [{
    id: 'live-skill-0', name: skillName, target: 'enemy', cost: skillCost,
    resource_cost: 0, requires_full_resource: 0
  }];
  return {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      ...(omitMeUserId ? {} : { user_id: meUserId }),
      in_match: true,
      alive: true,
      tokens: 10,
      advanced_resource: currentResource,
      advanced_resource_max: 100,
      advanced_resource_name: advancedResourceName,
      skills: currentSkillRows
    },
    turn: { user_id: turnUserId, side: turnSide, key: turnSide + ':1' },
    teams,
    last_log_id: 0,
    new_logs: []
  };
}

async function runScenario({
  meUserId, omitMeUserId = false, turnUserId, turnRosterUserId = turnUserId, turnSide, duplicateTurnKey = false,
  duplicateTurnKeyAcrossSides = false, pinAccountId, pinSide,
  teamMode = false,
  viewerClass = 'Paladin',
  advancedResourceName = 'Oath',
  currentResource = 0,
  skillRows = null,
  expectedStatus = 'not_ready',
  expectedEligibilityReason = null,
  expectedErrorCode = 'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
  seedSyntheticProfile = true,
  asyncLifecycle = null,
  stateReadFailures = 0,
  httpStatusFailures = []
}) {
  const body = new Element('body');
  const doc = { body, createElement: tag => new Element(tag) };
  const location = { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' };
  const fetchCalls = [];
  const prompts = [];
  const engineModes = [];
  const engineInputBuildCalls = [];
  const enginePageUserIdTypes = [];
  const engineActorClasses = [];
  const engineActorResources = [];
  // Test-only: retain a bounded own-data code from the canonical Native provider
  // before the browser host deliberately sanitizes unknown runtime failures.
  const nativeProviderFailureCodes = [];
  const responsePayload = makeBattlePayload({
    meUserId, omitMeUserId, turnUserId, turnRosterUserId, turnSide, duplicateTurnKey,
    duplicateTurnKeyAcrossSides, teamMode,
    viewerClass, advancedResourceName, currentResource, skillRows
  });
  let timerSequence = 0;
  const pendingFetchResolutions = [];
  const pendingEngineInputResolutions = [];
  const timeoutAbortSignals = [];
  let timeoutAbortEvents = 0;
  const timers = new Map();
  const intervals = new Map();
  let rejectedStateReads = 0;
  const failedHttpResponses = [];
  let failedHttpResponseBodyReads = 0;
  let capturedBoundaryTransport = null;
  const capturedBoundaryBaseTransports = [];
  let releaseSubmitBoundary = null;
  let signalSubmitBoundaryReached = null;
  const submitBoundaryGate = new Promise(resolve => {
    releaseSubmitBoundary = resolve;
  });
  const submitBoundaryReached = new Promise(resolve => {
    signalSubmitBoundaryReached = resolve;
  });
  const context = vm.createContext({
    document: doc,
    location,
    __veyraStateFixtureJson: JSON.stringify(responsePayload),
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    TextEncoder,
    AbortController: TestAbortController,
    performance: { now: () => 1000 },
    fetch: (url, options = {}) => {
      fetchCalls.push({ url: String(url), options: { ...options } });
      const response = {
        ok: true,
        status: 200,
        redirected: false,
        type: 'basic',
        url: String(url),
        json: async () => vm.runInContext('JSON.parse(__veyraStateFixtureJson)', context)
      };
      if (asyncLifecycle === 'stop_restart_get' || asyncLifecycle === 'navigate_during_get') {
        return new Promise(resolve => pendingFetchResolutions.push(() => resolve(response)));
      }
      if ((asyncLifecycle === 'timeout_abort_retry' || asyncLifecycle === 'timeout_abort_after_stop')
          && timeoutAbortSignals.length === 0) {
        const signal = options.signal;
        timeoutAbortSignals.push(signal);
        return new Promise((resolve, reject) => {
          const rejectAbortedFetch = () => {
            timeoutAbortEvents += 1;
            const error = new Error('synthetic fetch observed the R245 AbortSignal');
            error.name = 'AbortError';
            reject(error);
          };
          if (!signal || typeof signal.addEventListener !== 'function') {
            reject(new Error('R245 state GET did not receive an AbortSignal'));
          } else if (signal.aborted) {
            rejectAbortedFetch();
          } else {
            signal.addEventListener('abort', rejectAbortedFetch, { once: true });
          }
        });
      }
      if (asyncLifecycle === 'retry_backoff' && rejectedStateReads < stateReadFailures) {
        rejectedStateReads += 1;
        if (httpStatusFailures.includes(rejectedStateReads)) {
          const failedResponse = {
            ...response,
            ok: false,
            status: 503,
            json: async () => {
              failedHttpResponseBodyReads += 1;
              return { ok: false, error: 'synthetic private server response detail' };
            }
          };
          failedHttpResponses.push({
            status: failedResponse.status,
            url: String(url),
            method: options.method || 'GET'
          });
          return Promise.resolve(failedResponse);
        }
        throw new Error('synthetic temporary same-origin state-read failure');
      }
      return Promise.resolve(response);
    },
    prompt: message => {
      prompts.push(String(message));
      throw new Error('native browser prompts are not part of the VEYRA Start flow');
    },
    setTimeout: (callback, delayMs) => {
      const id = ++timerSequence;
      timers.set(id, { callback, delayMs });
      return id;
    },
    clearTimeout: id => timers.delete(id),
    setInterval: callback => {
      const id = ++timerSequence;
      intervals.set(id, callback);
      return id;
    },
    clearInterval: id => intervals.delete(id)
  });

  // The browser's structuredClone creates values in the page realm. Node's
  // host-realm function would leak foreign object prototypes into the kernel.
  vm.runInContext(`
    globalThis.structuredClone = value => {
      const clone = input => {
        if (input === null || typeof input !== 'object') return input;
        if (Array.isArray(input)) return input.map(clone);
        const output = {};
        for (const key of Object.keys(input)) output[key] = clone(input[key]);
        return output;
      };
      return clone(value);
    };
  `, context);

  // The R244 bridge must not invent Engine-only model state from the page.
  // Only the positive controlled synthetic fixture gets the explicit profile
  // values below. The profileless regression uses the canonical API unchanged.
  const hostApiStart = bundle.indexOf('var hostApi = ');
  const wrappersStart = bundle.lastIndexOf('(function(root) {', hostApiStart);
  assert.ok(hostApiStart > 0 && wrappersStart > 0,
    'the generated userscript keeps the decision kernel separate from its host wrapper');
  const installSyntheticProfileAdapter = () => {
    const canonicalEngineApi = context.VEYRA_DECISION_KERNEL_R508;
    assert.ok(canonicalEngineApi, 'the canonical browser decision kernel is loaded');
    if (!seedSyntheticProfile) return canonicalEngineApi;

    const syntheticEngineApi = Object.create(canonicalEngineApi);
    const canonicalNativeProviderFactory =
      canonicalEngineApi.createCurrentViewerNativeLegalActionProvider.bind(canonicalEngineApi);
    Object.defineProperty(syntheticEngineApi, 'createCurrentViewerNativeLegalActionProvider', {
      value: (...args) => {
        const provider = canonicalNativeProviderFactory(...args);
        return new Proxy(provider, {
          apply(target, thisArg, callArgs) {
            try {
              return Reflect.apply(target, thisArg, callArgs);
            } catch (error) {
              let code = 'uninspectable_thrown_value';
              try {
                const descriptor = Object.getOwnPropertyDescriptor(error, 'code');
                if (descriptor && Object.hasOwn(descriptor, 'value')
                    && typeof descriptor.value === 'string'
                    && /^[A-Z][A-Z0-9_]{0,95}$/.test(descriptor.value)) {
                  code = descriptor.value;
                }
              } catch (_) {}
              nativeProviderFailureCodes.push(code);
              throw error;
            }
          }
        });
      }
    });
    Object.defineProperty(syntheticEngineApi, 'buildGameClientNativeEngineInput', {
      value: options => {
        // Count before delegating so a callback that throws immediately
        // cannot make engineModes.length appear untouched.
        engineInputBuildCalls.push(true);
        const input = canonicalEngineApi.buildGameClientNativeEngineInput(options);
        engineModes.push(input.context?.mode ?? null);
        enginePageUserIdTypes.push(typeof options.pageUserId);
        const actor = input.roster.find(unit => String(unit.id) === String(input.actorId));
        engineActorClasses.push(actor?.class ?? null);
        engineActorResources.push(actor?.resource ?? null);
        const builtInput = {
          ...input,
          roster: input.roster.map(unit => {
            // Explicit synthetic combat-profile/mechanic inputs for the
            // positive controlled fixture only; these are not R244 source claims.
            const sourceFieldStates = { ...(unit.sourceFieldStates || {}) };
            for (const field of [
              'chaosMarks', 'stunTurns', 'burnTurns',
              'burnDamagePenaltyActive', 'burnActionPending'
            ]) delete sourceFieldStates[field];
            return {
              ...unit,
              sourceFieldStates,
              chaosMarks: 0,
              stunTurns: 0,
              burnTurns: 0,
              burnDamagePenaltyActive: false,
              burnActionPending: false,
              // Preserve the controlled actor's same-response R244 resource;
              // only non-viewer synthetic combatants receive a test default.
              resource: String(unit.id) === String(input.actorId) ? unit.resource : 0,
              tokensMax: 20,
              attackCore: 50,
              attackEquipment: 0,
              petAttackContribution: 0,
              defenseCore: 10,
              defenseEquipment: 0,
              petDefenseContribution: 0,
              petDefenseRaw: 0,
              critMultiplier: 1.5
            };
          })
        };
        assert.equal(Object.getPrototypeOf(builtInput.roster[0]), Object.prototype,
          'the host-side test adapter creates an ordinary record in its own JavaScript realm');
        assert.notEqual(Object.getPrototypeOf(builtInput.roster[0]),
          vm.runInContext('Object.prototype', context),
          'the embedded kernel must accept a plain host-realm record across the isolated adapter boundary');
        assert.equal(builtInput.roster.every(unit =>
          ['chaosMarks', 'stunTurns', 'burnTurns',
            'burnDamagePenaltyActive', 'burnActionPending']
            .every(field => !Object.hasOwn(unit.sourceFieldStates || {}, field))), true,
        'synthetic mechanic values are not admitted as R244 source knownness');
        if (asyncLifecycle === 'stop_restart_engine_input' || asyncLifecycle === 'navigate_during_engine_input') {
          return new Promise(resolve => pendingEngineInputResolutions.push(() => resolve(builtInput)));
        }
        return builtInput;
      }
    });
    if (asyncLifecycle === 'stop_during_submit_boundary'
        || asyncLifecycle === 'navigate_during_submit_boundary'
        || asyncLifecycle === 'stop_restart_submit_boundary') {
      const realTransportFactory = canonicalEngineApi.createGameClientActionTransport
        .bind(canonicalEngineApi);
      const realAutoPlayerFactory = canonicalEngineApi.createGameClientAutoPlayer
        .bind(canonicalEngineApi);
      Object.defineProperty(syntheticEngineApi, 'createGameClientActionTransport', {
        value: options => {
          const baseTransport = realTransportFactory(options);
          capturedBoundaryBaseTransports.push(baseTransport);
          const transport = Object.create(baseTransport);
          Object.defineProperty(transport, 'submit', {
            value: async () => {
              signalSubmitBoundaryReached();
              await submitBoundaryGate;
              return options.fetchImpl(
                'https://demonicscans.org/pvp_battle_state.php?match_id=7001&since_log_id=0&fresh=1',
                { method: 'GET' }
              );
            }
          });
          return transport;
        }
      });
      Object.defineProperty(syntheticEngineApi, 'createGameClientAutoPlayer', {
        value: options => {
          capturedBoundaryTransport = options.transport;
          return realAutoPlayerFactory(options);
        }
      });
    }
    Object.defineProperty(context, 'VEYRA_DECISION_KERNEL_R508', {
      value: syntheticEngineApi, configurable: true, enumerable: true, writable: false
    });
    return syntheticEngineApi;
  };

  vm.runInContext(bundle.slice(0, wrappersStart), context, { timeout: 20000 });
  const initialCanonicalEngineApi = context.VEYRA_DECISION_KERNEL_R508;
  assert.ok(initialCanonicalEngineApi, 'the initial complete artifact load exposes its canonical kernel');
  const initialEngineApi = installSyntheticProfileAdapter();

  // Execute only the generated host wrapper and userscript entry. Only the
  // positive fixture receives a test-only profile override; profileless runs
  // exercise the canonical R244 output unchanged. No production source/build changes.
  vm.runInContext(bundle.slice(wrappersStart), context, { timeout: 20000 });
  assert.equal(body.children.length, 1, 'the userscript mounts one isolated panel');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed, 'the bootstrap installs a teardown/status handle');
  assert.equal(installed.getStatus().shadowAvailable, true);
  assert.deepEqual({ ...installed.getStatus().matchmaking }, {
    status: 'adapter_unavailable',
    adapterAvailable: false,
    enabled: false,
    queueState: 'not_observed',
    pendingOperation: null,
    requestOutcome: 'not_sent',
    lastErrorCode: null
  }, 'the shipped userscript keeps matchmaking disabled without an approved page adapter');
  assert.equal(installed.startUnattendedMatchmaking(), false,
    'the real page entry cannot start matchmaking without an approved adapter');
  assert.equal(installed.getStatus().productionSubmissionEnabled, false);
  assert.equal(installed.getStatus().modelAccepted, false);
  assert.equal(fetchCalls.length, 0, 'no network request occurs before the explicit Start shadow action');
  assert.equal(prompts.length, 0, 'account identity and side are not read before explicit start');

  // A second execution must not mount a duplicate panel or start another host.
  vm.runInContext(bundle.slice(wrappersStart), context, { timeout: 20000 });
  assert.equal(body.children.length, 1, 'duplicate injection cannot mount a second panel');
  assert.equal(fetchCalls.length, 0, 'duplicate injection has no network side effect');

  const panelHost = body.children[0].children[0];
  const pinControls = panelHost.children[2];
  const accountInput = pinControls.children[0].children[0];
  const sideSelect = pinControls.children[1].children[0];
  const controls = panelHost.children[4];
  const startShadow = controls.children.find(button => button.textContent === 'Start shadow');
  const productionStart = controls.children.find(button => button.textContent === 'Start');
  const stopButton = controls.children.find(button => button.textContent === 'Stop');
  assert.ok(startShadow && productionStart && stopButton);
  assert.equal(productionStart.disabled, true, 'production Start remains disabled');
  assert.equal(startShadow.disabled, true, 'shadow Start requires an explicit account and side pin');
  assert.equal(stopButton.disabled, false, 'Stop remains available before a shadow session starts');
  accountInput.value = String(pinAccountId ?? '');
  sideSelect.value = String(pinSide ?? '');
  installed.refresh();
  assert.equal(startShadow.disabled, false, 'valid in-panel pins enable shadow Start');
  startShadow.click();
  assert.equal(stopButton.disabled, false, 'Stop remains available while the shadow session is running');

  if (asyncLifecycle) {
    const waitFor = async (predicate, message) => {
      for (let attempt = 0; attempt < 50 && !predicate(); attempt += 1) {
        await new Promise(resolve => setImmediate(resolve));
      }
      assert.ok(predicate(), message);
    };
    const flushContinuations = async () => {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        await new Promise(resolve => setImmediate(resolve));
      }
    };
    const stopAndRestart = () => {
      stopButton.click();
      assert.equal(installed.getStatus().shadowRunning, false,
        'Stop invalidates the old session before its deferred continuation resolves');
      accountInput.value = String(pinAccountId ?? '');
      sideSelect.value = String(pinSide ?? '');
      installed.refresh();
      assert.equal(startShadow.disabled, false, 'the same explicit pins can start a new shadow generation');
      startShadow.click();
      assert.equal(installed.getStatus().shadowRunning, true,
        'the replacement shadow session has its own active generation');
    };

    if (asyncLifecycle === 'stop_during_submit_boundary'
        || asyncLifecycle === 'navigate_during_submit_boundary'
        || asyncLifecycle === 'stop_restart_submit_boundary') {
      const navigationDuringSubmit = asyncLifecycle === 'navigate_during_submit_boundary';
      const restartDuringSubmit = asyncLifecycle === 'stop_restart_submit_boundary';
      await waitFor(() => installed.getStatus().lastResult?.status === 'shadow_only',
        'the existing installed-userscript scenario must complete its ordinary GET-only shadow assessment');
      assert.ok(capturedBoundaryTransport,
        'the maintained Engine poller receives the host-owned wrapped transport');
      const stateReadCountBeforeSubmit = fetchCalls.length;
      const resultBeforeSubmit = installed.getStatus().lastResult;
      const oldTransport = capturedBoundaryTransport;
      const oldBaseTransport = capturedBoundaryBaseTransports[0];
      assert.ok(oldBaseTransport && oldBaseTransport.killSwitch,
        'the first real R245 transport and its kill switch are captured');
      const pendingSubmit = oldTransport.submit();
      await submitBoundaryReached;
      assert.equal(fetchCalls.length, stateReadCountBeforeSubmit,
        'the simulated async submit gap has not reached the injected fetch seam');
      if (navigationDuringSubmit) {
        location.href = 'https://demonicscans.org/pvp_battle.php?match_id=7002';
        releaseSubmitBoundary();
        await assert.rejects(pendingSubmit, error => {
          assert.equal(error.code, 'VEYRA_BROWSER_RUN_STOPPED',
            'the host page-context guard rejects the stale submit continuation');
          return true;
        });
        await waitFor(() => installed.getStatus().lastError?.code === 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
          'navigation during the submit gap publishes only the fixed page-context diagnostic');
      } else if (restartDuringSubmit) {
        stopAndRestart();
        const replacementTransport = capturedBoundaryTransport;
        const replacementBaseTransport = capturedBoundaryBaseTransports[1];
        assert.ok(replacementTransport && replacementBaseTransport,
          'the replacement generation constructs a fresh host transport');
        assert.notEqual(replacementTransport, oldTransport,
          'the new shadow generation does not reuse the stopped host transport');
        assert.notEqual(replacementBaseTransport, oldBaseTransport,
          'the new shadow generation owns a distinct R245 transport');
        assert.equal(oldBaseTransport.killSwitch.snapshot().engaged, true,
          'Stop leaves the old generation transport kill switch engaged');
        assert.equal(installed.getStatus().shadowRunning, true,
          'the replacement generation is active while the old submit remains suspended');
        assert.equal(installed.getStatus().lastResult, null,
          'the replacement generation clears the previous generation assessment');
        assert.equal(fetchCalls.length, stateReadCountBeforeSubmit + 1,
          'the replacement generation performs exactly one independent state GET');
        await waitFor(() => installed.getStatus().lastResult?.status === 'shadow_only'
          || installed.getStatus().lastError,
        'the replacement generation completes its own state assessment');
        assert.equal(installed.getStatus().lastError, null,
          'the replacement generation completes without inheriting the old submit error');
        releaseSubmitBoundary();
        await assert.rejects(pendingSubmit, error => {
          assert.equal(error.code, 'VEYRA_BROWSER_RUN_STOPPED',
            'the old generation submit is rejected after the replacement generation is already running');
          return true;
        });
        assert.equal(fetchCalls.length, stateReadCountBeforeSubmit + 1,
          'the stale old continuation cannot reach its GET sentinel after restart');
        assert.equal(oldBaseTransport.killSwitch.snapshot().engaged, true);
        assert.equal(replacementBaseTransport.killSwitch.snapshot().engaged, true,
          'the replacement R245 transport remains independently fail-closed');
        assert.equal(installed.getStatus().shadowRunning, true,
          'the old continuation cannot stop the replacement shadow generation');
        assert.equal(installed.getStatus().lastError, null,
          'the old continuation cannot publish an error into the replacement generation');
        assert.equal(installed.getStatus().lastResult?.status, 'shadow_only',
          'the replacement generation keeps its own completed assessment');
      } else {
        stopButton.click();
        assert.equal(installed.getStatus().shadowRunning, false,
          'the real installed panel Stop control invalidates the session during the submit gap');
        assert.equal(installed.getStatus().killSwitchEngaged, true,
          'the real R245 kill switch is engaged before the delayed continuation resumes');
        releaseSubmitBoundary();
        await assert.rejects(pendingSubmit, error => {
          assert.equal(error.code, 'VEYRA_BROWSER_RUN_STOPPED',
            'the host session-generation guard rejects the stale submit continuation');
          return true;
        });
      }
      if (!restartDuringSubmit) {
        assert.equal(installed.getStatus().shadowRunning, false,
          'Stop or navigation invalidates the live session before the async continuation settles');
        assert.equal(installed.getStatus().killSwitchEngaged, true,
          'Stop or navigation engages and retains the real R245 transport kill switch');
        assert.equal(fetchCalls.length, stateReadCountBeforeSubmit,
          'the resumed continuation cannot reach even the same-origin GET sentinel');
        assert.equal(installed.getStatus().requestSent, false,
          'the invalidated continuation reports no action request sent');
      } else {
        assert.equal(installed.getStatus().requestSent, false,
          'the replacement generation still reports no action request sent');
      }
      if (navigationDuringSubmit) {
        assert.equal(installed.getStatus().lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
        assert.deepEqual(Object.keys(installed.getStatus().lastError || {}).sort(), ['code'],
          'navigation diagnostics disclose no page URL, match or account values');
        assert.deepEqual(installed.getStatus().lastResult, resultBeforeSubmit,
          'navigation during the submit gap cannot replace the prior assessment with a stale continuation result');
      }
    } else if (asyncLifecycle === 'stop_restart_get') {
      await waitFor(() => pendingFetchResolutions.length === 1,
        'the first session must have an unresolved state GET before Stop');
      assert.equal(fetchCalls.length, 1);
      const stoppedRequestSignal = fetchCalls[0].options.signal;
      assert.ok(stoppedRequestSignal && typeof stoppedRequestSignal.aborted === 'boolean',
        'the installed userscript forwards an AbortSignal to the actual state GET');
      assert.equal(stoppedRequestSignal.aborted, false);
      stopAndRestart();
      assert.equal(stoppedRequestSignal.aborted, true,
        'Stop through the installed panel aborts the underlying same-origin state GET');
      assert.equal(stoppedRequestSignal.reason?.code, 'GAME_CLIENT_ACTION_REQUEST_ABORTED');
      await waitFor(() => pendingFetchResolutions.length === 2,
        'the replacement session must issue its own state GET even though the old fetch ignores abort');
      assert.equal(fetchCalls.length, 2,
        'the restarted session has exactly one independent state read');
      const restartedRequestSignal = fetchCalls[1].options.signal;
      assert.notEqual(restartedRequestSignal, stoppedRequestSignal,
        'the installed replacement session must use a fresh request signal');
      assert.equal(restartedRequestSignal.aborted, false);

      pendingFetchResolutions[0]();
      await flushContinuations();
      assert.equal(installed.getStatus().shadowRunning, true,
        'a stale GET completion cannot stop the replacement session');
      assert.equal(installed.getStatus().lastResult, null,
        'a state response from the stopped generation cannot produce a decision after restart');
      assert.equal(installed.getStatus().lastError, null,
        'caller-requested Stop does not surface as a runtime error after the stale GET settles');
      assert.equal(installed.getStatus().stateReadReconnectAttempts, 0,
        'Stop cancellation is not counted as a failed reconnect attempt');
      assert.equal(installed.getStatus().stateReadNextRetryDelayMs, null,
        'Stop cancellation does not schedule reconnect backoff');
      assert.equal(fetchCalls.length, 2,
        'a stale GET completion cannot schedule another poll in the replacement generation');

      pendingFetchResolutions[1]();
    } else if (asyncLifecycle === 'stop_restart_engine_input') {
      await waitFor(() => pendingEngineInputResolutions.length === 1,
        'the first session must have a deferred Engine-input continuation before Stop');
      assert.equal(fetchCalls.length, 1,
        'the first Engine-input continuation follows its single completed state GET');
      stopAndRestart();
      await waitFor(() => pendingEngineInputResolutions.length === 2,
        'the replacement session must reach its own deferred Engine-input continuation');
      assert.equal(fetchCalls.length, 2,
        'the replacement Engine-input continuation has its own state read');

      pendingEngineInputResolutions[0]();
      await flushContinuations();
      assert.equal(installed.getStatus().shadowRunning, true,
        'a stale Engine-input continuation cannot stop the replacement session');
      assert.equal(installed.getStatus().lastResult, null,
        'a builder result from the stopped generation cannot become a decision after restart');
      assert.equal(installed.getStatus().lastError, null,
        'caller-requested Stop does not surface as a runtime error after the stale builder settles');

      pendingEngineInputResolutions[1]();
    } else if (asyncLifecycle === 'retry_backoff') {
      assert.ok(Number.isSafeInteger(stateReadFailures) && stateReadFailures >= 2,
        'the installed reconnect fixture requires at least two deterministic GET failures');
      const retryState = () => installed.getStatus();
      await waitFor(() => retryState().stateReadReconnectAttempts === 1
          && retryState().stateReadNextRetryDelayMs === 650
          && retryState().lastError?.code === 'VEYRA_BROWSER_STATE_RESPONSE_UNVERIFIABLE',
      'an HTTP 503 response from the installed-userscript state GET becomes a fixed state-fetch failure with the configured 650ms retry delay');
      assert.equal(fetchCalls.length, 1,
        'the first retry delay follows exactly one failed same-origin state GET');
      assert.deepEqual(failedHttpResponses, [{
        status: 503,
        url: 'https://demonicscans.org/pvp_battle_state.php?match_id=7001&since_log_id=0&fresh=1',
        method: 'GET'
      }], 'the installed host receives the synthetic HTTP 503 on its same-origin state-read endpoint');
      assert.equal(failedHttpResponseBodyReads, 0,
        'the non-OK HTTP response body is never parsed or exposed to diagnostics');
      assert.equal(retryState().lastResult, null,
        'an HTTP failure never reaches candidate evaluation');

      const fireRetry = async (currentDelayMs, expectedAttemptCount, expectedFetchCount, nextDelayMs) => {
        const entry = [...timers.entries()].find(([, timer]) => timer?.delayMs === currentDelayMs);
        assert.ok(entry, `the installed userscript schedules a ${currentDelayMs}ms retry timer`);
        timers.delete(entry[0]);
        entry[1].callback();
        await waitFor(() => fetchCalls.length === expectedFetchCount
            && retryState().stateReadReconnectAttempts === expectedAttemptCount
            && retryState().stateReadNextRetryDelayMs === nextDelayMs,
        `the ${currentDelayMs}ms timer performs one retry and updates the bounded retry state`);
      };

      await fireRetry(650, 2, 2, 1300);
      assert.equal(retryState().lastResult, null,
        'a subsequent network rejection also remains outside candidate evaluation');
      await fireRetry(1300, 0, 3, null);
      await waitFor(() => Boolean(retryState().lastResult),
        'the installed userscript resumes its ordinary shadow assessment after a successful GET');
      assert.equal(retryState().lastResult.status, 'shadow_only');
      assert.equal(retryState().lastError, null,
        'successful state recovery clears the prior sanitized fetch error');
      assert.equal(retryState().stateReadReconnectAttempts, 0,
        'a successfully decoded state response resets the consecutive reconnect failure count');
      assert.equal(retryState().stateReadNextRetryDelayMs, null,
        'successful recovery removes the reconnect delay while normal polling continues');
      assert.equal(fetchCalls.length, 3,
        'the HTTP 503, network rejection and successful recovery are the only state reads');
      assert.ok(fetchCalls.every(call => call.options.method === 'GET'
        && call.options.credentials === 'same-origin'
        && call.options.cache === 'no-store'),
      'HTTP error recovery remains limited to fresh same-origin GET requests');
      assert.equal(failedHttpResponseBodyReads, 0,
        'successfully recovering after the 503 still never consumes its untrusted error body');
    } else if (asyncLifecycle === 'timeout_abort_retry') {
      await waitFor(() => fetchCalls.length === 1 && timeoutAbortSignals.length === 1,
        'the installed userscript must have issued its first state GET with the R245 request signal');
      const timeoutSignal = timeoutAbortSignals[0];
      assert.ok(timeoutSignal && typeof timeoutSignal.addEventListener === 'function',
        'the actual installed transport passes an AbortSignal to same-origin state fetch');
      assert.equal(timeoutSignal.aborted, false,
        'the first state request remains pending before its configured deadline fires');

      const deadlineTimer = [...timers.entries()].find(([, timer]) => timer?.delayMs === 15000);
      assert.ok(deadlineTimer,
        'the installed userscript transport installs the R245 15,000 ms state-read deadline');
      timers.delete(deadlineTimer[0]);
      deadlineTimer[1].callback();

      await waitFor(() => timeoutSignal.aborted
          && timeoutAbortEvents === 1
          && timeoutSignal.reason?.code === 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT'
          && installed.getStatus().lastError?.code === 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT'
          && installed.getStatus().stateReadReconnectAttempts === 1
          && installed.getStatus().stateReadNextRetryDelayMs === 650,
      'the fired request deadline aborts the in-flight GET and publishes a fixed timeout diagnostic with bounded reconnect');
      assert.equal(installed.getStatus().shadowRunning, true,
        'a timed-out state read leaves the explicit shadow session available for its scheduled reconnect');
      assert.equal(installed.getStatus().lastResult, null,
        'a timed-out GET cannot publish a decision from incomplete state');
      assert.deepEqual(Object.keys(installed.getStatus().lastError || {}).sort(), ['code'],
        'the installed timeout diagnostic exposes only its fixed symbolic code');
      assert.equal(installed.getStatus().requestSent, false,
        'a state-read timeout does not claim that any action request was sent');
      assert.equal(timeoutAbortEvents, 1,
        'the abort listener observes exactly one AbortSignal event');
      assert.equal(fetchCalls.length, 1,
        'no overlapping or immediate retry occurs before the scheduled backoff');

      const retryTimer = [...timers.entries()].find(([, timer]) => timer?.delayMs === 650);
      assert.ok(retryTimer,
        'the installed userscript schedules its ordinary 650 ms retry after the deadline');
      timers.delete(retryTimer[0]);
      retryTimer[1].callback();

      await waitFor(() => fetchCalls.length === 2
          && Boolean(installed.getStatus().lastResult || installed.getStatus().lastError),
      'the scheduled retry must perform exactly one new state GET and complete the poll');
      await waitFor(() => installed.getStatus().lastResult?.status === 'shadow_only',
        'the successful retry decodes fresh state and resumes the installed shadow assessment');
      assert.equal(installed.getStatus().lastError, null,
        'successful recovery clears the sanitized request-deadline diagnostic');
      assert.equal(installed.getStatus().stateReadReconnectAttempts, 0,
        'successful recovery resets the consecutive state-read failure count');
      assert.equal(installed.getStatus().stateReadNextRetryDelayMs, null,
        'successful recovery clears the retry delay while ordinary polling continues');
      assert.equal(fetchCalls.length, 2,
        'one timed-out GET and one successful recovery GET are the only state reads');
    } else if (asyncLifecycle === 'timeout_abort_after_stop') {
      await waitFor(() => fetchCalls.length === 1 && timeoutAbortSignals.length === 1,
        'the installed controller must have an in-flight R245 state GET before Stop');
      const timeoutSignal = timeoutAbortSignals[0];
      assert.equal(timeoutSignal.aborted, false);
      assert.equal(installed.getStatus().shadowRunning, true);
      stopButton.click();
      assert.equal(installed.getStatus().shadowRunning, false,
        'the rendered Stop control ends the pinned session before the state-read deadline');
      assert.equal(installed.getStatus().killSwitchEngaged, true,
        'Stop engages the actual R245 kill switch before the pending request deadline fires');
      assert.equal(installed.getStatus().lastError, null,
        'an explicit Stop starts without a stale timeout diagnostic');

      await waitFor(() => timeoutSignal.aborted && timeoutAbortEvents === 1,
        'Stop immediately aborts the old GET through the composed R245 AbortSignal');
      assert.equal(timeoutSignal.reason?.code, 'GAME_CLIENT_ACTION_REQUEST_ABORTED',
        'the installed Stop control releases the GET before its bounded request deadline');
      await flushContinuations();
      assert.equal([...timers.values()].some(timer => timer?.delayMs === 15000), false,
        'Stop clears the active R245 request deadline rather than waiting for timeout');

      assert.equal(installed.getStatus().shadowRunning, false,
        'a stopped generation remains stopped after its GET is cancelled');
      assert.equal(installed.getStatus().lastError, null,
        'a caller cancellation from the stopped generation is not surfaced as a runtime error');
      assert.equal(installed.getStatus().stateReadReconnectAttempts, 0,
        'a stopped-generation timeout cannot advance the reconnect counter');
      assert.equal(installed.getStatus().stateReadNextRetryDelayMs, null,
        'a stopped-generation timeout cannot publish a retry delay');
      assert.equal([...timers.values()].some(timer => timer?.delayMs === 650), false,
        'a stopped-generation timeout cannot schedule the 650 ms reconnect');
      assert.equal(fetchCalls.length, 1,
        'the stopped generation performs no retry or additional state GET');
      assert.equal(installed.getStatus().requestSent, false,
        'the stopped state-read timeout never claims an action request was sent');
    } else if (asyncLifecycle === 'reinstall_after_destroy') {
      // The first install completes normally; the reinstall assertions run only
      // after its panel, timers and duplicate-install guard have been destroyed.
    } else if (asyncLifecycle === 'navigate_during_get') {
      await waitFor(() => pendingFetchResolutions.length === 1,
        'the installed userscript must have an in-flight state GET before page navigation');
      assert.equal(fetchCalls.length, 1);
      location.href = 'https://demonicscans.org/pvp_battle.php?match_id=7002';
      pendingFetchResolutions[0]();
      await waitFor(() => installed.getStatus().lastError?.code === 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
        'the old state GET must be rejected when its pinned page changes');
      assert.equal(installed.getStatus().shadowRunning, false,
        'navigation stops the installed shadow session while the old GET is in flight');
      assert.equal(installed.getStatus().lastResult, null,
        'a GET resolved after match navigation cannot publish a shadow decision');
      assert.equal(installed.getStatus().lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
        'the installed host reports only its fixed page-context diagnostic after navigation');
      assert.equal(installed.getStatus().killSwitchEngaged, true,
        'installed page-navigation teardown engages and retains the underlying R245 transport kill switch');
      assert.equal(engineInputBuildCalls.length, 0,
        'a state response from the prior page is discarded before the R244 input builder');
      assert.equal(fetchCalls.length, 1,
        'navigation prevents another poll or a state read against the new match');
    } else if (asyncLifecycle === 'navigate_during_engine_input') {
      await waitFor(() => pendingEngineInputResolutions.length === 1,
        'the installed userscript must have an in-flight Engine-input continuation before page navigation');
      assert.equal(fetchCalls.length, 1,
        'the deferred Engine-input continuation follows one same-origin state GET');
      assert.equal(engineInputBuildCalls.length, 1,
        'the current generation entered the synthetic R244 bridge before navigation');
      location.href = 'https://demonicscans.org/pvp_battle.php?match_id=7002';
      pendingEngineInputResolutions[0]();
      await waitFor(() => installed.getStatus().lastError?.code === 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
        'the old Engine-input continuation must be rejected when its pinned page changes');
      assert.equal(installed.getStatus().shadowRunning, false,
        'navigation stops the installed shadow session while the old Engine-input promise is pending');
      assert.equal(installed.getStatus().lastResult, null,
        'an Engine-input result resolved after match navigation cannot produce a decision');
      assert.equal(installed.getStatus().lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
        'the installed host reports the fixed page-context diagnostic after async builder navigation');
      assert.equal(installed.getStatus().killSwitchEngaged, true,
        'navigation during the installed R244 continuation engages and retains the R245 transport kill switch');
      assert.equal(fetchCalls.length, 1,
        'navigation does not start another state read or schedule another poll');
    } else {
      assert.fail(`unknown async lifecycle scenario: ${asyncLifecycle}`);
    }

    if (asyncLifecycle === 'navigate_during_get' || asyncLifecycle === 'navigate_during_engine_input'
        || asyncLifecycle === 'navigate_during_submit_boundary') {
      await waitFor(() => installed.getStatus().lastError?.code === 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
        'the installed host must publish its fixed navigation diagnostic');
      assert.equal(installed.getStatus().shadowRunning, false,
        'the navigated pinned session remains stopped');
      if (asyncLifecycle !== 'navigate_during_submit_boundary') {
        assert.equal(installed.getStatus().lastResult, null,
          'no candidate or result is published from a different page context before the initial assessment completes');
      }
    } else if (asyncLifecycle === 'timeout_abort_after_stop') {
      assert.equal(installed.getStatus().shadowRunning, false);
      assert.equal(installed.getStatus().lastError, null,
        'the stopped generation does not publish an error after the request deadline fires');
      assert.equal(installed.getStatus().lastResult, null);
    } else {
      await waitFor(() => Boolean(installed.getStatus().lastResult || installed.getStatus().lastError),
        'the current generation must finish after its own deferred continuation resolves');
      assert.equal(installed.getStatus().lastError, null,
        'the current generation completes without a stale-continuation error');
      assert.equal(installed.getStatus().lastResult?.status, 'shadow_only',
        'only the replacement generation produces the expected shadow decision');
    }
  }
  assert.equal(prompts.length, 0, 'native browser prompts are never used for identity pinning');
  assert.equal(accountInput.value, '', 'successful Start clears the account ID from the UI');
  assert.equal(sideSelect.value, '', 'successful Start clears the side pin from the UI');
  let observedStatus = installed.getStatus();
  for (let attempt = 0; attempt < 20
      && !observedStatus.lastResult && !observedStatus.lastError; attempt += 1) {
    await new Promise(resolve => setImmediate(resolve));
    observedStatus = installed.getStatus();
  }
  const expectedStateReadCount = asyncLifecycle === 'retry_backoff'
    ? stateReadFailures + 1
    : asyncLifecycle === 'timeout_abort_retry' || asyncLifecycle === 'stop_restart_get'
      || asyncLifecycle === 'stop_restart_engine_input'
      || asyncLifecycle === 'stop_restart_submit_boundary' ? 2 : 1;
  assert.equal(fetchCalls.length, expectedStateReadCount,
    asyncLifecycle === 'retry_backoff'
      ? 'the installed reconnect scenario performs the declared failures plus one successful recovery read'
      : asyncLifecycle
        ? 'the stopped session and replacement session each issue one independent state read'
        : 'one initial state read follows explicit start');
  if (expectedStatus !== 'stopped_after_timeout') {
    assert.ok(observedStatus.lastResult || observedStatus.lastError,
      'the poller must publish either an eligibility result or a sanitized failure; status=' + JSON.stringify(observedStatus));
  }
  if (expectedStatus === 'missing_profile') {
    const result = observedStatus.lastResult;
    assert.equal(observedStatus.lastError, null,
      'incomplete mechanic state is reported as a shadow abstention, not a runtime error');
    assert.equal(result?.status, 'shadow_only');
    assert.equal(result?.hypothesisAnalysis?.status, 'no_actionable_hypothesis_worlds');
    assert.equal(result?.hypothesisAnalysis?.recommendation?.status, 'not_observed');
    assert.equal(result?.hypothesisAnalysis?.recommendation?.candidateHandle, null);
    assert.equal(result?.hypothesisAnalysis?.recommendation?.liveSubmissionAuthorized, false);
    assert.equal(result?.selectedAction?.status, 'withheld_unresolved_outcome',
      'missing source-backed combat channels are represented as a typed abstention');
    assert.equal(result?.selectedAction?.candidateHandle, null);
    assert.equal(result?.requestOutcome?.requestSent, false,
      'an incomplete mechanic state never sends an action request');
  } else if (expectedStatus === 'page_context_changed') {
    if (asyncLifecycle !== 'navigate_during_submit_boundary') {
      assert.equal(observedStatus.lastResult, null,
        'a changed pinned page cannot produce a decision before initial assessment completes');
    }
    assert.equal(observedStatus.lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
      'navigation produces the fixed page-context diagnostic');
    assert.deepEqual(Object.keys(observedStatus.lastError || {}).sort(), ['code'],
      'navigation diagnostics disclose no page URL, match or account values');
    assert.equal(installed.getStatus().shadowRunning, false);
    assert.equal(installed.getStatus().requestSent, false);
  } else if (expectedStatus === 'stopped_after_timeout') {
    assert.equal(observedStatus.shadowRunning, false);
    assert.equal(observedStatus.lastResult, null);
    assert.equal(observedStatus.lastError, null,
      'a late deadline from the stopped generation remains invisible in the public installed status');
    assert.equal(observedStatus.stateReadReconnectAttempts, 0);
    assert.equal(observedStatus.stateReadNextRetryDelayMs, null);
    assert.equal(observedStatus.killSwitchEngaged, true);
    assert.equal(observedStatus.requestSent, false);
  } else if (expectedStatus === 'candidate_family_blocked') {
    assert.equal(observedStatus.lastResult, null,
      'an unsupported action family with no legal sibling never produces a result');
    assert.equal(observedStatus.lastError?.code, expectedErrorCode,
      'the unsupported-family failure retains its fixed diagnostic');
  } else if (expectedStatus === 'outcome_unresolved') {
    const result = observedStatus.lastResult;
    assert.ok(result, 'legal Heal identity remains visible for unresolved outcome diagnostics; sanitized status=' + JSON.stringify(observedStatus));
    assert.equal(observedStatus.lastError, null,
      'the missing event-time Heal outcome is represented as a typed abstention, not an internal error');
    assert.equal(result.status, 'shadow_only');
    assert.equal(result.selectedAction.status, 'withheld_unresolved_outcome');
    assert.equal(result.selectedAction.candidateHandle, null,
      'no legal candidate is selected while a supported Heal outcome remains unresolved');
    assert.equal(result.hypothesisAnalysis.recommendation.candidateHandle, null,
      'an incomplete hypothesis set cannot recommend a candidate');
    assert.equal(result.requestOutcome.requestSent, false,
      'the unresolved Heal outcome must not submit any request');
    assert.equal(result.requestOutcome.status, 'disabled');
    assert.equal(result.turnCycleObservation.strategicDecisionAuthorized, false);
    assert.equal(result.turnCycleObservation.serverLegalActionsEstablished, false);
    assert.equal(result.candidateSetStatus, 'complete_for_current_viewer_inventory',
      'current-viewer inventory completeness remains separate from Heal outcome completeness');
    assert.ok(result.candidateSetCoverage.legalActionCount > 0,
      'independently established legal recipient candidates remain diagnosable');
  } else {
    assert.equal(observedStatus.lastError, null,
      'the account/side pin is assessed from fresh state without an internal runtime error; nativeProviderFailureCodes='
        + JSON.stringify(nativeProviderFailureCodes) + '; status=' + JSON.stringify(observedStatus));
    assert.ok(observedStatus.lastResult,
      'the poller completes its fresh-state eligibility assessment before the smoke assertion');
  }
  assert.equal(fetchCalls[0].options.method, 'GET');
  assert.equal(fetchCalls[0].options.credentials, 'same-origin');
  assert.equal(fetchCalls[0].options.cache, 'no-store');
  assert.equal(fetchCalls[0].options.redirect, 'manual');
  const stateUrl = new URL(fetchCalls[0].url);
  assert.equal(stateUrl.origin, 'https://demonicscans.org');
  assert.equal(stateUrl.pathname, '/pvp_battle_state.php');
  assert.deepEqual([...stateUrl.searchParams.keys()].sort(), ['fresh', 'match_id', 'since_log_id']);
  assert.equal(stateUrl.searchParams.get('match_id'), '7001');
  assert.equal(fetchCalls.some(call => String(call.options.method || 'GET').toUpperCase() !== 'GET'), false,
    'the installed host issues no non-GET requests');
  assert.equal(installed.getStatus().productionSubmissionEnabled, false);
  assert.equal(installed.getStatus().modelAccepted, false);
  if (expectedStatus === 'missing_profile') {
    const result = installed.getStatus().lastResult;
    assert.equal(installed.getStatus().lastError, null);
    assert.equal(result?.status, 'shadow_only');
    assert.equal(result?.hypothesisAnalysis?.status, 'no_actionable_hypothesis_worlds');
    assert.equal(result?.hypothesisAnalysis?.recommendation?.status, 'not_observed');
    assert.equal(result?.hypothesisAnalysis?.recommendation?.candidateHandle, null);
    assert.equal(result?.hypothesisAnalysis?.recommendation?.liveSubmissionAuthorized, false);
    assert.equal(result?.selectedAction?.status, 'withheld_unresolved_outcome',
      'missing source-backed combat channels are represented as a typed abstention');
    assert.equal(result?.selectedAction?.candidateHandle, null);
    assert.equal(result?.requestOutcome?.requestSent, false);
    assert.equal(result?.turnCycleObservation?.realMatchQualified, false);
    assert.equal(result?.turnCycleObservation?.strategicDecisionAuthorized, false);
    assert.equal(result?.turnCycleObservation?.trainingEligible, false,
      'the abstention report remains ineligible for real-match qualification, decision authorization and training');
  } else if (expectedStatus === 'shadow_only' || expectedStatus === 'team_shadow_only') {
    const result = installed.getStatus().lastResult;
    assert.equal(result?.status, 'shadow_only',
      'the matched account/turn/side fixture reaches the maintained R245 Engine and returns a shadow-only decision');
    assert.equal(result?.actorTurnStatus, 'current_viewer_actor_verified');
    assert.equal(result?.candidateAvailability, 'available',
      'the canonical R385/R423/R447 provider generated a legal candidate');
    assert.equal(result?.candidateSetStatus, 'complete_for_current_viewer_inventory',
      'the installed userscript exposes the Engine-issued same-response inventory proof, not completeness inferred from a count');
    const candidateCoverage = result?.candidateSetCoverage;
    assert.equal(candidateCoverage?.scope, 'same_response_me_skills_inventory');
    assert.equal(candidateCoverage?.legalActionCount, result?.legalActionCount);
    assert.equal(candidateCoverage?.inventorySkillCount,
      candidateCoverage?.legalSkillCount + candidateCoverage?.excludedSkillCount);
    assert.equal(candidateCoverage?.evaluatedTargetEntries,
      candidateCoverage?.eligibleTargetEntries + candidateCoverage?.excludedTargetEntries);
    assert.ok(result?.legalActionCount > 0, 'positive fixture generated at least one native candidate');
    assert.equal(result?.selectedAction?.status, 'withheld_unresolved_outcome',
      'synthetic combat values without R244 source knownness remain an explicitly unresolved attack outcome');
    assert.equal(result?.selectedAction?.candidateHandle, null,
      'synthetic combat values must not produce a selected candidate without source-backed attacker and target channels');
    assert.equal(result?.hypothesisAnalysis?.recommendation?.liveSubmissionAuthorized, false,
      'the summarized hypothesis recommendation remains non-authorizing');
    assert.equal(result?.candidateAvailability, 'available');
    assert.ok(result?.legalActionCount > 0,
      'the complete legal inventory remains visible even though mechanic-state abstention withholds selection');
    assert.deepEqual({ ...result?.requestOutcome }, { status: 'disabled', requestSent: false },
      'mechanic-state abstention remains read-only and never sends an action request');
    assert.equal(result?.turnCycleObservation?.realMatchQualified, false);
    assert.equal(result?.turnCycleObservation?.strategicDecisionAuthorized, false);
    assert.equal(result?.turnCycleObservation?.trainingEligible, false);
  } else if (expectedStatus === 'actor_identity_blocked') {
    assert.equal(installed.getStatus().lastResult, null,
      'an unbound current-turn roster actor never reaches decision evaluation');
    assert.equal(installed.getStatus().lastError?.code, expectedErrorCode,
      'the installed browser path exposes only the fixed actor-mapping diagnostic');
    assert.deepEqual(Object.keys(installed.getStatus().lastError || {}).sort(), ['code'],
      'actor-mapping diagnostics expose no user IDs, roster data or raw error detail');
    assert.equal(installed.getStatus().requestSent, false,
      'an unbound current-turn actor stops before any action request');
  } else if (expectedStatus === 'page_context_changed') {
    if (asyncLifecycle !== 'navigate_during_submit_boundary') {
      assert.equal(installed.getStatus().lastResult, null,
        'a page navigation before initial assessment cannot publish a candidate');
    }
    assert.equal(installed.getStatus().lastError?.code, 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED');
    assert.deepEqual(Object.keys(installed.getStatus().lastError || {}).sort(), ['code']);
    assert.equal(installed.getStatus().shadowRunning, false);
    assert.equal(installed.getStatus().requestSent, false);
  } else if (expectedStatus === 'candidate_family_blocked') {
    assert.equal(installed.getStatus().lastResult, null,
      'an unresolved skill family suppresses the entire incomplete current-viewer decision');
    assert.equal(installed.getStatus().lastError?.code, expectedErrorCode,
      'the installed browser path exposes only the fixed fail-closed completeness diagnostic');
    assert.deepEqual(Object.keys(installed.getStatus().lastError || {}).sort(), ['code'],
      'unsupported-family diagnostics do not expose page values, IDs or provider details');
    assert.equal(installed.getStatus().requestSent, false,
      'an incomplete action set is stopped before any request can be sent');
  } else if (expectedStatus === 'stopped_after_timeout') {
    assert.equal(installed.getStatus().lastResult, null,
      'the stopped generation never publishes a candidate after its late timeout');
    assert.equal(installed.getStatus().lastError, null,
      'the stopped generation never exposes the obsolete timeout rejection');
    assert.equal(installed.getStatus().shadowRunning, false);
    assert.equal(installed.getStatus().killSwitchEngaged, true);
  } else if (expectedStatus === 'outcome_unresolved') {
    const result = installed.getStatus().lastResult;
    assert.ok(result, 'the installed controller retains the legal Heal candidate diagnostic');
    assert.equal(installed.getStatus().lastError, null,
      'unresolved Heal outcome is an abstention result, not an identity/runtime error');
    assert.equal(result.status, 'shadow_only');
    assert.equal(result.selectedAction.status, 'withheld_unresolved_outcome');
    assert.equal(result.selectedAction.candidateHandle, null);
    assert.equal(result.hypothesisAnalysis.recommendation.candidateHandle, null);
    assert.equal(result.requestOutcome.requestSent, false);
    assert.equal(result.requestOutcome.status, 'disabled');
    assert.equal(result.turnCycleObservation.strategicDecisionAuthorized, false);
    assert.equal(result.turnCycleObservation.serverLegalActionsEstablished, false);
    assert.equal(result.candidateSetStatus, 'complete_for_current_viewer_inventory');
    assert.ok(result.candidateSetCoverage.legalActionCount > 0);
  } else {
    assert.equal(installed.getStatus().lastResult?.status, 'not_ready',
      'an account or side mismatch is reported as not ready before Engine evaluation');
    assert.equal(installed.getStatus().lastResult?.actorTurnStatus, 'not_eligible',
      'the host exposes the sanitized actor eligibility diagnostic');
    assert.equal(installed.getStatus().lastResult?.candidateAvailability, 'not_observed',
      'mismatched account/side never reaches candidate generation');
    assert.equal(installed.getStatus().lastResult?.submission, undefined,
      'a rejected account/side pin returns before an action submission result exists');
    if (expectedEligibilityReason) {
      assert.ok(installed.getStatus().lastResult?.eligibilityReasons?.includes(expectedEligibilityReason),
        'the rejection is the intended strict identity reason; status=' + JSON.stringify(installed.getStatus()));
      if (expectedEligibilityReason === 'account_identity_mismatch') {
        for (const identity of [meUserId, turnUserId, turnRosterUserId, pinAccountId]) {
          if (identity === undefined || identity === null || String(identity) === '') continue;
          assert.equal(JSON.stringify(observedStatus).includes(String(identity)), false,
            'the earlier R245 identity rejection never discloses raw identity values');
        }
      }
    }
  }
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(fetchCalls.some(call => {
    const url = new URL(call.url);
    return url.origin !== 'https://demonicscans.org'
      || url.pathname === '/pvp_battle_action.php'
      || /matchmaking/i.test(url.pathname);
  }), false, 'the positive and negative browser paths never leave the same-origin state-read route');

  const requestCountBeforeStop = fetchCalls.length;
  stopButton.click();
  assert.equal(installed.getStatus().shadowRunning, false, 'the panel Stop button ends the active shadow session');
  assert.equal(installed.getStatus().killSwitchEngaged, true,
    'the installed userscript panel Stop engages and exposes the R245 transport kill switch');
  assert.equal(stopButton.disabled, false, 'Stop remains available after the session stops');
  assert.equal(fetchCalls.length, requestCountBeforeStop, 'Stop does not initiate another state request');

  installed.destroy();
  assert.equal(body.children.length, 0, 'teardown removes the panel mount');
  assert.equal(timers.size, 0, 'teardown cancels the poller timer');
  assert.equal(intervals.size, 0, 'teardown cancels panel refresh');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
    'teardown releases the duplicate-install guard');

  if (asyncLifecycle === 'reinstall_after_destroy') {
    const firstController = installed;
    const fetchCountBeforeReinstall = fetchCalls.length;
    const promptCountBeforeReinstall = prompts.length;

    // Re-evaluate the complete generated artifact, not just its host wrapper,
    // then restore the controlled synthetic adapter over the fresh kernel.
    vm.runInContext(bundle.slice(0, wrappersStart), context, { timeout: 20000 });
    const reloadedCanonicalEngine = context.VEYRA_DECISION_KERNEL_R508;
    assert.ok(reloadedCanonicalEngine, 'full artifact reload restores the decision kernel');
    assert.notEqual(reloadedCanonicalEngine, initialCanonicalEngineApi,
      'the decision kernel is freshly evaluated rather than retained from the first installation');
    const reinstalledEngineApi = installSyntheticProfileAdapter();
    assert.notEqual(reinstalledEngineApi, initialEngineApi,
      'the positive fixture adapter is recreated around the reloaded decision kernel');
    if (seedSyntheticProfile) {
      assert.equal(Object.getPrototypeOf(reinstalledEngineApi), reloadedCanonicalEngine,
        'the recreated synthetic adapter delegates only to the newly reloaded canonical kernel');
    } else {
      assert.equal(reinstalledEngineApi, reloadedCanonicalEngine,
        'profileless reinstall uses the newly reloaded canonical kernel directly');
    }
    vm.runInContext(bundle.slice(wrappersStart), context, { timeout: 20000 });
    const reinstalled = context.__VEYRA_SHADOW_CONTROLLER_R508__;
    assert.ok(reinstalled, 'reinstall creates a fresh installed controller');
    assert.notEqual(reinstalled, firstController,
      'reinstall does not reuse the destroyed controller object');
    assert.equal(body.children.length, 1,
      'reinstall remounts exactly one panel in the same page context');
    assert.equal(reinstalled.getStatus().shadowRunning, false,
      'a reinstalled controller starts stopped and waits for explicit user Start');
    assert.equal(reinstalled.getStatus().requestSent, false,
      'a reinstalled controller starts with no action request sent');
    assert.equal(reinstalled.getStatus().lastResult, null);
    assert.equal(reinstalled.getStatus().lastError, null);
    assert.equal(fetchCalls.length, fetchCountBeforeReinstall,
      'reinjecting the artifact does not issue a state GET before explicit Start');
    assert.equal(prompts.length, promptCountBeforeReinstall,
      'reinstall does not prompt for account identity or side');

    const reinstalledPanelHost = body.children[0].children[0];
    const reinstalledPins = reinstalledPanelHost.children[2];
    const reinstalledAccountInput = reinstalledPins.children[0].children[0];
    const reinstalledSideSelect = reinstalledPins.children[1].children[0];
    const reinstalledControls = reinstalledPanelHost.children[4];
    const reinstalledStart = reinstalledControls.children.find(button => button.textContent === 'Start shadow');
    const reinstalledProductionStart = reinstalledControls.children.find(button => button.textContent === 'Start');
    const reinstalledStop = reinstalledControls.children.find(button => button.textContent === 'Stop');
    assert.ok(reinstalledStart && reinstalledProductionStart && reinstalledStop,
      'the remounted panel exposes its normal Start/Stop controls');
    assert.equal(reinstalledProductionStart.disabled, true,
      'reinstall keeps production Start disabled');
    assert.equal(reinstalledStart.disabled, true,
      'reinstall requires the same explicit account and side pin as the initial install');
    reinstalledAccountInput.value = String(pinAccountId ?? '');
    reinstalledSideSelect.value = String(pinSide ?? '');
    reinstalled.refresh();
    assert.equal(reinstalledStart.disabled, false,
      'valid explicit pins enable the reinstalled shadow Start control');

    reinstalledStart.click();
    assert.equal(reinstalled.getStatus().shadowRunning, true,
      'the reinstalled controller starts a new independent shadow session');
    for (let attempt = 0; attempt < 50
        && !(fetchCalls.length === fetchCountBeforeReinstall + 1
          && reinstalled.getStatus().lastResult?.status === 'shadow_only'); attempt += 1) {
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.equal(fetchCalls.length, fetchCountBeforeReinstall + 1,
      'only explicit Start initiates one fresh same-origin state GET after reinstall');
    assert.equal(reinstalled.getStatus().lastResult?.status, 'shadow_only',
      'the reinstalled controller completes a fresh shadow assessment');
    assert.equal(reinstalled.getStatus().requestSent, false,
      'the reinstalled controller remains GET-only after its fresh assessment');
    assert.equal(prompts.length, promptCountBeforeReinstall,
      'explicit Start uses the panel pins without a browser prompt');
    assert.equal(fetchCalls[fetchCalls.length - 1].options.method, 'GET');
    assert.equal(new URL(fetchCalls[fetchCalls.length - 1].url).origin, 'https://demonicscans.org');
    assert.equal(fetchCalls.some(call =>
      String(call.options.method || 'GET').toUpperCase() !== 'GET'),
    false, 'reinstall and explicit Start never issue a non-GET request');

    reinstalledStop.click();
    assert.equal(reinstalled.getStatus().shadowRunning, false,
      'the reinstalled session stops through the visible Stop button');
    assert.equal(reinstalled.getStatus().killSwitchEngaged, true,
      'the reinstalled session Stop engages the R245 transport interlock');
    assert.equal(reinstalled.getStatus().requestSent, false);
    assert.equal(reinstalled.destroy(), true,
      'the second installed controller can be destroyed after the fresh session stops');
    assert.equal(body.children.length, 0,
      'the second destroy removes the remounted panel');
    assert.equal(timers.size, 0,
      'the second destroy leaves no poll or request-deadline timer');
    assert.equal(intervals.size, 0,
      'the second destroy leaves no panel refresh interval');
    assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
      'the second destroy releases the duplicate-install guard again');
    assert.equal(reinstalled.destroy(), false,
      'the second controller destroy remains idempotent');
  }
  return {
    fetchCalls, prompts, engineModes, engineInputBuildCalls, enginePageUserIdTypes,
    engineActorClasses, engineActorResources, failedHttpResponses, failedHttpResponseBodyReads
  };
}

async function main() {
  testBootstrapFailureVisibility();
  testUnavailableMonotonicClock();

  // The accepted receipt records numeric IDs in me, turn and team rows.
  const numericTurnRosterIdentity = await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'shadow_only'
  });
  assert.deepEqual(numericTurnRosterIdentity.enginePageUserIdTypes, ['number'],
    'the explicit decimal account pin reaches the canonical builder as a number');

  // The host's generation token must suppress both an in-flight state GET and
  // an async Engine-input continuation from the prior session after Stop/restart.
  await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'shadow_only',
    asyncLifecycle: 'stop_restart_get'
  });
  await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'shadow_only',
    asyncLifecycle: 'stop_restart_engine_input'
  });

  // Page context is pinned at explicit start. Navigation during either an
  // unresolved state GET or async R244 builder must stop the installed session
  // before a decision can be published for a different match.
  await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'page_context_changed',
    asyncLifecycle: 'navigate_during_get'
  });
  await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'page_context_changed',
    asyncLifecycle: 'navigate_during_engine_input'
  });

  // Exercise reconnect backoff through the installed artifact, not just the
  // underlying host module: two failed same-origin state GETs must retry at
  // bounded intervals, then reset the failure state after a decoded success.
  await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'shadow_only',
    asyncLifecycle: 'retry_backoff', stateReadFailures: 2, httpStatusFailures: [1]
  });

  // Exercise the R245 15-second deadline through the generated installation.
  // A hung state GET must abort, surface one fixed diagnostic and recover on
  // the ordinary bounded reconnect timer without publishing stale state.
  await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'shadow_only',
    asyncLifecycle: 'timeout_abort_retry'
  });

  // A deadline that expires after Stop still aborts the stale GET, but must
  // not publish a runtime error or schedule reconnect for the stopped session.
  await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'stopped_after_timeout',
    asyncLifecycle: 'timeout_abort_after_stop'
  });

  // Destroy/reinject the same generated userscript in the same page realm.
  // The replacement must stay inert until explicit Start, then stop and
  // destroy cleanly without leaking timers, panel nodes or the install guard.
  await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'shadow_only',
    asyncLifecycle: 'reinstall_after_destroy'
  });

  // The same-response authenticated me identity must also be strictly
  // type/value-equal to the current turn owner before the R244 input builder.
  // String coercion in the later page-pin comparison cannot authorize it.
  const strictTypeMeTurnIdentity = await runScenario({
    meUserId: '4401', turnUserId: 4401, turnRosterUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'not_ready',
    expectedEligibilityReason: 'account_identity_mismatch'
  });
  assert.equal(strictTypeMeTurnIdentity.engineModes.length, 0,
    'same-text different-type me.user_id and turn.user_id are rejected before R244');
  assert.equal(strictTypeMeTurnIdentity.engineInputBuildCalls.length, 0,
    'a type-mismatched me.user_id is rejected before the R244 input-provider callback');
  assert.equal(strictTypeMeTurnIdentity.enginePageUserIdTypes.length, 0,
    'a text-identical string me.user_id cannot reach R244 when turn.user_id is numeric');

  const stringTurnUserIdentity = await runScenario({
    meUserId: 4401, turnUserId: '4401', turnRosterUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'not_ready',
    expectedEligibilityReason: 'not_viewer_user_turn_strict_identity'
  });
  assert.equal(stringTurnUserIdentity.engineInputBuildCalls.length, 0,
    'a string-valued turn.user_id is outside the evidenced numeric wire schema');

  const stringRosterUserIdentity = await runScenario({
    meUserId: 4401, turnUserId: 4401, turnRosterUserId: '4401', turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'not_ready',
    expectedEligibilityReason: 'turn_roster_user_identity_mismatch'
  });
  assert.equal(stringRosterUserIdentity.engineInputBuildCalls.length, 0,
    'a string-valued matching roster user_id is outside the evidenced numeric wire schema');

  const missingMeUserIdentity = await runScenario({
    meUserId: 4401, omitMeUserId: true, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'not_ready',
    expectedEligibilityReason: 'account_identity_mismatch'
  });
  assert.equal(missingMeUserIdentity.engineModes.length, 0,
    'missing me.user_id is rejected before R244 input construction');
  assert.equal(missingMeUserIdentity.engineInputBuildCalls.length, 0,
    'a missing me.user_id is rejected before the R244 input-provider callback');
  assert.equal(missingMeUserIdentity.enginePageUserIdTypes.length, 0,
    'a missing me.user_id cannot reach R244');

  const mismatchedMeUserIdentity = await runScenario({
    meUserId: 4402, turnUserId: 4401, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'not_ready',
    expectedEligibilityReason: 'account_identity_mismatch'
  });
  assert.equal(mismatchedMeUserIdentity.engineModes.length, 0,
    'a contradictory same-response me.user_id is rejected before R244 input construction');
  assert.equal(mismatchedMeUserIdentity.engineInputBuildCalls.length, 0,
    'a mismatched me.user_id is rejected before the R244 input-provider callback');
  assert.equal(mismatchedMeUserIdentity.enginePageUserIdTypes.length, 0,
    'a different me.user_id cannot reach R244');

  const mismatchedTurnRosterIdentity = await runScenario({
    meUserId: 4401, turnUserId: 4401, turnRosterUserId: 4402, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally',
    expectedStatus: 'not_ready',
    expectedEligibilityReason: 'turn_roster_user_identity_mismatch'
  });
  assert.equal(mismatchedTurnRosterIdentity.engineModes.length, 0,
    'a conflicting roster identity blocks canonical Engine input construction');

  const missingTurnRosterIdentity = await runScenario({
    meUserId: 4401, turnUserId: 4401, turnRosterUserId: null, turnSide: 'ally',
    pinAccountId: '4401', pinSide: 'ally',
    expectedStatus: 'not_ready',
    expectedEligibilityReason: 'turn_roster_user_identity_mismatch'
  });
  assert.equal(missingTurnRosterIdentity.engineModes.length, 0,
    'a missing roster identity blocks canonical Engine input construction');

  // A numeric turn user ID must not match a string roster user ID even when
  // their text representations are identical.
  const strictTypeTurnRosterIdentity = await runScenario({
    meUserId: 4401, turnUserId: 4401, turnRosterUserId: '4401',
    turnSide: 'ally', pinAccountId: '4401', pinSide: 'ally',
    expectedStatus: 'not_ready',
    expectedEligibilityReason: 'turn_roster_user_identity_mismatch'
  });
  assert.equal(strictTypeTurnRosterIdentity.engineModes.length, 0,
    'same-text different-type user IDs are rejected before the R244 Engine input builder');

  const duplicateTurnRosterKey = await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally', duplicateTurnKey: true,
    pinAccountId: '4401', pinSide: 'ally',
    expectedStatus: 'not_ready',
    expectedEligibilityReason: 'turn_key_roster_membership_missing_or_ambiguous'
  });
  assert.equal(duplicateTurnRosterKey.engineModes.length, 0,
    'R245 rejects an ambiguous current-turn key before R244 input construction');
  assert.equal(duplicateTurnRosterKey.enginePageUserIdTypes.length, 0,
    'a duplicate turn-key identity never reaches the canonical Engine-input builder');

  const duplicateTurnKeyAcrossSides = await runScenario({
    meUserId: 4401, turnUserId: 4401, turnSide: 'ally',
    duplicateTurnKeyAcrossSides: true,
    pinAccountId: '4401', pinSide: 'ally', expectedStatus: 'not_ready',
    expectedEligibilityReason: 'turn_key_roster_membership_missing_or_ambiguous'
  });
  assert.equal(duplicateTurnKeyAcrossSides.engineModes.length, 0,
    'a turn key duplicated across ally and enemy rosters is rejected before R244 input construction');
  assert.equal(duplicateTurnKeyAcrossSides.enginePageUserIdTypes.length, 0,
    'cross-side key ambiguity never reaches the canonical Engine-input builder');

  // R244 preserves an explicitly present native token maximum and derives
  // only roster-complete 1v1/5v5 modes. Missing tokens_max stays unknown.
  const matchedPayload = makeBattlePayload({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally'
  });
  const bridged = gameClientState.buildGameClientNativeEngineInput({
    payload: matchedPayload, pageUserId: 'authenticated-user', myBattleSide: 'ally'
  });
  assert.equal(bridged.context.mode, 'solo');
  const bridgedActor = bridged.roster.find(unit => unit.id === bridged.actorId);
  assert.equal(bridgedActor.tokensMax, 20,
    'explicit synthetic tokens_max is carried into R455 feature-known actor state');
  assert.equal(Object.hasOwn(bridgedActor, 'chaosMarks'), false,
    'R244 does not invent the Engine-only Chaos Eruption counter from a current page snapshot');
  assert.equal(Object.hasOwn(bridgedActor, 'attackCore'), false,
    'R244 does not invent the synthetic combat-profile values required by deterministic forecasting');
  assert.equal(bridgedActor.sourceFieldStates.tokens_max, 'number_positive',
    'R244 preserves the explicit positive numeric wire type for tokens_max');

  const absentMaximumPayload = structuredClone(matchedPayload);
  delete absentMaximumPayload.teams.ally.players_by_num['1'].tokens_max;
  const absentMaximumBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: absentMaximumPayload, pageUserId: 'authenticated-user', myBattleSide: 'ally'
  });
  const absentMaximumActor = absentMaximumBridge.roster.find(unit => unit.id === absentMaximumBridge.actorId);
  assert.equal(absentMaximumActor.sourceFieldStates.tokens_max, 'absent');
  assert.equal(Object.hasOwn(absentMaximumActor, 'tokensMax'), false,
    'R244 never invents a token maximum when the source omits it');

  const teamPayload = makeBattlePayload({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally',
    teamMode: true
  });
  const teamBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: teamPayload, pageUserId: 'authenticated-user', myBattleSide: 'ally'
  });
  assert.equal(teamBridge.context.mode, 'team',
    'only an exact 5-per-side roster is classified as team mode');
  assert.equal(teamBridge.roster.length, 10);
  const teamBridgeActor = teamBridge.roster.find(unit => unit.id === teamBridge.actorId);
  assert.equal(teamBridgeActor.tokensMax, 20,
    'the 5v5 actor carries only the explicit source tokens_max field');
  assert.equal(Object.hasOwn(teamBridgeActor, 'chaosMarks'), false,
    'the 5v5 R244 bridge does not invent Engine-only chaos state');
  assert.equal(Object.hasOwn(teamBridgeActor, 'attackCore'), false,
    'the 5v5 R244 bridge does not invent Engine combat profile inputs');

  const accountMismatch = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: 'different-user',
    pinSide: 'ally'
  });
  assert.equal(accountMismatch.prompts.length, 0);

  const sideMismatch = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'enemy',
    pinAccountId: '4401',
    pinSide: 'ally'
  });
  assert.equal(sideMismatch.prompts.length, 0);

  const numericAccountMatch = await runScenario({
    meUserId: 42,
    turnUserId: 42,
    turnSide: 'ally',
    pinAccountId: '42',
    pinSide: 'ally',
    expectedStatus: 'shadow_only'
  });
  assert.equal(numericAccountMatch.prompts.length, 0);
  assert.ok(numericAccountMatch.enginePageUserIdTypes.includes('number'),
    'a canonical numeric account pin reaches the maintained R244/R245 path as a number');

  const wrongNumericAccount = await runScenario({
    meUserId: 42,
    turnUserId: 42,
    turnSide: 'ally',
    pinAccountId: '43',
    pinSide: 'ally'
  });
  assert.equal(wrongNumericAccount.prompts.length, 0);

  const maximumSafeNumericAccount = await runScenario({
    meUserId: Number.MAX_SAFE_INTEGER,
    turnUserId: Number.MAX_SAFE_INTEGER,
    turnSide: 'ally',
    pinAccountId: String(Number.MAX_SAFE_INTEGER),
    pinSide: 'ally',
    expectedStatus: 'shadow_only'
  });
  assert.ok(maximumSafeNumericAccount.enginePageUserIdTypes.includes('number'),
    'the maximum safe integer account ID is restored as a number');

  const unsafeNumericAccount = await runScenario({
    meUserId: 9007199254740992,
    turnUserId: 9007199254740992,
    turnSide: 'ally',
    pinAccountId: '9007199254740992',
    pinSide: 'ally',
    expectedEligibilityReason: 'not_viewer_user_turn_strict_identity'
  });
  assert.equal(unsafeNumericAccount.prompts.length, 0);

  const nonCanonicalNumericAccount = await runScenario({
    meUserId: 42,
    turnUserId: 42,
    turnSide: 'ally',
    pinAccountId: '042',
    pinSide: 'ally'
  });
  assert.equal(nonCanonicalNumericAccount.prompts.length, 0);

  const profilelessMatch = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: '4401',
    pinSide: 'ally',
    seedSyntheticProfile: false,
    expectedStatus: 'missing_profile'
  });
  assert.equal(profilelessMatch.prompts.length, 0);

  const teamMatch = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: '4401',
    pinSide: 'ally',
    teamMode: true,
    expectedStatus: 'team_shadow_only'
  });
  assert.equal(teamMatch.prompts.length, 0);
  assert.ok(teamMatch.engineModes.includes('team'),
    'the installed userscript reaches the maintained R245 path with exact R244 team mode');

  const positiveMatch = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: '4401',
    pinSide: 'ally',
    expectedStatus: 'shadow_only'
  });
  assert.equal(positiveMatch.prompts.length, 0);

  // Exercise Stop across an async continuation at the host's final transport
  // seam while retaining the normal installed userscript start/state-read path.
  const stopDuringSubmitBoundary = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: '4401',
    pinSide: 'ally',
    expectedStatus: 'shadow_only',
    asyncLifecycle: 'stop_during_submit_boundary'
  });
  assert.equal(stopDuringSubmitBoundary.fetchCalls.length, 1,
    'the test observes only the real initial battle-state GET; the post-Stop sentinel never fetches');

  // Navigation during the same async gap must trip the page/match pin at the
  // host-owned fetch seam before even a read-only GET sentinel can run.
  const navigateDuringSubmitBoundary = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: '4401',
    pinSide: 'ally',
    expectedStatus: 'page_context_changed',
    asyncLifecycle: 'navigate_during_submit_boundary'
  });
  assert.equal(navigateDuringSubmitBoundary.fetchCalls.length, 1,
    'navigation during submit observes only the initial state GET; the stale continuation never fetches');

  // A stale submit continuation from an old generation must remain invalid
  // even after a replacement shadow session has started and completed a new GET.
  const stopRestartDuringSubmitBoundary = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: '4401',
    pinSide: 'ally',
    expectedStatus: 'shadow_only',
    asyncLifecycle: 'stop_restart_submit_boundary'
  });
  assert.equal(stopRestartDuringSubmitBoundary.fetchCalls.length, 2,
    'the old submit sentinel is blocked while the replacement generation issues exactly one state GET');

  // Power Slash is in every canonical class kit. R182 directly covers its
  // 5v5 readiness pairing for the explicitly supplied Rage resource; the
  // current payload, not a class→resource assumption, supplies that identity.
  const canonicalClassNames = [
    'Archer', 'Assassin', 'Berserker', 'Cleric', 'Grand Mage', 'Hunter',
    'Inquisitor', 'Mage', 'Magic Knight', 'Paladin', 'Saint', 'Warrior'
  ];
  for (const viewerClass of canonicalClassNames) {
    const classPath = await runScenario({
      meUserId: 4401,
      turnUserId: 4401,
      turnSide: 'ally',
      pinAccountId: '4401',
      pinSide: 'ally',
      teamMode: true,
      viewerClass,
      advancedResourceName: 'Rage',
      currentResource: 0,
      skillRows: [{
        id: 'live-power-slash',
        name: 'Power Slash',
        target: 'enemy',
        cost: 9,
        resource_cost: 0,
        requires_full_resource: 0
      }],
      expectedStatus: 'team_shadow_only'
    });
    assert.ok(classPath.engineActorClasses.includes(viewerClass),
      viewerClass + ' reaches R244/R553/R455 through the installed userscript');
    assert.ok(classPath.engineModes.includes('team'));
    assert.equal(classPath.fetchCalls.filter(call =>
      String(call.options.method || 'GET').toUpperCase() !== 'GET').length, 0,
    viewerClass + ' remains on the same-origin GET-only shadow path');
  }

  // R190's team/5v5 evidence contains only four pre-action Oath values.
  // Exercise each exact observed value through the installed browser path;
  // the zero-meter solo exception is not used for any of these team cases.
  for (const currentResource of [25, 50, 75, 100]) {
    const observedFiveVFiveJudgmentBash = await runScenario({
      meUserId: 4401,
      turnUserId: 4401,
      turnSide: 'ally',
      pinAccountId: '4401',
      pinSide: 'ally',
      teamMode: true,
      viewerClass: 'Paladin',
      advancedResourceName: 'Oath',
      currentResource,
      skillRows: [{
        id: 'live-judgment-bash',
        name: 'Judgment Bash',
        target: 'enemy',
        cost: 5,
        resource_cost: 0,
        requires_full_resource: 0
      }],
      expectedStatus: 'team_shadow_only'
    });
    assert.ok(observedFiveVFiveJudgmentBash.engineActorClasses.includes('Paladin'));
    assert.equal(observedFiveVFiveJudgmentBash.engineModes.includes('team'), true);
    assert.deepEqual(observedFiveVFiveJudgmentBash.engineActorResources, [currentResource],
      'the current viewer resource is preserved from the same R244 state response');
    assert.equal(observedFiveVFiveJudgmentBash.fetchCalls.filter(call =>
      String(call.options.method || 'GET').toUpperCase() !== 'GET').length, 0,
    'observed R190 Judgment Bash remains on the same-origin GET-only path');
  }

  // R188's strict-zero Judgment Bash/Oath rule is solo/1v1 only.
  // R190 adds 5v5 Oath starts at 25, 50, 75 and 100 only (no zero pair).
  // With the actual 5v5 roster and explicit Oath=0 payload, the browser path
  // must not reuse the solo exception to create a Judgment Bash candidate.
  const fiveVFiveZeroMeterJudgmentBash = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: '4401',
    pinSide: 'ally',
    teamMode: true,
    viewerClass: 'Paladin',
    advancedResourceName: 'Oath',
    currentResource: 0,
    skillRows: [{
      id: 'live-judgment-bash',
      name: 'Judgment Bash',
      target: 'enemy',
      cost: 5,
      resource_cost: 0,
      requires_full_resource: 0
    }],
    expectedStatus: 'candidate_family_blocked',
    expectedErrorCode: 'GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS'
  });
  assert.ok(fiveVFiveZeroMeterJudgmentBash.engineActorClasses.includes('Paladin'));
  assert.equal(fiveVFiveZeroMeterJudgmentBash.engineModes.includes('team'), true);

  // Power Slash/Oath is an independently evidenced R182 5v5 sibling even
  // at zero meter. Adding the out-of-scope Judgment Bash must make the whole
  // current-viewer set incomplete rather than allow the valid sibling alone.
  const fiveVFiveZeroMeterJudgmentBashWithValidSibling = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: '4401',
    pinSide: 'ally',
    teamMode: true,
    viewerClass: 'Paladin',
    advancedResourceName: 'Oath',
    currentResource: 0,
    skillRows: [{
      id: 'live-power-slash',
      name: 'Power Slash',
      target: 'enemy',
      cost: 9,
      resource_cost: 0,
      requires_full_resource: 0
    }, {
      id: 'live-judgment-bash',
      name: 'Judgment Bash',
      target: 'enemy',
      cost: 5,
      resource_cost: 0,
      requires_full_resource: 0
    }],
    expectedStatus: 'candidate_family_blocked',
    expectedErrorCode: 'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET'
  });
  assert.ok(fiveVFiveZeroMeterJudgmentBashWithValidSibling.engineActorClasses.includes('Paladin'));
  assert.equal(fiveVFiveZeroMeterJudgmentBashWithValidSibling.engineModes.includes('team'), true);
  assert.equal(fiveVFiveZeroMeterJudgmentBashWithValidSibling.fetchCalls.length, 1,
    'the valid sibling cannot cause a second state read or hide the unresolved Judgment Bash family');

  // A valid Power Slash sibling must not hide an outcome-unresolved Heal family.
  // R189 does not supply Heal's required same-decision pre-Poison multiplier.
  // Under the merged #800 contract, the legal Heal candidate stays visible for
  // diagnostics but global selection is withheld and no request is submitted.
  const unsupportedHealPath = await runScenario({
    meUserId: 4401,
    turnUserId: 4401,
    turnSide: 'ally',
    pinAccountId: '4401',
    pinSide: 'ally',
    teamMode: true,
    viewerClass: 'Cleric',
    advancedResourceName: 'Grace',
    currentResource: 0,
    skillRows: [{
      id: 'live-power-slash',
      name: 'Power Slash',
      target: 'enemy',
      cost: 9,
      resource_cost: 0,
      requires_full_resource: 0
    }, {
      id: 'live-heal',
      name: 'Heal',
      target: 'self',
      cost: 5,
      resource_cost: 0,
      requires_full_resource: 0
    }],
    expectedStatus: 'outcome_unresolved'
  });
  assert.ok(unsupportedHealPath.engineActorClasses.includes('Cleric'));
  assert.equal(unsupportedHealPath.engineModes.includes('team'), true);

  console.log('Shadow userscript build smoke passed: explicit Start/Stop, Stop abort of the deferred GET, Stop/restart invalidation of GET and Engine-input continuations, strict same-response identity, supported solo/5v5 fixtures, action-family fail-closed behavior, GET-only transport, production lock, duplicate guard and teardown');

}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
