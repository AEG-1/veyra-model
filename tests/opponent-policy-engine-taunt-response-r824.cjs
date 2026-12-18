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
const ROOT_ID = 'r824-taunt-root-paladin';
const ENEMY_ID = 'r824-taunt-opponent-paladin';
const LOW_HP_ID = 'r824-taunt-low-hp-ally';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R824 Taunt response lifecycle fixture; not observed gameplay, R509 coverage, or server redirect legality';

function makeCombatant({
  id,
  side,
  position,
  hp,
  maxHP = hp,
  attackCore,
  attackEquipment = 0,
  defenseCore = 5,
  resource = 0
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
    resource,
    resourceMax: 100,
    // Keep the generic owner-action Chaos Eruption contract valid if a
    // bounded 32-ply rollout reaches nine attacks; it is not a Taunt input.
    chaosRecoveryRate: 0.01,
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
      position: 1,
      hp: 180000,
      maxHP: 180000,
      attackCore: 12000,
      defenseCore: 10000,
      resource: 0
    }),
    makeCombatant({
      id: ENEMY_ID,
      side: 'enemy',
      position: 1,
      hp: 150000,
      maxHP: 150000,
      attackCore: 3500,
      attackEquipment: enemyAttackEquipment,
      defenseCore: 1000
    }),
    makeCombatant({
      id: LOW_HP_ID,
      side: 'ally',
      position: 2,
      hp: 100000,
      maxHP: 100000,
      attackCore: 18000,
      defenseCore: 7000
    })
  ];

  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82420 + enemyAttackEquipment,
    initialActorId: ROOT_ID,
    initiativeOrder: [ROOT_ID, ENEMY_ID, LOW_HP_ID],
    initialStateCluster: 'r824-taunt-caster-owned-response-lifecycle',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-taunt-response-standard', 0),
  makeScenario('r824-taunt-response-higher-opponent-attack', 200)
];
assert.equal(scenarios.length, 2);
assert.deepEqual(
  scenarios[0].initialState.find(unit => unit.id === ROOT_ID),
  scenarios[1].initialState.find(unit => unit.id === ROOT_ID),
  'paired opponent-state worlds must preserve the exact controlled-owner actor state'
);
assert.deepEqual(
  scenarios[0].initialState.find(unit => unit.id === LOW_HP_ID),
  scenarios[1].initialState.find(unit => unit.id === LOW_HP_ID),
  'paired opponent-state worlds must preserve the other controlled-side target state'
);

const declaredSkillNames = runner.listCatalogAttackSkills('Paladin');
const declaredNativeActionNames = runner.listCatalogNativeActionSkills('Paladin');
assert.ok(declaredSkillNames.includes('Taunt'));
assert.ok(declaredSkillNames.includes('Slash'));
assert.equal(skillRules.getSkill('Taunt').cost, 10);
assert.equal(skillRules.getSkill('Taunt').kind, 'atk');
assert.equal(skillRules.getSkill('Slash').cost, 0);

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R824 Taunt fixture received an unknown scheduled actor');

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
  if (String(currentActorId) === ROOT_ID) {
    activeSkills = Number(context.ply || 0) === 0 ? ['Taunt'] : ['Slash'];
  } else {
    activeSkills = ['Slash'];
  }

  const activeSkillSet = new Set(activeSkills);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkillSet.has(skillName))
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_taunt_fixture_inventory_exclusion',
      reason: 'This synthetic fixture exposes only its declared action slot(s).',
      evidence: FIXTURE_EVIDENCE
    }));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'r824_taunt_fixture_native_action_exclusion',
    reason: 'This synthetic fixture declares attack actions only.',
    evidence: FIXTURE_EVIDENCE
  }));

  const actions = [];
  for (const skillName of activeSkills) {
    const skill = skillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-taunt:' + context.scenarioId + ':'
          + currentActorId + ':' + skillName + ':' + targetId,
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
      if (skillName === 'Taunt' && String(currentActorId) === ROOT_ID) {
        // R182's Taunt/Oath action gain is a labelled offline fixture input,
        // not authenticated resource readiness or accepted R509 evidence.
        action.resourceTransition = {
          gain: 25,
          max: actor.resourceMax,
          consumeAtMax: false,
          gainOnlyIfAlive: true
        };
        action.resourceTransitionEvidence = FIXTURE_EVIDENCE;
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
  ROOT_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_taunt_root_preflight', ply: 0 }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
assert.equal(rootProvided.actions.length, 1);
assert.equal(rootProvided.actions[0].skill, 'Taunt');
assert.equal(rootProvided.actions[0].targetId, ENEMY_ID);

const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState,
  ROOT_ID,
  rootProvided
);
assert.equal(rootCandidates.length, 1);
assert.equal(rootCandidates[0].skill, 'Taunt');
assert.equal(rootCandidates[0].targetId, ENEMY_ID);
assert.equal(rootCandidates[0].tokenTransition.cost, 10);
assert.deepEqual(rootCandidates[0].resourceTransition, {
  gain: 25,
  max: 100,
  consumeAtMax: false,
  gainOnlyIfAlive: true
});

const responseProbe = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  ENEMY_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_taunt_response_preflight', ply: 1 }
);
assert.deepEqual(
  responseProbe.actions.map(action => String(action.targetId)).sort(),
  [ROOT_ID, LOW_HP_ID].sort(),
  'the opponent provider must expose both living allied targets before Taunt preferences are applied'
);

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
  id: 'r824-synthetic-taunt-lifecycle-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-synthetic-taunt-lifecycle-legal-actions',
    ownerOpeningSkill: 'Taunt',
    ownerContinuationSkill: 'Slash',
    responseSkill: 'Slash',
    tauntCost: 10,
    tauntResourceGain: 25,
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-synthetic-taunt-lifecycle-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};

const tauntAwarePolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-opponent-taunt-aware-targeting',
  version: 'r376-taunt-target-preference-v1',
  seed: 82421,
  defaultProfile: {
    rotationSlots: ['Slash'],
    targetType: 'dyn_low'
  },
  configuration: { tauntAwareTargetPreference: true }
});
const tauntDisabledPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-opponent-taunt-disabled-control',
  version: 'r376-taunt-target-preference-v1',
  seed: 82421,
  defaultProfile: {
    rotationSlots: ['Slash'],
    targetType: 'dyn_low'
  },
  configuration: { tauntAwareTargetPreference: false }
});
assert.notEqual(tauntAwarePolicy.configSha256, tauntDisabledPolicy.configSha256,
  'Taunt-aware and Taunt-disabled policies must have distinct immutable identities');

const capturedRuns = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  runner.runCounterfactualActionComparison = function captureR824TauntComparison(args) {
    const comparison = originalRunCounterfactualActionComparison(args);
    capturedRuns.push({
      scenarioId: args.scenarios[0].scenarioId,
      policyId: args.opponentPolicyId,
      comparison
    });
    return comparison;
  };
  evaluation = Ensemble.runOpponentPolicyEnsemble({
    worlds: scenarios.map((scenario, index) => ({
      worldId: index === 0
        ? 'r824-taunt-response-world-standard'
        : 'r824-taunt-response-world-higher-opponent-attack',
      scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824-taunt-response-world-' + String(index + 1),
      evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
    })),
    opponentPolicies: [tauntAwarePolicy, tauntDisabledPolicy],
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
}, 'R824 Taunt lifecycle cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.equal(capturedRuns.length, 4);
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === 1
    && cell.candidateOutcomes[0].complete === true
    && cell.candidateOutcomes[0].terminal === true
    && cell.candidateOutcomes[0].candidateHandle === 'candidate:0'
), 'every world-policy cell must complete the same verified Taunt root candidate');

