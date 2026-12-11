'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { URL, URLSearchParams } = require('node:url');
const { TextEncoder } = require('node:util');
const { execFileSync } = require('node:child_process');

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
    AbortController,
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

for (const testCase of invalidContexts) exerciseInvalidStart(testCase);

process.stdout.write(
  'Installed userscript page-context boundary passed (' + invalidContexts.length + ' fail-closed cases)\n'
);
