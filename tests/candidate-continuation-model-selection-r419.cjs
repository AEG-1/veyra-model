'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

// Engine source modules use the bundler's module-ID resolver. Provide the same
// repository-root mapping in this standalone Node contract test so the exact
// maintained sources can be exercised without requiring a generated bundle.
if (typeof global.__nativeRequire !== 'function') {
  global.__nativeRequire = require;
}
if (typeof global.nativeRequire !== 'function') {
  global.nativeRequire = require;
}
if (typeof global.__require !== 'function') {
  const repositoryRoot = path.resolve(__dirname, '..');
  global.__require = moduleId => {
    if (typeof moduleId !== 'string' || !moduleId.trim()
        || path.isAbsolute(moduleId) || moduleId.split(/[\\/]/).includes('..')) {
      throw new TypeError('Engine module IDs must be repository-relative paths');
    }
    return require(path.join(repositoryRoot, moduleId));
  };
}
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const ContinuationModel = require('../training/wpr/candidate_continuation_wpr_model.js');
const ContinuationFeatures = require('../src/strategy/candidate_continuation_feature_provider.js');
const WprInference = global.__require('src/strategy/wpr_model_inference.js');
const SelfPlay = require('../training/pipeline/engine_selfplay_runner.js');
const headlessApi = require('../dist/veyra-headless-runtime-r508.cjs');
const R824Ensemble = global.__require('src/strategy/opponent_policy_ensemble.js');
const R173Runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const SkillRules = global.__require('src/core/skill_rules.js');
const LiveHypothesis = global.__require('src/strategy/live_hypothesis_decision.js');
const MechanicsR824 = global.__require('src/strategy/strategic_mechanics_r824_continuation_consumer.js');
const CandidateContinuationMatrix =
  require('../training/wpr/candidate_continuation_forecast_matrix.js');

// Training-row admission relies on a statically registered, exact-source
// feature provider. Exercise the production resolver (not a test-injected
// callback) so the row builder cannot retain a dangling runner API.
const registeredContinuationProvider =
  SelfPlay.resolveRegisteredCandidateContinuationFeatureProvider();
assert.equal(registeredContinuationProvider.id, ContinuationFeatures.FEATURE_PROVIDER_ID);
assert.equal(registeredContinuationProvider.provider,
  ContinuationFeatures.buildCandidateContinuationFeatures);
assert.equal(registeredContinuationProvider.version, ContinuationFeatures.FEATURE_PROVIDER_VERSION);
assert.equal(registeredContinuationProvider.schema, ContinuationFeatures.FEATURE_SCHEMA);
assert.match(registeredContinuationProvider.sourceSha256, /^[a-f0-9]{64}$/,
  'the registered provider must retain its exact static source identity');
assert.deepEqual(registeredContinuationProvider.featureNames, ContinuationFeatures.FEATURE_NAMES);
const registeredContinuationIdentity =
  ContinuationFeatures.createCandidateContinuationFeatureProviderIdentity({
    sourceSha256: registeredContinuationProvider.sourceSha256
  });
assert.equal(registeredContinuationIdentity.configSha256, registeredContinuationProvider.configSha256,
  'registered config digest must match provider-authored identity');
assert.equal(SelfPlay.resolveRegisteredCandidateContinuationFeatureProvider('not-registered'), null);

// Candidate-continuation row admission reuses the WPR subsystem's safe data
// snapshot and finite-vector primitives. Keep these utilities available as
// maintained exports rather than relying on inaccessible module internals.
assert.equal(typeof WprInference.immutableSnapshot, 'function');
assert.equal(typeof WprInference.finiteVector, 'function');
const candidateContinuationSnapshot = WprInference.immutableSnapshot({
  features: { signal: 0 },
  source: ['same-process']
});
assert.ok(Object.isFrozen(candidateContinuationSnapshot));
assert.ok(Object.isFrozen(candidateContinuationSnapshot.features));
assert.deepEqual(WprInference.finiteVector({ signal: 0 }, ['signal']), [0]);
assert.throws(() => WprInference.finiteVector({ signal: NaN }, ['signal']),
  error => error?.code === 'WPR_RUNTIME_FEATURE_INVALID');

// Exercise the real candidate-continuation row-admission contract against a
// full-identity R419 v2 source population. This catches both dangling runner
// resolver exports and accidental routing through the older v1 inference
// population contract before any fit or inference can be considered.
const CandidateContinuationRows = require('../training/wpr/candidate_continuation_training_rows.js');
const R419Population = require('../training/wpr/engine_selfplay_wpr_population.js');
const EngineSimulatorIdentity = require('../src/strategy/engine_simulator_identity.js');
const { sha256Hex, stable } = require('../src/core/sha256.js');
const simulatorIdentity = EngineSimulatorIdentity.getSimulatorIdentity();
const basePopulation = R419Population.validatePopulationDomain({
  schema: 'veyra.wpr.population_domain.r419.v2',
  populationId: 'engine_vs_defense_ai',
  matchMode: '1v1',
  sourceKind: 'engine_simulator',
  labelSource: 'engine_terminal_outcome',
  seedProtocol: 'deterministic_no_luck',
  policyId: 'r419-continuation-contract-candidate',
  policyVersion: '1.0.0',
  policyConfigSha256: '1'.repeat(64),
  simulatorVersion: simulatorIdentity.version,
  simulatorIdentity,
  simulatorIdentitySha256: sha256Hex(stable(simulatorIdentity)),
  opponentPolicyId: 'r419-continuation-contract-opponent',
  opponentPolicyVersion: '1.0.0',
  opponentPolicyConfigSha256: '2'.repeat(64),
  teammatePolicyId: null,
  teammatePolicyVersion: null,
  teammatePolicyConfigSha256: null,
  controllerCounts: {
    ally: { engine: 1, gameAi: 0, player: 0 },
    enemy: { engine: 0, gameAi: 1, player: 0 }
  },
  startingAliveCounts: { ally: 1, enemy: 1 }
});
const continuationFeatureIdentitySha256 = sha256Hex(stable(registeredContinuationIdentity));
const continuationPopulation = R419Population.validateCandidateContinuationPopulationContract({
  schema: R419Population.CANDIDATE_CONTINUATION_POPULATION_SCHEMA,
  target: 'policy_side_win_conditional_on_non_draw_at_candidate_continuation',
  labelSource: 'r824_same_process_simulator_terminal_state_outcome',
  drawTreatment: 'excluded_from_binary_fit_and_binary_metrics',
  receiptSchema: 'veyra.strategic_move.candidate_continuation_receipt.r824.v3',
  rootActionSemantics: 'exogenous_verified_candidate_not_policy_selected',
  targetPolicySemantics: 'controlled_actor_continuation_policy_after_root_action',
  policyIdentitySource: 'r824_rollout_configuration.continuationPolicyIdentity',
  basePopulationContract: basePopulation.contract,
  basePopulationContractSha256: basePopulation.sha256,
  featureProviderIdentity: registeredContinuationIdentity,
  featureProviderIdentitySha256: continuationFeatureIdentitySha256,
  featureNames: registeredContinuationProvider.featureNames,
  utilityEvaluatorIdentity: {
    id: 'r824-known-terminal-outcome-utility',
    version: 'v1',
    configSha256: R173Runner.hashJson(R173Runner.TERMINAL_UTILITY_SCALE),
    sourceSha256: R173Runner.terminalUtilityEvaluatorSourceSha256
  },
  rolloutConfigurationSha256: '4'.repeat(64),
  branchGrouping: 'source_match_cluster_shared_across_candidate_branches_and_roots',
  minimumIndependentMatchClusters: 5
});
assert.equal(continuationPopulation.contract.utilityEvaluatorIdentity.sourceSha256,
  R173Runner.terminalUtilityEvaluatorSourceSha256,
  'R419 v4 must bind the exact maintained R173 terminal utility implementation');
assert.throws(() => R419Population.validateCandidateContinuationPopulationContract({
  ...continuationPopulation.contract,
  utilityEvaluatorIdentity: {
    id: continuationPopulation.contract.utilityEvaluatorIdentity.id,
    version: continuationPopulation.contract.utilityEvaluatorIdentity.version,
    configSha256: continuationPopulation.contract.utilityEvaluatorIdentity.configSha256
  }
}), error => error.code === 'WPR_CONTINUATION_CONTRACT_INVALID',
'R419 v4 rejects the prior source-unbound three-field utility identity');
const admittedContinuationContract = CandidateContinuationRows.validateCandidateContinuationTrainingContract({
  populationContract: continuationPopulation.contract,
  featureProvider: registeredContinuationProvider.provider,
  featureProviderIdentity: registeredContinuationIdentity,
  featureProviderIdentitySha256: continuationFeatureIdentitySha256,
  featureNames: registeredContinuationProvider.featureNames
});
assert.equal(admittedContinuationContract.basePopulation.identityBound, true);
assert.equal(admittedContinuationContract.basePopulation.contract.schema,
  'veyra.wpr.population_domain.r419.v2');
assert.equal(admittedContinuationContract.featureProviderIdentitySha256,
  continuationFeatureIdentitySha256);
