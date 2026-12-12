'use strict';
const baseApi = __require('src/entry/headless_automator_entry.js');
const policyRuntime = __require('src/strategy/policy_runtime.js');
const creatorNames = [
  'createVeyraHeadlessAutomator',
  'createVeyraCurrentViewerRuntimeHeadlessAutomator',
  'createVeyraCurrentViewerRootHeadlessAutomator',
  'createGameClientAutoPlayer'
];
const api = Object.assign({}, baseApi);
for (const name of creatorNames) {
  if (typeof baseApi[name] === 'function') api[name] = options => baseApi[name](policyRuntime.withPolicySelector(options));
}
if (typeof baseApi.runGameClientEngineTurnResearch245 === 'function') {
  api.runGameClientEngineTurnResearch245 = options => baseApi.runGameClientEngineTurnResearch245(policyRuntime.withPolicySelector(options));
}
api.chooseStrategicMove = policyRuntime.chooseStrategicMove;
api.assertActorFeatureKnownness = policyRuntime.assertActorFeatureKnownness;
api.buildActionValueFeatures = policyRuntime.buildActionValueFeatures;
api.getCompactPolicyInfo = policyRuntime.getCompactPolicyInfo;
api.buildInfo = Object.freeze({
  ...baseApi.buildInfo, product: 'VEYRA modular headless runtime', baseEngineVersion: 'R508',
  compactModelVersion: policyRuntime.MODEL_ID, embeddedTrainingReceipt: false, embeddedWprQualificationReceipt: false,
  sourceModules: true, trainingPipelineIncluded: true, offlineSelfPlayIncluded: true
});
module.exports = Object.freeze(api);
