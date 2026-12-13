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


function applyEngineOathshieldStun(eventKey, overrides = {}) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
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



function makeRadiantGuardStunOverlap(eventKey, chance, { defenderHp = 100000 } = {}) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  attacker.class = 'Paladin'; attacker.advancedResourceName = 'Oath';
  attacker.resource = 0; attacker.resourceMax = 100;
  if (defenderHp != null) { defender.hp = defenderHp; defender.alive = defenderHp > 0; }
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Radiant Guard' }, eventKey,
    rng: new api.triggers.RandomStream(55111),
    procConfig: [{
      name: 'stun-oathshield-radiant-guard', chance, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: attacker.id
    }],
    combatants: [attacker, defender],
    resourceTransition: { gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true },
    riderOutcomes: {
      radiantGuardReduction: { recipientId: attacker.id, reductionPct: 30 },
      radiantGuardShield: { recipientId: attacker.id }
    }
  });
  return { attacker, defender, result };
}
for (const [name, chance] of [['zero', 0], ['unknown', null]]) {
  const sample = makeRadiantGuardStunOverlap('stun-oathshield-radiant-guard-' + name, chance);
  const proc = sample.result.procs.find(row => row.effect === 'stun');
  assert.equal(proc.applied, null);
  assert.equal(sample.attacker.radiantGuardShieldLayer?.rate, 0.12);
  assert.equal(sample.attacker.oathShieldLayer, null);
}
{
  const sample = makeRadiantGuardStunOverlap('stun-oathshield-radiant-guard-lethal-target', 1, { defenderHp: 1 });
  const proc = sample.result.procs.find(row => row.effect === 'stun');
  assert.equal(sample.defender.alive, false);
  assert.equal(proc.triggered, true);
  assert.equal(proc.applied, null);
  assert.equal(sample.attacker.radiantGuardShieldLayer?.rate, 0.12);
  assert.equal(sample.attacker.oathShieldLayer, null);
}

{

function makeShieldOverlapStunCase(eventKey, {
  skillName, className, advancedResourceName = null, resource = 0,
  resourceTransition = null
}) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  attacker.class = className;
  if (advancedResourceName !== null) {
    attacker.advancedResourceName = advancedResourceName;
    attacker.resource = resource;
    attacker.resourceMax = 100;
  }
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: skillName }, eventKey,
    rng: new api.triggers.RandomStream(55120),
    procConfig: [{
      name: eventKey + '-stun',
      chance: 0,
      effect: 'stun',
      recipient: 'defender',
      duration: 2,
      oathshieldRate: 0.12,
      oathshieldRecipientId: attacker.id
    }],
    combatants: [attacker, defender], resourceTransition, riderOutcomes: {}
  });
  const proc = result.procs.find(row => row.effect === 'stun');
  assert.equal(proc.triggered, false, eventKey + ': chance-zero Stun must not trigger');
  assert.equal(proc.applied, null, eventKey + ': non-triggering Stun must not apply');
  assert.equal(attacker.oathShieldLayer, null, eventKey + ': Oathshield must remain unapplied');
  assert.equal(attacker.oathShieldCooldown, 0, eventKey + ': non-triggering Stun must not start Oathshield cooldown');
  return { attacker, defender, result, proc };
}

// Runic Momentum has a separate same-exchange shield-conflict guard. A
// chance-zero Stun naming the owner must not suppress a valid Runic shield.
{
  const eventKey = 'stun-oathshield-runic-momentum-zero';
  const sample = makeShieldOverlapStunCase(eventKey, {
    skillName: 'Slash',
    className: 'Magic Knight',
    advancedResourceName: 'Runic Energy',
    resource: 100,
    resourceTransition: { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true }
  });
  assert.ok(sample.attacker.runicMomentumLayer?.remaining > 0);
  assert.ok(sample.result.riderEvents.some(row => row.effect === 'runic_momentum_shield'));
  assert.equal(sample.attacker.resource, 25);
}

// Runebound Slash has its own same-exchange conflict gate and source layer.
{
  const eventKey = 'stun-oathshield-runebound-slash-zero';
  const sample = makeShieldOverlapStunCase(eventKey, {
    skillName: 'Runebound Slash',
    className: 'Magic Knight',
    advancedResourceName: 'Runic Energy',
    resource: 0
  });
  assert.ok(sample.attacker.runeboundSlashLayer?.remaining > 0);
  assert.ok(sample.result.riderEvents.some(row => row.effect === 'runebound_slash_shield'));
}

