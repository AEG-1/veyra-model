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

// Dead recipients are excluded before any unused HP/shield ledger is read.
{
  const owner = combatant('chaos-owner-dead-ledger-snapshot', 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const enemies = makeTargets();
  const deadTarget = enemies[2];
  deadTarget.alive = false;
  let deadLedgerGetterCalls = 0;
  for (const field of ['hp', 'maxHP', 'shield', 'reviveShieldTurns', 'reviveShieldAmount']) {
    Object.defineProperty(deadTarget, field, {
      configurable: true,
      enumerable: false,
      get() {
        deadLedgerGetterCalls += 1;
        throw new Error('PRIVATE_DEAD_RECIPIENT_LEDGER');
      }
    });
  }
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
    chaosEruptionInputsProvider() {
      return { slashBase: 10, turnBonus: 1, evasionRolls: evasionRolls() };
    },
    chaosRecoveryHealMultiplierProvider() {
      return { complete: true, stage: 'pre_poison', multiplier: 1 };
    }
  });

  const prepared = lifecycle.prepareActorTurn([owner, ...enemies], owner.id);
  assert.equal(prepared.skip, false);
  assert.equal(deadLedgerGetterCalls, 0,
    'dead recipients must not have their unused HP/shield ledgers inspected');
}

// Non-Saint targets do not consume the Saint-only Miracle Thread field.
{
  const owner = combatant('chaos-owner-nonsaint-trigger', 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const enemies = makeTargets();
  let miracleThreadGetterCalls = 0;
  Object.defineProperty(enemies[0], 'miracleThreadUsed', {
    configurable: true,
    enumerable: false,
    get() {
      miracleThreadGetterCalls += 1;
      throw new Error('PRIVATE_NONSAINT_MIRACLE_THREAD');
    }
  });
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
    chaosEruptionInputsProvider() {
      return { slashBase: 10, turnBonus: 1, evasionRolls: evasionRolls() };
    },
    chaosRecoveryHealMultiplierProvider() {
      return { complete: true, stage: 'pre_poison', multiplier: 1 };
    }
  });

  const prepared = lifecycle.prepareActorTurn([owner, ...enemies], owner.id);
  assert.equal(prepared.skip, false);
  assert.equal(miracleThreadGetterCalls, 0,
    'non-Saint targets must not have the Saint-only trigger field inspected');
}

// Only the own-data outcomes for living Assassins are copied. An unrelated
// enumerable getter is ignored and never invoked by validation or snapshotting.
{
  const owner = combatant('chaos-owner-evasion-own-data-snapshot', 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const enemies = makeTargets();
  let irrelevantGetterCalls = 0;
  const outcomes = {
    'enemy-assassin-evaded': true,
    'enemy-assassin-hit': false
  };
  Object.defineProperty(outcomes, 'unrelated-enumerable-outcome', {
    configurable: true,
    enumerable: true,
    get() {
      irrelevantGetterCalls += 1;
      throw new Error('PRIVATE_UNRELATED_EVASION_OUTCOME');
    }
  });
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
    chaosEruptionInputsProvider() {
      return { slashBase: 10, turnBonus: 1, evasionRolls: outcomes };
    },
    chaosRecoveryHealMultiplierProvider() {
      return { complete: true, stage: 'pre_poison', multiplier: 1 };
    }
  });

  const prepared = lifecycle.prepareActorTurn([owner, ...enemies], owner.id);
  assert.equal(prepared.skip, false);
  assert.equal(irrelevantGetterCalls, 0,
    'unused provider evasion fields must not execute during the snapshot');
  const evasionEvents = prepared.events.filter(event =>
    event.phase === 'chaos_eruption' && event.source === 'Chaos Eruption');
  assert.equal(evasionEvents.find(event => event.targetId === 'enemy-assassin-evaded').evaded, true);
  assert.equal(evasionEvents.find(event => event.targetId === 'enemy-assassin-hit').evaded === true, false,
    'ordinary damage events are non-evaded when the evasion predicate is false');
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
            assert.equal(error.expectedEventCount, 1);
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

