'use strict';

require('../scripts/test-support/register-source-loader.cjs');
global.__nativeRequire = require;
global.nativeRequire = require;
const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = global.__require('src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const SkillRules = global.__require('src/core/skill_rules.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');

const OWNER_ID = 'r386-shield-synergy-owner';
const POLICY_SEED = 38601;
const R388_POLICY_SEED = 38801;
const BASELINE_VERSION = 'r376-r386-shield-control-v1';
const SHIELDED_ROWS = [
  { id: 'r386-low-hp-unshielded', hp: 100, shield: 0 },
  { id: 'r386-high-hp-shielded', hp: 800, shield: 500 }
];

function makeInput(skillName, rows, actorClass = 'Grand Mage') {
  const actor = {
    id: OWNER_ID, side: 'ally', class: actorClass, position: 1,
    hp: 100000, maxHP: 100000, shield: 0, alive: true,
    tokens: 100, tokensMax: 100, resource: 100, resourceMax: 100, effects: []
  };
  const roster = [actor];
  const legalActions = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const target = {
      id: row.id, side: 'enemy', class: 'Warrior', position: index + 1,
      hp: row.hp, alive: true
    };
    if (row.maxHPMissing !== true) {
      if (row.maxHPNonEnumerable === true) Object.defineProperty(target, 'maxHP', {
        value: row.maxHPValue, enumerable: false, configurable: true
      });
      else if (row.maxHPAccessor === true) Object.defineProperty(target, 'maxHP', {
        enumerable: true, configurable: true, get() {
          row.maxHPGetterCalls = (row.maxHPGetterCalls || 0) + 1;
          return row.maxHPValue;
        }
      });
      else target.maxHP = Object.prototype.hasOwnProperty.call(row, 'maxHP') ? row.maxHP : 1000;
    }
    if (Object.prototype.hasOwnProperty.call(row, 'shield')) target.shield = row.shield;
    else if (row.shieldNonEnumerable === true) Object.defineProperty(target, 'shield', {
      value: row.shieldValue, enumerable: false, configurable: true
    });
    else if (row.shieldAccessor === true) Object.defineProperty(target, 'shield', {
      enumerable: true, configurable: true, get() {
        row.shieldGetterCalls = (row.shieldGetterCalls || 0) + 1;
        return row.shieldValue;
      }
    });
    if (row.poisonTurnsNonEnumerable === true) Object.defineProperty(target, 'poisonTurns', {
      value: row.poisonTurnsValue, enumerable: false, configurable: true
    });
    else if (row.poisonTurnsAccessor === true) Object.defineProperty(target, 'poisonTurns', {
      enumerable: true, configurable: true, get() {
        row.poisonTurnsGetterCalls = (row.poisonTurnsGetterCalls || 0) + 1;
        return row.poisonTurnsValue;
      }
    });
    else if (Object.prototype.hasOwnProperty.call(row, 'poisonTurns')) target.poisonTurns = row.poisonTurns;

    if (row.poisonedNonEnumerable === true) Object.defineProperty(target, 'poisoned', {
      value: row.poisonedValue, enumerable: false, configurable: true
    });
    else if (row.poisonedAccessor === true) Object.defineProperty(target, 'poisoned', {
      enumerable: true, configurable: true, get() {
        row.poisonedGetterCalls = (row.poisonedGetterCalls || 0) + 1;
        return row.poisonedValue;
      }
    });
    else if (Object.prototype.hasOwnProperty.call(row, 'poisoned')) target.poisoned = row.poisoned;
    roster.push(target);
    legalActions.push({
      actionId: 'r386:' + skillName + ':' + row.id,
      actorId: OWNER_ID,
      skill: skillName,
      kind: 'atk',
      targetId: row.id
    });
  }
  return StrategicObservation.buildActorObservableSelectorInput({
    roster, actorId: OWNER_ID, legalActions, perspectiveSide: 'ally', ply: 6
  });
}

function makeR376Control(skillName, seed = POLICY_SEED) {
  return GameAI.createGameAiBehaviorPolicy({
    id: 'r386-r376-control-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    version: BASELINE_VERSION,
    seed,
    defaultProfile: { rotationSlots: [skillName], targetType: 'st_low' }
  });
}

function makeR386Policy(skillName) {
  const descriptor = Ensemble.createR386ShieldSynergyPolicyDescriptor({
    id: 'r386-shield-synergy-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: [skillName], targetType: 'st_low' }
  });
  assert.equal(descriptor.version, GameAI.R386_SHIELD_SYNERGY_POLICY_VERSION);
  assert.match(descriptor.configSha256, /^[a-f0-9]{64}$/);
  return descriptor.createPolicy();
}

function makeR388Policy(skillName) {
  const descriptor = Ensemble.createR388MaxHpRiderValuePolicyDescriptor({
    id: 'r388-max-hp-rider-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    seed: R388_POLICY_SEED,
    defaultProfile: { rotationSlots: [skillName], targetType: 'st_low' }
  });
  assert.equal(descriptor.version, GameAI.R388_MAX_HP_RIDER_VALUE_POLICY_VERSION);
  assert.match(descriptor.configSha256, /^[a-f0-9]{64}$/);
  return descriptor.createPolicy();
}

