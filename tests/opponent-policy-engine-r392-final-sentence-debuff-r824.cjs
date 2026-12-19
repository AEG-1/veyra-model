'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const SkillRules = global.__require('src/core/skill_rules.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');
const R392 = global.__require('training/opponents/r392_final_sentence_debuff_target_value_policy.js');

const R392_VERSION = 'r392-final-sentence-debuff-target-value-v1';
const R392_BASE_VERSION = 'r376-r392-final-sentence-control-v1';
const DIGEST = value => String(value).repeat(64);
const POLICY_SEED = 38701;

function makeSelectorInput({
  actorClass = 'Inquisitor',
  targetRows,
  ply = 3
}) {
  const units = [{
    ref: 'self:1',
    side: 'self',
    public: {
      class: actorClass,
      alive: true,
      hp: 5000,
      maxHP: 5000
    }
  }];
  const candidates = [];
  for (let index = 0; index < targetRows.length; index += 1) {
    const row = targetRows[index];
    const targetPublic = {
      alive: true,
      hp: row.hp,
      maxHP: row.maxHP === undefined ? row.hp : row.maxHP
    };
    if (Object.prototype.hasOwnProperty.call(row, 'debuffCount')) {
      targetPublic.debuffCount = row.debuffCount;
    }
    if (row.inheritedDebuffCount === true) {
      delete targetPublic.debuffCount;
      Object.setPrototypeOf(targetPublic, { debuffCount: row.inheritedValue });
    }
    if (row.debuffCountAccessor === true) {
      delete targetPublic.debuffCount;
      Object.defineProperty(targetPublic, 'debuffCount', {
        enumerable: true,
        configurable: true,
        get() {
          row.getterCalls = (row.getterCalls || 0) + 1;
          return row.accessorValue;
        }
      });
    }
    if (row.debuffCountNonEnumerable === true) {
      delete targetPublic.debuffCount;
      Object.defineProperty(targetPublic, 'debuffCount', {
        value: row.nonEnumerableValue,
        enumerable: false,
        configurable: true
      });
    }
    units.push({
      ref: 'opponent:' + String(index + 1),
      side: 'opponent',
      public: targetPublic
    });
    candidates.push({
      handle: 'candidate:' + String(index),
      skill: 'Final Sentence',
      kind: 'atk',
      target: 'opponent:' + String(index + 1)
    });
  }
  return {
    observation: {
      perspective: { actorRef: 'self:1' },
      units
    },
    candidates,
    ply
  };
}

function makeR376Control(actorClass = 'Inquisitor', id = 'r392-final-sentence-policy') {
  return GameAI.createGameAiBehaviorPolicy({
    id,
    version: R392_BASE_VERSION,
    seed: POLICY_SEED,
    defaultProfile: {
      rotationSlots: ['Final Sentence'],
      targetType: 'st_low'
    }
  });
}

function makeR392Policy() {
  const descriptor = R392.createR392FinalSentenceDebuffTargetValuePolicyDescriptor({
    id: 'r392-final-sentence-policy',
    seed: POLICY_SEED,
    defaultProfile: {
      rotationSlots: ['Final Sentence'],
      targetType: 'st_low'
    }
  });
  assert.equal(descriptor.version, R392_VERSION);
  assert.match(descriptor.configSha256, /^[a-f0-9]{64}$/);
  return descriptor;
}

assert.equal(SkillRules.getSkill('Final Sentence').riders.perDebuffMultiplier, 0.2);
assert.equal(SkillRules.getSkill('Final Sentence').riders.maxDebuffStacks, 3);

// The R376 control is low-HP target selection. With debuff counts 1 versus 3,
// the high-count recipient is uniquely best when the only possible active
// Condemn mark is absent or belongs to either one recipient.
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 1 },
      { hp: 10000, debuffCount: 3 }
    ]
  });
  assert.equal(makeR376Control().selectAction(input), 'candidate:0');
  const policy = makeR392Policy().createPolicy();
  assert.equal(policy.selectAction(input), 'candidate:1');
  assert.equal(policy.describe().probabilitiesAssigned, false);
  assert.equal(policy.describe().liveSubmissionAuthorized, false);
  assert.equal(policy.describe().finalSentenceDebuffUnknownHandling,
    'missing_or_malformed_own_data_debuffCount_preserves_upstream_R376_choice;inherited_accessor_non_enumerable_Proxy_or_uncloneable_selector_input_throws_R392_SELECTOR_INPUT_INVALID_before_R376',
    'the public policy description must distinguish baseline fallback from unsafe-ingress rejection');
  assert.match(policy.describe().finalSentenceOwnCondemnHandling,
    /one_Condemn_mark_on_one_candidate_recipient_without_probabilities/);
}

