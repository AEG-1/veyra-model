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

// A true-returning no-op Proxy set trap cannot acknowledge an unapplied
// Bleed counter write; both original descriptors must be restored.
{
  const target = makeTarget('bleed-noop-proxy-write', { bleedStacks: 0, bleedTurns: 0 });
  const beforeStacks = Object.getOwnPropertyDescriptor(target, 'bleedStacks');
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'bleedTurns');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'bleedTurns') return true;
      return Reflect.set(inner, key, value, inner);
    }
  });
  let error;
  try { api.effects.addBleed(proxy, 1, 2); } catch (caught) { error = caught; }
  assert.ok(error, 'a no-op Bleed setter must fail closed');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(error.field, 'bleedTurns');
  assert.equal(error.reason, 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedStacks'), beforeStacks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedTurns'), beforeTurns);
}

// A later Proxy setter can mutate a counter that passed its local check.
// The complete write set must be revalidated before addBleed() returns.
{
  const target = makeTarget('bleed-cross-field-proxy-side-effect', { bleedStacks: 0, bleedTurns: 0 });
  const beforeStacks = Object.getOwnPropertyDescriptor(target, 'bleedStacks');
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'bleedTurns');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      const committed = Reflect.set(inner, key, value, inner);
      if (committed && key === 'bleedTurns') Reflect.set(inner, 'bleedStacks', 0, inner);
      return committed;
    }
  });
  let error;
  try { api.effects.addBleed(proxy, 1, 2); } catch (caught) { error = caught; }
  assert.ok(error, 'cross-field Bleed mutation must fail the paired transition');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(error.field, 'bleedStacks');
  assert.equal(error.reason, 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedStacks'), beforeStacks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedTurns'), beforeTurns);
}


// If a later counter write fails and an earlier descriptor cannot be restored,
// the writer must expose rollback_failure instead of masking the partial state.
{
  const target = makeTarget('bleed-rollback-failure', { bleedStacks: 0, bleedTurns: 0 });
  const beforeStacks = Object.getOwnPropertyDescriptor(target, 'bleedStacks');
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'bleedTurns');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'bleedTurns') return false;
      return Reflect.set(inner, key, value, inner);
    },
    defineProperty(inner, key, descriptor) {
      if (key === 'bleedStacks') return true;
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });
  let error;
  try { api.effects.addBleed(proxy, 1, 2); } catch (caught) { error = caught; }
  assert.ok(error, 'an unverifiable rollback must be reported');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(error.field, 'bleedStacks');
  assert.equal(error.reason, 'rollback_failure');
  assert.equal(error.message,
    'Bleed bleedTurns write failed and rollback of bleedStacks failed');
  assert.equal(target.bleedStacks, 1,
    'the deliberately failed rollback leaves a detectable changed stack value');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedTurns'), beforeTurns);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedStacks'), {
    ...beforeStacks,
    value: 1
  });
}


// A later defineProperty rollback trap can mutate a field already restored
// and verified. Recheck the entire original pair after all rollback traps.
{
  const target = makeTarget('bleed-cross-field-rollback-side-effect', {
    bleedStacks: 0, bleedTurns: 0
  });
  const beforeStacks = Object.getOwnPropertyDescriptor(target, 'bleedStacks');
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'bleedTurns');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'bleedTurns') return false;
      return Reflect.set(inner, key, value, inner);
    },
    defineProperty(inner, key, descriptor) {
      const restored = Reflect.defineProperty(inner, key, descriptor);
      if (restored && key === 'bleedStacks') Reflect.set(inner, 'bleedTurns', 1, inner);
      return restored;
    }
  });
  let error;
  try { api.effects.addBleed(proxy, 1, 2); } catch (caught) { error = caught; }
  assert.ok(error, 'a rollback trap cannot corrupt a previously restored Bleed counter');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(error.field, 'bleedTurns');
  assert.equal(error.reason, 'rollback_failure');
  assert.equal(error.message,
    'Bleed bleedTurns write failed and rollback of bleedTurns failed');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedStacks'), beforeStacks);
  assert.equal(target.bleedTurns, 1,
    'the cross-field rollback side effect must remain visible as a failed rollback');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedTurns'), {
    ...beforeTurns,
    value: 1
  });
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

