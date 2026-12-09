'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Learning = require('../training/pipeline/engine_selfplay_learning.js');
require('../training/wpr/engine_selfplay_wpr_population_r419.js');
const RootSource = require('../training/pipeline/engine_simulator_root_source_r557.js');
const SeedManifest = require('../data/plan07_simulator_root_seed_manifest_r557.json');
const manifest = RootSource.getSeedManifest();
const Counterfactual = require('../src/strategy/strategic_counterfactual_runner_research173.js');

function readRepoFile(relativePath) {
  return fs.readFileSync(path.resolve(__dirname, '..', relativePath), 'utf8');
}

function capture(source, expression, label) {
  const match = source.match(expression);
  assert.ok(match, 'could not extract maintained ' + label + ' contract');
  return match;
}

assert.deepEqual(manifest, SeedManifest, 'R557 must consume the exact checked-in v1 manifest');
assert.equal(manifest.simulatorVersion, Counterfactual.SIMULATION_VERSION);
assert.equal(manifest.seeds.length, 32);

const partitions = ['training', 'model_selection', 'calibration', 'final_test'];
const splitRootCounts = Object.fromEntries(partitions.map(name => [name, 0]));
const sourceRoots = manifest.seeds.map(entry => {
  assert.ok(partitions.includes(entry.splitPartition), 'unexpected R557 split: ' + entry.splitPartition);
  splitRootCounts[entry.splitPartition]++;
  return RootSource.generateSourceRoot(entry.seedId);
});

for (const partition of partitions) {
  assert.equal(splitRootCounts[partition], 8, 'R557 split allocation changed for ' + partition);
}
assert.equal(new Set(manifest.seeds.map(entry => entry.seedId)).size, 32);
assert.equal(new Set(sourceRoots.map(root => root.clusterId)).size, 32,
  'the 32 manifest entries must reproduce as 32 distinct source-root clusters');

const pipelineSource = readRepoFile('training/pipeline/engine_learning_pipeline.js');
const learnerSource = readRepoFile('training/pipeline/engine_selfplay_learning.js');
const populationSource = readRepoFile('training/wpr/engine_selfplay_wpr_population_r419.js');

const minimumPipelineTrainingClusters = Number(capture(
  pipelineSource,
  /validateScenarioSet\(trainingScenarios,\s*'trainingScenarios',\s*(\d+)\)/,
  'R369 training scenario floor'
)[1]);
const minimumPipelineEvaluationClusters = Number(capture(
  pipelineSource,
  /validateScenarioSet\(evaluationScenarios,\s*'evaluationScenarios',\s*(\d+)\)/,
  'R369 evaluation scenario floor'
)[1]);

const crossFit = capture(
  pipelineSource,
  /const foldCount\s*=\s*Math\.min\(\s*(\d+)\s*,\s*Math\.floor\(clusters\.length\s*\/\s*(\d+)\s*\)\s*\);\s*if\s*\(foldCount\s*<\s*(\d+)\)/,
  'R369 cross-fitted calibration fold contract'
);
const crossFitMaximumFolds = Number(crossFit[1]);
const crossFitClustersPerFold = Number(crossFit[2]);
const crossFitMinimumFolds = Number(crossFit[3]);
const crossFitMinimumClusters = crossFitClustersPerFold * crossFitMinimumFolds;
const minimumOutOfFoldRows = Number(capture(
  pipelineSource,
  /outOfFold\.length\s*<\s*(\d+)\s*\|\|\s*outcomes\.size\s*!==\s*2/,
  'R369 out-of-fold outcome floor'
)[1]);

const minimumWprTrainingClusters = Number(capture(
  learnerSource,
  /trainingInitialStateClusters\.length\s*<\s*(\d+)/,
  'R408 WPR training root floor'
)[1]);
const minimumWprTrainingDecisiveClusters = Number(capture(
  learnerSource,
  /trainingDecisiveInitialStateClusters\.length\s*<\s*(\d+)/,
  'R408 WPR decisive training root floor'
)[1]);
const minimumWprTrainingDecisiveOutcomes = Number(capture(
  learnerSource,
  /trainingOutcomeCounts\.decisiveRollouts\s*<\s*(\d+)/,
  'R408 WPR decisive training outcome floor'
)[1]);
const minimumWprEvaluationDecisiveClusters = Number(capture(
  learnerSource,
  /decisiveEvaluationClusters\.length\s*<\s*(\d+)/,
  'R408 WPR decisive evaluation root floor'
)[1]);

