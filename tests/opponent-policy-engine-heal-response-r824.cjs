'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');

const DIGEST = value => String(value).repeat(64);
const ROOT_ID = 'r824-heal-root-paladin';
const HEALER_ID = 'r824-heal-opponent-cleric';
const HEAL_TARGET_ID = 'r824-heal-wounded-paladin';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R824 native Heal response fixture; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';

// Keep the original scenario proportions while bounding the new passive-heal
// contribution inside the ensemble's supported 32-ply continuation horizon.
const SCENARIO_HP_SCALE = 0.75;
const scaledScenarioHp = value => Math.round(value * SCENARIO_HP_SCALE);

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
    resource: 0, resourceMax: 100, armorPenBuff: 0,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0,
    attackCore, attackEquipment, petAttackContribution: 0,
    defenseCore, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
  });
  unit.position = position;
  // Explicit neutral status is required by the maintained R173 Heal contract.
  // These values are synthetic fixture state, not inferred live data.
  unit.poisonTurns = 0;
  unit.miracleThreadHealCut = 0;
  unit.reviveShieldAmount = 0;
  unit.reviveShieldTurns = 0;
  return unit;
}

function makeScenario(scenarioId, healerAttackEquipment) {
  const initialState = [];
  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    const allyId = position === 1
      ? ROOT_ID : 'r824-heal-ally-paladin-' + position;
    const enemyId = position === 1
      ? HEALER_ID : position === 5
        ? HEAL_TARGET_ID : 'r824-heal-enemy-paladin-' + position;
    const ally = makeCombatant({
      id: allyId, side: 'ally', className: 'Paladin', position,
      hp: scaledScenarioHp(100000), attackCore: position === 1 ? 50000 : 30000
    });
    const enemy = makeCombatant({
      id: enemyId, side: 'enemy',
      className: position === 1 ? 'Cleric' : 'Paladin',
      position,
      // Position 4 has the lowest absolute HP but a 40% fraction. Position 3
      // has a 30% fraction, so R380 picks it over R376's first-legal position 4.
      // Position 2 is 60% healthy but has the greatest capped 5%-of-max-HP Heal value,
      // giving R390 a distinct nominal-base-heal estimate target.
      hp: scaledScenarioHp(position === 1 ? 140000
        : position === 2 ? 120000
          : position === 3 ? 30000
            : position === 4 ? 20000 : 30000),
      maxHP: scaledScenarioHp(position === 1 ? 140000
        : position === 2 ? 200000
          : position === 4 ? 50000 : 100000),
      attackCore: position === 1 ? 1000 : 1500,
      attackEquipment: position === 1 ? healerAttackEquipment : 0
    });
    initialState.push(ally, enemy);
    initiativeOrder.push(allyId, enemyId);
  }
  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82480 + healerAttackEquipment,
    initialActorId: ROOT_ID,
    initiativeOrder,
    initialStateCluster: 'r824-opponent-native-heal-response',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-heal-response-standard', 0),
  makeScenario('r824-heal-response-higher-attack-world', 200)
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
assert.ok(declaredNativeSkills('Cleric').includes('Heal'));
assert.equal(skillRules.getSkill('Heal').kind, 'heal');
assert.equal(skillRules.getSkill('Heal').cost, 5);
assert.equal(skillRules.getSkill('Heal').healRate, 0.05);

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
    reasonCode: 'r824_heal_fixture_inventory_exclusion',
    reason: 'This synthetic actor fixture exposes only its declared attack slots.',
    evidence: FIXTURE_EVIDENCE
  };
}

