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

// Applier-owned timer identity is a primitive actor key, never an arbitrary
// coercible object. Invalid grants reject before the destination is touched.
{
  const invalidIds = ['', '   ', '\t\n', '\u00a0', false, {}, NaN, Infinity, 1n, Symbol('caster')];
  let coercionCalls = 0;
  const coercibleId = {
    toString() { coercionCalls += 1; return 'caster'; },
    valueOf() { coercionCalls += 1; return 'caster'; }
  };
  for (const applierId of [...invalidIds, coercibleId]) {
    const target = fighter('timed-invalid-grant-' + String(invalidIds.indexOf(applierId)), 'enemy');
    const originalEffects = target.effects;
    const before = structuredClone(target.effects);
    assert.throws(() => api.effects.applyTimedModifier(
      target, 'attack_core', 0.8, 2, 'invalid-applier', applierId
    ), error => error?.code === 'STRATEGY_TIMED_MODIFIER_APPLIER_ID_INVALID'
      && error.field === 'applierId' && error.reason === 'invalid_identity');
    assert.strictEqual(target.effects, originalEffects);
    assert.deepEqual(target.effects, before,
      'invalid applier identity must not publish a timed modifier row');
  }
  assert.equal(coercionCalls, 0,
    'validating a timed modifier identity must not invoke object coercion');
}

// A numeric actor key remains compatible with the historical String-key
// comparison, but malformed action identities are rejected without coercion.
{
  const target = fighter('timed-numeric-applier-key', 'enemy');
  api.effects.applyTimedModifier(target, 'attack_core', 0.8, 2, 'numeric-applier', 7.5);
  assert.equal(target.effects[0].applierId, 7.5);
  assert.deepEqual(api.effects.advanceApplierAction([target], 7.5), []);
  assert.equal(target.effects[0].turns, 1);

  const largeFiniteId = Number.MAX_SAFE_INTEGER + 2;
  const largeTarget = fighter('timed-large-finite-applier-key', 'enemy', [timedRow(2, largeFiniteId)]);
  assert.deepEqual(api.effects.advanceApplierAction([largeTarget], largeFiniteId), []);
  assert.equal(largeTarget.effects[0].turns, 1);

  let coercionCalls = 0;
  const invalidActorIds = ['', '   ', '\t\n', '\u00a0', false, {}, NaN, Infinity, 1n, Symbol('caster')];
  const coercibleActorId = {
    toString() { coercionCalls += 1; return 'caster'; },
    valueOf() { coercionCalls += 1; return 'caster'; }
  };
  for (const actorId of [...invalidActorIds, coercibleActorId]) {
    const unchanged = fighter('timed-invalid-action-applier', 'enemy', [timedRow(2)]);
    const before = structuredClone(unchanged);
    assert.throws(() => api.effects.advanceApplierAction([unchanged], actorId),
      error => error?.code === 'STRATEGY_TIMED_MODIFIER_APPLIER_ID_INVALID'
        && error.field === 'applierId' && error.reason === 'invalid_identity');
    assert.deepEqual(unchanged, before,
      'an invalid action identity must not consume a timer or publish a replacement array');
  }
  assert.equal(coercionCalls, 0,
    'advancing an applier-owned timer must not coerce a caller-supplied actor object');
}

// Malformed imported owner identities are rejected by both owner-end and
// applier-action consumers; they cannot become immortal non-null owner rows.
for (const invalidOwnerId of ['', '   ', '\t\n', '\u00a0', false, {}, NaN, Infinity, 1n]) {
  const ownerEndTarget = fighter('timed-invalid-owner-end', 'ally', [timedRow(2, invalidOwnerId)]);
  ownerEndTarget.burnTurns = 2;
  ownerEndTarget.burnDamagePenaltyActive = true;
  ownerEndTarget.burnActionPending = true;
  ownerEndTarget.dotOwnerStartTicksApplied = true;
  const ownerEndBefore = structuredClone(ownerEndTarget);
  assert.throws(() => api.effects.advanceOwnerTurn(ownerEndTarget), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.field === 'applierId' && error.reason === 'invalid_identity');
  assert.deepEqual(ownerEndTarget, ownerEndBefore,
    'invalid imported owner identity must reject before recipient-owned timers or other owner clocks mutate');

  const actionTarget = fighter('timed-invalid-applier-row', 'enemy', [timedRow(2, invalidOwnerId)]);
  const actionBefore = structuredClone(actionTarget);
  assert.throws(() => api.effects.advanceApplierAction([actionTarget], 'caster'), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0 && error.effectIndex === 0
      && error.field === 'applierId' && error.reason === 'invalid_identity');
  assert.deepEqual(actionTarget, actionBefore,
    'invalid imported applier identity must reject before the timer or parent array changes');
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
// that counter's local postcondition passed. The bounded read-set checks
// must detect this observed conflict and restore the original counters and
// parent-array identities.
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

// Bounded preflight drift probe: a source-array descriptor callback changes
// a timer destination after that row was captured. A subsequent write-set
// checkpoint observes the changed descriptor before any Engine write. This
// exercises one single-shot callback ordering, not arbitrary Proxy isolation.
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
        // The bounded checkpoint counter arms this one-shot mutation after
        // the source slot has been captured during preflight.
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
  assert.strictEqual(unit.effects, originalParent,
    'the transaction must abort before publishing the replacement effects parent');
  assert.equal(row.turns, 99,
    'the caller-published counter must not be overwritten by the stale Engine decrement');
}

