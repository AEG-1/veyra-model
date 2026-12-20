'use strict';

// Node-only downstream projection for maintained R824 mechanics-world output.
// R824 remains the receipt issuer; R419 remains the only scoring/evaluator.

const R824 = __require('src/strategy/opponent_policy_ensemble.js');
const R824Consumer = __require('src/strategy/strategic_mechanics_r824_continuation_consumer.js');
const R173 = __require('src/strategy/strategic_counterfactual_runner.js');
const LiveHypothesis = __require('src/strategy/live_hypothesis_decision.js');
const ContinuationModel = __require('training/wpr/candidate_continuation_wpr_model.js');
const ContinuationFeatures = __require('src/strategy/candidate_continuation_feature_provider.js');
const SelfPlay = __require('training/pipeline/engine_selfplay_runner.js');
const Learning = __require('training/pipeline/engine_selfplay_learning.js');

const RESULT_SCHEMA = 'veyra.wpr.candidate_continuation_forecast_matrix.r419.v1';
const CANDIDATE_SET_ENVELOPE_SCHEMA = 'veyra.r824.root_candidate_set_binding_envelope.v2';
const ROOT_CANDIDATE_SET_BINDING_SCHEMA = 'veyra.r824.verified_root_candidate_set_binding.v1';
const ROOT_CANDIDATE_EXECUTION_IDENTITY_SCHEMA = 'veyra.r824.root_candidate_execution_identity.v1';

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
  try { descriptor = Object.getOwnPropertyDescriptor(record, key); }
  catch (_) { fail(label + '.' + key + ' descriptor is uninspectable', 'R419_CONTINUATION_MATRIX_RECORD_INVALID'); }
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
      || descriptor.enumerable !== true) {
    fail(label + '.' + key + ' must be an enumerable own-data property',
      'R419_CONTINUATION_MATRIX_FIELD_INVALID');
  }
  return descriptor.value;
}

function optionalOwnData(record, key) {
  if (!isRecord(record)) return { present: false, value: undefined };
  let descriptor;
  try { descriptor = Object.getOwnPropertyDescriptor(record, key); }
  catch (_) { return { present: false, value: undefined }; }
  if (!descriptor) return { present: false, value: undefined };
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value') || descriptor.enumerable !== true) {
    return { present: false, value: undefined };
  }
  return { present: true, value: descriptor.value };
}

