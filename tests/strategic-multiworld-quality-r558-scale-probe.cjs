'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const os = require('node:os');
const { performance } = require('node:perf_hooks');
const Quality = require('../training/evaluation/strategic_multiworld_quality.js');

function sha(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function identity(id, seed, withSource) {
  const value = {
    id,
    version: 'synthetic-scale-probe-v1',
    configSha256: sha({ id, seed, config: 'explicit synthetic benchmark configuration' })
  };
  if (withSource) value.sourceSha256 = sha({ id, seed, source: 'synthetic benchmark fixture' });
  return value;
}

function actionFor(candidateIndex, actorId) {
  const targetId = 'scale-target-' + candidateIndex;
  return {
    actionId: 'scale-action-' + candidateIndex,
    actorId,
    targetId,
    targetIds: [targetId],
    skill: 'scale-skill-' + candidateIndex,
    kind: 'attack',
    mode: 'active',
    variant: null
  };
}

function makeWorkload({ candidateCount, worldCount, policyCount, horizonPlies = 6 }) {
  assert.ok(candidateCount >= 2 && candidateCount <= 512);
  assert.ok(worldCount >= 2 && policyCount >= 2);
  assert.ok(worldCount * policyCount <= 256);
  assert.ok(horizonPlies >= 2 && horizonPlies <= 32);

  const actorId = 'r558-synthetic-scale-actor';
  const decisionCursor = { turnNo: 5, actionIndex: 1, eventOrder: 12 };
  const candidateHandles = Array.from({ length: candidateCount }, (_, index) => 'candidate:' + index);
  const decisionPoint = {
    schema: 'veyra.strategic_move.decision_point_identity.r558.v1',
    actorId,
    side: 'ally',
    decisionCursor,
    rootStateSha256: sha({ actorId, root: 'synthetic-root' }),
    candidateSetSha256: sha(candidateHandles),
    candidateCount
  };

  const beliefProviderIdentity = identity('r558-scale-belief-provider', 1, true);
  const simulatorIdentity = {
    id: 'veyra-strategic-counterfactual-runner',
    version: 'r173-synthetic-scale-probe',
    configSha256: sha({ horizonPlies, implementation: 'synthetic rollout descriptor' }),
    sourceSha256: sha('synthetic simulator fixture; not a production source identity')
  };
  // This scale probe exercises the original R558 v2 planner contract.
  // Implementation-source binding belongs to the R824 v3 producer schema.
  const utilityEvaluatorIdentity = identity('r558-scale-planner-utility', 2, false);
  assert.equal(Object.hasOwn(utilityEvaluatorIdentity, 'sourceSha256'), false);
  const referenceEvaluatorIdentity = identity('r558-scale-independent-reference', 3, true);
  const baselineEvaluatorIdentity = identity('r558-scale-one-ply-baseline', 4, true);
  const ablationEvaluatorIdentity = identity('r558-scale-policy-feature-ablation', 5, true);

  const plannerCells = [];
  const referenceCells = [];

  for (let worldIndex = 0; worldIndex < worldCount; worldIndex += 1) {
    const worldId = 'scale-world-' + String(worldIndex).padStart(3, '0');
    const worldStateSha256 = sha({ worldId, state: 'synthetic world state' });
    const evidenceRef = 'fixture://r558-scale-probe/' + worldId;
    const evidenceSha256 = sha({ evidenceRef, evidenceClass: 'simulator_assumption' });

    for (let policyIndex = 0; policyIndex < policyCount; policyIndex += 1) {
      const cellIndex = plannerCells.length;
      const opponentPolicyIdentity = {
        id: 'scale-policy-' + String(policyIndex).padStart(2, '0'),
        version: 'synthetic-policy-v1',
        configSha256: sha({ policyIndex, behavior: 'deterministic fixture policy' })
      };
      const candidateOutcomes = [];
      const candidateReferences = [];

      for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
        const candidateHandle = candidateHandles[candidateIndex];
        const finalStateSha256 = sha({ worldId, policyIndex, candidateIndex, terminal: 'synthetic state' });
        const trajectorySha256 = sha({ worldId, policyIndex, candidateIndex, trajectory: 'synthetic trace' });
        const utility = (candidateCount - candidateIndex) * 10 + (cellIndex % 9) / 10000;
        const referenceRank = (candidateIndex * 17) % candidateCount;

        candidateOutcomes.push({
          candidateHandle,
          utility,
          complete: true,
          completedPlies: horizonPlies,
          terminal: true,
          finalStateSha256,
          trajectorySha256
        });
        candidateReferences.push({
          candidateHandle,
          utility: candidateCount - referenceRank,
          finalStateSha256,
          trajectorySha256,
          tacticalRiskScore: ((candidateIndex * 7 + cellIndex * 11) % 100) / 100,
          criticalFailure: candidateIndex === candidateCount - 1 && cellIndex % 17 === 0
        });
      }

      const common = {
        worldId,
        worldStateSha256,
        evidenceClass: 'simulator_assumption',
        evidenceRef,
        evidenceSha256,
        knownnessSha256: null,
        beliefProviderIdentity,
        decisionCursor,
        opponentPolicyIdentity,
        simulatorIdentity,
        horizonPlies
      };

      plannerCells.push({
        ...common,
        utilityEvaluatorIdentity,
        candidateOutcomes
      });
      referenceCells.push({
        ...common,
        referenceEvaluatorIdentity,
        candidateReferences
      });
    }
  }

  const aggregates = Array.from({ length: candidateCount }, (_, candidateIndex) => {
    let worstCaseUtility = Infinity;
    let bestCaseUtility = -Infinity;
    let worstCaseRegret = -Infinity;
    let bestRank = Infinity;
    let worstRank = -Infinity;

    for (const cell of plannerCells) {
      const values = cell.candidateOutcomes.map(row => row.utility);
      const utility = values[candidateIndex];
      const rank = 1 + values.filter((value, index) =>
        value > utility || (value === utility && index < candidateIndex)).length;
      worstCaseUtility = Math.min(worstCaseUtility, utility);
      bestCaseUtility = Math.max(bestCaseUtility, utility);
      worstCaseRegret = Math.max(worstCaseRegret, Math.max(...values) - utility);
      bestRank = Math.min(bestRank, rank);
      worstRank = Math.max(worstRank, rank);
    }

    return {
      candidateHandle: candidateHandles[candidateIndex],
      candidateIndex,
      worstCaseUtility,
      bestCaseUtility,
      worstCaseRegret,
      rankRange: { best: bestRank, worst: worstRank }
    };
  }).sort((left, right) => right.worstCaseUtility - left.worstCaseUtility
    || left.worstCaseRegret - right.worstCaseRegret
    || left.rankRange.worst - right.rankRange.worst
    || left.candidateIndex - right.candidateIndex);

  const winner = aggregates[0];
  const reportByIndex = new Map(aggregates.map(row => [row.candidateIndex, row]));
  const cellCount = worldCount * policyCount;
  const coverage = {
    expectedCellCount: cellCount,
    completedCellCount: cellCount,
    missingCellKeys: [],
    gridComplete: true
  };

  const plannerResult = {
    decisionPointIdentity: clone(decisionPoint),
    multiWorldPlanner: {
      schema: Quality.PLANNER_SCHEMA,
      chosenCandidateHandle: winner.candidateHandle,
      aggregation: 'maximin_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells',
      probabilitiesAssigned: false,
      worldInventoryComplete: false,
      stateWorldCount: worldCount,
      opponentPolicyCount: policyCount,
      completedCellCount: cellCount,
      expectedCellCount: cellCount,
      candidateOutcomeCount: cellCount * candidateCount,
      gridComplete: true,
      missingCellKeys: [],
      horizonPlies,
      beliefProviderIdentity,
      simulatorIdentity,
      utilityEvaluatorIdentity,
      recommendation: {
        status: 'conditional_robust_candidate_over_enumerated_cells',
        candidateHandle: winner.candidateHandle,
        liveSubmissionAuthorized: false,
        qualification: 'research_consumer_unqualified'
      }
    },
    reports: Array.from({ length: candidateCount }, (_, candidateIndex) => {
      const aggregate = reportByIndex.get(candidateIndex);
      return {
        action: actionFor(candidateIndex, actorId),
        decisionScore: aggregate.worstCaseUtility,
        multiWorld: aggregate
      };
    }),
    chosenAction: actionFor(winner.candidateIndex, actorId)
  };

  const multiWorldEvaluation = {
    schema: Quality.PLANNER_SCHEMA,
    decisionPoint: clone(decisionPoint),
    worldInventory: { complete: false },
    coverage,
    worldCells: plannerCells
  };
  const referenceEvaluation = {
    schema: Quality.REFERENCE_SCHEMA,
    decisionPoint: clone(decisionPoint),
    coverage: clone(coverage),
    referenceEvaluatorIdentity,
    worldCells: referenceCells
  };

  const comparisonEvaluations = [
    {
      schema: Quality.COMPARISON_SCHEMA,
      kind: 'baseline',
      id: baselineEvaluatorIdentity.id,
      evaluatorIdentity: baselineEvaluatorIdentity,
      ablationOf: null,
      removedFeatureGroups: [],
      decisionPoint: clone(decisionPoint),
      worldCells: plannerCells.map((cell, cellIndex) => ({
        worldId: cell.worldId,
        worldStateSha256: cell.worldStateSha256,
        evidenceClass: cell.evidenceClass,
        evidenceRef: cell.evidenceRef,
        evidenceSha256: cell.evidenceSha256,
        knownnessSha256: cell.knownnessSha256,
        beliefProviderIdentity: cell.beliefProviderIdentity,
        decisionCursor: cell.decisionCursor,
        opponentPolicyIdentity: cell.opponentPolicyIdentity,
        simulatorIdentity: cell.simulatorIdentity,
        horizonPlies: 1,
        candidateScores: candidateHandles.map((candidateHandle, candidateIndex) => ({
          candidateHandle,
          score: candidateCount - candidateIndex + (cellIndex % 13) / 1000
        }))
      }))
    },
    {
      schema: Quality.COMPARISON_SCHEMA,
      kind: 'ablation',
      id: ablationEvaluatorIdentity.id,
      evaluatorIdentity: ablationEvaluatorIdentity,
      ablationOf: utilityEvaluatorIdentity,
      removedFeatureGroups: ['opponent_policy_features'],
      decisionPoint: clone(decisionPoint),
      worldCells: plannerCells.map(cell => ({
        worldId: cell.worldId,
        worldStateSha256: cell.worldStateSha256,
        evidenceClass: cell.evidenceClass,
        evidenceRef: cell.evidenceRef,
        evidenceSha256: cell.evidenceSha256,
        knownnessSha256: cell.knownnessSha256,
        beliefProviderIdentity: cell.beliefProviderIdentity,
        decisionCursor: cell.decisionCursor,
        opponentPolicyIdentity: cell.opponentPolicyIdentity,
        simulatorIdentity: cell.simulatorIdentity,
        horizonPlies,
        candidateScores: cell.candidateOutcomes.map((outcome, candidateIndex) => ({
          candidateHandle: outcome.candidateHandle,
          score: outcome.utility - candidateIndex * 0.13,
          finalStateSha256: outcome.finalStateSha256,
          trajectorySha256: outcome.trajectorySha256
        }))
      }))
    }
  ];

  return {
    input: {
      plannerResult,
      multiWorldEvaluation,
      referenceEvaluation,
      comparisonEvaluations,
      k: Math.min(10, candidateCount)
    },
    workload: { candidateCount, worldCount, policyCount, cellCount, horizonPlies }
  };
}