function makeExcludedNativeAction(skillName) {
  return {
    skillName,
    status: 'excluded',
    reasonCode: 'r824_heal_fixture_native_action_exclusion',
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
  if (!actor) throw new Error('R824 native Heal fixture received an unknown actor');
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
  const nativeActionNames = declaredNativeActionNames.includes('Heal') ? ['Heal'] : [];
  const nativeActionSet = new Set(nativeActionNames);
  const excludedNativeActions = declaredNativeActionNames
    .filter(skillName => !nativeActionSet.has(skillName)).map(makeExcludedNativeAction);
  const healTargetRows = nativeActionNames.includes('Heal')
    ? roster.filter(unit => unit.slotVacant !== true
      && String(unit.side) === String(actor.side)
      && unit.alive === true && Number(unit.hp) > 0)
      .sort((left, right) => Number(left.hp) - Number(right.hp)
        || Number(left.position) - Number(right.position)
        || String(left.id).localeCompare(String(right.id)))
    : [];
  const nativeActionTargetCoverage = nativeActionNames.includes('Heal') ? [{
    skillName: 'Heal',
    evaluatedUnitIds: roster.map(unit => String(unit.id)),
    eligibleUnitIds: healTargetRows.map(unit => String(unit.id)).sort(),
    excludedUnits: roster
      .filter(unit => !healTargetRows.some(target => String(target.id) === String(unit.id)))
      .map(unit => ({
        unitId: String(unit.id),
        reason: 'not a living same-side occupied Heal recipient in this synthetic state',
        evidence: FIXTURE_EVIDENCE
      }))
  }] : [];
  const actions = [];
  for (const skillName of activeSkills) {
    const skill = skillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-heal-response:' + context.scenarioId + ':'
          + currentActorId + ':' + skillName + ':' + targetId,
        actorId: String(currentActorId), skill: skillName, kind: 'atk', targetId,
        ...(String(actor.side) === 'enemy' ? { cost: skill.cost } : {}), turnBonus: 1
      };
      if (skill.cost > 0) {
        action.tokenTransition = makeTokenTransition(actor, skill);
        action.tokenTransitionEvidence = FIXTURE_EVIDENCE;
      }
      actions.push(action);
    }
  }
  for (const target of healTargetRows) {
    const skill = skillRules.getSkill('Heal');
    actions.push({
      actionId: 'r824-heal-response:' + context.scenarioId + ':'
        + currentActorId + ':Heal:' + String(target.id),
      actorId: String(currentActorId),
      skill: 'Heal',
      kind: 'heal',
      targetId: String(target.id),
      cost: skill.cost,
      targetIds: [],
      targetCount: 1,
      turnBonus: 1,
      resourceTransition: null,
      tokenTransition: makeTokenTransition(actor, skill),
      tokenTransitionEvidence: FIXTURE_EVIDENCE,
      healMultiplier: 1,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison',
      healMultiplierEvidence: FIXTURE_EVIDENCE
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
  'r824-heal-enemy-paladin-2',
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_heal_paladin_native_inventory_preflight', ply: 0 }
);
assert.ok(paladinSupportProbe.coverage.declaredNativeActionNames.every(name => name !== 'Heal'),
  'the synthetic Paladin responder inventory must not declare Cleric-only Heal');
assert.ok(paladinSupportProbe.actions.every(action => action.skill !== 'Heal'),
  'non-Cleric responders must not receive an undeclared native Heal action');

const clericHealProbe = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  HEALER_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_heal_cleric_native_inventory_preflight', ply: 0 }
);
const expectedHealTargetIds = scenarios[0].initialState
  .filter(unit => unit.side === 'enemy' && unit.alive === true && unit.hp > 0)
  .map(unit => String(unit.id)).sort();
assert.deepEqual(
  clericHealProbe.actions.filter(action => action.skill === 'Heal')
    .map(action => String(action.targetId)).sort(),
  expectedHealTargetIds,
  'native Heal candidates must cover every living same-side recipient exactly once'
);
assert.deepEqual(
  clericHealProbe.coverage.nativeActionTargetCoverage[0].eligibleUnitIds.slice().sort(),
  expectedHealTargetIds
);
assert.ok(clericHealProbe.actions.filter(action => action.skill === 'Heal').every(action =>
  action.healMultiplier === 1 && action.healMultiplierComplete === true
    && action.healMultiplierStage === 'pre_poison'),
  'every synthetic Heal candidate must carry an explicit complete pre_poison multiplier');

const rootProvided = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  ROOT_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_heal_root_preflight', ply: 0 }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
assert.equal(rootProvided.actions.length, 5);
assert.ok(rootProvided.actions.every(action => action.skill === 'Slash'));
assert.deepEqual(
  rootProvided.actions.map(action => String(action.targetId)).sort(),
  [
    HEALER_ID,
    'r824-heal-enemy-paladin-2',
    'r824-heal-enemy-paladin-3',
    'r824-heal-enemy-paladin-4',
    HEAL_TARGET_ID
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
  id: 'r824-synthetic-native-heal-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-synthetic-native-heal-legal-actions',
    rootSkill: 'Slash',
    clericSkills: ['Power Slash', 'Slash'],
    supportSkill: 'Heal',
    healCost: 5,
    healRate: 0.05,
    healMultiplier: 1,
    healMultiplierStage: 'pre_poison',
    healRecipients: 'complete_living_same_side_roster',
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-synthetic-native-heal-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};

const healPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-opponent-cleric-heal-response',
  version: 'r376-native-heal-response-v1',
  seed: 82481,
  defaultProfile: {
    rotationSlots: ['Heal', 'Power Slash'],
    targetType: 'st_low',
    supportTargetRule: 'first_legal'
  }
});
const triagePolicy = Ensemble.createR380SupportTriagePolicyDescriptor({
  id: 'r824-opponent-cleric-r380-health-triage',
  defaultProfile: {
    rotationSlots: ['Heal', 'Power Slash'],
    targetType: 'st_low'
  }
});
const nominalBaseHealPolicy = Ensemble.createR390NominalBaseHealValuePolicyDescriptor({
  id: 'r824-opponent-cleric-r390-nominal-base-heal-neutral-assumption-value',
  defaultProfile: {
    rotationSlots: ['Heal', 'Power Slash'],
    targetType: 'st_low'
  }
});
const tokenConservationPolicy = Ensemble.createR381TokenConservationPolicyDescriptor({
  id: 'r824-opponent-cleric-r381-token-conservation'
});
const attackPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-opponent-cleric-attack-control',
  version: 'r376-native-heal-response-v1',
  seed: 82482,
  defaultProfile: {
    rotationSlots: ['Power Slash'],
    targetType: 'st_low'
  }
});
assert.notEqual(healPolicy.configSha256, triagePolicy.configSha256,
  'the R376 first-legal and R380 health-triage policies must have distinct immutable identities');
assert.notEqual(triagePolicy.configSha256, nominalBaseHealPolicy.configSha256,
  'R380 lowest-fraction triage and R390 nominal-base-heal triage must have distinct immutable identities');
assert.notEqual(nominalBaseHealPolicy.configSha256, attackPolicy.configSha256,
  'the R390 nominal-base-heal policy and attack-only control must have distinct immutable identities');
const nominalBaseHealDescription = nominalBaseHealPolicy.createPolicy().describe();
assert.equal(nominalBaseHealDescription.policyFamily, 'r390_nominal_base_heal_value');
assert.equal(nominalBaseHealDescription.supportTargetRule, 'highest_nominal_base_heal');
assert.equal(nominalBaseHealDescription.healRateSource, 'src/core/skill_rules.js canonical Heal entry');
assert.equal(nominalBaseHealDescription.healValueInterpretation,
  'nominal_base_rate_estimate_only_not_engine_applied_heal');
