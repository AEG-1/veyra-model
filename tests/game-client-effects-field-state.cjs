'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

// The modular Engine source uses the repository's root-relative resolver.
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const {
  buildGameClientNativeEngineInput,
  normalizeGameClientBattleState
} = require('../runtime/adapters/game_client_state_adapter.js');

const { classifySourceFieldState } = require('../runtime/adapters/source_field_state.js');

const sourceFieldStateCases = [
  [{}, 'field', 'absent'],
  [{ field: undefined }, 'field', 'undefined'],
  [{ field: null }, 'field', 'null'],
  [{ field: '' }, 'field', 'empty_string'],
  [{ field: '  value  ' }, 'field', 'nonempty_string'],
  [{ field: Number.NaN }, 'field', 'non_finite_number'],
  [{ field: 0 }, 'field', 'number_zero'],
  [{ field: 2 }, 'field', 'number_positive'],
  [{ field: -2 }, 'field', 'number_negative'],
  [{ field: true }, 'field', 'boolean_true'],
  [{ field: false }, 'field', 'boolean_false'],
  [{ field: [] }, 'field', 'empty_array'],
  [{ field: [1] }, 'field', 'nonempty_array'],
  [{ field: {} }, 'field', 'empty_object'],
  [{ field: { member: true } }, 'field', 'nonempty_object'],
  [{ field: Symbol('malformed') }, 'field', 'malformed_type']
];
for (const [source, field, expected] of sourceFieldStateCases) {
  assert.equal(classifySourceFieldState(source, field), expected);
}

const {
  applyCritCurse,
  applyTimedModifier,
  activeDamageTakenModifier,
  activeOutgoingDamageModifier
} = require('../src/core/effects.js');

function battlePayload(effects, { present = true } = {}) {
  const ally = {
    key: 'ally:1',
    alive: true,
    hp: 100,
    hp_max: 100
  };
  if (present) ally.effects = effects;
  return {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    last_log_id: 0,
    me: {
      user_id: 'viewer-1',
      in_match: true,
      alive: true,
      skills: []
    },
    turn: { user_id: 'viewer-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: { '1': ally } },
      enemy: { players_by_num: {
        '1': { key: 'enemy:1', alive: true, hp: 100, hp_max: 100, effects: [] }
      } }
    }
  };
}

function normalize(payload) {
  return normalizeGameClientBattleState(payload, {
    myBattleSide: 'ally',
    pageUserId: 'viewer-1'
  }).teams.ally[0];
}
// A roster can still be structurally normalizable when the response omits
// its log watermark, but that state is not eligible for an opaque R244
// same-response identity. The Native bridge must not mint a replacement.
{
  const unboundPayload = battlePayload([]);
  delete unboundPayload.last_log_id;
  assert.throws(() => buildGameClientNativeEngineInput({
    payload: unboundPayload, pageUserId: 'viewer-1', myBattleSide: 'ally'
  }), error => error?.code === 'GAME_CLIENT_NATIVE_ENGINE_INPUT_SOURCE_RESPONSE_IDENTITY_MISSING',
  'Native roster construction must fail closed without the exact R244 source-response identity');
}

const expectedObservedEffect = {
  key: 'poison:1',
  kind: 'Poison',
  label: 'Poison',
  turns: 2,
  value: '10'
};

const cases = [
  {
    name: 'missing',
    payload: battlePayload(undefined, { present: false }),
    state: 'missing',
    present: false,
    effects: null
  },
  {
    name: 'null',
    payload: battlePayload(null),
    state: 'null',
    present: true,
    effects: null
  },
  {
    name: 'empty array',
    payload: battlePayload([]),
    state: 'empty_array',
    present: true,
    effects: []
  },
  {
    name: 'nonempty array',
    payload: battlePayload([{
      key: 'poison:1', kind: 'Poison', label: 'Poison', turns: 2, value: 10
    }]),
    state: 'nonempty_array',
    present: true,
    effects: [expectedObservedEffect]
  }
];

for (const entry of cases) {
  const unit = normalize(entry.payload);
  assert.equal(unit.effectsFieldPresent, entry.present, entry.name + ' presence');
  assert.equal(unit.effectsFieldState, entry.state, entry.name + ' state');
  assert.deepEqual(unit.effects, entry.effects, entry.name + ' normalized observation');
  const expectedMemberObservations = entry.state === 'empty_array' ? [] : null;
  if (entry.state === 'nonempty_array') {
    assert.deepEqual(unit.effectMemberFieldObservations, [{
      sourceFieldStates: {
        key: 'nonempty_string',
        kind: 'nonempty_string',
        label: 'nonempty_string',
        turns: 'number_positive',
        value: 'number_positive'
      },
      unmodeledMemberCount: 0
    }], entry.name + ' per-member source field states');
  } else {
    assert.deepEqual(unit.effectMemberFieldObservations, expectedMemberObservations,
      entry.name + ' per-member source field state disposition');
  }
}

