'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

const direct = effects.makeCombatant({
  id: 'stun-duration-direct', side: 'enemy', maxHP: 1000, hp: 1000
});
for (const invalidTurns of [0, -1, 1.5, NaN, Infinity, -Infinity, '2', '', null, true, false, 2 ** 54]) {
  assert.throws(
    () => effects.addStun(direct, invalidTurns),
    error => error instanceof TypeError && /Stun duration must be a positive integer/.test(error.message)
  );
  assert.equal(direct.stunTurns, 0, 'rejected duration must not mutate the recipient');
}
effects.addStun(direct);
assert.equal(direct.stunTurns, 1, 'omitted duration retains the one-turn default');
effects.addStun(direct, undefined);
assert.equal(direct.stunTurns, 1, 'undefined retains the default parameter');
effects.addStun(direct, 3);
assert.equal(direct.stunTurns, 3, 'valid duration extends Stun');
effects.addStun(direct, 2);
assert.equal(direct.stunTurns, 3, 'shorter reapplication does not reduce Stun');
effects.addStun(direct, 5);
assert.equal(direct.stunTurns, 5, 'longer reapplication refreshes to the maximum');

// A Proxy setter that acknowledges but drops a Stun max-refresh must not
// return success. The rejected application leaves the captured own descriptor
// untouched rather than claiming a Stun proc was applied.
{
  const target = effects.makeCombatant({
    id: 'stun-direct-application-noop-write', side: 'enemy', maxHP: 1000, hp: 1000,
    stunTurns: 2
  });
  const before = Object.getOwnPropertyDescriptor(target, 'stunTurns');
  const proxy = new Proxy(target, {
    set(inner, key, value, receiver) {
      if (key === 'stunTurns') return true;
      return Reflect.set(inner, key, value, receiver);
    }
  });
  assert.throws(() => effects.addStun(proxy, 5), error =>
    error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'stunTurns'), before,
    'a no-op Stun setter cannot acknowledge a refresh that was not committed');
}

// A setter may publish the exact attempted Stun value and then throw. Restore
// that transaction-owned descriptor before surfacing the rejected application.
{
  const target = effects.makeCombatant({
    id: 'stun-direct-application-throw-after-write', side: 'enemy', maxHP: 1000, hp: 1000,
    stunTurns: 2
  });
  const before = Object.getOwnPropertyDescriptor(target, 'stunTurns');
  const proxy = new Proxy(target, {
    set(inner, key, value, receiver) {
      if (key === 'stunTurns') {
        Reflect.defineProperty(inner, key, { ...before, value });
        throw new Error('injected Stun application setter failure after mutation');
      }
      return Reflect.set(inner, key, value, receiver);
    }
  });
  assert.throws(() => effects.addStun(proxy, 5), error =>
    error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'stunTurns'), before,
    'a failed Stun refresh rolls back the exact attempted descriptor');
}

// A reflection trap can fail after the Proxy setter has already published
// the attempted value. The writer must still restore its owned update when the
// descriptor inspection recovers, then report that post-write reflection failed.
{
  const target = effects.makeCombatant({
    id: 'stun-direct-application-postwrite-reflection-failure', side: 'enemy', maxHP: 1000, hp: 1000,
    stunTurns: 2
  });
  const before = Object.getOwnPropertyDescriptor(target, 'stunTurns');
  let writePublished = false;
  let threwPostWriteReflection = false;
  const proxy = new Proxy(target, {
    set(inner, key, value, receiver) {
      const accepted = Reflect.set(inner, key, value, inner);
      if (key === 'stunTurns') writePublished = true;
      return accepted;
    },
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'stunTurns' && writePublished && !threwPostWriteReflection) {
        threwPostWriteReflection = true;
        throw new Error('injected post-write Stun descriptor reflection failure');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  assert.throws(() => effects.addStun(proxy, 5), error =>
    error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'reflection_failure');
  assert.equal(threwPostWriteReflection, true);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'stunTurns'), before,
    'a one-shot post-write reflection failure still restores the owned Stun refresh');
}

// A callback-published third value is not this transition's write. Preserve it
// and report a rollback conflict rather than replacing it with the old clock.
{
  const target = effects.makeCombatant({
    id: 'stun-direct-application-preserves-caller-update', side: 'enemy', maxHP: 1000, hp: 1000,
    stunTurns: 2
  });
  const proxy = new Proxy(target, {
    set(inner, key, value, receiver) {
      if (key === 'stunTurns') {
        Reflect.defineProperty(inner, key, {
          ...Object.getOwnPropertyDescriptor(inner, key), value: 7
        });
        throw new Error('injected concurrent Stun publication');
      }
      return Reflect.set(inner, key, value, receiver);
    }
  });
  assert.throws(() => effects.addStun(proxy, 5), error =>
    error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'rollback_failure');
  assert.equal(target.stunTurns, 7,
    'a competing caller-published Stun value must remain visible');
}

function assertStunStateFailure(target, reason) {
  let error;
  try {
    effects.addStun(target, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'invalid Stun state must reject before the counter is changed');
  assert.equal(error.code, 'STRATEGY_STUN_STATUS_STATE_INVALID');
  assert.equal(error.field, 'stunTurns');
  assert.equal(error.reason, reason);
}

// The stored owner-turn clock must be an exactly decrementable safe integer.
{
  const target = effects.makeCombatant({
    id: 'stun-unsafe-current-clock', side: 'enemy', maxHP: 1000, hp: 1000,
    stunTurns: 2 ** 54
  });
  assertStunStateFailure(target, 'invalid_value');
  assert.equal(target.stunTurns, 2 ** 54);
}

// Own accessors and inherited counters are rejected without invoking getters.
{
  const target = effects.makeCombatant({
    id: 'stun-own-accessor', side: 'enemy', maxHP: 1000, hp: 1000
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'stunTurns', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 0; }
  });
  assertStunStateFailure(target, 'accessor');
  assert.equal(getterCalls, 0);
}
{
  const target = effects.makeCombatant({
    id: 'stun-inherited-accessor', side: 'enemy', maxHP: 1000, hp: 1000
  });
  delete target.stunTurns;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'stunTurns', {
    configurable: true,
    get() { getterCalls += 1; return 0; }
  });
  Object.setPrototypeOf(target, prototype);
  assertStunStateFailure(target, 'missing_own_data');
  assert.equal(getterCalls, 0);
}

// A descriptor Proxy failure is normalized after one own-descriptor query.
{
  const target = effects.makeCombatant({
    id: 'stun-proxy-descriptor', side: 'enemy', maxHP: 1000, hp: 1000
  });
  let descriptorTrapCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'stunTurns') {
        descriptorTrapCalls += 1;
        throw new Error('private descriptor failure');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  assertStunStateFailure(proxy, 'reflection_failure');
  assert.equal(descriptorTrapCalls, 1);
  assert.equal(target.stunTurns, 0);
}

// Non-writable Stun clocks fail before assignment.
{
  const target = effects.makeCombatant({
    id: 'stun-non-writable-counter', side: 'enemy', maxHP: 1000, hp: 1000
  });
  Object.defineProperty(target, 'stunTurns', {
    configurable: true,
    enumerable: true,
    writable: false,
    value: 0
  });
  assertStunStateFailure(target, 'not_writable');
  assert.equal(target.stunTurns, 0);
}

function fighter(id, side) {
  return effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
}

function applyEngineStun(eventKey, hasDuration, duration) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const proc = { name: 'stun-duration-boundary', chance: 1, effect: 'stun' };
  if (hasDuration) proc.duration = duration;
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55001),
    procConfig: [proc], combatants: [attacker, defender],
    resourceTransition: null, riderOutcomes: {}
  });
  return { attacker, defender, result };
}

const omitted = applyEngineStun('stun-duration-engine-omitted', false);
assert.equal(omitted.defender.stunTurns, 1);
const undefinedDuration = applyEngineStun('stun-duration-engine-undefined', true, undefined);
assert.equal(undefinedDuration.defender.stunTurns, 1);
const valid = applyEngineStun('stun-duration-engine-valid', true, 4);
assert.equal(valid.defender.stunTurns, 4);

// Attacker-recipient Stun is a supported proc destination. Its write
// descriptor must be captured and validated before any exchange mutation.
{
  const attacker = fighter('stun-attacker-recipient-valid-attacker', 'ally');
  const defender = fighter('stun-attacker-recipient-valid-defender', 'enemy');
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'stun-attacker-recipient-valid',
    rng: new api.triggers.RandomStream(55004),
    procConfig: [{
      name: 'stun-attacker-recipient', chance: 1, effect: 'stun',
      duration: 3, recipient: 'attacker'
    }],
    combatants: [attacker, defender],
    resourceTransition: null, riderOutcomes: {}
  });
  const stunProc = result.procs.find(row => row.effect === 'stun');
  assert.equal(stunProc.applied.status, 'applied');
  assert.equal(stunProc.applied.turns, 3);
  assert.equal(attacker.stunTurns, 3);
}

// A single exchange can contain more than one observed Stun proc for the
// same recipient. Each successful Stun write advances only this Engine
// transaction's expected descriptor; later procs must max-refresh from that
// write rather than treating it as caller-owned descriptor drift.
for (const recipient of ['attacker', 'defender']) {
  for (const durations of [[2, 4], [4, 2]]) {
    const eventKey = 'stun-multiple-procs-' + recipient + '-' + durations.join('-');
    const attacker = fighter(eventKey + '-attacker', 'ally');
    const defender = fighter(eventKey + '-defender', 'enemy');
    const result = api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey,
      rng: new api.triggers.RandomStream(55007),
      procConfig: durations.map((duration, index) => ({
        name: eventKey + '-proc-' + index,
        chance: 1,
        effect: 'stun',
        duration,
        recipient
      })),
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
    const stunProcs = result.procs.filter(row => row.effect === 'stun');
    assert.deepEqual(stunProcs.map(row => row.triggered), [true, true],
      'both same-recipient Stun procs retain their independent trigger outcomes');
    assert.deepEqual(stunProcs.map(row => row.applied), [
      { status: 'applied', turns: durations[0] },
      { status: 'applied', turns: Math.max(...durations) }
    ], 'each same-recipient Stun proc commits in order from the preceding verified descriptor');
    assert.equal((recipient === 'attacker' ? attacker : defender).stunTurns, Math.max(...durations),
      'same-recipient Stun procs preserve the max-refresh rule');
  }
}

