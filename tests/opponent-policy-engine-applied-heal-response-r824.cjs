'use strict';

require('../scripts/test-support/register-source-loader.cjs');
global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Effects = global.__require('src/core/effects.js');
const skillRules = global.__require('src/core/skill_rules.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const Ensemble = global.__require('src/strategy/opponent_policy_ensemble.js');
const Observation = global.__require('src/strategy/strategic_observation.js');

const RATE = skillRules.getSkill('Heal').healRate;
assert.equal(Ensemble.createR391AppliedHealValuePolicyDescriptor({
  id: 'r824-r391-version-pinned-probe'
}).version, GameAI.R391_APPLIED_HEAL_POLICY_VERSION,
'R824 exposes the exact version-pinned Engine-applied Heal policy');
assert.throws(() => Ensemble.createR391AppliedHealValuePolicyDescriptor({
  id: 'r824-r391-disabled-probe',
  configuration: { appliedHealTargetPreference: false }
}), error => error?.code === 'R391_POLICY_CONFIGURATION_INVALID',
'R824 must not expose an adapter that disables the R391 applied-Heal rule');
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
  poisonKnown = true,
  poisonedHP = 2800,
  poisonedMaxHP = 3000,
  cleanHP = 800,
  cleanMaxHP = 1600
} = {}) {
  const healer = makeUnit({
    id: 'r824-r391-healer', side: 'enemy', className: 'Cleric',
    position: 1, hp: 1000, maxHP: 1000
  });
  const poisoned = makeUnit({
    id: 'r824-r391-poisoned-target', side: 'enemy', className: 'Paladin',
    position: 2, hp: poisonedHP, maxHP: poisonedMaxHP
  });
  poisoned.poisonTurns = 1;
  poisoned.poisoned = true;
  const healthyStatus = makeUnit({
    id: 'r824-r391-clean-target', side: 'enemy', className: 'Paladin',
    position: 3, hp: cleanHP, maxHP: cleanMaxHP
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

const descriptor = Ensemble.createR391AppliedHealValuePolicyDescriptor({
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
// target (150 > 100), but the clean recipient still receives more recovery
// under both possible hidden Miracle Thread states because its missing HP caps
// the heal. R391 can therefore make the same choice without inventing a status.
{
  const fixture = makeFixture({
    poisonedHP: 2850, poisonedMaxHP: 3000,
    cleanHP: 3900, cleanMaxHP: 4000
  });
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
  assert.ok(Math.min(3000 - 2850, Math.round(3000 * RATE)) >
    Math.min(4000 - 3900, Math.round(4000 * RATE)),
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
    /conditional_simulator_hypothesis_only.*missing_miracleThreadHealCut_is_unknown_not_zero/);
  assert.match(policy.describe().appliedHealUnknownHandling,
    /enumerate_no_cut_and_positive_cut_alternatives.*without_probabilities/);
  assert.equal(fixture.poisoned.hp, 2850);
  assert.equal(fixture.healthyStatus.hp, 3900,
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

// An explicitly supplied own-data counter removes uncertainty for that target.
// Here the poisoned target has no cut and the clean target has one, so the
// exact shared helper selects the poisoned target. Neither hidden state is
// inferred from the standard public projection.
{
  const fixture = makeFixture();
  const input = structuredClone(fixture.input);
  const poisoned = input.observation.units.find(unit => unit.ref === 'self:2');
  const clean = input.observation.units.find(unit => unit.ref === 'self:3');
  poisoned.public = { ...poisoned.public, miracleThreadHealCut: 0 };
  clean.public = { ...clean.public, miracleThreadHealCut: 1 };
  const policy = descriptor.createPolicy();
  assert.equal(policy.selectAction(input), 'candidate:0',
    'explicit recipient-specific own-data Miracle Thread counters must affect the shared applied-heal calculation');
}

// When the hidden-state combinations produce different winners, R391 must
// preserve the existing target selection rather than inventing a probability
// or choosing one arbitrary status value.
{
  const fixture = makeFixture();
  const baseline = GameAI.createGameAiBehaviorPolicy({
    id: 'r824-r391-ambiguity-baseline',
    version: 'r391-ambiguity-baseline-v1',
    seed: 39102,
    defaultProfile: { rotationSlots: ['Heal'], supportTargetRule: 'first_legal' }
  });
  const expectedFallback = baseline.selectAction(fixture.input);
  const policy = descriptor.createPolicy();
  assert.equal(policy.selectAction(fixture.input), expectedFallback,
    'R391 must preserve upstream selection when no single applied-heal winner is robust across unknown Miracle Thread states');
}

// The unknown Miracle Thread alternative belongs to a recipient, not to a
// candidate row. Two distinct legal Heal candidates for the same recipient
// must share one hidden-state bit; otherwise impossible cross-candidate states
// can suppress a winner that is stable for the actual recipient.
{
  const fixture = makeFixture({
    poisonedHP: 2850, poisonedMaxHP: 3000,
    cleanHP: 100, cleanMaxHP: 700
  });
  const input = structuredClone(fixture.input);
  const clean = input.observation.units.find(unit => unit.ref === 'self:3');
  clean.public = { ...clean.public, miracleThreadHealCut: 0 };
  const [healPoisoned, healClean] = input.candidates;
  const cleanFirst = { ...healClean, handle: 'candidate:0' };
  const poisonedFirst = {
    ...healPoisoned, handle: 'candidate:1', variant: 'poisoned-recipient-option-a'
  };
  const poisonedSecond = {
    ...healPoisoned, handle: 'candidate:2', variant: 'poisoned-recipient-option-b'
  };
  input.candidates = [cleanFirst, poisonedFirst, poisonedSecond];

  const policy = descriptor.createPolicy();
  const selected = policy.selectAction(input);
  assert.equal(selected, 'candidate:1',
    'same-recipient candidate variants must share the same unknown Miracle Thread state and keep the robust lower-index winner');
}

// An inherited Miracle Thread value is neither an own-data observation nor
// an absent field. The prototype-chain snapshot must reject it without reading it.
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
    error?.code === 'R391_SELECTOR_INPUT_INVALID',
  'an inherited Miracle Thread value must remain unknown rather than be treated as absent zero');
  assert.deepEqual(policy.snapshotState(), before,
    'an inherited status field cannot advance the R391 rotation policy');
}

// R391 applied-heal targeting is exclusive to the pinned R391 version.
// Legacy R376 profiles and restored snapshots cannot opt into the new rule.
{
  assert.throws(() => GameAI.createGameAiBehaviorPolicy({
    id: 'r376-r391-profile-version-bypass',
    defaultProfile: { rotationSlots: ['Heal'], supportTargetRule: 'highest_applied_heal' }
  }), error => error?.code === 'R391_POLICY_VERSION_MISMATCH',
  'legacy R376 default profiles must not activate R391 applied-heal scoring');
  assert.throws(() => GameAI.createGameAiBehaviorPolicy({
    id: 'r376-r391-named-profile-version-bypass',
    profiles: {
      'self:1': { rotationSlots: ['Heal'], supportTargetRule: 'highest_applied_heal' }
    }
  }), error => error?.code === 'R391_POLICY_VERSION_MISMATCH',
  'legacy R376 named actor profiles must not activate R391 applied-heal scoring');

  const fixture = makeFixture();
  const legacy = GameAI.createGameAiBehaviorPolicy({
    id: 'r376-r391-restore-version-bypass',
    defaultProfile: { rotationSlots: ['Heal'] }
  });
  legacy.selectAction(fixture.input);
  const priorState = legacy.snapshotState();
  const snapshot = structuredClone(priorState);
  snapshot.actors['self:1'].supportTargetRule = 'highest_applied_heal';
  assert.throws(() => legacy.restoreState(snapshot),
    error => error?.code === 'R391_POLICY_VERSION_MISMATCH',
    'legacy state restore must not inject R391 applied-heal scoring');
  assert.deepEqual(legacy.snapshotState(), priorState,
    'rejecting an R391-only restored profile must leave the legacy policy state unchanged');
}

// R391 must detach the selector input before either the base R376 selector
// or its own recipient resolver can touch caller-owned candidate/observation
// objects. A Proxy trap that mutates a candidate and poisons the global
// descriptor reader must be rejected using module-captured intrinsics.
{
  const policy = GameAI.createGameAiBehaviorPolicy({
    id: 'r391-selector-input-integrity',
    version: 'r391-applied-heal-value-v1',
    seed: 39193,
    configuration: { appliedHealTargetPreference: true },
    defaultProfile: {
      rotationSlots: ['Slash'],
      supportTargetRule: 'highest_applied_heal'
    }
  });
  const makeInput = candidate => ({
    observation: {
      perspective: { actorRef: 'self:1' },
      units: [
        {
          ref: 'self:1',
          side: 'self',
          public: { class: 'Assassin', alive: true, hp: 100, maxHP: 100 }
        },
        {
          ref: 'opponent:1',
          side: 'opponent',
          public: { alive: true, hp: 100, maxHP: 100 }
        }
      ]
    },
    candidates: [candidate],
    ply: 4
  });

  const backingCandidate = {
    handle: 'candidate:0',
    skill: 'Slash',
    kind: 'atk',
    target: 'opponent:1'
  };
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalDefineProperty = Object.defineProperty;
  const originalDescriptor = originalGetOwnPropertyDescriptor(
    Object, 'getOwnPropertyDescriptor'
  );
  let mutationExecuted = false;
  let poisonCalls = 0;
  let failure = null;
  const hostileCandidate = new Proxy(backingCandidate, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = originalGetOwnPropertyDescriptor(target, key);
      if (key === 'handle' && !mutationExecuted) {
        mutationExecuted = true;
        target.handle = 'candidate:forged';
        originalDefineProperty(Object, 'getOwnPropertyDescriptor', {
          ...originalDescriptor,
          value(current, propertyKey) {
            poisonCalls += 1;
            return originalGetOwnPropertyDescriptor(current, propertyKey);
          }
        });
      }
      return descriptor;
    }
  });
  const input = makeInput(hostileCandidate);
  const before = policy.snapshotState();
  try {
    policy.selectAction(input);
  } catch (error) {
    failure = error;
  } finally {
    originalDefineProperty(Object, 'getOwnPropertyDescriptor', originalDescriptor);
  }
  assert.equal(mutationExecuted, true,
    'the candidate descriptor trap must mutate its backing handle and poison reflection');
  assert.equal(failure?.code, 'R391_SELECTOR_INPUT_INVALID',
    'R391 must reject a selector input whose caller-owned descriptor snapshot changed');
  assert.equal(poisonCalls, 0,
    'the R391 selector must never dispatch through the poisoned global descriptor reader');
  assert.equal(Object.getOwnPropertyDescriptor, originalDescriptor.value,
    'the test must restore the exact original reflection method');
  assert.deepEqual(policy.snapshotState(), before,
    'an invalid pre-selector snapshot must not advance rotation or target policy state');
}


 
// A late parent descriptor trap can mutate a descendant after that descendant
// has already passed the depth-first read-set recheck. R391 must reject any
// Proxy graph rather than rely on another finite ordering of mutable callbacks.
{
  const fixture = makeFixture();
  const policy = descriptor.createPolicy();
  const before = policy.snapshotState();
  const targetInput = structuredClone(fixture.input);
  const candidate = targetInput.candidates[0];
  const originalHandle = candidate.handle;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  let candidatesDescriptorReads = 0;
  let descendantMutatedAfterRead = false;
  let failure = null;
  const rootProxy = new Proxy(targetInput, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = originalGetOwnPropertyDescriptor(target, key);
      if (key === 'candidates') {
        candidatesDescriptorReads += 1;
        // The first read captures the root descriptor. The second is the
        // final root read-set entry, after candidate rows were revalidated.
        if (candidatesDescriptorReads === 2) {
          candidate.handle = 'candidate:forged-after-child-check';
          descendantMutatedAfterRead = true;
        }
      }
      return descriptor;
    }
  });
  try {
    policy.selectAction(rootProxy);
  } catch (error) {
    failure = error;
  }
  assert.equal(candidatesDescriptorReads, 2,
    'the root candidates descriptor must be re-read after nested candidate descriptors');
  assert.equal(descendantMutatedAfterRead, true,
    'the root Proxy must mutate a nested candidate after its read-set check');
  assert.equal(candidate.handle, 'candidate:forged-after-child-check');
  assert.equal(originalHandle, 'candidate:0');
  assert.equal(failure?.code, 'R391_SELECTOR_INPUT_INVALID',
    'R391 must reject a Proxy graph even when the parent descriptor itself is unchanged');
  assert.deepEqual(policy.snapshotState(), before,
    'rejecting a late-mutating root Proxy must not advance rotation or target policy state');
}

console.log('R824 R391 applied-Heal response passed: shared Engine scoring, robust unknown-state enumeration, exact own-data modifier binding, fail-closed evidence handling, and policy-state rollback.');
