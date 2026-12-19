'use strict';

const assert = require('node:assert/strict');
const {
  extractGameClientLogObservationsResearch246
} = require('../runtime/adapters/game_client_log_observation.js');

function makeLog(id, overrides = {}) {
  return {
    id,
    datetime: '2026-12-09T12:34:56-05:00',
    content: 'synthetic log text',
    details: {
      kind: 'status',
      actor: { key: 'synthetic-actor', name: 'actor', side: 'ally' },
      target: { key: 'synthetic-target', name: 'target', side: 'enemy' },
      skill: { name: 'synthetic skill' },
      formula: { effect: 'synthetic-only' }
    },
    ...overrides
  };
}

function makePayload(overrides = {}) {
  return {
    ok: true,
    match: { turn_no: 1, ended: false },
    season_match: { id: 90210 },
    last_log_id: 0,
    new_logs: [],
    ...overrides
  };
}

function assertCode(fn, code, label) {
  assert.throws(fn, error => error && error.code === code, label);
}

// Detailed-skill projection is a convenience view only. An accessor or a
// Proxy descriptor failure remains raw evidence for downstream R430 capture;
// the shared R246 projector must never execute or erase it.
{
  const details = new Proxy({
    kind: 'attack',
    actor: { key: 'synthetic-actor', name: 'actor', side: 'ally' },
    target: { key: 'synthetic-target', name: 'target', side: 'enemy' },
    formula: { effect: 'synthetic-only' }
  }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'skill') throw new Error('synthetic skill descriptor reflection failure');
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 1,
    new_logs: [{ id: 1, datetime: null, content: 'synthetic', details }]
  }), { afterLogId: 0 });
  assert.equal(result.observedLogCount, 1);
  assert.equal(result.records[0].skill, null,
    'an uninspectable skill descriptor is unavailable in the convenience projection');
  assert.strictEqual(result.records[0].rawDetails, details,
    'the original descriptor-bearing details object is retained for R430 reflection classification');
}

// Nested skill accessors are retained for downstream reflection analysis
// but must never execute while the convenience summary is projected.
{
  let nameGetterCalls = 0;
  const skill = { id: 17, cost: 3, is_support_followup: false };
  Object.defineProperty(skill, 'name', {
    enumerable: true,
    configurable: true,
    get() {
      nameGetterCalls += 1;
      throw new Error('synthetic nested skill name getter must not execute');
    }
  });
  const details = { ...makeLog(1).details, skill };
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 1,
    new_logs: [{ id: 1, datetime: null, content: 'synthetic', details }]
  }), { afterLogId: 0 });
  assert.equal(nameGetterCalls, 0);
  assert.equal(result.records[0].skill.name, null);
  assert.strictEqual(result.records[0].rawDetails.skill, skill);
  const nameDescriptor = Object.getOwnPropertyDescriptor(result.records[0].rawDetails.skill, 'name');
  assert.equal(typeof nameDescriptor.get, 'function',
    'the original accessor descriptor remains available for R430 source classification');
}

// Own data values explicitly set to undefined retain the established null
// shape in the convenience projection; rawDetails remains untouched.
{
  const skill = {
    id: undefined,
    name: 'synthetic undefined fields',
    cost: undefined,
    is_support_followup: undefined
  };
  const details = { ...makeLog(1).details, skill };
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 1,
    new_logs: [{ id: 1, datetime: null, content: 'synthetic', details }]
  }), { afterLogId: 0 });
  assert.deepEqual(result.records[0].skill, {
    id: null,
    name: 'synthetic undefined fields',
    sourceName: null,
    cost: null,
    isSupportFollowup: null
  });
  assert.strictEqual(result.records[0].rawDetails.skill, skill);
  assert.equal(Object.getOwnPropertyDescriptor(skill, 'id').value, undefined);
}

