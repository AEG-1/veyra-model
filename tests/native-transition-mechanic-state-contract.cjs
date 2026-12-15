'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = require('../src/core/effects.js');
const NativeTransition = require('../src/core/native_transition.js');
const { RandomStream } = require('../src/core/random_triggers.js');

const SOURCE_FIELDS = Object.freeze([
  'chaosMarks', 'stunTurns', 'burnTurns',
  'burnDamagePenaltyActive', 'burnActionPending'
]);

function validSourceState() {
  return {
    chaosMarks: 'number_zero',
    stunTurns: 'number_zero',
    burnTurns: 'number_zero',
    burnDamagePenaltyActive: 'boolean_false',
    burnActionPending: 'boolean_false'
  };
}

function makeCombatant(id, side = 'ally') {
  const unit = effects.makeCombatant({
    id, side, class: 'Warrior', maxHP: 100, hp: 100,
    attackCore: 100, attackEquipment: 0, petAttackContribution: 0,
    defenseCore: 100, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
    resource: 0, resourceMax: 100, tokens: 5, tokensMax: 10
  });
  unit.sourceFieldStates = validSourceState();
  for (const field of SOURCE_FIELDS) {
    assert.equal(Object.hasOwn(unit, field), true, 'fixture requires own ' + field);
  }
  return unit;
}

function assertNativeStateError(fn, field, reason) {
  assert.throws(fn, error => {
    assert.equal(error?.code, 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID');
    assert.equal(error.field, field);
    assert.equal(error.reason, reason);
    assert.equal(Object.hasOwn(error, 'value'), false,
      'status diagnostics must not retain a raw source value');
    return true;
  });
}

{
  const valid = makeCombatant('native-status-valid');
  assert.equal(NativeTransition.validateNativeCombatant(valid, 'attacker', { role: 'attacker' }), valid);
  assert.equal(NativeTransition.validateNativeCombatant(valid, 'defender', { role: 'defender' }), valid);

  // This terminal tuple is intentional: Burn's clock is exhausted, its
  // persistent penalty flag is clear, and the final-action latch remains set.
  Object.assign(valid, {
    burnTurns: 0,
    burnDamagePenaltyActive: false,
    burnActionPending: true
  });
  valid.sourceFieldStates.burnTurns = 'number_zero';
  valid.sourceFieldStates.burnDamagePenaltyActive = 'boolean_false';
  valid.sourceFieldStates.burnActionPending = 'boolean_true';
  assert.equal(NativeTransition.validateNativeCombatant(valid, 'final-action', {
    role: 'attacker'
  }), valid);
}

for (const [label, field, value, state, role] of [
  ['malformed-string-clock', 'burnTurns', '3', 'nonempty_string', 'attacker'],
  ['negative-stun-clock', 'stunTurns', -1, 'number_negative', 'defender'],
  ['fractional-burn-clock', 'burnTurns', 1.5, 'number_positive', 'attacker']
]) {
  const unit = makeCombatant('native-status-' + label);
  unit[field] = value;
  unit.sourceFieldStates[field] = state;
  assertNativeStateError(
    () => NativeTransition.validateNativeCombatant(unit, label, { role }),
    field, 'invalid_nonnegative_safe_integer');
}

{
  const absent = makeCombatant('native-status-absent');
  delete absent.burnActionPending;
  absent.sourceFieldStates.burnActionPending = 'absent';
  assertNativeStateError(
    () => NativeTransition.validateNativeCombatant(absent, 'absent', { role: 'attacker' }),
    'burnActionPending', 'absent');
}

{
  const inherited = makeCombatant('native-status-inherited');
  delete inherited.burnTurns;
  inherited.sourceFieldStates.burnTurns = 'inherited';
  const prototype = Object.create(Object.getPrototypeOf(inherited));
  Object.defineProperty(prototype, 'burnTurns', {
    configurable: true, enumerable: true, value: 1
  });
  Object.setPrototypeOf(inherited, prototype);
  assertNativeStateError(
    () => NativeTransition.validateNativeCombatant(inherited, 'inherited', { role: 'attacker' }),
    'burnTurns', 'inherited');
}

{
  const accessor = makeCombatant('native-status-accessor');
  let getterCalls = 0;
  Object.defineProperty(accessor, 'burnActionPending', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return false; }
  });
  accessor.sourceFieldStates.burnActionPending = 'accessor';
  assertNativeStateError(
    () => NativeTransition.validateNativeCombatant(accessor, 'accessor', { role: 'attacker' }),
    'burnActionPending', 'accessor');
  assert.equal(getterCalls, 0, 'Native validation must not invoke a status getter');
}

