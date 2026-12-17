'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const SeedManifest = require('../data/plan07_simulator_root_seed_manifest_r557.json');
const SeedManifestV2 = require('../data/plan07_simulator_root_seed_manifest_r557_v2.json');
const SeedManifestV3 = require('../data/plan07_simulator_root_seed_manifest_r557_v3.json');

// Exercise the actual R419 -> learning pipeline -> R273 -> RootSource load
// order before requiring the maintained counterfactual module directly.
// RootSource must not validate/capture a partially initialized simulator export
// during require(); its first producer API call resolves the completed module.
const R419 = require('../training/wpr/engine_selfplay_wpr_population.js');
const RootSource = require('../training/pipeline/engine_simulator_root_source.js');
const SelfPlay = require('../training/pipeline/engine_selfplay_runner.js');
const loadedSeedManifest = RootSource.getSeedManifest();
const Counterfactual = require('../src/strategy/strategic_counterfactual_runner.js');
assert.equal(loadedSeedManifest.simulatorVersion, Counterfactual.SIMULATION_VERSION,
  'the lazily resolved maintained simulator version must exactly match the pinned seed manifest');
assert.deepEqual(loadedSeedManifest, SeedManifest,
  'the lazy producer gate must return the frozen checked-in seed manifest');
const importOrderRoot = RootSource.generateSourceRoot(loadedSeedManifest.seeds[0].seedId);

assert.equal(importOrderRoot.sourceRootReceipt.identity.simulatorVersion, Counterfactual.SIMULATION_VERSION);

// R557.4 no longer exposes the 56-row manifest through generic public APIs.
// Only split inventory APIs issue source-authenticated generation capabilities.
const versionV4 = RootSource.ROOT_GENERATOR_VERSION_V4;
const trainingInventoryV4 = RootSource.getTrainingSeedInventory(versionV4);
assert.equal(trainingInventoryV4.splitPartitionScope, 'training');
assert.equal(trainingInventoryV4.seeds.length, 20);
assert.ok(trainingInventoryV4.seeds.every(row => row.splitPartition === 'training'));
assert.throws(() => RootSource.getSeedManifest(versionV4),
  error => error.code === 'R557_V4_FULL_MANIFEST_ACCESS_DISABLED');
assert.throws(() => RootSource.validatePinnedSeedManifest({
  schema: RootSource.getReceiptSchemas(versionV4).manifest
}, versionV4), error => error.code === 'R557_V4_FULL_MANIFEST_ACCESS_DISABLED');
assert.throws(() => RootSource.generateSourceRoot('unissued-r557-v4-seed', {
  rootGeneratorVersion: versionV4
}), error => error.code === 'R557_V4_SEED_GENERATION_CAPABILITY_REQUIRED');
assert.throws(() => RootSource.generateSourceRoot(trainingInventoryV4.seeds[0].seedId, {
  rootGeneratorVersion: versionV4,
  seedInventory: { ...trainingInventoryV4 }
}), error => error.code === 'R557_V4_SEED_GENERATION_CAPABILITY_REQUIRED');
assert.throws(() => RootSource.generatePopulationRoot({
  seedId: 'unissued-r557-v4-seed',
  populationContract: {},
  rootGeneratorVersion: versionV4
}), error => error.code === 'R557_V4_SEED_GENERATION_CAPABILITY_REQUIRED');
assert.throws(() => RootSource.buildRootClusterManifest({
  populationContracts: [],
  rootGeneratorVersion: versionV4
}), error => error.code === 'R557_V4_AGGREGATE_ROOT_BUILDER_DISABLED');
assert.throws(() => RootSource.verifyPopulationScenario({
  rootGeneratorVersion: versionV4,
  splitPartition: 'training',
  sourceRootReceipt: { identity: { rootGeneratorVersion: versionV4, seedId: 'opaque' } },
  populationRootReceipt: {},
  populationContract: {}
}, { initialState: [] }), error => error.code === 'R557_V4_SEED_GENERATION_CAPABILITY_REQUIRED');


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
  const contract = {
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
  };
  return R419.validatePopulationDomain(contract);
}

function sealLegacyStructuralManifest(manifest) {
  const legacyCells = manifest.cells.map(cell => ({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContractSha256: cell.populationContractSha256,
    roots: cell.roots.map(root => ({
      sourceRootIdentitySha256: root.sourceRootIdentitySha256,
      clusterId: root.clusterId,
      initialStateSha256: root.initialStateSha256
    }))
  }));
  const sourceRootRegistry = legacyCells[0].roots.map(root => ({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    clusterId: root.clusterId
  })).sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  const source = {
    simulatorVersion: manifest.source.simulatorVersion,
    rootGeneratorId: manifest.source.rootGeneratorId,
    rootGeneratorVersion: manifest.source.rootGeneratorVersion,
    seedManifestSha256: manifest.source.seedManifestSha256,
    sourceRootRegistrySha256: digest(sourceRootRegistry)
  };
  const core = {
    schema: manifest.schema,
    source,
    populationMatrixSha256: manifest.populationMatrixSha256,
    cells: legacyCells,
    splitManifest: manifest.splitManifest
  };
  return { ...core, sha256: digest(core) };
}

function expectCode(fn, code) {
  assert.throws(fn, error => error && error.code === code, 'expected failure code ' + code);
}

function resealProducerManifest(manifest, sourceRootIdentitySha256, {
  mutateIdentity = null, mutatePopulationReceipt = null, targetCellKey = null
} = {}) {
  const copy = structuredClone(manifest);
  let updatedCluster = false;
  for (const cell of copy.cells) {
    const cellKey = cell.populationId + '::' + cell.matchMode;
    const root = cell.roots.find(row => row.sourceRootIdentitySha256 === sourceRootIdentitySha256);
    assert.ok(root, 'chosen shared source root must occur in all six cells');
    const identity = structuredClone(root.sourceRootReceipt.identity);
    if (mutateIdentity) mutateIdentity(identity);
    const nextIdentity = digest(identity);
    const clusterId = digest({ schema: 'veyra.plan07.simulator_root_cluster.r557.v1',
      sourceRootIdentitySha256: nextIdentity });
    const sourceCore = { schema: root.sourceRootReceipt.schema, identity,
      sourceRootIdentitySha256: nextIdentity, clusterId };
    const sourceRootReceipt = { ...sourceCore, sha256: digest(sourceCore) };
    const populationRootReceipt = structuredClone(root.populationRootReceipt);
    populationRootReceipt.sourceRootIdentitySha256 = nextIdentity;
    populationRootReceipt.sourceRootReceiptSha256 = sourceRootReceipt.sha256;
    populationRootReceipt.clusterId = clusterId;
    populationRootReceipt.seedId = identity.seedId;
    populationRootReceipt.seed = identity.seed;
    populationRootReceipt.splitPartition = identity.splitPartition;
    if (mutatePopulationReceipt && (!targetCellKey || cellKey === targetCellKey)) {
      mutatePopulationReceipt(populationRootReceipt, cell);
    }
    const { sha256: ignoredPopulationSha, ...populationCore } = populationRootReceipt;
    populationRootReceipt.sha256 = digest(populationCore);
    Object.assign(root, {
      sourceRootIdentitySha256: nextIdentity, clusterId, sourceRootReceipt,
      sourceRootReceiptSha256: sourceRootReceipt.sha256, populationRootReceipt,
      populationRootReceiptSha256: populationRootReceipt.sha256
    });
    updatedCluster = true;
  }
  assert.equal(updatedCluster, true);
  const firstCellRoots = copy.cells[0].roots;
  const splitCore = { trainingClusters: [], modelSelectionClusters: [],
    calibrationClusters: [], finalTestClusters: [] };
  for (const root of firstCellRoots) {
    const partition = root.sourceRootReceipt.identity.splitPartition;
    const key = partition === 'training' ? 'trainingClusters'
      : partition === 'model_selection' ? 'modelSelectionClusters'
        : partition === 'calibration' ? 'calibrationClusters' : 'finalTestClusters';
    splitCore[key].push(root.clusterId);
  }
  Object.values(splitCore).forEach(values => values.sort());
  copy.splitManifest = { ...splitCore, sha256: digest(splitCore) };
  const sourceRegistry = firstCellRoots.map(root => ({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256, clusterId: root.clusterId,
    sourceRootReceiptSha256: root.sourceRootReceiptSha256
  })).sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  copy.source.sourceRootRegistrySha256 = digest(sourceRegistry);
  const { sha256: ignoredManifestSha, ...manifestCore } = copy;
  copy.sha256 = digest(manifestCore);
  return copy;
}

function assertStrictEvidenceRejectsManifest(manifest, contract, rows, code) {
  expectCode(() => R419.validateWprCellEvidenceV2({
    populationId: contract.contract.populationId, matchMode: contract.contract.matchMode,
    rows: rows.map(row => ({ ...row, p: Number.isFinite(row.p) ? row.p : 0.5 })),
    splitManifest: manifest.splitManifest, rootClusterManifest: manifest,
    artifactHashes: { populationContract: contract.sha256 }
  }), code);
}

