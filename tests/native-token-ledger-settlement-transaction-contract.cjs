'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = require('../src/core/effects.js');
const NativeTransition = require('../src/core/native_transition.js');
const skillRules = require('../src/core/skill_rules.js');
const { RandomStream } = require('../src/core/random_triggers.js');

function makeRoster({ tokensMax = 40 } = {}) {
  return [
    effects.makeCombatant({
      id: 'token-ledger-owner', side: 'ally', class: 'Cleric',
      hp: 1000, maxHP: 1000, tokens: 10, tokensMax,
      resource: 0, resourceMax: 100, advancedResourceName: 'Grace'
    }),
    effects.makeCombatant({
      id: 'token-ledger-target', side: 'enemy', class: 'Warrior',
      hp: 1000, maxHP: 1000, tokens: 20, tokensMax: 40,
      resource: 0, resourceMax: 100, advancedResourceName: 'Rage'
    })
  ];
}

function action() {
  return {
    actorId: 'token-ledger-owner',
    targetId: 'token-ledger-target',
    skill: skillRules.getSkill('Heal'),
    turnBonus: 0,
    resourceTransition: null,
    tokenTransition: {
      cost: 5,
      gain: 4,
      max: 40,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
}

function transitionWith(resolver) {
  return NativeTransition.createNativeActionTransition({
    actionResolvers: { Heal: resolver }
  });
}

function execute(resolver, options = {}) {
  const roster = makeRoster(options);
  const result = transitionWith(resolver)(roster, action(), {
    rng: new RandomStream(731), eventKey: 'native-token-ledger-contract'
  });
  return { roster, result };
}

function noMutationResolver({ state }) {
  return { afterState: state.slice(), mutations: [], uncertainty: [] };
}

// The ordinary resolver path retains the exact fixed-cost/after-action gain
// semantics while publishing the committed post-settlement token balance.
{
  const { result } = execute(noMutationResolver);
  const actor = result.afterState.find(unit => unit.id === 'token-ledger-owner');
  assert.equal(actor.tokens, 9);
  assert.equal(actor.tokensMax, 40);
  assert.equal(result.events[0].tokenCost, 5);
  assert.equal(result.events[0].tokenGain, 4);
  assert.equal(result.events[0].tokensAfter, 9);
}

// A custom resolver may not replace the bridge-owned token balance with an
// accessor which claims to be unchanged. The validator must reject by
// descriptor before invoking either getter or setter.
{
  let getterCalls = 0;
  let setterCalls = 0;
  const roster = makeRoster();
  const failure = (() => {
    try {
      transitionWith(({ state }) => {
        Object.defineProperty(state[0], 'tokens', {
          configurable: true,
          enumerable: true,
          get() { getterCalls += 1; return 10; },
          set() { setterCalls += 1; }
        });
        return { afterState: state.slice(), mutations: [], uncertainty: [] };
      })(roster, action(), {
        rng: new RandomStream(732), eventKey: 'native-token-ledger-accessor'
      });
      return null;
    } catch (error) {
      return error;
    }
  })();
  assert.equal(failure?.code, 'STRATEGY_TOKEN_LEDGER_STATE_INVALID');
  assert.equal(failure?.field, 'tokens');
  assert.equal(failure?.reason, 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(setterCalls, 0);
  assert.equal(roster[0].tokens, 10,
    'a resolver-owned accessor must not mutate the caller-owned source roster');
}

// A Proxy get trap cannot override a token value that was already
// established by a valid own data descriptor. Resolver-mutation validation
// must reuse its descriptor snapshot all the way through the manifest audit.
{
  let tokenGetCalls = 0;
  const roster = makeRoster();
  const proxyActor = new Proxy(roster[0], {
    get(target, key, receiver) {
      if (key === 'tokens' || key === 'tokensMax') {
        tokenGetCalls += 1;
        return 0;
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const tokenLedger = {
    before: 10, afterCost: 5, cost: 5,
    costPhase: 'after_action'
  };
  const validated = NativeTransition.validateResolverMutation(
    roster, [proxyActor, roster[1]], { mutations: [] }, action(), tokenLedger
  );
  assert.strictEqual(validated[0], proxyActor);
  assert.equal(tokenGetCalls, 0,
    'resolver token validation and manifest comparison must never invoke token [[Get]] traps');
}

// Reflect.set returning true is not proof of settlement. Roll the exact token
// descriptor back when a Proxy acknowledges but discards the requested value.
{
  let setCalls = 0;
  let rawActor;
  const roster = makeRoster();
  assert.throws(() => transitionWith(({ state }) => {
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      set(target, key, value) {
        if (key === 'tokens') {
          setCalls += 1;
          return true;
        }
        return Reflect.set(target, key, value, target);
      }
    });
    return { afterState: [proxyActor, state[1]], mutations: [], uncertainty: [] };
  })(roster, action(), {
    rng: new RandomStream(733), eventKey: 'native-token-ledger-noop-write'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
    && error.field === 'tokens' && error.reason === 'postcondition_mismatch');
  assert.equal(setCalls, 1);
  assert.equal(rawActor.tokens, 10);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokens'), {
    value: 10, writable: true, enumerable: true, configurable: true
  });
  assert.equal(roster[0].tokens, 10);
}

// The optional maximum is part of the same ledger write. A no-op max write
// after the balance changed must restore the original pair before failing.
{
  let maxSetCalls = 0;
  let rawActor;
  const roster = makeRoster({ tokensMax: null });
  assert.throws(() => transitionWith(({ state }) => {
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      set(target, key, value) {
        if (key === 'tokensMax') {
          maxSetCalls += 1;
          return true;
        }
        return Reflect.set(target, key, value, target);
      }
    });
    return { afterState: [proxyActor, state[1]], mutations: [], uncertainty: [] };
  })(roster, action(), {
    rng: new RandomStream(734), eventKey: 'native-token-ledger-max-noop'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
    && error.field === 'tokensMax' && error.reason === 'postcondition_mismatch');
  assert.equal(maxSetCalls, 1);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokens'), {
    value: 10, writable: true, enumerable: true, configurable: true
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokensMax'), {
    value: null, writable: true, enumerable: true, configurable: true
  });
  assert.equal(roster[0].tokens, 10);
}

// A reverse-order rollback trap can corrupt the already-restored maximum.
// The whole original pair must be checked after all restores, and the failure
// must not be downgraded to an ordinary forward-write rejection.
{
  let rawActor;
  const roster = makeRoster({ tokensMax: null });
  assert.throws(() => transitionWith(({ state }) => {
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      set(target, key, value) {
        if (key === 'tokensMax') return true;
        return Reflect.set(target, key, value, target);
      },
      defineProperty(target, key, descriptor) {
        const accepted = Reflect.defineProperty(target, key, descriptor);
        if (accepted && key === 'tokens' && Object.is(descriptor.value, 10)) {
          Reflect.defineProperty(target, 'tokensMax', {
            value: 40, writable: true, enumerable: true, configurable: true
          });
        }
        return accepted;
      }
    });
    return { afterState: [proxyActor, state[1]], mutations: [], uncertainty: [] };
  })(roster, action(), {
    rng: new RandomStream(735), eventKey: 'native-token-ledger-rollback-reentrancy'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_ROLLBACK_FAILED'
    && error.field === 'tokensMax'
    && error.reason === 'final_restore_postcondition_mismatch');
  assert.equal(rawActor.tokens, 10);
  assert.equal(rawActor.tokensMax, 40,
    'the intentionally reentrant rollback defect remains detected rather than returned as a valid state');
  assert.equal(roster[0].tokens, 10,
    'the failed detached transition never mutates the original caller roster');
}

// Resolver-owned token ledgers are immutable by descriptor as well as value.
// These changes keep the same enumerable key and numeric value, so an
// Object.keys()/value-only mutation audit would silently accept them.
{
  for (const [unitIndex, field, patch] of [
    [0, 'tokens', { configurable: false }],
    [1, 'tokensMax', { writable: false }]
  ]) {
    const roster = makeRoster();
    const unitId = roster[unitIndex].id;
    assert.throws(() => transitionWith(({ state }) => {
      const before = Object.getOwnPropertyDescriptor(state[unitIndex], field);
      Object.defineProperty(state[unitIndex], field, { ...before, ...patch });
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    })(roster, action(), {
      rng: new RandomStream(736 + unitIndex),
      eventKey: `native-token-ledger-descriptor-change-${field}`
    }), error => error?.code === 'STRATEGY_RESOLVER_TOKEN_MUTATION'
      && error.unitId === unitId
      && error.field === 'tokens'
      && error.reason === 'descriptor_changed',
    `resolver descriptor changes to ${unitId}.${field} must be rejected`);
    assert.equal(Object.getOwnPropertyDescriptor(roster[unitIndex], field).writable, true,
      'the detached resolver state must not alter the caller roster descriptor');
    assert.equal(Object.getOwnPropertyDescriptor(roster[unitIndex], field).configurable, true,
      'the detached resolver state must not alter the caller roster configurability');
  }
}

console.log('Native token ledger settlement own-data transaction contract passed.');
