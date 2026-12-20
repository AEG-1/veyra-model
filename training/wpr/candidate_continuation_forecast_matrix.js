'use strict';

// Node-only downstream projection of the maintained R824 candidate × world ×
// policy receipt grid through the existing calibrated R419 evaluator. This
// module never modifies the R824 producer, chooses actions, assigns priors or
// authorizes decision/live-write influence.
const R824Consumer = __require('src/strategy/strategic_mechanics_r824_continuation_consumer.js');
const R824 = __require('src/strategy/opponent_policy_ensemble.js');
const Runner = __require('src/strategy/strategic_counterfactual_runner.js');
const LiveHypothesis = __require('src/strategy/live_hypothesis_decision.js');
const ContinuationModel = __require('training/wpr/candidate_continuation_wpr_model.js');
const ContinuationFeatures = __require('src/strategy/candidate_continuation_feature_provider.js');
const SelfPlay = __require('training/pipeline/engine_selfplay_runner.js');
const Learning = __require('training/pipeline/engine_selfplay_learning.js');
const WprInference = __require('src/strategy/wpr_model_inference.js');

const RESULT_SCHEMA = 'veyra.wpr.candidate_continuation_forecast_matrix.r419.v1';
const R824_RECEIPT_SCHEMA = 'veyra.strategic_move.candidate_continuation_receipt.r824.v3';
const R824_BINDING_SCHEMA = 'veyra.r824.verified_root_candidate_set_binding.v1';
const R824_EXECUTION_IDENTITY_SCHEMA = 'veyra.r824.root_candidate_execution_identity.v1';
const R824_ENVELOPE_SCHEMA = 'veyra.r824.root_candidate_set_binding_envelope.v2';
const R824_EVALUATION_SCHEMA = 'veyra.strategic_move.multi_world_policy_evaluation.r558.v3';
const CONTINUATION_CUTOFF = 'pre_action_exclusive';

function fail(code, message) {
  const error = new TypeError(message);
  error.code = code;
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

function ownData(value, key, label, optional = false) {
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) {
    fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + ' must be a record');
  }
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(value, key);
  } catch (_) {
    fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + '.' + key + ' descriptor is unreadable');
  }
  if (!descriptor) {
    if (optional) return undefined;
    fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + '.' + key + ' is missing');
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + '.' + key + ' must be an own data property');
  }
  return descriptor.value;
}

function ownArray(value, label, maximum = 100000) {
  if (!Array.isArray(value)) {
    fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + ' must be an array');
  }
  const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  const length = lengthDescriptor
    && Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
    ? lengthDescriptor.value : -1;
  if (!Number.isSafeInteger(length) || length < 0 || length > maximum) {
    fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + ' length is invalid or exceeds its bound');
  }
  const output = new Array(length);
  for (let index = 0; index < length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + ' must be dense own-data array');
    }
    output[index] = descriptor.value;
  }
  return output;
}

function exactKeys(value, keys, label) {
  if (!isRecord(value)) fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + ' must be a plain own-data record');
  const actual = Reflect.ownKeys(value);
  if (actual.length !== keys.length || actual.some(key => typeof key !== 'string' || !keys.includes(key))) {
    fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + ' contains missing or unsupported keys');
  }
}

function digest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + ' must be a SHA-256 digest');
  }
  return value.toLowerCase();
}

function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    fail('WPR_CONTINUATION_MATRIX_INPUT_INVALID', label + ' must be a nonempty string');
  }
  return value;
}

function sameHash(left, right) {
  return Runner.hashJson(left) === Runner.hashJson(right);
}

function policyIdentity(value, label) {
  exactKeys(value, ['id', 'version', 'configSha256'], label);
  return Object.freeze({
    id: text(ownData(value, 'id', label), label + '.id'),
    version: text(ownData(value, 'version', label), label + '.version'),
    configSha256: digest(ownData(value, 'configSha256', label), label + '.configSha256')
  });
}

function policyKey(value) {
  return Runner.hashJson(policyIdentity(value, 'opponentPolicyIdentity'));
}

function validDigestOrNull(value, label) {
  if (value === null) return null;
  return digest(value, label);
}

function withheldResult(reasonCodes, expectedForecastCount, candidateRows, receiptCount = 0, scenarioDispositions = []) {
  const uniqueReasons = [...new Set(reasonCodes)];
  return Object.freeze({
    schema: RESULT_SCHEMA,
    status: uniqueReasons.length ? 'withheld' : 'withheld_unavailable',
    reasonCodes: uniqueReasons,
    forecasts: Object.freeze([]),
    scenarioDispositions: Object.freeze(scenarioDispositions.map(row => Object.freeze({ ...row }))),
    candidateRows: Object.freeze(candidateRows.map(row => Object.freeze({
      candidateHandle: row.candidateHandle,
      executionIdentity: row.executionIdentity,
      expectedForecastCount: row.expectedForecastCount,
      completedForecastCount: 0,
      withheldForecastCount: row.expectedForecastCount,
      policyRanges: Object.freeze([])
    }))),
    coverage: Object.freeze({
      expectedForecastCount,
      completedForecastCount: 0,
      withheldForecastCount: expectedForecastCount,
      authenticatedReceiptCount: receiptCount
    }),
    probabilitiesAssigned: false,
    scenarioLikelihoodsAssigned: false,
    decisionInfluenceAuthorized: false,
    liveSubmissionAuthorized: false,
    qualification: 'conditional_research_forecasts_only_not_qualified'
  });
}

function validateDecisionPoint(point, actorId, label) {
  if (!isRecord(point)
      || ownData(point, 'schema', label) !== R824.DECISION_POINT_SCHEMA
      || ownData(point, 'actorId', label) !== actorId
      || !['ally', 'enemy'].includes(ownData(point, 'side', label))) {
    fail('WPR_CONTINUATION_MATRIX_DECISION_POINT_INVALID',
      label + ' is not the maintained R824 decision-point identity for the result actor');
  }
  const cursor = ownData(point, 'decisionCursor', label);
  if (!isRecord(cursor)
      || !['turnNo', 'actionIndex', 'eventOrder'].every(key =>
        Number.isSafeInteger(ownData(cursor, key, label + '.decisionCursor'))
          && ownData(cursor, key, label + '.decisionCursor') >= 0)) {
    fail('WPR_CONTINUATION_MATRIX_DECISION_POINT_INVALID', label + '.decisionCursor is invalid');
  }
  digest(ownData(point, 'rootStateSha256', label), label + '.rootStateSha256');
  digest(ownData(point, 'candidateSetSha256', label), label + '.candidateSetSha256');
  const candidateCount = ownData(point, 'candidateCount', label);
  if (!Number.isSafeInteger(candidateCount) || candidateCount < 1 || candidateCount > 256) {
    fail('WPR_CONTINUATION_MATRIX_DECISION_POINT_INVALID', label + '.candidateCount is outside the R824 bound');
  }
  return candidateCount;
}


