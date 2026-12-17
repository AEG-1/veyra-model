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

const OWNER_ID = 'r384-poison-synergy-owner';
const POLICY_SEED = 38401;
const BASELINE_VERSION = 'r376-poison-synergy-control-v1';
const DIGEST = value => String(value).repeat(64);

function makeInput(
  skillName,
  targetRows,
  actorClass = 'Assassin',
  actorCritChance = 0.25,
  actorEffects = [],
  actorHp = 1000,
  actorMaxHP = 1000
) {
  const roster = [{
    id: OWNER_ID,
    side: 'ally',
    class: actorClass,
    position: 1,
    hp: actorHp,
    maxHP: actorMaxHP,
    alive: true,
    tokens: 100,
    tokensMax: 100,
    resource: 100,
    resourceMax: 100,
    critChance: actorCritChance,
    effects: actorEffects
  }];
  const legalActions = [];

  for (let index = 0; index < targetRows.length; index += 1) {
    const row = targetRows[index];
    const target = {
      id: row.id,
      side: 'enemy',
      class: row.className || 'Warrior',
      position: index + 1,
      hp: row.hp,
      maxHP: 100,
      alive: true
    };
    if (Object.prototype.hasOwnProperty.call(row, 'poisonTurns')) {
      target.poisonTurns = row.poisonTurns;
    }
    if (Object.prototype.hasOwnProperty.call(row, 'poisoned')) {
      target.poisoned = row.poisoned;
    }
    if (Object.prototype.hasOwnProperty.call(row, 'tauntTurnsRemaining')) {
      target.tauntTurnsRemaining = row.tauntTurnsRemaining;
    }
    if (row.poisonedAccessor === true) {
      Object.defineProperty(target, 'poisoned', {
        enumerable: true,
        configurable: true,
        get() {
          row.poisonedGetterCalls = (row.poisonedGetterCalls || 0) + 1;
          return true;
        }
      });
    }
    roster.push(target);
    legalActions.push({
      actionId: 'r384:' + skillName + ':' + row.id,
      actorId: OWNER_ID,
      skill: skillName,
      kind: 'atk',
      targetId: row.id
    });
  }

  return StrategicObservation.buildActorObservableSelectorInput({
    roster,
    actorId: OWNER_ID,
    legalActions,
    perspectiveSide: 'ally',
    ply: 4
  });
}

function makeR376Control(skillName, actorClass = 'Assassin') {
  return GameAI.createGameAiBehaviorPolicy({
    id: 'r384-r376-control-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    version: BASELINE_VERSION,
    seed: POLICY_SEED,
    defaultProfile: {
      rotationSlots: [skillName],
      targetType: 'st_low'
    }
  });
}

function makeR384Policy(skillName, actorClass = 'Assassin') {
  const descriptor = Ensemble.createR384PoisonSynergyPolicyDescriptor({
    id: 'r384-poison-synergy-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    seed: POLICY_SEED,
    defaultProfile: {
      rotationSlots: [skillName],
      targetType: 'st_low'
    }
  });
  assert.equal(descriptor.version, GameAI.R384_POISON_SYNERGY_POLICY_VERSION);
  assert.match(descriptor.configSha256, /^[a-f0-9]{64}$/);
  return { descriptor, policy: descriptor.createPolicy() };
}

function assertSelectedLegalTarget(policy, input, expectedHandle, message) {
  const selectedHandle = policy.selectAction(input);
  const selectedIndex = Number(selectedHandle.slice('candidate:'.length));
  assert.ok(input.candidates.some(candidate => candidate.handle === selectedHandle),
    'R384 must return a handle from the exact Engine-projected legal candidate set');
  assert.equal(selectedHandle, expectedHandle, message);
  return input.candidates[selectedIndex];
}

