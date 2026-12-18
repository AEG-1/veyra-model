'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function fighter(id, side, effects = []) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0, effects
  });
}

function timedRow(turns, applierId = 'caster') {
  return { key: 'attack_core', multiplier: 0.80, turns, source: 'test', applierId };
}

// Safe owner-action clocks continue to decrement and expire in the existing
// order. MAX_SAFE_INTEGER is still exactly decrementable.
{
  const maximum = fighter('timed-safe-maximum', 'enemy', [timedRow(Number.MAX_SAFE_INTEGER)]);
  const first = api.effects.advanceApplierAction([maximum], 'caster');
  assert.deepEqual(first, []);
  assert.equal(maximum.effects[0].turns, Number.MAX_SAFE_INTEGER - 1);

  const short = fighter('timed-safe-two-turns', 'enemy', [timedRow(2)]);
  assert.deepEqual(api.effects.advanceApplierAction([short], 'caster'), []);
  assert.equal(short.effects[0].turns, 1);
  assert.deepEqual(api.effects.advanceApplierAction([short], 'caster'), [
    { targetId: 'timed-safe-two-turns', source: 'test', key: 'attack_core' }
  ]);
  assert.deepEqual(short.effects, []);
}

// An imported/legacy unsafe counter is rejected before any earlier unit's
// otherwise-valid counter can be consumed.
for (const turns of [2 ** 53, 2 ** 54]) {
  const first = fighter('timed-preflight-first-' + String(turns), 'ally', [timedRow(2)]);
  const malformed = fighter('timed-preflight-late-' + String(turns), 'enemy', [timedRow(turns)]);
  const before = structuredClone([first, malformed]);

  assert.throws(() => api.effects.advanceApplierAction([first, malformed], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 1
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'not_nonnegative_safe_integer');
  assert.deepEqual([first, malformed], before,
    'a later invalid timer must not partially consume an earlier valid timer');
}

// Recipient-owned rows still expire only at their owner's end; applier-owned
// rows retain their full duration until advanceApplierAction().
{
  const target = fighter('timed-recipient-owner-clock', 'ally', [
    timedRow(2, null),
    timedRow(3, 'other-caster')
  ]);
  api.effects.advanceOwnerTurn(target);
  assert.equal(target.effects.length, 2);
  assert.equal(target.effects[0].turns, 1);
  assert.equal(target.effects[1].turns, 3);
  api.effects.advanceOwnerTurn(target);
  assert.deepEqual(target.effects, [target.effects.find(row => row.applierId === 'other-caster')]);
  assert.equal(target.effects[0].turns, 3);
}

// Unsafe recipient-owned clocks are rejected before any other owner-end
// countdown, DoT phase flag, Burn latch or shield clock can mutate.
for (const turns of [2 ** 53, 2 ** 54]) {
  const target = fighter('timed-recipient-owner-unsafe-' + String(turns), 'ally', [
    timedRow(turns, null)
  ]);
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.burnActionPending = true;
  target.miracleThreadHealCut = 2;
  target.oathShieldCooldown = 2;
  target.dotOwnerStartTicksApplied = true;
  const before = structuredClone(target);

  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'not_nonnegative_safe_integer');
  assert.deepEqual(target, before,
    'unsafe recipient-owned timer must reject before any other owner-end state changes');
}

// The effects parent itself is resolved through an own data descriptor.
{
  const target = fighter('timed-recipient-parent-own-accessor', 'ally', [timedRow(2, null)]);
  const row = target.effects[0];
  let getterCalls = 0;
  Object.defineProperty(target, 'effects', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return [row]; }
  });
  const burnBefore = target.burnTurns;
  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'effects' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(row.turns, 2);
  assert.equal(target.burnTurns, burnBefore);
}

{
  const target = fighter('timed-recipient-parent-inherited-accessor', 'ally');
  delete target.effects;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperty(prototype, 'effects', {
    configurable: true, get() { getterCalls += 1; return []; }
  });
  Object.setPrototypeOf(target, prototype);
  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'effects' && error.reason === 'inherited');
  assert.equal(getterCalls, 0);
  assert.equal(target.burnTurns, 0);
}

