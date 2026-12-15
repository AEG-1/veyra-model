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

// A Proxy-backed context with a missing required field must not execute
// [[HasProperty]] or [[Get]] while classifying the context as incomplete.
{
  const defender = makeCombatant('passive-proxy-context', 'ally', 'Cleric');
  let hasTrapCalls = 0;
  let getTrapCalls = 0;
  const options = new Proxy({ mirror: false }, {
    has() {
      hasTrapCalls += 1;
      throw new Error('Cleric context validation must not invoke Proxy has');
    },
    get() {
      getTrapCalls += 1;
      throw new Error('Cleric context validation must not read Proxy values');
    }
  });
  expectContextError(
    defender,
    attacker,
    options,
    'STRATEGY_CLERIC_PASSIVE_CONTEXT_INCOMPLETE',
    'incomingDamage'
  );
  assert.equal(hasTrapCalls, 0);
  assert.equal(getTrapCalls, 0);
}

// Inherited accessors are detected by their descriptor and never execute.
{
  let inheritedGetterCalls = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'mirror', {
    configurable: true,
    get() {
      inheritedGetterCalls += 1;
      return false;
    }
  });
  const options = Object.assign(Object.create(prototype), { incomingDamage: 10 });
  expectContextError(
    makeCombatant('passive-inherited-accessor', 'ally', 'Cleric'),
    attacker,
    options,
    'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
    'mirror'
  );
  assert.equal(inheritedGetterCalls, 0);
}

// Own-option descriptor reflection failures are normalized to the existing
// invalid-context contract before the recipient can be healed.
{
  const defender = makeCombatant('passive-own-descriptor-failure', 'ally', 'Cleric');
  const before = structuredClone(defender);
  const options = new Proxy({ mirror: false, incomingDamage: 10 }, {
    getOwnPropertyDescriptor(_target, key) {
      if (key === 'mirror') throw new Error('own context descriptor unavailable');
      return Reflect.getOwnPropertyDescriptor(_target, key);
    }
  });
  expectContextError(
    defender,
    attacker,
    options,
    'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
    'mirror'
  );
  assert.deepEqual(defender, before);
}

// Failure at either prototype-reflection layer must fail closed without
// invoking caller [[HasProperty]]/[[Get]] or changing the recipient.
for (const mode of ['getPrototypeOf', 'prototypeDescriptor']) {
  const defender = makeCombatant('passive-proxy-reflection-' + mode, 'ally', 'Cleric');
  const before = structuredClone(defender);
  let hasTrapCalls = 0;
  let getTrapCalls = 0;
  const own = { incomingDamage: 10 };
  const proxy = new Proxy(own, {
    has() {
      hasTrapCalls += 1;
      throw new Error('Cleric context validation must not invoke Proxy has');
    },
    get() {
      getTrapCalls += 1;
      throw new Error('Cleric context validation must not read Proxy values');
    },
    ...(mode === 'getPrototypeOf' ? {
      getPrototypeOf() {
        throw new Error('Cleric context prototype is not inspectable');
      }
    } : {
      getPrototypeOf() {
        return new Proxy({}, {
          getOwnPropertyDescriptor() {
            throw new Error('Cleric prototype descriptor is not inspectable');
          }
        });
      }
    })
  });
  expectContextError(
    defender,
    attacker,
    proxy,
    'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
    'mirror'
  );
  assert.equal(hasTrapCalls, 0);
  assert.equal(getTrapCalls, 0);
  assert.deepEqual(defender, before);
}

// A hostile Proxy-reported cycle is rejected rather than walking forever.
{
  const defender = makeCombatant('passive-proxy-prototype-cycle', 'ally', 'Cleric');
  const before = structuredClone(defender);
  let proxy;
  let prototypeReads = 0;
  let hasTrapCalls = 0;
  proxy = new Proxy({ incomingDamage: 10 }, {
    has() {
      hasTrapCalls += 1;
      throw new Error('Cleric context validation must not invoke Proxy has');
    },
    getPrototypeOf() {
      prototypeReads += 1;
      return proxy;
    }
  });
  expectContextError(
    defender,
    attacker,
    proxy,
    'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
    'mirror'
  );
  assert.equal(prototypeReads, 2);
  assert.equal(hasTrapCalls, 0);
  assert.deepEqual(defender, before);
}

// Explicit negative trigger contexts are valid observations, but do not heal.
for (const [index, options] of [
  { mirror: true, incomingDamage: 10 },
  { mirror: false, incomingDamage: 0 }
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
