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

// An inherited accessor is rejected by prototype descriptor inspection and
// must not invoke its getter or mutate the Cleric recipient.
{
 let inheritedGetterCalls = 0;
 const prototype = {};
 Object.defineProperty(prototype, 'incomingDamage', {
  configurable: true,
  get() {
   inheritedGetterCalls += 1;
   return 10;
  }
 });
 const options = Object.assign(Object.create(prototype), { mirror: false });
 const defender = makeCombatant('passive-inherited-accessor', 'ally', 'Cleric');
 const before = { hp: defender.hp, alive: defender.alive };
 expectContextError(defender, attacker, options,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID', 'incomingDamage');
 assert.equal(inheritedGetterCalls, 0,
  'inherited context accessors must not execute during Cleric Passive validation');
 assert.deepEqual({ hp: defender.hp, alive: defender.alive }, before,
  'inherited accessor rejection must leave the Cleric recipient unchanged');
}

// A missing required context field must not invoke caller-controlled Proxy
// has/get traps while deciding whether the field is inherited.
{
 const defender = makeCombatant('passive-proxy-missing', 'ally', 'Cleric');
 let hasTrapCalls = 0;
 let getTrapCalls = 0;
 const options = new Proxy({ mirror: false }, {
  has() {
   hasTrapCalls += 1;
   throw new Error('Cleric Passive must not invoke Proxy has');
  },
  get() {
   getTrapCalls += 1;
   throw new Error('Cleric Passive must not read Proxy values');
  }
 });
 expectContextError(defender, attacker, options,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INCOMPLETE', 'incomingDamage');
 assert.equal(hasTrapCalls, 0);
 assert.equal(getTrapCalls, 0);
}

// A revoked Proxy causes Array.isArray() itself to throw. Normalize that
// reflection failure to the same typed context error before touching the
// recipient, rather than leaking a native TypeError.
{
 const defender = makeCombatant('passive-revoked-proxy-options', 'ally', 'Cleric');
 const before = structuredClone(defender);
 const revoked = Proxy.revocable({}, {});
 revoked.revoke();
 expectContextError(
  defender,
  attacker,
  revoked.proxy,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
  null
 );
 assert.deepEqual(defender, before,
  'revoked Proxy options must fail before any Cleric recipient mutation');
}

// Reflection failures on the options Proxy and on a nested prototype Proxy
// are normalized as input errors and leave the recipient untouched.
{
 const options = new Proxy({}, {
  getOwnPropertyDescriptor() {
   throw new Error('Cleric Passive own descriptor reflection unavailable');
  }
 });
 expectContextError(
  makeCombatant('passive-proxy-own-descriptor', 'ally', 'Cleric'),
  attacker,
  options,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
  'mirror'
);
}
{
 const defender = makeCombatant('passive-proxy-prototype-descriptor', 'ally', 'Cleric');
 let hasTrapCalls = 0;
 let getTrapCalls = 0;
 const prototype = new Proxy({}, {
  getOwnPropertyDescriptor() {
   throw new Error('Cleric Passive prototype descriptor reflection unavailable');
  }
 });
 const options = new Proxy({ mirror: false }, {
  has() {
   hasTrapCalls += 1;
   throw new Error('Cleric Passive must not invoke Proxy has');
  },
  get() {
   getTrapCalls += 1;
   throw new Error('Cleric Passive must not read Proxy values');
  },
  getPrototypeOf() {
   return prototype;
  }
 });
 expectContextError(defender, attacker, options,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID', 'incomingDamage');
 assert.equal(hasTrapCalls, 0);
 assert.equal(getTrapCalls, 0);
}

// Proxies can report a cyclic prototype chain; reject it without invoking
// [[HasProperty]] or walking the same prototype repeatedly.
{
 let prototypeReads = 0;
 let hasTrapCalls = 0;
 const cycle = new Proxy({}, {
  getPrototypeOf() {
   prototypeReads += 1;
   return cycle;
  }
 });
 const options = new Proxy({ mirror: false }, {
  has() {
   hasTrapCalls += 1;
   throw new Error('Cleric Passive must not invoke Proxy has');
  },
  getPrototypeOf() {
   return cycle;
  }
 });
 expectContextError(
  makeCombatant('passive-proxy-cycle', 'ally', 'Cleric'),
  attacker,
  options,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
  'incomingDamage'
 );
 assert.equal(prototypeReads, 1,
  'the repeated prototype identity should be rejected before a second read');
 assert.equal(hasTrapCalls, 0,
  'cycle validation must not invoke the options Proxy has trap');
}

// A non-cyclic Proxy can return a fresh prototype on every walk. Bound the
// descriptor traversal so malformed options cannot hang validation forever.
{
 const defender = makeCombatant('passive-proxy-unbounded-prototype', 'ally', 'Cleric');
 let optionsPrototypeReads = 0;
 let prototypeReads = 0;
 let prototypeDescriptorReads = 0;
 let hasTrapCalls = 0;
 let getTrapCalls = 0;
 const makeFreshPrototype = depth => new Proxy({}, {
  getOwnPropertyDescriptor() {
   prototypeDescriptorReads += 1;
   return undefined;
  },
  getPrototypeOf() {
   prototypeReads += 1;
   return depth < 79 ? makeFreshPrototype(depth + 1) : null;
  }
 });
 const options = new Proxy({ mirror: false }, {
  has() {
   hasTrapCalls += 1;
   throw new Error('Cleric Passive must not invoke Proxy has');
  },
  get() {
   getTrapCalls += 1;
   throw new Error('Cleric Passive must not read Proxy values');
  },
  getPrototypeOf() {
   optionsPrototypeReads += 1;
   return makeFreshPrototype(0);
  }
 });
 expectContextError(
  defender,
  attacker,
  options,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
  'incomingDamage'
 );
 assert.equal(optionsPrototypeReads, 1);
 assert.equal(prototypeDescriptorReads, 64);
 assert.equal(prototypeReads, 64);
 assert.equal(hasTrapCalls, 0);
 assert.equal(getTrapCalls, 0);
}

// A Proxy that cannot reveal the options object's prototype must fail
// closed with a typed context error before the Cleric recipient can be healed.
{
 const defender = makeCombatant('passive-proxy-prototype-failure', 'ally', 'Cleric');
 let hasTrapCalls = 0;
 let getTrapCalls = 0;
 const options = new Proxy({ incomingDamage: 10 }, {
  has() {
   hasTrapCalls += 1;
   throw new Error('Cleric Passive must not invoke Proxy has');
  },
  get() {
   getTrapCalls += 1;
   throw new Error('Cleric Passive must not read Proxy values');
  },
  getPrototypeOf() {
   throw new Error('Cleric Passive prototype reflection unavailable');
  }
 });
 expectContextError(
  defender,
  attacker,
  options,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
  'mirror'
 );
 assert.equal(hasTrapCalls, 0);
 assert.equal(getTrapCalls, 0);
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
