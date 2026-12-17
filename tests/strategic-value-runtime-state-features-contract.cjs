'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const {
  buildPublicStateValueObservation
} = require('../src/strategy/strategic_value_observation.js');
const {
  buildStrategicValueFeatures,
  FEATURE_SCHEMA
} = require('../src/strategy/strategic_value_features.js');

function unit(id, side, position, extra = {}) {
  return {
    id,
    side,
    position,
    class: 'Warrior',
    role: 'fighter',
    hp: 100,
    maxHP: 100,
    alive: true,
    shield: 0,
    tokens: 0,
    tokensMax: 40,
    resource: 0,
    resourceMax: 100,
    damageDealt: 0,
    effects: [],
    ...extra
  };
}

const roster = [
  unit('ally-1', 'ally', 1, {
    poisonTurns: 0, poisoned: false,
    bleedStacks: 0, bleedTurns: 0, stunTurns: 0, burnTurns: 0,
    reviveShieldAmount: 0,
    reviveShieldTurns: 0,
    chaosMarks: 0,
    burnDamagePenaltyActive: false,
    burnActionPending: true,
    debuffCount: 0,
    frostfireEffects: [],
    tauntTurnsRemaining: 0,
    tauntSkipNextOwnerEnd: false,
    tauntSource: null
  }),
  unit('ally-2', 'ally', 2, {
    poisonTurns: 2, poisoned: true,
    bleedStacks: 1, bleedTurns: 2, stunTurns: 1, burnTurns: 2,
    reviveShieldAmount: 2.5,
    reviveShieldTurns: 2,
    chaosMarks: 4,
    burnDamagePenaltyActive: true,
    burnActionPending: false,
    debuffCount: 2,
    frostfireEffects: [{ remainingDamage: 3 }],
    tauntTurnsRemaining: 2,
    tauntSkipNextOwnerEnd: true,
    tauntSource: 'Rampage Howl'
  }),
  unit('ally-3', 'ally', 3),
  unit('enemy-1', 'enemy', 1, {
    poisonTurns: 0, poisoned: false,
    bleedStacks: 2, bleedTurns: 3, stunTurns: 0, burnTurns: 1,
    reviveShieldAmount: 3.5,
    reviveShieldTurns: 1,
    chaosMarks: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    debuffCount: 1,
    frostfireEffects: [],
    tauntTurnsRemaining: 1,
    tauntSkipNextOwnerEnd: true,
    tauntSource: 'Taunt'
  }),
  unit('enemy-2', 'enemy', 2)
];

const observation = buildPublicStateValueObservation(roster, 'ally');
const features = buildStrategicValueFeatures(observation);
assert.equal(FEATURE_SCHEMA, 'veyra_strategic_value_features_v5');
assert.equal(features.schema, 'veyra_strategic_value_features_v5');

assert.equal(features['self.shield_fraction_known_count'], 3);
assert.equal(features['self.shield_fraction_sum'], 0);
assert.equal(features['self.shielded_count'], 0);
assert.equal(features['opponent.shield_fraction_known_count'], 2);
assert.equal(features['opponent.shield_fraction_sum'], 0);
assert.equal(features['opponent.shielded_count'], 0);

// Missing and explicit-null shield inputs are excluded from the aggregate,
// while an observed zero remains in its known denominator.
{
  const partialShieldObservation = {
    ...observation,
    units: observation.units.map((row, index) => {
      if (index === 1) return { ...row, shield: 5 };
      if (index === 2) {
        const copy = { ...row };
        delete copy.shield;
        return copy;
      }
      if (index === 3) return { ...row, shield: 3 };
      if (index === 4) return { ...row, shield: null };
      return row;
    })
  };
  const partialShieldFeatures = buildStrategicValueFeatures(partialShieldObservation);
  assert.equal(partialShieldFeatures['self.shield_fraction_known_count'], 2);
  assert.equal(partialShieldFeatures['self.shield_fraction_sum'], 0.05);
  assert.equal(partialShieldFeatures['self.shielded_count'], 1);
  assert.equal(partialShieldFeatures['opponent.shield_fraction_known_count'], 1);
  assert.equal(partialShieldFeatures['opponent.shield_fraction_sum'], 0.03);
  assert.equal(partialShieldFeatures['opponent.shielded_count'], 1);
}

