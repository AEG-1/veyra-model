'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const R419 = require('../training/wpr/engine_selfplay_wpr_population_r419.js');
const RootSource = require('../training/pipeline/engine_simulator_root_source_r557.js');
const Counterfactual = require('../src/strategy/strategic_counterfactual_runner_research173.js');
const {
  summarizeIntegratedOutcomeMatrix,
  renderIntegratedOutcomeMarkdown
} = require('../scripts/plan07_stage_d_integrated_outcomes.js');

const POPULATIONS = [
  'engine_vs_defense_ai',
  'engine_plus_game_ai_teammates_vs_defense_ai',
  'engine_vs_engine'
];
const MODES = ['1v1', '5v5'];
const digest = value => Learning.digest(value);

function contractFor(populationId, matchMode) {
  const slots = matchMode === '1v1' ? 1 : 5;
  const policyId = 'r557-' + populationId + '-' + matchMode + '-candidate';
  const opponentPolicyId = 'r557-' + populationId + '-' + matchMode + '-opponent';
  let controllerCounts;
  if (populationId === 'engine_vs_defense_ai') {
    controllerCounts = {
      ally: { engine: slots, gameAi: 0, player: 0 },
      enemy: { engine: 0, gameAi: slots, player: 0 }
    };
  } else if (populationId === 'engine_plus_game_ai_teammates_vs_defense_ai') {
    controllerCounts = {
      ally: { engine: 1, gameAi: slots - 1, player: 0 },
      enemy: { engine: 0, gameAi: slots, player: 0 }
    };
  } else {
    controllerCounts = {
      ally: { engine: slots, gameAi: 0, player: 0 },
      enemy: { engine: slots, gameAi: 0, player: 0 }
    };
  }
  return R419.validatePopulationDomain({
    schema: R419.SCHEMA,
    populationId,
    matchMode,
    sourceKind: 'engine_simulator',
    labelSource: 'engine_terminal_outcome',
    seedProtocol: 'deterministic_no_luck',
    policyId,
    policyVersion: 'r557-fixture-v1',
    policyConfigSha256: digest({ policyId }),
    simulatorVersion: Counterfactual.SIMULATION_VERSION,
    opponentPolicyId,
    opponentPolicyVersion: 'r557-opponent-v1',
    opponentPolicyConfigSha256: digest({ opponentPolicyId }),
    ...(populationId === 'engine_plus_game_ai_teammates_vs_defense_ai' ? {
      teammatePolicyId: 'r557-' + populationId + '-' + matchMode + '-teammates',
      teammatePolicyVersion: 'r557-teammates-v1',
      teammatePolicyConfigSha256: digest({ populationId, matchMode, teammate: true })
    } : {}),
    controllerCounts,
    startingAliveCounts: { ally: slots, enemy: slots }
  });
}

// Build only the actual pinned R557 v2 root/cell receipt matrix. No match or
// rollout is executed by this fixture.
const populationContracts = POPULATIONS.flatMap(populationId =>
  MODES.map(matchMode => contractFor(populationId, matchMode)));
const bundle = R419.generateSourceBackedRootMatrixR557({
  populationContracts,
  rootGeneratorVersion: RootSource.ROOT_GENERATOR_VERSION_V2
});
const rootManifest = bundle.rootClusterManifest;
const validated = R419.validateCrossPopulationRootClusterManifestV2(rootManifest);
assert.equal(validated.sourceRootReceiptMode, true);
assert.equal(validated.cells.length, 6);
assert.equal(validated.sourceRootCount, 48);
assert.equal(validated.splitManifest.finalTestClusters.length, 12);

