'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}
function digest(value) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}

let calibrationFitInput = null;
const Learning = {
  digest,
  validateWprModel() {},
  validateRollout() {},
  evaluateWpr() { return {}; },
  predictWpr(model, features) { return features.rawProbability; }
};
const pipelineSource = fs.readFileSync(
  path.join(__dirname, '../training/pipeline/engine_learning_pipeline.js'), 'utf8'
);
const actualPipelineModule = { exports: {} };
new Function('__require', 'module', 'exports', pipelineSource)(
  name => name === 'training/pipeline/engine_selfplay_learning.js' ? Learning : {},
  actualPipelineModule,
  actualPipelineModule.exports
);
const actualPipeline = actualPipelineModule.exports;

const Pipeline = {
  validateWprCalibrationArtifact() {},
  fitHeldOutWprCalibration({ model, rollouts }) {
    calibrationFitInput = rollouts;
    const trainingClusters = [...new Set(rollouts.map(row => row.initialStateCluster))].sort();
    const body = {
      kind: 'cluster_heldout_platt',
      version: 2,
      foldCount: 1,
      calibrationCount: rollouts.filter(row => row.outcome !== 'draw').length,
      trainingClusters,
      calibrationInitialStateHashes: [...new Set(rollouts.map(row => row.initialStateSha256.toLowerCase()))].sort(),
      calibrationRootClusterPairs: [...new Map(rollouts.map(row =>
        [row.initialStateSha256.toLowerCase(), row.initialStateCluster])).entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([initialStateSha256, initialStateCluster]) => ({ initialStateSha256, initialStateCluster })),
      calibrationRowsSha256: digest(rollouts),
      calibrationOutcomesSha256: digest(rollouts.filter(row => row.outcome !== 'draw')),
      coefficients: { intercept: 0, slope: 1 },
      regularization: 0.03,
      modelSha256: model.modelSha256
    };
    return { ...body, calibrationSha256: digest(body) };
  }
};
const source = fs.readFileSync(path.join(__dirname, '../training/wpr/engine_selfplay_wpr_population_r419.js'), 'utf8');
const moduleObject = { exports: {} };
new Function('__require', 'module', 'exports', source)(
  name => {
    if (name === 'training/pipeline/engine_selfplay_learning.js') return Learning;
    if (name === 'training/pipeline/engine_learning_pipeline.js') return Pipeline;
    throw new Error('Unexpected WPR test dependency: ' + name);
  },
  moduleObject,
  moduleObject.exports
);
const gate = moduleObject.exports;

const configHash = 'a'.repeat(64);
const opponentHash = 'b'.repeat(64);
const domainContract = {
  schema: 'veyra.wpr.population_domain.r419.v1',
  populationId: 'engine_vs_defense_ai',
  matchMode: '1v1',
  sourceKind: 'engine_simulator',
  labelSource: 'engine_terminal_outcome',
  seedProtocol: 'deterministic_no_luck',
  policyId: 'engine-policy',
  policyVersion: 'r1',
  policyConfigSha256: configHash,
  simulatorVersion: 'sim-r1',
  opponentPolicyId: 'defense-ai',
  opponentPolicyVersion: 'r1',
  opponentPolicyConfigSha256: opponentHash,
  teammatePolicyId: null,
  teammatePolicyVersion: null,
  teammatePolicyConfigSha256: null,
  controllerCounts: {
    ally: { engine: 1, gameAi: 0, player: 0 },
    enemy: { engine: 0, gameAi: 1, player: 0 }
  },
  startingAliveCounts: { ally: 1, enemy: 1 }
};
const domain = gate.validatePopulationDomain(domainContract);
const classRosterContract = {
  schema: 'veyra.wpr.v2.class_roster_contract.v1',
  scope: 'global_supported_class_universe',
  producer: 'external_manifest_not_registered_in_repository',
  compositionStatus: 'NOT_IMPLEMENTED',
  sourceAuthentication: 'unauthenticated_until_gate_d',
  supportedClassIds: [
    'Archer','Assassin','Berserker','Cleric','Grand Mage','Hunter','Inquisitor',
    'Mage','Magic Knight','Paladin','Saint','Warrior'
  ],
  rosterManifestSha256: 'f'.repeat(64)
};


// The six Plan 06 population cells must retain their exact controller-slot
// topology. Starting-alive counts are state attributes, not substitutes for
// the roster/controller composition.
function makePopulationContract(populationId, matchMode) {
  const slots = matchMode === '1v1' ? 1 : 5;
  const hybrid = populationId === 'engine_plus_game_ai_teammates_vs_defense_ai';
  const engineVsEngine = populationId === 'engine_vs_engine';
  return {
    ...domainContract,
    populationId,
    matchMode,
    policyId: 'engine-policy-' + populationId,
    policyVersion: 'r1',
    opponentPolicyId: engineVsEngine ? 'engine-opponent-policy' : 'defense-ai',
    opponentPolicyVersion: 'r1',
    teammatePolicyId: hybrid ? 'game-managed-teammates' : null,
    teammatePolicyVersion: hybrid ? 'r1' : null,
    teammatePolicyConfigSha256: hybrid ? 'd'.repeat(64) : null,
    controllerCounts: {
      ally: hybrid
        ? { engine: 1, gameAi: slots - 1, player: 0 }
        : { engine: slots, gameAi: 0, player: 0 },
      enemy: engineVsEngine
        ? { engine: slots, gameAi: 0, player: 0 }
        : { engine: 0, gameAi: slots, player: 0 }
    },
    startingAliveCounts: { ally: slots, enemy: slots }
  };
}
const plan06ControllerCells = [];
for (const populationId of [
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
]) {
  for (const matchMode of ['1v1', '5v5']) {
    const contract = makePopulationContract(populationId, matchMode);
    const verified = gate.validatePopulationDomain(contract);
    plan06ControllerCells.push({
      populationId, matchMode, controllerCounts: verified.contract.controllerCounts
    });
  }
}
assert.deepEqual(plan06ControllerCells, [
  { populationId: 'engine_vs_defense_ai', matchMode: '1v1', controllerCounts: {
    ally: { engine: 1, gameAi: 0, player: 0 }, enemy: { engine: 0, gameAi: 1, player: 0 }
  } },
  { populationId: 'engine_vs_defense_ai', matchMode: '5v5', controllerCounts: {
    ally: { engine: 5, gameAi: 0, player: 0 }, enemy: { engine: 0, gameAi: 5, player: 0 }
  } },
  { populationId: 'engine_plus_game_ai_teammates_vs_defense_ai', matchMode: '1v1', controllerCounts: {
    ally: { engine: 1, gameAi: 0, player: 0 }, enemy: { engine: 0, gameAi: 1, player: 0 }
  } },
  { populationId: 'engine_plus_game_ai_teammates_vs_defense_ai', matchMode: '5v5', controllerCounts: {
    ally: { engine: 1, gameAi: 4, player: 0 }, enemy: { engine: 0, gameAi: 5, player: 0 }
  } },
  { populationId: 'engine_vs_engine', matchMode: '1v1', controllerCounts: {
    ally: { engine: 1, gameAi: 0, player: 0 }, enemy: { engine: 1, gameAi: 0, player: 0 }
  } },
  { populationId: 'engine_vs_engine', matchMode: '5v5', controllerCounts: {
    ally: { engine: 5, gameAi: 0, player: 0 }, enemy: { engine: 5, gameAi: 0, player: 0 }
  } }
], 'the three Plan 06 controller configurations must stay distinct in both modes');

const wrongEngineDefenderRoster = makePopulationContract('engine_vs_defense_ai', '5v5');
wrongEngineDefenderRoster.controllerCounts.ally = { engine: 4, gameAi: 1, player: 0 };
assert.throws(() => gate.validatePopulationDomain(wrongEngineDefenderRoster),
  /engine_vs_defense_ai 5v5 must be an all-Engine ally roster/,
  'the Engine-vs-Defense-AI cell must not silently become a mixed-controller ally roster');

const wrongHybridRoster = makePopulationContract('engine_plus_game_ai_teammates_vs_defense_ai', '5v5');
wrongHybridRoster.controllerCounts.ally = { engine: 2, gameAi: 3, player: 0 };
assert.throws(() => gate.validatePopulationDomain(wrongHybridRoster),
  /hybrid 5v5 must be one Engine actor \+ 4 game-AI teammates/,
  'the hybrid cell must retain exactly one VEYRA-controlled actor');

const wrongEngineMirror = makePopulationContract('engine_vs_engine', '5v5');
wrongEngineMirror.controllerCounts.enemy = { engine: 4, gameAi: 1, player: 0 };
assert.throws(() => gate.validatePopulationDomain(wrongEngineMirror),
  /engine_vs_engine must contain Engine-controlled actors on both sides/,
  'Engine-vs-Engine must not silently admit a game-managed or player-controlled opponent slot');

const missingHybridPolicy = makePopulationContract(
  'engine_plus_game_ai_teammates_vs_defense_ai', '1v1'
);
missingHybridPolicy.teammatePolicyId = null;
missingHybridPolicy.teammatePolicyVersion = null;
missingHybridPolicy.teammatePolicyConfigSha256 = null;
assert.throws(() => gate.validatePopulationDomain(missingHybridPolicy),
  /hybrid 1v1 must be one Engine actor \+ 0 game-AI teammates/,
  'the hybrid controller identity remains explicit even when a 1v1 roster has no teammate slots');

const partialHybridPolicy = makePopulationContract(
  'engine_plus_game_ai_teammates_vs_defense_ai', '5v5'
);
partialHybridPolicy.teammatePolicyConfigSha256 = null;
assert.throws(() => gate.validatePopulationDomain(partialHybridPolicy),
  /teammatePolicyId, teammatePolicyVersion and teammatePolicyConfigSha256 must be supplied together/,
  'a teammate policy identity cannot be partially specified');

const playerControlledCanonicalCell = makePopulationContract('engine_vs_defense_ai', '5v5');
playerControlledCanonicalCell.controllerCounts.ally = {
  engine: 4, gameAi: 0, player: 1
};
assert.throws(() => gate.validatePopulationDomain(playerControlledCanonicalCell),
  /engine_vs_defense_ai 5v5 must be an all-Engine ally roster/,
  'a player-controlled ally slot cannot be pooled into the canonical Engine-vs-Defense-AI population');

const partialAliveHybrid = makePopulationContract(
  'engine_plus_game_ai_teammates_vs_defense_ai', '5v5'
);
partialAliveHybrid.startingAliveCounts = { ally: 2, enemy: 3 };
assert.deepEqual(gate.validatePopulationDomain(partialAliveHybrid).contract.controllerCounts,
  makePopulationContract('engine_plus_game_ai_teammates_vs_defense_ai', '5v5').controllerCounts,
  'partial-alive state must not mutate the canonical 5v5 controller-slot composition');

function makeRollouts(prefix) {
  return Array.from({ length: 20 }, (_, index) => {
    const clusterIndex = Math.floor(index / 2);
    const cluster = prefix + '-root-' + clusterIndex;
    return {
      initialStateCluster: cluster,
      initialStateSha256: digest({ prefix, clusterIndex }),
      populationContractSha256: domain.sha256,
      populationId: domainContract.populationId,
      matchMode: domainContract.matchMode,
      controllerCounts: domainContract.controllerCounts,
      startingAliveCounts: domainContract.startingAliveCounts,
      policyId: domainContract.policyId,
      policyVersion: domainContract.policyVersion,
      policyConfigSha256: domainContract.policyConfigSha256,
      simulatorVersion: domainContract.simulatorVersion,
      outcome: index % 2 ? 'enemy' : 'ally',
      features: { f: index / 20 }
    };
  });
}
const trainingRollouts = makeRollouts('training');
const calibrationRollouts = makeRollouts('calibration');
const modelTrainingClusters = [...new Set(trainingRollouts.map(row => row.initialStateCluster))].sort();
const modelTrainingHashes = [...new Set(trainingRollouts.map(row => row.initialStateSha256))].sort();
const model = {
  modelSha256: 'c'.repeat(64),
  trainingRowsSha256: digest(trainingRollouts),
  trainingInitialStateClusters: modelTrainingClusters,
  trainingInitialStateHashes: modelTrainingHashes,
  featureNames: ['f'],
  policyId: domainContract.policyId,
  policyVersion: domainContract.policyVersion,
  policyConfigSha256: domainContract.policyConfigSha256,
  simulatorVersion: domainContract.simulatorVersion
};

{
  const actualCalibrationRows = calibrationRollouts.map((row, index) => ({
    ...row,
    features: { rawProbability: 0.1 + index * 0.04 },
    outcome: index < 10 ? 'enemy' : 'ally'
  }));
  const actualArtifact = actualPipeline.fitHeldOutWprCalibration({
    model, rollouts: actualCalibrationRows, method: 'isotonic'
  });
  assert.equal(actualArtifact.version, 2,
    'held-out calibration artifact version 2 carries an explicit root/cluster mapping');
  assert.deepEqual(actualArtifact.calibrationRootClusterPairs,
    calibrationRollouts.map((row, index) => index)
      .filter(index => index % 2 === 0)
      .map(index => ({
        initialStateSha256: actualCalibrationRows[index].initialStateSha256.toLowerCase(),
        initialStateCluster: actualCalibrationRows[index].initialStateCluster
      })).sort((left, right) => left.initialStateSha256.localeCompare(right.initialStateSha256)));
  assert.doesNotThrow(() => actualPipeline.validateWprCalibrationArtifact(actualArtifact));

  const manyRootsOneCluster = actualCalibrationRows.map((row, index) => index === 1
    ? { ...row, initialStateSha256: digest({ prefix: 'calibration', clusterIndex: 0, alternateRoot: true }) }
    : row);
  const manyRootsArtifact = actualPipeline.fitHeldOutWprCalibration({
    model, rollouts: manyRootsOneCluster, method: 'isotonic'
  });
  assert.equal(manyRootsArtifact.calibrationInitialStateHashes.length, 11);
  assert.equal(manyRootsArtifact.trainingClusters.length, 10);
  assert.equal(manyRootsArtifact.calibrationRootClusterPairs.length, 11);
  assert.equal(manyRootsArtifact.calibrationRootClusterPairs.filter(pair =>
    pair.initialStateCluster === actualCalibrationRows[0].initialStateCluster).length, 2,
  'distinct exact roots may correctly share one independence cluster');
  assert.doesNotThrow(() => actualPipeline.validateWprCalibrationArtifact(manyRootsArtifact));

  const conflictingRootAssignment = actualCalibrationRows.map((row, index) => index === 1
    ? { ...row, initialStateCluster: 'conflicting-calibration-cluster' }
    : row);
  assert.throws(() => actualPipeline.fitHeldOutWprCalibration({
    model, rollouts: conflictingRootAssignment, method: 'isotonic'
  }), error => error.code === 'SELFPLAY_CLUSTER_IDENTITY_MISMATCH',
  'the producer rejects one exact calibration root assigned to multiple clusters');

  const forgedPairs = [
    ...manyRootsArtifact.calibrationRootClusterPairs,
    {
      ...manyRootsArtifact.calibrationRootClusterPairs[0],
      initialStateCluster: 'forged-second-cluster'
    }
  ].sort((left, right) => left.initialStateSha256.localeCompare(right.initialStateSha256));
  const { calibrationSha256: ignoredCalibrationSha256, ...manyRootsBody } = manyRootsArtifact;
  const forgedArtifactBody = { ...manyRootsBody, calibrationRootClusterPairs: forgedPairs };
  const forgedArtifact = {
    ...forgedArtifactBody,
    calibrationSha256: digest(forgedArtifactBody)
  };
  assert.throws(() => actualPipeline.validateWprCalibrationArtifact(forgedArtifact),
    error => error.code === 'SELFPLAY_WPR_CALIBRATION_INVALID',
    'a re-signed forged artifact cannot reuse one root hash across multiple clusters');
}

