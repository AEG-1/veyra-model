'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
require('../training/pipeline/engine_selfplay_learning.js');
require('../training/wpr/engine_selfplay_wpr_population.js');
const trainingRunner = require('../scripts/run_stage_d_training.js');
const selectionRunner = require('../scripts/run_stage_d_model_selection.js');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const rootSource = require('../training/pipeline/engine_simulator_root_source.js');
const lock = trainingRunner.createTrainingRunLock(api);
const runtime = selectionRunner.loadModules();
const trainingSeedInventory = rootSource.getTrainingSeedInventory('r557.4');
assert.equal(trainingSeedInventory.schema,
  'veyra.plan07.simulator_root_seed_inventory.r557.v4.training.v1');
assert.equal(trainingSeedInventory.splitPartitionScope, 'training');
assert.equal(trainingSeedInventory.seeds.length, 20);
assert.ok(trainingSeedInventory.seeds.every(row => row.splitPartition === 'training'));

const trainingSeedRows = trainingSeedInventory.seeds
  .slice()
  .sort((left, right) => left.seedId.localeCompare(right.seedId));
assert.equal(trainingSeedRows.length, 20);

const generatedSourceRoots = new Map(trainingSeedRows.map(row => [
  row.seedId,
  rootSource.generateSourceRoot(row.seedId, { rootGeneratorVersion: 'r557.4' })
]));
const trainingRootScenariosByCell = new Map();
const trainingManifestCells = lock.cells.map(lockCell => {
  const scenarios = trainingSeedRows.map(seed => rootSource.generatePopulationRoot({
    seedId: seed.seedId,
    populationContract: {
      contract: lockCell.populationContract,
      sha256: lockCell.populationContractSha256
    },
    rootGeneratorVersion: 'r557.4'
  }));
  trainingRootScenariosByCell.set(lockCell.cellKey, scenarios);
  return {
    populationId: lockCell.populationContract.populationId,
    matchMode: lockCell.populationContract.matchMode,
    populationContractSha256: lockCell.populationContractSha256,
    roots: scenarios.map(scenario => ({
      sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
      clusterId: scenario.initialStateCluster,
      initialStateSha256: scenario.initialStateSha256,
      sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
      populationRootReceiptSha256: scenario.populationRootReceiptSha256,
      sourceRootReceipt: scenario.sourceRootReceipt,
      populationRootReceipt: scenario.populationRootReceipt
    })).sort((left, right) => left.sourceRootIdentitySha256.localeCompare(right.sourceRootIdentitySha256))
  };
}).sort((left, right) =>
  (left.populationId + '::' + left.matchMode).localeCompare(right.populationId + '::' + right.matchMode));

const trainingClusters = [...generatedSourceRoots.values()]
  .map(root => root.clusterId).sort();
const splitCore = {
  trainingClusters,
  modelSelectionClusters: [],
  calibrationClusters: [],
  finalTestClusters: []
};
const sourceRootRegistry = [...generatedSourceRoots.values()].map(root => ({
  sourceRootIdentitySha256: root.sourceRootIdentitySha256,
  clusterId: root.clusterId,
  sourceRootReceiptSha256: root.sourceRootReceipt.sha256
})).sort((left, right) => left.sourceRootIdentitySha256.localeCompare(right.sourceRootIdentitySha256));
const sourceRootRegistrySha256 = runtime.Learning.digest(sourceRootRegistry);
const populationRootReceiptRegistry = trainingManifestCells.flatMap(cell => cell.roots.map(root => ({
  cellKey: cell.populationId + '::' + cell.matchMode,
  sourceRootIdentitySha256: root.sourceRootIdentitySha256,
  populationRootReceiptSha256: root.populationRootReceiptSha256,
  initialStateSha256: root.initialStateSha256
}))).sort((left, right) =>
  (left.cellKey + '::' + left.sourceRootIdentitySha256)
    .localeCompare(right.cellKey + '::' + right.sourceRootIdentitySha256));
