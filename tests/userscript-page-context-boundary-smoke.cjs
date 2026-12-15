'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { URL, URLSearchParams } = require('node:url');
const { TextEncoder } = require('node:util');
const { execFileSync } = require('node:child_process');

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

const ROOT = path.resolve(__dirname, '..');
const OUTPUT = path.join(ROOT, 'dist/veyra-shadow-controller-r508.user.js');
execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-userscript.js')], {
  cwd: ROOT,
  stdio: 'pipe'
});
const bundle = fs.readFileSync(OUTPUT, 'utf8');

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.listeners = Object.create(null);
    this.attributes = Object.create(null);
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.removed = false;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  append(...items) {
    for (const item of items) this.appendChild(item);
  }

  appendChild(item) {
    this.children.push(item);
    item.parentElement = this;
    return item;
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  attachShadow() {
    return this;
  }

  remove() {
    this.removed = true;
    if (this.parentElement) {
      this.parentElement.children = this.parentElement.children.filter(item => item !== this);
    }
  }

  click() {
    if (!this.disabled) this.listeners.click?.();
  }
}

function exerciseInvalidStart({ label, href, code }) {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const locationRef = { href };
  const fetchCalls = [];
  let nextTimer = 0;
  const context = vm.createContext({
    document: documentRef,
    location: locationRef,
    URL,
    URLSearchParams,
    TextEncoder,
    AbortController: TestAbortController,
    performance: { now: () => 1000 },
    fetch: async (url, options = {}) => {
      fetchCalls.push({ url: String(url), method: options.method || 'GET' });
      throw new Error('unexpected state request for rejected page context');
    },
    setInterval: () => ++nextTimer,
    clearInterval: () => {},
    setTimeout: () => ++nextTimer,
    clearTimeout: () => {}
  });

  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(body.children.length, 1, label + ': the userscript mounted one panel');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed, label + ': the real userscript bootstrap installed its controller');
  assert.equal(installed.getStatus().shadowAvailable, true);
  assert.equal(installed.getStatus().productionSubmissionEnabled, false);
  assert.equal(installed.getStatus().activationAuthorized, false);

  const panelHost = body.children[0].children[0];
  const pinControls = panelHost.children[2];
  const accountInput = pinControls.children[0].children[0];
  const sideSelect = pinControls.children[1].children[0];
  const controls = panelHost.children[4];
  const startShadow = controls.children.find(button => button.textContent === 'Start shadow');
  assert.ok(startShadow, label + ': explicit Start shadow control is present');

  accountInput.value = 'synthetic-account-123';
  sideSelect.value = 'ally';
  accountInput.listeners.input?.();
  sideSelect.listeners.change?.();
  assert.equal(startShadow.disabled, false, label + ': valid synthetic pins enable the test Start action');
  startShadow.click();

  const status = installed.getStatus();
  assert.equal(status.lastResult, null, label + ': rejected page context creates no Engine result');
  assert.equal(status.lastError?.code, code, label + ': the fixed page-context diagnostic is preserved');
  assert.deepEqual(Object.keys(status.lastError || {}).sort(), ['code'],
    label + ': no raw page, account or exception value is exposed');
  assert.equal(status.shadowRunning, false, label + ': the rejected session never starts');
  assert.equal(status.requestSent, false, label + ': no action request is sent');
  assert.equal(status.productionSubmissionEnabled, false);
  assert.equal(status.activationAuthorized, false);
  assert.equal(fetchCalls.length, 0, label + ': page validation happens before any state GET');
  assert.equal(JSON.stringify(status).includes('synthetic-account-123'), false,
    label + ': the account pin is not copied into diagnostics');

  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0, label + ': the failed-start controller can be torn down');
}

const invalidContexts = [
  {
    label: 'wrong origin',
    href: 'https://example.invalid/pvp_battle.php?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'HTTP instead of the approved HTTPS origin',
    href: 'http://demonicscans.org/pvp_battle.php?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'wrong path',
    href: 'https://demonicscans.org/pvp_lobby.php?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'path suffix',
    href: 'https://demonicscans.org/pvp_battle.php/other?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'URL userinfo',
    href: 'https://user:password@demonicscans.org/pvp_battle.php?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'URL fragment',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=7001#fragment',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'malformed URL',
    href: 'not a valid absolute URL',
    code: 'VEYRA_BROWSER_PAGE_URL_INVALID'
  },
  {
    label: 'missing match ID',
    href: 'https://demonicscans.org/pvp_battle.php',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'duplicate match IDs',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=7001&match_id=7002',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'zero match ID',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=0',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'leading-zero match ID',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=07001',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'non-decimal match ID',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=7e3',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'unsafe integer match ID',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=9007199254740992',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  }
];


{
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL, URLSearchParams, TextEncoder, AbortController: TestAbortController,
    performance: { now: () => 1000 },
    fetch: async () => { throw new Error('sentinel conflict must not issue a request'); },
    setInterval: () => 1, clearInterval: () => {},
    setTimeout: () => 1, clearTimeout: () => {}
  };
  Object.defineProperty(sandbox, '__VEYRA_SHADOW_CONTROLLER_R508__', {
    configurable: true,
    get() { getterCalls += 1; return null; }
  });
  const context = vm.createContext(sandbox);
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(getterCalls, 0,
    'a page-defined install-sentinel getter must not execute during duplicate-install detection');
  assert.equal(body.children.length, 0,
    'an existing accessor sentinel is left untouched rather than replaced or invoked');
}