{
  const calibration = gate.fitWprPopulationCalibration({
    model, trainingRollouts, calibrationRollouts, domainContract
  });
  assert.equal(calibration.calibrationRowsSha256, digest(calibrationRollouts));
  assert.deepEqual(calibration.calibrationInitialStateClusters,
    [...new Set(calibrationRollouts.map(row => row.initialStateCluster))].sort());
  assert.deepEqual(calibrationFitInput, calibrationRollouts,
    'held-out calibration fitting must receive calibration-only rows, not model-training rows');
  assert.equal(calibration.modelTrainingInitialStateClusters.length, 10);
  assert.equal(calibration.calibrationInitialStateClusters.length, 10);
  assert.equal(calibration.calibrationRootClusterPairs.length, 10);
  assert.doesNotThrow(() => gate.bindWprModelToPopulation({
    model, trainingRollouts, domainContract, calibration
  }));
  assert.equal(gate.bindWprModelToPopulation({
    model, trainingRollouts, domainContract, calibration
  }).calibrationBindingSha256, calibration.bindingSha256);

  const manyRootsOneClusterRollouts = calibrationRollouts.map((row, index) => index === 1
    ? { ...row, initialStateSha256: digest({ prefix: 'calibration', clusterIndex: 0, alternateRoot: true }) }
    : row);
  const manyRootsOneClusterBinding = gate.fitWprPopulationCalibration({
    model, trainingRollouts, calibrationRollouts: manyRootsOneClusterRollouts, domainContract
  });
  assert.equal(manyRootsOneClusterBinding.calibrationInitialStateHashes.length, 11);
  assert.equal(manyRootsOneClusterBinding.calibrationInitialStateClusters.length, 10);
  assert.equal(manyRootsOneClusterBinding.calibrationRootClusterPairs.length, 11);
  assert.doesNotThrow(() => gate.bindWprModelToPopulation({
    model, trainingRollouts, domainContract, calibration: manyRootsOneClusterBinding
  }), 'the binding verifier accepts distinct roots sharing one independence cluster');

  const conflictingRootAssignment = calibrationRollouts.map((row, index) => index === 1
    ? { ...row, initialStateCluster: 'conflicting-calibration-cluster' }
    : row);
  assert.throws(() => gate.fitWprPopulationCalibration({
    model, trainingRollouts, calibrationRollouts: conflictingRootAssignment, domainContract
  }), error => error.code === 'WPR_CALIBRATION_ROOT_CLUSTER_MAPPING_INVALID',
  'the population calibration producer rejects one exact root assigned to multiple clusters');

  const forgedRootClusterPairs = [
    ...calibration.calibrationRootClusterPairs,
    {
      ...calibration.calibrationRootClusterPairs[0],
      initialStateCluster: 'forged-second-cluster'
    }
  ].sort((left, right) => left.initialStateSha256.localeCompare(right.initialStateSha256));
  const { calibrationSha256: ignoredArtifactDigest, ...originalArtifactBody } = calibration.calibration;
  const forgedCalibrationArtifactBody = {
    ...originalArtifactBody,
    calibrationRootClusterPairs: forgedRootClusterPairs
  };
  const forgedCalibrationArtifact = {
    ...forgedCalibrationArtifactBody,
    calibrationSha256: digest(forgedCalibrationArtifactBody)
  };
  const forgedCalibrationBinding = {
    ...calibration,
    calibrationRootClusterPairs: forgedRootClusterPairs,
    calibrationSha256: forgedCalibrationArtifact.calibrationSha256,
    calibration: forgedCalibrationArtifact
  };
  const { bindingSha256: ignoredBindingDigest, ...forgedBindingCore } = forgedCalibrationBinding;
  forgedCalibrationBinding.bindingSha256 = digest(forgedBindingCore);
  assert.throws(() => gate.bindWprModelToPopulation({
    model, trainingRollouts, domainContract, calibration: forgedCalibrationBinding
  }), error => error.code === 'WPR_CALIBRATION_PROVENANCE_MISMATCH',
  're-signing the artifact and binding cannot bypass one-root-to-one-cluster verification');

  // Runtime model binding must enforce byte-identity disjointness too. Re-sign
  // a forged calibration receipt whose root is the training root with hex
  // casing changed; the artifact and outer binding agree textually, but not
  // semantically, so the runtime verifier must still reject it.
  {
    const forgedCalibrationHashes = [
      modelTrainingHashes[0].toUpperCase(),
      ...calibration.calibrationInitialStateHashes.slice(1)
    ];
    const forgedArtifact = {
      ...calibration.calibration,
      calibrationInitialStateHashes: forgedCalibrationHashes
    };
    const forgedBinding = {
      ...calibration,
      calibrationInitialStateHashes: forgedCalibrationHashes,
      calibration: forgedArtifact
    };
    const { calibration: ignoredArtifact, bindingSha256: ignoredBindingSha, ...forgedCore } = forgedBinding;
    forgedBinding.bindingSha256 = digest(forgedCore);
    assert.throws(() => gate.bindWprModelToPopulation({
      model, trainingRollouts, domainContract, calibration: forgedBinding
    }), error => error.code === 'WPR_CALIBRATION_PROVENANCE_MISMATCH',
    'runtime calibration binding must reject a mixed-case alias of a training root');
  }

  const overlappingCalibration = calibrationRollouts.map((row, index) => index === 0
    ? { ...row, initialStateCluster: trainingRollouts[0].initialStateCluster }
    : row);
  assert.throws(() => gate.fitWprPopulationCalibration({
    model, trainingRollouts, calibrationRollouts: overlappingCalibration, domainContract
  }), error => error.code === 'WPR_CALIBRATION_CLUSTER_OVERLAP');
  const rootHashOverlap = calibrationRollouts.map((row, index) => index === 0
    ? { ...row, initialStateSha256: trainingRollouts[0].initialStateSha256 }
    : row);
  assert.throws(() => gate.fitWprPopulationCalibration({
    model, trainingRollouts, calibrationRollouts: rootHashOverlap, domainContract
  }), error => error.code === 'WPR_CALIBRATION_ROOT_HASH_OVERLAP',
  'calibration roots must not be relabeled to bypass training-root hash separation');
}

{
  const rows = Array.from({ length: 80 }, (_, index) => ({
    y: index % 3 === 0 ? 1 : 0,
    p: index === 0 ? 0 : index === 79 ? 1 : 0.12 + (index % 60) / 85,
    cluster: 'cluster-' + Math.floor(index / 4)
  }));
  const summary = gate.summarizeWprMetricsV2(rows);
  assert.equal(summary.probabilityAudit.unclippedPredictionCount, 80);
  assert.equal(summary.probabilityAudit.clippedPredictionCount, 2);
  assert.equal(summary.probabilityAudit.minimumUnclippedPrediction, 0);
  assert.equal(summary.probabilityAudit.maximumUnclippedPrediction, 1);
  assert.equal(summary.calibrationFitConverged, true,
    'the metric fixture must exercise a converged calibration slope/intercept fit');
  assert.ok(Math.abs(summary.calibrationSlope - (-0.1929287608911001)) < 1e-12,
    'grouped-score calibration slope must preserve the reference row-wise fit');
  assert.ok(Math.abs(summary.calibrationIntercept - (-0.7723281904341979)) < 1e-12,
    'grouped-score calibration intercept must preserve the reference row-wise fit');

  // Missing optional fields and malformed explicit values remain distinct.
  for (const malformed of [null, '0.4', NaN, Infinity, -0.01, 1.01]) {
    assert.throws(() => gate.summarizeWprMetricsV2(rows.map((row, index) =>
      index === 0 ? { ...row, unclippedP: malformed } : row)),
    error => error.code === 'WPR_V2_UNCLIPPED_PROBABILITY_INVALID',
    'explicit malformed unclippedP must not silently fall back to p');
  }
  assert.doesNotThrow(() => gate.summarizeWprMetricsV2(rows),
    'missing unclippedP remains supported and uses p');
  assert.throws(() => gate.summarizeWprMetricsV2(rows.map((row, index) =>
    index === 0 ? { ...row, unclippedP: row.p + 0.01 } : row)),
  error => error.code === 'WPR_V2_UNCLIPPED_PROBABILITY_MISMATCH',
  'an explicit duplicate probability must agree with p');
  assert.throws(() => gate.summarizeWprMetricsV2(rows.map((row, index) =>
    index === 0 ? { ...row, probabilityWasClipped: 'false' } : row)),
  error => error.code === 'WPR_V2_CLIPPING_FLAG_INVALID',
  'a supplied clipping flag must be boolean');
  assert.throws(() => gate.summarizeWprMetricsV2(rows.map((row, index) =>
    index === 1 ? { ...row, probabilityWasClipped: true } : row)),
  error => error.code === 'WPR_V2_CLIPPING_AUDIT_MISMATCH',
  'a claimed clipping event must agree with the probability');
  assert.throws(() => gate.summarizeWprMetricsV2(rows.map((row, index) =>
    index === 0 ? { ...row, p: 0, probabilityWasClipped: false } : row)),
  error => error.code === 'WPR_V2_CLIPPING_AUDIT_MISMATCH',
  'explicit false must not hide a required clipping event');
  assert.throws(() => gate.summarizeWprMetricsV2(rows.map((row, index) =>
    index === 0 ? { ...row, p: 0.25, unclippedP: 0, probabilityWasClipped: true } : row)),
  error => error.code === 'WPR_V2_CLIPPED_PROBABILITY_MISMATCH',
  'a normalized clipped p must equal the clipping derived from unclippedP and epsilon');
  const alreadyClipped = gate.summarizeWprMetricsV2(rows.map((row, index) =>
    index === 0 ? { ...row, p: 1e-6, unclippedP: 0, probabilityWasClipped: true } : row));
  assert.equal(alreadyClipped.probabilityAudit.clippedPredictionCount,
    summary.probabilityAudit.clippedPredictionCount,
    'normalizing an already-clipped row must not double-count its clipping event');

  // Independent reference calculations for the principal WPR scoring rules.
  const epsilon = 1e-6;
  const scored = rows.map(row => ({ y: row.y, p: Math.min(1 - epsilon, Math.max(epsilon, row.p)) }));
  const n = scored.length;
  const positives = scored.reduce((sum, row) => sum + row.y, 0);
  const negatives = n - positives;
  const prevalence = positives / n;
  const referenceBrier = scored.reduce((sum, row) => sum + (row.y - row.p) ** 2, 0) / n;
  const referenceLogLoss = scored.reduce((sum, row) =>
    sum - (row.y * Math.log(row.p) + (1 - row.y) * Math.log(1 - row.p)), 0) / n;
  const referenceBrierBaseline = prevalence * (1 - prevalence);
  const referenceLogLossBaseline = -(prevalence * Math.log(prevalence)
    + (1 - prevalence) * Math.log(1 - prevalence));
  const referenceAuc = scored.filter(row => row.y === 1).reduce((sum, positive) =>
    sum + scored.filter(row => row.y === 0).reduce((pairSum, negative) =>
      pairSum + (positive.p > negative.p ? 1 : positive.p === negative.p ? 0.5 : 0), 0), 0)
    / (positives * negatives);
  const descending = scored.slice().sort((left, right) => right.p - left.p);
  let seenPositive = 0, seenTotal = 0, referenceAp = 0;
  for (let index = 0; index < descending.length;) {
    let end = index + 1;
    while (end < descending.length && descending[end].p === descending[index].p) end++;
    const groupPositive = descending.slice(index, end).reduce((sum, row) => sum + row.y, 0);
    seenPositive += groupPositive;
    seenTotal += end - index;
    if (groupPositive) referenceAp += groupPositive / positives * seenPositive / seenTotal;
    index = end;
  }
  const referenceEce = bins => {
    const groups = Array.from({ length: bins }, () => ({ count: 0, p: 0, y: 0 }));
    for (const row of scored) {
      const group = groups[Math.min(bins - 1, Math.floor(row.p * bins))];
      group.count++; group.p += row.p; group.y += row.y;
    }
    return groups.reduce((sum, group) => sum + group.count / n
      * (group.count ? Math.abs(group.p / group.count - group.y / group.count) : 0), 0);
  };
  assert.ok(Math.abs(summary.brier - referenceBrier) < 1e-12);
  assert.ok(Math.abs(summary.brierSkillScore - (1 - referenceBrier / referenceBrierBaseline)) < 1e-12);
  assert.ok(Math.abs(summary.logLoss - referenceLogLoss) < 1e-12);
  assert.ok(Math.abs(summary.logLossSkillScore - (1 - referenceLogLoss / referenceLogLossBaseline)) < 1e-12);
  assert.ok(Math.abs(summary.rocAuc - referenceAuc) < 1e-12);
  assert.ok(Math.abs(summary.averagePrecision - referenceAp) < 1e-12);
  assert.ok(Math.abs(summary.averagePrecisionSkill - (referenceAp - prevalence) / (1 - prevalence)) < 1e-12);
  assert.ok(Math.abs(summary.eceFixed20 - referenceEce(20)) < 1e-12);
  assert.ok(Math.abs(summary.eceFixed50 - referenceEce(50)) < 1e-12);

  const tied = rows.map((row, index) => ({ ...row, p: [0.2, 0.4, 0.6, 0.8][index % 4] }));
  const a = gate.summarizeWprMetricsV2(tied);
  const b = gate.summarizeWprMetricsV2(tied.slice().reverse());
  assert.ok(Math.abs(a.calibrationSlope - 0.021732370456538003) < 1e-12,
    'tied-score sufficient statistics must reproduce the reference calibration slope');
  assert.ok(Math.abs(a.calibrationIntercept - (-0.674535102335501)) < 1e-12,
    'tied-score sufficient statistics must reproduce the reference calibration intercept');
  assert.equal(a.eceAdaptive20, b.eceAdaptive20, 'adaptive ECE must not depend on row ordering');
  assert.deepEqual(a.adaptive20Binning, b.adaptive20Binning);
  assert.equal(a.adaptive20Binning.tiesPreserved, true);
  const tieGroups = new Map();
  for (const row of tied) {
    const group = tieGroups.get(row.p) || { count: 0, positives: 0 };
    group.count++;
    group.positives += row.y;
    tieGroups.set(row.p, group);
  }
  const referenceAdaptive = [...tieGroups].reduce((sum, [probability, group]) =>
    sum + group.count / tied.length * Math.abs(probability - group.positives / group.count), 0);
  assert.ok(Math.abs(a.eceAdaptive20 - referenceAdaptive) < 1e-12);
  assert.ok(Math.abs(a.eceAdaptive50 - referenceAdaptive) < 1e-12);
}