function assertChaosEruptionPreflightError({
  label,
  actorPatch = () => {},
  targetPatch = () => {},
  provider = () => ({ slashBase: 10, turnBonus: 1, evasionRolls: evasionRolls() }),
  expectedField,
  expectedTargetIndex,
  afterAssert = () => {}
}) {
  const actorId = 'PRIVATE_CHAOS_PREFLIGHT_ACTOR';
  const targetIds = [
    'PRIVATE_CHAOS_PREFLIGHT_TARGET_0',
    'PRIVATE_CHAOS_PREFLIGHT_TARGET_1',
    'PRIVATE_CHAOS_PREFLIGHT_TARGET_2',
    'PRIVATE_CHAOS_PREFLIGHT_TARGET_3'
  ];
  const owner = combatant(actorId, 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const targets = makeTargets();
  targets.forEach((target, index) => { target.id = targetIds[index]; });
  actorPatch(owner);
  targetPatch(targets);
  const roster = [owner, ...targets];
  const before = structuredClone(roster);
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
    ...(provider === null ? {} : { chaosEruptionInputsProvider: provider }),
    chaosRecoveryHealMultiplierProvider() {
      return { complete: true, stage: 'pre_poison', multiplier: 1 };
    }
  });
  assert.throws(() => lifecycle.prepareActorTurn(roster, owner.id), error => {
    assert.equal(error.code, 'NATIVE_TURN_CHAOS_ERUPTION_INPUT_INVALID', label);
    if (expectedField !== undefined) assert.equal(error.field, expectedField, label);
    if (expectedTargetIndex !== undefined) {
      assert.equal(error.targetIndex, expectedTargetIndex, label);
    }
    assertIdentityFreeError(error, [actorId, ...targetIds]);
    return true;
  }, label);
  assert.deepEqual(roster, before,
    label + ': failed preflight must leave the owner and recipient roster unchanged');
  afterAssert();
}

