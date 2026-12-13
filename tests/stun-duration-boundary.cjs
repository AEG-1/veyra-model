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


function applyEngineOathshieldStun(eventKey, overrides = {}, configureParticipants = null) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  configureParticipants?.({ attacker, defender, ally });
  const proc = {
    name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
    duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: ally.id, ...overrides
  };
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55003),
    procConfig: [proc], combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  });
  return { attacker, defender, ally, result };
}

{
  const valid = applyEngineOathshieldStun('stun-oathshield-valid');
  const applied = valid.result.procs.find(row => row.effect === 'stun').applied;
  assert.equal(valid.defender.stunTurns, 2);
  assert.equal(applied.oathshield.activated, true);
  assert.equal(applied.oathshield.recipientId, valid.ally.id);
  assert.equal(valid.ally.oathShieldLayer.remaining, 12000);
  assert.equal(valid.attacker.oathShieldCooldown, 3);
}

for (const [name, overrides, expectedCode] of [
  ['invalid-rate', { oathshieldRate: 0.20 }, null],
  ['invalid-profile', { oathshieldBalanceProfile: 'unrecognized' }, 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID'],
  ['invalid-max-level', { oathshieldMaxLevel: 'true' }, 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID'],
  ['invalid-recipient-id', { oathshieldRecipientId: {} }, 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID']
]) {
  const eventKey = 'stun-oathshield-' + name;
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55004),
    procConfig: [{
      name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: ally.id, ...overrides
    }],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  }), error => expectedCode
    ? error.code === expectedCode
    : error instanceof TypeError && /Oathshield pre-adjustment rate/.test(error.message));
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-accessor-rate';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = {
    name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
    duration: 2, oathshieldRecipientId: ally.id
  };
  let getterReads = 0;
  Object.defineProperty(proc, 'oathshieldRate', {
    enumerable: true, get() { getterReads += 1; return 0.12; }
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55005), procConfig: [proc],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  }), error => error.code === 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID'
    && error.field === 'oathshieldRate');
  assert.equal(getterReads, 0);
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-inherited-recipient';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = Object.assign(Object.create({ oathshieldRecipientId: ally.id }), {
    name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
    duration: 2, oathshieldRate: 0.12
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55006), procConfig: [proc],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  }), error => error.code === 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID'
    && error.field === 'oathshieldRecipientId');
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-invalid-duration';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55007),
    procConfig: [{
      name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
      duration: 0, oathshieldRate: 0.12, oathshieldRecipientId: ally.id
    }],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  }), error => error instanceof TypeError && /Stun duration must be a positive integer/.test(error.message));
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const missingRecipient = applyEngineOathshieldStun('stun-oathshield-recipient-required', { oathshieldRecipientId: null });
  const applied = missingRecipient.result.procs.find(row => row.effect === 'stun').applied;
  assert.equal(missingRecipient.defender.stunTurns, 2);
  assert.equal(applied.oathshield.activated, false);
  assert.equal(applied.oathshield.reason, 'recipient_required');
}


{
  const eventKey = 'stun-oathshield-wrong-side-recipient';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55008),
    procConfig: [{
      name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: defender.id
    }],
    combatants: [attacker, defender], resourceTransition: null, riderOutcomes: {}
  });
  const applied = result.procs.find(row => row.effect === 'stun').applied;
  assert.equal(defender.stunTurns, 2);
  assert.equal(applied.oathshield.activated, false);
  assert.equal(applied.oathshield.reason, 'recipient_must_be_ally');
  assert.equal(applied.oathshield.recipientId, defender.id);
  assert.equal(defender.oathShieldLayer, null);
  assert.equal(attacker.oathShieldCooldown, 0);
}


