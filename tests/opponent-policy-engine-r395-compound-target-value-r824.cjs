'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');

const SEED = 39501;
const R395_VERSION = 'r395-compound-target-value-policy-v1';
const R376_CONTROL_VERSION = 'r376-r395-compound-control-v1';

function makeInput(skillName, targetRows, {
  actorClass = 'Assassin',
  actorPosition = 1,
  actorHp = 1000,
  actorMaxHP = 1000,
  actorCritChance = 0.25,
  ply = 4
} = {}) {
  const actorId = 'r395-owner-' + String(actorPosition);
  const actor = {
    id: actorId,
    side: 'ally',
    class: actorClass,
    position: actorPosition,
    hp: actorHp,
    maxHP: actorMaxHP,
    alive: actorHp > 0,
    tokens: 100,
    tokensMax: 100,
    resource: 100,
    resourceMax: 100,
    critChance: actorCritChance,
    effects: []
  };
  const roster = [actor];
  const legalActions = [];
  for (let index = 0; index < targetRows.length; index += 1) {
    const row = targetRows[index];
    const target = {
      id: row.id,
      side: 'enemy',
      class: row.className || 'Warrior',
      position: index + 1,
      hp: row.hp,
      maxHP: row.maxHP,
      alive: true
    };
    if (Object.prototype.hasOwnProperty.call(row, 'poisonTurns')) {
      target.poisonTurns = row.poisonTurns;
    }
    if (Object.prototype.hasOwnProperty.call(row, 'poisoned')) {
      target.poisoned = row.poisoned;
    }
    if (Object.prototype.hasOwnProperty.call(row, 'shield')) {
      target.shield = row.shield;
    }
    roster.push(target);
    legalActions.push({
      actionId: 'r395:' + skillName + ':' + row.id,
      actorId,
      skill: skillName,
      kind: 'atk',
      targetId: row.id
    });
  }
  return StrategicObservation.buildActorObservableSelectorInput({
    roster,
    actorId,
    legalActions,
    perspectiveSide: 'ally',
    ply
  });
}

const profiles = {
  'self:1': { rotationSlots: ['Venom Rend'], targetType: 'st_low' },
  'self:2': { rotationSlots: ['Mana Collapse'], targetType: 'st_low' },
  'self:3': { rotationSlots: ['Final Sentence'], targetType: 'st_low' },
  'self:4': { rotationSlots: ['Mana Collapse'], targetType: 'st_low' }
};
const defaultProfile = { rotationSlots: ['Slash'], targetType: 'st_low' };

function makeCompoundDescriptor(id = 'r824-r395-compound-target-value') {
  return Ensemble.createR395CompoundTargetValuePolicyDescriptor({
    id,
    seed: SEED,
    profiles,
    defaultProfile
  });
}

function makeR376Control() {
  return GameAI.createGameAiBehaviorPolicy({
    id: 'r824-r395-r376-matched-control',
    version: R376_CONTROL_VERSION,
    seed: SEED,
    profiles,
    defaultProfile
  });
}

function assertCurrentCandidate(input, handle, label) {
  assert.equal(typeof handle, 'string', label + ' must return a candidate handle');
  assert.ok(input.candidates.some(row => row.handle === handle),
    label + ' must return a handle from the exact current legal candidate set');
}

assert.equal(GameAI.R395_COMPOUND_TARGET_VALUE_POLICY_VERSION, R395_VERSION);
assert.equal(Ensemble.R395_COMPOUND_TARGET_VALUE_POLICY_VERSION, R395_VERSION);
const descriptor = makeCompoundDescriptor();
const repeatedDescriptor = makeCompoundDescriptor();
assert.equal(descriptor.version, R395_VERSION);
assert.match(descriptor.configSha256, /^[a-f0-9]{64}$/);
assert.equal(repeatedDescriptor.configSha256, descriptor.configSha256,
  'the pinned compound policy identity must be deterministic for identical configuration');