// Native Chaos Eruption preflight failures are diagnostics, not an alternate
// identity channel. Every path uses stable field/index/type summaries and
// excludes actor/recipient IDs, raw provider values and injected exceptions.
{
  let providerAccessorCalls = 0;
  const cases = [
    {
      label: 'missing input provider',
      provider: null,
      expectedField: 'chaosEruptionInputsProvider'
    },
    {
      label: 'invalid actor side',
      actorPatch: actor => { actor.side = null; },
      expectedField: 'side'
    },
    {
      label: 'overflowing Recovery input',
      actorPatch: actor => { actor.chaosRecoveryRate = Number.MAX_VALUE; },
      expectedField: 'chaosRecoveryRate'
    },
    {
      label: 'provider throws identity-bearing exception',
      provider: () => {
        throw new Error('private actor PRIVATE_CHAOS_PREFLIGHT_ACTOR and target PRIVATE_CHAOS_PREFLIGHT_TARGET_0');
      },
      expectedField: 'chaosEruptionInputsProvider'
    },
    {
      label: 'provider returns non-record',
      provider: () => null,
      expectedField: 'chaosEruptionInputsProvider'
    },
    {
      label: 'object Slash base',
      provider: () => ({
        slashBase: { targetId: 'PRIVATE_CHAOS_PREFLIGHT_TARGET_0' },
        turnBonus: 1,
        evasionRolls: evasionRolls()
      }),
      expectedField: 'slashBase'
    },
    {
      label: 'provider output accessor is not invoked',
      provider: (() => {
        const provider = () => {
          const result = { turnBonus: 1, evasionRolls: evasionRolls() };
          Object.defineProperty(result, 'slashBase', {
            enumerable: true,
            get() {
              providerAccessorCalls += 1;
              throw new Error('PRIVATE_CHAOS_PREFLIGHT_ACTOR PRIVATE_CHAOS_PREFLIGHT_TARGET_0');
            }
          });
          return result;
        };
        return provider;
      })(),
      expectedField: 'slashBase',
      afterAssert: () => assert.equal(providerAccessorCalls, 0)
    },
    {
      label: 'provider descriptor trap failure is normalized',
      provider: () => new Proxy({
        slashBase: 10, turnBonus: 1, evasionRolls: evasionRolls()
      }, {
        getOwnPropertyDescriptor(target, field) {
          if (field === 'slashBase') {
            throw new Error('PRIVATE_CHAOS_PREFLIGHT_TARGET_0');
          }
          return Reflect.getOwnPropertyDescriptor(target, field);
        }
      }),
      expectedField: 'slashBase'
    },
    {
      label: 'own Assassin evasion getter is rejected without invocation',
      provider: (() => {
        let getterCalls = 0;
        const provider = () => {
          const outcomes = {};
          Object.defineProperty(outcomes, 'PRIVATE_CHAOS_PREFLIGHT_TARGET_1', {
            enumerable: true,
            get() {
              getterCalls += 1;
              return true;
            }
          });
          return { slashBase: 10, turnBonus: 1, evasionRolls: outcomes };
        };
        provider.afterAssert = () => assert.equal(getterCalls, 0,
          'an own evasion getter returning Boolean must never execute');
        return provider;
      })(),
      expectedField: 'evasionRolls',
      expectedTargetIndex: 1,
      afterAssert: () => {}
    },
    {
      label: 'inherited Assassin evasion Boolean is rejected',
      provider: () => {
        const outcomes = Object.create({
          PRIVATE_CHAOS_PREFLIGHT_TARGET_1: true
        });
        return { slashBase: 10, turnBonus: 1, evasionRolls: outcomes };
      },
      expectedField: 'evasionRolls',
      expectedTargetIndex: 1
    },
    {
      label: 'Assassin evasion descriptor trap failure is normalized once',
      provider: (() => {
        let descriptorTrapCalls = 0;
        const provider = () => {
          const outcomes = new Proxy({
            PRIVATE_CHAOS_PREFLIGHT_TARGET_1: true
          }, {
            getOwnPropertyDescriptor(target, key) {
              if (key === 'PRIVATE_CHAOS_PREFLIGHT_TARGET_1') {
                descriptorTrapCalls += 1;
                throw new Error('PRIVATE_CHAOS_PREFLIGHT_TARGET_1');
              }
              return Reflect.getOwnPropertyDescriptor(target, key);
            }
          });
          return { slashBase: 10, turnBonus: 1, evasionRolls: outcomes };
        };
        provider.afterAssert = () => assert.equal(descriptorTrapCalls, 1,
          'the failing evasion descriptor trap must be called once');
        return provider;
      })(),
      expectedField: 'evasionRolls',
      expectedTargetIndex: 1
    },
    {
      label: 'non-object evasion ledger',
      provider: () => ({ slashBase: 10, turnBonus: 1, evasionRolls: [] }),
      expectedField: 'evasionRolls'
    },
    {
      label: 'overflowing damage arithmetic',
      provider: () => ({
        slashBase: Number.MAX_VALUE,
        turnBonus: Number.MAX_VALUE,
        evasionRolls: evasionRolls()
      }),
      expectedField: 'rawDamage'
    },
    {
      label: 'non-Boolean recipient life state',
      targetPatch: targets => { targets[0].alive = 'true'; },
      expectedField: 'alive',
      expectedTargetIndex: 0
    },
    {
      label: 'inconsistent recipient HP',
      targetPatch: targets => { targets[0].hp = 0; },
      expectedField: 'hp/maxHP',
      expectedTargetIndex: 0
    },
    {
      label: 'invalid shield ledger',
      targetPatch: targets => { targets[0].shield = -1; },
      expectedField: 'shield/reviveShield',
      expectedTargetIndex: 0
    },
    {
      label: 'unresolved shield damage state',
      targetPatch: targets => { delete targets[0].oathShieldLayer; },
      expectedField: 'shieldDamageState',
      expectedTargetIndex: 0
    },
    {
      label: 'missing combat class',
      targetPatch: targets => { targets[0].class = ''; },
      expectedField: 'class',
      expectedTargetIndex: 0
    },
    {
      label: 'missing Saint-specific trigger state',
      targetPatch: targets => {
        targets[0].class = 'Saint';
        delete targets[0].miracleThreadUsed;
      },
      expectedField: 'miracleThreadUsed',
      expectedTargetIndex: 0
    },
    {
      label: 'missing Assassin evasion outcome',
      provider: () => ({ slashBase: 10, turnBonus: 1, evasionRolls: {} }),
      expectedField: 'evasionRolls',
      expectedTargetIndex: 1
    }
  ];
  for (const scenario of cases) {
    const { afterAssert, ...preflightScenario } = scenario;
    assertChaosEruptionPreflightError({
      ...preflightScenario,
      afterAssert: afterAssert || scenario.provider?.afterAssert || (() => {})
    });
  }
}


