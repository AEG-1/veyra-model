'use strict';

// Node-only downstream matrix consumer. The exact R824 module instance owns
// same-process WeakMap receipt brands; never clone or reconstruct a receipt.
const R824MechanicsConsumer = __require('src/strategy/strategic_mechanics_r824_continuation_consumer.js');
const R824 = __require('src/strategy/opponent_policy_ensemble.js');
const R173 = __require('src/strategy/strategic_counterfactual_runner.js');
const LiveHypothesis = __require('src/strategy/live_hypothesis_decision.js');
const ContinuationModel = __require('training/wpr/candidate_continuation_wpr_model.js');
const ContinuationFeatures = __require('src/strategy/candidate_continuation_feature_provider.js');
const SelfPlay = __require('training/pipeline/engine_selfplay_runner.js');
const EngineSimulatorIdentity = __require('src/strategy/engine_simulator_identity.js');
const { sha256Hex, stable } = __require('src/core/sha256.js');

const RESULT_SCHEMA = 'veyra.wpr.r824_candidate_continuation_forecast_matrix.r419.v1';
const DECISION_POINT_SCHEMA = 'veyra.strategic_move.decision_point_identity.r558.v1';

function fail(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function isRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  let prototype;
  try {
    prototype = Object.getPrototypeOf(value);
  } catch (_reflectionError) {
    return false;
  }
  return prototype === Object.prototype || prototype === null;
}

function ownData(value, key, label, { required = true } = {}) {
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) {
    if (!required) return undefined;
    fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be an own-data record');
  }
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(value, key);
  } catch (_reflectionError) {
    fail('WPR_R824_FORECAST_INPUT_UNINSPECTABLE', label + '.' + key + ' could not be inspected');
  }
  if (!descriptor) {
    if (!required) return undefined;
    fail('WPR_R824_FORECAST_INPUT_INVALID', label + '.' + key + ' is missing');
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('WPR_R824_FORECAST_INPUT_INVALID', label + '.' + key + ' must be an own data property');
  }
  return descriptor.value;
}

function exactRecord(value, keys, label) {
  if (!isRecord(value)) fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be a plain data record');
  let ownKeys;
  try {
    ownKeys = Reflect.ownKeys(value);
  } catch (_reflectionError) {
    fail('WPR_R824_FORECAST_INPUT_UNINSPECTABLE', label + ' keys could not be inspected');
  }
  if (ownKeys.length !== keys.length
      || ownKeys.some(key => typeof key !== 'string' || !keys.includes(key))) {
    fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' has missing or unsupported fields');
  }
  for (const key of keys) ownData(value, key, label);
  return value;
}

function denseArray(value, label, { allowEmpty = true, maximum = 10000 } = {}) {
  if (!Array.isArray(value)) fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be an array');
  let lengthDescriptor;
  let prototype;
  try {
    lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
    prototype = Object.getPrototypeOf(value);
  } catch (_reflectionError) {
    fail('WPR_R824_FORECAST_INPUT_UNINSPECTABLE', label + ' array descriptors could not be inspected');
  }
  if (prototype !== Array.prototype
      || !lengthDescriptor
      || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
      || !Number.isSafeInteger(lengthDescriptor.value)
      || lengthDescriptor.value < (allowEmpty ? 0 : 1)
      || lengthDescriptor.value > maximum) {
    fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be a bounded native array');
  }
  const values = new Array(lengthDescriptor.value);
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    } catch (_reflectionError) {
      fail('WPR_R824_FORECAST_INPUT_UNINSPECTABLE', label + '[' + index + '] could not be inspected');
    }
    if (!descriptor
        || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || descriptor.enumerable !== true) {
      fail('WPR_R824_FORECAST_INPUT_INVALID', label + ' must be dense own-data');
    }
    values[index] = descriptor.value;
  }
  return values;
}

function digest(value) {
  return sha256Hex(stable(value));
}

function normalizeIdentity(value, label) {
  const id = ownData(value, 'id', label);
  const version = ownData(value, 'version', label);
  const configSha256 = ownData(value, 'configSha256', label);
  if (typeof id !== 'string' || !id.trim()
      || typeof version !== 'string' || !version.trim()
      || typeof configSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(configSha256)) {
    fail('WPR_R824_FORECAST_IDENTITY_INVALID', label + ' must bind id, version and configSha256');
  }
  return Object.freeze({ id, version, configSha256: configSha256.toLowerCase() });
}

function identityKey(identity) {
  return JSON.stringify([identity.id, identity.version, identity.configSha256.toLowerCase()]);
}

function normalizeDecisionPoint(value, actorId, label) {
  const schema = ownData(value, 'schema', label);
  const pointActorId = ownData(value, 'actorId', label);
  const side = ownData(value, 'side', label);
  const cursor = ownData(value, 'decisionCursor', label);
  const rootStateSha256 = ownData(value, 'rootStateSha256', label);
  const candidateSetSha256 = ownData(value, 'candidateSetSha256', label);
  const candidateCount = ownData(value, 'candidateCount', label);
  if (schema !== DECISION_POINT_SCHEMA
      || pointActorId !== actorId
      || (side !== 'ally' && side !== 'enemy')
      || !isRecord(cursor)
      || !Number.isSafeInteger(ownData(cursor, 'turnNo', label + '.decisionCursor'))
      || ownData(cursor, 'turnNo', label + '.decisionCursor') < 0
      || !Number.isSafeInteger(ownData(cursor, 'actionIndex', label + '.decisionCursor'))
      || ownData(cursor, 'actionIndex', label + '.decisionCursor') < 0
      || !Number.isSafeInteger(ownData(cursor, 'eventOrder', label + '.decisionCursor'))
      || ownData(cursor, 'eventOrder', label + '.decisionCursor') < 0
      || typeof rootStateSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(rootStateSha256)
      || typeof candidateSetSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(candidateSetSha256)
      || !Number.isSafeInteger(candidateCount) || candidateCount < 1 || candidateCount > 256) {
    fail('WPR_R824_FORECAST_DECISION_POINT_INVALID',
      label + ' must bind the exact controlled actor, cursor, root state and candidate set');
  }
  return Object.freeze({
    schema,
    actorId: pointActorId,
    side,
    decisionCursor: Object.freeze({
      turnNo: ownData(cursor, 'turnNo', label + '.decisionCursor'),
      actionIndex: ownData(cursor, 'actionIndex', label + '.decisionCursor'),
      eventOrder: ownData(cursor, 'eventOrder', label + '.decisionCursor')
    }),
    rootStateSha256: rootStateSha256.toLowerCase(),
    candidateSetSha256: candidateSetSha256.toLowerCase(),
    candidateCount
  });
}

function sameDecisionPoint(left, right, actorId, label) {
  const a = normalizeDecisionPoint(left, actorId, label + '.enclosing');
  const b = normalizeDecisionPoint(right, actorId, label + '.receipt');
  return digest(a) === digest(b);
}

function normalizePolicy(value, label) {
  return normalizeIdentity(value, label);
}