// Token observations retain absent/null/undefined/zero/positive distinctions.
// A null normalized number alone is not sufficient provenance for a match census.
function normalizeTokenFields(fields) {
  const payload = battlePayload([]);
  Object.assign(payload.teams.ally.players_by_num['1'], fields);
  return normalize(payload);
}

const tokenFieldCases = [
  {
    name: 'absent',
    fields: {},
    tokens: null,
    tokensPresent: false,
    tokensState: 'absent',
    tokensMax: null,
    tokensMaxPresent: false,
    tokensMaxState: 'absent'
  },
  {
    name: 'explicit null',
    fields: { tokens: null, tokens_max: null },
    tokens: null,
    tokensPresent: true,
    tokensState: 'null',
    tokensMax: null,
    tokensMaxPresent: true,
    tokensMaxState: 'null'
  },
  {
    name: 'explicit zero',
    fields: { tokens: 0, tokens_max: 0 },
    tokens: 0,
    tokensPresent: true,
    tokensState: 'number_zero',
    tokensMax: 0,
    tokensMaxPresent: true,
    tokensMaxState: 'number_zero'
  },
  {
    name: 'positive 40',
    fields: { tokens: 40, tokens_max: 40 },
    tokens: 40,
    tokensPresent: true,
    tokensState: 'number_positive',
    tokensMax: 40,
    tokensMaxPresent: true,
    tokensMaxState: 'number_positive'
  },
  {
    name: 'own undefined',
    fields: { tokens: undefined, tokens_max: undefined },
    tokens: null,
    tokensPresent: true,
    tokensState: 'undefined',
    tokensMax: null,
    tokensMaxPresent: true,
    tokensMaxState: 'undefined'
  },
  {
    name: 'numeric string',
    fields: { tokens: '40', tokens_max: '40' },
    tokens: 40,
    tokensPresent: true,
    tokensState: 'nonempty_string',
    tokensMax: 40,
    tokensMaxPresent: true,
    tokensMaxState: 'nonempty_string'
  }
];

for (const entry of tokenFieldCases) {
  const unit = normalizeTokenFields(entry.fields);
  assert.equal(unit.tokens, entry.tokens, entry.name + ' normalized token balance');
  assert.equal(unit.tokensFieldPresent, entry.tokensPresent, entry.name + ' token presence');
  assert.equal(unit.tokensFieldState, entry.tokensState, entry.name + ' token source state');
  assert.equal(unit.tokensMax, entry.tokensMax, entry.name + ' normalized token maximum');
  assert.equal(unit.tokensMaxFieldPresent, entry.tokensMaxPresent, entry.name + ' maximum presence');
  assert.equal(unit.tokensMaxFieldState, entry.tokensMaxState, entry.name + ' maximum source state');
}

