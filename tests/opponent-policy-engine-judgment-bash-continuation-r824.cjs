'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const Runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const SkillRules = global.__require('src/core/skill_rules.js');

const ROOT_ID = 'r824-jb-root-paladin';
const ENEMY_ID = 'r824-jb-opponent-paladin';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic Judgment Bash root-continuation fixture; not observed gameplay, R509 coverage, or source-backed legality';
const DIGEST = value => String(value).repeat(64);

function fighter({
  id,
  side,
  position,
  hp,
  maxHP = hp,
  attackCore,
  defenseCore
}) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: 'Paladin',
    position,
    hp,
    maxHP,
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
    attackEquipment: 0,
    petAttackContribution: 0,
    defenseCore,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

function makeScenario(scenarioId, enemyAttackCore) {
  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82490 + enemyAttackCore,
    initialActorId: ROOT_ID,
    initiativeOrder: [ROOT_ID, ENEMY_ID],
    initialStateCluster: 'r824-judgment-bash-continuation-cluster',
    syntheticOnly: true,
    initialState: [
      fighter({
        id: ROOT_ID,
        side: 'ally',
        position: 1,
        hp: 100000,
        maxHP: 100000,
        attackCore: 20000,
        defenseCore: 10000
      }),
      fighter({
        id: ENEMY_ID,
        side: 'enemy',
        position: 1,
        hp: 45000,
        maxHP: 45000,
        attackCore: enemyAttackCore,
        defenseCore: 1000
      })
    ]
  };
}

const scenarios = [
  makeScenario('r824-jb-root-response-standard', 1000),
  makeScenario('r824-jb-root-response-higher-opponent-attack', 1200)
];
assert.equal(scenarios.length, 2);
assert.deepEqual(
  scenarios[0].initialState.find(unit => unit.id === ROOT_ID),
  scenarios[1].initialState.find(unit => unit.id === ROOT_ID),
  'paired opponent-state worlds must preserve the exact controlled-owner actor state'
);

const declaredSkillNames = Runner.listCatalogAttackSkills('Paladin');
const declaredNativeActionNames = Runner.listCatalogNativeActionSkills('Paladin');
assert.ok(declaredSkillNames.includes('Judgment Bash'));
assert.ok(declaredSkillNames.includes('Slash'));
assert.equal(SkillRules.getSkill('Judgment Bash').cost, 5);
assert.equal(SkillRules.getSkill('Judgment Bash').kind, 'atk');

const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
  skillName,
  status: 'excluded',
  reasonCode: 'r824_jb_fixture_native_action_exclusion',
  reason: 'This synthetic receipt fixture isolates the two declared attack actions.',
  evidence: FIXTURE_EVIDENCE
}));

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R824 Judgment Bash fixture received an unknown actor');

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
      reasonCode: String(unit.side) === String(actor.side)
        ? 'R824_JB_FIXTURE_SAME_SIDE'
        : 'R824_JB_FIXTURE_TARGET_NOT_LIVING',
      reason: 'Only a living opposing unit is an attack target in this fixture.',
      evidence: FIXTURE_EVIDENCE
    }));

  const isRootActor = String(currentActorId) === ROOT_ID;
  const activeSkills = isRootActor ? ['Judgment Bash'] : ['Slash'];
  const activeSkillSet = new Set(activeSkills);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkillSet.has(skillName))
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_jb_fixture_inventory_exclusion',
      reason: 'The synthetic actor exposes only its declared single attack slot.',
      evidence: FIXTURE_EVIDENCE
    }));

  const actions = [];
  for (const skillName of activeSkills) {
    const skill = SkillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: [
          'r824-jb-root-continuation',
          String(context.scenarioId || 'scenario'),
          String(context.phase || 'phase'),
          String(context.ply ?? 0),
          String(currentActorId),
          skillName,
          targetId
        ].join(':'),
        actorId: String(currentActorId),
        skill: skillName,
        kind: 'atk',
        targetId,
        turnBonus: 1
      };
      if (skill.cost > 0) {
        action.tokenTransition = {
          cost: skill.cost,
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
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_jb_root_preflight' }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
assert.equal(rootProvided.actions.length, 1);
assert.equal(rootProvided.actions[0].skill, 'Judgment Bash');
assert.equal(rootProvided.actions[0].targetId, ENEMY_ID);
const rootCandidates = Runner.validateActionSet(
  scenarios[0].initialState,
  ROOT_ID,
  rootProvided
);
assert.equal(rootCandidates.length, 1);
assert.equal(rootCandidates[0].skill, 'Judgment Bash');
assert.equal(rootCandidates[0].targetId, ENEMY_ID);
assert.equal(rootCandidates[0].tokenTransition.cost, 5);
const pairedRootProvided = legalActionsProvider(
  structuredClone(scenarios[1].initialState),
  ROOT_ID,
  { scenarioId: scenarios[1].scenarioId, phase: 'r824_jb_paired_root_preflight' }
);
const pairedRootCandidates = Runner.validateActionSet(
  scenarios[1].initialState,
  ROOT_ID,
  pairedRootProvided
);
assert.deepEqual(
  pairedRootCandidates.map(action => Runner.counterfactualActionExecutionKey(action)),
  rootCandidates.map(action => Runner.counterfactualActionExecutionKey(action)),
  'both opponent-state worlds must preserve the exact same verified owner Judgment Bash candidate set'
);

const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: ROOT_ID,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: Runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: Runner.hashJson(rootCandidates),
  candidateCount: rootCandidates.length
};
const legalActionProviderIdentity = {
  id: 'r824-jb-root-continuation-legal-actions',
  version: 'v1',
  configSha256: Runner.hashJson({
    rootSkill: 'Judgment Bash',
    responseSkill: 'Slash',
    rootTokenCost: 5,
    targetDomain: 'single-living-opposing-unit',
    evidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-jb-root-continuation-opponent-state-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};

const lowTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-jb-root-response-policy-low',
  version: 'r376-jb-response-control-v1',
  seed: 82491,
  defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
});
const highTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-jb-root-response-policy-high',
  version: 'r376-jb-response-control-v1',
  seed: 82492,
  defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_high' }
});
assert.notEqual(lowTargetPolicy.configSha256, highTargetPolicy.configSha256,
  'the two response-policy cells must carry distinct immutable policy identities');

