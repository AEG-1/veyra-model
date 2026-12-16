'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const ContinuationRows = global.__require('training/wpr/candidate_continuation_training_rows.js');
const ContinuationFeatures = global.__require('src/strategy/candidate_continuation_feature_provider.js');
const SelfPlayRunner = global.__require('training/pipeline/engine_selfplay_runner.js');
const R419Population = global.__require('training/wpr/engine_selfplay_wpr_population.js');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const StrategicPolicy = require('../src/strategy/strategic_policy.js');
const ModelInference = require('../src/strategy/model_inference.js');
const ContinuationModel = global.__require('training/wpr/candidate_continuation_wpr_model.js');
const WprInference = require('../src/strategy/wpr_model_inference.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const EngineSimulatorIdentity = global.__require('src/strategy/engine_simulator_identity.js');

// The browser/shared WPR façade deliberately keeps simulator-receipt validation
// private. Exercise it through the public evaluation entry point: authentic
// receipts pass internal validation and stop at the currently unavailable
// continuation model; malformed or rebound receipts fail before that point.
// The Node-only R824 capability verifier supplies the immutable receipt object
// for assertions without exporting the private WPR validator to browser code.
function validateWprContinuationForTest(input) {
  let evaluationError = null;
  try {
    WprInference.evaluateCandidateContinuation(input);
  } catch (error) {
    evaluationError = error;
  }
  if (!evaluationError
      || evaluationError.code !== 'WPR_RUNTIME_CANDIDATE_CONTINUATION_MODEL_UNAVAILABLE') {
    if (evaluationError) throw evaluationError;
    throw new Error('valid receipt evaluation unexpectedly returned a continuation forecast');
  }
  const receipt = Ensemble.validateSimulatorCreatedContinuationReceipt(input.receipt, {});
  const continuation = receipt.continuation;
  return {
    candidateHandle: input.expectedBindings.candidateHandle,
    featureCutoff: continuation.featureCutoff,
    postDecisionOutcomeIncluded: continuation.postDecisionOutcomeIncluded,
    syntheticOnly: receipt.syntheticOnly === true,
    verifiedRootActionSha256: receipt.rootCandidate.verifiedRootActionSha256,
    continuationPolicyIdentity: receipt.rolloutConfiguration.continuationPolicyIdentity,
    simulatorIdentity: receipt.simulatorIdentity,
    opponentPolicyIdentity: receipt.opponentPolicyIdentity,
    rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
    continuationObservation: continuation.observation,
    terminalOutcomeIdentity: receipt.terminalOutcome,
    terminalOutcome: receipt.terminalOutcome.outcome,
    terminalOutcomeSide: receipt.terminalOutcome.rootActorSide,
    terminalStateSha256: receipt.terminalOutcome.terminalStateSha256
  };
}

assert.equal(typeof ModelInference.brandValidatedCandidateContinuationForecast, 'undefined');
assert.equal(typeof ModelInference.isValidatedCandidateContinuationForecast, 'undefined');
assert.equal(typeof ContinuationModel.brandValidatedCandidateContinuationForecast, 'undefined');
assert.equal(typeof ContinuationModel.isValidatedCandidateContinuationForecast, 'undefined');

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
    attackCore: 10000,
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
    const allyHp = position <= 2 ? 80 + position * 10 : 0;
    const enemyHp = position <= 3 ? 100 + position * 10 + enemyHpOffset : 0;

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
const legalActionProviderIdentity = {
  id: 'r824-test-local-synthetic-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({ id: 'test-local-synthetic-legal-actions', evidence: FIXTURE_EVIDENCE })
};

// R824's maintained runner prepares the scheduled root actor before it
// enumerates the forced-root legal actions. Build the consumer decision point
// from that exact post-preparation state/action set rather than the raw
// scenario roster, whose legality evidence is intentionally stale at this
// boundary.
const rootPreflight = runner.runCounterfactualActionComparison({
  scenarios: [scenarios[0]],
  legalActionsProvider,
  opponentPolicy: actions => actions[0],
  opponentPolicyId: 'r824-test-root-preflight',
  opponentPolicyVersion: 'v1',
  opponentPolicyConfigHash: DIGEST('r824-test-root-preflight'),
  legalActionProviderId: legalActionProviderIdentity.id,
  legalActionProviderConfigHash: legalActionProviderIdentity.configSha256,
  continuationPolicy: 'material_baseline',
  informationMode: 'full_information_diagnostic',
  perspectiveSide: 'ally',
  searchPlies: 2,
  nodeBudget: 1,
  maxPlies: 32,
  maxCandidates: 32,
  maxTotalBranches: 256
});
assert.equal(rootPreflight.decisions.length, 1);
const rootPreflightDecision = rootPreflight.decisions[0];
const rootState = { combatants: rootPreflightDecision.rootDecisionState };
const rootCandidates = rootPreflightDecision.rootLegalActions;
assert.equal(rootCandidates.length, 3);
assert.ok(rootCandidates.every(action => action.skill === rootSkill));
assert.ok(rootCandidates.every(action => action.tokenTransition == null));
const decisionCursor = { turnNo: 1, actionIndex: 0, eventOrder: 0 };
const decisionPointIdentity = StrategicPolicy.buildStrategicMoveDecisionPointIdentity({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  decisionCursor
});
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
const actorObservableContinuationPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r419-r376-controlled-actor-continuation',
  version: 'r376-synthetic-fixture',
  seed: 82412,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
});

const producerDecisionPointIdentity = StrategicPolicy.buildStrategicMoveR824ProducerDecisionPointIdentity({
  plannerDecisionPointIdentity: decisionPointIdentity,
  verifiedRootActions: rootCandidates
});
const resultEnvelope = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
  worlds,
  opponentPolicies: [lowestTargetPolicy, highestTargetPolicy],
  legalActionsProvider,
  verifiedRootLegalActions: rootCandidates,
  verifiedRootCandidateSetSha256: producerDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: producerDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'actor_observable_policy',
  actorObservableContinuationPolicy,
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256
});
const result = resultEnvelope.output;

// A partial schedule can expose two distinct worlds and two distinct policies
// while omitting one of the four Cartesian cells. It remains useful for
// conditional per-candidate diagnostics, but must not promote a partial-grid
// leader to the caller's chosen action.
const incompleteBalancedGridEnvelope = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
  worlds,
  opponentPolicies: [lowestTargetPolicy, highestTargetPolicy],
  legalActionsProvider,
  verifiedRootLegalActions: rootCandidates,
  verifiedRootCandidateSetSha256: producerDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: producerDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'actor_observable_policy',
  actorObservableContinuationPolicy,
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 3,
  maxTotalBranches: 256
});
const incompleteBalancedGrid = incompleteBalancedGridEnvelope.output.evaluation;
assert.equal(incompleteBalancedGrid.coverage.expectedCellCount, 4);
assert.equal(incompleteBalancedGrid.coverage.completedCellCount, 3);
assert.equal(incompleteBalancedGrid.coverage.gridComplete, false);
assert.equal(new Set(incompleteBalancedGrid.worldCells.map(cell => cell.worldId)).size, 2);
assert.equal(new Set(incompleteBalancedGrid.worldCells.map(cell => JSON.stringify(cell.opponentPolicyIdentity))).size, 2);
const incompleteGridDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: incompleteBalancedGridEnvelope
});
assert.equal(incompleteGridDecision.multiWorldPlanner.gridComplete, false);
assert.equal(incompleteGridDecision.multiWorldPlanner.worldPolicyDiversity.recommendationWithheldReasonCode,
  'INCOMPLETE_WORLD_POLICY_GRID');
assert.equal(incompleteGridDecision.multiWorldPlanner.recommendation.status,
  'withheld_incomplete_world_policy_grid');
assert.equal(incompleteGridDecision.multiWorldPlanner.chosenCandidateHandle, null);
assert.equal(incompleteGridDecision.chosenAction, null);
assert.equal(incompleteGridDecision.chosenScore, null);
assert.equal(incompleteGridDecision.rankedActions.length, rootCandidates.length);

assert.equal(result.evaluation.schema,
  'veyra.strategic_move.multi_world_policy_evaluation.r558.v3');
assert.equal(result.evaluation.coverage.gridComplete, true);
assert.equal(result.evaluation.continuationReceiptCoverage.expectedReceiptCount,
  result.evaluation.worldCells.length * rootCandidates.length);
assert.ok(result.evaluation.continuationReceiptCoverage.issuedReceiptCount > 0,
  'the synthetic R173 scenario must issue at least one real same-process continuation capability');
const issuedEntries = [];
for (let cellIndex = 0; cellIndex < result.evaluation.worldCells.length; cellIndex += 1) {
  const cell = result.evaluation.worldCells[cellIndex];
  for (let outcomeIndex = 0; outcomeIndex < cell.candidateOutcomes.length; outcomeIndex += 1) {
    const outcome = cell.candidateOutcomes[outcomeIndex];
    if (outcome.continuationReceiptStatus === 'issued') {
      issuedEntries.push({ cellIndex, outcomeIndex, cell, outcome });
      assert.equal(Ensemble.isSimulatorCreatedContinuationReceipt(outcome.continuationReceipt), true);
      assert.equal(Object.isFrozen(outcome.continuationReceipt), true);
    }
  }
}
assert.equal(issuedEntries.length, result.evaluation.continuationReceiptCoverage.issuedReceiptCount);

// The WPR consumer independently validates the same original R824 capability
// against caller/producer context. It cannot accept a receipt clone, a swapped
// action/world/policy, or a rollout identity taken back out of the receipt.
const wprContinuationEntry = issuedEntries[0];
assert.ok(wprContinuationEntry, 'the R824 fixture must issue at least one continuation receipt');
const wprCandidateIndex = Number(wprContinuationEntry.outcome.candidateHandle.split(':')[1]);
const wprRootAction = rootCandidates[wprCandidateIndex];
const wprReceiptRootAction = wprContinuationEntry.outcome.continuationReceipt.rootCandidate.action;
assert.equal(runner.counterfactualActionExecutionKey(wprReceiptRootAction),
  runner.counterfactualActionExecutionKey(wprRootAction),
  'the executed receipt action must be execution-equivalent to the caller-verified original candidate');
assert.equal(wprContinuationEntry.outcome.continuationReceipt.rootCandidate.actionSha256,
  runner.hashJson(wprReceiptRootAction),
  'R824 must hash the exact stored executed action rather than the caller pre-enumeration object');
const wprWorldProvenance = result.diagnostics.worldProvenance.find(row =>
  row.worldId === wprContinuationEntry.cell.worldId);
assert.ok(wprWorldProvenance, 'WPR expected bindings use the producer diagnostics for the exact source world');
const wprExpectedBindings = {
  candidateHandle: wprContinuationEntry.outcome.candidateHandle,
  rootActionSha256: runner.hashJson(wprReceiptRootAction),
  // Independent digest of the exact caller-supplied verified root candidate.
  // This is deliberately not copied from receipt.rootCandidate.verifiedRootActionSha256.
  verifiedRootActionSha256: runner.hashJson(wprRootAction),
  rootActionExecutionKey: runner.counterfactualActionExecutionKey(wprRootAction),
  rootCandidateSetIdentity: {
    candidateSetSha256: producerDecisionPointIdentity.candidateSetSha256,
    candidateCount: producerDecisionPointIdentity.candidateCount
  },
  rootDecisionPointIdentity: producerDecisionPointIdentity,
  rootDecisionPointSha256: runner.hashJson(producerDecisionPointIdentity),
  sourceWorldIdentity: {
    worldId: wprWorldProvenance.worldId,
    worldStateSha256: wprWorldProvenance.worldStateSha256,
    knownnessSha256: wprWorldProvenance.knownnessSha256,
    evidenceClass: wprWorldProvenance.evidenceClass,
    evidenceRef: wprWorldProvenance.evidenceRef,
    evidenceSha256: wprWorldProvenance.evidenceSha256,
    beliefProviderIdentity: wprWorldProvenance.beliefProviderIdentity,
    scenarioMaterializationIdentity: wprWorldProvenance.scenarioMaterializationIdentity
  },
  opponentPolicyIdentity: wprContinuationEntry.cell.opponentPolicyIdentity,
  simulatorIdentity: wprContinuationEntry.cell.simulatorIdentity,
  rolloutConfiguration: result.diagnostics.rolloutConfiguration,
  rolloutConfigurationSha256: result.diagnostics.rolloutConfigurationSha256,
  utilityEvaluatorIdentity: wprContinuationEntry.cell.utilityEvaluatorIdentity
};
const validatedWprContinuation = validateWprContinuationForTest({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: wprExpectedBindings,
});
assert.equal(validatedWprContinuation.candidateHandle, wprContinuationEntry.outcome.candidateHandle);
assert.equal(validatedWprContinuation.featureCutoff, 'pre_action_exclusive');
assert.equal(validatedWprContinuation.postDecisionOutcomeIncluded, false);
assert.equal(validatedWprContinuation.syntheticOnly, true,
  'synthetic fixture provenance remains explicit and cannot be promoted to source-backed WPR');
