'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const {
  createCurrentViewerR244TargetProviderR423
} = require('../src/actions/current_viewer_target_provider.js');
const AegisRecipientSets = require('../src/actions/aegis_recipient_sets_shared.js');

const NativeError = Error;
const NativeArray = Array;
const NativeMap = Map;
const NativeSet = Set;
const NativeObject = Object;
const NativeNumber = Number;
const NativeString = String;
const NativeReflect = Reflect;
const nativeDefineProperty = Object.defineProperty;
const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const originalErrorDescriptor = nativeGetOwnPropertyDescriptor(globalThis, 'Error');
const originalDefinePropertyDescriptor = nativeGetOwnPropertyDescriptor(Object, 'defineProperty');
const originalCodeDescriptor = nativeGetOwnPropertyDescriptor(NativeError.prototype, 'code');

let setterCalls = 0;
let descriptorTrapCalls = 0;
let failure = null;

const provider = createCurrentViewerR244TargetProviderR423({
  normalizeGameClientBattleState() {
    throw new NativeError('normalizer must not run before callback binding validation');
  },
  readNormalizedSourceFieldState() {
    throw new NativeError('source-state reader must not run before callback binding validation');
  },
  resolveCurrentViewerSkillDescriptorBinding() {
    throw new NativeError('skill resolver must not run before callback binding validation');
  }
});

const context = new Proxy({}, {
  get(_target, property) {
    if (property === 'runtimeProviderCallbackBinding') {
      descriptorTrapCalls += 1;
      nativeDefineProperty(NativeError.prototype, 'code', {
        configurable: true,
        set() {
          setterCalls += 1;
          throw new NativeError('hostile Error.prototype.code setter must not run');
        }
      });
      // Simulate a same-realm page that mutates these globals after a caller
      // Proxy has been inspected. R423 must use primitives captured at import.
      nativeDefineProperty(globalThis, 'Error', {
        ...originalErrorDescriptor,
        value: function PoisonedError() {
          return Object.create(NativeError.prototype);
        }
      });
      nativeDefineProperty(Object, 'defineProperty', {
        ...originalDefinePropertyDescriptor,
        value() {
          throw new NativeError('ambient Object.defineProperty must not run');
        }
      });
      return undefined;
    }
    return undefined;
  }
});

try {
  provider({
    roster: [],
    actor: { id: 'native-actor' },
    skill: { name: 'Slash' },
    context
  });
} catch (error) {
  failure = error;
} finally {
  // Restore the exact descriptors before the assertions or any other test runs.
  nativeDefineProperty(globalThis, 'Error', originalErrorDescriptor);
  nativeDefineProperty(Object, 'defineProperty', originalDefinePropertyDescriptor);
  if (originalCodeDescriptor) {
    nativeDefineProperty(NativeError.prototype, 'code', originalCodeDescriptor);
  } else {
    delete NativeError.prototype.code;
  }
}

assert.equal(descriptorTrapCalls, 1,
  'the caller-owned context trap must be exercised exactly once');
assert.ok(failure instanceof NativeError,
  'R423 rejection must retain the captured native Error constructor');
const codeDescriptor = nativeGetOwnPropertyDescriptor(failure, 'code');
assert.ok(codeDescriptor && Object.prototype.hasOwnProperty.call(codeDescriptor, 'value'),
  'R423 error code must be an own data property');
assert.equal(codeDescriptor.value, 'R423_TARGET_CALLBACK_BINDING_MISSING',
  'R423 callback-binding failure must preserve its stable typed code');
assert.equal(setterCalls, 0,
  'R423 must not invoke inherited Error.prototype.code setters');
assert.equal(Object.prototype.hasOwnProperty.call(failure, 'field'), false,
  'R423 callback-binding rejection does not fabricate unrelated metadata');