assert.deepEqual(admittedContinuationContract.featureNames, ContinuationFeatures.FEATURE_NAMES);
assert.throws(() => CandidateContinuationRows.validateCandidateContinuationTrainingContract({
  populationContract: {
    ...continuationPopulation.contract,
    basePopulationContractSha256: '0'.repeat(64)
  },
  featureProvider: registeredContinuationProvider.provider,
  featureProviderIdentity: registeredContinuationIdentity,
  featureProviderIdentitySha256: continuationFeatureIdentitySha256,
  featureNames: registeredContinuationProvider.featureNames
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH',
'candidate-continuation row admission rejects a tampered full-identity base-population digest');


// Issue an authentic same-process R824 synthetic receipt and pass it through
// the maintained row builder. The receipt must be refused at the explicit
// synthetic-evidence boundary; a caller-shaped receipt is not sufficient.
// Positive row creation remains reserved for source-materialized #823 worlds.
const R824_FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R824 fixture; not source legality, source-world identity or WPR training evidence';
const R824_ROOT_ACTOR_ID = 'ally-paladin-1';
const R824_ROOT_SKILL = 'Slash';
const R824_RESPONSE_SKILL = 'Judgment Bash';
function makeR824FixtureFighter(id, side, position, attackEquipment, hp, defenseCore = 5) {
  const unit = headlessApi.effects.makeCombatant({
    id, side, class: 'Paladin', position, hp, maxHP: Math.max(100, hp),
    shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
    resource: 100, resourceMax: 100, armorPenBuff: 0, critChance: 0,
    critMultiplier: 1, retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, attackCore: 10000, attackEquipment,
    petAttackContribution: 0, defenseCore, defenseEquipment: 0,
    petDefenseContribution: 0, petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}
function makeR824SyntheticScenario(scenarioId, enemyAttackEquipment, enemyHpOffset) {
  const initialState = [];
  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    const allyId = 'ally-paladin-' + position;
    const enemyId = 'enemy-paladin-' + position;
    const allyHp = position === 1 ? 75000 : position === 2 ? 100 : 0;
    const enemyHp = position === 1 ? 5000
      : position <= 3 ? 100 + position * 10 + enemyHpOffset : 0;
    const enemyDefenseCore = position <= 3 ? 12500 : 5;
    initialState.push(makeR824FixtureFighter(allyId, 'ally', position, 0, allyHp));
    initialState.push(makeR824FixtureFighter(
      enemyId, 'enemy', position, enemyAttackEquipment, enemyHp, enemyDefenseCore
    ));
    initiativeOrder.push(allyId, enemyId);
  }
  return {
    scenarioId,
    sourceMatchId: 'r419-synthetic-source-match-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82401 + enemyAttackEquipment + enemyHpOffset,
    initialActorId: R824_ROOT_ACTOR_ID,
    initiativeOrder,
    initialStateCluster: 'r419-synthetic-cluster',
    syntheticOnly: true,
    initialState
  };
}
const r824SyntheticScenarios = [
  makeR824SyntheticScenario('r419-r824-standard', 0, 0),
  makeR824SyntheticScenario('r419-r824-heavy', 350, 75)
];
const declaredAttackSkills = R173Runner.listCatalogAttackSkills('Paladin');
const declaredNativeSkills = R173Runner.listCatalogNativeActionSkills('Paladin');
assert.ok(declaredAttackSkills.includes(R824_ROOT_SKILL));
assert.ok(declaredAttackSkills.includes(R824_RESPONSE_SKILL));
const excludedNativeSkills = declaredNativeSkills.map(skillName => ({
  skillName,
  status: 'excluded',
  reasonCode: 'R419_SYNTHETIC_FIXTURE_NATIVE_ACTION_EXCLUSION',
  reason: 'The focused receipt fixture exercises an exact attack-only candidate contract.',
  evidence: R824_FIXTURE_EVIDENCE
}));
function r824SyntheticLegalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R419 synthetic R824 fixture received an unknown actor');
  const eligibleTargetIds = roster.filter(unit => unit.slotVacant !== true
    && unit.side !== actor.side && unit.alive === true && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const eligibleSet = new Set(eligibleTargetIds);
  const actionSkill = String(currentActorId) === R824_ROOT_ACTOR_ID
    ? R824_ROOT_SKILL : R824_RESPONSE_SKILL;
  const excludedSkills = declaredAttackSkills.filter(skillName => skillName !== actionSkill)
    .map(skillName => ({
      skillName, status: 'excluded',
      reasonCode: 'R419_SYNTHETIC_FIXTURE_SKILL_SCOPE',
      reason: 'Each synthetic actor receives one explicit attack slot.',
      evidence: R824_FIXTURE_EVIDENCE
    }));
  const actions = eligibleTargetIds.map(targetId => ({
    actionId: 'r419-r824:' + String(currentActorId) + ':' + targetId,
    actorId: String(currentActorId),
    skill: actionSkill,
    kind: 'atk',
    targetId,
    turnBonus: 1,
    ...(actionSkill === R824_RESPONSE_SKILL ? {
      tokenTransition: {
        cost: 5,
        gain: 0,
        max: actor.tokensMax,
        costPhase: 'after_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      },
      tokenTransitionEvidence: R824_FIXTURE_EVIDENCE
    } : {})
  }));
  return {
    complete: true,
    evidence: R824_FIXTURE_EVIDENCE,
    coverage: {
      evaluatedUnitIds: roster.map(unit => String(unit.id)),
      eligibleTargetIds,
      excludedUnits: roster.filter(unit => !eligibleSet.has(String(unit.id))).map(unit => ({
        unitId: String(unit.id),
        reason: 'same_side_or_defeated',
        evidence: R824_FIXTURE_EVIDENCE
      })),
      declaredSkillNames: declaredAttackSkills,
      skillNames: [actionSkill],
      excludedSkills,
      unresolvedSkills: [],
      declaredNativeActionNames: declaredNativeSkills,
      nativeActionNames: [],
      excludedNativeActions: structuredClone(excludedNativeSkills),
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
const r824RootProvided = r824SyntheticLegalActionsProvider(
  structuredClone(r824SyntheticScenarios[0].initialState),
  R824_ROOT_ACTOR_ID,
  { scenarioId: r824SyntheticScenarios[0].scenarioId, phase: 'r419_root_preflight' }
);
const r824RootActions = R173Runner.validateActionSet(
  r824SyntheticScenarios[0].initialState, R824_ROOT_ACTOR_ID, r824RootProvided
);
assert.ok(r824RootActions.length >= 1);
assert.ok(r824RootActions.every(action => action.skill === R824_ROOT_SKILL));
const r824DecisionPoint = {
  schema: R824Ensemble.DECISION_POINT_SCHEMA,
  actorId: R824_ROOT_ACTOR_ID,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: R173Runner.hashJson(r824SyntheticScenarios[0].initialState),
  candidateSetSha256: R173Runner.hashJson(r824RootActions),
  candidateCount: r824RootActions.length
};
const r824BeliefProviderIdentity = {
  id: 'r419-synthetic-r824-belief',
  version: '1.0.0',
  configSha256: '5'.repeat(64),
  sourceSha256: '6'.repeat(64)
};
const r824LegalActionProviderIdentity = {
  id: 'r419-synthetic-r824-legal-actions',
  version: '1.0.0',
  configSha256: R173Runner.hashJson({
    schema: 'r419.synthetic.legal_actions.v1', evidence: R824_FIXTURE_EVIDENCE
  })
};
function createR824FixturePolicy(id, seed, targetType) {
  return R824Ensemble.createR376OpponentPolicyDescriptor({
    id, version: 'r376-r419-synthetic-receipt-v1', seed,
    defaultProfile: { rotationSlots: [R824_RESPONSE_SKILL], targetType }
  });
}
const r824OpponentPolicies = [
  createR824FixturePolicy('r419-synthetic-opponent-low', 82461, 'st_low'),
  createR824FixturePolicy('r419-synthetic-opponent-high', 82462, 'st_high')
];
const r824ContinuationPolicy = createR824FixturePolicy(
  'r419-synthetic-controlled-continuation', 82463, 'st_low'
);
const r824SyntheticResult = R824Ensemble.runOpponentPolicyEnsemble({
  worlds: r824SyntheticScenarios.map((scenario, index) => ({
    worldId: 'r419-synthetic-world-' + index,
    scenario,
    evidenceClass: 'simulator_assumption',
    evidenceRef: 'fixture://r419/r824/world/' + index,
    evidenceSha256: (index === 0 ? '7' : '8').repeat(64)
  })),
  opponentPolicies: r824OpponentPolicies,
  legalActionsProvider: r824SyntheticLegalActionsProvider,
  verifiedRootLegalActions: r824RootActions,
  verifiedRootCandidateSetSha256: r824DecisionPoint.candidateSetSha256,
  legalActionProviderIdentity: r824LegalActionProviderIdentity,
  beliefProviderIdentity: r824BeliefProviderIdentity,
  decisionPointIdentity: r824DecisionPoint,
  worldInventory: { complete: false },
  continuationPolicy: 'actor_observable_policy',
  actorObservableContinuationPolicy: r824ContinuationPolicy,
  perspectiveSide: 'ally',
  searchPlies: 4,
  nodeBudget: 1500,
  horizonPlies: 32,
  maxCandidates: 32,
  maxCells: 4,
  maxTotalBranches: 256
});
const authenticSyntheticContinuationReceipt =
  r824SyntheticResult.evaluation.worldCells.flatMap(cell => cell.candidateOutcomes)
    .map(row => row.continuationReceipt).find(Boolean);
assert.ok(authenticSyntheticContinuationReceipt,
  'the maintained R824 simulator fixture must issue a same-actor continuation receipt');
assert.equal(authenticSyntheticContinuationReceipt.syntheticOnly, true);
assert.equal(authenticSyntheticContinuationReceipt.sourceWorldIdentity.evidenceClass, 'simulator_assumption');
assert.equal(R824Ensemble.isSimulatorCreatedContinuationReceipt(authenticSyntheticContinuationReceipt), true);
assert.equal(typeof R824Ensemble.validateSimulatorCreatedContinuationReceipt, 'function');
const verifiedSyntheticContinuationReceipt =
  R824Ensemble.validateSimulatorCreatedContinuationReceipt(authenticSyntheticContinuationReceipt, {});
assert.equal(verifiedSyntheticContinuationReceipt, authenticSyntheticContinuationReceipt,
  'the Node-only R824 validator must preserve the original same-process receipt identity');
assert.equal(verifiedSyntheticContinuationReceipt.schema,
  authenticSyntheticContinuationReceipt.schema);
assert.equal(verifiedSyntheticContinuationReceipt.terminalOutcome.outcome,
  authenticSyntheticContinuationReceipt.terminalOutcome.outcome);
assert.equal(verifiedSyntheticContinuationReceipt.terminalOutcome.rootActorSide,
  authenticSyntheticContinuationReceipt.rootDecisionPointIdentity.side);
assert.equal(verifiedSyntheticContinuationReceipt.sourceWorldIdentity.evidenceClass, 'simulator_assumption');

// Separate complete-grid fixture: one nonlethal Brand of Guilt root candidate,
// two synthetic state worlds and two distinct R376 opponent policies. The
// maintained R824 integration test already establishes this exact lifecycle:
// one opponent response, same-actor Power Slash continuation, then terminal.
// Reuse that Engine action/turn shape so the receipt matrix is complete without
// manufacturing any receipt or relaxing R824's terminal/continuation contract.
const R824_MATRIX_CASTER_ID = 'r419-matrix-inquisitor';
const R824_MATRIX_TARGET_ID = 'r419-matrix-paladin';
const R824_MATRIX_EVIDENCE =
  'TEST-ONLY synthetic R419 matrix fixture; not source legality or WPR training evidence';
function makeR824MatrixCombatant({
  id, side, className, hp, attackCore, attackEquipment = 0, defenseCore
}) {
  const unit = headlessApi.effects.makeCombatant({
    id, side, class: className, position: 1, hp, maxHP: hp, shield: 0,
    tokens: 100, tokensMax: 100,
    advancedResourceName: className === 'Inquisitor' ? 'Zeal' : 'Oath',
    resource: 0, resourceMax: 100, armorPenBuff: 0,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0,
    attackCore, attackEquipment, petAttackContribution: 0,
    defenseCore, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
  });
  unit.position = 1;
  return unit;
}
function makeR824MatrixScenario(scenarioId, enemyAttackEquipment, enemyDefenseCore) {
  return {
    scenarioId,
    sourceMatchId: 'r419-synthetic-matrix-source-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 84100 + enemyAttackEquipment + enemyDefenseCore,
    initialActorId: R824_MATRIX_CASTER_ID,
    initiativeOrder: [R824_MATRIX_CASTER_ID, R824_MATRIX_TARGET_ID],
    initialStateCluster: 'r419-synthetic-matrix-brand-guilt-cluster',
    syntheticOnly: true,
    initialState: [
      makeR824MatrixCombatant({
        id: R824_MATRIX_CASTER_ID, side: 'ally', className: 'Inquisitor',
        hp: 100000, attackCore: 600, defenseCore: 5
      }),
      makeR824MatrixCombatant({
        id: R824_MATRIX_TARGET_ID, side: 'enemy', className: 'Paladin',
        hp: 1000, attackCore: 1, attackEquipment: enemyAttackEquipment,
        defenseCore: enemyDefenseCore
      })
    ]
  };
}
const r824MatrixScenarios = [
  makeR824MatrixScenario('r419-matrix-standard', 0, 1000),
  makeR824MatrixScenario('r419-matrix-higher-defense', 25, 1200)
];
function r824MatrixLegalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R419 matrix fixture received an unknown actor');
  const eligibleTargetIds = roster.filter(unit => unit.slotVacant !== true
    && unit.side !== actor.side && unit.alive === true && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const eligibleSet = new Set(eligibleTargetIds);
  const activeSkills = String(currentActorId) === R824_MATRIX_CASTER_ID
    ? (Number(context.ply || 0) === 0 ? ['Brand of Guilt'] : ['Power Slash'])
    : String(currentActorId) === R824_MATRIX_TARGET_ID
      ? ['Judgment Bash', 'Slash'] : null;
  if (!activeSkills) throw new Error('R419 matrix fixture received an unexpected actor');
  const declaredSkillNames = R173Runner.listCatalogAttackSkills(actor.class);
  const declaredNativeActionNames = R173Runner.listCatalogNativeActionSkills(actor.class);
  for (const skillName of activeSkills) {
    if (!declaredSkillNames.includes(skillName)) {
      throw new Error('R419 matrix fixture skill is not in the actor catalog: ' + skillName);
    }
  }
  const activeSkillSet = new Set(activeSkills);
  const excludedSkills = declaredSkillNames.filter(name => !activeSkillSet.has(name)).map(skillName => ({
    skillName, status: 'excluded',
    reasonCode: 'r419_matrix_fixture_inventory_exclusion',
    reason: 'This synthetic duel exposes only its declared attack slots.',
    evidence: R824_MATRIX_EVIDENCE
  }));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName, status: 'excluded',
    reasonCode: 'r419_matrix_fixture_native_action_exclusion',
    reason: 'This synthetic duel does not declare native support actions.',
    evidence: R824_MATRIX_EVIDENCE
  }));
  const actions = [];
  for (const skillName of activeSkills) {
    const skill = SkillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r419-matrix:' + currentActorId + ':' + skillName + ':' + targetId,
        actorId: String(currentActorId), skill: skillName, kind: 'atk', targetId, turnBonus: 1
      };
      if (skill.cost > 0) {
        action.tokenTransition = {
          cost: skill.cost, gain: 0, max: actor.tokensMax,
          costPhase: 'after_action', gainPhase: 'after_action', gainOnlyIfActorAlive: true
        };
        action.tokenTransitionEvidence = R824_MATRIX_EVIDENCE;
      }
      actions.push(action);
    }
  }
  return {
    complete: true,
    evidence: R824_MATRIX_EVIDENCE,
    coverage: {
      evaluatedUnitIds: roster.map(unit => String(unit.id)),
      eligibleTargetIds,
      excludedUnits: roster.filter(unit => !eligibleSet.has(String(unit.id))).map(unit => ({
        unitId: String(unit.id),
        reason: unit.side === actor.side ? 'same_side_not_attackable' : 'defeated_target',
        evidence: R824_MATRIX_EVIDENCE
      })),
      declaredSkillNames, skillNames: activeSkills, excludedSkills, unresolvedSkills: [],
      declaredNativeActionNames, nativeActionNames: [], excludedNativeActions,
      unresolvedNativeActions: [], nativeActionTargetCoverage: [],
      actionSetCompleteness: 'complete', trainingEligible: false,
      winProbabilityEligible: false, fixtureQualification: 'synthetic_test_only'
    },
    actions
  };
}
const r824MatrixRootProvided = r824MatrixLegalActionsProvider(
  structuredClone(r824MatrixScenarios[0].initialState),
  R824_MATRIX_CASTER_ID,
  { scenarioId: r824MatrixScenarios[0].scenarioId, phase: 'r419_matrix_root_preflight', ply: 0 }
);
const r824MatrixRootActions = R173Runner.validateActionSet(
  r824MatrixScenarios[0].initialState, R824_MATRIX_CASTER_ID, r824MatrixRootProvided
);
assert.equal(r824MatrixRootActions.length, 1);
assert.equal(r824MatrixRootActions[0].skill, 'Brand of Guilt');
const r824MatrixDecisionPoint = {
  schema: R824Ensemble.DECISION_POINT_SCHEMA,
  actorId: R824_MATRIX_CASTER_ID,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: R173Runner.hashJson(r824MatrixScenarios[0].initialState),
  candidateSetSha256: R173Runner.hashJson(r824MatrixRootActions),
  candidateCount: r824MatrixRootActions.length
};
const r824MatrixLegalActionProviderIdentity = {
  id: 'r419-matrix-synthetic-legal-actions',
  version: 'v1',
  configSha256: R173Runner.hashJson({
    id: 'r419-matrix-synthetic-legal-actions',
    rootSkill: 'Brand of Guilt',
    continuationSkill: 'Power Slash',
    responderSkills: ['Judgment Bash', 'Slash'],
    fixtureEvidence: R824_MATRIX_EVIDENCE
  })
};
const r824MatrixBeliefProviderIdentity = {
  id: 'r419-matrix-synthetic-opponent-worlds',
  version: 'v1',
  configSha256: 'c'.repeat(64),
  sourceSha256: 'd'.repeat(64)
};
const r824MatrixOpponentPolicies = [
  R824Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r419-matrix-response-judgment-bash',
    version: 'r376-r419-matrix-v1',
    seed: 82462,
    defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
  }),
  R824Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r419-matrix-response-slash',
    version: 'r376-r419-matrix-v1',
    seed: 82463,
    defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
  })
];
assert.notEqual(r824MatrixOpponentPolicies[0].configSha256, r824MatrixOpponentPolicies[1].configSha256);
const r824MatrixSyntheticResult = R824Ensemble.runOpponentPolicyEnsemble({
  worlds: r824MatrixScenarios.map((scenario, index) => ({
    worldId: 'r419-matrix-world-' + String(index),
    scenario,
    evidenceClass: 'simulator_assumption',
    evidenceRef: 'fixture://r419/matrix/world/' + String(index),
    evidenceSha256: (index === 0 ? '9' : 'a').repeat(64)
  })),
  opponentPolicies: r824MatrixOpponentPolicies,
  legalActionsProvider: r824MatrixLegalActionsProvider,
  verifiedRootLegalActions: r824MatrixRootActions,
  verifiedRootCandidateSetSha256: r824MatrixDecisionPoint.candidateSetSha256,
  legalActionProviderIdentity: r824MatrixLegalActionProviderIdentity,
  beliefProviderIdentity: r824MatrixBeliefProviderIdentity,
  decisionPointIdentity: r824MatrixDecisionPoint,
  worldInventory: { complete: false },
  continuationPolicy: 'material_baseline',
  horizonPlies: 32,
  maxCandidates: 1,
  maxCells: 4,
  maxTotalBranches: 4
});
assert.equal(r824MatrixSyntheticResult.evaluation.coverage.gridComplete, true,
  'R824 matrix grid must be complete: ' + JSON.stringify({
    coverage: r824MatrixSyntheticResult.evaluation.coverage,
    cells: r824MatrixSyntheticResult.diagnostics.cells
  }));
assert.equal(r824MatrixSyntheticResult.evaluation.continuationReceiptCoverage.complete, true,
  'every one-candidate matrix cell must issue its own exact R824 v3 receipt');
assert.equal(r824MatrixSyntheticResult.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4);
assert.equal(r824MatrixSyntheticResult.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);


assert.equal(verifiedSyntheticContinuationReceipt.sourceWorldIdentity.evidenceClass, 'simulator_assumption');
assert.equal(typeof WprInference.validateCandidateContinuationReceipt, 'undefined',
  'the browser/shared WPR inference façade must not own simulator receipt validation');
assert.equal(typeof WprInference.runOpponentPolicyEnsembleWithCandidateSetBinding, 'undefined',
  'the WPR façade exposes no R824 producer');
assert.throws(() => R824Ensemble.validateSimulatorCreatedContinuationReceipt(
  structuredClone(authenticSyntheticContinuationReceipt), {}
), error => error.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
'the Node-only validator rejects a cloned receipt without the same-process capability');