// A hostile own-descriptor callback may poison page-realm globals after the
// R246 skill container is read. The convenience projection uses captured
// Array/String bindings and preserves the original raw descriptor-bearing row.
{
  const skill = {
    id: 17,
    name: 'safe projected skill',
    source_name: 'synthetic source',
    cost: 3,
    is_support_followup: false
  };
  const detailsTarget = { ...makeLog(1).details, skill };
  let descriptorTrapCalls = 0;
  let poisonedArrayIsArrayCalls = 0;
  let poisonedStringCalls = 0;
  let poisonedNumberCalls = 0;
  let poisonedSafeIntegerCalls = 0;
  let poisonedPushCalls = 0;
  let poisonedFilterCalls = 0;
  let poisonedMapCalls = 0;
  const originalArrayIsArray = Object.getOwnPropertyDescriptor(Array, 'isArray');
  const originalString = Object.getOwnPropertyDescriptor(globalThis, 'String');
  const originalNumber = Object.getOwnPropertyDescriptor(globalThis, 'Number');
  const numberConstructor = Number;
  const originalSafeInteger = Object.getOwnPropertyDescriptor(numberConstructor, 'isSafeInteger');
  const originalPush = Object.getOwnPropertyDescriptor(Array.prototype, 'push');
  const originalFilter = Object.getOwnPropertyDescriptor(Array.prototype, 'filter');
  const originalMap = Object.getOwnPropertyDescriptor(Array.prototype, 'map');
  const details = new Proxy(detailsTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'skill') {
        descriptorTrapCalls += 1;
        Object.defineProperty(Array, 'isArray', {
          ...originalArrayIsArray,
          value() {
            poisonedArrayIsArrayCalls += 1;
            throw new Error('mutable Array.isArray must not run after the skill descriptor trap');
          }
        });
        Object.defineProperty(globalThis, 'String', {
          ...originalString,
          value() {
            poisonedStringCalls += 1;
            throw new Error('mutable global String must not run after the skill descriptor trap');
          }
        });
        Object.defineProperty(globalThis, 'Number', {
          ...originalNumber,
          value() {
            poisonedNumberCalls += 1;
            throw new Error('mutable global Number must not run after the skill descriptor trap');
          }
        });
        Object.defineProperty(numberConstructor, 'isSafeInteger', {
          ...originalSafeInteger,
          value() {
            poisonedSafeIntegerCalls += 1;
            throw new Error('mutable Number.isSafeInteger must not run after the skill descriptor trap');
          }
        });
        Object.defineProperty(Array.prototype, 'push', {
          ...originalPush,
          value() {
            poisonedPushCalls += 1;
            throw new Error('mutable Array.prototype.push must not run after the skill descriptor trap');
          }
        });
        Object.defineProperty(Array.prototype, 'filter', {
          ...originalFilter,
          value() {
            poisonedFilterCalls += 1;
            throw new Error('mutable Array.prototype.filter must not run after the skill descriptor trap');
          }
        });
        Object.defineProperty(Array.prototype, 'map', {
          ...originalMap,
          value() {
            poisonedMapCalls += 1;
            throw new Error('mutable Array.prototype.map must not run after the skill descriptor trap');
          }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let result;
  try {
    result = extractGameClientLogObservationsResearch246(makePayload({
      last_log_id: 4,
      new_logs: [
        { id: 1, datetime: null, content: 'synthetic', details },
        makeLog(2, { details: { kind: 'advanced_resource', actor: { key: 'actor-2', name: 'actor', side: 'ally' }, target: { key: 'target-2', name: 'target', side: 'enemy' }, formula: { resource: 2 } } }),
        makeLog(3, { details: { kind: 'status', actor: { key: 'actor-3', name: 'actor', side: 'ally' }, target: { key: 'target-3', name: 'target', side: 'enemy' }, formula: { effect: 'synthetic-status' } } }),
        makeLog(4, { details: { kind: 'support', actor: { key: 'actor-4', name: 'actor', side: 'ally' }, target: { key: 'target-4', name: 'target', side: 'enemy' }, formula: { support: true } } })
      ]
    }), { afterLogId: 0 });
  } finally {
    Object.defineProperty(Array, 'isArray', originalArrayIsArray);
    Object.defineProperty(globalThis, 'String', originalString);
    Object.defineProperty(globalThis, 'Number', originalNumber);
    Object.defineProperty(numberConstructor, 'isSafeInteger', originalSafeInteger);
    Object.defineProperty(Array.prototype, 'push', originalPush);
    Object.defineProperty(Array.prototype, 'filter', originalFilter);
    Object.defineProperty(Array.prototype, 'map', originalMap);
  }
  assert.ok(descriptorTrapCalls > 0, 'the caller-owned skill descriptor trap was exercised');
  assert.equal(poisonedArrayIsArrayCalls, 0,
    'R246 record classification must use the captured Array.isArray intrinsic');
  assert.equal(poisonedStringCalls, 0,
    'R246 skill/participant summary normalization must use the captured String intrinsic');
  assert.equal(poisonedNumberCalls, 0, 'R246 cursor normalization must use captured Number');
  assert.equal(poisonedSafeIntegerCalls, 0, 'R246 cursor validation must use captured Number.isSafeInteger');
  assert.equal(poisonedPushCalls, 0, 'R246 multi-row admission must not use mutable Array.push');
  assert.equal(poisonedFilterCalls, 0, 'R246 summary partitions must not use mutable Array.filter');
  assert.equal(poisonedMapCalls, 0, 'R246 summary partitions must not use mutable Array.map');
  assert.equal(result.records.length, 4, 'subsequent rows remain admitted after the first-row callback poisons globals');
  assert.equal(result.statObservations.length, 0,
    'this callback-poison fixture is a status row; attack formula snapshots are asserted in the dedicated attack fixtures');
  assert.equal(result.effectObservations.length, 2);
  assert.equal(result.resourceObservations.length, 1);
  assert.equal(result.supportObservations.length, 1,
    'all summary partitions remain populated after the first callback poisons array methods');
  assert.deepEqual(result.records[0].skill, {
    id: 17,
    name: 'safe projected skill',
    sourceName: 'synthetic source',
    cost: 3,
    isSupportFollowup: false
  });
  assert.strictEqual(result.records[0].rawDetails, details,
    'the exact original proxy-backed rawDetails remains available to R430');
}

// A supplied request cursor scopes the returned rows and watermark. No
// chronology, timestamp, ownership or authorization interpretation is added.
{
  const payload = makePayload({
    last_log_id: 6,
    new_logs: [makeLog(5), makeLog(6)]
  });
  const before = structuredClone(payload);
  const result = extractGameClientLogObservationsResearch246(payload, {
    expectedMatchId: 90210,
    afterLogId: 4
  });

  assert.equal(result.matchId, 90210);
  assert.equal(result.requestedAfterLogId, 4);
  assert.equal(result.reportedLastLogId, 6);
  assert.equal(result.observedLogCount, 2);
  assert.equal(result.coverageKnown, true);
  assert.equal(result.contiguousFromCursor, true);
  assert.deepEqual(result.gapRanges, []);
  assert.deepEqual(result.records.map(row => row.logId), [5, 6]);
  assert.equal(result.records[0].datetime, '2026-12-09T12:34:56-05:00');
  assert.equal(result.records[0].effectObservation.effect, 'synthetic-only');
  assert.equal(result.records[0].statObservation, null);
  assert.deepEqual(payload, before, 'the read-only log adapter must not mutate the response');
}

// Carry only an allowlisted Taunt-producing skill identity across the
// R246 effect-observation boundary. Other effects must not receive a Taunt
// discriminator even when their skill happens to share one of those names.
{
  const tauntDetails = (effect, skill, includeSkill = true) => {
    const details = {
      kind: 'status',
      formula: { effect }
    };
    if (includeSkill) details.skill = skill;
    return details;
  };
  let nameGetterCalls = 0;
  const accessorSkill = {};
  Object.defineProperty(accessorSkill, 'name', {
    enumerable: true,
    get() {
      nameGetterCalls += 1;
      return 'Taunt';
    }
  });
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 7,
    new_logs: [
      makeLog(1, { details: tauntDetails('Taunt', { name: 'Taunt' }) }),
      makeLog(2, { details: tauntDetails('Taunt', { name: 'Rampage Howl' }) }),
      makeLog(3, { details: tauntDetails('Taunt', { name: 'PRIVATE_TAUNT_SKILL' }) }),
      makeLog(4, { details: tauntDetails('Taunt', { name: 'Curse' }) }),
      makeLog(5, { details: tauntDetails('Taunt', accessorSkill) }),
      makeLog(6, { details: tauntDetails('Taunt', null, false) }),
      makeLog(7, { details: tauntDetails('Poison', { name: 'Taunt' }) })
    ]
  }), { expectedMatchId: 90210, afterLogId: 0 });

  assert.deepEqual(result.effectObservations.slice(0, 2).map(row => row.tauntSkill),
    ['Taunt', 'Rampage Howl'],
    'only the two explicit Taunt-producing skill names are retained');
  for (const index of [2, 3, 4, 5, 6]) {
    assert.equal(Object.hasOwn(result.effectObservations[index], 'tauntSkill'), false,
      'private, unrelated, accessor-backed, missing and non-Taunt identities are omitted');
    assert.equal(Object.hasOwn(result.effectObservations[index], 'skill'), false,
      'the raw nested skill record is never copied into the effect observation');
  }
  assert.equal(nameGetterCalls, 0,
    'the nested skill-name getter is not invoked by the captured own-data projection');
}

