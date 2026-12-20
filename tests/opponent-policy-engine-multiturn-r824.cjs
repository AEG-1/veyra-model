'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');
const StrategicObservationR396 = global.__require('src/strategy/strategic_observation.js');
const R389UltimatePolicy = global.__require('src/strategy/opponent_policy_ultimate_resource_r389.js');
const EngineSimulatorIdentity = global.__require('src/strategy/engine_simulator_identity.js');
const LiveHypothesis = global.__require('src/strategy/live_hypothesis_decision.js');
const MechanicsR824 = global.__require('src/strategy/strategic_mechanics_r824_continuation_consumer.js');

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
  captureOpponentPolicyDecisionTrace: true,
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
  captureOpponentPolicyDecisionTrace: true,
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
assert.deepEqual(
  cachedReplay.diagnostics.cells.map(cell => cell.opponentResponseActionTracesByCandidate),
  result.diagnostics.cells.map(cell => cell.opponentResponseActionTracesByCandidate),
  'an exact cell-cache replay must preserve the trajectory-bound opponent response diagnostics'
);
assert.deepEqual(
  cachedReplay.diagnostics.cells.map(cell => cell.opponentPolicyDecisionTrace),
  result.diagnostics.cells.map(cell => cell.opponentPolicyDecisionTrace),
  'an exact cell-cache replay must preserve actor-visible opponent policy decision traces'
);
assert.deepEqual(
  cachedReplay.diagnostics.pairedOpponentPolicyDecisionComparisons,
  result.diagnostics.pairedOpponentPolicyDecisionComparisons,
  'an exact cell-cache replay must preserve same-observation paired decision comparisons'
);
assert.ok(result.diagnostics.cells.every(cell =>
  cell.opponentPolicyDecisionTrace?.complete === true
    && cell.opponentPolicyDecisionTrace.decisionCount > 0),
  'opt-in traces must preserve bounded actor-observable policy selections');
assert.ok(result.diagnostics.pairedOpponentPolicyDecisionComparisons.some(row =>
  row.matchedDecisionCount > 0),
  'the paired comparator must match exact same-root, same-observation policy decisions'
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
  captureOpponentPolicyDecisionTrace: true,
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
  captureOpponentPolicyDecisionTrace: true,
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
  captureOpponentPolicyDecisionTrace: true,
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
const stressResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: stressWorlds,
  opponentPolicies: stressPolicies,
  legalActionsProvider,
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

const warmStressResult = Ensemble.runOpponentPolicyEnsemble({
  worlds: stressWorlds,
  opponentPolicies: stressPolicies,
  legalActionsProvider,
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
    warmCache: {
      ...warmStressCache,
      latencyMs: warmStressPerformance.latencyMs,
      throughput: warmStressPerformance.throughput,
      resources: warmStressPerformance.resources,
      speedupRatio: warmStressPerformance.latencyMs.total > 0
        ? stressPerformance.latencyMs.total / warmStressPerformance.latencyMs.total : null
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


{
  const baselineScenario = structuredClone(scenarios[0]);
  const removedScenario = structuredClone(scenarios[1]);
  const largerScenario = structuredClone(scenarios[1]);
  const removedEnemy = removedScenario.initialState.find(unit => String(unit.id) === 'enemy-paladin-2');
  removedEnemy.hp = 0;
  removedEnemy.alive = false;
  const generatedEnemy = removedScenario.initialState.find(unit => String(unit.id) === 'enemy-paladin-4');
  generatedEnemy.hp = 95;
  generatedEnemy.alive = true;
  generatedEnemy.defenseCore = 5;
  for (const id of ['enemy-paladin-4', 'enemy-paladin-5']) {
    const enemy = largerScenario.initialState.find(unit => String(unit.id) === id);
    enemy.hp = 95;
    enemy.alive = true;
    enemy.defenseCore = 5;
  }
  const perWorldRows = [
    { worldId: 'r824-per-world-baseline', scenario: baselineScenario, hypothesisTrace: [] },
    {
      worldId: 'r824-per-world-hypothesis-a',
      scenario: removedScenario,
      hypothesisTrace: [{
        groupId: 'judgment-seal-owner-expiry',
        optionId: 'recipient-expires-after-applier-death',
        assumption: 'The recipient effect expires when the applier is defeated.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: ['fixture://r824/per-world/judgment-seal-expiry-a']
      }]
    },
    {
      worldId: 'r824-per-world-hypothesis-b',
      scenario: largerScenario,
      hypothesisTrace: [{
        groupId: 'judgment-seal-owner-expiry',
        optionId: 'recipient-retains-effect',
        assumption: 'The recipient retains the effect after applier death.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: ['fixture://r824/per-world/judgment-seal-expiry-b']
      }]
    }
  ];
  const rootSets = perWorldRows.map(row => {
    const provided = legalActionsProvider(
      structuredClone(row.scenario.initialState),
      actorId,
      { scenarioId: row.scenario.scenarioId, phase: 'r824_per_world_candidate_preflight' }
    );
    assert.equal(provided.complete, true);
    const legalActions = runner.validateActionSet(row.scenario.initialState, actorId, provided);
    return {
      worldId: row.worldId,
      legalActions,
      candidateSetSha256: runner.hashJson(legalActions),
      hypothesisTrace: row.hypothesisTrace
    };
  });
  const baselineKeys = rootSets[0].legalActions.map(action =>
    runner.counterfactualActionExecutionKey(action));
  const alteredKeys = rootSets[1].legalActions.map(action =>
    runner.counterfactualActionExecutionKey(action));
  const baselineOnlyKey = baselineKeys.find(key => !alteredKeys.includes(key));
  const generatedKey = alteredKeys.find(key => !baselineKeys.includes(key));
  assert.ok(baselineOnlyKey, 'one baseline candidate must be absent from a changed mechanics world');
  assert.ok(generatedKey, 'one hypothesis-generated candidate must exist only in the alternate world');
  assert.ok(rootSets[2].legalActions.length > rootSets[0].legalActions.length,
    'the third world must have a larger candidate set so page budgeting is variable-cost');
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: perWorldRows.map((row, index) => ({
      worldId: row.worldId,
      scenario: row.scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824/per-world/untraced/' + index,
      evidenceSha256: DIGEST(['a', 'b', 'c'][index])
    })),
    opponentPolicies: [trackedLowestTargetPolicy, trackedHighestTargetPolicy],
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    verifiedRootCandidateSetsByWorld: rootSets.map(row => ({ ...row, hypothesisTrace: [] })),
    baselineWorldId: perWorldRows[0].worldId,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxTotalBranches: 8
  }), error => /require an explicit evidence-classified hypothesis trace/.test(error.message),
  'removing a baseline candidate is itself a hypothesis-dependent inventory change and requires trace');

  const perWorldScenarios = perWorldRows.map((row, index) => ({
    worldId: row.worldId,
    scenario: row.scenario,
    evidenceClass: 'simulator_assumption',
    evidenceRef: 'fixture://r824/per-world/world/' + index,
    evidenceSha256: DIGEST(['a', 'b', 'c'][index])
  }));
  const policies = [trackedLowestTargetPolicy, trackedHighestTargetPolicy];
  const settings = {
    worlds: perWorldScenarios,
    opponentPolicies: policies,
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    verifiedRootCandidateSetsByWorld: rootSets,
    baselineWorldId: perWorldRows[0].worldId,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 32,
    maxCells: 6,
    maxTotalBranches: 8,
    enableCellResultCache: false
  };
  let page = Ensemble.runOpponentPolicyEnsemble(settings);
  const allCells = [];
  let pageCount = 0;
  while (true) {
    allCells.push(...page.evaluation.worldCells);
    assert.ok(page.diagnostics.performance.schedule.branchBudgetUsed <= settings.maxTotalBranches);
    pageCount += 1;
    const nextCursor = page.diagnostics.performance.schedule.nextCursor;
    if (nextCursor == null) break;
    page = Ensemble.runOpponentPolicyEnsemble({ ...settings, resumeCursor: nextCursor });
    assert.ok(pageCount < 10, 'variable-cost world-policy cells must resume without starvation');
  }
  assert.equal(pageCount, 3, 'the 3/3/5 branch-cost cells must complete in three eight-branch pages');
  assert.equal(allCells.length, 6, 'all three mechanics worlds × two policies must complete');
  for (const set of rootSets) {
    const cells = allCells.filter(cell => cell.worldId === set.worldId);
    assert.equal(cells.length, 2);
    assert.ok(cells.every(cell => cell.candidateOutcomes.length === set.legalActions.length));
    assert.ok(cells.every(cell => cell.rootCandidateSetSha256 === set.candidateSetSha256));
    assert.ok(cells.every(cell => cell.rootCandidateCount === set.legalActions.length));
  }
  const union = page.evaluation.candidateUnion;
  const baselineOnly = union.find(row => row.executionKey === baselineOnlyKey);
  const generated = union.find(row => row.executionKey === generatedKey);
  assert.ok(baselineOnly && generated);
  assert.equal(baselineOnly.worldAvailability.find(row =>
    row.worldId === perWorldRows[0].worldId).status, 'available_in_world');
  assert.equal(baselineOnly.worldAvailability.find(row =>
    row.worldId === perWorldRows[1].worldId).status, 'not_present_in_world_candidate_set');
  assert.equal(generated.worldAvailability.find(row =>
    row.worldId === perWorldRows[0].worldId).status, 'not_present_in_world_candidate_set');
  const generatedAvailability = generated.worldAvailability.find(row =>
    row.worldId === perWorldRows[1].worldId);
  assert.equal(generatedAvailability.status, 'available_in_world');
  assert.equal(generatedAvailability.candidateOrigin, 'hypothesis_generated_candidate');
  assert.ok(generatedAvailability.action,
    'the union must preserve the actual per-world Native action payload, not only an opaque key');
  assert.ok(union.every(row => row.worldAvailability.length === 3));
  assert.equal(page.evaluation.candidateSetCoverage.candidateUnionCount, union.length);
  assert.equal(page.evaluation.schema, Ensemble.PER_WORLD_EVALUATION_SCHEMA);
  assert.equal(page.evaluation.continuationReceiptCoverage.expectedReceiptCount,
    rootSets.reduce((total, set) => total + set.legalActions.length * policies.length, 0));
  const hypothesisCell = allCells.find(cell => cell.worldId === perWorldRows[1].worldId
    && cell.candidateOutcomes.some(row => row.continuationReceiptStatus === 'issued'));
  assert.ok(hypothesisCell, 'hypothesis world must produce at least one multi-turn continuation receipt');
  const issued = hypothesisCell.candidateOutcomes.find(row => row.continuationReceiptStatus === 'issued');
  assert.ok(issued.continuationReceipt.rootCandidateSetIdentity.perWorldProvenance);
  assert.equal(issued.continuationReceipt.rootCandidateSetIdentity.perWorldProvenance.binding.worldId,
    perWorldRows[1].worldId);
  assert.equal(issued.continuationReceipt.rootCandidateSetIdentity.perWorldProvenance.binding.candidateSetSha256,
    rootSets[1].candidateSetSha256);
  assert.ok(issued.continuationReceipt.continuation.legalCandidateCount >= 1);
}


// Prepared-root reuse falls back to branch-local provider enumeration when
// independently prepared branch state differs from root preflight.
{
  const mismatchScenario = structuredClone(scenarios[0]);
  const mismatchRootActor = mismatchScenario.initialState.find(unit => String(unit.id) === actorId);
  assert.ok(mismatchRootActor);
  mismatchRootActor.chaosMarks = 9;
  mismatchRootActor.chaosRecoveryRate = 0.1;
  const mismatchRootProviderCalls = { preflight: 0, forcedRootSimulation: 0 };
  const mismatchEruptionInputs = [];
  const mismatchLegalActionsProvider = (roster, currentActorId, context = {}) => {
    if (context.phase === 'counterfactual_root_preflight') mismatchRootProviderCalls.preflight += 1;
    else if (context.phase === 'simulation' && context.ply === 0
        && String(currentActorId) === actorId) mismatchRootProviderCalls.forcedRootSimulation += 1;
    return legalActionsProvider(roster, currentActorId, context);
  };
  const mismatchChaosEruptionInputsProvider = args => {
    const slashBase = args.branchId.endsWith(':counterfactual:root-preflight') ? 1 : 2;
    mismatchEruptionInputs.push({ branchId: args.branchId, slashBase });
    return {
      slashBase, turnBonus: 1, evasionRolls: {},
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
      complete: true, stage: 'pre_poison', multiplier: 1,
      evidenceRef: 'fixture://r824-prepared-root-state-mismatch-recovery',
      evidenceSha256: DIGEST('b')
    }),
    chaosOwnerStartProviderId: 'r824-prepared-root-state-mismatch-chaos',
    chaosOwnerStartProviderConfigHash: DIGEST('4'),
    reusePrevalidatedRootActionSet: true
  });
  assert.equal(mismatchRootProviderCalls.preflight, 1);
  assert.equal(mismatchRootProviderCalls.forcedRootSimulation, 3);
  assert.equal(mismatchEruptionInputs.filter(row => row.slashBase === 1).length, 1);
  assert.equal(mismatchEruptionInputs.filter(row => row.slashBase === 2).length, 3);
  assert.equal(mismatchResult.decisions.length, 1);
  assert.equal(mismatchResult.decisions[0].rootLegalActions.length, 3);
  assert.equal(mismatchResult.decisions[0].rankedActions.length, 3);
}


// R381 compares a token-conserving opponent with a higher-cost R376
// rotation control. The target-policy worlds keep the controlled root actor
// alive and its first responder available long enough to issue later decisions.
// Give the controlled actor enough synthetic health to survive the
// first opponent reply and reach its next turn even when a target is eliminated.
// The own legal-action set is re-preflighted and must remain execution-identical.
function makeR824ResponsePolicyHypothesisSet(id, matchId, baselineState) {
  return LiveHypothesis.buildLiveHypothesisSet({
    matchId,
    turnNo: 1,
    actorId,
    baselineState,
    sourceCursor: {
      sinceLogId: matchId * 10,
      lastLogId: matchId * 10 + 1,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id,
      rationale: 'Keep the authenticated-owner test root fixed while evaluating the independently labelled response-policy and public actor-state alternatives.',
      evidenceRefs: ['fixture://r824/response-policy-consumer/' + id],
      options: [
        {
          id: 'paired-response-comparison-a',
          assumption: 'First probability-free conditional comparison over the shared owner root.',
          evidenceClass: 'simulator_assumption',
          patches: []
        },
        {
          id: 'paired-response-comparison-b',
          assumption: 'Second probability-free conditional comparison over the same shared owner root.',
          evidenceClass: 'simulator_assumption',
          patches: []
        }
      ]
    }]
  });
}