// The R824→R419 matrix consumer accepts only the maintained R824 strategic
// consumer schema. This fixture reuses authentic same-process issuer receipts
// from the existing synthetic simulator grid; it must authenticate and count
// them, but withhold every forecast because the world provenance is synthetic.
function makeCandidateContinuationMatrixFixture() {
  const evaluation = r824MatrixSyntheticResult.evaluation;
  const decisionPoint = evaluation.decisionPoint;
  const candidateCount = decisionPoint.candidateCount;
  const orderedCandidateExecutionIdentitySha256s = r824MatrixRootActions.map(action =>
    R173Runner.hashJson({
      schema: 'veyra.r824.root_candidate_execution_identity.v1',
      executionKey: R173Runner.counterfactualActionExecutionKey(action)
    })
  );
  const candidateSetBindingPayload = {
    schema: R824Ensemble.ROOT_CANDIDATE_SET_BINDING_SCHEMA,
    decisionPointSha256: R173Runner.hashJson(decisionPoint),
    candidateSetSha256: decisionPoint.candidateSetSha256,
    candidateCount,
    orderedCandidateExecutionIdentitySha256s
  };
  const candidateSetBinding = {
    ...candidateSetBindingPayload,
    bindingSha256: R173Runner.hashJson(candidateSetBindingPayload)
  };
  const matrixCells = evaluation.worldCells.map(cell => ({
    worldId: cell.worldId,
    worldStateSha256: cell.worldStateSha256,
    knownnessSha256: cell.knownnessSha256,
    opponentPolicyIdentity: cell.opponentPolicyIdentity,
    status: 'complete',
    candidateOutcomes: cell.candidateOutcomes.map((row, candidateIndex) => ({
      candidateIndex,
      candidateHandle: row.candidateHandle,
      utility: row.utility,
      completedPlies: row.completedPlies,
      continuationReceiptStatus: row.continuationReceiptStatus,
      receiptAvailable: row.continuationReceiptStatus === 'issued'
        && row.continuationReceipt != null,
      continuationReceipt: row.continuationReceipt ?? null
    }))
  }));
  const bindingCells = evaluation.worldCells.map(cell => ({
    worldId: cell.worldId,
    opponentPolicyIdentity: cell.opponentPolicyIdentity,
    cellSha256: R173Runner.hashJson(cell),
    candidateSetBindingSha256: candidateSetBinding.bindingSha256,
    candidateRows: cell.candidateOutcomes.map((row, candidateIndex) => ({
      candidateIndex,
      candidateHandle: row.candidateHandle,
      candidateExecutionIdentitySha256:
        orderedCandidateExecutionIdentitySha256s[candidateIndex],
      candidateOutcomeSha256: R173Runner.hashJson(row)
    }))
  }));
  const envelopePayload = {
    schema: R824Ensemble.CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA,
    evaluationSchema: evaluation.schema,
    decisionPointSha256: R173Runner.hashJson(decisionPoint),
    worldInventorySha256: R173Runner.hashJson(evaluation.worldInventory),
    evaluationCoverageSha256: R173Runner.hashJson({
      coverage: evaluation.coverage,
      continuationReceiptCoverage: evaluation.continuationReceiptCoverage
    }),
    candidateSetBinding,
    cells: bindingCells
  };
  const candidateSetBindingReceipt = {
    ...envelopePayload,
    envelopeSha256: R173Runner.hashJson(envelopePayload)
  };
  const rankedCandidates = r824MatrixRootActions.map((action, index) => ({
    candidateHandle: 'union-candidate:' + String(index),
    executionKey: LiveHypothesis.candidateExecutionIdentity(action)
  }));
  return {
    schema: MechanicsR824.RESULT_SCHEMA,
    status: 'conditional_mechanics_actor_state_and_policy_analysis',
    actorId: decisionPoint.actorId,
    ranking: { rankedCandidates },
    worldPolicyEvaluations: [{
      scenarioId: 'r419-synthetic-mechanics-world',
      status: 'withheld_policy_diversity_fixture',
      decisionPointIdentity: decisionPoint,
      matrix: {
        gridComplete: evaluation.coverage.gridComplete,
        receiptGridComplete: evaluation.continuationReceiptCoverage.complete,
        recommendationWithheldReasonCode: 'R824_FIXTURE_POLICY_DIVERSITY_WITHHELD',
        expectedCellCount: evaluation.coverage.expectedCellCount,
        completedCellCount: evaluation.coverage.completedCellCount,
        continuationReceiptCoverage: evaluation.continuationReceiptCoverage,
        worldInventoryCoverage: {
          complete: evaluation.worldInventory.complete,
          scope: evaluation.worldInventory.complete
            ? 'declared_complete_inventory' : 'declared_subset_only',
          completenessEvidenceRef: evaluation.worldInventory.complete
            ? evaluation.worldInventory.completenessEvidenceRef : null,
          completenessEvidenceSha256: evaluation.worldInventory.complete
            ? evaluation.worldInventory.completenessEvidenceSha256 : null
        },
        cells: matrixCells
      },
      candidateSetBindingReceipt
    }],
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false
  };
}
function replaceMatrixFixtureCell(result, cellIndex, transform) {
  const diagnostic = result.worldPolicyEvaluations[0];
  const cells = diagnostic.matrix.cells.slice();
  cells[cellIndex] = transform(cells[cellIndex]);
  return {
    ...result,
    worldPolicyEvaluations: [{
      ...diagnostic,
      matrix: { ...diagnostic.matrix, cells }
    }]
  };
}
const syntheticMatrixInput = makeCandidateContinuationMatrixFixture();
assert.ok(syntheticMatrixInput.worldPolicyEvaluations[0].matrix.cells.every(cell =>
  cell.status === 'complete'
), 'the fixture must match the maintained complete diagnostics-cell projection');
const syntheticMatrix = CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
  r824Result: syntheticMatrixInput,
  modelBundles: []
});
assert.equal(syntheticMatrix.schema, CandidateContinuationMatrix.RESULT_SCHEMA);
assert.equal(syntheticMatrix.status, 'withheld');
assert.ok(syntheticMatrix.reasonCodes.includes('synthetic_or_unbound_source_world_evidence'),
  'authentic same-process synthetic receipts remain explicitly ineligible for forecasts; actual reasons: '
    + JSON.stringify(syntheticMatrix.reasonCodes));
assert.ok(syntheticMatrix.reasonCodes.includes('WPR_CONTINUATION_MATRIX_MODEL_BUNDLE_SET_MISMATCH'),
  'the exact per-opponent-policy calibrated model bundle set is mandatory');
assert.equal(syntheticMatrix.forecasts.length, 0,
  'synthetic-only R824 receipts never produce a calibrated forecast');
assert.equal(syntheticMatrix.coverage.completedForecastCount, 0);
assert.equal(syntheticMatrix.coverage.expectedForecastCount,
  r824MatrixSyntheticResult.evaluation.coverage.expectedCellCount
    * r824MatrixDecisionPoint.candidateCount);
assert.equal(syntheticMatrix.coverage.authenticatedReceiptCount,
  syntheticMatrix.coverage.expectedForecastCount,
  'the consumer distinguishes authenticated-but-synthetic receipts from missing or forged receipts');
assert.equal(syntheticMatrix.scenarioDispositions.length, 1);
assert.equal(syntheticMatrix.scenarioDispositions[0].r824RecommendationDisposition,
  'withheld_policy_diversity_fixture',
  'the R824 recommendation disposition is retained independently of matrix coverage');
assert.equal(syntheticMatrix.scenarioDispositions[0].r824RecommendationWithheldReasonCode,
  'R824_FIXTURE_POLICY_DIVERSITY_WITHHELD');
assert.equal(syntheticMatrix.scenarioDispositions[0].matrixGridStatus, 'complete_declared_grid',
  'a diversity-withheld recommendation does not invalidate a complete matrix receipt grid');
assert.equal(syntheticMatrix.scenarioDispositions[0].receiptValidationStatus, 'complete_for_declared_grid');
assert.ok(!syntheticMatrix.reasonCodes.includes('incomplete_r824_grid'),
  'matrix completeness is gated on explicit matrix/receipt coverage, not recommendation status');
assert.equal(syntheticMatrix.probabilitiesAssigned, false);
assert.equal(syntheticMatrix.scenarioLikelihoodsAssigned, false);
assert.equal(syntheticMatrix.decisionInfluenceAuthorized, false);
assert.equal(syntheticMatrix.liveSubmissionAuthorized, false);

// A structured clone loses the exact R824 WeakMap capability even when every
// visible digest and binding field is otherwise unchanged.
const clonedMatrixInput = replaceMatrixFixtureCell(
  syntheticMatrixInput, 0, cell => ({
    ...cell,
    candidateOutcomes: cell.candidateOutcomes.map((row, index) => index === 0 ? {
      ...row,
      continuationReceipt: structuredClone(row.continuationReceipt)
    } : row)
  })
);
const clonedMatrix = CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
  r824Result: clonedMatrixInput,
  modelBundles: []
});
assert.ok(clonedMatrix.reasonCodes.includes('WPR_CONTINUATION_MATRIX_RECEIPT_NOT_ISSUER_BRANDED'));
assert.equal(clonedMatrix.forecasts.length, 0);

// A stale state-world digest must fail the original issuer receipt binding;
// the consumer may not transfer a forecast to a different state or knownness.
const staleWorldMatrixInput = replaceMatrixFixtureCell(
  syntheticMatrixInput, 0, cell => ({ ...cell, worldStateSha256: 'f'.repeat(64) })
);
const staleWorldMatrix = CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
  r824Result: staleWorldMatrixInput,
  modelBundles: []
});
assert.ok(staleWorldMatrix.reasonCodes.includes('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH')
  || staleWorldMatrix.reasonCodes.includes('WPR_CONTINUATION_MATRIX_BINDING_CELL_PAYLOAD_MISMATCH'),
'stale world identity is rejected by the signed cell payload before feature extraction, or by the issuer binding');
assert.equal(staleWorldMatrix.forecasts.length, 0);

assert.equal(staleWorldMatrix.forecasts.length, 0);

// Envelope cell and candidate-row digests must authenticate the actual
// diagnostic matrix payload, not merely a set of caller-claimed digest strings.
const changedCellPayload = replaceMatrixFixtureCell(
  syntheticMatrixInput, 0, cell => ({
    ...cell,
    worldStateSha256: cell.worldStateSha256 === 'f'.repeat(64)
      ? 'e'.repeat(64) : 'f'.repeat(64)
  })
);
const changedCellPayloadResult =
  CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
    r824Result: changedCellPayload,
    modelBundles: []
  });
assert.ok(changedCellPayloadResult.reasonCodes.includes('R824_CANDIDATE_SET_BINDING_MISMATCH')
  || changedCellPayloadResult.reasonCodes.includes('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH')
  || changedCellPayloadResult.reasonCodes.includes('WPR_CONTINUATION_MATRIX_BINDING_CELL_PAYLOAD_MISMATCH'),
'a stale world digest is rejected by the reconstructed signed cell, or the maintained R824 issuer binding');
assert.equal(changedCellPayloadResult.forecasts.length, 0,
  'a changed cell payload cannot reuse the original producer binding envelope');

const changedOutcomePayload = replaceMatrixFixtureCell(
  syntheticMatrixInput, 0, cell => ({
    ...cell,
    candidateOutcomes: cell.candidateOutcomes.map((row, index) => index === 0
      ? { ...row, utility: row.utility < 0.99 ? row.utility + 0.01 : row.utility - 0.01 }
      : row)
  })
);
const changedOutcomePayloadResult =
  CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
    r824Result: changedOutcomePayload,
    modelBundles: []
  });
assert.ok(changedOutcomePayloadResult.reasonCodes.includes(
  'WPR_CONTINUATION_MATRIX_BINDING_OUTCOME_PAYLOAD_MISMATCH'
), 'the consumer rejects a changed candidate outcome against its producer-bound receipt digest');
assert.equal(changedOutcomePayloadResult.forecasts.length, 0,
  'a changed candidate outcome cannot reuse the original producer binding envelope');


// Missing and duplicate world-policy cells are withheld rather than repaired,
// averaged or treated as a zero-valued observation.
const incompleteMatrixInput = (() => {
  const diagnostic = syntheticMatrixInput.worldPolicyEvaluations[0];
  return {
    ...syntheticMatrixInput,
    worldPolicyEvaluations: [{
      ...diagnostic,
      matrix: {
        ...diagnostic.matrix,
        cells: diagnostic.matrix.cells.slice(0, -1),
        completedCellCount: diagnostic.matrix.completedCellCount - 1
      }
    }]
  };
})();
const incompleteMatrix = CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
  r824Result: incompleteMatrixInput,
  modelBundles: []
});
assert.ok(incompleteMatrix.reasonCodes.includes('incomplete_r824_grid'));
assert.equal(incompleteMatrix.forecasts.length, 0);
const duplicateMatrixInput = replaceMatrixFixtureCell(
  syntheticMatrixInput, 1, () => syntheticMatrixInput.worldPolicyEvaluations[0].matrix.cells[0]
);
const duplicateMatrix = CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
  r824Result: duplicateMatrixInput,
  modelBundles: []
});
assert.ok(duplicateMatrix.reasonCodes.includes('WPR_CONTINUATION_MATRIX_BINDING_ENVELOPE_INVALID')
  || duplicateMatrix.reasonCodes.includes('WPR_CONTINUATION_MATRIX_DUPLICATE_GRID_CELL'));
assert.equal(duplicateMatrix.forecasts.length, 0);

// The R824 envelope hashes full producer cells/outcomes while the public
// diagnostics matrix is a compact projection. Both layers must remain bound:
// cell metadata must equal the canonical projection, and each outcome/cell
// digest must match reconstruction from the supplied row and exact receipt.
const mutatedMatrixCellPayloadInput = replaceMatrixFixtureCell(
  syntheticMatrixInput, 0, cell => ({
    ...cell,
    status: 'complete_but_mutated'
  })
);
const mutatedMatrixCellPayload = CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
  r824Result: mutatedMatrixCellPayloadInput,
  modelBundles: []
});
assert.ok(mutatedMatrixCellPayload.reasonCodes.includes(
  'WPR_CONTINUATION_MATRIX_BINDING_CELL_PROJECTION_MISMATCH'
), 'a non-identity diagnostics-cell mutation must not reuse the original producer envelope');
assert.equal(mutatedMatrixCellPayload.forecasts.length, 0);

const originalKnownnessSha256 =
  syntheticMatrixInput.worldPolicyEvaluations[0].matrix.cells[0].knownnessSha256;
assert.match(originalKnownnessSha256, /^[a-f0-9]{64}$/i,
  'the synthetic R824 source-world fixture provides a schema-valid knownness digest');
const schemaValidChangedCellInput = replaceMatrixFixtureCell(
  syntheticMatrixInput, 0, cell => ({
    ...cell,
    knownnessSha256: originalKnownnessSha256 === 'f'.repeat(64)
      ? 'e'.repeat(64) : 'f'.repeat(64)
  })
);
const schemaValidChangedCell =
  schemaValidChangedCellInput.worldPolicyEvaluations[0].matrix.cells[0];
assert.equal(schemaValidChangedCell.status, 'complete');
assert.equal(schemaValidChangedCell.candidateOutcomes,
  syntheticMatrixInput.worldPolicyEvaluations[0].matrix.cells[0].candidateOutcomes,
  'the schema-valid cell mutation preserves status and its exact candidate rows');
const schemaValidChangedCellResult =
  CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
    r824Result: schemaValidChangedCellInput,
    modelBundles: []
  });
assert.ok(schemaValidChangedCellResult.reasonCodes.includes(
  'WPR_CONTINUATION_MATRIX_BINDING_CELL_PAYLOAD_MISMATCH'
), 'a valid-digest knownness mutation is rejected by the original signed producer-cell digest');
assert.equal(schemaValidChangedCellResult.forecasts.length, 0);


const mutatedCandidateOutcomePayloadInput = replaceMatrixFixtureCell(
  syntheticMatrixInput, 0, cell => ({
    ...cell,
    candidateOutcomes: cell.candidateOutcomes.map((row, index) => index === 0 ? {
      ...row,
      utility: row.utility > 0.01 ? row.utility - 0.01 : row.utility + 0.01
    } : row)
  })
);
const mutatedCandidateOutcomePayload =
  CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
    r824Result: mutatedCandidateOutcomePayloadInput,
    modelBundles: []
  });
assert.ok(mutatedCandidateOutcomePayload.reasonCodes.includes(
  'WPR_CONTINUATION_MATRIX_BINDING_OUTCOME_PAYLOAD_MISMATCH'
), 'a non-identity candidate outcome mutation must not reuse its original signed outcome digest');
assert.equal(mutatedCandidateOutcomePayload.forecasts.length, 0);


// Missing/duplicate/mixed bundles are rejected as a whole. These minimal
// identity-only artifacts deliberately cannot pass full model validation; the
// assertions target bundle-set and shared-lineage preflight before evaluators.
const registeredMatrixFeatureIdentity =
  ContinuationFeatures.createCandidateContinuationFeatureProviderIdentity({
    sourceSha256: registeredContinuationProvider.sourceSha256
  });
function makeLineageOnlyModelBundle(policy, continuationConfigSha256) {
  return {
    model: {
      opponentPolicyIdentity: {
        id: policy.id, version: policy.version, configSha256: policy.configSha256
      },
      policyIdentity: {
        id: 'r419-matrix-continuation-policy',
        version: '1.0.0',
        configSha256: continuationConfigSha256
      },
      simulatorIdentity: { schema: 'synthetic-test-simulator-identity' },
      simulatorIdentitySha256: 'a'.repeat(64),
      rolloutConfigurationSha256: 'b'.repeat(64),
      featureProviderIdentity: registeredMatrixFeatureIdentity,
      featureProviderIdentitySha256: Learning.digest(registeredMatrixFeatureIdentity),
      utilityEvaluatorIdentity: {
        id: 'synthetic-test-utility',
        version: '1.0.0',
        configSha256: 'c'.repeat(64),
        sourceSha256: 'd'.repeat(64)
      }
    },
    calibration: {}
  };
}
const duplicateBundle = makeLineageOnlyModelBundle(
  r824OpponentPolicies[0], '1'.repeat(64)
);
const duplicateBundlesResult = CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
  r824Result: syntheticMatrixInput,
  modelBundles: [duplicateBundle, duplicateBundle]
});
assert.ok(duplicateBundlesResult.reasonCodes.includes('WPR_CONTINUATION_MATRIX_MODEL_BUNDLE_DUPLICATE'));
assert.equal(duplicateBundlesResult.forecasts.length, 0);

const mixedLineageResult = CandidateContinuationMatrix.evaluateCandidateContinuationForecastMatrix({
  r824Result: syntheticMatrixInput,
  modelBundles: [
    makeLineageOnlyModelBundle(r824MatrixOpponentPolicies[0], '1'.repeat(64)),
    makeLineageOnlyModelBundle(r824MatrixOpponentPolicies[1], '2'.repeat(64))
  ]
});
assert.ok(mixedLineageResult.reasonCodes.includes('WPR_CONTINUATION_MATRIX_MODEL_LINEAGE_MISMATCH'));
assert.equal(mixedLineageResult.forecasts.length, 0);