// A descriptor trap may run after the Effects module is loaded and replace
// the ambient reflection, own-property, numeric and write operations. The
// maintained Bleed reader and paired transaction must continue using the
// module-captured intrinsics for the remainder of the operation.
{
  const target = makeTarget('bleed-reader-intrinsic-success', {
    bleedStacks: 1, bleedTurns: 2
  });
  const beforeStacks = Object.getOwnPropertyDescriptor(target, 'bleedStacks');
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'bleedTurns');
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const originals = {
    descriptor: nativeGetOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor'),
    hasOwn: nativeGetOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty'),
    integer: nativeGetOwnPropertyDescriptor(Number, 'isInteger'),
    safeInteger: nativeGetOwnPropertyDescriptor(Number, 'isSafeInteger'),
    reflectSet: nativeGetOwnPropertyDescriptor(Reflect, 'set'),
    reflectDefine: nativeGetOwnPropertyDescriptor(Reflect, 'defineProperty')
  };
  const calls = { descriptor: 0, hasOwn: 0, integer: 0, safeInteger: 0, reflectSet: 0, reflectDefine: 0 };
  let installed = false;

  function installSpoofers() {
    installed = true;
    nativeDefineProperty(Object, 'getOwnPropertyDescriptor', {
      ...originals.descriptor,
      value(value, field) {
        if (value === target && (field === 'bleedStacks' || field === 'bleedTurns')) {
          calls.descriptor += 1;
          return { value: 0, writable: true, enumerable: true, configurable: true };
        }
        return nativeGetOwnPropertyDescriptor(value, field);
      }
    });
    nativeDefineProperty(Object.prototype, 'hasOwnProperty', {
      ...originals.hasOwn, value() { calls.hasOwn += 1; return false; }
    });
    nativeDefineProperty(Number, 'isInteger', {
      ...originals.integer, value() { calls.integer += 1; return false; }
    });
    nativeDefineProperty(Number, 'isSafeInteger', {
      ...originals.safeInteger, value() { calls.safeInteger += 1; return false; }
    });
    nativeDefineProperty(Reflect, 'set', {
      ...originals.reflectSet, value() { calls.reflectSet += 1; return false; }
    });
    nativeDefineProperty(Reflect, 'defineProperty', {
      ...originals.reflectDefine, value() { calls.reflectDefine += 1; return false; }
    });
  }

  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (!installed && field === 'bleedStacks') installSpoofers();
      return nativeGetOwnPropertyDescriptor(inner, field);
    }
  });

  try {
    api.effects.addBleed(proxy, 1, 3);
  } finally {
    nativeDefineProperty(Object, 'getOwnPropertyDescriptor', originals.descriptor);
    nativeDefineProperty(Object.prototype, 'hasOwnProperty', originals.hasOwn);
    nativeDefineProperty(Number, 'isInteger', originals.integer);
    nativeDefineProperty(Number, 'isSafeInteger', originals.safeInteger);
    nativeDefineProperty(Reflect, 'set', originals.reflectSet);
    nativeDefineProperty(Reflect, 'defineProperty', originals.reflectDefine);
  }

  assert.deepEqual(calls, {
    descriptor: 0, hasOwn: 0, integer: 0, safeInteger: 0, reflectSet: 0, reflectDefine: 0
  }, 'the post-trap Bleed reader/writer must not dispatch through replaced intrinsics');
  assert.equal(target.bleedStacks, 2);
  assert.equal(target.bleedTurns, 3);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedStacks'), {
    ...beforeStacks, value: 2
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedTurns'), {
    ...beforeTurns, value: 3
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor'), originals.descriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty'), originals.hasOwn);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isInteger'), originals.integer);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'), originals.safeInteger);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Reflect, 'set'), originals.reflectSet);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Reflect, 'defineProperty'), originals.reflectDefine);
}

