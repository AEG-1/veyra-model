'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');
const advancedResource = global.__require('src/core/advanced_resource.js');

const DIGEST = value => String(value).repeat(64);
const ROOT_ID = 'r824-party-ap-root-paladin';
const CLERIC_ID = 'r824-party-ap-opponent-cleric';
const BREACH_TARGET_ID = 'r824-party-ap-opponent-paladin-5';
const PARTY_AP_RECIPIENT_ID = 'r824-party-ap-opponent-paladin-2';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R824 native Sanctified Breach response fixture; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';

function makeCombatant({
  id,
  side,
  className,
  position,
  hp,
  maxHP = hp,
  attackCore,
  attackEquipment = 0,
  defenseCore = 5
}) {
  const unit = api.effects.makeCombatant({
    id, side, class: className, position, hp, maxHP, shield: 0,
    tokens: 100, tokensMax: 100,
    advancedResourceName: className === 'Cleric' ? 'Grace' : 'Oath',
    resource: 0, resourceMax: 100, armorPenBuff: 0.03,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0,
    attackCore, attackEquipment, petAttackContribution: 0,
    defenseCore, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
  });
  unit.position = position;
  // Explicit neutral status and a 3% baseline AP contribution are synthetic fixture inputs.
  // These values are synthetic fixture state, not inferred live data.
  unit.poisonTurns = 0;
  unit.miracleThreadHealCut = 0;
  unit.reviveShieldAmount = 0;
  unit.reviveShieldTurns = 0;
  return unit;
}

function makeScenario(scenarioId, clericAttackEquipment) {
  const initialState = [];
  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    const allyId = position === 1
      ? ROOT_ID : 'r824-party-ap-ally-paladin-' + position;
    const enemyId = position === 1
      ? CLERIC_ID : position === 5
        ? BREACH_TARGET_ID : 'r824-party-ap-opponent-paladin-' + position;
    const ally = makeCombatant({
      id: allyId,
      side: 'ally',
      className: 'Paladin',
      position,
      hp: 100000,
      attackCore: position === 1 ? 50000 : 30000,
      defenseCore: 30000
    });
    const enemy = makeCombatant({
      id: enemyId,
      side: 'enemy',
      className: position === 1 ? 'Cleric' : 'Paladin',
      position,
      // The position-2 recipient survives the opening responses, then
      // attacks while the native party AP source is active.
      hp: position === 1 ? 110000 : position === 2 ? 120000 : 60000,
      maxHP: position === 1 ? 110000 : position === 2 ? 120000 : 60000,
      attackCore: position === 1 ? 1000 : position === 2 ? 28000 : 8000,
      attackEquipment: position === 1 ? clericAttackEquipment : 0
    });
    if (position === 2) {
      enemy.poisonTurns = 1;
      enemy.poisoned = true;
    }
    initialState.push(ally, enemy);
    initiativeOrder.push(allyId, enemyId);
  }
  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82480 + clericAttackEquipment,
    initialActorId: ROOT_ID,
    initiativeOrder,
    initialStateCluster: 'r824-opponent-native-party-ap-response',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-party-ap-response-standard', 0),
  makeScenario('r824-party-ap-response-higher-attack-world', 200)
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

assert.ok(declaredSkills('Cleric').includes('Power Slash'));
assert.ok(declaredSkills('Cleric').includes('Slash'));
assert.ok(declaredNativeSkills('Cleric').includes('Sanctified Breach'));
assert.equal(skillRules.getSkill('Sanctified Breach').kind, 'support');
assert.equal(skillRules.getSkill('Sanctified Breach').cost, 3);

function makeExcludedUnit(unit, actor) {
  return {
    unitId: String(unit.id),
    reason: String(unit.side) === String(actor.side)
      ? 'same_side_not_attackable'
      : 'defeated_target',
    evidence: FIXTURE_EVIDENCE
  };
}

function makeExcludedSkill(skillName) {
  return {
    skillName,
    status: 'excluded',
    reasonCode: 'r824_party_ap_fixture_inventory_exclusion',
    reason: 'This synthetic actor fixture exposes only its declared attack slots.',
    evidence: FIXTURE_EVIDENCE
  };
}

