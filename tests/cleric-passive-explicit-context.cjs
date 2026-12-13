'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const effects = api.effects;

function makeCombatant(id, side, className, { hp = 500, maxHP = 1000, ...fields } = {}) {
  return effects.makeCombatant({
    id, side, class: className, hp, maxHP, tokens: 100, tokensMax: 100,
    ...fields
  });
}

function expectContextError(defender, attacker, options, code, field) {
  const before = structuredClone(defender);
  assert.throws(
    () => effects.clericPassive(defender, attacker, options),
    error => error.code === code && (field == null || error.field === field)
  );
  assert.deepEqual(defender, before,
    'invalid or incomplete passive-trigger context must not mutate the recipient');
}

const attacker = makeCombatant('passive-attacker', 'enemy', 'Warrior');

// The two trigger facts are required inputs. Neither an omitted context nor a
// partial context may silently mean "not Mirror" and "positive damage".
for (const [options, field] of [
  [undefined, null],
  [{}, null],
  [{ mirror: false }, 'incomingDamage'],
  [{ incomingDamage: 10 }, 'mirror']
]) {
  const defender = makeCombatant('passive-incomplete-' + String(field), 'ally', 'Cleric');
  expectContextError(defender, attacker, options,
    'STRATEGY_CLERIC_PASSIVE_CONTEXT_INCOMPLETE', field);
}

const invalidContexts = [
  [[], null],
  [{ mirror: 'false', incomingDamage: 10 }, 'mirror'],
  [{ mirror: null, incomingDamage: 10 }, 'mirror'],
  [{ mirror: false, incomingDamage: '10' }, 'incomingDamage'],
  [{ mirror: false, incomingDamage: -1 }, 'incomingDamage'],
  [{ mirror: false, incomingDamage: NaN }, 'incomingDamage'],
  [{ mirror: false, incomingDamage: Infinity }, 'incomingDamage'],
  [{ mirror: false, incomingDamage: null }, 'incomingDamage']
];
for (const [index, [options, field]] of invalidContexts.entries()) {
  const defender = makeCombatant('passive-invalid-' + index, 'ally', 'Cleric');
  expectContextError(defender, attacker, options,
    'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID', field);
}

const inheritedContext = Object.create({ mirror: false, incomingDamage: 10 });
expectContextError(
  makeCombatant('passive-inherited', 'ally', 'Cleric'),
  attacker,
  inheritedContext,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
  'mirror'
);

let mirrorGetterRead = false;
const accessorContext = { incomingDamage: 10 };
Object.defineProperty(accessorContext, 'mirror', {
  enumerable: true,
  get() {
    mirrorGetterRead = true;
    return false;
  }
});
expectContextError(
  makeCombatant('passive-accessor', 'ally', 'Cleric'),
  attacker,
  accessorContext,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
  'mirror'
);
assert.equal(mirrorGetterRead, false, 'accessor context is rejected without invoking its getter');

// Explicit negative trigger contexts are valid observations, but do not heal.
for (const [index, options] of [
  [{ mirror: true, incomingDamage: 10 }],
  [{ mirror: false, incomingDamage: 0 }]
].entries()) {
  const defender = makeCombatant('passive-noop-' + index, 'ally', 'Cleric');
  const before = structuredClone(defender);
  assert.equal(effects.clericPassive(defender, attacker, options), null);
  assert.deepEqual(defender, before);
}

// The declared deterministic amount applies only to the supported defender
// line and a non-line attacker, with explicit non-Mirror positive-damage input.
for (const className of ['Cleric', 'Saint', 'Inquisitor']) {
  const defender = makeCombatant('passive-' + className, 'ally', className);
  const result = effects.clericPassive(defender, attacker, {
    mirror: false,
    incomingDamage: 10
  });
  assert.equal(result.source, 'Cleric Passive');
  assert.equal(result.input, 15);
  assert.equal(result.healed, 15);
  assert.equal(defender.hp, 515);
}

// Recipient Poison retains the maintained half-heal behavior.
const poisonedDefender = makeCombatant('passive-poisoned', 'ally', 'Cleric', {
  poisonTurns: 1
});
const poisonedResult = effects.clericPassive(poisonedDefender, attacker, {
  mirror: false,
  incomingDamage: 10
});
assert.equal(poisonedResult.healed, 7.5);
assert.equal(poisonedDefender.hp, 507.5);

// The already-modeled eligibility exclusions remain intact.
for (const [index, defender, source] of [
  [0, makeCombatant('passive-non-healer', 'ally', 'Mage'), attacker],
  [1, makeCombatant('passive-healer-attacker', 'ally', 'Cleric'), makeCombatant('passive-healer-source', 'enemy', 'Saint')],
  [2, makeCombatant('passive-defeated', 'ally', 'Inquisitor', { hp: 0 }), attacker]
]) {
  const before = structuredClone(defender);
  assert.equal(effects.clericPassive(defender, source, {
    mirror: false,
    incomingDamage: 10
  }), null);
  assert.deepEqual(defender, before, 'ineligible passive context must not mutate the recipient: ' + index);
}

console.log('Cleric Passive context contract passed: explicit typed mirror/damage gates, no implicit activation, no mutation on invalid context, and preserved class/Poison behavior');