assert.throws(
  () => GameAI.createR395CompoundTargetValuePolicyDescriptor({
    version: 'r394-wrong-version'
  }),
  error => error?.code === 'R395_POLICY_VERSION_MISMATCH'
);
assert.throws(
  () => GameAI.createR395CompoundTargetValuePolicyDescriptor({
    configuration: { poisonedTargetSynergyPreference: false }
  }),
  error => error?.code === 'R395_COMPOUND_TARGET_VALUE_CONFIGURATION_INVALID'
);
assert.throws(
  () => GameAI.createR395CompoundTargetValuePolicyDescriptor({
    configuration: { shieldAwareTargetPreference: false }
  }),
  error => error?.code === 'R395_COMPOUND_TARGET_VALUE_CONFIGURATION_INVALID'
);
assert.throws(
  () => GameAI.createR395CompoundTargetValuePolicyDescriptor({
    configuration: { appliedHealTargetPreference: true }
  }),
  error => error?.code === 'R395_COMPOUND_TARGET_VALUE_CONFIGURATION_INVALID',
  'the compound offense-target policy must not silently absorb the separately versioned R391 Heal policy'
);

const compound = descriptor.createPolicy();
const description = compound.describe();
assert.equal(description.policyFamily, 'r395_compound_target_value');
assert.equal(description.poisonedTargetSynergyPreference.includes('prefer_known_poisoned_targets'), true);
assert.equal(description.finalSentencePoisonedLifestealPreference.includes('prefer_known_poisoned_targets'), true);
assert.equal(description.shieldAwareTargetPreference.includes('prefer_known_shielded_targets'), true);
assert.equal(description.maxHpRiderTargetPreference.includes('prefer_candidates_with_the_largest_known_maxHP'), true);
assert.equal(description.compoundTargetValueQualification.includes('simulator_assumption_only'), true);

const control = makeR376Control();

// Venom Rend composes the Poison target gate with its Poison-conditioned maxHP
// rider: the unpoisoned max-HP target has a 6,000-point rider, while the larger
// poisoned target has a 12,000-point rider. The low-HP poisoned decoy ensures
// that R388, not just R384's Poison subset, determines the final selection.
const venomRows = [
  { id: 'r395-venom-low-unpoisoned', hp: 10, maxHP: 200000, poisonTurns: 0, poisoned: false, shield: 0 },
  { id: 'r395-venom-low-poisoned', hp: 100, maxHP: 100000, poisonTurns: 2, poisoned: true, shield: 0 },
  { id: 'r395-venom-high-poisoned', hp: 900, maxHP: 200000, poisonTurns: 2, poisoned: true, shield: 0 }
];
const venomInput = makeInput('Venom Rend', venomRows, { actorClass: 'Assassin', actorPosition: 1 });
const venomControlInput = makeInput('Venom Rend', venomRows, { actorClass: 'Assassin', actorPosition: 1 });
const venomHandle = compound.selectAction(venomInput);
const venomControlHandle = control.selectAction(venomControlInput);
assertCurrentCandidate(venomInput, venomHandle, 'R395 Venom Rend selection');
assertCurrentCandidate(venomControlInput, venomControlHandle, 'R376 Venom Rend control');
assert.equal(venomControlInput.candidates.find(row => row.handle === venomControlHandle).target,
  'opponent:1', 'the matched R376 control should retain the lowest-HP unpoisoned candidate');
assert.equal(venomInput.candidates.find(row => row.handle === venomHandle).target,
  'opponent:3',
  'R395 must first retain known poisoned candidates, then rank their canonical Poison-conditioned maxHP rider');

const manaRows = [
  { id: 'r395-mana-unshielded', hp: 100, maxHP: 10000, poisonTurns: 0, poisoned: false, shield: 0 },
  { id: 'r395-mana-shielded', hp: 900, maxHP: 10000, poisonTurns: 0, poisoned: false, shield: 500 }
];
const manaInput = makeInput('Mana Collapse', manaRows, { actorClass: 'Grand Mage', actorPosition: 2 });
const manaControlInput = makeInput('Mana Collapse', manaRows, { actorClass: 'Grand Mage', actorPosition: 2 });
const manaHandle = compound.selectAction(manaInput);
const manaControlHandle = control.selectAction(manaControlInput);
assertCurrentCandidate(manaInput, manaHandle, 'R395 Mana Collapse selection');
assertCurrentCandidate(manaControlInput, manaControlHandle, 'R376 Mana Collapse control');
assert.equal(manaControlInput.candidates.find(row => row.handle === manaControlHandle).target,
  'opponent:1', 'the matched R376 control should retain the lowest-HP unshielded candidate');
assert.equal(manaInput.candidates.find(row => row.handle === manaHandle).target,
  'opponent:2',
  'R395 must prefer a known shielded legal target for the canonical Mana Collapse shield-damage rider');