function sourceReceiptWorldCheck(receipt, cell, label) {
  const world = ownData(receipt, 'sourceWorldIdentity', label);
  if (!isRecord(world)) fail('WPR_R824_FORECAST_SOURCE_WORLD_INVALID', label + '.sourceWorldIdentity is invalid');
  const worldId = ownData(cell, 'worldId', label + '.cell');
  const worldStateSha256 = ownData(cell, 'worldStateSha256', label + '.cell');
  const knownnessSha256 = ownData(cell, 'knownnessSha256', label + '.cell');
  if (ownData(world, 'worldId', label + '.sourceWorldIdentity') !== worldId
      || ownData(world, 'worldStateSha256', label + '.sourceWorldIdentity') !== worldStateSha256
      || ownData(world, 'knownnessSha256', label + '.sourceWorldIdentity') !== knownnessSha256) {
    fail('WPR_R824_FORECAST_SOURCE_WORLD_MISMATCH',
      label + ' receipt is bound to a different source world or knownness state');
  }
  return world;
}

function normalizeMatrix(result, unionByExecutionKey) {
  const actorId = ownData(result, 'actorId', 'r824Result');
  const ranking = ownData(result, 'ranking', 'r824Result');
  if (!isRecord(ranking)) fail('WPR_R824_FORECAST_RANKING_INVALID', 'r824Result.ranking is invalid');
  const worldCount = ownData(ranking, 'worldCount', 'r824Result.ranking');
  const rankedCandidates = denseArray(
    ownData(ranking, 'rankedCandidates', 'r824Result.ranking'),
    'r824Result.ranking.rankedCandidates',
    { allowEmpty: false, maximum: 512 }
  );
  if (!Number.isSafeInteger(worldCount) || worldCount < 1 || worldCount > 256) {
    fail('WPR_R824_FORECAST_RANKING_INVALID', 'R824 ranking worldCount is invalid');
  }
  const candidateByExecutionKey = new Map();
  for (let index = 0; index < rankedCandidates.length; index += 1) {
    const candidate = rankedCandidates[index];
    if (!isRecord(candidate)) fail('WPR_R824_FORECAST_CANDIDATE_INVALID', 'ranked candidate is not a record');
    const candidateHandle = ownData(candidate, 'candidateHandle', 'rankedCandidate[' + index + ']');
    const executionKey = ownData(candidate, 'executionKey', 'rankedCandidate[' + index + ']');
    if (typeof candidateHandle !== 'string' || !candidateHandle.trim()
        || typeof executionKey !== 'string' || !executionKey.trim()
        || candidateByExecutionKey.has(executionKey)) {
      fail('WPR_R824_FORECAST_CANDIDATE_IDENTITY_DUPLICATE',
        'cross-world candidate execution identities must be unique and nonempty');
    }
    candidateByExecutionKey.set(executionKey, Object.freeze({ candidateHandle, executionKey }));
  }

  const evaluations = denseArray(
    ownData(result, 'worldPolicyEvaluations', 'r824Result'),
    'r824Result.worldPolicyEvaluations',
    { allowEmpty: false, maximum: 256 }
  );
  if (evaluations.length !== worldCount) {
    fail('WPR_R824_FORECAST_WORLD_COUNT_MISMATCH',
      'R824 worldPolicyEvaluations must cover its declared ranking worldCount');
  }
  const scenarioIds = new Set();
  const normalizedWorlds = [];
  let expectedForecastCount = 0;
  let expectedCountKnown = true;

  for (let worldIndex = 0; worldIndex < evaluations.length; worldIndex += 1) {
    const evaluation = evaluations[worldIndex];
    const label = 'worldPolicyEvaluations[' + worldIndex + ']';
    if (!isRecord(evaluation)) fail('WPR_R824_FORECAST_WORLD_INVALID', label + ' is invalid');
    const declaredIndex = ownData(evaluation, 'worldIndex', label);
    const scenarioId = ownData(evaluation, 'scenarioId', label);
    if (declaredIndex !== worldIndex || typeof scenarioId !== 'string' || !scenarioId.trim()
        || scenarioIds.has(scenarioId)) {
      fail('WPR_R824_FORECAST_WORLD_INVALID', label + ' has a duplicate or inconsistent world identity');
    }
    scenarioIds.add(scenarioId);
    const decisionPointValue = ownData(evaluation, 'decisionPointIdentity', label, { required: false });
    const matrix = ownData(evaluation, 'matrix', label, { required: false });
    if (decisionPointValue == null || matrix == null) {
      expectedCountKnown = false;
      normalizedWorlds.push(Object.freeze({
        worldIndex, scenarioId, decisionPoint: null, matrix: null,
        expectedCellCount: null, candidateCount: null, cells: [], complete: false
      }));
      continue;
    }
    const decisionPoint = normalizeDecisionPoint(decisionPointValue, actorId, label + '.decisionPointIdentity');
    if (!isRecord(matrix)) fail('WPR_R824_FORECAST_MATRIX_INVALID', label + '.matrix is invalid');
    const gridComplete = ownData(matrix, 'gridComplete', label + '.matrix') === true;
    const receiptGridComplete = ownData(matrix, 'receiptGridComplete', label + '.matrix') === true;
    const expectedCellCount = ownData(matrix, 'expectedCellCount', label + '.matrix');
    const completedCellCount = ownData(matrix, 'completedCellCount', label + '.matrix');
    const candidates = denseArray(
      ownData(matrix, 'candidates', label + '.matrix'),
      label + '.matrix.candidates',
      { allowEmpty: false, maximum: 256 }
    );
    const cells = denseArray(
      ownData(matrix, 'cells', label + '.matrix'),
      label + '.matrix.cells',
      { allowEmpty: false, maximum: 256 }
    );
    const receiptCoverage = ownData(matrix, 'continuationReceiptCoverage', label + '.matrix');
    if (!Number.isSafeInteger(expectedCellCount) || expectedCellCount < 1
        || !Number.isSafeInteger(completedCellCount) || completedCellCount < 0
        || candidates.length !== decisionPoint.candidateCount
        || completedCellCount !== cells.length) {
      fail('WPR_R824_FORECAST_MATRIX_INVALID', label + '.matrix dimensions are inconsistent');
    }
    if (!isRecord(receiptCoverage)) {
      fail('WPR_R824_FORECAST_RECEIPT_COVERAGE_INVALID', label + '.matrix receipt coverage is missing');
    }
    const expectedReceiptCount = ownData(receiptCoverage, 'expectedReceiptCount', label + '.receiptCoverage');
    const issuedReceiptCount = ownData(receiptCoverage, 'issuedReceiptCount', label + '.receiptCoverage');
    const unavailableReceiptCount = ownData(receiptCoverage, 'unavailableReceiptCount', label + '.receiptCoverage');
    const omittedCellReceiptCount = ownData(receiptCoverage, 'omittedCellReceiptCount', label + '.receiptCoverage');
    const notScheduledReceiptCount = ownData(receiptCoverage, 'notScheduledReceiptCount', label + '.receiptCoverage');
    if (!Number.isSafeInteger(expectedReceiptCount) || !Number.isSafeInteger(issuedReceiptCount)
        || !Number.isSafeInteger(unavailableReceiptCount) || !Number.isSafeInteger(omittedCellReceiptCount)
        || !Number.isSafeInteger(notScheduledReceiptCount)
        || expectedReceiptCount !== expectedCellCount * candidates.length) {
      fail('WPR_R824_FORECAST_RECEIPT_COVERAGE_INVALID',
        label + '.matrix receipt counts do not match the declared dimensions');
    }

    const matrixCandidates = [];
    for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
      const row = candidates[candidateIndex];
      const rowLabel = label + '.matrix.candidates[' + candidateIndex + ']';
      if (!isRecord(row)
          || ownData(row, 'candidateIndex', rowLabel) !== candidateIndex
          || ownData(row, 'candidateHandle', rowLabel) !== 'candidate:' + String(candidateIndex)
          || ownData(row, 'complete', rowLabel) !== true
          || ownData(row, 'expectedCellCount', rowLabel) !== expectedCellCount
          || ownData(row, 'issuedReceiptCount', rowLabel) !== expectedCellCount) {
        fail('WPR_R824_FORECAST_MATRIX_CANDIDATE_INCOMPLETE',
          rowLabel + ' does not cover every declared cell');
      }
      matrixCandidates.push(row);
    }

    const cellByKey = new Map();
    const worldIdentityById = new Map();
    const policySet = new Map();
    const normalizedCells = [];
    for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
      const cell = cells[cellIndex];
      const cellLabel = label + '.matrix.cells[' + cellIndex + ']';
      if (!isRecord(cell)) fail('WPR_R824_FORECAST_CELL_INVALID', cellLabel + ' is invalid');
      const worldId = ownData(cell, 'worldId', cellLabel);
      const worldStateSha256 = ownData(cell, 'worldStateSha256', cellLabel);
      const knownnessSha256 = ownData(cell, 'knownnessSha256', cellLabel);
      if (typeof worldId !== 'string' || !worldId.trim()
          || typeof worldStateSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(worldStateSha256)
          || !(knownnessSha256 === null
            || (typeof knownnessSha256 === 'string' && /^[a-f0-9]{64}$/i.test(knownnessSha256)))
          || ownData(cell, 'status', cellLabel) !== 'complete') {
        fail('WPR_R824_FORECAST_CELL_INVALID', cellLabel + ' has invalid world identity or incomplete status');
      }
      const policy = normalizePolicy(ownData(cell, 'opponentPolicyIdentity', cellLabel),
        cellLabel + '.opponentPolicyIdentity');
      const policyKey = identityKey(policy);
      const cellKey = JSON.stringify([worldId, policyKey]);
      if (cellByKey.has(cellKey)) {
        fail('WPR_R824_FORECAST_GRID_DUPLICATE_CELL',
          'R824 matrix contains a duplicate source-world/opponent-policy cell');
      }
      cellByKey.set(cellKey, true);
      const priorWorld = worldIdentityById.get(worldId);
      const worldIdentity = JSON.stringify([
        worldStateSha256.toLowerCase(),
        knownnessSha256 === null ? null : knownnessSha256.toLowerCase()
      ]);
      if (priorWorld && priorWorld !== worldIdentity) {
        fail('WPR_R824_FORECAST_WORLD_IDENTITY_MISMATCH',
          'one worldId cannot name different state or knownness identities');
      }
      worldIdentityById.set(worldId, worldIdentity);
      policySet.set(policyKey, policy);

      const outcomes = denseArray(
        ownData(cell, 'candidateOutcomes', cellLabel),
        cellLabel + '.candidateOutcomes',
        { allowEmpty: false, maximum: 256 }
      );
      if (outcomes.length !== candidates.length) {
        fail('WPR_R824_FORECAST_CELL_CANDIDATE_COUNT_MISMATCH',
          cellLabel + ' candidate outcome count differs from the local decision point');
      }
      const normalizedOutcomes = [];
      for (let candidateIndex = 0; candidateIndex < outcomes.length; candidateIndex += 1) {
        const outcome = outcomes[candidateIndex];
        const outcomeLabel = cellLabel + '.candidateOutcomes[' + candidateIndex + ']';
        if (!isRecord(outcome)
            || ownData(outcome, 'candidateIndex', outcomeLabel) !== candidateIndex
            || ownData(outcome, 'candidateHandle', outcomeLabel) !== 'candidate:' + String(candidateIndex)
            || ownData(outcome, 'receiptAvailable', outcomeLabel) !== true
            || ownData(outcome, 'continuationReceiptStatus', outcomeLabel) !== 'issued') {
          fail('WPR_R824_FORECAST_CELL_RECEIPT_INCOMPLETE',
            outcomeLabel + ' does not contain an issued receipt for its declared candidate');
        }
        const receipt = ownData(outcome, 'continuationReceipt', outcomeLabel);
        if (!receipt || typeof receipt !== 'object') {
          fail('WPR_R824_FORECAST_CELL_RECEIPT_INCOMPLETE',
            outcomeLabel + ' continuation receipt is unavailable');
        }
        normalizedOutcomes.push(Object.freeze({
          candidateIndex,
          localCandidateHandle: 'candidate:' + String(candidateIndex),
          receipt,
          utility: ownData(outcome, 'utility', outcomeLabel),
          completedPlies: ownData(outcome, 'completedPlies', outcomeLabel)
        }));
      }
      normalizedCells.push(Object.freeze({
        worldId,
        worldStateSha256: worldStateSha256.toLowerCase(),
        knownnessSha256: knownnessSha256 === null ? null : knownnessSha256.toLowerCase(),
        opponentPolicyIdentity: policy,
        policyKey,
        outcomes: normalizedOutcomes
      }));
    }

    const policyKeys = [...policySet.keys()];
    const worldIds = [...worldIdentityById.keys()];
    if (expectedCellCount !== worldIds.length * policyKeys.length
        || cells.length !== expectedCellCount) {
      fail('WPR_R824_FORECAST_GRID_INCOMPLETE',
        label + '.matrix is not a dense world × opponent-policy grid');
    }
    for (const worldId of worldIds) {
      for (const policyKey of policyKeys) {
        if (!cellByKey.has(JSON.stringify([worldId, policyKey]))) {
          fail('WPR_R824_FORECAST_GRID_INCOMPLETE',
            label + '.matrix omits a declared world/opponent-policy cell');
        }
      }
    }
    expectedForecastCount += expectedCellCount * candidates.length;

    const complete = gridComplete && receiptGridComplete
      && cells.length === expectedCellCount
      && expectedReceiptCount === expectedCellCount * candidates.length
      && issuedReceiptCount === expectedReceiptCount
      && unavailableReceiptCount === 0
      && omittedCellReceiptCount === 0
      && notScheduledReceiptCount === 0;
    normalizedWorlds.push(Object.freeze({
      worldIndex,
      scenarioId,
      decisionPoint,
      matrix,
      expectedCellCount,
      candidateCount: candidates.length,
      cells: normalizedCells,
      complete
    }));
  }

  const expectedPolicyKeys = new Set();
  for (const world of normalizedWorlds) {
    for (const cell of world.cells) expectedPolicyKeys.add(cell.policyKey);
  }
  return Object.freeze({
    actorId,
    candidateByExecutionKey,
    candidateRows: rankedCandidates.map(candidate => ({
      candidateHandle: ownData(candidate, 'candidateHandle', 'rankedCandidate'),
      executionKey: ownData(candidate, 'executionKey', 'rankedCandidate')
    })),
    worlds: normalizedWorlds,
    policyKeys: [...expectedPolicyKeys].sort(),
    expectedForecastCount: expectedCountKnown ? expectedForecastCount : null,
    expectedCountKnown,
    matrixComplete: expectedCountKnown && normalizedWorlds.every(world => world.complete)
  });
}

