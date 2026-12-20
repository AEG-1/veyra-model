'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const currentViewerProvider = require('../src/actions/current_viewer_native_legal_action_provider.js');
const AvailabilityR385 = require('../src/actions/native_availability_evidence_adapter.js');
const NativeActionCatalog = require('../src/actions/native_action_catalog.js');
const LiveMechanics = require('../src/strategy/live_mechanics_hypothesis_provider.js');
const LiveHypothesisDecision = require('../src/strategy/live_hypothesis_decision.js');
const StrategicHypothesisPolicyConsumer = require('../src/strategy/strategic_hypothesis_policy_consumer.js');

function assertOwnedConfigurationFailure(options, field) {
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(options),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED'
      && Array.isArray(error.suppliedFields)
      && error.suppliedFields.includes(field),
    field + ' must remain owned by the current-viewer provider factory'
  );
}

const unsupportedFields = [
  'availabilityProvider',
  'targetProvider',
  'actionEnvelopeProvider',
  'actionResolvers',
  'catalog',
  'runtimeSkillInventoryProvider',
  'runtimeSkillInventoryProviderId',
  'runtimeSkillInventoryProviderConfigHash',
  'requireRuntimeSkillInventory',
  'requireDecisionBindingEcho',
  'unresolvedAvailabilityPolicy'
];

for (const field of unsupportedFields) {
  let providerCalls = 0;
  const replacement = () => {
    providerCalls += 1;
    return {};
  };
  assertOwnedConfigurationFailure({ [field]: replacement }, field);
  assert.equal(providerCalls, 0, field + ' replacement must not be invoked');
}

// Reject a getter-backed override by field name before inspecting or reading
// its value. The getter is hostile caller code, not a provider contract.
{
  let getterCalls = 0;
  const options = {};
  Object.defineProperty(options, 'targetProvider', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return () => ({ complete: false });
    }
  });
  assertOwnedConfigurationFailure(options, 'targetProvider');
  assert.equal(getterCalls, 0, 'a disallowed provider getter must never execute');
}

// The narrow supported configuration itself must also be own-data-only.
{
  let getterCalls = 0;
  const options = {};
  Object.defineProperty(options, 'maxActions', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 128;
    }
  });
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(options),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_ACCESSOR'
      && error.field === 'maxActions',
    'allowed configuration fields must be own data properties'
  );
  assert.equal(getterCalls, 0, 'an allowed option getter must never execute');
}

for (const [options, field] of [
  [{ rulesetId: '' }, 'rulesetId'],
  [{ rulesetId: 7 }, 'rulesetId'],
  [{ maxActions: 0 }, 'maxActions'],
  [{ maxActions: 10001 }, 'maxActions'],
  [{ maxActions: 1.5 }, 'maxActions'],
  [{ maxActions: Number.MAX_SAFE_INTEGER + 1 }, 'maxActions']
]) {
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(options),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID'
      && error.field === field,
    field + ' must reject invalid values before constructing the native provider'
  );
}

// Valid construction remains available with defaults and with the two
// deliberately supported deterministic bounds. This checks factory
// composition without claiming that any live source candidate was accepted.
assert.equal(
  typeof currentViewerProvider.createCurrentViewerNativeLegalActionProvider(),
  'function'
);
assert.equal(
  typeof currentViewerProvider.createCurrentViewerNativeLegalActionProvider({
    rulesetId: 'r489-provider-composition-regression',
    maxActions: 128
  }),
  'function'
);

{
  let ownKeysCalls = 0;
  let getCalls = 0;
  const hostile = new Proxy({}, {
    ownKeys() { ownKeysCalls += 1; throw new Error('untrusted ownKeys failure'); },
    get() { getCalls += 1; throw new Error('ordinary reads must not run'); }
  });
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(hostile),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
    'uninspectable provider configuration must fail with a fixed error'
  );
  assert.equal(ownKeysCalls, 1);
  assert.equal(getCalls, 0);
}
// The public invalid-options path must also use the module-captured TypeError,
// even when the page replaces the global after this provider module is loaded.
{
  const defineProperty = Object.defineProperty;
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
  const originalTypeError = TypeError;
  let poisonedCalls = 0;
  defineProperty(globalThis, 'TypeError', {
    configurable: true,
    writable: true,
    value() {
      poisonedCalls += 1;
      return new originalTypeError('page-owned TypeError must not run');
    }
  });
  let rejected;
  try {
    try {
      currentViewerProvider.createCurrentViewerNativeLegalActionProvider(null);
    } catch (error) {
      rejected = error;
    }
  } finally {
    defineProperty(globalThis, 'TypeError', originalDescriptor);
  }
  assert.ok(rejected instanceof originalTypeError
    && rejected.message === 'current-viewer provider options must be an object',
  'invalid provider options must reject through the captured TypeError constructor');
  assert.equal(poisonedCalls, 0, 'page-owned TypeError must not run');
}

// A caller-controlled ownKeys trap runs before the old filter-based
// allowlist check. If it poisons Array.prototype.filter to hide the supplied
// "catalog" key, the former implementation forwarded that override into the
// Native catalog composition. The provider boundary must not use page-owned
// Array methods after returning from the trap.
{
  const defineProperty = Object.defineProperty;
  const reflectOwnKeys = Reflect.ownKeys;
  const originalMethods = {
    filter: Object.getOwnPropertyDescriptor(Array.prototype, 'filter'),
    map: Object.getOwnPropertyDescriptor(Array.prototype, 'map'),
    sort: Object.getOwnPropertyDescriptor(Array.prototype, 'sort'),
    error: Object.getOwnPropertyDescriptor(globalThis, 'Error'),
    assign: Object.getOwnPropertyDescriptor(Object, 'assign')
  };
  const originalError = Error;
  const methodCalls = { filter: 0, map: 0, sort: 0, error: 0, assign: 0 };
  const restoreMethod = (name, descriptor) => {
    if (descriptor) defineProperty(Array.prototype, name, descriptor);
    else delete Array.prototype[name];
  };
  const hostile = new Proxy({
    catalog: { kits: {}, skills: {} }
  }, {
    ownKeys(target) {
      defineProperty(Array.prototype, 'filter', {
        configurable: true,
        writable: true,
        value() {
          methodCalls.filter += 1;
          return [];
        }
      });
      defineProperty(Array.prototype, 'map', {
        configurable: true,
        writable: true,
        value() {
          methodCalls.map += 1;
          throw new Error('page-owned Array.prototype.map must not run');
        }
      });
      defineProperty(Array.prototype, 'sort', {
        configurable: true,
        writable: true,
        value() {
          methodCalls.sort += 1;
          throw new Error('page-owned Array.prototype.sort must not run');
        }
      });
      defineProperty(globalThis, 'Error', {
        configurable: true,
        writable: true,
        value() {
          methodCalls.error += 1;
          return new originalError('page-owned Error must not run');
        }
      });
      defineProperty(Object, 'assign', {
        configurable: true,
        writable: true,
        value(target, ...sources) {
          methodCalls.assign += 1;
          throw new originalError('page-owned Object.assign must not run');
        }
      });
      return reflectOwnKeys(target);
    }
  });
  let rejected;
  try {
    try {
      currentViewerProvider.createCurrentViewerNativeLegalActionProvider(hostile);
    } catch (error) {
      rejected = error;
    }
  } finally {
    restoreMethod('filter', originalMethods.filter);
    restoreMethod('map', originalMethods.map);
    restoreMethod('sort', originalMethods.sort);
    defineProperty(globalThis, 'Error', originalMethods.error);
    defineProperty(Object, 'assign', originalMethods.assign);
  }
  assert.ok(rejected
    && rejected.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED'
    && Array.isArray(rejected.suppliedFields)
    && rejected.suppliedFields.includes('catalog'),
  'an ownKeys trap cannot poison the allowlist and inject a replacement Native catalog');
  assert.deepEqual(methodCalls, { filter: 0, map: 0, sort: 0, error: 0, assign: 0 },
    'configuration validation and error reporting must not dispatch through page-owned intrinsics after ownKeys');
}