// Recipient-owned clocks use the same descriptor-verified row/parent
// transaction as applier-owned clocks. A no-op Proxy write must reject before
// the owner-end prelude can consume its other status state.
{
  const row = timedRow(2, null);
  const proxyRow = new Proxy(row, {
    set(inner, key, value, receiver) {
      if (key === 'turns') return true;
      return Reflect.set(inner, key, value, receiver);
    }
  });
  const target = fighter('timed-recipient-noop-row-write', 'ally', [proxyRow]);
  const originalEffects = target.effects;
  const originalTurns = Object.getOwnPropertyDescriptor(row, 'turns');
  target.poisonTurns = 2;
  target.poisoned = true;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.burnActionPending = true;
  target.dotOwnerStartTicksApplied = true;
  const before = {
    poisonTurns: Object.getOwnPropertyDescriptor(target, 'poisonTurns'),
    poisoned: Object.getOwnPropertyDescriptor(target, 'poisoned'),
    burnTurns: Object.getOwnPropertyDescriptor(target, 'burnTurns'),
    burnDamagePenaltyActive: Object.getOwnPropertyDescriptor(target, 'burnDamagePenaltyActive'),
    burnActionPending: Object.getOwnPropertyDescriptor(target, 'burnActionPending'),
    dotOwnerStartTicksApplied: Object.getOwnPropertyDescriptor(target, 'dotOwnerStartTicksApplied')
  };

  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'write_failure');
  assert.strictEqual(target.effects, originalEffects);
  assert.strictEqual(target.effects[0], proxyRow);
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), originalTurns);
  for (const [field, descriptor] of Object.entries(before)) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(target, field), descriptor,
      'a rejected recipient timer must not consume owner-end field ' + field);
  }
}

// A later Party AP write can fail after the recipient timer commit. The
// committed timer rows/parent must roll back together with the existing
// DoT/Burn/phase and Party AP transaction state.
{
  const row = timedRow(2, null);
  const target = fighter('timed-recipient-party-ap-rollback', 'ally', [row]);
  const originalEffects = target.effects;
  const originalTurns = Object.getOwnPropertyDescriptor(row, 'turns');
  Object.assign(target, {
    poisonTurns: 2,
    poisoned: true,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    bleedStacks: 2,
    bleedTurns: 2,
    dotOwnerStartTicksApplied: true,
    tauntTurnsRemaining: 2,
    tauntSkipNextOwnerEnd: false,
    tauntSource: 'Taunt',
    miracleThreadHealCut: 2,
    oathShieldCooldown: 2,
    partyArmorPenTurns: 2,
    partyArmorPenBuff: 0.10,
    partyArmorPenApplierId: 'timed-recipient-party-applier',
    partyArmorPenSkipNextOwnerEnd: false,
    armorPenBuff: 0.10
  });
  const beforeFields = [
    'poisonTurns', 'poisoned', 'burnTurns', 'burnDamagePenaltyActive',
    'burnActionPending', 'bleedStacks', 'bleedTurns',
    'dotOwnerStartTicksApplied', 'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd',
    'tauntSource', 'miracleThreadHealCut', 'oathShieldCooldown',
    'partyArmorPenTurns', 'partyArmorPenBuff', 'partyArmorPenApplierId',
    'partyArmorPenSkipNextOwnerEnd', 'armorPenBuff'
  ];
  const beforeDescriptors = Object.fromEntries(beforeFields.map(field =>
    [field, Object.getOwnPropertyDescriptor(target, field)]));
  const proxyTarget = new Proxy(target, {
    defineProperty(inner, key, descriptor) {
      if (key === 'partyArmorPenTurns') return false;
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxyTarget), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && error.field === 'partyArmorPenTurns');
  assert.strictEqual(target.effects, originalEffects,
    'the timed-effect parent returns to its original identity after Party AP rejects');
  assert.strictEqual(target.effects[0], row);
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), originalTurns,
    'the recipient-owned timer returns to its exact pre-owner-end descriptor');
  for (const [field, descriptor] of Object.entries(beforeDescriptors)) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(target, field), descriptor,
      'a later owner-end failure restores ' + field);
  }
}