assert.equal(nominalBaseHealDescription.healValueAssumption,
  'assumes_pre_poison_heal_multiplier_1_and_neutral_recipient_modifiers_for_synthetic_policy_scoring_only');
assert.deepEqual(nominalBaseHealDescription.healValueExcludedInputs, [
  'action.healMultiplier', 'recipient Poison reduction', 'recipient Miracle Thread heal cut'
]);
assert.match(nominalBaseHealDescription.healValueUnknowns,
  /missing.*unknown.*not.*neutral/i);

// Exercise the capped recovery calculation directly: the almost-full small
// recipient can receive only 1 HP, while the larger recipient can receive 10.
{
  const nominalBaseHealProbe = makeHealTargetSelectionInput();
  nominalBaseHealProbe.observation.units[1].public.hp = 99;
  nominalBaseHealProbe.observation.units[2].public.hp = 50;
  nominalBaseHealProbe.observation.units[2].public.maxHP = 200;
  nominalBaseHealProbe.observation.units.push({
    ref: 'self:4',
    side: 'self',
    public: { alive: true, hp: 100, maxHP: 100 }
  });
  nominalBaseHealProbe.candidates.push({
    handle: 'candidate:2', skill: 'Heal', kind: 'heal', target: 'self:4'
  });
  assert.equal(nominalBaseHealPolicy.createPolicy().selectAction(nominalBaseHealProbe),
    'candidate:1',
    'R390 must rank by capped nominal base-heal estimate, not by HP fraction or raw missing HP');
}

// R390 estimates only a nominal base Heal amount. When the actor-observable
// recipient snapshot explicitly reports Poison, the policy refuses to rank it
// as though the Engine-applied heal were known; missing modifier evidence is
// still unknown, not an observed neutral state.
{
  const input = makeHealTargetSelectionInput();
  input.observation.units[1].public.poisonTurns = 1;
  input.observation.units[1].public.poisoned = true;
  const targetPublic = input.observation.units[1].public;
  let propertyGets = 0;
  input.observation.units[1].public = new Proxy(targetPublic, {
    get(target, key, receiver) {
      propertyGets += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  const policy = nominalBaseHealPolicy.createPolicy();
  const stateBefore = policy.snapshotState();
  assert.throws(() => policy.selectAction(input), error =>
    error?.code === 'R390_HEAL_MODIFIERS_UNMODELED'
      && error.targetRef === 'self:2'
      && error.unmodeledRecipientModifiers.includes('poison_reduction'),
  'known Poison must trigger a typed fallback instead of an unsupported applied-heal ranking');
  assert.equal(propertyGets, 0,
    'the known Poison fallback must inspect own data descriptors without invoking getters');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'known unmodeled recipient reductions must not advance or mutate R390 policy state');
}

// A provider may supply a same-response Miracle Thread cut even though the
// current standard actor projection does not expose it. The base-heal policy
// must not mistake a known positive cut for neutral recipient state.
{
  const input = makeHealTargetSelectionInput();
  input.observation.units[2].public.miracleThreadHealCut = 25;
  const policy = nominalBaseHealPolicy.createPolicy();
  const stateBefore = policy.snapshotState();
  assert.throws(() => policy.selectAction(input), error =>
    error?.code === 'R390_HEAL_MODIFIERS_UNMODELED'
      && error.targetRef === 'self:3'
      && error.unmodeledRecipientModifiers.includes('miracle_thread_heal_cut'),
  'known Miracle Thread reduction must trigger a typed fallback');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'known Miracle Thread reduction must not advance or mutate R390 policy state');
}

assert.notEqual(tokenConservationPolicy.configSha256, triagePolicy.configSha256,
  'R381 token conservation must have its own immutable policy identity');

const clericSelectorInput = StrategicObservation.buildActorObservableSelectorInput({
  roster: structuredClone(scenarios[0].initialState),
  actorId: HEALER_ID,
  legalActions: clericHealProbe.actions,
  perspectiveSide: 'enemy',
  ply: 1
});
const costsBySkill = Object.fromEntries(['Power Slash', 'Slash', 'Heal'].map(skillName => [
  skillName,
  [...new Set(clericSelectorInput.candidates
    .filter(candidate => candidate.skill === skillName)
    .map(candidate => candidate.cost))]
]));
assert.deepEqual(costsBySkill, {
  'Power Slash': [skillRules.getSkill('Power Slash').cost],
  Slash: [skillRules.getSkill('Slash').cost],
  Heal: [skillRules.getSkill('Heal').cost]
}, 'R381 must receive canonical own-data token costs for attack and native Heal candidates');
assert.equal(clericSelectorInput.candidates.filter(candidate => candidate.skill === 'Heal').length,
  clericHealProbe.actions.filter(action => action.skill === 'Heal').length,
  'the actor-observable R381 input must retain every declared native Heal target candidate');
const r381ProbeHandle = tokenConservationPolicy.createPolicy().selectAction(clericSelectorInput);
assert.equal(clericSelectorInput.candidates.find(candidate => candidate.handle === r381ProbeHandle)?.skill,
  'Slash', 'R381 must select the zero-cost legal Slash over five-token Heal and higher-cost Power Slash');
const companionOpponent = scenarios[0].initialState.find(unit =>
  String(unit.side) === 'enemy' && String(unit.id) !== HEALER_ID);
assert.ok(companionOpponent, 'the multi-actor response fixture must include a non-Cleric opponent');
const companionPreflight = legalActionsProvider(
  structuredClone(scenarios[0].initialState), String(companionOpponent.id),
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_r381_companion_response_preflight', ply: 1 }
);
const companionSelectorInput = StrategicObservation.buildActorObservableSelectorInput({
  roster: structuredClone(scenarios[0].initialState),
  actorId: String(companionOpponent.id),
  legalActions: companionPreflight.actions,
  perspectiveSide: 'enemy',
  ply: 1
});
assert.ok(companionSelectorInput.candidates.length > 0);
assert.ok(companionSelectorInput.candidates.every(candidate =>
  candidate.cost === skillRules.getSkill(candidate.skill).cost),
'R381 must receive an explicit canonical cost for every non-Cleric opponent response candidate');
assert.equal(tokenConservationPolicy.createPolicy().selectAction(companionSelectorInput),
  companionSelectorInput.candidates[0].handle,
  'R381 must also accept the complete low-cost action set for a non-Cleric opponent');

const capturedRuns = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  runner.runCounterfactualActionComparison = function captureR824HealComparison(args) {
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
        ? 'r824-heal-response-world-standard'
        : 'r824-heal-response-world-higher-attack',
      scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824-heal-response-world-' + String(index + 1),
      evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
    })),
    opponentPolicies: [healPolicy, triagePolicy, nominalBaseHealPolicy, tokenConservationPolicy, attackPolicy],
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
    maxCells: 10,
    maxTotalBranches: 50
  });
} finally {
  runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
}

