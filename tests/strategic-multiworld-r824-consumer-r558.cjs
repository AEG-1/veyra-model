'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const ContinuationRows = global.__require('training/wpr/candidate_continuation_training_rows.js');
const ContinuationFeatures = global.__require('training/wpr/candidate_continuation_feature_provider.js');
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

assert.equal(typeof ModelInference.brandValidatedCandidateContinuationForecast, 'undefined');
assert.equal(typeof ModelInference.isValidatedCandidateContinuationForecast, 'undefined');
assert.equal(typeof ContinuationModel.brandValidatedCandidateContinuationForecast, 'undefined');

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
  continuationPolicy: 'actor_observable_policy',
  actorObservableContinuationPolicy,
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256
});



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
    candidateSetSha256: decisionPointIdentity.candidateSetSha256,
    candidateCount: decisionPointIdentity.candidateCount
  },
  rootDecisionPointIdentity: decisionPointIdentity,
  rootDecisionPointSha256: runner.hashJson(decisionPointIdentity),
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
const validatedWprContinuation = WprInference.validateCandidateContinuationReceipt({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: wprExpectedBindings,
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt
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
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: missingPolicyIdentityReceipt,
  expectedBindings: {
    ...wprExpectedBindings,
    rolloutConfiguration: missingPolicyIdentityConfiguration,
    rolloutConfigurationSha256: runner.hashJson(missingPolicyIdentityConfiguration)
  },
  receiptValidator: candidate => candidate
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_POLICY_IDENTITY_UNAVAILABLE',
'R419 refuses an actor-observable v3 receipt with a null controlled-actor continuation policy identity even when the replacement rollout digest is self-consistent');

const unsupportedContinuationModeConfiguration = {
  ...wprExpectedBindings.rolloutConfiguration,
  continuationPolicy: 'material_baseline',
  continuationPolicyIdentity: null
};
const unsupportedContinuationModeReceipt = {
  ...wprContinuationEntry.outcome.continuationReceipt,
  rolloutConfiguration: unsupportedContinuationModeConfiguration
};
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: unsupportedContinuationModeReceipt,
  expectedBindings: {
    ...wprExpectedBindings,
    rolloutConfiguration: unsupportedContinuationModeConfiguration,
    rolloutConfigurationSha256: runner.hashJson(unsupportedContinuationModeConfiguration)
  },
  receiptValidator: candidate => candidate
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_POLICY_IDENTITY_UNAVAILABLE',
'R419 refuses continuation modes that do not carry an authenticated controlled-actor identity');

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
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: {
    ...wprExpectedBindings,
    rolloutConfiguration: substitutedContinuationPolicyConfiguration,
    rolloutConfigurationSha256: runner.hashJson(substitutedContinuationPolicyConfiguration)
  },
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt
}), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
'R419 cannot relabel the genuine controlled-actor continuation policy by recomputing a caller-supplied rollout digest');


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
  __dirname, '..', 'training', 'wpr', 'candidate_continuation_feature_provider.js'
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
    labelSource: 'r824_authenticated_terminal_state_outcome',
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
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: {
    ...wprExpectedBindings,
    verifiedRootActionSha256: runner.hashJson(substitutedCallerAction)
  },
  receiptValidator: receipt => receipt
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
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: malformedTerminalOutcomeReceipt,
  expectedBindings: wprExpectedBindings,
  receiptValidator: receipt => receipt
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_TERMINAL_OUTCOME_INVALID',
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
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: { ...wprContinuationEntry.outcome.continuationReceipt },
  expectedBindings: wprExpectedBindings,
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt
}), error => error.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
'WPR rejects a shallow copy that lacks the producer module-private capability');
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: { ...wprExpectedBindings,
    rootActionSha256: runner.hashJson({ ...wprRootAction, actionId: 'swapped-root-action' }) },
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt
}), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
'WPR rejects a caller-supplied root action digest that differs from the original candidate');
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: { ...wprExpectedBindings,
    sourceWorldIdentity: { ...wprExpectedBindings.sourceWorldIdentity,
      evidenceRef: 'fixture://substituted-world-evidence' } },
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt
}), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
'WPR rejects a receipt rebound to another source-world evidence reference');
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: { ...wprExpectedBindings,
    opponentPolicyIdentity: { ...wprExpectedBindings.opponentPolicyIdentity,
      id: 'substituted-opponent-policy' } },
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt
}), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
'WPR rejects a receipt rebound to another opponent-policy identity');
const substitutedRolloutConfiguration = {
  ...wprExpectedBindings.rolloutConfiguration,
  horizonPlies: wprExpectedBindings.rolloutConfiguration.horizonPlies - 1
};
assert.throws(() => WprInference.validateCandidateContinuationReceipt({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: { ...wprExpectedBindings,
    rolloutConfiguration: substitutedRolloutConfiguration,
    rolloutConfigurationSha256: runner.hashJson(substitutedRolloutConfiguration) },
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt
}), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
'WPR rejects a receipt rebound to another independently hashed rollout configuration');
assert.throws(() => WprInference.evaluateCandidateContinuation({
  receipt: wprContinuationEntry.outcome.continuationReceipt,
  expectedBindings: wprExpectedBindings,
  receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_MODEL_UNAVAILABLE',
'a valid same-process receipt is not enough to score until a continuation-target R419 model and calibration exist');

const consumerDecisionWithoutContinuationWpr = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: {
    evaluation: result.evaluation,
    diagnostics: result.diagnostics,
    receiptIssuer: Ensemble
  }
});
let continuationWprEvaluatorCalls = 0;
const candidateContinuationWprEvaluator = ({ receipt, expectedBindings }) => {
  continuationWprEvaluatorCalls += 1;
  return WprInference.evaluateCandidateContinuation({
    receipt,
    expectedBindings,
    receiptValidator: Ensemble.validateSimulatorCreatedContinuationReceipt
  });
};
const consumerDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: {
    evaluation: result.evaluation,
    diagnostics: result.diagnostics,
    // This is the exact imported module instance that issued the WeakMap
    // capability on the producer's original receipt objects.
    receiptIssuer: Ensemble
  },
  candidateContinuationWprEvaluator
});
assert.equal(continuationWprEvaluatorCalls, result.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  'the maintained planner invokes continuation WPR exactly once for each validated original receipt');
assert.equal(consumerDecision.multiWorldPlanner.candidateContinuationWpr.status, 'model_unavailable');
assert.equal(consumerDecision.multiWorldPlanner.candidateContinuationWpr.evaluatorInvoked, true);
assert.equal(consumerDecision.multiWorldPlanner.candidateContinuationWpr.modelUnavailableCount,
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount);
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
    assert.equal(row.multiWorld.candidateContinuationWpr.status, 'model_unavailable');
    assert.equal(row.multiWorld.candidateContinuationWpr.evaluatedReceiptCount, expectedIssuedCount);
    assert.equal(row.multiWorld.candidateContinuationWpr.modelUnavailableCount, expectedIssuedCount);
  } else {
    assert.equal(row.multiWorld.candidateContinuationWpr.status, 'no_authentic_receipts_available');
    assert.equal(row.multiWorld.candidateContinuationWpr.evaluatedReceiptCount, 0);
    assert.equal(row.multiWorld.candidateContinuationWpr.receiptUnavailableCount,
      result.evaluation.worldCells.length);
  }
}
assert.equal(
  consumerDecision.rankedActions.reduce((sum, row) =>
    sum + row.multiWorld.candidateContinuationWpr.evaluatedReceiptCount, 0),
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount
);