// A Proxy get trap cannot substitute a competing effects array; the plan,
// commit and returned count all use the own data descriptor's array.
{
  const target = fighter('timed-recipient-parent-proxy-get', 'ally', [timedRow(2, null)]);
  let getCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, property, receiver) {
      if (property === 'effects') {
        getCalls += 1;
        return [];
      }
      return Reflect.get(inner, property, receiver);
    }
  });
  const result = api.effects.advanceOwnerTurn(proxy);
  assert.equal(getCalls, 0);
  assert.equal(target.effects.length, 1);
  assert.equal(target.effects[0].turns, 1);
  assert.equal(result.effects, 1);
}

// Indexed rows are also descriptor-only; accessor and inherited array slots
// are rejected without invocation before any owner-end state changes.
{
  const target = fighter('timed-recipient-array-slot-accessor', 'ally', [timedRow(2, null)]);
  const rows = target.effects;
  const row = rows[0];
  let getterCalls = 0;
  Object.defineProperty(rows, '0', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return row; }
  });
  const before = { burnTurns: target.burnTurns, miracleThreadHealCut: target.miracleThreadHealCut };
  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === '0' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.strictEqual(target.effects, rows);
  assert.deepEqual({ burnTurns: target.burnTurns, miracleThreadHealCut: target.miracleThreadHealCut }, before);
}

{
  const target = fighter('timed-recipient-array-slot-inherited', 'ally');
  const rows = [timedRow(2, null)];
  delete rows[0];
  let getterCalls = 0;
  const prototype = Object.create(Array.prototype);
  Object.defineProperty(prototype, '0', {
    configurable: true, get() { getterCalls += 1; return timedRow(2, null); }
  });
  Object.setPrototypeOf(rows, prototype);
  target.effects = rows;
  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === '0' && error.reason === 'inherited');
  assert.equal(getterCalls, 0);
  assert.strictEqual(target.effects, rows);
  assert.equal(target.burnTurns, 0);
}

// Recipient-owned accessors are rejected without getter calls or owner-end mutation.
{
  const target = fighter('timed-recipient-owner-accessor', 'ally', [timedRow(2, null)]);
  let getterCalls = 0;
  Object.defineProperty(target.effects[0], 'turns', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 2; }
  });
  const row = target.effects[0];
  const effectsArray = target.effects;
  const turnsDescriptor = Object.getOwnPropertyDescriptor(row, 'turns');
  const ownerEndBefore = {
    burnTurns: target.burnTurns,
    burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending,
    miracleThreadHealCut: target.miracleThreadHealCut,
    oathShieldCooldown: target.oathShieldCooldown,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied
  };
  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'turns' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.strictEqual(target.effects, effectsArray);
  assert.strictEqual(target.effects[0], row);
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), turnsDescriptor);
  assert.deepEqual({
    burnTurns: target.burnTurns,
    burnDamagePenaltyActive: target.burnDamagePenaltyActive,
    burnActionPending: target.burnActionPending,
    miracleThreadHealCut: target.miracleThreadHealCut,
    oathShieldCooldown: target.oathShieldCooldown,
    dotOwnerStartTicksApplied: target.dotOwnerStartTicksApplied
  }, ownerEndBefore);
}

// Inherited recipient-owned duration state is never consumed.
{
  const target = fighter('timed-recipient-owner-inherited', 'ally');
  let getterCalls = 0;
  const row = { key: 'attack_core', multiplier: 0.8, source: 'test', applierId: null };
  const prototype = Object.create(Object.getPrototypeOf(row));
  Object.defineProperty(prototype, 'turns', {
    configurable: true, get() { getterCalls += 1; return 2; }
  });
  Object.setPrototypeOf(row, prototype);
  target.effects = [row];
  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'turns' && error.reason === 'inherited');
  assert.equal(getterCalls, 0);
  assert.equal(target.effects[0], row);
  assert.equal(target.burnTurns, 0);
}

// Read-only recipient-owned counters reject before any owner-end mutation.
{
  const target = fighter('timed-recipient-owner-readonly', 'ally', [timedRow(2, null)]);
  Object.defineProperty(target.effects[0], 'turns', {
    configurable: true, enumerable: true, writable: false, value: 2
  });
  const before = structuredClone(target);
  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'turns' && error.reason === 'not_writable');
  assert.deepEqual(target, before);
}

// The existing detached Engine preview must also reject imported recipient-owned
// unsafe rows before the actual attack exchange mutates either participant.
{
  const attackerId = 'timed-engine-recipient-owned-attacker';
  const attacker = fighter(attackerId, 'ally', [{
    key: 'attack_core', multiplier: 0.80, turns: 2 ** 53,
    source: 'imported-recipient-owned', applierId: null
  }]);
  const defender = fighter('timed-engine-recipient-owned-defender', 'enemy');
  const before = structuredClone([attacker, defender]);

  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'timed-engine-recipient-owned-duration',
    rng: new api.triggers.RandomStream(56302),
    procConfig: [],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
    && error.field === 'turns' && error.reason === 'not_nonnegative_safe_integer');
  assert.deepEqual([attacker, defender], before,
    'recipient-owned imported timer must reject before the original attack exchange mutates');
}