// A live recipient's shield snapshot is taken before any aggregate or
// Revive [[Get]]. Both root and nested accessors are rejected identity-free.
function assertChaosTargetShieldAccessor({ nested }) {
  const owner = combatant('PRIVATE_CHAOS_SHIELD_OWNER', 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const target = combatant('PRIVATE_CHAOS_SHIELD_TARGET', 'enemy');
  const originalHp = target.hp;
  api.effects.applyRadiantGuardShield(target, { connectedHit: true });
  const layer = target.radiantGuardShieldLayer;
  let getterCalls = 0;
  let providerCalls = 0;
  if (nested) {
    const originalRemaining = layer.remaining;
    Object.defineProperty(layer, 'remaining', {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return originalRemaining; }
    });
  } else {
    Object.defineProperty(target, 'shield', {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; throw new Error('Chaos target shield getter must not run'); }
    });
  }
  const shieldDescriptor = Object.getOwnPropertyDescriptor(target, 'shield');
  const remainingDescriptor = Object.getOwnPropertyDescriptor(layer, 'remaining');
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
    chaosEruptionInputsProvider() {
      providerCalls += 1;
      return { slashBase: 10, turnBonus: 1, evasionRolls: {} };
    },
    chaosRecoveryHealMultiplierProvider() {
      return { complete: true, stage: 'pre_poison', multiplier: 1 };
    }
  });
  assert.throws(() => lifecycle.prepareActorTurn([owner, target], owner.id), error => {
    assert.equal(error.code, 'NATIVE_TURN_CHAOS_ERUPTION_INPUT_INVALID');
    assert.equal(error.field, 'shieldDamageState');
    assert.equal(error.targetIndex, 0);
    assertIdentityFreeError(error, [owner.id, target.id]);
    return true;
  });
  assert.equal(getterCalls, 0, 'Chaos Eruption must not invoke target shield accessors');
  assert.equal(providerCalls, 0, 'target shield preflight must run before the provider receives a roster clone');
  assert.equal(target.hp, originalHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'shield'), shieldDescriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(layer, 'remaining'), remainingDescriptor);
  assert.equal(owner.chaosMarks, 9);
  assert.equal(owner.chaosRecoveryChains.length, 0);
}
assertChaosTargetShieldAccessor({ nested: false });
assertChaosTargetShieldAccessor({ nested: true });

