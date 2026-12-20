
  /**
   * R419 population-bound WPR domain and calibration gate.
   * This module deliberately sits beside the R408 WPR learner rather than
   * changing its model math or weakening its source/root validation.
   */
  const createWprPopulationGate = function createWprPopulationGate(Learning, Pipeline, RootSource, EngineSimulatorIdentity, CandidateContinuationTrainingRows, CandidateContinuationFeatures) {
    if (!Learning || typeof Learning.validateWprModel !== 'function'
        || typeof Learning.validateRollout !== 'function'
        || typeof Learning.evaluateWpr !== 'function'
        || typeof Learning.digest !== 'function'
        || typeof Learning.predictWpr !== 'function'
        || typeof Pipeline?.validateWprCalibrationArtifact !== 'function'
        || typeof EngineSimulatorIdentity?.validateSimulatorIdentity !== 'function'
        || typeof EngineSimulatorIdentity?.sameSimulatorIdentity !== 'function'
        || typeof CandidateContinuationTrainingRows?.validateCandidateContinuationTrainingRowIdentity !== 'function'
        || typeof CandidateContinuationTrainingRows?.createCandidateContinuationTrainingRow !== 'function'
        || typeof CandidateContinuationFeatures?.createCandidateContinuationFeatureProvider !== 'function'
        || !Array.isArray(CandidateContinuationFeatures.FEATURE_NAMES)) {
      throw new TypeError('R419 requires the canonical engine self-play WPR learner');
    }
  
    const SCHEMA = 'veyra.wpr.population_domain.r419.v1';
    const SCHEMA_V2 = 'veyra.wpr.population_domain.r419.v2';
    const BINDING_SCHEMA = 'veyra.wpr.population_bound_model.r419.v1';
    const BINDING_SCHEMA_V2 = 'veyra.wpr.population_bound_model.r419.v2';
    const POPULATIONS = Object.freeze([
      'engine_vs_defense_ai',
      'engine_plus_game_ai_teammates_vs_defense_ai',
      'engine_vs_engine'
    ]);
    const CONTROLLERS = Object.freeze(['engine', 'gameAi', 'player']);
    const METRICS = Object.freeze([
      'logLoss', 'logLossBaseline', 'logLossSkillScore', 'brier', 'brierSkillScore',
      'auc', 'averagePrecision', 'ece', 'adaptiveEce', 'balancedAccuracy', 'accuracy',
      'prevalence', 'majorityClassBaselineAccuracy', 'calibrationIntercept', 'calibrationSlope'
    ]);
  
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
      const identityBound = isRecord(contract) && contract.schema === SCHEMA_V2;
      if (!isRecord(contract) || (!identityBound && contract.schema !== SCHEMA)) {
        fail(`population domain schema must be ${SCHEMA} or ${SCHEMA_V2}`);
      }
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
      let simulatorIdentity = null;
      let simulatorIdentitySha256 = null;
      if (identityBound) {
        try {
          simulatorIdentity = EngineSimulatorIdentity.validateSimulatorIdentity(
            contract.simulatorIdentity, 'populationContract.simulatorIdentity'
          );
        } catch (_) {
          fail('R419 v2 requires the exact four-field maintained R173 semantic simulator identity',
            'WPR_SIMULATOR_IDENTITY_INVALID');
        }
        simulatorIdentitySha256 = sha(contract.simulatorIdentitySha256,
          'populationContract.simulatorIdentitySha256');
        if (simulatorIdentity.version !== simulatorVersion
            || canonicalSha(simulatorIdentity) !== simulatorIdentitySha256) {
          fail('R419 population simulator identity digest/version mismatch',
            'WPR_SIMULATOR_IDENTITY_MISMATCH');
        }
      } else if (Object.prototype.hasOwnProperty.call(contract, 'simulatorIdentity')
          || Object.prototype.hasOwnProperty.call(contract, 'simulatorIdentitySha256')) {
        fail('R419 v1 cannot carry full simulator identity fields; use the v2 population contract',
          'WPR_SIMULATOR_IDENTITY_VERSION_MISMATCH');
      }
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
        schema: identityBound ? SCHEMA_V2 : SCHEMA,
        populationId,
        matchMode,
        sourceKind: 'engine_simulator',
        labelSource: 'engine_terminal_outcome',
        seedProtocol: 'deterministic_no_luck',
        policyId,
        policyVersion,
        policyConfigSha256,
        simulatorVersion,
        ...(identityBound ? { simulatorIdentity, simulatorIdentitySha256 } : {}),
        opponentPolicyId,
        opponentPolicyVersion,
        opponentPolicyConfigSha256,
        teammatePolicyId,
        teammatePolicyVersion,
        teammatePolicyConfigSha256,
        controllerCounts,
        startingAliveCounts
      };
      return Object.freeze({
        contract: Object.freeze(normalized),
        sha256: canonicalSha(normalized),
        identityBound
      });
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
        const rowHasSimulatorIdentity = Object.prototype.hasOwnProperty.call(row, 'simulatorIdentity')
          || Object.prototype.hasOwnProperty.call(row, 'simulatorIdentitySha256');
        if (verifiedDomain.identityBound) {
          if (!Object.prototype.hasOwnProperty.call(row, 'simulatorIdentity')
              || !Object.prototype.hasOwnProperty.call(row, 'simulatorIdentitySha256')) {
            fail(`${label} rollout ${i} is missing the R173 semantic simulator identity required by R419 v2`,
              'WPR_SIMULATOR_IDENTITY_MISSING');
          }
          let rowIdentity;
          try {
            rowIdentity = EngineSimulatorIdentity.validateSimulatorIdentity(
              row.simulatorIdentity, `${label} rollout ${i}.simulatorIdentity`
            );
          } catch (_) {
            fail(`${label} rollout ${i} has an invalid R173 semantic simulator identity`,
              'WPR_SIMULATOR_IDENTITY_INVALID');
          }
          const rowIdentitySha256 = sha(row.simulatorIdentitySha256,
            `${label} rollout ${i}.simulatorIdentitySha256`);
          if (rowIdentitySha256 !== canonicalSha(rowIdentity)
              || !EngineSimulatorIdentity.sameSimulatorIdentity(rowIdentity, domain.simulatorIdentity)
              || rowIdentitySha256 !== domain.simulatorIdentitySha256) {
            fail(`${label} rollout ${i} simulator identity differs from the bound R419 v2 population`,
              'WPR_SIMULATOR_IDENTITY_MISMATCH');
          }
        } else if (rowHasSimulatorIdentity) {
          fail(`${label} rollout ${i} carries full simulator identity but the population contract is R419 v1`,
            'WPR_SIMULATOR_IDENTITY_VERSION_MISMATCH');
        }
      }
      return true;
    }
  
    function modelIdentityBound(model) {
      return model.version === 7 || (model.version === 8
        && Object.prototype.hasOwnProperty.call(model, 'simulatorIdentity')
        && Object.prototype.hasOwnProperty.call(model, 'simulatorIdentitySha256'));
    }

    function modelMatchesPopulationIdentityForm(model, domain) {
      const identityBound = modelIdentityBound(model);
      return domain.identityBound
        ? ([7, 8].includes(model.version) && identityBound)
        : (model.version === 6 || (model.version === 8 && !identityBound));
    }

    function sortedUnique(values) { return [...new Set(values)].sort(); }
    function sameArray(a, b) { return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]); }
  
    const CALIBRATION_BINDING_SCHEMA = 'veyra.wpr.population_calibration_binding.r419.v1';
    const CALIBRATION_BINDING_SCHEMA_V2 = 'veyra.wpr.population_calibration_binding.r419.v2';
  
    function fitWprPopulationCalibration({ model, trainingRollouts, domainContract, method, trainingOptions = {} } = {}) {
      Learning.validateWprModel(model);
      const domain = validatePopulationDomain(domainContract);
      if (model.policyId !== domain.contract.policyId || model.policyVersion !== domain.contract.policyVersion
          || model.policyConfigSha256 !== domain.contract.policyConfigSha256 || model.simulatorVersion !== domain.contract.simulatorVersion) {
        fail('WPR model identity does not match the population contract', 'WPR_POLICY_DOMAIN_MISMATCH');
      }
      if (!modelMatchesPopulationIdentityForm(model, domain)) {
        fail('WPR model version and simulator identity form do not match the R419 population contract',
          'WPR_SIMULATOR_IDENTITY_VERSION_MISMATCH');
      }
      if (domain.identityBound
          && (!EngineSimulatorIdentity.sameSimulatorIdentity(model.simulatorIdentity, domain.contract.simulatorIdentity)
            || model.simulatorIdentitySha256 !== domain.contract.simulatorIdentitySha256)) {
        fail('R419 v2 population requires the exact four-field R173 simulator identity used for training',
          'WPR_SIMULATOR_IDENTITY_MISMATCH');
      }
      validateRowsForDomain(trainingRollouts, domain, 'calibration training');
      if (Learning.digest(trainingRollouts) !== model.trainingRowsSha256) {
        fail('calibration rows do not reproduce the exact WPR model training digest', 'WPR_TRAINING_ROWS_DIGEST_MISMATCH');
      }
      const calibration = Pipeline.fitCrossFittedWprCalibration({
        model, rollouts: trainingRollouts,
        featureNames: model.featureNames,
        policy: { id: model.policyId, version: model.policyVersion, configSha256: model.policyConfigSha256 },
        method: method || (domain.contract.matchMode === '5v5' ? 'isotonic' : 'platt'),
        trainingOptions
      });
      Pipeline.validateWprCalibrationArtifact(calibration);
      const trainingClusters = sortedUnique(trainingRollouts.map(row => row.initialStateCluster));
      if (!sameArray(sortedUnique(calibration.trainingClusters || []), trainingClusters)) {
        fail('cross-fitted calibration did not use every exact model training cluster', 'WPR_CALIBRATION_PROVENANCE_MISMATCH');
      }
      const calibrationBindingSchema = domain.identityBound
        ? CALIBRATION_BINDING_SCHEMA_V2 : CALIBRATION_BINDING_SCHEMA;
      const core = {
        schema: calibrationBindingSchema,
        modelSha256: model.modelSha256,
        trainingRowsSha256: model.trainingRowsSha256,
        featureNamesSha256: Learning.digest(model.featureNames),
        populationContractSha256: domain.sha256,
        trainingInitialStateClusters: trainingClusters,
        ...(domain.identityBound ? {
          simulatorIdentity: domain.contract.simulatorIdentity,
          simulatorIdentitySha256: domain.contract.simulatorIdentitySha256
        } : {}),
        calibrationSha256: calibration.calibrationSha256
      };
      return Object.freeze({ ...core, calibration: Object.freeze({ ...calibration }), bindingSha256: canonicalSha(core) });
    }
  
    function verifyCalibrationBinding(binding, model, domain) {
      if (binding == null) return null;
      const expectedCalibrationSchema = domain.identityBound
        ? CALIBRATION_BINDING_SCHEMA_V2 : CALIBRATION_BINDING_SCHEMA;
      if (!isRecord(binding) || binding.schema !== expectedCalibrationSchema) {
        fail('WPR calibration binding version does not match its R419 population identity contract',
          'WPR_CALIBRATION_PROVENANCE_MISMATCH');
      }
      Pipeline.validateWprCalibrationArtifact(binding.calibration);
      Pipeline.validateWprCalibrationModelBinding({ model, calibration: binding.calibration });
      const trainingClusters = sortedUnique(model.trainingInitialStateClusters);
      const core = {
        schema: expectedCalibrationSchema,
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
      if (binding.modelSha256 !== model.modelSha256
          || binding.trainingRowsSha256 !== model.trainingRowsSha256
          || binding.featureNamesSha256 !== Learning.digest(model.featureNames)
          || binding.populationContractSha256 !== domain.sha256
          || (domain.identityBound && (
            !EngineSimulatorIdentity.sameSimulatorIdentity(binding.simulatorIdentity, domain.contract.simulatorIdentity)
            || binding.simulatorIdentitySha256 !== domain.contract.simulatorIdentitySha256
            || binding.simulatorIdentitySha256 !== canonicalSha(binding.simulatorIdentity)
          ))
          || (!domain.identityBound && (
            Object.prototype.hasOwnProperty.call(binding, 'simulatorIdentity')
            || Object.prototype.hasOwnProperty.call(binding, 'simulatorIdentitySha256')
          ))
          || !sameArray(binding.trainingInitialStateClusters, trainingClusters)
          || binding.calibrationSha256 !== binding.calibration.calibrationSha256
          || !sameArray(sortedUnique(binding.calibration.trainingClusters || []), trainingClusters)
          || canonicalSha(core) !== binding.bindingSha256) {
        fail('WPR calibration binding does not match the exact model, population and training roots', 'WPR_CALIBRATION_PROVENANCE_MISMATCH');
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
      if (domain.identityBound) {
        if (model.version !== 7
            || !EngineSimulatorIdentity.sameSimulatorIdentity(model.simulatorIdentity, domain.contract.simulatorIdentity)
            || model.simulatorIdentitySha256 !== domain.contract.simulatorIdentitySha256) {
          fail('R419 v2 population requires a WPR v7 model bound to the exact four-field R173 simulator identity',
            'WPR_SIMULATOR_IDENTITY_MISMATCH');
        }
      } else if (model.version !== 6) {
        fail('R419 v1 population requires a version-only WPR v6 model; full-identity models require R419 v2',
          'WPR_SIMULATOR_IDENTITY_VERSION_MISMATCH');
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
        if (verifiedCalibration.outOfFoldCount < 20 || verifiedCalibration.foldCount < 2) {
          fail('WPR calibration requires at least 20 out-of-fold outcomes and two cross-fit folds', 'WPR_CALIBRATION_PROVENANCE_MISMATCH');
        }
      }
      const bindingSchema = domain.identityBound ? BINDING_SCHEMA_V2 : BINDING_SCHEMA;
      const bindingCore = {
        schema: bindingSchema,
        modelSha256: model.modelSha256,
        trainingRowsSha256: model.trainingRowsSha256,
        populationContract: domain.contract,
        populationContractSha256: domain.sha256,
        trainingInitialStateClusters: trainingClusters,
        trainingInitialStateHashes: trainingRoots,
        ...(domain.identityBound ? {
          simulatorIdentity: domain.contract.simulatorIdentity,
          simulatorIdentitySha256: domain.contract.simulatorIdentitySha256
        } : {}),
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
      // Match the V2 prevalence baseline definition. A single-class sample has
      // zero baseline entropy, so log-loss skill is undefined rather than 0.
      const logLossBaseline = prevalence > 0 && prevalence < 1
        ? -(prevalence * Math.log(prevalence) + (1 - prevalence) * Math.log(1 - prevalence))
        : null;
      const logLossSkillScore = logLossBaseline > 0 ? 1 - logLoss / logLossBaseline : null;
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
        logLossBaseline,
        logLossSkillScore,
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
      if (calibration.kind === 'cluster_cross_fitted_identity_fallback') return rawProbability;
      if (calibration.kind === 'cluster_cross_fitted_platt') {
        return sigmoid(calibration.coefficients.intercept + calibration.coefficients.slope * x);
      }
      if (calibration.kind === 'cluster_cross_fitted_isotonic') {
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
      if (!isRecord(boundModel)
          || ![BINDING_SCHEMA, BINDING_SCHEMA_V2].includes(boundModel.schema)) {
        fail('a population-bound WPR model is required', 'WPR_POPULATION_BINDING_MISSING');
      }
      Learning.validateWprModel(boundModel.model);
      const domain = validatePopulationDomain(boundModel.populationContract);
      const expectedBindingSchema = domain.identityBound ? BINDING_SCHEMA_V2 : BINDING_SCHEMA;
      if (boundModel.schema !== expectedBindingSchema
          || !modelMatchesPopulationIdentityForm(boundModel.model, domain)) {
        fail('bound WPR model version and population simulator identity contract disagree',
          'WPR_SIMULATOR_IDENTITY_VERSION_MISMATCH');
      }
      if (domain.sha256 !== boundModel.populationContractSha256) fail('population domain digest mismatch', 'WPR_POPULATION_BINDING_DIGEST_MISMATCH');
      const verifiedCalibration = verifyCalibrationBinding(boundModel.calibrationBinding, boundModel.model, domain);
      const core = {
        schema: expectedBindingSchema,
        modelSha256: boundModel.modelSha256,
        trainingRowsSha256: boundModel.trainingRowsSha256,
        populationContract: domain.contract,
        populationContractSha256: domain.sha256,
        trainingInitialStateClusters: boundModel.trainingInitialStateClusters,
        trainingInitialStateHashes: boundModel.trainingInitialStateHashes,
        ...(domain.identityBound ? {
          simulatorIdentity: boundModel.simulatorIdentity,
          simulatorIdentitySha256: boundModel.simulatorIdentitySha256
        } : {}),
        calibrationBindingSha256: boundModel.calibrationBinding?.bindingSha256 || null
      };
      if (boundModel.modelSha256 !== boundModel.model.modelSha256
          || boundModel.trainingRowsSha256 !== boundModel.model.trainingRowsSha256
          || !sameArray(boundModel.trainingInitialStateClusters, sortedUnique(boundModel.model.trainingInitialStateClusters))
          || !sameArray(boundModel.trainingInitialStateHashes, sortedUnique(boundModel.model.trainingInitialStateHashes.map(value => value.toLowerCase())))
          || (domain.identityBound && (
            !EngineSimulatorIdentity.sameSimulatorIdentity(boundModel.simulatorIdentity, domain.contract.simulatorIdentity)
            || boundModel.simulatorIdentitySha256 !== domain.contract.simulatorIdentitySha256
            || boundModel.simulatorIdentitySha256 !== canonicalSha(boundModel.simulatorIdentity)
          ))
          || (!domain.identityBound && (
            Object.prototype.hasOwnProperty.call(boundModel, 'simulatorIdentity')
            || Object.prototype.hasOwnProperty.call(boundModel, 'simulatorIdentitySha256')
          ))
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
        simulatorIdentity: boundDomain.identityBound ? boundDomain.contract.simulatorIdentity : null,
        simulatorTrainingBinding: Object.freeze({
          modelVersion: boundModel.model.version,
          trainingBoundField: boundDomain.identityBound ? 'full_r173_semantic_identity_v1' : 'simulatorVersion',
          exactSimulatorSourceIdentityBoundToTraining: boundDomain.identityBound
        }),
        sourceAuthentication: 'not_established_by_this_metric_gate',
        realMatchQualification: false,
        productionSubmissionQualified: false,
        rawR408Metrics: rawEvaluation,
        rawMetrics,
        calibratedMetrics: calibration ? metrics : null,
        calibration: calibration ? { kind: calibration.kind, calibrationSha256: calibration.calibrationSha256, trainingClusterCount: calibration.trainingClusters.length, outOfFoldCount: calibration.outOfFoldCount } : null,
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
        maxAbsCalibrationGap50: 0.010, brier: 0.015, brierSkillScore: 0.94,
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
    const V2_WPR_METRIC_KEYS = Object.freeze([
      'eceFixed20','eceFixed50','eceAdaptive20','eceAdaptive50','maxAbsCalibrationGap50',
      'brier','brierSkillScore','logLoss','logLossSkillScore','rocAuc',
      'averagePrecision','averagePrecisionSkill','calibrationSlope','absCalibrationIntercept'
    ]);
    // Bootstrap intervals cover every validated report metric, including
    // average precision. Qualification thresholds remain unchanged: AP has no
    // point/CI threshold entry and is descriptive rather than a new gate.
    const V2_WPR_BOOTSTRAP_METRIC_KEYS = Object.freeze(V2_WPR_METRIC_KEYS.slice());
    // Preserve the exact pre-existing qualification-bound interval set.
    // Every other bootstrap interval, including AP, remains descriptive only.
    const V2_WPR_QUALIFICATION_BOOTSTRAP_METRIC_KEYS = Object.freeze([
      'eceFixed20','brierSkillScore','logLossSkillScore','calibrationSlope'
    ]);
    const V2_WPR_NULLABLE_METRIC_KEYS = new Set([
      'maxAbsCalibrationGap50', 'brierSkillScore', 'logLossSkillScore',
      'rocAuc', 'averagePrecision', 'averagePrecisionSkill',
      'calibrationSlope', 'absCalibrationIntercept'
    ]);
    const isV2Sha256 = value => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);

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
        return { ...row, p: Math.min(1 - epsilon, Math.max(epsilon, row.p)), cluster: row.cluster };
      });
    }

    // V2 adaptive ECE uses indivisible prediction-tie groups. The legacy R419
    // summarizeRows implementation is intentionally left untouched. Splitting
    // equal predictions across quantile bins makes ECE depend on input row order;
    // this implementation chooses cumulative-count cut points nearest the
    // equal-frequency targets while never separating an exact probability tie.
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
      const totalCount = sorted.length;
      const binCount = Math.min(requestedBins, groups.length);
      const prefixCounts = new Array(groups.length + 1).fill(0);
      for (let index = 0; index < groups.length; index++) {
        prefixCounts[index + 1] = prefixCounts[index] + groups[index].count;
      }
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

    function validateWprMetricSummaryV2(metric) {
      if (!isRecord(metric)) fail('V2 WPR metric summary must be an object', 'WPR_V2_METRIC_UNDEFINED');
      for (const key of V2_WPR_METRIC_KEYS) {
        // Average precision is undefined only when there are no positive
        // outcomes. At prevalence 1 it is 1; at mixed prevalence it must be
        // finite. Other nullable metrics retain their explicitly defined
        // single-class/degenerate cases.
        const nullable = V2_WPR_NULLABLE_METRIC_KEYS.has(key)
          && (key !== 'averagePrecision' || metric.prevalence === 0);
        if (metric[key] === null && nullable) continue;
        if (!Number.isFinite(metric[key])) fail(`V2 WPR metric ${key} is undefined or non-finite`, 'WPR_V2_METRIC_UNDEFINED');
      }
      return metric;
    }

    function summarizeWprMetricsV2(inputRows, { epsilon = 1e-6 } = {}) {
      const rows = validateV2WprRows(inputRows, epsilon);
      const s20 = summarizeRows(rows, 20);
      const s50 = summarizeRows(rows, 50);
      const adaptive20 = summarizeAdaptiveTieSafeBinsV2(rows, 20);
      const adaptive50 = summarizeAdaptiveTieSafeBinsV2(rows, 50);
      const prevalence = s50.prevalence;
      const prevalenceLogLoss = prevalence > 0 && prevalence < 1
        ? -(prevalence * Math.log(prevalence) + (1 - prevalence) * Math.log(1 - prevalence)) : null;
      const reportableGapBins50 = s50.reliabilityBins.filter(bin => bin.count >= 1000);
      const maxAbsCalibrationGap50 = reportableGapBins50.length
        ? reportableGapBins50.reduce((maximum, bin) => Math.max(maximum, Math.abs(bin.meanPrediction - bin.observedRate)), 0)
        : null;
      const metric = {
        count: s50.count, positives: s50.positives, negatives: s50.negatives, prevalence,
        eceFixed20: s20.ece, eceFixed50: s50.ece,
        eceAdaptive20: adaptive20.ece, eceAdaptive50: adaptive50.ece,
        maxAbsCalibrationGap50: maxAbsCalibrationGap50,
        calibrationGapBinCount50: reportableGapBins50.length,
        brier: s50.brier, brierBaseline: s50.prevalenceBaselineBrier,
        brierSkillScore: s50.brierSkillScore,
        logLoss: s50.logLoss, logLossBaseline: prevalenceLogLoss,
        logLossSkillScore: prevalenceLogLoss > 0 ? 1 - s50.logLoss / prevalenceLogLoss : null,
        rocAuc: s50.auc,
        averagePrecision: s50.averagePrecision,
        averagePrecisionSkill: prevalence > 0 && prevalence < 1
          ? (s50.averagePrecision - prevalence) / (1 - prevalence) : null,
        calibrationSlope: s50.calibrationSlope,
        calibrationIntercept: s50.calibrationIntercept,
        absCalibrationIntercept: Number.isFinite(s50.calibrationIntercept) ? Math.abs(s50.calibrationIntercept) : null,
        calibrationFitConverged: s50.calibrationFitConverged,
        fixed20Reliability: s20.reliabilityBins,
        fixed50Reliability: s50.reliabilityBins,
        adaptive20Reliability: adaptive20.reliabilityBins,
        adaptive50Reliability: adaptive50.reliabilityBins,
        adaptive20Binning: adaptive20.binning,
        adaptive50Binning: adaptive50.binning
      };
      validateWprMetricSummaryV2(metric);
      return Object.freeze(metric);
    }

    function clusterBootstrapWprV2(inputRows, { replicates = 20000, seed = 'veyra-locked05-wpr-v2-bootstrap', epsilon = 1e-6 } = {}) {
      const rows = validateV2WprRows(inputRows, epsilon);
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
      const random = makeRng(seed);
      const samples = Object.fromEntries(V2_WPR_BOOTSTRAP_METRIC_KEYS.map(key => [key, []]));
      let validReplicates = 0, invalidReplicates = 0;
      for (let rep = 0; rep < replicates; rep++) {
        const sampledRows = [];
        for (let draw = 0; draw < clusters.length; draw++) {
          const selected = clusters[Math.floor(random() * clusters.length)];
          sampledRows.push(...byCluster.get(selected));
        }
        try {
          const summary = summarizeWprMetricsV2(sampledRows, { epsilon });
          if (summary.positives === 0 || summary.negatives === 0) { invalidReplicates++; continue; }
          for (const key of V2_WPR_BOOTSTRAP_METRIC_KEYS) {
            if (Number.isFinite(summary[key])) samples[key].push(summary[key]);
          }
          validReplicates++;
        } catch (_) { invalidReplicates++; }
      }
      const requiredValid = Math.ceil(replicates * 0.995);
      const intervals = {};
      for (const key of V2_WPR_BOOTSTRAP_METRIC_KEYS) {
        intervals[key] = samples[key].length >= requiredValid
          ? { lower99: percentile(samples[key], 0.01), upper99: percentile(samples[key], 0.99), validReplicates: samples[key].length }
          : null;
      }
      return Object.freeze({
        method: 'root_cluster_bootstrap_percentile_v2', seed, replicatesRequested: replicates,
        validReplicates, invalidReplicates, independentRootClusters: clusters.length,
        validReplicateRate: validReplicates / replicates, minimumValidReplicates: requiredValid,
        oneSidedConfidenceLevel: 0.99, intervals: Object.freeze(intervals),
        samples: Object.freeze(Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, Object.freeze(values)])))
      });
    }

    // Descriptive report intervals may grow without changing the locked
    // qualification boundary. AP is intentionally excluded from this exact
    // pre-existing finite-bound set.
    function hasCompleteWprQualificationBootstrapV2(bootstrap) {
      if (!isRecord(bootstrap) || !isRecord(bootstrap.intervals)) return false;
      return bootstrap.replicatesRequested === V2_WPR_THRESHOLDS.bootstrapReplicates
        && bootstrap.validReplicates >= bootstrap.minimumValidReplicates
        && V2_WPR_QUALIFICATION_BOOTSTRAP_METRIC_KEYS.every(key => bootstrap.intervals[key]
          && Number.isFinite(bootstrap.intervals[key].lower99)
          && Number.isFinite(bootstrap.intervals[key].upper99));
    }

    function validateFinalSplitManifestV2(splitManifest, observedFinalClusters) {
      if (!isRecord(splitManifest)) fail('V2 split manifest is required', 'WPR_V2_SPLIT_MANIFEST_MISSING');
      if (!Array.isArray(observedFinalClusters) || !observedFinalClusters.length
          || observedFinalClusters.some(value => typeof value !== 'string' || !value.trim())) {
        fail('V2 observed final-test clusters must be a nonempty list of IDs', 'WPR_V2_FINAL_TEST_CLUSTERS_INVALID');
      }
      const names = ['trainingClusters','modelSelectionClusters','calibrationClusters','finalTestClusters'];
      const sets = {};
      for (const name of names) {
        const values = splitManifest[name];
        if (!Array.isArray(values) || !values.length || values.some(value => typeof value !== 'string' || !value.trim())
            || new Set(values).size !== values.length) {
          fail(`V2 split manifest ${name} must be a nonempty array of unique cluster IDs`, 'WPR_V2_SPLIT_MANIFEST_INVALID');
        }
        sets[name] = new Set(values);
      }
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
        for (const value of sets[names[i]]) if (sets[names[j]].has(value)) {
          fail(`V2 root-cluster leakage between ${names[i]} and ${names[j]}`, 'WPR_V2_SPLIT_LEAKAGE');
        }
      }
      const observed = [...new Set(observedFinalClusters)].sort();
      if (observed.length !== observedFinalClusters.length) fail('V2 final-test rows contain duplicated cluster identities in the observed cluster list', 'WPR_V2_FINAL_TEST_CLUSTERS_DUPLICATED');
      const declared = [...sets.finalTestClusters].sort();
      if (!sameArray(observed, declared)) fail('V2 final-test manifest does not exactly match the observed holdout clusters', 'WPR_V2_FINAL_TEST_MANIFEST_MISMATCH');
      const core = Object.fromEntries(names.map(name => [name, [...sets[name]].sort()]));
      const expectedSha = canonicalSha(core);
      if (splitManifest.sha256 !== expectedSha) fail('V2 split manifest SHA-256 mismatch', 'WPR_V2_SPLIT_MANIFEST_DIGEST_MISMATCH');
      return Object.freeze({ ...core, sha256: expectedSha });
    }
    function finalSplitManifestSha256V2(core) {
      if (!isRecord(core)) fail('V2 split manifest core must be an object', 'WPR_V2_SPLIT_MANIFEST_INVALID');
      return canonicalSha(core);
    }

    const V2_REQUIRED_CLASS_IDS = Object.freeze([
      'Archer','Assassin','Berserker','Cleric','Grand Mage','Hunter','Inquisitor',
      'Mage','Magic Knight','Paladin','Saint','Warrior'
    ]);
    const V2_REQUIRED_ARTIFACT_HASHES = Object.freeze([
      'engine','policy','wpr','featureSchema','simulator','opponentPolicy',
      'populationContract','configuration','dataManifest','rootClusterManifest'
    ]);
    const V2_ROOT_CLUSTER_MANIFEST_SCHEMA = 'veyra.wpr.v2.cross_population_root_cluster_manifest.v1';
    const V2_ROOT_CLUSTER_MATCH_MODES = Object.freeze(['1v1', '5v5']);

    function deepFreezeRootManifest(value) {
      if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.values(value).forEach(deepFreezeRootManifest);
        Object.freeze(value);
      }
      return value;
    }

    function validateCrossPopulationRootClusterManifestV2Legacy(input) {
      if (!isRecord(input) || input.schema !== V2_ROOT_CLUSTER_MANIFEST_SCHEMA) {
        fail('V2 cross-population root manifest schema is missing or unsupported', 'WPR_V2_ROOT_MANIFEST_INVALID');
      }
      const allowedManifestKeys = new Set(['schema', 'source', 'populationMatrixSha256', 'cells', 'splitManifest', 'sha256']);
      if (Object.keys(input).some(key => !allowedManifestKeys.has(key))) {
        fail('V2 cross-population root manifest contains an unrecognized field', 'WPR_V2_ROOT_MANIFEST_INVALID');
      }
      const source = input.source;
      const allowedSourceKeys = new Set([
        'simulatorVersion', 'rootGeneratorId', 'rootGeneratorVersion',
        'seedManifestSha256', 'sourceRootRegistrySha256'
      ]);
      if (!isRecord(source) || Object.keys(source).some(key => !allowedSourceKeys.has(key))) {
        fail('V2 root manifest source identity is incomplete or contains unrecognized fields', 'WPR_V2_ROOT_SOURCE_INVALID');
      }
      const normalizedSource = {
        simulatorVersion: nonempty(source.simulatorVersion, 'root manifest simulatorVersion'),
        rootGeneratorId: nonempty(source.rootGeneratorId, 'root manifest rootGeneratorId'),
        rootGeneratorVersion: nonempty(source.rootGeneratorVersion, 'root manifest rootGeneratorVersion'),
        seedManifestSha256: sha(source.seedManifestSha256, 'root manifest seedManifestSha256'),
        sourceRootRegistrySha256: sha(source.sourceRootRegistrySha256, 'root manifest sourceRootRegistrySha256')
      };
      if (!Array.isArray(input.cells) || input.cells.length !== POPULATIONS.length * V2_ROOT_CLUSTER_MATCH_MODES.length) {
        fail('V2 root manifest must contain exactly all three populations by both match modes', 'WPR_V2_ROOT_MATRIX_INCOMPLETE');
      }
      const cellsByKey = new Map();
      const normalizedCells = [];
      let referenceRoots = null;
      let referenceRootSet = null;
      const snapshotHashesByRoot = new Map();
      const clusterIds = new Set();
      for (const rawCell of input.cells) {
        if (!isRecord(rawCell)
            || Object.keys(rawCell).some(key => !['populationId', 'matchMode', 'populationContractSha256', 'populationContract', 'roots'].includes(key))) {
          fail('V2 root manifest cell has an invalid shape', 'WPR_V2_ROOT_CELL_INVALID');
        }
        const populationId = nonempty(rawCell.populationId, 'root manifest populationId');
        const matchMode = rawCell.matchMode;
        if (!POPULATIONS.includes(populationId) || !V2_ROOT_CLUSTER_MATCH_MODES.includes(matchMode)) {
          fail('V2 root manifest cell has an unsupported population or match mode', 'WPR_V2_ROOT_CELL_INVALID');
        }
        const cellKey = populationId + '::' + matchMode;
        if (cellsByKey.has(cellKey)) fail('V2 root manifest contains a duplicate population/mode cell', 'WPR_V2_ROOT_CELL_DUPLICATE');
        const populationContractSha256 = sha(rawCell.populationContractSha256, 'root manifest populationContractSha256');
        let populationContract;
        if (Object.prototype.hasOwnProperty.call(rawCell, 'populationContract')) {
          const validatedContract = validatePopulationDomain(rawCell.populationContract);
          if (validatedContract.sha256 !== populationContractSha256
              || validatedContract.contract.populationId !== populationId
              || validatedContract.contract.matchMode !== matchMode) {
            fail('V2 cell population-contract body does not match its immutable cell identity/digest',
              'WPR_V2_POPULATION_CONTRACT_BODY_MISMATCH');
          }
          populationContract = validatedContract.contract;
        }
        if (!Array.isArray(rawCell.roots) || rawCell.roots.length < 4) {
          fail('V2 root manifest cell must contain at least four source roots to cover the locked split partitions', 'WPR_V2_ROOTS_INCOMPLETE');
        }
        const rootByIdentity = new Map();
        const snapshotHashes = new Set();
        for (const rawRoot of rawCell.roots) {
          if (!isRecord(rawRoot)
              || Object.keys(rawRoot).some(key => !['sourceRootIdentitySha256', 'clusterId', 'initialStateSha256'].includes(key))) {
            fail('V2 root manifest root entry has an invalid shape', 'WPR_V2_ROOT_ENTRY_INVALID');
          }
          const sourceRootIdentitySha256 = sha(rawRoot.sourceRootIdentitySha256, 'sourceRootIdentitySha256');
          const clusterId = sha(rawRoot.clusterId, 'root clusterId');
          const initialStateSha256 = sha(rawRoot.initialStateSha256, 'root initialStateSha256');
          if (rootByIdentity.has(sourceRootIdentitySha256)) {
            fail('V2 root manifest cell repeats a source root identity', 'WPR_V2_ROOT_IDENTITY_DUPLICATE');
          }
          if (snapshotHashes.has(initialStateSha256)) {
            fail('V2 root manifest cell repeats an initial-state snapshot digest across source roots', 'WPR_V2_ROOT_SNAPSHOT_DUPLICATE');
          }
          rootByIdentity.set(sourceRootIdentitySha256, {
            sourceRootIdentitySha256, clusterId, initialStateSha256
          });
          snapshotHashes.add(initialStateSha256);
          clusterIds.add(clusterId);
        }
        const roots = [...rootByIdentity.values()].sort((a, b) =>
          a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
        if (referenceRoots === null) {
          referenceRoots = roots;
          referenceRootSet = new Set(roots.map(root => root.sourceRootIdentitySha256));
        } else {
          if (roots.length !== referenceRoots.length
              || roots.some(root => !referenceRootSet.has(root.sourceRootIdentitySha256))) {
            fail('V2 source-root identities must have exact coverage in all six population/mode cells', 'WPR_V2_ROOT_MATRIX_INCOMPLETE');
          }
          for (const root of roots) {
            const reference = referenceRoots.find(item => item.sourceRootIdentitySha256 === root.sourceRootIdentitySha256);
            if (reference.clusterId !== root.clusterId) {
              fail('A simulator source root maps to different cluster identities across 1v1/5v5 or population cells', 'WPR_V2_ROOT_CLUSTER_MAPPING_MISMATCH');
            }
            const hashes = snapshotHashesByRoot.get(root.sourceRootIdentitySha256) || new Set();
            if (hashes.has(root.initialStateSha256)) {
              fail('Each population/mode cell must bind a distinct initial-state digest for the shared source root', 'WPR_V2_ROOT_POPULATION_SNAPSHOT_DUPLICATE');
            }
            hashes.add(root.initialStateSha256);
            snapshotHashesByRoot.set(root.sourceRootIdentitySha256, hashes);
          }
        }
        if (referenceRoots === roots) {
          for (const root of roots) snapshotHashesByRoot.set(root.sourceRootIdentitySha256, new Set([root.initialStateSha256]));
        }
        const cell = { populationId, matchMode, populationContractSha256,
          ...(populationContract ? { populationContract } : {}), roots };
        cellsByKey.set(cellKey, cell);
        normalizedCells.push(cell);
      }
      const expectedCellKeys = POPULATIONS.flatMap(populationId =>
        V2_ROOT_CLUSTER_MATCH_MODES.map(matchMode => populationId + '::' + matchMode));
      if (expectedCellKeys.some(key => !cellsByKey.has(key))) {
        fail('V2 root manifest omits at least one population/match-mode cell', 'WPR_V2_ROOT_MATRIX_INCOMPLETE');
      }
      normalizedCells.sort((a, b) => (a.populationId + '::' + a.matchMode).localeCompare(b.populationId + '::' + b.matchMode));
      const rootRegistry = referenceRoots.map(root => ({
        sourceRootIdentitySha256: root.sourceRootIdentitySha256,
        clusterId: root.clusterId
      })).sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
      const expectedRootRegistrySha256 = canonicalSha(rootRegistry);
      if (normalizedSource.sourceRootRegistrySha256 !== expectedRootRegistrySha256) {
        fail('V2 root registry digest does not match the shared source-root to cluster mapping', 'WPR_V2_ROOT_REGISTRY_DIGEST_MISMATCH');
      }
      const populationMatrixCore = normalizedCells.map(cell => ({
        populationId: cell.populationId,
        matchMode: cell.matchMode,
        populationContractSha256: cell.populationContractSha256
      }));
      const populationMatrixSha256 = canonicalSha(populationMatrixCore);
      if (sha(input.populationMatrixSha256, 'populationMatrixSha256') !== populationMatrixSha256) {
        fail('V2 population matrix digest does not match all six bound population contracts', 'WPR_V2_POPULATION_MATRIX_DIGEST_MISMATCH');
      }
      const splitManifest = validateFinalSplitManifestV2(
        input.splitManifest,
        input.splitManifest?.finalTestClusters
      );
      const declaredSplitClusters = new Set([
        ...splitManifest.trainingClusters,
        ...splitManifest.modelSelectionClusters,
        ...splitManifest.calibrationClusters,
        ...splitManifest.finalTestClusters
      ]);
      if (declaredSplitClusters.size !== clusterIds.size
          || [...clusterIds].some(clusterId => !declaredSplitClusters.has(clusterId))) {
        fail('V2 shared split manifest must assign every and only source-root cluster exactly once', 'WPR_V2_ROOT_SPLIT_COVERAGE_MISMATCH');
      }
      const core = {
        schema: V2_ROOT_CLUSTER_MANIFEST_SCHEMA,
        source: normalizedSource,
        populationMatrixSha256,
        cells: normalizedCells,
        splitManifest
      };
      const manifestSha256 = canonicalSha(core);
      if (sha(input.sha256, 'root cluster manifest sha256') !== manifestSha256) {
        fail('V2 cross-population root-cluster manifest SHA-256 mismatch', 'WPR_V2_ROOT_MANIFEST_DIGEST_MISMATCH');
      }
      const rootsByCell = Object.fromEntries(normalizedCells.map(cell => [
        cell.populationId + '::' + cell.matchMode,
        Object.freeze(cell.roots.map(root => Object.freeze({ ...root })))
      ]));
      return deepFreezeRootManifest({
        schema: V2_ROOT_CLUSTER_MANIFEST_SCHEMA,
        source: normalizedSource,
        populationMatrixSha256,
        manifestSha256,
        sourceRootRegistrySha256: expectedRootRegistrySha256,
        sourceRootCount: referenceRoots.length,
        rootClusterCount: clusterIds.size,
        splitManifest,
        cells: normalizedCells,
        rootsByCell
      });
    }



    function validateR557SourceRootReceipt(raw, source, populationId, matchMode, populationContractSha256, populationContract) {
      const exactKeys = (value, keys) => isRecord(value)
        && Object.keys(value).sort().join('|') === keys.slice().sort().join('|');
      const rootGeneratorVersion = nonempty(source.rootGeneratorVersion, 'R557 rootGeneratorVersion');
      if (!RootSource || typeof RootSource.getReceiptSchemas !== 'function'
          || typeof RootSource.getRootGeneratorConfig !== 'function'
          || typeof RootSource.getRootGeneratorConfigSha256 !== 'function') {
        fail('R419 cannot verify R557 receipts without the versioned pinned source-root producer',
          'WPR_V2_R557_SOURCE_GENERATOR_MISSING');
      }
      const receiptSchemas = RootSource.getReceiptSchemas(rootGeneratorVersion);
      const sourceReceiptKeys = ['schema','identity','sourceRootIdentitySha256','clusterId','sha256'];
      const identityKeys = [
        'schema','rootGeneratorId','rootGeneratorVersion','rootGeneratorConfigSha256',
        'seedManifestSha256','seedId','seed','splitPartition','simulatorVersion',
        'initialStateSha256','initialActorId','initiativeOrderSha256'
      ];
      if (!exactKeys(raw.sourceRootReceipt, sourceReceiptKeys)) {
        fail('R557 source-root receipt shape is invalid', 'WPR_V2_SOURCE_ROOT_RECEIPT_INVALID');
      }
      const receipt = raw.sourceRootReceipt;
      const identity = receipt.identity;
      if (!exactKeys(identity, identityKeys)
          || receipt.schema !== receiptSchemas.sourceReceipt
          || identity.schema !== receiptSchemas.sourceIdentity) {
        fail('R557 source-root identity shape or schema is invalid', 'WPR_V2_SOURCE_ROOT_RECEIPT_INVALID');
      }
      nonempty(identity.seedId, 'R557 seedId');
      if (!Number.isSafeInteger(identity.seed) || identity.seed < 1 || identity.seed > 0xffffffff
          || !['training','model_selection','calibration','final_test'].includes(identity.splitPartition)) {
        fail('R557 source-root seed entry is invalid', 'WPR_V2_SOURCE_ROOT_RECEIPT_INVALID');
      }
      for (const [label, value] of [
        ['rootGeneratorConfigSha256', identity.rootGeneratorConfigSha256],
        ['seedManifestSha256', identity.seedManifestSha256],
        ['initialStateSha256', identity.initialStateSha256],
        ['initiativeOrderSha256', identity.initiativeOrderSha256]
      ]) sha(value, 'R557 source identity ' + label);
      nonempty(identity.initialActorId, 'R557 source identity initialActorId');
      if (identity.rootGeneratorId !== source.rootGeneratorId
          || identity.rootGeneratorVersion !== source.rootGeneratorVersion
          || identity.rootGeneratorConfigSha256 !== source.rootGeneratorConfigSha256
          || identity.seedManifestSha256 !== source.seedManifestSha256
          || identity.simulatorVersion !== source.simulatorVersion) {
        fail('R557 source-root identity differs from the manifest source declaration',
          'WPR_V2_SOURCE_ROOT_RECEIPT_BINDING_MISMATCH');
      }
      const sourceRootIdentitySha256 = canonicalSha(identity);
      if (receipt.sourceRootIdentitySha256 !== sourceRootIdentitySha256
          || raw.sourceRootIdentitySha256 !== sourceRootIdentitySha256) {
        fail('R557 source-root identity digest does not match its identity payload',
          'WPR_V2_SOURCE_ROOT_RECEIPT_DIGEST_MISMATCH');
      }
      const clusterId = canonicalSha({
        schema: receiptSchemas.clusterIdentity,
        sourceRootIdentitySha256
      });
      if (receipt.clusterId !== clusterId || raw.clusterId !== clusterId) {
        fail('R557 source-root cluster does not derive from its source-root identity',
          'WPR_V2_SOURCE_ROOT_RECEIPT_BINDING_MISMATCH');
      }
      const sourceCore = { schema: receipt.schema, identity, sourceRootIdentitySha256, clusterId };
      const sourceRootReceiptSha256 = canonicalSha(sourceCore);
      if (receipt.sha256 !== sourceRootReceiptSha256
          || raw.sourceRootReceiptSha256 !== sourceRootReceiptSha256) {
        fail('R557 source-root receipt SHA-256 does not match its immutable payload',
          'WPR_V2_SOURCE_ROOT_RECEIPT_DIGEST_MISMATCH');
      }

      if (typeof RootSource.getSeedManifestSha256 !== 'function'
          || typeof RootSource.generateSourceRoot !== 'function'
          || typeof RootSource.generatePopulationRoot !== 'function') {
        fail('R419 cannot verify R557 receipts without the pinned source-root producer',
          'WPR_V2_R557_SOURCE_GENERATOR_MISSING');
      }
      const pinnedGenerator = RootSource.getRootGeneratorConfig(rootGeneratorVersion);
      const pinnedGeneratorConfigSha256 = RootSource.getRootGeneratorConfigSha256(rootGeneratorVersion);
      if (source.rootGeneratorId !== pinnedGenerator.rootGeneratorId
          || source.rootGeneratorVersion !== pinnedGenerator.rootGeneratorVersion
          || source.rootGeneratorConfigSha256 !== pinnedGeneratorConfigSha256
          || source.seedManifestSha256 !== RootSource.getSeedManifestSha256(rootGeneratorVersion)
          || source.simulatorVersion !== pinnedGenerator.simulatorVersion) {
        fail('R557 manifest source declaration differs from the versioned pinned generator, seed manifest, or simulator',
          'WPR_V2_ROOT_SOURCE_PINNED_IDENTITY_MISMATCH');
      }
      let regeneratedSourceRoot;
      try {
        regeneratedSourceRoot = RootSource.generateSourceRoot(identity.seedId,{rootGeneratorVersion});
      } catch (_) {
        fail('R557 source seed is not a member of the pinned seed manifest',
          'WPR_V2_SOURCE_ROOT_PROVENANCE_MISMATCH');
      }
      if (regeneratedSourceRoot.seedEntry.seed !== identity.seed
          || regeneratedSourceRoot.seedEntry.splitPartition !== identity.splitPartition
          || regeneratedSourceRoot.sourceRootIdentitySha256 !== sourceRootIdentitySha256
          || regeneratedSourceRoot.clusterId !== clusterId
          || canonicalSha(regeneratedSourceRoot.sourceRootReceipt) !== canonicalSha(receipt)) {
        fail('R557 source receipt does not reproduce from the pinned source-root generator',
          'WPR_V2_SOURCE_ROOT_PROVENANCE_MISMATCH');
      }

      const populationReceiptKeys = [
        'schema','sourceRootIdentitySha256','sourceRootReceiptSha256','clusterId',
        'rootGeneratorId','rootGeneratorVersion','rootGeneratorConfigSha256',
        'seedManifestSha256','seedId','seed','splitPartition','simulatorVersion',
        'populationId','matchMode','populationContractSha256','controllerCounts',
        'startingAliveCounts','initialStateSha256','initialActorId','sha256'
      ];
      const populationReceipt = raw.populationRootReceipt;
      if (!exactKeys(populationReceipt, populationReceiptKeys)
          || populationReceipt.schema !== receiptSchemas.populationReceipt) {
        fail('R557 population-root receipt shape or schema is invalid',
          'WPR_V2_POPULATION_ROOT_RECEIPT_INVALID');
      }
      const populationCore = { ...populationReceipt };
      delete populationCore.sha256;
      const populationRootReceiptSha256 = canonicalSha(populationCore);
      if (populationReceipt.sha256 !== populationRootReceiptSha256
          || raw.populationRootReceiptSha256 !== populationRootReceiptSha256) {
        fail('R557 population-root receipt SHA-256 does not match its immutable payload',
          'WPR_V2_POPULATION_ROOT_RECEIPT_DIGEST_MISMATCH');
      }

      const expectedContractSha256 = sha(populationContractSha256, 'R557 population contract digest');
      const rowInitialStateSha256 = sha(raw.initialStateSha256, 'R557 row initialStateSha256');
      if (!isRecord(populationContract)) {
        fail('R557 producer-backed cell must carry its validated population-contract body',
          'WPR_V2_POPULATION_CONTRACT_BODY_MISSING');
      }
      const validatedPopulationContract = validatePopulationDomain(populationContract);
      if (validatedPopulationContract.sha256 !== expectedContractSha256
          || validatedPopulationContract.contract.populationId !== populationId
          || validatedPopulationContract.contract.matchMode !== matchMode) {
        fail('R557 population contract body differs from the exact validated cell contract',
          'WPR_V2_POPULATION_CONTRACT_BODY_MISMATCH');
      }
      const exactContract = validatedPopulationContract.contract;
      const slots = matchMode === '1v1' ? 1 : matchMode === '5v5' ? 5 : 0;
      const counts = populationReceipt.controllerCounts;
      const alive = populationReceipt.startingAliveCounts;
      const validSideCounts = side => exactKeys(side, ['engine','gameAi','player'])
        && ['engine','gameAi','player'].every(key => Number.isInteger(side[key]) && side[key] >= 0)
        && side.engine + side.gameAi + side.player === slots;
      const validAlive = value => Number.isInteger(value) && value >= 1 && value <= slots;
      if (!slots || !exactKeys(counts, ['ally','enemy'])
          || !validSideCounts(counts.ally) || !validSideCounts(counts.enemy)
          || !exactKeys(alive, ['ally','enemy'])
          || !validAlive(alive.ally) || !validAlive(alive.enemy)) {
        fail('R557 population-root controller/alive counts do not fit its mode',
          'WPR_V2_POPULATION_ROOT_RECEIPT_INVALID');
      }
      if (populationReceipt.sourceRootIdentitySha256 !== sourceRootIdentitySha256
          || populationReceipt.sourceRootReceiptSha256 !== sourceRootReceiptSha256
          || populationReceipt.clusterId !== clusterId
          || populationReceipt.rootGeneratorId !== source.rootGeneratorId
          || populationReceipt.rootGeneratorVersion !== source.rootGeneratorVersion
          || populationReceipt.rootGeneratorConfigSha256 !== source.rootGeneratorConfigSha256
          || populationReceipt.seedManifestSha256 !== source.seedManifestSha256
          || populationReceipt.seedId !== identity.seedId
          || populationReceipt.seed !== identity.seed
          || populationReceipt.splitPartition !== identity.splitPartition
          || populationReceipt.simulatorVersion !== source.simulatorVersion
          || populationReceipt.populationId !== populationId
          || populationReceipt.matchMode !== matchMode
          || populationReceipt.populationContractSha256 !== expectedContractSha256
          || populationReceipt.initialStateSha256 !== rowInitialStateSha256) {
        fail('R557 population-root receipt is not bound to this source root, cell and row snapshot',
          'WPR_V2_POPULATION_ROOT_RECEIPT_BINDING_MISMATCH');
      }
      if (canonicalSha(populationReceipt.controllerCounts) !== canonicalSha(exactContract.controllerCounts)
          || canonicalSha(populationReceipt.startingAliveCounts) !== canonicalSha(exactContract.startingAliveCounts)) {
        fail('R557 population controller/alive receipt values differ from the exact validated cell contract',
          'WPR_V2_POPULATION_ROOT_PROVENANCE_MISMATCH');
      }
      let regeneratedPopulation;
      try {
        regeneratedPopulation = RootSource.generatePopulationRoot({
          seedId: identity.seedId,
          populationContract: { contract: exactContract, sha256: validatedPopulationContract.sha256 },
          rootGeneratorVersion
        });
      } catch (_) {
        fail('R557 population root cannot be regenerated from the pinned source and validated cell contract',
          'WPR_V2_POPULATION_ROOT_PROVENANCE_MISMATCH');
      }
      if (canonicalSha(regeneratedPopulation.populationRootReceipt) !== canonicalSha(populationReceipt)
          || regeneratedPopulation.initialStateSha256 !== rowInitialStateSha256
          || regeneratedPopulation.initialActorId !== populationReceipt.initialActorId) {
        fail('R557 population receipt/descendant does not reproduce from its exact validated cell contract',
          'WPR_V2_POPULATION_ROOT_PROVENANCE_MISMATCH');
      }
      nonempty(populationReceipt.initialActorId, 'R557 population initialActorId');
      return {
        sourceRootReceipt: receipt, populationRootReceipt: populationReceipt,
        sourceRootReceiptSha256, populationRootReceiptSha256
      };
    }

    function validateCrossPopulationRootClusterManifestV2(input) {
      if (!isRecord(input) || input.schema !== V2_ROOT_CLUSTER_MANIFEST_SCHEMA) {
        fail('V2 cross-population root manifest schema is missing or unsupported', 'WPR_V2_ROOT_MANIFEST_INVALID');
      }
      const hasReceipts = Array.isArray(input.cells) && input.cells.some(cell =>
        Array.isArray(cell?.roots) && cell.roots.some(root =>
          ['sourceRootReceiptSha256','populationRootReceiptSha256','sourceRootReceipt','populationRootReceipt']
            .some(key => Object.prototype.hasOwnProperty.call(root || {}, key))));
      if (!hasReceipts) return validateCrossPopulationRootClusterManifestV2Legacy(input);
      const source=input.source;
      const sourceKeys=['simulatorVersion','rootGeneratorId','rootGeneratorVersion','seedManifestSha256',
        'sourceRootRegistrySha256','rootGeneratorConfigSha256'];
      if (!isRecord(source) || Object.keys(source).sort().join('|')!==sourceKeys.slice().sort().join('|')) {
        fail('R557 manifest source identity is incomplete','WPR_V2_ROOT_SOURCE_INVALID');
      }
      const normalizedSource={
        simulatorVersion:nonempty(source.simulatorVersion,'R557 simulatorVersion'),
        rootGeneratorId:nonempty(source.rootGeneratorId,'R557 rootGeneratorId'),
        rootGeneratorVersion:nonempty(source.rootGeneratorVersion,'R557 rootGeneratorVersion'),
        seedManifestSha256:sha(source.seedManifestSha256,'R557 seedManifestSha256'),
        sourceRootRegistrySha256:sha(source.sourceRootRegistrySha256,'R557 source registry digest'),
        rootGeneratorConfigSha256:sha(source.rootGeneratorConfigSha256,'R557 generator config digest')
      };
      if (!RootSource || typeof RootSource.getRootGeneratorConfig !== 'function'
          || typeof RootSource.getRootGeneratorConfigSha256 !== 'function'
          || typeof RootSource.getSeedManifestSha256 !== 'function') {
        fail('R557 manifest cannot resolve the injected versioned source-root producer',
          'WPR_V2_R557_SOURCE_GENERATOR_MISSING');
      }
      const pinnedGenerator = RootSource.getRootGeneratorConfig(normalizedSource.rootGeneratorVersion);
      const pinnedGeneratorConfigSha256 = RootSource.getRootGeneratorConfigSha256(normalizedSource.rootGeneratorVersion);
      if (normalizedSource.rootGeneratorId !== pinnedGenerator.rootGeneratorId
          || normalizedSource.rootGeneratorVersion !== pinnedGenerator.rootGeneratorVersion
          || normalizedSource.rootGeneratorConfigSha256 !== pinnedGeneratorConfigSha256
          || normalizedSource.seedManifestSha256 !== RootSource.getSeedManifestSha256(normalizedSource.rootGeneratorVersion)
          || normalizedSource.simulatorVersion !== pinnedGenerator.simulatorVersion) {
        fail('R557 manifest is not bound to the injected versioned pinned source-root producer',
          'WPR_V2_ROOT_SOURCE_PINNED_IDENTITY_MISMATCH');
      }
      const legacyInput=structuredClone(input), rawCells=new Map();
      const receiptByRoot=new Map(), seedByRoot=new Map(), seedIds=new Set(), seedValues=new Set(), populationHashes=new Set();
      for (const rawCell of input.cells || []) {
        const key=rawCell.populationId+'::'+rawCell.matchMode;
        if (rawCells.has(key)) fail('R557 matrix repeats a cell','WPR_V2_ROOT_CELL_DUPLICATE');
        rawCells.set(key,rawCell);
      }
      legacyInput.source={...normalizedSource}; delete legacyInput.source.rootGeneratorConfigSha256;
      for (const cell of legacyInput.cells || []) {
        if (!isRecord(cell) || !Array.isArray(cell.roots)) fail('R557 matrix cell is malformed','WPR_V2_ROOT_CELL_INVALID');
        cell.roots=cell.roots.map(raw=>{
          const allowed=['sourceRootIdentitySha256','clusterId','initialStateSha256','sourceRootReceiptSha256',
            'populationRootReceiptSha256','sourceRootReceipt','populationRootReceipt'];
          if (!isRecord(raw) || Object.keys(raw).some(k=>!allowed.includes(k))) fail('R557 root entry shape invalid','WPR_V2_ROOT_ENTRY_INVALID');
          const receiptKeys=allowed.slice(3),present=receiptKeys.filter(k=>Object.prototype.hasOwnProperty.call(raw,k));
          if (present.length!==4) fail('R557 producer root requires both full receipts and digests','WPR_V2_ROOT_RECEIPT_SET_INCOMPLETE');
          const checked=validateR557SourceRootReceipt(raw,normalizedSource,cell.populationId,cell.matchMode,cell.populationContractSha256,cell.populationContract);
          const identity=sha(raw.sourceRootIdentitySha256,'R557 root identity');
          const currentReceipt=canonicalSha(checked.sourceRootReceipt),priorReceipt=receiptByRoot.get(identity);
          if (priorReceipt && priorReceipt!==currentReceipt) fail('R557 source receipt changed across cells','WPR_V2_SOURCE_ROOT_RECEIPT_CROSS_CELL_MISMATCH');
          receiptByRoot.set(identity,currentReceipt);
          const seed=checked.sourceRootReceipt.identity,priorSeed=seedByRoot.get(identity);
          if (priorSeed && (priorSeed.seedId!==seed.seedId || priorSeed.seed!==seed.seed)) fail('R557 source root changed seed identity','WPR_V2_SOURCE_ROOT_SEED_MISMATCH');
          if (!priorSeed) {
            if (seedIds.has(seed.seedId) || seedValues.has(seed.seed)) fail('Different roots reuse a frozen seed','WPR_V2_SOURCE_ROOT_SEED_DUPLICATE');
            seedIds.add(seed.seedId);seedValues.add(seed.seed);seedByRoot.set(identity,{seedId:seed.seedId,seed:seed.seed});
          }
          if (populationHashes.has(checked.populationRootReceiptSha256)) fail('R557 population receipt is duplicated','WPR_V2_POPULATION_ROOT_RECEIPT_DUPLICATE');
          populationHashes.add(checked.populationRootReceiptSha256);
          return {sourceRootIdentitySha256:raw.sourceRootIdentitySha256,clusterId:raw.clusterId,initialStateSha256:raw.initialStateSha256};
        });
      }
      const firstRoots=legacyInput.cells?.[0]?.roots||[];
      const oldRegistry=firstRoots.map(root=>({sourceRootIdentitySha256:root.sourceRootIdentitySha256,clusterId:root.clusterId}))
        .sort((a,b)=>a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
      legacyInput.source.sourceRootRegistrySha256=canonicalSha(oldRegistry);
      const legacyCore={schema:legacyInput.schema,source:legacyInput.source,populationMatrixSha256:legacyInput.populationMatrixSha256,
        cells:legacyInput.cells,splitManifest:legacyInput.splitManifest};
      legacyInput.sha256=canonicalSha(legacyCore);
      const base=validateCrossPopulationRootClusterManifestV2Legacy(legacyInput);
      const cells=base.cells.map(cell=>{
        const rawCell=rawCells.get(cell.populationId+'::'+cell.matchMode);
        const byId=new Map(rawCell.roots.map(root=>[root.sourceRootIdentitySha256,root]));
        return {...cell,roots:cell.roots.map(root=>{
          const raw=byId.get(root.sourceRootIdentitySha256);
          if (!raw || !raw.sourceRootReceipt || !raw.populationRootReceipt) fail('R557 receipt missing after base validation','WPR_V2_ROOT_RECEIPT_SET_INCOMPLETE');
          return {...root,sourceRootReceiptSha256:raw.sourceRootReceiptSha256,
            populationRootReceiptSha256:raw.populationRootReceiptSha256,
            sourceRootReceipt:raw.sourceRootReceipt,populationRootReceipt:raw.populationRootReceipt};
        })};
      });
      if (receiptByRoot.size!==base.sourceRootCount || populationHashes.size!==cells.reduce((n,c)=>n+c.roots.length,0)) {
        fail('R557 source/population receipt matrix is incomplete','WPR_V2_ROOT_RECEIPT_MATRIX_INCOMPLETE');
      }
      const sourceRegistry=cells[0].roots.map(r=>({sourceRootIdentitySha256:r.sourceRootIdentitySha256,
        clusterId:r.clusterId,sourceRootReceiptSha256:r.sourceRootReceiptSha256}))
        .sort((a,b)=>a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
      const sourceRootReceiptRegistrySha256=canonicalSha(sourceRegistry);
      if (sourceRootReceiptRegistrySha256!==normalizedSource.sourceRootRegistrySha256) {
        fail('R557 source receipt registry digest mismatch','WPR_V2_SOURCE_ROOT_RECEIPT_REGISTRY_MISMATCH');
      }
      const populationRootReceiptRegistry=cells.flatMap(cell=>cell.roots.map(r=>({
        cellKey:cell.populationId+'::'+cell.matchMode,sourceRootIdentitySha256:r.sourceRootIdentitySha256,
        populationRootReceiptSha256:r.populationRootReceiptSha256,initialStateSha256:r.initialStateSha256
      }))).sort((a,b)=>(a.cellKey+'::'+a.sourceRootIdentitySha256).localeCompare(b.cellKey+'::'+b.sourceRootIdentitySha256));
      const populationRootReceiptRegistrySha256=canonicalSha(populationRootReceiptRegistry);
      const core={schema:V2_ROOT_CLUSTER_MANIFEST_SCHEMA,source:normalizedSource,
        populationMatrixSha256:base.populationMatrixSha256,cells,splitManifest:base.splitManifest};
      const manifestSha256=canonicalSha(core);
      if (sha(input.sha256,'R557 manifest digest')!==manifestSha256) fail('R557 full manifest digest mismatch','WPR_V2_ROOT_MANIFEST_DIGEST_MISMATCH');
      const rootsByCell=Object.fromEntries(cells.map(cell=>[cell.populationId+'::'+cell.matchMode,cell.roots]));
      return deepFreezeRootManifest({...base,source:normalizedSource,manifestSha256,
        sourceRootRegistrySha256:base.sourceRootRegistrySha256,
        sourceRootReceiptMode:true,sourceRootReceiptRegistry:sourceRegistry,sourceRootReceiptRegistrySha256,
        populationRootReceiptRegistry,populationRootReceiptRegistrySha256,cells,rootsByCell});
    }

    function generateSourceBackedRootMatrixR557({ populationContracts, rootGeneratorVersion = 'r557.1' } = {}) {
      if (!RootSource || typeof RootSource.buildRootClusterManifest !== 'function') {
        fail('R419 requires the maintained R557 simulator-root source generator', 'WPR_V2_R557_SOURCE_GENERATOR_MISSING');
      }
      const bundle = RootSource.buildRootClusterManifest({ populationContracts, rootGeneratorVersion });
      const contractsByCell = new Map();
      for (const descriptor of populationContracts || []) {
        const validated = validatePopulationDomain(descriptor?.contract);
        if (validated.sha256 !== descriptor?.sha256) {
          fail('R557 input population contract differs from its canonical R419 validation result',
            'WPR_V2_POPULATION_CONTRACT_BODY_MISMATCH');
        }
        const key = validated.contract.populationId + '::' + validated.contract.matchMode;
        if (contractsByCell.has(key)) fail('R557 population-contract matrix repeats a cell', 'WPR_V2_ROOT_CELL_DUPLICATE');
        contractsByCell.set(key, validated.contract);
      }
      const { sha256: ignoredSourceManifestSha, ...sourceManifestCore } = bundle.rootClusterManifest;
      const cellsWithContracts = sourceManifestCore.cells.map(cell => {
        const populationContract = contractsByCell.get(cell.populationId + '::' + cell.matchMode);
        if (!populationContract) fail('R557 population-contract matrix omits a generated cell', 'WPR_V2_ROOT_MATRIX_INCOMPLETE');
        return { ...cell, populationContract };
      });
      const manifestCore = { ...sourceManifestCore, cells: cellsWithContracts };
      const rootClusterManifest = deepFreezeRootManifest({
        ...manifestCore, sha256: canonicalSha(manifestCore)
      });
      const cellScenarios = Object.fromEntries(Object.entries(bundle.cellScenarios).map(([key, scenarios]) => [
        key, scenarios.map(scenario => deepFreezeRootManifest({
          ...scenario, rootClusterManifestSha256: rootClusterManifest.sha256
        }))
      ]));
      const validatedRootClusterManifest = validateCrossPopulationRootClusterManifestV2(rootClusterManifest);
      if (validatedRootClusterManifest.sourceRootReceiptMode !== true
          || validatedRootClusterManifest.manifestSha256 !== rootClusterManifest.sha256
          || validatedRootClusterManifest.sourceRootReceiptRegistrySha256 !== bundle.sourceRootReceiptRegistrySha256
          || validatedRootClusterManifest.populationRootReceiptRegistrySha256 !== bundle.populationRootReceiptRegistrySha256) {
        fail('R557 generated matrix does not match its validated six-cell receipt registries',
          'WPR_V2_R557_GENERATED_MATRIX_VALIDATION_MISMATCH');
      }
      return deepFreezeRootManifest({ ...bundle, rootClusterManifest, cellScenarios, validatedRootClusterManifest });
    }

    function validateWprCellRootBindingsV2({
      rootClusterManifest, populationId, matchMode, rows, splitManifest, populationContractSha256,
      requireSourceRootReceipts = false
    } = {}) {
      if (typeof requireSourceRootReceipts !== 'boolean') fail('requireSourceRootReceipts must be boolean');
      const rootManifest = validateCrossPopulationRootClusterManifestV2(rootClusterManifest);
      if (requireSourceRootReceipts && rootManifest.sourceRootReceiptMode !== true) {
        fail('producer-backed WPR cells require R557 receipts', 'WPR_V2_ROOT_RECEIPTS_REQUIRED');
      }
      const cell = rootManifest.cells.find(item =>
        item.populationId === populationId && item.matchMode === matchMode);
      if (!cell) fail('V2 WPR cell is absent from the cross-population root manifest', 'WPR_V2_ROOT_CELL_MISSING');
      if (sha(populationContractSha256, 'WPR cell populationContractSha256') !== cell.populationContractSha256) {
        fail('V2 WPR cell population contract differs from its source-root manifest binding', 'WPR_V2_ROOT_POPULATION_CONTRACT_MISMATCH');
      }
      if (!Array.isArray(rows) || !rows.length) fail('V2 WPR cell rows are required for source-root binding', 'WPR_V2_ROOT_ROWS_MISSING');
      const expectedRoots = new Map(cell.roots.map(root => [root.sourceRootIdentitySha256, root]));
      const finalClusters = new Set(rootManifest.splitManifest.finalTestClusters);
      const expectedFinalRoots = new Set(cell.roots
        .filter(root => finalClusters.has(root.clusterId))
        .map(root => root.sourceRootIdentitySha256));
      const observedRoots = new Set();
      for (let index = 0; index < rows.length; index++) {
        const row = rows[index];
        if (!isRecord(row)) fail('V2 WPR row must be an object', 'WPR_V2_ROOT_ROW_INVALID');
        if (typeof row.simulatorVersion !== 'string' || !row.simulatorVersion.trim()
            || row.simulatorVersion !== rootManifest.source.simulatorVersion) {
          fail('V2 WPR row simulator version is missing, malformed, or differs from the root manifest', 'WPR_V2_ROOT_SIMULATOR_MISMATCH');
        }
        const rootIdentity = sha(row.sourceRootIdentitySha256, 'WPR row sourceRootIdentitySha256');
        const initialStateSha256 = sha(row.initialStateSha256, 'WPR row initialStateSha256');
        const expectedRoot = expectedRoots.get(rootIdentity);
        if (!expectedRoot) fail('V2 WPR row references a source root absent from the six-cell manifest', 'WPR_V2_ROOT_IDENTITY_UNKNOWN');
        if (expectedRoot.initialStateSha256 !== initialStateSha256) {
          fail('V2 WPR row initial-state digest differs from the source-root manifest for this population/mode', 'WPR_V2_ROOT_SNAPSHOT_DIGEST_MISMATCH');
        }
        if (row.cluster !== expectedRoot.clusterId) {
          fail('V2 WPR row cluster differs from the stable cross-population source-root mapping', 'WPR_V2_ROOT_CLUSTER_MAPPING_MISMATCH');
        }
        if (rootManifest.sourceRootReceiptMode === true) {
          if (row.sourceRootReceiptSha256 !== expectedRoot.sourceRootReceiptSha256
              || row.populationRootReceiptSha256 !== expectedRoot.populationRootReceiptSha256
              || !isRecord(row.sourceRootReceipt) || !isRecord(row.populationRootReceipt)
              || canonicalSha(row.sourceRootReceipt)!==canonicalSha(expectedRoot.sourceRootReceipt)
              || canonicalSha(row.populationRootReceipt)!==canonicalSha(expectedRoot.populationRootReceipt)
              || row.seedManifestSha256!==rootManifest.source.seedManifestSha256
              || row.rootGeneratorId!==rootManifest.source.rootGeneratorId
              || row.rootGeneratorVersion!==rootManifest.source.rootGeneratorVersion
              || row.rootGeneratorConfigSha256!==rootManifest.source.rootGeneratorConfigSha256
              || row.populationId!==populationId || row.matchMode!==matchMode
              || row.populationContractSha256!==cell.populationContractSha256
              || row.rootClusterManifestSha256!==rootManifest.manifestSha256
              || row.rootProvenanceStatus!=='source_generated_r557') {
            fail('R557 WPR row does not carry its exact source/population receipts','WPR_V2_ROOT_ROW_RECEIPT_MISMATCH');
          }
          if (expectedRoot.populationRootReceipt.initialStateSha256!==initialStateSha256
              || expectedRoot.populationRootReceipt.populationContractSha256!==cell.populationContractSha256
              || expectedRoot.populationRootReceipt.sourceRootReceiptSha256!==expectedRoot.sourceRootReceipt.sha256) {
            fail('R557 row snapshot and population receipt differ from cell binding','WPR_V2_ROOT_ROW_RECEIPT_BINDING_MISMATCH');
          }
        }
        if (!finalClusters.has(expectedRoot.clusterId)) {
          fail('V2 WPR final-holdout row references a non-final split cluster', 'WPR_V2_ROOT_SPLIT_LEAKAGE');
        }
        observedRoots.add(rootIdentity);
      }
      if (observedRoots.size !== expectedFinalRoots.size
          || [...expectedFinalRoots].some(identity => !observedRoots.has(identity))) {
        fail('V2 WPR final-holdout rows do not cover every source root assigned to final test in this cell', 'WPR_V2_FINAL_ROOT_COVERAGE_MISMATCH');
      }
      const observedClusters = [...new Set(rows.map(row => row.cluster))].sort();
      const split = validateFinalSplitManifestV2(splitManifest, observedClusters);
      if (split.sha256 !== rootManifest.splitManifest.sha256) {
        fail('V2 WPR cell split assignment differs from the shared cross-population split manifest', 'WPR_V2_CROSS_POPULATION_SPLIT_MISMATCH');
      }
      const bindingCore = {
        schema: 'veyra.wpr.v2.cell_root_binding.v1',
        populationId,
        matchMode,
        populationContractSha256: cell.populationContractSha256,
        rootClusterManifestSha256: rootManifest.manifestSha256,
        sourceRootRegistrySha256: rootManifest.sourceRootRegistrySha256,
        splitManifestSha256: split.sha256,
        sourceRootCount: rootManifest.sourceRootCount,
        finalTestRootCount: expectedFinalRoots.size,
        finalTestClusterCount: observedClusters.length,
        rowCount: rows.length,
        ...(rootManifest.sourceRootReceiptMode === true ? {
          sourceRootReceiptRegistrySha256: rootManifest.sourceRootReceiptRegistrySha256,
          populationRootReceiptRegistrySha256: rootManifest.populationRootReceiptRegistrySha256,
          ...(rootManifest.source.rootGeneratorVersion !== 'r557.1'
            ? { rootGeneratorVersion: rootManifest.source.rootGeneratorVersion } : {})
        } : {})
      };
      if (rootManifest.sourceRootReceiptMode !== true) {
        return deepFreezeRootManifest(bindingCore);
      }
      const bindingSha256 = canonicalSha(bindingCore);
      const rowReceipts = rows.map(row => ({
        sourceRootIdentitySha256: sha(row.sourceRootIdentitySha256, 'R557 row sourceRootIdentitySha256'),
        sourceRootReceiptSha256: sha(row.sourceRootReceiptSha256, 'R557 row sourceRootReceiptSha256'),
        populationRootReceiptSha256: sha(row.populationRootReceiptSha256, 'R557 row populationRootReceiptSha256'),
        initialStateSha256: sha(row.initialStateSha256, 'R557 row initialStateSha256')
      })).sort((a,b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
      const rootGeneratorVersion = nonempty(rootManifest.source.rootGeneratorVersion, 'R557 rootGeneratorVersion');
      const cellRunReceiptCore = {
        schema: RootSource.getReceiptSchemas(rootGeneratorVersion).cellRunReceipt,
        ...(rootGeneratorVersion !== 'r557.1' ? { rootGeneratorVersion } : {}),
        populationId,
        matchMode,
        populationContractSha256: cell.populationContractSha256,
        rootClusterManifestSha256: rootManifest.manifestSha256,
        cellBindingSha256: bindingSha256,
        sourceRootReceiptRegistrySha256: rootManifest.sourceRootReceiptRegistrySha256,
        populationRootReceiptRegistrySha256: rootManifest.populationRootReceiptRegistrySha256,
        rowReceiptSetSha256: canonicalSha(rowReceipts),
        rowCount: rowReceipts.length
      };
      const cellRunReceipt = { ...cellRunReceiptCore, sha256: canonicalSha(cellRunReceiptCore) };
      return deepFreezeRootManifest({ ...bindingCore, sha256: bindingSha256, cellRunReceipt });
    }

    function validateWprCellEvidenceV2({ populationId, matchMode, rows, splitManifest, rootClusterManifest,
      supportedClassIds = V2_REQUIRED_CLASS_IDS, artifactHashes, evaluationManifest,
      requireSourceRootReceipts = true } = {}) {
      if (requireSourceRootReceipts !== true) {
        fail('V2 WPR evidence evaluation requires simulator-produced R557 source-root receipts', 'WPR_V2_ROOT_RECEIPTS_REQUIRED');
      }
      const requiredPopulationIds = new Set([
        'engine_vs_defense_ai','engine_plus_game_ai_teammates_vs_defense_ai','engine_vs_engine'
      ]);
      if (!requiredPopulationIds.has(populationId) || !['1v1','5v5'].includes(matchMode)) {
        fail('V2 WPR cell has an unsupported population or mode', 'WPR_V2_POPULATION_CELL_INVALID');
      }
      if (!Array.isArray(supportedClassIds) || supportedClassIds.length !== 12
          || new Set(supportedClassIds).size !== 12 || V2_REQUIRED_CLASS_IDS.some(id => !supportedClassIds.includes(id))) {
        fail('V2 WPR cell must declare the complete 12-class supported roster', 'WPR_V2_CLASS_MATRIX_INCOMPLETE');
      }
      const validatedRows = validateV2WprRows(rows).map((row, index) => {
        const original = rows[index];
        if (typeof original.classId !== 'string' || !supportedClassIds.includes(original.classId)
            || !Number.isFinite(original.rawP) || original.rawP < 0 || original.rawP > 1) {
          fail(`V2 WPR row ${index} requires a supported classId and raw probability in [0,1]`, 'WPR_V2_RAW_OR_CLASS_DATA_MISSING');
        }
        return { ...row, classId: original.classId, rawP: Math.min(1 - 1e-6, Math.max(1e-6, original.rawP)) };
      });
      const clusters = [...new Set(validatedRows.map(row => row.cluster))].sort();
      const positives = validatedRows.reduce((sum, row) => sum + row.y, 0);
      const negatives = validatedRows.length - positives;
      // Verify producer provenance before statistical eligibility so an
      // undersized sample cannot short-circuit the source/cell trust boundary.
      const rootBinding = validateWprCellRootBindingsV2({
        rootClusterManifest, populationId, matchMode, rows,
        splitManifest, populationContractSha256: artifactHashes?.populationContract,
        requireSourceRootReceipts
      });
      const split = validateFinalSplitManifestV2(splitManifest, clusters);
      if (split.sha256 !== rootBinding.splitManifestSha256) {
        fail('V2 WPR cell split digest differs from its source-root binding', 'WPR_V2_CROSS_POPULATION_SPLIT_MISMATCH');
      }
      if (validatedRows.length < V2_WPR_THRESHOLDS.minOutcomes
          || clusters.length < V2_WPR_THRESHOLDS.minClusters
          || positives < V2_WPR_THRESHOLDS.minPositive || negatives < V2_WPR_THRESHOLDS.minNegative) {
        fail('V2 WPR cell misses the total outcome, root-cluster, or binary-class sample floor', 'WPR_V2_SAMPLE_FLOOR_NOT_MET');
      }
      const classEvidence = supportedClassIds.map(classId => {
        const classRows = rows.filter(row => row.classId === classId);
        const classClusters = new Set(classRows.map(row => row.cluster));
        return { classId, outcomes: classRows.length, rootClusters: classClusters.size,
          pass: classRows.length >= V2_WPR_THRESHOLDS.minPerClassOutcomes
            && classClusters.size >= V2_WPR_THRESHOLDS.minPerClassClusters };
      });
      if (classEvidence.some(row => !row.pass)) fail('V2 WPR cell misses at least one per-class outcome or root-cluster floor', 'WPR_V2_CLASS_SAMPLE_FLOOR_NOT_MET');
      for (const key of V2_REQUIRED_ARTIFACT_HASHES) {
        if (!isRecord(artifactHashes) || !isV2Sha256(artifactHashes[key])) {
          fail(`V2 WPR artifact hash ${key} is missing or invalid`, 'WPR_V2_ARTIFACT_HASH_MISSING');
        }
      }
      if (artifactHashes.rootClusterManifest !== rootBinding.rootClusterManifestSha256) {
        fail('V2 WPR artifact rootClusterManifest hash differs from the verified cross-population manifest', 'WPR_V2_ROOT_MANIFEST_ARTIFACT_MISMATCH');
      }
      const requiredManifestFlags = {
        finalTestNaturalPrevalence: true,
        finalTestReweighted: false,
        calibrationTouchedFinalTest: false,
        postHocBinSelection: false,
        rootDuplicateInflation: false,
        rawAndCalibratedMetricsBothRequired: true
      };
      for (const [key, expected] of Object.entries(requiredManifestFlags)) {
        if (evaluationManifest?.[key] !== expected) fail(`V2 evaluation manifest flag ${key} must equal ${expected}`, 'WPR_V2_EVALUATION_MANIFEST_INVALID');
      }
      return Object.freeze({ populationId, matchMode, outcomeCount: validatedRows.length,
        positiveOutcomes: positives, negativeOutcomes: negatives, rootClusterCount: clusters.length,
        classEvidence: Object.freeze(classEvidence), splitManifest: split,
        rootClusterBinding: rootBinding, rootClusterManifestSha256: rootBinding.rootClusterManifestSha256,
        artifactHashes: Object.freeze({ ...artifactHashes }),
        evaluationManifest: Object.freeze({ ...requiredManifestFlags }), rows: validatedRows });
    }

    function evaluateWprCellV2(input, { bootstrapReplicates = V2_WPR_THRESHOLDS.bootstrapReplicates,
      bootstrapSeed = 'veyra-locked05-wpr-v2-final-holdout' } = {}) {
      const evidence = validateWprCellEvidenceV2(input);
      const subgroupEvidence = evaluateWprSubgroupsV2({ predeclaredStrataIds: input.predeclaredStrataIds,
        subgroups: input.subgroups, subgroupManifest: input.subgroupManifest,
        finalHoldoutSplitSha256: evidence.splitManifest.sha256 });
      if (!subgroupEvidence.qualified) fail('V2 WPR subgroup robustness requirements are not met', 'WPR_V2_SUBGROUP_QUALIFICATION_FAILED');
      if (bootstrapReplicates !== V2_WPR_THRESHOLDS.bootstrapReplicates) {
        fail('V2 final WPR evaluation requires exactly 20,000 cluster-bootstrap replicates', 'WPR_V2_BOOTSTRAP_COUNT_NOT_FINAL');
      }
      const calibratedMetrics = summarizeWprMetricsV2(evidence.rows);
      const rawMetrics = summarizeWprMetricsV2(evidence.rows.map(row => ({ y: row.y, p: row.rawP, cluster: row.cluster })));
      if (!calibratedMetrics.calibrationFitConverged || !rawMetrics.calibrationFitConverged) {
        fail('V2 raw or calibrated logistic calibration diagnostic did not converge', 'WPR_V2_CALIBRATION_DIAGNOSTIC_INCOMPLETE');
      }
      if (!Number.isFinite(calibratedMetrics.maxAbsCalibrationGap50)) {
        fail('V2 final holdout has no preregistered 50-bin calibration gap with at least 1,000 outcomes', 'WPR_V2_CALIBRATION_GAP_BIN_UNAVAILABLE');
      }
      if (calibratedMetrics.adaptive20Binning?.effectiveBinCount !== 20
          || calibratedMetrics.adaptive50Binning?.effectiveBinCount !== 50) {
        fail('V2 final holdout must support all 20/50 adaptive equal-frequency bins without splitting equal predictions',
          'WPR_V2_ADAPTIVE_BIN_COUNT_INSUFFICIENT');
      }
      const bootstrap = clusterBootstrapWprV2(evidence.rows, { replicates: bootstrapReplicates, seed: bootstrapSeed });
      const bootstrapComplete = hasCompleteWprQualificationBootstrapV2(bootstrap);
      if (!bootstrapComplete) fail('V2 WPR bootstrap did not produce all required finite confidence bounds', 'WPR_V2_BOOTSTRAP_INCOMPLETE');
      return Object.freeze({ schema: 'veyra.wpr.v2.cell_evaluation.v1', populationId: evidence.populationId,
        matchMode: evidence.matchMode, sampleEvidence: Object.freeze({ status: 'valid', outcomeCount: evidence.outcomeCount,
          positiveOutcomes: evidence.positiveOutcomes, negativeOutcomes: evidence.negativeOutcomes,
          rootClusterCount: evidence.rootClusterCount, classEvidence: evidence.classEvidence,
          splitManifestSha256: evidence.splitManifest.sha256,
          rootClusterManifestSha256: evidence.rootClusterManifestSha256,
          rootClusterBinding: evidence.rootClusterBinding, artifactHashes: evidence.artifactHashes }),
        rawMetrics, calibratedMetrics, metrics: calibratedMetrics, bootstrap, subgroupEvidence,
        qualification: Object.freeze({ sourceAuthenticated: false, liveMatchQualified: false,
          wprQualified: false, finalEngineQualified: false, productionSubmissionQualified: false }) });
    }

    function subgroupManifestSha256V2(core) {
      if (!isRecord(core)) fail('V2 subgroup manifest core must be an object', 'WPR_V2_SUBGROUP_MANIFEST_INVALID');
      return canonicalSha(core);
    }

    function evaluateWprSubgroupsV2({ predeclaredStrataIds, subgroups, subgroupManifest,
      finalHoldoutSplitSha256 } = {}) {
      if (!Array.isArray(predeclaredStrataIds) || !predeclaredStrataIds.length
          || predeclaredStrataIds.some(id => typeof id !== 'string' || !id.trim())
          || new Set(predeclaredStrataIds).size !== predeclaredStrataIds.length) {
        fail('V2 subgroup IDs must be predeclared, nonempty and unique', 'WPR_V2_SUBGROUP_IDS_INVALID');
      }
      if (!Array.isArray(subgroups) || subgroups.length !== predeclaredStrataIds.length) {
        fail('V2 subgroup results must cover every predeclared stratum exactly once', 'WPR_V2_SUBGROUP_COVERAGE_INCOMPLETE');
      }
      const ids = subgroups.map(group => group?.stratumId);
      if (new Set(ids).size !== ids.length || ids.some(id => !predeclaredStrataIds.includes(id))) {
        fail('V2 subgroup results contain duplicates or post-hoc strata', 'WPR_V2_SUBGROUP_COVERAGE_INVALID');
      }
      const sortedIds = [...predeclaredStrataIds].sort();
      const core = { predeclaredStrataIds: sortedIds, finalHoldoutSplitSha256,
        predeclaredBeforeFinalHoldout: true, allApplicableStrataEnumerated: true, noPostHocMerging: true };
      if (!isV2Sha256(finalHoldoutSplitSha256) || subgroupManifest?.predeclaredBeforeFinalHoldout !== true
          || subgroupManifest?.allApplicableStrataEnumerated !== true || subgroupManifest?.noPostHocMerging !== true
          || subgroupManifest?.sha256 !== canonicalSha(core)) {
        fail('V2 subgroup manifest is not bound to the predeclared strata and final holdout split', 'WPR_V2_SUBGROUP_MANIFEST_DIGEST_MISMATCH');
      }
      const results = subgroups.map(group => {
        if (!Array.isArray(group.rows) || !group.rows.length) fail(`V2 subgroup ${group.stratumId} has no rows`, 'WPR_V2_SUBGROUP_ROWS_MISSING');
        const rowIds = group.rows.map(row => row?.observationId);
        if (rowIds.some(id => typeof id !== 'string' || !id.trim()) || new Set(rowIds).size !== rowIds.length) {
          fail(`V2 subgroup ${group.stratumId} requires unique immutable observation IDs`, 'WPR_V2_SUBGROUP_ROW_ID_INVALID');
        }
        for (const row of group.rows) {
          if (!Number.isFinite(row.rawP) || row.rawP < 0 || row.rawP > 1) {
            fail(`V2 subgroup ${group.stratumId} requires raw pre-calibration probabilities`, 'WPR_V2_SUBGROUP_RAW_PROBABILITY_MISSING');
          }
        }
        const rows = validateV2WprRows(group.rows);
        const rootClusters = new Set(rows.map(row => row.cluster)).size;
        const positives = rows.reduce((sum, row) => sum + row.y, 0);
        const negatives = rows.length - positives;
        const metrics = summarizeWprMetricsV2(rows);
        const rawMetrics = summarizeWprMetricsV2(rows.map((row,index) => ({
          y: row.y, p: group.rows[index].rawP, cluster: row.cluster
        })));
        const eligible = rows.length >= 5000 && rootClusters >= 500;
        if (!eligible) return Object.freeze({ stratumId: group.stratumId, status: 'descriptive_only',
          eligible: false, qualified: null, outcomeCount: rows.length, rootClusterCount: rootClusters,
          positives, negatives, prevalence: metrics.prevalence, metrics, rawMetrics, bootstrap: null,
          reason: 'stratum is below the 5,000-outcome or 500-root-cluster qualification floor' });
        if (positives === 0 || negatives === 0) {
          return Object.freeze({ stratumId: group.stratumId, status: 'not_estimable',
            eligible: true, qualified: false, pointPass: false, confidencePass: false,
            outcomeCount: rows.length, rootClusterCount: rootClusters, positives, negatives,
            prevalence: metrics.prevalence, aucApplicable: false, metrics, rawMetrics, bootstrap: null,
            reasonCode: 'single_class_outcomes',
            reason: 'stratum has only one terminal outcome class; prevalence-baseline skill and discrimination cannot be estimated' });
        }
        if (!metrics.calibrationFitConverged || !rawMetrics.calibrationFitConverged) {
          return Object.freeze({ stratumId: group.stratumId, status: 'not_estimable',
            eligible: true, qualified: false, pointPass: false, confidencePass: false,
            outcomeCount: rows.length, rootClusterCount: rootClusters, positives, negatives,
            prevalence: metrics.prevalence, metrics, rawMetrics, bootstrap: null,
            reasonCode: 'calibration_diagnostic_not_estimable',
            reason: 'raw or calibrated scores do not support a finite calibration slope/intercept fit; retain descriptive metrics but do not run an uninformative cluster bootstrap' });
        }
        const aucApplicable = positives >= 500 && negatives >= 500;
        const bootstrap = clusterBootstrapWprV2(rows, { replicates: V2_WPR_THRESHOLDS.bootstrapReplicates,
          seed: `veyra-locked05-wpr-v2-subgroup-${group.stratumId}` });
        const bootstrapComplete = hasCompleteWprQualificationBootstrapV2(bootstrap);
        const pointPass = metrics.calibrationFitConverged && rawMetrics.calibrationFitConverged
          && metrics.eceFixed20 <= 0.010
          && metrics.brierSkillScore >= 0.85
          && metrics.logLossSkillScore >= 0.80
          && (!aucApplicable || metrics.rocAuc >= 0.970)
          && Number.isFinite(metrics.calibrationSlope)
          && metrics.calibrationSlope >= 0.90 && metrics.calibrationSlope <= 1.10;
        // Subgroup intervals are mandatory evidence and are published, while
        // qualification floors remain the explicit preregistered point limits.
        const confidencePass = bootstrapComplete;
        return Object.freeze({ stratumId: group.stratumId, status: pointPass && confidencePass ? 'qualified' : 'failed',
          eligible: true, qualified: pointPass && confidencePass, pointPass, confidencePass, bootstrapComplete,
          outcomeCount: rows.length, rootClusterCount: rootClusters, positives, negatives,
          prevalence: metrics.prevalence, aucApplicable, metrics, rawMetrics, bootstrap });
      });
      const eligibleGroups = results.filter(group => group.eligible);
      return Object.freeze({ schema: 'veyra.wpr.v2.subgroup_evaluation.v1', status: 'complete',
        qualified: eligibleGroups.length > 0 && eligibleGroups.every(group => group.qualified === true),
        predeclaredStrataIds: Object.freeze(sortedIds), eligibleStrataCount: eligibleGroups.length,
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
      const pointLimits = V2_WPR_THRESHOLDS.point;
      const confidenceLimits = V2_WPR_THRESHOLDS.confidence;
      const add = (cell, key, direction, pointThreshold, confidenceThreshold, suffix = '') => {
        const id = `${cell.populationId}:${cell.matchMode}:${key}${suffix}`;
        const metrics = cell.metrics || cell.calibratedMetrics;
        const samples = cell.bootstrap?.samples?.[key];
        const interval = cell.bootstrap?.intervals?.[key];
        const enoughBootstrap = cell.bootstrap?.replicatesRequested === V2_WPR_THRESHOLDS.bootstrapReplicates
          && cell.bootstrap?.validReplicates >= cell.bootstrap?.minimumValidReplicates
          && Array.isArray(samples) && samples.length >= cell.bootstrap.minimumValidReplicates;
        if (!metrics || !Number.isFinite(metrics[key]) || !enoughBootstrap || !interval
            || !Number.isFinite(interval.lower99) || !Number.isFinite(interval.upper99)) {
          tests.push({ id, key, pointPass: false, confidenceBoundPass: false, pValue: 1, reason: 'missing metric, sample floor, 20,000-replicate bootstrap or finite 99% bound' });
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
        const sampleEvidenceValid = cell.sampleEvidence?.status === 'valid'
          && cell.sampleEvidence.outcomeCount >= V2_WPR_THRESHOLDS.minOutcomes
          && cell.sampleEvidence.rootClusterCount >= V2_WPR_THRESHOLDS.minClusters
          && cell.sampleEvidence.positiveOutcomes >= V2_WPR_THRESHOLDS.minPositive
          && cell.sampleEvidence.negativeOutcomes >= V2_WPR_THRESHOLDS.minNegative
          && Array.isArray(cell.sampleEvidence.classEvidence) && cell.sampleEvidence.classEvidence.length === 12
          && cell.sampleEvidence.classEvidence.every(row => row.pass === true)
          && cell.subgroupEvidence?.status === 'complete'
          && cell.subgroupEvidence?.qualified === true;
        sampleEvidenceByCell.set(`${cell.populationId}:${cell.matchMode}`, sampleEvidenceValid);
        for (const key of ['eceFixed20','eceFixed50','eceAdaptive20','eceAdaptive50','brier','logLoss','absCalibrationIntercept']) {
          add(cell, key, 'upper', pointLimits[key], confidenceLimits[key]);
        }
        add(cell, 'maxAbsCalibrationGap50', 'upper', pointLimits.maxAbsCalibrationGap50, pointLimits.maxAbsCalibrationGap50);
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
        const pointPass = pointTests.length === 14 && evidencePass && pointTests.every(test => test.pointPass);
        const confidencePass = pointTests.length === 14 && evidencePass && pointTests.every(test =>
          test.confidenceBoundPass && test.adjusted99Pass);
        return { populationId: cell.populationId, matchMode: cell.matchMode, sampleEvidencePass: evidencePass,
          pointPass, confidencePass, qualified: pointPass && confidencePass };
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
      if (!calibration) fail('population-bound runtime WPR requires a bound cross-fitted calibration artifact', 'WPR_CALIBRATION_MISSING');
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
        simulatorIdentity: domain.identityBound ? domain.contract.simulatorIdentity : null,
        simulatorTrainingBinding: Object.freeze({
          modelVersion: boundModel.model.version,
          trainingBoundField: domain.identityBound ? 'full_r173_semantic_identity_v1' : 'simulatorVersion',
          exactSimulatorSourceIdentityBoundToTraining: domain.identityBound
        }),
        evaluate(observation, context = {}) {
          if (!isRecord(context.controllerCounts) || !isRecord(context.startingAliveCounts)
              || context.populationContractSha256 !== domain.sha256
              || context.matchMode !== domain.contract.matchMode
              || canonicalSha(context.controllerCounts) !== canonicalSha(domain.contract.controllerCounts)
              || canonicalSha(context.startingAliveCounts) !== canonicalSha(domain.contract.startingAliveCounts)) {
            fail('runtime observation is outside this WPR model population domain', 'WPR_RUNTIME_POPULATION_MISMATCH');
          }
          if (domain.identityBound) {
            let runtimeSimulatorIdentity;
            try {
              runtimeSimulatorIdentity = EngineSimulatorIdentity.validateSimulatorIdentity(
                context.simulatorIdentity, 'runtime.simulatorIdentity'
              );
            } catch (_) {
              fail('R419 v2 runtime observations require the exact full R173 simulator identity',
                'WPR_RUNTIME_SIMULATOR_IDENTITY_REQUIRED');
            }
            if (!EngineSimulatorIdentity.sameSimulatorIdentity(
              runtimeSimulatorIdentity, domain.contract.simulatorIdentity
            )) {
              fail('runtime simulator identity differs from the bound R419 v2 training identity',
                'WPR_RUNTIME_SIMULATOR_IDENTITY_MISMATCH');
            }
          } else if (Object.prototype.hasOwnProperty.call(context, 'simulatorIdentity')) {
            fail('R419 v1 runtime cannot claim a full simulator training identity',
              'WPR_RUNTIME_SIMULATOR_IDENTITY_VERSION_MISMATCH');
          }
          const features = featureProvider(observation, context);
          const probability = applyCalibration(Learning.predictWpr(boundModel.model, features), calibration);
          return Object.freeze({ probability, populationId: domain.contract.populationId,
            populationContractSha256: domain.sha256, modelSha256: boundModel.model.modelSha256,
            qualification: 'population_bound_probability; source_match_qualification_remains_separate' });
        }
      });
    }
  

    const CANDIDATE_CONTINUATION_POPULATION_SCHEMA = 'veyra.wpr.candidate_continuation_population.r419.v4';
    const CANDIDATE_CONTINUATION_ROW_SCHEMA = 'veyra.wpr.candidate_continuation_training_row.r419.v4';
    const CANDIDATE_CONTINUATION_TARGET = 'policy_side_win_conditional_on_non_draw_at_candidate_continuation';
    const CANDIDATE_CONTINUATION_SPLIT_MANIFEST_SCHEMA = 'veyra.wpr.candidate_continuation_split_manifest.r419.v1';
    const CANDIDATE_CONTINUATION_RECEIPT_SCHEMA = 'veyra.strategic_move.candidate_continuation_receipt.r824.v3';

    function continuationExactFields(value, fields, label) {
      if (!isRecord(value) || Object.keys(value).sort().join('|') !== fields.slice().sort().join('|')) {
        fail(label + ' must contain exactly: ' + fields.join(', '), 'WPR_CONTINUATION_CONTRACT_INVALID');
      }
    }

    function validateCandidateContinuationPopulationContract(contract) {
      continuationExactFields(contract, [
        'schema', 'target', 'labelSource', 'drawTreatment', 'receiptSchema',
        'rootActionSemantics', 'targetPolicySemantics', 'policyIdentitySource',
        'basePopulationContract', 'basePopulationContractSha256',
        'featureProviderIdentity', 'featureProviderIdentitySha256', 'featureNames',
        'utilityEvaluatorIdentity', 'rolloutConfigurationSha256',
        'branchGrouping', 'minimumIndependentMatchClusters'
      ], 'candidateContinuationPopulationContract');
      if (contract.schema !== CANDIDATE_CONTINUATION_POPULATION_SCHEMA
          || contract.target !== CANDIDATE_CONTINUATION_TARGET
          || contract.labelSource !== 'r824_same_process_simulator_terminal_state_outcome'
          || contract.drawTreatment !== 'excluded_from_binary_fit_and_binary_metrics'
          || contract.rootActionSemantics !== 'exogenous_verified_candidate_not_policy_selected'
          || contract.targetPolicySemantics !== 'controlled_actor_continuation_policy_after_root_action'
          || contract.policyIdentitySource !== 'r824_rollout_configuration.continuationPolicyIdentity'
          || contract.receiptSchema !== CANDIDATE_CONTINUATION_RECEIPT_SCHEMA
          || contract.branchGrouping !== 'source_match_cluster_shared_across_candidate_branches_and_roots') {
        fail('candidate-continuation target/population semantics are unsupported',
          'WPR_CONTINUATION_TARGET_CONTRACT_INVALID');
      }
      const base = validatePopulationDomain(contract.basePopulationContract);
      if (!base.identityBound || base.contract.schema !== SCHEMA_V2
          || sha(contract.basePopulationContractSha256, 'basePopulationContractSha256') !== base.sha256) {
        fail('candidate-continuation WPR requires an exact full-simulator-identity R419 v2 base population',
          'WPR_CONTINUATION_BASE_POPULATION_INVALID');
      }
      const provider = contract.featureProviderIdentity;
      continuationExactFields(provider, ['schema', 'id', 'version', 'configSha256', 'sourceSha256'],
        'featureProviderIdentity');
      if (provider.schema !== 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1'
          || !nonempty(provider.id, 'featureProviderIdentity.id')
          || !nonempty(provider.version, 'featureProviderIdentity.version')) {
        fail('candidate-continuation feature provider identity is unsupported',
          'WPR_CONTINUATION_FEATURE_PROVIDER_INVALID');
      }
      sha(provider.configSha256, 'featureProviderIdentity.configSha256');
      sha(provider.sourceSha256, 'featureProviderIdentity.sourceSha256');
      if (sha(contract.featureProviderIdentitySha256, 'featureProviderIdentitySha256') !== canonicalSha(provider)) {
        fail('candidate-continuation feature-provider digest mismatch',
          'WPR_CONTINUATION_FEATURE_PROVIDER_MISMATCH');
      }
      if (!Array.isArray(contract.featureNames) || !contract.featureNames.length
          || contract.featureNames.some(name => typeof name !== 'string' || !name.trim())
          || new Set(contract.featureNames).size !== contract.featureNames.length) {
        fail('candidate-continuation featureNames must be unique nonempty names',
          'WPR_CONTINUATION_FEATURE_SCHEMA_INVALID');
      }
      continuationExactFields(contract.utilityEvaluatorIdentity,
        ['id', 'version', 'configSha256', 'sourceSha256'], 'utilityEvaluatorIdentity');
      nonempty(contract.utilityEvaluatorIdentity.id, 'utilityEvaluatorIdentity.id');
      nonempty(contract.utilityEvaluatorIdentity.version, 'utilityEvaluatorIdentity.version');
      sha(contract.utilityEvaluatorIdentity.configSha256, 'utilityEvaluatorIdentity.configSha256');
      sha(contract.utilityEvaluatorIdentity.sourceSha256, 'utilityEvaluatorIdentity.sourceSha256');
      sha(contract.rolloutConfigurationSha256, 'rolloutConfigurationSha256');
      if (!Number.isSafeInteger(contract.minimumIndependentMatchClusters)
          || contract.minimumIndependentMatchClusters < 5) {
        fail('minimumIndependentMatchClusters must be an integer >= 5',
          'WPR_CONTINUATION_CLUSTER_FLOOR_INVALID');
      }
      const normalized = Object.freeze({
        schema: CANDIDATE_CONTINUATION_POPULATION_SCHEMA,
        target: CANDIDATE_CONTINUATION_TARGET,
        labelSource: 'r824_same_process_simulator_terminal_state_outcome',
        drawTreatment: 'excluded_from_binary_fit_and_binary_metrics',
        rootActionSemantics: 'exogenous_verified_candidate_not_policy_selected',
        targetPolicySemantics: 'controlled_actor_continuation_policy_after_root_action',
        policyIdentitySource: 'r824_rollout_configuration.continuationPolicyIdentity',
        receiptSchema: CANDIDATE_CONTINUATION_RECEIPT_SCHEMA,
        basePopulationContract: base.contract,
        basePopulationContractSha256: base.sha256,
        featureProviderIdentity: Object.freeze({ ...provider }),
        featureProviderIdentitySha256: canonicalSha(provider),
        featureNames: Object.freeze(contract.featureNames.slice()),
        utilityEvaluatorIdentity: Object.freeze({ ...contract.utilityEvaluatorIdentity }),
        rolloutConfigurationSha256: contract.rolloutConfigurationSha256.toLowerCase(),
        branchGrouping: 'source_match_cluster_shared_across_candidate_branches_and_roots',
        minimumIndependentMatchClusters: contract.minimumIndependentMatchClusters
      });
      return Object.freeze({ contract: normalized, sha256: canonicalSha(normalized), basePopulation: base });
    }


    function candidateContinuationManifestClusterIds(splitManifest) {
      const fields = ['trainingClusters', 'modelSelectionClusters', 'calibrationClusters', 'finalTestClusters'];
      // The observed cluster universe is a set. Deliberate role overlap remains
      // visible in the role arrays and is rejected by the split validator.
      return sortedUnique(fields.flatMap(field => Array.isArray(splitManifest?.[field])
        ? splitManifest[field] : []));
    }

    // Training-only ingestion path: callers provide original same-process R824
    // receipt objects and their full expected bindings. The adapter creates
    // each immutable row; no serialized or caller-authored row can cross this
    // boundary. It intentionally does not fit or calibrate a continuation model.
    function createCandidateContinuationTrainingRows(input = {}) {
      continuationExactFields(input, [
        'developmentReceiptEntries', 'receiptValidator', 'populationContract', 'splitManifest',
        'featureProvider', 'featureProviderIdentity', 'featureProviderIdentitySha256', 'featureNames'
      ], 'candidateContinuationDevelopmentReceiptInput');
      const {
        developmentReceiptEntries,
        receiptValidator,
        populationContract,
        splitManifest,
        featureProvider,
        featureProviderIdentity,
        featureProviderIdentitySha256,
        featureNames
      } = input;
      if (!Array.isArray(developmentReceiptEntries) || developmentReceiptEntries.length === 0) {
        fail('candidate-continuation R824 development receipt entries are required',
          'WPR_CONTINUATION_RECEIPT_ENTRIES_REQUIRED');
      }
      const manifestClusterIds = candidateContinuationManifestClusterIds(splitManifest);
      const split = validateCandidateContinuationSplitManifest(
        splitManifest, manifestClusterIds, populationContract
      );
      const developmentClusters = new Set([
        ...split.trainingClusters,
        ...split.modelSelectionClusters,
        ...split.calibrationClusters
      ]);
      const rows = developmentReceiptEntries.map((entry, index) => {
        const label = 'candidateContinuationDevelopmentReceiptEntries[' + index + ']';
        continuationExactFields(entry, ['receipt', 'expectedBindings'], label);
        // Explicit synthetic provenance is a one-way rejection signal. It
        // cannot admit anything, and keeps fixture-only receipts from needing
        // a materialized match identity before their evidence class is rejected.
        if (entry.receipt?.syntheticOnly === true) {
          fail(label + ' is synthetic-only and cannot enter the R419 development receipt intake',
            'WPR_RUNTIME_CANDIDATE_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED');
        }
        const sourceWorld = entry.expectedBindings?.sourceWorldIdentity;
        const materialization = sourceWorld?.scenarioMaterializationIdentity;
        const syntheticFixtureWorld = isRecord(sourceWorld)
          && sourceWorld.evidenceClass === 'simulator_assumption'
          && sourceWorld.knownnessSha256 === null
          && typeof sourceWorld.evidenceRef === 'string'
          && sourceWorld.evidenceRef.startsWith('fixture://')
          && materialization === null;
        if (syntheticFixtureWorld) {
          fail(label + ' is a synthetic fixture world and cannot enter R419 development receipt intake',
            'WPR_RUNTIME_CANDIDATE_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED');
        }
        if (!isRecord(materialization) || typeof materialization.matchId !== 'string'
            || !materialization.matchId.trim()) {
          fail(label + ' requires the source-match materialization identity before row creation',
            'WPR_CONTINUATION_SOURCE_MATCH_MISMATCH');
        }
        const sourceMatchIdSha256 = canonicalSha({
          schema: 'veyra.wpr.candidate_continuation_source_match_id.r419.v1',
          matchId: materialization.matchId
        });
        const sourceMatchClusterId = canonicalSha({
          schema: 'veyra.wpr.candidate_continuation_source_match_cluster.r419.v1',
          sourceMatchIdSha256
        });
        if (!developmentClusters.has(sourceMatchClusterId)) {
          fail(label + ' is not assigned to a training, model-selection or calibration cluster; final-test receipt materialization is forbidden in the development path',
            'WPR_CONTINUATION_FINAL_TEST_RECEIPT_FORBIDDEN');
        }
        return CandidateContinuationTrainingRows.createCandidateContinuationTrainingRow({
          receipt: entry.receipt,
          expectedBindings: entry.expectedBindings,
          receiptValidator,
          populationContract,
          featureProvider,
          featureProviderIdentity,
          featureProviderIdentitySha256,
          featureNames
        });
      });
      return Object.freeze(rows.slice());
    }

    function prepareCandidateContinuationWprTrainingCohort(input = {}) {
      continuationExactFields(input, [
        'developmentReceiptEntries', 'receiptValidator', 'populationContract', 'splitManifest',
        'featureProvider', 'featureProviderIdentity', 'featureProviderIdentitySha256', 'featureNames'
      ], 'candidateContinuationDevelopmentCohortInput');
      const rows = createCandidateContinuationTrainingRows(input);
      const cohort = validateCandidateContinuationTrainingRows(rows, input.populationContract, {
        splitManifest: input.splitManifest
      });
      return Object.freeze({
        schema: 'veyra.wpr.candidate_continuation_development_cohort.r419.v2',
        target: CANDIDATE_CONTINUATION_TARGET,
        status: 'authenticated_development_continuation_cohort_validated',
        rows,
        splitManifest: cohort.splitManifest,
        splitManifestSha256: cohort.splitManifestSha256,
        cohort,
        trainingEligible: cohort.trainingEligible,
        modelStatus: 'not_fitted_development_only',
        calibrationStatus: 'not_fitted_development_calibration_not_qualified',
        scoringAvailable: false
      });
    }

    function validateCandidateContinuationDevelopmentRowsCore(rows, populationContract, {
      allowSyntheticFixtures = false
    } = {}) {
      const domain = validateCandidateContinuationPopulationContract(populationContract);
      if (!Array.isArray(rows) || !rows.length) fail('candidate-continuation rows are required',
        'WPR_CONTINUATION_ROWS_REQUIRED');
      const contract = domain.contract, base = domain.basePopulation;
      const fields = [
        'schema', 'target', 'labelSource', 'receiptSchema', 'rootActionSemantics', 'targetPolicySemantics',
        'policyIdentitySource', 'receiptSha256', 'syntheticOnly',
        'terminalOutcome', 'terminalOutcomeSide', 'terminalOutcomeIdentity', 'terminalStateSha256',
        'sourceMatchIdSha256', 'sourceMatchClusterId', 'populationContractSha256',
        'populationId', 'matchMode', 'policyIdentity', 'rootDecisionPointIdentity',
        'rootDecisionPointSha256', 'rootCandidateSetIdentity', 'candidateHandle',
        'rootActionSha256', 'verifiedRootActionSha256', 'sourceWorldIdentity', 'opponentPolicyIdentity',
        'simulatorIdentity', 'rolloutConfigurationSha256', 'utilityEvaluatorIdentity',
        'continuationDecisionPointIdentity', 'continuationCursor',
        'continuationObservationSha256', 'continuationObservation', 'featureCutoff',
        'postDecisionOutcomeIncluded', 'featureProviderIdentity',
        'featureProviderIdentitySha256', 'featureNames', 'features'
      ];
      const matchClusters = new Map(), rootMatches = new Map(), rootCandidates = new Map();
      // A world ID is stable only within its exact root decision point. Keep
      // both the source label and semantic state identity distinct: labels are
      // used for receipt joins, while state+knownness prevents aliases from
      // multiplying one scenario in the development cohort.
      const worldIdentityByRootAndId = new Map();
      const worldIdByRootAndSemanticState = new Map();
      const receipts = new Set(), cells = new Map();
      const outcomes = { policySideWin: 0, opponentSideWin: 0, draw: 0 };
      const decisiveClusters = new Set();
      let syntheticFixtureCount = 0;
      const identity = (value, label, sourceBound = false) => {
        continuationExactFields(value, sourceBound
          ? ['id', 'version', 'configSha256', 'sourceSha256']
          : ['id', 'version', 'configSha256'], label);
        return {
          id: nonempty(value.id, label + '.id'),
          version: nonempty(value.version, label + '.version'),
          configSha256: sha(value.configSha256, label + '.configSha256'),
          ...(sourceBound ? { sourceSha256: sha(value.sourceSha256, label + '.sourceSha256') } : {})
        };
      };
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i], label = 'candidateContinuationRows[' + i + ']';
        continuationExactFields(row, fields, label);
        if (row.schema !== CANDIDATE_CONTINUATION_ROW_SCHEMA
            || row.target !== CANDIDATE_CONTINUATION_TARGET
            || row.labelSource !== contract.labelSource
            || row.receiptSchema !== CANDIDATE_CONTINUATION_RECEIPT_SCHEMA
            || row.rootActionSemantics !== contract.rootActionSemantics
            || row.targetPolicySemantics !== contract.targetPolicySemantics
            || row.policyIdentitySource !== contract.policyIdentitySource
            || typeof row.syntheticOnly !== 'boolean') {
          fail(label + ' schema/target/receipt contract is invalid', 'WPR_CONTINUATION_ROW_INVALID');
        }
        if (!row.syntheticOnly) {
          CandidateContinuationTrainingRows.validateCandidateContinuationTrainingRowIdentity(row);
        }
        if (row.syntheticOnly) {
          syntheticFixtureCount++;
          if (!allowSyntheticFixtures) fail(label + ' is synthetic-only and cannot enter training/calibration',
            'WPR_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED');
        }
        sha(row.receiptSha256, label + '.receiptSha256');
        if (receipts.has(row.receiptSha256)) fail(label + ' duplicates a receipt',
          'WPR_CONTINUATION_RECEIPT_DUPLICATE');
        receipts.add(row.receiptSha256);
        const terminalOutcome = row.terminalOutcomeIdentity;
        continuationExactFields(terminalOutcome, [
          'schema', 'rootActorSide', 'winnerSide', 'outcome', 'terminalStateSha256'
        ], label + '.terminalOutcomeIdentity');
        if (terminalOutcome.schema !== 'veyra.strategic_move.candidate_continuation_terminal_outcome.r824.v1'
            || !['ally', 'enemy'].includes(terminalOutcome.rootActorSide)
            || !['ally', 'enemy', 'draw'].includes(terminalOutcome.winnerSide)
            || !['policy_side_win', 'opponent_side_win', 'draw'].includes(terminalOutcome.outcome)
            || terminalOutcome.rootActorSide !== row.rootDecisionPointIdentity?.side
            || terminalOutcome.outcome !== row.terminalOutcome
            || terminalOutcome.rootActorSide !== row.terminalOutcomeSide
            || terminalOutcome.terminalStateSha256 !== row.terminalStateSha256) {
          fail(label + ' terminal outcome identity is not an exact root-side/final-state binding',
            'WPR_CONTINUATION_TERMINAL_OUTCOME_INVALID');
        }
        const expectedTerminalClass = terminalOutcome.winnerSide === 'draw' ? 'draw'
          : terminalOutcome.winnerSide === terminalOutcome.rootActorSide ? 'policy_side_win' : 'opponent_side_win';
        if (terminalOutcome.outcome !== expectedTerminalClass) {
          fail(label + ' terminal label does not agree with the digest-bound winner side',
            'WPR_CONTINUATION_TERMINAL_OUTCOME_INVALID');
        }
        sha(row.terminalStateSha256, label + '.terminalStateSha256');
        const matchSha = sha(row.sourceMatchIdSha256, label + '.sourceMatchIdSha256');
        const matchCluster = canonicalSha({
          schema: 'veyra.wpr.candidate_continuation_source_match_cluster.r419.v1',
          sourceMatchIdSha256: matchSha
        });
        if (row.sourceMatchClusterId !== matchCluster || (matchClusters.has(matchSha)
            && matchClusters.get(matchSha) !== matchCluster)) {
          fail(label + ' splits one source match across training clusters',
            'WPR_CONTINUATION_SPLIT_CLUSTER_MISMATCH');
        }
        matchClusters.set(matchSha, matchCluster);
        if (row.populationContractSha256 !== base.sha256
            || row.populationId !== base.contract.populationId || row.matchMode !== base.contract.matchMode) {
          fail(label + ' differs from the bound R419 v2 population', 'WPR_CONTINUATION_BASE_POPULATION_MISMATCH');
        }
        const policy = identity(row.policyIdentity, label + '.policyIdentity');
        const opponent = identity(row.opponentPolicyIdentity, label + '.opponentPolicyIdentity');
        if (policy.id !== base.contract.policyId || policy.version !== base.contract.policyVersion
            || policy.configSha256 !== base.contract.policyConfigSha256
            || opponent.id !== base.contract.opponentPolicyId
            || opponent.version !== base.contract.opponentPolicyVersion
            || opponent.configSha256 !== base.contract.opponentPolicyConfigSha256) {
          fail(label + ' changes the controlled or opponent policy identity', 'WPR_CONTINUATION_POLICY_MISMATCH');
        }
        let simulator;
        try { simulator = EngineSimulatorIdentity.validateSimulatorIdentity(row.simulatorIdentity, label + '.simulatorIdentity'); }
        catch (_) { fail(label + ' has an invalid full R173 identity', 'WPR_CONTINUATION_SIMULATOR_IDENTITY_INVALID'); }
        if (!EngineSimulatorIdentity.sameSimulatorIdentity(simulator, base.contract.simulatorIdentity)
            || sha(row.rolloutConfigurationSha256, label + '.rolloutConfigurationSha256') !== contract.rolloutConfigurationSha256
            || canonicalSha(identity(row.utilityEvaluatorIdentity, label + '.utilityEvaluatorIdentity', true))
              !== canonicalSha(contract.utilityEvaluatorIdentity)) {
          fail(label + ' changes simulator, rollout or utility identity', 'WPR_CONTINUATION_ROLLOUT_IDENTITY_MISMATCH');
        }

        const point = row.rootDecisionPointIdentity;
        continuationExactFields(point, ['schema', 'actorId', 'side', 'decisionCursor',
          'rootStateSha256', 'candidateSetSha256', 'candidateCount'], label + '.rootDecisionPointIdentity');
        if (point.schema !== 'veyra.strategic_move.decision_point_identity.r558.v1'
            || !['ally', 'enemy'].includes(point.side) || !Number.isSafeInteger(point.candidateCount)
            || point.candidateCount < 1) fail(label + ' has an invalid root decision point',
          'WPR_CONTINUATION_ROOT_DECISION_POINT_INVALID');
        nonempty(point.actorId, label + '.rootDecisionPointIdentity.actorId');
        for (const key of ['turnNo', 'actionIndex', 'eventOrder']) {
          if (!Number.isSafeInteger(point.decisionCursor?.[key]) || point.decisionCursor[key] < 0) {
            fail(label + ' has an invalid root decision cursor', 'WPR_CONTINUATION_ROOT_DECISION_POINT_INVALID');
          }
        }
        sha(point.rootStateSha256, label + '.rootStateSha256');
        sha(point.candidateSetSha256, label + '.candidateSetSha256');
        if (sha(row.rootDecisionPointSha256, label + '.rootDecisionPointSha256') !== canonicalSha(point)) {
          fail(label + ' root decision-point digest mismatch', 'WPR_CONTINUATION_ROOT_DECISION_POINT_INVALID');
        }
        continuationExactFields(row.rootCandidateSetIdentity, ['candidateSetSha256', 'candidateCount'],
          label + '.rootCandidateSetIdentity');
        if (row.rootCandidateSetIdentity.candidateSetSha256 !== point.candidateSetSha256
            || row.rootCandidateSetIdentity.candidateCount !== point.candidateCount) {
          fail(label + ' candidate set differs from the exact root', 'WPR_CONTINUATION_ROOT_CANDIDATE_SET_MISMATCH');
        }
        const candidate = /^candidate:(\d+)$/.exec(String(row.candidateHandle));
        if (!candidate || Number(candidate[1]) >= point.candidateCount) {
          fail(label + ' handle is outside the root candidate set', 'WPR_CONTINUATION_CANDIDATE_HANDLE_INVALID');
        }
        sha(row.rootActionSha256, label + '.rootActionSha256');
        // R824 v3 independently binds the original verified root candidate.
        // Preserve and validate that digest in the R419 row instead of
        // dropping it from the population's exact-field contract.
        sha(row.verifiedRootActionSha256, label + '.verifiedRootActionSha256');

        const world = row.sourceWorldIdentity;
        continuationExactFields(world, ['worldId', 'worldStateSha256', 'knownnessSha256', 'evidenceClass',
          'evidenceRef', 'evidenceSha256', 'beliefProviderIdentity', 'scenarioMaterializationIdentity'],
          label + '.sourceWorldIdentity');
        nonempty(world.worldId, label + '.sourceWorldIdentity.worldId');
        sha(world.worldStateSha256, label + '.sourceWorldIdentity.worldStateSha256');
        if (world.knownnessSha256 !== null) sha(world.knownnessSha256, label + '.sourceWorldIdentity.knownnessSha256');
        if (!['observed_context', 'cross_source_inference', 'historical_inference', 'simulator_assumption'].includes(world.evidenceClass)) {
          fail(label + ' has an unsupported source-world evidence class', 'WPR_CONTINUATION_SOURCE_WORLD_INVALID');
        }
        nonempty(world.evidenceRef, label + '.sourceWorldIdentity.evidenceRef');
        sha(world.evidenceSha256, label + '.sourceWorldIdentity.evidenceSha256');
        continuationExactFields(world.beliefProviderIdentity, ['id', 'version', 'configSha256', 'sourceSha256'],
          label + '.beliefProviderIdentity');
        const material = world.scenarioMaterializationIdentity;
        continuationExactFields(material, ['schema', 'id', 'version', 'configSha256', 'sourceSha256',
          'matchId', 'worldId', 'inputWorldStateSha256', 'scenarioSha256'], label + '.scenarioMaterializationIdentity');
        if (material.schema !== 'veyra.opponent_runtime_state.engine_scenario_materialization.r824.v1'
            || material.worldId !== world.worldId || material.inputWorldStateSha256 !== world.worldStateSha256
            || canonicalSha({ schema: 'veyra.wpr.candidate_continuation_source_match_id.r419.v1',
              matchId: material.matchId }) !== matchSha) {
          fail(label + ' match/world materialization is not receipt-bound', 'WPR_CONTINUATION_SOURCE_MATCH_MISMATCH');
        }
        for (const field of ['id', 'version', 'matchId']) nonempty(material[field], label + '.scenarioMaterializationIdentity.' + field);
        for (const field of ['configSha256', 'sourceSha256', 'scenarioSha256']) sha(material[field], label + '.scenarioMaterializationIdentity.' + field);

        const rootWorldIdKey = row.rootDecisionPointSha256 + '|' + world.worldId;
        const worldIdentitySha256 = canonicalSha(world);
        if (worldIdentityByRootAndId.has(rootWorldIdKey)
            && worldIdentityByRootAndId.get(rootWorldIdKey) !== worldIdentitySha256) {
          fail(label + ' reuses a world ID for a different state/evidence/materialization within the same root decision point',
            'WPR_CONTINUATION_WORLD_IDENTITY_MISMATCH');
        }
        worldIdentityByRootAndId.set(rootWorldIdKey, worldIdentitySha256);

        const semanticWorldSha256 = canonicalSha({
          worldStateSha256: world.worldStateSha256,
          knownnessSha256: world.knownnessSha256
        });
        const rootSemanticWorldKey = row.rootDecisionPointSha256 + '|' + semanticWorldSha256;
        if (worldIdByRootAndSemanticState.has(rootSemanticWorldKey)
            && worldIdByRootAndSemanticState.get(rootSemanticWorldKey) !== world.worldId) {
          fail(label + ' aliases one semantic state/knownness world under multiple world IDs within the same root decision point',
            'WPR_CONTINUATION_WORLD_ALIAS_DUPLICATE');
        }
        worldIdByRootAndSemanticState.set(rootSemanticWorldKey, world.worldId);

        const priorMatch = rootMatches.get(row.rootDecisionPointSha256);
        if (priorMatch && priorMatch !== matchSha) fail(label + ' splits one root across source matches',
          'WPR_CONTINUATION_ROOT_MATCH_MISMATCH');
        rootMatches.set(row.rootDecisionPointSha256, matchSha);
        const priorSet = rootCandidates.get(row.rootDecisionPointSha256);
        if (priorSet && priorSet !== point.candidateSetSha256) fail(label + ' changes a shared-root candidate set',
          'WPR_CONTINUATION_ROOT_CANDIDATE_SET_MISMATCH');
        rootCandidates.set(row.rootDecisionPointSha256, point.candidateSetSha256);

        const continuation = row.continuationDecisionPointIdentity;
        continuationExactFields(continuation, ['schema', 'rootDecisionPointSha256', 'actorId', 'side',
          'cursor', 'stateSha256', 'observationSha256', 'candidateSetSha256', 'candidateCount'],
          label + '.continuationDecisionPointIdentity');
        if (continuation.schema !== 'veyra.r824.simulated_continuation_decision_point.v1'
            || continuation.rootDecisionPointSha256 !== row.rootDecisionPointSha256
            || continuation.actorId !== point.actorId || continuation.side !== point.side
            || !Number.isSafeInteger(continuation.candidateCount) || continuation.candidateCount < 1) {
          fail(label + ' continuation point is not bound to the exact later same-actor root',
            'WPR_CONTINUATION_POINT_INVALID');
        }
        sha(continuation.stateSha256, label + '.continuationStateSha256');
        sha(continuation.observationSha256, label + '.continuationObservationSha256');
        sha(continuation.candidateSetSha256, label + '.continuationCandidateSetSha256');
        continuationExactFields(row.continuationCursor, ['schema', 'rootDecisionCursor', 'simulatedActionIndex',
          'exclusiveEventOrder', 'sameActorDecisionIndex', 'actorId', 'side'], label + '.continuationCursor');
        if (row.continuationCursor.schema !== continuation.schema
            || canonicalSha(row.continuationCursor.rootDecisionCursor) !== canonicalSha(point.decisionCursor)
            || row.continuationCursor.actorId !== point.actorId || row.continuationCursor.side !== point.side
            || !Number.isSafeInteger(row.continuationCursor.simulatedActionIndex) || row.continuationCursor.simulatedActionIndex < 1
            || !Number.isSafeInteger(row.continuationCursor.exclusiveEventOrder) || row.continuationCursor.exclusiveEventOrder < 0
            || !Number.isSafeInteger(row.continuationCursor.sameActorDecisionIndex) || row.continuationCursor.sameActorDecisionIndex < 1) {
          fail(label + ' continuation cursor is not a later exclusive same-actor decision',
            'WPR_CONTINUATION_CURSOR_INVALID');
        }
        if (row.featureCutoff !== 'pre_action_exclusive' || row.postDecisionOutcomeIncluded !== false
            || !isRecord(row.continuationObservation)
            || canonicalSha(row.continuationObservation) !== sha(row.continuationObservationSha256, label + '.continuationObservationSha256')
            || row.continuationObservationSha256 !== continuation.observationSha256) {
          fail(label + ' continuation features cross the exclusive pre-action boundary',
            'WPR_CONTINUATION_FEATURE_CUTOFF_INVALID');
        }
        if (canonicalSha(row.featureProviderIdentity) !== contract.featureProviderIdentitySha256
            || row.featureProviderIdentitySha256 !== contract.featureProviderIdentitySha256
            || !sameArray(row.featureNames, contract.featureNames)
            || !isRecord(row.features)
            || Object.keys(row.features).sort().join('|') !== contract.featureNames.slice().sort().join('|')
            || contract.featureNames.some(name => !Number.isFinite(row.features[name]))) {
          fail(label + ' feature vector/provider differs from the frozen continuation schema',
            'WPR_CONTINUATION_FEATURE_SCHEMA_MISMATCH');
        }
        if (row.terminalOutcome === 'policy_side_win') outcomes.policySideWin++;
        else if (row.terminalOutcome === 'opponent_side_win') outcomes.opponentSideWin++;
        else outcomes.draw++;
        if (row.terminalOutcome !== 'draw') decisiveClusters.add(row.sourceMatchClusterId);

        const cellKey = canonicalSha({
          sourceMatchClusterId: row.sourceMatchClusterId,
          rootDecisionPointSha256: row.rootDecisionPointSha256,
          sourceWorldIdentitySha256: canonicalSha(world),
          opponentPolicyIdentity: opponent
        });
        let group = cells.get(cellKey);
        if (!group) { group = { count: point.candidateCount, handles: new Set() }; cells.set(cellKey, group); }
        const candidateIndex = Number(candidate[1]);
        if (group.count !== point.candidateCount || group.handles.has(candidateIndex)) {
          fail(label + ' duplicates a candidate in its source-world/policy cell',
            'WPR_CONTINUATION_CANDIDATE_BRANCH_DUPLICATE');
        }
        group.handles.add(candidateIndex);
      }
      for (const [key, group] of cells) {
        if (group.handles.size !== group.count) fail('candidate-continuation cell ' + key + ' omits candidate branches',
          'WPR_CONTINUATION_CANDIDATE_BRANCH_COVERAGE_INCOMPLETE');
      }
      const clusterIds = sortedUnique(rows.map(row => row.sourceMatchClusterId));
      const decisiveCount = outcomes.policySideWin + outcomes.opponentSideWin;
      if (clusterIds.length < contract.minimumIndependentMatchClusters || decisiveClusters.size < 5
          || decisiveCount < 20 || outcomes.policySideWin < 1 || outcomes.opponentSideWin < 1) {
        fail('candidate-continuation cohort lacks the minimum independent-match or binary-outcome support',
          'WPR_CONTINUATION_TRAINING_SUPPORT_INSUFFICIENT');
      }
      return Object.freeze({
        schema: 'veyra.wpr.candidate_continuation_development_cohort_validation.r419.v2',
        status: 'continuation_cohort_structurally_valid',
        target: CANDIDATE_CONTINUATION_TARGET,
        populationContractSha256: domain.sha256,
        basePopulationContractSha256: base.sha256,
        developmentRowsSha256: canonicalSha(rows),
        rowCount: rows.length,
        sourceMatchClusterCount: clusterIds.length,
        rootDecisionPointCount: rootMatches.size,
        completeWorldPolicyCellCount: cells.size,
        candidateBranchCoverage: 'complete_per_source_match_root_world_policy_cell',
        branchSplitGrouping: 'source_match_cluster_no_candidate_branch_or_root_split',
        outcomeCounts: Object.freeze({ ...outcomes }),
        syntheticFixtureCount,
        trainingEligible: syntheticFixtureCount === 0,
        sourceMatchClusterIds: Object.freeze(clusterIds)
      });
    }


    // The ordinary development path is intentionally supplied only rows from
    // training, model-selection and calibration. Final-test data is held behind
    // the separate owner-authorized #496 confirmation boundary. The manifest
    // may carry final-test cluster IDs, but these APIs never receive final rows.
    function validateCandidateContinuationTrainingRows(developmentRows, populationContract, {
      splitManifest,
      allowSyntheticFixtures = false
    } = {}) {
      const manifestClusterIds = candidateContinuationManifestClusterIds(splitManifest);
      const split = validateCandidateContinuationSplitManifest(
        splitManifest, manifestClusterIds, populationContract
      );
      if (!Array.isArray(developmentRows) || developmentRows.length === 0) {
        fail('R419 development rows (training/model-selection/calibration only) are required',
          'WPR_CONTINUATION_DEVELOPMENT_ROWS_REQUIRED');
      }
      const expectedDevelopmentClusters = sortedUnique([
        ...split.trainingClusters,
        ...split.modelSelectionClusters,
        ...split.calibrationClusters
      ]);
      // Read only the source-match cluster metadata at this boundary. A row
      // assigned to final-test is rejected before outcome, observation or
      // feature properties can be accessed by the development validator.
      const observedDevelopmentClusters = sortedUnique(developmentRows.map((row, index) => {
        if (!isRecord(row)) {
          fail('R419 development row ' + index + ' must be a plain record',
            'WPR_CONTINUATION_ROW_INVALID');
        }
        // Verify the immutable row's source-match digest/cluster pairing before
        // any terminal outcome, continuation observation or feature field is
        // touched. This prevents a held-out row from being relabelled into a
        // development role by changing only its cluster metadata.
        const sourceMatchIdSha256 = sha(row.sourceMatchIdSha256,
          'R419 development row ' + index + '.sourceMatchIdSha256');
        const sourceMatchClusterId = sha(row.sourceMatchClusterId,
          'R419 development row ' + index + '.sourceMatchClusterId');
        const expectedClusterId = canonicalSha({
          schema: 'veyra.wpr.candidate_continuation_source_match_cluster.r419.v1',
          sourceMatchIdSha256
        });
        if (sourceMatchClusterId !== expectedClusterId) {
          fail('R419 development row ' + index + ' source-match digest does not match its cluster assignment',
            'WPR_CONTINUATION_SPLIT_CLUSTER_MISMATCH');
        }
        return sourceMatchClusterId;
      }));
      if (!sameArray(observedDevelopmentClusters, expectedDevelopmentClusters)) {
        fail('R419 development rows must cover exactly the training, model-selection and calibration clusters; final-test rows are not accepted',
          'WPR_CONTINUATION_DEVELOPMENT_CLUSTER_COVERAGE_MISMATCH');
      }
      const cohort = validateCandidateContinuationDevelopmentRowsCore(
        developmentRows, populationContract, { allowSyntheticFixtures }
      );
      if (!sameArray(cohort.sourceMatchClusterIds, expectedDevelopmentClusters)) {
        fail('validated R419 development rows differ from the frozen development cluster assignments',
          'WPR_CONTINUATION_DEVELOPMENT_CLUSTER_COVERAGE_MISMATCH');
      }
      return Object.freeze({
        ...cohort,
        splitManifest: split,
        splitManifestSha256: split.sha256
      });
    }

    // Continuation-WPR split assignment is grouped by the source match cluster,
    // not by candidate, root decision point, world or opponent-policy cell. The
    // manifest is an explicit locked assignment: this helper never chooses a
    // split from outcomes or silently randomizes/rebalances the observed rows.
    function candidateContinuationSplitManifestSha256(core) {
      if (!isRecord(core)) fail('candidate-continuation split manifest core is required',
        'WPR_CONTINUATION_SPLIT_MANIFEST_INVALID');
      return canonicalSha(core);
    }

    function validateCandidateContinuationSplitManifest(splitManifest, observedClusterIds, populationContract) {
      const domain = validateCandidateContinuationPopulationContract(populationContract);
      const fields = [
        'schema', 'target', 'populationContractSha256', 'splitPolicyIdentity',
        'trainingClusters', 'modelSelectionClusters', 'calibrationClusters', 'finalTestClusters', 'sha256'
      ];
      continuationExactFields(splitManifest, fields, 'candidateContinuationSplitManifest');
      if (splitManifest.schema !== CANDIDATE_CONTINUATION_SPLIT_MANIFEST_SCHEMA
          || splitManifest.target !== CANDIDATE_CONTINUATION_TARGET
          || sha(splitManifest.populationContractSha256,
            'candidateContinuationSplitManifest.populationContractSha256') !== domain.sha256) {
        fail('candidate-continuation split manifest is not bound to the exact target/population contract',
          'WPR_CONTINUATION_SPLIT_MANIFEST_BINDING_MISMATCH');
      }
      continuationExactFields(splitManifest.splitPolicyIdentity, ['id', 'version', 'configSha256'],
        'candidateContinuationSplitManifest.splitPolicyIdentity');
      const splitPolicyIdentity = Object.freeze({
        id: nonempty(splitManifest.splitPolicyIdentity.id, 'splitPolicyIdentity.id'),
        version: nonempty(splitManifest.splitPolicyIdentity.version, 'splitPolicyIdentity.version'),
        configSha256: sha(splitManifest.splitPolicyIdentity.configSha256, 'splitPolicyIdentity.configSha256')
      });
      if (!Array.isArray(observedClusterIds) || observedClusterIds.length === 0
          || observedClusterIds.some(value => typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))
          || new Set(observedClusterIds).size !== observedClusterIds.length) {
        fail('observed candidate-continuation source-match clusters are invalid',
          'WPR_CONTINUATION_SPLIT_OBSERVED_CLUSTERS_INVALID');
      }
      const roles = [
        ['training', 'trainingClusters'],
        ['modelSelection', 'modelSelectionClusters'],
        ['calibration', 'calibrationClusters'],
        ['finalTest', 'finalTestClusters']
      ];
      const seen = new Map();
      const core = {
        schema: CANDIDATE_CONTINUATION_SPLIT_MANIFEST_SCHEMA,
        target: CANDIDATE_CONTINUATION_TARGET,
        populationContractSha256: domain.sha256,
        splitPolicyIdentity
      };
      for (const [role, field] of roles) {
        const values = splitManifest[field];
        if (!Array.isArray(values) || values.length === 0
            || values.some(value => typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))) {
          fail('candidate-continuation split manifest ' + field + ' must be a nonempty list of SHA-256 cluster IDs',
            'WPR_CONTINUATION_SPLIT_MANIFEST_INVALID');
        }
        const normalized = values.slice().sort();
        if (new Set(values).size !== values.length || values.some((value, index) => value !== normalized[index])) {
          fail('candidate-continuation split manifest ' + field + ' must be unique and canonically sorted',
            'WPR_CONTINUATION_SPLIT_MANIFEST_INVALID');
        }
        for (const clusterId of normalized) {
          if (seen.has(clusterId)) {
            fail('source-match cluster is assigned to both ' + seen.get(clusterId) + ' and ' + role,
              'WPR_CONTINUATION_SPLIT_LEAKAGE');
          }
          seen.set(clusterId, role);
        }
        core[field] = Object.freeze(normalized);
      }
      const observed = observedClusterIds.slice().sort();
      const assigned = [...seen.keys()].sort();
      if (assigned.length !== observed.length || assigned.some((clusterId, index) => clusterId !== observed[index])) {
        fail('candidate-continuation split manifest must assign every observed source-match cluster exactly once',
          'WPR_CONTINUATION_SPLIT_COVERAGE_MISMATCH');
      }
      const expectedSha = candidateContinuationSplitManifestSha256(core);
      if (sha(splitManifest.sha256, 'candidateContinuationSplitManifest.sha256') !== expectedSha) {
        fail('candidate-continuation split manifest digest mismatch',
          'WPR_CONTINUATION_SPLIT_MANIFEST_DIGEST_MISMATCH');
      }
      return Object.freeze({ ...core, sha256: expectedSha });
    }

    function partitionCandidateContinuationTrainingRows(input = {}) {
      const allowedKeys = ['developmentRows', 'populationContract', 'splitManifest', 'allowSyntheticFixtures'];
      if (!isRecord(input) || Object.keys(input).some(key => !allowedKeys.includes(key))) {
        fail('R419 development partition accepts only developmentRows, populationContract, splitManifest and allowSyntheticFixtures',
          'WPR_CONTINUATION_DEVELOPMENT_INPUT_INVALID');
      }
      const {
        developmentRows,
        populationContract,
        splitManifest,
        allowSyntheticFixtures = false
      } = input;
      const cohort = validateCandidateContinuationTrainingRows(
        developmentRows, populationContract, { splitManifest, allowSyntheticFixtures }
      );
      const split = cohort.splitManifest;
      const roleByCluster = new Map();
      const developmentRoles = [
        ['training', 'trainingClusters'],
        ['modelSelection', 'modelSelectionClusters'],
        ['calibration', 'calibrationClusters']
      ];
      for (const [role, field] of developmentRoles) {
        for (const clusterId of split[field]) roleByCluster.set(clusterId, role);
      }
      // Keep only the frozen role assignment for confirmation clusters. No
      // held-out row, feature, outcome, count or reference is created here.
      for (const clusterId of split.finalTestClusters) roleByCluster.set(clusterId, 'finalTest');

      const splits = {};
      for (const [role] of developmentRoles) {
        const roleRows = developmentRows.filter(row => roleByCluster.get(row.sourceMatchClusterId) === role);
        const clusterIds = split[role + 'Clusters'];
        splits[role] = Object.freeze({
          sourceMatchClusterIds: clusterIds,
          rowCount: roleRows.length,
          sourceMatchClusterCount: clusterIds.length,
          rootDecisionPointCount: new Set(roleRows.map(row => row.rootDecisionPointSha256)).size,
          completeWorldPolicyCellCount: new Set(roleRows.map(row => canonicalSha({
            sourceMatchClusterId: row.sourceMatchClusterId,
            rootDecisionPointSha256: row.rootDecisionPointSha256,
            sourceWorldIdentity: row.sourceWorldIdentity,
            opponentPolicyIdentity: row.opponentPolicyIdentity
          }))).size,
          outcomeCounts: Object.freeze(roleRows.reduce((counts, row) => {
            counts[row.terminalOutcome] = (counts[row.terminalOutcome] || 0) + 1;
            return counts;
          }, { policy_side_win: 0, opponent_side_win: 0, draw: 0 })),
          rows: Object.freeze(roleRows.slice())
        });
      }
      const trainingRows = splits.training.rows;
      const decisiveTrainingRows = trainingRows.filter(row => row.terminalOutcome !== 'draw');
      const decisiveTrainingClusters = new Set(decisiveTrainingRows.map(row => row.sourceMatchClusterId));
      const trainingOutcomeCounts = splits.training.outcomeCounts;
      const minimumIndependentMatchClusters =
        validateCandidateContinuationPopulationContract(populationContract).contract.minimumIndependentMatchClusters;
      const trainingSupportReasons = [];
      if (splits.training.sourceMatchClusterCount < minimumIndependentMatchClusters) {
        trainingSupportReasons.push('independent_match_clusters_below_floor');
      }
      if (decisiveTrainingClusters.size < 5) trainingSupportReasons.push('decisive_match_clusters_below_floor');
      if (decisiveTrainingRows.length < 20) trainingSupportReasons.push('decisive_rows_below_floor');
      if (trainingOutcomeCounts.policy_side_win < 1 || trainingOutcomeCounts.opponent_side_win < 1) {
        trainingSupportReasons.push('binary_outcome_class_missing');
      }
      const trainingSplitSupportEligible = trainingSupportReasons.length === 0;
      const trainingSplitSupport = Object.freeze({
        status: trainingSplitSupportEligible ? 'minimum_binary_training_support_met' : 'insufficient_training_partition_support',
        eligible: trainingSplitSupportEligible,
        minimumIndependentMatchClusters,
        decisiveMatchClusterCount: decisiveTrainingClusters.size,
        decisiveRowCount: decisiveTrainingRows.length,
        minimumDecisiveMatchClusters: 5,
        minimumDecisiveRows: 20,
        outcomeCounts: trainingOutcomeCounts,
        reasonCodes: Object.freeze(trainingSupportReasons)
      });
      return Object.freeze({
        schema: 'veyra.wpr.candidate_continuation_development_split_assignment.r419.v3',
        status: 'development_source_match_cluster_partition_validated',
        target: CANDIDATE_CONTINUATION_TARGET,
        groupKey: 'sourceMatchClusterId',
        populationContractSha256: cohort.populationContractSha256,
        developmentRowsSha256: cohort.developmentRowsSha256,
        splitManifest: split,
        splitManifestSha256: split.sha256,
        developmentSourceMatchClusterCount: cohort.sourceMatchClusterCount,
        clusterRoleById: Object.freeze(Object.fromEntries([...roleByCluster.entries()].sort(([a], [b]) =>
          a < b ? -1 : a > b ? 1 : 0
        ))),
        splits: Object.freeze(splits),
        finalTestClusterIds: split.finalTestClusters,
        finalTestRowsAvailable: false,
        cohortTrainingEligible: cohort.trainingEligible,
        trainingSplitSupport,
        trainingEligible: cohort.trainingEligible && trainingSplitSupportEligible,
        nonTrainingSplitSupportStatus: 'not_assessed_role_specific_floors_not_declared',
        modelStatus: 'development_fit_and_calibration_not_performed',
        calibrationStatus: 'development_calibration_not_performed',
        scoringAvailable: false
      });
    }

    return Object.freeze({
      SCHEMA,
      SCHEMA_V2,
      BINDING_SCHEMA,
      BINDING_SCHEMA_V2,
      POPULATIONS,
      validatePopulationDomain,
      populationContractSha256: contract => validatePopulationDomain(contract).sha256,
      fitWprPopulationCalibration,
      bindWprModelToPopulation,
      evaluateWprPopulation,
      createWprPopulationEvaluator,
      v2Thresholds: V2_WPR_THRESHOLDS,
      summarizeWprMetricsV2,
      validateWprMetricSummaryV2,
      clusterBootstrapWprV2,
      v2BootstrapMetricKeys: V2_WPR_BOOTSTRAP_METRIC_KEYS,
      v2QualificationBootstrapMetricKeys: V2_WPR_QUALIFICATION_BOOTSTRAP_METRIC_KEYS,
      hasCompleteWprQualificationBootstrapV2,
      validateFinalSplitManifestV2,
      finalSplitManifestSha256V2,
      validateCrossPopulationRootClusterManifestV2,
      generateSourceBackedRootMatrixR557,
      validateWprCellRootBindingsV2,
      validateWprCellEvidenceV2,
      subgroupManifestSha256V2,
      evaluateWprSubgroupsV2,
      evaluateWprCellV2,
      holmAdjustedPValuesV2,
      qualifyWprMatrixV2,
      CANDIDATE_CONTINUATION_POPULATION_SCHEMA,
      CANDIDATE_CONTINUATION_ROW_SCHEMA,
      CANDIDATE_CONTINUATION_FEATURE_SCHEMA: CandidateContinuationFeatures.FEATURE_SCHEMA,
      CANDIDATE_CONTINUATION_FEATURE_NAMES: CandidateContinuationFeatures.FEATURE_NAMES,
      createCandidateContinuationFeatureProvider: CandidateContinuationFeatures.createCandidateContinuationFeatureProvider,
      buildCandidateContinuationFeatures: CandidateContinuationFeatures.buildCandidateContinuationFeatures,
      CANDIDATE_CONTINUATION_TARGET,
      validateCandidateContinuationPopulationContract,
      createCandidateContinuationTrainingRows,
      validateCandidateContinuationTrainingRows,
      prepareCandidateContinuationWprTrainingCohort,
      CANDIDATE_CONTINUATION_SPLIT_MANIFEST_SCHEMA,
      candidateContinuationSplitManifestSha256,
      validateCandidateContinuationSplitManifest,
      partitionCandidateContinuationTrainingRows
    });
  };
    module.exports = createWprPopulationGate(
      __require("training/pipeline/engine_selfplay_learning.js"),
      __require("training/pipeline/engine_learning_pipeline.js"),
      __require("training/pipeline/engine_simulator_root_source.js"),
      __require("src/strategy/engine_simulator_identity.js"),
      __require("training/wpr/candidate_continuation_training_rows.js"),
      __require("src/strategy/candidate_continuation_feature_provider.js")
    );
  