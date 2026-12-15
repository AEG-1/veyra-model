'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const { getSkill } = global.__require('src/core/skill_rules.js');
assert.equal(getSkill('Brand of Guilt').riders.applyNextCasterActionMark, 0.25,
  'the maintained skill catalog must expose Brand of Guilt\'s source-owned mark rider');

const FIXTURE_EVIDENCE = 'fixture://r824-engine-brand-of-guilt-target-mark';
const actorId = 'ally-inquisitor-1';
const targetId = 'enemy-paladin-1';
const DIGEST = value => String(value).repeat(64);

function makeCombatant({ id, side, className, hp, attackCore, defenseCore, resourceName }) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: className,
    position: 1,
    hp,
    maxHP: hp,
    shield: 0,
    tokens: 1000,
    tokensMax: 1000,
    advancedResourceName: resourceName,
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
  unit.position = 1;
  return unit;
}

const scenario = {
  scenarioId: 'r824-brand-of-guilt-multi-turn',
  sourceMatchId: 'r824-brand-of-guilt-synthetic-match',
  sourceMatchStartedAtMs: 100,
  sourceMatchFinalAtMs: 3000,
  scenarioStartedAtMs: 110,
  randomSeed: 82461,
  initialActorId: actorId,
  initiativeOrder: [actorId, targetId],
  initialStateCluster: 'r824-synthetic-brand-mark-cluster',
  syntheticOnly: true,
  initialState: [
    makeCombatant({
      id: actorId,
      side: 'ally',
      className: 'Inquisitor',
      hp: 150000,
      attackCore: 600,
      defenseCore: 10000,
      resourceName: 'Zeal'
    }),
    makeCombatant({
      id: targetId,
      side: 'enemy',
      className: 'Paladin',
      hp: 100000,
      attackCore: 600,
      defenseCore: 1000,
      resourceName: 'Oath'
    })
  ]
};

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R824 target-mark fixture received an unknown actor');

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

  const actionSkill = String(currentActorId) === actorId
    ? (Number(context.ply || 0) === 0 ? 'Brand of Guilt' : 'Power Slash')
    : 'Judgment Bash';
  const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
  if (!declaredSkillNames.includes(actionSkill)) {
    throw new Error('R824 fixture skill is not in the actor catalog: ' + actionSkill);
  }
  const excludedSkills = declaredSkillNames
    .filter(skillName => skillName !== actionSkill)
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_target_mark_fixture_inventory_exclusion',
      reason: 'This synthetic fixture exposes only its declared attack slot.',
      evidence: FIXTURE_EVIDENCE
    }));
  const excludedNativeActions = declaredNativeActionNames
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_target_mark_fixture_native_action_exclusion',
      reason: 'This synthetic fixture does not declare native support actions.',
      evidence: FIXTURE_EVIDENCE
    }));

  const actions = eligibleTargetIds.map(targetId => {
    const skillCost = getSkill(actionSkill).cost;
    return {
      actionId: 'r824-brand-mark:' + currentActorId + ':' + actionSkill + ':' + targetId,
      actorId: String(currentActorId),
      skill: actionSkill,
      kind: 'atk',
      targetId,
      turnBonus: 1,
      tokenTransition: {
        cost: skillCost,
        gain: 0,
        max: actor.tokensMax,
        costPhase: 'after_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      },
      tokenTransitionEvidence: FIXTURE_EVIDENCE
    };
  });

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

const result = runner.runCounterfactualActionComparison({
  scenarios: [scenario],
  legalActionsProvider,
  opponentPolicy: actions => actions[0],
  opponentPolicyId: 'r824-brand-mark-opponent-policy',
  opponentPolicyVersion: 'r824-brand-mark-opponent-v1',
  opponentPolicyConfigHash: DIGEST('1'),
  legalActionProviderId: 'r824-brand-mark-legal-provider',
  legalActionProviderConfigHash: DIGEST('2'),
  continuationPolicy: 'actor_observable_policy',
  informationMode: 'full_information_diagnostic',
  actorObservablePolicy: () => 'candidate:0',
  actorObservablePolicyId: 'r824-brand-mark-controlled-policy',
  actorObservablePolicyVersion: 'r824-brand-mark-controlled-v1',
  actorObservablePolicyConfigHash: DIGEST('3'),
  perspectiveSide: 'ally',
  searchPlies: 2,
  nodeBudget: 8,
  maxPlies: 64,
  maxCandidates: 1,
  maxTotalBranches: 1
});

assert.equal(result.metadata.syntheticOnly, true);
assert.equal(result.decisions.length, 1);
assert.equal(result.decisions[0].rootActionSet.legalActionCount, 1,
  'the source-owned mark fixture must preserve its exact one-candidate root set');
assert.equal(result.traces.length, 1);

const trace = result.traces[0];
const attackEvents = trace.events.filter(event => event.type === 'attack_action');
const rootEvent = attackEvents[0];
assert.ok(rootEvent, 'the forced root action must execute through the maintained Engine');
assert.equal(rootEvent.actorId, actorId);
assert.equal(rootEvent.skill, 'Brand of Guilt');
assert.equal(rootEvent.targetId, targetId);
assert.equal(rootEvent.targetMarkMultiplier, 1);

const targetAfterRoot = rootEvent.stateAfterSnapshot.find(unit => String(unit.id) === targetId);
assert.ok(targetAfterRoot);
const rootMark = targetAfterRoot.targetMarks.find(mark =>
  mark.source === 'Brand of Guilt' && String(mark.applierId) === actorId);
assert.deepEqual(rootMark, {
  applierId: actorId,
  multiplier: 1.25,
  source: 'Brand of Guilt',
  turns: 1
}, 'Brand of Guilt must create the source-owned 1.25 next-caster-action mark: '
  + JSON.stringify({ targetHpAfter: rootEvent.targetHpAfter, targetDamage: rootEvent.targetDamage,
    targetAlive: targetAfterRoot.alive, riderEvents: rootEvent.ancillaryEvents }));

const opponentResponse = attackEvents[1];
assert.ok(opponentResponse, 'the opposing policy must act between the root mark and its consumption');
assert.equal(opponentResponse.actorId, targetId);
assert.equal(opponentResponse.skill, 'Judgment Bash');
const targetDuringOpponentResponse = opponentResponse.stateBeforeSnapshot.find(unit =>
  String(unit.id) === targetId);
assert.deepEqual(
  targetDuringOpponentResponse.targetMarks.filter(mark => String(mark.applierId) === actorId),
  [rootMark],
  'the source-owned mark must survive the intervening opposing action'
);

const controlledFollowup = attackEvents.find(event =>
  event.actorId === actorId && event.skill === 'Power Slash');
assert.ok(controlledFollowup,
  'the same controlled actor must receive a later Engine action in this rollout');
assert.ok(attackEvents.indexOf(controlledFollowup) > attackEvents.indexOf(opponentResponse),
  'the opposing response must occur before the marked caster follow-up');
assert.equal(controlledFollowup.targetId, targetId);
assert.equal(controlledFollowup.targetMarkMultiplier, 1.25,
  'the same caster next action must apply the active Brand of Guilt multiplier');

const targetBeforeFollowup = controlledFollowup.stateBeforeSnapshot.find(unit =>
  String(unit.id) === targetId);
assert.deepEqual(
  targetBeforeFollowup.targetMarks.filter(mark => String(mark.applierId) === actorId),
  [rootMark],
  'the mark must still be active immediately before the caster follow-up');
const targetAfterFollowup = controlledFollowup.stateAfterSnapshot.find(unit =>
  String(unit.id) === targetId);
assert.equal(
  targetAfterFollowup.targetMarks.filter(mark => String(mark.applierId) === actorId).length,
  0,
  'the mark must be consumed after the applier next action rather than persisting indefinitely'
);

process.stdout.write(
  'R824 synthetic Engine integration passed: Brand of Guilt mark survived an opponent action, '
    + 'amplified the same caster next attack, and was then consumed. '
    + 'No source-world, qualification, training or live-action authority.\n'
);