const poisonSynergyRiders = [
  ['Venom Rend', 'Assassin', 'poisonedTargetMaxHpDamage'],
  ['Final Wish', 'Assassin', 'poisonedCritDamageBonus'],
  ['Piercing Starshot', 'Archer', 'poisonedCritDamageBonus'],
  ['Death Mark', 'Assassin', 'poisonedCritDamageBonus'],
  ['Killer Instinct', 'Assassin', 'poisonedCritDamageBonus']
];

const targetRows = [
  { id: 'r384-low-hp-unpoisoned', hp: 10, poisonTurns: 0, poisoned: false },
  { id: 'r384-high-hp-poisoned', hp: 80, poisonTurns: 2, poisoned: true }
];

// The new family is pinned to one versioned, simulator-only configuration.
// Its fingerprint must differ from the same R376 rotation without the rule.
{
  const legacy = makeR376Control('Venom Rend');
  const { descriptor, policy } = makeR384Policy('Venom Rend');
  assert.notEqual(descriptor.configSha256, legacy.configSha256);
  assert.equal(legacy.describe().poisonedTargetSynergyPreference, 'disabled');
  assert.equal(policy.describe().policyFamily, 'r384_poisoned_target_synergy');
  assert.equal(policy.describe().poisonedTargetSynergyQualification,
    'explicit_simulator_assumption_not_observed_opponent_behavior_or_server_target_legality');
  const poisonPreference = policy.describe().poisonedTargetSynergyPreference;
  assert.match(poisonPreference, /all_current_legal_targets_have_consistent_public_poison_state/);
  assert.match(poisonPreference, /target_specific_poison_damage_or_lifesteal_rule/);
  assert.match(poisonPreference, /crit_only_poison_rider/);
  assert.match(poisonPreference, /known_positive_effective_crit_chance_from_actor_base_plus_skill_rider_or_force_crit_and_no_unresolved_active_actor_timed_effects/);

  const input = makeInput('Venom Rend', targetRows);
  assertSelectedLegalTarget(legacy, input, 'candidate:0',
    'the untouched R376 baseline must retain its lowest-HP selection');
  const selected = assertSelectedLegalTarget(policy, input, 'candidate:1',
    'R384 must prefer the known-poisoned target when Venom Rend declares a poisoned-target damage rider');
  assert.equal(selected.target, input.observation.units[2].ref);

  const state = policy.snapshotState();
  const restored = descriptor.createPolicy();
  restored.restoreState(state);
  assert.deepEqual(restored.snapshotState(), state,
    'R384 must preserve the underlying R376 actor-local rotation and sticky-target state contract');
}

// Re-evaluate public Poison state on every turn while retaining the same
// actor-local policy instance. When the previous target's Poison expires and
// another current legal target becomes poisoned, R384 must abandon its sticky
// target rather than reuse stale status from the prior decision.
{
  const { policy } = makeR384Policy('Venom Rend');
  const firstTurn = makeInput('Venom Rend', [
    {
      id: 'r384-multiturn-previous-target',
      hp: 80,
      poisonTurns: 2,
      poisoned: true
    },
    {
      id: 'r384-multiturn-new-target',
      hp: 10,
      poisonTurns: 0,
      poisoned: false
    }
  ]);
  const secondTurn = makeInput('Venom Rend', [
    {
      id: 'r384-multiturn-previous-target',
      hp: 80,
      poisonTurns: 0,
      poisoned: false
    },
    {
      id: 'r384-multiturn-new-target',
      hp: 10,
      poisonTurns: 2,
      poisoned: true
    }
  ]);

  assertSelectedLegalTarget(policy, firstTurn, 'candidate:0',
    'R384 must initially select the only known-poisoned legal target');
  assertSelectedLegalTarget(policy, secondTurn, 'candidate:1',
    'R384 must refresh Poison status and switch away from the prior sticky target when it expires');
}