function assertR388MatchesR376Baseline(skillName, rows, message, actorClass = 'Assassin') {
  // R388 and its R376 fallback must consume the same seeded policy stream.
  // The st_low selector intentionally explores occasionally; comparing two
  // different seeds makes a fallback test nondeterministic and can report a
  // false positive even when R388 correctly skips its rider preference.
  const baselineInput = makeInput(skillName, rows, actorClass);
  const r388Input = makeInput(skillName, rows, actorClass);
  const baselineHandle = makeR376Control(skillName, R388_POLICY_SEED).selectAction(baselineInput);
  const r388Handle = makeR388Policy(skillName).selectAction(r388Input);
  assert.ok(baselineInput.candidates.some(candidate => candidate.handle === baselineHandle),
    'R376 matched-seed baseline must return a legal candidate handle');
  assert.ok(r388Input.candidates.some(candidate => candidate.handle === r388Handle),
    'R388 must return a legal candidate handle');
  assert.equal(r388Handle, baselineHandle, message);
  return { input: r388Input, selectedHandle: r388Handle, baselineHandle };
}

function assertSelected(policy, input, expectedHandle, message) {
  const selectedHandle = policy.selectAction(input);
  assert.ok(input.candidates.some(candidate => candidate.handle === selectedHandle),
    'R386 must return a handle from the exact Engine-projected legal candidate set');
  assert.equal(selectedHandle, expectedHandle, message);
  return input.candidates[Number(selectedHandle.slice('candidate:'.length))];
}

// Mana Collapse has a canonical target-conditional shield damage rider.
// R376 retains its existing low-HP preference; R386 uses the known shielded
// target without changing legal candidates or the Engine mechanic.
{
  const baselineInput = makeInput('Mana Collapse', SHIELDED_ROWS);
  const shieldInput = makeInput('Mana Collapse', SHIELDED_ROWS);
  const baselineTarget = assertSelected(
    makeR376Control('Mana Collapse'), baselineInput, 'candidate:0',
    'R376 baseline retains its low-HP target choice'
  );
  const shieldTarget = assertSelected(
    makeR386Policy('Mana Collapse'), shieldInput, 'candidate:1',
    'R386 prefers the known-shielded legal target for Mana Collapse'
  );
  assert.equal(shieldTarget.target, shieldInput.observation.units[2].ref);
  assert.notEqual(shieldTarget.target, baselineTarget.target);
  assert.equal(GameAI.getSkill('Mana Collapse')?.riders?.damageVsShieldMultiplier, 1.35,
    'the policy is qualified by the canonical Engine rider');
}