function evaluateR824ResponsePolicyConsumer({
  hypothesisSet,
  baselineLegalActions,
  stateWorlds,
  opponentPolicies,
  legalActionsProvider,
  legalActionProviderIdentity,
  maxCells,
  captureOpponentPolicyDecisionTrace = false
}) {
  return MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet,
    actorId,
    baselineLegalActions,
    rolloutContextProvider: () => ({
      worlds: stateWorlds,
      opponentPolicies,
      legalActionsProvider,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      worldInventory: { complete: false },
      decisionCursor: structuredClone(decisionPointIdentity.decisionCursor),
      rolloutOptions: {
        continuationPolicy: 'material_baseline',
        horizonPlies: 32,
        maxCandidates: baselineLegalActions.length,
        maxCells,
        maxTotalBranches: 256,
        captureOpponentPolicyDecisionTrace
      }
    })
  });
}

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
const r381PreparedIdentity = runner.prepareCounterfactualRootDecision({
  scenario: r381Worlds[0].scenario,
  legalActionsProvider: r381ResponseLegalActionsProvider,
  perspectiveSide: 'ally',
  continuationPolicy: 'material_baseline',
  maxCandidates: 3
});
assert.deepEqual(
  r381PreparedIdentity.legalActions.map(action => runner.counterfactualActionExecutionKey(action)),
  r381PreparedRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  'R381 identity must bind the same exact post-preparation current-viewer candidate set'
);
const r381RootDecisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: r381PreparedIdentity.actorId,
  side: r381PreparedIdentity.side,
  decisionCursor: structuredClone(decisionPointIdentity.decisionCursor),
  rootStateSha256: r381PreparedIdentity.decisionStateSha256,
  candidateSetSha256: runner.hashJson(r381PreparedIdentity.legalActions),
  candidateCount: r381PreparedIdentity.legalActions.length
};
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

const r381ConsumerHypotheses = makeR824ResponsePolicyHypothesisSet(
  'r381-token-policy-consumer',
  824381,
  r381Worlds[0].scenario.initialState
);
const r381StrategicConsumerResult = evaluateR824ResponsePolicyConsumer({
  hypothesisSet: r381ConsumerHypotheses,
  baselineLegalActions: r381PreparedRootCandidates,
  stateWorlds: r381Worlds,
  opponentPolicies: [r381ExpensiveCostControl, r381ConservationPolicy],
  legalActionsProvider: r381ResponseLegalActionsProvider,
  legalActionProviderIdentity: r381ProviderIdentity,
  maxCells: 4
});
assert.equal(r381StrategicConsumerResult.schema, MechanicsR824.RESULT_SCHEMA);
assert.equal(r381StrategicConsumerResult.probabilitiesAssigned, false);
assert.equal(r381StrategicConsumerResult.liveSubmissionAuthorized, false);
assert.equal(r381StrategicConsumerResult.worldPolicyEvaluations.length, 2);
assert.equal(r381StrategicConsumerResult.ranking.candidateSetCoverage.complete, true);
assert.ok(r381StrategicConsumerResult.worldPolicyEvaluations.every(world =>
  world.status === 'complete'
    && world.matrix.gridComplete === true
    && world.matrix.receiptGridComplete === true
    && world.matrix.expectedCellCount === 4
    && world.matrix.completedCellCount === 4
    && world.matrix.candidates.length === r381PreparedRootCandidates.length
    && world.matrix.cells.every(cell => cell.candidateOutcomes.length === r381PreparedRootCandidates.length
      && cell.candidateOutcomes.every(row => row.receiptAvailable === true
        && Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt)))),
  'the maintained Strategic Move consumer must score only complete R381 candidate × state × policy receipt grids');


// R389 adds a resource-aware response alternative: spend a ready, supported
// full-meter ultimate when the Engine has admitted it into the exact current
// candidate set; otherwise preserve the provider's first-candidate fallback.
// Start R389 from the original paired worlds, not the post-R381
// continuation scenarios. The prior rollout may materialize branch-local
// owner-start state; R389 needs an independent root while preserving the same
// verified controlled-side candidate set.
const R389_RESPONSE_ACTOR_ID = 'enemy-paladin-1';
const r389Worlds = worlds.map((world, index) => {
  const scenario = {
    ...world.scenario,
    scenarioId: world.scenario.scenarioId + '-r389-ultimate-' + (index === 0 ? 'ready' : 'not-ready'),
    initialState: structuredClone(world.scenario.initialState),
    initialStateCluster: 'r824-synthetic-r389-ultimate-cluster'
  };
  // R389 continuations can make any combatant reach the pending-Chaos
  // threshold after the initial root. The runner correctly requires an
  // explicit recovery rate whenever that lifecycle is pending, so provide the
  // same fixture-only rate to every synthetic row before any branch is run.
  // This is test support, not an observed recovery-rate claim.
  for (const unit of scenario.initialState) {
    if (!(typeof unit.chaosRecoveryRate === 'number'
        && Number.isFinite(unit.chaosRecoveryRate) && unit.chaosRecoveryRate > 0)) {
      unit.chaosRecoveryRate = 0.1;
    }
    assert.equal(typeof unit.chaosRecoveryRate, 'number',
      'every R389 synthetic combatant must carry an explicit Chaos recovery rate');
    assert.equal(Number.isFinite(unit.chaosRecoveryRate) && unit.chaosRecoveryRate > 0, true,
      'every R389 synthetic combatant must carry a finite positive Chaos recovery rate');
  }
  const rootActor = scenario.initialState.find(unit => String(unit.id) === actorId);
  assert.ok(rootActor, 'R389 world must retain the original controlled root actor');
  // Preserve R381's synthetic survival margin so the root actor can take a
  // later same-actor turn and the R389 grid can issue continuation receipts.
  rootActor.hp = 1000000;
  rootActor.maxHP = 1000000;

  const archer = scenario.initialState.find(unit => String(unit.id) === R389_RESPONSE_ACTOR_ID);
  assert.ok(archer, 'R389 world must retain its designated Archer response actor');
  archer.class = 'Archer';
  archer.advancedResourceName = 'Focus';
  archer.resource = index === 0 ? 100 : 75;
  archer.resourceMax = 100;
  // Both paired R389 worlds explicitly seed a known affordable Native token
  // ledger. Ultimate readiness is a separate Focus-meter condition.
  archer.tokens = 100;
  archer.tokensMax = 100;
  assert.equal(archer.tokens >= skillRules.getSkill('Piercing Starshot').cost, true,
    'the synthetic Archer token balance must afford the canonical ultimate cost');
  assert.equal(archer.tokensMax, 100,
    'the paired R389 roots must carry an explicit own-data token maximum');
  // Keep the source fixture's 5,000-HP survival margin: it is enough for
  // the Archer to take the opening response, while remaining defeatable inside
  // the 32-ply terminal-completeness horizon.
  archer.alive = true;
  return {
    ...world,
    worldId: world.worldId + (index === 0 ? '-r389-ultimate-ready' : '-r389-ultimate-not-ready'),
    evidenceClass: 'simulator_assumption',
    evidenceRef: 'fixture://r824/r389-ultimate-world-' + String(index + 1),
    evidenceSha256: DIGEST(index === 0 ? '7' : '8'),
    scenario
  };
});
const r389ResponseLegalActionsProvider = (roster, currentActorId, context = {}) => {
  if (String(currentActorId) !== R389_RESPONSE_ACTOR_ID) {
    return r381ResponseLegalActionsProvider(roster, currentActorId, context);
  }
  const base = legalActionsProvider(roster, currentActorId, context);
  const actor = roster.find(unit => String(unit.id) === R389_RESPONSE_ACTOR_ID);
  assert.ok(actor && actor.class === 'Archer',
    'R389 response provider must bind only the declared Archer actor');
  const declaredSkillNames = runner.listCatalogAttackSkills('Archer');
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills('Archer');
  // This fixture has its own Native-token admission gate. Preserve absent,
  // null, accessor-backed and malformed balances separately from an observed
  // zero; only a consistent own-data tokens/tokensMax pair may admit charged
  // response candidates.
  const readOwnTokenInteger = key => {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(actor, key);
    } catch (_reflectionError) {
      return { state: 'reflection_failure' };
    }
    if (!descriptor) return { state: 'absent' };
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      return { state: 'accessor' };
    }
    if (descriptor.value === null) return { state: 'null' };
    if (!Number.isSafeInteger(descriptor.value) || descriptor.value < 0
        || (key === 'tokensMax' && descriptor.value === 0)) {
      return { state: 'malformed' };
    }
    return { state: 'known', value: descriptor.value };
  };
  const tokenBalance = readOwnTokenInteger('tokens');
  const tokenMaximum = readOwnTokenInteger('tokensMax');
  let tokenLedgerState = 'known';
  if (tokenBalance.state !== 'known') tokenLedgerState = 'token_balance_' + tokenBalance.state;
  else if (tokenMaximum.state !== 'known') tokenLedgerState = 'token_maximum_' + tokenMaximum.state;
  else if (tokenBalance.value > tokenMaximum.value) tokenLedgerState = 'token_balance_exceeds_maximum';
  const tokenLedgerKnown = tokenLedgerState === 'known';
  const actorTokens = tokenLedgerKnown ? tokenBalance.value : null;
  const actorTokensMax = tokenLedgerKnown ? tokenMaximum.value : null;
  const deadeyeCost = skillRules.getSkill('Deadeye Release').cost;
  const piercingCost = skillRules.getSkill('Piercing Starshot').cost;
  const responseSkills = ['Slash'];
  if (tokenLedgerKnown && actorTokens >= deadeyeCost) responseSkills.unshift('Deadeye Release');
  if (tokenLedgerKnown && actor.resource === 100 && actor.resourceMax === 100
      && actorTokens >= piercingCost) {
    responseSkills.splice(responseSkills.length - 1, 0, 'Piercing Starshot');
  }
  const excludedSkills = declaredSkillNames
    .filter(skillName => !responseSkills.includes(skillName))
    .map(skillName => {
      let reasonCode = 'r389_fixture_inventory_exclusion';
      let reason = 'The bounded R389 fixture exposes only the declared Archer fallback and readiness-gated ultimate.';
      if (skillName === 'Deadeye Release' || skillName === 'Piercing Starshot') {
        if (!tokenLedgerKnown) {
          reasonCode = 'r389_fixture_' + tokenLedgerState;
          reason = 'The Native token balance/max pair is not a consistent own-data ledger; charged response candidates are withheld.';
        } else if (actorTokens < skillRules.getSkill(skillName).cost) {
          reasonCode = 'r389_fixture_native_tokens_insufficient';
          reason = 'The known Native token balance is below the canonical skill cost.';
        } else if (skillName === 'Piercing Starshot'
            && !(actor.resource === 100 && actor.resourceMax === 100)) {
          reasonCode = 'r389_fixture_ultimate_meter_not_full';
          reason = 'The public Focus meter is not explicitly 100/100.';
        }
      }
      return {
        skillName,
        status: 'excluded',
        reasonCode,
        reason,
        evidence: FIXTURE_EVIDENCE
      };
    });
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'r389_fixture_native_action_exclusion',
    reason: 'This fixture models only the two declared Archer attack choices.',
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
        actionId: 'r389-test-only:' + context.scenarioId + ':' + R389_RESPONSE_ACTOR_ID + ':' + skillName + ':' + targetId,
        actorId: R389_RESPONSE_ACTOR_ID,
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
          max: actorTokensMax,
          costPhase: 'after_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        };
        action.tokenTransitionEvidence = FIXTURE_EVIDENCE;
      }
      if (skillName === 'Piercing Starshot') {
        action.resourceTransition = {
          gain: 25,
          max: 100,
          consumeAtMax: true,
          gainOnlyIfAlive: true
        };
        action.resourceTransitionEvidence = FIXTURE_EVIDENCE;
      }
      actions.push(action);
    }
  }
  return {
    ...base,
    coverage: {
      ...base.coverage,
      declaredSkillNames,
      skillNames: responseSkills.slice(),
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
};
const r389ProviderIdentity = {
  id: 'r824-r389-full-meter-ultimate-legal-actions',
  version: 'v2',
  configSha256: runner.hashJson({
    id: 'r824-r389-full-meter-ultimate-legal-actions',
    responseActorId: R389_RESPONSE_ACTOR_ID,
    responseSkills: {
      fallback: { skillName: 'Slash', canonicalCost: skillRules.getSkill('Slash').cost },
      chargedAttack: {
        skillName: 'Deadeye Release',
        canonicalCost: skillRules.getSkill('Deadeye Release').cost,
        requires: 'consistent_own_data_native_tokens_and_tokensMax'
      },
      fullMeterUltimate: {
        skillName: 'Piercing Starshot',
        canonicalCost: skillRules.getSkill('Piercing Starshot').cost,
        requires: [
          'consistent_own_data_native_tokens_and_tokensMax',
          'resource_equals_100',
          'resourceMax_equals_100'
        ]
      }
    },
    nativeTokenLedger: {
      fields: ['tokens', 'tokensMax'],
      knownness: 'own_data_tokens_nonnegative_safe_integer_tokensMax_positive_safe_integer_tokens_lte_tokensMax',
      unknownBehavior: 'withhold_charged_candidates_keep_slash',
      zeroBehavior: 'known_balance_but_unaffordable_for_charged_candidates'
    },
    ultimateReadiness: { resource: 100, resourceMax: 100 },
    ultimateTransition: {
      gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
    }
  })
};

// The response provider must not collapse unknown Native token state into an
// observed zero. The exact reason and provider identity travel with each
// synthetic world so these candidate-domain differences remain reproducible.
function r389ProviderResultForTokenState(configureActor, scenarioSuffix) {
  const roster = structuredClone(r389Worlds[0].scenario.initialState);
  const actor = roster.find(unit => String(unit.id) === R389_RESPONSE_ACTOR_ID);
  assert.ok(actor);
  configureActor(actor);
  return r389ResponseLegalActionsProvider(roster, R389_RESPONSE_ACTOR_ID, {
    scenarioId: 'r824-r389-token-knownness-' + scenarioSuffix
  });
}
function r389ProviderSkills(result) {
  return Array.from(new Set(result.actions.map(action => action.skill))).sort();
}
const r389ZeroTokenResult = r389ProviderResultForTokenState(actor => {
  actor.tokens = 0;
  actor.tokensMax = 40;
}, 'zero');
assert.deepEqual(r389ProviderSkills(r389ZeroTokenResult), ['Slash']);
assert.equal(r389ZeroTokenResult.coverage.excludedSkills.find(row =>
  row.skillName === 'Deadeye Release').reasonCode, 'r389_fixture_native_tokens_insufficient',
'explicit zero tokens are known, but remain insufficient for costed responses');
const r389AbsentTokenResult = r389ProviderResultForTokenState(actor => {
  delete actor.tokens;
  actor.tokensMax = 40;
}, 'absent');
assert.deepEqual(r389ProviderSkills(r389AbsentTokenResult), ['Slash']);
assert.equal(r389AbsentTokenResult.coverage.excludedSkills.find(row =>
  row.skillName === 'Deadeye Release').reasonCode, 'r389_fixture_token_balance_absent',
'absent tokens remain distinct from an observed zero');
const r389NullTokenResult = r389ProviderResultForTokenState(actor => {
  actor.tokens = null;
  actor.tokensMax = 40;
}, 'null');
assert.deepEqual(r389ProviderSkills(r389NullTokenResult), ['Slash']);
assert.equal(r389NullTokenResult.coverage.excludedSkills.find(row =>
  row.skillName === 'Deadeye Release').reasonCode, 'r389_fixture_token_balance_null',
'explicit null tokens remain distinct from absent and zero');
const r389MalformedTokenResult = r389ProviderResultForTokenState(actor => {
  actor.tokens = '40';
  actor.tokensMax = 40;
}, 'malformed');
assert.deepEqual(r389ProviderSkills(r389MalformedTokenResult), ['Slash']);
assert.equal(r389MalformedTokenResult.coverage.excludedSkills.find(row =>
  row.skillName === 'Deadeye Release').reasonCode, 'r389_fixture_token_balance_malformed',
'string-valued token state remains malformed rather than being coerced');
const r389InconsistentTokenResult = r389ProviderResultForTokenState(actor => {
  actor.tokens = 41;
  actor.tokensMax = 40;
}, 'inconsistent');
assert.deepEqual(r389ProviderSkills(r389InconsistentTokenResult), ['Slash']);
assert.equal(r389InconsistentTokenResult.coverage.excludedSkills.find(row =>
  row.skillName === 'Deadeye Release').reasonCode, 'r389_fixture_token_balance_exceeds_maximum',
'a token balance above its maximum is withheld as an inconsistent ledger');
const r389ZeroMaximumTokenResult = r389ProviderResultForTokenState(actor => {
  actor.tokens = 0;
  actor.tokensMax = 0;
}, 'zero-maximum');
assert.deepEqual(r389ProviderSkills(r389ZeroMaximumTokenResult), ['Slash']);
assert.equal(r389ZeroMaximumTokenResult.coverage.excludedSkills.find(row =>
  row.skillName === 'Deadeye Release').reasonCode, 'r389_fixture_token_maximum_malformed',
'a zero Native token maximum is malformed rather than a usable ledger');




// The R389 synthetic continuations can cross the existing Chaos threshold
// after an attack, even when the root begins below nine marks. Supply the same
// explicit fixture-only owner-start inputs used by the established R824
// lifecycle contract. These are simulator parameters, not observed combat
// evidence or a claim about live Chaos chronology.
const r389ChaosEruptionInputsProvider = () => ({
  slashBase: 1,
  turnBonus: 1,
  evasionRolls: {},
  evidenceRef: 'fixture://r824/r389-chaos-ergonomic-branch-eruption',
  evidenceSha256: DIGEST('a')
});
const r389ChaosRecoveryHealMultiplierProvider = () => ({
  complete: true,
  stage: 'pre_poison',
  multiplier: 1,
  evidenceRef: 'fixture://r824/r389-chaos-owner-start-recovery',
  evidenceSha256: DIGEST('b')
});
const r389ChaosOwnerStartProviderId = 'r824-r389-test-only-chaos-owner-start';
const r389ChaosOwnerStartProviderConfigHash = DIGEST('c');
// This contract needs the exact current root candidate set and its identity,
// not a complete match rollout. The forced-root material baseline can remain
// non-terminal at the fixed 32-ply comparison horizon; a full comparison here
// would add an unrelated terminal-state requirement to a root-only assertion.
const r389PreparedIdentity = runner.prepareCounterfactualRootDecision({
  scenario: r389Worlds[0].scenario,
  legalActionsProvider: r389ResponseLegalActionsProvider,
  perspectiveSide: 'ally',
  continuationPolicy: 'material_baseline',
  maxCandidates: 3
});
const r389PreparedRootCandidates = r389PreparedIdentity.legalActions;
assert.deepEqual(
  r389PreparedRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  r381PreparedRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  'R389 must preserve the exact verified controlled-side root action set'
);
assert.deepEqual(
  r389PreparedIdentity.legalActions.map(action => runner.counterfactualActionExecutionKey(action)),
  r389PreparedRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  'R389 producer identity must use the prepared current-viewer candidate set'
);
const r389DecisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: r389PreparedIdentity.actorId,
  side: r389PreparedIdentity.side,
  decisionCursor: structuredClone(decisionPointIdentity.decisionCursor),
  rootStateSha256: r389PreparedIdentity.decisionStateSha256,
  candidateSetSha256: runner.hashJson(r389PreparedIdentity.legalActions),
  candidateCount: r389PreparedIdentity.legalActions.length
};
assert.equal(r389DecisionPointIdentity.candidateCount, r389PreparedRootCandidates.length);
const r389ControlPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-archer-ultimate-conservation-control',
  version: 'r376-archer-rotation-control-v1',
  seed: 38901,
  // The Archer-specific candidate set exposes Deadeye Release; the other
  // Paladin responders expose Power Slash. The ordered alternatives let the
  // same R376 control remain legal for every actor in the shared roster.
  defaultProfile: { rotationSlots: ['Deadeye Release', 'Power Slash'], targetType: 'st_low' }
});
const r389UltimatePolicy = R389UltimatePolicy.createR389FullMeterUltimateDischargePolicyDescriptor({
  id: 'r824-r389-full-meter-ultimate-discharge'
});

