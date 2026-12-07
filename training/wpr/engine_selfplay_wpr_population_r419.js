
  /**
   * R419 population-bound WPR domain and calibration gate.
   * This module deliberately sits beside the R408 WPR learner rather than
   * changing its model math or weakening its source/root validation.
   */
  const createWprPopulationGate = function createWprPopulationGate(Learning, Pipeline) {
    if (!Learning || typeof Learning.validateWprModel !== 'function'
        || typeof Learning.validateRollout !== 'function'
        || typeof Learning.evaluateWpr !== 'function'
        || typeof Learning.digest !== 'function'
        || typeof Learning.predictWpr !== 'function'
        || typeof Pipeline?.validateWprCalibrationArtifact !== 'function') {
      throw new TypeError('R419 requires the canonical engine self-play WPR learner');
    }
  
    const SCHEMA = 'veyra.wpr.population_domain.r419.v1';
    const BINDING_SCHEMA = 'veyra.wpr.population_bound_model.r419.v2';
    const POPULATIONS = Object.freeze([
      'engine_vs_defense_ai',
      'engine_plus_game_ai_teammates_vs_defense_ai',
      'engine_vs_engine'
    ]);
    const CONTROLLERS = Object.freeze(['engine', 'gameAi', 'player']);
    const METRICS = Object.freeze(['logLoss', 'brier', 'brierSkillScore', 'auc', 'averagePrecision', 'ece', 'adaptiveEce', 'balancedAccuracy', 'accuracy', 'prevalence', 'majorityClassBaselineAccuracy', 'calibrationIntercept', 'calibrationSlope']);
  
    function fail(message, code = 'WPR_POPULATION_CONTRACT_INVALID') {
      const error = new Error(message);
      error.code = code;
      throw error;
    }
    function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
    function canonical(value) {
      if (Array.isArray(value)) return value.map(canonical);
      if (!isRecord(value)) return value;
      const out = {};
      for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
      return out;
    }
    function canonicalSha(value) { return Learning.digest(canonical(value)); }
    function nonempty(value, label) {
      if (typeof value !== 'string' || !value.trim()) fail(`${label} must be a nonempty string`);
      return value;
    }
    function count(value, label) {
      if (!Number.isInteger(value) || value < 0) fail(`${label} must be a nonnegative integer`);
      return value;
    }
    function sha(value, label) {
      if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) fail(`${label} must be a SHA-256 digest`);
      return value.toLowerCase();
    }
    function normalizeSideCounts(side, label) {
      if (!isRecord(side)) fail(`${label} controller counts are required`);
      return {
        engine: count(side.engine, `${label}.engine`),
        gameAi: count(side.gameAi, `${label}.gameAi`),
        player: count(side.player, `${label}.player`)
      };
    }
    function sumSide(side) { return side.engine + side.gameAi + side.player; }
  
    function validatePopulationDomain(contract) {
      if (!isRecord(contract) || contract.schema !== SCHEMA) fail(`population domain schema must be ${SCHEMA}`);
      const populationId = nonempty(contract.populationId, 'populationId');
      if (!POPULATIONS.includes(populationId)) fail(`unsupported engine WPR population: ${populationId}`);
      const matchMode = contract.matchMode;
      if (!['1v1', '5v5'].includes(matchMode)) fail('matchMode must be 1v1 or 5v5');
      if (contract.sourceKind !== 'engine_simulator') fail('engine self-play WPR must declare engine_simulator sourceKind');
      if (contract.labelSource !== 'engine_terminal_outcome') fail('WPR labels must be engine terminal outcomes');
      if (contract.seedProtocol !== 'deterministic_no_luck') fail('current canonical WPR learner requires deterministic_no_luck rollouts');
  
      const policyId = nonempty(contract.policyId, 'policyId');
      const policyVersion = nonempty(contract.policyVersion, 'policyVersion');
      const policyConfigSha256 = sha(contract.policyConfigSha256, 'policyConfigSha256');
      const simulatorVersion = nonempty(contract.simulatorVersion, 'simulatorVersion');
      const opponentPolicyId = nonempty(contract.opponentPolicyId, 'opponentPolicyId');
      const opponentPolicyVersion = nonempty(contract.opponentPolicyVersion, 'opponentPolicyVersion');
      const opponentPolicyConfigSha256 = sha(contract.opponentPolicyConfigSha256, 'opponentPolicyConfigSha256');
      const teammatePolicyId = contract.teammatePolicyId == null ? null : nonempty(contract.teammatePolicyId, 'teammatePolicyId');
      const teammatePolicyVersion = contract.teammatePolicyVersion == null ? null : nonempty(contract.teammatePolicyVersion, 'teammatePolicyVersion');
      const teammatePolicyConfigSha256 = contract.teammatePolicyConfigSha256 == null ? null : sha(contract.teammatePolicyConfigSha256, 'teammatePolicyConfigSha256');
      if ((teammatePolicyId === null) !== (teammatePolicyVersion === null)
          || (teammatePolicyId === null) !== (teammatePolicyConfigSha256 === null)) {
        fail('teammatePolicyId, teammatePolicyVersion and teammatePolicyConfigSha256 must be supplied together');
      }
      if (opponentPolicyId === policyId && populationId !== 'engine_vs_engine') {
        fail('candidate and opponent policy IDs must differ outside Engine-vs-Engine mirrors');
      }
      if (!isRecord(contract.controllerCounts)) fail('controllerCounts must contain ally and enemy counts');
      const controllerCounts = {
        ally: normalizeSideCounts(contract.controllerCounts.ally, 'ally'),
        enemy: normalizeSideCounts(contract.controllerCounts.enemy, 'enemy')
      };
      const expectedSlots = matchMode === '1v1' ? 1 : 5;
      if (sumSide(controllerCounts.ally) !== expectedSlots || sumSide(controllerCounts.enemy) !== expectedSlots) {
        fail(`${matchMode} requires exactly ${expectedSlots} controlled roster slots on each side`);
      }
      if (!isRecord(contract.startingAliveCounts)) fail('startingAliveCounts is required to distinguish partial-alive and full-roster WPR domains');
      const startingAliveCounts = {
        ally: count(contract.startingAliveCounts.ally, 'startingAliveCounts.ally'),
        enemy: count(contract.startingAliveCounts.enemy, 'startingAliveCounts.enemy')
      };
      if (startingAliveCounts.ally < 1 || startingAliveCounts.enemy < 1
          || startingAliveCounts.ally > expectedSlots || startingAliveCounts.enemy > expectedSlots) {
        fail(`startingAliveCounts must be between 1 and ${expectedSlots} for ${matchMode}`);
      }
  
      const a = controllerCounts.ally, e = controllerCounts.enemy;
      if (populationId === 'engine_vs_defense_ai') {
        const expectedEngineActors = matchMode === '1v1' ? 1 : 5;
        if (a.engine !== expectedEngineActors || a.gameAi !== 0 || a.player !== 0
            || e.engine !== 0 || e.gameAi !== expectedSlots || e.player !== 0 || teammatePolicyId !== null) {
          fail(`engine_vs_defense_ai ${matchMode} must be an all-Engine ally roster (${expectedEngineActors}) versus ${expectedSlots} game-managed defenders`);
        }
      } else if (populationId === 'engine_plus_game_ai_teammates_vs_defense_ai') {
        const expectedGameAiTeammates = expectedSlots - 1;
        if (a.engine !== 1 || a.gameAi !== expectedGameAiTeammates || a.player !== 0
            || e.engine !== 0 || e.gameAi !== expectedSlots || e.player !== 0 || !teammatePolicyId) {
          fail(`hybrid ${matchMode} must be one Engine actor + ${expectedGameAiTeammates} game-AI teammates versus ${expectedSlots} game-AI defenders; the teammate policy identity remains bound when a 1v1 roster has no teammate slots`);
        }
      } else if (populationId === 'engine_vs_engine') {
        if (a.engine < 1 || e.engine < 1 || a.gameAi || a.player || e.gameAi || e.player || teammatePolicyId !== null) {
          fail('engine_vs_engine must contain Engine-controlled actors on both sides and no player/game-AI actors');
        }
      }
  
      const normalized = {
        schema: SCHEMA,
        populationId,
        matchMode,
        sourceKind: 'engine_simulator',
        labelSource: 'engine_terminal_outcome',
        seedProtocol: 'deterministic_no_luck',
        policyId,
        policyVersion,
        policyConfigSha256,
        simulatorVersion,
        opponentPolicyId,
        opponentPolicyVersion,
        opponentPolicyConfigSha256,
        teammatePolicyId,
        teammatePolicyVersion,
        teammatePolicyConfigSha256,
        controllerCounts,
        startingAliveCounts
      };
      return Object.freeze({ contract: Object.freeze(normalized), sha256: canonicalSha(normalized) });
    }
  
    function validateRowsForDomain(rows, verifiedDomain, label) {
      if (!Array.isArray(rows) || rows.length === 0) fail(`${label} rollouts are required`);
      const domain = verifiedDomain.contract;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        Learning.validateRollout(row);
        if (!isRecord(row.controllerCounts) || !isRecord(row.startingAliveCounts)
            || row.populationContractSha256 !== verifiedDomain.sha256
            || row.populationId !== domain.populationId
            || row.matchMode !== domain.matchMode
            || canonicalSha(row.controllerCounts) !== canonicalSha(domain.controllerCounts)
            || canonicalSha(row.startingAliveCounts) !== canonicalSha(domain.startingAliveCounts)) {
          fail(`${label} rollout ${i} does not match the bound controller population / roster contract`, 'WPR_POPULATION_MISMATCH');
        }
        if (row.policyId !== domain.policyId || row.policyVersion !== domain.policyVersion
            || row.policyConfigSha256 !== domain.policyConfigSha256 || row.simulatorVersion !== domain.simulatorVersion) {
          fail(`${label} rollout ${i} does not match the policy/simulator identity in the population contract`, 'WPR_POLICY_DOMAIN_MISMATCH');
        }
      }
      return true;
    }
  
    function sortedUnique(values) { return [...new Set(values)].sort(); }
    function sameArray(a, b) { return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]); }
  
    const CALIBRATION_BINDING_SCHEMA = 'veyra.wpr.population_calibration_binding.r419.v4';

    function normalizeCalibrationRootClusterPairs(values, label = 'calibration', errorCode = 'WPR_CALIBRATION_PROVENANCE_MISMATCH') {
      const invalid = message => fail(message, errorCode);
      if (!Array.isArray(values) || values.length === 0) {
        invalid(label + ' must carry a nonempty canonical root/cluster pair inventory');
      }
      const pairs = [];
      const rootHashes = new Set();
      for (const pair of values) {
        if (!isRecord(pair)
            || Object.keys(pair).sort().join('|') !== 'initialStateCluster|initialStateSha256'
            || typeof pair.initialStateSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(pair.initialStateSha256)
            || typeof pair.initialStateCluster !== 'string' || !pair.initialStateCluster.trim()) {
          invalid(label + ' contains a malformed root/cluster pair');
        }
        const initialStateSha256 = pair.initialStateSha256.toLowerCase();
        if (rootHashes.has(initialStateSha256)) {
          invalid(label + ' maps one exact initial-state hash more than once');
        }
        rootHashes.add(initialStateSha256);
        pairs.push({ initialStateSha256, initialStateCluster: pair.initialStateCluster });
      }
      const sortedPairs = pairs.slice().sort((left, right) =>
        left.initialStateSha256.localeCompare(right.initialStateSha256));
      if (!sameArray(pairs.map(pair => pair.initialStateSha256),
        sortedPairs.map(pair => pair.initialStateSha256))) {
        invalid(label + ' root/cluster pairs must be sorted by exact initial-state hash');
      }
      return {
        pairs: sortedPairs,
        rootHashes: sortedPairs.map(pair => pair.initialStateSha256),
        clusters: sortedUnique(sortedPairs.map(pair => pair.initialStateCluster))
      };
    }
  
    function fitWprPopulationCalibration({ model, trainingRollouts, calibrationRollouts, domainContract, method, trainingOptions = {} } = {}) {
      Learning.validateWprModel(model);
      const domain = validatePopulationDomain(domainContract);
      if (model.policyId !== domain.contract.policyId || model.policyVersion !== domain.contract.policyVersion
          || model.policyConfigSha256 !== domain.contract.policyConfigSha256 || model.simulatorVersion !== domain.contract.simulatorVersion) {
        fail('WPR model identity does not match the population contract', 'WPR_POLICY_DOMAIN_MISMATCH');
      }
      validateRowsForDomain(trainingRollouts, domain, 'model training');
      validateRowsForDomain(calibrationRollouts, domain, 'calibration fitting');
      if (Learning.digest(trainingRollouts) !== model.trainingRowsSha256) {
        fail('model training rows do not reproduce the exact WPR model training digest', 'WPR_TRAINING_ROWS_DIGEST_MISMATCH');
      }
      const modelTrainingClusters = sortedUnique(trainingRollouts.map(row => row.initialStateCluster));
      const modelTrainingRoots = sortedUnique(trainingRollouts.map(row => row.initialStateSha256.toLowerCase()));
      if (!sameArray(modelTrainingClusters, sortedUnique(model.trainingInitialStateClusters || []))
          || !sameArray(modelTrainingRoots, sortedUnique((model.trainingInitialStateHashes || []).map(value => value.toLowerCase())))) {
        fail('model training rows do not reproduce the WPR model root provenance', 'WPR_TRAINING_PROVENANCE_MISMATCH');
      }
      const calibrationInitialStateClusters = sortedUnique(calibrationRollouts.map(row => row.initialStateCluster));
      const calibrationInitialStateHashes = sortedUnique(calibrationRollouts.map(row => row.initialStateSha256.toLowerCase()));
      const calibrationRootClusterPairsByHash = new Map();
      for (const row of calibrationRollouts) {
        const rootHash = row.initialStateSha256.toLowerCase();
        const priorCluster = calibrationRootClusterPairsByHash.get(rootHash);
        if (priorCluster !== undefined && priorCluster !== row.initialStateCluster) {
          fail('one calibration initial-state hash maps to multiple independent clusters',
            'WPR_CALIBRATION_ROOT_CLUSTER_IDENTITY_MISMATCH');
        }
        calibrationRootClusterPairsByHash.set(rootHash, row.initialStateCluster);
      }
      const calibrationRootClusterPairs = [...calibrationRootClusterPairsByHash.entries()]
        .map(([initialStateSha256, initialStateCluster]) => ({ initialStateSha256, initialStateCluster }))
        .sort((left, right) => left.initialStateSha256.localeCompare(right.initialStateSha256));
      const calibrationPairInventory = normalizeCalibrationRootClusterPairs(
        calibrationRootClusterPairs, 'calibration rollout inventory'
      );
      if (calibrationInitialStateHashes.some(rootHash => modelTrainingRoots.includes(rootHash))) {
        fail('calibration initial-state hashes must be disjoint from model-training initial-state hashes',
          'WPR_CALIBRATION_ROOT_HASH_OVERLAP');
      }
      if (calibrationInitialStateClusters.length < 10) {
        fail('separate calibration fitting requires at least ten independent root clusters', 'WPR_CALIBRATION_CLUSTERS_INSUFFICIENT');
      }
      const trainingClusterSet = new Set(modelTrainingClusters);
      if (calibrationInitialStateClusters.some(cluster => trainingClusterSet.has(cluster))) {
        fail('calibration fitting roots must be disjoint from model-training roots', 'WPR_CALIBRATION_CLUSTER_OVERLAP');
      }
      const calibrationRowsSha256 = Learning.digest(calibrationRollouts);
      const calibration = Pipeline.fitHeldOutWprCalibration({
        model,
        rollouts: calibrationRollouts,
        method: method || (domain.contract.matchMode === '5v5' ? 'isotonic' : 'platt')
      });
      Pipeline.validateWprCalibrationArtifact(calibration);
      const calibrationArtifactRootHashes = normalizeV2Sha256List(calibration.calibrationInitialStateHashes || []);
      const calibrationArtifactPairInventory = normalizeCalibrationRootClusterPairs(
        calibration.calibrationRootClusterPairs, 'held-out calibration artifact'
      );
      if (!Array.isArray(calibration.calibrationInitialStateHashes)
          || sortedUnique(calibrationArtifactRootHashes).length !== calibration.calibrationInitialStateHashes.length
          || !sameArray(sortedUnique(calibration.trainingClusters || []), calibrationInitialStateClusters)
          || !sameArray(sortedUnique(calibrationArtifactRootHashes), calibrationInitialStateHashes)
          || !sameArray(calibrationPairInventory.rootHashes, calibrationArtifactPairInventory.rootHashes)
          || !sameArray(calibrationPairInventory.clusters, calibrationArtifactPairInventory.clusters)
          || canonicalSha(calibrationPairInventory.pairs) !== canonicalSha(calibrationArtifactPairInventory.pairs)) {
        fail('held-out calibration did not use every exact calibration-only root cluster and initial-state hash',
          'WPR_CALIBRATION_PROVENANCE_MISMATCH');
      }
      const core = {
        schema: CALIBRATION_BINDING_SCHEMA,
        modelSha256: model.modelSha256,
        trainingRowsSha256: model.trainingRowsSha256,
        featureNamesSha256: Learning.digest(model.featureNames),
        populationContractSha256: domain.sha256,
        modelTrainingInitialStateClusters: modelTrainingClusters,
        modelTrainingInitialStateHashes: modelTrainingRoots,
        calibrationRowsSha256,
        calibrationInitialStateClusters,
        calibrationInitialStateHashes,
        calibrationRootClusterPairs,
        calibrationSha256: calibration.calibrationSha256
      };
      return Object.freeze({ ...core, calibration: Object.freeze({ ...calibration }), bindingSha256: canonicalSha(core) });
    }

    function verifyCalibrationBinding(binding, model, domain) {
      if (binding == null) return null;
      if (!isRecord(binding) || binding.schema !== CALIBRATION_BINDING_SCHEMA) {
        fail('WPR calibration must be created by the separate-root fitWprPopulationCalibration v2 contract', 'WPR_CALIBRATION_PROVENANCE_MISMATCH');
      }
      Pipeline.validateWprCalibrationArtifact(binding.calibration);
      const modelTrainingClusters = sortedUnique(model.trainingInitialStateClusters);
      const modelTrainingHashValues = model.trainingInitialStateHashes;
      const modelTrainingRoots = sortedUnique(normalizeV2Sha256List(modelTrainingHashValues || []));
      const bindingTrainingHashValues = binding.modelTrainingInitialStateHashes;
      const bindingTrainingRoots = sortedUnique(normalizeV2Sha256List(bindingTrainingHashValues || []));
      const calibrationClusters = sortedUnique(binding.calibrationInitialStateClusters || []);
      const calibrationHashValues = binding.calibrationInitialStateHashes;
      const calibrationHashes = sortedUnique(normalizeV2Sha256List(calibrationHashValues || []));
      const artifactCalibrationHashValues = binding.calibration?.calibrationInitialStateHashes;
      const artifactCalibrationHashes = sortedUnique(normalizeV2Sha256List(artifactCalibrationHashValues || []));
      const calibrationPairInventory = normalizeCalibrationRootClusterPairs(
        binding.calibrationRootClusterPairs, 'calibration binding'
      );
      const artifactCalibrationPairInventory = normalizeCalibrationRootClusterPairs(
        binding.calibration?.calibrationRootClusterPairs, 'calibration artifact'
      );
      const trainingHashManifestInvalid = !Array.isArray(modelTrainingHashValues) || !modelTrainingHashValues.length
        || modelTrainingRoots.length !== modelTrainingHashValues.length
        || modelTrainingRoots.some(value => !isV2Sha256(value))
        || !Array.isArray(bindingTrainingHashValues)
        || bindingTrainingRoots.length !== bindingTrainingHashValues.length
        || !sameArray(bindingTrainingRoots, modelTrainingRoots);
      const calibrationHashManifestInvalid = !Array.isArray(calibrationHashValues) || !calibrationHashValues.length
        || calibrationHashes.length !== calibrationHashValues.length
        || calibrationHashes.some(value => !isV2Sha256(value))
        || !Array.isArray(artifactCalibrationHashValues)
        || artifactCalibrationHashes.length !== artifactCalibrationHashValues.length
        || !sameArray(calibrationHashes, artifactCalibrationHashes)
        || !sameArray(calibrationPairInventory.rootHashes, calibrationHashes)
        || !sameArray(calibrationPairInventory.clusters, calibrationClusters)
        || !sameArray(artifactCalibrationPairInventory.rootHashes, artifactCalibrationHashes)
        || !sameArray(artifactCalibrationPairInventory.clusters,
          sortedUnique(binding.calibration?.trainingClusters || []))
        || canonicalSha(calibrationPairInventory.pairs) !== canonicalSha(artifactCalibrationPairInventory.pairs);
      const overlap = calibrationClusters.some(cluster => modelTrainingClusters.includes(cluster));
      const rootHashOverlap = calibrationHashes.some(rootHash => modelTrainingRoots.includes(rootHash));
      const core = {
        schema: CALIBRATION_BINDING_SCHEMA,
        modelSha256: binding.modelSha256,
        trainingRowsSha256: binding.trainingRowsSha256,
        featureNamesSha256: binding.featureNamesSha256,
        populationContractSha256: binding.populationContractSha256,
        modelTrainingInitialStateClusters: binding.modelTrainingInitialStateClusters,
        modelTrainingInitialStateHashes: binding.modelTrainingInitialStateHashes,
        calibrationRowsSha256: binding.calibrationRowsSha256,
        calibrationInitialStateClusters: binding.calibrationInitialStateClusters,
        calibrationInitialStateHashes: binding.calibrationInitialStateHashes,
        calibrationRootClusterPairs: binding.calibrationRootClusterPairs,
        calibrationSha256: binding.calibrationSha256
      };
      if (binding.modelSha256 !== model.modelSha256
          || binding.trainingRowsSha256 !== model.trainingRowsSha256
          || binding.featureNamesSha256 !== Learning.digest(model.featureNames)
          || binding.populationContractSha256 !== domain.sha256
          || !sameArray(binding.modelTrainingInitialStateClusters, modelTrainingClusters)
          || trainingHashManifestInvalid
          || !isV2Sha256(binding.calibrationRowsSha256)
          || calibrationClusters.length < 10
          || calibrationHashManifestInvalid
          || rootHashOverlap
          || overlap
          || binding.calibrationSha256 !== binding.calibration.calibrationSha256
          || !sameArray(sortedUnique(binding.calibration.trainingClusters || []), calibrationClusters)
          || canonicalSha(core) !== binding.bindingSha256) {
        fail('WPR calibration binding does not match the model and disjoint calibration-root provenance', 'WPR_CALIBRATION_PROVENANCE_MISMATCH');
      }
      return binding.calibration;
    }

    function bindWprModelToPopulation({ model, trainingRollouts, domainContract, calibration = null } = {}) {
      Learning.validateWprModel(model);
      const domain = validatePopulationDomain(domainContract);
      if (model.policyId !== domain.contract.policyId || model.policyVersion !== domain.contract.policyVersion
          || model.policyConfigSha256 !== domain.contract.policyConfigSha256 || model.simulatorVersion !== domain.contract.simulatorVersion) {
        fail('WPR model identity does not match the population contract', 'WPR_POLICY_DOMAIN_MISMATCH');
      }
      validateRowsForDomain(trainingRollouts, domain, 'training');
      if (Learning.digest(trainingRollouts) !== model.trainingRowsSha256) {
        fail('training rows do not reproduce the exact WPR model training digest', 'WPR_TRAINING_ROWS_DIGEST_MISMATCH');
      }
      const trainingClusters = sortedUnique(trainingRollouts.map(row => row.initialStateCluster));
      const trainingRoots = sortedUnique(trainingRollouts.map(row => row.initialStateSha256.toLowerCase()));
      if (!sameArray(trainingClusters, sortedUnique(model.trainingInitialStateClusters))
          || !sameArray(trainingRoots, sortedUnique(model.trainingInitialStateHashes.map(value => value.toLowerCase())))) {
        fail('training roots/clusters do not reproduce the WPR model provenance', 'WPR_TRAINING_PROVENANCE_MISMATCH');
      }
      const boundCalibration = calibration == null ? null : Object.freeze({ ...calibration });
      if (boundCalibration) {
        const verifiedCalibration = verifyCalibrationBinding(boundCalibration, model, domain);
        if (verifiedCalibration.calibrationCount < 20 || verifiedCalibration.trainingClusters.length < 10) {
          fail('WPR calibration requires at least 20 held-out binary outcomes across ten independent calibration roots',
            'WPR_CALIBRATION_PROVENANCE_MISMATCH');
        }
      }
      const bindingCore = {
        schema: BINDING_SCHEMA,
        modelSha256: model.modelSha256,
        trainingRowsSha256: model.trainingRowsSha256,
        populationContract: domain.contract,
        populationContractSha256: domain.sha256,
        trainingInitialStateClusters: trainingClusters,
        trainingInitialStateHashes: trainingRoots,
        calibrationBindingSha256: boundCalibration?.bindingSha256 || null
      };
      return Object.freeze({ ...bindingCore, bindingSha256: canonicalSha(bindingCore), model: Object.freeze({ ...model }), calibrationBinding: boundCalibration });
    }
  
    function sigmoid(z) {
      if (z >= 0) { const exp = Math.exp(-z); return 1 / (1 + exp); }
      const exp = Math.exp(z); return exp / (1 + exp);
    }
    function clampProbability(p) { return Math.min(1 - 1e-15, Math.max(1e-15, p)); }
    function logit(p) { const x = clampProbability(p); return Math.log(x / (1 - x)); }
    function percentile(values, q) {
      if (!values.length) return null;
      const sorted = values.slice().sort((a, b) => a - b);
      const position = (sorted.length - 1) * q;
      const lower = Math.floor(position), fraction = position - lower;
      return sorted[lower] + (sorted[Math.min(lower + 1, sorted.length - 1)] - sorted[lower]) * fraction;
    }
    function mean(values) { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null; }
  
    function rankAuc(rows, positives, negatives) {
      if (!positives || !negatives) return null;
      const sorted = rows.slice().sort((a, b) => a.p - b.p);
      let rank = 1, positiveRankSum = 0;
      for (let i = 0; i < sorted.length;) {
        let j = i + 1;
        while (j < sorted.length && sorted[j].p === sorted[i].p) j++;
        const averageRank = (rank + rank + (j - i) - 1) / 2;
        for (let k = i; k < j; k++) if (sorted[k].y === 1) positiveRankSum += averageRank;
        rank += j - i;
        i = j;
      }
      return (positiveRankSum - positives * (positives + 1) / 2) / (positives * negatives);
    }
  
    function averagePrecision(rows, positives) {
      if (!positives) return null;
      const sorted = rows.slice().sort((a, b) => b.p - a.p);
      let seenPositive = 0, seenTotal = 0, ap = 0;
      for (let i = 0; i < sorted.length;) {
        let j = i + 1;
        while (j < sorted.length && sorted[j].p === sorted[i].p) j++;
        let groupPositive = 0;
        for (let k = i; k < j; k++) if (sorted[k].y === 1) groupPositive++;
        seenPositive += groupPositive;
        seenTotal += j - i;
        if (groupPositive) ap += (groupPositive / positives) * (seenPositive / seenTotal);
        i = j;
      }
      return ap;
    }
  
    function calibrationSlopeIntercept(rows) {
      if (!rows.length || new Set(rows.map(row => row.y)).size !== 2) return { intercept: null, slope: null, converged: false };
      const xs = rows.map(row => logit(row.p));
      let minX = Infinity, maxX = -Infinity;
      for (const x of xs) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
      if (maxX - minX < 1e-12) return { intercept: null, slope: null, converged: false };
      const prevalence = rows.reduce((sum, row) => sum + row.y, 0) / rows.length;
      let b0 = logit(prevalence), b1 = 0, converged = false;
      for (let iteration = 0; iteration < 80; iteration++) {
        let g0 = 0, g1 = 0, h00 = 1e-8, h01 = 0, h11 = 1e-8;
        for (let i = 0; i < rows.length; i++) {
          const p = sigmoid(b0 + b1 * xs[i]);
          const residual = rows[i].y - p;
          const weight = Math.max(1e-12, p * (1 - p));
          g0 += residual; g1 += residual * xs[i];
          h00 += weight; h01 += weight * xs[i]; h11 += weight * xs[i] * xs[i];
        }
        const determinant = h00 * h11 - h01 * h01;
        if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-18) break;
        const d0 = (h11 * g0 - h01 * g1) / determinant;
        const d1 = (h00 * g1 - h01 * g0) / determinant;
        if (!Number.isFinite(d0) || !Number.isFinite(d1)) break;
        b0 += d0; b1 += d1;
        if (Math.max(Math.abs(d0), Math.abs(d1)) < 1e-8) { converged = true; break; }
        b0 = Math.max(-30, Math.min(30, b0));
        b1 = Math.max(-30, Math.min(30, b1));
      }
      return { intercept: Number.isFinite(b0) ? b0 : null, slope: Number.isFinite(b1) ? b1 : null, converged };
    }
  
    // The WPR score calibration regression uses logit(prediction) as its
    // single predictor. Rows with an identical prediction have identical x
    // values, so their sufficient statistics (count and positive count) can
    // be combined exactly without changing the fitted likelihood.
    function calibrationSlopeInterceptFromGroupsV2(groups, totalCount, positives) {
      const negatives = totalCount - positives;
      if (!positives || !negatives) return { intercept: null, slope: null, converged: false };
      const xs = groups.map(group => logit(group.probability));
      let minX = Infinity, maxX = -Infinity;
      for (const x of xs) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
      if (maxX - minX < 1e-12) return { intercept: null, slope: null, converged: false };
      const prevalence = positives / totalCount;
      let b0 = logit(prevalence), b1 = 0, converged = false;
      for (let iteration = 0; iteration < 80; iteration++) {
        let g0 = 0, g1 = 0, h00 = 1e-8, h01 = 0, h11 = 1e-8;
        for (let index = 0; index < groups.length; index++) {
          const group = groups[index], x = xs[index];
          const predicted = sigmoid(b0 + b1 * x);
          const residual = group.positiveCount - group.count * predicted;
          const weight = group.count * Math.max(1e-12, predicted * (1 - predicted));
          g0 += residual;
          g1 += residual * x;
          h00 += weight;
          h01 += weight * x;
          h11 += weight * x * x;
        }
        const determinant = h00 * h11 - h01 * h01;
        if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-18) break;
        const d0 = (h11 * g0 - h01 * g1) / determinant;
        const d1 = (h00 * g1 - h01 * g0) / determinant;
        if (!Number.isFinite(d0) || !Number.isFinite(d1)) break;
        b0 += d0;
        b1 += d1;
        if (Math.max(Math.abs(d0), Math.abs(d1)) < 1e-8) { converged = true; break; }
        b0 = Math.max(-30, Math.min(30, b0));
        b1 = Math.max(-30, Math.min(30, b1));
      }
      return {
        intercept: Number.isFinite(b0) ? b0 : null,
        slope: Number.isFinite(b1) ? b1 : null,
        converged
      };
    }

    function wilson(successes, total) {
      if (!total) return null;
      const z = 1.959963984540054, p = successes / total, z2 = z * z;
      const denominator = 1 + z2 / total;
      const center = (p + z2 / (2 * total)) / denominator;
      const margin = z * Math.sqrt((p * (1 - p) / total) + z2 / (4 * total * total)) / denominator;
      return { lower: Math.max(0, center - margin), upper: Math.min(1, center + margin) };
    }
  
    function summarizeRows(inputRows, bins = 10) {
      if (!inputRows.length) return null;
      const rows = inputRows.map(row => ({ y: row.y, p: clampProbability(row.p) }));
      const n = rows.length;
      const positives = rows.reduce((sum, row) => sum + row.y, 0);
      const negatives = n - positives;
      const prevalence = positives / n;
      const brier = mean(rows.map(row => (row.y - row.p) ** 2));
      const baselineBrier = prevalence * (1 - prevalence);
      const logLoss = mean(rows.map(row => -(row.y * Math.log(row.p) + (1 - row.y) * Math.log(1 - row.p))));
      const predicted = rows.map(row => row.p >= 0.5 ? 1 : 0);
      const accuracy = rows.reduce((sum, row, i) => sum + (predicted[i] === row.y ? 1 : 0), 0) / n;
      const truePositive = rows.reduce((sum, row, i) => sum + (row.y === 1 && predicted[i] === 1 ? 1 : 0), 0);
      const trueNegative = rows.reduce((sum, row, i) => sum + (row.y === 0 && predicted[i] === 0 ? 1 : 0), 0);
      const sensitivity = positives ? truePositive / positives : null;
      const specificity = negatives ? trueNegative / negatives : null;
      const balancedAccuracy = sensitivity == null || specificity == null ? null : (sensitivity + specificity) / 2;
      const eceBins = Array.from({ length: bins }, (_, index) => ({ bin: index, count: 0, confidenceSum: 0, positiveCount: 0 }));
      for (const row of rows) {
        const index = Math.min(bins - 1, Math.floor(row.p * bins));
        const bin = eceBins[index]; bin.count++; bin.confidenceSum += row.p; bin.positiveCount += row.y;
      }
      let ece = 0;
      const reliability = eceBins.map(bin => {
        if (!bin.count) return { bin: bin.bin, count: 0, meanPrediction: null, observedRate: null, observedWilson95: null };
        const meanPrediction = bin.confidenceSum / bin.count;
        const observedRate = bin.positiveCount / bin.count;
        ece += bin.count / n * Math.abs(meanPrediction - observedRate);
        return { bin: bin.bin, count: bin.count, meanPrediction, observedRate, observedWilson95: wilson(bin.positiveCount, bin.count) };
      });
      const sorted = rows.slice().sort((a, b) => a.p - b.p);
      let adaptiveEce = 0;
      const adaptiveBins = [];
      for (let index = 0; index < bins; index++) {
        const start = Math.floor(index * n / bins), end = Math.floor((index + 1) * n / bins);
        if (end <= start) continue;
        const part = sorted.slice(start, end);
        const confidence = mean(part.map(row => row.p));
        const observed = mean(part.map(row => row.y));
        adaptiveEce += part.length / n * Math.abs(confidence - observed);
        adaptiveBins.push({ bin: index, count: part.length, meanPrediction: confidence, observedRate: observed });
      }
      const calibration = calibrationSlopeIntercept(rows);
      return {
        count: n,
        positives,
        negatives,
        prevalence,
        majorityClassBaselineAccuracy: Math.max(prevalence, 1 - prevalence),
        logLoss,
        brier,
        prevalenceBaselineBrier: baselineBrier,
        brierSkillScore: baselineBrier > 0 ? 1 - brier / baselineBrier : null,
        accuracy,
        sensitivity,
        specificity,
        balancedAccuracy,
        auc: rankAuc(rows, positives, negatives),
        averagePrecision: averagePrecision(rows, positives),
        prAucAveragePrecision: averagePrecision(rows, positives),
        ece,
        adaptiveEce,
        calibrationIntercept: calibration.intercept,
        calibrationSlope: calibration.slope,
        calibrationFitConverged: calibration.converged,
        reliabilityBins: reliability,
        adaptiveReliabilityBins: adaptiveBins
      };
    }
  
    function makeRng(seedText) {
      const hex = Learning.digest(String(seedText)).slice(0, 8);
      let state = parseInt(hex, 16) >>> 0;
      return function random() {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
  
    function clusterBootstrap(rows, replicates, seed, bins) {
      if (!Number.isInteger(replicates) || replicates < 0 || replicates > 2000) fail('bootstrapReplicates must be an integer from 0 through 2000');
      const byCluster = new Map();
      for (const row of rows) {
        if (!byCluster.has(row.cluster)) byCluster.set(row.cluster, []);
        byCluster.get(row.cluster).push(row);
      }
      const clusters = [...byCluster.keys()].sort();
      if (replicates === 0 || clusters.length < 2) return { method: 'cluster_bootstrap_percentile', replicatesRequested: replicates, replicatesCompleted: 0, independentClusters: clusters.length, confidenceLevel: 0.95, intervals: {} };
      const random = makeRng(seed);
      const samples = Object.fromEntries(METRICS.map(name => [name, []]));
      let completed = 0;
      for (let rep = 0; rep < replicates; rep++) {
        const sampledRows = [];
        for (let draw = 0; draw < clusters.length; draw++) {
          const selected = clusters[Math.floor(random() * clusters.length)];
          sampledRows.push(...byCluster.get(selected));
        }
        const metric = summarizeRows(sampledRows, bins);
        if (!metric) continue;
        for (const name of METRICS) if (Number.isFinite(metric[name])) samples[name].push(metric[name]);
        completed++;
      }
      const intervals = {};
      for (const name of METRICS) {
        intervals[name] = samples[name].length >= Math.max(20, Math.floor(replicates * 0.5))
          ? { lower: percentile(samples[name], 0.025), upper: percentile(samples[name], 0.975), validReplicates: samples[name].length }
          : null;
      }
      return { method: 'cluster_bootstrap_percentile', replicatesRequested: replicates, replicatesCompleted: completed, independentClusters: clusters.length, confidenceLevel: 0.95, intervals };
    }
  
    function applyCalibration(rawProbability, calibration) {
      const x = logit(rawProbability);
      if (calibration.kind === 'cluster_cross_fitted_identity_fallback'
          || calibration.kind === 'cluster_heldout_identity_fallback') return rawProbability;
      if (calibration.kind === 'cluster_cross_fitted_platt' || calibration.kind === 'cluster_heldout_platt') {
        return sigmoid(calibration.coefficients.intercept + calibration.coefficients.slope * x);
      }
      if (calibration.kind === 'cluster_cross_fitted_isotonic' || calibration.kind === 'cluster_heldout_isotonic') {
        const knots = calibration.knots;
        if (!Array.isArray(knots) || knots.length < 2) fail('isotonic calibration knots are missing', 'SELFPLAY_WPR_CALIBRATION_INVALID');
        if (x <= knots[0].x) return knots[0].p;
        if (x >= knots[knots.length - 1].x) return knots[knots.length - 1].p;
        let right = 1;
        while (right < knots.length && knots[right].x < x) right++;
        const left = knots[right - 1], upper = knots[right];
        const span = upper.x - left.x;
        const fraction = span > 0 ? (x - left.x) / span : 0;
        return Math.min(1 - 1e-6, Math.max(1e-6, left.p + fraction * (upper.p - left.p)));
      }
      fail('unsupported WPR calibration kind', 'SELFPLAY_WPR_CALIBRATION_INVALID');
    }
  
    function verifyBinding(boundModel) {
      if (!isRecord(boundModel) || boundModel.schema !== BINDING_SCHEMA) fail('a population-bound WPR model is required', 'WPR_POPULATION_BINDING_MISSING');
      Learning.validateWprModel(boundModel.model);
      const domain = validatePopulationDomain(boundModel.populationContract);
      if (domain.sha256 !== boundModel.populationContractSha256) fail('population domain digest mismatch', 'WPR_POPULATION_BINDING_DIGEST_MISMATCH');
      const verifiedCalibration = verifyCalibrationBinding(boundModel.calibrationBinding, boundModel.model, domain);
      const core = {
        schema: BINDING_SCHEMA,
        modelSha256: boundModel.modelSha256,
        trainingRowsSha256: boundModel.trainingRowsSha256,
        populationContract: domain.contract,
        populationContractSha256: domain.sha256,
        trainingInitialStateClusters: boundModel.trainingInitialStateClusters,
        trainingInitialStateHashes: boundModel.trainingInitialStateHashes,
        calibrationBindingSha256: boundModel.calibrationBinding?.bindingSha256 || null
      };
      if (boundModel.modelSha256 !== boundModel.model.modelSha256
          || boundModel.trainingRowsSha256 !== boundModel.model.trainingRowsSha256
          || !sameArray(boundModel.trainingInitialStateClusters, sortedUnique(boundModel.model.trainingInitialStateClusters))
          || !sameArray(boundModel.trainingInitialStateHashes, sortedUnique(boundModel.model.trainingInitialStateHashes.map(value => value.toLowerCase())))
          || canonicalSha(core) !== boundModel.bindingSha256) {
        fail('population-bound WPR envelope integrity check failed', 'WPR_POPULATION_BINDING_DIGEST_MISMATCH');
      }
      return { domain, calibration: verifiedCalibration };
    }
  
    function evaluateWprPopulation({ boundModel, rollouts, domainContract, bootstrapReplicates = 200,
      bootstrapSeed = 'veyra-r419-cluster-bootstrap-v1', eceBins = 10, maximumEce = 0.10,
      minimumIndependentClusters = 10, minimumEvaluationOutcomes = 100, minimumClusterBootstrapReplicates = 200 } = {}) {
      const verifiedBinding = verifyBinding(boundModel);
      const boundDomain = verifiedBinding.domain;
      const calibration = verifiedBinding.calibration;
      const requestedDomain = validatePopulationDomain(domainContract || boundModel.populationContract);
      if (requestedDomain.sha256 !== boundDomain.sha256) fail('evaluation population differs from the population the WPR model was bound to', 'WPR_POPULATION_MISMATCH');
      if (!Number.isInteger(eceBins) || eceBins < 2 || eceBins > 50) fail('eceBins must be an integer from 2 through 50');
      if (!(Number.isFinite(maximumEce) && maximumEce > 0 && maximumEce < 1)) fail('maximumEce must be in (0,1)');
      if (!Number.isInteger(minimumIndependentClusters) || minimumIndependentClusters < 2) fail('minimumIndependentClusters must be an integer >= 2');
      if (!Number.isInteger(minimumEvaluationOutcomes) || minimumEvaluationOutcomes < 100) fail('minimumEvaluationOutcomes must be an integer >= 100');
      if (!Number.isInteger(minimumClusterBootstrapReplicates) || minimumClusterBootstrapReplicates < 200 || minimumClusterBootstrapReplicates > 2000) fail('minimumClusterBootstrapReplicates must be an integer from 200 through 2000');
      validateRowsForDomain(rollouts, boundDomain, 'evaluation');
      const rawEvaluation = Learning.evaluateWpr({ model: boundModel.model, rollouts });
      const rawBinaryRows = rollouts.filter(row => row.outcome !== 'draw').map(row => ({
        y: row.outcome === 'ally' ? 1 : 0,
        p: Learning.predictWpr(boundModel.model, row.features),
        cluster: row.initialStateCluster
      }));
      if (!rawBinaryRows.length) fail('population WPR evaluation has no binary terminal outcomes');
      const calibratedBinaryRows = calibration ? rawBinaryRows.map(row => ({ ...row, p: applyCalibration(row.p, calibration) })) : rawBinaryRows;
      const rawMetrics = summarizeRows(rawBinaryRows, eceBins);
      const metrics = summarizeRows(calibratedBinaryRows, eceBins);
      const bootstrap = clusterBootstrap(calibratedBinaryRows, bootstrapReplicates,
        `${bootstrapSeed}:${boundDomain.sha256}:${boundModel.model.modelSha256}`, eceBins);
      const clusterCount = new Set(calibratedBinaryRows.map(row => row.cluster)).size;
      if (calibration && calibratedBinaryRows.some(row => calibration.trainingClusters.includes(row.cluster))) {
        fail('WPR calibration training clusters overlap evaluation clusters', 'SELFPLAY_EVALUATION_LEAKAGE');
      }
      const twoClassOutcomes = metrics.positives > 0 && metrics.negatives > 0;
      const enoughIndependentClusters = clusterCount >= minimumIndependentClusters;
      const enoughEvaluationOutcomes = metrics.count >= minimumEvaluationOutcomes;
      const enoughBootstrapReplicates = bootstrap.replicatesCompleted >= minimumClusterBootstrapReplicates;
      const pointCalibrationPass = calibration !== null && metrics.ece <= maximumEce;
      const calibrationUpper = bootstrap.intervals.ece?.upper ?? null;
      const confidenceCalibrationPass = calibrationUpper !== null && calibrationUpper <= maximumEce;
      const discriminationPass = metrics.auc !== null && metrics.auc > 0.5 && metrics.averagePrecision !== null && metrics.averagePrecision > metrics.prevalence + 1e-12;
      const probabilitySkillPass = metrics.brierSkillScore !== null && metrics.brierSkillScore > 0;
      const aucLower = bootstrap.intervals.auc?.lower ?? null;
      const brierSkillLower = bootstrap.intervals.brierSkillScore?.lower ?? null;
      const confidenceDiscriminationPass = aucLower !== null && aucLower > 0.5;
      const confidenceProbabilitySkillPass = brierSkillLower !== null && brierSkillLower > 0;
      const pointEstimateWprPass = twoClassOutcomes && enoughIndependentClusters && enoughEvaluationOutcomes && pointCalibrationPass && discriminationPass && probabilitySkillPass;
      const populationQualified = pointEstimateWprPass && enoughBootstrapReplicates && confidenceCalibrationPass && confidenceDiscriminationPass && confidenceProbabilitySkillPass;
      return Object.freeze({
        schema: 'veyra.wpr.population_evaluation.r419.v1',
        status: populationQualified ? 'population_wpr_qualified' : 'population_wpr_not_qualified',
        population: boundDomain.contract.populationId,
        matchMode: boundDomain.contract.matchMode,
        populationContractSha256: boundDomain.sha256,
        modelSha256: boundModel.model.modelSha256,
        policyId: boundModel.model.policyId,
        policyVersion: boundModel.model.policyVersion,
        simulatorVersion: boundModel.model.simulatorVersion,
        sourceAuthentication: 'not_established_by_this_metric_gate',
        realMatchQualification: false,
        productionSubmissionQualified: false,
        rawR408Metrics: rawEvaluation,
        rawMetrics,
        calibratedMetrics: calibration ? metrics : null,
        calibration: calibration ? { kind: calibration.kind, calibrationSha256: calibration.calibrationSha256,
          calibrationRootClusterCount: calibration.trainingClusters.length,
          calibrationCount: calibration.calibrationCount ?? calibration.outOfFoldCount ?? null,
          calibrationRowsSha256: calibration.calibrationRowsSha256 ?? null } : null,
        metrics,
        clusterBootstrap: bootstrap,
        thresholds: { maximumEce, minimumEvaluationOutcomes, minimumIndependentClusters, minimumClusterBootstrapReplicates, eceBins },
        gates: {
          exactPopulationDomainMatch: true,
          validatedCrossFittedCalibrationPresent: calibration !== null,
          policyAndSimulatorIdentityMatch: true,
          trainingEvaluationRootSeparation: true,
          bothTerminalOutcomesPresent: twoClassOutcomes,
          minimumEvaluationOutcomesMet: enoughEvaluationOutcomes,
          minimumIndependentClustersMet: enoughIndependentClusters,
          minimumClusterBootstrapReplicatesMet: enoughBootstrapReplicates,
          pointEstimateWprPass,
          pointEceAtOrBelowThreshold: pointCalibrationPass,
          confidenceUpperEceAtOrBelowThreshold: confidenceCalibrationPass,
          discriminationAboveChance: discriminationPass,
          positiveBrierSkill: probabilitySkillPass,
          populationWprQualified: populationQualified,
          confidenceSupportedWprQualified: populationQualified
        }
      });
    }
  
    // LOCKED-05 Annex A V2 final-state evaluator. This is additive: the legacy
    // R419 Gate C evaluator and its historical thresholds remain unchanged.
    const V2_WPR_THRESHOLDS = Object.freeze({
      minOutcomes: 200000, minClusters: 20000, minPositive: 10000, minNegative: 10000,
      minPerClassOutcomes: 5000, minPerClassClusters: 500,
      bootstrapReplicates: 20000, confidenceLevel: 0.99, epsilonMax: 1e-6,
      point: Object.freeze({
        eceFixed20: 0.0030, eceFixed50: 0.0040, eceAdaptive20: 0.0035, eceAdaptive50: 0.0050,
        maxAbsCalibrationGapAnyPreregisteredBin: 0.010, brier: 0.015, brierSkillScore: 0.94,
        logLoss: 0.075, logLossSkillScore: 0.90, rocAuc: 0.990,
        averagePrecisionSkill: 0.97, calibrationSlopeMin: 0.99,
        calibrationSlopeMax: 1.01, absCalibrationIntercept: 0.010
      }),
      confidence: Object.freeze({
        eceFixed20: 0.0040, eceFixed50: 0.0050, eceAdaptive20: 0.0045,
        eceAdaptive50: 0.0060, brier: 0.017, brierSkillScore: 0.92,
        logLoss: 0.085, logLossSkillScore: 0.88, rocAuc: 0.985,
        averagePrecisionSkill: 0.95, calibrationSlopeMin: 0.985,
        calibrationSlopeMax: 1.015, absCalibrationIntercept: 0.012
      })
    });
    // Confidence-bound family per Annex A §7.4. maxAbsCalibrationGap50
    // remains a required point estimate at the final 50-bin diagnostic, but
    // the locked plan does not request a bootstrap bound for that diagnostic.
    const V2_WPR_METRIC_KEYS = Object.freeze([
      'eceFixed20','eceFixed50','eceAdaptive20','eceAdaptive50',
      'brier','brierSkillScore','logLoss','logLossSkillScore','rocAuc',
      'averagePrecisionSkill','calibrationSlope','absCalibrationIntercept'
    ]);
    const V2_WPR_BOOTSTRAP_SEED_PROTOCOL = 'veyra_plan06_wpr_v2_cell_scoped_bootstrap_seed_v1';
    function v2BootstrapSeedForCell(populationId, matchMode) {
      if (!['engine_vs_defense_ai','engine_plus_game_ai_teammates_vs_defense_ai','engine_vs_engine'].includes(populationId)
          || !['1v1','5v5'].includes(matchMode)) {
        fail('V2 bootstrap seed requires one of the six canonical WPR population cells', 'WPR_V2_BOOTSTRAP_SEED_DOMAIN_INVALID');
      }
      return `${V2_WPR_BOOTSTRAP_SEED_PROTOCOL}:${populationId}:${matchMode}`;
    }
    const isV2Sha256 = value => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
    const normalizeV2Sha256 = value => typeof value === 'string' ? value.toLowerCase() : value;
    const normalizeV2Sha256List = values => Array.isArray(values) ? values.map(normalizeV2Sha256) : values;

    const V2_NONBINARY_OUTCOME_ROW_SCHEMA = 'veyra.wpr.v2.non_binary_outcome_row.v1';
    const V2_NONBINARY_OUTCOME_AUDIT_SCHEMA = 'veyra.wpr.v2.non_binary_outcome_audit.v1';

    function nonBinaryOutcomeRowSha256V2(row) {
      if (!isRecord(row)) fail('V2 non-binary outcome audit row must be an object', 'WPR_V2_NONBINARY_AUDIT_ROW_INVALID');
      const { rowSha256, ...core } = row;
      return canonicalSha(core);
    }

    function summarizeNonBinaryOutcomeAuditV2(inputAudit, {
      binaryRows = [], populationId, matchMode, artifactHashes, classRosterContract, populationDomainContract
    } = {}) {
      if (!Array.isArray(inputAudit)) {
        fail('V2 WPR cell requires an explicit non-binary outcome audit (use [] when none occurred)',
          'WPR_V2_NONBINARY_AUDIT_MISSING');
      }
      const expectedClassRosterContract = validateClassRosterContractV2(
        classRosterContract || binaryRows[0]?.classRosterContract || inputAudit[0]?.classRosterContract);
      const expectedClassRosterSha256 = canonicalSha(expectedClassRosterContract);
      const expectedPopulationDomain = validatePopulationDomain(
        populationDomainContract || binaryRows[0]?.populationDomainContract || inputAudit[0]?.populationDomainContract);
      if (expectedPopulationDomain.contract.populationId !== populationId
          || expectedPopulationDomain.contract.matchMode !== matchMode
          || expectedPopulationDomain.sha256 !== artifactHashes?.populationContract) {
        fail('V2 non-binary audit population-domain body does not reproduce the controller-population identity',
          'WPR_V2_NONBINARY_POPULATION_CONTRACT_MISMATCH');
      }
      const expectedArtifactHashes = normalizeV2ArtifactHashBundle(artifactHashes);
      const observationIds = new Set(binaryRows.map(row => row.observationId));
      const terminalOutcomeHashes = new Set(binaryRows
        .map(row => normalizeV2Sha256(row.terminalOutcomeSha256))
        .filter(isV2Sha256));
      // Exact initial-state hashes map to one independent cluster, but one
      // cluster may contain multiple mirrored/derived initial-state hashes.
      // Cluster counts and bootstrap units remain based on unique cluster IDs.
      const rootClusters = new Map();
      for (const row of binaryRows) {
        const rootHash = normalizeV2Sha256(row.rootSha256);
        const priorCluster = rootClusters.get(rootHash);
        if (priorCluster && priorCluster !== row.cluster) {
          fail('V2 binary rows assign one exact initial-state hash to multiple root clusters',
            'WPR_V2_NONBINARY_ROOT_IDENTITY_MISMATCH');
        }
        rootClusters.set(rootHash, row.cluster);
      }
      const audit = inputAudit.map((row, index) => {
        let rowClassRosterContract;
        try {
          rowClassRosterContract = validateClassRosterContractV2(row?.classRosterContract);
        } catch {
          fail(`V2 non-binary outcome audit row ${index} has a missing or malformed class-roster contract`,
            'WPR_V2_NONBINARY_CLASS_ROSTER_CONTRACT_INVALID');
        }
        let rowPopulationDomainContract;
        try {
          rowPopulationDomainContract = validatePopulationDomain(row?.populationDomainContract).contract;
        } catch {
          fail(`V2 non-binary outcome audit row ${index} has a missing or malformed population-domain body`,
            'WPR_V2_NONBINARY_POPULATION_CONTRACT_INVALID');
        }
        if (!isRecord(row)
            || canonicalSha(rowClassRosterContract) !== expectedClassRosterSha256
            || canonicalSha(rowClassRosterContract) !== artifactHashes?.classRosterContract
            || canonicalSha(rowPopulationDomainContract) !== canonicalSha(expectedPopulationDomain.contract)
            || row.populationDomainContractSha256 !== expectedPopulationDomain.sha256
            || row.classRosterContractSha256 !== expectedClassRosterSha256
            || canonicalSha(normalizeV2ArtifactHashBundle(row.artifactHashes)) !== canonicalSha(expectedArtifactHashes)
            || row.schema !== V2_NONBINARY_OUTCOME_ROW_SCHEMA
            || typeof row.observationId !== 'string' || !row.observationId.trim()
            || typeof row.cluster !== 'string' || !row.cluster.trim()
            || !isV2Sha256(row.rootSha256) || !isV2Sha256(row.terminalOutcomeSha256)
            || !['draw','non_binary'].includes(row.outcomeType)
            || typeof row.sourceOutcome !== 'string' || !row.sourceOutcome.trim()
            || typeof row.reasonCode !== 'string' || !row.reasonCode.trim()
            || row.populationId !== populationId || row.matchMode !== matchMode
            || !isRecord(row.terminalOutcome)
            || row.terminalOutcome.observationId !== row.observationId
            || row.terminalOutcome.reasonCode !== row.reasonCode
            || row.terminalOutcome.decisive !== false
            || typeof row.terminalOutcome.result !== 'string'
            || row.sourceOutcome !== row.terminalOutcome.result
            || ((row.outcomeType === 'draw') !== (row.sourceOutcome === 'draw'))
            || Learning.digest(row.terminalOutcome) !== row.terminalOutcomeSha256
            || !isRecord(row.artifactHashes)
            || V2_REQUIRED_ARTIFACT_HASHES.some(key => row.artifactHashes[key] !== artifactHashes?.[key])
            || !isV2Sha256(row.rowSha256)
            || nonBinaryOutcomeRowSha256V2(row) !== row.rowSha256) {
          fail(`V2 non-binary outcome audit row ${index} is missing valid source, cell, row or root provenance`,
            'WPR_V2_NONBINARY_AUDIT_ROW_INVALID');
        }
        if (observationIds.has(row.observationId)) {
          fail(`V2 non-binary observation ${row.observationId} is duplicated or also appears in binary rows`,
            'WPR_V2_NONBINARY_OBSERVATION_DUPLICATED');
        }
        observationIds.add(row.observationId);
        const outcomeHash = normalizeV2Sha256(row.terminalOutcomeSha256);
        if (terminalOutcomeHashes.has(outcomeHash)) {
          fail(`V2 non-binary terminal outcome digest ${outcomeHash} is duplicated across binary/non-binary rows`,
            'WPR_V2_NONBINARY_TERMINAL_OUTCOME_DUPLICATED');
        }
        terminalOutcomeHashes.add(outcomeHash);
        const rootSha256 = normalizeV2Sha256(row.rootSha256);
        const priorCluster = rootClusters.get(rootSha256);
        if (priorCluster && priorCluster !== row.cluster) {
          fail(`V2 final-test root hash ${rootSha256} is assigned to conflicting root clusters`,
            'WPR_V2_NONBINARY_ROOT_IDENTITY_MISMATCH');
        }
        rootClusters.set(rootSha256, row.cluster);
        return Object.freeze({
          ...row,
          rootSha256,
          terminalOutcomeSha256: outcomeHash,
          artifactHashes: Object.freeze({ ...row.artifactHashes }),
          populationDomainContract: Object.freeze({ ...rowPopulationDomainContract }),
          classRosterContract: Object.freeze({ ...rowClassRosterContract }),
          terminalOutcome: Object.freeze({ ...row.terminalOutcome })
        });
      }).sort((a, b) => a.observationId.localeCompare(b.observationId));
      const auditSha256 = canonicalSha(audit);
      const summary = Object.freeze({
        schema: V2_NONBINARY_OUTCOME_AUDIT_SCHEMA,
        binaryOutcomeCount: binaryRows.length,
        drawOutcomeCount: audit.filter(row => row.outcomeType === 'draw').length,
        otherNonBinaryOutcomeCount: audit.filter(row => row.outcomeType === 'non_binary').length,
        totalNonBinaryOutcomeCount: audit.length,
        nonBinaryRootClusterCount: new Set(audit.map(row => row.cluster)).size,
        auditSha256
      });
      return Object.freeze({ audit: Object.freeze(audit), auditSha256, summary });
    }

    function validateV2WprRows(inputRows, epsilon = 1e-6) {
      if (!Array.isArray(inputRows) || !inputRows.length) fail('V2 WPR rows are required', 'WPR_V2_ROWS_REQUIRED');
      if (!(Number.isFinite(epsilon) && epsilon > 0 && epsilon <= V2_WPR_THRESHOLDS.epsilonMax)) {
        fail('V2 probability clipping epsilon must be >0 and <=1e-6', 'WPR_V2_CLIP_EPSILON_INVALID');
      }
      return inputRows.map((row, index) => {
        if (!isRecord(row) || ![0,1].includes(row.y) || !Number.isFinite(row.p) || row.p < 0 || row.p > 1) {
          fail(`V2 WPR row ${index} must have binary y and finite p in [0,1]`, 'WPR_V2_ROW_INVALID');
        }
        if (typeof row.cluster !== 'string' || !row.cluster.trim()) {
          fail(`V2 WPR row ${index} requires an independent root-cluster identity`, 'WPR_V2_CLUSTER_MISSING');
        }
        const hasUnclippedProbability = Object.hasOwn(row, 'unclippedP');
        if (hasUnclippedProbability
            && (!Number.isFinite(row.unclippedP) || row.unclippedP < 0 || row.unclippedP > 1)) {
          fail(`V2 WPR row ${index} has an explicitly supplied unclipped probability that is not finite in [0,1]`,
            'WPR_V2_UNCLIPPED_PROBABILITY_INVALID');
        }
        const unclippedP = hasUnclippedProbability ? row.unclippedP : row.p;
        const clippedP = Math.min(1 - epsilon, Math.max(epsilon, unclippedP));
        const shouldBeClipped = unclippedP < epsilon || unclippedP > 1 - epsilon;
        const hasClippingFlag = Object.hasOwn(row, 'probabilityWasClipped');
        if (hasClippingFlag && typeof row.probabilityWasClipped !== 'boolean') {
          fail(`V2 WPR row ${index} clipping flag must be boolean when supplied`,
            'WPR_V2_CLIPPING_FLAG_INVALID');
        }
        if (hasClippingFlag && row.probabilityWasClipped !== shouldBeClipped) {
          fail(`V2 WPR row ${index} clipping flag does not agree with its unclipped probability`,
            'WPR_V2_CLIPPING_AUDIT_MISMATCH');
        }
        if (hasUnclippedProbability && !hasClippingFlag && row.p !== unclippedP) {
          fail(`V2 WPR row ${index} p and explicit unclippedP values disagree`,
            'WPR_V2_UNCLIPPED_PROBABILITY_MISMATCH');
        }
        if (hasUnclippedProbability && hasClippingFlag && row.p !== clippedP) {
          fail(`V2 WPR row ${index} normalized p does not match its unclipped probability and clipping flag`,
            'WPR_V2_CLIPPED_PROBABILITY_MISMATCH');
        }
        return { ...row, p: clippedP, unclippedP, probabilityWasClipped: shouldBeClipped, cluster: row.cluster };
      });
    }

    const V2_WPR_BOOTSTRAP_INPUT_SCHEMA = 'veyra.wpr.v2.bootstrap_input.v1';
    const V2_WPR_BOOTSTRAP_RECEIPT_SCHEMA = 'veyra.wpr.v2.bootstrap_receipt.v1';
    const V2_WPR_BOOTSTRAP_RNG_SCHEMA = 'sha256_prefix_mulberry32_v1';

    function bootstrapInputRowsSha256V2(inputRows, epsilon = 1e-6) {
      const rows = validateV2WprRows(inputRows, epsilon).map(row => ({
        y: row.y, p: row.p, unclippedP: row.unclippedP,
        probabilityWasClipped: row.probabilityWasClipped === true, cluster: row.cluster,
        rootSha256: typeof row.rootSha256 === 'string' ? row.rootSha256 : null,
        rowSha256: typeof row.rowSha256 === 'string' ? row.rowSha256 : null
      }));
      return canonicalSha({ schema: V2_WPR_BOOTSTRAP_INPUT_SCHEMA, epsilon, rowCount: rows.length, rows });
    }

    function bootstrapReceiptSha256V2(bootstrap) {
      if (!isRecord(bootstrap)) fail('V2 bootstrap receipt must be an object', 'WPR_V2_BOOTSTRAP_RECEIPT_INVALID');
      return canonicalSha({
        schema: V2_WPR_BOOTSTRAP_RECEIPT_SCHEMA, method: bootstrap.method,
        computation: bootstrap.computation, rngSchema: bootstrap.rngSchema, epsilon: bootstrap.epsilon,
        missingClassMethod: bootstrap.missingClassMethod, seed: bootstrap.seed,
        replicatesRequested: bootstrap.replicatesRequested, attemptedReplicates: bootstrap.attemptedReplicates,
        validReplicates: bootstrap.validReplicates, minimumValidReplicates: bootstrap.minimumValidReplicates,
        classDeficientReplicates: bootstrap.classDeficientReplicates, invalidReplicates: bootstrap.invalidReplicates,
        independentRootClusters: bootstrap.independentRootClusters, validReplicateRate: bootstrap.validReplicateRate,
        oneSidedConfidenceLevel: bootstrap.oneSidedConfidenceLevel, inputRowsSha256: bootstrap.inputRowsSha256,
        samplesSha256: canonicalSha(bootstrap.samples), intervalsSha256: canonicalSha(bootstrap.intervals)
      });
    }

    // V2 adaptive ECE uses indivisible prediction-tie groups. The legacy R419
    // summarizeRows implementation is intentionally left untouched. Splitting
    // equal predictions across quantile bins makes ECE depend on input row order;
    // this implementation chooses cumulative-count cut points nearest the
    // equal-frequency targets while never separating an exact probability tie.
    function summarizeAdaptiveTieSafeGroupsV2(groups, prefixCounts, totalCount, requestedBins) {
      const binCount = Math.min(requestedBins, groups.length);
      const reliabilityBins = [];
      let adaptiveEce = 0;
      let firstGroup = 0;
      for (let binIndex = 0; binIndex < binCount; binIndex++) {
        const remainingBins = binCount - binIndex - 1;
        let endGroup;
        if (remainingBins === 0) {
          endGroup = groups.length;
        } else {
          const minimumEnd = firstGroup + 1;
          const maximumEnd = groups.length - remainingBins;
          const targetCount = totalCount * (binIndex + 1) / binCount;
          let low = minimumEnd, high = maximumEnd;
          while (low < high) {
            const middle = Math.floor((low + high) / 2);
            if (prefixCounts[middle] < targetCount) low = middle + 1;
            else high = middle;
          }
          const candidates = [...new Set([
            Math.max(minimumEnd, Math.min(maximumEnd, low - 1)),
            Math.max(minimumEnd, Math.min(maximumEnd, low))
          ])];
          endGroup = candidates.reduce((best, candidate) => {
            const candidateGap = Math.abs(prefixCounts[candidate] - targetCount);
            const bestGap = Math.abs(prefixCounts[best] - targetCount);
            return candidateGap < bestGap || (candidateGap === bestGap && candidate < best) ? candidate : best;
          }, candidates[0]);
        }
        const first = groups[firstGroup];
        const last = groups[endGroup - 1];
        const count = prefixCounts[endGroup] - prefixCounts[firstGroup];
        let positiveCount = 0;
        let predictionSum = 0;
        for (let groupIndex = firstGroup; groupIndex < endGroup; groupIndex++) {
          const group = groups[groupIndex];
          positiveCount += group.positiveCount;
          predictionSum += group.probability * group.count;
        }
        const meanPrediction = predictionSum / count;
        const observedRate = positiveCount / count;
        adaptiveEce += count / totalCount * Math.abs(meanPrediction - observedRate);
        reliabilityBins.push(Object.freeze({
          bin: binIndex, count, meanPrediction, observedRate,
          firstPrediction: first.probability, lastPrediction: last.probability,
          uniquePredictionGroups: endGroup - firstGroup,
          tiesPreserved: true
        }));
        firstGroup = endGroup;
      }
      return Object.freeze({
        ece: adaptiveEce,
        reliabilityBins: Object.freeze(reliabilityBins),
        binning: Object.freeze({
          algorithm: 'equal_frequency_indivisible_probability_ties_v1',
          requestedBins, effectiveBinCount: binCount,
          uniqueProbabilityCount: groups.length,
          tiesPreserved: true,
          cutRule: 'nearest_cumulative_row_count_to_equal_frequency_target; lower_cut_wins_exact_tie'
        })
      });
    }

    function summarizeAdaptiveTieSafeBinsV2(inputRows, requestedBins) {
      if (!Array.isArray(inputRows) || !inputRows.length
          || !Number.isSafeInteger(requestedBins) || requestedBins < 2) {
        fail('V2 adaptive ECE requires rows and at least two requested bins', 'WPR_V2_ADAPTIVE_BINS_INVALID');
      }
      const sorted = inputRows.slice().sort((a, b) => a.p - b.p);
      const groups = [];
      for (const row of sorted) {
        const prior = groups[groups.length - 1];
        if (prior && prior.probability === row.p) {
          prior.count++;
          prior.positiveCount += row.y;
        } else {
          groups.push({ probability: row.p, count: 1, positiveCount: row.y });
        }
      }
      const prefixCounts = new Array(groups.length + 1).fill(0);
      for (let index = 0; index < groups.length; index++) {
        prefixCounts[index + 1] = prefixCounts[index] + groups[index].count;
      }
      return summarizeAdaptiveTieSafeGroupsV2(groups, prefixCounts, sorted.length, requestedBins);
    }

    function summarizeValidatedWprMetricsV2(rows, epsilon = 1e-6) {
      if (!Array.isArray(rows) || !rows.length) fail('V2 WPR rows are required', 'WPR_V2_ROWS_REQUIRED');
      const count = rows.length;
      let positives = 0, brierSum = 0, logLossSum = 0;
      let clippedPredictionCount = 0, minimumUnclippedPrediction = Infinity, maximumUnclippedPrediction = -Infinity;
      const makeFixedBins = bins => Array.from({ length: bins }, (_, index) => ({
        bin: index, count: 0, confidenceSum: 0, positiveCount: 0
      }));
      const fixed20Bins = makeFixedBins(20);
      const fixed50Bins = makeFixedBins(50);
      for (const row of rows) {
        const y = row.y, p = row.p;
        positives += y;
        if (row.probabilityWasClipped) clippedPredictionCount++;
        if (row.unclippedP < minimumUnclippedPrediction) minimumUnclippedPrediction = row.unclippedP;
        if (row.unclippedP > maximumUnclippedPrediction) maximumUnclippedPrediction = row.unclippedP;
        const error = y - p;
        brierSum += error * error;
        logLossSum -= y * Math.log(p) + (1 - y) * Math.log(1 - p);
        const bin20 = fixed20Bins[Math.min(19, Math.floor(p * 20))];
        bin20.count++;
        bin20.confidenceSum += p;
        bin20.positiveCount += y;
        const bin50 = fixed50Bins[Math.min(49, Math.floor(p * 50))];
        bin50.count++;
        bin50.confidenceSum += p;
        bin50.positiveCount += y;
      }
      const negatives = count - positives;
      const prevalence = positives / count;
      const brier = brierSum / count;
      const brierBaseline = prevalence * (1 - prevalence);
      const logLoss = logLossSum / count;
      const prevalenceLogLoss = prevalence > 0 && prevalence < 1
        ? -(prevalence * Math.log(prevalence) + (1 - prevalence) * Math.log(1 - prevalence)) : null;
      const makeFixedSummary = bins => {
        let ece = 0;
        const reliabilityBins = bins.map(bin => {
          if (!bin.count) {
            return { bin: bin.bin, count: 0, meanPrediction: null, observedRate: null, observedWilson95: null };
          }
          const meanPrediction = bin.confidenceSum / bin.count;
          const observedRate = bin.positiveCount / bin.count;
          ece += bin.count / count * Math.abs(meanPrediction - observedRate);
          return { bin: bin.bin, count: bin.count, meanPrediction, observedRate,
            observedWilson95: wilson(bin.positiveCount, bin.count) };
        });
        return { ece, reliabilityBins };
      };
      const fixed20 = makeFixedSummary(fixed20Bins);
      const fixed50 = makeFixedSummary(fixed50Bins);

      // One score sort now serves tie-aware AUC, average precision, and both
      // adaptive-ECE resolutions. The previous path independently sorted the
      // same rows for each metric and twice recomputed identical base metrics.
      const sorted = rows.slice().sort((a, b) => a.p - b.p);
      const groups = [];
      for (const row of sorted) {
        const prior = groups[groups.length - 1];
        if (prior && prior.probability === row.p) {
          prior.count++;
          prior.positiveCount += row.y;
        } else {
          groups.push({ probability: row.p, count: 1, positiveCount: row.y });
        }
      }
      const prefixCounts = new Array(groups.length + 1).fill(0);
      for (let index = 0; index < groups.length; index++) {
        prefixCounts[index + 1] = prefixCounts[index] + groups[index].count;
      }
      let rocAuc = null;
      if (positives && negatives) {
        let rank = 1, positiveRankSum = 0;
        for (const group of groups) {
          const averageRank = (rank + rank + group.count - 1) / 2;
          for (let index = 0; index < group.positiveCount; index++) positiveRankSum += averageRank;
          rank += group.count;
        }
        rocAuc = (positiveRankSum - positives * (positives + 1) / 2) / (positives * negatives);
      }
      let averagePrecision = null;
      if (positives) {
        let seenPositive = 0, seenTotal = 0, ap = 0;
        for (let index = groups.length - 1; index >= 0; index--) {
          const group = groups[index];
          seenPositive += group.positiveCount;
          seenTotal += group.count;
          if (group.positiveCount) ap += (group.positiveCount / positives) * (seenPositive / seenTotal);
        }
        averagePrecision = ap;
      }
      const adaptive20 = summarizeAdaptiveTieSafeGroupsV2(groups, prefixCounts, count, 20);
      const adaptive50 = summarizeAdaptiveTieSafeGroupsV2(groups, prefixCounts, count, 50);
      const reliabilitySets = {
        fixed20: fixed20.reliabilityBins, fixed50: fixed50.reliabilityBins,
        adaptive20: adaptive20.reliabilityBins, adaptive50: adaptive50.reliabilityBins
      };
      const calibrationGapBinCounts = Object.fromEntries(Object.entries(reliabilitySets)
        .map(([name, bins]) => [name, bins.filter(bin => bin.count >= 1000).length]));
      const reportableGapBins = Object.entries(reliabilitySets).flatMap(([binning, bins]) =>
        bins.filter(bin => bin.count >= 1000).map(bin => ({
          binning, bin: bin.bin, count: bin.count, meanPrediction: bin.meanPrediction,
          observedRate: bin.observedRate, absoluteGap: Math.abs(bin.meanPrediction - bin.observedRate)
        })));
      const maxAbsCalibrationGapAnyPreregisteredBin = reportableGapBins.length
        ? reportableGapBins.reduce((maximum, bin) => Math.max(maximum, bin.absoluteGap), 0) : null;
      const calibration = calibrationSlopeIntercept(rows);
      const reportableGapBins50 = reliabilitySets.fixed50.filter(bin => bin.count >= 1000);
      const maxAbsCalibrationGap50 = reportableGapBins50.length
        ? reportableGapBins50.reduce((maximum, bin) => Math.max(maximum, Math.abs(bin.meanPrediction - bin.observedRate)), 0)
        : null;
      const metric = {
        count, positives, negatives, prevalence,
        eceFixed20: fixed20.ece, eceFixed50: fixed50.ece,
        eceAdaptive20: adaptive20.ece, eceAdaptive50: adaptive50.ece,
        maxAbsCalibrationGapAnyPreregisteredBin,
        calibrationGapBinCounts: Object.freeze(calibrationGapBinCounts),
        calibrationGapBinCountAnyPreregisteredBin: reportableGapBins.length,
        maxAbsCalibrationGap50,
        calibrationGapBinCount50: reportableGapBins50.length,
        brier, brierBaseline,
        brierSkillScore: brierBaseline > 0 ? 1 - brier / brierBaseline : null,
        logLoss, logLossBaseline: prevalenceLogLoss,
        logLossSkillScore: prevalenceLogLoss > 0 ? 1 - logLoss / prevalenceLogLoss : null,
        rocAuc,
        averagePrecision,
        averagePrecisionSkill: prevalence < 1 ? (averagePrecision - prevalence) / (1 - prevalence) : null,
        calibrationSlope: calibration.slope,
        calibrationIntercept: calibration.intercept,
        absCalibrationIntercept: Number.isFinite(calibration.intercept) ? Math.abs(calibration.intercept) : null,
        calibrationFitConverged: calibration.converged,
        probabilityAudit: Object.freeze({
          epsilon,
          unclippedPredictionCount: rows.length,
          clippedPredictionCount,
          minimumUnclippedPrediction,
          maximumUnclippedPrediction
        }),
        fixed20Reliability: fixed20.reliabilityBins,
        fixed50Reliability: fixed50.reliabilityBins,
        adaptive20Reliability: adaptive20.reliabilityBins,
        adaptive50Reliability: adaptive50.reliabilityBins,
        adaptive20Binning: adaptive20.binning,
        adaptive50Binning: adaptive50.binning
      };
      for (const key of V2_WPR_METRIC_KEYS) {
        if (key === 'maxAbsCalibrationGap50' && metric[key] === null) continue;
        if (!Number.isFinite(metric[key])) fail(`V2 WPR metric ${key} is undefined or non-finite`, 'WPR_V2_METRIC_UNDEFINED');
      }
      return Object.freeze(metric);
    }

    function summarizeWprMetricsV2(inputRows, { epsilon = 1e-6 } = {}) {
      return summarizeValidatedWprMetricsV2(validateV2WprRows(inputRows, epsilon), epsilon);
    }

    function summarizeWeightedWprGroupsV2(groups, prefixCounts, count, positives,
      brierSum, logLossSum, clippedPredictionCount, minimumUnclippedPrediction,
      maximumUnclippedPrediction, epsilon) {
      const negatives = count - positives;
      const prevalence = positives / count;
      const brier = brierSum / count;
      const brierBaseline = prevalence * (1 - prevalence);
      const logLoss = logLossSum / count;
      const prevalenceLogLoss = prevalence > 0 && prevalence < 1
        ? -(prevalence * Math.log(prevalence) + (1 - prevalence) * Math.log(1 - prevalence)) : null;
      const makeFixedBins = bins => Array.from({ length: bins }, (_, index) => ({
        bin: index, count: 0, confidenceSum: 0, positiveCount: 0
      }));
      const fixed20Bins = makeFixedBins(20);
      const fixed50Bins = makeFixedBins(50);
      for (const group of groups) {
        const probability = group.probability;
        const bin20 = fixed20Bins[Math.min(19, Math.floor(probability * 20))];
        bin20.count += group.count;
        bin20.confidenceSum += probability * group.count;
        bin20.positiveCount += group.positiveCount;
        const bin50 = fixed50Bins[Math.min(49, Math.floor(probability * 50))];
        bin50.count += group.count;
        bin50.confidenceSum += probability * group.count;
        bin50.positiveCount += group.positiveCount;
      }
      const makeFixedSummary = bins => {
        let ece = 0;
        const reliabilityBins = bins.map(bin => {
          if (!bin.count) return { bin: bin.bin, count: 0, meanPrediction: null, observedRate: null, observedWilson95: null };
          const meanPrediction = bin.confidenceSum / bin.count;
          const observedRate = bin.positiveCount / bin.count;
          ece += bin.count / count * Math.abs(meanPrediction - observedRate);
          return { bin: bin.bin, count: bin.count, meanPrediction, observedRate,
            observedWilson95: wilson(bin.positiveCount, bin.count) };
        });
        return { ece, reliabilityBins };
      };
      const fixed20 = makeFixedSummary(fixed20Bins);
      const fixed50 = makeFixedSummary(fixed50Bins);
      let rocAuc = null;
      if (positives && negatives) {
        let rank = 1, positiveRankSum = 0;
        for (const group of groups) {
          const averageRank = (rank + rank + group.count - 1) / 2;
          positiveRankSum += averageRank * group.positiveCount;
          rank += group.count;
        }
        rocAuc = (positiveRankSum - positives * (positives + 1) / 2) / (positives * negatives);
      }
      let averagePrecision = null;
      if (positives) {
        let seenPositive = 0, seenTotal = 0, ap = 0;
        for (let index = groups.length - 1; index >= 0; index--) {
          const group = groups[index];
          seenPositive += group.positiveCount;
          seenTotal += group.count;
          if (group.positiveCount) ap += (group.positiveCount / positives) * (seenPositive / seenTotal);
        }
        averagePrecision = ap;
      }
      const adaptive20 = summarizeAdaptiveTieSafeGroupsV2(groups, prefixCounts, count, 20);
      const adaptive50 = summarizeAdaptiveTieSafeGroupsV2(groups, prefixCounts, count, 50);
      const reliabilitySets = {
        fixed20: fixed20.reliabilityBins, fixed50: fixed50.reliabilityBins,
        adaptive20: adaptive20.reliabilityBins, adaptive50: adaptive50.reliabilityBins
      };
      const calibrationGapBinCounts = Object.fromEntries(Object.entries(reliabilitySets)
        .map(([name, bins]) => [name, bins.filter(bin => bin.count >= 1000).length]));
      const reportableGapBins = Object.entries(reliabilitySets).flatMap(([binning, bins]) =>
        bins.filter(bin => bin.count >= 1000).map(bin => ({
          binning, bin: bin.bin, count: bin.count, meanPrediction: bin.meanPrediction,
          observedRate: bin.observedRate, absoluteGap: Math.abs(bin.meanPrediction - bin.observedRate)
        })));
      const maxAbsCalibrationGapAnyPreregisteredBin = reportableGapBins.length
        ? reportableGapBins.reduce((maximum, bin) => Math.max(maximum, bin.absoluteGap), 0) : null;
      const reportableGapBins50 = reliabilitySets.fixed50.filter(bin => bin.count >= 1000);
      const maxAbsCalibrationGap50 = reportableGapBins50.length
        ? reportableGapBins50.reduce((maximum, bin) => Math.max(maximum, Math.abs(bin.meanPrediction - bin.observedRate)), 0)
        : null;
      const calibration = calibrationSlopeInterceptFromGroupsV2(groups, count, positives);
      const metric = {
        count, positives, negatives, prevalence,
        eceFixed20: fixed20.ece, eceFixed50: fixed50.ece,
        eceAdaptive20: adaptive20.ece, eceAdaptive50: adaptive50.ece,
        maxAbsCalibrationGapAnyPreregisteredBin,
        calibrationGapBinCounts: Object.freeze(calibrationGapBinCounts),
        calibrationGapBinCountAnyPreregisteredBin: reportableGapBins.length,
        maxAbsCalibrationGap50,
        calibrationGapBinCount50: reportableGapBins50.length,
        brier, brierBaseline,
        brierSkillScore: brierBaseline > 0 ? 1 - brier / brierBaseline : null,
        logLoss, logLossBaseline: prevalenceLogLoss,
        logLossSkillScore: prevalenceLogLoss > 0 ? 1 - logLoss / prevalenceLogLoss : null,
        rocAuc, averagePrecision,
        averagePrecisionSkill: prevalence < 1 ? (averagePrecision - prevalence) / (1 - prevalence) : null,
        calibrationSlope: calibration.slope,
        calibrationIntercept: calibration.intercept,
        absCalibrationIntercept: Number.isFinite(calibration.intercept) ? Math.abs(calibration.intercept) : null,
        calibrationFitConverged: calibration.converged,
        probabilityAudit: Object.freeze({
          epsilon, unclippedPredictionCount: count, clippedPredictionCount,
          minimumUnclippedPrediction, maximumUnclippedPrediction
        }),
        fixed20Reliability: fixed20.reliabilityBins, fixed50Reliability: fixed50.reliabilityBins,
        adaptive20Reliability: adaptive20.reliabilityBins, adaptive50Reliability: adaptive50.reliabilityBins,
        adaptive20Binning: adaptive20.binning, adaptive50Binning: adaptive50.binning
      };
      for (const key of V2_WPR_METRIC_KEYS) {
        if (key === 'maxAbsCalibrationGap50' && metric[key] === null) continue;
        if (!Number.isFinite(metric[key])) fail(`V2 WPR metric ${key} is undefined or non-finite`, 'WPR_V2_METRIC_UNDEFINED');
      }
      return Object.freeze(metric);
    }

    function clusterBootstrapWprV2(inputRows, { replicates = 20000, seed = 'veyra-locked05-wpr-v2-bootstrap', epsilon = 1e-6 } = {}) {
      const rows = validateV2WprRows(inputRows, epsilon);
      const inputRowsSha256 = bootstrapInputRowsSha256V2(rows, epsilon);
      if (!Number.isInteger(replicates) || replicates < 1 || replicates > 20000) {
        fail('V2 bootstrap replicates must be an integer from 1 through 20000 per bounded batch', 'WPR_V2_BOOTSTRAP_REPLICATES_INVALID');
      }
      const byCluster = new Map();
      for (const row of rows) {
        if (!byCluster.has(row.cluster)) byCluster.set(row.cluster, []);
        byCluster.get(row.cluster).push(row);
      }
      const clusters = [...byCluster.keys()].sort();
      if (clusters.length < 2) fail('V2 cluster bootstrap requires at least two independent root clusters', 'WPR_V2_BOOTSTRAP_CLUSTERS_INSUFFICIENT');

      // Sort distinct calibrated scores once for the whole bootstrap. A root
      // draw is represented by an integer multiplicity, so every observation
      // in that root receives the same number of copies without allocating
      // duplicate row arrays or sorting the full resample on every replicate.
      const scoreProbabilities = [...new Set(rows.map(row => row.p))].sort((a, b) => a - b);
      const scoreIndex = new Map(scoreProbabilities.map((probability, index) => [probability, index]));
      const clusterStats = clusters.map(cluster => {
        const scoreGroups = new Map();
        const stat = { count: 0, positives: 0, brierSum: 0, logLossSum: 0,
          clippedPredictionCount: 0, minimumUnclippedPrediction: Infinity,
          maximumUnclippedPrediction: -Infinity };
        for (const row of byCluster.get(cluster)) {
          stat.count++;
          stat.positives += row.y;
          const error = row.y - row.p;
          stat.brierSum += error * error;
          stat.logLossSum -= row.y * Math.log(row.p) + (1 - row.y) * Math.log(1 - row.p);
          if (row.probabilityWasClipped) stat.clippedPredictionCount++;
          stat.minimumUnclippedPrediction = Math.min(stat.minimumUnclippedPrediction, row.unclippedP);
          stat.maximumUnclippedPrediction = Math.max(stat.maximumUnclippedPrediction, row.unclippedP);
          const index = scoreIndex.get(row.p);
          const group = scoreGroups.get(index) || { count: 0, positiveCount: 0 };
          group.count++;
          group.positiveCount += row.y;
          scoreGroups.set(index, group);
        }
        stat.scoreGroups = [...scoreGroups].map(([index, group]) => ({
          index, count: group.count, positiveCount: group.positiveCount
        }));
        return stat;
      });
      const random = makeRng(seed);
      const samples = Object.fromEntries(V2_WPR_METRIC_KEYS.map(key => [key, []]));
      const maxAttempts = replicates * 1000;
      const clusterMultiplicity = new Uint32Array(clusters.length);
      const sampledScoreCounts = new Float64Array(scoreProbabilities.length);
      const sampledScorePositives = new Float64Array(scoreProbabilities.length);
      let validReplicates = 0, classDeficientReplicates = 0, attemptedReplicates = 0;
      while (validReplicates < replicates && attemptedReplicates < maxAttempts) {
        attemptedReplicates++;
        clusterMultiplicity.fill(0);
        for (let draw = 0; draw < clusters.length; draw++) {
          const selected = Math.floor(random() * clusters.length);
          clusterMultiplicity[selected]++;
        }
        sampledScoreCounts.fill(0);
        sampledScorePositives.fill(0);
        let count = 0, positives = 0, brierSum = 0, logLossSum = 0;
        let clippedPredictionCount = 0;
        let minimumUnclippedPrediction = Infinity, maximumUnclippedPrediction = -Infinity;
        for (let clusterIndex = 0; clusterIndex < clusterStats.length; clusterIndex++) {
          const multiplicity = clusterMultiplicity[clusterIndex];
          if (!multiplicity) continue;
          const stat = clusterStats[clusterIndex];
          count += stat.count * multiplicity;
          positives += stat.positives * multiplicity;
          brierSum += stat.brierSum * multiplicity;
          logLossSum += stat.logLossSum * multiplicity;
          clippedPredictionCount += stat.clippedPredictionCount * multiplicity;
          minimumUnclippedPrediction = Math.min(minimumUnclippedPrediction, stat.minimumUnclippedPrediction);
          maximumUnclippedPrediction = Math.max(maximumUnclippedPrediction, stat.maximumUnclippedPrediction);
          for (const group of stat.scoreGroups) {
            sampledScoreCounts[group.index] += group.count * multiplicity;
            sampledScorePositives[group.index] += group.positiveCount * multiplicity;
          }
        }
        const negatives = count - positives;
        // Conditional whole-root bootstrap: redraw only the entire cluster
        // sample until both terminal-outcome classes occur. Multiplicity is
        // the integer number of whole-root draws, never an observation weight
        // chosen independently or an analytic reweighting of the population.
        if (positives === 0 || negatives === 0) {
          classDeficientReplicates++;
          continue;
        }
        const groups = [];
        const prefixCounts = [0];
        for (let index = 0; index < scoreProbabilities.length; index++) {
          const groupCount = sampledScoreCounts[index];
          if (!groupCount) continue;
          groups.push({ probability: scoreProbabilities[index], count: groupCount,
            positiveCount: sampledScorePositives[index] });
          prefixCounts.push(prefixCounts[prefixCounts.length - 1] + groupCount);
        }
        if (prefixCounts[prefixCounts.length - 1] !== count) {
          fail('V2 weighted bootstrap score-group count does not match its whole-root sample',
            'WPR_V2_BOOTSTRAP_WEIGHTED_COUNT_MISMATCH');
        }
        let summary;
        try {
          summary = summarizeWeightedWprGroupsV2(groups, prefixCounts, count, positives,
            brierSum, logLossSum, clippedPredictionCount, minimumUnclippedPrediction,
            maximumUnclippedPrediction, epsilon);
        } catch (error) {
          fail(`V2 cluster-bootstrap replicate ${validReplicates + 1} failed: ${error?.code || error?.message || 'metric error'}`,
            'WPR_V2_BOOTSTRAP_REPLICATE_FAILED');
        }
        if (summary.calibrationFitConverged !== true) {
          fail(`V2 cluster-bootstrap replicate ${validReplicates + 1} has a nonconvergent calibration diagnostic`,
            'WPR_V2_BOOTSTRAP_CALIBRATION_NOT_CONVERGED');
        }
        for (const key of V2_WPR_METRIC_KEYS) {
          if (!Number.isFinite(summary[key])) {
            fail(`V2 cluster-bootstrap replicate ${validReplicates + 1} has non-finite metric ${key}`,
              'WPR_V2_BOOTSTRAP_METRIC_UNDEFINED');
          }
          samples[key].push(summary[key]);
        }
        validReplicates++;
      }
      if (validReplicates !== replicates) {
        fail(`V2 conditional cluster bootstrap could produce only ${validReplicates} of ${replicates} required replicates after ${attemptedReplicates} attempts`,
          'WPR_V2_BOOTSTRAP_INCOMPLETE');
      }
      const intervals = {};
      for (const key of V2_WPR_METRIC_KEYS) {
        intervals[key] = { lower99: percentile(samples[key], 0.01), upper99: percentile(samples[key], 0.99),
          validReplicates: samples[key].length };
      }
      const receipt = Object.freeze({
        schema: V2_WPR_BOOTSTRAP_RECEIPT_SCHEMA,
        method: 'conditional_whole_root_cluster_bootstrap_until_both_classes_v2',
        computation: 'exact_integer_whole_root_multiplicity_score_groups_v1',
        missingClassMethod: 'reject_and_redraw_whole_root_clusters_until_both_classes',
        seed, replicatesRequested: replicates, attemptedReplicates, validReplicates,
        minimumValidReplicates: replicates, classDeficientReplicates, invalidReplicates: 0,
        independentRootClusters: clusters.length,
        validReplicateRate: validReplicates / attemptedReplicates,
        oneSidedConfidenceLevel: 0.99, rngSchema: V2_WPR_BOOTSTRAP_RNG_SCHEMA, epsilon, inputRowsSha256,
        intervals: Object.freeze(intervals),
        samples: Object.freeze(Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, Object.freeze(values)])))
      });
      return Object.freeze({ ...receipt, receiptSha256: bootstrapReceiptSha256V2(receipt) });
    }

    function verifyWprBootstrapReplayV2(inputRows, bootstrap) {
      if (!isRecord(bootstrap)
          || bootstrap.computation !== 'exact_integer_whole_root_multiplicity_score_groups_v1'
          || bootstrap.schema !== V2_WPR_BOOTSTRAP_RECEIPT_SCHEMA
          || bootstrap.rngSchema !== V2_WPR_BOOTSTRAP_RNG_SCHEMA
          || typeof bootstrap.seed !== 'string' || !bootstrap.seed.trim()
          || !Number.isSafeInteger(bootstrap.replicatesRequested)
          || bootstrap.replicatesRequested < 1
          || bootstrap.replicatesRequested > V2_WPR_THRESHOLDS.bootstrapReplicates
          || !Number.isFinite(bootstrap.epsilon) || bootstrap.epsilon <= 0
          || bootstrap.epsilon > V2_WPR_THRESHOLDS.epsilonMax
          || !isV2Sha256(bootstrap.receiptSha256)) return false;
      try {
        const replay = clusterBootstrapWprV2(inputRows, {
          replicates: bootstrap.replicatesRequested,
          seed: bootstrap.seed,
          epsilon: bootstrap.epsilon
        });
        return replay.receiptSha256 === bootstrap.receiptSha256
          && replay.inputRowsSha256 === bootstrap.inputRowsSha256
          && canonicalSha(replay.samples) === canonicalSha(bootstrap.samples)
          && canonicalSha(replay.intervals) === canonicalSha(bootstrap.intervals);
      } catch (error) {
        return false;
      }
    }

    // Confirmatory cell audit: bind replay to the canonical cell seed and the
    // full Annex A receipt contract before deterministically recomputing outputs.
    function verifyWprBootstrapCellReplayV2(populationId, matchMode, inputRows, bootstrap) {
      try {
        const expectedSeed = v2BootstrapSeedForCell(populationId, matchMode);
        if (!isRecord(bootstrap) || !Array.isArray(inputRows)
            || bootstrap.replicatesRequested !== V2_WPR_THRESHOLDS.bootstrapReplicates) return false;
        const normalizedRows = validateV2WprRows(inputRows, bootstrap.epsilon);
        const expectedRootClusters = new Set(normalizedRows.map(row => row.cluster)).size;
        const expectedInputRowsSha256 = bootstrapInputRowsSha256V2(normalizedRows, bootstrap.epsilon);
        if (!verifyWprBootstrapReceiptV2(bootstrap, expectedRootClusters,
          expectedInputRowsSha256, bootstrap.receiptSha256, expectedSeed)) return false;
        return verifyWprBootstrapReplayV2(normalizedRows, bootstrap);
      } catch (error) {
        return false;
      }
    }

    function validateFinalSplitManifestV2(splitManifest, observedFinalClusters, observedFinalRootHashes,
      expectedTrainingRootHashes, expectedModelSelectionClusters, expectedModelSelectionRootHashes,
      expectedCalibrationRootHashes, expectedCalibrationRootClusterPairs,
      expectedClassRosterContract, expectedArtifactHashes, expectedPopulationDomainContract) {
      if (!isRecord(splitManifest)) fail('V2 split manifest is required', 'WPR_V2_SPLIT_MANIFEST_MISSING');
      if (!Array.isArray(observedFinalClusters) || !observedFinalClusters.length
          || observedFinalClusters.some(value => typeof value !== 'string' || !value.trim())) {
        fail('V2 observed final-test clusters must be a nonempty list of IDs', 'WPR_V2_FINAL_TEST_CLUSTERS_INVALID');
      }
      const clusterNames = ['trainingClusters','modelSelectionClusters','calibrationClusters','finalTestClusters'];
      const clusterSets = {};
      for (const name of clusterNames) {
        const values = splitManifest[name];
        if (!Array.isArray(values) || !values.length || values.some(value => typeof value !== 'string' || !value.trim())
            || new Set(values).size !== values.length) {
          fail(`V2 split manifest ${name} must be a nonempty array of unique cluster IDs`, 'WPR_V2_SPLIT_MANIFEST_INVALID');
        }
        clusterSets[name] = new Set(values);
      }
      for (let i = 0; i < clusterNames.length; i++) for (let j = i + 1; j < clusterNames.length; j++) {
        for (const value of clusterSets[clusterNames[i]]) if (clusterSets[clusterNames[j]].has(value)) {
          fail(`V2 root-cluster leakage between ${clusterNames[i]} and ${clusterNames[j]}`, 'WPR_V2_SPLIT_LEAKAGE');
        }
      }
      const observedClusters = [...new Set(observedFinalClusters)].sort();
      if (observedClusters.length !== observedFinalClusters.length) {
        fail('V2 final-test rows contain duplicated cluster identities in the observed cluster list',
          'WPR_V2_FINAL_TEST_CLUSTERS_DUPLICATED');
      }
      if (!sameArray(observedClusters, [...clusterSets.finalTestClusters].sort())) {
        fail('V2 final-test manifest does not exactly match the observed holdout clusters', 'WPR_V2_FINAL_TEST_MANIFEST_MISMATCH');
      }
      const rootNames = ['trainingRootHashes','modelSelectionRootHashes','calibrationRootHashes','finalTestRootHashes'];
      const rootSets = {};
      for (const name of rootNames) {
        const values = splitManifest[name];
        const normalizedValues = normalizeV2Sha256List(values);
        if (!Array.isArray(values) || !values.length || values.some(value => !isV2Sha256(value))
            || new Set(normalizedValues).size !== values.length) {
          fail(`V2 split manifest ${name} must be a nonempty array of unique initial-state SHA-256 hashes (case-insensitive)`,
            'WPR_V2_SPLIT_ROOT_HASH_MANIFEST_INVALID');
        }
        rootSets[name] = new Set(normalizedValues);
      }
      for (let i = 0; i < rootNames.length; i++) for (let j = i + 1; j < rootNames.length; j++) {
        for (const value of rootSets[rootNames[i]]) if (rootSets[rootNames[j]].has(value)) {
          fail(`V2 initial-state root hash leakage between ${rootNames[i]} and ${rootNames[j]}`,
            'WPR_V2_SPLIT_ROOT_HASH_LEAKAGE');
        }
      }
      const expectedTraining = sortedUnique(normalizeV2Sha256List(expectedTrainingRootHashes || []));
      const expectedModelSelection = sortedUnique(normalizeV2Sha256List(expectedModelSelectionRootHashes || []));
      const expectedModelSelectionClusterIds = sortedUnique(expectedModelSelectionClusters || []);
      const expectedCalibration = sortedUnique(normalizeV2Sha256List(expectedCalibrationRootHashes || []));
      const splitCalibrationPairInventory = normalizeCalibrationRootClusterPairs(
        splitManifest.calibrationRootClusterPairs, 'V2 split manifest calibration inventory',
        'WPR_V2_SPLIT_ROOT_CLUSTER_MAPPING_MISMATCH'
      );
      const expectedCalibrationPairInventory = normalizeCalibrationRootClusterPairs(
        expectedCalibrationRootClusterPairs, 'expected calibration binding inventory',
        'WPR_V2_SPLIT_ROOT_CLUSTER_MAPPING_MISMATCH'
      );
      const observedFinal = sortedUnique(normalizeV2Sha256List(observedFinalRootHashes || []));
      if (!expectedTraining.length || !expectedModelSelection.length
          || !expectedModelSelectionClusterIds.length || !expectedCalibration.length || !observedFinal.length
          || !sameArray([...clusterSets.modelSelectionClusters].sort(), expectedModelSelectionClusterIds)
          || !sameArray([...rootSets.trainingRootHashes].sort(), expectedTraining)
          || !sameArray([...rootSets.modelSelectionRootHashes].sort(), expectedModelSelection)
          || !sameArray([...rootSets.calibrationRootHashes].sort(), expectedCalibration)
          || !sameArray([...rootSets.finalTestRootHashes].sort(), observedFinal)) {
        fail('V2 split root/cluster manifests do not reproduce the exact training, model-selection, calibration and final-test inputs',
          'WPR_V2_SPLIT_ROOT_HASH_MANIFEST_MISMATCH');
      }
      if (!sameArray(splitCalibrationPairInventory.rootHashes, expectedCalibration)
          || !sameArray(splitCalibrationPairInventory.rootHashes, expectedCalibrationPairInventory.rootHashes)
          || !sameArray(splitCalibrationPairInventory.clusters, [...clusterSets.calibrationClusters].sort())
          || !sameArray(splitCalibrationPairInventory.clusters, expectedCalibrationPairInventory.clusters)
          || canonicalSha(splitCalibrationPairInventory.pairs) !== canonicalSha(expectedCalibrationPairInventory.pairs)) {
        fail('V2 split manifest calibration root/cluster pairs do not reproduce the bound calibration partition',
          'WPR_V2_SPLIT_ROOT_CLUSTER_MAPPING_MISMATCH');
      }
      if (!Object.hasOwn(splitManifest, 'classRosterContract') || !expectedClassRosterContract) {
        fail('V2 final-test split manifest must carry the class/roster contract body explicitly',
          'WPR_V2_SPLIT_CLASS_ROSTER_CONTRACT_MISSING');
      }
      const normalizedClassRosterContract = validateClassRosterContractV2(splitManifest.classRosterContract);
      if (canonicalSha(normalizedClassRosterContract)
          !== canonicalSha(validateClassRosterContractV2(expectedClassRosterContract))) {
        fail('V2 final-test split manifest must bind the exact validated class/roster contract body',
          'WPR_V2_SPLIT_CLASS_ROSTER_CONTRACT_MISMATCH');
      }
      const normalizedArtifactHashes = normalizeV2ArtifactHashBundle(splitManifest.artifactHashes);
      const normalizedExpectedArtifactHashes = normalizeV2ArtifactHashBundle(expectedArtifactHashes);
      if (canonicalSha(normalizedArtifactHashes) !== canonicalSha(normalizedExpectedArtifactHashes)) {
        fail('V2 final-test split manifest must bind the complete per-cell Plan 06 identity bundle and calibration provenance',
          'WPR_V2_SPLIT_ARTIFACT_IDENTITIES_MISMATCH');
      }
      const normalizedPopulationDomainContract = validatePopulationDomain(splitManifest.populationDomainContract).contract;
      const normalizedExpectedPopulationDomainContract = validatePopulationDomain(expectedPopulationDomainContract).contract;
      if (canonicalSha(normalizedPopulationDomainContract) !== canonicalSha(normalizedExpectedPopulationDomainContract)) {
        fail('V2 final-test split manifest must bind the exact normalized controller-population contract body',
          'WPR_V2_SPLIT_POPULATION_CONTRACT_MISMATCH');
      }
      const core = {
        ...Object.fromEntries([
          ...clusterNames.map(name => [name, [...clusterSets[name]].sort()]),
          ...rootNames.map(name => [name, [...rootSets[name]].sort()])
        ]),
        calibrationRootClusterPairs: splitCalibrationPairInventory.pairs,
        artifactHashes: normalizedArtifactHashes,
        populationDomainContract: normalizedPopulationDomainContract,
        classRosterContract: normalizedClassRosterContract
      };
      const expectedSha = canonicalSha(core);
      if (splitManifest.sha256 !== expectedSha) fail('V2 split manifest SHA-256 mismatch', 'WPR_V2_SPLIT_MANIFEST_DIGEST_MISMATCH');
      return Object.freeze({ ...core, sha256: expectedSha });
    }
    function finalSplitManifestSha256V2(core) {
      if (!isRecord(core)) fail('V2 split manifest core must be an object', 'WPR_V2_SPLIT_MANIFEST_INVALID');
      const normalizedCore = { ...core };
      for (const name of ['trainingRootHashes','modelSelectionRootHashes','calibrationRootHashes','finalTestRootHashes']) {
        if (Object.hasOwn(normalizedCore, name)) normalizedCore[name] = normalizeV2Sha256List(normalizedCore[name]);
      }
      if (Object.hasOwn(normalizedCore, 'calibrationRootClusterPairs')) {
        normalizedCore.calibrationRootClusterPairs = normalizeCalibrationRootClusterPairs(
          normalizedCore.calibrationRootClusterPairs, 'V2 split manifest calibration inventory',
          'WPR_V2_SPLIT_ROOT_CLUSTER_MAPPING_MISMATCH'
        ).pairs;
      }
      if (Object.hasOwn(normalizedCore, 'artifactHashes')) {
        normalizedCore.artifactHashes = normalizeV2ArtifactHashBundle(normalizedCore.artifactHashes);
      }
      if (Object.hasOwn(normalizedCore, 'populationDomainContract')) {
        normalizedCore.populationDomainContract = validatePopulationDomain(normalizedCore.populationDomainContract).contract;
      }
      if (Object.hasOwn(normalizedCore, 'classRosterContract')) {
        normalizedCore.classRosterContract = validateClassRosterContractV2(normalizedCore.classRosterContract);
      }
      return canonicalSha(normalizedCore);
    }

    const V2_REQUIRED_CLASS_IDS = Object.freeze([
      'Archer','Assassin','Berserker','Cleric','Grand Mage','Hunter','Inquisitor',
      'Mage','Magic Knight','Paladin','Saint','Warrior'
    ]);
    const V2_PLAN_IDENTITY_HASHES = Object.freeze([
      'engine','policy','wpr','featureSchema','simulator','opponentPolicy',
      'populationContract','classRosterContract','configuration','dataManifest'
    ]);
    // Calibration is additional provenance, never a substitute for one of the
    // ten independent Plan 06 §7.1 artifact identities.
    const V2_REQUIRED_ARTIFACT_HASHES = Object.freeze([...V2_PLAN_IDENTITY_HASHES, 'calibration']);
    const V2_CLASS_ROSTER_CONTRACT_SCHEMA = 'veyra.wpr.v2.class_roster_contract.v1';
    const V2_CLASS_ROSTER_SCOPE = 'global_supported_class_universe';
    const V2_CLASS_ROSTER_PRODUCER = 'external_manifest_not_registered_in_repository';
    const V2_CLASS_ROSTER_COMPOSITION_STATUS = 'NOT_IMPLEMENTED';
    const V2_CLASS_ROSTER_SOURCE_AUTHENTICATION = 'unauthenticated_until_gate_d';

    function normalizeV2ArtifactHashBundle(input) {
      if (!isRecord(input) || !sameArray(Object.keys(input).sort(), V2_REQUIRED_ARTIFACT_HASHES.slice().sort())
          || V2_REQUIRED_ARTIFACT_HASHES.some(key => !isV2Sha256(input[key]))) {
        fail('V2 per-cell artifact bundle must bind all ten Plan 06 §7.1 identities plus separate calibration provenance',
          'WPR_V2_ARTIFACT_HASH_BUNDLE_INVALID');
      }
      return Object.freeze(Object.fromEntries(V2_REQUIRED_ARTIFACT_HASHES.map(key =>
        [key, input[key].toLowerCase()])));
    }

    function sameV2ArtifactHashBundle(input, expectedNormalized) {
      if (!isRecord(input) || !isRecord(expectedNormalized)
          || Object.keys(input).length !== V2_REQUIRED_ARTIFACT_HASHES.length
          || Object.keys(expectedNormalized).length !== V2_REQUIRED_ARTIFACT_HASHES.length) return false;
      return V2_REQUIRED_ARTIFACT_HASHES.every(key =>
        Object.hasOwn(input, key) && isV2Sha256(input[key])
        && input[key].toLowerCase() === expectedNormalized[key]);
    }

    function validateClassRosterContractV2(input) {
      const requiredKeys = ['schema','scope','producer','compositionStatus','sourceAuthentication',
        'supportedClassIds','rosterManifestSha256'].sort();
      if (!isRecord(input) || !sameArray(Object.keys(input).sort(), requiredKeys)
          || input.schema !== V2_CLASS_ROSTER_CONTRACT_SCHEMA
          || input.scope !== V2_CLASS_ROSTER_SCOPE
          || input.producer !== V2_CLASS_ROSTER_PRODUCER
          || input.compositionStatus !== V2_CLASS_ROSTER_COMPOSITION_STATUS
          || input.sourceAuthentication !== V2_CLASS_ROSTER_SOURCE_AUTHENTICATION
          || !sameArray(input.supportedClassIds, V2_REQUIRED_CLASS_IDS)
          || !isV2Sha256(input.rosterManifestSha256)) {
        fail('V2 class/roster identity is the global supported-class universe only; external manifest producer is unregistered and actual roster composition is NOT_IMPLEMENTED/unauthenticated',
          'WPR_V2_CLASS_ROSTER_CONTRACT_INVALID');
      }
      return Object.freeze({
        schema: V2_CLASS_ROSTER_CONTRACT_SCHEMA,
        scope: V2_CLASS_ROSTER_SCOPE,
        producer: V2_CLASS_ROSTER_PRODUCER,
        compositionStatus: V2_CLASS_ROSTER_COMPOSITION_STATUS,
        sourceAuthentication: V2_CLASS_ROSTER_SOURCE_AUTHENTICATION,
        supportedClassIds: Object.freeze(input.supportedClassIds.slice()),
        rosterManifestSha256: input.rosterManifestSha256.toLowerCase()
      });
    }

    function finalHoldoutRowSha256V2(row) {
      if (!isRecord(row)) fail('V2 final holdout row must be an object', 'WPR_V2_ROW_PROVENANCE_INVALID');
      const { rowSha256, ...core } = row;
      return canonicalSha(core);
    }

    const V2_MODEL_SELECTION_EVIDENCE_SCHEMA = 'veyra.wpr.v2.model_selection_evidence.v1';

    function modelSelectionEvidenceSha256V2(evidence) {
      if (!isRecord(evidence)) fail('V2 model-selection evidence must be an object', 'WPR_V2_MODEL_SELECTION_EVIDENCE_MISSING');
      const { receiptSha256, ...core } = evidence;
      return canonicalSha(core);
    }

    function validateWprModelSelectionEvidenceV2(evidence, {
      populationId, matchMode, frozenModel, artifactHashes, classRosterContract, populationDomainContract
    } = {}) {
      if (!isRecord(evidence) || evidence.schema !== V2_MODEL_SELECTION_EVIDENCE_SCHEMA) {
        fail('V2 WPR evaluation requires a content-addressed model-selection evidence receipt',
          'WPR_V2_MODEL_SELECTION_EVIDENCE_MISSING');
      }
      if (evidence.populationId !== populationId || evidence.matchMode !== matchMode
          || evidence.populationContractSha256 !== artifactHashes?.populationContract) {
        fail('V2 model-selection evidence is not bound to this population cell and population contract',
          'WPR_V2_MODEL_SELECTION_EVIDENCE_IDENTITY_MISMATCH');
      }
      const modelSelectionClassRoster = validateClassRosterContractV2(evidence.classRosterContract);
      if (!classRosterContract
          || canonicalSha(modelSelectionClassRoster) !== canonicalSha(validateClassRosterContractV2(classRosterContract))
          || evidence.classRosterContractSha256 !== artifactHashes?.classRosterContract
          || evidence.classRosterContractSha256 !== canonicalSha(modelSelectionClassRoster)) {
        fail('V2 model-selection evidence is not bound to the canonical class/roster contract body and digest',
          'WPR_V2_MODEL_SELECTION_CLASS_ROSTER_MISMATCH');
      }
      const selectionArtifactHashes = normalizeV2ArtifactHashBundle(evidence.artifactHashes);
      const expectedArtifactHashes = normalizeV2ArtifactHashBundle(artifactHashes);
      if (canonicalSha(selectionArtifactHashes) !== canonicalSha(expectedArtifactHashes)) {
        fail('V2 model-selection receipt must independently bind the full Plan 06 identity bundle and calibration provenance',
          'WPR_V2_MODEL_SELECTION_ARTIFACT_IDENTITIES_MISMATCH');
      }
      const selectionPopulationDomain = validatePopulationDomain(evidence.populationDomainContract);
      const expectedPopulationDomain = validatePopulationDomain(populationDomainContract);
      if (selectionPopulationDomain.sha256 !== expectedPopulationDomain.sha256
          || selectionPopulationDomain.sha256 !== artifactHashes?.populationContract) {
        fail('V2 model-selection receipt must independently bind the normalized controller-population contract',
          'WPR_V2_MODEL_SELECTION_POPULATION_CONTRACT_MISMATCH');
      }
      if (!Array.isArray(evidence.rootRows) || !evidence.rootRows.length) {
        fail('V2 model-selection evidence requires exact initial-state root rows',
          'WPR_V2_MODEL_SELECTION_ROOTS_MISSING');
      }
      const rootRowsByHash = new Map();
      const clusters = new Set();
      const rootHashes = new Set();
      for (const [index, row] of evidence.rootRows.entries()) {
        if (!isRecord(row) || typeof row.initialStateCluster !== 'string' || !row.initialStateCluster.trim()
            || !isV2Sha256(row.initialStateSha256)) {
          fail(`V2 model-selection root row ${index} requires a cluster ID and initial-state SHA-256`,
            'WPR_V2_MODEL_SELECTION_ROOT_ROW_INVALID');
        }
        const rootHash = row.initialStateSha256.toLowerCase();
        const priorCluster = rootRowsByHash.get(rootHash);
        if (priorCluster && priorCluster !== row.initialStateCluster) {
          fail('one model-selection initial-state hash was assigned to multiple root clusters',
            'WPR_V2_MODEL_SELECTION_ROOT_CLUSTER_IDENTITY_MISMATCH');
        }
        rootRowsByHash.set(rootHash, row.initialStateCluster);
        rootHashes.add(rootHash);
        clusters.add(row.initialStateCluster);
      }
      if (rootHashes.size !== evidence.rootRows.length) {
        fail('V2 model-selection root rows must contain each initial-state hash exactly once',
          'WPR_V2_MODEL_SELECTION_ROOT_ROW_DUPLICATED');
      }
      const expectedClusters = [...clusters].sort();
      const expectedRootHashes = [...rootHashes].sort();
      if (!sameArray(evidence.modelSelectionInitialStateClusters, expectedClusters)
          || !sameArray(normalizeV2Sha256List(evidence.modelSelectionInitialStateHashes), expectedRootHashes)
          || evidence.rootRowsSha256 !== canonicalSha(evidence.rootRows)) {
        fail('V2 model-selection root rows do not reproduce the receipt inventories and row digest',
          'WPR_V2_MODEL_SELECTION_ROOT_INVENTORY_MISMATCH');
      }
      const candidates = evidence.candidateModelSha256s;
      if (!Array.isArray(candidates) || !candidates.length
          || candidates.some(value => !isV2Sha256(value))
          || !sameArray(candidates, sortedUnique(candidates.map(value => value.toLowerCase())))) {
        fail('V2 model-selection candidate model hashes must be valid, unique and sorted',
          'WPR_V2_MODEL_SELECTION_CANDIDATES_INVALID');
      }
      if (!isV2Sha256(evidence.selectedModelSha256)
          || evidence.selectedModelSha256 !== frozenModel?.modelSha256
          || !candidates.includes(evidence.selectedModelSha256)) {
        fail('V2 model-selection receipt must select the exact frozen WPR model from its candidate set',
          'WPR_V2_MODEL_SELECTION_SELECTED_MODEL_INVALID');
      }
      if (typeof evidence.selectionRuleId !== 'string' || !evidence.selectionRuleId.trim()
          || !isV2Sha256(evidence.selectionResultSha256)) {
        fail('V2 model-selection receipt must bind its selection rule and result artifact SHA-256',
          'WPR_V2_MODEL_SELECTION_RESULT_INVALID');
      }
      if (evidence.receiptSha256 !== modelSelectionEvidenceSha256V2(evidence)) {
        fail('V2 model-selection evidence receipt digest does not match its contents',
          'WPR_V2_MODEL_SELECTION_RECEIPT_DIGEST_MISMATCH');
      }
      const receiptEvidence = Object.freeze({
        ...evidence,
        rootRows: Object.freeze(evidence.rootRows.map(row => Object.freeze({ ...row }))),
        modelSelectionInitialStateClusters: Object.freeze(expectedClusters),
        modelSelectionInitialStateHashes: Object.freeze(expectedRootHashes),
        candidateModelSha256s: Object.freeze(candidates.slice())
      });
      return Object.freeze({
        modelSelectionInitialStateClusters: Object.freeze(expectedClusters),
        modelSelectionInitialStateHashes: Object.freeze(expectedRootHashes),
        rootRowsSha256: evidence.rootRowsSha256,
        receiptSha256: evidence.receiptSha256,
        selectedModelSha256: evidence.selectedModelSha256,
        candidateModelSha256s: Object.freeze(candidates.slice()),
        receiptEvidence
      });
    }

    function buildWprModelSelectionSampleEvidenceV2(modelSelectionEvidence) {
      const receiptEvidence = isRecord(modelSelectionEvidence?.receiptEvidence)
        ? modelSelectionEvidence.receiptEvidence : modelSelectionEvidence;
      if (!isRecord(modelSelectionEvidence) || !isRecord(receiptEvidence)
          || !isV2Sha256(modelSelectionEvidence.receiptSha256)
          || !isV2Sha256(modelSelectionEvidence.rootRowsSha256)
          || receiptEvidence.receiptSha256 !== modelSelectionEvidence.receiptSha256
          || receiptEvidence.rootRowsSha256 !== modelSelectionEvidence.rootRowsSha256
          || receiptEvidence.receiptSha256 !== modelSelectionEvidenceSha256V2(receiptEvidence)) {
        fail('V2 WPR sample evidence requires the complete, digest-verified model-selection receipt and root-row digest',
          'WPR_V2_MODEL_SELECTION_EVIDENCE_MISSING');
      }
      return Object.freeze({
        modelSelectionReceiptSha256: modelSelectionEvidence.receiptSha256,
        modelSelectionRootRowsSha256: modelSelectionEvidence.rootRowsSha256,
        modelSelectionEvidence: receiptEvidence
      });
    }

    function validateWprCellEvidenceV2({ populationId, matchMode, rows, splitManifest, frozenModel,
      supportedClassIds = V2_REQUIRED_CLASS_IDS, artifactHashes, calibrationBinding, evaluationManifest,
      modelSelectionEvidence, nonBinaryOutcomeAudit, populationDomainContract, classRosterContract } = {}) {
      const requiredPopulationIds = new Set([
        'engine_vs_defense_ai','engine_plus_game_ai_teammates_vs_defense_ai','engine_vs_engine'
      ]);
      if (!requiredPopulationIds.has(populationId) || !['1v1','5v5'].includes(matchMode)) {
        fail('V2 WPR cell has an unsupported population or mode', 'WPR_V2_POPULATION_CELL_INVALID');
      }
      if (!sameArray(supportedClassIds, V2_REQUIRED_CLASS_IDS)) {
        fail('V2 WPR cell must declare the complete canonical 12-class supported roster in canonical order',
          'WPR_V2_CLASS_MATRIX_INCOMPLETE');
      }
      for (const key of V2_REQUIRED_ARTIFACT_HASHES) {
        if (!isRecord(artifactHashes) || !isV2Sha256(artifactHashes[key])) {
          fail(`V2 WPR artifact hash ${key} is missing or invalid`, 'WPR_V2_ARTIFACT_HASH_MISSING');
        }
      }
      const verifiedPopulationDomain = validatePopulationDomain(populationDomainContract);
      if (verifiedPopulationDomain.contract.populationId !== populationId
          || verifiedPopulationDomain.contract.matchMode !== matchMode
          || verifiedPopulationDomain.sha256 !== artifactHashes.populationContract) {
        fail('V2 population-domain contract does not reproduce the separate populationContract artifact identity',
          'WPR_V2_POPULATION_CONTRACT_IDENTITY_MISMATCH');
      }
      const normalizedClassRosterContract = validateClassRosterContractV2(classRosterContract);
      if (!sameArray(normalizedClassRosterContract.supportedClassIds, supportedClassIds)
          || canonicalSha(normalizedClassRosterContract) !== artifactHashes.classRosterContract) {
        fail('V2 class/roster contract does not reproduce its separate artifact identity or twelve-class roster',
          'WPR_V2_CLASS_ROSTER_IDENTITY_MISMATCH');
      }
      // This bundle is immutable for the cell. Normalize/hash it once; each
      // row still receives all identity comparisons and the same cell digest.
      const normalizedCellArtifactHashes = normalizeV2ArtifactHashBundle(artifactHashes);
      const cellArtifactIdentitySha256 = canonicalSha(normalizedCellArtifactHashes);
      if (!isRecord(frozenModel)) {
        fail('V2 frozen WPR model artifact is required for holdout prediction replay',
          'WPR_V2_FROZEN_MODEL_IDENTITY_MISMATCH');
      }
      Learning.validateWprModel(frozenModel);
      if (frozenModel.modelSha256 !== artifactHashes.wpr
          || !Array.isArray(frozenModel.featureNames)
          || Learning.digest(frozenModel.featureNames) !== artifactHashes.featureSchema) {
        fail('V2 frozen WPR model identity or feature schema hash does not match the cell artifact manifest',
          'WPR_V2_FROZEN_MODEL_IDENTITY_MISMATCH');
      }
      const modelSelection = validateWprModelSelectionEvidenceV2(modelSelectionEvidence, {
        populationId, matchMode, frozenModel, artifactHashes,
        classRosterContract: normalizedClassRosterContract,
        populationDomainContract: verifiedPopulationDomain.contract
      });
      const calibrationArtifact = calibrationBinding?.calibration;
      const modelTrainingClusters = sortedUnique(calibrationBinding?.modelTrainingInitialStateClusters || []);
      const modelTrainingHashes = normalizeV2Sha256List(calibrationBinding?.modelTrainingInitialStateHashes);
      const calibrationClusters = sortedUnique(calibrationBinding?.calibrationInitialStateClusters || []);
      const calibrationHashes = normalizeV2Sha256List(calibrationBinding?.calibrationInitialStateHashes || []);
      const calibrationPairInventory = normalizeCalibrationRootClusterPairs(
        calibrationBinding?.calibrationRootClusterPairs, 'V2 calibration binding',
        'WPR_V2_CALIBRATION_BINDING_MISMATCH'
      );
      const calibrationArtifactPairInventory = normalizeCalibrationRootClusterPairs(
        calibrationArtifact?.calibrationRootClusterPairs, 'V2 calibration artifact',
        'WPR_V2_CALIBRATION_BINDING_MISMATCH'
      );
      const calibrationSplitPairInventory = normalizeCalibrationRootClusterPairs(
        splitManifest?.calibrationRootClusterPairs, 'V2 split manifest calibration inventory',
        'WPR_V2_CALIBRATION_BINDING_MISMATCH'
      );
      const calibrationCore = {
        schema: CALIBRATION_BINDING_SCHEMA,
        modelSha256: calibrationBinding?.modelSha256,
        trainingRowsSha256: calibrationBinding?.trainingRowsSha256,
        featureNamesSha256: calibrationBinding?.featureNamesSha256,
        populationContractSha256: calibrationBinding?.populationContractSha256,
        modelTrainingInitialStateClusters: calibrationBinding?.modelTrainingInitialStateClusters,
        modelTrainingInitialStateHashes: calibrationBinding?.modelTrainingInitialStateHashes,
        calibrationRowsSha256: calibrationBinding?.calibrationRowsSha256,
        calibrationInitialStateClusters: calibrationBinding?.calibrationInitialStateClusters,
        calibrationInitialStateHashes: calibrationBinding?.calibrationInitialStateHashes,
        calibrationRootClusterPairs: calibrationBinding?.calibrationRootClusterPairs,
        calibrationSha256: calibrationBinding?.calibrationSha256,
        artifactHashes: calibrationBinding?.artifactHashes,
        populationDomainContract: calibrationBinding?.populationDomainContract,
        classRosterContract: calibrationBinding?.classRosterContract
      };
      if (!isRecord(calibrationBinding) || calibrationBinding.schema !== CALIBRATION_BINDING_SCHEMA
          || !isRecord(calibrationArtifact)
          || !isV2Sha256(calibrationBinding.trainingRowsSha256)
          || !isV2Sha256(calibrationBinding.featureNamesSha256)
          || !isV2Sha256(calibrationBinding.calibrationRowsSha256)
          || !Array.isArray(calibrationBinding.modelTrainingInitialStateClusters)
          || modelTrainingClusters.length !== calibrationBinding.modelTrainingInitialStateClusters.length
          || !Array.isArray(modelTrainingHashes) || !modelTrainingHashes.length
          || modelTrainingHashes.some(value => !isV2Sha256(value))
          || sortedUnique(modelTrainingHashes).length !== modelTrainingHashes.length
          || !Array.isArray(calibrationBinding.calibrationInitialStateClusters)
          || calibrationClusters.length < 10
          || !Array.isArray(calibrationHashes) || !calibrationHashes.length
          || sortedUnique(calibrationHashes).length !== calibrationHashes.length
          || calibrationHashes.some(value => !isV2Sha256(value))
          || calibrationHashes.some(value => modelTrainingHashes.includes(value))
          || !sameArray(calibrationHashes, sortedUnique(normalizeV2Sha256List(calibrationArtifact.calibrationInitialStateHashes || [])))
          || !sameArray(calibrationPairInventory.rootHashes, calibrationHashes)
          || !sameArray(calibrationPairInventory.clusters, calibrationClusters)
          || !sameArray(calibrationArtifactPairInventory.rootHashes, calibrationHashes)
          || !sameArray(calibrationArtifactPairInventory.clusters, calibrationClusters)
          || !sameArray(calibrationSplitPairInventory.rootHashes, calibrationHashes)
          || !sameArray(calibrationSplitPairInventory.clusters, calibrationClusters)
          || canonicalSha(calibrationPairInventory.pairs) !== canonicalSha(calibrationArtifactPairInventory.pairs)
          || canonicalSha(calibrationPairInventory.pairs) !== canonicalSha(calibrationSplitPairInventory.pairs)
          || calibrationClusters.length !== calibrationBinding.calibrationInitialStateClusters.length
          || calibrationClusters.some(cluster => modelTrainingClusters.includes(cluster))
          || !sameArray(modelTrainingClusters, sortedUnique(splitManifest?.trainingClusters || []))
          || !sameArray(calibrationClusters, sortedUnique(splitManifest?.calibrationClusters || []))
          || !sameArray(calibrationClusters, sortedUnique(calibrationArtifact.trainingClusters || []))
          || calibrationBinding.modelSha256 !== artifactHashes.wpr
          || calibrationBinding.featureNamesSha256 !== artifactHashes.featureSchema
          || calibrationBinding.populationContractSha256 !== artifactHashes.populationContract
          || canonicalSha(normalizeV2ArtifactHashBundle(calibrationBinding.artifactHashes))
             !== canonicalSha(normalizeV2ArtifactHashBundle(artifactHashes))
          || canonicalSha(validatePopulationDomain(calibrationBinding.populationDomainContract).contract)
             !== canonicalSha(verifiedPopulationDomain.contract)
          || canonicalSha(validateClassRosterContractV2(calibrationBinding.classRosterContract))
             !== canonicalSha(normalizedClassRosterContract)
          || calibrationBinding.calibrationRowsSha256 !== calibrationArtifact.calibrationRowsSha256
          || calibrationBinding.calibrationSha256 !== calibrationArtifact.calibrationSha256
          || calibrationBinding.calibrationSha256 !== artifactHashes.calibration
          || !Number.isInteger(calibrationArtifact.calibrationCount) || calibrationArtifact.calibrationCount < 20
          || canonicalSha(calibrationCore) !== calibrationBinding.bindingSha256) {
        fail('V2 cell calibration artifact, frozen WPR model and disjoint split manifest do not agree',
          'WPR_V2_CALIBRATION_BINDING_MISMATCH');
      }
      Pipeline.validateWprCalibrationArtifact(calibrationArtifact);
      if (!Array.isArray(rows) || !rows.length) fail('V2 final holdout rows are required', 'WPR_V2_ROWS_REQUIRED');
      const observationIds = new Set();
      const terminalOutcomeHashes = new Set();
      const clusterByRootHash = new Map();
      const validatedRows = validateV2WprRows(rows).map((row, index) => {
        const original = rows[index];
        if (typeof original.observationId !== 'string' || !original.observationId.trim()
            || observationIds.has(original.observationId)) {
          fail(`V2 final holdout row ${index} requires a unique immutable observationId`, 'WPR_V2_OBSERVATION_ID_INVALID');
        }
        observationIds.add(original.observationId);
        if (original.populationId !== populationId || original.matchMode !== matchMode) {
          fail(`V2 final holdout row ${index} is not bound to its declared population cell`, 'WPR_V2_ROW_POPULATION_MISMATCH');
        }
        if (Object.hasOwn(original, 'unclippedP')
            && (!Number.isFinite(original.unclippedP) || original.unclippedP !== original.p)) {
          fail(`V2 final holdout row ${index} has contradictory p and unclippedP values`,
            'WPR_V2_CALIBRATED_PROBABILITY_FIELDS_MISMATCH');
        }
        if (typeof original.classId !== 'string' || !supportedClassIds.includes(original.classId)
            || !Number.isFinite(original.rawP) || original.rawP < 0 || original.rawP > 1) {
          fail(`V2 WPR row ${index} requires a supported classId and raw probability in [0,1]`, 'WPR_V2_RAW_OR_CLASS_DATA_MISSING');
        }
        const forbiddenWeightFields = ['weight','sampleWeight','rowWeight','classWeight','importanceWeight'];
        if (forbiddenWeightFields.some(key => Object.hasOwn(original, key))) {
          fail(`V2 final holdout row ${index} contains a prohibited sample or class weight`,
            'WPR_V2_REWEIGHTED_ROW_FORBIDDEN');
        }
        if (!isV2Sha256(original.rootSha256) || !isV2Sha256(original.featureVectorSha256)
            || !isV2Sha256(original.terminalOutcomeSha256)) {
          fail(`V2 final holdout row ${index} must bind its root, feature vector and terminal outcome by SHA-256`,
            'WPR_V2_ROW_PROVENANCE_INVALID');
        }
        if (!isRecord(original.terminalOutcome) || original.terminalOutcome.decisive !== true
            || !['ally','enemy'].includes(original.terminalOutcome.result)
            || (original.terminalOutcome.result === 'ally' ? 1 : 0) !== row.y
            || Learning.digest(original.terminalOutcome) !== original.terminalOutcomeSha256) {
          fail(`V2 final holdout row ${index} terminal label does not reproduce from its decisive outcome record`,
            'WPR_V2_TERMINAL_OUTCOME_INVALID');
        }
        if (terminalOutcomeHashes.has(original.terminalOutcomeSha256)) {
          fail('V2 final holdout contains a duplicated terminal-outcome evidence hash', 'WPR_V2_DUPLICATE_TERMINAL_OUTCOME');
        }
        terminalOutcomeHashes.add(original.terminalOutcomeSha256);
        const normalizedRootSha256 = normalizeV2Sha256(original.rootSha256);
        const priorCluster = clusterByRootHash.get(normalizedRootSha256);
        if (priorCluster && priorCluster !== row.cluster) {
          fail('one initial-state root hash was represented by multiple independent clusters (case-insensitive)',
            'WPR_V2_ROOT_CLUSTER_IDENTITY_MISMATCH');
        }
        clusterByRootHash.set(normalizedRootSha256, row.cluster);
        if (!isRecord(original.artifactHashes)
            || V2_REQUIRED_ARTIFACT_HASHES.some(key => original.artifactHashes[key] !== artifactHashes[key])) {
          fail(`V2 final holdout row ${index} artifact hashes do not match the frozen cell artifacts`,
            'WPR_V2_ROW_ARTIFACT_MISMATCH');
        }
        let rowPopulationDomainValidation;
        try {
          rowPopulationDomainValidation = validatePopulationDomain(original.populationDomainContract);
        } catch {
          fail(`V2 final holdout row ${index} population-domain contract is missing or malformed`,
            'WPR_V2_ROW_POPULATION_CONTRACT_INVALID');
        }
        const rowPopulationDomainContract = rowPopulationDomainValidation.contract;
        if (rowPopulationDomainValidation.sha256 !== verifiedPopulationDomain.sha256
            || original.populationDomainContractSha256 !== verifiedPopulationDomain.sha256) {
          fail(`V2 final holdout row ${index} population-domain body/digest does not reproduce the cell identity`,
            'WPR_V2_ROW_POPULATION_CONTRACT_MISMATCH');
        }
        let rowClassRosterContract;
        try {
          rowClassRosterContract = validateClassRosterContractV2(original.classRosterContract);
        } catch {
          fail(`V2 final holdout row ${index} class/roster contract is missing or malformed`,
            'WPR_V2_ROW_CLASS_ROSTER_CONTRACT_INVALID');
        }
        const rowClassRosterSha256 = canonicalSha(rowClassRosterContract);
        if (rowClassRosterSha256 !== artifactHashes.classRosterContract
            || original.classRosterContractSha256 !== artifactHashes.classRosterContract) {
          fail(`V2 final holdout row ${index} class/roster contract does not reproduce the cell identity`,
            'WPR_V2_ROW_CLASS_ROSTER_CONTRACT_MISMATCH');
        }
        if (!isV2Sha256(original.rowSha256) || finalHoldoutRowSha256V2(original) !== original.rowSha256) {
          fail(`V2 final holdout row ${index} integrity digest is missing or mismatched`, 'WPR_V2_ROW_DIGEST_MISMATCH');
        }
        if (!isRecord(original.features) || Learning.digest(original.features) !== original.featureVectorSha256) {
          fail(`V2 final holdout row ${index} feature vector does not match its frozen feature digest`,
            'WPR_V2_FEATURE_VECTOR_DIGEST_MISMATCH');
        }
        const actualFeatureNames = Object.keys(original.features).sort();
        const requiredFeatureNames = frozenModel.featureNames.slice().sort();
        if (!sameArray(actualFeatureNames, requiredFeatureNames)) {
          fail(`V2 final holdout row ${index} feature keys do not match the frozen WPR feature schema`,
            'WPR_V2_FEATURE_SCHEMA_MISMATCH');
        }
        const modelRawProbability = Learning.predictWpr(frozenModel, original.features);
        if (!Number.isFinite(modelRawProbability) || modelRawProbability < 0 || modelRawProbability > 1
            || Math.abs(modelRawProbability - original.rawP) > 1e-12) {
          fail(`V2 final holdout row ${index} raw probability does not reproduce from the frozen WPR model`,
            'WPR_V2_RAW_PREDICTION_MISMATCH');
        }
        const expectedCalibratedProbability = applyCalibration(modelRawProbability, calibrationArtifact);
        const recordedCalibratedProbability = Object.hasOwn(original, 'unclippedP')
          ? original.unclippedP : original.p;
        if (!Number.isFinite(expectedCalibratedProbability)
            || Math.abs(expectedCalibratedProbability - recordedCalibratedProbability) > 1e-12) {
          fail(`V2 final holdout row ${index} calibrated probability does not reproduce from the bound calibrator`,
            'WPR_V2_CALIBRATED_PREDICTION_MISMATCH');
        }
        const { artifactHashes: ignoredArtifactHashes,
          populationDomainContract: ignoredPopulationDomainContract,
          classRosterContract: ignoredClassRosterContract, ...rowAudit } = row;
        return { ...rowAudit, observationId: original.observationId, populationId, matchMode,
          classId: original.classId, rawP: original.rawP,
          rawProbabilityWasClipped: original.rawP < 1e-6 || original.rawP > 1 - 1e-6,
          rootSha256: normalizedRootSha256, featureVectorSha256: original.featureVectorSha256,
          terminalOutcomeSha256: original.terminalOutcomeSha256,
          // Reuse the already normalized/frozen cell bundle by reference.
          // Each row still carries the complete ten-identity bundle plus
          // calibration provenance, without allocating 200,000 duplicate maps.
          artifactHashes,
          artifactIdentitySha256: cellArtifactIdentitySha256,
          rowPopulationContractSha256: original.populationDomainContractSha256,
          rowClassRosterContractSha256: original.classRosterContractSha256,
          rowSha256: original.rowSha256 };
      });
      const nonBinaryEvidence = summarizeNonBinaryOutcomeAuditV2(nonBinaryOutcomeAudit, {
        binaryRows: validatedRows, populationId, matchMode, artifactHashes,
        classRosterContract: normalizedClassRosterContract,
        populationDomainContract: verifiedPopulationDomain.contract
      });
      const binaryClusters = [...new Set(validatedRows.map(row => row.cluster))].sort();
      const binaryRootHashes = sortedUnique(normalizeV2Sha256List(validatedRows.map(row => row.rootSha256)));
      const clusters = [...new Set([
        ...binaryClusters,
        ...nonBinaryEvidence.audit.map(row => row.cluster)
      ])].sort();
      const finalRootHashes = sortedUnique([
        ...binaryRootHashes,
        ...nonBinaryEvidence.audit.map(row => row.rootSha256)
      ]);
      const split = validateFinalSplitManifestV2(
        splitManifest, clusters, finalRootHashes, modelTrainingHashes,
        modelSelection.modelSelectionInitialStateClusters, modelSelection.modelSelectionInitialStateHashes,
        calibrationHashes, calibrationPairInventory.pairs,
        normalizedClassRosterContract, artifactHashes, verifiedPopulationDomain.contract
      );
      const positives = validatedRows.reduce((sum, row) => sum + row.y, 0);
      const negatives = validatedRows.length - positives;
      if (validatedRows.length < V2_WPR_THRESHOLDS.minOutcomes
          || binaryClusters.length < V2_WPR_THRESHOLDS.minClusters
          || positives < V2_WPR_THRESHOLDS.minPositive || negatives < V2_WPR_THRESHOLDS.minNegative) {
        fail('V2 WPR cell misses the total outcome, root-cluster, or binary-class sample floor', 'WPR_V2_SAMPLE_FLOOR_NOT_MET');
      }
      const classEvidence = supportedClassIds.map(classId => {
        const classRows = validatedRows.filter(row => row.classId === classId);
        const classClusters = new Set(classRows.map(row => row.cluster));
        return { classId, outcomes: classRows.length, rootClusters: classClusters.size,
          pass: classRows.length >= V2_WPR_THRESHOLDS.minPerClassOutcomes
            && classClusters.size >= V2_WPR_THRESHOLDS.minPerClassClusters };
      });
      if (classEvidence.some(row => !row.pass)) fail('V2 WPR cell misses at least one per-class outcome or root-cluster floor', 'WPR_V2_CLASS_SAMPLE_FLOOR_NOT_MET');
      const requiredManifestFlags = {
        finalTestNaturalPrevalence: true,
        finalTestReweighted: false,
        calibrationTouchedFinalTest: false,
        postHocBinSelection: false,
        rawAndCalibratedMetricsBothRequired: true,
        bootstrapMissingClassMethod: 'reject_and_redraw_whole_root_clusters_until_both_classes',
        bootstrapSeedProtocol: V2_WPR_BOOTSTRAP_SEED_PROTOCOL
      };
      for (const [key, expected] of Object.entries(requiredManifestFlags)) {
        if (evaluationManifest?.[key] !== expected) fail(`V2 evaluation manifest flag ${key} must equal ${expected}`, 'WPR_V2_EVALUATION_MANIFEST_INVALID');
      }
      return Object.freeze({ populationId, matchMode, outcomeCount: validatedRows.length,
        positiveOutcomes: positives, negativeOutcomes: negatives, rootClusterCount: binaryClusters.length,
        holdoutRootClusterCount: clusters.length,
        finalTestRootClusters: Object.freeze(split.finalTestClusters.slice()),
        finalTestRootHashes: Object.freeze(split.finalTestRootHashes.slice()),
        finalTestRootInventorySha256: canonicalSha({
          finalTestRootClusters: split.finalTestClusters,
          finalTestRootHashes: split.finalTestRootHashes
        }),
        nonBinaryOutcomeAudit: nonBinaryEvidence.audit,
        nonBinaryOutcomeSummary: nonBinaryEvidence.summary,
        nonBinaryOutcomeAuditSha256: nonBinaryEvidence.auditSha256,
        populationDomainContract: verifiedPopulationDomain.contract,
        classRosterContract: normalizedClassRosterContract,
        classEvidence: Object.freeze(classEvidence), modelSelectionEvidence: modelSelection,
        calibrationBinding: Object.freeze({
          ...calibrationCore,
          modelTrainingInitialStateClusters: Object.freeze([...calibrationCore.modelTrainingInitialStateClusters]),
          modelTrainingInitialStateHashes: Object.freeze([...calibrationCore.modelTrainingInitialStateHashes]),
          calibrationInitialStateClusters: Object.freeze([...calibrationCore.calibrationInitialStateClusters]),
          calibrationInitialStateHashes: Object.freeze([...calibrationCore.calibrationInitialStateHashes]),
          bindingSha256: calibrationBinding.bindingSha256
        }),
        splitManifest: split,
        artifactHashes: Object.freeze({ ...artifactHashes }),
        calibrationBindingSha256: calibrationBinding.bindingSha256,
        evaluationManifest: Object.freeze({ ...requiredManifestFlags }), rows: validatedRows });
    }

    function evaluateWprCellV2(input, { bootstrapReplicates = V2_WPR_THRESHOLDS.bootstrapReplicates,
      bootstrapSeed, nonBinaryOutcomeAudit } = {}) {
      const resolvedNonBinaryAudit = nonBinaryOutcomeAudit === undefined
        ? input?.nonBinaryOutcomeAudit : nonBinaryOutcomeAudit;
      const evidence = validateWprCellEvidenceV2({
        ...input, nonBinaryOutcomeAudit: resolvedNonBinaryAudit
      });
      const expectedBootstrapSeed = v2BootstrapSeedForCell(evidence.populationId, evidence.matchMode);
      if (bootstrapSeed !== undefined && bootstrapSeed !== expectedBootstrapSeed) {
        fail('V2 final WPR bootstrap seed must match the preregistered cell-scoped seed protocol',
          'WPR_V2_BOOTSTRAP_SEED_NOT_PREREGISTERED');
      }
      const subgroupEvidence = evaluateWprSubgroupsV2({ predeclaredStrataIds: input.predeclaredStrataIds,
        subgroups: input.subgroups, subgroupManifest: input.subgroupManifest,
        finalHoldoutRows: evidence.rows, finalHoldoutSplitSha256: evidence.splitManifest.sha256 });
      if (!subgroupEvidence.qualified) fail('V2 WPR subgroup robustness requirements are not met', 'WPR_V2_SUBGROUP_QUALIFICATION_FAILED');
      if (bootstrapReplicates !== V2_WPR_THRESHOLDS.bootstrapReplicates) {
        fail('V2 final WPR evaluation requires exactly 20,000 cluster-bootstrap replicates', 'WPR_V2_BOOTSTRAP_COUNT_NOT_FINAL');
      }
      const calibratedMetrics = summarizeWprMetricsV2(evidence.rows);
      const rawMetrics = summarizeWprMetricsV2(evidence.rows.map(row => ({ y: row.y, p: row.rawP, cluster: row.cluster })));
      if (!calibratedMetrics.calibrationFitConverged || !rawMetrics.calibrationFitConverged) {
        fail('V2 raw or calibrated logistic calibration diagnostic did not converge', 'WPR_V2_CALIBRATION_DIAGNOSTIC_INCOMPLETE');
      }
      if (!Number.isFinite(calibratedMetrics.maxAbsCalibrationGapAnyPreregisteredBin)) {
        fail('V2 final holdout has no preregistered reliability bin with at least 1,000 outcomes', 'WPR_V2_CALIBRATION_GAP_BIN_UNAVAILABLE');
      }
      if (calibratedMetrics.adaptive20Binning?.effectiveBinCount !== 20
          || calibratedMetrics.adaptive50Binning?.effectiveBinCount !== 50) {
        fail('V2 final holdout must support all 20/50 adaptive equal-frequency bins without splitting equal predictions',
          'WPR_V2_ADAPTIVE_BIN_COUNT_INSUFFICIENT');
      }
      const bootstrap = clusterBootstrapWprV2(evidence.rows, {
        replicates: bootstrapReplicates, seed: expectedBootstrapSeed
      });
      const bootstrapComplete = bootstrap.replicatesRequested === V2_WPR_THRESHOLDS.bootstrapReplicates
        && bootstrap.validReplicates >= bootstrap.minimumValidReplicates
        && V2_WPR_METRIC_KEYS.every(key => bootstrap.intervals[key]
          && Number.isFinite(bootstrap.intervals[key].lower99) && Number.isFinite(bootstrap.intervals[key].upper99));
      if (!bootstrapComplete) fail('V2 WPR bootstrap did not produce all required finite confidence bounds', 'WPR_V2_BOOTSTRAP_INCOMPLETE');
      const predictionAudit = Object.freeze(evidence.rows.map(row => Object.freeze({
        observationId: row.observationId,
        classId: row.classId,
        y: row.y,
        cluster: row.cluster,
        rootSha256: row.rootSha256,
        terminalOutcomeSha256: row.terminalOutcomeSha256,
        artifactHashes: row.artifactHashes,
        artifactIdentitySha256: row.artifactIdentitySha256,
        rowPopulationContractSha256: row.rowPopulationContractSha256,
        rowClassRosterContractSha256: row.rowClassRosterContractSha256,
        rawUnclippedProbability: row.rawP,
        calibratedUnclippedProbability: row.unclippedP,
        calibratedEvaluatedProbability: row.p,
        rawProbabilityWasClipped: row.rawProbabilityWasClipped,
        calibratedProbabilityWasClipped: row.probabilityWasClipped,
        rowSha256: row.rowSha256
      })));
      const sampleEvidence = {
        status: 'valid', outcomeCount: evidence.outcomeCount,
        positiveOutcomes: evidence.positiveOutcomes, negativeOutcomes: evidence.negativeOutcomes,
        rootClusterCount: evidence.rootClusterCount,
        holdoutRootClusterCount: evidence.holdoutRootClusterCount,
        finalTestRootClusters: evidence.finalTestRootClusters,
        finalTestRootHashes: evidence.finalTestRootHashes,
        finalTestRootInventorySha256: evidence.finalTestRootInventorySha256,
        nonBinaryOutcomeAudit: evidence.nonBinaryOutcomeAudit,
        nonBinaryOutcomeSummary: evidence.nonBinaryOutcomeSummary,
        nonBinaryOutcomeAuditSha256: evidence.nonBinaryOutcomeAuditSha256,
        populationDomainContract: evidence.populationDomainContract,
        classRosterContract: evidence.classRosterContract,
        classEvidence: evidence.classEvidence,
        frozenModelSha256: evidence.artifactHashes.wpr,
        featureSchemaSha256: evidence.artifactHashes.featureSchema,
        splitManifestSha256: evidence.splitManifest.sha256,
        splitManifest: evidence.splitManifest,
        artifactHashes: evidence.artifactHashes,
        calibrationBindingSha256: evidence.calibrationBindingSha256,
        calibrationBinding: Object.freeze({
          ...evidence.calibrationBinding,
          calibration: structuredClone(calibrationArtifact)
        }),
        ...buildWprModelSelectionSampleEvidenceV2(evidence.modelSelectionEvidence),
        bootstrapSeed: expectedBootstrapSeed,
        observationIdsSha256: canonicalSha(evidence.rows.map(row => row.observationId)),
        rowDigestsSha256: canonicalSha(evidence.rows.map(row => row.rowSha256)),
        terminalOutcomeDigestsSha256: canonicalSha(evidence.rows.map(row => row.terminalOutcomeSha256)),
        rawMetricsSha256: canonicalSha(rawMetrics),
        calibratedMetricsSha256: canonicalSha(calibratedMetrics),
        bootstrapReceiptSha256: bootstrap.receiptSha256,
        predictionAuditSha256: canonicalSha(predictionAudit),
        classEvidenceSha256: canonicalSha(evidence.classEvidence)
      };
      sampleEvidence.metricEvidenceBindingSha256 =
        metricEvidenceBindingSha256V2(evidence.populationId, evidence.matchMode, sampleEvidence);
      return Object.freeze({ schema: 'veyra.wpr.v2.cell_evaluation.v1', populationId: evidence.populationId,
        matchMode: evidence.matchMode, sampleEvidence: Object.freeze(sampleEvidence),
        rawMetrics, calibratedMetrics, metrics: calibratedMetrics, bootstrap, subgroupEvidence, predictionAudit,
        splitManifest: evidence.splitManifest,
        calibrationBinding: evidence.calibrationBinding,
        nonBinaryOutcomeAudit: evidence.nonBinaryOutcomeAudit,
        nonBinaryOutcomeSummary: evidence.nonBinaryOutcomeSummary,
        nonBinaryOutcomeAuditSha256: evidence.nonBinaryOutcomeAuditSha256,
        qualification: Object.freeze({ sourceAuthenticated: false, liveMatchQualified: false,
          wprQualified: false, finalEngineQualified: false, productionSubmissionQualified: false }) });
    }

    function subgroupManifestSha256V2(core) {
      if (!isRecord(core)) fail('V2 subgroup manifest core must be an object', 'WPR_V2_SUBGROUP_MANIFEST_INVALID');
      return canonicalSha(core);
    }

    function evaluateWprSubgroupsV2({ predeclaredStrataIds, subgroups, subgroupManifest,
      finalHoldoutRows, finalHoldoutSplitSha256 } = {}) {
      if (!Array.isArray(predeclaredStrataIds) || !predeclaredStrataIds.length
          || predeclaredStrataIds.some(id => typeof id !== 'string' || !id.trim())
          || new Set(predeclaredStrataIds).size !== predeclaredStrataIds.length) {
        fail('V2 subgroup IDs must be predeclared, nonempty and unique', 'WPR_V2_SUBGROUP_IDS_INVALID');
      }
      if (!Array.isArray(subgroups) || subgroups.length !== predeclaredStrataIds.length) {
        fail('V2 subgroup results must cover every predeclared stratum exactly once', 'WPR_V2_SUBGROUP_COVERAGE_INCOMPLETE');
      }
      if (!Array.isArray(finalHoldoutRows) || !finalHoldoutRows.length) {
        fail('V2 subgroup evaluation requires the exact final-holdout row set', 'WPR_V2_SUBGROUP_HOLDOUT_ROWS_MISSING');
      }
      const finalRowsById = new Map();
      for (const row of finalHoldoutRows) {
        if (typeof row.observationId !== 'string' || !row.observationId.trim()
            || finalRowsById.has(row.observationId)) {
          fail('V2 final-holdout rows need unique observation IDs before subgroup evaluation', 'WPR_V2_OBSERVATION_ID_INVALID');
        }
        finalRowsById.set(row.observationId, row);
      }
      const ids = subgroups.map(group => group?.stratumId);
      if (new Set(ids).size !== ids.length || ids.some(id => !predeclaredStrataIds.includes(id))) {
        fail('V2 subgroup results contain duplicates or post-hoc strata', 'WPR_V2_SUBGROUP_COVERAGE_INVALID');
      }
      const allowedDimensions = new Set(['classId','rosterSize','aliveCount','controllerCounts','supportedState']);
      const definitions = subgroupManifest?.strataDefinitions;
      if (!Array.isArray(definitions) || definitions.length !== predeclaredStrataIds.length) {
        fail('V2 subgroup manifest must freeze an equality definition for every predeclared stratum',
          'WPR_V2_SUBGROUP_DEFINITIONS_MISSING');
      }
      const definitionsById = new Map();
      for (const definition of definitions) {
        if (!isRecord(definition) || typeof definition.stratumId !== 'string'
            || !predeclaredStrataIds.includes(definition.stratumId) || definitionsById.has(definition.stratumId)
            || !isRecord(definition.equals) || Object.keys(definition.equals).length !== 1) {
          fail('V2 subgroup definition must have a unique predeclared ID and nonempty equals filter',
            'WPR_V2_SUBGROUP_DEFINITION_INVALID');
        }
        for (const [dimension, value] of Object.entries(definition.equals)) {
          if (!allowedDimensions.has(dimension) || value === undefined || value === null) {
            fail(`V2 subgroup definition ${definition.stratumId} has an unsupported or empty dimension ${dimension}`,
              'WPR_V2_SUBGROUP_DIMENSION_INVALID');
          }
        }
        if (Object.hasOwn(definition.equals, 'classId')
            && (typeof definition.equals.classId !== 'string' || !V2_REQUIRED_CLASS_IDS.includes(definition.equals.classId))) {
          fail('V2 subgroup classId filter must be one of the twelve supported classes',
            'WPR_V2_SUBGROUP_DIMENSION_INVALID');
        }
        if (Object.hasOwn(definition.equals, 'rosterSize')
            && (!Number.isSafeInteger(definition.equals.rosterSize) || definition.equals.rosterSize < 1)) {
          fail('V2 subgroup rosterSize filter must be a positive integer (including one-player 1v1 rosters)',
            'WPR_V2_SUBGROUP_DIMENSION_INVALID');
        }
        if (Object.hasOwn(definition.equals, 'supportedState')
            && !(typeof definition.equals.supportedState === 'string' || isRecord(definition.equals.supportedState))) {
          fail('V2 subgroup supportedState filter must be a string or a structured state value',
            'WPR_V2_SUBGROUP_DIMENSION_INVALID');
        }
        definitionsById.set(definition.stratumId, Object.freeze({
          stratumId: definition.stratumId,
          equals: Object.freeze({ ...definition.equals })
        }));
      }

      // Derive the required strata from the values actually present in the
      // final holdout. The caller cannot omit an inconvenient class, roster,
      // alive-count, controller-composition or supported-state slice by
      // declaring a shorter pre-fit manifest.
      const requiredFilterDigests = new Set();
      const dimensions = ['classId','rosterSize','aliveCount','controllerCounts','supportedState'];
      const validCountTree = (value, depth = 0) => {
        if (Number.isSafeInteger(value) && value >= 0) return depth > 0;
        if (!isRecord(value) || depth > 3 || Object.keys(value).length === 0) return false;
        return Object.values(value).every(child => validCountTree(child, depth + 1));
      };
      for (const row of finalHoldoutRows) {
        if (!isRecord(row.subgroupDimensions)
            || dimensions.some(dimension => !Object.hasOwn(row.subgroupDimensions, dimension))
            || row.subgroupDimensions.classId !== row.classId
            || !V2_REQUIRED_CLASS_IDS.includes(row.classId)) {
          fail('V2 final-holdout row must bind all five required class/roster/alive/controller/state dimensions',
            'WPR_V2_SUBGROUP_DIMENSION_MISSING');
        }
        for (const [dimension, value] of Object.entries(row.subgroupDimensions)) {
          if (!allowedDimensions.has(dimension) || value === undefined || value === null) {
            fail(`V2 final-holdout row has unsupported or empty subgroup dimension ${dimension}`,
              'WPR_V2_SUBGROUP_DIMENSION_INVALID');
          }
          if (dimension === 'rosterSize' && (!Number.isSafeInteger(value) || value < 1)) {
            fail('V2 final-holdout rosterSize must be a positive integer',
              'WPR_V2_SUBGROUP_DIMENSION_INVALID');
          }
          if ((dimension === 'aliveCount' || dimension === 'controllerCounts') && !validCountTree(value)) {
            fail(`V2 final-holdout ${dimension} must be a nonempty structured tree of nonnegative integer counts`,
              'WPR_V2_SUBGROUP_DIMENSION_INVALID');
          }
          if (dimension === 'supportedState' && !(typeof value === 'string' || isRecord(value))) {
            fail('V2 final-holdout supportedState must be a string or structured state value',
              'WPR_V2_SUBGROUP_DIMENSION_INVALID');
          }
        }
      }
      for (const dimension of dimensions) {
        const present = finalHoldoutRows.map(row => Object.hasOwn(row.subgroupDimensions, dimension));
        if (present.some(value => !value)) {
          fail(`V2 final holdout has incomplete subgroup dimension ${dimension} coverage`,
            'WPR_V2_SUBGROUP_DIMENSION_MISSINGNESS');
        }
        const uniqueValues = new Map();
        for (const row of finalHoldoutRows) {
          const value = row.subgroupDimensions[dimension];
          uniqueValues.set(canonicalSha(value), value);
        }
        for (const [valueSha, value] of uniqueValues) {
          const filter = { [dimension]: value };
          const filterSha = canonicalSha(filter);
          requiredFilterDigests.add(filterSha);
          if (![...definitionsById.values()].some(definition => canonicalSha(definition.equals) === filterSha)) {
            fail(`V2 subgroup manifest omitted observed ${dimension} stratum ${valueSha}`,
              'WPR_V2_SUBGROUP_COVERAGE_INCOMPLETE');
          }
        }
      }
      if (definitionsById.size !== requiredFilterDigests.size
          || [...definitionsById.values()].some(definition => !requiredFilterDigests.has(canonicalSha(definition.equals)))) {
        fail('V2 subgroup manifest contains duplicate, post-hoc or non-observed stratum filters',
          'WPR_V2_SUBGROUP_COVERAGE_INVALID');
      }
      const sortedIds = [...predeclaredStrataIds].sort();
      if (!sameArray([...definitionsById.keys()].sort(), sortedIds)) {
        fail('V2 subgroup manifest definitions do not cover the exact predeclared strata set',
          'WPR_V2_SUBGROUP_COVERAGE_INCOMPLETE');
      }
      const sortedDefinitions = sortedIds.map(id => definitionsById.get(id));
      const core = { predeclaredStrataIds: sortedIds, strataDefinitions: sortedDefinitions,
        finalHoldoutSplitSha256,
        predeclaredBeforeFinalHoldout: true, allApplicableStrataEnumerated: true, noPostHocMerging: true };
      if (!isV2Sha256(finalHoldoutSplitSha256) || subgroupManifest?.predeclaredBeforeFinalHoldout !== true
          || subgroupManifest?.allApplicableStrataEnumerated !== true || subgroupManifest?.noPostHocMerging !== true
          || subgroupManifest?.sha256 !== canonicalSha(core)) {
        fail('V2 subgroup manifest is not bound to the predeclared equality filters and final holdout split',
          'WPR_V2_SUBGROUP_MANIFEST_DIGEST_MISMATCH');
      }
      const results = subgroups.map(group => {
        if (!Array.isArray(group.rows) || !group.rows.length) fail(`V2 subgroup ${group.stratumId} has no rows`, 'WPR_V2_SUBGROUP_ROWS_MISSING');
        const rowIds = group.rows.map(row => row?.observationId);
        if (rowIds.some(id => typeof id !== 'string' || !id.trim()) || new Set(rowIds).size !== rowIds.length) {
          fail(`V2 subgroup ${group.stratumId} requires unique immutable observation IDs`, 'WPR_V2_SUBGROUP_ROW_ID_INVALID');
        }
        const definition = definitionsById.get(group.stratumId);
        for (const row of group.rows) {
          const holdoutRow = finalRowsById.get(row.observationId);
          if (!holdoutRow || !isV2Sha256(row.rowSha256) || row.rowSha256 !== holdoutRow.rowSha256
              || row.y !== holdoutRow.y || row.cluster !== holdoutRow.cluster
              || row.p !== holdoutRow.unclippedP || row.rawP !== holdoutRow.rawP
              || row.classId !== holdoutRow.classId) {
            fail(`V2 subgroup ${group.stratumId} contains a row outside or altered from the final holdout`,
              'WPR_V2_SUBGROUP_HOLDOUT_MISMATCH');
          }
          if (!isRecord(row.subgroupDimensions) || row.subgroupDimensions.classId !== row.classId
              || Object.entries(definition.equals).some(([dimension, expected]) =>
                !Object.hasOwn(row.subgroupDimensions, dimension)
                  || canonicalSha(row.subgroupDimensions[dimension]) !== canonicalSha(expected))) {
            fail(`V2 subgroup ${group.stratumId} row does not match its predeclared dimension filter`,
              'WPR_V2_SUBGROUP_STRATUM_MEMBERSHIP_MISMATCH');
          }
        }
        // Exact membership is required, not merely subset validity. Otherwise a
        // caller could omit difficult final-holdout observations from a stratum
        // while retaining an apparently eligible subgroup sample. Run this after
        // per-row checks so a wrong-stratum row keeps its more specific error.
        const expectedObservationIds = finalHoldoutRows
          .filter(row => Object.entries(definition.equals).every(([dimension, expected]) =>
            canonicalSha(row.subgroupDimensions?.[dimension]) === canonicalSha(expected)))
          .map(row => row.observationId).sort();
        if (!sameArray(rowIds.slice().sort(), expectedObservationIds)) {
          fail(`V2 subgroup ${group.stratumId} does not contain the exact final-holdout membership for its predeclared filter`,
            'WPR_V2_SUBGROUP_HOLDOUT_COVERAGE_MISMATCH');
        }
        const rows = validateV2WprRows(group.rows);
        const rootClusters = new Set(rows.map(row => row.cluster)).size;
        const positives = rows.reduce((sum, row) => sum + row.y, 0);
        const negatives = rows.length - positives;
        const prevalence = rows.length ? positives / rows.length : null;
        const eligible = rows.length >= 5000 && rootClusters >= 500;
        const rawRows = rows.map((row,index) => ({
          y: row.y, p: group.rows[index].rawP, cluster: row.cluster
        }));
        const describe = sourceRows => {
          const fixed20 = summarizeRows(sourceRows, 20);
          const fixed50 = summarizeRows(sourceRows, 50);
          const adaptive20 = summarizeAdaptiveTieSafeBinsV2(sourceRows, 20);
          const adaptive50 = summarizeAdaptiveTieSafeBinsV2(sourceRows, 50);
          const logLossBaseline = prevalence > 0 && prevalence < 1
            ? -(prevalence * Math.log(prevalence) + (1 - prevalence) * Math.log(1 - prevalence)) : null;
          return Object.freeze({
            count: sourceRows.length, positives, negatives, prevalence,
            eceFixed20: fixed20.ece, eceFixed50: fixed50.ece,
            eceAdaptive20: adaptive20.ece, eceAdaptive50: adaptive50.ece,
            brier: fixed50.brier, brierBaseline: fixed50.prevalenceBaselineBrier,
            brierSkillScore: fixed50.brierSkillScore,
            logLoss: fixed50.logLoss, logLossBaseline,
            logLossSkillScore: logLossBaseline > 0 ? 1 - fixed50.logLoss / logLossBaseline : null,
            rocAuc: fixed50.auc,
            averagePrecision: fixed50.averagePrecision,
            averagePrecisionSkill: prevalence < 1 && Number.isFinite(fixed50.averagePrecision)
              ? (fixed50.averagePrecision - prevalence) / (1 - prevalence) : null,
            calibrationSlope: Number.isFinite(fixed50.calibrationSlope) ? fixed50.calibrationSlope : null,
            calibrationIntercept: Number.isFinite(fixed50.calibrationIntercept) ? fixed50.calibrationIntercept : null,
            absCalibrationIntercept: Number.isFinite(fixed50.calibrationIntercept)
              ? Math.abs(fixed50.calibrationIntercept) : null,
            calibrationFitConverged: fixed50.calibrationFitConverged === true,
            fixed20Reliability: fixed20.reliabilityBins,
            fixed50Reliability: fixed50.reliabilityBins,
            adaptive20Reliability: adaptive20.reliabilityBins,
            adaptive50Reliability: adaptive50.reliabilityBins,
            adaptive20Binning: adaptive20.binning,
            adaptive50Binning: adaptive50.binning,
            qualificationStatus: 'descriptive_only'
          });
        };
        if (!eligible) {
          let metrics, rawMetrics;
          try {
            metrics = describe(rows);
            rawMetrics = describe(rawRows);
          } catch (error) {
            metrics = Object.freeze({ count: rows.length, positives, negatives, prevalence,
              descriptiveMetricsUnavailable: true, reason: error?.code || error?.message || 'metric error' });
            rawMetrics = Object.freeze({ ...metrics });
          }
          const missingness = Object.freeze(Object.fromEntries(dimensions.map(dimension => [dimension, Object.freeze({
            available: rows.filter((row,index) => Object.hasOwn(group.rows[index].subgroupDimensions || {}, dimension)).length,
            missing: rows.filter((row,index) => !Object.hasOwn(group.rows[index].subgroupDimensions || {}, dimension)).length,
            missingRate: rows.length ? rows.filter((row,index) =>
              !Object.hasOwn(group.rows[index].subgroupDimensions || {}, dimension)).length / rows.length : null
          })])));
          return Object.freeze({ stratumId: group.stratumId, status: 'descriptive_only',
            eligible: false, qualified: null, outcomeCount: rows.length, rootClusterCount: rootClusters,
            positives, negatives, prevalence, missingness, metrics, rawMetrics, bootstrap: null,
            reason: 'stratum is below the 5,000-outcome or 500-root-cluster qualification floor' });
        }
        const metrics = summarizeWprMetricsV2(rows);
        const rawMetrics = summarizeWprMetricsV2(rawRows);
        const aucApplicable = positives >= 500 && negatives >= 500;
        const bootstrap = clusterBootstrapWprV2(rows, { replicates: V2_WPR_THRESHOLDS.bootstrapReplicates,
          seed: `veyra-locked05-wpr-v2-subgroup-${group.stratumId}` });
        const bootstrapComplete = bootstrap.validReplicates >= bootstrap.minimumValidReplicates
          && ['eceFixed20','brierSkillScore','logLossSkillScore','calibrationSlope'].every(key =>
            bootstrap.intervals[key] && Number.isFinite(bootstrap.intervals[key].lower99)
              && Number.isFinite(bootstrap.intervals[key].upper99));
        const pointPass = metrics.calibrationFitConverged && rawMetrics.calibrationFitConverged
          && metrics.eceFixed20 <= 0.010
          && metrics.brierSkillScore >= 0.85
          && metrics.logLossSkillScore >= 0.80
          && (!aucApplicable || metrics.rocAuc >= 0.970)
          && Number.isFinite(metrics.calibrationSlope)
          && metrics.calibrationSlope >= 0.90 && metrics.calibrationSlope <= 1.10;
        const confidencePass = bootstrapComplete;
        const missingness = Object.freeze(Object.fromEntries(dimensions.map(dimension => [dimension, Object.freeze({
          available: rows.filter((row,index) => Object.hasOwn(group.rows[index].subgroupDimensions || {}, dimension)).length,
          missing: rows.filter((row,index) => !Object.hasOwn(group.rows[index].subgroupDimensions || {}, dimension)).length,
          missingRate: rows.length ? rows.filter((row,index) =>
            !Object.hasOwn(group.rows[index].subgroupDimensions || {}, dimension)).length / rows.length : null
        })])));
        return Object.freeze({ stratumId: group.stratumId, status: pointPass && confidencePass ? 'qualified' : 'failed',
          eligible: true, qualified: pointPass && confidencePass, pointPass, confidencePass, bootstrapComplete,
          outcomeCount: rows.length, rootClusterCount: rootClusters, positives, negatives,
          prevalence: metrics.prevalence, missingness, aucApplicable, metrics, rawMetrics, bootstrap });
      });
      const eligibleGroups = results.filter(group => group.eligible);
      return Object.freeze({ schema: 'veyra.wpr.v2.subgroup_evaluation.v1', status: 'complete',
        qualified: eligibleGroups.length > 0 && eligibleGroups.every(group => group.qualified === true),
        predeclaredStrataIds: Object.freeze(sortedIds),
        strataDefinitions: Object.freeze(sortedDefinitions),
        eligibleStrataCount: eligibleGroups.length,
        descriptiveOnlyStrataCount: results.length - eligibleGroups.length,
        finalHoldoutSplitSha256, manifestSha256: subgroupManifest.sha256, strata: Object.freeze(results) });
    }

    function empiricalTailP(samples, point, threshold, direction) {
      if (!Array.isArray(samples) || samples.length < 200 || !Number.isFinite(point) || !Number.isFinite(threshold)) return 1;
      const errorLimit = threshold - point;
      let count = 0;
      for (const value of samples) {
        const error = value - point;
        if (direction === 'upper' ? error >= errorLimit : error <= errorLimit) count++;
      }
      return (count + 1) / (samples.length + 1);
    }

    function holmAdjustedPValuesV2(tests) {
      const sorted = tests.slice().sort((a,b) => a.pValue - b.pValue || a.id.localeCompare(b.id));
      const adjusted = new Map();
      let running = 0;
      for (let index = 0; index < sorted.length; index++) {
        const value = Math.min(1, (sorted.length - index) * sorted[index].pValue);
        running = Math.max(running, value);
        adjusted.set(sorted[index].id, running);
      }
      return adjusted;
    }

    function verifyWprBootstrapReceiptV2(bootstrap, expectedIndependentRootClusters,
      expectedInputRowsSha256, expectedReceiptSha256, expectedSeed) {
      const requiredReplicates = V2_WPR_THRESHOLDS.bootstrapReplicates;
      // Validate container shapes before canonical hashing. A malformed receipt
      // is an ordinary invalid-evidence result, never an exception escaping the
      // matrix qualification boundary.
      if (!isRecord(bootstrap) || !isRecord(bootstrap.samples) || !isRecord(bootstrap.intervals)
          || !isV2Sha256(expectedInputRowsSha256) || !isV2Sha256(expectedReceiptSha256)) {
        return false;
      }
      let computedReceiptSha256;
      try {
        computedReceiptSha256 = bootstrapReceiptSha256V2(bootstrap);
      } catch (error) {
        return false;
      }
      if (bootstrap.receiptSha256 !== computedReceiptSha256
          || bootstrap.receiptSha256 !== expectedReceiptSha256
          || bootstrap.seed !== expectedSeed
          || bootstrap.computation !== 'exact_integer_whole_root_multiplicity_score_groups_v1'
          || bootstrap.schema !== V2_WPR_BOOTSTRAP_RECEIPT_SCHEMA
          || bootstrap.rngSchema !== V2_WPR_BOOTSTRAP_RNG_SCHEMA
          || !Number.isFinite(bootstrap.epsilon) || bootstrap.epsilon <= 0
          || bootstrap.epsilon > V2_WPR_THRESHOLDS.epsilonMax
          || bootstrap.inputRowsSha256 !== expectedInputRowsSha256
          || bootstrap.method !== 'conditional_whole_root_cluster_bootstrap_until_both_classes_v2'
          || bootstrap.missingClassMethod !== 'reject_and_redraw_whole_root_clusters_until_both_classes'
          || typeof bootstrap.seed !== 'string' || !bootstrap.seed.trim()
          || bootstrap.replicatesRequested !== requiredReplicates
          || bootstrap.validReplicates !== requiredReplicates
          || bootstrap.minimumValidReplicates !== requiredReplicates
          || !Number.isSafeInteger(bootstrap.attemptedReplicates)
          || bootstrap.attemptedReplicates < requiredReplicates
          || bootstrap.attemptedReplicates > requiredReplicates * 1000
          || !Number.isSafeInteger(bootstrap.classDeficientReplicates)
          || bootstrap.classDeficientReplicates !== bootstrap.attemptedReplicates - requiredReplicates
          || bootstrap.invalidReplicates !== 0
          || bootstrap.independentRootClusters !== expectedIndependentRootClusters
          || bootstrap.oneSidedConfidenceLevel !== 0.99
          || !Number.isFinite(bootstrap.validReplicateRate)
          || Math.abs(bootstrap.validReplicateRate - requiredReplicates / bootstrap.attemptedReplicates) > 1e-12) {
        return false;
      }
      for (const key of V2_WPR_METRIC_KEYS) {
        const samples = bootstrap.samples?.[key];
        const interval = bootstrap.intervals?.[key];
        if (!Array.isArray(samples) || samples.length !== requiredReplicates
            || !samples.every(Number.isFinite)
            || !isRecord(interval) || interval.validReplicates !== requiredReplicates
            || !Number.isFinite(interval.lower99) || !Number.isFinite(interval.upper99)) {
          return false;
        }
        const expectedLower = percentile(samples, 0.01);
        const expectedUpper = percentile(samples, 0.99);
        if (Math.abs(interval.lower99 - expectedLower) > 1e-12
            || Math.abs(interval.upper99 - expectedUpper) > 1e-12) {
          return false;
        }
      }
      return true;
    }

    function metricEvidenceBindingSha256V2(populationId, matchMode, sampleEvidence) {
      return canonicalSha({
        schema: 'veyra.wpr.v2.matrix_cell_evidence_binding.v1',
        populationId, matchMode,
        artifactHashes: sampleEvidence?.artifactHashes,
        populationDomainContract: sampleEvidence?.populationDomainContract,
        classRosterContract: sampleEvidence?.classRosterContract,
        outcomeCount: sampleEvidence?.outcomeCount,
        positiveOutcomes: sampleEvidence?.positiveOutcomes,
        negativeOutcomes: sampleEvidence?.negativeOutcomes,
        rootClusterCount: sampleEvidence?.rootClusterCount,
        observationIdsSha256: sampleEvidence?.observationIdsSha256,
        rowDigestsSha256: sampleEvidence?.rowDigestsSha256,
        terminalOutcomeDigestsSha256: sampleEvidence?.terminalOutcomeDigestsSha256,
        holdoutRootClusterCount: sampleEvidence?.holdoutRootClusterCount,
        finalTestRootClusters: sampleEvidence?.finalTestRootClusters,
        finalTestRootHashes: sampleEvidence?.finalTestRootHashes,
        finalTestRootInventorySha256: sampleEvidence?.finalTestRootInventorySha256,
        nonBinaryOutcomeSummary: sampleEvidence?.nonBinaryOutcomeSummary,
        nonBinaryOutcomeAuditSha256: sampleEvidence?.nonBinaryOutcomeAuditSha256,
        nonBinaryOutcomeAudit: sampleEvidence?.nonBinaryOutcomeAudit,
        splitManifestSha256: sampleEvidence?.splitManifestSha256,
        splitManifest: sampleEvidence?.splitManifest,
        calibrationBindingSha256: sampleEvidence?.calibrationBindingSha256,
        calibrationBinding: sampleEvidence?.calibrationBinding,
        modelSelectionReceiptSha256: sampleEvidence?.modelSelectionReceiptSha256,
        modelSelectionRootRowsSha256: sampleEvidence?.modelSelectionRootRowsSha256,
        modelSelectionEvidence: sampleEvidence?.modelSelectionEvidence,
        bootstrapSeed: sampleEvidence?.bootstrapSeed,
        classEvidenceSha256: sampleEvidence?.classEvidenceSha256,
        predictionAuditSha256: sampleEvidence?.predictionAuditSha256,
        rawMetricsSha256: sampleEvidence?.rawMetricsSha256,
        calibratedMetricsSha256: sampleEvidence?.calibratedMetricsSha256,
        bootstrapReceiptSha256: sampleEvidence?.bootstrapReceiptSha256
      });
    }

    function verifyWprMatrixCellEvidenceV2(cell) {
      const sample = cell?.sampleEvidence;
      const audit = cell?.predictionAudit;
      const rawMetrics = cell?.rawMetrics;
      const calibratedMetrics = cell?.calibratedMetrics;
      const invalidArtifactHashKeys = V2_REQUIRED_ARTIFACT_HASHES
        .filter(key => !isV2Sha256(sample?.artifactHashes?.[key]));
      let populationDomainContract;
      let classRosterContract;
      let expectedRowArtifactHashes;
      let expectedRowArtifactIdentitySha256;
      try {
        populationDomainContract = validatePopulationDomain(sample?.populationDomainContract);
        classRosterContract = validateClassRosterContractV2(sample?.classRosterContract);
      } catch {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'population_contract_or_class_roster_body_invalid' };
      }
      const expectedClassRosterSha256 = canonicalSha(classRosterContract);
      if (populationDomainContract.contract.populationId !== cell?.populationId
          || populationDomainContract.contract.matchMode !== cell?.matchMode
          || populationDomainContract.sha256 !== sample?.artifactHashes?.populationContract
          || expectedClassRosterSha256 !== sample?.artifactHashes?.classRosterContract) {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'population_or_roster_identity_hash_mismatch' };
      }
      const supportedClassIds = classRosterContract.supportedClassIds;
      if (!isRecord(sample) || sample.status !== 'valid'
          || !isRecord(sample.splitManifest)
          || !isRecord(sample.calibrationBinding)
          || !isV2Sha256(sample.bootstrapReceiptSha256)
          || !isV2Sha256(sample.modelSelectionReceiptSha256)
          || !isV2Sha256(sample.modelSelectionRootRowsSha256)
          || !Array.isArray(cell.nonBinaryOutcomeAudit)
          || !Array.isArray(sample.nonBinaryOutcomeAudit)
          || !isRecord(sample.nonBinaryOutcomeSummary)
          || !isV2Sha256(sample.nonBinaryOutcomeAuditSha256)
          || !isRecord(sample.modelSelectionEvidence)
          || sample.modelSelectionEvidence.receiptSha256 !== sample.modelSelectionReceiptSha256
          || sample.modelSelectionEvidence.rootRowsSha256 !== sample.modelSelectionRootRowsSha256
          || invalidArtifactHashKeys.length > 0
          || sample.frozenModelSha256 !== sample.artifactHashes?.wpr
          || sample.featureSchemaSha256 !== sample.artifactHashes?.featureSchema
          || sample.bootstrapSeed !== v2BootstrapSeedForCell(cell.populationId, cell.matchMode)
          || !Array.isArray(audit) || audit.length !== sample.outcomeCount || !isRecord(rawMetrics)
          || !isRecord(calibratedMetrics) || !isRecord(cell.metrics)
          || canonicalSha(cell.metrics) !== canonicalSha(calibratedMetrics)
          || canonicalSha(rawMetrics) !== sample.rawMetricsSha256
          || canonicalSha(calibratedMetrics) !== sample.calibratedMetricsSha256
          || canonicalSha(audit) !== sample.predictionAuditSha256
          || canonicalSha(sample.classEvidence) !== sample.classEvidenceSha256
          || metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sample)
            !== sample.metricEvidenceBindingSha256) {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'cell_sample_evidence_shape_digest_or_metric_binding_invalid' };
      }

      try {
        const verifiedModelSelection = validateWprModelSelectionEvidenceV2(sample.modelSelectionEvidence, {
          populationId: cell.populationId,
          matchMode: cell.matchMode,
          frozenModel: { modelSha256: sample.artifactHashes.wpr },
          artifactHashes: sample.artifactHashes,
          classRosterContract: sample.classRosterContract,
          populationDomainContract: sample.populationDomainContract
        });
        if (verifiedModelSelection.receiptSha256 !== sample.modelSelectionReceiptSha256
            || verifiedModelSelection.rootRowsSha256 !== sample.modelSelectionRootRowsSha256) {
          return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'model_selection_receipt_identity_mismatch' };
        }
      } catch {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'model_selection_receipt_validation_failed' };
      }

      const completeSummary = summary => V2_WPR_METRIC_KEYS.every(key => Number.isFinite(summary[key]))
        && Number.isFinite(summary.count) && Number.isFinite(summary.positives)
        && Number.isFinite(summary.negatives) && Number.isFinite(summary.prevalence)
        && Number.isFinite(summary.calibrationIntercept)
        && summary.calibrationFitConverged === true
        && isRecord(summary.probabilityAudit)
        && Number.isFinite(summary.probabilityAudit.epsilon)
        && summary.probabilityAudit.epsilon > 0
        && summary.probabilityAudit.epsilon <= V2_WPR_THRESHOLDS.epsilonMax
        && summary.probabilityAudit.unclippedPredictionCount === sample.outcomeCount
        && Number.isSafeInteger(summary.probabilityAudit.clippedPredictionCount)
        && summary.probabilityAudit.clippedPredictionCount >= 0
        && summary.probabilityAudit.clippedPredictionCount <= sample.outcomeCount;
      let rawCalibratedMetricsBindingPass = completeSummary(rawMetrics)
        && completeSummary(calibratedMetrics)
        && Number.isFinite(calibratedMetrics.maxAbsCalibrationGapAnyPreregisteredBin)
        && Number.isFinite(rawMetrics.maxAbsCalibrationGapAnyPreregisteredBin)
        && rawMetrics.count === sample.outcomeCount
        && calibratedMetrics.count === sample.outcomeCount
        && rawMetrics.positives === sample.positiveOutcomes
        && calibratedMetrics.positives === sample.positiveOutcomes
        && rawMetrics.negatives === sample.negativeOutcomes
        && calibratedMetrics.negatives === sample.negativeOutcomes
        && Math.abs(rawMetrics.prevalence - calibratedMetrics.prevalence) <= 1e-12
        && rawMetrics.probabilityAudit.epsilon === calibratedMetrics.probabilityAudit.epsilon;
      if (rawCalibratedMetricsBindingPass) {
        try {
          const epsilon = rawMetrics.probabilityAudit.epsilon;
          const reproducedRawMetrics = summarizeWprMetricsV2(audit.map(row => ({
            y: row.y, p: row.rawUnclippedProbability, cluster: row.cluster
          })), { epsilon });
          const reproducedCalibratedMetrics = summarizeWprMetricsV2(audit.map(row => ({
            y: row.y,
            p: row.calibratedEvaluatedProbability,
            unclippedP: row.calibratedUnclippedProbability,
            probabilityWasClipped: row.calibratedProbabilityWasClipped,
            cluster: row.cluster
          })), { epsilon });
          rawCalibratedMetricsBindingPass = canonicalSha(reproducedRawMetrics) === canonicalSha(rawMetrics)
            && canonicalSha(reproducedCalibratedMetrics) === canonicalSha(calibratedMetrics);
        } catch (error) {
          rawCalibratedMetricsBindingPass = false;
        }
      }

      let nonBinaryEvidence;
      try {
        nonBinaryEvidence = summarizeNonBinaryOutcomeAuditV2(cell.nonBinaryOutcomeAudit, {
          binaryRows: audit,
          populationId: cell.populationId,
          matchMode: cell.matchMode,
          artifactHashes: sample.artifactHashes,
          classRosterContract: sample.classRosterContract,
          populationDomainContract: sample.populationDomainContract
        });
      } catch {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'nonbinary_outcome_audit_validation_failed' };
      }
      if (nonBinaryEvidence.auditSha256 !== sample.nonBinaryOutcomeAuditSha256
          || canonicalSha(nonBinaryEvidence.summary) !== canonicalSha(sample.nonBinaryOutcomeSummary)
          || canonicalSha(nonBinaryEvidence.audit) !== canonicalSha(cell.nonBinaryOutcomeAudit)
          || canonicalSha(nonBinaryEvidence.audit) !== canonicalSha(sample.nonBinaryOutcomeAudit)
          || canonicalSha(nonBinaryEvidence.summary) !== canonicalSha(cell.nonBinaryOutcomeSummary)
          || cell.nonBinaryOutcomeAuditSha256 !== nonBinaryEvidence.auditSha256) {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'nonbinary_audit_body_or_digest_mismatch' };
      }
      const binaryObservationIds = new Set(audit.map(row => row.observationId));
      if (nonBinaryEvidence.audit.some(row => binaryObservationIds.has(row.observationId))) {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'binary_and_nonbinary_observation_ids_overlap' };
      }
      const completeHoldoutClusters = [...new Set([
        ...audit.map(row => row.cluster),
        ...nonBinaryEvidence.audit.map(row => row.cluster)
      ])].sort();
      const completeHoldoutRootHashes = sortedUnique(normalizeV2Sha256List([
        ...audit.map(row => row.rootSha256),
        ...nonBinaryEvidence.audit.map(row => row.rootSha256)
      ]));
      // Independently replay the nested split, model-selection and calibration
      // receipts at the six-cell boundary. A caller cannot replace a nested
      // identity and merely recompute the outer metricEvidenceBinding digest.
      try {
        const calibration = sample.calibrationBinding;
        const selection = validateWprModelSelectionEvidenceV2(sample.modelSelectionEvidence, {
          populationId: cell.populationId,
          matchMode: cell.matchMode,
          frozenModel: { modelSha256: sample.artifactHashes.wpr },
          artifactHashes: sample.artifactHashes,
          classRosterContract: classRosterContract,
          populationDomainContract: populationDomainContract.contract
        });
        const calibrationArtifact = calibration.calibration;
        const calibrationArtifactHashes = normalizeV2ArtifactHashBundle(calibration.artifactHashes);
        const calibrationPopulationDomain = validatePopulationDomain(calibration.populationDomainContract);
        const calibrationClassRoster = validateClassRosterContractV2(calibration.classRosterContract);
        const calibrationCore = {
          schema: calibration.schema,
          modelSha256: calibration.modelSha256,
          trainingRowsSha256: calibration.trainingRowsSha256,
          featureNamesSha256: calibration.featureNamesSha256,
          populationContractSha256: calibration.populationContractSha256,
          modelTrainingInitialStateClusters: calibration.modelTrainingInitialStateClusters,
          modelTrainingInitialStateHashes: calibration.modelTrainingInitialStateHashes,
          calibrationRowsSha256: calibration.calibrationRowsSha256,
          calibrationInitialStateClusters: calibration.calibrationInitialStateClusters,
          calibrationInitialStateHashes: calibration.calibrationInitialStateHashes,
          calibrationSha256: calibration.calibrationSha256,
          artifactHashes: calibrationArtifactHashes,
          populationDomainContract: calibrationPopulationDomain.contract,
          classRosterContract: calibrationClassRoster
        };
        if (canonicalSha(calibrationCore) !== calibration.bindingSha256
            || calibration.bindingSha256 !== sample.calibrationBindingSha256
            || calibration.modelSha256 !== sample.artifactHashes.wpr
            || calibration.featureNamesSha256 !== sample.artifactHashes.featureSchema
            || calibration.populationContractSha256 !== sample.artifactHashes.populationContract
            || canonicalSha(calibrationArtifactHashes) !== canonicalSha(sample.artifactHashes)
            || calibrationPopulationDomain.sha256 !== populationDomainContract.sha256
            || canonicalSha(calibrationClassRoster) !== canonicalSha(classRosterContract)) {
          return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'calibration_receipt_identity_mismatch' };
        }
        Pipeline.validateWprCalibrationArtifact(calibrationArtifact);
        const replayedSplit = validateFinalSplitManifestV2(
          sample.splitManifest,
          completeHoldoutClusters,
          completeHoldoutRootHashes,
          calibration.modelTrainingInitialStateHashes,
          selection.modelSelectionInitialStateClusters,
          selection.modelSelectionInitialStateHashes,
          calibration.calibrationInitialStateHashes,
          calibration.calibrationRootClusterPairs,
          classRosterContract,
          sample.artifactHashes,
          populationDomainContract.contract
        );
        if (replayedSplit.sha256 !== sample.splitManifestSha256
            || canonicalSha(replayedSplit) !== canonicalSha(sample.splitManifest)) {
          return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'split_manifest_replay_mismatch' };
        }
        expectedRowArtifactHashes = normalizeV2ArtifactHashBundle(sample.artifactHashes);
        expectedRowArtifactIdentitySha256 = canonicalSha(expectedRowArtifactHashes);
        if (audit.some(row => !sameV2ArtifactHashBundle(row.artifactHashes, expectedRowArtifactHashes)
            || row.artifactIdentitySha256 !== expectedRowArtifactIdentitySha256
            || row.rowPopulationContractSha256 !== populationDomainContract.sha256
            || row.rowClassRosterContractSha256 !== expectedClassRosterSha256)) {
          return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'prediction_audit_row_identity_mismatch' };
        }
      } catch {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'nested_receipt_replay_exception' };
      }
      if (!Array.isArray(sample.finalTestRootClusters)
          || sample.finalTestRootClusters.some(value => typeof value !== 'string' || !value.trim())
          || !Array.isArray(sample.finalTestRootHashes)
          || sample.finalTestRootHashes.some(value => !isV2Sha256(value))
          || !isV2Sha256(sample.finalTestRootInventorySha256)
          || completeHoldoutClusters.length !== sample.holdoutRootClusterCount
          || sample.holdoutRootClusterCount < sample.rootClusterCount
          || !sameArray(sample.finalTestRootClusters, completeHoldoutClusters)
          || !sameArray(normalizeV2Sha256List(sample.finalTestRootHashes), completeHoldoutRootHashes)
          || sample.finalTestRootInventorySha256 !== canonicalSha({
            finalTestRootClusters: completeHoldoutClusters,
            finalTestRootHashes: completeHoldoutRootHashes
          })) {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass: false, failureReason: 'final_test_root_inventory_mismatch' };
      }

      // The cell evaluation result carries the exact split manifest that the
      // cell validator checked. Re-run that validation at the six-cell matrix
      // boundary against the binary+non-binary observation union. A root
      // inventory digest by itself can be re-signed with the same receipt; it
      // is not a substitute for the split's exact final-test membership lists.
      try {
        if (!isRecord(cell.splitManifest)
            || !isV2Sha256(cell.splitManifest.sha256)
            || cell.splitManifest.sha256 !== sample.splitManifestSha256) {
          fail('Matrix cell must carry the exact validated final-test split manifest',
            'WPR_V2_MATRIX_SPLIT_MANIFEST_MISSING');
        }
        const calibrationBinding = cell.calibrationBinding;
        if (!isRecord(calibrationBinding) || !isV2Sha256(calibrationBinding.bindingSha256)) {
          fail('Matrix cell must carry the exact calibration/split partition binding',
            'WPR_V2_MATRIX_CALIBRATION_BINDING_MISSING');
        }
        const { bindingSha256, calibration: ignoredCalibrationArtifact, ...calibrationCore } = calibrationBinding;
        if (canonicalSha(calibrationCore) !== bindingSha256
            || bindingSha256 !== sample.calibrationBindingSha256
            || calibrationCore.modelSha256 !== sample.artifactHashes.wpr
            || calibrationCore.featureNamesSha256 !== sample.artifactHashes.featureSchema
            || calibrationCore.populationContractSha256 !== sample.artifactHashes.populationContract
            || calibrationCore.calibrationSha256 !== sample.artifactHashes.calibration
            || !sameArray(sortedUnique(calibrationCore.modelTrainingInitialStateClusters || []),
              cell.splitManifest.trainingClusters)
            || !sameArray(sortedUnique(normalizeV2Sha256List(calibrationCore.modelTrainingInitialStateHashes || [])),
              normalizeV2Sha256List(cell.splitManifest.trainingRootHashes))
            || !sameArray(sortedUnique(calibrationCore.calibrationInitialStateClusters || []),
              cell.splitManifest.calibrationClusters)
            || !sameArray(sortedUnique(normalizeV2Sha256List(calibrationCore.calibrationInitialStateHashes || [])),
              normalizeV2Sha256List(cell.splitManifest.calibrationRootHashes))
            || canonicalSha(normalizeCalibrationRootClusterPairs(
              calibrationCore.calibrationRootClusterPairs, 'matrix calibration binding'
            ).pairs) !== canonicalSha(normalizeCalibrationRootClusterPairs(
              cell.splitManifest.calibrationRootClusterPairs, 'matrix split calibration inventory',
              'WPR_V2_MATRIX_CALIBRATION_BINDING_MISMATCH'
            ).pairs)) {
          fail('Matrix calibration binding does not reproduce the frozen training/calibration split partitions',
            'WPR_V2_MATRIX_CALIBRATION_BINDING_MISMATCH');
        }
        const verifiedSplit = validateFinalSplitManifestV2(
          cell.splitManifest,
          completeHoldoutClusters,
          completeHoldoutRootHashes,
          calibrationCore.modelTrainingInitialStateHashes,
          sample.modelSelectionEvidence.modelSelectionInitialStateClusters,
          sample.modelSelectionEvidence.modelSelectionInitialStateHashes,
          calibrationCore.calibrationInitialStateHashes,
          calibrationCore.calibrationRootClusterPairs,
          classRosterContract,
          sample.artifactHashes,
          populationDomainContract.contract
        );
        if (verifiedSplit.sha256 !== sample.splitManifestSha256
            || !sameArray(verifiedSplit.finalTestClusters, completeHoldoutClusters)
            || !sameArray(normalizeV2Sha256List(verifiedSplit.finalTestRootHashes), completeHoldoutRootHashes)) {
          fail('Matrix cell binary/non-binary outcome union does not reproduce its frozen final-test split',
            'WPR_V2_MATRIX_SPLIT_MANIFEST_MISMATCH');
        }
      } catch (error) {
        return {
          valid: false,
          classEvidencePass: false,
          rawCalibratedMetricsBindingPass: false,
          failureReason: String(error?.code || error?.message || 'unclassified_matrix_evidence_failure')
        };
      }

      const classCounts = new Map(supportedClassIds.map(classId => [classId, {
        outcomes: 0, clusters: new Set()
      }]));
      const observationIds = new Set();
      const rowDigests = [];
      const terminalDigests = [];
      const allClusters = new Set();
      const rootToCluster = new Map();
      let positives = 0;
      let negatives = 0;
      let auditValid = true;
      for (const row of audit) {
        if (!isRecord(row) || typeof row.observationId !== 'string' || !row.observationId.trim()
            || observationIds.has(row.observationId) || !classCounts.has(row.classId)
            || ![0,1].includes(row.y) || typeof row.cluster !== 'string' || !row.cluster.trim()
            || !isV2Sha256(row.rootSha256) || !isV2Sha256(row.rowSha256)
            || !isV2Sha256(row.terminalOutcomeSha256)
            || !sameV2ArtifactHashBundle(row.artifactHashes, expectedRowArtifactHashes)
            || row.artifactIdentitySha256 !== expectedRowArtifactIdentitySha256
            || row.rowPopulationContractSha256 !== populationDomainContract.sha256
            || row.rowClassRosterContractSha256 !== expectedClassRosterSha256
            || !Number.isFinite(row.rawUnclippedProbability) || row.rawUnclippedProbability < 0
            || row.rawUnclippedProbability > 1
            || !Number.isFinite(row.calibratedUnclippedProbability) || row.calibratedUnclippedProbability < 0
            || row.calibratedUnclippedProbability > 1
            || !Number.isFinite(row.calibratedEvaluatedProbability)
            || row.calibratedEvaluatedProbability < 0 || row.calibratedEvaluatedProbability > 1) {
          auditValid = false;
          break;
        }
        const epsilon = rawMetrics.probabilityAudit?.epsilon;
        const expectedCalibrated = Math.min(1 - epsilon, Math.max(epsilon, row.calibratedUnclippedProbability));
        const rawWasClipped = row.rawUnclippedProbability < epsilon
          || row.rawUnclippedProbability > 1 - epsilon;
        const calibratedWasClipped = row.calibratedUnclippedProbability < epsilon
          || row.calibratedUnclippedProbability > 1 - epsilon;
        if (!Number.isFinite(epsilon)
            || Math.abs(expectedCalibrated - row.calibratedEvaluatedProbability) > 1e-12
            || row.rawProbabilityWasClipped !== rawWasClipped
            || row.calibratedProbabilityWasClipped !== calibratedWasClipped) {
          auditValid = false;
          break;
        }
        observationIds.add(row.observationId);
        rowDigests.push(row.rowSha256);
        terminalDigests.push(row.terminalOutcomeSha256);
        allClusters.add(row.cluster);
        const normalizedAuditRootSha256 = normalizeV2Sha256(row.rootSha256);
        const priorCluster = rootToCluster.get(normalizedAuditRootSha256);
        if (priorCluster && priorCluster !== row.cluster) {
          auditValid = false;
          break;
        }
        rootToCluster.set(normalizedAuditRootSha256, row.cluster);
        const classCount = classCounts.get(row.classId);
        classCount.outcomes++;
        classCount.clusters.add(row.cluster);
        if (row.y === 1) positives++;
        else negatives++;
      }
      if (!auditValid || observationIds.size !== sample.outcomeCount
          || positives !== sample.positiveOutcomes || negatives !== sample.negativeOutcomes
          || allClusters.size !== sample.rootClusterCount
          || canonicalSha(audit.map(row => row.observationId)) !== sample.observationIdsSha256
          || canonicalSha(rowDigests) !== sample.rowDigestsSha256
          || canonicalSha(terminalDigests) !== sample.terminalOutcomeDigestsSha256) {
        return { valid: false, classEvidencePass: false, rawCalibratedMetricsBindingPass };
      }

      const expectedClassEvidence = supportedClassIds.map(classId => {
        const value = classCounts.get(classId);
        return {
          classId,
          outcomes: value.outcomes,
          rootClusters: value.clusters.size,
          pass: value.outcomes >= V2_WPR_THRESHOLDS.minPerClassOutcomes
            && value.clusters.size >= V2_WPR_THRESHOLDS.minPerClassClusters
        };
      });
      const actualClassEvidence = Array.isArray(sample.classEvidence)
        ? sample.classEvidence.slice().sort((a,b) => String(a?.classId).localeCompare(String(b?.classId)))
        : [];
      const sortedExpectedClassEvidence = expectedClassEvidence.slice()
        .sort((a,b) => a.classId.localeCompare(b.classId));
      const classEvidencePass = actualClassEvidence.length === V2_REQUIRED_CLASS_IDS.length
        && canonicalSha(actualClassEvidence) === canonicalSha(sortedExpectedClassEvidence)
        && expectedClassEvidence.every(row => row.pass === true)
        && expectedClassEvidence.reduce((sum,row) => sum + row.outcomes, 0) === sample.outcomeCount;

      return {
        valid: rawCalibratedMetricsBindingPass && classEvidencePass,
        classEvidencePass,
        rawCalibratedMetricsBindingPass,
        nonBinaryOutcomeSummary: nonBinaryEvidence.summary
      };
    }

    function qualifyWprMatrixV2(cellResults) {
      const requiredCells = new Set([
        'engine_vs_defense_ai:1v1','engine_vs_defense_ai:5v5',
        'engine_plus_game_ai_teammates_vs_defense_ai:1v1','engine_plus_game_ai_teammates_vs_defense_ai:5v5',
        'engine_vs_engine:1v1','engine_vs_engine:5v5'
      ]);
      if (!Array.isArray(cellResults) || cellResults.length !== 6) {
        return Object.freeze({ schema: 'veyra.wpr.v2.matrix_qualification.v1', status: 'not_qualified', qualified: false, reason: 'exactly six population cells are required' });
      }
      const ids = cellResults.map(row => `${row.populationId}:${row.matchMode}`);
      if (new Set(ids).size !== 6 || ids.some(id => !requiredCells.has(id))) {
        return Object.freeze({ schema: 'veyra.wpr.v2.matrix_qualification.v1', status: 'not_qualified', qualified: false, reason: 'population matrix is incomplete or duplicated' });
      }
      const tests = [];
      const sampleEvidenceByCell = new Map();
      const bootstrapReceiptByCell = new Map();
      const matrixEvidenceByCell = new Map();
      const sharedArtifactKeys = ['engine','policy','featureSchema','simulator','classRosterContract'];
      const firstArtifacts = cellResults[0]?.sampleEvidence?.artifactHashes;
      const populationContractHashes = cellResults.map(cell => cell.sampleEvidence?.artifactHashes?.populationContract);
      if (!isRecord(firstArtifacts) || sharedArtifactKeys.some(key => !isV2Sha256(firstArtifacts[key]))
          || new Set(populationContractHashes).size !== 6
          || cellResults.some(cell => !isRecord(cell.sampleEvidence?.artifactHashes)
            || sharedArtifactKeys.some(key => cell.sampleEvidence.artifactHashes[key] !== firstArtifacts[key]))) {
        return Object.freeze({ schema: 'veyra.wpr.v2.matrix_qualification.v1', status: 'not_qualified',
          qualified: false, reason: 'shared Engine, policy, feature-schema or simulator artifact identity differs across WPR cells' });
      }
      const pointLimits = V2_WPR_THRESHOLDS.point;
      const confidenceLimits = V2_WPR_THRESHOLDS.confidence;
      const add = (cell, key, direction, pointThreshold, confidenceThreshold, suffix = '') => {
        const id = `${cell.populationId}:${cell.matchMode}:${key}${suffix}`;
        const metrics = cell.calibratedMetrics;
        const samples = cell.bootstrap?.samples?.[key];
        const interval = cell.bootstrap?.intervals?.[key];
        const bootstrapReceiptValid = bootstrapReceiptByCell.get(cell.populationId + ':' + cell.matchMode) === true;
        const enoughBootstrap = bootstrapReceiptValid
          && Array.isArray(samples) && samples.length === V2_WPR_THRESHOLDS.bootstrapReplicates
          && cell.bootstrap?.validReplicates === V2_WPR_THRESHOLDS.bootstrapReplicates;
        if (!metrics || !Number.isFinite(metrics[key]) || !enoughBootstrap || !interval
            || !Number.isFinite(interval.lower99) || !Number.isFinite(interval.upper99)) {
          tests.push({ id, key, pointPass: false, confidenceBoundPass: false, pValue: 1,
            reason: 'missing metric, sample floor, verified 20,000-replicate whole-root bootstrap or finite 99% bound' });
          return;
        }
        const value = metrics[key];
        const pointPass = direction === 'upper' ? value <= pointThreshold : value >= pointThreshold;
        const pointEstimateForTail = value;
        const pValue = empiricalTailP(samples, pointEstimateForTail, confidenceThreshold, direction);
        const confidenceBoundPass = direction === 'upper'
          ? interval.upper99 <= confidenceThreshold
          : interval.lower99 >= confidenceThreshold;
        tests.push({ id, key, direction, value, pointThreshold, confidenceThreshold,
          pointPass, confidenceBoundPass, pValue });
      };
      for (const cell of cellResults) {
        const cellKey = cell.populationId + ':' + cell.matchMode;
        let expectedBootstrapInputSha256 = null;
        try {
          const epsilon = cell.rawMetrics?.probabilityAudit?.epsilon;
          const bootstrapRows = cell.predictionAudit.map(row => ({
            y: row.y, p: row.calibratedEvaluatedProbability,
            unclippedP: row.calibratedUnclippedProbability,
            probabilityWasClipped: row.calibratedProbabilityWasClipped,
            cluster: row.cluster, rootSha256: row.rootSha256, rowSha256: row.rowSha256
          }));
          expectedBootstrapInputSha256 = bootstrapInputRowsSha256V2(bootstrapRows, epsilon);
        } catch (error) {
          expectedBootstrapInputSha256 = null;
        }
        bootstrapReceiptByCell.set(cellKey,
          verifyWprBootstrapReceiptV2(cell.bootstrap, cell.sampleEvidence?.rootClusterCount,
            expectedBootstrapInputSha256, cell.sampleEvidence?.bootstrapReceiptSha256,
            v2BootstrapSeedForCell(cell.populationId, cell.matchMode)));
        const matrixEvidence = verifyWprMatrixCellEvidenceV2(cell);
        matrixEvidenceByCell.set(cellKey, matrixEvidence);
        const sampleEvidenceValid = matrixEvidence.valid
          && cell.sampleEvidence.outcomeCount >= V2_WPR_THRESHOLDS.minOutcomes
          && cell.sampleEvidence.rootClusterCount >= V2_WPR_THRESHOLDS.minClusters
          && cell.sampleEvidence.positiveOutcomes >= V2_WPR_THRESHOLDS.minPositive
          && cell.sampleEvidence.negativeOutcomes >= V2_WPR_THRESHOLDS.minNegative
          && cell.subgroupEvidence?.status === 'complete'
          && cell.subgroupEvidence?.qualified === true;
        sampleEvidenceByCell.set(cellKey, sampleEvidenceValid);
        for (const key of ['eceFixed20','eceFixed50','eceAdaptive20','eceAdaptive50','brier','logLoss','absCalibrationIntercept']) {
          add(cell, key, 'upper', pointLimits[key], confidenceLimits[key]);
        }
        // Annex A §7.4 specifies the maximum per-bin calibration gap as a point
        // estimate only; it is deliberately not added to the confidence-bound
        // multiplicity family.
        for (const key of ['brierSkillScore','logLossSkillScore','rocAuc','averagePrecisionSkill']) {
          add(cell, key, 'lower', pointLimits[key], confidenceLimits[key]);
        }
        add(cell, 'calibrationSlope', 'lower', pointLimits.calibrationSlopeMin, confidenceLimits.calibrationSlopeMin, ':lower');
        add(cell, 'calibrationSlope', 'upper', pointLimits.calibrationSlopeMax, confidenceLimits.calibrationSlopeMax, ':upper');
      }
      const adjusted = holmAdjustedPValuesV2(tests);
      const evaluatedTests = tests.map(test => ({ ...test, holmAdjustedPValue: adjusted.get(test.id),
        adjusted99Pass: adjusted.get(test.id) <= 0.01 }));
      const cellPasses = cellResults.map(cell => {
        const own = evaluatedTests.filter(test => test.id.startsWith(`${cell.populationId}:${cell.matchMode}:`));
        const pointTests = own.filter(test => test.key !== 'sampleEvidence');
        const evidencePass = sampleEvidenceByCell.get(`${cell.populationId}:${cell.matchMode}`) === true;
        const metrics = cell.calibratedMetrics || {};
        const calibrationGapPointPass = Number.isFinite(metrics.maxAbsCalibrationGapAnyPreregisteredBin)
          && metrics.maxAbsCalibrationGapAnyPreregisteredBin <= pointLimits.maxAbsCalibrationGapAnyPreregisteredBin;
        const pointPass = pointTests.length === 13 && evidencePass && calibrationGapPointPass
          && pointTests.every(test => test.pointPass);
        const confidencePass = pointTests.length === 13 && evidencePass && pointTests.every(test =>
          test.confidenceBoundPass && test.adjusted99Pass);
        const bootstrapReceiptPass = bootstrapReceiptByCell.get(cell.populationId + ':' + cell.matchMode) === true;
        const matrixEvidence = matrixEvidenceByCell.get(cell.populationId + ':' + cell.matchMode)
          || { classEvidencePass: false, rawCalibratedMetricsBindingPass: false };
        const nonBinarySummary = matrixEvidence.nonBinaryOutcomeSummary;
        return {
          populationId: cell.populationId,
          matchMode: cell.matchMode,
          binaryOutcomeCount: nonBinarySummary?.binaryOutcomeCount ?? cell.sampleEvidence?.outcomeCount ?? null,
          positiveOutcomes: cell.sampleEvidence?.positiveOutcomes ?? null,
          negativeOutcomes: cell.sampleEvidence?.negativeOutcomes ?? null,
          binaryRootClusterCount: cell.sampleEvidence?.rootClusterCount ?? null,
          holdoutRootClusterCount: cell.sampleEvidence?.holdoutRootClusterCount ?? null,
          finalTestRootClusters: cell.sampleEvidence?.finalTestRootClusters ?? null,
          finalTestRootHashes: cell.sampleEvidence?.finalTestRootHashes ?? null,
          finalTestRootInventorySha256: cell.sampleEvidence?.finalTestRootInventorySha256 ?? null,
          drawOutcomeCount: nonBinarySummary?.drawOutcomeCount ?? null,
          otherNonBinaryOutcomeCount: nonBinarySummary?.otherNonBinaryOutcomeCount ?? null,
          totalNonBinaryOutcomeCount: nonBinarySummary?.totalNonBinaryOutcomeCount ?? null,
          nonBinaryRootClusterCount: nonBinarySummary?.nonBinaryRootClusterCount ?? null,
          nonBinaryOutcomeAuditSha256: cell.nonBinaryOutcomeAuditSha256 ?? null,
          sampleEvidencePass: evidencePass,
          classEvidencePass: matrixEvidence.classEvidencePass,
          rawCalibratedMetricsBindingPass: matrixEvidence.rawCalibratedMetricsBindingPass,
          matrixEvidenceFailureReason: matrixEvidence.failureReason || null,
          bootstrapReceiptPass, calibrationGapPointPass, pointPass, confidencePass,
          qualified: pointPass && confidencePass
        };
      });
      return Object.freeze({
        schema: 'veyra.wpr.v2.matrix_qualification.v1',
        status: cellPasses.every(cell => cell.qualified) ? 'qualified' : 'not_qualified',
        qualified: cellPasses.every(cell => cell.qualified),
        multiplicity: { method: 'holm_step_down', familySize: tests.length, alpha: 0.01,
          appliedAcrossAllSixCellsAndPrimaryMetricFamilies: true },
        cells: Object.freeze(cellPasses), tests: Object.freeze(evaluatedTests)
      });
    }

    function createWprPopulationEvaluator({ boundModel, featureProvider, id } = {}) {
      const verifiedBinding = verifyBinding(boundModel);
      const domain = verifiedBinding.domain;
      const calibration = verifiedBinding.calibration;
      if (!calibration) fail('population-bound runtime WPR requires a bound held-out calibration artifact', 'WPR_CALIBRATION_MISSING');
      if (typeof featureProvider !== 'function') fail('featureProvider is required for a population-bound WPR evaluator');
      const evaluatorId = id || `r419-${domain.contract.populationId}-${boundModel.model.policyVersion}`;
      nonempty(evaluatorId, 'evaluator id');
      return Object.freeze({
        type: 'population_bound_observable_win_probability',
        id: evaluatorId,
        populationId: domain.contract.populationId,
        matchMode: domain.contract.matchMode,
        populationContractSha256: domain.sha256,
        modelSha256: boundModel.model.modelSha256,
        evaluate(observation, context = {}) {
          if (!isRecord(context.controllerCounts) || !isRecord(context.startingAliveCounts)
              || context.populationContractSha256 !== domain.sha256
              || context.matchMode !== domain.contract.matchMode
              || canonicalSha(context.controllerCounts) !== canonicalSha(domain.contract.controllerCounts)
              || canonicalSha(context.startingAliveCounts) !== canonicalSha(domain.contract.startingAliveCounts)) {
            fail('runtime observation is outside this WPR model population domain', 'WPR_RUNTIME_POPULATION_MISMATCH');
          }
          const features = featureProvider(observation, context);
          const probability = applyCalibration(Learning.predictWpr(boundModel.model, features), calibration);
          return Object.freeze({ probability, populationId: domain.contract.populationId,
            populationContractSha256: domain.sha256, modelSha256: boundModel.model.modelSha256,
            qualification: 'population_bound_probability; source_match_qualification_remains_separate' });
        }
      });
    }
  
    return Object.freeze({
      SCHEMA,
      BINDING_SCHEMA,
      POPULATIONS,
      validatePopulationDomain,
      populationContractSha256: contract => validatePopulationDomain(contract).sha256,
      fitWprPopulationCalibration,
      bindWprModelToPopulation,
      evaluateWprPopulation,
      createWprPopulationEvaluator,
      v2Thresholds: V2_WPR_THRESHOLDS,
      v2BootstrapSeedProtocol: V2_WPR_BOOTSTRAP_SEED_PROTOCOL,
      v2BootstrapSeedForCell,
      validateClassRosterContractV2,
      summarizeWprMetricsV2,
      clusterBootstrapWprV2,
      bootstrapInputRowsSha256V2,
      bootstrapReceiptSha256V2,
      verifyWprBootstrapReplayV2,
      verifyWprBootstrapCellReplayV2,
      validateFinalSplitManifestV2,
      finalSplitManifestSha256V2,
      finalHoldoutRowSha256V2,
      nonBinaryOutcomeRowSha256V2,
      summarizeNonBinaryOutcomeAuditV2,
      modelSelectionEvidenceSha256V2,
      buildWprModelSelectionSampleEvidenceV2,
      validateWprCellEvidenceV2,
      subgroupManifestSha256V2,
      evaluateWprSubgroupsV2,
      evaluateWprCellV2,
      metricEvidenceBindingSha256V2,
      holmAdjustedPValuesV2,
      qualifyWprMatrixV2
    });
  };
    module.exports = createWprPopulationGate(__require("training/pipeline/engine_selfplay_learning.js"), __require("training/pipeline/engine_learning_pipeline.js"));
  