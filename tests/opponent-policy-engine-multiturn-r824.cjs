'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');
const EngineSimulatorIdentity = global.__require('src/strategy/engine_simulator_identity.js');
const StrategicPolicy = global.__require('src/strategy/strategic_policy.js');

const DIGEST = value => String(value).repeat(64);
const actorId = 'ally-paladin-1';

/*
 * R173 currently has deterministic no-luck combat resolution. R376's st_rand
 * target policy uses a policy-seed/actor/ply/target-type decision key: paired
 * branches with the same policy seed and decision key reuse one variate, while
 * independent policy seeds can produce distinct target draws.
 */
const pairedRandomPolicyDescriptor = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-paired-random-target-policy',
  version: 'r376-st-rand-paired-decision-v2',
  seed: 82477,
  defaultProfile: {
    rotationSlots: ['Judgment Bash'],
    targetType: 'st_rand'
  }
});
const pairedRandomPolicy = pairedRandomPolicyDescriptor.createPolicy();
const pairedRandomInput = {
  ply: 6,
  observation: {
    perspective: { actorRef: 'self:1' },
    units: [
      {
        ref: 'self:1',
        side: 'self',
        public: { alive: true, hp: 100, maxHP: 100, class: 'Paladin', role: 'Warrior' }
      },
      {
        ref: 'opponent:1',
        side: 'opponent',
        public: { alive: true, hp: 80, maxHP: 100, class: 'Paladin', role: 'Warrior' }
      },
      {
        ref: 'opponent:2',
        side: 'opponent',
        public: { alive: true, hp: 60, maxHP: 100, class: 'Paladin', role: 'Warrior' }
      },
      {
        ref: 'opponent:3',
        side: 'opponent',
        public: { alive: true, hp: 40, maxHP: 100, class: 'Paladin', role: 'Warrior' }
      }
    ]
  },
  candidates: ['opponent:1', 'opponent:2', 'opponent:3'].map((target, index) => ({
    handle: 'candidate:' + index,
    skill: 'Judgment Bash',
    kind: 'attack',
    target
  }))
};
const pairedRandomBaseline = pairedRandomPolicy.snapshotState();
const pairedRandomRootA = pairedRandomPolicy.selectAction(pairedRandomInput);
const pairedRandomStateAfterRootA = pairedRandomPolicy.snapshotState();
pairedRandomPolicy.restoreState(pairedRandomBaseline);
const pairedRandomRootB = pairedRandomPolicy.selectAction(structuredClone(pairedRandomInput));
assert.equal(pairedRandomRootA, pairedRandomRootB,
  'the same st_rand actor/ply/target observation and restored policy state must reuse the same paired target draw');
assert.ok(pairedRandomInput.candidates.some(candidate => candidate.handle === pairedRandomRootA),
  'paired target selection must remain within the supplied legal candidate set');
assert.deepEqual(pairedRandomPolicy.snapshotState(), pairedRandomStateAfterRootA,
  'restored paired branches must finish with identical policy state');

const pairedRandomAlternateWorld = structuredClone(pairedRandomInput);
pairedRandomAlternateWorld.observation.units.find(unit => unit.ref === 'opponent:1').public.hp = 73;
pairedRandomAlternateWorld.observation.units.find(unit => unit.ref === 'opponent:2').public.hp = 51;
pairedRandomAlternateWorld.observation.units.find(unit => unit.ref === 'opponent:3').public.hp = 29;
pairedRandomPolicy.restoreState(pairedRandomBaseline);
const pairedRandomAlternateWorldChoice = pairedRandomPolicy.selectAction(pairedRandomAlternateWorld);
assert.equal(pairedRandomAlternateWorldChoice, pairedRandomRootA,
  'the same seeded actor/ply/target key must reuse its random variate across different world HP states with the same candidate identities');
assert.deepEqual(pairedRandomPolicy.snapshotState(), pairedRandomStateAfterRootA,
  'same-key paired decisions across distinct worlds must end with identical policy state');

const pairedRandomPermutedInput = structuredClone(pairedRandomInput);
pairedRandomPermutedInput.candidates = [
  pairedRandomInput.candidates[1],
  pairedRandomInput.candidates[2],
  pairedRandomInput.candidates[0]
];
pairedRandomPolicy.restoreState(pairedRandomBaseline);
const pairedRandomPermutedChoice = pairedRandomPolicy.selectAction(pairedRandomPermutedInput);
const originalSelectedTarget = pairedRandomInput.candidates.find(candidate =>
  candidate.handle === pairedRandomRootA)?.target;
const permutedSelectedTarget = pairedRandomPermutedInput.candidates.find(candidate =>
  candidate.handle === pairedRandomPermutedChoice)?.target;
assert.equal(permutedSelectedTarget, originalSelectedTarget,
  'the same seeded R376 decision must select the same target when the same legal set is enumerated in a different order');
assert.ok(pairedRandomPermutedInput.candidates.some(candidate =>
  candidate.handle === pairedRandomPermutedChoice),
  'permutation-invariant target selection must still return a handle from the current legal set');
assert.deepEqual(pairedRandomPolicy.snapshotState(), pairedRandomStateAfterRootA,
  'candidate enumeration order must not alter the paired policy state transition');

function makeSeededRandomTargetPolicy(seed) {
  return Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-seed-effective-target-policy-' + seed,
    version: 'r376-st-rand-seed-effective-v1',
    seed,
    defaultProfile: {
      rotationSlots: ['Judgment Bash'],
      targetType: 'st_rand'
    }
  });
}
const seedOneDescriptor = makeSeededRandomTargetPolicy(1);
const seedTwoDescriptor = makeSeededRandomTargetPolicy(2);
assert.notEqual(seedOneDescriptor.configSha256, seedTwoDescriptor.configSha256,
  'different target RNG seeds must have distinct immutable R376 policy identities');
const seedOneChoice = seedOneDescriptor.createPolicy().selectAction(structuredClone(pairedRandomInput));
const seedTwoChoice = seedTwoDescriptor.createPolicy().selectAction(structuredClone(pairedRandomInput));
assert.equal(seedOneChoice, 'candidate:1',
  'the seeded R376 target stream must use the configured seed for the first paired fixture');
assert.equal(seedTwoChoice, 'candidate:2',
  'a distinct configured seed must produce its independently seeded target draw');
assert.notEqual(seedOneChoice, seedTwoChoice,
  'different immutable policy seeds must not silently reuse identical st_rand target choices');

function fighter(id, side, position, attackEquipment, hp, defenseCore = 5) {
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
    defenseCore,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

function makeScenario(scenarioId, enemyAttackEquipment, enemyHpOffset, targetPolicyCombat = false) {
  const initialState = [];
  const initiativeOrder = [];

  for (let position = 1; position <= 5; position += 1) {
    const allyId = 'ally-paladin-' + position;
    const enemyId = 'enemy-paladin-' + position;
    // Keep the designated controlled actor alive through the opening
    // enemy cycle so a later same-actor decision can be receipted. The
    // remaining team and enemy HP stay near the original low-HP fixture scale,
    // so surviving attacks reach a real terminal outcome within 32 plies.
    const allyHp = targetPolicyCombat
      ? (position === 1 ? 75000 : position === 2 ? 100 : 0)
      : (position <= 2 ? 80 + position * 10 : 0);
    // The target-policy Engine test needs the profiled foe to survive root
    // Slash and needs enough foe damage to terminate within 32 plies.
    // Keep these artificial combat stats isolated from the established R377
    // teammate-policy fixture, whose original low-HP/defense inputs remain.
    const enemyHp = targetPolicyCombat && position === 1 ? 5000
      : position <= 3 ? 100 + position * 10 + enemyHpOffset : 0;
    const enemyDefenseCore = targetPolicyCombat && position <= 3 ? 12500 : 5;

    initialState.push(fighter(allyId, 'ally', position, 0, allyHp));
    initialState.push(fighter(enemyId, 'enemy', position, enemyAttackEquipment, enemyHp, enemyDefenseCore));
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
  makeScenario('r824-world-standard', 0, 0, true),
  makeScenario('r824-world-heavy-gear', 350, 75, true)
];
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic legal-action envelope; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';
const rootSkill = 'Slash';
const opponentSkill = 'Judgment Bash';

function createTestLocalLegalActionsProvider() {
  const declaredSkillNames = runner.listCatalogAttackSkills('Paladin');
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills('Paladin');
  assert.ok(declaredSkillNames.includes(rootSkill));
  assert.ok(declaredSkillNames.includes(opponentSkill));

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
    // Preserve the exact verified root candidate set (Slash), while giving
    // the simulated foe self:1 the same declared Judgment Bash slot used by
    // the R378 target-policy fixture. Other actors share that response slot.
    const actionSkill = String(currentActorId) === actorId ? rootSkill : opponentSkill;
    const excludedSkills = declaredSkillNames
      .filter(skillName => skillName !== actionSkill)
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: 'test_fixture_inventory_exclusion',
        reason: 'This actor fixture exposes only its selected synthetic attack slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const actions = eligibleTargetIds.map(targetId => ({
      actionId: 'r824-test-only:' + context.scenarioId + ':' + currentActorId + ':' + targetId,
      actorId: String(currentActorId),
      skill: actionSkill,
      kind: 'atk',
      targetId,
      turnBonus: 1,
      ...(actionSkill === opponentSkill ? {
        tokenTransition: {
          cost: 5,
          gain: 0,
          max: roster.find(unit => String(unit.id) === String(currentActorId)).tokensMax,
          costPhase: 'after_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        },
        tokenTransitionEvidence: FIXTURE_EVIDENCE
      } : {})
    }));

    return {
      complete: true,
      evidence: FIXTURE_EVIDENCE,
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleTargetIds,
        excludedUnits,
        declaredSkillNames,
        skillNames: [actionSkill],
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

// The existing R377 teammate-policy contrast and capacity probe retain the
// original low-HP / defenseCore fixture. Only the R378 target-policy Engine
// regression uses the longer-lived targetPolicyCombat scenarios above.
const hybridScenarios = [
  makeScenario('r824-hybrid-world-standard', 0, 0),
  makeScenario('r824-hybrid-world-heavy-gear', 350, 75)
];
const hybridRootProvided = legalActionsProvider(
  structuredClone(hybridScenarios[0].initialState),
  actorId,
  { scenarioId: hybridScenarios[0].scenarioId, phase: 'r377_hybrid_root_preflight' }
);
assert.equal(hybridRootProvided.complete, true);
const hybridRootCandidates = runner.validateActionSet(
  hybridScenarios[0].initialState,
  actorId,
  hybridRootProvided
);
assert.equal(hybridRootCandidates.length, rootCandidates.length);
assert.deepEqual(
  hybridRootCandidates.map(row => runner.counterfactualActionExecutionKey(row)),
  rootCandidates.map(row => runner.counterfactualActionExecutionKey(row))
);
const hybridDecisionPointIdentity = {
  ...decisionPointIdentity,
  rootStateSha256: runner.hashJson(hybridScenarios[0].initialState),
  candidateSetSha256: runner.hashJson(hybridRootCandidates),
  candidateCount: hybridRootCandidates.length
};
const hybridWorlds = hybridScenarios.map((scenario, index) => ({
  worldId: index === 0
    ? 'r824-opponent-state-standard' : 'r824-opponent-state-heavy-gear',
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-hybrid-opponent-state-world-' + index,
  evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
}));
const legalActionProviderIdentity = {
  id: 'r824-test-local-synthetic-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({ id: 'test-local-synthetic-legal-actions', evidence: FIXTURE_EVIDENCE })
};
// A paired seat swap holds fighter identities, statistics, initiative,
// random-policy seed and the exact own root-action set constant. Only literal
// ally/enemy labels are inverted; perspective follows the same root actor.
// R173's combat resolution is deterministic/no-luck, so common random numbers
// apply here to the seeded R376 st_rand continuation policy, not combat RNG.
const seatSwapBaseScenario = makeScenario('r824-seat-swap-paired-world', 0, 0);
const seatSwapDescriptor = makeSeededRandomTargetPolicy(82477);

function createSeatSwapRun(perspectiveSide) {
  const scenario = structuredClone(seatSwapBaseScenario);
  if (perspectiveSide === 'enemy') {
    for (const unit of scenario.initialState) {
      unit.side = unit.side === 'ally' ? 'enemy' : 'ally';
    }
  }
  assert.equal(
    scenario.initialState.find(unit => String(unit.id) === actorId).side,
    perspectiveSide,
    'the same controlled root actor must follow the swapped perspective'
  );
  assert.equal(scenario.randomSeed, seatSwapBaseScenario.randomSeed,
    'paired seat swaps must retain the same scenario seed metadata');

  const policy = seatSwapDescriptor.createPolicy();
  const policyChoices = [];
  const opponentPolicy = (actions, context) => {
    const input = context.actorObservableInput;
    assert.ok(input && Array.isArray(input.candidates),
      'R173 must pass the actor-observable response candidates to the opponent policy');
    const selectedHandle = policy.selectAction(input);
    const selectedCandidate = input.candidates.find(candidate =>
      candidate.handle === selectedHandle);
    assert.ok(selectedCandidate,
      'the seeded R376 response must choose a candidate from this branch legal set');
    const selectedIndex = Number(selectedHandle.slice('candidate:'.length));
    const selectedAction = actions[selectedIndex];
    assert.ok(selectedAction
        && String(selectedAction.skill) === String(selectedCandidate.skill),
      'the selected R376 handle must map to the same indexed provider action');
    policyChoices.push({
      ply: input.ply,
      actorRef: input.observation.perspective.actorRef,
      candidateTargets: actions.map(action => String(action.targetId)).sort(),
      selectedTarget: String(selectedAction.targetId)
    });
    return selectedAction;
  };
  opponentPolicy.snapshotState = () => policy.snapshotState();
  opponentPolicy.restoreState = snapshot => policy.restoreState(snapshot);

  const result = runner.runCounterfactualActionComparison({
    scenarios: [scenario],
    legalActionsProvider,
    opponentPolicy,
    opponentPolicyId: seatSwapDescriptor.id,
    opponentPolicyVersion: seatSwapDescriptor.version,
    opponentPolicyConfigHash: seatSwapDescriptor.configSha256,
    legalActionProviderId: legalActionProviderIdentity.id,
    legalActionProviderConfigHash: legalActionProviderIdentity.configSha256,
    continuationPolicy: 'material_baseline',
    informationMode: 'full_information_diagnostic',
    perspectiveSide,
    searchPlies: 2,
    nodeBudget: 16,
    maxPlies: 32,
    maxCandidates: 3,
    maxTotalBranches: 3
  });
  return { result, policyChoices };
}

const allyPerspectiveSeatSwap = createSeatSwapRun('ally');
const enemyPerspectiveSeatSwap = createSeatSwapRun('enemy');
assert.deepEqual(
  allyPerspectiveSeatSwap.result.decisions[0].rootLegalActions,
  enemyPerspectiveSeatSwap.result.decisions[0].rootLegalActions,
  'literal side inversion must preserve the exact verified own root-action set'
);
assert.deepEqual(
  allyPerspectiveSeatSwap.result.decisions[0].rootActionSet.actionKeys,
  enemyPerspectiveSeatSwap.result.decisions[0].rootActionSet.actionKeys,
  'paired seat swaps must preserve every root action execution key'
);
assert.deepEqual(
  allyPerspectiveSeatSwap.policyChoices,
  enemyPerspectiveSeatSwap.policyChoices,
  'the same seeded R376 actor/ply/target decision keys must reuse the same target draws after the seat swap'
);
function comparableSeatSwapOutcome(result, perspectiveSide) {
  const branchRows = new Map(result.rows.map(row => [row.actionKey, row]));
  return result.decisions[0].rankedActions.map(row => {
    const branch = branchRows.get(row.actionKey);
    assert.ok(branch, 'each ranked root action must have one matching terminal branch row');
    return {
      actionKey: row.actionKey,
      terminalUtility: row.terminalUtility,
      perspectiveWinner: branch.draw === true
        ? 'draw'
        : branch.winnerSide === perspectiveSide ? 'self' : 'opponent',
      draw: branch.draw,
      outcomeKnown: branch.outcomeKnown,
      terminalReason: branch.terminalReason,
      actionCount: row.actionCount,
      branchTraceComplete: row.branchTraceComplete
    };
  });
}
assert.deepEqual(
  comparableSeatSwapOutcome(allyPerspectiveSeatSwap.result, 'ally'),
  comparableSeatSwapOutcome(enemyPerspectiveSeatSwap.result, 'enemy'),
  'each forced root candidate must retain the same perspective-relative multi-turn outcome under seat swap'
);
assert.equal(allyPerspectiveSeatSwap.result.decisions[0].perspectiveSide, 'ally');
assert.equal(enemyPerspectiveSeatSwap.result.decisions[0].perspectiveSide, 'enemy');
assert.equal(allyPerspectiveSeatSwap.result.decisions[0].rankedActions.length, 3);
assert.equal(enemyPerspectiveSeatSwap.result.decisions[0].rankedActions.length, 3);

const observedTargetCandidates = [
  { key: 'ally-paladin-1', hp: 75000, slot: 1, role: 'Paladin' },
  { key: 'ally-paladin-2', hp: 100, slot: 2, role: 'Paladin' }
];
const observedTargetCandidateSetSha256 = runner.hashJson(observedTargetCandidates);
const observedTimeoutTargetTrace = Array.from({ length: 4 }, (_unused, index) => {
  const turnNo = 12 + index;
  const targetKey = index % 2 === 0
    ? 'ally-paladin-2' : 'ally-paladin-1';
  return {
    explicitTimeoutMessage: true,
    controllerEvidence: 'explicit_same_actor_same_turn_timeout_message',
    matchId: 'r824-synthetic-target-policy-match',
    actorId: 'r824-synthetic-enemy-actor',
    timeoutActorId: 'r824-synthetic-enemy-actor',
    turnNo,
    timeoutTurnNo: turnNo,
    timeoutLogId: 1800 + index * 2,
    logId: 1801 + index * 2,
    timestamp: 5000 + index,
    actorClass: 'Paladin',
    mode: 'team',
    // This observed response skill is available to the simulated foe
    // actor; the controlled root actor retains its distinct Slash candidate.
    skillName: 'Judgment Bash',
    tokensBefore: 100,
    resourceBefore: 100,
    resourceMax: 100,
    kind: 'atk',
    targetId: targetKey,
    targetObservation: {
      schema: 'veyra.r378.observed_target_decision.v1',
      candidateSetSha256: observedTargetCandidateSetSha256,
      candidates: observedTargetCandidates,
      targetKey
    }
  };
});
const makeObservedTargetPolicySet = idPrefix =>
  Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix,
    actorRef: 'self:1',
    traceRows: observedTimeoutTargetTrace,
    sourceEvidenceRef: 'fixture://r824-engine-multiturn-observed-target-policy',
    sourceEvidenceSha256: DIGEST('7'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 2000, turnNo: 20, timestamp: 6000 },
    side: 'foe',
    // The source trace maps only to self:1; all other synthetic teammates
    // retain the same explicit default in both compared policy sets.
    defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
  });