// The preference is derived from the maintained rider catalog, not a
// duplicated R384 skill-name list.
for (const [skillName, actorClass, riderField] of poisonSynergyRiders) {
  const rider = SkillRules.getSkill(skillName).riders;
  assert.ok(typeof rider[riderField] === 'number' && rider[riderField] > 0,
    skillName + ' must retain its canonical poisoned-target rider');
  const { policy } = makeR384Policy(skillName, actorClass);
  const input = makeInput(skillName, targetRows, actorClass);
  assertSelectedLegalTarget(policy, input, 'candidate:1',
    skillName + ' must use the canonical poisoned-target rider to prefer the poisoned legal target');
}

// Final Sentence's target-specific Engine special case doubles its lifesteal
// rate against a poisoned selected defender (20% vs 10% of damage dealt). It
// has no dedicated poisoned-target rider field, so this is covered separately
// from the catalog-rider families above.
{
  const fullHealthInput = makeInput('Final Sentence', targetRows, 'Inquisitor',
    0.25, [], 1000, 1000);
  const woundedInput = makeInput('Final Sentence', targetRows, 'Inquisitor',
    0.25, [], 500, 1000);
  const policy = makeR384Policy('Final Sentence', 'Inquisitor').policy;
  assertSelectedLegalTarget(policy, fullHealthInput, 'candidate:0',
    'a full-health Final Sentence actor has no marginal lifesteal headroom and must retain baseline target choice');
  assertSelectedLegalTarget(makeR384Policy('Final Sentence', 'Inquisitor').policy,
    woundedInput, 'candidate:1',
    'a wounded Final Sentence actor must prefer the known-poisoned target because its Engine lifesteal rate doubles');

  const missingHealthInput = makeInput('Final Sentence', targetRows, 'Inquisitor',
    0.25, [], 500, 1000);
  const missingActor = missingHealthInput.observation.units.find(unit => unit.side === 'self');
  delete missingActor.public.maxHP;
  assertSelectedLegalTarget(makeR384Policy('Final Sentence', 'Inquisitor').policy,
    missingHealthInput, 'candidate:0',
    'missing actor maxHP must not be treated as lifesteal headroom');

  const malformedHealthInput = makeInput('Final Sentence', targetRows, 'Inquisitor',
    0.25, [], 500, 1000);
  const malformedActor = malformedHealthInput.observation.units.find(unit => unit.side === 'self');
  malformedActor.public.hp = '500';
  assertSelectedLegalTarget(makeR384Policy('Final Sentence', 'Inquisitor').policy,
    malformedHealthInput, 'candidate:0',
    'malformed actor hp must not be treated as lifesteal headroom');

  function resolveFinalSentence(poisoned, seed) {
    const attacker = api.effects.makeCombatant({
      id: 'r384-final-sentence-actor-' + seed,
      side: 'ally',
      class: 'Inquisitor',
      position: 1,
      hp: 50000,
      maxHP: 100000,
      shield: 0,
      attackCore: 1000,
      attackEquipment: 0,
      defenseCore: 100,
      defenseEquipment: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: 'Zeal',
      resource: 100,
      resourceMax: 100
    });
    const defender = api.effects.makeCombatant({
      id: 'r384-final-sentence-target-' + seed,
      side: 'enemy',
      class: 'Warrior',
      position: 1,
      hp: 100000,
      maxHP: 100000,
      shield: 0,
      attackCore: 100,
      attackEquipment: 0,
      defenseCore: 0,
      defenseEquipment: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: 'Oath',
      resource: 100,
      resourceMax: 100
    });
    defender.poisonTurns = poisoned ? 2 : 0;
    defender.poisoned = poisoned;
    const result = api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Final Sentence' },
      eventKey: 'r384-final-sentence-' + seed,
      rng: new api.triggers.RandomStream(seed),
      resourceTransition: {
        gain: 25,
        max: 100,
        consumeAtMax: false,
        gainOnlyIfAlive: true
      },
      riderOutcomes: {},
      procConfig: [],
      combatants: [attacker, defender]
    });
    return result;
  }

  const cleanResult = resolveFinalSentence(false, 38441);
  const poisonedResult = resolveFinalSentence(true, 38442);
  const cleanLifesteal = cleanResult.riderEvents.find(event =>
    event.source === 'Final Sentence lifesteal'
  );
  const poisonedLifesteal = poisonedResult.riderEvents.find(event =>
    event.source === 'Final Sentence lifesteal'
  );
  assert.ok(cleanLifesteal && poisonedLifesteal,
    'the Engine must execute Final Sentence lifesteal against both target states');
  assert.ok(cleanResult.damage.target.dealt > 0 && poisonedResult.damage.target.dealt > 0,
    'both Final Sentence Engine fixtures must deal positive primary damage');
  assert.ok(Math.abs(cleanLifesteal.input / cleanResult.damage.target.dealt - 0.10) < 1e-9,
    'an unpoisoned target must use the Engine Final Sentence 10% lifesteal rate');
  assert.ok(Math.abs(poisonedLifesteal.input / poisonedResult.damage.target.dealt - 0.20) < 1e-9,
    'a poisoned target must use the Engine Final Sentence 20% lifesteal rate');
}

