'use strict';

const { sha256Hex } = __require('src/core/sha256.js');

// Browser-facing validation facade. The mint capability is deliberately
// absent: only the Node R824 producer imports the issuer factory.
const ReceiptCapability = __require(
  'src/strategy/candidate_continuation_receipt_capability.js'
);

const CONTINUATION_RECEIPT_SCHEMA = 'veyra.strategic_move.candidate_continuation_receipt.r824.v3';
const CONTINUATION_TERMINAL_OUTCOME_SCHEMA = 'veyra.strategic_move.candidate_continuation_terminal_outcome.r824.v1';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function hashJson(value) {
  // R173 hashJson uses the same recursively key-sorted JSON representation.
  return sha256Hex(value);
}

function validateCandidateTerminalOutcome(terminalOutcome, rootDecisionPointIdentity, terminalStateSha256) {
  const keys = ['outcome', 'rootActorSide', 'schema', 'terminalStateSha256', 'winnerSide'];
  if (!isRecord(terminalOutcome)
      || Object.keys(terminalOutcome).sort().join('|') !== keys.join('|')
      || terminalOutcome.schema !== CONTINUATION_TERMINAL_OUTCOME_SCHEMA
      || !['ally', 'enemy'].includes(terminalOutcome.rootActorSide)
      || !['ally', 'enemy', 'draw'].includes(terminalOutcome.winnerSide)
      || !['policy_side_win', 'opponent_side_win', 'draw'].includes(terminalOutcome.outcome)
      || terminalOutcome.terminalStateSha256 !== terminalStateSha256
      || terminalOutcome.rootActorSide !== rootDecisionPointIdentity?.side) {
    fail('R824_TERMINAL_OUTCOME_INVALID',
      'candidate continuation terminal outcome is malformed or detached from its root actor/final state');
  }
  const expectedOutcome = terminalOutcome.winnerSide === 'draw' ? 'draw'
    : terminalOutcome.winnerSide === terminalOutcome.rootActorSide
      ? 'policy_side_win' : 'opponent_side_win';
  if (terminalOutcome.outcome !== expectedOutcome) {
    fail('R824_TERMINAL_OUTCOME_MISMATCH',
      'candidate continuation outcome class does not match its root-side winner');
  }
  return terminalOutcome;
}

function counterfactualActionExecutionKey(action) {
  if (!isRecord(action)) {
    throw new TypeError('counterfactual action key requires an action object');
  }
  const material = { ...action };
  delete material.actionId;
  delete material.legalityEvidence;
  delete material.tokenTransitionEvidence;
  const skillName = typeof material.skill === 'string' ? material.skill : material.skill?.name;
  if (typeof skillName !== 'string' || !skillName.trim()) {
    throw new TypeError('counterfactual action key requires a skill name');
  }
  material.skill = skillName;
  return hashJson(material);
}