// The source array is part of the owner-end timer read set. A phase-marker
// callback that appends a new effect after the timer snapshot must not have
// that caller-published row erased by the stale filtered replacement.
{
  const originalRow = timedRow(2, null);
  const sourceRows = [originalRow];
  const target = fighter('timed-recipient-source-array-drift', 'ally', sourceRows);
  target.dotOwnerStartTicksApplied = true;
  const publishedRow = timedRow(4, 'other-caster');
  let published = false;
  const proxyTarget = new Proxy(target, {
    defineProperty(inner, key, descriptor) {
      if (key === 'dotOwnerStartTicksApplied'
          && descriptor.value === false && !published) {
        published = true;
        Object.defineProperty(sourceRows, '1', {
          value: publishedRow,
          enumerable: true,
          writable: true,
          configurable: true
        });
      }
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxyTarget), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === null
      && error.field === 'effects.length'
      && error.reason === 'source_changed_after_preflight');
  assert.equal(published, true,
    'the owner-start phase callback must publish the new source row after snapshot');
  assert.strictEqual(target.effects, sourceRows,
    'the original effects parent remains authoritative after drift is rejected');
  assert.strictEqual(target.effects[0], originalRow);
  assert.strictEqual(target.effects[1], publishedRow,
    'the caller-published row remains reachable after the timer transaction aborts');
  assert.equal(originalRow.turns, 2,
    'source-array drift is rejected before any recipient timer decrement');
  assert.equal(publishedRow.turns, 4);
}

// Timed modifier filtering also pins the consumed row fields. A late
// callback cannot reclassify a recipient-owned clock as applier-owned after
// the owner-turn snapshot and still let the stale decrement commit.
{
  const row = timedRow(2, null);
  const target = fighter('timed-recipient-applier-id-drift', 'ally', [row]);
  const originalEffects = target.effects;
  target.dotOwnerStartTicksApplied = true;
  let published = false;
  const proxyTarget = new Proxy(target, {
    defineProperty(inner, key, descriptor) {
      if (key === 'dotOwnerStartTicksApplied'
          && descriptor.value === false && !published) {
        published = true;
        Object.defineProperty(row, 'applierId', {
          ...Object.getOwnPropertyDescriptor(row, 'applierId'),
          value: 'other-caster'
        });
      }
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxyTarget), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === 0
      && error.field === 'applierId'
      && error.reason === 'source_changed_after_preflight');
  assert.equal(published, true);
  assert.strictEqual(target.effects, originalEffects);
  assert.equal(row.turns, 2,
    'the original recipient clock is not decremented after its owner changes');
  assert.equal(row.applierId, 'other-caster',
    'the caller-published ownership change remains visible after rejection');
  assert.equal(target.dotOwnerStartTicksApplied, true);
}

// A zero-turn row is filtered from the next effects parent. Its duration
// descriptor therefore remains a source read (not a write target): if a later
// owner-turn callback reactivates it, reject before publishing the stale
// filtered array so the caller's live row remains reachable.
{
  const row = timedRow(0, null);
  const target = fighter('timed-recipient-zero-row-reactivation', 'ally', [row]);
  const originalEffects = target.effects;
  target.dotOwnerStartTicksApplied = true;
  let reactivated = false;
  const proxyTarget = new Proxy(target, {
    defineProperty(inner, key, descriptor) {
      if (key === 'dotOwnerStartTicksApplied'
          && descriptor.value === false && !reactivated) {
        reactivated = true;
        Object.defineProperty(row, 'turns', {
          ...Object.getOwnPropertyDescriptor(row, 'turns'),
          value: 1
        });
      }
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxyTarget), error =>
    error?.code === 'STRATEGY_TIMED_MODIFIER_STATE_INVALID'
      && error.unitIndex === 0
      && error.effectIndex === 0
      && error.field === 'turns'
      && error.reason === 'source_changed_after_preflight');
  assert.equal(reactivated, true);
  assert.strictEqual(target.effects, originalEffects);
  assert.strictEqual(target.effects[0], row);
  assert.equal(row.turns, 1,
    'the caller-published active clock remains reachable after the transaction aborts');
  assert.equal(target.dotOwnerStartTicksApplied, true);
}

// A descriptor-valid Mana Shield layer Proxy that acknowledges but drops
// the nested owner-turn clock write must abort the complete owner-end prelude.
// The root Mana counter is staged first, exercising partial shield rollback.
{
  const row = timedRow(2, null);
  const target = fighter('timed-recipient-mana-shield-rollback', 'ally', [row]);
  target.manaShieldLayer = {
    remaining: 0,
    grantedTotal: 100,
    turnsRemaining: 2
  };
  target.manaShieldTurns = 2;
  const rawLayer = target.manaShieldLayer;
  const proxyLayer = new Proxy(rawLayer, {
    set(inner, key, value, receiver) {
      if (key === 'turnsRemaining') return true;
      return Reflect.set(inner, key, value, receiver);
    }
  });
  target.manaShieldLayer = proxyLayer;
  Object.assign(target, {
    poisonTurns: 2,
    poisoned: true,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: true,
    bleedStacks: 2,
    bleedTurns: 2,
    dotOwnerStartTicksApplied: true,
    miracleThreadHealCut: 2,
    oathShieldCooldown: 2,
    partyArmorPenTurns: 2,
    partyArmorPenBuff: 0.10,
    partyArmorPenApplierId: 'timed-recipient-mana-shield-applier',
    partyArmorPenSkipNextOwnerEnd: false,
    armorPenBuff: 0.10
  });

  const originalEffects = target.effects;
  const originalTurns = Object.getOwnPropertyDescriptor(row, 'turns');
  const fields = [
    'shield', 'manaShieldTurns', 'manaShieldLayer',
    'poisonTurns', 'poisoned', 'burnTurns', 'burnDamagePenaltyActive',
    'burnActionPending', 'bleedStacks', 'bleedTurns', 'dotOwnerStartTicksApplied',
    'miracleThreadHealCut', 'oathShieldCooldown',
    'partyArmorPenTurns', 'partyArmorPenBuff', 'partyArmorPenApplierId',
    'partyArmorPenSkipNextOwnerEnd', 'armorPenBuff'
  ];
  const before = Object.fromEntries(fields.map(field =>
    [field, Object.getOwnPropertyDescriptor(target, field)]));
  const layerTurns = Object.getOwnPropertyDescriptor(rawLayer, 'turnsRemaining');

  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_OWNER_TURN_SHIELD_STATE_INVALID'
      && error.field === 'manaShieldLayer.turnsRemaining'
      && error.reason === 'write_failure');
  assert.strictEqual(target.effects, originalEffects,
    'recipient timed-effect parent remains unchanged after a shield transition rejects');
  assert.strictEqual(target.effects[0], row);
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), originalTurns,
    'recipient timed-effect counter remains at its original descriptor');
  assert.strictEqual(target.manaShieldLayer, proxyLayer,
    'the original Mana Shield layer identity remains published');
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer, 'turnsRemaining'), layerTurns,
    'the nested Mana Shield layer clock remains unchanged');
  for (const [field, descriptor] of Object.entries(before)) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(target, field), descriptor,
      'owner-turn rejection restores exact descriptor for ' + field);
  }
}

