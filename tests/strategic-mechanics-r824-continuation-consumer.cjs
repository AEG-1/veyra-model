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
const SkillRules = global.__require('src/core/skill_rules.js');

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
    // Keep the complete 5v5 roster alive at the source root while making
    // combat terminal reachable inside the fixed 32-action continuation.
    // Teammates and enemies use a bounded HP pool; the controlled actor gets
    // extra survival margin so the root decision recurs after the first cycle.
    const allyHp = position === 1 ? 1000000 : 300000;
    const enemyHp = 75000;
    const defenseCore = 25000;
    initialState.push(fighter(allyId, 'ally', position, 0, allyHp, defenseCore));
    initialState.push(fighter(enemyId, 'enemy', position, 0, enemyHp, defenseCore));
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
assert.equal(baseScenario.initialState.length, 10,
  'the R824 continuation fixture must retain the complete 5v5 roster');
assert.ok(baseScenario.initialState.every(unit =>
  unit.alive === true && unit.hp > 0 && unit.defenseCore === 25000
    && unit.maxHP === (unit.id === actorId ? 1000000
      : unit.side === 'ally' ? 300000 : 75000)),
  'all ten combatants must start alive with bounded HP and durable test-only defense');
assert.equal(baseScenario.initialState.filter(unit => unit.side === 'ally').length, 5);
assert.equal(baseScenario.initialState.filter(unit => unit.side === 'enemy').length, 5);

function createLegalActionsProvider({ enableRootPowerSlash = false, markUnresolvedTargetId = null } = {}) {
  const declaredSkillNames = Runner.listCatalogAttackSkills('Paladin');
  const declaredNativeActionNames = Runner.listCatalogNativeActionSkills('Paladin');
  assert.ok(declaredSkillNames.includes(rootSkill));
  assert.ok(declaredSkillNames.includes(responseSkill));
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
    const eligibleTargetIds = allLivingTargetIds;
    const eligibleSet = new Set(eligibleTargetIds);
    const excludedUnits = roster
      .filter(unit => !eligibleSet.has(String(unit.id)))
      .map(unit => ({
        unitId: String(unit.id),
        reasonCode: 'TEST_TARGET_NOT_LIVING',
        reason: 'The target is defeated, vacant or on the same side.',
        evidence: FIXTURE_EVIDENCE
      }));
    const isRootActor = String(currentActorId) === actorId;
    const actionSkill = isRootActor ? rootSkill : responseSkill;
    const availableSkillNames = new Set([actionSkill]);
    const powerSlashAvailable = isRootActor
      && enableRootPowerSlash === true
      && eligibleTargetIds.length > 0;
    if (powerSlashAvailable) availableSkillNames.add('Power Slash');
    const excludedSkills = declaredSkillNames
      .filter(skillName => !availableSkillNames.has(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: isRootActor && skillName === 'Power Slash'
          && !enableRootPowerSlash
          ? 'TEST_MECHANICS_WORLD_CANDIDATE_GATE'
          : 'test_fixture_inventory_exclusion',
        reason: isRootActor && skillName === 'Power Slash'
          && !enableRootPowerSlash
          ? 'This synthetic mechanics world withholds the optional root Power Slash candidate.'
          : 'This actor fixture exposes only its selected synthetic attack slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const actions = eligibleTargetIds.map(targetId => {
      const cost = SkillRules.getSkill(actionSkill).cost;
      return {
        actionId: 'r824-joined-root:' + String(currentActorId) + ':' + actionSkill + ':' + targetId,
        actorId: String(currentActorId),
        skill: actionSkill,
        kind: 'atk',
        targetId,
        turnBonus: 1,
        ...(cost > 0 ? {
          tokenTransition: {
            cost,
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
      };
    });
    if (powerSlashAvailable) {
      const cost = SkillRules.getSkill('Power Slash').cost;
      for (const targetId of eligibleTargetIds) {
        actions.push({
          actionId: 'r824-joined-root:' + actorId + ':Power Slash:' + targetId,
          actorId,
          skill: 'Power Slash',
          kind: 'atk',
          targetId,
          turnBonus: 1,
          tokenTransition: {
            cost,
            gain: 0,
            max: actor.tokensMax,
            costPhase: 'after_action',
            gainPhase: 'after_action',
            gainOnlyIfActorAlive: true
          },
          tokenTransitionEvidence: FIXTURE_EVIDENCE
        });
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
        skillNames: [...availableSkillNames],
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
    id: 'mechanics-root-skill-candidate-set',
    rationale: 'A synthetic mechanics alternative changes the controlled root\'s available skill candidates while preserving the complete opponent target roster.',
    evidenceRefs: ['fixture://r824/mechanics-candidate-union'],
    options: [
      {
        id: 'power-slash-available',
        assumption: 'The controlled root receives an additional Power Slash candidate against enemy-paladin-3.',
        evidenceClass: 'simulator_assumption',
        patches: []
      },
      {
        id: 'power-slash-unavailable',
        assumption: 'The alternate mechanics world withholds that optional Power Slash candidate while retaining every Slash target.',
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
  const enableRootPowerSlash = optionId === 'power-slash-available';
  const legalActionsProvider = createLegalActionsProvider({ enableRootPowerSlash });
  const stateWorlds = [];
  for (let stateIndex = 0; stateIndex < 2; stateIndex += 1) {
    const worldState = structuredClone(initialState);
    for (const enemy of worldState.filter(unit => unit.side === 'enemy')) {
      enemy.attackEquipment = stateIndex * 350;
    }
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
assert.deepEqual(result.worldPolicyEvaluations.map(row => row.matrix.candidates.length), [10, 5],
  'each mechanics world must preserve its complete owner skill × target candidate set');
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
    } : null,
    producerDiagnostics: row.producerDiagnostics ?? null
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

const candidateIdentityParts = row => JSON.parse(row.executionKey);
const candidateTargetId = row => candidateIdentityParts(row)[2];
const omittedCandidate = result.ranking.rankedCandidates.find(row => {
  const identity = candidateIdentityParts(row);
  return identity[1] === 'Power Slash' && identity[2] === 'enemy-paladin-3';
});
assert.ok(omittedCandidate,
  'the mechanics candidate union must retain the root-only Power Slash candidate present in one mechanics world');
assert.equal(omittedCandidate.availabilityByWorld.length, 2);
assert.equal(omittedCandidate.availabilityByWorld[0].status, 'available');
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.legalityStatus,
  'conditional_inferred_hypothesis_candidate');
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.candidateOrigin,
  'hypothesis_generated_candidate');
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.candidateDerivedFromHypothesis,
  true);
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.targetDisposition.status, 'eligible');
assert.equal(omittedCandidate.availabilityByWorld[1].status, 'not_available');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.status, 'not_available');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.skillStatus, 'excluded');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.reasonCode,
  'TEST_MECHANICS_WORLD_CANDIDATE_GATE');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.targetDisposition.status, 'eligible',
  'the candidate difference is a root skill gate; the opponent target remains available');