function makeExcludedNativeAction(skillName) {
  return {
    skillName,
    status: 'excluded',
    reasonCode: 'r824_party_ap_fixture_native_action_exclusion',
    reason: 'This synthetic actor fixture does not expose this native support action.',
    evidence: FIXTURE_EVIDENCE
  };
}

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

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R824 Sanctified Breach fixture received an unknown actor');
  const eligibleTargetIds = roster
    .filter(unit => unit.slotVacant !== true && unit.side !== actor.side
      && unit.alive === true && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const eligibleSet = new Set(eligibleTargetIds);
  const excludedUnits = roster.filter(unit => !eligibleSet.has(String(unit.id)))
    .map(unit => makeExcludedUnit(unit, actor));
  const activeSkills = actor.class === 'Cleric' ? ['Power Slash', 'Slash'] : ['Slash'];
  const declaredSkillNames = declaredSkills(actor.class);
  const activeSkillSet = new Set(activeSkills);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkillSet.has(skillName)).map(makeExcludedSkill);
  const declaredNativeActionNames = declaredNativeSkills(actor.class);
  const livingSameSideRecipients = roster.filter(unit => unit.slotVacant !== true
    && String(unit.side) === String(actor.side) && unit.alive === true && Number(unit.hp) > 0);
  const refreshActive = livingSameSideRecipients.some(unit =>
    Number(unit.partyArmorPenTurns) > 0
      || Number(unit.partyArmorPenBuff) > 0
      || unit.partyArmorPenSkipNextOwnerEnd === true
      || unit.partyArmorPenApplierId != null);
  const actorResource = advancedResource.readAdvancedResource(actor);
  // R173 validates every supplied native candidate on every scheduled turn,
  // not only the slot currently selected by R376. Once the first Breach gains
  // +25 Grace, stop advertising this bounded resolver on the next turn.
  const breachResourceReady = ['Grace', 'Zeal'].includes(actor.advancedResourceName)
    && actorResource.value === 0 && actorResource.max === 100;
  const breachAvailable = declaredNativeActionNames.includes('Sanctified Breach')
    && livingSameSideRecipients.length >= 1
    && livingSameSideRecipients.length <= 5
    && breachResourceReady
    && !refreshActive;
  const nativeActionNames = breachAvailable ? ['Sanctified Breach'] : [];
  const excludedNativeActions = declaredNativeActionNames
    .filter(skillName => !nativeActionNames.includes(skillName)).map(makeExcludedNativeAction);
  const nativeActionTargetCoverage = breachAvailable ? [{
    skillName: 'Sanctified Breach',
    evaluatedUnitIds: roster.map(unit => String(unit.id)),
    eligibleUnitIds: livingSameSideRecipients.map(unit => String(unit.id)).sort(),
    excludedUnits: roster
      .filter(unit => !livingSameSideRecipients.some(target => String(target.id) === String(unit.id)))
      .map(unit => ({
        unitId: String(unit.id),
        reason: 'not a living same-side occupied party-AP recipient in this synthetic state',
        evidence: FIXTURE_EVIDENCE
      }))
  }] : [];
  const actions = [];
  for (const skillName of activeSkills) {
    const skill = skillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-party-ap-response:' + context.scenarioId + ':'
          + currentActorId + ':' + skillName + ':' + targetId,
        actorId: String(currentActorId),
        skill: skillName,
        kind: 'atk',
        targetId,
        turnBonus: 1
      };
      if (skill.cost > 0) {
        action.tokenTransition = makeTokenTransition(actor, skill);
        action.tokenTransitionEvidence = FIXTURE_EVIDENCE;
      }
      actions.push(action);
    }
  }
  if (breachAvailable) {
    const skill = skillRules.getSkill('Sanctified Breach');
    actions.push({
      actionId: 'r824-party-ap-response:' + context.scenarioId + ':'
        + currentActorId + ':Sanctified Breach:party',
      actorId: String(currentActorId),
      skill: 'Sanctified Breach',
      kind: 'support',
      targetId: null,
      targetIds: [],
      targetCount: livingSameSideRecipients.length,
      turnBonus: 1,
      resourceTransition: {
        gain: 25,
        max: 100,
        consumeAtMax: false,
        gainOnlyIfAlive: true
      },
      resourceTransitionEvidence: FIXTURE_EVIDENCE,
      tokenTransition: makeTokenTransition(actor, skill),
      tokenTransitionEvidence: FIXTURE_EVIDENCE,
      buffRate: 0.10,
      durationFullTurns: 1,
      expiryClock: 'recipient_owner_turn'
    });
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
      nativeActionNames,
      excludedNativeActions,
      unresolvedNativeActions: [],
      nativeActionTargetCoverage,
      actionSetCompleteness: 'complete',
      trainingEligible: false,
      winProbabilityEligible: false,
      fixtureQualification: 'synthetic_test_only'
    },
    actions
  };
}