const populationRootReceiptRegistrySha256 = runtime.Learning.digest(populationRootReceiptRegistry);
const populationMatrixSha256 = runtime.Learning.digest(trainingManifestCells.map(cell => ({
  populationId: cell.populationId,
  matchMode: cell.matchMode,
  populationContractSha256: cell.populationContractSha256
})));
const manifestSource = {
  simulatorVersion: runtime.Counterfactual.SIMULATION_VERSION,
  rootGeneratorId: lock.r557.rootGeneratorId,
  rootGeneratorVersion: lock.r557.rootGeneratorVersion,
  rootGeneratorConfigSha256: lock.r557.rootGeneratorConfigSha256,
  seedManifestSha256: lock.r557.seedManifestSha256,
  sourceRootRegistrySha256,
  splitPartitionScope: 'training'
};
const splitManifest = Object.assign({}, splitCore, {
  sha256: runtime.Learning.digest(splitCore)
});
const rootManifestCore = {
  schema: rootSource.ROOT_CLUSTER_MANIFEST_SCHEMA,
  splitPartitionScope: 'training',
  source: manifestSource,
  populationMatrixSha256,
  cells: trainingManifestCells,
  splitManifest
};
const rootClusterManifest = Object.assign({}, rootManifestCore, {
  sha256: runtime.Learning.digest(rootManifestCore)
});
const receiptCore = {
  schema: 'veyra.plan07.stage_d.training_run.r557_v4.v1',
  sourceCommit: 'a'.repeat(40),
  runnerSourceSha256: lock.sourceSha256['scripts/run_stage_d_training.js'],
  runScope: 'r557_v4_training_partition_only',
  qualificationEligible: false,
  finalTestAccessed: false,
  calibrationAccessed: false,
  modelSelectionAccessed: false,
  actionSubmissionEnabled: false,
  trainingLockSha256: lock.lockSha256,
  trainingLockIdentitySha256: lock.identitySha256,
  source: {
    rootCount: 20,
    rootGeneratorVersion: 'r557.4',
    seedManifestSha256: lock.r557.seedManifestSha256,
    sourceRootRegistrySha256,
    populationRootReceiptRegistrySha256,
    rootClusterManifest
  },
  candidateCoverage: {
    scope: 'known_subset_diagnostic',
    disposition: 'NOT_ESTABLISHED_KNOWN_SUBSET_DIAGNOSTIC_ONLY',
    receiptSha256: null
  }
};
const training = Object.assign({}, receiptCore, {
  receiptSha256: runtime.Learning.digest(receiptCore)
});
assert.equal(selectionRunner.validatePrerequisites(training, lock, runtime), true);
const rootInventory = selectionRunner.validateTrainingRootManifest(training, lock, runtime);
assert.equal(rootInventory.trainingClusters.length, 20);
assert.equal(rootInventory.rootsByCell.size, 6);
assert.ok([...rootInventory.rootsByCell.values()].every(roots => roots.size === 20));
assert.equal(trainingSeedInventory.seedManifestSha256, lock.r557.seedManifestSha256);

// The preselection floor is enforced against actual receipt-backed training
// rows, not the declared 20-root manifest size or the model's generic 5-root
// training guard.
const lineageCellKey = 'engine_vs_defense_ai::1v1';
const lineageLockCell = lock.cells.find(row => row.cellKey === lineageCellKey);
const lineageManifestCell = rootClusterManifest.cells.find(row =>
  row.populationId + '::' + row.matchMode === lineageCellKey);
const lineageCell = {
  populationId: lineageLockCell.populationContract.populationId,
  matchMode: lineageLockCell.populationContract.matchMode,
  populationContract: {
    contract: lineageLockCell.populationContract,
    sha256: lineageLockCell.populationContractSha256
  }
};
const featureProviderIdentity = selectionRunner.providerIdentityFromLock(lock);
const featureProviderIdentitySha256 = runtime.Learning.digest(featureProviderIdentity);
const rolloutFeatureNames = lock.providers.rolloutFeatures.featureNames;
const lineagePolicy = lineageLockCell.policies.A;
const lineagePolicyKey = lineagePolicy.id + '@' + lineagePolicy.version + ':' + lineagePolicy.configSha256;
const checkedLineageLockCell = Object.assign({}, lineageLockCell, {
  _featureNames: rolloutFeatureNames,
  _wprFit: lock.budgets.wprFit
});