function validateSimulatorCreatedContinuationReceipt(receipt, expected = {}) {
  const issuedSha256 = ReceiptCapability.assertSimulatorCreatedContinuationReceipt(receipt);
  const expectedFields = new Set([
    'candidateHandle',
    'rootActionSha256',
    'verifiedRootActionSha256',
    'rootActionExecutionKey',
    'rootActionExecutionEventSha256',
    'rootCandidateSetIdentity',
    'sourceWorldId',
    'sourceWorldStateSha256',
    'knownnessSha256',
    'sourceWorldIdentity',
    'beliefProviderIdentity',
    'scenarioMaterializationIdentity',
    'rootDecisionPointIdentity',
    'rootDecisionPointSha256',
    'opponentPolicyIdentity',
    'simulatorIdentity',
    'rolloutConfiguration',
    'rolloutConfigurationSha256',
    'utilityEvaluatorIdentity',
    'trajectorySha256',
    'trajectoryEventCount',
    'terminalStateSha256',
    'terminalOutcome',
    'continuationDecisionPointIdentity',
    'continuationCursor',
    'continuationStateSha256',
    'continuationObservationSha256',
    'continuationObservation',
    'continuationLegalCandidateSetSha256',
    'continuationLegalCandidateCount',
    'continuationPrefixEventCount',
    'continuationPrefixSha256',
    'featureCutoff',
    'postDecisionOutcomeIncluded'
  ]);
  if (!isRecord(expected) || Object.keys(expected).some(key => !expectedFields.has(key))) {
    throw new TypeError('continuation receipt expected bindings contain unsupported fields');
  }
  const payload = { ...receipt };
  delete payload.receiptSha256;
  if (receipt.receiptSha256 !== issuedSha256 || hashJson(payload) !== issuedSha256) {
    fail('R824_CONTINUATION_RECEIPT_INTEGRITY_FAILURE',
      'simulator-created continuation receipt failed its immutable content digest');
  }
  if (receipt.schema !== CONTINUATION_RECEIPT_SCHEMA) {
    fail('R824_CONTINUATION_RECEIPT_SCHEMA_UNSUPPORTED',
      'simulator-created continuation receipt must use the full-verified-action-bound v3 schema');
  }
  validateCandidateTerminalOutcome(
    receipt.terminalOutcome, receipt.rootDecisionPointIdentity, receipt.terminalStateSha256
  );
  const receiptRootActionSha256 = receipt.rootCandidate?.action
    ? hashJson(receipt.rootCandidate.action) : null;
  if (receipt.rootCandidate?.actionSha256 !== receiptRootActionSha256) {
    fail('R824_CONTINUATION_RECEIPT_INTEGRITY_FAILURE',
      'simulator-created continuation receipt root-action digest does not match its stored action');
  }
  let receiptVerifiedRootActionSha256 = null;
  try {
    if (isRecord(receipt.rootCandidate?.verifiedRootAction)
        && counterfactualActionExecutionKey(receipt.rootCandidate.verifiedRootAction)
          === receipt.rootCandidate.executionKey) {
      receiptVerifiedRootActionSha256 = hashJson(receipt.rootCandidate.verifiedRootAction);
    }
  } catch (_error) {
    receiptVerifiedRootActionSha256 = null;
  }
  if (!receiptVerifiedRootActionSha256
      || receipt.rootCandidate?.verifiedRootActionSha256 !== receiptVerifiedRootActionSha256) {
    fail('R824_CONTINUATION_RECEIPT_INTEGRITY_FAILURE',
      'simulator-created continuation receipt original verified-action digest is invalid');
  }
  const actual = {
    candidateHandle: receipt.rootCandidate?.candidateHandle,
    rootActionSha256: receiptRootActionSha256,
    verifiedRootActionSha256: receiptVerifiedRootActionSha256,
    rootActionExecutionKey: receipt.rootCandidate?.executionKey,
    rootActionExecutionEventSha256: receipt.rootCandidate?.executionEvent?.eventSha256,
    rootCandidateSetIdentity: receipt.rootCandidateSetIdentity,
    sourceWorldId: receipt.sourceWorldIdentity?.worldId,
    sourceWorldStateSha256: receipt.sourceWorldIdentity?.worldStateSha256,
    knownnessSha256: receipt.sourceWorldIdentity?.knownnessSha256,
    sourceWorldIdentity: receipt.sourceWorldIdentity,
    beliefProviderIdentity: receipt.sourceWorldIdentity?.beliefProviderIdentity,
    scenarioMaterializationIdentity: receipt.sourceWorldIdentity?.scenarioMaterializationIdentity,
    rootDecisionPointIdentity: receipt.rootDecisionPointIdentity,
    rootDecisionPointSha256: hashJson(receipt.rootDecisionPointIdentity),
    opponentPolicyIdentity: receipt.opponentPolicyIdentity,
    simulatorIdentity: receipt.simulatorIdentity,
    rolloutConfiguration: receipt.rolloutConfiguration,
    rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
    utilityEvaluatorIdentity: receipt.utilityEvaluatorIdentity,
    trajectorySha256: receipt.trajectorySha256,
    trajectoryEventCount: receipt.trajectoryEventCount,
    terminalStateSha256: receipt.terminalStateSha256,
    terminalOutcome: receipt.terminalOutcome,
    continuationDecisionPointIdentity: receipt.continuation?.decisionPointIdentity,
    continuationCursor: receipt.continuation?.cursor,
    continuationStateSha256: receipt.continuation?.stateSha256,
    continuationObservationSha256: receipt.continuation?.observationSha256,
    continuationObservation: receipt.continuation?.observation,
    continuationLegalCandidateSetSha256: receipt.continuation?.legalCandidateSetSha256,
    continuationLegalCandidateCount: receipt.continuation?.legalCandidateCount,
    continuationPrefixEventCount: receipt.continuation?.prefixEventCount,
    continuationPrefixSha256: receipt.continuation?.prefixSha256,
    featureCutoff: receipt.continuation?.featureCutoff,
    postDecisionOutcomeIncluded: receipt.continuation?.postDecisionOutcomeIncluded
  };
  for (const [key, value] of Object.entries(expected)) {
    if (hashJson(actual[key]) !== hashJson(value)) {
      fail('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
        'simulator-created continuation receipt does not match expected ' + key);
    }
  }
  return receipt;
}

module.exports = Object.freeze({
  isSimulatorCreatedContinuationReceipt: ReceiptCapability.isSimulatorCreatedContinuationReceipt,
  assertSimulatorCreatedContinuationReceipt: ReceiptCapability.assertSimulatorCreatedContinuationReceipt,
  isSimulatorCreatedCandidateSetBindingReceipt:
    ReceiptCapability.isSimulatorCreatedCandidateSetBindingReceipt,
  assertSimulatorCreatedCandidateSetBindingReceipt:
    ReceiptCapability.assertSimulatorCreatedCandidateSetBindingReceipt,
  validateSimulatorCreatedContinuationReceipt
});
