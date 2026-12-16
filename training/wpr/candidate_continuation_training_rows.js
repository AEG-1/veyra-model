'use strict';

const WprInference = __require('src/strategy/wpr_model_inference.js');
const SelfPlay = __require('training/pipeline/engine_selfplay_runner.js');
const CandidateContinuationFeatures = __require('src/strategy/candidate_continuation_feature_provider.js');
const R824 = __require('src/strategy/opponent_policy_ensemble.js');
const { sha256Hex, stable } = __require('src/core/sha256.js');

const VALIDATED_CANDIDATE_CONTINUATION_TRAINING_ROWS = new WeakSet();

function fail(message, code) { const error = new Error(message); error.code = code; throw error; }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function same(left, right) { return sha256Hex(stable(left)) === sha256Hex(stable(right)); }

// This module is Node-only training intake. Validate the original R824 receipt
// with the producer-owned same-process capability, then project a WPR-facing
// view locally. The browser/shared WPR inference façade must not import R824,
// whose dependency graph includes Node-only simulator modules.
function projectVerifiedR824ContinuationReceipt(receipt) {
  const terminalOutcome = receipt.terminalOutcome;
  const continuation = receipt.continuation;
  return Object.freeze({
    receiptSchema: receipt.schema,
    terminalOutcome: terminalOutcome.outcome,
    terminalOutcomeSide: terminalOutcome.rootActorSide,
    terminalOutcomeIdentity: terminalOutcome,
    terminalStateSha256: receipt.terminalStateSha256,
    rootDecisionPointIdentity: receipt.rootDecisionPointIdentity,
    continuationPolicyIdentity: receipt.rolloutConfiguration?.continuationPolicyIdentity,
    syntheticOnly: receipt.syntheticOnly === true,
    simulatorIdentity: receipt.simulatorIdentity,
    opponentPolicyIdentity: receipt.opponentPolicyIdentity,
    rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
    sourceWorldIdentity: receipt.sourceWorldIdentity,
    rootCandidateSetIdentity: receipt.rootCandidateSetIdentity,
    candidateHandle: receipt.rootCandidate?.candidateHandle,
    rootActionSha256: receipt.rootCandidate?.actionSha256,
    verifiedRootActionSha256: receipt.rootCandidate?.verifiedRootActionSha256,
    receiptSha256: receipt.receiptSha256,
    continuationDecisionPointIdentity: continuation?.decisionPointIdentity,
    continuationCursor: continuation?.cursor,
    continuationObservationSha256: continuation?.observationSha256,
    continuationObservation: continuation?.observation
  });
}