assert.equal(validatedWprContinuation.verifiedRootActionSha256, runner.hashJson(wprRootAction),
  'direct WPR validation retains the independently supplied original verified-root-action digest');
assert.deepEqual(validatedWprContinuation.continuationPolicyIdentity, {
  id: actorObservableContinuationPolicy.id,
  version: actorObservableContinuationPolicy.version,
  configSha256: actorObservableContinuationPolicy.configSha256
}, 'R419 continuation rows get their controlled-side policy only from the R824 receipt rollout configuration');
assert.equal(wprExpectedBindings.rolloutConfiguration.continuationPolicy,
  'actor_observable_policy');
const missingPolicyIdentityConfiguration = {
  ...wprExpectedBindings.rolloutConfiguration,
  continuationPolicyIdentity: null
};
const missingPolicyIdentityReceipt = {
  ...wprContinuationEntry.outcome.continuationReceipt,
  rolloutConfiguration: missingPolicyIdentityConfiguration
};
assert.throws(() => validateWprContinuationForTest({
  receipt: missingPolicyIdentityReceipt,
  expectedBindings: {
    ...wprExpectedBindings,
    rolloutConfiguration: missingPolicyIdentityConfiguration,
    rolloutConfigurationSha256: runner.hashJson(missingPolicyIdentityConfiguration)
  }
}), error => error.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
'WPR rejects a cloned R824 receipt whose continuation policy identity was altered, even when its replacement rollout digest is self-consistent');

const unsupportedContinuationModeConfiguration = {
  ...wprExpectedBindings.rolloutConfiguration,
  continuationPolicy: 'material_baseline',
  continuationPolicyIdentity: null
};
const unsupportedContinuationModeReceipt = {
  ...wprContinuationEntry.outcome.continuationReceipt,
  rolloutConfiguration: unsupportedContinuationModeConfiguration
};
assert.throws(() => validateWprContinuationForTest({
  receipt: unsupportedContinuationModeReceipt,
  expectedBindings: {
    ...wprExpectedBindings,
    rolloutConfiguration: unsupportedContinuationModeConfiguration,
    rolloutConfigurationSha256: runner.hashJson(unsupportedContinuationModeConfiguration)
  }
}), error => error.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
'WPR rejects a cloned R824 receipt whose continuation mode was altered, even when its replacement rollout digest is self-consistent');