// Black Sky Volley has an all-opponent Rain multiplier, not a selected-target
// Poison damage bonus. Its target choice must remain the R376 baseline even
// when one candidate is poisoned; the Engine applies Rain independently to
// every living opponent.
{
  const targetOrders = [
    targetRows,
    targetRows.slice().reverse()
  ];
  for (const rows of targetOrders) {
    const baseline = makeR376Control('Black Sky Volley', 'Archer');
    const r384 = makeR384Policy('Black Sky Volley', 'Archer').policy;
    const baselineInput = makeInput('Black Sky Volley', rows, 'Archer');
    const r384Input = makeInput('Black Sky Volley', rows, 'Archer');
    const baselineHandle = baseline.selectAction(baselineInput);
    const r384Handle = r384.selectAction(r384Input);
    assert.equal(r384Handle, baselineHandle,
      'Black Sky Volley must retain the R376 target choice because its Poison Rain multiplier applies to all living opponents');
    const baselineTarget = baselineInput.candidates[
      Number(baselineHandle.slice('candidate:'.length))
    ].target;
    const r384Target = r384Input.candidates[
      Number(r384Handle.slice('candidate:'.length))
    ].target;
    assert.equal(r384Target, baselineTarget);
  }
}

// Crit-only Poison riders require a known effective crit path. A skill's
// canonical critChanceBonus is part of the Engine formula, so Final Wish and
// Piercing Starshot can exploit their Poison crit rider when base actor crit
// chance is known zero. A missing base chance is still unresolved.
{
  const zeroCritInput = makeInput('Killer Instinct', targetRows, 'Assassin', 0);
  const finalWishSkillCritInput = makeInput('Final Wish', targetRows, 'Assassin', 0);
  const piercingStarshotSkillCritInput = makeInput('Piercing Starshot', targetRows, 'Archer', 0);
  const unknownCritInput = makeInput('Final Wish', targetRows, 'Assassin', null);
  const directRiderZeroCritInput = makeInput('Venom Rend', targetRows, 'Assassin', 0);

  assertSelectedLegalTarget(makeR384Policy('Killer Instinct').policy, zeroCritInput,
    'candidate:0',
    'Killer Instinct must retain baseline when actor base crit chance is known zero and the skill adds no chance');
  assertSelectedLegalTarget(makeR384Policy('Final Wish').policy, finalWishSkillCritInput,
    'candidate:1',
    'Final Wish must count its canonical +0.25 skill crit chance when actor base crit chance is zero');
  assertSelectedLegalTarget(makeR384Policy('Piercing Starshot').policy, piercingStarshotSkillCritInput,
    'candidate:1',
    'Piercing Starshot must count its canonical +0.35 skill crit chance when actor base crit chance is zero');
  assertSelectedLegalTarget(makeR384Policy('Final Wish').policy, unknownCritInput,
    'candidate:0',
    'a crit-only poisoned-target rider must not activate when actor base crit chance is unknown');
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, directRiderZeroCritInput,
    'candidate:1',
    'a direct canonical poisoned-target damage rider does not depend on critical chance');
}

