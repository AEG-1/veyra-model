'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const {
  extractLiveCombatStatObservationsResearch246,
  ACTOR_ATTACK_FIELDS,
  TARGET_DEFENSE_FIELDS,
  EXCHANGE_FIELDS
} = require('../runtime/adapters/live_combat_stat_observation.js');

// These are the exact 43 named historical formula leaves that overlap the
// R246 actor-attack, target-defense and exchange observation maps. This test
// proves field projection only; it does not assert historical arithmetic.
const HISTORICAL_FIELDS = [
  "attack_core_base",
  "attack_core_before_live_buffs",
  "attack_core_legacy_bonus",
  "attack_slot_buff_pct",
  "attack_skill_buff_pct",
  "attack_live_bonus",
  "attack_core_effective",
  "equipment_attack_base",
  "equipment_attack_legacy_bonus",
  "equipment_attack",
  "pet_attack_raw_total",
  "pet_attack_base",
  "pet_attack_legacy_bonus_raw",
  "pet_attack_contribution_base",
  "pet_attack_contribution_legacy_bonus",
  "pet_attack_contribution",
  "defense_core_base",
  "defense_core_before_live_buffs",
  "defense_core_legacy_bonus",
  "defense_slot_buff_pct",
  "defense_skill_buff_pct",
  "defense_live_bonus",
  "defense_core_effective",
  "equipment_defense_base",
  "equipment_defense_legacy_bonus",
  "equipment_defense",
  "pet_defense_raw_total",
  "pet_defense_base",
  "pet_defense_legacy_bonus_raw",
  "pet_defense_contribution_base",
  "pet_defense_contribution_legacy_bonus",
  "pet_defense_contribution",
  "exchange_attacker_score",
  "exchange_defender_score",
  "exchange_advantage_score",
  "exchange_winner",
  "score_attacker_attack_core",
  "score_attacker_equipment_attack",
  "score_defender_defense_core",
  "score_defender_equipment_defense",
  "exchange_target_damage_base",
  "exchange_self_damage_base",
  "advanced_damage_base_to_target"
];

function flattenMap(mapping, prefix = '') {
  const out = [];
  for (const [key, value] of Object.entries(mapping)) {
    if (typeof value === 'string') out.push(value);
    else out.push(...flattenMap(value, prefix ? `${prefix}.${key}` : key));
  }
  return out;
}

const mappedFields = [
  ...flattenMap(ACTOR_ATTACK_FIELDS),
  ...flattenMap(TARGET_DEFENSE_FIELDS),
  ...flattenMap(EXCHANGE_FIELDS)
].sort();
assert.deepEqual(mappedFields, [...HISTORICAL_FIELDS].sort(),
  'the R246 projection map must match this bounded 43-path historical slice exactly');

function makePayload(formula, kind = 'attack') {
  return {
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: 1,
    new_logs: [{
      id: 1,
      datetime: 'synthetic-clock-unverified',
      details: {
        kind,
        formula,
        actor: { key: 'synthetic-actor', side: 'ally', name: 'actor' },
        target: { key: 'synthetic-target', side: 'enemy', name: 'target' },
        skill: { name: 'Synthetic Attack' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

// Structural unit identity is also a descriptor-atomic source read. An own
// getter is rejected without execution, so no untrusted value becomes an actor key.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  let getterCalls = 0;
  const getter = () => { getterCalls += 1; return 'forged-actor'; };
  Object.defineProperty(raw, 'key', {
    configurable: true, enumerable: true, get: getter
  });
  const before = Object.getOwnPropertyDescriptor(raw, 'key');
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_UNIT_KEY_INVALID');
  assert.equal(getterCalls, 0);
  assert.deepEqual(Object.getOwnPropertyDescriptor(raw, 'key'), before);
}

// An inherited structural key is not actor identity. Prototype getters remain
// inert and the roster row fails closed before any actor can be constructed.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  delete raw.key;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(raw));
  Object.defineProperty(prototype, 'key', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 'inherited-forged-actor'; }
  });
  Object.setPrototypeOf(raw, prototype);
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_UNIT_KEY_INVALID');
  assert.equal(getterCalls, 0);
  assert.equal(Object.hasOwn(raw, 'key'), false);
}

// A changing Proxy key descriptor is sampled once. The exact captured value
// supplies both the actor identity and subsequent source binding; the ordinary
// property getter path is never consulted.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  const before = Object.getOwnPropertyDescriptor(raw, 'key');
  let descriptorReads = 0;
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    get(target, property, receiver) {
      if (property === 'key') throw new Error('raw roster key getter path must not be used');
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'key') {
        descriptorReads += 1;
        return {
          configurable: true, enumerable: true, writable: true,
          value: descriptorReads === 1 ? 'synthetic-actor' : 'proxy-swapped-actor'
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const actor = batch.rosterState.find(row => row.side === 'ally');
  assert.equal(descriptorReads, 1);
  assert.equal(actor.unitKey, 'synthetic-actor');
  assert.equal(actor.unitKeyFieldState, 'nonempty_string');
  assert.equal(actor.matchId, batch.matchId);
  assert.equal(raw.key, 'synthetic-actor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(raw, 'key'), before);
}

// Current combat-stat source state/value must come from one own descriptor
// snapshot. Accessors are represented as unknown without invoking the getter.
{
  const source = makePayload({});
  const unit = source.teams.ally.players_by_num['1'];
  const before = structuredClone(source);
  let getterCalls = 0;
  function capturedGetter() { getterCalls += 1; return 0; }
  Object.defineProperty(unit, 'attack_core_effective', {
    configurable: true, enumerable: true, get: capturedGetter
  });
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const actor = batch.rosterState.find(row => row.unitKey === 'synthetic-actor');
  assert.equal(getterCalls, 0, 'the direct-stat getter must never execute');
  assert.equal(actor.combatStatFieldStates.attack_core_effective, 'accessor');
  assert.ok(actor.combatStatFieldsPresent.includes('attack_core_effective'));
  assert.equal(Object.hasOwn(actor.combatStatValues, 'attack_core_effective'), true);
  assert.equal(actor.combatStatValues.attack_core_effective, undefined);
  assert.deepEqual(source.teams.ally.players_by_num['1'].key,
    before.teams.ally.players_by_num['1'].key);
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(unit, 'attack_core_effective'),
    { configurable: true, enumerable: true, get: capturedGetter, set: undefined });
  assert.deepEqual(
    Object.keys(source.teams.ally.players_by_num['1']).filter(key => key !== 'attack_core_effective').sort(),
    Object.keys(before.teams.ally.players_by_num['1']).sort());
}

// Captured object-valued public fields preserve empty/nonempty knownness.
{
  const source = makePayload({});
  source.teams.ally.players_by_num['1'].advanced_resource = {};
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const actor = batch.rosterState.find(row => row.unitKey === 'synthetic-actor');
  assert.equal(actor.fieldStates.advancedResource, 'empty_object');
  assert.deepEqual(actor.fields.advancedResource, {});
}

// Public roster fields are also descriptor snapshots. Own and inherited getters
// are never called, and the state/value pair comes from one descriptor read.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(raw));
  Object.defineProperty(prototype, 'role', {
    enumerable: true,
    get() { getterCalls += 1; return 'inherited-role'; }
  });
  Object.setPrototypeOf(raw, prototype);
  Object.defineProperty(raw, 'hp', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 77; }
  });
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const actor = batch.rosterState.find(row => row.unitKey === 'synthetic-actor');
  assert.equal(getterCalls, 0);
  assert.equal(actor.fieldStates.role, 'inherited');
  assert.equal(Object.hasOwn(actor.fields, 'role'), false);
  assert.equal(actor.fieldStates.hp, 'accessor');
  assert.equal(Object.hasOwn(actor.fields, 'hp'), false);
}

