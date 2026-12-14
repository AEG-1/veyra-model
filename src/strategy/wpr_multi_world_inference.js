'use strict';

const { sha256Hex, stable } = __require('src/core/sha256.js');

const R419_POPULATION_SCHEMA = 'veyra.wpr.population_domain.r419.v1';
const R419_BOUND_MODEL_SCHEMA = 'veyra.wpr.population_bound_model.r419.v1';
const R419_CALIBRATION_BINDING_SCHEMA = 'veyra.wpr.population_calibration_binding.r419.v1';
const R369_CALIBRATION_MODEL_BINDING_SCHEMA = 'veyra.r369.wpr_calibration_model_binding.v1';
const R369_CALIBRATION_EVALUATOR_SCHEMA = 'veyra.r369.wpr_calibration_evaluator_identity.v2';
const R273_FEATURE_PROVIDER_SCHEMA = 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1';
const DECISION_POINT_SCHEMA = 'veyra.strategic_move.decision_point_identity.r558.v1';
const MULTI_WORLD_WPR_SCHEMA = 'veyra.wpr.multi_world_conditional_inference.r558.v1';
const KNOWNNESS_SCHEMA = 'veyra.opponent_state.belief_knownness.r558.v1';
const WORLD_EVIDENCE_CLASSES = new Set([
  'observed_context', 'cross_source_inference', 'historical_inference', 'simulator_assumption'
]);
const MODEL_OUTCOME_TARGET = 'policy_side_win_conditional_on_non_draw';
const MODEL_DRAW_TREATMENT = 'excluded_from_binary_fit_and_binary_metrics';

