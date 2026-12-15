'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');
assert.equal(skillRules.getSkill('Brand of Guilt').riders.applyNextCasterActionMark, 0.25,
  'the maintained Inquisitor skill catalog must expose the source-owned 1.25 mark rider');

const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic 1v1 legal-action envelope; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';
const casterId = 'r824-brand-inquisitor';
const targetId = 'r824-brand-target-paladin';

function combatant({
  id,
  side,
  className,
  position,
  hp,
  attackCore,
  defenseCore
}) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: className,
    position,
    hp,
    maxHP: hp,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: className === 'Inquisitor' ? 'Zeal' : 'Oath',
    resource: 0,
    resourceMax: 100,
    armorPenBuff: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    attackCore,
    attackEquipment: 0,
    petAttackContribution: 0,
    defenseCore,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

const initialState = [
  combatant({
    id: casterId,
    side: 'ally',
    className: 'Inquisitor',
    position: 1,
    hp: 100000,
    attackCore: 600,
    defenseCore: 5
  }),
  combatant({
    id: targetId,
    side: 'enemy',
    className: 'Paladin',
    position: 1,
    // Brand of Guilt is defensive-family and only applies the mark; the
    // same Inquisitor's 12x Power Slash then ends this synthetic branch.
    hp: 1000,
    attackCore: 1,
    defenseCore: 1000
  })
];

const scenario = {
  scenarioId: 'r824-brand-guilt-mark-lifecycle-synthetic',
  sourceMatchId: 'r824-brand-guilt-mark-lifecycle-synthetic-match',
  sourceMatchStartedAtMs: 100,
  sourceMatchFinalAtMs: 3000,
  scenarioStartedAtMs: 110,
  randomSeed: 82415,
  initialActorId: casterId,
  initiativeOrder: [casterId, targetId],
  initialStateCluster: 'r824-brand-guilt-mark-lifecycle-synthetic-cluster',
  syntheticOnly: true,
  initialState
};

function createLegalActionsProvider() {
  return function legalActionsProvider(roster, actorId, context = {}) {
    const actor = roster.find(unit => String(unit.id) === String(actorId));
    if (!actor) throw new Error('R824 Brand of Guilt fixture received an unknown actor');

    // The root action is Brand of Guilt. The Paladin then responds with
    // Judgment Bash before the Inquisitor's next-caster-action Power Slash.
    const isCaster = String(actorId) === casterId;
    const skillName = isCaster
      ? (context.ply === 0 ? 'Brand of Guilt' : 'Power Slash')
      : 'Judgment Bash';
    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
    assert.ok(declaredSkillNames.includes(skillName),
      actor.class + ' fixture does not declare ' + skillName);

    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && String(unit.side) !== String(actor.side)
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
    const excludedSkills = declaredSkillNames
      .filter(name => name !== skillName)
      .map(name => ({
        skillName: name,
        status: 'excluded',
        reasonCode: 'r824_brand_mark_fixture_inventory_exclusion',
        reason: 'This synthetic actor fixture exposes only its selected attack slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const excludedNativeActions = declaredNativeActionNames.map(name => ({
      skillName: name,
      status: 'excluded',
      reasonCode: 'r824_brand_mark_fixture_native_action_exclusion',
      reason: 'This focused fixture does not declare native support actions.',
      evidence: FIXTURE_EVIDENCE
    }));
    const cost = skillRules.getSkill(skillName).cost;
    const actions = eligibleTargetIds.map(target => {
      const action = {
        actionId: 'r824-brand-mark:' + context.ply + ':' + actorId + ':' + target,
        actorId: String(actorId),
        skill: skillName,
        kind: 'atk',
        targetId: target,
        turnBonus: 1
      };
      if (cost > 0) {
        action.tokenTransition = {
          cost,
          gain: 0,
          max: actor.tokensMax,
          costPhase: 'after_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        };
        action.tokenTransitionEvidence = FIXTURE_EVIDENCE;
      }
      return action;
    });

    return {
      complete: true,
      evidence: FIXTURE_EVIDENCE,
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleTargetIds,
        excludedUnits,
        declaredSkillNames,
        skillNames: [skillName],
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

const legalActionsProvider = createLegalActionsProvider();
const rootProvided = legalActionsProvider(initialState, casterId, {
  scenarioId: scenario.scenarioId,
  phase: 'r824_brand_guilt_root_check',
  ply: 0,
  branchId: 'r824-brand-guilt-root-check'
});
const rootCandidates = runner.validateActionSet(initialState, casterId, rootProvided);
assert.equal(rootCandidates.length, 1);
assert.equal(rootCandidates[0].skill, 'Brand of Guilt');
assert.equal(rootCandidates[0].targetId, targetId);

const providerIdentity = {
  id: 'r824-brand-guilt-synthetic-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-brand-guilt-synthetic-legal-actions',
    fixtureEvidence: FIXTURE_EVIDENCE,
    rootSkill: 'Brand of Guilt',
    interveningOpponentSkill: 'Judgment Bash',
    continuationSkill: 'Power Slash'
  })
};
const opponentPolicyIdentity = {
  id: 'r824-brand-guilt-opponent-first-legal',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-brand-guilt-opponent-first-legal',
    selection: 'first supplied legal action'
  })
};
const continuationPolicyIdentity = {
  id: 'r824-brand-guilt-inquisitor-first-legal',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-brand-guilt-inquisitor-first-legal',
    selection: 'first supplied legal action'
  })
};