function reconstructProducerCellFromMatrixProjection(matrixCell, candidateCount, label) {
  exactKeys(matrixCell, [
    'worldId', 'worldStateSha256', 'knownnessSha256', 'opponentPolicyIdentity',
    'status', 'candidateOutcomes'
  ], label);
  const worldId = text(ownData(matrixCell, 'worldId', label), label + '.worldId');
  const worldStateSha256 = digest(
    ownData(matrixCell, 'worldStateSha256', label), label + '.worldStateSha256'
  );
  const knownnessSha256 = validDigestOrNull(
    ownData(matrixCell, 'knownnessSha256', label), label + '.knownnessSha256'
  );
  const opponent = policyIdentity(
    ownData(matrixCell, 'opponentPolicyIdentity', label), label + '.opponentPolicyIdentity'
  );
  const status = ownData(matrixCell, 'status', label);
  if (status !== 'complete') {
    fail('WPR_CONTINUATION_MATRIX_BINDING_CELL_PROJECTION_MISMATCH',
      label + ' is not the canonical complete R824 diagnostics cell');
  }
  const matrixRows = ownArray(
    ownData(matrixCell, 'candidateOutcomes', label), label + '.candidateOutcomes', 256
  );
  if (matrixRows.length !== candidateCount) {
    fail('WPR_CONTINUATION_MATRIX_BINDING_CELL_PROJECTION_MISMATCH',
      label + ' candidate row count differs from the decision point');
  }

  const producerRows = [];
  const projectedRows = [];
  let sourceCellIdentity = null;
  for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
    const row = matrixRows[candidateIndex];
    const rowLabel = label + '.candidateOutcomes[' + candidateIndex + ']';
    exactKeys(row, [
      'candidateIndex', 'candidateHandle', 'utility', 'completedPlies',
      'continuationReceiptStatus', 'receiptAvailable', 'continuationReceipt'
    ], rowLabel);
    const rowIndex = ownData(row, 'candidateIndex', rowLabel);
    const candidateHandle = ownData(row, 'candidateHandle', rowLabel);
    const utility = ownData(row, 'utility', rowLabel);
    const completedPlies = ownData(row, 'completedPlies', rowLabel);
    const receiptStatus = ownData(row, 'continuationReceiptStatus', rowLabel);
    const receiptAvailable = ownData(row, 'receiptAvailable', rowLabel);
    const receipt = ownData(row, 'continuationReceipt', rowLabel);
    if (!receipt || R824.isSimulatorCreatedContinuationReceipt(receipt) !== true) {
      fail('WPR_CONTINUATION_MATRIX_RECEIPT_NOT_ISSUER_BRANDED',
        rowLabel + ' does not retain its exact same-process R824 continuation capability');
    }
    if (rowIndex !== candidateIndex
        || candidateHandle !== 'candidate:' + String(candidateIndex)
        || !Number.isFinite(utility)
        || !Number.isSafeInteger(completedPlies)
        || receiptStatus !== 'issued'
        || receiptAvailable !== true) {
      fail('WPR_CONTINUATION_MATRIX_BINDING_OUTCOME_PAYLOAD_MISMATCH',
        rowLabel + ' is not the exact issued R824 candidate outcome projection');
    }

    const sourceWorld = ownData(receipt, 'sourceWorldIdentity', rowLabel + '.receipt');
    const rootDecisionPoint = ownData(receipt, 'rootDecisionPointIdentity', rowLabel + '.receipt');
    const rollout = ownData(receipt, 'rolloutConfiguration', rowLabel + '.receipt');
    const receiptPolicy = policyIdentity(
      ownData(receipt, 'opponentPolicyIdentity', rowLabel + '.receipt'),
      rowLabel + '.receipt.opponentPolicyIdentity'
    );
    const receiptWorldId = text(
      ownData(sourceWorld, 'worldId', rowLabel + '.receipt.sourceWorldIdentity'),
      rowLabel + '.receipt.sourceWorldIdentity.worldId'
    );
    const receiptWorldStateSha256 = digest(
      ownData(sourceWorld, 'worldStateSha256', rowLabel + '.receipt.sourceWorldIdentity'),
      rowLabel + '.receipt.sourceWorldIdentity.worldStateSha256'
    );
    const receiptKnownnessSha256 = validDigestOrNull(
      ownData(sourceWorld, 'knownnessSha256', rowLabel + '.receipt.sourceWorldIdentity'),
      rowLabel + '.receipt.sourceWorldIdentity.knownnessSha256'
    );
    const evidenceClass = text(
      ownData(sourceWorld, 'evidenceClass', rowLabel + '.receipt.sourceWorldIdentity'),
      rowLabel + '.receipt.sourceWorldIdentity.evidenceClass'
    );
    const evidenceRef = text(
      ownData(sourceWorld, 'evidenceRef', rowLabel + '.receipt.sourceWorldIdentity'),
      rowLabel + '.receipt.sourceWorldIdentity.evidenceRef'
    );
    const evidenceSha256 = digest(
      ownData(sourceWorld, 'evidenceSha256', rowLabel + '.receipt.sourceWorldIdentity'),
      rowLabel + '.receipt.sourceWorldIdentity.evidenceSha256'
    );
    const beliefProviderIdentity = ownData(
      sourceWorld, 'beliefProviderIdentity', rowLabel + '.receipt.sourceWorldIdentity'
    );
    const decisionCursor = ownData(
      rootDecisionPoint, 'decisionCursor', rowLabel + '.receipt.rootDecisionPointIdentity'
    );
    const simulatorIdentity = ownData(receipt, 'simulatorIdentity', rowLabel + '.receipt');
    const utilityEvaluatorIdentity = ownData(
      receipt, 'utilityEvaluatorIdentity', rowLabel + '.receipt'
    );
    const horizonPlies = ownData(rollout, 'horizonPlies', rowLabel + '.receipt.rolloutConfiguration');

    if (!sameHash(receiptPolicy, opponent)
        || !Number.isSafeInteger(horizonPlies) || horizonPlies < 1) {
      fail('WPR_CONTINUATION_MATRIX_BINDING_OUTCOME_PAYLOAD_MISMATCH',
        rowLabel + ' receipt policy or rollout provenance is invalid');
    }

    const cellIdentity = {
      worldId: receiptWorldId,
      worldStateSha256: receiptWorldStateSha256,
      knownnessSha256: receiptKnownnessSha256,
      evidenceClass,
      evidenceRef,
      evidenceSha256,
      beliefProviderIdentity,
      decisionCursor,
      opponentPolicyIdentity: receiptPolicy,
      simulatorIdentity,
      utilityEvaluatorIdentity,
      horizonPlies
    };
    if (sourceCellIdentity === null) sourceCellIdentity = cellIdentity;
    else if (!sameHash(sourceCellIdentity, cellIdentity)) {
      fail('WPR_CONTINUATION_MATRIX_BINDING_CELL_PAYLOAD_MISMATCH',
        label + ' candidate receipts disagree on the original producer cell identity');
    }

    const terminalStateSha256 = digest(
      ownData(receipt, 'terminalStateSha256', rowLabel + '.receipt'),
      rowLabel + '.receipt.terminalStateSha256'
    );
    const trajectorySha256 = digest(
      ownData(receipt, 'trajectorySha256', rowLabel + '.receipt'),
      rowLabel + '.receipt.trajectorySha256'
    );
    const terminalOutcome = ownData(receipt, 'terminalOutcome', rowLabel + '.receipt');
    producerRows.push({
      candidateHandle,
      utility,
      complete: true,
      completedPlies,
      terminal: true,
      finalStateSha256: terminalStateSha256,
      trajectorySha256,
      terminalOutcome,
      continuationReceipt: receipt,
      continuationReceiptStatus: 'issued',
      continuationReceiptUnavailableReason: null
    });
    projectedRows.push({
      candidateIndex,
      candidateHandle,
      utility,
      completedPlies,
      continuationReceiptStatus: 'issued',
      receiptAvailable: true,
      continuationReceipt: receipt
    });
  }

  // Bind the caller-visible cell identity into the producer-cell digest
  // reconstruction. Receipt/world equality is checked immediately after this
  // envelope-payload comparison, so a schema-valid altered identity cannot be
  // rejected early by a different guard and leave cellSha256 untested.
  const producerCell = {
    worldId,
    worldStateSha256,
    knownnessSha256,
    evidenceClass: sourceCellIdentity.evidenceClass,
    evidenceRef: sourceCellIdentity.evidenceRef,
    evidenceSha256: sourceCellIdentity.evidenceSha256,
    beliefProviderIdentity: sourceCellIdentity.beliefProviderIdentity,
    decisionCursor: sourceCellIdentity.decisionCursor,
    opponentPolicyIdentity: sourceCellIdentity.opponentPolicyIdentity,
    simulatorIdentity: sourceCellIdentity.simulatorIdentity,
    utilityEvaluatorIdentity: sourceCellIdentity.utilityEvaluatorIdentity,
    horizonPlies: sourceCellIdentity.horizonPlies,
    candidateOutcomes: producerRows
  };
  const projectedCell = {
    worldId,
    worldStateSha256,
    knownnessSha256,
    opponentPolicyIdentity: opponent,
    status: 'complete',
    candidateOutcomes: projectedRows
  };
  return { producerCell, projectedCell };
}

