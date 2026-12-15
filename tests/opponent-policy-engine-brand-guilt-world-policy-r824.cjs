'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');

const DIGEST = value => String(value).repeat(64);
const CASTER_ID = 'r824-brand-inquisitor';
const TARGET_ID = 'r824-brand-target-paladin';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R824 Brand of Guilt fixture; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';

const brandRules = skillRules.getSkill('Brand of Guilt');
assert.equal(brandRules.riders.applyNextCasterActionMark, 0.25,
  'the maintained catalog must retain Brand of Guilt\'s source-owned 1.25 mark rider');
assert.ok(skillRules.classesForSkill('Brand of Guilt').includes('Inquisitor'));

function makeCombatant({
  id,
  side,
  className,
  hp,
  attackCore,
  attackEquipment = 0,
  defenseCore
}) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: className,
    position: 1,
    hp,
    maxHP: hp,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: className === 'Inquisitor' ? 'Zeal' : 'Oath',
    resource: 0,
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
  unit.position = 1;
  return unit;
}

function makeScenario(scenarioId, enemyAttackEquipment, enemyDefenseCore) {
  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82461 + enemyAttackEquipment + enemyDefenseCore,
    initialActorId: CASTER_ID,
    initiativeOrder: [CASTER_ID, TARGET_ID],
    initialStateCluster: 'r824-brand-guilt-world-policy-lifecycle',
    syntheticOnly: true,
    initialState: [
      makeCombatant({
        id: CASTER_ID,
        side: 'ally',
        className: 'Inquisitor',
        hp: 100000,
        attackCore: 600,
        defenseCore: 5
      }),
      makeCombatant({
        id: TARGET_ID,
        side: 'enemy',
        className: 'Paladin',
        hp: 1000,
        attackCore: 1,
        attackEquipment: enemyAttackEquipment,
        defenseCore: enemyDefenseCore
      })
    ]
  };
}

const scenarios = [
  makeScenario('r824-brand-guilt-standard-world', 0, 1000),
  makeScenario('r824-brand-guilt-higher-defense-world', 25, 1200)
];
const worlds = scenarios.map((scenario, index) => ({
  worldId: index === 0
    ? 'r824-brand-guilt-world-standard'
    : 'r824-brand-guilt-world-higher-defense',
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-brand-guilt-world-' + String(index + 1),
  evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
}));

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R824 Brand of Guilt fixture received an unknown actor');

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

  let activeSkills;
  if (String(currentActorId) === CASTER_ID) {
    activeSkills = Number(context.ply || 0) === 0
      ? ['Brand of Guilt'] : ['Power Slash'];
  } else if (String(currentActorId) === TARGET_ID) {
    // The two immutable R376 policies choose different actions from this same
    // responder inventory; the fixture provider itself does not pick a policy.
    activeSkills = ['Judgment Bash', 'Slash'];
  } else {
    throw new Error('R824 Brand of Guilt fixture received an unknown scheduled actor');
  }

  const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
  for (const skillName of activeSkills) {
    if (!declaredSkillNames.includes(skillName)) {
      throw new Error('R824 fixture skill is not in the actor catalog: ' + skillName);
    }
  }
  const activeSkillSet = new Set(activeSkills);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkillSet.has(skillName))
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_brand_guilt_fixture_inventory_exclusion',
      reason: 'This synthetic actor fixture exposes only its declared attack slots.',
      evidence: FIXTURE_EVIDENCE
    }));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'r824_brand_guilt_fixture_native_action_exclusion',
    reason: 'This fixture does not declare native support actions.',
    evidence: FIXTURE_EVIDENCE
  }));

  const actions = [];
  for (const skillName of activeSkills) {
    const skill = skillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-brand-guilt:' + currentActorId + ':' + skillName + ':' + targetId,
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
      excludedNativeActions,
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
  CASTER_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_brand_guilt_root_preflight', ply: 0 }
);
assert.equal(rootProvided.complete, true);
const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState,
  CASTER_ID,
  rootProvided
);
assert.equal(rootCandidates.length, 1);
assert.equal(rootCandidates[0].skill, 'Brand of Guilt');
assert.equal(rootCandidates[0].targetId, TARGET_ID);