function makeReceiptBackedRollouts(rootCount, mutateFirst = null) {
  const scenarios = trainingRootScenariosByCell.get(lineageCellKey).slice(0, rootCount);
  const rollouts = [];
  for (let rootIndex = 0; rootIndex < scenarios.length; rootIndex += 1) {
    const scenario = scenarios[rootIndex];
    for (const [outcomeIndex, outcome] of ['ally', 'enemy'].entries()) {
      const features = Object.fromEntries(rolloutFeatureNames.map((name, featureIndex) => [
        name,
        ((rootIndex + 1) * (featureIndex + 2) + outcomeIndex) / 1000
      ]));
      rollouts.push({
        provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
        complete: true,
        terminal: true,
        policyVersion: lineagePolicy.version,
        policyId: lineagePolicy.id,
        policyConfigSha256: lineagePolicy.configSha256,
        initialStateCluster: scenario.initialStateCluster,
        cluster: scenario.initialStateCluster,
        sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
        sourceRootReceipt: scenario.sourceRootReceipt,
        sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
        populationRootReceipt: scenario.populationRootReceipt,
        populationRootReceiptSha256: scenario.populationRootReceiptSha256,
        seedManifestSha256: scenario.seedManifestSha256,
        rootGeneratorId: scenario.rootGeneratorId,
        rootGeneratorVersion: scenario.rootGeneratorVersion,
        rootGeneratorConfigSha256: scenario.rootGeneratorConfigSha256,
        populationId: scenario.populationId,
        matchMode: scenario.matchMode,
        populationContractSha256: scenario.populationContractSha256,
        rootClusterManifestSha256: rootClusterManifest.sha256,
        rootProvenanceStatus: 'source_generated_r557',
        rolloutFeatureProviderIdentity: featureProviderIdentity,
        rolloutFeatureProviderIdentitySha256: featureProviderIdentitySha256,
        stateFeaturesSha256: runtime.Learning.digest(features),
        decisionStateSha256: runtime.Learning.digest({
          cellKey: lineageCellKey, rootIndex, outcomeIndex
        }),
        decisionPly: 0,
        decisionSource: 'actual_decision',
        features,
        outcome,
        pairId: 'r494-v4-test-pair-' + rootIndex,
        scenarioId: 'r494-v4-test-scenario-' + rootIndex,
        initialStateSha256: scenario.initialStateSha256,
        initialStateSnapshot: structuredClone(scenario.initialState),
        terminalStateSha256: runtime.Learning.digest({
          terminal: true, rootIndex, outcomeIndex
        }),
        simulatorVersion: scenario.simulatorVersion,
        deterministicNoLuck: true
      });
    }
  }
  if (mutateFirst) mutateFirst(rollouts);
  return rollouts;
}

function makeTrainingModelEntry(rollouts) {
  const model = runtime.Learning.trainWpr({
    rollouts,
    featureNames: rolloutFeatureNames,
    policyId: lineagePolicy.id,
    policyVersion: lineagePolicy.version,
    policyConfigSha256: lineagePolicy.configSha256,
    epochs: lock.budgets.wprFit.epochs,
    learningRate: lock.budgets.wprFit.learningRate,
    lambda: lock.budgets.wprFit.lambda
  });
  return {
    disposition: 'trained_development_only_uncalibrated',
    metricsScope: 'training_partition_in_sample_fit_summary_only',
    model,
    rolloutCount: rollouts.length,
    rollouts
  };
}

const eligiblePolicyRows = makeReceiptBackedRollouts(12);
const eligiblePolicyEntry = makeTrainingModelEntry(eligiblePolicyRows);
assert.equal(selectionRunner.validateTrainingModelRows(
  lineageCell,
  lineagePolicyKey,
  eligiblePolicyEntry,
  checkedLineageLockCell,
  lineageManifestCell,
  runtime,
  featureProviderIdentity,
  rootInventory
), true);

const elevenClusterRows = makeReceiptBackedRollouts(11);
const elevenClusterEntry = makeTrainingModelEntry(elevenClusterRows);
assert.throws(() => selectionRunner.validateTrainingModelRows(
  lineageCell,
  lineagePolicyKey,
  elevenClusterEntry,
  checkedLineageLockCell,
  lineageManifestCell,
  runtime,
  featureProviderIdentity,
  rootInventory
), error => error.code === 'R494_MODEL_SELECTION_INDEPENDENT_TRAINING_CLUSTER_FLOOR');

