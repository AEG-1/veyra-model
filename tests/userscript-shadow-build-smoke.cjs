'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { URL, URLSearchParams } = require('node:url');
const { TextEncoder } = require('node:util');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
global.__require = id => require(path.join(root, id));
const R244 = require('../runtime/adapters/game_client_state_adapter_research244.js');
const builder = path.join(root, 'scripts/build-userscript.js');
const outputPath = path.join(root, 'dist/veyra-shadow-controller-r508.user.js');
execFileSync(process.execPath, [builder], { cwd: root, stdio: 'pipe' });
const bundle = fs.readFileSync(outputPath, 'utf8');

const metadataEnd = bundle.indexOf('// ==/UserScript==');
assert.ok(bundle.startsWith('// ==UserScript==\\n') && metadataEnd > 0,
  'the installable shadow artifact begins with one userscript metadata block');
const metadata = bundle.slice(0, metadataEnd + '// ==/UserScript=='.length);
const metadataValues = name => [...metadata.matchAll(new RegExp('^\\\\/\\\\/ @' + name + '\\s+(.+)
  '// ==UserScript==',
  '// @match        https://demonicscans.org/pvp_battle.php*',
  '// @grant        none',
  'VEYRA_DECISION_KERNEL_R508',
  'createVeyraBrowserShadowHost',
  'mountVeyraStatusPanel',
  'data-veyra-account-pin',
  'data-veyra-side-pin',
  'Read-only shadow mode',
  '__VEYRA_SHADOW_CONTROLLER_R508__'
]) {
  assert.ok(bundle.includes(marker), 'userscript bundle contains ' + marker);
}
assert.match(bundle, /productionSubmissionEnabled:\s*false/);
assert.match(bundle, /activationAuthorized:\s*false/);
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

function makeBattlePayload({
  meUserId = 'another-account',
  turnUserId = meUserId,
  turnSide = 'ally',
  teamMode = false
} = {}) {
  const playersPerSide = teamMode ? 5 : 1;
  const teams = {};
  for (const side of ['ally', 'enemy']) {
    const players = {};
    for (let slot = 1; slot <= playersPerSide; slot += 1) {
      const viewerActor = side === 'ally' && slot === 1;
      players[String(slot)] = {
        key: side + ':' + slot,
        alive: true,
        hp: 100,
        hp_max: 100,
        shield: 0,
        role: viewerActor ? 'Paladin' : 'Warrior',
        tokens: 10,
        ...(viewerActor ? {
          advanced_class_name: 'Paladin',
          tokens_max: 20,
          advanced_resource: 0,
          advanced_resource_max: 100,
          advanced_resource_name: 'Oath'
        } : {})
      };
    }
    teams[side] = { players_by_num: players };
  }

  // Ironclad Strike is used only in the synthetic 5v5 fixture. Its Paladin
  // Oath readiness has an explicit R182 5v5 pair; the solo fixture continues
  // to use the previously validated Judgment Bash case.
  const skillName = teamMode ? 'Ironclad Strike' : 'Judgment Bash';
  const skillCost = teamMode ? 6 : 5;
  return {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: meUserId,
      in_match: true,
      alive: true,
      tokens: 10,
      advanced_resource: 0,
      advanced_resource_max: 100,
      advanced_resource_name: 'Oath',
      skills: [{
        id: 'live-skill-0', name: skillName, target: 'enemy', cost: skillCost,
        resource_cost: 0, requires_full_resource: 0
      }]
    },
    turn: { user_id: turnUserId, side: turnSide, key: turnSide + ':1' },
    teams,
    last_log_id: 0,
    new_logs: []
  };
}