// StrategicMechanicsR824 intentionally accepts only its own-data policy
// descriptor contract (id/version/configSha256/createPolicy). The broader
// Ensemble descriptor also exposes describe(), which is metadata API rather
// than a rollout input. Adapt at this consumer boundary instead of widening
// normalizeContext() to accept arbitrary methods or metadata.
const r389StrategicConsumerControlPolicy = Object.freeze({
  id: r389ControlPolicy.id,
  version: r389ControlPolicy.version,
  configSha256: r389ControlPolicy.configSha256,
  createPolicy: r389ControlPolicy.createPolicy
});
const r389StrategicConsumerPolicy = Object.freeze({
  id: r389UltimatePolicy.id,
  version: r389UltimatePolicy.version,
  configSha256: r389UltimatePolicy.configSha256,
  createPolicy: r389UltimatePolicy.createPolicy
});
assert.deepEqual(Object.keys(r389StrategicConsumerPolicy).sort(),
  ['configSha256', 'createPolicy', 'id', 'version'],
  'R389 Strategic Move adapter must expose only the bounded R824 descriptor contract');
assert.equal(Object.prototype.hasOwnProperty.call(r389StrategicConsumerPolicy, 'describe'), false,
  'R389 metadata methods must not leak into the strict rollout context');
assert.equal(r389StrategicConsumerControlPolicy.createPolicy, r389ControlPolicy.createPolicy,
  'R389 control adapter must preserve the original stateful R376 policy factory');
assert.equal(r389StrategicConsumerPolicy.createPolicy, r389UltimatePolicy.createPolicy,
  'R389 Strategic Move adapter must preserve the original stateful policy factory');
assert.equal(skillRules.getSkill('Deadeye Release').ultimate, false);
assert.equal(skillRules.getSkill('Piercing Starshot').ultimate, true);
assert.equal(R389UltimatePolicy.R389_SUPPORTED_ULTIMATES.includes('Piercing Starshot'), true);
const r389SupportedUltimateNames = Array.from(
  R389UltimatePolicy.R389_SUPPORTED_ULTIMATES
).sort();
assert.equal(new Set(r389SupportedUltimateNames).size, r389SupportedUltimateNames.length,
  'R389 supported ultimate allowlist must not contain duplicate skills');
const r389DirectPolicy = r389UltimatePolicy.createPolicy();
for (const ultimateSkillName of r389SupportedUltimateNames) {
  assert.equal(skillRules.getSkill(ultimateSkillName)?.ultimate, true,
    'every R389-supported ultimate must have a canonical skill-book ult:true flag: ' + ultimateSkillName);
  const input = {
    observation: {
      perspective: { actorRef: 'self:archer' },
      units: [{
        ref: 'self:archer',
        public: { resource: 100, resourceMax: 100 }
      }]
    },
    candidates: [
      { handle: 'candidate:0', skill: 'Deadeye Release' },
      { handle: 'candidate:1', skill: ultimateSkillName }
    ]
  };
  assert.equal(r389DirectPolicy.selectAction(input), 'candidate:1',
    'R389 must select every explicitly supported ultimate from the exact current candidate set: ' + ultimateSkillName);
}
const r389DirectInput = {
  observation: {
    perspective: { actorRef: 'self:archer' },
    units: [{
      ref: 'self:archer',
      public: { resource: 100, resourceMax: 100 }
    }]
  },
  candidates: [
    { handle: 'candidate:0', skill: 'Deadeye Release' },
    { handle: 'candidate:1', skill: 'Piercing Starshot' }
  ]
};
const r389DirectStateBefore = r389DirectPolicy.snapshotState();
assert.equal(r389DirectPolicy.selectAction(r389DirectInput), 'candidate:1',
  'R389 must prefer a supported ultimate only when the acting unit has an explicit full 100/100 meter');
const r389DirectStateAfter = r389DirectPolicy.snapshotState();
assert.equal(r389DirectStateAfter.decisionCount, r389DirectStateBefore.decisionCount + 1);
r389DirectPolicy.restoreState(r389DirectStateBefore);
const r389NotReadyInput = structuredClone(r389DirectInput);
r389NotReadyInput.observation.units[0].public.resource = 75;
assert.equal(r389DirectPolicy.selectAction(r389NotReadyInput), 'candidate:0',
  'R389 must not promote an ultimate when the actor is below full resource');
const r389MissingResourceInput = structuredClone(r389DirectInput);
delete r389MissingResourceInput.observation.units[0].public.resource;
assert.equal(r389DirectPolicy.selectAction(r389MissingResourceInput), 'candidate:0',
  'R389 must not infer readiness from a missing resource observation');

function r389InputWithActorRows(rows) {
  return {
    observation: {
      perspective: { actorRef: 'self:archer' },
      units: rows
    },
    candidates: r389DirectInput.candidates
  };
}
const r389DuplicateReadyFirst = r389InputWithActorRows([
  { ref: 'self:archer', public: { resource: 100, resourceMax: 100 } },
  { ref: 'self:archer', public: { resource: 75, resourceMax: 100 } }
]);
const r389DuplicateNotReadyFirst = r389InputWithActorRows([
  { ref: 'self:archer', public: { resource: 75, resourceMax: 100 } },
  { ref: 'self:archer', public: { resource: 100, resourceMax: 100 } }
]);
assert.equal(r389DirectPolicy.selectAction(r389DuplicateReadyFirst), 'candidate:0',
  'duplicate actor references must not promote an ultimate when the first match appears ready');
assert.equal(r389DirectPolicy.selectAction(r389DuplicateNotReadyFirst), 'candidate:0',
  'duplicate actor references must not promote an ultimate when the later match appears ready');

let r389CandidateLengthReads = 0;
let r389UnitsLengthReads = 0;
const r389ProxyCandidateArray = new Proxy(r389DirectInput.candidates, {
  get(target, property, receiver) {
    if (property === 'length') r389CandidateLengthReads += 1;
    return Reflect.get(target, property, receiver);
  }
});
const r389ProxyUnitArray = new Proxy(r389DirectInput.observation.units, {
  get(target, property, receiver) {
    if (property === 'length') r389UnitsLengthReads += 1;
    return Reflect.get(target, property, receiver);
  }
});
const r389ProxyArrayInput = {
  observation: {
    perspective: r389DirectInput.observation.perspective,
    units: r389ProxyUnitArray
  },
  candidates: r389ProxyCandidateArray
};
assert.equal(r389DirectPolicy.selectAction(r389ProxyArrayInput), 'candidate:1',
  'descriptor-backed Proxy arrays must preserve the ordinary full-meter ultimate choice');
assert.equal(r389CandidateLengthReads, 0,
  'candidate-array length must come from its captured own data descriptor, not a Proxy get trap');
assert.equal(r389UnitsLengthReads, 0,
  'observation-unit-array length must come from its captured own data descriptor, not a Proxy get trap');

// A later readiness descriptor trap can publish a new meter value after the
// earlier resource field was copied. The combined source read set must reject
// the stale 100/100 pair and preserve the ordinary first-candidate choice.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const publicState = { resource: 100, resourceMax: 100 };
  let changed = false;
  const publicProxy = new Proxy(publicState, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'resourceMax' && !changed) {
        changed = true;
        nativeDefineProperty(target, 'resource', {
          ...nativeGetOwnPropertyDescriptor(target, 'resource'),
          value: 75
        });
      }
      return descriptor;
    }
  });
  const input = {
    observation: {
      perspective: { actorRef: 'self:archer' },
      units: [{ ref: 'self:archer', public: publicProxy }]
    },
    candidates: r389DirectInput.candidates
  };
  assert.equal(r389DirectPolicy.selectAction(input), 'candidate:0',
    'a changed public meter must not promote the ultimate from a stale 100/100 snapshot');
  assert.equal(changed, true,
    'the resourceMax descriptor trap must publish the adversarial meter change');
  assert.equal(publicState.resource, 75,
    'the caller-published 75/100 meter remains visible after the policy falls back');
}

