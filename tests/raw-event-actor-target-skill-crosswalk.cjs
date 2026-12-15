'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const {
  extractLiveCombatStatObservationsResearch246
} = require('../runtime/adapters/live_combat_stat_observation.js');

function makePayload(newLogs) {
  return {
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: newLogs.length,
    new_logs: newLogs,
    teams: {
      ally: { players_by_num: {} },
      enemy: { players_by_num: {} }
    }
  };
}

const attackDetails = {
  kind: 'attack',
  formula: {},
  actor: {
    key: 'synthetic-actor-key',
    name: 'Synthetic actor',
    side: 'ally',
    hp_before: 100,
    hp_after: 0,
    shield_before: 0,
    shield_after: 0
  },
  target: {
    key: 'synthetic-target-key',
    name: 'Synthetic target',
    side: 'enemy',
    hp_before: 75,
    hp_after: 0,
    shield_before: 12,
    shield_after: 0
  },
  skill: {
    id: 0,
    name: 'Synthetic skill',
    source_name: 'Synthetic source',
    cost: 0,
    is_support_followup: 0
  }
};

const nonAttackDetails = {
  kind: 'status',
  formula: { effect: 'synthetic-status-only' },
  actor: { key: null, name: '', side: 'spectator', hp_before: 0 },
  target: ['not-an-object'],
  skill: { cost: 0 }
};

const payload = makePayload([
  { id: 1, datetime: 'synthetic-clock-not-interpreted', details: attackDetails },
  { id: 2, datetime: null, details: nonAttackDetails }
]);
const originalPayload = structuredClone(payload);
const batch = extractLiveCombatStatObservationsResearch246(payload);

assert.equal(batch.logRows.length, 2);
assert.equal(batch.attackObservations.length, 1);
assert.equal(batch.effectObservations.length, 1);

const [attack] = batch.attackObservations;
assert.deepEqual(attack.actor, {
  unitKey: 'synthetic-actor-key',
  side: 'ally',
  name: 'Synthetic actor',
  hpBefore: 100,
  hpAfter: 0,
  shieldBefore: 0,
  shieldAfter: 0
});
assert.deepEqual(attack.target, {
  unitKey: 'synthetic-target-key',
  side: 'enemy',
  name: 'Synthetic target',
  hpBefore: 75,
  hpAfter: 0,
  shieldBefore: 12,
  shieldAfter: 0
});
assert.deepEqual(attack.skill, {
  id: 0,
  name: 'Synthetic skill',
  sourceName: 'Synthetic source',
  cost: 0,
  isSupportFollowup: 0
});

const [status] = batch.effectObservations;
assert.deepEqual(status.actor, {
  key: null,
  name: '',
  side: 'spectator'
}, 'generic status context preserves supplied actor fields without attack-side validation');
assert.equal(status.target, null,
  'non-object target context is represented as null rather than coerced');
assert.deepEqual(status.skill, {
  id: null,
  name: null,
  cost: 0
}, 'generic status skill context keeps explicit zero without inventing absent descriptor fields');
assert.deepEqual(status.rawDetailsSnapshot, nonAttackDetails,
  'non-attack source details remain available as response-local observation');
assert.deepEqual(batch.logRows[1].rawDetailsSnapshot, nonAttackDetails);
assert.deepEqual(payload, originalPayload,
  'actor/target/skill observation must not mutate the state response');

// Attack observations use a deliberately stricter side vocabulary than the
// generic non-attack context. A spectator label is not normalized into a side.
const invalidAttackPayload = makePayload([{
  id: 1,
  details: {
    ...attackDetails,
    actor: { ...attackDetails.actor, side: 'spectator' }
  }
}]);
assert.throws(
  () => extractLiveCombatStatObservationsResearch246(invalidAttackPayload),
  error => error && error.code === 'R246_ATTACK_SIDE_INVALID',
  'attack projection rejects a noncanonical actor side instead of silently coercing it'
);

const invalidTargetAttackPayload = makePayload([{
  id: 1,
  details: {
    ...attackDetails,
    target: { ...attackDetails.target, side: 'spectator' }
  }
}]);
assert.throws(
  () => extractLiveCombatStatObservationsResearch246(invalidTargetAttackPayload),
  error => error && error.code === 'R246_ATTACK_SIDE_INVALID',
  'attack projection independently rejects a noncanonical target side'
);

// Missing actor/target/skill objects are acceptable only as generic event
// context; they do not produce a typed attack observation.
const sparseStatusPayload = makePayload([{
  id: 1,
  details: {
    kind: 'status',
    formula: { effect: 'synthetic-sparse-status' },
    actor: null,
    target: null,
    skill: null
  }
}]);
const sparseStatus = extractLiveCombatStatObservationsResearch246(sparseStatusPayload);
assert.equal(sparseStatus.attackObservations.length, 0);
assert.equal(sparseStatus.effectObservations.length, 1);
assert.equal(sparseStatus.effectObservations[0].actor, null);
assert.equal(sparseStatus.effectObservations[0].target, null);
assert.equal(sparseStatus.effectObservations[0].skill, null);

console.log('Raw embedded actor/target/skill crosswalk adapter contract passed: attack strictness, generic event context, explicit zero and raw-detail preservation verified');