// The maintained evaluator checks feature cutoff before its synthetic-evidence
// gate. A receipt cannot be reinterpreted as an inclusive/post-action feature row.
assert.throws(() => ContinuationModel.validateCandidateContinuationRuntimeReceipt(
  authenticSyntheticContinuationReceipt,
  { featureCutoff: 'post_action_inclusive' }
), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
'the runtime receipt validator rejects post-cutoff feature input before source qualification');

// Candidate-action type fractions must follow the Engine's compact skill kinds.
// R173 preserves `atk`; treating only the display alias `attack` as attack
// inverted every all-attack continuation candidate set into support.
const r824ContinuationObservation = authenticSyntheticContinuationReceipt.continuation.observation;
const r824ContinuationFeatureContext = {
  schema: 'veyra.wpr.candidate_continuation_feature_context.r419.v1',
  featureCutoff: 'pre_action_exclusive',
  postDecisionOutcomeIncluded: false,
  rootDecisionPointIdentity: authenticSyntheticContinuationReceipt.rootDecisionPointIdentity,
  sourceWorldIdentity: authenticSyntheticContinuationReceipt.sourceWorldIdentity,
  opponentPolicyIdentity: authenticSyntheticContinuationReceipt.opponentPolicyIdentity,
  simulatorIdentity: authenticSyntheticContinuationReceipt.simulatorIdentity,
  rolloutConfigurationSha256: authenticSyntheticContinuationReceipt.rolloutConfigurationSha256,
  continuationDecisionPointIdentity: authenticSyntheticContinuationReceipt.continuation.decisionPointIdentity,
  continuationCursor: authenticSyntheticContinuationReceipt.continuation.cursor,
  continuationObservationSha256: authenticSyntheticContinuationReceipt.continuation.observationSha256
};
assert.ok(r824ContinuationObservation.legalActions.length > 0);
assert.ok(r824ContinuationObservation.legalActions.every(action => action.kind === 'atk'),
  'the maintained R824 fixture exposes canonical Engine attack kinds at continuation');
const allAttackContinuationFeatures = registeredContinuationProvider.provider(
  r824ContinuationObservation, r824ContinuationFeatureContext
);
assert.equal(allAttackContinuationFeatures.legal_attack_action_fraction, 1,
  'all canonical atk candidates must be counted as attacks');
assert.equal(allAttackContinuationFeatures.legal_support_action_fraction, 0,
  'an all-attack candidate set must not be reported as all support');

// A self-consistent continuation point/cursor pair must still refer to the
// exact actor whose root decision produced the candidate branch. Substituting
// both continuation actor fields together must not bypass the root binding.
const mismatchedContinuationActor = r824ContinuationFeatureContext.rootDecisionPointIdentity.actorId
  + '-substituted';
const mismatchedContinuationActorContext = {
  ...r824ContinuationFeatureContext,
  continuationDecisionPointIdentity: {
    ...r824ContinuationFeatureContext.continuationDecisionPointIdentity,
    actorId: mismatchedContinuationActor,
    cursor: {
      ...r824ContinuationFeatureContext.continuationDecisionPointIdentity.cursor,
      actorId: mismatchedContinuationActor
    }
  },
  continuationCursor: {
    ...r824ContinuationFeatureContext.continuationCursor,
    actorId: mismatchedContinuationActor
  }
};
assert.throws(() => registeredContinuationProvider.provider(
  r824ContinuationObservation, mismatchedContinuationActorContext
), error => error?.code === 'WPR_CONTINUATION_FEATURE_ACTOR_IDENTITY_MISMATCH',
'the R419 feature provider must bind continuation features to the exact root actor');

const mixedKindObservation = structuredClone(r824ContinuationObservation);
mixedKindObservation.legalActions = [
  { handle: 'candidate:0', kind: 'atk' },
  { handle: 'candidate:1', kind: 'attack' },
  { handle: 'candidate:2', kind: 'heal' },
  { handle: 'candidate:3', kind: 'revive' },
  { handle: 'candidate:4', kind: 'support' },
  { handle: 'candidate:5', kind: 'future_unknown_kind' }
];
const mixedKindObservationSha256 = sha256Hex(stable(mixedKindObservation));
const mixedKindFeatureContext = {
  ...r824ContinuationFeatureContext,
  continuationObservationSha256: mixedKindObservationSha256,
  continuationDecisionPointIdentity: {
    ...r824ContinuationFeatureContext.continuationDecisionPointIdentity,
    observationSha256: mixedKindObservationSha256
  }
};
const mixedKindFeatures = registeredContinuationProvider.provider(
  mixedKindObservation, mixedKindFeatureContext
);
assert.equal(mixedKindFeatures.legal_attack_action_fraction, 2 / 6,
  'canonical and legacy attack markers are counted as attacks');
assert.equal(mixedKindFeatures.legal_support_action_fraction, 3 / 6,
  'only explicit heal, revive and support kinds are counted as support');
assert.ok(Math.abs(
  mixedKindFeatures.legal_attack_action_fraction
    + mixedKindFeatures.legal_support_action_fraction - 5 / 6
) < 1e-12,
'unknown future kinds remain unclassified instead of inflating support coverage');

const r824ContinuationIdentity =
  authenticSyntheticContinuationReceipt.rolloutConfiguration.continuationPolicyIdentity;
const r824OpponentIdentity = authenticSyntheticContinuationReceipt.opponentPolicyIdentity;
const r824SimulatorIdentity = authenticSyntheticContinuationReceipt.simulatorIdentity;
const r824BasePopulation = R419Population.validatePopulationDomain({
  schema: 'veyra.wpr.population_domain.r419.v2',
  populationId: 'engine_vs_defense_ai',
  matchMode: '5v5',
  sourceKind: 'engine_simulator',
  labelSource: 'engine_terminal_outcome',
  seedProtocol: 'deterministic_no_luck',
  policyId: r824ContinuationIdentity.id,
  policyVersion: r824ContinuationIdentity.version,
  policyConfigSha256: r824ContinuationIdentity.configSha256,
  simulatorVersion: r824SimulatorIdentity.version,
  simulatorIdentity: r824SimulatorIdentity,
  simulatorIdentitySha256: sha256Hex(stable(r824SimulatorIdentity)),
  opponentPolicyId: r824OpponentIdentity.id,
  opponentPolicyVersion: r824OpponentIdentity.version,
  opponentPolicyConfigSha256: r824OpponentIdentity.configSha256,
  teammatePolicyId: null,
  teammatePolicyVersion: null,
  teammatePolicyConfigSha256: null,
  controllerCounts: {
    ally: { engine: 5, gameAi: 0, player: 0 },
    enemy: { engine: 0, gameAi: 5, player: 0 }
  },
  startingAliveCounts: { ally: 2, enemy: 3 }
});
const r824ReceiptPopulation = R419Population.validateCandidateContinuationPopulationContract({
  schema: R419Population.CANDIDATE_CONTINUATION_POPULATION_SCHEMA,
  target: 'policy_side_win_conditional_on_non_draw_at_candidate_continuation',
  labelSource: 'r824_same_process_simulator_terminal_state_outcome',
  drawTreatment: 'excluded_from_binary_fit_and_binary_metrics',
  receiptSchema: authenticSyntheticContinuationReceipt.schema,
  rootActionSemantics: 'exogenous_verified_candidate_not_policy_selected',
  targetPolicySemantics: 'controlled_actor_continuation_policy_after_root_action',
  policyIdentitySource: 'r824_rollout_configuration.continuationPolicyIdentity',
  basePopulationContract: r824BasePopulation.contract,
  basePopulationContractSha256: r824BasePopulation.sha256,
  featureProviderIdentity: registeredContinuationIdentity,
  featureProviderIdentitySha256: continuationFeatureIdentitySha256,
  featureNames: registeredContinuationProvider.featureNames,
  utilityEvaluatorIdentity: authenticSyntheticContinuationReceipt.utilityEvaluatorIdentity,
  rolloutConfigurationSha256: authenticSyntheticContinuationReceipt.rolloutConfigurationSha256,
  branchGrouping: 'source_match_cluster_shared_across_candidate_branches_and_roots',
  minimumIndependentMatchClusters: 5
});
assert.equal(r824ReceiptPopulation.contract.labelSource,
  'r824_same_process_simulator_terminal_state_outcome');
assert.deepEqual(r824ReceiptPopulation.contract.utilityEvaluatorIdentity,
  authenticSyntheticContinuationReceipt.utilityEvaluatorIdentity,
  'R419 v4 binds the full source identity on the simulator-issued receipt');
const mismatchedUtilityPopulation = R419Population.validateCandidateContinuationPopulationContract({
  ...r824ReceiptPopulation.contract,
  utilityEvaluatorIdentity: {
    ...r824ReceiptPopulation.contract.utilityEvaluatorIdentity,
    sourceSha256: '0'.repeat(64)
  }
});
assert.throws(() => CandidateContinuationRows.createCandidateContinuationTrainingRow({
  receipt: authenticSyntheticContinuationReceipt,
  expectedBindings: {},
  receiptValidator: R824Ensemble.validateSimulatorCreatedContinuationReceipt,
  populationContract: mismatchedUtilityPopulation.contract,
  featureProvider: registeredContinuationProvider.provider,
  featureProviderIdentity: registeredContinuationIdentity,
  featureProviderIdentitySha256: continuationFeatureIdentitySha256,
  featureNames: registeredContinuationProvider.featureNames
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_POPULATION_MISMATCH',
'row intake rejects a valid-but-mismatched utility source digest');
assert.throws(() => CandidateContinuationRows.createCandidateContinuationTrainingRow({
  receipt: authenticSyntheticContinuationReceipt,
  expectedBindings: {},
  receiptValidator: R824Ensemble.validateSimulatorCreatedContinuationReceipt,
  populationContract: r824ReceiptPopulation.contract,
  featureProvider: () => ({}),
  featureProviderIdentity: registeredContinuationIdentity,
  featureProviderIdentitySha256: continuationFeatureIdentitySha256,
  featureNames: registeredContinuationProvider.featureNames
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_FEATURE_PROVIDER_MISMATCH',
'the row-admission path rejects a caller-injected feature provider before synthetic evidence admission');
assert.throws(() => CandidateContinuationRows.createCandidateContinuationTrainingRow({
  receipt: authenticSyntheticContinuationReceipt,
  expectedBindings: {},
  receiptValidator: R824Ensemble.validateSimulatorCreatedContinuationReceipt,
  populationContract: r824ReceiptPopulation.contract,
  featureProvider: registeredContinuationProvider.provider,
  featureProviderIdentity: registeredContinuationIdentity,
  featureProviderIdentitySha256: continuationFeatureIdentitySha256,
  featureNames: registeredContinuationProvider.featureNames
}), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_SYNTHETIC_EVIDENCE_REJECTED',
'authentic same-process R824 receipts remain ineligible when their world is synthetic');
assert.throws(() => CandidateContinuationRows.createCandidateContinuationTrainingRow({
  receipt: authenticSyntheticContinuationReceipt,
  expectedBindings: { candidateHandle: 'candidate:forged' },
  receiptValidator: R824Ensemble.validateSimulatorCreatedContinuationReceipt,
  populationContract: r824ReceiptPopulation.contract,
  featureProvider: registeredContinuationProvider.provider,
  featureProviderIdentity: registeredContinuationIdentity,
  featureProviderIdentitySha256: continuationFeatureIdentitySha256,
  featureNames: registeredContinuationProvider.featureNames
}), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
'the row-admission path rejects candidate substitution before the synthetic-evidence gate');

const featureNames = ['signal'];

const projectionNames = [
  'self_hp_fraction', 'recent_action_count_norm', 'last_action_damage_known',
  'self_hp_x_incoming_damage_pressure', 'sequence_lag_1_actor_is_opponent'
];
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, 0.25, 1, 0.1, 1], projectionNames, 'identity_v1'
), [0.5, 0.25, 1, 0.1, 1]);
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, 0.25, 1, 0.1, 1], projectionNames, 'state_only_ablation_v1'
), [0.5, 0, 0, 0, 0],
'state-only ablation removes aggregate and explicit ordered action-lag inputs');
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, 0.25, 1, 0.1, 1], projectionNames, 'sequence_only_ablation_v1'
), [0, 0.25, 1, 0.1, 1],
'sequence-only ablation retains aggregate and explicit ordered action-lag inputs');
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, -0.25], ['self_hp_fraction', 'recent_incoming_damage_momentum_norm'],
  'identity_plus_elementwise_squares_v1'
), [0.5, -0.25, 0.25, 0.0625],
'quadratic family appends a deterministic elementwise-square basis');
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.5, -0.25], ['self_hp_fraction', 'recent_incoming_damage_momentum_norm'],
  'constant_only_v1'
), [0], 'constant baseline ignores features and retains only the fitted intercept');
const pairwiseFeatureNames = ['self_hp_fraction', 'sequence_lag_1_damage_per_self_max_hp'];
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.4, 0.5], pairwiseFeatureNames,
  'identity_plus_domain_pairwise_interactions_v1'
), [0.4, 0.5, 0.2],
'domain interaction transform appends a deterministic state × newest-action damage product');
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  [0.4], ['self_hp_fraction'], 'identity_plus_domain_pairwise_interactions_v1'
), error => error.code === 'WPR_CONTINUATION_MODEL_FEATURES_INVALID',
'a reduced schema with no complete declared interaction pair is rejected');
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  [Number.MAX_VALUE, Number.MAX_VALUE], pairwiseFeatureNames,
  'identity_plus_domain_pairwise_interactions_v1'
), error => error.code === 'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW',
'non-finite pairwise products are rejected rather than entering model fitting');
const publicStateActionFeatureNames = [
  'self_public_effect_stack_mean_norm',
  'sequence_lag_1_actor_is_opponent',
  'opponent_frostfire_positive_remaining_over_max_hp_mean_norm',
  'sequence_lag_1_target_is_opponent'
];
assert.deepEqual(ContinuationModel.projectCandidateContinuationVector(
  [0.3, 0.5, 0.4, 0.25], publicStateActionFeatureNames,
  ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2
), [0.3, 0.5, 0.4, 0.25, 0.15, 0.1],
'v2 adds deterministic public status/Frostfire × newest-action products while leaving the base vector unchanged');
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  [Number.MAX_VALUE, Number.MAX_VALUE], publicStateActionFeatureNames.slice(0, 2),
  ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2
), error => error.code === 'WPR_CONTINUATION_MODEL_NUMERIC_OVERFLOW',
'v2 rejects non-finite public status/action interaction products');
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  [1], ['signal'], 'unversioned_transform'
), error => error.code === 'WPR_CONTINUATION_MODEL_FEATURE_TRANSFORM_INVALID');

 // Exercise both ablations against the complete maintained provider schema,
 // not a hand-picked vector that can omit newly added ordered event lags.
const providerFeatureNames = ContinuationFeatures.FEATURE_NAMES.slice();
const v6PublicStateFeatureNames = [
  'self_public_effect_nonempty_count_mean_norm',
  'self_public_effect_nonempty_unit_fraction_lower_bound',
  'self_public_effect_stack_mean_norm',
  'self_public_effect_stack_known_fraction',
  'self_public_effect_turns_mean_norm',
  'self_public_effect_turns_known_fraction',
  'self_frostfire_positive_remaining_over_max_hp_mean_norm',
  'self_frostfire_positive_unit_fraction_lower_bound',
  'self_frostfire_positive_ratio_observed_unit_fraction_lower_bound',
  'opponent_public_effect_nonempty_count_mean_norm',
  'opponent_public_effect_nonempty_unit_fraction_lower_bound',
  'opponent_public_effect_stack_mean_norm',
  'opponent_public_effect_stack_known_fraction',
  'opponent_public_effect_turns_mean_norm',
  'opponent_public_effect_turns_known_fraction',
  'opponent_frostfire_positive_remaining_over_max_hp_mean_norm',
  'opponent_frostfire_positive_unit_fraction_lower_bound',
  'opponent_frostfire_positive_ratio_observed_unit_fraction_lower_bound'
];
assert.ok(v6PublicStateFeatureNames.every(name => providerFeatureNames.includes(name)),
  'the v6 public effect/Frostfire feature schema must be included in the maintained continuation model inputs');