const mismatchedReceiptRows = makeReceiptBackedRollouts(12, rows => {
  rows[0].sourceRootIdentitySha256 = trainingRootScenariosByCell
    .get(lineageCellKey)[12].sourceRootIdentitySha256;
});
const mismatchedReceiptEntry = makeTrainingModelEntry(mismatchedReceiptRows);
assert.throws(() => selectionRunner.validateTrainingModelRows(
  lineageCell,
  lineagePolicyKey,
  mismatchedReceiptEntry,
  checkedLineageLockCell,
  lineageManifestCell,
  runtime,
  featureProviderIdentity,
  rootInventory
), error => error.code === 'R494_MODEL_SELECTION_TRAINING_ROW_LINEAGE_MISMATCH');

// Build the actual frozen pre-read shortlist from one trained policy and one
// explicitly blocked policy. The plan must retain the blocker instead of
// silently dropping that policy from the cell's evidence summary.
const blockedPolicy = lineageLockCell.policies.B;
const blockedPolicyKey = blockedPolicy.id + '@' + blockedPolicy.version + ':' + blockedPolicy.configSha256;
const shortlistTrainingCore = Object.assign({}, receiptCore, {
  cells: lock.cells.map(lockCell => {
    const isLineageCell = lockCell.cellKey === lineageCellKey;
    const wpr = isLineageCell ? {
      [lineagePolicyKey]: eligiblePolicyEntry,
      [blockedPolicyKey]: {
        disposition: 'NOT_QUALIFIED',
        blocker: {
          code: 'SELFPLAY_WPR_TRAINING_RECEIPTS_INSUFFICIENT',
          message: 'Synthetic test blocked policy fixture; no training model is admitted.'
        },
        rolloutCount: 0,
        decisiveCount: 0,
        rootClusterCount: 0
      }
    } : {};
    return {
      populationId: lockCell.populationContract.populationId,
      matchMode: lockCell.populationContract.matchMode,
      populationContract: {
        contract: lockCell.populationContract,
        sha256: lockCell.populationContractSha256
      },
      wpr
    };
  })
});
const shortlistTraining = Object.assign({}, shortlistTrainingCore, {
  receiptSha256: runtime.Learning.digest(shortlistTrainingCore)
});
assert.equal(selectionRunner.validatePrerequisites(shortlistTraining, lock, runtime), true);
const shortlist = selectionRunner.buildCandidateShortlist(shortlistTraining, lock, runtime);
assert.equal(shortlist.policyGroupCount, 1);
const lineageSummary = shortlist.cellSummaries.find(row => row.cellKey === lineageCellKey);
assert.equal(lineageSummary.policyGroupCount, 1);
assert.equal(lineageSummary.policyDispositions.length, 2);
assert.equal(lineageSummary.policyDispositions.find(row => row.policyKey === lineagePolicyKey).disposition,
  'READY_FOR_MODEL_SELECTION');
const blockedSummary = lineageSummary.policyDispositions.find(row => row.policyKey === blockedPolicyKey);
assert.equal(blockedSummary.disposition, 'NOT_QUALIFIED');
assert.equal(blockedSummary.blocker.code, 'SELFPLAY_WPR_TRAINING_RECEIPTS_INSUFFICIENT');

// The separately versioned preselection gate must reconcile all six cells and
// both preregistered policies per cell. Only actual, receipt-bound >=12-cluster
// policies are eligible; blocked and unrun policies remain explicit.
assert.equal(shortlistTraining.runnerSourceSha256,
  lock.sourceSha256['scripts/run_stage_d_training.js']);
const preselectionGate = selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, shortlist, runtime
);
assert.equal(preselectionGate.schema, 'veyra.plan07.stage_d.preselection_gate.r494_v4.v1');
assert.equal(preselectionGate.status, 'passed_with_explicit_policy_dispositions');
assert.equal(preselectionGate.protocolVersion, 'r557.4');
assert.equal(preselectionGate.trainingRootCount, 20);
assert.equal(preselectionGate.minimumIndependentSourceClustersPerPolicy, 12);
assert.equal(preselectionGate.cellCount, 6);
assert.equal(preselectionGate.policyDispositionCount, 12);
assert.equal(preselectionGate.readyPolicyCount, 1);
assert.equal(preselectionGate.notQualifiedPolicyCount, 1);
assert.equal(preselectionGate.notRunPolicyCount, 10);
assert.equal(preselectionGate.cells.find(row => row.cellKey === lineageCellKey)
  .policyDispositions.find(row => row.policyKey === lineagePolicyKey).trainingClusterCount, 12);