// Even a valid, versioned alternate identity cannot be substituted by the
// caller while retaining the genuine same-process R824 receipt capability.
const substitutedContinuationPolicyIdentity = {
  ...actorObservableContinuationPolicy,
  id: actorObservableContinuationPolicy.id + ':substituted'
};
const substitutedContinuationPolicyConfiguration = {
  ...wprExpectedBindings.rolloutConfiguration,
  continuationPolicyIdentity: substitutedContinuationPolicyIdentity
};
assert.throws(() => validateWprContinuationForTest({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: {
    ...wprExpectedBindings,
    rolloutConfiguration: substitutedContinuationPolicyConfiguration,
    rolloutConfigurationSha256: runner.hashJson(substitutedContinuationPolicyConfiguration)
  }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID',
'R419 rejects a genuine receipt rebound to a caller-supplied controlled-actor continuation policy by recomputing the rollout digest');


// The training-row boundary must unwrap and validate the continuation
// population's nested R419 v2 base contract, and it must prove that the
// function used to create a row is the exact maintained v5 feature provider.
const candidatePopulationBaseContract = {
  schema: 'veyra.wpr.population_domain.r419.v2',
  populationId: 'engine_vs_engine',
  matchMode: '5v5',
  sourceKind: 'engine_simulator',
  labelSource: 'engine_terminal_outcome',
  seedProtocol: 'deterministic_no_luck',
  policyId: validatedWprContinuation.continuationPolicyIdentity.id,
  policyVersion: validatedWprContinuation.continuationPolicyIdentity.version,
  policyConfigSha256: validatedWprContinuation.continuationPolicyIdentity.configSha256,
  simulatorVersion: validatedWprContinuation.simulatorIdentity.version,
  simulatorIdentity: validatedWprContinuation.simulatorIdentity,
  simulatorIdentitySha256: runner.hashJson(validatedWprContinuation.simulatorIdentity),
  opponentPolicyId: validatedWprContinuation.opponentPolicyIdentity.id,
  opponentPolicyVersion: validatedWprContinuation.opponentPolicyIdentity.version,
  opponentPolicyConfigSha256: validatedWprContinuation.opponentPolicyIdentity.configSha256,
  teammatePolicyId: null,
  teammatePolicyVersion: null,
  teammatePolicyConfigSha256: null,
  controllerCounts: {
    ally: { engine: 5, gameAi: 0, player: 0 },
    enemy: { engine: 5, gameAi: 0, player: 0 }
  },
  startingAliveCounts: { ally: 5, enemy: 5 }
};
const normalizedCandidatePopulationBase = WprInference.validatePopulationContract(
  candidatePopulationBaseContract
);
const registeredContinuationFeatureProvider =
  SelfPlayRunner.resolveRegisteredCandidateContinuationFeatureProvider();
const continuationFeatureProviderPath = path.join(
  __dirname, '..', 'src', 'strategy', 'candidate_continuation_feature_provider.js'
);
const continuationFeatureProviderSourceSha256 = crypto.createHash('sha256')
  .update(fs.readFileSync(continuationFeatureProviderPath)).digest('hex');
assert.equal(registeredContinuationFeatureProvider.sourceSha256,
  continuationFeatureProviderSourceSha256,
  'the registered continuation-provider source digest must match the exact maintained module bytes');
assert.equal(registeredContinuationFeatureProvider.provider,
  ContinuationFeatures.buildCandidateContinuationFeatures);
const continuationFeatureBundle = ContinuationFeatures.createCandidateContinuationFeatureProvider({
  sourceSha256: registeredContinuationFeatureProvider.sourceSha256
});
const candidateContinuationPopulationContract =
  R419Population.validateCandidateContinuationPopulationContract({
    schema: R419Population.CANDIDATE_CONTINUATION_POPULATION_SCHEMA,
    target: R419Population.CANDIDATE_CONTINUATION_TARGET,
    labelSource: 'r824_same_process_simulator_terminal_state_outcome',
    drawTreatment: 'excluded_from_binary_fit_and_binary_metrics',
    receiptSchema: 'veyra.strategic_move.candidate_continuation_receipt.r824.v3',
    basePopulationContract: normalizedCandidatePopulationBase.contract,
    basePopulationContractSha256: normalizedCandidatePopulationBase.sha256,
    featureProviderIdentity: continuationFeatureBundle.identity,
    featureProviderIdentitySha256: continuationFeatureBundle.identitySha256,
    featureNames: continuationFeatureBundle.featureNames,
    utilityEvaluatorIdentity: wprContinuationEntry.cell.utilityEvaluatorIdentity,
    rolloutConfigurationSha256: validatedWprContinuation.rolloutConfigurationSha256,
    branchGrouping: 'source_match_cluster_shared_across_candidate_branches_and_roots',
    rootActionSemantics: 'exogenous_verified_candidate_not_policy_selected',
    targetPolicySemantics: 'controlled_actor_continuation_policy_after_root_action',
    policyIdentitySource: 'r824_rollout_configuration.continuationPolicyIdentity',
    minimumIndependentMatchClusters: 5
  });
const continuationTrainingContractInput = {
  populationContract: candidateContinuationPopulationContract.contract,
  featureProvider: continuationFeatureBundle.featureProvider,
  featureProviderIdentity: continuationFeatureBundle.identity,
  featureProviderIdentitySha256: continuationFeatureBundle.identitySha256,
  featureNames: continuationFeatureBundle.featureNames
};
const validatedTrainingContract = ContinuationRows.validateCandidateContinuationTrainingContract(
  continuationTrainingContractInput
);
assert.equal(validatedTrainingContract.basePopulation.sha256,
  normalizedCandidatePopulationBase.sha256,
  'continuation row intake validates the nested, normalized R419 v2 base population');
assert.equal(validatedTrainingContract.featureProviderIdentitySha256,
  continuationFeatureBundle.identitySha256);
assert.deepEqual(validatedTrainingContract.featureNames, ContinuationFeatures.FEATURE_NAMES);
assert.equal(validatedTrainingContract.rootActionSemantics,
  'exogenous_verified_candidate_not_policy_selected');
assert.equal(validatedTrainingContract.targetPolicySemantics,
  'controlled_actor_continuation_policy_after_root_action');

const substitutedFeatureProvider = (observation, context) =>
  continuationFeatureBundle.featureProvider(observation, context);
assert.throws(() => ContinuationRows.validateCandidateContinuationTrainingContract({
  ...continuationTrainingContractInput,
  featureProvider: substitutedFeatureProvider
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH',
'wrapping the canonical provider in another function cannot inherit its registered identity');

const staleFeatureIdentity = {
  ...continuationFeatureBundle.identity,
  version: '4.0.0'
};
assert.throws(() => ContinuationRows.validateCandidateContinuationTrainingContract({
  ...continuationTrainingContractInput,
  featureProviderIdentity: staleFeatureIdentity,
  featureProviderIdentitySha256: runner.hashJson(staleFeatureIdentity)
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH',
'a stale feature-provider version cannot claim the v5 population contract');

const forgedProviderIdentity = {
  ...continuationFeatureBundle.identity,
  sourceSha256: DIGEST('f')
};
assert.throws(() => ContinuationRows.validateCandidateContinuationTrainingContract({
  ...continuationTrainingContractInput,
  populationContract: {
    ...candidateContinuationPopulationContract.contract,
    featureProviderIdentity: forgedProviderIdentity,
    featureProviderIdentitySha256: runner.hashJson(forgedProviderIdentity)
  },
  featureProviderIdentity: forgedProviderIdentity,
  featureProviderIdentitySha256: runner.hashJson(forgedProviderIdentity)
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH',
'a caller cannot substitute an arbitrary source digest for the registered continuation provider');

assert.throws(() => ContinuationRows.validateCandidateContinuationTrainingContract({
  ...continuationTrainingContractInput,
  featureNames: continuationFeatureBundle.featureNames.slice(1)
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH',
'truncated feature names cannot be paired with the full registered provider');

assert.throws(() => ContinuationRows.validateCandidateContinuationTrainingContract({
  ...continuationTrainingContractInput,
  populationContract: {
    ...candidateContinuationPopulationContract.contract,
    basePopulationContractSha256: DIGEST('f')
  }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH',
'a continuation contract cannot detach from the exact normalized base population digest');

const substitutedUtilityIdentity = {
  ...candidateContinuationPopulationContract.contract.utilityEvaluatorIdentity,
  configSha256: DIGEST('f')
};
assert.throws(() => ContinuationRows.createCandidateContinuationTrainingRow({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: wprExpectedBindings,
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt,
  ...continuationTrainingContractInput,
  populationContract: {
    ...candidateContinuationPopulationContract.contract,
    utilityEvaluatorIdentity: substitutedUtilityIdentity
  }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH',
'a continuation population cannot substitute an unbound utility evaluator beside the authentic R824 receipt');

assert.throws(() => ContinuationRows.createCandidateContinuationTrainingRow({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: wprExpectedBindings,
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt,
  ...continuationTrainingContractInput,
  populationContract: {
    ...candidateContinuationPopulationContract.contract,
    rolloutConfigurationSha256: DIGEST('f')
  }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH',
'a continuation population cannot substitute a rollout configuration beside the authentic R824 receipt');

const substitutedCallerAction = {
  ...wprRootAction,
  actionId: String(wprRootAction.actionId) + ':substituted',
  legalityEvidence: { schema: 'test.legality.v1', sourceRef: 'tampered://same-execution-key' },
  tokenTransitionEvidence: { before: 100, after: 0 }
};
assert.equal(runner.counterfactualActionExecutionKey(substitutedCallerAction),
  runner.counterfactualActionExecutionKey(wprRootAction),
  'the tampered caller candidate retains the reduced execution key');
assert.throws(() => validateWprContinuationForTest({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: {
    ...wprExpectedBindings,
    verifiedRootActionSha256: runner.hashJson(substitutedCallerAction)
  }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_VERIFIED_ROOT_ACTION_MISMATCH',
'WPR receipt validation independently rejects a caller digest for a same-execution-key metadata substitution');
const relabelledBase = WprInference.validatePopulationContract({
  ...normalizedCandidatePopulationBase.contract,
  policyId: 'r419-caller-forged-continuation-policy',
  policyVersion: 'forged-v99',
  policyConfigSha256: DIGEST('e')
});
const relabelledPopulation = R419Population.validateCandidateContinuationPopulationContract({
  ...candidateContinuationPopulationContract.contract,
  basePopulationContract: relabelledBase.contract,
  basePopulationContractSha256: relabelledBase.sha256
});
assert.throws(() => ContinuationRows.createCandidateContinuationTrainingRow({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: wprExpectedBindings,
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt,
  ...continuationTrainingContractInput,
  populationContract: relabelledPopulation.contract
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH',
'a caller cannot relabel an authentic R824 continuation receipt by rewriting its otherwise valid R419 base population policy');

assert.throws(() => ContinuationRows.createCandidateContinuationTrainingRow({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: wprExpectedBindings,
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt,
  ...continuationTrainingContractInput
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED',
'an authentic v3 simulator capability with synthetic provenance still cannot cross the row-admission boundary');
assert.equal(runner.hashJson(validatedWprContinuation.continuationObservation),
  runner.hashJson(wprContinuationEntry.outcome.continuationReceipt.continuation.observation),
  'the validated immutable null-prototype snapshot preserves the exact receipt observation content');

assert.equal(runner.hashJson(validatedWprContinuation.terminalOutcomeIdentity),
  runner.hashJson(wprContinuationEntry.outcome.continuationReceipt.terminalOutcome),
  'the immutable WPR snapshot preserves the exact authenticated R824 terminal outcome fields');
assert.equal(validatedWprContinuation.terminalOutcome,
  validatedWprContinuation.terminalOutcomeIdentity.outcome);
assert.equal(validatedWprContinuation.terminalOutcomeSide,
  validatedWprContinuation.terminalOutcomeIdentity.rootActorSide);
assert.equal(validatedWprContinuation.terminalStateSha256,
  validatedWprContinuation.terminalOutcomeIdentity.terminalStateSha256);
assert.equal(Object.isFrozen(wprContinuationEntry.outcome.continuationReceipt.terminalOutcome), true,
  'the full v2 terminal outcome identity is immutable inside the producer receipt');
const malformedTerminalOutcomeReceipt = structuredClone(wprContinuationEntry.outcome.continuationReceipt);
malformedTerminalOutcomeReceipt.terminalOutcome.outcome = 'opponent_side_win';
assert.throws(() => validateWprContinuationForTest({
  receipt: malformedTerminalOutcomeReceipt,
  expectedBindings: wprExpectedBindings
}), error => error.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
'WPR independently rejects an outcome class inconsistent with the receipt-bound root side/winner tuple');

assert.equal(typeof R419Population.createCandidateContinuationTrainingRows, 'function');
assert.equal(typeof R419Population.prepareCandidateContinuationWprTrainingCohort, 'function');
// This R558 fixture is intentionally a synthetic simulator-assumption world:
// it has no materialized match ID and must be rejected before source-match
// admission, receipt validation, or feature construction.
const intakeSplitManifestCore = {
  schema: R419Population.CANDIDATE_CONTINUATION_SPLIT_MANIFEST_SCHEMA,
  target: R419Population.CANDIDATE_CONTINUATION_TARGET,
  populationContractSha256: candidateContinuationPopulationContract.sha256,
  splitPolicyIdentity: {
    id: 'r419-development-intake-contract-test',
    version: 'v1',
    configSha256: DIGEST('9')
  },
  trainingClusters: [DIGEST('1')],
  modelSelectionClusters: [DIGEST('2')],
  calibrationClusters: [DIGEST('3')],
  finalTestClusters: [DIGEST('4')]
};
const intakeSplitManifest = {
  ...intakeSplitManifestCore,
  sha256: R419Population.candidateContinuationSplitManifestSha256(intakeSplitManifestCore)
};
let intakeReceiptValidatorCalls = 0;
let intakeFeatureProviderCalls = 0;
assert.throws(() => R419Population.createCandidateContinuationTrainingRows({
  developmentReceiptEntries: [{
    receipt: wprContinuationEntry.outcome.continuationReceipt,
    expectedBindings: wprExpectedBindings
  }],
  receiptValidator(receipt, expectedBindings) {
    intakeReceiptValidatorCalls += 1;
    return Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, expectedBindings);
  },
  splitManifest: intakeSplitManifest,
  ...continuationTrainingContractInput,
  featureProvider(observation, context) {
    intakeFeatureProviderCalls += 1;
    return continuationTrainingContractInput.featureProvider(observation, context);
  }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED',
'R419 development receipt intake rejects a synthetic R824 fixture world before row creation');
assert.equal(intakeReceiptValidatorCalls, 0,
  'synthetic fixture rejection happens before invoking the canonical R824 receipt validator');
assert.equal(intakeFeatureProviderCalls, 0,
  'synthetic fixture rejection happens before constructing continuation features');
assert.throws(() => ContinuationRows.createCandidateContinuationTrainingRow({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: wprExpectedBindings,
  receiptValidator: receipt => receipt
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_RECEIPT_VALIDATOR_IDENTITY_INVALID',
'a caller-supplied pass-through validator cannot mint an authentic continuation row');
assert.throws(() => validateWprContinuationForTest({
  receipt: { ...wprContinuationEntry.outcome.continuationReceipt },
  expectedBindings: wprExpectedBindings
}), error => error.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
'WPR rejects a shallow copy that lacks the producer module-private capability');
assert.throws(() => validateWprContinuationForTest({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: { ...wprExpectedBindings,
    rootActionSha256: runner.hashJson({ ...wprRootAction, actionId: 'swapped-root-action' }) }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID',
'WPR rejects a caller-supplied root action digest that differs from the original candidate');
assert.throws(() => validateWprContinuationForTest({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: { ...wprExpectedBindings,
    sourceWorldIdentity: { ...wprExpectedBindings.sourceWorldIdentity,
      evidenceRef: 'fixture://substituted-world-evidence' } }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID',
'WPR rejects a receipt rebound to another source-world evidence reference');
assert.throws(() => validateWprContinuationForTest({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: { ...wprExpectedBindings,
    opponentPolicyIdentity: { ...wprExpectedBindings.opponentPolicyIdentity,
      id: 'substituted-opponent-policy' } }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID',
'WPR rejects a receipt rebound to another opponent-policy identity');
const substitutedRolloutConfiguration = {
  ...wprExpectedBindings.rolloutConfiguration,
  horizonPlies: wprExpectedBindings.rolloutConfiguration.horizonPlies - 1
};
assert.throws(() => validateWprContinuationForTest({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: { ...wprExpectedBindings,
    rolloutConfiguration: substitutedRolloutConfiguration,
    rolloutConfigurationSha256: runner.hashJson(substitutedRolloutConfiguration) }
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_BINDING_INVALID',
'WPR rejects a receipt rebound to another independently hashed rollout configuration');
assert.throws(() => WprInference.evaluateCandidateContinuation({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: wprExpectedBindings
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_MODEL_UNAVAILABLE',
'a valid same-process receipt is not enough to score until a continuation-target R419 model and calibration exist');

const consumerDecisionWithoutContinuationWpr = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: resultEnvelope
});
let continuationWprEvaluatorCalls = 0;
const candidateContinuationWprEvaluator = ({ receipt, expectedBindings }) => {
  continuationWprEvaluatorCalls += 1;
  return WprInference.evaluateCandidateContinuation({
    receipt,
    expectedBindings
  });
};
const consumerDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: resultEnvelope,
  candidateContinuationWprEvaluator
});
assert.equal(continuationWprEvaluatorCalls, 0,
  'the maintained planner must not invoke a caller-injected continuation evaluator');
assert.equal(consumerDecision.multiWorldPlanner.candidateContinuationWpr.status, 'untrusted_evaluator_not_invoked');
assert.equal(consumerDecision.multiWorldPlanner.candidateContinuationWpr.evaluatorSupplied, true);
assert.equal(consumerDecision.multiWorldPlanner.candidateContinuationWpr.evaluatorInvoked, false);
assert.equal(consumerDecision.multiWorldPlanner.candidateContinuationWpr.evaluatedReceiptCount, 0);
assert.equal(consumerDecision.multiWorldPlanner.candidateContinuationWpr.untrustedEvaluatorCallbackCount,
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount);
assert.equal(consumerDecision.multiWorldPlanner.candidateContinuationWpr.modelUnavailableCount, 0);
// A legal candidate with unknown outcome mechanics remains in the complete
// decision set, but it cannot cross the simulation/evaluator boundary or allow
// a recommendation from a partial world-policy matrix.
const conditionalRiderOutcomeEvidence = {
  status: 'unresolved',
  reasonCode: 'spellbreaker_cut_outcome_unresolved',
  unresolvedInputs: ['eventTimeSpellbreakerCutBonusAppliedOutcome'],
  evidence: 'synthetic contract fixture: buff-removal outcome is unavailable',
  hypotheses: {
    schema: 'veyra.r445.conditional_attack_outcome_hypotheses.v1',
    hypothesisId: 'spellbreaker_cut_buff_removal',
    status: 'bounded_symbolic_not_scored',
    probabilitiesAssigned: false,
    options: [
      { id: 'bonus_not_applied', bonusApplied: false, evidenceClass: 'simulator_assumption' },
      { id: 'bonus_applied', bonusApplied: true, bonusWhenBuffRemoved: 0.5, evidenceClass: 'simulator_assumption' }
    ],
    unresolvedInputs: ['eventTimeSpellbreakerCutBonusAppliedOutcome']
  }
};
const unresolvedRootCandidate = {
  ...rootCandidates[1],
  skill: { ...rootCandidates[1].skill, name: 'Spellbreaker Cut' },
  outcomeStatus: 'unresolved',
  outcomeReasonCode: conditionalRiderOutcomeEvidence.reasonCode,
  outcomeUnresolvedInputs: conditionalRiderOutcomeEvidence.unresolvedInputs.slice(),
  outcomeEvidence: conditionalRiderOutcomeEvidence.evidence,
  legalityEvidence: {
    ...(rootCandidates[1].legalityEvidence || {}),
    outcome: conditionalRiderOutcomeEvidence
  }
};
const expectedUnresolvedHypothesis = {
  classification: 'hypothesis_only',
  schema: 'veyra.r445.conditional_attack_outcome_hypotheses.v1',
  hypothesisId: 'spellbreaker_cut_buff_removal',
  hypothesisStatus: 'bounded_symbolic_not_scored',
  probabilitiesAssigned: false,
  rankingInfluence: 'none',
  unresolvedInputs: ['eventTimeSpellbreakerCutBonusAppliedOutcome'],
  options: [
    { id: 'bonus_not_applied', bonusApplied: false, evidenceClass: 'simulator_assumption' },
    { id: 'bonus_applied', bonusApplied: true, bonusWhenBuffRemoved: 0.5, evidenceClass: 'simulator_assumption' }
  ]
};
let unresolvedRootContextActions = null;
const singleWorldUnresolvedDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: [rootCandidates[0], unresolvedRootCandidate],
  luckSamples: 0,
  valueContextProvider: (_roster, metadata) => {
    if (metadata.stage === 'root_before_action') {
      unresolvedRootContextActions = metadata.legalActions.map(action => action.actionId);
    }
    return null;
  }
});
assert.deepEqual(unresolvedRootContextActions, [rootCandidates[0].actionId],
  'root context receives only the outcome-resolvable subset, while the full candidate set remains in the result');
assert.equal(singleWorldUnresolvedDecision.rankedActions.length, 2);
assert.equal(singleWorldUnresolvedDecision.rankedActions.some(row => row.decisionScore != null
  && row._sourceCandidateIndex === 1), false);
assert.equal(singleWorldUnresolvedDecision.rankedActions.find(row =>
  row._sourceCandidateIndex === 1).deterministic.status, 'outcome_unresolved');
assert.deepEqual(singleWorldUnresolvedDecision.rankedActions.find(row =>
  row._sourceCandidateIndex === 1).outcomeHypothesis, expectedUnresolvedHypothesis,
  'conditional rider alternatives survive as explicitly hypothesis-only diagnostics without probabilities or ranking influence');
assert.equal(singleWorldUnresolvedDecision.selectionStatus, 'abstain_unresolved_action_outcomes');
assert.deepEqual(singleWorldUnresolvedDecision.selectionBlockers, [{
  skillName: 'Spellbreaker Cut',
  reasonCode: 'spellbreaker_cut_outcome_unresolved',
  unresolvedInputs: ['eventTimeSpellbreakerCutBonusAppliedOutcome']
}]);
assert.equal(singleWorldUnresolvedDecision.chosenAction, null);
assert.equal(singleWorldUnresolvedDecision.chosenScore, null);

let withheldContinuationEvaluatorCalls = 0;
const multiWorldUnresolvedDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: [rootCandidates[0], unresolvedRootCandidate],
  luckSamples: 0,
  multiWorldEvaluation: { evaluation: { deliberately: 'unusable because one root outcome is unresolved' }, diagnostics: {} },
  candidateContinuationWprEvaluator: () => {
    withheldContinuationEvaluatorCalls += 1;
    throw new Error('unresolved root candidates must block the matrix and evaluator before invocation');
  }
});
assert.equal(withheldContinuationEvaluatorCalls, 0);
assert.equal(multiWorldUnresolvedDecision.rankedActions.length, 2);
assert.equal(multiWorldUnresolvedDecision.rankedActions.every(row => row.decisionScore === null), true);
assert.equal(multiWorldUnresolvedDecision.selectionStatus, 'abstain_unresolved_action_outcomes');
assert.equal(multiWorldUnresolvedDecision.chosenAction, null);
assert.equal(multiWorldUnresolvedDecision.chosenScore, null);
assert.equal(multiWorldUnresolvedDecision.multiWorldPlanner, null);
assert.deepEqual(multiWorldUnresolvedDecision.rankedActions.find(row =>
  row._sourceCandidateIndex === 1).outcomeHypothesis, expectedUnresolvedHypothesis,
  'multi-world abstention retains the same hypothesis-only conditional rider trace');
assert.equal(multiWorldUnresolvedDecision.stateWpr.probability, null);

const unresolvedHealEvidence = {
  status: 'unresolved',
  reasonCode: 'heal_multiplier_incomplete',
  unresolvedInputs: ['eventTimeHealMultiplier'],
  evidence: 'synthetic contract fixture: event-time Heal multiplier is unavailable'
};
const unresolvedHealCandidate = {
  ...rootCandidates[1],
  skill: { ...rootCandidates[1].skill, name: 'Heal' },
  outcomeStatus: 'unresolved',
  outcomeReasonCode: unresolvedHealEvidence.reasonCode,
  outcomeUnresolvedInputs: unresolvedHealEvidence.unresolvedInputs.slice(),
  outcomeEvidence: unresolvedHealEvidence.evidence,
  legalityEvidence: {
    ...(rootCandidates[1].legalityEvidence || {}),
    outcome: unresolvedHealEvidence
  }
};
const healUnresolvedDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: [rootCandidates[0], unresolvedHealCandidate],
  luckSamples: 0
});
assert.equal(healUnresolvedDecision.selectionStatus, 'abstain_unresolved_action_outcomes');
assert.equal(healUnresolvedDecision.rankedActions.find(row =>
  row._sourceCandidateIndex === 1).outcomeHypothesis, null,
'ordinary unresolved outcomes remain valid when they carry no conditional hypothesis payload');

let malformedHypothesisContextCalls = 0;
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: [
    {
      ...unresolvedRootCandidate,
      legalityEvidence: {
        outcome: {
          ...conditionalRiderOutcomeEvidence,
          hypotheses: {
            ...conditionalRiderOutcomeEvidence.hypotheses,
            options: conditionalRiderOutcomeEvidence.hypotheses.options.map((option, index) =>
              index === 0 ? { ...option, probabilityWeight: 0.5 } : option)
          }
        }
      }
    },
    rootCandidates[0]
  ],
  luckSamples: 0,
  valueContextProvider: () => {
    malformedHypothesisContextCalls += 1;
    return null;
  }
}), /must not assign probabilities or weights/);
assert.equal(malformedHypothesisContextCalls, 0,
  'probability-bearing hypothesis diagnostics are rejected before any provider callback');
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: [{
    ...unresolvedRootCandidate,
    legalityEvidence: {
      outcome: {
        ...conditionalRiderOutcomeEvidence,
        hypotheses: { ...conditionalRiderOutcomeEvidence.hypotheses, probability: 0.5 }
      }
    }
  }],
  luckSamples: 0
}), /bounded, probability-free two-option contract/,
'top-level hypothesis payloads cannot assign probabilities either');

let malformedOutcomeContextCalls = 0;
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: [
    { ...rootCandidates[0], outcomeStatus: 'partially_resolved' },
    rootCandidates[1]
  ],
  luckSamples: 0,
  valueContextProvider: () => {
    malformedOutcomeContextCalls += 1;
    return null;
  }
}), /action outcomeStatus requires a complete unresolved-outcome reason/);
assert.equal(malformedOutcomeContextCalls, 0,
  'unsupported outcome statuses are rejected before any evaluator/provider callback');

//
const issuedReceiptCountByCandidate = new Map(
  rootCandidates.map((_, index) => [`candidate:${index}`, 0])
);
for (const cell of result.evaluation.worldCells) {
  for (const outcome of cell.candidateOutcomes) {
    if (outcome.continuationReceiptStatus === 'issued') {
      issuedReceiptCountByCandidate.set(
        outcome.candidateHandle,
        issuedReceiptCountByCandidate.get(outcome.candidateHandle) + 1
      );
    }
  }
}
for (const row of consumerDecision.rankedActions) {
  const candidateHandle = row.multiWorld.candidateHandle;
  const expectedIssuedCount = issuedReceiptCountByCandidate.get(candidateHandle);
  assert.notEqual(expectedIssuedCount, undefined);
  if (expectedIssuedCount > 0) {
    assert.equal(row.multiWorld.candidateContinuationWpr.status, 'untrusted_evaluator_not_invoked');
    assert.equal(row.multiWorld.candidateContinuationWpr.evaluatedReceiptCount, 0);
    assert.equal(row.multiWorld.candidateContinuationWpr.untrustedEvaluatorCallbackCount, expectedIssuedCount);
    assert.equal(row.multiWorld.candidateContinuationWpr.receiptUnavailableCount,
      result.evaluation.worldCells.length - expectedIssuedCount);
    assert.ok(row.multiWorld.candidateContinuationWpr.dispositions.every(disposition =>
      disposition.status === 'untrusted_evaluator_not_invoked'
        || disposition.status === 'receipt_unavailable'));
  } else {
    assert.equal(row.multiWorld.candidateContinuationWpr.status, 'no_authentic_receipts_available');
    assert.equal(row.multiWorld.candidateContinuationWpr.evaluatedReceiptCount, 0);
    assert.equal(row.multiWorld.candidateContinuationWpr.untrustedEvaluatorCallbackCount, 0);
    assert.equal(row.multiWorld.candidateContinuationWpr.receiptUnavailableCount,
      result.evaluation.worldCells.length);
  }
}
assert.equal(
  consumerDecision.rankedActions.reduce((sum, row) =>
    sum + row.multiWorld.candidateContinuationWpr.untrustedEvaluatorCallbackCount, 0),
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount
);

// A caller-injected object is not an authenticated R419 prediction. In
// particular, a fabricated high probability and plausible-looking calibration
// metadata must not be surfaced as an available forecast or affect ranking.
// No authentic #823 source-backed R824 world is currently available in CI, so
// do not relabel a synthetic receipt as source-backed. Instead, make the
// attacker return a forecast that explicitly claims source-backed provenance
// and copies every relevant identity from a genuine simulator-issued receipt.
// The consumer must ignore the callback before it can inspect that claim.
const issuedReceiptForForecastAttack = wprContinuationEntry.outcome.continuationReceipt;
const fabricatedContinuationForecast = Object.freeze({
  schema: 'veyra.wpr.candidate_continuation_forecast.r419.v999',
  evaluatorId: 'caller-injected-source-backed-forgery',
  probability: 0.999,
  rawProbability: 0.999,
  calibrationKind: 'cluster_cross_fitted_platt',
  modelSha256: DIGEST('f'),
  calibrationSha256: DIGEST('e'),
  syntheticOnly: false,
  liveSubmissionAuthorized: false,
  decisionInfluenceAuthorized: false,
  qualification: 'development_calibration_only_not_qualified',
  candidateHandle: issuedReceiptForForecastAttack.rootCandidate.candidateHandle,
  rootActionSha256: issuedReceiptForForecastAttack.rootCandidate.actionSha256,
  verifiedRootActionSha256: issuedReceiptForForecastAttack.rootCandidate.verifiedRootActionSha256,
  rootDecisionPointIdentity: issuedReceiptForForecastAttack.rootDecisionPointIdentity,
  sourceWorldIdentity: issuedReceiptForForecastAttack.sourceWorldIdentity,
  continuationPolicyIdentity:
    issuedReceiptForForecastAttack.rolloutConfiguration.continuationPolicyIdentity,
  continuationDecisionPointIdentity:
    issuedReceiptForForecastAttack.continuation.decisionPointIdentity,
  continuationCursor: issuedReceiptForForecastAttack.continuation.cursor,
  continuationObservationSha256:
    issuedReceiptForForecastAttack.continuation.observationSha256
});
let fabricatedEvaluatorCalls = 0;
const unvalidatedEvaluatorDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: resultEnvelope,
  candidateContinuationWprEvaluator: () => {
    fabricatedEvaluatorCalls += 1;
    return fabricatedContinuationForecast;
  }
});
assert.equal(fabricatedEvaluatorCalls, 0,
  'caller-authored forecast payloads are never observed because the injected callback is not invoked');
let untrustedCandidateCount = 0;
for (const row of unvalidatedEvaluatorDecision.rankedActions) {
  const expectedIssuedCount = issuedReceiptCountByCandidate.get(row.multiWorld.candidateHandle);
  assert.notEqual(expectedIssuedCount, undefined);
  const candidateWpr = row.multiWorld.candidateContinuationWpr;
  assert.equal(candidateWpr.decisionInfluenceAuthorized, false);
  assert.equal(candidateWpr.availableForecastCount, 0);
  assert.equal(candidateWpr.calibratedDiagnosticCount, 0);
  if (expectedIssuedCount > 0) {
    untrustedCandidateCount += 1;
    assert.equal(candidateWpr.status, 'untrusted_evaluator_not_invoked');
    assert.equal(candidateWpr.evaluatedReceiptCount, 0);
    assert.equal(candidateWpr.untrustedEvaluatorCallbackCount, expectedIssuedCount);
    assert.equal(candidateWpr.dispositions.length, result.evaluation.worldCells.length,
      'every world-policy cell has one explicit evaluator-or-receipt-unavailable disposition');
    assert.equal(candidateWpr.receiptUnavailableCount,
      result.evaluation.worldCells.length - expectedIssuedCount);
    assert.ok(candidateWpr.dispositions.every(disposition => {
      const exactKeys = Object.keys(disposition).sort().join('|');
      return exactKeys === 'candidateHandle|opponentPolicyIdentity|reasonCode|status|worldId'
        && (disposition.status === 'untrusted_evaluator_not_invoked'
          || disposition.status === 'receipt_unavailable')
        && typeof disposition.reasonCode === 'string'
        && disposition.reasonCode.length > 0
        && !Object.hasOwn(disposition, 'forecast');
    }), 'caller-authored forecasts are not evaluated or surfaced; missing receipts remain distinct');
  } else {
    assert.equal(candidateWpr.status, 'no_authentic_receipts_available');
    assert.equal(candidateWpr.evaluatedReceiptCount, 0);
    assert.equal(candidateWpr.untrustedEvaluatorCallbackCount, 0);
    assert.equal(candidateWpr.receiptUnavailableCount, result.evaluation.worldCells.length);
    assert.ok(candidateWpr.dispositions.every(disposition =>
      disposition.status === 'receipt_unavailable'
        && typeof disposition.reasonCode === 'string'
        && disposition.reasonCode.length > 0
        && !Object.hasOwn(disposition, 'forecast')),
    'a candidate without authentic receipts reports only explicit unavailability');
  }
}
assert.ok(untrustedCandidateCount > 0,
  'the caller-supplied forecast must be ignored for candidates with authentic receipts');
assert.equal(
  unvalidatedEvaluatorDecision.rankedActions.reduce((sum, row) =>
    sum + row.multiWorld.candidateContinuationWpr.untrustedEvaluatorCallbackCount, 0),
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount
);
const unvalidatedPlannerWpr = unvalidatedEvaluatorDecision.multiWorldPlanner.candidateContinuationWpr;
assert.equal(unvalidatedPlannerWpr.status, 'untrusted_evaluator_not_invoked');
assert.equal(unvalidatedPlannerWpr.evaluatorSupplied, true);
assert.equal(unvalidatedPlannerWpr.evaluatorInvoked, false);
assert.equal(unvalidatedPlannerWpr.evaluatedReceiptCount, 0);
assert.equal(unvalidatedPlannerWpr.untrustedEvaluatorCallbackCount,
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount);
assert.equal(unvalidatedPlannerWpr.availableForecastCount, 0);
assert.equal(unvalidatedPlannerWpr.receiptUnavailableCount,
  result.evaluation.continuationReceiptCoverage.unavailableReceiptCount);
assert.equal(unvalidatedEvaluatorDecision.chosenAction.actionId,
  consumerDecisionWithoutContinuationWpr.chosenAction.actionId);
assert.deepEqual(
  unvalidatedEvaluatorDecision.rankedActions.map(row => ({
    actionId: row.action.actionId,
    decisionScore: row.decisionScore,
    utility: row.multiWorld.worstCaseUtility,
    regret: row.multiWorld.worstCaseRegret,
    rankRange: row.multiWorld.rankRange
  })),
  consumerDecisionWithoutContinuationWpr.rankedActions.map(row => ({
    actionId: row.action.actionId,
    decisionScore: row.decisionScore,
    utility: row.multiWorld.worstCaseUtility,
    regret: row.multiWorld.worstCaseRegret,
    rankRange: row.multiWorld.rankRange
  })),
  'an unvalidated caller forecast is diagnostic-only and cannot change strategic utility, regret, ranking or action identity'
);

// Caller-supplied evaluator callbacks are not invoked. Without a browser-safe
// trusted adapter, neither a source-backed-looking forecast nor callback side
// effects may cross into the maintained Strategic Move consumer.
let untrustedEvaluatorCalls = 0;
const untrustedCallbackDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: resultEnvelope,
  candidateContinuationWprEvaluator: () => {
    untrustedEvaluatorCalls += 1;
    throw new Error('untrusted evaluator callbacks must not execute inside the strategy consumer');
  }
});
assert.equal(untrustedEvaluatorCalls, 0,
  'the strategy consumer must not execute a caller-injected continuation evaluator');
assert.equal(untrustedCallbackDecision.multiWorldPlanner.continuationWprDecisionInfluenceAuthorized, false);
assert.equal(untrustedCallbackDecision.multiWorldPlanner.continuationWprUse,
  'untrusted_evaluator_callback_ignored_no_decision_influence');
assert.equal(untrustedCallbackDecision.multiWorldPlanner.candidateContinuationWpr.status,
  'untrusted_evaluator_not_invoked');
assert.equal(untrustedCallbackDecision.multiWorldPlanner.candidateContinuationWpr.calibratedDiagnosticCount, 0);
assert.equal(untrustedCallbackDecision.multiWorldPlanner.candidateContinuationWpr.untrustedEvaluatorCallbackCount,
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  'each issued receipt is explicitly marked as not evaluated by the caller callback');
assert.equal(untrustedCallbackDecision.chosenAction.actionId,
  consumerDecisionWithoutContinuationWpr.chosenAction.actionId);
assert.deepEqual(
  untrustedCallbackDecision.rankedActions.map(row => ({
    actionId: row.action.actionId,
    decisionScore: row.decisionScore,
    utility: row.multiWorld.worstCaseUtility,
    regret: row.multiWorld.worstCaseRegret,
    rankRange: row.multiWorld.rankRange
  })),
  consumerDecisionWithoutContinuationWpr.rankedActions.map(row => ({
    actionId: row.action.actionId,
    decisionScore: row.decisionScore,
    utility: row.multiWorld.worstCaseUtility,
    regret: row.multiWorld.worstCaseRegret,
    rankRange: row.multiWorld.rankRange
  })),
  'development-calibrated candidate WPR must not break robust ties or alter action order before independent confirmation'
);
for (const row of untrustedCallbackDecision.rankedActions) {
  const continuationWpr = row.multiWorld.candidateContinuationWpr;
  assert.equal(continuationWpr.decisionInfluenceAuthorized, false);
  assert.equal(continuationWpr.calibratedDiagnosticCount, 0);
  assert.ok([
    'untrusted_evaluator_not_invoked',
    'no_authentic_receipts_available'
  ].includes(continuationWpr.status),
  'issued receipts are never passed to caller code; candidates without receipts remain unavailable');
  assert.ok(continuationWpr.dispositions.every(disposition =>
    disposition.status === 'untrusted_evaluator_not_invoked'
      || disposition.status === 'receipt_unavailable'));
  if (continuationWpr.status === 'untrusted_evaluator_not_invoked') {
    assert.ok(continuationWpr.untrustedEvaluatorCallbackCount > 0);
  } else {
    assert.equal(continuationWpr.untrustedEvaluatorCallbackCount, 0);
    assert.equal(continuationWpr.evaluatedReceiptCount, 0);
  }
}
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: resultEnvelope,
  candidateContinuationWprEvaluator: []
}), /candidateContinuationWprEvaluator must be an injected synchronous WPR evaluator function/,
'non-function evaluator values are rejected before any receipt work');

assert.equal(consumerDecision.chosenAction.actionId, consumerDecisionWithoutContinuationWpr.chosenAction.actionId,
  'continuation WPR model-unavailable diagnostics do not change the selected verified action');
assert.deepEqual(
  consumerDecision.rankedActions.map(row => ({
    actionId: row.action.actionId,
    decisionScore: row.decisionScore,
    utility: row.multiWorld.worstCaseUtility,
    regret: row.multiWorld.worstCaseRegret,
    rankRange: row.multiWorld.rankRange
  })),
  consumerDecisionWithoutContinuationWpr.rankedActions.map(row => ({
    actionId: row.action.actionId,
    decisionScore: row.decisionScore,
    utility: row.multiWorld.worstCaseUtility,
    regret: row.multiWorld.worstCaseRegret,
    rankRange: row.multiWorld.rankRange
  })),
  'continuation WPR cannot affect Strategic Move utility, regret, rank or action identity'
);
let ignoredEvaluatorCalls = 0;
const ignoredEvaluatorDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: resultEnvelope,
  candidateContinuationWprEvaluator: () => {
    ignoredEvaluatorCalls += 1;
    const error = new Error('simulated receipt binding failure');
    error.code = 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH';
    throw error;
  }
});
assert.equal(ignoredEvaluatorCalls, 0,
  'caller-controlled evaluator exceptions cannot execute inside or disrupt the strategy consumer');
assert.equal(ignoredEvaluatorDecision.multiWorldPlanner.candidateContinuationWpr.evaluatorInvoked, false);
assert.equal(consumerDecision.multiWorldPlanner.inputEvaluationSchema,
  'veyra.strategic_move.multi_world_policy_evaluation.r558.v3');
assert.equal(consumerDecision.multiWorldPlanner.probabilitiesAssigned, false);
assert.equal(consumerDecision.multiWorldPlanner.continuationReceiptCoverage.issuedReceiptCount,
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount);
assert.ok(rootCandidates.some(action => action.actionId === consumerDecision.chosenAction.actionId),
  'the maintained planner returns one of the exact original caller-supplied legal actions');
assert.equal(consumerDecision.rankedActions.every(row =>
  row.search.status === 'consumed_precomputed_multi_world_rollout_cells'), true);

// R824 currently binds raw verified actions, while Strategic Move uses a
// normalized-action digest. Keep both identities explicit and prove that each
// independently reproduces the same caller-verified ordered action array.
// Reuse the raw-action producer identity established before the first
// producer invocation; its digest intentionally differs from the planner's
// normalized candidate digest.
assert.equal(producerDecisionPointIdentity.candidateSetSha256, runner.hashJson(rootCandidates));
assert.notEqual(producerDecisionPointIdentity.candidateSetSha256,
  decisionPointIdentity.candidateSetSha256,
  'the fixture exercises the distinct raw and normalized candidate digests');
assert.deepEqual(
  Object.keys(producerDecisionPointIdentity).sort(),
  Object.keys(decisionPointIdentity).sort(),
  'the digest bridge keeps the established R558 decision-point identity keys'
);
assert.throws(() => StrategicPolicy.buildStrategicMoveR824ProducerDecisionPointIdentity({
  plannerDecisionPointIdentity: decisionPointIdentity,
  verifiedRootActions: rootCandidates.slice().reverse()
}), error => error.code === 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH',
'producer-point derivation rejects reordered verified root actions');

// The versioned sidecar is opt-in and outside the unchanged R558 v3 payload.
const pageOneEnvelope = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
  worlds,
  opponentPolicies: [lowestTargetPolicy, highestTargetPolicy],
  legalActionsProvider,
  verifiedRootLegalActions: rootCandidates,
  verifiedRootCandidateSetSha256: producerDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: producerDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 2,
  maxTotalBranches: 256
});
const pageOne = pageOneEnvelope.output;
assert.equal(pageOneEnvelope.schema, Ensemble.CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA);
assert.deepEqual(Object.keys(pageOne.evaluation).sort(), Object.keys(result.evaluation).sort(),
  'the opt-in sidecar must not add keys to the public R558 v3 evaluation');
assert.equal(Ensemble.validateCandidateSetBindingEnvelope(pageOneEnvelope, {
  verifiedRootLegalActions: rootCandidates,
  decisionPointIdentity: producerDecisionPointIdentity
}).candidateCount, rootCandidates.length);

// Direct envelope consumption validates the raw/normalized bridge and
// reports the partial grid without converting it into complete-world evidence.
const directlyConsumedBoundPage = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: pageOneEnvelope
});
assert.equal(directlyConsumedBoundPage.multiWorldPlanner.candidateSetBindingValidation.status, 'validated');
assert.equal(directlyConsumedBoundPage.multiWorldPlanner.candidateSetBindingValidation.envelopeCount, 1);
assert.equal(directlyConsumedBoundPage.multiWorldPlanner.probabilitiesAssigned, false);
assert.equal(directlyConsumedBoundPage.multiWorldPlanner.recommendation.liveSubmissionAuthorized, false);
assert.equal(directlyConsumedBoundPage.multiWorldPlanner.gridComplete, false);
assert.equal(directlyConsumedBoundPage.multiWorldPlanner.completedCellCount, 2,
  'the two-cell sidecar page remains explicitly partial');
assert.equal(directlyConsumedBoundPage.multiWorldPlanner.recommendation.qualification,
  'research_consumer_unqualified_until_independent_source_legality_calibration_and_competitive_validation');

// A raw producer result cannot bypass its sidecar, and the nested producer
// result retains its exact {evaluation, diagnostics} contract.
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: pageOneEnvelope.output
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_REQUIRED',
'a raw producer result cannot bypass the mandatory R824 candidate-row/cell binding sidecar');
const extraOutputKeyEnvelope = structuredClone(pageOneEnvelope);
extraOutputKeyEnvelope.output.unboundConsumerMetadata = { accepted: true };
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: extraOutputKeyEnvelope
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
'the consumer rejects unbound keys added beside the exact producer evaluation and diagnostics');

// Tampering with a sidecar receipt or reordering the caller's candidate set
// must fail before candidate utilities are ranked.
const tamperedBindingEnvelope = structuredClone(pageOneEnvelope);
tamperedBindingEnvelope.receipt.cells[0].candidateRows[0].candidateIndex = 1;
assert.throws(() => Ensemble.validateCandidateSetBindingEnvelope(tamperedBindingEnvelope, {
  verifiedRootLegalActions: rootCandidates,
  decisionPointIdentity: producerDecisionPointIdentity
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
'candidate-index tampering invalidates the sidecar receipt digest');

function resealCandidateBindingEnvelope(envelope) {
  const receipt = envelope.receipt;
  receipt.envelopeSha256 = runner.hashJson({
    schema: receipt.schema,
    evaluationSchema: receipt.evaluationSchema,
    decisionPointSha256: receipt.decisionPointSha256,
    candidateSetBinding: receipt.candidateSetBinding,
    cells: receipt.cells
  });
}
const tamperedCellUtilityEnvelope = structuredClone(pageOneEnvelope);
tamperedCellUtilityEnvelope.output.evaluation.worldCells[0].candidateOutcomes[0].utility += 0.125;
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState, actorId, legalActions: rootCandidates, luckSamples: 0,
  multiWorldEvaluation: tamperedCellUtilityEnvelope
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
'tampering with a candidate utility is rejected by the cell digest before ranking');

const tamperedCellDigestEnvelope = structuredClone(pageOneEnvelope);
tamperedCellDigestEnvelope.receipt.cells[0].cellSha256 = '0'.repeat(64);
resealCandidateBindingEnvelope(tamperedCellDigestEnvelope);
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState, actorId, legalActions: rootCandidates, luckSamples: 0,
  multiWorldEvaluation: tamperedCellDigestEnvelope
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
'tampering with a per-cell binding is rejected even when the outer receipt is re-sealed');

const tamperedRowBindingEnvelope = structuredClone(pageOneEnvelope);
tamperedRowBindingEnvelope.receipt.cells[0].candidateRows[0].candidateOutcomeSha256 = '0'.repeat(64);
resealCandidateBindingEnvelope(tamperedRowBindingEnvelope);
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState, actorId, legalActions: rootCandidates, luckSamples: 0,
  multiWorldEvaluation: tamperedRowBindingEnvelope
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
'tampering with an ordered candidate-row binding is rejected even when the outer receipt is re-sealed');