// A later candidate's descriptor trap can mutate an earlier candidate after
// its handle/skill have been copied. Revalidate array length/slots and both
// decision-bearing candidate fields before using any ultimate classification.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const firstCandidate = { handle: 'candidate:0', skill: 'Deadeye Release' };
  const laterCandidateState = {
    handle: 'candidate:1',
    skill: 'Piercing Starshot'
  };
  let changed = false;
  const laterCandidate = new Proxy(laterCandidateState, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'skill' && !changed) {
        changed = true;
        nativeDefineProperty(firstCandidate, 'skill', {
          ...nativeGetOwnPropertyDescriptor(firstCandidate, 'skill'),
          value: 'Piercing Starshot'
        });
      }
      return descriptor;
    }
  });
  const input = {
    observation: r389DirectInput.observation,
    candidates: [firstCandidate, laterCandidate]
  };
  assert.equal(r389DirectPolicy.selectAction(input), 'candidate:0',
    'a candidate mutation during the scan must suppress stale ultimate ranking and use the first candidate');
  assert.equal(changed, true,
    'the later candidate descriptor trap must mutate the earlier scanned candidate');
  assert.equal(firstCandidate.skill, 'Piercing Starshot',
    'the caller-published candidate change remains visible after fallback');
}

// Candidate-array slots are decision inputs too. A later slot descriptor trap
// can replace an earlier candidate after the detached row was copied; the
// policy must reject that mixed candidate-set snapshot.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const firstCandidate = { handle: 'candidate:0', skill: 'Slash' };
  const replacementCandidate = {
    handle: 'candidate:0',
    skill: 'Sanctified Verdict'
  };
  const laterCandidate = new Proxy({
    handle: 'candidate:1',
    skill: 'Piercing Starshot'
  }, {});
  const rawCandidates = [firstCandidate, laterCandidate];
  let changed = false;
  const candidates = new Proxy(rawCandidates, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === '1' && !changed) {
        changed = true;
        nativeDefineProperty(target, '0', {
          value: replacementCandidate,
          enumerable: true,
          configurable: true,
          writable: true
        });
      }
      return descriptor;
    }
  });
  const input = {
    observation: r389DirectInput.observation,
    candidates
  };
  assert.equal(r389DirectPolicy.selectAction(input), 'candidate:0',
    'a candidate-array slot mutation must discard stale candidate ranking and use the first positional handle');
  assert.equal(changed, true,
    'the later candidate slot descriptor trap must replace the earlier slot');
  assert.strictEqual(rawCandidates[0], replacementCandidate,
    'the source candidate array retains the caller-published slot replacement');
}

// Candidate and readiness sources share one read set. A later actor-state
// descriptor trap must invalidate a candidate classification already copied
// from the earlier candidate scan.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const firstCandidate = { handle: 'candidate:0', skill: 'Slash' };
  const secondCandidate = { handle: 'candidate:1', skill: 'Piercing Starshot' };
  const rawPublic = { resource: 100, resourceMax: 100 };
  let changed = false;
  const publicProxy = new Proxy(rawPublic, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'resourceMax' && !changed) {
        changed = true;
        nativeDefineProperty(firstCandidate, 'skill', {
          ...nativeGetOwnPropertyDescriptor(firstCandidate, 'skill'),
          value: 'Sanctified Verdict'
        });
      }
      return descriptor;
    }
  });
  const input = {
    observation: {
      perspective: { actorRef: 'self:archer' },
      units: [{ ref: 'self:archer', public: publicProxy }]
    },
    candidates: [firstCandidate, secondCandidate]
  };
  assert.equal(r389DirectPolicy.selectAction(input), 'candidate:0',
    'an actor reflection callback must invalidate candidate fields already copied by the same decision');
  assert.equal(changed, true,
    'the actor meter descriptor trap must mutate the earlier candidate source');
  assert.equal(firstCandidate.skill, 'Sanctified Verdict',
    'the candidate source retains the actor callback mutation');
}

let r389RevokedCandidateGets = 0;
const r389RevokedCandidates = Proxy.revocable([], {
  get() {
    r389RevokedCandidateGets += 1;
    return undefined;
  }
});
r389RevokedCandidates.revoke();
assert.throws(() => r389DirectPolicy.selectAction({
  ...r389DirectInput,
  candidates: r389RevokedCandidates.proxy
}), error => error?.code === 'R389_CANDIDATE_SET_INVALID',
'Array.isArray reflection failure on a revoked candidate Proxy must become the typed candidate-set error');
assert.equal(r389RevokedCandidateGets, 0,
  'candidate reflection failure must not invoke any property get trap');

let r389RevokedUnitsGets = 0;
const r389RevokedUnits = Proxy.revocable([], {
  get() {
    r389RevokedUnitsGets += 1;
    return undefined;
  }
});
r389RevokedUnits.revoke();
const r389RevokedUnitsInput = {
  observation: {
    perspective: r389DirectInput.observation.perspective,
    units: r389RevokedUnits.proxy
  },
  candidates: r389DirectInput.candidates
};
assert.equal(r389DirectPolicy.selectAction(r389RevokedUnitsInput), 'candidate:0',
  'Array.isArray reflection failure on revoked observation units must fail closed to the first candidate');
assert.equal(r389RevokedUnitsGets, 0,
  'revoked observation-unit reflection must not invoke any property get trap');

let r389RevokedUnitRowGets = 0;
const r389RevokedUnitRow = Proxy.revocable({
  ref: 'self:archer',
  public: { resource: 100, resourceMax: 100 }
}, {
  get() {
    r389RevokedUnitRowGets += 1;
    return undefined;
  }
});
r389RevokedUnitRow.revoke();
assert.equal(r389DirectPolicy.selectAction({
  observation: {
    perspective: r389DirectInput.observation.perspective,
    units: [r389RevokedUnitRow.proxy]
  },
  candidates: r389DirectInput.candidates
}), 'candidate:0',
'Array.isArray reflection failure on a revoked actor row must fail closed to the first candidate');
assert.equal(r389RevokedUnitRowGets, 0,
  'revoked actor-row reflection must not invoke any property get trap');

// A caller candidate Proxy may poison same-realm intrinsics from its own
// descriptor trap. R389 must keep the captured descriptor value and continue
// using its module-initialization intrinsics for string normalization,
// canonical allowlist membership, typed errors and property definition.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const nativeTypeError = TypeError;
  const targets = [
    [String.prototype, 'trim'],
    [Set.prototype, 'has'],
    [globalThis, 'String'],
    [Object, 'keys'],
    [Object, 'defineProperty'],
    [Object, 'getOwnPropertyDescriptor'],
    [Object.prototype, 'hasOwnProperty'],
    [globalThis, 'TypeError'],
    [RegExp.prototype, 'exec'],
    [Reflect, 'apply'],
    [skillRules, 'skillBook']
  ];
  const originalDescriptors = [];
  for (let index = 0; index < targets.length; index += 1) {
    originalDescriptors[index] = nativeGetOwnPropertyDescriptor(
      targets[index][0], targets[index][1]
    );
    assert.ok(originalDescriptors[index],
      'each poisoned intrinsic must have a restorable own descriptor');
  }
  const poisonedCalls = {
    trim: 0,
    setHas: 0,
    string: 0,
    objectKeys: 0,
    defineProperty: 0,
    getOwnPropertyDescriptor: 0,
    hasOwnProperty: 0,
    typeError: 0,
    regexpExec: 0,
    reflectApply: 0,
    skillBook: 0
  };
  let poisoned = false;
  const replacements = [
    function poisonedTrim() { poisonedCalls.trim += 1; return ''; },
    function poisonedSetHas() { poisonedCalls.setHas += 1; return true; },
    function poisonedString() { poisonedCalls.string += 1; return 'wrong-index'; },
    function poisonedObjectKeys() { poisonedCalls.objectKeys += 1; return []; },
    function poisonedDefineProperty() {
      poisonedCalls.defineProperty += 1;
      throw new Error('poisoned Object.defineProperty');
    },
    function poisonedGetOwnPropertyDescriptor() {
      poisonedCalls.getOwnPropertyDescriptor += 1;
      return undefined;
    },
    function poisonedHasOwnProperty() {
      poisonedCalls.hasOwnProperty += 1;
      return false;
    },
    function PoisonedTypeError() {
      poisonedCalls.typeError += 1;
      return new Error('poisoned TypeError');
    },
    function poisonedRegExpExec() { poisonedCalls.regexpExec += 1; return null; },
    function poisonedReflectApply() {
      poisonedCalls.reflectApply += 1;
      throw new Error('poisoned Reflect.apply');
    },
    function poisonedSkillBook() {
      poisonedCalls.skillBook += 1;
      throw new Error('poisoned SkillRules.skillBook');
    }
  ];
  const poisonSameRealmIntrinsics = () => {
    if (poisoned) return;
    poisoned = true;
    for (let index = 0; index < targets.length; index += 1) {
      const original = originalDescriptors[index];
      nativeDefineProperty(targets[index][0], targets[index][1], {
        value: replacements[index],
        enumerable: original.enumerable,
        configurable: original.configurable,
        writable: original.writable
      });
    }
  };
  const makePoisoningCandidate = (handle, skill) => new Proxy({ handle, skill }, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'skill') poisonSameRealmIntrinsics();
      return descriptor;
    }
  });

  const validPoisonedCandidate = makePoisoningCandidate('candidate:0', 'Slash');
  const validPoisonedInput = {
    observation: r389DirectInput.observation,
    candidates: [
      validPoisonedCandidate,
      { handle: 'candidate:1', skill: 'Piercing Starshot' }
    ]
  };
  const invalidPoisonedCandidate = makePoisoningCandidate('candidate:9', 'Slash');
  const invalidPoisonedInput = {
    observation: r389DirectInput.observation,
    candidates: [invalidPoisonedCandidate]
  };
  let validSelection;
  let fallbackSelection;
  let validFailure = null;
  let invalidFailure = null;
  try {
    try {
      validSelection = r389DirectPolicy.selectAction(validPoisonedInput);
    } catch (error) {
      validFailure = error;
    }
    const fallbackPoisonedCandidate = makePoisoningCandidate(
      'candidate:0', 'Deadeye Release'
    );
    fallbackSelection = r389DirectPolicy.selectAction({
      observation: r389DirectInput.observation,
      candidates: [
        fallbackPoisonedCandidate,
        { handle: 'candidate:1', skill: 'Slash' }
      ]
    });
    try {
      r389DirectPolicy.selectAction(invalidPoisonedInput);
    } catch (error) {
      invalidFailure = error;
    }
  } finally {
    for (let index = 0; index < targets.length; index += 1) {
      nativeDefineProperty(
        targets[index][0], targets[index][1], originalDescriptors[index]
      );
    }
  }

  assert.equal(poisoned, true,
    'the candidate own-descriptor trap must poison the same realm during the scan');
  assert.equal(validFailure, null,
    'a valid candidate set must survive same-realm intrinsic poisoning');
  assert.equal(validSelection, 'candidate:1',
    'the ordinary Slash row must remain non-ultimate; R389 selects the later canonical ultimate');
  assert.equal(fallbackSelection, 'candidate:0',
    'when the poisoned candidate set has no supported ultimate, R389 must preserve its first-candidate fallback');
  assert.ok(invalidFailure instanceof nativeTypeError,
    'invalid candidate identity must retain the captured native TypeError class');
  assert.equal(invalidFailure.code, 'R389_CANDIDATE_SET_INVALID',
    'invalid candidate identity must retain its typed error under poisoned intrinsics');
  assert.equal(invalidFailure.candidateIndex, 0,
    'typed candidate error details must be defined by captured Object intrinsics');
  assert.deepEqual(poisonedCalls, {
    trim: 0,
    setHas: 0,
    string: 0,
    objectKeys: 0,
    defineProperty: 0,
    getOwnPropertyDescriptor: 0,
    hasOwnProperty: 0,
    typeError: 0,
    regexpExec: 0,
    reflectApply: 0,
    skillBook: 0
  }, 'no poisoned same-realm intrinsic or late canonical-catalog lookup may execute after the caller Proxy trap');
  for (let index = 0; index < targets.length; index += 1) {
    assert.deepEqual(
      nativeGetOwnPropertyDescriptor(targets[index][0], targets[index][1]),
      originalDescriptors[index],
      'the exact original intrinsic descriptor must be restored: ' + targets[index][1]
    );
  }
}
assert.throws(() => r389DirectPolicy.selectAction({
  ...r389DirectInput,
  candidates: [
    { handle: 'candidate:1', skill: 'Deadeye Release' },
    { handle: 'candidate:0', skill: 'Piercing Starshot' }
  ]
}), error => error?.code === 'R389_CANDIDATE_SET_INVALID',
'R389 must reject candidate handles that do not bind to the exact ordered candidate set');
// Candidate Proxy descriptor traps can also install inherited numeric setters.
// Ordinary array index assignment would dispatch through Array.prototype and
// leave the local candidate snapshot incomplete. Materialization must use the
// module-captured Object.defineProperty instead.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const originalIndexZeroDescriptor = nativeGetOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayPrototypeLengthDescriptor =
    nativeGetOwnPropertyDescriptor(Array.prototype, 'length');
  const poisonedCalls = { arrayIndexSetter: 0 };
  let setterInstalled = false;
  const candidate = new Proxy({
    handle: 'candidate:0',
    skill: 'Slash'
  }, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'skill' && !setterInstalled) {
        setterInstalled = true;
        nativeDefineProperty(Array.prototype, '0', {
          configurable: true,
          enumerable: false,
          set() { poisonedCalls.arrayIndexSetter += 1; }
        });
      }
      return descriptor;
    }
  });
  let selection = null;
  let failure = null;
  try {
    selection = r389DirectPolicy.selectAction({
      observation: r389DirectInput.observation,
      candidates: [
        candidate,
        { handle: 'candidate:1', skill: 'Piercing Starshot' }
      ]
    });
  } catch (error) {
    failure = error;
  } finally {
    if (originalIndexZeroDescriptor) {
      nativeDefineProperty(Array.prototype, '0', originalIndexZeroDescriptor);
    } else {
      delete Array.prototype[0];
    }
    // Adding an indexed property grows Array.prototype.length. Deleting the
    // property does not shrink it, so restore the exact original own length
    // descriptor before the later Engine intrinsic-integrity checks run.
    nativeDefineProperty(Array.prototype, 'length', originalArrayPrototypeLengthDescriptor);
  }
  assert.equal(setterInstalled, true,
    'the candidate descriptor trap must install the inherited numeric setter during snapshotting');
  assert.equal(failure, null,
    'candidate snapshotting must not dispatch through a caller-installed Array.prototype index setter');
  assert.equal(selection, 'candidate:1',
    'the full-meter selector must retain and rank both candidates after hostile array-prototype mutation');
  assert.deepEqual(poisonedCalls, { arrayIndexSetter: 0 },
    'captured own-data materialization must not invoke the inherited numeric setter');
  assert.deepEqual(
    nativeGetOwnPropertyDescriptor(Array.prototype, '0'),
    originalIndexZeroDescriptor,
    'the exact original Array.prototype index-zero descriptor must be restored'
  );
  assert.deepEqual(
    nativeGetOwnPropertyDescriptor(Array.prototype, 'length'),
    originalArrayPrototypeLengthDescriptor,
    'the exact original Array.prototype length descriptor must be restored after index poisoning'
  );
}