// Accessor-backed shield inputs fail at the same public feature boundary
// without invoking the caller's getter.
{
  let getterCalls = 0;
  const accessorUnit = { ...observation.units[0] };
  Object.defineProperty(accessorUnit, 'shield', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 0; }
  });
  assert.throws(() => buildStrategicValueFeatures({
    ...observation, units: [accessorUnit, ...observation.units.slice(1)]
  }), error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
    && error.field === 'shield' && error.reason === 'accessor');
  assert.equal(getterCalls, 0,
    'an accessor-backed shield value is rejected without invoking its getter');
}

// Known zero/false/null are included in the known denominator, but absent
// fields from the rest of each roster remain unknown rather than zero.
assert.equal(features['self.revive_shield_amount_known_count'], 2);
assert.equal(features['self.revive_shield_amount_sum'], 2.5);
assert.equal(features['self.units_with_revive_shield'], 1);
assert.equal(features['self.revive_shield_turns_known_count'], 2);
assert.equal(features['self.revive_shield_turns_sum'], 2);
assert.equal(features['opponent.revive_shield_amount_known_count'], 1);
assert.equal(features['opponent.revive_shield_amount_sum'], 3.5);
assert.equal(features['opponent.revive_shield_turns_known_count'], 1);
assert.equal(features['opponent.revive_shield_turns_sum'], 1);

assert.equal(features['self.chaos_marks_known_count'], 2);
assert.equal(features['self.chaos_marks_sum'], 4);
assert.equal(features['self.units_with_chaos_marks'], 1);
assert.equal(features['opponent.chaos_marks_known_count'], 1);
assert.equal(features['opponent.chaos_marks_sum'], 2);

assert.equal(features['self.burn_damage_penalty_active_known_count'], 2);
assert.equal(features['self.burn_damage_penalty_active_count'], 1);
assert.equal(features['self.burn_damage_penalty_inactive_count'], 1);
assert.equal(features['self.burn_action_pending_known_count'], 2);
assert.equal(features['self.burn_action_pending_count'], 1);
assert.equal(features['self.burn_action_not_pending_count'], 1);
assert.equal(features['opponent.burn_damage_penalty_active_known_count'], 1);
assert.equal(features['opponent.burn_damage_penalty_active_count'], 1);

assert.equal(features['self.taunt_turns_remaining_known_count'], 2);
assert.equal(features['self.taunt_turns_remaining_sum'], 2);
assert.equal(features['self.units_with_taunt'], 1);
assert.equal(features['self.taunt_skip_next_owner_end_known_count'], 2);
assert.equal(features['self.taunt_skip_next_owner_end_count'], 1);
assert.equal(features['self.taunt_skip_next_owner_end_false_count'], 1);
assert.equal(features['self.taunt_source_known_count'], 2);
assert.equal(features['self.taunt_source_null_count'], 1);
assert.equal(features['self.taunt_source_rampage_howl_count'], 1);
assert.equal(features['opponent.taunt_source_known_count'], 1);
assert.equal(features['opponent.taunt_source_taunt_count'], 1);

// Legacy Poison/Bleed/Burn/Stun summaries retain only source-present inputs.
// Knownness denominators keep the absent ally-3/enemy-2 rows distinct from
// explicitly observed zero/false values.
assert.equal(features['self.poison_status_known_count'], 2);
assert.equal(features['self.poison_turns_known_count'], 2);
assert.equal(features['self.poison_turns_sum'], 2);
assert.equal(features['self.units_with_poison'], 1);
assert.equal(features['opponent.poison_status_known_count'], 1);
assert.equal(features['opponent.poison_turns_known_count'], 1);
assert.equal(features['opponent.poison_turns_sum'], 0);
assert.equal(features['opponent.units_with_poison'], 0);