function installR423PageIntrinsicPoison() {
  let poisonedCalls = 0;
  const poison = function R423PagePoisonedIntrinsic() {
    poisonedCalls += 1;
    throw new NativeError('R423 target provider must not call a page-poisoned intrinsic');
  };
  const targets = [
    [NativeArray, 'isArray'],
    [NativeArray, 'from'],
    [NativeArray.prototype, 'filter'],
    [NativeArray.prototype, 'map'],
    [NativeArray.prototype, 'some'],
    [NativeArray.prototype, 'flatMap'],
    [NativeArray.prototype, 'includes'],
    [NativeArray.prototype, 'sort'],
    [NativeArray.prototype, 'slice'],
    [NativeArray.prototype, 'push'],
    [NativeArray.prototype, 'forEach'],
    [NativeArray.prototype, Symbol.iterator],
    [NativeMap.prototype, 'has'],
    [NativeMap.prototype, 'get'],
    [NativeMap.prototype, 'set'],
    [NativeMap.prototype, 'keys'],
    [NativeMap.prototype, Symbol.iterator],
    [NativeSet.prototype, 'has'],
    [NativeSet.prototype, 'add'],
    [NativeSet.prototype, 'values'],
    [NativeSet.prototype, Symbol.iterator],
    [NativeObject, 'keys'],
    [NativeObject, 'entries'],
    [NativeObject, 'values'],
    [NativeObject, 'isFrozen'],
    [NativeObject, 'defineProperty'],
    [NativeObject, 'getOwnPropertyDescriptor'],
    [globalThis, 'Array'],
    [globalThis, 'Object'],
    [globalThis, 'Number'],
    [globalThis, 'Reflect'],
    [NativeObject.prototype, 'hasOwnProperty'],
    [NativeNumber, 'isFinite'],
    [NativeNumber, 'isSafeInteger'],
    [NativeString.prototype, 'trim'],
    [NativeString.prototype, 'localeCompare'],
    [NativeReflect, 'apply'],
    [globalThis, 'Map'],
    [globalThis, 'Set'],
    [globalThis, 'String'],
    [globalThis, 'structuredClone']
  ];
  const saved = [];
  for (let index = 0; index < targets.length; index += 1) {
    const target = targets[index][0];
    const key = targets[index][1];
    const descriptor = nativeGetOwnPropertyDescriptor(target, key);
    if (!descriptor || descriptor.configurable !== true) {
      throw new NativeError('R423 test could not safely poison an intrinsic');
    }
    saved[index] = descriptor;
    nativeDefineProperty(target, key, {
      value: poison,
      enumerable: descriptor.enumerable,
      writable: descriptor.writable,
      configurable: descriptor.configurable
    });
  }
  return {
    calls() { return poisonedCalls; },
    restore() {
      for (let index = targets.length - 1; index >= 0; index -= 1) {
        nativeDefineProperty(targets[index][0], targets[index][1], saved[index]);
      }
    }
  };
}