// A caller can recompute every public hash in a copied sidecar, so the digest
// chain alone is not producer authentication. Even after re-sealing the cell,
// row and outer receipt hashes, the loaded R824 module's same-process capability
// must reject the cloned receipt before altered utility can reach ranking.
const fullyResealedCandidateSetEnvelope = structuredClone(pageOneEnvelope);
const forgedCell = fullyResealedCandidateSetEnvelope.output.evaluation.worldCells[0];
const forgedOutcome = forgedCell.candidateOutcomes[0];
forgedOutcome.utility = forgedOutcome.utility >= 0.5
  ? forgedOutcome.utility - 0.125 : forgedOutcome.utility + 0.125;
const forgedReceipt = fullyResealedCandidateSetEnvelope.receipt;
forgedReceipt.cells = fullyResealedCandidateSetEnvelope.output.evaluation.worldCells.map(cell => ({
  worldId: cell.worldId,
  opponentPolicyIdentity: cell.opponentPolicyIdentity,
  cellSha256: runner.hashJson(cell),
  candidateSetBindingSha256: forgedReceipt.candidateSetBinding.bindingSha256,
  candidateRows: cell.candidateOutcomes.map((row, candidateIndex) => ({
    candidateIndex,
    candidateHandle: row.candidateHandle,
    candidateExecutionIdentitySha256:
      forgedReceipt.candidateSetBinding.orderedCandidateExecutionIdentitySha256s[candidateIndex],
    candidateOutcomeSha256: runner.hashJson(row)
  }))
}));
const forgedReceiptPayload = {
  schema: forgedReceipt.schema,
  evaluationSchema: forgedReceipt.evaluationSchema,
  decisionPointSha256: forgedReceipt.decisionPointSha256,
  candidateSetBinding: forgedReceipt.candidateSetBinding,
  cells: forgedReceipt.cells
};
forgedReceipt.envelopeSha256 = runner.hashJson(forgedReceiptPayload);
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: fullyResealedCandidateSetEnvelope
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_NOT_SIMULATOR_CREATED',
'fully recomputed public sidecar hashes cannot authenticate a caller-modified producer receipt');
assert.throws(() => Ensemble.validateCandidateSetBindingEnvelope(fullyResealedCandidateSetEnvelope, {
  verifiedRootLegalActions: rootCandidates,
  decisionPointIdentity: producerDecisionPointIdentity
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
'the producer-side validator also rejects a copied receipt whose public hashes were fully recomputed');

assert.throws(() => Ensemble.validateCandidateSetBindingEnvelope(pageOneEnvelope, {
  verifiedRootLegalActions: rootCandidates.slice().reverse(),
  decisionPointIdentity: producerDecisionPointIdentity
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
'a sidecar cannot be replayed against a reordered caller candidate set');

assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates.slice().reverse(),
  luckSamples: 0,
  multiWorldEvaluation: pageOneEnvelope
}), error => error.code === 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH',
'the maintained consumer rejects a reordered candidate set before ranking');

const substitutedRootActions = structuredClone(rootCandidates);
assert.ok(substitutedRootActions[0].targetId != null,
  'the fixture root candidate is target-bound');
substitutedRootActions[0].targetId = String(substitutedRootActions[0].targetId) + '-substituted';
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: substitutedRootActions,
  luckSamples: 0,
  multiWorldEvaluation: pageOneEnvelope
}), error => error.code === 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH',
'the maintained consumer rejects a substituted root target before ranking');

