'use strict';

// Node-only downstream projection for the maintained R824 mechanics-world
// result. This module never creates receipts, features, probabilities or
// evaluators from caller code: receipt authenticity remains with the exact
// R824 issuer and scoring remains with the maintained R419 evaluator.

const R824 = __require('src/strategy/opponent_policy_ensemble.js');
const R824Consumer = __require('src/strategy/strategic_mechanics_r824_continuation_consumer.js');
const R173 = __require('src/strategy/strategic_counterfactual_runner.js');
const LiveHypothesis = __require('src/strategy/live_hypothesis_decision.js');
const ContinuationModel = __require('training/wpr/candidate_continuation_wpr_model.js');
const ContinuationFeatures = __require('src/strategy/candidate_continuation_feature_provider.js');
const SelfPlay = __require('training/pipeline/engine_selfplay_runner.js');
const Learning = __require('training/pipeline/engine_selfplay_learning.js');
const EngineSimulatorIdentity = __require('src/strategy/engine_simulator_identity.js');

const RESULT_SCHEMA = 'veyra.wpr.candidate_continuation_forecast_matrix.r419.v1';
const ROOT_CANDIDATE_EXECUTION_IDENTITY_SCHEMA =
  'veyra.r824.root_candidate_execution_identity.v1';
const CANDIDATE_SET_ENVELOPE_SCHEMA =
  'veyra.r824.root_candidate_set_binding_envelope.v2';
const ROOT_CANDIDATE_SET_BINDING_SCHEMA =
  'veyra.r824.verified_root_candidate_set_binding.v1';

function fail(message, code) {
  const error = new TypeError(message);
  Object.defineProperty(error, 'code', {
    value: code, enumerable: true, configurable: true, writable: true
  });
  throw error;
}

function isRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch (_) {
    return false;
  }
}

function ownData(record, key, label) {
  if (!isRecord(record)) fail(label + ' must be a plain record', 'R419_CONTINUATION_MATRIX_RECORD_INVALID');
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch (_) {
    fail(label + '.' + key + ' descriptor is uninspectable', 'R419_CONTINUATION_MATRIX_RECORD_INVALID');
  }
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
      || descriptor.enumerable !== true) {
    fail(label + '.' + key + ' must be an own enumerable data property',
      'R419_CONTINUATION_MATRIX_FIELD_INVALID');
  }
  return descriptor.value;
}

function optionalOwnData(record, key) {
  if (!isRecord(record)) return { present: false, value: undefined };
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch (_) {
    return { present: false, value: undefined };
  }
  if (!descriptor) return { present: false, value: undefined };
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value') || descriptor.enumerable !== true) {
    return { present: false, value: undefined };
  }
  return { present: true, value: descriptor.value };
}

function denseArray(value, label, maximum = 100000) {
  if (!Array.isArray(value)) fail(label + ' must be an array', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID');
  let lengthDescriptor;
  try {
    lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  } catch (_) {
    fail(label + ' length is uninspectable', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID');
  }
  const length = lengthDescriptor
    && Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
    ? lengthDescriptor.value : -1;
  if (!Number.isSafeInteger(length) || length < 0 || length > maximum) {
    fail(label + ' length is outside the supported bound', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID');
  }
  const rows = new Array(length);
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    } catch (_) {
      fail(label + '[' + index + '] is uninspectable', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID');
    }
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || descriptor.enumerable !== true) {
      fail(label + ' must be dense own-data indexed rows', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID');
    }
    rows[index] = descriptor.value;
  }
  return rows;
}

function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    fail(label + ' must be a nonempty string', 'R419_CONTINUATION_MATRIX_IDENTITY_INVALID');
  }
  return value;
}

function digest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail(label + ' must be a SHA-256 digest', 'R419_CONTINUATION_MATRIX_IDENTITY_INVALID');
  }
  return value.toLowerCase();
}

function identityKey(value, label) {
  if (!isRecord(value)) fail(label + ' must be a policy identity record', 'R419_CONTINUATION_MATRIX_IDENTITY_INVALID');
  return JSON.stringify([
    text(ownData(value, 'id', label), label + '.id'),
    text(ownData(value, 'version', label), label + '.version'),
    digest(ownData(value, 'configSha256', label), label + '.configSha256')
  ]);
}

function sameHash(left, right) {
  return R173.hashJson(left) === R173.hashJson(right);
}

function boundedCount(value, label) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 1000000) {
    fail(label + ' must be a bounded nonnegative integer', 'R419_CONTINUATION_MATRIX_COVERAGE_INVALID');
  }
  return value;
}

function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      deepFreeze(descriptor.value, seen);
    }
  }
  return Object.freeze(value);
}