assert.equal(omittedCandidate.worstCaseScore, null,
  'a world-specific candidate cannot receive an all-world maximin score');

const commonCandidate = result.ranking.rankedCandidates.find(row =>
  candidateIdentityParts(row)[1] === 'Slash' && candidateTargetId(row) === 'enemy-paladin-1');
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


// Measure the maintained R824 consumer, not only the lower-level R558
// evaluator. The two existing hypothesis scenarios are the actual mechanics
// dimension: Power Slash is available in one and absent in the other. Each
// run scales actor-state worlds and response policies while retaining the
// exact root preflight, candidate union and terminal-receipt consumer path.
const r824CapacityCrypto = require('node:crypto');

function r824CapacityDigest(value) {
  return r824CapacityCrypto.createHash('sha256').update(String(value)).digest('hex');
}

function r824NearestRank(values, percentile) {
  const sorted = values.slice().sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(percentile * sorted.length) - 1)];
}

assert.equal(hypothesisSet.scenarios.length, 2);
assert.equal(hypothesisSet.coverage.optionCoverageComplete, true);
assert.equal(hypothesisSet.hiddenStateSet.probabilitiesAssigned, false);

function createR824CapacityContextProvider(dimensions) {
  return function r824CapacityRolloutContextProvider({ initialState, scenario, worldIndex }) {
    const original = rolloutContextProvider({ initialState, scenario, worldIndex });
    const template = original.worlds[0];
    const worlds = Array.from({ length: dimensions.actorStateWorldCount }, (_, stateIndex) => {
      const state = structuredClone(initialState);
      for (const enemy of state.filter(unit => unit.side === 'enemy')) {
        enemy.attackEquipment = stateIndex * 350;
      }
      const worldId = 'r824-capacity-mechanics-' + worldIndex + '-state-' + stateIndex;
      const stateScenario = {
        ...template.scenario,
        scenarioId: worldId + '-scenario',
        sourceMatchId: worldId + '-source-match',
        randomSeed: 825000 + worldIndex * 100 + stateIndex,
        initialActorId: actorId,
        initiativeOrder: baseScenario.initiativeOrder.slice(),
        initialStateCluster: 'r824-capacity-synthetic-state-cluster',
        syntheticOnly: true,
        initialState: state
      };
      return {
        ...template,
        worldId,
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r824/capacity/' + worldId,
        evidenceSha256: r824CapacityDigest(worldId + ':synthetic-state-evidence'),
        scenario: stateScenario
      };
    });
    const opponentPolicies = Array.from(
      { length: dimensions.responsePolicyCount },
      (_, policyIndex) => Ensemble.createR376OpponentPolicyDescriptor({
        id: 'r824-capacity-response-policy-' + (policyIndex + 1),
        version: 'r376-r824-capacity-v1',
        seed: 825100 + policyIndex,
        defaultProfile: {
          rotationSlots: [responseSkill],
          targetType: policyIndex % 2 === 0 ? 'st_low' : 'st_high'
        }
      })
    );
    return {
      ...original,
      worlds,
      opponentPolicies,
      beliefProviderIdentity: {
        ...original.beliefProviderIdentity,
        configSha256: r824CapacityDigest(JSON.stringify({
          actorStateWorldCount: dimensions.actorStateWorldCount
        })),
        sourceSha256: r824CapacityDigest('synthetic-r824-capacity-state-source')
      },
      rolloutOptions: {
        ...original.rolloutOptions,
        continuationPolicy: 'material_baseline',
        horizonPlies: dimensions.horizonPlies,
        maxCandidates: 16,
        maxCells: dimensions.actorStateWorldCount * dimensions.responsePolicyCount,
        maxTotalBranches: 10000
      }
    };
  };
}