{
  const inconsistent = makeCombatant('native-status-inconsistent-burn');
  Object.assign(inconsistent, {
    burnTurns: 0,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  inconsistent.sourceFieldStates.burnTurns = 'number_zero';
  inconsistent.sourceFieldStates.burnDamagePenaltyActive = 'boolean_true';
  inconsistent.sourceFieldStates.burnActionPending = 'boolean_false';
  assertNativeStateError(
    () => NativeTransition.validateNativeCombatant(inconsistent, 'inconsistent', {
      role: 'attacker'
    }),
    'burnTurns/burnDamagePenaltyActive/burnActionPending', 'inconsistent_burn_tuple');
}

{
  const mismatched = makeCombatant('native-status-source-state-mismatch');
  mismatched.burnActionPending = true;
  mismatched.sourceFieldStates.burnActionPending = 'boolean_false';
  assertNativeStateError(
    () => NativeTransition.validateNativeCombatant(mismatched, 'mismatched', {
      role: 'attacker'
    }),
    'burnActionPending', 'source_state_value_mismatch');
}

// Role-specific checks do not demand fields the current exchange does not
// consume: an attacking unit's Stun clock is handled by owner-turn preparation,
// while a defending unit's Chaos counter is not read by this exchange.
{
  const attacker = makeCombatant('native-status-role-attacker');
  delete attacker.stunTurns;
  attacker.sourceFieldStates.stunTurns = 'absent';
  assert.equal(NativeTransition.validateNativeCombatant(attacker, 'role-attacker', {
    role: 'attacker'
  }), attacker);

  const defender = makeCombatant('native-status-role-defender', 'enemy');
  delete defender.chaosMarks;
  defender.sourceFieldStates.chaosMarks = 'absent';
  assert.equal(NativeTransition.validateNativeCombatant(defender, 'role-defender', {
    role: 'defender'
  }), defender);
}

// The transition revalidates its committed Native roster before debiting the
// actor or entering resolveAttack. Malformed target Stun must not progress.
{
  const actor = makeCombatant('native-transition-actor', 'ally');
  const target = makeCombatant('native-transition-target', 'enemy');
  target.stunTurns = 1.5;
  target.sourceFieldStates.stunTurns = 'number_positive';
  const before = structuredClone([actor, target]);
  const transition = NativeTransition.createNativeActionTransition();
  const action = {
    actorId: actor.id,
    targetId: target.id,
    skill: { name: 'Slash', kind: 'atk', cost: 0 },
    turnBonus: 0,
    turnBonusDeclared: true,
    resourceTransition: null,
    resourceTransitionDeclared: true,
    tokenTransition: {
      cost: 1, gain: 0, max: 10,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: false
    },
    procConfig: [],
    procCatalogComplete: true
  };
  assertNativeStateError(
    () => transition([actor, target], action, { rng: new RandomStream(17) }),
    'stunTurns', 'invalid_nonnegative_safe_integer');
  assert.deepEqual([actor, target], before,
    'invalid Native state must not mutate the source roster');
  assert.equal(actor.tokens, 5,
    'invalid Native state must reject before the actor token debit');
  assert.equal(actor.hp, 100);
  assert.equal(target.hp, 100);
}

console.log('Native transition mechanic-state contract passed: descriptor/source-state binding, role-aware Stun/Burn validation, final-action latch and pre-debit rejection');