// If the 3-debuff recipient is Condemn-marked and the 2-debuff recipient is
// not, their capped rider scores tie. R392 must preserve the R376 selection.
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 2 },
      { hp: 10000, debuffCount: 3 }
    ]
  });
  const baseline = makeR376Control().selectAction(input);
  assert.equal(baseline, 'candidate:0');
  assert.equal(makeR392Policy().createPolicy().selectAction(input), baseline,
    'a Condemn alternative that creates a tie must withhold a policy override');
}

// Match Engine.resolveAttack's cap-before-Condemn order. With counts 2 and
// 4, a mark on the four-debuff target reduces its capped rider count to 2,
// tying the other target. Because one admissible state is tied, the policy
// must not claim a robust unique winner or override R376.
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 2 },
      { hp: 10000, debuffCount: 4 }
    ]
  });
  const baseline = makeR376Control().selectAction(input);
  assert.equal(baseline, 'candidate:0');
  assert.equal(makeR392Policy().createPolicy().selectAction(input), baseline,
    'a possible own Condemn mark on a target above maxDebuffStacks must subtract after the Engine cap and preserve a tie');
}

// R392's unknown Condemn enumeration is bounded by the five opposing PvP
// roster slots. A wider synthetic candidate set is outside the supported
// target domain and must preserve the upstream R376 decision.
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 0 },
      { hp: 10000, debuffCount: 3 },
      { hp: 11000, debuffCount: 2 },
      { hp: 12000, debuffCount: 1 },
      { hp: 13000, debuffCount: 0 },
      { hp: 14000, debuffCount: 3 }
    ]
  });
  const baseline = makeR376Control().selectAction(input);
  const policy = makeR392Policy().createPolicy();
  assert.equal(policy.describe().finalSentenceMaximumUnknownCondemnRecipients, 5);
  assert.equal(policy.selectAction(input), baseline,
    'more than five structural opponent recipients must fail closed to the upstream R376 choice');
}

// Candidate variants for one structural recipient remain correlated with the
// same single Inquisitor-owned Condemn mark alternative.
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 1 },
      { hp: 10000, debuffCount: 3 }
    ]
  });
  const duplicate = {
    ...input.candidates[1],
    handle: 'candidate:2',
    variant: 'second-handle-same-recipient'
  };
  input.candidates.push(duplicate);
  assert.equal(makeR392Policy().createPolicy().selectAction(input), 'candidate:1',
    'duplicate candidate handles for one recipient must not create independent Condemn states');
}

for (const [label, malformed] of [
  ['missing count', { hp: 10000 }],
  ['negative count', { hp: 10000, debuffCount: -1 }],
  ['fractional count', { hp: 10000, debuffCount: 1.5 }],
  ['NaN count', { hp: 10000, debuffCount: Number.NaN }],
  ['infinite count', { hp: 10000, debuffCount: Number.POSITIVE_INFINITY }],
  ['string count', { hp: 10000, debuffCount: '3' }],
  ['null count', { hp: 10000, debuffCount: null }]
]) {
  const input = makeSelectorInput({
    targetRows: [{ hp: 50, debuffCount: 1 }, malformed]
  });
  const baseline = makeR376Control().selectAction(input);
  assert.equal(makeR392Policy().createPolicy().selectAction(input), baseline,
    label + ' own-data value must preserve the upstream choice');
}

