'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');

const DIGEST = value => String(value).repeat(64);
const ROOT_ID = 'r824-r381-root-paladin';
const RESPONDER_ID = 'r824-r381-opponent-cleric';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R381 Engine response fixture; not observed opponent behavior, source legality, R509 evidence or a production policy claim';

function makeCombatant({
  id, side, className, position, hp, maxHP = hp, attackCore, attackEquipment = 0
}) {
  const unit = api.effects.makeCombatant({
    id, side, class: className, position, hp, maxHP, shield: 0,
    tokens: 100, tokensMax: 100,
    advancedResourceName: className === 'Cleric' ? 'Grace' : 'Oath',
    resource: 0, resourceMax: 100, armorPenBuff: 0,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0,
    attackCore, attackEquipment, petAttackContribution: 0,
    defenseCore: 5, defenseEquipment: 0,
    petDefenseContribution: 0, petDefenseRaw: 0
  });
  unit.position = position;
  unit.poisonTurns = 0;
  unit.bleedStacks = 0;
  unit.bleedTurns = 0;
  return unit;
}

function makeScenario(scenarioId, responderEquipment) {
  const root = makeCombatant({
    id: ROOT_ID, side: 'ally', className: 'Paladin', position: 1,
    hp: 100000, maxHP: 100000, attackCore: 20000
  });
  const responder = makeCombatant({
    id: RESPONDER_ID, side: 'enemy', className: 'Cleric', position: 1,
    hp: 65000, maxHP: 65000, attackCore: 3000, attackEquipment: responderEquipment
  });
  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 38101 + responderEquipment,
    initialActorId: ROOT_ID,
    initiativeOrder: [ROOT_ID, RESPONDER_ID],
    initialStateCluster: 'r824-r381-token-conservation',
    syntheticOnly: true,
    initialState: [root, responder]
  };
}

const scenarios = [
  makeScenario('r824-r381-response-standard', 0),
  makeScenario('r824-r381-response-higher-attack-world', 400)
];
const declaredSkillsByClass = new Map();
const declaredNativeSkillsByClass = new Map();

function declaredSkills(className) {
  if (!declaredSkillsByClass.has(className)) {
    declaredSkillsByClass.set(className, runner.listCatalogAttackSkills(className));
  }
  return declaredSkillsByClass.get(className);
}

function declaredNativeSkills(className) {
  if (!declaredNativeSkillsByClass.has(className)) {
    declaredNativeSkillsByClass.set(className, runner.listCatalogNativeActionSkills(className));
  }
  return declaredNativeSkillsByClass.get(className);
}

const slashCost = skillRules.getSkill('Slash').cost;
const powerSlashCost = skillRules.getSkill('Power Slash').cost;
assert.equal(slashCost, 0);
assert.ok(Number.isSafeInteger(powerSlashCost) && powerSlashCost > slashCost,
  'the control slot must consume more canonical tokens than Slash');

