'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const GameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const StrategicObservation = require('../src/strategy/strategic_observation.js');
const {
  extractLiveCombatStatObservationsResearch246,
  projectResponseEventSequenceR246,
  projectTauntLifecycleContextR246,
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


 // A polluted ordinary object prototype must not supply a missing protocol
// value (or run an inherited getter) during downstream projection.
{
  const source = makePayload({});
  let getterCalls = 0;
  Object.defineProperty(Object.prototype, 'kind', {
    configurable: true,
    get() { getterCalls += 1; return 'attack'; }
  });
  try {
    delete source.new_logs[0].details.kind;
    assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
      error => error && error.code === 'R246_LOG_GRAPH_INHERITED_FIELD');
    assert.equal(getterCalls, 0, 'polluted prototype accessors remain inert');
  } finally {
    delete Object.prototype.kind;
  }
}

 // The complete new_logs graph is validated before event/attack projection.
{
  const source = makePayload({});
  const logs = source.new_logs;
  let getterCalls = 0;
  Object.defineProperty(source, 'new_logs', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return logs; }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_LOG_GRAPH_ACCESSOR_INVALID');
  assert.equal(getterCalls, 0, 'top-level new_logs accessor remains inert');
}

{
  const cases = [
    ['log.details', source => [source.new_logs[0], 'details']],
    ['details.kind', source => [source.new_logs[0].details, 'kind']],
    ['formula leaf', source => [source.new_logs[0].details.formula, 'attack_core_effective']],
    ['actor identity', source => [source.new_logs[0].details.actor, 'key']],
    ['target identity', source => [source.new_logs[0].details.target, 'side']],
    ['skill identity', source => [source.new_logs[0].details.skill, 'name']]
  ];
  for (const [label, locate] of cases) {
    const source = makePayload({});
    const [holder, field] = locate(source);
    let getterCalls = 0;
    Object.defineProperty(holder, field, {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return 'must-not-be-read'; }
    });
    assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
      error => error && error.code === 'R246_LOG_GRAPH_ACCESSOR_INVALID',
      label + ' accessor is rejected at the log-graph boundary');
    assert.equal(getterCalls, 0, label + ' getter must never execute');
  }
}

// Protocol identity cannot be taken from a custom/inherited log prototype.
{
  const source = makePayload({});
  const rawLog = source.new_logs[0];
  delete rawLog.id;
  const inherited = Object.create(Object.getPrototypeOf(rawLog));
  Object.defineProperty(inherited, 'id', {
    configurable: true, enumerable: true, value: 1
  });
  Object.setPrototypeOf(rawLog, inherited);
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_LOG_GRAPH_INHERITED_FIELD');
}

// Cross-realm JSON data is a normal browser input: its Object/Array prototypes
// are not reference-equal to the adapter realm's intrinsics, but its own-data
// descriptors remain valid and are materialized into local detached values.
{
  const vm = require('node:vm');
  const source = makePayload({ attack_core_effective: 123 });
  const serialized = JSON.stringify(source.new_logs);
  source.new_logs = vm.runInNewContext('JSON.parse(' + JSON.stringify(serialized) + ')');
  const batch = extractLiveCombatStatObservationsResearch246(source);
  assert.equal(batch.attackObservations.length, 1);
  assert.equal(batch.logRows[0].logId, 1);
  assert.equal(batch.logRows[0].rawDetailsSnapshot.actor.key, 'synthetic-actor');
}

// Proxy-backed arrays, logs, details and formulas are detected after descriptor
// capture and before any attack/effect/resource/support projection can execute.
{
  const cases = [
    ['new_logs array', source => {
      const raw = source.new_logs;
      source.new_logs = new Proxy(raw, {
        get() { throw new Error('new_logs get trap must not execute'); }
      });
    }],
    ['log', source => {
      const raw = source.new_logs[0];
      source.new_logs[0] = new Proxy(raw, {
        get() { throw new Error('log get trap must not execute'); }
      });
    }],
    ['details', source => {
      const raw = source.new_logs[0].details;
      source.new_logs[0].details = new Proxy(raw, {
        get() { throw new Error('details get trap must not execute'); }
      });
    }],
    ['formula', source => {
      const raw = source.new_logs[0].details.formula;
      source.new_logs[0].details.formula = new Proxy(raw, {
        get() { throw new Error('formula get trap must not execute'); }
      });
    }]
  ];
  for (const [label, corrupt] of cases) {
    const source = makePayload({});
    corrupt(source);
    assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
      error => error && error.code === 'R246_LOG_GRAPH_PROXY_UNSUPPORTED',
      label + ' Proxy graph must be rejected before projection');
  }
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

// Proxy-backed roster rows are not trustworthy source objects. Descriptor
// traps may be re-entrant, so the adapter rejects the row before emitting
// identity or any field projection. No ordinary property getter is consulted.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  let descriptorReads = 0;
  let getterCalls = 0;
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    get(target, property, receiver) {
      if (property === 'key') {
        getterCalls += 1;
        throw new Error('raw roster key getter path must not be used');
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'key') descriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_ROW_PROXY_UNSUPPORTED');
  assert.equal(descriptorReads, 1);
  assert.equal(getterCalls, 0);
  assert.equal(raw.key, 'synthetic-actor');
}

