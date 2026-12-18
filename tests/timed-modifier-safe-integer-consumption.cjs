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



// Applier-owned clock commits must verify the row's postcondition. A Proxy that
// returns true without changing its own-data counter cannot silently preserve
// an effect for an extra action.
{
  const row = timedRow(2);
  const proxyRow = new Proxy(row, {
    set(inner, key, value, receiver) {
      if (key === 'turns') return true;
      return Reflect.set(inner, key, value, receiver);
    }
  });
  const target = fighter('timed-applier-noop-row-write', 'enemy');
  target.effects = [proxyRow];
  const originalEffects = target.effects;
  const originalTurns = Object.getOwnPropertyDescriptor(row, 'turns');

  assert.throws(() => api.effects.advanceApplierAction([target], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'write_failure');
  assert.strictEqual(target.effects, originalEffects,
    'a rejected counter write must not replace the effects parent');
  assert.strictEqual(target.effects[0], proxyRow);
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), originalTurns,
    'a no-op acknowledged counter write must leave the original exact descriptor');
}

// A later row's write trap may re-enter and mutate an earlier counter after
// that counter's local postcondition passed. The complete write set must catch
// the conflict and restore both original counters and parent-array identities.
{
  const firstRow = timedRow(2);
  const secondRow = timedRow(2);
  const proxySecondRow = new Proxy(secondRow, {
    set(inner, key, value, receiver) {
      const accepted = Reflect.set(inner, key, value, inner);
      if (key === 'turns') firstRow.turns = 99;
      return accepted;
    }
  });
  const first = fighter('timed-applier-cross-row-first', 'ally', [firstRow]);
  const second = fighter('timed-applier-cross-row-second', 'enemy', [proxySecondRow]);
  const firstEffects = first.effects;
  const secondEffects = second.effects;
  const firstTurns = Object.getOwnPropertyDescriptor(firstRow, 'turns');
  const secondTurns = Object.getOwnPropertyDescriptor(secondRow, 'turns');

  assert.throws(() => api.effects.advanceApplierAction([first, second], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'turns'
      && error.reason === 'write_failure');
  assert.strictEqual(first.effects, firstEffects);
  assert.strictEqual(second.effects, secondEffects);
  assert.strictEqual(first.effects[0], firstRow);
  assert.strictEqual(second.effects[0], proxySecondRow);
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRow, 'turns'), firstTurns,
    'the earlier row mutated by a later callback must be restored');
  assert.deepEqual(Object.getOwnPropertyDescriptor(secondRow, 'turns'), secondTurns,
    'the later row must also return to its original own-data descriptor');
}

// If a later row refuses its write after an earlier row was decremented, the
// whole applier-action timer transition rolls back instead of consuming only a
// prefix of the roster.
{
  const firstRow = timedRow(2);
  const secondRow = timedRow(2);
  const proxySecondRow = new Proxy(secondRow, {
    set(inner, key, value, receiver) {
      if (key === 'turns') throw new Error('injected later timer write failure');
      return Reflect.set(inner, key, value, receiver);
    }
  });
  const first = fighter('timed-applier-later-failure-first', 'ally', [firstRow]);
  const second = fighter('timed-applier-later-failure-second', 'enemy', [proxySecondRow]);
  const firstEffects = first.effects;
  const secondEffects = second.effects;
  const firstTurns = Object.getOwnPropertyDescriptor(firstRow, 'turns');
  const secondTurns = Object.getOwnPropertyDescriptor(secondRow, 'turns');

  assert.throws(() => api.effects.advanceApplierAction([first, second], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 1
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'write_failure');
  assert.strictEqual(first.effects, firstEffects);
  assert.strictEqual(second.effects, secondEffects);
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRow, 'turns'), firstTurns,
    'an earlier successful row write must be undone after a later write failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(secondRow, 'turns'), secondTurns);
}

// The effects parent is part of the same transaction. A Proxy cannot
// acknowledge dropping the newly expired parent array while leaving the stale
// row reachable from the original array.
{
  const row = timedRow(1);
  const target = fighter('timed-applier-noop-parent-write', 'enemy', [row]);
  const originalEffects = target.effects;
  const originalTurns = Object.getOwnPropertyDescriptor(row, 'turns');
  const proxyTarget = new Proxy(target, {
    set(inner, key, value, receiver) {
      if (key === 'effects') return true;
      return Reflect.set(inner, key, value, receiver);
    }
  });

  assert.throws(() => api.effects.advanceApplierAction([proxyTarget], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === null
      && error.field === 'effects'
      && error.reason === 'write_failure');
  assert.strictEqual(target.effects, originalEffects,
    'the no-op parent write must not hide the still-active original array');
  assert.strictEqual(target.effects[0], row);
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), originalTurns,
    'the counter decrement is rolled back when its containing parent cannot commit');
}