const runsByCell = new Map(capturedRuns.map(run =>
  [run.scenarioId + '|' + run.policyId, run]
));
for (const cell of evaluation.evaluation.worldCells) {
  const scenario = cell.worldId.endsWith('standard') ? scenarios[0] : scenarios[1];
  const run = runsByCell.get(scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id);
  assert.ok(run, 'every world-policy cell must retain its exact R173 comparison');
  const comparison = run.comparison;
  assert.equal(comparison.metadata.syntheticOnly, true);
  assert.equal(comparison.traces.length, 1);
  assert.deepEqual(
    comparison.decisions[0].rootLegalActions.map(action => runner.counterfactualActionExecutionKey(action)),
    rootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
    'the exact owner Taunt candidate must remain unchanged across both worlds and response policies'
  );

  const events = comparison.traces[0].events;
  const rootActions = events.filter(event =>
    event.type === 'attack_action' && event.actorId === ROOT_ID);
  const enemyResponses = events.filter(event =>
    event.type === 'attack_action' && event.actorId === ENEMY_ID);
  const tauntEvent = rootActions.find(event => event.skill === 'Taunt');
  const firstEnemyResponse = enemyResponses[0];
  const secondEnemyResponse = enemyResponses[1];
  const ownerContinuation = rootActions.find(event =>
    event.skill === 'Slash' && events.indexOf(event) > events.indexOf(tauntEvent));
  const ownerEnds = events.filter(event =>
    event.type === 'owner_turn_end' && event.actorId === ROOT_ID);
  const tauntCastingOwnerEnd = ownerEnds[0];
  const continuationOwnerEnd = ownerEnds[1];

  assert.ok(tauntEvent, 'the verified controlled-owner Taunt candidate must execute through the maintained Engine');
  assert.ok(firstEnemyResponse && secondEnemyResponse,
    'the same opponent actor must respond both while Taunt is active and after its expiry');
  assert.ok(ownerContinuation,
    'the Taunt caster must receive its next natural owner action before the second opponent response');

  const tauntAfter = tauntEvent.stateAfterSnapshot.find(unit => String(unit.id) === ROOT_ID);
  assert.equal(tauntAfter.tauntTurnsRemaining, 1,
    'the Engine must retain the newly applied caster-owned Taunt through the casting action end');
  assert.equal(tauntAfter.tauntSkipNextOwnerEnd, true,
    'the attack event snapshot precedes owner-end finalization and must retain the fresh-Taunt skip latch');
  assert.equal(tauntAfter.tauntSource, 'Taunt');
  assert.ok(tauntCastingOwnerEnd,
    'the Engine must emit a distinct owner-end boundary after the Taunt casting action');
  const afterTauntFinalizer = tauntCastingOwnerEnd.stateAfterSnapshot.find(unit =>
    String(unit.id) === ROOT_ID);
  assert.equal(afterTauntFinalizer.tauntTurnsRemaining, 1,
    'the caster action finalizer must consume the fresh skip without decrementing the one-turn aura');
  assert.equal(afterTauntFinalizer.tauntSkipNextOwnerEnd, false,
    'the casting action finalizer must clear the fresh-Taunt skip latch');
  assert.equal(afterTauntFinalizer.tauntSource, 'Taunt');

  const firstRootBefore = firstEnemyResponse.stateBeforeSnapshot.find(unit => String(unit.id) === ROOT_ID);
  assert.equal(firstRootBefore.tauntTurnsRemaining, 1,
    'the first opposing action must observe the full active Taunt duration');
  assert.equal(firstRootBefore.tauntSkipNextOwnerEnd, false,
    'the opposing decision must observe the post-cast state after the casting action finalizer consumed the fresh latch');
  assert.ok(firstEnemyResponse.stateBeforeSnapshot.find(unit => String(unit.id) === LOW_HP_ID).hp > 0,
    'both allied response targets must remain living during the initial Taunt choice');

  assert.ok(continuationOwnerEnd,
    'the Engine must emit a distinct owner-end boundary after the caster follow-up action');
  assert.ok(events.indexOf(tauntEvent) < events.indexOf(tauntCastingOwnerEnd)
    && events.indexOf(tauntCastingOwnerEnd) < events.indexOf(firstEnemyResponse)
    && events.indexOf(firstEnemyResponse) < events.indexOf(ownerContinuation)
    && events.indexOf(ownerContinuation) < events.indexOf(continuationOwnerEnd)
    && events.indexOf(continuationOwnerEnd) < events.indexOf(secondEnemyResponse),
  'Taunt must cover one complete opposing response and expire only at the caster next owner-action end');

  const ownerAfterContinuationAction = ownerContinuation.stateAfterSnapshot.find(unit =>
    String(unit.id) === ROOT_ID);
  assert.equal(ownerAfterContinuationAction.tauntTurnsRemaining, 1,
    'the caster follow-up attack snapshot must still precede its owner-end Taunt decrement');
  assert.equal(ownerAfterContinuationAction.tauntSkipNextOwnerEnd, false);
  const ownerAfterContinuation = continuationOwnerEnd.stateAfterSnapshot.find(unit =>
    String(unit.id) === ROOT_ID);
  assert.equal(ownerAfterContinuation.tauntTurnsRemaining, 0,
    'the separate caster owner-end event must expire Taunt after the full opposing turn');
  assert.equal(ownerAfterContinuation.tauntSource, null);
  const secondRootBefore = secondEnemyResponse.stateBeforeSnapshot.find(unit =>
    String(unit.id) === ROOT_ID);
  assert.equal(secondRootBefore.tauntTurnsRemaining, 0,
    'the second opposing response must observe the expired Taunt clock');

  const policyId = cell.opponentPolicyIdentity.id;
  if (policyId === tauntAwarePolicy.id) {
    assert.equal(firstEnemyResponse.targetId, ROOT_ID,
      'the Taunt-aware R376 policy must prefer its known active Taunter within the current legal candidates');
  } else if (policyId === tauntDisabledPolicy.id) {
    assert.equal(firstEnemyResponse.targetId, LOW_HP_ID,
      'the control policy must use its dynamic-low-HP rule without Taunt preference');
  } else {
    assert.fail('R824 returned an unknown Taunt policy identity: ' + policyId);
  }
  assert.equal(secondEnemyResponse.targetId, LOW_HP_ID,
    'both policies must return to dynamic-low-HP selection after the caster-owned Taunt expires');

  for (const response of [firstEnemyResponse, secondEnemyResponse]) {
    assert.ok([ROOT_ID, LOW_HP_ID].includes(String(response.targetId)),
      'every selected target must remain inside the Engine-provided legal candidate set');
    const targetBefore = response.stateBeforeSnapshot.find(unit =>
      String(unit.id) === String(response.targetId));
    assert.ok(targetBefore && targetBefore.side === 'ally'
      && targetBefore.alive === true && targetBefore.hp > 0,
    'every selected response target must be a current living ally');
  }

  const terminal = events.filter(event => event.type === 'terminal').at(-1);
  assert.ok(terminal, 'the Taunt-aware response rollout must reconcile an Engine terminal outcome');
  assert.equal(terminal.winnerSide, 'ally');
}