// Own accessors are rejected before projection and are never invoked.
{
  const source = makePayload({});
  const unit = source.teams.ally.players_by_num['1'];
  const before = Object.getOwnPropertyDescriptor(unit, 'key');
  let getterCalls = 0;
  function capturedGetter() { getterCalls += 1; return 0; }
  Object.defineProperty(unit, 'attack_core_effective', {
    configurable: true, enumerable: true, get: capturedGetter
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_ROW_ACCESSOR_INVALID');
  assert.equal(getterCalls, 0, 'the direct-stat getter must never execute');
  assert.deepEqual(Object.getOwnPropertyDescriptor(unit, 'key'), before);
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(unit, 'attack_core_effective'),
    { configurable: true, enumerable: true, get: capturedGetter, set: undefined });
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

// Inherited public values remain unknown without invoking prototype getters.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(raw));
  Object.defineProperty(prototype, 'role', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 'inherited-role'; }
  });
  Object.setPrototypeOf(raw, prototype);
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const actor = batch.rosterState.find(row => row.unitKey === 'synthetic-actor');
  assert.equal(getterCalls, 0);
  assert.equal(actor.fieldStates.role, 'inherited');
  assert.equal(Object.hasOwn(actor.fields, 'role'), false);
}

// An own public-field accessor fails the row closed, without invoking its getter.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  let getterCalls = 0;
  Object.defineProperty(raw, 'hp', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 77; }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_ROW_ACCESSOR_INVALID');
  assert.equal(getterCalls, 0);
}

// Proxy descriptors for public fields are rejected instead of being combined
// with identity or other row fields from a different source revision.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  raw.hp = 77;
  let descriptorReads = 0;
  let getterCalls = 0;
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    get(target, property, receiver) {
      if (property === 'hp' || property === 'tokens') {
        getterCalls += 1;
        throw new Error('public field getter path must not be used');
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'hp') descriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_ROW_PROXY_UNSUPPORTED');
  assert.equal(descriptorReads, 1);
  assert.equal(getterCalls, 0);
}

// Token value/knownness contracts remain covered by ordinary JSON data, while
// a Proxy row containing the token field is rejected at the trust boundary.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  raw.tokens = 0;
  let descriptorReads = 0;
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'tokens') descriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_ROW_PROXY_UNSUPPORTED');
  assert.equal(descriptorReads, 1);
}

// Combat-stat values supplied by ordinary JSON remain exact data values. A
// Proxy-backed version of the row is rejected before any partial projection.
{
  const source = makePayload({});
  const row = source.teams.ally.players_by_num['1'];
  row.attack_core_effective = 0;
  let descriptorReads = 0;
  source.teams.ally.players_by_num['1'] = new Proxy(row, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'attack_core_effective') descriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_ROW_PROXY_UNSUPPORTED');
  assert.equal(descriptorReads, 1);
}

// A successful key descriptor trap may mutate HP before its descriptor is
// requested. A Proxy row must be rejected, not emitted with a split-version map.
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  Object.assign(raw, {
    hp: 88, tokens: 0, tokens_max: 40, attack_core_effective: 135,
    effects: [{ key: 'poison', kind: 'debuff', turns: 2 }]
  });
  let keyTrapRan = false;
  let hpDescriptorValue;
  let getterCalls = 0;
  const tracked = ['key', 'hp', 'tokens', 'tokens_max', 'attack_core_effective', 'effects'];
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    get(target, property, receiver) {
      if (tracked.includes(property)) {
        getterCalls += 1;
        throw new Error('roster getters must never be used');
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'key' && !keyTrapRan) {
        keyTrapRan = true;
        target.hp = 777;
        target.tokens = 11;
        target.tokens_max = 90;
        target.attack_core_effective = 777;
        target.effects[0].turns = 8;
      }
      const descriptor = Reflect.getOwnPropertyDescriptor(target, property);
      if (property === 'hp') hpDescriptorValue = descriptor.value;
      return descriptor;
    }
  });

  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_ROW_PROXY_UNSUPPORTED');
  assert.equal(keyTrapRan, true, 'the key trap must execute during descriptor capture');
  assert.equal(hpDescriptorValue, 777,
    'the later HP descriptor must expose the key trap mutation');
  assert.equal(getterCalls, 0);
  assert.equal(raw.hp, 777);
  assert.equal(raw.tokens, 11);
  assert.equal(raw.tokens_max, 90);
  assert.equal(raw.attack_core_effective, 777);
  assert.equal(raw.effects[0].turns, 8);
}

// Descriptor reflection that throws while capturing actor identity fails
// closed before any partial actor row can escape.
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
    error => error && error.code === 'R246_ROSTER_ROW_REFLECTION_INVALID');
}

