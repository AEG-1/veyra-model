'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
// The counterfactual runner and its Engine load the source Effects module via __require.
// Use that exact module instance for fixture combatants: its private ownership WeakSet
// cannot recognize objects branded by the separately bundled dist runtime.
const effects = global.__require('src/core/effects.js');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');
const StrategicPolicy = global.__require('src/strategy/strategic_policy.js');

const DIGEST = value => String(value).repeat(64);
const ROOT_ID = 'r824-revive-root-paladin';
const REVIVER_ID = 'r824-revive-opponent-cleric';
const LOWER_VALUE_FALLEN_ID = 'r824-revive-fallen-ally-a';
const FALLEN_ID = 'r824-revive-fallen-ally-z';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R824 native Revive response fixture; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';

function makeCombatant({
  id,
  side,
  className,
  position,
  hp,
  maxHP = hp,
  attackCore,
  attackEquipment = 0,
  resource = 0,
  resourceMax = 100,
  defenseCore = 5
}) {
  const unit = effects.makeCombatant({
    id,
    side,
    class: className,
    position,
    hp,
    maxHP,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: className === 'Cleric' ? 'Grace' : 'Oath',
    resource,
    resourceMax,
    armorPenBuff: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    attackCore,
    attackEquipment,
    petAttackContribution: 0,
    defenseCore,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  unit.reviveShieldAmount = 0;
  unit.reviveShieldTurns = 0;
  return unit;
}

function makeScenario(scenarioId, resourceLeaderPosition) {
  const initialState = [];
  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    const allyId = position === 1
      ? ROOT_ID : 'r824-revive-ally-paladin-' + position;
    const enemyId = position === 1
      ? REVIVER_ID : position === 4
        ? LOWER_VALUE_FALLEN_ID : position === 5
          ? FALLEN_ID : 'r824-revive-enemy-paladin-' + position;
    const ally = makeCombatant({
      id: allyId,
      side: 'ally',
      className: 'Paladin',
      position,
      hp: 100000,
      attackCore: position === 1 ? 50000 : 30000
    });
    const enemy = makeCombatant({
      id: enemyId,
      side: 'enemy',
      className: position === 1 ? 'Cleric' : 'Paladin',
      position,
      // Keep the Reviver alive through the restored actor's still-unpassed
      // slot and the wrap's next root response. With position 4 also defeated,
      // the captured path has up to 25k root damage + three 15k ally responses
      // + 25k wrap damage (95k).
      hp: position >= 4 ? 0 : position === 1 ? 140000 : 30000,
      maxHP: position === 5 ? 1000000 : position === 4 ? 250000
        : position === 1 ? 140000 : 100000,
      attackCore: position === 1 ? 1000 : 1500,
      attackEquipment: 0,
      resource: position === 4 ? (resourceLeaderPosition === 4 ? 75 : 25)
        : position === 5 ? (resourceLeaderPosition === 5 ? 75 : 25) : 0,
      resourceMax: 100
    });
    if (position >= 4) {
      enemy.alive = false;
      enemy.hp = 0;
      enemy.shield = 0;
      enemy.reviveShieldAmount = 0;
      enemy.reviveShieldTurns = 0;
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
    randomSeed: 82470 + resourceLeaderPosition,
    initialActorId: ROOT_ID,
    initiativeOrder,
    initialStateCluster: 'r824-opponent-native-revive-response',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-revive-response-standard', 4),
  makeScenario('r824-revive-response-alternate-resource-world', 5)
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
assert.ok(declaredNativeSkills('Cleric').includes('Revive'));
assert.equal(skillRules.getSkill('Revive').kind, 'revive');
assert.equal(skillRules.getSkill('Revive').cost, 10);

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
    reasonCode: 'r824_revive_fixture_inventory_exclusion',
    reason: 'This synthetic actor fixture exposes only its declared attack slots.',
    evidence: FIXTURE_EVIDENCE
  };
}

function makeExcludedNativeAction(skillName) {
  return {
    skillName,
    status: 'excluded',
    reasonCode: 'r824_revive_fixture_native_action_exclusion',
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
  if (!actor) throw new Error('R824 native Revive fixture received an unknown actor');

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
    .map(unit => makeExcludedUnit(unit, actor));

  const activeSkills = actor.class === 'Cleric'
    ? ['Power Slash', 'Slash']
    : ['Slash'];
  const declaredSkillNames = declaredSkills(actor.class);
  const activeSkillSet = new Set(activeSkills);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkillSet.has(skillName))
    .map(makeExcludedSkill);

  const declaredNativeActionNames = declaredNativeSkills(actor.class);
  const reviveTargetIds = declaredNativeActionNames.includes('Revive')
    ? roster
      .filter(unit => unit.slotVacant !== true
        && String(unit.side) === String(actor.side)
        && unit.alive === false
        && unit.hp === 0
        && Number(unit.shield) === 0
        && Number(unit.reviveShieldAmount) === 0
        && Number(unit.reviveShieldTurns) === 0)
      .map(unit => String(unit.id))
      .sort()
    : [];
  const nativeActionNames = actor.class === 'Cleric' && reviveTargetIds.length > 0
    ? ['Revive'] : [];
  const nativeActionSet = new Set(nativeActionNames);
  const excludedNativeActions = declaredNativeActionNames
    .filter(skillName => !nativeActionSet.has(skillName))
    .map(makeExcludedNativeAction);

  const actions = [];
  for (const skillName of activeSkills) {
    const skill = skillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-revive-response:' + context.scenarioId + ':'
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

  for (const targetId of (nativeActionNames.includes('Revive') ? reviveTargetIds : [])) {
    const skill = skillRules.getSkill('Revive');
    const action = {
      actionId: 'r824-revive-response:' + context.scenarioId + ':'
        + currentActorId + ':Revive:' + targetId,
      actorId: String(currentActorId),
      skill: 'Revive',
      kind: 'revive',
      targetId,
      targetIds: [],
      turnBonus: 1,
      resourceTransition: null,
      expiryClock: 'recipient_owner_turn',
      hpRate: 0.10,
      shieldRate: 0.10,
      durationFullTurns: 1,
      tokenTransition: makeTokenTransition(actor, skill),
      tokenTransitionEvidence: FIXTURE_EVIDENCE
    };
    actions.push(action);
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
      nativeActionTargetCoverage: [],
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
  'r824-revive-enemy-paladin-2',
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_revive_paladin_native_inventory_preflight', ply: 0 }
);
assert.ok(paladinSupportProbe.coverage.declaredNativeActionNames.every(name => name !== 'Revive'),
  'the synthetic Paladin responder inventory must not declare Cleric-only Revive');
assert.ok(paladinSupportProbe.actions.every(action => action.skill !== 'Revive'),
  'a defeated same-side ally must not cause a non-Cleric actor to receive an undeclared Revive action');

const reviveProbe = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  REVIVER_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_revive_target_preflight', ply: 0 }
);
const reviveProbeCandidates = reviveProbe.actions.filter(action => action.skill === 'Revive');
assert.deepEqual(
  reviveProbeCandidates.map(action => String(action.targetId)),
  [LOWER_VALUE_FALLEN_ID, FALLEN_ID],
  'the Engine provider must expose both fallen same-side recipients in stable structural identity order'
);

const rootProvided = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  ROOT_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'r824_revive_root_preflight', ply: 0 }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
assert.equal(rootProvided.actions.length, 3);
assert.ok(rootProvided.actions.every(action => action.skill === 'Slash'));
assert.deepEqual(
  rootProvided.actions.map(action => String(action.targetId)).sort(),
  [
    REVIVER_ID,
    'r824-revive-enemy-paladin-2',
    'r824-revive-enemy-paladin-3'
  ].sort()
);
const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState,
  ROOT_ID,
  rootProvided
);
assert.equal(rootCandidates.length, 3);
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
  id: 'r824-synthetic-native-revive-legal-actions',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-synthetic-native-revive-legal-actions',
    rootSkill: 'Slash',
    clericSkills: ['Power Slash', 'Slash'],
    supportSkill: 'Revive',
    reviveCost: 10,
    reviveHpRate: 0.10,
    reviveShieldRate: 0.10,
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-synthetic-native-revive-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};

const revivePolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-opponent-cleric-revive-highest-max-hp',
  version: 'r376-native-revive-response-v2',
  seed: 82471,
  defaultProfile: {
    rotationSlots: ['Revive', 'Power Slash'],
    targetType: 'st_low',
    reviveTargetRule: 'highest_max_hp'
  }
});
const resourceFractionRevivePolicy = Ensemble.createR394ReviveResourceFractionPolicyDescriptor({
  id: 'r824-opponent-cleric-revive-highest-resource-fraction',
  seed: 82473,
  defaultProfile: {
    rotationSlots: ['Revive', 'Power Slash'],
    targetType: 'st_low'
  }
});
const attackPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-opponent-cleric-attack-response',
  version: 'r376-native-revive-response-v1',
  seed: 82472,
  defaultProfile: {
    rotationSlots: ['Power Slash'],
    targetType: 'st_low'
  }
});
assert.notEqual(revivePolicy.configSha256, attackPolicy.configSha256,
  'the max-HP Revive and attack response policies must have distinct immutable identities');
assert.notEqual(revivePolicy.configSha256, resourceFractionRevivePolicy.configSha256,
  'the R394 resource-fraction Revive policy must have a distinct immutable identity');
assert.equal(resourceFractionRevivePolicy.version,
  Ensemble.R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION);
assert.equal(GameAI.createR394ReviveResourceFractionPolicyDescriptor().id,
  'veyra-r394-revive-resource-fraction-policy',
  'the default R394 descriptor identity must name the resource-fraction rule');
assert.ok(
  scenarios[0].initialState.find(unit => unit.id === LOWER_VALUE_FALLEN_ID).resource
    / scenarios[0].initialState.find(unit => unit.id === LOWER_VALUE_FALLEN_ID).resourceMax
    > scenarios[0].initialState.find(unit => unit.id === FALLEN_ID).resource
      / scenarios[0].initialState.find(unit => unit.id === FALLEN_ID).resourceMax,
  'the lower-maxHP fallen candidate must have a strictly greater public resource fraction');


// Direct selector regression: R394 prefers the recipient with the higher
// current resource fraction. This is a readiness hypothesis, not a forecast
// of class-specific action value after Revive.
function makeR394ReviveSelectorInput() {
  return {
    ply: 1,
    observation: {
      perspective: { actorRef: 'self:1' },
      units: [
        {
          ref: 'self:1',
          side: 'self',
          public: {
            alive: true, hp: 100, maxHP: 100, class: 'Cleric', role: 'Cleric'
          }
        },
        {
          ref: 'self:2',
          side: 'self',
          public: {
            alive: false, hp: 0, maxHP: 250000,
            resource: 75, resourceMax: 100
          }
        },
        {
          ref: 'self:3',
          side: 'self',
          public: {
            alive: false, hp: 0, maxHP: 1000000,
            resource: 25, resourceMax: 100
          }
        }
      ]
    },
    candidates: [
      { handle: 'candidate:0', skill: 'Revive', kind: 'revive', target: 'self:2' },
      { handle: 'candidate:1', skill: 'Revive', kind: 'revive', target: 'self:3' }
    ]
  };
}
{
  const input = makeR394ReviveSelectorInput();
  const resourcePolicyInstance = resourceFractionRevivePolicy.createPolicy();
  const maxHpPolicyInstance = revivePolicy.createPolicy();
  assert.equal(resourcePolicyInstance.selectAction(input), 'candidate:0',
    'R394 chooses the lower-maxHP target with the higher own-data resource fraction');
  assert.equal(maxHpPolicyInstance.selectAction(makeR394ReviveSelectorInput()), 'candidate:1',
    'the existing highest_max_hp baseline continues to choose the larger restoration target');
  const tiedResourceInput = makeR394ReviveSelectorInput();
  tiedResourceInput.observation.units.find(unit => unit.ref === 'self:3').public.resource = 75;
  assert.equal(resourceFractionRevivePolicy.createPolicy().selectAction(tiedResourceInput), 'candidate:1',
    'equal resource fractions use maxHP as the deterministic tie-break');
  const maxHpOnlyInput = makeR394ReviveSelectorInput();
  for (const unit of maxHpOnlyInput.observation.units.filter(row => row.ref !== 'self:1')) {
    delete unit.public.resource;
    delete unit.public.resourceMax;
  }
  assert.equal(revivePolicy.createPolicy().selectAction(maxHpOnlyInput), 'candidate:1',
    'the existing max-HP alternative does not require the new R394 resource read set');
}
for (const [label, mutate] of [
  ['accessor-backed public resource', resourceState => {
    let getterCalls = 0;
    Object.defineProperty(resourceState, 'resource', {
      enumerable: true,
      configurable: true,
      get() { getterCalls += 1; return 75; }
    });
    return () => assert.equal(getterCalls, 0,
      'R394 must not invoke an accessor-backed resource field');
  }],
  ['missing public resource', resourceState => {
    delete resourceState.resource;
    return () => {};
  }],
  ['accessor-backed public resource maximum', resourceState => {
    let getterCalls = 0;
    Object.defineProperty(resourceState, 'resourceMax', {
      enumerable: true,
      configurable: true,
      get() { getterCalls += 1; return 100; }
    });
    return () => assert.equal(getterCalls, 0,
      'R394 must not invoke an accessor-backed resource maximum');
  }],
  ['missing public resource maximum', resourceState => {
    delete resourceState.resourceMax;
    return () => {};
  }],
  ['inherited public resource', resourceState => {
    delete resourceState.resource;
    Object.setPrototypeOf(resourceState, { resource: 75 });
    return () => {};
  }],
  ['inherited public resource maximum', resourceState => {
    delete resourceState.resourceMax;
    Object.setPrototypeOf(resourceState, { resourceMax: 100 });
    return () => {};
  }],
  ['negative public resource', resourceState => {
    resourceState.resource = -1;
    return () => {};
  }],
  ['nonfinite public resource', resourceState => {
    resourceState.resource = Infinity;
    return () => {};
  }],
  ['negative public resource maximum', resourceState => {
    resourceState.resourceMax = -1;
    return () => {};
  }],
  ['nonfinite public resource maximum', resourceState => {
    resourceState.resourceMax = Infinity;
    return () => {};
  }],
  ['zero public resource maximum', resourceState => {
    resourceState.resourceMax = 0;
    return () => {};
  }],
  ['resource exceeding public maximum', resourceState => {
    resourceState.resource = 101;
    return () => {};
  }]
]) {
  const input = makeR394ReviveSelectorInput();
  const targetPublic = input.observation.units.find(unit => unit.ref === 'self:2').public;
  const verify = mutate(targetPublic);
  const policy = resourceFractionRevivePolicy.createPolicy();
  const before = policy.snapshotState();
  assert.throws(() => policy.selectAction(input), error =>
    error?.code === 'R394_REVIVE_RESOURCE_OBSERVATION_INVALID'
      && (error.field == null || error.field === 'resource' || error.field === 'resourceMax'),
    label + ' must fail closed rather than selecting from incomplete public resource evidence');
  verify();
  assert.deepEqual(policy.snapshotState(), before,
    'rejected R394 resource evidence must not advance the Revive actor rotation');
}

