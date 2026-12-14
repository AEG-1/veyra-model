'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');

const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic legal-action envelope; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';
const digest = value => String(value).repeat(64);
const actorId = 'ally-paladin-1';
const rootSkill = 'Slash';

function fighter(id, side, position, hp, attackEquipment = 0) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: 'Paladin',
    position,
    hp,
    maxHP: 3000,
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
    attackCore: 500,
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

function makeScenario(scenarioId, opponentAttackEquipment, opponentHpOffset) {
  const initialState = [];
  const initiativeOrder = [];
  const allyHpByPosition = [1500, 2200, 2800];
  const enemyHpByPosition = [1400 + opponentHpOffset, 2100 + opponentHpOffset, 2750 + opponentHpOffset];

  for (let position = 1; position <= 5; position += 1) {
    const allyId = 'ally-paladin-' + position;
    const enemyId = 'enemy-paladin-' + position;
    const allyHp = allyHpByPosition[position - 1] ?? 0;
    const enemyHp = enemyHpByPosition[position - 1] ?? 0;

    initialState.push(fighter(allyId, 'ally', position, allyHp));
    initialState.push(fighter(enemyId, 'enemy', position, enemyHp, opponentAttackEquipment));
    initiativeOrder.push(allyId, enemyId);
  }

  return {
    scenarioId,
    sourceMatchId: 'r824-synthetic-match-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 4000,
    scenarioStartedAtMs: 110,
    randomSeed: 82401 + opponentAttackEquipment + opponentHpOffset,
    initialActorId: actorId,
    initiativeOrder,
    initialStateCluster: 'r824-synthetic-cluster',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-world-standard', 0, 0),
  makeScenario('r824-world-heavy-opponent-state', 350, 100)
];

function createTestLocalLegalActionsProvider() {
  const declaredSkillNames = runner.listCatalogAttackSkills('Paladin');
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills('Paladin');
  assert.ok(declaredSkillNames.includes(rootSkill));

  const excludedSkills = declaredSkillNames
    .filter(name => name !== rootSkill)
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'test_fixture_inventory_exclusion',
      reason: 'This test fixture declares Slash as its only simulated attack skill.',
      evidence: FIXTURE_EVIDENCE
    }));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'test_fixture_native_action_exclusion',
    reason: 'This test fixture does not declare native support actions.',
    evidence: FIXTURE_EVIDENCE
  }));

  return function testLocalLegalActionsProvider(roster, currentActorId, context = {}) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('test fixture received an unknown actor');
    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && unit.side !== actor.side
        && unit.alive === true
        && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const eligibleSet = new Set(eligibleTargetIds);
    const excludedUnits = roster
      .filter(unit => !eligibleSet.has(String(unit.id)))
      .map(unit => ({
        unitId: String(unit.id),
        reason: unit.side === actor.side ? 'same_side_not_attackable' : 'defeated_target',
        evidence: FIXTURE_EVIDENCE
      }));
    const actions = eligibleTargetIds.map(targetId => ({
      actionId: 'r824-test-only:' + context.scenarioId + ':' + currentActorId + ':' + targetId,
      actorId: String(currentActorId),
      skill: rootSkill,
      kind: 'atk',
      targetId,
      turnBonus: 1
    }));

    return {
      complete: true,
      evidence: FIXTURE_EVIDENCE,
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleTargetIds,
        excludedUnits,
        declaredSkillNames,
        skillNames: [rootSkill],
        excludedSkills: structuredClone(excludedSkills),
        unresolvedSkills: [],
        declaredNativeActionNames,
        nativeActionNames: [],
        excludedNativeActions: structuredClone(excludedNativeActions),
        unresolvedNativeActions: [],
        nativeActionTargetCoverage: [],
        actionSetCompleteness: 'complete',
        trainingEligible: false,
        winProbabilityEligible: false,
        fixtureQualification: 'synthetic_test_only'
      },
      actions
    };
  };
}

const legalActionsProvider = createTestLocalLegalActionsProvider();
const firstRootReceipt = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  actorId,
  { scenarioId: scenarios[0].scenarioId, phase: 'test_fixture_root_preflight' }
);
assert.equal(firstRootReceipt.complete, true);
assert.equal(firstRootReceipt.evidence, FIXTURE_EVIDENCE);
assert.equal(firstRootReceipt.coverage.fixtureQualification, 'synthetic_test_only');
assert.deepEqual(firstRootReceipt.actions.map(action => action.targetId), [
  'enemy-paladin-1',
  'enemy-paladin-2',
  'enemy-paladin-3'
]);
const fixtureRootActions = runner.validateActionSet(
  scenarios[0].initialState,
  actorId,
  firstRootReceipt
);
assert.equal(fixtureRootActions.length, 3);
assert.ok(fixtureRootActions.every(action => action.skill === rootSkill));
assert.ok(fixtureRootActions.every(action => action.tokenTransition == null));
assert.ok(fixtureRootActions.every(action => action.actionId.startsWith('r824-test-only:')));