// A caller-injected object is not an authenticated R419 prediction. In
// particular, a fabricated high probability and plausible-looking calibration
// metadata must not be surfaced as an available forecast or affect ranking.
const fabricatedContinuationForecast = {
  schema: 'veyra.wpr.candidate_continuation_forecast.r419.v999',
  probability: 0.999,
  rawProbability: 0.999,
  calibrationKind: 'cluster_cross_fitted_platt',
  modelSha256: DIGEST('f'),
  calibrationSha256: DIGEST('e')
};
let fabricatedEvaluatorCalls = 0;
const unvalidatedEvaluatorDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: {
    evaluation: result.evaluation,
    diagnostics: result.diagnostics,
    receiptIssuer: Ensemble
  },
  candidateContinuationWprEvaluator: () => {
    fabricatedEvaluatorCalls += 1;
    return fabricatedContinuationForecast;
  }
});
assert.equal(fabricatedEvaluatorCalls, result.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  'the injected evaluator is invoked only for authenticated continuation receipts');
let unvalidatedCandidateCount = 0;
for (const row of unvalidatedEvaluatorDecision.rankedActions) {
  const expectedIssuedCount = issuedReceiptCountByCandidate.get(row.multiWorld.candidateHandle);
  assert.notEqual(expectedIssuedCount, undefined);
  const candidateWpr = row.multiWorld.candidateContinuationWpr;
  if (expectedIssuedCount > 0) {
    unvalidatedCandidateCount += 1;
    assert.equal(candidateWpr.status, 'unvalidated_evaluator_output');
    assert.equal(candidateWpr.evaluatedReceiptCount, expectedIssuedCount);
    assert.equal(candidateWpr.availableForecastCount, 0);
    assert.equal(candidateWpr.unvalidatedEvaluatorOutputCount, expectedIssuedCount);
    assert.equal(candidateWpr.dispositions.length, result.evaluation.worldCells.length,
      'every world-policy cell has one explicit forecast-or-receipt disposition');
    assert.equal(candidateWpr.receiptUnavailableCount,
      result.evaluation.worldCells.length - expectedIssuedCount);
    const rejectedForecastCount = candidateWpr.dispositions.filter(disposition =>
      disposition.status === 'unvalidated_evaluator_output'
    ).length;
    assert.equal(rejectedForecastCount, expectedIssuedCount,
      'only authentic simulator receipts reach the injected evaluator and become unvalidated-output rows');
    assert.ok(candidateWpr.dispositions.every(disposition => {
      const exactKeys = Object.keys(disposition).sort().join('|');
      if (disposition.status === 'unvalidated_evaluator_output') {
        return exactKeys === 'candidateHandle|opponentPolicyIdentity|reasonCode|status|worldId'
          && disposition.reasonCode === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FORECAST_UNVALIDATED'
          && !Object.hasOwn(disposition, 'forecast');
      }
      return disposition.status === 'receipt_unavailable'
        && exactKeys === 'candidateHandle|opponentPolicyIdentity|reasonCode|status|worldId'
        && typeof disposition.reasonCode === 'string'
        && disposition.reasonCode.length > 0
        && !Object.hasOwn(disposition, 'forecast');
    }), 'fabricated outputs are discarded and missing receipts remain distinct without carrying a forecast');
  } else {
    assert.equal(candidateWpr.status, 'no_authentic_receipts_available');
    assert.equal(candidateWpr.evaluatedReceiptCount, 0);
    assert.equal(candidateWpr.receiptUnavailableCount, result.evaluation.worldCells.length);
    assert.ok(candidateWpr.dispositions.every(disposition =>
      disposition.status === 'receipt_unavailable'
        && typeof disposition.reasonCode === 'string'
        && disposition.reasonCode.length > 0
        && !Object.hasOwn(disposition, 'forecast')),
    'a candidate without authentic receipts reports only explicit unavailability');
  }
}
assert.ok(unvalidatedCandidateCount > 0,
  'the fabricated-output quarantine must cover at least one candidate with authentic receipts');