// Defeated recipients remain represented in the provider's roster identity
// context, but their unused shield/Revive properties must not be cloned. These
// enumerable root and nested accessors would run under structuredClone(roster)
// if the dead row were passed through unchanged.
{
  const owner = combatant('PRIVATE_CHAOS_DEAD_SHIELD_OWNER', 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const deadTarget = combatant('PRIVATE_CHAOS_DEAD_SHIELD_TARGET', 'enemy');
  api.effects.applyRadiantGuardShield(deadTarget, { connectedHit: true });
  deadTarget.alive = false;
  deadTarget.hp = 0;
  const originalHp = deadTarget.hp;
  const layer = deadTarget.radiantGuardShieldLayer;
  const originalRemaining = layer.remaining;
  let getterCalls = 0;
  let providerCalls = 0;
  let providerRoster = null;
  let providerEnemies = null;
  let recoveryProviderCalls = 0;
  let recoveryProviderRoster = null;
  Object.defineProperty(deadTarget, 'shield', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('dead Chaos target aggregate shield getter must not run');
    }
  });
  Object.defineProperty(layer, 'remaining', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('dead Chaos target nested layer getter must not run');
    }
  });
  const shieldDescriptor = Object.getOwnPropertyDescriptor(deadTarget, 'shield');
  const remainingDescriptor = Object.getOwnPropertyDescriptor(layer, 'remaining');
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
    chaosEruptionInputsProvider(input) {
      providerCalls += 1;
      providerRoster = input.roster;
      providerEnemies = input.enemies;
      return { slashBase: 10, turnBonus: 1, evasionRolls: {} };
    },
    chaosRecoveryHealMultiplierProvider(input) {
      recoveryProviderCalls += 1;
      recoveryProviderRoster = input.roster;
      return { complete: true, stage: 'pre_poison', multiplier: 1 };
    }
  });

  assert.doesNotThrow(() => lifecycle.prepareActorTurn([owner, deadTarget], owner.id));
  assert.equal(providerCalls, 1);
  assert.equal(getterCalls, 0,
    'provider cloning must omit unused enumerable HP/shield ledgers on defeated recipients');
  assert.deepEqual(providerRoster[1], {
    id: deadTarget.id, side: 'enemy', alive: false
  }, 'the roster projection retains the dead recipient identity and liveness only');
  assert.deepEqual(providerEnemies[0], {
    id: deadTarget.id, side: 'enemy', alive: false
  }, 'the enemy projection preserves dead-recipient exclusion without its shield ledger');
  assert.equal(Object.prototype.hasOwnProperty.call(providerRoster[1], 'shield'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(providerRoster[1], 'radiantGuardShieldLayer'), false);
  assert.equal(recoveryProviderCalls, 1,
    'the subsequent Recovery projection must still reach its provider after safe roster preparation');
  assert.deepEqual(recoveryProviderRoster[1], {
    id: deadTarget.id, side: 'enemy', alive: false
  }, 'the later Recovery provider must reuse the same dead-recipient identity-only contract');
  assert.equal(Object.prototype.hasOwnProperty.call(recoveryProviderRoster[1], 'shield'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(recoveryProviderRoster[1], 'radiantGuardShieldLayer'), false);
  assert.equal(deadTarget.hp, originalHp);
  assert.deepEqual(Object.getOwnPropertyDescriptor(deadTarget, 'shield'), shieldDescriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(layer, 'remaining'), remainingDescriptor);
  assert.equal(getterCalls, 0);
}

// The shared shield projection also owns the two top-level Revive fields.
// Exercise each through the real Chaos Eruption owner-start consumer so the
// preflight cannot accidentally protect aggregate shield while leaving a
// direct Revive [[Get]] ahead of its descriptor gate.
for (const field of ['reviveShieldTurns', 'reviveShieldAmount']) {
  const owner = combatant('PRIVATE_CHAOS_REVIVE_OWNER_' + field, 'ally', {
    chaosMarks: 9,
    chaosRecoveryRate: 0.1
  });
  const target = combatant('PRIVATE_CHAOS_REVIVE_TARGET_' + field, 'enemy');
  const originalHp = target.hp;
  const originalShield = target.shield;
  let getterCalls = 0;
  let providerCalls = 0;
  Object.defineProperty(target, field, {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('Chaos target ' + field + ' getter must not run');
    }
  });
  const accessorDescriptor = Object.getOwnPropertyDescriptor(target, field);
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
    chaosEruptionInputsProvider() {
      providerCalls += 1;
      return { slashBase: 10, turnBonus: 1, evasionRolls: {} };
    },
    chaosRecoveryHealMultiplierProvider() {
      return { complete: true, stage: 'pre_poison', multiplier: 1 };
    }
  });
  assert.throws(() => lifecycle.prepareActorTurn([owner, target], owner.id), error => {
    assert.equal(error.code, 'NATIVE_TURN_CHAOS_ERUPTION_INPUT_INVALID');
    assert.equal(error.field, 'shieldDamageState');
    assert.equal(error.targetIndex, 0);
    assertIdentityFreeError(error, [owner.id, target.id]);
    return true;
  }, field + ' own-data gate');
  assert.equal(getterCalls, 0, field + ' getter is never invoked');
  assert.equal(providerCalls, 0, field + ' preflight must precede provider roster cloning');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, field), accessorDescriptor,
    field + ' accessor descriptor remains unchanged');
  assert.equal(target.hp, originalHp, 'failed ' + field + ' preflight cannot damage the target');
  assert.equal(target.shield, originalShield, 'failed ' + field + ' preflight cannot change aggregate shield');
  assert.equal(owner.chaosMarks, 9, 'failed ' + field + ' preflight cannot consume Chaos Marks');
  assert.equal(owner.chaosRecoveryChains.length, 0,
    'failed ' + field + ' preflight cannot materialize Recovery chains');
}