function runPoisonedR423Fixture({
  skillName, skillKind, targetType, rows, identity = null, contextMode = null,
  beforeProvider = null
}) {
  const allyRows = [];
  const enemyRows = [];
  const roster = [];
  const nativeIdToBattleKey = {};
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const sourceRow = { key: row.key, side: row.side, hp: row.hp, alive: row.alive };
    if (row.side === 'ally') allyRows[allyRows.length] = sourceRow;
    else enemyRows[enemyRows.length] = sourceRow;
    const nativeUnit = {
      id: row.id, side: row.side, hp: row.hp, alive: row.alive,
      slotVacant: false
    };
    if (Object.prototype.hasOwnProperty.call(row, 'aegisProtections')) {
      nativeUnit.aegisProtections = row.aegisProtections;
    }
    roster[roster.length] = nativeUnit;
    nativeIdToBattleKey[row.id] = row.key;
  }
  const normalized = {
    decision: { canSubmitServerRequest: true },
    me: {
      alive: true,
      skills: [{ name: skillName, id: 'r423-source-skill', targetType }]
    },
    turn: { key: rows[0].key, side: 'ally' },
    teams: { ally: allyRows, enemy: enemyRows }
  };
  let poisonState = null;
  let result;
  let failure;
  const provider = createCurrentViewerR244TargetProviderR423({
    normalizeGameClientBattleState() { return normalized; },
    readNormalizedSourceFieldState(unit, field) {
      if (field === 'hp') return unit.hp === 0 ? 'number_zero' : 'number_positive';
      if (field === 'alive') return unit.alive ? 'boolean_true' : 'boolean_false';
      if (field === 'hp_max') return 'number_positive';
      if (field === 'shield') return 'number_zero';
      if (field === 'reviveShieldAmount' || field === 'reviveShieldTurns') {
        return unit.alive ? 'absent' : 'number_zero';
      }
      return 'uninspectable';
    },
    resolveCurrentViewerSkillDescriptorBinding() {
      poisonState = installR423PageIntrinsicPoison();
      return { descriptor: { id: 'r423-source-skill', targetType }, identity };
    }
  });
  const actor = roster[0];
  if (beforeProvider !== null) {
    assert.equal(typeof beforeProvider, 'function');
    beforeProvider({ roster, actor });
  }
  try {
    result = provider({
      roster,
      actor,
      skill: { name: skillName, kind: skillKind },
      context: {
        runtimeProviderCallbackBinding: {
          callbackKind: 'targetProvider',
          decisionId: 'r423-page-intrinsic-canary'
        },
        mode: contextMode,
        gameClientBattleSide: 'ally',
        gameClientState: {},
        gameClientPageUserId: 'r423-viewer',
        gameClientNativeIdToBattleKey: nativeIdToBattleKey,
        gameClientActorId: actor.id,
        gameClientActorBattleKey: rows[0].key
      }
    });
  } catch (error) {
    failure = error;
  } finally {
    if (poisonState) poisonState.restore();
  }
  assert.equal(failure, undefined,
    'R423 target enumeration must finish after descriptor callback intrinsics are poisoned');
  assert.ok(poisonState, 'the descriptor callback must install the same-realm poison canary');
  assert.equal(poisonState.calls(), 0,
    'R423 must not dispatch to any poisoned page-realm intrinsic');
  return result;
}

{
  const result = runPoisonedR423Fixture({
    skillName: 'Slash',
    skillKind: 'atk',
    targetType: 'enemy',
    rows: [
      { id: 'r423-native-actor', key: 'r423-source-actor', side: 'ally', hp: 100, alive: true },
      { id: 'r423-native-enemy', key: 'r423-source-enemy', side: 'enemy', hp: 100, alive: true }
    ]
  });
  assert.equal(result.complete, true);
  assert.deepEqual(result.targets, [{ targetId: 'r423-native-enemy' }]);
  assert.deepEqual(result.coverage.evaluatedUnitIds,
    ['r423-native-actor', 'r423-native-enemy']);
  assert.deepEqual(result.coverage.eligibleUnitIds, ['r423-native-enemy']);
}

{
  const identity = {
    matchId: 'r423-page-poison-match',
    lastLogId: 7,
    turnNo: 2,
    actorBattleKey: 'r423-source-actor',
    viewerUserId: 'r423-viewer',
    viewerSide: 'ally',
    pageUserId: 'r423-viewer',
    pageUserIdType: 'string'
  };
  const result = runPoisonedR423Fixture({
    skillName: 'Revive',
    skillKind: 'revive',
    targetType: 'ally_dead',
    identity,
    rows: [
      { id: 'r423-native-actor', key: 'r423-source-actor', side: 'ally', hp: 100, alive: true },
      { id: 'r423-native-dead-ally', key: 'r423-source-dead-ally', side: 'ally', hp: 0, alive: false },
      { id: 'r423-native-enemy', key: 'r423-source-enemy', side: 'enemy', hp: 100, alive: true }
    ]
  });
  assert.equal(result.complete, true);
  assert.deepEqual(result.targets, [{ targetId: 'r423-native-dead-ally' }]);
  assert.equal(result.reviveRecipientStateProjection.completeness, 'complete');
  assert.equal(result.reviveRecipientStateProjection.targetCount, 2);
}