function summarizeR824CapacityResult(result, dimensions) {
  assert.equal(result.probabilitiesAssigned, false);
  assert.equal(result.liveSubmissionAuthorized, false);
  assert.equal(result.ranking.probabilitiesAssigned, false);
  assert.equal(result.ranking.candidateSetCoverage.complete, true);
  assert.equal(result.ranking.candidateSetCoverage.variesAcrossWorlds, true);
  assert.equal(result.worldPolicyEvaluations.length, hypothesisSet.scenarios.length);

  let expectedCells = 0;
  let completedCells = 0;
  let expectedReceipts = 0;
  let issuedReceipts = 0;
  let completedPlies = 0;
  let rowsWithKnownPlies = 0;
  const mechanicsWorlds = [];

  for (const [worldIndex, mechanicsWorld] of result.worldPolicyEvaluations.entries()) {
    const optionId = hypothesisSet.scenarios[worldIndex].hypothesisTrace[0]?.optionId;
    const candidateCount = optionId === 'power-slash-available' ? 10 : 5;
    const matrix = mechanicsWorld.matrix;
    const cellsForWorld = dimensions.actorStateWorldCount * dimensions.responsePolicyCount;
    const receiptsForWorld = candidateCount * cellsForWorld;
    const receiptCoverage = matrix.continuationReceiptCoverage;

    assert.equal(mechanicsWorld.status, 'complete');
    assert.equal(matrix.candidates.length, candidateCount);
    assert.equal(matrix.gridComplete, true);
    assert.equal(matrix.receiptGridComplete, true);
    assert.equal(matrix.expectedCellCount, cellsForWorld);
    assert.equal(matrix.completedCellCount, cellsForWorld);
    assert.equal(matrix.cells.length, cellsForWorld);
    assert.equal(receiptCoverage.complete, true);
    assert.equal(receiptCoverage.expectedReceiptCount, receiptsForWorld);
    assert.equal(receiptCoverage.issuedReceiptCount, receiptsForWorld);
    assert.equal(receiptCoverage.unavailableReceiptCount, 0);
    assert.equal(receiptCoverage.omittedCellReceiptCount, 0);
    assert.equal(receiptCoverage.notScheduledReceiptCount, 0);
    assert.ok(matrix.candidates.every(candidate =>
      candidate.complete === true && candidate.issuedReceiptCount === cellsForWorld));

    let worldReceipts = 0;
    let worldPlies = 0;
    let worldRowsWithKnownPlies = 0;
    for (const cell of matrix.cells) {
      assert.equal(cell.status, 'complete');
      assert.equal(cell.candidateOutcomes.length, candidateCount);
      for (const outcome of cell.candidateOutcomes) {
        assert.equal(outcome.receiptAvailable, true);
        assert.equal(outcome.continuationReceiptStatus, 'issued');
        assert.equal(Ensemble.isSimulatorCreatedContinuationReceipt(
          outcome.continuationReceipt
        ), true);
        worldReceipts += 1;
        if (Number.isSafeInteger(outcome.completedPlies)) {
          assert.ok(outcome.completedPlies >= 0
            && outcome.completedPlies <= dimensions.horizonPlies);
          worldPlies += outcome.completedPlies;
          worldRowsWithKnownPlies += 1;
        }
      }
    }
    assert.equal(worldReceipts, receiptsForWorld);
    expectedCells += cellsForWorld;
    completedCells += matrix.completedCellCount;
    expectedReceipts += receiptsForWorld;
    issuedReceipts += worldReceipts;
    completedPlies += worldPlies;
    rowsWithKnownPlies += worldRowsWithKnownPlies;
    mechanicsWorlds.push({
      worldIndex,
      candidateCount,
      expectedCells: cellsForWorld,
      completedCells: matrix.completedCellCount,
      expectedReceipts: receiptsForWorld,
      issuedReceipts: worldReceipts,
      completedContinuationPlies: worldPlies,
      candidateRowsWithKnownPlies: worldRowsWithKnownPlies
    });
  }

  assert.equal(completedCells, expectedCells);
  assert.equal(issuedReceipts, expectedReceipts);
  return {
    mechanicsWorldCount: mechanicsWorlds.length,
    expectedCells,
    completedCells,
    expectedReceipts,
    issuedReceipts,
    unavailableReceipts: 0,
    omittedCellReceipts: 0,
    notScheduledReceipts: 0,
    completedContinuationPlies: completedPlies,
    candidateRowsWithKnownPlies: rowsWithKnownPlies,
    mechanicsWorlds
  };
}