assert.equal(
  unvalidatedEvaluatorDecision.rankedActions.reduce((sum, row) =>
    sum + row.multiWorld.candidateContinuationWpr.evaluatedReceiptCount, 0),
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount
);
const unvalidatedPlannerWpr = unvalidatedEvaluatorDecision.multiWorldPlanner.candidateContinuationWpr;
assert.equal(unvalidatedPlannerWpr.status, 'unvalidated_evaluator_output');
assert.equal(unvalidatedPlannerWpr.evaluatorInvoked, true);
assert.equal(unvalidatedPlannerWpr.evaluatedReceiptCount,
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount);
assert.equal(unvalidatedPlannerWpr.unvalidatedEvaluatorOutputCount,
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

// Even a same-process branded development-calibrated forecast remains
// diagnostic-only until untouched Stage D WPR confirmation/qualification.
// Deliberately give the robustly losing candidate a much higher probability;
// it must not change the chosen action, robust ordering or decision metrics.
const robustWinnerIndex = rootCandidates.findIndex(action =>
  action.actionId === consumerDecisionWithoutContinuationWpr.chosenAction.actionId
);
assert.notEqual(robustWinnerIndex, -1);
let brandedDiagnosticCalls = 0;
const brandedDevelopmentDiagnosticDecision = StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: {
    evaluation: result.evaluation,
    diagnostics: result.diagnostics,
    receiptIssuer: Ensemble
  },
  // Deliberately forge a "source-backed" forecast for an explicitly synthetic receipt.
  // The consumer must preserve the receipt's evidence class despite the public brand helper.
  candidateContinuationWprEvaluator: ({ receipt, expectedBindings }) => {
    brandedDiagnosticCalls += 1;
    const candidateIndex = Number(expectedBindings.candidateHandle.slice('candidate:'.length));
    const probability = candidateIndex === robustWinnerIndex ? 0.01 : 0.99;
    const forgedForecast = Object.freeze({
      schema: 'veyra.wpr.candidate_continuation_forecast.r419.v1',
      evaluatorId: 'synthetic-test-only-calibrated-diagnostic',
      target: 'policy_side_win_conditional_on_non_draw_at_candidate_continuation',
      probability,
      rawProbability: probability,
      calibrationKind: 'cluster_weighted_platt',
      modelSha256: DIGEST('a'),
      calibrationSha256: DIGEST('b'),
      populationContractSha256: DIGEST('c'),
      featureProviderIdentity: {
        schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
        id: 'synthetic-test-provider', version: 'v5',
        configSha256: DIGEST('d'), sourceSha256: DIGEST('e')
      },
      featureProviderIdentitySha256: DIGEST('f'),
      rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
      simulatorIdentity: expectedBindings.simulatorIdentity,
      policyIdentity: receipt.rolloutConfiguration.continuationPolicyIdentity,
      opponentPolicyIdentity: expectedBindings.opponentPolicyIdentity,
      worldId: expectedBindings.sourceWorldIdentity.worldId,
      knownnessSha256: expectedBindings.sourceWorldIdentity.knownnessSha256,
      candidateHandle: expectedBindings.candidateHandle,
      rootActionSha256: expectedBindings.rootActionSha256,
      verifiedRootActionSha256: expectedBindings.verifiedRootActionSha256,
      rootDecisionPointIdentity: expectedBindings.rootDecisionPointIdentity,
      sourceWorldIdentity: expectedBindings.sourceWorldIdentity,
      continuationPolicyIdentity: receipt.rolloutConfiguration.continuationPolicyIdentity,
      continuationDecisionPointIdentity: receipt.continuation.decisionPointIdentity,
      continuationCursor: receipt.continuation.cursor,
      continuationObservationSha256: receipt.continuation.observationSha256,
      syntheticOnly: false,
      liveSubmissionAuthorized: false,
      decisionInfluenceAuthorized: false,
      qualification: 'development_calibration_only_not_qualified'
    });
    assert.equal(ContinuationModel.isValidatedCandidateContinuationForecast(forgedForecast), false,
      'an injected callback cannot mint the private forecast capability, even with copied receipt bindings');
    return forgedForecast;
  }
});
assert.equal(brandedDiagnosticCalls, result.evaluation.continuationReceiptCoverage.issuedReceiptCount);
assert.equal(brandedDevelopmentDiagnosticDecision.multiWorldPlanner.continuationWprDecisionInfluenceAuthorized, false);
assert.equal(brandedDevelopmentDiagnosticDecision.multiWorldPlanner.continuationWprUse,
  'unvalidated_evaluator_output_discarded_no_decision_influence');