// A later public descriptor callback cannot rewrite the captured
// resource fraction and silently change the R394 ranking input.
{
  const input = makeR394ReviveSelectorInput();
  const publicState = input.observation.units.find(unit => unit.ref === 'self:2').public;
  const originalResource = Object.getOwnPropertyDescriptor(publicState, 'resource');
  let descriptorReads = 0;
  const proxy = new Proxy(publicState, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'resource') {
        descriptorReads += 1;
        if (descriptorReads === 2) {
          Reflect.defineProperty(target, 'resource', {
            ...originalResource,
            value: 1
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  input.observation.units.find(unit => unit.ref === 'self:2').public = proxy;
  const policy = resourceFractionRevivePolicy.createPolicy();
  assert.throws(() => policy.selectAction(input), error =>
    error?.code === 'R376_REVIVE_TARGET_OBSERVATION_INVALID',
    'the Revive target read-set must reject resource drift during descriptor confirmation');
  assert.equal(descriptorReads >= 2, true);
  assert.equal(publicState.resource, 1,
    'the caller-published conflicting resource value remains visible after rejection');
  assert.equal(originalResource.value, 75,
    'the fixture began with the intended own-data resource value');
}

// The maximum participates in the same descriptor-confirmed snapshot; a
// callback may not change it after the initial own-data observation.
{
  const input = makeR394ReviveSelectorInput();
  const publicState = input.observation.units.find(unit => unit.ref === 'self:2').public;
  const originalResourceMax = Object.getOwnPropertyDescriptor(publicState, 'resourceMax');
  let descriptorReads = 0;
  const proxy = new Proxy(publicState, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'resourceMax') {
        descriptorReads += 1;
        if (descriptorReads === 2) {
          Reflect.defineProperty(target, 'resourceMax', {
            ...originalResourceMax,
            value: 1
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  input.observation.units.find(unit => unit.ref === 'self:2').public = proxy;
  const policy = resourceFractionRevivePolicy.createPolicy();
  assert.throws(() => policy.selectAction(input), error =>
    error?.code === 'R376_REVIVE_TARGET_OBSERVATION_INVALID',
    'the Revive target read-set must reject resourceMax drift during descriptor confirmation');
  assert.equal(descriptorReads >= 2, true);
  assert.equal(publicState.resourceMax, 1,
    'the caller-published conflicting resource maximum remains visible after rejection');
  assert.equal(originalResourceMax.value, 100,
    'the fixture began with the intended own-data resource maximum');
}

// A recipient Proxy cannot replace the reflection primitive used to
// validate an own-data resource descriptor. The underlying resource is an
// accessor; the poisoned global would forge it as a data field if any later
// read-set stage trusted the mutable global.
{
  const input = makeR394ReviveSelectorInput();
  const publicState = input.observation.units.find(unit => unit.ref === 'self:2').public;
  let getterCalls = 0;
  Object.defineProperty(publicState, 'resource', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return 75; }
  });

  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  let proxy;
  let poisoningTrapTriggered = false;
  let thrown = null;
  proxy = new Proxy(publicState, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'resource' && !poisoningTrapTriggered) {
        poisoningTrapTriggered = true;
        Object.getOwnPropertyDescriptor = function poisonedGetOwnPropertyDescriptor(value, field) {
          if (value === proxy && field === 'resource') {
            return {
              value: 75,
              writable: true,
              enumerable: true,
              configurable: true
            };
          }
          return originalGetOwnPropertyDescriptor(value, field);
        };
      }
      return originalGetOwnPropertyDescriptor(target, key);
    }
  });
  input.observation.units.find(unit => unit.ref === 'self:2').public = proxy;

  const policy = resourceFractionRevivePolicy.createPolicy();
  const before = policy.snapshotState();
  try {
    policy.selectAction(input);
  } catch (error) {
    thrown = error;
  } finally {
    // Restore the global before asserting or inspecting any state.
    Object.getOwnPropertyDescriptor = originalGetOwnPropertyDescriptor;
  }

  assert.equal(poisoningTrapTriggered, true,
    'R394 must exercise the caller Proxy descriptor callback');
  assert.equal(thrown?.code, 'R376_REVIVE_TARGET_OBSERVATION_INVALID',
    'a Proxy that poisons global reflection must fail closed before a resource fraction is accepted');
  assert.equal(getterCalls, 0,
    'captured own-data reflection must never invoke the underlying resource accessor');
  assert.deepEqual(policy.snapshotState(), before,
    'rejected reflection poisoning must not advance the Revive actor rotation');
  assert.equal(Object.getOwnPropertyDescriptor, originalGetOwnPropertyDescriptor,
    'the poisoned global reflection intrinsic must be restored after the test');
}

const capturedRuns = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  runner.runCounterfactualActionComparison = function captureR824ReviveComparison(args) {
    let comparison;
    try {
      comparison = originalRunCounterfactualActionComparison(args);
    } catch (error) {
      // The ensemble records a typed omission for a failed cell. Preserve the
      // originating call stack in CI output so lifecycle/ownership regressions
      // can be traced to the exact preview or committed Engine consumer.
      process.stderr.write('[R824 Revive counterfactual stack]\\n'
        + String(error && error.stack || error) + '\\n');
      throw error;
    }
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
        ? 'r824-revive-response-world-standard'
        : 'r824-revive-response-world-alternate-resource',
      scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824-revive-response-world-' + String(index + 1),
      evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
    })),
    opponentPolicies: [revivePolicy, resourceFractionRevivePolicy, attackPolicy],
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 4,
    maxCells: 6,
    maxTotalBranches: 24
  });
} finally {
  runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
}