function nearestRank(values, fraction) {
  const ordered = values.slice().sort((left, right) => left - right);
  return ordered[Math.max(0, Math.ceil(fraction * ordered.length) - 1)];
}

function runProbe(name, dimensions, repetitions) {
  const { input, workload } = makeWorkload(dimensions);
  const evaluate = () => Quality.evaluateStrategicMultiWorldQuality(input);

  const warmupRepetitions = 3;
  for (let index = 0; index < warmupRepetitions; index += 1) evaluate();

  const memoryBefore = process.memoryUsage();
  let maximumObservedHeapUsed = memoryBefore.heapUsed;
  let maximumObservedRssBytes = memoryBefore.rss;
  let cpuUserMicroseconds = 0;
  let cpuSystemMicroseconds = 0;
  const samplesMs = [];

  for (let index = 0; index < repetitions; index += 1) {
    const cpuBefore = process.cpuUsage();
    const started = performance.now();
    const result = evaluate();
    samplesMs.push(performance.now() - started);
    const cpuSample = process.cpuUsage(cpuBefore);
    cpuUserMicroseconds += cpuSample.user;
    cpuSystemMicroseconds += cpuSample.system;
    assert.equal(result.status, 'complete_conditional_quality_evaluation');
    assert.equal(result.qualification, 'not_qualified');
    assert.equal(result.grid.completedCellCount, workload.cellCount);
    assert.equal(result.grid.candidateOutcomeCount, workload.cellCount * workload.candidateCount);
    assert.equal(result.grid.enumeratedGridComplete, true);
    assert.equal(result.grid.stateWorldCount, workload.worldCount);
    assert.equal(result.grid.opponentPolicyCount, workload.policyCount);
    assert.equal(result.grid.candidateCount, workload.candidateCount);
    assert.equal(result.comparisonEvaluations.evaluators.length, 2);
    assert.equal(result.liveSubmissionAuthorized, false);
    const memorySample = process.memoryUsage();
    maximumObservedHeapUsed = Math.max(maximumObservedHeapUsed, memorySample.heapUsed);
    maximumObservedRssBytes = Math.max(maximumObservedRssBytes, memorySample.rss);
  }

  const cpuTotalMs = (cpuUserMicroseconds + cpuSystemMicroseconds) / 1000;
  const meanLatencyMs = samplesMs.reduce((sum, value) => sum + value, 0) / samplesMs.length;
  const memoryAfter = process.memoryUsage();
  const medianMs = nearestRank(samplesMs, 0.50);
  const gridRows = workload.cellCount * workload.candidateCount;
  const report = {
    probe: name,
    evidenceClass: 'synthetic_capacity_diagnostic_not_product_evidence',
    measurementPath: 'Quality.evaluateStrategicMultiWorldQuality only',
    environment: {
      nodeVersion: process.version,
      platform: process.platform,
      architecture: process.arch,
      availableParallelism: typeof os.availableParallelism === 'function'
        ? os.availableParallelism() : os.cpus().length
    },
    workload: {
      ...workload,
      synthetic: true,
      completeGrid: true,
      expectedGridCells: workload.cellCount,
      completedGridCells: workload.cellCount,
      omittedGridCells: 0,
      expectedPlannerCandidateRows: gridRows,
      completedPlannerCandidateRows: gridRows,
      expectedReferenceCandidateRows: gridRows,
      completedReferenceCandidateRows: gridRows,
      omittedCandidateRows: 0
    },
    identities: {
      plannerUtility: input.plannerResult.multiWorldPlanner.utilityEvaluatorIdentity.id,
      referenceEvaluator: input.referenceEvaluation.referenceEvaluatorIdentity.id,
      simulatorDescriptor: input.plannerResult.multiWorldPlanner.simulatorIdentity.id,
      beliefProvider: input.plannerResult.multiWorldPlanner.beliefProviderIdentity.id,
      baseline: input.comparisonEvaluations[0].id,
      ablation: input.comparisonEvaluations[1].id,
      opponentPolicyCount: workload.policyCount
    },
    warmupRepetitions,
    repetitions,
    latencyMs: {
      p50: Number(nearestRank(samplesMs, 0.50).toFixed(3)),
      p95: Number(nearestRank(samplesMs, 0.95).toFixed(3)),
      p99: Number(nearestRank(samplesMs, 0.99).toFixed(3)),
      mean: Number(meanLatencyMs.toFixed(3)),
      maximum: Number(Math.max(...samplesMs).toFixed(3))
    },
    cpuMs: {
      measurementScope: 'per-evaluator-invocation_process_cpu_usage_delta',
      user: Number((cpuUserMicroseconds / 1000).toFixed(3)),
      system: Number((cpuSystemMicroseconds / 1000).toFixed(3)),
      total: Number(cpuTotalMs.toFixed(3)),
      meanPerEvaluation: Number((cpuTotalMs / repetitions).toFixed(3))
    },
    throughputAtP50: {
      completeGridCellsPerSecond: Math.round(workload.cellCount * 1000 / medianMs),
      plannerCandidateRowsPerSecond: Math.round(gridRows * 1000 / medianMs),
      referenceCandidateRowsPerSecond: Math.round(gridRows * 1000 / medianMs)
    },
    memoryBytes: {
      rssBefore: memoryBefore.rss,
      rssAfter: memoryAfter.rss,
      rssDelta: memoryAfter.rss - memoryBefore.rss,
      heapUsedBefore: memoryBefore.heapUsed,
      heapUsedAfter: memoryAfter.heapUsed,
      heapUsedDelta: memoryAfter.heapUsed - memoryBefore.heapUsed,
      maximumObservedHeapUsed,
      maximumObservedRssBytes
    },
    qualificationBoundary: 'no simulator rollout generation, WPR inference, live data, product latency budget or quality qualification'
  };

  process.stdout.write('[R558-SCALE-PROBE] ' + JSON.stringify(report) + '\n');
}

runProbe('synthetic-small-grid', {
  candidateCount: 8, worldCount: 8, policyCount: 4, horizonPlies: 4
}, 20);

runProbe('synthetic-stress-grid', {
  candidateCount: 25, worldCount: 32, policyCount: 8, horizonPlies: 6
}, 12);

// Exercise the maximum schema candidate width with enough independent cells
// to validate the O(C log C) pairwise aggregation at a realistic larger grid.
runProbe('synthetic-max-candidate-grid', {
  candidateCount: 512, worldCount: 8, policyCount: 4, horizonPlies: 6
}, 3);

process.stdout.write('R558 evaluator-only scale probe passed; all timing is synthetic CI-host diagnostic evidence only.\n');
