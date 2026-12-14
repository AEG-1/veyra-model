'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const { createR173LegalActionsProvider } = require('../scripts/candidate_coverage_bridge.js');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');

const DIGEST = value => String(value).repeat(64);
const actorId = 'ally-paladin-1';

function fighter(id, side, position, attackEquipment, hp) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: 'Paladin',
    position,
    hp,
    maxHP: Math.max(100, hp),
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: 'Oath',
    resource: 100,
    resourceMax: 100,
    armorPenBuff: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    attackCore: 10000,
    attackEquipment,
    petAttackContribution: 0,
    defenseCore: 5,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

function makeScenario(scenarioId, enemyAttackEquipment, enemyHpOffset) {
  const initialState = [];
  const initiativeOrder = [];

  for (let position = 1; position <= 5; position += 1) {
    const allyId = 'ally-paladin-' + position;
    const enemyId = 'enemy-paladin-' + position;
    const allyHp = position <= 3 ? 900 + position * 100 : 0;
    const enemyHp = position <= 3 ? 900 + position * 150 + enemyHpOffset : 0;

    initialState.push(fighter(allyId, 'ally', position, 0, allyHp));
    initialState.push(fighter(enemyId, 'enemy', position, enemyAttackEquipment, enemyHp));
    initiativeOrder.push(allyId, enemyId);
  }

  return {
    scenarioId,
    sourceMatchId: 'r824-synthetic-match-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82401 + enemyAttackEquipment + enemyHpOffset,
    initialActorId: actorId,
    initiativeOrder,
    initialStateCluster: 'r824-synthetic-cluster',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-world-standard', 0, 0),
  makeScenario('r824-world-heavy-gear', 350, 75)
];
const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const scenarioBindings = {};

for (const scenario of scenarios) {
  const identity = {
    scenarioId: scenario.scenarioId,
    initialStateCluster: scenario.initialStateCluster,
    seed: scenario.randomSeed
  };
  const manifests = scenario.initialState.map(unit => offlineProvider.actorLoadoutManifestFactory({
    actorId: String(unit.id),
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    skillNames: ['Judgment Bash'],
    assumption: 'Synthetic R824 integration fixture; not an authenticated actor loadout'
  }));

  scenarioBindings[scenario.scenarioId] = {
    ...identity,
    mode: '5v5',
    sideOrder: ['ally', 'enemy'],
    initialCycleEligibleActorIds: scenario.initialState.map(unit => String(unit.id)),
    positionField: 'position',
    offlineActorLoadoutManifests: manifests
  };
}

const legalActionsProvider = createR173LegalActionsProvider({
  runtimeApi: api,
  offlineProvider,
  scenarioBindings
});
const rootProvided = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  actorId,
  {
    scenarioId: scenarios[0].scenarioId,
    phase: 'counterfactual_root_preflight',
    ply: 0,
    branchId: 'r824-real-engine-root-preflight'
  }
);
assert.equal(rootProvided.complete, true);
assert.deepEqual(
  [...new Set(rootProvided.actions.map(action => action.skill.name))],
  ['Judgment Bash'],
  'the R550/R173 provider independently certifies the synthetic actor inventory'
);
assert.equal(rootProvided.actions.length, 3,
  'the same exact root action is available against each of the three living opposing targets');

const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: runner.hashJson(rootProvided.actions),
  candidateCount: rootProvided.actions.length
};
const worlds = scenarios.map((scenario, index) => ({
  worldId: index === 0 ? 'r824-opponent-state-standard' : 'r824-opponent-state-heavy-gear',
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-opponent-state-world-' + index,
  evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
}));
const beliefProviderIdentity = {
  id: 'r824-synthetic-world-belief',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};
const legalActionProviderIdentity = {
  id: 'r550-r824-synthetic-current-viewer',
  version: 'v1',
  configSha256: DIGEST('e')
};
const lowestTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-lowest-health-target',
  version: 'r376-synthetic-fixture',
  seed: 82410,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
});
const highestTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-highest-health-target',
  version: 'r376-synthetic-fixture',
  seed: 82411,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_high' }
});

const result = Ensemble.runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies: [lowestTargetPolicy, highestTargetPolicy],
  legalActionsProvider,
  verifiedRootLegalActions: rootProvided.actions,
  verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256
});

assert.equal(result.evaluation.worldCells.length, 4);
assert.deepEqual(result.evaluation.coverage, {
  expectedCellCount: 4,
  completedCellCount: 4,
  missingCellKeys: [],
  gridComplete: true
});
assert.ok(result.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === rootProvided.actions.length
));
assert.ok(result.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.every(row =>
    row.complete === true && row.terminal === true && row.completedPlies >= 2 && row.completedPlies <= 32
  )
));
assert.deepEqual(
  result.evaluation.worldCells[0].candidateOutcomes.map(row => row.candidateHandle),
  rootProvided.actions.map((_action, index) => 'candidate:' + index)
);
assert.ok(result.diagnostics.performance.workload.candidateOutcomeCount >= 12);
assert.equal(result.diagnostics.performance.workload.completedCellCount, 4);
assert.equal(result.diagnostics.simulatorIdentity.id, 'veyra-strategic-counterfactual-runner');
assert.equal(result.diagnostics.simulatorIdentity.version, runner.SIMULATION_VERSION);
assert.equal(result.evaluation.worldCells[0].beliefProviderIdentity.id, beliefProviderIdentity.id);
assert.deepEqual(result.evaluation.worldCells[0].decisionCursor, decisionPointIdentity.decisionCursor);
assert.ok(result.evaluation.worldCells.every(cell => cell.horizonPlies === 32));

const sameWorldCells = result.evaluation.worldCells.filter(cell =>
  cell.worldId === 'r824-opponent-state-standard');
assert.equal(sameWorldCells.length, 2);
assert.notEqual(
  sameWorldCells[0].candidateOutcomes[0].trajectorySha256,
  sameWorldCells[1].candidateOutcomes[0].trajectorySha256,
  'different stateful R376 target policies must produce different Engine continuations for the same forced root action'
);

process.stdout.write(
  'R824 maintained Engine integration passed: two opponent-state worlds × two stateful R376 response policies, '
  + 'three independently verified root candidates retained, and multi-turn terminal continuations recorded. '
  + 'Synthetic mechanics/inventory only; no WPR qualification or live action authority.\n'
);