assert.deepEqual(evaluation.evaluation.coverage, {
  expectedCellCount: 6,
  completedCellCount: 6,
  missingCellKeys: [],
  gridComplete: true
}, 'R824 native Revive cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
assert.equal(evaluation.evaluation.worldCells.length, 6);
assert.equal(capturedRuns.length, 6);
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === 3
    && cell.candidateOutcomes.every((row, index) =>
      row.complete === true
        && row.terminal === true
        && row.candidateHandle === 'candidate:' + String(index)
    )
), 'all world-policy cells must complete the same three verified controlled-actor candidates');

const runsByCell = new Map(capturedRuns.map(run =>
  [run.scenarioId + '|' + run.policyId, run]
));
for (const cell of evaluation.evaluation.worldCells) {
  const scenario = cell.worldId.endsWith('standard') ? scenarios[0] : scenarios[1];
  const run = runsByCell.get(
    scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
  );
  assert.ok(run, 'every R824 world-policy cell must retain its exact underlying R173 comparison');
  const comparison = run.comparison;
  assert.equal(comparison.metadata.syntheticOnly, true);
  assert.equal(comparison.traces.length, 3);
  assert.equal(comparison.decisions.length, 1);
  assert.deepEqual(
    comparison.decisions[0].rootLegalActions.map(action => runner.counterfactualActionExecutionKey(action)),
    rootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
    'the same full controlled-actor root candidate set must be preserved in every world-policy cell'
  );

  for (const trace of comparison.traces) {
    const events = trace.events;
    const rootEvent = events.find(event =>
      event.type === 'attack_action'
        && event.actorId === ROOT_ID
        && event.skill === 'Slash');
    assert.ok(rootEvent, 'the fixed controlled-actor root candidate must execute through R173');
    assert.ok(rootCandidates.some(action => String(action.targetId) === rootEvent.targetId),
      'each forced root branch must use one member of the verified candidate set');

    const reviveEvent = events.find(event =>
      event.type === 'native_action'
        && event.actorId === REVIVER_ID
        && event.skill === 'Revive');
    const clericAttack = events.find(event =>
      event.type === 'attack_action'
        && event.actorId === REVIVER_ID
        && event.skill === 'Power Slash');

    if (cell.opponentPolicyIdentity.id === revivePolicy.id
        || cell.opponentPolicyIdentity.id === resourceFractionRevivePolicy.id) {
      const usesR394 = cell.opponentPolicyIdentity.id === resourceFractionRevivePolicy.id;
      const lowerResourceFraction = scenario.initialState.find(unit => unit.id === LOWER_VALUE_FALLEN_ID).resource
        / scenario.initialState.find(unit => unit.id === LOWER_VALUE_FALLEN_ID).resourceMax;
      const higherResourceFraction = scenario.initialState.find(unit => unit.id === FALLEN_ID).resource
        / scenario.initialState.find(unit => unit.id === FALLEN_ID).resourceMax;
      const resourceLeaderId = lowerResourceFraction > higherResourceFraction
        ? LOWER_VALUE_FALLEN_ID : FALLEN_ID;
      const expectedReviveTargetId = usesR394 ? resourceLeaderId : FALLEN_ID;
      const otherFallenTargetId = expectedReviveTargetId === LOWER_VALUE_FALLEN_ID
        ? FALLEN_ID : LOWER_VALUE_FALLEN_ID;
      assert.ok(reviveEvent,
        'both explicit Revive policy alternatives must select a declared native support candidate when a dead same-side target exists');
      assert.equal(reviveEvent.targetId, expectedReviveTargetId,
        usesR394
          ? 'R394 must choose the fallen target with the higher current resource fraction'
          : 'highest_max_hp must choose the one-million-maxHP fallen ally over the earlier 250k-maxHP legal candidate');
      assert.equal(reviveEvent.reviveTransition.targetId, expectedReviveTargetId);
      const otherRecipientBefore = reviveEvent.stateBeforeSnapshot.find(unit =>
        String(unit.id) === otherFallenTargetId);
      const otherRecipientAfter = reviveEvent.stateAfterSnapshot.find(unit =>
        String(unit.id) === otherFallenTargetId);
      assert.equal(otherRecipientBefore.alive, false);
      assert.equal(otherRecipientBefore.hp, 0);
      assert.equal(otherRecipientAfter.alive, false);
      assert.equal(otherRecipientAfter.hp, 0,
        'the non-selected fallen candidate must remain untouched by the Revive action');
      assert.equal(reviveEvent.reviveTransition.expiryClock, 'recipient_owner_turn');
      assert.ok(reviveEvent.reviveTransition.hpAfter > 0);
      assert.equal(reviveEvent.reviveTransition.hpAfter, Math.round(reviveEvent.reviveTransition.maxHP * 0.10));
      assert.equal(reviveEvent.reviveTransition.reviveShieldAmount,
        Math.round(reviveEvent.reviveTransition.maxHP * 0.10));
      const revivedBefore = reviveEvent.stateBeforeSnapshot.find(unit =>
        String(unit.id) === expectedReviveTargetId);
      const revivedAfter = reviveEvent.stateAfterSnapshot.find(unit =>
        String(unit.id) === expectedReviveTargetId);
      assert.equal(revivedAfter.alive, true);
      assert.equal(revivedAfter.resource, revivedBefore.resource,
        'Revive preserves the recipient current resource for its next natural initiative slot');
      assert.equal(revivedAfter.resourceMax, revivedBefore.resourceMax,
        'Revive preserves the recipient resource maximum through the native transition');
      assert.equal(revivedAfter.hp, reviveEvent.reviveTransition.hpAfter);
      assert.equal(revivedAfter.reviveShieldAmount, reviveEvent.reviveTransition.reviveShieldAmount);
      assert.equal(revivedAfter.reviveShieldTurns, 1);
      assert.ok(reviveEvent.tokenTransition);
      assert.equal(reviveEvent.tokenTransition.cost, 10);
      assert.equal(reviveEvent.tokenTransition.afterCost,
        reviveEvent.tokenTransition.before - 10);

      const nextReviverTurn = events.find((event, index) =>
        index > events.indexOf(reviveEvent)
          && event.actorId === REVIVER_ID
          && ['attack_action', 'native_action'].includes(event.type));
      const nextReviverTurnTrace = {
        events: events.map((event, index) => ({
          index,
          type: event.type ?? null,
          actorId: event.actorId ?? null,
          skill: event.skill ?? null,
          targetId: event.targetId ?? null,
          livingBySide: Array.isArray(event.stateAfterSnapshot)
            ? Object.fromEntries([...new Set(event.stateAfterSnapshot.map(unit => String(unit.side)))].sort()
              .map(side => [side, event.stateAfterSnapshot
                .filter(unit => String(unit.side) === side && unit.alive === true && Number(unit.hp) > 0)
                .map(unit => ({ id: String(unit.id), hp: unit.hp }))]))
            : null
        })),
        terminal: trace.terminal ?? trace.terminalState ?? null,
        finalAliveBySide: comparison.finalState
          ? Object.fromEntries([...new Set(comparison.finalState.map(unit => String(unit.side)))].sort()
            .map(side => [side, comparison.finalState
              .filter(unit => String(unit.side) === side && unit.alive === true && Number(unit.hp) > 0)
              .map(unit => ({ id: String(unit.id), hp: unit.hp }))]))
          : null
      };
      assert.ok(nextReviverTurn,
        'the enemy-side Reviver must receive its next natural turn after the frozen cycle wraps; trace='
          + JSON.stringify(nextReviverTurnTrace));
      assert.equal(nextReviverTurn.type, 'attack_action');
      assert.equal(nextReviverTurn.skill, 'Power Slash',
        'R376 must advance from the Revive support slot to its next declared attack slot');
      const responseCost = skillRules.getSkill('Power Slash').cost;
      assert.ok(responseCost > 0);
      assert.equal(nextReviverTurn.tokenTransition.cost, responseCost,
        'the native/attack continuation provider must retain the catalogued positive-cost token ledger');
      assert.equal(nextReviverTurn.tokenTransition.afterCost,
        nextReviverTurn.tokenTransition.before - responseCost);

      const revivedActorTurnStart = events.find((event, index) =>
        index > events.indexOf(reviveEvent)
          && event.type === 'owner_turn_start'
          && event.actorId === expectedReviveTargetId);
      assert.ok(revivedActorTurnStart,
        'the restored actor must reach its next unpassed owner-turn slot in the frozen initiative order');
      const revivedActorAction = events.find((event, index) =>
        index > events.indexOf(revivedActorTurnStart)
          && event.type === 'attack_action'
          && event.actorId === expectedReviveTargetId);
      assert.ok(revivedActorAction,
        'the restored actor must execute an attack at its next unpassed natural initiative slot: '
          + JSON.stringify(events.map((event, index) => ({
            index,
            type: event.type,
            actorId: event.actorId ?? null,
            skill: event.skill ?? null,
            targetId: event.targetId ?? null,
            fallenHpAfter: event.stateAfterSnapshot?.find(unit => String(unit.id) === FALLEN_ID)?.hp ?? null,
            fallenAliveAfter: event.stateAfterSnapshot?.find(unit => String(unit.id) === FALLEN_ID)?.alive ?? null
          })).filter(row => row.actorId === REVIVER_ID || row.actorId === FALLEN_ID || row.type === 'terminal')));
      assert.ok(events.indexOf(reviveEvent) < events.indexOf(revivedActorTurnStart)
        && events.indexOf(revivedActorTurnStart) < events.indexOf(revivedActorAction)
        && events.indexOf(revivedActorAction) < events.indexOf(nextReviverTurn),
      'the revived actor must take its remaining natural initiative slot before the frozen cycle wraps to the Reviver again');
    } else {
      assert.equal(cell.opponentPolicyIdentity.id, attackPolicy.id);
      assert.ok(clericAttack,
        'the comparison R376 policy must select its declared Power Slash attack slot');
      assert.equal(clericAttack.targetId, ROOT_ID);
      assert.equal(reviveEvent, undefined,
        'the attack-only rotation must not invoke Revive when its declared slot is Power Slash');
      const fallenAfterResponse = clericAttack.stateAfterSnapshot.find(unit =>
        String(unit.id) === FALLEN_ID);
      assert.equal(fallenAfterResponse.alive, false);
      assert.equal(fallenAfterResponse.hp, 0);
    }

      const terminal = events.filter(event => event.type === 'terminal').at(-1);
      assert.ok(terminal, 'the native Revive response rollout must reconcile a terminal Engine result');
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
assert.equal(receipts.length, 18);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 18);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 18);
assert.equal(evaluation.evaluation.continuationReceiptCoverage.complete, true);