function makeWprRollout(scenario, contract) {
  const initialState = structuredClone(scenario.initialState);
  const initialStateSha256 = digest(initialState);
  const initialActor = initialState.find(unit => String(unit.id) === String(scenario.initialActorId));
  const policy = {
    id: contract.policyId,
    version: contract.policyVersion,
    configSha256: contract.policyConfigSha256
  };
  const match = {
    row: {
      complete: true,
      terminal: true,
      initialStateHash: initialStateSha256,
      finalStateHash: digest({ scenarioId: scenario.scenarioId, final: true }),
      winnerSide: initialActor.side,
      simulatorVersion: Counterfactual.SIMULATION_VERSION
    },
    trace: { decisionObservations: [] }
  };
  const rows = SelfPlay.buildRollouts({
    policy,
    policySeat: initialActor.side,
    match,
    initialState,
    scenario,
    pairId: 'r557-source-receipt-fixture',
    rolloutFeatureProvider: () => ({ rootFixture: 1 }),
    rolloutFeatureProviderIdentity: {
      id: 'r557-root-fixture-features',
      version: 'fixture-v1',
      configSha256: 'a'.repeat(64),
      sourceSha256: 'b'.repeat(64)
    },
    rolloutFeatureProviderIdentitySha256: SelfPlay.sha256({
      schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
      id: 'r557-root-fixture-features',
      version: 'fixture-v1',
      configSha256: 'a'.repeat(64),
      sourceSha256: 'b'.repeat(64)
    })
  });
  assert.equal(rows.length, 1);
  const row = rows[0];
  return {
    ...row,
    initialStateSha256: row.initialStateSha256,
    simulatorVersion: row.simulatorVersion,
    cluster: row.initialStateCluster,
    classId: initialState[0].class,
    rawP: 0.5,
    p: Number.isFinite(row.p) ? row.p : 0.5,
    y: 1
  };
}