// The Engine keeps the early attacker-recipient descriptor as the commit
// baseline. A later, supported skill-snapshot callback publishes a different
// valid value after that snapshot. The recipient must reject it before the
// exchange mutates HP, shield or riders; the combatant itself stays plain.
{
  const attacker = fighter('stun-attacker-recipient-drift-attacker', 'ally');
  const defender = fighter('stun-attacker-recipient-drift-defender', 'enemy');
  const attackerBefore = structuredClone(attacker);
  const defenderBefore = structuredClone(defender);
  let callbackPublished = false;
  const skill = new Proxy({ name: 'Slash', riders: {} }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'riders' && !callbackPublished) {
        callbackPublished = true;
        attacker.stunTurns = 4;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });

  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill,
    eventKey: 'stun-attacker-recipient-drift',
    rng: new api.triggers.RandomStream(55006),
    procConfig: [{
      name: 'stun-attacker-recipient-drift', chance: 1, effect: 'stun',
      duration: 3, recipient: 'attacker'
    }],
    combatants: [attacker, defender],
    resourceTransition: null, riderOutcomes: {}
  }), error => error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns'
      && error.reason === 'source_changed_after_preflight'
      && error.unitRole === 'attacker');
  assert.equal(callbackPublished, true,
    'the skill override snapshot must execute after the original Stun counter snapshot');
  assert.deepEqual(attacker, { ...attackerBefore, stunTurns: 4 },
    'the caller-published Stun descriptor is preserved and no other attacker field is committed');
  assert.deepEqual(defender, defenderBefore,
    'a recipient descriptor conflict is detected before the defender exchange is mutated');
}

// A triggered Stun proc may explicitly target the attacker. Its destination
// counter is validated against the live recipient before the Engine begins
// the exchange commit; invalid input must not leave HP, shields, resources or
// any other combatant field partially updated.
for (const invalidKind of ['missing', 'accessor', 'unsafe', 'non_writable']) {
  const eventKey = 'stun-attacker-recipient-preflight-' + invalidKind;
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  let getterCalls = 0;
  if (invalidKind === 'missing') {
    delete attacker.stunTurns;
  } else if (invalidKind === 'accessor') {
    Object.defineProperty(attacker, 'stunTurns', {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        return 0;
      }
    });
  } else if (invalidKind === 'unsafe') {
    Object.defineProperty(attacker, 'stunTurns', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: 2 ** 54
    });
  } else {
    Object.defineProperty(attacker, 'stunTurns', {
      configurable: true,
      enumerable: true,
      writable: false,
      value: 0
    });
  }
  const attackerBefore = Object.getOwnPropertyDescriptors(attacker);
  const defenderBefore = Object.getOwnPropertyDescriptors(defender);

  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey,
    rng: new api.triggers.RandomStream(55004),
    procConfig: [{
      name: 'stun-attacker-recipient-preflight',
      chance: 1,
      effect: 'stun',
      recipient: 'attacker',
      duration: 2
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns'
      && error.unitRole === 'attacker'
      && error.reason === ({
        missing: 'missing_own_data',
        accessor: 'accessor',
        unsafe: 'invalid_value',
        non_writable: 'not_writable'
      })[invalidKind],
  'a triggered attacker-recipient Stun proc must reject invalid attacker clocks during preflight');
  assert.deepEqual(Object.getOwnPropertyDescriptors(attacker), attackerBefore,
    'attacker-recipient Stun preflight must leave the attacker entirely unchanged');
  assert.deepEqual(Object.getOwnPropertyDescriptors(defender), defenderBefore,
    'attacker-recipient Stun preflight must leave the defender entirely unchanged');
  assert.equal(getterCalls, 0,
    'attacker-recipient Stun preflight must inspect the counter descriptor without invoking its getter');
}


// The direct application receipt returns the exact Stun clock committed by
// its descriptor transaction. The Engine proc consumer uses this return value
// instead of reopening the caller-owned target after commit.
{
  const target = effects.makeCombatant({
    id: 'stun-application-committed-receipt', side: 'enemy', maxHP: 1000, hp: 1000,
    stunTurns: 2
  });
  let stunGetCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, key, receiver) {
      if (key === 'stunTurns') {
        stunGetCalls += 1;
        return 99;
      }
      return Reflect.get(inner, key, receiver);
    }
  });
  const committedTurns = effects.addStun(proxy, 5);
  assert.equal(committedTurns, 5,
    'the transition receipt reports the exact max-refresh value it committed');
  assert.equal(stunGetCalls, 0,
    'the Stun transition does not read the caller-owned counter through [[Get]]');
  assert.equal(Object.getOwnPropertyDescriptor(target, 'stunTurns').value, 5);
}

for (const invalidDuration of [0, null, false, NaN, 1.5, '2', 2 ** 54]) {
  const eventKey = 'stun-duration-engine-invalid-' + String(invalidDuration);
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const attackerBefore = structuredClone(attacker);
  const defenderBefore = structuredClone(defender);

  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey,
    rng: new api.triggers.RandomStream(55002),
    procConfig: [{ name: 'stun-duration-boundary', chance: 1, effect: 'stun', duration: invalidDuration }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error instanceof TypeError && /Stun duration must be a positive integer/.test(error.message));

  assert.deepEqual(attacker, attackerBefore, 'invalid Stun config must not mutate the acting combatant');
  assert.deepEqual(defender, defenderBefore, 'invalid Stun config must not mutate the target combatant');
}


function applyEngineOathshieldStun(eventKey, overrides = {}, configureParticipants = null) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  configureParticipants?.({ attacker, defender, ally });
  const proc = {
    name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
    duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: ally.id, ...overrides
  };
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55003),
    procConfig: [proc], combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  });
  return { attacker, defender, ally, result };
}

// Engine preview must preserve a valid cooldown's non-writable descriptor.
// Otherwise structuredClone turns zero into a writable field and defers the
// failure until after the primary exchange has already mutated combatants.
{
  const eventKey = 'stun-oathshield-engine-readonly-zero-preflight';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  Object.defineProperty(attacker, 'oathShieldCooldown', {
    configurable: true, enumerable: true, writable: false, value: 0
  });
  const before = [attacker, defender, ally].map(unit => Object.getOwnPropertyDescriptors(unit));

  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(550031),
    procConfig: [{
      name: 'stun-oathshield-readonly-zero', chance: 1, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: ally.id
    }],
    combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  }), error => error?.code === 'STRATEGY_OATHSHIELD_TRANSACTION_INVALID'
      && error.field === 'oathShieldCooldown'
      && error.reason === 'not_writable',
  'a read-only zero cooldown must reject in preview before the live exchange');
  assert.deepEqual([attacker, defender, ally].map(unit => Object.getOwnPropertyDescriptors(unit)), before,
    'a failed Oathshield availability preflight must preserve every live descriptor');
}

{
  const valid = applyEngineOathshieldStun('stun-oathshield-valid');
  const applied = valid.result.procs.find(row => row.effect === 'stun').applied;
  assert.equal(valid.defender.stunTurns, 2);
  assert.equal(applied.oathshield.activated, true);
  assert.equal(applied.oathshield.recipientId, valid.ally.id);
  assert.equal(valid.ally.oathShieldLayer.remaining, 12000);
  assert.equal(valid.attacker.oathShieldCooldown, 3);
}

for (const [name, overrides, expectedCode] of [
  ['invalid-rate', { oathshieldRate: 0.20 }, null],
  ['invalid-profile', { oathshieldBalanceProfile: 'unrecognized' }, 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID'],
  ['invalid-max-level', { oathshieldMaxLevel: 'true' }, 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID'],
  ['invalid-recipient-id', { oathshieldRecipientId: {} }, 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID']
]) {
  const eventKey = 'stun-oathshield-' + name;
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55004),
    procConfig: [{
      name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: ally.id, ...overrides
    }],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  }), error => expectedCode
    ? error.code === expectedCode
    : error instanceof TypeError && /Oathshield pre-adjustment rate/.test(error.message));
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-accessor-rate';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = {
    name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
    duration: 2, oathshieldRecipientId: ally.id
  };
  let getterReads = 0;
  Object.defineProperty(proc, 'oathshieldRate', {
    enumerable: true, get() { getterReads += 1; return 0.12; }
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55005), procConfig: [proc],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  }), error => error.code === 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID'
    && error.field === 'oathshieldRate');
  assert.equal(getterReads, 0);
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-duration-precedence';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = {
    name: 'stun-oathshield-duration-precedence', chance: 1, effect: 'stun',
    duration: 0, oathshieldRecipientId: ally.id
  };
  let getterReads = 0;
  Object.defineProperty(proc, 'oathshieldRate', {
    enumerable: true, get() { getterReads += 1; return 0.12; }
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(550051), procConfig: [proc],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  }), error => error instanceof TypeError
    && error.message === 'Stun duration must be a positive integer'
    && error.code !== 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID');
  assert.equal(getterReads, 0, 'Oathshield accessors stay untouched when duration is already invalid');
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-inherited-recipient';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = Object.assign(Object.create({ oathshieldRecipientId: ally.id }), {
    name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
    duration: 2, oathshieldRate: 0.12
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55006), procConfig: [proc],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  }), error => error.code === 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID'
    && error.field === 'oathshieldRecipientId');
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-invalid-duration';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55007),
    procConfig: [{
      name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
      duration: 0, oathshieldRate: 0.12, oathshieldRecipientId: ally.id
    }],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  }), error => error instanceof TypeError && /Stun duration must be a positive integer/.test(error.message));
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const missingRecipient = applyEngineOathshieldStun('stun-oathshield-recipient-required', { oathshieldRecipientId: null });
  const applied = missingRecipient.result.procs.find(row => row.effect === 'stun').applied;
  assert.equal(missingRecipient.defender.stunTurns, 2);
  assert.equal(applied.oathshield.activated, false);
  assert.equal(applied.oathshield.reason, 'recipient_required');
}