function pairFixture(cell, root, branchNumber, winners) {
  const contract = cell.populationContract;
  const policyA = {
    id: contract.policyId,
    version: contract.policyVersion,
    configSha256: contract.policyConfigSha256
  };
  const policyB = {
    id: contract.opponentPolicyId,
    version: contract.opponentPolicyVersion,
    configSha256: contract.opponentPolicyConfigSha256
  };
  const scenarioSha256 = digest({
    schema: 'synthetic.integrated-outcome-scenario.v1',
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    branchNumber
  });
  const simulatorConfigSha256 = digest({
    schema: 'synthetic.integrated-outcome-simulator-config.v1',
    populationId: cell.populationId,
    matchMode: cell.matchMode
  });
  const seed = 900000 + branchNumber;
  const pairId = digest({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    branchNumber,
    scenarioSha256
  });
  const pair = {
    provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
    complete: true,
    terminal: true,
    policyA,
    policyB,
    initialStateSha256: root.initialStateSha256,
    scenarioSha256,
    simulatorConfigSha256,
    seed,
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    sourceRootReceiptSha256: root.sourceRootReceiptSha256,
    populationRootReceiptSha256: root.populationRootReceiptSha256,
    rootClusterManifestSha256: rootManifest.sha256,
    pairId
  };
  const results = winners.map((winner, index) => ({
    complete: true,
    terminal: true,
    winner,
    policyASeat: index === 0 ? 'ally' : 'enemy',
    policyBSeat: index === 0 ? 'enemy' : 'ally',
    initialStateSha256: pair.initialStateSha256,
    scenarioSha256,
    simulatorConfigSha256,
    seed,
    terminalStateSha256: digest({
      schema: 'synthetic.integrated-outcome-terminal.v1',
      pairId,
      seat: index
    })
  }));
  return { pair, results };
}

function tournamentFor(cell, pairRows, blockedMatches = []) {
  const contract = cell.populationContract;
  return {
    metadata: {
      schema: 'veyra.engine_selfplay_tournament_research274.v1',
      provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
      simulatorVersion: validated.source.simulatorVersion,
      policies: {
        A: {
          id: contract.policyId,
          version: contract.policyVersion,
          configSha256: contract.policyConfigSha256
        },
        B: {
          id: contract.opponentPolicyId,
          version: contract.opponentPolicyVersion,
          configSha256: contract.opponentPolicyConfigSha256
        }
      }
    },
    pairs: pairRows,
    blockedMatches
  };
}

function fullSyntheticCellRun(cell, outcomes = true) {
  const finalRoots = cell.roots.filter(root => validated.splitManifest.finalTestClusters.includes(root.clusterId));
  const rows = [];
  if (outcomes) {
    const winnerSets = [
      ['A', 'A'],
      ['A', 'B'],
      ['draw', 'draw'],
      ['A', 'A'],
      ['B', 'B'],
      ...Array.from({ length: 7 }, () => ['B', 'A'])
    ];
    for (let index = 0; index < finalRoots.length; index += 1) {
      rows.push(pairFixture(cell, finalRoots[index], index + 1, winnerSets[index]));
    }
    // A second branch/pair under the same source root must not inflate the
    // independent root-cluster count.
    rows.push(pairFixture(cell, finalRoots[0], 1000, ['A', 'draw']));
  }
  return {
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    tournament: tournamentFor(cell, rows)
  };
}

const cellFixtures = rootManifest.cells;
const fullRuns = cellFixtures.map(cell => fullSyntheticCellRun(cell));
const input = {
  rootClusterManifest: rootManifest,
  cellRuns: fullRuns,
  bootstrapReplicates: 200,
  bootstrapSeed: 'integrated-outcome-synthetic-fixture-v1'
};

const report = summarizeIntegratedOutcomeMatrix(input);
const repeated = summarizeIntegratedOutcomeMatrix(input);
assert.deepStrictEqual(report, repeated, 'the same input and seed must reproduce the complete summary');
assert.equal(report.schema, 'veyra.plan07.integrated_outcome_summary.v1');
assert.equal(report.evidenceClassification, 'engine_simulator_terminal_outcome');
assert.equal(report.qualificationEligible, false);
assert.equal(report.thresholdsApplied, false);
assert.equal(report.finalTestAccessAuthorizedByThisReport, false);
assert.equal(report.protocolStatus, 'DRAFT_NOT_PREREGISTERED');
assert.equal(report.expectedCellCount, 6);
assert.equal(report.completeCellCount, 6);
assert.equal(report.incompleteCellCount, 0);
assert.equal(report.overallDisposition, 'complete_descriptive_only_not_qualification');