{
  const rows = Array.from({ length: 400 }, (_, index) => {
    const p = 0.08 + (index % 80) / 100;
    const pseudoRandom = ((index * 37) % 101) / 101;
    return {
      y: pseudoRandom < p ? 1 : 0,
      p,
      cluster: 'root-' + Math.floor(index / 20)
    };
  });
  const first = gate.clusterBootstrapWprV2(rows, { replicates: 24, seed: 'test-seed' });
  const second = gate.clusterBootstrapWprV2(rows, { replicates: 24, seed: 'test-seed' });
  assert.deepEqual(first.intervals, second.intervals, 'cluster bootstrap must be deterministic for a frozen seed');
  assert.equal(first.replicatesRequested, 24);
  assert.equal(first.independentRootClusters, 20);
  assert.equal(first.computation, 'exact_integer_whole_root_multiplicity_score_groups_v1');
  // Reference the pre-optimization algorithm directly: draw whole roots in
  // the same sorted order, materialize their duplicated rows, and score each
  // accepted replicate with the ordinary row-wise summary. Integer root
  // multiplicity aggregation must reproduce those same bootstrap samples.
  function makeReferenceRng(seedText) {
    const hex = digest(String(seedText)).slice(0, 8);
    let state = parseInt(hex, 16) >>> 0;
    return function random() {
      state = (state + 0x6D2B79F5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }
  const referenceClusters = new Map();
  for (const row of rows) {
    if (!referenceClusters.has(row.cluster)) referenceClusters.set(row.cluster, []);
    referenceClusters.get(row.cluster).push(row);
  }
  const orderedReferenceClusters = [...referenceClusters.keys()].sort();
  const referenceRandom = makeReferenceRng('test-seed');
  const referenceSamples = Object.fromEntries(Object.keys(first.samples).map(key => [key, []]));
  let referenceAttempts = 0, referenceClassDeficient = 0, referenceValid = 0;
  while (referenceValid < 24 && referenceAttempts < 24000) {
    referenceAttempts++;
    const expandedRows = [];
    let referencePositives = 0, referenceNegatives = 0;
    for (let draw = 0; draw < orderedReferenceClusters.length; draw++) {
      const selected = orderedReferenceClusters[Math.floor(referenceRandom() * orderedReferenceClusters.length)];
      for (const row of referenceClusters.get(selected)) {
        expandedRows.push(row);
        if (row.y === 1) referencePositives++;
        else referenceNegatives++;
      }
    }
    if (!referencePositives || !referenceNegatives) { referenceClassDeficient++; continue; }
    const referenceSummary = gate.summarizeWprMetricsV2(expandedRows);
    assert.equal(referenceSummary.calibrationFitConverged, true);
    for (const key of Object.keys(referenceSamples)) referenceSamples[key].push(referenceSummary[key]);
    referenceValid++;
  }
  assert.equal(referenceValid, 24);
  assert.equal(first.attemptedReplicates, referenceAttempts,
    'multiplicity aggregation must preserve the exact seeded root draws and conditional redraw count');
  assert.equal(first.classDeficientReplicates, referenceClassDeficient);
  for (const key of Object.keys(referenceSamples)) {
    for (let replicate = 0; replicate < 24; replicate++) {
      const tolerance = key === 'calibrationSlope' || key === 'absCalibrationIntercept' ? 1e-10 : 1e-12;
      assert.ok(Math.abs(first.samples[key][replicate] - referenceSamples[key][replicate]) <= tolerance,
        `weighted bootstrap ${key} must match expanded-row reference replicate ${replicate + 1}`);
    }
  }
  assert.equal(gate.verifyWprBootstrapReplayV2(rows, first), true,
    'the published bootstrap receipt must reproduce exactly from its bound rows, seed and epsilon');
  const forgedSamples = { ...first.samples, brier: Array(24).fill(first.samples.brier[0] + 0.01) };
  const forgedIntervals = { ...first.intervals, brier: {
    lower99: forgedSamples.brier[0], upper99: forgedSamples.brier[0], validReplicates: 24
  } };
  const selfConsistentForgery = { ...first, samples: forgedSamples, intervals: forgedIntervals };
  selfConsistentForgery.receiptSha256 = gate.bootstrapReceiptSha256V2(selfConsistentForgery);
  assert.equal(gate.verifyWprBootstrapReplayV2(rows, selfConsistentForgery), false,
    'even a fully re-hashed sample/interval forgery must fail deterministic replay');

  const cellPopulation = 'engine_vs_defense_ai';
  const cellMode = '1v1';
  const cellSeed = gate.v2BootstrapSeedForCell(cellPopulation, cellMode);
  const replayProbabilities = [0.15, 0.35, 0.65, 0.85];
  const cellReplayRows = rows.map((row, index) => ({
    ...row, p: replayProbabilities[index % replayProbabilities.length]
  }));
  const confirmatoryReceipt = gate.clusterBootstrapWprV2(cellReplayRows, {
    replicates: gate.v2Thresholds.bootstrapReplicates,
    seed: cellSeed
  });
  assert.equal(gate.verifyWprBootstrapCellReplayV2(
    cellPopulation, cellMode, cellReplayRows, confirmatoryReceipt
  ), true, 'cell replay must verify the full 20,000-replicate receipt and its exact canonical seed');
  assert.equal(gate.verifyWprBootstrapCellReplayV2(
    'engine_vs_engine', cellMode, cellReplayRows, confirmatoryReceipt
  ), false, 'a valid receipt cannot be replayed as evidence for a different population cell');
  assert.equal(gate.verifyWprBootstrapCellReplayV2(
    cellPopulation, '5v5', cellReplayRows, confirmatoryReceipt
  ), false, 'a valid receipt cannot be replayed as evidence for a different match mode');
  assert.equal(gate.verifyWprBootstrapCellReplayV2(
    cellPopulation, cellMode, cellReplayRows, first
  ), false, 'a bounded development receipt cannot satisfy the full confirmatory replay contract');
  const nonConvergent = rows.map(row => ({ ...row, p: 0.5 }));
  assert.throws(() => gate.clusterBootstrapWprV2(nonConvergent, { replicates: 8, seed: 'nonconvergent-seed' }),
    error => ['WPR_V2_BOOTSTRAP_CALIBRATION_NOT_CONVERGED','WPR_V2_BOOTSTRAP_REPLICATE_FAILED']
      .includes(error.code),
    'a replicate with non-finite calibration diagnostics must fail the bootstrap instead of being dropped');
  assert.equal(first.method, 'conditional_whole_root_cluster_bootstrap_until_both_classes_v2');
  assert.equal(first.validReplicates, 24);
  assert.equal(first.invalidReplicates, 0);
  assert.equal(first.minimumValidReplicates, 24);
  assert.ok(first.attemptedReplicates >= 24);
}


{
  const rows = [];
  for (let bin = 0; bin < 50; bin++) {
    const p = (bin + 0.5) / 50;
    const positives = Math.round(p * 1000);
    for (let index = 0; index < 1000; index++) {
      rows.push({
        y: index < positives ? 1 : 0,
        p,
        cluster: 'gap-root-' + bin + '-' + Math.floor(index / 10)
      });
    }
  }
  const summary = gate.summarizeWprMetricsV2(rows);
  assert.equal(summary.count, 50000);
  assert.equal(summary.calibrationGapBinCount50, 50);
  assert.ok(Number.isFinite(summary.maxAbsCalibrationGap50));
  assert.ok(summary.maxAbsCalibrationGap50 <= 0.001,
    '50-bin maximum gap must be computed only across bins with at least 1,000 observations');
  assert.equal(summary.adaptive50Binning.effectiveBinCount, 50);
}

const artifactHashes = {
  engine: '1'.repeat(64),
  policy: '2'.repeat(64),
  wpr: '3'.repeat(64),
  featureSchema: digest(['rawProbability']),
  simulator: '5'.repeat(64),
  opponentPolicy: '6'.repeat(64),
  populationContract: domain.sha256,
  classRosterContract: digest(classRosterContract),
  configuration: '8'.repeat(64),
  dataManifest: '9'.repeat(64),
  calibration: 'd'.repeat(64)
};
const frozenModel = { modelSha256: artifactHashes.wpr, featureNames: ['rawProbability'] };
const baseArtifactHashes = artifactHashes;
const domainContractSha256 = domain.sha256;
const classRosterContractSha256 = digest(classRosterContract);
const calibrationRootClusters = Array.from({ length: 10 }, (_, index) => 'calibration-root-' + index);
const evidenceTrainingClusters = ['training-root-0'];
const modelTrainingInitialStateHashes = ['c'.repeat(64)];
const calibrationInitialStateHashes = calibrationRootClusters.map((_, index) =>
  digest({ calibrationRoot: index })).sort();
const modelSelectionInitialStateClusters = ['selection-root-0'];
const modelSelectionInitialStateHashes = [digest({ modelSelectionRoot: 1 })];
const modelSelectionRootRows = [{
  initialStateCluster: modelSelectionInitialStateClusters[0],
  initialStateSha256: modelSelectionInitialStateHashes[0]
}];
function makeModelSelectionEvidence(overrides = {}) {
  const rootRows = overrides.rootRows || modelSelectionRootRows;
  const derivedClusters = [...new Set(rootRows.map(row => row.initialStateCluster))].sort();
  const derivedRootHashes = [...new Set(rootRows.map(row => row.initialStateSha256.toLowerCase()))].sort();
  const core = {
    schema: 'veyra.wpr.v2.model_selection_evidence.v1',
    populationId: 'engine_vs_defense_ai',
    matchMode: '1v1',
    populationContractSha256: artifactHashes.populationContract,
    populationDomainContract: domainContract,
    artifactHashes: { ...artifactHashes },
    classRosterContract,
    classRosterContractSha256: digest(classRosterContract),
    selectedModelSha256: artifactHashes.wpr,
    candidateModelSha256s: [artifactHashes.wpr],
    selectionRuleId: 'wpr-model-selection-fixture-v1',
    selectionResultSha256: digest({ selectedModelSha256: artifactHashes.wpr, rule: 'wpr-model-selection-fixture-v1' }),
    rootRows,
    rootRowsSha256: digest(rootRows),
    modelSelectionInitialStateClusters: derivedClusters,
    modelSelectionInitialStateHashes: derivedRootHashes,
    ...overrides
  };
  const { receiptSha256, ...receiptCore } = core;
  return { ...core, receiptSha256: gate.modelSelectionEvidenceSha256V2(receiptCore) };
}

{
  const selectionEvidence = makeModelSelectionEvidence();
  assert.deepEqual(gate.buildWprModelSelectionSampleEvidenceV2(selectionEvidence), {
    modelSelectionReceiptSha256: selectionEvidence.receiptSha256,
    modelSelectionRootRowsSha256: selectionEvidence.rootRowsSha256,
    modelSelectionEvidence: selectionEvidence
  }, 'the complete validated model-selection receipt must be handed through to WPR sample evidence');
  assert.throws(() => gate.buildWprModelSelectionSampleEvidenceV2({
    receiptSha256: selectionEvidence.receiptSha256
  }), error => error.code === 'WPR_V2_MODEL_SELECTION_EVIDENCE_MISSING',
  'the sample-evidence handoff must fail closed when the root-row digest is missing');


}

const calibrationRootClusterPairs = calibrationInitialStateHashes.map((initialStateSha256, index) => ({
  initialStateSha256,
  initialStateCluster: 'calibration-root-' + index
})).sort((left, right) => left.initialStateSha256.localeCompare(right.initialStateSha256));
const calibrationArtifact = {
  kind: 'cluster_heldout_platt',
  version: 2,
  foldCount: 1,
  trainingClusters: calibrationRootClusters,
  calibrationCount: 20,
  calibrationInitialStateHashes,
  calibrationRootClusterPairs,
  calibrationRowsSha256: 'a'.repeat(64),
  calibrationOutcomesSha256: 'b'.repeat(64),
  coefficients: { intercept: 0, slope: 1 },
  regularization: 0.03,
  calibrationSha256: artifactHashes.calibration
};
function makeCalibrationBinding() {
  const core = {
    schema: 'veyra.wpr.population_calibration_binding.r419.v4',
    modelSha256: artifactHashes.wpr,
    trainingRowsSha256: 'e'.repeat(64),
    featureNamesSha256: artifactHashes.featureSchema,
    populationContractSha256: artifactHashes.populationContract,
    modelTrainingInitialStateClusters: evidenceTrainingClusters,
    modelTrainingInitialStateHashes: modelTrainingInitialStateHashes,
    calibrationRowsSha256: calibrationArtifact.calibrationRowsSha256,
    calibrationInitialStateClusters: calibrationRootClusters,
    calibrationInitialStateHashes,
    calibrationRootClusterPairs,
    calibrationSha256: calibrationArtifact.calibrationSha256,
    artifactHashes: { ...artifactHashes },
    populationDomainContract: domainContract,
    classRosterContract
  };
  return {
    ...core,
    calibration: calibrationArtifact,
    bindingSha256: digest(core)
  };
}
const calibrationBinding = makeCalibrationBinding();



function makeCellCalibrationBinding(cellArtifactHashes, cellDomainContract = domainContract) {
  const cellCalibrationArtifact = {
    ...calibrationArtifact,
    calibrationSha256: cellArtifactHashes.calibration
  };
  const core = {
    schema: calibrationBinding.schema,
    modelSha256: cellArtifactHashes.wpr,
    trainingRowsSha256: calibrationBinding.trainingRowsSha256,
    featureNamesSha256: cellArtifactHashes.featureSchema,
    populationContractSha256: cellArtifactHashes.populationContract,
    modelTrainingInitialStateClusters: evidenceTrainingClusters,
    modelTrainingInitialStateHashes: modelTrainingInitialStateHashes,
    calibrationRowsSha256: calibrationBinding.calibrationRowsSha256,
    calibrationInitialStateClusters: calibrationRootClusters,
    calibrationInitialStateHashes,
    calibrationRootClusterPairs,
    calibrationSha256: cellCalibrationArtifact.calibrationSha256,
    artifactHashes: { ...cellArtifactHashes },
    populationDomainContract: cellDomainContract,
    classRosterContract
  };
  return { ...core, calibration: cellCalibrationArtifact, bindingSha256: digest(core) };
}
const evaluationManifest = {
  finalTestNaturalPrevalence: true,
  finalTestReweighted: false,
  calibrationTouchedFinalTest: false,
  postHocBinSelection: false,
  rawAndCalibratedMetricsBothRequired: true,
  bootstrapMissingClassMethod: 'reject_and_redraw_whole_root_clusters_until_both_classes',
  bootstrapSeedProtocol: 'veyra_plan06_wpr_v2_cell_scoped_bootstrap_seed_v1'
};
function makeSplitManifest(rows, overrides = {}) {
  const firstRow = rows[0] || {};
  const splitArtifactHashes = firstRow.artifactHashes || artifactHashes;
  const splitPopulationDomainContract = firstRow.populationDomainContract || domainContract;
  const core = {
    trainingClusters: evidenceTrainingClusters,
    modelSelectionClusters: modelSelectionInitialStateClusters,
    calibrationClusters: calibrationRootClusters,
    finalTestClusters: [...new Set(rows.map(row => row.cluster))].sort(),
    trainingRootHashes: modelTrainingInitialStateHashes,
    modelSelectionRootHashes: modelSelectionInitialStateHashes,
    calibrationRootHashes: calibrationInitialStateHashes,
    finalTestRootHashes: [...new Set(rows.map(row => row.rootSha256))].sort(),
    artifactHashes: { ...splitArtifactHashes },
    populationDomainContract: splitPopulationDomainContract,
    classRosterContract,
    ...overrides
  };
  return { ...core, sha256: gate.finalSplitManifestSha256V2(core) };
}
function makeEvidenceRow(index, overrides = {}) {
  const row = {
    observationId: 'observation-' + index,
    populationId: 'engine_vs_defense_ai',
    matchMode: '1v1',
    y: index % 2,
    p: 0.5,
    rawP: 0.5,
    cluster: 'root-' + index,
    classId: 'Archer',
    classRosterContract,
    classRosterContractSha256,
    populationDomainContract: domainContract,
    populationDomainContractSha256: domainContractSha256,
    subgroupDimensions: {
      classId: 'Archer',
      rosterSize: 1,
      aliveCount: { ally: 1, enemy: 1 },
      controllerCounts: {
        ally: { engine: 1, gameAi: 0, player: 0 },
        enemy: { engine: 0, gameAi: 1, player: 0 }
      },
      supportedState: 'standard'
    },
    rootSha256: digest({ root: index }),
    features: { rawProbability: 0.5 },
    featureVectorSha256: digest({ rawProbability: 0.5 }),
    terminalOutcome: { result: index % 2 ? 'ally' : 'enemy', decisive: true, outcomeId: 'terminal-' + index },
    terminalOutcomeSha256: digest({
      result: index % 2 ? 'ally' : 'enemy', decisive: true, outcomeId: 'terminal-' + index
    }),
    artifactHashes: { ...artifactHashes },
    ...overrides
  };
  row.rowSha256 = gate.finalHoldoutRowSha256V2(row);
  return row;
}
function validateCellEvidence(input) {
  const modelSelectionEvidence = Object.hasOwn(input, 'modelSelectionEvidence')
    ? input.modelSelectionEvidence : makeModelSelectionEvidence();
  const nonBinaryOutcomeAudit = Object.hasOwn(input, 'nonBinaryOutcomeAudit')
    ? input.nonBinaryOutcomeAudit : [];
  const {
    modelSelectionEvidence: ignoredEvidence,
    nonBinaryOutcomeAudit: ignoredNonBinary,
    populationDomainContract = domainContract,
    classRosterContract: suppliedClassRosterContract = classRosterContract,
    ...rest
  } = input;
  return gate.validateWprCellEvidenceV2({
    populationDomainContract,
    classRosterContract: suppliedClassRosterContract,
    ...rest,
    modelSelectionEvidence,
    nonBinaryOutcomeAudit
  });
}

{
  const staleRoster = {
    ...classRosterContract,
    rosterManifestSha256: 'e'.repeat(64)
  };
  const staleRosterSelection = makeModelSelectionEvidence({
    classRosterContract: staleRoster,
    classRosterContractSha256: digest(staleRoster)
  });
  const validBindingProbe = makeEvidenceRow(0);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest,
    modelSelectionEvidence: staleRosterSelection
  }), error => error.code === 'WPR_V2_MODEL_SELECTION_CLASS_ROSTER_MISMATCH',
  'a separately re-signed model-selection receipt cannot substitute a different class/roster contract');
}

{
  const validBindingProbe = makeEvidenceRow(0);
  const wrongPopulationRowDigest = {
    ...validBindingProbe,
    populationDomainContractSha256: '0'.repeat(64)
  };
  wrongPopulationRowDigest.rowSha256 = gate.finalHoldoutRowSha256V2(wrongPopulationRowDigest);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [wrongPopulationRowDigest], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([wrongPopulationRowDigest]), evaluationManifest
  }), error => error.code === 'WPR_V2_ROW_POPULATION_CONTRACT_MISMATCH',
  'a re-signed binary source row must still reproduce the normalized population-domain digest');
  const wrongRosterRowDigest = {
    ...validBindingProbe,
    classRosterContractSha256: 'f'.repeat(64)
  };
  wrongRosterRowDigest.rowSha256 = gate.finalHoldoutRowSha256V2(wrongRosterRowDigest);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [wrongRosterRowDigest], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([wrongRosterRowDigest]), evaluationManifest
  }), error => error.code === 'WPR_V2_ROW_CLASS_ROSTER_CONTRACT_MISMATCH',
  'a re-signed binary source row must still reproduce the canonical class-roster digest');
  const alteredSelectionBundle = makeModelSelectionEvidence({
    artifactHashes: { ...artifactHashes, simulator: '0'.repeat(64) }
  });
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest,
    modelSelectionEvidence: alteredSelectionBundle
  }), error => error.code === 'WPR_V2_MODEL_SELECTION_ARTIFACT_IDENTITIES_MISMATCH',
  'a re-signed model-selection receipt cannot substitute a Plan §7.1 simulator identity');
  const alteredSelectionDataManifest = makeModelSelectionEvidence({
    artifactHashes: { ...artifactHashes, dataManifest: 'a'.repeat(64) }
  });
  assert.notEqual(alteredSelectionDataManifest.artifactHashes.dataManifest, artifactHashes.dataManifest);
  assert.equal(alteredSelectionDataManifest.receiptSha256,
    gate.modelSelectionEvidenceSha256V2(alteredSelectionDataManifest),
    'the data-manifest substitution canary must carry a correctly re-signed model-selection receipt');
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest,
    modelSelectionEvidence: alteredSelectionDataManifest
  }), error => error.code === 'WPR_V2_MODEL_SELECTION_ARTIFACT_IDENTITIES_MISMATCH',
  'a re-signed model-selection receipt cannot substitute a Plan §7.1 data-manifest identity');

  const { bindingSha256: ignoredCalibrationDigest, calibration: boundCalibrationArtifact, ...calibrationCore } = calibrationBinding;
  const alteredCalibrationCore = {
    ...calibrationCore,
    artifactHashes: { ...calibrationCore.artifactHashes, simulator: '1'.repeat(64) }
  };
  const alteredCalibrationBinding = {
    ...alteredCalibrationCore,
    calibration: boundCalibrationArtifact,
    bindingSha256: digest(alteredCalibrationCore)
  };
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding: alteredCalibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest
  }), error => error.code === 'WPR_V2_CALIBRATION_BINDING_MISMATCH',
  'a re-signed calibration binding cannot substitute a Plan §7.1 simulator identity');
  const alteredCalibrationDataManifestCore = {
    ...calibrationCore,
    artifactHashes: { ...calibrationCore.artifactHashes, dataManifest: '8'.repeat(64) }
  };
  const alteredCalibrationDataManifest = {
    ...alteredCalibrationDataManifestCore,
    calibration: boundCalibrationArtifact,
    bindingSha256: digest(alteredCalibrationDataManifestCore)
  };
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding: alteredCalibrationDataManifest, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest
  }), error => error.code === 'WPR_V2_CALIBRATION_BINDING_MISMATCH',
  'a re-signed calibration binding cannot substitute a Plan §7.1 data-manifest identity');

  const rootClusterPairs = calibrationCore.calibrationRootClusterPairs;
  assert.ok(rootClusterPairs.length >= 2, 'cell binding fixture must contain multiple calibration roots');
  const forgedCellRootClusterPairs = rootClusterPairs.map((pair, index) => index === 0
    ? { ...pair, initialStateCluster: rootClusterPairs[1].initialStateCluster }
    : index === 1
      ? { ...pair, initialStateCluster: rootClusterPairs[0].initialStateCluster }
      : pair);
  const forgedCellBindingCore = {
    ...calibrationCore,
    calibrationRootClusterPairs: forgedCellRootClusterPairs
  };
  const forgedCellBinding = {
    ...forgedCellBindingCore,
    calibration: boundCalibrationArtifact,
    bindingSha256: digest(forgedCellBindingCore)
  };
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding: forgedCellBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest
  }), error => error.code === 'WPR_V2_CALIBRATION_BINDING_MISMATCH',
  'a re-signed cell binding cannot substitute a different canonical root/cluster assignment from its calibration artifact');

  const originalSplit = makeSplitManifest([validBindingProbe]);
  const { sha256: ignoredSplitDigest, ...originalSplitCore } = originalSplit;
  const alteredSplitCore = {
    ...originalSplitCore,
    artifactHashes: { ...originalSplitCore.artifactHashes, dataManifest: '2'.repeat(64) }
  };
  const alteredSplitManifest = {
    ...alteredSplitCore,
    sha256: gate.finalSplitManifestSha256V2(alteredSplitCore)
  };
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: alteredSplitManifest, evaluationManifest
  }), error => error.code === 'WPR_V2_SPLIT_ARTIFACT_IDENTITIES_MISMATCH',
  're-signing the split manifest cannot substitute a different per-cell data-manifest identity');
  const alteredSplitSimulatorCore = {
    ...originalSplitCore,
    artifactHashes: { ...originalSplitCore.artifactHashes, simulator: '7'.repeat(64) }
  };
  const alteredSplitSimulator = {
    ...alteredSplitSimulatorCore,
    sha256: gate.finalSplitManifestSha256V2(alteredSplitSimulatorCore)
  };
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: alteredSplitSimulator, evaluationManifest
  }), error => error.code === 'WPR_V2_SPLIT_ARTIFACT_IDENTITIES_MISMATCH',
  're-signing the split manifest cannot substitute a different per-cell simulator identity');

  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe],
    artifactHashes: { ...artifactHashes, populationContract: '0'.repeat(64) },
    calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest
  }), error => error.code === 'WPR_V2_POPULATION_CONTRACT_IDENTITY_MISMATCH',
  'populationContract remains the independently recomputed controller-population identity');

  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe],
    artifactHashes: { ...artifactHashes, classRosterContract: '0'.repeat(64) },
    calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest
  }), error => error.code === 'WPR_V2_CLASS_ROSTER_IDENTITY_MISMATCH',
  'class/roster digest must independently reproduce from the canonical roster contract');

  const invalidControllerDomain = {
    ...makePopulationContract('engine_vs_defense_ai', '5v5'),
    controllerCounts: {
      ally: { engine: 4, gameAi: 1, player: 0 },
      enemy: { engine: 0, gameAi: 5, player: 0 }
    }
  };
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '5v5',
    rows: [validBindingProbe],
    populationDomainContract: invalidControllerDomain,
    artifactHashes: { ...artifactHashes, populationContract: digest(invalidControllerDomain) },
    calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest
  }), /engine_vs_defense_ai 5v5 must be an all-Engine ally roster/,
  're-signing controller counts does not bypass the canonical population-domain topology');

  assert.throws(() => gate.validateClassRosterContractV2({
    ...classRosterContract,
    supportedClassIds: classRosterContract.supportedClassIds.slice(1)
  }), error => error.code === 'WPR_V2_CLASS_ROSTER_CONTRACT_INVALID',
  'the class/roster contract must include exactly all twelve supported classes');

  const missingClassRow = {
    ...validBindingProbe,
    classRosterContract: {
      ...classRosterContract,
      supportedClassIds: classRosterContract.supportedClassIds.slice(1)
    }
  };
  missingClassRow.rowSha256 = gate.finalHoldoutRowSha256V2(missingClassRow);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [missingClassRow], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest
  }), error => error.code === 'WPR_V2_ROW_CLASS_ROSTER_CONTRACT_INVALID',
  're-signing a binary row cannot substitute an incomplete class/roster body');
}