// The shield ledger intentionally normalizes explicit null aggregate and
// Revive fields to zero. Owner-turn transactional verification must pin those
// exact null descriptors without rejecting the normalized value.
{
  const row = timedRow(2, null);
  const target = fighter('timed-recipient-null-shield-fields', 'ally', [row]);
  for (const field of ['shield', 'reviveShieldTurns', 'reviveShieldAmount']) {
    Object.defineProperty(target, field, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: null
    });
  }
  const before = Object.fromEntries(
    ['shield', 'reviveShieldTurns', 'reviveShieldAmount'].map(field =>
      [field, Object.getOwnPropertyDescriptor(target, field)])
  );

  const result = api.effects.advanceOwnerTurn(target);
  assert.equal(row.turns, 1,
    'the recipient-owned timer still advances with explicit null shield observations');
  assert.equal(result.effects, 1);
  for (const [field, descriptor] of Object.entries(before)) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(target, field), descriptor,
      'null shield observation remains exact after owner-turn expiry: ' + field);
  }
}

// The original descriptor-only shield-ledger snapshot remains authoritative
// after Mana/Oath validators access nested Proxy layers. A getter trap that
// changes remaining to another otherwise-valid amount must abort owner-end
// before recipient timer, DoT, shield, or Party AP state is committed.
for (const kind of ['mana', 'oath']) {
  const row = timedRow(2, null);
  const target = fighter('timed-recipient-' + kind + '-layer-get-drift', 'ally', [row]);
  target.shield = 100;
  const rawLayer = kind === 'mana'
    ? { remaining: 50, grantedTotal: 100, turnsRemaining: 2 }
    : { remaining: 50, capacity: 100, turnsRemaining: 2 };
  let changed = false;
  const proxyLayer = new Proxy(rawLayer, {
    get(inner, key, receiver) {
      if (key === 'remaining' && !changed) {
        changed = true;
        const descriptor = Object.getOwnPropertyDescriptor(inner, 'remaining');
        Object.defineProperty(inner, 'remaining', { ...descriptor, value: 60 });
        return 60;
      }
      return Reflect.get(inner, key, receiver);
    }
  });
  if (kind === 'mana') {
    target.manaShieldLayer = proxyLayer;
    target.manaShieldTurns = 2;
  } else {
    target.oathShieldLayer = proxyLayer;
  }
  target.poisonTurns = 2;
  target.poisoned = true;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.burnActionPending = true;
  target.dotOwnerStartTicksApplied = true;
  target.miracleThreadHealCut = 2;
  target.oathShieldCooldown = 2;
  target.partyArmorPenTurns = 2;
  target.partyArmorPenBuff = 0.10;
  target.partyArmorPenApplierId = 'layer-get-drift-caster';
  target.partyArmorPenSkipNextOwnerEnd = false;
  target.armorPenBuff = 0.10;

  const originalEffects = target.effects;
  const originalTimer = Object.getOwnPropertyDescriptor(row, 'turns');
  const layerField = kind === 'mana' ? 'manaShieldLayer' : 'oathShieldLayer';
  const originalLayerDescriptor = Object.getOwnPropertyDescriptor(target, layerField);
  const beforeFields = [
    'shield', 'manaShieldTurns', 'manaShieldLayer', 'oathShieldLayer',
    'poisonTurns', 'poisoned', 'burnTurns', 'burnDamagePenaltyActive',
    'burnActionPending', 'dotOwnerStartTicksApplied', 'miracleThreadHealCut',
    'oathShieldCooldown', 'partyArmorPenTurns', 'partyArmorPenBuff',
    'partyArmorPenApplierId', 'partyArmorPenSkipNextOwnerEnd', 'armorPenBuff'
  ];
  const beforeDescriptors = Object.fromEntries(beforeFields.map(field =>
    [field, Object.getOwnPropertyDescriptor(target, field)]));

  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_OWNER_TURN_SHIELD_STATE_INVALID'
      && error.field === layerField
      && error.reason === 'source_changed_after_preflight');
  assert.equal(changed, true,
    kind + ' nested get trap must run during the existing validator');
  assert.strictEqual(target.effects, originalEffects);
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), originalTimer);
  assert.strictEqual(Object.getOwnPropertyDescriptor(target, layerField).value, proxyLayer);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, layerField), originalLayerDescriptor);
  assert.equal(rawLayer.remaining, 60,
    'the caller-published nested layer update remains visible after rejection');
  for (const [field, descriptor] of Object.entries(beforeDescriptors)) {
    if (field === layerField) continue;
    assert.deepEqual(Object.getOwnPropertyDescriptor(target, field), descriptor,
      'snapshot drift aborts before owner-turn field changes: ' + field);
  }
}