const receipts = evaluation.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)
);
assert.equal(receipts.length, 4);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 4);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.complete, true);
for (const cell of evaluation.evaluation.worldCells) {
  for (const row of cell.candidateOutcomes) {
    const receipt = row.continuationReceipt;
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(receipt));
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
}

function makeTauntStunCompositionInput(targetOnePublic, targetTwoPublic) {
  return {
    ply: 1,
    observation: {
      perspective: { actorRef: 'self:1' },
      units: [
        {
          ref: 'self:1',
          side: 'self',
          public: { alive: true, hp: 180000, maxHP: 180000 }
        },
        {
          ref: 'opponent:1',
          side: 'opponent',
          public: targetOnePublic
        },
        {
          ref: 'opponent:2',
          side: 'opponent',
          public: targetTwoPublic
        }
      ]
    },
    candidates: [
      { handle: 'candidate:0', skill: 'Slash', kind: 'atk', target: 'opponent:1' },
      { handle: 'candidate:1', skill: 'Slash', kind: 'atk', target: 'opponent:2' }
    ]
  };
}

function selectTauntStunCompositionTarget(configuration, input, policyId) {
  const descriptor = Ensemble.createR376OpponentPolicyDescriptor({
    id: policyId,
    version: 'r376-taunt-stun-preference-composition-v1',
    seed: 82481,
    defaultProfile: {
      rotationSlots: ['Slash'],
      targetType: 'dyn_low'
    },
    configuration
  });
  const policy = descriptor.createPolicy();
  const selectedHandle = policy.selectAction(input);
  const selected = input.candidates.find(candidate => candidate.handle === selectedHandle);
  assert.ok(selected, policyId + ' must return one of the exact current candidate handles');
  return selected.target;
}