function validateBindingEnvelope(envelope, decisionPoint, matrix, candidateCount, label) {
  const matrixCells = ownArray(ownData(matrix, 'cells', label + '.matrix'), label + '.matrix.cells', 256);
  exactKeys(envelope, [
    'schema', 'evaluationSchema', 'decisionPointSha256', 'worldInventorySha256',
    'evaluationCoverageSha256', 'candidateSetBinding', 'cells', 'envelopeSha256'
  ], label);
  if (ownData(envelope, 'schema', label) !== R824_ENVELOPE_SCHEMA
      || ownData(envelope, 'evaluationSchema', label) !== R824_EVALUATION_SCHEMA
      || ownData(envelope, 'decisionPointSha256', label)
        !== Runner.hashJson(decisionPoint)) {
    fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
      label + ' does not bind the enclosing decision point and maintained R824 evaluation schema');
  }
  digest(ownData(envelope, 'worldInventorySha256', label), label + '.worldInventorySha256');
  digest(ownData(envelope, 'evaluationCoverageSha256', label), label + '.evaluationCoverageSha256');
  const binding = ownData(envelope, 'candidateSetBinding', label);
  exactKeys(binding, [
    'schema', 'decisionPointSha256', 'candidateSetSha256', 'candidateCount',
    'orderedCandidateExecutionIdentitySha256s', 'bindingSha256'
  ], label + '.candidateSetBinding');
  if (ownData(binding, 'schema', label + '.candidateSetBinding') !== R824_BINDING_SCHEMA
      || ownData(binding, 'decisionPointSha256', label + '.candidateSetBinding')
        !== Runner.hashJson(decisionPoint)
      || ownData(binding, 'candidateSetSha256', label + '.candidateSetBinding')
        !== ownData(decisionPoint, 'candidateSetSha256', label)
      || ownData(binding, 'candidateCount', label + '.candidateSetBinding') !== candidateCount) {
    fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
      label + '.candidateSetBinding differs from the enclosing R824 decision point');
  }
  const ordered = ownArray(
    ownData(binding, 'orderedCandidateExecutionIdentitySha256s', label + '.candidateSetBinding'),
    label + '.candidateSetBinding.orderedCandidateExecutionIdentitySha256s', 256
  );
  if (ordered.length !== candidateCount) {
    fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
      label + ' candidate execution binding count differs from the decision point');
  }
  ordered.forEach((value, index) => digest(value, label + '.candidateSetBinding[' + index + ']'));
  const bindingPayload = {
    schema: ownData(binding, 'schema', label + '.candidateSetBinding'),
    decisionPointSha256: ownData(binding, 'decisionPointSha256', label + '.candidateSetBinding'),
    candidateSetSha256: ownData(binding, 'candidateSetSha256', label + '.candidateSetBinding'),
    candidateCount: ownData(binding, 'candidateCount', label + '.candidateSetBinding'),
    orderedCandidateExecutionIdentitySha256s: ordered
  };
  if (ownData(binding, 'bindingSha256', label + '.candidateSetBinding')
      !== Runner.hashJson(bindingPayload)) {
    fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
      label + '.candidateSetBinding digest is invalid');
  }

  const envelopeCells = ownArray(ownData(envelope, 'cells', label), label + '.cells', 256);
  if (envelopeCells.length !== matrixCells.length) {
    fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
      label + ' cell binding count differs from the R824 matrix');
  }
  const seen = new Set();
  for (let cellIndex = 0; cellIndex < matrixCells.length; cellIndex += 1) {
    const cell = matrixCells[cellIndex];
    const bindingCell = envelopeCells[cellIndex];
    const cellLabel = label + '.cells[' + cellIndex + ']';
    exactKeys(bindingCell, [
      'worldId', 'opponentPolicyIdentity', 'cellSha256',
      'candidateSetBindingSha256', 'candidateRows'
    ], cellLabel);
    const worldId = text(ownData(cell, 'worldId', 'matrix.cells[' + cellIndex + ']'),
      'matrix.cells[' + cellIndex + '].worldId');
    const opponent = policyIdentity(
      ownData(cell, 'opponentPolicyIdentity', 'matrix.cells[' + cellIndex + ']'),
      'matrix.cells[' + cellIndex + '].opponentPolicyIdentity'
    );
    if (ownData(bindingCell, 'worldId', cellLabel) !== worldId
        || !sameHash(ownData(bindingCell, 'opponentPolicyIdentity', cellLabel), opponent)
        || ownData(bindingCell, 'candidateSetBindingSha256', cellLabel)
          !== ownData(binding, 'bindingSha256', label + '.candidateSetBinding')) {
      fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
        cellLabel + ' does not bind the corresponding world, policy and candidate set');
    }
    const reconstructed = reconstructProducerCellFromMatrixProjection(
      cell, candidateCount, 'matrix.cells[' + cellIndex + ']'
    );
    const key = JSON.stringify([worldId, policyKey(opponent)]);
    if (seen.has(key)) {
      fail('WPR_CONTINUATION_MATRIX_DUPLICATE_GRID_CELL', label + ' contains a duplicate world-policy cell');
    }
    seen.add(key);
    const boundRows = ownArray(ownData(bindingCell, 'candidateRows', cellLabel),
      cellLabel + '.candidateRows', 256);
    if (boundRows.length !== candidateCount) {
      fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
        cellLabel + ' candidate binding rows are incomplete');
    }
    for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
      const boundRow = boundRows[candidateIndex];
      const rowLabel = cellLabel + '.candidateRows[' + candidateIndex + ']';
      exactKeys(boundRow, [
        'candidateIndex', 'candidateHandle', 'candidateExecutionIdentitySha256', 'candidateOutcomeSha256'
      ], rowLabel);
      if (ownData(boundRow, 'candidateIndex', rowLabel) !== candidateIndex
          || ownData(boundRow, 'candidateHandle', rowLabel) !== 'candidate:' + String(candidateIndex)
          || ownData(boundRow, 'candidateExecutionIdentitySha256', rowLabel) !== ordered[candidateIndex]) {
        fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
          rowLabel + ' is reordered or detached from its canonical candidate execution identity');
      }
      const boundOutcomeSha256 = digest(
        ownData(boundRow, 'candidateOutcomeSha256', rowLabel),
        rowLabel + '.candidateOutcomeSha256'
      );
      const actualOutcomeSha256 = Runner.hashJson(
        reconstructed.producerCell.candidateOutcomes[candidateIndex]
      );
      if (boundOutcomeSha256 !== actualOutcomeSha256) {
        fail('WPR_CONTINUATION_MATRIX_BINDING_OUTCOME_PAYLOAD_MISMATCH',
          rowLabel + ' digest does not match the outcome reconstructed from the supplied matrix row and issuer receipt');
      }
    }
    const boundCellSha256 = digest(
      ownData(bindingCell, 'cellSha256', cellLabel), cellLabel + '.cellSha256'
    );
    if (boundCellSha256 !== Runner.hashJson(reconstructed.producerCell)) {
      fail('WPR_CONTINUATION_MATRIX_BINDING_CELL_PAYLOAD_MISMATCH',
        cellLabel + ' digest does not match the producer cell reconstructed from the supplied matrix and issuer receipts');
    }
    if (!sameHash(cell, reconstructed.projectedCell)) {
      fail('WPR_CONTINUATION_MATRIX_BINDING_CELL_PROJECTION_MISMATCH',
        cellLabel + ' compact diagnostics payload differs from the canonical projection reconstructed from the producer cell');
    }
  }
  const payload = {
    schema: ownData(envelope, 'schema', label),
    evaluationSchema: ownData(envelope, 'evaluationSchema', label),
    decisionPointSha256: ownData(envelope, 'decisionPointSha256', label),
    worldInventorySha256: ownData(envelope, 'worldInventorySha256', label),
    evaluationCoverageSha256: ownData(envelope, 'evaluationCoverageSha256', label),
    candidateSetBinding: binding,
    cells: envelopeCells
  };
  if (ownData(envelope, 'envelopeSha256', label) !== Runner.hashJson(payload)) {
    fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID', label + ' envelope digest is invalid');
  }

  // Reconstruct the producer's full R824 evaluation from the compact diagnostic
  // matrix and the exact original continuation receipts. The R824 validator
  // recomputes each cell/outcome digest against this reconstruction; digest
  // syntax and an envelope hash over caller-claimed values alone are not enough.
  const expectedCellCount = ownData(matrix, 'expectedCellCount', label + '.matrix');
  const completedCellCount = ownData(matrix, 'completedCellCount', label + '.matrix');
  const receiptCoverage = WprInference.immutableSnapshot(
    ownData(matrix, 'continuationReceiptCoverage', label + '.matrix')
  );
  const inventoryCoverage = WprInference.immutableSnapshot(
    ownData(matrix, 'worldInventoryCoverage', label + '.matrix')
  );
  if (!Number.isSafeInteger(expectedCellCount) || expectedCellCount !== matrixCells.length
      || completedCellCount !== expectedCellCount
      || ownData(matrix, 'gridComplete', label + '.matrix') !== true
      || ownData(matrix, 'receiptGridComplete', label + '.matrix') !== true
      || !isRecord(receiptCoverage)
      || ownData(receiptCoverage, 'complete', label + '.receiptCoverage') !== true
      || !isRecord(inventoryCoverage)
      || typeof ownData(inventoryCoverage, 'complete', label + '.worldInventoryCoverage') !== 'boolean') {
    fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
      label + ' cannot reconstruct a complete R824 evaluation from its declared matrix');
  }
  let worldInventory;
  if (ownData(inventoryCoverage, 'complete', label + '.worldInventoryCoverage') === true) {
    worldInventory = {
      complete: true,
      completenessEvidenceRef: ownData(inventoryCoverage, 'completenessEvidenceRef',
        label + '.worldInventoryCoverage'),
      completenessEvidenceSha256: ownData(inventoryCoverage, 'completenessEvidenceSha256',
        label + '.worldInventoryCoverage')
    };
  } else {
    worldInventory = { complete: false };
  }

  const reconstructedCells = [];
  const verifiedRootLegalActions = [];
  for (let cellIndex = 0; cellIndex < matrixCells.length; cellIndex += 1) {
    const matrixCell = matrixCells[cellIndex];
    const cellLabel = label + '.matrix.cells[' + cellIndex + ']';
    exactKeys(matrixCell, [
      'worldId', 'worldStateSha256', 'knownnessSha256',
      'opponentPolicyIdentity', 'status', 'candidateOutcomes'
    ], cellLabel);
    if (ownData(matrixCell, 'status', cellLabel) !== 'complete') {
      fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
        cellLabel + ' is not a complete matrix cell');
    }
    const matrixRows = ownArray(
      ownData(matrixCell, 'candidateOutcomes', cellLabel),
      cellLabel + '.candidateOutcomes', 256
    );
    if (matrixRows.length !== candidateCount) {
      fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
        cellLabel + ' does not contain the exact decision-point candidate rows');
    }

    const reconstructedOutcomes = [];
    let sourceCell = null;
    for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
      const matrixRow = matrixRows[candidateIndex];
      const rowLabel = cellLabel + '.candidateOutcomes[' + candidateIndex + ']';
      exactKeys(matrixRow, [
        'candidateIndex', 'candidateHandle', 'utility', 'completedPlies',
        'continuationReceiptStatus', 'receiptAvailable', 'continuationReceipt'
      ], rowLabel);
      const candidateHandle = 'candidate:' + String(candidateIndex);
      if (ownData(matrixRow, 'candidateIndex', rowLabel) !== candidateIndex
          || ownData(matrixRow, 'candidateHandle', rowLabel) !== candidateHandle
          || ownData(matrixRow, 'receiptAvailable', rowLabel) !== true
          || ownData(matrixRow, 'continuationReceiptStatus', rowLabel) !== 'issued') {
        fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
          rowLabel + ' is not the exact issued candidate row');
      }
      const utility = ownData(matrixRow, 'utility', rowLabel);
      const completedPlies = ownData(matrixRow, 'completedPlies', rowLabel);
      if (typeof utility !== 'number' || !Number.isFinite(utility)
          || !Number.isSafeInteger(completedPlies) || completedPlies < 0) {
        fail('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID',
          rowLabel + ' utility or completed plies is invalid');
      }

      const receipt = ownData(matrixRow, 'continuationReceipt', rowLabel);
      if (!receipt || R824.isSimulatorCreatedContinuationReceipt(receipt) !== true) {
        fail('WPR_CONTINUATION_MATRIX_RECEIPT_NOT_ISSUER_BRANDED',
          rowLabel + ' does not retain its original same-process R824 receipt');
      }
      const receiptRootPoint = ownData(receipt, 'rootDecisionPointIdentity', rowLabel + '.receipt');
      if (!sameHash(receiptRootPoint, decisionPoint)) {
        fail('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
          rowLabel + ' receipt belongs to a different root decision point');
      }
      const receiptWorld = ownData(receipt, 'sourceWorldIdentity', rowLabel + '.receipt');
      const rollout = ownData(receipt, 'rolloutConfiguration', rowLabel + '.receipt');
      const receiptPolicy = policyIdentity(
        ownData(receipt, 'opponentPolicyIdentity', rowLabel + '.receipt'),
        rowLabel + '.receipt.opponentPolicyIdentity'
      );
      const verifiedRootAction = ownData(
        ownData(receipt, 'rootCandidate', rowLabel + '.receipt'),
        'verifiedRootAction', rowLabel + '.receipt.rootCandidate'
      );
      if (!isRecord(receiptWorld) || !isRecord(rollout) || !isRecord(verifiedRootAction)) {
        fail('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
          rowLabel + ' receipt omits its source-world, rollout or verified root action');
      }
      const receiptWorldId = ownData(receiptWorld, 'worldId', rowLabel + '.receipt.sourceWorldIdentity');
      const receiptWorldStateSha256 = ownData(receiptWorld, 'worldStateSha256',
        rowLabel + '.receipt.sourceWorldIdentity');
      const receiptKnownnessSha256 = ownData(receiptWorld, 'knownnessSha256',
        rowLabel + '.receipt.sourceWorldIdentity');
      if (ownData(matrixCell, 'worldId', cellLabel) !== receiptWorldId
          || ownData(matrixCell, 'worldStateSha256', cellLabel) !== receiptWorldStateSha256
          || ownData(matrixCell, 'knownnessSha256', cellLabel) !== receiptKnownnessSha256
          || !sameHash(ownData(matrixCell, 'opponentPolicyIdentity', cellLabel), receiptPolicy)) {
        fail('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
          cellLabel + ' matrix identity differs from its original same-process receipt');
      }
      const rolloutHorizon = ownData(rollout, 'horizonPlies', rowLabel + '.receipt.rolloutConfiguration');
      if (!Number.isSafeInteger(rolloutHorizon) || rolloutHorizon < 1) {
        fail('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
          rowLabel + ' receipt rollout horizon is invalid');
      }
      const rootCandidate = ownData(receipt, 'rootCandidate', rowLabel + '.receipt');
      if (ownData(rootCandidate, 'candidateHandle', rowLabel + '.receipt.rootCandidate') !== candidateHandle) {
        fail('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
          rowLabel + ' receipt root candidate handle is reordered');
      }
      const executionKey = Runner.counterfactualActionExecutionKey(verifiedRootAction);
      if (ownData(rootCandidate, 'executionKey', rowLabel + '.receipt.rootCandidate') !== executionKey) {
        fail('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
          rowLabel + ' receipt root action differs from its execution identity');
      }
      if (cellIndex === 0) {
        verifiedRootLegalActions.push(verifiedRootAction);
      } else {
        const rootActionAtIndex = verifiedRootLegalActions[candidateIndex];
        if (!rootActionAtIndex
            || Runner.counterfactualActionExecutionKey(rootActionAtIndex) !== executionKey) {
          fail('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
            rowLabel + ' receipt root action differs across policy/world cells');
        }
      }

      const evidenceClass = text(
        ownData(receiptWorld, 'evidenceClass', rowLabel + '.receipt.sourceWorldIdentity'),
        rowLabel + '.receipt.sourceWorldIdentity.evidenceClass'
      );
      const evidenceRef = text(
        ownData(receiptWorld, 'evidenceRef', rowLabel + '.receipt.sourceWorldIdentity'),
        rowLabel + '.receipt.sourceWorldIdentity.evidenceRef'
      );
      const evidenceSha256 = digest(
        ownData(receiptWorld, 'evidenceSha256', rowLabel + '.receipt.sourceWorldIdentity'),
        rowLabel + '.receipt.sourceWorldIdentity.evidenceSha256'
      );
      const beliefProviderIdentity = ownData(
        receiptWorld, 'beliefProviderIdentity', rowLabel + '.receipt.sourceWorldIdentity'
      );
      const scenarioMaterializationIdentity = ownData(
        receiptWorld, 'scenarioMaterializationIdentity', rowLabel + '.receipt.sourceWorldIdentity'
      );
      const decisionCursor = ownData(
        receiptRootPoint, 'decisionCursor', rowLabel + '.receipt.rootDecisionPointIdentity'
      );
      const simulatorIdentity = ownData(receipt, 'simulatorIdentity', rowLabel + '.receipt');
      const utilityEvaluatorIdentity = ownData(receipt, 'utilityEvaluatorIdentity', rowLabel + '.receipt');
      if (sourceCell === null) {
        sourceCell = {
          worldId: receiptWorldId,
          worldStateSha256: receiptWorldStateSha256,
          knownnessSha256: receiptKnownnessSha256,
          evidenceClass,
          evidenceRef,
          evidenceSha256,
          beliefProviderIdentity,
          scenarioMaterializationIdentity,
          decisionCursor,
          opponentPolicyIdentity: receiptPolicy,
          simulatorIdentity,
          utilityEvaluatorIdentity,
          horizonPlies: rolloutHorizon
        };
      } else if (sourceCell.worldId !== receiptWorldId
          || sourceCell.worldStateSha256 !== receiptWorldStateSha256
          || sourceCell.knownnessSha256 !== receiptKnownnessSha256
          || sourceCell.evidenceClass !== evidenceClass
          || sourceCell.evidenceRef !== evidenceRef
          || sourceCell.evidenceSha256 !== evidenceSha256
          || !sameHash(sourceCell.beliefProviderIdentity, beliefProviderIdentity)
          || !sameHash(sourceCell.scenarioMaterializationIdentity, scenarioMaterializationIdentity)
          || !sameHash(sourceCell.decisionCursor, decisionCursor)
          || !sameHash(sourceCell.opponentPolicyIdentity, receiptPolicy)
          || !sameHash(sourceCell.simulatorIdentity, simulatorIdentity)
          || !sameHash(sourceCell.utilityEvaluatorIdentity, utilityEvaluatorIdentity)
          || sourceCell.horizonPlies !== rolloutHorizon) {
        fail('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
          cellLabel + ' receipts disagree on their source-world or rollout identity');
      }

      reconstructedOutcomes.push({
        candidateHandle,
        utility,
        complete: true,
        completedPlies,
        terminal: true,
        finalStateSha256: ownData(receipt, 'terminalStateSha256', rowLabel + '.receipt'),
        trajectorySha256: ownData(receipt, 'trajectorySha256', rowLabel + '.receipt'),
        terminalOutcome: ownData(receipt, 'terminalOutcome', rowLabel + '.receipt'),
        continuationReceipt: receipt,
        continuationReceiptStatus: 'issued',
        continuationReceiptUnavailableReason: null
      });
    }
    // scenarioMaterializationIdentity is retained and reconciled on every
    // original issuer receipt above. It is not a field of the maintained R558
    // aggregate world-cell schema, so do not copy receipt-only provenance onto
    // the reconstructed producer cell.
    reconstructedCells.push({
      worldId: sourceCell.worldId,
      worldStateSha256: sourceCell.worldStateSha256,
      knownnessSha256: sourceCell.knownnessSha256,
      evidenceClass: sourceCell.evidenceClass,
      evidenceRef: sourceCell.evidenceRef,
      evidenceSha256: sourceCell.evidenceSha256,
      beliefProviderIdentity: sourceCell.beliefProviderIdentity,
      decisionCursor: sourceCell.decisionCursor,
      opponentPolicyIdentity: sourceCell.opponentPolicyIdentity,
      simulatorIdentity: sourceCell.simulatorIdentity,
      utilityEvaluatorIdentity: sourceCell.utilityEvaluatorIdentity,
      horizonPlies: sourceCell.horizonPlies,
      candidateOutcomes: reconstructedOutcomes
    });
  }

  const reconstructedEvaluation = {
    schema: R824.EVALUATION_SCHEMA,
    decisionPoint,
    worldInventory,
    coverage: {
      expectedCellCount,
      completedCellCount,
      missingCellKeys: [],
      gridComplete: true
    },
    continuationReceiptCoverage: receiptCoverage,
    worldCells: reconstructedCells
  };
  R824.validateCandidateSetBindingEnvelope({
    schema: R824_ENVELOPE_SCHEMA,
    output: { evaluation: reconstructedEvaluation },
    receipt: envelope
  }, {
    verifiedRootLegalActions,
    decisionPointIdentity: decisionPoint
  });

  return { binding, cellBindings: envelopeCells, orderedCandidateExecutionIdentitySha256s: ordered };
}