assert.deepEqual(evaluation.evaluation.coverage, {
  expectedCellCount: 10,
  completedCellCount: 10,
  missingCellKeys: [],
  gridComplete: true
}, 'R824 native Heal cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
assert.equal(evaluation.evaluation.worldCells.length, 10);
assert.equal(capturedRuns.length, 10);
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
let r380DistinguishedEngineTargets = 0;
let r390DistinguishedEngineTargets = 0;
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

    const healEvent = events.find(event => event.type === 'native_action'
      && event.actorId === HEALER_ID && event.skill === 'Heal');
    const clericPowerSlash = events.find(event => event.type === 'attack_action'
      && event.actorId === HEALER_ID && event.skill === 'Power Slash');
    const clericSlash = events.find(event => event.type === 'attack_action'
      && event.actorId === HEALER_ID && event.skill === 'Slash');

    const isR380Triage = cell.opponentPolicyIdentity.id === triagePolicy.id;
    const isR390NominalBaseHeal = cell.opponentPolicyIdentity.id === nominalBaseHealPolicy.id;
    const isR381Conservation = cell.opponentPolicyIdentity.id === tokenConservationPolicy.id;
    if (cell.opponentPolicyIdentity.id === healPolicy.id || isR380Triage || isR390NominalBaseHeal) {
      assert.ok(healEvent,
        isR380Triage
          ? 'the R380 rotation must select a declared native support candidate'
          : 'the R376 Heal rotation must select a declared native support candidate');
      assert.ok(healEvent.targetStateBefore && healEvent.targetStateAfter,
        'native Heal trace must preserve the exact target state before and after');
      const clericBefore = healEvent.stateBeforeSnapshot.find(unit => String(unit.id) === HEALER_ID);
      const healRecipients = healEvent.stateBeforeSnapshot
        .filter(unit => unit.slotVacant !== true
          && String(unit.side) === String(clericBefore.side)
          && unit.alive === true && Number(unit.hp) > 0);
      const byAbsoluteHp = (left, right) => Number(left.hp) - Number(right.hp)
        || Number(left.position) - Number(right.position)
        || String(left.id).localeCompare(String(right.id));
      const byHpFraction = (left, right) =>
        Number(left.hp) / Number(left.maxHP) - Number(right.hp) / Number(right.maxHP)
        || Number(left.position) - Number(right.position)
        || String(left.id).localeCompare(String(right.id));
      const healRate = skillRules.getSkill('Heal').healRate;
      const nominalBaseHealAmount = unit => Math.min(
        Number(unit.maxHP) - Number(unit.hp),
        Math.round(Number(unit.maxHP) * healRate)
      );
      const byNominalBaseHeal = (left, right) => nominalBaseHealAmount(right) - nominalBaseHealAmount(left)
        || byHpFraction(left, right);
      const expectedHealRecipient = healRecipients
        .slice().sort(isR390NominalBaseHeal
          ? byNominalBaseHeal : isR380Triage ? byHpFraction : byAbsoluteHp)[0];
      assert.ok(expectedHealRecipient);
      assert.equal(healEvent.targetId, String(expectedHealRecipient.id),
        isR390NominalBaseHeal
          ? 'R390 must select the current legal Heal candidate with the greatest capped canonical HP restoration'
          : isR380Triage
            ? 'R380 must select the current same-side Heal candidate with the lowest observed HP fraction'
            : 'R376 must select the first current same-side Heal candidate from complete provider coverage');
      if (isR380Triage) {
        const firstLegalRecipient = healRecipients.slice().sort(byAbsoluteHp)[0];
        if (String(expectedHealRecipient.id) !== String(firstLegalRecipient.id)) {
          r380DistinguishedEngineTargets += 1;
        }
      }
      if (isR390NominalBaseHeal) {
        const lowestFractionRecipient = healRecipients.slice().sort(byHpFraction)[0];
        if (String(expectedHealRecipient.id) !== String(lowestFractionRecipient.id)) {
          r390DistinguishedEngineTargets += 1;
        }
      }
      assert.equal(healEvent.targetStateBefore.id, healEvent.targetId);
      assert.equal(healEvent.targetStateAfter.id, healEvent.targetId);
      assert.equal(healEvent.targetStateAfter.alive, true);
      const expectedHealAmount = Math.round(
        healEvent.targetStateBefore.maxHP * skillRules.getSkill('Heal').healRate
      );
      assert.equal(healEvent.targetStateAfter.hp - healEvent.targetStateBefore.hp, expectedHealAmount,
        'native Heal must apply the catalogued 5% max-HP rate with multiplier 1.0 and neutral recipient modifiers');
      assert.equal(healEvent.tokenTransition.cost, 5, 'native Heal must debit its canonical five-token cost');
      assert.equal(healEvent.tokenTransition.afterCost, healEvent.tokenTransition.before - 5);
      assert.ok(healEvent.nativeEvents.length > 0, 'R173 must retain the native Heal resolver events');

      const nextClericTurn = events.find((event, index) =>
        index > events.indexOf(healEvent) && event.actorId === HEALER_ID
          && ['attack_action', 'native_action'].includes(event.type));
      assert.ok(nextClericTurn, 'the R376 Heal policy must resume the Cleric on its next natural initiative slot');
      assert.equal(nextClericTurn.type, 'attack_action');
      assert.equal(nextClericTurn.skill, 'Power Slash',
        'R376 must advance from Heal to its next declared Power Slash slot');
      const powerSlashCost = skillRules.getSkill('Power Slash').cost;
      assert.equal(nextClericTurn.tokenTransition.cost, powerSlashCost);
      assert.equal(nextClericTurn.tokenTransition.afterCost,
        nextClericTurn.tokenTransition.before - powerSlashCost);
    } else if (isR381Conservation) {
      const clericAttackEvents = events.filter(event => event.actorId === HEALER_ID
        && event.type === 'attack_action');
      const clericHealEvents = events.filter(event => event.actorId === HEALER_ID
        && event.type === 'native_action' && event.skill === 'Heal');
      assert.ok(clericSlash, 'R381 must choose the Engine-issued zero-cost Slash candidate');
      assert.ok(clericAttackEvents.length >= 2,
        'R381 must make repeated choices on the Cleric\'s natural later turns');
      assert.ok(clericAttackEvents.every(event => event.skill === 'Slash'),
        'R381 must prefer zero-cost Slash over both native Heal and higher-cost Power Slash');
      assert.equal(clericHealEvents.length, 0,
        'R381 must not spend five tokens on native Heal while a zero-cost legal candidate exists');
      for (const event of clericAttackEvents) {
        const before = event.stateBeforeSnapshot.find(unit => String(unit.id) === HEALER_ID);
        const after = event.stateAfterSnapshot.find(unit => String(unit.id) === HEALER_ID);
        assert.ok(before && after, 'each R381 Slash response must retain the Cleric token snapshots');
        assert.equal(event.tokenTransition, null,
          'zero-cost Slash must retain the Engine explicit no-transition value');
        assert.equal(after.tokens, before.tokens,
          'R381 must preserve the native-response actor token ledger when using Slash');
      }
    } else {
      assert.equal(cell.opponentPolicyIdentity.id, attackPolicy.id);
      assert.ok(clericPowerSlash, 'the attack-only R376 control must choose its Power Slash slot');
      assert.equal(healEvent, undefined, 'the attack-only rotation must not invoke native Heal');
    }

    const terminal = events.filter(event => event.type === 'terminal').at(-1);
    assert.ok(terminal, 'the native Heal response rollout must reconcile a terminal Engine result');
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
assert.equal(receipts.length, 50);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 50);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 50);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.complete, true);