// Initial-state hashes identify bytes, not case-sensitive spellings. Every
// pair of the four split partitions must reject a mixed-case alias, and each
// individual partition must reject duplicate aliases within its own list.
{
  const partitionNames = [
    'trainingRootHashes',
    'modelSelectionRootHashes',
    'calibrationRootHashes',
    'finalTestRootHashes'
  ];
  const base = {
    artifactHashes: { ...artifactHashes },
    populationDomainContract: domainContract,
    classRosterContract,
    trainingClusters: ['training-root'],
    modelSelectionClusters: ['model-selection-root'],
    calibrationClusters: ['calibration-root'],
    finalTestClusters: ['final-test-root'],
    trainingRootHashes: ['1'.repeat(64)],
    modelSelectionRootHashes: ['2'.repeat(64)],
    calibrationRootHashes: ['3'.repeat(64)],
    finalTestRootHashes: ['4'.repeat(64)]
  };
  function rejectSplit(core, code) {
    const manifest = { ...core, sha256: gate.finalSplitManifestSha256V2(core) };
    assert.throws(() => gate.validateFinalSplitManifestV2(
      manifest,
      core.finalTestClusters,
      core.finalTestRootHashes,
      core.trainingRootHashes,
      core.modelSelectionClusters,
      core.modelSelectionRootHashes,
      core.calibrationRootHashes,
      classRosterContract,
      artifactHashes,
      domainContract
    ), error => error.code === code);
  }

  const splitWithoutRoster = { ...base };
  delete splitWithoutRoster.classRosterContract;
  const splitWithoutRosterManifest = {
    ...splitWithoutRoster,
    sha256: gate.finalSplitManifestSha256V2(splitWithoutRoster)
  };
  assert.throws(() => gate.validateFinalSplitManifestV2(
    splitWithoutRosterManifest,
    base.finalTestClusters,
    base.finalTestRootHashes,
    base.trainingRootHashes,
    base.modelSelectionClusters,
    base.modelSelectionRootHashes,
    base.calibrationRootHashes,
    classRosterContract,
    artifactHashes,
    domainContract
  ), error => error.code === 'WPR_V2_SPLIT_CLASS_ROSTER_CONTRACT_MISSING',
  'a split manifest must carry the class/roster body explicitly; an outer digest cannot supply it');

  const alias = 'a'.repeat(64);
  for (let left = 0; left < partitionNames.length; left++) {
    for (let right = left + 1; right < partitionNames.length; right++) {
      const core = { ...base };
      core[partitionNames[left]] = [alias];
      core[partitionNames[right]] = [alias.toUpperCase()];
      rejectSplit(core, 'WPR_V2_SPLIT_ROOT_HASH_LEAKAGE');
    }
  }
  for (const name of partitionNames) {
    const core = { ...base, [name]: [alias, alias.toUpperCase()] };
    rejectSplit(core, 'WPR_V2_SPLIT_ROOT_HASH_MANIFEST_INVALID');
  }
}

{
  const mixedCaseAliasRows = [
    makeEvidenceRow(28, { rootSha256: 'b'.repeat(64) }),
    makeEvidenceRow(29, { rootSha256: 'B'.repeat(64) })
  ];
  mixedCaseAliasRows.forEach(row => { row.rowSha256 = gate.finalHoldoutRowSha256V2(row); });
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: mixedCaseAliasRows, artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest(mixedCaseAliasRows, { finalTestRootHashes: ['b'.repeat(64)] }), evaluationManifest
  }), error => error.code === 'WPR_V2_ROOT_CLUSTER_IDENTITY_MISMATCH',
  'one initial-state hash cannot be assigned to multiple holdout clusters by changing hex casing');
}

{
  const validBindingProbe = makeEvidenceRow(0);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe]), evaluationManifest
  }), error => error.code === 'WPR_V2_SAMPLE_FLOOR_NOT_MET',
  'matching calibration and split hashes should pass provenance checks before the expected sample-floor rejection');

  // Non-binary-only roots are part of the final-test split, but not the binary denominator.
  {
    const binaryProbe = makeEvidenceRow(8101);
    const makeSplitNonBinaryRow = (observationId, outcomeType, sourceOutcome, reasonCode, cluster) => {
      const terminalOutcome = { observationId, result: sourceOutcome, sourceOutcome, reasonCode, decisive: false };
      const row = {
        schema: 'veyra.wpr.v2.non_binary_outcome_row.v1',
        populationId: 'engine_vs_defense_ai',
        matchMode: '1v1',
        observationId,
        cluster,
        rootSha256: digest({ nonBinaryOnlyRoot: cluster }),
        terminalOutcome,
        terminalOutcomeSha256: digest(terminalOutcome),
        outcomeType,
        classRosterContract,
        classRosterContractSha256,
        populationDomainContract: domainContract,
        populationDomainContractSha256: domainContractSha256,
        sourceOutcome,
        reasonCode,
        artifactHashes: { ...artifactHashes },
        rowSha256: null
      };
      row.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(row);
      return row;
    };
    const splitDraw = makeSplitNonBinaryRow(
      'split-draw-observation', 'draw', 'draw', 'terminal_draw', 'split-draw-only-root');
    const splitOther = makeSplitNonBinaryRow(
      'split-other-observation', 'non_binary', 'aborted_terminal', 'match_abandoned', 'split-other-only-root');

    // Plan 06 §7.2: distinct exact initial-state hashes may share one
    // independent cluster when they are mirrored/derived from common ancestry.
    // The complete root inventory must retain all hashes while all sample and
    // bootstrap independence counts remain based on the single cluster ID.
    const sharedCluster = 'shared-derived-root-cluster';
    const sharedBinaryRows = [
      makeEvidenceRow(8201, {
        cluster: sharedCluster,
        rootSha256: digest({ sharedClusterRoot: 'binary-a' })
      }),
      makeEvidenceRow(8202, {
        cluster: sharedCluster,
        rootSha256: digest({ sharedClusterRoot: 'binary-b' })
      })
    ];
    const sharedNonBinary = makeSplitNonBinaryRow(
      'shared-cluster-nonbinary-a', 'non_binary', 'aborted_terminal',
      'match_abandoned', sharedCluster);
    sharedNonBinary.rootSha256 = digest({ sharedClusterRoot: 'non-binary-a' });
    sharedNonBinary.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(sharedNonBinary);
    const sharedNonBinarySecond = makeSplitNonBinaryRow(
      'shared-cluster-nonbinary-b', 'non_binary', 'aborted_terminal',
      'match_abandoned', sharedCluster);
    sharedNonBinarySecond.rootSha256 = digest({ sharedClusterRoot: 'non-binary-b' });
    sharedNonBinarySecond.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(sharedNonBinarySecond);
    const sharedAuditEvidence = gate.summarizeNonBinaryOutcomeAuditV2(
      [sharedNonBinary, sharedNonBinarySecond], {
        binaryRows: sharedBinaryRows,
        populationId: 'engine_vs_defense_ai',
        matchMode: '1v1',
        artifactHashes,
        classRosterContract,
        populationDomainContract: domainContract
      });
    assert.equal(sharedAuditEvidence.summary.nonBinaryRootClusterCount, 1,
      'distinct binary and non-binary root hashes in one declared cluster remain one independent cluster');
    assert.equal(sharedAuditEvidence.summary.totalNonBinaryOutcomeCount, 2);
    const sharedRootHashes = [...new Set([
      ...sharedBinaryRows.map(row => row.rootSha256),
      sharedNonBinary.rootSha256,
      sharedNonBinarySecond.rootSha256
    ])].sort();
    assert.throws(() => validateCellEvidence({
      populationId: 'engine_vs_defense_ai',
      matchMode: '1v1',
      rows: sharedBinaryRows,
      nonBinaryOutcomeAudit: [sharedNonBinary, sharedNonBinarySecond],
      artifactHashes,
      calibrationBinding,
      frozenModel,
      splitManifest: makeSplitManifest(sharedBinaryRows, {
        finalTestClusters: [sharedCluster],
        finalTestRootHashes: sharedRootHashes
      }),
      evaluationManifest
    }), error => error.code === 'WPR_V2_SAMPLE_FLOOR_NOT_MET',
    'distinct initial-state hashes within one shared root cluster must pass provenance and split checks before the expected binary sample-floor rejection');

    // Inverse alias remains forbidden: one exact initial-state hash cannot be
    // assigned to two different independent clusters.
    const crossClusterRootAlias = {
      ...sharedNonBinary,
      cluster: sharedCluster + '-forged',
      rootSha256: sharedBinaryRows[0].rootSha256,
      rowSha256: null
    };
    crossClusterRootAlias.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(crossClusterRootAlias);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([crossClusterRootAlias], {
      binaryRows: [sharedBinaryRows[0]],
      populationId: 'engine_vs_defense_ai',
      matchMode: '1v1',
      artifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_ROOT_IDENTITY_MISMATCH',
    'the non-binary audit must still reject one exact root hash assigned to a different cluster');
    const expectedClusters = [binaryProbe.cluster, splitDraw.cluster, splitOther.cluster].sort();
    const expectedRoots = [binaryProbe.rootSha256, splitDraw.rootSha256, splitOther.rootSha256].sort();
    const completeInput = {
      populationId: 'engine_vs_defense_ai',
      matchMode: '1v1',
      rows: [binaryProbe],
      nonBinaryOutcomeAudit: [splitDraw, splitOther],
      artifactHashes,
      calibrationBinding,
      frozenModel,
      splitManifest: makeSplitManifest([binaryProbe], {
        finalTestClusters: expectedClusters,
        finalTestRootHashes: expectedRoots
      }),
      evaluationManifest
    };
    assert.throws(() => validateCellEvidence(completeInput),
      error => error.code === 'WPR_V2_SAMPLE_FLOOR_NOT_MET',
      'the split accepts binary plus two non-binary-only root identities before the binary sample floor is checked');
    assert.throws(() => validateCellEvidence({
      ...completeInput,
      splitManifest: makeSplitManifest([binaryProbe], {
        finalTestClusters: expectedClusters.slice(0, 2),
        finalTestRootHashes: expectedRoots.slice(0, 2)
      })
    }), error => error.code === 'WPR_V2_FINAL_TEST_MANIFEST_MISMATCH',
    'the final-test split must reject a manifest that omits a non-binary-only root cluster');
  }

  const crossWiredCalibration = {
    ...calibrationBinding,
    modelSha256: 'f'.repeat(64)
  };
  const { calibration, bindingSha256, ...bindingCore } = crossWiredCalibration;
  crossWiredCalibration.bindingSha256 = digest(bindingCore);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [validBindingProbe], artifactHashes, calibrationBinding: crossWiredCalibration, frozenModel,
    splitManifest: makeSplitManifest([validBindingProbe])
  }), error => error.code === 'WPR_V2_CALIBRATION_BINDING_MISMATCH');

  const aliasedRootRows = [
    makeEvidenceRow(8, { rootSha256: digest({ sharedRoot: true }) }),
    makeEvidenceRow(9, { rootSha256: digest({ sharedRoot: true }) })
  ];
  aliasedRootRows.forEach(row => { row.rowSha256 = gate.finalHoldoutRowSha256V2(row); });
  aliasedRootRows[1].cluster = aliasedRootRows[0].cluster + '-forged';
  aliasedRootRows[1].rowSha256 = gate.finalHoldoutRowSha256V2(aliasedRootRows[1]);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: aliasedRootRows, artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest(aliasedRootRows), evaluationManifest
  }), error => error.code === 'WPR_V2_ROOT_CLUSTER_IDENTITY_MISMATCH');

  const trainingRootAlias = makeEvidenceRow(10, { rootSha256: modelTrainingInitialStateHashes[0] });
  trainingRootAlias.rowSha256 = gate.finalHoldoutRowSha256V2(trainingRootAlias);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [trainingRootAlias], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([trainingRootAlias]), evaluationManifest
  }), error => error.code === 'WPR_V2_SPLIT_ROOT_HASH_LEAKAGE',
  'a final-test root hash must not alias a model-training root under a new cluster label');

  const calibrationRootAlias = makeEvidenceRow(11, { rootSha256: calibrationInitialStateHashes[0] });
  calibrationRootAlias.rowSha256 = gate.finalHoldoutRowSha256V2(calibrationRootAlias);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [calibrationRootAlias], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([calibrationRootAlias]), evaluationManifest
  }), error => error.code === 'WPR_V2_SPLIT_ROOT_HASH_LEAKAGE',
  'a final-test root hash must not alias a calibration root under a new cluster label');

  const modelSelectionRootAlias = makeEvidenceRow(12);
  modelSelectionRootAlias.rowSha256 = gate.finalHoldoutRowSha256V2(modelSelectionRootAlias);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [modelSelectionRootAlias], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([modelSelectionRootAlias], {
      modelSelectionRootHashes: [modelSelectionRootAlias.rootSha256]
    }), evaluationManifest
  }), error => error.code === 'WPR_V2_SPLIT_ROOT_HASH_LEAKAGE',
  'a final-test root hash must not alias a model-selection root under a new cluster label');

  const missingSelectionReceipt = makeEvidenceRow(21);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [missingSelectionReceipt], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([missingSelectionReceipt]), evaluationManifest,
    modelSelectionEvidence: null
  }), error => error.code === 'WPR_V2_MODEL_SELECTION_EVIDENCE_MISSING');

  const alteredSelectionReceipt = { ...makeModelSelectionEvidence(), receiptSha256: 'f'.repeat(64) };
  const alteredReceiptProbe = makeEvidenceRow(22);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [alteredReceiptProbe], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([alteredReceiptProbe]), evaluationManifest,
    modelSelectionEvidence: alteredSelectionReceipt
  }), error => error.code === 'WPR_V2_MODEL_SELECTION_RECEIPT_DIGEST_MISMATCH');

  const selectionInventoryMismatch = makeModelSelectionEvidence({
    rootRows: [{
      initialStateCluster: 'selection-root-forged',
      initialStateSha256: digest({ modelSelectionRoot: 'forged' })
    }]
  });
  const inventoryProbe = makeEvidenceRow(23);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [inventoryProbe], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([inventoryProbe]), evaluationManifest,
    modelSelectionEvidence: selectionInventoryMismatch
  }), error => error.code === 'WPR_V2_SPLIT_ROOT_HASH_MANIFEST_MISMATCH');

  const wrongSelectedModel = makeModelSelectionEvidence({
    selectedModelSha256: 'f'.repeat(64),
    candidateModelSha256s: ['f'.repeat(64)]
  });
  const wrongSelectionProbe = makeEvidenceRow(24);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [wrongSelectionProbe], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([wrongSelectionProbe]), evaluationManifest,
    modelSelectionEvidence: wrongSelectedModel
  }), error => error.code === 'WPR_V2_MODEL_SELECTION_SELECTED_MODEL_INVALID');
}