function validateReceiptForCell(receipt, cell, decisionPoint, candidateIndex, expectedBindingHash, label) {
  if (!R824.isSimulatorCreatedContinuationReceipt(receipt)) {
    fail('WPR_CONTINUATION_MATRIX_RECEIPT_NOT_ISSUER_BRANDED',
      label + ' is not the exact same-process R824 v3 receipt object');
  }
  const rootCandidate = ownData(receipt, 'rootCandidate', label + '.receipt');
  const verifiedAction = ownData(rootCandidate, 'verifiedRootAction', label + '.receipt.rootCandidate');
  if (!isRecord(verifiedAction)) {
    fail('WPR_CONTINUATION_MATRIX_RECEIPT_ROOT_ACTION_INVALID',
      label + ' does not retain its original verified root action');
  }
  const executionKey = Runner.counterfactualActionExecutionKey(verifiedAction);
  if (ownData(rootCandidate, 'executionKey', label + '.receipt.rootCandidate') !== executionKey) {
    fail('WPR_CONTINUATION_MATRIX_RECEIPT_ROOT_ACTION_INVALID',
      label + ' root action does not match its canonical R173 execution identity');
  }
  const candidateExecutionIdentity = LiveHypothesis.candidateExecutionIdentity(verifiedAction);
  const candidateHandle = 'candidate:' + String(candidateIndex);
  const identityDigest = Runner.hashJson({
    schema: R824_EXECUTION_IDENTITY_SCHEMA,
    executionKey
  });
  if (identityDigest !== expectedBindingHash) {
    fail('WPR_CONTINUATION_MATRIX_RECEIPT_CANDIDATE_BINDING_MISMATCH',
      label + ' receipt root action does not occupy its bound R824 candidate-set position');
  }
  const receiptRootSet = ownData(receipt, 'rootCandidateSetIdentity', label + '.receipt');
  if (!isRecord(receiptRootSet)
      || ownData(receiptRootSet, 'candidateSetSha256', label + '.receipt.rootCandidateSetIdentity')
        !== ownData(decisionPoint, 'candidateSetSha256', label + '.decisionPointIdentity')
      || ownData(receiptRootSet, 'candidateCount', label + '.receipt.rootCandidateSetIdentity')
        !== ownData(decisionPoint, 'candidateCount', label + '.decisionPointIdentity')) {
    fail('WPR_CONTINUATION_MATRIX_RECEIPT_CANDIDATE_SET_MISMATCH',
      label + ' receipt candidate-set identity differs from the enclosing decision point');
  }
  const policy = policyIdentity(
    ownData(cell, 'opponentPolicyIdentity', label + '.cell'),
    label + '.cell.opponentPolicyIdentity'
  );
  const worldId = text(ownData(cell, 'worldId', label + '.cell'), label + '.cell.worldId');
  const worldStateSha256 = digest(
    ownData(cell, 'worldStateSha256', label + '.cell'), label + '.cell.worldStateSha256'
  );
  const knownnessSha256 = validDigestOrNull(
    ownData(cell, 'knownnessSha256', label + '.cell'), label + '.cell.knownnessSha256'
  );
  const expected = {
    candidateHandle,
    rootActionExecutionKey: executionKey,
    rootCandidateSetIdentity: receiptRootSet,
    sourceWorldId: worldId,
    sourceWorldStateSha256: worldStateSha256,
    knownnessSha256,
    rootDecisionPointIdentity: decisionPoint,
    rootDecisionPointSha256: Runner.hashJson(decisionPoint),
    opponentPolicyIdentity: policy,
    featureCutoff: CONTINUATION_CUTOFF,
    postDecisionOutcomeIncluded: false
  };
  const validated = R824.validateSimulatorCreatedContinuationReceipt(receipt, expected);
  if (validated !== receipt) {
    fail('WPR_CONTINUATION_MATRIX_RECEIPT_IDENTITY_INVALID',
      label + ' validation did not preserve exact receipt object identity');
  }
  const sourceWorld = ownData(receipt, 'sourceWorldIdentity', label + '.receipt');
  const evidenceClass = ownData(sourceWorld, 'evidenceClass', label + '.receipt.sourceWorldIdentity');
  const evidenceRef = ownData(sourceWorld, 'evidenceRef', label + '.receipt.sourceWorldIdentity');
  const evidenceSha256 = ownData(sourceWorld, 'evidenceSha256', label + '.receipt.sourceWorldIdentity');
  const sourceEvidenceEligible = ownData(receipt, 'syntheticOnly', label + '.receipt') === false
    && evidenceClass !== 'simulator_assumption'
    && typeof evidenceRef === 'string' && Boolean(evidenceRef.trim())
    && typeof evidenceSha256 === 'string' && /^[a-f0-9]{64}$/i.test(evidenceSha256);
  return Object.freeze({
    sourceEvidenceEligible,
    receipt,
    candidateHandle,
    executionKey,
    candidateExecutionIdentity,
    policy,
    policyKey: policyKey(policy),
    worldId,
    worldStateSha256,
    knownnessSha256,
    receiptSha256: digest(ownData(receipt, 'receiptSha256', label + '.receipt'), label + '.receipt.receiptSha256'),
    continuationCursor: ownData(ownData(receipt, 'continuation', label + '.receipt'),
      'cursor', label + '.receipt.continuation')
  });
}

