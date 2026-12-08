'use strict';
const engine = __require('src/core/engine.js');
const nativeActions = __require('src/actions/native_action_catalog.js');
const availability = __require('src/actions/native_availability_evidence_adapter_r385.js');
const targetProvider = __require('src/actions/current_viewer_target_provider_r423.js');
const actionEnvelope = __require('src/actions/current_viewer_action_envelope_provider_r445.js');
const policyRuntime = __require('src/strategy/r455_policy_runtime.js');
const gameClientTransport = __require('runtime/adapters/game_client_action_transport_research245.js');
const gameClientStateAdapterR244 = __require('runtime/adapters/game_client_state_adapter_research244.js');
const currentViewerNativeLegalActionProviderR553 = __require('src/actions/current_viewer_native_legal_action_provider_r553.js');
const modelInfo = policyRuntime.getCompactPolicyInfo();
const createGameClientAutoPlayer = options =>
  gameClientTransport.createGameClientAutoPlayerResearch245(policyRuntime.withR455Selector(options));
const runGameClientEngineTurnResearch245 = options =>
  gameClientTransport.runGameClientEngineTurnResearch245(policyRuntime.withR455Selector(options));
module.exports = Object.freeze({
  buildInfo: Object.freeze({ engineVersion: 'R508', target: 'browser-decision-kernel', includesTrainingPipeline: false,
    includesTrainingReceipt: false, includesWprReceipt: false, browserPortableSha256: true }),
  policy: Object.freeze({ chooseStrategicMove: policyRuntime.chooseStrategicMoveR455Runtime,
    buildFeatures: policyRuntime.r455RuntimeActionFeatures, assertActorKnownness: policyRuntime.assertR455ActorTokenKnownness,
    model: policyRuntime.model, modelInfo }),
  engine, nativeActions, availability, targetProvider, actionEnvelope, sha256: __require('src/core/sha256.js'),
  modelInference: __require('src/strategy/model_inference.js'),
  createGameClientActionTransport: gameClientTransport.createGameClientActionTransportResearch245,
  buildGameClientNativeEngineInputResearch244: gameClientStateAdapterR244.buildGameClientNativeEngineInputResearch244,
  createGameClientAutoPlayer,
  createCurrentViewerNativeLegalActionProvider: currentViewerNativeLegalActionProviderR553.createCurrentViewerNativeLegalActionProviderR553,
  runGameClientEngineTurnResearch245,
  productionSubmissionStatus: gameClientTransport.PRODUCTION_SUBMISSION_RELEASE_LOCK,
  production: Object.freeze({ submissionEnabled: false, activationAuthorized: false,
    qualificationStatus: 'NOT_QUALIFIED_PLAN07_LOCKED' })
});