function main() {
  const contracts = POPULATIONS.flatMap(populationId => MODES.map(matchMode =>
    contractFor(populationId, matchMode)));
  assert.equal(contracts.length, 6);

  const bundle = R419.generateSourceBackedRootMatrixR557({ populationContracts: contracts });
  assert.equal(bundle.summary.sourceRootCount, 32);
  assert.equal(bundle.summary.populationCellCount, 6);
  assert.equal(bundle.summary.populationScenarioCount, 192);
  assert.deepEqual(bundle.summary.rootsPerSplit, {
    training: 8, modelSelection: 8, calibration: 8, finalTest: 8
  });
  assert.equal(bundle.summary.sourceDomain, 'engine_simulator');
  assert.equal(bundle.summary.sourceDomainAuthenticated, false);
  assert.equal(bundle.summary.qualificationEligible, false);
  assert.equal(bundle.summary.productionSubmissionQualified, false);
  const rootScenarioForBranching = bundle.cellScenarios['engine_vs_defense_ai::5v5'][0];
  const pairedBranches = RootSource.createDeterministicNoLuckBranchesR557(rootScenarioForBranching, 2);
  assert.equal(pairedBranches.length, 2);
  assert.notEqual(pairedBranches[0].scenarioId, pairedBranches[1].scenarioId);
  assert.notEqual(pairedBranches[0].randomSeed, pairedBranches[1].randomSeed);
  for (const [index, branchScenario] of pairedBranches.entries()) {
    assert.deepEqual(branchScenario.initialState, rootScenarioForBranching.initialState,
      'branch derivation must preserve the exact generated root state');
    assert.equal(branchScenario.rootGenerationSeed, rootScenarioForBranching.rootGenerationSeed,
      'branch ID must not replace the pinned root-generation seed');
    assert.deepEqual(branchScenario.sourceRootReceipt, rootScenarioForBranching.sourceRootReceipt);
    assert.deepEqual(branchScenario.populationRootReceipt, rootScenarioForBranching.populationRootReceipt);
    assert.equal(branchScenario.initialStateCluster, rootScenarioForBranching.initialStateCluster);
    assert.equal(branchScenario.splitPartition, rootScenarioForBranching.splitPartition);
    assert.equal(branchScenario.scenarioBranch.branchIndex, index + 1);
    assert.equal(branchScenario.scenarioBranch.branchId, branchScenario.randomSeed);
    const branchVerification = RootSource.verifyPopulationScenario(branchScenario);
    const rootVerification = RootSource.verifyPopulationScenario(rootScenarioForBranching);
    assert.notDeepEqual(branchVerification.branchIdentity, rootVerification.branchIdentity,
      'the verifier keeps deterministic branch identity separate from the immutable root receipt');
    assert.deepEqual(RootSource.getWprRootReceiptBindings(branchScenario),
      RootSource.getWprRootReceiptBindings(rootScenarioForBranching),
      'receipt bindings exclude branch orchestration identity and preserve only immutable root/population provenance');
    assert.equal(Object.hasOwn(RootSource.getWprRootReceiptBindings(branchScenario), 'branchIdentity'), false);
    Counterfactual.validateScenario(branchScenario, index);
  }
  assert.throws(() => RootSource.createDeterministicNoLuckBranchesR557(rootScenarioForBranching, 1),
    error => error.code === 'R557_SCENARIO_BRANCH_COUNT_INVALID');
  assert.throws(() => RootSource.createDeterministicNoLuckBranchesR557(rootScenarioForBranching, 100),
    error => error.code === 'R557_SCENARIO_BRANCH_COUNT_INVALID');
  assert.throws(() => RootSource.createDeterministicNoLuckBranchesR557(pairedBranches[0], 2),
    error => error.code === 'R557_SCENARIO_BRANCH_SOURCE_INVALID');

  const forgedBranchIdentity = structuredClone(pairedBranches[0]);
  forgedBranchIdentity.scenarioBranch.branchId += 1;
  assert.throws(() => RootSource.verifyPopulationScenario(forgedBranchIdentity),
    error => error.code === 'R557_SCENARIO_BRANCH_INVALID');
  const forgedBranchSeed = structuredClone(pairedBranches[0]);
  forgedBranchSeed.randomSeed += 1;
  assert.throws(() => RootSource.getWprRootReceiptBindings(forgedBranchSeed),
    error => error.code === 'R557_SCENARIO_BRANCH_INVALID');
  const forgedRootGenerationSeed = structuredClone(pairedBranches[0]);
  forgedRootGenerationSeed.rootGenerationSeed += 1;
  assert.throws(() => RootSource.verifyPopulationScenario(forgedRootGenerationSeed),
    error => error.code === 'R557_POPULATION_ROOT_RECEIPT_MISMATCH');
  const forgedBranchSplit = structuredClone(pairedBranches[0]);
  forgedBranchSplit.splitPartition = 'final_test';
  assert.throws(() => RootSource.verifyPopulationScenario(forgedBranchSplit),
    error => error.code === 'R557_POPULATION_ROOT_RECEIPT_MISMATCH');

  // Exercise the maintained R273 action-oracle admission with the two R557
  // branches on one immutable root. Only the simulator comparison boundary is
  // doubled; R273 grouping, receipt validation, candidate projection and output
  // construction remain the production implementation.
  const pairedOracleFixture = (() => {
    const fixtureActions = [
      { actionId: 'r557-branch-oracle-slash', skill: { name: 'Slash' } },
      { actionId: 'r557-branch-oracle-guard', skill: { name: 'Guard' } }
    ];
    const fixtureCandidates = [
      { handle: 'candidate:0', skill: 'Slash', kind: 'skill' },
      { handle: 'candidate:1', skill: 'Guard', kind: 'skill' }
    ];
    const fixtureCoverage = {
      actionSetCompleteness: 'complete',
      unresolvedAvailabilityGateCount: 0,
      unresolvedSkills: [],
      unresolvedNativeActions: [],
      partiallyRestrictedSkills: []
    };
    const observedReceiptBindings = [];
    const fixtureCounterfactual = {
      SIMULATION_VERSION: Counterfactual.SIMULATION_VERSION,
      hashJson: value => digest(value),
      buildActorObservableSelectorInput({ roster, actorId, legalActions, perspectiveSide }) {
        assert.ok(Array.isArray(roster) && roster.some(unit => String(unit.id) === String(actorId)));
        assert.equal(perspectiveSide, 'ally');
        assert.equal(legalActions.length, fixtureActions.length);
        return {
          schema: 'r266_actor_observable_selector_input_v1',
          observation: {
            schema: 'veyra_decision_observation_v1',
            perspective: { actorRef: 'self:1' },
            units: [{ ref: 'self:1', side: 'self', public: { alive: true, hp: 100, maxHP: 100, shield: 0 } }]
          },
          candidates: structuredClone(fixtureCandidates)
        };
      },
      runCounterfactualActionComparison({ scenarios, actorObservablePolicyId,
        actorObservablePolicyVersion, actorObservablePolicyConfigHash }) {
        const bindings = scenarios.map(scenario =>
          RootSource.getWprRootReceiptBindings(scenario, scenario.initialState));
        assert.ok(bindings.every(Boolean), 'every R557 branch must pass real source/population receipt validation');
        for (const binding of bindings.slice(1)) {
          assert.deepEqual(binding, bindings[0], 'paired branches retain identical immutable receipt bindings');
        }
        observedReceiptBindings.push(...bindings);
        const firstStateHash = digest(scenarios[0].initialState);
        const traces = [];
        const rows = [];
        const decisions = scenarios.map(scenario => {
          const rankedActions = [
            { actionKey: 'r557-branch-oracle-slash', candidateIndex: 0 },
            { actionKey: 'r557-branch-oracle-guard', candidateIndex: 1 }
          ].map(candidate => {
            const winnerSide = candidate.candidateIndex === 0 ? 'ally' : 'enemy';
            const finalState = [
              { id: 'fixture-ally', side: 'ally', alive: winnerSide === 'ally', hp: winnerSide === 'ally' ? 1 : 0 },
              { id: 'fixture-enemy', side: 'enemy', alive: winnerSide === 'enemy', hp: winnerSide === 'enemy' ? 1 : 0 }
            ];
            const finalStateHash = digest(finalState);
            const branchId = 'r557:' + scenario.scenarioId + ':' + candidate.actionKey;
            const traceIndex = traces.length;
            traces.push({
              branchId,
              finalState: structuredClone(finalState),
              events: [{
                eventId: branchId + ':terminal',
                type: 'terminal',
                winnerSide,
                draw: false,
                outcomeKnown: true,
                finalStateHash
              }]
            });
            rows.push({
              branchId,
              terminalEventId: branchId + ':terminal',
              finalStateHash
            });
            return {
              ...candidate,
              branchId,
              terminalEventId: branchId + ':terminal',
              traceIndex,
              finalStateHash,
              terminalReason: 'elimination',
              winnerSide,
              draw: false,
              outcomeKnown: true,
              branchTraceComplete: true,
              terminalUtility: winnerSide === 'ally' ? 1 : 0
            };
          });
          return {
            scenarioId: String(scenario.scenarioId),
            actorId: String(scenario.initialActorId),
            initialStateHash: firstStateHash,
            rootDecisionState: structuredClone(scenario.initialState),
            rootLegalActions: structuredClone(fixtureActions),
            rootActionSet: {
              legalActionCount: fixtureActions.length,
              completeUnderProviderContract: true,
              coverage: structuredClone(fixtureCoverage)
            },
            rankedActions
          };
        });
        return {
          metadata: {
            continuationPolicy: {
              id: actorObservablePolicyId,
              version: actorObservablePolicyVersion,
              configSha256: actorObservablePolicyConfigHash
            },
            simulationVersion: Counterfactual.SIMULATION_VERSION,
            terminalUtilityEvaluator: {
              id: 'r173-terminal-predicate-winner-map',
              version: '1',
              method: 'synthetic primary terminal tuple fixture'
            }
          },
          decisions,
          traces,
          // Deliberately return full branch receipts in a different order from
          // the trace array. The consumer must join by unique branch identity,
          // never assume two independent provider arrays share positional order.
          rows: rows.slice().reverse()
        };
      }
    };
    const runnerPath = require.resolve('../training/pipeline/engine_selfplay_runner.js');
    const cachedRunner = require.cache[runnerPath];
    const originalLoader = global.__require;
    let fixtureRunner;
    const invoke = scenarios => fixtureRunner.generateActionValueRows({
      scenarios,
      legalActionsProvider: () => [],
      legalActionProviderId: 'r557-paired-branch-legal-provider',
      legalActionProviderConfigHash: digest('r557-paired-branch-legal-provider'),
      opponentPolicy: () => 'candidate:0',
      opponentPolicyId: 'r557-paired-branch-opponent',
      opponentPolicyVersion: 'v1',
      opponentPolicyConfigHash: digest('r557-paired-branch-opponent-v1'),
      continuationPolicy: 'actor_observable_policy',
      actorObservablePolicy: () => 'candidate:0',
      actorObservablePolicyId: 'r557-paired-branch-continuation',
      actorObservablePolicyVersion: 'v1',
      actorObservablePolicyConfigHash: digest('r557-paired-branch-continuation-v1'),
      actionFeatureProvider: (_observation, candidate) => ({
        candidateOrdinal: candidate.handle === 'candidate:1' ? 1 : 0
      })
    });
    try {
      delete require.cache[runnerPath];
      global.__require = moduleId => moduleId === 'src/strategy/strategic_counterfactual_runner.js'
        ? fixtureCounterfactual : originalLoader(moduleId);
      fixtureRunner = require(runnerPath);
      const accepted = invoke(pairedBranches);
      assert.deepEqual(accepted.blocked, []);
      assert.equal(accepted.rows.length, 1);
      const row = accepted.rows[0];
      assert.equal(row.candidateSetComplete, true);
      assert.equal(row.globalOptimalActionLabelEligible, true);
      assert.equal(row.initialStateCluster, rootScenarioForBranching.initialStateCluster);
      assert.equal(row.sourceInitialStateSha256, digest(rootScenarioForBranching.initialState));
      assert.deepEqual(row.sourceScenarioProvenance.map(item => item.scenarioId),
        pairedBranches.map(scenario => scenario.scenarioId));
      assert.deepEqual(row.actions.map(action => action.actionId), fixtureActions.map(action => action.actionId));
      assert.ok(row.actions.every(action => action.pairedScenarioCount === 2
        && action.scenarioUtilities.length === 2
        && action.scenarioUtilities.map(value => value.scenarioId).sort()
          .join('|') === pairedBranches.map(scenario => scenario.scenarioId).sort().join('|')),
      'each complete legal action must carry both paired branch utilities');
      assert.deepEqual(observedReceiptBindings[0], observedReceiptBindings[1]);
      assert.equal(row.scenarioPairing.kind, 'deterministic_no_luck_branch_identity_only');
      assert.equal(row.scenarioPairing.independentStochasticReplications, false);

      // A caller cannot claim three complete branches while providing only two.
      // R557's per-scenario identity remains valid, but R273 rejects the incomplete
      // grouped branch set before asking the action oracle to evaluate it.
      const forgedBranchCount = pairedBranches.map(scenario => ({
        ...scenario,
        scenarioBranch: { ...scenario.scenarioBranch, branchCount: 3 }
      }));
      const rejected = invoke(forgedBranchCount);
      assert.equal(rejected.rows.length, 0);
      assert.equal(rejected.blocked.length, 1);
      assert.equal(rejected.blocked[0].code, 'SELFPLAY_R557_BRANCH_GROUP_INCOMPLETE');
      assert.equal(observedReceiptBindings.length, 2,
        'the incomplete count is rejected before any simulator action comparison runs');
    } finally {
      global.__require = originalLoader;
      delete require.cache[runnerPath];
      if (cachedRunner) require.cache[runnerPath] = cachedRunner;
    }
  })();

  // These are branch identities only: R273's deterministic no-luck channels do
  // not turn them into independent stochastic replications.
  assert.equal(pairedBranches[0].scenarioBranch.protocol, 'deterministic_no_luck_branch_identity_only_v1');

  // Exercise the real R273 action-oracle entry point using two R557-derived
  // no-luck branch identities over one immutable generated root.
  {
    const actorId = String(rootScenarioForBranching.initialActorId);
    const fixtureLegalActions = [
      { actionId: 'r557-paired-action-a', actorId, skill: { name: 'Slash' } },
      { actionId: 'r557-paired-action-b', actorId, skill: { name: 'Judgment Bash' } }
    ];
    const fixtureCoverage = {
      actionSetCompleteness: 'complete',
      unresolvedAvailabilityGateCount: 0,
      unresolvedSkills: [],
      unresolvedNativeActions: [],
      partiallyRestrictedSkills: []
    };
    const fixtureSelectorInput = {
      observation: { actor: { id: actorId }, perspective: 'self' },
      candidates: [
        { handle: 'candidate:0', actionId: fixtureLegalActions[0].actionId },
        { handle: 'candidate:1', actionId: fixtureLegalActions[1].actionId }
      ]
    };
    const fixtureCounterfactual = {
      SIMULATION_VERSION: Counterfactual.SIMULATION_VERSION,
      hashJson: value => Learning.digest(value),
      buildActorObservableSelectorInput({ roster, actorId: suppliedActorId, legalActions }) {
        assert.equal(String(suppliedActorId), actorId);
        assert.equal(legalActions.length, fixtureLegalActions.length);
        return structuredClone(fixtureSelectorInput);
      },
      runCounterfactualActionComparison({ scenarios, actorObservablePolicyId,
        actorObservablePolicyVersion, actorObservablePolicyConfigHash }) {
        assert.equal(scenarios.length, 2);
        assert.equal(new Set(scenarios.map(scenario => scenario.scenarioId)).size, 2);
        assert.equal(new Set(scenarios.map(scenario => scenario.randomSeed)).size, 2);
        for (const scenario of scenarios) {
          assert.deepEqual(scenario.initialState, rootScenarioForBranching.initialState);
          assert.deepEqual(scenario.sourceRootReceipt, rootScenarioForBranching.sourceRootReceipt);
          assert.deepEqual(scenario.populationRootReceipt, rootScenarioForBranching.populationRootReceipt);
          assert.equal(scenario.rootGenerationSeed, rootScenarioForBranching.rootGenerationSeed);
          assert.equal(scenario.initialStateCluster, rootScenarioForBranching.initialStateCluster);
          assert.equal(scenario.splitPartition, rootScenarioForBranching.splitPartition);
        }
        const traces = [];
        const rows = [];
        const decisions = scenarios.map(scenario => {
          const rankedActions = fixtureLegalActions.map((action, candidateIndex) => {
            const winnerSide = candidateIndex === 0 ? 'ally' : 'enemy';
            const finalState = [
              { id: 'fixture-ally', side: 'ally', alive: winnerSide === 'ally', hp: winnerSide === 'ally' ? 1 : 0 },
              { id: 'fixture-enemy', side: 'enemy', alive: winnerSide === 'enemy', hp: winnerSide === 'enemy' ? 1 : 0 }
            ];
            const finalStateHash = Learning.digest(finalState);
            const branchId = 'r557-real-oracle:' + scenario.scenarioId + ':' + action.actionId;
            const traceIndex = traces.length;
            traces.push({
              branchId,
              finalState: structuredClone(finalState),
              events: [{
                eventId: branchId + ':terminal',
                type: 'terminal',
                winnerSide,
                draw: false,
                outcomeKnown: true,
                finalStateHash
              }]
            });
            rows.push({
              branchId,
              terminalEventId: branchId + ':terminal',
              finalStateHash
            });
            return {
              actionKey: action.actionId,
              candidateIndex,
              branchId,
              terminalEventId: branchId + ':terminal',
              traceIndex,
              finalStateHash,
              terminalReason: 'elimination',
              winnerSide,
              draw: false,
              outcomeKnown: true,
              branchTraceComplete: true,
              terminalUtility: winnerSide === 'ally' ? 1 : 0
            };
          });
          return {
            scenarioId: String(scenario.scenarioId),
            actorId,
            initialStateHash: 'r557-paired-prepared-root',
            rootDecisionState: structuredClone(rootScenarioForBranching.initialState),
            rootLegalActions: structuredClone(fixtureLegalActions),
            rootActionSet: {
              legalActionCount: fixtureLegalActions.length,
              completeUnderProviderContract: true,
              coverage: structuredClone(fixtureCoverage)
            },
            rankedActions
          };
        });
        return {
          metadata: {
            continuationPolicy: {
              id: actorObservablePolicyId,
              version: actorObservablePolicyVersion,
              configSha256: actorObservablePolicyConfigHash
            },
            simulationVersion: Counterfactual.SIMULATION_VERSION,
            terminalUtilityEvaluator: {
              id: 'r173-terminal-predicate-winner-map',
              version: '1',
              method: 'synthetic primary terminal tuple fixture'
            }
          },
          decisions,
          traces,
          rows
        };
      }
    };
    const runnerPath = require.resolve('../training/pipeline/engine_selfplay_runner.js');
    const cachedRunner = require.cache[runnerPath];
    const originalLoader = global.__require;
    let fixtureRunner;
    let generated;
    try {
      delete require.cache[runnerPath];
      global.__require = moduleId => moduleId === 'src/strategy/strategic_counterfactual_runner.js'
        ? fixtureCounterfactual : originalLoader(moduleId);
      fixtureRunner = require(runnerPath);
      generated = fixtureRunner.generateActionValueRows({
        scenarios: pairedBranches,
        legalActionsProvider: () => [],
        legalActionProviderId: 'r557-paired-fixture-legal-provider',
        legalActionProviderConfigHash: digest('r557-paired-fixture-legal-provider'),
        opponentPolicy: () => 'candidate:0',
        opponentPolicyId: 'r557-paired-fixture-opponent',
        opponentPolicyVersion: 'v1',
        opponentPolicyConfigHash: digest('r557-paired-fixture-opponent'),
        continuationPolicy: 'actor_observable_policy',
        actorObservablePolicy: () => 'candidate:0',
        actorObservablePolicyId: 'r557-paired-fixture-continuation',
        actorObservablePolicyVersion: 'v1',
        actorObservablePolicyConfigHash: digest('r557-paired-fixture-continuation'),
        actionFeatureProvider: (_observation, candidate) => ({
          candidateIndex: candidate.handle === 'candidate:1' ? 1 : 0
        })
      });
    } finally {
      global.__require = originalLoader;
      delete require.cache[runnerPath];
      if (cachedRunner) require.cache[runnerPath] = cachedRunner;
    }
    assert.deepEqual(generated.blocked, []);
    assert.equal(generated.rows.length, 1);
    const row = generated.rows[0];
    assert.equal(row.candidateSetComplete, true);
    assert.equal(row.globalOptimalActionLabelEligible, true);
    assert.deepEqual(row.scenarioPairing, {
      kind: 'deterministic_no_luck_branch_identity_only',
      protocol: 'deterministic_no_luck_branch_identity_only_v1',
      branchCount: 2,
      independentStochasticReplications: false,
      rootSeed: rootScenarioForBranching.rootGenerationSeed
    });
    assert.deepEqual(row.actions.map(action => action.actionId),
      fixtureLegalActions.map(action => action.actionId));
    for (const action of row.actions) {
      assert.equal(action.pairedScenarioCount, 2);
      assert.equal(action.scenarioUtilities.length, 2);
      assert.deepEqual(action.scenarioUtilities.map(item => item.scenarioId),
        pairedBranches.map(scenario => scenario.scenarioId));
    }
    assert.equal(row.sourceScenarioProvenance.length, 2);
    const expectedReceiptBindings = RootSource.getWprRootReceiptBindings(rootScenarioForBranching);
    for (const provenance of row.sourceScenarioProvenance) {
      assert.deepEqual(provenance.rootReceiptBindings, expectedReceiptBindings);
      assert.equal(provenance.rootReceiptBindings.sourceRootReceiptSha256,
        rootScenarioForBranching.sourceRootReceiptSha256);
      assert.equal(provenance.rootReceiptBindings.populationRootReceiptSha256,
        rootScenarioForBranching.populationRootReceiptSha256);
    }
    assert.equal(row.sourceScenarioProvenance[0].rootReceiptBindings.sourceRootReceiptSha256,
      row.sourceScenarioProvenance[1].rootReceiptBindings.sourceRootReceiptSha256);
    assert.equal(row.sourceScenarioProvenance[0].rootReceiptBindings.populationRootReceiptSha256,
      row.sourceScenarioProvenance[1].rootReceiptBindings.populationRootReceiptSha256);

    // Individual branch receipts do not prove that every sibling was supplied.
    // R273's grouped admission gate must reject a resealed count that exceeds
    // the actual branch set before invoking the counterfactual consumer.
    const incompleteBranches = pairedBranches.map(scenario => ({
      ...structuredClone(scenario),
      scenarioBranch: { ...scenario.scenarioBranch, branchCount: 3 }
    }));
    const incomplete = fixtureRunner.generateActionValueRows({
      scenarios: incompleteBranches,
      legalActionsProvider: () => [],
      legalActionProviderId: 'r557-paired-fixture-legal-provider',
      legalActionProviderConfigHash: digest('r557-paired-fixture-legal-provider'),
      opponentPolicy: () => 'candidate:0',
      opponentPolicyId: 'r557-paired-fixture-opponent',
      opponentPolicyVersion: 'v1',
      opponentPolicyConfigHash: digest('r557-paired-fixture-opponent'),
      continuationPolicy: 'actor_observable_policy',
      actorObservablePolicy: () => 'candidate:0',
      actorObservablePolicyId: 'r557-paired-fixture-continuation',
      actorObservablePolicyVersion: 'v1',
      actorObservablePolicyConfigHash: digest('r557-paired-fixture-continuation'),
      actionFeatureProvider: (_observation, candidate) => ({
        candidateIndex: candidate.handle === 'candidate:1' ? 1 : 0
      })
    });
    assert.deepEqual(incomplete.rows, []);
    assert.equal(incomplete.blocked.length, 1);
    assert.equal(incomplete.blocked[0].code, 'SELFPLAY_R557_BRANCH_GROUP_INCOMPLETE');
  }

  assert.equal(bundle.rootClusterManifest.cells.length, 6);
  const expectedStableRootRegistry = bundle.rootClusterManifest.cells[0].roots.map(root => ({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    clusterId: root.clusterId
  })).sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  assert.equal(bundle.validatedRootClusterManifest.sourceRootRegistrySha256,
    digest(expectedStableRootRegistry),
    'the validated stable root-to-cluster registry digest remains available');
  assert.equal(bundle.validatedRootClusterManifest.sourceRootReceiptRegistrySha256,
    bundle.sourceRootReceiptRegistrySha256,
    'the separately validated complete-receipt registry digest is preserved');

  const seedIds = new Set(bundle.sourceRootReceipts.map(receipt => receipt.identity.seedId));
  assert.equal(seedIds.size, 32);
  const seedSha = RootSource.getSeedManifestSha256();
  assert.equal(bundle.seedManifestSha256, seedSha);
  assert.equal(bundle.rootClusterManifest.source.seedManifestSha256, seedSha);

  const oneSeedId = RootSource.getSeedManifest().seeds[0].seedId;
  const firstRoot = RootSource.generateSourceRoot(oneSeedId);
  const repeatedRoot = RootSource.generateSourceRoot(oneSeedId);
  assert.equal(digest(firstRoot.initialState), digest(repeatedRoot.initialState));
  assert.deepEqual(firstRoot.sourceRootReceipt, repeatedRoot.sourceRootReceipt);
  const distinctRoot = RootSource.generateSourceRoot(RootSource.getSeedManifest().seeds[1].seedId);
  assert.notEqual(digest(firstRoot.initialState), digest(distinctRoot.initialState),
    'distinct frozen seed entries must change the generated source-root inputs');
  assert.notEqual(firstRoot.sourceRootIdentitySha256, distinctRoot.sourceRootIdentitySha256);
  assert.equal(firstRoot.initialState.length, 10);
  for (const [index, combatant] of firstRoot.initialState.entries()) {
    assert.equal(Object.prototype.hasOwnProperty.call(combatant, 'armorPenBuff'), true,
      'source combatant ' + index + ' must own armorPenBuff');
    assert.equal(typeof combatant.armorPenBuff, 'number');
    assert.equal(Number.isFinite(combatant.armorPenBuff), true);
    assert.ok(combatant.armorPenBuff >= 0);
    for (const field of ['critChance','retaliationCritChance','evadeChance']) {
      assert.equal(Object.prototype.hasOwnProperty.call(combatant, field), true,
        'source combatant ' + index + ' must own ' + field);
      assert.equal(typeof combatant[field], 'number');
      assert.equal(Number.isFinite(combatant[field]), true);
      assert.ok(combatant[field] >= 0 && combatant[field] <= 1);
    }
    for (const field of ['critMultiplier','retaliationCritMultiplier']) {
      assert.equal(Object.prototype.hasOwnProperty.call(combatant, field), true,
        'source combatant ' + index + ' must own ' + field);
      assert.equal(typeof combatant[field], 'number');
      assert.equal(Number.isFinite(combatant[field]), true);
      assert.ok(combatant[field] >= 1);
    }
  }
  assert.equal(firstRoot.sourceRootReceipt.identity.simulatorVersion, Counterfactual.SIMULATION_VERSION);

  const supportedPopulationScenario = bundle.cellScenarios['engine_vs_defense_ai::5v5'][0];
  for (const [index, combatant] of supportedPopulationScenario.initialState.entries()) {
    for (const field of ['armorPenBuff','critChance','critMultiplier','retaliationCritChance',
      'retaliationCritMultiplier','evadeChance']) {
      assert.equal(Object.prototype.hasOwnProperty.call(combatant, field), true,
        'projected population combatant ' + index + ' must preserve ' + field);
      assert.equal(typeof combatant[field], 'number');
      assert.equal(Number.isFinite(combatant[field]), true);
    }
    assert.ok(combatant.armorPenBuff >= 0);
    assert.ok(combatant.critChance >= 0 && combatant.critChance <= 1);
    assert.ok(combatant.retaliationCritChance >= 0 && combatant.retaliationCritChance <= 1);
    assert.ok(combatant.evadeChance >= 0 && combatant.evadeChance <= 1);
    assert.ok(combatant.critMultiplier >= 1 && combatant.retaliationCritMultiplier >= 1);
  }
  const missingArmorPenBuff = structuredClone(supportedPopulationScenario);
  delete missingArmorPenBuff.initialState[0].armorPenBuff;
  assert.throws(() => Counterfactual.validateScenario(missingArmorPenBuff, 0),
    /combatants\[0\]\.armorPenBuff must be an explicit nonnegative number/);
  const malformedArmorPenBuff = structuredClone(supportedPopulationScenario);
  malformedArmorPenBuff.initialState[0].armorPenBuff = '0';
  assert.throws(() => Counterfactual.validateScenario(malformedArmorPenBuff, 0),
    /combatants\[0\]\.armorPenBuff must be an explicit nonnegative number/);
  const missingCritChance = structuredClone(supportedPopulationScenario);
  delete missingCritChance.initialState[0].critChance;
  assert.throws(() => Counterfactual.validateScenario(missingCritChance, 0),
    /combatants\[0\]\.critChance must be an explicit probability in \[0,1\]/);
  const malformedCritChance = structuredClone(supportedPopulationScenario);
  malformedCritChance.initialState[0].critChance = '0';
  assert.throws(() => Counterfactual.validateScenario(malformedCritChance, 0),
    /combatants\[0\]\.critChance must be an explicit probability in \[0,1\]/);

  const sharedByRoot = new Map();
  const populationStateHashes = new Set();
  for (const populationId of POPULATIONS) {
    for (const matchMode of MODES) {
      const cellKey = populationId + '::' + matchMode;
      const scenarios = bundle.cellScenarios[cellKey];
      assert.equal(scenarios.length, 32);
      const contract = contracts.find(row =>
        row.contract.populationId === populationId && row.contract.matchMode === matchMode);
      for (const scenario of scenarios) {
        assert.equal(scenario.rootProvenanceStatus, 'source_generated_r557');
        assert.equal(scenario.qualificationEligible, false);
        assert.equal(scenario.rootClusterManifestSha256, bundle.rootClusterManifest.sha256);
        const verified = RootSource.verifyPopulationScenario(scenario);
        assert.equal(verified.populationId, populationId);
        assert.equal(verified.matchMode, matchMode);
        assert.equal(verified.populationContractSha256, contract.sha256);
        assert.equal(verified.seedManifestSha256, seedSha);
        assert.equal(verified.initialStateSha256, scenario.initialStateSha256);
        assert.equal(digest(scenario.initialState), scenario.initialStateSha256);
        const previous = sharedByRoot.get(verified.sourceRootIdentitySha256);
        if (previous) {
          assert.equal(previous.clusterId, verified.clusterId);
          assert.equal(previous.sourceRootReceiptSha256, verified.sourceRootReceiptSha256);
          assert.deepEqual(previous.sourceRootReceipt, scenario.sourceRootReceipt);
        } else {
          sharedByRoot.set(verified.sourceRootIdentitySha256, {
            clusterId: verified.clusterId,
            sourceRootReceiptSha256: verified.sourceRootReceiptSha256,
            sourceRootReceipt: scenario.sourceRootReceipt
          });
        }
        assert.equal(populationStateHashes.has(scenario.initialStateSha256), false,
          'each population/mode descendant state digest must be unique');
        populationStateHashes.add(scenario.initialStateSha256);
      }
    }
  }
  assert.equal(sharedByRoot.size, 32);
  assert.equal(populationStateHashes.size, 192);

  const validatedManifest = bundle.validatedRootClusterManifest;
  assert.equal(validatedManifest.sourceRootReceiptMode, true);
  assert.equal(validatedManifest.sourceRootCount, 32);
  assert.equal(validatedManifest.cells.length, 6);
  for (const contract of contracts) {
    const cell = validatedManifest.cells.find(row =>
      row.populationId === contract.contract.populationId && row.matchMode === contract.contract.matchMode);
    assert.deepEqual(cell.populationContract, contract.contract,
      'strict manifest retains each canonical cell contract, not only its digest');
    assert.equal(digest(cell.populationContract), contract.sha256);
  }
  assert.equal(validatedManifest.sourceRootReceiptRegistrySha256, bundle.sourceRootReceiptRegistrySha256);
  assert.equal(validatedManifest.populationRootReceiptRegistrySha256, bundle.populationRootReceiptRegistrySha256);

  for (const contract of contracts) {
    const cellKey = contract.contract.populationId + '::' + contract.contract.matchMode;
    const finalScenarios = bundle.cellScenarios[cellKey].filter(row => row.splitPartition === 'final_test');
    assert.equal(finalScenarios.length, 8);
    const rows = finalScenarios.map(scenario => makeWprRollout(scenario, contract));
    const binding = R419.validateWprCellRootBindingsV2({
      rootClusterManifest: bundle.rootClusterManifest,
      populationId: contract.contract.populationId,
      matchMode: contract.contract.matchMode,
      rows,
      splitManifest: bundle.rootClusterManifest.splitManifest,
      populationContractSha256: contract.sha256,
      requireSourceRootReceipts: true
    });
    assert.equal(binding.finalTestRootCount, 8);
    assert.equal(binding.rowCount, 8);
    assert.ok(/^[a-f0-9]{64}$/.test(binding.sha256));
    assert.equal(binding.sourceRootReceiptRegistrySha256, bundle.sourceRootReceiptRegistrySha256);
    assert.equal(binding.populationRootReceiptRegistrySha256, bundle.populationRootReceiptRegistrySha256);

    const runReceipt = RootSource.createWprCellRunReceipt({ cellBinding: binding, rows });
    assert.deepEqual(binding.cellRunReceipt, runReceipt,
      'R419 validation must return the exact per-cell run receipt for the same bound rows');
    // Golden legacy assertions must not derive from the shared version table:
    // producer and consumer could otherwise drift together without detection.
    assert.equal(runReceipt.schema, 'veyra.plan07.wpr_cell_run_receipt.r557.v1');
    assert.equal(Object.prototype.hasOwnProperty.call(runReceipt, 'rootGeneratorVersion'), false);
    assert.equal(binding.cellRunReceipt.schema, 'veyra.plan07.wpr_cell_run_receipt.r557.v1');
    assert.equal(Object.prototype.hasOwnProperty.call(binding.cellRunReceipt, 'rootGeneratorVersion'), false);
    assert.equal(runReceipt.populationId, contract.contract.populationId);
    assert.equal(runReceipt.matchMode, contract.contract.matchMode);
    assert.equal(runReceipt.rowCount, 8);
    assert.equal(RootSource.validateWprCellRunReceipt(runReceipt, { cellBinding: binding, rows }), true);
    expectCode(() => RootSource.validateWprCellRunReceipt({ ...runReceipt, rowCount: 9 },
      { cellBinding: binding, rows }), 'R557_CELL_RUN_RECEIPT_MISMATCH');

    const noReceiptRows = rows.map(row => {
      const stripped = { ...row };
      delete stripped.sourceRootReceipt;
      delete stripped.sourceRootReceiptSha256;
      delete stripped.populationRootReceipt;
      delete stripped.populationRootReceiptSha256;
      return stripped;
    });
    expectCode(() => R419.validateWprCellRootBindingsV2({
      rootClusterManifest: bundle.rootClusterManifest,
      populationId: contract.contract.populationId,
      matchMode: contract.contract.matchMode,
      rows: noReceiptRows,
      splitManifest: bundle.rootClusterManifest.splitManifest,
      populationContractSha256: contract.sha256,
      requireSourceRootReceipts: true
    }), 'WPR_V2_ROOT_ROW_RECEIPT_MISMATCH');
  }

  const alteredState = structuredClone(bundle.cellScenarios['engine_vs_defense_ai::5v5'][0]);
  alteredState.initialState[0].hp = Math.max(0, alteredState.initialState[0].hp - 1);
  expectCode(() => RootSource.verifyPopulationScenario(alteredState), 'R557_POPULATION_ROOT_RECEIPT_MISMATCH');

  const alteredSourceReceipt = structuredClone(bundle.cellScenarios['engine_vs_defense_ai::5v5'][0]);
  alteredSourceReceipt.sourceRootReceipt.identity.seed += 1;
  expectCode(() => RootSource.verifyPopulationScenario(alteredSourceReceipt), 'R557_SOURCE_ROOT_RECEIPT_MISMATCH');

  const alteredPopulationReceipt = structuredClone(bundle.cellScenarios['engine_vs_defense_ai::5v5'][0]);
  alteredPopulationReceipt.populationRootReceipt.initialStateSha256 = digest('tampered-state');
  expectCode(() => RootSource.verifyPopulationScenario(alteredPopulationReceipt), 'R557_POPULATION_ROOT_RECEIPT_MISMATCH');

  const alteredManifest = structuredClone(bundle.rootClusterManifest);
  alteredManifest.cells[0].roots[0].sourceRootReceipt.identity.seed += 1;
  expectCode(() => R419.validateCrossPopulationRootClusterManifestV2(alteredManifest),
    'WPR_V2_SOURCE_ROOT_RECEIPT_DIGEST_MISMATCH');
  const alteredPopulationCell = structuredClone(bundle.rootClusterManifest);
  const wrongCellRoot = alteredPopulationCell.cells.find(cell =>
    cell.populationId === POPULATIONS[0] && cell.matchMode === '5v5').roots[0];
  wrongCellRoot.populationRootReceipt.matchMode = '1v1';
  const { sha256: ignoredPopulationSha, ...alteredPopulationCore } = wrongCellRoot.populationRootReceipt;
  wrongCellRoot.populationRootReceipt.sha256 = digest(alteredPopulationCore);
  wrongCellRoot.populationRootReceiptSha256 = wrongCellRoot.populationRootReceipt.sha256;
  expectCode(() => R419.validateCrossPopulationRootClusterManifestV2(alteredPopulationCell),
    'WPR_V2_POPULATION_ROOT_RECEIPT_BINDING_MISMATCH');

  const producerCellContract = contracts.find(row =>
    row.contract.populationId === 'engine_vs_defense_ai' && row.contract.matchMode === '5v5');
  const producerCellRows = bundle.cellScenarios['engine_vs_defense_ai::5v5']
    .filter(row => row.splitPartition === 'final_test')
    .map(scenario => makeWprRollout(scenario, producerCellContract));
  assert.equal(producerCellRows.length, 8);
  const targetSourceRootId = bundle.rootClusterManifest.cells[0].roots[0].sourceRootIdentitySha256;
  const forgedSeedManifest = resealProducerManifest(bundle.rootClusterManifest, targetSourceRootId, {
    mutateIdentity(identity) {
      identity.seedId = 'plan07-r557-root-forged-999'; identity.seed = 5570999;
      identity.splitPartition = 'training';
    }
  });
  expectCode(() => R419.validateCrossPopulationRootClusterManifestV2(forgedSeedManifest),
    'WPR_V2_SOURCE_ROOT_PROVENANCE_MISMATCH');
  assertStrictEvidenceRejectsManifest(forgedSeedManifest, producerCellContract, producerCellRows,
    'WPR_V2_SOURCE_ROOT_PROVENANCE_MISMATCH');

  const forgedControllerManifest = resealProducerManifest(bundle.rootClusterManifest, targetSourceRootId, {
    targetCellKey: 'engine_vs_defense_ai::5v5',
    mutatePopulationReceipt(populationReceipt) {
      populationReceipt.controllerCounts.ally.engine = 4;
      populationReceipt.controllerCounts.ally.gameAi = 1;
    }
  });
  expectCode(() => R419.validateCrossPopulationRootClusterManifestV2(forgedControllerManifest),
    'WPR_V2_POPULATION_ROOT_PROVENANCE_MISMATCH');
  assertStrictEvidenceRejectsManifest(forgedControllerManifest, producerCellContract, producerCellRows,
    'WPR_V2_POPULATION_ROOT_PROVENANCE_MISMATCH');

  const forgedAliveManifest = resealProducerManifest(bundle.rootClusterManifest, targetSourceRootId, {
    targetCellKey: 'engine_vs_defense_ai::5v5',
    mutatePopulationReceipt(populationReceipt) { populationReceipt.startingAliveCounts.ally = 4; }
  });
  expectCode(() => R419.validateCrossPopulationRootClusterManifestV2(forgedAliveManifest),
    'WPR_V2_POPULATION_ROOT_PROVENANCE_MISMATCH');
  assertStrictEvidenceRejectsManifest(forgedAliveManifest, producerCellContract, producerCellRows,
    'WPR_V2_POPULATION_ROOT_PROVENANCE_MISMATCH');

  const partialManifest = structuredClone(bundle.rootClusterManifest);
  delete partialManifest.cells[0].roots[0].populationRootReceipt;
  expectCode(() => R419.validateCrossPopulationRootClusterManifestV2(partialManifest),
    'WPR_V2_ROOT_RECEIPT_SET_INCOMPLETE');

  const changedSimulatorManifest = structuredClone(RootSource.getSeedManifest());
  changedSimulatorManifest.simulatorVersion = 'caller-supplied-simulator-version';
  expectCode(() => RootSource.validatePinnedSeedManifest(changedSimulatorManifest),
    'R557_SIMULATOR_VERSION_MISMATCH');

  const changedSeedManifest = structuredClone(RootSource.getSeedManifest());
  changedSeedManifest.seeds[0].seed += 100;
  expectCode(() => RootSource.validatePinnedSeedManifest(changedSeedManifest),
    'R557_SEED_MANIFEST_REPLACEMENT_FORBIDDEN');
  const duplicateSeedManifest = structuredClone(RootSource.getSeedManifest());
  duplicateSeedManifest.seeds[1].seed = duplicateSeedManifest.seeds[0].seed;
  expectCode(() => RootSource.validatePinnedSeedManifest(duplicateSeedManifest), 'R557_SEED_DUPLICATE');
  const invalidSplitManifest = structuredClone(RootSource.getSeedManifest());
  invalidSplitManifest.seeds[0].splitPartition = 'unknown';
  expectCode(() => RootSource.validatePinnedSeedManifest(invalidSplitManifest), 'R557_SEED_ENTRY_INVALID');

  const structuralManifest = sealLegacyStructuralManifest(bundle.rootClusterManifest);
  const validatedStructural = R419.validateCrossPopulationRootClusterManifestV2(structuralManifest);
  assert.notEqual(validatedStructural.sourceRootReceiptMode, true);
  expectCode(() => R419.validateWprCellRootBindingsV2({
    rootClusterManifest: structuralManifest,
    populationId: POPULATIONS[0],
    matchMode: '5v5',
    rows: [],
    splitManifest: structuralManifest.splitManifest,
    populationContractSha256: structuralManifest.cells.find(cell =>
      cell.populationId === POPULATIONS[0] && cell.matchMode === '5v5').populationContractSha256,
    requireSourceRootReceipts: true
  }), 'WPR_V2_ROOT_RECEIPTS_REQUIRED');

  const alteredClusterScenario = structuredClone(bundle.cellScenarios['engine_vs_defense_ai::5v5'][0]);
  alteredClusterScenario.initialStateCluster = digest('caller-relabelled-cluster');
  expectCode(() => RootSource.verifyPopulationScenario(alteredClusterScenario),
    'R557_SOURCE_ROOT_RECEIPT_MISMATCH');

  const legacyScenario = {
    scenarioId: 'legacy-caller-root-fixture',
    initialState: firstRoot.initialState,
    initialActorId: firstRoot.initialActorId,
    initiativeOrder: firstRoot.initiativeOrder,
    randomSeed: firstRoot.seedEntry.seed,
    syntheticOnly: true,
    initialStateCluster: 'caller-asserted-cluster'
  };
  assert.equal(RootSource.getWprRootReceiptBindings(legacyScenario), null);
  expectCode(() => RootSource.getWprRootReceiptBindings({
    ...legacyScenario, rootProvenanceStatus: 'source_generated_r557'
  }), 'R557_ROOT_RECEIPT_MISSING');
  expectCode(() => RootSource.getWprRootReceiptBindings({
    ...legacyScenario, sourceRootReceipt: null
  }), 'R557_ROOT_RECEIPT_MISSING');
  expectCode(() => R419.validateWprCellEvidenceV2({ requireSourceRootReceipts: false }),
    'WPR_V2_ROOT_RECEIPTS_REQUIRED');

  process.stdout.write('R557 deterministic simulator-root receipts and R419 producer-backed WPR binding checks passed\n');
}