const paladinSupportProbe = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  'r824-party-ap-opponent-paladin-3',
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_party_ap_paladin_native_inventory_preflight', ply: 0 }
);
assert.ok(paladinSupportProbe.coverage.declaredNativeActionNames.every(name => name !== 'Sanctified Breach'),
  'the synthetic Paladin responder inventory must not declare Cleric-only Sanctified Breach');
assert.ok(paladinSupportProbe.actions.every(action => action.skill !== 'Sanctified Breach'),
  'non-Cleric responders must not receive an undeclared native party-support action');

const clericBreachProbe = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  CLERIC_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_party_ap_cleric_native_inventory_preflight', ply: 0 }
);
const expectedRecipientIds = scenarios[0].initialState
  .filter(unit => unit.side === 'enemy' && unit.alive === true && unit.hp > 0)
  .map(unit => String(unit.id)).sort();
const breachCandidates = clericBreachProbe.actions
  .filter(action => action.skill === 'Sanctified Breach');
assert.equal(breachCandidates.length, 1);
const breachCandidate = breachCandidates[0];
assert.equal(breachCandidate.kind, 'support');
assert.equal(breachCandidate.targetId, null);
assert.deepEqual(breachCandidate.targetIds, []);
assert.equal(breachCandidate.targetCount, 5);
assert.equal(breachCandidate.buffRate, 0.10);
assert.equal(breachCandidate.durationFullTurns, 1);
assert.equal(breachCandidate.expiryClock, 'recipient_owner_turn');
assert.deepEqual(breachCandidate.resourceTransition, {
  gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
});
assert.equal(breachCandidate.tokenTransition.cost, 3);
assert.deepEqual(
  clericBreachProbe.coverage.nativeActionTargetCoverage[0].eligibleUnitIds.slice().sort(),
  expectedRecipientIds,
  'party support coverage includes every living same-side recipient including the caster'
);
assert.deepEqual(advancedResource.readAdvancedResource(
  scenarios[0].initialState.find(unit => String(unit.id) === CLERIC_ID)
), { value: 0, max: 100, sourceKey: 'resource' });

const graceSpentRoster = structuredClone(scenarios[0].initialState);
const graceSpentCleric = graceSpentRoster.find(unit => String(unit.id) === CLERIC_ID);
graceSpentCleric.resource = 25;
const graceSpentProbe = legalActionsProvider(graceSpentRoster, CLERIC_ID, {
  scenarioId: scenarios[0].scenarioId, phase: 'r824_party_ap_grace_spent_preflight', ply: 1
});
assert.equal(graceSpentProbe.actions.some(action => action.skill === 'Sanctified Breach'), false,
  'once the Cleric has the native +25 Grace result, its later action set must not advertise the bounded 0/100-only Breach resolver');

const missingBreachCoverage = structuredClone(clericBreachProbe);
missingBreachCoverage.coverage.nativeActionTargetCoverage = [];
assert.throws(
  () => runner.validateActionSet(scenarios[0].initialState, CLERIC_ID, missingBreachCoverage),
  /coverage\.nativeActionTargetCoverage/,
  'R173 must fail closed when an active Sanctified Breach action has no recipient partition'
);
const partialBreachCoverage = structuredClone(clericBreachProbe);
partialBreachCoverage.coverage.nativeActionTargetCoverage[0].eligibleUnitIds.pop();
assert.throws(
  () => runner.validateActionSet(scenarios[0].initialState, CLERIC_ID, partialBreachCoverage),
  /Sanctified Breach target coverage/,
  'R173 must reject a party-support partition that omits a living same-side recipient'
);