// A descriptor trap that throws for a guaranteed own field is a reflection
// failure (distinct from the later structured-clone Proxy rejection path).
{
  const source = makePayload({});
  const raw = source.teams.ally.players_by_num['1'];
  raw.hp = 80;
  source.teams.ally.players_by_num['1'] = new Proxy(raw, {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'hp') throw new Error('hostile own HP descriptor trap');
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_ROW_REFLECTION_INVALID');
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

// Current poison/bleed state is a same-response observation, not an inferred
// default. Inherited values remain unknown and own data fields retain precision.
{
  const statusPayload = makePayload({});
  const ally = statusPayload.teams.ally.players_by_num['1'];
  Object.defineProperties(ally, {
    poisonTurns: { value: 0, enumerable: true },
    poisoned: { value: false, enumerable: true },
    bleedStacks: { value: 2, enumerable: true },
    bleedTurns: { value: 3, enumerable: true },
    reviveShieldAmount: { value: 2.5, enumerable: true },
    reviveShieldTurns: { value: 2, enumerable: true }
  });

  const enemy = statusPayload.teams.enemy.players_by_num['1'];
  const prototype = Object.create(Object.getPrototypeOf(enemy));
  let inheritedGetterCalls = 0;
  Object.defineProperty(prototype, 'poisoned', {
    configurable: true, enumerable: true,
    get() { inheritedGetterCalls += 1; return true; }
  });
  Object.setPrototypeOf(enemy, prototype);
  Object.defineProperty(enemy, 'bleedStacks', { value: '4', enumerable: true });
  Object.defineProperty(enemy, 'reviveShieldAmount', { value: '4', enumerable: true });
  Object.defineProperty(enemy, 'reviveShieldTurns', { value: 1.5, enumerable: true });

  const batch = extractLiveCombatStatObservationsResearch246(statusPayload);
  const byKey = new Map(batch.rosterState.map(row => [row.unitKey, row]));
  const allyStatus = byKey.get('synthetic-actor').statusObservations;
  assert.deepEqual(allyStatus.map(row => row.field), [
    'poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns',
    'reviveShieldAmount', 'reviveShieldTurns'
  ]);
  assert.deepEqual(allyStatus.map(row => row.value), [0, false, 2, 3, 2.5, 2]);
  assert.deepEqual(allyStatus.map(row => row.knownness), [
    'observed_numeric_zero', 'observed_boolean_false',
    'observed_numeric_positive', 'observed_numeric_positive',
    'observed_numeric_positive', 'observed_numeric_positive'
  ]);
  assert.ok(allyStatus.every(row => row.matchId === 90210
    && row.turnNo === 17 && row.observedAtLogId === 1
    && row.temporalScope === 'current_same_response_roster'
    && row.evidenceClass === 'observed_context'));
  const enemyStatus = byKey.get('synthetic-target').statusObservations;
  const statusByField = new Map(enemyStatus.map(row => [row.field, row]));
  assert.deepEqual(enemyStatus.map(row => row.sourceFieldState), [
    'absent', 'inherited', 'nonempty_string', 'absent',
    'nonempty_string', 'number_positive'
  ]);
  assert.equal(statusByField.get('poisonTurns').knownness, 'absent');
  assert.equal(statusByField.get('poisoned').knownness, 'inherited');
  assert.equal(statusByField.get('poisoned').value, null);
  assert.equal(statusByField.get('bleedStacks').knownness, 'malformed_numeric_value');
  assert.equal(statusByField.get('bleedStacks').value, null);
  assert.equal(statusByField.get('reviveShieldAmount').knownness, 'malformed_numeric_value');
  assert.equal(statusByField.get('reviveShieldAmount').value, null);
  assert.equal(statusByField.get('reviveShieldTurns').knownness, 'malformed_nonnegative_safe_integer');
  assert.equal(statusByField.get('reviveShieldTurns').value, null);
  assert.equal(inheritedGetterCalls, 0,
    'R246 must not invoke inherited status accessors');
}

// Engine-sensitive mechanic state is a distinct R246 channel. The exact
// actor path and response cursor survive while absent/inherited/malformed values
// stay unknown; this does not widen statusObservations.
{
  const source = makePayload({});
  const ally = source.teams.ally.players_by_num['1'];
  Object.defineProperties(ally, {
    chaosMarks: { value: 0, enumerable: true },
    stunTurns: { value: 0, enumerable: true },
    burnTurns: { value: 0, enumerable: true },
    burnDamagePenaltyActive: { value: false, enumerable: true },
    burnActionPending: { value: true, enumerable: true },
    tauntTurnsRemaining: { value: 1, enumerable: true },
    tauntSkipNextOwnerEnd: { value: false, enumerable: true },
    tauntSource: { value: 'Taunt', enumerable: true }
  });
  const enemy = source.teams.enemy.players_by_num['1'];
  const prototype = Object.create(Object.getPrototypeOf(enemy));
  let inheritedGetterCalls = 0;
  Object.defineProperties(prototype, {
    chaosMarks: { configurable: true, enumerable: true, value: 8 },
    burnTurns: { configurable: true, enumerable: true, get() { inheritedGetterCalls += 1; return 4; } },
    tauntTurnsRemaining: { configurable: true, enumerable: true, value: 1 }
  });
  Object.setPrototypeOf(enemy, prototype);
  enemy.stunTurns = -1;
  enemy.burnDamagePenaltyActive = 'false';
  enemy.tauntSource = null;
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const rows = new Map(batch.rosterState.map(row => [row.unitKey, row]));
  const allyState = rows.get('synthetic-actor').mechanicStateObservations;
  assert.deepEqual(allyState.map(row => row.field), [
    'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending',
    'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'
  ]);
  assert.deepEqual(allyState.map(row => row.value), [0, 0, 0, false, true, 1, false, 'Taunt']);
  assert.deepEqual(allyState.map(row => row.knownness), [
    'observed_numeric_zero', 'observed_numeric_zero', 'observed_numeric_zero',
    'observed_boolean_false', 'observed_boolean_true',
    'observed_numeric_positive', 'observed_boolean_false', 'observed_enum_value'
  ]);
  assert.ok(allyState.every(row => row.sourcePath.startsWith('teams.ally.players_by_num.1.')
    && row.matchId === 90210 && row.turnNo === 17 && row.observedAtLogId === 1
    && row.temporalScope === 'current_same_response_roster'
    && row.evidenceClass === 'observed_context'));
  assert.equal(rows.get('synthetic-actor').statusObservations.length, 6);
  const enemyState = rows.get('synthetic-target').mechanicStateObservations;
  const byField = new Map(enemyState.map(row => [row.field, row]));
  assert.equal(byField.get('chaosMarks').knownness, 'inherited');
  assert.equal(byField.get('burnTurns').knownness, 'inherited');
  assert.equal(byField.get('stunTurns').knownness, 'malformed_nonnegative_safe_integer');
  assert.equal(byField.get('stunTurns').value, null);
  assert.equal(byField.get('burnDamagePenaltyActive').knownness, 'malformed_boolean_value');
  assert.equal(byField.get('burnDamagePenaltyActive').value, null);
  assert.equal(byField.get('burnActionPending').knownness, 'absent');
  assert.equal(byField.get('tauntTurnsRemaining').knownness, 'inherited');
  assert.equal(byField.get('tauntTurnsRemaining').value, null);
  assert.equal(byField.get('tauntSource').knownness, 'observed_explicit_null');
  assert.equal(byField.get('tauntSource').sourceFieldState, 'null');
  assert.equal(inheritedGetterCalls, 0);
}

// Taunt clocks are bounded by the Engine state machine, the fresh latch is
// strictly boolean, and the nullable source is a closed source enum.
{
  const source = makePayload({});
  const ally = source.teams.ally.players_by_num['1'];
  Object.defineProperties(ally, {
    tauntTurnsRemaining: { value: 3, enumerable: true },
    tauntSkipNextOwnerEnd: { value: 'false', enumerable: true },
    tauntSource: { value: 'Unrecognized Source', enumerable: true }
  });
  const rows = new Map(extractLiveCombatStatObservationsResearch246(source).rosterState
    .map(row => [row.unitKey, row]));
  const fields = new Map(rows.get('synthetic-actor').mechanicStateObservations
    .map(row => [row.field, row]));
  assert.equal(fields.get('tauntTurnsRemaining').knownness, 'malformed_safe_integer_out_of_range');
  assert.equal(fields.get('tauntTurnsRemaining').value, null);
  assert.equal(fields.get('tauntSkipNextOwnerEnd').knownness, 'malformed_boolean_value');
  assert.equal(fields.get('tauntSkipNextOwnerEnd').value, null);
  assert.equal(fields.get('tauntSource').knownness, 'malformed_enum_value');
  assert.equal(fields.get('tauntSource').value, null);
}

// Own status accessors fail closed; their getters are never invoked.
{
  const source = makePayload({});
  const enemy = source.teams.enemy.players_by_num['1'];
  let getterCalls = 0;
  Object.defineProperty(enemy, 'poisonTurns', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 8; }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(source),
    error => error && error.code === 'R246_ROSTER_ROW_ACCESSOR_INVALID');
  assert.equal(getterCalls, 0);
}

// A descriptor-denying Proxy cannot degrade a status field to an apparently
// valid partial row; the entire row is rejected before any observation escapes.
{
  const reflectionPayload = makePayload({});
  const raw = reflectionPayload.teams.enemy.players_by_num['1'];
  reflectionPayload.teams.enemy.players_by_num['1'] = new Proxy(raw, {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'bleedTurns') throw new Error('synthetic descriptor denial');
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  assert.throws(() => extractLiveCombatStatObservationsResearch246(reflectionPayload),
    error => error && error.code === 'R246_ROSTER_ROW_PROXY_UNSUPPORTED');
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
assert.equal(Object.isFrozen(batch), true, 'the issued R246 batch is immutable');
assert.equal(Object.isFrozen(batch.attackObservations), true, 'attack observation arrays are immutable');
assert.equal(Object.isFrozen(batch.attackObservations[0].rawFormula), true,
  'nested formula maps are immutable');
assert.notStrictEqual(batch.logRows[0].rawDetailsSnapshot, payload.new_logs[0].details,
  'raw event details are a detached snapshot, never a source-response alias');
assert.equal(Object.isFrozen(batch.logRows[0].rawDetailsSnapshot), true,
  'detached event details are immutable');
assert.throws(() => { batch.rosterState[0].fields.hp.value = 999; },
  TypeError, 'caller edits cannot rewrite an issued actor roster observation');
assert.throws(() => { batch.attackObservations[0].rawFormula.attack_core_effective = 999; },
  TypeError, 'caller edits cannot rewrite an issued attack formula');
assert.throws(() => { batch.logRows[0].rawDetailsSnapshot.formula.attack_core_effective = 999; },
  TypeError, 'caller edits cannot rewrite detached event/log details');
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

  const rawSkill = result.logRows[0].rawDetailsSnapshot.skill;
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
assert.deepEqual(nonAttackStageBatch.logRows[0].rawDetailsSnapshot.formula, stageSnapshotFormula,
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


// R824 receives a source-bound, response-local event sequence. The ordinal
// records only new_logs array position; actionIndex/eventOrder remain unknown,
// and actor/target identities bind only when the same response roster resolves
// them uniquely.
{
  const source = makePayload({});
  // The R246 fixture is deliberately minimal; add the R244 current-viewer
  // identity fields so both projections bind to this exact response object.
  source.me = {
    user_id: 'controlled-user',
    in_match: true,
    alive: true,
    skills: [],
    tokens: 0,
    advanced_resource: 0,
    advanced_resource_max: 100
  };
  source.turn = {
    user_id: 'controlled-user',
    side: 'ally',
    key: 'synthetic-actor'
  };
  source.viewer = { can_act: false, is_spectator: false };
  source.teams.ally.players_by_num['1'].alive = true;
  source.teams.enemy.players_by_num['1'].alive = true;
  source.last_log_id = 8;
  source.new_logs = [
    {
      id: 4,
      datetime: 'synthetic-clock-unverified',
      content: 'PRIVATE DISPLAY TEXT MUST NOT ESCAPE',
      details: {
        kind: 'attack',
        actor: { key: 'synthetic-actor', side: 'ally', name: 'PRIVATE ACTOR' },
        target: { key: 'synthetic-target', side: 'enemy', name: 'PRIVATE TARGET' },
        skill: { name: 'Slash' },
        formula: { attack_core_effective: 123 }
      }
    },
    {
      id: 6,
      datetime: 'synthetic-clock-unverified',
      content: 'PRIVATE STATUS TEXT',
      details: {
        kind: 'status',
        actor: { key: 'synthetic-target', side: 'enemy', name: 'PRIVATE ACTOR' },
        target: { key: 'synthetic-actor', side: 'ally', name: 'PRIVATE TARGET' },
        formula: { effect: 'Poison' }
      }
    },
    {
      id: 8,
      datetime: 'synthetic-clock-unverified',
      content: 'PRIVATE UNKNOWN TEXT',
      details: {
        kind: 'future_unknown_kind',
        actor: { key: 'not-in-roster', side: 'enemy', name: 'PRIVATE ACTOR' },
        target: { key: 'synthetic-actor', side: 'ally', name: 'PRIVATE TARGET' },
        formula: {}
      }
    }
  ];

  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const normalizedR244 = GameClientState.normalizeGameClientBattleState(source, {
    myBattleSide: 'ally',
    pageUserId: 'controlled-user'
  });
  const sequence = projectResponseEventSequenceR246(batch, normalizedR244);
  assert.equal(sequence.schema, 'veyra.live_response_event_sequence.r246.v1');
  assert.deepEqual(sequence.sourceResponse, {
    identityKnownness: 'same_exact_response_as_r244_snapshot',
    matchId: 90210,
    turnNo: 17,
    lastLogId: 8
  });
  assert.deepEqual(sequence.responseCursor, {
    assessed: true,
    sinceLogId: 3,
    lastLogId: 8,
    status: 'response_batch_has_cursor_gaps',
    expectedLogCount: 5,
    observedLogCount: 3,
    missingLogIds: [5, 7]
  });
  assert.deepEqual(sequence.events.map(row => [
    row.responseOrdinal, row.logId, row.eventRef
  ]), [
    [0, 4, 'live-response:90210:log:4'],
    [1, 6, 'live-response:90210:log:6'],
    [2, 8, 'live-response:90210:log:8']
  ], 'the ordinal is the response array position, not the numeric log ID');
  assert.deepEqual(sequence.events.map(row => [row.actorRef, row.targetRef]), [
    ['ally:1', 'enemy:1'],
    ['enemy:1', 'ally:1'],
    [null, 'ally:1']
  ]);
  assert.equal(sequence.events[0].actorIdentityKnownness,
    'observed_same_response_roster_identity');
  assert.equal(sequence.events[2].actorIdentityKnownness,
    'not_found_in_same_response_roster');
  assert.equal(sequence.events[2].eventKind, 'other_kind');
  assert.equal(sequence.events[2].eventKindKnownness, 'observed_unrecognized_kind');
  assert.equal(sequence.ordering.ordinalSource, 'new_logs_array_position');
  assert.equal(sequence.ordering.actionChronologyAuthenticated, false);
  assert.deepEqual(sequence.decisionCursor, {
    turnNo: 17,
    actionIndex: null,
    eventOrder: null,
    actionIndexKnownness: 'not_exposed_by_current_source_contract',
    eventOrderKnownness: 'not_exposed_by_current_source_contract'
  });
  assert.deepEqual(sequence.readiness, {
    decisionPointReady: false,
    wprReady: false,
    likelihoodsAssigned: false,
    reason: 'response_array_position_is_not_an_authenticated_exclusive_owner_action_cursor'
  });
  assert.deepEqual(sequence.coverage, {
    eventCount: 3,
    actorRosterBoundCount: 2,
    targetRosterBoundCount: 3,
    actorIdentityUnresolvedCount: 1,
    targetIdentityUnresolvedCount: 0
  });
  assert.equal(Object.isFrozen(sequence), true);
  assert.equal(Object.isFrozen(sequence.events), true);
  assert.equal(Object.isFrozen(sequence.events[0]), true);
  assert.equal(JSON.stringify(sequence).includes('PRIVATE'), false,
    'response projection must not export display text or participant names');
  assert.deepEqual(
    StrategicObservation.projectResponseEventSequenceR246(batch, normalizedR244),
    sequence,
    'the maintained strategic observation surface exposes the R824 event-sequence producer'
  );

  const differentSource = structuredClone(source);
  const differentNormalizedR244 = GameClientState.normalizeGameClientBattleState(differentSource, {
    myBattleSide: 'ally',
    pageUserId: 'controlled-user'
  });
  assert.throws(() => projectResponseEventSequenceR246(batch, differentNormalizedR244),
    error => error && error.code === 'R246_RESPONSE_EVENT_SEQUENCE_BATCH_NOT_ISSUED',
    'a different source response must not reuse the original R246 event sequence');
  assert.throws(() => projectResponseEventSequenceR246(structuredClone(batch)),
    error => error && error.code === 'R246_RESPONSE_EVENT_SEQUENCE_BATCH_NOT_ISSUED',
    'a structured clone cannot copy R246 issuer authority');
}

// A response-local event sequence remains available without the roster, but
// participant refs stay explicitly unresolved instead of joining other data.
{
  const source = makePayload({});
  const batch = extractLiveCombatStatObservationsResearch246(source, {
    sinceLogId: 0,
    includeRosterState: false
  });
  const sequence = projectResponseEventSequenceR246(batch);
  assert.equal(sequence.events[0].actorRef, null);
  assert.equal(sequence.events[0].actorIdentityKnownness, 'same_response_roster_not_included');
  assert.equal(sequence.events[0].targetRef, null);
  assert.equal(sequence.events[0].targetIdentityKnownness, 'same_response_roster_not_included');
  assert.equal(sequence.readiness.decisionPointReady, false);
}


// Event-kind knownness distinguishes absent, explicit-null and unsupported
// values after issuance; inherited prototype state cannot supply the field.
{
  const absentSource = makePayload({});
  delete absentSource.new_logs[0].details.kind;
  const absentBatch = extractLiveCombatStatObservationsResearch246(absentSource);
  const nullSource = makePayload({});
  nullSource.new_logs[0].details.kind = null;
  const nullBatch = extractLiveCombatStatObservationsResearch246(nullSource);
  const unsupportedSource = makePayload({}, 'future_unrecognized_kind');
  const unsupportedBatch = extractLiveCombatStatObservationsResearch246(unsupportedSource);
  let inheritedKindGetterCalls = 0;
  const originalKindDescriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'kind');
  Object.defineProperty(Object.prototype, 'kind', {
    configurable: true,
    get() {
      inheritedKindGetterCalls += 1;
      throw new Error('inherited kind getter must remain inert after batch issuance');
    }
  });
  try {
    const absent = projectResponseEventSequenceR246(absentBatch).events[0];
    const explicitNull = projectResponseEventSequenceR246(nullBatch).events[0];
    const unsupported = projectResponseEventSequenceR246(unsupportedBatch).events[0];
    assert.equal(absent.eventKind, null);
    assert.equal(absent.eventKindKnownness, 'details_present_kind_absent');
    assert.equal(explicitNull.eventKind, null);
    assert.equal(explicitNull.eventKindKnownness, 'observed_explicit_null');
    assert.equal(unsupported.eventKind, 'other_kind');
    assert.equal(unsupported.eventKindKnownness, 'observed_unrecognized_kind');
    assert.equal(inheritedKindGetterCalls, 0);
  } finally {
    if (originalKindDescriptor) Object.defineProperty(Object.prototype, 'kind', originalKindDescriptor);
    else delete Object.prototype.kind;
  }
}

// The response projector and its shared record/freezing predicates do not
// dispatch through page-owned Array statics or Array prototype methods after
// the exact R246 issuer has detached and frozen the response batch.
{
  const source = makePayload({});
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 0 });
  const pushDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'push');
  const includesDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'includes');
  const isArrayDescriptor = Object.getOwnPropertyDescriptor(Array, 'isArray');
  const stringDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'String');
  const hasOwnDescriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty');
  let poisonedPushCalls = 0;
  let poisonedIncludesCalls = 0;
  let poisonedIsArrayCalls = 0;
  let poisonedStringCalls = 0;
  let poisonedHasOwnCalls = 0;
  let sequence = null;
  let failure = null;
  try {
    Object.defineProperty(Array.prototype, 'push', {
      ...pushDescriptor,
      value: function poisonedPush() {
        poisonedPushCalls += 1;
        throw new Error('response projector must not call ambient Array.prototype.push');
      }
    });
    Object.defineProperty(Array.prototype, 'includes', {
      ...includesDescriptor,
      value: function poisonedIncludes() {
        poisonedIncludesCalls += 1;
        throw new Error('response projector must not call ambient Array.prototype.includes');
      }
    });
    Object.defineProperty(Array, 'isArray', {
      ...isArrayDescriptor,
      value: function poisonedIsArray() {
        poisonedIsArrayCalls += 1;
        throw new Error('response projector must not call ambient Array.isArray');
      }
    });
    Object.defineProperty(globalThis, 'String', {
      ...stringDescriptor,
      value: function poisonedString() {
        poisonedStringCalls += 1;
        throw new Error('response projector must not call mutable global String');
      }
    });
    Object.defineProperty(Object.prototype, 'hasOwnProperty', {
      ...hasOwnDescriptor,
      value: function poisonedHasOwnProperty() {
        poisonedHasOwnCalls += 1;
        throw new Error('response projector must not dispatch through Object.prototype.hasOwnProperty');
      }
    });
    try {
      sequence = projectResponseEventSequenceR246(batch);
    } catch (error) {
      failure = error;
    }
  } finally {
    Object.defineProperty(Array.prototype, 'push', pushDescriptor);
    Object.defineProperty(Array.prototype, 'includes', includesDescriptor);
    Object.defineProperty(Array, 'isArray', isArrayDescriptor);
    Object.defineProperty(globalThis, 'String', stringDescriptor);
    Object.defineProperty(Object.prototype, 'hasOwnProperty', hasOwnDescriptor);
  }
  assert.equal(failure, null, failure && failure.stack);
  assert.ok(sequence);
  assert.equal(sequence.events.length, batch.logRows.length);
  assert.deepEqual(sequence.events.map(row => row.responseOrdinal),
    batch.logRows.map((_row, index) => index));
  assert.equal(sequence.responseCursor.status, 'contiguous_response_batch_only');
  assert.deepEqual(sequence.events.map(row => [row.actorRef, row.targetRef]), [
    ['ally:1', 'enemy:1']
  ]);
  assert.equal(sequence.readiness.decisionPointReady, false);
  assert.equal(sequence.readiness.wprReady, false);
  assert.equal(sequence.readiness.likelihoodsAssigned, false);
  assert.equal(poisonedPushCalls, 0);
  assert.equal(poisonedIncludesCalls, 0);
  assert.equal(poisonedIsArrayCalls, 0);
  assert.equal(poisonedStringCalls, 0);
  assert.equal(poisonedHasOwnCalls, 0);
}


