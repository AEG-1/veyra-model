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


function assertBleedOwnerTurnRejected(target, field, reason) {
  let error;
  try { api.effects.advanceOwnerTurn(target); } catch (caught) { error = caught; }
  assert.ok(error, field + ' must reject before any owner-end mutation');
  assert.equal(error.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(error.field, field);
  assert.equal(error.reason, reason);
}

// Owner-turn ticking reuses the same paired own-data snapshot as application.
{
  const target = makeTarget('bleed-owner-turn-decrement', {
    bleedStacks: 3, bleedTurns: 2, dotOwnerStartTicksApplied: true
  });
  const result = api.effects.advanceOwnerTurn(target);
  assert.equal(target.bleedStacks, 3);
  assert.equal(target.bleedTurns, 1);
  assert.equal(result.dotDurationBefore.bleedStacks, 3);
  assert.equal(result.dotDurationBefore.bleedTurns, 2);
  assert.equal(result.dotDurationAfter.bleedStacks, 3);
  assert.equal(result.dotDurationAfter.bleedTurns, 1);
  assert.equal(target.dotOwnerStartTicksApplied, false);
}

// Expiring Bleed clears the paired stacks and clock together.
{
  const target = makeTarget('bleed-owner-turn-expiry', {
    bleedStacks: 2, bleedTurns: 1, dotOwnerStartTicksApplied: true
  });
  const result = api.effects.advanceOwnerTurn(target);
  assert.equal(target.bleedStacks, 0);
  assert.equal(target.bleedTurns, 0);
  assert.deepEqual([result.dotDurationAfter.bleedStacks, result.dotDurationAfter.bleedTurns], [0, 0]);
}

// Unsafe clocks fail before Burn, Miracle Thread, DOT markers or shield clocks mutate.
{
  const target = makeTarget('bleed-owner-turn-unsafe-clock', {
    bleedStacks: 1, bleedTurns: 2 ** 54, dotOwnerStartTicksApplied: true,
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    miracleThreadHealCut: 2, oathShieldCooldown: 2
  });
  const before = {
    bleedStacks: target.bleedStacks, bleedTurns: target.bleedTurns,
    burnTurns: target.burnTurns, burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending, miracleThreadHealCut: target.miracleThreadHealCut,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied, oathShieldCooldown: target.oathShieldCooldown
  };
  assertBleedOwnerTurnRejected(target, 'bleedTurns', 'invalid_value');
  assert.deepEqual({
    bleedStacks: target.bleedStacks, bleedTurns: target.bleedTurns,
    burnTurns: target.burnTurns, burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending, miracleThreadHealCut: target.miracleThreadHealCut,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied, oathShieldCooldown: target.oathShieldCooldown
  }, before, 'invalid Bleed clock prevents partial mutation of every owner-end state');
}

// The owner-turn consumer rejects own and inherited accessors without executing getters.
{
  const target = makeTarget('bleed-owner-turn-own-accessor', {
    bleedStacks: 1, dotOwnerStartTicksApplied: true
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'bleedTurns', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 2; }
  });
  assertBleedOwnerTurnRejected(target, 'bleedTurns', 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(target.bleedStacks, 1);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}
{
  const target = makeTarget('bleed-owner-turn-inherited-accessor', {
    bleedStacks: 1, dotOwnerStartTicksApplied: true
  });
  delete target.bleedTurns;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'bleedTurns', {
    configurable: true, get() { getterCalls += 1; return 2; }
  });
  Object.setPrototypeOf(target, prototype);
  assertBleedOwnerTurnRejected(target, 'bleedTurns', 'missing_own_data');
  assert.equal(getterCalls, 0);
  assert.equal(target.bleedStacks, 1);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}

// A Proxy reflection error is normalized once; the raw pair getter is never used.
{
  const target = makeTarget('bleed-owner-turn-proxy-reflection', {
    bleedStacks: 1, bleedTurns: 2, dotOwnerStartTicksApplied: true
  });
  let descriptorCalls = 0;
  let getCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'bleedTurns') {
        descriptorCalls += 1;
        throw new Error('private Bleed owner-end reflection detail');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    },
    get(inner, key, receiver) {
      if (key === 'bleedStacks' || key === 'bleedTurns') getCalls += 1;
      return Reflect.get(inner, key, receiver);
    }
  });
  assertBleedOwnerTurnRejected(proxy, 'bleedStacks/bleedTurns', 'reflection_failure');
  assert.equal(descriptorCalls, 1);
  assert.equal(getCalls, 0);
  assert.equal(target.bleedStacks, 1);
  assert.equal(target.bleedTurns, 2);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}

// Both pair destinations are preflighted before owner-end state writes.
{
  const target = makeTarget('bleed-owner-turn-non-writable-pair', {
    bleedStacks: 1, bleedTurns: 2, dotOwnerStartTicksApplied: true,
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true
  });
  Object.defineProperty(target, 'bleedTurns', {
    configurable: true, enumerable: true, writable: false, value: 2
  });
  assertBleedOwnerTurnRejected(target, 'bleedTurns', 'not_writable');
  assert.equal(target.bleedStacks, 1);
  assert.equal(target.bleedTurns, 2);
  assert.equal(target.burnTurns, 2);
  assert.equal(target.burnDamagePenaltyActive, true);
  assert.equal(target.burnActionPending, true);
  assert.equal(target.dotOwnerStartTicksApplied, true);
}


// Engine proc validation must reject an unsafe Bleed owner-turn duration
// before primary exchange damage mutates either participant. addBleed() already
// requires this same safe-integer contract; the caller preflight must not
// defer rejection until after the attack is committed.
function makeBleedProcFighter(id, side) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
}

for (const invalidDuration of [2 ** 53, 2 ** 54]) {
  const eventKey = 'bleed-proc-unsafe-duration-' + String(invalidDuration);
  const attacker = makeBleedProcFighter(eventKey + '-attacker', 'ally');
  const defender = makeBleedProcFighter(eventKey + '-defender', 'enemy');
  const before = structuredClone([attacker, defender]);

  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55140),
    procConfig: [{
      name: 'bleed-proc-unsafe-duration',
      chance: 1,
      effect: 'bleed',
      duration: invalidDuration
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error instanceof TypeError
    && error.code === 'STRATEGY_STATUS_PROC_INPUT_INVALID'
    && error.effect === 'bleed'
    && error.field === 'duration'
    && /positive safe integer/.test(error.message));
  assert.deepEqual([attacker, defender], before,
    'unsafe Bleed proc duration must reject before any exchange mutation');
}

{
  const attacker = makeBleedProcFighter('bleed-proc-safe-duration-attacker', 'ally');
  const defender = makeBleedProcFighter('bleed-proc-safe-duration-defender', 'enemy');
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'bleed-proc-safe-duration',
    rng: new api.triggers.RandomStream(55141),
    procConfig: [{
      name: 'bleed-proc-safe-duration', chance: 1, effect: 'bleed', duration: 2
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'bleed').applied.turns, 2);
  assert.equal(defender.bleedStacks, 1);
  assert.equal(defender.bleedTurns, 2);
}

console.log('Bleed paired-counter own-data contract passed: application/refresh and owner-turn ticking preserve pair semantics; own/inherited accessors, malformed pairs, unsafe clocks, Proxy reflection failures and non-writable ledgers reject before partial mutation.');