function verifyVersionedRootSourceV2() {
  const versionV1 = 'r557.1';
  const versionV2 = 'r557.2';

  // Preserve the no-argument v1 API while resolving v2 only by explicit,
  // allow-listed version selection.
  assert.deepEqual(RootSource.getSeedManifest(), SeedManifest);
  assert.deepEqual(RootSource.getSeedManifest(versionV1), SeedManifest);
  assert.deepEqual(RootSource.getSeedManifest(versionV2), SeedManifestV2);
  assert.deepEqual(RootSource.validatePinnedSeedManifest(SeedManifestV2), SeedManifestV2);
  assert.throws(() => RootSource.getSeedManifest('r557.999'),
    error => error && error.code === 'R557_GENERATOR_VERSION_UNSUPPORTED');

  assert.equal(SeedManifestV2.rootGeneratorVersion, versionV2);
  assert.equal(SeedManifestV2.seeds.length, 48);
  const splitCounts = Object.fromEntries(['training', 'model_selection', 'calibration', 'final_test']
    .map(partition => [partition, 0]));
  assert.equal(new Set(SeedManifestV2.seeds.map(row => row.seedId)).size, 48);
  assert.equal(new Set(SeedManifestV2.seeds.map(row => row.seed)).size, 48);
  for (const row of SeedManifestV2.seeds) {
    assert.ok(Object.prototype.hasOwnProperty.call(splitCounts, row.splitPartition));
    splitCounts[row.splitPartition]++;
  }
  assert.deepEqual(splitCounts, {
    training: 12, model_selection: 12, calibration: 12, final_test: 12
  });

  const v1Root = RootSource.generateSourceRoot(SeedManifest.seeds[0].seedId);
  assert.equal(v1Root.sourceRootReceipt.identity.rootGeneratorVersion, versionV1);
  assert.equal(v1Root.sourceRootReceipt.identity.seedManifestSha256, RootSource.getSeedManifestSha256());
  const firstV2Root = RootSource.generateSourceRoot(SeedManifestV2.seeds[0].seedId, {
    rootGeneratorVersion: versionV2
  });
  assert.equal(firstV2Root.sourceRootReceipt.identity.rootGeneratorVersion, versionV2);
  assert.equal(firstV2Root.sourceRootReceipt.identity.seedManifestSha256,
    RootSource.getSeedManifestSha256(versionV2));
  assert.equal(SeedManifestV2.seeds[0].seed, 5571001);
  const firstV2Combatant = firstV2Root.initialState[0];
  assert.deepEqual({
    class: firstV2Combatant.class,
    hp: firstV2Combatant.hp,
    shield: firstV2Combatant.shield,
    resource: firstV2Combatant.resource,
    tokens: firstV2Combatant.tokens,
    advancedResourceName: firstV2Combatant.advancedResourceName,
    attackCore: firstV2Combatant.attackCore,
    attackEquipment: firstV2Combatant.attackEquipment,
    petAttackContribution: firstV2Combatant.petAttackContribution,
    defenseCore: firstV2Combatant.defenseCore,
    defenseEquipment: firstV2Combatant.defenseEquipment,
    petDefenseContribution: firstV2Combatant.petDefenseContribution
  }, {
    class: 'Saint',
    hp: 632,
    shield: 36,
    resource: 99,
    tokens: 86,
    advancedResourceName: 'Arcane Charge',
    attackCore: 122,
    attackEquipment: 5,
    petAttackContribution: 11,
    defenseCore: 114,
    defenseEquipment: 16,
    petDefenseContribution: 4
  }, 'the pre-v3 R557.2 seed-5571001 field tuple must remain byte-for-byte reproducible');
  assert.throws(() => RootSource.generateSourceRoot(SeedManifestV2.seeds[0].seedId),
    error => error && error.code === 'R557_SEED_NOT_IN_MANIFEST');

  const replacementManifest = structuredClone(SeedManifestV2);
  replacementManifest.seeds[0].seed += 100000;
  expectCode(() => RootSource.validatePinnedSeedManifest(replacementManifest, versionV2),
    'R557_SEED_MANIFEST_REPLACEMENT_FORBIDDEN');

  const contractsV2 = POPULATIONS.flatMap(populationId =>
    MODES.map(matchMode => contractFor(populationId, matchMode)));
  const bundleV2 = R419.generateSourceBackedRootMatrixR557({
    populationContracts: contractsV2,
    rootGeneratorVersion: versionV2
  });
  assert.equal(bundleV2.summary.rootGeneratorVersion, versionV2);
  assert.equal(bundleV2.summary.sourceRootCount, 48);
  assert.equal(bundleV2.summary.populationCellCount, 6);
  assert.equal(bundleV2.summary.populationScenarioCount, 288);
  // Seed-manifest partition labels are snake_case; the public root-matrix summary
  // deliberately exposes the established camelCase summary keys.
  assert.deepEqual(bundleV2.summary.rootsPerSplit, {
    training: 12, modelSelection: 12, calibration: 12, finalTest: 12
  });
  assert.equal(bundleV2.summary.sourceDomainAuthenticated, false);
  assert.equal(bundleV2.summary.qualificationEligible, false);
  assert.equal(bundleV2.summary.productionSubmissionQualified, false);
  assert.equal(bundleV2.rootClusterManifest.source.rootGeneratorVersion, versionV2);
  assert.equal(bundleV2.rootClusterManifest.source.rootGeneratorConfigSha256,
    RootSource.getRootGeneratorConfigSha256(versionV2));
  assert.equal(bundleV2.validatedRootClusterManifest.sourceRootCount, 48);
  assert.equal(bundleV2.validatedRootClusterManifest.cells.length, 6);
  assert.equal(bundleV2.validatedRootClusterManifest.sourceRootReceiptMode, true);

  const rootsByIdentity = new Map();
  const cellKeys = Object.keys(bundleV2.cellScenarios).sort();
  assert.equal(cellKeys.length, 6);
  for (const cellKey of cellKeys) {
    const scenarios = bundleV2.cellScenarios[cellKey];
    assert.equal(scenarios.length, 48, cellKey + ' must reuse all 48 v2 roots');
    const identitiesInCell = new Set();
    for (const scenario of scenarios) {
      assert.equal(scenario.rootGeneratorVersion, versionV2);
      assert.equal(scenario.rootGeneratorConfigSha256, RootSource.getRootGeneratorConfigSha256(versionV2));
      assert.equal(scenario.seedManifestSha256, bundleV2.seedManifestSha256);
      assert.equal(scenario.sourceRootReceipt.identity.rootGeneratorVersion, versionV2);
      assert.equal(scenario.populationRootReceipt.rootGeneratorVersion, versionV2);
      const verified = RootSource.verifyPopulationScenario(scenario);
      assert.equal(verified.rootGeneratorVersion, versionV2);
      assert.equal(verified.sourceRootIdentitySha256, scenario.sourceRootIdentitySha256);
      assert.equal(verified.clusterId, scenario.initialStateCluster);
      assert.equal(identitiesInCell.has(scenario.sourceRootIdentitySha256), false,
        'a cell must not repeat a source-root identity');
      identitiesInCell.add(scenario.sourceRootIdentitySha256);

      const identity = scenario.sourceRootIdentitySha256;
      const previous = rootsByIdentity.get(identity);
      if (previous) {
        assert.equal(previous.clusterId, scenario.initialStateCluster);
        assert.equal(previous.sourceRootReceiptSha256, scenario.sourceRootReceiptSha256);
        assert.deepEqual(previous.sourceRootReceipt, scenario.sourceRootReceipt);
        assert.equal(previous.seedId, scenario.sourceRootReceipt.identity.seedId);
      } else {
        rootsByIdentity.set(identity, {
          clusterId: scenario.initialStateCluster,
          sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
          sourceRootReceipt: scenario.sourceRootReceipt,
          seedId: scenario.sourceRootReceipt.identity.seedId,
          cells: new Set()
        });
      }
      rootsByIdentity.get(identity).cells.add(cellKey);
    }
    assert.equal(identitiesInCell.size, 48, cellKey + ' must have 48 distinct root identities');
  }
  assert.equal(rootsByIdentity.size, 48);
  for (const root of rootsByIdentity.values()) {
    assert.equal(root.cells.size, 6, 'each source root must be reused by all six population/mode cells');
  }
  assert.deepEqual(RootSource.getSeedManifest(), SeedManifest,
    'explicit v2 generation must not mutate the default v1 manifest selection');
  const firstV2Scenario = bundleV2.cellScenarios[cellKeys[0]][0];
  const firstV2Bindings = RootSource.getWprRootReceiptBindings(firstV2Scenario);
  assert.equal(firstV2Bindings.rootGeneratorVersion, versionV2,
    'WPR receipt bindings must retain the source-root manifest version');

  const downgradedScenario = structuredClone(bundleV2.cellScenarios[cellKeys[0]][0]);
  downgradedScenario.rootGeneratorVersion = versionV1;
  expectCode(() => RootSource.verifyPopulationScenario(downgradedScenario),
    'R557_SEED_NOT_IN_MANIFEST');

  const downgradedReceipt = structuredClone(bundleV2.cellScenarios[cellKeys[0]][0]);
  downgradedReceipt.sourceRootReceipt.identity.rootGeneratorVersion = versionV1;
  expectCode(() => RootSource.verifyPopulationScenario(downgradedReceipt),
    'R557_SOURCE_ROOT_RECEIPT_MISMATCH');

  const downgradedManifest = structuredClone(bundleV2.rootClusterManifest);
  downgradedManifest.source.rootGeneratorVersion = versionV1;
  expectCode(() => R419.validateCrossPopulationRootClusterManifestV2(downgradedManifest),
    'WPR_V2_ROOT_SOURCE_PINNED_IDENTITY_MISMATCH');

  // Cell-run receipt provenance is versioned without creating rollouts,
  // simulator matches, fits, calibration data or final-test outcome rows.
  const cellKey = 'engine_vs_defense_ai::5v5';
  const cellScenarios = bundleV2.cellScenarios[cellKey].slice(0, 2);
  const rowReceipts = cellScenarios.map(scenario => ({
    sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
    sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
    populationRootReceiptSha256: scenario.populationRootReceiptSha256,
    initialStateSha256: scenario.initialStateSha256
  }));
  const cellBinding = {
    rootGeneratorVersion: versionV2,
    populationId: 'engine_vs_defense_ai',
    matchMode: '5v5',
    populationContractSha256: contractsV2.find(row =>
      row.contract.populationId === 'engine_vs_defense_ai' && row.contract.matchMode === '5v5').sha256,
    rootClusterManifestSha256: bundleV2.rootClusterManifest.sha256,
    sha256: digest({ fixture: 'r557-v2-cell-binding' }),
    sourceRootReceiptRegistrySha256: bundleV2.sourceRootReceiptRegistrySha256,
    populationRootReceiptRegistrySha256: bundleV2.populationRootReceiptRegistrySha256
  };
  const cellRunReceipt = RootSource.createWprCellRunReceipt({ cellBinding, rows: rowReceipts });
  assert.equal(cellRunReceipt.schema, 'veyra.plan07.wpr_cell_run_receipt.r557.v2');
  assert.equal(cellRunReceipt.rootGeneratorVersion, versionV2);
  assert.equal(RootSource.validateWprCellRunReceipt(cellRunReceipt, {
    cellBinding, rows: rowReceipts
  }), true);
  const downgradedCellBinding = { ...cellBinding, rootGeneratorVersion: versionV1 };
  expectCode(() => RootSource.validateWprCellRunReceipt(cellRunReceipt, {
    cellBinding: downgradedCellBinding, rows: rowReceipts
  }), 'R557_CELL_RUN_RECEIPT_MISMATCH');

  // Exercise R419's real cell-binding output with root-receipt metadata only.
  // This catches a v1 nested receipt schema escaping from a v2 cell binding.
  const integrationCellKey = 'engine_vs_defense_ai::5v5';
  const integrationContract = contractsV2.find(row =>
    row.contract.populationId === 'engine_vs_defense_ai' && row.contract.matchMode === '5v5');
  const integrationRows = bundleV2.cellScenarios[integrationCellKey]
    .filter(scenario => scenario.splitPartition === 'final_test')
    .map(scenario => ({
      simulatorVersion: scenario.simulatorVersion,
      sourceRootIdentitySha256: scenario.sourceRootIdentitySha256,
      initialStateSha256: scenario.initialStateSha256,
      cluster: scenario.initialStateCluster,
      sourceRootReceiptSha256: scenario.sourceRootReceiptSha256,
      populationRootReceiptSha256: scenario.populationRootReceiptSha256,
      sourceRootReceipt: scenario.sourceRootReceipt,
      populationRootReceipt: scenario.populationRootReceipt,
      seedManifestSha256: scenario.seedManifestSha256,
      rootGeneratorId: scenario.rootGeneratorId,
      rootGeneratorVersion: scenario.rootGeneratorVersion,
      rootGeneratorConfigSha256: scenario.rootGeneratorConfigSha256,
      populationId: scenario.populationId,
      matchMode: scenario.matchMode,
      populationContractSha256: scenario.populationContractSha256,
      rootClusterManifestSha256: scenario.rootClusterManifestSha256,
      rootProvenanceStatus: scenario.rootProvenanceStatus
    }));
  assert.equal(integrationRows.length, 12);
  const integrationBinding = R419.validateWprCellRootBindingsV2({
    rootClusterManifest: bundleV2.rootClusterManifest,
    populationId: integrationContract.contract.populationId,
    matchMode: integrationContract.contract.matchMode,
    rows: integrationRows,
    splitManifest: bundleV2.rootClusterManifest.splitManifest,
    populationContractSha256: integrationContract.sha256,
    requireSourceRootReceipts: true
  });
  assert.equal(integrationBinding.rootGeneratorVersion, versionV2);
  assert.equal(integrationBinding.cellRunReceipt.schema,
    RootSource.getReceiptSchemas(versionV2).cellRunReceipt);
  assert.equal(integrationBinding.cellRunReceipt.rootGeneratorVersion, versionV2);
  assert.deepEqual(integrationBinding.cellRunReceipt,
    RootSource.createWprCellRunReceipt({ cellBinding: integrationBinding, rows: integrationRows }),
    'R419 and R557 must produce the same versioned cell-run receipt for an exact v2 binding');

  process.stdout.write('R557 v2 versioned seed, six-cell identity and receipt provenance checks passed\\n');
}


