'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const { currentActorIdFromSnapshot } = require('../src/core/turn_scheduler.js');

// Current actor identity must come from own-data source fields. Keep the
// documented d.state -> state -> root fallback and finite numeric key support.
assert.equal(currentActorIdFromSnapshot({
  d: { state: { turn: { key: 'source-actor-a' } } }
}), 'source-actor-a');
assert.equal(currentActorIdFromSnapshot({
  d: { state: null },
  state: { turn: { key: 'source-actor-b' } }
}), 'source-actor-b');
assert.equal(currentActorIdFromSnapshot({
  turn: { key: 0 }
}), '0');

// Inherited values are not observations and cannot choose the active actor.
const inheritedKey = Object.create({ key: 'forged-inherited-actor' });
assert.throws(() => currentActorIdFromSnapshot({ state: { turn: inheritedKey } }),
  error => error.code === 'TURN_SCHEDULER_SNAPSHOT_TURN_KEY_MISSING');
const inheritedState = Object.create({ state: { turn: { key: 'forged-inherited-state' } } });
assert.throws(() => currentActorIdFromSnapshot(inheritedState),
  error => error.code === 'TURN_SCHEDULER_SNAPSHOT_TURN_KEY_MISSING');
const inheritedNestedState = Object.create({ state: { turn: { key: 'forged-d-state' } } });
assert.throws(() => currentActorIdFromSnapshot({ d: inheritedNestedState }),
  error => error.code === 'TURN_SCHEDULER_SNAPSHOT_TURN_KEY_MISSING');

// Accessors at every path component are rejected without invoking the getter.
{
  let getterReads = 0;
  const accessor = (field, nested) => {
    const record = {};
    Object.defineProperty(record, field, {
      enumerable: true,
      configurable: true,
      get() {
        getterReads += 1;
        return nested;
      }
    });
    return record;
  };
  const hostileSnapshots = [
    accessor('d', { state: { turn: { key: 'getter-actor' } } }),
    { d: accessor('state', { turn: { key: 'getter-actor' } }) },
    { state: accessor('turn', { key: 'getter-actor' }) },
    { state: { turn: accessor('key', 'getter-actor') } }
  ];
  for (const snapshot of hostileSnapshots) {
    assert.throws(() => currentActorIdFromSnapshot(snapshot),
      error => error.code === 'TURN_SCHEDULER_SNAPSHOT_INVALID');
  }
  assert.equal(getterReads, 0, 'no source identity getter may execute');
}

// Malformed key values are not coerced into invented actor IDs.
for (const key of [true, false, {}, [], NaN, Infinity, -Infinity]) {
  assert.throws(() => currentActorIdFromSnapshot({
    d: { state: { turn: { key } } }
  }), error => error.code === 'TURN_SCHEDULER_SNAPSHOT_INVALID');
}
for (const key of [null, undefined, '', '   ']) {
  assert.throws(() => currentActorIdFromSnapshot({
    d: { state: { turn: { key } } }
  }), error => error.code === 'TURN_SCHEDULER_SNAPSHOT_TURN_KEY_MISSING');
}

// Descriptor traps can run, but failures are normalized before identity use.
{
  const proxy = new Proxy({ d: { state: { turn: { key: 'source-actor' } } } }, {
    getOwnPropertyDescriptor() {
      throw new Error('source descriptor unavailable');
    }
  });
  assert.throws(() => currentActorIdFromSnapshot(proxy),
    error => error.code === 'TURN_SCHEDULER_SNAPSHOT_INVALID');
}

// Source records must remain enumerable JSON-like data, and revoked
// reflection proxies must fail closed with the scheduler's stable error code.
{
  const nonEnumerable = {};
  Object.defineProperty(nonEnumerable, 'key', {
    value: 'hidden-actor',
    enumerable: false
  });
  assert.throws(() => currentActorIdFromSnapshot({ turn: nonEnumerable }),
    error => error.code === 'TURN_SCHEDULER_SNAPSHOT_INVALID');
}
{
  const revokedRoot = Proxy.revocable({ turn: { key: 'revoked-root' } }, {});
  revokedRoot.revoke();
  assert.throws(() => currentActorIdFromSnapshot(revokedRoot.proxy),
    error => error.code === 'TURN_SCHEDULER_SNAPSHOT_INVALID');
}
{
  const revokedState = Proxy.revocable({ turn: { key: 'revoked-state' } }, {});
  revokedState.revoke();
  assert.throws(() => currentActorIdFromSnapshot({ state: revokedState.proxy }),
    error => error.code === 'TURN_SCHEDULER_SNAPSHOT_INVALID');
}

