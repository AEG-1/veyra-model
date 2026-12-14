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
const ROOT_ACTOR_ID = 'ally-paladin-1';
const SIDE_ORDER = ['ally', 'enemy'];

function makeRoster(enemyAttackEquipment) {
  const roster = [];
  for (const side of SIDE_ORDER) {
    for (let position = 1; position <= 5; position += 1) {
      const unit = api.effects.makeCombatant({
        id: `${side}-paladin-${position}`,
        side,
        class: 'Paladin',
        position,
        hp: 100,
        maxHP: 100,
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
        attackEquipment: side === 'enemy' ? enemyAttackEquipment : 0,
        petAttackContribution: 0,
        defenseCore: 5,
        defenseEquipment: 0,
        petDefenseContribution: 0,
        petDefenseRaw: 0
      });
      unit.position = position;
      unit.aegisProtections = [];
      roster.push(unit);
    }
  }
  return roster;
}

function makeScenario(scenarioId, enemyAttackEquipment) {
  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    initiativeOrder.push(`ally-paladin-${position}`, `enemy-paladin-${position}`);
  }
  return {
    scenarioId,
    sourceMatchId: `r824-synthetic-match-${scenarioId}`,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 1000,
    scenarioStartedAtMs: 110,
    randomSeed: 82400 + enemyAttackEquipment,
    initialStateCluster: 'r824-synthetic-5v5-cluster',
    initialActorId: ROOT_ACTOR_ID,
    initiativeOrder,
    syntheticOnly: true,
    initialState: makeRoster(enemyAttackEquipment)
  };
}

const scenarios = [
  makeScenario('r824-world-standard-opponent-state', 0),
  makeScenario('r824-world-stronger-opponent-gear', 350)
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
    assumption: 'Synthetic R824 Engine integration fixture; not an authenticated actor loadout'
  }));
  scenarioBindings[scenario.scenarioId] = {
    ...identity,
    mode: '5v5',
    sideOrder: SIDE_ORDER,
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
  ROOT_ACTOR_ID,
  {
    scenarioId: scenarios[0].scenarioId,
    phase: 'counterfactual_root_preflight',
    ply: 0,
    branchId: 'r824-engine-integration-root-preflight'
  }
);
assert.equal(rootProvided.complete, true);
assert.ok(rootProvided.actions.length >= 2,
  'the supported 5v5 Paladin inventory must expose multiple current-viewer target candidates');
assert.ok(rootProvided.actions.every(action => action.skill.name === 'Judgment Bash'));

const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: ROOT_ACTOR_ID,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: runner.hashJson(rootProvided.actions),
  candidateCount: rootProvided.actions.length
};
const worlds = scenarios.map((scenario, index) => ({
  worldId: index === 0 ? 'r824-opponent-world-standard' : 'r824-opponent-world-higher-attack',
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: `fixture://r824-opponent-world-${index}`,
  evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
}));
const beliefProviderIdentity = {
  id: 'r824-synthetic-opponent-state-belief',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};
const legalActionProviderIdentity = {
  id: 'r550-r824-synthetic-5v5-current-viewer',
  version: 'v1',
  configSha256: DIGEST('e')
};
const lowTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-low-target-priority',
  version: 'r376-synthetic-fixture-v1',
  seed: 82410,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
});
const highTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-high-target-priority',
  version: 'r376-synthetic-fixture-v1',
  seed: 82411,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_high' }
});

const result = Ensemble.runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies: [lowTargetPolicy, highTargetPolicy],
  legalActionsProvider,
  verifiedRootLegalActions: rootProvided.actions,
  verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 64,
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
  cell.candidateOutcomes.length === rootProvided.actions.length));
assert.ok(result.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.every(row =>
    row.complete === true && row.terminal === true && row.completedPlies >= 2 && row.completedPlies <= 32)));
assert.deepEqual(
  result.evaluation.worldCells[0].candidateOutcomes.map(row => row.candidateHandle),
  rootProvided.actions.map((_action, index) => `candidate:${index}`)
);
assert.ok(result.diagnostics.performance.workload.candidateOutcomeCount >= 8);
assert.equal(result.diagnostics.performance.workload.completedCellCount, 4);
assert.equal(result.diagnostics.simulatorIdentity.id, 'veyra-strategic-counterfactual-runner');
assert.equal(result.diagnostics.simulatorIdentity.version, runner.SIMULATION_VERSION);
assert.equal(result.evaluation.worldCells[0].beliefProviderIdentity.id, beliefProviderIdentity.id);
assert.equal(result.evaluation.worldCells[0].decisionCursor.eventOrder, 0);
assert.ok(result.evaluation.worldCells.every(cell => cell.horizonPlies === 32));

process.stdout.write(
  'R824 maintained Engine integration passed: two synthetic opponent-state worlds × two stateful R376 target policies, '
  + 'all independently verified Judgment Bash candidates retained, and each finite-horizon branch reached a known terminal outcome. '
  + 'Synthetic mechanics/inventory only; no WPR qualification or live action authority.\n'
);