// The final callback-capable prelude write is the DoT phase marker.
// Its Proxy trap must not be allowed to republish a valid-but-unplanned Poison
// clock that becomes the new expected owner-turn status baseline.
{
  const target = fighter('owner-turn-phase-marker-mutates-poison', 'ally', []);
  target.poisonTurns = 2;
  target.poisoned = true;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.burnActionPending = true;
  target.bleedStacks = 2;
  target.bleedTurns = 2;
  target.dotOwnerStartTicksApplied = true;
  target.miracleThreadHealCut = 1;
  target.oathShieldCooldown = 1;
  target.partyArmorPenTurns = 0;
  target.partyArmorPenBuff = 0;
  target.partyArmorPenApplierId = null;
  target.partyArmorPenSkipNextOwnerEnd = false;
  target.armorPenBuff = 0;

  const originalPoison = Object.getOwnPropertyDescriptor(target, 'poisonTurns');
  const originalPoisoned = Object.getOwnPropertyDescriptor(target, 'poisoned');
  const originalPhase = Object.getOwnPropertyDescriptor(target, 'dotOwnerStartTicksApplied');
  let crossFieldMutation = false;
  const proxy = new Proxy(target, {
    defineProperty(inner, field, descriptor) {
      if (field === 'dotOwnerStartTicksApplied'
          && descriptor.value === false && !crossFieldMutation) {
        crossFieldMutation = true;
        const poisonDescriptor = Object.getOwnPropertyDescriptor(inner, 'poisonTurns');
        Object.defineProperty(inner, 'poisonTurns', {
          ...poisonDescriptor, value: 9
        });
      }
      return Reflect.defineProperty(inner, field, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_OWNER_TURN_ROLLBACK_FAILED'
      && error.field === 'poisonTurns'
      && error.reason === 'rollback_failure');
  assert.equal(crossFieldMutation, true,
    'the phase-marker Proxy callback must run after the planned Poison decrement');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisonTurns'), {
    ...originalPoison, value: 9
  }, 'rollback preserves and reports the caller-published Poison value instead of overwriting it');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisoned'), originalPoisoned,
    'the failed owner-turn retains the paired legacy Poison flag');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'dotOwnerStartTicksApplied'), originalPhase,
    'the failed owner-turn restores the original DoT phase marker');
  assert.equal(target.burnTurns, 2);
  assert.equal(target.bleedTurns, 2);
  assert.equal(target.bleedStacks, 2);
  assert.equal(target.miracleThreadHealCut, 1);
  assert.equal(target.oathShieldCooldown, 1);
}