{
  const duplicateObservationRows = [
    makeEvidenceRow(1),
    makeEvidenceRow(2, { observationId: 'observation-1' })
  ];
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: duplicateObservationRows, artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest(duplicateObservationRows), evaluationManifest
  }), error => error.code === 'WPR_V2_OBSERVATION_ID_INVALID');

  const firstTerminalOutcome = makeEvidenceRow(3);
  const duplicateOutcomeRows = [
    firstTerminalOutcome,
    makeEvidenceRow(4, {
      y: firstTerminalOutcome.y,
      terminalOutcome: firstTerminalOutcome.terminalOutcome,
      terminalOutcomeSha256: firstTerminalOutcome.terminalOutcomeSha256
    })
  ];
  duplicateOutcomeRows[1].rowSha256 = gate.finalHoldoutRowSha256V2(duplicateOutcomeRows[1]);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: duplicateOutcomeRows, artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest(duplicateOutcomeRows), evaluationManifest
  }), error => error.code === 'WPR_V2_DUPLICATE_TERMINAL_OUTCOME');

  const rawProbabilityMismatch = makeEvidenceRow(12, { rawP: 0.4 });
  rawProbabilityMismatch.rowSha256 = gate.finalHoldoutRowSha256V2(rawProbabilityMismatch);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [rawProbabilityMismatch], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([rawProbabilityMismatch]), evaluationManifest
  }), error => error.code === 'WPR_V2_RAW_PREDICTION_MISMATCH');

  const calibratedProbabilityMismatch = makeEvidenceRow(13, { p: 0.4 });
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [calibratedProbabilityMismatch], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([calibratedProbabilityMismatch]), evaluationManifest
  }), error => error.code === 'WPR_V2_CALIBRATED_PREDICTION_MISMATCH');

  const contradictoryProbabilityFields = makeEvidenceRow(25, { p: 0.5, unclippedP: 0.4 });
  contradictoryProbabilityFields.rowSha256 = gate.finalHoldoutRowSha256V2(contradictoryProbabilityFields);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [contradictoryProbabilityFields], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([contradictoryProbabilityFields]), evaluationManifest
  }), error => ['WPR_V2_CALIBRATED_PROBABILITY_FIELDS_MISMATCH', 'WPR_V2_UNCLIPPED_PROBABILITY_MISMATCH'].includes(error.code));

  const nonNumericUnclippedProbability = makeEvidenceRow(26, { unclippedP: null });
  nonNumericUnclippedProbability.rowSha256 = gate.finalHoldoutRowSha256V2(nonNumericUnclippedProbability);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [nonNumericUnclippedProbability], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([nonNumericUnclippedProbability]), evaluationManifest
  }), { code: 'WPR_V2_UNCLIPPED_PROBABILITY_INVALID' });

  const featureVectorMismatch = makeEvidenceRow(14, { features: { rawProbability: 0.6 } });
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [featureVectorMismatch], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([featureVectorMismatch]), evaluationManifest
  }), error => error.code === 'WPR_V2_FEATURE_VECTOR_DIGEST_MISMATCH');

  const featureSchemaMismatch = makeEvidenceRow(15, {
    features: { rawProbability: 0.5, unapprovedFeature: 1 }
  });
  featureSchemaMismatch.featureVectorSha256 = digest(featureSchemaMismatch.features);
  featureSchemaMismatch.rowSha256 = gate.finalHoldoutRowSha256V2(featureSchemaMismatch);
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [featureSchemaMismatch], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([featureSchemaMismatch]), evaluationManifest
  }), error => error.code === 'WPR_V2_FEATURE_SCHEMA_MISMATCH');

  const terminalLabelMismatch = makeEvidenceRow(16, {
    terminalOutcome: { result: 'ally', decisive: true, outcomeId: 'terminal-16' }
  });
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [terminalLabelMismatch], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([terminalLabelMismatch]), evaluationManifest
  }), error => error.code === 'WPR_V2_TERMINAL_OUTCOME_INVALID');

  const weightedRow = makeEvidenceRow(17, { weight: 1 });
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [weightedRow], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([weightedRow]), evaluationManifest
  }), error => error.code === 'WPR_V2_REWEIGHTED_ROW_FORBIDDEN');

  const tampered = makeEvidenceRow(5);
  tampered.p = 0.99;
  assert.throws(() => validateCellEvidence({
    populationId: 'engine_vs_defense_ai', matchMode: '1v1',
    rows: [tampered], artifactHashes, calibrationBinding, frozenModel,
    splitManifest: makeSplitManifest([tampered]), evaluationManifest
  }), error => error.code === 'WPR_V2_ROW_DIGEST_MISMATCH');
}

{
  const finalRows = Array.from({ length: 4 }, (_, index) => makeEvidenceRow(20 + index));
  const splitSha = 'a'.repeat(64);
  const subgroupCore = {
    predeclaredStrataIds: ['alive-standard','archer-class','controller-standard','roster-one','state-standard'],
    strataDefinitions: [
      { stratumId: 'alive-standard', equals: { aliveCount: { ally: 1, enemy: 1 } } },
      { stratumId: 'archer-class', equals: { classId: 'Archer' } },
      { stratumId: 'controller-standard', equals: { controllerCounts: {
        ally: { engine: 1, gameAi: 0, player: 0 },
        enemy: { engine: 0, gameAi: 1, player: 0 }
      } } },
      { stratumId: 'roster-one', equals: { rosterSize: 1 } },
      { stratumId: 'state-standard', equals: { supportedState: 'standard' } }
    ],
    finalHoldoutSplitSha256: splitSha,
    predeclaredBeforeFinalHoldout: true,
    allApplicableStrataEnumerated: true,
    noPostHocMerging: true
  };
  const subgroupManifest = { ...subgroupCore, sha256: digest(subgroupCore) };
  const normalizedFinalRows = finalRows.map(row => ({ ...row, unclippedP: row.p }));
  const subgroup = gate.evaluateWprSubgroupsV2({
    predeclaredStrataIds: subgroupCore.predeclaredStrataIds,
    subgroups: [
      { stratumId: 'alive-standard', rows: finalRows },
      { stratumId: 'archer-class', rows: finalRows },
      { stratumId: 'controller-standard', rows: finalRows },
      { stratumId: 'roster-one', rows: finalRows },
      { stratumId: 'state-standard', rows: finalRows }
    ],
    subgroupManifest,
    finalHoldoutRows: normalizedFinalRows,
    finalHoldoutSplitSha256: splitSha
  });
  assert.equal(subgroup.status, 'complete');
  assert.equal(subgroup.strata[0].stratumId, 'alive-standard');
  assert.equal(subgroup.strata[0].status, 'descriptive_only');
  assert.equal(subgroup.strata.every(stratum =>
    stratum.metrics?.descriptiveMetricsUnavailable !== true
      && stratum.rawMetrics?.descriptiveMetricsUnavailable !== true), true,
  'below-floor subgroup diagnostics must still produce descriptive score metrics');
  assert.equal(Number.isFinite(subgroup.strata[0].metrics.brier), true,
    'subgroup Brier diagnostics must remain available below qualification floors');
  assert.equal(Number.isFinite(subgroup.strata[0].metrics.logLoss), true,
    'subgroup log-loss diagnostics must remain available below qualification floors');

  // A stratum must include every matching final-holdout observation. A valid
  // subset is not enough: omission could hide poor subgroup predictions.
  const omittedSubset = finalRows.slice(1);
  assert.throws(() => gate.evaluateWprSubgroupsV2({
    predeclaredStrataIds: subgroupCore.predeclaredStrataIds,
    subgroups: [
      { stratumId: 'alive-standard', rows: finalRows },
      { stratumId: 'archer-class', rows: omittedSubset },
      { stratumId: 'controller-standard', rows: finalRows },
      { stratumId: 'roster-one', rows: finalRows },
      { stratumId: 'state-standard', rows: finalRows }
    ],
    subgroupManifest,
    finalHoldoutRows: normalizedFinalRows,
    finalHoldoutSplitSha256: splitSha
  }), error => error.code === 'WPR_V2_SUBGROUP_HOLDOUT_COVERAGE_MISMATCH',
  'subgroup metrics must cover every final-holdout row matching the predeclared stratum');

  const altered = finalRows.map(row => ({ ...row }));
  altered[0].p = 0.99;
  assert.throws(() => gate.evaluateWprSubgroupsV2({
    predeclaredStrataIds: subgroupCore.predeclaredStrataIds,
    subgroups: [
      { stratumId: 'alive-standard', rows: altered },
      { stratumId: 'archer-class', rows: altered },
      { stratumId: 'controller-standard', rows: altered },
      { stratumId: 'roster-one', rows: altered },
      { stratumId: 'state-standard', rows: altered }
    ],
    subgroupManifest,
    finalHoldoutRows: normalizedFinalRows,
    finalHoldoutSplitSha256: splitSha
  }), error => error.code === 'WPR_V2_SUBGROUP_HOLDOUT_MISMATCH');

  const rosterRows = finalRows.map((row, index) => {
    const updated = {
      ...row,
      subgroupDimensions: { ...row.subgroupDimensions, rosterSize: index < 2 ? 4 : 5 }
    };
    updated.rowSha256 = gate.finalHoldoutRowSha256V2(updated);
    return updated;
  });
  const normalizedRosterRows = rosterRows.map(row => ({ ...row, unclippedP: row.p }));
  assert.throws(() => gate.evaluateWprSubgroupsV2({
    predeclaredStrataIds: subgroupCore.predeclaredStrataIds,
    subgroups: [
      { stratumId: 'alive-standard', rows: rosterRows },
      { stratumId: 'archer-class', rows: rosterRows },
      { stratumId: 'controller-standard', rows: rosterRows },
      { stratumId: 'roster-one', rows: rosterRows },
      { stratumId: 'state-standard', rows: rosterRows }
    ],
    subgroupManifest,
    finalHoldoutRows: normalizedRosterRows,
    finalHoldoutSplitSha256: splitSha
  }), error => error.code === 'WPR_V2_SUBGROUP_COVERAGE_INCOMPLETE',
  'all observed roster-size strata must be enumerated before the final holdout is evaluated');

  const rosterCore = {
    ...subgroupCore,
    predeclaredStrataIds: ['alive-standard','archer-class','controller-standard','roster-five','roster-four','state-standard'],
    strataDefinitions: [
      { stratumId: 'alive-standard', equals: { aliveCount: { ally: 1, enemy: 1 } } },
      { stratumId: 'archer-class', equals: { classId: 'Archer' } },
      { stratumId: 'controller-standard', equals: { controllerCounts: {
        ally: { engine: 1, gameAi: 0, player: 0 },
        enemy: { engine: 0, gameAi: 1, player: 0 }
      } } },
      { stratumId: 'roster-five', equals: { rosterSize: 5 } },
      { stratumId: 'roster-four', equals: { rosterSize: 4 } },
      { stratumId: 'state-standard', equals: { supportedState: 'standard' } }
    ]
  };
  const rosterManifest = { ...rosterCore, sha256: digest(rosterCore) };
  const missingDimensionRow = { ...finalRows[0], subgroupDimensions: {
    ...finalRows[0].subgroupDimensions, controllerCounts: undefined
  } };
  delete missingDimensionRow.subgroupDimensions.controllerCounts;
  missingDimensionRow.rowSha256 = gate.finalHoldoutRowSha256V2(missingDimensionRow);
  assert.throws(() => gate.evaluateWprSubgroupsV2({
    predeclaredStrataIds: subgroupCore.predeclaredStrataIds,
    subgroups: subgroupCore.predeclaredStrataIds.map(stratumId => ({
      stratumId, rows: [missingDimensionRow]
    })),
    subgroupManifest,
    finalHoldoutRows: [{ ...missingDimensionRow, unclippedP: missingDimensionRow.p }],
    finalHoldoutSplitSha256: splitSha
  }), error => error.code === 'WPR_V2_SUBGROUP_DIMENSION_MISSING',
  'unsupported or missing subgroup dimensions must not be silently omitted');

  const completeRosterSubgroups = gate.evaluateWprSubgroupsV2({
    predeclaredStrataIds: rosterCore.predeclaredStrataIds,
    subgroups: [
      { stratumId: 'alive-standard', rows: rosterRows },
      { stratumId: 'archer-class', rows: rosterRows },
      { stratumId: 'controller-standard', rows: rosterRows },
      { stratumId: 'roster-four', rows: rosterRows.slice(0, 2) },
      { stratumId: 'roster-five', rows: rosterRows.slice(2, 4) },
      { stratumId: 'state-standard', rows: rosterRows }
    ],
    subgroupManifest: rosterManifest,
    finalHoldoutRows: normalizedRosterRows,
    finalHoldoutSplitSha256: splitSha
  });
  assert.equal(completeRosterSubgroups.strata.length, 6);
  assert.equal(completeRosterSubgroups.descriptiveOnlyStrataCount, 6);
  assert.equal(completeRosterSubgroups.strata[0].missingness.rosterSize.missing, 0);

  assert.throws(() => gate.evaluateWprSubgroupsV2({
    predeclaredStrataIds: rosterCore.predeclaredStrataIds,
    subgroups: [
      { stratumId: 'alive-standard', rows: rosterRows },
      { stratumId: 'archer-class', rows: rosterRows },
      { stratumId: 'controller-standard', rows: rosterRows },
      { stratumId: 'roster-four', rows: rosterRows.slice(0, 2) },
      { stratumId: 'roster-five', rows: [rosterRows[0], rosterRows[2]] },
      { stratumId: 'state-standard', rows: rosterRows }
    ],
    subgroupManifest: rosterManifest,
    finalHoldoutRows: normalizedRosterRows,
    finalHoldoutSplitSha256: splitSha
  }), error => error.code === 'WPR_V2_SUBGROUP_STRATUM_MEMBERSHIP_MISMATCH',
  'every subgroup row must satisfy the manifest equality filter, not merely match a holdout observation ID');
}

