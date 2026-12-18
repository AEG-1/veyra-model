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

// The display projection must not invoke caller-owned details.skill or
// nested skill-member accessors. rawDetails keeps the exact source container
// so downstream capture readers can still report accessor/reflection states.
{
  const row = makeLog(1);
  const details = row.details;
  let containerGetterCalls = 0;
  Object.defineProperty(details, 'skill', {
    configurable: true,
    enumerable: true,
    get() {
      containerGetterCalls += 1;
      throw new Error('R246 must not invoke details.skill');
    }
  });
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 1,
    new_logs: [row]
  }), { afterLogId: 0 });
  assert.equal(containerGetterCalls, 0);
  assert.equal(result.records[0].skill, null,
    'an accessor-backed skill container is not projected as an observed skill');
  assert.equal(result.records[0].rawDetails, details,
    'the raw event details object remains available for source-specific descriptor inspection');
}

{
  const row = makeLog(1);
  const skill = row.details.skill;
  let memberGetterCalls = 0;
  Object.defineProperty(skill, 'name', {
    configurable: true,
    enumerable: true,
    get() {
      memberGetterCalls += 1;
      throw new Error('R246 must not invoke details.skill.name');
    }
  });
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 1,
    new_logs: [row]
  }), { afterLogId: 0 });
  assert.equal(memberGetterCalls, 0);
  assert.deepEqual(result.records[0].skill, {
    id: null,
    name: null,
    sourceName: null,
    cost: null,
    isSupportFollowup: null
  }, 'accessor-backed skill members remain unprojected without executing getters');
}

{
  const row = makeLog(1);
  let descriptorTrapCalls = 0;
  row.details = new Proxy(row.details, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'skill') {
        descriptorTrapCalls += 1;
        throw new Error('skill descriptor is unavailable');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const result = extractGameClientLogObservationsResearch246(makePayload({
    last_log_id: 1,
    new_logs: [row]
  }), { afterLogId: 0 });
  assert.equal(descriptorTrapCalls, 1);
  assert.equal(result.records[0].skill, null,
    'an unavailable skill descriptor remains unprojected rather than escaping the adapter');
  assert.equal(result.records[0].rawDetails, row.details);
}

console.log('R246 log observation contract passed: strict ID typing, cursor-bounded gaps, fail-closed ordering, read-only event projection and opaque datetime preservation');