{
  const rows = [];
  const expectedEligible = [];
  const expectedEvaluated = [];
  for (let index = 0; index < 5; index += 1) {
    const id = 'r423-native-ally-' + index;
    const key = 'r423-source-ally-' + index;
    rows[rows.length] = { id, key, side: 'ally', hp: 100, alive: true };
    expectedEligible[expectedEligible.length] = id;
    expectedEvaluated[expectedEvaluated.length] = id;
  }
  for (let index = 0; index < 5; index += 1) {
    const id = 'r423-native-enemy-' + index;
    const key = 'r423-source-enemy-' + index;
    rows[rows.length] = { id, key, side: 'enemy', hp: 100, alive: true };
    expectedEvaluated[expectedEvaluated.length] = id;
  }
  const result = runPoisonedR423Fixture({
    skillName: 'Sanctified Breach',
    skillKind: 'support',
    targetType: 'party',
    contextMode: 'team',
    rows
  });
  assert.equal(result.complete, true);
  assert.deepEqual(result.targets, [{ targetCount: 5 }]);
  assert.deepEqual(result.coverage.eligibleUnitIds, expectedEligible);
  assert.deepEqual(result.coverage.evaluatedUnitIds, expectedEvaluated);
}


{
  const result = runPoisonedR423Fixture({
    skillName: 'Slash',
    skillKind: 'atk',
    targetType: 'ally_alive',
    rows: [
      { id: 'r423-native-actor', key: 'r423-source-actor', side: 'ally', hp: 100, alive: true },
      { id: 'r423-native-enemy', key: 'r423-source-enemy', side: 'enemy', hp: 100, alive: true }
    ]
  });
  assert.equal(result.status, 'unresolved');
  assert.deepEqual(result.unresolvedInputs, [
    'me.skills.target=ally_alive',
    'nativeSkillKindToRuntimeTargetMapping'
  ]);
  assert.deepEqual(result.decisionBinding, {
    callbackKind: 'targetProvider',
    decisionId: 'r423-page-intrinsic-canary'
  });
}


{
  const result = runPoisonedR423Fixture({
    skillName: 'Aegis Intervention',
    skillKind: 'atk',
    targetType: 'enemy',
    rows: [
      { id: 'r423-native-actor', key: 'r423-source-actor', side: 'ally', hp: 100, alive: true, aegisProtections: [] },
      { id: 'r423-native-recipient', key: 'r423-source-recipient', side: 'ally', hp: 80, alive: true, aegisProtections: [] },
      { id: 'r423-native-enemy', key: 'r423-source-enemy', side: 'enemy', hp: 100, alive: true, aegisProtections: [] }
    ]
  });
  assert.equal(result.complete, true,
    'Aegis target coverage is complete when the living ally recipient ledger is explicit');
  assert.deepEqual(result.targets, [{
    targetId: 'r423-native-enemy',
    metadata: { aegisRecipientIds: ['r423-native-recipient'] }
  }]);
  assert.deepEqual(result.coverage.eligibleUnitIds, ['r423-native-enemy']);
}

{
  const result = runPoisonedR423Fixture({
    skillName: 'Aegis Intervention',
    skillKind: 'atk',
    targetType: 'enemy',
    rows: [
      { id: 'r423-native-actor', key: 'r423-source-actor', side: 'ally', hp: 100, alive: true, aegisProtections: [] },
      { id: 'r423-native-recipient', key: 'r423-source-recipient', side: 'ally', hp: 80, alive: true },
      { id: 'r423-native-enemy', key: 'r423-source-enemy', side: 'enemy', hp: 100, alive: true, aegisProtections: [] }
    ]
  });
  assert.equal(result.status, 'unresolved',
    'a living same-side ally without an explicit Aegis ledger must not be assumed unprotected');
  assert.deepEqual(result.unresolvedInputs, ['sameSideRoster.aegisProtections']);
}