assert.ok(ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2.every(([left, right]) =>
  providerFeatureNames.includes(left) && providerFeatureNames.includes(right)),
'the v2 interaction basis must use only fields in the exact maintained public feature schema');
const expectedLagFeatureNames = Array.from(
  { length: ContinuationFeatures.SEQUENCE_ACTION_STEPS },
  (_, stepIndex) => ContinuationFeatures.SEQUENCE_ACTION_FEATURES.map(name =>
    'sequence_lag_' + (stepIndex + 1) + '_' + name
  )
).flat();
const interactionMinimumRows = ContinuationModel.minimumModelFamilyRows(
  providerFeatureNames, ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM
);
const publicStateActionInteractionMinimumRows = ContinuationModel.minimumModelFamilyRows(
  providerFeatureNames, ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2
);
const quadraticMinimumRows = ContinuationModel.minimumModelFamilyRows(
  providerFeatureNames, 'identity_plus_elementwise_squares_v1'
);
const identityEligibleCandidates = ContinuationModel.activeModelSelectionCandidates({
  featureNames: providerFeatureNames,
  trainingDecisiveRowCount: interactionMinimumRows,
  selectionDecisiveRowCount: interactionMinimumRows,
  trainingDecisiveMatchClusterCount: 5,
  selectionDecisiveMatchClusterCount: 5
});
const identityCandidateSet = ContinuationModel.modelSelectionCandidateSet(identityEligibleCandidates);
const interactionPolicyIdentity = ContinuationModel.modelSelectionPolicyIdentity(identityCandidateSet);
function canonicalPolicyValue(value) {
  if (Array.isArray(value)) return value.map(canonicalPolicyValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key =>
      [key, canonicalPolicyValue(value[key])]));
  }
  return value;
}
const expectedInteractionPolicyCore = {
  schema: ContinuationModel.MODEL_SELECTION_POLICY_SCHEMA,
  id: ContinuationModel.MODEL_SELECTION_POLICY_ID,
  version: ContinuationModel.MODEL_SELECTION_POLICY_VERSION,
  metric: ContinuationModel.MODEL_SELECTION_METRIC,
  tieBreak: ContinuationModel.MODEL_SELECTION_TIE_BREAK,
  candidateSet: identityCandidateSet,
  weighting: 'equal_total_weight_per_source_match_cluster',
  drawTreatment: 'excluded_from_binary_fit_and_binary_metrics',
  minimumDecisiveRows: 20,
  minimumDecisiveMatchClusters: 5,
  minimumNonlinearRowsPerParameter: 3,
  minimumNonlinearTrainingMatchClusters: 5,
  minimumNonlinearSelectionMatchClusters: 5,
  clusterUncertaintyMethod: ContinuationModel.MODEL_SELECTION_CLUSTER_UNCERTAINTY_METHOD,
  pairedClusterComparisonMethod: ContinuationModel.MODEL_SELECTION_PAIRED_CLUSTER_COMPARISON_METHOD,
  pairedClusterTieTolerance: ContinuationModel.MODEL_SELECTION_CLUSTER_COMPARISON_TOLERANCE,
  interactionBasis: {
    schema: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA,
    featureTransform: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM,
    projection: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PROJECTION,
    pairs: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS,
    pairsSha256: Learning.digest(canonicalPolicyValue(
      ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS))
  },
  publicStateActionInteractionBasis: {
    schema: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_BASIS_SCHEMA_V2,
    featureTransform: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2,
    projection: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PROJECTION,
    pairs: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2,
    pairsSha256: Learning.digest(canonicalPolicyValue(
      ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2))
  }
};
assert.equal(interactionPolicyIdentity.configSha256,
  Learning.digest(canonicalPolicyValue(expectedInteractionPolicyCore)),
  'model-selection policy digest binds the exact ordered interaction basis and nonlinear-family support rules');
assert.equal(interactionMinimumRows,
  3 * (providerFeatureNames.length + ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS.length + 1));
assert.equal(publicStateActionInteractionMinimumRows,
  3 * (providerFeatureNames.length + ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2.length + 1));
assert.ok(interactionMinimumRows < publicStateActionInteractionMinimumRows
  && publicStateActionInteractionMinimumRows < quadraticMinimumRows,
  'the bounded interaction basis carries a lower, but still parameter-proportional, support floor than the full quadratic basis');
const modelSelectionBelowInteractionFloor = ContinuationModel.activeModelSelectionCandidates({
  featureNames: providerFeatureNames,
  trainingDecisiveRowCount: interactionMinimumRows - 1,
  selectionDecisiveRowCount: interactionMinimumRows,
  trainingDecisiveMatchClusterCount: 5,
  selectionDecisiveMatchClusterCount: 5
});
assert.equal(modelSelectionBelowInteractionFloor.some(candidate => candidate.modelFamily === 'interaction_logistic'), false,
  'interaction model is not fit when either independent partition is below its parameter support floor');
const modelSelectionAtInteractionFloor = ContinuationModel.activeModelSelectionCandidates({
  featureNames: providerFeatureNames,
  trainingDecisiveRowCount: interactionMinimumRows,
  selectionDecisiveRowCount: interactionMinimumRows,
  trainingDecisiveMatchClusterCount: 5,
  selectionDecisiveMatchClusterCount: 5
});
assert.equal(modelSelectionAtInteractionFloor.filter(candidate =>
  candidate.featureTransform === ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1).length, 2);
assert.equal(modelSelectionAtInteractionFloor.some(candidate =>
  candidate.featureTransform === ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2), false,
'v2 interaction candidates remain unavailable until their larger parameter support floor is met');
assert.equal(modelSelectionAtInteractionFloor.some(candidate => candidate.modelFamily === 'quadratic_logistic'), false,
  'the v1 interaction candidate may be compared at its own support floor while larger bases stay gated');
const modelSelectionBelowPublicStateActionFloor = ContinuationModel.activeModelSelectionCandidates({
  featureNames: providerFeatureNames,
  trainingDecisiveRowCount: publicStateActionInteractionMinimumRows - 1,
  selectionDecisiveRowCount: publicStateActionInteractionMinimumRows,
  trainingDecisiveMatchClusterCount: 5,
  selectionDecisiveMatchClusterCount: 5
});
assert.equal(modelSelectionBelowPublicStateActionFloor.filter(candidate =>
  candidate.featureTransform === ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2).length, 0,
'v2 nonlinear candidates require the larger basis-specific row floor in both independent partitions');
const modelSelectionAtPublicStateActionFloor = ContinuationModel.activeModelSelectionCandidates({
  featureNames: providerFeatureNames,
  trainingDecisiveRowCount: publicStateActionInteractionMinimumRows,
  selectionDecisiveRowCount: publicStateActionInteractionMinimumRows,
  trainingDecisiveMatchClusterCount: 5,
  selectionDecisiveMatchClusterCount: 5
});
assert.equal(modelSelectionAtPublicStateActionFloor.filter(candidate =>
  candidate.featureTransform === ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1).length, 2);
assert.equal(modelSelectionAtPublicStateActionFloor.filter(candidate =>
  candidate.featureTransform === ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2).length, 2);
assert.equal(modelSelectionAtPublicStateActionFloor.some(candidate => candidate.modelFamily === 'quadratic_logistic'), false,
'v2 status/action interactions are compared only after their parameter-proportional support threshold');

// The direct model selector independently enforces the interaction basis
// floor, even when a caller bypasses the higher-level candidate-set helper.
const undersupportedInteractionRows = Array.from(
  { length: interactionMinimumRows - 1 },
  (_, index) => ({
    receiptSha256: Learning.digest({ split: 'undersupported-interaction-selection', index }),
    sourceMatchClusterId: (index % 6 + 61).toString(16).padStart(64, '0'),
    terminalOutcome: index % 2 === 0 ? 'policy_side_win' : 'opponent_side_win',
    features: Object.fromEntries(providerFeatureNames.map(name => [name, 0]))
  })
);
assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    {
      candidateId: 'interaction-support-baseline',
      modelFamily: 'constant_logistic',
      featureTransform: 'constant_only_v1',
      trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0 },
      coefficients: [0, 0]
    },
    {
      candidateId: 'interaction-support-candidate',
      modelFamily: 'interaction_logistic',
      featureTransform: 'identity_plus_domain_pairwise_interactions_v1',
      trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.1 },
      coefficients: Array(providerFeatureNames.length
        + ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS.length + 1).fill(0)
    }
  ],
  selectionRows: undersupportedInteractionRows,
  featureNames: providerFeatureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'selector itself rejects an under-supported pairwise interaction basis');
const undersupportedPublicStateActionRows = Array.from(
  { length: publicStateActionInteractionMinimumRows - 1 },
  (_, index) => ({
    receiptSha256: Learning.digest({ split: 'undersupported-public-state-action-selection', index }),
    sourceMatchClusterId: (index % 6 + 71).toString(16).padStart(64, '0'),
    terminalOutcome: index % 2 === 0 ? 'policy_side_win' : 'opponent_side_win',
    features: Object.fromEntries(providerFeatureNames.map(name => [name, 0]))
  })
);
assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    {
      candidateId: 'public-state-action-support-baseline',
      modelFamily: 'constant_logistic',
      featureTransform: 'constant_only_v1',
      trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0 },
      coefficients: [0, 0]
    },
    {
      candidateId: 'public-state-action-support-candidate',
      modelFamily: 'interaction_logistic',
      featureTransform: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2,
      trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.1 },
      coefficients: Array(providerFeatureNames.length
        + ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2.length + 1).fill(0)
    }
  ],
  selectionRows: undersupportedPublicStateActionRows,
  featureNames: providerFeatureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'selector itself rejects an under-supported v2 status/action basis');
const supportedPublicStateActionRow = {
  receiptSha256: Learning.digest({ split: 'supported-public-state-action-selection', index: publicStateActionInteractionMinimumRows - 1 }),
  sourceMatchClusterId: (publicStateActionInteractionMinimumRows % 6 + 71).toString(16).padStart(64, '0'),
  terminalOutcome: publicStateActionInteractionMinimumRows % 2 === 0
    ? 'policy_side_win' : 'opponent_side_win',
  features: Object.fromEntries(providerFeatureNames.map(name => [name, 0]))
};
const supportedPublicStateActionSelectionRows =
  undersupportedPublicStateActionRows.concat(supportedPublicStateActionRow);
const supportedPublicStateActionSelection = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    {
      candidateId: 'public-state-action-supported-baseline',
      modelFamily: 'constant_logistic',
      featureTransform: 'constant_only_v1',
      trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0 },
      coefficients: [0, 0]
    },
    {
      candidateId: 'public-state-action-supported-candidate',
      modelFamily: 'interaction_logistic',
      featureTransform: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2,
      trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.1 },
      coefficients: Array(providerFeatureNames.length
        + ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2.length + 1).fill(0)
    }
  ],
  selectionRows: supportedPublicStateActionSelectionRows,
  featureNames: providerFeatureNames
});
assert.equal(supportedPublicStateActionSelection.candidateScores.length, 2);
assert.equal(supportedPublicStateActionSelection.candidateScores.find(score =>
  score.candidateId === 'public-state-action-supported-candidate').featureTransform,
ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2,
'v2 interaction candidates pass the direct selector once the independent row floor is met');

// Synthetic structural positive control: a deliberately XOR-shaped response
// exists only in the product of a public status burden and newest public action.
// Separate source-match clusters prove the v2 basis can express this pattern
// when a plain additive linear model cannot. This is not game-outcome evidence,
// calibration, or WPR qualification.
const statusActionFeature = 'self_public_effect_stack_mean_norm';
const statusActionLagFeature = 'sequence_lag_1_actor_is_opponent';
const syntheticStatusActionOptions = { epochs: 300, learningRate: 0.05, lambda: 0.01 };
function buildSyntheticStatusActionRows(split, firstClusterIndex) {
  const result = [];
  for (let clusterIndex = 0; clusterIndex < 6; clusterIndex += 1) {
    for (let rowIndex = 0; rowIndex < 98; rowIndex += 1) {
      const combination = (rowIndex + clusterIndex) % 4;
      const statusBurden = combination >> 1;
      const newestOpponentAction = combination & 1;
      const features = Object.fromEntries(providerFeatureNames.map(name => [name, 0]));
      features[statusActionFeature] = statusBurden;
      features[statusActionLagFeature] = newestOpponentAction;
      result.push({
        receiptSha256: Learning.digest({ split, clusterIndex, rowIndex }),
        sourceMatchClusterId: (firstClusterIndex + clusterIndex).toString(16).padStart(64, '0'),
        terminalOutcome: statusBurden !== newestOpponentAction
          ? 'policy_side_win' : 'opponent_side_win',
        features
      });
    }
  }
  return result;
}
const syntheticStatusActionTrainingRows = buildSyntheticStatusActionRows('training', 91);
const syntheticStatusActionSelectionRows = buildSyntheticStatusActionRows('selection', 101);
const syntheticStatusActionLabels = syntheticStatusActionTrainingRows.map(row =>
  row.terminalOutcome === 'policy_side_win' ? 1 : 0);
const syntheticStatusActionWeights = syntheticStatusActionTrainingRows.map(() => 1 / 98);
const syntheticStatusActionVectors = syntheticStatusActionTrainingRows.map(row =>
  providerFeatureNames.map(name => row.features[name]));
const syntheticLinearFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: syntheticStatusActionVectors,
  labels: syntheticStatusActionLabels,
  sampleWeights: syntheticStatusActionWeights,
  ...syntheticStatusActionOptions
});
const syntheticInteractionFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: syntheticStatusActionVectors.map(vector =>
    ContinuationModel.projectCandidateContinuationVector(
      vector, providerFeatureNames, ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2
    )),
  labels: syntheticStatusActionLabels,
  sampleWeights: syntheticStatusActionWeights,
  ...syntheticStatusActionOptions
});
const syntheticStatusActionSelection = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    {
      candidateId: 'synthetic-linear-additive-reference',
      modelFamily: 'linear_logistic',
      featureTransform: 'identity_v1',
      trainerOptions: syntheticStatusActionOptions,
      coefficients: syntheticLinearFit.coefficients
    },
    {
      candidateId: 'synthetic-public-status-action-interaction',
      modelFamily: 'interaction_logistic',
      featureTransform: ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2,
      trainerOptions: syntheticStatusActionOptions,
      coefficients: syntheticInteractionFit.coefficients
    }
  ],
  selectionRows: syntheticStatusActionSelectionRows,
  featureNames: providerFeatureNames
});
const syntheticLinearLoss = syntheticStatusActionSelection.candidateScores.find(score =>
  score.candidateId === 'synthetic-linear-additive-reference').weightedLogLoss;
const syntheticInteractionLoss = syntheticStatusActionSelection.candidateScores.find(score =>
  score.candidateId === 'synthetic-public-status-action-interaction').weightedLogLoss;
assert.equal(syntheticStatusActionSelection.selectedCandidateId,
  'synthetic-public-status-action-interaction');
assert.ok(syntheticInteractionLoss < syntheticLinearLoss,
  'the v2 interaction can fit the held-out status/action product pattern better than the additive linear reference');
assert.equal(syntheticStatusActionSelection.sourceMatchClusterCount, 6);
assert.equal(syntheticStatusActionSelection.decisiveSourceMatchClusterCount, 6);
assert.equal(new Set(expectedLagFeatureNames).size, expectedLagFeatureNames.length);
assert.ok(expectedLagFeatureNames.every(name => providerFeatureNames.includes(name)),
  'every declared action lag must be present in the maintained public feature schema');
const interactionInput = providerFeatureNames.map((_, index) => (index + 1) / 1000);
const interactionProjection = ContinuationModel.projectCandidateContinuationVector(
  interactionInput, providerFeatureNames, 'identity_plus_domain_pairwise_interactions_v1'
);
const featureIndex = new Map(providerFeatureNames.map((name, index) => [name, index]));
const expectedInteractionTerms = ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS.map(
  ([leftName, rightName]) => interactionInput[featureIndex.get(leftName)]
    * interactionInput[featureIndex.get(rightName)]
);
assert.equal(interactionProjection.length,
  providerFeatureNames.length + expectedInteractionTerms.length,
  'the complete production feature schema activates every declared bounded interaction');
assert.deepEqual(interactionProjection.slice(0, providerFeatureNames.length), interactionInput,
  'identity-plus-interaction projection retains every base feature in canonical provider order');
assert.deepEqual(interactionProjection.slice(providerFeatureNames.length), expectedInteractionTerms,
  'interaction coefficients follow the frozen v1 state/sequence pair order exactly');
const publicStateActionProjection = ContinuationModel.projectCandidateContinuationVector(
  interactionInput, providerFeatureNames,
  ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2
);
const expectedPublicStateActionTerms = ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_PAIRS_V2.map(
  ([leftName, rightName]) => interactionInput[featureIndex.get(leftName)]
    * interactionInput[featureIndex.get(rightName)]
);
assert.equal(publicStateActionProjection.length,
  providerFeatureNames.length + expectedPublicStateActionTerms.length);