function denseArray(value, label, maximum = 100000) {
  if (!Array.isArray(value)) fail(label + ' must be an array', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID');
  let lengthDescriptor;
  try { lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length'); }
  catch (_) { fail(label + ' length is uninspectable', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID'); }
  const length = lengthDescriptor
    && Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
    ? lengthDescriptor.value : -1;
  if (!Number.isSafeInteger(length) || length < 0 || length > maximum) {
    fail(label + ' length is outside its supported bound', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID');
  }
  const result = new Array(length);
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try { descriptor = Object.getOwnPropertyDescriptor(value, String(index)); }
    catch (_) { fail(label + '[' + index + '] is uninspectable', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID'); }
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || descriptor.enumerable !== true) {
      fail(label + ' must contain dense own-data indexed rows', 'R419_CONTINUATION_MATRIX_ARRAY_INVALID');
    }
    result[index] = descriptor.value;
  }
  return result;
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
  if (!isRecord(value)) fail(label + ' must be a policy identity', 'R419_CONTINUATION_MATRIX_IDENTITY_INVALID');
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

function validateDecisionPoint(value, label, actorId) {
  if (!isRecord(value) || ownData(value, 'schema', label) !== R824.DECISION_POINT_SCHEMA) {
    fail(label + ' must use the maintained R824 decision-point schema',
      'R419_CONTINUATION_MATRIX_DECISION_POINT_INVALID');
  }
  if (text(ownData(value, 'actorId', label), label + '.actorId') !== actorId) {
    fail(label + ' belongs to another actor', 'R419_CONTINUATION_MATRIX_DECISION_POINT_INVALID');
  }
  const side = ownData(value, 'side', label);
  if (side !== 'ally' && side !== 'enemy') {
    fail(label + '.side is invalid', 'R419_CONTINUATION_MATRIX_DECISION_POINT_INVALID');
  }
  const cursor = ownData(value, 'decisionCursor', label);
  if (!isRecord(cursor)) fail(label + '.decisionCursor is invalid', 'R419_CONTINUATION_MATRIX_DECISION_POINT_INVALID');
  for (const field of ['turnNo', 'actionIndex', 'eventOrder']) {
    boundedCount(ownData(cursor, field, label + '.decisionCursor'),
      label + '.decisionCursor.' + field);
  }
  digest(ownData(value, 'rootStateSha256', label), label + '.rootStateSha256');
  digest(ownData(value, 'candidateSetSha256', label), label + '.candidateSetSha256');
  if (boundedCount(ownData(value, 'candidateCount', label), label + '.candidateCount') < 1) {
    fail(label + '.candidateCount must be positive', 'R419_CONTINUATION_MATRIX_DECISION_POINT_INVALID');
  }
  return value;
}

function validateCandidateSetEnvelope(envelope, decisionPoint, cells, label) {
  if (!isRecord(envelope)) fail(label + ' candidate-set receipt is missing',
    'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  const schema = ownData(envelope, 'schema', label);
  const evaluationSchema = ownData(envelope, 'evaluationSchema', label);
  const decisionPointSha256 = digest(ownData(envelope, 'decisionPointSha256', label),
    label + '.decisionPointSha256');
  digest(ownData(envelope, 'worldInventorySha256', label), label + '.worldInventorySha256');
  digest(ownData(envelope, 'evaluationCoverageSha256', label), label + '.evaluationCoverageSha256');
  const binding = ownData(envelope, 'candidateSetBinding', label);
  const envelopeCells = denseArray(ownData(envelope, 'cells', label), label + '.cells', 100000);
  const envelopeSha256 = digest(ownData(envelope, 'envelopeSha256', label), label + '.envelopeSha256');
  if (schema !== CANDIDATE_SET_ENVELOPE_SCHEMA
      || evaluationSchema !== R824.EVALUATION_SCHEMA
      || decisionPointSha256 !== R173.hashJson(decisionPoint)
      || envelopeCells.length !== cells.length) {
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
    fail(label + ' candidate-set binding does not match its decision point',
      'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  }
  const orderedHashes = denseArray(
    ownData(binding, 'orderedCandidateExecutionIdentitySha256s', label + '.candidateSetBinding'),
    label + '.candidateSetBinding.orderedCandidateExecutionIdentitySha256s', 256);
  if (orderedHashes.length !== ownData(decisionPoint, 'candidateCount', label)) {
    fail(label + ' candidate-set binding has the wrong candidate count',
      'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  }
  for (const value of orderedHashes) digest(value, label + '.candidateExecutionIdentitySha256');
  const bindingPayload = {
    schema: ownData(binding, 'schema', label + '.candidateSetBinding'),
    decisionPointSha256: ownData(binding, 'decisionPointSha256', label + '.candidateSetBinding'),
    candidateSetSha256: ownData(binding, 'candidateSetSha256', label + '.candidateSetBinding'),
    candidateCount: ownData(binding, 'candidateCount', label + '.candidateSetBinding'),
    orderedCandidateExecutionIdentitySha256s: orderedHashes
  };
  if (digest(ownData(binding, 'bindingSha256', label + '.candidateSetBinding'),
    label + '.candidateSetBinding.bindingSha256') !== R173.hashJson(bindingPayload)) {
    fail(label + ' candidate-set binding digest is invalid',
      'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  }
  const payload = {
    schema,
    evaluationSchema,
    decisionPointSha256,
    worldInventorySha256: ownData(envelope, 'worldInventorySha256', label),
    evaluationCoverageSha256: ownData(envelope, 'evaluationCoverageSha256', label),
    candidateSetBinding: binding,
    cells: envelopeCells
  };
  if (envelopeSha256 !== R173.hashJson(payload)) {
    fail(label + ' candidate-set envelope digest is invalid',
      'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
  }
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const bindingCell = envelopeCells[cellIndex];
    const matrixCell = cells[cellIndex];
    if (!isRecord(bindingCell) || !isRecord(matrixCell)
        || ownData(bindingCell, 'worldId', label + '.receipt.cells[' + cellIndex + ']')
          !== ownData(matrixCell, 'worldId', label + '.matrix.cells[' + cellIndex + ']')
        || !sameHash(ownData(bindingCell, 'opponentPolicyIdentity', label + '.receipt.cells[' + cellIndex + ']'),
          ownData(matrixCell, 'opponentPolicyIdentity', label + '.matrix.cells[' + cellIndex + ']'))
        || ownData(bindingCell, 'candidateSetBindingSha256', label + '.receipt.cells[' + cellIndex + ']')
          !== ownData(binding, 'bindingSha256', label + '.candidateSetBinding')) {
      fail(label + ' receipt cell does not match its matrix cell',
        'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
    }
    digest(ownData(bindingCell, 'cellSha256', label + '.receipt.cells[' + cellIndex + ']'),
      label + '.receipt.cells[' + cellIndex + '].cellSha256');
    const receiptRows = denseArray(
      ownData(bindingCell, 'candidateRows', label + '.receipt.cells[' + cellIndex + ']'),
      label + '.receipt.cells[' + cellIndex + '].candidateRows', 256);
    const matrixRows = denseArray(
      ownData(matrixCell, 'candidateOutcomes', label + '.matrix.cells[' + cellIndex + ']'),
      label + '.matrix.cells[' + cellIndex + '].candidateOutcomes', 256);
    if (receiptRows.length !== orderedHashes.length || matrixRows.length !== orderedHashes.length) {
      fail(label + ' candidate rows are incomplete', 'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
    }
    for (let candidateIndex = 0; candidateIndex < receiptRows.length; candidateIndex += 1) {
      const receiptRow = receiptRows[candidateIndex];
      const matrixRow = matrixRows[candidateIndex];
      if (!isRecord(receiptRow) || !isRecord(matrixRow)
          || ownData(receiptRow, 'candidateIndex', label) !== candidateIndex
          || ownData(receiptRow, 'candidateHandle', label) !== 'candidate:' + candidateIndex
          || ownData(matrixRow, 'candidateHandle', label) !== 'candidate:' + candidateIndex
          || ownData(receiptRow, 'candidateExecutionIdentitySha256', label) !== orderedHashes[candidateIndex]) {
        fail(label + ' local candidate ordinal differs from its authenticated binding',
          'R419_CONTINUATION_MATRIX_ENVELOPE_INVALID');
      }
      digest(ownData(receiptRow, 'candidateOutcomeSha256', label), label + '.candidateOutcomeSha256');
    }
  }
  return { binding, orderedHashes, cells: envelopeCells };
}

function summarizeSourceWorld(cell) {
  const knownnessValue = ownData(cell, 'knownnessSha256', 'R824.matrix.cell');
  return {
    worldId: text(ownData(cell, 'worldId', 'R824.matrix.cell'), 'R824.matrix.cell.worldId'),
    worldStateSha256: digest(ownData(cell, 'worldStateSha256', 'R824.matrix.cell'),
      'R824.matrix.cell.worldStateSha256'),
    knownnessSha256: knownnessValue === null ? null : digest(knownnessValue, 'R824.matrix.cell.knownnessSha256')
  };
}

function validateMatrixWorld(world, index, actorId) {
  const label = 'r824Result.worldPolicyEvaluations[' + index + ']';
  if (!isRecord(world)
      || ownData(world, 'worldIndex', label) !== index
      || !text(ownData(world, 'scenarioId', label), label + '.scenarioId')) {
    fail(label + ' must retain its mechanics-world ordinal and scenario identity',
      'R419_CONTINUATION_MATRIX_WORLD_INVALID');
  }
  if (ownData(world, 'status', label) !== 'complete') {
    return { complete: false, worldIndex: index, scenarioId: ownData(world, 'scenarioId', label),
      reason: 'r824_mechanics_world_not_complete', expectedReceiptCount: 0 };
  }
  const decisionPoint = validateDecisionPoint(
    ownData(world, 'decisionPointIdentity', label), label + '.decisionPointIdentity', actorId);
  const matrix = ownData(world, 'matrix', label);
  if (!isRecord(matrix)) fail(label + '.matrix is missing', 'R419_CONTINUATION_MATRIX_GRID_INVALID');
  const cells = denseArray(ownData(matrix, 'cells', label), label + '.matrix.cells', 100000);
  const candidates = denseArray(ownData(matrix, 'candidates', label), label + '.matrix.candidates', 256);
  const expectedCellCount = boundedCount(ownData(matrix, 'expectedCellCount', label),
    label + '.matrix.expectedCellCount');
  const completedCellCount = boundedCount(ownData(matrix, 'completedCellCount', label),
    label + '.matrix.completedCellCount');
  if (ownData(matrix, 'gridComplete', label) !== true
      || ownData(matrix, 'receiptGridComplete', label) !== true
      || completedCellCount !== expectedCellCount || cells.length !== expectedCellCount
      || candidates.length !== ownData(decisionPoint, 'candidateCount', label)) {
    return { complete: false, worldIndex: index, scenarioId: ownData(world, 'scenarioId', label),
      decisionPoint, matrix, cells, candidates, reason: 'r824_declared_grid_or_receipt_coverage_incomplete',
      expectedReceiptCount: expectedCellCount * candidates.length };
  }
  const receiptCoverage = ownData(matrix, 'continuationReceiptCoverage', label);
  if (!isRecord(receiptCoverage)
      || ownData(receiptCoverage, 'complete', label) !== true
      || ownData(receiptCoverage, 'expectedReceiptCount', label) !== expectedCellCount * candidates.length
      || ownData(receiptCoverage, 'issuedReceiptCount', label) !== expectedCellCount * candidates.length
      || ownData(receiptCoverage, 'unavailableReceiptCount', label) !== 0
      || ownData(receiptCoverage, 'omittedCellReceiptCount', label) !== 0
      || ownData(receiptCoverage, 'notScheduledReceiptCount', label) !== 0) {
    return { complete: false, worldIndex: index, scenarioId: ownData(world, 'scenarioId', label),
      decisionPoint, matrix, cells, candidates, reason: 'r824_continuation_receipt_coverage_incomplete',
      expectedReceiptCount: expectedCellCount * candidates.length };
  }
  const seenCells = new Set();
  const worldIdentityById = new Map();
  const policyIdentities = new Map();
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const cell = cells[cellIndex];
    if (!isRecord(cell)) fail(label + '.matrix.cells[' + cellIndex + '] is invalid',
      'R419_CONTINUATION_MATRIX_GRID_INVALID');
    const worldIdentity = summarizeSourceWorld(cell);
    const policy = ownData(cell, 'opponentPolicyIdentity', label + '.matrix.cells[' + cellIndex + ']');
    const policyKey = identityKey(policy, label + '.matrix.cells[' + cellIndex + '].opponentPolicyIdentity');
    const cellKey = JSON.stringify([worldIdentity.worldId, policyKey]);
    if (seenCells.has(cellKey)) {
      return { complete: false, worldIndex: index, scenarioId: ownData(world, 'scenarioId', label),
        decisionPoint, matrix, cells, candidates, reason: 'duplicate_r824_world_policy_cell',
        expectedReceiptCount: expectedCellCount * candidates.length };
    }
    seenCells.add(cellKey);
    const priorWorldIdentity = worldIdentityById.get(worldIdentity.worldId);
    const identityKeyForWorld = JSON.stringify([worldIdentity.worldStateSha256, worldIdentity.knownnessSha256]);
    if (priorWorldIdentity && priorWorldIdentity !== identityKeyForWorld) {
      return { complete: false, worldIndex: index, scenarioId: ownData(world, 'scenarioId', label),
        decisionPoint, matrix, cells, candidates, reason: 'r824_world_identity_inconsistent',
        expectedReceiptCount: expectedCellCount * candidates.length };
    }
    worldIdentityById.set(worldIdentity.worldId, identityKeyForWorld);
    if (!policyIdentities.has(policyKey)) policyIdentities.set(policyKey, policy);
    const outcomes = denseArray(ownData(cell, 'candidateOutcomes', label + '.matrix.cells[' + cellIndex + ']'),
      label + '.matrix.cells[' + cellIndex + '].candidateOutcomes', 256);
    if (outcomes.length !== candidates.length) {
      return { complete: false, worldIndex: index, scenarioId: ownData(world, 'scenarioId', label),
        decisionPoint, matrix, cells, candidates, reason: 'r824_candidate_rows_incomplete',
        expectedReceiptCount: expectedCellCount * candidates.length };
    }
    for (let candidateIndex = 0; candidateIndex < outcomes.length; candidateIndex += 1) {
      const row = outcomes[candidateIndex];
      if (!isRecord(row)
          || ownData(row, 'candidateHandle', label) !== 'candidate:' + candidateIndex
          || ownData(candidates[candidateIndex], 'candidateHandle', label) !== 'candidate:' + candidateIndex
          || ownData(candidates[candidateIndex], 'candidateIndex', label) !== candidateIndex) {
        return { complete: false, worldIndex: index, scenarioId: ownData(world, 'scenarioId', label),
          decisionPoint, matrix, cells, candidates, reason: 'r824_candidate_ordinal_mismatch',
          expectedReceiptCount: expectedCellCount * candidates.length };
      }
    }
  }
  const diversity = ownData(matrix, 'worldPolicyDiversity', label);
  if (!isRecord(diversity)
      || ownData(diversity, 'worldIdCount', label) !== worldIdentityById.size
      || ownData(diversity, 'opponentPolicyCount', label) !== policyIdentities.size
      || cells.length !== worldIdentityById.size * policyIdentities.size) {
    return { complete: false, worldIndex: index, scenarioId: ownData(world, 'scenarioId', label),
      decisionPoint, matrix, cells, candidates, reason: 'r824_world_policy_diversity_mismatch',
      expectedReceiptCount: expectedCellCount * candidates.length };
  }
  const envelope = validateCandidateSetEnvelope(
    ownData(world, 'candidateSetBindingReceipt', label), decisionPoint, cells, label);
  return {
    complete: true,
    worldIndex: index,
    scenarioId: ownData(world, 'scenarioId', label),
    decisionPoint,
    matrix,
    cells,
    candidates,
    expectedCellCount,
    sourceWorldCount: worldIdentityById.size,
    policyIdentities,
    envelope,
    expectedReceiptCount: expectedCellCount * candidates.length
  };
}

function expectedCandidateBindings(receipt, decisionPoint, cell, candidateIndex, candidateBindingRow, orderedHashes) {
  const label = 'R824.receipt';
  const rootSet = ownData(receipt, 'rootCandidateSetIdentity', label);
  if (!isRecord(rootSet)
      || ownData(rootSet, 'candidateSetSha256', label + '.rootCandidateSetIdentity')
        !== ownData(decisionPoint, 'candidateSetSha256', 'decisionPointIdentity')
      || ownData(rootSet, 'candidateCount', label + '.rootCandidateSetIdentity')
        !== ownData(decisionPoint, 'candidateCount', 'decisionPointIdentity')) {
    fail('receipt root candidate-set identity differs from the enclosing R824 decision point',
      'R419_CONTINUATION_MATRIX_ROOT_SET_MISMATCH');
  }
  const rootCandidate = ownData(receipt, 'rootCandidate', label);
  const executionKey = text(ownData(rootCandidate, 'executionKey', label + '.rootCandidate'),
    label + '.rootCandidate.executionKey');
  const executionIdentitySha256 = R173.hashJson({
    schema: ROOT_CANDIDATE_EXECUTION_IDENTITY_SCHEMA,
    executionKey
  });
  if (orderedHashes[candidateIndex] !== executionIdentitySha256
      || ownData(candidateBindingRow, 'candidateExecutionIdentitySha256', 'bindingCandidateRow')
        !== executionIdentitySha256) {
    fail('receipt root action execution identity differs from the candidate-set envelope',
      'R419_CONTINUATION_MATRIX_CANDIDATE_IDENTITY_MISMATCH');
  }
  const sourceWorld = summarizeSourceWorld(cell);
  const sourceWorldIdentity = ownData(receipt, 'sourceWorldIdentity', label);
  const cellBeliefProviderIdentity = ownData(cell, 'beliefProviderIdentity', 'R824.matrix.cell');
  if (!isRecord(sourceWorldIdentity)
      || ownData(sourceWorldIdentity, 'worldId', label + '.sourceWorldIdentity') !== sourceWorld.worldId
      || ownData(sourceWorldIdentity, 'worldStateSha256', label + '.sourceWorldIdentity') !== sourceWorld.worldStateSha256
      || ownData(sourceWorldIdentity, 'knownnessSha256', label + '.sourceWorldIdentity') !== sourceWorld.knownnessSha256
      || !sameHash(ownData(sourceWorldIdentity, 'beliefProviderIdentity', label + '.sourceWorldIdentity'),
        cellBeliefProviderIdentity)) {
    fail('receipt source-world identity differs from its enclosing R824 matrix cell',
      'R419_CONTINUATION_MATRIX_SOURCE_WORLD_MISMATCH');
  }
  const simulatorIdentity = ownData(cell, 'simulatorIdentity', 'R824.matrix.cell');
  const utilityEvaluatorIdentity = ownData(cell, 'utilityEvaluatorIdentity', 'R824.matrix.cell');
  const rolloutConfiguration = ownData(receipt, 'rolloutConfiguration', label);
  const cellHorizonPlies = boundedCount(ownData(cell, 'horizonPlies', 'R824.matrix.cell'),
    'R824.matrix.cell.horizonPlies');
  if (!isRecord(rolloutConfiguration)
      || ownData(rolloutConfiguration, 'horizonPlies', label + '.rolloutConfiguration')
        !== cellHorizonPlies
      || !sameHash(ownData(receipt, 'simulatorIdentity', label), simulatorIdentity)
      || !sameHash(ownData(receipt, 'utilityEvaluatorIdentity', label), utilityEvaluatorIdentity)) {
    fail('receipt simulator, rollout horizon or utility identity differs from its enclosing R824 matrix cell',
      'R419_CONTINUATION_MATRIX_SIMULATOR_OR_ROLLOUT_MISMATCH');
  }
  const policy = ownData(cell, 'opponentPolicyIdentity', 'R824.matrix.cell');
  if (!sameHash(ownData(receipt, 'opponentPolicyIdentity', label), policy)) {
    fail('receipt opponent policy differs from its enclosing R824 cell',
      'R419_CONTINUATION_MATRIX_POLICY_MISMATCH');
  }
  const receiptDecisionPoint = ownData(receipt, 'rootDecisionPointIdentity', label);
  if (!sameHash(receiptDecisionPoint, decisionPoint)) {
    fail('receipt root decision point differs from its enclosing mechanics-world point',
      'R419_CONTINUATION_MATRIX_DECISION_POINT_MISMATCH');
  }
  return {
    candidateHandle: 'candidate:' + candidateIndex,
    rootActionSha256: ownData(rootCandidate, 'actionSha256', label + '.rootCandidate'),
    verifiedRootActionSha256: ownData(rootCandidate, 'verifiedRootActionSha256', label + '.rootCandidate'),
    rootActionExecutionKey: executionKey,
    rootActionExecutionEventSha256: ownData(ownData(rootCandidate, 'executionEvent', label + '.rootCandidate'),
      'eventSha256', label + '.rootCandidate.executionEvent'),
    rootCandidateSetIdentity: rootSet,
    sourceWorldId: sourceWorld.worldId,
    sourceWorldStateSha256: sourceWorld.worldStateSha256,
    knownnessSha256: sourceWorld.knownnessSha256,
    sourceWorldIdentity,
    beliefProviderIdentity: cellBeliefProviderIdentity,
    simulatorIdentity,
    utilityEvaluatorIdentity,
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false,
    rootDecisionPointIdentity: decisionPoint,
    rootDecisionPointSha256: R173.hashJson(decisionPoint),
    opponentPolicyIdentity: policy
  };
}

function policyModelBundles(modelBundles, requiredPolicies) {
  const bundles = denseArray(modelBundles, 'modelBundles', 256);
  const requiredKeys = new Set(requiredPolicies.keys());
  const byPolicy = new Map();
  let invalidBundleCount = 0;
  for (let index = 0; index < bundles.length; index += 1) {
    const bundle = bundles[index];
    if (!isRecord(bundle)) { invalidBundleCount += 1; continue; }
    const modelField = optionalOwnData(bundle, 'model');
    const calibrationField = optionalOwnData(bundle, 'calibration');
    if (!modelField.present || !calibrationField.present
        || !isRecord(modelField.value) || !isRecord(calibrationField.value)) {
      invalidBundleCount += 1;
      continue;
    }
    const identityField = optionalOwnData(modelField.value, 'opponentPolicyIdentity');
    if (!identityField.present) { invalidBundleCount += 1; continue; }
    let key;
    try { key = identityKey(identityField.value, 'modelBundles[' + index + '].model.opponentPolicyIdentity'); }
    catch (_) { invalidBundleCount += 1; continue; }
    if (byPolicy.has(key)) {
      return {
        byPolicy, invalidBundleCount, duplicateBundleCount: 1,
        missingBundleCount: requiredKeys.size, extraBundleCount: 0, suppliedBundleCount: bundles.length
      };
    }
    byPolicy.set(key, bundle);
  }
  let missingBundleCount = 0;
  for (const key of requiredKeys) if (!byPolicy.has(key)) missingBundleCount += 1;
  let extraBundleCount = 0;
  for (const key of byPolicy.keys()) if (!requiredKeys.has(key)) extraBundleCount += 1;
  return {
    byPolicy, invalidBundleCount, duplicateBundleCount: 0,
    missingBundleCount, extraBundleCount, suppliedBundleCount: bundles.length
  };
}

function commonModelLineage(models) {
  if (models.length < 1) return { complete: false, reason: 'no_valid_model_bundles' };
  const first = models[0];
  const fields = [
    'policyIdentity', 'simulatorIdentity', 'rolloutConfigurationSha256',
    'featureProviderIdentity', 'featureProviderIdentitySha256', 'utilityEvaluatorIdentity'
  ];
  for (let index = 1; index < models.length; index += 1) {
    for (const field of fields) {
      if (!sameHash(ownData(models[index], field, 'model'), ownData(first, field, 'model'))) {
        return { complete: false, reason: 'mixed_model_lineage:' + field };
      }
    }
  }
  return { complete: true };
}

function instantiateModelEvaluators(bundleState) {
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
        model, calibration,
        featureProvider: registered.provider,
        featureProviderIdentity,
        featureProviderIdentitySha256
      });
      evaluators.set(policyKey, evaluator);
      validatedModels.push(model);
    } catch (_) {
      return { evaluators: new Map(), validModelCount: validatedModels.length,
        reason: 'candidate_continuation_model_or_calibration_invalid' };
    }
  }
  const lineage = commonModelLineage(validatedModels);
  if (!lineage.complete) {
    return { evaluators: new Map(), validModelCount: validatedModels.length, reason: lineage.reason };
  }
  return { evaluators, validModelCount: validatedModels.length, reason: null };
}

function emptyCandidateOutput(rankedCandidates) {
  return rankedCandidates.map(candidate => ({
    candidateHandle: candidate.candidateHandle,
    candidateExecutionIdentity: candidate.executionKey,
    expectedForecastCount: 0,
    completedForecastCount: 0,
    withheldForecastCount: 0,
    forecasts: []
  }));
}

function evaluateR824CandidateContinuationForecastMatrix(input = {}) {
  if (!isRecord(input) || Object.keys(input).sort().join('|') !== 'modelBundles|r824Result') {
    fail('input must contain exactly r824Result and modelBundles', 'R419_CONTINUATION_MATRIX_INPUT_INVALID');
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
    fail('R824 result must preserve the research-only disposition',
      'R419_CONTINUATION_MATRIX_R824_AUTHORITY_INVALID');
  }
  const actorId = text(ownData(r824Result, 'actorId', 'r824Result'), 'r824Result.actorId');
  const ranking = ownData(r824Result, 'ranking', 'r824Result');
  if (!isRecord(ranking) || ownData(ranking, 'probabilitiesAssigned', 'r824Result.ranking') !== false) {
    fail('R824 ranking is invalid or assigns probabilities', 'R419_CONTINUATION_MATRIX_R824_RANKING_INVALID');
  }
  const rankedCandidates = denseArray(ownData(ranking, 'rankedCandidates', 'r824Result.ranking'),
    'r824Result.ranking.rankedCandidates', 256);
  const candidateRows = [];
  const candidateByExecution = new Map();
  for (let index = 0; index < rankedCandidates.length; index += 1) {
    const candidate = rankedCandidates[index];
    if (!isRecord(candidate)) fail('R824 ranked candidate is invalid', 'R419_CONTINUATION_MATRIX_CANDIDATE_INVALID');
    const handle = text(ownData(candidate, 'candidateHandle', 'rankedCandidate'), 'rankedCandidate.candidateHandle');
    const executionKey = text(ownData(candidate, 'executionKey', 'rankedCandidate'), 'rankedCandidate.executionKey');
    if (candidateByExecution.has(executionKey)) {
      fail('R824 ranked candidate execution identities must be unique',
        'R419_CONTINUATION_MATRIX_CANDIDATE_DUPLICATE');
    }
    candidateByExecution.set(executionKey, index);
    candidateRows.push({
      candidateHandle: handle,
      candidateExecutionIdentity: executionKey,
      expectedForecastCount: 0,
      completedForecastCount: 0,
      withheldForecastCount: 0,
      forecasts: [],
      expectedByPolicy: new Map()
    });
  }

  const worlds = denseArray(ownData(r824Result, 'worldPolicyEvaluations', 'r824Result'),
    'r824Result.worldPolicyEvaluations', 256);
  const worldCount = boundedCount(ownData(ranking, 'worldCount', 'r824Result.ranking'),
    'r824Result.ranking.worldCount');
  if (worldCount !== worlds.length || worlds.length < 1) {
    fail('R824 world rows do not match the declared mechanics-world count',
      'R419_CONTINUATION_MATRIX_WORLD_COUNT_MISMATCH');
  }
  // Phase one: preflight every world and every receipt-grid binding. No model
  // evaluator or feature-provider callback runs until this succeeds.
  const worldStates = [];
  const requiredPolicies = new Map();
  let expectedReceiptCount = 0;
  let preflightComplete = true;
  for (let worldIndex = 0; worldIndex < worlds.length; worldIndex += 1) {
    const worldState = validateMatrixWorld(worlds[worldIndex], worldIndex, actorId);
    worldStates.push(worldState);
    if (!worldState.complete) {
      preflightComplete = false;
      expectedReceiptCount += worldState.expectedReceiptCount || 0;
      continue;
    }
    expectedReceiptCount += worldState.expectedReceiptCount;
    for (const [policyKey, policy] of worldState.policyIdentities.entries()) {
      requiredPolicies.set(policyKey, policy);
    }
    for (let candidateIndex = 0; candidateIndex < rankedCandidates.length; candidateIndex += 1) {
      const availabilityRows = denseArray(
        ownData(rankedCandidates[candidateIndex], 'availabilityByWorld', 'rankedCandidate'),
        'rankedCandidate.availabilityByWorld', 256);
      if (availabilityRows.length !== worlds.length || !isRecord(availabilityRows[worldIndex])) {
        fail('R824 candidate availability must bind each mechanics world',
          'R419_CONTINUATION_MATRIX_CANDIDATE_COVERAGE_INVALID');
      }
      const status = ownData(availabilityRows[worldIndex], 'status', 'rankedCandidate.availabilityByWorld');
      if (status === 'available' || status === 'outcome_unresolved') {
        const candidateOutput = candidateRows[candidateIndex];
        const worldExpected = worldState.sourceWorldCount * worldState.policyIdentities.size;
        candidateOutput.expectedForecastCount += worldExpected;
        for (const policyKey of worldState.policyIdentities.keys()) {
          candidateOutput.expectedByPolicy.set(policyKey,
            (candidateOutput.expectedByPolicy.get(policyKey) || 0) + worldState.sourceWorldCount);
        }
      } else if (status !== 'not_available') {
        fail('R824 candidate availability status is unsupported',
          'R419_CONTINUATION_MATRIX_CANDIDATE_COVERAGE_INVALID');
      }
    }
  }

  if (!preflightComplete) {
    for (const row of candidateRows) {
      row.withheldForecastCount = row.expectedForecastCount;
      delete row.expectedByPolicy;
    }
    for (const row of candidateRows) Object.freeze(row.forecasts), Object.freeze(row);
    return deepFreeze({
      schema: RESULT_SCHEMA,
      status: 'withheld_incomplete_r824_matrix',
      source: 'maintained R824 mechanics-world candidate/policy receipt grid + registered R419 continuation WPR evaluator',
      actorId,
      candidateForecastMatrix: candidateRows,
      mechanicsWorlds: worldStates.map(state => ({
        worldIndex: state.worldIndex,
        mechanicsScenarioId: state.scenarioId,
        complete: false,
        reason: state.reason,
        forecasts: []
      })),
      perOpponentPolicyRanges: [],
      modelBundleCoverage: null,
      coverage: {
        expectedReceiptCount,
        issuedReceiptCount: 0,
        forecastCount: 0,
        withheldReceiptCount: expectedReceiptCount,
        syntheticOnlyReceiptCount: 0,
        missingReceiptCount: expectedReceiptCount,
        missingModelReceiptCount: 0,
        invalidReceiptCount: 0
      },
      probabilitiesAssigned: false,
      decisionInfluenceAuthorized: false,
      liveSubmissionAuthorized: false,
      qualification: 'conditional_per_receipt_development_calibration_only_not_qualified_no_scenario_or_policy_averaging'
    });
  }

  // Model bundles are required to match the complete distinct opponent-policy
  // set. No partial model set can produce a partially scored result.
  const bundleState = policyModelBundles(modelBundles, requiredPolicies);
  const modelState = instantiateModelEvaluators(bundleState);
  const modelBundleDisposition = {
    expectedOpponentPolicyCount: requiredPolicies.size,
    suppliedBundleCount: bundleState.suppliedBundleCount,
    validModelCount: modelState.validModelCount,
    missingBundleCount: bundleState.missingBundleCount,
    invalidBundleCount: bundleState.invalidBundleCount,
    duplicateBundleCount: bundleState.duplicateBundleCount,
    extraBundleCount: bundleState.extraBundleCount,
    lineageStatus: modelState.reason || 'complete_common_lineage'
  };
  const counters = {
    syntheticOnlyReceiptCount: 0,
    missingReceiptCount: 0,
    missingModelReceiptCount: 0,
    invalidReceiptCount: 0
  };
  let issuedReceiptCount = 0;
  const mechanicsWorldRows = [];

  function withhold(reason) {
    if (reason === 'synthetic_only_receipt') counters.syntheticOnlyReceiptCount += 1;
    else if (reason === 'receipt_missing_or_unavailable') counters.missingReceiptCount += 1;
    else if (reason === 'opponent_policy_model_missing') counters.missingModelReceiptCount += 1;
    else counters.invalidReceiptCount += 1;
  }

  // Phase two: every world/grid cell has passed preflight. Only original
  // issuer-branded receipts can reach the maintained R419 evaluator.
  for (let worldIndex = 0; worldIndex < worldStates.length; worldIndex += 1) {
    const worldState = worldStates[worldIndex];
    const worldCellRows = [];
    for (let cellIndex = 0; cellIndex < worldState.cells.length; cellIndex += 1) {
      const cell = worldState.cells[cellIndex];
      const policy = ownData(cell, 'opponentPolicyIdentity', worldState.label + '.matrix.cell');
      const policyKey = identityKey(policy, worldState.label + '.matrix.cell.opponentPolicyIdentity');
      const outcomes = denseArray(ownData(cell, 'candidateOutcomes', worldState.label + '.matrix.cell'),
        worldState.label + '.matrix.cell.candidateOutcomes', 256);
      const envelopeCell = worldState.envelope.cells[cellIndex];
      const envelopeCandidateRows = denseArray(
        ownData(envelopeCell, 'candidateRows', worldState.label + '.candidateSetBindingReceipt.cell'),
        worldState.label + '.candidateSetBindingReceipt.cell.candidateRows', 256);
      const forecastsForCell = [];
      for (let candidateIndex = 0; candidateIndex < outcomes.length; candidateIndex += 1) {
        const outcome = outcomes[candidateIndex];
        const candidateHandle = ownData(outcome, 'candidateHandle', worldState.label + '.candidateOutcome');
        const receiptAvailable = ownData(outcome, 'receiptAvailable', worldState.label + '.candidateOutcome');
        const receiptStatus = ownData(outcome, 'continuationReceiptStatus', worldState.label + '.candidateOutcome');
        const receipt = ownData(outcome, 'continuationReceipt', worldState.label + '.candidateOutcome');
        if (receiptAvailable !== true || receiptStatus !== 'issued' || !isRecord(receipt)) {
          withhold('receipt_missing_or_unavailable');
          continue;
        }
        const expectedBindings = expectedCandidateBindings(
          receipt, worldState.decisionPoint, cell, candidateIndex,
          envelopeCandidateRows[candidateIndex], worldState.envelope.orderedHashes
        );
        let issuerValidated;
        try {
          issuerValidated = R824.validateSimulatorCreatedContinuationReceipt(receipt, expectedBindings);
        } catch (_) {
          withhold('invalid_receipt_binding');
          continue;
        }
        if (issuerValidated !== receipt) {
          withhold('invalid_receipt_identity');
          continue;
        }
        issuedReceiptCount += 1;
        if (ownData(receipt, 'syntheticOnly', 'R824.receipt') !== false) {
          withhold('synthetic_only_receipt');
          continue;
        }
        const rootCandidate = ownData(receipt, 'rootCandidate', 'R824.receipt');
        const verifiedRootAction = ownData(rootCandidate, 'verifiedRootAction', 'R824.receipt.rootCandidate');
        let executionIdentity;
        try { executionIdentity = LiveHypothesis.candidateExecutionIdentity(verifiedRootAction); }
        catch (_) { withhold('invalid_receipt_action_identity'); continue; }
        const unionIndex = candidateByExecution.get(executionIdentity);
        if (unionIndex === undefined) {
          withhold('receipt_candidate_not_in_cross_world_union');
          continue;
        }
        const evaluator = modelState.evaluators.get(policyKey);
        if (!evaluator) {
          withhold('opponent_policy_model_missing');
          continue;
        }
        let forecast;
        try { forecast = evaluator({ receipt, expectedBindings }); }
        catch (_) { withhold('forecast_evaluator_withheld'); continue; }
        if (!isRecord(forecast)
            || ownData(forecast, 'schema', 'R419.forecast') !== 'veyra.wpr.candidate_continuation_forecast.r419.v1'
            || !Number.isFinite(ownData(forecast, 'probability', 'R419.forecast'))
            || ownData(forecast, 'probability', 'R419.forecast') < 0
            || ownData(forecast, 'probability', 'R419.forecast') > 1
            || ownData(forecast, 'decisionInfluenceAuthorized', 'R419.forecast') !== false) {
          withhold('forecast_output_invalid');
          continue;
        }
        const continuation = ownData(receipt, 'continuation', 'R824.receipt');
        const forecastRow = {
          candidateExecutionIdentity: executionIdentity,
          mechanicsWorldIndex: worldIndex,
          mechanicsScenarioId: worldState.scenarioId,
          sourceWorldIdentity: ownData(receipt, 'sourceWorldIdentity', 'R824.receipt'),
          opponentPolicyIdentity: policy,
          continuationCursor: ownData(continuation, 'cursor', 'R824.receipt.continuation'),
          receiptSha256: digest(ownData(receipt, 'receiptSha256', 'R824.receipt'),
            'R824.receipt.receiptSha256'),
          forecast
        };
        candidateRows[unionIndex].forecasts.push(forecastRow);
        candidateRows[unionIndex].completedForecastCount += 1;
        forecastsForCell.push(forecastRow);
      }
      worldCellRows.push({
        sourceWorldIdentity: summarizeSourceWorld(cell),
        opponentPolicyIdentity: policy,
        status: forecastsForCell.length === outcomes.length ? 'complete' : 'withheld_or_partial',
        forecastCount: forecastsForCell.length,
        withheldCandidateCount: outcomes.length - forecastsForCell.length,
        forecasts: forecastsForCell
      });
    }
    mechanicsWorldRows.push({
      worldIndex,
      mechanicsScenarioId: worldState.scenarioId,
      expectedCellCount: worldState.expectedCellCount,
      completedCellCount: worldCellRows.length,
      worldInventoryCoverage: ownData(worldState.matrix, 'worldInventoryCoverage',
        worldState.label + '.matrix'),
      coverageScope: ownData(worldState.matrix, 'coverageScope', worldState.label + '.matrix'),
      worldPolicyDiversity: ownData(worldState.matrix, 'worldPolicyDiversity',
        worldState.label + '.matrix'),
      cells: worldCellRows
    });
  }

  const perOpponentPolicyRanges = [];
  for (const [policyKey, policy] of requiredPolicies.entries()) {
    const candidateRanges = [];
    for (const row of candidateRows) {
      const probabilities = row.forecasts
        .filter(forecastRow => identityKey(forecastRow.opponentPolicyIdentity,
          'forecast.opponentPolicyIdentity') === policyKey)
        .map(forecastRow => forecastRow.forecast.probability);
      const expected = row.expectedByPolicy.get(policyKey) || 0;
      candidateRanges.push({
        candidateExecutionIdentity: row.candidateExecutionIdentity,
        expectedCellCount: expected,
        completedForecastCount: probabilities.length,
        withheldForecastCount: Math.max(0, expected - probabilities.length),
        probabilityRange: probabilities.length > 0
          ? { min: Math.min(...probabilities), max: Math.max(...probabilities) }
          : { min: null, max: null }
      });
    }
    perOpponentPolicyRanges.push({ opponentPolicyIdentity: policy, candidateRanges });
  }

  for (const row of candidateRows) {
    row.withheldForecastCount = Math.max(0, row.expectedForecastCount - row.completedForecastCount);
    delete row.expectedByPolicy;
    Object.freeze(row.forecasts);
    Object.freeze(row);
  }
  const forecastCount = candidateRows.reduce((sum, row) => sum + row.completedForecastCount, 0);
  const withheldReceiptCount = Math.max(0, expectedReceiptCount - forecastCount);
  const status = counters.syntheticOnlyReceiptCount > 0
    ? 'withheld_synthetic_r824_receipts'
    : modelState.reason
      ? 'withheld_model_bundle_or_lineage'
      : withheldReceiptCount > 0
        ? 'withheld_incomplete_forecast_coverage'
        : 'complete_conditional_forecast_matrix';

  return deepFreeze({
    schema: RESULT_SCHEMA,
    status,
    source: 'maintained R824 mechanics-world candidate/policy receipt grid + registered R419 continuation WPR evaluator',
    actorId,
    candidateForecastMatrix: candidateRows,
    mechanicsWorlds: mechanicsWorldRows,
    perOpponentPolicyRanges,
    modelBundleCoverage: modelBundleDisposition,
    coverage: {
      expectedReceiptCount,
      issuedReceiptCount,
      forecastCount,
      withheldReceiptCount,
      syntheticOnlyReceiptCount: counters.syntheticOnlyReceiptCount,
      missingReceiptCount: counters.missingReceiptCount,
      missingModelReceiptCount: counters.missingModelReceiptCount,
      invalidReceiptCount: counters.invalidReceiptCount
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