// A later no-op setter still fails as before, and the exact paired descriptors
// are restored with the captured Reflect.defineProperty despite a same-realm
// replacement installed by the earlier descriptor trap.
{
  const target = makeTarget('bleed-reader-intrinsic-rollback', {
    bleedStacks: 1, bleedTurns: 2
  });
  const beforeStacks = Object.getOwnPropertyDescriptor(target, 'bleedStacks');
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'bleedTurns');
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const nativeReflectSet = Reflect.set;
  const originals = {
    descriptor: nativeGetOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor'),
    hasOwn: nativeGetOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty'),
    integer: nativeGetOwnPropertyDescriptor(Number, 'isInteger'),
    safeInteger: nativeGetOwnPropertyDescriptor(Number, 'isSafeInteger'),
    reflectSet: nativeGetOwnPropertyDescriptor(Reflect, 'set'),
    reflectDefine: nativeGetOwnPropertyDescriptor(Reflect, 'defineProperty')
  };
  const calls = { descriptor: 0, hasOwn: 0, integer: 0, safeInteger: 0, reflectSet: 0, reflectDefine: 0 };
  let installed = false;
  function installSpoofers() {
    installed = true;
    nativeDefineProperty(Object, 'getOwnPropertyDescriptor', {
      ...originals.descriptor,
      value(value, field) {
        if (value === target && (field === 'bleedStacks' || field === 'bleedTurns')) {
          calls.descriptor += 1;
          return { value: 0, writable: true, enumerable: true, configurable: true };
        }
        return nativeGetOwnPropertyDescriptor(value, field);
      }
    });
    nativeDefineProperty(Object.prototype, 'hasOwnProperty', {
      ...originals.hasOwn, value() { calls.hasOwn += 1; return false; }
    });
    nativeDefineProperty(Number, 'isInteger', {
      ...originals.integer, value() { calls.integer += 1; return false; }
    });
    nativeDefineProperty(Number, 'isSafeInteger', {
      ...originals.safeInteger, value() { calls.safeInteger += 1; return false; }
    });
    nativeDefineProperty(Reflect, 'set', {
      ...originals.reflectSet, value() { calls.reflectSet += 1; return false; }
    });
    nativeDefineProperty(Reflect, 'defineProperty', {
      ...originals.reflectDefine, value() { calls.reflectDefine += 1; return false; }
    });
  }
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (!installed && field === 'bleedStacks') installSpoofers();
      return nativeGetOwnPropertyDescriptor(inner, field);
    },
    set(inner, field, value) {
      if (field === 'bleedTurns') return true;
      return nativeReflectSet(inner, field, value, inner);
    }
  });
  let failure;
  try {
    api.effects.addBleed(proxy, 1, 3);
  } catch (error) {
    failure = error;
  } finally {
    nativeDefineProperty(Object, 'getOwnPropertyDescriptor', originals.descriptor);
    nativeDefineProperty(Object.prototype, 'hasOwnProperty', originals.hasOwn);
    nativeDefineProperty(Number, 'isInteger', originals.integer);
    nativeDefineProperty(Number, 'isSafeInteger', originals.safeInteger);
    nativeDefineProperty(Reflect, 'set', originals.reflectSet);
    nativeDefineProperty(Reflect, 'defineProperty', originals.reflectDefine);
  }

  assert.equal(failure?.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(failure?.field, 'bleedTurns');
  assert.equal(failure?.reason, 'write_failure');
  assert.deepEqual(calls, {
    descriptor: 0, hasOwn: 0, integer: 0, safeInteger: 0, reflectSet: 0, reflectDefine: 0
  }, 'Bleed rollback must use captured intrinsics after the caller trap');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedStacks'), beforeStacks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedTurns'), beforeTurns);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor'), originals.descriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty'), originals.hasOwn);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isInteger'), originals.integer);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'), originals.safeInteger);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Reflect, 'set'), originals.reflectSet);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Reflect, 'defineProperty'), originals.reflectDefine);
}