{
  const result = runPoisonedR423Fixture({
    skillName: 'Aegis Intervention',
    skillKind: 'atk',
    targetType: 'enemy',
    rows: [
      { id: 'r423-native-actor', key: 'r423-source-actor', side: 'ally', hp: 100, alive: true, aegisProtections: [] },
      { id: 'r423-native-defeated-ally', key: 'r423-source-defeated-ally', side: 'ally', hp: 0, alive: false, aegisProtections: [] },
      { id: 'r423-native-enemy', key: 'r423-source-enemy', side: 'enemy', hp: 100, alive: true, aegisProtections: [] }
    ]
  });
  assert.equal(result.complete, true,
    'no living same-side non-actor recipient proves an exhaustive empty Aegis target set');
  assert.deepEqual(result.targets, []);
  assert.deepEqual(result.coverage.eligibleUnitIds, ['r423-native-enemy']);
}

// A one-shot Proxy can mutate an earlier link field from the final
// source-field read of the second forward validation sweep. The reverse-order
// confirmation sweep must revisit actionsRemaining after that callback.
{
  const actor = {
    id: 'late-read-actor', side: 'ally', alive: true, hp: 100,
    slotVacant: false, aegisProtections: []
  };
  const recipient = {
    id: 'late-read-recipient', side: 'ally', alive: true, hp: 80,
    slotVacant: false, aegisProtections: []
  };
  const enemy = {
    id: 'late-read-enemy', side: 'enemy', alive: true, hp: 100,
    slotVacant: false, aegisProtections: []
  };
  const rawLink = {
    protectorId: 'other-protector',
    actionsRemaining: 0,
    sacredOathExtended: false,
    source: null
  };
  let sourceReads = 0;
  let changed = false;
  const link = new Proxy(rawLink, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'source') {
        sourceReads += 1;
        // One initial snapshot plus two forward readset sweeps. Mutate after
        // actionsRemaining has already been checked in the second sweep.
        if (sourceReads === 3 && !changed) {
          changed = true;
          nativeDefineProperty(target, 'actionsRemaining', {
            ...nativeGetOwnPropertyDescriptor(target, 'actionsRemaining'),
            value: 1
          });
        }
      }
      return descriptor;
    }
  });
  recipient.aegisProtections = [link];
  const roster = [actor, recipient, enemy];
  assert.throws(() => AegisRecipientSets.listAegisRecipientSets(roster, actor),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.field === 'aegisProtections'
      && error.reason === 'read_set_changed');
  assert.equal(sourceReads >= 3, true);
  assert.equal(changed, true);
  assert.equal(rawLink.actionsRemaining, 1,
    'the caller-published protection update remains visible after rejection');
}

// A detached Aegis link snapshot is not enough: an accessor-free Proxy
// descriptor trap can mutate a decision-bearing field after that field was
// copied. The provider must withhold the target set rather than consume stale
// actionsRemaining from the detached link.
{
  const rawLink = {
    protectorId: 'other-protector',
    actionsRemaining: 0,
    sacredOathExtended: false,
    source: null
  };
  let changed = false;
  const link = new Proxy(rawLink, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'sacredOathExtended' && !changed) {
        changed = true;
        nativeDefineProperty(target, 'actionsRemaining', {
          ...nativeGetOwnPropertyDescriptor(target, 'actionsRemaining'),
          value: 1
        });
      }
      return descriptor;
    }
  });
  const actor = {
    id: 'stale-link-actor', side: 'ally', alive: true, hp: 100,
    slotVacant: false, aegisProtections: []
  };
  const recipient = {
    id: 'stale-link-recipient', side: 'ally', alive: true, hp: 80,
    slotVacant: false, aegisProtections: [link]
  };
  const enemy = {
    id: 'stale-link-enemy', side: 'enemy', alive: true, hp: 100,
    slotVacant: false, aegisProtections: []
  };
  assert.throws(() => AegisRecipientSets.listAegisRecipientSets(
    [actor, recipient, enemy], actor
  ), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
    && error.field === 'aegisProtections'
    && error.reason === 'read_set_changed');
  assert.equal(changed, true,
    'the source field trap must mutate a copied decision input during enumeration');
  assert.equal(rawLink.actionsRemaining, 1,
    'the original ledger now contains an active foreign protection');
}