{
  const absentPayload = battlePayload([]);
  const absentNative = buildGameClientNativeEngineInput({
    payload: absentPayload, pageUserId: 'viewer-1', myBattleSide: 'ally'
  });
  const absentActor = absentNative.roster.find(unit => unit.side === 'ally');
  assert.equal(absentActor.sourceFieldStates.tokens, 'absent');
  assert.equal(absentActor.sourceFieldStates.tokens_max, 'absent');
  assert.equal(Object.prototype.hasOwnProperty.call(absentActor, 'tokens'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(absentActor, 'tokensMax'), false);

  const zeroPayload = battlePayload([]);
  Object.assign(zeroPayload.teams.ally.players_by_num['1'], { tokens: 0, tokens_max: 0 });
  const zeroNative = buildGameClientNativeEngineInput({
    payload: zeroPayload, pageUserId: 'viewer-1', myBattleSide: 'ally'
  });
  const zeroActor = zeroNative.roster.find(unit => unit.side === 'ally');
  assert.equal(zeroActor.tokens, 0);
  assert.equal(zeroActor.tokensMax, 0);
  assert.equal(zeroActor.sourceFieldStates.tokens, 'number_zero');
  assert.equal(zeroActor.sourceFieldStates.tokens_max, 'number_zero');
}

assert.throws(
  () => normalizeTokenFields({ tokens: -1 }),
  error => error?.code === 'GAME_CLIENT_STATE_NUMBER_INVALID',
  'negative observed token balances remain malformed'
);
assert.throws(
  () => normalizeTokenFields({ tokens_max: -1 }),
  error => error?.code === 'GAME_CLIENT_STATE_NUMBER_INVALID',
  'negative observed token maxima remain malformed'
);
assert.throws(
  () => normalizeTokenFields({ tokens_max: 40.5 }),
  error => error?.code === 'GAME_CLIENT_STATE_NUMBER_INVALID',
  'fractional token maxima remain malformed rather than being rounded'
);

// Member-level field states must retain absent vs null, empty vs nonempty,
// explicit numeric zero vs string "0", false booleans and unmodeled key counts.
const memberStatePayload = battlePayload([
  { kind: null, label: '', turns: 0, value: false },
  { key: 0, kind: true, label: [], turns: '0', value: { fixture: true } },
  { key: '', kind: 'Burn', label: 'Burn', turns: null, value: null, unmodeled_member: 'private-value' },
  { key: undefined, kind: 'Frostfire', label: 'Frostfire', turns: 1, value: 0 },
  { key: '  ', kind: 'Burn', label: '  ', turns: 1, value: {} },
  { key: ['opaque-key'], kind: [], label: { fixture: true }, turns: 1, value: -2 },
  { key: 'Shield', kind: 'Shield', label: 'Shield', turns: 1, value: Number.POSITIVE_INFINITY }
]);
const memberStateUnit = normalize(memberStatePayload);
assert.deepEqual(memberStateUnit.effectMemberFieldObservations, [
  {
    sourceFieldStates: {
      key: 'absent',
      kind: 'null',
      label: 'empty_string',
      turns: 'number_zero',
      value: 'boolean_false'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'number_zero',
      kind: 'boolean_true',
      label: 'empty_array',
      turns: 'nonempty_string',
      value: 'nonempty_object'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'empty_string',
      kind: 'nonempty_string',
      label: 'nonempty_string',
      turns: 'null',
      value: 'null'
    },
    unmodeledMemberCount: 1
  },
  {
    sourceFieldStates: {
      key: 'undefined',
      kind: 'nonempty_string',
      label: 'nonempty_string',
      turns: 'number_positive',
      value: 'number_zero'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'empty_string',
      kind: 'nonempty_string',
      label: 'empty_string',
      turns: 'number_positive',
      value: 'empty_object'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'nonempty_array',
      kind: 'empty_array',
      label: 'nonempty_object',
      turns: 'number_positive',
      value: 'number_negative'
    },
    unmodeledMemberCount: 0
  },
  {
    sourceFieldStates: {
      key: 'nonempty_string',
      kind: 'nonempty_string',
      label: 'nonempty_string',
      turns: 'number_positive',
      value: 'non_finite_number'
    },
    unmodeledMemberCount: 0
  }
]);
assert.equal(memberStateUnit.effects[0].turns, 0,
  'the existing normalized value remains unchanged when its source state is explicit numeric zero');
assert.equal(memberStateUnit.effects[0].value, 'false',
  'the existing normalized display value remains backward-compatible while its boolean source type is explicit');
assert.equal(memberStateUnit.effects[1].turns, 0,
  'string zero keeps its existing normalized numeric behavior while remaining distinguishable in source state');
const memberObservationsJson = JSON.stringify(memberStateUnit.effectMemberFieldObservations);
assert.equal(memberObservationsJson.includes('unmodeled_member'), false,
  'unmodeled source member names are not emitted');
assert.equal(memberObservationsJson.includes('private-value'), false,
  'unmodeled source member values are not emitted');

// Page roster effects are visible as normalized observations, but they must not
// alias the Engine's simulator-owned modifier/clock ledger. The colliding keys
// below are intentional: before isolation, an external damage_taken effect had
// no Engine multiplier and caused activeDamageTakenModifier() to throw.
const nativePayload = battlePayload([
  { key: 'damage_taken', kind: 'debuff', label: 'Observed Damage Taken', turns: 2, value: '0.75' },
  { key: 'outgoing_damage', kind: 'buff', label: 'Observed Outgoing Damage', turns: 3, value: '1.25' }
]);
const observedUnit = normalize(nativePayload);
assert.deepEqual(observedUnit.effects, [
  { key: 'damage_taken', kind: 'debuff', label: 'Observed Damage Taken', turns: 2, value: '0.75' },
  { key: 'outgoing_damage', kind: 'buff', label: 'Observed Outgoing Damage', turns: 3, value: '1.25' }
], 'normalized adapter keeps source effects available as display observations');
const nativeInput = buildGameClientNativeEngineInput({
  payload: nativePayload,
  pageUserId: 'viewer-1',
  myBattleSide: 'ally'
});
const nativeActor = nativeInput.roster.find(unit => unit.side === 'ally');
assert.ok(nativeActor);
assert.equal(nativeActor.effectsFieldPresent, true);
assert.equal(nativeActor.effectsFieldState, 'nonempty_array');
assert.deepEqual(nativeActor.effects, [],
  'native Engine modifier ledger starts empty rather than importing unverified page effects');
assert.equal(activeDamageTakenModifier(nativeActor), 1,
  'a page key collision cannot create an invalid internal damage_taken modifier');
assert.equal(activeOutgoingDamageModifier(nativeActor), 1,
  'page buff labels cannot create an internal outgoing_damage modifier');
assert.equal(Object.prototype.hasOwnProperty.call(nativeActor, 'effectMemberFieldObservations'), false,
  'source member-state metadata is not forwarded into the Engine input');
for (const sentinel of ['Observed Damage Taken', 'Observed Outgoing Damage', '0.75', '1.25', 'debuff', 'buff']) {
  assert.equal(JSON.stringify(nativeActor).includes(sentinel), false,
    'client effect values are not copied to the native Engine boundary: ' + sentinel);
}

// Engine-created modifiers continue to use the internal effects ledger normally.
const simulatorUnit = { id: 'simulator-owned', effects: [] };
applyTimedModifier(simulatorUnit, 'damage_taken', 0.75, 2, 'synthetic-engine-effect');
applyTimedModifier(simulatorUnit, 'outgoing_damage', 1.25, 2, 'synthetic-engine-effect');
assert.equal(activeDamageTakenModifier(simulatorUnit), 0.75);
assert.equal(activeOutgoingDamageModifier(simulatorUnit), 1.25);
assert.equal(simulatorUnit.effects.length, 2);

// Historical roster fields without an R244 consumer remain outside both the
// normalized display contract and native Engine input. In particular, an
// observed class slug is not substituted for advanced_class_name, a badge is
// not treated as an effect object, and npc_id/damage_dealt are not promoted
// into action-rule fields.
{
  const payload = battlePayload([]);
  const rawUnit = payload.teams.ally.players_by_num['1'];
  Object.assign(rawUnit, {
    advanced_class_name: 'Observed Display Class',
    advanced_class_slug: 'unmapped-class-slug-secret',
    damage_dealt: 987654,
    effect_badge: 'unmapped-effect-badge-secret',
    npc_id: 0,
    future_roster_member: 'unmapped-dynamic-secret'
  });

  const normalizedUnit = normalize(payload);
  assert.equal(normalizedUnit.advancedClassName, 'Observed Display Class');
  for (const field of [
    'advancedClassSlug', 'damageDealt', 'effectBadge', 'npcId',
    'futureRosterMember', 'advanced_class_slug', 'damage_dealt',
    'effect_badge', 'npc_id', 'future_roster_member'
  ]) {
    assert.equal(Object.prototype.hasOwnProperty.call(normalizedUnit, field), false,
      field + ' remains outside the normalized R244 unit contract');
  }

  const nativeInput = buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'viewer-1',
    myBattleSide: 'ally'
  });
  const nativeActor = nativeInput.roster.find(unit => unit.side === 'ally');
  assert.ok(nativeActor);
  assert.equal(nativeActor.class, 'Observed Display Class',
    'the explicit current class-name mapping remains intact');
  assert.deepEqual(nativeActor.effects, []);
  for (const field of [
    'advancedClassSlug', 'damageDealt', 'effectBadge', 'npcId',
    'futureRosterMember', 'advanced_class_slug', 'damage_dealt',
    'effect_badge', 'npc_id', 'future_roster_member', 'isNpc'
  ]) {
    assert.equal(Object.prototype.hasOwnProperty.call(nativeActor, field), false,
      field + ' is not introduced into native Engine input');
  }
  const serialized = JSON.stringify({ normalizedUnit, nativeActor });
  for (const secret of [
    'unmapped-class-slug-secret', '987654',
    'unmapped-effect-badge-secret', 'unmapped-dynamic-secret'
  ]) {
    assert.equal(serialized.includes(secret), false,
      'unmapped roster value must not cross the R244/native boundary: ' + secret);
  }
}