{
  const upperKeys = ['eceFixed20','eceFixed50','eceAdaptive20','eceAdaptive50',
    'brier','logLoss','absCalibrationIntercept'];
  const lowerKeys = ['brierSkillScore','logLossSkillScore','rocAuc','averagePrecisionSkill'];
  const testKeys = [...upperKeys, ...lowerKeys, 'calibrationSlope'];
  const classIds = [
    'Archer','Assassin','Berserker','Cleric','Grand Mage','Hunter','Inquisitor',
    'Mage','Magic Knight','Paladin','Saint','Warrior'
  ];

  // The 1,500 low-probability outcomes all fall in one fixed-20 bin,
  // while each corresponding fixed-50 bin has only 500 rows and is therefore
  // below the preregistered 1,000-row reportability floor. The any-bin metric
  // must still catch this fixed-20 calibration gap.
  const calibrationGapProbeRows = [];
  for (const probability of [0.001, 0.021, 0.041]) {
    for (let index = 0; index < 500; index++) {
      calibrationGapProbeRows.push({
        y: 0, p: probability, cluster: 'gap-probe-special-' + probability + '-' + index
      });
    }
  }
  for (let group = 0; group < 45; group++) {
    const probability = 0.11 + group * 0.019;
    const positivesInGroup = Math.round(probability * 200);
    for (let index = 0; index < 200; index++) {
      calibrationGapProbeRows.push({
        y: index < positivesInGroup ? 1 : 0,
        p: probability,
        cluster: 'gap-probe-baseline-' + group + '-' + index
      });
    }
  }
  const calibrationGapProbe = gate.summarizeWprMetricsV2(calibrationGapProbeRows);
  assert.equal(calibrationGapProbe.calibrationGapBinCounts.fixed50, 0);
  assert.ok(calibrationGapProbe.calibrationGapBinCounts.fixed20 >= 1);
  assert.equal(calibrationGapProbe.maxAbsCalibrationGap50, null);
  assert.ok(calibrationGapProbe.maxAbsCalibrationGapAnyPreregisteredBin > 0.01,
    'a fixed-20 bin with at least 1,000 outcomes must be considered even when its fixed-50 sub-bins are individually below the count floor');

  // Keep 20 distinct prediction-tie groups so adaptive-20 and adaptive-50
  // each retain 20 bins, but only two bins meet the 1,000-outcome floor. The
  // two reportable groups sit inside one fixed-width bin and have opposite
  // residuals, so fixed bins cancel while adaptive bins expose both gaps.
  const adaptiveGapProbeRows = [];
  for (let group = 0; group < 20; group++) {
    const probability = 0.205 + group * 0.0005;
    const count = group < 2 ? 1000 : 1;
    const observedRate = group === 0 ? probability + 0.05
      : group === 1 ? probability - 0.05 : probability;
    const positives = Math.round(observedRate * count);
    for (let index = 0; index < count; index++) {
      adaptiveGapProbeRows.push({
        y: index < positives ? 1 : 0,
        p: probability,
        cluster: 'adaptive-gap-' + group + '-' + index
      });
    }
  }
  const adaptiveGapProbe = gate.summarizeWprMetricsV2(adaptiveGapProbeRows);
  assert.equal(adaptiveGapProbe.count, 2018);
  assert.equal(adaptiveGapProbe.calibrationGapBinCounts.fixed20, 1);
  assert.equal(adaptiveGapProbe.calibrationGapBinCounts.fixed50, 1);
  assert.equal(adaptiveGapProbe.calibrationGapBinCounts.adaptive20, 2);
  assert.equal(adaptiveGapProbe.calibrationGapBinCounts.adaptive50, 2);
  assert.ok(adaptiveGapProbe.maxAbsCalibrationGap50 < 0.01,
    'the fixed-width reportable bin must cancel the paired residuals');
  assert.ok(adaptiveGapProbe.maxAbsCalibrationGapAnyPreregisteredBin > 0.049,
    'a reportable adaptive bin must contribute even when fixed-width bins cancel it');
  assert.ok(adaptiveGapProbe.eceAdaptive20 > 0.049);
  assert.ok(adaptiveGapProbe.eceAdaptive50 > 0.049);

  const predictionAudit = [];
  const classAccumulator = new Map(classIds.map(classId => [classId, { outcomes: 0, clusters: new Set() }]));
  for (let bin = 0; bin < 50; bin++) {
    const probability = bin < 25 ? (bin + 1) / 4000 : 1 - (50 - bin) / 4000;
    const positivesInBin = Math.round(probability * 4000);
    for (let clusterInBin = 0; clusterInBin < 400; clusterInBin++) {
      const clusterIndex = bin * 400 + clusterInBin;
      const cluster = 'fixture-root-cluster-' + clusterIndex;
      const rootSha256 = digest({ cluster });
      const classId = classIds[clusterIndex % classIds.length];
      const classCount = classAccumulator.get(classId);
      classCount.clusters.add(cluster);
      for (let rowInCluster = 0; rowInCluster < 10; rowInCluster++) {
        const rowInBin = clusterInBin * 10 + rowInCluster;
        const y = rowInBin < positivesInBin ? 1 : 0;
        const observationId = 'fixture-observation-' + predictionAudit.length;
        const terminalOutcomeSha256 = digest({ observationId, y, decisive: true });
        predictionAudit.push({
          observationId, classId, y, cluster, rootSha256, terminalOutcomeSha256,
          rawUnclippedProbability: probability,
          calibratedUnclippedProbability: probability,
          calibratedEvaluatedProbability: probability,
          rawProbabilityWasClipped: false,
          calibratedProbabilityWasClipped: false,
          rowSha256: digest({ observationId, classId, y, cluster, rootSha256 }),
          classRosterContract
        });
        classCount.outcomes++;
      }
    }
  }
  assert.equal(predictionAudit.length, 200000);
  const classEvidence = classIds.map(classId => {
    const value = classAccumulator.get(classId);
    return {
      classId, outcomes: value.outcomes, rootClusters: value.clusters.size,
      pass: value.outcomes >= 5000 && value.clusters.size >= 500
    };
  });
  const rawMetrics = gate.summarizeWprMetricsV2(predictionAudit.map(row => ({
    y: row.y, p: row.rawUnclippedProbability, cluster: row.cluster
  })));
  const calibratedMetrics = gate.summarizeWprMetricsV2(predictionAudit.map(row => ({
    y: row.y, p: row.calibratedEvaluatedProbability,
    unclippedP: row.calibratedUnclippedProbability,
    probabilityWasClipped: row.calibratedProbabilityWasClipped,
    cluster: row.cluster
  })));
  assert.equal(rawMetrics.calibrationFitConverged, true);
  assert.equal(calibratedMetrics.calibrationFitConverged, true);

  // Exercise the public cell validator with a complete synthetic fixture at
  // the actual Plan 06 Annex A floors. This is evaluator test coverage only:
  // it is not a qualification run, model fit, or final-holdout result.
  {
    const publicRows = predictionAudit.map(row => {
      const features = { rawProbability: row.rawUnclippedProbability };
      const terminalOutcome = {
        result: row.y === 1 ? 'ally' : 'enemy',
        decisive: true,
        outcomeId: row.observationId
      };
      const fullRow = {
        observationId: row.observationId,
        populationId: 'engine_vs_defense_ai',
        matchMode: '1v1',
        y: row.y,
        p: row.calibratedEvaluatedProbability,
        unclippedP: row.calibratedUnclippedProbability,
        probabilityWasClipped: row.calibratedProbabilityWasClipped,
        rawP: row.rawUnclippedProbability,
        cluster: row.cluster,
        classId: row.classId,
        classRosterContract,
        classRosterContractSha256,
        populationDomainContract: domainContract,
        populationDomainContractSha256: domainContractSha256,
        subgroupDimensions: {
          classId: row.classId,
          rosterSize: 1,
          aliveCount: { ally: 1, enemy: 1 },
          controllerCounts: {
            ally: { engine: 1, gameAi: 0, player: 0 },
            enemy: { engine: 0, gameAi: 1, player: 0 }
          },
          supportedState: 'standard'
        },
        rootSha256: row.rootSha256,
        features,
        featureVectorSha256: digest(features),
        terminalOutcome,
        terminalOutcomeSha256: digest(terminalOutcome),
        artifactHashes: { ...baseArtifactHashes }
      };
      fullRow.rowSha256 = gate.finalHoldoutRowSha256V2(fullRow);
      return fullRow;
    });
    const publicCell = gate.validateWprCellEvidenceV2({
      populationId: 'engine_vs_defense_ai',
      matchMode: '1v1',
      rows: publicRows,
      splitManifest: makeSplitManifest(publicRows),
      frozenModel,
      artifactHashes: baseArtifactHashes,
      calibrationBinding,
      evaluationManifest,
      modelSelectionEvidence: makeModelSelectionEvidence(),
      populationDomainContract: domainContract,
      classRosterContract,
      supportedClassIds: classRosterContract.supportedClassIds,
      nonBinaryOutcomeAudit: []
    });
    assert.equal(publicCell.outcomeCount, 200000);
    assert.equal(publicCell.rootClusterCount, 20000);
    assert.equal(publicCell.classEvidence.length, 12);
    assert.equal(publicCell.classEvidence.every(row => row.pass), true);
    assert.deepEqual(publicCell.artifactHashes, baseArtifactHashes);
    assert.deepEqual(publicCell.populationDomainContract, domainContract);
    assert.deepEqual(publicCell.classRosterContract, classRosterContract);
    assert.deepEqual(publicCell.splitManifest.artifactHashes, baseArtifactHashes);
    assert.equal(publicCell.splitManifest.populationDomainContract.populationId, 'engine_vs_defense_ai');
    assert.deepEqual(publicCell.modelSelectionEvidence.receiptEvidence.artifactHashes, baseArtifactHashes);
    assert.deepEqual(publicCell.calibrationBinding.artifactHashes, baseArtifactHashes);
    assert.deepEqual(publicCell.calibrationBinding.populationDomainContract, domainContract);
    assert.deepEqual(publicCell.calibrationBinding.classRosterContract, classRosterContract);
    assert.equal(publicCell.rows[0].artifactHashes.dataManifest, baseArtifactHashes.dataManifest);
    assert.equal(publicCell.rows[0].rowPopulationContractSha256, domainContractSha256);
    assert.equal(publicCell.rows[0].rowClassRosterContractSha256, classRosterContractSha256);
    assert.equal(publicCell.rows.length, 200000);
  }

  const artifactHashes = {
    engine: digest('matrix-engine'), policy: digest('matrix-policy'),
    featureSchema: digest('matrix-feature-schema'), simulator: digest('matrix-simulator')
  };
  // Annex A reports draws and other non-binary terminal outcomes separately.
  // They are content-addressed, split-bound evidence and never become binary
  // probability rows or enter the Brier/log-loss/bootstrap denominator.
  {
    const binaryRoot = makeEvidenceRow(0);
    const nonBinaryArtifactHashes = { ...baseArtifactHashes };
    const makeNonBinaryRow = (observationId, outcomeType, sourceOutcome, reasonCode) => {
      const terminalOutcome = { observationId, result: sourceOutcome, sourceOutcome, reasonCode, decisive: false };
      const row = {
        schema: 'veyra.wpr.v2.non_binary_outcome_row.v1',
        populationId: 'engine_vs_defense_ai',
        matchMode: '1v1',
        observationId,
        cluster: binaryRoot.cluster,
        rootSha256: binaryRoot.rootSha256,
        terminalOutcome,
        terminalOutcomeSha256: digest(terminalOutcome),
        outcomeType,
        classRosterContract,
        classRosterContractSha256,
        populationDomainContract: domainContract,
        populationDomainContractSha256: domainContractSha256,
        sourceOutcome,
        reasonCode,
        artifactHashes: nonBinaryArtifactHashes,
        rowSha256: null
      };
      row.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(row);
      return row;
    };
    const nonBinaryRows = [
      makeNonBinaryRow('nonbinary-draw-probe', 'draw', 'draw', 'terminal-draw'),
      makeNonBinaryRow('nonbinary-other-probe', 'non_binary', 'aborted_terminal', 'source-marked-non-decisive')
    ];
    const missingRosterNonBinary = {
      ...nonBinaryRows[0],
      classRosterContract: {
        ...classRosterContract,
        supportedClassIds: classRosterContract.supportedClassIds.slice(1)
      },
      rowSha256: null
    };
    missingRosterNonBinary.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(missingRosterNonBinary);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([missingRosterNonBinary], {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai', matchMode: '1v1',
      artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_CLASS_ROSTER_CONTRACT_INVALID',
    're-signing a non-binary row cannot substitute an incomplete class/roster body');

    const wrongPopulationNonBinary = {
      ...nonBinaryRows[0],
      populationDomainContractSha256: '0'.repeat(64),
      rowSha256: null
    };
    wrongPopulationNonBinary.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(wrongPopulationNonBinary);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([wrongPopulationNonBinary], {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai', matchMode: '1v1',
      artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_AUDIT_ROW_INVALID',
    're-signing a non-binary row cannot substitute its population-domain digest');

    const wrongArtifactNonBinary = {
      ...nonBinaryRows[0],
      artifactHashes: { ...nonBinaryRows[0].artifactHashes, dataManifest: '8'.repeat(64) },
      rowSha256: null
    };
    wrongArtifactNonBinary.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(wrongArtifactNonBinary);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([wrongArtifactNonBinary], {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai', matchMode: '1v1',
      artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_AUDIT_ROW_INVALID',
    're-signing a non-binary row cannot substitute a Plan §7.1 data-manifest identity');
    const nonBinary = gate.summarizeNonBinaryOutcomeAuditV2(nonBinaryRows, {
      binaryRows: [binaryRoot],
      populationId: 'engine_vs_defense_ai',
      matchMode: '1v1',
      artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    });
    assert.equal(nonBinary.summary.binaryOutcomeCount, 1);
    assert.equal(nonBinary.summary.drawOutcomeCount, 1);
    assert.equal(nonBinary.summary.otherNonBinaryOutcomeCount, 1);
    assert.equal(nonBinary.summary.totalNonBinaryOutcomeCount, 2);
    assert.equal(nonBinary.summary.nonBinaryRootClusterCount, 1);
    assert.equal(nonBinary.audit.length, 2);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2(undefined, {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai',
      matchMode: '1v1', artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_AUDIT_MISSING',
    'the cell evidence boundary must require an explicit non-binary audit, even when empty');
    const duplicateObservation = {
      ...nonBinaryRows[0],
      observationId: binaryRoot.observationId,
      terminalOutcome: {
        ...nonBinaryRows[0].terminalOutcome,
        observationId: binaryRoot.observationId
      },
      terminalOutcomeSha256: null,
      rowSha256: null
    };
    duplicateObservation.terminalOutcomeSha256 = digest(duplicateObservation.terminalOutcome);
    duplicateObservation.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(duplicateObservation);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([
      duplicateObservation
    ], {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai',
      matchMode: '1v1', artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_OBSERVATION_DUPLICATED',
    'non-binary observations must not be silently counted alongside binary rows');
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([
      { ...nonBinaryRows[0], reasonCode: 'changed-without-row-rehash' }
    ], {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai',
      matchMode: '1v1', artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_AUDIT_ROW_INVALID',
    'the non-binary receipt must bind the exact source outcome and reason');

    const mismatchedTerminalIdentity = {
      ...nonBinaryRows[0],
      observationId: 'nonbinary-mismatched-terminal-id',
      rowSha256: null
    };
    mismatchedTerminalIdentity.rowSha256 =
      gate.nonBinaryOutcomeRowSha256V2(mismatchedTerminalIdentity);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([
      mismatchedTerminalIdentity
    ], {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai',
      matchMode: '1v1', artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_AUDIT_ROW_INVALID',
    'audit observation ID must match the immutable terminal record identity');

    const relabelledDraw = {
      ...nonBinaryRows[0],
      sourceOutcome: 'ally',
      terminalOutcome: { ...nonBinaryRows[0].terminalOutcome, result: 'ally', sourceOutcome: 'ally' },
      terminalOutcomeSha256: null,
      rowSha256: null
    };
    relabelledDraw.terminalOutcomeSha256 = digest(relabelledDraw.terminalOutcome);
    relabelledDraw.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(relabelledDraw);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([relabelledDraw], {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai',
      matchMode: '1v1', artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_AUDIT_ROW_INVALID',
    'a decisive-side result cannot be reclassified as a draw even when its row digest is recomputed');

    const decisiveNonBinary = {
      ...nonBinaryRows[1],
      terminalOutcome: { ...nonBinaryRows[1].terminalOutcome, decisive: true },
      terminalOutcomeSha256: null,
      rowSha256: null
    };
    decisiveNonBinary.terminalOutcomeSha256 = digest(decisiveNonBinary.terminalOutcome);
    decisiveNonBinary.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(decisiveNonBinary);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([decisiveNonBinary], {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai',
      matchMode: '1v1', artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_AUDIT_ROW_INVALID',
    'decisive terminal outcomes cannot be hidden in the non-binary audit');

    const crossWiredRoot = {
      ...nonBinaryRows[0],
      observationId: 'nonbinary-cross-wired-root',
      terminalOutcome: {
        ...nonBinaryRows[0].terminalOutcome,
        observationId: 'nonbinary-cross-wired-root'
      },
      terminalOutcomeSha256: null,
      cluster: 'different-root-cluster',
      rowSha256: null
    };
    crossWiredRoot.terminalOutcomeSha256 = digest(crossWiredRoot.terminalOutcome);
    crossWiredRoot.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(crossWiredRoot);
    assert.throws(() => gate.summarizeNonBinaryOutcomeAuditV2([crossWiredRoot], {
      binaryRows: [binaryRoot], populationId: 'engine_vs_defense_ai',
      matchMode: '1v1', artifactHashes: nonBinaryArtifactHashes,
      classRosterContract,
      populationDomainContract: domainContract
    }), error => error.code === 'WPR_V2_NONBINARY_ROOT_IDENTITY_MISMATCH',
    'one root hash cannot identify more than one root cluster');
  }

  const cells = [];
  const populationIds = [
    'engine_vs_defense_ai',
    'engine_plus_game_ai_teammates_vs_defense_ai',
    'engine_vs_engine'
  ];
  for (const populationId of populationIds) for (const matchMode of ['1v1','5v5']) {
    const intervals = {}, samples = {};
    for (const key of testKeys) {
      const value = calibratedMetrics[key];
      samples[key] = Array(20000).fill(value);
      intervals[key] = { lower99: value, upper99: value, validReplicates: 20000 };
    }
    const bootstrapSeed = gate.v2BootstrapSeedForCell(populationId, matchMode);
    const cellDomainContract = makePopulationContract(populationId, matchMode);
    const verifiedCellDomain = gate.validatePopulationDomain(cellDomainContract);
    const cellArtifactHashes = {
      ...artifactHashes,
      populationContract: verifiedCellDomain.sha256,
      classRosterContract: digest(classRosterContract),
      wpr: digest({ populationId, matchMode, artifact: 'cell-wpr' }),
      opponentPolicy: digest({ populationId, matchMode, artifact: 'opponent' }),
      configuration: digest({ populationId, matchMode, artifact: 'config' }),
      dataManifest: digest({ populationId, matchMode, artifact: 'data' }),
      calibration: digest({ populationId, matchMode, artifact: 'calibration' })
    };
    const cellCalibrationBinding = makeCellCalibrationBinding(cellArtifactHashes, verifiedCellDomain.contract);
    const cellArtifactIdentitySha256 = digest(cellArtifactHashes);
    const cellClassRosterContractSha256 = digest(classRosterContract);
    const cellPredictionAudit = predictionAudit.map(row => {
      const { classRosterContract: ignoredClassRosterContract, ...rowAudit } = row;
      return {
        ...rowAudit,
        artifactHashes: cellArtifactHashes,
        artifactIdentitySha256: cellArtifactIdentitySha256,
        rowPopulationContractSha256: verifiedCellDomain.sha256,
        rowClassRosterContractSha256: cellClassRosterContractSha256
      };
    });
    const modelSelectionEvidence = makeModelSelectionEvidence({
      populationId,
      matchMode,
      populationContractSha256: cellArtifactHashes.populationContract,
      populationDomainContract: verifiedCellDomain.contract,
      artifactHashes: { ...cellArtifactHashes },
      selectedModelSha256: cellArtifactHashes.wpr,
      candidateModelSha256s: [cellArtifactHashes.wpr],
      selectionResultSha256: digest({
        selectedModelSha256: cellArtifactHashes.wpr,
        rule: 'wpr-model-selection-fixture-v1'
      })
    });
    const bootstrap = {
      schema: 'veyra.wpr.v2.bootstrap_receipt.v1',
      method: 'conditional_whole_root_cluster_bootstrap_until_both_classes_v2',
      computation: 'exact_integer_whole_root_multiplicity_score_groups_v1',
      rngSchema: 'sha256_prefix_mulberry32_v1',
      epsilon: calibratedMetrics.probabilityAudit.epsilon,
      missingClassMethod: 'reject_and_redraw_whole_root_clusters_until_both_classes',
      seed: bootstrapSeed,
      replicatesRequested: 20000, attemptedReplicates: 20000, validReplicates: 20000,
      minimumValidReplicates: 20000, classDeficientReplicates: 0, invalidReplicates: 0,
      independentRootClusters: 20000, validReplicateRate: 1, oneSidedConfidenceLevel: 0.99,
      inputRowsSha256: gate.bootstrapInputRowsSha256V2(cellPredictionAudit.map(row => ({
        y: row.y, p: row.calibratedEvaluatedProbability,
        unclippedP: row.calibratedUnclippedProbability,
        probabilityWasClipped: row.calibratedProbabilityWasClipped,
        cluster: row.cluster, rootSha256: row.rootSha256, rowSha256: row.rowSha256
      })), calibratedMetrics.probabilityAudit.epsilon),
      intervals, samples
    };
    bootstrap.receiptSha256 = gate.bootstrapReceiptSha256V2(bootstrap);
    const sampleEvidence = {
      status: 'valid',
      bootstrapSeed,
      outcomeCount: cellPredictionAudit.length,
      rootClusterCount: 20000,
      positiveOutcomes: cellPredictionAudit.reduce((sum, row) => sum + row.y, 0),
      negativeOutcomes: cellPredictionAudit.reduce((sum, row) => sum + (1 - row.y), 0),
      classEvidence,
      artifactHashes: cellArtifactHashes,
      populationDomainContract: verifiedCellDomain.contract,
      classRosterContract,
      frozenModelSha256: cellArtifactHashes.wpr,
      featureSchemaSha256: artifactHashes.featureSchema,
      splitManifestSha256: digest({ populationId, matchMode, artifact: 'split' }),
      calibrationBindingSha256: null,
      modelSelectionReceiptSha256: modelSelectionEvidence.receiptSha256,
      modelSelectionRootRowsSha256: modelSelectionEvidence.rootRowsSha256,
      modelSelectionEvidence,
      observationIdsSha256: digest(cellPredictionAudit.map(row => row.observationId)),
      rowDigestsSha256: digest(cellPredictionAudit.map(row => row.rowSha256)),
      terminalOutcomeDigestsSha256: digest(cellPredictionAudit.map(row => row.terminalOutcomeSha256)),
      rawMetricsSha256: digest(rawMetrics),
      calibratedMetricsSha256: digest(calibratedMetrics),
      bootstrapReceiptSha256: bootstrap.receiptSha256,
      predictionAuditSha256: digest(cellPredictionAudit),
      classEvidenceSha256: digest(classEvidence)
    };
    const makeMatrixNonBinaryRow = (observationId, outcomeType, sourceOutcome, reasonCode, binaryRow) => {
      const terminalOutcome = { observationId, result: sourceOutcome, sourceOutcome, reasonCode, decisive: false };
      const row = {
        schema: 'veyra.wpr.v2.non_binary_outcome_row.v1',
        populationId, matchMode, observationId,
        cluster: binaryRow.cluster,
        rootSha256: binaryRow.rootSha256,
        terminalOutcome,
        terminalOutcomeSha256: digest(terminalOutcome),
        outcomeType, sourceOutcome, reasonCode,
        artifactHashes: sampleEvidence.artifactHashes,
        populationDomainContract: sampleEvidence.populationDomainContract,
        populationDomainContractSha256: digest(sampleEvidence.populationDomainContract),
        classRosterContract,
        classRosterContractSha256: digest(classRosterContract),
        rowSha256: null
      };
      row.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(row);
      return row;
    };
    const nonBinaryOutcomeAudit = populationId === 'engine_vs_defense_ai' && matchMode === '1v1'
      ? [
        makeMatrixNonBinaryRow('matrix-draw-observation', 'draw', 'draw', 'terminal_draw', {
          cluster: 'matrix-draw-only-root',
          rootSha256: digest({ root: 'matrix-draw-only-root' })
        }),
        makeMatrixNonBinaryRow('matrix-other-observation', 'non_binary', 'aborted_terminal', 'match_abandoned', {
          cluster: 'matrix-other-only-root',
          rootSha256: digest({ root: 'matrix-other-only-root' })
        })
      ]
      : [];
    const nonBinaryEvidence = gate.summarizeNonBinaryOutcomeAuditV2(nonBinaryOutcomeAudit, {
      binaryRows: cellPredictionAudit, populationId, matchMode,
      artifactHashes: sampleEvidence.artifactHashes,
      classRosterContract,
      populationDomainContract: sampleEvidence.populationDomainContract
    });
    const finalTestRootClusters = [...new Set([
      ...cellPredictionAudit.map(row => row.cluster),
      ...nonBinaryEvidence.audit.map(row => row.cluster)
    ])].sort();
    const finalTestRootHashes = [...new Set([
      ...cellPredictionAudit.map(row => row.rootSha256.toLowerCase()),
      ...nonBinaryEvidence.audit.map(row => row.rootSha256.toLowerCase())
    ])].sort();
    sampleEvidence.holdoutRootClusterCount = finalTestRootClusters.length;
    sampleEvidence.finalTestRootClusters = finalTestRootClusters;
    sampleEvidence.finalTestRootHashes = finalTestRootHashes;
    sampleEvidence.finalTestRootInventorySha256 = digest({
      finalTestRootClusters,
      finalTestRootHashes
    });
    sampleEvidence.nonBinaryOutcomeAudit = nonBinaryEvidence.audit;
    sampleEvidence.nonBinaryOutcomeSummary = nonBinaryEvidence.summary;
    sampleEvidence.nonBinaryOutcomeAuditSha256 = nonBinaryEvidence.auditSha256;
    sampleEvidence.calibrationBindingSha256 = cellCalibrationBinding.bindingSha256;
    const splitManifest = makeSplitManifest([
      ...cellPredictionAudit,
      ...nonBinaryEvidence.audit
    ], {
      artifactHashes: sampleEvidence.artifactHashes,
      populationDomainContract: sampleEvidence.populationDomainContract,
      classRosterContract
    });
    sampleEvidence.splitManifestSha256 = splitManifest.sha256;
    sampleEvidence.splitManifest = splitManifest;
    sampleEvidence.calibrationBindingSha256 = cellCalibrationBinding.bindingSha256;
    sampleEvidence.calibrationBinding = {
      ...cellCalibrationBinding,
      calibration: calibrationArtifact
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(populationId, matchMode, sampleEvidence);
    cells.push({
      populationId, matchMode, rawMetrics, calibratedMetrics, metrics: calibratedMetrics,
      predictionAudit: cellPredictionAudit,
      splitManifest,
      calibrationBinding: {
        ...cellCalibrationBinding,
        calibration: calibrationArtifact
      },
      nonBinaryOutcomeAudit: nonBinaryEvidence.audit,
      nonBinaryOutcomeSummary: nonBinaryEvidence.summary,
      nonBinaryOutcomeAuditSha256: nonBinaryEvidence.auditSha256,
      sampleEvidence,
      subgroupEvidence: { status: 'complete', qualified: true },
      bootstrap
    });
  }
  assert.equal(new Set(cells.map(cell => cell.bootstrap.seed)).size, 6,
    'each canonical population cell must have its own preregistered deterministic bootstrap seed');
  assert.equal(cells.every(cell => cell.sampleEvidence.bootstrapSeed === cell.bootstrap.seed), true,
    'the exact bootstrap seed must be included in the cell evidence binding');
  assert.equal(gate.v2BootstrapSeedProtocol, 'veyra_plan06_wpr_v2_cell_scoped_bootstrap_seed_v1');

  const matrix = gate.qualifyWprMatrixV2(cells);
  const matrixCellDiagnostics = matrix.cells.map(cell => ({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    sampleEvidencePass: cell.sampleEvidencePass,
    classEvidencePass: cell.classEvidencePass,
    rawCalibratedMetricsBindingPass: cell.rawCalibratedMetricsBindingPass,
    matrixEvidenceFailureReason: cell.matrixEvidenceFailureReason || null,
    bootstrapReceiptPass: cell.bootstrapReceiptPass,
    calibrationGapPointPass: cell.calibrationGapPointPass,
    pointPass: cell.pointPass,
    confidencePass: cell.confidencePass,
    qualified: cell.qualified
  }));
  assert.equal(matrix.qualified, true, JSON.stringify(matrixCellDiagnostics));
  assert.equal(matrix.tests.length, 78);
  assert.equal(matrix.cells.every(cell => cell.classEvidencePass), true);
  assert.equal(matrix.cells.every(cell => cell.rawCalibratedMetricsBindingPass), true);
  assert.equal(matrix.cells.every(cell => cell.bootstrapReceiptPass), true);
  assert.equal(matrix.cells.every(cell => cell.calibrationGapPointPass), true);
  assert.equal(matrix.cells[0].binaryOutcomeCount, 200000);
  assert.equal(matrix.cells[0].drawOutcomeCount, 1);
  assert.equal(matrix.cells[0].otherNonBinaryOutcomeCount, 1);
  assert.equal(matrix.cells[0].totalNonBinaryOutcomeCount, 2);
  assert.equal(matrix.cells[0].holdoutRootClusterCount, 20002);
  assert.equal(matrix.cells[0].binaryRootClusterCount, 20000);
  assert.equal(matrix.cells[0].sampleEvidencePass, true);
  assert.equal(matrix.cells[0].nonBinaryRootClusterCount, 2);
  assert.equal(matrix.cells[0].finalTestRootClusters.includes('matrix-draw-only-root'), true);
  assert.equal(matrix.cells[0].finalTestRootClusters.includes('matrix-other-only-root'), true);
  assert.equal(cells[0].splitManifest.finalTestClusters.length, 20002);
  assert.equal(cells[0].splitManifest.finalTestRootHashes.length, 20002);
  assert.equal(cells[0].sampleEvidence.splitManifestSha256, cells[0].splitManifest.sha256,
    'the evaluated cell carries the exact split manifest validated against its terminal inventory');
  assert.equal(new Set(cells.map(cell => cell.sampleEvidence.artifactHashes.populationContract)).size, 6,
    'each Plan 06 cell carries its own validated controller-population contract digest');
  assert.equal(new Set(cells.map(cell => cell.sampleEvidence.artifactHashes.classRosterContract)).size, 1,
    'all six cells must bind the same canonical twelve-class roster contract');
  assert.equal(matrix.cells.slice(1).every(cell => cell.totalNonBinaryOutcomeCount === 0), true,
    'the matrix exposes binary denominators beside per-cell non-binary counts');

  const forgedControllerComposition = cells.map((cell, index) => {
    if (index !== 1) return cell;
    const populationDomainContract = {
      ...cell.sampleEvidence.populationDomainContract,
      controllerCounts: {
        ally: { engine: 4, gameAi: 1, player: 0 },
        enemy: { engine: 0, gameAi: 5, player: 0 }
      }
    };
    const sampleEvidence = {
      ...cell.sampleEvidence,
      populationDomainContract,
      artifactHashes: {
        ...cell.sampleEvidence.artifactHashes,
        populationContract: digest(populationDomainContract)
      }
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, sampleEvidence };
  });
  assert.equal(gate.qualifyWprMatrixV2(forgedControllerComposition).qualified, false,
    're-signing a mixed-controller roster cannot bypass the canonical controller-population topology');

  const forgedStartingAliveDomain = cells.map((cell, index) => {
    if (index !== 1) return cell;
    const populationDomainContract = {
      ...cell.sampleEvidence.populationDomainContract,
      startingAliveCounts: { ally: 4, enemy: 5 }
    };
    const verifiedDomain = gate.validatePopulationDomain(populationDomainContract);
    const sampleEvidence = {
      ...cell.sampleEvidence,
      populationDomainContract: verifiedDomain.contract,
      artifactHashes: {
        ...cell.sampleEvidence.artifactHashes,
        populationContract: verifiedDomain.sha256
      }
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, sampleEvidence };
  });
  assert.equal(gate.qualifyWprMatrixV2(forgedStartingAliveDomain).qualified, false,
    'a re-signed, valid-shape starting-alive change must fail nested population/receipt replay at matrix boundary');

  function resignMatrixIdentityBundle(identityKey, value) {
    return cells.map(cell => {
      const sampleEvidence = {
        ...cell.sampleEvidence,
        artifactHashes: {
          ...cell.sampleEvidence.artifactHashes,
          [identityKey]: value
        }
      };
      sampleEvidence.metricEvidenceBindingSha256 =
        gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
      return { ...cell, sampleEvidence };
    });
  }
  const forgedMatrixSimulator = gate.qualifyWprMatrixV2(
    resignMatrixIdentityBundle('simulator', digest('forged-matrix-simulator')));
  assert.equal(forgedMatrixSimulator.qualified, false,
    're-signing all six outer matrix receipts cannot replace the simulator identity while nested receipts and row audits retain the original');
  const forgedMatrixDataManifest = gate.qualifyWprMatrixV2(
    resignMatrixIdentityBundle('dataManifest', digest('forged-matrix-data-manifest')));
  assert.equal(forgedMatrixDataManifest.qualified, false,
    're-signing all six outer matrix receipts cannot replace the data-manifest identity while nested receipts and row audits retain the original');

  const forgedClassRoster = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const classRosterContract = {
      ...cell.sampleEvidence.classRosterContract,
      supportedClassIds: cell.sampleEvidence.classRosterContract.supportedClassIds.slice(1)
    };
    const sampleEvidence = {
      ...cell.sampleEvidence,
      classRosterContract,
      artifactHashes: {
        ...cell.sampleEvidence.artifactHashes,
        classRosterContract: digest(classRosterContract)
      }
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, sampleEvidence };
  });
  assert.equal(gate.qualifyWprMatrixV2(forgedClassRoster).qualified, false,
    'a re-signed class roster with a missing supported class must fail canonical class/roster validation');

  const forgedNonBinarySummary = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const sampleEvidence = {
      ...cell.sampleEvidence,
      nonBinaryOutcomeSummary: {
        ...cell.sampleEvidence.nonBinaryOutcomeSummary,
        drawOutcomeCount: cell.sampleEvidence.nonBinaryOutcomeSummary.drawOutcomeCount + 1
      }
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, sampleEvidence };
  });
  const forgedNonBinaryMatrix = gate.qualifyWprMatrixV2(forgedNonBinarySummary);
  assert.equal(forgedNonBinaryMatrix.qualified, false,
    'the matrix must derive draw/non-binary counts from the bound terminal-outcome audit');
  assert.equal(forgedNonBinaryMatrix.cells[0].sampleEvidencePass, false);

  const tamperedNonBinaryAudit = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const nonBinaryOutcomeAudit = cell.nonBinaryOutcomeAudit.map((row, rowIndex) =>
      rowIndex === 0 ? { ...row, reasonCode: 'tampered_reason_without_rehash' } : row);
    return { ...cell, nonBinaryOutcomeAudit };
  });
  const tamperedNonBinaryAuditMatrix = gate.qualifyWprMatrixV2(tamperedNonBinaryAudit);
  assert.equal(tamperedNonBinaryAuditMatrix.qualified, false,
    'a changed non-binary source record without a matching row digest must be rejected');

  function resignNonBinaryAuditCell(cell, audit) {
    // Recreate the complete canonical receipt after each adversarial mutation:
    // sorted audit rows, derived category counts, full binary+non-binary
    // final-test root inventory, inventory digest and outer evidence binding.
    // A matrix rejection must therefore be caused by the semantic/membership
    // violation under test, not by stale metadata.
    const canonicalAudit = [...audit].sort((a, b) =>
      a.observationId.localeCompare(b.observationId));
    const auditSha256 = digest(canonicalAudit);
    const nonBinaryOutcomeSummary = {
      schema: cell.sampleEvidence.nonBinaryOutcomeSummary.schema,
      binaryOutcomeCount: cell.predictionAudit.length,
      drawOutcomeCount: canonicalAudit.filter(row => row.outcomeType === 'draw').length,
      otherNonBinaryOutcomeCount: canonicalAudit.filter(row => row.outcomeType === 'non_binary').length,
      totalNonBinaryOutcomeCount: canonicalAudit.length,
      nonBinaryRootClusterCount: new Set(canonicalAudit.map(row => row.cluster)).size,
      auditSha256
    };
    const finalTestRootClusters = [...new Set([
      ...cell.predictionAudit.map(row => row.cluster),
      ...canonicalAudit.map(row => row.cluster)
    ])].sort();
    const finalTestRootHashes = [...new Set([
      ...cell.predictionAudit.map(row => row.rootSha256.toLowerCase()),
      ...canonicalAudit.map(row => row.rootSha256.toLowerCase())
    ])].sort();
    const finalTestRootInventorySha256 = digest({
      finalTestRootClusters,
      finalTestRootHashes
    });
    const sampleEvidence = {
      ...cell.sampleEvidence,
      holdoutRootClusterCount: finalTestRootClusters.length,
      finalTestRootClusters,
      finalTestRootHashes,
      finalTestRootInventorySha256,
      nonBinaryOutcomeAudit: canonicalAudit,
      nonBinaryOutcomeSummary,
      nonBinaryOutcomeAuditSha256: auditSha256
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return {
      ...cell,
      nonBinaryOutcomeAudit: canonicalAudit,
      nonBinaryOutcomeSummary,
      nonBinaryOutcomeAuditSha256: auditSha256,
      sampleEvidence
    };
  }
  function rehashNonBinaryRow(row, changes) {
    const changed = { ...row, ...changes, rowSha256: null };
    changed.rowSha256 = gate.nonBinaryOutcomeRowSha256V2(changed);
    return changed;
  }
  const relabelledMatrix = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const changed = rehashNonBinaryRow(cell.nonBinaryOutcomeAudit[0], { outcomeType: 'non_binary' });
    return resignNonBinaryAuditCell(cell, cell.nonBinaryOutcomeAudit.map((row, rowIndex) =>
      rowIndex === 0 ? changed : row));
  });
  const relabelledMatrixResult = gate.qualifyWprMatrixV2(relabelledMatrix);
  assert.equal(relabelledMatrixResult.qualified, false,
    're-hashing a draw as non_binary cannot bypass the terminal-result/category consistency check');

  const reasonTamperedMatrix = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const changed = rehashNonBinaryRow(cell.nonBinaryOutcomeAudit[0], { reasonCode: 'forged_reason' });
    return resignNonBinaryAuditCell(cell, cell.nonBinaryOutcomeAudit.map((row, rowIndex) =>
      rowIndex === 0 ? changed : row));
  });
  const reasonTamperedMatrixResult = gate.qualifyWprMatrixV2(reasonTamperedMatrix);
  assert.equal(reasonTamperedMatrixResult.qualified, false,
    're-hashing a changed reason cannot bypass the source terminal-record reason binding');

  const sourceOutcomeTamperedMatrix = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const changed = rehashNonBinaryRow(cell.nonBinaryOutcomeAudit[0], {
      sourceOutcome: 'contradictory_source_result'
    });
    return resignNonBinaryAuditCell(cell, cell.nonBinaryOutcomeAudit.map((row, rowIndex) =>
      rowIndex === 0 ? changed : row));
  });
  const sourceOutcomeTamperedMatrixResult =
    gate.qualifyWprMatrixV2(sourceOutcomeTamperedMatrix);
  assert.equal(sourceOutcomeTamperedMatrixResult.qualified, false,
    're-signing a sourceOutcome that conflicts with the terminal record result must still fail matrix verification');

  const observationTamperedMatrix = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const original = cell.nonBinaryOutcomeAudit[0];
    const nextObservationId = cell.predictionAudit[0].observationId;
    const terminalOutcome = { ...original.terminalOutcome, observationId: nextObservationId };
    const changed = rehashNonBinaryRow(original, {
      observationId: nextObservationId,
      terminalOutcome,
      terminalOutcomeSha256: digest(terminalOutcome)
    });
    return resignNonBinaryAuditCell(cell, cell.nonBinaryOutcomeAudit.map((row, rowIndex) =>
      rowIndex === 0 ? changed : row));
  });
  const observationTamperedMatrixResult = gate.qualifyWprMatrixV2(observationTamperedMatrix);
  assert.equal(observationTamperedMatrixResult.qualified, false,
    're-hashing a binary/non-binary observation-ID collision cannot bypass matrix verification');

  const rootTamperedMatrix = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const changed = rehashNonBinaryRow(cell.nonBinaryOutcomeAudit[0], {
      cluster: 'forged-root-cluster-with-same-hash'
    });
    return resignNonBinaryAuditCell(cell, cell.nonBinaryOutcomeAudit.map((row, rowIndex) =>
      rowIndex === 0 ? changed : row));
  });
  const rootTamperedMatrixResult = gate.qualifyWprMatrixV2(rootTamperedMatrix);
  assert.equal(rootTamperedMatrixResult.qualified, false,
    'a fully re-signed row/audit/summary/root inventory cannot move an observation outside the frozen final-test split');
  assert.equal(rootTamperedMatrixResult.cells[0].rawCalibratedMetricsBindingPass, false,
    'the split-manifest matrix revalidation, rather than stale receipt metadata, rejects the foreign root cluster');

  const rootHashTamperedMatrix = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const changed = rehashNonBinaryRow(cell.nonBinaryOutcomeAudit[0], {
      rootSha256: digest({ initialState: 'outside-frozen-final-test-split' })
    });
    return resignNonBinaryAuditCell(cell, cell.nonBinaryOutcomeAudit.map((row, rowIndex) =>
      rowIndex === 0 ? changed : row));
  });
  const rootHashTamperedMatrixResult = gate.qualifyWprMatrixV2(rootHashTamperedMatrix);
  assert.equal(rootHashTamperedMatrixResult.qualified, false,
    're-signing a new initial-state root cannot bypass the exact final-test root-hash split membership');
  assert.equal(rootHashTamperedMatrixResult.cells[0].rawCalibratedMetricsBindingPass, false);

  const missingSplitManifest = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const { splitManifest: ignoredSplitManifest, ...rest } = cell;
    return rest;
  });
  const missingSplitManifestResult = gate.qualifyWprMatrixV2(missingSplitManifest);
  assert.equal(missingSplitManifestResult.qualified, false,
    'matrix qualification requires the exact validated cell split manifest');
  assert.equal(missingSplitManifestResult.cells[0].rawCalibratedMetricsBindingPass, false);

  const missingCalibrationBinding = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const { calibrationBinding: ignoredCalibrationBinding, ...rest } = cell;
    return rest;
  });
  const missingCalibrationBindingResult = gate.qualifyWprMatrixV2(missingCalibrationBinding);
  assert.equal(missingCalibrationBindingResult.qualified, false,
    'matrix verification requires the calibration binding that anchors training/calibration partition membership');

  const reSignedMatrixCalibrationPairForgery = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const binding = cell.sampleEvidence.calibrationBinding;
    const { bindingSha256: ignoredBindingSha256, calibration: nestedCalibrationArtifact, ...bindingCore } = binding;
    assert.ok(bindingCore.calibrationRootClusterPairs.length >= 2);
    const originalPairs = bindingCore.calibrationRootClusterPairs;
    assert.notEqual(originalPairs[0].initialStateCluster, originalPairs[1].initialStateCluster,
      'matrix calibration fixture must contain two independent calibration clusters');
    const forgedPairs = originalPairs.map((pair, pairIndex) => pairIndex === 0
      ? { ...pair, initialStateCluster: originalPairs[1].initialStateCluster }
      : pairIndex === 1
        ? { ...pair, initialStateCluster: originalPairs[0].initialStateCluster }
        : pair);
    const forgedBindingCore = {
      ...bindingCore,
      calibrationRootClusterPairs: forgedPairs
    };
    const forgedBinding = {
      ...forgedBindingCore,
      calibration: nestedCalibrationArtifact,
      bindingSha256: digest(forgedBindingCore)
    };
    const sampleEvidence = {
      ...cell.sampleEvidence,
      calibrationBinding: forgedBinding,
      calibrationBindingSha256: forgedBinding.bindingSha256
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, calibrationBinding: forgedBinding, sampleEvidence };
  });
  const reSignedMatrixCalibrationPairForgeryResult =
    gate.qualifyWprMatrixV2(reSignedMatrixCalibrationPairForgery);
  assert.equal(reSignedMatrixCalibrationPairForgeryResult.qualified, false,
    'the six-cell matrix boundary must reject a re-signed root/cluster reassignment even when all outer evidence digests are recomputed');
  assert.equal(reSignedMatrixCalibrationPairForgeryResult.cells[0].rawCalibratedMetricsBindingPass, false,
    'the matrix boundary must independently compare the re-signed binding pair map with the nested calibration artifact');

  function resignSplitManifest(cell, splitCore) {
    const splitManifest = {
      ...splitCore,
      sha256: gate.finalSplitManifestSha256V2(splitCore)
    };
    const sampleEvidence = {
      ...cell.sampleEvidence,
      splitManifestSha256: splitManifest.sha256
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, splitManifest, sampleEvidence };
  }

  const forgedTrainingPartition = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const { sha256: ignoredSha256, ...core } = cell.splitManifest;
    const forgedCore = {
      ...core,
      trainingRootHashes: [digest({ forgedTrainingRoot: true })]
    };
    return resignSplitManifest(cell, forgedCore);
  });
  const forgedTrainingPartitionResult = gate.qualifyWprMatrixV2(forgedTrainingPartition);
  assert.equal(forgedTrainingPartitionResult.qualified, false,
    'a re-signed training partition cannot contradict the calibration binding that froze training roots');

  const forgedCalibrationPartition = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const { sha256: ignoredSha256, ...core } = cell.splitManifest;
    const forgedCore = {
      ...core,
      calibrationRootHashes: [digest({ forgedCalibrationRoot: true })]
    };
    return resignSplitManifest(cell, forgedCore);
  });
  const forgedCalibrationPartitionResult = gate.qualifyWprMatrixV2(forgedCalibrationPartition);
  assert.equal(forgedCalibrationPartitionResult.qualified, false,
    'a re-signed calibration partition cannot contradict the calibration binding that froze calibration roots');

  const splitInventoryTamperedMatrix = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const finalTestRootClusters = cell.sampleEvidence.finalTestRootClusters.slice();
    finalTestRootClusters[finalTestRootClusters.length - 1] = 'forged-cluster-same-cardinality';
    const sampleEvidence = {
      ...cell.sampleEvidence,
      finalTestRootClusters,
      finalTestRootInventorySha256: digest({
        finalTestRootClusters,
        finalTestRootHashes: cell.sampleEvidence.finalTestRootHashes
      })
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, sampleEvidence };
  });
  const splitInventoryTamperedResult = gate.qualifyWprMatrixV2(splitInventoryTamperedMatrix);
  assert.equal(splitInventoryTamperedResult.qualified, false,
    'changing one final-test root cluster while preserving list cardinality and recomputing the inventory/outer digests is rejected');

  const tamperedModelSelectionReceipt = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const modelSelectionEvidence = {
      ...cell.sampleEvidence.modelSelectionEvidence,
      selectionRuleId: cell.sampleEvidence.modelSelectionEvidence.selectionRuleId + '-post-hoc'
    };
    const sampleEvidence = {
      ...cell.sampleEvidence,
      modelSelectionEvidence,
      modelSelectionReceiptSha256: modelSelectionEvidence.receiptSha256
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, sampleEvidence };
  });
  const tamperedReceiptMatrix = gate.qualifyWprMatrixV2(tamperedModelSelectionReceipt);
  assert.equal(tamperedReceiptMatrix.qualified, false,
    're-hashing the outer evidence binding cannot legitimize a changed model-selection receipt body');
  assert.equal(tamperedReceiptMatrix.cells[0].sampleEvidencePass, false,
    'the matrix must independently revalidate the nested model-selection receipt');
  const missingReceiptSamples = cells.map((cell, index) => index === 0 ? ({
    ...cell, bootstrap: { ...cell.bootstrap, samples: undefined }
  }) : cell);
  let missingSamplesMatrix;
  assert.doesNotThrow(() => { missingSamplesMatrix = gate.qualifyWprMatrixV2(missingReceiptSamples); },
    'a malformed receipt with no sample container must fail closed without throwing');
  assert.equal(missingSamplesMatrix.qualified, false);
  assert.equal(missingSamplesMatrix.cells[0].bootstrapReceiptPass, false);
  const missingReceiptIntervals = cells.map((cell, index) => index === 0 ? ({
    ...cell, bootstrap: { ...cell.bootstrap, intervals: undefined }
  }) : cell);
  let missingIntervalsMatrix;
  assert.doesNotThrow(() => { missingIntervalsMatrix = gate.qualifyWprMatrixV2(missingReceiptIntervals); },
    'a malformed receipt with no interval container must fail closed without throwing');
  assert.equal(missingIntervalsMatrix.qualified, false);
  assert.equal(missingIntervalsMatrix.cells[0].bootstrapReceiptPass, false);
  assert.equal(matrix.tests.some(test => test.key === 'maxAbsCalibrationGapAnyPreregisteredBin'), false,
    'Annex A requires a point threshold, not an additional max-gap confidence-bound gate');

  const unregisteredBootstrapSeed = cells.map((cell, index) => index === 0 ? ({
    ...cell,
    bootstrap: { ...cell.bootstrap, seed: 'post-hoc-alternate-seed' }
  }) : cell);
  const unregisteredSeedMatrix = gate.qualifyWprMatrixV2(unregisteredBootstrapSeed);
  assert.equal(unregisteredSeedMatrix.qualified, false,
    'a nonempty but non-preregistered bootstrap seed must not support WPR confidence bounds');
  assert.equal(unregisteredSeedMatrix.cells[0].bootstrapReceiptPass, false,
    'the matrix gate must verify the exact cell-scoped seed rather than accepting any nonempty seed');

  const rehashedUnregisteredSeed = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const sampleEvidence = { ...cell.sampleEvidence, bootstrapSeed: 'post-hoc-alternate-seed' };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, sampleEvidence,
      bootstrap: { ...cell.bootstrap, seed: 'post-hoc-alternate-seed' } };
  });
  const rehashedUnregisteredSeedMatrix = gate.qualifyWprMatrixV2(rehashedUnregisteredSeed);
  assert.equal(rehashedUnregisteredSeedMatrix.qualified, false,
    're-hashing caller-controlled evidence must not authorize a post-hoc bootstrap seed');
  assert.equal(rehashedUnregisteredSeedMatrix.cells[0].bootstrapReceiptPass, false);

  const forgedRawClippingAudit = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const predictionAudit = cell.predictionAudit.map((row, rowIndex) => rowIndex === 0
      ? { ...row, rawProbabilityWasClipped: !row.rawProbabilityWasClipped } : row);
    const sampleEvidence = {
      ...cell.sampleEvidence,
      predictionAuditSha256: digest(predictionAudit)
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, predictionAudit, sampleEvidence };
  });
  const forgedRawClippingMatrix = gate.qualifyWprMatrixV2(forgedRawClippingAudit);
  assert.equal(forgedRawClippingMatrix.qualified, false,
    'the matrix must derive raw clipping flags from unclipped raw probabilities even after the audit and outer binding are re-hashed');
  assert.equal(forgedRawClippingMatrix.cells[0].sampleEvidencePass, false);

  const forgedCalibratedClippingAudit = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const predictionAudit = cell.predictionAudit.map((row, rowIndex) => rowIndex === 0
      ? { ...row, calibratedProbabilityWasClipped: !row.calibratedProbabilityWasClipped } : row);
    const sampleEvidence = {
      ...cell.sampleEvidence,
      predictionAuditSha256: digest(predictionAudit)
    };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, predictionAudit, sampleEvidence };
  });
  const forgedCalibratedClippingMatrix = gate.qualifyWprMatrixV2(forgedCalibratedClippingAudit);
  assert.equal(forgedCalibratedClippingMatrix.qualified, false,
    'the matrix must independently verify calibrated clipping flags from unclipped probabilities');
  assert.equal(forgedCalibratedClippingMatrix.cells[0].sampleEvidencePass, false);

  const classFloorAttack = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const audit = cell.predictionAudit.map(row => row.classId === 'Archer'
      ? { ...row, classId: 'Assassin' } : row);
    const counts = new Map(classIds.map(classId => [classId, { outcomes: 0, clusters: new Set() }]));
    for (const row of audit) {
      const target = counts.get(row.classId);
      target.outcomes++;
      target.clusters.add(row.cluster);
    }
    const replacementClassEvidence = classIds.map(classId => {
      const value = counts.get(classId);
      return { classId, outcomes: value.outcomes, rootClusters: value.clusters.size,
        pass: value.outcomes >= 5000 && value.clusters.size >= 500 };
    });
    const sample = {
      ...cell.sampleEvidence,
      classEvidence: replacementClassEvidence,
      predictionAuditSha256: digest(audit),
      classEvidenceSha256: digest(replacementClassEvidence)
    };
    sample.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sample);
    return { ...cell, predictionAudit: audit, sampleEvidence: sample };
  });
  const classFloorMatrix = gate.qualifyWprMatrixV2(classFloorAttack);
  assert.equal(classFloorMatrix.qualified, false,
    'class floors must be derived from row-level prediction evidence, not caller pass flags');
  assert.equal(classFloorMatrix.cells[0].classEvidencePass, false);

  const tamperedRawMetrics = cells.map((cell, index) => {
    if (index !== 0) return cell;
    const rawMetrics = { ...cell.rawMetrics, brier: cell.rawMetrics.brier + 0.01 };
    const sampleEvidence = { ...cell.sampleEvidence, rawMetricsSha256: digest(rawMetrics) };
    sampleEvidence.metricEvidenceBindingSha256 =
      gate.metricEvidenceBindingSha256V2(cell.populationId, cell.matchMode, sampleEvidence);
    return { ...cell, rawMetrics, sampleEvidence };
  });
  const rawMetricMatrix = gate.qualifyWprMatrixV2(tamperedRawMetrics);
  assert.equal(rawMetricMatrix.qualified, false,
    're-hashed false raw metrics must fail when independently reproduced from the bound holdout audit');
  assert.equal(rawMetricMatrix.cells[0].rawCalibratedMetricsBindingPass, false);

  const missingRawMetrics = cells.map((cell, index) => index === 0 ? ({
    ...cell, rawMetrics: undefined
  }) : cell);
  const missingRawMatrix = gate.qualifyWprMatrixV2(missingRawMetrics);
  assert.equal(missingRawMatrix.qualified, false,
    'a calibrated-only metric object cannot pass Annex A raw-and-calibrated reporting');

  const metricsAliasMismatch = cells.map((cell, index) => index === 0 ? ({
    ...cell, metrics: { ...cell.calibratedMetrics, brier: cell.calibratedMetrics.brier + 0.01 }
  }) : cell);
  const aliasMatrix = gate.qualifyWprMatrixV2(metricsAliasMismatch);
  assert.equal(aliasMatrix.qualified, false,
    'the legacy metrics alias must equal the final calibrated metric object');

  const underReplicated = cells.map(cell => ({
    ...cell,
    bootstrap: {
      ...cell.bootstrap,
      validReplicates: 19999,
      minimumValidReplicates: 1,
      samples: Object.fromEntries(Object.entries(cell.bootstrap.samples)
        .map(([key, values]) => [key, values.slice(0, 19999)])),
      intervals: Object.fromEntries(Object.entries(cell.bootstrap.intervals)
        .map(([key, value]) => [key, { ...value, validReplicates: 19999 }]))
    }
  }));
  const underReplicatedMatrix = gate.qualifyWprMatrixV2(underReplicated);
  assert.equal(underReplicatedMatrix.qualified, false,
    'a caller cannot lower the self-declared minimum and qualify with fewer than 20,000 accepted replicates');
  assert.equal(underReplicatedMatrix.cells.every(cell => cell.bootstrapReceiptPass === false), true);

  const mismatchedIntervals = cells.map((cell, index) => index === 0 ? ({
    ...cell,
    bootstrap: {
      ...cell.bootstrap,
      intervals: { ...cell.bootstrap.intervals,
        eceFixed20: { ...cell.bootstrap.intervals.eceFixed20, upper99: cell.bootstrap.intervals.eceFixed20.upper99 + 0.01 } }
    }
  }) : cell);
  const mismatchedIntervalMatrix = gate.qualifyWprMatrixV2(mismatchedIntervals);
  assert.equal(mismatchedIntervalMatrix.qualified, false,
    'reported confidence intervals must reproduce from their complete bootstrap samples');
  assert.equal(mismatchedIntervalMatrix.cells[0].bootstrapReceiptPass, false);
}