const result = runner.runCounterfactualActionComparison({
  scenarios: [scenario],
  legalActionsProvider,
  opponentPolicy: actions => actions[0],
  opponentPolicyId: opponentPolicyIdentity.id,
  opponentPolicyVersion: opponentPolicyIdentity.version,
  opponentPolicyConfigHash: opponentPolicyIdentity.configSha256,
  legalActionProviderId: providerIdentity.id,
  legalActionProviderConfigHash: providerIdentity.configSha256,
  continuationPolicy: 'actor_observable_policy',
  informationMode: 'full_information_diagnostic',
  actorObservablePolicy: () => 'candidate:0',
  actorObservablePolicyId: continuationPolicyIdentity.id,
  actorObservablePolicyVersion: continuationPolicyIdentity.version,
  actorObservablePolicyConfigHash: continuationPolicyIdentity.configSha256,
  perspectiveSide: 'ally',
  searchPlies: 2,
  nodeBudget: 8,
  maxPlies: 64,
  maxCandidates: 1,
  maxTotalBranches: 1
});

assert.equal(result.metadata.syntheticOnly, true);
assert.equal(result.decisions.length, 1);
assert.equal(result.decisions[0].rootLegalActions.length, 1);
assert.equal(result.decisions[0].rootLegalActions[0].skill, 'Brand of Guilt');
assert.equal(result.traces.length, 1);
assert.equal(result.rows[0].branchTraceComplete, true);
assert.equal(result.traces[0].events.some(event => event.type === 'terminal'), true);

const attackEvents = result.traces[0].events.filter(event => event.type === 'attack_action');
assert.ok(attackEvents.length >= 3,
  'the synthetic branch must include Brand of Guilt, the intervening opponent action, and the Inquisitor continuation');

const rootEvent = attackEvents[0];
const opponentResponse = attackEvents[1];
const inquisitorContinuation = attackEvents.find((event, index) =>
  index > 0 && event.actorId === casterId && event.skill === 'Power Slash');

assert.equal(rootEvent.actorId, casterId);
assert.equal(rootEvent.skill, 'Brand of Guilt');
assert.equal(rootEvent.targetId, targetId);
assert.deepEqual(rootEvent.targetMarkTransitions.consumed, []);
assert.deepEqual(rootEvent.targetMarkTransitions.applied, [{
  targetId,
  mark: {
    applierId: casterId,
    multiplier: 1.25,
    turns: 1,
    source: 'Brand of Guilt'
  }
}]);

