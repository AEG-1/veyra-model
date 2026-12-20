'use strict';

const R824 = __require('src/strategy/opponent_policy_ensemble.js');
const Runner = __require('src/strategy/strategic_counterfactual_runner.js');
const LiveHypothesis = __require('src/strategy/live_hypothesis_decision.js');
const SelfPlay = __require('training/pipeline/engine_selfplay_runner.js');
const ContinuationFeatures = __require('src/strategy/candidate_continuation_feature_provider.js');
const ContinuationModel = __require('training/wpr/candidate_continuation_wpr_model.js');
const { sha256Hex, stable } = __require('src/core/sha256.js');

const RESULT_SCHEMA = 'veyra.wpr.r824_candidate_continuation_forecast_matrix.r419.v1';
const R824_RESULT_SCHEMA = 'veyra.strategic_move.mechanics_actor_state_policy_continuation.r824.v1';
const R824_MATRIX_CELL_SCHEMA = 'veyra.wpr.r824_candidate_continuation_forecast_cell.r419.v1';
const MAX_WORLD_POLICY_CELLS = 4096;

const GET_OWN_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const GET_PROTOTYPE_OF = Object.getPrototypeOf;
const ARRAY_IS_ARRAY = Array.isArray;
const OBJECT_PROTOTYPE = Object.prototype;
const ARRAY_PROTOTYPE = Array.prototype;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const NUMBER_IS_FINITE = Number.isFinite;
const STRING = String;

function fail(code, message) {
  const error = new TypeError(message);
  Object.defineProperty(error, 'code', {
    value: code, enumerable: true, configurable: true, writable: true
  });
  throw error;
}

function hasOwnDataDescriptor(descriptor) {
  return Boolean(descriptor && REFLECT_APPLY(HAS_OWN, descriptor, ['value']));
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object' || ARRAY_IS_ARRAY(value)) return false;
  try {
    const prototype = GET_PROTOTYPE_OF(value);
    return prototype === OBJECT_PROTOTYPE || prototype === null;
  } catch (_) {
    return false;
  }
}

function ownData(record, key, label, required = true) {
  if (!record || (typeof record !== 'object' && typeof record !== 'function')) {
    if (!required) return { present: false, value: undefined };
    fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be an object before reading ' + key);
  }
  let descriptor;
  try {
    descriptor = GET_OWN_DESCRIPTOR(record, key);
  } catch (_) {
    fail('WPR_R824_FORECAST_INPUT_UNINSPECTABLE', label + '.' + key + ' could not be inspected');
  }
  if (!descriptor) {
    if (!required) return { present: false, value: undefined };
    fail('WPR_R824_FORECAST_INPUT_FIELD_MISSING', label + '.' + key + ' is required');
  }
  if (!hasOwnDataDescriptor(descriptor)) {
    fail('WPR_R824_FORECAST_INPUT_ACCESSOR', label + '.' + key + ' must be own data');
  }
  return { present: true, value: descriptor.value };
}

function denseArray(value, label, maximum = MAX_WORLD_POLICY_CELLS) {
  let isArray;
  try { isArray = ARRAY_IS_ARRAY(value); } catch (_) { isArray = false; }
  if (!isArray) fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be an Array');
  try {
    if (GET_PROTOTYPE_OF(value) !== ARRAY_PROTOTYPE) {
      fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be an ordinary Array');
    }
  } catch (_) {
    fail('WPR_R824_FORECAST_INPUT_UNINSPECTABLE', label + ' prototype could not be inspected');
  }
  const lengthDescriptor = GET_OWN_DESCRIPTOR(value, 'length');
  if (!hasOwnDataDescriptor(lengthDescriptor)
      || !NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > maximum) {
    fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' length is invalid or exceeds its bound');
  }
  const rows = [];
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const descriptor = GET_OWN_DESCRIPTOR(value, STRING(index));
    if (!hasOwnDataDescriptor(descriptor) || descriptor.enumerable !== true) {
      fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be dense own-data at index ' + index);
    }
    rows.push(descriptor.value);
  }
  return rows;
}

function requiredText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be a nonempty string');
  }
  return value.trim();
}

function requiredDigest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be a SHA-256 digest');
  }
  return value.toLowerCase();
}

function identity(value, label) {
  if (!isPlainRecord(value)) fail('WPR_R824_FORECAST_POLICY_IDENTITY_INVALID', label + ' must be an ordinary record');
  const id = requiredText(ownData(value, 'id', label).value, label + '.id');
  const version = requiredText(ownData(value, 'version', label).value, label + '.version');
  const configSha256 = requiredDigest(ownData(value, 'configSha256', label).value, label + '.configSha256');
  return Object.freeze({ id, version, configSha256 });
}