// A nested Mana layer rollback callback can run after the DoT/owner-status
// descriptors have already been restored. Revalidate those statuses after the
// timed-effect rollback too, so a shield Proxy cannot silently republish Poison
// state outside the failed owner-turn transaction.
{
  const row = timedRow(2, null);
  const target = fighter('timed-recipient-shield-rollback-cross-status', 'ally', [row]);
  const rawLayer = { remaining: 0, grantedTotal: 100, turnsRemaining: 2 };
  let poisonedFromShieldRollback = false;
  const proxyLayer = new Proxy(rawLayer, {
    set(inner, key, value) {
      return Reflect.set(inner, key, value, inner);
    },
    defineProperty(inner, key, descriptor) {
      const accepted = Reflect.defineProperty(inner, key, descriptor);
      if (key === 'turnsRemaining' && descriptor.value === 2
          && inner.turnsRemaining === 2 && !poisonedFromShieldRollback) {
        poisonedFromShieldRollback = true;
        target.poisonTurns = 9;
      }
      return accepted;
    }
  });
  target.manaShieldLayer = proxyLayer;
  target.manaShieldTurns = 2;
  target.poisonTurns = 2;
  target.poisoned = true;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.burnActionPending = true;
  target.bleedStacks = 2;
  target.bleedTurns = 2;
  target.dotOwnerStartTicksApplied = true;
  target.miracleThreadHealCut = 2;
  target.oathShieldCooldown = 2;
  target.partyArmorPenTurns = 2;
  target.partyArmorPenBuff = 0.10;
  target.partyArmorPenApplierId = 'shield-rollback-caster';
  target.partyArmorPenSkipNextOwnerEnd = false;
  target.armorPenBuff = 0.10;

  const originalEffects = target.effects;
  const originalTimer = Object.getOwnPropertyDescriptor(row, 'turns');
  const originalPoison = Object.getOwnPropertyDescriptor(target, 'poisonTurns');
  const originalManaTurns = Object.getOwnPropertyDescriptor(target, 'manaShieldTurns');
  const originalLayerTurns = Object.getOwnPropertyDescriptor(rawLayer, 'turnsRemaining');
  const proxyTarget = new Proxy(target, {
    defineProperty(inner, key, descriptor) {
      // Party AP commits use the descriptor destination path, not [[Set]].
      // Reject its planned decrement so the test enters the outer rollback.
      if (key === 'partyArmorPenTurns' && descriptor.value === 1) return false;
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxyTarget), error =>
    error?.code === 'STRATEGY_OWNER_TURN_ROLLBACK_FAILED'
      && error.field === 'poisonTurns'
      && error.reason === 'rollback_failure');
  assert.equal(poisonedFromShieldRollback, true,
    'the nested Mana layer rollback callback must mutate Poison after status rollback');
  assert.strictEqual(target.effects, originalEffects,
    'recipient timer parent is restored before cross-state rollback validation');
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), originalTimer,
    'recipient timer row is restored even when a later status rollback check fails');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'manaShieldTurns'), originalManaTurns);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer, 'turnsRemaining'), originalLayerTurns);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisonTurns'), {
    ...originalPoison, value: 9
  }, 'the callback-published Poison state is reported, not silently overwritten');
}