// Resolver actors may legitimately have no own effects parent. The transaction
// normalizes descriptor API undefined to the planned absent state, creates the
// empty destination, and verifies that exact new own-data array.
{
  const actor = { id: 'timed-applier-absent-effects-parent' };
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'effects'), false);
  assert.deepEqual(api.effects.advanceApplierAction([actor], 'caster'), []);
  assert.deepEqual(actor.effects, []);
  const descriptor = Object.getOwnPropertyDescriptor(actor, 'effects');
  assert.equal(Object.prototype.hasOwnProperty.call(descriptor, 'value'), true);
  assert.deepEqual(descriptor.value, []);
  assert.equal(descriptor.writable, true);
  assert.equal(descriptor.enumerable, true);
  assert.equal(descriptor.configurable, true);
}


// The source effects array is part of the timer transaction read set, not only
// its parent pointer and the individual turns counters. A later unit's
// descriptor trap must not append a new row to an earlier already-scanned
// source array and have the stale filtered replacement silently discard it.
{
  const firstRow = timedRow(2);
  const first = fighter('timed-applier-source-array-first', 'ally', [firstRow]);
  const firstEffects = first.effects;
  const firstTurns = Object.getOwnPropertyDescriptor(firstRow, 'turns');
  const publishedRow = timedRow(4, 'other-caster');
  const second = fighter('timed-applier-source-array-second', 'enemy');
  let published = false;
  const proxySecond = new Proxy(second, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'effects' && !published) {
        published = true;
        Object.defineProperty(firstEffects, '1', {
          value: publishedRow,
          enumerable: true,
          writable: true,
          configurable: true
        });
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });

  assert.throws(() => api.effects.advanceApplierAction([first, proxySecond], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === null
      && error.field === 'effects.length'
      && error.reason === 'source_changed_after_preflight');
  assert.equal(published, true,
    'the later unit reflection trap must append a row after the earlier array was captured');
  assert.strictEqual(first.effects, firstEffects,
    'the stale filtered parent must not replace the earlier source array');
  assert.strictEqual(first.effects[0], firstRow);
  assert.strictEqual(first.effects[1], publishedRow,
    'the caller-published row must remain reachable after the transaction aborts');
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRow, 'turns'), firstTurns,
    'source-array drift must be detected before any earlier timer counter is decremented');
}

// A failed parent commit may itself invoke a caller Proxy trap after the
// source-array preflight has passed. Revalidate the source read set after
// rollback callbacks; preserve any caller-published array update while undoing
// all Engine-owned counter and parent writes.
{
  const firstRow = timedRow(2);
  const firstRows = [firstRow];
  const first = fighter('timed-applier-rollback-source-first', 'ally', firstRows);
  const secondRow = timedRow(2);
  const second = fighter('timed-applier-rollback-source-second', 'enemy', [secondRow]);
  const appended = timedRow(5);
  let published = false;
  const proxySecond = new Proxy(second, {
    set(target, key, value, receiver) {
      if (key === 'effects' && !published) {
        published = true;
        firstRows.push(appended);
        return false;
      }
      return Reflect.set(target, key, value, receiver);
    }
  });
  const firstParent = first.effects;
  const secondParent = second.effects;
  const firstTurns = Object.getOwnPropertyDescriptor(firstRow, 'turns');
  const secondTurns = Object.getOwnPropertyDescriptor(secondRow, 'turns');

  assert.throws(() => api.effects.advanceApplierAction([first, proxySecond], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === null
      && error.field === 'effects.length'
      && error.reason === 'source_changed_during_rollback');
  assert.equal(published, true,
    'the later parent write trap publishes the source update during commit');
  assert.strictEqual(first.effects, firstParent,
    'rollback restores the original earlier parent pointer');
  assert.equal(first.effects.length, 2);
  assert.strictEqual(first.effects[0], firstRow);
  assert.strictEqual(first.effects[1], appended,
    'rollback preserves the external source-array append');
  assert.strictEqual(second.effects, secondParent,
    'rollback restores the later parent pointer after its rejected write');
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRow, 'turns'), firstTurns,
    'rollback restores the first timer descriptor exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(secondRow, 'turns'), secondTurns,
    'rollback restores the later timer descriptor exactly');
}