// The current R824 producer pages its world × policy inventory. A partial
// page must not be interpreted as a complete matrix; the consumer assembler
// retains original WeakMap-branded receipt objects while reconciling pages.
assert.equal(pageOne.evaluation.coverage.gridComplete, false);
const pageOneSchedule = pageOne.diagnostics.performance.schedule;
assert.deepEqual(Object.keys(pageOneSchedule).sort(), [
  'attemptedCellCount', 'branchBudgetDeferredCellCount', 'branchBudgetLimit',
  'branchBudgetUsed', 'exhausted', 'expectedCellCount', 'newCellCount',
  'nextCursor', 'nextIndex', 'pendingCellKeys', 'retryCellCount',
  'scheduleSha256', 'scheduledCellCount', 'schema', 'startIndex'
].sort(), 'R824 scheduler diagnostics must match the exact v1 producer/consumer wire shape');
assert.equal(pageOneSchedule.attemptedCellCount + pageOneSchedule.branchBudgetDeferredCellCount,
  pageOneSchedule.scheduledCellCount);
assert.equal(pageOneSchedule.branchBudgetUsed,
  pageOneSchedule.attemptedCellCount * rootCandidates.length);
assert.ok(pageOneSchedule.branchBudgetUsed <= pageOneSchedule.branchBudgetLimit);
assert.ok(pageOneSchedule.nextCursor);
function pageWithScheduleOverrides(page, overrides) {
  return {
    ...page,
    diagnostics: {
      ...page.diagnostics,
      performance: {
        ...page.diagnostics.performance,
        schedule: { ...page.diagnostics.performance.schedule, ...overrides }
      }
    }
  };
}
const incorrectBranchCharge = pageWithScheduleOverrides(pageOne, {
  branchBudgetUsed: pageOneSchedule.branchBudgetUsed + 1
});
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [incorrectBranchCharge],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  candidateSetBindingEnvelopes: [{ ...pageOneEnvelope, output: incorrectBranchCharge }]
}), error => error.code === 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID',
'planner rejects a page whose claimed branch usage does not match attempted candidate branches');
const incorrectDeferredCount = pageWithScheduleOverrides(pageOne, {
  branchBudgetDeferredCellCount: pageOneSchedule.branchBudgetDeferredCellCount + 1
});
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [incorrectDeferredCount],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  candidateSetBindingEnvelopes: [{ ...pageOneEnvelope, output: incorrectDeferredCount }]
}), error => error.code === 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID',
'planner rejects a page whose deferred cells do not reconcile with scheduled cells');
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  candidateSetBindingEnvelopes: [pageOneEnvelope]
}), error => error.code === 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID',
'one incomplete producer page cannot be promoted into a complete planner matrix');