// Descriptor option Proxies can poison intrinsics before the descriptor
// factory finishes ID validation and computes its stable identity digest.
// Exercise the exact regex/hash path: captured RegExp.exec and JSON.stringify
// must remain in force even when the caller trap mutates their prototypes.
{
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const targets = [
    [RegExp.prototype, 'exec'],
    [JSON, 'stringify']
  ];
  const originalDescriptors = targets.map(([target, key]) =>
    nativeGetOwnPropertyDescriptor(target, key)
  );
  const poisonedCalls = { regexpExec: 0, jsonStringify: 0 };
  let poisoned = false;
  const replacements = [
    function poisonedExec() {
      poisonedCalls.regexpExec += 1;
      return null;
    },
    function poisonedJsonStringify() {
      poisonedCalls.jsonStringify += 1;
      return '{}';
    }
  ];
  const options = new Proxy({ id: 'r389-options-proxy-integrity' }, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'id' && !poisoned) {
        poisoned = true;
        for (let index = 0; index < targets.length; index += 1) {
          const original = originalDescriptors[index];
          nativeDefineProperty(targets[index][0], targets[index][1], {
            value: replacements[index],
            enumerable: original.enumerable,
            configurable: original.configurable,
            writable: original.writable
          });
        }
      }
      return descriptor;
    }
  });
  let descriptor;
  let failure = null;
  try {
    descriptor = R389UltimatePolicy.createR389FullMeterUltimateDischargePolicyDescriptor(options);
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < targets.length; index += 1) {
      nativeDefineProperty(targets[index][0], targets[index][1], originalDescriptors[index]);
    }
  }
  assert.equal(poisoned, true,
    'the descriptor own-data trap must poison regex and JSON builtins before ID/hash validation');
  assert.equal(failure, null,
    'descriptor validation and identity hashing must survive options Proxy intrinsic poisoning');
  assert.equal(descriptor?.id, 'r389-options-proxy-integrity');
  assert.match(descriptor?.configSha256 || '', /^[a-f0-9]{64}$/);
  assert.deepEqual(poisonedCalls, { regexpExec: 0, jsonStringify: 0 },
    'the ID validator and config digest must use their captured implementations');
  for (let index = 0; index < targets.length; index += 1) {
    assert.deepEqual(
      nativeGetOwnPropertyDescriptor(targets[index][0], targets[index][1]),
      originalDescriptors[index],
      'the exact descriptor-factory intrinsic must be restored: ' + targets[index][1]
    );
  }
}

assert.equal(r389UltimatePolicy.describe().worldProbabilitiesAssigned, false);
assert.equal(r389UltimatePolicy.describe().liveActionAuthority, false);
let r389CapturedRuns = [];
const r389CapturedFailures = [];
const r389NativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const r389OriginalComparison = runner.runCounterfactualActionComparison;
let r389EngineEnvelope;
try {
  runner.runCounterfactualActionComparison = function(args) {
    try {
      const comparison = Reflect.apply(r389OriginalComparison, runner, [args]);
      r389CapturedRuns.push({
        scenarioId: args.scenarios?.[0]?.scenarioId,
        policyId: args.opponentPolicyId,
        comparison
      });
      return comparison;
    } catch (error) {
      const ownString = key => {
        const descriptor = r389NativeGetOwnPropertyDescriptor(error, key);
        return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
          && typeof descriptor.value === 'string' ? descriptor.value : null;
      };
      r389CapturedFailures.push({
        scenarioId: args.scenarios?.[0]?.scenarioId,
        policyId: args.opponentPolicyId,
        errorCode: ownString('code'),
        integrityField: ownString('integrityField'),
        errorMessage: ownString('message'),
        stack: ownString('stack')
      });
      throw error;
    }
  };
  r389EngineEnvelope = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
    worlds: r389Worlds,
    opponentPolicies: [r389ControlPolicy, r389UltimatePolicy],
    legalActionsProvider: r389ResponseLegalActionsProvider,
    verifiedRootLegalActions: r389PreparedRootCandidates,
    verifiedRootCandidateSetSha256: r389DecisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity: r389ProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity: r389DecisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 32,
    maxCells: 4,
    maxTotalBranches: 256,
    chaosEruptionInputsProvider: r389ChaosEruptionInputsProvider,
    chaosRecoveryHealMultiplierProvider: r389ChaosRecoveryHealMultiplierProvider,
    chaosOwnerStartProviderId: r389ChaosOwnerStartProviderId,
    chaosOwnerStartProviderConfigHash: r389ChaosOwnerStartProviderConfigHash
  });
} finally {
  runner.runCounterfactualActionComparison = r389OriginalComparison;
}
const r389EngineComparison = r389EngineEnvelope.output;
assert.equal(r389EngineComparison.evaluation.coverage.expectedCellCount, 4);
assert.equal(
  r389EngineComparison.evaluation.coverage.completedCellCount,
  4,
  'R389 world-policy cells must complete: ' + JSON.stringify({
    coverage: r389EngineComparison.evaluation.coverage,
    capturedFailures: r389CapturedFailures,
    diagnostics: r389EngineComparison.diagnostics.cells,
    schedule: r389EngineComparison.diagnostics.performance?.schedule,
    workload: r389EngineComparison.diagnostics.performance?.workload
  })
);
assert.equal(r389EngineComparison.evaluation.coverage.gridComplete, true);
assert.equal(r389CapturedRuns.length, 4,
  'R389 must produce a separately identified Engine rollout for every world-policy cell');
assert.ok(r389EngineComparison.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === r389PreparedRootCandidates.length
    && cell.candidateOutcomes.every(row => row.complete === true
      && row.completedPlies >= 2 && row.continuationReceipt)),
  'R389 must preserve every verified own candidate through multi-turn continuation');
const r389ReceiptRows = r389EngineComparison.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt));
assert.ok(r389ReceiptRows.every(receipt => Ensemble.isSimulatorCreatedContinuationReceipt(receipt)),
  'every R389 multi-turn outcome must retain a simulator-issued continuation receipt');
for (const world of r389Worlds) {
  const ready = world.worldId.includes('-ultimate-ready');
  for (const policy of [r389ControlPolicy, r389UltimatePolicy]) {
    const captured = r389CapturedRuns.find(row =>
      row.scenarioId === world.scenario.scenarioId && row.policyId === policy.id);
    assert.ok(captured, 'R389 must retain a captured run for each exact world-policy identity');
    assert.equal(captured.comparison.traces.length, r389PreparedRootCandidates.length);
    for (const trace of captured.comparison.traces) {
      const response = trace.events.find(event =>
        String(event.actorId) === R389_RESPONSE_ACTOR_ID
          && (event.skill === 'Deadeye Release' || event.skill === 'Piercing Starshot'));
      assert.ok(response, 'the Archer must execute a legal response before the rollout ends');
      const expectedSkill = ready && policy.id === r389UltimatePolicy.id
        ? 'Piercing Starshot' : 'Deadeye Release';
      assert.equal(response.skill, expectedSkill,
        'R389 must spend a ready supported ultimate; control and non-ready worlds retain the ordinary response');
      if (expectedSkill === 'Piercing Starshot') {
        const actorAfter = response.stateAfterSnapshot.find(unit =>
          String(unit.id) === R389_RESPONSE_ACTOR_ID);
        assert.equal(actorAfter.resource, 25,
          'the Engine must consume the 100/100 meter and apply the captured +25 post-action gain');
      }
    }
  }
}
const r389ReadyControlCell = r389EngineComparison.evaluation.worldCells.find(cell =>
  cell.worldId === r389Worlds[0].worldId
    && cell.opponentPolicyIdentity.id === r389ControlPolicy.id);
const r389ReadyUltimateCell = r389EngineComparison.evaluation.worldCells.find(cell =>
  cell.worldId === r389Worlds[0].worldId
    && cell.opponentPolicyIdentity.id === r389UltimatePolicy.id);
assert.ok(r389ReadyControlCell && r389ReadyUltimateCell);
assert.notEqual(
  r389ReadyControlCell.candidateOutcomes[0].trajectorySha256,
  r389ReadyUltimateCell.candidateOutcomes[0].trajectorySha256,
  'spending the full-meter ultimate must produce a distinct Engine trajectory from the ordinary-rotation control'
);
const r389ConsumerHypotheses = makeR824ResponsePolicyHypothesisSet(
  'r389-full-meter-ultimate-policy-consumer',
  824389,
  r389Worlds[0].scenario.initialState
);
const r389StrategicConsumerResult = evaluateR824ResponsePolicyConsumer({
  hypothesisSet: r389ConsumerHypotheses,
  baselineLegalActions: r389PreparedRootCandidates,
  stateWorlds: r389Worlds,
  opponentPolicies: [r389StrategicConsumerControlPolicy, r389StrategicConsumerPolicy],
  legalActionsProvider: r389ResponseLegalActionsProvider,
  legalActionProviderIdentity: r389ProviderIdentity,
  maxCells: 4
});
assert.equal(r389StrategicConsumerResult.schema, MechanicsR824.RESULT_SCHEMA);
assert.equal(r389StrategicConsumerResult.probabilitiesAssigned, false);
assert.equal(r389StrategicConsumerResult.liveSubmissionAuthorized, false);
assert.equal(r389StrategicConsumerResult.worldPolicyEvaluations.length, 2);
assert.equal(r389StrategicConsumerResult.ranking.candidateSetCoverage.complete, true);
assert.ok(r389StrategicConsumerResult.worldPolicyEvaluations.every(world =>
  world.status === 'complete'
    && world.matrix.gridComplete === true
    && world.matrix.receiptGridComplete === true
    && world.matrix.expectedCellCount === 4
    && world.matrix.completedCellCount === 4
    && world.matrix.candidates.length === r389PreparedRootCandidates.length
    && world.matrix.cells.every(cell =>
      cell.candidateOutcomes.length === r389PreparedRootCandidates.length
        && cell.candidateOutcomes.every(row => row.receiptAvailable === true
          && Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt)))),
'the Strategic Move consumer must preserve complete R389 resource-policy receipt grids');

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
const r382PreparedIdentity = runner.prepareCounterfactualRootDecision({
  scenario: r382Worlds[0].scenario,
  legalActionsProvider: r381ResponseLegalActionsProvider,
  perspectiveSide: 'ally',
  continuationPolicy: 'material_baseline',
  maxCandidates: 3
});
assert.deepEqual(
  r382PreparedIdentity.legalActions.map(action => runner.counterfactualActionExecutionKey(action)),
  r382PreparedRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
  'R382/R383 identity must preserve the same exact post-preparation current-viewer candidate set'
);
const r382RootDecisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: r382PreparedIdentity.actorId,
  side: r382PreparedIdentity.side,
  decisionCursor: structuredClone(decisionPointIdentity.decisionCursor),
  rootStateSha256: r382PreparedIdentity.decisionStateSha256,
  candidateSetSha256: runner.hashJson(r382PreparedIdentity.legalActions),
  candidateCount: r382PreparedIdentity.legalActions.length
};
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
// Keep the R376 control, R382 and R383 on the same paired variate seed.
// When no public stun counter is observed, the status policies must reduce
// to the same R376 target preference rather than measure a seed difference.
const r383StatusAvoidance = Ensemble.createR383StunAvoidancePolicyDescriptor({
  id: 'r824-r383-stun-avoid-engine-response',
  seed: 38201,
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
  if (cell.opponentPolicyIdentity.id !== r383StatusAvoidance.id) continue;
  const scenario = r382Worlds.find(world => world.worldId === cell.worldId).scenario;
  const run = r382CapturedRuns.find(row =>
    row.scenarioId === scenario.scenarioId
      && row.policyId === cell.opponentPolicyIdentity.id);
  const controlCell = r382EngineComparison.evaluation.worldCells.find(row =>
    row.worldId === cell.worldId
      && row.opponentPolicyIdentity.id === r382TargetControl.id);
  const controlRun = r382CapturedRuns.find(row =>
    row.scenarioId === scenario.scenarioId
      && row.policyId === r382TargetControl.id);
  assert.ok(run && controlCell && controlRun,
    'each R383 world-policy cell must retain a same-world R376 control comparison');
  assert.equal(run.comparison.traces.length, controlRun.comparison.traces.length,
    'R383 and R376 must compare the same verified root candidate branches');
  for (let index = 0; index < run.comparison.traces.length; index += 1) {
    const trace = run.comparison.traces[index];
    const controlTrace = controlRun.comparison.traces[index];
    const firstEnemyAttack = trace.events.find(event =>
      event.actorId === 'enemy-paladin-1' && event.skill === opponentSkill
        && event.targetId != null);
    const controlFirstEnemyAttack = controlTrace.events.find(event =>
      event.actorId === 'enemy-paladin-1' && event.skill === opponentSkill
        && event.targetId != null);
    assert.ok(firstEnemyAttack && controlFirstEnemyAttack,
      'R383 and its paired R376 control must execute the designated legal response');
    assert.equal(firstEnemyAttack.targetId, controlFirstEnemyAttack.targetId,
      'without a known active public stun, R383 must reduce to the R376 target choice for the same world and root candidate');
  }
}
const r382ConsumerHypotheses = makeR824ResponsePolicyHypothesisSet(
  'r382-r383-status-policy-consumer',
  824382,
  r382Worlds[0].scenario.initialState
);
const r382StrategicConsumerResult = evaluateR824ResponsePolicyConsumer({
  hypothesisSet: r382ConsumerHypotheses,
  baselineLegalActions: r382PreparedRootCandidates,
  stateWorlds: r382Worlds,
  opponentPolicies: [r382TargetControl, r382StatusFocus, r383StatusAvoidance],
  legalActionsProvider: r381ResponseLegalActionsProvider,
  legalActionProviderIdentity: r382ProviderIdentity,
  maxCells: 6
});
assert.equal(r382StrategicConsumerResult.schema, MechanicsR824.RESULT_SCHEMA);
assert.equal(r382StrategicConsumerResult.probabilitiesAssigned, false);
assert.equal(r382StrategicConsumerResult.liveSubmissionAuthorized, false);
assert.equal(r382StrategicConsumerResult.worldPolicyEvaluations.length, 2);
assert.equal(r382StrategicConsumerResult.ranking.candidateSetCoverage.complete, true);
assert.ok(r382StrategicConsumerResult.worldPolicyEvaluations.every(world =>
  world.status === 'complete'
    && world.matrix.gridComplete === true
    && world.matrix.receiptGridComplete === true
    && world.matrix.expectedCellCount === 6
    && world.matrix.completedCellCount === 6
    && world.matrix.candidates.length === r382PreparedRootCandidates.length
    && world.matrix.cells.every(cell => cell.candidateOutcomes.length === r382PreparedRootCandidates.length
      && cell.candidateOutcomes.every(row => row.receiptAvailable === true
        && Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt)))),
  'the maintained Strategic Move consumer must preserve complete R382/R383 conditional receipt grids');