// Divine Barrier's early named-recipient conflict gate must also use the
// cached effective predicate, rather than configured Oathshield operands alone.
{
  const eventKey = 'stun-oathshield-divine-barrier-zero';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  attacker.class = 'Saint';
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Divine Barrier' }, eventKey,
    rng: new api.triggers.RandomStream(55122),
    procConfig: [{
      name: 'stun-oathshield-divine-barrier-zero',
      chance: 0, effect: 'stun', recipient: 'defender', duration: 2,
      oathshieldRate: 0.12, oathshieldRecipientId: attacker.id
    }],
    combatants: [attacker, defender], resourceTransition: null,
    riderOutcomes: { divineBarrierShield: { recipientId: attacker.id } }
  });
  const proc = result.procs.find(row => row.effect === 'stun');
  assert.equal(proc.triggered, false);
  assert.equal(proc.applied, null);
  assert.ok(attacker.divineBarrierLayer?.remaining > 0,
    'non-triggering Stun must not block the direct Divine Barrier grant');
  assert.equal(attacker.oathShieldLayer, null);
  assert.equal(attacker.oathShieldCooldown, 0);
}

// Final Wish's shield-piercing post-hit burst follows the primary hit and
// precedes the proc loop. A target killed by that burst must not receive an
// Oathshield preflight even though it survived the primary hit.
{
  const eventKey = 'stun-oathshield-final-wish-post-hit-lethal';
  const baselineAttacker = fighter(eventKey + '-baseline-attacker', 'ally');
  const baselineDefender = fighter(eventKey + '-baseline-defender', 'enemy');
  api.effects.addPoison(baselineDefender, 3);
  const baseline = api.engine.resolveAttack({
    attacker: baselineAttacker, defender: baselineDefender,
    skill: { name: 'Final Wish' }, eventKey: eventKey + '-baseline',
    rng: new api.triggers.RandomStream(55123), procConfig: [],
    combatants: [baselineAttacker, baselineDefender],
    resourceTransition: null, riderOutcomes: {}
  });
  const primaryDamage = baseline.damage.target.dealt;
  const burst = baseline.riderEvents.find(row => row.triggered === true && typeof row.dealt === 'number');
  assert.ok(primaryDamage > 0 && burst?.dealt > 0);

  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  api.effects.addPoison(defender, 3);
  defender.hp = primaryDamage + burst.dealt - 1;
  defender.alive = true;
  assert.equal(api.effects.activateManaShield(ally, 120, 0.25, 1).status, 'activated');
  const manaBefore = structuredClone(ally.manaShieldLayer);
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Final Wish' }, eventKey,
    rng: new api.triggers.RandomStream(55123),
    procConfig: [{
      name: 'stun-oathshield-final-wish-post-hit-lethal',
      chance: 1, effect: 'stun', duration: 2,
      oathshieldRate: 0.12, oathshieldRecipientId: ally.id
    }],
    combatants: [attacker, defender, ally],
    resourceTransition: null, riderOutcomes: {}
  });
  const proc = result.procs.find(row => row.effect === 'stun');
  assert.ok(result.damage.target.dealt > 0, 'primary hit must leave a living target for Final Wish');
  assert.equal(defender.alive, false, 'Final Wish burst must kill before the proc loop');
  assert.equal(proc.triggered, true);
  assert.equal(proc.applied, null);
  assert.deepEqual(ally.manaShieldLayer, manaBefore);
  assert.equal(ally.oathShieldLayer, null);
  assert.equal(attacker.oathShieldCooldown, 0);
}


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



{
  const eventKey = 'stun-oathshield-target-killed-by-post-hit-rain';
  const baselineAttacker = fighter(eventKey + '-baseline-attacker', 'ally');
  const baselineDefender = fighter(eventKey + '-baseline-defender', 'enemy');
  const baseline = api.engine.resolveAttack({
    attacker: baselineAttacker, defender: baselineDefender,
    skill: { name: 'Black Sky Volley' }, eventKey: eventKey + '-baseline',
    rng: new api.triggers.RandomStream(55110), procConfig: [],
    combatants: [baselineAttacker, baselineDefender],
    resourceTransition: null, riderOutcomes: {}
  });
  const primaryDamage = baseline.damage.target.dealt;
  const rainEvent = baseline.riderEvents.find(row => row.effect === 'black_sky_rain');
  assert.ok(primaryDamage > 0 && rainEvent?.immediate?.dealt > 0);
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const ally = fighter(eventKey + '-recipient', 'ally');
  defender.hp = primaryDamage + rainEvent.immediate.dealt - 1;
  defender.alive = true;
  const mana = api.effects.activateManaShield(ally, 120, 0.25, 1);
  assert.equal(mana.status, 'activated');
  const manaBefore = structuredClone(ally.manaShieldLayer);
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Black Sky Volley' }, eventKey,
    rng: new api.triggers.RandomStream(55110),
    procConfig: [{
      name: 'stun-oathshield-post-hit-rain', chance: 1, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: ally.id
    }],
    combatants: [attacker, defender, ally], resourceTransition: null, riderOutcomes: {}
  });
  const proc = result.procs.find(row => row.effect === 'stun');
  assert.ok(result.damage.target.dealt > 0);
  assert.equal(defender.alive, false, 'immediate Black Sky rain must kill after the primary hit');
  assert.equal(proc.triggered, true);
  assert.equal(proc.applied, null);
  assert.deepEqual(ally.manaShieldLayer, manaBefore);
  assert.equal(ally.oathShieldLayer, null);
  assert.equal(attacker.oathShieldCooldown, 0);
}