// R376 applies its Taunt target preference only when the complete Engine
// tuple is own, enumerable, correctly typed and internally consistent.
function makeR376TauntTargetInput(targetOnePublic) {
  return {
    ply: 1,
    observation: {
      perspective: { actorRef: 'self:1' },
      units: [
        {
          ref: 'self:1',
          side: 'self',
          public: { alive: true, hp: 100, maxHP: 100, role: 'Warrior', class: 'Warrior' }
        },
        { ref: 'opponent:1', side: 'opponent', public: targetOnePublic },
        {
          ref: 'opponent:2',
          side: 'opponent',
          public: { alive: true, hp: 20, maxHP: 100, role: 'Warrior', class: 'Warrior' }
        }
      ]
    },
    candidates: [
      { handle: 'r376-taunt:candidate-0', skill: 'Slash', kind: 'atk', target: 'opponent:1' },
      { handle: 'r376-taunt:candidate-1', skill: 'Slash', kind: 'atk', target: 'opponent:2' }
    ]
  };
}
function selectR376TauntTarget(targetOnePublic) {
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r376-taunt-own-data-contract',
    version: 'r376-taunt-own-data-contract-v1',
    seed: 37682,
    defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
  });
  return policy.selectAction(makeR376TauntTargetInput(targetOnePublic));
}
{
  const active = selectR376TauntTarget({
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior',
    tauntTurnsRemaining: 2,
    tauntSkipNextOwnerEnd: false,
    tauntSource: 'Taunt'
  });
  assert.equal(active, 'r376-taunt:candidate-0',
    'a complete own-data active Taunt tuple keeps the current preference');

  const inactive = selectR376TauntTarget({
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior',
    tauntTurnsRemaining: 0,
    tauntSkipNextOwnerEnd: false,
    tauntSource: null
  });
  assert.equal(inactive, 'r376-taunt:candidate-1',
    'the complete inactive Taunt tuple does not narrow the legal target set');

  for (const [label, value] of [
    ['numeric string', '2'],
    ['boolean', true],
    ['fractional', 2.5],
    ['negative', -1],
    ['null', null]
  ]) {
    assert.equal(selectR376TauntTarget({
      alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior',
      tauntTurnsRemaining: value,
      tauntSkipNextOwnerEnd: false,
      tauntSource: 'Taunt'
    }), 'r376-taunt:candidate-1',
    label + ' Taunt data must remain unknown instead of activating the preference');
  }

  let getterCalls = 0;
  const accessorPublic = {
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior',
    tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt'
  };
  Object.defineProperty(accessorPublic, 'tauntTurnsRemaining', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      return 2;
    }
  });
  assert.equal(selectR376TauntTarget(accessorPublic), 'r376-taunt:candidate-1',
    'an accessor-backed Taunt counter must remain unknown');
  assert.equal(getterCalls, 0,
    'the R376 selector must inspect the Taunt counter without invoking a getter');

  const throwingDescriptorPublic = new Proxy({
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior',
    tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt'
  }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'tauntTurnsRemaining') {
        throw new Error('synthetic Taunt descriptor reflection failure');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.equal(selectR376TauntTarget(throwingDescriptorPublic), 'r376-taunt:candidate-1',
    'a throwing Taunt descriptor trap must fail closed to the existing legal target policy');

  const inheritedPublic = Object.create({
    tauntTurnsRemaining: 2,
    tauntSkipNextOwnerEnd: false,
    tauntSource: 'Taunt'
  });
  Object.assign(inheritedPublic, {
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior'
  });
  assert.equal(selectR376TauntTarget(inheritedPublic), 'r376-taunt:candidate-1',
    'an inherited Taunt counter must remain unknown');

  const hiddenPublic = {
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior'
  };
  Object.defineProperties(hiddenPublic, {
    tauntTurnsRemaining: { value: 2, enumerable: false, configurable: true },
    tauntSkipNextOwnerEnd: { value: false, enumerable: true },
    tauntSource: { value: 'Taunt', enumerable: true }
  });
  assert.equal(selectR376TauntTarget(hiddenPublic), 'r376-taunt:candidate-1',
    'a non-enumerable Taunt counter must remain unknown');
}