// A known-active synthetic stun must change the actual Engine response, not
// only the direct selector unit test. Keep the controlled owner's exact root
// candidate set unchanged while giving the response policies three living
// legal ally targets: one active-stunned target, one lower-HP unstunned target,
// and the controlled actor. The target HP ordering makes R376 choose ally 3;
// R382 must focus ally 2 because its own stun counter is positive; R383 must
// exclude ally 2 and choose ally 3 from the remaining current legal set.
const r382ActiveStunWorlds = r382Worlds.map((world, index) => {
  const scenario = {
    ...world.scenario,
    scenarioId: world.scenario.scenarioId + '-active-stun',
    initialState: structuredClone(world.scenario.initialState),
    initialStateCluster: 'r824-synthetic-active-stun-cluster'
  };
  const rootActor = scenario.initialState.find(unit => String(unit.id) === actorId);
  const stunnedAlly = scenario.initialState.find(unit => String(unit.id) === 'ally-paladin-2');
  const alternateAlly = scenario.initialState.find(unit => String(unit.id) === 'ally-paladin-3');
  assert.ok(rootActor && stunnedAlly && alternateAlly,
    'the active-stun fixture must preserve all three required roster identities');
  rootActor.hp = 900000;
  rootActor.maxHP = 1000000;
  rootActor.alive = true;
  stunnedAlly.hp = 500000;
  stunnedAlly.maxHP = 1000000;
  stunnedAlly.alive = true;
  stunnedAlly.stunTurns = 3;
  alternateAlly.hp = 250000;
  alternateAlly.maxHP = 1000000;
  alternateAlly.alive = true;
  alternateAlly.stunTurns = 0;
  return {
    ...world,
    worldId: world.worldId + '-active-stun',
    evidenceRef: 'fixture://r824/r382-r383-active-stun-world-' + String(index + 1),
    evidenceSha256: DIGEST(index === 0 ? 'e' : 'f'),
    scenario
  };
});
const r382ActiveStunPreparedRoot = runner.prepareCounterfactualRootDecision({
  scenario: r382ActiveStunWorlds[0].scenario,
  legalActionsProvider: r381ResponseLegalActionsProvider,
  perspectiveSide: 'ally',
  continuationPolicy: 'material_baseline',
  maxCandidates: 3
});
assert.deepEqual(
  r382ActiveStunPreparedRoot.legalActions.map(action =>
    runner.counterfactualActionExecutionKey(action)),
  r382PreparedRootCandidates.map(action =>
    runner.counterfactualActionExecutionKey(action)),
  'adding an observed opponent-side status alternative must not alter the verified controlled-owner root candidate set'
);
assert.ok(r382ActiveStunWorlds.every(world => {
  const stunned = world.scenario.initialState.find(unit => String(unit.id) === 'ally-paladin-2');
  const alternate = world.scenario.initialState.find(unit => String(unit.id) === 'ally-paladin-3');
  return stunned?.alive === true && stunned.hp === 500000 && stunned.stunTurns === 3
    && alternate?.alive === true && alternate.hp === 250000 && alternate.stunTurns === 0;
}), 'each paired active-stun mechanics world must preserve the same explicit status and target ordering');

// Use dyn_low rather than sticky st_low so each decision recomputes from current HP. Seed 38244 avoids dyn_low's 7.5% tie/noise branch for all plies in this 32-ply fixture.
const r382ActiveStunControl = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-dynamic-low-active-stun-control',
  version: 'r376-dyn-low-active-stun-control-v1',
  seed: 38244,
  profiles: {
    'self:1': { rotationSlots: [opponentSkill], targetType: 'dyn_low' }
  },
  defaultProfile: { rotationSlots: [opponentSkill], targetType: 'dyn_low' }
});
const r382ActiveStunFocus = Ensemble.createR382StunFocusPolicyDescriptor({
  id: 'r824-r382-dynamic-low-active-stun-focus',
  seed: 38244,
  profiles: {
    'self:1': { rotationSlots: [opponentSkill], targetType: 'dyn_low' }
  },
  defaultProfile: { rotationSlots: [opponentSkill], targetType: 'dyn_low' }
});
const r383ActiveStunAvoidance = Ensemble.createR383StunAvoidancePolicyDescriptor({
  id: 'r824-r383-dynamic-low-active-stun-avoidance',
  seed: 38244,
  profiles: {
    'self:1': { rotationSlots: [opponentSkill], targetType: 'dyn_low' }
  },
  defaultProfile: { rotationSlots: [opponentSkill], targetType: 'dyn_low' }
});

const r382ActiveStunCaptures = [];
const r382ActiveStunOriginalComparison = runner.runCounterfactualActionComparison;
let r382ActiveStunConsumerResult;
try {
  runner.runCounterfactualActionComparison = function captureR382ActiveStunComparison(args) {
    const comparison = r382ActiveStunOriginalComparison(args);
    r382ActiveStunCaptures.push({
      scenarioId: args.scenarios[0].scenarioId,
      policyId: args.opponentPolicyId,
      comparison
    });
    return comparison;
  };
  r382ActiveStunConsumerResult = evaluateR824ResponsePolicyConsumer({
    hypothesisSet: makeR824ResponsePolicyHypothesisSet(
      'r382-r383-active-stun-policy-consumer',
      824383,
      r382ActiveStunWorlds[0].scenario.initialState
    ),
    baselineLegalActions: r382ActiveStunPreparedRoot.legalActions,
    stateWorlds: r382ActiveStunWorlds,
    opponentPolicies: [r382ActiveStunControl, r382ActiveStunFocus, r383ActiveStunAvoidance],
    legalActionsProvider: r381ResponseLegalActionsProvider,
    legalActionProviderIdentity: r382ProviderIdentity,
    maxCells: 6,
    captureOpponentPolicyDecisionTrace: true
  });
} finally {
  runner.runCounterfactualActionComparison = r382ActiveStunOriginalComparison;
}
assert.equal(r382ActiveStunConsumerResult.schema, MechanicsR824.RESULT_SCHEMA);
assert.equal(r382ActiveStunConsumerResult.probabilitiesAssigned, false);
assert.equal(r382ActiveStunConsumerResult.liveSubmissionAuthorized, false);
assert.equal(r382ActiveStunConsumerResult.worldPolicyEvaluations.length, 2);
assert.equal(r382ActiveStunConsumerResult.ranking.candidateSetCoverage.complete, true);
assert.ok(r382ActiveStunConsumerResult.worldPolicyEvaluations.every(world =>
  world.status === 'complete'
    && world.matrix.gridComplete === true
    && world.matrix.receiptGridComplete === true
    && world.matrix.expectedCellCount === 6
    && world.matrix.completedCellCount === 6
    && world.matrix.candidates.length === r382ActiveStunPreparedRoot.legalActions.length
    && world.matrix.cells.every(cell => cell.candidateOutcomes.length === r382ActiveStunPreparedRoot.legalActions.length
      && cell.candidateOutcomes.every(row => row.receiptAvailable === true
        && Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt)))),
  'active-stun R382/R383 results must retain the complete candidate × mechanics-world × response-policy receipt grid');
assert.equal(r382ActiveStunCaptures.length, 12,
  'the consumer must execute both mechanics-hypothesis branches across two state worlds × three policies');
const r382PairedDecisionReports = r382ActiveStunConsumerResult.worldPolicyEvaluations
  .flatMap(world => world.producerDiagnostics?.pairedOpponentPolicyDecisionComparisons || []);
const r382FocusDecisionReport = r382PairedDecisionReports.find(row =>
  row.comparisonPolicyIdentity?.id === r382ActiveStunFocus.id && row.matchedDecisionCount >= 3);
const r383AvoidanceDecisionReport = r382PairedDecisionReports.find(row =>
  row.comparisonPolicyIdentity?.id === r383ActiveStunAvoidance.id && row.matchedDecisionCount >= 3);
assert.ok(r382FocusDecisionReport,
  'R382 must be compared with R376 on actual same-observation, same-legal-set decisions');
assert.ok(r383AvoidanceDecisionReport,
  'R383 must be compared with R376 on actual same-observation, same-legal-set decisions');
assert.ok(r382FocusDecisionReport.disagreedDecisionCount > 0,
  'R382 must expose a paired decision disagreement when it focuses the known-active stunned ally');
assert.ok(r383AvoidanceDecisionReport.agreedDecisionCount > 0,
  'R383 must expose a paired decision agreement when it chooses the same legal low-HP alternative');
assert.equal(r382FocusDecisionReport.complete, true);
assert.equal(r383AvoidanceDecisionReport.complete, true);
assert.equal(r382FocusDecisionReport.evidenceClass, 'simulator_assumption');
assert.equal(r382FocusDecisionReport.probabilitiesAssigned, false);
assert.equal(r382FocusDecisionReport.qualification,
  'paired_simulator_policy_choice_behavior_only_not_observed_opponent_behavior_or_policy_quality_or_wpr');

for (const captured of r382ActiveStunCaptures) {
  const isFocus = captured.policyId === r382ActiveStunFocus.id;
  const isAvoidance = captured.policyId === r383ActiveStunAvoidance.id;
  const isControl = captured.policyId === r382ActiveStunControl.id;
  assert.ok(isFocus || isAvoidance || isControl,
    'the active-stun rollout must preserve the declared R376/R382/R383 policy identities');
  const expectedTarget = isFocus ? 'ally-paladin-2' : 'ally-paladin-3';
  assert.equal(captured.comparison.traces.length,
    r382ActiveStunPreparedRoot.legalActions.length,
    'each active-stun policy must run every unchanged verified owner-root candidate');
  const activeWorld = r382ActiveStunWorlds.find(world =>
    world.scenario.scenarioId === captured.scenarioId);
  assert.ok(activeWorld, 'the captured Engine trace must bind to one exact R824 state world');
  const responseDiagnosticCell = r382ActiveStunConsumerResult.worldPolicyEvaluations
    .flatMap(row => row.producerDiagnostics?.cells || [])
    .find(cell => cell.worldId === activeWorld.worldId
      && cell.opponentPolicyIdentity?.id === captured.policyId);
  assert.ok(responseDiagnosticCell,
    'the existing Strategic Move consumer must expose the matching R824 producer response trace');
  const policyDecisionTrace = responseDiagnosticCell.opponentPolicyDecisionTrace;
  assert.ok(policyDecisionTrace && policyDecisionTrace.complete,
    'the existing Strategic Move consumer must preserve the complete bounded actor-observable decision trace');
  assert.ok(policyDecisionTrace.decisions.length > 0);
  assert.equal(responseDiagnosticCell.opponentResponseActionTracesByCandidate.length,
    captured.comparison.traces.length,
    'the response trace diagnostic must preserve every verified root candidate branch');
  for (let candidateIndex = 0;
    candidateIndex < captured.comparison.traces.length;
    candidateIndex += 1) {
    const trace = captured.comparison.traces[candidateIndex];
    const responseTrace = responseDiagnosticCell.opponentResponseActionTracesByCandidate[candidateIndex];
    assert.equal(responseTrace.candidateHandle, 'candidate:' + String(candidateIndex));
    assert.equal(responseTrace.sourceTrajectorySha256, runner.hashJson(trace.events),
      'the response diagnostic must bind the exact Engine event trace for its candidate branch');
    assert.equal(responseTrace.schema, 'veyra.r824.opponent_response_action_trace.v1');
    assert.equal(responseTrace.evidenceClass, 'simulator_assumption');
    assert.equal(responseTrace.traceEventIndexBasis,
      'zero_based_position_in_R173_trace_events_array');
    assert.equal(responseTrace.qualification,
      'simulator_only_not_observed_opponent_behavior_or_authenticated_action_chronology');
    assert.equal(responseTrace.complete, true);
    assert.equal(responseTrace.unclassifiedActionEventCount, 0);
    assert.ok(responseTrace.actions.length > 0,
      'each active-stun branch must expose its actual simulated opposing response action');
    for (const responseAction of responseTrace.actions) {
      const sourceEvent = trace.events[responseAction.traceEventIndex];
      assert.ok(sourceEvent, 'each projected response event index must resolve inside the bound Engine trace');
      assert.ok(sourceEvent.type === 'attack_action' || sourceEvent.type === 'native_action');
      assert.equal(sourceEvent.actorId, responseAction.actorId);
      assert.equal(sourceEvent.skill, responseAction.skill);
      assert.equal(responseAction.actorSide, 'enemy',
        'the projection must exclude controlled-side root and teammate actions');
    }
    const firstEnemyAttack = trace.events.find(event =>
      event.actorId === 'enemy-paladin-1'
        && event.skill === opponentSkill
        && event.targetId != null);
    assert.ok(firstEnemyAttack,
      'each candidate continuation must contain the designated enemy response');
    const rootCandidateActionKey = runner.counterfactualActionExecutionKey(
      r382ActiveStunPreparedRoot.legalActions[candidateIndex]
    );
    const matchingPolicyDecision = policyDecisionTrace.decisions.find(row =>
      row.rootCandidateActionKey === rootCandidateActionKey
        && row.selectedCandidateSkill === firstEnemyAttack.skill);
    assert.ok(matchingPolicyDecision,
      'the actor-observable selection trace must identify the exact forced-root branch that produced the Engine response');
    assert.equal(matchingPolicyDecision.evidenceClass, 'simulator_assumption');
    assert.ok(/^[a-f0-9]{64}$/i.test(matchingPolicyDecision.observationSha256));
    assert.ok(/^[a-f0-9]{64}$/i.test(matchingPolicyDecision.legalCandidateSetSha256));
    assert.ok(/^[a-f0-9]{64}$/i.test(matchingPolicyDecision.selectedCandidateSha256));
    assert.ok(matchingPolicyDecision.actorRef);
    assert.ok(matchingPolicyDecision.actorSide);
    assert.ok(matchingPolicyDecision.selectedCandidateTarget);
    const projectedFirstEnemyAttack = responseTrace.actions.find(action =>
      action.actorId === firstEnemyAttack.actorId && action.skill === firstEnemyAttack.skill);
    assert.ok(projectedFirstEnemyAttack,
      'the diagnostic must include the exact first opposing attack used by the Engine integration assertion');
    assert.equal(projectedFirstEnemyAttack.traceEventIndex, trace.events.indexOf(firstEnemyAttack));
    assert.equal(projectedFirstEnemyAttack.targetId, firstEnemyAttack.targetId);
    const stunnedTargetBefore = firstEnemyAttack.stateBeforeSnapshot.find(unit =>
      String(unit.id) === 'ally-paladin-2');
    assert.equal(stunnedTargetBefore?.stunTurns, 3,
      'the selector must consume the current explicit own-data stun counter, not an initialized or inferred default');
    assert.equal(firstEnemyAttack.targetId, expectedTarget,
      isFocus
        ? 'R382 must focus the known-active stunned target even when an unstunned target has lower HP'
        : isAvoidance
          ? 'R383 must exclude only the known-active stunned target and choose the lowest-HP remaining legal target'
          : 'the paired R376 control must retain its low-HP target preference');
  }
}