// The helper-level rejection must also reach the maintained R423 provider
// boundary. A caller-owned link Proxy mutates an earlier copied counter while
// the provider is enumerating the explicit whole-roster Aegis ledgers. The
// provider must withhold the candidate set as unresolved, not expose the
// detached pre-mutation "available" recipient.
{
  const rawLink = {
    protectorId: 'other-protector',
    actionsRemaining: 0,
    sacredOathExtended: false,
    source: null
  };
  let changed = false;
  let descriptorReads = 0;
  const link = new Proxy(rawLink, {
    getOwnPropertyDescriptor(target, key) {
      descriptorReads += 1;
      // This trap executes after the fixture intentionally poisons the page's
      // global Reflect binding. Use the test's captured intrinsic so the
      // caller-side mutation itself still completes.
      const descriptor = nativeGetOwnPropertyDescriptor(target, key);
      if (key === 'sacredOathExtended' && !changed) {
        changed = true;
        nativeDefineProperty(target, 'actionsRemaining', {
          ...nativeGetOwnPropertyDescriptor(target, 'actionsRemaining'),
          value: 1
        });
      }
      return descriptor;
    }
  });
  const result = runPoisonedR423Fixture({
    skillName: 'Aegis Intervention',
    skillKind: 'atk',
    targetType: 'enemy',
    rows: [
      {
        id: 'stale-provider-actor', key: 'stale-provider-actor-key',
        side: 'ally', hp: 100, alive: true, aegisProtections: []
      },
      {
        id: 'stale-provider-recipient', key: 'stale-provider-recipient-key',
        side: 'ally', hp: 80, alive: true, aegisProtections: []
      },
      {
        id: 'stale-provider-enemy', key: 'stale-provider-enemy-key',
        side: 'enemy', hp: 100, alive: true, aegisProtections: []
      }
    ],
    beforeProvider({ roster, actor }) {
      assert.strictEqual(actor, roster[0],
        'the exact Engine actor passed to the provider is also the helper actor');
      const recipient = roster[1];
      assert.equal(recipient.id, 'stale-provider-recipient');
      // Attach the Proxy to the exact native roster object that the provider
      // will pass to listAegisRecipientSets, after fixture row construction.
      nativeDefineProperty(recipient, 'aegisProtections', {
        value: [link], enumerable: true, writable: true, configurable: true
      });
      const ledgerDescriptor = nativeGetOwnPropertyDescriptor(
        recipient, 'aegisProtections'
      );
      assert.strictEqual(ledgerDescriptor.value[0], link,
        'the original Proxy link must be the exact source element at provider entry');
    }
  });
  assert.equal(descriptorReads > 0, true,
    'the original source-link descriptor trap must execute through the provider');
  assert.equal(changed, true,
    'the provider path must reach the copied actionsRemaining/sacredOathExtended source fields');
  assert.equal(rawLink.actionsRemaining, 1,
    'the source ledger contains an active foreign protection after the adversarial trap');
  assert.equal(result.status, 'unresolved',
    'a stale Aegis recipient projection must not be exposed as a complete candidate set');
  assert.deepEqual(result.unresolvedInputs, ['sameSideRoster.aegisProtections'],
    'the maintained provider maps the helper read-set failure to its stable unresolved input');
}