assert.equal(preselectionGate.cells.find(row => row.cellKey === lineageCellKey)
  .policyDispositions.find(row => row.policyKey === lineagePolicyKey).trainingRootIdentities.length, 12);
assert.equal(preselectionGate.selectionPartitionRead, false);
assert.equal(preselectionGate.selectionRootsGenerated, false);
assert.equal(preselectionGate.attemptReserved, false);
assert.equal(preselectionGate.calibrationPartitionRead, false);
assert.equal(preselectionGate.finalTestPartitionRead, false);
assert.equal(preselectionGate.modelQualification, 'not_qualified');
assert.equal(preselectionGate.gateSha256, runtime.Learning.digest((({ gateSha256, ...core }) => core)(preselectionGate)));

const selectionInventory = rootSource.getModelSelectionSeedInventory('r557.4', preselectionGate);
assert.equal(selectionInventory.schema,
  'veyra.plan07.simulator_root_seed_inventory.r557.v4.model_selection.v1');
assert.equal(selectionInventory.splitPartitionScope, 'model_selection');
assert.equal(selectionInventory.seedManifestSha256, lock.r557.seedManifestSha256);
assert.equal(selectionInventory.preselectionGateSha256, preselectionGate.gateSha256);
assert.equal(selectionInventory.seeds.length, 12);
assert.ok(selectionInventory.seeds.every(row => row.splitPartition === 'model_selection'));
const selectedSeeds = selectionRunner.validateSelectionSeedInventory(selectionInventory, lock, runtime);
assert.equal(selectedSeeds.length, 12);
assert.ok(selectedSeeds.every(row => !lock.r557.trainingSeedIds.includes(row.seedId)));

const malformedInventoryGate = structuredClone(preselectionGate);
malformedInventoryGate.gateSha256 = '0'.repeat(64);
assert.throws(() => rootSource.getModelSelectionSeedInventory('r557.4', malformedInventoryGate),
  error => error.code === 'R557_PRESELECTION_GATE_INVALID');

// A declared cell cannot drop one policy disposition or substitute a partial
// root/cluster lineage, even if the synthetic fixture still contains a model.
const incompleteGateShortlist = structuredClone(shortlist);
incompleteGateShortlist.cellSummaries.find(row => row.cellKey === lineageCellKey)
  .policyDispositions.pop();
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, incompleteGateShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CELL_BINDING_MISMATCH');

const underFloorGateShortlist = structuredClone(shortlist);
const underFloorGatePolicy = underFloorGateShortlist.cellSummaries
  .find(row => row.cellKey === lineageCellKey).policyDispositions
  .find(row => row.policyKey === lineagePolicyKey);
underFloorGatePolicy.trainingClusterCount = 11;
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, underFloorGateShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_POLICY_LINEAGE_INVALID');

const wrongCandidateDescriptorShortlist = structuredClone(shortlist);
const wrongCandidateDescriptorGroup = wrongCandidateDescriptorShortlist.candidateGroups
  .find(group => group.descriptor.cellKey === lineageCellKey
    && group.descriptor.policyKey === lineagePolicyKey);
wrongCandidateDescriptorGroup.candidates[0].descriptor.featureNamesSha256 =
  runtime.Learning.digest('forged feature names identity');
wrongCandidateDescriptorGroup.descriptor.candidateSetSha256 = runtime.Learning.digest(
  wrongCandidateDescriptorGroup.candidates.map(candidate => candidate.descriptor)
);
const wrongCandidateGroupCore = { ...wrongCandidateDescriptorGroup.descriptor };
delete wrongCandidateGroupCore.groupSha256;
wrongCandidateDescriptorGroup.descriptor.groupSha256 = runtime.Learning.digest(wrongCandidateGroupCore);
wrongCandidateDescriptorShortlist.candidateManifestSha256 = runtime.Learning.digest(
  wrongCandidateDescriptorShortlist.candidateGroups
    .map(group => group.descriptor)
);
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, wrongCandidateDescriptorShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CANDIDATE_DESCRIPTOR_DIGEST_MISMATCH');