function makeHealTargetSelectionInput() {
  return {
    ply: 0,
    observation: {
      perspective: { actorRef: 'self:1' },
      units: [
        {
          ref: 'self:1',
          side: 'self',
          public: { alive: true, hp: 80, maxHP: 100 }
        },
        {
          ref: 'self:2',
          side: 'self',
          public: { alive: true, hp: 10, maxHP: 100 }
        },
        {
          ref: 'self:3',
          side: 'self',
          public: { alive: true, hp: 50, maxHP: 100 }
        }
      ]
    },
    candidates: [
      { handle: 'candidate:0', skill: 'Heal', kind: 'heal', target: 'self:2' },
      { handle: 'candidate:1', skill: 'Heal', kind: 'heal', target: 'self:3' }
    ]
  };
}

{
  const input = makeHealTargetSelectionInput();
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'self:2');
  const target = input.observation.units[targetIndex];
  let wrapperGetterCalls = 0;
  const accessorUnit = { ref: target.ref, side: target.side };
  Object.defineProperty(accessorUnit, 'public', {
    enumerable: true,
    get() {
      wrapperGetterCalls += 1;
      return target.public;
    }
  });
  input.observation.units[targetIndex] = accessorUnit;
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r824-heal-target-public-wrapper-accessor',
    version: 'r376-heal-target-observation-v1',
    defaultProfile: { rotationSlots: ['Heal'], supportTargetRule: 'lowest_hp_fraction' }
  });
  const stateBefore = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
    'an accessor-backed public wrapper must not qualify as a known Heal recipient'
  );
  assert.equal(wrapperGetterCalls, 0,
    'Heal triage must inspect the public wrapper descriptor instead of invoking its getter');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'an accessor-backed public wrapper must not advance or create policy state');
}

