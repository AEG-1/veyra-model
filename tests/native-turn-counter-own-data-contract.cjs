'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

function makeActor(id, overrides = {}) {
  return effects.makeCombatant({
    id,
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    ...overrides
  });
}

function prepare(actor) {
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
  return lifecycle.prepareActorTurn([actor], actor.id);
}

function assertRejectedWithoutOwnerStartMutation(actor, field, reason) {
  let error;
  try {
    prepare(actor);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, field + ' must be rejected before owner-start work');
  assert.equal(error.code, 'NATIVE_TURN_STATUS_STATE_INVALID');
  assert.equal(error.field, field);
  assert.equal(error.reason, reason);
  assert.equal(Object.prototype.hasOwnProperty.call(error, 'value'), false,
    'counter diagnostics must not retain the raw field value');
  assert.equal(Object.prototype.hasOwnProperty.call(error, 'actorId'), false,
    'counter diagnostics must not retain a combatant identity');
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'rejected status input must not mark the owner-start DOT phase as applied');
  assert.equal(actor.hp, 1000, 'rejected status input must not apply owner-start damage');
}

{
  const valid = makeActor('native-counter-valid', { poisonTurns: 1, bleedStacks: 0, bleedTurns: 0 });
  const result = prepare(valid);
  assert.equal(result.skip, false);
  assert.equal(valid.dotOwnerStartTicksApplied, true);
  assert.equal(valid.hp, 990,
    'a validated own-data Poison counter still runs its ordinary owner-start tick');
}

{
  const actor = makeActor('native-counter-own-accessor');
  let getterCalls = 0;
  Object.defineProperty(actor, 'poisonTurns', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 0;
    }
  });
  assertRejectedWithoutOwnerStartMutation(actor, 'poisonTurns', 'accessor');
  assert.equal(getterCalls, 0, 'own status-counter getter must never execute');
}

{
  const actor = makeActor('native-counter-inherited-accessor');
  delete actor.bleedTurns;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(actor));
  Object.defineProperty(prototype, 'bleedTurns', {
    configurable: true,
    get() {
      getterCalls += 1;
      return 0;
    }
  });
  Object.setPrototypeOf(actor, prototype);
  assertRejectedWithoutOwnerStartMutation(actor, 'bleedTurns', 'missing_own_data');
  assert.equal(getterCalls, 0, 'inherited status-counter getter must never execute');
}

{
  const actor = makeActor('native-counter-proxy-descriptor');
  let descriptorTrapCalls = 0;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'reviveShieldTurns') {
        descriptorTrapCalls += 1;
        throw new Error('status descriptor failure must be normalized');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assertRejectedWithoutOwnerStartMutation(proxy, 'reviveShieldTurns', 'reflection_failure');
  assert.equal(descriptorTrapCalls, 1,
    'a failing optional status-counter descriptor is queried once and never retried');
  assert.equal(actor.dotOwnerStartTicksApplied, false);
  assert.equal(actor.hp, 1000);
}

{
  const actor = makeActor('native-counter-unsafe-actor-start', {
    burnTurns: 2 ** 54
  });
  assertRejectedWithoutOwnerStartMutation(actor, 'burnTurns', 'invalid_value');
}

{
  const actor = makeActor('native-counter-unsafe-owner-end', {
    oathShieldCooldown: 2 ** 54
  });
  assertRejectedWithoutOwnerStartMutation(actor, 'oathShieldCooldown', 'invalid_value');
}

console.log('Native turn counter own-data contract passed: own data values validate; own/inherited accessors and Proxy descriptor failures reject without getter execution or owner-start mutation.');