assert.equal(features['self.bleed_status_known_count'], 2);
assert.equal(features['self.bleed_stacks_known_count'], 2);
assert.equal(features['self.bleed_turns_known_count'], 2);
assert.equal(features['self.bleed_stack_turns_sum'], 2);
assert.equal(features['self.units_with_bleed'], 1);
assert.equal(features['opponent.bleed_status_known_count'], 1);
assert.equal(features['opponent.bleed_stacks_known_count'], 1);
assert.equal(features['opponent.bleed_turns_known_count'], 1);
assert.equal(features['opponent.bleed_stack_turns_sum'], 6);
assert.equal(features['opponent.units_with_bleed'], 1);

assert.equal(features['self.burn_turns_known_count'], 2);
assert.equal(features['self.burn_turns_sum'], 2);
assert.equal(features['self.units_with_burn'], 1);
assert.equal(features['opponent.burn_turns_known_count'], 1);
assert.equal(features['opponent.burn_turns_sum'], 1);
assert.equal(features['opponent.units_with_burn'], 1);

assert.equal(features['self.stun_turns_known_count'], 2);
assert.equal(features['self.stun_turns_sum'], 1);
assert.equal(features['self.units_with_stun'], 1);
assert.equal(features['opponent.stun_turns_known_count'], 1);
assert.equal(features['opponent.stun_turns_sum'], 0);
assert.equal(features['opponent.units_with_stun'], 0);

assert.equal(features['self.debuff_count_known_count'], 2);
assert.equal(features['self.debuff_count_sum'], 2);
assert.equal(features['self.units_with_debuffs'], 1);
assert.equal(features['opponent.debuff_count_known_count'], 1);
assert.equal(features['opponent.debuff_count_sum'], 1);
assert.equal(features['self.frostfire_remaining_known_count'], 2);
assert.equal(features['self.frostfire_remaining_sum'], 3);
assert.equal(features['self.units_with_frostfire'], 1);
assert.equal(features['opponent.frostfire_remaining_known_count'], 1);
assert.equal(features['opponent.frostfire_remaining_sum'], 0);

// A partial Bleed pair is not a zero-duration status. Its independently
// observed stack count is retained, but it contributes no stack-turn total.
{
  const partialObservation = {
    ...observation,
    units: observation.units.map((row, index) => index === 2
      ? { ...row, bleedStacks: 2 }
      : row)
  };
  const partialFeatures = buildStrategicValueFeatures(partialObservation);
  assert.equal(partialFeatures['self.bleed_status_known_count'], 2);
  assert.equal(partialFeatures['self.bleed_stacks_known_count'], 3);
  assert.equal(partialFeatures['self.bleed_turns_known_count'], 2);
  assert.equal(partialFeatures['self.bleed_stack_turns_sum'], 2);
  assert.equal(partialFeatures['self.units_with_bleed'], 1);
}


// The value-feature extractor is a public training boundary: base material
// fields are own-data inputs too, not trusted just because the upstream builder
// normally emits frozen records.
{
  let getterCalls = 0;
  const accessorUnit = { ...observation.units[0] };
  Object.defineProperty(accessorUnit, 'hp', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 100; }
  });
  assert.throws(() => buildStrategicValueFeatures({
    ...observation, units: [accessorUnit, ...observation.units.slice(1)]
  }), error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
    && error.field === 'hp' && error.reason === 'accessor');
  assert.equal(getterCalls, 0,
    'an accessor-backed HP value is rejected without invoking its getter');
}

{
  const inheritedPrototype = Object.create(Object.getPrototypeOf(observation.units[2]));
  Object.defineProperty(inheritedPrototype, 'maxHP', {
    configurable: true, enumerable: true, value: 100
  });
  const descriptors = Object.getOwnPropertyDescriptors(observation.units[2]);
  delete descriptors.maxHP;
  const inheritedUnit = Object.create(inheritedPrototype, descriptors);
  assert.throws(() => buildStrategicValueFeatures({
    ...observation,
    units: [observation.units[0], observation.units[1], inheritedUnit,
      observation.units[3], observation.units[4]]
  }), error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
    && error.field === 'maxHP' && error.reason === 'inherited');
}