// An own non-null malformed effects parent fails before any other
// owner-end clocks (DoT, Burn, Miracle Thread, Oath cooldown or taunt) change.
for (const malformedEffects of [{ malformed: true }, 'not-an-array']) {
  const target = fighter('timed-malformed-parent-' + typeof malformedEffects, 'ally');
  target.effects = malformedEffects;
  target.poisonTurns = 2;
  target.poisoned = true;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.burnActionPending = true;
  target.bleedStacks = 2;
  target.bleedTurns = 2;
  target.dotOwnerStartTicksApplied = true;
  target.miracleThreadHealCut = 2;
  target.oathShieldCooldown = 3;
  // Exercise the actual owner-end paths, not only inactive/zero state:
  // a positive Oath layer is reflected in aggregate shield, and this valid
  // Taunt tuple expires at this owner-end because its fresh-skip flag is false.
  target.shield = 8;
  target.oathShieldLayer = { remaining: 8, capacity: 10, turnsRemaining: 2 };
  target.tauntTurnsRemaining = 2;
  target.tauntSkipNextOwnerEnd = false;
  target.tauntSource = 'Taunt';
  const before = structuredClone(target);

  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === null
      && error.field === 'effects'
      && error.reason === 'invalid_value');
  assert.deepEqual(target, before,
    'malformed non-null effects parent must reject before all owner-end mutations');
}

// Preserve compatibility for absent and nullish no-effects parents.
{
  const target = fighter('timed-absent-parent', 'ally');
  delete target.effects;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.dotOwnerStartTicksApplied = true;
  target.miracleThreadHealCut = 2;
  target.oathShieldCooldown = 2;
  const result = api.effects.advanceOwnerTurn(target);
  assert.equal(Object.prototype.hasOwnProperty.call(target, 'effects'), false);
  assert.equal(target.burnTurns, 1);
  assert.equal(target.miracleThreadHealCut, 1);
  assert.equal(target.oathShieldCooldown, 1);
  assert.equal(result.effects, 0);
}

{
  const target = fighter('timed-null-parent', 'ally');
  target.effects = null;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.dotOwnerStartTicksApplied = true;
  target.miracleThreadHealCut = 2;
  target.oathShieldCooldown = 2;
  const result = api.effects.advanceOwnerTurn(target);
  assert.strictEqual(target.effects, null);
  assert.equal(target.burnTurns, 1);
  assert.equal(target.miracleThreadHealCut, 1);
  assert.equal(target.oathShieldCooldown, 1);
  assert.equal(result.effects, 0);
}

// Accessor-backed counters are rejected without invoking their getter.
{
  const target = fighter('timed-accessor-counter', 'enemy');
  let getterCalls = 0;
  const row = timedRow(2);
  Object.defineProperty(row, 'turns', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 2; }
  });
  target.effects = [row];

  assert.throws(() => api.effects.advanceApplierAction([target], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'turns' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
}

// A read-only counter must be rejected before any other row is decremented.
{
  const first = fighter('timed-readonly-first', 'ally', [timedRow(2)]);
  const lockedRow = timedRow(2);
  Object.defineProperty(lockedRow, 'turns', {
    configurable: true, enumerable: true, writable: false, value: 2
  });
  const second = fighter('timed-readonly-second', 'enemy', [lockedRow]);
  const before = structuredClone([first, second]);

  assert.throws(() => api.effects.advanceApplierAction([first, second], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'turns' && error.reason === 'not_writable');
  assert.deepEqual([first, second], before);
}

// A Proxy may acknowledge a timed-counter descriptor write without
// applying it. The commit must verify the postcondition and roll back any
// earlier counter writes instead of leaving a duration unconsumed.
{
  const first = fighter('timed-write-noop-first', 'ally', [timedRow(2)]);
  const second = fighter('timed-write-noop-second', 'enemy');
  const rawSecondRow = timedRow(2);
  let noopWriteCalls = 0;
  const secondRow = new Proxy(rawSecondRow, {
    defineProperty(target, field, descriptor) {
      if (field === 'turns' && descriptor.value === 1) {
        noopWriteCalls += 1;
        return true;
      }
      return Reflect.defineProperty(target, field, descriptor);
    }
  });
  second.effects = [secondRow];

  const firstEffects = first.effects;
  const secondEffects = second.effects;
  const firstBefore = Object.getOwnPropertyDescriptor(firstEffects[0], 'turns');
  const secondBefore = Object.getOwnPropertyDescriptor(rawSecondRow, 'turns');
  const firstEffectsBefore = Object.getOwnPropertyDescriptor(first, 'effects');
  const secondEffectsBefore = Object.getOwnPropertyDescriptor(second, 'effects');

  assert.throws(() => api.effects.advanceApplierAction([first, second], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 1
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'postcondition_mismatch',
  'a no-op timed-counter write must fail its own-data postcondition');
  assert.equal(noopWriteCalls, 1);
  assert.strictEqual(first.effects, firstEffects);
  assert.strictEqual(second.effects, secondEffects);
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstEffects[0], 'turns'), firstBefore,
    'an earlier successful counter write must roll back after a later no-op');
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawSecondRow, 'turns'), secondBefore);
  assert.deepEqual(Object.getOwnPropertyDescriptor(first, 'effects'), firstEffectsBefore);
  assert.deepEqual(Object.getOwnPropertyDescriptor(second, 'effects'), secondEffectsBefore);
}