function verifyVersionedRootSourceV3() {
  const versionV2 = 'r557.2';
  const versionV3 = 'r557.3';
  assert.deepEqual(RootSource.getSeedManifest(versionV3), SeedManifestV3);
  assert.deepEqual(RootSource.validatePinnedSeedManifest(SeedManifestV3), SeedManifestV3);
  assert.equal(SeedManifestV3.rootGeneratorVersion, versionV3);
  assert.equal(SeedManifestV3.schema, 'veyra.plan07.simulator_root_seed_manifest.r557.v3');
  assert.equal(SeedManifestV3.seeds.length, 48);

  const splitCounts = Object.fromEntries(['training', 'model_selection', 'calibration', 'final_test']
    .map(partition => [partition, 0]));
  assert.equal(new Set(SeedManifestV3.seeds.map(row => row.seedId)).size, 48);
  assert.equal(new Set(SeedManifestV3.seeds.map(row => row.seed)).size, 48);
  for (const row of SeedManifestV3.seeds) {
    assert.ok(Object.prototype.hasOwnProperty.call(splitCounts, row.splitPartition));
    splitCounts[row.splitPartition]++;
  }
  assert.deepEqual(splitCounts, {
    training: 12, model_selection: 12, calibration: 12, final_test: 12
  });

  const v3SourceRoots = SeedManifestV3.seeds.map(row =>
    RootSource.generateSourceRoot(row.seedId, { rootGeneratorVersion: versionV3 }));
  assert.equal(v3SourceRoots.length, 48);
  for (const root of v3SourceRoots) {
    assert.equal(root.initialState.length, 10);
    for (const unit of root.initialState) {
      assert.equal(unit.tokens, 40, unit.id + ' must start at the owner-observed 40-token baseline');
      assert.equal(unit.tokensMax, 40, unit.id + ' must carry the 40-token maximum');
    }
    assert.equal(root.sourceRootReceipt.identity.rootGeneratorVersion, versionV3);
    assert.equal(root.sourceRootReceipt.identity.rootGeneratorConfigSha256,
      RootSource.getRootGeneratorConfigSha256(versionV3));
  }

  // Same seed, same random draw consumption: R557.3 changes only the token
  // start/cap policy relative to R557.2, leaving other synthetic fields stable.
  const v2Seed = SeedManifestV2.seeds[0];
  const v3Seed = SeedManifestV3.seeds.find(row => row.seed === v2Seed.seed);
  assert.ok(v3Seed);
  const oldRoot = RootSource.generateSourceRoot(v2Seed.seedId, { rootGeneratorVersion: versionV2 });
  const newRoot = RootSource.generateSourceRoot(v3Seed.seedId, { rootGeneratorVersion: versionV3 });
  const withoutTokenFields = state => state.map(unit => {
    const { tokens, tokensMax, ...rest } = unit;
    return rest;
  });
  assert.deepEqual(withoutTokenFields(newRoot.initialState), withoutTokenFields(oldRoot.initialState),
    'R557.3 must preserve non-token initial state draws for a matched seed');
  assert.equal(oldRoot.initialState.every(unit => unit.tokensMax === 100), true,
    'R557.2 remains unchanged for historical reproducibility');

  const contracts = POPULATIONS.flatMap(populationId =>
    MODES.map(matchMode => contractFor(populationId, matchMode)));
  const bundle = R419.generateSourceBackedRootMatrixR557({
    populationContracts: contracts,
    rootGeneratorVersion: versionV3
  });
  assert.equal(bundle.summary.rootGeneratorVersion, versionV3);
  assert.equal(bundle.summary.sourceRootCount, 48);
  assert.equal(bundle.summary.populationCellCount, 6);
  assert.equal(bundle.summary.populationScenarioCount, 288);
  assert.deepEqual(bundle.summary.rootsPerSplit, {
    training: 12, modelSelection: 12, calibration: 12, finalTest: 12
  });
  assert.equal(bundle.rootClusterManifest.source.rootGeneratorVersion, versionV3);
  assert.equal(bundle.rootClusterManifest.source.rootGeneratorConfigSha256,
    RootSource.getRootGeneratorConfigSha256(versionV3));
  assert.equal(bundle.validatedRootClusterManifest.sourceRootReceiptMode, true);
  for (const [cellKey, scenarios] of Object.entries(bundle.cellScenarios)) {
    assert.equal(scenarios.length, 48, cellKey);
    for (const scenario of scenarios) {
      assert.equal(scenario.rootGeneratorVersion, versionV3);
      assert.ok(scenario.initialState.every(unit => unit.tokens === 40 && unit.tokensMax === 40),
        cellKey + ' must use the fixed 40/40 match-start baseline');
      assert.equal(scenario.sourceRootReceipt.identity.rootGeneratorVersion, versionV3);
      assert.equal(scenario.populationRootReceipt.rootGeneratorVersion, versionV3);
      assert.equal(RootSource.verifyPopulationScenario(scenario).rootGeneratorVersion, versionV3);
    }
  }

  assert.deepEqual(RootSource.getSeedManifest(versionV2), SeedManifestV2,
    'adding v3 must not change the pinned v2 manifest');
  assert.deepEqual(RootSource.getSeedManifest(), SeedManifest,
    'adding v3 must not change the default v1 manifest');
  process.stdout.write('R557 v3 fixed 40/40 match-start token and six-cell provenance checks passed\n');
}

try {
  main();
  verifyVersionedRootSourceV2();
  verifyVersionedRootSourceV3();
} catch (error) {
  process.stderr.write((error.stack || String(error)) + '\n');
  process.exitCode = 1;
}