const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: CASTER_ID,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: runner.hashJson(rootCandidates),
  candidateCount: rootCandidates.length
};
const legalActionProviderIdentity = {
  id: 'r824-brand-guilt-synthetic-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-brand-guilt-synthetic-legal-actions',
    rootSkill: 'Brand of Guilt',
    continuationSkill: 'Power Slash',
    responderSkills: ['Judgment Bash', 'Slash'],
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-brand-guilt-synthetic-opponent-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};
const judgmentBashPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-brand-guilt-response-judgment-bash',
  version: 'r376-brand-guilt-response-v1',
  seed: 82462,
  defaultProfile: {
    rotationSlots: ['Judgment Bash'],
    targetType: 'st_low'
  }
});
const slashPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-brand-guilt-response-slash',
  version: 'r376-brand-guilt-response-v1',
  seed: 82463,
  defaultProfile: {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  }
});
assert.notEqual(judgmentBashPolicy.configSha256, slashPolicy.configSha256);

const capturedComparisons = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  // Capture the exact R173 traces produced within the four maintained R824
  // world-policy cells. Lifecycle assertions below therefore exercise the
  // same Engine execution that produced each R824 outcome and receipt.
  runner.runCounterfactualActionComparison = function captureR824Comparison(args) {
    const comparison = originalRunCounterfactualActionComparison(args);
    capturedComparisons.push(comparison);
    return comparison;
  };
  evaluation = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: [judgmentBashPolicy, slashPolicy],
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
}, 'R824 world-policy cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === 1
    && cell.candidateOutcomes.every(row =>
      row.complete === true
        && row.terminal === true
        && Number.isSafeInteger(row.completedPlies)
        && row.completedPlies <= 32
        && /^[a-f0-9]{64}$/.test(row.trajectorySha256)
    )
), 'every world-policy cell must complete the same fixed Brand of Guilt candidate');
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes[0].candidateHandle === 'candidate:0'
), 'all cells must preserve the same root candidate handle');

assert.equal(capturedComparisons.length, 4,
  'R824 must invoke the maintained R173 runner once per world-policy cell');