const finalSentenceRows = [
  { id: 'r395-final-low-unpoisoned', hp: 100, maxHP: 3000, poisonTurns: 0, poisoned: false, shield: 0 },
  { id: 'r395-final-poisoned', hp: 800, maxHP: 3000, poisonTurns: 2, poisoned: true, shield: 0 }
];
const finalSentenceInput = makeInput('Final Sentence', finalSentenceRows, {
  actorClass: 'Inquisitor',
  actorPosition: 3,
  actorHp: 4000,
  actorMaxHP: 9000
});
const finalSentenceControlInput = makeInput('Final Sentence', finalSentenceRows, {
  actorClass: 'Inquisitor',
  actorPosition: 3,
  actorHp: 4000,
  actorMaxHP: 9000
});
const finalSentenceHandle = compound.selectAction(finalSentenceInput);
const finalSentenceControlHandle = control.selectAction(finalSentenceControlInput);
assertCurrentCandidate(finalSentenceInput, finalSentenceHandle, 'R395 Final Sentence selection');
assertCurrentCandidate(finalSentenceControlInput, finalSentenceControlHandle, 'R376 Final Sentence control');
assert.equal(finalSentenceControlInput.candidates.find(row => row.handle === finalSentenceControlHandle).target,
  'opponent:1', 'the matched R376 control should retain the lowest-HP unpoisoned candidate');
assert.equal(finalSentenceInput.candidates.find(row => row.handle === finalSentenceHandle).target,
  'opponent:2',
  'R395 must apply the separate cap-safe Final Sentence poisoned-lifesteal preference');

// Incomplete shield state is unknown, not zero. The R395 policy must keep the
// exact same current legal candidates and make the same seeded fallback choice
// as R376 when the shield comparison cannot be completed.
const incompleteShieldRows = [
  { id: 'r395-mana-unknown-low', hp: 100, maxHP: 10000, poisonTurns: 0, poisoned: false, shield: 0 },
  { id: 'r395-mana-unknown-shield', hp: 900, maxHP: 10000, poisonTurns: 0, poisoned: false }
];
const incompleteInput = makeInput('Mana Collapse', incompleteShieldRows, {
  actorClass: 'Grand Mage',
  actorPosition: 4
});
const incompleteControlInput = makeInput('Mana Collapse', incompleteShieldRows, {
  actorClass: 'Grand Mage',
  actorPosition: 4
});
const incompleteHandle = compound.selectAction(incompleteInput);
const incompleteControlHandle = control.selectAction(incompleteControlInput);
assertCurrentCandidate(incompleteInput, incompleteHandle, 'R395 incomplete-state fallback');
assertCurrentCandidate(incompleteControlInput, incompleteControlHandle, 'R376 incomplete-state control');
assert.equal(incompleteHandle, incompleteControlHandle,
  'an unknown shield field must preserve the exact seeded baseline selection, not be treated as zero');

const snapshot = compound.snapshotState();
const restored = descriptor.createPolicy();
const restoreResult = restored.restoreState(snapshot);
assert.equal(restoreResult.restoredActorCount, 4);
assert.deepEqual(restored.snapshotState(), snapshot,
  'the composite policy must preserve every per-actor rotation state across an identity-bound restore');
const differentIdentity = makeCompoundDescriptor('r824-r395-different-identity').createPolicy();
assert.throws(
  () => differentIdentity.restoreState(snapshot),
  error => error?.code === 'R376_POLICY_STATE_IDENTITY_MISMATCH'
);

assert.equal(GameAI.createR384PoisonSynergyPolicyDescriptor().version,
  GameAI.R384_POISON_SYNERGY_POLICY_VERSION,
  'the existing single-purpose R384 policy identity must remain unchanged');
assert.equal(GameAI.createR386ShieldSynergyPolicyDescriptor().version,
  GameAI.R386_SHIELD_SYNERGY_POLICY_VERSION,
  'the existing single-purpose R386 policy identity must remain unchanged');
assert.equal(GameAI.createR387FinalSentencePoisonedLifestealPolicyDescriptor().version,
  GameAI.R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION,
  'the existing single-purpose R387 policy identity must remain unchanged');
assert.equal(GameAI.createR388MaxHpRiderValuePolicyDescriptor().version,
  GameAI.R388_MAX_HP_RIDER_VALUE_POLICY_VERSION,
  'the existing single-purpose R388 policy identity must remain unchanged');

console.log(
  'R395 compound target-value policy passed: one versioned multi-actor policy composes Poison/maxHP, shield, and Final Sentence lifesteal preferences; incomplete state preserves the seeded R376 fallback. Simulator assumptions only.'
);