const pageTwoEnvelope = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
  worlds,
  opponentPolicies: [lowestTargetPolicy, highestTargetPolicy],
  legalActionsProvider,
  verifiedRootLegalActions: rootCandidates,
  verifiedRootCandidateSetSha256: producerDecisionPointIdentity.candidateSetSha256,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity: producerDecisionPointIdentity,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 2,
  maxTotalBranches: 256,
  resumeCursor: pageOne.diagnostics.performance.schedule.nextCursor
});
const pageTwo = pageTwoEnvelope.output;
assert.equal(pageTwo.diagnostics.performance.schedule.exhausted, true);
assert.equal(pageTwo.diagnostics.performance.schedule.nextCursor, null);
assert.equal(pageTwo.evaluation.coverage.gridComplete, false,
  'individual terminal page remains partial until all producer pages are assembled');
const pagedResult = StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne, pageTwo],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  candidateSetBindingEnvelopes: [pageOneEnvelope, pageTwoEnvelope]
});
// Assembly validates paging, coverage and the private same-process capability.
// Full provenance/root-action validation is deferred to the planner call; there
// is no caller-supplied validator object in the assembled result.
assert.equal(Object.hasOwn(pagedResult, 'receiptIssuer'), false);
assert.equal(pagedResult.evaluation.coverage.gridComplete, true);
assert.equal(pagedResult.evaluation.worldCells.length, 4);
assert.equal(pagedResult.evaluation.continuationReceiptCoverage.expectedReceiptCount,
  4 * rootCandidates.length);
assert.equal(pagedResult.diagnostics.performance.pageCount, 2);
assert.equal(pagedResult.diagnostics.performance.schedule.exhausted, true);
assert.equal(pagedResult.candidateSetBindingEnvelopes.length, 2);
assert.equal(pagedResult.candidateSetBindingEnvelopes.every(envelope =>
  envelope.schema === Ensemble.CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA), true);