const lowestTargetPolicySet = makeObservedTargetPolicySet(
  'r824-engine-multiturn-r378-target-low'
);
const highestTargetPolicySet = makeObservedTargetPolicySet(
  'r824-engine-multiturn-r378-target-high'
);
for (const policySet of [lowestTargetPolicySet, highestTargetPolicySet]) {
  assert.equal(policySet.targetBehavior.status, 'observed_target_rule_alternatives');
  assert.equal(policySet.inference.targetPolicyAlternativeCount, 7);
  assert.equal(policySet.worldProbabilitiesAssigned, false);
}
const lowestTargetHypothesis = lowestTargetPolicySet.hypotheses.find(hypothesis =>
  hypothesis.targetType === 'st_low'
    && JSON.stringify(hypothesis.rotationSlots) === JSON.stringify(['Judgment Bash'])
);
const highestTargetHypothesis = highestTargetPolicySet.hypotheses.find(hypothesis =>
  hypothesis.targetType === 'st_high'
    && JSON.stringify(hypothesis.rotationSlots) === JSON.stringify(['Judgment Bash'])
);
assert.ok(lowestTargetHypothesis && highestTargetHypothesis,
  'R378 must expose both legacy target-rule alternatives for the inferred rotation');
const lowestTargetPolicy = lowestTargetPolicySet.policies[lowestTargetHypothesis.hypothesisIndex];
const highestTargetPolicy = highestTargetPolicySet.policies[highestTargetHypothesis.hypothesisIndex];
assert.equal(lowestTargetPolicy.version, 'r378-observed-timeout-ai-behavior-hypotheses-v5');
assert.equal(highestTargetPolicy.version, 'r378-observed-timeout-ai-behavior-hypotheses-v5');

const lowestTargetSelections = [];
const highestTargetSelections = [];
const lowestPolicyInstancesCreated = [];
const highestPolicyInstancesCreated = [];
function trackTargetPolicy(descriptor, observations, createdInstances) {
  let nextPolicyInstanceId = 0;
  return Object.freeze({
    id: descriptor.id,
    version: descriptor.version,
    configSha256: descriptor.configSha256,
    createPolicy() {
      const delegate = descriptor.createPolicy();
      const policyInstanceId = descriptor.id + ':instance:' + String(++nextPolicyInstanceId);
      createdInstances.push(policyInstanceId);
      let decisionsSinceRestore = 0;
      const initialDelegateStateSha256 = runner.hashJson(delegate.snapshotState());
      return {
        id: delegate.id,
        version: delegate.version,
        configSha256: delegate.configSha256,
        selectAction(input) {
          const branchDecisionOrdinal = decisionsSinceRestore;
          const stateBeforeSha256 = runner.hashJson(delegate.snapshotState());
          const selectedHandle = delegate.selectAction(input);
          const actorRef = input.observation.perspective.actorRef;
          const actor = input.observation.units.find(unit => unit.ref === actorRef);
          const selected = input.candidates.find(candidate => candidate.handle === selectedHandle);
          const state = delegate.snapshotState();
          observations.push({
            policyInstanceId,
            branchDecisionOrdinal,
            stateBeforeSha256,
            initialDelegateStateSha256,
            ply: input.ply,
            actorRef,
            observationSha256: runner.hashJson(input.observation),
            actorHp: actor?.public?.hp,
            actorAlive: actor?.public?.alive,
            targetType: state.actors?.[actorRef]?.targetType,
            candidateTargets: input.candidates.map(candidate => candidate.target).sort(),
            selectedHandle,
            selectedTarget: selected?.target
          });
          decisionsSinceRestore += 1;
          return selectedHandle;
        },
        snapshotState() {
          return {
            delegate: delegate.snapshotState(),
            decisionsSinceRestore
          };
        },
        restoreState(snapshot) {
          assert.ok(snapshot && Number.isSafeInteger(snapshot.decisionsSinceRestore),
            'R824 stateful target policy must restore its branch-local decision counter');
          delegate.restoreState(snapshot.delegate);
          decisionsSinceRestore = snapshot.decisionsSinceRestore;
        }
      };
    }
  });
}
const trackedLowestTargetPolicy = trackTargetPolicy(
  lowestTargetPolicy, lowestTargetSelections, lowestPolicyInstancesCreated
);
const trackedHighestTargetPolicy = trackTargetPolicy(
  highestTargetPolicy, highestTargetSelections, highestPolicyInstancesCreated
);

const result = Ensemble.runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies: [trackedLowestTargetPolicy, trackedHighestTargetPolicy],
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
  maxTotalBranches: 256,
  enableCellResultCache: true,
  cellResultCacheMaxEntries: 8,
  cellResultCacheMaxBytes: 67108864
});

assert.equal(result.diagnostics.performance.cellResultCache.enabled, true);
assert.equal(result.diagnostics.performance.cellResultCache.hits, 0);
assert.equal(result.diagnostics.performance.cellResultCache.misses, 4);
assert.equal(result.diagnostics.performance.cellResultCache.stored, 4);
assert.equal(result.diagnostics.performance.workload.computedCellCount, 4);

const policySelectionCountsBeforeReplay = {
  low: lowestTargetSelections.length,
  high: highestTargetSelections.length
};
const policyFactoryCountsBeforeReplay = {
  low: lowestPolicyInstancesCreated.length,
  high: highestPolicyInstancesCreated.length
};
const cachedReplay = Ensemble.runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies: [trackedLowestTargetPolicy, trackedHighestTargetPolicy],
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
  maxTotalBranches: 256,
  enableCellResultCache: true,
  cellResultCacheMaxEntries: 8,
  cellResultCacheMaxBytes: 67108864
});
assert.equal(cachedReplay.diagnostics.performance.cellResultCache.hits, 4);
assert.equal(cachedReplay.diagnostics.performance.cellResultCache.misses, 0);
assert.equal(cachedReplay.diagnostics.performance.cellResultCache.stored, 0);
assert.equal(cachedReplay.diagnostics.performance.workload.cachedCellCount, 4);
assert.equal(cachedReplay.diagnostics.performance.workload.computedCellCount, 0);
assert.ok(cachedReplay.diagnostics.cells.every(cell => cell.cacheStatus === 'hit'));
assert.strictEqual(cachedReplay.evaluation.worldCells[0], result.evaluation.worldCells[0],
  'an exact repeated schedule must reuse the immutable cell and its same-process receipt identities');
assert.deepEqual(
  cachedReplay.evaluation.worldCells.map(cell => cell.candidateOutcomes.map(row => row.trajectorySha256)),
  result.evaluation.worldCells.map(cell => cell.candidateOutcomes.map(row => row.trajectorySha256))
);
assert.deepEqual(policySelectionCountsBeforeReplay, {
  low: lowestTargetSelections.length,
  high: highestTargetSelections.length
}, 'an exact cache hit must not mutate any stateful opponent policy');
assert.deepEqual(policyFactoryCountsBeforeReplay, {
  low: lowestPolicyInstancesCreated.length,
  high: highestPolicyInstancesCreated.length
}, 'an exact cache hit must not recreate stateful opponent policy instances');
assert.equal(Object.isFrozen(result.evaluation.worldCells[0]), true,
  'cache-backed completed cells must be immutable');
assert.equal(Object.isFrozen(result.evaluation.worldCells[0].candidateOutcomes), true,
  'cache-backed candidate outcome arrays must be immutable');

function runCacheRevision(revisedWorlds, label) {
  assert.equal(revisedWorlds[0].worldId, worlds[0].worldId,
    label + ' fixture must retain worldId while revising one opponent dimension');
  const revisionRun = Ensemble.runOpponentPolicyEnsemble({
    worlds: revisedWorlds,
    opponentPolicies: [trackedLowestTargetPolicy, trackedHighestTargetPolicy],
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
    maxTotalBranches: 256,
    enableCellResultCache: true,
    cellResultCacheMaxEntries: 8,
    cellResultCacheMaxBytes: 67108864
  });
  assert.equal(revisionRun.diagnostics.performance.cellResultCache.hits, 0,
    label + ' revision under the same worldId must not reuse old result cells');
  assert.equal(revisionRun.diagnostics.performance.cellResultCache.misses, 4);
  assert.equal(revisionRun.diagnostics.performance.cellResultCache.stored, 4);
  assert.equal(revisionRun.diagnostics.performance.workload.computedCellCount, 4);
  assert.ok(revisionRun.diagnostics.performance.cellResultCache.entryCount <= 8,
    label + ' must respect the configured entry bound');
  assert.ok(revisionRun.diagnostics.performance.cellResultCache.estimatedBytes <= 67108864,
    label + ' must respect the configured byte bound');
  return revisionRun;
}

const changedOpponentHpWorlds = worlds.map((world, index) => index === 0 ? ({
  ...world,
  scenario: {
    ...world.scenario,
    initialState: world.scenario.initialState.map(unit => String(unit.id) === 'enemy-paladin-1'
      ? { ...unit, hp: unit.hp - 1 }
      : unit)
  }
}) : world);
runCacheRevision(changedOpponentHpWorlds, 'opponent HP/state');

const changedOpponentEquipmentWorlds = worlds.map((world, index) => index === 0 ? ({
  ...world,
  scenario: {
    ...world.scenario,
    initialState: world.scenario.initialState.map(unit => String(unit.id) === 'enemy-paladin-1'
      ? { ...unit, attackEquipment: unit.attackEquipment + 1 }
      : unit)
  }
}) : world);
const equipmentRevisionRun = runCacheRevision(
  changedOpponentEquipmentWorlds, 'opponent equipment contribution'
);
assert.ok(equipmentRevisionRun.diagnostics.performance.cellResultCache.evictions >= 4,
  'the bounded LRU must evict prior completed cells when the new complete revision no longer fits');
assert.equal(equipmentRevisionRun.diagnostics.performance.cellResultCache.entryCount, 8,
  'the LRU must remain at or below its configured maximum entry count');

const changedSourceMatchWorlds = worlds.map((world, index) => index === 0 ? ({
  ...world,
  scenario: {
    ...world.scenario,
    sourceMatchId: world.scenario.sourceMatchId + '-cache-revision'
  }
}) : world);
runCacheRevision(changedSourceMatchWorlds, 'source match identity');

const changedScenarioRandomSeedWorlds = worlds.map((world, index) => index === 0 ? ({
  ...world,
  scenario: {
    ...world.scenario,
    randomSeed: world.scenario.randomSeed + 1
  }
}) : world);
runCacheRevision(changedScenarioRandomSeedWorlds, 'scenario randomization seed');

// R824 resumable schedule contract: a page may reserve only one full root
// candidate set, and failed/deferred cells must remain in a verifiable cursor.
// This exercises the maintained scheduler rather than a test-only model.
const schedulerProviderId = 'r824-scheduler-transient-legal-actions';
const schedulerProviderIdentity = {
  id: schedulerProviderId,
  version: 'v1',
  configSha256: runner.hashJson({
    id: schedulerProviderId,
    behavior: 'one transient failure for first scheduled world cell'
  })
};
let schedulerTransientFailurePending = true;
const schedulerTransientProvider = (roster, currentActorId, context = {}) => {
  if (schedulerTransientFailurePending
      && context.scenarioId === worlds[0].scenario.scenarioId) {
    schedulerTransientFailurePending = false;
    const error = new Error('R824 synthetic transient scheduled-cell failure');
    error.code = 'R824_TEST_TRANSIENT_SCHEDULE_FAILURE';
    throw error;
  }
  return legalActionsProvider(roster, currentActorId, context);
};
const schedulerPageArgs = {
  worlds,
  opponentPolicies: [trackedLowestTargetPolicy, trackedHighestTargetPolicy],
  legalActionsProvider: schedulerTransientProvider,
  verifiedRootLegalActions: rootCandidates,
  verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity: schedulerProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  // One complete root-candidate set per page. The schedule still selects all
  // four cells, so the remaining three must be represented as pending work.
  maxTotalBranches: rootCandidates.length,
  enableCellResultCache: false
};
const runSchedulerPage = (resumeCursor, revisedWorlds = worlds) =>
  Ensemble.runOpponentPolicyEnsemble({
    ...schedulerPageArgs,
    worlds: revisedWorlds,
    ...(resumeCursor ? { resumeCursor } : {})
  });
const firstSchedulerPage = runSchedulerPage(null);
const firstSchedulerSchedule = firstSchedulerPage.diagnostics.performance.schedule;
const firstSchedulerExpectedKeys = [
  [worlds[0], trackedLowestTargetPolicy],
  [worlds[1], trackedHighestTargetPolicy],
  [worlds[0], trackedHighestTargetPolicy],
  [worlds[1], trackedLowestTargetPolicy]
].map(([world, policy]) => JSON.stringify([
  world.worldId, policy.id, policy.version, policy.configSha256
]));
assert.equal(schedulerTransientFailurePending, false,
  'the first selected cell must consume the one-shot transient provider failure');
assert.equal(firstSchedulerPage.diagnostics.cells.length, 1);
assert.equal(firstSchedulerPage.diagnostics.cells[0].status, 'omitted');
assert.equal(firstSchedulerPage.diagnostics.cells[0].cellKey, firstSchedulerExpectedKeys[0]);
assert.equal(firstSchedulerPage.diagnostics.performance.workload.omittedCellCount, 1);
assert.equal(firstSchedulerPage.diagnostics.performance.workload.completedCellCount, 0);
assert.equal(firstSchedulerSchedule.branchBudgetUsed, rootCandidates.length);
assert.equal(firstSchedulerSchedule.branchBudgetDeferredCellCount, 3);
assert.deepEqual(firstSchedulerSchedule.pendingCellKeys, firstSchedulerExpectedKeys);
assert.ok(firstSchedulerSchedule.nextCursor,
  'a failed plus branch-budget-deferred page must return a resume cursor');
assert.equal(firstSchedulerSchedule.exhausted, false);

// Cursor integrity and schedule identity must be checked before any resumed
// simulation can run.
const tamperedSchedulerCursor = {
  ...firstSchedulerSchedule.nextCursor,
  checkpointSha256: DIGEST('f')
};
assert.throws(
  () => runSchedulerPage(tamperedSchedulerCursor),
  error => error?.code === 'R824_SCHEDULE_CURSOR_INVALID',
  'a cursor whose checkpoint digest no longer matches its position/pending set must be rejected'
);
const revisedSchedulerWorlds = worlds.map((world, index) => index === 0 ? ({
  ...world,
  scenario: {
    ...world.scenario,
    randomSeed: world.scenario.randomSeed + 1
  }
}) : world);
assert.throws(
  () => runSchedulerPage(firstSchedulerSchedule.nextCursor, revisedSchedulerWorlds),
  error => error?.code === 'R824_SCHEDULE_CURSOR_INPUT_MISMATCH',
  'a resume cursor must not cross into a changed source-world scenario/randomization schedule'
);

// Every subsequent page retains the same schedule identity and one-cell
// branch cap. It retries the first failed cell before draining deferred cells.
const resumedSchedulerCompletedKeys = [];
const resumedSchedulerAttemptCounts = new Map([
  [firstSchedulerPage.diagnostics.cells[0].cellKey, 1]
]);
let schedulerCursor = firstSchedulerSchedule.nextCursor;
let schedulerResumePageCount = 0;
while (schedulerCursor) {
  assert.ok(schedulerResumePageCount < 4,
    'four scheduled cells must drain in four bounded resume pages');
  const page = runSchedulerPage(schedulerCursor);
  const schedule = page.diagnostics.performance.schedule;
  assert.equal(schedule.attemptedCellCount, 1);
  assert.equal(schedule.branchBudgetUsed, rootCandidates.length);
  assert.equal(schedule.retryCellCount, 4 - schedulerResumePageCount);
  assert.equal(schedule.branchBudgetDeferredCellCount, 3 - schedulerResumePageCount);
  assert.equal(page.diagnostics.cells.length, 1);
  assert.equal(page.diagnostics.cells[0].status, 'complete');
  assert.equal(page.evaluation.worldCells.length, 1);
  const completedKey = page.diagnostics.cells[0].cellKey;
  assert.equal(completedKey, firstSchedulerExpectedKeys[schedulerResumePageCount]);
  assert.ok(!resumedSchedulerCompletedKeys.includes(completedKey),
    'a completed world-policy cell must not be replayed by a later cursor page');
  resumedSchedulerCompletedKeys.push(completedKey);
  resumedSchedulerAttemptCounts.set(
    completedKey,
    (resumedSchedulerAttemptCounts.get(completedKey) || 0) + 1
  );
  assert.equal(schedule.pendingCellKeys.length, 3 - schedulerResumePageCount);
  assert.equal(schedule.exhausted, schedule.nextCursor === null);
  schedulerCursor = schedule.nextCursor;
  schedulerResumePageCount += 1;
}
assert.equal(schedulerResumePageCount, 4);
assert.deepEqual(resumedSchedulerCompletedKeys, firstSchedulerExpectedKeys);
assert.deepEqual([...resumedSchedulerAttemptCounts.entries()], [
  [firstSchedulerExpectedKeys[0], 2],
  [firstSchedulerExpectedKeys[1], 1],
  [firstSchedulerExpectedKeys[2], 1],
  [firstSchedulerExpectedKeys[3], 1]
], 'the failed first cell is retried once; successful cells are completed once only');


const changedCachePolicySet = [
  Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-cache-policy-low-revision',
    version: 'r376-cache-policy-revision-v1',
    seed: 83431,
    defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
  }),
  Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-cache-policy-high-revision',
    version: 'r376-cache-policy-revision-v1',
    seed: 83432,
    defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_high' }
  })
];
const policyIdentityCacheRevision = Ensemble.runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies: changedCachePolicySet,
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
  maxTotalBranches: 256,
  enableCellResultCache: true,
  cellResultCacheMaxEntries: 8,
  cellResultCacheMaxBytes: 67108864
});
assert.equal(policyIdentityCacheRevision.diagnostics.performance.cellResultCache.hits, 0,
  'changed opponent-policy IDs, versions and seed/config digests must not reuse old result cells');
assert.equal(policyIdentityCacheRevision.diagnostics.performance.cellResultCache.misses, 4);
assert.equal(policyIdentityCacheRevision.diagnostics.performance.workload.computedCellCount, 4);