assert.deepEqual(publicStateActionProjection.slice(0, providerFeatureNames.length), interactionInput);
assert.deepEqual(publicStateActionProjection.slice(providerFeatureNames.length),
  expectedPublicStateActionTerms,
'v2 interaction coefficients follow the exact frozen public status/action pair order');

const recencyInput = providerFeatureNames.map(() => 0);
const v6StateFeatureValues = new Map(v6PublicStateFeatureNames.map((name, index) => [
  name, (index + 1) / 100
]));
for (const [name, value] of v6StateFeatureValues) {
  recencyInput[providerFeatureNames.indexOf(name)] = value;
}
const lagFeatureIndex = (step, suffix) => providerFeatureNames.indexOf(
  'sequence_lag_' + step + '_' + suffix
);
recencyInput[providerFeatureNames.indexOf('self_hp_fraction')] = 0.42;
recencyInput[lagFeatureIndex(1, 'actor_is_opponent')] = 1;
recencyInput[lagFeatureIndex(2, 'actor_is_opponent')] = 0;
recencyInput[lagFeatureIndex(3, 'actor_is_opponent')] = 1;
recencyInput[lagFeatureIndex(4, 'actor_is_opponent')] = 0;
recencyInput[lagFeatureIndex(1, 'events_since_cutoff_norm')] = 0;
recencyInput[lagFeatureIndex(2, 'events_since_cutoff_norm')] = 0.25;
recencyInput[lagFeatureIndex(3, 'events_since_cutoff_norm')] = 0.5;
recencyInput[lagFeatureIndex(4, 'events_since_cutoff_norm')] = 0.75;
const recencyPooled = ContinuationModel.projectCandidateContinuationVector(
  recencyInput, providerFeatureNames, 'identity_plus_recency_pooled_action_lags_v1'
);
const nonLagFeatureCount = providerFeatureNames.length - expectedLagFeatureNames.length;
assert.equal(recencyPooled.length, nonLagFeatureCount + ContinuationFeatures.SEQUENCE_ACTION_FEATURES.length,
  'pooled-lag projection shares one coefficient basis across the four chronological slots');
assert.equal(recencyPooled[providerFeatureNames.indexOf('self_hp_fraction')], 0.42,
  'non-lag state inputs retain their original values and order');
for (const [name, value] of v6StateFeatureValues) {
  assert.equal(recencyPooled[providerFeatureNames.indexOf(name)], value,
    name + ' remains a state feature and is not merged into the action-lag recency pool');
}
assert.ok(Math.abs(recencyPooled[nonLagFeatureCount
  + ContinuationFeatures.SEQUENCE_ACTION_FEATURES.indexOf('actor_is_opponent')] - 10 / 15) < 1e-12,
  'newest and older action slots combine with frozen 8:4:2:1 recency weights');
assert.ok(Math.abs(recencyPooled[nonLagFeatureCount
  + ContinuationFeatures.SEQUENCE_ACTION_FEATURES.indexOf('events_since_cutoff_norm')] - 2.75 / 15) < 1e-12,
  'event-age lag values use the same explicit recency pooling rule');
const incompleteLagNames = providerFeatureNames.filter(name =>
  name !== 'sequence_lag_4_actor_is_opponent');
const incompleteLagVector = recencyInput.filter((_, index) =>
  providerFeatureNames[index] !== 'sequence_lag_4_actor_is_opponent');
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  incompleteLagVector, incompleteLagNames, 'identity_plus_recency_pooled_action_lags_v1'
), error => error.code === 'WPR_CONTINUATION_MODEL_FEATURES_INVALID',
  'a missing lag member may not silently change the shared temporal basis');
const unregisteredLagNames = providerFeatureNames.map(name =>
  name === 'sequence_lag_4_actor_is_opponent'
    ? 'sequence_lag_4_unregistered_feature' : name
);
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  recencyInput, unregisteredLagNames, 'identity_plus_recency_pooled_action_lags_v1'
), error => error.code === 'WPR_CONTINUATION_MODEL_FEATURES_INVALID',
  'a complete but unregistered suffix set may not silently replace the provider action-lag schema');
const duplicateLagNames = providerFeatureNames.map(name =>
  name === 'sequence_lag_2_present' ? 'sequence_lag_2_actor_is_opponent' : name
);
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  recencyInput, duplicateLagNames, 'identity_plus_recency_pooled_action_lags_v1'
), error => error.code === 'WPR_CONTINUATION_MODEL_FEATURES_INVALID',
  'duplicate members in a single chronological lag must fail closed');
const noncanonicalLagNames = providerFeatureNames.map(name =>
  name === 'sequence_lag_1_present' ? 'sequence_lag_01_present' : name
);
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  recencyInput, noncanonicalLagNames, 'identity_plus_recency_pooled_action_lags_v1'
), error => error.code === 'WPR_CONTINUATION_MODEL_FEATURES_INVALID',
  'noncanonical lag ordinals must not alias a registered feature slot');
const outOfRangeLagNames = providerFeatureNames.map(name =>
  name === 'sequence_lag_4_present' ? 'sequence_lag_5_present' : name
);
assert.throws(() => ContinuationModel.projectCandidateContinuationVector(
  recencyInput, outOfRangeLagNames, 'identity_plus_recency_pooled_action_lags_v1'
), error => error.code === 'WPR_CONTINUATION_MODEL_FEATURES_INVALID',
  'lag ordinals beyond the registered four-step provider window must fail closed');
const sequenceInteractionNames = new Set([
  'self_hp_x_incoming_damage_pressure',
  'opponent_hp_x_outgoing_damage_pressure',
  'self_stun_x_incoming_damage_pressure',
  'self_resource_x_incoming_damage_pressure'
]);
const publicSequenceFeatureNames = new Set(providerFeatureNames.filter(name =>
  name.startsWith('recent_')
    || name.startsWith('last_action_')
    || name.startsWith('sequence_lag_')
    || sequenceInteractionNames.has(name)
));
const fullSchemaProbe = providerFeatureNames.map((name, index) =>
  (index + 1) / (providerFeatureNames.length + 1)
);
const fullStateOnly = ContinuationModel.projectCandidateContinuationVector(
  fullSchemaProbe, providerFeatureNames, 'state_only_ablation_v1'
);
const fullSequenceOnly = ContinuationModel.projectCandidateContinuationVector(
  fullSchemaProbe, providerFeatureNames, 'sequence_only_ablation_v1'
);
assert.deepEqual(fullStateOnly, fullSchemaProbe.map((value, index) =>
  publicSequenceFeatureNames.has(providerFeatureNames[index]) ? 0 : value
), 'state-only ablation must remove every aggregate, last-action, interaction and ordered-lag feature');
assert.deepEqual(fullSequenceOnly, fullSchemaProbe.map((value, index) =>
  publicSequenceFeatureNames.has(providerFeatureNames[index]) ? value : 0
), 'sequence-only ablation must retain every aggregate, last-action, interaction and ordered-lag feature');

const rows = [];
const clusterIds = Array.from({ length: 6 }, (_, index) =>
  (index + 1).toString(16).repeat(64)
);
let rowIndex = 0;
function addRow(clusterIndex, terminalOutcome) {
  const identity = { clusterIndex, rowIndex, terminalOutcome };
  rows.push({
    receiptSha256: Learning.digest(identity),
    sourceMatchClusterId: clusterIds[clusterIndex],
    terminalOutcome,
    features: { signal: 0 }
  });
  rowIndex += 1;
}

// One high-volume match has 20 wins. Five independent, smaller matches each
// have one loss. A row-weighted metric would prefer the always-positive model;
// equal total weight per source match must prefer the model that wins on five
// of the six independent matches.
for (let index = 0; index < 20; index += 1) addRow(0, 'policy_side_win');
for (let clusterIndex = 1; clusterIndex < 6; clusterIndex += 1) {
  addRow(clusterIndex, 'opponent_side_win');
}
addRow(0, 'draw');

const candidateFits = [
  {
    candidateId: 'always-positive',
    modelFamily: 'linear_logistic',
    featureTransform: 'identity_v1',
    trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.01 },
    coefficients: [Math.log(9), 0]
  },
  {
    candidateId: 'always-negative',
    modelFamily: 'linear_logistic',
    featureTransform: 'identity_v1',
    trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.02 },
    coefficients: [-Math.log(9), 0]
  }
];


const selectedCoefficients = [0.75, -0.25, 0.125];
const coefficientBinding = {
  selectedCoefficientsSha256: Learning.digest(selectedCoefficients)
};
assert.equal(ContinuationModel.validateSelectedCandidateCoefficients(
  coefficientBinding, selectedCoefficients), true);
assert.throws(() => ContinuationModel.validateSelectedCandidateCoefficients(
  coefficientBinding, [0.75, -0.25, 0.126]),
error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_COEFFICIENTS_MISMATCH',
'model coefficients must remain bound to the selected training fit');
assert.throws(() => ContinuationModel.validateSelectedCandidateCoefficients(
  { selectedCoefficientsSha256: 'not-a-digest' }, selectedCoefficients),
error => error.code === 'WPR_CONTINUATION_MODEL_INVALID');

const selected = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows,
  featureNames
});
assert.equal(selected.selectedCandidateId, 'always-negative',
  'selection uses equal total weight per independent source match, not pooled row count');
assert.equal(selected.rowCount, 26);
assert.equal(selected.decisiveRowCount, 25);
assert.equal(selected.drawExcludedRowCount, 1);
assert.equal(selected.sourceMatchClusterCount, 6);
assert.equal(selected.decisiveSourceMatchClusterCount, 6);
assert.equal(selected.outcomeCounts.policySideWins, 20);
assert.equal(selected.outcomeCounts.opponentSideWins, 5);
assert.ok(selected.candidateScores[0].weightedLogLoss < selected.candidateScores[1].weightedLogLoss);

const pairedComparison = selected.pairwiseComparisons.find(
  row => row.candidateId === 'always-positive'
);
assert.equal(selected.pairwiseComparisons.length, 1);
assert.equal(pairedComparison.selectedCandidateId, 'always-negative');
assert.equal(pairedComparison.comparisonMethod,
  ContinuationModel.MODEL_SELECTION_PAIRED_CLUSTER_COMPARISON_METHOD);
assert.equal(pairedComparison.sourceMatchClusterLossDifferences.length, 6);
assert.deepEqual(pairedComparison.sourceMatchClusterLossDifferences.map(row => row.sourceMatchClusterId),
  clusterIds.slice().sort());
assert.equal(pairedComparison.selectedBetterClusterCount, 5);
assert.equal(pairedComparison.equalLossClusterCount, 0);
assert.equal(pairedComparison.selectedWorseClusterCount, 1);
assert.ok(pairedComparison.equalClusterMeanLogLossDifference > 0,
  'positive candidate-minus-selected loss means the selected candidate wins on average');
assert.ok(Math.abs(pairedComparison.equalClusterMeanLogLossDifference
  - (selected.candidateScores.find(row => row.candidateId === 'always-positive').weightedLogLoss
    - selected.candidateScores.find(row => row.candidateId === 'always-negative').weightedLogLoss)) < 1e-12);

const selectedMatchScore = selected.candidateScores.find(score => score.candidateId === 'always-negative');
assert.equal(selectedMatchScore.uncertaintyMethod,
  ContinuationModel.MODEL_SELECTION_CLUSTER_UNCERTAINTY_METHOD);
assert.equal(selectedMatchScore.sourceMatchClusterLosses.length, 6,
  'each decisive source-match cluster retains its own model-selection loss');
assert.deepEqual(selectedMatchScore.sourceMatchClusterLosses.map(row => row.sourceMatchClusterId),
  clusterIds.slice().sort());
assert.equal(selectedMatchScore.sourceMatchClusterLosses.reduce(
  (sum, row) => sum + row.decisiveRowCount, 0), selected.decisiveRowCount,
  'per-match loss rows account for every decisive selection row while excluding draws');
const matchMeans = selectedMatchScore.sourceMatchClusterLosses.map(row => row.meanLogLoss);
const meanOfMatchMeans = matchMeans.reduce((sum, value) => sum + value, 0) / matchMeans.length;
const matchMeanSampleDeviation = Math.sqrt(matchMeans.reduce(
  (sum, value) => sum + (value - meanOfMatchMeans) ** 2, 0) / (matchMeans.length - 1));
assert.ok(Math.abs(selectedMatchScore.weightedLogLoss - meanOfMatchMeans) < 1e-12,
  'the published mean remains the equal-source-match metric');
assert.ok(Math.abs(selectedMatchScore.betweenClusterLogLossStandardDeviation
  - matchMeanSampleDeviation) < 1e-12);
assert.ok(Math.abs(selectedMatchScore.betweenClusterLogLossStandardError
  - matchMeanSampleDeviation / Math.sqrt(matchMeans.length)) < 1e-12);
assert.equal(selectedMatchScore.betweenClusterLogLossMinimum, Math.min(...matchMeans));
assert.equal(selectedMatchScore.betweenClusterLogLossMaximum, Math.max(...matchMeans));

// Duplicate every decisive row from one high-volume match with new receipt
// identities. Its cluster mean and the global equal-cluster mean/dispersion
// must not improve merely because that match now contributes twice as many rows.
const duplicatedHighVolumeRows = rows.concat(rows
  .filter(row => row.sourceMatchClusterId === clusterIds[0] && row.terminalOutcome !== 'draw')
  .map((row, index) => ({
    ...row,
    receiptSha256: Learning.digest({ duplicateOf: row.receiptSha256, repeatIndex: index })
  })));
const duplicatedSelection = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: duplicatedHighVolumeRows,
  featureNames
});
const duplicatedMatchScore = duplicatedSelection.candidateScores.find(
  score => score.candidateId === 'always-negative'
);
assert.ok(Math.abs(duplicatedMatchScore.weightedLogLoss - selectedMatchScore.weightedLogLoss) < 1e-12,
  'duplicating one match cannot change the equal-cluster model-selection metric');
assert.ok(Math.abs(duplicatedMatchScore.betweenClusterLogLossStandardError
  - selectedMatchScore.betweenClusterLogLossStandardError) < 1e-12,
  'duplicating one match cannot spuriously shrink the between-match standard error');
const duplicatedPairedComparison = duplicatedSelection.pairwiseComparisons[0];
assert.equal(duplicatedPairedComparison.selectedBetterClusterCount,
  pairedComparison.selectedBetterClusterCount);
assert.equal(duplicatedPairedComparison.selectedWorseClusterCount,
  pairedComparison.selectedWorseClusterCount);
assert.ok(Math.abs(duplicatedPairedComparison.equalClusterMeanLogLossDifference
  - pairedComparison.equalClusterMeanLogLossDifference) < 1e-12);
assert.ok(Math.abs(duplicatedPairedComparison.betweenClusterLogLossDifferenceStandardError
  - pairedComparison.betweenClusterLogLossDifferenceStandardError) < 1e-12,
'duplicating one source match cannot alter paired candidate-vs-winner comparison dispersion');
const duplicatedHighVolumeMatch = duplicatedMatchScore.sourceMatchClusterLosses.find(
  row => row.sourceMatchClusterId === clusterIds[0]
);
assert.equal(duplicatedHighVolumeMatch.decisiveRowCount, 40);
assert.ok(Math.abs(duplicatedHighVolumeMatch.meanLogLoss
  - selectedMatchScore.sourceMatchClusterLosses.find(row =>
    row.sourceMatchClusterId === clusterIds[0]).meanLogLoss) < 1e-12,
'floating-point accumulation order cannot change the duplicated cluster mean');