{
  const input = makeHealTargetSelectionInput();
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'self:2');
  const target = input.observation.units[targetIndex];
  let nestedGetterCalls = 0;
  const publicState = { alive: true };
  Object.defineProperty(publicState, 'hp', {
    enumerable: true,
    get() {
      nestedGetterCalls += 1;
      return 10;
    }
  });
  Object.defineProperty(publicState, 'maxHP', {
    enumerable: true,
    get() {
      nestedGetterCalls += 1;
      return 100;
    }
  });
  input.observation.units[targetIndex] = {
    ref: target.ref,
    side: target.side,
    public: publicState
  };
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r824-heal-target-nested-accessors',
    version: 'r376-heal-target-observation-v1',
    defaultProfile: { rotationSlots: ['Heal'], supportTargetRule: 'lowest_hp_fraction' }
  });
  const stateBefore = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
    'accessor-backed HP/maxHP must remain unknown instead of influencing Heal recipient ranking'
  );
  assert.equal(nestedGetterCalls, 0,
    'Heal triage must read nested HP/maxHP only through own data descriptors');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'nested accessor rejection must leave Heal policy state unchanged');
}

{
  const input = makeHealTargetSelectionInput();
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'self:2');
  const target = input.observation.units[targetIndex];
  let nestedGetterCalls = 0;
  const publicState = { alive: true };
  Object.defineProperty(publicState, 'hp', {
    enumerable: true,
    get() {
      nestedGetterCalls += 1;
      return 10;
    }
  });
  Object.defineProperty(publicState, 'maxHP', {
    enumerable: true,
    get() {
      nestedGetterCalls += 1;
      return 100;
    }
  });
  input.observation.units[targetIndex] = {
    ref: target.ref,
    side: target.side,
    public: publicState
  };
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r824-nominal-base-heal-target-nested-accessors',
    version: 'r390-nominal-base-heal-neutral-assumption-observation-v1',
    defaultProfile: { rotationSlots: ['Heal'], supportTargetRule: 'highest_nominal_base_heal' }
  });
  const stateBefore = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
    'R390 must reject accessor-backed HP/maxHP rather than allowing a getter to influence recovery ranking'
  );
  assert.equal(nestedGetterCalls, 0,
    'R390 nominal-base-heal triage must read HP/maxHP only through own data descriptors');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'R390 accessor rejection must not advance or create actor policy state');
}

// A later own-descriptor trap must not let a previously captured HP value
// survive as a mixed HP/maxHP pair. The shared recipient reader is used by
// both R380 and R390, so exercise both policies without invoking accessors.
for (const supportTargetRule of ['lowest_hp_fraction', 'highest_nominal_base_heal']) {
  const input = makeHealTargetSelectionInput();
  const backing = input.observation.units[1].public;
  const originalHp = Object.getOwnPropertyDescriptor(backing, 'hp');
  let mutated = false;
  let accessorReads = 0;
  input.observation.units[1].public = new Proxy(backing, {
    get(target, property, receiver) {
      accessorReads += 1;
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, property);
      if (property === 'maxHP' && !mutated) {
        Reflect.defineProperty(target, 'hp', { ...originalHp, value: 11 });
        mutated = true;
      }
      return descriptor;
    }
  });
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r390-heal-target-cross-field-drift-' + supportTargetRule,
    version: supportTargetRule === 'highest_nominal_base_heal'
      ? 'r390-nominal-base-heal-neutral-assumption-observation-v1' : 'r376-heal-target-observation-v1',
    defaultProfile: { rotationSlots: ['Heal'], supportTargetRule }
  });
  const stateBefore = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
    'recipient snapshot must reject HP changed by the later maxHP descriptor trap (' + supportTargetRule + ')'
  );
  assert.equal(mutated, true, 'the maxHP descriptor trap must exercise the cross-field drift');
  assert.equal(accessorReads, 0, 'recipient snapshot validation must not invoke property getters');
  assert.equal(backing.hp, 11, 'the fixture trap, not policy code, performs the backing mutation');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'cross-field descriptor drift must not advance or mutate support policy state');
}

// Confirm the entire roster only after all recipient rows have been captured:
// a later recipient's descriptor trap can mutate a field on an earlier row.
{
  const input = makeHealTargetSelectionInput();
  const earlierBacking = input.observation.units[1].public;
  const originalHp = Object.getOwnPropertyDescriptor(earlierBacking, 'hp');
  const laterBacking = input.observation.units[2].public;
  let mutated = false;
  let accessorReads = 0;
  input.observation.units[2].public = new Proxy(laterBacking, {
    get(target, property, receiver) {
      accessorReads += 1;
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, property);
      if (property === 'maxHP' && !mutated) {
        Reflect.defineProperty(earlierBacking, 'hp', { ...originalHp, value: 11 });
        mutated = true;
      }
      return descriptor;
    }
  });
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r390-heal-target-cross-recipient-drift',
    version: 'r390-nominal-base-heal-neutral-assumption-observation-v1',
    defaultProfile: { rotationSlots: ['Heal'], supportTargetRule: 'highest_nominal_base_heal' }
  });
  const stateBefore = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
    'the final roster read-set pass must reject a later recipient mutating an earlier recipient'
  );
  assert.equal(mutated, true, 'the later recipient trap must mutate the earlier captured row');
  assert.equal(accessorReads, 0, 'the full-roster read-set pass must not invoke getters');
  assert.equal(earlierBacking.hp, 11, 'the fixture trap must leave its deliberate source mutation visible');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'cross-recipient descriptor drift must not advance or mutate support policy state');
}