// A later roster-slot reflection trap can change an earlier participant's
// already-snapshotted ledger slot. Revalidation covers the roster and source
// ledger arrays as a single readset, not merely the copied link record.
{
  const actor = {
    id: 'readset-actor', side: 'ally', alive: true, hp: 100, slotVacant: false,
    aegisProtections: []
  };
  const link = {
    protectorId: 'other-protector', actionsRemaining: 0,
    sacredOathExtended: false, source: null
  };
  const replacementLink = {
    protectorId: 'other-protector', actionsRemaining: 1,
    sacredOathExtended: false, source: null
  };
  const recipientLedger = [link];
  const recipient = {
    id: 'readset-recipient', side: 'ally', alive: true, hp: 80, slotVacant: false,
    aegisProtections: recipientLedger
  };
  const enemy = {
    id: 'readset-enemy', side: 'enemy', alive: true, hp: 100, slotVacant: false,
    aegisProtections: []
  };
  const rawRoster = [actor, recipient, enemy];
  let published = false;
  const roster = new Proxy(rawRoster, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '2' && !published) {
        published = true;
        nativeDefineProperty(recipientLedger, '0', {
          value: replacementLink, enumerable: true, writable: true, configurable: true
        });
      }
      return nativeGetOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(() => AegisRecipientSets.listAegisRecipientSets(roster, actor), error =>
    error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.field === 'aegisProtections'
      && error.reason === 'read_set_changed');
  assert.equal(published, true);
  assert.strictEqual(rawRoster[1], recipient);
  assert.strictEqual(recipient.aegisProtections, recipientLedger);
  assert.strictEqual(recipientLedger[0], replacementLink,
    'source ledger slot updates remain visible after stale enumeration is rejected');
}

// Recipient life-state knownness must not be collapsed into a zero/dead
// fallback by the shared enumerator. Only an explicit, consistent false/zero
// pair establishes a defeated ally; absent, null, malformed and contradictory
// values remain typed unresolved inputs.
{
  const cases = [
    { name: 'missing alive', values: { hp: 80 }, field: 'alive', reason: 'invalid_value' },
    { name: 'null alive', values: { alive: null, hp: 80 }, field: 'alive', reason: 'invalid_value' },
    { name: 'missing hp', values: { alive: true }, field: 'hp', reason: 'invalid_value' },
    { name: 'null hp', values: { alive: true, hp: null }, field: 'hp', reason: 'invalid_value' },
    { name: 'numeric-string hp', values: { alive: true, hp: '80' }, field: 'hp', reason: 'invalid_value' },
    { name: 'negative hp', values: { alive: true, hp: -1 }, field: 'hp', reason: 'invalid_value' },
    { name: 'contradictory alive/hp', values: { alive: false, hp: 80 }, field: 'alive', reason: 'inconsistent_value' }
  ];
  for (const testCase of cases) {
    const actor = {
      id: 'knownness-actor', side: 'ally', alive: true, hp: 100,
      slotVacant: false, aegisProtections: []
    };
    const recipient = {
      id: 'knownness-recipient', side: 'ally',
      slotVacant: false, aegisProtections: [],
      ...testCase.values
    };
    const enemy = {
      id: 'knownness-enemy', side: 'enemy', alive: true, hp: 100,
      slotVacant: false, aegisProtections: []
    };
    assert.throws(() => AegisRecipientSets.listAegisRecipientSets(
      [actor, recipient, enemy], actor
    ), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.field === testCase.field
      && error.reason === testCase.reason,
    testCase.name + ' must not be treated as a dead recipient');
  }
}

// Explicit false/zero is established dead state and is not the same as an
// absent or malformed life-state pair.
{
  const actor = {
    id: 'dead-actor', side: 'ally', alive: true, hp: 100,
    slotVacant: false, aegisProtections: []
  };
  const deadRecipient = {
    id: 'dead-recipient', side: 'ally', alive: false, hp: 0,
    slotVacant: false, aegisProtections: []
  };
  const enemy = {
    id: 'dead-enemy', side: 'enemy', alive: true, hp: 100,
    slotVacant: false, aegisProtections: []
  };
  assert.deepEqual(
    AegisRecipientSets.listAegisRecipientSets([actor, deadRecipient, enemy], actor),
    [],
    'an explicit false/zero pair excludes a defeated ally without treating unknown as zero'
  );
}

console.log('R423 target-provider error metadata boundary passed');
