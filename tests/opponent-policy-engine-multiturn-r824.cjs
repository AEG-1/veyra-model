'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const EngineSimulatorIdentity = global.__require('src/strategy/engine_simulator_identity.js');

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
    attackCore: 1000,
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
    const allyHp = position <= 2 ? 5000 + position * 100 : 0;
    const enemyHp = position <= 3 ? 5500 + position * 100 + enemyHpOffset : 0;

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
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic legal-action envelope; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';
const rootSkill = 'Slash';

function createTestLocalLegalActionsProvider() {
  const declaredSkillNames = runner.listCatalogAttackSkills('Paladin');
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills('Paladin');
  assert.ok(declaredSkillNames.includes(rootSkill));

  const excludedSkills = declaredSkillNames
    .filter(skillName => skillName !== rootSkill)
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
const rootProvided = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  actorId,
  { scenarioId: scenarios[0].scenarioId, phase: 'test_fixture_root_preflight' }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.evidence, FIXTURE_EVIDENCE);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
assert.equal(rootProvided.actions.length, 3,
  'the same exact Slash action is available against each living opposing target');
const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState,
  actorId,
  rootProvided
);
assert.equal(rootCandidates.length, 3);
assert.ok(rootCandidates.every(action => action.skill === rootSkill));
assert.ok(rootCandidates.every(action => action.tokenTransition == null));
const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: runner.hashJson(rootCandidates),
  candidateCount: rootCandidates.length
};
const beliefProviderIdentity = {
  id: 'r824-synthetic-world-belief',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};
const worlds = scenarios.map((scenario, index) => {
  const worldId = index === 0
    ? 'r824-opponent-state-standard' : 'r824-opponent-state-heavy-gear';
  return {
    worldId,
    scenario,
    evidenceClass: 'simulator_assumption',
    evidenceRef: 'fixture://r824-opponent-state-world-' + index,
    evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
  };
});
const legalActionProviderIdentity = {
  id: 'r824-test-local-synthetic-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({ id: 'test-local-synthetic-legal-actions', evidence: FIXTURE_EVIDENCE })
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
  verifiedRootLegalActions: rootCandidates,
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
  cell.candidateOutcomes.length === rootCandidates.length
));
assert.ok(result.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.every(row =>
    row.complete === true && row.terminal === true && row.completedPlies >= 2 && row.completedPlies <= 32
  )
));
assert.deepEqual(
  result.evaluation.worldCells[0].candidateOutcomes.map(row => row.candidateHandle),
  rootCandidates.map((_action, index) => 'candidate:' + index)
);
assert.ok(result.diagnostics.performance.workload.candidateOutcomeCount >= 12);
assert.equal(result.diagnostics.performance.workload.completedCellCount, 4);
assert.equal(result.diagnostics.simulatorIdentity.id, 'veyra-strategic-counterfactual-runner');
assert.equal(result.diagnostics.simulatorIdentity.version, runner.SIMULATION_VERSION);
assert.deepEqual(result.diagnostics.simulatorIdentity, EngineSimulatorIdentity.getSimulatorIdentity());
assert.equal(result.evaluation.worldCells[0].beliefProviderIdentity.id, beliefProviderIdentity.id);
assert.equal(result.evaluation.worldCells[0].knownnessSha256, null);
assert.ok(result.evaluation.worldCells.every(cell => cell.knownnessSha256 === null),
  'synthetic Engine fixtures must not claim a source-derived #823 knownness digest');
assert.equal(result.evaluation.worldCells[0].worldStateSha256,
  runner.hashJson(worlds[0].scenario.initialState));
assert.deepEqual(result.evaluation.worldCells[0].decisionCursor, decisionPointIdentity.decisionCursor);
assert.ok(result.evaluation.worldCells.every(cell => cell.horizonPlies === 32));
assert.equal(result.evaluation.schema,
  'veyra.strategic_move.multi_world_policy_evaluation.r558.v3');
const integrationReceipts = result.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean));
assert.ok(integrationReceipts.length > 0,
  'the maintained 5v5 fixture must reach at least one later same-actor pre-action decision');
assert.ok(integrationReceipts.every(receipt => receipt.syntheticOnly === true
  && receipt.sourceWorldIdentity.knownnessSha256 === null
  && receipt.continuation.featureCutoff === 'pre_action_exclusive'
  && receipt.continuation.postDecisionOutcomeIncluded === false));
assert.ok(integrationReceipts.every(receipt =>
  Ensemble.isSimulatorCreatedContinuationReceipt(receipt)));
assert.ok(integrationReceipts.every(receipt =>
  Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
    rootDecisionPointSha256: runner.hashJson(receipt.rootDecisionPointIdentity),
    trajectorySha256: receipt.trajectorySha256
  }) === receipt));
assert.equal(result.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  integrationReceipts.length);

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
  + 'three provider-emitted synthetic root target candidates retained, and multi-turn terminal continuations recorded. '
  + 'Synthetic mechanics/inventory only; no WPR qualification or live action authority.\n'
);