// A changing descriptor for a public field is sampled once; there is no second
// read through rawUnit[field] that can pair a different value with its state.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  let descriptorReads = 0;
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    get(target, property, receiver) {
      if (property === 'hp' || property === 'tokens') {
        throw new Error('public field getter path must not be used');
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'hp') {
        descriptorReads += 1;
        return {
          configurable: true, enumerable: true, writable: true,
          value: descriptorReads === 1 ? 88 : 999
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const actor = batch.rosterState.find(row => row.unitKey === 'synthetic-actor');
  assert.equal(descriptorReads, 1);
  assert.equal(actor.fieldStates.hp, 'number_positive');
  assert.equal(actor.fields.hp, 88);
}

// Token field state and values share the public-field descriptor snapshot.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  let descriptorReads = 0;
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'tokens') {
        descriptorReads += 1;
        return {
          configurable: true, enumerable: true, writable: true,
          value: descriptorReads === 1 ? 0 : 12
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const actor = batch.rosterState.find(row => row.unitKey === 'synthetic-actor');
  assert.equal(descriptorReads, 1);
  assert.equal(actor.tokenFieldStates.tokens, 'number_zero');
  assert.equal(actor.fields.tokens, 0);
}

// A changing Proxy descriptor is sampled exactly once; source state and value
// derive from the same captured data property.
{
  const source = makePayload({});
  const row = source.teams.ally.players_by_num['1'];
  const before = structuredClone(row);
  let descriptorReads = 0;
  source.teams.ally.players_by_num['1'] = new Proxy(row, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'attack_core_effective') {
        descriptorReads += 1;
        return { configurable: true, enumerable: true, writable: true,
          value: descriptorReads === 1 ? 0 : 999 };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const actor = batch.rosterState.find(unit => unit.unitKey === 'synthetic-actor');
  assert.equal(descriptorReads, 1);
  assert.ok(actor.combatStatFieldsPresent.includes('attack_core_effective'));
  assert.equal(actor.combatStatFieldStates.attack_core_effective, 'number_zero');
  assert.equal(actor.combatStatValues.attack_core_effective, 0);
  assert.deepEqual(row, before);
  assert.equal(Object.hasOwn(row, 'attack_core_effective'), false);
}

// One row snapshot binds structural identity, public HP/tokens, statuses and
// combat stats even when a hostile prototype trap mutates the raw row after the
// own-descriptor map has been captured. No projection may mix pre/post values.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  Object.assign(raw, {
    hp: 88, tokens: 0, tokens_max: 40, attack_core_effective: 135,
    effects: [{ key: 'poison', kind: 'debuff', turns: 2 }]
  });
  const originalPrototype = Object.getPrototypeOf(raw);
  const descriptorReads = Object.create(null);
  let prototypeReads = 0;
  const tracked = ['key', 'hp', 'tokens', 'tokens_max', 'attack_core_effective', 'effects'];
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    getOwnPropertyDescriptor(target, property) {
      if (tracked.includes(property)) {
        descriptorReads[property] = (descriptorReads[property] || 0) + 1;
      }
      if (property === 'key') {
        // Prove every other tracked row field was captured before this
        // successful key descriptor trap can mutate the backing row.
        assert.ok(tracked.filter(field => field !== 'key')
          .every(field => descriptorReads[field] === 1));
        target.hp = 777;
        target.tokens = 11;
        target.tokens_max = 90;
        target.attack_core_effective = 777;
        target.effects[0].turns = 8;
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
    getPrototypeOf(target) {
      prototypeReads += 1;
      // Prototype inspection occurs after the complete own-descriptor pass.
      target.key = 'mutated-actor';
      target.hp = 999;
      target.tokens = 12;
      target.tokens_max = 80;
      target.attack_core_effective = 999;
      target.effects[0].turns = 9;
      return Reflect.getPrototypeOf(target);
    }
  });

  const batch = extractLiveCombatStatObservationsResearch246(source);
  const actor = batch.rosterState.find(row => row.side === 'ally');
  assert.equal(prototypeReads, 1);
  for (const field of tracked) {
    assert.equal(descriptorReads[field], 1, field + ' must be captured exactly once per row');
  }
  assert.equal(actor.unitKey, 'synthetic-actor');
  assert.equal(actor.fields.hp, 88);
  assert.equal(actor.fieldStates.hp, 'number_positive');
  assert.equal(actor.fields.tokens, 0);
  assert.equal(actor.tokenFieldStates.tokens, 'number_zero');
  assert.equal(actor.fields.tokensMax, 40);
  assert.equal(actor.tokenFieldStates.tokensMax, 'number_positive');
  assert.equal(actor.combatStatValues.attack_core_effective, 135);
  assert.equal(actor.combatStatFieldStates.attack_core_effective, 'number_positive');
  assert.equal(actor.fieldStates.effects, 'nonempty_array');
  assert.equal(Object.hasOwn(actor.fields, 'effects'), false,
    'raw nested effects must be withheld for the R244 sanitized sidecar');
  assert.equal(raw.key, 'mutated-actor');
  assert.equal(raw.hp, 999);
  assert.equal(raw.tokens, 12);
  assert.equal(raw.attack_core_effective, 999);
  assert.equal(raw.effects[0].turns, 9);
}