// Taunt/Rampage event signals are joined only to the event actor/target's
// current same-response Taunt tuple. The projection never assigns causality,
// effect ownership, recipient, duration or an expiry clock.
{
  const source = makePayload({});
  // Bind the optional R244 viewer snapshot to the exact same response object.
  source.me = {
    user_id: 'controlled-user', in_match: true, alive: true, skills: [],
    tokens: 0, advanced_resource: 0, advanced_resource_max: 100
  };
  source.turn = { user_id: 'controlled-user', side: 'ally', key: 'synthetic-actor' };
  source.viewer = { can_act: false, is_spectator: false };
  source.teams.ally.players_by_num['1'].alive = true;
  source.teams.enemy.players_by_num['1'].alive = true;
  source.new_logs[0].details.skill.name = 'Taunt';
  const ally = source.teams.ally.players_by_num['1'];
  Object.defineProperties(ally, {
    tauntTurnsRemaining: { value: 1, enumerable: true },
    tauntSkipNextOwnerEnd: { value: false, enumerable: true },
    tauntSource: { value: 'Taunt', enumerable: true }
  });
  const enemy = source.teams.enemy.players_by_num['1'];
  Object.defineProperties(enemy, {
    tauntTurnsRemaining: { value: 0, enumerable: true },
    tauntSkipNextOwnerEnd: { value: false, enumerable: true },
    tauntSource: { value: null, enumerable: true }
  });
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 0 });
  const normalizedR244 = GameClientState.normalizeGameClientBattleState(source, {
    myBattleSide: 'ally',
    pageUserId: 'controlled-user'
  });
  const context = projectTauntLifecycleContextR246(batch, normalizedR244);
  assert.equal(context.schema, 'veyra.taunt_lifecycle_context.r246.v1');
  assert.deepEqual(context.sourceResponse, {
    identityKnownness: 'same_exact_response_as_r244_snapshot',
    matchId: 90210,
    turnNo: 17,
    lastLogId: 1
  });
  assert.equal(context.events.length, 1);
  const event = context.events[0];
  assert.equal(event.eventRef, 'live-response:90210:log:1');
  assert.equal(event.responseOrdinal, 0);
  assert.deepEqual(event.signals, [{
    signal: 'Taunt',
    signalKind: 'skill_name',
    sourcePath: 'new_logs[id=1].details.skill.name'
  }]);
  assert.equal(event.eventActor.ref, 'ally:1');
  assert.equal(event.eventTarget.ref, 'enemy:1');
  assert.deepEqual(event.eventActor.fields.map(row => [row.field, row.value, row.knownness]), [
    ['tauntTurnsRemaining', 1, 'observed_numeric_positive'],
    ['tauntSkipNextOwnerEnd', false, 'observed_boolean_false'],
    ['tauntSource', 'Taunt', 'observed_enum_value']
  ]);
  assert.deepEqual(event.eventTarget.fields.map(row => [row.field, row.value, row.knownness]), [
    ['tauntTurnsRemaining', 0, 'observed_numeric_zero'],
    ['tauntSkipNextOwnerEnd', false, 'observed_boolean_false'],
    ['tauntSource', null, 'observed_explicit_null']
  ]);
  assert.equal(event.eventActor.temporalScope, 'current_same_response_roster_not_event_time');
  assert.equal(event.temporalScope, 'same_response_event_and_current_roster_cooccurrence_only');
  assert.deepEqual(event.lifecycle, {
    application: 'not_established',
    applier: 'not_established',
    recipient: 'not_established',
    effectOwner: 'not_established',
    duration: 'not_established',
    refresh: 'not_established',
    ownerClock: 'not_established',
    expiry: 'not_established',
    cleanse: 'not_established',
    targetRedirection: 'not_established'
  });
  assert.equal(event.decisionEligible, false);
  assert.equal(event.likelihood, null);
  assert.deepEqual(context.readiness, {
    decisionPointReady: false,
    wprReady: false,
    likelihoodsAssigned: false,
    reason: 'same_response_event_and_roster_cooccurrence_does_not_establish_effect_application_or_owner_action_chronology'
  });
  assert.deepEqual(context.coverage, {
    responseEventCount: 1,
    tauntSignalEventCount: 1,
    actorStateBoundCount: 1,
    targetStateBoundCount: 1,
    unresolvedActorStateCount: 0,
    unresolvedTargetStateCount: 0
  });
  assert.equal(Object.isFrozen(context), true);
  assert.equal(Object.isFrozen(event), true);
  assert.equal(Object.isFrozen(event.eventActor.fields), true);
  assert.equal(JSON.stringify(context).includes('synthetic-actor'), false);
}