function identityKey(value) {
  return JSON.stringify([value.id, value.version, value.configSha256]);
}

function safeErrorCode(error) {
  try {
    const descriptor = GET_OWN_DESCRIPTOR(error, 'code');
    return hasOwnDataDescriptor(descriptor) && typeof descriptor.value === 'string'
      ? descriptor.value : 'receipt_validation_failed';
  } catch (_) {
    return 'receipt_validation_failed';
  }
}

function same(left, right) {
  return Runner.hashJson(left) === Runner.hashJson(right);
}

function readDecisionPoint(value, label, actorId) {
  if (!isPlainRecord(value)) fail('WPR_R824_FORECAST_DECISION_POINT_INVALID', label + ' must be an ordinary record');
  const schema = ownData(value, 'schema', label).value;
  const pointActorId = requiredText(ownData(value, 'actorId', label).value, label + '.actorId');
  const side = ownData(value, 'side', label).value;
  const cursor = ownData(value, 'decisionCursor', label).value;
  const rootStateSha256 = requiredDigest(ownData(value, 'rootStateSha256', label).value, label + '.rootStateSha256');
  const candidateSetSha256 = requiredDigest(ownData(value, 'candidateSetSha256', label).value, label + '.candidateSetSha256');
  const candidateCount = ownData(value, 'candidateCount', label).value;
  if (schema !== 'veyra.strategic_move.decision_point_identity.r558.v1'
      || pointActorId !== actorId || !['ally', 'enemy'].includes(side)
      || !isPlainRecord(cursor) || !NUMBER_IS_SAFE_INTEGER(candidateCount) || candidateCount < 0) {
    fail('WPR_R824_FORECAST_DECISION_POINT_INVALID', label + ' does not identify the maintained R824 root decision point');
  }
  return { schema, actorId: pointActorId, side, decisionCursor: cursor,
    rootStateSha256, candidateSetSha256, candidateCount };
}

