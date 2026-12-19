'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');
const StrategicObservation = require('../src/strategy/strategic_observation.js');

const DIGEST = value => String(value).repeat(64);
const ROOT_ID = 'r824-r389-root-paladin';
const RESPONDER_ID = 'r824-r389-opponent-paladin';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R389 Engine response fixture; not observed opponent behavior, source legality, R509 evidence or a production policy claim';

assert.equal(Ensemble.R389_POLICY_VERSION, 'r389-full-meter-ultimate-discharge-v1');
assert.ok(Ensemble.R389_SUPPORTED_ULTIMATES.includes('Sanctified Verdict'));
assert.equal(typeof Ensemble.createR389FullMeterUltimateDischargePolicyDescriptor, 'function');

function makeCombatant({
  id, side, position, hp, maxHP = hp, attackCore, resource = 0, resourceMax = 100
}) {
  const unit = api.effects.makeCombatant({
    id, side, class: 'Paladin', position, hp, maxHP, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
    resource, resourceMax, armorPenBuff: 0,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0,
    attackCore, attackEquipment: 0, petAttackContribution: 0,
    defenseCore: 5, defenseEquipment: 0,
    petDefenseContribution: 0, petDefenseRaw: 0
  });
  unit.position = position;
  unit.poisonTurns = 0;
  unit.bleedStacks = 0;
  unit.bleedTurns = 0;
  return unit;
}

function makeScenario(scenarioId, responderResource) {
  const root = makeCombatant({
    id: ROOT_ID, side: 'ally', position: 1,
    hp: 100000, maxHP: 100000, attackCore: 20000
  });
  const responder = makeCombatant({
    id: RESPONDER_ID, side: 'enemy', position: 1,
    hp: 65000, maxHP: 65000, attackCore: 3000,
    resource: responderResource, resourceMax: 100
  });
  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 38901 + responderResource,
    initialActorId: ROOT_ID,
    initiativeOrder: [ROOT_ID, RESPONDER_ID],
    initialStateCluster: 'r824-r389-ultimate-resource',
    syntheticOnly: true,
    initialState: [root, responder]
  };
}

const scenarios = [
  makeScenario('r824-r389-full-meter', 100),
  makeScenario('r824-r389-not-full-meter', 99)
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
const sanctifiedVerdictCost = skillRules.getSkill('Sanctified Verdict').cost;
assert.equal(slashCost, 0);
assert.ok(Number.isSafeInteger(powerSlashCost) && powerSlashCost > slashCost);
assert.ok(Number.isSafeInteger(sanctifiedVerdictCost) && sanctifiedVerdictCost > slashCost);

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
    reasonCode: 'r824_r389_fixture_skill_exclusion',
    reason: 'This synthetic fixture exposes only the declared response slots.',
    evidence: FIXTURE_EVIDENCE
  };
}

function makeExcludedNativeAction(skillName) {
  return {
    skillName,
    status: 'excluded',
    reasonCode: 'r824_r389_fixture_native_action_exclusion',
    reason: 'This synthetic fixture exposes no native support actions.',
    evidence: FIXTURE_EVIDENCE
  };
}

function legalActionsProvider(roster, currentActorId) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R389 fixture received an unknown actor');
  const eligibleTargetIds = roster
    .filter(unit => unit.slotVacant !== true && unit.side !== actor.side
      && unit.alive === true && unit.hp > 0)
    .map(unit => String(unit.id)).sort();
  const eligibleSet = new Set(eligibleTargetIds);
  const excludedUnits = roster.filter(unit => !eligibleSet.has(String(unit.id)))
    .map(unit => makeExcludedUnit(unit, actor));

  const activeSkills = String(actor.id) === RESPONDER_ID
    ? (actor.resource === actor.resourceMax && actor.resourceMax === 100
      ? ['Power Slash', 'Sanctified Verdict'] : ['Power Slash'])
    : ['Slash'];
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
        actionId: 'r824-r389:' + String(currentActorId) + ':' + skillName + ':' + targetId,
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
      if (skillName === 'Sanctified Verdict') {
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

const fullMeterRoster = structuredClone(scenarios[0].initialState);
const notFullMeterRoster = structuredClone(scenarios[1].initialState);
const responderActions = legalActionsProvider(fullMeterRoster, RESPONDER_ID).actions;
assert.deepEqual(responderActions.map(action => action.skill),
  ['Power Slash', 'Sanctified Verdict'],
  'the source provider controls the exact ordered legal set; R389 must not add candidates');

function selectorInput(roster) {
  return StrategicObservation.buildActorObservableSelectorInput({
    roster,
    actorId: RESPONDER_ID,
    legalActions: legalActionsProvider(roster, RESPONDER_ID).actions,
    perspectiveSide: 'enemy',
    ply: 1
  });
}

const fullMeterInput = selectorInput(fullMeterRoster);
const notFullMeterInput = selectorInput(notFullMeterRoster);
const fullMeterActorRef = fullMeterInput.observation.perspective.actorRef;
const fullMeterActorObservation = fullMeterInput.observation.units
  .find(unit => unit.ref === fullMeterActorRef);
assert.ok(fullMeterActorObservation);
assert.equal(fullMeterActorObservation.public.resource, 100);
assert.equal(fullMeterActorObservation.public.resourceMax, 100);
const notFullMeterActorRef = notFullMeterInput.observation.perspective.actorRef;
const notFullMeterActorObservation = notFullMeterInput.observation.units
  .find(unit => unit.ref === notFullMeterActorRef);
assert.ok(notFullMeterActorObservation);
assert.equal(notFullMeterActorObservation.public.resource, 99);
assert.equal(notFullMeterActorObservation.public.resourceMax, 100);

const ultimateDescriptor = Ensemble.createR389FullMeterUltimateDischargePolicyDescriptor({
  id: 'r824-r389-full-meter-ultimate-discharge'
});
const ultimatePolicy = ultimateDescriptor.createPolicy();
assert.equal(ultimatePolicy.describe().qualification,
  'unweighted_simulator_policy_alternative_not_observed_behavior');
assert.equal(ultimatePolicy.describe().liveActionAuthority, false);
assert.equal(ultimatePolicy.selectAction(fullMeterInput), 'candidate:1',
  '100/100 actor resource should select the supported ultimate in the exact candidate set');
assert.equal(ultimatePolicy.selectAction(notFullMeterInput), 'candidate:0',
  '99/100 actor resource must not be rounded or treated as full meter');

const rootProvided = legalActionsProvider(
  structuredClone(scenarios[0].initialState), ROOT_ID
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
assert.equal(rootProvided.actions.length, 1);
assert.equal(rootProvided.actions[0].skill, 'Slash');
const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState, ROOT_ID, rootProvided
);
assert.equal(rootCandidates.length, 1);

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
  id: 'r824-synthetic-r389-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    rootSkill: 'Slash',
    responderSkills: ['Power Slash', 'Sanctified Verdict'],
    responderTokenCosts: [powerSlashCost, sanctifiedVerdictCost],
    resourceWorlds: [100, 99],
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-synthetic-r389-opponent-state-worlds',
  version: 'v1',
  configSha256: DIGEST('a'),
  sourceSha256: DIGEST('b')
};

const baselinePolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-power-slash-control',
  version: 'r376-power-slash-control-v1',
  seed: 38901,
  defaultProfile: { rotationSlots: ['Power Slash'], targetType: 'st_low' }
});
assert.notEqual(ultimateDescriptor.configSha256, baselinePolicy.configSha256);

const capturedRuns = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  runner.runCounterfactualActionComparison = function captureR389Comparison(args) {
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
        ? 'r824-r389-world-full-meter'
        : 'r824-r389-world-not-full-meter',
      scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824-r389-world-' + String(index + 1),
      evidenceSha256: DIGEST(index === 0 ? 'c' : 'd')
    })),
    opponentPolicies: [ultimateDescriptor, baselinePolicy],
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
}, 'R389 must complete both policies in both source-state worlds: '
  + JSON.stringify(evaluation.diagnostics.cells));
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.equal(capturedRuns.length, 4);

const runsByCell = new Map(capturedRuns.map(run =>
  [run.scenarioId + '|' + run.policyId, run]));
for (const cell of evaluation.evaluation.worldCells) {
  const scenario = cell.worldId === 'r824-r389-world-full-meter' ? scenarios[0] : scenarios[1];
  const run = runsByCell.get(scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id);
  assert.ok(run, 'every world-policy cell must retain its exact Engine comparison');
  assert.equal(run.comparison.metadata.syntheticOnly, true);
  assert.equal(run.comparison.traces.length, 1);
  const trace = run.comparison.traces[0];
  const responseEvents = trace.events.filter(event =>
    event.actorId === RESPONDER_ID && event.type === 'attack_action');
  assert.ok(responseEvents.length >= 1,
    'each comparison must expose a natural Engine response decision');
  const expectedSkill = cell.opponentPolicyIdentity.id === ultimateDescriptor.id
    && scenario.initialState.find(unit => String(unit.id) === RESPONDER_ID).resource === 100
    ? 'Sanctified Verdict' : 'Power Slash';
  assert.equal(responseEvents[0].skill, expectedSkill,
    'R389 must rank only the full-meter supported ultimate; all other paths retain the first candidate or control policy');
  if (expectedSkill === 'Sanctified Verdict') {
    const event = responseEvents[0];
    assert.equal(event.resourceBefore.value, 100,
      'the Engine response event must snapshot the actor at exact full Oath before the ultimate');
    assert.equal(event.resourceBefore.max, 100);
    assert.equal(event.resourceTransition?.status, 'applied');
    assert.equal(event.resourceTransition.beforeAction, 100);
    assert.equal(event.resourceTransition.beforeGain, 0,
      'the Engine must consume the full meter before applying the captured post-action gain');
    assert.equal(event.resourceTransition.max, 100);
    assert.equal(event.resourceTransition.consumedBeforeGain, true);
    assert.equal(event.resourceTransition.requestedGain, 25);
    assert.equal(event.resourceTransition.gainAllowed, true);
    assert.equal(event.resourceTransition.appliedGain, 25);
    assert.equal(event.resourceTransition.after, 25);
    assert.equal(event.resourceAfter.value, 25,
      'the exact Engine state must retain the canonical 25/100 post-ultimate meter');
    assert.equal(event.resourceAfter.max, 100);
  } else {
    const expectedResource = scenario.initialState.find(unit => String(unit.id) === RESPONDER_ID).resource;
    assert.equal(responseEvents[0].resourceTransition, null,
      'a non-ultimate response must not invent an advanced-resource transition');
    assert.equal(responseEvents[0].resourceBefore.value, expectedResource);
    assert.equal(responseEvents[0].resourceAfter.value, expectedResource,
      'Power Slash/control paths must leave the actor resource untouched');
    assert.equal(responseEvents[0].resourceBefore.max, 100);
    assert.equal(responseEvents[0].resourceAfter.max, 100);
  }
}
console.log(
  'R824 R389 integration passed: public ensemble descriptor selects a supported ultimate only at exact 100/100 actor resource, against a separate Engine policy baseline; synthetic-only.'
);
