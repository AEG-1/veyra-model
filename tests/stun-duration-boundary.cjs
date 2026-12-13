'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

const direct = effects.makeCombatant({
  id: 'stun-duration-direct', side: 'enemy', maxHP: 1000, hp: 1000
});
for (const invalidTurns of [0, -1, 1.5, NaN, Infinity, -Infinity, '2', '', null, true, false]) {
  assert.throws(
    () => effects.addStun(direct, invalidTurns),
    error => error instanceof TypeError && /Stun duration must be a positive integer/.test(error.message)
  );
  assert.equal(direct.stunTurns, 0, 'rejected duration must not mutate the recipient');
}
effects.addStun(direct);
assert.equal(direct.stunTurns, 1, 'omitted duration retains the one-turn default');
effects.addStun(direct, undefined);
assert.equal(direct.stunTurns, 1, 'undefined retains the default parameter');
effects.addStun(direct, 3);
assert.equal(direct.stunTurns, 3, 'valid duration extends Stun');
effects.addStun(direct, 2);
assert.equal(direct.stunTurns, 3, 'shorter reapplication does not reduce Stun');
effects.addStun(direct, 5);
assert.equal(direct.stunTurns, 5, 'longer reapplication refreshes to the maximum');

function fighter(id, side) {
  return effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
}

function applyEngineStun(eventKey, hasDuration, duration) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const proc = { name: 'stun-duration-boundary', chance: 1, effect: 'stun' };
  if (hasDuration) proc.duration = duration;
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55001),
    procConfig: [proc], combatants: [attacker, defender],
    resourceTransition: null, riderOutcomes: {}
  });
  return { attacker, defender, result };
}

const omitted = applyEngineStun('stun-duration-engine-omitted', false);
assert.equal(omitted.defender.stunTurns, 1);
const undefinedDuration = applyEngineStun('stun-duration-engine-undefined', true, undefined);
assert.equal(undefinedDuration.defender.stunTurns, 1);
const valid = applyEngineStun('stun-duration-engine-valid', true, 4);
assert.equal(valid.defender.stunTurns, 4);

for (const invalidDuration of [0, null, false, NaN, 1.5, '2']) {
  const eventKey = 'stun-duration-engine-invalid-' + String(invalidDuration);
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const attackerBefore = structuredClone(attacker);
  const defenderBefore = structuredClone(defender);

  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey,
    rng: new api.triggers.RandomStream(55002),
    procConfig: [{ name: 'stun-duration-boundary', chance: 1, effect: 'stun', duration: invalidDuration }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error instanceof TypeError && /Stun duration must be a positive integer/.test(error.message));

  assert.deepEqual(attacker, attackerBefore, 'invalid Stun config must not mutate the acting combatant');
  assert.deepEqual(defender, defenderBefore, 'invalid Stun config must not mutate the target combatant');
}


function applyEngineStunProc(eventKey, proc, additionalCombatants = []) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const combatants = [attacker, defender, ...additionalCombatants];
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55003),
    procConfig: [proc], combatants,
    resourceTransition: null, riderOutcomes: {}
  });
  return { attacker, defender, combatants, result };
}

function stunProc(overrides = {}) {
  return {
    name: 'oathshield-stun-atomicity',
    chance: 1,
    effect: 'stun',
    duration: 2,
    oathshieldRate: 0.10,
    oathshieldRecipientId: 'unused-recipient-id',
    oathshieldBalanceProfile: 'capture_era',
    oathshieldMaxLevel: false,
    ...overrides
  };
}

// A correctly named same-side recipient receives the Oathshield while the
// independent enemy Stun remains applied. The helper's current owner-turn
// duration/cooldown are preserved; this does not infer a recipient or rate.
const oathRecipient = fighter('oathshield-valid-recipient', 'ally');
const validOathshield = applyEngineStunProc(
  'stun-oathshield-valid',
  stunProc({ oathshieldRecipientId: oathRecipient.id }),
  [oathRecipient]
);
assert.equal(validOathshield.defender.stunTurns, 2);
assert.equal(validOathshield.attacker.oathShieldCooldown, 3);
assert.equal(oathRecipient.shield, 10000);
assert.deepEqual(oathRecipient.oathShieldLayer, {
  remaining: 10000, capacity: 10000, turnsRemaining: 2
});
assert.equal(validOathshield.result.procs[0].applied.oathshield.activated, true);
assert.equal(validOathshield.result.procs[0].applied.oathshield.recipientId, oathRecipient.id);