// Caller-controlled descriptor traps must not replace the error constructors
// used by the validator after the trap returns or throws.
{
  const NativeTypeError = globalThis.TypeError;
  const NativeError = globalThis.Error;
  let hostileTypeErrorCalls = 0;
  let hostileErrorCalls = 0;
  const hostileTypeError = function HostileTypeError() {
    hostileTypeErrorCalls += 1;
    throw new NativeError('hostile TypeError constructor invoked');
  };
  const hostileError = function HostileError() {
    hostileErrorCalls += 1;
    throw new NativeError('hostile Error constructor invoked');
  };
  try {
    const descriptorFailure = new Proxy({ d: { state: { turn: { key: 'actor' } } }, state: null }, {
      getOwnPropertyDescriptor(target, key) {
        globalThis.TypeError = hostileTypeError;
        globalThis.Error = hostileError;
        if (key === 'd') throw new NativeError('hostile descriptor trap');
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    assert.throws(() => currentActorIdFromSnapshot(descriptorFailure),
      error => error instanceof NativeTypeError
        && error.code === 'TURN_SCHEDULER_SNAPSHOT_INVALID',
    'reflection failures use the captured native TypeError after a hostile descriptor trap');

    const missingKey = new Proxy({ state: { turn: {} } }, {
      getOwnPropertyDescriptor(target, key) {
        globalThis.TypeError = hostileTypeError;
        globalThis.Error = hostileError;
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    assert.throws(() => currentActorIdFromSnapshot(missingKey),
      error => error instanceof NativeError
        && error.code === 'TURN_SCHEDULER_SNAPSHOT_TURN_KEY_MISSING',
    'missing-key errors use the captured native Error after a hostile descriptor trap');
    assert.equal(hostileTypeErrorCalls, 0);
    assert.equal(hostileErrorCalls, 0);
  } finally {
    globalThis.TypeError = NativeTypeError;
    globalThis.Error = NativeError;
  }
}


// Stable scheduler error metadata is written as own data, never through
// Error.prototype setters installed by a descriptor trap.
{
  const nativeDefineProperty = Object.defineProperty;
  const originalCode = Object.getOwnPropertyDescriptor(Error.prototype, 'code');
  const originalField = Object.getOwnPropertyDescriptor(Error.prototype, 'field');
  const originalTypeError = globalThis.TypeError;
  const originalError = globalThis.Error;
  const setterCalls = { code: 0, field: 0 };
  const poisonSetter = key => function poisonedSchedulerErrorMetadataSetter() {
    setterCalls[key] += 1;
    throw new originalError('Error.prototype.' + key + ' setter must not run');
  };
  try {
    nativeDefineProperty(Error.prototype, 'code', {
      configurable: true,
      set: poisonSetter('code')
    });
    nativeDefineProperty(Error.prototype, 'field', {
      configurable: true,
      set: poisonSetter('field')
    });
    const descriptorFailure = new Proxy({ d: { state: { turn: { key: 'actor' } } } }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'd') throw new originalError('hostile descriptor trap');
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    assert.throws(() => currentActorIdFromSnapshot(descriptorFailure),
      error => error instanceof originalTypeError
        && error.code === 'TURN_SCHEDULER_SNAPSHOT_INVALID'
        && error.field === 'd',
      'descriptor failures must write stable own error metadata without prototype setters');

    const missingKey = new Proxy({ state: { turn: {} } }, {
      getOwnPropertyDescriptor(target, key) {
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    assert.throws(() => currentActorIdFromSnapshot(missingKey),
      error => error instanceof originalError
        && error.code === 'TURN_SCHEDULER_SNAPSHOT_TURN_KEY_MISSING'
        && !Object.prototype.hasOwnProperty.call(error, 'field'),
      'missing-key failures must write a stable own code without prototype setters');
    assert.deepEqual(setterCalls, { code: 0, field: 0 });
  } finally {
    globalThis.TypeError = originalTypeError;
    globalThis.Error = originalError;
    if (originalCode) nativeDefineProperty(Error.prototype, 'code', originalCode);
    else delete Error.prototype.code;
    if (originalField) nativeDefineProperty(Error.prototype, 'field', originalField);
    else delete Error.prototype.field;
  }
}

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const receiptFactory = provider.decisionRootReceiptFactory;
assert.equal(typeof receiptFactory, 'function');

const roster = [
  {
    id: 'ally-1', side: 'ally', class: 'Mage', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 50, tokensMax: 100,
    resource: 0, resourceMax: 100, advancedResourceName: 'Arcane Charge', stunTurns: 0
  },
  {
    id: 'enemy-1', side: 'enemy', class: 'Warrior', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 50, tokensMax: 100,
    resource: 0, resourceMax: 100, advancedResourceName: 'Rage', stunTurns: 0
  }
];
const identity = {
  scenarioId: 'scheduler-root-scenario-001',
  initialStateCluster: 'scheduler-root-cluster-001',
  seed: 20261205
};
const manifests = [
  provider.actorLoadoutManifestFactory({
    actorId: 'ally-1', className: 'Mage', side: 'ally', mode: '1v1', ...identity,
    skillNames: ['Slash'],
    assumption: 'Tier 1 synthetic assumption for the ally actor decision-time skill set'
  }),
  provider.actorLoadoutManifestFactory({
    actorId: 'enemy-1', className: 'Warrior', side: 'enemy', mode: '1v1', ...identity,
    skillNames: ['Slash', 'Ironclad Strike'],
    assumption: 'Tier 1 synthetic assumption for the enemy actor decision-time skill set'
  })
];
const rootArgs = {
  roster, mode: '1v1', sideOrder: ['ally', 'enemy'], actorId: 'ally-1',
  phase: 'action_decision', ...identity,
  offlineActorLoadoutManifests: manifests,
  initialCycleEligibleActorIds: ['ally-1', 'enemy-1']
};
const receipt = receiptFactory(rootArgs);

assert.equal(receipt.schema, 'veyra.r511.offline_scheduler_bound_decision_root_receipt.v1');
assert.equal(receipt.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(receipt.qualificationEligible, false);
assert.equal(receipt.rootAdmissionEnabled, false);
assert.equal(receipt.tier0Eligible, false);
assert.deepEqual(receipt.initiative.order, ['ally-1', 'enemy-1']);
assert.deepEqual(receipt.initiative.sideOrder, ['ally', 'enemy']);
assert.equal(receipt.scheduler.cycleEligibility, 'cycle_frozen');
assert.equal(receipt.scheduler.state.schema, 'veyra.turn-cycle.v1');
assert.equal(receipt.scheduler.state.currentActorId, 'ally-1');
assert.equal(receipt.scheduler.state.currentIndex, 0);
assert.equal(receipt.scheduler.state.cycleNumber, 0);
assert.deepEqual(receipt.scheduler.state.eligibleActorIds, ['ally-1', 'enemy-1']);
assert.equal(receipt.rootIdentity.scenarioId, identity.scenarioId);
assert.equal(receipt.rootIdentity.initialStateCluster, identity.initialStateCluster);
assert.equal(receipt.rootIdentity.seed, identity.seed);
assert.equal(receipt.rootIdentity.actorId, 'ally-1');
assert.equal(receipt.rootIdentity.actorSide, 'ally');
assert.equal(receipt.rootIdentity.decisionPhase, 'action_decision');
assert.equal(receipt.decisionBinding.decisionStateSha256, receipt.rootIdentity.decisionStateSha256);
assert.equal(receipt.decisionBinding.decisionKey, receipt.rootIdentity.decisionKey);
assert.match(receipt.fullRosterStateSha256, /^[a-f0-9]{64}$/);
assert.match(receipt.receiptSha256, /^[a-f0-9]{64}$/);
assert.equal(receipt.inventory.actorLoadoutAuthenticated, false);
assert.equal(receipt.inventory.tier0Eligible, false);
assert.match(receipt.inventory.evidence.source, /TIER1_SYNTHETIC_ASSUMPTION_ONLY/);
assert.equal(receipt.siblingEnumeration.allLegalSiblingsProven, false);
assert.equal(receipt.siblingEnumeration.independentAuditRequired, true);
assert.equal(receipt.legalActions.length, receipt.siblingEnumeration.candidateActionCount);

const phaseVariant = receiptFactory({ ...rootArgs, phase: 'owner_start' });
assert.notEqual(
  phaseVariant.decisionBinding.decisionStateSha256,
  receipt.decisionBinding.decisionStateSha256,
  'declared phase is included in the Engine decision-state digest'
);
const eligibilityVariant = receiptFactory({
  ...rootArgs, initialCycleEligibleActorIds: ['ally-1']
});
assert.notEqual(
  eligibilityVariant.decisionBinding.decisionStateSha256,
  receipt.decisionBinding.decisionStateSha256,
  'the native cycle-eligibility snapshot is included in the Engine decision-state digest'
);
assert.throws(() => receiptFactory({
  ...rootArgs, initialCycleEligibleActorIds: undefined
}), /explicit initialCycleEligibleActorIds/);
assert.throws(() => receiptFactory({
  ...rootArgs, actorId: 'unknown-actor'
}), /root actor must occur exactly once/);
assert.throws(() => receiptFactory({
  ...rootArgs, phase: ''
}), /explicit decision phase/);
const reversedSideOrder = receiptFactory({
  ...rootArgs, sideOrder: ['enemy', 'ally']
});
assert.deepEqual(reversedSideOrder.initiative.order, ['enemy-1', 'ally-1']);
assert.notEqual(
  reversedSideOrder.decisionBinding.decisionStateSha256,
  receipt.decisionBinding.decisionStateSha256,
  'explicit side order is included in the Engine decision-state digest'
);
assert.match(receipt.provenance.decisionPhaseEvidence, /not inferred/);
assert.throws(() => receiptFactory({
  ...rootArgs, offlineActorLoadoutManifests: [manifests[0]]
}), /exactly one manifest for every roster actor/);
assert.throws(() => receiptFactory({
  ...rootArgs, initialCycleEligibleActorIds: ['enemy-1']
}), /absent from the cycle eligibility snapshot/);

const changedRoster = structuredClone(roster);
changedRoster[0].shield = 5;
const stateVariant = receiptFactory({ ...rootArgs, roster: changedRoster });
assert.notEqual(
  stateVariant.decisionBinding.decisionStateSha256,
  receipt.decisionBinding.decisionStateSha256,
  'full known roster state is included in the Engine decision-state digest'
);

console.log('scheduler-bound root receipt tests passed; cycle snapshot, phase and full actor state are decision-bound; admission remains disabled');