// An earlier recipient's descriptor trap during the reverse confirmation
// pass can mutate a later row that was already checked. The forward pass must
// observe that drift before R390 ranks any cached recovery value.
{
  const input = makeHealTargetSelectionInput();
  const earlierTarget = input.observation.units.find(unit => unit.ref === 'self:2');
  const laterTarget = input.observation.units.find(unit => unit.ref === 'self:3');
  const laterBacking = laterTarget.public;
  const originalLaterHp = Object.getOwnPropertyDescriptor(laterBacking, 'hp');
  let earlierHpDescriptorReads = 0;
  let mutatedLaterRecipient = false;
  let propertyGets = 0;
  earlierTarget.public = new Proxy(earlierTarget.public, {
    get(target, key, receiver) {
      if (key === 'alive' || key === 'hp' || key === 'maxHP') propertyGets += 1;
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'hp') {
        earlierHpDescriptorReads += 1;
        if (earlierHpDescriptorReads === 2) {
          Reflect.defineProperty(laterBacking, 'hp', {
            ...originalLaterHp,
            value: 95
          });
          mutatedLaterRecipient = true;
        }
      }
      return descriptor;
    }
  });
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r390-heal-target-reverse-confirmation-drift',
    version: 'r390-nominal-base-heal-neutral-assumption-snapshot-v1',
    defaultProfile: { rotationSlots: ['Heal'], supportTargetRule: 'highest_nominal_base_heal' }
  });
  const stateBefore = policy.snapshotState();
  assert.throws(() => policy.selectAction(input), error =>
    error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
    'the forward pass must reject a later row mutated by an earlier row during reverse confirmation');
  assert.equal(mutatedLaterRecipient, true,
    'the earlier row trap must mutate the later row after that row was checked in reverse order');
  assert.ok(earlierHpDescriptorReads >= 2,
    'the earlier row descriptor trap must run during the reverse confirmation pass');
  assert.equal(propertyGets, 0,
    'two-direction roster confirmation must not invoke alive/hp/maxHP property getters');
  assert.equal(laterBacking.hp, 95,
    'the deliberate descriptor callback mutation must remain observable in the source snapshot');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'reverse-pass cross-row drift must not advance or mutate support policy state');
}