{
  const eventKey = 'stun-oathshield-wrong-side-recipient';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55008),
    procConfig: [{
      name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: defender.id
    }],
    combatants: [attacker, defender], resourceTransition: null, riderOutcomes: {}
  });
  const applied = result.procs.find(row => row.effect === 'stun').applied;
  assert.equal(defender.stunTurns, 2);
  assert.equal(applied.oathshield.activated, false);
  assert.equal(applied.oathshield.reason, 'recipient_must_be_ally');
  assert.equal(applied.oathshield.recipientId, defender.id);
  assert.equal(defender.oathShieldLayer, null);
  assert.equal(attacker.oathShieldCooldown, 0);
}


{
  const eventKey = 'stun-oathshield-chance-zero-does-not-preflight';
  const outcome = applyEngineOathshieldStun(eventKey, { chance: 0 }, ({ ally }) => {
    assert.equal(effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  });
  const proc = outcome.result.procs.find(row => row.effect === 'stun');
  assert.equal(proc.triggered, false);
  assert.equal(proc.applied, null);
  assert.equal(outcome.ally.oathShieldLayer, null);
  assert.equal(outcome.attacker.oathShieldCooldown, 0);
}

{
  const eventKey = 'stun-oathshield-unknown-chance-does-not-preflight';
  const outcome = applyEngineOathshieldStun(eventKey, { chance: null }, ({ ally }) => {
    assert.equal(effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  });
  const proc = outcome.result.procs.find(row => row.effect === 'stun');
  assert.equal(proc.status, 'unknown_probability');
  assert.equal(proc.triggered, null);
  assert.equal(proc.applied, null);
  assert.equal(outcome.ally.oathShieldLayer, null);
  assert.equal(outcome.attacker.oathShieldCooldown, 0);
}

{
  const eventKey = 'stun-oathshield-evaded-does-not-preflight';
  const outcome = applyEngineOathshieldStun(eventKey, { chance: 1 }, ({ defender, ally }) => {
    defender.class = 'Assassin';
    defender.evadeChance = 1;
    assert.equal(effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  });
  const proc = outcome.result.procs.find(row => row.effect === 'stun');
  assert.equal(outcome.result.damage.evasion.triggered, true);
  assert.equal(proc.triggered, true);
  assert.deepEqual(proc.applied, { status: 'not_applied_evaded' });
  assert.equal(outcome.defender.stunTurns, 0);
  assert.equal(outcome.ally.oathShieldLayer, null);
  assert.equal(outcome.attacker.oathShieldCooldown, 0);
}

{
  const eventKey = 'stun-oathshield-lethal-primary-hit-does-not-preflight';
  const outcome = applyEngineOathshieldStun(eventKey, { chance: 1 }, ({ defender, ally }) => {
    defender.hp = 1;
    defender.alive = true;
    assert.equal(effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  });
  const proc = outcome.result.procs.find(row => row.effect === 'stun');
  assert.equal(outcome.defender.alive, false);
  assert.equal(proc.triggered, true);
  assert.deepEqual(proc.applied, { status: 'not_applied_recipient_unavailable' });
  assert.equal(outcome.ally.oathShieldLayer, null);
  assert.equal(outcome.attacker.oathShieldCooldown, 0);
}

{
  const eventKey = 'stun-oathshield-inherited-duration';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = Object.assign(Object.create({ duration: 2 }), {
    name: 'stun-oathshield-inherited-duration',
    chance: 1,
    effect: 'stun',
    oathshieldRate: 0.12,
    oathshieldRecipientId: ally.id
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey, rng: new api.triggers.RandomStream(55010),
    procConfig: [proc], combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  }), error => error instanceof TypeError
    && /Stun duration must be a positive integer/.test(error.message));
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-accessor-duration';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = {
    name: 'stun-oathshield-accessor-duration',
    chance: 1,
    effect: 'stun',
    oathshieldRate: 0.12,
    oathshieldRecipientId: ally.id
  };
  let getterReads = 0;
  Object.defineProperty(proc, 'duration', {
    enumerable: true,
    get() { getterReads += 1; return 2; }
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey, rng: new api.triggers.RandomStream(55011),
    procConfig: [proc], combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  }), error => error instanceof TypeError
    && /Stun duration must be a positive integer/.test(error.message));
  assert.equal(getterReads, 0);
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-invalid-duration-precedes-accessor';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = {
    name: 'stun-oathshield-invalid-duration-precedes-accessor',
    chance: 1,
    effect: 'stun',
    duration: 0,
    oathshieldRecipientId: ally.id
  };
  let getterReads = 0;
  Object.defineProperty(proc, 'oathshieldRate', {
    enumerable: true,
    get() { getterReads += 1; return 0.12; }
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey, rng: new api.triggers.RandomStream(55012),
    procConfig: [proc], combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  }), error => error instanceof TypeError
    && error.message === 'Stun duration must be a positive integer');
  assert.equal(getterReads, 0,
    'Oathshield accessors remain uninvoked when an earlier Stun duration is invalid');
  assert.deepEqual([attacker, defender, ally], before,
    'the earlier duration error must still fail before any exchange mutation');
}

{
  const eventKey = 'stun-oathshield-active-mana-overlap';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const mana = api.effects.activateManaShield(ally, 120, 0.25, 1);
  assert.equal(mana.status, 'activated');
  assert.deepEqual(ally.manaShieldLayer, {
    remaining: 31, grantedTotal: 31, turnsRemaining: 5
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55009),
    procConfig: [{
      name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: ally.id
    }],
    combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  }), error => error.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'
    && error.unitId === ally.id
    && error.layers.includes('mana_shield'));
  assert.deepEqual([attacker, defender, ally], before,
    'active Mana Shield overlap must fail during preflight before any exchange participant mutates');
}

// A generic shield has no source ledger from which Oathshield absorption
// priority can be derived. Reject the direct helper before changing either
// the recipient aggregate/layer or the owner's cooldown.
{
  const owner = fighter('oathshield-success-owner', 'ally');
  const rawRecipient = fighter('oathshield-success-recipient', 'ally');
  let layerCommitted = false;
  let recipientIdGetCalls = 0;
  const recipient = new Proxy(rawRecipient, {
    get(target, key, receiver) {
      if (key === 'id') {
        recipientIdGetCalls += 1;
        if (layerCommitted) {
          throw new Error('Oathshield receipt must not reread recipient id after commit');
        }
      }
      return Reflect.get(target, key, receiver);
    },
    set(target, key, value, receiver) {
      const result = Reflect.set(target, key, value, receiver);
      if (key === 'oathShieldLayer' && result) layerCommitted = true;
      return result;
    }
  });
  const applied = effects.oathshieldOnStun(owner, recipient, 0.12);
  assert.equal(applied.activated, true);
  assert.equal(applied.recipientId, rawRecipient.id);
  assert.equal(recipientIdGetCalls, 0,
    'recipient identity is captured from an own-data descriptor without invoking Proxy [[Get]]');
  assert.equal(layerCommitted, true);
  assert.equal(rawRecipient.shield, 12000);
  assert.equal(rawRecipient.oathShieldLayer.remaining, 12000);
  assert.equal(owner.oathShieldCooldown, 3);
}

// A callback during the layer write must not republish the recipient identity
// and leave a grant/cooldown committed under the previous receipt identity.
{
  const owner = fighter('oathshield-identity-drift-owner', 'ally');
  const rawRecipient = fighter('oathshield-identity-drift-recipient', 'ally');
  const originalId = Object.getOwnPropertyDescriptor(rawRecipient, 'id');
  const shieldBefore = Object.getOwnPropertyDescriptor(rawRecipient, 'shield');
  const layerBefore = Object.getOwnPropertyDescriptor(rawRecipient, 'oathShieldLayer');
  const cooldownBefore = Object.getOwnPropertyDescriptor(owner, 'oathShieldCooldown');
  let republished = false;
  const recipient = new Proxy(rawRecipient, {
    set(target, key, value, receiver) {
      const accepted = Reflect.set(target, key, value, receiver);
      if (key === 'oathShieldLayer' && accepted && !republished) {
        republished = true;
        Object.defineProperty(target, 'id', {
          ...originalId,
          value: 'oathshield-identity-drift-republished'
        });
      }
      return accepted;
    }
  });

  assert.throws(() => effects.oathshieldOnStun(owner, recipient, 0.12), error =>
    error?.code === 'STRATEGY_OATHSHIELD_TRANSACTION_INVALID'
      && error.field === 'id'
      && error.reason === 'identity_changed_after_preflight');
  assert.equal(republished, true,
    'the competing identity publication must occur inside the real layer write');
  assert.equal(rawRecipient.id, 'oathshield-identity-drift-republished',
    'rollback preserves the caller-published identity');
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawRecipient, 'shield'), shieldBefore,
    'the aggregate shield grant is rolled back');
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawRecipient, 'oathShieldLayer'), layerBefore,
    'the Oathshield layer grant is rolled back');
  assert.deepEqual(Object.getOwnPropertyDescriptor(owner, 'oathShieldCooldown'), cooldownBefore,
    'the applier cooldown is rolled back');
}