{
  const eventKey = 'stun-oathshield-chance-zero-does-not-preflight';
  const outcome = applyEngineOathshieldStun(eventKey, { chance: 0 }, ({ ally }) => {
    assert.equal(effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  });
  const proc = outcome.result.procs.find(row => row.effect === 'stun');
  assert.equal(proc.triggered, false);
  assert.equal(proc.applied, null);
  assert.equal(outcome.ally.oathShieldLayer, null);
  assert.equal(outcome.attacker.oathShieldCooldown, 0);
}

{
  const eventKey = 'stun-oathshield-unknown-chance-does-not-preflight';
  const outcome = applyEngineOathshieldStun(eventKey, { chance: null }, ({ ally }) => {
    assert.equal(effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  });
  const proc = outcome.result.procs.find(row => row.effect === 'stun');
  assert.equal(proc.status, 'unknown_probability');
  assert.equal(proc.triggered, null);
  assert.equal(proc.applied, null);
  assert.equal(outcome.ally.oathShieldLayer, null);
  assert.equal(outcome.attacker.oathShieldCooldown, 0);
}

{
  const eventKey = 'stun-oathshield-evaded-does-not-preflight';
  const outcome = applyEngineOathshieldStun(eventKey, { chance: 1 }, ({ defender, ally }) => {
    defender.class = 'Assassin';
    defender.evadeChance = 1;
    assert.equal(effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  });
  const proc = outcome.result.procs.find(row => row.effect === 'stun');
  assert.equal(outcome.result.damage.evasion.triggered, true);
  assert.equal(proc.triggered, true);
  assert.equal(proc.applied, null);
  assert.equal(outcome.defender.stunTurns, 0);
  assert.equal(outcome.ally.oathShieldLayer, null);
  assert.equal(outcome.attacker.oathShieldCooldown, 0);
}

{
  const eventKey = 'stun-oathshield-lethal-primary-hit-does-not-preflight';
  const outcome = applyEngineOathshieldStun(eventKey, { chance: 1 }, ({ defender, ally }) => {
    defender.hp = 1;
    defender.alive = true;
    assert.equal(effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  });
  const proc = outcome.result.procs.find(row => row.effect === 'stun');
  assert.equal(outcome.defender.alive, false);
  assert.equal(proc.triggered, true);
  assert.equal(proc.applied, null);
  assert.equal(outcome.ally.oathShieldLayer, null);
  assert.equal(outcome.attacker.oathShieldCooldown, 0);
}

{
  const eventKey = 'stun-oathshield-inherited-duration';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = Object.assign(Object.create({ duration: 2 }), {
    name: 'stun-oathshield-inherited-duration',
    chance: 1,
    effect: 'stun',
    oathshieldRate: 0.12,
    oathshieldRecipientId: ally.id
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey, rng: new api.triggers.RandomStream(55010),
    procConfig: [proc], combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  }), error => error instanceof TypeError
    && /Stun duration must be a positive integer/.test(error.message));
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-accessor-duration';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const proc = {
    name: 'stun-oathshield-accessor-duration',
    chance: 1,
    effect: 'stun',
    oathshieldRate: 0.12,
    oathshieldRecipientId: ally.id
  };
  let getterReads = 0;
  Object.defineProperty(proc, 'duration', {
    enumerable: true,
    get() { getterReads += 1; return 2; }
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey, rng: new api.triggers.RandomStream(55011),
    procConfig: [proc], combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  }), error => error instanceof TypeError
    && /Stun duration must be a positive integer/.test(error.message));
  assert.equal(getterReads, 0);
  assert.deepEqual([attacker, defender, ally], before);
}

{
  const eventKey = 'stun-oathshield-active-mana-overlap';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  const mana = api.effects.activateManaShield(ally, 120, 0.25, 1);
  assert.equal(mana.status, 'activated');
  assert.deepEqual(ally.manaShieldLayer, {
    remaining: 31, grantedTotal: 31, turnsRemaining: 5
  });
  const before = structuredClone([attacker, defender, ally]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55009),
    procConfig: [{
      name: 'stun-oathshield-atomicity', chance: 1, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: ally.id
    }],
    combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  }), error => error.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'
    && error.unitId === ally.id
    && error.layers.includes('mana_shield'));
  assert.deepEqual([attacker, defender, ally], before,
    'active Mana Shield overlap must fail during preflight before any exchange participant mutates');
}

console.log('Stun duration boundary passed: direct and Engine proc paths validate positive integer durations, preserve default/max refresh, and reject malformed values before either combatant is mutated');