// Gaps are reported against the exact cursor and response watermark.
{
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 10,
    new_logs: [makeLog(5), makeLog(8)]
  }), { afterLogId: 4 });
  assert.equal(result.coverageKnown, true);
  assert.equal(result.contiguousFromCursor, false);
  assert.deepEqual(result.gapRanges, [
    { from: 6, to: 7 },
    { from: 9, to: 10 }
  ]);
}

// Empty batches are contiguous only when the watermark has not advanced.
{
  const unchanged = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 4,
    new_logs: []
  }), { afterLogId: 4 });
  assert.equal(unchanged.coverageKnown, true);
  assert.equal(unchanged.contiguousFromCursor, true);
  assert.deepEqual(unchanged.gapRanges, []);

  const advanced = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 7,
    new_logs: []
  }), { afterLogId: 4 });
  assert.equal(advanced.coverageKnown, true);
  assert.equal(advanced.contiguousFromCursor, false);
  assert.deepEqual(advanced.gapRanges, [{ from: 5, to: 7 }]);
}

// Without the exact GET cursor, rows cannot establish response coverage.
{
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 10,
    new_logs: [makeLog(9), makeLog(10)]
  }));
  assert.equal(result.requestedAfterLogId, null);
  assert.equal(result.coverageKnown, false);
  assert.equal(result.contiguousFromCursor, false);
  assert.deepEqual(result.gapRanges, []);
}