function matrixForWorldEvaluation(worldEvaluation, index, actorId, unionByExecution) {
  const label = 'worldPolicyEvaluations[' + index + ']';
  if (!isPlainRecord(worldEvaluation)) {
    fail('WPR_R824_FORECAST_MATRIX_INVALID', label + ' must be an ordinary record');
  }
  const scenarioId = requiredText(ownData(worldEvaluation, 'scenarioId', label).value, label + '.scenarioId');
  const status = ownData(worldEvaluation, 'status', label).value;
  if (status !== 'complete') {
    fail('WPR_R824_FORECAST_MATRIX_INCOMPLETE', label + ' is not a complete R824 mechanics-world result');
  }
  const decisionPoint = readDecisionPoint(ownData(worldEvaluation, 'decisionPointIdentity', label).value,
    label + '.decisionPointIdentity', actorId);
  const matrix = ownData(worldEvaluation, 'matrix', label).value;
  if (!isPlainRecord(matrix)) fail('WPR_R824_FORECAST_MATRIX_INVALID', label + '.matrix must be an ordinary record');
  const gridComplete = ownData(matrix, 'gridComplete', label + '.matrix').value;
  const receiptGridComplete = ownData(matrix, 'receiptGridComplete', label + '.matrix').value;
  const expectedCellCount = ownData(matrix, 'expectedCellCount', label + '.matrix').value;
  const completedCellCount = ownData(matrix, 'completedCellCount', label + '.matrix').value;
  const diversity = ownData(matrix, 'worldPolicyDiversity', label + '.matrix').value;
  const cells = denseArray(ownData(matrix, 'cells', label + '.matrix').value, label + '.matrix.cells');
  const coverage = ownData(matrix, 'continuationReceiptCoverage', label + '.matrix').value;
  if (gridComplete !== true || receiptGridComplete !== true
      || !NUMBER_IS_SAFE_INTEGER(expectedCellCount) || expectedCellCount < 1
      || completedCellCount !== expectedCellCount || cells.length !== expectedCellCount
      || !isPlainRecord(diversity) || !isPlainRecord(coverage)) {
    fail('WPR_R824_FORECAST_MATRIX_INCOMPLETE', label + ' does not contain a complete declared cell and receipt grid');
  }
  const worldIdCount = ownData(diversity, 'worldIdCount', label + '.matrix.worldPolicyDiversity').value;
  const opponentPolicyCount = ownData(diversity, 'opponentPolicyCount', label + '.matrix.worldPolicyDiversity').value;
  const expectedReceiptCount = ownData(coverage, 'expectedReceiptCount', label + '.matrix.continuationReceiptCoverage').value;
  const issuedReceiptCount = ownData(coverage, 'issuedReceiptCount', label + '.matrix.continuationReceiptCoverage').value;
  const unavailableReceiptCount = ownData(coverage, 'unavailableReceiptCount', label + '.matrix.continuationReceiptCoverage').value;
  const omittedCellReceiptCount = ownData(coverage, 'omittedCellReceiptCount', label + '.matrix.continuationReceiptCoverage').value;
  const notScheduledReceiptCount = ownData(coverage, 'notScheduledReceiptCount', label + '.matrix.continuationReceiptCoverage').value;
  if (!NUMBER_IS_SAFE_INTEGER(worldIdCount) || worldIdCount < 1
      || !NUMBER_IS_SAFE_INTEGER(opponentPolicyCount) || opponentPolicyCount < 1
      || worldIdCount * opponentPolicyCount !== expectedCellCount
      || expectedReceiptCount !== expectedCellCount * decisionPoint.candidateCount
      || issuedReceiptCount !== expectedReceiptCount
      || unavailableReceiptCount !== 0 || omittedCellReceiptCount !== 0
      || notScheduledReceiptCount !== 0) {
    fail('WPR_R824_FORECAST_MATRIX_INCOMPLETE', label + ' declared grid/receipt coverage is inconsistent');
  }
  const seenCellKeys = new Set();
  const rows = [];
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const cellLabel = label + '.matrix.cells[' + cellIndex + ']';
    const cell = cells[cellIndex];
    if (!isPlainRecord(cell) || ownData(cell, 'status', cellLabel).value !== 'complete') {
      fail('WPR_R824_FORECAST_MATRIX_INCOMPLETE', cellLabel + ' is not complete');
    }
    const worldId = requiredText(ownData(cell, 'worldId', cellLabel).value, cellLabel + '.worldId');
    const worldStateSha256 = requiredDigest(ownData(cell, 'worldStateSha256', cellLabel).value, cellLabel + '.worldStateSha256');
    const knownnessValue = ownData(cell, 'knownnessSha256', cellLabel).value;
    const knownnessSha256 = knownnessValue === null
      ? null : requiredDigest(knownnessValue, cellLabel + '.knownnessSha256');
    const opponentPolicyIdentity = identity(
      ownData(cell, 'opponentPolicyIdentity', cellLabel).value,
      cellLabel + '.opponentPolicyIdentity'
    );
    const cellKey = JSON.stringify([worldId, identityKey(opponentPolicyIdentity)]);
    if (seenCellKeys.has(cellKey)) {
      fail('WPR_R824_FORECAST_MATRIX_DUPLICATE_CELL', cellLabel + ' duplicates a world/policy cell');
    }
    seenCellKeys.add(cellKey);
    const outcomes = denseArray(
      ownData(cell, 'candidateOutcomes', cellLabel).value,
      cellLabel + '.candidateOutcomes',
      Math.max(1, decisionPoint.candidateCount)
    );
    if (outcomes.length !== decisionPoint.candidateCount) {
      fail('WPR_R824_FORECAST_MATRIX_INCOMPLETE', cellLabel + ' does not contain every exact root candidate row');
    }
    const firstCellRowIndex = rows.length;
    const verifiedRootActions = new Array(outcomes.length);
    let cellRootCandidateSetIdentity = null;
    let cellRootCandidateSetConsistent = true;
    for (let rowIndex = 0; rowIndex < outcomes.length; rowIndex += 1) {
      const outcomeLabel = cellLabel + '.candidateOutcomes[' + rowIndex + ']';
      const outcome = outcomes[rowIndex];
      if (!isPlainRecord(outcome)) fail('WPR_R824_FORECAST_MATRIX_INVALID', outcomeLabel + ' must be an ordinary record');
      const candidateIndex = ownData(outcome, 'candidateIndex', outcomeLabel).value;
      const candidateHandle = requiredText(ownData(outcome, 'candidateHandle', outcomeLabel).value, outcomeLabel + '.candidateHandle');
      const continuationReceiptStatus = ownData(outcome, 'continuationReceiptStatus', outcomeLabel).value;
      const receiptAvailable = ownData(outcome, 'receiptAvailable', outcomeLabel).value;
      const receipt = ownData(outcome, 'continuationReceipt', outcomeLabel, false).value;
      if (candidateIndex !== rowIndex || candidateHandle !== 'candidate:' + String(rowIndex)
          || continuationReceiptStatus !== 'issued' || receiptAvailable !== true || !receipt) {
        fail('WPR_R824_FORECAST_MATRIX_INCOMPLETE', outcomeLabel + ' is missing its exact issued continuation receipt');
      }
      const receiptBinding = validateReceiptForCell({
        receipt, candidateHandle, decisionPoint, worldId, worldStateSha256,
        knownnessSha256, opponentPolicyIdentity, outcomeLabel
      });
      if (receiptBinding.rootCandidateSetIdentity && receiptBinding.verifiedRootAction) {
        if (cellRootCandidateSetIdentity === null) {
          cellRootCandidateSetIdentity = receiptBinding.rootCandidateSetIdentity;
        } else if (!same(cellRootCandidateSetIdentity, receiptBinding.rootCandidateSetIdentity)) {
          cellRootCandidateSetConsistent = false;
        }
        verifiedRootActions[rowIndex] = receiptBinding.verifiedRootAction;
      } else {
        cellRootCandidateSetConsistent = false;
      }
      const unionRow = receiptBinding.executionKey
        ? unionByExecution.get(receiptBinding.executionKey) : null;
      let validationStatus = receiptBinding.status;
      let reason = receiptBinding.reason || null;
      if (validationStatus === 'validated' && !unionRow) {
        validationStatus = 'withheld';
        reason = 'candidate_not_in_cross_world_union';
      }
      rows.push({
        scenarioId,
        worldIndex: index,
        cellIndex,
        candidateIndex,
        candidateHandle,
        unionCandidateHandle: unionRow?.candidateHandle ?? null,
        executionKey: receiptBinding.executionKey ?? null,
        decisionPointIdentity: decisionPoint,
        worldId,
        worldStateSha256,
        knownnessSha256,
        opponentPolicyIdentity,
        receipt,
        validationStatus,
        reason,
        syntheticOnly: receiptBinding.syntheticOnly
      });
    }
    const candidateSetSha256 = cellRootCandidateSetIdentity
      && ownData(cellRootCandidateSetIdentity, 'candidateSetSha256',
        cellLabel + '.rootCandidateSetIdentity').value;
    const candidateSetCount = cellRootCandidateSetIdentity
      && ownData(cellRootCandidateSetIdentity, 'candidateCount',
        cellLabel + '.rootCandidateSetIdentity').value;
    const completeVerifiedActionSet = verifiedRootActions.length === outcomes.length
      && verifiedRootActions.every(action => action && typeof action === 'object');
    let verifiedActionSetSha256 = null;
    try {
      if (completeVerifiedActionSet) verifiedActionSetSha256 = Runner.hashJson(verifiedRootActions);
    } catch (_) {
      verifiedActionSetSha256 = null;
    }
    const exactCellCandidateSet = cellRootCandidateSetConsistent
      && completeVerifiedActionSet
      && candidateSetCount === outcomes.length
      && candidateSetSha256 === decisionPoint.candidateSetSha256
      && candidateSetSha256 === verifiedActionSetSha256;
    if (!exactCellCandidateSet) {
      for (let rowIndex = 0; rowIndex < outcomes.length; rowIndex += 1) {
        const row = rows[firstCellRowIndex + rowIndex];
        if (row.validationStatus === 'validated') {
          row.validationStatus = 'withheld';
          row.reason = 'receipt_cell_candidate_set_incomplete_or_mismatched';
        }
      }
    }
  }
  if (seenCellKeys.size !== expectedCellCount) {
    fail('WPR_R824_FORECAST_MATRIX_INCOMPLETE', label + ' does not contain a unique dense world/policy grid');
  }
  return { scenarioId, decisionPoint, expectedCellCount, rows };
}