for (const [label, malformed] of [
  ['inherited count', { hp: 10000, inheritedDebuffCount: true, inheritedValue: 3 }],
  ['accessor count', { hp: 10000, debuffCountAccessor: true, accessorValue: 3 }],
  ['non-enumerable count', { hp: 10000, debuffCountNonEnumerable: true, nonEnumerableValue: 3 }]
]) {
  const input = makeSelectorInput({
    targetRows: [{ hp: 50, debuffCount: 1 }, malformed]
  });
  const policy = makeR392Policy().createPolicy();
  const before = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R392_SELECTOR_INPUT_INVALID',
    label + ' must fail at the selector own-data ingress boundary'
  );
  assert.deepEqual(policy.snapshotState(), before,
    label + ' must not advance the R376 selector state');
  if (malformed.getterCalls !== undefined) {
    assert.equal(malformed.getterCalls, 0,
      'an accessor-backed debuff count must not be read');
  }
}

// A caller-owned target Proxy must be rejected before the base R376 selector
// receives selector input. The Proxy trap may mutate its backing count and poison
// the global descriptor reader, but R392 uses its captured ingress intrinsics and
// never falls back to the raw caller-owned graph.
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 1 },
      { hp: 10000, debuffCount: 3 }
    ]
  });
  const targetPublic = {
    alive: true,
    hp: 10000,
    maxHP: 10000,
    debuffCount: 3
  };
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalDefineProperty = Object.defineProperty;
  const originalReaderDescriptor = originalGetOwnPropertyDescriptor(
    Object, 'getOwnPropertyDescriptor'
  );
  let backingCountMutated = false;
  let descriptorReaderPoisoned = false;
  let poisonedReaderCalls = 0;
  let proxyPublic;
  proxyPublic = new Proxy(targetPublic, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = originalGetOwnPropertyDescriptor(target, key);
      if (key === 'debuffCount' && !backingCountMutated) {
        backingCountMutated = true;
        target.debuffCount = 0;
        originalDefineProperty(Object, 'getOwnPropertyDescriptor', {
          ...originalReaderDescriptor,
          value(current, propertyKey) {
            if (current === proxyPublic && propertyKey === 'debuffCount') {
              poisonedReaderCalls += 1;
              return descriptor;
            }
            return originalGetOwnPropertyDescriptor(current, propertyKey);
          }
        });
        descriptorReaderPoisoned = true;
      }
      if (key === 'debuffCount' && backingCountMutated) {
        return originalGetOwnPropertyDescriptor(target, key);
      }
      return descriptor;
    }
  });
  input.observation.units[2].public = proxyPublic;

  const policy = makeR392Policy().createPolicy();
  const before = policy.snapshotState();
  let thrown = null;
  try {
    policy.selectAction(input);
  } catch (error) {
    thrown = error;
  } finally {
    originalDefineProperty(Object, 'getOwnPropertyDescriptor', originalReaderDescriptor);
  }
  assert.equal(backingCountMutated, true,
    'the target Proxy descriptor trap must execute during descriptor-only ingress');
  assert.equal(descriptorReaderPoisoned, true,
    'the target Proxy must poison the global descriptor reader during ingress');
  assert.equal(thrown?.code, 'R392_SELECTOR_INPUT_INVALID',
    'a Proxy-backed selector graph must be rejected before R376 selection');
  assert.deepEqual(policy.snapshotState(), before,
    'rejecting a Proxy selector graph must not advance the R376 policy state');
  assert.equal(poisonedReaderCalls, 0,
    'R392 ingress must never dispatch through the poisoned global descriptor reader');
  assert.equal(targetPublic.debuffCount, 0);
  assert.equal(Object.getOwnPropertyDescriptor, originalReaderDescriptor.value,
    'the test must restore the exact original descriptor reader function');
}

// A Proxy nested late in candidates can mutate a recipient whose descriptor has
// already been snapshotted. The captured structuredClone probe rejects the whole
// graph rather than trusting the earlier read-set order.
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 1 },
      { hp: 10000, debuffCount: 3 }
    ]
  });
  const recipientPublic = input.observation.units[2].public;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  let lateMutation = false;
  const candidate = input.candidates[1];
  input.candidates[1] = new Proxy(candidate, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = originalGetOwnPropertyDescriptor(target, key);
      if (key === 'handle' && !lateMutation) {
        lateMutation = true;
        target.debuffCount = 0;
        recipientPublic.debuffCount = 0;
      }
      return descriptor;
    }
  });
  const policy = makeR392Policy().createPolicy();
  const before = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(input),
    error => error?.code === 'R392_SELECTOR_INPUT_INVALID',
    'a late nested candidate Proxy must fail closed instead of validating an earlier recipient snapshot'
  );
  assert.equal(lateMutation, true,
    'the late candidate descriptor trap must execute after recipient descriptors were visited');
  assert.equal(recipientPublic.debuffCount, 0);
  assert.deepEqual(policy.snapshotState(), before,
    'a late Proxy callback must not advance R376 policy state');
}