function readBundleHeaders(modelBundles, expectedPolicyKeys) {
  const bundles = denseArray(modelBundles, 'modelBundles', { allowEmpty: true, maximum: 128 });
  const byPolicy = new Map();
  let invalidReasonCode = null;
  for (let index = 0; index < bundles.length; index += 1) {
    const bundle = exactRecord(bundles[index], ['model', 'calibration'], 'modelBundles[' + index + ']');
    const model = ownData(bundle, 'model', 'modelBundles[' + index + ']');
    if (!isRecord(model)) {
      invalidReasonCode = invalidReasonCode || 'WPR_R824_FORECAST_MODEL_BUNDLE_INVALID';
      continue;
    }
    let policy;
    try {
      policy = normalizePolicy(ownData(model, 'opponentPolicyIdentity', 'modelBundles[' + index + '].model'),
        'modelBundles[' + index + '].model.opponentPolicyIdentity');
    } catch (_error) {
      invalidReasonCode = invalidReasonCode || 'WPR_R824_FORECAST_MODEL_BUNDLE_INVALID';
      continue;
    }
    const key = identityKey(policy);
    if (byPolicy.has(key)) {
      invalidReasonCode = 'WPR_R824_FORECAST_MODEL_BUNDLE_DUPLICATE';
      continue;
    }
    byPolicy.set(key, bundle);
  }
  const missing = expectedPolicyKeys.filter(key => !byPolicy.has(key));
  const extra = [...byPolicy.keys()].filter(key => !expectedPolicyKeys.includes(key));
  if (invalidReasonCode) return { status: 'invalid', reasonCode: invalidReasonCode, byPolicy };
  if (missing.length || extra.length || bundles.length !== expectedPolicyKeys.length) {
    return {
      status: 'incomplete',
      reasonCode: 'WPR_R824_FORECAST_MODEL_BUNDLE_SET_MISMATCH',
      missingPolicyKeys: missing,
      unexpectedPolicyKeys: extra,
      byPolicy
    };
  }
  return { status: 'complete', byPolicy };
}

