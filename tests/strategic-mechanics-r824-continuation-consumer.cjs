'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const Ensemble = global.__require('src/strategy/opponent_policy_ensemble.js');
const LiveHypothesis = global.__require('src/strategy/live_hypothesis_decision.js');
const MechanicsR824 = global.__require('src/strategy/strategic_mechanics_r824_continuation_consumer.js');

const actorId = 'ally-paladin-1';
const rootSkill = 'Slash';
const responseSkill = 'Judgment Bash';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R824 mechanics/state/policy grid; not source legality, actor-state or server-permission evidence';
const DIGEST = char => String(char).repeat(64);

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

function makeBaseScenario() {
  const initialState = [];
  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    const allyId = 'ally-paladin-' + position;
    const enemyId = 'enemy-paladin-' + position;
    const allyHp = position === 1 ? 75000 : position === 2 ? 100 : 0;
    const enemyHp = position === 1 ? 5000 : position <= 3 ? 100 + position * 10 : 0;
    const enemyDefenseCore = position <= 3 ? 12500 : 5;
    initialState.push(fighter(allyId, 'ally', position, 0, allyHp));
    initialState.push(fighter(enemyId, 'enemy', position, 0, enemyHp, enemyDefenseCore));
    initiativeOrder.push(allyId, enemyId);
  }
  return {
    scenarioId: 'r824-mechanics-base',
    sourceMatchId: 'r824-synthetic-match-mechanics',
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82401,
    initialActorId: actorId,
    initiativeOrder,
    initialStateCluster: 'r824-synthetic-mechanics-cluster',
    syntheticOnly: true,
    initialState
  };
}

const baseScenario = makeBaseScenario();
// Match the maintained R824 continuation fixture: preserve one durable
// opposing responder so each forced root-target branch can reach a later
// controlled-actor decision, while the other living target slots remain in
// the world and can still produce a terminal match outcome.
const designatedResponder = baseScenario.initialState.find(unit =>
  String(unit.id) === 'enemy-paladin-1');
assert.ok(designatedResponder);
designatedResponder.hp = 1000000000;
designatedResponder.maxHP = 1000000000;
designatedResponder.alive = true;

function createLegalActionsProvider({ excludedTargetIds = [], markUnresolvedTargetId = null } = {}) {
  const declaredSkillNames = Runner.listCatalogAttackSkills('Paladin');
  const declaredNativeActionNames = Runner.listCatalogNativeActionSkills('Paladin');
  assert.ok(declaredSkillNames.includes(rootSkill));
  assert.ok(declaredSkillNames.includes(responseSkill));
  const excludedTargets = new Set(excludedTargetIds);
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'test_fixture_native_action_exclusion',
    reason: 'The synthetic R824 fixture exposes attack responses only.',
    evidence: FIXTURE_EVIDENCE
  }));

  return function legalActionsProvider(roster, currentActorId) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R824 fixture received an unknown actor');
    const allLivingTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && unit.side !== actor.side
        && unit.alive === true
        && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const eligibleTargetIds = allLivingTargetIds.filter(id => !excludedTargets.has(id));
    const eligibleSet = new Set(eligibleTargetIds);
    const excludedUnits = roster
      .filter(unit => !eligibleSet.has(String(unit.id)))
      .map(unit => ({
        unitId: String(unit.id),
        reasonCode: excludedTargets.has(String(unit.id))
          ? 'TEST_MECHANICS_WORLD_CANDIDATE_GATE' : 'TEST_TARGET_NOT_LIVING',
        reason: excludedTargets.has(String(unit.id))
          ? 'A synthetic mechanics alternative excludes this target from the supported candidate subset.'
          : 'The target is defeated, vacant or on the same side.',
        evidence: FIXTURE_EVIDENCE
      }));
    const actionSkill = String(currentActorId) === actorId ? rootSkill : responseSkill;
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
      actionId: 'r824-joined-root:' + String(currentActorId) + ':' + actionSkill + ':' + targetId,
      actorId: String(currentActorId),
      skill: actionSkill,
      kind: 'atk',
      targetId,
      turnBonus: 1,
      ...(actionSkill === responseSkill ? {
        tokenTransition: {
          cost: 5,
          gain: 0,
          max: actor.tokensMax,
          costPhase: 'after_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        },
        tokenTransitionEvidence: FIXTURE_EVIDENCE
      } : {}),
      ...(targetId === markUnresolvedTargetId && actionSkill === rootSkill ? {
        outcomeStatus: 'unresolved',
        outcomeReasonCode: 'TEST_UNRESOLVED_ROOT_OUTCOME',
        outcomeUnresolvedInputs: ['fixture.testMechanicsOutcome']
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
}

const standardProvider = createLegalActionsProvider();
const baselineLegalActions = Runner.prepareCounterfactualRootDecision({
  scenario: baseScenario,
  legalActionsProvider: standardProvider,
  perspectiveSide: 'ally',
  continuationPolicy: 'material_baseline',
  maxCandidates: 16
}).legalActions;

const lowTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-mechanics-join-low-target',
  version: 'r376-st-low-target-v1',
  seed: 82411,
  defaultProfile: { rotationSlots: [responseSkill], targetType: 'st_low' }
});
const highTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-mechanics-join-high-target',
  version: 'r376-st-high-target-v1',
  seed: 82412,
  defaultProfile: { rotationSlots: [responseSkill], targetType: 'st_high' }
});

const hypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
  matchId: 824,
  turnNo: 4,
  actorId,
  baselineState: baseScenario.initialState,
  sourceCursor: {
    sinceLogId: 100,
    lastLogId: 101,
    status: 'contiguous_response_batch_only'
  },
  hypothesisGroups: [{
    id: 'mechanics-supported-target-set',
    rationale: 'A synthetic mechanics alternative changes the supported owner-target candidate subset.',
    evidenceRefs: ['fixture://r824/mechanics-candidate-union'],
    options: [
      {
        id: 'three-targets',
        assumption: 'The two non-responder opponents remain in this supported owner target set.',
        evidenceClass: 'simulator_assumption',
        patches: []
      },
      {
        id: 'two-targets',
        assumption: 'The third target is additionally excluded by this synthetic mechanics-world candidate gate.',
        evidenceClass: 'simulator_assumption',
        patches: []
      }
    ]
  }]
});
assert.equal(hypothesisSet.scenarios.length, 2);
assert.equal(hypothesisSet.coverage.truncated, false);
assert.equal(hypothesisSet.hiddenStateSet.probabilitiesAssigned, false);

function rolloutContextProvider({ initialState, scenario, worldIndex }) {
  const optionId = scenario.hypothesisTrace[0]?.optionId;
  // Keep the durable responder (enemy-paladin-1) out of the owner's
  // selectable root subset in every mechanics world. It remains alive and
  // scheduled as an opponent actor; only the owner candidate provider excludes
  // its target option. The second mechanics world additionally excludes
  // enemy-paladin-3, producing distinct two-candidate and one-candidate sets.
  const excludedTargetIds = optionId === 'two-targets'
    ? ['enemy-paladin-1', 'enemy-paladin-3']
    : ['enemy-paladin-1'];
  const legalActionsProvider = createLegalActionsProvider({ excludedTargetIds });
  const stateWorlds = [];
  for (let stateIndex = 0; stateIndex < 2; stateIndex += 1) {
    const worldState = structuredClone(initialState);
    const profiledEnemy = worldState.find(unit => String(unit.id) === 'enemy-paladin-1');
    profiledEnemy.attackEquipment = 100 + stateIndex * 350;
    const engineScenario = {
      scenarioId: 'r824-mechanics-' + worldIndex + '-state-' + stateIndex,
      sourceMatchId: 'r824-synthetic-match-' + worldIndex + '-' + stateIndex,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 82420 + worldIndex * 10 + stateIndex,
      initialActorId: actorId,
      initiativeOrder: baseScenario.initiativeOrder.slice(),
      initialStateCluster: 'r824-synthetic-mechanics-state-cluster',
      syntheticOnly: true,
      initialState: worldState
    };
    stateWorlds.push({
      worldId: 'r824-mechanics-' + worldIndex + '-state-world-' + stateIndex,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824/mechanics/' + worldIndex + '/state/' + stateIndex,
      evidenceSha256: DIGEST(stateIndex === 0 ? 'a' : 'b'),
      scenario: engineScenario
    });
  }
  return {
    worlds: stateWorlds,
    opponentPolicies: [lowTargetPolicy, highTargetPolicy],
    legalActionsProvider,
    legalActionProviderIdentity: {
      id: 'r824-synthetic-mechanics-world-legal-actions',
      version: '1',
      configSha256: DIGEST('c')
    },
    beliefProviderIdentity: {
      id: 'r824-synthetic-opponent-state-worlds',
      version: '1',
      configSha256: DIGEST('d'),
      sourceSha256: DIGEST('e')
    },
    worldInventory: { complete: false },
    decisionCursor: { turnNo: 4, actionIndex: 0, eventOrder: 0 },
    rolloutOptions: {
      continuationPolicy: 'material_baseline',
      horizonPlies: 32,
      maxCandidates: 16,
      maxCells: 4,
      maxTotalBranches: 1024
    }
  };
}


  
// A caller-supplied decision-point identity must bind the exact current
// post-owner-start root digest as well as actor, side, cursor and candidate set.
// This adversarial adapter-boundary case keeps every other identity field
// current while substituting only the root-state digest.
assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider(args) {
    const context = rolloutContextProvider(args);
    const preflight = Runner.prepareCounterfactualRootDecision({
      scenario: context.worlds[0].scenario,
      legalActionsProvider: context.legalActionsProvider,
      perspectiveSide: 'ally',
      continuationPolicy: context.rolloutOptions.continuationPolicy,
      maxCandidates: context.rolloutOptions.maxCandidates
    });
    assert.equal(preflight.actorId, actorId);
    assert.equal(preflight.side, 'ally');
    assert.notEqual(DIGEST('f'), preflight.decisionStateSha256);
    context.decisionPointIdentity = {
      schema: Ensemble.DECISION_POINT_SCHEMA,
      actorId: preflight.actorId,
      side: preflight.side,
      decisionCursor: context.decisionCursor,
      rootStateSha256: DIGEST('f'),
      candidateSetSha256: Runner.hashJson(preflight.legalActions),
      candidateCount: preflight.legalActions.length
    };
    return context;
  }
}), error => error?.code === 'STRATEGIC_R824_SOURCE_DECISION_POINT_MISMATCH',
'R824 must reject a source decision point with a matching actor/candidate/cursor but a different root-state digest');