function exerciseInjectedGlobalAccessor(globalName, expectedCode) {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const fetchCalls = [];
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL, URLSearchParams, TextEncoder, AbortController: TestAbortController,
    performance: { now: () => 1000 },
    fetch: async (...args) => {
      fetchCalls.push(args);
      throw new Error('bootstrap dependency accessor must not start a request');
    },
    setInterval: () => 1, clearInterval: () => {},
    setTimeout: () => 1, clearTimeout: () => {}
  });

  // The built artifact installs its three runtime dependencies synchronously
  // before entry.js executes. Replace one descriptor at that exact seam with
  // a hostile page-style accessor; the bootstrap must reject it by inspecting
  // the descriptor, not by invoking it.
  vm.runInContext(`
    (() => {
      const define = Object.defineProperty;
      Object.defineProperty = function(target, key, descriptor) {
        const result = define(target, key, descriptor);
        if (target === globalThis && key === ${JSON.stringify(globalName)}) {
          define(target, key, {
            configurable: true,
            enumerable: false,
            get() {
              globalThis.__VEYRA_TEST_GLOBAL_GETTER_CALLS =
                (globalThis.__VEYRA_TEST_GLOBAL_GETTER_CALLS || 0) + 1;
              return undefined;
            }
          });
        }
        return result;
      };
    })();
  `, context);
  vm.runInContext(bundle, context, { timeout: 30000 });

  assert.equal(context.__VEYRA_TEST_GLOBAL_GETTER_CALLS, undefined,
    globalName + ': bootstrap must not invoke an injected global accessor');
  assert.equal(body.children.length, 1,
    globalName + ': malformed injected API produces a fixed bootstrap diagnostic');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'], expectedCode);
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().bootstrapErrorCode, expectedCode);
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(fetchCalls.length, 0);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}

exerciseInjectedGlobalAccessor('VEYRA_DECISION_KERNEL_R508', 'VEYRA_BOOTSTRAP_KERNEL_UNAVAILABLE');
exerciseInjectedGlobalAccessor('__VEYRA_BROWSER_SHADOW_HOST_R508', 'VEYRA_BOOTSTRAP_HOST_UNAVAILABLE');
exerciseInjectedGlobalAccessor('__VEYRA_STATUS_PANEL_R508', 'VEYRA_BOOTSTRAP_PANEL_UNAVAILABLE');
function exerciseUrlApiAccessorRejectedAtBootstrap(globalName) {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL, URLSearchParams, TextEncoder, AbortController: TestAbortController,
    performance: { now: () => 1000 },
    fetch: async () => { throw new Error('URL API accessor must fail before any request'); },
    setInterval: () => 1, clearInterval: () => {},
    setTimeout: () => 1, clearTimeout: () => {}
  };
  Object.defineProperty(sandbox, globalName, {
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error(globalName + ' accessor must not execute during bootstrap');
    }
  });
  const context = vm.createContext(sandbox);
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(getterCalls, 0,
    globalName + ': bootstrap rejects the accessor by inspecting its descriptor');
  assert.equal(body.children.length, 1,
    globalName + ': unsupported URL API produces one static bootstrap diagnostic');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_URL_APIS_UNAVAILABLE');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().bootstrapErrorCode, 'VEYRA_BOOTSTRAP_URL_APIS_UNAVAILABLE');
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseUrlApiAccessorRejectedAtBootstrap('URL');
exerciseUrlApiAccessorRejectedAtBootstrap('URLSearchParams');
function exerciseFetchAccessorRejectedAtBootstrap() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    TextEncoder,
    AbortController: TestAbortController,
    performance: { now: () => 1000 },
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {}
  };
  Object.defineProperty(sandbox, 'fetch', {
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('fetch accessor must not execute during bootstrap');
    }
  });
  const context = vm.createContext(sandbox);
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(getterCalls, 0,
    'bootstrap rejects an own fetch accessor by inspecting its descriptor');
  assert.equal(body.children.length, 1,
    'an own fetch accessor produces one static bootstrap diagnostic');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_FETCH_UNAVAILABLE');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().bootstrapErrorCode, 'VEYRA_BOOTSTRAP_FETCH_UNAVAILABLE');
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseFetchAccessorRejectedAtBootstrap();

function exerciseTimerApiAccessorRejectedAtBootstrap(globalName) {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    TextEncoder,
    AbortController: TestAbortController,
    performance: { now: () => 1000 },
    fetch: async () => { throw new Error('timer accessor must fail before any request'); },
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {}
  };
  Object.defineProperty(sandbox, globalName, {
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error(globalName + ' accessor must not execute during bootstrap');
    }
  });
  const context = vm.createContext(sandbox);
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(getterCalls, 0,
    globalName + ': bootstrap rejects the scheduling accessor without invoking it');
  assert.equal(body.children.length, 1,
    globalName + ': unavailable scheduling API produces one static bootstrap diagnostic');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_SCHEDULERS_UNAVAILABLE');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().bootstrapErrorCode,
    'VEYRA_BOOTSTRAP_SCHEDULERS_UNAVAILABLE');
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
for (const globalName of ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']) {
  exerciseTimerApiAccessorRejectedAtBootstrap(globalName);
}

function exerciseMissingSchedulerRejectedAtBootstrap() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    performance: { now: () => 1000 },
    fetch: async () => { throw new Error('missing scheduler must stop before requests'); },
    clearTimeout() {},
    setInterval() {},
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: {},
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        throw new Error('host must not be created without the full scheduler pair');
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() {
        throw new Error('panel must not be mounted without the full scheduler pair');
      }
    }
  });
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(body.children.length, 1,
    'a missing timeout scheduler produces one static bootstrap diagnostic');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_SCHEDULERS_UNAVAILABLE');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().bootstrapErrorCode,
    'VEYRA_BOOTSTRAP_SCHEDULERS_UNAVAILABLE');
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseMissingSchedulerRejectedAtBootstrap();

function exerciseAbortControllerAccessorRejectedAtBootstrap() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  let fetchCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    performance: { now: () => 1000 },
    fetch: async () => {
      fetchCalls += 1;
      throw new Error('AbortController accessor must fail before fetch');
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {}
  };
  Object.defineProperty(sandbox, 'AbortController', {
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('AbortController accessor must not execute');
    }
  });
  const context = vm.createContext(sandbox);
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(getterCalls, 0, 'the AbortController accessor is rejected by descriptor inspection');
  assert.equal(fetchCalls, 0, 'an accessor-backed AbortController cannot start a state GET');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_ABORT_CONTROLLER_UNAVAILABLE');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().bootstrapErrorCode,
    'VEYRA_BOOTSTRAP_ABORT_CONTROLLER_UNAVAILABLE');
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseAbortControllerAccessorRejectedAtBootstrap();