// A descriptor trap that cannot provide the row-wide descriptor snapshot fails
// closed before a forged or partially captured actor can escape.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'key') throw new Error('hostile key descriptor trap');
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_UNIT_KEY_INVALID');
}

// Missing, null, zero and malformed direct-stat values remain distinct.
{
  const source = makePayload({});
  const ally = source.teams.ally.players_by_num['1'];
  const enemy = source.teams.enemy.players_by_num['1'];
  ally.attack_core_effective = 0;
  enemy.attack_core_effective = null;
  enemy.equipment_attack = '0';
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const rows = new Map(batch.rosterState.map(unit => [unit.unitKey, unit]));
  assert.equal(rows.get('synthetic-actor').combatStatFieldStates.attack_core_effective, 'number_zero');
  assert.equal(rows.get('synthetic-target').combatStatFieldStates.attack_core_effective, 'null');
  assert.equal(rows.get('synthetic-target').combatStatFieldStates.equipment_attack, 'nonempty_string');
  assert.equal(rows.get('synthetic-target').combatStatFieldStates.pet_defense_contribution, 'absent');
}

// Current roster token values retain match/cursor/turn/side context and
// distinguish absent, null, explicit zero and positive values without
// inferring token debits or gains between observations.
{
  const tokenPayload = makePayload({});
  const allyRows = tokenPayload.teams.ally.players_by_num;
  Object.assign(allyRows['1'], { tokens: 40, tokens_max: 40 });
  allyRows['2'] = { key: 'synthetic-ally-null', tokens: null };
  allyRows['3'] = { key: 'synthetic-ally-zero', tokens: 0, tokens_max: 0 };
  tokenPayload.teams.enemy.players_by_num['1'].tokens = '40';
  tokenPayload.teams.enemy.players_by_num['1'].tokens_max = '40';

  const tokenBatch = extractLiveCombatStatObservationsResearch246(tokenPayload);
  assert.equal(tokenBatch.schemaVersion, '1.3.0');
  const byKey = new Map(tokenBatch.rosterState.map(unit => [unit.unitKey, unit]));
  const positive = byKey.get('synthetic-actor');
  assert.deepEqual({
    matchId: positive.matchId,
    observedAtLogId: positive.observedAtLogId,
    turnNo: positive.turnNo,
    source: positive.source,
    observationKind: positive.observationKind,
    side: positive.side,
    slot: positive.slot
  }, {
    matchId: 90210,
    observedAtLogId: 1,
    turnNo: 17,
    source: 'pvp_battle_state.php',
    observationKind: 'current_roster_display_snapshot',
    side: 'ally',
    slot: '1'
  }, 'token observation retains exact response source and match/cursor/turn/side scope');
  assert.deepEqual(positive.tokenFieldStates, {
    tokens: 'number_positive',
    tokensMax: 'number_positive'
  });
  assert.equal(positive.fields.tokens, 40);
  assert.equal(positive.fields.tokensMax, 40);

  const nullRow = byKey.get('synthetic-ally-null');
  assert.deepEqual(nullRow.tokenFieldStates, {
    tokens: 'null',
    tokensMax: 'absent'
  });
  assert.equal(Object.hasOwn(nullRow.fields, 'tokens'), true);
  assert.equal(nullRow.fields.tokens, null);
  assert.equal(Object.hasOwn(nullRow.fields, 'tokensMax'), false);

  const zeroRow = byKey.get('synthetic-ally-zero');
  assert.deepEqual(zeroRow.tokenFieldStates, {
    tokens: 'number_zero',
    tokensMax: 'number_zero'
  });
  assert.equal(zeroRow.fields.tokens, 0);
  assert.equal(zeroRow.fields.tokensMax, 0);

  const numericStringRow = byKey.get('synthetic-target');
  assert.deepEqual(numericStringRow.tokenFieldStates, {
    tokens: 'nonempty_string',
    tokensMax: 'nonempty_string'
  }, 'wire numeric strings are not silently relabeled as numeric JSON values');
  assert.equal(numericStringRow.fields.tokens, '40');
  assert.equal(numericStringRow.fields.tokensMax, '40');

  assert.equal(tokenBatch.rosterState.every(unit =>
    Object.hasOwn(unit, 'matchId')
    && Object.hasOwn(unit, 'observedAtLogId')
    && Object.hasOwn(unit, 'turnNo')
    && Object.hasOwn(unit, 'side')
    && Object.hasOwn(unit, 'tokenFieldStates')
  ), true, 'every roster row retains same-response token field provenance');
}