function makeTokenTransition(actor, skill) {
  return {
    cost: skill.cost,
    gain: 0,
    max: actor.tokensMax,
    costPhase: 'after_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  };
}

function makeExcludedUnit(unit, actor) {
  return {
    unitId: String(unit.id),
    reason: String(unit.side) === String(actor.side)
      ? 'same_side_not_attackable' : 'defeated_target',
    evidence: FIXTURE_EVIDENCE
  };
}

function makeExcludedSkill(skillName) {
  return {
    skillName,
    status: 'excluded',
    reasonCode: 'r824_r381_fixture_skill_exclusion',
    reason: 'This synthetic fixture exposes only the declared response slots.',
    evidence: FIXTURE_EVIDENCE
  };
}

function makeExcludedNativeAction(skillName) {
  return {
    skillName,
    status: 'excluded',
    reasonCode: 'r824_r381_fixture_native_action_exclusion',
    reason: 'This synthetic fixture exposes no native support actions.',
    evidence: FIXTURE_EVIDENCE
  };
}

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R381 fixture received an unknown actor');
  const eligibleTargetIds = roster
    .filter(unit => unit.slotVacant !== true && unit.side !== actor.side
      && unit.alive === true && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const eligibleSet = new Set(eligibleTargetIds);
  const excludedUnits = roster.filter(unit => !eligibleSet.has(String(unit.id)))
    .map(unit => makeExcludedUnit(unit, actor));

  const activeSkills = String(actor.id) === RESPONDER_ID
    ? ['Power Slash', 'Slash'] : ['Slash'];
  const declaredSkillNames = declaredSkills(actor.class);
  const activeSkillSet = new Set(activeSkills);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkillSet.has(skillName))
    .map(makeExcludedSkill);
  const declaredNativeActionNames = declaredNativeSkills(actor.class);
  const excludedNativeActions = declaredNativeActionNames.map(makeExcludedNativeAction);

  const actions = [];
  for (const skillName of activeSkills) {
    const skill = skillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-r381:' + context.scenarioId + ':' + String(currentActorId)
          + ':' + skillName + ':' + targetId,
        actorId: String(currentActorId),
        skill: skillName,
        kind: 'atk',
        targetId,
        cost: skill.cost,
        turnBonus: 1
      };
      if (skill.cost > 0) {
        action.tokenTransition = makeTokenTransition(actor, skill);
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
  structuredClone(scenarios[0].initialState), ROOT_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_r381_root_preflight', ply: 0 }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
assert.equal(rootProvided.actions.length, 1);
assert.equal(rootProvided.actions[0].skill, 'Slash');
const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState, ROOT_ID, rootProvided
);
assert.equal(rootCandidates.length, 1);

const responderPreflight = legalActionsProvider(
  structuredClone(scenarios[0].initialState), RESPONDER_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_r381_response_preflight', ply: 1 }
);
assert.deepEqual(
  responderPreflight.actions.map(action => action.skill),
  ['Power Slash', 'Slash'],
  'the Engine candidate provider must preserve the ordered high-cost and zero-cost response slots'
);
assert.equal(responderPreflight.actions[0].tokenTransition.cost, powerSlashCost);
assert.equal(responderPreflight.actions[1].tokenTransition, undefined);
const responderSelectorInput = StrategicObservation.buildActorObservableSelectorInput({
  roster: scenarios[0].initialState,
  actorId: RESPONDER_ID,
  legalActions: responderPreflight.actions,
  perspectiveSide: 'enemy',
  ply: 1
});
assert.deepEqual(responderSelectorInput.candidates.map(candidate => candidate.cost),
  [powerSlashCost, slashCost],
  'the Engine legal-action provider must expose own-data canonical costs to R381 without inferring cost from skill name');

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
  id: 'r824-synthetic-r381-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    rootSkill: 'Slash',
    responderSkills: ['Power Slash', 'Slash'],
    responderTokenCost: powerSlashCost,
    responseOrder: ['Power Slash', 'Slash'],
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-synthetic-r381-opponent-state-worlds',
  version: 'v1',
  configSha256: DIGEST('a'),
  sourceSha256: DIGEST('b')
};

const conservingPolicy = Ensemble.createR381TokenConservationPolicyDescriptor({
  id: 'r824-r381-engine-token-conservation'
});
const spendingControlPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-engine-token-spending-control',
  version: 'r376-token-spending-control-v1',
  seed: 38101,
  defaultProfile: { rotationSlots: ['Power Slash'], targetType: 'st_low' }
});
assert.notEqual(conservingPolicy.configSha256, spendingControlPolicy.configSha256);

const capturedRuns = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  runner.runCounterfactualActionComparison = function captureR381Comparison(args) {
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
        ? 'r824-r381-world-standard'
        : 'r824-r381-world-higher-attack',
      scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824-r381-world-' + String(index + 1),
      evidenceSha256: DIGEST(index === 0 ? 'c' : 'd')
    })),
    opponentPolicies: [conservingPolicy, spendingControlPolicy],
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
  runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
}

