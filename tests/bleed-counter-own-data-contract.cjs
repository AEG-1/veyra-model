'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function makeTarget(id, overrides = {}) {
  return api.effects.makeCombatant({
    id,
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    ...overrides
  });
}

function assertBleedRejected(target, field, reason) {
  let error;
  try {
    api.effects.addBleed(target, 1, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, field + ' must reject before Bleed state is changed');
  assert.equal(error.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(error.field, field);
  assert.equal(error.reason, reason);
}

{
  const target = makeTarget('bleed-own-data-valid');
  api.effects.addBleed(target, 1, 2);
  assert.equal(target.bleedStacks, 1);
  assert.equal(target.bleedTurns, 2);

  api.effects.addBleed(target, 1, 1);
  assert.equal(target.bleedStacks, 2,
    'reapplying Bleed adds stacks up to the existing cap');
  assert.equal(target.bleedTurns, 2,
    'a shorter reapplication does not shorten the existing duration');

  api.effects.addBleed(target, 8, 5);
  assert.equal(target.bleedStacks, 3);
  assert.equal(target.bleedTurns, 5);
}

{
  const target = makeTarget('bleed-own-accessor', { bleedTurns: 2 });
  let getterCalls = 0;
  Object.defineProperty(target, 'bleedStacks', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 1;
    }
  });
  assertBleedRejected(target, 'bleedStacks', 'accessor');
  assert.equal(getterCalls, 0, 'own Bleed counter getters must never execute');
  assert.equal(target.bleedTurns, 2);
}

{
  const target = makeTarget('bleed-inherited-accessor', { bleedStacks: 1 });
  delete target.bleedTurns;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'bleedTurns', {
    configurable: true,
    get() {
      getterCalls += 1;
      return 2;
    }
  });
  Object.setPrototypeOf(target, prototype);
  assertBleedRejected(target, 'bleedTurns', 'missing_own_data');
  assert.equal(getterCalls, 0, 'inherited Bleed counter getters must never execute');
  assert.equal(target.bleedStacks, 1);
}

{
  const target = makeTarget('bleed-proxy-descriptor', { bleedStacks: 1, bleedTurns: 2 });
  let descriptorTrapCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'bleedTurns') {
        descriptorTrapCalls += 1;
        throw new Error('Bleed counter reflection failure must be normalized');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  assertBleedRejected(proxy, 'bleedStacks/bleedTurns', 'reflection_failure');
  assert.equal(descriptorTrapCalls, 1, 'the failed paired-counter descriptor is queried once');
  assert.equal(target.bleedStacks, 1);
  assert.equal(target.bleedTurns, 2);
}

{
  const target = makeTarget('bleed-inconsistent-pair', { bleedStacks: 1, bleedTurns: 0 });
  assertBleedRejected(target, 'bleedStacks/bleedTurns', 'inconsistent_pair');
  assert.equal(target.bleedStacks, 1);
  assert.equal(target.bleedTurns, 0);
}

{
  const target = makeTarget('bleed-malformed-current-counter', { bleedStacks: 4, bleedTurns: 2 });
  assertBleedRejected(target, 'bleedStacks', 'invalid_value');
  assert.equal(target.bleedStacks, 4);
  assert.equal(target.bleedTurns, 2);
}

{
  const target = makeTarget('bleed-non-writable-pair');
  Object.defineProperty(target, 'bleedTurns', {
    configurable: true,
    enumerable: true,
    writable: false,
    value: 0
  });
  assertBleedRejected(target, 'bleedTurns', 'not_writable');
  assert.equal(target.bleedStacks, 0,
    'both destination descriptors are checked before the first stack update');
  assert.equal(target.bleedTurns, 0);
}

{
  const unsafeTurns = 2 ** 54;
  const target = makeTarget('bleed-unsafe-current-duration', {
    bleedStacks: 1,
    bleedTurns: unsafeTurns
  });
  assertBleedRejected(target, 'bleedTurns', 'invalid_value');
  assert.equal(target.bleedStacks, 1,
    'unsafe existing duration rejects before stack mutation');
  assert.equal(target.bleedTurns, unsafeTurns);
}

{
  const target = makeTarget('bleed-unsafe-incoming-duration');
  const unsafeTurns = 2 ** 54;
  assert.throws(
    () => api.effects.addBleed(target, 1, unsafeTurns),
    error => error instanceof TypeError
      && error.message === 'Bleed duration must be a positive safe integer number of owner turns'
  );
  assert.equal(target.bleedStacks, 0,
    'unsafe incoming duration rejects before creating stacks');
  assert.equal(target.bleedTurns, 0,
    'unsafe incoming duration rejects before creating a duration');
}

console.log('Bleed paired-counter own-data contract passed: normal stack/refresh semantics preserved; own/inherited accessors, malformed pairs, Proxy reflection failures and non-writable ledgers reject before partial mutation.');