const capturedComparisons = [];
const originalRunCounterfactualActionComparison = Runner.runCounterfactualActionComparison;
let evaluation;
try {
  Runner.runCounterfactualActionComparison = function captureJudgmentBashRootContinuation(args) {
    const comparison = originalRunCounterfactualActionComparison(args);
    capturedComparisons.push({
      scenarioId: args.scenarios[0].scenarioId,
      policyId: args.opponentPolicyId,
      comparison
    });
    return comparison;
  };
  evaluation = Ensemble.runOpponentPolicyEnsemble({
    worlds: scenarios.map((scenario, index) => ({
      worldId: index === 0
        ? 'r824-jb-opponent-state-standard'
        : 'r824-jb-opponent-state-higher-attack',
      scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824/judgment-bash-root-continuation/world-' + String(index + 1),
      evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
    })),
    opponentPolicies: [lowTargetPolicy, highTargetPolicy],
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    searchPlies: 2,
    nodeBudget: 1,
    maxCandidates: 1,
    maxCells: 4,
    maxTotalBranches: 4
  });
} finally {
  Runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
}

assert.deepEqual(evaluation.evaluation.coverage, {
  expectedCellCount: 4,
  completedCellCount: 4,
  missingCellKeys: [],
  gridComplete: true
}, 'R824 Judgment Bash root candidate cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.deepEqual(evaluation.evaluation.worldCells.map(cell =>
  cell.candidateOutcomes.length), [1, 1, 1, 1]);
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes[0].candidateHandle === 'candidate:0'
    && cell.candidateOutcomes[0].complete === true
    && cell.candidateOutcomes[0].terminal === true
    && cell.candidateOutcomes[0].continuationReceiptStatus === 'issued'
    && Ensemble.isSimulatorCreatedContinuationReceipt(cell.candidateOutcomes[0].continuationReceipt)
), 'every world-policy cell must issue a real same-actor Judgment Bash continuation receipt');
assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 4);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.omittedCellReceiptCount, 0);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.notScheduledReceiptCount, 0);
assert.equal(capturedComparisons.length, 4);

const expectedCellIdentities = [
  'r824-jb-opponent-state-standard|' + lowTargetPolicy.id,
  'r824-jb-opponent-state-standard|' + highTargetPolicy.id,
  'r824-jb-opponent-state-higher-attack|' + lowTargetPolicy.id,
  'r824-jb-opponent-state-higher-attack|' + highTargetPolicy.id
].sort();
const actualCellIdentities = evaluation.evaluation.worldCells.map(cell =>
  cell.worldId + '|' + cell.opponentPolicyIdentity.id).sort();
assert.deepEqual(actualCellIdentities, expectedCellIdentities,
  'the complete result must retain exactly both opponent-state worlds × both response-policy identities');