const expectedMark = {
  applierId: casterId,
  multiplier: 1.25,
  turns: 1,
  source: 'Brand of Guilt'
};
const rootTarget = rootEvent.stateAfterSnapshot.find(unit => String(unit.id) === targetId);
assert.deepEqual(rootTarget.targetMarks, [expectedMark],
  'Brand of Guilt must create its source-owned 1.25 mark on the exact root target');

assert.equal(opponentResponse.actorId, targetId);
assert.equal(opponentResponse.skill, 'Judgment Bash');
assert.equal(opponentResponse.targetId, casterId);
assert.deepEqual(opponentResponse.targetMarkTransitions.consumed, []);
const responseTargetBefore = opponentResponse.stateBeforeSnapshot.find(unit => String(unit.id) === targetId);
const responseTargetAfter = opponentResponse.stateAfterSnapshot.find(unit => String(unit.id) === targetId);
assert.deepEqual(responseTargetBefore.targetMarks, [expectedMark]);
assert.deepEqual(responseTargetAfter.targetMarks, [expectedMark],
  'the opposing actor action must not consume a mark owned by the Inquisitor');

assert.ok(inquisitorContinuation,
  'the same Inquisitor must take a later action after the opposing response');
assert.equal(inquisitorContinuation.targetId, targetId);
assert.equal(inquisitorContinuation.targetMarkMultiplier, 1.25,
  'the Inquisitor follow-up attack must read the active 1.25 source-owned mark');
assert.deepEqual(inquisitorContinuation.targetMarkTransitions.consumed, [{
  targetId,
  mark: expectedMark
}]);
assert.deepEqual(inquisitorContinuation.targetMarkTransitions.applied, []);
assert.equal(inquisitorContinuation.stateAfterSnapshot
  .find(unit => String(unit.id) === targetId).targetMarks.length, 0,
  'the mark must be consumed after the same caster performs its next attack');
assert.equal(inquisitorContinuation.stateAfterSnapshot
  .flatMap(unit => unit.targetMarks)
  .some(mark => String(mark.applierId) === casterId), false);

const unmarkedFollowupState = structuredClone(inquisitorContinuation.stateBeforeSnapshot);
const unmarkedActor = unmarkedFollowupState.find(unit => String(unit.id) === casterId);
const unmarkedTarget = unmarkedFollowupState.find(unit => String(unit.id) === targetId);
unmarkedTarget.targetMarks = unmarkedTarget.targetMarks.filter(mark =>
  String(mark.applierId) !== casterId);
const unmarkedControl = runner.preflightCatalogAttackAction(unmarkedFollowupState, {
  actionId: 'r824-brand-guilt-unmarked-control',
  actorId: casterId,
  skill: 'Power Slash',
  kind: 'atk',
  targetId,
  turnBonus: 1,
  tokenTransition: {
    cost: skillRules.getSkill('Power Slash').cost,
    gain: 0,
    max: unmarkedActor.tokensMax,
    costPhase: 'after_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  },
  tokenTransitionEvidence: FIXTURE_EVIDENCE
});
const uncappedMarkedDamage = inquisitorContinuation.damageStages.afterExchangeBuff;
const uncappedUnmarkedDamage = unmarkedControl.damageStages.afterExchangeBuff;
const targetHpBeforeFollowup = inquisitorContinuation.stateBeforeSnapshot
  .find(unit => String(unit.id) === targetId).hp;
assert.ok(uncappedMarkedDamage > uncappedUnmarkedDamage,
  'the marked follow-up pre-cap damage must exceed the same Engine attack from the identical unmarked state');
assert.equal(uncappedMarkedDamage,
  Math.round(uncappedUnmarkedDamage * 1.25),
  'the pre-cap damage stage must reconcile to the Engine 1.25 target-mark multiplier');
assert.equal(inquisitorContinuation.targetDamage,
  Math.min(uncappedMarkedDamage, targetHpBeforeFollowup),
  'the resolved damage event must apply the target HP cap after the marked damage stage');

console.log('R824 Brand of Guilt mark lifecycle: PASS (synthetic 1v1 Engine counterfactual trace)');