// The consumer's paged diagnostics must preserve the producer's complete
// attempted/completed/omitted latency distributions instead of reporting only
// successful cells or flattening away the failure sample counts.
assert.equal(pagedResult.diagnostics.performance.pageWorkloads.length, 2);
for (const [pageIndex, sourcePage] of [pageOne, pageTwo].entries()) {
  const assembledPage = pagedResult.diagnostics.performance.pageWorkloads[pageIndex];
  const sourceLatency = sourcePage.diagnostics.performance.latencyMs;
  const sourceSchedule = sourcePage.diagnostics.performance.schedule;
  const sourceWorkload = sourcePage.diagnostics.performance.workload;
  assert.deepEqual(assembledPage.latencyMs, sourceLatency,
    'page assembly preserves the exact producer latency profile for page ' + pageIndex);
  assert.equal(sourceLatency.attemptedSampleCount, sourceSchedule.attemptedCellCount);
  assert.equal(sourceLatency.attemptedSampleCount,
    sourceLatency.completedSampleCount + sourceLatency.omittedSampleCount);
  assert.equal(sourceLatency.completedSampleCount, sourceWorkload.completedCellCount);
  assert.equal(sourceLatency.omittedSampleCount, sourceWorkload.omittedCellCount);
  assert.equal(assembledPage.schedule.attemptedCellCount, sourceLatency.attemptedSampleCount);
}
assert.equal(
  pagedResult.diagnostics.performance.pageWorkloads.reduce((sum, page) =>
    sum + page.latencyMs.omittedSampleCount, 0),
  [pageOne, pageTwo].reduce((sum, page) =>
    sum + page.diagnostics.performance.latencyMs.omittedSampleCount, 0),
  'page assembly retains the combined omitted-cell latency sample count, including an explicit zero when no omission occurs'
);
const pageReceipt = pageOne.evaluation.worldCells
  .flatMap(cell => cell.candidateOutcomes)
  .find(row => row.continuationReceiptStatus === 'issued')?.continuationReceipt;
assert.ok(pageReceipt, 'first page should retain at least one original simulator-issued receipt');
assert.ok(pagedResult.evaluation.worldCells.some(cell =>
  cell.candidateOutcomes.some(row => row.continuationReceipt === pageReceipt)),
'page assembly must preserve the original receipt object identity rather than clone/serialize it');
const pagedDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: pagedResult
});
assert.ok(rootCandidates.some(action => action.actionId === pagedDecision.chosenAction.actionId));
assert.equal(pagedDecision.multiWorldPlanner.inputEvaluationSchema,
  'veyra.strategic_move.multi_world_policy_evaluation.r558.v3');
assert.equal(pagedDecision.multiWorldPlanner.completedCellCount, 4);
assert.equal(pagedDecision.multiWorldPlanner.probabilitiesAssigned, false);
assert.equal(pagedDecision.multiWorldPlanner.candidateSetBindingValidation.status, 'validated');
assert.equal(pagedDecision.multiWorldPlanner.candidateSetBindingValidation.envelopeCount, 2);
assert.equal(pagedDecision.multiWorldPlanner.candidateSetBindingValidation.worldPolicyCellCount, 4);
assert.equal(pagedDecision.multiWorldPlanner.continuationWprDecisionInfluenceAuthorized, false);
assert.equal(pagedDecision.multiWorldPlanner.recommendation.liveSubmissionAuthorized, false);

const forgedReceiptValidator = {
  isSimulatorCreatedContinuationReceipt: () => true,
  validateSimulatorCreatedContinuationReceipt: receipt => receipt
};
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne, pageTwo],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  candidateSetBindingEnvelopes: [pageOneEnvelope, pageTwoEnvelope],
  receiptIssuer: forgedReceiptValidator
}), error => error.code === 'STRATEGIC_MULTI_WORLD_RECEIPT_VALIDATOR_INJECTION_REJECTED',
'page assembly cannot accept a caller-substituted receipt trust callback');
assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
  evaluation: result.evaluation,
  producerDiagnostics: result.diagnostics,
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  receiptIssuer: forgedReceiptValidator
}), error => error.code === 'STRATEGIC_MULTI_WORLD_RECEIPT_VALIDATOR_INJECTION_REJECTED',
'planner receipt authenticity is fixed to the internal verify-only capability, not caller callbacks');
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: {
    evaluation: result.evaluation,
    diagnostics: result.diagnostics,
    receiptIssuer: forgedReceiptValidator
  }
}), /must contain exactly/,
'public chooseStrategicMove rejects caller-supplied receipt validators in the producer result envelope');

const alteredAssemblyActions = rootCandidates.map(action => ({ ...action }));
alteredAssemblyActions[0].actionId += ':stale-decision-point';
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne, pageTwo],
  decisionPointIdentity,
  verifiedRootActions: alteredAssemblyActions,
  candidateSetBindingEnvelopes: [pageOneEnvelope, pageTwoEnvelope]
}), error => error.code === 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH',
'page assembly must reject an altered ordered root-candidate set before any receipt evaluation');

assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageTwo, pageOne],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  candidateSetBindingEnvelopes: [pageTwoEnvelope, pageOneEnvelope]
}), error => error.code === 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID',
'out-of-order R824 pages cannot be assembled');
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne, pageOne, pageTwo],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  candidateSetBindingEnvelopes: [pageOneEnvelope, pageOneEnvelope, pageTwoEnvelope]
}), error => error.code === 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID',
'duplicate R824 pages cannot duplicate world-policy candidate evidence');

function copyEvaluationPreservingReceiptReferences() {
  return {
    ...result.evaluation,
    worldCells: result.evaluation.worldCells.map(cell => ({
      ...cell,
      candidateOutcomes: cell.candidateOutcomes.map(row => ({ ...row }))
    })),
    continuationReceiptCoverage: {
      ...result.evaluation.continuationReceiptCoverage,
      missingReceiptKeys: result.evaluation.continuationReceiptCoverage.missingReceiptKeys.slice()
    }
  };
}
// R558 v3 must require the row/cell sidecar even when the raw producer's
// root digest is made equal to the planner's normalized digest. Root-array
// equality alone does not authenticate candidate-outcome utility/trace rows.
{
  const unboundEqualDigestEvaluation = copyEvaluationPreservingReceiptReferences();
  const firstOutcome = unboundEqualDigestEvaluation.worldCells[0].candidateOutcomes[0];
  const retainedCandidateHandle = firstOutcome.candidateHandle;
  firstOutcome.utility += 0.125;
  unboundEqualDigestEvaluation.decisionPoint = {
    ...unboundEqualDigestEvaluation.decisionPoint,
    candidateSetSha256: decisionPointIdentity.candidateSetSha256
  };
  assert.equal(
    unboundEqualDigestEvaluation.decisionPoint.candidateSetSha256,
    decisionPointIdentity.candidateSetSha256,
    'the adversarial raw R558 v3 result uses the same root candidate digest as the planner'
  );
  assert.equal(firstOutcome.candidateHandle, retainedCandidateHandle,
    'the mutated row keeps its original candidate handle');
  const equalDigestDiagnostics = {
    ...result.diagnostics,
    worldProvenance: result.diagnostics.worldProvenance.map(row => ({
      ...row,
      decisionPointIdentity: { ...decisionPointIdentity }
    }))
  };
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: rootState,
    actorId,
    legalActions: rootCandidates,
    luckSamples: 0,
    multiWorldEvaluation: {
      evaluation: unboundEqualDigestEvaluation,
      diagnostics: equalDigestDiagnostics
    }
  }), error => error.code === 'R824_CANDIDATE_SET_BINDING_REQUIRED',
  'direct R558 v3 ranking rejects a same-digest raw result whose candidate outcome row is unbound');
}

assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne, pageTwo],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates
}), error => error.code === 'R824_CANDIDATE_SET_BINDING_REQUIRED',
'R824 v3 page assembly rejects producer pages when their candidate binding envelopes are omitted');

function expectConsumerRejects(evaluation, diagnostics = result.diagnostics,
  rootActions = rootCandidates, expectedCodes = ['R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
    'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH']) {
  // Reuse the authentic producer-issued sidecar. Caller mutations must never
  // be allowed to re-seal a replacement receipt and claim producer authority.
  // Exact same-JSON receipt clones can pass the content binding, but still fail
  // the separate continuation-receipt WeakMap capability check downstream.
  const candidateSetBindingEnvelope = {
    ...resultEnvelope,
    output: { evaluation, diagnostics }
  };
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation,
    producerDiagnostics: diagnostics,
    decisionPointIdentity,
    verifiedRootActions: rootActions,
    candidateSetBindingEnvelopes: [candidateSetBindingEnvelope]
  }), error => expectedCodes.includes(error.code),
  'v3 consumer must reject copied, mismatched or incomplete producer receipts before they can affect candidate utilities');
}

const originalReceiptEntry = issuedEntries[0];
const originalReceipt = originalReceiptEntry.outcome.continuationReceipt;

// A candidate-outcome terminal label is only a diagnostic mirror. A caller
// cannot replace it with a different but internally consistent winner and
// thereby supply an alternate supervised label beside the authentic receipt.
const alteredTerminalDiagnostic = copyEvaluationPreservingReceiptReferences();
const alteredTerminalRow = alteredTerminalDiagnostic.worldCells[originalReceiptEntry.cellIndex]
  .candidateOutcomes[originalReceiptEntry.outcomeIndex];
const alteredWinnerSide = originalReceipt.terminalOutcome.rootActorSide === 'ally' ? 'enemy' : 'ally';
alteredTerminalRow.terminalOutcome = {
  ...alteredTerminalRow.terminalOutcome,
  winnerSide: alteredWinnerSide,
  outcome: alteredWinnerSide === originalReceipt.terminalOutcome.rootActorSide
    ? 'policy_side_win' : 'opponent_side_win'
};
expectConsumerRejects(alteredTerminalDiagnostic, result.diagnostics, rootCandidates,
  ['R824_CANDIDATE_SET_BINDING_MISMATCH']);

// The execution fingerprint intentionally excludes actionId. The exported
// consumer must therefore verify that its caller-supplied candidate array still
// reproduces the decision point's complete ordered candidate-set digest.
const receiptCandidateHandle = originalReceipt.rootCandidate.candidateHandle;
assert.match(receiptCandidateHandle, /^candidate:\d+$/);
const receiptCandidateIndex = Number(receiptCandidateHandle.slice('candidate:'.length));
assert.ok(receiptCandidateIndex >= 0 && receiptCandidateIndex < rootCandidates.length);

// Force a same-execution-key metadata substitution only after the consumer has
// checked the ordered candidate-set digest. The independent v3 candidate digest
// must then reject the exact receipt join, even though the execution key agrees.
const metadataSubstitutionReads = new Map();
const metadataSubstitutionRootActions = new Proxy(rootCandidates, {
  get(target, property, receiver) {
    if (typeof property === 'string' && /^\d+$/.test(property)) {
      const index = Number(property);
      if (index === receiptCandidateIndex) {
        const reads = (metadataSubstitutionReads.get(index) || 0) + 1;
        metadataSubstitutionReads.set(index, reads);
        if (reads >= 2) {
          const original = Reflect.get(target, property, receiver);
          return {
            ...original,
            actionId: String(original.actionId) + ':metadata-substituted',
            legalityEvidence: { schema: 'test.legality.v1', sourceRef: 'tampered://same-execution-key' },
            tokenTransitionEvidence: { before: 100, after: 0 }
          };
        }
      }
    }
    return Reflect.get(target, property, receiver);
  }
});
const metadataSubstitute = {
  ...rootCandidates[receiptCandidateIndex],
  actionId: String(rootCandidates[receiptCandidateIndex].actionId) + ':metadata-substituted',
  legalityEvidence: { schema: 'test.legality.v1', sourceRef: 'tampered://same-execution-key' },
  tokenTransitionEvidence: { before: 100, after: 0 }
};
assert.equal(
  runner.counterfactualActionExecutionKey(metadataSubstitute),
  runner.counterfactualActionExecutionKey(rootCandidates[receiptCandidateIndex]),
  'metadata substitution intentionally retains the execution key'
);
expectConsumerRejects(result.evaluation, result.diagnostics, metadataSubstitutionRootActions,
  ['STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH']);

const alteredVerifiedRootActions = rootCandidates.map((action, index) =>
  index === receiptCandidateIndex
    ? { ...action, actionId: String(action.actionId) + ':changed-after-verification' }
    : action);
assert.equal(
  runner.counterfactualActionExecutionKey(alteredVerifiedRootActions[receiptCandidateIndex]),
  runner.counterfactualActionExecutionKey(rootCandidates[receiptCandidateIndex]),
  'the regression must preserve the execution key while changing action identity'
);
assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
  evaluation: result.evaluation,
  producerDiagnostics: result.diagnostics,
  decisionPointIdentity,
  verifiedRootActions: alteredVerifiedRootActions,
  candidateSetBindingEnvelopes: [resultEnvelope]
}), error => error.code === 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH',
'stale decision-point identity must not authorize a substituted same-key candidate');