// Numeric JSON values and decimal digit strings are accepted deliberately.
// Other JS-coercible types must not fabricate a match, log or cursor ID.
{
  const result = extractGameClientLogObservationsResearch246(makePayload({
    season_match: { id: '90210' },
    last_log_id: '1',
    new_logs: [makeLog('1')]
  }), { expectedMatchId: 90210, afterLogId: '0' });
  assert.equal(result.matchId, 90210);
  assert.equal(result.requestedAfterLogId, 0);
  assert.equal(result.reportedLastLogId, 1);
  assert.equal(result.records[0].logId, 1);

  const malformed = [
    true, false, '', ' ', '1.5', '1e3', '0x10',
    null, {}, [], NaN, Infinity, -Infinity, -1, 1.5,
    Number.MAX_SAFE_INTEGER + 1
  ];
  for (const value of malformed) {
    assertCode(() => extractGameClientLogObservationsResearch246(
      makePayload({ last_log_id: value })
    ), 'GAME_CLIENT_LOG_INTEGER_INVALID', 'malformed response watermark: ' + String(value));

    if (value !== null) {
      assertCode(() => extractGameClientLogObservationsResearch246(
        makePayload(), { afterLogId: value }
      ), 'GAME_CLIENT_LOG_INTEGER_INVALID', 'malformed request cursor: ' + String(value));
    }

    assertCode(() => extractGameClientLogObservationsResearch246(
      makePayload({ season_match: { id: value } })
    ), 'GAME_CLIENT_LOG_INTEGER_INVALID', 'malformed match ID: ' + String(value));

    assertCode(() => extractGameClientLogObservationsResearch246(
      makePayload({ last_log_id: 1, new_logs: [makeLog(value)] })
    ), 'GAME_CLIENT_LOG_INTEGER_INVALID', 'malformed log ID: ' + String(value));
  }
  const nullCursor = extractGameClientLogObservationsResearch246(makePayload(), {
    afterLogId: null
  });
  assert.equal(nullCursor.coverageKnown, false, 'null means no request cursor was supplied');

  assertCode(() => extractGameClientLogObservationsResearch246(
    makePayload({ last_log_id: 1, new_logs: [makeLog('0')] })
  ), 'GAME_CLIENT_LOG_ID_INVALID', 'zero log ID is not a valid event row');
  assertCode(() => extractGameClientLogObservationsResearch246(
    makePayload({ season_match: { id: '0' } })
  ), 'GAME_CLIENT_LOG_MATCH_ID_INVALID', 'zero match ID is invalid');
}

