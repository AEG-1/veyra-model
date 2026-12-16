'use strict';

const { sha256Hex, stable } = __require('src/core/sha256.js');
const CandidateContinuationFeatures = __require('src/strategy/candidate_continuation_feature_provider.js');
const PublicStateWinFeatures = __require('src/strategy/public_state_win_feature_provider.js');
const { assertSimulatorCreatedContinuationReceipt } = __require(
  'src/strategy/candidate_continuation_receipt_verifier.js'
);
const CANDIDATE_CONTINUATION_FEATURE_PROVIDER = CandidateContinuationFeatures.createCandidateContinuationFeatureProvider({
  sourceSha256: 'caa3b101b554fe1c2d821cf0440fa176c51221ea264625940d93415ac4eb2f3b'
});
// This registry is tied to the generated source manifest entry for the
// maintained R273 public-state WPR feature provider. Model metadata alone is
// not permission to substitute an arbitrary function with the same descriptor.
const PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY = PublicStateWinFeatures.createPublicStateWinFeatureProviderIdentity({
  sourceSha256: '323b36bb8b5ade6e93d422c9cae854c3ee9d93d2a1826eef3e61b8867cfe3f87'
});
const PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY_SHA256 = sha256Hex(PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY);

const WPR_MODEL_OUTCOME_TARGET = 'policy_side_win_conditional_on_non_draw';
const WPR_MODEL_DRAW_TREATMENT = 'excluded_from_binary_fit_and_binary_metrics';
const R273_FEATURE_PROVIDER_IDENTITY_SCHEMA = 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1';
const R419_POPULATION_SCHEMA = 'veyra.wpr.population_domain.r419.v1';
const R419_POPULATION_SCHEMA_V2 = 'veyra.wpr.population_domain.r419.v2';
const R419_BOUND_MODEL_SCHEMA = 'veyra.wpr.population_bound_model.r419.v1';
const R419_BOUND_MODEL_SCHEMA_V2 = 'veyra.wpr.population_bound_model.r419.v2';
const R419_CALIBRATION_BINDING_SCHEMA = 'veyra.wpr.population_calibration_binding.r419.v1';
const R419_CALIBRATION_BINDING_SCHEMA_V2 = 'veyra.wpr.population_calibration_binding.r419.v2';
const R369_CALIBRATION_MODEL_BINDING_SCHEMA = 'veyra.r369.wpr_calibration_model_binding.v1';
const R369_CALIBRATION_MODEL_BINDING_SCHEMA_V2 = 'veyra.r369.wpr_calibration_model_binding.v2';
const R558_DECISION_POINT_SCHEMA = 'veyra.strategic_move.decision_point_identity.r558.v1';
const R558_WORLD_EVIDENCE_CLASSES = Object.freeze([
  'observed_context', 'cross_source_inference', 'historical_inference', 'simulator_assumption'
]);
const WPR_DECISION_CONTEXT_SCHEMA = 'veyra.wpr.decision_time_context.r558.v1';
const WPR_CONDITIONAL_WORLD_MATRIX_SCHEMA = 'veyra.wpr.conditional_world_matrix.r558.v2';
// v1.6/v1.9 are retained R558 projections; v1.10 adds actor-scoped
// private-domain unknowns and v1.11 adds same-response actor status rows.
// Every schema remains subject to the same exclusive decision-cursor,
// readiness, world identity and privacy validation.
const R558_BELIEF_FEATURE_PROJECTION_SCHEMAS = Object.freeze([
  'veyra.opponent_runtime_state_features.v1.6.0',
  'veyra.opponent_runtime_state_features.v1.9.0',
  'veyra.opponent_runtime_state_features.v1.10.0',
  'veyra.opponent_runtime_state_features.v1.11.0'
]);
const R558_BELIEF_WORLD_OBSERVATION_SCHEMA = 'veyra.opponent_runtime_state.world_observation.r558.v1';
const MAX_WPR_WORLD_CELLS = 256;
const MAX_WPR_SNAPSHOT_ENTRIES = 131072;
const MAX_WPR_SNAPSHOT_TOTAL_ENTRIES = 131072;
const MAX_WPR_SNAPSHOT_DEPTH = 64;
const WPR_SNAPSHOT_ERRORS = new WeakSet();
// Same-realm capabilities distinguish results produced by the maintained
// population-bound evaluator from caller-shaped matrices or JSON copies.
const TRUSTED_WPR_BELIEF_PROJECTION_SESSIONS = new WeakSet();
const TRUSTED_WPR_BELIEF_PROJECTION_RESULTS = new WeakSet();

function isTrustedWprBeliefProjectionEvaluatorSession(value) {
  return isRecord(value) && TRUSTED_WPR_BELIEF_PROJECTION_SESSIONS.has(value);
}

function isTrustedWprBeliefProjectionResult(value) {
  return isRecord(value) && TRUSTED_WPR_BELIEF_PROJECTION_RESULTS.has(value);
}

function assertTrustedWprBeliefProjectionEvaluatorSession(value) {
  if (!isTrustedWprBeliefProjectionEvaluatorSession(value)) {
    fail('Strategic Move requires a same-realm population-bound WPR evaluator session',
      'WPR_RUNTIME_TRUSTED_EVALUATOR_SESSION_REQUIRED');
  }
  return value;
}

function assertTrustedWprBeliefProjectionResult(value) {
  if (!isTrustedWprBeliefProjectionResult(value)) {
    fail('Strategic Move requires the exact result emitted by a maintained population-bound WPR evaluator session',
      'WPR_RUNTIME_TRUSTED_EVALUATION_REQUIRED');
  }
  return value;
}

function fail(message, code = 'WPR_RUNTIME_INFERENCE_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function sameJsonValue(left, right) {
  try {
    return sha256Hex(stable(left)) === sha256Hex(stable(right));
  } catch (_) {
    return false;
  }
}
// Accept only JSON-shaped, plain data. Descriptors are inspected before values
// are copied so getters/accessors are never invoked while taking a trusted
// model/calibration snapshot. Proxy reflection failures become one stable error.
function immutableSnapshot(value, { preserveObjectPrototype = false } = {}) {
  const copies = new WeakMap();
  const active = new WeakSet();
  const invalid = () => {
    const error = new Error(
      'WPR runtime inputs must be plain JSON data within the aggregate entry/depth budget and without accessors, sparse arrays, cycles or custom prototypes'
    );
    error.code = 'WPR_RUNTIME_BOUND_MODEL_INPUT_INVALID';
    WPR_SNAPSHOT_ERRORS.add(error);
    throw error;
  };
  let totalEntries = 0;
  const clone = (input, depth = 0) => {
    if (depth > MAX_WPR_SNAPSHOT_DEPTH) return invalid();
    totalEntries += 1;
    if (totalEntries > MAX_WPR_SNAPSHOT_TOTAL_ENTRIES) return invalid();
    if (input === null || typeof input === 'string' || typeof input === 'boolean') return input;
    if (typeof input === 'number' && Number.isFinite(input)) return input;
    if (typeof input !== 'object') return invalid();
    if (active.has(input)) return invalid();
    if (copies.has(input)) return copies.get(input);

    let array;
    let prototype;
    let keys;
    try {
      array = Array.isArray(input);
      prototype = Object.getPrototypeOf(input);
      keys = Reflect.ownKeys(input);
      if (keys.length > MAX_WPR_SNAPSHOT_ENTRIES + 1) return invalid();
    } catch (_) {
      return invalid();
    }

    if (array) {
      if (prototype !== Array.prototype || keys.some(key => typeof key !== 'string')) return invalid();
      let lengthDescriptor;
      try {
        lengthDescriptor = Object.getOwnPropertyDescriptor(input, 'length');
      } catch (_) {
        return invalid();
      }
      if (!lengthDescriptor || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
          || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0
          || lengthDescriptor.value > MAX_WPR_SNAPSHOT_ENTRIES
          || keys.length !== lengthDescriptor.value + 1) return invalid();
      const copy = new Array(lengthDescriptor.value);
      copies.set(input, copy);
      active.add(input);
      for (let index = 0; index < lengthDescriptor.value; index += 1) {
        let descriptor;
        try {
          descriptor = Object.getOwnPropertyDescriptor(input, String(index));
        } catch (_) {
          return invalid();
        }
        if (!descriptor || !descriptor.enumerable
            || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
            || Object.prototype.hasOwnProperty.call(descriptor, 'get')
            || Object.prototype.hasOwnProperty.call(descriptor, 'set')) return invalid();
        copy[index] = clone(descriptor.value, depth + 1);
      }
      active.delete(input);
      return Object.freeze(copy);
    }

    if (prototype !== Object.prototype && prototype !== null
        || keys.some(key => typeof key !== 'string')) return invalid();
    const copy = Object.create(preserveObjectPrototype ? prototype : null);
    copies.set(input, copy);
    active.add(input);
    for (const key of keys) {
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(input, key);
      } catch (_) {
        return invalid();
      }
      if (!descriptor || !descriptor.enumerable
          || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
          || Object.prototype.hasOwnProperty.call(descriptor, 'get')
          || Object.prototype.hasOwnProperty.call(descriptor, 'set')) return invalid();
      Object.defineProperty(copy, key, {
        value: clone(descriptor.value, depth + 1),
        enumerable: true,
        writable: false,
        configurable: false
      });
    }
    active.delete(input);
    return Object.freeze(copy);
  };
  try {
    return clone(value);
  } catch (error) {
    // Never inspect a caller-thrown value: it may itself be a Proxy or expose
    // a hostile code getter. Only errors created by this snapshotter pass.
    if (error !== null && (typeof error === 'object' || typeof error === 'function')
        && WPR_SNAPSHOT_ERRORS.has(error)) throw error;
    return invalid();
  }
}