// R376 composes Stun focus/avoidance over the already narrowed Taunt subset.
// Without Taunt, focus must select the known stunned target and avoidance must
// select the known unstunned target.
{
  const input = makeTauntStunCompositionInput(
    { alive: true, hp: 220000, maxHP: 240000, tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt', stunTurns: 0 },
    { alive: true, hp: 100000, maxHP: 100000, tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null, stunTurns: 1 }
  );
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true
  }, input, 'r824-taunt-stun-base'), 'opponent:1');
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true,
    stunAwareTargetPreference: true
  }, input, 'r824-taunt-stun-focus-composed'), 'opponent:1',
  'Stun focus must not escape the current Taunt-preferred subset');
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true,
    stunAvoidanceTargetPreference: true
  }, input, 'r824-taunt-stun-avoidance-composed'), 'opponent:1',
  'Stun avoidance must operate only inside the Taunt-preferred subset');
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: false,
    stunAwareTargetPreference: true
  }, input, 'r824-stun-focus-without-taunt'), 'opponent:2',
  'without Taunt preference, Stun focus must still choose the known active Stun target');
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: false,
    stunAvoidanceTargetPreference: true
  }, input, 'r824-stun-avoidance-without-taunt'), 'opponent:1',
  'without Taunt preference, Stun avoidance must still exclude the known active Stun target');
}

// If every candidate inside the Taunt subset is stunned, R383 must retain that
// subset rather than escaping to a non-Taunter. A hostile/accessor-backed
// Stun counter is unknown, not active, and must likewise remain eligible.
{
  const stunnedTaunterInput = makeTauntStunCompositionInput(
    { alive: true, hp: 220000, maxHP: 240000, tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt', stunTurns: 1 },
    { alive: true, hp: 100000, maxHP: 100000, tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null, stunTurns: 0 }
  );
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true,
    stunAvoidanceTargetPreference: true
  }, stunnedTaunterInput, 'r824-stun-avoidance-taunt-fallback'), 'opponent:1',
  'when all Taunt-preferred candidates are stunned, avoidance must preserve the Taunt subset');

  let stunGetterCalls = 0;
  const taunterPublic = { alive: true, hp: 220000, maxHP: 240000, tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt' };
  Object.defineProperty(taunterPublic, 'stunTurns', {
    enumerable: true,
    get() {
      stunGetterCalls += 1;
      return 2;
    }
  });
  const unknownStunInput = makeTauntStunCompositionInput(
    taunterPublic,
    { alive: true, hp: 100000, maxHP: 100000, tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null, stunTurns: 0 }
  );
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true,
    stunAvoidanceTargetPreference: true
  }, unknownStunInput, 'r824-stun-avoidance-taunt-unknown-stun'), 'opponent:1',
  'accessor-backed unknown Stun must not remove the active Taunter from its preferred subset');
  assert.equal(stunGetterCalls, 0,
    'R376 target projection must not invoke caller-controlled Stun accessors');
}