// Missing and wrong-side recipient outcomes remain explicit non-activating
// results; they do not block a valid Stun or guess another ally.
const recipientRequired = applyEngineStunProc(
  'stun-oathshield-recipient-required',
  stunProc({ oathshieldRecipientId: null })
);
assert.equal(recipientRequired.defender.stunTurns, 2);
assert.equal(recipientRequired.attacker.oathShieldCooldown ?? 0, 0);
assert.equal(recipientRequired.result.procs[0].applied.oathshield.activated, false);
assert.equal(recipientRequired.result.procs[0].applied.oathshield.reason, 'recipient_required');
assert.equal(recipientRequired.result.procs[0].applied.oathshield.recipientId, null);

const wrongSide = applyEngineStunProc(
  'stun-oathshield-wrong-side',
  stunProc({ oathshieldRecipientId: 'stun-oathshield-wrong-side-defender' })
);
assert.equal(wrongSide.defender.stunTurns, 2);
assert.equal(wrongSide.result.procs[0].applied.oathshield.activated, false);
assert.equal(wrongSide.result.procs[0].applied.oathshield.reason, 'recipient_must_be_ally');

// Bad static operands fail before the attack exchange can mutate either
// combatant. In particular, Oathshield validation must not leave a partial
// Stun behind when the configured rate/profile/recipient cannot be trusted.
const invalidStunProcCases = [
  [stunProc({ oathshieldRate: '0.10' }), 'STRATEGY_OATHSHIELD_RATE_INVALID'],
  [stunProc({ oathshieldRate: 0.09 }), 'STRATEGY_OATHSHIELD_RATE_INVALID'],
  [stunProc({ oathshieldRate: 0.16 }), 'STRATEGY_OATHSHIELD_RATE_INVALID'],
  [stunProc({ oathshieldRate: NaN }), 'STRATEGY_OATHSHIELD_RATE_INVALID'],
  [stunProc({ oathshieldRate: Infinity }), 'STRATEGY_OATHSHIELD_RATE_INVALID'],
  [stunProc({ oathshieldBalanceProfile: 'unobserved' }), 'STRATEGY_OATHSHIELD_OPTIONS_INVALID'],
  [stunProc({ oathshieldMaxLevel: 'true' }), 'STRATEGY_OATHSHIELD_OPTIONS_INVALID'],
  [stunProc({ oathshieldRecipientId: { toString: () => 'oathshield-valid-recipient' } }), 'STRATEGY_OATHSHIELD_OPTIONS_INVALID'],
  [stunProc({ duration: 0 }), null],
  [stunProc({ duration: 1.5 }), null]
];
for (const [index, [proc, expectedCode]] of invalidStunProcCases.entries()) {
  const attacker = fighter('stun-oathshield-invalid-' + index + '-attacker', 'ally');
  const defender = fighter('stun-oathshield-invalid-' + index + '-defender', 'enemy');
  const attackerBefore = structuredClone(attacker);
  const defenderBefore = structuredClone(defender);
  assert.throws(
    () => api.engine.resolveAttack({
      attacker, defender, skill: { name: 'Slash' },
      eventKey: 'stun-oathshield-invalid-' + index,
      rng: new api.triggers.RandomStream(55004),
      procConfig: [proc], combatants: [attacker, defender],
      resourceTransition: null, riderOutcomes: {}
    }),
    error => expectedCode
      ? error.code === expectedCode
      : error instanceof TypeError && /Stun duration must be a positive integer/.test(error.message)
  );
  assert.deepEqual(attacker, attackerBefore, 'invalid Stun/Oathshield input must not mutate the attacker: ' + index);
  assert.deepEqual(defender, defenderBefore, 'invalid Stun/Oathshield input must not mutate the target: ' + index);
}