function validateDecisionPoint(value, label) {
  if (!isRecord(value)
      || ownData(value, 'schema', label) !== R824.DECISION_POINT_SCHEMA) {
    fail(label + ' does not use the maintained R824 decision-point schema',
      'R419_CONTINUATION_MATRIX_DECISION_POINT_INVALID');
  }
  const actorId = text(ownData(value, 'actorId', label), label + '.actorId');
  const side = ownData(value, 'side', label);
  if (side !== 'ally' && side !== 'enemy') {
    fail(label + '.side is invalid', 'R419_CONTINUATION_MATRIX_DECISION_POINT_INVALID');
  }
  const cursor = ownData(value, 'decisionCursor', label);
  if (!isRecord(cursor)) fail(label + '.decisionCursor is invalid', 'R419_CONTINUATION_MATRIX_DECISION_POINT_INVALID');
  for (const field of ['turnNo', 'actionIndex', 'eventOrder']) {
    boundedCount(ownData(cursor, field, label + '.decisionCursor'), label + '.decisionCursor.' + field);
  }
  digest(ownData(value, 'rootStateSha256', label), label + '.rootStateSha256');
  digest(ownData(value, 'candidateSetSha256', label), label + '.candidateSetSha256');
  boundedCount(ownData(value, 'candidateCount', label), label + '.candidateCount');
  if (ownData(value, 'candidateCount', label) < 1) {
    fail(label + '.candidateCount must be positive', 'R419_CONTINUATION_MATRIX_DECISION_POINT_INVALID');
  }
  return value;
}