console.log(
  'R824 active-stun Engine/Strategic Move integration passed: two mechanics worlds × three response policies preserve the unchanged verified owner candidates and complete continuation receipts; R376 selects the lower-HP unstunned ally, R382 focuses the higher-HP active-stunned ally, and R383 excludes that stunned ally while retaining a legal alternative; synthetic-only.'
);



// R387 must remain stateful after Final Sentence spends the full resource
// Keep the two target allies alive long enough to exercise their initiative,
// while the 1,000-core root finishes the 2,600-HP opponent after its second
// response. The fixture remains terminal within the declared 16-ply horizon.

// meter. The first response is allowed to use the poisoned-target lifesteal
// preference; a later same-actor response must follow the Engine's settled
// 100 -> 25 resource state and use the now-available Slash fallback.
{
  const ROOT_ID = 'r824-r387-post-meter-owner-root';
  const ENEMY_ID = 'r824-r387-post-meter-inquisitor';
  const LOW_HP_ID = 'r824-r387-post-meter-low-hp';
  const POISON_ID = 'r824-r387-post-meter-poisoned';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R387 post-meter multi-turn fixture; not observed opponent behavior or source-backed legality evidence';

  function makePostMeterCombatant({
    id,
    side,
    className,
    position,
    hp,
    maxHP,
    attackCore,
    resource = 0,
    poisonTurns = 0
  }) {
    const unit = api.effects.makeCombatant({
      id,
      side,
      class: className,
      position,
      hp,
      maxHP,
      shield: 0,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: className === 'Inquisitor' ? 'Zeal' : 'Oath',
      resource,
      resourceMax: 100,
      armorPenBuff: 0,
      attackCore,
      attackEquipment: 0,
      petAttackContribution: 0,
      defenseCore: 5,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0
    });
    unit.position = position;
    unit.poisonTurns = poisonTurns;
    unit.poisoned = poisonTurns > 0;
    return unit;
  }

  function makePostMeterScenario(scenarioId, inquisitorResource) {
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 38771 + inquisitorResource,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENEMY_ID, LOW_HP_ID, POISON_ID],
      initialStateCluster: 'r824-r387-post-meter-resource-transition',
      syntheticOnly: true,
      initialState: [
        makePostMeterCombatant({
          id: ROOT_ID,
          side: 'ally',
          className: 'Paladin',
          position: 2,
          // The root must survive the Inquisitor's later Slash, but deal
          // enough damage to finish the still-healing Inquisitor on its next
          // natural turn inside the existing 16-ply continuation bound.
          hp: 5000,
          maxHP: 50000,
          attackCore: 2000
        }),
        makePostMeterCombatant({
          id: ENEMY_ID,
          side: 'enemy',
          className: 'Inquisitor',
          position: 1,
          // This exceeds the root's first hit so the full-meter
          // Final Sentence response still occurs; it remains finishable by
          // the root after the Inquisitor's subsequent natural Slash.
          hp: 5000,
          maxHP: 11000,
          attackCore: 3000,
          resource: inquisitorResource
        }),
        makePostMeterCombatant({
          id: LOW_HP_ID,
          side: 'ally',
          className: 'Paladin',
          position: 1,
          hp: 1000,
          maxHP: 10000,
          attackCore: 100
        }),
        makePostMeterCombatant({
          id: POISON_ID,
          side: 'ally',
          className: 'Paladin',
          position: 3,
          hp: 1000,
          maxHP: 10000,
          attackCore: 100,
          poisonTurns: 3
        })
      ]
    };
  }

  const scenarios = [
    makePostMeterScenario('r824-r387-post-meter-ready-world', 100),
    makePostMeterScenario('r824-r387-post-meter-not-ready-world', 75)
  ];

  const legalActionsProvider = (roster, currentActorId, context = {}) => {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R387 post-meter fixture received an unknown Engine actor');

    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && String(unit.side) !== String(actor.side)
        && unit.alive === true
        && Number(unit.hp) > 0)
      .map(unit => String(unit.id))
      .sort((left, right) => {
        const leftUnit = roster.find(unit => String(unit.id) === left);
        const rightUnit = roster.find(unit => String(unit.id) === right);
        return Number(leftUnit.hp) - Number(rightUnit.hp)
          || Number(leftUnit.position) - Number(rightUnit.position)
          || left.localeCompare(right);
      });

    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
    const responseSkills = String(currentActorId) === ENEMY_ID
      && actor.resource === 100 && actor.resourceMax === 100
      ? ['Final Sentence', 'Slash']
      : ['Slash'];
    const excludedSkills = declaredSkillNames
      .filter(skillName => !responseSkills.includes(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: skillName === 'Final Sentence'
          ? 'r387_fixture_ultimate_meter_not_full'
          : 'r387_fixture_inventory_exclusion',
        reason: skillName === 'Final Sentence'
          ? 'Final Sentence is exposed only while the Inquisitor has an explicit full 100/100 Zeal meter.'
          : 'The bounded fixture exposes only its declared Final Sentence and Slash response slots.',
        evidence: FIXTURE_EVIDENCE
      }));
    const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r387_fixture_native_action_exclusion',
      reason: 'This fixture models attack responses only.',
      evidence: FIXTURE_EVIDENCE
    }));

    const actions = [];
    for (const skillName of responseSkills) {
      const skill = skillRules.getSkill(skillName);
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: 'r387-post-meter:' + String(context.scenarioId || 'scenario')
            + ':' + String(currentActorId) + ':' + skillName + ':' + targetId,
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
        if (skillName === 'Final Sentence') {
          action.resourceTransition = {
            gain: 25,
            max: actor.resourceMax,
            consumeAtMax: true,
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
        excludedUnits: roster
          .filter(unit => !eligibleTargetIds.includes(String(unit.id)))
          .map(unit => ({
            unitId: String(unit.id),
            reason: String(unit.side) === String(actor.side)
              ? 'same_side_not_attackable' : 'defeated_target',
            evidence: FIXTURE_EVIDENCE
          })),
        declaredSkillNames,
        skillNames: responseSkills.slice(),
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
  };

  const rootProvided = legalActionsProvider(
    structuredClone(scenarios[0].initialState),
    ROOT_ID,
    {
      scenarioId: scenarios[0].scenarioId,
      phase: 'r824_r387_post_meter_root_preflight',
      ply: 0
    }
  );
  const rootCandidates = runner.validateActionSet(
    scenarios[0].initialState,
    ROOT_ID,
    rootProvided
  );
  assert.equal(rootCandidates.length, 1,
    'the R387 post-meter comparison must preserve the single verified owner-root candidate');
  assert.equal(rootCandidates[0].skill, 'Slash');
  assert.equal(rootCandidates[0].targetId, ENEMY_ID);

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
    id: 'r824-r387-post-meter-legal-actions',
    version: 'v1',
    configSha256: runner.hashJson({
      responseActorId: ENEMY_ID,
      responseSlots: ['Final Sentence', 'Slash'],
      finalSentenceRequires: ['resource_equals_100', 'resourceMax_equals_100'],
      finalSentenceResourceTransition: { consumeAtMax: true, gain: 25, max: 100 },
      poisonedTargetPreference: 'r387_cap_safe_known_poison_only'
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r387-post-meter-state-worlds',
    version: 'v1',
    configSha256: DIGEST('b'),
    sourceSha256: DIGEST('c')
  };
  const controlPolicy = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-post-meter-final-sentence-control',
    version: 'r376-r387-post-meter-control-v1',
    seed: 38771,
    defaultProfile: {
      rotationSlots: ['Final Sentence', 'Slash'],
      targetType: 'st_low'
    }
  });
  const r387Policy = Ensemble.createR387FinalSentencePoisonedLifestealPolicyDescriptor({
    id: 'r824-r387-post-meter-final-sentence-policy',
    seed: 38771,
    defaultProfile: {
      rotationSlots: ['Final Sentence', 'Slash'],
      targetType: 'st_low'
    }
  });

  const capturedRuns = [];
  const originalComparison = runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    runner.runCounterfactualActionComparison = function captureR387PostMeterComparison(args) {
      const comparison = originalComparison(args);
      capturedRuns.push({
        scenarioId: args.scenarios[0].scenarioId,
        policyId: args.opponentPolicyId,
        comparison
      });
      return comparison;
    };
    evaluation = Ensemble.runOpponentPolicyEnsemble({
      worlds: scenarios.map((scenario, index) => ({
        worldId: scenario.scenarioId,
        scenario,
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r824/r387/post-meter-world-' + String(index + 1),
        evidenceSha256: DIGEST(index === 0 ? 'd' : 'e')
      })),
      opponentPolicies: [controlPolicy, r387Policy],
      legalActionsProvider,
      verifiedRootLegalActions: rootCandidates,
      verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity,
      worldInventory: { complete: false },
      continuationPolicy: 'material_baseline',
      horizonPlies: 16,
      maxCandidates: 1,
      maxCells: 4,
      maxTotalBranches: 4
    });
  } finally {
    runner.runCounterfactualActionComparison = originalComparison;
  }

  assert.deepEqual(evaluation.evaluation.coverage, {
    expectedCellCount: 4,
    completedCellCount: 4,
    missingCellKeys: [],
    gridComplete: true
  }, 'R387 post-meter Engine cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
  assert.equal(evaluation.evaluation.worldCells.length, 4);
  assert.equal(capturedRuns.length, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 4);
  const postMeterReceiptDiagnostics = {
    coverage: evaluation.evaluation.continuationReceiptCoverage,
    cells: evaluation.evaluation.worldCells.map(cell => ({
      worldId: cell.worldId,
      policyId: cell.opponentPolicyIdentity.id,
      candidateOutcomes: cell.candidateOutcomes.map(row => ({
        candidateHandle: row.candidateHandle,
        complete: row.complete,
        completedPlies: row.completedPlies,
        terminal: row.terminal,
        terminalOutcome: row.terminalOutcome,
        continuationReceiptStatus: row.continuationReceiptStatus,
        continuationReceiptUnavailableReason: row.continuationReceiptUnavailableReason
      }))
    }))
  };
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4,
    'R387 post-meter terminal receipt matrix: ' + JSON.stringify(postMeterReceiptDiagnostics));
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.omittedCellReceiptCount, 0);

  for (const cell of evaluation.evaluation.worldCells) {
    const scenario = scenarios.find(row => row.scenarioId === cell.worldId);
    assert.ok(scenario, 'every R387 post-meter cell must retain its exact source-state world');
    const captured = capturedRuns.find(row =>
      row.scenarioId === scenario.scenarioId && row.policyId === cell.opponentPolicyIdentity.id
    );
    assert.ok(captured, 'every R387 post-meter cell must retain its exact policy comparison');
    assert.equal(captured.comparison.traces.length, 1);
    const trace = captured.comparison.traces[0];
    const events = trace.events;
    const firstEnemyIndex = events.findIndex(event =>
      event.type === 'attack_action' && String(event.actorId) === ENEMY_ID
    );
    assert.ok(firstEnemyIndex >= 0, 'the Inquisitor must execute a response in every policy/world cell');
    const firstEnemyAction = events[firstEnemyIndex];
    const readyWorld = scenario.initialState.find(unit => String(unit.id) === ENEMY_ID).resource === 100;
    const usesR387 = cell.opponentPolicyIdentity.id === r387Policy.id;

    if (readyWorld) {
      assert.equal(firstEnemyAction.skill, 'Final Sentence',
        'both policies must spend the explicitly ready Final Sentence slot in the full-meter world');
      const expectedTarget = usesR387 ? POISON_ID : LOW_HP_ID;
      assert.equal(firstEnemyAction.targetId, expectedTarget,
        'R387 must choose the known poisoned target while the matched R376 control retains st_low targeting');
      const selectedTargetBefore = firstEnemyAction.stateBeforeSnapshot.find(unit =>
        String(unit.id) === expectedTarget
      );
      assert.ok(selectedTargetBefore);
      assert.equal(selectedTargetBefore.poisoned === true, usesR387);
      assert.equal(selectedTargetBefore.poisonTurns > 0, usesR387);

      assert.equal(firstEnemyAction.resourceTransition.consumedBeforeGain, true);
      assert.equal(firstEnemyAction.resourceTransition.beforeAction, 100);
      assert.equal(firstEnemyAction.resourceTransition.beforeGain, 0);
      assert.equal(firstEnemyAction.resourceTransition.appliedGain, 25);
      assert.equal(firstEnemyAction.resourceTransition.after, 25,
        'the Engine must settle Final Sentence from full meter to the 25-point post-consume gain');
      const actorAfterUltimate = firstEnemyAction.stateAfterSnapshot.find(unit =>
        String(unit.id) === ENEMY_ID
      );
      assert.equal(actorAfterUltimate.resource, 25);

      const nextEnemyAction = events.slice(firstEnemyIndex + 1).find(event =>
        event.type === 'attack_action' && String(event.actorId) === ENEMY_ID
      );
      assert.ok(nextEnemyAction,
        'the same Inquisitor must reach a later natural initiative slot after Final Sentence');
      assert.equal(nextEnemyAction.skill, 'Slash',
        'after the Engine settles the meter to 25, the next Inquisitor decision must use the legal Slash fallback');
      const actorBeforeFallback = nextEnemyAction.stateBeforeSnapshot.find(unit =>
        String(unit.id) === ENEMY_ID
      );
      assert.equal(actorBeforeFallback.resource, 25,
        'the later policy decision must read the Engine-produced 25-point meter, not the pre-action full meter');
    } else {
      assert.equal(firstEnemyAction.skill, 'Slash',
        'neither policy may select Final Sentence from a world with only 75/100 resource');
      assert.equal(firstEnemyAction.targetId, LOW_HP_ID,
        'without an admitted ultimate candidate, R387 must reduce to the same legal R376 low-health target rule');
      assert.equal(events.some(event =>
        event.type === 'attack_action'
          && String(event.actorId) === ENEMY_ID
          && event.skill === 'Final Sentence'
      ), false, 'a non-ready world must never execute Final Sentence');
    }

    const outcome = cell.candidateOutcomes[0];
    assert.equal(outcome.candidateHandle, 'candidate:0');
    assert.equal(outcome.complete, true);
    assert.equal(outcome.terminal, true);
    assert.ok(outcome.completedPlies >= 2);
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(outcome.continuationReceipt));
    assert.equal(outcome.continuationReceipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);
  }

  assert.notEqual(
    evaluation.evaluation.worldCells.find(cell =>
      cell.worldId === scenarios[0].scenarioId
        && cell.opponentPolicyIdentity.id === controlPolicy.id
    ).candidateOutcomes[0].trajectorySha256,
    evaluation.evaluation.worldCells.find(cell =>
      cell.worldId === scenarios[0].scenarioId
        && cell.opponentPolicyIdentity.id === r387Policy.id
    ).candidateOutcomes[0].trajectorySha256,
    'the R387 poisoned-target response must retain a distinct downstream Engine trajectory'
  );
}


