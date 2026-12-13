'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function assertIdentityFreeError(error, identifiers) {
  const ownPayload = Object.fromEntries(Object.getOwnPropertyNames(error)
    .filter(key => key !== 'stack')
    .map(key => [key, error[key]]));
  const serialized = JSON.stringify({
    name: error.name,
    message: error.message,
    ownPayload
  });
  for (const identifier of identifiers) {
    assert.equal(serialized.includes(identifier), false,
      'thrown Chaos Eruption errors must not disclose ' + identifier);
  }
  assert.equal(Object.prototype.hasOwnProperty.call(error, 'targetId'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(error, 'actorId'), false);
}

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
  const duplicateTargetId = 'PRIVATE_CHAOS_DUPLICATE_TARGET';
  const duplicateTargets = [
    combatant(duplicateTargetId, 'enemy'),
    combatant(duplicateTargetId, 'enemy', { className: 'Assassin' })
  ];
  assert.throws(
    () => api.effects.resolveChaosEruption(owner, duplicateTargets, 10, 1),
    error => {
      assert.equal(error.code, 'STRATEGY_CHAOS_ERUPTION_TARGET_ID_INVALID');
      assert.equal(error.targetIndex, 1);
      assert.equal(error.identityIssue, 'duplicate');
      assertIdentityFreeError(error, [duplicateTargetId, owner.id]);
      return true;
    }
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
    error => {
      assert.equal(error.code, 'STRATEGY_CHAOS_ERUPTION_TARGET_ID_INVALID');
      assert.equal(error.targetIndex, 0);
      assert.equal(error.identityIssue, 'missing');
      assertIdentityFreeError(error, [owner.id]);
      return true;
    }
  );
  assert.deepEqual(owner, before,
    'missing recipient identity must reject before resetting marks or appending a Recovery chain');
}

// Exercise the defensive native resolver-projection boundary through the
// same built module graph used by the shipped headless/browser artifacts. The
// exported effects object and native lifecycle share one module instance, so
// replacing its resolver exercises the actual consumer without source-loader
// cache mutation or a second implementation path.
{
  const actorId = 'PRIVATE_CHAOS_NATIVE_ACTOR';
  const targetId = 'PRIVATE_CHAOS_NATIVE_TARGET';
  const rogueEventTargetId = 'PRIVATE_CHAOS_UNBOUND_EVENT_TARGET';
  const scenarios = [
    {
      name: 'null resolver result',
      result: null,
      observedEventCount: null,
      resolutionFired: false
    },
    {
      name: 'resolver result without events',
      result: { fired: true },
      observedEventCount: null,
      resolutionFired: true
    },
    {
      name: 'unbound recipient event',
      result: {
        fired: true,
        events: [{
          source: 'Chaos Eruption',
          tag: 'eruption',
          input: 50,
          blocked: 0,
          dealt: 50,
          evaded: false,
          targetId: rogueEventTargetId
        }]
      },
      observedEventCount: 1,
      resolutionFired: true,
      eventIndex: 0,
      identityIssue: 'unbound'
    }
  ];
  const originalResolver = api.effects.resolveChaosEruption;
  try {
    for (const scenario of scenarios) {
      const owner = combatant(actorId, 'ally', {
        chaosMarks: 9,
        chaosRecoveryRate: 0.1
      });
      const enemy = combatant(targetId, 'enemy');
      api.effects.resolveChaosEruption = () => scenario.result;
      const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
        chaosEruptionInputsProvider() {
          return { slashBase: 10, turnBonus: 1, evasionRolls: {} };
        },
        chaosRecoveryHealMultiplierProvider() {
          return { complete: true, stage: 'pre_poison', multiplier: 1 };
        }
      });
      assert.throws(
        () => lifecycle.prepareActorTurn([owner, enemy], owner.id),
        error => {
          assert.equal(error.code, 'NATIVE_TURN_CHAOS_ERUPTION_RESOLUTION_INVARIANT',
            scenario.name + ' must fail with the stable invariant code');
          if (scenario.identityIssue) {
            // The malformed-envelope cases fail in the clone projection
            // preflight; a well-shaped but unbound recipient reaches the
            // final owner-start recipient-set validator.
            assert.equal(error.expectedRecipientCount, 1);
            assert.equal(error.observedEventCount, scenario.observedEventCount);
            assert.equal(error.eventIndex, scenario.eventIndex);
            assert.equal(error.identityIssue, scenario.identityIssue);
            assert.equal(Object.hasOwn(error, 'resolutionFired'), false);
          } else {
            assert.equal(error.expectedEventCount, 1);
            assert.equal(error.observedEventCount, scenario.observedEventCount);
            assert.equal(error.resolutionFired, scenario.resolutionFired);
            assert.equal(Object.hasOwn(error, 'eventIndex'), false);
            assert.equal(Object.hasOwn(error, 'identityIssue'), false);
          }
          assertIdentityFreeError(error, [actorId, targetId, rogueEventTargetId]);
          return true;
        }
      );
    }
  } finally {
    api.effects.resolveChaosEruption = originalResolver;
  }
}

console.log('Chaos Eruption recipient contract passed: direct and owner-turn events identify each living recipient; Assassin evasion and dead-target exclusion remain unchanged; no positional identity inference remains.');