const populationDefaults = capture(
  populationSource,
  /function evaluateWprPopulation\([\s\S]*?bootstrapReplicates\s*=\s*(\d+),[\s\S]*?eceBins\s*=\s*(\d+),\s*maximumEce\s*=\s*([0-9.]+),\s*minimumIndependentClusters\s*=\s*(\d+),\s*minimumEvaluationOutcomes\s*=\s*(\d+),\s*minimumClusterBootstrapReplicates\s*=\s*(\d+)/,
  'R419 population evaluator defaults'
);
const populationMinimumClusters = Number(capture(
  populationSource,
  /minimumIndependentClusters\s*<\s*(\d+)/,
  'R419 configurable minimum evaluation clusters'
)[1]);
const populationMinimumOutcomes = Number(capture(
  populationSource,
  /minimumEvaluationOutcomes\s*<\s*(\d+)/,
  'R419 configurable minimum decisive outcomes'
)[1]);
const populationMinimumBootstrapReplicates = Number(capture(
  populationSource,
  /minimumClusterBootstrapReplicates\s*<\s*(\d+)/,
  'R419 configurable minimum cluster bootstrap replicates'
)[1]);

const populationEvaluationDefaults = {
  bootstrapReplicates: Number(populationDefaults[1]),
  eceBins: Number(populationDefaults[2]),
  maximumEce: Number(populationDefaults[3]),
  minimumIndependentClusters: Number(populationDefaults[4]),
  minimumEvaluationOutcomes: Number(populationDefaults[5]),
  minimumClusterBootstrapReplicates: Number(populationDefaults[6])
};

const binaryRowsExcludeDraws =
  /rollouts\.filter\(row\s*=>\s*row\.outcome\s*!==\s*'draw'\)/.test(populationSource);
const allOutcomeAccountingUsesEveryRollout =
  /totalRollouts:\s*rollouts\.length/.test(learnerSource);
const v1MetricRegistry = capture(
  populationSource,
  /const METRICS = Object\.freeze\(\[([^\]]+)\]\)/,
  'R419 v1 cluster-bootstrap metric registry'
)[1];
const v1IncludesLogLossSkill = /\blogLossSkillScore\b/.test(v1MetricRegistry);
const v1FunctionStart = populationSource.indexOf('function evaluateWprPopulation(');
const v2AnnexStart = populationSource.indexOf('// LOCKED-05 Annex A V2', v1FunctionStart);
assert.ok(v1FunctionStart >= 0 && v2AnnexStart > v1FunctionStart,
  'could not isolate the R419 v1 population evaluator from its additive v2 annex');
const v1FunctionSource = populationSource.slice(v1FunctionStart, v2AnnexStart);
const v1GateIncludesLogLossSkill = /logLossSkillScore/.test(v1FunctionSource);
const v2SummaryIncludesLogLossSkill =
  /logLossSkillScore:\s*prevalenceLogLoss\s*>\s*0\s*\?\s*1\s*-\s*s50\.logLoss\s*\/\s*prevalenceLogLoss/.test(populationSource);
const v2UsesTwentyThousandReplicates =
  /requires exactly 20,000 cluster-bootstrap replicates/.test(populationSource);
const v2SubgroupUsesLargeFloors =
  /rows\.length\s*>=\s*5000\s*&&\s*rootClusters\s*>=\s*500/.test(populationSource);

assert.equal(binaryRowsExcludeDraws, true, 'binary WPR scoring must exclude draws');
assert.equal(allOutcomeAccountingUsesEveryRollout, true,
  'the all-rollout denominator must retain draw outcomes');
assert.equal(v1IncludesLogLossSkill, true,
  'R419 v1 bootstrap registry must include the non-gating log-loss skill diagnostic');
assert.equal(v1GateIncludesLogLossSkill, false);
assert.equal(v2SummaryIncludesLogLossSkill, true);
assert.equal(v2UsesTwentyThousandReplicates, true);
assert.equal(v2SubgroupUsesLargeFloors, true);