// The target's public wrapper and every consumed nested field must come
// from one descriptor snapshot. A Proxy get trap advertises a divergent
// second public record; the maintained selector must never read it.
{
  const input = makeR376TauntTargetInput({
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior',
    stunTurns: 0, tauntTurnsRemaining: 2,
    tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt'
  });
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'opponent:1');
  const originalUnit = input.observation.units[targetIndex];
  const divergentPublic = {
    alive: false, hp: 0, maxHP: 100, role: 'Mage', class: 'Mage',
    stunTurns: 0, tauntTurnsRemaining: 0,
    tauntSkipNextOwnerEnd: false, tauntSource: null
  };
  const descriptorReads = Object.create(null);
  let wrapperGetCalls = 0;
  let nestedGetCalls = 0;
  let wrapperDescriptorCalls = 0;
  const detachedPublicSource = new Proxy({
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior',
    stunTurns: 0, tauntTurnsRemaining: 2,
    tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt'
  }, {
    get(target, key, receiver) {
      nestedGetCalls += 1;
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      descriptorReads[key] = (descriptorReads[key] || 0) + 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  input.observation.units[targetIndex] = new Proxy(originalUnit, {
    get(target, key, receiver) {
      if (key === 'public') {
        wrapperGetCalls += 1;
        return divergentPublic;
      }
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'public') {
        wrapperDescriptorCalls += 1;
        return {
          configurable: true,
          enumerable: true,
          writable: true,
          value: detachedPublicSource
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r376-taunt-single-public-snapshot',
    version: 'r376-taunt-single-public-snapshot-v1',
    seed: 37683,
    defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
  });
  assert.equal(policy.selectAction(input), 'r376-taunt:candidate-0',
    'HP/alive/role and active Taunt must derive from the single detached public record');
  assert.equal(wrapperGetCalls, 0,
    'the R376 target selector must never read unit.public through its get trap');
  assert.equal(wrapperDescriptorCalls, 1,
    'each opponent unit public wrapper must be captured exactly once');
  assert.equal(nestedGetCalls, 0,
    'nested public fields must be read only through own property descriptors');
  for (const field of [
    'alive', 'hp', 'maxHP', 'role', 'class', 'stunTurns',
    'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'
  ]) {
    assert.equal(descriptorReads[field], 1,
      'each consumed public field descriptor must be captured exactly once: ' + field);
  }
}

// Nested accessor and throwing descriptor fields remain unavailable. The
// getters/traps cannot be used to supply valid HP or target preference state.
{
  let accessorCalls = 0;
  const accessorPublic = {
    alive: true, maxHP: 100, role: 'Warrior', class: 'Warrior',
    tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt'
  };
  Object.defineProperty(accessorPublic, 'hp', {
    enumerable: true,
    configurable: true,
    get() {
      accessorCalls += 1;
      return 80;
    }
  });
  Object.defineProperty(accessorPublic, 'tauntTurnsRemaining', {
    enumerable: true,
    configurable: true,
    get() {
      accessorCalls += 1;
      return 2;
    }
  });
  assert.equal(selectR376TauntTarget(accessorPublic), 'r376-taunt:candidate-1',
    'accessor-backed HP and Taunt must remain unavailable to candidate ranking');
  assert.equal(accessorCalls, 0,
    'the R376 target snapshot must never invoke nested accessors');

  const throwingPublic = new Proxy({
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior',
    tauntTurnsRemaining: 2,
    tauntSkipNextOwnerEnd: false,
    tauntSource: 'Taunt'
  }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'tauntTurnsRemaining') {
        throw new Error('synthetic target public descriptor failure');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.equal(selectR376TauntTarget(throwingPublic), 'r376-taunt:candidate-1',
    'a throwing nested status descriptor must remain unknown without discarding the target');
}

// An accessor-backed public wrapper is not invoked and cannot create a
// synthetic candidate from caller code.
{
  const input = makeR376TauntTargetInput({
    alive: true, hp: 80, maxHP: 100, role: 'Warrior', class: 'Warrior',
    tauntTurnsRemaining: 2,
    tauntSkipNextOwnerEnd: false,
    tauntSource: 'Taunt'
  });
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'opponent:1');
  const target = input.observation.units[targetIndex];
  let wrapperGetterCalls = 0;
  const accessorUnit = { ref: target.ref, side: target.side };
  Object.defineProperty(accessorUnit, 'public', {
    enumerable: true,
    configurable: true,
    get() {
      wrapperGetterCalls += 1;
      return target.public;
    }
  });
  input.observation.units[targetIndex] = accessorUnit;
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r376-taunt-public-wrapper-accessor',
    version: 'r376-taunt-public-wrapper-accessor-v1',
    seed: 37684,
    defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
  });
  assert.equal(policy.selectAction(input), 'r376-taunt:candidate-1',
    'an accessor-backed public wrapper must not become a candidate');
  assert.equal(wrapperGetterCalls, 0,
    'the R376 target selector must not invoke a public wrapper getter');
}

const reviveTargetChoiceInput = {
  ply: 0,
  observation: {
    perspective: { actorRef: 'self:1' },
    units: [
      {
        ref: 'self:1',
        side: 'self',
        public: { alive: true, hp: 100, maxHP: 100, class: 'Cleric' }
      },
      {
        ref: 'self:4',
        side: 'self',
        public: { alive: false, hp: 0, maxHP: 250000, class: 'Paladin' }
      },
      {
        ref: 'self:5',
        side: 'self',
        public: { alive: false, hp: 0, maxHP: 1000000, class: 'Paladin' }
      }
    ]
  },
  candidates: [
    { handle: 'candidate:0', skill: 'Revive', kind: 'revive', target: 'self:4' },
    { handle: 'candidate:1', skill: 'Revive', kind: 'revive', target: 'self:5' }
  ]
};
const firstLegalRevivePolicy = GameAI.createGameAiBehaviorPolicy({
  id: 'r824-revive-target-first-legal-control',
  version: 'r376-revive-target-choice-test-v1',
  defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'first_legal' }
});
const highestMaxHpRevivePolicy = GameAI.createGameAiBehaviorPolicy({
  id: 'r824-revive-target-highest-max-hp',
  version: 'r376-revive-target-choice-test-v1',
  defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'highest_max_hp' }
});
assert.notEqual(
  highestMaxHpRevivePolicy.configSha256,
  firstLegalRevivePolicy.configSha256,
  'the explicit Revive recipient alternative must have its own immutable policy identity'
);
assert.equal(firstLegalRevivePolicy.selectAction(structuredClone(reviveTargetChoiceInput)), 'candidate:0',
  'first_legal must preserve the ordered baseline recipient');