assert.equal(brandedDevelopmentDiagnosticDecision.multiWorldPlanner.candidateContinuationWpr.status,
  'unvalidated_evaluator_output');
assert.equal(brandedDevelopmentDiagnosticDecision.multiWorldPlanner.candidateContinuationWpr.calibratedDiagnosticCount, 0);
assert.equal(brandedDevelopmentDiagnosticDecision.multiWorldPlanner.candidateContinuationWpr.unvalidatedEvaluatorOutputCount,
  brandedDiagnosticCalls, 'every branded attempt to promote a synthetic receipt is discarded');
assert.equal(brandedDevelopmentDiagnosticDecision.chosenAction.actionId,
  consumerDecisionWithoutContinuationWpr.chosenAction.actionId);
assert.deepEqual(
  brandedDevelopmentDiagnosticDecision.rankedActions.map(row => ({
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
for (const row of brandedDevelopmentDiagnosticDecision.rankedActions) {
  const continuationWpr = row.multiWorld.candidateContinuationWpr;
  assert.equal(continuationWpr.decisionInfluenceAuthorized, false);
  assert.equal(continuationWpr.calibratedDiagnosticCount, 0);
  assert.ok([
    'unvalidated_evaluator_output',
    'no_authentic_receipts_available'
  ].includes(continuationWpr.status),
  'a candidate with no issued receipts may remain unavailable; issued forecasts must be quarantined');
  assert.ok(continuationWpr.dispositions.every(disposition =>
    disposition.status === 'unvalidated_evaluator_output'
      || disposition.status === 'receipt_unavailable'));
  if (continuationWpr.status === 'unvalidated_evaluator_output') {
    assert.ok(continuationWpr.unvalidatedEvaluatorOutputCount > 0);
  } else {
    assert.equal(continuationWpr.unvalidatedEvaluatorOutputCount, 0);
    assert.equal(continuationWpr.evaluatedReceiptCount, 0);
  }
}
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: {
    evaluation: result.evaluation,
    diagnostics: result.diagnostics,
    receiptIssuer: Ensemble
  },
  candidateContinuationWprEvaluator: () => []
}), /candidateContinuationWprEvaluator must return a structured forecast result/,
'a forecast evaluator cannot return an array and have it treated as a structured record');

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
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: rootState,
  actorId,
  legalActions: rootCandidates,
  luckSamples: 0,
  multiWorldEvaluation: {
    evaluation: result.evaluation,
    diagnostics: result.diagnostics,
    receiptIssuer: Ensemble
  },
  candidateContinuationWprEvaluator: () => {
    const error = new Error('simulated receipt binding failure');
    error.code = 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH';
    throw error;
  }
}), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
'a genuine continuation receipt binding error is propagated instead of being hidden as model unavailable');
assert.equal(consumerDecision.multiWorldPlanner.inputEvaluationSchema,
  'veyra.strategic_move.multi_world_policy_evaluation.r558.v3');
