'use strict';

const fs = require('node:fs');
const path = require('node:path');

if (typeof global.__nativeRequire !== 'function') global.__nativeRequire = require;
if (typeof global.nativeRequire !== 'function') global.nativeRequire = require;
if (typeof global.__require !== 'function') {
  global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
}

// Reuse the maintained six-cell and R557 source-receipt validators. This
// reporting utility does not regenerate roots or invoke the simulator.
const Learning = global.__require('training/pipeline/engine_selfplay_learning.js');
const R419 = global.__require('training/wpr/engine_selfplay_wpr_population_r419.js');

const SCHEMA = 'veyra.plan07.integrated_outcome_summary.v1';
const TOURNAMENT_SCHEMA = 'veyra.engine_selfplay_tournament_research274.v1';
const SEAT_ASSIGNMENTS = Object.freeze([
  Object.freeze({ policyASeat: 'ally', policyBSeat: 'enemy' }),
  Object.freeze({ policyASeat: 'enemy', policyBSeat: 'ally' })
]);
const DEFAULT_BOOTSTRAP_REPLICATES = 2000;

function fail(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
}

function requireSha256(value, label) {
  if (!isSha256(value)) fail('INTEGRATED_OUTCOME_DIGEST_INVALID', label + ' must be a SHA-256 digest');
  return value.toLowerCase();
}

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    fail('INTEGRATED_OUTCOME_TEXT_INVALID', label + ' must be a nonempty string');
  }
  return value.trim();
}

function policyIdentity(value, label) {
  if (!isRecord(value)) fail('INTEGRATED_OUTCOME_POLICY_INVALID', label + ' must be a frozen policy descriptor');
  return Object.freeze({
    id: requireText(value.id, label + '.id'),
    version: requireText(value.version, label + '.version'),
    configSha256: requireSha256(value.configSha256, label + '.configSha256')
  });
}

function samePolicy(left, right) {
  return left.id === right.id
    && left.version === right.version
    && left.configSha256 === right.configSha256;
}

function integerInRange(value, label, minimum, maximum) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    fail('INTEGRATED_OUTCOME_INTEGER_INVALID',
      label + ' must be an integer from ' + minimum + ' through ' + maximum);
  }
  return value;
}

function percentile(values, probability) {
  if (!values.length) return null;
  const ordered = values.slice().sort((a, b) => a - b);
  const position = (ordered.length - 1) * probability;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower);
}