// A recipient shield setter can publish competing values for multiple later
// Oathshield destinations. The transaction must detect both conflicts before
// writing either stale preflight value, roll back only its own shield write,
// and preserve the caller's layer and cooldown descriptors.
{
  const owner = fighter('oathshield-destination-conflict-owner', 'ally');
  const rawRecipient = fighter('oathshield-destination-conflict-recipient', 'ally');
  const shieldBefore = Object.getOwnPropertyDescriptor(rawRecipient, 'shield');
  const publishedLayer = Object.freeze({
    remaining: 77, grantedTotal: 77, turnsRemaining: 2
  });
  const publishedLayerDescriptor = {
    value: publishedLayer, writable: true, enumerable: true, configurable: true
  };
  const publishedCooldownDescriptor = {
    value: 77, writable: true, enumerable: true, configurable: true
  };
  let destinationsPublished = false;
  let rollbackCallbackPublished = false;
  const rollbackCallbackLayer = Object.freeze({
    remaining: 88, grantedTotal: 88, turnsRemaining: 4
  });
  const rollbackCallbackLayerDescriptor = {
    value: rollbackCallbackLayer, writable: true, enumerable: true, configurable: true
  };
  const rollbackCallbackCooldownDescriptor = {
    value: 88, writable: true, enumerable: true, configurable: true
  };
  const recipient = new Proxy(rawRecipient, {
    set(target, key, value) {
      const accepted = Reflect.set(target, key, value, target);
      if (key === 'shield' && accepted && !destinationsPublished) {
        destinationsPublished = true;
        Object.defineProperty(target, 'oathShieldLayer', publishedLayerDescriptor);
        Object.defineProperty(owner, 'oathShieldCooldown', publishedCooldownDescriptor);
      }
      return accepted;
    },
    defineProperty(target, key, descriptor) {
      const accepted = Reflect.defineProperty(target, key, descriptor);
      // Rollback of the transaction-owned shield invokes this callback after
      // the conflicting 77-valued descriptors have been captured. Republish
      // different descriptors to prove the rollback phase re-applies the
      // original caller publication rather than trusting a single snapshot.
      if (key === 'shield' && accepted && destinationsPublished && !rollbackCallbackPublished) {
        rollbackCallbackPublished = true;
        Object.defineProperty(target, 'oathShieldLayer', rollbackCallbackLayerDescriptor);
        Object.defineProperty(owner, 'oathShieldCooldown', rollbackCallbackCooldownDescriptor);
      }
      return accepted;
    }
  });

  assert.throws(() => effects.oathshieldOnStun(owner, recipient, 0.12), error =>
    error?.code === 'STRATEGY_OATHSHIELD_TRANSACTION_INVALID'
      && error.field === 'oathShieldLayer'
      && error.reason === 'destination_changed_after_preflight');
  assert.equal(destinationsPublished, true,
    'the shield setter must publish both later destinations during the real transaction write');
  assert.equal(rollbackCallbackPublished, true,
    'restoring the transaction-owned shield must exercise a callback that republishes both conflicts');
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawRecipient, 'shield'), shieldBefore,
    'the transaction-owned shield write is rolled back');
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawRecipient, 'oathShieldLayer'),
    publishedLayerDescriptor,
    'the competing caller-published layer descriptor survives rollback');
  assert.deepEqual(Object.getOwnPropertyDescriptor(owner, 'oathShieldCooldown'),
    publishedCooldownDescriptor,
    'the competing caller-published cooldown descriptor survives rollback');
}

// The Oathshield transaction's private destination list must not use an
// inherited Array index setter installed by recipient-controlled descriptor code.
{
  const owner = effects.makeCombatant({
    id: 'oathshield-array-setter-owner', side: 'ally', maxHP: 1000, hp: 1000
  });
  const rawRecipient = effects.makeCombatant({
    id: 'oathshield-array-setter-recipient', side: 'ally', maxHP: 1000, hp: 1000
  });
  const previousIndexZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const previousArrayLength = Object.getOwnPropertyDescriptor(Array.prototype, 'length');
  let setterCalls = 0;
  let installed = false;
  const recipient = new Proxy(rawRecipient, {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'id' && !installed) {
        installed = true;
        Object.defineProperty(Array.prototype, '0', {
          configurable: true,
          enumerable: false,
          set() { setterCalls += 1; }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  let applied;
  try {
    applied = effects.oathshieldOnStun(owner, recipient, 0.12);
  } finally {
    if (previousIndexZero) {
      Object.defineProperty(Array.prototype, '0', previousIndexZero);
    } else {
      delete Array.prototype[0];
    }
    // Array.prototype is itself an Array: defining index 0 increments its
    // length, and deleting/restoring the index does not shrink that length.
    Object.defineProperty(Array.prototype, 'length', previousArrayLength);
  }
  assert.equal(installed, true,
    'the recipient descriptor callback must install the inherited setter before transaction entry capture');
  assert.equal(setterCalls, 0,
    'the transaction destination array must publish each entry as an own data slot');
  assert.equal(applied.activated, true);
  assert.equal(applied.recipientId, rawRecipient.id);
  assert.equal(rawRecipient.shield, 120,
    'the owner-safe transaction retains the 12% grant for a 1,000 HP recipient');
  assert.equal(rawRecipient.oathShieldLayer.remaining, 120);
  assert.equal(owner.oathShieldCooldown, 3);
}

// An absent optional layer ledger retains the existing no-layer behavior;
// the transaction creates it as an own data property and can delete it on rollback.
{
  const owner = fighter('oathshield-absent-layer-owner', 'ally');
  const recipient = fighter('oathshield-absent-layer-recipient', 'ally');
  delete recipient.oathShieldLayer;
  const applied = effects.oathshieldOnStun(owner, recipient, 0.12);
  assert.equal(applied.activated, true);
  assert.equal(Object.hasOwn(recipient, 'oathShieldLayer'), true);
  assert.equal(recipient.oathShieldLayer.remaining, 12000);
  assert.equal(owner.oathShieldCooldown, 3);
}

// Accessor-backed recipient identity is not a valid receipt binding. Do
// not invoke it, and leave both the shield recipient and cooldown owner intact.
{
  const owner = fighter('oathshield-accessor-id-owner', 'ally');
  const recipient = fighter('oathshield-accessor-id-recipient', 'ally');
  const shieldBefore = Object.getOwnPropertyDescriptor(recipient, 'shield');
  const layerBefore = Object.getOwnPropertyDescriptor(recipient, 'oathShieldLayer');
  const cooldownBefore = Object.getOwnPropertyDescriptor(owner, 'oathShieldCooldown');
  let idGetterCalls = 0;
  const hostileIdGetter = () => {
    idGetterCalls += 1;
    throw new Error('Oathshield must not invoke an accessor-backed recipient identity');
  };
  Object.defineProperty(recipient, 'id', {
    enumerable: true,
    configurable: true,
    get: hostileIdGetter
  });
  const applied = effects.oathshieldOnStun(owner, recipient, 0.12);
  assert.deepEqual(applied, { activated: false, reason: 'recipient_required' });
  assert.equal(idGetterCalls, 0,
    'Oathshield identity binding must inspect the descriptor rather than call the getter');
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'shield'), shieldBefore);
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'oathShieldLayer'), layerBefore);
  assert.deepEqual(Object.getOwnPropertyDescriptor(owner, 'oathShieldCooldown'), cooldownBefore);
  assert.equal(Object.getOwnPropertyDescriptor(recipient, 'id').get, hostileIdGetter);
}

{
  const owner = fighter('oathshield-generic-overlap-owner', 'ally');
  const recipient = fighter('oathshield-generic-overlap-recipient', 'ally');
  recipient.shield = 25;
  const before = structuredClone([owner, recipient]);
  assert.throws(() => effects.oathshieldOnStun(owner, recipient, 0.12), error =>
    error.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'
      && error.unitId === recipient.id
      && error.layers.includes('oathshield')
      && error.layers.includes('other')
      && error.otherShieldRemaining === 25);
  assert.deepEqual([owner, recipient], before,
    'generic overlap rejection must not mutate the owner cooldown or recipient shield ledger');
}

// A generic remainder must also be rejected when a previously tracked
// Oathshield layer already exists. A fresh applier owner proves that the
// decision is based on recipient layer attribution, not the first owner's
// cooldown. The failed top-up must preserve both the old layer and all clocks.
{
  const priorOwner = fighter('oathshield-prior-layer-owner', 'ally');
  const owner = fighter('oathshield-prior-layer-second-owner', 'ally');
  const recipient = fighter('oathshield-prior-layer-generic-recipient', 'ally');
  const firstGrant = effects.oathshieldOnStun(priorOwner, recipient, 0.12);
  assert.equal(firstGrant.activated, true);
  assert.equal(recipient.oathShieldLayer.remaining, 12000);
  recipient.shield += 25;
  const before = structuredClone([priorOwner, owner, recipient]);
  assert.throws(() => effects.oathshieldOnStun(owner, recipient, 0.12), error =>
    error.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'
      && error.unitId === recipient.id
      && error.layers.includes('oathshield')
      && error.layers.includes('other')
      && error.oathShieldRemaining === 12000
      && error.otherShieldRemaining === 25);
  assert.deepEqual([priorOwner, owner, recipient], before,
    'generic overlap must not refresh the tracked layer or mutate either owner cooldown');
}

// Exercise the real resolveAttack -> Oathshield preflight path. A named ally
// recipient with generic shield must not receive a new source-owned layer and
// must not leave the target Stunned when the shield priority is unresolved.
{
  const eventKey = 'stun-oathshield-generic-overlap-engine';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  ally.shield = 25;
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey,
    rng: new api.triggers.RandomStream(55010),
    procConfig: [{
      name: 'stun-oathshield-generic-overlap',
      chance: 1,
      effect: 'stun',
      duration: 2,
      oathshieldRate: 0.12,
      oathshieldRecipientId: ally.id
    }],
    combatants: [attacker, defender, ally],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'
    && error.unitId === ally.id
    && error.layers.includes('oathshield')
    && error.layers.includes('other')
    && error.otherShieldRemaining === 25);
  assert.deepEqual([attacker, defender, ally], before,
    'the Engine owner-turn preview must reject generic Oathshield overlap before any exchange participant mutates');
}


