'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function fighter(id, side) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
}

// Proc configuration must apply the same decrementable owner-turn duration
// invariant as the Frostfire effect transition before any primary hit mutates
// the participants. Number.isInteger() alone admits 2**53 and 2**54.
for (const invalidDuration of [2 ** 53, 2 ** 54]) {
  const eventKey = 'frostfire-proc-unsafe-duration-' + String(invalidDuration);
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const before = structuredClone([attacker, defender]);

  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55142),
    procConfig: [{
      name: 'frostfire-proc-unsafe-duration',
      chance: 1,
      effect: 'frostfire',
      totalDamage: 15,
      duration: invalidDuration
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error instanceof TypeError
    && error.code === 'STRATEGY_STATUS_PROC_INPUT_INVALID'
    && error.effect === 'frostfire'
    && error.field === 'duration'
    && /positive safe integer/.test(error.message));
  assert.deepEqual([attacker, defender], before,
    'unsafe Frostfire proc duration must reject before any exchange mutation');
}

// Normal safe-integer proc durations and explicit damage continue to apply.
{
  const attacker = fighter('frostfire-proc-valid-attacker', 'ally');
  const defender = fighter('frostfire-proc-valid-defender', 'enemy');
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'frostfire-proc-valid',
    rng: new api.triggers.RandomStream(55143),
    procConfig: [{
      name: 'frostfire-proc-valid',
      chance: 1,
      effect: 'frostfire',
      totalDamage: 15,
      duration: 2
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'frostfire').applied.turns, 2);
  assert.equal(defender.frostfireEffects.length, 1);
  assert.equal(defender.frostfireEffects[0].remainingDamage, 15);
  assert.equal(defender.frostfireEffects[0].turnsRemaining, 2);
}

// A triggered Stun must validate its actual status destination before the
// exchange or its paired Oathshield grant mutates either participant. The
// Stun target is the defender by default; Oathshield may protect another ally.
function makeStunPreflightFixture(prefix, chance = 1) {
  const owner = fighter(prefix + '-owner', 'ally');
  const target = fighter(prefix + '-target', 'enemy');
  const proc = {
    name: prefix + '-stun',
    effect: 'stun',
    chance,
    duration: 1,
    oathshieldRate: 0.10,
    oathshieldRecipientId: owner.id,
    oathshieldBalanceProfile: 'capture_era'
  };
  return { owner, target, proc };
}
function snapshotStunPreflightCombatants(owner, target) {
  return {
    owner: {
      hp: owner.hp, shield: owner.shield, alive: owner.alive,
      cooldown: owner.oathShieldCooldown,
      layer: structuredClone(owner.oathShieldLayer)
    },
    target: {
      hp: target.hp, shield: target.shield, alive: target.alive
    }
  };
}
function assertStunPreflightNoMutation(fixture, expectedReason, label) {
  const before = snapshotStunPreflightCombatants(fixture.owner, fixture.target);
  assert.throws(() => api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Slash' },
    eventKey: label,
    rng: new api.triggers.RandomStream(55154),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error instanceof TypeError
    && error.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
    && error.field === 'stunTurns'
    && error.reason === expectedReason,
  label + ': invalid Stun destination must fail in preflight');
  assert.deepEqual(snapshotStunPreflightCombatants(fixture.owner, fixture.target), before,
    label + ': HP, shield, Oathshield layer and owner cooldown remain unchanged');
}
{
  const fixture = makeStunPreflightFixture('stun-nonwritable-counter');
  Object.defineProperty(fixture.target, 'stunTurns', {
    value: 0, enumerable: true, configurable: true, writable: false
  });
  assertStunPreflightNoMutation(fixture, 'not_writable', 'non-writable Stun counter');
}
{
  let getterCalls = 0;
  const fixture = makeStunPreflightFixture('stun-accessor-counter');
  Object.defineProperty(fixture.target, 'stunTurns', {
    enumerable: true, configurable: true,
    get() { getterCalls += 1; return 0; }
  });
  assertStunPreflightNoMutation(fixture, 'accessor', 'accessor-backed Stun counter');
  assert.equal(getterCalls, 0, 'Stun counter validation and formula reads must not invoke its getter');
}
{
  // A false trigger is a known no-application outcome. An invalid destination
  // must not be promoted into an action-wide error when no Stun is applied.
  let getterCalls = 0;
  const fixture = makeStunPreflightFixture('stun-known-nontrigger', 0);
  fixture.proc.recipient = 'attacker';
  Object.defineProperty(fixture.owner, 'stunTurns', {
    enumerable: true, configurable: true,
    get() { getterCalls += 1; return 0; }
  });
  const result = api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Slash' },
    eventKey: 'stun-known-nontrigger',
    rng: new api.triggers.RandomStream(55155),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'stun').triggered, false);
  assert.equal(fixture.owner.oathShieldCooldown, 0);
  assert.equal(fixture.owner.oathShieldLayer, null);
  assert.equal(getterCalls, 0, 'a known non-trigger must not consult the invalid Stun accessor');
}
{
  // Legacy/strategy snapshots may omit the optional Stun counter. Preserve
  // the Engine's existing zero-counter formula semantics for an ordinary
  // action, but never allow an actual Stun to write that missing destination.
  const fixture = makeStunPreflightFixture('stun-missing-counter-nontrigger', 0);
  delete fixture.target.stunTurns;
  const result = api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Slash' },
    eventKey: 'stun-missing-counter-nontrigger',
    rng: new api.triggers.RandomStream(55157),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'stun').triggered, false);
  assert.equal(fixture.owner.oathShieldCooldown, 0);
  assert.equal(fixture.owner.oathShieldLayer, null);
}
{
  // The same omitted destination is rejected before damage when the Stun
  // trigger is confirmed; it must not fail later after Oathshield is granted.
  const fixture = makeStunPreflightFixture('stun-missing-counter-triggered');
  delete fixture.target.stunTurns;
  assertStunPreflightNoMutation(fixture, 'missing_own_data',
    'missing Stun counter on triggered proc');
}
{
  const fixture = makeStunPreflightFixture('stun-valid-counter');
  const result = api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Slash' },
    eventKey: 'stun-valid-counter',
    rng: new api.triggers.RandomStream(55156),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'stun').applied.turns, 1);
  assert.equal(result.procs.find(row => row.effect === 'stun').applied.oathshield.activated, true);
  assert.equal(fixture.target.stunTurns, 1);
  assert.equal(fixture.owner.oathShieldCooldown, 3);
  assert.equal(fixture.owner.oathShieldLayer.turnsRemaining, 2);
}

console.log('Status proc duration preflight passed: unsafe status clocks reject before exchange mutation; Stun/Oathshield commits require a writable destination and preserve known non-triggers.');