// The source-array proxy can also publish a destination change. The second
// preflight sweep reads the source last; its one-shot slot trap must be followed
// by a write-destination check before the Engine applies any timer decrement.
{
  const row = timedRow(2);
  const backingRows = [row];
  let slotDescriptorReads = 0;
  let published = false;
  const sourceRows = new Proxy(backingRows, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === '0') {
        slotDescriptorReads += 1;
        // Read 1 is the initial roster snapshot; reads 2/3 are the two
        // preflight source-array sweeps. Mutate after the descriptor snapshot
        // on the final read of the second sweep.
        if (slotDescriptorReads === 3 && !published) {
          published = true;
          Object.defineProperty(row, 'turns', {
            ...Reflect.getOwnPropertyDescriptor(row, 'turns'),
            value: 99
          });
        }
      }
      return descriptor;
    }
  });
  const unit = fighter('timed-applier-source-trap-destination-write', 'ally', sourceRows);
  const originalParent = unit.effects;

  assert.throws(() => api.effects.advanceApplierAction([unit], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'source_changed_after_preflight');
  assert.equal(published, true,
    'the source-array descriptor trap must mutate the previously checked timer destination');
  assert.equal(slotDescriptorReads, 3,
    'the mutation occurs on the second source read-set sweep, after its own descriptor read');
  assert.strictEqual(unit.effects, originalParent,
    'the transaction must abort before publishing the replacement effects parent');
  assert.equal(row.turns, 99,
    'the caller-published counter must not be overwritten by the stale Engine decrement');
}