// JSON-compatible but invalid top-level wire shapes remain distinguishable
// from absence/null/empty and never silently become an empty effects list.
for (const malformed of [false, 0, '', {}, 'Poison']) {
  const unit = normalize(battlePayload(malformed));
  assert.equal(unit.effectsFieldPresent, true);
  assert.equal(unit.effectsFieldState, 'malformed_type');
  assert.equal(unit.effects, null);
}

// A malformed array element is rejected rather than converted into a plausible
// status object or silently discarded.
assert.throws(
  () => normalize(battlePayload([null])),
  error => error && error.code === 'GAME_CLIENT_STATE_OBJECT_MISSING'
);


function makeCritCurseTarget() {
  return {
    id: 'curse-target',
    hp: 73,
    alive: true,
    effects: [{ key: 'preexisting', multiplier: 0.9, turns: 2, source: 'fixture' }],
    metadata: { nested: { unchanged: true }, tags: ['keep'] }
  };
}

function assertInvalidCritCurseOptions(options, label) {
  const target = makeCritCurseTarget();
  const before = structuredClone(target);
  assert.throws(() => applyCritCurse(target, options), TypeError, label);
  assert.deepStrictEqual(target, before, label + ' must not mutate the target');
}

// Defaults apply only when penalty properties are absent, preserving the legacy values.
{
  const target = makeCritCurseTarget();
  const result = applyCritCurse(target);
  assert.deepStrictEqual(result, {
    applied: true, chancePenalty: 0.30, damagePenalty: 0.60, turns: 1, source: 'Varkhoryn'
  });
  assert.deepStrictEqual(target.effects.slice(-2), [
    { key: 'crit_chance_add', multiplier: -0.30, turns: 1, source: 'Varkhoryn', applierId: null },
    { key: 'crit_damage_add', multiplier: -0.60, turns: 1, source: 'Varkhoryn', applierId: null }
  ]);
}