{
  const eventKey = 'stun-oathshield-black-sky-immediate-rain';
  const baselineAttacker = fighter(eventKey + '-baseline-attacker', 'ally');
  const baselineDefender = fighter(eventKey + '-baseline-defender', 'enemy');
  const baselineAlly = fighter(eventKey + '-baseline-recipient', 'ally');
  const baseline = api.engine.resolveAttack({
    attacker: baselineAttacker,
    defender: baselineDefender,
    skill: { name: 'Black Sky Volley' },
    eventKey: eventKey + '-baseline',
    rng: new api.triggers.RandomStream(55120),
    procConfig: [],
    combatants: [baselineAttacker, baselineDefender, baselineAlly],
    resourceTransition: null,
    riderOutcomes: {}
  });
  const primaryDamage = baseline.damage.target.dealt;
  const baselineRain = baseline.riderEvents.find(row => row.effect === 'black_sky_rain');
  assert.ok(primaryDamage > 0);
  assert.ok(baselineRain?.immediate?.dealt > 0,
    'Black Sky Volley must apply immediate rain damage in the baseline');
  const defenderHpBeforeRain = primaryDamage
    + Math.max(1, Math.floor(baselineRain.immediate.dealt / 2));

  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  defender.hp = defenderHpBeforeRain;
  defender.alive = true;
  assert.equal(effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  const manaBefore = structuredClone(ally.manaShieldLayer);
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Black Sky Volley' }, eventKey,
    rng: new api.triggers.RandomStream(55120),
    procConfig: [{
      name: 'stun-oathshield-black-sky-rain',
      chance: 1, effect: 'stun', duration: 2,
      oathshieldRate: 0.12, oathshieldRecipientId: ally.id
    }],
    combatants: [attacker, defender, ally],
    resourceTransition: null,
    riderOutcomes: {}
  });
  const proc = result.procs.find(row => row.effect === 'stun');
  const rain = result.riderEvents.find(row => row.effect === 'black_sky_rain');
  assert.equal(result.damage.target.dealt, primaryDamage,
    'the target must survive the primary hit before immediate rain');
  assert.ok(rain?.immediate?.dealt > 0);
  assert.equal(defender.alive, false,
    'immediate Black Sky rain kills the target before the Stun proc consumer');
  assert.equal(proc.triggered, true);
  assert.deepEqual(proc.applied, { status: 'not_applied_recipient_unavailable' });
  assert.equal(defender.stunTurns, 0);
  assert.deepEqual(ally.manaShieldLayer, manaBefore);
  assert.equal(ally.oathShieldLayer, null);
  assert.equal(attacker.oathShieldCooldown, 0);
}


{
  const eventKey = 'stun-oathshield-final-wish-post-hit-lethal';
  const baselineAttacker = fighter(eventKey + '-baseline-attacker', 'ally');
  const baselineDefender = fighter(eventKey + '-baseline-defender', 'enemy');
  api.effects.addPoison(baselineDefender, 3);
  const baseline = api.engine.resolveAttack({
    attacker: baselineAttacker, defender: baselineDefender,
    skill: { name: 'Final Wish' }, eventKey: eventKey + '-full-health-baseline',
    rng: new api.triggers.RandomStream(55123), procConfig: [],
    combatants: [baselineAttacker, baselineDefender],
    resourceTransition: null, riderOutcomes: {}
  });
  const primaryDamage = baseline.damage.target.dealt;
  const burst = baseline.riderEvents.find(row => row.triggered === true
    && typeof row.dealt === 'number');
  assert.ok(primaryDamage > 0 && burst?.dealt > 0,
    'Final Wish baseline must expose both primary and poison-burst HP damage');

  const targetHp = primaryDamage + burst.dealt - 1;
  const createFixture = () => {
    const attacker = fighter(eventKey + '-attacker', 'ally');
    const defender = fighter(eventKey + '-defender', 'enemy');
    const ally = fighter(eventKey + '-recipient', 'ally');
    api.effects.addPoison(defender, 3);
    defender.hp = targetHp;
    defender.alive = true;
    assert.equal(api.effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
    return { attacker, defender, ally };
  };

  const control = createFixture();
  const controlResult = api.engine.resolveAttack({
    attacker: control.attacker, defender: control.defender,
    skill: { name: 'Final Wish' }, eventKey,
    rng: new api.triggers.RandomStream(55123), procConfig: [],
    combatants: [control.attacker, control.defender, control.ally],
    resourceTransition: null, riderOutcomes: {}
  });

  const candidate = createFixture();
  const result = api.engine.resolveAttack({
    attacker: candidate.attacker, defender: candidate.defender,
    skill: { name: 'Final Wish' }, eventKey,
    rng: new api.triggers.RandomStream(55123),
    procConfig: [{
      name: 'stun-oathshield-final-wish-post-hit-lethal',
      chance: 1, effect: 'stun', duration: 2,
      oathshieldRate: 0.12, oathshieldRecipientId: candidate.ally.id
    }],
    combatants: [candidate.attacker, candidate.defender, candidate.ally],
    resourceTransition: null, riderOutcomes: {}
  });
  const proc = result.procs.find(row => row.effect === 'stun');
  const poisonBurst = result.riderEvents.find(row => row.triggered === true
    && typeof row.dealt === 'number');
  assert.equal(result.damage.target.dealt, primaryDamage,
    'the target must survive primary damage before Final Wish poison burst');
  assert.ok(poisonBurst?.dealt > 0);
  assert.equal(candidate.defender.alive, false,
    'Final Wish poison burst must kill before the Stun proc consumer');
  assert.equal(proc.triggered, true);
  assert.deepEqual(proc.applied, { status: 'not_applied_recipient_unavailable' });
  assert.equal(candidate.defender.stunTurns, control.defender.stunTurns);
  assert.deepEqual(
    [candidate.attacker, candidate.defender, candidate.ally],
    [control.attacker, control.defender, control.ally],
    'a triggered-but-skipped Stun/Oathshield proc must not mutate any combatant beyond the ordinary Final Wish exchange'
  );
  assert.deepEqual(result.damage, controlResult.damage,
    'Stun trigger capture must not alter the deterministic Final Wish damage transaction');
  assert.equal(candidate.ally.manaShieldLayer?.remaining, control.ally.manaShieldLayer?.remaining);
  assert.equal(candidate.ally.oathShieldLayer, null);
  assert.equal(candidate.attacker.oathShieldCooldown, 0);
}

function runNonTriggeringSelfShieldOutcomeCase(eventKey, skillName, className, outcomeKey,
  resourceTransition = null, resourceState = null) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  attacker.class = className;
  if (resourceState) Object.assign(attacker, resourceState);
  const riderOutcomes = outcomeKey ? { [outcomeKey]: { recipientId: attacker.id } } : {};
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: skillName }, eventKey,
    rng: new api.triggers.RandomStream(55132),
    procConfig: [{
      name: 'stun-oathshield-non-triggering-' + outcomeKey,
      chance: 0, effect: 'stun', duration: 2,
      oathshieldRate: 0.12, oathshieldRecipientId: attacker.id
    }],
    combatants: skillName === 'Divine Barrier'
      ? [attacker, defender] : [attacker, defender, ally],
    resourceTransition,
    riderOutcomes
  });
  assert.equal(result.procs[0].triggered, false);
  assert.equal(result.procs[0].applied, null);
  assert.equal(defender.stunTurns, 0);
  assert.equal(attacker.oathShieldCooldown, 0);
  assert.equal(attacker.oathShieldLayer, null);
  return { attacker, result };
}

function runNonTriggeringStunOverlapCase(eventKey, skillName, configure) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  configure({ attacker, defender, ally });
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: skillName }, eventKey,
    rng: new api.triggers.RandomStream(55133),
    procConfig: [{
      name: 'stun-oathshield-non-triggering-' + skillName.toLowerCase().replace(/\s+/g, '-'),
      chance: 0, effect: 'stun', duration: 2,
      oathshieldRate: 0.12, oathshieldRecipientId: attacker.id
    }],
    combatants: [attacker, defender, ally],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs[0].triggered, false);
  assert.equal(result.procs[0].applied, null);
  assert.equal(defender.stunTurns, 0);
  assert.equal(attacker.oathShieldCooldown, 0);
  assert.equal(attacker.oathShieldLayer, null);
  return { attacker, result };
}

{
  const outcome = runNonTriggeringSelfShieldOutcomeCase(
    'stun-oathshield-divine-barrier-does-not-count-zero-chance',
    'Divine Barrier', 'Saint', 'divineBarrierShield'
  );
  assert.ok(outcome.attacker.divineBarrierLayer?.remaining > 0,
    'Divine Barrier applies because a zero-chance Stun is not a competing shield grant');
}
{
  const outcome = runNonTriggeringStunOverlapCase(
    'stun-oathshield-runebound-does-not-count-zero-chance',
    'Runebound Slash',
    ({ attacker }) => { attacker.class = 'Magic Knight'; }
  );
  assert.ok(outcome.attacker.runeboundSlashLayer?.remaining > 0,
    'Runebound Slash applies because a zero-chance Stun is not a competing shield grant');
}
{
  const outcome = runNonTriggeringSelfShieldOutcomeCase(
    'stun-oathshield-runic-does-not-count-zero-chance',
    'Eclipse Sever', 'Magic Knight', null,
    { gain: 25 },
    { advanced_resource_name: 'Runic Energy', resource: 100, resourceMax: 100 }
  );
  assert.ok(outcome.result.riderEvents.some(row => row.effect === 'runic_skill_shield_cogrant_bundle'),
    'Runic Momentum/Eclipse Sever co-grant applies because a zero-chance Stun is not a competing shield grant');
}
{
  const outcome = runNonTriggeringSelfShieldOutcomeCase(
    'stun-oathshield-radiant-guard-does-not-count-zero-chance',
    'Radiant Guard', 'Paladin', 'radiantGuardShield'
  );
  assert.ok(outcome.attacker.radiantGuardShieldLayer?.remaining > 0,
    'Radiant Guard applies because a zero-chance Stun is not a competing shield grant');
}


