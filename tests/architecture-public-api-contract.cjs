'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { TextEncoder } = require('node:util');

const root = path.resolve(__dirname, '..');
const headless = require(path.join(root, 'dist/veyra-headless-runtime-r508.cjs'));

function requireFunctions(value, names, label) {
  for (const name of names) {
    assert.equal(typeof value?.[name], 'function', label + '.' + name + ' must remain a public function');
  }
}

// Canonical decision, offline root/audit and host-facing adapter entry points.
requireFunctions(headless, [
  'createVeyraHeadlessAutomator',
  'createVeyraOfflineSelfPlayNativeLegalActionProviderR501',
  'createVeyraOfflineSelfPlayDecisionRootReceiptR511',
  'createVeyraOfflineSelfPlaySyntheticRootClusterReceiptR512',
  'auditVeyraOfflineSelfPlayLegalActionSiblingsR514',
  'createVeyraCurrentViewerRuntimeHeadlessAutomator',
  'normalizeGameClientBattleState',
  'createGameClientRuntimeSkillInventoryProvider',
  'createGameClientActionTransport',
  'runGameClientEngineTurnResearch245',
  'chooseStrategicMoveR455Runtime',
  'r455RuntimeActionFeatures',
  'assertR455ActorTokenKnownness',
  'getCompactPolicyInfo'
], 'headless');

const adapter244 = require(path.join(root, 'runtime/adapters/game_client_state_adapter_research244.js'));
requireFunctions(adapter244, [
  'normalizeGameClientBattleState',
  'createGameClientRuntimeSkillInventoryProvider'
], 'adapter244');

const safety = require(path.join(root, 'runtime/safety/production_runtime_controls_r459.js'));
const adapter245Source = fs.readFileSync(
  path.join(root, 'runtime/adapters/game_client_action_transport_research245.js'), 'utf8');
const adapter245Module = { exports: {} };
new Function('__require', 'module', 'exports', adapter245Source)(
  name => {
    if (name === 'src/strategy/strategic_policy.js') return { chooseStrategicMove() { return null; } };
    if (name === 'runtime/safety/production_runtime_controls_r459.js') return safety;
    throw new Error('Unexpected R245 adapter contract dependency: ' + name);
  },
  adapter245Module,
  adapter245Module.exports
);
const adapter245 = adapter245Module.exports;
requireFunctions(adapter245, [
  'createGameClientActionTransportResearch245',
  'runGameClientEngineTurnResearch245'
], 'adapter245');
assert.equal(adapter245.PRODUCTION_SUBMISSION_RELEASE_LOCK.enabled, false);

const policyInfo = headless.getCompactPolicyInfo();
assert.equal(policyInfo.status, 'frozen_synthetic_research_policy');
assert.equal(policyInfo.sourceDomainAuthenticated, false);
assert.equal(policyInfo.productionSubmissionEligible, false);
assert.equal(policyInfo.productionSubmissionEnabled, false);
assert.equal(headless.productionSubmissionStatus?.enabled, false);

const offlineProvider = headless.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
assert.equal(typeof offlineProvider, 'function');
assert.equal(offlineProvider.rootAdmission?.tier0RootsAdmitted, 0);
assert.equal(offlineProvider.rootAdmission?.rootAdmissionEnabled, false);
assert.equal(offlineProvider.rootAdmission?.status,
  'PROVIDER_ONLY_ROOT_RECEIPTS_AND_TERMINAL_OUTCOMES_NOT_ESTABLISHED');

// The browser decision artifact is a decision library, not a host userscript.
const browserBundle = fs.readFileSync(
  path.join(root, 'dist/veyra-player-decision-kernel-r508.js'), 'utf8');
const browserContext = vm.createContext({ TextEncoder });
vm.runInContext(browserBundle, browserContext, { timeout: 15000 });
const browser = browserContext.VEYRA_DECISION_KERNEL_R508;
assert.ok(browser, 'browser decision kernel must publish its documented global');
assert.equal(browser.buildInfo.target, 'browser-decision-kernel');
assert.equal(browser.buildInfo.includesTrainingPipeline, false);
assert.equal(browser.buildInfo.includesTrainingReceipt, false);
assert.equal(browser.buildInfo.includesWprReceipt, false);
requireFunctions(browser.nativeActions, [
  'createNativeLegalActionProvider',
  'createNativeCatalogStochasticSearchRuntime',
  'validateNativeTargetCoverage'
], 'browser.nativeActions');
requireFunctions(browser.policy, [
  'chooseStrategicMove',
  'buildFeatures',
  'assertActorKnownness'
], 'browser.policy');
assert.equal(browser.policy.modelInfo.status, 'frozen_synthetic_research_policy');
assert.equal(browser.policy.modelInfo.sourceDomainAuthenticated, false);
assert.equal(browser.policy.modelInfo.productionSubmissionEligible, false);
assert.equal(browser.production.submissionEnabled, false);
assert.equal(browser.production.activationAuthorized, false);

// Load the WPR contract module through its explicit dependency seam. This
// checks the public API names without fitting, calibrating or scoring a model.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}
function digest(value) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
const learning = {
  digest,
  validateWprModel() {},
  validateRollout() {},
  evaluateWpr() {},
  predictWpr() { return 0.5; }
};
const pipeline = {
  validateWprCalibrationArtifact() {},
  fitHeldOutWprCalibration({ model, rollouts }) {
    const body = { modelSha256: model.modelSha256, rolloutsSha256: digest(rollouts) };
    return { ...body, calibrationSha256: digest(body) };
  }
};
const wprSource = fs.readFileSync(
  path.join(root, 'training/wpr/engine_selfplay_wpr_population_r419.js'), 'utf8');
const wprModule = { exports: {} };
new Function('__require', 'module', 'exports', wprSource)(
  name => {
    if (name === 'training/pipeline/engine_selfplay_learning.js') return learning;
    if (name === 'training/pipeline/engine_learning_pipeline.js') return pipeline;
    throw new Error('Unexpected WPR API contract dependency: ' + name);
  },
  wprModule,
  wprModule.exports
);
requireFunctions(wprModule.exports, [
  'validatePopulationDomain',
  'fitWprPopulationCalibration',
  'bindWprModelToPopulation',
  'evaluateWprPopulation',
  'createWprPopulationEvaluator',
  'validateWprCellEvidenceV2',
  'evaluateWprCellV2',
  'qualifyWprMatrixV2'
], 'wpr');

// The R459 control plane must remain fail-closed, even on incomplete inputs.
requireFunctions(safety, ['inspectReadinessR459', 'inspectOperationalHealthR459'], 'safety');
const readiness = safety.inspectReadinessR459({});
assert.equal(readiness.status, 'production_readiness_incomplete');
assert.equal(readiness.productionReady, false);
assert.equal(readiness.liveActionSubmissionEnabled, false);
assert.equal(readiness.activationAuthorized, false);
assert.equal(readiness.datasetOpened, false);

console.log('architecture public API contract passed; research and production boundaries remain explicit');