// A destination descriptor callback is itself a mutation surface. On the
// second preflight sweep it runs after the source-array scan and can append to
// an earlier source array. The third opposite-order confirmation must catch
// that append before any timer counter or parent is written.
{
  const firstRow = timedRow(2);
  const firstRows = [firstRow];
  const first = fighter('timed-applier-terminal-destination-source-first', 'ally', firstRows);
  const secondRow = timedRow(2);
  const second = fighter('timed-applier-terminal-destination-source-second', 'enemy', [secondRow]);
  const appended = timedRow(5, 'other-caster');
  let effectsDescriptorReads = 0;
  let publishedAtRead = null;
  let published = false;
  const proxySecond = new Proxy(second, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'effects') {
        effectsDescriptorReads += 1;
        // Read 1 is the initial roster snapshot; reads 2/3 are the destination
        // checks in the first and second preflight sweeps. Publish only after
        // the second sweep's source-array check has already completed.
        if (effectsDescriptorReads === 3 && !published) {
          published = true;
          publishedAtRead = effectsDescriptorReads;
          firstRows.push(appended);
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const firstParent = first.effects;
  const secondParent = second.effects;
  const firstTurns = Object.getOwnPropertyDescriptor(firstRow, 'turns');
  const secondTurns = Object.getOwnPropertyDescriptor(secondRow, 'turns');

  assert.throws(() => api.effects.advanceApplierAction([first, proxySecond], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === null
      && error.field === 'effects.length'
      && error.reason === 'source_changed_after_preflight');
  assert.equal(published, true,
    'the final destination descriptor callback must publish the source update');
  assert.equal(publishedAtRead, 3,
    'the one-shot mutation must occur on the second preflight destination sweep');
  assert.equal(effectsDescriptorReads, 4,
    'the third confirmation sweep must re-read the destination after the mutation');
  assert.strictEqual(first.effects, firstParent,
    'the stale filtered parent must not replace the original source array');
  assert.strictEqual(first.effects[1], appended,
    'the caller-published source row remains reachable after preflight abort');
  assert.strictEqual(second.effects, secondParent);
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRow, 'turns'), firstTurns,
    'no earlier timer counter may decrement before read-set confirmation');
  assert.deepEqual(Object.getOwnPropertyDescriptor(secondRow, 'turns'), secondTurns);
}

// The same terminal destination callback can run during post-commit validation.
// The confirmation sweep must detect it and roll back transaction-owned writes
// without losing the caller-published source-array row.
{
  const firstRow = timedRow(2);
  const firstRows = [firstRow];
  const first = fighter('timed-applier-terminal-commit-source-first', 'ally', firstRows);
  const secondRow = timedRow(2);
  const second = fighter('timed-applier-terminal-commit-source-second', 'enemy', [secondRow]);
  const appended = timedRow(5, 'other-caster');
  let effectsDescriptorReads = 0;
  let publishedAtRead = null;
  let published = false;
  const proxySecond = new Proxy(second, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'effects') {
        effectsDescriptorReads += 1;
        // One initial snapshot + four preflight destination sweeps + one
        // per-write parent postcondition + two post-commit destination sweeps.
        // Mutate on the final destination read of post-commit sweep 2, after
        // its source scan has completed.
        if (effectsDescriptorReads === 8 && !published) {
          published = true;
          publishedAtRead = effectsDescriptorReads;
          firstRows.push(appended);
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const firstParent = first.effects;
  const secondParent = second.effects;
  const firstTurns = Object.getOwnPropertyDescriptor(firstRow, 'turns');
  const secondTurns = Object.getOwnPropertyDescriptor(secondRow, 'turns');

  assert.throws(() => api.effects.advanceApplierAction([first, proxySecond], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === null
      && error.field === 'effects.length'
      && error.reason === 'source_changed_during_commit');
  assert.equal(published, true,
    'the final post-commit destination callback must publish the source update');
  assert.equal(publishedAtRead, 7,
    'the one-shot mutation must occur on the second post-commit destination sweep');
  assert.equal(effectsDescriptorReads, 9,
    'the third write→source confirmation sweep re-reads the destination after the mutation');
  assert.strictEqual(first.effects, firstParent,
    'rollback restores the original source parent pointer');
  assert.strictEqual(first.effects[1], appended,
    'rollback preserves the external append to the original source array');
  assert.strictEqual(second.effects, secondParent,
    'rollback restores the later parent pointer');
  assert.deepEqual(Object.getOwnPropertyDescriptor(firstRow, 'turns'), firstTurns,
    'post-commit read-set failure restores the earlier timer descriptor exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(secondRow, 'turns'), secondTurns,
    'post-commit read-set failure restores the later timer descriptor exactly');
}

// A source-array Proxy can publish a timer-row mutation from the final
// source scan of the third preflight pass. The fourth, source-first pass must
// follow that callback with a destination check before any Engine write.
{
  const row = timedRow(2);
  const backingRows = [row];
  let slotReads = 0;
  let published = false;
  let publishedAtRead = null;
  const sourceRows = new Proxy(backingRows, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === '0') {
        slotReads += 1;
        if (slotReads === 4 && !published) {
          published = true;
          publishedAtRead = slotReads;
          Object.defineProperty(row, 'turns', {
            ...Object.getOwnPropertyDescriptor(row, 'turns'),
            value: 99
          });
        }
      }
      return descriptor;
    }
  });
  const target = fighter('timed-applier-terminal-source-destination-preflight', 'ally', sourceRows);
  const originalParent = target.effects;

  assert.throws(() => api.effects.advanceApplierAction([target], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'source_changed_after_preflight');
  assert.equal(published, true);
  assert.equal(publishedAtRead, 4);
  assert.ok(slotReads >= 5,
    'the fourth sweep must finish source reflection before checking the timer destination');
  assert.strictEqual(target.effects, originalParent);
  assert.equal(row.turns, 99,
    'a caller-published turn value must not be overwritten by stale preflight data');
}

// The same source→destination callback can occur after tentative Engine writes.
// Mutating the timer back to its transaction-start value forces a failed
// post-commit descriptor check; rollback must restore the exact original state.
{
  const row = timedRow(2);
  const backingRows = [row];
  let slotReads = 0;
  let published = false;
  let publishedAtRead = null;
  const sourceRows = new Proxy(backingRows, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === '0') {
        slotReads += 1;
        if (slotReads === 8 && !published) {
          published = true;
          publishedAtRead = slotReads;
          Object.defineProperty(row, 'turns', {
            ...Object.getOwnPropertyDescriptor(row, 'turns'),
            value: 2
          });
        }
      }
      return descriptor;
    }
  });
  const target = fighter('timed-applier-terminal-source-destination-postcommit', 'ally', sourceRows);
  const originalParent = target.effects;
  const originalTurns = Object.getOwnPropertyDescriptor(row, 'turns');

  assert.throws(() => api.effects.advanceApplierAction([target], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'write_failure');
  assert.equal(published, true);
  assert.equal(publishedAtRead, 8);
  assert.ok(slotReads >= 9,
    'the fourth post-commit sweep must check destinations after the source callback');
  assert.strictEqual(target.effects, originalParent,
    'rollback restores the exact original effects parent');
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), originalTurns,
    'rollback restores the exact transaction-start timer descriptor');
}

console.log('Timed modifier consumption contract passed: stored clocks are own-data safe integers and reject atomically before expiry/exchange mutation.');