function runR824ConsumerCapacityProbe(profile, dimensions, measurementRepetitions = 5) {
  const contextProvider = createR824CapacityContextProvider(dimensions);
  const evaluate = () => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet,
    actorId,
    baselineLegalActions,
    rolloutContextProvider: contextProvider
  });
  const validate = result => summarizeR824CapacityResult(result, dimensions);
  validate(evaluate()); // warmup is deliberately excluded from measurements

  const rssBeforeBytes = process.memoryUsage().rss;
  let peakObservedRssBytes = rssBeforeBytes;
  let peakObservedHeapUsedBytes = process.memoryUsage().heapUsed;
  const latencySamplesMs = [];
  let cpuUserMicros = 0;
  let cpuSystemMicros = 0;
  let measuredSummary = null;

  for (let sampleIndex = 0; sampleIndex < measurementRepetitions; sampleIndex += 1) {
    const memoryBefore = process.memoryUsage();
    const cpuBefore = process.cpuUsage();
    const startedAt = process.hrtime.bigint();
    const result = evaluate();
    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1000000;
    const cpuDelta = process.cpuUsage(cpuBefore);
    const memoryAfter = process.memoryUsage();
    const summary = validate(result);

    if (measuredSummary == null) {
      measuredSummary = summary;
    } else {
      assert.equal(summary.expectedCells, measuredSummary.expectedCells);
      assert.equal(summary.completedCells, measuredSummary.completedCells);
      assert.equal(summary.expectedReceipts, measuredSummary.expectedReceipts);
      assert.equal(summary.issuedReceipts, measuredSummary.issuedReceipts);
    }
    latencySamplesMs.push(elapsedMs);
    cpuUserMicros += cpuDelta.user;
    cpuSystemMicros += cpuDelta.system;
    peakObservedRssBytes = Math.max(peakObservedRssBytes,
      memoryBefore.rss, memoryAfter.rss);
    peakObservedHeapUsedBytes = Math.max(peakObservedHeapUsedBytes,
      memoryBefore.heapUsed, memoryAfter.heapUsed);
  }

  const p50Ms = r824NearestRank(latencySamplesMs, 0.50);
  const p95Ms = r824NearestRank(latencySamplesMs, 0.95);
  const p99Ms = r824NearestRank(latencySamplesMs, 0.99);
  const meanMs = latencySamplesMs.reduce((sum, value) => sum + value, 0)
    / latencySamplesMs.length;
  const cpuTotalMs = (cpuUserMicros + cpuSystemMicros) / 1000;
  const secondsAtP50 = p50Ms / 1000;
  const report = {
    schema: 'veyra.r824.actual_consumer_capacity_probe.v1',
    measurementPath: 'MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies',
    evidenceClass: 'synthetic_simulator_capacity_diagnostic_only',
    environment: {
      node: process.version,
      platform: process.platform,
      architecture: process.arch
    },
    workload: {
      mechanicsWorlds: measuredSummary.mechanicsWorldCount,
      actorStateWorldsPerMechanicsWorld: dimensions.actorStateWorldCount,
      responsePoliciesPerMechanicsWorld: dimensions.responsePolicyCount,
      horizonPlies: dimensions.horizonPlies,
      cellsPerMechanicsWorld: dimensions.actorStateWorldCount
        * dimensions.responsePolicyCount,
      expectedWorldPolicyCells: measuredSummary.expectedCells,
      completedWorldPolicyCells: measuredSummary.completedCells,
      expectedCandidateContinuationReceipts: measuredSummary.expectedReceipts,
      issuedCandidateContinuationReceipts: measuredSummary.issuedReceipts,
      unavailableReceipts: measuredSummary.unavailableReceipts,
      omittedCellReceipts: measuredSummary.omittedCellReceipts,
      notScheduledReceipts: measuredSummary.notScheduledReceipts,
      completedContinuationPlies: measuredSummary.completedContinuationPlies,
      candidateRowsWithKnownPlies: measuredSummary.candidateRowsWithKnownPlies,
      perMechanicsWorld: measuredSummary.mechanicsWorlds
    },
    samples: {
      warmupRepetitions: 1,
      measurementRepetitions,
      percentileMethod: 'nearest-rank',
      percentileNote: 'With five samples, nearest-rank p95 and p99 equal the maximum observed sample.',
      latencyMs: {
        p50: p50Ms,
        p95: p95Ms,
        p99: p99Ms,
        mean: meanMs,
        maximum: Math.max(...latencySamplesMs),
        observations: latencySamplesMs
      },
      cpuMs: {
        user: cpuUserMicros / 1000,
        system: cpuSystemMicros / 1000,
        total: cpuTotalMs,
        perEvaluation: cpuTotalMs / measurementRepetitions
      }
    },
    resources: {
      rssBeforeBytes,
      rssAfterBytes: process.memoryUsage().rss,
      peakObservedRssBytes,
      peakObservedHeapUsedBytes
    },
    throughputAtP50: {
      worldPolicyCellsPerSecond: measuredSummary.completedCells / secondsAtP50,
      candidateReceiptsPerSecond: measuredSummary.issuedReceipts / secondsAtP50,
      completedContinuationPliesPerSecond: measuredSummary.completedContinuationPlies
        / secondsAtP50
    },
    qualification: {
      probabilitiesAssigned: false,
      liveSubmissionAuthorized: false,
      trainingEligible: false,
      productionSloEvidence: false
    }
  };
  process.stdout.write('[R824-ACTUAL-CONSUMER-CAPACITY] '
    + JSON.stringify({ profile, ...report }) + '\n');
}

runR824ConsumerCapacityProbe('representative', {
  actorStateWorldCount: 2,
  responsePolicyCount: 2,
  horizonPlies: 16
});
runR824ConsumerCapacityProbe('stress', {
  actorStateWorldCount: 8,
  responsePolicyCount: 4,
  horizonPlies: 32
});
