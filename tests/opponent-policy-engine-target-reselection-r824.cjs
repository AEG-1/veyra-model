'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');

const DIGEST = value => String(value).repeat(64);
const ROOT_ID = 'r824-target-root-paladin';
const ENEMY_ID = 'r824-target-opponent-paladin';
const FRONT_ID = 'r824-target-front-ally';
const LOW_HP_ID = 'r824-target-low-hp-ally';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R824 target-reselection fixture; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';

function makeCombatant({
  id,
  side,
  position,
  hp,
  attackCore,
  attackEquipment = 0,
  defenseCore = 5
}) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: 'Paladin',
    position,
    hp,
    maxHP: hp,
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
    attackCore,
    attackEquipment,
    petAttackContribution: 0,
    defenseCore,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

function makeScenario(scenarioId, enemyAttackEquipment) {
  const initialState = [
    makeCombatant({
      id: ROOT_ID,
      side: 'ally',
      position: 2,
      hp: 100000,
      attackCore: 8000
    }),
    makeCombatant({
      id: ENEMY_ID,
      side: 'enemy',
      position: 1,
      hp: 26000,
      attackCore: 3000,
      attackEquipment: enemyAttackEquipment
    }),
    makeCombatant({
      id: FRONT_ID,
      side: 'ally',
      position: 1,
      hp: 1,
      attackCore: 100
    }),
    makeCombatant({
      id: LOW_HP_ID,
      side: 'ally',
      position: 3,
      hp: 10000,
      attackCore: 100
    })
  ];

  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82405 + enemyAttackEquipment,
    initialActorId: ROOT_ID,
    initiativeOrder: [ROOT_ID, ENEMY_ID, FRONT_ID, LOW_HP_ID],
    initialStateCluster: 'r824-opponent-target-reselection',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-target-switch-standard', 0),
  makeScenario('r824-target-switch-higher-attack-world', 200)
];
const declaredSkillNames = runner.listCatalogAttackSkills('Paladin');
const declaredNativeActionNames = runner.listCatalogNativeActionSkills('Paladin');
assert.ok(declaredSkillNames.includes('Slash'));
assert.ok(declaredSkillNames.includes('Judgment Bash'));

const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
  skillName,
  status: 'excluded',
  reasonCode: 'r824_target_reselection_fixture_native_action_exclusion',
  reason: 'This synthetic fixture declares attack actions only.',
  evidence: FIXTURE_EVIDENCE
}));

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R824 target-reselection fixture received an unknown actor');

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

  const activeSkills = String(currentActorId) === ENEMY_ID
    ? ['Slash', 'Judgment Bash']
    : ['Slash'];
  const activeSkillSet = new Set(activeSkills);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkillSet.has(skillName))
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_target_reselection_fixture_inventory_exclusion',
      reason: 'This actor fixture exposes only its declared attack slots.',
      evidence: FIXTURE_EVIDENCE
    }));

  const actions = [];
  for (const skillName of activeSkills) {
    const cost = skillName === 'Judgment Bash' ? 5 : 0;
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-target-reselection:' + context.scenarioId + ':'
          + currentActorId + ':' + skillName + ':' + targetId,
        actorId: String(currentActorId),
        skill: skillName,
        kind: 'atk',
        targetId,
        turnBonus: 1
      };
      if (cost > 0) {
        action.tokenTransition = {
          cost,
          gain: 0,
          max: actor.tokensMax,
          costPhase: 'after_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        };
        action.tokenTransitionEvidence = FIXTURE_EVIDENCE;
      }
      actions.push(action);
    }
  }

  return {
    complete: true,
    evidence: FIXTURE_EVIDENCE,
    coverage: {
      evaluatedUnitIds: roster.map(unit => String(unit.id)),
      eligibleTargetIds,
      excludedUnits,
      declaredSkillNames,
      skillNames: activeSkills,
      excludedSkills,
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
}

const rootProvided = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  ROOT_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_target_reselection_root_preflight' }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
assert.equal(rootProvided.actions.length, 1);
assert.equal(rootProvided.actions[0].skill, 'Slash');
assert.equal(rootProvided.actions[0].targetId, ENEMY_ID);
const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState,
  ROOT_ID,
  rootProvided
);
assert.equal(rootCandidates.length, 1);
assert.equal(rootCandidates[0].skill, 'Slash');
assert.equal(rootCandidates[0].targetId, ENEMY_ID);
assert.equal(rootCandidates[0].tokenTransition, undefined);

const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: ROOT_ID,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: runner.hashJson(rootCandidates),
  candidateCount: rootCandidates.length
};
const legalActionProviderIdentity = {
  id: 'r824-synthetic-target-reselection-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-synthetic-target-reselection-legal-actions',
    rootSkill: 'Slash',
    responseSkills: ['Slash', 'Judgment Bash'],
    targetSequence: [FRONT_ID, ROOT_ID, LOW_HP_ID],
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-synthetic-target-reselection-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};

const frontTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-target-reselection-front-slot',
  version: 'r376-target-reselection-v1',
  seed: 80239,
  defaultProfile: {
    rotationSlots: ['Slash'],
    targetType: 'st_front'
  }
});
const lowHpTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-target-reselection-low-hp',
  version: 'r376-target-reselection-v1',
  seed: 80239,
  defaultProfile: {
    rotationSlots: ['Judgment Bash'],
    targetType: 'st_low'
  }
});
assert.notEqual(frontTargetPolicy.configSha256, lowHpTargetPolicy.configSha256,
  'front-slot and low-HP responses must have distinct immutable policy identities');