// A positive timer is not sufficient by itself. The complete Engine tuple
// must be present, correctly typed and internally consistent before R376
// narrows the current legal targets to Taunters.
{
  const inactive = {
    alive: true, hp: 100000, maxHP: 100000,
    tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null
  };
  const malformedRows = [
    {
      label: 'missing fresh-owner-end latch',
      public: { alive: true, hp: 220000, maxHP: 240000, tauntTurnsRemaining: 1 }
    },
    {
      label: 'missing source tag',
      public: { alive: true, hp: 220000, maxHP: 240000,
        tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false }
    },
    {
      label: 'inactive clock with stale fresh-owner-end latch',
      public: { alive: true, hp: 220000, maxHP: 240000,
        tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: true, tauntSource: 'Taunt' }
    },
    {
      label: 'inactive clock with stale source',
      public: { alive: true, hp: 220000, maxHP: 240000,
        tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt' }
    },
    {
      label: 'unsupported source enum',
      public: { alive: true, hp: 220000, maxHP: 240000,
        tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false, tauntSource: 'Unknown' }
    },
    {
      label: 'malformed fresh-owner-end latch',
      public: { alive: true, hp: 220000, maxHP: 240000,
        tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: 1, tauntSource: 'Taunt' }
    },
    {
      label: 'timer outside the Engine duration range',
      public: { alive: true, hp: 220000, maxHP: 240000,
        tauntTurnsRemaining: 3, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt' }
    }
  ];
  const nonEnumerableTuple = {
    alive: true, hp: 220000, maxHP: 240000,
    tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false
  };
  Object.defineProperty(nonEnumerableTuple, 'tauntSource', {
    value: 'Taunt', enumerable: false
  });
  malformedRows.push({
    label: 'non-enumerable source tag',
    public: nonEnumerableTuple
  });
  const inheritedTuple = Object.create({
    tauntTurnsRemaining: 1,
    tauntSkipNextOwnerEnd: false,
    tauntSource: 'Taunt'
  });
  Object.assign(inheritedTuple, { alive: true, hp: 220000, maxHP: 240000 });
  malformedRows.push({
    label: 'inherited Taunt tuple',
    public: inheritedTuple
  });

  for (let index = 0; index < malformedRows.length; index += 1) {
    const row = malformedRows[index];
    const input = makeTauntStunCompositionInput(row.public, inactive);
    assert.equal(selectTauntStunCompositionTarget({
      tauntAwareTargetPreference: true
    }, input, 'r824-taunt-invalid-tuple-' + index), 'opponent:2',
    row.label + ' must not remove a legal non-Taunter from the candidate set');
  }

  const activeNullableSource = makeTauntStunCompositionInput({
    alive: true, hp: 220000, maxHP: 240000,
    tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false, tauntSource: null
  }, inactive);
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true
  }, activeNullableSource, 'r824-taunt-active-nullable-source'), 'opponent:1',
  'the Engine nullable_taunt_source contract permits an active tuple with no known source label');

  let sourceGetterCalls = 0;
  const accessorTuple = {
    alive: true, hp: 220000, maxHP: 240000,
    tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false
  };
  Object.defineProperty(accessorTuple, 'tauntSource', {
    enumerable: true,
    get() {
      sourceGetterCalls += 1;
      return 'Taunt';
    }
  });
  const accessorInput = makeTauntStunCompositionInput(accessorTuple, inactive);
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true
  }, accessorInput, 'r824-taunt-accessor-source'), 'opponent:2',
  'an accessor-backed source tag is unknown and must not confer a Taunt preference');
  assert.equal(sourceGetterCalls, 0,
    'R376 must not invoke an accessor while snapshotting the Taunt tuple');

  const freshRampage = makeTauntStunCompositionInput({
    alive: true, hp: 220000, maxHP: 240000,
    tauntTurnsRemaining: 2, tauntSkipNextOwnerEnd: true, tauntSource: 'Rampage Howl'
  }, inactive);
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true
  }, freshRampage, 'r824-taunt-fresh-rampage'), 'opponent:1',
  'a valid fresh Rampage Howl tuple remains active while its caster-end latch is set');

  const observedTuple = makeTauntStunCompositionInput({
    alive: true, hp: 220000, maxHP: 240000,
    tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false, tauntSource: 'Observed'
  }, inactive);
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true
  }, observedTuple, 'r824-taunt-observed-source'), 'opponent:1',
  'the Engine-supported Observed source enum remains a valid active Taunt tuple');
}

// Distinct Taunters must all remain in the Taunt-preferred subset. Ordinary
// target priors still rank only among those existing current legal candidates.
{
  const input = makeTauntStunCompositionInput({
    alive: true, hp: 220000, maxHP: 240000,
    tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt'
  }, {
    alive: true, hp: 100000, maxHP: 100000,
    tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null
  });
  input.observation.units.push({
    ref: 'opponent:3',
    side: 'opponent',
    public: {
      alive: true, hp: 190000, maxHP: 210000,
      tauntTurnsRemaining: 2, tauntSkipNextOwnerEnd: true, tauntSource: 'Rampage Howl'
    }
  });
  input.candidates.push({
    handle: 'candidate:2', skill: 'Slash', kind: 'atk', target: 'opponent:3'
  });
  assert.equal(selectTauntStunCompositionTarget({
    tauntAwareTargetPreference: true
  }, input, 'r824-taunt-simultaneous-casters'), 'opponent:3',
  'the policy keeps both active Taunters in its candidate subset, then applies its HP prior within that subset');
}

console.log(
  'R824 Taunt response lifecycle passed: the same verified owner Taunt candidate runs across 2 opponent-state worlds × 2 R376 policies; Taunt-aware response targets the active caster, the control targets lowest HP, and both return to lowest HP after the caster owner-action expiry; all 4 candidate-specific continuation receipts validate; synthetic-only.'
);