// A later parent effects-array write can reject after all counters and an
// earlier unit array have already committed. The full roster write set must
// restore both the counters and the original array descriptors/references.
{
  const first = fighter('timed-parent-write-first', 'ally', [timedRow(1)]);
  const secondRaw = fighter('timed-parent-write-second', 'enemy', [timedRow(1)]);
  const firstEffects = first.effects;
  const secondEffects = secondRaw.effects;
  const firstBefore = Object.getOwnPropertyDescriptor(firstEffects[0], 'turns');
  const secondBefore = Object.getOwnPropertyDescriptor(secondEffects[0], 'turns');
  const firstEffectsBefore = Object.getOwnPropertyDescriptor(first, 'effects');
  const secondEffectsBefore = Object.getOwnPropertyDescriptor(secondRaw, 'effects');
  let noopParentWriteCalls = 0;
  const second = new Proxy(secondRaw, {
    defineProperty(target, field, descriptor) {
      if (field === 'effects' && Array.isArray(descriptor.value)
          && descriptor.value.length === 0) {
        noopParentWriteCalls += 1;
        return true;
      }
      return Reflect.defineProperty(target, field, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceApplierAction([first, second], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 1
      && error.effectIndex === null
      && error.field === 'effects'
      && error.reason === 'postcondition_mismatch',
  'a no-op parent-array write must reject the combined roster commit');
  assert.equal(noopParentWriteCalls, 1);
  assert.strictEqual(first.effects, firstEffects,
    'an earlier committed parent array must restore its original reference');
  assert.strictEqual(secondRaw.effects, secondEffects);
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstEffects[0], 'turns'), firstBefore,
    'the first unit counter must restore after a later parent-array write rejects');
  assert.deepEqual(Object.getOwnPropertyDescriptor(secondEffects[0], 'turns'), secondBefore,
    'the second unit counter must restore after its parent-array write rejects');
  assert.deepEqual(Object.getOwnPropertyDescriptor(first, 'effects'), firstEffectsBefore);
  assert.deepEqual(Object.getOwnPropertyDescriptor(secondRaw, 'effects'), secondEffectsBefore);
}

// The maintained Engine already runs expiry on a detached preview before
// applying the real exchange. Unsafe imported timers must be caught there.
{
  const attackerId = 'timed-engine-imported-attacker';
  const attacker = fighter(attackerId, 'ally', [{
    key: 'attack_core', multiplier: 0.80, turns: 2 ** 53,
    source: 'imported', applierId: attackerId
  }]);
  const defender = fighter('timed-engine-imported-defender', 'enemy');
  const before = structuredClone([attacker, defender]);

  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'timed-engine-imported-duration',
    rng: new api.triggers.RandomStream(56301),
    procConfig: [],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
    && error.field === 'turns' && error.reason === 'not_nonnegative_safe_integer');
  assert.deepEqual([attacker, defender], before,
    'invalid imported timer must reject before the original attack exchange mutates');
}

console.log('Timed modifier consumption contract passed: stored clocks are own-data safe integers and reject atomically before expiry/exchange mutation.');