// Venom Rend's Engine rider is exact: maxHP times targetMaxHpDamage,
// doubled by poisonedTargetMaxHpDamage when the explicit Poison clock is active.
// R388 ranks only this named rider component, not total post-modifier damage.
{
  const rows = [
    { id: 'r388-small-max-hp-clear', hp: 10, maxHP: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-large-max-hp-poisoned', hp: 800, maxHP: 2000, poisonTurns: 2, poisoned: true }
  ];
  const baselineInput = makeInput('Venom Rend', rows, 'Assassin');
  const riderInput = makeInput('Venom Rend', rows, 'Assassin');
  const baselineTarget = assertSelected(
    makeR376Control('Venom Rend'), baselineInput, 'candidate:0',
    'R376 baseline retains its low-HP target choice for Venom Rend'
  );
  const riderTarget = assertSelected(
    makeR388Policy('Venom Rend'), riderInput, 'candidate:1',
    'R388 selects the target with the larger known maxHP rider component'
  );
  assert.equal(riderTarget.target, riderInput.observation.units[2].ref);
  assert.notEqual(riderTarget.target, baselineTarget.target);
  assert.equal(GameAI.getSkill('Venom Rend')?.riders?.targetMaxHpDamage, 0.03);
  assert.equal(GameAI.getSkill('Venom Rend')?.riders?.poisonedTargetMaxHpDamage, 0.06);
  const description = makeR388Policy('Venom Rend').describe();
  assert.equal(description.policyFamily, 'r388_max_hp_rider_target_value');
  assert.match(description.maxHpRiderTargetPreference, /largest_known_maxHP_times_the_canonical_poison_conditioned/);
  assert.match(description.maxHpRiderTargetQualification, /not_total_expected_damage_after_other_target_modifiers/);
}

// R388 is restricted to skills with an explicit positive targetMaxHpDamage rate.
{
  const result = assertR388MatchesR376Baseline('Slash', [
    { id: 'r388-no-rider-low-hp', hp: 10, maxHP: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-no-rider-high-hp', hp: 800, maxHP: 2000, poisonTurns: 0, poisoned: false }
  ], 'R388 does not apply maxHP ranking to a skill without the Engine rider');
}

// Every current legal target must have exact own-data maxHP and consistent
// public Poison state. Unknown/invalid fields fail closed rather than defaulting.
for (const [label, rows] of [
  ['missing maxHP', [
    { id: 'r388-missing-max-hp', hp: 10, maxHPMissing: true, poisonTurns: 0, poisoned: false },
    { id: 'r388-known-max-hp-a', hp: 800, maxHP: 2000, poisonTurns: 0, poisoned: false }
  ]],
  ['malformed maxHP', [
    { id: 'r388-malformed-max-hp', hp: 10, maxHP: '1000', poisonTurns: 0, poisoned: false },
    { id: 'r388-known-max-hp-b', hp: 800, maxHP: 2000, poisonTurns: 0, poisoned: false }
  ]],
  ['non-enumerable maxHP', [
    { id: 'r388-hidden-max-hp', hp: 10, maxHPNonEnumerable: true, maxHPValue: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-known-max-hp-c', hp: 800, maxHP: 2000, poisonTurns: 0, poisoned: false }
  ]],
  ['missing Poison state', [
    { id: 'r388-known-clear', hp: 10, maxHP: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-unknown-poison', hp: 800, maxHP: 2000 }
  ]],
  ['contradictory Poison state', [
    { id: 'r388-known-clear-2', hp: 10, maxHP: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-conflicting-poison', hp: 800, maxHP: 2000, poisonTurns: 0, poisoned: true }
  ]],
  ['malformed Poison turn counter', [
    { id: 'r388-known-clear-3', hp: 10, maxHP: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-malformed-poison-turns', hp: 800, maxHP: 2000, poisonTurns: '2', poisoned: true }
  ]],
  ['malformed legacy Poison flag', [
    { id: 'r388-known-clear-4', hp: 10, maxHP: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-malformed-poison-flag', hp: 800, maxHP: 2000, poisonTurns: 2, poisoned: 'true' }
  ]],
  ['non-enumerable Poison turn counter', [
    { id: 'r388-known-clear-5', hp: 10, maxHP: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-hidden-poison-turns', hp: 800, maxHP: 2000, poisonTurnsNonEnumerable: true, poisonTurnsValue: 2, poisoned: true }
  ]],
  ['non-enumerable legacy Poison flag', [
    { id: 'r388-known-clear-6', hp: 10, maxHP: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-hidden-poison-flag', hp: 800, maxHP: 2000, poisonTurns: 2, poisonedNonEnumerable: true, poisonedValue: true }
  ]]
]) {
  const fallback = assertR388MatchesR376Baseline('Venom Rend', rows,
    'R388 ' + label + ' preserves matched-seed baseline targeting');
  if (label === 'malformed Poison turn counter') {
    const malformedTarget = fallback.input.observation.units.find(unit =>
      unit.ref === fallback.input.candidates[1].target).public;
    assert.equal(Object.hasOwn(malformedTarget, 'poisonTurns'), false,
      'the malformed counter remains withheld from policy values');
    assert.equal(malformedTarget.poisonStatusKnownness.poisonTurns, 'nonempty_string',
      'the projection preserves why the malformed counter was withheld');
  } else if (label === 'non-enumerable Poison turn counter') {
    const hiddenTarget = fallback.input.observation.units.find(unit =>
      unit.ref === fallback.input.candidates[1].target).public;
    assert.equal(Object.hasOwn(hiddenTarget, 'poisonTurns'), false,
      'the non-enumerable counter remains withheld from policy values');
    assert.equal(hiddenTarget.poisonStatusKnownness.poisonTurns, 'non_enumerable',
      'the projection does not promote a hidden counter into an absent/legacy field');
  }
}
{
  const rows = [
    { id: 'r388-accessor-max-hp', hp: 10, maxHPAccessor: true, maxHPValue: 1000, poisonTurns: 0, poisoned: false },
    { id: 'r388-known-max-hp-d', hp: 800, maxHP: 2000, poisonTurns: 0, poisoned: false }
  ];
  assertR388MatchesR376Baseline('Venom Rend', rows,
    'R388 accessor-backed maxHP cannot establish a rider preference');
  assert.equal(rows[0].maxHPGetterCalls || 0, 0, 'the R388 maxHP getter must never execute');
}

// Neither the Poison turn counter nor the legacy boolean may be read through
// an accessor while establishing an R388 target-value preference. An
// enumerable own-data twin cannot make the accessor-backed field irrelevant:
// Engine.inspectPoisonStatus rejects either accessor at the same boundary.
for (const [label, rows] of [
  ['Poison turn-counter accessor', [
    { id: 'r388-accessor-poison-turns', hp: 10, maxHP: 1000,
      poisonTurnsAccessor: true, poisonTurnsValue: 2, poisoned: true },
    { id: 'r388-known-clear-7', hp: 800, maxHP: 2000, poisonTurns: 0, poisoned: false }
  ]],
  ['legacy Poison-flag accessor', [
    { id: 'r388-accessor-poison-flag', hp: 10, maxHP: 1000,
      poisonTurns: 2, poisonedAccessor: true, poisonedValue: true },
    { id: 'r388-known-clear-8', hp: 800, maxHP: 2000, poisonTurns: 0, poisoned: false }
  ]]
]) {
  assertR388MatchesR376Baseline('Venom Rend', rows,
    label + ' must preserve matched-seed baseline targeting');
  assert.equal(rows[0].poisonTurnsGetterCalls || 0, 0,
    label + ': poisonTurns getter must never execute');
  assert.equal(rows[0].poisonedGetterCalls || 0, 0,
    label + ': poisoned getter must never execute');
}

// Skills without the selected-defender shield rider preserve R376 targeting.
{
  const input = makeInput('Slash', SHIELDED_ROWS);
  assertSelected(makeR386Policy('Slash'), input, 'candidate:0',
    'shield state does not change target choice for a skill without the Engine rider');
}

// An unknown shield on any current legal target disables this decision's
// preference. Unknown, malformed and non-enumerable are not treated as zero.
for (const [label, rows] of [
  ['missing shield', [
    { id: 'r386-unknown-shield', hp: 10 },
    { id: 'r386-known-shield-a', hp: 800, shield: 500 }
  ]],
  ['malformed shield', [
    { id: 'r386-malformed-shield', hp: 10, shield: '500' },
    { id: 'r386-known-shield-b', hp: 800, shield: 500 }
  ]],
  ['non-enumerable shield', [
    { id: 'r386-hidden-shield', hp: 10, shieldNonEnumerable: true, shieldValue: 0 },
    { id: 'r386-known-shield-c', hp: 800, shield: 500 }
  ]]
]) {
  const input = makeInput('Mana Collapse', rows);
  assertSelected(makeR386Policy('Mana Collapse'), input, 'candidate:0',
    label + ': unresolved legal-target shield state preserves baseline targeting');
}

// Accessor-backed shield is not read by the projection or selector.
{
  const rows = [
    { id: 'r386-accessor-shield', hp: 10, shieldAccessor: true, shieldValue: 0 },
    { id: 'r386-known-shield-d', hp: 800, shield: 500 }
  ];
  const input = makeInput('Mana Collapse', rows);
  assertSelected(makeR386Policy('Mana Collapse'), input, 'candidate:0',
    'accessor-backed shield cannot establish a target preference');
  assert.equal(rows[0].shieldGetterCalls || 0, 0, 'the shield getter must never execute');
}

function resolveManaCollapse(targetShield, seed) {
  const attacker = api.effects.makeCombatant({
    id: 'r386-mana-collapse-actor-' + seed, side: 'ally', class: 'Grand Mage',
    position: 1, hp: 100000, maxHP: 100000, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Mana',
    resource: 100, resourceMax: 100, attackCore: 1200, attackEquipment: 0,
    defenseCore: 100, defenseEquipment: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0
  });
  const defender = api.effects.makeCombatant({
    id: 'r386-mana-collapse-target-' + seed, side: 'enemy', class: 'Warrior',
    position: 1, hp: 100000, maxHP: 100000, shield: targetShield,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
    resource: 100, resourceMax: 100, attackCore: 100, attackEquipment: 0,
    defenseCore: 100, defenseEquipment: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0
  });
  return api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Mana Collapse' },
    eventKey: 'r386-mana-collapse-' + seed, rng: new api.triggers.RandomStream(seed),
    combatants: [attacker, defender], procConfig: [], riderOutcomes: {},
    resourceTransition: null
  });
}

const unshieldedEngine = resolveManaCollapse(0, 38641);
const shieldedEngine = resolveManaCollapse(80000, 38642);
assert.equal(unshieldedEngine.skillRiders.skillRiderMultiplier, 1);
assert.equal(shieldedEngine.skillRiders.skillRiderMultiplier, 1.35,
  'the Engine applies Mana Collapse 1.35 only against a shielded selected defender');

function resolveVenomRend(targetMaxHP, poisonTurns, seed) {
  const attacker = api.effects.makeCombatant({
    id: 'r388-venom-rend-actor-' + seed, side: 'ally', class: 'Assassin',
    position: 1, hp: 100000, maxHP: 100000, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Speed Energy',
    resource: 100, resourceMax: 100, attackCore: 1200, attackEquipment: 0,
    defenseCore: 100, defenseEquipment: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0
  });
  const defender = api.effects.makeCombatant({
    id: 'r388-venom-rend-target-' + seed, side: 'enemy', class: 'Warrior',
    position: 1, hp: targetMaxHP, maxHP: targetMaxHP, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
    resource: 100, resourceMax: 100, poisonTurns, poisoned: poisonTurns > 0,
    attackCore: 100, attackEquipment: 0, defenseCore: 100, defenseEquipment: 0,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0
  });
  return api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Venom Rend' },
    eventKey: 'r388-venom-rend-' + seed, rng: new api.triggers.RandomStream(seed),
    combatants: [attacker, defender], procConfig: [], riderOutcomes: {},
    resourceTransition: null
  });
}

const clearVenomRend = resolveVenomRend(1000, 0, 38841);
const poisonedVenomRend = resolveVenomRend(1000, 2, 38842);
assert.ok(clearVenomRend.base.targetAfterSkill > 30);
assert.ok(poisonedVenomRend.base.targetAfterSkill > 60);
assert.equal(poisonedVenomRend.base.targetAfterSkill - clearVenomRend.base.targetAfterSkill, 30,
  'with the same 1000 maxHP target and otherwise identical Engine fixture, Poison increases the exact Venom Rend rider from 30 to 60');

// R386 remains an independently pinned simulator policy, not a generic R376
// configuration switch.
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r376-unversioned-shield-synergy',
  configuration: { shieldAwareTargetPreference: true }
}), error => error?.code === 'R386_POLICY_VERSION_MISMATCH');
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r386-version-disabled',
  version: GameAI.R386_SHIELD_SYNERGY_POLICY_VERSION,
  configuration: { shieldAwareTargetPreference: false }
}), error => error?.code === 'R386_POLICY_VERSION_MISMATCH');
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r388-unversioned-max-hp-value',
  configuration: { maxHpRiderTargetPreference: true }
}), error => error?.code === 'R388_POLICY_VERSION_MISMATCH');
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r388-version-disabled',
  version: GameAI.R388_MAX_HP_RIDER_VALUE_POLICY_VERSION,
  configuration: { maxHpRiderTargetPreference: false }
}), error => error?.code === 'R388_POLICY_VERSION_MISMATCH');
assert.throws(() => Ensemble.createR388MaxHpRiderValuePolicyDescriptor({
  id: 'r388-disabled',
  configuration: { maxHpRiderTargetPreference: false }
}), error => error?.code === 'R388_MAX_HP_CONFIGURATION_INVALID');