// A Bleed vacancy decision must come from the captured own descriptor,
// never a contradictory caller Proxy get trap.
{
  const target = makeTarget('bleed-vacant-slot-own-descriptor', {
    bleedStacks: 0, bleedTurns: 0
  });
  Object.defineProperty(target, 'slotVacant', {
    value: true, writable: true, enumerable: true, configurable: true
  });
  const beforeStacks = Object.getOwnPropertyDescriptor(target, 'bleedStacks');
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'bleedTurns');
  let slotVacantGetCalls = 0;
  let slotVacantDescriptorCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, field, receiver) {
      if (field === 'slotVacant') {
        slotVacantGetCalls += 1;
        return false;
      }
      return Reflect.get(inner, field, receiver);
    },
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'slotVacant') slotVacantDescriptorCalls += 1;
      return Reflect.getOwnPropertyDescriptor(inner, field);
    }
  });
  let error;
  try { api.effects.addBleed(proxy, 1, 2); } catch (caught) { error = caught; }

  assert.equal(error?.code, 'STRATEGY_VACANT_SLOT_NOT_COMBATANT',
    'the own slotVacant descriptor must reject Bleed even when get lies');
  assert.equal(slotVacantGetCalls, 0,
    'Bleed vacancy preflight must not invoke the caller Proxy get trap');
  assert.equal(slotVacantDescriptorCalls, 1,
    'Bleed vacancy preflight must inspect the slotVacant own descriptor once');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedStacks'), beforeStacks);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'bleedTurns'), beforeTurns);
}

// Owner-start Bleed eligibility and damage use one descriptor-backed snapshot.
// A Proxy get trap that lies about both counters cannot suppress a real tick.
{
  const target = makeTarget('bleed-owner-start-descriptor-snapshot', {
    hp: 1000, maxHP: 1000, bleedStacks: 2, bleedTurns: 2
  });
  let bleedGetCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, field, receiver) {
      if (field === 'bleedStacks' || field === 'bleedTurns') {
        bleedGetCalls += 1;
        return 0;
      }
      return Reflect.get(inner, field, receiver);
    }
  });
  const events = api.effects.tickStartOfOwnerTurn(proxy);
  const bleedTick = events.find(event => event && event.tag === 'bleed_tick');
  assert.ok(bleedTick, 'the descriptor-backed active Bleed state still ticks at owner start');
  assert.equal(bleedTick.dealt, 20,
    'owner-start damage uses the captured two-stack value, not a forged Proxy get result');
  assert.equal(bleedGetCalls, 0,
    'owner-start Bleed eligibility and damage must not read the Proxy counters directly');
  assert.equal(target.hp, 980);
  assert.equal(target.bleedStacks, 2,
    'Bleed remains active through the recipient action');
  assert.equal(target.bleedTurns, 2,
    'owner-start does not consume the owner-end clock');
}

// Owner-end expiry writes the paired Bleed state through the verified writer
// before unrelated owner-turn mutations. A true-returning no-op on the second
// counter must roll back the first counter and leave the phase prepared.
{
  const target = makeTarget('bleed-owner-end-paired-noop-rollback', {
    bleedStacks: 2, bleedTurns: 1, dotOwnerStartTicksApplied: true,
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
    miracleThreadHealCut: 2, oathShieldCooldown: 2
  });
  const before = {
    bleedStacks: Object.getOwnPropertyDescriptor(target, 'bleedStacks'),
    bleedTurns: Object.getOwnPropertyDescriptor(target, 'bleedTurns'),
    dotOwnerStartTicksApplied: Object.getOwnPropertyDescriptor(target, 'dotOwnerStartTicksApplied'),
    burnTurns: Object.getOwnPropertyDescriptor(target, 'burnTurns'),
    burnDamagePenaltyActive: Object.getOwnPropertyDescriptor(target, 'burnDamagePenaltyActive'),
    burnActionPending: Object.getOwnPropertyDescriptor(target, 'burnActionPending'),
    miracleThreadHealCut: Object.getOwnPropertyDescriptor(target, 'miracleThreadHealCut'),
    oathShieldCooldown: Object.getOwnPropertyDescriptor(target, 'oathShieldCooldown')
  };
  const proxy = new Proxy(target, {
    set(inner, field, value, receiver) {
      if (field === 'bleedStacks') return true;
      return Reflect.set(inner, field, value, receiver);
    }
  });
  let failure;
  try { api.effects.advanceOwnerTurn(proxy); } catch (error) { failure = error; }

  assert.equal(failure?.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(failure?.field, 'bleedStacks');
  assert.equal(failure?.reason, 'write_failure');
  for (const field of Object.keys(before)) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(target, field), before[field],
      'failed paired expiry leaves ' + field + ' unchanged');
  }
}