assert.equal(consumerDecision.multiWorldPlanner.probabilitiesAssigned, false);
assert.equal(consumerDecision.multiWorldPlanner.continuationReceiptCoverage.issuedReceiptCount,
  result.evaluation.continuationReceiptCoverage.issuedReceiptCount);
assert.ok(rootCandidates.some(action => action.actionId === consumerDecision.chosenAction.actionId),
  'the maintained planner returns one of the exact original caller-supplied legal actions');
assert.equal(consumerDecision.rankedActions.every(row =>
  row.search.status === 'consumed_precomputed_multi_world_rollout_cells'), true);

// The current R824 producer pages its world × policy inventory. A partial
// page must not be interpreted as a complete matrix; the consumer assembler
// retains original WeakMap-branded receipt objects while reconciling pages.
const pageOne = Ensemble.runOpponentPolicyEnsemble({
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
  maxCells: 2,
  maxTotalBranches: 256
});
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
  receiptIssuer: Ensemble
}), error => error.code === 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID',
'planner rejects a page whose claimed branch usage does not match attempted candidate branches');
const incorrectDeferredCount = pageWithScheduleOverrides(pageOne, {
  branchBudgetDeferredCellCount: pageOneSchedule.branchBudgetDeferredCellCount + 1
});
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [incorrectDeferredCount],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  receiptIssuer: Ensemble
}), error => error.code === 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID',
'planner rejects a page whose deferred cells do not reconcile with scheduled cells');
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  receiptIssuer: Ensemble
}), error => error.code === 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID',
'one incomplete producer page cannot be promoted into a complete planner matrix');

const pageTwo = Ensemble.runOpponentPolicyEnsemble({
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
  maxCells: 2,
  maxTotalBranches: 256,
  resumeCursor: pageOne.diagnostics.performance.schedule.nextCursor
});
assert.equal(pageTwo.diagnostics.performance.schedule.exhausted, true);
assert.equal(pageTwo.diagnostics.performance.schedule.nextCursor, null);
assert.equal(pageTwo.evaluation.coverage.gridComplete, false,
  'individual terminal page remains partial until all producer pages are assembled');