assert.equal(highestMaxHpRevivePolicy.selectAction(structuredClone(reviveTargetChoiceInput)), 'candidate:1',
  'highest_max_hp must choose the legal fallen ally that receives the greatest catalogued revived HP and shield');

const reversedReviveInput = structuredClone(reviveTargetChoiceInput);
reversedReviveInput.candidates.reverse();
reversedReviveInput.candidates.forEach((candidate, index) => {
  candidate.handle = 'candidate:' + String(index);
});
assert.equal(highestMaxHpRevivePolicy.selectAction(reversedReviveInput), 'candidate:0',
  'highest_max_hp must remain bound to the same target when provider enumeration order is reversed');

const tiedReviveInput = structuredClone(reversedReviveInput);
tiedReviveInput.observation.units.find(unit => unit.ref === 'self:4').public.maxHP = 1000000;
assert.equal(highestMaxHpRevivePolicy.selectAction(tiedReviveInput), 'candidate:1',
  'equal maxHP recipients must use the stable lower-slot tie break, not provider order');

const reviveStateBeforeIncompleteObservation = highestMaxHpRevivePolicy.snapshotState();
const incompleteReviveInput = structuredClone(reviveTargetChoiceInput);
incompleteReviveInput.observation.units.find(unit => unit.ref === 'self:5').public.maxHP = null;
assert.throws(
  () => highestMaxHpRevivePolicy.selectAction(incompleteReviveInput),
  error => error?.code === 'R376_REVIVE_TARGET_OBSERVATION_INVALID',
  'a max-value Revive policy must not coerce or guess a missing public maxHP'
);
assert.deepEqual(
  highestMaxHpRevivePolicy.snapshotState(),
  reviveStateBeforeIncompleteObservation,
  'an incomplete Revive observation must not advance the actor rotation or policy state'
);
assert.throws(
  () => GameAI.createGameAiBehaviorPolicy({
    id: 'r824-revive-target-invalid-rule',
    version: 'r376-revive-target-choice-test-v1',
    defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'highest_attack' }
  }),
  error => error?.code === 'R376_REVIVE_TARGET_RULE_INVALID',
  'unsupported Revive target rules must be rejected during immutable policy construction'
);

const actorScopedRevivePolicy = GameAI.createGameAiBehaviorPolicy({
  id: 'r824-revive-target-actor-scoped-description',
  version: 'r376-revive-target-choice-test-v1',
  profiles: {
    'self:1': { rotationSlots: ['Revive'], reviveTargetRule: 'highest_max_hp' }
  },
  defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'first_legal' }
});
assert.equal(actorScopedRevivePolicy.describe().defaultReviveTargetRule, 'first_legal');
assert.deepEqual(actorScopedRevivePolicy.describe().actorReviveTargetRules, {
  'self:1': 'highest_max_hp'
}, 'the policy description must expose actor-specific Revive overrides rather than misreport the default');

{
  const input = structuredClone(reviveTargetChoiceInput);
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'self:5');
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
    id: 'r824-revive-target-public-wrapper-accessor',
    version: 'r376-revive-target-observation-v1',
    defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'highest_max_hp' }
  });
  const stateBefore = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_REVIVE_TARGET_OBSERVATION_INVALID',
    'an accessor-backed public wrapper must not qualify as a known Revive recipient'
  );
  assert.equal(wrapperGetterCalls, 0,
    'Revive triage must inspect the public wrapper descriptor instead of invoking its getter');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'an accessor-backed public wrapper must not advance or create policy state');
}

{
  const input = structuredClone(reviveTargetChoiceInput);
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'self:5');
  const target = input.observation.units[targetIndex];
  const detachedUnit = { ref: target.ref, side: target.side };
  Object.defineProperty(detachedUnit, 'public', {
    value: target.public,
    enumerable: false
  });
  input.observation.units[targetIndex] = detachedUnit;
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r824-revive-target-nonenumerable-public-wrapper',
    version: 'r376-revive-target-observation-v1',
    defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'highest_max_hp' }
  });
  assert.equal(policy.selectAction(input), 'candidate:1',
    'a non-enumerable own-data public wrapper may establish ordinary HP/alive fields, matching R376 attack-target semantics');
}