// R392 also rejects root Proxy get traps without ever dispatching through [[Get]].
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 1 },
      { hp: 10000, debuffCount: 3 }
    ]
  });
  let getCalls = 0;
  const proxyInput = new Proxy(input, {
    get(_target, _key) {
      getCalls += 1;
      throw new Error('raw R392 selector [[Get]] must not run');
    }
  });
  const policy = makeR392Policy().createPolicy();
  const before = policy.snapshotState();
  assert.throws(
    () => policy.selectAction(proxyInput),
    error => error?.code === 'R392_SELECTOR_INPUT_INVALID'
  );
  assert.equal(getCalls, 0,
    'R392 must reject the root Proxy without invoking its [[Get]] trap');
  assert.deepEqual(policy.snapshotState(), before,
    'root Proxy rejection must leave R376 policy state unchanged');
}

// Present zero remains a known count, but unknown Condemn still has to be
// considered. The 2-debuff recipient remains uniquely best against zero.
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 0 },
      { hp: 10000, debuffCount: 2 }
    ]
  });
  assert.equal(makeR392Policy().createPolicy().selectAction(input), 'candidate:1');
}

// The skill is an Inquisitor kit action. R392 must not apply to another class.
{
  const input = makeSelectorInput({
    actorClass: 'Assassin',
    targetRows: [
      { hp: 50, debuffCount: 1 },
      { hp: 10000, debuffCount: 3 }
    ]
  });
  const baseline = makeR376Control('Assassin').selectAction(input);
  assert.equal(makeR392Policy().createPolicy().selectAction(input), baseline);
}

// Policy state is identity-bound and restores deterministically.
{
  const input = makeSelectorInput({
    targetRows: [
      { hp: 50, debuffCount: 1 },
      { hp: 10000, debuffCount: 3 }
    ]
  });
  const policy = makeR392Policy().createPolicy();
  const before = policy.snapshotState();
  const first = policy.selectAction(input);
  const after = policy.snapshotState();
  policy.restoreState(before);
  assert.equal(policy.selectAction(input), first);
  policy.restoreState(after);
  const stable = policy.snapshotState();
  assert.throws(() => policy.restoreState({ ...stable, version: 'wrong-version' }),
    error => error?.code === 'R392_POLICY_STATE_IDENTITY_MISMATCH');
  assert.deepEqual(policy.snapshotState(), stable,
    'rejecting a mismatched state snapshot must not alter the policy state');
}

assert.throws(() => R392.createR392FinalSentenceDebuffTargetValuePolicyDescriptor({
  id: 'r392-version-mismatch',
  version: 'r391-not-r392'
}), error => error?.code === 'R392_POLICY_VERSION_MISMATCH');