function createRandom(seedText, cellKey) {
  const digest = Learning.digest({
    schema: 'veyra.plan07.integrated_outcome_bootstrap_seed.v1',
    seedText,
    cellKey
  });
  let state = Number.parseInt(digest.slice(0, 8), 16) >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return function nextRandom() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function rootClusterBootstrap(rootRows, { replicates, seedText, cellKey }) {
  if (rootRows.length < 2) {
    return Object.freeze({
      method: 'exploratory_source_root_cluster_bootstrap_percentile',
      confidenceLevel: 0.95,
      replicatesRequested: replicates,
      validReplicates: 0,
      seed: seedText,
      lower95: null,
      upper95: null,
      disposition: 'not_measured_fewer_than_two_completed_root_clusters',
      qualificationGate: false
    });
  }
  const random = createRandom(seedText, cellKey);
  const values = [];
  for (let replicate = 0; replicate < replicates; replicate += 1) {
    let total = 0;
    for (let draw = 0; draw < rootRows.length; draw += 1) {
      const index = Math.floor(random() * rootRows.length);
      total += rootRows[index].pairedScoreDifference;
    }
    const estimate = total / rootRows.length;
    if (!Number.isFinite(estimate)) {
      fail('INTEGRATED_OUTCOME_BOOTSTRAP_INVALID', 'root-cluster bootstrap produced a non-finite estimate');
    }
    values.push(estimate);
  }
  return Object.freeze({
    method: 'exploratory_source_root_cluster_bootstrap_percentile',
    confidenceLevel: 0.95,
    replicatesRequested: replicates,
    validReplicates: values.length,
    seed: seedText,
    lower95: percentile(values, 0.025),
    upper95: percentile(values, 0.975),
    disposition: 'measured_exploratory_interval_only',
    qualificationGate: false
  });
}

function buildCellRootRegistry(validatedManifest, rawManifest) {
  const rawCells = new Map(rawManifest.cells.map(cell => [
    cell.populationId + '::' + cell.matchMode, cell
  ]));
  const finalClusters = new Set(validatedManifest.splitManifest.finalTestClusters);
  const registry = new Map();

  for (const cell of validatedManifest.cells) {
    const cellKey = cell.populationId + '::' + cell.matchMode;
    const rawCell = rawCells.get(cellKey);
    if (!rawCell) fail('INTEGRATED_OUTCOME_CELL_MANIFEST_MISMATCH', 'validated cell is missing from the source manifest');
    const rawRoots = new Map(rawCell.roots.map(root => [root.sourceRootIdentitySha256, root]));
    const rootsByIdentity = new Map();
    const finalRootsByIdentity = new Map();

    for (const root of cell.roots) {
      const rawRoot = rawRoots.get(root.sourceRootIdentitySha256);
      if (!rawRoot
          || rawRoot.clusterId !== root.clusterId
          || rawRoot.initialStateSha256 !== root.initialStateSha256) {
        fail('INTEGRATED_OUTCOME_ROOT_MANIFEST_MISMATCH', 'raw and validated source-root rows differ');
      }
      const binding = {
        sourceRootIdentitySha256: root.sourceRootIdentitySha256,
        clusterId: root.clusterId,
        initialStateSha256: root.initialStateSha256,
        sourceRootReceiptSha256: rawRoot.sourceRootReceiptSha256,
        populationRootReceiptSha256: rawRoot.populationRootReceiptSha256
      };
      if (!isSha256(binding.sourceRootReceiptSha256)
          || !isSha256(binding.populationRootReceiptSha256)) {
        fail('INTEGRATED_OUTCOME_ROOT_RECEIPT_MISSING', 'producer-backed root receipt digests are required');
      }
      rootsByIdentity.set(root.sourceRootIdentitySha256, binding);
      if (finalClusters.has(root.clusterId)) {
        finalRootsByIdentity.set(root.sourceRootIdentitySha256, binding);
      }
    }
    if (!cell.populationContract || !isRecord(cell.populationContract)) {
      fail('INTEGRATED_OUTCOME_POPULATION_CONTRACT_MISSING', 'R557 v2 cell must retain its validated population-contract body');
    }
    registry.set(cellKey, {
      populationId: cell.populationId,
      matchMode: cell.matchMode,
      populationContractSha256: cell.populationContractSha256,
      populationContract: cell.populationContract,
      rootsByIdentity,
      finalRootsByIdentity,
      expectedFinalRootCount: finalRootsByIdentity.size
    });
  }
  return registry;
}

function validateResult(result, expectedSeat, pair, index) {
  if (!isRecord(result) || result.complete !== true || result.terminal !== true) {
    fail('INTEGRATED_OUTCOME_RESULT_INCOMPLETE', 'pair result ' + index + ' must be a complete terminal outcome');
  }
  if (result.policyASeat !== expectedSeat.policyASeat
      || result.policyBSeat !== expectedSeat.policyBSeat) {
    fail('INTEGRATED_OUTCOME_SEAT_SWAP_INVALID', 'pair result ' + index + ' has an invalid seat assignment');
  }
  if (!['A', 'B', 'draw'].includes(result.winner)) {
    fail('INTEGRATED_OUTCOME_WINNER_INVALID', 'pair result ' + index + ' must name policy A, policy B, or draw');
  }
  const validResultSeed = Number.isSafeInteger(result.seed)
    || (typeof result.seed === 'string' && !!result.seed.trim());
  if (!validResultSeed || typeof result.seed !== typeof pair.seed || result.seed !== pair.seed) {
    fail('INTEGRATED_OUTCOME_SEED_INVALID', 'seat-swapped result seed must exactly match the pair seed and retain its scalar type');
  }
  if (result.initialStateSha256 !== pair.initialStateSha256
      || result.scenarioSha256 !== pair.scenarioSha256
      || result.simulatorConfigSha256 !== pair.simulatorConfigSha256) {
    fail('INTEGRATED_OUTCOME_PAIR_CONDITION_MISMATCH', 'seat-swapped results must share state, scenario and simulator configuration');
  }
  requireSha256(result.terminalStateSha256, 'pair result ' + index + '.terminalStateSha256');
  return result.winner === 'A' ? 1 : result.winner === 'B' ? 0 : 0.5;
}

function validatePair(pairEntry, cell, rawManifestSha256, globalPairIds, cellPolicyState) {
  if (!isRecord(pairEntry) || !isRecord(pairEntry.pair) || !Array.isArray(pairEntry.results)) {
    fail('INTEGRATED_OUTCOME_PAIR_ENVELOPE_INVALID', 'R273 tournament pair entries must contain pair and results fields');
  }
  const pair = pairEntry.pair;
  const resultRows = pairEntry.results;
  if (!isRecord(pair) || pair.provenance?.kind !== 'engine_self_play'
      || pair.provenance.humanActionLabels !== false
      || pair.provenance.historicalWinnerLabel !== false
      || pair.complete !== true || pair.terminal !== true) {
    fail('INTEGRATED_OUTCOME_PAIR_PROVENANCE_INVALID',
      'only complete Engine self-play paired terminal outcomes without human/historical labels are admissible');
  }
  if (pair.rootProvenanceStatus || !pair.sourceRootIdentitySha256) {
    fail('INTEGRATED_OUTCOME_ROOT_PROVENANCE_UNVERIFIED', 'legacy/unverified root scenarios are not admissible');
  }
  const sourceRootIdentitySha256 = requireSha256(pair.sourceRootIdentitySha256, 'pair.sourceRootIdentitySha256');
  const expectedRoot = cell.finalRootsByIdentity.get(sourceRootIdentitySha256);
  if (!expectedRoot) {
    const knownNonFinal = cell.rootsByIdentity.has(sourceRootIdentitySha256);
    fail(knownNonFinal ? 'INTEGRATED_OUTCOME_NON_FINAL_ROOT' : 'INTEGRATED_OUTCOME_UNKNOWN_ROOT',
      knownNonFinal
        ? 'only untouched final-test source roots may enter this summary'
        : 'pair source root is absent from the bound R557 cell');
  }
  if (pair.rootClusterManifestSha256 !== rawManifestSha256
      || pair.sourceRootReceiptSha256 !== expectedRoot.sourceRootReceiptSha256
      || pair.populationRootReceiptSha256 !== expectedRoot.populationRootReceiptSha256
      || pair.initialStateSha256 !== expectedRoot.initialStateSha256) {
    fail('INTEGRATED_OUTCOME_ROOT_RECEIPT_MISMATCH',
      'pair state/source/population receipts do not match the exact six-cell R557 manifest binding');
  }
  const pairId = requireSha256(pair.pairId, 'pair.pairId');
  if (globalPairIds.has(pairId)) {
    fail('INTEGRATED_OUTCOME_PAIR_DUPLICATE', 'a paired terminal outcome may be counted only once');
  }
  globalPairIds.add(pairId);
  requireSha256(pair.scenarioSha256, 'pair.scenarioSha256');
  requireSha256(pair.simulatorConfigSha256, 'pair.simulatorConfigSha256');
  if (!(Number.isSafeInteger(pair.seed) || (typeof pair.seed === 'string' && pair.seed.trim()))) {
    fail('INTEGRATED_OUTCOME_SEED_INVALID', 'pair seed must be a nonempty string or safe integer');
  }

  const contract = cell.populationContract;
  const expectedPolicyA = {
    id: contract.policyId,
    version: contract.policyVersion,
    configSha256: contract.policyConfigSha256
  };
  const expectedPolicyB = {
    id: contract.opponentPolicyId,
    version: contract.opponentPolicyVersion,
    configSha256: contract.opponentPolicyConfigSha256
  };
  const policyA = policyIdentity(pair.policyA, 'pair.policyA');
  const policyB = policyIdentity(pair.policyB, 'pair.policyB');
  if (!samePolicy(policyA, expectedPolicyA) || !samePolicy(policyB, expectedPolicyB)) {
    fail('INTEGRATED_OUTCOME_POLICY_CELL_MISMATCH',
      'pair policy A/B identities must match the candidate/opponent identities in this R557 population contract');
  }
  if (cellPolicyState.policyA && !samePolicy(policyA, cellPolicyState.policyA)) {
    fail('INTEGRATED_OUTCOME_POLICY_DRIFT', 'policy A identity changed within one population/mode cell');
  }
  if (cellPolicyState.policyB && !samePolicy(policyB, cellPolicyState.policyB)) {
    fail('INTEGRATED_OUTCOME_POLICY_DRIFT', 'policy B identity changed within one population/mode cell');
  }
  cellPolicyState.policyA = policyA;
  cellPolicyState.policyB = policyB;

  if (resultRows.length !== 2) {
    fail('INTEGRATED_OUTCOME_SEAT_PAIR_INCOMPLETE', 'each pair must contain exactly two seat-swapped terminal results');
  }
  const scores = resultRows.map((result, index) =>
    validateResult(result, SEAT_ASSIGNMENTS[index], pair, index));
  return Object.freeze({
    rootClusterId: expectedRoot.clusterId,
    scoreA: scores[0] + scores[1],
    policyAWins: resultRows.filter(result => result.winner === 'A').length,
    policyBWins: resultRows.filter(result => result.winner === 'B').length,
    draws: resultRows.filter(result => result.winner === 'draw').length,
    pairedScoreDifference: scores[0] + scores[1] - 1
  });
}

function summarizeCell(cell, tournament, rawManifestSha256, validatedManifest, globalPairIds, {
  bootstrapReplicates, bootstrapSeed
}) {
  const cellKey = cell.populationId + '::' + cell.matchMode;
  if (!tournament) {
    return Object.freeze({
      populationId: cell.populationId,
      matchMode: cell.matchMode,
      populationContractSha256: cell.populationContractSha256,
      disposition: 'not_run',
      policyA: null,
      policyB: null,
      expectedFinalTestRootCount: cell.expectedFinalRootCount,
      completedRootClusterCount: 0,
      missingFinalTestRootCount: cell.expectedFinalRootCount,
      scheduledPairCount: 0,
      completedPairCount: 0,
      blockedPairCount: 0,
      scheduledTerminalMatchSlots: 0,
      completedTerminalMatchCount: 0,
      policyAWins: 0,
      policyBWins: 0,
      draws: 0,
      policyAScoreRate: null,
      pairedScoreDifference: null,
      rootClusterBootstrap: null
    });
  }
  if (!isRecord(tournament)
      || tournament.metadata?.schema !== TOURNAMENT_SCHEMA
      || tournament.metadata?.provenance?.kind !== 'engine_self_play'
      || tournament.metadata.provenance.humanActionLabels !== false
      || tournament.metadata.provenance.historicalWinnerLabel !== false
      || tournament.metadata.simulatorVersion !== validatedManifest.source.simulatorVersion
      || !Array.isArray(tournament.pairs)
      || !Array.isArray(tournament.blockedMatches)) {
    fail('INTEGRATED_OUTCOME_TOURNAMENT_INVALID',
      'each cell requires a maintained R273 two-policy self-play tournament output with complete provenance');
  }
  const metadataPolicyA = policyIdentity(tournament.metadata.policies?.A, 'tournament.metadata.policies.A');
  const metadataPolicyB = policyIdentity(tournament.metadata.policies?.B, 'tournament.metadata.policies.B');
  const cellPolicyState = { policyA: metadataPolicyA, policyB: metadataPolicyB };
  const contract = cell.populationContract;
  const expectedPolicyA = {
    id: contract.policyId,
    version: contract.policyVersion,
    configSha256: contract.policyConfigSha256
  };
  const expectedPolicyB = {
    id: contract.opponentPolicyId,
    version: contract.opponentPolicyVersion,
    configSha256: contract.opponentPolicyConfigSha256
  };
  if (!samePolicy(metadataPolicyA, expectedPolicyA) || !samePolicy(metadataPolicyB, expectedPolicyB)) {
    fail('INTEGRATED_OUTCOME_TOURNAMENT_POLICY_MISMATCH',
      'tournament policy metadata must match the R557 candidate/opponent identities even when no pair completed');
  }
  const rootSamples = new Map();
  let policyAWins = 0, policyBWins = 0, draws = 0;
  let completedPairCount = 0;

  for (const pairEntry of tournament.pairs) {
    const summary = validatePair(pairEntry, cell, rawManifestSha256, globalPairIds, cellPolicyState);
    if (!samePolicy(metadataPolicyA, cellPolicyState.policyA)
        || !samePolicy(metadataPolicyB, cellPolicyState.policyB)) {
      fail('INTEGRATED_OUTCOME_TOURNAMENT_POLICY_MISMATCH',
        'tournament policy metadata does not match its completed pair outcomes');
    }
    const root = rootSamples.get(summary.rootClusterId) || {
      pairCount: 0,
      pairedScoreDifferenceTotal: 0
    };
    root.pairCount += 1;
    root.pairedScoreDifferenceTotal += summary.pairedScoreDifference;
    rootSamples.set(summary.rootClusterId, root);
    policyAWins += summary.policyAWins;
    policyBWins += summary.policyBWins;
    draws += summary.draws;
    completedPairCount += 1;
  }

  let blockedFinalRootHintCount = 0;
  let unclassifiedBlockedPairCount = 0;
  const knownFinalClusterIds = new Set([...cell.finalRootsByIdentity.values()].map(root => root.clusterId));
  const knownCellClusterIds = new Set([...cell.rootsByIdentity.values()].map(root => root.clusterId));
  for (const blocked of tournament.blockedMatches) {
    if (!isRecord(blocked)) {
      unclassifiedBlockedPairCount += 1;
      continue;
    }
    const hint = typeof blocked.initialStateCluster === 'string' ? blocked.initialStateCluster : null;
    if (hint && knownFinalClusterIds.has(hint)) {
      blockedFinalRootHintCount += 1;
    } else if (hint && knownCellClusterIds.has(hint)) {
      fail('INTEGRATED_OUTCOME_NON_FINAL_BLOCKED_ROOT',
        'blocked tournament entries for this final-test report include a non-final source root');
    } else {
      unclassifiedBlockedPairCount += 1;
    }
  }

  const rootRows = [...rootSamples.entries()].map(([clusterId, root]) => ({
    clusterId,
    pairCount: root.pairCount,
    pairedScoreDifference: root.pairedScoreDifferenceTotal / root.pairCount
  }));
  const expectedFinalClusters = new Set([...cell.finalRootsByIdentity.values()].map(root => root.clusterId));
  const completedFinalClusters = new Set(rootRows.map(root => root.clusterId));
  const missingFinalTestRootCount = [...expectedFinalClusters]
    .filter(clusterId => !completedFinalClusters.has(clusterId)).length;
  const completedRootClusterCount = completedFinalClusters.size;
  const completedTerminalMatchCount = completedPairCount * 2;
  const scheduledPairCount = completedPairCount + tournament.blockedMatches.length;
  const scheduledTerminalMatchSlots = scheduledPairCount * 2;
  const matchCount = completedTerminalMatchCount;
  const totalScore = policyAWins + 0.5 * draws;
  const policyAScoreRate = matchCount ? totalScore / matchCount : null;
  const pairedScoreDifference = rootRows.length
    ? rootRows.reduce((sum, root) => sum + root.pairedScoreDifference, 0) / rootRows.length
    : null;
  const bootstrapReport = rootClusterBootstrap(rootRows, {
    replicates: bootstrapReplicates,
    seedText: bootstrapSeed,
    cellKey
  });
  const rootCoverageComplete = missingFinalTestRootCount === 0
    && rootRows.length === expectedFinalClusters.size
    && rootRows.length > 0;
  const noBlockedOrUnclassified = tournament.blockedMatches.length === 0
    && unclassifiedBlockedPairCount === 0;
  return Object.freeze({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContractSha256: cell.populationContractSha256,
    disposition: rootCoverageComplete && noBlockedOrUnclassified
      ? 'complete_descriptive_only'
      : 'incomplete_descriptive_only',
    policyA: metadataPolicyA,
    policyB: metadataPolicyB,
    expectedFinalTestRootCount: expectedFinalClusters.size,
    completedRootClusterCount,
    missingFinalTestRootCount,
    scheduledPairCount,
    completedPairCount,
    blockedPairCount: tournament.blockedMatches.length,
    blockedFinalRootHintCount,
    unclassifiedBlockedPairCount,
    scheduledTerminalMatchSlots,
    completedTerminalMatchCount,
    policyAWins,
    policyBWins,
    draws,
    policyAScoreRate,
    pairedScoreDifference,
    rootClusterBootstrap: bootstrapReport
  });
}

function summarizeIntegratedOutcomeMatrix({
  rootClusterManifest,
  cellRuns,
  bootstrapReplicates = DEFAULT_BOOTSTRAP_REPLICATES,
  bootstrapSeed = 'plan07-integrated-outcome-root-cluster-bootstrap-v1'
} = {}) {
  integerInRange(bootstrapReplicates, 'bootstrapReplicates', 200, 20000);
  requireText(bootstrapSeed, 'bootstrapSeed');
  if (!isRecord(rootClusterManifest)) {
    fail('INTEGRATED_OUTCOME_ROOT_MANIFEST_MISSING', 'a validated producer-backed R557 v2 root manifest is required');
  }
  if (!Array.isArray(cellRuns)) fail('INTEGRATED_OUTCOME_CELL_RUNS_INVALID', 'cellRuns must be an array');
  const validated = R419.validateCrossPopulationRootClusterManifestV2(rootClusterManifest);
  if (validated.sourceRootReceiptMode !== true) {
    fail('INTEGRATED_OUTCOME_ROOT_RECEIPTS_REQUIRED', 'legacy structural-only root manifests are not admissible');
  }
  const finalClusters = validated.splitManifest.finalTestClusters;
  if (!Array.isArray(finalClusters) || finalClusters.length < 2) {
    fail('INTEGRATED_OUTCOME_FINAL_SPLIT_INVALID', 'the validated root manifest must contain untouched final-test roots');
  }
  const cellRegistry = buildCellRootRegistry(validated, rootClusterManifest);
  const runsByCell = new Map();
  for (const input of cellRuns) {
    if (!isRecord(input)) fail('INTEGRATED_OUTCOME_CELL_RUN_INVALID', 'each cell run must be an object');
    const populationId = requireText(input.populationId, 'cellRun.populationId');
    const matchMode = requireText(input.matchMode, 'cellRun.matchMode');
    const key = populationId + '::' + matchMode;
    if (!cellRegistry.has(key)) fail('INTEGRATED_OUTCOME_CELL_UNKNOWN', 'cell run does not match one of the six manifest cells');
    if (runsByCell.has(key)) fail('INTEGRATED_OUTCOME_CELL_DUPLICATE', 'a population/mode cell may be supplied only once');
    runsByCell.set(key, input.tournament || null);
  }
  const orderedCells = validated.cells.map(cell => cellRegistry.get(cell.populationId + '::' + cell.matchMode));
  const sharedPairIds = new Set();
  const cells = orderedCells.map(cell => summarizeCell(
    cell,
    runsByCell.get(cell.populationId + '::' + cell.matchMode) || null,
    validated.manifestSha256,
    validated,
    sharedPairIds,
    { bootstrapReplicates, bootstrapSeed }
  ));
  const completeCells = cells.filter(cell => cell.disposition === 'complete_descriptive_only').length;
  return Object.freeze({
    schema: SCHEMA,
    evidenceClassification: 'engine_simulator_terminal_outcome',
    sourceDomainAuthenticated: false,
    liveServerParityAuthenticated: false,
    qualificationEligible: false,
    thresholdsApplied: false,
    finalTestAccessAuthorizedByThisReport: false,
    protocolStatus: 'DRAFT_NOT_PREREGISTERED',
    rootClusterManifestSha256: validated.manifestSha256,
    simulatorVersion: validated.source.simulatorVersion,
    splitPartition: 'final_test',
    expectedCellCount: validated.cells.length,
    completeCellCount: completeCells,
    incompleteCellCount: cells.length - completeCells,
    overallDisposition: completeCells === cells.length
      ? 'complete_descriptive_only_not_qualification'
      : 'incomplete_descriptive_only_not_qualification',
    uncertainty: {
      method: 'exploratory_source_root_cluster_bootstrap_percentile',
      confidenceLevel: 0.95,
      replicatesRequested: bootstrapReplicates,
      qualificationGate: false,
      note: 'This interval is a diagnostic only. The Stage D protocol has not approved an integrated-outcome confidence rule.'
    },
    cells: Object.freeze(cells)
  });
}

function renderIntegratedOutcomeMarkdown(report) {
  const lines = [
    '# Stage D integrated match-outcome summary',
    '',
    '**Disposition:** ' + report.overallDisposition,
    '',
    'Evidence class: ' + report.evidenceClassification + '. Source-domain authentication, qualification, thresholds and final-test authorization are false. Protocol status: ' + report.protocolStatus + '.',
    '',
    'The paired difference is policy A minus policy B on the two seat-swapped games for each pair, averaged equally over completed source-root clusters. W/D/L counts use completed terminal matches; no WPR decision-state rows are counted as matches.',
    '',
    '| Population | Mode | Expected final roots | Completed roots | Missing roots | Completed pairs | Blocked pairs | Matches completed | A wins | B wins | Draws | A score rate | A−B paired difference |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|'
  ];
  for (const cell of report.cells) {
    const number = value => value == null ? '—' : Number(value).toFixed(4);
    lines.push([
      cell.populationId, cell.matchMode, cell.expectedFinalTestRootCount,
      cell.completedRootClusterCount, cell.missingFinalTestRootCount,
      cell.completedPairCount, cell.blockedPairCount, cell.completedTerminalMatchCount,
      cell.policyAWins, cell.policyBWins, cell.draws, number(cell.policyAScoreRate),
      number(cell.pairedScoreDifference)
    ].join(' | ').replace(/^/,'| ').replace(/$/,' |'));
  }
  lines.push('', '## Exploratory uncertainty', '',
    'The per-cell source-root-cluster bootstrap intervals are non-gating diagnostics only. The preregistration draft has not approved the integrated-outcome confidence procedure, practical-improvement minimum or non-inferiority margins.', '',
    '| Population | Mode | Method | Completed roots | Replicates | Lower 95% | Upper 95% | Disposition |',
    '|---|---:|---|---:|---:|---:|---:|---|');
  for (const cell of report.cells) {
    const interval = cell.rootClusterBootstrap;
    lines.push([
      cell.populationId, cell.matchMode, interval?.method || '—',
      cell.completedRootClusterCount, interval?.validReplicates ?? 0,
      interval?.lower95 == null ? '—' : Number(interval.lower95).toFixed(4),
      interval?.upper95 == null ? '—' : Number(interval.upper95).toFixed(4),
      interval?.disposition || 'not_run'
    ].join(' | ').replace(/^/,'| ').replace(/$/,' |'));
  }
  lines.push('', '## Limitations', '',
    '- Policy A is the population-contract policy; policy B is its frozen opponent/baseline. These identities are bound to each cell contract and must remain fixed within that cell.',
    '- Each pair must contain exactly two complete terminal games with policy A and policy B in opposite seats on the same state, scenario, seed and simulator configuration.',
    '- The same source-root cluster may contribute multiple no-luck branches/pairs; all are averaged within that root before root-level uncertainty is computed. A branch never increases the independent-root denominator.',
    '- W/D/L counts are completed match-level outcomes. Scheduled terminal-match slots are two per completed or blocked pair; the runner does not preserve partial first-seat results when a second seat fails, so blocked slots are not claimed as observed attempts.',
    '- Only producer-backed R557 v2 receipts and roots in the manifest final-test partition are accepted. Missing cells, roots, blocked pairs, mismatches or invalid outcomes remain incomplete; nothing is silently discarded.',
    '- This report has no acceptance threshold and does not qualify decision policy, WPR, integrated outcomes or a pilot. It does not authorize final-test generation or reading.');
  return lines.join('\n') + '\n';
}

function summarizeIntegratedOutcomeInput(input) {
  if (!isRecord(input)) fail('INTEGRATED_OUTCOME_INPUT_INVALID', 'input JSON must be an object');
  const report = summarizeIntegratedOutcomeMatrix(input);
  return { report, markdown: renderIntegratedOutcomeMarkdown(report) };
}

function parseCliArgs(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (key === '--input-json' || key === '--output-json' || key === '--markdown') {
      if (!argv[index + 1]) fail('INTEGRATED_OUTCOME_CLI_ARGUMENT_MISSING', key + ' requires a path');
      result[key] = argv[++index];
    } else {
      fail('INTEGRATED_OUTCOME_CLI_ARGUMENT_UNKNOWN', 'unknown argument: ' + key);
    }
  }
  if (!result['--input-json'] || !result['--output-json']) {
    fail('INTEGRATED_OUTCOME_CLI_USAGE', 'usage: node plan07_stage_d_integrated_outcomes.js --input-json INPUT --output-json OUTPUT [--markdown REPORT]');
  }
  return result;
}

if (require.main === module) {
  const args = parseCliArgs(process.argv.slice(2));
  const input = JSON.parse(fs.readFileSync(args['--input-json'], 'utf8'));
  const { report, markdown } = summarizeIntegratedOutcomeInput(input);
  fs.writeFileSync(args['--output-json'], JSON.stringify(report, null, 2) + '\n');
  if (args['--markdown']) fs.writeFileSync(args['--markdown'], markdown);
}

module.exports = Object.freeze({
  SCHEMA,
  summarizeIntegratedOutcomeMatrix,
  summarizeIntegratedOutcomeInput,
  renderIntegratedOutcomeMarkdown
});