const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: runner.hashJson(fixtureRootActions),
  candidateCount: fixtureRootActions.length
};
const worlds = scenarios.map((scenario, index) => ({
  worldId: index === 0 ? 'r824-opponent-state-standard' : 'r824-opponent-state-heavy',
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-synthetic-opponent-world-' + index,
  evidenceSha256: digest(index === 0 ? 'a' : 'b')
}));
const beliefProviderIdentity = {
  id: 'r824-synthetic-test-world-provider',
  version: 'v1',
  configSha256: digest('c'),
  sourceSha256: digest('d')
};
const legalActionProviderIdentity = {
  id: 'r824-test-local-synthetic-legal-action-fixture',
  version: 'v1',
  configSha256: runner.hashJson({
    kind: 'test_only',
    skill: rootSkill,
    targetRule: 'every living opposing combatant',
    evidence: FIXTURE_EVIDENCE
  })
};
const frontTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-front-target',
  version: 'r376-synthetic-fixture-v1',
  seed: 82410,
  defaultProfile: { rotationSlots: [rootSkill], targetType: 'st_front' }
});
const highHealthTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-highest-health-target',
  version: 'r376-synthetic-fixture-v1',
  seed: 82411,
  defaultProfile: { rotationSlots: [rootSkill], targetType: 'st_high' }
});

const result = Ensemble.runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies: [frontTargetPolicy, highHealthTargetPolicy],
  legalActionsProvider,
  // This argument is a local synthetic test fixture, not an authenticated
  // current-viewer candidate receipt. The real R550 path stays fail-closed.
  verifiedRootLegalActions: fixtureRootActions,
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
  cell.candidateOutcomes.length === fixtureRootActions.length
));
assert.ok(result.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.every(row =>
    row.complete === true
      && row.terminal === true
      && row.completedPlies >= 2
      && row.completedPlies <= 32
  )
));
assert.deepEqual(
  result.evaluation.worldCells[0].candidateOutcomes.map(row => row.candidateHandle),
  fixtureRootActions.map((_action, index) => 'candidate:' + index)
);
assert.equal(result.diagnostics.performance.workload.candidateOutcomeCount, 12);
assert.equal(result.diagnostics.performance.workload.completedCellCount, 4);
assert.equal(result.diagnostics.simulatorIdentity.id, 'veyra-strategic-counterfactual-runner');
assert.equal(result.diagnostics.simulatorIdentity.version, runner.SIMULATION_VERSION);
assert.equal(result.evaluation.worldCells[0].beliefProviderIdentity.id, beliefProviderIdentity.id);
assert.deepEqual(result.evaluation.worldCells[0].decisionCursor, decisionPointIdentity.decisionCursor);
assert.ok(result.evaluation.worldCells.every(cell => cell.horizonPlies === 32));
assert.ok(result.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.every(row => row.utility >= 0 && row.utility <= 1)
));

const sameWorldCells = result.evaluation.worldCells.filter(cell =>
  cell.worldId === 'r824-opponent-state-standard'
);
assert.equal(sameWorldCells.length, 2);
assert.notEqual(
  sameWorldCells[0].candidateOutcomes[0].trajectorySha256,
  sameWorldCells[1].candidateOutcomes[0].trajectorySha256,
  'stateful R376 target-policy variants must produce distinct Engine trajectories for the same forced root action'
);

assert.equal(result.diagnostics.performance.workload.stateWorldCount, 2);
assert.equal(result.diagnostics.performance.workload.opponentPolicyCount, 2);
assert.equal(result.diagnostics.performance.workload.expectedCellCount, 4);
assert.equal(result.diagnostics.performance.workload.omittedCellCount, 0);

process.stdout.write(
  'R824 maintained Engine integration passed: two opponent-state worlds × two stateful R376 response policies, '
  + 'three test-local synthetic root candidates preserved, and every candidate reached a known terminal outcome. '
  + 'Synthetic test fixture only; no R550/R514 receipt, WPR qualification or live action authority.\n'
);
