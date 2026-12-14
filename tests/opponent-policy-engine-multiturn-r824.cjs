'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const { createR173LegalActionsProvider } = require('../scripts/candidate_coverage_bridge.js');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');

const DIGEST = value => String(value).repeat(64);
const actorId = 'r824-own-actor';
const opponentId = 'r824-opponent';

function fighter(id, side, attackEquipment = 0, hp = 8500) {
  return api.effects.makeCombatant({
    id,
    side,
    class: 'Warrior',
    position: 1,
    hp,
    maxHP: hp,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: 'Rage',
    resource: 0,
    resourceMax: 100,
    armorPenBuff: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    attackCore: 550,
    attackEquipment,
    petAttackContribution: 0,
    defenseCore: 5,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
}

function makeScenario(scenarioId, enemyAttackEquipment, enemyHp) {
  return {
    scenarioId,
    sourceMatchId: 'r824-synthetic-match-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 1000,
    scenarioStartedAtMs: 110,
    randomSeed: 82401 + enemyAttackEquipment,
    initialActorId: actorId,
    initiativeOrder: [actorId, opponentId],
    initialStateCluster: 'r824-synthetic-cluster',
    syntheticOnly: true,
    initialState: [
      fighter(actorId, 'ally', 0, 8500),
      fighter(opponentId, 'enemy', enemyAttackEquipment, enemyHp)
    ]
  };
}

const scenarios = [
  makeScenario('r824-world-standard', 0, 8500),
  makeScenario('r824-world-heavy-gear', 350, 9000)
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
    mode: '1v1',
    ...identity,
    skillNames: ['Slash', 'Power Slash'],
    assumption: 'Synthetic R824 integration fixture; not an authenticated actor loadout'
  }));
  scenarioBindings[scenario.scenarioId] = {
    ...identity,
    mode: '1v1',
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
  rootProvided.actions.map(action => action.skill.name).sort(),
  ['Power Slash', 'Slash'],
  'the fixture exposes two real legal attacks for the controlled root actor'
);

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
const slashFirst = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-slash-first',
  version: 'r376-synthetic-fixture',
  seed: 82410,
  defaultProfile: { rotationSlots: ['Slash'] }
});
const powerSlashFirst = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-power-slash-first',
  version: 'r376-synthetic-fixture',
  seed: 82411,
  defaultProfile: { rotationSlots: ['Power Slash'] }
});

const result = Ensemble.runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies: [slashFirst, powerSlashFirst],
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
assert.ok(result.diagnostics.performance.workload.candidateOutcomeCount >= 8);
assert.equal(result.diagnostics.performance.workload.completedCellCount, 4);
assert.equal(result.diagnostics.simulatorIdentity.id, 'veyra-strategic-counterfactual-runner');
assert.equal(result.diagnostics.simulatorIdentity.version, runner.SIMULATION_VERSION);
assert.equal(result.evaluation.worldCells[0].beliefProviderIdentity.id, beliefProviderIdentity.id);
assert.equal(result.evaluation.worldCells[0].decisionCursor.eventOrder, 0);
assert.ok(result.evaluation.worldCells.every(cell => cell.horizonPlies === 32));

process.stdout.write(
  'R824 maintained Engine integration passed: two opponent-state worlds × two stateful R376 response policies, '
  + 'all verified root candidates retained, and every finite-horizon branch reached a known terminal outcome. '
  + 'Synthetic mechanics/inventory only; no WPR qualification or live action authority.\n'
);
