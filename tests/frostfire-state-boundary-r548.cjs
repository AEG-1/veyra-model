'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const skillRiders = require('../data/skill_riders.json');

const { makeCombatant, addFrostfire, tickFrostfireWhenDue } = api.effects;
const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();

assert.equal(typeof makeCombatant, 'function');
assert.equal(typeof addFrostfire, 'function');
assert.equal(typeof tickFrostfireWhenDue, 'function');
assert.equal(typeof lifecycle.prepareActorTurn, 'function');

// The captured damage split is tested only for an explicit aggregate total.
// The source catalogue still does not contain the inputs needed to construct
// a Frostfire application total, so this test must not imply formula support.
assert.equal(
  skillRiders.nonSkillEffects.Frostfire.tickFormulaStatus,
  'missing_required_input_fields'
);

const target = makeCombatant({
  id: 'frostfire-target',
  side: 'enemy',
  maxHP: 100000,
  hp: 100000
});

// Incomplete or out-of-domain explicit application values fail closed.
for (const [totalDamage, turns] of [
  [0, 2],
  [-1, 2],
  [1.5, 2],
  [100, 0],
  [100, -1],
  [100, 1.5]
]) {
  assert.throws(() => addFrostfire(target, totalDamage, turns), TypeError);
}
assert.deepEqual(target.frostfireEffects, []);

// Captured target-scoped behavior: reapplication refreshes the one active
// effect rather than stacking an independent second Frostfire clock.
const firstApplication = addFrostfire(target, 800, 2);
assert.equal(firstApplication.applied, true);
assert.equal(firstApplication.refreshed, false);
const refresh = addFrostfire(target, 22375, 2);
assert.equal(refresh.applied, true);
assert.equal(refresh.refreshed, true);
assert.equal(refresh.replacedActiveCount, 1);
assert.equal(refresh.activeEffects, 1);
assert.equal(target.frostfireEffects.length, 1);
assert.equal(target.frostfireEffects[0].remainingDamage, 22375);
assert.equal(target.frostfireEffects[0].turnsRemaining, 2);

// Owner-start tick rounding carries the remainder forward. The two ticks
// conserve exactly the supplied total and do not infer the source formula.
const firstTick = tickFrostfireWhenDue(target);
assert.equal(firstTick.length, 1);
assert.equal(firstTick[0].tag, 'frostfire_tick');
assert.equal(firstTick[0].dealt, 11188);
assert.equal(firstTick[0].tickTurnsRemaining, 1);
assert.equal(target.frostfireEffects.length, 1);
assert.equal(target.frostfireEffects[0].remainingDamage, 11187);
assert.equal(target.frostfireEffects[0].turnsRemaining, 1);

const secondTick = tickFrostfireWhenDue(target);
assert.equal(secondTick.length, 1);
assert.equal(secondTick[0].dealt, 11187);
assert.equal(secondTick[0].tickTurnsRemaining, 0);
assert.equal(firstTick[0].dealt + secondTick[0].dealt, 22375);
assert.deepEqual(target.frostfireEffects, []);

// Imported duplicate active records are not guessed/combined by the runtime.
const duplicate = makeCombatant({
  id: 'frostfire-duplicate-target',
  side: 'enemy',
  maxHP: 100000,
  hp: 100000
});
duplicate.frostfireEffects = [
  { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 },
  { remainingDamage: 200, turnsRemaining: 1, totalDamage: 200, turns: 1 }
];
assert.throws(
  () => lifecycle.prepareActorTurn([duplicate], duplicate.id),
  error => error.code === 'NATIVE_TURN_FROSTFIRE_STACK_STATE_UNSUPPORTED'
);
assert.throws(
  () => tickFrostfireWhenDue(duplicate),
  error => error.code === 'FROSTFIRE_ACTIVE_STACK_STATE_UNSUPPORTED'
);


// The Engine proc path preserves the nullish duration fallback exactly:
// an explicit null duration resolves to the helper's two-turn default.
const procCaster = makeCombatant({
  id: 'frostfire-proc-caster',
  side: 'ally',
  maxHP: 100000,
  hp: 100000,
  attackCore: 1600,
  attackEquipment: 320,
  defenseCore: 500,
  defenseEquipment: 100,
  critChance: 0,
  critMultiplier: 1,
  retaliationCritChance: 0,
  retaliationCritMultiplier: 1,
  evadeChance: 0,
  resource: 0,
  resourceMax: 100,
  advancedResourceName: 'Focus',
  tokens: 100,
  tokensMax: 100,
  chaosMarks: 0
});
const procRecipient = makeCombatant({
  id: 'frostfire-proc-recipient',
  side: 'enemy',
  maxHP: 100000,
  hp: 100000,
  attackCore: 1600,
  attackEquipment: 320,
  defenseCore: 500,
  defenseEquipment: 100,
  critChance: 0,
  critMultiplier: 1,
  retaliationCritChance: 0,
  retaliationCritMultiplier: 1,
  evadeChance: 0,
  resource: 25,
  resourceMax: 100,
  advancedResourceName: 'Oath',
  tokens: 100,
  tokensMax: 100,
  chaosMarks: 0
});
const engineProcResult = api.engine.resolveAttack({
  attacker: procCaster,
  defender: procRecipient,
  skill: { name: 'Slash' },
  eventKey: 'frostfire-proc-null-duration-default',
  rng: new api.triggers.RandomStream(54808),
  procConfig: [{
    name: 'frostfire-proc-null-duration-default',
    chance: 1,
    effect: 'frostfire',
    totalDamage: 120,
    duration: null
  }],
  combatants: [procCaster, procRecipient],
  riderOutcomes: {}
});
assert.equal(engineProcResult.procs.length, 1);
assert.equal(engineProcResult.procs[0].applied.turns, 2);
assert.equal(procRecipient.frostfireEffects.length, 1);
assert.equal(procRecipient.frostfireEffects[0].turnsRemaining, 2);
assert.equal(procRecipient.frostfireEffects[0].remainingDamage, 120);

console.log('Frostfire state boundary passed: explicit aggregate only, one refreshed target status, conserved split ticks, duplicate-state fail-closed; source formula remains unresolved');
