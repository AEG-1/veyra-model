'use strict';

require('../scripts/test-support/register-source-loader.cjs');
global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Effects = global.__require('src/core/effects.js');
const skillRules = global.__require('src/core/skill_rules.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const Observation = global.__require('src/strategy/strategic_observation.js');

const RATE = skillRules.getSkill('Heal').healRate;
const MULTIPLIER = 1.3;

function makeUnit({ id, side, className, position, hp, maxHP }) {
  const unit = api.effects.makeCombatant({
    id, side, class: className, position, hp, maxHP, shield: 0,
    tokens: 100, tokensMax: 100, resource: 0, resourceMax: 100,
    armorPenBuff: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0,
    attackCore: 100, attackEquipment: 0, defenseCore: 5,
    defenseEquipment: 0, petAttackContribution: 0,
    petDefenseContribution: 0, petDefenseRaw: 0
  });
  unit.position = position;
  unit.poisonTurns = 0;
  unit.poisoned = false;
  unit.miracleThreadHealCut = 0;
  return unit;
}

function makeFixture({
  secondMultiplier = MULTIPLIER,
  missingSecondMultiplier = false,
  accessorSecondMultiplier = false,
  poisonKnown = true
} = {}) {
  const healer = makeUnit({
    id: 'r824-r391-healer', side: 'enemy', className: 'Cleric',
    position: 1, hp: 1000, maxHP: 1000
  });
  const poisoned = makeUnit({
    id: 'r824-r391-poisoned-target', side: 'enemy', className: 'Paladin',
    position: 2, hp: 2800, maxHP: 3000
  });
  poisoned.poisonTurns = 1;
  poisoned.poisoned = true;
  const healthyStatus = makeUnit({
    id: 'r824-r391-clean-target', side: 'enemy', className: 'Paladin',
    position: 3, hp: 800, maxHP: 1600
  });
  const opposing = makeUnit({
    id: 'r824-r391-opponent', side: 'ally', className: 'Paladin',
    position: 1, hp: 1000, maxHP: 1000
  });
  if (!poisonKnown) {
    delete poisoned.poisonTurns;
    delete poisoned.poisoned;
  }
  const multiplierFields = {
    healMultiplier: MULTIPLIER,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    healMultiplierEvidence: 'private_fixture_evidence'
  };
  const first = {
    actorId: healer.id, targetId: poisoned.id, skill: 'Heal', kind: 'heal',
    cost: 5, targetCount: 1, targetIds: [], ...multiplierFields
  };
  const second = {
    actorId: healer.id, targetId: healthyStatus.id, skill: 'Heal', kind: 'heal',
    cost: 5, targetCount: 1, targetIds: []
  };
  if (!missingSecondMultiplier && !accessorSecondMultiplier) {
    Object.assign(second, {
      healMultiplier: secondMultiplier,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison',
      healMultiplierEvidence: 'private_fixture_evidence'
    });
  }
  let getterCalls = 0;
  if (accessorSecondMultiplier) {
    Object.defineProperty(second, 'healMultiplier', {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        return MULTIPLIER;
      }
    });
    second.healMultiplierComplete = true;
    second.healMultiplierStage = 'pre_poison';
  }
  const input = Observation.buildActorObservableSelectorInput({
    roster: [healer, poisoned, healthyStatus, opposing],
    actorId: healer.id,
    perspectiveSide: 'enemy',
    legalActions: [first, second],
    ply: 0
  });
  return {
    input, healer, poisoned, healthyStatus, getterCalls: () => getterCalls
  };
}

const descriptor = GameAI.createR391AppliedHealValuePolicyDescriptor({
  id: 'r824-r391-native-applied-heal-target-value',
  defaultProfile: { rotationSlots: ['Heal'] }
});

function engineHeal(target, multiplier = MULTIPLIER) {
  const clone = { ...target };
  return Effects.applySkillHeal(clone, {
    rate: RATE,
    healMultiplier: multiplier,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    source: 'R391 regression expected Engine result'
  }).healed;
}