function validateReceiptForCell({
  receipt, candidateHandle, decisionPoint, worldId, worldStateSha256,
  knownnessSha256, opponentPolicyIdentity, outcomeLabel
}) {
  if (!R824.isSimulatorCreatedContinuationReceipt(receipt)) {
    return { status: 'withheld', reason: 'receipt_not_issued_by_r824', executionKey: null, syntheticOnly: null };
  }
  let validated;
  try {
    validated = R824.validateSimulatorCreatedContinuationReceipt(receipt, {});
  } catch (error) {
    return { status: 'withheld', reason: safeErrorCode(error), executionKey: null, syntheticOnly: null };
  }
  let syntheticOnly;
  try {
    syntheticOnly = ownData(receipt, 'syntheticOnly', outcomeLabel + '.receipt').value;
  } catch (_) {
    return { status: 'withheld', reason: 'receipt_synthetic_disposition_invalid', executionKey: null, syntheticOnly: null };
  }
  if (syntheticOnly !== true && syntheticOnly !== false) {
    return { status: 'withheld', reason: 'receipt_synthetic_disposition_invalid', executionKey: null, syntheticOnly: null };
  }
  const rootCandidate = ownData(receipt, 'rootCandidate', outcomeLabel + '.receipt').value;
  if (!isPlainRecord(rootCandidate)) {
    return { status: 'withheld', reason: 'receipt_root_candidate_invalid', executionKey: null, syntheticOnly };
  }
  const verifiedRootAction = ownData(rootCandidate, 'verifiedRootAction', outcomeLabel + '.receipt.rootCandidate').value;
  if (!isPlainRecord(verifiedRootAction)) {
    return { status: 'withheld', reason: 'receipt_verified_root_action_missing', executionKey: null, syntheticOnly };
  }
  const rootCandidateSetIdentity = ownData(receipt, 'rootCandidateSetIdentity', outcomeLabel + '.receipt').value;
  if (!isPlainRecord(rootCandidateSetIdentity)) {
    return {
      status: 'withheld', reason: 'receipt_root_candidate_set_identity_invalid',
      executionKey: null, syntheticOnly
    };
  }
  let executionKey;
  try {
    executionKey = LiveHypothesis.candidateExecutionIdentity(verifiedRootAction);
  } catch (_) {
    return {
      status: 'withheld', reason: 'receipt_verified_root_action_identity_invalid',
      executionKey: null, syntheticOnly, rootCandidateSetIdentity, verifiedRootAction
    };
  }
  const actionActorId = ownData(verifiedRootAction, 'actorId',
    outcomeLabel + '.receipt.rootCandidate.verifiedRootAction').value;
  const issuerExecutionKey = ownData(rootCandidate, 'executionKey', outcomeLabel + '.receipt.rootCandidate').value;
  if (actionActorId !== decisionPoint.actorId) {
    return {
      status: 'withheld', reason: 'receipt_verified_root_action_actor_mismatch',
      executionKey, syntheticOnly, rootCandidateSetIdentity, verifiedRootAction
    };
  }
  if (executionKey !== issuerExecutionKey
      || ownData(rootCandidate, 'candidateHandle', outcomeLabel + '.receipt.rootCandidate').value !== candidateHandle) {
    return {
      status: 'withheld', reason: 'receipt_verified_root_action_identity_mismatch',
      executionKey, syntheticOnly, rootCandidateSetIdentity, verifiedRootAction
    };
  }
  try {
    validated = R824.validateSimulatorCreatedContinuationReceipt(receipt, {
      candidateHandle,
      rootDecisionPointIdentity: decisionPoint,
      sourceWorldId: worldId,
      sourceWorldStateSha256: worldStateSha256,
      knownnessSha256,
      opponentPolicyIdentity
    });
  } catch (error) {
    return {
      status: 'withheld',
      reason: safeErrorCode(error),
      executionKey,
      syntheticOnly,
      rootCandidateSetIdentity,
      verifiedRootAction
    };
  }
  return {
    status: 'validated', receipt: validated, executionKey, syntheticOnly,
    rootCandidateSetIdentity, verifiedRootAction
  };
}
function normalizeModelBundles(value, requiredPolicies) {
  const bundles = denseArray(value, 'modelBundles', 256);
  const requiredKeys = new Set(requiredPolicies.map(identityKey));
  const byPolicy = new Map();
  for (let index = 0; index < bundles.length; index += 1) {
    const label = 'modelBundles[' + index + ']';
    const bundle = bundles[index];
    if (!isPlainRecord(bundle)
        || Object.keys(bundle).sort().join('|') !== 'calibration|model') {
      fail('WPR_R824_FORECAST_MODEL_BUNDLE_INVALID',
        label + ' must contain exactly model and calibration own-data fields');
    }
    const model = ownData(bundle, 'model', label).value;
    const calibration = ownData(bundle, 'calibration', label).value;
    if (!isPlainRecord(model)) fail('WPR_R824_FORECAST_MODEL_BUNDLE_INVALID', label + '.model must be an ordinary record');
    const policy = identity(ownData(model, 'opponentPolicyIdentity', label + '.model').value,
      label + '.model.opponentPolicyIdentity');
    const key = identityKey(policy);
    if (!requiredKeys.has(key)) {
      fail('WPR_R824_FORECAST_MODEL_BUNDLE_MISMATCH', label + ' contains an opponent policy absent from the R824 grid');
    }
    if (byPolicy.has(key)) {
      fail('WPR_R824_FORECAST_MODEL_BUNDLE_DUPLICATE', label + ' duplicates a model bundle for one opponent policy');
    }
    byPolicy.set(key, { model, calibration, policy });
  }
  const missing = requiredPolicies.filter(policy => !byPolicy.has(identityKey(policy)));
  if (missing.length > 0) {
    return { status: 'missing', missing, byPolicy };
  }
  const models = [...byPolicy.values()];
  if (models.length > 1) {
    const first = models[0].model;
    const commonFields = ['policyIdentity', 'simulatorIdentity',
      'rolloutConfigurationSha256', 'utilityEvaluatorIdentity',
      'featureProviderIdentity', 'featureProviderIdentitySha256'];
    for (let index = 1; index < models.length; index += 1) {
      for (const field of commonFields) {
        const left = ownData(first, field, 'modelBundles[0].model').value;
        const right = ownData(models[index].model, field,
          'modelBundles[' + index + '].model').value;
        if (!same(left, right)) {
          fail('WPR_R824_FORECAST_MODEL_BUNDLE_MIXED_IDENTITY',
            'opponent-policy model bundles do not share one continuation policy, simulator, rollout, utility and feature-provider lineage');
        }
      }
    }
  }
  return { status: 'complete', missing: [], byPolicy };
}