// End-to-end R824 integration: R376 and R386 receive the same verified
// controlled-side root candidate and the same paired synthetic worlds. Only
// the simulator policy preference changes the selected Mana Collapse target.
{
  const ROOT_ID = 'r824-r386-owner-root';
  const ENEMY_ID = 'r824-r386-mage-responder';
  const SHIELDED_ID = 'r824-r386-shielded-defender';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R386 shield-synergy world; not observed opponent behavior or source-backed legality evidence';
  const DIGEST = value => runner.hashJson({ fixture: value });

  function makeR386Combatant({
    id, side, className, position, hp, maxHP, shield = 0,
    attackCore, attackEquipment = 0
  }) {
    const unit = api.effects.makeCombatant({
      id, side, class: className, position, hp, maxHP, shield,
      tokens: 40, tokensMax: 40,
      advancedResourceName: className === 'Grand Mage' ? 'Mana' : 'Oath',
      resource: 100, resourceMax: 100,
      // This deterministic fixture explicitly models the recovery input that
      // the Engine requires if repeated Mana Collapse casts cross the
      // pending-Chaos-Eruption threshold.
      chaosRecoveryRate: 1,
      armorPenBuff: 0, attackCore, attackEquipment,
      petAttackContribution: 0, defenseCore: 5, defenseEquipment: 0,
      petDefenseContribution: 0, petDefenseRaw: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1,
      evadeChance: 0, poisonTurns: 0, poisoned: false
    });
    unit.position = position;
    unit.poisonTurns = 0;
    unit.poisoned = false;
    return unit;
  }

  function makeR386Scenario(scenarioId, enemyAttackEquipment) {
    const initialState = [
      makeR386Combatant({
        id: ROOT_ID, side: 'ally', className: 'Paladin', position: 1,
        hp: 25000, maxHP: 100000, shield: 0, attackCore: 3000
      }),
      makeR386Combatant({
        id: ENEMY_ID, side: 'enemy', className: 'Grand Mage', position: 1,
        hp: 20000, maxHP: 20000, shield: 0,
        attackCore: 100, attackEquipment: enemyAttackEquipment
      }),
      makeR386Combatant({
        id: SHIELDED_ID, side: 'ally', className: 'Paladin', position: 2,
        hp: 80000, maxHP: 100000, shield: 500, attackCore: 3000
      })
    ];
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 82601 + enemyAttackEquipment,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENEMY_ID, SHIELDED_ID],
      initialStateCluster: 'r824-r386-shield-synergy',
      syntheticOnly: true,
      initialState
    };
  }

  const scenarios = [
    makeR386Scenario('r824-r386-shield-standard', 0),
    makeR386Scenario('r824-r386-shield-equipped-world', 200)
  ];

  function legalActionsProvider(roster, currentActorId) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R386 fixture received an unknown Engine actor');
    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && unit.side !== actor.side
        && unit.alive === true
        && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const manaCollapseCost = SkillRules.getSkill('Mana Collapse').cost;
    const activeSkills = String(currentActorId) === ROOT_ID
      ? ['Slash']
      : String(currentActorId) === ENEMY_ID
        ? [actor.tokens >= manaCollapseCost ? 'Mana Collapse' : 'Slash']
        : ['Slash'];
    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !activeSkills.includes(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: 'r824_r386_fixture_inventory_exclusion',
        reason: 'The synthetic fixture exposes only its explicitly declared response slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_r386_fixture_native_action_exclusion',
      reason: 'This focused fixture declares attack actions only.',
      evidence: FIXTURE_EVIDENCE
    }));
    const actions = [];
    for (const skillName of activeSkills) {
      const skill = SkillRules.getSkill(skillName);
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: 'r824-r386:' + currentActorId + ':' + skillName + ':' + targetId,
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
    id: 'r824-r386-synthetic-legal-action-provider',
    version: 'v1',
    configSha256: runner.hashJson({
      root: 'Slash',
      opponent: 'Mana Collapse',
      opponentCost: SkillRules.getSkill('Mana Collapse').cost,
      targetIds: [ROOT_ID, SHIELDED_ID]
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r386-synthetic-shield-state-worlds',
    version: 'v1',
    configSha256: DIGEST('c'),
    sourceSha256: DIGEST('d')
  };
  const baseline = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-mana-collapse-target-control',
    version: 'r376-r386-control-v1',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Mana Collapse'], targetType: 'st_low' }
  });
  const synergy = Ensemble.createR386ShieldSynergyPolicyDescriptor({
    id: 'r824-r386-mana-collapse-shield-synergy',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Mana Collapse'], targetType: 'st_low' }
  });

  // Frostfire's R244 knownness marker is provenance metadata, not a
  // controlled-side gameplay mutation. Paired worlds may disagree on this
  // quarantine tag while retaining identical ally combat state.
  const frostfireMetadataOnlyUnit = scenarios[1].initialState.find(unit => unit.side === 'ally');
  assert.ok(frostfireMetadataOnlyUnit, 'the Frostfire metadata regression requires a controlled-side combatant');
  frostfireMetadataOnlyUnit.frostfireEffectsFieldState = 'uninspectable';

  const comparisons = [];
  const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    runner.runCounterfactualActionComparison = function captureR386Comparison(args) {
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
        evidenceRef: 'fixture://r824-r386/world-' + String(index + 1),
        evidenceSha256: DIGEST(index === 0 ? 'e' : 'f')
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
      // Match the established R384 bounded continuation budget. The
      // synthetic allies can now close the match after several responses,
      // while the first Mana Collapse remains the target-selection observation.
      horizonPlies: 32,
      maxCandidates: 1,
      maxCells: 4,
      maxTotalBranches: 4
    });
  } finally {
    runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
  }

  const alteredGameplayWorlds = scenarios.map((scenario, index) => ({
    worldId: scenario.scenarioId,
    scenario: structuredClone(scenario),
    evidenceClass: 'simulator_assumption',
    evidenceRef: 'fixture://r824-r386/controlled-side-gameplay-change',
    evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
  }));
  alteredGameplayWorlds[1].scenario.initialState.find(unit => unit.side === 'ally').hp += 1;
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: alteredGameplayWorlds,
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
  }), error => error?.code === 'R824_CONTROLLED_SIDE_STATE_MISMATCH',
  'the digest must still reject actual controlled-side combat-state changes');

  assert.deepEqual(evaluation.evaluation.coverage, {
    expectedCellCount: 4,
    completedCellCount: 4,
    missingCellKeys: [],
    gridComplete: true
  }, 'R824 R386 Engine cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
  assert.equal(evaluation.evaluation.worldCells.length, 4);
  assert.equal(comparisons.length, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 4);
  const receiptDiagnostics = evaluation.evaluation.worldCells.map(cell => ({
    worldId: cell.worldId,
    policyId: cell.opponentPolicyIdentity.id,
    outcomes: cell.candidateOutcomes.map(outcome => ({
      candidateHandle: outcome.candidateHandle,
      complete: outcome.complete,
      terminal: outcome.terminal,
      outcomeKeys: Object.keys(outcome),
      receiptSchema: outcome.continuationReceipt?.schema ?? null,
      receiptDisposition: outcome.continuationReceiptDisposition ?? null,
      unavailableReason: outcome.continuationReceiptUnavailableReason ?? null
    }))
  }));
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4,
    'R386 receipt dispositions: ' + JSON.stringify(receiptDiagnostics)
  );
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.omittedCellReceiptCount, 0);

  const comparisonByCell = new Map(comparisons.map(row =>
    [row.scenarioId + '|' + row.policyId, row.comparison]
  ));
  for (const cell of evaluation.evaluation.worldCells) {
    const scenario = scenarios.find(row => row.scenarioId === cell.worldId
      || (cell.worldId.includes('standard') && row === scenarios[0])
      || (cell.worldId.includes('equipped') && row === scenarios[1]));
    assert.ok(scenario, 'each R386 world-policy cell must retain its exact starting scenario');
    const comparison = comparisonByCell.get(
      scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
    );
    assert.ok(comparison, 'every R386 world-policy cell must retain its Engine trace');
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, 1);
    const firstResponse = comparison.traces[0].events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_ID
    );
    assert.ok(firstResponse, 'the simulated Grand Mage must execute its legal Mana Collapse response');
    assert.equal(firstResponse.skill, 'Mana Collapse');
    const rootAfterResponse = firstResponse.stateAfterSnapshot.find(unit =>
      String(unit.id) === ROOT_ID
    );
    assert.ok(rootAfterResponse && rootAfterResponse.alive === true && rootAfterResponse.hp > 0,
      'the controlled actor must survive the simulated response so a later same-actor decision can produce a continuation receipt');
    const selectedByR386 = cell.opponentPolicyIdentity.id === synergy.id;
    const expectedTarget = selectedByR386 ? SHIELDED_ID : ROOT_ID;
    assert.equal(firstResponse.targetId, expectedTarget,
      'R376 retains low-HP targeting while R386 prefers the known-shielded legal defender');
    const before = firstResponse.stateBeforeSnapshot.find(unit =>
      String(unit.id) === expectedTarget
    );
    assert.ok(before, 'the selected defender must be present in the same-event state snapshot');
    assert.equal(Number(before.shield || 0) > 0, selectedByR386,
      'the chosen defender shield state must match the active policy preference');
    assert.equal(firstResponse.skillRiders.skillRiderMultiplier,
      selectedByR386 ? 1.35 : 1,
      'the Engine trace must apply the canonical 1.35 rider only when R386 selects the shielded defender');
    assert.equal(cell.candidateOutcomes[0].candidateHandle, 'candidate:0');
    assert.equal(cell.candidateOutcomes[0].complete, true);
    assert.equal(cell.candidateOutcomes[0].terminal, true);
    const receipt = cell.candidateOutcomes[0].continuationReceipt;
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(receipt));
    assert.equal(receipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);
  }
}

