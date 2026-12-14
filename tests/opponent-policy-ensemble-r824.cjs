'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
global.__nativeRequire = require;
global.nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const runner = require('../src/strategy/strategic_counterfactual_runner.js');
const realValidateScenario = runner.validateScenario;
const realRunComparison = runner.runCounterfactualActionComparison;
runner.validateScenario = scenario => scenario;
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const DIGEST = value => String(value).repeat(64);
const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: 'controlled-actor',
  side: 'ally',
  decisionCursor: {
    turnNo: 7,
    actionIndex: 2,
    eventOrder: 19
  },
  rootStateSha256: DIGEST('a'),
  candidateSetSha256: DIGEST('b'),
  candidateCount: 2
};
function makeScenario(scenarioId, marker) {
  return {
    scenarioId,
    sourceMatchId: `synthetic-${scenarioId}`,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 300,
    scenarioStartedAtMs: 110,
    randomSeed: 821 + marker,
    initialActorId: 'controlled-actor',
    initiativeOrder: ['controlled-actor',
    'enemy-actor'],
    syntheticOnly: true,
    initialState: [{
      id: 'controlled-actor',
      side: 'ally',
      class: 'Warrior',
      hp: 100,
      maxHP: 100,
      marker: 0
    },
    {
      id: 'enemy-actor',
      side: 'enemy',
      class: 'Warrior',
      hp: 100 - marker,
      maxHP: 100,
      marker
    }]
  };
}
const worlds = [{
  worldId: 'world-a',
  scenario: makeScenario('scenario-a',
  0),
  evidenceClass: 'observed_context',
  evidenceRef: 'fixture://world-a',
  evidenceSha256: DIGEST('c'),
  knownnessSha256: DIGEST('7')
},
{
  worldId: 'world-b',
  scenario: makeScenario('scenario-b',
  10),
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://world-b',
  evidenceSha256: DIGEST('d'),
  knownnessSha256: DIGEST('8')
}];
const beliefProviderIdentity = {
  id: 'r824-test-belief-provider',
  version: '1',
  configSha256: DIGEST('e'),
  sourceSha256: DIGEST('f')
};
worlds[0].worldStateSha256 = runner.hashJson(worlds[0].scenario.initialState);
worlds[0].worldIdentity = {
  worldId: worlds[0].worldId,
  worldStateSha256: worlds[0].worldStateSha256,
  evidenceClass: worlds[0].evidenceClass,
  evidenceRef: worlds[0].evidenceRef,
  evidenceSha256: worlds[0].evidenceSha256,
  beliefProviderIdentity: structuredClone(beliefProviderIdentity),
  knownnessSha256: worlds[0].knownnessSha256
};
const legalActionProviderIdentity = {
  id: 'r824-test-own-candidates',
  version: '1',
  configSha256: DIGEST('1')
};
const rootActions = [{
  actionId: 'controlled:slash',
  actorId: 'controlled-actor',
  skill: 'Slash',
  kind: 'atk',
  targetId: 'enemy-actor'
},
{
  actionId: 'controlled:power-slash',
  actorId: 'controlled-actor',
  skill: 'Power Slash',
  kind: 'atk',
  targetId: 'enemy-actor'
}];
const opponentActions = [{
  actionId: 'enemy:slash',
  actorId: 'enemy-actor',
  skill: 'Slash',
  kind: 'atk',
  targetId: 'controlled-actor'
},
{
  actionId: 'enemy:guard',
  actorId: 'enemy-actor',
  skill: 'Shield Bash',
  kind: 'atk',
  targetId: 'controlled-actor'
}];
const actorObservableInput = {
  observation: {
    perspective: {
      actorRef: 'self:1'
    },
    units: [{
      ref: 'self:1',
      side: 'self',
      public: {
      }
    }]
  },
  candidates: [{
    handle: 'candidate:0'
  },
  {
    handle: 'candidate:1'
  }]
};
let policyFactoryCalls = 0;
function makePolicy(id, version, configSha256, selection) {
  let callsSinceSnapshot = 0;
  return {
    id,
    version,
    configSha256,
    selectAction(input) {
      assert.equal(input,
      actorObservableInput);
      assert.equal(callsSinceSnapshot,
      0,
      'each forced-root candidate must begin from the same underlying opponent-policy snapshot');
      callsSinceSnapshot += 1;
      return selection;
    },
    snapshotState() {
      return {
        callsSinceSnapshot
      };
    },
    restoreState(snapshot) {
      assert.ok(Number.isSafeInteger(snapshot.callsSinceSnapshot));
      callsSinceSnapshot = snapshot.callsSinceSnapshot;
    }
  };
}
function descriptor(id, configSha256, selection) {
  return {
    id,
    version: '1',
    configSha256,
    createPolicy() {
      policyFactoryCalls += 1;
      return makePolicy(id,
      '1',
      configSha256,
      selection);
    }
  };
}
const policies = [descriptor('policy-aggressive',
DIGEST('2'),
'candidate:0'),
descriptor('policy-conservative',
DIGEST('3'),
'candidate:1')];
let invocation = 0;
runner.runCounterfactualActionComparison = args => {
  invocation += 1;
  assert.equal(args.informationMode,
  'full_information_diagnostic');
  assert.equal(args.maxPlies,
  8);
  assert.equal(typeof args.opponentPolicy.snapshotState,
  'function',
  'the R173 selector must forward the underlying stateful policy snapshot hook');
  assert.equal(typeof args.opponentPolicy.restoreState,
  'function',
  'the R173 selector must forward the underlying stateful policy restore hook');
  const policyBaseline = args.opponentPolicy.snapshotState();
  const selectedOpponentActions = [];
  for (let candidateIndex = 0; candidateIndex < rootActions.length; candidateIndex += 1) {
    args.opponentPolicy.restoreState(policyBaseline);
    const selected = args.opponentPolicy(opponentActions,
    {
      actorObservableInput
    });
    assert.ok(opponentActions.includes(selected),
    'an opponent policy can only select from its scenario-local legal actions');
    assert.deepEqual(args.opponentPolicy.snapshotState(),
    {
      callsSinceSnapshot: 1
    });
    selectedOpponentActions.push(selected);
  }
  args.opponentPolicy.restoreState(policyBaseline);
  const scenario = args.scenarios[0];
  if (scenario.scenarioId === 'scenario-b' && args.opponentPolicyId === 'policy-aggressive') {
    const error = new Error('deliberately omitted fixture cell');
    error.code = 'R824_TEST_CELL_OMITTED';
    throw error;
  }
  const traces = rootActions.map((action,
  index) => ({
    finalState: scenario.initialState.map(unit => ({
      ...unit,
      hp: Math.max(0,
      unit.hp - index)
    })),
    events: [{
      type: 'attack_action',
      actionId: action.actionId,
      policyId: args.opponentPolicyId,
      selectedOpponentActionId: selectedOpponentActions[index].actionId
    }]
  }));
  return {
    decisions: [{
      rootLegalActions: rootActions,
      rankedActions: rootActions.map((action,
      index) => ({
        candidateIndex: index,
        traceIndex: index,
        actionCount: 4 + index,
        terminalUtility: index === 0 ? 0.75: 0.25,
        outcomeKnown: true,
        winnerSide: index === 0 ? 'ally': 'enemy'
      }))
    }],
    traces
  };
};
try {
  const result = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 4
  });
  assert.equal(invocation,
  4);
  assert.equal(policyFactoryCalls,
  4,
  'each world-policy cell receives a fresh stateful policy instance');
  assert.equal(result.evaluation.schema,
  'veyra.strategic_move.multi_world_policy_evaluation.r558.v1');
  assert.equal(result.evaluation.worldCells.length,
  3);
  assert.deepEqual(result.evaluation.coverage,
  {
    expectedCellCount: 4,
    completedCellCount: 3,
    missingCellKeys: [JSON.stringify(['world-b',
    'policy-aggressive',
    '1',
    DIGEST('2')])],
    gridComplete: false
  });
  assert.ok(result.evaluation.worldCells.every(cell => cell.candidateOutcomes.length === 2));
  assert.ok(result.evaluation.worldCells.filter(cell => cell.worldId === 'world-a')
    .every(cell => !Object.hasOwn(cell, 'knownnessSha256')
      && cell.worldStateSha256 === worlds[0].worldStateSha256));
  assert.ok(result.evaluation.worldCells.filter(cell => cell.worldId === 'world-b')
    .every(cell => !Object.hasOwn(cell, 'knownnessSha256')
      && cell.worldStateSha256 === runner.hashJson(worlds[1].scenario.initialState)));
  assert.ok(result.diagnostics.worldProvenance.filter(world => world.worldId === 'world-a')
    .every(world => world.knownnessSha256 === DIGEST('7')));
  assert.ok(result.diagnostics.worldProvenance.filter(world => world.worldId === 'world-b')
    .every(world => world.knownnessSha256 === DIGEST('8')));
  assert.ok(result.evaluation.worldCells.every(cell => cell.candidateOutcomes.every(row => row.complete === true && row.terminal === true && row.completedPlies <= 8)));
  assert.equal(result.evaluation.worldCells[0].candidateOutcomes[0].candidateHandle,
  'candidate:0');
  assert.equal(result.evaluation.worldCells[0].candidateOutcomes[1].candidateHandle,
  'candidate:1');
  assert.equal(result.diagnostics.performance.workload.candidateOutcomeCount,
  6);
  assert.equal(result.diagnostics.performance.workload.omittedCellCount,
  1);
  assert.equal(result.diagnostics.performance.workload.horizonPlies,
  8);
  assert.equal(result.diagnostics.simulatorIdentity.sourceSha256,
  '53f8a59e443c1d589f09f2b12e6c9599de56c3caddb163c1daef05f105360a4b');
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: worlds.map(({ knownnessSha256, ...world }) => world),
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 4
  }), /knownnessSha256/);
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: worlds.map((world, index) => index === 0 ? ({
      ...world,
      worldIdentity: { ...world.worldIdentity, knownnessSha256: DIGEST('9') }
    }) : world),
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 4
  }), /worldIdentity does not reconcile/);
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: worlds.map((world, index) => index === 0 ? ({
      ...world,
      worldIdentity: { ...world.worldIdentity, beliefProviderIdentity: {
        ...beliefProviderIdentity,
        sourceSha256: DIGEST('9')
      } }
    }) : world),
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 4
  }), /worldIdentity does not reconcile/);
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 1
  }), /maxCells/);
  const wrongIdentity = descriptor('policy-wrong',
  DIGEST('4'),
  'candidate:0');
  wrongIdentity.createPolicy = () => makePolicy('different-id',
  '1',
  DIGEST('4'),
  'candidate:0');
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: DIGEST('9'),
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }),
  error => error && error.code === 'R824_DECISION_POINT_CANDIDATE_DIGEST_MISMATCH');
  const changedOwnSide = worlds.map((world,
  index) => index === 0 ? world: ({
    ...world,
    scenario: {
      ...world.scenario,
      initialState: world.scenario.initialState.map(unit => unit.side === 'ally' ? {
        ...unit,
        hp: 99
      }
      : unit)
    }
  }));
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: changedOwnSide,
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }),
  error => error && error.code === 'R824_CONTROLLED_SIDE_STATE_MISMATCH');
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: [wrongIdentity,
    policies[1]],
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }),
  error => error && error.code === 'R824_POLICY_IDENTITY_MISMATCH');
  const r376 = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-test',
    version: 'r376-fixture',
    seed: 824,
    defaultProfile: {
      rotationSlots: ['Slash']
    }
  });
  const r376a = r376.createPolicy();
  const r376b = r376.createPolicy();
  assert.equal(r376a.id,
  r376.id);
  assert.equal(r376b.configSha256,
  r376.configSha256);
  assert.notEqual(r376a,
  r376b);
  const component = (id,
  digest) => () => ({
    id,
    version: '1',
    configSha256: digest,
    selectAction: () => 'candidate:0',
    snapshotState: () => ({
      cursor: 0
    }),
    restoreState: state => assert.equal(state.cursor,
    0)
  });
  const r377 = Ensemble.createR377OpponentPolicyDescriptor({
    id: 'r824-r377-test',
    version: 'r377-fixture',
    engineActorRef: 'self:1',
    rosterSize: 1,
    enginePolicyFactory: component('engine-component',
    DIGEST('5')),
    gameManagedPolicyFactory: component('game-managed-component',
    DIGEST('6'))
  });
  const r377Instance = r377.createPolicy();
  assert.equal(r377Instance.id,
  r377.id);
  assert.equal(r377Instance.configSha256,
  r377.configSha256);
  // Exercise the #823 -> #824 world identity boundary with a test-local
  // materializer receipt. knownnessSha256 is provenance alongside the strict
  // R558 cells, not an unrecognized field on those cells.
  const strictWorlds = worlds.map((world, index) => {
    const worldState = {
      matchId: world.scenario.sourceMatchId,
      decisionCursor: structuredClone(decisionPointIdentity.decisionCursor),
      controlledActorId: decisionPointIdentity.actorId,
      syntheticFixtureMarker: index
    };
    const knownnessMap = {
      decisionCursor: {
        turnNo: 'test_fixture_source_cursor',
        actionIndex: 'test_fixture_source_cursor',
        eventOrder: 'test_fixture_source_cursor'
      },
      controlledActor: { attackCore: 'synthetic_test_value' }
    };
    const worldStateSha256 = runner.hashJson(worldState);
    const knownnessSha256 = runner.hashJson(knownnessMap);
    const worldId = 'r823-fixture-world-' + index;
    const scenarioMaterializationIdentity = {
      schema: 'veyra.opponent_runtime_state.engine_scenario_materialization.r824.v1',
      id: 'r824-test-world-materializer',
      version: 'v1',
      configSha256: DIGEST('7'),
      sourceSha256: DIGEST('8'),
      matchId: world.scenario.sourceMatchId,
      worldId,
      inputWorldStateSha256: worldStateSha256,
      scenarioSha256: runner.hashJson(world.scenario)
    };
    return {
      id: worldId,
      worldIdentity: {
        worldId,
        worldStateSha256,
        evidenceClass: world.evidenceClass,
        evidenceRef: world.evidenceRef,
        evidenceSha256: world.evidenceSha256,
        beliefProviderIdentity: structuredClone(beliefProviderIdentity),
        knownnessSha256
      },
      worldState,
      worldStateSha256,
      knownnessMap,
      knownnessSha256,
      decisionPointIdentity: structuredClone(decisionPointIdentity),
      provider: structuredClone(beliefProviderIdentity),
      matchId: world.scenario.sourceMatchId,
      decisionCursor: structuredClone(decisionPointIdentity.decisionCursor),
      controlledActorProfile: { missingEngineFields: [] },
      simulatable: true,
      scenario: structuredClone(world.scenario),
      scenarioMaterializationIdentity
    };
  });
  const strictResult = Ensemble.runOpponentPolicyEnsemble({
    worlds: strictWorlds,
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 4
  });
  assert.equal(strictResult.evaluation.worldCells.length, 3);
  assert.ok(strictResult.evaluation.worldCells.every(cell =>
    cell.worldStateSha256 === strictWorlds.find(world => world.id === cell.worldId).worldIdentity.worldStateSha256
  ));
  assert.ok(strictResult.evaluation.worldCells.every(cell =>
    !Object.hasOwn(cell, 'knownnessSha256'),
    'R558 exact cell schema must not acquire the upstream-only knownness field'
  ));
  assert.equal(strictResult.diagnostics.worldProvenance.length, 2);
  for (const world of strictWorlds) {
    const provenance = strictResult.diagnostics.worldProvenance.find(row => row.worldId === world.id);
    assert.equal(provenance.knownnessSha256, world.knownnessSha256);
    assert.equal(provenance.source, 'opponent_runtime_state_belief_r823');
    assert.equal(provenance.scenarioMaterializationIdentity.scenarioSha256,
      world.scenarioMaterializationIdentity.scenarioSha256);
  }

  // The current #823 v1.6 provider deliberately fails this readiness gate:
  // it has no Engine-complete controlled profile or source-authenticated cursor.
  const unready823World = {
    ...strictWorlds[0],
    simulatable: false,
    decisionPointIdentity: null,
    scenario: undefined,
    controlledActorProfile: { missingEngineFields: ['attackCore', 'defenseCore'] }
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: [unready823World, strictWorlds[1]],
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }), error => error.code === 'R824_WORLD_NOT_SIMULATABLE'
    && error.missingEngineFields.includes('attackCore')
    && error.missingEngineFields.includes('defenseCore'));

  const inconsistentReadinessWorld = {
    ...strictWorlds[0],
    simulatable: true,
    controlledActorProfile: { missingEngineFields: ['attackCore'] }
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: [inconsistentReadinessWorld, strictWorlds[1]],
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }), error => error.code === 'R824_WORLD_NOT_SIMULATABLE'
    && error.missingEngineFields.includes('attackCore'));

  const unreadyCursorWorld = {
    ...strictWorlds[0],
    decisionPointIdentity: null
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: [unreadyCursorWorld, strictWorlds[1]],
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }), error => error.code === 'R824_WORLD_DECISION_POINT_NOT_READY');

  const badKnownnessWorld = {
    ...strictWorlds[0],
    knownnessMap: { tampered: true }
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: [badKnownnessWorld, strictWorlds[1]],
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }), error => error.code === 'R824_KNOWNNESS_DIGEST_MISMATCH');

  const badMaterializationWorld = {
    ...strictWorlds[0],
    scenario: {
      ...strictWorlds[0].scenario,
      initialState: strictWorlds[0].scenario.initialState.map((unit, index) =>
        index === 0 ? { ...unit, hp: unit.hp - 1 } : unit)
    }
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: [badMaterializationWorld, strictWorlds[1]],
    opponentPolicies: policies,
    legalActionsProvider: () => rootActions,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }), error => error.code === 'R824_SCENARIO_MATERIALIZATION_SHA_MISMATCH');

  process.stdout.write('R824 opponent policy ensemble contract passed (synthetic adapter fixtures plus strict #823 identity/readiness/materialization boundary; no source legality, WPR, or production qualification).\n');
} finally {
  runner.validateScenario = realValidateScenario;
  runner.runCounterfactualActionComparison = realRunComparison;
}