const transientCacheProviderIdentity = {
  id: 'r824-cache-transient-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-cache-transient-legal-actions',
    scenarioId: worlds[0].scenario.scenarioId,
    transientFailure: 'first provider call only'
  })
};
let failFirstCacheCell = true;
const transientCacheLegalActionsProvider = (roster, currentActorId, context = {}) => {
  if (failFirstCacheCell && context.scenarioId === worlds[0].scenario.scenarioId) {
    failFirstCacheCell = false;
    throw new Error('R824 synthetic transient legal-action provider failure');
  }
  return legalActionsProvider(roster, currentActorId, context);
};
const transientCacheFailureRun = Ensemble.runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies: [trackedLowestTargetPolicy, trackedHighestTargetPolicy],
  legalActionsProvider: transientCacheLegalActionsProvider,
  verifiedRootLegalActions: rootCandidates,
  verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity: transientCacheProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256,
  enableCellResultCache: true,
  cellResultCacheMaxEntries: 8,
  cellResultCacheMaxBytes: 67108864
});
assert.equal(transientCacheFailureRun.diagnostics.performance.workload.omittedCellCount, 1,
  'the fixture must produce one transiently failed world-policy cell');
assert.equal(transientCacheFailureRun.diagnostics.performance.cellResultCache.hits, 0);
assert.equal(transientCacheFailureRun.diagnostics.performance.cellResultCache.misses, 4);
assert.equal(transientCacheFailureRun.diagnostics.performance.cellResultCache.stored, 3,
  'only the three completed cells may enter the cache');

const transientCacheRetryRun = Ensemble.runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies: [trackedLowestTargetPolicy, trackedHighestTargetPolicy],
  legalActionsProvider: transientCacheLegalActionsProvider,
  verifiedRootLegalActions: rootCandidates,
  verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity: transientCacheProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256,
  enableCellResultCache: true,
  cellResultCacheMaxEntries: 8,
  cellResultCacheMaxBytes: 67108864
});
assert.equal(transientCacheRetryRun.diagnostics.performance.workload.omittedCellCount, 0);
assert.equal(transientCacheRetryRun.evaluation.worldCells.length, 4);
assert.equal(transientCacheRetryRun.diagnostics.performance.cellResultCache.hits, 3,
  'the three previously complete cells should be reusable on retry');
assert.equal(transientCacheRetryRun.diagnostics.performance.cellResultCache.misses, 1,
  'the previously omitted cell must be recomputed rather than served from cache');
assert.equal(transientCacheRetryRun.diagnostics.performance.cellResultCache.stored, 1,
  'the retried cell should only be stored after it completes the full candidate set');
assert.equal(transientCacheRetryRun.diagnostics.performance.workload.computedCellCount, 1);

assert.equal(
  result.evaluation.worldCells.length,
  4,
  'R824 Engine rollout omitted one or more world/policy cells: '
    + JSON.stringify(result.diagnostics.cells)
);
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
  }) === receipt));
assert.equal(result.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  integrationReceipts.length);

const sameWorldCells = result.evaluation.worldCells.filter(cell =>
  cell.worldId === 'r824-opponent-state-standard');
assert.equal(sameWorldCells.length, 2);
const targetComparedCandidateIndex = 1;
// Root candidate 0 targets enemy-paladin-1, the designated response actor.
// Candidate 1 targets enemy-paladin-2 and leaves enemy-paladin-1 alive.
assert.equal(rootCandidates[targetComparedCandidateIndex].targetId, 'enemy-paladin-2');
assert.notEqual(
  sameWorldCells[0].candidateOutcomes[targetComparedCandidateIndex].trajectorySha256,
  sameWorldCells[1].candidateOutcomes[targetComparedCandidateIndex].trajectorySha256,
  'R378 target alternatives must diverge for the same forced root candidate while the designated responder remains alive'
);
function findSameStateTargetSelectionDifference(lowRows, highRows) {
  for (const low of lowRows) {
    if (low.actorRef !== 'self:1' || low.actorAlive !== true
        || !(low.actorHp > 0) || low.targetType !== 'st_low'
        || !low.selectedTarget || low.candidateTargets.length < 2) continue;
    const high = highRows.find(row =>
      row.actorRef === 'self:1'
        && row.actorAlive === true
        && row.actorHp === low.actorHp
        && row.ply === low.ply
        && row.observationSha256 === low.observationSha256
        && row.targetType === 'st_high'
        && JSON.stringify(row.candidateTargets) === JSON.stringify(low.candidateTargets)
        && row.selectedTarget
    );
    if (high && high.selectedTarget !== low.selectedTarget) return { low, high };
  }
  return null;
}
function assertStatefulTargetPolicyBranchIsolation(rows, label) {
  const byPolicyInstance = new Map();
  for (const row of rows) {
    if (!byPolicyInstance.has(row.policyInstanceId)) {
      byPolicyInstance.set(row.policyInstanceId, []);
    }
    byPolicyInstance.get(row.policyInstanceId).push(row);
  }
  assert.ok(byPolicyInstance.size >= 2,
    label + ' must exercise independent stateful policy instances across opponent worlds');
  for (const [policyInstanceId, instanceRows] of byPolicyInstance) {
    assert.equal(instanceRows[0].branchDecisionOrdinal, 0,
      label + ' policy instance ' + policyInstanceId + ' must start from the branch baseline');
    const branchStarts = instanceRows.filter(row => row.branchDecisionOrdinal === 0);
    assert.ok(branchStarts.length >= 2,
      label + ' policy instance ' + policyInstanceId + ' must start multiple forced-root branches');
    assert.ok(branchStarts.every(row => row.stateBeforeSha256 === row.initialDelegateStateSha256),
      label + ' must restore the exact delegate policy snapshot before each forced-root candidate branch');
    let expectedOrdinal = 0;
    for (const row of instanceRows) {
      if (row.branchDecisionOrdinal === 0) expectedOrdinal = 0;
      assert.equal(row.branchDecisionOrdinal, expectedOrdinal,
        label + ' policy instance ' + policyInstanceId + ' must not leak call state across candidate branches');
      expectedOrdinal += 1;
    }
  }
}
assertStatefulTargetPolicyBranchIsolation(lowestTargetSelections, 'R378 low-target policy');
assertStatefulTargetPolicyBranchIsolation(highestTargetSelections, 'R378 high-target policy');
const targetSelectionDifference = findSameStateTargetSelectionDifference(
  lowestTargetSelections,
  highestTargetSelections
);
assert.ok(targetSelectionDifference,
  'R378 policies must receive a living self:1 actor with the same target candidate set and choose different legal response targets');
assert.equal(targetSelectionDifference.low.actorRef, 'self:1');
assert.equal(targetSelectionDifference.high.actorRef, 'self:1');
assert.equal(targetSelectionDifference.low.actorAlive, true);
assert.equal(targetSelectionDifference.high.actorAlive, true);
assert.equal(targetSelectionDifference.low.targetType, 'st_low');
assert.equal(targetSelectionDifference.high.targetType, 'st_high');
assert.ok(targetSelectionDifference.low.candidateTargets.includes(
  targetSelectionDifference.low.selectedTarget
));
assert.ok(targetSelectionDifference.high.candidateTargets.includes(
  targetSelectionDifference.high.selectedTarget
));



// R378 multi-skill rotation: infer the observed two-slot policy, then execute
// it through the same maintained R824 -> R173 Engine path. The only expanded
// inventory belongs to the synthetic opposing responder; the controlled
// actor's verified root candidate set remains unchanged.
const observedTimeoutMultiSkillRotationTrace = observedTimeoutTargetTrace.map((row, index) => ({
  ...row,
  skillName: index % 2 === 0 ? 'Judgment Bash' : 'Slash'
}));
const multiSkillRotationPolicySet = Ensemble.createR378ObservedGameAiPolicyDescriptors({
  idPrefix: 'r824-engine-multiturn-r378-two-skill-rotation',
  actorRef: 'self:1',
  traceRows: observedTimeoutMultiSkillRotationTrace,
  sourceEvidenceRef: 'fixture://r824-engine-multiturn-observed-two-skill-rotation',
  sourceEvidenceSha256: DIGEST('8'),
  sourceEvidenceClass: 'simulator_assumption',
  sourceTraceCutoff: { exclusiveLogId: 2000, turnNo: 20, timestamp: 6000 },
  side: 'foe',
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
});
assert.equal(multiSkillRotationPolicySet.inference.enumerationComplete, true);
assert.equal(multiSkillRotationPolicySet.inference.rotationHypothesisCount, 1);
assert.equal(multiSkillRotationPolicySet.inference.minimalSlotCount, 2);
assert.equal(multiSkillRotationPolicySet.inference.targetPolicyAlternativeCount, 7);
assert.equal(multiSkillRotationPolicySet.worldProbabilitiesAssigned, false);
const lowMultiSkillHypothesis = multiSkillRotationPolicySet.hypotheses.find(hypothesis =>
  hypothesis.targetType === 'st_low'
    && JSON.stringify(hypothesis.rotationSlots) === JSON.stringify(['Judgment Bash', 'Slash'])
);
const highMultiSkillHypothesis = multiSkillRotationPolicySet.hypotheses.find(hypothesis =>
  hypothesis.targetType === 'st_high'
    && JSON.stringify(hypothesis.rotationSlots) === JSON.stringify(['Judgment Bash', 'Slash'])
);
assert.ok(lowMultiSkillHypothesis && highMultiSkillHypothesis,
  'R378 must retain the exact observed Judgment Bash -> Slash rotation under both target-rule alternatives');
const lowMultiSkillDescriptor =
  multiSkillRotationPolicySet.policies[lowMultiSkillHypothesis.hypothesisIndex];
const highMultiSkillDescriptor =
  multiSkillRotationPolicySet.policies[highMultiSkillHypothesis.hypothesisIndex];
assert.notEqual(lowMultiSkillDescriptor.configSha256, highMultiSkillDescriptor.configSha256);
assert.equal(lowMultiSkillDescriptor.version, 'r378-observed-timeout-ai-behavior-hypotheses-v5');
assert.equal(highMultiSkillDescriptor.version, 'r378-observed-timeout-ai-behavior-hypotheses-v5');

const multiSkillWorlds = worlds.map((world, index) => {
  const scenario = structuredClone(world.scenario);
  // Keep the high-target responder alive through its second rotation slot;
  // other synthetic opponents retain the original Judgment Bash default.
  scenario.scenarioId += '-r378-multiskill';
  scenario.sourceMatchId += '-r378-multiskill';
  scenario.initialState = scenario.initialState.map(unit =>
    String(unit.id) === 'ally-paladin-1'
      ? { ...unit, hp: 400000, maxHP: 400000, alive: true }
      : unit
  );
  return {
    ...world,
    worldId: world.worldId + '-r378-multiskill',
    scenario,
    evidenceRef: 'fixture://r824-r378-multiskill-world-' + String(index + 1),
    evidenceSha256: DIGEST(index === 0 ? '9' : 'a')
  };
});

function multiSkillRotationLegalActionsProvider(roster, currentActorId, context = {}) {
  const provided = legalActionsProvider(roster, currentActorId, context);
  if (String(currentActorId) !== 'enemy-paladin-1') return provided;

  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  assert.ok(actor, 'the multi-skill continuation actor must exist in the cloned Engine roster');
  const slashActions = provided.coverage.eligibleTargetIds.map(targetId => ({
    actionId: 'r824-multiskill:' + context.scenarioId + ':' + currentActorId + ':Slash:' + targetId,
    actorId: String(currentActorId),
    skill: 'Slash',
    kind: 'atk',
    targetId,
    turnBonus: 1
  }));
  return {
    ...provided,
    coverage: {
      ...provided.coverage,
      skillNames: ['Judgment Bash', 'Slash'],
      excludedSkills: provided.coverage.excludedSkills.filter(row => row.skillName !== 'Slash')
    },
    actions: [...provided.actions, ...slashActions]
  };
}
const multiSkillRootProvided = multiSkillRotationLegalActionsProvider(
  structuredClone(multiSkillWorlds[0].scenario.initialState),
  actorId,
  { scenarioId: scenarios[0].scenarioId, phase: 'r378_multi_skill_root_preflight' }
);
assert.equal(multiSkillRootProvided.complete, true);
const multiSkillRootCandidates = runner.validateActionSet(
  multiSkillWorlds[0].scenario.initialState,
  actorId,
  multiSkillRootProvided
);
assert.deepEqual(
  multiSkillRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  rootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  'adding the opposing responder Slash slot must not change any controlled-actor root candidate'
);
const multiSkillDecisionPointIdentity = {
  ...decisionPointIdentity,
  rootStateSha256: runner.hashJson(multiSkillWorlds[0].scenario.initialState),
  candidateSetSha256: runner.hashJson(multiSkillRootCandidates),
  candidateCount: multiSkillRootCandidates.length
};
const multiSkillLegalActionProviderIdentity = {
  id: 'r824-test-local-synthetic-multi-skill-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-test-local-synthetic-multi-skill-legal-actions',
    responderActorId: 'enemy-paladin-1',
    responderSkills: ['Judgment Bash', 'Slash'],
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};

const lowMultiSkillSelections = [];
const highMultiSkillSelections = [];
const lowMultiSkillInstancesCreated = [];
const highMultiSkillInstancesCreated = [];
function trackMultiSkillRotationPolicy(descriptor, observations, createdInstances) {
  let nextPolicyInstanceId = 0;
  return Object.freeze({
    id: descriptor.id,
    version: descriptor.version,
    configSha256: descriptor.configSha256,
    createPolicy() {
      const delegate = descriptor.createPolicy();
      const policyInstanceId = descriptor.id + ':instance:' + String(++nextPolicyInstanceId);
      createdInstances.push(policyInstanceId);
      let decisionsSinceRestore = 0;
      const initialDelegateStateSha256 = runner.hashJson(delegate.snapshotState());
      return {
        id: delegate.id,
        version: delegate.version,
        configSha256: delegate.configSha256,
        selectAction(input) {
          const branchDecisionOrdinal = decisionsSinceRestore;
          const stateBefore = delegate.snapshotState();
          const actorRef = input.observation.perspective.actorRef;
          const profileBefore = stateBefore.actors?.[actorRef] || null;
          const selectedHandle = delegate.selectAction(input);
          const stateAfter = delegate.snapshotState();
          const profileAfter = stateAfter.actors?.[actorRef] || null;
          const selected = input.candidates.find(candidate => candidate.handle === selectedHandle);
          const actor = input.observation.units.find(unit => unit.ref === actorRef);
          observations.push({
            policyInstanceId,
            branchDecisionOrdinal,
            stateBeforeSha256: runner.hashJson(stateBefore),
            initialDelegateStateSha256,
            actorRef,
            actorAlive: actor?.public?.alive === true,
            actorHp: actor?.public?.hp ?? null,
            ply: input.ply,
            candidateSkills: [...new Set(input.candidates.map(candidate => candidate.skill))].sort(),
            selectedHandle,
            selectedSkill: selected?.skill ?? null,
            selectedTarget: selected?.target ?? null,
            rotationSlots: profileAfter?.rotationSlots ?? null,
            rotationPointerBefore: profileBefore?.pointer ?? 0,
            rotationPointerAfter: profileAfter?.pointer ?? null,
            ownActionIndexBefore: profileBefore?.ownActionIndex ?? 0,
            ownActionIndexAfter: profileAfter?.ownActionIndex ?? null,
            targetType: profileAfter?.targetType ?? null
          });
          decisionsSinceRestore += 1;
          return selectedHandle;
        },
        snapshotState() {
          return {
            delegate: delegate.snapshotState(),
            decisionsSinceRestore
          };
        },
        restoreState(snapshot) {
          assert.ok(snapshot && Number.isSafeInteger(snapshot.decisionsSinceRestore),
            'R378 multi-skill instrumentation must restore its branch-local decision ordinal');
          delegate.restoreState(snapshot.delegate);
          decisionsSinceRestore = snapshot.decisionsSinceRestore;
        }
      };
    }
  });
}
const trackedLowMultiSkillPolicy = trackMultiSkillRotationPolicy(
  lowMultiSkillDescriptor, lowMultiSkillSelections, lowMultiSkillInstancesCreated
);
const trackedHighMultiSkillPolicy = trackMultiSkillRotationPolicy(
  highMultiSkillDescriptor, highMultiSkillSelections, highMultiSkillInstancesCreated
);
const multiSkillResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: multiSkillWorlds,
  opponentPolicies: [trackedLowMultiSkillPolicy, trackedHighMultiSkillPolicy],
  legalActionsProvider: multiSkillRotationLegalActionsProvider,
  verifiedRootLegalActions: rootCandidates,
  verifiedRootCandidateSetSha256: multiSkillDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity: multiSkillLegalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: multiSkillDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256
});
assert.deepEqual(multiSkillResult.evaluation.coverage, {
  expectedCellCount: 4,
  completedCellCount: 4,
  missingCellKeys: [],
  gridComplete: true
});
assert.ok(multiSkillResult.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === rootCandidates.length
    && cell.candidateOutcomes.every(row =>
      row.complete === true && row.terminal === true && row.completedPlies >= 2 && row.completedPlies <= 32
    )
), 'each R378 multi-skill world-policy cell must complete every fixed root candidate');
assert.ok(multiSkillResult.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.map(row => row.candidateHandle).join('|')
    === rootCandidates.map((_action, index) => 'candidate:' + index).join('|')
), 'the exact controlled-actor root candidate identity/order must remain constant across all cells');

for (const [label, rows] of [
  ['R378 low multi-skill rotation', lowMultiSkillSelections],
  ['R378 high multi-skill rotation', highMultiSkillSelections]
]) {
  assertStatefulTargetPolicyBranchIsolation(rows, label);
  const instances = new Map();
  for (const row of rows) {
    if (!instances.has(row.policyInstanceId)) instances.set(row.policyInstanceId, []);
    instances.get(row.policyInstanceId).push(row);
  }
  assert.equal(instances.size, 2,
    label + ' must create one independent policy instance per opponent-state world');
  for (const [instanceId, instanceRows] of instances) {
    let branchIndex = -1;
    const branchSelections = new Map();
    for (const row of instanceRows) {
      if (row.branchDecisionOrdinal === 0) {
        branchIndex += 1;
        branchSelections.set(branchIndex, []);
      }
      if (row.actorRef === 'self:1' && row.selectedSkill) {
        branchSelections.get(branchIndex).push(row);
      }
    }
    const repeatedTurnBranch = [...branchSelections.values()].find(branchRows =>
      branchRows.length >= 2
    );
    assert.ok(repeatedTurnBranch,
      label + ' policy instance ' + instanceId + ' must execute at least two turns for the same self:1 responder');
    const firstTwo = repeatedTurnBranch.slice(0, 2);
    assert.deepEqual(firstTwo.map(row => row.selectedSkill), ['Judgment Bash', 'Slash'],
      label + ' must execute the inferred two-slot skill rotation in order on repeated Engine turns');
    assert.ok(firstTwo.every(row => row.actorAlive === true
      && row.candidateSkills.includes('Judgment Bash')
      && row.candidateSkills.includes('Slash')),
    label + ' must choose only from the same current Engine continuation inventory containing both skills');
    assert.deepEqual(firstTwo.map(row => row.rotationSlots), [['Judgment Bash', 'Slash'], ['Judgment Bash', 'Slash']]);
    assert.deepEqual(firstTwo.map(row => row.rotationPointerBefore), [0, 1]);
    assert.deepEqual(firstTwo.map(row => row.rotationPointerAfter), [1, 0]);
    assert.deepEqual(firstTwo.map(row => row.ownActionIndexAfter), [1, 2]);
  }
}
assert.deepEqual(lowMultiSkillInstancesCreated.length, 2);
assert.deepEqual(highMultiSkillInstancesCreated.length, 2);
const multiSkillReceipts = multiSkillResult.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)
);
assert.ok(multiSkillReceipts.length > 0,
  'R378 multi-skill Engine branches must issue at least one later same-actor continuation receipt');