// Feature vectors prepared from an exact, validated provider implementation
// are immutable and may be shared across the policy-bound WPR models.
const PREPARED_WPR_FEATURE_VECTORS = new WeakSet();
const VALIDATED_WPR_NUMERIC_FEATURE_VECTORS = new WeakSet();
function exactKeys(value, expected, label) {
  if (!isRecord(value) || Object.keys(value).sort().join('|') !== expected.slice().sort().join('|')) {
    fail(label + ' must contain exactly: ' + expected.join(', '), 'WPR_RUNTIME_SCHEMA_INVALID');
  }
}
function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a nonempty string');
  return value.trim();
}
function sha(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail(label + ' must be a SHA-256 digest', 'WPR_RUNTIME_DIGEST_INVALID');
  }
  return value.toLowerCase();
}
function finite(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(label + ' must be a finite number', 'WPR_RUNTIME_FEATURE_INVALID');
  }
  return value;
}
function same(left, right) {
  return stable(left) === stable(right);
}
function sortedUnique(values) {
  return [...new Set(values)].sort();
}
function validateCursor(value, label = 'decisionCursor') {
  exactKeys(value, ['turnNo', 'actionIndex', 'eventOrder'], label);
  for (const field of ['turnNo', 'actionIndex', 'eventOrder']) {
    if (!Number.isSafeInteger(value[field]) || value[field] < 0) {
      fail(label + '.' + field + ' must be a nonnegative safe integer', 'WPR_RUNTIME_DECISION_CURSOR_INVALID');
    }
  }
  return { turnNo: value.turnNo, actionIndex: value.actionIndex, eventOrder: value.eventOrder };
}
function validateDecisionPoint(value) {
  exactKeys(value, [
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ], 'decisionPointIdentity');
  if (value.schema !== R558_DECISION_POINT_SCHEMA) {
    fail('decisionPointIdentity schema is unsupported', 'WPR_RUNTIME_DECISION_POINT_INVALID');
  }
  const candidateCount = value.candidateCount;
  if (!Number.isSafeInteger(candidateCount) || candidateCount < 1 || candidateCount > 512) {
    fail('decisionPointIdentity.candidateCount must be from 1 through 512', 'WPR_RUNTIME_DECISION_POINT_INVALID');
  }
  return Object.freeze({
    schema: R558_DECISION_POINT_SCHEMA,
    actorId: text(value.actorId, 'decisionPointIdentity.actorId'),
    side: text(value.side, 'decisionPointIdentity.side'),
    decisionCursor: Object.freeze(validateCursor(value.decisionCursor)),
    rootStateSha256: sha(value.rootStateSha256, 'decisionPointIdentity.rootStateSha256'),
    candidateSetSha256: sha(value.candidateSetSha256, 'decisionPointIdentity.candidateSetSha256'),
    candidateCount
  });
}
function validateFeatureProviderIdentity(identity, identitySha256, label = 'featureProviderIdentity') {
  exactKeys(identity, ['schema', 'id', 'version', 'configSha256', 'sourceSha256'], label);
  if (identity.schema !== R273_FEATURE_PROVIDER_IDENTITY_SCHEMA) {
    fail(label + ' schema is unsupported', 'WPR_RUNTIME_FEATURE_PROVIDER_INVALID');
  }
  const normalized = {
    schema: R273_FEATURE_PROVIDER_IDENTITY_SCHEMA,
    id: text(identity.id, label + '.id'),
    version: text(identity.version, label + '.version'),
    configSha256: sha(identity.configSha256, label + '.configSha256'),
    sourceSha256: sha(identity.sourceSha256, label + '.sourceSha256')
  };
  const expected = sha256Hex(normalized);
  if (sha(identitySha256, label + 'Sha256') !== expected) {
    fail(label + ' digest does not match its descriptor', 'WPR_RUNTIME_FEATURE_PROVIDER_DIGEST_MISMATCH');
  }
  return { identity: Object.freeze(normalized), identitySha256: expected };
}
function validateOwnPolicyIdentity(value, label = 'policyIdentity') {
  exactKeys(value, ['id', 'version', 'configSha256'], label);
  return Object.freeze({
    id: text(value.id, label + '.id'),
    version: text(value.version, label + '.version'),
    configSha256: sha(value.configSha256, label + '.configSha256')
  });
}
function validateOpponentPolicyIdentity(value, label = 'opponentPolicyIdentity') {
  return validateOwnPolicyIdentity(value, label);
}
function validateSimulatorIdentity(value, label = 'simulatorIdentity') {
  exactKeys(value, ['id', 'version', 'configSha256', 'sourceSha256'], label);
  return Object.freeze({
    id: text(value.id, label + '.id'),
    version: text(value.version, label + '.version'),
    configSha256: sha(value.configSha256, label + '.configSha256'),
    sourceSha256: sha(value.sourceSha256, label + '.sourceSha256')
  });
}
function validateWorldIdentity(value, label = 'worldIdentity') {
  exactKeys(value, [
    'worldId', 'worldStateSha256', 'evidenceClass', 'evidenceRef',
    'evidenceSha256', 'beliefProviderIdentity', 'knownnessSha256'
  ], label);
  if (!R558_WORLD_EVIDENCE_CLASSES.includes(value.evidenceClass)) {
    fail(label + '.evidenceClass is unsupported', 'WPR_RUNTIME_WORLD_EVIDENCE_INVALID');
  }
  exactKeys(value.beliefProviderIdentity, ['id', 'version', 'configSha256', 'sourceSha256'],
    label + '.beliefProviderIdentity');
  const beliefProviderIdentity = Object.freeze({
    id: text(value.beliefProviderIdentity.id, label + '.beliefProviderIdentity.id'),
    version: text(value.beliefProviderIdentity.version, label + '.beliefProviderIdentity.version'),
    configSha256: sha(value.beliefProviderIdentity.configSha256, label + '.beliefProviderIdentity.configSha256'),
    sourceSha256: sha(value.beliefProviderIdentity.sourceSha256, label + '.beliefProviderIdentity.sourceSha256')
  });
  return Object.freeze({
    worldId: text(value.worldId, label + '.worldId'),
    worldStateSha256: sha(value.worldStateSha256, label + '.worldStateSha256'),
    evidenceClass: value.evidenceClass,
    evidenceRef: text(value.evidenceRef, label + '.evidenceRef'),
    evidenceSha256: sha(value.evidenceSha256, label + '.evidenceSha256'),
    beliefProviderIdentity,
    knownnessSha256: sha(value.knownnessSha256, label + '.knownnessSha256')
  });
}
function validateWprTrainerOptions(value) {
  exactKeys(value, ['epochs', 'learningRate', 'lambda'], 'model.trainerOptions');
  if (!Number.isSafeInteger(value.epochs) || value.epochs < 1
      || !(typeof value.learningRate === 'number' && Number.isFinite(value.learningRate) && value.learningRate > 0)
      || !(typeof value.lambda === 'number' && Number.isFinite(value.lambda) && value.lambda >= 0)) {
    fail('model.trainerOptions are invalid', 'WPR_RUNTIME_MODEL_INVALID');
  }
  return { epochs: value.epochs, learningRate: value.learningRate, lambda: value.lambda };
}
function validateWprModel(model) {
  if (!isRecord(model) || model.kind !== 'engine_self_play_wpr'
      || ![6, 7].includes(model.version)) {
    fail('unsupported WPR model; version 6 or full-simulator-identity version 7 is required',
      'WPR_RUNTIME_MODEL_VERSION_UNSUPPORTED');
  }
  const simulatorIdentityBound = model.version === 7;
  const hasSimulatorIdentity = Object.prototype.hasOwnProperty.call(model, 'simulatorIdentity');
  const hasSimulatorIdentitySha256 = Object.prototype.hasOwnProperty.call(model, 'simulatorIdentitySha256');
  let simulatorIdentity = null;
  let simulatorIdentitySha256 = null;
  if (simulatorIdentityBound) {
    if (!hasSimulatorIdentity || !hasSimulatorIdentitySha256) {
      fail('WPR v7 requires the full four-field R173 semantic simulator identity',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_REQUIRED');
    }
    simulatorIdentity = validateSimulatorIdentity(
      model.simulatorIdentity, 'model.simulatorIdentity'
    );
    simulatorIdentitySha256 = sha(model.simulatorIdentitySha256, 'model.simulatorIdentitySha256');
    if (simulatorIdentity.version !== model.simulatorVersion
        || simulatorIdentitySha256 !== sha256Hex(simulatorIdentity)) {
      fail('WPR v7 simulator identity digest/version mismatch',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
    }
  } else if (hasSimulatorIdentity || hasSimulatorIdentitySha256) {
    fail('WPR v6 cannot carry full simulator identity without retraining as v7',
      'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MISMATCH');
  }
  if (model.outcomeTarget !== WPR_MODEL_OUTCOME_TARGET || model.drawTreatment !== WPR_MODEL_DRAW_TREATMENT) {
    fail('WPR model outcome/draw contract is invalid', 'WPR_RUNTIME_MODEL_OUTCOME_CONTRACT_INVALID');
  }
  const counts = model.trainingOutcomeCounts;
  const countKeys = ['totalRollouts', 'decisiveRollouts', 'drawRollouts', 'policySideWins', 'opponentSideWins'];
  if (!isRecord(counts) || Object.keys(counts).sort().join('|') !== countKeys.slice().sort().join('|')
      || countKeys.some(key => !Number.isSafeInteger(counts[key]) || counts[key] < 0)
      || counts.totalRollouts !== model.trainingRolloutCount
      || counts.totalRollouts !== counts.decisiveRollouts + counts.drawRollouts
      || counts.decisiveRollouts !== counts.policySideWins + counts.opponentSideWins
      || counts.decisiveRollouts < 20 || counts.policySideWins < 1 || counts.opponentSideWins < 1) {
    fail('WPR model training outcome counts are inconsistent', 'WPR_RUNTIME_MODEL_OUTCOME_COUNTS_INVALID');
  }
  const policyIdentity = {
    id: text(model.policyId, 'model.policyId'),
    version: text(model.policyVersion, 'model.policyVersion'),
    configSha256: sha(model.policyConfigSha256, 'model.policyConfigSha256')
  };
  const simulatorVersion = text(model.simulatorVersion, 'model.simulatorVersion');
  const clusters = model.trainingInitialStateClusters;
  const hashes = model.trainingInitialStateHashes;
  if (!Array.isArray(clusters) || clusters.length < 5
      || !Number.isSafeInteger(model.trainingDecisiveInitialStateClusterCount)
      || model.trainingDecisiveInitialStateClusterCount < 5
      || model.trainingDecisiveInitialStateClusterCount > clusters.length
      || !Number.isSafeInteger(model.trainingDrawOnlyInitialStateClusterCount)
      || model.trainingDrawOnlyInitialStateClusterCount < 0
      || model.trainingDecisiveInitialStateClusterCount + model.trainingDrawOnlyInitialStateClusterCount !== clusters.length
      || !/^[a-f0-9]{64}$/i.test(model.trainingDecisiveInitialStateClustersSha256 || '')
      || clusters.some(value => typeof value !== 'string' || !value.trim())
      || new Set(clusters).size !== clusters.length
      || !Array.isArray(hashes) || hashes.length < 1
      || hashes.some(value => !/^[a-f0-9]{64}$/i.test(value))
      || new Set(hashes.map(value => value.toLowerCase())).size !== hashes.length
      || !/^[a-f0-9]{64}$/i.test(model.trainingRowsSha256 || '')) {
    fail('WPR model training root/cluster provenance is invalid', 'WPR_RUNTIME_MODEL_PROVENANCE_INVALID');
  }
  const rootIdentities = model.trainingRootIdentities;
  const rootIdentitiesValid = rootIdentities === undefined || (
    Array.isArray(rootIdentities)
    && rootIdentities.length === hashes.length
    && rootIdentities.every(row => row && /^[a-f0-9]{64}$/i.test(row.initialStateSha256 || '')
      && typeof row.cluster === 'string' && row.cluster.length > 0 && clusters.includes(row.cluster))
    && new Set(rootIdentities.map(row => row.initialStateSha256.toLowerCase())).size === rootIdentities.length
    && same(rootIdentities.map(row => row.initialStateSha256.toLowerCase()),
      rootIdentities.map(row => row.initialStateSha256.toLowerCase()).sort())
    && same(rootIdentities.map(row => row.initialStateSha256.toLowerCase()),
      hashes.map(value => value.toLowerCase()).sort())
    && same(sortedUnique(rootIdentities.map(row => row.cluster)), clusters.slice().sort())
  );
  if (!rootIdentitiesValid) fail('WPR model root-to-cluster mapping is invalid', 'WPR_RUNTIME_MODEL_ROOT_IDENTITY_INVALID');
  if (!Array.isArray(model.featureNames) || !model.featureNames.length
      || model.featureNames.some(name => typeof name !== 'string' || !name.trim())
      || new Set(model.featureNames).size !== model.featureNames.length
      || !Array.isArray(model.coefficients) || model.coefficients.length !== model.featureNames.length + 1
      || model.coefficients.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    fail('WPR model feature/coefficients are invalid', 'WPR_RUNTIME_MODEL_FEATURE_SCHEMA_INVALID');
  }
  const provider = validateFeatureProviderIdentity(
    model.rolloutFeatureProviderIdentity, model.rolloutFeatureProviderIdentitySha256, 'model.rolloutFeatureProviderIdentity'
  );
  const trainerOptions = Object.prototype.hasOwnProperty.call(model, 'trainerOptions')
    ? validateWprTrainerOptions(model.trainerOptions) : null;
  const core = {
    policyId: model.policyId,
    policyVersion: model.policyVersion,
    policyConfigSha256: model.policyConfigSha256,
    simulatorVersion,
    ...(simulatorIdentityBound ? { simulatorIdentity, simulatorIdentitySha256 } : {}),
    rolloutFeatureProviderIdentity: provider.identity,
    rolloutFeatureProviderIdentitySha256: provider.identitySha256,
    featureNames: model.featureNames,
    coefficients: model.coefficients,
    outcomeTarget: model.outcomeTarget,
    drawTreatment: model.drawTreatment,
    trainingOutcomeCounts: model.trainingOutcomeCounts,
    trainingDecisiveInitialStateClusterCount: model.trainingDecisiveInitialStateClusterCount,
    trainingDecisiveInitialStateClustersSha256: model.trainingDecisiveInitialStateClustersSha256,
    trainingDrawOnlyInitialStateClusterCount: model.trainingDrawOnlyInitialStateClusterCount,
    trainingRowsSha256: model.trainingRowsSha256,
    trainingInitialStateClusters: clusters,
    trainingInitialStateHashes: hashes,
    ...(rootIdentities ? { trainingRootIdentities: rootIdentities } : {}),
    ...(trainerOptions ? { trainerOptions } : {})
  };
  if (sha(model.modelSha256, 'model.modelSha256') !== sha256Hex(core)) {
    fail('WPR model digest does not match its training/provenance payload', 'WPR_RUNTIME_MODEL_DIGEST_MISMATCH');
  }
  return Object.freeze({
    modelSha256: model.modelSha256,
    trainingRowsSha256: model.trainingRowsSha256,
    policyIdentity: Object.freeze(policyIdentity),
    modelVersion: model.version,
    simulatorVersion,
    simulatorIdentity,
    simulatorIdentitySha256,
    featureNames: Object.freeze(model.featureNames.slice()),
    trainingInitialStateClusters: Object.freeze(clusters.slice().sort()),
    trainingInitialStateHashes: Object.freeze(hashes.map(value => value.toLowerCase()).sort()),
    trainingRootIdentities: rootIdentities ? Object.freeze(rootIdentities.map(row => Object.freeze({ ...row }))) : null,
    trainerOptions: trainerOptions ? Object.freeze({ ...trainerOptions }) : null,
    featureProviderIdentity: provider.identity,
    featureProviderIdentitySha256: provider.identitySha256
  });
}
function validatePopulationContract(contract) {
  const identityBound = isRecord(contract) && contract.schema === R419_POPULATION_SCHEMA_V2;
  if (!isRecord(contract) || (!identityBound && contract.schema !== R419_POPULATION_SCHEMA)) {
    fail('R419 v1 or full-simulator-identity v2 WPR population contract is required',
      'WPR_RUNTIME_POPULATION_CONTRACT_INVALID');
  }
  const populationId = text(contract.populationId, 'populationContract.populationId');
  const populations = [
    'engine_vs_defense_ai',
    'engine_plus_game_ai_teammates_vs_defense_ai',
    'engine_vs_engine'
  ];
  if (!populations.includes(populationId)) fail('WPR populationId is unsupported');
  if (!['1v1', '5v5'].includes(contract.matchMode)) fail('WPR population matchMode must be 1v1 or 5v5');
  if (contract.sourceKind !== 'engine_simulator' || contract.labelSource !== 'engine_terminal_outcome'
      || contract.seedProtocol !== 'deterministic_no_luck') {
    fail('WPR population source/label/seed contract is unsupported');
  }
  const policyIdentity = {
    id: text(contract.policyId, 'populationContract.policyId'),
    version: text(contract.policyVersion, 'populationContract.policyVersion'),
    configSha256: sha(contract.policyConfigSha256, 'populationContract.policyConfigSha256')
  };
  const simulatorVersion = text(contract.simulatorVersion, 'populationContract.simulatorVersion');
  let simulatorIdentity = null;
  let simulatorIdentitySha256 = null;
  if (identityBound) {
    simulatorIdentity = validateSimulatorIdentity(
      contract.simulatorIdentity, 'populationContract.simulatorIdentity'
    );
    simulatorIdentitySha256 = sha(contract.simulatorIdentitySha256,
      'populationContract.simulatorIdentitySha256');
    if (simulatorIdentity.version !== simulatorVersion
        || simulatorIdentitySha256 !== sha256Hex(simulatorIdentity)) {
      fail('R419 v2 population simulator identity digest/version mismatch',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
    }
  } else if (Object.prototype.hasOwnProperty.call(contract, 'simulatorIdentity')
      || Object.prototype.hasOwnProperty.call(contract, 'simulatorIdentitySha256')) {
    fail('R419 v1 cannot carry full simulator identity; use v2',
      'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MISMATCH');
  }
  const opponentPolicyIdentity = {
    id: text(contract.opponentPolicyId, 'populationContract.opponentPolicyId'),
    version: text(contract.opponentPolicyVersion, 'populationContract.opponentPolicyVersion'),
    configSha256: sha(contract.opponentPolicyConfigSha256, 'populationContract.opponentPolicyConfigSha256')
  };
  const teammatePolicyIdentity = {
    id: contract.teammatePolicyId == null ? null : text(contract.teammatePolicyId, 'populationContract.teammatePolicyId'),
    version: contract.teammatePolicyVersion == null ? null : text(contract.teammatePolicyVersion, 'populationContract.teammatePolicyVersion'),
    configSha256: contract.teammatePolicyConfigSha256 == null ? null : sha(contract.teammatePolicyConfigSha256, 'populationContract.teammatePolicyConfigSha256')
  };
  if ((teammatePolicyIdentity.id === null) !== (teammatePolicyIdentity.version === null)
      || (teammatePolicyIdentity.id === null) !== (teammatePolicyIdentity.configSha256 === null)) {
    fail('WPR teammate policy identity fields must be supplied together');
  }
  if (opponentPolicyIdentity.id === policyIdentity.id && populationId !== 'engine_vs_engine') {
    fail('WPR opponent policy must differ from the candidate policy outside Engine-vs-Engine');
  }
  const normalizeController = (value, label) => {
    exactKeys(value, ['engine', 'gameAi', 'player'], label);
    const result = {};
    for (const key of ['engine', 'gameAi', 'player']) {
      if (!Number.isSafeInteger(value[key]) || value[key] < 0) fail(label + '.' + key + ' must be a nonnegative safe integer');
      result[key] = value[key];
    }
    return Object.freeze(result);
  };
  exactKeys(contract.controllerCounts, ['ally', 'enemy'], 'populationContract.controllerCounts');
  const controllerCounts = Object.freeze({
    ally: normalizeController(contract.controllerCounts.ally, 'populationContract.controllerCounts.ally'),
    enemy: normalizeController(contract.controllerCounts.enemy, 'populationContract.controllerCounts.enemy')
  });
  const expectedSlots = contract.matchMode === '1v1' ? 1 : 5;
  if (['ally', 'enemy'].some(side =>
    controllerCounts[side].engine + controllerCounts[side].gameAi + controllerCounts[side].player !== expectedSlots)) {
    fail('WPR controllerCounts do not match the declared match mode');
  }
  exactKeys(contract.startingAliveCounts, ['ally', 'enemy'], 'populationContract.startingAliveCounts');
  const startingAliveCounts = {};
  for (const side of ['ally', 'enemy']) {
    const value = contract.startingAliveCounts[side];
    if (!Number.isSafeInteger(value) || value < 1 || value > expectedSlots) {
      fail('WPR startingAliveCounts.' + side + ' is outside the declared roster');
    }
    startingAliveCounts[side] = value;
  }
  const a = controllerCounts.ally, e = controllerCounts.enemy;
  if (populationId === 'engine_vs_defense_ai') {
    if (a.engine !== expectedSlots || a.gameAi !== 0 || a.player !== 0
        || e.engine !== 0 || e.gameAi !== expectedSlots || e.player !== 0
        || teammatePolicyIdentity.id !== null) fail('engine_vs_defense_ai population controller roles are invalid');
  } else if (populationId === 'engine_plus_game_ai_teammates_vs_defense_ai') {
    if (a.engine !== 1 || a.gameAi !== expectedSlots - 1 || a.player !== 0
        || e.engine !== 0 || e.gameAi !== expectedSlots || e.player !== 0
        || teammatePolicyIdentity.id === null) fail('hybrid Engine/game-AI population controller roles are invalid');
  } else if (populationId === 'engine_vs_engine') {
    if (a.engine < 1 || e.engine < 1 || a.gameAi || a.player || e.gameAi || e.player
        || teammatePolicyIdentity.id !== null) fail('engine_vs_engine population controller roles are invalid');
  }
  const normalized = Object.freeze({
    schema: identityBound ? R419_POPULATION_SCHEMA_V2 : R419_POPULATION_SCHEMA,
    populationId,
    matchMode: contract.matchMode,
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId: policyIdentity.id,
    policyVersion: policyIdentity.version,
    policyConfigSha256: policyIdentity.configSha256,
    simulatorVersion,
    ...(identityBound ? { simulatorIdentity, simulatorIdentitySha256 } : {}),
    opponentPolicyId: opponentPolicyIdentity.id,
    opponentPolicyVersion: opponentPolicyIdentity.version,
    opponentPolicyConfigSha256: opponentPolicyIdentity.configSha256,
    teammatePolicyId: teammatePolicyIdentity.id,
    teammatePolicyVersion: teammatePolicyIdentity.version,
    teammatePolicyConfigSha256: teammatePolicyIdentity.configSha256,
    controllerCounts,
    startingAliveCounts: Object.freeze(startingAliveCounts)
  });
  return {
    contract: normalized,
    sha256: sha256Hex(normalized),
    policyIdentity: Object.freeze(policyIdentity),
    opponentPolicyIdentity: Object.freeze(opponentPolicyIdentity),
    simulatorVersion,
    simulatorIdentity,
    simulatorIdentitySha256,
    identityBound
  };
}
function sigmoid(value) {
  if (value >= 0) {
    const exp = Math.exp(-value);
    return 1 / (1 + exp);
  }
  const exp = Math.exp(value);
  return exp / (1 + exp);
}
function probabilityLogit(value) {
  const p = Math.min(1 - 1e-6, Math.max(1e-6, value));
  return Math.log(p / (1 - p));
}
function validateCalibrationArtifact(calibration, modelIdentity) {
  if (!isRecord(calibration) || calibration.version !== 2
      || !['cluster_cross_fitted_platt', 'cluster_cross_fitted_isotonic', 'cluster_cross_fitted_identity_fallback'].includes(calibration.kind)) {
    fail('cross-fitted WPR calibration artifact is required', 'WPR_RUNTIME_CALIBRATION_INVALID');
  }
  const body = { ...calibration };
  delete body.calibrationSha256;
  if (sha(calibration.calibrationSha256, 'calibration.calibrationSha256') !== sha256Hex(body)) {
    fail('WPR calibration artifact digest mismatch', 'WPR_RUNTIME_CALIBRATION_DIGEST_MISMATCH');
  }
  if (!Array.isArray(calibration.trainingClusters) || calibration.trainingClusters.length < 2
      || calibration.trainingClusters.some(row => typeof row !== 'string' || !row.trim())
      || new Set(calibration.trainingClusters).size !== calibration.trainingClusters.length
      || !Array.isArray(calibration.trainingInitialStateHashes) || calibration.trainingInitialStateHashes.length < 1
      || calibration.trainingInitialStateHashes.some(value => !/^[a-f0-9]{64}$/i.test(value))
      || !Array.isArray(calibration.trainingRootIdentities)
      || calibration.trainingRootIdentities.length !== calibration.trainingInitialStateHashes.length) {
    fail('WPR calibration training provenance is invalid', 'WPR_RUNTIME_CALIBRATION_PROVENANCE_INVALID');
  }
  const trainingRoots = calibration.trainingRootIdentities;
  if (trainingRoots.some(row => !isRecord(row) || !calibration.trainingClusters.includes(row.cluster)
      || !/^[a-f0-9]{64}$/i.test(row.initialStateSha256 || ''))
      || new Set(trainingRoots.map(row => row.initialStateSha256.toLowerCase())).size !== trainingRoots.length
      || !same(sortedUnique(trainingRoots.map(row => row.cluster)), calibration.trainingClusters.slice().sort())
      || !same(trainingRoots.map(row => row.initialStateSha256.toLowerCase()).sort(),
        calibration.trainingInitialStateHashes.map(value => value.toLowerCase()).sort())) {
    fail('WPR calibration training roots do not reconcile to clusters/hashes', 'WPR_RUNTIME_CALIBRATION_PROVENANCE_INVALID');
  }
  if (!same(calibration.trainingClusters.slice().sort(), modelIdentity.trainingInitialStateClusters)
      || !same(calibration.trainingInitialStateHashes.map(value => value.toLowerCase()).sort(),
        modelIdentity.trainingInitialStateHashes)
      || !same(trainingRoots, modelIdentity.trainingRootIdentities)) {
    fail('WPR calibration training roots differ from the model training population',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  const provider = validateFeatureProviderIdentity(
    calibration.rolloutFeatureProviderIdentity, calibration.rolloutFeatureProviderIdentitySha256,
    'calibration.rolloutFeatureProviderIdentity'
  );
  if (provider.identitySha256 !== modelIdentity.featureProviderIdentitySha256
      || !same(provider.identity, modelIdentity.featureProviderIdentity)) {
    fail('WPR calibration feature provider differs from the model', 'WPR_RUNTIME_FEATURE_PROVIDER_MISMATCH');
  }
  if (!Number.isSafeInteger(calibration.foldCount) || calibration.foldCount < 2 || calibration.foldCount > 5
      || !Number.isSafeInteger(calibration.outOfFoldCount) || calibration.outOfFoldCount < 20
      || !/^[a-f0-9]{64}$/i.test(calibration.outOfFoldSha256 || '')) {
    fail('WPR calibration out-of-fold provenance is invalid', 'WPR_RUNTIME_CALIBRATION_PROVENANCE_INVALID');
  }
  const binding = calibration.modelBinding;
  const simulatorIdentityBound = modelIdentity.modelVersion === 7;
  const expectedModelBindingSchema = simulatorIdentityBound
    ? R369_CALIBRATION_MODEL_BINDING_SCHEMA_V2
    : R369_CALIBRATION_MODEL_BINDING_SCHEMA;
  if (!isRecord(binding) || binding.schema !== expectedModelBindingSchema) {
    fail('WPR calibration model-binding schema does not match the WPR v6/v7 simulator identity contract',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  if (simulatorIdentityBound) {
    const bindingSimulatorIdentity = validateSimulatorIdentity(
      binding.simulatorIdentity, 'calibration.modelBinding.simulatorIdentity'
    );
    const bindingSimulatorIdentitySha256 = sha(
      binding.simulatorIdentitySha256, 'calibration.modelBinding.simulatorIdentitySha256'
    );
    if (!same(bindingSimulatorIdentity, modelIdentity.simulatorIdentity)
        || bindingSimulatorIdentitySha256 !== modelIdentity.simulatorIdentitySha256
        || bindingSimulatorIdentitySha256 !== sha256Hex(bindingSimulatorIdentity)
        || binding.simulatorVersion !== bindingSimulatorIdentity.version) {
      fail('WPR calibration model binding differs from the exact four-field R173 simulator identity',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
    }
  } else if (Object.prototype.hasOwnProperty.call(binding, 'simulatorIdentity')
      || Object.prototype.hasOwnProperty.call(binding, 'simulatorIdentitySha256')) {
    fail('WPR v6 calibration cannot claim a full R173 semantic simulator identity',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  const bindingBody = { ...binding };
  delete bindingBody.bindingSha256;
  if (sha(binding.bindingSha256, 'calibration.modelBinding.bindingSha256') !== sha256Hex(bindingBody)) {
    fail('WPR calibration model-binding digest mismatch', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  const requiredBindingDigests = [
    'modelSha256', 'trainingRowsSha256', 'trainingRootIdentitiesSha256',
    'featureNamesSha256', 'trainerOptionsSha256', 'rolloutFeatureProviderIdentitySha256',
    'foldAssignmentsSha256'
  ];
  for (const key of requiredBindingDigests) sha(binding[key], 'calibration.modelBinding.' + key);
  if (!Number.isInteger(binding.foldCount) || binding.foldCount !== calibration.foldCount
      || !Array.isArray(binding.trainingInitialStateClusters)
      || !Array.isArray(binding.trainingInitialStateHashes)
      || !Array.isArray(binding.trainingRootIdentities)
      || !Array.isArray(binding.featureNames)
      || !Array.isArray(binding.foldAssignments)
      || !isRecord(binding.policyIdentity)
      || !isRecord(binding.trainerOptions)
      || !isRecord(binding.evaluatorIdentity)
      || binding.simulatorVersion !== modelIdentity.simulatorVersion) {
    fail('WPR calibration model-binding metadata is invalid', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  const bindingPolicy = validateOwnPolicyIdentity(binding.policyIdentity, 'calibration.modelBinding.policyIdentity');
  if (!same(bindingPolicy, modelIdentity.policyIdentity)
      || binding.modelSha256 !== modelIdentity.modelSha256
      || binding.trainingRowsSha256 !== modelIdentity.trainingRowsSha256
      || !same(binding.featureNames, modelIdentity.featureNames)) {
    fail('WPR calibration model binding differs from the WPR weights/schema', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  const bindingProvider = validateFeatureProviderIdentity(
    binding.rolloutFeatureProviderIdentity, binding.rolloutFeatureProviderIdentitySha256,
    'calibration.modelBinding.rolloutFeatureProviderIdentity'
  );
  if (bindingProvider.identitySha256 !== modelIdentity.featureProviderIdentitySha256
      || !same(bindingProvider.identity, modelIdentity.featureProviderIdentity)
      || sha(binding.rolloutFeatureProviderIdentitySha256, 'calibration.modelBinding.rolloutFeatureProviderIdentitySha256')
        !== modelIdentity.featureProviderIdentitySha256) {
    fail('WPR calibration model binding feature provider differs from the model', 'WPR_RUNTIME_FEATURE_PROVIDER_MISMATCH');
  }
  if (sha(binding.trainingRootIdentitiesSha256, 'calibration.modelBinding.trainingRootIdentitiesSha256')
        !== sha256Hex(binding.trainingRootIdentities)
      || sha(binding.featureNamesSha256, 'calibration.modelBinding.featureNamesSha256')
        !== sha256Hex(binding.featureNames)
      || sha(binding.trainerOptionsSha256, 'calibration.modelBinding.trainerOptionsSha256')
        !== sha256Hex(binding.trainerOptions)
      || sha(binding.foldAssignmentsSha256, 'calibration.modelBinding.foldAssignmentsSha256')
        !== sha256Hex(binding.foldAssignments)) {
    fail('WPR calibration model-binding component digest mismatch', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  if (!same(binding.trainingInitialStateClusters.slice().sort(), modelIdentity.trainingInitialStateClusters)
      || !same(binding.trainingInitialStateHashes.map(value => value.toLowerCase()).sort(),
        modelIdentity.trainingInitialStateHashes)
      || !same(binding.trainingRootIdentities, modelIdentity.trainingRootIdentities)
      || (modelIdentity.trainerOptions && !same(binding.trainerOptions, modelIdentity.trainerOptions))) {
    fail('WPR calibration model-binding training provenance differs from the model',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  const evaluatorIdentity = binding.evaluatorIdentity;
  if (!isRecord(evaluatorIdentity)
      || evaluatorIdentity.schema !== 'veyra.r369.wpr_calibration_evaluator_identity.v2'
      || evaluatorIdentity.id !== 'engine_learning_pipeline.r369.cross_fitted_wpr_calibration'
      || evaluatorIdentity.version !== 2
      || !/^[a-f0-9]{64}$/i.test(evaluatorIdentity.implementationSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(evaluatorIdentity.identitySha256 || '')) {
    fail('WPR calibration evaluator implementation identity is invalid',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  if (!Array.isArray(binding.foldAssignments)
      || binding.foldAssignments.some(row => !isRecord(row)
        || !modelIdentity.trainingInitialStateClusters.includes(row.cluster)
        || !Number.isSafeInteger(row.foldIndex) || row.foldIndex < 0 || row.foldIndex >= binding.foldCount)
      || new Set(binding.foldAssignments.map(row => row.cluster)).size !== modelIdentity.trainingInitialStateClusters.length
      || binding.foldAssignments.length !== modelIdentity.trainingInitialStateClusters.length) {
    fail('WPR calibration fold assignments do not cover the exact training clusters',
      'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_INVALID');
  }
  const modelBindingCore = { ...binding };
  delete modelBindingCore.bindingSha256;
  // The inner binding digest was checked above. The source training module separately
  // validates the R369 evaluator identity against its implementation manifest.
  if (binding.calibrationMethod !== (calibration.kind === 'cluster_cross_fitted_isotonic' ? 'isotonic' : 'platt')
      || !same(binding.trainingInitialStateClusters, calibration.trainingClusters)
      || !same(binding.trainingInitialStateHashes, calibration.trainingInitialStateHashes)
      || !same(binding.trainingRootIdentities, calibration.trainingRootIdentities)
      || !same(binding.featureNames, modelIdentity.featureNames)
      || !same(binding.rolloutFeatureProviderIdentity, modelIdentity.featureProviderIdentity)
      || !same(binding.foldAssignments, calibration.foldAssignments)) {
    fail('WPR calibration artifact differs from its bound training roots/features', 'WPR_RUNTIME_CALIBRATION_MODEL_BINDING_MISMATCH');
  }
  if (calibration.kind === 'cluster_cross_fitted_platt') {
    if (!isRecord(calibration.coefficients)
        || !Number.isFinite(calibration.coefficients.intercept)
        || !Number.isFinite(calibration.coefficients.slope)
        || calibration.coefficients.slope < 0) {
      fail('WPR Platt calibration coefficients are invalid', 'WPR_RUNTIME_CALIBRATION_INVALID');
    }
  } else if (calibration.kind === 'cluster_cross_fitted_isotonic') {
    if (!Array.isArray(calibration.knots) || calibration.knots.length < 2
        || calibration.knots.some((row, index) => !isRecord(row)
          || !Number.isFinite(row.x) || !Number.isFinite(row.p) || row.p <= 0 || row.p >= 1
          || (index > 0 && !(calibration.knots[index - 1].x < row.x
            && calibration.knots[index - 1].p <= row.p)))) {
      fail('WPR isotonic calibration knots are invalid', 'WPR_RUNTIME_CALIBRATION_INVALID');
    }
  } else if (calibration.fallbackReason !== 'negative_platt_slope_would_reverse_raw_model_ranking') {
    fail('WPR calibration identity fallback reason is invalid', 'WPR_RUNTIME_CALIBRATION_INVALID');
  }
  return Object.freeze({
    kind: calibration.kind,
    version: calibration.version,
    calibrationSha256: calibration.calibrationSha256,
    outOfFoldCount: calibration.outOfFoldCount
  });
}
function verifyCalibrationBinding(binding, modelIdentity, domain) {
  const expectedBindingSchema = domain.identityBound
    ? R419_CALIBRATION_BINDING_SCHEMA_V2 : R419_CALIBRATION_BINDING_SCHEMA;
  if (!isRecord(binding) || binding.schema !== expectedBindingSchema) {
    fail('population-bound WPR calibration envelope version does not match the R419 simulator identity contract',
      'WPR_RUNTIME_CALIBRATION_BINDING_INVALID');
  }
  const calibrationIdentity = validateCalibrationArtifact(binding.calibration, modelIdentity);
  const clusters = sortedUnique(modelIdentity.trainingInitialStateClusters);
  if (binding.modelSha256 !== modelIdentity.modelSha256
      || binding.trainingRowsSha256 !== modelIdentity.trainingRowsSha256
      || binding.featureNamesSha256 !== sha256Hex(modelIdentity.featureNames)
      || binding.populationContractSha256 !== domain.sha256
      || !same(binding.trainingInitialStateClusters, clusters)
      || binding.calibrationSha256 !== calibrationIdentity.calibrationSha256
      || (domain.identityBound && (
        !same(binding.simulatorIdentity, domain.simulatorIdentity)
        || binding.simulatorIdentitySha256 !== domain.simulatorIdentitySha256
        || binding.simulatorIdentitySha256 !== sha256Hex(binding.simulatorIdentity)
      ))
      || (!domain.identityBound && (
        Object.prototype.hasOwnProperty.call(binding, 'simulatorIdentity')
        || Object.prototype.hasOwnProperty.call(binding, 'simulatorIdentitySha256')
      ))
      || !same(sortedUnique(binding.calibration.trainingClusters), clusters)) {
    fail('WPR calibration binding differs from its exact model/population/training roots',
      'WPR_RUNTIME_CALIBRATION_BINDING_MISMATCH');
  }
  const core = {
    schema: expectedBindingSchema,
    modelSha256: binding.modelSha256,
    trainingRowsSha256: binding.trainingRowsSha256,
    featureNamesSha256: binding.featureNamesSha256,
    populationContractSha256: binding.populationContractSha256,
    trainingInitialStateClusters: binding.trainingInitialStateClusters,
    ...(domain.identityBound ? {
      simulatorIdentity: binding.simulatorIdentity,
      simulatorIdentitySha256: binding.simulatorIdentitySha256
    } : {}),
    calibrationSha256: binding.calibrationSha256
  };
  if (sha256Hex(core) !== sha(binding.bindingSha256, 'calibrationBinding.bindingSha256')) {
    fail('WPR calibration binding digest mismatch', 'WPR_RUNTIME_CALIBRATION_BINDING_DIGEST_MISMATCH');
  }
  return binding.calibration;
}
function verifyBoundWprModel(boundModel) {
  if (!isRecord(boundModel)) {
    fail('R419 population-bound WPR envelope is required', 'WPR_RUNTIME_POPULATION_BINDING_INVALID');
  }
  const modelIdentity = validateWprModel(boundModel.model);
  const domain = validatePopulationContract(boundModel.populationContract);
  const expectedSchema = domain.identityBound
    ? R419_BOUND_MODEL_SCHEMA_V2 : R419_BOUND_MODEL_SCHEMA;
  const expected = [
    'schema', 'modelSha256', 'trainingRowsSha256', 'populationContract',
    'populationContractSha256', 'trainingInitialStateClusters',
    'trainingInitialStateHashes', 'calibrationBindingSha256', 'calibrationBinding',
    'bindingSha256', 'model'
  ];
  if (domain.identityBound) expected.push('simulatorIdentity', 'simulatorIdentitySha256');
  exactKeys(boundModel, expected, 'boundWprModel');
  if (boundModel.schema !== expectedSchema
      || modelIdentity.modelVersion !== (domain.identityBound ? 7 : 6)) {
    fail('R419 bound-model and population simulator-identity versions disagree',
      'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MISMATCH');
  }
  if (boundModel.modelSha256 !== modelIdentity.modelSha256
      || boundModel.trainingRowsSha256 !== modelIdentity.trainingRowsSha256
      || modelIdentity.policyIdentity.id !== domain.policyIdentity.id
      || modelIdentity.policyIdentity.version !== domain.policyIdentity.version
      || modelIdentity.policyIdentity.configSha256 !== domain.policyIdentity.configSha256
      || modelIdentity.simulatorVersion !== domain.simulatorVersion
      || (domain.identityBound && (
        !same(modelIdentity.simulatorIdentity, domain.simulatorIdentity)
        || !same(boundModel.simulatorIdentity, domain.simulatorIdentity)
        || boundModel.simulatorIdentitySha256 !== domain.simulatorIdentitySha256
        || boundModel.simulatorIdentitySha256 !== sha256Hex(boundModel.simulatorIdentity)
        || modelIdentity.simulatorIdentitySha256 !== domain.simulatorIdentitySha256
      ))
      || domain.sha256 !== sha(boundModel.populationContractSha256, 'populationContractSha256')
      || boundModel.calibrationBindingSha256 !== (boundModel.calibrationBinding?.bindingSha256 || null)) {
    fail('WPR model and population binding identities differ',
      'WPR_RUNTIME_POPULATION_BINDING_MISMATCH');
  }
  const trainingClusters = sortedUnique(modelIdentity.trainingInitialStateClusters);
  const trainingHashes = sortedUnique(boundModel.model.trainingInitialStateHashes.map(value => value.toLowerCase()));
  if (!same(boundModel.trainingInitialStateClusters, trainingClusters)
      || !same(boundModel.trainingInitialStateHashes, trainingHashes)) {
    fail('WPR population binding training roots/clusters differ from the model',
      'WPR_RUNTIME_POPULATION_BINDING_MISMATCH');
  }
  const calibration = boundModel.calibrationBinding == null
    ? null : verifyCalibrationBinding(boundModel.calibrationBinding, modelIdentity, domain);
  const core = {
    schema: expectedSchema,
    modelSha256: boundModel.modelSha256,
    trainingRowsSha256: boundModel.trainingRowsSha256,
    populationContract: domain.contract,
    populationContractSha256: domain.sha256,
    trainingInitialStateClusters: trainingClusters,
    trainingInitialStateHashes: trainingHashes,
    ...(domain.identityBound ? {
      simulatorIdentity: boundModel.simulatorIdentity,
      simulatorIdentitySha256: boundModel.simulatorIdentitySha256
    } : {}),
    calibrationBindingSha256: boundModel.calibrationBinding?.bindingSha256 || null
  };
  if (sha256Hex(core) !== sha(boundModel.bindingSha256, 'boundWprModel.bindingSha256')) {
    fail('WPR population-bound envelope digest mismatch', 'WPR_RUNTIME_POPULATION_BINDING_DIGEST_MISMATCH');
  }
  return { modelIdentity, domain, calibration };
}
function finiteVector(features, featureNames) {
  if (!isRecord(features)) fail('WPR feature provider must return a feature object', 'WPR_RUNTIME_FEATURE_SCHEMA_INVALID');
  const keys = Object.keys(features).sort();
  if (!same(keys, featureNames.slice().sort())) {
    fail('WPR runtime feature names differ from the exact trained schema', 'WPR_RUNTIME_FEATURE_SCHEMA_MISMATCH');
  }
  const vector = Object.freeze(featureNames.map(name => {
    const value = features[name];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      fail('WPR feature ' + name + ' must be finite', 'WPR_RUNTIME_FEATURE_INVALID');
    }
    return value;
  }));
  // The private brand proves exact-schema finite validation already ran.
  // Prepared policy-cell scoring can therefore avoid rescanning the same vector.
  VALIDATED_WPR_NUMERIC_FEATURE_VECTORS.add(vector);
  return vector;
}
function predictWprRawFromVector(model, vector, prevalidatedIdentity = null) {
  const identity = prevalidatedIdentity || validateWprModel(model);
  if (!Array.isArray(vector) || !VALIDATED_WPR_NUMERIC_FEATURE_VECTORS.has(vector)
      || vector.length !== identity.featureNames.length) {
    fail('prepared WPR numeric feature vector does not match the exact trained schema',
      'WPR_RUNTIME_FEATURE_SCHEMA_MISMATCH');
  }
  const score = vector.reduce((sum, value, index) => sum + value * model.coefficients[index + 1], model.coefficients[0]);
  const rawProbability = sigmoid(score);
  return Object.freeze({
    rawProbability,
    modelSha256: identity.modelSha256,
    policyIdentity: identity.policyIdentity,
    simulatorVersion: identity.simulatorVersion,
    featureProviderIdentity: identity.featureProviderIdentity,
    featureProviderIdentitySha256: identity.featureProviderIdentitySha256,
    outcomeTarget: WPR_MODEL_OUTCOME_TARGET,
    drawTreatment: WPR_MODEL_DRAW_TREATMENT
  });
}
function predictWprRaw(model, features, prevalidatedIdentity = null) {
  const identity = prevalidatedIdentity || validateWprModel(model);
  return predictWprRawFromVector(model, finiteVector(features, identity.featureNames), identity);
}
function applyWprCalibration(rawProbability, calibration) {
  const x = probabilityLogit(rawProbability);
  if (calibration.kind === 'cluster_cross_fitted_identity_fallback') return rawProbability;
  if (calibration.kind === 'cluster_cross_fitted_platt') {
    return sigmoid(calibration.coefficients.intercept + calibration.coefficients.slope * x);
  }
  if (calibration.kind === 'cluster_cross_fitted_isotonic') {
    const knots = calibration.knots;
    if (x <= knots[0].x) return knots[0].p;
    if (x >= knots[knots.length - 1].x) return knots[knots.length - 1].p;
    let right = 1;
    while (right < knots.length && knots[right].x < x) right++;
    const left = knots[right - 1], upper = knots[right];
    const span = upper.x - left.x;
    const fraction = span > 0 ? (x - left.x) / span : 0;
    return Math.min(1 - 1e-6, Math.max(1e-6, left.p + fraction * (upper.p - left.p)));
  }
  fail('unsupported WPR calibration kind', 'WPR_RUNTIME_CALIBRATION_INVALID');
}
function validateRuntimeContext(context, verifiedBinding) {
  exactKeys(context, [
    'schema', 'decisionPointIdentity', 'observationCursor', 'featureCutoff',
    'postDecisionOutcomeIncluded', 'populationContractSha256', 'matchMode',
    'controllerCounts', 'startingAliveCounts', 'opponentPolicyIdentity',
    'simulatorIdentity', 'worldIdentity'
  ], 'decisionContext');
  if (context.schema !== WPR_DECISION_CONTEXT_SCHEMA
      || context.featureCutoff !== 'pre_action_exclusive'
      || context.postDecisionOutcomeIncluded !== false) {
    fail('WPR runtime context must be exclusive pre-action and must exclude post-decision outcomes',
      'WPR_RUNTIME_DECISION_CUTOFF_INVALID');
  }
  const decisionPoint = validateDecisionPoint(context.decisionPointIdentity);
  const observedCursor = validateCursor(context.observationCursor, 'decisionContext.observationCursor');
  if (!same(observedCursor, decisionPoint.decisionCursor)) {
    fail('WPR feature observation cursor differs from its exclusive decision point',
      'WPR_RUNTIME_DECISION_CURSOR_MISMATCH');
  }
  const domain = verifiedBinding.domain;
  if (context.populationContractSha256 !== domain.sha256
      || context.matchMode !== domain.contract.matchMode
      || !same(context.controllerCounts, domain.contract.controllerCounts)
      || !same(context.startingAliveCounts, domain.contract.startingAliveCounts)) {
    fail('WPR runtime roster population differs from the model binding', 'WPR_RUNTIME_POPULATION_CONTEXT_MISMATCH');
  }
  const opponentPolicyIdentity = validateOpponentPolicyIdentity(context.opponentPolicyIdentity);
  if (!same(opponentPolicyIdentity, domain.opponentPolicyIdentity)) {
    fail('WPR runtime opponent policy differs from the population-bound training domain',
      'WPR_RUNTIME_OPPONENT_POLICY_MISMATCH');
  }
  const simulatorIdentity = validateSimulatorIdentity(context.simulatorIdentity);
  if (simulatorIdentity.version !== verifiedBinding.modelIdentity.simulatorVersion) {
    fail('WPR runtime simulator version differs from the trained model', 'WPR_RUNTIME_SIMULATOR_MISMATCH');
  }
  if (verifiedBinding.modelIdentity.modelVersion === 7) {
    if (!domain.identityBound
        || !same(
          simulatorIdentity, verifiedBinding.modelIdentity.simulatorIdentity
        )
        || !same(simulatorIdentity, domain.simulatorIdentity)) {
      fail('WPR runtime simulator descriptor differs from the exact full identity bound during v7 training',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
    }
  } else if (domain.identityBound) {
    fail('version-only WPR v6 cannot consume an R419 v2 full-identity population',
      'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MISMATCH');
  }
  const worldIdentity = validateWorldIdentity(context.worldIdentity);
  return {
    decisionPoint,
    worldIdentity,
    opponentPolicyIdentity,
    simulatorIdentity
  };
}
function validateCandidateContinuationReceipt(input = {}) {
  if (!isRecord(input) || Object.keys(input).sort().join('|') !== 'expectedBindings|receipt') {
    fail('candidate-continuation validation accepts only receipt and expectedBindings; caller-supplied validators are forbidden',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_VALIDATION_INPUT_INVALID');
  }
  const { receipt, expectedBindings } = input;
  if (!isRecord(receipt)) {
    fail('candidate continuation must retain the original R824 receipt object',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_RECEIPT_REQUIRED');
  }
  assertSimulatorCreatedContinuationReceipt(receipt);
  const receiptSchema = receipt.schema;
  const isReceiptV3 = receiptSchema === 'veyra.strategic_move.candidate_continuation_receipt.r824.v3';
  const expectedBindingFields = [
    'candidateHandle', 'rootActionSha256',
    ...(isReceiptV3 ? ['verifiedRootActionSha256'] : []),
    'rootActionExecutionKey', 'rootCandidateSetIdentity',
    'rootDecisionPointIdentity', 'rootDecisionPointSha256',
    'sourceWorldIdentity', 'opponentPolicyIdentity', 'simulatorIdentity',
    'rolloutConfiguration', 'rolloutConfigurationSha256', 'utilityEvaluatorIdentity'
  ];
  exactKeys(expectedBindings, expectedBindingFields, 'candidateContinuation.expectedBindings');
  const verifiedRootActionSha256 = isReceiptV3
    ? sha(expectedBindings.verifiedRootActionSha256,
      'candidateContinuation.expectedBindings.verifiedRootActionSha256')
    : null;

  const point = validateDecisionPoint(expectedBindings.rootDecisionPointIdentity);
  const match = /^candidate:(\d+)$/.exec(text(
    expectedBindings.candidateHandle, 'candidateContinuation.expectedBindings.candidateHandle'
  ));
  if (!match || Number(match[1]) >= point.candidateCount) {
    fail('candidate continuation handle is outside the independently verified root candidate set',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
  }
  const rootActionSha256 = sha(
    expectedBindings.rootActionSha256, 'candidateContinuation.expectedBindings.rootActionSha256'
  );
  text(expectedBindings.rootActionExecutionKey,
    'candidateContinuation.expectedBindings.rootActionExecutionKey');
  exactKeys(expectedBindings.rootCandidateSetIdentity,
    ['candidateSetSha256', 'candidateCount'],
    'candidateContinuation.expectedBindings.rootCandidateSetIdentity');
  if (sha(expectedBindings.rootCandidateSetIdentity.candidateSetSha256,
      'candidateContinuation.expectedBindings.rootCandidateSetIdentity.candidateSetSha256')
        !== point.candidateSetSha256
      || expectedBindings.rootCandidateSetIdentity.candidateCount !== point.candidateCount) {
    fail('candidate continuation expected candidate-set identity differs from the verified decision point',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
  }
  if (sha(expectedBindings.rootDecisionPointSha256,
      'candidateContinuation.expectedBindings.rootDecisionPointSha256')
        !== sha256Hex(stable(point))) {
    fail('candidate continuation expected decision-point digest does not match its supplied identity',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
  }

  const sourceWorld = expectedBindings.sourceWorldIdentity;
  exactKeys(sourceWorld, [
    'worldId', 'worldStateSha256', 'knownnessSha256', 'evidenceClass',
    'evidenceRef', 'evidenceSha256', 'beliefProviderIdentity',
    'scenarioMaterializationIdentity'
  ], 'candidateContinuation.expectedBindings.sourceWorldIdentity');
  text(sourceWorld.worldId, 'candidateContinuation.expectedBindings.sourceWorldIdentity.worldId');
  sha(sourceWorld.worldStateSha256, 'candidateContinuation.expectedBindings.sourceWorldIdentity.worldStateSha256');
  if (sourceWorld.knownnessSha256 !== null) {
    sha(sourceWorld.knownnessSha256, 'candidateContinuation.expectedBindings.sourceWorldIdentity.knownnessSha256');
  } else if (sourceWorld.evidenceClass !== 'simulator_assumption'
      || !String(sourceWorld.evidenceRef || '').startsWith('fixture://')) {
    fail('only an explicitly synthetic fixture world may have unknown knownness for continuation WPR',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
  }
  if (!R558_WORLD_EVIDENCE_CLASSES.includes(sourceWorld.evidenceClass)) {
    fail('candidate continuation source-world evidence class is unsupported',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
  }
  text(sourceWorld.evidenceRef, 'candidateContinuation.expectedBindings.sourceWorldIdentity.evidenceRef');
  sha(sourceWorld.evidenceSha256, 'candidateContinuation.expectedBindings.sourceWorldIdentity.evidenceSha256');
  exactKeys(sourceWorld.beliefProviderIdentity,
    ['id', 'version', 'configSha256', 'sourceSha256'],
    'candidateContinuation.expectedBindings.sourceWorldIdentity.beliefProviderIdentity');
  text(sourceWorld.beliefProviderIdentity.id, 'candidateContinuation.expectedBindings.sourceWorldIdentity.beliefProviderIdentity.id');
  text(sourceWorld.beliefProviderIdentity.version, 'candidateContinuation.expectedBindings.sourceWorldIdentity.beliefProviderIdentity.version');
  sha(sourceWorld.beliefProviderIdentity.configSha256, 'candidateContinuation.expectedBindings.sourceWorldIdentity.beliefProviderIdentity.configSha256');
  sha(sourceWorld.beliefProviderIdentity.sourceSha256, 'candidateContinuation.expectedBindings.sourceWorldIdentity.beliefProviderIdentity.sourceSha256');
  if (sourceWorld.scenarioMaterializationIdentity !== null) {
    const materialization = sourceWorld.scenarioMaterializationIdentity;
    exactKeys(materialization, [
      'schema', 'id', 'version', 'configSha256', 'sourceSha256',
      'matchId', 'worldId', 'inputWorldStateSha256', 'scenarioSha256'
    ], 'candidateContinuation.expectedBindings.sourceWorldIdentity.scenarioMaterializationIdentity');
    if (materialization.schema !== 'veyra.opponent_runtime_state.engine_scenario_materialization.r824.v1'
        || materialization.worldId !== sourceWorld.worldId
        || sha(materialization.inputWorldStateSha256,
          'candidateContinuation.expectedBindings.sourceWorldIdentity.scenarioMaterializationIdentity.inputWorldStateSha256')
          !== sourceWorld.worldStateSha256) {
      fail('candidate continuation scenario materialization is not bound to its exact source world',
        'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
    }
    text(materialization.id, 'candidateContinuation.expectedBindings.sourceWorldIdentity.scenarioMaterializationIdentity.id');
    text(materialization.version, 'candidateContinuation.expectedBindings.sourceWorldIdentity.scenarioMaterializationIdentity.version');
    sha(materialization.configSha256, 'candidateContinuation.expectedBindings.sourceWorldIdentity.scenarioMaterializationIdentity.configSha256');
    sha(materialization.sourceSha256, 'candidateContinuation.expectedBindings.sourceWorldIdentity.scenarioMaterializationIdentity.sourceSha256');
    text(materialization.matchId, 'candidateContinuation.expectedBindings.sourceWorldIdentity.scenarioMaterializationIdentity.matchId');
    sha(materialization.scenarioSha256, 'candidateContinuation.expectedBindings.sourceWorldIdentity.scenarioMaterializationIdentity.scenarioSha256');
  }

  const opponentPolicyIdentity = validateOpponentPolicyIdentity(
    expectedBindings.opponentPolicyIdentity, 'candidateContinuation.expectedBindings.opponentPolicyIdentity'
  );
  const simulatorIdentity = validateSimulatorIdentity(
    expectedBindings.simulatorIdentity, 'candidateContinuation.expectedBindings.simulatorIdentity'
  );
  if (!isRecord(expectedBindings.rolloutConfiguration)) {
    fail('candidate continuation rollout configuration must be the independently supplied producer configuration',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
  }
  const rolloutConfigurationSha256 = sha(expectedBindings.rolloutConfigurationSha256,
    'candidateContinuation.expectedBindings.rolloutConfigurationSha256');
  if (sha256Hex(stable(expectedBindings.rolloutConfiguration)) !== rolloutConfigurationSha256) {
    fail('candidate continuation rollout configuration digest does not match the supplied configuration',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
  }
  exactKeys(expectedBindings.utilityEvaluatorIdentity, ['id', 'version', 'configSha256'],
    'candidateContinuation.expectedBindings.utilityEvaluatorIdentity');
  text(expectedBindings.utilityEvaluatorIdentity.id,
    'candidateContinuation.expectedBindings.utilityEvaluatorIdentity.id');
  text(expectedBindings.utilityEvaluatorIdentity.version,
    'candidateContinuation.expectedBindings.utilityEvaluatorIdentity.version');
  sha(expectedBindings.utilityEvaluatorIdentity.configSha256,
    'candidateContinuation.expectedBindings.utilityEvaluatorIdentity.configSha256');

  // Same-process issuance proves the receipt object came from the loaded R824
  // producer. Bind every caller-supplied identity to that immutable payload;
  // provenance alone must not let a caller relabel an authentic receipt.
  const receiptRootCandidate = receipt.rootCandidate;
  const receiptRootAction = receiptRootCandidate?.action;
  const receiptRootActionSha256 = isRecord(receiptRootAction)
    ? sha256Hex(stable(receiptRootAction)) : null;
  if (!isRecord(receiptRootCandidate)
      || receiptRootCandidate.candidateHandle !== expectedBindings.candidateHandle
      || !receiptRootActionSha256
      || receiptRootCandidate.actionSha256 !== receiptRootActionSha256
      || receiptRootActionSha256 !== rootActionSha256
      || receiptRootCandidate.executionKey !== expectedBindings.rootActionExecutionKey
      || !sameJsonValue(receipt.rootCandidateSetIdentity, expectedBindings.rootCandidateSetIdentity)
      || !sameJsonValue(receipt.rootDecisionPointIdentity, point)
      || !sameJsonValue(receipt.sourceWorldIdentity, sourceWorld)
      || !sameJsonValue(receipt.opponentPolicyIdentity, expectedBindings.opponentPolicyIdentity)
      || !sameJsonValue(receipt.simulatorIdentity, expectedBindings.simulatorIdentity)
      || !sameJsonValue(receipt.utilityEvaluatorIdentity, expectedBindings.utilityEvaluatorIdentity)) {
    fail('candidate continuation expected identities do not match the authentic R824 receipt payload',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
  }

  let continuationPolicyIdentity = null;
  if (isReceiptV3) {
    const receiptRolloutConfiguration = receipt.rolloutConfiguration;
    const identity = receiptRolloutConfiguration?.continuationPolicyIdentity;
    if (!isRecord(receiptRolloutConfiguration)) {
      fail('R824 v3 receipt omits its authenticated rollout configuration',
        'WPR_RUNTIME_CANDIDATE_CONTINUATION_POLICY_IDENTITY_UNAVAILABLE');
    }
    if (sha256Hex(stable(receiptRolloutConfiguration)) !== rolloutConfigurationSha256
        || sha(receipt.rolloutConfigurationSha256,
          'candidateContinuation.receipt.rolloutConfigurationSha256') !== rolloutConfigurationSha256) {
      fail('R824 v3 receipt rollout configuration differs from the independently bound expectation',
        'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID');
    }
    if (!isRecord(identity)
        || Object.keys(identity).sort().join('|') !== 'configSha256|id|version'
        || receiptRolloutConfiguration.continuationPolicy !== 'actor_observable_policy'
        || typeof identity.id !== 'string' || !identity.id.trim()
        || typeof identity.version !== 'string' || !identity.version.trim()
        || typeof identity.configSha256 !== 'string'
        || !/^[a-f0-9]{64}$/i.test(identity.configSha256)) {
      fail('R824 v3 receipt does not bind a versioned controlled-actor continuation policy identity',
        'WPR_RUNTIME_CANDIDATE_CONTINUATION_POLICY_IDENTITY_UNAVAILABLE');
    }
    continuationPolicyIdentity = Object.freeze({
      id: identity.id,
      version: identity.version,
      configSha256: identity.configSha256.toLowerCase()
    });
  }
  if (!['veyra.strategic_move.candidate_continuation_receipt.r824.v1',
    'veyra.strategic_move.candidate_continuation_receipt.r824.v2',
    'veyra.strategic_move.candidate_continuation_receipt.r824.v3'].includes(receiptSchema)
      || receipt.transferability !== 'same_process_capability_only'
      || !isRecord(receipt.continuation)
      || receipt.continuation.featureCutoff !== 'pre_action_exclusive'
      || receipt.continuation.postDecisionOutcomeIncluded !== false
      || !isRecord(receipt.continuation.observation)
      || !isRecord(receipt.continuation.decisionPointIdentity)
      || !isRecord(receipt.continuation.cursor)
      || receipt.continuation.cursor.actorId !== point.actorId
      || receipt.continuation.cursor.side !== point.side
      || !Number.isSafeInteger(receipt.continuation.cursor.sameActorDecisionIndex)
      || receipt.continuation.cursor.sameActorDecisionIndex < 1) {
    fail('R824 receipt does not contain a later same-actor exclusive pre-action continuation observation',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_CUTOFF_INVALID');
  }
  const continuationPoint = receipt.continuation.decisionPointIdentity;
  const continuationCursor = receipt.continuation.cursor;
  if (continuationPoint.schema !== 'veyra.r824.simulated_continuation_decision_point.v1'
      || continuationPoint.rootDecisionPointSha256 !== sha256Hex(stable(point))
      || continuationPoint.actorId !== point.actorId
      || continuationPoint.side !== point.side
      || !isRecord(continuationPoint.cursor)
      || sha256Hex(stable(continuationPoint.cursor)) !== sha256Hex(stable(continuationCursor))
      || continuationPoint.stateSha256 !== receipt.continuation.stateSha256
      || continuationPoint.observationSha256 !== receipt.continuation.observationSha256
      || continuationPoint.candidateSetSha256 !== receipt.continuation.legalCandidateSetSha256
      || continuationPoint.candidateCount !== receipt.continuation.legalCandidateCount
      || !Number.isSafeInteger(continuationPoint.candidateCount)
      || continuationPoint.candidateCount < 1) {
    fail('R824 continuation point/cursor/observation/candidate-set links do not reconcile to the exact root decision',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_POINT_BINDING_INVALID');
  }
  const terminalStateSha256 = sha(receipt.terminalStateSha256,
    'candidateContinuation.receipt.terminalStateSha256');
  let terminalOutcome = null;
  let terminalOutcomeSide = null;
  let terminalOutcomeIdentity = null;
  if (receiptSchema === 'veyra.strategic_move.candidate_continuation_receipt.r824.v2'
      || receiptSchema === 'veyra.strategic_move.candidate_continuation_receipt.r824.v3') {
    const outcome = receipt.terminalOutcome;
    exactKeys(outcome, ['outcome', 'rootActorSide', 'schema', 'terminalStateSha256', 'winnerSide'],
      'candidateContinuation.receipt.terminalOutcome');
    if (outcome.schema !== 'veyra.strategic_move.candidate_continuation_terminal_outcome.r824.v1'
        || !['ally', 'enemy'].includes(outcome.rootActorSide)
        || !['ally', 'enemy', 'draw'].includes(outcome.winnerSide)
        || !['policy_side_win', 'opponent_side_win', 'draw'].includes(outcome.outcome)
        || outcome.rootActorSide !== point.side
        || sha(outcome.terminalStateSha256, 'candidateContinuation.receipt.terminalOutcome.terminalStateSha256')
          !== terminalStateSha256) {
      fail('R824 v2 terminal outcome is malformed or detached from its root actor/final state',
        'WPR_RUNTIME_CANDIDATE_CONTINUATION_TERMINAL_OUTCOME_INVALID');
    }
    const expectedOutcome = outcome.winnerSide === 'draw' ? 'draw'
      : outcome.winnerSide === outcome.rootActorSide ? 'policy_side_win' : 'opponent_side_win';
    if (outcome.outcome !== expectedOutcome) {
      fail('R824 v2 terminal class does not match the authenticated root-side winner',
        'WPR_RUNTIME_CANDIDATE_CONTINUATION_TERMINAL_OUTCOME_INVALID');
    }
    terminalOutcome = outcome.outcome;
    terminalOutcomeSide = outcome.rootActorSide;
    terminalOutcomeIdentity = immutableSnapshot(outcome);
  }
  if (isReceiptV3) {
    const originalVerifiedRootAction = receipt.rootCandidate?.verifiedRootAction;
    const actualVerifiedRootActionSha256 = isRecord(originalVerifiedRootAction)
      ? sha256Hex(stable(originalVerifiedRootAction)) : null;
    if (!actualVerifiedRootActionSha256
        || actualVerifiedRootActionSha256 !== verifiedRootActionSha256
        || receipt.rootCandidate?.verifiedRootActionSha256 !== actualVerifiedRootActionSha256) {
      fail('R824 v3 original verified root candidate does not match the independently supplied caller digest',
        'WPR_RUNTIME_CANDIDATE_CONTINUATION_VERIFIED_ROOT_ACTION_MISMATCH');
    }
  }
  return Object.freeze({
    schema: 'veyra.wpr.candidate_continuation_receipt_validation.r558.v1',
    receiptSchema,
    receiptSha256: sha(receipt.receiptSha256, 'candidateContinuation.receipt.receiptSha256'),
    terminalOutcome,
    terminalOutcomeSide,
    terminalOutcomeIdentity,
    terminalStateSha256,
    syntheticOnly: receipt.syntheticOnly === true,
    candidateHandle: expectedBindings.candidateHandle,
    rootActionSha256,
    verifiedRootActionSha256,
    rootDecisionPointIdentity: point,
    sourceWorldIdentity: Object.freeze({ ...sourceWorld }),
    opponentPolicyIdentity,
    simulatorIdentity,
    rolloutConfigurationSha256,
    continuationPolicyIdentity,
    continuationDecisionPointIdentity: immutableSnapshot(receipt.continuation.decisionPointIdentity),
    continuationCursor: immutableSnapshot(receipt.continuation.cursor),
    continuationObservationSha256: sha(receipt.continuation.observationSha256,
      'candidateContinuation.receipt.continuation.observationSha256'),
    continuationObservation: immutableSnapshot(receipt.continuation.observation),
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false
  });
}


function evaluateCandidateContinuationReceipt(input = {}) {
  validateCandidateContinuationReceipt(input);
  // A valid receipt binds the root action to a later exclusive pre-action
  // observation. The current R419 artifacts still predict only terminal-match
  // outcomes from the root decision point, so they cannot score this target.
  fail(
    'candidate-continuation receipt is authentic and source-bound, but no continuation-target R419 model/population/calibration is installed',
    'WPR_RUNTIME_CANDIDATE_CONTINUATION_MODEL_UNAVAILABLE'
  );
}

function createPopulationBoundWprEvaluator(input = {}) {
  if (!isRecord(input)
      || Object.prototype.hasOwnProperty.call(input, 'receiptValidator')
      || Object.prototype.hasOwnProperty.call(input, 'continuationReceiptValidator')) {
    fail('population-bound WPR does not accept caller-supplied continuation receipt validators',
      'WPR_RUNTIME_CANDIDATE_CONTINUATION_VALIDATOR_INJECTION_REJECTED');
  }
  const {
    boundModel, featureProvider, featureProviderIdentity, featureProviderIdentitySha256, id
  } = input;
  const immutableBoundModel = immutableSnapshot(boundModel);
  const verified = verifyBoundWprModel(immutableBoundModel);
  if (!verified.calibration) {
    fail('population-bound WPR inference requires a cross-fitted calibration binding',
      'WPR_RUNTIME_CALIBRATION_MISSING');
  }
  if (typeof featureProvider !== 'function') {
    fail('population-bound WPR inference requires a featureProvider function',
      'WPR_RUNTIME_FEATURE_PROVIDER_MISSING');
  }
  const runtimeProvider = validateFeatureProviderIdentity(
    featureProviderIdentity, featureProviderIdentitySha256, 'runtime.featureProviderIdentity'
  );
  if (runtimeProvider.identitySha256 !== verified.modelIdentity.featureProviderIdentitySha256
      || !same(runtimeProvider.identity, verified.modelIdentity.featureProviderIdentity)) {
    fail('runtime WPR feature provider differs from the trained model provider',
      'WPR_RUNTIME_FEATURE_PROVIDER_MISMATCH');
  }
  const evaluatorId = text(id || ('r419-' + verified.domain.contract.populationId + '-' + verified.modelIdentity.policyIdentity.version),
    'evaluatorId');
  function validateObservationContext(observation, context, prepared = null) {
    // A prepared vector owns an immutable snapshot. The multi-policy session
    // passes that exact snapshot back so sibling evaluators do not deep-clone
    // the same world observation for every policy cell.
    const safeObservation = prepared && observation === prepared.observation
      ? prepared.observation : immutableSnapshot(observation);
    const safeContext = immutableSnapshot(context);
    const normalizedContext = validateRuntimeContext(safeContext, verified);
    if (!isRecord(safeObservation)
        || !same(safeObservation.worldIdentity, normalizedContext.worldIdentity)
        || !same(safeObservation.decisionPointIdentity, normalizedContext.decisionPoint)) {
      fail('WPR feature observation must carry the exact declared world and exclusive decision-point identity',
        'WPR_RUNTIME_OBSERVATION_PROVENANCE_MISMATCH');
    }
    return { safeObservation, safeContext, normalizedContext };
  }

  function prepareFeatureVector(observation, featureContext) {
    let safeObservation = immutableSnapshot(observation);
    const safeFeatureContext = immutableSnapshot(featureContext);
    if (!isRecord(safeObservation) || !isRecord(safeFeatureContext)) {
      fail('WPR feature observation/context must be plain objects',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    // The exported per-observation evaluator is also a public WPR entrypoint.
    // Apply the same private/exchange/conditional-row boundary here rather
    // than relying on callers to have used evaluateWprBeliefProjection().
    safeObservation = sanitizeWprObservationFeatureRows(safeObservation);
    const providerOutput = featureProvider(safeObservation, safeFeatureContext);
    const features = immutableSnapshot(providerOutput);
    if (!isRecord(features)) {
      fail('WPR feature provider must return a plain numeric feature object',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    // Numeric projection and exact key validation are performed once per
    // immutable world observation. A world-policy session may reuse this
    // schema-bound vector across every calibrated opponent-policy model.
    const featureNames = verified.modelIdentity.featureNames;
    const vector = finiteVector(features, featureNames);
    const prepared = Object.freeze({
      observation: safeObservation,
      features,
      featureNames,
      vector,
      featureProviderImplementation: featureProvider,
      featureProviderIdentitySha256: runtimeProvider.identitySha256
    });
    PREPARED_WPR_FEATURE_VECTORS.add(prepared);
    return prepared;
  }

  function predictionFromPrepared(prepared, observation, context) {
    if (!PREPARED_WPR_FEATURE_VECTORS.has(prepared)
        || prepared.featureProviderImplementation !== featureProvider
        || prepared.featureProviderIdentitySha256 !== runtimeProvider.identitySha256) {
      fail('WPR inference requires a feature vector prepared by this exact bound provider implementation',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    if (!same(prepared.featureNames, verified.modelIdentity.featureNames)) {
      fail('prepared WPR numeric vector belongs to a different exact trained feature schema',
        'WPR_RUNTIME_FEATURE_SCHEMA_MISMATCH');
    }
    const input = validateObservationContext(observation, context, prepared);
    if ((input.safeObservation !== prepared.observation
          && !same(prepared.observation, input.safeObservation))
        || !same(prepared.observation.worldIdentity, input.normalizedContext.worldIdentity)
        || !same(prepared.observation.decisionPointIdentity, input.normalizedContext.decisionPoint)) {
      fail('prepared WPR features are bound to a different exact observation, world or decision point',
        'WPR_RUNTIME_OBSERVATION_PROVENANCE_MISMATCH');
    }
    const raw = predictWprRawFromVector(immutableBoundModel.model, prepared.vector, verified.modelIdentity);
    const probability = applyWprCalibration(raw.rawProbability, verified.calibration);
    if (!(probability >= 0 && probability <= 1) || !Number.isFinite(probability)) {
      fail('calibrated WPR probability is outside [0,1]', 'WPR_RUNTIME_CALIBRATION_OUTPUT_INVALID');
    }
    return Object.freeze({
      schema: 'veyra.wpr.conditional_prediction.r558.v1',
      probability,
      rawProbability: raw.rawProbability,
      calibrationKind: verified.calibration.kind,
      calibrationSha256: verified.calibration.calibrationSha256,
      modelSha256: verified.modelIdentity.modelSha256,
      modelVersion: verified.modelIdentity.modelVersion,
      simulatorTrainingBinding: Object.freeze({
        modelVersion: verified.modelIdentity.modelVersion,
        trainingBoundField: verified.domain.identityBound
          ? 'full_r173_semantic_identity_v1' : 'simulatorVersion',
        runtimeDescriptorFieldsCompared: Object.freeze(['id', 'version', 'configSha256', 'sourceSha256']),
        exactSimulatorSourceIdentityBoundToTraining: verified.domain.identityBound
      }),
      policyIdentity: verified.modelIdentity.policyIdentity,
      opponentPolicyIdentity: input.normalizedContext.opponentPolicyIdentity,
      populationContractSha256: verified.domain.sha256,
      populationId: verified.domain.contract.populationId,
      matchMode: verified.domain.contract.matchMode,
      simulatorIdentity: input.normalizedContext.simulatorIdentity,
      simulatorVersion: verified.modelIdentity.simulatorVersion,
      featureProviderIdentity: runtimeProvider.identity,
      featureProviderIdentitySha256: runtimeProvider.identitySha256,
      decisionPointIdentity: input.normalizedContext.decisionPoint,
      worldIdentity: input.normalizedContext.worldIdentity,
      outcomeTarget: WPR_MODEL_OUTCOME_TARGET,
      drawTreatment: WPR_MODEL_DRAW_TREATMENT,
      forecast: 'terminal_match_outcome_from_exclusive_pre_action_state',
      qualification: 'conditional_population_bound_prediction_not_a_model_qualification_or_live_winrate'
    });
  }

  function evaluateCandidateContinuation(input = {}) {
    exactKeys(input, ['receipt', 'expectedBindings'], 'candidateContinuation');
    return evaluateCandidateContinuationReceipt(input);
  }

  return Object.freeze({
    schema: 'veyra.wpr.population_bound_runtime_evaluator.r558.v1',
    id: evaluatorId,
    populationId: verified.domain.contract.populationId,
    matchMode: verified.domain.contract.matchMode,
    populationContractSha256: verified.domain.sha256,
    modelSha256: verified.modelIdentity.modelSha256,
    modelVersion: verified.modelIdentity.modelVersion,
    calibrationSha256: verified.calibration.calibrationSha256,
    policyIdentity: verified.modelIdentity.policyIdentity,
    opponentPolicyIdentity: verified.domain.opponentPolicyIdentity,
    simulatorVersion: verified.modelIdentity.simulatorVersion,
    simulatorIdentity: verified.modelIdentity.simulatorIdentity,
    simulatorIdentitySha256: verified.modelIdentity.simulatorIdentitySha256,
    simulatorTrainingBinding: Object.freeze({
      modelVersion: verified.modelIdentity.modelVersion,
      trainingBoundField: verified.domain.identityBound
        ? 'full_r173_semantic_identity_v1' : 'simulatorVersion',
      runtimeDescriptorFieldsCompared: Object.freeze(['id', 'version', 'configSha256', 'sourceSha256']),
      exactSimulatorSourceIdentityBoundToTraining: verified.domain.identityBound
    }),
    featureProviderIdentity: runtimeProvider.identity,
    // Used by the projection consumer to extract one immutable feature vector
    // per world observation, then reuse it across all opponent-policy models.
    extractFeatures(observation, featureContext) {
      return prepareFeatureVector(observation, featureContext);
    },
    evaluateWithPreparedFeatures(prepared, observation, context) {
      return predictionFromPrepared(prepared, observation, context);
    },
    evaluate(observation, context) {
      const input = validateObservationContext(observation, context);
      const prepared = prepareFeatureVector(input.safeObservation, input.safeContext);
      return predictionFromPrepared(prepared, prepared.observation, input.safeContext);
    },
    evaluateCandidateContinuation
  });
}
function validateBeliefProviderIdentity(identity, label = 'beliefProviderIdentity') {
  exactKeys(identity, ['id', 'version', 'configSha256', 'sourceSha256'], label);
  return Object.freeze({
    id: text(identity.id, label + '.id'),
    version: text(identity.version, label + '.version'),
    configSha256: sha(identity.configSha256, label + '.configSha256'),
    sourceSha256: sha(identity.sourceSha256, label + '.sourceSha256')
  });
}

// A #823 projection is one observation of one raw source response. Every
// enumerated state world must retain that same response reference and digest;
// per-world state/evidence variation must not silently combine different page
// responses. responseCursor is a response-batch watermark, not an exclusive
// action/event decision cursor (which is validated separately below).
function validateSourceResponseEvidence(value) {
  if (!isRecord(value)
      || typeof value.source !== 'string' || !value.source.trim()
      || value.evidenceClass !== 'observed_context') {
    fail('belief projection must carry source-response evidence from one observed response',
      'WPR_RUNTIME_SOURCE_RESPONSE_INVALID');
  }
  return Object.freeze({
    responseRef: text(value.responseRef, 'beliefProjection.sourceEvidence.responseRef'),
    evidenceSha256: sha(value.sha256, 'beliefProjection.sourceEvidence.sha256')
  });
}

const WPR_NON_PUBLIC_FEATURE_FIELD_PREFIXES = Object.freeze([
  'private.',
  'private_',
  'skill_inventory.',
  'actor_skill.',
  'observed_combat_stat.',
  'latent_profile.',
  'current_status.'
]);

function isWprNonPublicFeatureField(field) {
  return WPR_NON_PUBLIC_FEATURE_FIELD_PREFIXES.some(prefix => field.startsWith(prefix));
}

function isWprRawEventFeatureField(field) {
  // Raw event namespaces must be projected through a typed, decision-time
  // reducer before they can be exposed under a model feature name.
  return field.startsWith('event_') || field.startsWith('event.');
}

function isWprNonDecisionTemporalScope(scope) {
  return typeof scope === 'string' && (
    scope.startsWith('current_same_response_')
    || scope.startsWith('current_profile_')
    || scope.startsWith('conditional_')
    // Treat every event-declared scope as historical/transition material
    // until a reducer emits a separate decision-time projection. This is
    // intentionally prefix-based so new event kinds fail closed by default.
    || scope.startsWith('event_')
  );
}

function isWprExchangeScopedFeature(row) {
  return row.field.startsWith('exchange_')
    || row.field.startsWith('exchange.')
    || row.temporalScope === 'this_exchange_only';
}

function isWprDecisionIneligibleFeature(row) {
  return row.decisionEligible === false
    || isWprNonPublicFeatureField(row.field)
    || isWprRawEventFeatureField(row.field)
    || isWprNonDecisionTemporalScope(row.temporalScope);
}

function sanitizeWprObservationFeatureRows(observation) {
  if (!Array.isArray(observation.features)) return observation;
  const features = observation.features;
  if (features.some(row => !isRecord(row)
      || typeof row.field !== 'string' || !row.field.trim()
      || (Object.prototype.hasOwnProperty.call(row, 'decisionEligible')
        && typeof row.decisionEligible !== 'boolean')
      || (Object.prototype.hasOwnProperty.call(row, 'temporalScope')
        && typeof row.temporalScope !== 'string'))) {
    fail('WPR feature rows must use typed field names and Boolean decisionEligible flags when supplied',
      'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
  }
  validateWprFeatureProjectionRows(features);
  const decisionEligibleFeatures = features.filter(row =>
    !isWprExchangeScopedFeature(row) && !isWprDecisionIneligibleFeature(row));
  return decisionEligibleFeatures.length === features.length
    ? observation : immutableSnapshot({ ...observation, features: decisionEligibleFeatures });
}

function validateWprFeatureProjectionRows(features) {
  for (const row of features) {
    const nonPublicField = isWprNonPublicFeatureField(row.field);
    const rawEventField = isWprRawEventFeatureField(row.field);
    const exchangeScoped = isWprExchangeScopedFeature(row);
    const nonDecisionScope = isWprNonDecisionTemporalScope(row.temporalScope);
    if (row.decisionEligible === true
        && (nonPublicField || rawEventField || exchangeScoped || nonDecisionScope)) {
      fail('private, raw-event, exchange-scoped, conditional or display-only rows cannot be marked WPR decision eligible',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }

    if (typeof row.temporalScope === 'string' && row.temporalScope.startsWith('conditional_')) {
      const chronologyValid = !Object.prototype.hasOwnProperty.call(row, 'sourceEventChronologyAuthenticated')
        || row.sourceEventChronologyAuthenticated === false;
      const probabilityValid = !Object.prototype.hasOwnProperty.call(row, 'probability')
        || row.probability === null;
      const probabilityStatusValid = !Object.prototype.hasOwnProperty.call(row, 'probabilityStatus')
        || row.probabilityStatus === 'uncalibrated_not_assigned';
      if (row.evidenceClass !== 'simulator_assumption'
          || !['conditional_hypothesis', 'conditional_exchange_hypothesis'].includes(row.knownness)
          || !chronologyValid || !probabilityValid || !probabilityStatusValid) {
        fail('conditional world/profile features must remain simulator assumptions without chronology or assigned probabilities',
          'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
      }
    }

    if (row.alternativeKind === 'conditional_exchange_snapshot_profile'
        && (typeof row.field !== 'string' || !row.field.startsWith('latent_profile.')
          || row.value !== null
          || row.knownness !== 'conditional_hypothesis'
          || row.evidenceClass !== 'simulator_assumption'
          || row.temporalScope !== 'conditional_single_exchange_profile'
          || row.decisionEligible !== false
          || row.sourceEventChronologyAuthenticated !== false
          || row.probability !== null
          || row.probabilityStatus !== 'uncalibrated_not_assigned')) {
      fail('single-exchange profile alternatives must retain their non-decision, unweighted provenance contract',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
  }
}


const R558_PUBLIC_STATE_FEATURE_SOURCE_FIELDS = Object.freeze({
  hp: 'hp',
  maxHP: 'hp_max',
  alive: 'alive',
  shield: 'shield',
  tokens: 'tokens',
  tokensMax: 'tokens_max',
  resource: 'advanced_resource',
  resourceMax: 'advanced_resource_max',
  damageDealt: 'damage_dealt',
  poisonTurns: 'poison_turns',
  bleedStacks: 'bleed_stacks',
  bleedTurns: 'bleed_turns',
  burnTurns: 'burn_turns',
  stunTurns: 'stun_turns',
  tauntTurnsRemaining: 'taunt_turns_remaining',
  debuffCount: 'debuff_count'
});

function buildTrustedR558PublicStateWinFeatures(observation) {
  if (!isRecord(observation)
      || observation.schema !== R558_BELIEF_WORLD_OBSERVATION_SCHEMA
      || !Array.isArray(observation.features)) {
    fail('trusted R558 WPR features require a typed source-bound world observation',
      'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
  }
  const decisionPoint = validateDecisionPoint(observation.decisionPointIdentity);
  if (!['ally', 'enemy'].includes(decisionPoint.side)) {
    fail('trusted public-state WPR projection requires an authenticated ally/enemy decision side',
      'WPR_RUNTIME_DECISION_POINT_INVALID');
  }
  const actors = new Map();
  const controlledActorRefs = new Set();
  for (const row of observation.features) {
    if (!row.field.startsWith('public.')) continue;
    const field = row.field.slice('public.'.length);
    const sourceField = R558_PUBLIC_STATE_FEATURE_SOURCE_FIELDS[field];
    // Role/class/effect labels and any field not consumed by the registered
    // numeric provider are deliberately not forwarded.
    if (!sourceField) continue;
    const actorMatch = /^(ally|enemy):([1-9][0-9]*)$/.exec(row.actorRef || '');
    if (!actorMatch || !['controlled_actor', 'teammate', 'opponent'].includes(row.actorRole)) {
      fail('public WPR feature rows require structural actor references and authenticated roster roles',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    const sourceSide = actorMatch[1];
    const slot = actorMatch[2];
    const isSelf = sourceSide === decisionPoint.side;
    if ((isSelf && !['controlled_actor', 'teammate'].includes(row.actorRole))
        || (!isSelf && row.actorRole !== 'opponent')) {
      fail('public WPR actor side/role differs from the exclusive decision-point perspective',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    if (row.actorRole === 'controlled_actor') {
      if (!isSelf) {
        fail('the controlled actor must belong to the decision-point side',
          'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
      }
      controlledActorRefs.add(row.actorRef);
    }
    if (row.evidenceClass !== 'observed_context'
        || row.temporalScope !== 'current_decision_state'
        || row.sourcePath !== 'teams.' + sourceSide + '.players_by_num.' + slot + '.' + sourceField) {
      fail('public WPR rows must retain their exact same-response roster source path and temporal scope',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    let actor = actors.get(row.actorRef);
    if (!actor) {
      actor = { side: isSelf ? 'self' : 'opponent', role: row.actorRole,
        ref: (isSelf ? 'self:' : 'opponent:') + slot, fields: Object.create(null) };
      actors.set(row.actorRef, actor);
    } else if (actor.role !== row.actorRole) {
      fail('public WPR rows for one actor must retain one consistent roster role',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    if (Object.prototype.hasOwnProperty.call(actor.fields, field)) {
      fail('public WPR roster projection contains a duplicate actor field',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    if (typeof row.knownness !== 'string') {
      fail('public WPR rows require explicit field knownness',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    if (row.knownness.startsWith('observed_')) {
      if (row.value === null || row.value === undefined) {
        fail('observed public WPR values cannot be null or absent',
          'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
      }
      if (field === 'alive') {
        if (typeof row.value !== 'boolean'
            || !['observed_boolean_true', 'observed_boolean_false'].includes(row.knownness)) {
          fail('public alive values require a typed observed boolean',
            'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
        }
      } else if (typeof row.value !== 'number' || !Number.isFinite(row.value) || row.value < 0
          || (['maxHP', 'tokensMax', 'resourceMax'].includes(field) && row.value <= 0)
          || (['tokens', 'tokensMax', 'poisonTurns', 'bleedStacks', 'bleedTurns',
            'burnTurns', 'stunTurns', 'tauntTurnsRemaining', 'debuffCount'].includes(field)
            && !Number.isSafeInteger(row.value))
          || !['observed_numeric_zero', 'observed_numeric_positive'].includes(row.knownness)) {
        fail('public numeric WPR values require their exact nonnegative observed type',
          'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
      }
      actor.fields[field] = row.value;
    } else {
      // Only true source absence/nullness may be represented as missingness.
      // Malformed types, accessor failures and other invalid states fail closed.
      if (row.value !== null
          || !['absent', 'explicit_null', 'explicit_undefined'].includes(row.knownness)) {
        fail('malformed or unclassified public WPR fields cannot become missing-value placeholders',
          'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
      }
    }
  }
  if (controlledActorRefs.size !== 1) {
    fail('trusted R558 WPR projection requires exactly one source-bound controlled actor',
      'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
  }
  const units = [...actors.values()].map(actor => ({
    side: actor.side,
    ref: actor.ref,
    ...actor.fields
  }));
  try {
    return PublicStateWinFeatures.buildPublicStateWinFeatures({
      schema: 'veyra_public_state_value_observation_v3',
      perspectiveSide: 'self',
      units
    });
  } catch (_) {
    fail('source-bound R558 roster cannot satisfy the registered R273 public-state WPR feature contract',
      'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
  }
}

function resolveTrustedPublicStateWprFeatureProvider(modelIdentity, label) {
  const provider = validateFeatureProviderIdentity(
    modelIdentity.featureProviderIdentity,
    modelIdentity.featureProviderIdentitySha256,
    label + '.featureProviderIdentity'
  );
  if (provider.identitySha256 !== PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY_SHA256
      || !same(provider.identity, PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY)) {
    fail('trained WPR feature-provider identity has no registered maintained runtime implementation',
      'WPR_RUNTIME_FEATURE_PROVIDER_UNAVAILABLE');
  }
  if (!same(modelIdentity.featureNames, PublicStateWinFeatures.PUBLIC_STATE_WIN_FEATURE_NAMES)) {
    fail('trained WPR feature names differ from the registered public-state provider schema',
      'WPR_RUNTIME_FEATURE_SCHEMA_MISMATCH');
  }
  return Object.freeze({
    identity: provider.identity,
    identitySha256: provider.identitySha256,
    featureNames: PublicStateWinFeatures.PUBLIC_STATE_WIN_FEATURE_NAMES,
    featureProvider: buildTrustedR558PublicStateWinFeatures
  });
}

/**
 * Run population-bound WPR models over #823's decision-time world
 * projection. The trusted path resolves the exact registered R273 provider
 * from the model's pinned provider identity and derives only typed public
 * roster features; callback-backed evaluation has a separate diagnostic API.
 *
 * R419 v6 stores simulatorVersion, not the simulator source/config digest.
 * This adapter therefore checks the complete runtime simulator descriptor
 * across cells and its version against each model, but does not claim that the
 * historical training artifact is bound to the simulator source digest.
 */
function prepareWprBeliefProjectionModels({
  modelBundles, simulatorIdentity, maxWorldPolicyCells = MAX_WPR_WORLD_CELLS,
  trustedProviderOnly = false
} = {}) {
  if (!Array.isArray(modelBundles) || modelBundles.length < 2 || modelBundles.length > 8) {
    fail('modelBundles must contain from 2 through 8 opponent-policy-bound WPR models',
      'WPR_RUNTIME_POLICY_WORKLOAD_EXCEEDED');
  }
  if (!Number.isSafeInteger(maxWorldPolicyCells)
      || maxWorldPolicyCells < 1 || maxWorldPolicyCells > MAX_WPR_WORLD_CELLS) {
    fail('maxWorldPolicyCells must be an integer from 1 through 256',
      'WPR_RUNTIME_WORLD_WORKLOAD_EXCEEDED');
  }
  const simulator = validateSimulatorIdentity(simulatorIdentity, 'beliefProjection.simulatorIdentity');
  const policyKeys = new Set();
  const bundles = [];
  let commonOwnPolicy = null;
  let commonPopulation = null;
  let commonSimulatorTrainingBinding = null;
  let commonFeatureProvider = null;
  let commonFeatureProviderImplementation = null;
  let commonFeatureNames = null;
  for (let index = 0; index < modelBundles.length; index++) {
    const bundle = modelBundles[index];
    exactKeys(bundle, trustedProviderOnly
      ? ['id', 'boundModel']
      : ['id', 'boundModel', 'featureProvider', 'featureProviderIdentity', 'featureProviderIdentitySha256'],
    'modelBundles[' + index + ']');
    const bundleId = text(bundle.id, 'modelBundles[' + index + '].id');
    if (bundles.some(row => row.id === bundleId)) {
      fail('modelBundles contains a duplicate bundle id', 'WPR_RUNTIME_MODEL_BUNDLE_DUPLICATE');
    }
    const verified = verifyBoundWprModel(bundle.boundModel);
    if (!verified.calibration) {
      fail('every opponent policy requires an R419-bound cross-fitted WPR calibration',
        'WPR_RUNTIME_CALIBRATION_MISSING');
    }
    if (verified.modelIdentity.simulatorVersion !== simulator.version) {
      fail('runtime simulator version differs from the R419-trained WPR model version',
        'WPR_RUNTIME_SIMULATOR_MISMATCH');
    }
    if (verified.modelIdentity.modelVersion === 7
        && (!verified.domain.identityBound
          || !same(verified.modelIdentity.simulatorIdentity, simulator)
          || !same(verified.domain.simulatorIdentity, simulator))) {
      fail('runtime simulator descriptor differs from the exact R173 identity bound by WPR v7 training',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
    }
    const simulatorTrainingBinding = Object.freeze({
      modelVersion: verified.modelIdentity.modelVersion,
      trainingBoundField: verified.domain.identityBound
        ? 'full_r173_semantic_identity_v1' : 'simulatorVersion',
      runtimeDescriptorFieldsCompared: Object.freeze(['id', 'version', 'configSha256', 'sourceSha256']),
      exactSimulatorSourceIdentityBoundToTraining: verified.domain.identityBound
    });
    if (commonSimulatorTrainingBinding && !same(commonSimulatorTrainingBinding, simulatorTrainingBinding)) {
      fail('opponent-policy WPR models must share one simulator training-identity version',
        'WPR_RUNTIME_SIMULATOR_IDENTITY_MIXED');
    }
    commonSimulatorTrainingBinding = simulatorTrainingBinding;
    const runtimeProvider = trustedProviderOnly
      ? resolveTrustedPublicStateWprFeatureProvider(verified.modelIdentity, 'modelBundles[' + index + ']')
      : validateFeatureProviderIdentity(
        bundle.featureProviderIdentity, bundle.featureProviderIdentitySha256,
        'modelBundles[' + index + '].featureProviderIdentity'
      );
    const runtimeFeatureProvider = trustedProviderOnly
      ? runtimeProvider.featureProvider : bundle.featureProvider;
    if (typeof runtimeFeatureProvider !== 'function') {
      fail('every model bundle must resolve to a maintained feature-provider implementation',
        'WPR_RUNTIME_FEATURE_PROVIDER_MISSING');
    }
    if (commonFeatureProviderImplementation
        && runtimeFeatureProvider !== commonFeatureProviderImplementation) {
      fail('all opponent-policy WPR models must use one exact runtime feature-provider implementation',
        'WPR_RUNTIME_FEATURE_PROVIDER_IMPLEMENTATION_MIXED');
    }
    commonFeatureProviderImplementation = runtimeFeatureProvider;
    const modelFeatureNames = verified.modelIdentity.featureNames;
    if (commonFeatureNames && !same(commonFeatureNames, modelFeatureNames)) {
      fail('all opponent-policy WPR models must share one exact feature-name schema',
        'WPR_RUNTIME_FEATURE_SCHEMA_MIXED');
    }
    commonFeatureNames = modelFeatureNames;
    const evaluator = createPopulationBoundWprEvaluator({
      boundModel: bundle.boundModel,
      featureProvider: runtimeFeatureProvider,
      featureProviderIdentity: runtimeProvider.identity,
      featureProviderIdentitySha256: runtimeProvider.identitySha256,
      id: bundleId
    });
    const opponentPolicyIdentity = verified.domain.opponentPolicyIdentity;
    const policyKey = stable(opponentPolicyIdentity);
    if (policyKeys.has(policyKey)) {
      fail('modelBundles must contain one distinct R419-bound model for each opponent policy',
        'WPR_RUNTIME_POLICY_DUPLICATE');
    }
    policyKeys.add(policyKey);
    const ownPolicy = verified.modelIdentity.policyIdentity;
    if (commonOwnPolicy && !same(commonOwnPolicy, ownPolicy)) {
      fail('all belief-projection WPR models must bind the same controlled policy',
        'WPR_RUNTIME_POLICY_MIXED');
    }
    commonOwnPolicy = ownPolicy;
    const population = {
      populationId: verified.domain.contract.populationId,
      matchMode: verified.domain.contract.matchMode,
      sourceKind: verified.domain.contract.sourceKind,
      labelSource: verified.domain.contract.labelSource,
      seedProtocol: verified.domain.contract.seedProtocol,
      identityBound: verified.domain.identityBound,
      controllerCounts: verified.domain.contract.controllerCounts,
      startingAliveCounts: verified.domain.contract.startingAliveCounts,
      teammatePolicyIdentity: {
        id: verified.domain.contract.teammatePolicyId,
        version: verified.domain.contract.teammatePolicyVersion,
        configSha256: verified.domain.contract.teammatePolicyConfigSha256
      }
    };
    if (commonPopulation && !same(commonPopulation, population)) {
      fail('opponent-policy WPR models must share one R419 population/mode/controller domain',
        'WPR_RUNTIME_POPULATION_MIXED');
    }
    commonPopulation = population;
    const providerIdentity = verified.modelIdentity.featureProviderIdentity;
    if (commonFeatureProvider && !same(commonFeatureProvider, providerIdentity)) {
      fail('all opponent-policy WPR models must use the same trained feature provider',
        'WPR_RUNTIME_FEATURE_PROVIDER_MIXED');
    }
    if (trustedProviderOnly && !same(providerIdentity, runtimeProvider.identity)) {
      fail('trained WPR model identity is not the exact registered runtime provider identity',
        'WPR_RUNTIME_FEATURE_PROVIDER_MISMATCH');
    }
    commonFeatureProvider = providerIdentity;
    bundles.push({
      id: bundleId,
      evaluator,
      domain: verified.domain,
      opponentPolicyIdentity
    });
  }

  const featureContext = Object.freeze({
    populationId: commonPopulation.populationId,
    matchMode: commonPopulation.matchMode,
    sourceKind: commonPopulation.sourceKind,
    labelSource: commonPopulation.labelSource,
    seedProtocol: commonPopulation.seedProtocol,
    controllerCounts: commonPopulation.controllerCounts,
    startingAliveCounts: commonPopulation.startingAliveCounts,
    teammatePolicyIdentity: commonPopulation.teammatePolicyIdentity
  });
  return Object.freeze({
    simulator,
    maxWorldPolicyCells,
    bundles: Object.freeze(bundles.map(bundle => Object.freeze(bundle))),
    commonOwnPolicy,
    commonPopulation: Object.freeze(commonPopulation),
    simulatorTrainingBinding: commonSimulatorTrainingBinding,
    commonFeatureProvider,
    commonFeatureProviderImplementation,
    commonFeatureNames,
    featureContext,
    trustedProviderOnly
  });
}

function evaluateWprBeliefProjectionWithPrepared(featureProjection, prepared) {
  featureProjection = immutableSnapshot(featureProjection);
  if (!isRecord(featureProjection)
      || !R558_BELIEF_FEATURE_PROJECTION_SCHEMAS.includes(featureProjection.schema)
      || featureProjection.decisionPointReady !== true
      || featureProjection.wprReady !== true) {
    fail('a decision-point-ready #823 R558 feature projection is required',
      'WPR_RUNTIME_BELIEF_PROJECTION_NOT_READY');
  }
  const point = validateDecisionPoint(featureProjection.decisionPointIdentity);
  const cursor = validateCursor(featureProjection.decisionCursor, 'beliefProjection.decisionCursor');
  if (!same(cursor, point.decisionCursor)
      || sha(featureProjection.decisionCursorSha256, 'beliefProjection.decisionCursorSha256')
        !== sha256Hex(cursor)) {
    fail('belief projection cursor does not reproduce the exact R558 decision point',
      'WPR_RUNTIME_DECISION_CURSOR_MISMATCH');
  }
  const beliefProviderIdentity = validateBeliefProviderIdentity(
    featureProjection.provider, 'beliefProjection.provider'
  );
  const sourceResponseEvidence = validateSourceResponseEvidence(featureProjection.sourceEvidence);
  if (!Array.isArray(featureProjection.worldObservations)
      || featureProjection.worldObservations.length < 1
      || featureProjection.worldObservations.length > 32) {
    fail('belief projection must contain from 1 through 32 explicit state worlds',
      'WPR_RUNTIME_WORLD_WORKLOAD_EXCEEDED');
  }
  const coverage = featureProjection.coverage;
  if (!isRecord(coverage)
      || !Number.isSafeInteger(coverage.worldCount) || coverage.worldCount < 1
      || !Number.isSafeInteger(coverage.theoreticalWorldCount)
      || coverage.theoreticalWorldCount < coverage.worldCount
      || !Number.isSafeInteger(coverage.worldsOmitted) || coverage.worldsOmitted < 0
      || coverage.worldsOmitted !== coverage.theoreticalWorldCount - coverage.worldCount
      || typeof coverage.worldsComplete !== 'boolean'
      || typeof coverage.worldEnumerationStatus !== 'string' || !coverage.worldEnumerationStatus.trim()
      || coverage.worldCount !== featureProjection.worldObservations.length
      || (coverage.worldsComplete
        && (coverage.worldCount !== coverage.theoreticalWorldCount || coverage.worldsOmitted !== 0))
      || (!coverage.worldsComplete
        && coverage.worldCount === coverage.theoreticalWorldCount && coverage.worldsOmitted === 0)) {
    fail('belief projection world coverage metadata is incomplete or inconsistent',
      'WPR_RUNTIME_BELIEF_WORLD_COVERAGE_INVALID');
  }
  const { simulator, maxWorldPolicyCells, bundles } = prepared;
  const expectedCellCount = featureProjection.worldObservations.length * bundles.length;
  if (expectedCellCount > maxWorldPolicyCells || expectedCellCount > MAX_WPR_WORLD_CELLS) {
    fail('complete belief-world x opponent-policy grid exceeds the declared WPR inference budget; no cells were truncated',
      'WPR_RUNTIME_WORLD_WORKLOAD_EXCEEDED');
  }

  const worldRows = [];
  const worldIds = new Set();
  for (let index = 0; index < featureProjection.worldObservations.length; index++) {
    const observation = featureProjection.worldObservations[index];
    exactKeys(observation, [
      'schema', 'worldIdentity', 'decisionPointIdentity', 'observationCursor',
      'featureCutoff', 'postDecisionOutcomeIncluded', 'knownnessMap',
      'knownnessSha256', 'features'
    ], 'beliefProjection.worldObservations[' + index + ']');
    if (observation.schema !== R558_BELIEF_WORLD_OBSERVATION_SCHEMA
        || observation.featureCutoff !== 'pre_action_exclusive'
        || observation.postDecisionOutcomeIncluded !== false) {
      fail('belief world observation is not an exclusive pre-action R558 observation',
        'WPR_RUNTIME_DECISION_CUTOFF_INVALID');
    }
    const worldIdentity = validateWorldIdentity(
      observation.worldIdentity, 'beliefProjection.worldObservations[' + index + '].worldIdentity'
    );
    if (worldIdentity.evidenceRef !== sourceResponseEvidence.responseRef
        || worldIdentity.evidenceSha256 !== sourceResponseEvidence.evidenceSha256) {
      fail('belief world observation differs from the exact source response bound by the R558 projection',
        'WPR_RUNTIME_SOURCE_RESPONSE_MISMATCH');
    }
    if (worldIds.has(worldIdentity.worldId)) {
      fail('belief projection contains duplicate world identities', 'WPR_RUNTIME_WORLD_GRID_INVALID');
    }
    worldIds.add(worldIdentity.worldId);
    const observationPoint = validateDecisionPoint(observation.decisionPointIdentity);
    const observationCursor = validateCursor(
      observation.observationCursor, 'beliefProjection.worldObservations[' + index + '].observationCursor'
    );
    if (!same(observationPoint, point) || !same(observationCursor, cursor)) {
      fail('belief world observation differs from the exact R558 decision point/cursor',
        'WPR_RUNTIME_DECISION_POINT_MISMATCH');
    }
    if (!same(worldIdentity.beliefProviderIdentity, beliefProviderIdentity)) {
      fail('world identity does not match the top-level #823 belief provider',
        'WPR_RUNTIME_BELIEF_PROVIDER_MISMATCH');
    }
    if (!isRecord(observation.knownnessMap)
        || sha(observation.knownnessSha256, 'worldObservation.knownnessSha256')
          !== sha256Hex(observation.knownnessMap)
        || worldIdentity.knownnessSha256 !== observation.knownnessSha256.toLowerCase()) {
      fail('world knownness map digest does not match the R558 world identity',
        'WPR_RUNTIME_KNOWNNESS_DIGEST_MISMATCH');
    }
    if (!Array.isArray(observation.features)
        || observation.features.some(row => !isRecord(row)
          || typeof row.field !== 'string' || !row.field.trim()
          || (Object.prototype.hasOwnProperty.call(row, 'decisionEligible')
            && typeof row.decisionEligible !== 'boolean')
          || (Object.prototype.hasOwnProperty.call(row, 'temporalScope')
            && typeof row.temporalScope !== 'string'))) {
      fail('world feature projection must contain typed rows and Boolean decisionEligible flags when supplied',
        'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
    }
    validateWprFeatureProjectionRows(observation.features);
    // R246's latest-exchange profile is a composite, chronology-unverified
    // hypothesis. It must remain diagnostic-only until source-authenticated
    // event ordering and a decision cutoff exist; never admit a relabelled or
    // partially stripped version into a trained WPR feature provider.
    for (const row of observation.features) {
      const isConditionalLatestExchangeProfile =
        row.field === 'latent_profile.conditional-latest-exchange-profile'
        || row.alternativeKind === 'conditional_latest_exchange_profile';
      if (isConditionalLatestExchangeProfile
          && (row.field !== 'latent_profile.conditional-latest-exchange-profile'
            || row.alternativeKind !== 'conditional_latest_exchange_profile'
            || row.temporalScope !== 'conditional_composite_exchange_profile'
            || row.evidenceClass !== 'simulator_assumption'
            || row.knownness !== 'conditional_hypothesis'
            || row.value !== null
            || row.decisionEligible !== false
            || row.sourceEventChronologyAuthenticated !== false
            || row.probability !== null
            || row.probabilityStatus !== 'uncalibrated_not_assigned')) {
        fail('conditional latest-exchange profile must remain an unweighted, non-chronological simulator hypothesis excluded from WPR decision features',
          'WPR_RUNTIME_FEATURE_PROJECTION_INVALID');
      }
    }
    // Exchange-only observations and explicitly decision-ineligible hypotheses
    // are preserved upstream for diagnostics, but must never reach a trained
    // WPR feature provider as current decision-time inputs.
    const exchangeScopedFeatures = observation.features.filter(isWprExchangeScopedFeature);
    const decisionIneligibleFeatures = observation.features.filter(isWprDecisionIneligibleFeature);
    const decisionEligibleFeatures = observation.features.filter(row =>
      !isWprExchangeScopedFeature(row) && !isWprDecisionIneligibleFeature(row));
    const excludedExchangeFeatureRowCount = exchangeScopedFeatures.length;
    const excludedDecisionIneligibleFeatureRowCount = decisionIneligibleFeatures.length;
    const sanitizedObservation = immutableSnapshot({
      ...observation,
      features: decisionEligibleFeatures
    });
    worldRows.push({
      observation: sanitizedObservation,
      worldIdentity,
      excludedExchangeFeatureRowCount,
      excludedDecisionIneligibleFeatureRowCount
    });
  }


  const predictions = [];
  for (const { observation, worldIdentity } of worldRows) {
    // The provider implementation and identity are identical for every model,
    // so extract one immutable feature vector per state world and reuse it
    // across opponent-policy-specific model weights/calibration.
    const preparedFeatures = bundles[0].evaluator.extractFeatures(
      observation, prepared.featureContext
    );
    for (const bundle of bundles) {
      const contract = bundle.domain.contract;
      const prediction = bundle.evaluator.evaluateWithPreparedFeatures(
        preparedFeatures, preparedFeatures.observation, {
        schema: WPR_DECISION_CONTEXT_SCHEMA,
        decisionPointIdentity: point,
        observationCursor: cursor,
        featureCutoff: 'pre_action_exclusive',
        postDecisionOutcomeIncluded: false,
        populationContractSha256: bundle.domain.sha256,
        matchMode: contract.matchMode,
        controllerCounts: contract.controllerCounts,
        startingAliveCounts: contract.startingAliveCounts,
        opponentPolicyIdentity: bundle.opponentPolicyIdentity,
        simulatorIdentity: simulator,
        worldIdentity
      });
      predictions.push({
        worldId: worldIdentity.worldId,
        opponentPolicyIdentity: bundle.opponentPolicyIdentity,
        prediction
      });
    }
  }
  const matrix = evaluateWprConditionalWorldMatrix({
    decisionPointIdentity: point,
    stateWorlds: worldRows.map(row => row.worldIdentity),
    opponentPolicies: bundles.map(row => row.opponentPolicyIdentity),
    predictions
  });
  // Complete evaluation over the emitted worlds is independent from whether
  // the upstream belief provider enumerated its entire theoretical state space.
  const worldPolicyGridComplete = matrix.completedCellCount === matrix.expectedCellCount;
  const worldInventoryComplete = coverage.worldsComplete === true
    && coverage.worldCount === coverage.theoreticalWorldCount
    && coverage.worldsOmitted === 0;
  const trustedResult = immutableSnapshot({
    ...matrix,
    worldPolicyGridComplete,
    beliefProviderIdentity,
    worldInventory: Object.freeze({
      status: coverage.worldEnumerationStatus,
      generatedWorldCount: coverage.worldCount,
      theoreticalWorldCount: coverage.theoreticalWorldCount,
      omittedWorldCount: coverage.worldsOmitted,
      complete: worldInventoryComplete,
      likelihoodsAssigned: false
    }),
    decisionEligibility: Object.freeze({
      eventCursorBindingsAccepted: false,
      exchangeScopedFeatureRowsExcluded: worldRows.reduce(
        (sum, row) => sum + row.excludedExchangeFeatureRowCount, 0
      ),
      exchangeScopedFeatureRowsIncludedInPredictions: false,
      decisionIneligibleFeatureRowsExcluded: worldRows.reduce(
        (sum, row) => sum + row.excludedDecisionIneligibleFeatureRowCount, 0
      ),
      decisionIneligibleFeatureRowsIncludedInPredictions: false
    }),
    simulatorTrainingBinding: prepared.simulatorTrainingBinding,
    qualification: 'not_qualified_without_independent_source_bound_wpr_evaluation_and_integrated_match_quality_validation'
  }, { preserveObjectPrototype: true });
  if (prepared.trustedProviderOnly === true) {
    TRUSTED_WPR_BELIEF_PROJECTION_RESULTS.add(trustedResult);
  }
  return trustedResult;
}


function createDiagnosticWprBeliefProjectionEvaluator({
  modelBundles, simulatorIdentity, maxWorldPolicyCells = MAX_WPR_WORLD_CELLS
} = {}) {
  const prepared = prepareWprBeliefProjectionModels({
    modelBundles, simulatorIdentity, maxWorldPolicyCells, trustedProviderOnly: false
  });
  // Callback-backed evaluation remains available for explicitly diagnostic
  // comparison/tests, but it never receives the same-realm trust capability
  // consumed by Strategic Move.
  return Object.freeze({
    schema: 'veyra.wpr.diagnostic_world_evaluator_session.r558.v1',
    trustDisposition: 'untrusted_caller_supplied_feature_provider_diagnostic_only',
    modelBundleCount: prepared.bundles.length,
    simulatorIdentity: prepared.simulator,
    maxWorldPolicyCells: prepared.maxWorldPolicyCells,
    evaluate(featureProjection) {
      return evaluateWprBeliefProjectionWithPrepared(featureProjection, prepared);
    }
  });
}

function evaluateDiagnosticWprBeliefProjection({
  featureProjection, modelBundles, simulatorIdentity, maxWorldPolicyCells = MAX_WPR_WORLD_CELLS
} = {}) {
  return createDiagnosticWprBeliefProjectionEvaluator({
    modelBundles, simulatorIdentity, maxWorldPolicyCells
  }).evaluate(featureProjection);
}

function createWprBeliefProjectionEvaluator({
  modelBundles, simulatorIdentity, maxWorldPolicyCells = MAX_WPR_WORLD_CELLS
} = {}) {
  const prepared = prepareWprBeliefProjectionModels({
    modelBundles, simulatorIdentity, maxWorldPolicyCells, trustedProviderOnly: true
  });
  const session = Object.freeze({
    schema: 'veyra.wpr.population_bound_world_evaluator_session.r558.v1',
    modelBundleCount: prepared.bundles.length,
    simulatorIdentity: prepared.simulator,
    maxWorldPolicyCells: prepared.maxWorldPolicyCells,
    evaluate(featureProjection) {
      return evaluateWprBeliefProjectionWithPrepared(featureProjection, prepared);
    }
  });
  TRUSTED_WPR_BELIEF_PROJECTION_SESSIONS.add(session);
  return session;
}

function evaluateWprBeliefProjection({
  featureProjection, modelBundles, simulatorIdentity, maxWorldPolicyCells = MAX_WPR_WORLD_CELLS
} = {}) {
  return createWprBeliefProjectionEvaluator({
    modelBundles, simulatorIdentity, maxWorldPolicyCells
  }).evaluate(featureProjection);
}


function evaluateWprConditionalWorldMatrix({ decisionPointIdentity, stateWorlds, opponentPolicies, predictions } = {}) {
  const decisionPoint = validateDecisionPoint(decisionPointIdentity);
  if (!Array.isArray(stateWorlds) || stateWorlds.length < 1 || stateWorlds.length > 32) {
    fail('stateWorlds must contain from 1 through 32 explicitly enumerated states');
  }
  if (!Array.isArray(opponentPolicies) || opponentPolicies.length < 1 || opponentPolicies.length > 8) {
    fail('opponentPolicies must contain from 1 through 8 frozen policies');
  }
  if (!Array.isArray(predictions)) fail('predictions must be an array');
  const worlds = stateWorlds.map((row, index) => validateWorldIdentity(row, 'stateWorlds[' + index + ']'));
  const worldIds = worlds.map(row => row.worldId);
  if (new Set(worldIds).size !== worldIds.length) fail('stateWorlds contains duplicate worldId values');
  // Keep source-world IDs for prediction and provenance joins, but measure
  // semantic state diversity by the canonical state/knownness materialization.
  const stateWorldIdentityKeys = new Set(worlds.map(world => stable({
    worldStateSha256: world.worldStateSha256,
    knownnessSha256: world.knownnessSha256
  })));
  const policies = opponentPolicies.map((row, index) => validateOpponentPolicyIdentity(row, 'opponentPolicies[' + index + ']'));
  const policyKeys = policies.map(row => stable(row));
  if (new Set(policyKeys).size !== policyKeys.length) fail('opponentPolicies contains duplicate frozen identities');
  const expectedCellCount = worlds.length * policies.length;
  if (expectedCellCount > MAX_WPR_WORLD_CELLS || predictions.length !== expectedCellCount) {
    fail('WPR prediction grid must exactly cover every enumerated state-world × opponent-policy cell',
      'WPR_RUNTIME_WORLD_GRID_INCOMPLETE');
  }
  const worldById = new Map(worlds.map(row => [row.worldId, row]));
  const policyByKey = new Map(policies.map(row => [stable(row), row]));
  const seen = new Set();
  const modelBindingByPolicy = new Map();
  let ownPolicyIdentity = null;
  let simulatorIdentity = null;
  let providerIdentity = null;
  let minimumProbability = Infinity;
  let maximumProbability = -Infinity;
  const perWorld = new Map(worlds.map(world => [world.worldId, {
    worldId: world.worldId,
    worldStateSha256: world.worldStateSha256,
    knownnessSha256: world.knownnessSha256,
    minProbability: Infinity,
    maxProbability: -Infinity,
    cellCount: 0
  }]));
  const normalized = predictions.map((row, index) => {
    exactKeys(row, ['worldId', 'opponentPolicyIdentity', 'prediction'], 'predictions[' + index + ']');
    const world = worldById.get(text(row.worldId, 'predictions[' + index + '].worldId'));
    const opponent = validateOpponentPolicyIdentity(row.opponentPolicyIdentity,
      'predictions[' + index + '].opponentPolicyIdentity');
    if (!world) fail('WPR prediction refers to a world outside the declared inventory',
      'WPR_RUNTIME_WORLD_GRID_INVALID');
    const policyKey = stable(opponent);
    if (!policyByKey.has(policyKey)) fail('WPR prediction refers to an undeclared opponent policy',
      'WPR_RUNTIME_WORLD_GRID_INVALID');
    const cellKey = world.worldId + '::' + policyKey;
    if (seen.has(cellKey)) fail('WPR prediction grid contains a duplicate cell', 'WPR_RUNTIME_WORLD_GRID_INVALID');
    seen.add(cellKey);
    const prediction = row.prediction;
    if (!isRecord(prediction) || prediction.schema !== 'veyra.wpr.conditional_prediction.r558.v1') {
      fail('WPR conditional prediction schema is unsupported', 'WPR_RUNTIME_PREDICTION_INVALID');
    }
    if (!same(prediction.worldIdentity, world)
        || !same(prediction.opponentPolicyIdentity, opponent)
        || !same(prediction.decisionPointIdentity, decisionPoint)) {
      fail('WPR prediction provenance differs from its declared decision/world/policy cell',
        'WPR_RUNTIME_PREDICTION_PROVENANCE_MISMATCH');
    }
    const probability = finite(prediction.probability, 'prediction.probability');
    const rawProbability = finite(prediction.rawProbability, 'prediction.rawProbability');
    if (probability < 0 || probability > 1 || rawProbability < 0 || rawProbability > 1
        || !/^[a-f0-9]{64}$/i.test(prediction.modelSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(prediction.calibrationSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(prediction.populationContractSha256 || '')
        || !['cluster_cross_fitted_identity_fallback', 'cluster_cross_fitted_platt',
          'cluster_cross_fitted_isotonic'].includes(prediction.calibrationKind)) {
      fail('WPR prediction values or model/calibration identities are invalid',
        'WPR_RUNTIME_PREDICTION_INVALID');
    }
    // An opponent-policy binding is one trained model + calibration over all
    // supplied state worlds. It must not silently swap fit artifacts mid-grid.
    const modelBinding = {
      modelSha256: prediction.modelSha256.toLowerCase(),
      calibrationSha256: prediction.calibrationSha256.toLowerCase(),
      calibrationKind: prediction.calibrationKind,
      populationContractSha256: prediction.populationContractSha256.toLowerCase()
    };
    const previousModelBinding = modelBindingByPolicy.get(policyKey);
    if (previousModelBinding && !same(previousModelBinding, modelBinding)) {
      fail('WPR state worlds change the trained model/calibration/population binding for one opponent policy',
        'WPR_RUNTIME_POLICY_MODEL_BINDING_MIXED');
    }
    modelBindingByPolicy.set(policyKey, modelBinding);
    const own = validateOwnPolicyIdentity(prediction.policyIdentity, 'prediction.policyIdentity');
    const simulator = validateSimulatorIdentity(prediction.simulatorIdentity, 'prediction.simulatorIdentity');
    const provider = validateFeatureProviderIdentity(
      prediction.featureProviderIdentity, prediction.featureProviderIdentitySha256,
      'prediction.featureProviderIdentity'
    );
    if (prediction.outcomeTarget !== WPR_MODEL_OUTCOME_TARGET
        || prediction.drawTreatment !== WPR_MODEL_DRAW_TREATMENT
        || prediction.forecast !== 'terminal_match_outcome_from_exclusive_pre_action_state') {
      fail('WPR prediction outcome/forecast semantics are unsupported', 'WPR_RUNTIME_PREDICTION_INVALID');
    }
    if (ownPolicyIdentity && !same(ownPolicyIdentity, own)) {
      fail('WPR conditional worlds mix the controlled policy identity', 'WPR_RUNTIME_POLICY_MIXED');
    }
    if (simulatorIdentity && !same(simulatorIdentity, simulator)) {
      fail('WPR conditional worlds mix simulator identities', 'WPR_RUNTIME_SIMULATOR_MIXED');
    }
    if (providerIdentity && !same(providerIdentity, provider.identity)) {
      fail('WPR conditional worlds mix feature-provider identities', 'WPR_RUNTIME_FEATURE_PROVIDER_MIXED');
    }
    ownPolicyIdentity = own;
    simulatorIdentity = simulator;
    providerIdentity = provider.identity;
    minimumProbability = Math.min(minimumProbability, probability);
    maximumProbability = Math.max(maximumProbability, probability);
    const worldSummary = perWorld.get(world.worldId);
    worldSummary.minProbability = Math.min(worldSummary.minProbability, probability);
    worldSummary.maxProbability = Math.max(worldSummary.maxProbability, probability);
    worldSummary.cellCount++;
    return Object.freeze({
      worldId: world.worldId,
      worldStateSha256: world.worldStateSha256,
      knownnessSha256: world.knownnessSha256,
      opponentPolicyIdentity: opponent,
      probability,
      rawProbability,
      calibrationKind: prediction.calibrationKind,
      modelSha256: prediction.modelSha256,
      calibrationSha256: prediction.calibrationSha256,
      populationContractSha256: prediction.populationContractSha256
    });
  });
  if (seen.size !== expectedCellCount) fail('WPR prediction grid is missing one or more declared cells',
    'WPR_RUNTIME_WORLD_GRID_INCOMPLETE');
  const perWorldSummary = [...perWorld.values()].map(row => {
    if (row.cellCount !== policies.length) fail('WPR state world lacks a complete opponent-policy comparison',
      'WPR_RUNTIME_WORLD_GRID_INCOMPLETE');
    return Object.freeze({
      worldId: row.worldId,
      worldStateSha256: row.worldStateSha256,
      knownnessSha256: row.knownnessSha256,
      minProbability: row.minProbability,
      maxProbability: row.maxProbability,
      cellCount: row.cellCount
    });
  });
  return Object.freeze({
    schema: WPR_CONDITIONAL_WORLD_MATRIX_SCHEMA,
    status: 'complete_conditional_world_matrix',
    decisionPointIdentity: decisionPoint,
    ownPolicyIdentity,
    simulatorIdentity,
    featureProviderIdentity: providerIdentity,
    stateWorldCount: stateWorldIdentityKeys.size,
    worldIdCount: worlds.length,
    opponentPolicyCount: policies.length,
    expectedCellCount,
    completedCellCount: normalized.length,
    probabilitiesAssigned: false,
    worldLikelihoodsAssigned: false,
    weightedProbability: null,
    aggregation: 'unweighted_conditional_min_max_over_enumerated_state_worlds_and_opponent_policies',
    probabilityRange: Object.freeze({ min: minimumProbability, max: maximumProbability }),
    worldKnownness: Object.freeze(worlds.map(world => Object.freeze({
      worldId: world.worldId,
      worldStateSha256: world.worldStateSha256,
      knownnessSha256: world.knownnessSha256
    }))),
    perWorld: Object.freeze(perWorldSummary),
    predictions: Object.freeze(normalized),
    liveSubmissionAuthorized: false,
    qualification: 'not_qualified_without_independent_source_bound_wpr_evaluation_and_integrated_match_quality_validation'
  });
}

module.exports = Object.freeze({
  CANDIDATE_CONTINUATION_FEATURE_PROVIDER,
  PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY,
  PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY_SHA256,
  buildCandidateContinuationFeatures: CandidateContinuationFeatures.buildCandidateContinuationFeatures,
  WPR_MODEL_OUTCOME_TARGET,
  WPR_MODEL_DRAW_TREATMENT,
  WPR_DECISION_CONTEXT_SCHEMA,
  WPR_CONDITIONAL_WORLD_MATRIX_SCHEMA,
  validateWprModel,
  validatePopulationContract,
  verifyBoundWprModel,
  predictWprRaw,
  applyWprCalibration,
  validateCandidateContinuationReceipt,
  immutableSnapshot,
  validateFeatureProviderIdentity,
  finiteVector,
  evaluateCandidateContinuation: evaluateCandidateContinuationReceipt,
  createPopulationBoundWprEvaluator,
  createWprBeliefProjectionEvaluator,
  createDiagnosticWprBeliefProjectionEvaluator,
  isTrustedWprBeliefProjectionEvaluatorSession,
  isTrustedWprBeliefProjectionResult,
  assertTrustedWprBeliefProjectionEvaluatorSession,
  assertTrustedWprBeliefProjectionResult,
  evaluateWprConditionalWorldMatrix,
  evaluateWprBeliefProjection,
  evaluateDiagnosticWprBeliefProjection
});