const capturedPolicyCounts = new Map();
for (const captured of capturedComparisons) {
  assert.ok(
    captured.policyId === lowTargetPolicy.id || captured.policyId === highTargetPolicy.id,
    'each captured Engine comparison must retain one declared response-policy identity'
  );
  capturedPolicyCounts.set(captured.policyId, (capturedPolicyCounts.get(captured.policyId) || 0) + 1);
  assert.equal(captured.comparison.metadata.syntheticOnly, true);
  assert.equal(captured.comparison.traces.length, 1);
  const trace = captured.comparison.traces[0];
  const actions = trace.events.filter(event =>
    event.type === 'attack_action' || event.type === 'native_action');
  assert.ok(actions.length >= 3, 'the receipt path must contain root, opponent, and later root actions');

  const firstRootActionIndex = actions.findIndex(event =>
    String(event.actorId) === ROOT_ID);
  assert.equal(firstRootActionIndex, 0,
    'the verified Judgment Bash candidate must be the first Engine action');
  const firstRootAction = actions[firstRootActionIndex];
  assert.equal(firstRootAction.skill, 'Judgment Bash');
  assert.equal(firstRootAction.targetId, ENEMY_ID);
  const enemyResponseIndex = actions.findIndex((event, index) =>
    index > firstRootActionIndex && String(event.actorId) === ENEMY_ID);
  assert.ok(enemyResponseIndex > firstRootActionIndex,
    'the opponent must receive a real Engine action after the forced root candidate');
  assert.equal(actions[enemyResponseIndex].skill, 'Slash');

  const laterRootIndex = actions.findIndex((event, index) =>
    index > enemyResponseIndex && String(event.actorId) === ROOT_ID);
  assert.ok(laterRootIndex > enemyResponseIndex,
    'the controlled actor must receive a later decision after the opponent response');
  assert.equal(actions[laterRootIndex].skill, 'Judgment Bash');
  assert.equal(actions[laterRootIndex].targetId, ENEMY_ID);
  const secondTargetAfter = actions[laterRootIndex].stateAfterSnapshot.find(unit =>
    String(unit.id) === ENEMY_ID);
  assert.ok(secondTargetAfter && secondTargetAfter.alive === false && secondTargetAfter.hp <= 0,
    'the later same-actor Judgment Bash must defeat the target before the terminal outcome');

  const firstTargetAfter = firstRootAction.stateAfterSnapshot.find(unit =>
    String(unit.id) === ENEMY_ID);
  assert.ok(firstTargetAfter && firstTargetAfter.alive === true && firstTargetAfter.hp > 0,
    'the first Judgment Bash must leave the target alive so the opponent can respond and the root actor can continue');
  const terminalIndex = trace.events.findIndex(event => event.type === 'terminal');
  assert.ok(terminalIndex > trace.events.indexOf(actions[laterRootIndex]),
    'the terminal outcome must occur after the later same-actor continuation action');
  const terminal = trace.events[terminalIndex];
  assert.equal(terminal.winnerSide, 'ally');


}

assert.equal(capturedPolicyCounts.get(lowTargetPolicy.id), 2);
assert.equal(capturedPolicyCounts.get(highTargetPolicy.id), 2);

for (const cell of evaluation.evaluation.worldCells) {
  const receipt = cell.candidateOutcomes[0].continuationReceipt;
  assert.equal(receipt.rootCandidate.action.skill, 'Judgment Bash');
  assert.equal(receipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);
  assert.equal(receipt.sourceWorldIdentity.worldId, cell.worldId);
  assert.equal(receipt.continuation.cursor.actorId, ROOT_ID);
  assert.equal(receipt.continuation.cursor.sameActorDecisionIndex, 1);
  assert.ok(receipt.continuation.prefixEventCount >= 2,
    'the receipt pre-action prefix must include the root action and intervening opponent response');
  assert.strictEqual(Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
    rootDecisionPointSha256: Runner.hashJson(receipt.rootDecisionPointIdentity),
    sourceWorldIdentity: receipt.sourceWorldIdentity,
    opponentPolicyIdentity: receipt.opponentPolicyIdentity,
    simulatorIdentity: receipt.simulatorIdentity,
    rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
    trajectorySha256: receipt.trajectorySha256,
    terminalStateSha256: receipt.terminalStateSha256,
    continuationStateSha256: receipt.continuation.stateSha256,
    continuationObservationSha256: receipt.continuation.observationSha256,
    continuationCursor: receipt.continuation.cursor,
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false
  }), receipt);
}

console.log(
  'R824 Judgment Bash root continuation passed: the exact verified root candidate produces an Engine response sequence of Judgment Bash → opponent Slash → later Judgment Bash in two opponent-state worlds × two response policies; all four candidate-specific continuation receipts are simulator-issued and terminally bound; synthetic-only.'
);