const activeBreachRoster = structuredClone(scenarios[0].initialState);
const activeRecipient = activeBreachRoster.find(unit => String(unit.id) === PARTY_AP_RECIPIENT_ID);
activeRecipient.partyArmorPenTurns = 1;
activeRecipient.partyArmorPenBuff = 0.10;
activeRecipient.partyArmorPenApplierId = CLERIC_ID;
activeRecipient.armorPenBuff = 0.13;
const refreshProbe = legalActionsProvider(activeBreachRoster, CLERIC_ID, {
  scenarioId: scenarios[0].scenarioId, phase: 'r824_party_ap_refresh_fail_closed_preflight', ply: 5
});
assert.equal(refreshProbe.actions.some(action => action.skill === 'Sanctified Breach'), false,
  'an already-active party AP recipient suppresses a new candidate while refresh/stacking is unresolved');

const rootProvided = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  ROOT_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_party_ap_root_preflight', ply: 0 }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
assert.equal(rootProvided.actions.length, 5);
assert.ok(rootProvided.actions.every(action => action.skill === 'Slash'));
assert.deepEqual(
  rootProvided.actions.map(action => String(action.targetId)).sort(),
  [
    CLERIC_ID,
    'r824-party-ap-opponent-paladin-2',
    'r824-party-ap-opponent-paladin-3',
    'r824-party-ap-opponent-paladin-4',
    BREACH_TARGET_ID
  ].sort()
);
const rootCandidates = runner.validateActionSet(scenarios[0].initialState, ROOT_ID, rootProvided);
assert.equal(rootCandidates.length, 5);
assert.ok(rootCandidates.every(action => action.skill === 'Slash'
  && action.tokenTransition === undefined));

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
  id: 'r824-synthetic-native-party-ap-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-synthetic-native-party-ap-legal-actions',
    rootSkill: 'Slash',
    clericSkills: ['Power Slash', 'Slash'],
    supportSkill: 'Sanctified Breach',
    partyArmorPenRate: 0.10,
    partyArmorPenDurationFullTurns: 1,
    partyArmorPenExpiryClock: 'recipient_owner_turn',
    tokenCost: 3,
    graceGain: 25,
    graceStart: 0,
    graceMax: 100,
    recipientSet: 'complete_living_same_side_roster_including_caster',
    refreshPolicy: 'fail_closed_when_any_recipient_has_active_party_ap',
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-synthetic-native-party-ap-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};

const breachPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-opponent-cleric-party-breach-response',
  version: 'r376-native-party-ap-response-v1',
  seed: 82483,
  defaultProfile: {
    rotationSlots: ['Sanctified Breach', 'Power Slash'],
    targetType: 'st_low'
  }
});
const attackPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-opponent-cleric-attack-control',
  version: 'r376-native-party-ap-response-v1',
  seed: 82483,
  defaultProfile: {
    rotationSlots: ['Power Slash'],
    targetType: 'st_low'
  }
});
assert.notEqual(breachPolicy.configSha256, attackPolicy.configSha256,
  'party-support and attack-only policies must have distinct identities');

const capturedRuns = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  runner.runCounterfactualActionComparison = function captureR824BreachComparison(args) {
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
        ? 'r824-party-ap-response-world-standard'
        : 'r824-party-ap-response-world-higher-attack',
      scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824-party-ap-response-world-' + String(index + 1),
      evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
    })),
    opponentPolicies: [breachPolicy, attackPolicy],
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 5,
    maxCells: 4,
    maxTotalBranches: 20
  });
} finally {
  runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
}

assert.deepEqual(evaluation.evaluation.coverage, {
  expectedCellCount: 4,
  completedCellCount: 4,
  missingCellKeys: [],
  gridComplete: true
}, 'R824 native Sanctified Breach cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.equal(capturedRuns.length, 4);
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === 5
    && cell.candidateOutcomes.every((row, index) =>
      row.complete === true
        && row.terminal === true
        && row.candidateHandle === 'candidate:' + String(index)
    )
), 'all world-policy cells must complete the same five verified controlled-actor candidates');