// R388 end-to-end R824 integration: exercise the versioned max-HP rider
// policy through the real multi-world Engine rollout and continuation issuer,
// not only through the standalone action selector.
{
  const ROOT_ID = 'r824-r388-owner-root';
  const ENEMY_ID = 'r824-r388-assassin-responder';
  const POISONED_ID = 'r824-r388-poisoned-high-max-hp-ally';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R388 max-HP-rider world; not observed opponent behavior or source-backed legality evidence';
  const POLICY_SEED = 38801;
  const DIGEST = value => runner.hashJson({ fixture: value });
  const CHAOS_EVIDENCE_REF = 'TEST-ONLY:r824-r388-chaos-owner-start-inputs';
  const CHAOS_EVIDENCE_SHA256 = DIGEST('8');
  const CHAOS_OWNER_START_PROVIDER_ID = 'r824-r388-synthetic-chaos-owner-start';

  function makeR388Combatant({
    id, side, className, position, hp, maxHP, poisonTurns = 0, poisoned = poisonTurns > 0,
    attackCore, attackEquipment = 0
  }) {
    const unit = api.effects.makeCombatant({
      id, side, class: className, position, hp, maxHP, shield: 0,
      tokens: 40, tokensMax: 40,
      advancedResourceName: className === 'Assassin' ? 'Speed Energy' : 'Oath',
      resource: 100, resourceMax: 100,
      chaosRecoveryRate: 1,
      armorPenBuff: 0, attackCore, attackEquipment,
      petAttackContribution: 0, defenseCore: 5, defenseEquipment: 0,
      petDefenseContribution: 0, petDefenseRaw: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1,
      evadeChance: 0, poisonTurns, poisoned
    });
    unit.position = position;
    unit.poisonTurns = poisonTurns;
    unit.poisoned = poisoned;
    return unit;
  }

  function makeR388Scenario(scenarioId, enemyAttackEquipment) {
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 38801 + enemyAttackEquipment,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENEMY_ID, POISONED_ID],
      initialStateCluster: 'r824-r388-max-hp-rider-value',
      syntheticOnly: true,
      initialState: [
        makeR388Combatant({
          id: ROOT_ID, side: 'ally', className: 'Paladin', position: 1,
          // Four 10-token Venom Rend responses apply 3% of this target's
          // 100k max HP (3k each). Start at 10k so the branch can terminate
          // inside the supported 32-ply horizon while the first response
          // still leaves the controlled root alive.
          hp: 10000, maxHP: 100000, poisonTurns: 0, poisoned: false,
          attackCore: 6000
        }),
        makeR388Combatant({
          id: ENEMY_ID, side: 'enemy', className: 'Assassin', position: 1,
          hp: 20000, maxHP: 20000, poisonTurns: 0, poisoned: false,
          attackCore: 100, attackEquipment: enemyAttackEquipment
        }),
        makeR388Combatant({
          id: POISONED_ID, side: 'ally', className: 'Paladin', position: 2,
          // The Poison-conditioned 6% max-HP rider is 12k per
          // 10-token Venom Rend; four uses can terminate this 40k fixture
          // without changing max HP, Poison semantics or the root response.
          hp: 40000, maxHP: 200000, poisonTurns: 2, poisoned: true,
          attackCore: 6000
        })
      ]
    };
  }

  const scenarios = [
    makeR388Scenario('r824-r388-standard', 0),
    makeR388Scenario('r824-r388-equipped-world', 200)
  ];

  function legalActionsProvider(roster, currentActorId) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R388 fixture received an unknown Engine actor');
    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && unit.side !== actor.side
        && unit.alive === true
        && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const venomRendCost = SkillRules.getSkill('Venom Rend').cost;
    const activeSkills = String(currentActorId) === ROOT_ID
      ? ['Slash']
      : String(currentActorId) === ENEMY_ID
        ? [actor.tokens >= venomRendCost ? 'Venom Rend' : 'Slash']
        : ['Slash'];
    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !activeSkills.includes(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: 'r824_r388_fixture_inventory_exclusion',
        reason: 'The synthetic fixture exposes only its explicitly declared response slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_r388_fixture_native_action_exclusion',
      reason: 'This focused fixture declares attack actions only.',
      evidence: FIXTURE_EVIDENCE
    }));
    const actions = [];
    for (const skillName of activeSkills) {
      const skill = SkillRules.getSkill(skillName);
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: 'r824-r388:' + currentActorId + ':' + skillName + ':' + targetId,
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
    id: 'r824-r388-synthetic-legal-action-provider',
    version: 'v1',
    configSha256: runner.hashJson({
      root: 'Slash',
      opponent: 'Venom Rend',
      opponentCost: SkillRules.getSkill('Venom Rend').cost,
      targetIds: [ROOT_ID, POISONED_ID]
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r388-synthetic-max-hp-poison-worlds',
    version: 'v1',
    configSha256: DIGEST('c'),
    sourceSha256: DIGEST('d')
  };
  const baseline = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-venom-rend-target-control',
    version: 'r376-r388-control-v1',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Venom Rend'], targetType: 'st_low' }
  });
  const synergy = Ensemble.createR388MaxHpRiderValuePolicyDescriptor({
    id: 'r824-r388-venom-rend-max-hp-rider-value',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Venom Rend'], targetType: 'st_low' }
  });

  const comparisons = [];
  const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    runner.runCounterfactualActionComparison = function captureR388Comparison(args) {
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
        evidenceRef: 'fixture://r824-r388/world-' + String(index + 1),
        evidenceSha256: DIGEST(index === 0 ? 'e' : 'f')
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
      // Venom Rend advances the simulated owner's Chaos on repeated turns.
      // Keep the Engine's real owner-start threshold gate enabled and provide
      // explicit deterministic fixture inputs rather than truncating the
      // continuation horizon to hide the Eruption/Recovery transition.
      chaosEruptionInputsProvider: ({ enemies }) => {
        // Native requires one explicit evasion outcome for every living
        // Assassin recipient. Bind the deterministic non-evaded fixture result
        // to the same-response enemy IDs; an empty map would make Chaos
        // Eruption unresolved despite the owner-start provider being present.
        const evasionRolls = Object.create(null);
        for (const enemy of enemies) {
          const className = enemy.advanced_class_name || enemy.advancedClassName
            || enemy.class || enemy.role;
          if (className === 'Assassin' && enemy.alive === true) {
            Object.defineProperty(evasionRolls, String(enemy.id), {
              value: false, enumerable: true, configurable: true, writable: true
            });
          }
        }
        return {
          slashBase: 1,
          turnBonus: 1,
          evasionRolls,
          evidenceRef: 'fixture://r824-r388/chaos-eruption',
          evidenceSha256: DIGEST('8')
        };
      },
      chaosRecoveryHealMultiplierProvider: () => ({
        complete: true,
        stage: 'pre_poison',
        multiplier: 1,
        evidenceRef: 'fixture://r824-r388/chaos-recovery',
        evidenceSha256: DIGEST('9')
      }),
      chaosOwnerStartProviderId: 'r824-r388-synthetic-chaos-owner-start-v1',
      chaosOwnerStartProviderConfigHash: DIGEST('a'),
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
  }, 'R824 R388 Engine cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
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
    const scenario = scenarios.find(row => row.scenarioId === cell.worldId);
    assert.ok(scenario, 'every R388 matrix cell must retain its exact synthetic world');
    const comparison = comparisonByCell.get(
      scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
    );
    assert.ok(comparison, 'every R388 world-policy cell must retain its Engine trace');
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, 1);
    const firstResponse = comparison.traces[0].events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_ID
    );
    assert.ok(firstResponse, 'the simulated Assassin must execute its legal Venom Rend response');
    assert.equal(firstResponse.skill, 'Venom Rend');
    const selectedByR388 = cell.opponentPolicyIdentity.id === synergy.id;
    const expectedTarget = selectedByR388 ? POISONED_ID : ROOT_ID;
    assert.equal(firstResponse.targetId, expectedTarget,
      'R376 keeps low-HP target selection while R388 prefers the larger Poison-conditioned max-HP rider');
    const expectedRiderDamage = selectedByR388 ? 12000 : 3000;
    assert.equal(firstResponse.damageStages.afterSkill, expectedRiderDamage,
      'the Engine trace must apply maxHP × 6% to the poisoned high-maxHP target or maxHP × 3% to the unpoisoned baseline target');
    assert.equal(firstResponse.skillRiders.skillDamageBase, expectedRiderDamage,
      'the R824 skill-rider projection must preserve the same Engine-resolved Venom Rend component');
    const selectedBefore = firstResponse.stateBeforeSnapshot.find(unit =>
      String(unit.id) === expectedTarget
    );
    assert.ok(selectedBefore, 'the selected defender must be present in the same-event snapshot');
    assert.equal(selectedBefore.maxHP, selectedByR388 ? 200000 : 100000);
    assert.equal(selectedBefore.poisonTurns, selectedByR388 ? 2 : 0);
    assert.equal(firstResponse.stateAfterSnapshot.find(unit =>
      String(unit.id) === ROOT_ID
    )?.alive, true, 'the controlled actor must survive the response for a later continuation receipt');
    const outcome = cell.candidateOutcomes[0];
    assert.equal(outcome.candidateHandle, 'candidate:0');
    assert.equal(outcome.complete, true);
    assert.equal(outcome.terminal, true);
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(outcome.continuationReceipt));
    assert.equal(outcome.continuationReceipt.opponentPolicyIdentity.id,
      cell.opponentPolicyIdentity.id);
  }
}

console.log('R386 shield-aware and R388 max-HP rider-value target synergy passed; simulator assumptions only.');