// Validate the serialized selection contract independently of any trained
// model artifact. Non-finite uncertainty metadata must fail closed even when
// a candidate's primary mean score remains valid.
const validationFeatureNames = providerFeatureNames;
const validationRows = rows.map(row => ({
  ...row,
  features: Object.fromEntries(validationFeatureNames.map((name, index) =>
    [name, index === 0 ? row.features.signal : 0]))
}));
const validationSelectionCandidates = ContinuationModel.activeModelSelectionCandidates({
  featureNames: validationFeatureNames,
  trainingDecisiveRowCount: 20,
  selectionDecisiveRowCount: 25,
  trainingDecisiveMatchClusterCount: 5,
  selectionDecisiveMatchClusterCount: 6
});
const validationCandidateFits = validationSelectionCandidates.map(candidate => ({
  candidateId: candidate.id,
  modelFamily: candidate.modelFamily,
  featureTransform: candidate.featureTransform,
  trainerOptions: candidate.trainerOptions,
  coefficients: Array(ContinuationModel.projectCandidateContinuationVector(
    Array(validationFeatureNames.length).fill(0),
    validationFeatureNames,
    candidate.featureTransform
  ).length + 1).fill(0)
}));
const validationSelection = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: validationCandidateFits,
  selectionRows: validationRows,
  featureNames: validationFeatureNames
});
const validationCandidateSet = ContinuationModel.modelSelectionCandidateSet(
  validationSelectionCandidates
);
const validationModelSelectionArtifact = {
  schema: ContinuationModel.MODEL_SELECTION_SCHEMA,
  policyIdentity: ContinuationModel.modelSelectionPolicyIdentity(validationCandidateSet),
  metric: ContinuationModel.MODEL_SELECTION_METRIC,
  candidateSet: validationCandidateSet,
  candidateSetSha256: Learning.digest(canonicalPolicyValue(validationCandidateSet)),
  partition: 'model_selection',
  rowsSha256: validationSelection.rowsSha256,
  decisiveRowsSha256: validationSelection.decisiveRowsSha256,
  rowCount: validationSelection.rowCount,
  decisiveRowCount: validationSelection.decisiveRowCount,
  drawExcludedRowCount: validationSelection.drawExcludedRowCount,
  sourceMatchClusterCount: validationSelection.sourceMatchClusterCount,
  sourceMatchClusterIds: validationSelection.sourceMatchClusterIds,
  decisiveSourceMatchClusterCount: validationSelection.decisiveSourceMatchClusterCount,
  decisiveSourceMatchClusterIds: validationSelection.decisiveSourceMatchClusterIds,
  outcomeCounts: validationSelection.outcomeCounts,
  pairwiseComparisons: validationSelection.pairwiseComparisons,
  candidateScores: validationSelection.candidateScores.map(score => ({
    candidateId: score.candidateId,
    modelFamily: score.modelFamily,
    featureTransform: score.featureTransform,
    weightedLogLoss: score.weightedLogLoss,
    sourceMatchClusterLosses: score.sourceMatchClusterLosses,
    betweenClusterLogLossStandardDeviation: score.betweenClusterLogLossStandardDeviation,
    betweenClusterLogLossStandardError: score.betweenClusterLogLossStandardError,
    betweenClusterLogLossMinimum: score.betweenClusterLogLossMinimum,
    betweenClusterLogLossMaximum: score.betweenClusterLogLossMaximum,
    uncertaintyMethod: score.uncertaintyMethod
  })),
  selectedCandidateId: validationSelection.selectedCandidateId,
  selectedModelFamily: validationSelection.selectedModelFamily,
  selectedFeatureTransform: validationSelection.selectedFeatureTransform,
  selectedTrainerOptions: validationSelection.selectedTrainerOptions,
  selectedLogLoss: validationSelection.selectedLogLoss,
  selectedCoefficientsSha256: Learning.digest(validationCandidateFits.find(fit =>
    fit.candidateId === validationSelection.selectedCandidateId).coefficients),
  tieBreak: ContinuationModel.MODEL_SELECTION_TIE_BREAK
};
assert.equal(ContinuationModel.validateCandidateContinuationModelSelection(
  validationModelSelectionArtifact,
  { modelSelectionClusters: validationSelection.sourceMatchClusterIds },
  validationSelection.selectedTrainerOptions,
  validationSelection.selectedModelFamily,
  validationSelection.selectedFeatureTransform,
  20,
  5,
  validationFeatureNames
), undefined);
// Model artifacts created under the previous v2.4 policy retain their
// original v1 candidate inventory and policy digest validation path.
const legacyModelSelectionArtifact = structuredClone(validationModelSelectionArtifact);
legacyModelSelectionArtifact.policyIdentity = ContinuationModel.modelSelectionPolicyIdentity(
  legacyModelSelectionArtifact.candidateSet,
  ContinuationModel.LEGACY_MODEL_SELECTION_POLICY_VERSION
);
assert.equal(legacyModelSelectionArtifact.policyIdentity.version, '2.4.0');
assert.equal(ContinuationModel.validateCandidateContinuationModelSelection(
  legacyModelSelectionArtifact,
  { modelSelectionClusters: validationSelection.sourceMatchClusterIds },
  validationSelection.selectedTrainerOptions,
  validationSelection.selectedModelFamily,
  validationSelection.selectedFeatureTransform,
  20,
  5,
  validationFeatureNames
), undefined,
'v2.4 model-selection artifacts remain verifiable with the exact frozen v1 basis');
const unsupportedModelSelectionArtifact = structuredClone(validationModelSelectionArtifact);
unsupportedModelSelectionArtifact.policyIdentity.version = '2.3.0';
assert.throws(() => ContinuationModel.validateCandidateContinuationModelSelection(
  unsupportedModelSelectionArtifact,
  { modelSelectionClusters: validationSelection.sourceMatchClusterIds },
  validationSelection.selectedTrainerOptions,
  validationSelection.selectedModelFamily,
  validationSelection.selectedFeatureTransform,
  20,
  5,
  validationFeatureNames
), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_POLICY_INVALID',
'unknown model-selection policy versions fail closed');

// Verify a complete legacy v2.4 selection artifact that actually includes the
// v1 interaction family. This protects older selected models, not just the
// low-support linear-only artifact above.
const legacyInteractionCandidates = ContinuationModel.activeModelSelectionCandidates({
  featureNames: validationFeatureNames,
  trainingDecisiveRowCount: interactionMinimumRows,
  selectionDecisiveRowCount: interactionMinimumRows,
  trainingDecisiveMatchClusterCount: 5,
  selectionDecisiveMatchClusterCount: 6,
  candidateDefinitions: ContinuationModel.LEGACY_MODEL_SELECTION_CANDIDATES
});
assert.equal(legacyInteractionCandidates.filter(candidate =>
  candidate.featureTransform === ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V1).length, 2);
assert.equal(legacyInteractionCandidates.some(candidate =>
  candidate.featureTransform === ContinuationModel.DOMAIN_PAIRWISE_INTERACTION_FEATURE_TRANSFORM_V2), false);
const legacyInteractionFeatures = Object.fromEntries(validationFeatureNames.map(name => [name, 0]));
const legacyInteractionRows = Array.from({ length: interactionMinimumRows }, (_, index) => ({
  receiptSha256: Learning.digest({ split: 'legacy-v2.4-interaction-selection', index }),
  sourceMatchClusterId: (index % 6 + 81).toString(16).padStart(64, '0'),
  terminalOutcome: index % 2 === 0 ? 'policy_side_win' : 'opponent_side_win',
  features: legacyInteractionFeatures
}));
const legacyInteractionFits = legacyInteractionCandidates.map(candidate => ({
  candidateId: candidate.id,
  modelFamily: candidate.modelFamily,
  featureTransform: candidate.featureTransform,
  trainerOptions: candidate.trainerOptions,
  coefficients: Array(ContinuationModel.projectCandidateContinuationVector(
    validationFeatureNames.map(() => 0), validationFeatureNames, candidate.featureTransform
  ).length + 1).fill(0)
}));
const legacyInteractionSelection = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: legacyInteractionFits,
  selectionRows: legacyInteractionRows,
  featureNames: validationFeatureNames
});
const legacyInteractionCandidateSet = ContinuationModel.modelSelectionCandidateSet(
  legacyInteractionCandidates
);
const legacyInteractionModelSelection = {
  schema: ContinuationModel.MODEL_SELECTION_SCHEMA,
  policyIdentity: ContinuationModel.modelSelectionPolicyIdentity(
    legacyInteractionCandidateSet, ContinuationModel.LEGACY_MODEL_SELECTION_POLICY_VERSION
  ),
  metric: ContinuationModel.MODEL_SELECTION_METRIC,
  candidateSet: legacyInteractionCandidateSet,
  candidateSetSha256: Learning.digest(canonicalPolicyValue(legacyInteractionCandidateSet)),
  partition: 'model_selection',
  rowsSha256: legacyInteractionSelection.rowsSha256,
  decisiveRowsSha256: legacyInteractionSelection.decisiveRowsSha256,
  rowCount: legacyInteractionSelection.rowCount,
  decisiveRowCount: legacyInteractionSelection.decisiveRowCount,
  drawExcludedRowCount: legacyInteractionSelection.drawExcludedRowCount,
  sourceMatchClusterCount: legacyInteractionSelection.sourceMatchClusterCount,
  sourceMatchClusterIds: legacyInteractionSelection.sourceMatchClusterIds,
  decisiveSourceMatchClusterCount: legacyInteractionSelection.decisiveSourceMatchClusterCount,
  decisiveSourceMatchClusterIds: legacyInteractionSelection.decisiveSourceMatchClusterIds,
  outcomeCounts: legacyInteractionSelection.outcomeCounts,
  pairwiseComparisons: legacyInteractionSelection.pairwiseComparisons,
  candidateScores: legacyInteractionSelection.candidateScores.map(score => ({
    candidateId: score.candidateId,
    modelFamily: score.modelFamily,
    featureTransform: score.featureTransform,
    weightedLogLoss: score.weightedLogLoss,
    sourceMatchClusterLosses: score.sourceMatchClusterLosses,
    betweenClusterLogLossStandardDeviation: score.betweenClusterLogLossStandardDeviation,
    betweenClusterLogLossStandardError: score.betweenClusterLogLossStandardError,
    betweenClusterLogLossMinimum: score.betweenClusterLogLossMinimum,
    betweenClusterLogLossMaximum: score.betweenClusterLogLossMaximum,
    uncertaintyMethod: score.uncertaintyMethod
  })),
  selectedCandidateId: legacyInteractionSelection.selectedCandidateId,
  selectedModelFamily: legacyInteractionSelection.selectedModelFamily,
  selectedFeatureTransform: legacyInteractionSelection.selectedFeatureTransform,
  selectedTrainerOptions: legacyInteractionSelection.selectedTrainerOptions,
  selectedLogLoss: legacyInteractionSelection.selectedLogLoss,
  selectedCoefficientsSha256: Learning.digest(legacyInteractionFits.find(fit =>
    fit.candidateId === legacyInteractionSelection.selectedCandidateId).coefficients),
  tieBreak: ContinuationModel.MODEL_SELECTION_TIE_BREAK
};
assert.equal(ContinuationModel.validateCandidateContinuationModelSelection(
  legacyInteractionModelSelection,
  { modelSelectionClusters: legacyInteractionSelection.sourceMatchClusterIds },
  legacyInteractionSelection.selectedTrainerOptions,
  legacyInteractionSelection.selectedModelFamily,
  legacyInteractionSelection.selectedFeatureTransform,
  interactionMinimumRows,
  5,
  validationFeatureNames
), undefined,
'v2.4 selected v1 interaction models remain verifiable after the v2.5 candidate-family extension');
const malformedUncertaintyArtifact = structuredClone(validationModelSelectionArtifact);
malformedUncertaintyArtifact.candidateScores[0].betweenClusterLogLossStandardError = Infinity;
assert.throws(() => ContinuationModel.validateCandidateContinuationModelSelection(
  malformedUncertaintyArtifact,
  { modelSelectionClusters: validationSelection.sourceMatchClusterIds },
  validationSelection.selectedTrainerOptions,
  validationSelection.selectedModelFamily,
  validationSelection.selectedFeatureTransform,
  20,
  5,
  validationFeatureNames
), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID',
'serialized candidate selection rejects non-finite cluster uncertainty metadata');
const malformedPairedComparisonArtifact = structuredClone(validationModelSelectionArtifact);
malformedPairedComparisonArtifact.pairwiseComparisons[0]
  .sourceMatchClusterLossDifferences[0].candidateMinusSelectedMeanLogLoss += 0.1;
assert.throws(() => ContinuationModel.validateCandidateContinuationModelSelection(
  malformedPairedComparisonArtifact,
  { modelSelectionClusters: validationSelection.sourceMatchClusterIds },
  validationSelection.selectedTrainerOptions,
  validationSelection.selectedModelFamily,
  validationSelection.selectedFeatureTransform,
  20,
  5,
  validationFeatureNames
), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SCORE_INVALID',
'serialized paired comparisons must reconcile to the per-match losses of both candidates');

const pooledSelectionFeatureNames = [
  'signal',
  ...Array.from(
    { length: ContinuationFeatures.SEQUENCE_ACTION_STEPS },
    (_, stepIndex) => ContinuationFeatures.SEQUENCE_ACTION_FEATURES.map(name =>
      'sequence_lag_' + (stepIndex + 1) + '_' + name
    )
  ).flat()
];
const pooledSelectionRows = rows.map(row => {
  const features = { signal: row.features.signal };
  for (let stepIndex = 0; stepIndex < ContinuationFeatures.SEQUENCE_ACTION_STEPS; stepIndex += 1) {
    for (const name of ContinuationFeatures.SEQUENCE_ACTION_FEATURES) {
      features['sequence_lag_' + (stepIndex + 1) + '_' + name] =
        stepIndex === 0 && name === 'actor_is_opponent' ? row.features.signal : 0;
    }
  }
  return { ...row, features };
});
const pooledCoefficientWidth = ContinuationModel.projectCandidateContinuationVector(
  pooledSelectionFeatureNames.map(() => 0),
  pooledSelectionFeatureNames,
  'identity_plus_recency_pooled_action_lags_v1'
).length + 1;
const pooledSelection = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    {
      candidateId: 'constant-reference',
      modelFamily: 'constant_logistic',
      featureTransform: 'constant_only_v1',
      trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0 },
      coefficients: [0, 0]
    },
    {
      candidateId: 'recency-pooled-temporal',
      modelFamily: 'linear_logistic',
      featureTransform: 'identity_plus_recency_pooled_action_lags_v1',
      trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.01 },
      coefficients: Array(pooledCoefficientWidth).fill(0)
    }
  ],
  selectionRows: pooledSelectionRows,
  featureNames: pooledSelectionFeatureNames
});
assert.equal(pooledSelection.candidateScores.length, 2);
assert.equal(pooledSelection.candidateScores.find(row =>
  row.candidateId === 'recency-pooled-temporal').modelFamily, 'linear_logistic',
  'pooled temporal basis participates in the same source-match-weighted candidate-selection path');

// A separate held-out-match experiment checks that the nonlinear family adds
// useful capacity beyond a linear model without leaking its selection matches
// into fitting. The target is symmetric in signal, so a linear-only model is
// unable to separate the two tails while the squared basis can.
const familySignalValues = [-1, -0.75, -0.5, -0.25, 0.25, 0.5, 0.75, 1];
const trainingFamilyRows = [];
const selectionFamilyRows = [];
const trainingFamilyClusters = Array.from({ length: 6 }, (_, index) =>
  (index + 11).toString(16).padStart(64, '0'));
const selectionFamilyClusters = Array.from({ length: 6 }, (_, index) =>
  (index + 21).toString(16).padStart(64, '0'));