const observedResponseSkills = new Set();
for (const comparison of capturedComparisons) {
  assert.equal(comparison.metadata.syntheticOnly, true);
  assert.equal(comparison.traces.length, 1,
    'each R824 cell must execute the same single verified root candidate');
  const trace = comparison.traces[0];
  const attackEvents = trace.events.filter(event => event.type === 'attack_action');
  const rootEvent = attackEvents.find(event =>
    event.actorId === CASTER_ID && event.skill === 'Brand of Guilt');
  assert.ok(rootEvent, 'the forced root candidate must execute through R173');
  assert.equal(rootEvent.targetId, TARGET_ID);
  assert.deepEqual(rootEvent.targetMarkTransitions.consumed, []);
  assert.deepEqual(rootEvent.targetMarkTransitions.applied, [{
    targetId: TARGET_ID,
    mark: {
      applierId: CASTER_ID,
      multiplier: 1.25,
      turns: 1,
      source: 'Brand of Guilt'
    }
  }]);

  const expectedMark = {
    applierId: CASTER_ID,
    multiplier: 1.25,
    turns: 1,
    source: 'Brand of Guilt'
  };
  const targetAfterRoot = rootEvent.stateAfterSnapshot.find(unit =>
    String(unit.id) === TARGET_ID);
  assert.deepEqual(targetAfterRoot.targetMarks, [expectedMark]);

  const opponentResponse = attackEvents.find(event =>
    event.actorId === TARGET_ID);
  assert.ok(opponentResponse,
    'a real opposing policy response must occur between mark application and consumption');
  assert.ok(['Judgment Bash', 'Slash'].includes(opponentResponse.skill));
  assert.equal(opponentResponse.targetId, CASTER_ID);
  observedResponseSkills.add(opponentResponse.skill);
  assert.deepEqual(opponentResponse.targetMarkTransitions.consumed, []);
  const targetBeforeResponse = opponentResponse.stateBeforeSnapshot.find(unit =>
    String(unit.id) === TARGET_ID);
  const targetAfterResponse = opponentResponse.stateAfterSnapshot.find(unit =>
    String(unit.id) === TARGET_ID);
  assert.deepEqual(targetBeforeResponse.targetMarks, [expectedMark]);
  assert.deepEqual(targetAfterResponse.targetMarks, [expectedMark],
    'the opponent response must not consume the Inquisitor-owned mark');

  const followup = attackEvents.find(event =>
    event.actorId === CASTER_ID && event.skill === 'Power Slash');
  assert.ok(followup,
    'the same controlled caster must receive a later Engine action');
  assert.ok(attackEvents.indexOf(rootEvent) < attackEvents.indexOf(opponentResponse)
    && attackEvents.indexOf(opponentResponse) < attackEvents.indexOf(followup),
  'the mark must remain active across the actual opponent response until the caster follow-up');
  assert.equal(followup.targetId, TARGET_ID);
  assert.equal(followup.targetMarkMultiplier, 1.25);
  assert.deepEqual(followup.targetMarkTransitions.consumed, [{
    targetId: TARGET_ID,
    mark: expectedMark
  }]);
  assert.deepEqual(followup.targetMarkTransitions.applied, []);
  const targetAfterFollowup = followup.stateAfterSnapshot.find(unit =>
    String(unit.id) === TARGET_ID);
  assert.equal(targetAfterFollowup.targetMarks.length, 0,
    'the source-owned mark must be consumed after the same caster next attack');

  const unmarkedFollowupState = structuredClone(followup.stateBeforeSnapshot);
  const unmarkedActor = unmarkedFollowupState.find(unit =>
    String(unit.id) === CASTER_ID);
  const unmarkedTarget = unmarkedFollowupState.find(unit =>
    String(unit.id) === TARGET_ID);
  unmarkedTarget.targetMarks = unmarkedTarget.targetMarks.filter(mark =>
    String(mark.applierId) !== CASTER_ID);
  const unmarkedControl = runner.preflightCatalogAttackAction(unmarkedFollowupState, {
    actionId: 'r824-brand-guilt-unmarked-control',
    actorId: CASTER_ID,
    skill: 'Power Slash',
    kind: 'atk',
    targetId: TARGET_ID,
    turnBonus: 1,
    tokenTransition: {
      cost: skillRules.getSkill('Power Slash').cost,
      gain: 0,
      max: unmarkedActor.tokensMax,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    },
    tokenTransitionEvidence: FIXTURE_EVIDENCE
  });
  const markedPreCapDamage = followup.damageStages.afterExchangeBuff;
  const unmarkedPreCapDamage = unmarkedControl.damageStages.afterExchangeBuff;
  assert.ok(markedPreCapDamage > unmarkedPreCapDamage);
  assert.equal(markedPreCapDamage, Math.round(unmarkedPreCapDamage * 1.25),
    'the same Engine state without the mark must differ by exactly its 1.25 rider');
  const targetHpBeforeFollowup = followup.stateBeforeSnapshot.find(unit =>
    String(unit.id) === TARGET_ID).hp;
  assert.equal(followup.targetDamage, Math.min(markedPreCapDamage, targetHpBeforeFollowup),
    'the marked follow-up damage must reconcile against the target HP cap');

  const terminalEvent = trace.events.filter(event => event.type === 'terminal').at(-1);
  assert.ok(terminalEvent,
    'the R173 branch must reconcile a terminal outcome after the marked follow-up');
  assert.equal(terminalEvent.winnerSide, 'ally');
}
assert.deepEqual([...observedResponseSkills].sort(), ['Judgment Bash', 'Slash'],
  'the two immutable R376 response policies must drive distinct Engine actions');

const receipts = evaluation.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)
);
assert.equal(receipts.length, 4,
  'every completed world-policy cell must issue a same-actor continuation receipt');
for (const receipt of receipts) {
  assert.equal(Ensemble.isSimulatorCreatedContinuationReceipt(receipt), true);
  assert.strictEqual(Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
    rootDecisionPointSha256: runner.hashJson(receipt.rootDecisionPointIdentity),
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
assert.equal(
  evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  receipts.length
);
assert.equal(
  evaluation.evaluation.continuationReceiptCoverage.complete,
  true
);

console.log(
  'R824 Brand of Guilt Engine integration passed: 2 opponent-state worlds × 2 R376 response policies × the same verified root candidate; the source-owned 1.25 mark survives each opponent response, amplifies and is consumed by the caster follow-up; synthetic-only.'
);