const trainingRoots = splitRootCounts.training;
const modelSelectionRoots = splitRootCounts.model_selection;
const calibrationRoots = splitRootCounts.calibration;
const finalTestRoots = splitRootCounts.final_test;
const finalDevelopmentFitRoots = trainingRoots + calibrationRoots;

// The merged Stage D draft proposes a NEW allocation over the same 32
// reproducible R557 v1 roots. This projection is candidate-only; it does not
// replace or mutate the pinned v1 manifest.
function draftPartitionForSeedId(seedId) {
  const match = /^plan07-r557-root-(\d{3})$/.exec(seedId);
  assert.ok(match, 'unexpected source-root ID in draft allocation: ' + seedId);
  const ordinal = Number(match[1]);
  assert.ok(Number.isInteger(ordinal) && ordinal >= 1 && ordinal <= 32,
    'draft allocation only covers the 32 existing source roots');
  if (ordinal <= 8) return 'training';
  if (ordinal <= 14) return 'model_selection';
  if (ordinal <= 22) return 'calibration';
  return 'final_test';
}
const draftCandidateRows = manifest.seeds.map((entry, index) => ({
  seedId: entry.seedId,
  partition: draftPartitionForSeedId(entry.seedId),
  sourceRootCluster: sourceRoots[index].clusterId
}));
const draftPartitionCounts = Object.fromEntries(partitions.map(name => [name, 0]));
for (const row of draftCandidateRows) draftPartitionCounts[row.partition]++;
assert.deepEqual(draftPartitionCounts, {
  training: 8, model_selection: 6, calibration: 8, final_test: 10
});
assert.equal(new Set(draftCandidateRows.map(row => row.seedId)).size, 32,
  'each existing R557 seed ID must appear exactly once in the draft allocation');
assert.equal(new Set(draftCandidateRows.map(row => row.sourceRootCluster)).size, 32,
  'each draft role must retain a distinct producer-reproducible source root');
assert.deepEqual(RootSource.getSeedManifest(), SeedManifest,
  'the proposed allocation must not mutate or replace the immutable R557 v1 manifest');

const draftDevelopmentClusters = draftCandidateRows
  .filter(row => row.partition === 'training' || row.partition === 'calibration')
  .map(row => row.sourceRootCluster);
assert.equal(draftDevelopmentClusters.length, 16);
assert.equal(new Set(draftDevelopmentClusters).size, 16);

function deterministicR369DraftFoldGeometry(clusters) {
  const ordered = [...new Set(clusters)].sort()
    .map(cluster => ({
      cluster,
      key: Learning.digest({ schema: 'R369_WPR_CAL_FOLD', cluster })
    }))
    .sort((left, right) => left.key.localeCompare(right.key));
  const foldCount = Math.min(crossFitMaximumFolds,
    Math.floor(ordered.length / crossFitClustersPerFold));
  assert.ok(foldCount >= crossFitMinimumFolds,
    'draft development pool does not meet R369 fold admission');
  const folds = Array.from({ length: foldCount }, () => new Set());
  ordered.forEach((row, index) => folds[index % foldCount].add(row.cluster));
  return folds.map((heldClusters, foldIndex) => {
    const fitClusters = ordered.map(row => row.cluster)
      .filter(cluster => !heldClusters.has(cluster));
    return {
      fold: foldIndex + 1,
      heldOutRootClusters: heldClusters.size,
      fitComplementRootClusters: fitClusters.length,
      fitComplementMeetsR408DecisiveRootCountOnly:
        fitClusters.length >= minimumWprTrainingDecisiveClusters,
      decisiveFitRootClusters: null,
      decisiveFitRows: null,
      fitOutcomeClasses: null,
      dataDisposition: 'not_assessed_no_rollouts_generated'
    };
  });
}
const draftFoldGeometry = deterministicR369DraftFoldGeometry(draftDevelopmentClusters);
assert.deepEqual(draftFoldGeometry.map(fold => fold.heldOutRootClusters), [6, 5, 5],
  'the maintained R369 assignment must deterministically split 16 roots 6/5/5');