async function runScenario({ meUserId, turnUserId, turnSide, pinAccountId, pinSide, teamMode = false,
  expectedStatus = 'not_ready', expectedEligibilityReason = null, seedSyntheticProfile = true }) {
  const body = new Element('body');
  const doc = { body, createElement: tag => new Element(tag) };
  const location = { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' };
  const fetchCalls = [];
  const prompts = [];
  const engineModes = [];
  const enginePageUserIdTypes = [];
  const responsePayload = makeBattlePayload({ meUserId, turnUserId, turnSide, teamMode });
  let timerSequence = 0;
  const timers = new Map();
  const intervals = new Map();
  const context = vm.createContext({
    document: doc,
    location,
    __veyraStateFixtureJson: JSON.stringify(responsePayload),
    URL,
    URLSearchParams,
    AbortController,
    TextEncoder,
    AbortController,
    performance: { now: () => 1000 },
    fetch: async (url, options = {}) => {
      fetchCalls.push({ url: String(url), options: { ...options } });
      return {
        ok: true,
        status: 200,
        redirected: false,
        type: 'basic',
        url: String(url),
        json: async () => vm.runInContext('JSON.parse(__veyraStateFixtureJson)', context)
      };
    },
    prompt: message => {
      prompts.push(String(message));
      throw new Error('native browser prompts are not part of the VEYRA Start flow');
    },
    setTimeout: callback => {
      const id = ++timerSequence;
      timers.set(id, callback);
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
  vm.runInContext(bundle.slice(0, wrappersStart), context, { timeout: 20000 });
  const canonicalEngineApi = context.VEYRA_DECISION_KERNEL_R508;
  assert.ok(canonicalEngineApi, 'the canonical browser decision kernel is loaded');
  if (seedSyntheticProfile) {
    const syntheticEngineApi = Object.create(canonicalEngineApi);
    Object.defineProperty(syntheticEngineApi, 'buildGameClientNativeEngineInputResearch244', {
      value: options => {
        const input = canonicalEngineApi.buildGameClientNativeEngineInputResearch244(options);
        engineModes.push(input.context?.mode ?? null);
        enginePageUserIdTypes.push(typeof options.pageUserId);
        return {
          ...input,
          roster: input.roster.map(unit => ({
            ...unit,
            // Explicit synthetic combat-profile inputs for the positive
            // controlled fixture only; these are not R244 source claims.
            chaosMarks: 0,
            resource: 0,
            tokensMax: 20,
            attackCore: 50,
            attackEquipment: 0,
            petAttackContribution: 0,
            defenseCore: 10,
            defenseEquipment: 0,
            petDefenseContribution: 0,
            petDefenseRaw: 0,
            critMultiplier: 1.5
          }))
        };
      }
    });
    Object.defineProperty(context, 'VEYRA_DECISION_KERNEL_R508', {
      value: syntheticEngineApi, configurable: true, enumerable: true, writable: false
    });
  }

  // Execute only the generated host wrapper and userscript entry. Only the
  // positive fixture receives a test-only profile override; profileless runs
  // exercise the canonical R244 output unchanged. No production source/build changes.
  vm.runInContext(bundle.slice(wrappersStart), context, { timeout: 20000 });
  assert.equal(body.children.length, 1, 'the userscript mounts one isolated panel');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed, 'the bootstrap installs a teardown/status handle');
  assert.equal(installed.getStatus().shadowAvailable, true);
  assert.equal(installed.getStatus().productionSubmissionEnabled, false);
  assert.equal(installed.getStatus().activationAuthorized, false);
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
  assert.ok(startShadow && productionStart);
  assert.equal(productionStart.disabled, true, 'production Start remains disabled');
  assert.equal(startShadow.disabled, true, 'shadow Start requires an explicit account and side pin');
  accountInput.value = String(pinAccountId ?? '');
  sideSelect.value = String(pinSide ?? '');
  installed.refresh();
  assert.equal(startShadow.disabled, false, 'valid in-panel pins enable shadow Start');
  startShadow.click();
  assert.equal(prompts.length, 0, 'native browser prompts are never used for identity pinning');
  assert.equal(accountInput.value, '', 'successful Start clears the account ID from the UI');
  assert.equal(sideSelect.value, '', 'successful Start clears the side pin from the UI');
  let observedStatus = installed.getStatus();
  for (let attempt = 0; attempt < 20
      && !observedStatus.lastResult && !observedStatus.lastError; attempt += 1) {
    await new Promise(resolve => setImmediate(resolve));
    observedStatus = installed.getStatus();
  }
  assert.equal(fetchCalls.length, 1, 'one initial state read follows explicit start');
  assert.ok(observedStatus.lastResult || observedStatus.lastError,
    'the poller must publish either an eligibility result or a sanitized failure; status=' + JSON.stringify(observedStatus));
  if (expectedStatus === 'missing_profile') {
    assert.equal(observedStatus.lastResult, null,
      'profileless state does not produce a shadow decision');
    assert.ok(['DETERMINISTIC_INPUT_INCOMPLETE', 'STRATEGY_CHAOS_MARK_STATE_INVALID']
      .includes(observedStatus.lastError?.code),
      'profileless state stops on a fixed missing-input diagnostic; status=' + JSON.stringify(observedStatus));
  } else {
    assert.equal(observedStatus.lastError, null,
      'the account/side pin is assessed from fresh state without an internal runtime error; status=' + JSON.stringify(observedStatus));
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
  assert.equal(installed.getStatus().activationAuthorized, false);
  if (expectedStatus === 'missing_profile') {
    assert.equal(installed.getStatus().lastResult, null,
      'missing source-backed profile inputs never produce a selected or candidate result');
    assert.ok(['DETERMINISTIC_INPUT_INCOMPLETE', 'STRATEGY_CHAOS_MARK_STATE_INVALID']
      .includes(installed.getStatus().lastError?.code));
    assert.deepEqual(Object.keys(installed.getStatus().lastError || {}).sort(), ['code'],
      'the surfaced profileless failure contains only its fixed symbolic code');
    assert.equal(JSON.stringify(installed.getStatus()).includes('attackCore'), false,
      'missing model field names are not surfaced in the installed status');
    assert.equal(installed.getStatus().requestSent, false);
  } else if (expectedStatus === 'shadow_only' || expectedStatus === 'team_shadow_only') {
    const result = installed.getStatus().lastResult;
    assert.equal(result?.status, 'shadow_only',
      'the matched account/turn/side fixture reaches the maintained R245 Engine and returns a shadow-only decision');
    assert.equal(result?.actorTurnStatus, 'current_viewer_actor_verified');
    assert.equal(result?.candidateAvailability, 'available',
      'the canonical R385/R423/R447 provider generated a legal candidate');
    assert.equal(result?.candidateSetStatus, 'verified_complete');
    assert.ok(result?.legalActionCount > 0, 'positive fixture generated at least one native candidate');
    assert.equal(result?.selectedAction.status, 'selected',
      'the maintained R455 decision policy selected a generated candidate');
    assert.deepEqual({ ...result?.requestOutcome }, { status: 'disabled', requestSent: false },
      'production submission remains disabled after the successful shadow decision');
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
    }
  }
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(fetchCalls.some(call => {
    const url = new URL(call.url);
    return url.origin !== 'https://demonicscans.org'
      || url.pathname === '/pvp_battle_action.php'
      || /matchmaking/i.test(url.pathname);
  }), false, 'the positive and negative browser paths never leave the same-origin state-read route');

  installed.destroy();
  assert.equal(body.children.length, 0, 'teardown removes the panel mount');
  assert.equal(timers.size, 0, 'teardown cancels the poller timer');
  assert.equal(intervals.size, 0, 'teardown cancels panel refresh');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
    'teardown releases the duplicate-install guard');
  return { fetchCalls, prompts, engineModes, enginePageUserIdTypes };
}

async function main() {
  // R244 preserves an explicitly present native token maximum and derives
  // only roster-complete 1v1/5v5 modes. Missing tokens_max stays unknown.
  const matchedPayload = makeBattlePayload({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally'
  });
  const bridged = R244.buildGameClientNativeEngineInputResearch244({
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
  assert.equal(bridgedActor.sourceFieldStates.tokens_max, 'present');

  const absentMaximumPayload = structuredClone(matchedPayload);
  delete absentMaximumPayload.teams.ally.players_by_num['1'].tokens_max;
  const absentMaximumBridge = R244.buildGameClientNativeEngineInputResearch244({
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
  const teamBridge = R244.buildGameClientNativeEngineInputResearch244({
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
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally',
    pinAccountId: 'different-user',
    pinSide: 'ally'
  });
  assert.equal(accountMismatch.prompts.length, 0);

  const sideMismatch = await runScenario({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'enemy',
    pinAccountId: 'authenticated-user',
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
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally',
    pinAccountId: 'authenticated-user',
    pinSide: 'ally',
    seedSyntheticProfile: false,
    expectedStatus: 'missing_profile'
  });
  assert.equal(profilelessMatch.prompts.length, 0);

  const teamMatch = await runScenario({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally',
    pinAccountId: 'authenticated-user',
    pinSide: 'ally',
    teamMode: true,
    expectedStatus: 'team_shadow_only'
  });
  assert.equal(teamMatch.prompts.length, 0);
  assert.ok(teamMatch.engineModes.includes('team'),
    'the installed userscript reaches the maintained R245 path with exact R244 team mode');

  const positiveMatch = await runScenario({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally',
    pinAccountId: 'authenticated-user',
    pinSide: 'ally',
    expectedStatus: 'shadow_only'
  });
  assert.equal(positiveMatch.prompts.length, 0);

  console.log('Shadow userscript build smoke passed: in-panel numeric/string identity pin, explicit ally/enemy pin, no native prompts, successful pin clearing, positive synthetic solo and 5v5 team, wrong/noncanonical/unsafe numeric identity gates, profileless matched-turn fail-closed diagnostics, same-origin GET-only, production lock, duplicate guard and teardown');

}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
, 'gm'))]
  .map(match => match[1].trim());
assert.deepEqual(metadataValues('match'), ['https://demonicscans.org/pvp_battle.php*'],
  'the development userscript is scoped to exactly the supported battle page');
assert.deepEqual(metadataValues('grant'), ['none'],
  'the development userscript requests no privileged userscript APIs');
assert.deepEqual(metadataValues('connect'), ['none'],
  'the development userscript declares no cross-origin host access');
assert.deepEqual(metadataValues('run-at'), ['document-idle']);
assert.equal(metadataValues('name').length, 1);
assert.equal(metadataValues('version').length, 1);
assert.equal(metadataValues('noframes').length, 0,
  'the noframes directive is a flag, not a value');
assert.equal((metadata.match(/^\\/\\/ @noframes$/gm) || []).length, 1);
assert.doesNotMatch(metadata, /^\\/\\/ @(?:require|resource|include|exclude|downloadURL|updateURL)\\b/m,
  'the shadow artifact has no external script, resource, broad include or auto-update source');

for (const marker of [
  '// ==UserScript==',
  '// @match        https://demonicscans.org/pvp_battle.php*',
  '// @grant        none',
  'VEYRA_DECISION_KERNEL_R508',
  'createVeyraBrowserShadowHost',
  'mountVeyraStatusPanel',
  'data-veyra-account-pin',
  'data-veyra-side-pin',
  'Read-only shadow mode',
  '__VEYRA_SHADOW_CONTROLLER_R508__'
]) {
  assert.ok(bundle.includes(marker), 'userscript bundle contains ' + marker);
}
assert.match(bundle, /productionSubmissionEnabled:\s*false/);
assert.match(bundle, /activationAuthorized:\s*false/);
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

function makeBattlePayload({
  meUserId = 'another-account',
  turnUserId = meUserId,
  turnSide = 'ally',
  teamMode = false
} = {}) {
  const playersPerSide = teamMode ? 5 : 1;
  const teams = {};
  for (const side of ['ally', 'enemy']) {
    const players = {};
    for (let slot = 1; slot <= playersPerSide; slot += 1) {
      const viewerActor = side === 'ally' && slot === 1;
      players[String(slot)] = {
        key: side + ':' + slot,
        alive: true,
        hp: 100,
        hp_max: 100,
        shield: 0,
        role: viewerActor ? 'Paladin' : 'Warrior',
        tokens: 10,
        ...(viewerActor ? {
          advanced_class_name: 'Paladin',
          tokens_max: 20,
          advanced_resource: 0,
          advanced_resource_max: 100,
          advanced_resource_name: 'Oath'
        } : {})
      };
    }
    teams[side] = { players_by_num: players };
  }

  // Ironclad Strike is used only in the synthetic 5v5 fixture. Its Paladin
  // Oath readiness has an explicit R182 5v5 pair; the solo fixture continues
  // to use the previously validated Judgment Bash case.
  const skillName = teamMode ? 'Ironclad Strike' : 'Judgment Bash';
  const skillCost = teamMode ? 6 : 5;
  return {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: meUserId,
      in_match: true,
      alive: true,
      tokens: 10,
      advanced_resource: 0,
      advanced_resource_max: 100,
      advanced_resource_name: 'Oath',
      skills: [{
        id: 'live-skill-0', name: skillName, target: 'enemy', cost: skillCost,
        resource_cost: 0, requires_full_resource: 0
      }]
    },
    turn: { user_id: turnUserId, side: turnSide, key: turnSide + ':1' },
    teams,
    last_log_id: 0,
    new_logs: []
  };
}

async function runScenario({ meUserId, turnUserId, turnSide, pinAccountId, pinSide, teamMode = false,
  expectedStatus = 'not_ready', expectedEligibilityReason = null, seedSyntheticProfile = true }) {
  const body = new Element('body');
  const doc = { body, createElement: tag => new Element(tag) };
  const location = { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' };
  const fetchCalls = [];
  const prompts = [];
  const engineModes = [];
  const enginePageUserIdTypes = [];
  const responsePayload = makeBattlePayload({ meUserId, turnUserId, turnSide, teamMode });
  let timerSequence = 0;
  const timers = new Map();
  const intervals = new Map();
  const context = vm.createContext({
    document: doc,
    location,
    __veyraStateFixtureJson: JSON.stringify(responsePayload),
    URL,
    URLSearchParams,
    AbortController,
    TextEncoder,
    AbortController,
    performance: { now: () => 1000 },
    fetch: async (url, options = {}) => {
      fetchCalls.push({ url: String(url), options: { ...options } });
      return {
        ok: true,
        status: 200,
        redirected: false,
        type: 'basic',
        url: String(url),
        json: async () => vm.runInContext('JSON.parse(__veyraStateFixtureJson)', context)
      };
    },
    prompt: message => {
      prompts.push(String(message));
      throw new Error('native browser prompts are not part of the VEYRA Start flow');
    },
    setTimeout: callback => {
      const id = ++timerSequence;
      timers.set(id, callback);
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
  vm.runInContext(bundle.slice(0, wrappersStart), context, { timeout: 20000 });
  const canonicalEngineApi = context.VEYRA_DECISION_KERNEL_R508;
  assert.ok(canonicalEngineApi, 'the canonical browser decision kernel is loaded');
  if (seedSyntheticProfile) {
    const syntheticEngineApi = Object.create(canonicalEngineApi);
    Object.defineProperty(syntheticEngineApi, 'buildGameClientNativeEngineInputResearch244', {
      value: options => {
        const input = canonicalEngineApi.buildGameClientNativeEngineInputResearch244(options);
        engineModes.push(input.context?.mode ?? null);
        enginePageUserIdTypes.push(typeof options.pageUserId);
        return {
          ...input,
          roster: input.roster.map(unit => ({
            ...unit,
            // Explicit synthetic combat-profile inputs for the positive
            // controlled fixture only; these are not R244 source claims.
            chaosMarks: 0,
            resource: 0,
            tokensMax: 20,
            attackCore: 50,
            attackEquipment: 0,
            petAttackContribution: 0,
            defenseCore: 10,
            defenseEquipment: 0,
            petDefenseContribution: 0,
            petDefenseRaw: 0,
            critMultiplier: 1.5
          }))
        };
      }
    });
    Object.defineProperty(context, 'VEYRA_DECISION_KERNEL_R508', {
      value: syntheticEngineApi, configurable: true, enumerable: true, writable: false
    });
  }

  // Execute only the generated host wrapper and userscript entry. Only the
  // positive fixture receives a test-only profile override; profileless runs
  // exercise the canonical R244 output unchanged. No production source/build changes.
  vm.runInContext(bundle.slice(wrappersStart), context, { timeout: 20000 });
  assert.equal(body.children.length, 1, 'the userscript mounts one isolated panel');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed, 'the bootstrap installs a teardown/status handle');
  assert.equal(installed.getStatus().shadowAvailable, true);
  assert.equal(installed.getStatus().productionSubmissionEnabled, false);
  assert.equal(installed.getStatus().activationAuthorized, false);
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
  assert.ok(startShadow && productionStart);
  assert.equal(productionStart.disabled, true, 'production Start remains disabled');
  assert.equal(startShadow.disabled, true, 'shadow Start requires an explicit account and side pin');
  accountInput.value = String(pinAccountId ?? '');
  sideSelect.value = String(pinSide ?? '');
  installed.refresh();
  assert.equal(startShadow.disabled, false, 'valid in-panel pins enable shadow Start');
  startShadow.click();
  assert.equal(prompts.length, 0, 'native browser prompts are never used for identity pinning');
  assert.equal(accountInput.value, '', 'successful Start clears the account ID from the UI');
  assert.equal(sideSelect.value, '', 'successful Start clears the side pin from the UI');
  let observedStatus = installed.getStatus();
  for (let attempt = 0; attempt < 20
      && !observedStatus.lastResult && !observedStatus.lastError; attempt += 1) {
    await new Promise(resolve => setImmediate(resolve));
    observedStatus = installed.getStatus();
  }
  assert.equal(fetchCalls.length, 1, 'one initial state read follows explicit start');
  assert.ok(observedStatus.lastResult || observedStatus.lastError,
    'the poller must publish either an eligibility result or a sanitized failure; status=' + JSON.stringify(observedStatus));
  if (expectedStatus === 'missing_profile') {
    assert.equal(observedStatus.lastResult, null,
      'profileless state does not produce a shadow decision');
    assert.ok(['DETERMINISTIC_INPUT_INCOMPLETE', 'STRATEGY_CHAOS_MARK_STATE_INVALID']
      .includes(observedStatus.lastError?.code),
      'profileless state stops on a fixed missing-input diagnostic; status=' + JSON.stringify(observedStatus));
  } else {
    assert.equal(observedStatus.lastError, null,
      'the account/side pin is assessed from fresh state without an internal runtime error; status=' + JSON.stringify(observedStatus));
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
  assert.equal(installed.getStatus().activationAuthorized, false);
  if (expectedStatus === 'missing_profile') {
    assert.equal(installed.getStatus().lastResult, null,
      'missing source-backed profile inputs never produce a selected or candidate result');
    assert.ok(['DETERMINISTIC_INPUT_INCOMPLETE', 'STRATEGY_CHAOS_MARK_STATE_INVALID']
      .includes(installed.getStatus().lastError?.code));
    assert.deepEqual(Object.keys(installed.getStatus().lastError || {}).sort(), ['code'],
      'the surfaced profileless failure contains only its fixed symbolic code');
    assert.equal(JSON.stringify(installed.getStatus()).includes('attackCore'), false,
      'missing model field names are not surfaced in the installed status');
    assert.equal(installed.getStatus().requestSent, false);
  } else if (expectedStatus === 'shadow_only' || expectedStatus === 'team_shadow_only') {
    const result = installed.getStatus().lastResult;
    assert.equal(result?.status, 'shadow_only',
      'the matched account/turn/side fixture reaches the maintained R245 Engine and returns a shadow-only decision');
    assert.equal(result?.actorTurnStatus, 'current_viewer_actor_verified');
    assert.equal(result?.candidateAvailability, 'available',
      'the canonical R385/R423/R447 provider generated a legal candidate');
    assert.equal(result?.candidateSetStatus, 'verified_complete');
    assert.ok(result?.legalActionCount > 0, 'positive fixture generated at least one native candidate');
    assert.equal(result?.selectedAction.status, 'selected',
      'the maintained R455 decision policy selected a generated candidate');
    assert.deepEqual({ ...result?.requestOutcome }, { status: 'disabled', requestSent: false },
      'production submission remains disabled after the successful shadow decision');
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
    }
  }
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(fetchCalls.some(call => {
    const url = new URL(call.url);
    return url.origin !== 'https://demonicscans.org'
      || url.pathname === '/pvp_battle_action.php'
      || /matchmaking/i.test(url.pathname);
  }), false, 'the positive and negative browser paths never leave the same-origin state-read route');

  installed.destroy();
  assert.equal(body.children.length, 0, 'teardown removes the panel mount');
  assert.equal(timers.size, 0, 'teardown cancels the poller timer');
  assert.equal(intervals.size, 0, 'teardown cancels panel refresh');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
    'teardown releases the duplicate-install guard');
  return { fetchCalls, prompts, engineModes, enginePageUserIdTypes };
}

async function main() {
  // R244 preserves an explicitly present native token maximum and derives
  // only roster-complete 1v1/5v5 modes. Missing tokens_max stays unknown.
  const matchedPayload = makeBattlePayload({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally'
  });
  const bridged = R244.buildGameClientNativeEngineInputResearch244({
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
  assert.equal(bridgedActor.sourceFieldStates.tokens_max, 'present');

  const absentMaximumPayload = structuredClone(matchedPayload);
  delete absentMaximumPayload.teams.ally.players_by_num['1'].tokens_max;
  const absentMaximumBridge = R244.buildGameClientNativeEngineInputResearch244({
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
  const teamBridge = R244.buildGameClientNativeEngineInputResearch244({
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
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally',
    pinAccountId: 'different-user',
    pinSide: 'ally'
  });
  assert.equal(accountMismatch.prompts.length, 0);

  const sideMismatch = await runScenario({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'enemy',
    pinAccountId: 'authenticated-user',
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
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally',
    pinAccountId: 'authenticated-user',
    pinSide: 'ally',
    seedSyntheticProfile: false,
    expectedStatus: 'missing_profile'
  });
  assert.equal(profilelessMatch.prompts.length, 0);

  const teamMatch = await runScenario({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally',
    pinAccountId: 'authenticated-user',
    pinSide: 'ally',
    teamMode: true,
    expectedStatus: 'team_shadow_only'
  });
  assert.equal(teamMatch.prompts.length, 0);
  assert.ok(teamMatch.engineModes.includes('team'),
    'the installed userscript reaches the maintained R245 path with exact R244 team mode');

  const positiveMatch = await runScenario({
    meUserId: 'authenticated-user',
    turnUserId: 'authenticated-user',
    turnSide: 'ally',
    pinAccountId: 'authenticated-user',
    pinSide: 'ally',
    expectedStatus: 'shadow_only'
  });
  assert.equal(positiveMatch.prompts.length, 0);

  console.log('Shadow userscript build smoke passed: in-panel numeric/string identity pin, explicit ally/enemy pin, no native prompts, successful pin clearing, positive synthetic solo and 5v5 team, wrong/noncanonical/unsafe numeric identity gates, profileless matched-turn fail-closed diagnostics, same-origin GET-only, production lock, duplicate guard and teardown');

}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
