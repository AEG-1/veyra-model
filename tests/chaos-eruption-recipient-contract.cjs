'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function combatant(id, side, {
  className = 'Paladin', hp = 1000, ...extra
} = {}) {
  return api.effects.makeCombatant({
    id,
    side,
    class: className,
    hp,
    maxHP: 1000,
    shield: 0,
    resource: 25,
    resourceMax: 100,
    advancedResourceName: 'Oath',
    tokens: 100,
    tokensMax: 100,
    ...extra
  });
}

function makeTargets() {
  return [
    combatant('enemy-paladin', 'enemy'),
    combatant('enemy-assassin-evaded', 'enemy', { className: 'Assassin' }),
    combatant('enemy-dead', 'enemy', { hp: 0 }),
    combatant('enemy-assassin-hit', 'enemy', { className: 'Assassin' })
  ];
}

function evasionRolls() {
  return {
    'enemy-assassin-evaded': true,
    'enemy-assassin-hit': false
  };
}

// Direct effects consumers receive recipient-addressable normal and evasion
// placeholder rows; dead roster positions produce no event.
{
  const owner = combatant('chaos-owner-direct', 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const enemies = makeTargets();
  const result = api.effects.resolveChaosEruption(
    owner, enemies, 10, 1, { evasionRolls: evasionRolls() }
  );

  assert.equal(result.fired, true);
  assert.equal(result.raw, 50);
  assert.deepEqual(result.events.map(event => event.targetId), [
    'enemy-paladin',
    'enemy-assassin-evaded',
    'enemy-assassin-hit'
  ]);
  assert.deepEqual(result.events.map(event => event.evaded === true), [
    false, true, false
  ]);
  assert.equal(result.events[0].input, 50);
  assert.equal(result.events[0].dealt, 50);
  assert.equal(result.events[1].input, 50);
  assert.equal(result.events[1].dealt, 0);
  assert.equal(result.events[1].evaded, true);
  assert.equal(result.events[2].input, 50);
  assert.equal(result.events[2].dealt, 50);
  assert.equal(enemies[0].hp, 950);
  assert.equal(enemies[1].hp, 1000, 'an evaded Assassin is not damaged');
  assert.equal(enemies[2].hp, 0, 'a dead enemy is excluded from emitted events');
  assert.equal(enemies[3].hp, 950);
  assert.equal(owner.chaosMarks, 0);
  assert.equal(owner.chaosRecoveryTurns, 10);
  assert.equal(owner.chaosRecoveryChains.length, 1);
}

// The native owner-turn adapter validates the helper's target IDs instead of
// fabricating recipient identity from event-array position.
{
  const owner = combatant('chaos-owner-lifecycle', 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const enemies = makeTargets();
  const roster = [owner, ...enemies];
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
    chaosEruptionInputsProvider() {
      return {
        slashBase: 10,
        turnBonus: 1,
        evasionRolls: evasionRolls()
      };
    },
    chaosRecoveryHealMultiplierProvider() {
      return { complete: true, stage: 'pre_poison', multiplier: 1 };
    }
  });
  const prepared = lifecycle.prepareActorTurn(roster, owner.id);

  assert.equal(prepared.skip, false);
  assert.ok(prepared.statusPhaseOrder.includes('chaos_eruption'));
  const eruptionEvents = prepared.events.filter(event =>
    event.phase === 'chaos_eruption' && event.source === 'Chaos Eruption'
  );
  assert.deepEqual(eruptionEvents.map(event => event.targetId), [
    'enemy-paladin',
    'enemy-assassin-evaded',
    'enemy-assassin-hit'
  ]);
  assert.equal(eruptionEvents.every(event => event.actorId === owner.id), true);
  assert.equal(eruptionEvents.every(event => event.phase === 'chaos_eruption'), true);
  assert.equal(eruptionEvents.find(event => event.targetId === 'enemy-assassin-evaded').evaded, true);
  assert.equal(enemies[2].hp, 0);
}

// Duplicate live IDs are just as ambiguous as missing IDs and must reject
// atomically before the owner starts its Recovery chain.
{
  const owner = combatant('chaos-owner-duplicate-id', 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const before = structuredClone(owner);
  const duplicateTargets = [
    combatant('enemy-duplicate-id', 'enemy'),
    combatant('enemy-duplicate-id', 'enemy', { className: 'Assassin' })
  ];
  assert.throws(
    () => api.effects.resolveChaosEruption(owner, duplicateTargets, 10, 1),
    error => error && error.code === 'STRATEGY_CHAOS_ERUPTION_TARGET_ID_INVALID'
  );
  assert.deepEqual(owner, before,
    'duplicate recipient identities must reject before resetting marks or appending Recovery state');
}

// Recipient IDs must be available before owner marks or Recovery state mutates.
{
  const owner = combatant('chaos-owner-missing-id', 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const before = structuredClone(owner);
  const idlessEnemy = {
    side: 'enemy',
    class: 'Paladin',
    hp: 100,
    maxHP: 100,
    alive: true,
    shield: 0
  };
  assert.throws(
    () => api.effects.resolveChaosEruption(owner, [idlessEnemy], 10, 1),
    error => error && error.code === 'STRATEGY_CHAOS_ERUPTION_TARGET_ID_INVALID'
  );
  assert.deepEqual(owner, before,
    'missing recipient identity must reject before resetting marks or appending a Recovery chain');
}

console.log('Chaos Eruption recipient contract passed: direct and owner-turn events identify each living recipient; Assassin evasion and dead-target exclusion remain unchanged; no positional identity inference remains.');