{
  let getterCalls = 0;
  const accessorEffect = { stacks: 2, turns: 3 };
  Object.defineProperty(accessorEffect, 'kind', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 'bleed'; }
  });
  const accessorUnit = { ...observation.units[0], effects: [accessorEffect] };
  assert.throws(() => buildStrategicValueFeatures({
    ...observation, units: [accessorUnit, ...observation.units.slice(1)]
  }), error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
    && error.field === 'kind' && error.reason === 'accessor');
  assert.equal(getterCalls, 0,
    'an accessor-backed public effect kind is rejected without invoking its getter');
}

{
  const descriptorTrapUnit = new Proxy({ ...observation.units[0] }, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'hp') throw new Error('caller-owned descriptor trap');
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  assert.throws(() => buildStrategicValueFeatures({
    ...observation, units: [descriptorTrapUnit, ...observation.units.slice(1)]
  }), error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
    && error.field === 'hp' && error.reason === 'reflection_failure');
}

// Debuff count is an optional material input too; accessors fail without
// invoking the getter and without substituting a zero.
{
  let getterCalls = 0;
  const descriptors = Object.getOwnPropertyDescriptors(observation.units[0]);
  descriptors.debuffCount = {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 0; }
  };
  const accessorUnit = Object.create(Object.getPrototypeOf(observation.units[0]), descriptors);
  assert.throws(() => buildStrategicValueFeatures({
    ...observation, units: [accessorUnit, ...observation.units.slice(1)]
  }), error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
    && error.field === 'debuffCount' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
}

// Feature extraction is another trust boundary: the public observation may
// not smuggle inherited or accessor-backed mechanics into a trained evaluator.
{
  let getterCalls = 0;
  const poisonDescriptors = Object.getOwnPropertyDescriptors(observation.units[0]);
  poisonDescriptors.poisonTurns = {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 0; }
  };
  const accessorPoisonUnit = Object.create(
    Object.getPrototypeOf(observation.units[0]), poisonDescriptors);
  assert.throws(() => buildStrategicValueFeatures({
    ...observation,
    units: [accessorPoisonUnit, ...observation.units.slice(1)]
  }), error => error?.code === 'STRATEGIC_VALUE_POISON_STATE_INVALID'
    && error.field === 'poisonTurns' && error.reason === 'accessor');
  assert.equal(getterCalls, 0,
    'an accessor-backed Poison clock is rejected without invoking its getter');
}

{
  const inheritedPrototype = Object.create(Object.getPrototypeOf(observation.units[2]));
  Object.defineProperty(inheritedPrototype, 'bleedStacks', {
    configurable: true,
    enumerable: true,
    value: 2
  });
  const inheritedBleedUnit = Object.create(
    inheritedPrototype, Object.getOwnPropertyDescriptors(observation.units[2]));
  assert.throws(() => buildStrategicValueFeatures({
    ...observation,
    units: [observation.units[0], observation.units[1], inheritedBleedUnit,
      observation.units[3], observation.units[4]]
  }), error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
    && error.field === 'bleedStacks' && error.reason === 'inherited');
}

{
  let getterCalls = 0;
  const accessorDescriptors = Object.getOwnPropertyDescriptors(observation.units[0]);
  accessorDescriptors.chaosMarks = {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 0;
    }
  };
  const accessorUnit = Object.create(
    Object.getPrototypeOf(observation.units[0]),
    accessorDescriptors
  );
  const malformed = { ...observation, units: [accessorUnit, ...observation.units.slice(1)] };
  assert.throws(() => buildStrategicValueFeatures(malformed),
    error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
      && error.field === 'chaosMarks' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
}

{
  const inheritedPrototype = Object.create(Object.getPrototypeOf(observation.units[2]));
  Object.defineProperty(inheritedPrototype, 'reviveShieldAmount', {
    configurable: true,
    enumerable: true,
    value: 999
  });
  const inheritedUnit = Object.create(
    inheritedPrototype,
    Object.getOwnPropertyDescriptors(observation.units[2])
  );
  const malformed = {
    ...observation,
    units: [observation.units[0], observation.units[1], inheritedUnit,
      observation.units[3], observation.units[4]]
  };
  assert.throws(() => buildStrategicValueFeatures(malformed),
    error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
      && error.field === 'reviveShieldAmount' && error.reason === 'inherited');
}