assert.deepEqual(evaluation.evaluation.coverage, {
  expectedCellCount: 4,
  completedCellCount: 4,
  missingCellKeys: [],
  gridComplete: true
}, 'R381 must complete both response policies in both source-state worlds: '
  + JSON.stringify(evaluation.diagnostics.cells));
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.equal(capturedRuns.length, 4);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 4);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.omittedCellReceiptCount, 0);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.notScheduledReceiptCount, 0);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.complete, true);

const runsByCell = new Map(capturedRuns.map(run =>
  [run.scenarioId + '|' + run.policyId, run]
));
for (const cell of evaluation.evaluation.worldCells) {
  const scenario = cell.worldId.endsWith('standard') ? scenarios[0] : scenarios[1];
  const run = runsByCell.get(scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id);
  assert.ok(run, 'every world-policy cell must retain its exact Engine comparison');
  const comparison = run.comparison;
  assert.equal(comparison.metadata.syntheticOnly, true);
  assert.equal(comparison.traces.length, 1);
  assert.equal(comparison.decisions.length, 1);
  assert.deepEqual(
    comparison.decisions[0].rootLegalActions.map(action => runner.counterfactualActionExecutionKey(action)),
    rootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
    'both policies must use the same single verified controlled-side root candidate'
  );

  const trace = comparison.traces[0];
  const responseEvents = trace.events.filter(event =>
    event.actorId === RESPONDER_ID && event.type === 'attack_action');
  const terminal = trace.events.filter(event => event.type === 'terminal').at(-1);
  assert.ok(terminal && terminal.outcomeKnown === true,
    'every R381/control branch must reach a known terminal Engine result');

  const expectedSkill = cell.opponentPolicyIdentity.id === conservingPolicy.id
    ? 'Slash' : 'Power Slash';
  assert.ok(responseEvents.length >= 2,
    'the response policy must receive repeated natural turns before terminal resolution');
  assert.ok(responseEvents.every(event => event.skill === expectedSkill),
    'the policy must make the same cost-ranked choice on each current legal response set');

  let cumulativeTokensSpent = 0;
  for (const event of responseEvents) {
    const before = event.stateBeforeSnapshot.find(unit => String(unit.id) === RESPONDER_ID);
    const after = event.stateAfterSnapshot.find(unit => String(unit.id) === RESPONDER_ID);
    assert.ok(before && after, 'every response must preserve its actor token snapshots');
    if (expectedSkill === 'Slash') {
      assert.equal(event.tokenTransition, null,
        'the zero-cost R381 choice must retain the Engine explicit no-transition value');
      assert.equal(after.tokens, before.tokens,
        'R381 must preserve the Engine token ledger when it chooses the canonical zero-cost action');
    } else {
      assert.ok(event.tokenTransition);
      assert.equal(event.tokenTransition.cost, powerSlashCost);
      assert.equal(event.tokenTransition.afterCost, event.tokenTransition.before - powerSlashCost);
      assert.equal(after.tokens, before.tokens - powerSlashCost,
        'the R376 spending control must debit the exact canonical Power Slash cost');
      cumulativeTokensSpent += powerSlashCost;
    }
  }
  assert.equal(terminal.winnerSide, expectedSkill === 'Slash' ? 'ally' : 'enemy',
    'the bounded fixture should expose the trade-off: low-cost responses conserve tokens, high-damage responses spend them');

  const candidateOutcome = cell.candidateOutcomes[0];
  assert.equal(candidateOutcome.candidateHandle, 'candidate:0');
  assert.equal(candidateOutcome.complete, true);
  assert.equal(candidateOutcome.terminal, true);
  const receipt = candidateOutcome.continuationReceipt;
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
  assert.equal(receipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);
}
assert.equal(
  evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  evaluation.evaluation.worldCells.flatMap(cell =>
    cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)).length
);
console.log(
  'R824 R381 Engine integration passed: two opponent-state worlds × token-conserving/spending policies; repeated native Engine token ledger checks and four validated continuation receipts; synthetic-only.'
);