for (const cell of report.cells) {
  assert.equal(cell.disposition, 'complete_descriptive_only');
  assert.equal(cell.expectedFinalTestRootCount, 12);
  assert.equal(cell.completedRootClusterCount, 12);
  assert.equal(cell.missingFinalTestRootCount, 0);
  assert.equal(cell.scheduledPairCount, 13);
  assert.equal(cell.completedPairCount, 13);
  assert.equal(cell.blockedPairCount, 0);
  assert.equal(cell.scheduledTerminalMatchSlots, 26);
  assert.equal(cell.completedTerminalMatchCount, 26);
  assert.equal(cell.policyAWins, 13);
  assert.equal(cell.policyBWins, 10);
  assert.equal(cell.draws, 3);
  assert.ok(Math.abs(cell.policyAScoreRate - (14.5 / 26)) < 1e-12);
  assert.ok(Math.abs(cell.pairedScoreDifference - 0.0625) < 1e-12);
  assert.equal(cell.rootClusterBootstrap.validReplicates, 200);
  assert.ok(Number.isFinite(cell.rootClusterBootstrap.lower95));
  assert.ok(Number.isFinite(cell.rootClusterBootstrap.upper95));
  assert.ok(cell.rootClusterBootstrap.lower95 <= cell.rootClusterBootstrap.upper95);
  assert.equal(cell.rootClusterBootstrap.qualificationGate, false);
  assert.equal(cell.rootClusterBootstrap.disposition, 'measured_exploratory_interval_only');
}

const markdown = renderIntegratedOutcomeMarkdown(report);
assert.match(markdown, /not_qualification/);
assert.match(markdown, /no WPR decision-state rows are counted as matches/);
assert.match(markdown, /A branch never increases the independent-root denominator/);

// Missing cell-run data is retained as an explicit not-run cell, not dropped.
{
  const partial = summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: fullRuns.slice(0, 5)
  });
  assert.equal(partial.completeCellCount, 5);
  assert.equal(partial.incompleteCellCount, 1);
  assert.equal(partial.cells[5].disposition, 'not_run');
  assert.equal(partial.cells[5].missingFinalTestRootCount, 12);
}

// Pair rows with a development root cannot enter the untouched final split.
{
  const cell = cellFixtures[0];
  const nonFinalRoot = cell.roots.find(root => !validated.splitManifest.finalTestClusters.includes(root.clusterId));
  const invalidRun = fullSyntheticCellRun(cell);
  invalidRun.tournament.pairs[0] = pairFixture(cell, nonFinalRoot, 777, ['A', 'B']);
  assert.throws(() => summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [invalidRun, ...fullRuns.slice(1)]
  }), error => error && error.code === 'INTEGRATED_OUTCOME_NON_FINAL_ROOT');
}

// Cross-cell receipt reuse cannot disguise a different population projection.
{
  const cell = cellFixtures[0];
  const otherCell = cellFixtures.find(other =>
    other.populationId !== cell.populationId || other.matchMode !== cell.matchMode);
  const invalidRun = fullSyntheticCellRun(cell);
  const otherRoot = otherCell.roots.find(root =>
    root.sourceRootIdentitySha256 === invalidRun.tournament.pairs[0].pair.sourceRootIdentitySha256);
  const malformed = structuredClone(invalidRun);
  malformed.tournament.pairs[0].pair.populationRootReceiptSha256 = otherRoot.populationRootReceiptSha256;
  assert.throws(() => summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [malformed, ...fullRuns.slice(1)]
  }), error => error && error.code === 'INTEGRATED_OUTCOME_ROOT_RECEIPT_MISMATCH');
}

// Result seeds preserve the runner's scalar type; JS string coercion is not identity.
{
  const cell = cellFixtures[0];
  const malformed = structuredClone(fullSyntheticCellRun(cell));
  malformed.tournament.pairs[0].pair.seed = '[object Object]';
  malformed.tournament.pairs[0].results[0].seed = {};
  malformed.tournament.pairs[0].results[1].seed = '[object Object]';
  assert.throws(() => summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [malformed, ...fullRuns.slice(1)]
  }), error => error && error.code === 'INTEGRATED_OUTCOME_SEED_INVALID');
}