// A status/passive effect discriminator is useful only when the source has
// exactly one effect/curse/status alias. Competing aliases stay ambiguous.
{
  const source = makePayload({ status: 'Rampage Howl' }, 'status');
  source.new_logs[0].details.skill.name = 'Unrelated Display Skill';
  const batch = extractLiveCombatStatObservationsResearch246(source);
  const context = projectTauntLifecycleContextR246(batch);
  assert.equal(context.events.length, 1);
  assert.deepEqual(context.events[0].signals, [{
    signal: 'Rampage Howl',
    signalKind: 'effect_discriminator',
    sourcePath: 'new_logs[id=1].details.formula.status'
  }]);

  const ambiguous = makePayload({
    effect: 'Taunt',
    curse: 'Rampage Howl'
  }, 'status');
  ambiguous.new_logs[0].details.skill.name = 'Unrelated Display Skill';
  const ambiguousContext = projectTauntLifecycleContextR246(
    extractLiveCombatStatObservationsResearch246(ambiguous));
  assert.equal(ambiguousContext.events.length, 0,
    'multiple effect aliases are ambiguous even when each is a recognized label');
}

// A missing field stays absent; it is not promoted to a zero-valued timer.
{
  const source = makePayload({});
  source.new_logs[0].details.skill.name = 'Taunt';
  const context = projectTauntLifecycleContextR246(
    extractLiveCombatStatObservationsResearch246(source));
  const actorTurns = context.events[0].eventActor.fields[0];
  assert.equal(actorTurns.field, 'tauntTurnsRemaining');
  assert.equal(actorTurns.value, null);
  assert.equal(actorTurns.knownness, 'absent');
}