function createEvaluators(modelBundles) {
  const registered = SelfPlay.resolveRegisteredCandidateContinuationFeatureProvider();
  if (!registered || registered.provider !== ContinuationFeatures.buildCandidateContinuationFeatures) {
    fail('WPR_R824_FORECAST_FEATURE_PROVIDER_UNAVAILABLE',
      'the exact registered R419 candidate-continuation feature provider is unavailable');
  }
  const featureProviderIdentity = ContinuationFeatures.createCandidateContinuationFeatureProviderIdentity({
    sourceSha256: registered.sourceSha256
  });
  const featureProviderIdentitySha256 = sha256Hex(stable(featureProviderIdentity));
  const evaluators = new Map();
  for (const [key, bundle] of modelBundles.byPolicy) {
    const modelFeatureIdentitySha256 = ownData(bundle.model, 'featureProviderIdentitySha256', 'model bundle.model').value;
    if (modelFeatureIdentitySha256 !== featureProviderIdentitySha256
        || !same(ownData(bundle.model, 'featureProviderIdentity', 'model bundle.model').value,
          featureProviderIdentity)) {
      fail('WPR_R824_FORECAST_FEATURE_PROVIDER_MISMATCH',
        'calibrated model bundle does not use the exact registered R419 feature-provider identity');
    }
    const modelSha = requiredDigest(
      ownData(bundle.model, 'modelSha256', 'model bundle.model').value,
      'model bundle.model.modelSha256'
    );
    const evaluator = ContinuationModel.createCandidateContinuationWprEvaluator({
      model: bundle.model,
      calibration: bundle.calibration,
      featureProvider: ContinuationFeatures.buildCandidateContinuationFeatures,
      featureProviderIdentity,
      featureProviderIdentitySha256,
      id: 'r824-r419-forecast-' + modelSha.slice(0, 12)
    });
    evaluators.set(key, evaluator);
  }
  return evaluators;
}