// Re-entry from a Proxy callback is rejected before the nested call can
// inspect status descriptors. The in-progress identity guard must also be
// released when an earlier observable read throws.
{
  const actor = effects.makeCombatant({
    id: 'direct-dot-owner-start-reentrant',
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 1
  });
  let throwFirstPoisonDescriptor = true;
  let attemptedNestedCall = false;
  let nestedError = null;
  let statusDescriptorReads = 0;
  let nestedDescriptorReads = null;
  let proxy;
  proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'poisonTurns') {
        statusDescriptorReads += 1;
        if (!attemptedNestedCall) {
          attemptedNestedCall = true;
          const beforeNested = statusDescriptorReads;
          try {
            effects.tickStartOfOwnerTurn(proxy);
          } catch (error) {
            nestedError = error;
          }
          nestedDescriptorReads = statusDescriptorReads - beforeNested;
        }
        if (throwFirstPoisonDescriptor) {
          throwFirstPoisonDescriptor = false;
          throw new Error('first poison descriptor read failed');
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });

  assert.throws(() => effects.tickStartOfOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_POISON_STATUS_STATE_INVALID'
      && error.field === 'poisonTurns'
      && error.reason === 'reflection_failure');
  const events = effects.tickStartOfOwnerTurn(proxy);
  assert.equal(events.length, 1,
    'the failed first invocation must release the guard so the next invocation can tick');
  assert.equal(events[0].tag, 'poison_tick');
  assert.equal(actor.hp, 990, 'only the outer invocation may commit one Poison tick');
  assert.equal(nestedError?.code, 'STRATEGY_DOT_OWNER_START_STATE_INVALID');
  assert.equal(nestedError?.field, 'dotOwnerStartTicksApplied');
  assert.equal(nestedError?.reason, 'in_progress');
  assert.equal(nestedDescriptorReads, 0,
    'the nested call must reject before its first status descriptor read');
  assert.equal(actor.dotOwnerStartTicksApplied, true);
}

// A Proxy trap receives the raw backing target as its first argument. Use
// a nested Proxy as that target so the regression can count descriptor reads
// made through the raw-target alias, not just calls through the outer wrapper.
{
  const actor = effects.makeCombatant({
    id: 'raw-target-owner-turn-advance-reentrant',
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 2
  });
  actor.miracleThreadHealCut = 2;
  actor.oathShieldCooldown = 2;
  const firstEvents = effects.tickStartOfOwnerTurn(actor);
  assert.equal(firstEvents.length, 1);
  assert.equal(firstEvents[0].tag, 'poison_tick');
  assert.equal(actor.hp, 990);
  assert.equal(actor.dotOwnerStartTicksApplied, true);

  let rawTargetDescriptorReads = 0;
  const rawTarget = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      rawTargetDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let attemptedNestedCalls = false;
  let nestedEndReturned = false;
  let nestedStartReturned = false;
  let nestedEndError = null;
  let nestedStartError = null;
  let nestedEndDescriptorReads = null;
  let nestedStartDescriptorReads = null;
  let descriptorReads = 0;
  const proxy = new Proxy(rawTarget, {
    getOwnPropertyDescriptor(target, key) {
      descriptorReads += 1;
      if (!attemptedNestedCalls) {
        attemptedNestedCalls = true;
        // This is the outer Proxy's actual [[ProxyTarget]], supplied by the
        // trap. It is a distinct Proxy identity backed by the same combatant.
        const beforeNestedEnd = rawTargetDescriptorReads;
        try {
          effects.advanceOwnerTurn(target);
          nestedEndReturned = true;
        } catch (error) {
          nestedEndError = error;
        }
        nestedEndDescriptorReads = rawTargetDescriptorReads - beforeNestedEnd;

        const beforeNestedStart = rawTargetDescriptorReads;
        try {
          effects.tickStartOfOwnerTurn(target);
          nestedStartReturned = true;
        } catch (error) {
          nestedStartError = error;
        }
        nestedStartDescriptorReads = rawTargetDescriptorReads - beforeNestedStart;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });

  const result = effects.advanceOwnerTurn(proxy);
  assert.ok(result);
  assert.equal(attemptedNestedCalls, true,
    'the outer first descriptor trap must attempt both raw-target nested phases');
  assert.equal(nestedEndReturned, false,
    'raw-target owner-end must reject before it can consume clocks a second time');
  assert.equal(nestedEndError?.code, 'STRATEGY_OWNER_TURN_ADVANCE_REENTRANT');
  assert.equal(nestedEndError?.field, 'ownerTurnAdvance');
  assert.equal(nestedEndError?.reason, 'in_progress');
  assert.equal(nestedEndDescriptorReads, 0,
    'raw-target owner-end must reject before invoking the raw target descriptor trap');
  assert.equal(nestedStartReturned, false,
    'raw-target owner-start must reject before it can apply a second DoT tick');
  assert.equal(nestedStartError?.code, 'STRATEGY_DOT_OWNER_START_STATE_INVALID');
  assert.equal(nestedStartError?.field, 'dotOwnerStartTicksApplied');
  assert.equal(nestedStartError?.reason, 'in_progress');
  assert.equal(nestedStartDescriptorReads, 0,
    'raw-target owner-start must reject before invoking the raw target descriptor trap');
  assert.ok(descriptorReads > 0,
    'the outer transition must complete through the caller Proxy');
  assert.ok(rawTargetDescriptorReads > 0,
    'the outer descriptor reads must traverse the nested raw-target Proxy');
  assert.equal(actor.hp, 990,
    'the raw-target nested calls must not apply a second Poison tick');
  assert.equal(actor.poisonTurns, 1,
    'the outer owner-end must consume the Poison clock exactly once');
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'the successful owner-end must release the phase marker');
  assert.equal(actor.miracleThreadHealCut, 1,
    'the raw-target alias cannot consume Miracle Thread twice');
  assert.equal(actor.oathShieldCooldown, 1,
    'the raw-target alias cannot consume cooldown twice');
  assert.doesNotThrow(() => effects.tickStartOfOwnerTurn(actor),
    'the synchronous context guard must be released after the outer call');
  assert.equal(actor.hp, 980,
    'the next ordinary owner-start remains available after guard release');
}

// Both public lifecycle entrypoints must release the global and identity
// guards when a caller-owned descriptor trap aborts the outer transition.
for (const failedEntryPoint of ['advanceOwnerTurn', 'tickStartOfOwnerTurn']) {
  const actor = effects.makeCombatant({
    id: 'owner-turn-lifecycle-failure-release-' + failedEntryPoint,
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 1
  });
  let throwPhaseDescriptor = true;
  const proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'dotOwnerStartTicksApplied' && throwPhaseDescriptor) {
        throwPhaseDescriptor = false;
        throw new Error('owner-turn lifecycle phase descriptor failure');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });

  assert.throws(() => effects[failedEntryPoint](proxy), error =>
    error?.code === 'STRATEGY_DOT_OWNER_PHASE_STATE_INVALID'
      && error.field === 'dotOwnerStartTicksApplied'
      && error.reason === 'reflection_failure',
    failedEntryPoint + ' must preserve the established typed phase-descriptor failure contract');
  const recoveryEntryPoint = failedEntryPoint === 'advanceOwnerTurn'
    ? 'tickStartOfOwnerTurn' : 'advanceOwnerTurn';
  assert.doesNotThrow(() => effects[recoveryEntryPoint](actor),
    failedEntryPoint + ' failure must release the shared lifecycle guard');
}
// Owner-end is also blocked while owner-start is ticking. A descriptor
// callback cannot finalize the same recipient clocks halfway through the
// owner-start transaction and let the outer tick use stale phase inputs.
{
  const actor = effects.makeCombatant({
    id: 'direct-owner-start-blocks-owner-end-reentrant',
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 1
  });
  let attemptedNestedEnd = false;
  let nestedEndError = null;
  let descriptorReads = 0;
  let nestedEndDescriptorReads = null;
  let proxy;
  proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'poisonTurns') {
        descriptorReads += 1;
        if (!attemptedNestedEnd) {
          attemptedNestedEnd = true;
          const beforeNested = descriptorReads;
          try {
            effects.advanceOwnerTurn(proxy);
          } catch (error) {
            nestedEndError = error;
          }
          nestedEndDescriptorReads = descriptorReads - beforeNested;
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const events = effects.tickStartOfOwnerTurn(proxy);
  assert.equal(events.length, 1);
  assert.equal(events[0].tag, 'poison_tick');
  assert.equal(attemptedNestedEnd, true);
  assert.equal(nestedEndError?.code, 'STRATEGY_OWNER_TURN_ADVANCE_REENTRANT');
  assert.equal(nestedEndError?.field, 'ownerTurnAdvance');
  assert.equal(nestedEndError?.reason, 'in_progress');
  assert.equal(nestedEndDescriptorReads, 0,
    'nested owner-end must reject before reading any owner-turn source descriptor');
  assert.equal(actor.hp, 990,
    'the outer owner-start remains the only transition to commit Poison damage');
  assert.equal(actor.poisonTurns, 1,
    're-entrant owner-end cannot consume the Poison clock during owner-start');
  assert.equal(actor.dotOwnerStartTicksApplied, true);
}

// The public Effects entrypoint enforces the same one-owner-start-per-turn
// phase boundary as Native preparation. Repeated direct calls must not replay
// Poison/Frostfire/Burn/Bleed damage before owner-turn finalization resets it.
{
  const actor = effects.makeCombatant({
    id: 'direct-dot-owner-start-one-shot',
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 1
  });
  const firstEvents = effects.tickStartOfOwnerTurn(actor);
  assert.equal(firstEvents.length, 1);
  assert.equal(firstEvents[0].tag, 'poison_tick');
  assert.equal(actor.hp, 990);
  assert.equal(actor.poisonTurns, 1,
    'owner-start applies damage while the owner-turn duration remains until owner-end');
  assert.equal(actor.dotOwnerStartTicksApplied, true);

  const beforeDuplicate = {
    hp: Object.getOwnPropertyDescriptor(actor, 'hp'),
    poisonTurns: Object.getOwnPropertyDescriptor(actor, 'poisonTurns'),
    burnTurns: Object.getOwnPropertyDescriptor(actor, 'burnTurns'),
    bleedStacks: Object.getOwnPropertyDescriptor(actor, 'bleedStacks'),
    bleedTurns: Object.getOwnPropertyDescriptor(actor, 'bleedTurns'),
    frostfireEffects: Object.getOwnPropertyDescriptor(actor, 'frostfireEffects'),
    phase: Object.getOwnPropertyDescriptor(actor, 'dotOwnerStartTicksApplied')
  };
  let duplicateStatusDescriptorReads = 0;
  const duplicateCall = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'poisonTurns' || key === 'burnTurns'
          || key === 'bleedStacks' || key === 'bleedTurns'
          || key === 'frostfireEffects') {
        duplicateStatusDescriptorReads += 1;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(() => effects.tickStartOfOwnerTurn(duplicateCall), error =>
    error?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && error.field === 'dotOwnerStartTicksApplied'
      && error.reason === 'already_applied');
  assert.equal(duplicateStatusDescriptorReads, 0,
    'duplicate entry rejects from the phase marker before reading status descriptors');
  assert.deepEqual({
    hp: Object.getOwnPropertyDescriptor(actor, 'hp'),
    poisonTurns: Object.getOwnPropertyDescriptor(actor, 'poisonTurns'),
    burnTurns: Object.getOwnPropertyDescriptor(actor, 'burnTurns'),
    bleedStacks: Object.getOwnPropertyDescriptor(actor, 'bleedStacks'),
    bleedTurns: Object.getOwnPropertyDescriptor(actor, 'bleedTurns'),
    frostfireEffects: Object.getOwnPropertyDescriptor(actor, 'frostfireEffects'),
    phase: Object.getOwnPropertyDescriptor(actor, 'dotOwnerStartTicksApplied')
  }, beforeDuplicate, 'duplicate direct owner-start must reject without any state mutation');

  effects.advanceOwnerTurn(actor);
  assert.equal(actor.poisonTurns, 0);
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'owner-turn finalization releases the one-shot owner-start phase');
  const nextTurnEvents = effects.tickStartOfOwnerTurn(actor);
  assert.deepEqual(nextTurnEvents, [],
    'the next owner-start proceeds after the duration clock is consumed');
  assert.equal(actor.hp, 990);
  assert.equal(actor.dotOwnerStartTicksApplied, true);
}