assert.ok(multiSkillReceipts.every(receipt =>
  receipt.syntheticOnly === true
    && receipt.continuation.featureCutoff === 'pre_action_exclusive'
    && receipt.continuation.postDecisionOutcomeIncluded === false
    && Ensemble.isSimulatorCreatedContinuationReceipt(receipt)
));
assert.ok(multiSkillReceipts.every(receipt =>
  Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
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
  }) === receipt
));
assert.equal(multiSkillResult.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  multiSkillReceipts.length);
assert.equal(multiSkillResult.evaluation.worldCells.length, 4);
assert.ok(multiSkillResult.evaluation.worldCells.every(cell =>
  cell.opponentPolicyIdentity.id === lowMultiSkillDescriptor.id
    || cell.opponentPolicyIdentity.id === highMultiSkillDescriptor.id
));
const multiSkillStandardCells = multiSkillResult.evaluation.worldCells.filter(cell =>
  cell.worldId === multiSkillWorlds[0].worldId
);
assert.equal(multiSkillStandardCells.length, 2);
assert.notEqual(
  multiSkillStandardCells[0].candidateOutcomes[1].trajectorySha256,
  multiSkillStandardCells[1].candidateOutcomes[1].trajectorySha256,
  'different R378 target alternatives must retain distinct multi-turn trajectories for the same root candidate'
);

const engineActorRefs = [];
const gameManagedActorRefs = [];
const engineComponentSelections = [];
const gameManagedComponentSelections = [];
const engineLastActorRefs = [];
const gameManagedLastActorRefs = [];
const engineLastComponentSelections = [];
const gameManagedLastComponentSelections = [];

function makeTrackedEngineActorPolicyFactory({ engineActorRef, policyId, actorRefs, observations }) {
  let nextPolicyInstanceId = 0;
  return () => {
    let selections = 0;
    let decisionsSinceRestore = 0;
    const policyInstanceId = policyId + ':instance:' + String(++nextPolicyInstanceId);
    const initialDelegateStateSha256 = runner.hashJson({ selections });
    return {
      id: policyId,
      version: 'synthetic-engine-policy-v1',
      configSha256: DIGEST('e'),
      selectAction(input) {
        const branchDecisionOrdinal = decisionsSinceRestore;
        const stateBeforeSha256 = runner.hashJson({ selections });
        const actorRef = input?.observation?.perspective?.actorRef;
        actorRefs.push(actorRef);
        if (actorRef !== engineActorRef) {
          throw new Error('R377 Engine component received a non-designated actor; expected ' + engineActorRef);
        }
        if (!Array.isArray(input.candidates) || input.candidates.length === 0) {
          throw new Error('R377 Engine component requires the current nonempty candidate set');
        }
        selections += 1;
        observations.push({
          policyInstanceId,
          branchDecisionOrdinal,
          stateBeforeSha256,
          initialDelegateStateSha256,
          actorRef
        });
        decisionsSinceRestore += 1;
        return input.candidates[input.candidates.length - 1].handle;
      },
      snapshotState() {
        return { selections, decisionsSinceRestore };
      },
      restoreState(snapshot) {
        assert.ok(Number.isSafeInteger(snapshot.selections));
        assert.ok(Number.isSafeInteger(snapshot.decisionsSinceRestore));
        selections = snapshot.selections;
        decisionsSinceRestore = snapshot.decisionsSinceRestore;
      }
    };
  };
}

function trackedGameManagedPolicyFactory(descriptor, engineActorRef, actorRefs, observations) {
  let nextPolicyInstanceId = 0;
  return () => {
    const delegate = descriptor.createPolicy();
    assert.equal(typeof delegate.selectAction, 'function');
    assert.equal(typeof delegate.snapshotState, 'function');
    assert.equal(typeof delegate.restoreState, 'function');
    const policyInstanceId = descriptor.id + ':instance:' + String(++nextPolicyInstanceId);
    let decisionsSinceRestore = 0;
    const initialDelegateStateSha256 = runner.hashJson(delegate.snapshotState());
    return {
      id: delegate.id,
      version: delegate.version,
      configSha256: delegate.configSha256,
      selectAction(input) {
        const branchDecisionOrdinal = decisionsSinceRestore;
        const stateBeforeSha256 = runner.hashJson(delegate.snapshotState());
        const actorRef = input?.observation?.perspective?.actorRef;
        actorRefs.push(actorRef);
        if (!actorRef || actorRef === engineActorRef) {
          throw new Error('R377 game-managed component received the Engine-designated actor ' + engineActorRef);
        }
        const selectedHandle = delegate.selectAction(input);
        observations.push({
          policyInstanceId,
          branchDecisionOrdinal,
          stateBeforeSha256,
          initialDelegateStateSha256,
          actorRef
        });
        decisionsSinceRestore += 1;
        return selectedHandle;
      },
      snapshotState() {
        return {
          delegate: delegate.snapshotState(),
          decisionsSinceRestore
        };
      },
      restoreState(snapshot) {
        assert.ok(snapshot && Number.isSafeInteger(snapshot.decisionsSinceRestore));
        delegate.restoreState(snapshot.delegate);
        decisionsSinceRestore = snapshot.decisionsSinceRestore;
      }
    };
  };
}

const engineActorPolicyFactory = makeTrackedEngineActorPolicyFactory({
  engineActorRef: 'self:1',
  policyId: 'r824-engine-controlled-actor-selector',
  actorRefs: engineActorRefs,
  observations: engineComponentSelections
});
const engineLastActorPolicyFactory = makeTrackedEngineActorPolicyFactory({
  engineActorRef: 'self:5',
  policyId: 'r824-engine-last-actor-selector',
  actorRefs: engineLastActorRefs,
  observations: engineLastComponentSelections
});
const r377LowGameManaged = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r377-game-managed-low-health',
  version: 'r376-synthetic-game-managed-v1',
  seed: 82431,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
});
const r377HighGameManaged = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r377-game-managed-high-health',
  version: 'r376-synthetic-game-managed-v1',
  seed: 82432,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_high' }
});
const hybridPolicies = [
  Ensemble.createR377OpponentPolicyDescriptor({
    id: 'r824-r377-engine-plus-low-health-teammates',
    version: 'r377-synthetic-5v5-v1',
    engineActorRef: 'self:1',
    rosterSize: 5,
    enginePolicyFactory: engineActorPolicyFactory,
    gameManagedPolicyFactory: trackedGameManagedPolicyFactory(r377LowGameManaged, 'self:1', gameManagedActorRefs, gameManagedComponentSelections)
  }),
  Ensemble.createR377OpponentPolicyDescriptor({
    id: 'r824-r377-engine-plus-high-health-teammates',
    version: 'r377-synthetic-5v5-v1',
    engineActorRef: 'self:1',
    rosterSize: 5,
    enginePolicyFactory: engineActorPolicyFactory,
    gameManagedPolicyFactory: trackedGameManagedPolicyFactory(r377HighGameManaged, 'self:1', gameManagedActorRefs, gameManagedComponentSelections)
  })
];
const hybridResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: hybridWorlds,
  opponentPolicies: hybridPolicies,
  legalActionsProvider,
  verifiedRootLegalActions: hybridRootCandidates,
  verifiedRootCandidateSetSha256: hybridDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: hybridDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256
});
assert.equal(hybridResult.evaluation.worldCells.length, 4);
assert.equal(hybridResult.evaluation.coverage.gridComplete, true);
assert.ok(hybridResult.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === hybridRootCandidates.length
    && cell.candidateOutcomes.every(row => row.complete === true && row.terminal === true)
), 'R377 hybrid policies must preserve the full forced-root candidate set through terminal continuations');
assert.ok(engineActorRefs.length > 0 && engineActorRefs.every(actorRef => actorRef === 'self:1'),
  'R377 must route only its designated self:1 actor through the Engine component');
assert.ok(gameManagedActorRefs.length > 0
  && gameManagedActorRefs.every(actorRef => /^self:[2-5]$/.test(actorRef)),
  'R377 must route other same-side actors through the independent game-managed component');
assertStatefulTargetPolicyBranchIsolation(
  engineComponentSelections,
  'R377 Engine-controlled actor component'
);
assertStatefulTargetPolicyBranchIsolation(
  gameManagedComponentSelections,
  'R377 game-managed teammate component'
);
const lowHybridCell = hybridResult.evaluation.worldCells.find(cell =>
  cell.worldId === 'r824-opponent-state-standard'
    && cell.opponentPolicyIdentity.id === 'r824-r377-engine-plus-low-health-teammates');
const highHybridCell = hybridResult.evaluation.worldCells.find(cell =>
  cell.worldId === 'r824-opponent-state-standard'
    && cell.opponentPolicyIdentity.id === 'r824-r377-engine-plus-high-health-teammates');
assert.ok(lowHybridCell && highHybridCell);
assert.notEqual(
  lowHybridCell.candidateOutcomes[0].trajectorySha256,
  highHybridCell.candidateOutcomes[0].trajectorySha256,
  'R377 teammate policy profiles must produce different multi-turn Engine trajectories for the same forced root action'
);
assert.ok(hybridResult.evaluation.worldCells.every(cell => cell.candidateOutcomes.every(row =>
  row.terminalOutcome
    && row.terminalOutcome.terminalStateSha256 === row.finalStateSha256
    && Object.isFrozen(row.terminalOutcome)
)), 'real R173 Engine candidate outcomes carry digest-bound immutable terminal classifications');
const hybridReceipts = hybridResult.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean));
assert.ok(hybridReceipts.length > 0);
assert.ok(hybridReceipts.every(receipt =>
  Ensemble.isSimulatorCreatedContinuationReceipt(receipt)
    && receipt.opponentPolicyIdentity.id.startsWith('r824-r377-')
    && receipt.schema === 'veyra.strategic_move.candidate_continuation_receipt.r824.v3'
    && receipt.terminalOutcome.terminalStateSha256 === receipt.terminalStateSha256
));

// R377 accepts any structural Engine-owned slot, not just the first slot.
// Exercise self:5 so all four earlier same-side actors route through their
// own game-managed component and both component snapshots must restore per
// forced-root branch.
const hybridEngineLastPolicies = [
  Ensemble.createR377OpponentPolicyDescriptor({
    id: 'r824-r377-engine-last-plus-low-health-teammates',
    version: 'r377-synthetic-5v5-engine-last-v1',
    engineActorRef: 'self:5',
    rosterSize: 5,
    enginePolicyFactory: engineLastActorPolicyFactory,
    gameManagedPolicyFactory: trackedGameManagedPolicyFactory(
      r377LowGameManaged, 'self:5', gameManagedLastActorRefs, gameManagedLastComponentSelections
    )
  }),
  Ensemble.createR377OpponentPolicyDescriptor({
    id: 'r824-r377-engine-last-plus-high-health-teammates',
    version: 'r377-synthetic-5v5-engine-last-v1',
    engineActorRef: 'self:5',
    rosterSize: 5,
    enginePolicyFactory: engineLastActorPolicyFactory,
    gameManagedPolicyFactory: trackedGameManagedPolicyFactory(
      r377HighGameManaged, 'self:5', gameManagedLastActorRefs, gameManagedLastComponentSelections
    )
  })
];
// The earlier R377 self:1 fixture intentionally leaves enemy slots 4 and 5
// defeated. Build a separate five-actor opponent roster so the structural
// Engine-last slot is genuinely alive and is reached after self:1..self:4.
const hybridEngineLastScenarios = [
  makeScenario('r824-engine-last-world-standard', 0, 0, true),
  makeScenario('r824-engine-last-world-heavy-gear', 350, 75, true)
];
for (const scenario of hybridEngineLastScenarios) {
  for (const unit of scenario.initialState) {
    // Keep the full five-actor roster on both sides alive so that
    // self:1..self:4 receive their game-managed turns before self:5
    // reaches the Engine-owned slot in the same 5v5 rollout.
    if (unit.side === 'ally' || unit.side === 'enemy') {
      unit.hp = 75000;
      unit.maxHP = 75000;
      unit.alive = true;
    }
  }
}
const hybridEngineLastRootProvided = legalActionsProvider(
  structuredClone(hybridEngineLastScenarios[0].initialState),
  actorId,
  { scenarioId: hybridEngineLastScenarios[0].scenarioId, phase: 'r377_engine_last_root_preflight' }
);
assert.equal(hybridEngineLastRootProvided.complete, true);
const hybridEngineLastRootCandidates = runner.validateActionSet(
  hybridEngineLastScenarios[0].initialState,
  actorId,
  hybridEngineLastRootProvided
);
assert.equal(hybridEngineLastRootCandidates.length, 5,
  'the Engine-last fixture must expose the same five living opponent roster slots as the full 5v5 policy');
const hybridEngineLastDecisionPointIdentity = {
  ...hybridDecisionPointIdentity,
  rootStateSha256: runner.hashJson(hybridEngineLastScenarios[0].initialState),
  candidateSetSha256: runner.hashJson(hybridEngineLastRootCandidates),
  candidateCount: hybridEngineLastRootCandidates.length
};
const hybridEngineLastWorlds = hybridEngineLastScenarios.map((scenario, index) => ({
  worldId: index === 0 ? 'r824-engine-last-standard' : 'r824-engine-last-heavy-gear',
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-engine-last-world-' + index,
  evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
}));
const hybridEngineLastResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: hybridEngineLastWorlds,
  opponentPolicies: hybridEngineLastPolicies,
  legalActionsProvider,
  verifiedRootLegalActions: hybridEngineLastRootCandidates,
  verifiedRootCandidateSetSha256: hybridEngineLastDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: hybridEngineLastDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256
});
assert.equal(hybridEngineLastResult.evaluation.worldCells.length, 4);
assert.equal(hybridEngineLastResult.evaluation.coverage.gridComplete, true);
assert.ok(hybridEngineLastResult.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === hybridEngineLastRootCandidates.length
    && cell.candidateOutcomes.every(row => row.complete === true && row.terminal === true)
), 'R377 Engine-last policies must preserve the full five-candidate forced-root set');
assert.ok(engineLastActorRefs.length > 0
  && engineLastActorRefs.includes('self:5')
  && engineLastActorRefs.every(actorRef => actorRef === 'self:5'),
  'R377 Engine-last must route only the designated self:5 actor through the Engine component: ' + JSON.stringify(engineLastActorRefs));
assert.deepEqual([...new Set(gameManagedLastActorRefs)].sort(), ['self:1', 'self:2', 'self:3', 'self:4'],
  'R377 Engine-last must route every earlier self:1..self:4 actor through the game-managed component: ' + JSON.stringify(gameManagedLastActorRefs));
assertStatefulTargetPolicyBranchIsolation(
  engineLastComponentSelections,
  'R377 Engine-last controlled actor component'
);
assertStatefulTargetPolicyBranchIsolation(
  gameManagedLastComponentSelections,
  'R377 Engine-last game-managed teammate components'
);
const lowEngineLastCell = hybridEngineLastResult.evaluation.worldCells.find(cell =>
  cell.worldId === 'r824-engine-last-standard'
    && cell.opponentPolicyIdentity.id === 'r824-r377-engine-last-plus-low-health-teammates');
const highEngineLastCell = hybridEngineLastResult.evaluation.worldCells.find(cell =>
  cell.worldId === 'r824-engine-last-standard'
    && cell.opponentPolicyIdentity.id === 'r824-r377-engine-last-plus-high-health-teammates');
assert.ok(lowEngineLastCell && highEngineLastCell);
assert.notEqual(
  lowEngineLastCell.candidateOutcomes[0].trajectorySha256,
  highEngineLastCell.candidateOutcomes[0].trajectorySha256,
  'R377 Engine-last teammate profiles must produce different multi-turn Engine trajectories for the same forced root action'
);
const engineLastReceipts = hybridEngineLastResult.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean));
assert.equal(engineLastReceipts.length,
  hybridEngineLastResult.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  'Engine-last terminal outcomes must report any continuation receipts they actually issued');
assert.ok(engineLastReceipts.every(receipt =>
  Ensemble.isSimulatorCreatedContinuationReceipt(receipt)
    && receipt.opponentPolicyIdentity.id.startsWith('r824-r377-engine-last-')
    && receipt.terminalOutcome.terminalStateSha256 === receipt.terminalStateSha256
));
assert.ok(hybridEngineLastResult.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.every(row => row.terminalOutcome
    && row.terminalOutcome.terminalStateSha256 === row.finalStateSha256
    && Object.isFrozen(row.terminalOutcome))
), 'R377 Engine-last branches must preserve digest-bound immutable terminal outcomes even when the last actor has no subsequent decision receipt');

const stressScenarios = Array.from({ length: 32 }, (_unused, index) =>
  makeScenario(
    'r824-stress-world-' + String(index + 1).padStart(2, '0'),
    (index % 8) * 50,
    (index % 4) * 25
  )
);
const stressWorlds = stressScenarios.map((scenario, index) => ({
  worldId: 'r824-stress-opponent-world-' + String(index + 1).padStart(2, '0'),
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-stress-world-' + index,
  evidenceSha256: DIGEST(String(index % 10))
}));
const stressPolicies = Array.from({ length: 8 }, (_unused, index) =>
  Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-stress-policy-' + String(index + 1).padStart(2, '0'),
    version: 'r376-synthetic-stress-fixture',
    seed: 82500 + index,
    defaultProfile: {
      rotationSlots: ['Judgment Bash'],
      targetType: index % 2 === 0 ? 'st_low' : 'st_high'
    }
  })
);
const fallbackRootProviderCalls = {
  preflight: 0,
  forcedRootSimulation: 0
};
const fallbackLegalActionsProvider = (roster, currentActorId, context = {}) => {
  if (context.phase === 'counterfactual_root_preflight') {
    fallbackRootProviderCalls.preflight += 1;
  } else if (context.phase === 'simulation' && context.ply === 0) {
    fallbackRootProviderCalls.forcedRootSimulation += 1;
  }
  return legalActionsProvider(roster, currentActorId, context);
};
const fallbackReuseControl = Ensemble.runOpponentPolicyEnsemble({
  worlds: stressWorlds,
  opponentPolicies: stressPolicies,
  legalActionsProvider: fallbackLegalActionsProvider,
  verifiedRootLegalActions: hybridRootCandidates,
  verifiedRootCandidateSetSha256: hybridDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: hybridDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 3,
  maxCells: 1,
  maxTotalBranches: 10000
});
assert.equal(fallbackReuseControl.diagnostics.rolloutConfiguration.reusePrevalidatedRootActionSet, false,
  'root action set reuse must remain disabled by default for context-sensitive providers');