{
  const input = structuredClone(reviveTargetChoiceInput);
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'self:5');
  const target = input.observation.units[targetIndex];
  let nestedGetterCalls = 0;
  const publicState = { alive: false };
  Object.defineProperty(publicState, 'hp', {
    enumerable: true,
    get() {
      nestedGetterCalls += 1;
      return 0;
    }
  });
  Object.defineProperty(publicState, 'maxHP', {
    enumerable: true,
    get() {
      nestedGetterCalls += 1;
      return 1000000;
    }
  });
  input.observation.units[targetIndex] = {
    ref: target.ref,
    side: target.side,
    public: publicState
  };
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r824-revive-target-nested-accessors',
    version: 'r376-revive-target-observation-v1',
    defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'highest_max_hp' }
  });
  const stateBefore = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_REVIVE_TARGET_OBSERVATION_INVALID',
    'accessor-backed HP/maxHP must remain unknown instead of influencing Revive recipient ranking'
  );
  assert.equal(nestedGetterCalls, 0,
    'Revive triage must read nested HP/maxHP only through own data descriptors');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'nested accessor rejection must leave Revive policy state unchanged');
}

{
  const input = structuredClone(reviveTargetChoiceInput);
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'self:5');
  const target = input.observation.units[targetIndex];
  let descriptorTrapCalls = 0;
  const publicState = new Proxy({
    alive: false,
    hp: 0,
    maxHP: 1000000
  }, {
    getOwnPropertyDescriptor(source, key) {
      if (key === 'maxHP') {
        descriptorTrapCalls += 1;
        throw new Error('synthetic Revive maxHP descriptor failure');
      }
      return Reflect.getOwnPropertyDescriptor(source, key);
    }
  });
  input.observation.units[targetIndex] = {
    ref: target.ref,
    side: target.side,
    public: publicState
  };
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r824-revive-target-throwing-descriptor',
    version: 'r376-revive-target-observation-v1',
    defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'highest_max_hp' }
  });
  const stateBefore = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_REVIVE_TARGET_OBSERVATION_INVALID',
    'a throwing maxHP descriptor must remain unknown behind the typed Revive observation boundary'
  );
  assert.equal(descriptorTrapCalls, 2,
    'Revive triage captures maxHP once, then rechecks it in the final roster read-set pass');
  assert.deepEqual(policy.snapshotState(), stateBefore,
    'a throwing Revive recipient descriptor must not advance policy state');
}

{
  const input = structuredClone(reviveTargetChoiceInput);
  const targetIndex = input.observation.units.findIndex(unit => unit.ref === 'self:5');
  const target = input.observation.units[targetIndex];
  const inheritedPublicState = Object.create({ maxHP: 1000000 });
  inheritedPublicState.alive = false;
  inheritedPublicState.hp = 0;
  input.observation.units[targetIndex] = {
    ref: target.ref,
    side: target.side,
    public: inheritedPublicState
  };
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r824-revive-target-inherited-max-hp',
    version: 'r376-revive-target-observation-v1',
    defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'highest_max_hp' }
  });
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_REVIVE_TARGET_OBSERVATION_INVALID',
    'an inherited maxHP value must remain unknown and cannot rank a Revive recipient'
  );
}

{
  const input = structuredClone(reviveTargetChoiceInput);
  input.observation.units.find(unit => unit.ref === 'self:5').public.maxHP = '1000000';
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r824-revive-target-coercible-max-hp',
    version: 'r376-revive-target-observation-v1',
    defaultProfile: { rotationSlots: ['Revive'], reviveTargetRule: 'highest_max_hp' }
  });
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R376_REVIVE_TARGET_OBSERVATION_INVALID',
    'a numeric string must not be coerced into observed Revive recipient maxHP'
  );
}

// The strategic decision consumer normalizes the roster before its
// deterministic attack preview. An exact Effects-issued combatant with an
// active Revive tuple must retain its private ownership capability through
// that first snapshot boundary; a Proxy wrapper around the same object must
// not inherit the capability.
{
  function makeStrategicPolicyRoster({ wrapTarget = false } = {}) {
    const actor = makeCombatant({
      id: 'r824-strategic-policy-revive-actor',
      side: 'ally',
      className: 'Paladin',
      position: 1,
      hp: 50000,
      maxHP: 50000,
      attackCore: 12000,
      defenseCore: 1000
    });
    const target = makeCombatant({
      id: 'r824-strategic-policy-revive-target',
      side: 'enemy',
      className: 'Paladin',
      position: 1,
      hp: 50000,
      maxHP: 50000,
      attackCore: 1000,
      defenseCore: 1000
    });
    target.shield = 250;
    target.reviveShieldAmount = 250;
    target.reviveShieldTurns = 1;
    const presentedTarget = wrapTarget ? new Proxy(target, {}) : target;
    return [actor, presentedTarget];
  }

  const ownedRoster = makeStrategicPolicyRoster();
  const strategicDecision = StrategicPolicy.chooseStrategicMove({
    state: { combatants: ownedRoster },
    actorId: ownedRoster[0].id,
    legalActions: [{
      actorId: ownedRoster[0].id,
      targetId: ownedRoster[1].id,
      skill: 'Slash'
    }],
    luckSamples: 0,
    randomSeed: 8241501
  });
  assert.equal(strategicDecision.selectionStatus, 'ranked',
    'StrategicPolicy must preserve exact Effects identity through roster normalization and deterministic attack preview');
  assert.equal(strategicDecision.rankedActions.length, 1);
  assert.equal(strategicDecision.rankedActions[0].rankingEligible, true);
  assert.equal(ownedRoster[1].reviveShieldTurns, 1,
    'forecasting must not consume the caller-owned Revive clock');

  const wrappedRoster = makeStrategicPolicyRoster({ wrapTarget: true });
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: { combatants: wrappedRoster },
    actorId: wrappedRoster[0].id,
    legalActions: [{
      actorId: wrappedRoster[0].id,
      targetId: wrappedRoster[1].id,
      skill: 'Slash'
    }],
    luckSamples: 0,
    randomSeed: 8241502
  }), error => error?.code === 'STRATEGY_REVIVE_SHIELD_DAMAGE_STATE_INVALID'
    && error.reason === 'active_state_untrusted',
  'a Proxy wrapper must not acquire Effects ownership during StrategicPolicy materialization');
}

console.log(
  'R824 native Revive response integration passed: the Engine executes highest-maxHP Revive against two legal fallen recipients; direct selector coverage proves first-legal baseline, order-invariant choice, stable tie-breaking, malformed-knownness rejection and transactional state rollback; all Engine cells retain complete candidate-specific receipts; synthetic-only.'
);