function validateModelBundles(modelBundles, expectedPolicyKeys) {
  const bundles = ownArray(modelBundles, 'modelBundles', 256);
  const bundleByPolicy = new Map();
  const prepared = [];
  let commonLineage = null;
  const registered = SelfPlay.resolveRegisteredCandidateContinuationFeatureProvider();
  if (!registered
      || registered.provider !== ContinuationFeatures.buildCandidateContinuationFeatures
      || registered.schema !== ContinuationFeatures.FEATURE_SCHEMA) {
    fail('WPR_CONTINUATION_MATRIX_FEATURE_PROVIDER_UNAVAILABLE',
      'the statically registered R419 feature provider is unavailable or changed');
  }
  const featureProviderIdentity = ContinuationFeatures.createCandidateContinuationFeatureProviderIdentity({
    sourceSha256: registered.sourceSha256
  });
  const featureProviderIdentitySha256 = Learning.digest(featureProviderIdentity);
  for (let index = 0; index < bundles.length; index += 1) {
    const label = 'modelBundles[' + index + ']';
    exactKeys(bundles[index], ['model', 'calibration'], label);
    const model = WprInference.immutableSnapshot(ownData(bundles[index], 'model', label));
    const calibration = WprInference.immutableSnapshot(ownData(bundles[index], 'calibration', label));
    const policy = policyIdentity(
      ownData(model, 'opponentPolicyIdentity', label + '.model'),
      label + '.model.opponentPolicyIdentity'
    );
    const key = policyKey(policy);
    if (bundleByPolicy.has(key)) {
      fail('WPR_CONTINUATION_MATRIX_MODEL_BUNDLE_DUPLICATE',
        'more than one calibrated R419 model bundle was supplied for an opponent policy');
    }
    const lineage = {
      continuationPolicyIdentity: ownData(model, 'policyIdentity', label + '.model'),
      simulatorIdentity: ownData(model, 'simulatorIdentity', label + '.model'),
      simulatorIdentitySha256: ownData(model, 'simulatorIdentitySha256', label + '.model'),
      rolloutConfigurationSha256: ownData(model, 'rolloutConfigurationSha256', label + '.model'),
      featureProviderIdentity: ownData(model, 'featureProviderIdentity', label + '.model'),
      featureProviderIdentitySha256: ownData(model, 'featureProviderIdentitySha256', label + '.model'),
      utilityEvaluatorIdentity: ownData(model, 'utilityEvaluatorIdentity', label + '.model')
    };
    digest(lineage.simulatorIdentitySha256, label + '.model.simulatorIdentitySha256');
    digest(lineage.rolloutConfigurationSha256, label + '.model.rolloutConfigurationSha256');
    digest(lineage.featureProviderIdentitySha256, label + '.model.featureProviderIdentitySha256');
    if (!sameHash(lineage.featureProviderIdentity, featureProviderIdentity)
        || lineage.featureProviderIdentitySha256 !== featureProviderIdentitySha256) {
      fail('WPR_CONTINUATION_MATRIX_MODEL_FEATURE_PROVIDER_MISMATCH',
        label + ' model does not bind the statically registered R419 feature provider');
    }
    const lineageKey = Runner.hashJson(lineage);
    if (commonLineage !== null && commonLineage !== lineageKey) {
      fail('WPR_CONTINUATION_MATRIX_MODEL_LINEAGE_MISMATCH',
        'model bundles disagree on continuation policy, simulator, rollout, utility or feature-provider lineage');
    }
    commonLineage = lineageKey;
    bundleByPolicy.set(key, { model, calibration, policy });
    prepared.push({ key, model, calibration, policy });
  }
  const expected = new Set(expectedPolicyKeys);
  if (bundleByPolicy.size !== expected.size
      || [...expected].some(key => !bundleByPolicy.has(key))
      || [...bundleByPolicy.keys()].some(key => !expected.has(key))) {
    fail('WPR_CONTINUATION_MATRIX_MODEL_BUNDLE_SET_MISMATCH',
      'model bundles must match the exact distinct opponent-policy identities in the R824 receipt grid');
  }
  if (prepared.length === 0) {
    fail('WPR_CONTINUATION_MATRIX_MODEL_BUNDLE_SET_MISMATCH',
      'at least one calibrated R419 opponent-policy bundle is required');
  }
  for (const bundle of prepared) {
    ContinuationModel.validateCandidateContinuationWprModel(bundle.model);
    ContinuationModel.validateCandidateContinuationWprCalibration(bundle.calibration, bundle.model);
    const evaluator = ContinuationModel.createCandidateContinuationWprEvaluator({
      model: bundle.model,
      calibration: bundle.calibration,
      featureProvider: registered.provider,
      featureProviderIdentity,
      featureProviderIdentitySha256
    });
    bundleByPolicy.set(bundle.key, { ...bundle, evaluator });
  }
  return bundleByPolicy;
}