const runsByCell = new Map(capturedRuns.map(run =>
  [run.scenarioId + '|' + run.policyId, run]
));
for (const cell of evaluation.evaluation.worldCells) {
  const run = runsByCell.get(
    (cell.worldId.endsWith('standard')
      ? scenarios[0].scenarioId
      : scenarios[1].scenarioId) + '|' + cell.opponentPolicyIdentity.id
  );
  assert.ok(run, 'every R824 world-policy cell must retain its exact underlying R173 comparison');
  const comparison = run.comparison;
  assert.equal(comparison.metadata.syntheticOnly, true);
  assert.equal(comparison.traces.length, 5);
  assert.equal(comparison.decisions.length, 1);
  assert.deepEqual(
    comparison.decisions[0].rootLegalActions.map(action => runner.counterfactualActionExecutionKey(action)),
    rootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
    'the same full controlled-actor root candidate set must be preserved in every world-policy cell'
  );

  for (const trace of comparison.traces) {
    const events = trace.events;
    const rootEvent = events.find(event => event.type === 'attack_action'
      && event.actorId === ROOT_ID && event.skill === 'Slash');
    assert.ok(rootEvent, 'the fixed controlled-actor root candidate must execute through R173');
    assert.ok(rootCandidates.some(action => String(action.targetId) === rootEvent.targetId),
      'each forced root branch must use one member of the verified candidate set');

    const breachEvent = events.find(event => event.type === 'native_action'
      && event.actorId === CLERIC_ID && event.skill === 'Sanctified Breach');
    const partyApAttack = events.find(event => event.type === 'attack_action'
      && event.actorId === PARTY_AP_RECIPIENT_ID && event.skill === 'Slash');
    assert.ok(partyApAttack,
      'the position-2 recipient Paladin must execute its natural attack slot');

    if (cell.opponentPolicyIdentity.id === breachPolicy.id) {
      assert.ok(breachEvent,
        'the R376 rotation must select native Sanctified Breach from the declared Cleric candidate set');
      assert.equal(breachEvent.targetId, null);
      assert.deepEqual(breachEvent.targetIds, []);
      assert.equal(breachEvent.supportEffect.effect, 'party_armor_penetration');
      assert.equal(breachEvent.supportEffect.buffRate, 0.10);
      assert.equal(breachEvent.supportEffect.durationFullTurns, 1);
      assert.equal(breachEvent.supportEffect.expiryClock, 'recipient_owner_turn');
      assert.equal(breachEvent.supportEffect.appliedById, CLERIC_ID);
      assert.deepEqual(
        breachEvent.supportEffect.recipientIds.slice().sort(),
        scenarios[0].initialState
          .filter(unit => unit.side === 'enemy' && unit.alive === true && unit.hp > 0)
          .map(unit => String(unit.id)).sort()
      );
      assert.equal(breachEvent.supportRecipientsBefore.length, 5);
      assert.equal(breachEvent.supportRecipientsAfter.length, 5);
      for (const recipient of breachEvent.supportRecipientsAfter) {
        assert.equal(recipient.partyArmorPenBuff, 0.10);
        assert.equal(recipient.partyArmorPenTurns, 1);
        assert.equal(recipient.armorPenBuff, 0.13,
          'the 10% party source is additive to, not a replacement for, the 3% baseline');
        assert.equal(recipient.partyArmorPenApplierId, CLERIC_ID);
        assert.equal(recipient.partyArmorPenSkipNextOwnerEnd, recipient.unitId === CLERIC_ID);
      }
      assert.equal(breachEvent.tokenTransition.cost, 3);
      assert.equal(breachEvent.tokenTransition.afterCost, breachEvent.tokenTransition.before - 3);
      assert.equal(breachEvent.resourceTransition.beforeAction, 0);
      assert.equal(breachEvent.resourceTransition.appliedGain, 25);
      assert.equal(breachEvent.resourceTransition.after, 25,
        'native support event exposes the Grace 0/100 → +25 transition');

      const casterOwnerEnd = events.find((event, index) => index > events.indexOf(breachEvent)
        && event.type === 'owner_turn_end' && event.actorId === CLERIC_ID);
      assert.ok(casterOwnerEnd);
      const casterBeforeEnd = casterOwnerEnd.stateBeforeSnapshot.find(unit => String(unit.id) === CLERIC_ID);
      const casterAfterEnd = casterOwnerEnd.stateAfterSnapshot.find(unit => String(unit.id) === CLERIC_ID);
      assert.equal(casterBeforeEnd.partyArmorPenTurns, 1);
      assert.equal(casterBeforeEnd.partyArmorPenSkipNextOwnerEnd, true);
      assert.equal(casterAfterEnd.partyArmorPenTurns, 1);
      assert.equal(casterAfterEnd.partyArmorPenSkipNextOwnerEnd, false);

      const recipientOwnerStart = events.find(event => event.type === 'owner_turn_start'
        && event.actorId === PARTY_AP_RECIPIENT_ID);
      assert.ok(recipientOwnerStart?.ownerTurnStateAfter,
        'the Poison owner-start event must carry the Party AP lifecycle snapshot');
      const recipientStartState = recipientOwnerStart.ownerTurnStateAfter.find(unit =>
        unit.unitId === PARTY_AP_RECIPIENT_ID);
      assert.equal(recipientStartState.armorPenBuff, 0.13);
      assert.equal(recipientStartState.partyArmorPenBuff, 0.10);
      assert.equal(recipientStartState.partyArmorPenTurns, 1);
      assert.equal(recipientStartState.partyArmorPenApplierId, CLERIC_ID);
      assert.equal(recipientStartState.partyArmorPenSkipNextOwnerEnd, false);

      const attackBefore = partyApAttack.stateBeforeSnapshot.find(unit =>
        String(unit.id) === PARTY_AP_RECIPIENT_ID);
      assert.equal(attackBefore.armorPenBuff, 0.13);
      assert.equal(attackBefore.partyArmorPenBuff, 0.10);
      assert.equal(attackBefore.partyArmorPenTurns, 1);

      const controlRun = capturedRuns.find(run =>
        run.scenarioId === (cell.worldId.endsWith('standard')
          ? scenarios[0].scenarioId : scenarios[1].scenarioId)
          && run.policyId === attackPolicy.id);
      assert.ok(controlRun, 'the same world must include its attack-only policy cell');
      const controlTrace = controlRun.comparison.traces.find(candidateTrace => {
        const candidateRoot = candidateTrace.events.find(event => event.type === 'attack_action'
          && event.actorId === ROOT_ID && event.skill === 'Slash');
        return candidateRoot?.targetId === rootEvent.targetId;
      });
      assert.ok(controlTrace, 'the paired control must preserve the same forced root candidate');
      const controlPartyApAttack = controlTrace.events.find(event => event.type === 'attack_action'
        && event.actorId === PARTY_AP_RECIPIENT_ID && event.skill === 'Slash');
      assert.ok(controlPartyApAttack, 'the same teammate must attack in the paired control branch');
      assert.ok(partyApAttack.retaliationDamage < controlPartyApAttack.retaliationDamage,
        'the native party AP contribution must reduce the later attack\'s retaliation stage under the maintained combat formula');
      assert.equal(partyApAttack.targetDamage, controlPartyApAttack.targetDamage,
        'the maintained armor-penetration contract changes retaliation damage, not target-side damage');

      const recipientOwnerEnd = events.find(event => event.type === 'owner_turn_end'
        && event.actorId === PARTY_AP_RECIPIENT_ID);
      assert.ok(recipientOwnerEnd);
      const recipientBeforeEnd = recipientOwnerEnd.stateBeforeSnapshot.find(unit =>
        String(unit.id) === PARTY_AP_RECIPIENT_ID);
      const recipientAfterEnd = recipientOwnerEnd.stateAfterSnapshot.find(unit =>
        String(unit.id) === PARTY_AP_RECIPIENT_ID);
      assert.equal(recipientBeforeEnd.partyArmorPenTurns, 1);
      assert.equal(recipientBeforeEnd.partyArmorPenBuff, 0.10);
      assert.equal(recipientAfterEnd.partyArmorPenTurns, 0);
      assert.equal(recipientAfterEnd.partyArmorPenBuff, 0);
      assert.equal(recipientAfterEnd.partyArmorPenApplierId, null);
      assert.equal(recipientAfterEnd.partyArmorPenSkipNextOwnerEnd, false);
      assert.equal(recipientAfterEnd.armorPenBuff, 0.03);
      assert.equal(recipientOwnerEnd.ownerTurnEnd.partyArmorPenTurns, 0);

      const nextClericTurn = events.find((event, index) => index > events.indexOf(breachEvent)
        && event.actorId === CLERIC_ID
        && ['attack_action', 'native_action'].includes(event.type));
      assert.ok(nextClericTurn);
      assert.equal(nextClericTurn.type, 'attack_action');
      assert.equal(nextClericTurn.skill, 'Power Slash');
      assert.equal(nextClericTurn.tokenTransition.cost, 9);
      assert.equal(nextClericTurn.tokenTransition.afterCost, nextClericTurn.tokenTransition.before - 9);
      const clericAfterOwnerEnd = events.find((event, index) => index > events.indexOf(nextClericTurn)
        && event.type === 'owner_turn_end' && event.actorId === CLERIC_ID);
      assert.ok(clericAfterOwnerEnd);
      const clericAfterExpiry = clericAfterOwnerEnd.stateAfterSnapshot.find(unit =>
        String(unit.id) === CLERIC_ID);
      assert.equal(clericAfterExpiry.partyArmorPenTurns, 0);
      assert.equal(clericAfterExpiry.partyArmorPenBuff, 0);
      assert.equal(clericAfterExpiry.armorPenBuff, 0.03);
    } else {
      assert.equal(cell.opponentPolicyIdentity.id, attackPolicy.id);
      assert.equal(breachEvent, undefined);
      assert.ok(events.some(event => event.type === 'attack_action'
        && event.actorId === CLERIC_ID && event.skill === 'Power Slash'));
      const controlRecipientBefore = partyApAttack.stateBeforeSnapshot.find(unit =>
        String(unit.id) === PARTY_AP_RECIPIENT_ID);
      assert.equal(controlRecipientBefore.armorPenBuff, 0.03);
      assert.equal(controlRecipientBefore.partyArmorPenBuff, 0);
      assert.equal(controlRecipientBefore.partyArmorPenTurns, 0);
    }

    const terminal = events.filter(event => event.type === 'terminal').at(-1);
    assert.ok(terminal, 'the native party AP response rollout must reconcile a terminal Engine result');
    assert.equal(terminal.winnerSide, 'ally');
  }

    for (const row of cell.candidateOutcomes) {
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt));
    assert.strictEqual(Ensemble.validateSimulatorCreatedContinuationReceipt(row.continuationReceipt, {
      rootDecisionPointSha256: runner.hashJson(row.continuationReceipt.rootDecisionPointIdentity),
      sourceWorldIdentity: row.continuationReceipt.sourceWorldIdentity,
      opponentPolicyIdentity: row.continuationReceipt.opponentPolicyIdentity,
      simulatorIdentity: row.continuationReceipt.simulatorIdentity,
      rolloutConfigurationSha256: row.continuationReceipt.rolloutConfigurationSha256,
      trajectorySha256: row.continuationReceipt.trajectorySha256,
      terminalStateSha256: row.continuationReceipt.terminalStateSha256,
      continuationStateSha256: row.continuationReceipt.continuation.stateSha256,
      continuationObservationSha256: row.continuationReceipt.continuation.observationSha256,
      continuationCursor: row.continuationReceipt.continuation.cursor,
      featureCutoff: 'pre_action_exclusive',
      postDecisionOutcomeIncluded: false
    }), row.continuationReceipt);
  }
}

const receipts = evaluation.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)
);
assert.equal(receipts.length, 20);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 20);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.complete, true);

console.log(
  'R824 native Sanctified Breach response integration passed: the same five verified root candidates run across 2 worlds × 2 R376 policies; native 10% party AP reduces a teammate\'s retaliation damage on its later attack, survives the caster\'s application owner-end, expires at each recipient\'s own first owner-end, preserves the 3% baseline, and settles the canonical three-token/+25 Grace transition; attack-only control and 20 simulator receipts pass; synthetic-only.'
);