assert.deepEqual(draftFoldGeometry.map(fold => fold.fitComplementRootClusters), [10, 11, 11],
  'each R369 fit complement must preserve its exact source-root population');
assert.ok(draftFoldGeometry.every(fold =>
  fold.fitComplementMeetsR408DecisiveRootCountOnly),
  'every fit complement structurally exceeds the maintained five-root count');
assert.deepEqual(draftFoldGeometry,
  deterministicR369DraftFoldGeometry(draftDevelopmentClusters),
  'draft fold geometry must be deterministic for the same source roots');

const draftCandidateSplit = {
  schema: 'veyra.plan07.stage_d_r557_split_candidate.r557-draft.v1',
  disposition: 'DRAFT_NOT_PREREGISTERED',
  allocation: {
    basedOn: 'the 32 existing R557 v1 producer-reproducible source roots',
    createsNewManifest: false,
    changesPinnedV1Manifest: false,
    roleCounts: draftPartitionCounts,
    sourceRootCount: draftCandidateRows.length,
    distinctProducerReproducibleRootClusters: new Set(
      draftCandidateRows.map(row => row.sourceRootCluster)
    ).size,
    assignment: 'root IDs 001-008 training; 009-014 model_selection; 015-022 calibration; 023-032 final_test',
    rootAssignmentIsFrozen: false
  },
  developmentPool: {
    trainingRoots: draftPartitionCounts.training,
    calibrationRootsJoiningOnlyAfterModelSelection: draftPartitionCounts.calibration,
    finalDevelopmentFitRoots: draftDevelopmentClusters.length,
    calibrationIsIndependentHoldoutAfterJoiningFit: false,
    trainingAloneMeetsR369CrossFitRootFloor:
      draftPartitionCounts.training >= crossFitMinimumClusters,
    trainingPlusCalibrationMeetsR369CrossFitRootFloor:
      draftDevelopmentClusters.length >= crossFitMinimumClusters,
    modelSelectionRoots: draftPartitionCounts.model_selection,
    modelSelectionMeetsR369ScenarioAdmissionRootCount:
      draftPartitionCounts.model_selection >= minimumPipelineEvaluationClusters,
    modelSelectionAdequacy: 'not_assessed'
  },
  r369CrossFitGeometry: {
    maximumFolds: crossFitMaximumFolds,
    clustersPerFoldForAdmission: crossFitClustersPerFold,
    minimumFolds: crossFitMinimumFolds,
    minimumTotalDevelopmentRoots: crossFitMinimumClusters,
    actualFoldCount: draftFoldGeometry.length,
    folds: draftFoldGeometry,
    decisiveRootRowAndOutcomeSufficiency: 'not_assessed_no_rollouts_generated'
  },
  finalTest: {
    allocatedRootClusters: draftPartitionCounts.final_test,
    r419DefaultIndependentEvaluationClusters: populationEvaluationDefaults.minimumIndependentClusters,
    allocatedRootsMeetDefaultCountOnly:
      draftPartitionCounts.final_test >= populationEvaluationDefaults.minimumIndependentClusters,
    decisiveEvaluationRoots: null,
    decisiveEvaluationRows: null,
    bothOutcomeClasses: null,
    completedClusterBootstrapReplicates: null,
    evidenceDisposition: 'not_generated'
  },
  nonPromotion: [
    'The candidate allocation is not an approved split and does not replace or mutate R557 v1.',
    'Structural root counts do not establish decisive outcomes, per-fold row/class sufficiency, model-selection adequacy, evaluation quality or qualification.',
    'Final-test roots remain untouched and uninspected; no simulator matches or model/calibration fits were generated.'
  ]
};