const shallowCopyEvaluation = copyEvaluationPreservingReceiptReferences();
shallowCopyEvaluation.worldCells[originalReceiptEntry.cellIndex]
  .candidateOutcomes[originalReceiptEntry.outcomeIndex].continuationReceipt = { ...originalReceipt };
expectConsumerRejects(shallowCopyEvaluation,
  result.diagnostics, rootCandidates, ['R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED']);

const jsonCopyEvaluation = copyEvaluationPreservingReceiptReferences();
jsonCopyEvaluation.worldCells[originalReceiptEntry.cellIndex]
  .candidateOutcomes[originalReceiptEntry.outcomeIndex].continuationReceipt =
    JSON.parse(JSON.stringify(originalReceipt));
expectConsumerRejects(jsonCopyEvaluation,
  result.diagnostics, rootCandidates, ['R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED']);

const tamperedCopyEvaluation = copyEvaluationPreservingReceiptReferences();
const tamperedReceipt = structuredClone(originalReceipt);
tamperedReceipt.receiptSha256 = 'f'.repeat(64);
tamperedCopyEvaluation.worldCells[originalReceiptEntry.cellIndex]
  .candidateOutcomes[originalReceiptEntry.outcomeIndex].continuationReceipt = tamperedReceipt;
expectConsumerRejects(tamperedCopyEvaluation,
  result.diagnostics, rootCandidates, ['R824_CANDIDATE_SET_BINDING_MISMATCH']);

// Reuse an original, genuinely issued capability for a different ordered root
// candidate. The receipt is still authentic, but its action/candidate binding
// must not be transferable to another row.
const actionSwapEvaluation = copyEvaluationPreservingReceiptReferences();
const sourceCell = actionSwapEvaluation.worldCells[originalReceiptEntry.cellIndex];
const sourceRow = sourceCell.candidateOutcomes[originalReceiptEntry.outcomeIndex];
const targetIndex = sourceCell.candidateOutcomes.findIndex(row =>
  row.candidateHandle !== sourceRow.candidateHandle);
assert.notEqual(targetIndex, -1);
const targetRow = sourceCell.candidateOutcomes[targetIndex];
const targetWasIssued = targetRow.continuationReceiptStatus === 'issued';
if (targetWasIssued) {
  const targetReceipt = targetRow.continuationReceipt;
  targetRow.continuationReceipt = sourceRow.continuationReceipt;
  sourceRow.continuationReceipt = targetReceipt;
} else {
  targetRow.continuationReceipt = sourceRow.continuationReceipt;
  targetRow.continuationReceiptStatus = 'issued';
  targetRow.continuationReceiptUnavailableReason = null;
  const key = JSON.stringify([
    sourceCell.worldId, sourceCell.opponentPolicyIdentity.id,
    sourceCell.opponentPolicyIdentity.version, sourceCell.opponentPolicyIdentity.configSha256,
    targetRow.candidateHandle, targetRow.continuationReceiptUnavailableReason
  ]);
  // The original unavailable reason is retained in the producer key, so
  // remove by candidate index rather than constructing a replacement digest.
  const originalUnavailable = result.evaluation.worldCells[originalReceiptEntry.cellIndex]
    .candidateOutcomes[targetIndex].continuationReceiptUnavailableReason;
  const originalKey = JSON.stringify([
    sourceCell.worldId, sourceCell.opponentPolicyIdentity.id,
    sourceCell.opponentPolicyIdentity.version, sourceCell.opponentPolicyIdentity.configSha256,
    targetRow.candidateHandle, originalUnavailable
  ]);
  actionSwapEvaluation.continuationReceiptCoverage.missingReceiptKeys =
    actionSwapEvaluation.continuationReceiptCoverage.missingReceiptKeys.filter(value => value !== originalKey);
  actionSwapEvaluation.continuationReceiptCoverage.issuedReceiptCount += 1;
  actionSwapEvaluation.continuationReceiptCoverage.unavailableReceiptCount -= 1;
  actionSwapEvaluation.continuationReceiptCoverage.complete =
    actionSwapEvaluation.continuationReceiptCoverage.issuedReceiptCount
      === actionSwapEvaluation.continuationReceiptCoverage.expectedReceiptCount;
  void key;
}
expectConsumerRejects(actionSwapEvaluation,
  result.diagnostics, rootCandidates, ['R824_CANDIDATE_SET_BINDING_MISMATCH']);

// A valid receipt from one source world cannot be attached to another world's
// otherwise identical candidate/policy row.
const worldEntries = new Map();
for (const entry of issuedEntries) {
  const key = JSON.stringify([entry.outcome.candidateHandle,
    entry.cell.opponentPolicyIdentity.id, entry.cell.opponentPolicyIdentity.version,
    entry.cell.opponentPolicyIdentity.configSha256]);
  if (!worldEntries.has(key)) worldEntries.set(key, entry);
}
let worldSwap = null;
for (const entry of issuedEntries) {
  const alternate = result.evaluation.worldCells.findIndex(cell =>
    cell.worldId !== entry.cell.worldId
      && JSON.stringify([cell.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.version,
        cell.opponentPolicyIdentity.configSha256])
        === JSON.stringify([entry.cell.opponentPolicyIdentity.id, entry.cell.opponentPolicyIdentity.version,
          entry.cell.opponentPolicyIdentity.configSha256]));
  if (alternate < 0) continue;
  const targetRow = result.evaluation.worldCells[alternate].candidateOutcomes
    .find(row => row.candidateHandle === entry.outcome.candidateHandle);
  if (targetRow) {
    worldSwap = { source: entry, targetCellIndex: alternate, targetRow };
    break;
  }
}
if (worldSwap) {
  const changed = copyEvaluationPreservingReceiptReferences();
  const targetCell = changed.worldCells[worldSwap.targetCellIndex];
  const target = targetCell.candidateOutcomes.find(row =>
    row.candidateHandle === worldSwap.source.outcome.candidateHandle);
  const targetIssued = target.continuationReceiptStatus === 'issued';
  if (targetIssued) {
    const sourceTarget = changed.worldCells[worldSwap.source.cellIndex]
      .candidateOutcomes[worldSwap.source.outcomeIndex];
    const next = target.continuationReceipt;
    target.continuationReceipt = sourceTarget.continuationReceipt;
    sourceTarget.continuationReceipt = next;
  } else {
    const previousReason = target.continuationReceiptUnavailableReason;
    target.continuationReceipt = worldSwap.source.outcome.continuationReceipt;
    target.continuationReceiptStatus = 'issued';
    target.continuationReceiptUnavailableReason = null;
    const previousKey = JSON.stringify([
      targetCell.worldId, targetCell.opponentPolicyIdentity.id,
      targetCell.opponentPolicyIdentity.version, targetCell.opponentPolicyIdentity.configSha256,
      target.candidateHandle, previousReason
    ]);
    changed.continuationReceiptCoverage.missingReceiptKeys =
      changed.continuationReceiptCoverage.missingReceiptKeys.filter(value => value !== previousKey);
    changed.continuationReceiptCoverage.issuedReceiptCount += 1;
    changed.continuationReceiptCoverage.unavailableReceiptCount -= 1;
    changed.continuationReceiptCoverage.complete =
      changed.continuationReceiptCoverage.issuedReceiptCount
        === changed.continuationReceiptCoverage.expectedReceiptCount;
  }
  expectConsumerRejects(changed, result.diagnostics, rootCandidates,
    ['R824_CANDIDATE_SET_BINDING_MISMATCH']);
}

// The expected configuration is taken from this producer result, not copied
// back out of a receipt. A different, internally self-consistent run config
// cannot be paired with the original capability.
const alteredRollout = structuredClone(result.diagnostics.rolloutConfiguration);
alteredRollout.integrationConsumerTestAlteration = true;
const alteredDiagnostics = {
  ...result.diagnostics,
  rolloutConfiguration: alteredRollout,
  rolloutConfigurationSha256: runner.hashJson(alteredRollout)
};
expectConsumerRejects(
  result.evaluation,
  alteredDiagnostics,
  rootCandidates,
  ['R824_CONTINUATION_RECEIPT_BINDING_MISMATCH']
);

// The world/evidence/materialization context is part of the producer result.
// Mutating a cell without changing its corresponding provenance must fail
// before the capability can be attached to that world.
const changedEvidence = copyEvaluationPreservingReceiptReferences();
const evidenceCellIndex = originalReceiptEntry.cellIndex;
changedEvidence.worldCells[evidenceCellIndex].evidenceRef = 'fixture://other-source-world';
expectConsumerRejects(changedEvidence, result.diagnostics, rootCandidates,
  ['R824_CANDIDATE_SET_BINDING_MISMATCH']);

const changedMaterialization = {
  ...result.diagnostics,
  worldProvenance: result.diagnostics.worldProvenance.map((row, index) =>
    index === 0 ? { ...row, scenarioMaterializationIdentity: {
      schema: 'veyra.opponent_runtime_state.engine_scenario_materialization.r824.v1',
      id: 'caller-authored',
      version: '1',
      configSha256: '1'.repeat(64),
      sourceSha256: '2'.repeat(64),
      matchId: 'synthetic-match',
      worldId: row.worldId,
      inputWorldStateSha256: row.worldStateSha256,
      scenarioSha256: row.scenarioSha256
    } } : row)
};
expectConsumerRejects(result.evaluation, changedMaterialization, rootCandidates,
  ['R824_CONTINUATION_RECEIPT_BINDING_MISMATCH']);

// Keep the original producer-issued candidate-set capability and every bound
// world-policy cell/outcome unchanged, but corrupt only the top-level receipt
// coverage summary. This must pass sidecar authentication and reach the
// consumer's independent grid/receipt-count reconciliation check.
const incompleteDirectCoverage = {
  ...result.evaluation,
  continuationReceiptCoverage: {
    ...result.evaluation.continuationReceiptCoverage,
    issuedReceiptCount: result.evaluation.continuationReceiptCoverage.issuedReceiptCount + 1
  }
};
const incompleteDirectCoverageEnvelope = {
  ...resultEnvelope,
  output: {
    ...resultEnvelope.output,
    evaluation: incompleteDirectCoverage
  }
};
assert.equal(incompleteDirectCoverageEnvelope.receipt, resultEnvelope.receipt,
  'the direct coverage regression retains the authentic simulator-issued candidate-set capability');
assert.equal(incompleteDirectCoverage.worldCells, result.evaluation.worldCells,
  'the direct coverage regression leaves all producer-bound cells and candidate rows unchanged');
assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
  evaluation: incompleteDirectCoverage,
  producerDiagnostics: result.diagnostics,
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  candidateSetBindingEnvelopes: [incompleteDirectCoverageEnvelope]
}), /continuation receipt coverage does not reconcile/,
'direct evaluation rejects a malformed aggregate receipt count after authentic candidate-set verification');

// Retain both original producer-issued page envelopes while altering only
// aggregate coverage. The consumer must validate those capabilities, then
// independently reject malformed receipt counts before ranking.
const incompletePagedCoverage = {
  ...pagedResult,
  evaluation: {
    ...pagedResult.evaluation,
    continuationReceiptCoverage: {
      ...pagedResult.evaluation.continuationReceiptCoverage,
      issuedReceiptCount: pagedResult.evaluation.continuationReceiptCoverage.issuedReceiptCount + 1
    }
  }
};
assert.equal(incompletePagedCoverage.candidateSetBindingEnvelopes[0], pageOneEnvelope);
assert.equal(incompletePagedCoverage.candidateSetBindingEnvelopes[1], pageTwoEnvelope);
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: incompletePagedCoverage
}), /continuation receipt coverage does not reconcile/,
'incomplete aggregate receipt coverage is rejected after authentic page sidecars validate');

console.log('R558 v3 receipt consumer integration passed: authentic R824-issued objects join the maintained planner; copies, swaps, source/rollout substitutions and incomplete coverage fail closed. Synthetic-only evidence; no WPR continuation score or live authorization.');