{
  const inconsistentBleed = {
    ...observation,
    units: observation.units.map((row, index) => index === 0
      ? { ...row, bleedStacks: 0, bleedTurns: 2 }
      : row)
  };
  const featuresWithInconsistentBleed = buildStrategicValueFeatures(inconsistentBleed);
  assert.equal(featuresWithInconsistentBleed['self.bleed_status_known_count'], 1,
    'an inconsistent source stack/clock pair is excluded from known Bleed state');
  assert.equal(featuresWithInconsistentBleed['self.bleed_stack_turns_sum'], 2,
    'an inconsistent Bleed pair does not contribute a synthetic zero or positive burden');
  assert.equal(featuresWithInconsistentBleed['self.bleed_stacks_known_count'], 2,
    'the individually observed stack counter remains separately inspectable');
  assert.equal(featuresWithInconsistentBleed['self.bleed_turns_known_count'], 2,
    'the individually observed clock remains separately inspectable');
}

{
  let getterCalls = 0;
  const accessorUnit = { ...observation.units[0] };
  Object.defineProperty(accessorUnit, 'bleedStacks', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 3; }
  });
  const malformed = { ...observation, units: [accessorUnit, ...observation.units.slice(1)] };
  assert.throws(() => buildStrategicValueFeatures(malformed),
    error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
      && error.field === 'bleedStacks' && error.reason === 'accessor');
  assert.equal(getterCalls, 0,
    'an accessor-backed Bleed stack count is rejected without invoking its getter');
}

{
  const inheritedPrototype = Object.create(Object.getPrototypeOf(observation.units[2]));
  Object.defineProperty(inheritedPrototype, 'burnTurns', {
    configurable: true, enumerable: true, value: 2
  });
  const inheritedUnit = Object.create(
    inheritedPrototype, Object.getOwnPropertyDescriptors(observation.units[2])
  );
  const malformed = {
    ...observation,
    units: [observation.units[0], observation.units[1], inheritedUnit,
      observation.units[3], observation.units[4]]
  };
  assert.throws(() => buildStrategicValueFeatures(malformed),
    error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
      && error.field === 'burnTurns' && error.reason === 'inherited');
}

{
  const malformed = {
    ...observation,
    units: observation.units.map((row, index) => index === 0
      ? { ...row, bleedTurns: 1.5 }
      : row)
  };
  assert.throws(() => buildStrategicValueFeatures(malformed),
    error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
      && error.field === 'bleedTurns' && error.reason === 'malformed_value');
}

{
  const malformed = {
    ...observation,
    units: observation.units.map((row, index) => {
      if (index !== 0) return row;
      const partialBurn = { ...row, burnDamagePenaltyActive: true, burnTurns: 0 };
      delete partialBurn.burnActionPending;
      return partialBurn;
    })
  };
  assert.throws(() => buildStrategicValueFeatures(malformed),
    error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
      && error.field === 'burnDamagePenaltyActive'
      && error.reason === 'inconsistent_burn_lifecycle_tuple');
}

{
  const malformed = {
    ...observation,
    units: observation.units.map((row, index) => index === 1
      ? { ...row, burnActionPending: true }
      : row)
  };
  assert.throws(() => buildStrategicValueFeatures(malformed),
    error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
      && error.field === 'burnActionPending'
      && error.reason === 'inconsistent_burn_lifecycle_tuple');
}

{
  const malformed = {
    ...observation,
    units: observation.units.map((row, index) => index === 0
      ? { ...row, tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt' }
      : row)
  };
  assert.throws(() => buildStrategicValueFeatures(malformed),
    error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
      && error.field === 'tauntSource'
      && error.reason === 'inconsistent_taunt_lifecycle_tuple');
}

{
  const malformed = {
    ...observation,
    units: observation.units.map((row, index) => index === 0
      ? { ...row, tauntTurnsRemaining: 3 }
      : row)
  };
  assert.throws(() => buildStrategicValueFeatures(malformed),
    error => error?.code === 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID'
      && error.field === 'tauntTurnsRemaining' && error.reason === 'malformed_value');
}

process.stdout.write(
  'Strategic value runtime-state feature contract passed: typed observed state, knownness and own-data boundaries are preserved.\\n'
);