function bundleLineageHeader(model, label) {
  const policyIdentity = normalizeIdentity(ownData(model, 'policyIdentity', label), label + '.policyIdentity');
  const opponentPolicyIdentity = normalizeIdentity(
    ownData(model, 'opponentPolicyIdentity', label), label + '.opponentPolicyIdentity'
  );
  const simulatorIdentity = ownData(model, 'simulatorIdentity', label);
  if (!isRecord(simulatorIdentity)) fail('WPR_R824_FORECAST_MODEL_LINEAGE_MISMATCH', label + '.simulatorIdentity is invalid');
  const rolloutConfigurationSha256 = ownData(model, 'rolloutConfigurationSha256', label);
  const featureProviderIdentity = ownData(model, 'featureProviderIdentity', label);
  const featureProviderIdentitySha256 = ownData(model, 'featureProviderIdentitySha256', label);
  const featureNames = denseArray(ownData(model, 'featureNames', label), label + '.featureNames',
    { allowEmpty: false, maximum: 512 });
  const utilityEvaluatorIdentity = ownData(model, 'utilityEvaluatorIdentity', label);
  if (typeof rolloutConfigurationSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(rolloutConfigurationSha256)
      || typeof featureProviderIdentitySha256 !== 'string'
      || !/^[a-f0-9]{64}$/i.test(featureProviderIdentitySha256)
      || !isRecord(featureProviderIdentity) || !isRecord(utilityEvaluatorIdentity)) {
    fail('WPR_R824_FORECAST_MODEL_LINEAGE_MISMATCH', label + ' has incomplete feature or rollout identity');
  }
  return {
    policyIdentity,
    opponentPolicyIdentity,
    simulatorIdentity,
    rolloutConfigurationSha256: rolloutConfigurationSha256.toLowerCase(),
    featureProviderIdentity,
    featureProviderIdentitySha256: featureProviderIdentitySha256.toLowerCase(),
    featureNames,
    utilityEvaluatorIdentity
  };
}

function commonModelLineage(headers) {
  if (!headers.length) return null;
  const first = headers[0];
  const key = value => digest(value);
  const baseline = [
    identityKey(first.policyIdentity),
    key(first.simulatorIdentity),
    first.rolloutConfigurationSha256,
    key(first.featureProviderIdentity),
    first.featureProviderIdentitySha256,
    key(first.featureNames),
    key(first.utilityEvaluatorIdentity)
  ].join('|');
  for (let index = 1; index < headers.length; index += 1) {
    const item = headers[index];
    const next = [
      identityKey(item.policyIdentity),
      key(item.simulatorIdentity),
      item.rolloutConfigurationSha256,
      key(item.featureProviderIdentity),
      item.featureProviderIdentitySha256,
      key(item.featureNames),
      key(item.utilityEvaluatorIdentity)
    ].join('|');
    if (next !== baseline) return null;
  }
  return first;
}