// Duplicate IDs, out-of-order IDs, and IDs overlapping the request cursor fail.
for (const [ids, cursor] of [
  [[5, 5], 4],
  [[6, 5], 4],
  [[4], 4]
]) {
  assertCode(() => extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: Math.max(...ids),
    new_logs: ids.map(id => makeLog(id))
  }), { afterLogId: cursor }),
  'GAME_CLIENT_LOG_ORDER_INVALID', 'IDs must increase strictly after the request cursor');
}

assertCode(() => extractGameClientLogObservationsResearch246(makePayload({
  last_log_id: 4,
  new_logs: [makeLog(5)]
})), 'GAME_CLIENT_LOG_CURSOR_BEHIND_ROWS', 'response watermark cannot precede a returned row');

// Malformed response shape and identity boundaries stay explicit.
assertCode(() => extractGameClientLogObservationsResearch246(makePayload({ ok: false })),
  'GAME_CLIENT_LOG_STATE_NOT_OK', 'non-ok response');
assertCode(() => extractGameClientLogObservationsResearch246(makePayload({ match: null })),
  'GAME_CLIENT_LOG_RECORD_INVALID', 'missing match record');
assertCode(() => extractGameClientLogObservationsResearch246(makePayload({ season_match: null })),
  'GAME_CLIENT_LOG_RECORD_INVALID', 'missing season_match record');
assertCode(() => extractGameClientLogObservationsResearch246(makePayload({
  new_logs: null
})), 'GAME_CLIENT_LOG_ARRAY_MISSING', 'new_logs must be an array');
assertCode(() => extractGameClientLogObservationsResearch246(makePayload({
  new_logs: [null]
})), 'GAME_CLIENT_LOG_RECORD_INVALID', 'each log row must be an object');
assertCode(() => extractGameClientLogObservationsResearch246(makePayload({
  last_log_id: 1,
  new_logs: [makeLog(1)]
}), { expectedMatchId: 7 }), 'GAME_CLIENT_LOG_MATCH_ID_MISMATCH', 'expected match mismatch');
assertCode(() => extractGameClientLogObservationsResearch246(makePayload({
  last_log_id: 1,
  new_logs: [makeLog(1, { details: { kind: 'attack', actor: 'not-an-object' } })]
}), { afterLogId: 0 }), 'GAME_CLIENT_LOG_RECORD_INVALID', 'participant details must be records');