assert.equal(fallbackReuseControl.diagnostics.performance.workload.completedCellCount, 1);
assert.equal(fallbackReuseControl.evaluation.worldCells[0].candidateOutcomes.length, 3);
assert.equal(fallbackRootProviderCalls.preflight, 1);
assert.equal(fallbackRootProviderCalls.forcedRootSimulation, 3,
  'default-off control must retain one branch-local root provider validation per forced candidate');

// The optimization is an explicit boolean contract, not a truthy setting.
// Reject malformed values before any cell or branch work is scheduled.
assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
  worlds: stressWorlds,
  opponentPolicies: stressPolicies,
  legalActionsProvider: fallbackLegalActionsProvider,
  verifiedRootLegalActions: hybridRootCandidates,
  verifiedRootCandidateSetSha256: hybridDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: hybridDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 3,
  maxCells: 1,
  maxTotalBranches: 10000,
  reusePrevalidatedRootActionSet: 'true'
}), error => error instanceof TypeError
  && error.message.includes('reusePrevalidatedRootActionSet must be a boolean'),
'non-boolean root reuse settings must fail closed before simulation');

// A caller may opt in only when the post-owner-start prepared roster is
// identical. Make the explicit Chaos Eruption input provider return different
// captured damage inputs for preflight and every forced branch. The resulting
// prepared roster hashes differ, so the branch must use its original
// branch-local legal-action provider/validator path.
{
  const mismatchScenario = structuredClone(scenarios[0]);
  const mismatchRootActor = mismatchScenario.initialState.find(unit => unit.id === actorId);
  mismatchRootActor.chaosMarks = 9;
  mismatchRootActor.chaosRecoveryRate = 0.1;

  const mismatchRootProviderCalls = {
    preflight: 0,
    forcedRootSimulation: 0
  };
  const mismatchEruptionInputs = [];
  const mismatchLegalActionsProvider = (roster, currentActorId, context = {}) => {
    if (context.phase === 'counterfactual_root_preflight') {
      mismatchRootProviderCalls.preflight += 1;
    } else if (context.phase === 'simulation' && context.ply === 0) {
      mismatchRootProviderCalls.forcedRootSimulation += 1;
    }
    return legalActionsProvider(roster, currentActorId, context);
  };
  const mismatchChaosEruptionInputsProvider = args => {
    const isRootPreflight = args.branchId.endsWith(':counterfactual:root-preflight');
    const slashBase = isRootPreflight ? 1 : 2;
    mismatchEruptionInputs.push({
      branchId: args.branchId,
      slashBase
    });
    return {
      slashBase,
      turnBonus: 1,
      evasionRolls: {},
      evidenceRef: 'fixture://r824-prepared-root-state-mismatch',
      evidenceSha256: DIGEST('a')
    };
  };
  const mismatchResult = runner.runCounterfactualActionComparison({
    scenarios: [mismatchScenario],
    legalActionsProvider: mismatchLegalActionsProvider,
    opponentPolicy: actions => actions[0],
    opponentPolicyId: 'r824-prepared-root-mismatch-policy',
    opponentPolicyVersion: '1',
    opponentPolicyConfigHash: DIGEST('2'),
    legalActionProviderId: 'r824-prepared-root-mismatch-legal',
    legalActionProviderConfigHash: DIGEST('3'),
    continuationPolicy: 'material_baseline',
    informationMode: 'full_information_diagnostic',
    perspectiveSide: 'ally',
    searchPlies: 2,
    nodeBudget: 50,
    maxPlies: 32,
    maxCandidates: 3,
    maxTotalBranches: 3,
    chaosEruptionInputsProvider: mismatchChaosEruptionInputsProvider,
    chaosRecoveryHealMultiplierProvider: () => ({
      complete: true,
      stage: 'pre_poison',
      multiplier: 1,
      evidenceRef: 'fixture://r824-prepared-root-state-mismatch-recovery',
      evidenceSha256: DIGEST('b')
    }),
    chaosOwnerStartProviderId: 'r824-prepared-root-state-mismatch-chaos',
    chaosOwnerStartProviderConfigHash: DIGEST('4'),
    reusePrevalidatedRootActionSet: true
  });

  assert.equal(mismatchRootProviderCalls.preflight, 1,
    'the changed-state fixture must perform its independent root preflight');
  assert.equal(mismatchRootProviderCalls.forcedRootSimulation, 3,
    'a changed post-owner-start roster must fall back to full branch-local root enumeration for every candidate');
  assert.equal(mismatchEruptionInputs.filter(row => row.slashBase === 1).length, 1,
    'the preflight must receive its own captured owner-start inputs');
  assert.equal(mismatchEruptionInputs.filter(row => row.slashBase === 2).length, 3,
    'each forced branch must independently prepare and observe its changed roster');
  assert.equal(mismatchResult.decisions.length, 1);
  assert.equal(mismatchResult.decisions[0].rootLegalActions.length, 3);
  assert.equal(mismatchResult.decisions[0].rankedActions.length, 3,
    'fallback re-enumeration must still retain every root candidate and complete branch');
}

const stressRootProviderCalls = {
  preflight: 0,
  forcedRootSimulation: 0
};
const stressLegalActionsProvider = (roster, currentActorId, context = {}) => {
  if (context.phase === 'counterfactual_root_preflight') {
    stressRootProviderCalls.preflight += 1;
  } else if (context.phase === 'simulation' && context.ply === 0) {
    stressRootProviderCalls.forcedRootSimulation += 1;
  }
  return legalActionsProvider(roster, currentActorId, context);
};

// A separately constructed typical 5v5 decision workload complements the
// larger stress grid. These eight worlds span attack-equipment and
// resource-state variation; none is selected by truncating the stress grid.
const typicalWorldDimensions = [
  [0, 0],
  [50, 25],
  [100, 50],
  [150, 75],
  [200, 0],
  [250, 25],
  [300, 50],
  [350, 75]
];
const typicalWorlds = typicalWorldDimensions.map(([enemyAttackEquipment, enemyHpOffset], index) => {
  const scenario = makeScenario(
    'r824-typical-world-' + String(index + 1).padStart(2, '0'),
    enemyAttackEquipment,
    enemyHpOffset
  );
  return {
    worldId: 'r824-typical-opponent-world-' + String(index + 1).padStart(2, '0'),
    scenario,
    evidenceClass: 'simulator_assumption',
    evidenceRef: 'fixture://r824-typical-world-' + index,
    evidenceSha256: DIGEST(String(index + 1))
  };
});
const typicalPolicyTargetTypes = ['st_low', 'st_high', 'st_rand', 'st_low'];
const typicalPolicies = typicalPolicyTargetTypes.map((targetType, index) =>
  Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-typical-policy-' + String(index + 1).padStart(2, '0'),
    version: 'r376-synthetic-typical-fixture-v1',
    seed: 83100 + index,
    defaultProfile: {
      rotationSlots: ['Judgment Bash'],
      targetType
    }
  })
);
const typicalResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: typicalWorlds,
  opponentPolicies: typicalPolicies,
  legalActionsProvider,
  verifiedRootLegalActions: hybridRootCandidates,
  verifiedRootCandidateSetSha256: hybridDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: hybridDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 16,
  maxCandidates: 3,
  maxCells: 32,
  maxTotalBranches: 1000,
  enableCellResultCache: false
});
const typicalWorkload = typicalResult.diagnostics.performance.workload;
const typicalPerformance = typicalResult.diagnostics.performance;
assert.equal(typicalWorkload.stateWorldCount, 8);
assert.equal(typicalWorkload.opponentPolicyCount, 4);
assert.equal(typicalWorkload.expectedCellCount, 32);
assert.equal(typicalWorkload.scheduledCellCount, 32);
assert.equal(typicalWorkload.completedCellCount, 32);
assert.equal(typicalWorkload.omittedCellCount, 0);
assert.equal(typicalWorkload.candidateCount, 3);
assert.equal(typicalWorkload.candidateOutcomeCount, 96);
assert.equal(typicalWorkload.horizonPlies, 16);
assert.equal(typicalWorkload.remainingUnvisitedCellCount, 0);
assert.equal(typicalWorkload.branchBudgetDeferredCellCount, 0);
assert.equal(typicalResult.evaluation.coverage.gridComplete, true);
assert.equal(typicalResult.evaluation.worldCells.length, 32);
assert.ok(typicalResult.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === hybridRootCandidates.length
    && cell.candidateOutcomes.every(row => row.complete === true && row.terminal === true)
), 'typical workload must preserve every verified root candidate to a terminal outcome in every world-policy cell');
assert.equal(
  typicalResult.evaluation.continuationReceiptCoverage.issuedReceiptCount
    + typicalResult.evaluation.continuationReceiptCoverage.unavailableReceiptCount,
  96,
  'every completed typical candidate branch must have an issued or explicitly unavailable receipt'
);
assert.ok([
  typicalPerformance.latencyMs.p50,
  typicalPerformance.latencyMs.p95,
  typicalPerformance.latencyMs.p99
].every(value => Number.isFinite(value) && value >= 0));
assert.ok(Number.isFinite(typicalPerformance.throughput.cellsPerSecond)
  && typicalPerformance.throughput.cellsPerSecond > 0);
assert.ok(Number.isFinite(typicalPerformance.resources.cpuUserMs)
  && Number.isFinite(typicalPerformance.resources.cpuSystemMs)
  && Number.isFinite(typicalPerformance.resources.rssDeltaBytes));
process.stdout.write(
  'R824 synthetic 5v5 typical profile (capacity evidence only): '
  + JSON.stringify({
    qualification: 'not_qualified_synthetic_only',
    stateWorlds: typicalWorkload.stateWorldCount,
    opponentPolicies: typicalWorkload.opponentPolicyCount,
    completedCells: typicalWorkload.completedCellCount,
    remainingUnvisitedCells: typicalWorkload.remainingUnvisitedCellCount,
    branchBudgetDeferredCells: typicalWorkload.branchBudgetDeferredCellCount,
    omittedCells: typicalWorkload.omittedCellCount,
    rootCandidates: typicalWorkload.candidateCount,
    candidateOutcomes: typicalWorkload.candidateOutcomeCount,
    horizonPlies: typicalWorkload.horizonPlies,
    continuationReceiptsIssued: typicalResult.evaluation.continuationReceiptCoverage.issuedReceiptCount,
    continuationReceiptsUnavailable: typicalResult.evaluation.continuationReceiptCoverage.unavailableReceiptCount,
    latencyMs: typicalPerformance.latencyMs,
    throughput: typicalPerformance.throughput,
    resources: typicalPerformance.resources,
    simulatorIdentity: typicalResult.diagnostics.simulatorIdentity,
    rolloutConfigurationSha256: typicalResult.diagnostics.rolloutConfigurationSha256,
    worldProbabilitiesAssigned: false,
    liveSubmissionAuthorized: false
  }) + '\n'
);

const stressResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: stressWorlds,
  opponentPolicies: stressPolicies,
  legalActionsProvider: stressLegalActionsProvider,
  verifiedRootLegalActions: hybridRootCandidates,
  verifiedRootCandidateSetSha256: hybridDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: hybridDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 3,
  maxCells: 256,
  maxTotalBranches: 10000,
  enableCellResultCache: true,
  cellResultCacheMaxEntries: 256,
  cellResultCacheMaxBytes: 67108864,
  reusePrevalidatedRootActionSet: true
});
const stressWorkload = stressResult.diagnostics.performance.workload;
const stressPerformance = stressResult.diagnostics.performance;
assert.equal(stressWorkload.stateWorldCount, 32);
assert.equal(stressWorkload.opponentPolicyCount, 8);
assert.equal(stressWorkload.expectedCellCount, 256);
assert.equal(stressWorkload.scheduledCellCount, 256);
assert.equal(stressWorkload.completedCellCount, 256);
assert.equal(stressWorkload.omittedCellCount, 0);
assert.equal(stressWorkload.candidateCount, 3);
assert.equal(stressWorkload.candidateOutcomeCount, 768);
assert.equal(stressWorkload.horizonPlies, 32);
assert.equal(
  Object.values(stressWorkload.continuationReceiptUnavailableReasonCounts)
    .reduce((total, count) => total + count, 0),
  stressResult.evaluation.continuationReceiptCoverage.unavailableReceiptCount,
  'stress workload reason-code histogram must account for every unavailable receipt'
);
assert.ok(Object.keys(stressWorkload.continuationReceiptUnavailableReasonCounts)
  .every(reasonCode => /^[A-Z0-9_:]+$/.test(reasonCode)),
  'workload reason counts must expose stable reason codes, not raw exception messages');
assert.equal(stressResult.evaluation.coverage.gridComplete, true);
assert.equal(stressResult.evaluation.worldCells.length, 256);
assert.ok(stressResult.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === hybridRootCandidates.length
    && cell.candidateOutcomes.every(row => row.complete === true && row.terminal === true)
));
assert.equal(
  stressResult.evaluation.continuationReceiptCoverage.issuedReceiptCount
    + stressResult.evaluation.continuationReceiptCoverage.unavailableReceiptCount,
  768,
  'every completed candidate branch must have an issued or explicitly unavailable receipt'
);
assert.ok([
  stressPerformance.latencyMs.p50,
  stressPerformance.latencyMs.p95,
  stressPerformance.latencyMs.p99
].every(value => Number.isFinite(value) && value >= 0));
assert.ok(Number.isFinite(stressPerformance.throughput.cellsPerSecond)
  && stressPerformance.throughput.cellsPerSecond > 0);
assert.ok(Number.isFinite(stressPerformance.resources.cpuUserMs)
  && Number.isFinite(stressPerformance.resources.cpuSystemMs)
  && Number.isFinite(stressPerformance.resources.rssDeltaBytes));
assert.equal(stressResult.diagnostics.performance.cellResultCache.hits, 0);
assert.equal(stressResult.diagnostics.performance.cellResultCache.misses, 256);
assert.equal(stressResult.diagnostics.performance.cellResultCache.stored, 256);
assert.equal(stressResult.diagnostics.performance.cellResultCache.entryCount, 256);
assert.equal(stressResult.diagnostics.rolloutConfiguration.reusePrevalidatedRootActionSet, true,
  'the benchmark must opt into reuse only for its state-only synthetic provider');
assert.equal(stressRootProviderCalls.preflight, 256,
  'each world-policy cell must retain one independently prepared root preflight');
assert.equal(stressRootProviderCalls.forcedRootSimulation, 0,
  'an exact prepared-root state must reuse its prevalidated candidate set in every forced branch');
const reusedForcedRootProviderCalls = stressWorkload.completedCellCount * stressWorkload.candidateCount;
assert.equal(reusedForcedRootProviderCalls, 768,
  'the 256-cell × 3-candidate stress grid should avoid one redundant root provider/validator call per branch');

const warmStressResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: stressWorlds,
  opponentPolicies: stressPolicies,
  legalActionsProvider: stressLegalActionsProvider,
  verifiedRootLegalActions: hybridRootCandidates,
  verifiedRootCandidateSetSha256: hybridDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: hybridDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 3,
  maxCells: 256,
  maxTotalBranches: 10000,
  enableCellResultCache: true,
  cellResultCacheMaxEntries: 256,
  cellResultCacheMaxBytes: 67108864,
  reusePrevalidatedRootActionSet: true
});
const warmStressCache = warmStressResult.diagnostics.performance.cellResultCache;
const warmStressPerformance = warmStressResult.diagnostics.performance;
assert.equal(warmStressCache.hits, 256,
  'the full repeated 32-world × 8-policy stress grid must be served from completed cache cells');
assert.equal(warmStressCache.misses, 0);
assert.equal(warmStressCache.stored, 0);
assert.equal(warmStressCache.hitRate, 1);
assert.equal(warmStressPerformance.workload.cachedCellCount, 256);
assert.equal(warmStressPerformance.workload.computedCellCount, 0);
assert.equal(warmStressPerformance.workload.candidateOutcomeCount, 768);
assert.equal(warmStressResult.evaluation.coverage.gridComplete, true);
assert.equal(warmStressResult.evaluation.worldCells.length, 256);
assert.ok(stressResult.evaluation.worldCells.every((cell, index) =>
  warmStressResult.evaluation.worldCells[index] === cell),
  'cache replay must reuse the exact immutable stress cell and same-process continuation receipt objects');
assert.deepEqual(
  warmStressResult.evaluation.worldCells.map(cell => cell.candidateOutcomes.map(row => row.trajectorySha256)),
  stressResult.evaluation.worldCells.map(cell => cell.candidateOutcomes.map(row => row.trajectorySha256))
);
assert.ok(Number.isFinite(warmStressPerformance.latencyMs.total)
  && warmStressPerformance.latencyMs.total >= 0);
assert.ok(Number.isFinite(warmStressPerformance.resources.rssDeltaBytes));

// Same-host default-off cold control. This deliberately runs after the
// opt-in cold grid and warm replay, so report the order and do not treat the
// comparison as a production SLA or a balanced benchmark suite.
const defaultOffRootProviderCalls = {
  preflight: 0,
  forcedRootSimulation: 0
};
const defaultOffLegalActionsProvider = (roster, currentActorId, context = {}) => {
  if (context.phase === 'counterfactual_root_preflight') {
    defaultOffRootProviderCalls.preflight += 1;
  } else if (context.phase === 'simulation' && context.ply === 0) {
    defaultOffRootProviderCalls.forcedRootSimulation += 1;
  }
  return legalActionsProvider(roster, currentActorId, context);
};
const defaultOffStressResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: stressWorlds,
  opponentPolicies: stressPolicies,
  legalActionsProvider: defaultOffLegalActionsProvider,
  verifiedRootLegalActions: hybridRootCandidates,
  verifiedRootCandidateSetSha256: hybridDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: hybridDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 3,
  maxCells: 256,
  maxTotalBranches: 10000,
  enableCellResultCache: true,
  cellResultCacheMaxEntries: 256,
  cellResultCacheMaxBytes: 67108864
});
const defaultOffStressPerformance = defaultOffStressResult.diagnostics.performance;
assert.equal(defaultOffStressResult.diagnostics.rolloutConfiguration.reusePrevalidatedRootActionSet, false);
assert.equal(defaultOffStressResult.diagnostics.performance.workload.completedCellCount, 256);
assert.equal(defaultOffStressResult.evaluation.worldCells.length, 256);
assert.equal(defaultOffStressResult.evaluation.continuationReceiptCoverage.issuedReceiptCount
  + defaultOffStressResult.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 768);
