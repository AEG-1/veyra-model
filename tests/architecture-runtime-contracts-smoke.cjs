'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const headless = require('../dist/veyra-headless-runtime-r508.cjs');
const safety = require('../runtime/safety/production_runtime_controls_r459.js');

function assertFunction(owner, name, label) {
  assert.equal(typeof owner?.[name], 'function', label + ' must be an exported function');
}

// Keep the implementation-facing API map tied to the built public surfaces.
for (const [owner, name, label] of [
  [headless.nativeActionCatalog, 'createNativeLegalActionProvider', 'native legal-action provider'],
  [headless.nativeActionCatalog, 'createNativeCatalogStochasticSearchRuntime', 'native stochastic-search runtime'],
  [headless, 'createVeyraHeadlessAutomator', 'headless orchestration'],
  [headless, 'createVeyraOfflineSelfPlayNativeLegalActionProviderR501', 'offline actor inventory provider'],
  [headless, 'createVeyraOfflineSelfPlayDecisionRootReceiptR511', 'scheduler-bound decision root'],
  [headless, 'auditVeyraOfflineSelfPlayLegalActionSiblingsR514', 'independent legal-sibling audit'],
  [headless, 'chooseStrategicMoveR455Runtime', 'Strategic Move selector'],
  [headless, 'r455RuntimeActionFeatures', 'Strategic Move feature provider'],
  [headless, 'assertR455ActorTokenKnownness', 'actor knownness guard'],
  [headless.strategicPolicy, 'chooseStrategicMove', 'canonical Strategic Move policy'],
  [headless, 'normalizeGameClientBattleState', 'current-viewer state adapter'],
  [headless, 'createGameClientRuntimeSkillInventoryProvider', 'current-viewer inventory adapter'],
  [headless, 'runGameClientEngineTurnResearch245', 'research turn evaluator'],
  [headless, 'createGameClientActionTransport', 'research action transport'],
  [safety, 'inspectReadinessR459', 'Gate P readiness inspector'],
  [safety, 'inspectOperationalHealthR459', 'operational health inspector']
]) {
  assertFunction(owner, name, label);
}

// Independently load the browser-decision build and verify that its public API
// is the same decision-only surface described by the architecture contract.
const browserSource = fs.readFileSync(
  path.join(root, 'dist/veyra-player-decision-kernel-r508.js'),
  'utf8'
);
const browserContext = vm.createContext({});
vm.runInContext(browserSource, browserContext, { filename: 'veyra-player-decision-kernel-r508.js' });
const browser = browserContext.VEYRA_DECISION_KERNEL_R508;
assert.ok(browser, 'browser decision bundle must install its documented global');
assert.equal(browser.buildInfo.target, 'browser-decision-kernel');
assert.equal(browser.buildInfo.includesTrainingPipeline, false);
assertFunction(browser.nativeActions, 'createNativeLegalActionProvider', 'browser native legal-action provider');
assertFunction(browser.nativeActions, 'createNativeCatalogStochasticSearchRuntime', 'browser stochastic-search runtime');
assertFunction(browser.policy, 'chooseStrategicMove', 'browser Strategic Move selector');
assertFunction(browser.policy, 'buildFeatures', 'browser Strategic Move feature provider');
assertFunction(browser.policy, 'assertActorKnownness', 'browser actor-knownness guard');
assert.equal(browser.production.submissionEnabled, false);
assert.equal(browser.production.activationAuthorized, false);

// The R459 self-tests exist in the safety module; this smoke test makes them
// part of the registered repository suite instead of leaving them dormant.
const selfTest = safety.runControlSelfTestsR459();
assert.equal(selfTest.passed, true,
  'R459 control self-tests failed: ' + JSON.stringify(selfTest.checks.filter(row => !row.passed)));
assert.ok(selfTest.checkCount > 0);
assert.equal(selfTest.passedCount, selfTest.checkCount);
assert.equal(selfTest.productionSubmissionEnabled, false);
assert.equal(selfTest.activationAuthorized, false);

const config = safety.validateRuntimeConfigR459(safety.defaultRuntimeConfigR459());
assert.equal(config.controls.actionSubmissionEnabled, false);
assert.equal(config.controls.killSwitchEngaged, true);

const killSwitch = safety.createKillSwitchR459();
assert.equal(killSwitch.allowsSubmission(), false);
assert.equal(killSwitch.snapshot().canSubmit, false);
assert.throws(() => killSwitch.disengage(), error =>
  error.code === 'R459_KILL_SWITCH_RELEASE_NOT_IMPLEMENTED');

const releaseLock = headless.productionSubmissionStatus;
const lockedHealth = safety.inspectOperationalHealthR459({
  config,
  releaseLock,
  killSwitch: killSwitch.snapshot(),
  transportStatus: {
    runtimeControlVersion: 'R459_GATE_P',
    productionSubmissionEnabled: false,
    actionSubmissionAllowed: false
  }
});
assert.equal(lockedHealth.status, 'healthy_locked');
assert.equal(lockedHealth.healthy, true);
assert.equal(lockedHealth.networkRequestsMade, false);
assert.equal(lockedHealth.liveActionSubmissionEnabled, false);
assert.equal(lockedHealth.activationAuthorized, false);

// An attempted release-lock mismatch must degrade health, never unlock it.
const mismatchedHealth = safety.inspectOperationalHealthR459({
  config,
  releaseLock: { ...releaseLock, enabled: true },
  killSwitch: killSwitch.snapshot(),
  transportStatus: {
    runtimeControlVersion: 'R459_GATE_P',
    productionSubmissionEnabled: false,
    actionSubmissionAllowed: false
  }
});
assert.equal(mismatchedHealth.status, 'degraded_fail_closed');
assert.equal(mismatchedHealth.healthy, false);
assert.equal(mismatchedHealth.liveActionSubmissionEnabled, false);
assert.equal(mismatchedHealth.activationAuthorized, false);

// Gate P readiness must remain incomplete without the actual Gate A/B1/C
// freeze inspection and digest-bound offline receipts. These fixtures are
// intentionally incomplete; they are not qualification evidence.
const readiness = safety.inspectReadinessR459({
  config,
  releaseLock,
  killSwitch: killSwitch.snapshot(),
  artifacts: {
    engineSha256: 'a'.repeat(64),
    policySha256: 'b'.repeat(64),
    wprSha256: 'c'.repeat(64),
    configSha256: 'd'.repeat(64)
  },
  offlineTestReceipts: [],
  rollbackManifest: null,
  offlineFreezeInspection: null
});
assert.equal(readiness.productionReady, false);
assert.equal(readiness.status, 'production_readiness_incomplete');
assert.equal(readiness.liveActionSubmissionEnabled, false);
assert.equal(readiness.activationAuthorized, false);
assert.equal(readiness.datasetOpened, false);
for (const name of [
  'gate_a_qualified_frozen_policy',
  'gate_b_stage1_synthetic_tournament_qualified',
  'gate_c_six_canonical_populations_qualified',
  'offline_test_receipts_complete'
]) {
  const check = readiness.checks.find(row => row.name === name);
  assert.ok(check, 'readiness must expose ' + name);
  assert.equal(check.passed, false, name + ' must fail without authoritative evidence');
}

console.log('architecture API and runtime trust-boundary smoke passed; production remains locked');