const result = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider
});

assert.equal(result.schema, MechanicsR824.RESULT_SCHEMA);
assert.equal(result.probabilitiesAssigned, false);
assert.equal(result.liveSubmissionAuthorized, false);
assert.equal(result.ranking.probabilitiesAssigned, false);
assert.equal(result.ranking.candidateSetCoverage.complete, true);
assert.equal(result.ranking.candidateSetCoverage.variesAcrossWorlds, true);
assert.equal(result.worldPolicyEvaluations.length, 2);
assert.ok(
  result.worldPolicyEvaluations.every(row => row.status === 'complete'),
  JSON.stringify(result.worldPolicyEvaluations.map(row => ({
    worldIndex: row.worldIndex,
    status: row.status,
    expectedCandidateCount: row.expectedCandidateCount,
    scoreableCandidateCount: row.scoreableCandidateCount,
    unresolvedRootCandidateCount: row.unresolvedRootCandidateCount,
    matrixStatus: row.matrix ? {
      gridComplete: row.matrix.gridComplete,
      receiptGridComplete: row.matrix.receiptGridComplete,
      expectedCellCount: row.matrix.expectedCellCount,
      completedCellCount: row.matrix.completedCellCount,
      receiptCoverage: row.matrix.continuationReceiptCoverage,
      candidates: row.matrix.candidates?.map(candidate => ({
        candidateHandle: candidate.candidateHandle,
        complete: candidate.complete,
        issuedReceiptCount: candidate.issuedReceiptCount
      }))
    } : null
  })))
);

for (const mechanicsWorld of result.worldPolicyEvaluations) {
  assert.equal(mechanicsWorld.matrix.gridComplete, true);
  assert.equal(mechanicsWorld.matrix.receiptGridComplete, true);
  assert.equal(mechanicsWorld.matrix.expectedCellCount, 4);
  assert.equal(mechanicsWorld.matrix.completedCellCount, 4);
  assert.equal(mechanicsWorld.matrix.cells.length, 4);
  assert.ok(mechanicsWorld.matrix.cells.every(cell =>
    cell.candidateOutcomes.length === mechanicsWorld.matrix.candidates.length));
  assert.ok(mechanicsWorld.matrix.candidates.every(candidate =>
    candidate.complete === true
      && Number.isFinite(candidate.worstCaseUtility)
      && candidate.worstCaseUtility >= 0
      && candidate.worstCaseUtility <= 1));
  assert.ok(mechanicsWorld.matrix.cells.every(cell =>
    cell.candidateOutcomes.every(row => row.receiptAvailable === true
      && Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt))));
  assert.equal(mechanicsWorld.candidateSetBindingReceipt.schema,
    Ensemble.CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA);
}

const candidateTargetId = row => JSON.parse(row.executionKey)[2];
const omittedCandidate = result.ranking.rankedCandidates.find(row =>
  candidateTargetId(row) === 'enemy-paladin-3');
assert.ok(omittedCandidate, 'the mechanics candidate union must retain a candidate present in only one mechanics world');
assert.equal(omittedCandidate.availabilityByWorld.length, 2);
assert.equal(omittedCandidate.availabilityByWorld[0].status, 'available');
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.legalityStatus,
  'engine_projected_mechanics_hypothesis_not_server_authenticated');
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.targetDisposition.status, 'eligible');
assert.equal(omittedCandidate.availabilityByWorld[1].status, 'not_available');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.status, 'not_available');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.targetDisposition.status, 'excluded');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.targetDisposition.reasonCode,
  'TEST_MECHANICS_WORLD_CANDIDATE_GATE');
assert.equal(omittedCandidate.worstCaseScore, null,
  'a world-specific candidate cannot receive an all-world maximin score');

const commonCandidate = result.ranking.rankedCandidates.find(row =>
  candidateTargetId(row) === 'enemy-paladin-1');
assert.ok(commonCandidate);
assert.equal(commonCandidate.availability.presentWorldCount, 2);
assert.ok(commonCandidate.worldCount >= 2);

assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider({ initialState, scenario, worldIndex }) {
    const context = rolloutContextProvider({ initialState, scenario, worldIndex });
    context.worlds = context.worlds.slice(0, 1);
    return context;
  }
}), /worlds must be an ordinary dense array with at least 2 entries|worlds.*at least 2 entries/);

console.log('R824 mechanics-world × actor-state × response-policy continuation consumer passed');