assert.equal(defaultOffStressResult.diagnostics.performance.cellResultCache.misses, 256);
assert.equal(defaultOffStressResult.diagnostics.performance.cellResultCache.stored, 256);
assert.equal(defaultOffRootProviderCalls.preflight, 256);
assert.equal(defaultOffRootProviderCalls.forcedRootSimulation, 768,
  'the full default-off control must preserve one branch-local root provider/validator call per candidate');

// Compare cold, non-cached execution in the same process with the same
// worlds, policies, candidate set, provider and horizon. Alternate mode order
// so a single warm/cold ordering effect cannot consistently favor one mode.
function comparableR824Receipt(receipt) {
  if (!receipt) return null;
  const comparable = structuredClone(receipt);
  // These fields intentionally bind the execution mode, rather than gameplay
  // semantics. Everything else in the receipt remains under equality review.
  delete comparable.rolloutConfiguration;
  delete comparable.rolloutConfigurationSha256;
  delete comparable.receiptSha256;
  return comparable;
}
function comparableR824Cells(result) {
  return result.evaluation.worldCells.map(cell => ({
    worldId: cell.worldId,
    worldStateSha256: cell.worldStateSha256,
    knownnessSha256: cell.knownnessSha256,
    candidateOutcomes: cell.candidateOutcomes.map(outcome => ({
      ...outcome,
      continuationReceipt: comparableR824Receipt(outcome.continuationReceipt)
    }))
  }));
}
assert.deepEqual(
  comparableR824Cells(defaultOffStressResult),
  comparableR824Cells(stressResult),
  'cached cold default-off and opt-in runs must preserve every semantic outcome and receipt field'
);

function runR824PairedColdMeasurement(reusePrevalidatedRootActionSet) {
  const rootProviderCalls = { preflight: 0, forcedRootSimulation: 0 };
  const measuredLegalActionsProvider = (roster, currentActorId, context = {}) => {
    if (context.phase === 'counterfactual_root_preflight') rootProviderCalls.preflight += 1;
    else if (context.phase === 'simulation' && context.ply === 0) rootProviderCalls.forcedRootSimulation += 1;
    return legalActionsProvider(roster, currentActorId, context);
  };
  const memoryBefore = process.memoryUsage();
  const cpuBefore = process.cpuUsage();
  const wallStartedAt = process.hrtime.bigint();
  const result = Ensemble.runOpponentPolicyEnsemble({
    worlds: stressWorlds,
    opponentPolicies: stressPolicies,
    legalActionsProvider: measuredLegalActionsProvider,
    verifiedRootLegalActions: hybridRootCandidates,
    verifiedRootCandidateSetSha256: hybridDecisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity: hybridDecisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 3,
    maxCells: 256,
    maxTotalBranches: 10000,
    enableCellResultCache: false,
    reusePrevalidatedRootActionSet
  });
  const wallElapsedMs = Number(process.hrtime.bigint() - wallStartedAt) / 1e6;
  const cpuElapsed = process.cpuUsage(cpuBefore);
  const memoryAfter = process.memoryUsage();
  const performance = result.diagnostics.performance;
  const workload = performance.workload;
  assert.equal(workload.expectedCellCount, 256);
  assert.equal(workload.completedCellCount, 256);
  // The no-cache path omits cachedCellCount rather than emitting zero.
  assert.equal(workload.cachedCellCount ?? 0, 0,
    'cache-disabled execution has no cache hits, even though cache counters are omitted from the public diagnostic shape');
  assert.equal(workload.computedCellCount ?? workload.completedCellCount, 256,
    'with no cache and all cells complete, every completed cell was computed');
  assert.equal(workload.candidateOutcomeCount, 768);
  assert.equal(result.evaluation.continuationReceiptCoverage.issuedReceiptCount, 768);
  assert.equal(rootProviderCalls.preflight, 256);
  assert.equal(rootProviderCalls.forcedRootSimulation,
    reusePrevalidatedRootActionSet ? 0 : 768);
  return {
    result,
    measurement: {
      mode: reusePrevalidatedRootActionSet ? 'opt_in' : 'default_off',
      cacheEnabled: false,
      wallElapsedMs,
      runnerElapsedMs: performance.latencyMs.total,
      harnessAndSetupOverheadMs: wallElapsedMs - performance.latencyMs.total,
      cellLatencyMs: {
        p50: performance.latencyMs.p50,
        p95: performance.latencyMs.p95,
        p99: performance.latencyMs.p99
      },
      throughputCellsPerSecond: performance.throughput.cellsPerSecond,
      runnerCpuMs: {
        user: performance.resources.cpuUserMs,
        system: performance.resources.cpuSystemMs
      },
      processCpuMs: {
        user: cpuElapsed.user / 1000,
        system: cpuElapsed.system / 1000
      },
      processMemoryDeltaBytes: {
        rss: memoryAfter.rss - memoryBefore.rss,
        heapUsed: memoryAfter.heapUsed - memoryBefore.heapUsed
      },
      runnerRssDeltaBytes: performance.resources.rssDeltaBytes,
      rootProviderCalls
    }
  };
}
const pairedR824Measurements = [];
for (const order of [
  [false, true],
  [true, false],
  [false, true]
]) {
  const runs = order.map(runR824PairedColdMeasurement);
  const defaultOff = runs.find(run => !run.result.diagnostics.rolloutConfiguration.reusePrevalidatedRootActionSet);
  const optIn = runs.find(run => run.result.diagnostics.rolloutConfiguration.reusePrevalidatedRootActionSet);
  assert.ok(defaultOff && optIn);
  assert.deepEqual(
    comparableR824Cells(defaultOff.result),
    comparableR824Cells(optIn.result),
    'paired default-off and opt-in rollouts must preserve every semantic outcome and receipt field'
  );
  pairedR824Measurements.push({
    order: order.map(enabled => enabled ? 'opt_in' : 'default_off'),
    defaultOff: defaultOff.measurement,
    optIn: optIn.measurement,
    optInToDefaultOffWallRatio:
      optIn.measurement.wallElapsedMs / defaultOff.measurement.wallElapsedMs,
    optInToDefaultOffRunnerRatio:
      optIn.measurement.runnerElapsedMs / defaultOff.measurement.runnerElapsedMs
  });
}

function profileR824Operation(operation, iterations = 400) {
  const samplesUs = [];
  let sink = null;
  for (let index = 0; index < iterations; index += 1) {
    const startedAt = process.hrtime.bigint();
    sink = operation();
    samplesUs.push(Number(process.hrtime.bigint() - startedAt) / 1000);
  }
  const sorted = samplesUs.slice().sort((a, b) => a - b);
  const percentile = q => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
  return {
    iterations,
    totalMs: samplesUs.reduce((sum, value) => sum + value, 0) / 1000,
    meanUs: samplesUs.reduce((sum, value) => sum + value, 0) / samplesUs.length,
    p50Us: percentile(0.50),
    p95Us: percentile(0.95),
    p99Us: percentile(0.99),
    sinkDigestOrCount: typeof sink === 'string' ? sink : Array.isArray(sink) ? sink.length : null
  };
}
const rootDigestProfileRoster = stressWorlds[0].scenario.initialState;
const rootActionCloneProfile = profileR824Operation(
  () => structuredClone(hybridRootCandidates)
);
const preparedRosterHashProfile = profileR824Operation(
  () => runner.hashJson(rootDigestProfileRoster)
);

process.stdout.write(
  'R824 synthetic 5v5 stress profile (capacity evidence only): '
  + JSON.stringify({
    qualification: 'not_qualified_synthetic_only',
    stateWorlds: stressWorkload.stateWorldCount,
    opponentPolicies: stressWorkload.opponentPolicyCount,
    completedCells: stressWorkload.completedCellCount,
    rootCandidates: stressWorkload.candidateCount,
    candidateOutcomes: stressWorkload.candidateOutcomeCount,
    horizonPlies: stressWorkload.horizonPlies,
    continuationReceiptsIssued: stressResult.evaluation.continuationReceiptCoverage.issuedReceiptCount,
    continuationReceiptsUnavailable: stressResult.evaluation.continuationReceiptCoverage.unavailableReceiptCount,
    continuationReceiptUnavailableReasonCounts: stressWorkload.continuationReceiptUnavailableReasonCounts,
    coldCache: stressResult.diagnostics.performance.cellResultCache,
    latencyMs: stressPerformance.latencyMs,
    throughput: stressPerformance.throughput,
    resources: stressPerformance.resources,
    rootActionProviderCalls: {
      preflight: stressRootProviderCalls.preflight,
      forcedRootSimulation: stressRootProviderCalls.forcedRootSimulation,
      reuseOptIn: stressResult.diagnostics.rolloutConfiguration.reusePrevalidatedRootActionSet,
      avoidedForcedRootSimulationCalls: reusedForcedRootProviderCalls,
      defaultOffControl: {
        preflight: fallbackRootProviderCalls.preflight,
        forcedRootSimulation: fallbackRootProviderCalls.forcedRootSimulation
      }
    },
    warmCache: {
      ...warmStressCache,
      latencyMs: warmStressPerformance.latencyMs,
      throughput: warmStressPerformance.throughput,
      resources: warmStressPerformance.resources,
      speedupRatio: warmStressPerformance.latencyMs.total > 0
        ? stressPerformance.latencyMs.total / warmStressPerformance.latencyMs.total : null
    },
    sameHostDefaultOffColdControl: {
      measurementOrder: 'after_opt_in_cold_and_warm_replay',
      latencyMs: defaultOffStressPerformance.latencyMs,
      throughput: defaultOffStressPerformance.throughput,
      resources: defaultOffStressPerformance.resources,
      rootActionProviderCalls: defaultOffRootProviderCalls,
      cellResultCache: defaultOffStressResult.diagnostics.performance.cellResultCache
    },
    sameHostColdComparison: {
      optimizedVsDefaultOffElapsedRatio: stressPerformance.latencyMs.total
        / defaultOffStressPerformance.latencyMs.total,
      optimizedVsDefaultOffThroughputRatio: stressPerformance.throughput.cellsPerSecond
        / defaultOffStressPerformance.throughput.cellsPerSecond,
      comparisonLimit: 'synthetic_single_host_sequential_control; not a balanced production benchmark'
    },
    pairedColdNoCacheMeasurements: {
      workload: '32 state worlds × 8 response policies × 3 root candidates × 32 plies',
      repeats: pairedR824Measurements.length,
      measurements: pairedR824Measurements,
      semanticEquality: 'all candidate outcomes and continuation receipt payloads equal after excluding only mode-bound rollout config/digest fields',
      qualification: 'not_qualified_synthetic_only'
    },
    addedOperationMicroprofile: {
      sourceSemantics: 'hashJson uses stable JSON serialization plus SHA-256; clone is structuredClone',
      preparedRosterHash: preparedRosterHashProfile,
      perBranchRootActionSetClone: rootActionCloneProfile,
      additionalPreparedStateRehashesAfterSchedulerDigestReuse: 0,
      qualification: 'synthetic operation microprofile; not a production workload SLA'
    },
    simulatorIdentity: stressResult.diagnostics.simulatorIdentity,
    rolloutConfigurationSha256: stressResult.diagnostics.rolloutConfigurationSha256,
    worldProbabilitiesAssigned: false,
    liveSubmissionAuthorized: false
  }) + '\\n'
);


process.stdout.write(
  'R824 maintained Engine integration passed: two opponent-state worlds × two stateful R376 response policies, '
  + 'three provider-emitted synthetic root target candidates retained, and multi-turn terminal continuations recorded. '
  + 'Synthetic mechanics/inventory only; no WPR qualification or live action authority.\n'
);


// The maintained Engine's caster-owned Taunt clock must be visible to the
// opposing R376 policy at its first response decision. The policy preference
// narrows only the already-supplied legal targets; disabling that preference
// leaves the same two legal targets and lets st_low pick the lower-HP ally.
const tauntScenarios = scenarios.map((sourceScenario, index) => {
  const scenario = structuredClone(sourceScenario);
  scenario.scenarioId = 'r824-taunt-target-world-' + String(index + 1);
  scenario.sourceMatchId = 'r824-taunt-target-match-' + String(index + 1);
  const taunter = scenario.initialState.find(unit => String(unit.id) === 'ally-paladin-1');
  assert.ok(taunter);
  const designatedResponder = scenario.initialState.find(unit => String(unit.id) === 'enemy-paladin-1');
  assert.ok(designatedResponder);
  designatedResponder.hp = 1000000000;
  designatedResponder.maxHP = 1000000000;
  designatedResponder.alive = true;
  for (const unit of scenario.initialState) {
    if (String(unit.side) === 'enemy' && String(unit.id) !== 'enemy-paladin-1') {
      unit.hp = 0;
      unit.alive = false;
    }
  }
  return scenario;
});
const tauntWorlds = tauntScenarios.map((scenario, index) => ({
  worldId: 'r824-taunt-target-opponent-world-' + String(index + 1),
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-taunt-target-world-' + String(index + 1),
  evidenceSha256: DIGEST(index === 0 ? 'e' : 'f')
}));
function tauntTargetLegalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('Taunt fixture received an unknown actor');
  const eligibleTargetIds = roster.filter(unit => unit.slotVacant !== true
    && unit.side !== actor.side && unit.alive === true && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const actionSkill = String(currentActorId) === actorId ? 'Taunt' : 'Judgment Bash';
  const actions = eligibleTargetIds.map(targetId => ({
    actionId: 'r824-taunt-fixture:' + context.scenarioId + ':' + currentActorId + ':' + targetId,
    actorId: String(currentActorId),
    skill: actionSkill,
    kind: 'atk',
    targetId,
    turnBonus: 1,
    tokenTransition: {
      cost: actionSkill === 'Taunt' ? 10 : 5,
      gain: 0,
      max: actor.tokensMax,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    },
    tokenTransitionEvidence: FIXTURE_EVIDENCE
  }));
  const eligibleSet = new Set(eligibleTargetIds);
  const excludedUnits = roster.filter(unit => !eligibleSet.has(String(unit.id))).map(unit => ({
    unitId: String(unit.id),
    reason: unit.side === actor.side ? 'same_side_not_attackable' : 'defeated_target',
    evidence: FIXTURE_EVIDENCE
  }));
  const declaredSkillNames = runner.listCatalogAttackSkills('Paladin');
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills('Paladin');
  const excludedSkills = declaredSkillNames.filter(name => name !== actionSkill).map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'taunt_fixture_inventory_exclusion',
    reason: 'This focused fixture supplies only the named synthetic attack skill.',
    evidence: FIXTURE_EVIDENCE
  }));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'taunt_fixture_native_action_exclusion',
    reason: 'This focused fixture does not declare native support actions.',
    evidence: FIXTURE_EVIDENCE
  }));
  return {
    complete: true,
    evidence: FIXTURE_EVIDENCE,
    coverage: {
      evaluatedUnitIds: roster.map(unit => String(unit.id)),
      eligibleTargetIds,
      excludedUnits,
      declaredSkillNames,
      skillNames: [actionSkill],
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
const tauntRootProvided = tauntTargetLegalActionsProvider(
  structuredClone(tauntScenarios[0].initialState),
  actorId,
  { scenarioId: tauntScenarios[0].scenarioId, phase: 'taunt_fixture_root_preflight' }
);
assert.equal(tauntRootProvided.complete, true);
assert.equal(tauntRootProvided.actions.length, 1);
const tauntRootCandidates = runner.validateActionSet(
  tauntScenarios[0].initialState,
  actorId,
  tauntRootProvided
);
assert.equal(tauntRootCandidates.length, 1);
assert.equal(tauntRootCandidates[0].skill, 'Taunt');
assert.equal(tauntRootCandidates[0].targetId, 'enemy-paladin-1');
const tauntDecisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(tauntScenarios[0].initialState),
  candidateSetSha256: runner.hashJson(tauntRootCandidates),
  candidateCount: tauntRootCandidates.length
};
const tauntLegalActionProviderIdentity = {
  id: 'r824-taunt-target-synthetic-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-taunt-target-synthetic-legal-actions',
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const tauntAwareSelections = [];
const tauntUnawareSelections = [];
function makeTrackedTauntPolicyDescriptor(id, tauntAware, selections) {
  const base = Ensemble.createR376OpponentPolicyDescriptor({
    id,
    version: 'r376-taunt-target-preference-regression-v1',
    seed: 82477,
    defaultProfile: {
      rotationSlots: ['Judgment Bash'],
      targetType: 'st_low'
    },
    configuration: { tauntAwareTargetPreference: tauntAware }
  });
  return {
    id: base.id,
    version: base.version,
    configSha256: base.configSha256,
    createPolicy() {
      const delegate = base.createPolicy();
      return {
        id: base.id,
        version: base.version,
        configSha256: base.configSha256,
        selectAction(input) {
          const selectedHandle = delegate.selectAction(input);
          const selected = input.candidates.find(candidate => candidate.handle === selectedHandle);
          if (input.observation.perspective.actorRef === 'self:1' && input.ply === 1) {
            const target = input.observation.units.find(unit => unit.ref === selected?.target);
            selections.push({
              actorRef: input.observation.perspective.actorRef,
              ply: input.ply,
              observationSha256: runner.hashJson(input.observation),
              candidateSetSha256: runner.hashJson(input.candidates),
              candidateTargetRefs: input.candidates.map(candidate => candidate.target),
              selectedTargetRef: selected?.target ?? null,
              selectedTargetHp: target?.public?.hp ?? null,
              selectedTargetTauntTurns: target?.public?.tauntTurnsRemaining ?? null
            });
          }
          return selectedHandle;
        },
        snapshotState() {
          return delegate.snapshotState();
        },
        restoreState(snapshot) {
          return delegate.restoreState(snapshot);
        }
      };
    }
  };
}
const tauntAwarePolicy = makeTrackedTauntPolicyDescriptor(
  'r824-taunt-aware-st-low-policy',
  true,
  tauntAwareSelections
);
const tauntUnawarePolicy = makeTrackedTauntPolicyDescriptor(
  'r824-taunt-unaware-st-low-policy',
  false,
  tauntUnawareSelections
);
const tauntResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: tauntWorlds,
  opponentPolicies: [tauntAwarePolicy, tauntUnawarePolicy],
  legalActionsProvider: tauntTargetLegalActionsProvider,
  verifiedRootLegalActions: tauntRootCandidates,
  verifiedRootCandidateSetSha256: tauntDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity: tauntLegalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: tauntDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 1,
  maxCells: 4,
  maxTotalBranches: 4
});
assert.equal(tauntResult.evaluation.coverage.gridComplete, true);
assert.equal(tauntResult.evaluation.worldCells.length, 4);
assert.ok(tauntResult.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === 1
    && cell.candidateOutcomes[0].complete === true
    && cell.candidateOutcomes[0].terminal === true
));
assert.equal(tauntAwareSelections.length, tauntWorlds.length);
assert.equal(tauntUnawareSelections.length, tauntWorlds.length);
for (const aware of tauntAwareSelections) {
  assert.equal(aware.actorRef, 'self:1');
  assert.equal(aware.ply, 1);
  assert.equal(aware.selectedTargetRef, 'opponent:1',
    'the R376 taunt-aware policy must prioritize the live taunter in the same supplied legal target set');
  assert.ok(aware.selectedTargetHp > 100,
    'the taunt-aware policy must select the higher-HP taunter, even after retaliation has damaged it');
  assert.equal(aware.selectedTargetTauntTurns, 1,
    'the real Engine Taunt aura must survive the caster action and be visible at the opposing response');
  const paired = tauntUnawareSelections.find(row =>
    row.observationSha256 === aware.observationSha256);
  assert.ok(paired, 'the taunt-aware and taunt-unaware policies must receive the identical decision-time observation');
  assert.equal(paired.candidateSetSha256, aware.candidateSetSha256);
  assert.deepEqual(paired.candidateTargetRefs, aware.candidateTargetRefs);
  assert.deepEqual(paired.candidateTargetRefs.sort(), ['opponent:1', 'opponent:2']);
}
for (const unaware of tauntUnawareSelections) {
  assert.equal(unaware.actorRef, 'self:1');
  assert.equal(unaware.ply, 1);
  assert.equal(unaware.selectedTargetRef, 'opponent:2',
    'the same st_low policy without the Taunt preference must select the lower-HP legal target');
  assert.equal(unaware.selectedTargetHp, 100);
  assert.equal(unaware.selectedTargetTauntTurns, 0);
}