const wrongBaselineFlagShortlist = structuredClone(shortlist);
const wrongBaselineGroup = wrongBaselineFlagShortlist.candidateGroups
  .find(group => group.descriptor.cellKey === lineageCellKey
    && group.descriptor.policyKey === lineagePolicyKey);
wrongBaselineGroup.candidates[0].descriptor.baselineCandidate =
  !wrongBaselineGroup.candidates[0].descriptor.baselineCandidate;
const wrongBaselineDescriptorCore = { ...wrongBaselineGroup.candidates[0].descriptor };
delete wrongBaselineDescriptorCore.candidateSha256;
wrongBaselineGroup.candidates[0].descriptor.candidateSha256 =
  runtime.Learning.digest(wrongBaselineDescriptorCore);
wrongBaselineGroup.descriptor.candidateSetSha256 = runtime.Learning.digest(
  wrongBaselineGroup.candidates.map(candidate => candidate.descriptor)
);
wrongBaselineGroup.descriptor.candidates = wrongBaselineGroup.candidates.map(candidate => candidate.descriptor);
const wrongBaselineGroupCore = { ...wrongBaselineGroup.descriptor };
delete wrongBaselineGroupCore.groupSha256;
wrongBaselineGroup.descriptor.groupSha256 = runtime.Learning.digest(wrongBaselineGroupCore);
wrongBaselineFlagShortlist.candidateManifestSha256 = runtime.Learning.digest(
  wrongBaselineFlagShortlist.candidateGroups.map(group => group.descriptor)
);
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, wrongBaselineFlagShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CANDIDATE_BASELINE_FLAG_MISMATCH');

const mismatchedCandidateModelShortlist = structuredClone(shortlist);
const mismatchedCandidateModelGroup = mismatchedCandidateModelShortlist.candidateGroups
  .find(group => group.descriptor.cellKey === lineageCellKey
    && group.descriptor.policyKey === lineagePolicyKey);
mismatchedCandidateModelGroup.candidates[0].model.coefficients[0] += 0.5;
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, mismatchedCandidateModelShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CANDIDATE_MODEL_BINDING_MISMATCH');

const forgedCandidateManifestShortlist = structuredClone(shortlist);
forgedCandidateManifestShortlist.candidateManifestSha256 =
  runtime.Learning.digest('forged candidate manifest');
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, forgedCandidateManifestShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_CANDIDATE_MANIFEST_DIGEST_MISMATCH');

const wrongClusterMapShortlist = structuredClone(shortlist);
const wrongClusterMapPolicy = wrongClusterMapShortlist.cellSummaries
  .find(row => row.cellKey === lineageCellKey).policyDispositions
  .find(row => row.policyKey === lineagePolicyKey);
wrongClusterMapPolicy.trainingRootIdentities[0].cluster = 'forged-cluster-not-in-manifest';
wrongClusterMapPolicy.trainingRootIdentitiesSha256 = runtime.Learning.digest(
  wrongClusterMapPolicy.trainingRootIdentities
);
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, wrongClusterMapShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_ROOT_CLUSTER_MAP_MISMATCH');

const wrongRunnerSourceReceipt = structuredClone(shortlistTraining);
wrongRunnerSourceReceipt.runnerSourceSha256 = runtime.Learning.digest('different training runner');
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  wrongRunnerSourceReceipt, lock, shortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_TRAINING_RUNNER_SOURCE_MISMATCH');

const missingBlockedReasonShortlist = structuredClone(shortlist);
const missingBlockedReason = missingBlockedReasonShortlist.cellSummaries
  .find(row => row.cellKey === lineageCellKey).policyDispositions
  .find(row => row.policyKey === blockedPolicyKey);
missingBlockedReason.reasonCode = '';
assert.throws(() => selectionRunner.buildR557V4PreselectionGate(
  shortlistTraining, lock, missingBlockedReasonShortlist, runtime
), error => error.code === 'R494_PRESELECTION_GATE_BLOCKED_DISPOSITION_INVALID');