// Exercise R391 through the actual R824 ensemble, not just the standalone
// actor-observable selector. One recipient is explicitly Poisoned, and a
// second recipient has enough max-HP headroom that it remains the unique
// applied-Heal winner even when its own omitted Miracle Thread cut is positive
// and every other recipient receives the no-cut alternative.
{
  const r391Scenarios = [
    makeScenario('r824-r391-applied-heal-standard', 0),
    makeScenario('r824-r391-applied-heal-higher-attack', 200)
  ];
  const poisonCompetingTargetId = 'r824-heal-enemy-paladin-2';
  const robustHealTargetId = 'r824-heal-enemy-paladin-3';
  for (const scenario of r391Scenarios) {
    const root = scenario.initialState.find(unit => String(unit.id) === ROOT_ID);
    const poisonTarget = scenario.initialState.find(unit => String(unit.id) === poisonCompetingTargetId);
    const robustTarget = scenario.initialState.find(unit => String(unit.id) === robustHealTargetId);
    assert.ok(root && poisonTarget && robustTarget);
    // The forced root action must leave every response recipient alive.
    // The Cleric receives its first response immediately after the root action;
    // strengthen the remaining synthetic allies so the match reaches terminal
    // state within the Engine's 32-ply horizon after that response is observed.
    root.attackCore = 1;
    for (const ally of scenario.initialState) {
      if (ally.side === 'ally' && String(ally.id) !== ROOT_ID) ally.attackCore = 300000;
    }
    api.effects.addPoison(poisonTarget, 1);
    robustTarget.maxHP = 300000;
    assert.equal(robustTarget.hp, scaledScenarioHp(30000),
      'the response fixture retains the shared 0.75 HP scale before the max-HP Heal override');
  }

  const r391RootProvided = legalActionsProvider(
    structuredClone(r391Scenarios[0].initialState),
    ROOT_ID,
    { scenarioId: r391Scenarios[0].scenarioId, phase: 'r824_r391_root_preflight', ply: 0 }
  );
  const r391RootCandidates = runner.validateActionSet(
    r391Scenarios[0].initialState, ROOT_ID, r391RootProvided
  );
  assert.equal(r391RootCandidates.length, 5);
  const r391DecisionPointIdentity = {
    schema: Ensemble.DECISION_POINT_SCHEMA,
    actorId: ROOT_ID,
    side: 'ally',
    decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
    rootStateSha256: runner.hashJson(r391Scenarios[0].initialState),
    candidateSetSha256: runner.hashJson(r391RootCandidates),
    candidateCount: r391RootCandidates.length
  };
  const r391Policy = GameAI.createR391AppliedHealValuePolicyDescriptor({
    id: 'r824-opponent-cleric-r391-applied-heal-value',
    seed: 39182,
    defaultProfile: { rotationSlots: ['Heal'] }
  });
  const r391CapturedRuns = [];
  const originalR391Comparison = runner.runCounterfactualActionComparison;
  let r391Evaluation;
  try {
    runner.runCounterfactualActionComparison = args => {
      const comparison = originalR391Comparison(args);
      r391CapturedRuns.push({
        scenarioId: args.scenarios[0].scenarioId,
        policyId: args.opponentPolicyId,
        comparison
      });
      return comparison;
    };
    r391Evaluation = Ensemble.runOpponentPolicyEnsemble({
      worlds: r391Scenarios.map((scenario, index) => ({
        worldId: index === 0
          ? 'r824-r391-applied-heal-world-standard'
          : 'r824-r391-applied-heal-world-higher-attack',
        scenario,
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r824-r391-applied-heal-world-' + String(index + 1),
        evidenceSha256: DIGEST(index === 0 ? 'e' : 'f')
      })),
      opponentPolicies: [r391Policy, healPolicy],
      legalActionsProvider,
      verifiedRootLegalActions: r391RootCandidates,
      verifiedRootCandidateSetSha256: r391DecisionPointIdentity.candidateSetSha256,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity: r391DecisionPointIdentity,
      worldInventory: { complete: false },
      continuationPolicy: 'material_baseline',
      horizonPlies: 32,
      maxCandidates: 5,
      maxCells: 4,
      maxTotalBranches: 20
    });
  } finally {
    runner.runCounterfactualActionComparison = originalR391Comparison;
  }

  assert.deepEqual(r391Evaluation.evaluation.coverage, {
    expectedCellCount: 4,
    completedCellCount: 4,
    missingCellKeys: [],
    gridComplete: true
  }, 'R391 R824 ensemble fixture must complete both worlds for both response policies; cell diagnostics: '
    + JSON.stringify(r391Evaluation.diagnostics.cells));
  assert.equal(r391Evaluation.evaluation.worldCells.length, 4);
  assert.equal(r391CapturedRuns.length, 4);
  for (const cell of r391Evaluation.evaluation.worldCells) {
    const scenario = cell.worldId.endsWith('standard')
      ? r391Scenarios[0] : r391Scenarios[1];
    const run = r391CapturedRuns.find(row =>
      row.scenarioId === scenario.scenarioId && row.policyId === cell.opponentPolicyIdentity.id);
    assert.ok(run, 'each R391 comparison cell must retain its exact underlying R173 run');
    assert.equal(run.comparison.metadata.syntheticOnly, true);
    assert.equal(run.comparison.decisions.length, 1);
    assert.equal(run.comparison.traces.length, 5);
    const responseDiagnosticCell = r391Evaluation.diagnostics.cells.find(row =>
      row.worldId === cell.worldId
        && row.opponentPolicyIdentity?.id === cell.opponentPolicyIdentity.id);
    assert.ok(responseDiagnosticCell,
      'the R824 diagnostics must expose the exact world/policy cell for the native Heal response');
    const responseRows = responseDiagnosticCell.opponentResponseActionTracesByCandidate;
    assert.equal(responseRows.length, run.comparison.traces.length,
      'the response-action diagnostic must retain all five root candidate traces');

    for (let candidateIndex = 0; candidateIndex < run.comparison.traces.length; candidateIndex += 1) {
      const trace = run.comparison.traces[candidateIndex];
      const responseTrace = responseRows[candidateIndex];
      assert.equal(responseTrace.candidateHandle, 'candidate:' + String(candidateIndex));
      assert.equal(responseTrace.sourceTrajectorySha256, runner.hashJson(trace.events),
        'the native response projection must bind the exact Engine trajectory');
      assert.equal(responseTrace.evidenceClass, 'simulator_assumption');
      assert.equal(responseTrace.traceEventIndexBasis,
        'zero_based_position_in_R173_trace_events_array');
      const healEvent = trace.events.find(event => event.type === 'native_action'
        && event.actorId === HEALER_ID && event.skill === 'Heal');
      assert.ok(healEvent,
        'the Engine trace must contain the existing R391 native Heal action');
      const projectedHeal = responseTrace.actions.find(action =>
        action.eventType === 'native_action'
          && action.actorId === HEALER_ID
          && action.skill === 'Heal');
      assert.ok(projectedHeal,
        'the advertised native_action projection must include the concrete Heal response');
      assert.equal(projectedHeal.traceEventIndex, trace.events.indexOf(healEvent));
      assert.equal(projectedHeal.actorId, healEvent.actorId);
      assert.equal(projectedHeal.actorSide, 'enemy');
      assert.equal(projectedHeal.skill, healEvent.skill);
      assert.equal(projectedHeal.targetId, healEvent.targetId);
      if (Array.isArray(healEvent.targetIds)) {
        assert.deepEqual(projectedHeal.targetIds,
          healEvent.targetIds.filter(targetId => typeof targetId === 'string'));
      }
    }

    for (const trace of run.comparison.traces) {
      const healEvent = trace.events.find(event => event.type === 'native_action'
        && event.actorId === HEALER_ID && event.skill === 'Heal');
      assert.ok(healEvent,
        'both the R391 applied-Heal and R376 first-legal policies must execute an Engine Heal response');
      assert.ok(healEvent.targetStateBefore && healEvent.targetStateAfter);
      if (cell.opponentPolicyIdentity.id === r391Policy.id) {
        assert.equal(healEvent.targetId, robustHealTargetId,
          'R391 must prefer the recipient with a robustly greater actually applied Heal despite Poison on the nominal competitor and unknown Miracle Thread cuts');
        assert.equal(healEvent.targetStateAfter.hp - healEvent.targetStateBefore.hp, 15000,
          'the selected robust recipient must receive the maintained Engine 5% Heal amount');
      } else {
        assert.equal(cell.opponentPolicyIdentity.id, healPolicy.id);
        assert.equal(healEvent.targetId, 'r824-heal-enemy-paladin-4',
          'R376 first-legal control must preserve the legacy first-candidate choice rather than inherit R391 target scoring');
      }
    }
  }
}

assert.ok(r380DistinguishedEngineTargets > 0,
  'at least one Engine branch must distinguish R380 lowest-HP-fraction triage from R376 first-legal target ordering');
assert.ok(r390DistinguishedEngineTargets > 0,
  'at least one Engine branch must distinguish R390 capped nominal base-heal estimate from R380 lowest-fraction triage');
console.log(
  'R824 native Heal response integration passed: five verified root candidates across 2 worlds × R376 first-legal Heal, R380 lowest-fraction triage, R390 nominal-base-heal-value triage, R381 token-conserving and R376 attack-only response policies; canonical costs, Engine target choice, actual Heal transitions and 50 continuation receipts validated; synthetic-only.'
);