// The Engine applies active crit_chance multipliers and crit_chance_add
// effects after base+skill chance. Their multipliers are omitted from the
// actor-observable effect projection, so R384 must not infer a positive crit
// path when any actor timed effect is active.
{
  const additiveSuppression = makeInput('Final Wish', targetRows, 'Assassin', 0.05, [
    { key: 'crit_chance_add', multiplier: -0.30, turns: 2, source: 'synthetic' }
  ]);
  const multiplicativeSuppression = makeInput('Final Wish', targetRows, 'Assassin', 0.05, [
    { key: 'crit_chance', multiplier: 0, turns: 2, source: 'synthetic' }
  ]);
  const directPoisonWithCritSuppression = makeInput('Venom Rend', targetRows, 'Assassin', 0, [
    { key: 'crit_chance', multiplier: 0, turns: 2, source: 'synthetic' }
  ]);

  assertSelectedLegalTarget(makeR384Policy('Final Wish').policy, additiveSuppression,
    'candidate:0',
    'unresolved active additive crit modifiers must prevent crit-only Poison target preference');
  assertSelectedLegalTarget(makeR384Policy('Final Wish').policy, multiplicativeSuppression,
    'candidate:0',
    'unresolved active multiplicative crit modifiers must prevent crit-only Poison target preference');
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, directPoisonWithCritSuppression,
    'candidate:1',
    'direct target-specific Poison damage remains valid regardless of crit modifiers');
}

// Poison state is known from either supported public representation. The
// duration and compatibility boolean, when both exist, must agree.
{
  const durationOnly = makeInput('Venom Rend', [
    { id: 'r384-duration-clear', hp: 10, poisonTurns: 0 },
    { id: 'r384-duration-active', hp: 80, poisonTurns: 2 }
  ]);
  const flagOnly = makeInput('Venom Rend', [
    { id: 'r384-flag-clear', hp: 10, poisoned: false },
    { id: 'r384-flag-active', hp: 80, poisoned: true }
  ]);
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, durationOnly,
    'candidate:1', 'a consistent own-data Poison duration may establish known active Poison');
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, flagOnly,
    'candidate:1', 'a consistent own-data Poison boolean may establish known active Poison');
}

// When every legal target is known unpoisoned, a Poison-rider skill must
// retain the underlying R376 target distribution rather than invent a synergy.
{
  const noPoisonInput = makeInput('Venom Rend', [
    { id: 'r384-no-poison-low-hp', hp: 10, poisonTurns: 0, poisoned: false },
    { id: 'r384-no-poison-high-hp', hp: 80, poisonTurns: 0, poisoned: false }
  ]);
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, noPoisonInput,
    'candidate:0',
    'a canonical Poison rider must not change target choice when no legal target is poisoned');
}

// Unknown or contradictory status anywhere in the candidate set disables the
// synergy filter. It is never interpreted as a confirmed unpoisoned target.
{
  const unknown = makeInput('Venom Rend', [
    { id: 'r384-known-clear', hp: 10, poisonTurns: 0, poisoned: false },
    { id: 'r384-unknown', hp: 80 }
  ]);
  const contradictory = makeInput('Venom Rend', [
    { id: 'r384-consistent-clear', hp: 10, poisonTurns: 0, poisoned: false },
    { id: 'r384-conflicting', hp: 80, poisonTurns: 0, poisoned: true }
  ]);
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, unknown,
    'candidate:0', 'unknown Poison state must preserve the existing target policy rather than assume a bonus');
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, contradictory,
    'candidate:0', 'contradictory Poison duration/boolean state must remain unresolved');
}