function makeExpectedReceiptBindings(receipt, world, cell, outcome, modelHeader = null) {
  const receiptSimulatorIdentity = ownData(receipt, 'simulatorIdentity', 'receipt');
  const receiptRolloutConfigurationSha256 = ownData(receipt, 'rolloutConfigurationSha256', 'receipt');
  const receiptUtilityEvaluatorIdentity = ownData(receipt, 'utilityEvaluatorIdentity', 'receipt');
  // During initial receipt admission there is not yet an external model binding.
  // Self-bind only these fields while checking the producer receipt's enclosing
  // root/world/candidate provenance. A later call supplies the exact model's
  // values and the R419 evaluator rejects any mismatch before feature extraction.
  const simulatorIdentity = modelHeader === null
    ? receiptSimulatorIdentity : modelHeader.simulatorIdentity;
  const rolloutConfigurationSha256 = modelHeader === null
    ? receiptRolloutConfigurationSha256 : modelHeader.rolloutConfigurationSha256;
  const utilityEvaluatorIdentity = modelHeader === null
    ? receiptUtilityEvaluatorIdentity : modelHeader.utilityEvaluatorIdentity;
  const rootCandidate = ownData(receipt, 'rootCandidate', 'receipt');
  const rootCandidateSetIdentity = ownData(receipt, 'rootCandidateSetIdentity', 'receipt');
  const sourceWorldIdentity = ownData(receipt, 'sourceWorldIdentity', 'receipt');
  const continuation = ownData(receipt, 'continuation', 'receipt');
  const executionEvent = ownData(rootCandidate, 'executionEvent', 'receipt.rootCandidate');
  const receiptDecisionPoint = ownData(receipt, 'rootDecisionPointIdentity', 'receipt');
  if (!isRecord(rootCandidate) || !isRecord(rootCandidateSetIdentity)
      || !isRecord(sourceWorldIdentity) || !isRecord(continuation) || !isRecord(executionEvent)) {
    fail('WPR_R824_FORECAST_RECEIPT_STRUCTURE_INVALID', 'R824 receipt is missing required nested identity records');
  }
  if (ownData(rootCandidateSetIdentity, 'candidateSetSha256', 'receipt.rootCandidateSetIdentity')
        !== world.decisionPoint.candidateSetSha256
      || ownData(rootCandidateSetIdentity, 'candidateCount', 'receipt.rootCandidateSetIdentity')
        !== world.decisionPoint.candidateCount) {
    fail('WPR_R824_FORECAST_ROOT_CANDIDATE_SET_MISMATCH',
      'receipt root candidate-set identity differs from the enclosing R824 decision point');
  }
  if (!sameDecisionPoint(receiptDecisionPoint, world.decisionPoint, world.decisionPoint.actorId,
    'receipt.rootDecisionPointIdentity')) {
    fail('WPR_R824_FORECAST_DECISION_POINT_MISMATCH',
      'receipt is not bound to the enclosing mechanics-world decision point');
  }
  const worldIdentity = sourceReceiptWorldCheck(receipt, cell, 'continuation receipt');
  const continuationObservation = ownData(continuation, 'observation', 'receipt.continuation');
  const continuationObservationSha256 = ownData(
    continuation, 'observationSha256', 'receipt.continuation'
  );
  if (ownData(continuation, 'featureCutoff', 'receipt.continuation') !== 'pre_action_exclusive'
      || ownData(continuation, 'postDecisionOutcomeIncluded', 'receipt.continuation') !== false
      || typeof continuationObservationSha256 !== 'string'
      || R173.hashJson(continuationObservation) !== continuationObservationSha256) {
    fail('WPR_R824_FORECAST_FEATURE_CUTOFF_INVALID',
      'receipt continuation must contain only the exact pre-action-exclusive observation');
  }
  if (LiveHypothesis.candidateExecutionIdentity(ownData(rootCandidate, 'action', 'receipt.rootCandidate'))
        !== LiveHypothesis.candidateExecutionIdentity(
          ownData(rootCandidate, 'verifiedRootAction', 'receipt.rootCandidate'))
      || LiveHypothesis.candidateExecutionIdentity(
          ownData(rootCandidate, 'verifiedRootAction', 'receipt.rootCandidate'))
        !== outcome.executionIdentity) {
    fail('WPR_R824_FORECAST_CANDIDATE_EXECUTION_MISMATCH',
      'receipt original verified root action does not match the cross-world candidate by execution identity');
  }
  if (ownData(rootCandidate, 'candidateHandle', 'receipt.rootCandidate') !== outcome.localCandidateHandle) {
    fail('WPR_R824_FORECAST_CANDIDATE_HANDLE_MISMATCH',
      'receipt candidate handle does not match its exact local R824 matrix row');
  }
  if (ownData(sourceWorldIdentity, 'worldId', 'receipt.sourceWorldIdentity') !== cell.worldId
      || ownData(sourceWorldIdentity, 'worldStateSha256', 'receipt.sourceWorldIdentity') !== cell.worldStateSha256
      || ownData(sourceWorldIdentity, 'knownnessSha256', 'receipt.sourceWorldIdentity') !== cell.knownnessSha256
      || identityKey(normalizePolicy(ownData(receipt, 'opponentPolicyIdentity', 'receipt'),
        'receipt.opponentPolicyIdentity')) !== identityKey(cell.opponentPolicyIdentity)) {
    fail('WPR_R824_FORECAST_RECEIPT_PROVENANCE_MISMATCH',
      'receipt source-world or opponent-policy provenance differs from its enclosing matrix cell');
  }

  return {
    candidateHandle: outcome.localCandidateHandle,
    rootActionSha256: ownData(rootCandidate, 'actionSha256', 'receipt.rootCandidate'),
    verifiedRootActionSha256: ownData(rootCandidate, 'verifiedRootActionSha256', 'receipt.rootCandidate'),
    rootActionExecutionKey: ownData(rootCandidate, 'executionKey', 'receipt.rootCandidate'),
    rootActionExecutionEventSha256: ownData(executionEvent, 'eventSha256', 'receipt.rootCandidate.executionEvent'),
    rootCandidateSetIdentity,
    sourceWorldId: cell.worldId,
    sourceWorldStateSha256: cell.worldStateSha256,
    knownnessSha256: cell.knownnessSha256,
    sourceWorldIdentity: worldIdentity,
    beliefProviderIdentity: ownData(worldIdentity, 'beliefProviderIdentity', 'receipt.sourceWorldIdentity'),
    scenarioMaterializationIdentity: ownData(worldIdentity, 'scenarioMaterializationIdentity', 'receipt.sourceWorldIdentity'),
    rootDecisionPointIdentity: world.decisionPoint,
    rootDecisionPointSha256: R173.hashJson(world.decisionPoint),
    opponentPolicyIdentity: cell.opponentPolicyIdentity,
    simulatorIdentity,
    rolloutConfiguration: ownData(receipt, 'rolloutConfiguration', 'receipt'),
    rolloutConfigurationSha256,
    utilityEvaluatorIdentity,
    trajectorySha256: ownData(receipt, 'trajectorySha256', 'receipt'),
    trajectoryEventCount: ownData(receipt, 'trajectoryEventCount', 'receipt'),
    terminalStateSha256: ownData(receipt, 'terminalStateSha256', 'receipt'),
    terminalOutcome: ownData(receipt, 'terminalOutcome', 'receipt'),
    continuationDecisionPointIdentity: ownData(continuation, 'decisionPointIdentity', 'receipt.continuation'),
    continuationCursor: ownData(continuation, 'cursor', 'receipt.continuation'),
    continuationStateSha256: ownData(continuation, 'stateSha256', 'receipt.continuation'),
    continuationObservationSha256,
    continuationObservation,
    continuationLegalCandidateSetSha256: ownData(continuation, 'legalCandidateSetSha256', 'receipt.continuation'),
    continuationLegalCandidateCount: ownData(continuation, 'legalCandidateCount', 'receipt.continuation'),
    continuationPrefixEventCount: ownData(continuation, 'prefixEventCount', 'receipt.continuation'),
    continuationPrefixSha256: ownData(continuation, 'prefixSha256', 'receipt.continuation'),
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false
  };
}

function emptyCoverage(matrixState) {
  return {
    expectedMechanicsWorldCount: matrixState.worlds.length,
    completedMechanicsWorldCount: matrixState.worlds.filter(world => world.complete).length,
    expectedForecastCount: matrixState.expectedForecastCount,
    completedForecastCount: 0,
    withheldForecastCount: matrixState.expectedForecastCount,
    unknownExpectedMechanicsWorldCount: matrixState.expectedCountKnown ? 0
      : matrixState.worlds.filter(world => world.expectedCellCount == null).length,
    expectedCountKnown: matrixState.expectedCountKnown
  };
}

