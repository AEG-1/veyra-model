'use strict';
const engine = __require('src/core/engine.js');
const nativeActions = __require('src/actions/native_action_catalog.js');
const availability = __require('src/actions/native_availability_evidence_adapter.js');
const targetProvider = __require('src/actions/current_viewer_target_provider.js');
const actionEnvelope = __require('src/actions/current_viewer_action_envelope_provider.js');
const policyRuntime = __require('src/strategy/policy_runtime.js');
const gameClientTransport = __require('runtime/adapters/game_client_action_transport.js');
const gameClientObservationTransport = __require('runtime/adapters/game_client_observation_transport.js');
const gameClientState = __require('runtime/adapters/game_client_state_adapter.js');
const currentViewerNativeLegalActionProvider = __require('src/actions/current_viewer_native_legal_action_provider.js');
const liveMechanicsHypotheses = __require('src/strategy/live_mechanics_hypothesis_provider.js');
const liveHypothesisDecision = __require('src/strategy/live_hypothesis_decision.js');
const wprModelInference = __require('src/strategy/wpr_model_inference.js');
const strategicHypothesisPolicyConsumer = __require('src/strategy/strategic_hypothesis_policy_consumer.js');
const currentViewerReadinessRankings = __require('src/strategy/current_viewer_readiness_rankings.js');

// Public options may be caller-owned Proxy records whose reflection traps can
// mutate page intrinsics. Preserve the same captured-own-data boundary as the
// policy runtime before inspecting the detached options copy.
const DECISION_KERNEL_REFLECT_APPLY = Reflect.apply;
const DECISION_KERNEL_OBJECT_HAS_OWN = Object.hasOwn;
function decisionKernelHasOwn(record, field) {
  return DECISION_KERNEL_REFLECT_APPLY(DECISION_KERNEL_OBJECT_HAS_OWN, Object, [record, field]);
}
const buildLiveMechanicsHypothesisSet = options => liveMechanicsHypotheses.buildLiveMechanicsHypothesisSet({
  ...options,
  decisionModule: liveHypothesisDecision
});
const modelInfo = policyRuntime.getCompactPolicyInfo();

function withLiveHypothesisProvider(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('decision kernel options must be an object');
  }
  const configured = { ...options };
  if (!decisionKernelHasOwn(configured, 'hypothesisAnalysisProvider')) {
    configured.hypothesisAnalysisProvider = buildLiveMechanicsHypothesisSet;
  }
  return policyRuntime.withPolicySelector(configured);
}
function createGameClientAutoPlayer(options = {}) {
  const configured = { ...options };
  if (!decisionKernelHasOwn(configured, 'hypothesisAnalysisProvider')) {
    configured.hypothesisAnalysisProvider = liveMechanicsHypotheses.createLiveMechanicsHypothesisSession({
      decisionModule: liveHypothesisDecision
    });
  }
  return gameClientTransport.createGameClientAutoPlayer(policyRuntime.withPolicySelector(configured));
}
const runGameClientEngineTurn = options =>
  gameClientTransport.runGameClientEngineTurn(withLiveHypothesisProvider(options));
module.exports = Object.freeze({
  buildInfo: Object.freeze({ engineVersion: 'R508', target: 'browser-decision-kernel', includesTrainingPipeline: false,
    includesTrainingReceipt: false, includesWprReceipt: false, browserPortableSha256: true }),
  policy: Object.freeze({ chooseStrategicMove: policyRuntime.chooseStrategicMove,
    buildFeatures: policyRuntime.buildActionValueFeatures, assertActorKnownness: policyRuntime.assertActorFeatureKnownness,
    model: policyRuntime.model, modelInfo }),
  // Expose the maintained per-world deterministic mechanics policy consumer
  // beside hypothesis construction so browser/headless callers can evaluate
  // the same world-specific candidate sets without importing private modules.
  strategicHypothesisPolicy: Object.freeze({
    RESULT_SCHEMA: strategicHypothesisPolicyConsumer.RESULT_SCHEMA,
    scoreStrategicMovesAcrossMechanicsHypotheses:
      strategicHypothesisPolicyConsumer.scoreStrategicMovesAcrossMechanicsHypotheses,
    READINESS_RESULT_SCHEMA: strategicHypothesisPolicyConsumer.READINESS_RESULT_SCHEMA,
    scoreStrategicMovesAcrossReadinessHypotheses:
      strategicHypothesisPolicyConsumer.scoreStrategicMovesAcrossReadinessHypotheses,
    READINESS_SELECTION_RESULT_SCHEMA:
      strategicHypothesisPolicyConsumer.READINESS_SELECTION_RESULT_SCHEMA,
    selectRobustCandidateAcrossReadinessHypotheses:
      strategicHypothesisPolicyConsumer.selectRobustCandidateAcrossReadinessHypotheses,
    READINESS_RANKINGS_RESULT_SCHEMA: currentViewerReadinessRankings.RESULT_SCHEMA,
    scoreStrategicMovesAcrossReadinessHypothesisRankings:
      currentViewerReadinessRankings.scoreStrategicMovesAcrossReadinessHypothesisRankings
  }),
  engine, nativeActions, availability, targetProvider, actionEnvelope, sha256: __require('src/core/sha256.js'),
  modelInference: __require('src/strategy/model_inference.js'),
  wprModelInference,
  createGameClientActionTransport: gameClientTransport.createGameClientActionTransport,
  createGameClientObservationTransportResearch249: gameClientObservationTransport.createGameClientObservationTransportResearch249,
  buildGameClientNativeEngineInput: gameClientState.buildGameClientNativeEngineInput,
  buildLiveMechanicsHypothesisSet,
  withLiveHypothesisProvider,
  createGameClientAutoPlayer,
  createCurrentViewerNativeLegalActionProvider: currentViewerNativeLegalActionProvider.createCurrentViewerNativeLegalActionProvider,
  runGameClientEngineTurn,
  productionSubmissionStatus: gameClientTransport.PRODUCTION_SUBMISSION_RELEASE_LOCK,
  production: Object.freeze({ submissionEnabled: false, modelAccepted: false,
    qualificationStatus: 'NOT_QUALIFIED_PLAN07_LOCKED' })
});