{
  // R396 is a separate R824-compatible response-policy alternative. It
  // changes only the recipient subset of the R376-selected Aegis target;
  // it never manufactures a target/action and it falls back to R376 when
  // any same-target recipient lacks a complete living HP/maxHP observation.
  const AEGIS_R396 = 'Aegis Intervention';
  const PROTECTOR_R396 = 'ally-1';
  const TARGET_R396 = 'enemy-1';
  const SEED_R396 = 39601;
  const SCENARIO_R396 = 'r824-r396-aegis-recipient-response';
  const CLUSTER_R396 = 'r824-r396-aegis-recipient-root';
  const r501R396 = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
  const manifestFactoryR396 = r501R396.actorLoadoutManifestFactory;
  const rawRosterR396 = [];
  const allyHpR396 = {
    'ally-1': 100,
    'ally-2': 80,
    'ally-3': 10,
    'ally-4': 25,
    'ally-5': 75
  };
  for (let position = 1; position <= 5; position += 1) {
    const id = 'ally-' + position;
    rawRosterR396.push({
      id, side: 'ally', class: 'Paladin', position,
      alive: true, slotVacant: false,
      hp: allyHpR396[id], maxHP: 100, shield: 0,
      tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
      resource: id === PROTECTOR_R396 ? 0 : 25, resourceMax: 100,
      stunTurns: 0, attackCore: 80, attackEquipment: 0,
      defenseCore: 0, defenseEquipment: 0,
      petAttackContribution: 0, petDefenseContribution: 0, petDefenseRaw: 0,
      critChance: null, retaliationCritChance: null, evadeChance: 0,
      aegisProtections: []
    });
  }
  for (let position = 1; position <= 5; position += 1) {
    const id = 'enemy-' + position;
    rawRosterR396.push({
      id, side: 'enemy', class: 'Paladin', position,
      alive: true, slotVacant: false,
      hp: id === TARGET_R396 ? 20 : 100, maxHP: 100, shield: 0,
      tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
      resource: 25, resourceMax: 100,
      stunTurns: 0, attackCore: 80, attackEquipment: 0,
      defenseCore: 0, defenseEquipment: 0,
      petAttackContribution: 0, petDefenseContribution: 0, petDefenseRaw: 0,
      critChance: null, retaliationCritChance: null, evadeChance: 0,
      aegisProtections: []
    });
  }
  function rootSpecR396(seed, variation) {
    const roster = rawRosterR396.map(unit => ({
      ...structuredClone(unit),
      position: unit.position + variation
    }));
    const offlineActorLoadoutManifests = roster.map(unit => manifestFactoryR396({
      actorId: unit.id,
      className: unit.class,
      side: unit.side,
      mode: '5v5',
      scenarioId: SCENARIO_R396,
      initialStateCluster: CLUSTER_R396,
      seed,
      skillNames: unit.id === PROTECTOR_R396 ? [AEGIS_R396] : ['Judgment Bash'],
      assumption: 'Tier 1 synthetic R396 Aegis response-policy fixture; not authenticated game inventory or observed opponent behavior'
    }));
    return {
      seed,
      actorId: PROTECTOR_R396,
      phase: 'action_decision',
      roster,
      sideOrder: ['ally', 'enemy'],
      initialCycleEligibleActorIds: roster.filter(unit => unit.alive === true).map(unit => unit.id),
      offlineActorLoadoutManifests
    };
  }
  const rootClusterR396 = r501R396.rootClusterReceiptFactory({
    scenarioId: SCENARIO_R396,
    initialStateCluster: CLUSTER_R396,
    mode: '5v5',
    rootSpecs: [rootSpecR396(SEED_R396, 0), rootSpecR396(SEED_R396 + 1, 1)]
  });
  const rootReceiptR396 = rootClusterR396.roots[0].receipt;
  const aegisActionsR396 = rootReceiptR396.legalActions.filter(action =>
    action.skill?.name === AEGIS_R396 && String(action.targetId) === TARGET_R396);
  assert.equal(aegisActionsR396.length, 10,
    'R501 must issue the complete one/two-recipient Aegis sibling set for the exact selected enemy target');
  assert.ok(aegisActionsR396.every(action => action.tokenTransition?.cost === 6),
    'the synthetic Native receipt binds every sibling to the same canonical Aegis token cost');
  const observationR396 = StrategicObservationR396.buildActorObservableSelectorInput({
    roster: rawRosterR396,
    actorId: PROTECTOR_R396,
    legalActions: aegisActionsR396,
    perspectiveSide: 'ally',
    ply: 4
  });
  const R396Policy = global.__require('training/opponents/aegis_intervention_response_policy_r396.js');
  const r376ControlDescriptorR396 = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r396-matched-r376-aegis-control',
    version: 'r376-r396-aegis-matched-control-v1',
    seed: SEED_R396,
    defaultProfile: {
      rotationSlots: [AEGIS_R396],
      targetType: 'st_low'
    }
  });
  const r396Descriptor = R396Policy.createR396AegisRecipientVulnerabilityPolicyDescriptor({
    id: 'r824-r396-aegis-recipient-vulnerability',
    seed: SEED_R396
  });
  assert.equal(r396Descriptor.version, R396Policy.POLICY_VERSION);
  assert.match(r396Descriptor.configSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(r396Descriptor.implementationIdentity).sort(), [
    'compareRecipientCandidates',
    'createR396Policy',
    'denseOwnDataArray',
    'descriptorFactory',
    'fail',
    'maxLegalCandidates',
    'maxObservationUnits',
    'observationRecipientHealth',
    'readOwnData',
    'recipientFraction',
    'selectAegisRecipientCandidate',
    'selectR396Action',
    'snapshotOptions'
  ], 'R396 identity must include input validation, bounds, recipient selection and policy composition');
  assert.equal(r396Descriptor.implementationIdentity.maxObservationUnits, 128);
  assert.equal(r396Descriptor.implementationIdentity.maxLegalCandidates, 256);
  assert.match(r396Descriptor.implementationIdentity.readOwnData, /getOwnPropertyDescriptor/);
  assert.match(r396Descriptor.implementationIdentity.denseOwnDataArray, /Reflect\.ownKeys/);
  assert.match(r396Descriptor.implementationIdentity.descriptorFactory, /r396PolicyImplementationIdentity/);
  assert.equal(
    runner.hashJson({
      ...r396Descriptor.identityPayload,
      implementation: r396Descriptor.implementationIdentity
    }),
    r396Descriptor.configSha256,
    'R396 configSha256 must commit to the complete exposed implementation identity payload'
  );
  const r396Policy = r396Descriptor.createPolicy();
  assert.equal(r396Policy.id, r396Descriptor.id);
  assert.equal(r396Policy.version, r396Descriptor.version);
  assert.equal(r396Policy.configSha256, r396Descriptor.configSha256);
  const controlHandleR396 = r376ControlDescriptorR396.createPolicy().selectAction(
    structuredClone(observationR396)
  );
  const selectedHandleR396 = r396Policy.selectAction(observationR396);
  const selectedCandidateR396 = observationR396.candidates.find(candidate =>
    candidate.handle === selectedHandleR396);
  assert.ok(selectedCandidateR396,
    'R396 must return a handle from the exact R501-issued actor-observable legal set');
  assert.equal(selectedCandidateR396.skill, AEGIS_R396);
  assert.equal(selectedCandidateR396.target, observationR396.candidates.find(candidate =>
    candidate.handle === controlHandleR396)?.target,
  'R396 must preserve the matched R376 policy’s enemy-target choice');
  assert.equal(selectedCandidateR396.aegisRecipientRefs.length, 2,
    'R396 prefers the maximum already-legal recipient coverage before vulnerability tie-breaking');
  assert.deepEqual(selectedCandidateR396.aegisRecipientRefs.slice().sort(),
    ['self:3', 'self:4'],
    'R396 selects the two lowest current same-side HP fractions, using structural refs only');
  assert.deepEqual(r396Policy.describe(), {
    schema: 'veyra.opponent.r396_aegis_recipient_vulnerability_policy.v1',
    policyFamily: 'r396_aegis_recipient_vulnerability_priority',
    selectionRule: 'keep_r376_skill_and_enemy_target_choice_then_maximize_legal_aegis_recipient_count_and_minimize_sorted_current_hp_fractions',
    evidenceClass: 'simulator_assumption',
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false,
    qualification: 'simulator_assumption_only_not_observed_opponent_strategy_or_action_authority'
  });

  // The selector output reaches the maintained Engine action. Only the two
  // named recipients receive the applier-owned relation; the policy does not
  // construct a new action or edit the legal recipient set.
  const selectedIndexR396 = Number(selectedHandleR396.slice('candidate:'.length));
  const selectedActionR396 = aegisActionsR396[selectedIndexR396];
  assert.ok(selectedActionR396);
  assert.deepEqual(selectedActionR396.riderOutcomes.aegisProtection.recipientIds.slice().sort(),
    ['ally-3', 'ally-4']);
  const EffectsR396 = global.__require('src/core/effects.js');
  const EngineR396 = global.__require('src/core/engine.js');
  const SkillRulesR396 = global.__require('src/core/skill_rules.js');
  const engineRosterR396 = rawRosterR396.map(unit =>
    EffectsR396.makeCombatant(structuredClone(unit)));
  const engineByIdR396 = new Map(engineRosterR396.map(unit => [String(unit.id), unit]));
  EngineR396.resolveAttack({
    attacker: engineByIdR396.get(PROTECTOR_R396),
    defender: engineByIdR396.get(TARGET_R396),
    skill: SkillRulesR396.getSkill(AEGIS_R396),
    turnBonus: selectedActionR396.turnBonus,
    eventKey: 'r824-r396-aegis-policy-engine-integration',
    combatants: engineRosterR396,
    resourceTransition: structuredClone(selectedActionR396.resourceTransition),
    riderOutcomes: structuredClone(selectedActionR396.riderOutcomes)
  });
  for (const unit of engineRosterR396) {
    const expectedProtected = ['ally-3', 'ally-4'].includes(String(unit.id));
    assert.equal(unit.aegisProtections.length > 0, expectedProtected,
      'Engine Aegis activation must affect only the selected legal recipient pair');
    if (expectedProtected) {
      assert.equal(unit.aegisProtections[0].protectorId, PROTECTOR_R396);
      assert.equal(unit.aegisProtections[0].actionsRemaining, 1);
      assert.equal(unit.aegisProtections[0].source, AEGIS_R396);
    }
  }

  // An accessor-backed recipient HP is not a zero or an inferred value. The
  // existing R376 selection is retained and the caller getter is never run.
  const unknownRosterR396 = rawRosterR396.map(unit => structuredClone(unit));
  const unknownRecipientR396 = unknownRosterR396.find(unit => unit.id === 'ally-3');
  delete unknownRecipientR396.maxHP;
  let maxHpGetterCallsR396 = 0;
  Object.defineProperty(unknownRecipientR396, 'maxHP', {
    enumerable: true,
    configurable: true,
    get() {
      maxHpGetterCallsR396 += 1;
      return 100;
    }
  });
  const unknownInputR396 = StrategicObservationR396.buildActorObservableSelectorInput({
    roster: unknownRosterR396,
    actorId: PROTECTOR_R396,
    legalActions: aegisActionsR396,
    perspectiveSide: 'ally',
    ply: 4
  });
  const unknownControlR396 = r376ControlDescriptorR396.createPolicy().selectAction(
    structuredClone(unknownInputR396)
  );
  const unknownPolicyR396 = r396Descriptor.createPolicy();
  assert.equal(unknownPolicyR396.selectAction(unknownInputR396), unknownControlR396,
    'R396 must preserve the matched R376 baseline when a recipient health input is unknown');
  assert.equal(maxHpGetterCallsR396, 0,
    'R396 and the actor-observable projection must not invoke recipient maxHP accessors');
}

console.log(
  'R824 R387 post-meter multi-turn integration passed: matched R376/R387 policies across ready and non-ready worlds; the Engine settles Final Sentence 100 -> 25 and the same Inquisitor later selects Slash; all four cells issue terminal continuation receipts; synthetic-only.'
);