function evaluateR824CandidateContinuationForecastMatrix(input = {}) {
  exactRecord(input, ['r824Result', 'modelBundles'], 'input');
  const result = ownData(input, 'r824Result', 'input');
  if (!isRecord(result)
      || ownData(result, 'schema', 'r824Result') !== R824MechanicsConsumer.RESULT_SCHEMA
      || ownData(result, 'status', 'r824Result') !== 'conditional_mechanics_actor_state_and_policy_analysis'
      || ownData(result, 'probabilitiesAssigned', 'r824Result') !== false
      || ownData(result, 'liveSubmissionAuthorized', 'r824Result') !== false) {
    fail('WPR_R824_FORECAST_R824_RESULT_SCHEMA_INVALID',
      'forecast matrix input must be the maintained conditional R824 mechanics consumer result');
  }

  const actorId = ownData(result, 'actorId', 'r824Result');
  if (typeof actorId !== 'string' || !actorId.trim()) {
    fail('WPR_R824_FORECAST_ACTOR_ID_INVALID', 'R824 controlled actor identity is invalid');
  }
  const ranking = ownData(result, 'ranking', 'r824Result');
  if (!isRecord(ranking)
      || ownData(ranking, 'probabilitiesAssigned', 'r824Result.ranking') !== false) {
    fail('WPR_R824_FORECAST_RANKING_INVALID', 'R824 ranking must remain conditional and unweighted');
  }
  const rankedCandidates = denseArray(
    ownData(ranking, 'rankedCandidates', 'r824Result.ranking'),
    'r824Result.ranking.rankedCandidates', { allowEmpty: false, maximum: 512 }
  );
  const matrixState = normalizeMatrix(result, new Map());
  const candidateByExecutionKey = new Map();
  for (let index = 0; index < rankedCandidates.length; index += 1) {
    const candidate = rankedCandidates[index];
    const executionKey = ownData(candidate, 'executionKey', 'r824Result.ranking.rankedCandidates[' + index + ']');
    const candidateHandle = ownData(candidate, 'candidateHandle', 'r824Result.ranking.rankedCandidates[' + index + ']');
    candidateByExecutionKey.set(executionKey, { executionKey, candidateHandle });
  }
  const modelBundleHeaders = readBundleHeaders(
    ownData(input, 'modelBundles', 'input'), matrixState.policyKeys
  );
  if (modelBundleHeaders.status !== 'complete') {
    const coverage = emptyCoverage(matrixState);
    return freezeResult({
      schema: RESULT_SCHEMA,
      status: 'withheld_model_bundle_set',
      withheldReasonCode: modelBundleHeaders.reasonCode,
      target: ContinuationModel.MODEL_TARGET,
      forecasts: [],
      candidateMatrices: [],
      policyRanges: [],
      withheldRows: [],
      coverage: { ...coverage, modelBundleCount: denseArray(
        ownData(input, 'modelBundles', 'input'), 'modelBundles'
      ).length, requiredPolicyCount: matrixState.policyKeys.length },
      scenarioProbabilitiesAssigned: false,
      averagedAcrossScenarios: false,
      averagedAcrossOpponentPolicies: false,
      decisionInfluenceAuthorized: false,
      liveSubmissionAuthorized: false,
      qualification: 'development_calibration_only_not_qualified'
    });
  }

  if (!matrixState.matrixComplete) {
    const coverage = emptyCoverage(matrixState);
    return freezeResult({
      schema: RESULT_SCHEMA,
      status: 'withheld_incomplete_r824_matrix',
      withheldReasonCode: 'WPR_R824_FORECAST_GRID_INCOMPLETE',
      target: ContinuationModel.MODEL_TARGET,
      forecasts: [],
      candidateMatrices: [],
      policyRanges: [],
      withheldRows: matrixState.worlds.filter(world => !world.complete).map(world => ({
        mechanicsScenarioId: world.scenarioId,
        reasonCode: 'WPR_R824_FORECAST_GRID_INCOMPLETE'
      })),
      coverage,
      scenarioProbabilitiesAssigned: false,
      averagedAcrossScenarios: false,
      averagedAcrossOpponentPolicies: false,
      decisionInfluenceAuthorized: false,
      liveSubmissionAuthorized: false,
      qualification: 'development_calibration_only_not_qualified'
    });
  }

  const receiptRows = [];
  const withheldRows = [];
  let authenticSourceReceiptCount = 0;
  let authenticSyntheticReceiptCount = 0;
  for (const world of matrixState.worlds) {
    for (const cell of world.cells) {
      for (const outcome of cell.outcomes) {
        const label = world.scenarioId + '/' + cell.worldId + '/' + outcome.localCandidateHandle;
        let receipt;
        try {
          receipt = R824.validateSimulatorCreatedContinuationReceipt(outcome.receipt, {});
          if (receipt !== outcome.receipt) {
            fail('WPR_R824_FORECAST_RECEIPT_IDENTITY_INVALID',
              'R824 receipt validation did not preserve its original same-process object identity');
          }
        } catch (error) {
          withheldRows.push({
            mechanicsScenarioId: world.scenarioId,
            worldId: cell.worldId,
            opponentPolicyIdentity: cell.opponentPolicyIdentity,
            localCandidateHandle: outcome.localCandidateHandle,
            reasonCode: ownData(error, 'code', 'receiptValidationError', { required: false })
              || 'WPR_R824_FORECAST_RECEIPT_INVALID'
          });
          continue;
        }

        const candidateIdentity = LiveHypothesis.candidateExecutionIdentity(
          ownData(ownData(receipt, 'rootCandidate', label), 'verifiedRootAction', label + '.rootCandidate')
        );
        const rootCandidate = ownData(receipt, 'rootCandidate', label);
        const rootActionIdentity = LiveHypothesis.candidateExecutionIdentity(
          ownData(rootCandidate, 'action', label + '.rootCandidate')
        );
        if (candidateIdentity !== rootActionIdentity
            || !candidateByExecutionKey.has(candidateIdentity)) {
          withheldRows.push({
            mechanicsScenarioId: world.scenarioId,
            worldId: cell.worldId,
            opponentPolicyIdentity: cell.opponentPolicyIdentity,
            localCandidateHandle: outcome.localCandidateHandle,
            executionIdentity: candidateIdentity,
            reasonCode: 'WPR_R824_FORECAST_CANDIDATE_EXECUTION_MISMATCH'
          });
          continue;
        }

        try {
          const expectedBindings = makeExpectedReceiptBindings(
            receipt, world, cell, { ...outcome, executionIdentity: candidateIdentity },
            null
          );
          // Model-policy/simulator/rollout bindings are completed below once
          // exact model bundles have been validated.
          receiptRows.push({
            world,
            cell,
            outcome,
            receipt,
            candidate: candidateByExecutionKey.get(candidateIdentity),
            executionIdentity: candidateIdentity,
            expectedBindings
          });
          if (ownData(receipt, 'syntheticOnly', label) === true) {
            authenticSyntheticReceiptCount += 1;
          } else if (ownData(receipt, 'syntheticOnly', label) === false) {
            authenticSourceReceiptCount += 1;
          } else {
            withheldRows.push({
              mechanicsScenarioId: world.scenarioId,
              worldId: cell.worldId,
              opponentPolicyIdentity: cell.opponentPolicyIdentity,
              executionIdentity: candidateIdentity,
              reasonCode: 'WPR_R824_FORECAST_EVIDENCE_CLASS_INVALID'
            });
            receiptRows.pop();
          }
        } catch (error) {
          withheldRows.push({
            mechanicsScenarioId: world.scenarioId,
            worldId: cell.worldId,
            opponentPolicyIdentity: cell.opponentPolicyIdentity,
            executionIdentity: candidateIdentity,
            reasonCode: ownData(error, 'code', 'receiptBindingError', { required: false })
              || 'WPR_R824_FORECAST_RECEIPT_BINDING_MISMATCH'
          });
        }
      }
    }
  }

  const headerRows = [];
  for (const [policyKey, bundle] of modelBundleHeaders.byPolicy.entries()) {
    const model = ownData(bundle, 'model', 'modelBundle');
    headerRows.push({ policyKey, bundle, header: bundleLineageHeader(model, 'modelBundle.model') });
  }
  const commonLineage = commonModelLineage(headerRows.map(row => row.header));
  if (!commonLineage) {
    const coverage = emptyCoverage(matrixState);
    return freezeResult({
      schema: RESULT_SCHEMA,
      status: 'withheld_mixed_model_lineage',
      withheldReasonCode: 'WPR_R824_FORECAST_MODEL_LINEAGE_MISMATCH',
      target: ContinuationModel.MODEL_TARGET,
      forecasts: [],
      candidateMatrices: [],
      policyRanges: [],
      withheldRows,
      coverage,
      scenarioProbabilitiesAssigned: false,
      averagedAcrossScenarios: false,
      averagedAcrossOpponentPolicies: false,
      decisionInfluenceAuthorized: false,
      liveSubmissionAuthorized: false,
      qualification: 'development_calibration_only_not_qualified'
    });
  }

  // Synthetic-only fixtures prove the issuer and rejection boundaries, not
  // forecast eligibility. Do not demand trained models or create predictions
  // when no non-synthetic same-process source receipt is present.
  if (authenticSourceReceiptCount === 0) {
    for (const row of receiptRows) {
      withheldRows.push({
        mechanicsScenarioId: row.world.scenarioId,
        worldId: row.cell.worldId,
        opponentPolicyIdentity: row.cell.opponentPolicyIdentity,
        candidateHandle: row.candidate.candidateHandle,
        executionIdentity: row.executionIdentity,
        receiptSha256: ownData(row.receipt, 'receiptSha256', 'receipt'),
        reasonCode: 'WPR_R824_FORECAST_SYNTHETIC_EVIDENCE_INELIGIBLE'
      });
    }
    const coverage = {
      ...emptyCoverage(matrixState),
      completedForecastCount: 0,
      withheldForecastCount: matrixState.expectedForecastCount,
      authenticSyntheticReceiptCount,
      authenticSourceReceiptCount
    };
    return freezeResult({
      schema: RESULT_SCHEMA,
      status: 'withheld_no_source_bound_receipts',
      withheldReasonCode: 'WPR_R824_FORECAST_SYNTHETIC_EVIDENCE_INELIGIBLE',
      target: ContinuationModel.MODEL_TARGET,
      forecasts: [],
      candidateMatrices: [],
      policyRanges: [],
      withheldRows,
      coverage,
      scenarioProbabilitiesAssigned: false,
      averagedAcrossScenarios: false,
      averagedAcrossOpponentPolicies: false,
      decisionInfluenceAuthorized: false,
      liveSubmissionAuthorized: false,
      qualification: 'development_calibration_only_not_qualified'
    });
  }

  const registeredProvider = SelfPlay.resolveRegisteredCandidateContinuationFeatureProvider();
  if (!registeredProvider
      || registeredProvider.provider !== ContinuationFeatures.buildCandidateContinuationFeatures
      || registeredProvider.version !== ContinuationFeatures.FEATURE_PROVIDER_VERSION
      || registeredProvider.schema !== ContinuationFeatures.FEATURE_SCHEMA) {
    const coverage = emptyCoverage(matrixState);
    return freezeResult({
      schema: RESULT_SCHEMA,
      status: 'withheld_registered_feature_provider_unavailable',
      withheldReasonCode: 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH',
      target: ContinuationModel.MODEL_TARGET,
      forecasts: [],
      candidateMatrices: [],
      policyRanges: [],
      withheldRows,
      coverage,
      scenarioProbabilitiesAssigned: false,
      averagedAcrossScenarios: false,
      averagedAcrossOpponentPolicies: false,
      decisionInfluenceAuthorized: false,
      liveSubmissionAuthorized: false,
      qualification: 'development_calibration_only_not_qualified'
    });
  }
  const featureProviderIdentity = ContinuationFeatures.createCandidateContinuationFeatureProviderIdentity({
    sourceSha256: registeredProvider.sourceSha256
  });
  const featureProviderIdentitySha256 = digest(featureProviderIdentity);
  if (digest(featureProviderIdentity) !== commonLineage.featureProviderIdentitySha256
      || digest(featureProviderIdentity) !== digest(commonLineage.featureProviderIdentity)) {
    const coverage = emptyCoverage(matrixState);
    return freezeResult({
      schema: RESULT_SCHEMA,
      status: 'withheld_registered_feature_provider_mismatch',
      withheldReasonCode: 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH',
      target: ContinuationModel.MODEL_TARGET,
      forecasts: [],
      candidateMatrices: [],
      policyRanges: [],
      withheldRows,
      coverage,
      scenarioProbabilitiesAssigned: false,
      averagedAcrossScenarios: false,
      averagedAcrossOpponentPolicies: false,
      decisionInfluenceAuthorized: false,
      liveSubmissionAuthorized: false,
      qualification: 'development_calibration_only_not_qualified'
    });
  }

  const evaluatorByPolicy = new Map();
  const validatedModelByPolicy = new Map();
  try {
    for (const row of headerRows) {
      const model = ContinuationModel.validateCandidateContinuationWprModel(
        ownData(row.bundle, 'model', 'modelBundle')
      );
      const calibration = ContinuationModel.validateCandidateContinuationWprCalibration(
        ownData(row.bundle, 'calibration', 'modelBundle'), model
      );
      const evaluator = ContinuationModel.createCandidateContinuationWprEvaluator({
        model,
        calibration,
        featureProvider: registeredProvider.provider,
        featureProviderIdentity,
        featureProviderIdentitySha256
      });
      evaluatorByPolicy.set(row.policyKey, evaluator);
      validatedModelByPolicy.set(row.policyKey, model);
    }
  } catch (error) {
    const coverage = emptyCoverage(matrixState);
    return freezeResult({
      schema: RESULT_SCHEMA,
      status: 'withheld_invalid_model_bundle',
      withheldReasonCode: ownData(error, 'code', 'modelBundleError', { required: false })
        || 'WPR_R824_FORECAST_MODEL_BUNDLE_INVALID',
      target: ContinuationModel.MODEL_TARGET,
      forecasts: [],
      candidateMatrices: [],
      policyRanges: [],
      withheldRows,
      coverage,
      scenarioProbabilitiesAssigned: false,
      averagedAcrossScenarios: false,
      averagedAcrossOpponentPolicies: false,
      decisionInfluenceAuthorized: false,
      liveSubmissionAuthorized: false,
      qualification: 'development_calibration_only_not_qualified'
    });
  }

  const forecasts = [];
  for (const row of receiptRows) {
    if (ownData(row.receipt, 'syntheticOnly', 'receipt') !== false) continue;
    const evaluator = evaluatorByPolicy.get(row.cell.policyKey);
    const model = validatedModelByPolicy.get(row.cell.policyKey);
    if (!evaluator || !model) {
      withheldRows.push({
        mechanicsScenarioId: row.world.scenarioId,
        worldId: row.cell.worldId,
        opponentPolicyIdentity: row.cell.opponentPolicyIdentity,
        candidateHandle: row.candidate.candidateHandle,
        executionIdentity: row.executionIdentity,
        reasonCode: 'WPR_R824_FORECAST_MODEL_BUNDLE_MISSING'
      });
      continue;
    }
    try {
      const expectedBindings = makeExpectedReceiptBindings(
        row.receipt, row.world, row.cell,
        { ...row.outcome, executionIdentity: row.executionIdentity },
        {
          simulatorIdentity: model.simulatorIdentity,
          rolloutConfigurationSha256: model.rolloutConfigurationSha256,
          utilityEvaluatorIdentity: model.utilityEvaluatorIdentity
        }
      );
      const forecast = evaluator({
        receipt: row.receipt,
        expectedBindings
      });
      forecasts.push(Object.freeze({
        schema: 'veyra.wpr.r824_candidate_continuation_forecast_row.r419.v1',
        mechanicsScenarioId: row.world.scenarioId,
        sourceWorldId: row.cell.worldId,
        sourceWorldStateSha256: row.cell.worldStateSha256,
        knownnessSha256: row.cell.knownnessSha256,
        opponentPolicyIdentity: row.cell.opponentPolicyIdentity,
        candidateHandle: row.candidate.candidateHandle,
        candidateExecutionIdentity: row.executionIdentity,
        rootDecisionPointIdentity: row.world.decisionPoint,
        rootCandidateSetIdentity: ownData(row.receipt, 'rootCandidateSetIdentity', 'receipt'),
        continuationDecisionPointIdentity: ownData(
          ownData(row.receipt, 'continuation', 'receipt'), 'decisionPointIdentity', 'receipt.continuation'
        ),
        continuationCursor: ownData(
          ownData(row.receipt, 'continuation', 'receipt'), 'cursor', 'receipt.continuation'
        ),
        continuationObservationSha256: ownData(
          ownData(row.receipt, 'continuation', 'receipt'), 'observationSha256', 'receipt.continuation'
        ),
        receiptSha256: ownData(row.receipt, 'receiptSha256', 'receipt'),
        forecast
      }));
    } catch (error) {
      withheldRows.push({
        mechanicsScenarioId: row.world.scenarioId,
        worldId: row.cell.worldId,
        opponentPolicyIdentity: row.cell.opponentPolicyIdentity,
        candidateHandle: row.candidate.candidateHandle,
        executionIdentity: row.executionIdentity,
        receiptSha256: ownData(row.receipt, 'receiptSha256', 'receipt'),
        reasonCode: ownData(error, 'code', 'forecastError', { required: false })
          || 'WPR_R824_FORECAST_EVALUATION_WITHHELD'
      });
    }
  }

  const expectedByCandidateScenario = new Map();
  const expectedByCandidateScenarioPolicy = new Map();
  for (const row of receiptRows) {
    const candidateKey = row.executionIdentity + '|' + row.world.scenarioId;
    expectedByCandidateScenario.set(candidateKey, (expectedByCandidateScenario.get(candidateKey) || 0) + 1);
    const policyKey = identityKey(row.cell.opponentPolicyIdentity);
    const key = candidateKey + '|' + policyKey;
    expectedByCandidateScenarioPolicy.set(key, (expectedByCandidateScenarioPolicy.get(key) || 0) + 1);
  }

  const rangeRows = new Map();
  for (const row of forecasts) {
    const key = row.candidateExecutionIdentity + '|'
      + row.mechanicsScenarioId + '|' + identityKey(row.opponentPolicyIdentity);
    let range = rangeRows.get(key);
    const probability = row.forecast.probability;
    const rawProbability = row.forecast.rawProbability;
    if (!range) {
      range = {
        candidateHandle: row.candidateHandle,
        candidateExecutionIdentity: row.candidateExecutionIdentity,
        mechanicsScenarioId: row.mechanicsScenarioId,
        opponentPolicyIdentity: row.opponentPolicyIdentity,
        expectedForecastCount: expectedByCandidateScenarioPolicy.get(key) || 0,
        completedForecastCount: 0,
        minProbability: Infinity,
        maxProbability: -Infinity,
        minRawProbability: Infinity,
        maxRawProbability: -Infinity
      };
      rangeRows.set(key, range);
    }
    range.completedForecastCount += 1;
    range.minProbability = Math.min(range.minProbability, probability);
    range.maxProbability = Math.max(range.maxProbability, probability);
    range.minRawProbability = Math.min(range.minRawProbability, rawProbability);
    range.maxRawProbability = Math.max(range.maxRawProbability, rawProbability);
  }

  const candidateMatrices = rankedCandidates.map(candidate => {
    const executionKey = ownData(candidate, 'executionKey', 'rankedCandidate');
    const candidateHandle = ownData(candidate, 'candidateHandle', 'rankedCandidate');
    const mechanicsWorlds = matrixState.worlds.map(world => {
      const expected = expectedByCandidateScenario.get(executionKey + '|' + world.scenarioId) || 0;
      const completed = forecasts.filter(row =>
        row.candidateExecutionIdentity === executionKey
          && row.mechanicsScenarioId === world.scenarioId
      ).length;
      const perPolicyRanges = [...rangeRows.values()].filter(range =>
        range.candidateExecutionIdentity === executionKey
          && range.mechanicsScenarioId === world.scenarioId
      ).map(range => Object.freeze({
        ...range,
        withheldForecastCount: range.expectedForecastCount - range.completedForecastCount,
        probabilityRange: range.completedForecastCount > 0 ? Object.freeze({
          min: range.minProbability, max: range.maxProbability
        }) : null,
        rawProbabilityRange: range.completedForecastCount > 0 ? Object.freeze({
          min: range.minRawProbability, max: range.maxRawProbability
        }) : null
      }));
      return Object.freeze({
        mechanicsScenarioId: world.scenarioId,
        expectedForecastCount: expected,
        completedForecastCount: completed,
        withheldForecastCount: expected - completed,
        perPolicyRanges
      });
    });
    const expected = mechanicsWorlds.reduce((sum, world) => sum + world.expectedForecastCount, 0);
    const completed = mechanicsWorlds.reduce((sum, world) => sum + world.completedForecastCount, 0);
    return Object.freeze({
      candidateHandle,
      candidateExecutionIdentity: executionKey,
      expectedForecastCount: expected,
      completedForecastCount: completed,
      withheldForecastCount: expected - completed,
      mechanicsWorlds
    });
  });

  const expectedForecastCount = matrixState.expectedForecastCount;
  const completedForecastCount = forecasts.length;
  const withheldForecastCount = expectedForecastCount - completedForecastCount;
  const coverage = {
    expectedMechanicsWorldCount: matrixState.worlds.length,
    completedMechanicsWorldCount: matrixState.worlds.length,
    expectedWorldPolicyCellCount: matrixState.worlds.reduce((sum, world) => sum + world.expectedCellCount, 0),
    completedWorldPolicyCellCount: matrixState.worlds.reduce((sum, world) => sum + world.cells.length, 0),
    expectedForecastCount,
    completedForecastCount,
    withheldForecastCount,
    authenticSyntheticReceiptCount,
    authenticSourceReceiptCount
  };
  return freezeResult({
    schema: RESULT_SCHEMA,
    status: completedForecastCount === 0 ? 'withheld_no_eligible_forecasts'
      : withheldForecastCount > 0 ? 'partial_conditional_forecast_matrix' : 'conditional_forecast_matrix_complete',
    target: ContinuationModel.MODEL_TARGET,
    forecasts,
    candidateMatrices,
    policyRanges: [...rangeRows.values()].map(range => Object.freeze({
      ...range,
      withheldForecastCount: range.expectedForecastCount - range.completedForecastCount,
      probabilityRange: range.completedForecastCount > 0 ? Object.freeze({
        min: range.minProbability, max: range.maxProbability
      }) : null,
      rawProbabilityRange: range.completedForecastCount > 0 ? Object.freeze({
        min: range.minRawProbability, max: range.maxRawProbability
      }) : null
    })),
    withheldRows,
    coverage,
    scenarioProbabilitiesAssigned: false,
    averagedAcrossScenarios: false,
    averagedAcrossOpponentPolicies: false,
    decisionInfluenceAuthorized: false,
    liveSubmissionAuthorized: false,
    qualification: 'development_calibration_only_not_qualified'
  });
}

function freezeResult(result) {
  for (const key of Object.keys(result)) {
    const value = result[key];
    if (Array.isArray(value)) Object.freeze(value);
    else if (value && typeof value === 'object' && !Object.isFrozen(value)) Object.freeze(value);
  }
  return Object.freeze(result);
}

module.exports = Object.freeze({
  RESULT_SCHEMA,
  evaluateR824CandidateContinuationForecastMatrix
});