const report = {
  schema: 'veyra.plan07.stage_d_r557_split_feasibility.v2',
  disposition: 'draft_feasibility_only_not_preregistered',
  source: {
    rootGeneratorId: manifest.rootGeneratorId,
    rootGeneratorVersion: manifest.rootGeneratorVersion,
    simulatorVersion: manifest.simulatorVersion,
    seedProtocol: manifest.seedProtocol,
    splitProtocol: manifest.splitProtocol,
    seedManifestSha256: RootSource.getSeedManifestSha256(),
    sourceRootCount: sourceRoots.length,
    distinctSourceRootClusterCount: new Set(sourceRoots.map(root => root.clusterId)).size,
    note: 'No simulator matches or model are generated. Population descendants and no-luck branch identities do not add source-root clusters.'
  },
  splitRootCounts,
  draftCandidateSplit,
  maintainedContracts: {
    r369ScenarioAdmission: {
      minimumTrainingClusters: minimumPipelineTrainingClusters,
      minimumEvaluationClusters: minimumPipelineEvaluationClusters
    },
    r408WprLearner: {
      minimumTrainingClusters: minimumWprTrainingClusters,
      minimumTrainingDecisiveClusters: minimumWprTrainingDecisiveClusters,
      minimumTrainingDecisiveOutcomes: minimumWprTrainingDecisiveOutcomes,
      minimumEvaluationDecisiveClusters: minimumWprEvaluationDecisiveClusters
    },
    r369CrossFittedCalibration: {
      maximumFolds: crossFitMaximumFolds,
      clustersPerFold: crossFitClustersPerFold,
      minimumFolds: crossFitMinimumFolds,
      minimumTrainingClusters: crossFitMinimumClusters,
      minimumOutOfFoldDecisiveRows: minimumOutOfFoldRows,
      requiresBothOutcomeClasses: true
    },
    r419PopulationEvaluationDefaults: populationEvaluationDefaults,
    r419PopulationEvaluationMinimumConfigurableValues: {
      minimumIndependentClusters: populationMinimumClusters,
      minimumEvaluationOutcomes: populationMinimumOutcomes,
      minimumClusterBootstrapReplicates: populationMinimumBootstrapReplicates
    },
    drawTreatment: {
      binaryRowsExcludeDraws,
      allRolloutsRemainInOutcomeAccounting: allOutcomeAccountingUsesEveryRollout,
      drawOnlyRootsDoNotSatisfyDecisiveRootFloors: true
    },
    metricCoverage: {
      r419V1BootstrapRegistryIncludesLogLossSkill: v1IncludesLogLossSkill,
      r419V1PopulationGateUsesLogLossSkill: v1GateIncludesLogLossSkill,
      r419V2SummaryExposesLogLossSkill: v2SummaryIncludesLogLossSkill,
      r419V2FullEvaluatorRequiresTwentyThousandBootstrapReplicates: v2UsesTwentyThousandReplicates,
      r419V2SubgroupEligibilityRequiresAtLeast5000RowsAnd500Roots: v2SubgroupUsesLargeFloors
    }
  },
  feasibility: {
    trainingSplitAloneForCrossFit: {
      availableRootClusters: trainingRoots,
      requiredRootClusters: crossFitMinimumClusters,
      meets: trainingRoots >= crossFitMinimumClusters
    },
    trainingPlusCalibrationForFinalCrossFit: {
      availableRootClusters: finalDevelopmentFitRoots,
      requiredRootClusters: crossFitMinimumClusters,
      meets: finalDevelopmentFitRoots >= crossFitMinimumClusters,
      condition: 'Use only after model-selection choices are frozen; calibration joins training in the final development fit and cross-fit calibration pool.'
    },
    modelSelectionHoldout: {
      availableRootClusters: modelSelectionRoots,
      requiredEvaluationClusters: minimumPipelineEvaluationClusters,
      meetsScenarioAdmission: modelSelectionRoots >= minimumPipelineEvaluationClusters
    },
    calibrationPartition: {
      availableRootClusters: calibrationRoots,
      defaultPopulationEvaluationClusterRequirement: populationEvaluationDefaults.minimumIndependentClusters,
      minimumConfigurablePopulationEvaluationClusterRequirement: populationMinimumClusters,
      meetsDefaultPopulationEvaluationClusterRequirement:
        calibrationRoots >= populationEvaluationDefaults.minimumIndependentClusters,
      meetsMinimumConfigurablePopulationEvaluationClusterRequirement:
        calibrationRoots >= populationMinimumClusters
    },
    finalTestPartition: {
      availableRootClusters: finalTestRoots,
      defaultPopulationEvaluationClusterRequirement: populationEvaluationDefaults.minimumIndependentClusters,
      minimumConfigurablePopulationEvaluationClusterRequirement: populationMinimumClusters,
      meetsDefaultPopulationEvaluationClusterRequirement:
        finalTestRoots >= populationEvaluationDefaults.minimumIndependentClusters,
      meetsMinimumConfigurablePopulationEvaluationClusterRequirement: finalTestRoots >= populationMinimumClusters
    },
    decisiveOutcomeCounts: {
      requiredPerPopulationAndMatchModeCell: populationEvaluationDefaults.minimumEvaluationOutcomes,
      observed: null,
      disposition: 'not_generated'
    },
    clusterBootstrap: {
      requiredCompletedReplicates: populationEvaluationDefaults.minimumClusterBootstrapReplicates,
      observedCompletedReplicates: null,
      disposition: 'not_run'
    }
  },
  proposedExecutionOrder: [
    'Use the training partition for initial candidate fitting and the model_selection partition for frozen configuration choice. Eight training roots alone do not satisfy the existing ten-root cross-fit calibration floor.',
    'After model-selection choices are frozen, refit on the disjoint training plus calibration partitions (16 source-root clusters) so the existing ten-root cross-fit floor is met.',
    'Treat calibration as part of the final development-fit pool only; do not also use it as an independent holdout or validation set.',
    'Keep final_test untouched until split roles, metric definitions, per-cell denominators, baselines, evaluator overrides and acceptance thresholds are reviewed and frozen.'
  ],
  unresolvedDecisions: [
    'R419 population evaluation defaults to ten decisive evaluation clusters, while the pinned calibration and final_test partitions each contain eight. Its configurable minimum of two matches the reviewed PR #413 decisive-root floor; independent approval is required before using that override. Otherwise use a new versioned root manifest rather than altering R557 v1.',
    'Each population/match-mode evaluation cell still needs at least 100 decisive non-draw outcomes and both policy-side classes, with at least 200 completed cluster-bootstrap replicates. These outcomes and replicate counts have not been generated.',
    'R419 v1 now reports prevalence-baseline log-loss skill in raw/calibrated metrics and the calibrated cluster-bootstrap output, but it remains diagnostic only with no skill gate or threshold. R419 v2 full evaluation retains its separate 20,000-bootstrap and 5,000-outcome/500-root subgroup regime; do not import those v2 qualification floors into v1.',
    'No pilot-specific WPR, decision-policy, Strategic Move Elo or integrated-outcome acceptance thresholds are frozen by this audit.'
  ],
  operationsNotPerformed: [
    'simulator matches',
    'model fitting',
    'calibration fitting',
    'holdout or final-test evaluation',
    'metric calculation from outcomes',
    'qualification decisions',
    'production actions'
  ]
};