// The timed-effect commit can also reject before it returns its retained
// rollback handle. A subsequent shield rollback callback must still be checked
// against the original status snapshot, after the timer transaction restored
// its own failed row/parent writes.
{
  const rawRow = timedRow(2, null);
  const proxyRow = new Proxy(rawRow, {
    set(inner, key, value, receiver) {
      if (key === 'turns') return true;
      return Reflect.set(inner, key, value, receiver);
    }
  });
  const target = fighter('timed-recipient-inner-commit-cross-status', 'ally', [proxyRow]);
  const rawLayer = { remaining: 0, grantedTotal: 100, turnsRemaining: 2 };
  let poisonedFromShieldRollback = false;
  const proxyLayer = new Proxy(rawLayer, {
    set(inner, key, value) {
      return Reflect.set(inner, key, value, inner);
    },
    defineProperty(inner, key, descriptor) {
      const accepted = Reflect.defineProperty(inner, key, descriptor);
      if (key === 'turnsRemaining' && descriptor.value === 2
          && inner.turnsRemaining === 2 && !poisonedFromShieldRollback) {
        poisonedFromShieldRollback = true;
        target.poisonTurns = 9;
      }
      return accepted;
    }
  });
  target.manaShieldLayer = proxyLayer;
  target.manaShieldTurns = 2;
  target.poisonTurns = 2;
  target.poisoned = true;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.burnActionPending = true;
  target.bleedStacks = 2;
  target.bleedTurns = 2;
  target.dotOwnerStartTicksApplied = true;
  target.miracleThreadHealCut = 2;
  target.oathShieldCooldown = 2;

  const originalEffects = target.effects;
  const originalTimer = Object.getOwnPropertyDescriptor(rawRow, 'turns');
  const originalPoison = Object.getOwnPropertyDescriptor(target, 'poisonTurns');
  const originalManaTurns = Object.getOwnPropertyDescriptor(target, 'manaShieldTurns');
  const originalLayerTurns = Object.getOwnPropertyDescriptor(rawLayer, 'turnsRemaining');

  assert.throws(() => api.effects.advanceOwnerTurn(target), error =>
    error?.code === 'STRATEGY_OWNER_TURN_ROLLBACK_FAILED'
      && error.field === 'poisonTurns'
      && error.reason === 'rollback_failure');
  assert.equal(poisonedFromShieldRollback, true,
    'the shield rollback callback must run after the failed timer commit rolled back its own writes');
  assert.strictEqual(target.effects, originalEffects,
    'the failed inner timer commit preserves the original effects parent');
  assert.strictEqual(target.effects[0], proxyRow);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawRow, 'turns'), originalTimer,
    'the failed inner timer commit restores the original row descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'manaShieldTurns'), originalManaTurns);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer, 'turnsRemaining'), originalLayerTurns);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisonTurns'), {
    ...originalPoison, value: 9
  }, 'the final owner-state guard reports rather than overwrites the callback-published Poison descriptor');
}

// The Party AP cross-status validator is itself callback-capable. When it
// observes Poison after Party AP turns were decremented, its Proxy descriptor
// trap must not be able to republish the already-checked Party AP counter and
// let owner-end return success. Run that callback before the complete Party AP
// read-set sweep so the republished counter is detected inside the transaction.
{
  const row = timedRow(2, null);
  const target = fighter('timed-recipient-party-ap-cross-status-callback', 'ally', [row]);
  target.poisonTurns = 2;
  target.poisoned = true;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.burnActionPending = true;
  target.bleedStacks = 2;
  target.bleedTurns = 2;
  target.dotOwnerStartTicksApplied = true;
  target.miracleThreadHealCut = 2;
  target.oathShieldCooldown = 2;
  target.partyArmorPenTurns = 2;
  target.partyArmorPenBuff = 0.10;
  target.partyArmorPenApplierId = 'party-ap-cross-status-caster';
  target.partyArmorPenSkipNextOwnerEnd = false;
  target.armorPenBuff = 0.10;

  const originalEffects = target.effects;
  const originalTimer = Object.getOwnPropertyDescriptor(row, 'turns');
  const beforeFields = [
    'poisonTurns', 'poisoned', 'burnTurns', 'burnDamagePenaltyActive',
    'burnActionPending', 'bleedStacks', 'bleedTurns', 'dotOwnerStartTicksApplied',
    'miracleThreadHealCut', 'oathShieldCooldown', 'partyArmorPenTurns',
    'partyArmorPenBuff', 'partyArmorPenApplierId', 'partyArmorPenSkipNextOwnerEnd',
    'armorPenBuff'
  ];
  const before = Object.fromEntries(beforeFields.map(field =>
    [field, Object.getOwnPropertyDescriptor(target, field)]));
  let partyApWriteStarted = false;
  let republished = false;
  const proxy = new Proxy(target, {
    defineProperty(inner, key, descriptor) {
      const accepted = Reflect.defineProperty(inner, key, descriptor);
      if (key === 'partyArmorPenTurns' && descriptor.value === 1) {
        partyApWriteStarted = true;
      }
      return accepted;
    },
    getOwnPropertyDescriptor(inner, key) {
      if (partyApWriteStarted && key === 'poisonTurns' && !republished) {
        republished = true;
        const descriptor = Reflect.getOwnPropertyDescriptor(inner, 'partyArmorPenTurns');
        Reflect.defineProperty(inner, 'partyArmorPenTurns', {
          ...descriptor, value: 9
        });
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });

  assert.throws(() => api.effects.advanceOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_PARTY_AP_WRITE_FAILED'
      && error.field === 'partyArmorPenTurns');
  assert.equal(republished, true,
    'the Poison descriptor callback must run after the Party AP counter write');
  assert.strictEqual(target.effects, originalEffects,
    'callback-published Party AP drift cannot let recipient timer expiry commit');
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'turns'), originalTimer,
    'the recipient-owned timer is rolled back when Party AP verification detects drift');
  for (const [field, descriptor] of Object.entries(before)) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(target, field), descriptor,
      'failed cross-status validation restores the original owner-turn descriptor ' + field);
  }
}