function makeActiveManaShieldStunCase(eventKey, chance, { evade = false, defenderHp = null } = {}) {
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const recipient = fighter(eventKey + '-recipient', 'ally');
  if (evade) {
    // A resolved non-Assassin class intentionally has no evasion lane; use an
    // unresolved class so this canary exercises the explicit evadeChance input.
    defender.class = null;
    defender.evadeChance = 1;
  }
  if (defenderHp != null) {
    defender.hp = defenderHp;
    defender.alive = defenderHp > 0;
  }
  const shield = api.effects.activateManaShield(recipient, 120, 0.25, 1);
  assert.equal(shield.status, 'activated');
  const manaBefore = structuredClone(recipient.manaShieldLayer);
  const defenderHpBefore = defender.hp;
  const rng = new api.triggers.RandomStream(55100);
  const parentStateBefore = rng.state;
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng,
    procConfig: [{
      name: 'stun-oathshield-outcome-gate', chance, effect: 'stun',
      duration: 2, oathshieldRate: 0.12, oathshieldRecipientId: recipient.id
    }],
    combatants: [attacker, defender, recipient],
    resourceTransition: null, riderOutcomes: {}
  });
  assert.equal(rng.state, parentStateBefore, 'cached Stun trigger outcomes must not advance parent RNG state');
  return { attacker, defender, recipient, manaBefore, defenderHpBefore, result };
}
for (const [name, chance, expectedTrigger] of [
  ['zero-chance', 0, false],
  ['unknown-chance', null, null]
]) {
  const sample = makeActiveManaShieldStunCase('stun-oathshield-' + name, chance);
  const row = sample.result.procs.find(proc => proc.effect === 'stun');
  assert.equal(row.triggered, expectedTrigger);
  assert.equal(row.applied, null);
  assert.deepEqual(sample.recipient.manaShieldLayer, sample.manaBefore);
  assert.equal(sample.recipient.oathShieldLayer, null);
  assert.equal(sample.attacker.oathShieldCooldown, 0);
}
{
  const sample = makeActiveManaShieldStunCase('stun-oathshield-evaded', 1, { evade: true });
  const row = sample.result.procs.find(proc => proc.effect === 'stun');
  assert.equal(sample.result.damage.evasion.triggered, true,
    'this fixture must exercise the actual evasion branch');
  assert.equal(sample.defender.hp, sample.defenderHpBefore);
  assert.equal(row.triggered, true);
  assert.equal(row.applied, null);
  assert.deepEqual(sample.recipient.manaShieldLayer, sample.manaBefore);
  assert.equal(sample.recipient.oathShieldLayer, null);
  assert.equal(sample.attacker.oathShieldCooldown, 0);
}
{
  const sample = makeActiveManaShieldStunCase('stun-oathshield-target-killed-by-primary', 1, { defenderHp: 1 });
  const row = sample.result.procs.find(proc => proc.effect === 'stun');
  assert.equal(sample.defender.alive, false, 'primary hit must kill the Stun target');
  assert.equal(row.triggered, true);
  assert.equal(row.applied, null, 'dead target prevents Stun/Oathshield application');
  assert.deepEqual(sample.recipient.manaShieldLayer, sample.manaBefore);
  assert.equal(sample.recipient.oathShieldLayer, null);
  assert.equal(sample.attacker.oathShieldCooldown, 0);
}
{
  const eventKey = 'stun-duration-accessor';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  let getterReads = 0;
  const proc = { name: 'stun-duration-accessor', chance: 1, effect: 'stun' };
  Object.defineProperty(proc, 'duration', {
    enumerable: true, get() { getterReads += 1; return 2; }
  });
  const before = structuredClone([attacker, defender]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55101), procConfig: [proc],
    combatants: [attacker, defender], resourceTransition: null, riderOutcomes: {}
  }), /Stun duration must be a positive integer/);
  assert.equal(getterReads, 0, 'accessor-backed Stun duration must not execute');
  assert.deepEqual([attacker, defender], before);
}
{
  const eventKey = 'stun-duration-inherited';
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const proc = Object.assign(Object.create({ duration: 2 }), {
    name: 'stun-duration-inherited', chance: 1, effect: 'stun'
  });
  const before = structuredClone([attacker, defender]);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55102), procConfig: [proc],
    combatants: [attacker, defender], resourceTransition: null, riderOutcomes: {}
  }), /Stun duration must be a positive integer/);
  assert.deepEqual([attacker, defender], before);
}

console.log('Stun duration boundary passed: direct and Engine proc paths validate positive integer durations, preserve default/max refresh, and reject malformed values before either combatant is mutated');