assert.equal(report.source.sourceRootCount, 32);
assert.equal(report.source.distinctSourceRootClusterCount, 32);
assert.equal(report.feasibility.trainingSplitAloneForCrossFit.meets, false);
assert.equal(report.feasibility.trainingPlusCalibrationForFinalCrossFit.meets, true);
assert.equal(report.feasibility.modelSelectionHoldout.meetsScenarioAdmission, true);
assert.equal(report.feasibility.finalTestPartition.meetsDefaultPopulationEvaluationClusterRequirement, false);
assert.equal(report.feasibility.finalTestPartition.meetsMinimumConfigurablePopulationEvaluationClusterRequirement, true);
assert.equal(report.draftCandidateSplit.disposition, 'DRAFT_NOT_PREREGISTERED');
assert.equal(report.draftCandidateSplit.allocation.changesPinnedV1Manifest, false);
assert.deepEqual(report.draftCandidateSplit.allocation.roleCounts, {
  training: 8, model_selection: 6, calibration: 8, final_test: 10
});
assert.deepEqual(report.draftCandidateSplit.r369CrossFitGeometry.folds.map(row => row.heldOutRootClusters), [6, 5, 5]);
assert.deepEqual(report.draftCandidateSplit.r369CrossFitGeometry.folds.map(row => row.fitComplementRootClusters), [10, 11, 11]);
assert.equal(report.draftCandidateSplit.finalTest.allocatedRootsMeetDefaultCountOnly, true);
assert.equal(report.draftCandidateSplit.finalTest.evidenceDisposition, 'not_generated');
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