function exerciseMissingAbortControllerRejectedAtBootstrap() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let fetchCalls = 0;
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    performance: { now: () => 1000 },
    fetch: async () => {
      fetchCalls += 1;
      throw new Error('missing AbortController must fail before fetch');
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {}
  });
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_ABORT_CONTROLLER_UNAVAILABLE');
  assert.equal(fetchCalls, 0, 'a missing AbortController cannot start a state GET');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().bootstrapErrorCode,
    'VEYRA_BOOTSTRAP_ABORT_CONTROLLER_UNAVAILABLE');
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseMissingAbortControllerRejectedAtBootstrap();

function exerciseReflectApplyAccessorRejectedAtBootstrap() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    fetch: async () => { throw new Error('unavailable apply must stop bootstrap'); },
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    performance: { now: () => 1000 }
  });
  vm.runInContext(`
    let calls = 0;
    Object.defineProperty(Reflect, 'apply', {
      configurable: true,
      get() {
        calls += 1;
        throw new Error('Reflect.apply accessor must not execute');
      }
    });
    globalThis.__VEYRA_REFLECT_APPLY_GETS = () => calls;
  `, context);
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.equal(context.__VEYRA_REFLECT_APPLY_GETS(), 0,
    'bootstrap rejects an accessor-backed Reflect.apply by descriptor inspection');
  assert.equal(body.children.length, 1);
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_REFLECT_APPLY_UNAVAILABLE');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseReflectApplyAccessorRejectedAtBootstrap();

function exerciseInheritedFetchAccessorRejected() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    Reflect,
    Date,
    performance: { now: () => 1000 },
    setTimeout() {},
    clearTimeout() {},
    setInterval() {},
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: {},
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        throw new Error('host must not be created when inherited fetch is an accessor');
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() {
        throw new Error('panel must not be mounted when inherited fetch is an accessor');
      }
    }
  });
  vm.runInContext(`
    Object.defineProperty(Object.getPrototypeOf(globalThis), 'fetch', {
      configurable: true,
      get() {
        globalThis.__VEYRA_INHERITED_FETCH_GETS =
          (globalThis.__VEYRA_INHERITED_FETCH_GETS || 0) + 1;
        throw new Error('inherited fetch accessor must not execute');
      }
    });
  `, context);
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(context.__VEYRA_INHERITED_FETCH_GETS, undefined,
    'the descriptor walk rejects an inherited fetch accessor without invoking it');
  assert.equal(body.children.length, 1,
    'an inherited fetch accessor produces a static bootstrap failure');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_FETCH_UNAVAILABLE');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseInheritedFetchAccessorRejected();


function exerciseFetchPrototypeWalkIsBounded() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    Reflect,
    Date,
    performance: { now: () => 1000 },
    setTimeout() {},
    clearTimeout() {},
    setInterval() {},
    clearInterval() {},
    addEventListener() {},
    removeEventListener() {},
    VEYRA_DECISION_KERNEL_R508: {},
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        throw new Error('host must not be created when fetch prototype traversal is incomplete');
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() {
        throw new Error('panel must not be mounted when fetch prototype traversal is incomplete');
      }
    }
  });
  vm.runInContext(`
    const prototypeChain = Array.from({ length: 65 }, () => ({}));
    let prototypeReads = 0;
    Object.getPrototypeOf = function() {
      prototypeReads += 1;
      return prototypeChain[prototypeReads - 1] || null;
    };
    globalThis.__VEYRA_FETCH_PROTOTYPE_READS = () => prototypeReads;
  `, context);
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.equal(context.__VEYRA_FETCH_PROTOTYPE_READS(), 64,
    'fetch discovery stops after the documented 64 prototype descriptors');
  assert.equal(body.children.length, 1,
    'an overlong prototype chain fails closed with a static bootstrap diagnostic');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_FETCH_UNAVAILABLE');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseFetchPrototypeWalkIsBounded();

function exerciseLifecyclePrototypeWalkStopsOnCycle() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const browserHostApi = {
    createVeyraBrowserShadowHost() {
      return {
        startShadow() { return false; },
        stop() { return false; },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
        tickNow() { return false; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel() {
      return { refresh() { return true; }, destroy() {} };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    Reflect,
    Date,
    performance: { now: () => 1000 },
    fetch: async () => ({ ok: true }),
    setTimeout() {},
    clearTimeout() {},
    setInterval() {},
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: {},
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi
  });
  vm.runInContext(`
    let prototypeReads = 0;
    Object.getPrototypeOf = function(target) {
      prototypeReads += 1;
      return target;
    };
    globalThis.__VEYRA_LIFECYCLE_PROTOTYPE_READS = () => prototypeReads;
  `, context);
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.equal(context.__VEYRA_LIFECYCLE_PROTOTYPE_READS(), 2,
    'add/remove page lifecycle discovery stop at the first repeated prototype');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().shadowAvailable, true,
    'a cyclic optional lifecycle chain does not disable the independent shadow host');
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseLifecyclePrototypeWalkStopsOnCycle();

// Run the maintained entry module with a minimal host seam. The fake host
// invokes the actual getStartContext engine-input provider, so these canaries
// test assertCurrentTurnRosterIdentity itself rather than relying on R245 to
// reject the same payload first.
function exerciseBootstrapIdentityOwnDataBoundary() {
  let activePayload;
  let engineInputCalls = 0;
  let client;
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const engineApi = {
    buildGameClientNativeEngineInput() {
      engineInputCalls += 1;
      return Object.freeze({ built: true });
    }
  };
  const browserHostApi = {
    createVeyraBrowserShadowHost({ getStartContext }) {
      return {
        startShadow(pin) {
          const startContext = getStartContext(pin);
          return startContext.engineInputProvider({
            payload: activePayload,
            pageUserId: startContext.pageUserId,
            myBattleSide: startContext.myBattleSide
          });
        },
        stop() { return true; },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
        tickNow() { return true; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return { refresh() { return true; }, destroy() {} };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    Reflect,
    Date,
    performance: { now: () => 1000 },
    setTimeout() {},
    clearTimeout() {},
    setInterval() {},
    clearInterval() {},
    fetch: async () => ({ ok: true }),
    VEYRA_DECISION_KERNEL_R508: engineApi,
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi
  });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.ok(client, 'the maintained entry mounts the panel client against the host');
  const pin = { pageUserId: '4401', myBattleSide: 'ally' };
  const validPayload = () => ({
    me: { user_id: 4401 },
    turn: { user_id: 4401, side: 'ally', key: 'ally:1' },
    teams: { ally: { players_by_num: { '1': { key: 'ally:1', user_id: 4401 } } } }
  });

  activePayload = validPayload();
  assert.deepEqual(client.startShadow(pin), { built: true });
  assert.equal(engineInputCalls, 1, 'a valid own-data identity chain reaches the Engine builder');

  const accessorCases = [
    ['me.user_id', (payload, getter) => Object.defineProperty(payload.me, 'user_id', {
      configurable: true, enumerable: true, get: getter
    })],
    ['turn.side', (payload, getter) => Object.defineProperty(payload.turn, 'side', {
      configurable: true, enumerable: true, get: getter
    })],
    ['turn.key', (payload, getter) => Object.defineProperty(payload.turn, 'key', {
      configurable: true, enumerable: true, get: getter
    })],
    ['turn.user_id', (payload, getter) => Object.defineProperty(payload.turn, 'user_id', {
      configurable: true, enumerable: true, get: getter
    })],
    ['teams.ally', (payload, getter) => Object.defineProperty(payload.teams, 'ally', {
      configurable: true, enumerable: true, get: getter
    })],
    ['players_by_num slot', (payload, getter) => Object.defineProperty(payload.teams.ally.players_by_num, '1', {
      configurable: true, enumerable: true, get: getter
    })],
    ['mapped row key', (payload, getter) => Object.defineProperty(payload.teams.ally.players_by_num['1'], 'key', {
      configurable: true, enumerable: true, get: getter
    })],
    ['mapped row user_id', (payload, getter) => Object.defineProperty(payload.teams.ally.players_by_num['1'], 'user_id', {
      configurable: true, enumerable: true, get: getter
    })]
  ];
  for (const [label, configure] of accessorCases) {
    activePayload = validPayload();
    let getterCalls = 0;
    const getter = () => { getterCalls += 1; throw new Error(label + ' getter must not execute'); };
    configure(activePayload, getter);
    assert.throws(
      () => client.startShadow(pin),
      error => error?.code === 'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MAPPING_MISMATCH',
      label + ': accessor-backed identity must fail closed at the bootstrap provider boundary'
    );
    assert.equal(getterCalls, 0, label + ': getter remains uninvoked');
    assert.equal(engineInputCalls, 1, label + ': malformed identity never reaches the Engine builder');
  }

  activePayload = validPayload();
  let inheritedGetterCalls = 0;
  delete activePayload.me.user_id;
  const inheritedPrototype = Object.create(Object.prototype);
  Object.defineProperty(inheritedPrototype, 'user_id', {
    configurable: true,
    get() { inheritedGetterCalls += 1; return 4401; }
  });
  Object.setPrototypeOf(activePayload.me, inheritedPrototype);
  assert.throws(
    () => client.startShadow(pin),
    error => error?.code === 'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MAPPING_MISMATCH',
    'an inherited identity field is unavailable to the bootstrap provider'
  );
  assert.equal(inheritedGetterCalls, 0, 'inherited identity getter remains uninvoked');
  assert.equal(engineInputCalls, 1, 'inherited identity cannot reach the Engine builder');
  context.__VEYRA_SHADOW_CONTROLLER_R508__?.destroy();
}
exerciseBootstrapIdentityOwnDataBoundary();

// Start and the polling/status schedulers must use browser methods captured
// from data descriptors during bootstrap, not page-replaced globals.
function exerciseRuntimeApisPinnedAtBootstrap() {
  let client;
  let hostOptions;
  let panelOptions;
  let observedStartContext;
  let performanceReceiverOK = false;
  const performanceObject = {
    now() {
      performanceReceiverOK = this === performanceObject;
      return 4321;
    }
  };
  let abortControllerConstructions = 0;
  class PinnedAbortController extends TestAbortController {
    constructor() {
      super();
      abortControllerConstructions += 1;
    }
  }
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const browserHostApi = {
    createVeyraBrowserShadowHost(options) {
      hostOptions = options;
      return {
        startShadow(pin) {
          observedStartContext = options.getStartContext(pin);
          return true;
        },
        stop() { return true; },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
        tickNow() { return true; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel(options) {
      panelOptions = options;
      client = options.client;
      return { refresh() { return true; }, destroy() {} };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: PinnedAbortController,
    performance: performanceObject,
    __VEYRA_ORIGINAL_PERFORMANCE: performanceObject,
    VEYRA_DECISION_KERNEL_R508: {},
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi
  });
  // Model WindowOrWorkerGlobalScope methods as inherited data methods.
  vm.runInContext(`
    const globalPrototype = Object.getPrototypeOf(globalThis);
    Object.defineProperties(globalPrototype, {
      fetch: {
        configurable: true,
        value: function(url, init) {
          globalThis.__VEYRA_PINNED_FETCH_CALLS =
            (globalThis.__VEYRA_PINNED_FETCH_CALLS || 0) + 1;
          globalThis.__VEYRA_PINNED_FETCH_RECEIVER_OK = this === globalThis;
          globalThis.__VEYRA_PINNED_FETCH_ARGUMENTS_OK =
            url === '/pvp_battle_state.php?match_id=7001&since_log_id=0&fresh=1'
            && init && init.method === 'GET';
          return Promise.resolve({ ok: true });
        }
      },
      setTimeout: {
        configurable: true,
        value: function(callback, delay) {
          globalThis.__VEYRA_PINNED_TIMEOUT_CALLS =
            (globalThis.__VEYRA_PINNED_TIMEOUT_CALLS || 0) + 1;
          globalThis.__VEYRA_PINNED_TIMEOUT_RECEIVER_OK = this === globalThis;
          globalThis.__VEYRA_PINNED_TIMEOUT_DELAY = delay;
          callback();
          return 'timeout-token';
        }
      },
      clearTimeout: {
        configurable: true,
        value: function(token) {
          globalThis.__VEYRA_PINNED_CLEAR_TIMEOUT_CALLS =
            (globalThis.__VEYRA_PINNED_CLEAR_TIMEOUT_CALLS || 0) + 1;
          globalThis.__VEYRA_PINNED_CLEAR_TIMEOUT_RECEIVER_OK = this === globalThis;
          globalThis.__VEYRA_PINNED_CLEAR_TIMEOUT_TOKEN = token;
        }
      },
      setInterval: {
        configurable: true,
        value: function(callback, delay) {
          globalThis.__VEYRA_PINNED_INTERVAL_CALLS =
            (globalThis.__VEYRA_PINNED_INTERVAL_CALLS || 0) + 1;
          globalThis.__VEYRA_PINNED_INTERVAL_RECEIVER_OK = this === globalThis;
          globalThis.__VEYRA_PINNED_INTERVAL_DELAY = delay;
          callback();
          return 'interval-token';
        }
      },
      clearInterval: {
        configurable: true,
        value: function(token) {
          globalThis.__VEYRA_PINNED_CLEAR_INTERVAL_CALLS =
            (globalThis.__VEYRA_PINNED_CLEAR_INTERVAL_CALLS || 0) + 1;
          globalThis.__VEYRA_PINNED_CLEAR_INTERVAL_RECEIVER_OK = this === globalThis;
          globalThis.__VEYRA_PINNED_CLEAR_INTERVAL_TOKEN = token;
        }
      }
    });
  `, context);
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.ok(client, 'the maintained entry mounts a client after capturing its URL APIs');
  assert.strictEqual(hostOptions.URLCtor, URL,
    'the browser host receives the exact URL constructor captured during bootstrap');
  assert.strictEqual(hostOptions.URLSearchParamsCtor, URLSearchParams,
    'the browser host receives the exact URLSearchParams constructor captured during bootstrap');
  assert.equal(typeof hostOptions.fetchImpl, 'function',
    'the browser host receives the data-descriptor fetch implementation captured at bootstrap');
  for (const name of ['setTimeoutImpl', 'clearTimeoutImpl']) {
    assert.equal(typeof hostOptions[name], 'function',
      'the browser host receives the pinned ' + name + ' implementation');
  }
  for (const name of ['setIntervalImpl', 'clearIntervalImpl']) {
    assert.equal(typeof panelOptions[name], 'function',
      'the status panel receives the pinned ' + name + ' implementation');
  }
  assert.equal(typeof hostOptions.nowImpl, 'function',
    'the browser host receives a pinned local clock implementation');

  vm.runInContext(`
    Object.defineProperty(globalThis, 'URL', {
      configurable: true,
      get() {
        globalThis.__VEYRA_TEST_REPLACED_URL_GETS =
          (globalThis.__VEYRA_TEST_REPLACED_URL_GETS || 0) + 1;
        throw new Error('page URL accessor must not execute after bootstrap');
      }
    });
    Object.defineProperty(globalThis, 'URLSearchParams', {
      configurable: true,
      get() {
        globalThis.__VEYRA_TEST_REPLACED_URL_SEARCH_PARAMS_GETS =
          (globalThis.__VEYRA_TEST_REPLACED_URL_SEARCH_PARAMS_GETS || 0) + 1;
        throw new Error('page URLSearchParams accessor must not execute after bootstrap');
      }
    });
    Object.defineProperties(globalThis, {
      fetch: {
        configurable: true,
        get() {
          globalThis.__VEYRA_TEST_REPLACED_FETCH_GETS =
            (globalThis.__VEYRA_TEST_REPLACED_FETCH_GETS || 0) + 1;
          throw new Error('page fetch accessor must not execute after bootstrap');
        }
      },
      setTimeout: {
        configurable: true,
        get() {
          globalThis.__VEYRA_TEST_REPLACED_SET_TIMEOUT_GETS =
            (globalThis.__VEYRA_TEST_REPLACED_SET_TIMEOUT_GETS || 0) + 1;
          throw new Error('page setTimeout accessor must not execute after bootstrap');
        }
      },
      clearTimeout: {
        configurable: true,
        get() {
          globalThis.__VEYRA_TEST_REPLACED_CLEAR_TIMEOUT_GETS =
            (globalThis.__VEYRA_TEST_REPLACED_CLEAR_TIMEOUT_GETS || 0) + 1;
          throw new Error('page clearTimeout accessor must not execute after bootstrap');
        }
      },
      setInterval: {
        configurable: true,
        get() {
          globalThis.__VEYRA_TEST_REPLACED_SET_INTERVAL_GETS =
            (globalThis.__VEYRA_TEST_REPLACED_SET_INTERVAL_GETS || 0) + 1;
          throw new Error('page setInterval accessor must not execute after bootstrap');
        }
      },
      clearInterval: {
        configurable: true,
        get() {
          globalThis.__VEYRA_TEST_REPLACED_CLEAR_INTERVAL_GETS =
            (globalThis.__VEYRA_TEST_REPLACED_CLEAR_INTERVAL_GETS || 0) + 1;
          throw new Error('page clearInterval accessor must not execute after bootstrap');
        }
      },
      performance: {
        configurable: true,
        get() {
          globalThis.__VEYRA_TEST_REPLACED_PERFORMANCE_GETS =
            (globalThis.__VEYRA_TEST_REPLACED_PERFORMANCE_GETS || 0) + 1;
          throw new Error('page performance accessor must not execute after bootstrap');
        }
      },
      AbortController: {
        configurable: true,
        get() {
          globalThis.__VEYRA_TEST_REPLACED_ABORT_CONTROLLER_GETS =
            (globalThis.__VEYRA_TEST_REPLACED_ABORT_CONTROLLER_GETS || 0) + 1;
          throw new Error('page AbortController accessor must not execute after bootstrap');
        }
      }
    });
  `, context);
  assert.equal(client.startShadow({ pageUserId: '4401', myBattleSide: 'ally' }), true,
    'explicit Start uses the constructors pinned at bootstrap');
  assert.equal(observedStartContext.matchId, 7001,
    'the pinned constructor parses the exact supported match URL');
  assert.equal(context.__VEYRA_TEST_REPLACED_URL_GETS, undefined,
    'Start never reads the page-replaced URL accessor');
  assert.equal(context.__VEYRA_TEST_REPLACED_URL_SEARCH_PARAMS_GETS, undefined,
    'Start never reads the page-replaced URLSearchParams accessor');
  const fetchPromise = hostOptions.fetchImpl(
    '/pvp_battle_state.php?match_id=7001&since_log_id=0&fresh=1',
    { method: 'GET' }
  );
  assert.equal(typeof fetchPromise?.then, 'function',
    'the bootstrap-pinned fetch implementation remains callable after replacement');
  assert.equal(context.__VEYRA_PINNED_FETCH_CALLS, 1,
    'the original inherited fetch implementation is called exactly once');
  assert.equal(context.__VEYRA_PINNED_FETCH_RECEIVER_OK, true,
    'the inherited fetch implementation receives the userscript global as its receiver');
  assert.equal(context.__VEYRA_PINNED_FETCH_ARGUMENTS_OK, true,
    'the pinned fetch implementation receives the exact same-origin GET shape');
  assert.equal(context.__VEYRA_TEST_REPLACED_FETCH_GETS, undefined,
    'the page-replaced fetch accessor is never invoked after bootstrap');
  assert.equal(hostOptions.nowImpl(), 4321,
    'the clock uses the exact performance.now function captured before page replacement');
  assert.strictEqual(hostOptions.AbortControllerImpl, PinnedAbortController,
    'the host receives the exact AbortController constructor captured at bootstrap');
  const pinnedAbortController = new hostOptions.AbortControllerImpl();
  assert(pinnedAbortController instanceof PinnedAbortController,
    'the captured AbortController constructor remains callable after global replacement');
  assert.equal(abortControllerConstructions, 1);
  assert.equal(context.__VEYRA_TEST_REPLACED_ABORT_CONTROLLER_GETS, undefined,
    'the page-replaced AbortController accessor is never invoked after bootstrap');
  assert.equal(performanceReceiverOK, true,
    'the pinned performance clock preserves its original receiver');
  hostOptions.setTimeoutImpl(() => {
    context.__VEYRA_PINNED_TIMEOUT_CALLBACK_CALLS =
      (context.__VEYRA_PINNED_TIMEOUT_CALLBACK_CALLS || 0) + 1;
  }, 125);
  hostOptions.clearTimeoutImpl('timeout-token');
  panelOptions.setIntervalImpl(() => {
    context.__VEYRA_PINNED_INTERVAL_CALLBACK_CALLS =
      (context.__VEYRA_PINNED_INTERVAL_CALLBACK_CALLS || 0) + 1;
  }, 1000);
  panelOptions.clearIntervalImpl('interval-token');
  assert.equal(context.__VEYRA_PINNED_TIMEOUT_CALLS, 1);
  assert.equal(context.__VEYRA_PINNED_TIMEOUT_RECEIVER_OK, true);
  assert.equal(context.__VEYRA_PINNED_TIMEOUT_DELAY, 125);
  assert.equal(context.__VEYRA_PINNED_TIMEOUT_CALLBACK_CALLS, 1);
  assert.equal(context.__VEYRA_PINNED_CLEAR_TIMEOUT_CALLS, 1);
  assert.equal(context.__VEYRA_PINNED_CLEAR_TIMEOUT_RECEIVER_OK, true);
  assert.equal(context.__VEYRA_PINNED_CLEAR_TIMEOUT_TOKEN, 'timeout-token');
  assert.equal(context.__VEYRA_PINNED_INTERVAL_CALLS, 1);
  assert.equal(context.__VEYRA_PINNED_INTERVAL_RECEIVER_OK, true);
  assert.equal(context.__VEYRA_PINNED_INTERVAL_DELAY, 1000);
  assert.equal(context.__VEYRA_PINNED_INTERVAL_CALLBACK_CALLS, 1);
  assert.equal(context.__VEYRA_PINNED_CLEAR_INTERVAL_CALLS, 1);
  assert.equal(context.__VEYRA_PINNED_CLEAR_INTERVAL_RECEIVER_OK, true);
  assert.equal(context.__VEYRA_PINNED_CLEAR_INTERVAL_TOKEN, 'interval-token');
  assert.equal(context.__VEYRA_TEST_REPLACED_SET_TIMEOUT_GETS, undefined);
  assert.equal(context.__VEYRA_TEST_REPLACED_CLEAR_TIMEOUT_GETS, undefined);
  assert.equal(context.__VEYRA_TEST_REPLACED_SET_INTERVAL_GETS, undefined);
  assert.equal(context.__VEYRA_TEST_REPLACED_CLEAR_INTERVAL_GETS, undefined);
  assert.equal(context.__VEYRA_TEST_REPLACED_PERFORMANCE_GETS, undefined);
  context.__VEYRA_SHADOW_CONTROLLER_R508__?.destroy();
}
exerciseRuntimeApisPinnedAtBootstrap();

// Navigating away (including entering the back-forward cache) stops the
// running shadow session immediately. Returning to the page never auto-starts.
function exercisePagehideStopsShadowSession() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  let running = false;
  let startCalls = 0;
  let client = null;
  let stopCalls = 0;
  let panelDestroyCalls = 0;
  const browserHostApi = {
    createVeyraBrowserShadowHost() {
      return {
        startShadow() { startCalls += 1; running = true; return true; },
        stop() { stopCalls += 1; const wasRunning = running; running = false; return wasRunning; },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: running }); },
        tickNow() { return false; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return { refresh() { return true; }, destroy() { panelDestroyCalls += 1; } };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    Reflect,
    Date,
    performance: { now: () => 1000 },
    setTimeout() {},
    clearTimeout() {},
    setInterval() {},
    clearInterval() {},
    fetch: async () => ({ ok: true }),
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi,
    addEventListener(name, callback, options) {
      listeners.set(name, { callback, once: options?.once === true });
    },
    removeEventListener(name, callback) {
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    }
  });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed, 'the userscript installs normally when page lifecycle events are available');
  const pagehide = listeners.get('pagehide');
  assert.equal(typeof pagehide?.callback, 'function', 'the userscript observes pagehide');
  assert.equal(pagehide.once, true, 'the pagehide listener is one-shot');
  assert.equal(startCalls, 0, 'installation never starts a shadow session implicitly');
  assert.equal(client.startShadow({ pageUserId: 'test-user', myBattleSide: 'ally' }), true,
    'the test starts through the same explicit panel client path');
  assert.equal(startCalls, 1, 'the host starts only after an explicit Start call');
  assert.equal(running, true);
  assert.equal(listeners.has('pageshow'), false, 'restoration never installs an auto-resume handler');

  const listener = pagehide.callback;
  listener({ persisted: true });
  if (pagehide.once && listeners.get('pagehide') === pagehide) listeners.delete('pagehide');
  assert.equal(stopCalls, 1, 'pagehide stops the in-flight shadow session exactly once');
  assert.equal(running, false, 'pagehide leaves the browser host stopped');
  assert.equal(startCalls, 1, 'pagehide does not start or resume a session');

  installed.destroy();
  assert.equal(listeners.has('pagehide'), false, 'destroy removes any remaining lifecycle listener');
  assert.equal(stopCalls, 2, 'destroy remains idempotently safe after pagehide');
  assert.equal(panelDestroyCalls, 1, 'normal teardown still destroys the status panel');
}
exercisePagehideStopsShadowSession();

// A hostile page cannot execute an accessor when the entry looks up its
// Window lifecycle method. The shadow panel may still initialize, but no
// page-controlled callback is trusted or invoked during bootstrap.
function exerciseLifecycleMethodAccessorBoundary() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        return {
          startShadow() { return true; }, stop() { return true; },
          getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
          tickNow() { return false; }
        };
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() { return { refresh() { return true; }, destroy() {} }; }
    }
  };
  Object.defineProperty(sandbox, 'addEventListener', {
    configurable: true,
    get() { getterCalls += 1; throw new Error('page lifecycle accessor must not execute'); }
  });
  const context = vm.createContext(sandbox);
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.equal(getterCalls, 0, 'the userscript never reads a page-defined lifecycle accessor');
  assert.ok(context.__VEYRA_SHADOW_CONTROLLER_R508__,
    'the optional lifecycle hook does not block the locked shadow panel when unavailable');
  context.__VEYRA_SHADOW_CONTROLLER_R508__.destroy();
}
exerciseLifecycleMethodAccessorBoundary();


 
// destroy() removes a still-registered pagehide callback before navigation.
// Retaining and invoking the old callback afterwards must be inert.
function exerciseDestroyBeforePagehideRemovesListener() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  let client = null;
  let running = false;
  let startCalls = 0;
  let stopCalls = 0;
  let panelDestroyCalls = 0;
  const browserHostApi = {
    createVeyraBrowserShadowHost() {
      return {
        startShadow() { startCalls += 1; running = true; return true; },
        stop() { stopCalls += 1; const wasRunning = running; running = false; return wasRunning; },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: running }); },
        tickNow() { return false; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return { refresh() { return true; }, destroy() { panelDestroyCalls += 1; } };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    Reflect,
    Date,
    performance: { now: () => 1000 },
    setTimeout() {},
    clearTimeout() {},
    setInterval() {},
    clearInterval() {},
    fetch: async () => ({ ok: true }),
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi,
    addEventListener(name, callback, options) {
      listeners.set(name, { callback, once: options?.once === true });
    },
    removeEventListener(name, callback) {
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    }
  });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  const pagehide = listeners.get('pagehide');
  assert.equal(typeof pagehide?.callback, 'function');
  const retainedCallback = pagehide.callback;

  client.startShadow({ pageUserId: 'test-user', myBattleSide: 'ally' });
  assert.equal(startCalls, 1);
  assert.equal(running, true);
  assert.equal(installed.destroy(), true);
  assert.equal(listeners.has('pagehide'), false,
    'destroy removes a still-registered pagehide listener before the event');
  assert.equal(stopCalls, 1);
  assert.equal(running, false);
  assert.equal(panelDestroyCalls, 1);

  retainedCallback({ persisted: true });
  assert.equal(stopCalls, 1,
    'a retained pagehide callback cannot stop the host after controller destruction');
  assert.equal(startCalls, 1, 'teardown never restarts the shadow host');
}
exerciseDestroyBeforePagehideRemovesListener();