function buildFamilyRows(target, split, clusters) {
  clusters.forEach((clusterId, clusterIndex) => {
    familySignalValues.forEach((signal, signalIndex) => {
      const terminalOutcome = Math.abs(signal) >= 0.75 ? 'policy_side_win' : 'opponent_side_win';
      target.push({
        receiptSha256: Learning.digest({ split, clusterIndex, signalIndex, signal, terminalOutcome }),
        sourceMatchClusterId: clusterId,
        terminalOutcome,
        features: { signal }
      });
    });
  });
}
buildFamilyRows(trainingFamilyRows, 'training', trainingFamilyClusters);
buildFamilyRows(selectionFamilyRows, 'model-selection', selectionFamilyClusters);
const familyTrainingLabels = trainingFamilyRows.map(row => row.terminalOutcome === 'policy_side_win' ? 1 : 0);
const familyTrainingWeights = trainingFamilyRows.map(() => 1 / familySignalValues.length);
const baselineTrainerOptions = { epochs: 1200, learningRate: 0.05, lambda: 0 };
const linearTrainerOptions = { epochs: 1200, learningRate: 0.05, lambda: 0.01 };
const quadraticTrainerOptions = { epochs: 1400, learningRate: 0.025, lambda: 0.1 };
const baselineFamilyFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: trainingFamilyRows.map(row =>
    ContinuationModel.projectCandidateContinuationVector([row.features.signal], ['signal'], 'constant_only_v1')),
  labels: familyTrainingLabels,
  sampleWeights: familyTrainingWeights,
  ...baselineTrainerOptions
});
const linearFamilyFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: trainingFamilyRows.map(row =>
    ContinuationModel.projectCandidateContinuationVector([row.features.signal], ['signal'], 'identity_v1')),
  labels: familyTrainingLabels,
  sampleWeights: familyTrainingWeights,
  ...linearTrainerOptions
});
const quadraticFamilyFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: trainingFamilyRows.map(row =>
    ContinuationModel.projectCandidateContinuationVector([row.features.signal], ['signal'], 'identity_plus_elementwise_squares_v1')),
  labels: familyTrainingLabels,
  sampleWeights: familyTrainingWeights,
  ...quadraticTrainerOptions
});
const familySelection = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    {
      candidateId: 'cluster-prevalence-baseline', modelFamily: 'constant_logistic',
      featureTransform: 'constant_only_v1', trainerOptions: baselineTrainerOptions,
      coefficients: baselineFamilyFit.coefficients
    },
    {
      candidateId: 'linear-logistic', modelFamily: 'linear_logistic',
      featureTransform: 'identity_v1', trainerOptions: linearTrainerOptions,
      coefficients: linearFamilyFit.coefficients
    },
    {
      candidateId: 'quadratic-logistic', modelFamily: 'quadratic_logistic',
      featureTransform: 'identity_plus_elementwise_squares_v1',
      trainerOptions: quadraticTrainerOptions, coefficients: quadraticFamilyFit.coefficients
    }
  ],
  selectionRows: selectionFamilyRows,
  featureNames: ['signal']
});
assert.equal(familySelection.selectedCandidateId, 'quadratic-logistic');
assert.equal(familySelection.selectedModelFamily, 'quadratic_logistic');
assert.ok(familySelection.candidateScores.find(score => score.candidateId === 'quadratic-logistic').weightedLogLoss
  < familySelection.candidateScores.find(score => score.candidateId === 'linear-logistic').weightedLogLoss,
'held-out match clusters select nonlinear curvature when it improves weighted log loss');
assert.ok(familySelection.candidateScores.find(score => score.candidateId === 'quadratic-logistic').weightedLogLoss
  < familySelection.candidateScores.find(score => score.candidateId === 'cluster-prevalence-baseline').weightedLogLoss,
'held-out nonlinear model beats the training-only cluster-weighted prevalence baseline');
assert.notEqual(trainingFamilyClusters[0], selectionFamilyClusters[0],
  'family comparison uses distinct source-match clusters for fitting and selection');

// A separate source-match-held-out mechanism test demonstrates why the
// bounded state × newest-action interaction family is distinct from additive
// state/sequence effects. This synthetic XOR/AND fixture tests projection and
// selection mechanics only; it is not accepted training or calibration evidence.
const interactionFamilyValues = [0, 1];
const interactionFeatureNames = ['self_hp_fraction', 'sequence_lag_1_damage_per_self_max_hp'];
const interactionTrainingRows = [];
const interactionSelectionRows = [];
const interactionTrainingClusters = Array.from({ length: 6 }, (_, index) =>
  (index + 41).toString(16).padStart(64, '0'));
const interactionSelectionClusters = Array.from({ length: 6 }, (_, index) =>
  (index + 51).toString(16).padStart(64, '0'));
function buildInteractionRows(target, split, clusters) {
  clusters.forEach((clusterId, clusterIndex) => {
    interactionFamilyValues.forEach(stateValue => {
      interactionFamilyValues.forEach(sequenceValue => {
        const terminalOutcome = stateValue * sequenceValue === 1
          ? 'policy_side_win' : 'opponent_side_win';
        target.push({
          receiptSha256: Learning.digest({ split, clusterIndex, stateValue, sequenceValue, terminalOutcome }),
          sourceMatchClusterId: clusterId,
          terminalOutcome,
          features: {
            self_hp_fraction: stateValue,
            sequence_lag_1_damage_per_self_max_hp: sequenceValue
          }
        });
      });
    });
  });
}
buildInteractionRows(interactionTrainingRows, 'interaction-training', interactionTrainingClusters);
buildInteractionRows(interactionSelectionRows, 'interaction-selection', interactionSelectionClusters);
const interactionTrainingLabels = interactionTrainingRows.map(row =>
  row.terminalOutcome === 'policy_side_win' ? 1 : 0);
const interactionTrainingWeights = interactionTrainingRows.map(() => 1 / interactionFamilyValues.length ** 2);
const interactionBaselineOptions = { epochs: 1600, learningRate: 0.05, lambda: 0.01 };
const interactionLinearOptions = { epochs: 1600, learningRate: 0.05, lambda: 0.01 };
const interactionModelOptions = { epochs: 1600, learningRate: 0.05, lambda: 0.01 };
const interactionBaselineFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: interactionTrainingRows.map(() => [0]),
  labels: interactionTrainingLabels,
  sampleWeights: interactionTrainingWeights,
  ...interactionBaselineOptions
});
const interactionLinearFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: interactionTrainingRows.map(row =>
    ContinuationModel.projectCandidateContinuationVector(
      interactionFeatureNames.map(name => row.features[name]), interactionFeatureNames, 'identity_v1')),
  labels: interactionTrainingLabels,
  sampleWeights: interactionTrainingWeights,
  ...interactionLinearOptions
});
const interactionFit = ContinuationModel.fitWeightedBinaryLogistic({
  featureVectors: interactionTrainingRows.map(row =>
    ContinuationModel.projectCandidateContinuationVector(
      interactionFeatureNames.map(name => row.features[name]), interactionFeatureNames,
      'identity_plus_domain_pairwise_interactions_v1')),
  labels: interactionTrainingLabels,
  sampleWeights: interactionTrainingWeights,
  ...interactionModelOptions
});
const interactionSelection = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    { candidateId: 'interaction-baseline', modelFamily: 'constant_logistic',
      featureTransform: 'constant_only_v1', trainerOptions: interactionBaselineOptions,
      coefficients: interactionBaselineFit.coefficients },
    { candidateId: 'interaction-linear', modelFamily: 'linear_logistic',
      featureTransform: 'identity_v1', trainerOptions: interactionLinearOptions,
      coefficients: interactionLinearFit.coefficients },
    { candidateId: 'interaction-cross-term', modelFamily: 'interaction_logistic',
      featureTransform: 'identity_plus_domain_pairwise_interactions_v1', trainerOptions: interactionModelOptions,
      coefficients: interactionFit.coefficients }
  ],
  selectionRows: interactionSelectionRows,
  featureNames: interactionFeatureNames
});
assert.equal(interactionSelection.selectedCandidateId, 'interaction-cross-term');
assert.ok(interactionSelection.candidateScores.find(score => score.candidateId === 'interaction-cross-term').weightedLogLoss
  < interactionSelection.candidateScores.find(score => score.candidateId === 'interaction-linear').weightedLogLoss,
'held-out clusters prefer the interaction model when the synthetic target contains a state × sequence conjunction');
assert.notEqual(interactionTrainingClusters[0], interactionSelectionClusters[0],
  'interaction capacity is compared using independent source-match clusters');

const widerFeatureNames = ['signal', 'state_a', 'state_b', 'state_c'];
const widerSelectionRows = rows.map(row => ({
  ...row,
  features: { signal: row.features.signal, state_a: 0, state_b: 0, state_c: 0 }
}));
assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    { candidateId: 'linear-wide', modelFamily: 'linear_logistic', featureTransform: 'identity_v1',
      trainerOptions: linearTrainerOptions, coefficients: Array(5).fill(0) },
    { candidateId: 'quadratic-wide', modelFamily: 'quadratic_logistic',
      featureTransform: 'identity_plus_elementwise_squares_v1',
      trainerOptions: quadraticTrainerOptions, coefficients: Array(9).fill(0) }
  ],
  selectionRows: widerSelectionRows,
  featureNames: widerFeatureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'quadratic model families are excluded below three decisive observations per fitted coefficient');

const changedDrawFeatures = rows.map(row => row.terminalOutcome === 'draw'
  ? { ...row, features: { signal: 999999 } } : row);
const drawExcluded = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: changedDrawFeatures,
  featureNames
});
assert.deepEqual(drawExcluded.candidateScores, selected.candidateScores,
  'draw feature values are retained in row provenance but excluded from binary log-loss');

const fourClusterRows = rows.map((row, index) => ({
  ...row,
  sourceMatchClusterId: clusterIds[index % 4]
}));
assert.equal(fourClusterRows.filter(row => row.terminalOutcome !== 'draw').length, 25);
assert.equal(new Set(fourClusterRows.filter(row => row.terminalOutcome !== 'draw')
  .map(row => row.sourceMatchClusterId)).size, 4);
assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: fourClusterRows,
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'five independent decisive source matches are required even when the row floor is met');

const reversed = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: candidateFits.slice().reverse(),
  selectionRows: rows.slice().reverse(),
  featureNames
});
assert.equal(reversed.selectedCandidateId, selected.selectedCandidateId);
assert.deepEqual(reversed.candidateScores, selected.candidateScores);
assert.equal(reversed.rowsSha256, selected.rowsSha256,
  'selection digest is independent of input row order');

const tied = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    { candidateId: 'z-candidate', modelFamily: 'linear_logistic', featureTransform: 'identity_v1', trainerOptions: candidateFits[0].trainerOptions, coefficients: [0, 0] },
    { candidateId: 'a-candidate', modelFamily: 'linear_logistic', featureTransform: 'identity_v1', trainerOptions: candidateFits[1].trainerOptions, coefficients: [0, 0] }
  ],
  selectionRows: rows,
  featureNames
});
assert.equal(tied.selectedCandidateId, 'a-candidate',
  'equal model-selection scores use the frozen lexical candidate-ID tie-break');

assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows.slice(6),
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'model selection requires a minimum decisive-row count and independent match support');

assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows.map((row, index) => index === 0
    ? { ...row, features: { signal: NaN } } : row),
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_FEATURES_INVALID');

assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows.concat(rows[0]),
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_RECEIPT_DUPLICATE');

// Candidate-continuation calibration is fitted only from the separately
// declared calibration partition. This pure optimizer probe uses synthetic
// numbers only; it cannot create R824 receipts, model artifacts or predictions.
const calibrationPredictions = [];
for (let clusterIndex = 0; clusterIndex < 6; clusterIndex += 1) {
  const cluster = (clusterIndex + 41).toString(16).padStart(64, '0');
  for (const row of [
    { rawProbability: 0.08, outcome: 'opponent_side_win' },
    { rawProbability: 0.18, outcome: 'opponent_side_win' },
    { rawProbability: 0.82, outcome: 'policy_side_win' },
    { rawProbability: 0.94, outcome: 'policy_side_win' }
  ]) {
    const clipped = Math.max(1e-6, Math.min(1 - 1e-6, row.rawProbability));
    calibrationPredictions.push({
      ...row,
      logit: Math.log(clipped / (1 - clipped)),
      sourceMatchClusterId: cluster
    });
  }
}
const platt = ContinuationModel.fitSourceMatchWeightedPlatt(calibrationPredictions);
assert.equal(platt.kind, 'cluster_weighted_platt');
assert.ok(platt.coefficients.slope >= 0);
assert.equal(platt.clusterCount, 6);
const lowCalibrated = ContinuationModel.applyCandidateContinuationWprCalibration(0.2, platt);
const highCalibrated = ContinuationModel.applyCandidateContinuationWprCalibration(0.8, platt);
assert.ok(lowCalibrated < highCalibrated,
  'held-out Platt calibration preserves the selected model ranking');
assert.ok(Number.isFinite(lowCalibrated) && lowCalibrated >= 0 && lowCalibrated <= 1);
assert.ok(Number.isFinite(highCalibrated) && highCalibrated >= 0 && highCalibrated <= 1);
const saturatedLow = ContinuationModel.applyCandidateContinuationWprCalibration(0, platt);
const saturatedHigh = ContinuationModel.applyCandidateContinuationWprCalibration(1, platt);
assert.ok(Number.isFinite(saturatedLow) && saturatedLow >= 0 && saturatedLow <= 1);
assert.ok(Number.isFinite(saturatedHigh) && saturatedHigh >= 0 && saturatedHigh <= 1);
assert.ok(saturatedLow < saturatedHigh,
  'probability clipping keeps saturated raw predictions on the same calibrated monotone scale');
const duplicatedOneMatch = calibrationPredictions.concat(
  calibrationPredictions.filter(row => row.sourceMatchClusterId === calibrationPredictions[0].sourceMatchClusterId)
);
const sameMatchWeighting = ContinuationModel.fitSourceMatchWeightedPlatt(duplicatedOneMatch);
assert.equal(sameMatchWeighting.kind, platt.kind);
assert.equal(sameMatchWeighting.clusterCount, platt.clusterCount);
assert.ok(Math.abs(sameMatchWeighting.coefficients.intercept - platt.coefficients.intercept) < 1e-12
  && Math.abs(sameMatchWeighting.coefficients.slope - platt.coefficients.slope) < 1e-12,
'duplicating all rows from one match cannot increase that match total calibration weight');
assert.throws(() => ContinuationModel.fitSourceMatchWeightedPlatt(
  calibrationPredictions.slice(0, 19)
), error => error.code === 'WPR_CONTINUATION_CALIBRATION_SUPPORT_INSUFFICIENT',
'calibration requires its independent decisive-row floor');
assert.throws(() => ContinuationModel.fitSourceMatchWeightedPlatt(
  calibrationPredictions.map(row => ({ ...row, outcome: 'policy_side_win' }))
), error => error.code === 'WPR_CONTINUATION_CALIBRATION_SUPPORT_INSUFFICIENT',
'calibration requires both decisive terminal outcomes');
assert.throws(() => ContinuationModel.createCandidateContinuationWprEvaluator({
  model: {}, calibration: {}, featureProvider: () => ({}),
  featureProviderIdentity: {}, featureProviderIdentitySha256: '0'.repeat(64),
  receiptValidator: () => ({})
}), error => error.code === 'WPR_CONTINUATION_MODEL_INVALID',
'candidate-continuation evaluator rejects caller-supplied validator injection through its exact input contract');
assert.match(
  require('node:fs').readFileSync(require('node:path').resolve(__dirname,
    '../training/wpr/candidate_continuation_wpr_model.js'), 'utf8'),
  /const R824 = __require\(['"]src\/strategy\/opponent_policy_ensemble\.js['"]\)/,
  'the Node-only continuation evaluator must share the producer-owned R824 module instance'
);
assert.equal(typeof ContinuationModel.validateCandidateContinuationRuntimeReceipt, 'function');
assert.throws(() => ContinuationModel.validateCandidateContinuationRuntimeReceipt(
  authenticSyntheticContinuationReceipt, {}
), error => error.code === 'WPR_RUNTIME_CANDIDATE_CONTINUATION_EVIDENCE_INELIGIBLE',
'authentic same-process receipts reach the evaluator receipt validator, then stop at the explicit synthetic-evidence boundary');
assert.throws(() => ContinuationModel.validateCandidateContinuationRuntimeReceipt(
  authenticSyntheticContinuationReceipt, { candidateHandle: 'candidate:forged' }
), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
'the WPR runtime wrapper must pass expected candidate bindings to the exact R824 producer before the synthetic-evidence gate');
assert.throws(() => ContinuationModel.validateCandidateContinuationRuntimeReceipt(
  structuredClone(authenticSyntheticContinuationReceipt), {}
), error => error.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
'structured clones are rejected by the producer-owned same-process brand before any feature extraction');

// A caller-authored source-backed-looking forecast has no public way to obtain
// a trusted capability. The consumer must not execute injected code to inspect it.
assert.equal(typeof ContinuationModel.brandValidatedCandidateContinuationForecast, 'undefined',
  'no public helper may mint the forecast capability');
assert.equal(typeof ContinuationModel.isValidatedCandidateContinuationForecast, 'undefined',
  'the training module exposes no forecast-verification API to caller-injected evaluators');

const reversedCalibration = ContinuationModel.fitSourceMatchWeightedPlatt(
  calibrationPredictions.map(row => ({
    ...row,
    outcome: row.outcome === 'policy_side_win' ? 'opponent_side_win' : 'policy_side_win'
  }))
);
assert.equal(reversedCalibration.kind, 'identity_fallback',
  'a negative held-out calibration slope must not reverse the trained model ranking');
assert.equal(ContinuationModel.applyCandidateContinuationWprCalibration(0.73, reversedCalibration), 0.73);
assert.throws(() => ContinuationModel.applyCandidateContinuationWprCalibration(1.2, platt),
  error => error.code === 'WPR_CONTINUATION_CALIBRATION_PROBABILITY_INVALID');

process.stdout.write('R419 continuation model-selection and held-out calibration contracts passed\n');