// The same helper used by the Native transition resolves Poison after the
// complete candidate multiplier. Nominal base-heal value favors the poisoned
// target (150 > 80), but the actual recoverable result favors the clean target.
{
  const fixture = makeFixture();
  const targetRows = fixture.input.observation.units.filter(unit => unit.side === 'self');
  const poisonedView = targetRows.find(unit => unit.ref === 'self:2');
  const cleanView = targetRows.find(unit => unit.ref === 'self:3');
  assert.equal(fixture.input.candidates[0].healMultiplier, MULTIPLIER);
  assert.equal(fixture.input.candidates[0].healMultiplierComplete, true);
  assert.equal(fixture.input.candidates[0].healMultiplierStage, 'pre_poison');
  assert.equal(Object.hasOwn(fixture.input.candidates[0], 'healMultiplierEvidence'), false,
    'candidate evidence labels must not become policy features');
  assert.equal(Object.hasOwn(poisonedView.public, 'miracleThreadHealCut'), false,
    'the standard public projection does not promote hidden Miracle Thread state');
  assert.equal(poisonedView.public.poisonTurns, 1);
  assert.equal(poisonedView.public.poisoned, true);
  assert.equal(cleanView.public.poisonTurns, 0);
  assert.equal(cleanView.public.poisoned, false);

  const poisonedApplied = engineHeal(fixture.poisoned);
  const cleanApplied = engineHeal(fixture.healthyStatus);
  assert.ok(Math.min(3000 - 2800, Math.round(3000 * RATE)) >
    Math.min(1600 - 800, Math.round(1600 * RATE)),
  'the nominal base-heal estimate must prefer the poisoned recipient');
  assert.ok(cleanApplied > poisonedApplied,
    'the maintained Engine heal helper must produce more actual recovery on the clean recipient');

  const policy = descriptor.createPolicy();
  const selected = policy.selectAction(fixture.input);
  assert.equal(selected, 'candidate:1',
    'R391 must select the candidate with the greatest maintained Engine applied-heal result');
  assert.equal(policy.describe().policyFamily, 'r391_applied_heal_value');
  assert.equal(policy.describe().appliedHealAmountSource,
    'src/core/effects.js applySkillHeal shared_with_native_transition');
  assert.match(policy.describe().appliedHealTargetQualification,
    /simulator_assumption_only.*absent_miracleThreadHealCut_is_modeled_as_zero/);
  assert.equal(fixture.poisoned.hp, 2800);
  assert.equal(fixture.healthyStatus.hp, 800,
    'ranking must apply healing only to detached recipient snapshots, never the source roster');

  const saved = policy.snapshotState();
  saved.actors['self:1'].supportTargetRule = 'lowest_hp_fraction';
  assert.throws(() => policy.restoreState(saved),
    error => error?.code === 'R391_POLICY_PROFILE_MISMATCH',
    'restored policy snapshots cannot bypass the version-pinned applied-heal rule');
}

// Incomplete, accessor-backed, and inconsistent per-candidate modifiers must
// fail closed and must not advance the rotation policy state.
for (const scenario of [
  ['missing_multiplier', () => makeFixture({ missingSecondMultiplier: true }),
    'R391_HEAL_MULTIPLIER_INCOMPLETE'],
  ['accessor_multiplier', () => makeFixture({ accessorSecondMultiplier: true }),
    'R391_HEAL_MULTIPLIER_INCOMPLETE'],
  ['inconsistent_multiplier', () => makeFixture({ secondMultiplier: 1.4 }),
    'R391_HEAL_MULTIPLIER_SCOPE_INCONSISTENT']
]) {
  const fixture = scenario[1]();
  const policy = descriptor.createPolicy();
  const before = policy.snapshotState();
  assert.throws(() => policy.selectAction(fixture.input),
    error => error?.code === scenario[2],
    'R391 must reject ' + scenario[0]);
  assert.deepEqual(policy.snapshotState(), before,
    'a rejected ' + scenario[0] + ' must not advance the policy state');
  if (scenario[0] === 'accessor_multiplier') {
    assert.equal(fixture.getterCalls(), 0,
      'the actor-observation boundary must not invoke a Heal multiplier accessor');
    assert.equal(Object.hasOwn(fixture.input.candidates[1], 'healMultiplier'), false);
  }
}

// An absent Poison tuple is unknown, not a neutral recipient. The shared
// Engine helper rejects the incomplete state and R391 exposes a typed failure.
{
  const fixture = makeFixture({ poisonKnown: false });
  const policy = descriptor.createPolicy();
  const before = policy.snapshotState();
  assert.throws(() => policy.selectAction(fixture.input), error =>
    error?.code === 'R391_HEAL_OBSERVATION_INVALID',
  'R391 must not assume missing Poison state is neutral');
  assert.deepEqual(policy.snapshotState(), before);
}

// A source-provided own-data Miracle Thread cut, when explicitly supplied by a
// provider, is used. The ordinary projection above deliberately omits it;
// absence in that projection remains the documented simulator zero assumption.
{
  const fixture = makeFixture();
  const input = structuredClone(fixture.input);
  const clean = input.observation.units.find(unit => unit.ref === 'self:3');
  clean.public = { ...clean.public, miracleThreadHealCut: 1 };
  const policy = descriptor.createPolicy();
  assert.equal(policy.selectAction(input), 'candidate:0',
    'an explicitly supplied Miracle Thread cut must affect the shared applied-heal calculation');
}

// An inherited Miracle Thread value is not an absent source field. It must
// not be collapsed into the documented simulator-zero fallback for omission.
{
  const fixture = makeFixture();
  const input = structuredClone(fixture.input);
  const clean = input.observation.units.find(unit => unit.ref === 'self:3');
  clean.public = Object.assign(
    Object.create({ miracleThreadHealCut: 1 }),
    clean.public
  );
  const policy = descriptor.createPolicy();
  const before = policy.snapshotState();
  assert.throws(() => policy.selectAction(input), error =>
    error?.code === 'R391_HEAL_OBSERVATION_INVALID',
  'an inherited Miracle Thread value must remain unknown rather than be treated as absent zero');
  assert.deepEqual(policy.snapshotState(), before,
    'an inherited status field cannot advance the R391 rotation policy');
}

console.log('R824 R391 applied-Heal response passed: exact shared Engine heal scoring, per-decision multiplier binding, fail-closed modifier/Poison handling, state rollback, and explicit Miracle Thread assumption.');