function validateCandidateContinuationTrainingContract({
  populationContract,
  featureProvider,
  featureProviderIdentity,
  featureProviderIdentitySha256,
  featureNames
} = {}) {
  const failBinding = () => fail(
    'candidate-continuation rows must use the exact registered v6 provider, identity and feature order',
    'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH'
  );
  const contractFields = [
    'schema', 'target', 'labelSource', 'drawTreatment', 'receiptSchema',
    'rootActionSemantics', 'targetPolicySemantics', 'policyIdentitySource',
    'basePopulationContract', 'basePopulationContractSha256',
    'featureProviderIdentity', 'featureProviderIdentitySha256', 'featureNames',
    'utilityEvaluatorIdentity', 'rolloutConfigurationSha256',
    'branchGrouping', 'minimumIndependentMatchClusters'
  ].sort();
  if (!isRecord(populationContract)
      || Object.keys(populationContract).sort().join('|') !== contractFields.join('|')
      || populationContract.schema !== 'veyra.wpr.candidate_continuation_population.r419.v4'
      || populationContract.target !== 'policy_side_win_conditional_on_non_draw_at_candidate_continuation'
      || populationContract.labelSource !== 'r824_same_process_simulator_terminal_state_outcome'
      || populationContract.rootActionSemantics !== 'exogenous_verified_candidate_not_policy_selected'
      || populationContract.targetPolicySemantics !== 'controlled_actor_continuation_policy_after_root_action'
      || populationContract.policyIdentitySource !== 'r824_rollout_configuration.continuationPolicyIdentity'
      || populationContract.drawTreatment !== 'excluded_from_binary_fit_and_binary_metrics'
      || populationContract.receiptSchema !== 'veyra.strategic_move.candidate_continuation_receipt.r824.v3'
      || populationContract.branchGrouping !== 'source_match_cluster_shared_across_candidate_branches_and_roots'
      || !Number.isSafeInteger(populationContract.minimumIndependentMatchClusters)
      || populationContract.minimumIndependentMatchClusters < 5
      || featureProvider !== CandidateContinuationFeatures.buildCandidateContinuationFeatures) {
    failBinding();
  }
  const utilityIdentity = populationContract.utilityEvaluatorIdentity;
  if (!isRecord(utilityIdentity)
      || Object.keys(utilityIdentity).sort().join('|') !== 'configSha256|id|sourceSha256|version'
      || typeof utilityIdentity.id !== 'string' || !utilityIdentity.id.trim()
      || typeof utilityIdentity.version !== 'string' || !utilityIdentity.version.trim()
      || typeof utilityIdentity.configSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(utilityIdentity.configSha256)
      || typeof utilityIdentity.sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(utilityIdentity.sourceSha256)
      || typeof populationContract.rolloutConfigurationSha256 !== 'string'
      || !/^[a-f0-9]{64}$/i.test(populationContract.rolloutConfigurationSha256)) {
    fail('candidate-continuation utility/rollout identity is malformed',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH');
  }

  const basePopulationContract = populationContract.basePopulationContract;
  let baseDomain;
  try {
    // Candidate-continuation development is bound to the full-identity R419 v2
    // source domain. The general runtime inference façade deliberately remains
    // on its compatible v1 model contract; use the maintained population gate
    // for this v2 source binding without creating a module-load cycle.
    const Population = __require('training/wpr/engine_selfplay_wpr_population.js');
    baseDomain = Population.validatePopulationDomain(basePopulationContract);
  } catch (_) {
    fail('candidate-continuation population must contain a valid full-identity R419 v2 base contract',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH');
  }
  if (!baseDomain.identityBound
      || baseDomain.contract.schema !== 'veyra.wpr.population_domain.r419.v2'
      || populationContract.basePopulationContractSha256 !== baseDomain.sha256
      || !same(basePopulationContract, baseDomain.contract)) {
    fail('candidate-continuation base population digest/schema is not the normalized R419 v2 contract',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH');
  }

  const registeredProvider = SelfPlay.resolveRegisteredCandidateContinuationFeatureProvider();
  if (registeredProvider.provider !== CandidateContinuationFeatures.buildCandidateContinuationFeatures
      || registeredProvider.schema !== CandidateContinuationFeatures.FEATURE_SCHEMA
      || !same(registeredProvider.featureNames, CandidateContinuationFeatures.FEATURE_NAMES)
      || featureProvider !== registeredProvider.provider) {
    failBinding();
  }
  const expectedProviderIdentity = CandidateContinuationFeatures.createCandidateContinuationFeatureProviderIdentity({
    sourceSha256: registeredProvider.sourceSha256
  });
  const expectedProviderIdentitySha256 = sha256Hex(stable(expectedProviderIdentity));
  if (!same(populationContract.featureProviderIdentity, expectedProviderIdentity)
      || populationContract.featureProviderIdentitySha256 !== expectedProviderIdentitySha256
      || !same(featureProviderIdentity, expectedProviderIdentity)
      || featureProviderIdentitySha256 !== expectedProviderIdentitySha256
      || !same(featureNames, registeredProvider.featureNames)
      || !same(populationContract.featureNames, registeredProvider.featureNames)) {
    failBinding();
  }

  return Object.freeze({
    basePopulation: baseDomain,
    featureProviderIdentity: expectedProviderIdentity,
    featureProviderIdentitySha256: expectedProviderIdentitySha256,
    featureNames: registeredProvider.featureNames,
    rootActionSemantics: populationContract.rootActionSemantics,
    targetPolicySemantics: populationContract.targetPolicySemantics,
    policyIdentitySource: populationContract.policyIdentitySource
  });
}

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
  const authenticReceipt = receiptValidator(receipt, expectedBindings);
  if (authenticReceipt !== receipt) {
    fail('R824 validator did not preserve original same-process receipt identity',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_RECEIPT_IDENTITY_INVALID');
  }
  const validated = projectVerifiedR824ContinuationReceipt(authenticReceipt);
  if (validated.receiptSchema !== 'veyra.strategic_move.candidate_continuation_receipt.r824.v3'
      || !['policy_side_win', 'opponent_side_win', 'draw'].includes(validated.terminalOutcome)
      || validated.terminalOutcomeSide !== validated.rootDecisionPointIdentity.side) {
    fail('R824 receipt does not yet carry a same-process simulator terminal outcome label for continuation-WPR development',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_TERMINAL_LABEL_UNAVAILABLE');
  }
  const trainingContract = validateCandidateContinuationTrainingContract({
    populationContract,
    featureProvider,
    featureProviderIdentity,
    featureProviderIdentitySha256,
    featureNames
  });
  if (!same(populationContract.utilityEvaluatorIdentity, receipt.utilityEvaluatorIdentity)
      || populationContract.rolloutConfigurationSha256 !== validated.rolloutConfigurationSha256) {
    fail('candidate-continuation utility/rollout identity differs from the authenticated R824 receipt',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH');
  }
  const domain = trainingContract.basePopulation;
  const continuationPolicyIdentity = validated.continuationPolicyIdentity;
  if (!isRecord(continuationPolicyIdentity)
      || domain.contract.policyId !== continuationPolicyIdentity.id
      || domain.contract.policyVersion !== continuationPolicyIdentity.version
      || domain.contract.policyConfigSha256 !== continuationPolicyIdentity.configSha256) {
    fail('R419 controlled-side policy identity must match the authenticated R824 continuation-policy identity',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH');
  }
  if (validated.syntheticOnly) {
    fail('synthetic R824 continuation receipts are fixtures and cannot create training rows',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED');
  }
  const baseContract = domain.contract;
  if (!same(baseContract.simulatorIdentity, validated.simulatorIdentity)
      || baseContract.opponentPolicyId !== validated.opponentPolicyIdentity.id
      || baseContract.opponentPolicyVersion !== validated.opponentPolicyIdentity.version
      || baseContract.opponentPolicyConfigSha256 !== validated.opponentPolicyIdentity.configSha256) {
    fail('candidate-continuation receipt does not match the exact full-identity R419 v2 base population',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH');
  }
  if (typeof featureProvider !== 'function') {
    fail('candidate-continuation row creation requires its exact feature-provider implementation',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_UNAVAILABLE');
  }
  // The R419 population gate above already validates this exact provider
  // identity against the statically registered v7 implementation. Do not route
  // it through the general R273 validator, which intentionally accepts only
  // the older R273 provider schema.
  const provider = Object.freeze({
    identity: trainingContract.featureProviderIdentity,
    identitySha256: trainingContract.featureProviderIdentitySha256
  });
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
    schema: 'veyra.wpr.candidate_continuation_training_row.r419.v4',
    target: 'policy_side_win_conditional_on_non_draw_at_candidate_continuation',
    labelSource: populationContract.labelSource,
    receiptSchema: validated.receiptSchema,
    rootActionSemantics: populationContract.rootActionSemantics,
    targetPolicySemantics: populationContract.targetPolicySemantics,
    policyIdentitySource: populationContract.policyIdentitySource,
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
      id: continuationPolicyIdentity.id,
      version: continuationPolicyIdentity.version,
      configSha256: continuationPolicyIdentity.configSha256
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
  validateCandidateContinuationTrainingContract,
  createCandidateContinuationTrainingRow,
  validateCandidateContinuationTrainingRowIdentity
});