// Chaos Marks and Recovery duration participate in the same owner-start phase
// decision as Poison/Bleed/Burn/Stun. A later callback-capable own-descriptor
// check cannot change either scalar after Native has captured the phase inputs.
// The external Proxy mutation is preserved, but the mixed snapshot rejects
// before provider results can commit HP, Recovery chains or the owner-start phase.
for (const scenario of [
  { field: 'chaosMarks', initial: 9, replacement: 0 },
  { field: 'chaosRecoveryTurns', initial: 0, replacement: 1 }
]) {
  const owner = combatant('chaos-owner-readset-' + scenario.field, 'ally', {
    chaosMarks: scenario.field === 'chaosMarks' ? scenario.initial : 0,
    chaosRecoveryTurns: scenario.field === 'chaosRecoveryTurns' ? scenario.initial : 0,
    chaosRecoveryRate: 0.1
  });
  const enemy = combatant('chaos-enemy-readset-' + scenario.field, 'enemy');
  const ownerHpBefore = owner.hp;
  const enemyHpBefore = enemy.hp;
  const originalDescriptor = Object.getOwnPropertyDescriptor(owner, scenario.field);
  const originalRecoveryTurns = owner.chaosRecoveryTurns;
  const originalChaosMarks = owner.chaosMarks;
  let changed = false;
  let chaosProviderCalls = 0;
  let recoveryProviderCalls = 0;
  const mutateCapturedStatus = () => {
    if (!changed) {
      changed = true;
      Object.defineProperty(owner, scenario.field, {
        ...originalDescriptor,
        value: scenario.replacement
      });
    }
  };
  if (scenario.field === 'chaosRecoveryTurns') {
    const originalQueueDescriptor = Object.getOwnPropertyDescriptor(owner, 'meteorQueue');
    const originalQueue = originalQueueDescriptor.value;
    // This ordinary own getter mutates Recovery after validateActorState
    // captured the counter; Native must recheck immediately after ledger
    // inspection, before classifying or executing later phases.
    Object.defineProperty(owner, 'meteorQueue', {
      configurable: true,
      enumerable: true,
      get() {
        mutateCapturedStatus();
        Object.defineProperty(owner, 'meteorQueue', {
          configurable: true,
          enumerable: true,
          writable: true,
          value: originalQueue
        });
        return originalQueue;
      }
    });
  }
  const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle({
    chaosEruptionInputsProvider() {
      chaosProviderCalls += 1;
      // Exercise the >=9 captured phase with a caller callback that mutates
      // the live actor only after Native has selected the Eruption path.
      if (scenario.field === 'chaosMarks') mutateCapturedStatus();
      return { slashBase: 10, turnBonus: 1, evasionRolls: { [enemy.id]: false } };
    },
    chaosRecoveryHealMultiplierProvider() {
      recoveryProviderCalls += 1;
      return { complete: true, stage: 'pre_poison', multiplier: 1 };
    }
  });

  assert.throws(() => lifecycle.prepareActorTurn([owner, enemy], owner.id), error => {
    const diagnostic = error && typeof error === 'object' ? {
      name: error.name,
      message: error.message,
      ownFields: Object.getOwnPropertyNames(error),
      code: error.code,
      field: error.field,
      reason: error.reason
    } : { thrownType: typeof error, thrownValue: String(error) };
    assert.equal(error.code, 'NATIVE_TURN_STATUS_STATE_INVALID',
      'unexpected error at Chaos read-set canary: ' + JSON.stringify(diagnostic));
    assert.equal(error.field, scenario.field);
    assert.equal(error.reason, 'read_set_changed');
    return true;
  }, scenario.field + ' drift after the source snapshot must reject before owner-start commit');
  assert.equal(changed, true,
    'the post-snapshot own queue getter must mutate the captured Chaos scalar');
  assert.deepEqual(Object.getOwnPropertyDescriptor(owner, scenario.field), {
    ...originalDescriptor,
    value: scenario.replacement
  }, 'the callback-owned mutation remains visible and is not overwritten by Engine rollback');
  assert.equal(owner.hp, ownerHpBefore, 'mixed Chaos state must not tick or heal the owner');
  assert.equal(enemy.hp, enemyHpBefore, 'mixed Chaos state must not damage an enemy');
  assert.equal(owner.chaosRecoveryTurns,
    scenario.field === 'chaosRecoveryTurns' ? scenario.replacement : originalRecoveryTurns);
  assert.equal(owner.chaosMarks,
    scenario.field === 'chaosMarks' ? scenario.replacement : originalChaosMarks);
  assert.deepEqual(owner.chaosRecoveryChains, [],
    'an uncommitted Chaos phase must not add or consume Recovery chains');
  assert.equal(owner.dotOwnerStartTicksApplied, false,
    'a rejected mixed Chaos snapshot must not consume the owner-start phase marker');
  if (scenario.field === 'chaosMarks') {
    assert.equal(chaosProviderCalls, 1,
      'the captured >=9 Chaos Marks snapshot must enter the Eruption provider path before final read-set rejection');
  } else {
    assert.equal(chaosProviderCalls, 0,
      'the Recovery-only drift case must not fabricate a Chaos Eruption phase');
  }
  assert.equal(recoveryProviderCalls, 0,
    'the drift is rejected at the first post-snapshot callback boundary, before Recovery multiplier input is requested');
}

console.log('Chaos Eruption recipient contract passed: direct and owner-turn events identify each living recipient; Assassin evasion and dead-target exclusion remain unchanged; no positional identity inference remains.');