const capturedComparisons = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  runner.runCounterfactualActionComparison = function captureR824TargetReselection(args) {
    const comparison = originalRunCounterfactualActionComparison(args);
    capturedComparisons.push(comparison);
    return comparison;
  };
  evaluation = Ensemble.runOpponentPolicyEnsemble({
    worlds: scenarios.map((scenario, index) => ({
      worldId: index === 0
        ? 'r824-target-reselection-world-standard'
        : 'r824-target-reselection-world-higher-attack',
      scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824-target-reselection-world-' + String(index + 1),
      evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
    })),
    opponentPolicies: [frontTargetPolicy, lowHpTargetPolicy],
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 1,
    maxCells: 4,
    maxTotalBranches: 4
  });
} finally {
  runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
}

assert.deepEqual(evaluation.evaluation.coverage, {
  expectedCellCount: 4,
  completedCellCount: 4,
  missingCellKeys: [],
  gridComplete: true
}, 'R824 target-reselection cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === 1
    && cell.candidateOutcomes[0].complete === true
    && cell.candidateOutcomes[0].terminal === true
    && cell.candidateOutcomes[0].candidateHandle === 'candidate:0'
), 'every world-policy cell must complete the same fixed root candidate');
assert.equal(capturedComparisons.length, 4,
  'R824 must invoke the maintained R173 runner once for each world-policy cell');

for (let index = 0; index < capturedComparisons.length; index += 1) {
  const comparison = capturedComparisons[index];
  assert.equal(comparison.metadata.syntheticOnly, true);
  assert.equal(comparison.traces.length, 1);
  const trace = comparison.traces[0];
  const opponentActions = trace.events.filter(event =>
    event.type === 'attack_action' && event.actorId === ENEMY_ID);
  assert.ok(opponentActions.length >= 2,
    'the same opponent actor must receive a later action after the first target state changes');

  const firstResponse = opponentActions[0];
  const secondResponse = opponentActions[1];
  assert.equal(firstResponse.targetId, FRONT_ID,
    'both declared R376 target profiles must initially choose the front/lowest-HP ally');
  const firstTargetAfter = firstResponse.stateAfterSnapshot.find(unit =>
    String(unit.id) === FRONT_ID);
  assert.ok(firstTargetAfter && firstTargetAfter.hp <= 0 && firstTargetAfter.alive === false,
    'the first selected target must be defeated by the actual Engine response: '
      + JSON.stringify({
        skill: firstResponse.skill,
        targetDamage: firstResponse.targetDamage,
        hpBefore: firstResponse.stateBeforeSnapshot.find(unit => String(unit.id) === FRONT_ID)?.hp,
        hpAfter: firstTargetAfter?.hp,
        aliveAfter: firstTargetAfter?.alive
      }));

  const previousTargetBeforeNextDecision = secondResponse.stateBeforeSnapshot.find(unit =>
    String(unit.id) === FRONT_ID);
  assert.ok(previousTargetBeforeNextDecision
    && previousTargetBeforeNextDecision.hp <= 0
    && previousTargetBeforeNextDecision.alive === false,
  'the prior target must be absent from the living target set at the next opponent decision');
  assert.notEqual(secondResponse.targetId, firstResponse.targetId,
    'R376 must not reuse a target that is no longer alive or legally targetable');

  const nextTargetBefore = secondResponse.stateBeforeSnapshot.find(unit =>
    String(unit.id) === String(secondResponse.targetId));
  assert.ok(nextTargetBefore && nextTargetBefore.side === 'ally'
    && nextTargetBefore.alive === true && nextTargetBefore.hp > 0,
  'the next response must select a currently living legal ally target');

  const policyIdentity = evaluation.evaluation.worldCells[index].opponentPolicyIdentity;
  assert.ok(policyIdentity && typeof policyIdentity.id === 'string');
  if (policyIdentity.id === frontTargetPolicy.id) {
    assert.equal(secondResponse.targetId, ROOT_ID,
      'st_front must reselect the remaining frontmost living ally after its prior target dies');
  } else if (policyIdentity.id === lowHpTargetPolicy.id) {
    assert.equal(secondResponse.targetId, LOW_HP_ID,
      'st_low must reselect the lowest-HP living ally after its prior target dies');
  } else {
    assert.fail('R824 returned an unknown opponent policy identity: ' + policyIdentity.id);
  }

  const terminal = trace.events.filter(event => event.type === 'terminal').at(-1);
  assert.ok(terminal, 'the target-reselection rollout must reconcile a terminal Engine outcome');
  assert.equal(terminal.winnerSide, 'ally');
}

const receipts = evaluation.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)
);
assert.equal(receipts.length, 4,
  'every target-reselection world-policy cell must issue a continuation receipt');
assert.ok(receipts.every(receipt =>
  Ensemble.isSimulatorCreatedContinuationReceipt(receipt)),
'R824 target-reselection receipts must be issued by the maintained simulator');

console.log(
  'R824 opponent target-reselection passed: the same root candidate runs across 2 worlds × 2 R376 policies; after the selected front ally is defeated, st_front and st_low each reselect a different currently legal living target; synthetic-only.'
);
