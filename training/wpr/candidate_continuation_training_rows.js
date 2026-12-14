'use strict';

const WprInference = __require('src/strategy/wpr_model_inference.js');
const R824 = __require('src/strategy/opponent_policy_ensemble.js');
const { sha256Hex, stable } = __require('src/core/sha256.js');

const VALIDATED_CANDIDATE_CONTINUATION_TRAINING_ROWS = new WeakSet();

function fail(message, code) { const error = new Error(message); error.code = code; throw error; }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function same(left, right) { return sha256Hex(stable(left)) === sha256Hex(stable(right)); }

function createCandidateContinuationTrainingRow({
  receipt,
  expectedBindings,
  receiptValidator,
  populationContract,
  featureProvider,
  featureProviderIdentity,
  featureProviderIdentitySha256,
  featureNames
} = {}) {
  if (receiptValidator !== R824.validateSimulatorCreatedContinuationReceipt) {
    fail('candidate-continuation training rows require the canonical same-process R824 receipt validator',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_RECEIPT_VALIDATOR_IDENTITY_INVALID');
  }
  const validated = WprInference.validateCandidateContinuationReceipt({
    receipt, expectedBindings, receiptValidator
  });
  if (validated.receiptSchema !== 'veyra.strategic_move.candidate_continuation_receipt.r824.v3'
      || !['policy_side_win', 'opponent_side_win', 'draw'].includes(validated.terminalOutcome)
      || validated.terminalOutcomeSide !== validated.rootDecisionPointIdentity.side) {
    fail('R824 receipt does not yet carry an authenticated terminal outcome label for continuation-WPR training',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_TERMINAL_LABEL_UNAVAILABLE');
  }
  if (validated.syntheticOnly) {
    fail('synthetic R824 continuation receipts are fixtures and cannot create training rows',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED');
  }
  const domain = WprInference.validatePopulationContract(populationContract);
  if (!domain.identityBound || domain.contract.schema !== 'veyra.wpr.population_domain.r419.v2'
      || !same(domain.simulatorIdentity, validated.simulatorIdentity)
      || domain.opponentPolicyIdentity.id !== validated.opponentPolicyIdentity.id
      || domain.opponentPolicyIdentity.version !== validated.opponentPolicyIdentity.version
      || domain.opponentPolicyIdentity.configSha256 !== validated.opponentPolicyIdentity.configSha256) {
    fail('candidate-continuation receipt does not match the exact full-identity R419 v2 base population',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH');
  }
  if (typeof featureProvider !== 'function') {
    fail('candidate-continuation row creation requires its exact feature-provider implementation',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_UNAVAILABLE');
  }
  const provider = WprInference.validateFeatureProviderIdentity(
    featureProviderIdentity, featureProviderIdentitySha256,
    'candidateContinuation.featureProviderIdentity'
  );
  if (!Array.isArray(featureNames) || featureNames.length < 1
      || featureNames.some(name => typeof name !== 'string' || !name.trim())
      || new Set(featureNames).size !== featureNames.length) {
    fail('candidate-continuation featureNames must be unique nonempty names',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_SCHEMA_INVALID');
  }
  const materialization = validated.sourceWorldIdentity.scenarioMaterializationIdentity;
  if (!isRecord(materialization) || typeof materialization.matchId !== 'string'
      || !materialization.matchId.trim()) {
    fail('candidate-continuation receipt has no exact source-world materialized match identity',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_MATCH_ID_UNAVAILABLE');
  }
  const featureContext = WprInference.immutableSnapshot({
    schema: 'veyra.wpr.candidate_continuation_feature_context.r419.v1',
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false,
    rootDecisionPointIdentity: validated.rootDecisionPointIdentity,
    sourceWorldIdentity: validated.sourceWorldIdentity,
    opponentPolicyIdentity: validated.opponentPolicyIdentity,
    simulatorIdentity: validated.simulatorIdentity,
    rolloutConfigurationSha256: validated.rolloutConfigurationSha256,
    continuationDecisionPointIdentity: validated.continuationDecisionPointIdentity,
    continuationCursor: validated.continuationCursor,
    continuationObservationSha256: validated.continuationObservationSha256
  });
  const features = WprInference.immutableSnapshot(featureProvider(
    validated.continuationObservation, featureContext
  ));
  if (!isRecord(features)) {
    fail('candidate-continuation feature provider must return a plain numeric feature object',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_SCHEMA_INVALID');
  }
  WprInference.finiteVector(features, featureNames);
  const sourceMatchIdSha256 = sha256Hex(stable({
    schema: 'veyra.wpr.candidate_continuation_source_match_id.r419.v1',
    matchId: materialization.matchId
  }));
  const sourceMatchClusterId = sha256Hex(stable({
    schema: 'veyra.wpr.candidate_continuation_source_match_cluster.r419.v1',
    sourceMatchIdSha256
  }));
  const row = WprInference.immutableSnapshot({
    schema: 'veyra.wpr.candidate_continuation_training_row.r419.v1',
    target: 'policy_side_win_conditional_on_non_draw_at_candidate_continuation',
    receiptSchema: validated.receiptSchema,
    receiptSha256: validated.receiptSha256,
    syntheticOnly: false,
    terminalOutcome: validated.terminalOutcome,
    terminalOutcomeSide: validated.terminalOutcomeSide,
    terminalOutcomeIdentity: validated.terminalOutcomeIdentity,
    terminalStateSha256: validated.terminalStateSha256,
    sourceMatchIdSha256,
    sourceMatchClusterId,
    populationContractSha256: domain.sha256,
    populationId: domain.contract.populationId,
    matchMode: domain.contract.matchMode,
    policyIdentity: Object.freeze({
      id: domain.contract.policyId,
      version: domain.contract.policyVersion,
      configSha256: domain.contract.policyConfigSha256
    }),
    rootDecisionPointIdentity: validated.rootDecisionPointIdentity,
    rootDecisionPointSha256: sha256Hex(stable(validated.rootDecisionPointIdentity)),
    rootCandidateSetIdentity: Object.freeze({
      candidateSetSha256: validated.rootDecisionPointIdentity.candidateSetSha256,
      candidateCount: validated.rootDecisionPointIdentity.candidateCount
    }),
    candidateHandle: validated.candidateHandle,
    rootActionSha256: validated.rootActionSha256,
    verifiedRootActionSha256: validated.verifiedRootActionSha256,
    sourceWorldIdentity: validated.sourceWorldIdentity,
    opponentPolicyIdentity: validated.opponentPolicyIdentity,
    simulatorIdentity: validated.simulatorIdentity,
    rolloutConfigurationSha256: validated.rolloutConfigurationSha256,
    utilityEvaluatorIdentity: Object.freeze({ ...receipt.utilityEvaluatorIdentity }),
    continuationDecisionPointIdentity: validated.continuationDecisionPointIdentity,
    continuationCursor: validated.continuationCursor,
    continuationObservationSha256: validated.continuationObservationSha256,
    continuationObservation: validated.continuationObservation,
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false,
    featureProviderIdentity: provider.identity,
    featureProviderIdentitySha256: provider.identitySha256,
    featureNames: Object.freeze(featureNames.slice()),
    features
  });
  VALIDATED_CANDIDATE_CONTINUATION_TRAINING_ROWS.add(row);
  return row;
}
function validateCandidateContinuationTrainingRowIdentity(row) {
  if (!row || typeof row !== 'object'
      || !VALIDATED_CANDIDATE_CONTINUATION_TRAINING_ROWS.has(row)) {
    fail('candidate-continuation row was not created from an authenticated R824 v3 receipt by this loaded WPR module',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_ROW_NOT_AUTHENTICATED');
  }
  return row;
}
module.exports = Object.freeze({
  createCandidateContinuationTrainingRow,
  validateCandidateContinuationTrainingRowIdentity
});