// Exercise the same Taunt root through the maintained R173 counterfactual
// Engine trace so that the fixture's token-cost evidence is checked against
// committed before/after combatant snapshots, not only against policy inputs.
const tauntTokenLedgerProviderIdentity = {
  id: 'r824-taunt-token-ledger-provider',
  configSha256: runner.hashJson({
    id: 'r824-taunt-token-ledger-provider',
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const tauntTokenLedgerOpponentIdentity = {
  id: 'r824-taunt-token-ledger-opponent',
  configSha256: runner.hashJson({ id: 'r824-taunt-token-ledger-opponent', selected: 'candidate:0' })
};
const tauntTokenLedgerControlledPolicyIdentity = {
  id: 'r824-taunt-token-ledger-controlled-policy',
  configSha256: runner.hashJson({ id: 'r824-taunt-token-ledger-controlled-policy', selected: 'candidate:0' })
};
const tauntTokenLedgerTrace = runner.runCounterfactualActionComparison({
  scenarios: [tauntScenarios[0]],
  legalActionsProvider: tauntTargetLegalActionsProvider,
  opponentPolicy: actions => actions[0],
  opponentPolicyId: tauntTokenLedgerOpponentIdentity.id,
  opponentPolicyVersion: 'v1',
  opponentPolicyConfigHash: tauntTokenLedgerOpponentIdentity.configSha256,
  legalActionProviderId: tauntTokenLedgerProviderIdentity.id,
  legalActionProviderConfigHash: tauntTokenLedgerProviderIdentity.configSha256,
  continuationPolicy: 'actor_observable_policy',
  informationMode: 'full_information_diagnostic',
  actorObservablePolicy: () => 'candidate:0',
  actorObservablePolicyId: tauntTokenLedgerControlledPolicyIdentity.id,
  actorObservablePolicyVersion: 'v1',
  actorObservablePolicyConfigHash: tauntTokenLedgerControlledPolicyIdentity.configSha256,
  perspectiveSide: 'ally',
  searchPlies: 2,
  nodeBudget: 8,
  maxPlies: 32,
  maxCandidates: 1,
  maxTotalBranches: 1
});
assert.equal(tauntTokenLedgerTrace.metadata.syntheticOnly, true);
assert.equal(tauntTokenLedgerTrace.decisions.length, 1);
assert.equal(tauntTokenLedgerTrace.decisions[0].rankedActions.length, 1);
assert.equal(tauntTokenLedgerTrace.traces.length, 1);
const tauntTokenEvents = tauntTokenLedgerTrace.traces[0].events.filter(event =>
  event.type === 'attack_action' && event.tokenTransition != null);
const tauntRootTokenEvent = tauntTokenEvents.find(event =>
  event.actorId === 'ally-paladin-1' && event.skill === 'Taunt');
const tauntResponseTokenEvent = tauntTokenEvents.find(event =>
  event.actorId === 'enemy-paladin-1' && event.skill === 'Judgment Bash');
assert.ok(tauntRootTokenEvent, 'the forced Taunt root must emit an Engine token-transition event');
assert.ok(tauntResponseTokenEvent, 'the opposing Judgment Bash response must emit an Engine token-transition event');
assert.ok(tauntTokenEvents.indexOf(tauntResponseTokenEvent) > tauntTokenEvents.indexOf(tauntRootTokenEvent),
  'the opponent token transition must follow the exact forced root action');
for (const [event, expectedActorId, expectedBefore, expectedCost, expectedAfter] of [
  [tauntRootTokenEvent, 'ally-paladin-1', 100, 10, 90],
  [tauntResponseTokenEvent, 'enemy-paladin-1', 100, 5, 95]
]) {
  assert.equal(event.actorId, expectedActorId);
  assert.equal(event.tokenTransition.before, expectedBefore);
  assert.equal(event.tokenTransition.cost, expectedCost);
  assert.equal(event.tokenTransition.costPhase, 'after_action');
  assert.equal(event.tokenTransition.afterCost, expectedAfter);
  assert.equal(event.tokenTransition.after, expectedAfter);
  assert.equal(event.tokenTransition.appliedGain, 0);
  const beforeActor = event.stateBeforeSnapshot.find(unit => String(unit.id) === expectedActorId);
  const afterActor = event.stateAfterSnapshot.find(unit => String(unit.id) === expectedActorId);
  assert.ok(beforeActor, 'the action event must retain the actor pre-state');
  assert.ok(afterActor, 'the action event must retain the actor post-state');
  assert.equal(beforeActor.tokens, expectedBefore);
  assert.equal(afterActor.tokens, expectedAfter,
    'the Engine roster must reconcile to the explicit per-action token ledger');
}

// Pair the same Taunt root and first opponent reply with and without an
// explicitly source-owned Oathshield on a second teammate. The root attack
// may retaliate against its caster, so keep the shield recipient separate;
// the response policy then directs the same legal reply to that teammate.
const tauntShieldPairBaselineScenario = structuredClone(tauntScenarios[0]);
const tauntShieldPairBaselineRecipient = tauntShieldPairBaselineScenario.initialState.find(unit =>
  String(unit.id) === 'ally-paladin-2');
assert.ok(tauntShieldPairBaselineRecipient);
tauntShieldPairBaselineRecipient.hp = 75000;
tauntShieldPairBaselineRecipient.maxHP = 75000;
tauntShieldPairBaselineRecipient.alive = true;
tauntShieldPairBaselineRecipient.shield = 0;
tauntShieldPairBaselineRecipient.oathShieldLayer = null;
const tauntShieldPairScenario = structuredClone(tauntShieldPairBaselineScenario);
const tauntShieldPairRecipient = tauntShieldPairScenario.initialState.find(unit =>
  String(unit.id) === 'ally-paladin-2');
tauntShieldPairRecipient.shield = 5;
tauntShieldPairRecipient.oathShieldLayer = { remaining: 5, capacity: 5, turnsRemaining: 2 };
function getTauntShieldPairRootCandidates(scenario, phase) {
  const provided = tauntTargetLegalActionsProvider(
    structuredClone(scenario.initialState),
    actorId,
    { scenarioId: scenario.scenarioId, phase }
  );
  assert.equal(provided.complete, true);
  return runner.validateActionSet(scenario.initialState, actorId, provided);
}
const tauntShieldPairBaselineRootCandidates = getTauntShieldPairRootCandidates(
  tauntShieldPairBaselineScenario, 'taunt_shield_baseline_root_preflight'
);
const tauntShieldPairRootCandidates = getTauntShieldPairRootCandidates(
  tauntShieldPairScenario, 'taunt_shielded_root_preflight'
);
assert.deepEqual(
  tauntShieldPairRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  tauntShieldPairBaselineRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  'an opponent shield on a teammate must not change the controlled actor verified root candidates'
);
const tauntShieldPairOpponentIdentity = {
  id: 'r824-taunt-shield-paired-opponent',
  configSha256: runner.hashJson({ id: 'r824-taunt-shield-paired-opponent', targetId: 'ally-paladin-2' })
};
const tauntShieldPairControlledIdentity = {
  id: 'r824-taunt-shield-paired-controlled',
  configSha256: runner.hashJson({ id: 'r824-taunt-shield-paired-controlled', selected: 'candidate:0' })
};
function runTauntShieldPairTrace(scenario) {
  return runner.runCounterfactualActionComparison({
    scenarios: [scenario],
    legalActionsProvider: tauntTargetLegalActionsProvider,
    opponentPolicy: actions => actions.find(action => String(action.targetId) === 'ally-paladin-2'),
    opponentPolicyId: tauntShieldPairOpponentIdentity.id,
    opponentPolicyVersion: 'v1',
    opponentPolicyConfigHash: tauntShieldPairOpponentIdentity.configSha256,
    legalActionProviderId: tauntTokenLedgerProviderIdentity.id,
    legalActionProviderConfigHash: tauntTokenLedgerProviderIdentity.configSha256,
    continuationPolicy: 'actor_observable_policy',
    informationMode: 'full_information_diagnostic',
    actorObservablePolicy: () => 'candidate:0',
    actorObservablePolicyId: tauntShieldPairControlledIdentity.id,
    actorObservablePolicyVersion: 'v1',
    actorObservablePolicyConfigHash: tauntShieldPairControlledIdentity.configSha256,
    perspectiveSide: 'ally',
    searchPlies: 2,
    nodeBudget: 8,
    maxPlies: 32,
    maxCandidates: 1,
    maxTotalBranches: 1
  });
}
const tauntShieldPairBaselineTrace = runTauntShieldPairTrace(tauntShieldPairBaselineScenario);
const tauntShieldPairTrace = runTauntShieldPairTrace(tauntShieldPairScenario);
assert.equal(tauntShieldPairBaselineTrace.metadata.syntheticOnly, true);
assert.equal(tauntShieldPairTrace.metadata.syntheticOnly, true);
assert.deepEqual(
  tauntShieldPairTrace.decisions[0].rootLegalActions.map(action => runner.counterfactualActionExecutionKey(action)),
  tauntShieldPairBaselineTrace.decisions[0].rootLegalActions.map(action => runner.counterfactualActionExecutionKey(action))
);
const tauntShieldPairEvents = tauntShieldPairTrace.traces[0].events.filter(event => event.type === 'attack_action');
const tauntShieldPairRootEvent = tauntShieldPairEvents.find(event =>
  event.actorId === 'ally-paladin-1' && event.skill === 'Taunt');
const tauntShieldPairResponseEvent = tauntShieldPairEvents.find(event =>
  event.actorId === 'enemy-paladin-1' && event.skill === 'Judgment Bash');
const tauntShieldPairBaselineResponse = tauntShieldPairBaselineTrace.traces[0].events.find(event =>
  event.type === 'attack_action'
    && event.actorId === 'enemy-paladin-1'
    && event.skill === 'Judgment Bash'
);
assert.ok(tauntShieldPairRootEvent, 'the paired shield trace must execute the Taunt root');
assert.ok(tauntShieldPairResponseEvent, 'the shielded trace must execute the opponent Judgment Bash response');
assert.ok(tauntShieldPairBaselineResponse, 'the unshielded control must execute the same opponent response');
assert.equal(tauntShieldPairResponseEvent.targetId, 'ally-paladin-2');
assert.equal(tauntShieldPairBaselineResponse.targetId, tauntShieldPairResponseEvent.targetId,
  'both runs must apply the same opponent response to the same teammate');
assert.ok(tauntShieldPairEvents.indexOf(tauntShieldPairResponseEvent) > tauntShieldPairEvents.indexOf(tauntShieldPairRootEvent),
  'the shielded opponent response must follow the exact Taunt root action');
const tauntShieldPairTraceEvents = tauntShieldPairTrace.traces[0].events;
const tauntShieldPairRootEventIndex = tauntShieldPairTraceEvents.indexOf(tauntShieldPairRootEvent);
assert.ok(tauntShieldPairRootEventIndex >= 0,
  'the forced Taunt root must be present in the ordered Engine trace');
const tauntRootOwnerTurnEndIndex = tauntShieldPairTraceEvents.findIndex((event, index) =>
  index > tauntShieldPairRootEventIndex
    && event.type === 'owner_turn_end'
    && event.actorId === 'ally-paladin-1');
assert.ok(tauntRootOwnerTurnEndIndex > tauntShieldPairRootEventIndex,
  'the Taunt caster owner-turn-end event after the root must be recorded');
const tauntRootOwnerTurnEndEvent = tauntShieldPairTraceEvents[tauntRootOwnerTurnEndIndex];
const shieldRecipientAtRootOwnerEnd = tauntRootOwnerTurnEndEvent.stateAfterSnapshot.find(unit =>
  String(unit.id) === 'ally-paladin-2');
assert.equal(shieldRecipientAtRootOwnerEnd?.alive, true);
assert.ok(shieldRecipientAtRootOwnerEnd.hp > 0);
assert.equal(shieldRecipientAtRootOwnerEnd.shield, 5,
  'the teammate Oathshield must remain intact at the Taunt caster owner-turn end');
assert.equal(shieldRecipientAtRootOwnerEnd.oathShieldLayer.remaining, 5);
assert.equal(shieldRecipientAtRootOwnerEnd.oathShieldLayer.turnsRemaining, 2,
  'the teammate recipient clock must not advance when the Taunt caster ends their turn');
const tauntShieldPairResponseIndex = tauntShieldPairTraceEvents.indexOf(tauntShieldPairResponseEvent);
assert.ok(tauntShieldPairResponseIndex > tauntRootOwnerTurnEndIndex,
  'the opponent response must follow the Taunt root owner-turn-end event');
const shieldedResponseDamage = tauntShieldPairResponseEvent.targetDamageTransaction;
const judgmentBashRules = skillRules.getSkill('Judgment Bash');
assert.equal(judgmentBashRules.pierce, false,
  'Judgment Bash must use the maintained non-piercing, shield-respecting skill rule');
assert.ok(shieldedResponseDamage.input > 0,
  'the same opponent response must connect with positive pre-shield damage');
const unshieldedResponseDamage = tauntShieldPairBaselineResponse.targetDamageTransaction;
const shieldedResponseBefore = tauntShieldPairResponseEvent.stateBeforeSnapshot.find(unit =>
  String(unit.id) === 'ally-paladin-2');
const shieldedResponseAttackerBefore = tauntShieldPairResponseEvent.stateBeforeSnapshot.find(unit =>
  String(unit.id) === 'enemy-paladin-1');
const shieldedResponseLedgerBefore = tauntShieldPairResponseEvent.shieldLedgersBefore.find(row =>
  row.unitId === 'ally-paladin-2');
assert.ok(shieldedResponseDamage.input > 0,
  'opponent response must have positive incoming damage before shield absorption: ' + JSON.stringify({
    damage: shieldedResponseDamage,
    recipient: shieldedResponseBefore && {
      hp: shieldedResponseBefore.hp, alive: shieldedResponseBefore.alive, shield: shieldedResponseBefore.shield,
      oathShieldLayer: shieldedResponseBefore.oathShieldLayer, stunTurns: shieldedResponseBefore.stunTurns
    },
    attacker: shieldedResponseAttackerBefore && {
      hp: shieldedResponseAttackerBefore.hp, alive: shieldedResponseAttackerBefore.alive,
      attackCore: shieldedResponseAttackerBefore.attackCore, attackEquipment: shieldedResponseAttackerBefore.attackEquipment,
      tokens: shieldedResponseAttackerBefore.tokens, resource: shieldedResponseAttackerBefore.resource,
      stunTurns: shieldedResponseAttackerBefore.stunTurns,
      skill: tauntShieldPairResponseEvent.skill, targetId: tauntShieldPairResponseEvent.targetId
    },
    shieldLedger: shieldedResponseLedgerBefore,
    damageStages: tauntShieldPairResponseEvent.damage
  }));
assert.equal(unshieldedResponseDamage.blocked, 0,
  'the paired baseline must have no active shield source');
assert.equal(shieldedResponseDamage.input, unshieldedResponseDamage.input,
  'both response branches must receive the same incoming damage before shield absorption');
assert.ok(shieldedResponseBefore?.alive === true && shieldedResponseBefore.hp > 0,
  'the response target must be alive before shield resolution');
assert.equal(shieldedResponseBefore.shield, 5,
  'the response target must carry the five-point aggregate shield before resolution');
assert.equal(shieldedResponseBefore.oathShieldLayer.remaining, 5,
  'the response target must carry the five-point Oathshield layer before resolution');
assert.equal(shieldedResponseDamage.blocked, 5,
  'the R173 opponent attack must consume exactly the five-point Oathshield layer');
assert.ok(shieldedResponseDamage.postShieldDamage > 0,
  'the same opponent response must continue through the shield into HP damage');
assert.equal(shieldedResponseDamage.dealt, unshieldedResponseDamage.dealt - 5,
  'the source-owned shield must reduce same-response HP damage by exactly its absorbed amount');
const shieldedResponseAfter = tauntShieldPairResponseEvent.stateAfterSnapshot.find(unit =>
  String(unit.id) === 'ally-paladin-2');
assert.equal(shieldedResponseBefore.hp, 75000);
assert.equal(shieldedResponseBefore.shield, 5);
assert.equal(shieldedResponseBefore.oathShieldLayer.remaining, 5);
assert.equal(shieldedResponseBefore.oathShieldLayer.turnsRemaining, 2,
  'the teammate shield must retain its two-turn recipient clock until the opponent response');
assert.equal(shieldedResponseAfter.shield, 0);
assert.equal(shieldedResponseAfter.oathShieldLayer.remaining, 0);
assert.equal(shieldedResponseAfter.hp, shieldedResponseBefore.hp - shieldedResponseDamage.dealt);
const shieldLedgerBefore = tauntShieldPairResponseEvent.shieldLedgersBefore.find(row =>
  row.unitId === 'ally-paladin-2');
const shieldLedgerAfter = tauntShieldPairResponseEvent.shieldLedgersAfter.find(row =>
  row.unitId === 'ally-paladin-2');
assert.equal(shieldLedgerBefore.activeSource, 'oathshield');
assert.equal(shieldLedgerBefore.aggregate, 5);
assert.equal(shieldLedgerBefore.layers.find(layer => layer.key === 'oathshield').remaining, 5);
assert.equal(shieldLedgerAfter.aggregate, 0);
assert.equal(shieldLedgerAfter.layers.find(layer => layer.key === 'oathshield').remaining, 0);

// R381 compares a token-conserving opponent with a higher-cost R376
// rotation control. The target-policy worlds keep the controlled root actor
// alive and its first responder available long enough to issue later decisions.
// Give the controlled actor enough synthetic health to survive the
// first opponent reply and reach its next turn even when a target is eliminated.
// The own legal-action set is re-preflighted and must remain execution-identical.
const r381Worlds = worlds.map(world => ({
  ...world,
  scenario: {
    ...world.scenario,
    initialState: structuredClone(world.scenario.initialState)
  }
}));
for (const world of r381Worlds) {
  const rootActor = world.scenario.initialState.find(unit => String(unit.id) === actorId);
  rootActor.hp = 1000000;
  rootActor.maxHP = 1000000;
}
const r381RootProvided = legalActionsProvider(
  structuredClone(r381Worlds[0].scenario.initialState),
  actorId,
  { scenarioId: r381Worlds[0].scenario.scenarioId, phase: 'r381_policy_root_preflight' }
);
assert.equal(r381RootProvided.complete, true);
const r381RootCandidates = runner.validateActionSet(
  r381Worlds[0].scenario.initialState,
  actorId,
  r381RootProvided
);
assert.deepEqual(
  r381RootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  rootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  'R381 must preserve the exact verified own action set after changing only the synthetic opponent-response survival margin'
);
const r381ResponseLegalActionsProvider = (roster, currentActorId, context = {}) => {
  const base = legalActionsProvider(roster, currentActorId, context);
  if (String(currentActorId) === actorId) {
    // The controlled actor's original verified root actions remain the same
    // current-viewer candidates; simulated opponents receive a separate legal set.
    return base;
  }
  const r381ExpensiveSkill = 'Power Slash';
  const responseSkills = [r381ExpensiveSkill, opponentSkill];
  const excludedSkills = runner.listCatalogAttackSkills('Paladin')
    .filter(skillName => !responseSkills.includes(skillName))
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r381_fixture_inventory_exclusion',
      reason: 'The bounded R381 fixture exposes only its two declared synthetic response choices.',
      evidence: FIXTURE_EVIDENCE
    }));
  const unitById = new Map(roster.map(unit => [String(unit.id), unit]));
  const responseTargetIds = base.coverage.eligibleTargetIds.slice().sort((left, right) => {
    const leftUnit = unitById.get(String(left));
    const rightUnit = unitById.get(String(right));
    return Number(leftUnit.hp) - Number(rightUnit.hp)
      || Number(leftUnit.position) - Number(rightUnit.position)
      || String(left).localeCompare(String(right));
  });
  const actions = [];
  for (const targetId of responseTargetIds) {
    for (const skillName of responseSkills) {
      const skill = skillRules.getSkill(skillName);
      const action = {
        actionId: 'r381-test-only:' + context.scenarioId + ':' + currentActorId + ':' + skillName + ':' + targetId,
        actorId: String(currentActorId),
        skill: skillName,
        kind: 'atk',
        targetId,
        turnBonus: 1,
        cost: skill.cost
      };
      if (skill.cost > 0) {
        action.tokenTransition = {
          cost: skill.cost,
          gain: 0,
          max: roster.find(unit => String(unit.id) === String(currentActorId)).tokensMax,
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
    ...base,
    coverage: {
      ...base.coverage,
      skillNames: responseSkills.slice(),
      excludedSkills
    },
    actions
  };
};
const r381ProviderIdentity = {
  id: 'r824-r381-token-conservation-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-r381-token-conservation-legal-actions',
    responseSkills: ['Power Slash', opponentSkill],
    canonicalTokenCosts: {
      'Power Slash': skillRules.getSkill('Power Slash').cost,
      [opponentSkill]: skillRules.getSkill(opponentSkill).cost
    }
  })
};
// Build the planner identity from R173's actual post-owner-start root state.
// This gives the producer and consumer the same prepared state and exact
// verified current-viewer action array, rather than substituting a raw scenario.
const r381RootPreflight = runner.runCounterfactualActionComparison({
  scenarios: [r381Worlds[0].scenario],
  legalActionsProvider: r381ResponseLegalActionsProvider,
  opponentPolicy: actions => actions[0],
  opponentPolicyId: 'r824-r381-engine-root-preflight',
  opponentPolicyVersion: 'v1',
  opponentPolicyConfigHash: DIGEST('e'),
  legalActionProviderId: r381ProviderIdentity.id,
  legalActionProviderConfigHash: r381ProviderIdentity.configSha256,
  continuationPolicy: 'material_baseline',
  informationMode: 'full_information_diagnostic',
  perspectiveSide: 'ally',
  searchPlies: 2,
  nodeBudget: 1,
  maxPlies: 32,
  maxCandidates: 3,
  maxTotalBranches: 3
});
assert.equal(r381RootPreflight.decisions.length, 1);
const r381RootDecision = r381RootPreflight.decisions[0];
const r381PreparedRootCandidates = r381RootDecision.rootLegalActions;
assert.equal(r381PreparedRootCandidates.length, r381RootCandidates.length);
assert.deepEqual(
  r381PreparedRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  r381RootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  'R381 Strategic Move must bind the post-owner-start root to the same exact current-viewer candidate set'
);
const r381PlannerDecisionPointIdentity = StrategicPolicy.buildStrategicMoveDecisionPointIdentity({
  state: { combatants: r381RootDecision.rootDecisionState },
  actorId,
  legalActions: r381PreparedRootCandidates,
  decisionCursor: decisionPointIdentity.decisionCursor
});
const r381RootDecisionPointIdentity = StrategicPolicy.buildStrategicMoveR824ProducerDecisionPointIdentity({
  plannerDecisionPointIdentity: r381PlannerDecisionPointIdentity,
  verifiedRootActions: r381PreparedRootCandidates
});
assert.equal(r381RootDecisionPointIdentity.candidateCount, r381PreparedRootCandidates.length);
assert.equal(r381RootDecisionPointIdentity.candidateSetSha256, runner.hashJson(r381PreparedRootCandidates));
const r381ExpensiveCostControl = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-token-spending-control',
  version: 'r376-token-spending-control-v1',
  seed: 38101,
  defaultProfile: { rotationSlots: ['Power Slash'], targetType: 'st_low' }
});
const r381ConservationPolicy = Ensemble.createR381TokenConservationPolicyDescriptor({
  id: 'r824-r381-token-conserving-response'
});
assert.equal(skillRules.getSkill(rootSkill).cost, 0);
assert.equal(skillRules.getSkill(opponentSkill).cost, 5);
assert.equal(skillRules.getSkill('Power Slash').cost, 9);
const r381EngineEnvelope = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
  worlds: r381Worlds,
  opponentPolicies: [r381ExpensiveCostControl, r381ConservationPolicy],
  legalActionsProvider: r381ResponseLegalActionsProvider,
  verifiedRootLegalActions: r381PreparedRootCandidates,
  verifiedRootCandidateSetSha256: r381RootDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity: r381ProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: r381RootDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256
});
const r381EngineComparison = r381EngineEnvelope.output;
assert.equal(r381EngineComparison.evaluation.coverage.expectedCellCount, 4);
assert.equal(r381EngineComparison.evaluation.coverage.completedCellCount, 4);
assert.equal(r381EngineComparison.evaluation.coverage.gridComplete, true);
assert.ok(r381EngineComparison.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === rootCandidates.length
    && cell.candidateOutcomes.every(row => row.complete === true
      && row.completedPlies >= 2 && row.continuationReceipt)),
  'R381 must evaluate every unchanged verified own candidate through a later same-actor decision in each world-policy cell');