// If removeEventListener is accessor-shadowed, do not register pagehide at all,
// even when addEventListener is otherwise callable.
function exerciseRemoveLifecycleMethodAccessorBoundary() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  let addCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        return {
          startShadow() { return true; }, stop() { return true; },
          getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
          tickNow() { return false; }
        };
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() { return { refresh() { return true; }, destroy() {} }; }
    },
    addEventListener() { addCalls += 1; }
  };
  Object.defineProperty(sandbox, 'removeEventListener', {
    configurable: true,
    get() { getterCalls += 1; throw new Error('page removeEventListener accessor must not execute'); }
  });
  const context = vm.createContext(sandbox);
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.equal(getterCalls, 0, 'the userscript never reads a page-defined removeEventListener accessor');
  assert.equal(addCalls, 0, 'pagehide is disabled unless both safe lifecycle methods are available');
  assert.ok(context.__VEYRA_SHADOW_CONTROLLER_R508__);
  context.__VEYRA_SHADOW_CONTROLLER_R508__.destroy();
}
exerciseRemoveLifecycleMethodAccessorBoundary();

// If the Window refuses the final install-sentinel definition after the
// host, panel timer and pagehide listener are installed, bootstrap must roll
// back every partial resource and leave only a static, redacted failure alert.
function exerciseInstallSentinelRegistrationFailureRollsBack() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  const clearedIntervals = [];
  const activeIntervals = new Map();
  const testState = { hostStopCalls: 0, panelDestroyCalls: 0, fetchCalls: 0 };
  let pagehideCallback = null;
  let nextInterval = 0;
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    fetch: async () => ({ ok: true }),
    TextEncoder,
    AbortController: TestAbortController,
    performance: { now: () => 1000 },
    fetch: async () => {
      testState.fetchCalls += 1;
      throw new Error('unexpected request during bootstrap rollback');
    },
    setInterval(callback, delay) {
      const handle = ++nextInterval;
      activeIntervals.set(handle, { callback, delay });
      return handle;
    },
    clearInterval(handle) {
      clearedIntervals.push(handle);
      activeIntervals.delete(handle);
    },
    setTimeout: () => ++nextInterval,
    clearTimeout: () => {},
    addEventListener(name, callback, options) {
      listeners.set(name, { callback, once: options?.once === true });
      if (name === 'pagehide') pagehideCallback = callback;
    },
    removeEventListener(name, callback) {
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    },
    __VEYRA_REGISTRATION_FAILURE_TEST_STATE: testState
  });

  const patchPrelude = [
    '(() => {',
    '  const nativeDefine = Object.defineProperty;',
    '  Object.defineProperty = function(target, key, descriptor) {',
    "    if (target === globalThis && key === '__VEYRA_SHADOW_CONTROLLER_R508__') {",
    "      throw new TypeError('simulated page-global install registration failure');",
    '    }',
    '    const result = Reflect.apply(nativeDefine, Object, [target, key, descriptor]);',
    "    if (target === globalThis && key === '__VEYRA_BROWSER_SHADOW_HOST_R508') {",
    '      const api = descriptor.value;',
    '      const wrapped = Object.freeze({',
    '        ...api,',
    '        createVeyraBrowserShadowHost(options) {',
    '          const host = api.createVeyraBrowserShadowHost(options);',
    '          return Object.freeze({',
    '            getStatus: (...args) => host.getStatus(...args),',
    '            startShadow: (...args) => host.startShadow(...args),',
    '            tickNow: (...args) => host.tickNow(...args),',
    '            stop(...args) {',
    '              globalThis.__VEYRA_REGISTRATION_FAILURE_TEST_STATE.hostStopCalls += 1;',
    '              host.stop(...args);',
    "              throw new Error('PRIVATE_HOST_STOP_FAILURE');",
    '            }',
    '          });',
    '        }',
    '      });',
    '      Reflect.apply(nativeDefine, Object, [target, key, {',
    '        value: wrapped, configurable: true, enumerable: false, writable: false',
    '      }]);',
    '    }',
    "    if (target === globalThis && key === '__VEYRA_STATUS_PANEL_R508') {",
    '      const api = descriptor.value;',
    '      const wrapped = Object.freeze({',
    '        ...api,',
    '        mountVeyraStatusPanel(options) {',
    '          const panel = api.mountVeyraStatusPanel(options);',
    '          return Object.freeze({',
    '            element: panel.element,',
    '            refresh: (...args) => panel.refresh(...args),',
    '            destroy() {',
    '              globalThis.__VEYRA_REGISTRATION_FAILURE_TEST_STATE.panelDestroyCalls += 1;',
    '              panel.destroy();',
    "              throw new Error('PRIVATE_PANEL_DESTROY_FAILURE');",
    '            }',
    '          });',
    '        }',
    '      });',
    '      Reflect.apply(nativeDefine, Object, [target, key, {',
    '        value: wrapped, configurable: true, enumerable: false, writable: false',
    '      }]);',
    '    }',
    '    return result;',
    '  };',
    '})();'
  ].join('\n');
  vm.runInContext(patchPrelude, context);
  vm.runInContext(bundle, context, { timeout: 30000 });

  assert.equal(body.children.length, 1,
    'the failed partial mount is removed and replaced by one static failure alert');
  const fallback = body.children[0];
  assert.equal(fallback.attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_INSTALL_REGISTRATION_FAILED');
  const visibleText = fallback.children[0].children.map(child => child.textContent).join(' ');
  assert.match(visibleText, /No game action was taken/);
  assert.equal(visibleText.includes('PRIVATE_HOST_STOP_FAILURE'), false);
  assert.equal(visibleText.includes('PRIVATE_PANEL_DESTROY_FAILURE'), false);
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
    'a controller is not exposed when its duplicate-install handle could not be registered');
  assert.equal(testState.hostStopCalls, 1,
    'registration failure attempts Stop even when the host teardown reports an error');
  assert.equal(testState.panelDestroyCalls, 1,
    'registration failure destroys the panel even when its teardown reports an error');
  assert.equal(clearedIntervals.length, 1,
    'panel destruction clears its live status refresh timer');
  assert.equal(activeIntervals.size, 0,
    'no panel refresh callback is left scheduled after rollback');
  assert.equal(listeners.has('pagehide'), false,
    'registration failure removes the already-installed pagehide listener');
  assert.equal(testState.fetchCalls, 0,
    'bootstrap rollback sends no state request or action request');
  assert.equal(typeof pagehideCallback, 'function',
    'the failure was injected after the pagehide listener was registered');
  pagehideCallback({ persisted: true });
  assert.equal(testState.hostStopCalls, 1,
    'a retained pagehide callback is inert after the failed installation is destroyed');
}
exerciseInstallSentinelRegistrationFailureRollsBack();

for (const testCase of invalidContexts) exerciseInvalidStart(testCase);

process.stdout.write(
  'Installed userscript page-context boundary passed (' + invalidContexts.length
    + ' URL fail-closed cases + 6 getter-safety cases)\n');