function evaluateCandidateContinuationForecastMatrix(input = {}) {
  exactKeys(input, ['r824Result', 'modelBundles'], 'input');
  const result = ownData(input, 'r824Result', 'input');
  if (!isRecord(result)
      || ownData(result, 'schema', 'r824Result') !== R824Consumer.RESULT_SCHEMA) {
    fail('WPR_CONTINUATION_MATRIX_R824_SCHEMA_UNSUPPORTED',
      'input must be the maintained R824 mechanics × actor-state × opponent-policy consumer result');
  }
  if (ownData(result, 'probabilitiesAssigned', 'r824Result') !== false
      || ownData(result, 'liveSubmissionAuthorized', 'r824Result') !== false) {
    fail('WPR_CONTINUATION_MATRIX_R824_QUALIFICATION_INVALID',
      'R824 input must retain its conditional probability-free and non-submitting qualification');
  }
  const actorId = text(ownData(result, 'actorId', 'r824Result'), 'r824Result.actorId');
  const ranking = ownData(result, 'ranking', 'r824Result');
  const rankedCandidates = ownArray(
    ownData(ranking, 'rankedCandidates', 'r824Result.ranking'),
    'r824Result.ranking.rankedCandidates', 4096
  );
  const candidateByExecutionIdentity = new Map();
  const candidateRowCounts = new Map();
  for (let index = 0; index < rankedCandidates.length; index += 1) {
    const candidate = rankedCandidates[index];
    const label = 'r824Result.ranking.rankedCandidates[' + index + ']';
    const handle = text(ownData(candidate, 'candidateHandle', label), label + '.candidateHandle');
    const executionIdentity = text(ownData(candidate, 'executionKey', label), label + '.executionKey');
    if (candidateByExecutionIdentity.has(executionIdentity)) {
      fail('WPR_CONTINUATION_MATRIX_CANDIDATE_UNION_INVALID',
        'R824 ranked candidate union contains duplicate canonical execution identities');
    }
    candidateByExecutionIdentity.set(executionIdentity, handle);
    candidateRowCounts.set(executionIdentity, 0);
  }

  const evaluations = ownArray(
    ownData(result, 'worldPolicyEvaluations', 'r824Result'),
    'r824Result.worldPolicyEvaluations', 256
  );
  if (evaluations.length === 0) {
    return withheldResult(['empty_r824_world_policy_evaluations'], 0, [], 0, []);
  }
  const validatedReceipts = [];
  const expectedPolicyKeys = new Set();
  const expectedByCandidate = new Map();
  const scenarioRows = [];
  const scenarioDispositions = [];
  const reasons = [];
  let expectedForecastCount = 0;
  let authenticatedReceiptCount = 0;
  let gridComplete = true;

  for (let scenarioIndex = 0; scenarioIndex < evaluations.length; scenarioIndex += 1) {
    const diagnostic = evaluations[scenarioIndex];
    const label = 'r824Result.worldPolicyEvaluations[' + scenarioIndex + ']';
    const scenarioId = text(ownData(diagnostic, 'scenarioId', label), label + '.scenarioId');
    const recommendationDisposition = ownData(diagnostic, 'status', label, true);
    const decisionPoint = ownData(diagnostic, 'decisionPointIdentity', label);
    const candidateCount = validateDecisionPoint(decisionPoint, actorId, label + '.decisionPointIdentity');
    const matrix = ownData(diagnostic, 'matrix', label, true);
    const recommendationWithheldReasonCode = isRecord(matrix)
      ? ownData(matrix, 'recommendationWithheldReasonCode', label + '.matrix', true)
      : undefined;
    const scenarioDisposition = {
      mechanicsScenarioId: scenarioId,
      r824RecommendationDisposition: typeof recommendationDisposition === 'string'
        ? recommendationDisposition : null,
      r824RecommendationDispositionKnown: typeof recommendationDisposition === 'string'
        && Boolean(recommendationDisposition.trim()),
      r824RecommendationWithheldReasonCode: typeof recommendationWithheldReasonCode === 'string'
        ? recommendationWithheldReasonCode : null,
      r824RecommendationWithheldReasonCodeKnown: typeof recommendationWithheldReasonCode === 'string'
        && Boolean(recommendationWithheldReasonCode.trim()),
      matrixGridStatus: 'not_available',
      bindingEnvelopeStatus: 'not_checked',
      receiptValidationStatus: 'not_checked',
      expectedCellCount: null,
      completedCellCount: null,
      expectedForecastCount: 0,
      authenticatedReceiptCount: 0
    };
    scenarioDispositions.push(scenarioDisposition);
    if (!isRecord(matrix)) {
      gridComplete = false;
      scenarioDisposition.matrixGridStatus = 'missing_matrix';
      scenarioDisposition.receiptValidationStatus = 'unavailable';
      reasons.push('missing_r824_matrix');
      continue;
    }
    const expectedCellCount = ownData(matrix, 'expectedCellCount', label + '.matrix', true);
    if (Number.isSafeInteger(expectedCellCount) && expectedCellCount > 0) {
      expectedForecastCount += candidateCount * expectedCellCount;
      scenarioDisposition.expectedCellCount = expectedCellCount;
      scenarioDisposition.expectedForecastCount = candidateCount * expectedCellCount;
    }
    const completedCellCount = ownData(matrix, 'completedCellCount', label + '.matrix');
    scenarioDisposition.completedCellCount =
      Number.isSafeInteger(completedCellCount) && completedCellCount >= 0
        ? completedCellCount : null;
    if (!Number.isSafeInteger(expectedCellCount) || expectedCellCount < 1
        || ownData(matrix, 'gridComplete', label + '.matrix') !== true
        || ownData(matrix, 'receiptGridComplete', label + '.matrix') !== true
        || completedCellCount !== expectedCellCount) {
      gridComplete = false;
      scenarioDisposition.matrixGridStatus = 'incomplete_declared_grid_or_receipt_coverage';
      scenarioDisposition.receiptValidationStatus = 'incomplete_declared_coverage';
      reasons.push('incomplete_r824_grid');
      continue;
    }
    const cells = ownArray(ownData(matrix, 'cells', label + '.matrix'),
      label + '.matrix.cells', 256);
    if (cells.length !== expectedCellCount) {
      gridComplete = false;
      scenarioDisposition.matrixGridStatus = 'incomplete_declared_grid';
      scenarioDisposition.receiptValidationStatus = 'incomplete_declared_coverage';
      reasons.push('incomplete_r824_grid');
      continue;
    }
    const receiptCoverage = ownData(matrix, 'continuationReceiptCoverage', label + '.matrix');
    const expectedReceiptCount = expectedCellCount * candidateCount;
    if (!isRecord(receiptCoverage)
        || ownData(receiptCoverage, 'complete', label + '.matrix.continuationReceiptCoverage') !== true
        || ownData(receiptCoverage, 'expectedReceiptCount', label + '.matrix.continuationReceiptCoverage') !== expectedReceiptCount
        || ownData(receiptCoverage, 'issuedReceiptCount', label + '.matrix.continuationReceiptCoverage') !== expectedReceiptCount
        || ownData(receiptCoverage, 'unavailableReceiptCount', label + '.matrix.continuationReceiptCoverage') !== 0
        || ownData(receiptCoverage, 'omittedCellReceiptCount', label + '.matrix.continuationReceiptCoverage') !== 0
        || ownData(receiptCoverage, 'notScheduledReceiptCount', label + '.matrix.continuationReceiptCoverage') !== 0) {
      gridComplete = false;
      scenarioDisposition.matrixGridStatus = 'incomplete_declared_receipt_coverage';
      scenarioDisposition.receiptValidationStatus = 'incomplete_declared_coverage';
      reasons.push('incomplete_r824_receipt_coverage');
      continue;
    }
    const bindingEnvelope = ownData(diagnostic, 'candidateSetBindingReceipt', label);
    let envelope;
    try {
      envelope = validateBindingEnvelope(
        bindingEnvelope, decisionPoint, matrix, candidateCount, label + '.candidateSetBindingReceipt'
      );
    } catch (error) {
      gridComplete = false;
      scenarioDisposition.matrixGridStatus = 'invalid_candidate_binding_envelope';
      scenarioDisposition.bindingEnvelopeStatus = 'withheld_invalid';
      scenarioDisposition.receiptValidationStatus = 'not_started';
      reasons.push(error.code || 'invalid_r824_candidate_binding');
      continue;
    }
    scenarioDisposition.bindingEnvelopeStatus = 'validated';
    const worldIdentityById = new Map();
    const worldIds = new Set();
    const seenCells = new Set();
    const scenarioReceiptRows = [];
    for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
      const cell = cells[cellIndex];
      const cellLabel = label + '.matrix.cells[' + cellIndex + ']';
      const worldId = text(ownData(cell, 'worldId', cellLabel), cellLabel + '.worldId');
      const worldStateSha256 = digest(
        ownData(cell, 'worldStateSha256', cellLabel), cellLabel + '.worldStateSha256'
      );
      const knownnessSha256 = validDigestOrNull(
        ownData(cell, 'knownnessSha256', cellLabel), cellLabel + '.knownnessSha256'
      );
      const policy = policyIdentity(
        ownData(cell, 'opponentPolicyIdentity', cellLabel),
        cellLabel + '.opponentPolicyIdentity'
      );
      const key = JSON.stringify([worldId, policyKey(policy)]);
      if (seenCells.has(key)) {
        gridComplete = false;
        reasons.push('duplicate_r824_world_policy_cell');
        continue;
      }
      seenCells.add(key);
      worldIds.add(worldId);
      const stateIdentity = JSON.stringify([worldStateSha256, knownnessSha256]);
      if (worldIdentityById.has(worldId) && worldIdentityById.get(worldId) !== stateIdentity) {
        gridComplete = false;
        reasons.push('inconsistent_r824_world_knownness_identity');
        continue;
      }
      worldIdentityById.set(worldId, stateIdentity);
      expectedPolicyKeys.add(policyKey(policy));
      const rows = ownArray(ownData(cell, 'candidateOutcomes', cellLabel),
        cellLabel + '.candidateOutcomes', 256);
      if (rows.length !== candidateCount) {
        gridComplete = false;
        reasons.push('incomplete_r824_candidate_rows');
        continue;
      }
      for (let candidateIndex = 0; candidateIndex < rows.length; candidateIndex += 1) {
        const row = rows[candidateIndex];
        const rowLabel = cellLabel + '.candidateOutcomes[' + candidateIndex + ']';
        if (ownData(row, 'candidateIndex', rowLabel) !== candidateIndex
            || ownData(row, 'candidateHandle', rowLabel) !== 'candidate:' + String(candidateIndex)
            || ownData(row, 'receiptAvailable', rowLabel) !== true
            || ownData(row, 'continuationReceiptStatus', rowLabel) !== 'issued') {
          gridComplete = false;
          reasons.push('incomplete_r824_candidate_receipt_rows');
          continue;
        }
        const receipt = ownData(row, 'continuationReceipt', rowLabel);
        const bindingCell = envelope.cellBindings[cellIndex];
        const bindingRow = ownArray(ownData(bindingCell, 'candidateRows',
          'candidateSetBindingReceipt.cells[' + cellIndex + ']'),
          'candidateSetBindingReceipt.cells[' + cellIndex + '].candidateRows', 256)[candidateIndex];
        let validated;
        try {
          validated = validateReceiptForCell(
            receipt, cell, decisionPoint, candidateIndex,
            envelope.orderedCandidateExecutionIdentitySha256s[candidateIndex], rowLabel
          );
        } catch (error) {
          gridComplete = false;
          reasons.push(error.code || 'invalid_r824_continuation_receipt');
          continue;
        }
        if (validated.policyKey !== policyKey(policy)
            || bindingRow.candidateHandle !== validated.candidateHandle) {
          gridComplete = false;
          reasons.push('r824_receipt_policy_or_candidate_binding_mismatch');
          continue;
        }
        const unionHandle = candidateByExecutionIdentity.get(validated.candidateExecutionIdentity);
        if (typeof unionHandle !== 'string') {
          gridComplete = false;
          reasons.push('r824_candidate_missing_from_cross_world_union');
          continue;
        }
        if (!validated.sourceEvidenceEligible) {
          reasons.push('synthetic_or_unbound_source_world_evidence');
        }
        scenarioReceiptRows.push({
          scenarioId,
          r824RecommendationDisposition: scenarioDisposition.r824RecommendationDisposition,
          r824RecommendationDispositionKnown: scenarioDisposition.r824RecommendationDispositionKnown,
          r824RecommendationWithheldReasonCode: scenarioDisposition.r824RecommendationWithheldReasonCode,
          r824RecommendationWithheldReasonCodeKnown:
            scenarioDisposition.r824RecommendationWithheldReasonCodeKnown,
          decisionPoint,
          candidateCount,
          candidateHandle: validated.candidateHandle,
          unionCandidateHandle: unionHandle,
          candidateExecutionIdentity: validated.candidateExecutionIdentity,
          cell,
          receipt: validated.receipt,
          policy: validated.policy,
          policyKey: validated.policyKey,
          worldId: validated.worldId,
          worldStateSha256: validated.worldStateSha256,
          knownnessSha256: validated.knownnessSha256,
          receiptSha256: validated.receiptSha256,
          continuationCursor: validated.continuationCursor
        });
        candidateRowCounts.set(validated.candidateExecutionIdentity,
          (candidateRowCounts.get(validated.candidateExecutionIdentity) || 0) + 1);
        authenticatedReceiptCount += 1;
      }
    }
    if (expectedPolicyKeys.size < 2 || worldIds.size < 2
        || seenCells.size !== worldIds.size * expectedPolicyKeys.size) {
      gridComplete = false;
      scenarioDisposition.matrixGridStatus = 'incomplete_world_policy_cartesian_grid';
      reasons.push('incomplete_r824_world_policy_cartesian_grid');
    }
    for (const worldId of worldIds) {
      for (const policyKeyValue of expectedPolicyKeys) {
        if (!seenCells.has(JSON.stringify([worldId, policyKeyValue]))) {
          gridComplete = false;
          scenarioDisposition.matrixGridStatus = 'incomplete_world_policy_cartesian_grid';
          reasons.push('incomplete_r824_world_policy_cartesian_grid');
        }
      }
    }
    if (scenarioDisposition.matrixGridStatus === 'not_available') {
      scenarioDisposition.matrixGridStatus = 'complete_declared_grid';
    }
    scenarioDisposition.receiptValidationStatus =
      scenarioReceiptRows.length === expectedReceiptCount
        ? 'complete_for_declared_grid' : 'incomplete_or_invalid_receipts';
    scenarioDisposition.authenticatedReceiptCount = scenarioReceiptRows.length;
    scenarioRows.push(...scenarioReceiptRows);
    validatedReceipts.push(...scenarioReceiptRows);
  }

  const candidateRows = [...candidateByExecutionIdentity.entries()].map(([executionIdentity, handle]) => ({
    candidateHandle: handle,
    executionIdentity,
    expectedForecastCount: gridComplete
      ? (candidateRowCounts.get(executionIdentity) || 0) : null
  }));

  if (!gridComplete) {
    return withheldResult(reasons.length ? reasons : ['incomplete_r824_grid'],
      expectedForecastCount, candidateRows, authenticatedReceiptCount, scenarioDispositions);
  }
  if (validatedReceipts.length !== expectedForecastCount) {
    return withheldResult(['r824_forecast_row_count_mismatch'],
      expectedForecastCount, candidateRows, authenticatedReceiptCount, scenarioDispositions);
  }
  if (validatedReceipts.some(row => !row.sourceEvidenceEligible)) {
    reasons.push('synthetic_or_unbound_source_world_evidence');
  }

  let bundleByPolicy;
  try {
    bundleByPolicy = validateModelBundles(
      ownData(input, 'modelBundles', 'input'), [...expectedPolicyKeys]
    );
  } catch (error) {
    reasons.push(error.code || 'invalid_model_bundle_set');
    return withheldResult(reasons, expectedForecastCount, candidateRows, authenticatedReceiptCount, scenarioDispositions);
  }
  if (reasons.length) {
    return withheldResult(reasons, expectedForecastCount, candidateRows, authenticatedReceiptCount, scenarioDispositions);
  }

  const forecasts = [];
  const rangesByCandidatePolicy = new Map();
  try {
    for (const row of validatedReceipts) {
      const bundle = bundleByPolicy.get(row.policyKey);
      if (!bundle) {
        fail('WPR_CONTINUATION_MATRIX_MODEL_BUNDLE_SET_MISMATCH',
          'a receipt policy has no exact calibrated model bundle');
      }
      const expectedBindings = {
        candidateHandle: row.candidateHandle,
        rootActionExecutionKey: ownData(ownData(row.receipt, 'rootCandidate', 'receipt'),
          'executionKey', 'receipt.rootCandidate'),
        sourceWorldId: row.worldId,
        sourceWorldStateSha256: row.worldStateSha256,
        knownnessSha256: row.knownnessSha256,
        rootDecisionPointIdentity: row.decisionPoint,
        opponentPolicyIdentity: row.policy,
        featureCutoff: CONTINUATION_CUTOFF,
        postDecisionOutcomeIncluded: false
      };
      const forecast = bundle.evaluator({
        receipt: row.receipt,
        expectedBindings
      });
      const forecastRow = Object.freeze({
        schema: RESULT_SCHEMA,
        mechanicsScenarioId: row.scenarioId,
        r824RecommendationDisposition: row.r824RecommendationDisposition,
        r824RecommendationDispositionKnown: row.r824RecommendationDispositionKnown,
        r824RecommendationWithheldReasonCode: row.r824RecommendationWithheldReasonCode,
        r824RecommendationWithheldReasonCodeKnown: row.r824RecommendationWithheldReasonCodeKnown,
        worldId: row.worldId,
        worldStateSha256: row.worldStateSha256,
        knownnessSha256: row.knownnessSha256,
        opponentPolicyIdentity: row.policy,
        candidateHandle: row.candidateHandle,
        unionCandidateHandle: row.unionCandidateHandle,
        candidateExecutionIdentity: row.candidateExecutionIdentity,
        receiptSha256: row.receiptSha256,
        continuationCursor: row.continuationCursor,
        probability: forecast.probability,
        rawProbability: forecast.rawProbability,
        forecast
      });
      forecasts.push(forecastRow);
      const rangeKey = JSON.stringify([row.candidateExecutionIdentity, row.policyKey]);
      const values = rangesByCandidatePolicy.get(rangeKey) || [];
      values.push(forecast.probability);
      rangesByCandidatePolicy.set(rangeKey, values);
    }
  } catch (error) {
    return withheldResult([error.code || 'candidate_continuation_evaluator_rejected_receipt'],
      expectedForecastCount, candidateRows, authenticatedReceiptCount, scenarioDispositions);
  }

  const completedByCandidate = new Map();
  for (const row of forecasts) {
    completedByCandidate.set(row.candidateExecutionIdentity,
      (completedByCandidate.get(row.candidateExecutionIdentity) || 0) + 1);
  }
  const outputCandidates = candidateRows.map(row => {
    const policyRanges = [];
    for (const [key, values] of rangesByCandidatePolicy) {
      const parsed = JSON.parse(key);
      if (parsed[0] !== row.executionIdentity || values.length === 0) continue;
      const policy = validatedReceipts.find(receiptRow =>
        receiptRow.candidateExecutionIdentity === parsed[0] && receiptRow.policyKey === parsed[1]).policy;
      policyRanges.push(Object.freeze({
        opponentPolicyIdentity: policy,
        coveredCellCount: values.length,
        minimumProbability: Math.min(...values),
        maximumProbability: Math.max(...values)
      }));
    }
    const completed = completedByCandidate.get(row.executionIdentity) || 0;
    return Object.freeze({
      candidateHandle: row.candidateHandle,
      executionIdentity: row.executionIdentity,
      expectedForecastCount: row.expectedForecastCount,
      completedForecastCount: completed,
      withheldForecastCount: Math.max(0, row.expectedForecastCount - completed),
      policyRanges: Object.freeze(policyRanges)
    });
  });
  return Object.freeze({
    schema: RESULT_SCHEMA,
    status: 'complete_conditional_forecast_matrix',
    reasonCodes: Object.freeze([]),
    forecasts: Object.freeze(forecasts),
    scenarioDispositions: Object.freeze(scenarioDispositions.map(row => Object.freeze({ ...row }))),
    candidateRows: Object.freeze(outputCandidates),
    coverage: Object.freeze({
      expectedForecastCount,
      completedForecastCount: forecasts.length,
      withheldForecastCount: Math.max(0, expectedForecastCount - forecasts.length),
      authenticatedReceiptCount
    }),
    probabilitiesAssigned: false,
    scenarioLikelihoodsAssigned: false,
    decisionInfluenceAuthorized: false,
    liveSubmissionAuthorized: false,
    qualification: 'development_calibration_only_not_qualified'
  });
}

module.exports = Object.freeze({
  RESULT_SCHEMA,
  evaluateCandidateContinuationForecastMatrix
});