// Count the callback-capable Poison descriptor reads made by the Party AP
// transaction itself. A ninth read would only be possible from the old extra
// post-commit status sweep. Arm a one-shot Party AP republish on that read:
// the current implementation must return from the verified transaction
// without ever invoking the callback outside its rollback boundary.
{
  const row = timedRow(2, null);
  const target = fighter('timed-recipient-no-post-party-ap-descriptor-callback', 'ally', [row]);
  target.poisonTurns = 2;
  target.poisoned = true;
  target.burnTurns = 2;
  target.burnDamagePenaltyActive = true;
  target.burnActionPending = true;
  target.bleedStacks = 2;
  target.bleedTurns = 2;
  target.dotOwnerStartTicksApplied = true;
  target.miracleThreadHealCut = 2;
  target.oathShieldCooldown = 2;
  target.partyArmorPenTurns = 2;
  target.partyArmorPenBuff = 0.10;
  target.partyArmorPenApplierId = 'party-ap-post-commit-read-caster';
  target.partyArmorPenSkipNextOwnerEnd = false;
  target.armorPenBuff = 0.10;

  const originalEffects = target.effects;
  const originalTimer = Object.getOwnPropertyDescriptor(row, 'turns');
  let partyApWriteStarted = false;
  let poisonDescriptorReads = 0;
  let republishedAfterCommit = false;
  const proxy = new Proxy(target, {
    defineProperty(inner, key, descriptor) {
      const accepted = Reflect.defineProperty(inner, key, descriptor);
      if (key === 'partyArmorPenTurns' && descriptor.value === 1) {
        partyApWriteStarted = true;
      }
      return accepted;
    },
    getOwnPropertyDescriptor(inner, key) {
      if (partyApWriteStarted && key === 'poisonTurns') {
        poisonDescriptorReads += 1;
        // Three Party AP writes each receive two mixed-set inspections, then
        // the transaction executes its two complete final sweeps: 8 callbacks.
        // The removed outer post-commit validation used to produce read 9.
        if (poisonDescriptorReads === 9) {
          republishedAfterCommit = true;
          const descriptor = Reflect.getOwnPropertyDescriptor(inner, 'partyArmorPenTurns');
          Reflect.defineProperty(inner, 'partyArmorPenTurns', {
            ...descriptor, value: 9
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });

  const result = api.effects.advanceOwnerTurn(proxy);
  assert.equal(result.partyArmorPenTurns, 1);
  assert.equal(target.partyArmorPenTurns, 1,
    'the Party AP ledger remains at its transaction-verified postcondition');
  assert.equal(poisonDescriptorReads, 8,
    'there must be no ninth callback-capable owner-status sweep after Party AP commit returns');
  assert.equal(republishedAfterCommit, false,
    'a Proxy descriptor trap cannot republish Party AP after its rollback boundary');
  assert.strictEqual(target.effects[0], row);
  assert.equal(row.turns, 1,
    'recipient-owned timer expiry commits exactly once with Party AP');
  assert.equal(target.poisonTurns, 1);
  assert.equal(target.burnTurns, 1);
  assert.equal(target.bleedTurns, 1);
  assert.equal(target.miracleThreadHealCut, 0);
  assert.equal(target.oathShieldCooldown, 1);
  assert.strictEqual(target.effects === originalEffects, false,
    'successful recipient timer expiry publishes its verified filtered parent');
}

console.log('Timed modifier contract passed: own-data clocks are validated and bounded, observed read-set drift aborts without losing the tested source updates.');