function fail(message, code = 'WPR_MULTI_WORLD_CONTRACT_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function copyDataRecord(value, label, expectedKeys = null) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(label + ' must be a plain data object');
  }
  let prototype, keys, descriptors;
  try {
    prototype = Object.getPrototypeOf(value);
    keys = Reflect.ownKeys(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch (_) {
    fail(label + ' must be safely inspectable');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    fail(label + ' must not inherit fields');
  }
  if (keys.some(key => typeof key !== 'string')) {
    fail(label + ' must not contain symbol keys');
  }
  const names = keys.slice().sort();
  if (expectedKeys && stable(names) !== stable(expectedKeys.slice().sort())) {
    fail(label + ' must contain exactly: ' + expectedKeys.join(', '));
  }
  const output = {};
  for (const key of names) {
    const descriptor = descriptors[key];
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      fail(label + '.' + key + ' must be an own data property');
    }
    output[key] = descriptor.value;
  }
  return output;
}
function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a nonempty string');
  return value.trim();
}
function digest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    fail(label + ' must be a SHA-256 digest');
  }
  return value.toLowerCase();
}
function safeCount(value, label, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    fail(label + ' must be a safe integer in [' + minimum + ',' + maximum + ']');
  }
  return value;
}
function same(left, right) { return stable(left) === stable(right); }
function sameArray(left, right) {
  return Array.isArray(left) && Array.isArray(right)
    && left.length === right.length && left.every((value, index) => value === right[index]);
}
function sorted(values) { return values.slice().sort(); }
function expectedCalibrationFoldAssignments(clusters, foldCount) {
  const ordered = clusters.map(cluster => ({
    cluster,
    key: sha256Hex({ schema: 'R369_WPR_CAL_FOLD', cluster })
  })).sort((left, right) => left.key.localeCompare(right.key));
  const foldByCluster = new Map();
  ordered.forEach((row, index) => foldByCluster.set(row.cluster, index % foldCount));
  return clusters.slice().sort().map(cluster => ({ cluster, foldIndex: foldByCluster.get(cluster) }));
}
function identity3(value, label) {
  const row = copyDataRecord(value, label, ['id', 'version', 'configSha256']);
  return {
    id: text(row.id, label + '.id'),
    version: text(row.version, label + '.version'),
    configSha256: digest(row.configSha256, label + '.configSha256')
  };
}
function sourceIdentity(value, label) {
  const row = copyDataRecord(value, label, ['schema', 'id', 'version', 'configSha256', 'sourceSha256']);
  return {
    schema: text(row.schema, label + '.schema'),
    id: text(row.id, label + '.id'),
    version: text(row.version, label + '.version'),
    configSha256: digest(row.configSha256, label + '.configSha256'),
    sourceSha256: digest(row.sourceSha256, label + '.sourceSha256')
  };
}
function validateFeatureProviderIdentity(identity, identitySha256, label) {
  const normalized = sourceIdentity(identity, label);
  if (normalized.schema !== R273_FEATURE_PROVIDER_SCHEMA
      || digest(identitySha256, label + ' digest') !== sha256Hex(normalized)) {
    fail(label + ' does not match the declared R273 feature-provider identity',
      'WPR_MULTI_WORLD_FEATURE_PROVIDER_MISMATCH');
  }
  return normalized;
}
function validateControllerSide(value, label) {
  const side = copyDataRecord(value, label, ['engine', 'gameAi', 'player']);
  return {
    engine: safeCount(side.engine, label + '.engine'),
    gameAi: safeCount(side.gameAi, label + '.gameAi'),
    player: safeCount(side.player, label + '.player')
  };
}
function validatePopulationContract(value) {
  const keys = [
    'schema', 'populationId', 'matchMode', 'sourceKind', 'labelSource', 'seedProtocol',
    'policyId', 'policyVersion', 'policyConfigSha256', 'simulatorVersion',
    'opponentPolicyId', 'opponentPolicyVersion', 'opponentPolicyConfigSha256',
    'teammatePolicyId', 'teammatePolicyVersion', 'teammatePolicyConfigSha256',
    'controllerCounts', 'startingAliveCounts'
  ];
  const raw = copyDataRecord(value, 'populationContract', keys);
  if (raw.schema !== R419_POPULATION_SCHEMA
      || !['engine_vs_defense_ai', 'engine_plus_game_ai_teammates_vs_defense_ai', 'engine_vs_engine'].includes(raw.populationId)
      || !['1v1', '5v5'].includes(raw.matchMode)
      || raw.sourceKind !== 'engine_simulator'
      || raw.labelSource !== 'engine_terminal_outcome'
      || raw.seedProtocol !== 'deterministic_no_luck') {
    fail('populationContract does not match the R419 WPR population schema');
  }
  const policyId = text(raw.policyId, 'populationContract.policyId');
  const policyVersion = text(raw.policyVersion, 'populationContract.policyVersion');
  const policyConfigSha256 = digest(raw.policyConfigSha256, 'populationContract.policyConfigSha256');
  const simulatorVersion = text(raw.simulatorVersion, 'populationContract.simulatorVersion');
  const opponentPolicyId = text(raw.opponentPolicyId, 'populationContract.opponentPolicyId');
  const opponentPolicyVersion = text(raw.opponentPolicyVersion, 'populationContract.opponentPolicyVersion');
  const opponentPolicyConfigSha256 = digest(raw.opponentPolicyConfigSha256, 'populationContract.opponentPolicyConfigSha256');
  const teammatePolicyId = raw.teammatePolicyId == null ? null : text(raw.teammatePolicyId, 'populationContract.teammatePolicyId');
  const teammatePolicyVersion = raw.teammatePolicyVersion == null ? null : text(raw.teammatePolicyVersion, 'populationContract.teammatePolicyVersion');
  const teammatePolicyConfigSha256 = raw.teammatePolicyConfigSha256 == null
    ? null : digest(raw.teammatePolicyConfigSha256, 'populationContract.teammatePolicyConfigSha256');
  if ((teammatePolicyId === null) !== (teammatePolicyVersion === null)
      || (teammatePolicyId === null) !== (teammatePolicyConfigSha256 === null)) {
    fail('populationContract teammate policy identity must be all present or all absent');
  }
  if (opponentPolicyId === policyId && raw.populationId !== 'engine_vs_engine') {
    fail('populationContract own and opponent policies must differ outside Engine mirror mode');
  }
  const counts = copyDataRecord(raw.controllerCounts, 'populationContract.controllerCounts', ['ally', 'enemy']);
  const controllerCounts = {
    ally: validateControllerSide(counts.ally, 'populationContract.controllerCounts.ally'),
    enemy: validateControllerSide(counts.enemy, 'populationContract.controllerCounts.enemy')
  };
  const slots = raw.matchMode === '1v1' ? 1 : 5;
  const sideTotal = side => side.engine + side.gameAi + side.player;
  if (sideTotal(controllerCounts.ally) !== slots || sideTotal(controllerCounts.enemy) !== slots) {
    fail('populationContract controller counts do not match matchMode');
  }
  const starting = copyDataRecord(raw.startingAliveCounts, 'populationContract.startingAliveCounts', ['ally', 'enemy']);
  const startingAliveCounts = {
    ally: safeCount(starting.ally, 'populationContract.startingAliveCounts.ally', 1, slots),
    enemy: safeCount(starting.enemy, 'populationContract.startingAliveCounts.enemy', 1, slots)
  };
  const ally = controllerCounts.ally, enemy = controllerCounts.enemy;
  if (raw.populationId === 'engine_vs_defense_ai'
      && (ally.engine !== slots || ally.gameAi !== 0 || ally.player !== 0
        || enemy.engine !== 0 || enemy.gameAi !== slots || enemy.player !== 0 || teammatePolicyId !== null)) {
    fail('populationContract does not match engine_vs_defense_ai controller composition');
  }
  if (raw.populationId === 'engine_plus_game_ai_teammates_vs_defense_ai'
      && (ally.engine !== 1 || ally.gameAi !== slots - 1 || ally.player !== 0
        || enemy.engine !== 0 || enemy.gameAi !== slots || enemy.player !== 0 || teammatePolicyId === null)) {
    fail('populationContract does not match hybrid controller composition');
  }
  if (raw.populationId === 'engine_vs_engine'
      && (ally.engine < 1 || enemy.engine < 1 || ally.gameAi || ally.player || enemy.gameAi || enemy.player
        || teammatePolicyId !== null)) {
    fail('populationContract does not match engine_vs_engine controller composition');
  }
  return {
    schema: R419_POPULATION_SCHEMA,
    populationId: raw.populationId,
    matchMode: raw.matchMode,
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId, policyVersion, policyConfigSha256, simulatorVersion,
    opponentPolicyId, opponentPolicyVersion, opponentPolicyConfigSha256,
    teammatePolicyId, teammatePolicyVersion, teammatePolicyConfigSha256,
    controllerCounts, startingAliveCounts
  };
}
function validateWprModel(modelValue) {
  const model = copyDataRecord(modelValue, 'WPR model');
  if (model.kind !== 'engine_self_play_wpr' || model.version !== 6
      || model.outcomeTarget !== MODEL_OUTCOME_TARGET
      || model.drawTreatment !== MODEL_DRAW_TREATMENT) {
    fail('WPR model must be the maintained v6 non-draw conditional outcome model',
      'WPR_MULTI_WORLD_MODEL_INVALID');
  }
  const counts = copyDataRecord(model.trainingOutcomeCounts, 'WPR model trainingOutcomeCounts',
    ['totalRollouts', 'decisiveRollouts', 'drawRollouts', 'policySideWins', 'opponentSideWins']);
  for (const key of Object.keys(counts)) safeCount(counts[key], 'WPR model trainingOutcomeCounts.' + key);
  if (counts.totalRollouts !== model.trainingRolloutCount
      || counts.totalRollouts !== counts.decisiveRollouts + counts.drawRollouts
      || counts.decisiveRollouts !== counts.policySideWins + counts.opponentSideWins
      || counts.decisiveRollouts < 20 || counts.policySideWins < 1 || counts.opponentSideWins < 1) {
    fail('WPR model training outcome counts are inconsistent', 'WPR_MULTI_WORLD_MODEL_INVALID');
  }
  const policyId = text(model.policyId, 'WPR model policyId');
  const policyVersion = text(model.policyVersion, 'WPR model policyVersion');
  const policyConfigSha256 = digest(model.policyConfigSha256, 'WPR model policyConfigSha256');
  const simulatorVersion = text(model.simulatorVersion, 'WPR model simulatorVersion');
  const clusters = model.trainingInitialStateClusters;
  const hashes = model.trainingInitialStateHashes;
  if (!Array.isArray(clusters) || clusters.length < 5
      || clusters.some(value => typeof value !== 'string' || !value.trim())
      || new Set(clusters).size !== clusters.length
      || !Array.isArray(hashes) || hashes.length === 0
      || hashes.some(value => !/^[a-f0-9]{64}$/i.test(value))
      || new Set(hashes.map(value => value.toLowerCase())).size !== hashes.length) {
    fail('WPR model training root provenance is invalid', 'WPR_MULTI_WORLD_MODEL_INVALID');
  }
  const sortedClusters = sorted(clusters);
  const sortedHashes = sorted(hashes.map(value => value.toLowerCase()));
  const roots = model.trainingRootIdentities;
  if (!Array.isArray(roots) || roots.length !== hashes.length
      || roots.some(row => !row || typeof row.cluster !== 'string' || !clusters.includes(row.cluster)
        || !/^[a-f0-9]{64}$/i.test(row.initialStateSha256 || ''))
      || new Set(roots.map(row => row.initialStateSha256.toLowerCase())).size !== roots.length
      || !sameArray(roots.map(row => row.initialStateSha256.toLowerCase()), sortedHashes)
      || !sameArray(sorted([...new Set(roots.map(row => row.cluster))]), sortedClusters)) {
    fail('WPR model root-to-cluster mapping is invalid', 'WPR_MULTI_WORLD_MODEL_INVALID');
  }
  if (!Number.isSafeInteger(model.trainingDecisiveInitialStateClusterCount)
      || model.trainingDecisiveInitialStateClusterCount < 5
      || model.trainingDecisiveInitialStateClusterCount > clusters.length
      || !Number.isSafeInteger(model.trainingDrawOnlyInitialStateClusterCount)
      || model.trainingDrawOnlyInitialStateClusterCount < 0
      || model.trainingDecisiveInitialStateClusterCount + model.trainingDrawOnlyInitialStateClusterCount !== clusters.length
      || !/^[a-f0-9]{64}$/i.test(model.trainingDecisiveInitialStateClustersSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(model.trainingRowsSha256 || '')) {
    fail('WPR model training evidence summary is invalid', 'WPR_MULTI_WORLD_MODEL_INVALID');
  }
  const features = model.featureNames;
  const coefficients = model.coefficients;
  if (!Array.isArray(features) || !features.length
      || features.some(name => typeof name !== 'string' || !name.trim())
      || new Set(features).size !== features.length
      || !Array.isArray(coefficients) || coefficients.length !== features.length + 1
      || coefficients.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    fail('WPR model feature/coefficients are invalid', 'WPR_MULTI_WORLD_MODEL_INVALID');
  }
  const provider = validateFeatureProviderIdentity(
    model.rolloutFeatureProviderIdentity, model.rolloutFeatureProviderIdentitySha256, 'WPR model feature provider'
  );
  const trainer = copyDataRecord(model.trainerOptions, 'WPR model trainerOptions', ['epochs', 'learningRate', 'lambda']);
  safeCount(trainer.epochs, 'WPR model trainerOptions.epochs', 1);
  if (!Number.isFinite(trainer.learningRate) || trainer.learningRate <= 0
      || !Number.isFinite(trainer.lambda) || trainer.lambda < 0) {
    fail('WPR model trainerOptions are invalid', 'WPR_MULTI_WORLD_MODEL_INVALID');
  }
  const core = {
    policyId, policyVersion, policyConfigSha256, simulatorVersion,
    rolloutFeatureProviderIdentity: provider,
    rolloutFeatureProviderIdentitySha256: model.rolloutFeatureProviderIdentitySha256,
    featureNames: features, coefficients,
    outcomeTarget: MODEL_OUTCOME_TARGET, drawTreatment: MODEL_DRAW_TREATMENT,
    trainingOutcomeCounts: counts,
    trainingDecisiveInitialStateClusterCount: model.trainingDecisiveInitialStateClusterCount,
    trainingDecisiveInitialStateClustersSha256: model.trainingDecisiveInitialStateClustersSha256,
    trainingDrawOnlyInitialStateClusterCount: model.trainingDrawOnlyInitialStateClusterCount,
    trainingRowsSha256: model.trainingRowsSha256,
    trainingInitialStateClusters: clusters, trainingInitialStateHashes: hashes,
    trainingRootIdentities: roots, trainerOptions: trainer
  };
  if (digest(model.modelSha256, 'WPR model modelSha256') !== sha256Hex(core)) {
    fail('WPR model digest does not match its immutable v6 model core', 'WPR_MULTI_WORLD_MODEL_DIGEST_MISMATCH');
  }
  return { model, provider, policyIdentity: { id: policyId, version: policyVersion, configSha256: policyConfigSha256 },
    simulatorVersion, clusters: sortedClusters, hashes: sortedHashes };
}
function validateCalibrationModelBinding(calibration, modelInfo) {
  const binding = copyDataRecord(calibration.modelBinding, 'WPR calibration modelBinding', [
    'schema', 'modelSha256', 'trainingRowsSha256', 'trainingInitialStateClusters',
    'trainingInitialStateHashes', 'trainingRootIdentities', 'trainingRootIdentitiesSha256',
    'featureNames', 'featureNamesSha256', 'policyIdentity', 'simulatorVersion',
    'trainerOptions', 'trainerOptionsSha256', 'rolloutFeatureProviderIdentity',
    'rolloutFeatureProviderIdentitySha256', 'foldCount', 'foldAssignments',
    'foldAssignmentsSha256', 'calibrationMethod', 'evaluatorIdentity', 'bindingSha256'
  ]);
  if (binding.schema !== R369_CALIBRATION_MODEL_BINDING_SCHEMA
      || binding.modelSha256 !== modelInfo.model.modelSha256
      || binding.trainingRowsSha256 !== modelInfo.model.trainingRowsSha256
      || !sameArray(binding.trainingInitialStateClusters, modelInfo.clusters)
      || !sameArray(binding.trainingInitialStateHashes, modelInfo.hashes)
      || !same(binding.trainingRootIdentities, modelInfo.model.trainingRootIdentities)
      || binding.trainingRootIdentitiesSha256 !== sha256Hex(binding.trainingRootIdentities)
      || !sameArray(binding.featureNames, modelInfo.model.featureNames)
      || binding.featureNamesSha256 !== sha256Hex(binding.featureNames)
      || !same(binding.policyIdentity, modelInfo.policyIdentity)
      || binding.simulatorVersion !== modelInfo.simulatorVersion
      || !same(binding.trainerOptions, modelInfo.model.trainerOptions)
      || binding.trainerOptionsSha256 !== sha256Hex(binding.trainerOptions)
      || !same(binding.rolloutFeatureProviderIdentity, modelInfo.provider)
      || binding.rolloutFeatureProviderIdentitySha256 !== modelInfo.model.rolloutFeatureProviderIdentitySha256
      || binding.rolloutFeatureProviderIdentitySha256 !== sha256Hex(binding.rolloutFeatureProviderIdentity)
      || !Number.isSafeInteger(binding.foldCount) || binding.foldCount < 2 || binding.foldCount > 5
      || binding.foldCount !== Math.min(5, Math.floor(modelInfo.clusters.length / 5))
      || !Array.isArray(binding.foldAssignments) || !binding.foldAssignments.length
      || binding.foldAssignmentsSha256 !== sha256Hex(binding.foldAssignments)
      || !['platt', 'isotonic'].includes(binding.calibrationMethod)) {
    fail('WPR calibration modelBinding does not match the exact R369 model/provider/policy/simulator identities',
      'WPR_MULTI_WORLD_CALIBRATION_BINDING_MISMATCH');
  }
  const assignments = binding.foldAssignments.map((row, index) => {
    const item = copyDataRecord(row, 'WPR calibration fold assignment ' + index, ['cluster', 'foldIndex']);
    return { cluster: text(item.cluster, 'fold assignment cluster'), foldIndex: safeCount(item.foldIndex, 'fold assignment index', 0, binding.foldCount - 1) };
  });
  const calibrationFoldAssignments = Array.isArray(calibration.foldAssignments)
    ? calibration.foldAssignments.map((row, index) => {
      const item = copyDataRecord(row, 'WPR calibration top-level fold assignment ' + index, ['cluster', 'foldIndex']);
      return { cluster: text(item.cluster, 'calibration fold assignment cluster'),
        foldIndex: safeCount(item.foldIndex, 'calibration fold assignment index', 0, binding.foldCount - 1) };
    }) : null;
  const expectedAssignments = expectedCalibrationFoldAssignments(modelInfo.clusters, binding.foldCount);
  const expectedCalibrationMethod = calibration.kind === 'cluster_cross_fitted_isotonic' ? 'isotonic' : 'platt';
  if (!sameArray(assignments.map(row => row.cluster), modelInfo.clusters)
      || new Set(assignments.map(row => row.cluster)).size !== assignments.length
      || !same(assignments, expectedAssignments)
      || binding.foldCount !== calibration.foldCount
      || !same(calibrationFoldAssignments, assignments)
      || binding.calibrationMethod !== expectedCalibrationMethod) {
    fail('WPR calibration fold assignments, method or count diverge from the canonical R369 calibration artifact',
      'WPR_MULTI_WORLD_CALIBRATION_BINDING_MISMATCH');
  }
  const evaluator = copyDataRecord(binding.evaluatorIdentity, 'WPR calibration evaluatorIdentity', [
    'schema', 'id', 'version', 'implementationSha256', 'identitySha256'
  ]);
  const evaluatorCore = {
    schema: text(evaluator.schema, 'calibration evaluator schema'),
    id: text(evaluator.id, 'calibration evaluator id'),
    version: safeCount(evaluator.version, 'calibration evaluator version', 1),
    implementationSha256: digest(evaluator.implementationSha256, 'calibration evaluator implementationSha256')
  };
  if (evaluatorCore.schema !== R369_CALIBRATION_EVALUATOR_SCHEMA
      || evaluatorCore.id !== 'engine_learning_pipeline.r369.cross_fitted_wpr_calibration'
      || evaluatorCore.version !== 2
      || evaluator.identitySha256 !== sha256Hex(evaluatorCore)) {
    fail('WPR calibration evaluator implementation identity is invalid',
      'WPR_MULTI_WORLD_CALIBRATION_BINDING_MISMATCH');
  }
  const { bindingSha256, ...core } = binding;
  if (digest(bindingSha256, 'WPR calibration modelBinding bindingSha256') !== sha256Hex(core)) {
    fail('WPR calibration modelBinding digest mismatch', 'WPR_MULTI_WORLD_CALIBRATION_BINDING_MISMATCH');
  }
  return binding;
}
function validateCalibrationArtifact(calibrationValue, modelInfo) {
  const calibration = copyDataRecord(calibrationValue, 'WPR calibration');
  const calibrationSha256 = digest(calibration.calibrationSha256, 'WPR calibration calibrationSha256');
  const body = { ...calibration };
  delete body.calibrationSha256;
  if (calibration.version !== 2
      || !['cluster_cross_fitted_platt', 'cluster_cross_fitted_isotonic', 'cluster_cross_fitted_identity_fallback'].includes(calibration.kind)
      || calibrationSha256 !== sha256Hex(body)
      || !sameArray(calibration.trainingClusters, modelInfo.clusters)
      || !sameArray(calibration.trainingInitialStateHashes, modelInfo.hashes)
      || !same(calibration.trainingRootIdentities, modelInfo.model.trainingRootIdentities)
      || safeCount(calibration.outOfFoldCount, 'WPR calibration outOfFoldCount', 20) < 20
      || !Number.isSafeInteger(calibration.foldCount) || calibration.foldCount < 2 || calibration.foldCount > 5) {
    fail('WPR calibration artifact digest, root coverage or outcome count is invalid',
      'WPR_MULTI_WORLD_CALIBRATION_INVALID');
  }
  validateFeatureProviderIdentity(
    calibration.rolloutFeatureProviderIdentity, calibration.rolloutFeatureProviderIdentitySha256,
    'WPR calibration feature provider'
  );
  if (!same(calibration.rolloutFeatureProviderIdentity, modelInfo.provider)
      || calibration.rolloutFeatureProviderIdentitySha256 !== modelInfo.model.rolloutFeatureProviderIdentitySha256) {
    fail('WPR calibration feature-provider identity differs from the WPR model',
      'WPR_MULTI_WORLD_CALIBRATION_BINDING_MISMATCH');
  }
  validateCalibrationModelBinding(calibration, modelInfo);
  if (calibration.kind === 'cluster_cross_fitted_platt') {
    if (!Number.isFinite(calibration.coefficients?.intercept)
        || !Number.isFinite(calibration.coefficients?.slope) || calibration.coefficients.slope < 0) {
      fail('WPR Platt calibration coefficients are invalid', 'WPR_MULTI_WORLD_CALIBRATION_INVALID');
    }
  } else if (calibration.kind === 'cluster_cross_fitted_isotonic') {
    if (!Array.isArray(calibration.knots) || calibration.knots.length < 2
        || calibration.knots.some((row, index) => !Number.isFinite(row.x) || !Number.isFinite(row.p)
          || row.p <= 0 || row.p >= 1
          || (index > 0 && (calibration.knots[index - 1].x >= row.x
            || calibration.knots[index - 1].p > row.p)))) {
      fail('WPR isotonic calibration knots are invalid', 'WPR_MULTI_WORLD_CALIBRATION_INVALID');
    }
  } else if (calibration.fallbackReason !== 'negative_platt_slope_would_reverse_raw_model_ranking') {
    fail('WPR identity calibration fallback reason is invalid', 'WPR_MULTI_WORLD_CALIBRATION_INVALID');
  }
  return calibration;
}
function validatePopulationBoundModel(boundValue) {
  const bound = copyDataRecord(boundValue, 'R419 population-bound model', [
    'schema', 'modelSha256', 'trainingRowsSha256', 'populationContract',
    'populationContractSha256', 'trainingInitialStateClusters', 'trainingInitialStateHashes',
    'calibrationBindingSha256', 'bindingSha256', 'model', 'calibrationBinding'
  ]);
  if (bound.schema !== R419_BOUND_MODEL_SCHEMA) {
    fail('R419 population-bound WPR model is required', 'WPR_MULTI_WORLD_POPULATION_BINDING_MISSING');
  }
  const modelInfo = validateWprModel(bound.model);
  const domain = validatePopulationContract(bound.populationContract);
  const populationContractSha256 = sha256Hex(domain);
  if (bound.populationContractSha256 !== populationContractSha256
      || bound.modelSha256 !== modelInfo.model.modelSha256
      || bound.trainingRowsSha256 !== modelInfo.model.trainingRowsSha256
      || !sameArray(bound.trainingInitialStateClusters, modelInfo.clusters)
      || !sameArray(bound.trainingInitialStateHashes, modelInfo.hashes)) {
    fail('R419 model envelope does not match the exact model/root/population identities',
      'WPR_MULTI_WORLD_POPULATION_BINDING_MISMATCH');
  }
  const calibrationBinding = copyDataRecord(bound.calibrationBinding, 'R419 calibrationBinding', [
    'schema', 'modelSha256', 'trainingRowsSha256', 'featureNamesSha256',
    'populationContractSha256', 'trainingInitialStateClusters', 'calibrationSha256',
    'calibration', 'bindingSha256'
  ]);
  const calibration = validateCalibrationArtifact(calibrationBinding.calibration, modelInfo);
  const calCore = {
    schema: R419_CALIBRATION_BINDING_SCHEMA,
    modelSha256: calibrationBinding.modelSha256,
    trainingRowsSha256: calibrationBinding.trainingRowsSha256,
    featureNamesSha256: calibrationBinding.featureNamesSha256,
    populationContractSha256: calibrationBinding.populationContractSha256,
    trainingInitialStateClusters: calibrationBinding.trainingInitialStateClusters,
    calibrationSha256: calibrationBinding.calibrationSha256
  };
  if (calibrationBinding.schema !== R419_CALIBRATION_BINDING_SCHEMA
      || calibrationBinding.modelSha256 !== modelInfo.model.modelSha256
      || calibrationBinding.trainingRowsSha256 !== modelInfo.model.trainingRowsSha256
      || calibrationBinding.featureNamesSha256 !== sha256Hex(modelInfo.model.featureNames)
      || calibrationBinding.populationContractSha256 !== populationContractSha256
      || !sameArray(calibrationBinding.trainingInitialStateClusters, modelInfo.clusters)
      || calibrationBinding.calibrationSha256 !== calibration.calibrationSha256
      || calibrationBinding.bindingSha256 !== sha256Hex(calCore)
      || bound.calibrationBindingSha256 !== calibrationBinding.bindingSha256) {
    fail('R419 calibration binding does not match the exact model/population/root identities',
      'WPR_MULTI_WORLD_CALIBRATION_BINDING_MISMATCH');
  }
  const bindingCore = {
    schema: R419_BOUND_MODEL_SCHEMA,
    modelSha256: bound.modelSha256,
    trainingRowsSha256: bound.trainingRowsSha256,
    populationContract: domain,
    populationContractSha256,
    trainingInitialStateClusters: bound.trainingInitialStateClusters,
    trainingInitialStateHashes: bound.trainingInitialStateHashes,
    calibrationBindingSha256: calibrationBinding.bindingSha256
  };
  if (bound.bindingSha256 !== sha256Hex(bindingCore)) {
    fail('R419 population-bound model envelope digest mismatch', 'WPR_MULTI_WORLD_POPULATION_BINDING_MISMATCH');
  }
  return { bound, modelInfo, domain, calibration, calibrationBindingSha256: calibrationBinding.bindingSha256 };
}
function validateDecisionPoint(value, label = 'decisionPoint') {
  const point = copyDataRecord(value, label, [
    'schema', 'actorId', 'side', 'decisionCursor', 'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ]);
  if (point.schema !== DECISION_POINT_SCHEMA) fail(label + ' schema is unsupported');
  const cursor = copyDataRecord(point.decisionCursor, label + '.decisionCursor',
    ['turnNo', 'actionIndex', 'eventOrder']);
  return {
    schema: DECISION_POINT_SCHEMA,
    actorId: text(point.actorId, label + '.actorId'),
    side: text(point.side, label + '.side'),
    decisionCursor: {
      turnNo: safeCount(cursor.turnNo, label + '.decisionCursor.turnNo'),
      actionIndex: safeCount(cursor.actionIndex, label + '.decisionCursor.actionIndex'),
      eventOrder: safeCount(cursor.eventOrder, label + '.decisionCursor.eventOrder')
    },
    rootStateSha256: digest(point.rootStateSha256, label + '.rootStateSha256'),
    candidateSetSha256: digest(point.candidateSetSha256, label + '.candidateSetSha256'),
    candidateCount: safeCount(point.candidateCount, label + '.candidateCount', 1, 512)
  };
}
function validateKnownness(value, label) {
  const row = copyDataRecord(value, label, [
    'schema', 'status', 'totalFields', 'knownFields', 'unknownFields', 'latentFields', 'summarySha256'
  ]);
  if (row.schema !== KNOWNNESS_SCHEMA) fail(label + ' schema is unsupported');
  const total = safeCount(row.totalFields, label + '.totalFields');
  const known = safeCount(row.knownFields, label + '.knownFields');
  const unknown = safeCount(row.unknownFields, label + '.unknownFields');
  const latent = safeCount(row.latentFields, label + '.latentFields');
  if (total !== known + unknown + latent) fail(label + ' field counts do not reconcile');
  const expected = unknown + latent === 0 ? 'complete' : latent > 0 ? 'latent' : 'partial';
  if (row.status !== expected) fail(label + ' status does not match its known/unknown/latent counts');
  return {
    schema: KNOWNNESS_SCHEMA, status: expected,
    totalFields: total, knownFields: known, unknownFields: unknown, latentFields: latent,
    summarySha256: digest(row.summarySha256, label + '.summarySha256')
  };
}
function validateWorldInventory(value) {
  const inventory = copyDataRecord(value, 'worldInventory');
  if (inventory.complete === true) {
    const complete = copyDataRecord(inventory, 'worldInventory', [
      'complete', 'completenessEvidenceRef', 'completenessEvidenceSha256'
    ]);
    return {
      complete: true,
      completenessEvidenceRef: text(complete.completenessEvidenceRef, 'worldInventory.completenessEvidenceRef'),
      completenessEvidenceSha256: digest(complete.completenessEvidenceSha256, 'worldInventory.completenessEvidenceSha256')
    };
  }
  if (inventory.complete !== false || !same(Object.keys(inventory).sort(), ['complete'])) {
    fail('worldInventory must declare false or include an exact completeness receipt');
  }
  return { complete: false };
}
function calibrationProbability(rawProbability, calibration) {
  const clamped = Math.min(1 - 1e-15, Math.max(1e-15, rawProbability));
  const logit = Math.log(clamped / (1 - clamped));
  if (calibration.kind === 'cluster_cross_fitted_identity_fallback') return rawProbability;
  if (calibration.kind === 'cluster_cross_fitted_platt') {
    const z = calibration.coefficients.intercept + calibration.coefficients.slope * logit;
    if (z >= 0) { const e = Math.exp(-z); return 1 / (1 + e); }
    const e = Math.exp(z); return e / (1 + e);
  }
  const knots = calibration.knots;
  if (logit <= knots[0].x) return knots[0].p;
  if (logit >= knots[knots.length - 1].x) return knots[knots.length - 1].p;
  let right = 1;
  while (right < knots.length && knots[right].x < logit) right++;
  const left = knots[right - 1], upper = knots[right];
  const fraction = (logit - left.x) / (upper.x - left.x);
  return Math.min(1 - 1e-6, Math.max(1e-6, left.p + fraction * (upper.p - left.p)));
}
function createWprMultiWorldEvaluator(options = {}) {
  const input = copyDataRecord(options, 'WPR multi-world evaluator options');
  if (Object.keys(input).some(key => !['modelBundles', 'maxCells'].includes(key))
      || !Object.prototype.hasOwnProperty.call(input, 'modelBundles')) {
    fail('WPR multi-world evaluator options must contain modelBundles and optional maxCells');
  }
  const maxCells = input.maxCells === undefined ? 256 : safeCount(input.maxCells, 'maxCells', 1, 256);
  if (!Array.isArray(input.modelBundles) || input.modelBundles.length < 2 || input.modelBundles.length > 32) {
    fail('modelBundles must contain between two and 32 opponent-policy-bound WPR models');
  }
  const bundles = [];
  const bundleById = new Map();
  const policyByKey = new Map();
  let commonOwnPolicy = null;
  let commonSimulator = null;
  let commonFeatureProvider = null;
  let commonPopulation = null;
  for (let index = 0; index < input.modelBundles.length; index++) {
    const raw = copyDataRecord(input.modelBundles[index], 'modelBundles[' + index + ']', [
      'id', 'boundModel', 'featureProvider', 'featureProviderIdentity',
      'featureProviderIdentitySha256', 'simulatorIdentity'
    ]);
    const id = text(raw.id, 'modelBundles[' + index + '].id');
    if (bundleById.has(id)) fail('modelBundles contains a duplicate id: ' + id);
    if (typeof raw.featureProvider !== 'function') fail('modelBundles[' + index + '].featureProvider must be a function');
    const verified = validatePopulationBoundModel(raw.boundModel);
    const provider = validateFeatureProviderIdentity(
      raw.featureProviderIdentity, raw.featureProviderIdentitySha256,
      'modelBundles[' + index + '].featureProviderIdentity'
    );
    if (!same(provider, verified.modelInfo.provider)
        || raw.featureProviderIdentitySha256 !== verified.modelInfo.model.rolloutFeatureProviderIdentitySha256) {
      fail('runtime feature provider does not match the exact trained WPR model identity',
        'WPR_MULTI_WORLD_FEATURE_PROVIDER_MISMATCH');
    }
    const simulator = sourceIdentity(raw.simulatorIdentity, 'modelBundles[' + index + '].simulatorIdentity');
    if (simulator.version !== verified.domain.simulatorVersion) {
      fail('runtime simulator version does not match the R419 model population',
        'WPR_MULTI_WORLD_SIMULATOR_MISMATCH');
    }
    const ownPolicy = verified.modelInfo.policyIdentity;
    const opponentPolicy = {
      id: verified.domain.opponentPolicyId,
      version: verified.domain.opponentPolicyVersion,
      configSha256: verified.domain.opponentPolicyConfigSha256
    };
    if (commonOwnPolicy === null) commonOwnPolicy = ownPolicy;
    else if (!same(commonOwnPolicy, ownPolicy)) fail('all WPR bundles must use the same own-policy identity');
    if (commonSimulator === null) commonSimulator = simulator;
    else if (!same(commonSimulator, simulator)) fail('all WPR bundles must use the same simulator identity');
    if (commonFeatureProvider === null) commonFeatureProvider = provider;
    else if (!same(commonFeatureProvider, provider)) fail('all WPR bundles must use the same feature-provider identity');
    const populationShape = {
      populationId: verified.domain.populationId,
      matchMode: verified.domain.matchMode,
      controllerCounts: verified.domain.controllerCounts,
      startingAliveCounts: verified.domain.startingAliveCounts,
      sourceKind: verified.domain.sourceKind,
      labelSource: verified.domain.labelSource,
      seedProtocol: verified.domain.seedProtocol,
      teammatePolicyId: verified.domain.teammatePolicyId,
      teammatePolicyVersion: verified.domain.teammatePolicyVersion,
      teammatePolicyConfigSha256: verified.domain.teammatePolicyConfigSha256
    };
    if (commonPopulation === null) commonPopulation = populationShape;
    else if (!same(commonPopulation, populationShape)) {
      fail('all WPR bundles must share one population/mode/teammate/controller contract');
    }
    const policyKey = stable(opponentPolicy);
    if (policyByKey.has(policyKey)) fail('modelBundles must bind distinct opponent policies');
    policyByKey.set(policyKey, opponentPolicy);
    const bundle = Object.freeze({
      id, boundModel: raw.boundModel, featureProvider: raw.featureProvider,
      featureProviderIdentity: provider, featureProviderIdentitySha256: raw.featureProviderIdentitySha256,
      simulatorIdentity: simulator, ownPolicyIdentity: ownPolicy, opponentPolicyIdentity: opponentPolicy,
      verified
    });
    bundles.push(bundle);
    bundleById.set(id, bundle);
  }
  if (policyByKey.size < 2) fail('at least two distinct opponent-policy models are required');
  return Object.freeze({
    schema: MULTI_WORLD_WPR_SCHEMA,
    modelBundleCount: bundles.length,
    ownPolicyIdentity: commonOwnPolicy,
    simulatorIdentity: commonSimulator,
    featureProviderIdentity: commonFeatureProvider,
    evaluateGrid(evaluationValue = {}) {
      const evaluation = copyDataRecord(evaluationValue, 'multiWorldWprEvaluation', [
        'decisionPoint', 'worldInventory', 'coverage', 'worldCells'
      ]);
      const decisionPoint = evaluation.decisionPoint;
      const worldInventory = evaluation.worldInventory;
      const coverage = evaluation.coverage;
      const worldCells = evaluation.worldCells;
      const point = validateDecisionPoint(decisionPoint);
      const inventory = validateWorldInventory(worldInventory);
      const checkedCoverage = copyDataRecord(coverage, 'coverage', [
        'expectedCellCount', 'completedCellCount', 'missingCellKeys', 'gridComplete'
      ]);
      if (!Array.isArray(worldCells) || worldCells.length < 2 || worldCells.length > maxCells) {
        fail('worldCells must contain between two and maxCells evaluated cells');
      }
      const worldById = new Map();
      const cellKeys = new Set();
      const cells = [];
      let horizon = null;
      for (let index = 0; index < worldCells.length; index++) {
        const raw = copyDataRecord(worldCells[index], 'worldCells[' + index + ']', [
          'worldId', 'worldStateSha256', 'evidenceClass', 'evidenceRef', 'evidenceSha256',
          'beliefProviderIdentity', 'knownness', 'decisionCursor', 'decisionPoint',
          'ownPolicyIdentity', 'opponentPolicyIdentity', 'simulatorIdentity',
          'modelBundleId', 'horizonPlies', 'observation', 'populationContext'
        ]);
        const worldId = text(raw.worldId, 'worldCells[' + index + '].worldId');
        const stateSha = digest(raw.worldStateSha256, 'worldCells[' + index + '].worldStateSha256');
        if (!WORLD_EVIDENCE_CLASSES.has(raw.evidenceClass)) fail('worldCells[' + index + '] has an unsupported evidenceClass');
        const evidenceRef = text(raw.evidenceRef, 'worldCells[' + index + '].evidenceRef');
        const evidenceSha = digest(raw.evidenceSha256, 'worldCells[' + index + '].evidenceSha256');
        const belief = sourceIdentity(raw.beliefProviderIdentity, 'worldCells[' + index + '].beliefProviderIdentity');
        const knownness = validateKnownness(raw.knownness, 'worldCells[' + index + '].knownness');
        const cellPoint = validateDecisionPoint(raw.decisionPoint, 'worldCells[' + index + '].decisionPoint');
        const cursor = copyDataRecord(raw.decisionCursor, 'worldCells[' + index + '].decisionCursor',
          ['turnNo', 'actionIndex', 'eventOrder']);
        const normalizedCursor = {
          turnNo: safeCount(cursor.turnNo, 'worldCells[' + index + '].decisionCursor.turnNo'),
          actionIndex: safeCount(cursor.actionIndex, 'worldCells[' + index + '].decisionCursor.actionIndex'),
          eventOrder: safeCount(cursor.eventOrder, 'worldCells[' + index + '].decisionCursor.eventOrder')
        };
        if (!same(cellPoint, point) || !same(normalizedCursor, point.decisionCursor)) {
          fail('worldCells[' + index + '] does not bind the exact decision point and exclusive cutoff',
            'WPR_MULTI_WORLD_DECISION_POINT_MISMATCH');
        }
        const bundle = bundleById.get(text(raw.modelBundleId, 'worldCells[' + index + '].modelBundleId'));
        if (!bundle) fail('worldCells[' + index + '] names an unknown WPR model bundle');
        const ownPolicy = identity3(raw.ownPolicyIdentity, 'worldCells[' + index + '].ownPolicyIdentity');
        const opponentPolicy = identity3(raw.opponentPolicyIdentity, 'worldCells[' + index + '].opponentPolicyIdentity');
        const simulator = sourceIdentity(raw.simulatorIdentity, 'worldCells[' + index + '].simulatorIdentity');
        if (!same(ownPolicy, bundle.ownPolicyIdentity)
            || !same(opponentPolicy, bundle.opponentPolicyIdentity)
            || !same(simulator, bundle.simulatorIdentity)) {
          fail('worldCells[' + index + '] policy/simulator identity does not match its population-bound WPR model',
            'WPR_MULTI_WORLD_POLICY_SIMULATOR_MISMATCH');
        }
        const horizonPlies = safeCount(raw.horizonPlies, 'worldCells[' + index + '].horizonPlies', 2, 32);
        if (horizon === null) horizon = horizonPlies;
        else if (horizon !== horizonPlies) fail('all WPR cells must use the same continuation horizon');
        const populationContext = copyDataRecord(raw.populationContext, 'worldCells[' + index + '].populationContext', [
          'controllerCounts', 'startingAliveCounts', 'populationContractSha256', 'matchMode'
        ]);
        const domain = bundle.verified.domain;
        if (populationContext.populationContractSha256 !== bundle.verified.bound.populationContractSha256
            || populationContext.matchMode !== domain.matchMode
            || !same(populationContext.controllerCounts, domain.controllerCounts)
            || !same(populationContext.startingAliveCounts, domain.startingAliveCounts)) {
          fail('worldCells[' + index + '] population context is outside its WPR model domain',
            'WPR_MULTI_WORLD_POPULATION_MISMATCH');
        }
        const previousWorld = worldById.get(worldId);
        const worldIdentity = {
          worldStateSha256: stateSha, evidenceClass: raw.evidenceClass,
          evidenceRef, evidenceSha256: evidenceSha, beliefProviderIdentity: belief,
          knownness
        };
        if (previousWorld && !same(previousWorld, worldIdentity)) {
          fail('a state-world changes evidence, belief or knownness identity between opponent policies');
        }
        worldById.set(worldId, worldIdentity);
        const policyKey = stable(opponentPolicy);
        const cellKey = stable([worldId, opponentPolicy]);
        if (cellKeys.has(cellKey)) fail('duplicate state-world/opponent-policy cell');
        cellKeys.add(cellKey);
        const observation = copyDataRecord(raw.observation, 'worldCells[' + index + '].observation');
        const featuresValue = bundle.featureProvider(observation, Object.freeze({
          decisionPoint: point,
          decisionCursor: point.decisionCursor,
          worldId,
          worldStateSha256: stateSha,
          evidenceClass: raw.evidenceClass,
          evidenceRef,
          evidenceSha256: evidenceSha,
          beliefProviderIdentity: belief,
          knownness,
          ownPolicyIdentity: ownPolicy,
          opponentPolicyIdentity: opponentPolicy,
          simulatorIdentity: simulator,
          horizonPlies,
          populationContractSha256: populationContext.populationContractSha256,
          matchMode: populationContext.matchMode,
          controllerCounts: populationContext.controllerCounts,
          startingAliveCounts: populationContext.startingAliveCounts
        }));
        const features = copyDataRecord(featuresValue, 'worldCells[' + index + '].features',
          bundle.verified.modelInfo.model.featureNames);
        for (const name of bundle.verified.modelInfo.model.featureNames) {
          if (typeof features[name] !== 'number' || !Number.isFinite(features[name])) {
            fail('worldCells[' + index + '].features.' + name + ' must be finite');
          }
        }
        const featureSha256 = sha256Hex(features);
        const model = bundle.verified.modelInfo.model;
        const z = model.coefficients.reduce((sum, coefficient, coefficientIndex) => {
          const featureValue = coefficientIndex === 0 ? 1 : features[model.featureNames[coefficientIndex - 1]];
          return sum + coefficient * featureValue;
        }, 0);
        const rawProbability = z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
        const conditionalProbability = calibrationProbability(rawProbability, bundle.verified.calibration);
        if (!Number.isFinite(conditionalProbability) || conditionalProbability < 0 || conditionalProbability > 1) {
          fail('WPR calibration returned an invalid conditional prediction');
        }
        cells.push({
          worldId, opponentPolicyIdentity: opponentPolicy,
          modelBundleId: bundle.id,
          modelSha256: model.modelSha256,
          calibrationSha256: bundle.verified.calibration.calibrationSha256,
          featureProviderIdentity: bundle.featureProviderIdentity,
          featureSha256,
          conditionalProbability
        });
      }
      if (worldById.size < 2) fail('WPR grid requires at least two distinct opponent-state worlds');
      const expectedCellCount = worldById.size * policyByKey.size;
      const missingCellKeys = [];
      for (const worldId of worldById.keys()) {
        for (const policy of policyByKey.values()) {
          const key = stable([worldId, policy]);
          if (!cellKeys.has(key)) missingCellKeys.push(key);
        }
      }
      missingCellKeys.sort();
      if (checkedCoverage.expectedCellCount !== expectedCellCount
          || checkedCoverage.completedCellCount !== cells.length
          || !Array.isArray(checkedCoverage.missingCellKeys)
          || !sameArray(checkedCoverage.missingCellKeys.slice().sort(), missingCellKeys)
          || checkedCoverage.gridComplete !== (missingCellKeys.length === 0)
          || missingCellKeys.length !== 0 || cells.length !== expectedCellCount) {
        fail('WPR world-policy coverage receipt does not match the complete enumerated grid',
          'WPR_MULTI_WORLD_COVERAGE_INCOMPLETE');
      }
      const probabilities = cells.map(row => row.conditionalProbability);
      const minimum = Math.min(...probabilities);
      const maximum = Math.max(...probabilities);
      return Object.freeze({
        schema: MULTI_WORLD_WPR_SCHEMA,
        decisionPoint: point,
        outcomeTarget: MODEL_OUTCOME_TARGET,
        drawTreatment: MODEL_DRAW_TREATMENT,
        continuationHorizonPlies: horizon,
        worldCount: worldById.size,
        opponentPolicyCount: policyByKey.size,
        enumeratedCellCount: cells.length,
        worldInventoryComplete: inventory.complete,
        worldPolicyGridComplete: true,
        cells: Object.freeze(cells.map(row => Object.freeze(row))),
        conditionalPredictionRange: Object.freeze({
          minimum, maximum, span: maximum - minimum,
          cellCount: probabilities.length,
          aggregation: 'unweighted_min_max_over_enumerated_cells',
          worldLikelihoodsAssigned: false,
          opponentPolicyLikelihoodsAssigned: false,
          weightedExpectationComputed: false
        }),
        qualification: 'not_qualified_no_live_match_prediction_claim',
        trainingRootsAccessed: false,
        untouchedPartitionsAccessed: false,
        liveSubmissionAuthorized: false
      });
    }
  });
}

module.exports = Object.freeze({
  R419_POPULATION_SCHEMA,
  R419_BOUND_MODEL_SCHEMA,
  MULTI_WORLD_WPR_SCHEMA,
  KNOWNNESS_SCHEMA,
  createWprMultiWorldEvaluator,
  validatePopulationBoundModel
});