const ownDataFields = [
  ['duration', 2],
  ['oathshieldRate', 0.10],
  ['oathshieldRecipientId', 'oathshield-valid-recipient'],
  ['oathshieldBalanceProfile', 'capture_era'],
  ['oathshieldMaxLevel', false]
];
for (const [index, [field, value]] of ownDataFields.entries()) {
  const attacker = fighter('stun-oathshield-accessor-' + index + '-attacker', 'ally');
  const defender = fighter('stun-oathshield-accessor-' + index + '-defender', 'enemy');
  let getterReads = 0;
  const proc = stunProc();
  Object.defineProperty(proc, field, {
    configurable: true,
    enumerable: true,
    get() {
      getterReads += 1;
      return value;
    }
  });
  const beforeAttacker = structuredClone(attacker);
  const beforeDefender = structuredClone(defender);
  assert.throws(
    () => api.engine.resolveAttack({
      attacker, defender, skill: { name: 'Slash' },
      eventKey: 'stun-oathshield-accessor-' + index,
      rng: new api.triggers.RandomStream(55005),
      procConfig: [proc], combatants: [attacker, defender],
      resourceTransition: null, riderOutcomes: {}
    }),
    error => error.code === 'STRATEGY_STUN_PROC_INPUT_INVALID' && error.field === field
  );
  assert.equal(getterReads, 0, field + ' accessor must not execute during Engine preflight');
  assert.deepEqual(attacker, beforeAttacker);
  assert.deepEqual(defender, beforeDefender);
}

for (const [index, [field, value]] of ownDataFields.entries()) {
  const attacker = fighter('stun-oathshield-inherited-' + index + '-attacker', 'ally');
  const defender = fighter('stun-oathshield-inherited-' + index + '-defender', 'enemy');
  const proc = Object.assign(Object.create({ [field]: value }), {
    name: 'oathshield-stun-atomicity', chance: 1, effect: 'stun'
  });
  for (const [otherField, otherValue] of ownDataFields) {
    if (otherField !== field) proc[otherField] = otherValue;
  }
  const beforeAttacker = structuredClone(attacker);
  const beforeDefender = structuredClone(defender);
  assert.throws(
    () => api.engine.resolveAttack({
      attacker, defender, skill: { name: 'Slash' },
      eventKey: 'stun-oathshield-inherited-' + index,
      rng: new api.triggers.RandomStream(55006),
      procConfig: [proc], combatants: [attacker, defender],
      resourceTransition: null, riderOutcomes: {}
    }),
    error => error.code === 'STRATEGY_STUN_PROC_INPUT_INVALID' && error.field === field
  );
  assert.deepEqual(attacker, beforeAttacker);
  assert.deepEqual(defender, beforeDefender);
}

// Recipient-layer conflicts are state-dependent, so they are checked only
// after the proc triggers, but still before the target's Stun is committed.
const conflictedRecipient = fighter('stun-oathshield-revive-overlap', 'ally');
conflictedRecipient.reviveShieldTurns = 1;
conflictedRecipient.reviveShieldAmount = 100;
const recipientBefore = structuredClone(conflictedRecipient);
const conflictAttacker = fighter('stun-oathshield-revive-conflict-attacker', 'ally');
const conflictDefender = fighter('stun-oathshield-revive-conflict-defender', 'enemy');
const attackerCooldownBefore = conflictAttacker.oathShieldCooldown ?? 0;
assert.throws(
  () => api.engine.resolveAttack({
    attacker: conflictAttacker, defender: conflictDefender, skill: { name: 'Slash' },
    eventKey: 'stun-oathshield-revive-conflict',
    rng: new api.triggers.RandomStream(55007),
    procConfig: [stunProc({ oathshieldRecipientId: conflictedRecipient.id })],
    combatants: [conflictAttacker, conflictDefender, conflictedRecipient],
    resourceTransition: null, riderOutcomes: {}
  }),
  error => error.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'
);
assert.equal(conflictDefender.stunTurns, 0,
  'unresolved Oathshield/Revive overlap must reject before applying Stun');
assert.deepEqual(conflictedRecipient, recipientBefore,
  'Oathshield preflight rejection must not mutate the ally recipient');
assert.equal(conflictAttacker.oathShieldCooldown ?? 0, attackerCooldownBefore);

console.log('Stun duration and Oathshield atomicity boundary passed: direct and Engine proc paths validate positive integer durations, preserve default/max refresh, and reject malformed values before either combatant is mutated');