function createEmptyPolicyRanges(rows, requiredPolicies) {
  const byCandidate = new Map();
  for (const row of rows) {
    if (!row.executionKey || !row.unionCandidateHandle) continue;
    if (!byCandidate.has(row.executionKey)) byCandidate.set(row.executionKey, {
      candidateHandle: row.unionCandidateHandle,
      executionKey: row.executionKey,
      expectedForecastCount: 0,
      forecastCount: 0,
      withheldCount: 0,
      policyRanges: requiredPolicies.map(policy => ({
        opponentPolicyIdentity: policy,
        expectedForecastCount: 0,
        forecastCount: 0,
        withheldCount: 0,
        probabilityRange: null
      }))
    });
    const candidate = byCandidate.get(row.executionKey);
    const range = candidate.policyRanges.find(value =>
      identityKey(value.opponentPolicyIdentity) === identityKey(row.opponentPolicyIdentity));
    candidate.expectedForecastCount += 1;
    range.expectedForecastCount += 1;
  }
  return byCandidate;
}

function buildForecastMatrix({ result, modelBundles = [] } = {}) {
  if (!isPlainRecord(result)
      || ownData(result, 'schema', 'r824Result').value !== R824_RESULT_SCHEMA
      || ownData(result, 'probabilitiesAssigned', 'r824Result').value !== false
      || ownData(result, 'liveSubmissionAuthorized', 'r824Result').value !== false) {
    fail('WPR_R824_FORECAST_RESULT_SCHEMA_MISMATCH',
      'R824 forecast consumer requires the maintained probability-free, non-authorizing R824 result');
  }
  const actorId = requiredText(ownData(result, 'actorId', 'r824Result').value, 'r824Result.actorId');
  const ranking = ownData(result, 'ranking', 'r824Result').value;
  if (!isPlainRecord(ranking)) fail('WPR_R824_FORECAST_RESULT_INVALID', 'r824Result.ranking must be an ordinary record');
  const rankedCandidates = denseArray(
    ownData(ranking, 'rankedCandidates', 'r824Result.ranking').value,
    'r824Result.ranking.rankedCandidates',
    100000
  );
  const unionByExecution = new Map();
  const unionRows = [];
  for (let index = 0; index < rankedCandidates.length; index += 1) {
    const label = 'r824Result.ranking.rankedCandidates[' + index + ']';
    const candidate = rankedCandidates[index];
    if (!isPlainRecord(candidate)) fail('WPR_R824_FORECAST_RESULT_INVALID', label + ' must be an ordinary record');
    const candidateHandle = requiredText(ownData(candidate, 'candidateHandle', label).value, label + '.candidateHandle');
    const executionKey = requiredText(ownData(candidate, 'executionKey', label).value, label + '.executionKey');
    if (unionByExecution.has(executionKey)) {
      fail('WPR_R824_FORECAST_CANDIDATE_UNION_DUPLICATE', label + ' duplicates a cross-world candidate execution identity');
    }
    const row = { candidateHandle, executionKey };
    unionByExecution.set(executionKey, row);
    unionRows.push(row);
  }
  const worldEvaluations = denseArray(
    ownData(result, 'worldPolicyEvaluations', 'r824Result').value,
    'r824Result.worldPolicyEvaluations',
    256
  );
  if (worldEvaluations.length < 1) {
    fail('WPR_R824_FORECAST_MATRIX_INCOMPLETE', 'R824 result has no mechanics-world policy matrices');
  }
  const matrices = [];
  const allRows = [];
  const requiredPolicyMap = new Map();
  let expectedCellCount = 0;
  let completedCellCount = 0;
  let expectedForecastCount = 0;
  for (let index = 0; index < worldEvaluations.length; index += 1) {
    const parsed = matrixForWorldEvaluation(worldEvaluations[index], index, actorId, unionByExecution);
    matrices.push(parsed);
    expectedCellCount += parsed.expectedCellCount;
    completedCellCount += parsed.rows.length;
    for (const cell of parsed.rows) {
      const policyKey = identityKey(cell.opponentPolicyIdentity);
      requiredPolicyMap.set(policyKey, cell.opponentPolicyIdentity);
      expectedForecastCount += cell.rows.length;
      allRows.push(...cell.rows);
    }
  }
  const requiredPolicies = [...requiredPolicyMap.values()];
  const bundleResult = normalizeModelBundles(modelBundles, requiredPolicies);
  if (bundleResult.status !== 'complete') {
    return emptyResult('withheld_missing_policy_model_bundle', {
      expectedCellCount, completedCellCount, expectedForecastCount,
      requiredPolicyCount: requiredPolicies.length,
      missingPolicyCount: bundleResult.missing.length,
      missingPolicies: bundleResult.missing,
      candidateCount: unionRows.length,
      withheldForecastCount: expectedForecastCount
    });
  }
  const sourceEligibleRows = allRows.filter(row =>
    row.validationStatus === 'validated' && row.syntheticOnly === false && row.unionCandidateHandle !== null);
  const evaluators = sourceEligibleRows.length > 0 ? createEvaluators(bundleResult) : new Map();
  const forecasts = [];
  const withheldRows = [];
  const candidateRanges = createEmptyPolicyRanges(allRows, requiredPolicies);
  for (const row of allRows) {
    if (row.validationStatus !== 'validated' || row.syntheticOnly !== false
        || row.unionCandidateHandle === null) {
      const reason = row.validationStatus !== 'validated'
        ? row.reason || 'receipt_or_candidate_binding_incomplete'
        : row.syntheticOnly === true ? 'synthetic_receipt_ineligible'
          : row.reason || 'receipt_or_candidate_binding_incomplete';
      withheldRows.push({
        mechanicsScenarioId: row.scenarioId,
        worldId: row.worldId,
        opponentPolicyIdentity: row.opponentPolicyIdentity,
        candidateHandle: row.unionCandidateHandle,
        executionKey: row.executionKey,
        reason
      });
      const candidate = row.executionKey ? candidateRanges.get(row.executionKey) : null;
      if (candidate) {
        candidate.withheldCount += 1;
        const policyRange = candidate.policyRanges.find(value =>
          identityKey(value.opponentPolicyIdentity) === identityKey(row.opponentPolicyIdentity));
        policyRange.withheldCount += 1;
      }
      continue;
    }
    const key = identityKey(row.opponentPolicyIdentity);
    const evaluator = evaluators.get(key);
    const expectedBindings = {
      candidateHandle: row.candidateHandle,
      rootDecisionPointIdentity: row.decisionPointIdentity,
      sourceWorldId: row.worldId,
      sourceWorldStateSha256: row.worldStateSha256,
      knownnessSha256: row.knownnessSha256,
      opponentPolicyIdentity: row.opponentPolicyIdentity
    };
    const forecast = evaluator({ receipt: row.receipt, expectedBindings });
    const calibratedProbability = ownData(forecast, 'probability', 'R419 forecast').value;
    const rawProbability = ownData(forecast, 'rawProbability', 'R419 forecast').value;
    if (!NUMBER_IS_FINITE(calibratedProbability) || calibratedProbability < 0 || calibratedProbability > 1
        || !NUMBER_IS_FINITE(rawProbability) || rawProbability < 0 || rawProbability > 1) {
      fail('WPR_R824_FORECAST_PREDICTION_INVALID', 'R419 returned a probability outside [0,1]');
    }
    forecasts.push({
      schema: R824_MATRIX_CELL_SCHEMA,
      mechanicsScenarioId: row.scenarioId,
      worldId: row.worldId,
      worldStateSha256: row.worldStateSha256,
      knownnessSha256: row.knownnessSha256,
      opponentPolicyIdentity: row.opponentPolicyIdentity,
      candidateHandle: row.unionCandidateHandle,
      executionKey: row.executionKey,
      rootCandidateHandle: row.candidateHandle,
      rootActionSha256: ownData(row.receipt.rootCandidate, 'actionSha256', 'receipt.rootCandidate').value,
      verifiedRootActionSha256: ownData(row.receipt.rootCandidate, 'verifiedRootActionSha256', 'receipt.rootCandidate').value,
      continuationCursor: ownData(row.receipt.continuation, 'cursor', 'receipt.continuation').value,
      continuationObservationSha256: ownData(row.receipt.continuation, 'observationSha256', 'receipt.continuation').value,
      receiptSha256: ownData(row.receipt, 'receiptSha256', 'receipt').value,
      rawProbability,
      probability: calibratedProbability,
      calibrationKind: ownData(forecast, 'calibrationKind', 'R419 forecast').value,
      modelSha256: ownData(forecast, 'modelSha256', 'R419 forecast').value,
      qualification: 'development_calibration_only_not_qualified',
      decisionInfluenceAuthorized: false,
      liveSubmissionAuthorized: false
    });
    const candidate = candidateRanges.get(row.executionKey);
    candidate.forecastCount += 1;
    const policyRange = candidate.policyRanges.find(value =>
      identityKey(value.opponentPolicyIdentity) === identityKey(row.opponentPolicyIdentity));
    policyRange.forecastCount += 1;
    const current = policyRange.probabilityRange;
    policyRange.probabilityRange = current === null
      ? { min: calibratedProbability, max: calibratedProbability }
      : { min: Math.min(current.min, calibratedProbability), max: Math.max(current.max, calibratedProbability) };
  }
  const candidateSummaries = [...candidateRanges.values()].map(candidate => ({
    ...candidate,
    policyRanges: candidate.policyRanges.map(range => ({ ...range }))
  }));
  return {
    schema: RESULT_SCHEMA,
    status: forecasts.length === 0 ? 'withheld_no_source_eligible_forecasts'
      : withheldRows.length === 0 ? 'complete_conditional_forecast_matrix'
        : 'partial_conditional_forecast_matrix',
    actorId,
    coverage: {
      expectedCellCount,
      completedCellCount,
      expectedForecastCount,
      forecastCount: forecasts.length,
      withheldForecastCount: withheldRows.length,
      requiredPolicyCount: requiredPolicies.length,
      candidateCount: unionRows.length
    },
    forecasts,
    withheldRows,
    candidates: candidateSummaries,
    probabilitiesAssigned: false,
    probabilitiesAveragedAcrossWorldsOrPolicies: false,
    scenarioLikelihoodsAssigned: false,
    decisionInfluenceAuthorized: false,
    liveSubmissionAuthorized: false,
    qualification: 'conditional_R824_cell_forecasts_from_R419_calibrated_model_not_qualified_not_decision_authority'
  };
}

function emptyResult(status, coverage) {
  return {
    schema: RESULT_SCHEMA, status, coverage,
    forecasts: [], withheldRows: [], candidates: [],
    probabilitiesAssigned: false,
    probabilitiesAveragedAcrossWorldsOrPolicies: false,
    scenarioLikelihoodsAssigned: false,
    decisionInfluenceAuthorized: false,
    liveSubmissionAuthorized: false,
    qualification: 'no_forecast_emitted_incomplete_or_ineligible_R824_coverage'
  };
}

module.exports = Object.freeze({
  RESULT_SCHEMA,
  R824_RESULT_SCHEMA,
  buildForecastMatrix
});