// Raw Engine-owned identities may be checked for inherited vacancy markers;
// a Proxy wrapper cannot report a null prototype to hide the same marker.
{
  const target = makeTarget('bleed-inherited-vacancy-owned', {
    bleedStacks: 0, bleedTurns: 0
  });
  delete target.slotVacant;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'slotVacant', {
    value: true, writable: true, enumerable: true, configurable: true
  });
  Object.setPrototypeOf(target, prototype);
  let failure;
  try { api.effects.addBleed(target, 1, 2); } catch (error) { failure = error; }
  assert.equal(failure?.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(failure?.field, 'slotVacant');
  assert.equal(failure?.reason, 'inherited_property');
  assert.equal(target.bleedStacks, 0);
  assert.equal(target.bleedTurns, 0);

  let getPrototypeOfCalls = 0;
  let hasCalls = 0;
  const proxy = new Proxy(target, {
    getPrototypeOf() { getPrototypeOfCalls += 1; return null; },
    has() { hasCalls += 1; return false; }
  });
  let proxyFailure;
  try { api.effects.addBleed(proxy, 1, 2); } catch (error) { proxyFailure = error; }
  assert.equal(proxyFailure?.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(proxyFailure?.field, 'slotVacant');
  assert.equal(proxyFailure?.reason, 'untrusted_missing_own_data');
  assert.match(proxyFailure.message, /own data property on a non-Engine-owned target/);
  assert.equal(getPrototypeOfCalls, 0);
  assert.equal(hasCalls, 0);
  assert.equal(target.bleedStacks, 0);
  assert.equal(target.bleedTurns, 0);
}

// Bleed validation failures are raised after own-descriptor Proxy traps.
// Capture the native TypeError constructor so page-global replacement cannot
// alter the helper's stable error contract or execute attacker code.
{
  const target = makeTarget('bleed-reader-error-constructor', {
    bleedStacks: 4, bleedTurns: 2
  });
  const nativeTypeError = globalThis.TypeError;
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
  let hostileCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'bleedStacks') {
        globalThis.TypeError = function HostileTypeError() { hostileCalls += 1; };
      }
      return Object.getOwnPropertyDescriptor(inner, field);
    }
  });
  let failure;
  try {
    api.effects.addBleed(proxy, 1, 2);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(globalThis, 'TypeError', originalDescriptor);
  }
  assert.ok(failure instanceof nativeTypeError,
    'Bleed reader validation must use the captured native TypeError after a descriptor trap');
  assert.equal(failure.code, 'STRATEGY_BLEED_STATUS_STATE_INVALID');
  assert.equal(failure.field, 'bleedStacks');
  assert.equal(failure.reason, 'invalid_value');
  assert.equal(hostileCalls, 0,
    'the Bleed descriptor trap must not redirect failure construction through global TypeError');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'TypeError'), originalDescriptor);
}

// Poison and Bleed share the captured vacancy preflight, including its Error
// identity. Verify the Bleed entry point cannot be redirected by the trap.
{
  const target = makeTarget('bleed-vacant-error-constructor', {
    bleedStacks: 0, bleedTurns: 0, slotVacant: true
  });
  const nativeError = globalThis.Error;
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Error');
  let hostileCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'slotVacant') {
        globalThis.Error = function HostileError() { hostileCalls += 1; };
      }
      return Object.getOwnPropertyDescriptor(inner, field);
    }
  });
  let failure;
  try {
    api.effects.addBleed(proxy, 1, 2);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(globalThis, 'Error', originalDescriptor);
  }
  assert.ok(failure instanceof nativeError,
    'Bleed vacancy rejection must use the captured native Error after a descriptor trap');
  assert.equal(failure.code, 'STRATEGY_VACANT_SLOT_NOT_COMBATANT');
  assert.equal(hostileCalls, 0,
    'the Bleed vacancy trap must not redirect failure construction through global Error');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'Error'), originalDescriptor);
}

console.log('Bleed paired-counter own-data contract passed: application/refresh and owner-turn ticking preserve pair semantics; own/inherited accessors, malformed pairs, unsafe clocks, Proxy reflection failures, captured error constructors and non-writable ledgers reject before partial mutation.');