{
  const symbol = Symbol('providerOverride');
  const options = { [symbol]: () => ({ status: 'available' }) };
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(options),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED'
      && error.suppliedFields.includes('<symbol>'),
    'symbol-backed provider configuration must be rejected'
  );
}


const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const SourceResponseIdentity = require('../runtime/adapters/source_response_identity.js');
const CurrentViewerSkillDescriptorMetadata =
  require('../src/actions/current_viewer_skill_descriptor_metadata.js');
const StrategicObservation = require('../src/strategy/strategic_observation.js');
const PolicyRuntime = require('../src/strategy/policy_runtime.js');

// The viewer-level me.tokens value is a client button precheck, not the
// Native per-unit token ledger. A disabled optimistic button must not suppress
// a supported Native candidate when the exact controlled actor's roster row funds its fixed cost.
{
  const payload = {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false, auto_play: false },
    me: {
      user_id: 'u-1',
      in_match: true,
      alive: true,
      tokens: 0,
      advanced_resource: 0,
      advanced_resource_max: 100,
      advanced_resource_name: 'Mana',
      skills: [{
        id: 'heal-ui-roster-split',
        name: 'Heal',
        type: 'heal',
        target: 'ally_alive',
        cost: 5,
        resource_cost: 0,
        requires_full_resource: 0,
        cooldown_remaining: 3,
        charges_remaining: 2,
        available: false
      }]
    },
    viewer: {
      can_act: true,
      is_spectator: false,
      is_party_leader: true,
      can_toggle_auto: true
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: { '1': {
        key: 'ally:1',
        user_id: 'u-1',
        alive: true,
        hp: 100,
        hp_max: 100,
        shield: 0,
        role: 'Cleric',
        advanced_class_name: 'Cleric',
        tokens: 6,
        tokens_max: 40,
        advanced_resource: 0,
        advanced_resource_max: 100,
        advanced_resource_name: 'Mana',
        attack_core_effective: 100,
        equipment_attack: 0,
        pet_attack_contribution: 0,
        poisonTurns: 2,
        poisoned: true,
        bleedStacks: 1,
        bleedTurns: 3,
        reviveShieldAmount: 4.5,
        reviveShieldTurns: 2,
        chaosMarks: 2,
        stunTurns: 0,
        burnTurns: 1,
        burnDamagePenaltyActive: true,
        burnActionPending: false,
        tauntTurnsRemaining: 0,
        tauntSkipNextOwnerEnd: false,
        tauntSource: null
      } } },
      enemy: { players_by_num: { '1': {
        key: 'enemy:1',
        alive: true,
        hp: 100,
        hp_max: 100,
        role: 'Warrior',
        advanced_class_name: 'Warrior',
        defense_core_effective: 0,
        equipment_defense: 0,
        pet_defense_contribution: 0,
        pet_defense_raw_total: 0
      } } }
    },
    last_log_id: 12,
    new_logs: []
  };
  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  // Reproduce the transport's trusted pre-callback boundary exactly. The
  // production Native provider can issue R420 readiness only from this frozen,
  // source-response-registered normalized state.
  gameClientState.freezeNormalizedR244State(normalized);
  assert.equal(
    SourceResponseIdentity.registerPreCallbackNormalizedR244State(normalized, payload),
    true,
    'the production provider fixture registers the exact response snapshot before Native callbacks'
  );
  assert.equal(SourceResponseIdentity.isRegisteredPreCallbackNormalizedR244Snapshot(normalized), true,
    'transport registration also marks the exact normalized snapshot for later payload-redacted consumers');
  const laterUnregisteredSnapshot = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  assert.equal(
    SourceResponseIdentity.isRegisteredPreCallbackNormalizedR244Snapshot(laterUnregisteredSnapshot),
    false,
    're-normalizing the same payload cannot inherit the original snapshot registration'
  );
  const uiCandidate = normalized.clientActionCandidates.find(row => row.skillName === 'Heal');
  assert.ok(uiCandidate, 'the UI affordance remains visible for the current skill');
  assert.equal(uiCandidate.clientButtonEnabledAfterTargetSelection, false,
    'the viewer-level me.tokens precheck disables the optimistic button');
  assert.ok(uiCandidate.clientDisableReasons.includes('client_token_balance_below_skill_cost'));

  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload,
    normalizedState: normalized,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  assert.equal(actor.tokens, 6,
    'Native actor affordability is projected from the per-unit roster row');
  assert.equal(normalized.me.tokens, 0,
    'the viewer-level button balance remains a separate observation');

  const sourceSkill = payload.me.skills[0];
  const currentViewerSkillDescriptorBinding =
    CurrentViewerSkillDescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
      matchId: normalized.match.matchId,
      lastLogId: normalized.stream.lastLogId,
      turnNo: normalized.match.turnNo,
      actorBattleKey: normalized.turn.key,
      viewerUserId: normalized.me.userId,
      viewerSide: normalized.turn.side,
      pageUserId: 'u-1',
      pageUserIdType: normalized.decision.pageUserIdType,
      skills: [{
        id: sourceSkill.id,
        name: sourceSkill.name,
        targetType: sourceSkill.target,
        tokenCost: null,
        resourceCost: null,
        requiresFullResource: false,
        descriptorMetadata: CurrentViewerSkillDescriptorMetadata.normalizeDescriptorMetadata(sourceSkill, 0)
      }]
    });
  const provider = currentViewerProvider.createCurrentViewerNativeLegalActionProvider();
  const context = {
    ...bridge.context,
    rootConstruction: {
      matchId: normalized.match.matchId,
      lastLogId: normalized.stream.lastLogId,
      turnNo: normalized.match.turnNo,
      actorBattleKey: normalized.turn.key,
      viewerUserId: normalized.me.userId,
      viewerSide: normalized.turn.side
    },
    currentViewerSkillDescriptorBinding,
    gameClientState: payload,
    gameClientNormalizedState: normalized,
    gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorId: bridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1'
  };
  // Capability issuance itself occurs after source snapshot registration.
  // Poison page-realm Array intrinsics before the resolver runs, not merely
  // before the later WeakMap read, to cover the pre-mint trust boundary.
  const preMintSourceResponseIdentity =
    SourceResponseIdentity.getNormalizedR244SourceResponseIdentity(normalized);
  const preMintOwnerProfileBinding = {
    sourceResponseIdentity: preMintSourceResponseIdentity,
    matchId: normalized.match.matchId,
    lastLogId: normalized.stream.lastLogId,
    turnNo: normalized.match.turnNo,
    actorUnitKey: normalized.turn.key,
    actorSide: normalized.turn.side,
    viewerUserId: normalized.me.userId,
    pageUserId: 'u-1',
    pageUserIdType: normalized.decision.pageUserIdType,
    actorId: bridge.actorId
  };
  const preMintIntrinsicDescriptors = {
    arrayIsArray: Object.getOwnPropertyDescriptor(Array, 'isArray'),
    arrayIterator: Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    includes: Object.getOwnPropertyDescriptor(Array.prototype, 'includes'),
    map: Object.getOwnPropertyDescriptor(Array.prototype, 'map'),
    filter: Object.getOwnPropertyDescriptor(Array.prototype, 'filter'),
    some: Object.getOwnPropertyDescriptor(Array.prototype, 'some')
  };
  let preMintPoisonedCalls = 0;
  let descriptorResolvedUnderPoisonedIntrinsics = null;
  const poisonPreMintIntrinsic = name => function poisonedPreMintPageIntrinsic() {
    preMintPoisonedCalls += 1;
    throw new Error('page-replaced ' + name + ' must not run while minting R420 readiness');
  };
  try {
    Object.defineProperty(Array, 'isArray', {
      ...preMintIntrinsicDescriptors.arrayIsArray,
      value: poisonPreMintIntrinsic('Array.isArray')
    });
    Object.defineProperty(Array.prototype, Symbol.iterator, {
      ...preMintIntrinsicDescriptors.arrayIterator,
      value: poisonPreMintIntrinsic('Array.prototype[Symbol.iterator]')
    });
    Object.defineProperty(Array.prototype, 'includes', {
      ...preMintIntrinsicDescriptors.includes,
      value: poisonPreMintIntrinsic('Array.prototype.includes')
    });
    Object.defineProperty(Array.prototype, 'map', {
      ...preMintIntrinsicDescriptors.map,
      value: poisonPreMintIntrinsic('Array.prototype.map')
    });
    Object.defineProperty(Array.prototype, 'filter', {
      ...preMintIntrinsicDescriptors.filter,
      value: poisonPreMintIntrinsic('Array.prototype.filter')
    });
    Object.defineProperty(Array.prototype, 'some', {
      ...preMintIntrinsicDescriptors.some,
      value: poisonPreMintIntrinsic('Array.prototype.some')
    });
    const descriptorIdentity = currentViewerSkillDescriptorBinding.identity;
    const rebuiltBinding = CurrentViewerSkillDescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
      matchId: descriptorIdentity.matchId,
      lastLogId: descriptorIdentity.lastLogId,
      turnNo: descriptorIdentity.turnNo,
      actorBattleKey: descriptorIdentity.actorBattleKey,
      viewerUserId: descriptorIdentity.viewerUserId,
      viewerSide: descriptorIdentity.viewerSide,
      pageUserId: descriptorIdentity.pageUserId,
      pageUserIdType: descriptorIdentity.pageUserIdType,
      skills: currentViewerSkillDescriptorBinding.skills
    });
    context.currentViewerSkillDescriptorBinding = rebuiltBinding;
    assert.equal(
      CurrentViewerSkillDescriptorMetadata.assertCurrentViewerSkillInventoryBinding(
        context, bridge.actorId, ['Heal']
      ),
      true,
      'descriptor/inventory reconciliation must avoid page-replaced Array methods'
    );
    descriptorResolvedUnderPoisonedIntrinsics =
      CurrentViewerSkillDescriptorMetadata.resolveCurrentViewerSkillDescriptorBinding(
        context, bridge.actorId, 'Heal'
      );
  } finally {
    Object.defineProperty(Array, 'isArray', preMintIntrinsicDescriptors.arrayIsArray);
    Object.defineProperty(Array.prototype, Symbol.iterator, preMintIntrinsicDescriptors.arrayIterator);
    Object.defineProperty(Array.prototype, 'includes', preMintIntrinsicDescriptors.includes);
    Object.defineProperty(Array.prototype, 'map', preMintIntrinsicDescriptors.map);
    Object.defineProperty(Array.prototype, 'filter', preMintIntrinsicDescriptors.filter);
    Object.defineProperty(Array.prototype, 'some', preMintIntrinsicDescriptors.some);
  }
  assert.equal(preMintPoisonedCalls, 0,
    'descriptor creation, inventory validation and capability minting must not dispatch through page-replaced Array methods');
  assert.ok(descriptorResolvedUnderPoisonedIntrinsics,
    'the exact transport-registered descriptor still resolves under poisoned page intrinsics');
  assert.deepEqual(
    CurrentViewerSkillDescriptorMetadata.readBoundCurrentViewerSkillReadiness(
      descriptorResolvedUnderPoisonedIntrinsics,
      preMintOwnerProfileBinding,
      bridge.actorId,
      'Heal'
    ),
    {
      bindingStatus: 'bound',
      cooldownRemaining: { category: 'known', value: 3 },
      chargesRemaining: { category: 'known', value: 2 },
      available: { category: 'false', value: 0 }
    },
    'the resolver must mint the exact source-bound capability despite post-load intrinsic replacement'
  );
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array, 'isArray'),
    preMintIntrinsicDescriptors.arrayIsArray, 'pre-mint Array.isArray descriptor is restored exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    preMintIntrinsicDescriptors.arrayIterator, 'pre-mint array iterator descriptor is restored exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'includes'),
    preMintIntrinsicDescriptors.includes, 'pre-mint includes descriptor is restored exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'map'),
    preMintIntrinsicDescriptors.map, 'pre-mint map descriptor is restored exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'filter'),
    preMintIntrinsicDescriptors.filter, 'pre-mint filter descriptor is restored exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'some'),
    preMintIntrinsicDescriptors.some, 'pre-mint some descriptor is restored exactly');

  const actions = provider(bridge.roster, bridge.actorId, context);
  const healDisposition = actions._nativeDecisionMetadata.skillDispositionReport
    .find(row => row.skillName === 'Heal');
  assert.equal(actions.length, 1,
    'the production Native provider must retain Heal because the six-token roster ledger covers its canonical five-token cost; disposition='
      + JSON.stringify(healDisposition));
  assert.equal(actions[0].skill.name, 'Heal');
  assert.equal(actions[0].tokenTransition.cost, 5);
  assert.equal(actions[0].resourceTransition, null,
    'R189 explicitly defines Heal with no Advanced Resource transition');

  // The Native provider has already minted the readiness capability from the
  // transport-registered descriptor. Poison page-realm globals only now, then
  // exercise the capability reader directly so this regression isolates its
  // late-read trust boundary from unrelated projection code.
  const sourceResponseIdentity =
    SourceResponseIdentity.getNormalizedR244SourceResponseIdentity(normalized);
  assert.ok(sourceResponseIdentity, 'the fixture must retain the exact normalized response identity');
  const ownerProfileBinding = {
    sourceResponseIdentity,
    matchId: normalized.match.matchId,
    lastLogId: normalized.stream.lastLogId,
    turnNo: normalized.match.turnNo,
    actorUnitKey: normalized.turn.key,
    actorSide: normalized.turn.side,
    viewerUserId: normalized.me.userId,
    pageUserId: 'u-1',
    pageUserIdType: normalized.decision.pageUserIdType,
    actorId: bridge.actorId
  };
  const originalIntrinsicDescriptors = {
    arrayIsArray: Object.getOwnPropertyDescriptor(Array, 'isArray'),
    numberIsSafeInteger: Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'),
    string: Object.getOwnPropertyDescriptor(globalThis, 'String'),
    arrayIterator: Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator)
  };
  let poisonedIntrinsicCalls = 0;
  let readinessUnderPoisonedIntrinsics = null;
  const poisonIntrinsic = name => function poisonedPageIntrinsic() {
    poisonedIntrinsicCalls += 1;
    throw new Error('page-replaced ' + name + ' must not run after capability issuance');
  };
  try {
    Object.defineProperty(Array, 'isArray', {
      ...originalIntrinsicDescriptors.arrayIsArray,
      value: poisonIntrinsic('Array.isArray')
    });
    Object.defineProperty(Number, 'isSafeInteger', {
      ...originalIntrinsicDescriptors.numberIsSafeInteger,
      value: poisonIntrinsic('Number.isSafeInteger')
    });
    Object.defineProperty(globalThis, 'String', {
      ...originalIntrinsicDescriptors.string,
      value: poisonIntrinsic('String')
    });
    Object.defineProperty(Array.prototype, Symbol.iterator, {
      ...originalIntrinsicDescriptors.arrayIterator,
      value: poisonIntrinsic('Array.prototype[Symbol.iterator]')
    });
    readinessUnderPoisonedIntrinsics =
      CurrentViewerSkillDescriptorMetadata.readBoundCurrentViewerSkillReadiness(
        actions[0], ownerProfileBinding, bridge.actorId, 'Heal'
      );
  } finally {
    Object.defineProperty(Array, 'isArray', originalIntrinsicDescriptors.arrayIsArray);
    Object.defineProperty(Number, 'isSafeInteger', originalIntrinsicDescriptors.numberIsSafeInteger);
    Object.defineProperty(globalThis, 'String', originalIntrinsicDescriptors.string);
    Object.defineProperty(Array.prototype, Symbol.iterator, originalIntrinsicDescriptors.arrayIterator);
  }
  assert.equal(poisonedIntrinsicCalls, 0,
    'late readiness extraction must use module-captured intrinsics and indexed loops');
  assert.deepEqual(readinessUnderPoisonedIntrinsics, {
    bindingStatus: 'bound',
    cooldownRemaining: { category: 'known', value: 3 },
    chargesRemaining: { category: 'known', value: 2 },
    available: { category: 'false', value: 0 }
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array, 'isArray'),
    originalIntrinsicDescriptors.arrayIsArray, 'Array.isArray descriptor is restored exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'),
    originalIntrinsicDescriptors.numberIsSafeInteger, 'Number.isSafeInteger descriptor is restored exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'String'),
    originalIntrinsicDescriptors.string, 'global String descriptor is restored exactly');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    originalIntrinsicDescriptors.arrayIterator, 'Array iterator descriptor is restored exactly');

  // Exercise the actual Native catalog capability transfer, not a test-side
  // call to copyCurrentViewerSkillReadinessCapability. The model-visible
  // candidate is structural only; raw descriptor and legality evidence stay
  // outside its enumerable graph while the feature provider receives the
  // source-bound values through StrategicObservation's private WeakMap.
  const selectorInput = StrategicObservation.buildActorObservableSelectorInput({
    roster: bridge.roster,
    actorId: bridge.actorId,
    legalActions: actions,
    perspectiveSide: 'ally',
    ply: 1
  });
  assert.equal(selectorInput.candidates.length, 1);
  const projectedHeal = selectorInput.candidates[0];
  assert.equal(Object.prototype.hasOwnProperty.call(projectedHeal, 'currentViewerSkillDescriptor'), false,
    'Native readiness descriptor is not exposed on the actor-observable candidate');
  assert.equal(Object.prototype.hasOwnProperty.call(projectedHeal, 'legalityEvidence'), false,
    'Native legality evidence is not exposed on the actor-observable candidate');
  const readinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    selectorInput.observation, projectedHeal
  );
  assert.equal(readinessFeatures.actorPrivateR420_readinessBindingBound, 1,
    'the production Native provider must transfer the exact R244/R420 capability into the model feature path');
  assert.equal(readinessFeatures.actorPrivateR420_cooldownRemainingKnown, 1);
  assert.equal(readinessFeatures.actorPrivateR420_cooldownRemainingValue, 3);
  assert.equal(readinessFeatures.actorPrivateR420_chargesRemainingKnown, 1);
  assert.equal(readinessFeatures.actorPrivateR420_chargesRemainingValue, 2);
  assert.equal(readinessFeatures.actorPrivateR420_availableFalse, 1,
    'available:false remains descriptive and does not remove the Native-legal Heal candidate');
  assert.equal(readinessFeatures.actorPrivateR244_effectStateBindingBound, 1,
    'the status snapshot is available only through the exact current-viewer R244 capability');
  assert.equal(readinessFeatures.actorPrivateR244_poisonTurnsKnown, 1);
  assert.equal(readinessFeatures.actorPrivateR244_poisonTurnsValue, 2);
  assert.equal(readinessFeatures.actorPrivateR244_poisonedTrue, 1);
  assert.equal(readinessFeatures.actorPrivateR244_bleedStacksValue, 1);
  assert.equal(readinessFeatures.actorPrivateR244_bleedTurnsValue, 3);
  assert.equal(readinessFeatures.actorPrivateR244_reviveShieldAmountValue, 4.5);
  assert.equal(readinessFeatures.actorPrivateR244_reviveShieldTurnsValue, 2);
  assert.equal(readinessFeatures.actorPrivateR244_chaosMarksValue, 2);
  assert.equal(readinessFeatures.actorPrivateR244_stunTurnsZero, 1);
  assert.equal(readinessFeatures.actorPrivateR244_burnTurnsValue, 1);
  assert.equal(readinessFeatures.actorPrivateR244_burnDamagePenaltyActiveTrue, 1);
  assert.equal(readinessFeatures.actorPrivateR244_burnActionPendingFalse, 1);
  assert.equal(readinessFeatures.actorPrivateR244_tauntTurnsRemainingZero, 1);
  assert.equal(readinessFeatures.actorPrivateR244_tauntSkipNextOwnerEndFalse, 1);
  assert.equal(readinessFeatures.actorPrivateR244_tauntSourceNull, 1);

  // Unknown source states survive the same adapter -> opaque capability ->
  // observation path without becoming zero/false. This fixture also poisons
  // an accessor field and moves another value to the prototype.
  const partialStatusPayload = structuredClone(payload);
  const partialStatusActor = partialStatusPayload.teams.ally.players_by_num['1'];
  delete partialStatusActor.poisonTurns;
  partialStatusActor.poisoned = false;
  partialStatusActor.bleedStacks = 0;
  partialStatusActor.reviveShieldAmount = null;
  delete partialStatusActor.chaosMarks;
  let statusAccessorCalls = 0;
  Object.defineProperty(partialStatusActor, 'burnActionPending', {
    enumerable: true,
    configurable: true,
    get() {
      statusAccessorCalls += 1;
      throw new Error('status accessor must not execute');
    }
  });
  const inheritedStatusPrototype = Object.create(Object.getPrototypeOf(partialStatusActor));
  Object.defineProperty(inheritedStatusPrototype, 'chaosMarks', {
    enumerable: true,
    configurable: true,
    value: 9
  });
  Object.setPrototypeOf(partialStatusActor, inheritedStatusPrototype);
  const partialStatusNormalized = gameClientState.normalizeGameClientBattleState(partialStatusPayload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  gameClientState.freezeNormalizedR244State(partialStatusNormalized);
  assert.equal(SourceResponseIdentity.registerPreCallbackNormalizedR244State(
    partialStatusNormalized, partialStatusPayload), true);
  const partialStatusBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: partialStatusPayload,
    normalizedState: partialStatusNormalized,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const partialStatusSelectorInput = StrategicObservation.buildActorObservableSelectorInput({
    roster: partialStatusBridge.roster,
    actorId: partialStatusBridge.actorId,
    legalActions: [],
    perspectiveSide: 'ally',
    ply: 1
  });
  const partialStatusObservation = partialStatusSelectorInput.observation;
  const partialStatus = StrategicObservation.readCurrentViewerPrivateEffectState(partialStatusObservation);
  assert.equal(partialStatus.bindingStatus, 'bound');
  assert.equal(partialStatus.fields.poisonTurns.category, 'missing');
  assert.equal(partialStatus.fields.poisoned.category, 'false');
  assert.equal(partialStatus.fields.bleedStacks.category, 'known');
  assert.equal(partialStatus.fields.bleedStacks.value, 0);
  assert.equal(partialStatus.fields.reviveShieldAmount.category, 'null');
  assert.equal(partialStatus.fields.burnActionPending.category, 'accessor');
  assert.equal(partialStatus.fields.chaosMarks.category, 'inherited');
  assert.equal(statusAccessorCalls, 0, 'the status accessor is retained as unknown without invoking its getter');
  const partialStatusFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    partialStatusObservation, projectedHeal
  );
  assert.equal(partialStatusFeatures.actorPrivateR244_poisonTurnsMissing, 1);
  assert.equal(partialStatusFeatures.actorPrivateR244_poisonTurnsZero, 0);
  assert.equal(partialStatusFeatures.actorPrivateR244_poisonedFalse, 1);
  assert.equal(partialStatusFeatures.actorPrivateR244_bleedStacksZero, 1);
  assert.equal(partialStatusFeatures.actorPrivateR244_reviveShieldAmountNull, 1);
  assert.equal(partialStatusFeatures.actorPrivateR244_burnActionPendingAccessor, 1);
  assert.equal(partialStatusFeatures.actorPrivateR244_chaosMarksInherited, 1);

  // Structured-clone substitution preserves descriptive profile values but
  // cannot carry the opaque current-response capability into the private vector.
  const detachedStatusObservation = structuredClone(partialStatusObservation);
  const detachedStatusFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    detachedStatusObservation, projectedHeal
  );
  assert.equal(detachedStatusFeatures.actorPrivateR244_effectStateBindingUnavailable, 1);
  assert.equal(detachedStatusFeatures.actorPrivateR244_poisonTurnsUninspectable, 1);
  assert.equal(detachedStatusFeatures.actorPrivateR244_poisonTurnsMissing, 0);

  // R385 must aggregate readiness with indexed loops, not page-owned
  // Array.prototype callbacks. A callback-bound Proxy can mutate those methods
  // after adapter load; they may also have been modified before lazy import.
  {
    const originalSomeDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'some');
    let poisonedSomeCalls = 0;
    const decisionValues = {
      decisionKey: 'r385-poisoned-some-decision',
      decisionStateSha256: 'r385-state-digest',
      invocation: 'r385-invocation',
      providerId: 'r385-provider',
      providerConfigSha256: 'r385-provider-config'
    };
    const runtimeDecisionBinding = new Proxy(decisionValues, {
      get(target, key, receiver) {
        if (key === 'providerConfigSha256') {
          Object.defineProperty(Array.prototype, 'some', {
            ...originalSomeDescriptor,
            value() {
              poisonedSomeCalls += 1;
              return false;
            }
          });
        }
        return Reflect.get(target, key, receiver);
      }
    });
    const runtimeProviderCallbackBinding = {
      ...decisionValues,
      callbackKind: 'availabilityProvider',
      callbackInvocation: 'r385-callback',
      requestSha256: 'r385-request-digest'
    };
    const stunnedActor = { ...actor, stunTurns: 1 };
    const stunnedRoster = [];
    for (let index = 0; index < bridge.roster.length; index += 1) {
      stunnedRoster[stunnedRoster.length] = bridge.roster[index] === actor
        ? stunnedActor : bridge.roster[index];
    }
    let availability;
    try {
      availability = AvailabilityR385.assessSkillAvailabilityR385({
        roster: stunnedRoster,
        actor: stunnedActor,
        skill: actions[0].skill,
        context: {
          ...context,
          runtimeDecisionBinding,
          runtimeProviderCallbackBinding
        }
      });
    } finally {
      Object.defineProperty(Array.prototype, 'some', originalSomeDescriptor);
    }
    assert.equal(availability.gates.statusRestrictions.status, 'blocked',
      'the current Stun charge remains an explicit blocked Native activation gate');
    assert.equal(availability.status, 'unavailable',
      'a blocked readiness gate must dominate unknown sibling evidence');
    assert.equal(poisonedSomeCalls, 0,
      'the R385 adapter must not dispatch through a page-replaced Array.prototype.some');
    assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'some'),
      originalSomeDescriptor, 'the hostile callback restores the exact Array method descriptor');
  }

  // An unaffordable Heal must remain absent from the legal array while the
  // Native catalog retains a separate, issuer-branded proposal after rerunning
  // availability, target coverage and the complete action-envelope contract.
  const blockedPayload = structuredClone(payload);
  blockedPayload.teams.ally.players_by_num['1'].tokens = 4;
  const blockedNormalized = gameClientState.normalizeGameClientBattleState(blockedPayload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const blockedBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: blockedPayload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const blockedSourceSkill = blockedPayload.me.skills[0];
  const blockedDescriptorBinding = CurrentViewerSkillDescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
    matchId: blockedNormalized.match.matchId,
    lastLogId: blockedNormalized.stream.lastLogId,
    turnNo: blockedNormalized.match.turnNo,
    actorBattleKey: blockedNormalized.turn.key,
    viewerUserId: blockedNormalized.me.userId,
    viewerSide: blockedNormalized.turn.side,
    pageUserId: 'u-1',
    pageUserIdType: blockedNormalized.decision.pageUserIdType,
    skills: [{
      id: blockedSourceSkill.id,
      name: blockedSourceSkill.name,
      targetType: blockedSourceSkill.target,
      tokenCost: null,
      resourceCost: null,
      requiresFullResource: false,
      descriptorMetadata: CurrentViewerSkillDescriptorMetadata.normalizeDescriptorMetadata(blockedSourceSkill, 0)
    }]
  });
  const blockedContext = {
    ...blockedBridge.context,
    rootConstruction: {
      matchId: blockedNormalized.match.matchId,
      lastLogId: blockedNormalized.stream.lastLogId,
      turnNo: blockedNormalized.match.turnNo,
      actorBattleKey: blockedNormalized.turn.key,
      viewerUserId: blockedNormalized.me.userId,
      viewerSide: blockedNormalized.turn.side
    },
    currentViewerSkillDescriptorBinding: blockedDescriptorBinding,
    gameClientState: blockedPayload,
    gameClientNormalizedState: blockedNormalized,
    gameClientNativeIdToBattleKey: blockedBridge.nativeIdToBattleKey,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: blockedBridge.actorBattleKey,
    gameClientActorId: blockedBridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1'
  };
  const blockedProvider = currentViewerProvider.createCurrentViewerNativeLegalActionProvider();
  const blockedActions = blockedProvider(blockedBridge.roster, blockedBridge.actorId, blockedContext);
  const conditionalCandidates =
    NativeActionCatalog.getNativeHypothesisOnlyTokenCandidatesForIssuedActionSet(blockedActions);
  assert.equal(blockedActions.length, 0,
    'a token-blocked action must never enter the ordinary Native legal-action array');
  assert.equal(conditionalCandidates.length, 1,
    'a token-blocked but otherwise validated candidate is retained in the private hypothesis-only pool');
  assert.equal(conditionalCandidates[0].skill.name, 'Heal');
  assert.equal(conditionalCandidates[0].tokenTransition.cost, 5);
  assert.equal(conditionalCandidates[0].legalityEvidence.tokenCost.readiness.status, 'blocked');
  assert.equal(conditionalCandidates[0].legalityEvidence.tokenCost.readiness.currentTokens, 4);
  assert.equal(conditionalCandidates[0].legalityEvidence.tokenCost.readiness.requiredTokens, 5);
  assert.equal(conditionalCandidates[0].legalityEvidence.tokenCost.readiness.remainingAfterCost, null);
  assert.equal(NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
    conditionalCandidates[0], blockedBridge.actorId, 4, 40, 5), true,
  'the sidecar candidate carries a private Native issuer binding to actor, balance, cap and cost');
  const conditionalTokenBinding =
    NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(conditionalCandidates[0]);
  assert.equal(Object.isFrozen(conditionalTokenBinding), true,
    'the decision-local balance/cap issuer snapshot is immutable');
  assert.equal(conditionalTokenBinding.actorTokens, 4);
  assert.equal(conditionalTokenBinding.actorTokensMax, 40);
  assert.equal(conditionalTokenBinding.canonicalCost, 5);
  assert.equal(conditionalCandidates[0].legalityEvidence.hypothesisOnlyTokenCandidateKind,
    'token_affordability_blocked');
  assert.equal(conditionalTokenBinding.candidateKind, 'token_affordability_blocked');
  assert.deepEqual(conditionalTokenBinding.lifecycleFieldNames, [],
    'affordability-only candidates carry an explicitly empty lifecycle field inventory');
  assert.equal(Object.isFrozen(conditionalTokenBinding.lifecycleFieldNames), true);
  assert.equal(NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
    conditionalCandidates[0], blockedBridge.actorId, 4, 40, 5,
    blockedActions._nativeDecisionMetadata.decisionKey, 'token_affordability_blocked'), true);
  assert.equal(NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
    conditionalCandidates[0], blockedBridge.actorId, 4, 40, 5,
    blockedActions._nativeDecisionMetadata.decisionKey, 'token_lifecycle_unresolved'), false,
  'a caller cannot reinterpret an affordability-issued candidate as a lifecycle candidate');
  const replacedBlockedCandidate = structuredClone(conditionalCandidates[0]);
  replacedBlockedCandidate.legalityEvidence.hypothesisOnlyTokenCandidateKind = 'token_lifecycle_unresolved';
  assert.equal(NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(replacedBlockedCandidate), null);
  assert.equal(NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
    replacedBlockedCandidate, blockedBridge.actorId, 4, 40, 5,
    blockedActions._nativeDecisionMetadata.decisionKey, 'token_lifecycle_unresolved'), false,
  'a cloned/tampered public candidate cannot inherit the private Native issuer brand');
  const blockedDecisionMetadata =
    NativeActionCatalog.getNativeDecisionMetadataForIssuedActionSet(blockedActions);
  assert.equal(typeof blockedDecisionMetadata.decisionKey, 'string');
  assert.ok(blockedDecisionMetadata.decisionKey.length > 0);
  assert.equal(NativeActionCatalog.verifyNativeDecisionMetadataForIssuedActionSet(
    blockedActions, blockedActions._nativeDecisionMetadata), true,
  'the ordinary empty set retains its verified Native disposition and private candidate pool');
  assert.equal(NativeActionCatalog.verifyNativeDecisionMetadataForIssuedActionSet(
    Object.freeze([]), blockedActions._nativeDecisionMetadata), false,
  'a replacement action set cannot borrow another set\'s Native issuer metadata');

  const tokenHypotheses = LiveMechanics.buildLiveMechanicsHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: blockedBridge.actorId,
    currentRoster: blockedBridge.roster,
    currentLegalActions: blockedActions,
    nativeIdToBattleKey: blockedBridge.nativeIdToBattleKey,
    eventEvidence: {
      matchId: '7001',
      turnNo: 4,
      cursor: {
        sinceLogId: 12,
        lastLogId: 12,
        status: 'contiguous_response_batch_only'
      },
      logRows: [],
      attackObservations: [],
      supportObservations: [],
      effectObservations: []
    },
    decisionModule: LiveHypothesisDecision
  });
  assert.ok(tokenHypotheses,
    'an issuer-bound blocked candidate creates a bounded mechanics hypothesis set');
  const conditionalProviderCalls = [];
  const conditionalConsumerResult =
    StrategicHypothesisPolicyConsumer.scoreStrategicMovesAcrossMechanicsHypotheses({
      hypothesisSet: tokenHypotheses,
      actorId: blockedBridge.actorId,
      legalActions: blockedActions,
      candidateSetProvider({
        scenario,
        baselineLegalActions,
        hypothesisOnlyTokenCandidates: worldConditionalCandidates,
        tokenTransitionPolicy
      }) {
        conditionalProviderCalls.push({
          policy: tokenTransitionPolicy,
          candidateCount: worldConditionalCandidates.length
        });
        if (tokenTransitionPolicy?.hypothesisOnlyCandidate === true) {
          assert.equal(worldConditionalCandidates.length, 1,
            'the consumer exposes only the exact candidate bound to this free-proc world');
          return { legalActions: worldConditionalCandidates, complete: true };
        }
        return {
          legalActions: baselineLegalActions,
          complete: true,
          metadata: blockedActions._nativeDecisionMetadata
        };
      },
      policyOptions: {
        actionResolvers: {
          Heal({ state, action }) {
            const afterState = structuredClone(state);
            const target = afterState.find(unit => String(unit.id) === String(action.targetId));
            assert.ok(target, 'the conditional Heal resolves against a target in this mechanics world');
            target.hp = Math.min(Number(target.maxHP ?? target.hp_max ?? 100),
              Number(target.hp ?? 0) + 5);
            target.alive = target.hp > 0;
            return { afterState, events: [], uncertainty: [] };
          }
        }
      }
    });
  assert.equal(conditionalProviderCalls.length, tokenHypotheses.scenarios.length);
  const conditionalPolicyRows = conditionalProviderCalls
    .filter(row => row.policy && row.policy.hypothesisOnlyCandidate === true);
  assert.equal(conditionalPolicyRows.length, 1,
    'only the exact scorer-issued free-proc world receives the conditional-admission capability');
  assert.equal(conditionalPolicyRows[0].policy.candidateExecutionIdentity,
    LiveHypothesisDecision.candidateExecutionIdentity(conditionalCandidates[0]));
  assert.equal(conditionalPolicyRows[0].policy.costMode, 'free_proc');
  assert.equal(conditionalPolicyRows[0].policy.gainMode, 'none');
  assert.equal(conditionalPolicyRows[0].policy.nativeDecisionKey, blockedDecisionMetadata.decisionKey);
  assert.equal(conditionalPolicyRows[0].candidateCount, 1);
  const cloneSubstitutionCalls = [];
  for (const includeOriginal of [false, true]) {
    let providerCallCount = 0;
    assert.throws(() =>
      StrategicHypothesisPolicyConsumer.scoreStrategicMovesAcrossMechanicsHypotheses({
        hypothesisSet: tokenHypotheses,
        actorId: blockedBridge.actorId,
        legalActions: blockedActions,
        candidateSetProvider({
          baselineLegalActions,
          hypothesisOnlyTokenCandidates: issuedCandidates,
          tokenTransitionPolicy
        }) {
          if (tokenTransitionPolicy?.hypothesisOnlyCandidate !== true) {
            return { legalActions: baselineLegalActions, complete: true };
          }
          providerCallCount += 1;
          const replacement = structuredClone(issuedCandidates[0]);
          // Preserve actor/skill/target execution identity and the Native
          // decision key while changing an own-data transition field. A clone
          // must not inherit the private WeakMap issuer's free-proc exception.
          replacement.tokenTransition.cost = 0;
          cloneSubstitutionCalls.push({ includeOriginal, policy: tokenTransitionPolicy });
          return {
            legalActions: includeOriginal ? [issuedCandidates[0], replacement] : [replacement],
            complete: true
          };
        },
        policyOptions: {
          actionResolvers: {
            Heal({ state, action }) {
              const afterState = structuredClone(state);
              const target = afterState.find(unit => String(unit.id) === String(action.targetId));
              assert.ok(target);
              target.hp = Math.min(Number(target.maxHP ?? target.hp_max ?? 100),
                Number(target.hp ?? 0) + 5);
              target.alive = target.hp > 0;
              return { afterState, events: [], uncertainty: [] };
            }
          }
        }
      }),
      error => error?.code === 'STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
      'a caller provider cannot substitute a clone for a Native-issued conditional candidate'
    );
    assert.equal(providerCallCount, 1,
      'the cloned candidate is rejected immediately after the per-world provider returns');
  }
  assert.equal(cloneSubstitutionCalls.length, 2);

  assert.ok(conditionalConsumerResult.worldPolicyEvaluations.some(row => row.candidateCount === 1),
    'the conditional candidate reaches the per-world policy evaluation after complete Native validation');
  assert.equal(conditionalConsumerResult.probabilitiesAssigned, false);
  assert.equal(conditionalConsumerResult.liveSubmissionAuthorized, false);

  // A new response cursor issues a different Native decision while preserving
  // the same transport-facing Heal identity. An old hypothesis set must not
  // borrow the new decision's sidecar candidate.
  const alternatePayload = structuredClone(blockedPayload);
  alternatePayload.last_log_id = 13;
  const alternateNormalized = gameClientState.normalizeGameClientBattleState(alternatePayload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const alternateBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: alternatePayload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const alternateSourceSkill = alternatePayload.me.skills[0];
  const alternateDescriptorBinding =
    CurrentViewerSkillDescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
      matchId: alternateNormalized.match.matchId,
      lastLogId: alternateNormalized.stream.lastLogId,
      turnNo: alternateNormalized.match.turnNo,
      actorBattleKey: alternateNormalized.turn.key,
      viewerUserId: alternateNormalized.me.userId,
      viewerSide: alternateNormalized.turn.side,
      pageUserId: 'u-1',
      pageUserIdType: alternateNormalized.decision.pageUserIdType,
      skills: [{
        id: alternateSourceSkill.id,
        name: alternateSourceSkill.name,
        targetType: alternateSourceSkill.target,
        tokenCost: null,
        resourceCost: null,
        requiresFullResource: false,
        descriptorMetadata:
          CurrentViewerSkillDescriptorMetadata.normalizeDescriptorMetadata(alternateSourceSkill, 0)
      }]
    });
  const alternateContext = {
    ...alternateBridge.context,
    rootConstruction: {
      matchId: alternateNormalized.match.matchId,
      lastLogId: alternateNormalized.stream.lastLogId,
      turnNo: alternateNormalized.match.turnNo,
      actorBattleKey: alternateNormalized.turn.key,
      viewerUserId: alternateNormalized.me.userId,
      viewerSide: alternateNormalized.turn.side
    },
    currentViewerSkillDescriptorBinding: alternateDescriptorBinding,
    gameClientState: alternatePayload,
    gameClientNormalizedState: alternateNormalized,
    gameClientNativeIdToBattleKey: alternateBridge.nativeIdToBattleKey,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: alternateBridge.actorBattleKey,
    gameClientActorId: alternateBridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1'
  };
  const alternateActions = blockedProvider(
    alternateBridge.roster, alternateBridge.actorId, alternateContext
  );
  const alternateCandidates =
    NativeActionCatalog.getNativeHypothesisOnlyTokenCandidatesForIssuedActionSet(alternateActions);
  const alternateMetadata =
    NativeActionCatalog.getNativeDecisionMetadataForIssuedActionSet(alternateActions);
  assert.equal(alternateCandidates.length, 1);
  assert.equal(LiveHypothesisDecision.candidateExecutionIdentity(alternateCandidates[0]),
    LiveHypothesisDecision.candidateExecutionIdentity(conditionalCandidates[0]),
  'the second decision deliberately preserves the same actor/skill/target/cost execution identity');
  assert.notEqual(alternateMetadata.decisionKey, blockedDecisionMetadata.decisionKey,
    'a new response cursor produces a distinct Native decision key');
  let crossDecisionProviderCalls = 0;
  assert.throws(() => StrategicHypothesisPolicyConsumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet: tokenHypotheses,
    actorId: alternateBridge.actorId,
    legalActions: alternateActions,
    candidateSetProvider() {
      crossDecisionProviderCalls += 1;
      return { legalActions: alternateCandidates, complete: true };
    },
    policyOptions: {
      actionResolvers: {
        Heal({ state, action }) {
          const afterState = structuredClone(state);
          const target = afterState.find(unit => String(unit.id) === String(action.targetId));
          assert.ok(target);
          target.hp = Math.min(100, Number(target.hp || 0) + 5);
          target.alive = target.hp > 0;
          return { afterState, events: [], uncertainty: [] };
        }
      }
    }
  }), error => error?.code === 'STRATEGIC_HYPOTHESIS_NATIVE_DECISION_MISMATCH',
  'an earlier hypothesis decision cannot be scored against a later Native decision');
  assert.equal(crossDecisionProviderCalls, 0,
    'the cross-decision mismatch is rejected before caller candidate-provider code runs');

  assert.throws(() => LiveHypothesisDecision.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: blockedBridge.actorId,
    baselineState: blockedBridge.roster,
    sourceCursor: {
      sinceLogId: 12,
      lastLogId: 12,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'forged-native-token-free-proc',
      rationale: 'A marker alone must not authorize a conditional Native candidate.',
      evidenceRefs: ['fixture://forged-token-candidate'],
      options: [{
        id: 'forged-free-proc',
        assumption: 'This unissued candidate is not a valid simulator proposal.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: ['fixture://forged-token-candidate'],
        patches: [],
        engineAssumptions: {
          tokenTransitionPolicy: structuredClone(conditionalPolicyRows[0].policy)
        }
      }, {
        id: 'ordinary-baseline-world',
        assumption: 'The ordinary legal-action world requires no conditional admission.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: ['fixture://forged-token-candidate'],
        patches: []
      }]
    }]
  }), /exact Native-issued affordability-blocked candidate/,
  'a caller cannot forge conditional candidate admission without the original Native issuer capability');
}

console.log('PASS current-viewer provider composition boundary');
