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
  const description = hybrid.describe();
  const publicComponentKeys = ['configSha256', 'id', 'stateful', 'version'];
  assert.deepEqual(Object.keys(description.enginePolicy).sort(), publicComponentKeys,
    'describe() preserves the historical four-field Engine component metadata');
  assert.deepEqual(Object.keys(description.gameManagedPolicy).sort(), publicComponentKeys,
    'describe() preserves the historical four-field game-managed component metadata');
  assert.doesNotThrow(() => structuredClone(description),
    'public descriptive metadata remains cloneable and does not expose private callbacks');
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

// A hostile Proxy cannot hide inherited state hooks with its has trap.
// Native policy classification rejects the Proxy before any reflection trap,
// selector, snapshot or restore callback can execute.
{
  let selectionCalls = 0;
  let stateMutations = 0;
  let hasTrapCalls = 0;
  let getPrototypeOfCalls = 0;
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
    },
    getPrototypeOf() {
      getPrototypeOfCalls += 1;
      return null;
    }
  });
  const managed = makePolicy('managed');
  assert.throws(() => compose(proxied, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /must not be a Proxy object/.test(error.message));
  assert.equal(hasTrapCalls, 0, 'native Proxy rejection must precede the has trap');
  assert.equal(getPrototypeOfCalls, 0, 'native Proxy rejection must precede getPrototypeOf');
  assert.equal(Object.isExtensible(target), true,
    'rejecting the wrapper must not mutate caller-owned target extensibility');
  assert.equal(selectionCalls, 0, 'the rejected component must not be selected');
  assert.equal(stateMutations, 0, 'the rejected component must not mutate policy state');
}

// Exact reviewed escape: an extensible target inherits a stateful snapshot /
// restore pair, while its Proxy claims a null prototype and hides both names.
// No descriptor walk through this untrusted Proxy is allowed to classify it
// as stateless.
{
  let hasCalls = 0;
  let prototypeCalls = 0;
  let selectionCalls = 0;
  let stateMutations = 0;
  const inheritedStateful = {
    snapshotState() {
      stateMutations += 1;
      return { stateMutations };
    },
    restoreState(snapshot) {
      stateMutations = snapshot.stateMutations;
    }
  };
  const target = Object.create(inheritedStateful);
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
  assert.equal(Object.isExtensible(target), true);
  const proxied = new Proxy(target, {
    getPrototypeOf() {
      prototypeCalls += 1;
      return null;
    },
    has(object, property) {
      if (property === 'snapshotState' || property === 'restoreState') {
        hasCalls += 1;
        return false;
      }
      return Reflect.has(object, property);
    }
  });
  const managed = makePolicy('managed');
  assert.throws(() => compose(proxied, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /must not be a Proxy object/.test(error.message));
  assert.equal(prototypeCalls, 0, 'do not trust a false null-prototype report');
  assert.equal(hasCalls, 0, 'do not trust the Proxy has trap');
  assert.equal(Object.isExtensible(target), true, 'do not seal or otherwise mutate the target');
  assert.equal(selectionCalls, 0, 'reject before component selection');
  assert.equal(stateMutations, 0, 'reject before snapshots, restores or state mutation');
}

// A Proxy prototype is equally untrusted even when the component itself is a
// plain object. Reject the prototype before asking its own-property trap for
// snapshotState or restoreState.
{
  let descriptorTrapCalls = 0;
  let prototypeTrapCalls = 0;
  let selectionCalls = 0;
  const proxyPrototype = new Proxy({}, {
    getOwnPropertyDescriptor(object, property) {
      if (property === 'snapshotState' || property === 'restoreState') {
        descriptorTrapCalls += 1;
        throw new Error('proxy prototype descriptor trap must not run');
      }
      return Reflect.getOwnPropertyDescriptor(object, property);
    },
    getPrototypeOf(object) {
      prototypeTrapCalls += 1;
      return Reflect.getPrototypeOf(object);
    }
  });
  const target = Object.create(proxyPrototype);
  Object.defineProperties(target, {
    id: { value: 'engine', enumerable: true },
    version: { value: 'r377-identity-fixture-v1', enumerable: true },
    configSha256: { value: digest('a'), enumerable: true },
    selectAction: {
      enumerable: true,
      value() {
        selectionCalls += 1;
        return 'candidate:0';
      }
    }
  });
  const managed = makePolicy('managed');
  assert.throws(() => compose(target, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /prototype chain must not contain Proxy objects/.test(error.message));
  assert.equal(descriptorTrapCalls, 0);
  assert.equal(prototypeTrapCalls, 0);
  assert.equal(selectionCalls, 0);
}

// A revoked Proxy also fails closed without invoking its revoked traps.
{
  const pair = Proxy.revocable({
    id: 'engine',
    version: 'r377-identity-fixture-v1',
    configSha256: digest('a'),
    selectAction() {
      throw new Error('revoked Proxy selector must not run');
    }
  }, {});
  pair.revoke();
  const managed = makePolicy('managed');
  assert.throws(() => compose(pair.proxy, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /must not be a Proxy object/.test(error.message));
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

// The same immutable callback identity applies to the separately routed
// game-managed component, not only the Engine-controlled actor.
{
  const makeHybrid = (enginePolicy, gameManagedPolicy) =>
    Hybrid.createEnginePlusGameManagedSidePolicy({
      id: 'r377-managed-component-identity-fixture',
      version: 'r377-managed-component-identity-fixture-v1',
      engineActorRef: 'self:1',
      rosterSize: 5,
      enginePolicy,
      gameManagedPolicy
    });
  const managedInput = {
    ...input,
    observation: { perspective: { actorRef: 'self:2' } }
  };

  {
    const engine = makePolicy('engine');
    const managed = makePolicy('managed');
    const hybrid = makeHybrid(engine.policy, managed.policy);
    let replacementCalls = 0;
    managed.policy.selectAction = function replacementManagedSelectAction() {
      replacementCalls += 1;
      return 'candidate:1';
    };
    assert.throws(() => hybrid.selectAction(managedInput),
      error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
        && error.changedCallbacks.selectAction === true);
    assert.equal(replacementCalls, 0,
      'replacement game-managed selector must fail before invocation');
    assert.equal(managed.selections, 0);
  }

  {
    const engine = makePolicy('engine');
    const managed = makePolicy('managed');
    const hybrid = makeHybrid(engine.policy, managed.policy);
    let replacementCalls = 0;
    managed.policy.snapshotState = function replacementManagedSnapshotState() {
      replacementCalls += 1;
      return { selections: 999 };
    };
    assert.throws(() => hybrid.snapshotState(),
      error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
        && error.changedCallbacks.snapshotState === true);
    assert.equal(replacementCalls, 0,
      'replacement game-managed snapshot must fail before invocation');
  }

  {
    const engine = makePolicy('engine');
    const managed = makePolicy('managed');
    const hybrid = makeHybrid(engine.policy, managed.policy);
    const baseline = hybrid.snapshotState();
    let replacementCalls = 0;
    managed.policy.restoreState = function replacementManagedRestoreState() {
      replacementCalls += 1;
    };
    assert.throws(() => hybrid.restoreState(baseline),
      error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
        && error.changedCallbacks.restoreState === true);
    assert.equal(replacementCalls, 0,
      'replacement game-managed restore must fail before invocation');
  }
}

process.stdout.write('R377 component callback identity contract passed.\n');