// Instrument RootSource so a regression to the full-manifest API fails. The
// successful plan must request the 20-row training projection first and the
// 12-row model-selection projection only with its passed, digest-bound gate.
function instrumentRootSource(reads) {
  const instrumented = Object.create(rootSource);
  Object.defineProperties(instrumented, {
    getTrainingSeedInventory: {
      value: (...args) => {
        reads.push('training-only');
        return rootSource.getTrainingSeedInventory(...args);
      }
    },
    getModelSelectionSeedInventory: {
      value: (...args) => {
        reads.push('model-selection-after-gate');
        return rootSource.getModelSelectionSeedInventory(...args);
      }
    },
    getSeedManifest: {
      value: () => {
        reads.push('full-manifest');
        throw new Error('R557.4 selection planning must not call the full seed-manifest API');
      }
    }
  });
  return instrumented;
}
const planReads = [];
const instrumentedRuntime = Object.assign({}, runtime, {
  RootSource: instrumentRootSource(planReads)
});
const frozenPlan = selectionRunner.buildSelectionPlan(shortlistTraining, lock, instrumentedRuntime);
assert.deepEqual(planReads, ['training-only', 'model-selection-after-gate']);

// A receipt-bound but wrong runner identity fails the preselection gate after
// the training-only read. It must never request the model-selection inventory.
const wrongRunnerTrainingCore = Object.assign({}, shortlistTraining, {
  runnerSourceSha256: runtime.Learning.digest('different training runner source')
});
delete wrongRunnerTrainingCore.receiptSha256;
const wrongRunnerTraining = Object.assign({}, wrongRunnerTrainingCore, {
  receiptSha256: runtime.Learning.digest(wrongRunnerTrainingCore)
});
const rejectedPlanReads = [];
const rejectedRuntime = Object.assign({}, runtime, {
  RootSource: instrumentRootSource(rejectedPlanReads)
});
assert.throws(() => selectionRunner.buildSelectionPlan(wrongRunnerTraining, lock, rejectedRuntime),
  error => error.code === 'R494_PRESELECTION_GATE_TRAINING_RUNNER_SOURCE_MISMATCH');
assert.deepEqual(rejectedPlanReads, ['training-only']);
assert.equal(frozenPlan.preselectionGate.gateSha256, preselectionGate.gateSha256);
assert.equal(frozenPlan.preselectionGate.selectionRootsGenerated, false);
assert.equal(frozenPlan.preselectionGate.selectionPartitionRead, false);
const tamperedGatePlan = structuredClone(frozenPlan);
tamperedGatePlan.preselectionGate.selectionRootsGenerated = true;
assert.throws(() => selectionRunner.validateSelectionPlan(
  tamperedGatePlan, shortlistTraining, lock, runtime
), error => error.code === 'R494_MODEL_SELECTION_PLAN_DIGEST_MISMATCH');

assert.equal(selectionRunner.PLAN_SCHEMA || 'veyra.plan07.stage_d.model_selection_plan.r494_v4.v1',
  'veyra.plan07.stage_d.model_selection_plan.r494_v4.v1');
assert.throws(() => selectionRunner.validateSelectionSeedInventory({
  ...selectionInventory,
  seeds: selectionInventory.seeds.slice(1)
}, lock, runtime), error => error.code === 'R494_MODEL_SELECTION_SEED_MANIFEST_INVALID');
assert.equal(selectionRunner.ATTEMPT_SCHEMA,
  'veyra.plan07.stage_d.model_selection_attempt.r494_v4.v1');
assert.equal(selectionRunner.RECEIPT_SCHEMA,
  'veyra.plan07.stage_d.model_selection_receipt.r494_v4.v1');

// The dedicated v4 command rejects implicit partition reads and malformed
// commands before any attempt marker or selection-root generation.
const selectionCli = path.join(ROOT, 'scripts/run_stage_d_model_selection_r557_v4.js');
const implicitSelection = spawnSync(process.execPath, [selectionCli], {
  cwd: ROOT, encoding: 'utf8', timeout: 15000
});
assert.equal(implicitSelection.error, undefined);
assert.equal(implicitSelection.status, 2);
assert.match(implicitSelection.stderr, /requires an explicit/i);

const malformedSelection = spawnSync(process.execPath, [selectionCli, '--not-a-command'], {
  cwd: ROOT, encoding: 'utf8', timeout: 15000
});
assert.equal(malformedSelection.error, undefined);
assert.equal(malformedSelection.status, 1);
assert.match(malformedSelection.stderr, /R494_MODEL_SELECTION_ARGUMENT_INVALID/);

process.stdout.write('R557 v4 model-selection prerequisite contract passed\n');
