'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
global.__nativeRequire = require;
global.nativeRequire = require;
const Hybrid = require('../training/opponents/engine_hybrid_policy_r377.js');

const digest = value => String(value).repeat(64);
const input = {
  observation: { perspective: { actorRef: 'self:1' } },
  candidates: [{ handle: 'candidate:0' }, { handle: 'candidate:1' }]
};

function makePolicy(id, selectedHandle = 'candidate:0') {
  let selections = 0;
  let restores = 0;
  const policy = {
    id,
    version: 'r377-identity-fixture-v1',
    configSha256: digest(id === 'engine' ? 'a' : 'b'),
    selectAction() {
      selections += 1;
      return selectedHandle;
    },
    snapshotState() {
      return { selections };
    },
    restoreState(snapshot) {
      restores += 1;
      selections = snapshot.selections;
    }
  };
  return {
    policy,
    get selections() { return selections; },
    get restores() { return restores; }
  };
}

function compose(enginePolicy, gameManagedPolicy) {
  return Hybrid.createEnginePlusGameManagedSidePolicy({
    id: 'r377-component-identity-fixture',
    version: 'r377-component-identity-fixture-v1',
    engineActorRef: 'self:1',
    rosterSize: 1,
    enginePolicy,
    gameManagedPolicy
  });
}

// Stable callbacks retain the existing selector and branch-state round-trip.
{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed', 'candidate:1');
  const hybrid = compose(engine.policy, managed.policy);
  const expectedIdentity = {
    schema: 'veyra.engine_plus_game_managed_side_policy_r377_v1',
    id: 'r377-component-identity-fixture',
    version: 'r377-component-identity-fixture-v1',
    engineActorRef: 'self:1',
    rosterSize: 1,
    enginePolicy: {
      id: 'engine',
      version: 'r377-identity-fixture-v1',
      configSha256: digest('a'),
      stateful: true
    },
    gameManagedPolicy: {
      id: 'managed',
      version: 'r377-identity-fixture-v1',
      configSha256: digest('b'),
      stateful: true
    }
  };
  const expectedConfigSha256 = crypto.createHash('sha256')
    .update(JSON.stringify(expectedIdentity), 'utf8')
    .digest('hex');
  assert.equal(hybrid.configSha256, expectedConfigSha256,
    'captured callback references must not change the established R377 config digest');
  const baseline = hybrid.snapshotState();
  assert.equal(hybrid.selectAction(input), 'candidate:0');
  assert.equal(engine.selections, 1);
  hybrid.restoreState(baseline);
  assert.equal(engine.selections, 0);
  assert.equal(engine.restores, 1);
  assert.deepEqual(hybrid.snapshotState(), baseline);
}

// Replacing selectAction while preserving the public identity must fail before
// the replacement callback can change any branch's selected action.
{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  const hybrid = compose(engine.policy, managed.policy);
  let replacementCalls = 0;
  const originalConfigDigest = engine.policy.configSha256;
  engine.policy.selectAction = function replacementSelectAction() {
    replacementCalls += 1;
    return 'candidate:1';
  };
  assert.equal(engine.policy.configSha256, originalConfigDigest);
  assert.throws(() => hybrid.selectAction(input),
    error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
      && error.changedCallbacks.selectAction === true);
  assert.equal(replacementCalls, 0);
  assert.equal(engine.selections, 0);
}

// Snapshot and restore callbacks are part of the same immutable identity.
{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  const hybrid = compose(engine.policy, managed.policy);
  let replacementSnapshotCalls = 0;
  engine.policy.snapshotState = function replacementSnapshotState() {
    replacementSnapshotCalls += 1;
    return { selections: 999 };
  };
  assert.throws(() => hybrid.snapshotState(),
    error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
      && error.changedCallbacks.snapshotState === true);
  assert.equal(replacementSnapshotCalls, 0);
}

{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  const hybrid = compose(engine.policy, managed.policy);
  const baseline = hybrid.snapshotState();
  let replacementRestoreCalls = 0;
  engine.policy.restoreState = function replacementRestoreState() {
    replacementRestoreCalls += 1;
  };
  assert.throws(() => hybrid.restoreState(baseline),
    error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
      && error.changedCallbacks.restoreState === true);
  assert.equal(replacementRestoreCalls, 0);
}