// Missing, null, and non-record details remain absent observations. A valid
// non-attack event stays in its own event lane, not the attack projection.
for (const details of [undefined, null, []]) {
  const log = makeLog(1, { details });
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 1,
    new_logs: [log]
  }), { afterLogId: 0 });
  assert.equal(result.records[0].detailsPresent, false);
  assert.equal(result.records[0].rawDetails, null);
  assert.equal(result.records[0].actor, null);
  assert.equal(result.records[0].target, null);
  assert.equal(result.records[0].skill, null);
  assert.equal(result.records[0].effectObservation, null);
}
{
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 1,
    new_logs: [makeLog(1, {
      details: {
        kind: 'support',
        formula: { support_amount: 17 }
      }
    })]
  }), { afterLogId: 0 });
  assert.equal(result.records[0].detailsPresent, true);
  assert.equal(result.records[0].supportObservation.kind, 'support');
  assert.equal(result.records[0].supportObservation.semantics,
    'raw_support_or_multi_target_event_not_assumed_effect_application');
  assert.equal(result.records[0].statObservation, null);
}

// Datetime is copied to display text only. There is no date parsing, UTC
// conversion, timezone assertion or chronology claim in this adapter.
for (const [input, expected] of [
  [undefined, null],
  [null, null],
  ['', ''],
  [1710000000, '1710000000'],
  ['2026-12-09T12:34:56-05:00', '2026-12-09T12:34:56-05:00']
]) {
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 1,
    new_logs: [makeLog(1, { datetime: input })]
  }), { afterLogId: 0 });
  assert.equal(result.records[0].datetime, expected);
}

// A skill descriptor trap may poison page-global String/Array.isArray after
// it runs. Projection must use the adapter's captured intrinsics and preserve
// the own-data summary without invoking any hostile accessor.
{
  const arrayIsArrayDescriptor = Object.getOwnPropertyDescriptor(Array, 'isArray');
  const stringDescriptor = Object.getOwnPropertyDescriptor(global, 'String');
  let poisonedArrayIsArrayCalls = 0;
  let poisonedStringCalls = 0;
  const skill = {
    id: 17,
    name: 'synthetic captured-intrinsic skill',
    source_name: 'synthetic source',
    cost: 3,
    is_support_followup: false
  };
  const detailsTarget = {
    kind: 'attack',
    actor: { key: 'synthetic-actor', name: 'actor', side: 'ally' },
    target: { key: 'synthetic-target', name: 'target', side: 'enemy' },
    skill,
    formula: { effect: 'synthetic-only' }
  };
  const details = new Proxy(detailsTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'skill') {
        Object.defineProperty(Array, 'isArray', {
          ...arrayIsArrayDescriptor,
          value() {
            poisonedArrayIsArrayCalls += 1;
            throw new Error('captured Array.isArray must be used after the skill descriptor trap');
          }
        });
        Object.defineProperty(global, 'String', {
          ...stringDescriptor,
          value() {
            poisonedStringCalls += 1;
            throw new Error('captured String must be used after the skill descriptor trap');
          }
        });
        return {
          configurable: true,
          enumerable: true,
          writable: true,
          value: skill
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let result;
  try {
    result = extractGameClientLogObservationsResearch246(makePayload({
      last_log_id: 1,
      new_logs: [{ id: 1, datetime: null, content: 'synthetic', details }]
    }), { afterLogId: 0 });
  } finally {
    Object.defineProperty(Array, 'isArray', arrayIsArrayDescriptor);
    Object.defineProperty(global, 'String', stringDescriptor);
  }
  assert.equal(poisonedArrayIsArrayCalls, 0,
    'record checks must not dispatch through the page-poisoned Array.isArray');
  assert.equal(poisonedStringCalls, 0,
    'display projection must not dispatch through the page-poisoned String');
  assert.deepEqual(result.records[0].skill, {
    id: 17,
    name: 'synthetic captured-intrinsic skill',
    sourceName: 'synthetic source',
    cost: 3,
    isSupportFollowup: false
  });
  assert.strictEqual(result.records[0].rawDetails.skill, skill);
}

console.log('R246 log observation contract passed: strict ID typing, cursor-bounded gaps, fail-closed ordering, read-only event projection and opaque datetime preservation');