// Seat swaps, result completeness and fixed policy identities are hard checks.
{
  const cell = cellFixtures[0];
  const malformed = structuredClone(fullSyntheticCellRun(cell));
  malformed.tournament.pairs[0].results[1].policyASeat = 'ally';
  assert.throws(() => summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [malformed, ...fullRuns.slice(1)]
  }), error => error && error.code === 'INTEGRATED_OUTCOME_SEAT_SWAP_INVALID');
}
{
  const cell = cellFixtures[0];
  const malformed = structuredClone(fullSyntheticCellRun(cell));
  malformed.tournament.pairs[0].results[0].complete = false;
  assert.throws(() => summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [malformed, ...fullRuns.slice(1)]
  }), error => error && error.code === 'INTEGRATED_OUTCOME_RESULT_INCOMPLETE');
}
{
  const cell = cellFixtures[0];
  const malformed = structuredClone(fullSyntheticCellRun(cell));
  malformed.tournament.pairs[0].pair.policyA.configSha256 = digest('policy drift');
  assert.throws(() => summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [malformed, ...fullRuns.slice(1)]
  }), error => error && error.code === 'INTEGRATED_OUTCOME_POLICY_CELL_MISMATCH');
}

// Duplicate pairs cannot increase terminal-match or root denominators.
{
  const cell = cellFixtures[0];
  const malformed = structuredClone(fullSyntheticCellRun(cell));
  malformed.tournament.pairs[1].pair.pairId = malformed.tournament.pairs[0].pair.pairId;
  assert.throws(() => summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [malformed, ...fullRuns.slice(1)]
  }), error => error && error.code === 'INTEGRATED_OUTCOME_PAIR_DUPLICATE');
}

// Blocked attempts remain visible; missing/unclassified evidence is not silently
// counted as complete. A known non-final blocked-root hint is rejected.
{
  const cell = cellFixtures[0];
  const blockedRun = fullSyntheticCellRun(cell);
  const finalRoot = cell.roots.find(root => validated.splitManifest.finalTestClusters.includes(root.clusterId));
  blockedRun.tournament.blockedMatches.push({
    scenarioId: 'synthetic-blocked-scenario',
    initialStateCluster: finalRoot.clusterId,
    code: 'SYNTHETIC_BLOCKED'
  });
  const summary = summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [blockedRun, ...fullRuns.slice(1)]
  });
  assert.equal(summary.cells[0].blockedPairCount, 1);
  assert.equal(summary.cells[0].blockedFinalRootHintCount, 1);
  assert.equal(summary.cells[0].disposition, 'incomplete_descriptive_only');
  assert.equal(summary.incompleteCellCount, 1);

  const unclassifiedRun = fullSyntheticCellRun(cell);
  unclassifiedRun.tournament.blockedMatches.push({ code: 'UNKNOWN_ROOT_BLOCKED' });
  const unclassified = summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [unclassifiedRun, ...fullRuns.slice(1)]
  });
  assert.equal(unclassified.cells[0].unclassifiedBlockedPairCount, 1);
  assert.equal(unclassified.cells[0].disposition, 'incomplete_descriptive_only');

  const nonFinal = cell.roots.find(root => !validated.splitManifest.finalTestClusters.includes(root.clusterId));
  const invalidBlocked = fullSyntheticCellRun(cell);
  invalidBlocked.tournament.blockedMatches.push({ initialStateCluster: nonFinal.clusterId });
  assert.throws(() => summarizeIntegratedOutcomeMatrix({
    ...input,
    cellRuns: [invalidBlocked, ...fullRuns.slice(1)]
  }), error => error && error.code === 'INTEGRATED_OUTCOME_NON_FINAL_BLOCKED_ROOT');
}

assert.throws(() => summarizeIntegratedOutcomeMatrix({
  ...input,
  bootstrapReplicates: 199
}), error => error && error.code === 'INTEGRATED_OUTCOME_INTEGER_INVALID');
assert.throws(() => summarizeIntegratedOutcomeMatrix({
  ...input,
  bootstrapSeed: ''
}), error => error && error.code === 'INTEGRATED_OUTCOME_TEXT_INVALID');

console.log('Stage D integrated-outcome contract passed: exact R557 v2 cell/root receipts, final-root-only admission, seat-swapped terminal W/D/L, unique policy identities, branch-to-root clustering, reproducible exploratory bootstrap and fail-closed missing/blocked accounting');
