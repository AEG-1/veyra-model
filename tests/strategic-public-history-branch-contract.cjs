'use strict';

const assert = require('node:assert/strict');
const {
  createBranchPublicHistoryState,
  advanceBranchPublicHistoryState,
  compareBranchHistoryCursor
} = require('../src/strategy/strategic_public_history_branch.js');

const FIELDS = ['turnNo', 'actionIndex', 'eventOrder'];
const MAX = Number.MAX_SAFE_INTEGER;

function cursor(overrides = {}) {
  return { turnNo: 0, actionIndex: 0, eventOrder: 0, ...overrides };
}

function projectorResult(asOf, events = []) {
  return {
    complete: true,
    visibility: 'public',
    evidence: { kind: 'synthetic_contract_fixture' },
    asOf,
    events,
    windowEvents: 8
  };
}

// All three components accept the largest exactly representable integer and
// compare it without subtraction precision loss.
for (const field of FIELDS) {
  const previous = cursor({ [field]: MAX - 1 });
  const latest = cursor({ [field]: MAX });
  assert.equal(compareBranchHistoryCursor(previous, latest), -1,
    field + ' must order adjacent safe-integer cursors at the upper boundary');
  assert.equal(compareBranchHistoryCursor(latest, previous), 1);
  assert.equal(compareBranchHistoryCursor(latest, latest), 0);
}

// The exported comparator must validate each component on both operands.
// Number.isInteger alone admits values outside the exactly representable range.
const invalidValues = [
  MAX + 1,
  MAX + 2,
  -1,
  1.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  '1',
  null,
  undefined
];
for (const field of FIELDS) {
  for (const invalid of invalidValues) {
    assert.throws(
      () => compareBranchHistoryCursor(cursor({ [field]: invalid }), cursor()),
      RangeError,
      'left ' + field + ' must reject ' + String(invalid)
    );
    assert.throws(
      () => compareBranchHistoryCursor(cursor(), cursor({ [field]: invalid })),
      RangeError,
      'right ' + field + ' must reject ' + String(invalid)
    );
  }
}

// Cursor inputs cross callback boundaries. Snapshot each required field
// through one own-data descriptor read: accessors and inherited values must not
// execute or be promoted to cursor state, and a hostile reflection failure
// must be normalized without inspecting the arbitrary thrown value.
{
  let getterCalls = 0;
  const accessorCursor = { turnNo: 1, eventOrder: 3 };
  Object.defineProperty(accessorCursor, 'actionIndex', {
    enumerable: true,
    get() { getterCalls += 1; return 2; }
  });
  assert.throws(() => compareBranchHistoryCursor(accessorCursor, cursor()), RangeError);
  assert.throws(() => compareBranchHistoryCursor(cursor(), accessorCursor), RangeError);
  assert.equal(getterCalls, 0, 'cursor accessors must never execute on either comparator operand');

  const inheritedCursor = Object.create({ turnNo: 1 });
  inheritedCursor.actionIndex = 2;
  inheritedCursor.eventOrder = 3;
  assert.throws(() => compareBranchHistoryCursor(inheritedCursor, cursor()), RangeError,
    'inherited cursor fields are not source-owned data');
}

{
  let getCalls = 0;
  const descriptorReads = [];
  const proxiedCursor = new Proxy(cursor({ turnNo: 1, actionIndex: 2, eventOrder: 3 }), {
    get(target, key, receiver) {
      getCalls += 1;
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      descriptorReads.push(key);
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.equal(compareBranchHistoryCursor(proxiedCursor, cursor({ turnNo: 1, actionIndex: 2, eventOrder: 3 })), 0);
  assert.deepEqual(descriptorReads, FIELDS,
    'each cursor field must be captured from exactly one own descriptor');
  assert.equal(getCalls, 0, 'cursor validation must not invoke the Proxy get trap');
}

{
  let thrownValueGetterCalls = 0;
  const hostileThrownValue = new Proxy({}, {
    get(_target, key) {
      if (key === 'code') {
        thrownValueGetterCalls += 1;
        throw new Error('thrown-value property access is forbidden');
      }
      return undefined;
    }
  });
  const throwingCursor = new Proxy(cursor(), {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'eventOrder') throw hostileThrownValue;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(() => compareBranchHistoryCursor(throwingCursor, cursor()), RangeError,
    'hostile descriptor failures must become typed cursor validation errors');
  assert.equal(thrownValueGetterCalls, 0,
    'cursor validation must not inspect arbitrary values thrown by reflection traps');
}

{
  const revoked = Proxy.revocable(cursor(), {});
  revoked.revoke();
  assert.throws(() => compareBranchHistoryCursor(revoked.proxy, cursor()), TypeError,
    'a revoked cursor Proxy must fail as an invalid cursor container');
}

// The projector path applies the same safe-integer contract to its exclusive
// next cursor and to each event cursor, not only to direct comparator calls.
for (const field of FIELDS) {
  const invalid = cursor({ [field]: MAX + 1 });
  assert.throws(() => advanceBranchPublicHistoryState(
    createBranchPublicHistoryState(),
    () => projectorResult(invalid),
    { stage: 'safe_cursor_contract' }
  ), RangeError, field + ' in asOf must reject unsafe integers');

  const validExclusive = cursor({ [field]: MAX });
  assert.throws(() => advanceBranchPublicHistoryState(
    createBranchPublicHistoryState(),
    () => projectorResult(validExclusive, [invalid]),
    { stage: 'safe_event_cursor_contract' }
  ), RangeError, field + ' in an event cursor must reject unsafe integers');

  const invalidRoot = cursor({ [field]: MAX + 1 });
  assert.throws(() => advanceBranchPublicHistoryState(
    createBranchPublicHistoryState({
      publicHistoryContext: {
        complete: true,
        visibility: 'public',
        evidence: { kind: 'synthetic_contract_fixture' },
        asOf: invalidRoot,
        events: []
      }
    }),
    () => projectorResult(cursor({ [field]: MAX })),
    { stage: 'safe_parent_cursor_contract' }
  ), RangeError, field + ' in a parent cursor must reject unsafe integers');
}

// A fully safe maximum cursor remains valid through the state transition.
const maximumState = advanceBranchPublicHistoryState(
  createBranchPublicHistoryState(),
  () => projectorResult(cursor({
    turnNo: MAX,
    actionIndex: MAX,
    eventOrder: MAX
  })),
  { stage: 'maximum_safe_cursor' }
);
assert.equal(maximumState.status, 'branch_history_projected');
assert.deepEqual(maximumState.context.asOf, cursor({
  turnNo: MAX,
  actionIndex: MAX,
  eventOrder: MAX
}));

console.log('Strategic public-history branch safe-integer cursor contract passed.');