// Accessor-backed callback surfaces are rejected without invoking getters.
{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  let getterCalls = 0;
  Object.defineProperty(engine.policy, 'selectAction', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return () => 'candidate:0';
    }
  });
  assert.throws(() => compose(engine.policy, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID');
  assert.equal(getterCalls, 0);
}

{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  let getterCalls = 0;
  Object.defineProperty(engine.policy, 'snapshotState', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return () => ({ selections: 0 });
    }
  });
  assert.throws(() => compose(engine.policy, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID');
  assert.equal(getterCalls, 0);
}

// A prototype-supplied selector is not an immutable own-data callback.
{
  const managed = makePolicy('managed');
  const inherited = Object.create({
    selectAction() {
      return 'candidate:0';
    }
  });
  Object.defineProperties(inherited, {
    id: { value: 'engine', enumerable: true },
    version: { value: 'r377-identity-fixture-v1', enumerable: true },
    configSha256: { value: digest('a'), enumerable: true }
  });
  assert.throws(() => compose(inherited, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID');
}

// A Proxy has trap must not be able to hide a prototype-supplied stateful
// pair. Inspect descriptors along the actual prototype chain without invoking
// callbacks or trusting the Proxy's "has" answer.
{
  let selectionCalls = 0;
  let stateMutations = 0;
  let hasTrapCalls = 0;
  const inheritedPolicyMethods = {
    snapshotState() {
      stateMutations += 1;
      return { stateMutations };
    },
    restoreState(snapshot) {
      stateMutations = snapshot.stateMutations;
    }
  };
  const target = Object.create(inheritedPolicyMethods);
  Object.defineProperties(target, {
    id: { value: 'engine', enumerable: true },
    version: { value: 'r377-identity-fixture-v1', enumerable: true },
    configSha256: { value: digest('a'), enumerable: true },
    selectAction: {
      enumerable: true,
      configurable: true,
      value() {
        selectionCalls += 1;
        stateMutations += 1;
        return 'candidate:0';
      }
    }
  });
  const proxied = new Proxy(target, {
    has(object, property) {
      if (property === 'snapshotState' || property === 'restoreState') {
        hasTrapCalls += 1;
        return false;
      }
      return Reflect.has(object, property);
    }
  });
  assert.equal(Reflect.has(proxied, 'snapshotState'), false,
    'the hostile Proxy fixture must actually hide the inherited snapshot method');
  assert.equal(Reflect.has(proxied, 'restoreState'), false,
    'the hostile Proxy fixture must actually hide the inherited restore method');
  assert.equal(hasTrapCalls, 2);
  hasTrapCalls = 0;
  const managed = makePolicy('managed');
  assert.throws(() => compose(proxied, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /inherited|prototype/.test(error.message));
  assert.equal(hasTrapCalls, 0,
    'callback discovery must not consult the Proxy has trap');
  assert.equal(selectionCalls, 0,
    'the hidden inherited stateful pair must be rejected before selection');
  assert.equal(stateMutations, 0,
    'the rejected component must not mutate policy state');
}

// An extensible Proxy can also lie about its prototype. First make the
// component target non-extensible so Proxy invariants anchor getPrototypeOf;
// then the false null result must fail before the component can be treated as
// stateless or selected.
{
  let selectionCalls = 0;
  let stateMutations = 0;
  let hasTrapCalls = 0;
  let getPrototypeOfCalls = 0;
  const prototype = {
    snapshotState() {
      stateMutations += 1;
      return { stateMutations };
    },
    restoreState(snapshot) {
      stateMutations = snapshot.stateMutations;
    }
  };
  const target = Object.create(prototype);
  Object.defineProperties(target, {
    id: { value: 'engine', enumerable: true },
    version: { value: 'r377-identity-fixture-v1', enumerable: true },
    configSha256: { value: digest('a'), enumerable: true },
    selectAction: {
      enumerable: true,
      value() {
        selectionCalls += 1;
        stateMutations += 1;
        return 'candidate:0';
      }
    }
  });
  assert.equal(Object.isExtensible(target), true);
  const proxied = new Proxy(target, {
    has(object, property) {
      if (property === 'snapshotState' || property === 'restoreState') {
        hasTrapCalls += 1;
        return false;
      }
      return Reflect.has(object, property);
    },
    getPrototypeOf() {
      getPrototypeOfCalls += 1;
      return null;
    }
  });
  assert.equal(Reflect.has(proxied, 'snapshotState'), false);
  assert.equal(Reflect.has(proxied, 'restoreState'), false);
  assert.equal(hasTrapCalls, 2);
  hasTrapCalls = 0;
  const managed = makePolicy('managed');
  assert.throws(() => compose(proxied, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /stable non-extensible object and prototype/.test(error.message));
  assert.equal(Object.isExtensible(target), false,
    'the policy reflection boundary must anchor the Proxy target before prototype inspection');
  assert.ok(getPrototypeOfCalls > 0);
  assert.equal(hasTrapCalls, 0,
    'the state-hook classification must never rely on the Proxy has trap');
  assert.equal(selectionCalls, 0,
    'a Proxy that lies about its prototype must be rejected before selection');
  assert.equal(stateMutations, 0,
    'the rejected Proxy must not snapshot, restore or mutate component state');
}

// Prototype inspection failures must fail closed rather than treating an
// uninspectable hook surface as stateless.
{
  let selectionCalls = 0;
  const target = {
    id: 'engine',
    version: 'r377-identity-fixture-v1',
    configSha256: digest('a'),
    selectAction() {
      selectionCalls += 1;
      return 'candidate:0';
    }
  };
  const proxied = new Proxy(target, {
    getPrototypeOf() {
      throw new Error('prototype reflection blocked');
    }
  });
  const managed = makePolicy('managed');
  assert.throws(() => compose(proxied, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /stable non-extensible object and prototype/.test(error.message));
  assert.equal(selectionCalls, 0);
}

{
  let selectionCalls = 0;
  let stateMutations = 0;
  const target = {
    id: 'engine',
    version: 'r377-identity-fixture-v1',
    configSha256: digest('a'),
    selectAction() {
      selectionCalls += 1;
      return 'candidate:0';
    },
    snapshotState() {
      stateMutations += 1;
      return { stateMutations };
    },
    restoreState(snapshot) {
      stateMutations = snapshot.stateMutations;
    }
  };
  const proxied = new Proxy(target, {
    getOwnPropertyDescriptor(object, property) {
      if (property === 'snapshotState') {
        throw new Error('own callback descriptor reflection blocked');
      }
      return Reflect.getOwnPropertyDescriptor(object, property);
    }
  });
  const managed = makePolicy('managed');
  assert.throws(() => compose(proxied, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /could not be inspected safely/.test(error.message));
  assert.equal(selectionCalls, 0);
  assert.equal(stateMutations, 0);
}

// A failing restore may mutate the public callback property before throwing.
// Rollback must still call the captured original restore function, not the
// replacement installed by the failing callback.
{
  let stateValue = 7;
  let originalRestoreCalls = 0;
  let replacementRestoreCalls = 0;
  const engine = {
    id: 'engine',
    version: 'r377-identity-fixture-v1',
    configSha256: digest('a'),
    selectAction() {
      return 'candidate:0';
    },
    snapshotState() {
      return { stateValue };
    },
    restoreState(snapshot) {
      originalRestoreCalls += 1;
      if (snapshot.fail === true) {
        this.restoreState = function injectedRestore() {
          replacementRestoreCalls += 1;
        };
        throw new Error('synthetic restore failure');
      }
      stateValue = snapshot.stateValue;
    }
  };
  const managed = makePolicy('managed');
  const hybrid = compose(engine, managed.policy);
  const before = hybrid.snapshotState();
  const malformedBranch = structuredClone(before);
  malformedBranch.components.engine.state = { stateValue: 99, fail: true };
  assert.throws(() => hybrid.restoreState(malformedBranch),
    error => error.message === 'synthetic restore failure');
  assert.equal(stateValue, 7,
    'rollback must restore the pre-attempt component state');
  assert.equal(originalRestoreCalls, 2,
    'the captured restore callback must perform both the failing attempt and rollback');
  assert.equal(replacementRestoreCalls, 0,
    'rollback must not dispatch through the component object after its callback changed');
  assert.throws(() => hybrid.selectAction(input),
    error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
      && error.changedCallbacks.restoreState === true,
    'the now-mutated component must fail closed on the next operation');
}

process.stdout.write('R377 component callback identity contract passed.\n');