const r381ReceiptRows = r381EngineComparison.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt));
assert.ok(r381ReceiptRows.every(receipt =>
  Ensemble.isSimulatorCreatedContinuationReceipt(receipt)),
  'every R381 multi-turn outcome must retain a simulator-issued continuation receipt');
const r381StandardControlCell = r381EngineComparison.evaluation.worldCells.find(cell =>
  cell.worldId === 'r824-opponent-state-standard'
    && cell.opponentPolicyIdentity.id === r381ExpensiveCostControl.id);
const r381StandardConservationCell = r381EngineComparison.evaluation.worldCells.find(cell =>
  cell.worldId === 'r824-opponent-state-standard'
    && cell.opponentPolicyIdentity.id === r381ConservationPolicy.id);
assert.ok(r381StandardControlCell && r381StandardConservationCell);
assert.notEqual(
  r381StandardControlCell.candidateOutcomes[1].trajectorySha256,
  r381StandardConservationCell.candidateOutcomes[1].trajectorySha256,
  'the lower-cost Judgment Bash response must produce a distinct multi-turn trajectory from the higher-cost Power Slash control'
);

const r381StrategicDecision = StrategicPolicy.chooseStrategicMove({
  state: { combatants: r381RootDecision.rootDecisionState },
  actorId,
  legalActions: r381PreparedRootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: r381EngineEnvelope
});
const r381MultiWorldPlanner = r381StrategicDecision.multiWorldPlanner;
assert.ok(r381MultiWorldPlanner,
  'Strategic Move must consume the producer-issued R381 world-policy matrix');
assert.equal(r381MultiWorldPlanner.gridComplete, true);
assert.equal(r381MultiWorldPlanner.expectedCellCount, 4);
assert.equal(r381MultiWorldPlanner.completedCellCount, 4);
assert.equal(r381MultiWorldPlanner.stateWorldCount, 2);
assert.equal(r381MultiWorldPlanner.opponentPolicyCount, 2);
assert.equal(r381MultiWorldPlanner.candidateSetBindingValidation.status, 'validated',
  'Strategic Move must verify the R381 producer-issued exact ordered own-candidate envelope');
assert.equal(r381MultiWorldPlanner.candidateSetBindingValidation.envelopeCount, 1);
assert.equal(r381MultiWorldPlanner.worldInventoryComplete, false);
assert.equal(r381MultiWorldPlanner.probabilitiesAssigned, false,
  'R381 simulator-assumption world/policy counts must not become likelihood weights');
assert.equal(r381MultiWorldPlanner.continuationWprDecisionInfluenceAuthorized, false);
assert.equal(r381MultiWorldPlanner.recommendation.liveSubmissionAuthorized, false);
assert.equal(r381MultiWorldPlanner.recommendation.qualification,
  'research_consumer_unqualified_until_independent_source_legality_calibration_and_competitive_validation');
assert.equal(r381StrategicDecision.rankedActions.length, r381PreparedRootCandidates.length);
assert.deepEqual(
  r381StrategicDecision.rankedActions
    .map(row => row._sourceCandidateIndex).sort((left, right) => left - right),
  r381PreparedRootCandidates.map((_, index) => index),
  'Strategic Move must retain every original verified root candidate exactly once after R381 consumption'
);
if (r381StrategicDecision.chosenAction) {
  assert.ok(r381PreparedRootCandidates.some(action =>
    action.actionId === r381StrategicDecision.chosenAction.actionId
      && action.skill === r381StrategicDecision.chosenAction.skill
      && action.targetId === r381StrategicDecision.chosenAction.targetId),
  'any R381 conditional robust recommendation must remain one of the verified own root candidates');
}

// R382/R383 are also exercised through the full multi-turn producer. The
// current source capture exposes team effect summaries but no source-bound
// numeric stunTurns counter. Engine combatants initialize stunTurns to zero,
// so this stack fixture covers the no-active-Stun baseline only; that default
// is not evidence that the source observed an explicit zero. Direct selector
// contracts separately cover absent, malformed, accessor-backed, inherited,
// non-enumerable and explicit own-data status inputs. All cells still use the
// same verified own root candidates.
const r382Worlds = r381Worlds.map(world => ({
  ...world,
  scenario: {
    ...world.scenario,
    initialState: structuredClone(world.scenario.initialState)
  }
}));
for (const world of r382Worlds) {
  const rootActor = world.scenario.initialState.find(unit => String(unit.id) === actorId);
  rootActor.hp = 900000;
  rootActor.maxHP = 1000000;
  const lowHealthAlly = world.scenario.initialState.find(unit => String(unit.id) === 'ally-paladin-2');
  lowHealthAlly.hp = 100;
  lowHealthAlly.maxHP = 1000000;
}
const r382ProviderIdentity = r381ProviderIdentity;
const r382RootPreflight = runner.runCounterfactualActionComparison({
  scenarios: [r382Worlds[0].scenario],
  legalActionsProvider: r381ResponseLegalActionsProvider,
  opponentPolicy: actions => actions[0],
  opponentPolicyId: 'r824-r382-engine-root-preflight',
  opponentPolicyVersion: 'v1',
  opponentPolicyConfigHash: DIGEST('f'),
  legalActionProviderId: r382ProviderIdentity.id,
  legalActionProviderConfigHash: r382ProviderIdentity.configSha256,
  continuationPolicy: 'material_baseline',
  informationMode: 'full_information_diagnostic',
  perspectiveSide: 'ally',
  searchPlies: 2,
  nodeBudget: 1,
  maxPlies: 32,
  maxCandidates: 3,
  maxTotalBranches: 3
});
assert.equal(r382RootPreflight.decisions.length, 1);
const r382RootDecision = r382RootPreflight.decisions[0];
const r382PreparedRootCandidates = r382RootDecision.rootLegalActions;
assert.equal(r382PreparedRootCandidates.length, r381PreparedRootCandidates.length);
assert.deepEqual(
  r382PreparedRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  r381PreparedRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  'R382 must preserve the exact same verified own root action set as R381'
);
const r382PlannerDecisionPointIdentity = StrategicPolicy.buildStrategicMoveDecisionPointIdentity({
  state: { combatants: r382RootDecision.rootDecisionState },
  actorId,
  legalActions: r382PreparedRootCandidates,
  decisionCursor: decisionPointIdentity.decisionCursor
});
const r382RootDecisionPointIdentity = StrategicPolicy.buildStrategicMoveR824ProducerDecisionPointIdentity({
  plannerDecisionPointIdentity: r382PlannerDecisionPointIdentity,
  verifiedRootActions: r382PreparedRootCandidates
});
const r382TargetControl = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-stun-unaware-engine-control',
  version: 'r376-stun-unaware-engine-control-v1',
  seed: 38201,
  profiles: {
    'self:1': { rotationSlots: [opponentSkill], targetType: 'st_low' }
  },
  defaultProfile: { rotationSlots: [opponentSkill], targetType: 'st_low' }
});
const r382StatusFocus = Ensemble.createR382StunFocusPolicyDescriptor({
  id: 'r824-r382-stun-focus-engine-response',
  seed: 38201,
  profiles: {
    'self:1': { rotationSlots: [opponentSkill], targetType: 'st_low' }
  },
  defaultProfile: { rotationSlots: [opponentSkill], targetType: 'st_low' }
});
const r383StatusAvoidance = Ensemble.createR383StunAvoidancePolicyDescriptor({
  id: 'r824-r383-stun-avoid-engine-response',
  seed: 38301,
  profiles: {
    'self:1': { rotationSlots: [opponentSkill], targetType: 'st_low' }
  },
  defaultProfile: { rotationSlots: [opponentSkill], targetType: 'st_low' }
});
const r382CapturedRuns = [];
const r382OriginalComparison = runner.runCounterfactualActionComparison;
let r382EngineEnvelope;
try {
  runner.runCounterfactualActionComparison = function captureR382EngineComparison(args) {
    const comparison = r382OriginalComparison(args);
    r382CapturedRuns.push({
      scenarioId: args.scenarios[0].scenarioId,
      policyId: args.opponentPolicyId,
      comparison
    });
    return comparison;
  };
  r382EngineEnvelope = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
    worlds: r382Worlds,
    opponentPolicies: [r382TargetControl, r382StatusFocus, r383StatusAvoidance],
    legalActionsProvider: r381ResponseLegalActionsProvider,
    verifiedRootLegalActions: r382PreparedRootCandidates,
    verifiedRootCandidateSetSha256: r382RootDecisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity: r382ProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity: r382RootDecisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 32,
    maxCells: 6,
    maxTotalBranches: 256
  });
} finally {
  runner.runCounterfactualActionComparison = r382OriginalComparison;
}
const r382EngineComparison = r382EngineEnvelope.output;
assert.equal(r382EngineComparison.evaluation.coverage.expectedCellCount, 6);
assert.equal(r382EngineComparison.evaluation.coverage.completedCellCount, 6);
assert.equal(r382EngineComparison.evaluation.coverage.gridComplete, true);
assert.ok(r382EngineComparison.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === r382PreparedRootCandidates.length
    && cell.candidateOutcomes.every(row => row.complete === true
      && row.completedPlies >= 2 && row.continuationReceipt)),
  'R382/R383 must preserve every verified own root candidate through multi-turn continuation in every world-policy cell');
assert.equal(r382CapturedRuns.length, 6);
for (const cell of r382EngineComparison.evaluation.worldCells) {
  const scenario = r382Worlds.find(world => world.worldId === cell.worldId).scenario;
  const run = r382CapturedRuns.find(row =>
    row.scenarioId === scenario.scenarioId
      && row.policyId === cell.opponentPolicyIdentity.id);
  assert.ok(run, 'each R382 world-policy cell must retain its R173 comparison');
  for (const trace of run.comparison.traces) {
    const firstEnemyAttack = trace.events.find(event =>
      event.actorId === 'enemy-paladin-1' && event.skill === opponentSkill
        && event.targetId != null);
    assert.ok(firstEnemyAttack, 'the designated first enemy responder must execute its configured legal attack');
    assert.equal(firstEnemyAttack.targetId, 'ally-paladin-2',
      'without a source-bound stun counter, R383 must preserve the established R376 target preference rather than infer status from Engine state');
  }
}
const r382StrategicDecision = StrategicPolicy.chooseStrategicMove({
  state: { combatants: r382RootDecision.rootDecisionState },
  actorId,
  legalActions: r382PreparedRootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: r382EngineEnvelope
});
const r382Planner = r382StrategicDecision.multiWorldPlanner;
assert.ok(r382Planner, 'Strategic Move must consume the R382 producer-issued status-world matrix');
assert.equal(r382Planner.gridComplete, true);
assert.equal(r382Planner.expectedCellCount, 6);
assert.equal(r382Planner.completedCellCount, 6);
assert.equal(r382Planner.stateWorldCount, 2);
assert.equal(r382Planner.opponentPolicyCount, 3);
assert.equal(r382Planner.candidateSetBindingValidation.status, 'validated');
assert.equal(r382Planner.worldInventoryComplete, false);
assert.equal(r382Planner.probabilitiesAssigned, false);
assert.equal(r382Planner.continuationWprDecisionInfluenceAuthorized, false);
assert.equal(r382Planner.recommendation.liveSubmissionAuthorized, false);
assert.equal(r382StrategicDecision.rankedActions.length, r382PreparedRootCandidates.length);
assert.deepEqual(
  r382StrategicDecision.rankedActions
    .map(row => row._sourceCandidateIndex).sort((left, right) => left - right),
  r382PreparedRootCandidates.map((_, index) => index),
  'the R382 consumer must retain every verified own root candidate exactly once'
);