// Re-entry from an own-descriptor Proxy trap must not execute a second
// owner-end transition while the outer invocation is still preparing its
// recipient-owned clock/ledger snapshot. The same-object guard must be
// installed before the first observable descriptor read and always released.
{
  const actor = effects.makeCombatant({
    id: 'direct-owner-turn-advance-reentrant',
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 2
  });
  actor.miracleThreadHealCut = 2;
  actor.oathShieldCooldown = 2;
  effects.tickStartOfOwnerTurn(actor);
  assert.equal(actor.hp, 990);
  assert.equal(actor.poisonTurns, 2);
  assert.equal(actor.dotOwnerStartTicksApplied, true);

  let attemptedNestedCall = false;
  let nestedError = null;
  let nestedStartError = null;
  let descriptorReads = 0;
  let nestedDescriptorReads = null;
  let nestedStartDescriptorReads = null;
  let proxy;
  proxy = new Proxy(actor, {
    getOwnPropertyDescriptor(target, key) {
      descriptorReads += 1;
      if (!attemptedNestedCall) {
        attemptedNestedCall = true;
        const beforeNested = descriptorReads;
        try {
          effects.advanceOwnerTurn(proxy);
        } catch (error) {
          nestedError = error;
        }
        nestedDescriptorReads = descriptorReads - beforeNested;
        const beforeNestedStart = descriptorReads;
        const NativeTypeError = TypeError;
        const nativeDefine = Object.defineProperty;
        const nativeGetOwn = Object.getOwnPropertyDescriptor;
        const fields = ['code', 'field', 'reason'];
        const originalDescriptors = {};
        const setterCalls = { code: 0, field: 0, reason: 0 };
        for (const field of fields) {
          originalDescriptors[field] = nativeGetOwn(NativeTypeError.prototype, field);
          nativeDefine(NativeTypeError.prototype, field, {
            configurable: true,
            set() { setterCalls[field] += 1; }
          });
        }
        try {
          try {
            effects.tickStartOfOwnerTurn(proxy);
          } catch (error) {
            nestedStartError = error;
          }
        } finally {
          for (const field of fields) {
            if (originalDescriptors[field]) {
              nativeDefine(NativeTypeError.prototype, field, originalDescriptors[field]);
            } else {
              delete NativeTypeError.prototype[field];
            }
          }
        }
        nestedStartDescriptorReads = descriptorReads - beforeNestedStart;
        assert.deepEqual(setterCalls, { code: 0, field: 0, reason: 0 },
          'the nested lifecycle rejection must define own metadata instead of invoking inherited setters');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });

  const result = effects.advanceOwnerTurn(proxy);
  assert.ok(result);
  assert.equal(attemptedNestedCall, true,
    'the first owner-turn preflight descriptor must attempt the nested call');
  assert.equal(nestedError?.code, 'STRATEGY_OWNER_TURN_ADVANCE_REENTRANT');
  assert.equal(nestedError?.field, 'ownerTurnAdvance');
  assert.equal(nestedError?.reason, 'in_progress');
  assert.equal(nestedDescriptorReads, 0,
    'the nested owner-end call must reject before it performs any descriptor read');
  assert.equal(nestedStartError?.code, 'STRATEGY_DOT_OWNER_START_STATE_INVALID',
    'owner-start cannot re-enter while owner-end is consuming the recipient clock');
  assert.equal(nestedStartError?.field, 'dotOwnerStartTicksApplied');
  assert.equal(nestedStartError?.reason, 'in_progress');
  assert.equal(nestedStartDescriptorReads, 0,
    'cross-phase owner-start must reject before its first status descriptor read');
  assert.ok(descriptorReads > 0,
    'the outer owner-end transition must continue through the supplied Proxy');
  assert.equal(actor.poisonTurns, 1,
    'the prepared Poison clock must be consumed exactly once');
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'the successful owner-end releases the DoT owner-start phase');
  assert.equal(actor.miracleThreadHealCut, 1,
    'the owner-end reentrancy attempt must not consume Miracle Thread twice');
  assert.equal(actor.oathShieldCooldown, 1,
    'the owner-end reentrancy attempt must not consume cooldown twice');

  // A failed/finished invocation cannot leave the identity guard stuck.
  const nextActor = effects.makeCombatant({
    id: 'direct-owner-turn-advance-next-invocation',
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 1
  });
  effects.tickStartOfOwnerTurn(nextActor);
  assert.doesNotThrow(() => effects.advanceOwnerTurn(nextActor),
    'owner-end guard is scoped to the exact combatant identity');
}

// Owner-turn consumption preflights a positive writable counter before any
// owner-start DoT work and then consumes the same descriptor-captured value.
{
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
  const actor = effects.makeCombatant({
    id: 'stun-native-positive-readonly', side: 'ally', maxHP: 1000, hp: 1000,
    poisonTurns: 1, stunTurns: 1
  });
  Object.defineProperty(actor, 'stunTurns', {
    configurable: true, enumerable: true, writable: false, value: 1
  });
  const before = {
    hp: actor.hp,
    poisonTurns: actor.poisonTurns,
    stunTurns: actor.stunTurns,
    dotOwnerStartTicksApplied: actor.dotOwnerStartTicksApplied
  };
  assert.throws(() => lifecycle.prepareActorTurn([actor], actor.id), error =>
    error?.code === 'NATIVE_TURN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'not_writable');
  assert.deepEqual({
    hp: actor.hp,
    poisonTurns: actor.poisonTurns,
    stunTurns: actor.stunTurns,
    dotOwnerStartTicksApplied: actor.dotOwnerStartTicksApplied
  }, before, 'non-writable positive Stun fails before owner-start DoT damage or marker mutation');
}

// A Proxy [[Get]] cannot replace the own-data snapshot between validation,
// overlap checks and the post-DoT Stun decrement.
{
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
  const actor = effects.makeCombatant({
    id: 'stun-native-proxy-get', side: 'ally', maxHP: 1000, hp: 1000,
    stunTurns: 2
  });
  let stunGetCalls = 0;
  const proxy = new Proxy(actor, {
    get(target, property, receiver) {
      if (property === 'stunTurns') {
        stunGetCalls += 1;
        return 99;
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const result = lifecycle.prepareActorTurn([proxy], actor.id);
  assert.equal(stunGetCalls, 0, 'native Stun decisions must reuse the descriptor-captured counter');
  assert.equal(result.skip, true);
  const event = result.events.find(row => row.type === 'stun_skip');
  assert.ok(event);
  assert.equal(event.turnsLeftBeforeConsumption, 2);
  assert.equal(event.turnsLeftAfterConsumption, 1);
  assert.equal(actor.stunTurns, 1);
}

// A zero Stun counter is a no-op even when it is read-only: no decrement is
// attempted, and an otherwise legal owner-start can proceed.
{
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
  const actor = effects.makeCombatant({
    id: 'stun-native-zero-readonly', side: 'ally', maxHP: 1000, hp: 1000,
    stunTurns: 0
  });
  Object.defineProperty(actor, 'stunTurns', {
    configurable: true, enumerable: true, writable: false, value: 0
  });
  const result = lifecycle.prepareActorTurn([actor], actor.id);
  assert.equal(result.skip, false);
  assert.equal(actor.stunTurns, 0);
  assert.equal(actor.dotOwnerStartTicksApplied, true);
}

// The standalone consumer uses the same own-data boundary rather than
// coercive reads or a late assignment to a non-writable counter.
{
  const actor = effects.makeCombatant({
    id: 'stun-direct-consumer-safe-decrement', side: 'ally', maxHP: 1000, hp: 1000,
    stunTurns: 2
  });
  assert.deepEqual(effects.consumeStunOnOwnerTurn(actor), { skipped: true, remaining: 1 });
  assert.equal(actor.stunTurns, 1);
}

{
  const actor = effects.makeCombatant({
    id: 'stun-direct-consumer-zero-readonly', side: 'ally', maxHP: 1000, hp: 1000,
    stunTurns: 0
  });
  Object.defineProperty(actor, 'stunTurns', {
    configurable: true, enumerable: true, writable: false, value: 0
  });
  assert.deepEqual(effects.consumeStunOnOwnerTurn(actor), { skipped: false, remaining: 0 });
  assert.equal(actor.stunTurns, 0);
}

{
  const actor = effects.makeCombatant({
    id: 'stun-direct-consumer-readonly', side: 'ally', maxHP: 1000, hp: 1000,
    stunTurns: 1
  });
  Object.defineProperty(actor, 'stunTurns', {
    configurable: true, enumerable: true, writable: false, value: 1
  });
  assert.throws(() => effects.consumeStunOnOwnerTurn(actor), error =>
    error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'not_writable');
  assert.equal(actor.stunTurns, 1);
}

{
  const actor = effects.makeCombatant({
    id: 'stun-direct-consumer-accessor', side: 'ally', maxHP: 1000, hp: 1000
  });
  let getterCalls = 0;
  Object.defineProperty(actor, 'stunTurns', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 1; }
  });
  assert.throws(() => effects.consumeStunOnOwnerTurn(actor), error =>
    error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
}

// A descriptor-valid Proxy setter that acknowledges but drops the Stun
// decrement must not make the standalone consumer report a consumed action.
{
  const actor = effects.makeCombatant({
    id: 'stun-direct-consumer-noop-write', side: 'ally', maxHP: 1000, hp: 1000,
    stunTurns: 2
  });
  const before = Object.getOwnPropertyDescriptor(actor, 'stunTurns');
  const proxy = new Proxy(actor, {
    set(target, key, value, receiver) {
      if (key === 'stunTurns') return true;
      return Reflect.set(target, key, value, receiver);
    }
  });
  assert.throws(() => effects.consumeStunOnOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(actor, 'stunTurns'), before,
    'no-op acknowledgement cannot consume or fabricate the positive Stun clock');
}

// A setter that mutates the counter and then throws still fails closed; the
// observed state is retained rather than falsely reported as a successful skip.
{
  const actor = effects.makeCombatant({
    id: 'stun-direct-consumer-throw-write', side: 'ally', maxHP: 1000, hp: 1000,
    stunTurns: 2
  });
  const before = Object.getOwnPropertyDescriptor(actor, 'stunTurns');
  const proxy = new Proxy(actor, {
    set(target, key, value, receiver) {
      if (key === 'stunTurns') {
        Reflect.defineProperty(target, key, { ...before, value });
        throw new Error('injected Stun setter failure after mutation');
      }
      return Reflect.set(target, key, value, receiver);
    }
  });
  assert.throws(() => effects.consumeStunOnOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
      && error.field === 'stunTurns' && error.reason === 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(actor, 'stunTurns'), before,
    'a setter that mutates and then throws is rolled back to the captured descriptor');
}


 // Oathshield availability is a strict own-data cooldown decision. Malformed,
 // inherited, accessor-backed or absent counters are not interpreted as ready.
 function makeOathshieldOwner(id, cooldown = 0) {
   return effects.makeCombatant({
     id, side: 'ally', maxHP: 1000, hp: 1000, oathShieldCooldown: cooldown
   });
 }
 function makeOathshieldRecipient(id) {
   return effects.makeCombatant({
     id, side: 'ally', maxHP: 1000, hp: 1000
   });
 }
 for (const [label, cooldown] of [
   ['negative', -1],
   ['nan', NaN],
   ['positive-infinity', Infinity],
   ['negative-infinity', -Infinity],
   ['unsafe-integer', 2 ** 54],
   ['numeric-string', '0'],
   ['boolean-false', false],
   ['boolean-true', true],
   ['null', null]
 ]) {
   const owner = makeOathshieldOwner('oathshield-cooldown-invalid-' + label, cooldown);
   const recipient = makeOathshieldRecipient('oathshield-recipient-invalid-' + label);
   const before = structuredClone([owner, recipient]);
   assert.throws(() => effects.oathshieldOnStun(owner, recipient, 0.12), error =>
     error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
       && error.field === 'oathShieldCooldown'
       && error.reason === 'invalid_value',
   label + ': malformed cooldown must not authorize a new Oathshield grant');
   assert.deepEqual([owner, recipient], before,
     label + ': invalid cooldown must reject before owner or recipient mutation');
 }

 {
   const owner = makeOathshieldOwner('oathshield-cooldown-absent');
   const recipient = makeOathshieldRecipient('oathshield-recipient-cooldown-absent');
   delete owner.oathShieldCooldown;
   const before = structuredClone([owner, recipient]);
   assert.throws(() => effects.oathshieldOnStun(owner, recipient, 0.12), error =>
     error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
       && error.field === 'oathShieldCooldown'
       && error.reason === 'missing_own_data');
   assert.deepEqual([owner, recipient], before,
     'an absent cooldown is unknown, not an available grant');
 }

 {
   const owner = makeOathshieldOwner('oathshield-cooldown-own-accessor');
   const recipient = makeOathshieldRecipient('oathshield-recipient-own-accessor');
   let getterCalls = 0;
   Object.defineProperty(owner, 'oathShieldCooldown', {
     configurable: true, enumerable: true,
     get() { getterCalls += 1; return 0; }
   });
   const recipientBefore = structuredClone(recipient);
   assert.throws(() => effects.oathshieldOnStun(owner, recipient, 0.12), error =>
     error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
       && error.field === 'oathShieldCooldown'
       && error.reason === 'accessor');
   assert.equal(getterCalls, 0,
     'Oathshield cooldown accessors must never be invoked');
   assert.deepEqual(recipient, recipientBefore);
 }

 {
   const rawOwner = makeOathshieldOwner('oathshield-cooldown-inherited-accessor');
   const recipient = makeOathshieldRecipient('oathshield-recipient-inherited-accessor');
   delete rawOwner.oathShieldCooldown;
   let getterCalls = 0;
   const prototype = Object.create(Object.getPrototypeOf(rawOwner));
   Object.defineProperty(prototype, 'oathShieldCooldown', {
     configurable: true,
     get() { getterCalls += 1; return 0; }
   });
   Object.setPrototypeOf(rawOwner, prototype);
   const recipientBefore = structuredClone(recipient);
   assert.throws(() => effects.oathshieldOnStun(rawOwner, recipient, 0.12), error =>
     error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
       && error.field === 'oathShieldCooldown'
       && error.reason === 'inherited_property');
   assert.equal(getterCalls, 0,
     'inherited Oathshield cooldown accessors must never be invoked');
   assert.deepEqual(recipient, recipientBefore);
 }

 {
   const rawOwner = makeOathshieldOwner('oathshield-cooldown-reflection-failure');
   const recipient = makeOathshieldRecipient('oathshield-recipient-reflection-failure');
   const before = structuredClone([rawOwner, recipient]);
   const proxy = new Proxy(rawOwner, {
     getOwnPropertyDescriptor(target, key) {
       if (key === 'oathShieldCooldown') throw new Error('private cooldown descriptor detail');
       return Reflect.getOwnPropertyDescriptor(target, key);
     }
   });
   assert.throws(() => effects.oathshieldOnStun(proxy, recipient, 0.12), error =>
     error?.code === 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID'
       && error.field === 'oathShieldCooldown'
       && error.reason === 'reflection_failure');
   assert.deepEqual([rawOwner, recipient], before,
     'uninspectable cooldown must not commit Oathshield state');
 }

 {
   const owner = makeOathshieldOwner('oathshield-cooldown-positive-readonly', 2);
   const recipient = makeOathshieldRecipient('oathshield-recipient-positive-readonly');
   Object.defineProperty(owner, 'oathShieldCooldown', {
     configurable: true, enumerable: true, writable: false, value: 2
   });
   const result = effects.oathshieldOnStun(owner, recipient, 0.12);
   assert.deepEqual(result, { activated: false, reason: 'cooldown' },
     'a valid positive cooldown remains a read-only no-op even when its descriptor is not writable');
   assert.equal(owner.oathShieldCooldown, 2);
   assert.equal(recipient.shield, 0);
   assert.equal(recipient.oathShieldLayer, null);
 }

 {
   const owner = makeOathshieldOwner('oathshield-cooldown-valid-zero', 0);
   const recipient = makeOathshieldRecipient('oathshield-recipient-valid-zero');
   const result = effects.oathshieldOnStun(owner, recipient, 0.12);
   assert.equal(result.activated, true);
   assert.equal(owner.oathShieldCooldown, 3);
   assert.equal(recipient.oathShieldLayer.remaining, 120);
   assert.equal(recipient.shield, 120);
 }

console.log('Stun duration boundary passed: direct and Engine proc paths validate positive integer durations, preserve default/max refresh, and reject malformed values before either combatant is mutated');