// Current poison/bleed state is a same-response observation, not an
// inferred default. Only own data descriptors are read; inherited values and
// accessors are classified without invoking getters.
{
  const statusPayload = makePayload({});
  const ally = statusPayload.teams.ally.players_by_num['1'];
  Object.defineProperties(ally, {
    poisonTurns: { value: 0, enumerable: true },
    poisoned: { value: false, enumerable: true },
    bleedStacks: { value: 2, enumerable: true },
    bleedTurns: { value: 3, enumerable: true }
  });

  const enemy = statusPayload.teams.enemy.players_by_num['1'];
  const prototype = Object.create(Object.getPrototypeOf(enemy));
  Object.defineProperty(prototype, 'poisoned', { value: true, enumerable: true });
  Object.setPrototypeOf(enemy, prototype);
  let getterCalls = 0;
  Object.defineProperty(enemy, 'poisonTurns', {
    enumerable: true,
    get() { getterCalls += 1; return 8; }
  });
  Object.defineProperty(enemy, 'bleedStacks', { value: '4', enumerable: true });

  const batch = extractLiveCombatStatObservationsResearch246(statusPayload);
  const byKey = new Map(batch.rosterState.map(row => [row.unitKey, row]));
  const allyStatus = byKey.get('synthetic-actor').statusObservations;
  assert.deepEqual(allyStatus.map(row => row.field),
    ['poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns']);
  assert.deepEqual(allyStatus.map(row => row.value), [0, false, 2, 3]);
  assert.deepEqual(allyStatus.map(row => row.knownness), [
    'observed_numeric_zero', 'observed_boolean_false',
    'observed_numeric_positive', 'observed_numeric_positive'
  ]);
  assert.deepEqual(allyStatus.map(row => row.sourceFieldState), [
    'number_zero', 'boolean_false', 'number_positive', 'number_positive'
  ]);
  assert.ok(allyStatus.every(row => row.matchId === 90210
    && row.turnNo === 17 && row.observedAtLogId === 1
    && row.temporalScope === 'current_same_response_roster'
    && row.evidenceClass === 'observed_context'
    && row.sourcePath === 'teams.ally.players_by_num.1.' + row.field));

  const enemyStatus = byKey.get('synthetic-target').statusObservations;
  const statusByField = new Map(enemyStatus.map(row => [row.field, row]));
  assert.equal(enemyStatus.length, 4, 'every roster unit receives all four status rows, including absent fields');
  assert.ok(enemyStatus.every(row => row.matchId === 90210
    && row.turnNo === 17 && row.observedAtLogId === 1
    && row.temporalScope === 'current_same_response_roster'
    && row.sourcePath === 'teams.enemy.players_by_num.1.' + row.field));
  assert.deepEqual(enemyStatus.map(row => row.sourceFieldState), [
    'accessor', 'inherited', 'nonempty_string', 'absent'
  ]);
  assert.equal(statusByField.get('poisonTurns').knownness, 'accessor');
  assert.equal(statusByField.get('poisonTurns').value, null);
  assert.equal(statusByField.get('poisoned').knownness, 'inherited');
  assert.equal(statusByField.get('poisoned').value, null);
  assert.equal(statusByField.get('bleedStacks').knownness, 'malformed_numeric_value');
  assert.equal(statusByField.get('bleedStacks').value, null);
  assert.equal(statusByField.get('bleedTurns').knownness, 'absent');
  assert.ok(enemyStatus.every(row => row.evidenceClass === 'unknown'));
  assert.equal(getterCalls, 0, 'R246 must not invoke status accessors while observing current roster state');

  const reflectionPayload = makePayload({});
  const raw = reflectionPayload.teams.enemy.players_by_num['1'];
  reflectionPayload.teams.enemy.players_by_num['1'] = new Proxy(raw, {
    get(target, property, receiver) { return Reflect.get(target, property, receiver); },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'bleedTurns') throw new Error('synthetic descriptor denial');
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  const reflectionBatch = extractLiveCombatStatObservationsResearch246(reflectionPayload);
  const reflectionEnemy = reflectionBatch.rosterState.find(row => row.unitKey === 'synthetic-target');
  assert.equal(reflectionEnemy.statusObservations.find(row => row.field === 'bleedTurns').knownness,
    'reflection_error');
}

// Turn source evidence must remain an actual JSON number. Coercible
// booleans/null/blank strings/arrays/objects are malformed turn state and
// cannot become reconciliation authority.
{
  const valid = makePayload({});
  assert.equal(extractLiveCombatStatObservationsResearch246(valid).turnNo, 17);
  for (const invalidTurnNo of [
    true, false, null, undefined, '', ' ', '17', '17.0', ' 17', 17.5,
    [], {}, NaN, Infinity, -1
  ]) {
    const payload = makePayload({});
    payload.match.turn_no = invalidTurnNo;
    assert.throws(
      () => extractLiveCombatStatObservationsResearch246(payload),
      error => error?.code === 'R246_INTEGER_INVALID',
      `R246 must reject malformed raw match.turn_no: ${String(invalidTurnNo)}`
    );
  }
}

const formula = Object.fromEntries(HISTORICAL_FIELDS.map((field, index) => [
  field,
  field === 'exchange_winner' ? 'synthetic-opaque-winner-marker' : 1001 + index
]));
formula.unmapped_synthetic_marker = 'retained-without-projection';
const payload = makePayload(formula);
const before = structuredClone(payload);
const batch = extractLiveCombatStatObservationsResearch246(payload);
assert.equal(batch.attackObservations.length, 1);
const [observation] = batch.attackObservations;
assert.equal(observation.observationKind, 'attack_exchange_formula_snapshot');
assert.equal(observation.temporalScope, 'this_exchange_only');
assert.equal(observation.currentStatsPromotion,
  'forbidden_without_newer_observation_or_explicit_state_rule');
assert.deepEqual(observation.formulaFieldsPresent, Object.keys(formula));
assert.deepEqual(observation.rawFormula, formula);
assert.equal(observation.actorCombatStats.attack.core.base, formula.attack_core_base);
assert.equal(observation.actorCombatStats.attack.core.beforeLiveBuffs, formula.attack_core_before_live_buffs);
assert.equal(observation.actorCombatStats.attack.core.legacyBonus, formula.attack_core_legacy_bonus);
assert.equal(observation.actorCombatStats.attack.core.slotBuffPct, formula.attack_slot_buff_pct);
assert.equal(observation.actorCombatStats.attack.core.skillBuffPct, formula.attack_skill_buff_pct);
assert.equal(observation.actorCombatStats.attack.core.liveBonus, formula.attack_live_bonus);
assert.equal(observation.actorCombatStats.attack.core.effective, formula.attack_core_effective);
assert.equal(observation.actorCombatStats.attack.equipment.base, formula.equipment_attack_base);
assert.equal(observation.actorCombatStats.attack.equipment.legacyBonus, formula.equipment_attack_legacy_bonus);
assert.equal(observation.actorCombatStats.attack.equipment.effective, formula.equipment_attack);
assert.equal(observation.actorCombatStats.attack.pet.rawTotal, formula.pet_attack_raw_total);
assert.equal(observation.actorCombatStats.attack.pet.base, formula.pet_attack_base);
assert.equal(observation.actorCombatStats.attack.pet.legacyBonusRaw, formula.pet_attack_legacy_bonus_raw);
assert.equal(observation.actorCombatStats.attack.pet.contributionBase, formula.pet_attack_contribution_base);
assert.equal(observation.actorCombatStats.attack.pet.contributionLegacyBonus, formula.pet_attack_contribution_legacy_bonus);
assert.equal(observation.actorCombatStats.attack.pet.contribution, formula.pet_attack_contribution);
assert.deepEqual(observation.actorCombatStats.defense, {},
  'six actor-defense/target-attack adapter candidates are not in this historical 192-path slice');
assert.deepEqual(observation.targetCombatStats.attack, {},
  'the target-attack projection is separate from this actor-attack/target-defense slice');
assert.equal(observation.targetCombatStats.defense.core.base, formula.defense_core_base);
assert.equal(observation.targetCombatStats.defense.core.beforeLiveBuffs, formula.defense_core_before_live_buffs);
assert.equal(observation.targetCombatStats.defense.core.legacyBonus, formula.defense_core_legacy_bonus);
assert.equal(observation.targetCombatStats.defense.core.slotBuffPct, formula.defense_slot_buff_pct);
assert.equal(observation.targetCombatStats.defense.core.skillBuffPct, formula.defense_skill_buff_pct);
assert.equal(observation.targetCombatStats.defense.core.liveBonus, formula.defense_live_bonus);
assert.equal(observation.targetCombatStats.defense.core.effective, formula.defense_core_effective);
assert.equal(observation.targetCombatStats.defense.equipment.base, formula.equipment_defense_base);
assert.equal(observation.targetCombatStats.defense.equipment.legacyBonus, formula.equipment_defense_legacy_bonus);
assert.equal(observation.targetCombatStats.defense.equipment.effective, formula.equipment_defense);
assert.equal(observation.targetCombatStats.defense.pet.rawTotal, formula.pet_defense_raw_total);
assert.equal(observation.targetCombatStats.defense.pet.base, formula.pet_defense_base);
assert.equal(observation.targetCombatStats.defense.pet.legacyBonusRaw, formula.pet_defense_legacy_bonus_raw);
assert.equal(observation.targetCombatStats.defense.pet.contributionBase, formula.pet_defense_contribution_base);
assert.equal(observation.targetCombatStats.defense.pet.contributionLegacyBonus, formula.pet_defense_contribution_legacy_bonus);
assert.equal(observation.targetCombatStats.defense.pet.contribution, formula.pet_defense_contribution);
assert.deepEqual(observation.exchange, {
  attackerScore: formula.exchange_attacker_score,
  defenderScore: formula.exchange_defender_score,
  advantage: formula.exchange_advantage_score,
  winner: formula.exchange_winner,
  attackerCoreUsed: formula.score_attacker_attack_core,
  attackerEquipmentUsed: formula.score_attacker_equipment_attack,
  defenderCoreUsed: formula.score_defender_defense_core,
  defenderEquipmentUsed: formula.score_defender_equipment_defense,
  targetDamageBase: formula.exchange_target_damage_base,
  selfDamageBase: formula.exchange_self_damage_base,
  advancedDamageBaseToTarget: formula.advanced_damage_base_to_target
});
assert.deepEqual(payload, before, 'observation must not mutate the source response');

// Historical path/type accounting records details.skill.is_support_followup as
// numeric zero in every observed occurrence, not a JSON boolean. R246 is an
// observation adapter: preserve the source value exactly and never coerce it
// into a support-eligibility flag. Keep the original raw-details own-property
// state available alongside the convenience projection.
const supportFollowupCases = [
  { label: 'numeric zero', present: true, value: 0 },
  { label: 'boolean false', present: true, value: false },
  { label: 'null', present: true, value: null },
  { label: 'positive number', present: true, value: 2 },
  { label: 'numeric string', present: true, value: '0' },
  { label: 'absent', present: false }
];
for (const entry of supportFollowupCases) {
  const sourcePayload = makePayload(formula);
  const sourceSkill = sourcePayload.new_logs[0].details.skill;
  if (entry.present) sourceSkill.is_support_followup = entry.value;
  const sourceBefore = structuredClone(sourcePayload);
  const result = extractLiveCombatStatObservationsResearch246(sourcePayload);
  assert.equal(result.attackObservations.length, 1, entry.label + ' attack observation');
  const projectedSkill = result.attackObservations[0].skill;
  assert.equal(projectedSkill.isSupportFollowup, entry.present ? entry.value : undefined,
    entry.label + ' exact projected value');
  assert.equal(typeof projectedSkill.isSupportFollowup,
    entry.present ? typeof entry.value : 'undefined',
    entry.label + ' projected JavaScript type');

  const rawSkill = result.logRows[0].rawDetails.skill;
  assert.equal(Object.prototype.hasOwnProperty.call(rawSkill, 'is_support_followup'), entry.present,
    entry.label + ' raw-details own-property presence');
  if (entry.present) {
    assert.equal(rawSkill.is_support_followup, entry.value,
      entry.label + ' raw-details value');
    assert.equal(typeof rawSkill.is_support_followup, typeof entry.value,
      entry.label + ' raw-details source type');
  }
  assert.deepEqual(sourcePayload, sourceBefore, entry.label + ' source payload remains immutable');
}


const partialFormula = {
  attack_core_base: 0,
  attack_core_effective: null,
  exchange_winner: 'opaque-but-present',
  unmapped_synthetic_marker: 0
};
const partialObservation = extractLiveCombatStatObservationsResearch246(makePayload(partialFormula))
  .attackObservations[0];
assert.deepEqual(partialObservation.actorCombatStats.attack.core, {
  base: 0,
  effective: null
}, 'explicit zero/null must survive and absent fields must remain absent');
assert.deepEqual(partialObservation.targetCombatStats, { attack: {}, defense: {} });
assert.deepEqual(partialObservation.exchange, { winner: 'opaque-but-present' });
assert.deepEqual(partialObservation.formulaFieldsPresent, Object.keys(partialFormula));

// The ten later damage-stage snapshots are not in the explicit 43-field
// map, but R246 must still retain them as raw attack-formula evidence.
const HISTORICAL_POST_MULTIPLIER_STAGE_FIELDS = [
  'after_outgoing_target_damage',
  'after_outgoing_self_damage',
  'after_power_slash_target_damage',
  'after_power_slash_self_damage',
  'after_turn_bonus_target_damage',
  'after_turn_bonus_self_damage',
  'after_global_multiplier_target_damage',
  'after_global_multiplier_self_damage',
  'after_exchange_buff_target_damage',
  'after_exchange_buff_self_damage'
];
const stageSnapshotFormula = Object.fromEntries(
  HISTORICAL_POST_MULTIPLIER_STAGE_FIELDS.map((field, index) => [field, index + 1])
);
const stageSnapshotBatch = extractLiveCombatStatObservationsResearch246(
  makePayload(stageSnapshotFormula)
);
assert.equal(stageSnapshotBatch.attackObservations.length, 1);
assert.deepEqual(stageSnapshotBatch.attackObservations[0].rawFormula, stageSnapshotFormula,
  'all ten later-stage source paths remain available in rawFormula');
assert.deepEqual(stageSnapshotBatch.attackObservations[0].formulaFieldsPresent,
  HISTORICAL_POST_MULTIPLIER_STAGE_FIELDS,
  'the raw presence manifest retains every later-stage source key without inventing a projection');
const nonAttackStageBatch = extractLiveCombatStatObservationsResearch246(
  makePayload(stageSnapshotFormula, 'status')
);
assert.equal(nonAttackStageBatch.attackObservations.length, 0);
assert.deepEqual(nonAttackStageBatch.logRows[0].rawDetails.formula, stageSnapshotFormula,
  'non-attack stage formulas remain generic event observations');

const nonAttackBatch = extractLiveCombatStatObservationsResearch246(makePayload(formula, 'status'));
assert.equal(nonAttackBatch.attackObservations.length, 0,
  'the 43-field attack projection is not applied to status/passive/support events');
assert.equal(nonAttackBatch.logRows[0].hasFormula, true);
assert.equal(nonAttackBatch.effectObservations[0].formula.attack_core_base, formula.attack_core_base,
  'non-attack formula data remains an event observation without attack/exchange interpretation');

// Duration aliases are independent source observations. An explicitly
// present null/undefined/zero/malformed primary value must not be collapsed
// into a positive alias, and simultaneous fields must not acquire an invented
// precedence rule.
{
  function observeDuration(formula) {
    const batch = extractLiveCombatStatObservationsResearch246(makePayload(formula, 'status'));
    assert.equal(batch.effectObservations.length, 1);
    return batch.effectObservations[0];
  }

  const absent = observeDuration({});
  assert.equal(absent.durationFullTurns, null);
  assert.deepEqual(absent.durationFullTurnsSource, {
    status: 'absent',
    field: null,
    fieldState: null,
    fieldStates: {
      duration_full_turns: 'absent',
      duration_turns: 'absent'
    },
    value: null
  });

  const primary = observeDuration({ duration_full_turns: 3 });
  assert.equal(primary.durationFullTurns, 3);
  assert.deepEqual(primary.durationFullTurnsSource, {
    status: 'single_field',
    field: 'duration_full_turns',
    fieldState: 'number_positive',
    fieldStates: {
      duration_full_turns: 'number_positive',
      duration_turns: 'absent'
    },
    value: 3
  });

  const alias = observeDuration({ duration_turns: 2 });
  assert.equal(alias.durationFullTurns, 2);
  assert.deepEqual(alias.durationFullTurnsSource, {
    status: 'single_field',
    field: 'duration_turns',
    fieldState: 'number_positive',
    fieldStates: {
      duration_full_turns: 'absent',
      duration_turns: 'number_positive'
    },
    value: 2
  });

  const ambiguousCases = [
    {
      formula: { duration_full_turns: null, duration_turns: 3 },
      states: { duration_full_turns: 'null', duration_turns: 'number_positive' }
    },
    {
      formula: { duration_full_turns: undefined, duration_turns: 3 },
      states: { duration_full_turns: 'undefined', duration_turns: 'number_positive' }
    },
    {
      formula: { duration_full_turns: 0, duration_turns: 3 },
      states: { duration_full_turns: 'number_zero', duration_turns: 'number_positive' }
    },
    {
      formula: { duration_full_turns: 'malformed', duration_turns: 3 },
      states: { duration_full_turns: 'nonempty_string', duration_turns: 'number_positive' }
    },
    {
      formula: { duration_full_turns: 3, duration_turns: 2 },
      states: { duration_full_turns: 'number_positive', duration_turns: 'number_positive' }
    },
    {
      formula: { duration_full_turns: 3, duration_turns: 3 },
      states: { duration_full_turns: 'number_positive', duration_turns: 'number_positive' }
    }
  ];

  for (const { formula, states } of ambiguousCases) {
    const observation = observeDuration(formula);
    assert.equal(observation.durationFullTurnsSource.status, 'ambiguous_multiple_fields');
    assert.equal(observation.durationFullTurnsSource.field, null);
    assert.equal(observation.durationFullTurnsSource.fieldState, null);
    assert.deepEqual(observation.durationFullTurnsSource.fieldStates, states);
    assert.equal(observation.durationFullTurns, null,
      'ambiguous aliases must not expose a resolved positive duration to consumers');
    assert.equal(Number.isSafeInteger(observation.durationFullTurns), false,
      'the Poison hypothesis consumer must fail closed on ambiguous duration aliases');
    assert.deepEqual(observation.formula, formula,
      'the original formula preserves both raw wire fields for later evidence review');
  }

  const zeroOnly = observeDuration({ duration_full_turns: 0 });
  assert.equal(zeroOnly.durationFullTurnsSource.status, 'single_field');
  assert.equal(zeroOnly.durationFullTurnsSource.fieldState, 'number_zero');
  assert.equal(zeroOnly.durationFullTurns, 0);

  const malformedOnly = observeDuration({ duration_turns: '3' });
  assert.equal(malformedOnly.durationFullTurnsSource.status, 'single_field');
  assert.equal(malformedOnly.durationFullTurnsSource.fieldState, 'nonempty_string');
  assert.equal(malformedOnly.durationFullTurns, '3');
}

// Event identity uses the same explicit source-state discipline as duration:
// a null/malformed primary key cannot silently fall through to another alias.
{
  function observeEffect(formula) {
    const batch = extractLiveCombatStatObservationsResearch246(makePayload(formula, 'status'));
    assert.equal(batch.effectObservations.length, 1);
    return batch.effectObservations[0];
  }

  const absent = observeEffect({});
  assert.equal(absent.effect, null);
  assert.deepEqual(absent.effectSource, {
    status: 'absent',
    field: null,
    fieldState: null,
    fieldStates: {
      effect: 'absent',
      curse: 'absent',
      status: 'absent'
    },
    value: null
  });

  for (const [field, state] of [
    ['effect', 'Poison'],
    ['curse', 'Poison'],
    ['status', 'Poison']
  ]) {
    const observation = observeEffect({ [field]: state });
    assert.equal(observation.effect, 'Poison');
    assert.deepEqual(observation.effectSource, {
      status: 'single_field',
      field,
      fieldState: 'nonempty_string',
      fieldStates: {
        effect: field === 'effect' ? 'nonempty_string' : 'absent',
        curse: field === 'curse' ? 'nonempty_string' : 'absent',
        status: field === 'status' ? 'nonempty_string' : 'absent'
      },
      value: 'Poison'
    });
  }

  const ambiguousEffectCases = [
    {
      formula: { effect: null, curse: 'Poison' },
      states: { effect: 'null', curse: 'nonempty_string', status: 'absent' }
    },
    {
      formula: { effect: 'Poison', curse: 'Poison' },
      states: { effect: 'nonempty_string', curse: 'nonempty_string', status: 'absent' }
    },
    {
      formula: { effect: 'Poison', status: 'Burn' },
      states: { effect: 'nonempty_string', curse: 'absent', status: 'nonempty_string' }
    },
    {
      formula: { curse: null, status: 'Poison' },
      states: { effect: 'absent', curse: 'null', status: 'nonempty_string' }
    }
  ];

  for (const { formula, states } of ambiguousEffectCases) {
    const observation = observeEffect(formula);
    assert.equal(observation.effect, null,
      'multiple event-name aliases must not select Poison by implicit precedence');
    assert.equal(observation.effectSource.status, 'ambiguous_multiple_fields');
    assert.equal(observation.effectSource.field, null);
    assert.equal(observation.effectSource.fieldState, null);
    assert.deepEqual(observation.effectSource.fieldStates, states);
    assert.deepEqual(observation.formula, formula,
      'the original effect-name source fields remain available for evidence review');
  }

  const explicitNull = observeEffect({ effect: null });
  assert.equal(explicitNull.effect, null);
  assert.equal(explicitNull.effectSource.status, 'single_field');
  assert.equal(explicitNull.effectSource.field, 'effect');
  assert.equal(explicitNull.effectSource.fieldState, 'null');
}

// Keep the Engine arithmetic contract separate from R246 observation:
// these tests exercise the canonical model functions, not historical parity.
const combatMath = require('../src/core/combat_math.js');
const profile = combatMath.makeUnitProfile({
  attackCore: 120,
  attackEquipment: 40,
  petAttackContribution: 10,
  defenseCore: 80,
  defenseEquipment: 20,
  petDefenseContribution: 5,
  critChance: 0.2,
  maxHP: 100
});
assert.equal(Object.isFrozen(profile), true);
assert.equal(profile.attackCore, 120);
assert.throws(() => combatMath.makeUnitProfile({ attackCore: -1 }), /Invalid non-negative unit stat/);
assert.throws(() => combatMath.makeUnitProfile({ critChance: 1.01 }), /must be a probability/);

assert.equal(combatMath.effectivePenetration({
  skillName: 'Back Stab',
  backStabBase: 0.2,
  poisoned: true,
  armorPenBuff: 0.1
}), 0.5);
assert.equal(combatMath.effectivePenetration({
  skillName: 'Ordinary Strike',
  backStabBase: 0.2,
  poisoned: true,
  armorPenBuff: 0.1
}), 0.1);
assert.equal(combatMath.effectivePenetration({
  skillName: 'Back Stab',
  backStabBase: 0.8,
  poisoned: true,
  armorPenBuff: 0.2
}), 0.95, 'armor penetration is capped');

assert.deepEqual(combatMath.armorChannels({
  core: 100, equipment: 60, pet: 40
}, 0.25), {
  raw: { core: 100, equipment: 60, pet: 40 },
  used: { core: 75, equipment: 45, pet: 30 },
  ignored: { core: 25, equipment: 15, pet: 10 }
});
assert.equal(combatMath.clashScore(100, 40), 120);
assert.deepEqual(combatMath.exchangeBase({
  family: 'std',
  attacker: profile,
  defender: profile,
  attackerWins: true,
  defenseWins: false
}), { targetBase: 170, retalBase: 39 });
assert.deepEqual(combatMath.exchangeBase({
  family: 'std',
  attacker: profile,
  defender: profile,
  attackerWins: false,
  defenseWins: false
}), { targetBase: 90, retalBase: 73 });
assert.deepEqual(combatMath.exchangeBase({
  family: 'def',
  attacker: profile,
  defender: profile,
  attackerWins: true,
  defenseWins: true
}), { targetBase: 73, retalBase: 39 });

const staged = combatMath.deterministicDamage({
  targetBase: 100,
  retalBase: 40,
  skillMultiplier: 1.2,
  skillExtraDamage: 10,
  barMultiplier: 2,
  outgoingMultiplier: 1.1,
  combatOutgoingMultiplier: 1,
  powerSlashMultiplier: 1.5,
  turnBonusMultiplier: 1.1,
  globalDamageMultiplier: 0.5,
  actorExchangeMultiplier: 1.1,
  targetExchangeMultiplier: 0.9,
  targetShield: 20,
  attackerShield: 5,
  retaliationTokenMultiplier: 1.5,
  armorPenetration: 0.25,
  attackerTakenMultiplier: 1,
  retaliationPostGlobalMultiplier: 1.2
});
assert.deepEqual(staged.stages, {
  afterSkill: 130,
  afterBar: 260,
  afterOutgoing: 286,
  afterPowerSlash: 429,
  afterTurnBonus: 472,
  afterGlobal: 236,
  afterExchangeBuff: 234,
  preCritTarget: 234,
  retaliationAfterTurnBonus: 50,
  retaliationAfterGlobal: 25,
  preCritRetaliation: 30
});
assert.deepEqual(staged.target, { damageBeforeShield: 234, blocked: 20, dealt: 214 });
assert.deepEqual(staged.retaliation, { damageBeforeShield: 30, blocked: 5, dealt: 25 });

// Ten historical stage-snapshot candidates are compared only to the current
// deterministicDamage output contract. This is not a source-value replay.
assert.deepEqual({
  after_outgoing_target_damage: staged.stages.afterOutgoing,
  after_power_slash_target_damage: staged.stages.afterPowerSlash,
  after_turn_bonus_target_damage: staged.stages.afterTurnBonus,
  after_global_multiplier_target_damage: staged.stages.afterGlobal,
  after_exchange_buff_target_damage: staged.stages.afterExchangeBuff,
  after_turn_bonus_self_damage: staged.stages.retaliationAfterTurnBonus,
  after_global_multiplier_self_damage: staged.stages.retaliationAfterGlobal
}, {
  after_outgoing_target_damage: 286,
  after_power_slash_target_damage: 429,
  after_turn_bonus_target_damage: 472,
  after_global_multiplier_target_damage: 236,
  after_exchange_buff_target_damage: 234,
  after_turn_bonus_self_damage: 50,
  after_global_multiplier_self_damage: 25
}, 'current deterministic target/retaliation stage outputs remain independently reproducible');
for (const unsupportedStage of [
  'retaliationAfterOutgoing',
  'retaliationAfterPowerSlash',
  'retaliationAfterExchangeBuff'
]) {
  assert.equal(Object.hasOwn(staged.stages, unsupportedStage), false,
    'do not invent a direct self-side stage output absent from the maintained calculator');
}
assert.equal(combatMath.resolveCrit(100, false, 1.5), 100);
assert.equal(combatMath.resolveCrit(100, true, 1.5), 150);
assert.throws(() => combatMath.resolveCrit(Number.NaN, true, 1.5), /Invalid crit inputs/);


// Five auxiliary secondary-damage/counter paths are outside the named
// actor/target/exchange and resolution projections above. Keep them as
// exchange-scoped raw observations until a source-linked mapping is proven.
const AUXILIARY_SECONDARY_DAMAGE_FIELDS = [
  'balanced_damage_base',
  'counter_multiplier',
  'splash_damage_base',
  'splash_damage_input',
  'splash_ratio'
];
for (const field of AUXILIARY_SECONDARY_DAMAGE_FIELDS) {
  assert.equal(HISTORICAL_FIELDS.includes(field), false,
    `${field} is outside the bounded 43-field attack/exchange projection`);
  assert.equal(mappedFields.includes(field), false,
    `${field} must not be silently promoted into a named R246 projection`);
}
const auxiliaryFormula = Object.fromEntries(
  AUXILIARY_SECONDARY_DAMAGE_FIELDS.map((field, index) => [field, index + 1])
);
const auxiliaryBatch = extractLiveCombatStatObservationsResearch246(makePayload(auxiliaryFormula));
assert.equal(auxiliaryBatch.attackObservations.length, 1);
assert.deepEqual(auxiliaryBatch.attackObservations[0].formulaFieldsPresent,
  AUXILIARY_SECONDARY_DAMAGE_FIELDS);
assert.deepEqual(auxiliaryBatch.attackObservations[0].rawFormula, auxiliaryFormula);
assert.deepEqual(auxiliaryBatch.attackObservations[0].exchange, {},
  'candidate counter/splash leaves remain raw rather than inferred exchange fields');
assert.deepEqual(auxiliaryBatch.attackObservations[0].resolution, {},
  'candidate counter/splash leaves remain raw rather than inferred damage-resolution fields');
const auxiliaryNonAttack = extractLiveCombatStatObservationsResearch246(
  makePayload(auxiliaryFormula, 'status')
);
assert.equal(auxiliaryNonAttack.attackObservations.length, 0);
assert.deepEqual(auxiliaryNonAttack.effectObservations[0].formula, auxiliaryFormula,
  'the same unclassified leaves survive on non-attack events without attack semantics');

console.log('R246 projection and canonical combat-math contracts passed; historical field observation remains distinct from model arithmetic');