// An unknown legal target remains part of the completeness check even when
// the existing Taunt preference later removes it from the policy candidate
// subset. Otherwise a known poisoned Taunt target could incorrectly outrank a
// lower-HP known-unpoisoned Taunt target using an incomplete legal-state view.
{
  const input = makeInput('Venom Rend', [
    {
      id: 'r384-known-clear-taunted',
      hp: 10,
      poisonTurns: 0,
      poisoned: false,
      tauntTurnsRemaining: 1
    },
    {
      id: 'r384-known-poisoned-taunted',
      hp: 80,
      poisonTurns: 2,
      poisoned: true,
      tauntTurnsRemaining: 1
    },
    {
      id: 'r384-unknown-not-taunted',
      hp: 60,
      tauntTurnsRemaining: 0
    }
  ]);
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, input,
    'candidate:0',
    'an unknown legal target excluded by Taunt must still prevent the R384 Poison filter from narrowing known Taunt candidates');
}

// A current Engine-legal target that is absent from the observation is
// still an unresolved member of the legal set. It may not be dropped from
// the R384 completeness gate just because the legacy ranker cannot score it.
{
  const completeInput = makeInput('Venom Rend', [
    { id: 'r384-observed-clear', hp: 10, poisonTurns: 0, poisoned: false },
    { id: 'r384-observed-poisoned', hp: 80, poisonTurns: 2, poisoned: true },
    { id: 'r384-legal-target-unobserved', hp: 60 }
  ]);
  const missingRef = completeInput.candidates[2].target;
  const incompleteObservationInput = {
    ...completeInput,
    observation: {
      ...completeInput.observation,
      units: completeInput.observation.units.filter(unit => unit.ref !== missingRef)
    }
  };
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, incompleteObservationInput,
    'candidate:0',
    'an Engine-legal target missing from the observation must prevent Poison synergy narrowing');
}

// The same policy configuration does not change skills whose canonical rider
// catalog has no poisoned-target bonus.
{
  const input = makeInput('Slash', targetRows);
  const policy = makeR384Policy('Slash').policy;
  assertSelectedLegalTarget(policy, input, 'candidate:0',
    'R384 must not apply poison synergy to a skill without a canonical poisoned-target rider');
}

// Accessor-backed poison status is never evaluated or promoted into a known
// target feature. With incomplete status evidence, baseline selection remains.
{
  const accessorRow = { id: 'r384-accessor-poison', hp: 80, poisonedAccessor: true };
  const input = makeInput('Venom Rend', [
    { id: 'r384-accessor-control', hp: 10, poisonTurns: 0, poisoned: false },
    accessorRow
  ]);
  assertSelectedLegalTarget(makeR384Policy('Venom Rend').policy, input,
    'candidate:0', 'accessor-backed poison status must not activate the R384 preference');
  assert.equal(accessorRow.poisonedGetterCalls || 0, 0,
    'the observation boundary and R384 selector must never invoke a poison status getter');
}

// The versioned family cannot silently disable or rename its defining rule.
assert.equal(typeof Ensemble.createR384PoisonSynergyPolicyDescriptor, 'function',
  'R384 must be constructible through the maintained R824 Ensemble API');
assert.throws(() => Ensemble.createR384PoisonSynergyPolicyDescriptor({
  id: 'r384-unsupported-version-option',
  version: 'r384-custom'
}), error => error?.code === 'R824_POLICY_DESCRIPTOR_OPTIONS_INVALID',
'the Ensemble boundary must reject caller overrides of the version-pinned R384 identity');

assert.throws(() => GameAI.createR384PoisonSynergyPolicyDescriptor({
  id: 'r384-version-override',
  version: 'r384-custom'
}), error => error?.code === 'R384_POLICY_VERSION_MISMATCH');
assert.throws(() => Ensemble.createR384PoisonSynergyPolicyDescriptor({
  id: 'r384-disabled',
  configuration: { poisonedTargetSynergyPreference: false }
}), error => error?.code === 'R384_POISON_SYNERGY_CONFIGURATION_INVALID');

assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r376-unversioned-poison-synergy',
  configuration: { poisonedTargetSynergyPreference: true }
}), error => error?.code === 'R384_POLICY_VERSION_MISMATCH',
'the generic R376 factory must not enable R384 behavior under an R376/default version');

assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r384-version-disabled',
  version: GameAI.R384_POISON_SYNERGY_POLICY_VERSION,
  configuration: { poisonedTargetSynergyPreference: false }
}), error => error?.code === 'R384_POLICY_VERSION_MISMATCH',
'the pinned R384 version must not be used with its defining preference disabled');


// End-to-end R824 integration: both policies receive the same own root
// candidate and the same two source-state worlds. The only policy delta is
// the R384 rider-conditioned target preference used on the Assassin response.
{
  const ROOT_ID = 'r824-r384-owner-root';
  const ENEMY_ID = 'r824-r384-assassin-responder';
  const FRONT_ID = 'r824-r384-front-unpoisoned';
  const LOW_HP_ID = 'r824-r384-low-hp-unpoisoned';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R384 poison-synergy world; not observed opponent behavior or source-backed legality evidence';

  function makeR384Combatant({ id, side, className, position, hp, attackCore, attackEquipment = 0 }) {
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
      advancedResourceName: className === 'Assassin' ? 'Speed Energy' : 'Oath',
      resource: 100,
      resourceMax: 100,
      armorPenBuff: 0,
      attackCore,
      attackEquipment,
      petAttackContribution: 0,
      defenseCore: 5,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      poisonTurns: 0,
      poisoned: false
    });
    unit.position = position;
    unit.poisonTurns = 0;
    unit.poisoned = false;
    return unit;
  }

  function makeR384Scenario(scenarioId, enemyAttackEquipment) {
    const initialState = [
      makeR384Combatant({
        id: ROOT_ID, side: 'ally', className: 'Paladin', position: 2,
        hp: 100000, attackCore: 8000
      }),
      makeR384Combatant({
        id: ENEMY_ID, side: 'enemy', className: 'Assassin', position: 1,
        hp: 26000, attackCore: 3000, attackEquipment: enemyAttackEquipment
      }),
      makeR384Combatant({
        id: FRONT_ID, side: 'ally', className: 'Paladin', position: 1,
        hp: 1, attackCore: 100
      }),
      makeR384Combatant({
        id: LOW_HP_ID, side: 'ally', className: 'Paladin', position: 3,
        hp: 10000, attackCore: 100
      })
    ];
    const poisonedRoot = initialState.find(unit => String(unit.id) === ROOT_ID);
    poisonedRoot.poisonTurns = 3;
    poisonedRoot.poisoned = true;
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 82471 + enemyAttackEquipment,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENEMY_ID, FRONT_ID, LOW_HP_ID],
      initialStateCluster: 'r824-r384-poison-synergy',
      syntheticOnly: true,
      initialState
    };
  }

  const scenarios = [
    makeR384Scenario('r824-r384-poison-standard', 0),
    makeR384Scenario('r824-r384-poison-equipped-world', 200)
  ];

  function legalActionsProvider(roster, currentActorId) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R384 fixture received an unknown Engine actor');
    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && unit.side !== actor.side
        && unit.alive === true
        && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const activeSkills = String(currentActorId) === ROOT_ID
      ? ['Slash']
      : String(currentActorId) === ENEMY_ID
        ? ['Venom Rend']
        : ['Slash'];
    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !activeSkills.includes(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: 'r824_r384_fixture_inventory_exclusion',
        reason: 'The synthetic fixture exposes only its explicitly declared response slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_r384_fixture_native_action_exclusion',
      reason: 'This focused fixture declares attack actions only.',
      evidence: FIXTURE_EVIDENCE
    }));
    const actions = [];
    for (const skillName of activeSkills) {
      const skill = SkillRules.getSkill(skillName);
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: 'r824-r384:' + currentActorId + ':' + skillName + ':' + targetId,
          actorId: String(currentActorId),
          skill: skillName,
          kind: 'atk',
          targetId,
          turnBonus: 1
        };
        if (skill.cost > 0) {
          action.tokenTransition = {
            cost: skill.cost,
            gain: 0,
            max: actor.tokensMax,
            costPhase: 'after_action',
            gainPhase: 'after_action',
            gainOnlyIfActorAlive: true
          };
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
    id: 'r824-r384-synthetic-legal-action-provider',
    version: 'v1',
    configSha256: runner.hashJson({
      root: 'Slash',
      opponent: 'Venom Rend',
      opponentCost: SkillRules.getSkill('Venom Rend').cost,
      targetIds: [ROOT_ID, FRONT_ID, LOW_HP_ID]
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r384-synthetic-poison-state-worlds',
    version: 'v1',
    configSha256: DIGEST('8'),
    sourceSha256: DIGEST('9')
  };
  const baseline = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-venom-target-control',
    version: 'r376-r384-control-v1',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Venom Rend'], targetType: 'st_low' }
  });
  const synergy = Ensemble.createR384PoisonSynergyPolicyDescriptor({
    id: 'r824-r384-venom-poison-synergy',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Venom Rend'], targetType: 'st_low' }
  });

  const comparisons = [];
  const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    runner.runCounterfactualActionComparison = function captureR384Comparison(args) {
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
        evidenceRef: 'fixture://r824-r384/world-' + String(index + 1),
        evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
      })),
      opponentPolicies: [baseline, synergy],
      legalActionsProvider,
      verifiedRootLegalActions: rootCandidates,
      verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity,
      worldInventory: { complete: false },
      continuationPolicy: 'material_baseline',
      horizonPlies: 32,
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
  }, 'R824 R384 Engine cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
  assert.equal(evaluation.evaluation.worldCells.length, 4);
  assert.equal(comparisons.length, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.omittedCellReceiptCount, 0);

  const comparisonByCell = new Map(comparisons.map(row =>
    [row.scenarioId + '|' + row.policyId, row.comparison]
  ));
  for (const cell of evaluation.evaluation.worldCells) {
    const scenario = scenarios.find(row => row.scenarioId === cell.worldId
      || (cell.worldId.includes('standard') && row === scenarios[0])
      || (cell.worldId.includes('equipped') && row === scenarios[1]));
    assert.ok(scenario, 'each R384 world-policy cell must retain its exact starting scenario');
    const comparison = comparisonByCell.get(
      scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
    );
    assert.ok(comparison, 'every R384 world-policy cell must retain its Engine trace');
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, 1);
    const firstResponse = comparison.traces[0].events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_ID
    );
    assert.ok(firstResponse, 'the simulated Assassin must execute its legal Venom Rend response');
    assert.equal(firstResponse.skill, 'Venom Rend');
    const expectedTarget = cell.opponentPolicyIdentity.id === synergy.id ? ROOT_ID : FRONT_ID;
    assert.equal(firstResponse.targetId, expectedTarget,
      'both worlds retain the same poisoned controlled-side target; only R384 uses the canonical rider to prefer it over the low-HP unpoisoned target');
    if (expectedTarget === ROOT_ID) {
      const before = firstResponse.stateBeforeSnapshot.find(unit => String(unit.id) === ROOT_ID);
      assert.ok(before && before.poisonTurns > 0 && before.poisoned === true,
        'the R384 target choice must be supported by same-world, same-decision public Poison state');
    }
    assert.equal(cell.candidateOutcomes[0].candidateHandle, 'candidate:0');
    assert.equal(cell.candidateOutcomes[0].complete, true);
    assert.equal(cell.candidateOutcomes[0].terminal, true);
    const receipt = cell.candidateOutcomes[0].continuationReceipt;
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(receipt));
    assert.equal(receipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);
  }
}

console.log(
  'R384 Poison-target synergy passed: Venom Rend target-specific Poison damage, Final Sentence poisoned-target lifesteal, and supported crit-only Poison riders prefer only consistently known poisoned targets; Black Sky Volley all-target Rain retains baseline targeting; unknown and contradictory states retain baseline behavior. Simulator assumption only.'
);