let receiptValidationCalls = 0;
const receiptVerifiedCandidateDigests = [];
const countedReceiptIssuer = {
  isSimulatorCreatedContinuationReceipt: receipt =>
    Ensemble.isSimulatorCreatedContinuationReceipt(receipt),
  validateSimulatorCreatedContinuationReceipt: (receipt, expected) => {
    receiptValidationCalls += 1;
    receiptVerifiedCandidateDigests.push({
      candidateHandle: expected.candidateHandle,
      digest: expected.verifiedRootActionSha256
    });
    return Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, expected);
  }
};
const pagedResult = StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne, pageTwo],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  receiptIssuer: countedReceiptIssuer
});
// Assembly validates paging, coverage and same-process capability identity;
// full receipt provenance/root-action validation is deferred to the actual
// planner call, so the O(cells × candidates) pass is not performed twice.
assert.equal(receiptValidationCalls, 0);
assert.equal(pagedResult.evaluation.coverage.gridComplete, true);
assert.equal(pagedResult.evaluation.worldCells.length, 4);
assert.equal(pagedResult.evaluation.continuationReceiptCoverage.expectedReceiptCount,
  4 * rootCandidates.length);
assert.equal(pagedResult.diagnostics.performance.pageCount, 2);
assert.equal(pagedResult.diagnostics.performance.schedule.exhausted, true);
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
assert.equal(receiptValidationCalls,
  pagedResult.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  'the maintained planner validates each original issued receipt exactly once after assembly');
for (const received of receiptVerifiedCandidateDigests) {
  assert.ok(received.candidateHandle.startsWith('candidate:'),
    'receipt validation carries the canonical candidate handle');
  const candidateIndex = Number(received.candidateHandle.slice('candidate:'.length));
  assert.ok(Number.isSafeInteger(candidateIndex)
    && candidateIndex >= 0 && candidateIndex < rootCandidates.length);
  assert.equal(received.digest, runner.hashJson(rootCandidates[candidateIndex]),
    'the producer validator receives the independently computed caller-candidate digest');
}

const alteredAssemblyActions = rootCandidates.map(action => ({ ...action }));
alteredAssemblyActions[0].actionId += ':stale-decision-point';
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne, pageTwo],
  decisionPointIdentity,
  verifiedRootActions: alteredAssemblyActions,
  receiptIssuer: Ensemble
}), error => error.code === 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH',
'page assembly must reject an altered ordered root-candidate set before any receipt evaluation');

assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageTwo, pageOne],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  receiptIssuer: Ensemble
}), error => error.code === 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID',
'out-of-order R824 pages cannot be assembled');
assert.throws(() => StrategicPolicy.assembleStrategicMovePolicyWorldEvaluationPages({
  pages: [pageOne, pageOne, pageTwo],
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  receiptIssuer: Ensemble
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
function expectConsumerRejects(evaluation, diagnostics = result.diagnostics,
  rootActions = rootCandidates, expectedCodes = ['R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
    'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH']) {
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation,
    producerDiagnostics: diagnostics,
    decisionPointIdentity,
    verifiedRootActions: rootActions,
    receiptIssuer: Ensemble
  }), error => expectedCodes.includes(error.code),
  'v3 consumer must reject copied, mismatched or incomplete producer receipts');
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
  ['R824_CONTINUATION_RECEIPT_BINDING_MISMATCH']);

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
  ['R824_CONTINUATION_RECEIPT_BINDING_MISMATCH']);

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
  receiptIssuer: Ensemble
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
  result.diagnostics, rootCandidates, ['R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED']);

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
  result.diagnostics, rootCandidates, ['R824_CONTINUATION_RECEIPT_BINDING_MISMATCH']);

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
    ['R824_CONTINUATION_RECEIPT_BINDING_MISMATCH']);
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
  ['R824_CONTINUATION_RECEIPT_BINDING_MISMATCH']);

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

const incompleteCoverage = {
  ...result.evaluation,
  continuationReceiptCoverage: {
    ...result.evaluation.continuationReceiptCoverage,
    issuedReceiptCount: result.evaluation.continuationReceiptCoverage.issuedReceiptCount + 1
  }
};
assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
  evaluation: incompleteCoverage,
  producerDiagnostics: result.diagnostics,
  decisionPointIdentity,
  verifiedRootActions: rootCandidates,
  receiptIssuer: Ensemble
}), /continuation receipt coverage does not reconcile/,
'incomplete issued/unavailable coverage must fail before candidate ranking');

console.log('R558 v3 receipt consumer integration passed: authentic R824-issued objects join the maintained planner; copies, swaps, source/rollout substitutions and incomplete coverage fail closed. Synthetic-only evidence; no WPR continuation score or live authorization.');