// Numeric zero and finite numeric penalties remain valid, including the existing no-upper-bound damage range.
{
  const target = makeCritCurseTarget();
  const result = applyCritCurse(target, { chancePenalty: 0, damagePenalty: 0 });
  assert.equal(result.chancePenalty, 0);
  assert.equal(result.damagePenalty, 0);
  assert.ok(Object.is(target.effects.at(-2).multiplier, -0));
  assert.ok(Object.is(target.effects.at(-1).multiplier, -0));
}
{
  const target = makeCritCurseTarget();
  const result = applyCritCurse(target, {
    chancePenalty: 1, damagePenalty: 1.75, turns: 3, source: 'synthetic-source'
  });
  assert.deepStrictEqual(result, {
    applied: true, chancePenalty: 1, damagePenalty: 1.75, turns: 3, source: 'synthetic-source'
  });
}

// Invalid, coercible and non-finite chance penalties fail before target mutation.
for (const [label, value] of [
  ['boolean true', true], ['boolean false', false], ['numeric string', '0.3'],
  ['empty string', ''], ['null', null], ['own undefined', undefined],
  ['NaN', NaN], ['positive infinity', Infinity], ['negative infinity', -Infinity],
  ['negative', -0.01], ['above one', 1.01], ['object', { value: 0.3 }]
]) {
  assertInvalidCritCurseOptions({ chancePenalty: value }, 'chancePenalty ' + label);
}

// Damage penalty remains finite and nonnegative with no new upper bound.
for (const [label, value] of [
  ['boolean true', true], ['boolean false', false], ['numeric string', '0.6'],
  ['empty string', ''], ['null', null], ['own undefined', undefined],
  ['NaN', NaN], ['positive infinity', Infinity], ['negative infinity', -Infinity],
  ['negative', -0.01], ['object', { value: 0.6 }]
]) {
  assertInvalidCritCurseOptions({ damagePenalty: value }, 'damagePenalty ' + label);
}

// An inherited penalty is not treated as an absent property/default.
{
  const options = Object.assign(Object.create({ chancePenalty: 0.25 }), { damagePenalty: 0.4 });
  assertInvalidCritCurseOptions(options, 'inherited chancePenalty');
}
{
  const options = Object.assign(Object.create({ damagePenalty: 0.4 }), { chancePenalty: 0.25 });
  assertInvalidCritCurseOptions(options, 'inherited damagePenalty');
}

// Accessor properties are rejected by descriptor inspection; getters never execute.
for (const key of ['chancePenalty', 'damagePenalty']) {
  let getterCalls = 0;
  const options = { [key === 'chancePenalty' ? 'damagePenalty' : 'chancePenalty']: 0.2 };
  Object.defineProperty(options, key, {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return 0.2; }
  });
  assertInvalidCritCurseOptions(options, 'accessor ' + key);
  assert.equal(getterCalls, 0, key + ' getter must not execute');
}

// Invalid duration is also rejected before the first modifier changes the target.
for (const turns of [0, -1, 1.5, NaN, Infinity, '2']) {
  assertInvalidCritCurseOptions({ chancePenalty: 0.2, damagePenalty: 0.4, turns },
    'invalid turns ' + String(turns));
}

console.log('R244 effects field-state preservation passed');