{
  const realLearningStub = {
    digest,
    validateWprModel() {},
    validateRollout(row) {
      assert.equal(typeof row.initialStateCluster, 'string');
      assert.match(row.initialStateSha256, /^[a-f0-9]{64}$/);
    },
    predictWpr(model, features) {
      assert.ok(model);
      return features.probability;
    }
  };
  const realPipelineModule = { exports: {} };
  const realPipelineSource = fs.readFileSync(
    path.join(__dirname, '../training/pipeline/engine_learning_pipeline.js'), 'utf8'
  );
  new Function('__require', 'module', 'exports', realPipelineSource)(
    name => name === 'training/pipeline/engine_selfplay_learning.js' ? realLearningStub : {},
    realPipelineModule,
    realPipelineModule.exports
  );
  const realPipeline = realPipelineModule.exports;
  const fitModel = {
    modelSha256: 'a'.repeat(64),
    trainingInitialStateClusters: ['model-training-root'],
    trainingInitialStateHashes: [digest({ root: 'model-training-root' })],
    policyId: 'frozen-policy',
    policyVersion: 'v7',
    policyConfigSha256: 'b'.repeat(64),
    simulatorVersion: 'sim-v7'
  };
  const calibrationRollouts = Array.from({ length: 20 }, (_, index) => {
    const rootIndex = Math.floor(index / 2);
    const isPositive = index % 2 === 0;
    return {
      initialStateCluster: 'heldout-calibration-root-' + rootIndex,
      initialStateSha256: digest({ root: 'heldout-calibration-root-' + rootIndex }),
      policyId: fitModel.policyId,
      policyVersion: fitModel.policyVersion,
      policyConfigSha256: fitModel.policyConfigSha256,
      simulatorVersion: fitModel.simulatorVersion,
      outcome: isPositive ? 'ally' : 'enemy',
      features: { probability: isPositive ? 0.65 : 0.35 }
    };
  });
  const heldoutPlatt = realPipeline.fitHeldOutWprCalibration({
    model: fitModel, rollouts: calibrationRollouts, method: 'platt'
  });
  assert.equal(heldoutPlatt.kind, 'cluster_heldout_platt');
  assert.equal(heldoutPlatt.calibrationCount, 20);
  assert.equal(heldoutPlatt.trainingClusters.length, 10);
  assert.deepEqual(heldoutPlatt.calibrationInitialStateHashes,
    [...new Set(calibrationRollouts.map(row => row.initialStateSha256))].sort());
  assert.equal(heldoutPlatt.calibrationRowsSha256, digest(calibrationRollouts));
  assert.equal(realPipeline.validateWprCalibrationArtifact(heldoutPlatt), true);
  const low = realPipeline.applyWprCalibration(0.35, heldoutPlatt);
  const high = realPipeline.applyWprCalibration(0.65, heldoutPlatt);
  assert.ok(low < high, 'held-out Platt calibration must preserve frozen-model ranking');

  const heldoutIsotonic = realPipeline.fitHeldOutWprCalibration({
    model: fitModel, rollouts: calibrationRollouts, method: 'isotonic'
  });
  assert.equal(heldoutIsotonic.kind, 'cluster_heldout_isotonic');
  assert.equal(realPipeline.validateWprCalibrationArtifact(heldoutIsotonic), true);
  assert.ok(realPipeline.applyWprCalibration(0.35, heldoutIsotonic)
    <= realPipeline.applyWprCalibration(0.65, heldoutIsotonic));

  const clusterLeak = calibrationRollouts.map((row, index) => index === 0
    ? { ...row, initialStateCluster: 'model-training-root' }
    : row);
  assert.throws(() => realPipeline.fitHeldOutWprCalibration({
    model: fitModel, rollouts: clusterLeak, method: 'platt'
  }), error => error.code === 'SELFPLAY_WPR_CALIBRATION_ROOT_LEAKAGE');
  const hashLeak = calibrationRollouts.map((row, index) => index === 0
    ? { ...row, initialStateSha256: fitModel.trainingInitialStateHashes[0] }
    : row);
  assert.throws(() => realPipeline.fitHeldOutWprCalibration({
    model: fitModel, rollouts: hashLeak, method: 'platt'
  }), error => error.code === 'SELFPLAY_WPR_CALIBRATION_ROOT_LEAKAGE');
  const policyLeak = calibrationRollouts.map((row, index) => index === 0
    ? { ...row, policyVersion: 'unfrozen-policy-version' }
    : row);
  assert.throws(() => realPipeline.fitHeldOutWprCalibration({
    model: fitModel, rollouts: policyLeak, method: 'platt'
  }), error => error.code === 'SELFPLAY_WPR_CALIBRATION_MODEL_IDENTITY_MISMATCH');
}

console.log('WPR Annex A v2 hardening tests passed');