// The actor and target fields are not rewritten as applier/recipient. If the
// same-response roster was not projected, the context preserves that gap.
{
  const source = makePayload({});
  source.new_logs[0].details.skill.name = 'Rampage Howl';
  const batch = extractLiveCombatStatObservationsResearch246(source, {
    includeRosterState: false
  });
  const context = projectTauntLifecycleContextR246(batch);
  const event = context.events[0];
  assert.equal(event.eventActor.ref, null);
  assert.equal(event.eventActor.stateKnownness, 'same_response_roster_not_included');
  assert.ok(event.eventActor.fields.every(row =>
    row.knownness === 'same_response_roster_not_included' && row.value === null));
  assert.equal(event.eventTarget.ref, null);
  assert.equal(event.eventTarget.stateKnownness, 'same_response_roster_not_included');
  assert.equal(context.coverage.unresolvedActorStateCount, 1);
  assert.equal(context.coverage.unresolvedTargetStateCount, 1);
}

// Only the exact R246-issued batch may be projected, and a distinct R244
// response snapshot cannot be paired with it.
{
  const source = makePayload({});
  source.new_logs[0].details.skill.name = 'Taunt';
  const batch = extractLiveCombatStatObservationsResearch246(source);
  assert.throws(() => projectTauntLifecycleContextR246(structuredClone(batch)),
    error => error && error.code === 'R246_TAUNT_LIFECYCLE_CONTEXT_BATCH_NOT_ISSUED');
  const differentSource = structuredClone(source);
  differentSource.last_log_id = 2;
  differentSource.new_logs[0].id = 2;
  const differentR244 = GameClientState.normalizeGameClientBattleState(differentSource, {
    myBattleSide: 'ally',
    pageUserId: 'controlled-user'
  });
  assert.throws(() => projectTauntLifecycleContextR246(batch, differentR244),
    error => error && error.code === 'R246_TAUNT_LIFECYCLE_CONTEXT_BATCH_NOT_ISSUED',
    'a normalized state from a different response object cannot be paired with the R246 batch');
  assert.deepEqual(StrategicObservation.projectTauntLifecycleContextR246(batch),
    projectTauntLifecycleContextR246(batch),
    'the maintained strategic-observation facade exposes the exact R246 context projection');
}