function validateCandidateSetEnvelope(envelope, decisionPoint, matrix, label) {
  if (!isRecord(envelope)) fail(label + ' candidate-set receipt is missing', 'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  const schema = ownData(envelope, 'schema', label);
  const evaluationSchema = ownData(envelope, 'evaluationSchema', label);
  const decisionPointSha256 = ownData(envelope, 'decisionPointSha256', label);
  const worldInventorySha256 = ownData(envelope, 'worldInventorySha256', label);
  const evaluationCoverageSha256 = ownData(envelope, 'evaluationCoverageSha256', label);
  const binding = ownData(envelope, 'candidateSetBinding', label);
  const cells = denseArray(ownData(envelope, 'cells', label), label + '.cells', 100000);
  const envelopeSha256 = digest(ownData(envelope, 'envelopeSha256', label), label + '.envelopeSha256');
  if (schema !== CANDIDATE_SET_ENVELOPE_SCHEMA
      || evaluationSchema !== R824.EVALUATION_SCHEMA
      || decisionPointSha256 !== R173.hashJson(decisionPoint)
      || !digest(worldInventorySha256, label + '.worldInventorySha256')
      || !digest(evaluationCoverageSha256, label + '.evaluationCoverageSha256')) {
    fail(label + ' candidate-set envelope identity is inconsistent',
      'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  }
  if (!isRecord(binding)
      || ownData(binding, 'schema', label + '.candidateSetBinding') !== ROOT_CANDIDATE_SET_BINDING_SCHEMA
      || ownData(binding, 'decisionPointSha256', label + '.candidateSetBinding') !== decisionPointSha256
      || ownData(binding, 'candidateSetSha256', label + '.candidateSetBinding')
        !== ownData(decisionPoint, 'candidateSetSha256', label + '.decisionPointIdentity')
      || ownData(binding, 'candidateCount', label + '.candidateSetBinding')
        !== ownData(decisionPoint, 'candidateCount', label + '.decisionPointIdentity')) {
    fail(label + ' candidate-set binding does not match the exact R824 decision point',
      'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  }
  const orderedHashes = denseArray(
    ownData(binding, 'orderedCandidateExecutionIdentitySha256s', label + '.candidateSetBinding'),
    label + '.candidateSetBinding.orderedCandidateExecutionIdentitySha256s', 256);
  if (orderedHashes.length !== ownData(decisionPoint, 'candidateCount', label)) {
    fail(label + ' candidate-set binding has the wrong candidate count',
      'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  }
  for (const value of orderedHashes) digest(value, label + '.candidateSetBinding.candidateExecutionIdentitySha256');
  const bindingPayload = {
    schema: ownData(binding, 'schema', label + '.candidateSetBinding'),
    decisionPointSha256: ownData(binding, 'decisionPointSha256', label + '.candidateSetBinding'),
    candidateSetSha256: ownData(binding, 'candidateSetSha256', label + '.candidateSetBinding'),
    candidateCount: ownData(binding, 'candidateCount', label + '.candidateSetBinding'),
    orderedCandidateExecutionIdentitySha256s: orderedHashes
  };
  if (digest(ownData(binding, 'bindingSha256', label + '.candidateSetBinding'),
    label + '.candidateSetBinding.bindingSha256') !== R173.hashJson(bindingPayload)) {
    fail(label + ' candidate-set binding digest is invalid', 'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  }
  const envelopePayload = {
    schema, evaluationSchema, decisionPointSha256, worldInventorySha256,
    evaluationCoverageSha256, candidateSetBinding: binding, cells
  };
  if (envelopeSha256 !== R173.hashJson(envelopePayload)
      || cells.length !== matrix.cells.length) {
    fail(label + ' candidate-set envelope digest or cell count is invalid',
      'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  }
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const bindingCell = cells[cellIndex];
    const matrixCell = matrix.cells[cellIndex];
    if (!isRecord(bindingCell) || !isRecord(matrixCell)) {
      fail(label + ' envelope cell binding is malformed', 'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
    }
    if (ownData(bindingCell, 'worldId', label + '.receipt.cells[' + cellIndex + ']')
          !== ownData(matrixCell, 'worldId', label + '.matrix.cells[' + cellIndex + ']')
        || !sameHash(ownData(bindingCell, 'opponentPolicyIdentity', label + '.receipt.cells[' + cellIndex + ']'),
          ownData(matrixCell, 'opponentPolicyIdentity', label + '.matrix.cells[' + cellIndex + ']'))
        || ownData(bindingCell, 'candidateSetBindingSha256', label + '.receipt.cells[' + cellIndex + ']')
          !== ownData(binding, 'bindingSha256', label + '.candidateSetBinding')
        || !digest(ownData(bindingCell, 'cellSha256', label + '.receipt.cells[' + cellIndex + ']'),
          label + '.receipt.cells[' + cellIndex + '].cellSha256')) {
      fail(label + ' candidate-set cell binding does not match its matrix cell',
        'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
    }
    const candidateRows = denseArray(
      ownData(bindingCell, 'candidateRows', label + '.receipt.cells[' + cellIndex + ']'),
      label + '.receipt.cells[' + cellIndex + '].candidateRows', 256);
    const matrixRows = denseArray(
      ownData(matrixCell, 'candidateOutcomes', label + '.matrix.cells[' + cellIndex + ']'),
      label + '.matrix.cells[' + cellIndex + '].candidateOutcomes', 256);
    if (candidateRows.length !== orderedHashes.length || matrixRows.length !== orderedHashes.length) {
      fail(label + ' cell candidate rows are not complete', 'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
    }
    for (let candidateIndex = 0; candidateIndex < candidateRows.length; candidateIndex += 1) {
      const receiptRow = candidateRows[candidateIndex];
      const matrixRow = matrixRows[candidateIndex];
      if (!isRecord(receiptRow) || !isRecord(matrixRow)
          || ownData(receiptRow, 'candidateIndex', label) !== candidateIndex
          || ownData(receiptRow, 'candidateHandle', label) !== 'candidate:' + candidateIndex
          || ownData(matrixRow, 'candidateHandle', label) !== 'candidate:' + candidateIndex
          || ownData(receiptRow, 'candidateExecutionIdentitySha256', label) !== orderedHashes[candidateIndex]) {
        fail(label + ' cell candidate ordinal does not match its binding envelope',
          'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
      }
      digest(ownData(receiptRow, 'candidateOutcomeSha256', label), label + '.candidateOutcomeSha256');
    }
  }
  return { binding, orderedHashes, envelope };
}

function summarizeSourceWorld(cell) {
  const worldId = text(ownData(cell, 'worldId', 'R824.matrix.cell'), 'R824.matrix.cell.worldId');
  const worldStateSha256 = digest(
    ownData(cell, 'worldStateSha256', 'R824.matrix.cell'),
    'R824.matrix.cell.worldStateSha256'
  );
  const knownnessValue = ownData(cell, 'knownnessSha256', 'R824.matrix.cell');
  const knownnessSha256 = knownnessValue === null ? null
    : digest(knownnessValue, 'R824.matrix.cell.knownnessSha256');
  return { worldId, worldStateSha256, knownnessSha256 };
}

function validateMatrixWorld(world, index, candidateRows) {
  const label = 'r824Result.worldPolicyEvaluations[' + index + ']';
  if (!isRecord(world)
      || ownData(world, 'worldIndex', label) !== index
      || typeof ownData(world, 'scenarioId', label) !== 'string'
      || !ownData(world, 'scenarioId', label).trim()) {
    fail(label + ' must retain its mechanics-world ordinal and scenario identity',
      'R419_CONTINUATION_MATRIX_WORLD_INVALID');
  }
  if (ownData(world, 'status', label) !== 'complete') {
    return { complete: false, reason: 'r824_mechanics_world_not_complete' };
  }
  const decisionPoint = validateDecisionPoint(ownData(world, 'decisionPointIdentity', label),
    label + '.decisionPointIdentity');
  const matrix = ownData(world, 'matrix', label);
  if (!isRecord(matrix)) fail(label + '.matrix is missing', 'R419_CONTINUATION_MATRIX_GRID_INVALID');
  const cells = denseArray(ownData(matrix, 'cells', label), label + '.matrix.cells', 100000);
  const candidates = denseArray(ownData(matrix, 'candidates', label), label + '.matrix.candidates', 256);
  const expectedCellCount = boundedCount(
    ownData(matrix, 'expectedCellCount', label), label + '.matrix.expectedCellCount'
  );
  const completedCellCount = boundedCount(
    ownData(matrix, 'completedCellCount', label), label + '.matrix.completedCellCount'
  );
  if (ownData(matrix, 'gridComplete', label) !== true
      || ownData(matrix, 'receiptGridComplete', label) !== true
      || completedCellCount !== expectedCellCount || cells.length !== expectedCellCount
      || candidates.length !== decisionPoint.candidateCount) {
    return { complete: false, reason: 'r824_declared_grid_or_receipt_coverage_incomplete' };
  }
  const receiptCoverage = ownData(matrix, 'continuationReceiptCoverage', label);
  if (!isRecord(receiptCoverage)
      || ownData(receiptCoverage, 'complete', label) !== true
      || ownData(receiptCoverage, 'expectedReceiptCount', label)
        !== expectedCellCount * candidates.length
      || ownData(receiptCoverage, 'issuedReceiptCount', label)
        !== expectedCellCount * candidates.length
      || ownData(receiptCoverage, 'unavailableReceiptCount', label) !== 0
      || ownData(receiptCoverage, 'omittedCellReceiptCount', label) !== 0
      || ownData(receiptCoverage, 'notScheduledReceiptCount', label) !== 0) {
    return { complete: false, reason: 'r824_continuation_receipt_coverage_incomplete' };
  }
  const seenCells = new Set();
  const policyIdentities = new Map();
  const sourceWorlds = new Set();
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const cell = cells[cellIndex];
    if (!isRecord(cell)) fail(label + '.matrix.cells[' + cellIndex + '] is invalid',
      'R419_CONTINUATION_MATRIX_GRID_INVALID');
    const worldIdentity = summarizeSourceWorld(cell);
    const policy = ownData(matrixCellPolicy = cell, 'opponentPolicyIdentity', label + '.matrix.cells[' + cellIndex + ']');
    const policyKey = identityKey(policy, label + '.matrix.cells[' + cellIndex + '].opponentPolicyIdentity');
    const cellKey = JSON.stringify([worldIdentity.worldId, policyKey]);
    if (seenCells.has(cellKey)) return { complete: false, reason: 'duplicate_r824_world_policy_cell' };
    seenCells.add(cellKey);
    sourceWorlds.add(JSON.stringify([worldIdentity.worldStateSha256, worldIdentity.knownnessSha256]));
    if (!policyIdentities.has(policyKey)) policyIdentities.set(policyKey, policy);
    const rows = denseArray(
      ownData(cell, 'candidateOutcomes', label + '.matrix.cells[' + cellIndex + ']'),
      label + '.matrix.cells[' + cellIndex + '].candidateOutcomes', 256);
    if (rows.length !== candidates.length) {
      return { complete: false, reason: 'r824_candidate_rows_incomplete' };
    }
    for (let candidateIndex = 0; candidateIndex < rows.length; candidateIndex += 1) {
      if (!isRecord(rows[candidateIndex])
          || ownData(rows[candidateIndex], 'candidateHandle', label) !== 'candidate:' + candidateIndex) {
        return { complete: false, reason: 'r824_candidate_ordinal_mismatch' };
      }
    }
  }
  const diversity = ownData(matrix, 'worldPolicyDiversity', label);
  if (!isRecord(diversity)
      || ownData(diversity, 'worldIdCount', label) !== seenCells.size / policyIdentities.size
      || ownData(diversity, 'opponentPolicyCount', label) !== policyIdentities.size) {
    return { complete: false, reason: 'r824_world_policy_diversity_mismatch' };
  }
  const envelope = validateCandidateSetEnvelope(
    ownData(world, 'candidateSetBindingReceipt', label), decisionPoint,
    { cells }, label
  );
  return {
    complete: true, label, decisionPoint, matrix, cells, candidates,
    expectedCellCount, sourceWorldCount: diversity.worldIdCount,
    policyIdentities, envelope
  };
}

function expectedCandidateBinding(receipt, decisionPoint, cell, candidateHandle, candidateIndex, envelope) {
  const rootIdentity = ownData(receipt, 'rootCandidateSetIdentity', 'R824.receipt');
  if (!isRecord(rootIdentity)
      || ownData(rootIdentity, 'candidateSetSha256', 'R824.receipt.rootCandidateSetIdentity')
        !== ownData(decisionPoint, 'candidateSetSha256', 'R824.decisionPointIdentity')
      || ownData(rootIdentity, 'candidateCount', 'R824.receipt.rootCandidateSetIdentity')
        !== ownData(decisionPoint, 'candidateCount', 'R824.decisionPointIdentity')) {
    fail('R824 receipt root candidate-set identity does not match the enclosing decision point',
      'R419_CONTINUATION_MATRIX_ROOT_SET_MISMATCH');
  }
  const executionKey = ownData(ownData(receipt, 'rootCandidate', 'R824.receipt'),
    'executionKey', 'R824.receipt.rootCandidate');
  const expectedIdentitySha256 = R173.hashJson({
    schema: ROOT_CANDIDATE_EXECUTION_IDENTITY_SCHEMA,
    executionKey
  });
  if (envelope.orderedHashes[candidateIndex] !== expectedIdentitySha256) {
    fail('R824 receipt root action execution identity does not match the enclosing candidate ordinal',
      'R419_CONTINUATION_MATRIX_CANDIDATE_IDENTITY_MISMATCH');
  }
  const sourceWorld = summarizeSourceWorld(cell);
  return {
    candidateHandle,
    rootActionExecutionKey: executionKey,
    rootCandidateSetIdentity: {
      candidateSetSha256: ownData(decisionPoint, 'candidateSetSha256', 'R824.decisionPointIdentity'),
      candidateCount: ownData(decisionPoint, 'candidateCount', 'R824.decisionPointIdentity')
    },
    rootDecisionPointIdentity: decisionPoint,
    sourceWorldId: sourceWorld.worldId,
    sourceWorldStateSha256: sourceWorld.worldStateSha256,
    knownnessSha256: sourceWorld.knownnessSha256,
    opponentPolicyIdentity: ownData(cell, 'opponentPolicyIdentity', 'R824.matrix.cell')
  };
}

function policyModelBundles(modelBundles, requiredPolicyIdentities) {
  const bundles = denseArray(modelBundles, 'modelBundles', 256);
  const requiredKeys = new Set(requiredPolicyIdentities.keys());
  const byPolicy = new Map();
  let invalidBundleCount = 0;
  for (let index = 0; index < bundles.length; index += 1) {
    const bundle = bundles[index];
    if (!isRecord(bundle)) {
      invalidBundleCount += 1;
      continue;
    }
    const modelField = optionalOwnData(bundle, 'model');
    const calibrationField = optionalOwnData(bundle, 'calibration');
    if (!modelField.present || !calibrationField.present
        || !isRecord(modelField.value) || !isRecord(calibrationField.value)) {
      invalidBundleCount += 1;
      continue;
    }
    const identityField = optionalOwnData(modelField.value, 'opponentPolicyIdentity');
    if (!identityField.present) {
      invalidBundleCount += 1;
      continue;
    }
    let key;
    try { key = identityKey(identityField.value, 'modelBundles[' + index + '].model.opponentPolicyIdentity'); }
    catch (_) { invalidBundleCount += 1; continue; }
    if (byPolicy.has(key)) return {
      byPolicy: new Map(), invalidBundleCount: invalidBundleCount + 1,
      duplicateBundleCount: 1, missingBundleCount: requiredKeys.size
    };
    byPolicy.set(key, bundle);
  }
  let missingBundleCount = 0;
  for (const key of requiredKeys) if (!byPolicy.has(key)) missingBundleCount += 1;
  let extraBundleCount = 0;
  for (const key of byPolicy.keys()) if (!requiredKeys.has(key)) extraBundleCount += 1;
  return { byPolicy, invalidBundleCount, duplicateBundleCount: 0, missingBundleCount, extraBundleCount };
}

function commonModelLineage(validatedModels) {
  if (validatedModels.length < 1) return { complete: false, reason: 'no_valid_model_bundles' };
  const first = validatedModels[0];
  const fields = [
    'policyIdentity', 'simulatorIdentity', 'rolloutConfigurationSha256',
    'featureProviderIdentity', 'featureProviderIdentitySha256', 'utilityEvaluatorIdentity'
  ];
  for (let index = 1; index < validatedModels.length; index += 1) {
    const model = validatedModels[index];
    for (const field of fields) {
      if (!sameHash(ownData(model, field, 'model'), ownData(first, field, 'model'))) {
        return { complete: false, reason: 'mixed_model_lineage:' + field };
      }
    }
  }
  return { complete: true };
}

function instantiateModelEvaluators(bundleState, requiredPolicyIdentities) {
  if (bundleState.duplicateBundleCount || bundleState.invalidBundleCount
      || bundleState.missingBundleCount || bundleState.extraBundleCount) {
    return { evaluators: new Map(), validModelCount: 0, reason: 'opponent_policy_model_bundle_set_mismatch' };
  }
  const registered = SelfPlay.resolveRegisteredCandidateContinuationFeatureProvider();
  if (!registered || registered.provider !== ContinuationFeatures.buildCandidateContinuationFeatures
      || registered.schema !== ContinuationFeatures.FEATURE_SCHEMA) {
    return { evaluators: new Map(), validModelCount: 0, reason: 'registered_feature_provider_unavailable' };
  }
  const featureProviderIdentity = ContinuationFeatures.createCandidateContinuationFeatureProviderIdentity({
    sourceSha256: registered.sourceSha256
  });
  const featureProviderIdentitySha256 = Learning.digest(featureProviderIdentity);
  const evaluators = new Map();
  const validatedModels = [];
  const staged = [];
  for (const [policyKey, bundle] of bundleState.byPolicy.entries()) {
    try {
      const model = ContinuationModel.validateCandidateContinuationWprModel(
        ownData(bundle, 'model', 'modelBundle'));
      const calibration = ContinuationModel.validateCandidateContinuationWprCalibration(
        ownData(bundle, 'calibration', 'modelBundle'), model);
      if (identityKey(model.opponentPolicyIdentity, 'model.opponentPolicyIdentity') !== policyKey) {
        return { evaluators: new Map(), validModelCount: validatedModels.length,
          reason: 'model_opponent_policy_identity_mismatch' };
      }
      const evaluator = ContinuationModel.createCandidateContinuationWprEvaluator({
        model,
        calibration,
        featureProvider: registered.provider,
        featureProviderIdentity,
        featureProviderIdentitySha256
      });
      staged.push([policyKey, evaluator]);
      validatedModels.push(model);
    } catch (_) {
      return { evaluators: new Map(), validModelCount: validatedModels.length,
        reason: 'candidate_continuation_model_or_calibration_invalid' };
    }
  }
  const lineage = commonModelLineage(validatedModels);
  if (!lineage.complete) return {
    evaluators: new Map(), validModelCount: validatedModels.length, reason: lineage.reason
  };
  for (const [key, evaluator] of staged) evaluators.set(key, evaluator);
  return { evaluators, validModelCount: validatedModels.length, reason: null };
}

function noForecastReason(counter, reason) {
  if (reason === 'synthetic_only_receipt') counter.syntheticOnlyReceiptCount += 1;
  else if (reason === 'receipt_missing_or_unavailable') counter.missingReceiptCount += 1;
  else if (reason === 'opponent_policy_model_missing') counter.missingModelReceiptCount += 1;
  else counter.invalidReceiptCount += 1;
}

function evaluateR824CandidateContinuationForecastMatrix(input = {}) {
  if (!isRecord(input)
      || Object.keys(input).sort().join('|') !== 'modelBundles|r824Result') {
    fail('input must contain exactly r824Result and modelBundles',
      'R419_CONTINUATION_MATRIX_INPUT_INVALID');
  }
  const r824Result = ownData(input, 'r824Result', 'input');
  const modelBundles = ownData(input, 'modelBundles', 'input');
  if (!isRecord(r824Result)
      || ownData(r824Result, 'schema', 'r824Result') !== R824Consumer.RESULT_SCHEMA) {
    fail('r824Result must use the maintained R824 consumer result schema',
      'R419_CONTINUATION_MATRIX_R824_SCHEMA_INVALID');
  }
  if (ownData(r824Result, 'probabilitiesAssigned', 'r824Result') !== false
      || ownData(r824Result, 'liveSubmissionAuthorized', 'r824Result') !== false) {
    fail('R824 result must preserve its non-probabilistic research-only disposition',
      'R419_CONTINUATION_MATRIX_R824_AUTHORITY_INVALID');
  }
  const actorId = text(ownData(r824Result, 'actorId', 'r824Result'), 'r824Result.actorId');
  const ranking = ownData(r824Result, 'ranking', 'r824Result');
  if (!isRecord(ranking) || ownData(ranking, 'probabilitiesAssigned', 'r824Result.ranking') !== false) {
    fail('R824 ranking is invalid or assigns probabilities', 'R419_CONTINUATION_MATRIX_R824_RANKING_INVALID');
  }
  const candidateRows = denseArray(
    ownData(ranking, 'rankedCandidates', 'r824Result.ranking'),
    'r824Result.ranking.rankedCandidates', 256
  );
  const candidateByExecution = new Map();
  const candidateOutput = [];
  for (let index = 0; index < candidateRows.length; index += 1) {
    const candidate = candidateRows[index];
    if (!isRecord(candidate)) fail('R824 ranked candidate is invalid', 'R419_CONTINUATION_MATRIX_CANDIDATE_INVALID');
    const handle = text(ownData(candidate, 'candidateHandle', 'rankedCandidate'), 'rankedCandidate.candidateHandle');
    const executionKey = text(ownData(candidate, 'executionKey', 'rankedCandidate'), 'rankedCandidate.executionKey');
    if (candidateByExecution.has(executionKey)) {
      fail('R824 ranked candidate execution identities must be unique',
        'R419_CONTINUATION_MATRIX_CANDIDATE_DUPLICATE');
    }
    candidateByExecution.set(executionKey, index);
    candidateOutput.push({
      candidateHandle: handle,
      candidateExecutionIdentity: executionKey,
      expectedForecastCount: 0,
      completedForecastCount: 0,
      withheldForecastCount: 0,
      forecasts: []
    });
  }
  const worlds = denseArray(
    ownData(r824Result, 'worldPolicyEvaluations', 'r824Result'),
    'r824Result.worldPolicyEvaluations', 256
  );
  const worldCount = boundedCount(ownData(ranking, 'worldCount', 'r824Result.ranking'),
    'r824Result.ranking.worldCount');
  if (worldCount !== worlds.length || worlds.length < 1) {
    fail('R824 mechanics-world result rows do not match the declared candidate ranking world count',
      'R419_CONTINUATION_MATRIX_WORLD_COUNT_MISMATCH');
  }
  const gridRows = [];
  const requiredPolicies = new Map();
  let expectedReceiptCount = 0;
  let issuedReceiptCount = 0;
  let gridComplete = true;
  for (let worldIndex = 0; worldIndex < worlds.length; worldIndex += 1) {
    const worldState = validateMatrixWorld(worlds[worldIndex], worldIndex, candidateRows);
    if (!worldState.complete) {
      gridComplete = false;
      gridRows.push({ worldIndex, complete: false, reason: worldState.reason, forecasts: [] });
      continue;
    }
    expectedReceiptCount += worldState.expectedCellCount * worldState.candidates.length;
    for (const [policyKey, policy] of worldState.policyIdentities.entries()) {
      if (!requiredPolicies.has(policyKey)) requiredPolicies.set(policyKey, policy);
    }
    for (let candidateIndex = 0; candidateIndex < worldState.candidates.length; candidateIndex += 1) {
      if (ownData(worldState.candidates[candidateIndex], 'candidateHandle', worldState.label)
          !== 'candidate:' + candidateIndex) {
        fail(worldState.label + '.matrix.candidates has a candidate ordinal mismatch',
          'R419_CONTINUATION_MATRIX_CANDIDATE_ORDINAL_INVALID');
      }
    }
    const candidateForecasts = [];
    const bindingCells = denseArray(
      ownData(worldState.envelope.envelope, 'cells', worldState.label + '.candidateSetBindingReceipt'),
      worldState.label + '.candidateSetBindingReceipt.cells', 100000
    );
    const availabilityByWorld = candidateRows.map(candidate => {
      const rows = denseArray(ownData(candidate, 'availabilityByWorld', 'rankedCandidate'),
        'rankedCandidate.availabilityByWorld', 256);
      if (rows.length !== worlds.length) fail('R824 candidate availability must bind every mechanics world',
        'R419_CONTINUATION_MATRIX_CANDIDATE_COVERAGE_INVALID');
      return rows[worldIndex];
    });
    for (let candidateIndex = 0; candidateIndex < candidateRows.length; candidateIndex += 1) {
      const state = availabilityByWorld[candidateIndex];
      const availabilityStatus = isRecord(state) ? ownData(state, 'status', 'rankedCandidate.availabilityByWorld') : null;
      if (availabilityStatus === 'available' || availabilityStatus === 'outcome_unresolved') {
        const expected = candidateOutput[candidateIndex];
        expected.expectedForecastCount += worldState.sourceWorldCount * worldState.policyIdentities.size;
      }
    }
    const cells = worldState.cells;
    for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
      const cell = cells[cellIndex];
      const bindingCell = bindingCells[cellIndex];
      const policy = ownData(cell, 'opponentPolicyIdentity', worldState.label + '.matrix.cell');
      const policyKey = identityKey(policy, worldState.label + '.matrix.cell.opponentPolicyIdentity');
      const cellWorld = summarizeSourceWorld(cell);
      const outcomeRows = denseArray(
        ownData(cell, 'candidateOutcomes', worldState.label + '.matrix.cell'),
        worldState.label + '.matrix.cell.candidateOutcomes', 256
      );
      const bindingCandidateRows = denseArray(
        ownData(bindingCell, 'candidateRows', worldState.label + '.candidateSetBindingReceipt.cell'),
        worldState.label + '.candidateSetBindingReceipt.cell.candidateRows', 256
      );
      const forecastsForCell = [];
      for (let candidateIndex = 0; candidateIndex < outcomeRows.length; candidateIndex += 1) {
        const outcome = outcomeRows[candidateIndex];
        const label = ownData(outcome, 'candidateHandle', 'R824.matrix.candidateOutcome');
        if (label !== 'candidate:' + candidateIndex) {
          fail('R824 candidate outcome ordinal is not stable within its root set',
            'R419_CONTINUATION_MATRIX_CANDIDATE_ORDINAL_INVALID');
        }
        const receiptAvailable = ownData(outcome, 'receiptAvailable', 'R824.matrix.candidateOutcome');
        const receiptStatus = ownData(outcome, 'continuationReceiptStatus', 'R824.matrix.candidateOutcome');
        const receipt = ownData(outcome, 'continuationReceipt', 'R824.matrix.candidateOutcome');
        if (receiptAvailable !== true || receiptStatus !== 'issued'
            || !receipt || typeof receipt !== 'object') {
          noForecastReason(counter, 'receipt_missing_or_unavailable');
          continue;
        }
        const candidateBinding = bindingCandidateRows[candidateIndex];
        let validatedReceipt;
        let expectedBindings;
        try {
          expectedBindings = expectedCandidateBinding(
            receipt, worldState.decisionPoint, cell, label, candidateIndex, worldState.envelope
          );
          validatedReceipt = R824.validateSimulatorCreatedContinuationReceipt(receipt, expectedBindings);
          if (validatedReceipt !== receipt) {
            fail('R824 issuer validation did not preserve the original receipt object',
              'R419_CONTINUATION_MATRIX_RECEIPT_IDENTITY_INVALID');
          }
        } catch (error) {
          noForecastReason(counter, 'invalid_receipt_binding');
          continue;
        }
        issuedReceiptCount += 1;
        if (ownData(receipt, 'syntheticOnly', 'R824.receipt') !== false) {
          noForecastReason(counter, 'synthetic_only_receipt');
          continue;
        }
        const rootCandidate = ownData(receipt, 'rootCandidate', 'R824.receipt');
        const verifiedAction = ownData(rootCandidate, 'verifiedRootAction', 'R824.receipt.rootCandidate');
        let candidateExecutionIdentity;
        try {
          candidateExecutionIdentity = LiveHypothesis.candidateExecutionIdentity(verifiedAction);
        } catch (_) {
          noForecastReason(counter, 'invalid_receipt_action_identity');
          continue;
        }
        const unionIndex = candidateByExecution.get(candidateExecutionIdentity);
        if (unionIndex === undefined) {
          noForecastReason(counter, 'receipt_candidate_not_in_cross_world_union');
          continue;
        }
        const expectedBundle = bundleState.evaluators.get(policyKey);
        if (!expectedBundle) {
          noForecastReason(counter, 'opponent_policy_model_missing');
          continue;
        }
        let forecast;
        try {
          forecast = expectedBundle({ receipt, expectedBindings });
        } catch (_) {
          noForecastReason(counter, 'forecast_evaluator_withheld');
          continue;
        }
        if (!isRecord(forecast)
            || ownData(forecast, 'schema', 'R419.forecast') !== 'veyra.wpr.candidate_continuation_forecast.r419.v1'
            || !Number.isFinite(ownData(forecast, 'probability', 'R419.forecast'))
            || ownData(forecast, 'probability', 'R419.forecast') < 0
            || ownData(forecast, 'probability', 'R419.forecast') > 1
            || ownData(forecast, 'decisionInfluenceAuthorized', 'R419.forecast') !== false
            || ownData(forecast, 'liveSubmissionAuthorized', 'R419.forecast') !== false) {
          noForecastReason(counter, 'forecast_output_invalid');
          continue;
        }
        const receiptSha256 = digest(ownData(receipt, 'receiptSha256', 'R824.receipt'),
          'R824.receipt.receiptSha256');
        const continuation = ownData(receipt, 'continuation', 'R824.receipt');
        const cursor = ownData(continuation, 'cursor', 'R824.receipt.continuation');
        const sourceWorldIdentity = ownData(receipt, 'sourceWorldIdentity', 'R824.receipt');
        const forecastRow = {
          candidateExecutionIdentity,
          mechanicsWorldIndex: worldIndex,
          mechanicsScenarioId: text(ownData(worlds[worldIndex], 'scenarioId', worldState.label),
            worldState.label + '.scenarioId'),
          sourceWorldIdentity,
          opponentPolicyIdentity: policy,
          continuationCursor: cursor,
          receiptSha256,
          forecast
        };
        candidateOutput[unionIndex].forecasts.push(forecastRow);
        candidateOutput[unionIndex].completedForecastCount += 1;
        forecastsForCell.push(forecastRow);
      }
      candidateForecasts.push({
        sourceWorldIdentity: cellWorld,
        opponentPolicyIdentity: policy,
        status: forecastsForCell.length === outcomeRows.length ? 'complete' : 'withheld_or_partial',
        forecastCount: forecastsForCell.length,
        withheldCandidateCount: outcomeRows.length - forecastsForCell.length,
        forecasts: forecastsForCell
      });
    }
    gridRows.push({
      worldIndex,
      mechanicsScenarioId: text(ownData(worlds[worldIndex], 'scenarioId', worldState.label),
        worldState.label + '.scenarioId'),
      complete: true,
      expectedCellCount: worldState.expectedCellCount,
      completedCellCount: worldState.cells.length,
      cells: candidateForecasts
    });
  }
  const bundleState = buildEvaluatorSet(modelBundles, requiredPolicies);
  for (const row of candidateOutput) {
    row.withheldForecastCount = Math.max(0, row.expectedForecastCount - row.completedForecastCount);
    Object.freeze(row.forecasts);
    Object.freeze(row);
  }
  const perPolicyRanges = [];
  for (const [policyKey, policy] of requiredPolicies.entries()) {
    const candidateRanges = [];
    for (const candidate of candidateOutput) {
      const values = candidate.forecasts.filter(row => identityKey(row.opponentPolicyIdentity, 'forecast.opponentPolicyIdentity') === policyKey)
        .map(row => row.forecast.probability);
      const expected = gridRows.reduce((sum, world) => {
        if (!world.complete) return sum;
        const candidateRow = candidateRows[candidateOutput.indexOf(candidate)];
        const availability = candidateRow?.availabilityByWorld?.[world.worldIndex];
        const status = availability?.status;
        if (status !== 'available' && status !== 'outcome_unresolved') return sum;
        const diagnostic = worlds[world.worldIndex];
        const matrix = diagnostic?.matrix;
        const diversity = matrix?.worldPolicyDiversity;
        return sum + (Number.isSafeInteger(diversity?.worldIdCount) ? diversity.worldIdCount : 0);
      }, 0);
      candidateRanges.push({
        candidateExecutionIdentity: candidate.candidateExecutionIdentity,
        expectedCellCount: expected,
        completedForecastCount: values.length,
        withheldForecastCount: Math.max(0, expected - values.length),
        probabilityRange: values.length > 0
          ? { min: Math.min(...values), max: Math.max(...values) }
          : { min: null, max: null }
      });
    }
    perPolicyRanges.push({
      opponentPolicyIdentity: policy,
      candidateRanges
    });
  }
  const forecastCount = candidateOutput.reduce((sum, row) => sum + row.completedForecastCount, 0);
  const withheldCount = Math.max(0, expectedReceiptCount - forecastCount);
  const status = !gridComplete ? 'withheld_incomplete_r824_matrix'
    : counter.syntheticOnlyReceiptCount > 0 ? 'withheld_synthetic_r824_receipts'
      : bundleState.reason ? 'withheld_model_bundle_or_lineage'
        : withheldCount > 0 ? 'withheld_incomplete_forecast_coverage' : 'complete_conditional_forecast_matrix';
  return deepFreeze({
    schema: RESULT_SCHEMA,
    status,
    source: 'maintained R824 mechanics-world candidate/policy receipt grid + registered R419 continuation WPR evaluator',
    actorId,
    candidateForecastMatrix: candidateOutput,
    mechanicsWorlds: gridRows,
    perOpponentPolicyRanges: perPolicyRanges,
    modelBundleCoverage: {
      expectedOpponentPolicyCount: requiredPolicies.size,
      suppliedBundleCount: denseArray(modelBundles, 'modelBundles', 256).length,
      validModelCount: bundleState.validModelCount,
      missingBundleCount: bundleState.missingBundleCount,
      invalidBundleCount: bundleState.invalidBundleCount,
      duplicateBundleCount: bundleState.duplicateBundleCount,
      extraBundleCount: bundleState.extraBundleCount,
      lineageStatus: bundleState.reason || 'complete_common_lineage'
    },
    coverage: {
      expectedReceiptCount,
      issuedReceiptCount,
      forecastCount,
      withheldReceiptCount: withheldCount,
      syntheticOnlyReceiptCount: counter.syntheticOnlyReceiptCount,
      missingReceiptCount: counter.missingReceiptCount,
      missingModelReceiptCount: counter.missingModelReceiptCount,
      invalidReceiptCount: counter.invalidReceiptCount
    },
    probabilitiesAssigned: false,
    decisionInfluenceAuthorized: false,
    liveSubmissionAuthorized: false,
    qualification: 'conditional_per_receipt_development_calibration_only_not_qualified_no_scenario_or_policy_averaging'
  });
}

module.exports = Object.freeze({
  RESULT_SCHEMA,
  evaluateR824CandidateContinuationForecastMatrix
});