// End-to-end multi-world R824 integration proves target preference against
// real Engine execution. Every world begins with the same controlled-side state;
// the opposing Inquisitor has a distinct source state in the enemy equipment.
{
  const ROOT_ID = 'r824-r392-owner-root';
  const ENEMY_ID = 'r824-r392-inquisitor-responder';
  const LOW_HP_ID = 'r824-r392-low-hp-one-debuff';
  const HIGH_DEBUFF_ID = 'r824-r392-high-hp-three-debuffs';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R392 Final Sentence target-value fixture; not observed opponent targeting, R509 evidence, or source legality';

  function makeCombatant({
    id, side, className, position, hp, maxHP = hp, attackCore, attackEquipment = 0, defenseCore = 5
  }) {
    const unit = api.effects.makeCombatant({
      id, side, class: className, position, hp, maxHP, shield: 0,
      tokens: 100, tokensMax: 100,
      advancedResourceName: className === 'Inquisitor' ? 'Zeal' : 'Oath',
      resource: 100, resourceMax: 100, armorPenBuff: 0,
      attackCore, attackEquipment, petAttackContribution: 0,
      defenseCore, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
      critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
      retaliationCritMultiplier: 1, evadeChance: 0,
      poisonTurns: 0, poisoned: false
    });
    unit.position = position;
    unit.poisonTurns = 0;
    unit.poisoned = false;
    return unit;
  }

  function makeScenario(scenarioId, enemyAttackEquipment) {
    const initialState = [
      makeCombatant({
        id: ROOT_ID, side: 'ally', className: 'Paladin', position: 2,
        hp: 1000, attackCore: 100
      }),
      makeCombatant({
        id: ENEMY_ID, side: 'enemy', className: 'Inquisitor', position: 1,
        hp: 4000, maxHP: 9000, attackCore: 3000, attackEquipment: enemyAttackEquipment
      }),
      makeCombatant({
        id: LOW_HP_ID, side: 'ally', className: 'Paladin', position: 1,
        hp: 50, attackCore: 2000
      }),
      makeCombatant({
        id: HIGH_DEBUFF_ID, side: 'ally', className: 'Paladin', position: 3,
        hp: 10000, attackCore: 2000
      })
    ];
    initialState.find(unit => String(unit.id) === ROOT_ID).debuffCount = 0;
    initialState.find(unit => String(unit.id) === LOW_HP_ID).debuffCount = 1;
    initialState.find(unit => String(unit.id) === HIGH_DEBUFF_ID).debuffCount = 3;
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 38711 + enemyAttackEquipment,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENEMY_ID, LOW_HP_ID, HIGH_DEBUFF_ID],
      initialStateCluster: 'r824-r392-final-sentence-debuff-value',
      syntheticOnly: true,
      initialState
    };
  }

  const scenarios = [
    makeScenario('r824-r392-inquisitor-standard-world', 0),
    makeScenario('r824-r392-inquisitor-equipped-world', 200)
  ];

  function legalActionsProvider(roster, currentActorId) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R392 fixture received an unknown Engine actor');
    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true && unit.side !== actor.side
        && unit.alive === true && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const activeSkills = String(currentActorId) === ROOT_ID
      ? ['Slash']
      : String(currentActorId) === ENEMY_ID
        ? (actor.resource === actor.resourceMax ? ['Final Sentence'] : ['Slash'])
        : ['Slash'];
    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
    const activeSkillSet = new Set(activeSkills);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !activeSkillSet.has(skillName))
      .map(skillName => ({
        skillName, status: 'excluded',
        reasonCode: 'r824_r392_fixture_skill_exclusion',
        reason: 'This synthetic fixture exposes only its explicitly declared response slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
      skillName, status: 'excluded',
      reasonCode: 'r824_r392_fixture_native_action_exclusion',
      reason: 'This focused fixture declares attack actions only.',
      evidence: FIXTURE_EVIDENCE
    }));
    const actions = [];
    for (const skillName of activeSkills) {
      const skill = SkillRules.getSkill(skillName);
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: 'r824-r392:' + currentActorId + ':' + skillName + ':' + targetId,
          actorId: String(currentActorId),
          skill: skillName,
          kind: 'atk',
          targetId,
          turnBonus: 1
        };
        if (skill.cost > 0) {
          action.tokenTransition = {
            cost: skill.cost, gain: 0, max: actor.tokensMax,
            costPhase: 'after_action', gainPhase: 'after_action',
            gainOnlyIfActorAlive: true
          };
          action.tokenTransitionEvidence = FIXTURE_EVIDENCE;
        }
        if (skillName === 'Final Sentence') {
          action.resourceTransition = {
            gain: 25, max: actor.resourceMax,
            consumeAtMax: true, gainOnlyIfAlive: true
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
        excludedUnits: roster
          .filter(unit => !eligibleTargetIds.includes(String(unit.id)))
          .map(unit => ({
            unitId: String(unit.id),
            reason: unit.side === actor.side ? 'same_side_not_attackable' : 'defeated_target',
            evidence: FIXTURE_EVIDENCE
          })),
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
    structuredClone(scenarios[0].initialState), ROOT_ID
  );
  const rootCandidates = runner.validateActionSet(
    scenarios[0].initialState, ROOT_ID, rootProvided
  );
  // The counterfactual runner must preserve the Engine-native explicit
  // Final Sentence debuffCount input, but never accept it from an accessor,
  // inherited property, non-enumerable descriptor or malformed value.
  const targetUnit = scenarios[0].initialState.find(unit => String(unit.id) === HIGH_DEBUFF_ID);
  assert.ok(targetUnit);
  assert.ok(Number.isSafeInteger(targetUnit.debuffCount) && targetUnit.debuffCount >= 0);
  assert.equal(
    scenarios[0].initialState.find(unit => String(unit.id) === ROOT_ID).debuffCount,
    0,
    'the third current legal target must carry an explicit known zero so the R392 comparison is complete'
  );
  for (const invalid of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '3', null]) {
    const invalidState = structuredClone(scenarios[0].initialState);
    const invalidTarget = invalidState.find(unit => String(unit.id) === HIGH_DEBUFF_ID);
    invalidTarget.debuffCount = invalid;
    assert.throws(() => runner.validateScenario({ ...scenarios[0], initialState: invalidState }, 0),
      /debuffCount must be an own enumerable nonnegative safe-integer data property/);
  }
  {
    const inheritedState = structuredClone(scenarios[0].initialState);
    const inheritedTarget = inheritedState.find(unit => String(unit.id) === HIGH_DEBUFF_ID);
    delete inheritedTarget.debuffCount;
    Object.setPrototypeOf(inheritedTarget, { debuffCount: 3 });
    assert.throws(() => runner.validateScenario({ ...scenarios[0], initialState: inheritedState }, 0),
      /debuffCount must not be inherited/);
  }
  {
    const accessorState = structuredClone(scenarios[0].initialState);
    const accessorTarget = accessorState.find(unit => String(unit.id) === HIGH_DEBUFF_ID);
    delete accessorTarget.debuffCount;
    let getterCalls = 0;
    Object.defineProperty(accessorTarget, 'debuffCount', {
      enumerable: true,
      get() { getterCalls += 1; return 3; }
    });
    assert.throws(() => runner.validateScenario({ ...scenarios[0], initialState: accessorState }, 0),
      /debuffCount must be an own enumerable nonnegative safe-integer data property/);
    assert.equal(getterCalls, 0);
  }
  {
    const nonEnumerableState = structuredClone(scenarios[0].initialState);
    const nonEnumerableTarget = nonEnumerableState.find(unit => String(unit.id) === HIGH_DEBUFF_ID);
    Object.defineProperty(nonEnumerableTarget, 'debuffCount', {
      value: nonEnumerableTarget.debuffCount,
      enumerable: false,
      configurable: true,
      writable: true
    });
    assert.throws(() => runner.validateScenario({ ...scenarios[0], initialState: nonEnumerableState }, 0),
      /debuffCount must be an own enumerable nonnegative safe-integer data property/);
  }
  assert.equal(rootCandidates.length, 1);
  assert.equal(rootCandidates[0].skill, 'Slash');
  assert.equal(rootCandidates[0].targetId, ENEMY_ID);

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
    id: 'r824-r392-synthetic-legal-action-provider',
    version: 'v1',
    configSha256: runner.hashJson({
      rootSkill: 'Slash',
      responseSkill: 'Final Sentence',
      finalSentenceCost: SkillRules.getSkill('Final Sentence').cost,
      targetIds: [ROOT_ID, LOW_HP_ID, HIGH_DEBUFF_ID],
      debuffCounts: [0, 1, 3]
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r392-synthetic-target-state-worlds',
    version: 'v1',
    configSha256: DIGEST('c'),
    sourceSha256: DIGEST('d')
  };
  const baseline = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r392-r376-final-sentence-debuff-control',
    version: R392_BASE_VERSION,
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Final Sentence'], targetType: 'st_low' }
  });
  const r392Descriptor = makeR392Policy();
  const r392InputTrace = [];
  const r392 = Object.freeze({
    id: r392Descriptor.id,
    version: r392Descriptor.version,
    configSha256: r392Descriptor.configSha256,
    createPolicy() {
      const policy = r392Descriptor.createPolicy();
      return Object.freeze({
        id: policy.id,
        version: policy.version,
        configSha256: policy.configSha256,
        snapshotState: () => policy.snapshotState(),
        restoreState: snapshot => policy.restoreState(snapshot),
        describe: () => policy.describe(),
        selectAction(input) {
          const shapeIssues = [];
          const seen = [];
          function inspectInputTree(value, path, depth) {
            if (value === null || value === undefined
                || ['string', 'boolean', 'number', 'bigint'].includes(typeof value)) return;
            if (typeof value !== 'object' || depth > 24) {
              shapeIssues.push({ path, kind: typeof value === 'object' ? 'depth' : typeof value });
              return;
            }
            if (seen.includes(value)) {
              shapeIssues.push({ path, kind: 'cycle_or_shared_reference' });
              return;
            }
            seen.push(value);
            const array = Array.isArray(value);
            const prototype = Object.getPrototypeOf(value);
            if (array ? prototype !== Array.prototype
              : prototype !== Object.prototype && prototype !== null) {
              shapeIssues.push({
                path,
                kind: 'exotic_prototype',
                prototypeName: prototype?.constructor?.name ?? null
              });
              seen.pop();
              return;
            }
            const keys = Reflect.ownKeys(value);
            if (keys.length > (array ? 10001 : 512)) {
              shapeIssues.push({ path, kind: 'too_many_keys', keyCount: keys.length });
              seen.pop();
              return;
            }
            if (array && keys.length !== value.length + 1) {
              shapeIssues.push({ path, kind: 'array_key_count', keyCount: keys.length, length: value.length });
            }
            for (const key of keys) {
              if (array && key === 'length') continue;
              if (typeof key !== 'string') {
                shapeIssues.push({ path, kind: 'symbol_key' });
                continue;
              }
              const descriptor = Object.getOwnPropertyDescriptor(value, key);
              if (!descriptor || descriptor.enumerable !== true
                  || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
                shapeIssues.push({ path: path + '.' + key, kind: 'accessor_or_non_enumerable' });
                continue;
              }
              inspectInputTree(descriptor.value, path + '.' + key, depth + 1);
            }
            seen.pop();
          }
          inspectInputTree(input, 'input', 0);
          const observation = input.observation;
          const units = observation.units;
          const actorRef = observation.perspective.actorRef;
          const actor = units.find(unit => unit.ref === actorRef);
          const finalSentenceTargets = input.candidates
            .filter(candidate => candidate.skill === 'Final Sentence')
            .map(candidate => {
              const target = units.find(unit => unit.ref === candidate.target);
              return {
                handle: candidate.handle,
                targetRef: candidate.target,
                targetSide: target?.side ?? null,
                alive: target?.public?.alive ?? null,
                hp: target?.public?.hp ?? null,
                debuffCount: target?.public?.debuffCount ?? null,
                debuffCountPresent: !!target && Object.prototype.hasOwnProperty.call(target.public, 'debuffCount'),
                targetPublicKeys: target ? Object.keys(target.public) : []
              };
            });
          r392InputTrace.push({
            actorClass: actor?.public?.class ?? null,
            actorRef,
            candidateCount: input.candidates.length,
            inputKeys: Object.keys(input),
            observationKeys: Object.keys(observation),
            turnKind: observation.turn === null ? 'null' : typeof observation.turn,
            turnKeys: observation.turn && typeof observation.turn === 'object' ? Object.keys(observation.turn) : [],
            shapeIssues: shapeIssues.slice(0, 30),
            finalSentenceTargets
          });
          const selected = policy.selectAction(input);
          r392InputTrace[r392InputTrace.length - 1].selectedHandle = selected;
          return selected;
        }
      });
    }
  });

  assert.notEqual(baseline.id, r392.id,
    'matched R376 and R392 policies require distinct IDs so cell comparisons cannot alias');

  const comparisons = [];
  const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    runner.runCounterfactualActionComparison = function captureR392Comparison(args) {
      const comparison = originalRunCounterfactualActionComparison(args);
      comparisons.push({
        scenarioId: args.scenarios[0].scenarioId,
        policyId: args.opponentPolicyId,
        comparison
      });
      return comparison;
    };
    evaluation = Ensemble.runOpponentPolicyEnsemble({
      worlds: scenarios.map((scenario, index) => ({
        worldId: scenario.scenarioId,
        scenario,
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r824-r392/world-' + String(index + 1),
        evidenceSha256: DIGEST(index === 0 ? 'e' : 'f')
      })),
      opponentPolicies: [baseline, r392],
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
  }, 'R392 Engine cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.omittedCellReceiptCount, 0);

  const comparisonByCell = new Map(comparisons.map(row =>
    [row.scenarioId + '|' + row.policyId, row.comparison]
  ));
  const r392DecisionInputs = r392InputTrace.filter(row =>
    row.actorClass === 'Inquisitor' && row.finalSentenceTargets.length > 0
  );
  assert.ok(r392DecisionInputs.length >= 2,
    'the R392 policy must receive a live Inquisitor Final Sentence candidate set in each world');
  for (const input of r392DecisionInputs) {
    assert.deepEqual(input.finalSentenceTargets.map(row => row.debuffCount).sort((a, b) => a - b),
      [0, 1, 3],
      'the actual legal Final Sentence target projection must retain every explicit own-data debuffCount');
    assert.ok(input.finalSentenceTargets.every(row =>
      row.targetSide === 'opponent' && row.alive === true && row.hp > 0 && row.debuffCountPresent),
    'every current legal Final Sentence recipient must be an alive opponent with a known debuff count');
    assert.deepEqual(input.shapeIssues, [],
      'the real Engine selector input must satisfy R392 own-data detached-tree requirements');
    const selectedTarget = input.finalSentenceTargets.find(row => row.handle === input.selectedHandle);
    assert.ok(selectedTarget,
      'the R392 policy must return one of the current legal Final Sentence handles');
    assert.equal(selectedTarget.debuffCount, 3,
      'R392 must return the target with the unique robust capped debuff-rider winner');
  }

  for (const cell of evaluation.evaluation.worldCells) {
    const scenario = scenarios.find(row => row.scenarioId === cell.worldId);
    assert.ok(scenario, 'each R392 cell must retain its exact source-world fixture');
    const comparison = comparisonByCell.get(
      scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
    );
    assert.ok(comparison, 'every R392 world-policy cell must retain its actual Engine trace');
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, 1);
    const response = comparison.traces[0].events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_ID
    );
    assert.ok(response, 'the simulated Inquisitor must execute its legal Final Sentence response');
    assert.equal(response.skill, 'Final Sentence');
    const usesR392 = cell.opponentPolicyIdentity.id === r392.id
      && cell.opponentPolicyIdentity.version === r392.version
      && cell.opponentPolicyIdentity.configSha256 === r392.configSha256;
    const expectedTarget = usesR392 ? HIGH_DEBUFF_ID : LOW_HP_ID;
    assert.equal(response.targetId, expectedTarget,
      'R392 must select the target that wins under every admissible own-Condemn state; R376 retains its low-HP target. Actual R392 input: '
      + JSON.stringify(r392InputTrace.filter(row => row.actorClass === 'Inquisitor')));
    const targetBefore = response.stateBeforeSnapshot.find(unit =>
      String(unit.id) === expectedTarget
    );
    assert.ok(targetBefore, 'the chosen target must be present in the same Engine pre-action snapshot');
    assert.equal(targetBefore.debuffCount, usesR392 ? 3 : 1);
    const expectedRiderMultiplier = usesR392 ? 2.4 : 1.8;
    assert.ok(Math.abs(response.skillRiders.skillRiderMultiplier - expectedRiderMultiplier) < 1e-9,
      'Engine trace must show the exact capped Final Sentence rider multiplier for the selected target');
    assert.equal(cell.candidateOutcomes[0].candidateHandle, 'candidate:0');
    assert.equal(cell.candidateOutcomes[0].complete, true);
    assert.equal(cell.candidateOutcomes[0].terminal, true);
    const receipt = cell.candidateOutcomes[0].continuationReceipt;
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(receipt));
    assert.equal(receipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);
  }
}

console.log('R392 R824 Engine integration passed: matched R376 control vs Inquisitor Final Sentence capped debuff-rider choice, robust unknown Condemn handling, complete world-policy cells and receipts; synthetic-only.');
