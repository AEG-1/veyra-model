'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const NativeActionCatalog = require('../src/actions/native_action_catalog.js');
const effects = require('../src/core/effects.js');
const NativeTransition = require('../src/core/native_transition.js');
const { RandomStream } = require('../src/core/random_triggers.js');
const CurrentViewerSkillDescriptorMetadataR422 = require('../src/actions/current_viewer_skill_descriptor_metadata.js');
const { skillBook } = require('../src/core/skill_rules.js');
const { assertCompleteNativeDecisionSet } = require('../runtime/adapters/game_client_action_transport.js');

const AVAILABILITY_GATES = [
  'cooldown',
  'charges',
  'ultimateReadiness',
  'resourceReadiness',
  'statusRestrictions',
  'modeRestrictions',
  'skillSpecificRestrictions'
];

function baseRoster({ numericIds = false, aegis = false } = {}) {
  const actorId = numericIds ? 101 : 'identity-actor';
  const allyId = numericIds ? 102 : 'identity-ally';
  const enemyId = numericIds ? 201 : 'identity-enemy';
  const makeUnit = (id, side, position) => ({
    id,
    side,
    position,
    class: 'IdentityFixture',
    alive: true,
    slotVacant: false,
    hp: 100,
    maxHP: 100,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    resource: 0,
    resourceMax: 100,
    advancedResourceName: 'Rage',
    stunTurns: 0,
    attackCore: 30,
    attackEquipment: 0,
    petAttackContribution: 0,
    defenseCore: 10,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0,
    ...(aegis ? { aegisProtections: [] } : {})
  });
  return {
    actorId,
    allyId,
    enemyId,
    roster: [
      makeUnit(actorId, 'ally', 1),
      ...(aegis ? [makeUnit(allyId, 'ally', 2)] : []),
      makeUnit(enemyId, 'enemy', 1)
    ]
  };
}

function coverageFor(roster, eligibleIds, excludedReason = 'not eligible for this action') {
  const eligible = new Set(eligibleIds.map(String));
  return {
    evaluatedUnitIds: roster.map(unit => unit.id),
    eligibleUnitIds: eligibleIds,
    excludedUnits: roster.filter(unit => !eligible.has(String(unit.id))).map(unit => ({
      unitId: unit.id,
      reason: excludedReason,
      evidence: 'synthetic Native-provider contract fixture only'
    }))
  };
}

function makeProvider({ roster, actorId, targetSpec, coverage, skillName = 'Slash', envelopeOverrides = {}, targetSetOverride = null, decisionContext = undefined, envelopeTransform = null, callbackCounts = null, runtimeInventoryCallbackCounts = null }) {
  const catalog = structuredClone(skillBook());
  assert.ok(catalog.skills[skillName], 'fixture skill must exist in the maintained skill book: ' + skillName);
  catalog.kits.IdentityFixture = [skillName];

  const targetSet = targetSetOverride || {
    complete: true,
    evidence: 'synthetic Native target identity boundary fixture; not source legality evidence',
    targets: [targetSpec],
    coverage
  };
  const providerOptions = {
    catalog,
    availabilityProvider() {
      if (callbackCounts) callbackCounts.availability += 1;
      return {
        status: 'available',
        evidence: 'synthetic availability fixture; not source legality evidence',
        gates: Object.fromEntries(AVAILABILITY_GATES.map(gate => [gate, {
          status: gate === 'ultimateReadiness' ? 'not_applicable' : 'satisfied',
          evidence: 'synthetic explicit gate fixture'
        }]))
      };
    },
    targetProvider() {
      if (callbackCounts) callbackCounts.target += 1;
      return targetSet;
    },
    actionEnvelopeProvider({ actor, skill }) {
      if (callbackCounts) callbackCounts.envelope += 1;
      const envelope = {
        turnBonus: 0,
        resourceTransition: null,
        tokenTransition: {
          cost: skill.cost,
          gain: 0,
          max: actor.tokensMax,
          costPhase: 'before_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        },
        procConfig: [],
        procCatalogComplete: true,
        evidence: {
          turnBonus: 'synthetic envelope fixture',
          resourceTransition: 'synthetic envelope fixture',
          tokenTransition: 'synthetic envelope fixture'
        },
        ...envelopeOverrides
      };
      return typeof envelopeTransform === 'function'
        ? envelopeTransform(envelope, { actor, skill })
        : envelope;
    }
  };
  if (runtimeInventoryCallbackCounts) {
    providerOptions.requireRuntimeSkillInventory = true;
    providerOptions.runtimeSkillInventoryProviderId = 'test-r817-actor-token-ledger-inventory';
    providerOptions.runtimeSkillInventoryProviderConfigHash = 'a'.repeat(64);
    providerOptions.runtimeSkillInventoryProvider = () => {
      runtimeInventoryCallbackCounts.inventory += 1;
      return {
        complete: true,
        evidence: 'synthetic decision-bound inventory fixture only',
        skillNames: [skillName]
      };
    };
  }
  const provider = NativeActionCatalog.createNativeLegalActionProvider(providerOptions);
  return provider(roster, actorId, decisionContext);
}

function targetSetFor(roster, targetSpec, eligibleIds, excludedReason) {
  return makeProvider({
    ...baseRoster(),
    roster,
    actorId: roster[0].id,
    targetSpec,
    coverage: coverageFor(roster, eligibleIds, excludedReason)
  });
}

function currentViewerDecisionContext(fixture, skillName) {
  const identity = {
    matchId: 'r817-synthetic-match',
    lastLogId: 12,
    turnNo: 4,
    actorBattleKey: String(fixture.actorId),
    viewerUserId: 'r817-synthetic-viewer',
    viewerSide: 'ally',
    pageUserId: 'r817-synthetic-viewer',
    pageUserIdType: 'string'
  };
  const sourceSkill = {
    id: 'r817-synthetic-skill-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name: skillName
  };
  const gameClientState = {
    ok: true,
    match_id: identity.matchId,
    match: { match_id: identity.matchId, turn_no: identity.turnNo, ended: false },
    last_log_id: identity.lastLogId,
    me: {
      user_id: identity.viewerUserId,
      in_match: true,
      alive: true,
      skills: [sourceSkill]
    },
    turn: {
      user_id: identity.viewerUserId,
      side: identity.viewerSide,
      key: identity.actorBattleKey
    }
  };
  return {
    rootConstruction: { ...identity },
    gameClientState,
    gameClientNativeIdToBattleKey: { [fixture.actorId]: identity.actorBattleKey },
    currentViewerSkillDescriptorBinding:
      CurrentViewerSkillDescriptorMetadataR422.createCurrentViewerSkillDescriptorBinding({
        ...identity,
        skills: [sourceSkill]
      }),
    gameClientActorId: String(fixture.actorId),
    gameClientActorBattleKey: identity.actorBattleKey,
    gameClientActorUserId: identity.viewerUserId,
    gameClientBattleSide: identity.viewerSide,
    gameClientPageUserId: identity.pageUserId
  };
}

function assertCode(callback, code, label) {
  assert.throws(callback, error => error && error.code === code, label);
}

// The availability callback result and its nested seven-gate records
// are consumed by both decision-binding and readiness validation. Snapshot
// them through own descriptors so no caller getter or Proxy [[Get]] can choose
// different values for those two consumers.
function validAvailabilityResult() {
  return {
    status: 'available',
    evidence: 'synthetic availability result own-data fixture',
    gates: Object.fromEntries(AVAILABILITY_GATES.map(gate => [gate, {
      status: gate === 'ultimateReadiness' ? 'not_applicable' : 'satisfied',
      evidence: 'synthetic availability gate fixture'
    }]))
  };
}

function runAvailabilityResultProvider(fixture, result) {
  const options = inventoryReconciliationProviderOptions(fixture);
  options.availabilityProvider = () => result;
  const provider = NativeActionCatalog.createNativeLegalActionProvider(options);
  return provider(fixture.roster, fixture.actorId,
    decisionBoundInventoryContext(fixture, ['Slash']));
}

function expectAvailabilityResultRejected(label, result, getterCount = () => 0) {
  const fixture = baseRoster();
  const before = structuredClone(fixture.roster);
  assertCode(() => runAvailabilityResultProvider(fixture, result),
    'STRATEGY_SKILL_AVAILABILITY_RESULT_INVALID', label);
  assert.equal(getterCount(), 0, label + ': no caller accessor may execute');
  assert.deepEqual(fixture.roster, before,
    label + ': malformed callback output must fail before any roster mutation');
}

{
  expectAvailabilityResultRejected('availability array root record', []);
}
{
  const result = validAvailabilityResult();
  result.gates = [];
  expectAvailabilityResultRejected('availability array gate container',
    result, () => 0);
}
{
  const result = validAvailabilityResult();
  result.gates.cooldown = [];
  expectAvailabilityResultRejected('availability array nested gate record',
    result, () => 0);
}

{
  const result = validAvailabilityResult();
  let getterReads = 0;
  Object.defineProperty(result, 'status', {
    enumerable: true, configurable: true,
    get() { getterReads += 1; return 'available'; }
  });
  expectAvailabilityResultRejected('availability top-level status accessor',
    result, () => getterReads);
}
{
  const result = validAvailabilityResult();
  let getterReads = 0;
  Object.defineProperty(result.gates.cooldown, 'status', {
    enumerable: true, configurable: true,
    get() { getterReads += 1; return 'satisfied'; }
  });
  expectAvailabilityResultRejected('availability nested gate status accessor',
    result, () => getterReads);
}
{
  const result = validAvailabilityResult();
  let getterReads = 0;
  Object.defineProperty(result.gates, 'cooldown', {
    enumerable: true, configurable: true,
    get() { getterReads += 1; return { status: 'satisfied', evidence: 'forged' }; }
  });
  expectAvailabilityResultRejected('availability gate container accessor',
    result, () => getterReads);
}
{
  const target = validAvailabilityResult();
  let getCalls = 0;
  const proxy = new Proxy(target, {
    get() {
      getCalls += 1;
      throw new Error('unexpected availability root [[Get]]');
    },
    getOwnPropertyDescriptor(inner, key) {
      return Reflect.getOwnPropertyDescriptor(inner, key);
    },
    ownKeys(inner) {
      return Reflect.ownKeys(inner);
    },
    getPrototypeOf(inner) {
      return Reflect.getPrototypeOf(inner);
    }
  });
  const fixture = baseRoster();
  const actions = runAvailabilityResultProvider(fixture, proxy);
  assert.equal(actions.length, 1,
    'a descriptor-safe availability Proxy with the ordinary result shape remains accepted');
  assert.equal(getCalls, 0,
    'availability result snapshot must not invoke root Proxy [[Get]]');
}
// A stateful descriptor trap must not return one aggregate status to
// callback binding and a different one to readiness validation.
{
  const target = validAvailabilityResult();
  const originalStatus = Object.getOwnPropertyDescriptor(target, 'status');
  let descriptorReads = 0;
  let getCalls = 0;
  const proxy = new Proxy(target, {
    get() {
      getCalls += 1;
      throw new Error('unexpected stateful availability root [[Get]]');
    },
    ownKeys(inner) {
      return Reflect.ownKeys(inner);
    },
    getPrototypeOf(inner) {
      return Reflect.getPrototypeOf(inner);
    },
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'status') {
        descriptorReads += 1;
        return { ...originalStatus, value: descriptorReads === 1 ? 'available' : 'unavailable' };
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  const fixture = baseRoster();
  const actions = runAvailabilityResultProvider(fixture, proxy);
  assert.equal(actions.length, 1,
    'availability aggregate status must use the one detached descriptor snapshot');
  assert.equal(descriptorReads, 1,
    'the top-level status descriptor must be captured exactly once');
  assert.equal(getCalls, 0,
    'the top-level availability Proxy [[Get]] trap must remain unused');
}

// The same one-read guarantee applies to the nested gate record consumed by
// per-gate readiness validation.
{
  const result = validAvailabilityResult();
  const targetGate = result.gates.cooldown;
  const originalStatus = Object.getOwnPropertyDescriptor(targetGate, 'status');
  let descriptorReads = 0;
  let getCalls = 0;
  result.gates.cooldown = new Proxy(targetGate, {
    get() {
      getCalls += 1;
      throw new Error('unexpected stateful availability gate [[Get]]');
    },
    ownKeys(inner) {
      return Reflect.ownKeys(inner);
    },
    getPrototypeOf(inner) {
      return Reflect.getPrototypeOf(inner);
    },
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'status') {
        descriptorReads += 1;
        return { ...originalStatus, value: descriptorReads === 1 ? 'satisfied' : 'blocked' };
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  const fixture = baseRoster();
  const actions = runAvailabilityResultProvider(fixture, result);
  assert.equal(actions.length, 1,
    'per-gate readiness must consume the one detached gate snapshot');
  assert.equal(descriptorReads, 1,
    'the nested cooldown status descriptor must be captured exactly once');
  assert.equal(getCalls, 0,
    'the nested gate Proxy [[Get]] trap must remain unused');
}

// A Proxy may revoke itself inside getPrototypeOf after the availability
// wrapper's first Array.isArray check. The shared own-data reader must
// normalize its second Array.isArray failure to the fixed availability error.
{
  const target = validAvailabilityResult();
  let revocable;
  revocable = Proxy.revocable(target, {
    getPrototypeOf(inner) {
      const prototype = Reflect.getPrototypeOf(inner);
      revocable.revoke();
      return prototype;
    }
  });
  expectAvailabilityResultRejected('availability root revokes during prototype inspection',
    revocable.proxy);
}
{
  const result = validAvailabilityResult();
  const targetGate = result.gates.cooldown;
  let revocable;
  revocable = Proxy.revocable(targetGate, {
    getPrototypeOf(inner) {
      const prototype = Reflect.getPrototypeOf(inner);
      revocable.revoke();
      return prototype;
    }
  });
  result.gates.cooldown = revocable.proxy;
  expectAvailabilityResultRejected('availability nested gate revokes during prototype inspection',
    result);
}

{
  const result = validAvailabilityResult();
  const gates = {};
  for (const [name, gate] of Object.entries(result.gates)) {
    gates[name] = Object.freeze({ ...gate });
  }
  const frozenResult = Object.freeze({
    status: result.status,
    evidence: result.evidence,
    gates: Object.freeze(gates)
  });
  const fixture = baseRoster();
  const actions = runAvailabilityResultProvider(fixture, frozenResult);
  assert.equal(actions.length, 1,
    'frozen own-data availability result and gate records remain valid');
  assert.equal(frozenResult.status, 'available',
    'availability snapshotting must not mutate the source callback result');
}


function runStrictAvailabilityResultProvider(fixture, availabilityResultForBinding) {
  const options = inventoryReconciliationProviderOptions(fixture);
  options.requireDecisionBindingEcho = true;
  options.runtimeSkillInventoryProvider = () => ({
    complete: true,
    evidence: 'synthetic strict inventory fixture only',
    skillNames: ['Slash']
  });
  options.runtimeSkillInventoryProviderId = 'test-r817-strict-inventory';
  options.runtimeSkillInventoryProviderConfigHash = 'a'.repeat(64);

  const baseTargetProvider = options.targetProvider;
  options.targetProvider = args => ({
    ...baseTargetProvider(args),
    decisionBinding: structuredClone(args.context.runtimeProviderCallbackBinding)
  });
  const baseActionEnvelopeProvider = options.actionEnvelopeProvider;
  options.actionEnvelopeProvider = args => ({
    ...baseActionEnvelopeProvider(args),
    decisionBinding: structuredClone(args.context.runtimeProviderCallbackBinding)
  });
  options.availabilityProvider = args =>
    availabilityResultForBinding(args.context.runtimeProviderCallbackBinding);

  const provider = NativeActionCatalog.createNativeLegalActionProvider(options);
  return provider(fixture.roster, fixture.actorId, {});
}

{
  const fixture = baseRoster();
  let nestedGetterCalls = 0;
  const nestedBindingValue = {};
  Object.defineProperty(nestedBindingValue, 'secret', {
    enumerable: true,
    configurable: true,
    get() {
      nestedGetterCalls += 1;
      throw new Error('nested decision-binding getter must not execute');
    }
  });
  let failure;
  try {
    runStrictAvailabilityResultProvider(fixture, binding => {
      const supplied = structuredClone(binding);
      supplied.decisionKey = nestedBindingValue;
      return { ...validAvailabilityResult(), decisionBinding: supplied };
    });
  } catch (error) {
    failure = error;
  }
  assert.equal(failure?.code, 'STRATEGY_PROVIDER_DECISION_BINDING_MISMATCH',
    'an object-valued strict binding leaf must be rejected as a mismatch');
  assert.equal(nestedGetterCalls, 0,
    'a nested getter in a malformed availability decision-binding leaf must never execute while building failure details');
  assert.equal(failure?.supplied?.decisionKey, '[non-primitive:object]',
    'failure diagnostics must use a scalar-only summary, not the caller-owned binding value');
}

{
  const fixture = baseRoster();
  let bindingDescriptorReads = 0;
  let bindingGetCalls = 0;
  const actions = runStrictAvailabilityResultProvider(fixture, binding => {
    const target = structuredClone(binding);
    const proxy = new Proxy(target, {
      get() {
        bindingGetCalls += 1;
        throw new Error('unexpected strict decision-binding [[Get]]');
      },
      getOwnPropertyDescriptor(inner, key) {
        const descriptor = Reflect.getOwnPropertyDescriptor(inner, key);
        if (key === 'callbackInvocation') {
          bindingDescriptorReads += 1;
          return { ...descriptor, value: bindingDescriptorReads === 1
            ? descriptor.value : descriptor.value + 1000 };
        }
        return descriptor;
      }
    });
    return { ...validAvailabilityResult(), decisionBinding: proxy };
  });
  assert.equal(actions.length, 1,
    'strict availability binding must validate against the one detached own-data snapshot');
  assert.equal(bindingDescriptorReads, 1,
    'strict availability decisionBinding descriptors must be captured exactly once');
  assert.equal(bindingGetCalls, 0,
    'strict availability decisionBinding snapshot must not invoke Proxy [[Get]]');
}


// A complete actor-bound source inventory can contain a skill that is not
// represented by the canonical kit for this actor class. Preserve known
// siblings as diagnostics, but quarantine the unmapped skill and keep every
// decision/search completeness boundary closed.
function inventoryReconciliationProviderOptions(fixture) {
  const catalog = structuredClone(skillBook());
  catalog.kits.IdentityFixture = ['Slash'];
  return {
    catalog,
    requireRuntimeSkillInventory: true,
    availabilityProvider() {
      return {
        status: 'available',
        evidence: 'synthetic availability fixture; not server legality evidence',
        gates: Object.fromEntries(AVAILABILITY_GATES.map(gate => [gate, {
          status: gate === 'ultimateReadiness' ? 'not_applicable' : 'satisfied',
          evidence: 'synthetic explicit gate fixture'
        }]))
      };
    },
    targetProvider() {
      return {
        complete: true,
        evidence: 'synthetic target fixture; not source legality evidence',
        targets: [{ targetId: fixture.enemyId }],
        coverage: coverageFor(fixture.roster, [fixture.enemyId])
      };
    },
    actionEnvelopeProvider({ actor, skill }) {
      return {
        turnBonus: 0,
        resourceTransition: null,
        tokenTransition: {
          cost: skill.cost,
          gain: 0,
          max: actor.tokensMax,
          costPhase: 'before_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        },
        procConfig: [],
        procCatalogComplete: true,
        evidence: {
          turnBonus: 'synthetic envelope fixture',
          resourceTransition: 'synthetic envelope fixture',
          tokenTransition: 'synthetic envelope fixture'
        }
      };
    }
  };
}

function decisionBoundInventoryContext(fixture, skillNames) {
  const decisionKey = 'r817-inventory-reconciliation-fixture';
  return {
    decisionKey,
    actorSkillInventory: {
      complete: true,
      evidence: 'synthetic exact decision-bound inventory contract fixture only',
      actorId: String(fixture.actorId),
      decisionKey,
      skillNames: skillNames.slice()
    }
  };
}

{
  const fixture = baseRoster();
  const options = inventoryReconciliationProviderOptions(fixture);
  const provider = NativeActionCatalog.createNativeLegalActionProvider(options);
  const inventoryNames = ['Slash', 'Fireball', 'UncataloguedSkill'];
  const context = decisionBoundInventoryContext(fixture, inventoryNames);

  const actions = provider(fixture.roster, fixture.actorId, context);
  assert.equal(actions.length, 1,
    'the canonical sibling remains materialized for diagnostics');
  assert.equal(actions[0].skill.name, 'Slash',
    'the unmapped inventory skill never becomes a candidate');
  assert.deepEqual(actions._nativeDecisionMetadata.runtimeInventory.skillNames, inventoryNames,
    'the exact complete source inventory remains intact');
  assert.deepEqual(actions._nativeDecisionMetadata.runtimeInventory.candidateSkillNames, ['Slash']);
  assert.deepEqual(actions._nativeDecisionMetadata.runtimeInventory.unrecognizedSkillNames,
    ['Fireball', 'UncataloguedSkill']);
  assert.deepEqual(actions._nativeDecisionMetadata.skillDispositionReport.map(row => row.skillName),
    ['Slash'],
    'the canonical class-kit report remains separate for R550 parity consumers');
  for (const skillName of ['Fireball', 'UncataloguedSkill']) {
    const disposition = actions._nativeDecisionMetadata.runtimeInventory
      .unrecognizedSkillDispositions.find(row => row.skillName === skillName);
    assert.equal(disposition.status, 'unresolved');
    assert.equal(disposition.reasonCode, 'STRATEGY_RUNTIME_SKILL_INVENTORY_OUTSIDE_CLASS_KIT');
    assert.ok(disposition.reason);
  }

  assert.throws(
    () => assertCompleteNativeDecisionSet(actions, fixture.actorId),
    error => error?.code === 'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET'
      && error.unrecognizedRuntimeSkillNames?.includes('Fireball')
      && error.unrecognizedRuntimeSkillNames?.includes('UncataloguedSkill')
      && error.missingInventoryDispositions?.includes('Fireball')
      && error.missingInventoryDispositions?.includes('UncataloguedSkill'),
    'R245 must reject the full decision when any exact inventory skill lacks a class-kit mapping'
  );

  const valueObservation = provider.forValueObservation(
    fixture.roster, fixture.actorId, 'ally', context, inventoryNames
  );
  assert.equal(valueObservation.complete, false);
  assert.equal(valueObservation.evidence.completeActionSet, false);
  assert.equal(valueObservation.evidence.actionSetCompleteness,
    'known_candidates_with_unrecognized_runtime_skills');
  assert.equal(valueObservation.legalActions.length, 1,
    'value diagnostics preserve the independently materialized Slash sibling');
  assert.deepEqual(valueObservation.evidence.unresolvedActionDispositions
    .filter(row => row.reasonCode === 'STRATEGY_RUNTIME_SKILL_INVENTORY_OUTSIDE_CLASS_KIT')
    .map(row => row.skillName).sort(), ['Fireball', 'UncataloguedSkill']);
  assert.equal(valueObservation.evidence.unrecognizedRuntimeSkillDispositions.length, 2);

  const searchRuntime = NativeActionCatalog.createNativeCatalogStochasticSearchRuntime({
    ...options,
    combatants: fixture.roster,
    sideOrder: ['ally', 'enemy'],
    initialActorId: fixture.actorId,
    cycleEligibility: 'dynamic',
    advanceState: state => state
  });
  assert.throws(
    () => searchRuntime.turnProvider(fixture.roster, context),
    error => error?.code === 'STRATEGY_RUNTIME_SKILL_INVENTORY_OUTSIDE_CLASS_KIT'
      && error.unrecognizedSkillNames?.includes('Fireball')
      && error.unrecognizedSkillNames?.includes('UncataloguedSkill'),
    'the multi-turn search runtime must not rank a partial action set'
  );
}

// Array.isArray throws on a revoked root Proxy; normalize that failure to
// the fixed reader-result contract error before any candidate construction.
{
  const revoked = Proxy.revocable({
    complete: true, evidence: 'synthetic revoked reader', skillNames: ['Slash']
  }, {});
  revoked.revoke();
  expectRuntimeInventoryReaderRejected('revoked reader result root',
    revoked.proxy, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID');
}

// Reject an over-limit ordinary array from its own length descriptor
// before asking a Proxy to materialize the full own-key list.
{
  const oversized = Array.from({ length: 1025 }, (_, index) => 'Skill' + index);
  let ownKeysCalls = 0;
  let prototypeCalls = 0;
  let lengthDescriptorCalls = 0;
  const skillNames = new Proxy(oversized, {
    ownKeys(target) {
      ownKeysCalls += 1;
      return Reflect.ownKeys(target);
    },
    getPrototypeOf(target) {
      prototypeCalls += 1;
      return Reflect.getPrototypeOf(target);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') lengthDescriptorCalls += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  expectRuntimeInventoryReaderRejected('over-limit skill inventory length preflight',
    { complete: true, evidence: 'synthetic over-limit reader', skillNames },
    'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID');
  assert.equal(lengthDescriptorCalls, 1,
    'the own length descriptor is inspected exactly once');
  assert.equal(prototypeCalls, 0,
    'an over-limit inventory must be rejected before prototype reflection');
  assert.equal(ownKeysCalls, 0,
    'an over-limit inventory must be rejected before own-key enumeration');
}

// The configured decision-bound reader result is a separate source trust
// boundary from caller context.actorSkillInventory. Snapshot it with own
// descriptors only, including the nested dense skillNames array.
function runtimeInventoryReaderProvider(fixture, reader) {
  const options = inventoryReconciliationProviderOptions(fixture);
  options.runtimeSkillInventoryProvider = reader;
  options.runtimeSkillInventoryProviderId = 'r817-synthetic-runtime-inventory-reader';
  options.runtimeSkillInventoryProviderConfigHash = 'a'.repeat(64);
  const provider = NativeActionCatalog.createNativeLegalActionProvider(options);
  return provider(fixture.roster, fixture.actorId);
}

function expectRuntimeInventoryReaderRejected(label, result, expectedCode, getterCount = () => 0) {
  const fixture = baseRoster();
  const before = structuredClone(fixture.roster);
  assertCode(() => runtimeInventoryReaderProvider(fixture, () => result), expectedCode, label);
  assert.equal(getterCount(), 0, label + ': no caller accessor may execute');
  assert.deepEqual(fixture.roster, before, label + ': rejection must precede candidate/roster mutation');
}

// The callback's outer record is also a bounded reflection surface. Reject
// phantom own keys before requesting any descriptor from the caller Proxy.
{
  let descriptorReads = 0;
  const record = new Proxy({
    complete: true,
    evidence: 'synthetic oversized outer reader record',
    skillNames: ['Slash']
  }, {
    ownKeys(target) {
      return [
        ...Reflect.ownKeys(target),
        ...Array.from({ length: 4096 }, (_, index) => 'phantom_' + index)
      ];
    },
    getOwnPropertyDescriptor(target, key) {
      descriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  expectRuntimeInventoryReaderRejected('oversized outer runtime inventory own-key list',
    record, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SCHEMA_INVALID');
  assert.equal(descriptorReads, 0,
    'oversized outer reader key lists must reject before any field descriptor read');
}

{
  let getterReads = 0;
  const result = { complete: true, skillNames: ['Slash'] };
  Object.defineProperty(result, 'evidence', {
    enumerable: true,
    configurable: true,
    get() { getterReads += 1; return 'synthetic evidence'; }
  });
  expectRuntimeInventoryReaderRejected('reader evidence accessor',
    result, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SCHEMA_INVALID', () => getterReads);
}
{
  let getterReads = 0;
  const result = { complete: true, evidence: 'synthetic evidence' };
  Object.defineProperty(result, 'skillNames', {
    enumerable: true,
    configurable: true,
    get() { getterReads += 1; return ['Slash']; }
  });
  expectRuntimeInventoryReaderRejected('reader skillNames accessor',
    result, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SCHEMA_INVALID', () => getterReads);
}
{
  let getterReads = 0;
  const names = new Array(1);
  Object.defineProperty(names, '0', {
    enumerable: true, configurable: true,
    get() { getterReads += 1; return 'Slash'; }
  });
  expectRuntimeInventoryReaderRejected('reader skillNames element accessor', {
    complete: true, evidence: 'synthetic evidence', skillNames: names
  }, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID', () => getterReads);
}
{
  expectRuntimeInventoryReaderRejected('reader sparse skillNames array', {
    complete: true, evidence: 'synthetic evidence', skillNames: new Array(1)
  }, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID');
}
{
  const result = { complete: true, evidence: 'synthetic evidence', skillNames: ['Slash'] };
  result[Symbol('unexpected-reader-field')] = true;
  expectRuntimeInventoryReaderRejected('reader symbol field', result,
    'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SCHEMA_INVALID');
}
{
  const boundedAfterTrim = ' '.repeat(8) + 'S'.repeat(250) + ' '.repeat(8);
  expectRuntimeInventoryReaderRejected('reader skill name raw length bound', {
    complete: true, evidence: 'synthetic evidence', skillNames: [boundedAfterTrim]
  }, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID');
}
{
  const boundedAfterTrim = ' '.repeat(8) + 'E'.repeat(4090) + ' '.repeat(8);
  expectRuntimeInventoryReaderRejected('reader evidence raw length bound', {
    complete: true, evidence: boundedAfterTrim, skillNames: []
  }, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_EVIDENCE_MISSING');
}
{
  const names = ['Slash'];
  names.extra = 'not a skill';
  expectRuntimeInventoryReaderRejected('reader extra skillNames property', {
    complete: true, evidence: 'synthetic evidence', skillNames: names
  }, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID');
}
{
  let getterReads = 0;
  const result = { complete: true, evidence: 'synthetic evidence', skillNames: ['Slash'] };
  Object.defineProperty(result, 'then', {
    enumerable: true,
    configurable: true,
    get() { getterReads += 1; return () => {}; }
  });
  expectRuntimeInventoryReaderRejected('reader then accessor',
    result, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SCHEMA_INVALID', () => getterReads);
}
{
  let reflectionCalls = 0;
  const result = new Proxy({
    complete: true, evidence: 'synthetic evidence', skillNames: ['Slash']
  }, {
    ownKeys(target) {
      reflectionCalls += 1;
      throw new Error('synthetic reader ownKeys failure');
    }
  });
  expectRuntimeInventoryReaderRejected('reader reflection failure',
    result, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID');
  assert.equal(reflectionCalls, 1);
}
// Never inspect an arbitrary value thrown by caller-controlled reflection.
// A hostile Proxy used as the thrown value must not get its own `code` trap read.
{
  let codeReads = 0;
  const thrown = new Proxy({}, {
    get(_target, key) {
      if (key === 'code') {
        codeReads += 1;
        throw new Error('unexpected thrown-value property read');
      }
      return undefined;
    }
  });
  const result = new Proxy({
    complete: true, evidence: 'synthetic hostile reflection error', skillNames: ['Slash']
  }, {
    ownKeys() { throw thrown; }
  });
  expectRuntimeInventoryReaderRejected('hostile thrown reflection value',
    result, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID', () => codeReads);
}

{
  const names = Object.freeze(['Slash']);
  const result = Object.freeze(Object.assign(Object.create(null), {
    complete: true, evidence: 'synthetic frozen null-prototype reader result', skillNames: names
  }));
  const fixture = baseRoster();
  const actions = runtimeInventoryReaderProvider(fixture, () => result);
  assert.equal(actions.length, 1,
    'frozen null-prototype own-data reader results remain valid');
  assert.equal(actions[0].skill.name, 'Slash');
  assert.deepEqual(actions._nativeDecisionMetadata.runtimeInventory.skillNames, ['Slash']);
  assert.deepEqual(result.skillNames, ['Slash'],
    'snapshotting must not mutate the frozen source inventory');
}
{
  const fixture = baseRoster();
  let getTrapCalls = 0;
  let skillNameOwnKeysCalls = 0;
  const skillNames = new Proxy(['Slash'], {
    ownKeys(target) {
      skillNameOwnKeysCalls += 1;
      return Reflect.ownKeys(target);
    }
  });
  const result = new Proxy({
    complete: true, evidence: 'synthetic proxy descriptor snapshot', skillNames
  }, {
    get() {
      getTrapCalls += 1;
      throw new Error('unexpected reader [[Get]]');
    },
    getPrototypeOf(target) {
      return Reflect.getPrototypeOf(target);
    }
  });
  const actions = runtimeInventoryReaderProvider(fixture, () => result);
  assert.equal(actions.length, 1);
  assert.equal(getTrapCalls, 0,
    'reader result validation must not execute Proxy [[Get]] traps');
  assert.equal(skillNameOwnKeysCalls, 1,
    'skillNames own keys are captured exactly once');
}

// In-limit arrays can still report oversized Proxy own-key lists.
{
  const fixture = baseRoster();
  let indexDescriptorReads = 0;
  const skillNames = new Proxy(['Slash'], {
    ownKeys(target) {
      return [...Reflect.ownKeys(target), ...Array.from({ length: 4096 }, (_, index) => 'phantom_' + index)];
    },
    getOwnPropertyDescriptor(target, key) {
      if (key !== 'length') indexDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  expectRuntimeInventoryReaderRejected('in-limit skill inventory with oversized own-key list', {
    complete: true, evidence: 'synthetic phantom-key inventory', skillNames
  }, 'STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID');
  assert.equal(indexDescriptorReads, 0,
    'oversized skill-name key lists must reject before reading any element descriptor');
}

// A fully reconciled inventory retains existing behavior across the provider,
// value-observation and native multi-turn search consumers.
{
  const fixture = baseRoster();
  const options = inventoryReconciliationProviderOptions(fixture);
  const provider = NativeActionCatalog.createNativeLegalActionProvider(options);
  const inventoryNames = ['Slash'];
  const context = decisionBoundInventoryContext(fixture, inventoryNames);
  const actions = provider(fixture.roster, fixture.actorId, context);
  assert.equal(actions.length, 1);
  assert.deepEqual(actions._nativeDecisionMetadata.runtimeInventory.unrecognizedSkillNames, []);
  assert.doesNotThrow(() =>
    assertCompleteNativeDecisionSet(actions, fixture.actorId, { requireDecisionBindingEcho: false })
  );
  const valueObservation = provider.forValueObservation(
    fixture.roster, fixture.actorId, 'ally', context, inventoryNames
  );
  assert.equal(valueObservation.complete, true);
  const searchRuntime = NativeActionCatalog.createNativeCatalogStochasticSearchRuntime({
    ...options,
    combatants: fixture.roster,
    sideOrder: ['ally', 'enemy'],
    initialActorId: fixture.actorId,
    cycleEligibility: 'dynamic',
    advanceState: state => state
  });
  const scheduledTurn = searchRuntime.turnProvider(fixture.roster, context);
  assert.equal(scheduledTurn.actorId, fixture.actorId);
  assert.equal(scheduledTurn.legalActions.length, 1);
}


// The outer target-provider result is snapshotted before reading complete,
// evidence, status, targets or the decision-binding echo. Accessors on that
// outer record must never execute.
{
  const fixture = baseRoster();
  let getterCalls = 0;
  const targetSet = {
    evidence: 'synthetic outer-result accessor fixture',
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  Object.defineProperty(targetSet, 'complete', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return true; }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: targetSet
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'outer target-set accessor must fail before target-set field reads');
  assert.equal(getterCalls, 0, 'outer target-set accessors must not execute');
}

// The outer target-set targets array is part of the same snapshot boundary,
// not a later map() over callback-owned data.
{
  const fixture = baseRoster();
  let getterCalls = 0;
  const targets = [];
  targets.length = 1;
  Object.defineProperty(targets, '0', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return { targetId: fixture.enemyId }; }
  });
  const targetSet = {
    complete: true,
    evidence: 'synthetic target-array accessor fixture',
    targets,
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: targetSet
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'target array accessor must fail before candidate mapping');
  assert.equal(getterCalls, 0, 'target array accessors must not execute');
}

// An in-bound target array with an oversized Proxy own-key list must reject
// before per-element descriptors are read or candidate validation begins.
{
  const fixture = baseRoster();
  const before = structuredClone(fixture.roster);
  let elementDescriptorReads = 0;
  const targets = new Proxy([{ targetId: fixture.enemyId }], {
    ownKeys(target) {
      return [...Reflect.ownKeys(target), ...Array.from({ length: 4096 }, (_, index) => 'phantom_' + index)];
    },
    getOwnPropertyDescriptor(target, key) {
      if (key !== 'length') elementDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const targetSet = {
    complete: true,
    evidence: 'synthetic oversized target-array key inventory',
    targets,
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture, targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]), targetSetOverride: targetSet
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'oversized target-array own-key inventories must fail before descriptor scanning');
  assert.equal(elementDescriptorReads, 0,
    'oversized target-array key lists must reject before any element descriptor read');
  assert.deepEqual(fixture.roster, before,
    'oversized target-array reflection must not mutate the caller roster');
}

// Record own-key inventories receive the same early bound as arrays.
{
  const fixture = baseRoster();
  let recordDescriptorReads = 0;
  const extension = new Proxy({}, {
    ownKeys() {
      return Array.from({ length: 4097 }, (_, index) => 'phantom_' + index);
    },
    getOwnPropertyDescriptor(target, key) {
      recordDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const targetSet = {
    complete: true,
    evidence: 'synthetic oversized target-record key inventory',
    extension,
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture, targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]), targetSetOverride: targetSet
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'oversized record own-key inventories must fail before descriptor scanning');
  assert.equal(recordDescriptorReads, 0,
    'oversized record key lists must reject before any property descriptor read');
}

// The target-provider graph snapshot already detaches nested metadata before
// validateTargetSpec creates targetMetadata. Keep a non-Aegis accessor canary
// to guard this earlier shared snapshot boundary.
{
  const fixture = baseRoster();
  let getterReads = 0;
  const metadata = { nested: {} };
  Object.defineProperty(metadata.nested, 'description', {
    enumerable: true,
    get() { getterReads += 1; return 'caller data'; }
  });
  const targetSet = {
    complete: true,
    evidence: 'synthetic nested metadata accessor',
    targets: [{ targetId: fixture.enemyId, metadata }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture, targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]), targetSetOverride: targetSet
  }), 'STRATEGY_TARGET_METADATA_INVALID',
  'nested metadata accessors must fail at the provider metadata snapshot boundary');
  assert.equal(getterReads, 0,
    'nested non-Aegis metadata accessors must not execute during target-metadata cloning');
}

// The detached result snapshot has finite scalar budgets as well as
// graph-depth, node and array-count limits. Exercise the failure paths before
// target validation, so a provider cannot make one large string or a wide set
// of small strings bypass the structural budget.
{
  const fixture = baseRoster();
  const oversized = {
    complete: true,
    evidence: 'x'.repeat(8193),
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: oversized
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'an individually oversized result string must fail the scalar snapshot budget');
}
{
  const fixture = baseRoster();
  const oversized = {
    complete: true,
    evidence: 'aggregate string budget fixture',
    extension: Array.from({ length: 129 }, () => 'x'.repeat(8192)),
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: oversized
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'many individually bounded strings must still respect the aggregate string budget');
}

// A flat record with thousands of primitive fields must be rejected by
// the per-record property cap before the descriptor walker builds a snapshot.
{
  const fixture = baseRoster();
  const extension = Object.fromEntries(
    Array.from({ length: 4097 }, (_, index) => ['field_' + index, index])
  );
  const wide = {
    complete: true,
    evidence: 'wide record fixture',
    extension,
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: wide
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'wide own-data records must fail the property-count limit');
}

// Cycle, depth and node-count limits are applied to the detached graph before
// any target mapping or action-envelope callback can consume a partial result.
{
  const fixture = baseRoster();
  const cyclic = {
    complete: true,
    evidence: 'cyclic graph fixture',
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  cyclic.extension = { parent: cyclic };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: cyclic
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'cyclic target-provider result graphs must fail before candidate enumeration');
}
{
  const fixture = baseRoster();
  let nested = {};
  for (let index = 0; index < 34; index += 1) nested = { next: nested };
  const tooDeep = {
    complete: true,
    evidence: 'deep graph fixture',
    extension: nested,
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: tooDeep
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'target-provider result graphs beyond the depth limit must fail closed');
}
{
  const fixture = baseRoster();
  const tooManyNodes = {
    complete: true,
    evidence: 'node budget fixture',
    extension: Array.from({ length: 4096 }, () => ({})),
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: tooManyNodes
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'target-provider result graphs beyond the node limit must fail closed');
}

// The aggregate property budget spans many individually valid records,
// not just the per-record cap. This fixture is below the node and scalar limits
// but exceeds the total number of graph properties.
{
  const fixture = baseRoster();
  const extension = Array.from({ length: 2048 }, () => ({
    a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8
  }));
  const wideGraph = {
    complete: true,
    evidence: 'aggregate property budget fixture',
    extension,
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: wideGraph
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'many narrow records must still respect the aggregate property-count budget');
}

// Enforce the array-length budget before prototype/key reflection. The
// over-limit Proxy must expose its own length exactly once and must not get a
// chance to enumerate an attacker-controlled key list.
{
  const fixture = baseRoster();
  const backing = new Array(10001);
  let lengthDescriptorReads = 0;
  let prototypeTrapCalls = 0;
  let ownKeysTrapCalls = 0;
  const oversizedTargets = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') lengthDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    getPrototypeOf(target) {
      prototypeTrapCalls += 1;
      return Reflect.getPrototypeOf(target);
    },
    ownKeys(target) {
      ownKeysTrapCalls += 1;
      return Reflect.ownKeys(target);
    }
  });
  const targetSet = {
    complete: true,
    evidence: 'oversized target array length preflight fixture',
    targets: oversizedTargets,
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: targetSet
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'an over-limit Proxy array must be rejected from its length descriptor before enumeration');
  assert.equal(lengthDescriptorReads, 1,
    'the array length descriptor must be inspected exactly once');
  assert.equal(prototypeTrapCalls, 0,
    'an over-limit array must be rejected before Proxy getPrototypeOf');
  assert.equal(ownKeysTrapCalls, 0,
    'an over-limit array must be rejected before Proxy ownKeys can materialize the key list');
}

// A revoked root Proxy throws from Array.isArray before descriptors are
// available. Normalize that reflection failure to the fixed provider contract.
{
  const fixture = baseRoster();
  const revocable = Proxy.revocable({}, {});
  revocable.revoke();
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: revocable.proxy
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'revoked root proxies must fail with the normalized target-provider error');
}

// Inherited fields and reflection failures are rejected without using ordinary
// property reads. The same fixed transport error is returned for a descriptor
// Proxy that throws; no target or action callback is reached.
{
  const fixture = baseRoster();
  let getterCalls = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'complete', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return true;
    }
  });
  const inherited = Object.assign(Object.create(prototype), {
    evidence: 'inherited field fixture',
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: inherited
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'custom-prototype target-provider records must be rejected');
  assert.equal(getterCalls, 0, 'inherited complete accessors must not execute');
}
{
  const fixture = baseRoster();
  let getCalls = 0;
  const backing = {
    complete: true,
    evidence: 'reflection failure fixture',
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  const uninspectable = new Proxy(backing, {
    getOwnPropertyDescriptor() {
      throw new Error('untrusted reflection failure');
    },
    get() {
      getCalls += 1;
      throw new Error('ordinary reads must not be attempted');
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: uninspectable
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'descriptor reflection failures must be normalized to the target-provider error contract');
  assert.equal(getCalls, 0, 'reflection failure must not fall back to ordinary property reads');
}

// A Proxy may return a valid complete descriptor and mutate another backing
// field before the later per-field descriptor lookup. The whole Proxy-backed
// graph must still be rejected rather than accepting a mixed pre/post-mutation
// snapshot of completeness and candidate targets.
{
  const fixture = baseRoster();
  let descriptorTrapCalls = 0;
  const backing = {
    complete: true,
    evidence: 'synthetic target-set Proxy fixture',
    targets: [{ targetId: fixture.enemyId }],
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  };
  const targetSet = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'complete' && descriptor) {
        descriptorTrapCalls += 1;
        target.targets = [{ targetId: fixture.actorId }];
      }
      return descriptor;
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    targetSetOverride: targetSet
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  'cross-field-mutating Proxy target-set results must fail before candidates are returned');
  assert.ok(descriptorTrapCalls > 0, 'hostile descriptor trap fixture must execute');
}


// The two specialized candidate paths use the same callback-data boundary as
// the ordinary skill path. Exercise the actual Revive preflight and current-
// viewer Support branch so later refactors cannot accidentally bypass the
// descriptor snapshot at either call site.
for (const skillName of ['Revive', 'Sanctified Breach']) {
  const fixture = baseRoster({ aegis: true });
  const targetId = skillName === 'Revive' ? fixture.allyId : fixture.enemyId;
  if (skillName === 'Revive') {
    const defeatedAlly = fixture.roster.find(unit => unit.id === fixture.allyId);
    defeatedAlly.alive = false;
    defeatedAlly.hp = 0;
  }

  let getterCalls = 0;
  const targetSet = {
    complete: true,
    evidence: 'synthetic specialized-path accessor fixture',
    targets: [{ targetId }],
    coverage: coverageFor(fixture.roster, [targetId])
  };
  Object.defineProperty(targetSet, 'complete', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return true; }
  });

  const currentViewerContext = currentViewerDecisionContext(fixture, skillName);

  assertCode(() => makeProvider({
    ...fixture,
    skillName,
    targetSpec: { targetId },
    coverage: coverageFor(fixture.roster, [targetId]),
    targetSetOverride: targetSet,
    decisionContext: currentViewerContext
  }), 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID',
  skillName + ' current-viewer target result must be snapshotted before branch-specific target reads');
  assert.equal(getterCalls, 0,
    skillName + ' current-viewer target-result accessor must not execute');
}


// Primitive actor and roster identities are validated before any String
// coercion, roster clone, or provider callback can observe the caller's value.
{
  const fixture = baseRoster();
  let coercions = 0;
  let targetCalls = 0;
  const hostileActorId = {
    [Symbol.toPrimitive]() { coercions += 1; return fixture.actorId; }
  };
  assertCode(() => {
    const provider = NativeActionCatalog.createNativeLegalActionProvider({
      catalog: (() => {
        const catalog = structuredClone(skillBook());
        catalog.kits.IdentityFixture = ['Slash'];
        return catalog;
      })(),
      availabilityProvider() {
        targetCalls += 1;
        throw new Error('availability must not run for an invalid actor identity');
      },
      targetProvider() {
        targetCalls += 1;
        return null;
      },
      actionEnvelopeProvider() {
        targetCalls += 1;
        return null;
      }
    });
    provider(fixture.roster, hostileActorId);
  }, 'STRATEGY_ACTOR_ID_INVALID',
  'object actor IDs must be rejected before provider callbacks');
  assert.equal(coercions, 0, 'invalid actor identity must not invoke coercion hooks');
  assert.equal(targetCalls, 0, 'invalid actor identity must fail before callbacks');

  const hostileRoster = baseRoster();
  // Construct the expected coverage while every identity is still primitive.
  // The fixture itself must not invoke the hostile ID conversion hook before
  // the provider boundary under test.
  const hostileCoverage = coverageFor(hostileRoster.roster, [hostileRoster.enemyId]);
  let rosterCoercions = 0;
  hostileRoster.roster[0].id = {
    [Symbol.toPrimitive]() { rosterCoercions += 1; return hostileRoster.actorId; }
  };
  assertCode(() => makeProvider({
    ...hostileRoster,
    targetSpec: { targetId: hostileRoster.enemyId },
    coverage: hostileCoverage
  }), 'STRATEGY_ROSTER_ID_INVALID',
  'object roster IDs must be rejected before roster cloning');
  assert.equal(rosterCoercions, 0, 'invalid roster identity must not invoke coercion hooks');

  const accessorRoster = baseRoster();
  // As above, capture the valid coverage fixture before installing the
  // accessor so the test helper does not execute the getter under test.
  const accessorCoverage = coverageFor(accessorRoster.roster, [accessorRoster.enemyId]);
  let rosterGetterCalls = 0;
  Object.defineProperty(accessorRoster.roster[0], 'id', {
    enumerable: true,
    configurable: true,
    get() { rosterGetterCalls += 1; return accessorRoster.actorId; }
  });
  assertCode(() => makeProvider({
    ...accessorRoster,
    targetSpec: { targetId: accessorRoster.enemyId },
    coverage: accessorCoverage
  }), 'STRATEGY_ROSTER_ID_INVALID',
  'accessor-backed roster IDs must be rejected before roster cloning');
  assert.equal(rosterGetterCalls, 0, 'roster ID accessor must never execute');
}

// The Native module captures Array.isArray at load time. Candidate admission
// must not consult a later page replacement before it reaches the captured
// token/identity preflight.
{
  const fixture = baseRoster();
  const callbackCounts = { availability: 0, target: 0, envelope: 0 };
  const catalog = structuredClone(skillBook());
  catalog.kits.IdentityFixture = ['Slash'];
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog,
    availabilityProvider() {
      callbackCounts.availability += 1;
      throw new Error('availability must not run for a non-array roster');
    },
    targetProvider() {
      callbackCounts.target += 1;
      throw new Error('target must not run for a non-array roster');
    },
    actionEnvelopeProvider() {
      callbackCounts.envelope += 1;
      throw new Error('envelope must not run for a non-array roster');
    }
  });
  const nativeDefine = Object.defineProperty;
  const arrayIsArrayDescriptor = Object.getOwnPropertyDescriptor(Array, 'isArray');
  let hostileCalls = 0;
  let failure = null;
  try {
    nativeDefine(Array, 'isArray', {
      ...arrayIsArrayDescriptor,
      value() {
        hostileCalls += 1;
        throw new Error('page-replaced Array.isArray must not run after Native module load');
      }
    });
    try {
      provider({}, fixture.actorId);
    } catch (error) {
      failure = error;
    }
  } finally {
    nativeDefine(Array, 'isArray', arrayIsArrayDescriptor);
  }
  assert.ok(failure instanceof TypeError);
  assert.equal(failure.message, 'roster must be an array');
  assert.equal(hostileCalls, 0,
    'Native candidate admission must use the Array.isArray intrinsic captured before page mutation');
  assert.deepEqual(callbackCounts, { availability: 0, target: 0, envelope: 0 },
    'invalid roster container must fail before every candidate provider');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array, 'isArray'), arrayIsArrayDescriptor);
}

// A valid roster Proxy may poison page-realm array and reflection intrinsics
// during token descriptor preflight, then return normally. The complete Native
// candidate path must continue through captured module-init operations.
{
  const fixture = baseRoster();
  const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const nativeDefine = Object.defineProperty;
  const nativeGetPrototype = Object.getPrototypeOf;
  const nativeOwnKeys = Reflect.ownKeys;
  const nativeIsArrayDescriptor = nativeGetOwn(Array, 'isArray');
  const nativeGetOwnDescriptor = nativeGetOwn(Object, 'getOwnPropertyDescriptor');
  const nativeGetPrototypeDescriptor = nativeGetOwn(Object, 'getPrototypeOf');
  const nativeOwnKeysDescriptor = nativeGetOwn(Reflect, 'ownKeys');
  const nativeHasOwnDescriptor = nativeGetOwn(Object.prototype, 'hasOwnProperty');
  const nativeSafeIntegerDescriptor = nativeGetOwn(Number, 'isSafeInteger');
  const nativeCreateDescriptor = nativeGetOwn(Object, 'create');
  const nativeDefineDescriptor = nativeGetOwn(Object, 'defineProperty');
  const nativeKeysDescriptor = nativeGetOwn(Object, 'keys');
  let descriptorTrapCalls = 0;
  let hostileCalls = 0;
  let poisoned = false;

  function hostile(name) {
    return function hostilePageIntrinsic() {
      hostileCalls += 1;
      throw new Error(name + ' must not execute after a caller Proxy descriptor trap');
    };
  }

  function poisonPageIntrinsics() {
    if (poisoned) return;
    poisoned = true;
    nativeDefine(Array, 'isArray', {
      ...nativeIsArrayDescriptor,
      value: hostile('Array.isArray')
    });
    nativeDefine(Object, 'getOwnPropertyDescriptor', {
      ...nativeGetOwnDescriptor,
      value: hostile('Object.getOwnPropertyDescriptor')
    });
    nativeDefine(Object, 'getPrototypeOf', {
      ...nativeGetPrototypeDescriptor,
      value: hostile('Object.getPrototypeOf')
    });
    nativeDefine(Reflect, 'ownKeys', {
      ...nativeOwnKeysDescriptor,
      value: hostile('Reflect.ownKeys')
    });
    nativeDefine(Object.prototype, 'hasOwnProperty', {
      ...nativeHasOwnDescriptor,
      value: hostile('Object.prototype.hasOwnProperty')
    });
    nativeDefine(Number, 'isSafeInteger', {
      ...nativeSafeIntegerDescriptor,
      value: hostile('Number.isSafeInteger')
    });
    nativeDefine(Object, 'create', {
      ...nativeCreateDescriptor,
      value: hostile('Object.create')
    });
    nativeDefine(Object, 'defineProperty', {
      ...nativeDefineDescriptor,
      value: hostile('Object.defineProperty')
    });
    nativeDefine(Object, 'keys', {
      ...nativeKeysDescriptor,
      value: hostile('Object.keys')
    });
  }

  const proxiedActor = new Proxy(fixture.roster[0], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'tokens') {
        descriptorTrapCalls += 1;
        poisonPageIntrinsics();
      }
      return nativeGetOwn(target, key);
    }
  });
  fixture.roster[0] = proxiedActor;
  let actions;
  try {
    actions = makeProvider({
      ...fixture,
      roster: fixture.roster,
      targetSpec: { targetId: fixture.enemyId },
      coverage
    });
  } finally {
    nativeDefine(Array, 'isArray', nativeIsArrayDescriptor);
    nativeDefine(Object, 'getOwnPropertyDescriptor', nativeGetOwnDescriptor);
    nativeDefine(Object, 'getPrototypeOf', nativeGetPrototypeDescriptor);
    nativeDefine(Reflect, 'ownKeys', nativeOwnKeysDescriptor);
    nativeDefine(Object.prototype, 'hasOwnProperty', nativeHasOwnDescriptor);
    nativeDefine(Number, 'isSafeInteger', nativeSafeIntegerDescriptor);
    nativeDefine(Object, 'create', nativeCreateDescriptor);
    nativeDefine(Object, 'defineProperty', nativeDefineDescriptor);
    nativeDefine(Object, 'keys', nativeKeysDescriptor);
  }
  assert.equal(poisoned, true,
    'the valid roster descriptor Proxy must poison page intrinsics during preflight');
  assert.ok(descriptorTrapCalls > 0,
    'the Native token-ledger descriptor preflight must inspect the proxied actor');
  assert.equal(hostileCalls, 0,
    'the complete Native candidate path must not invoke replaced page array/reflection intrinsics');
  assert.equal(actions.length, 1,
    'a valid roster retains its original single Slash candidate after hostile descriptor traps');
  assert.deepEqual(nativeGetOwn(Array, 'isArray'), nativeIsArrayDescriptor);
  assert.deepEqual(nativeGetOwn(Object, 'getOwnPropertyDescriptor'), nativeGetOwnDescriptor);
  assert.deepEqual(nativeGetOwn(Object, 'getPrototypeOf'), nativeGetPrototypeDescriptor);
  assert.deepEqual(nativeGetOwn(Reflect, 'ownKeys'), nativeOwnKeysDescriptor);
  assert.deepEqual(nativeGetOwn(Object.prototype, 'hasOwnProperty'), nativeHasOwnDescriptor);
  assert.deepEqual(nativeGetOwn(Number, 'isSafeInteger'), nativeSafeIntegerDescriptor);
  assert.deepEqual(nativeGetOwn(Object, 'create'), nativeCreateDescriptor);
  assert.deepEqual(nativeGetOwn(Object, 'defineProperty'), nativeDefineDescriptor);
  assert.deepEqual(nativeGetOwn(Object, 'keys'), nativeKeysDescriptor);
}

// Token balance/cap descriptors must be validated before structuredClone,
// which otherwise invokes enumerable own getters and turns their return values
// into ordinary data properties. Missing values remain missing; no defaults
// are introduced by this preflight.
{
  const cases = [
    { unitIndex: 0, field: 'tokens', label: 'actor token balance' },
    { unitIndex: 0, field: 'tokensMax', label: 'actor token maximum' },
    { unitIndex: 1, field: 'tokens', label: 'opponent token balance' }
  ];
  for (const item of cases) {
    const fixture = baseRoster();
    const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
    let getterCalls = 0;
    Object.defineProperty(fixture.roster[item.unitIndex], item.field, {
      enumerable: true,
      configurable: true,
      get() {
        getterCalls += 1;
        return 100;
      }
    });
    assertCode(() => makeProvider({
      ...fixture,
      targetSpec: { targetId: fixture.enemyId },
      coverage
    }), 'STRATEGY_TOKEN_STATE_INVALID',
    item.label + ': accessor-backed token state must fail before roster cloning');
    assert.equal(getterCalls, 0, item.label + ': token getter must never execute');
  }
}

// structuredClone drops non-enumerable own data fields. Reject them
// rather than allowing a validated source balance/cap to disappear in the
// detached Engine roster.
{
  for (const field of ['tokens', 'tokensMax']) {
    const fixture = baseRoster();
    const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
    Object.defineProperty(fixture.roster[0], field, {
      value: field === 'tokens' ? 40 : 40,
      enumerable: false,
      configurable: true,
      writable: true
    });
    assertCode(() => makeProvider({
      ...fixture,
      targetSpec: { targetId: fixture.enemyId },
      coverage
    }), 'STRATEGY_TOKEN_STATE_INVALID',
    field + ': non-enumerable token state must fail before structuredClone');
  }
}

// Inherited token state is not a substitute for a same-record ledger. In
// particular, a getter on Object.prototype would otherwise survive cloning
// and could be read while reporting a missing own balance.
{
  const fixture = baseRoster();
  const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
  delete fixture.roster[0].tokens;
  let getterCalls = 0;
  const original = Object.getOwnPropertyDescriptor(Object.prototype, 'tokens');
  Object.defineProperty(Object.prototype, 'tokens', {
    configurable: true,
    get() {
      getterCalls += 1;
      return 100;
    }
  });
  try {
    assertCode(() => makeProvider({
      ...fixture,
      targetSpec: { targetId: fixture.enemyId },
      coverage
    }), 'STRATEGY_TOKEN_STATE_INVALID',
    'inherited token balance getter must fail before roster cloning');
    assert.equal(getterCalls, 0, 'inherited token getter must never execute');
  } finally {
    if (original) Object.defineProperty(Object.prototype, 'tokens', original);
    else delete Object.prototype.tokens;
  }
}

// A caller Proxy may poison same-realm intrinsics from its descriptor traps.
// Native roster identity and token-knownness preflight must keep using the
// module-captured descriptor/number/string operations and indexed traversal.
{
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const globalStringDescriptor = nativeGetOwn(globalThis, 'String');
  const objectDescriptorDescriptor = nativeGetOwn(Object, 'getOwnPropertyDescriptor');
  const objectPrototypeDescriptor = nativeGetOwn(Object, 'getPrototypeOf');
  const hasOwnDescriptor = nativeGetOwn(Object.prototype, 'hasOwnProperty');
  const safeIntegerDescriptor = nativeGetOwn(Number, 'isSafeInteger');
  const iteratorDescriptor = nativeGetOwn(Array.prototype, Symbol.iterator);
  const errorDescriptor = nativeGetOwn(globalThis, 'Error');
  const objectAssignDescriptor = nativeGetOwn(Object, 'assign');
  const reflectApplyDescriptor = nativeGetOwn(Reflect, 'apply');
  const errorMetadataDescriptors = {
    code: nativeGetOwn(NativeError.prototype, 'code'),
    field: nativeGetOwn(NativeError.prototype, 'field'),
    unitIndex: nativeGetOwn(NativeError.prototype, 'unitIndex'),
    reason: nativeGetOwn(NativeError.prototype, 'reason')
  };
  const errorMetadataFields = ['code', 'field', 'unitIndex', 'reason'];

  function exercise(poisonOn, inheritedBalance = false) {
    const fixture = baseRoster();
    const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
    const callbackCounts = { availability: 0, target: 0, envelope: 0 };
    let getterCalls = 0;
    let hostileCalls = 0;
    let poisoned = false;
    const errorMetadataSetterCalls = { code: 0, field: 0, unitIndex: 0, reason: 0 };
    const originalUnit = fixture.roster[0];

    if (inheritedBalance) {
      delete originalUnit.tokens;
      const inherited = Object.create(Object.getPrototypeOf(originalUnit));
      Object.defineProperty(inherited, 'tokens', {
        configurable: true,
        enumerable: true,
        get() {
          getterCalls += 1;
          return 100;
        }
      });
      Object.setPrototypeOf(originalUnit, inherited);
    } else {
      Object.defineProperty(originalUnit, 'tokens', {
        configurable: true,
        enumerable: true,
        get() {
          getterCalls += 1;
          return 100;
        }
      });
    }

    function hostile(name) {
      return function hostileIntrinsic() {
        hostileCalls += 1;
        throw new NativeError(name + ' must not execute after a roster Proxy trap');
      };
    }
    function poisonIntrinsics() {
      if (poisoned) return;
      poisoned = true;
      nativeDefine(Array.prototype, Symbol.iterator, {
        ...iteratorDescriptor,
        value: hostile('Array.prototype[Symbol.iterator]')
      });
      nativeDefine(Object, 'getOwnPropertyDescriptor', {
        ...objectDescriptorDescriptor,
        value: hostile('Object.getOwnPropertyDescriptor')
      });
      nativeDefine(Object, 'getPrototypeOf', {
        ...objectPrototypeDescriptor,
        value: hostile('Object.getPrototypeOf')
      });
      nativeDefine(Object.prototype, 'hasOwnProperty', {
        ...hasOwnDescriptor,
        value: hostile('Object.prototype.hasOwnProperty')
      });
      nativeDefine(Number, 'isSafeInteger', {
        ...safeIntegerDescriptor,
        value: hostile('Number.isSafeInteger')
      });
      nativeDefine(globalThis, 'String', {
        ...globalStringDescriptor,
        value: hostile('String')
      });
      nativeDefine(globalThis, 'Error', {
        ...errorDescriptor,
        value: hostile('Error')
      });
      nativeDefine(Object, 'assign', {
        ...objectAssignDescriptor,
        value: hostile('Object.assign')
      });
      nativeDefine(Reflect, 'apply', {
        ...reflectApplyDescriptor,
        value: hostile('Reflect.apply')
      });
      for (let fieldIndex = 0; fieldIndex < errorMetadataFields.length; fieldIndex += 1) {
        const field = errorMetadataFields[fieldIndex];
        nativeDefine(NativeError.prototype, field, {
          configurable: true,
          set() {
            errorMetadataSetterCalls[field] += 1;
            throw new NativeError('Error.prototype.' + field + ' setter must not run');
          }
        });
      }
    }

    const proxiedUnit = new Proxy(originalUnit, {
      getOwnPropertyDescriptor(target, field) {
        if (field === 'tokens' && poisonOn === 'unit') poisonIntrinsics();
        return nativeGetOwn(target, field);
      }
    });
    fixture.roster[0] = proxiedUnit;
    const rosterInput = poisonOn === 'length'
      ? new Proxy(fixture.roster, {
        getOwnPropertyDescriptor(target, field) {
          if (field === 'length') poisonIntrinsics();
          return nativeGetOwn(target, field);
        }
      })
      : fixture.roster;

    let failure = null;
    try {
      makeProvider({
        ...fixture,
        roster: rosterInput,
        targetSpec: { targetId: fixture.enemyId },
        coverage,
        callbackCounts
      });
    } catch (error) {
      failure = error;
    } finally {
      // Restore before calling Node assert helpers: assert.throws itself
      // iterates expectation metadata using the live Array iterator.
      nativeDefine(Array.prototype, Symbol.iterator, iteratorDescriptor);
      nativeDefine(Object, 'getOwnPropertyDescriptor', objectDescriptorDescriptor);
      nativeDefine(Object, 'getPrototypeOf', objectPrototypeDescriptor);
      nativeDefine(Object.prototype, 'hasOwnProperty', hasOwnDescriptor);
      nativeDefine(Number, 'isSafeInteger', safeIntegerDescriptor);
      nativeDefine(globalThis, 'String', globalStringDescriptor);
      nativeDefine(globalThis, 'Error', errorDescriptor);
      nativeDefine(Object, 'assign', objectAssignDescriptor);
      nativeDefine(Reflect, 'apply', reflectApplyDescriptor);
      for (let fieldIndex = 0; fieldIndex < errorMetadataFields.length; fieldIndex += 1) {
        const field = errorMetadataFields[fieldIndex];
        const descriptor = errorMetadataDescriptors[field];
        if (descriptor) nativeDefine(NativeError.prototype, field, descriptor);
        else Reflect.deleteProperty(NativeError.prototype, field);
      }
    }
    assert.equal(failure?.code, 'STRATEGY_TOKEN_STATE_INVALID',
      'poisoned roster/token descriptors must fail at the explicit token boundary; got '
        + (failure ? failure.name + ': ' + failure.message + ' [code=' + failure.code + ']' : 'no error')
        + '; hostileCalls=' + hostileCalls);
    assert.equal(hostileCalls, 0,
      'no replaced Array/Object/Number/String intrinsic may execute after the descriptor trap');
    assert.equal(getterCalls, 0,
      'own and inherited token accessors must not execute during pre-clone validation');
    assert.deepEqual(errorMetadataSetterCalls, { code: 0, field: 0, unitIndex: 0, reason: 0 },
      'typed preflight error metadata must be defined as own data without inherited Error.prototype setters');
    assert.equal(failure.unitIndex, 0);
    assert.equal(failure.field, 'tokens');
    assert.equal(failure.reason, inheritedBalance ? 'inherited' : 'accessor');
    assert.deepEqual(callbackCounts, { availability: 0, target: 0, envelope: 0 },
      'malformed token state must be rejected before all providers');
    assert.deepEqual(nativeGetOwn(Array.prototype, Symbol.iterator), iteratorDescriptor);
    assert.deepEqual(nativeGetOwn(Object, 'getOwnPropertyDescriptor'), objectDescriptorDescriptor);
    assert.deepEqual(nativeGetOwn(Object, 'getPrototypeOf'), objectPrototypeDescriptor);
    assert.deepEqual(nativeGetOwn(Object.prototype, 'hasOwnProperty'), hasOwnDescriptor);
    assert.deepEqual(nativeGetOwn(Number, 'isSafeInteger'), safeIntegerDescriptor);
    assert.deepEqual(nativeGetOwn(globalThis, 'String'), globalStringDescriptor);
    assert.deepEqual(nativeGetOwn(globalThis, 'Error'), errorDescriptor);
    assert.deepEqual(nativeGetOwn(Object, 'assign'), objectAssignDescriptor);
    assert.deepEqual(nativeGetOwn(Reflect, 'apply'), reflectApplyDescriptor);
  }

  // Exercise the token preflight's own unit-descriptor trap. A Proxy on the
  // roster length is inspected earlier by validateNativeRosterIdentitiesBeforeClone,
  // a separate identity boundary; keep that probe in its own contract rather
  // than attributing its error to this token-ledger validator.
  exercise('unit', false);
  exercise('unit', true);
}

// Revive-clock snapshotting is the next consumer after token/identity
// preflight. A Proxy descriptor trap can poison the page iterator and reflection
// helpers there; the detached roster and early Stun gate must remain usable.
{
  const fixture = baseRoster();
  fixture.roster[0].stunTurns = 1;
  const callbackCounts = { availability: 0, target: 0, envelope: 0 };
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const nativeDefine = Object.defineProperty;
  const globalDescriptors = {
    iterator: nativeGetOwn(Array.prototype, Symbol.iterator),
    map: nativeGetOwn(Array.prototype, 'map'),
    slice: nativeGetOwn(Array.prototype, 'slice'),
    objectKeys: nativeGetOwn(Object, 'keys'),
    getOwn: nativeGetOwn(Object, 'getOwnPropertyDescriptor'),
    define: nativeGetOwn(Object, 'defineProperty'),
    hasOwn: nativeGetOwn(Object.prototype, 'hasOwnProperty'),
    safeInteger: nativeGetOwn(Number, 'isSafeInteger'),
    string: nativeGetOwn(globalThis, 'String'),
    ownKeys: nativeGetOwn(Reflect, 'ownKeys'),
    getPrototype: nativeGetOwn(Object, 'getPrototypeOf'),
    structuredClone: nativeGetOwn(globalThis, 'structuredClone')
  };
  let hostileCalls = 0;
  let poisoned = false;
  function hostile(name) {
    return function hostileIntrinsic() {
      hostileCalls += 1;
      throw new Error(name + ' must not execute after the Revive descriptor trap');
    };
  }
  function poisonSnapshotIntrinsics() {
    if (poisoned) return;
    poisoned = true;
    nativeDefine(Array.prototype, Symbol.iterator, {
      ...globalDescriptors.iterator,
      value: hostile('Array.prototype[Symbol.iterator]')
    });
    nativeDefine(Array.prototype, 'map', {
      ...globalDescriptors.map,
      value: hostile('Array.prototype.map')
    });
    nativeDefine(Array.prototype, 'slice', {
      ...globalDescriptors.slice,
      value: hostile('Array.prototype.slice')
    });
    nativeDefine(Object, 'keys', {
      ...globalDescriptors.objectKeys,
      value: hostile('Object.keys')
    });
    nativeDefine(Object, 'getOwnPropertyDescriptor', {
      ...globalDescriptors.getOwn,
      value: hostile('Object.getOwnPropertyDescriptor')
    });
    nativeDefine(Object, 'defineProperty', {
      ...globalDescriptors.define,
      value: hostile('Object.defineProperty')
    });
    nativeDefine(Reflect, 'ownKeys', {
      ...globalDescriptors.ownKeys,
      value: hostile('Reflect.ownKeys')
    });
    nativeDefine(Object, 'getPrototypeOf', {
      ...globalDescriptors.getPrototype,
      value: hostile('Object.getPrototypeOf')
    });
    nativeDefine(Object.prototype, 'hasOwnProperty', {
      ...globalDescriptors.hasOwn,
      value: hostile('Object.prototype.hasOwnProperty')
    });
    nativeDefine(Number, 'isSafeInteger', {
      ...globalDescriptors.safeInteger,
      value: hostile('Number.isSafeInteger')
    });
    nativeDefine(globalThis, 'String', {
      ...globalDescriptors.string,
      value: hostile('String')
    });
    nativeDefine(globalThis, 'structuredClone', {
      ...globalDescriptors.structuredClone,
      value: hostile('structuredClone')
    });
  }
  const proxiedActor = new Proxy(fixture.roster[0], {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'reviveShieldTurns') poisonSnapshotIntrinsics();
      return nativeGetOwn(target, field);
    }
  });
  fixture.roster[0] = proxiedActor;
  let failure = null;
  try {
    makeProvider({
      ...fixture,
      targetSpec: { targetId: fixture.enemyId },
      coverage: coverageFor(fixture.roster, [fixture.enemyId]),
      callbackCounts
    });
  } catch (error) {
    failure = error;
  } finally {
    nativeDefine(Array.prototype, Symbol.iterator, globalDescriptors.iterator);
    nativeDefine(Array.prototype, 'map', globalDescriptors.map);
    nativeDefine(Array.prototype, 'slice', globalDescriptors.slice);
    nativeDefine(Object, 'keys', globalDescriptors.objectKeys);
    nativeDefine(Object, 'getOwnPropertyDescriptor', globalDescriptors.getOwn);
    nativeDefine(Object, 'defineProperty', globalDescriptors.define);
    nativeDefine(Reflect, 'ownKeys', globalDescriptors.ownKeys);
    nativeDefine(Object, 'getPrototypeOf', globalDescriptors.getPrototype);
    nativeDefine(Object.prototype, 'hasOwnProperty', globalDescriptors.hasOwn);
    nativeDefine(Number, 'isSafeInteger', globalDescriptors.safeInteger);
    nativeDefine(globalThis, 'String', globalDescriptors.string);
    nativeDefine(globalThis, 'structuredClone', globalDescriptors.structuredClone);
  }
  assert.equal(failure?.code, 'STRATEGY_ACTOR_STUNNED_OWNER_START_REQUIRED',
    'detached Revive snapshot must reach the pre-provider Stun gate; got '
      + (failure ? failure.name + ': ' + failure.message + ' [code=' + failure.code + ']' : 'no error'));
  assert.equal(hostileCalls, 0,
    'captured snapshot, reflection and clone operations must not call poisoned page intrinsics');
  assert.deepEqual(callbackCounts, { availability: 0, target: 0, envelope: 0 },
    'owner-start Stun rejection must still happen before providers after snapshotting');
  assert.deepEqual(nativeGetOwn(Array.prototype, Symbol.iterator), globalDescriptors.iterator);
  assert.deepEqual(nativeGetOwn(Array.prototype, 'map'), globalDescriptors.map);
  assert.deepEqual(nativeGetOwn(Array.prototype, 'slice'), globalDescriptors.slice);
  assert.deepEqual(nativeGetOwn(Object, 'keys'), globalDescriptors.objectKeys);
  assert.deepEqual(nativeGetOwn(Object, 'getOwnPropertyDescriptor'), globalDescriptors.getOwn);
  assert.deepEqual(nativeGetOwn(Object, 'defineProperty'), globalDescriptors.define);
  assert.deepEqual(nativeGetOwn(Reflect, 'ownKeys'), globalDescriptors.ownKeys);
  assert.deepEqual(nativeGetOwn(Object, 'getPrototypeOf'), globalDescriptors.getPrototype);
  assert.deepEqual(nativeGetOwn(Object.prototype, 'hasOwnProperty'), globalDescriptors.hasOwn);
  assert.deepEqual(nativeGetOwn(Number, 'isSafeInteger'), globalDescriptors.safeInteger);
  assert.deepEqual(nativeGetOwn(globalThis, 'String'), globalDescriptors.string);
}

// The detached Revive snapshot must be data-only. Copying an enumerable
// accessor descriptor verbatim would let structuredClone invoke the source
// getter after snapshot validation had apparently completed.
{
  const fixture = baseRoster();
  const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
  const callbackCounts = { availability: 0, target: 0, envelope: 0 };
  let getterCalls = 0;
  Object.defineProperty(fixture.roster[0], 'hp', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 100;
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage,
    callbackCounts
  }), 'STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
  'enumerable roster accessors must be rejected before structuredClone');
  assert.equal(getterCalls, 0,
    'snapshotting and structuredClone must never execute an enumerable roster getter');
  assert.deepEqual(callbackCounts, { availability: 0, target: 0, envelope: 0 },
    'accessor-backed roster fields must fail before provider callbacks');
}

// Revive-snapshot failure metadata must remain typed when a caller-owned
// row Proxy installs inherited Error setters, then rejects a later descriptor.
{
  const NativeError = Error;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const nativeDefine = Object.defineProperty;
  const metadataFields = ['code', 'field', 'unitIndex', 'reason'];
  const originalMetadataDescriptors = metadataFields.map(field =>
    nativeGetOwn(NativeError.prototype, field));
  let setterCalls = 0;

  const fixture = baseRoster();
  const originalUnit = fixture.roster[0];
  const callbackCounts = { availability: 0, target: 0, envelope: 0 };
  let sourceGetterCalls = 0;
  let metadataSettersInstalled = false;
  nativeDefine(originalUnit, 'reviveShieldTurns', {
    configurable: true,
    enumerable: true,
    get() {
      sourceGetterCalls += 1;
      return 1;
    }
  });

  function installErrorMetadataSetters() {
    for (let fieldIndex = 0; fieldIndex < metadataFields.length; fieldIndex += 1) {
      const field = metadataFields[fieldIndex];
      nativeDefine(NativeError.prototype, field, {
        configurable: true,
        set() {
          setterCalls += 1;
          throw new NativeError('Error.prototype.' + field + ' setter must not run');
        }
      });
    }
  }

  const proxiedUnit = new Proxy(originalUnit, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'reviveShieldTurns' && !metadataSettersInstalled) {
        metadataSettersInstalled = true;
        installErrorMetadataSetters();
        return nativeGetOwn(target, field);
      }
      if (metadataSettersInstalled && field !== 'reviveShieldTurns') {
        throw new NativeError('synthetic Revive snapshot descriptor failure');
      }
      return nativeGetOwn(target, field);
    }
  });
  fixture.roster[0] = proxiedUnit;

  let failure = null;
  try {
    makeProvider({
      ...fixture,
      targetSpec: { targetId: fixture.enemyId },
      coverage: coverageFor(fixture.roster, [fixture.enemyId]),
      callbackCounts
    });
  } catch (error) {
    failure = error;
  } finally {
    for (let fieldIndex = 0; fieldIndex < metadataFields.length; fieldIndex += 1) {
      const field = metadataFields[fieldIndex];
      const descriptor = originalMetadataDescriptors[fieldIndex];
      if (descriptor) nativeDefine(NativeError.prototype, field, descriptor);
      else delete NativeError.prototype[field];
    }
  }

  assert.ok(failure instanceof NativeError,
    'Revive snapshot rejection must preserve the native Error instance');
  assert.equal(failure.code, 'STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
    'Revive snapshot failure must preserve its stable error code');
  assert.equal(nativeGetOwn(failure, 'code')?.value,
    'STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
    'Revive failure code must be an own data property');
  assert.equal(nativeGetOwn(failure, 'unitIndex')?.value, 0,
    'Revive failure unitIndex must be copied as an own data property');
  assert.equal(typeof nativeGetOwn(failure, 'field')?.value, 'string',
    'Revive failure field must be copied as an own data property');
  assert.equal(setterCalls, 0,
    'Revive rejection must not invoke inherited Error metadata setters');
  assert.equal(sourceGetterCalls, 0,
    'Revive rejection must not execute the source accessor');
  assert.deepEqual(callbackCounts, { availability: 0, target: 0, envelope: 0 },
    'Revive snapshot failure must happen before all provider callbacks');
  for (let fieldIndex = 0; fieldIndex < metadataFields.length; fieldIndex += 1) {
    const field = metadataFields[fieldIndex];
    const descriptor = originalMetadataDescriptors[fieldIndex];
    if (descriptor) nativeDefine(NativeError.prototype, field, descriptor);
    else delete NativeError.prototype[field];
  }
}

// Legacy offline Native fixtures retain safe-integer identity compatibility,
// but the resulting actor and target keys are canonical strings.
{
  const fixture = baseRoster({ numericIds: true });
  const actions = makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].actorId, String(fixture.actorId));
  assert.equal(actions[0].targetId, String(fixture.enemyId));
}

// Aegis action-envelope recipient IDs are a separate caller-controlled identity
// channel. Reject objects and malformed Proxy key inventories without coercion
// or per-element descriptor traversal.
{
  const fixture = baseRoster({ aegis: true });
  let coercions = 0;
  const hostileRecipient = {
    [Symbol.toPrimitive]() { coercions += 1; return fixture.allyId; }
  };
  assertCode(() => makeProvider({
    ...fixture,
    skillName: 'Aegis Intervention',
    targetSpec: {
      targetId: fixture.enemyId,
      metadata: { aegisRecipientIds: [fixture.allyId] }
    },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeOverrides: {
      riderOutcomes: { aegisProtection: { recipientIds: [hostileRecipient] } }
    }
  }), 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID',
  'coercible Aegis action-envelope recipients must be rejected');
  assert.equal(coercions, 0, 'Aegis action-envelope identity rejection must not invoke coercion');

  let outcomeOwnKeysCalls = 0;
  let outcomeDescriptorReads = 0;
  const outcomes = new Proxy({
    aegisProtection: { recipientIds: [fixture.allyId] }
  }, {
    ownKeys(target) {
      outcomeOwnKeysCalls += 1;
      return Reflect.ownKeys(target).concat(
        Array.from({ length: 64 }, (_, index) => 'phantom-' + index));
    },
    getOwnPropertyDescriptor(target, key) {
      outcomeDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    skillName: 'Aegis Intervention',
    targetSpec: {
      targetId: fixture.enemyId,
      metadata: { aegisRecipientIds: [fixture.allyId] }
    },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeOverrides: { riderOutcomes: outcomes }
  }), 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID',
  'Aegis outcome records with oversized Proxy key inventories must reject');
  assert.equal(outcomeOwnKeysCalls, 1, 'Aegis outcomes own-key inventory must be captured once');
  assert.equal(outcomeDescriptorReads, 0, 'oversized Aegis outcome records must fail before descriptors');

  let recipientOwnKeysCalls = 0;
  let recipientLengthReads = 0;
  let recipientElementReads = 0;
  let recipientGetCalls = 0;
  const recipientIds = new Proxy([fixture.allyId], {
    ownKeys(target) {
      recipientOwnKeysCalls += 1;
      return Reflect.ownKeys(target).concat(
        Array.from({ length: 64 }, (_, index) => 'phantom-' + index));
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') recipientLengthReads += 1;
      else if (key === '0') recipientElementReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get() {
      recipientGetCalls += 1;
      throw new Error('Aegis recipient IDs must never use ordinary property reads');
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    skillName: 'Aegis Intervention',
    targetSpec: {
      targetId: fixture.enemyId,
      metadata: { aegisRecipientIds: [fixture.allyId] }
    },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeOverrides: {
      riderOutcomes: { aegisProtection: { recipientIds } }
    }
  }), 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID',
  'Aegis recipient arrays with oversized Proxy key inventories must reject');
  assert.equal(recipientLengthReads, 1, 'Aegis recipient array length must be inspected once');
  assert.equal(recipientOwnKeysCalls, 1, 'Aegis recipient array own keys must be captured once');
  assert.equal(recipientElementReads, 0, 'oversized Aegis recipient arrays must fail before element descriptors');
  assert.equal(recipientGetCalls, 0, 'Aegis recipient arrays must not use ordinary property reads');
}

// The complete target-provider result is snapshotted before target-spec
// validation. A nested metadata accessor is rejected at that first boundary.
{
  const fixture = baseRoster();
  const before = structuredClone(fixture.roster);
  let nestedGetterCalls = 0;
  const nested = {};
  Object.defineProperty(nested, 'value', {
    enumerable: true,
    configurable: true,
    get() {
      nestedGetterCalls += 1;
      return 'must not be read';
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: {
      targetId: fixture.enemyId,
      metadata: { extension: nested }
    },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_METADATA_INVALID',
  'nested non-Aegis metadata accessors must fail during the detached graph snapshot');
  assert.equal(nestedGetterCalls, 0, 'nested metadata getters must never execute');
  assert.deepEqual(fixture.roster, before, 'invalid metadata must fail before roster mutation');
}

// Aegis metadata may contain a Proxy-backed recipient array. Capture its
// bounded descriptors once, then reject the unsupported Proxy graph without
// asking it for a second, potentially different view. No action/roster
// mutation may occur when the metadata snapshot cannot be trusted.
{
  const fixture = baseRoster({ aegis: true });
  const before = structuredClone(fixture.roster);
  let ownKeysCalls = 0;
  let lengthDescriptorReads = 0;
  let recipientDescriptorReads = 0;
  let getCalls = 0;
  const recipients = new Proxy([fixture.allyId], {
    ownKeys(target) {
      ownKeysCalls += 1;
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') lengthDescriptorReads += 1;
      else if (key === '0') {
        recipientDescriptorReads += 1;
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        return {
          ...descriptor,
          value: recipientDescriptorReads === 1 ? fixture.allyId : fixture.enemyId
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get() {
      getCalls += 1;
      throw new Error('Aegis metadata [[Get]] must not execute');
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    skillName: 'Aegis Intervention',
    targetSpec: {
      targetId: fixture.enemyId,
      metadata: { aegisRecipientIds: recipients }
    },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_METADATA_INVALID',
  'the provider metadata boundary must reject a Proxy-backed Aegis metadata graph before candidate creation');
  assert.equal(ownKeysCalls, 1, 'the recipient own-key inventory must be captured once');
  assert.equal(lengthDescriptorReads, 1, 'the recipient length descriptor must be captured once');
  assert.equal(recipientDescriptorReads, 1, 'the recipient identity descriptor must be captured once');
  assert.equal(getCalls, 0, 'metadata snapshotting must never use ordinary property reads');
  assert.deepEqual(fixture.roster, before, 'untrusted Aegis metadata must fail before roster mutation');
}

// Native action admission shares the simulator's safe-integer token ledger
// contract. Keep a positive-cost control, and reject fractional/unsafe costs,
// gains and caps plus fractional current actor balances.
{
  const fixture = baseRoster();
  const skillName = 'Power Slash';
  const cost = skillBook().skills[skillName].cost;
  const valid = makeProvider({
    ...fixture,
    skillName,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  });
  assert.equal(valid.length, 1, 'a canonical safe-integer token ledger remains admissible');
  assert.equal(valid[0].tokenTransition.cost, cost);
  assert.equal(valid[0].tokenTransition.gain, 0);
  assert.equal(valid[0].tokenTransition.max, 100);

  function assertUnsafeTokenField(field, value, actorMax = null) {
    const candidateFixture = baseRoster();
    const max = actorMax === null ? candidateFixture.roster[0].tokensMax : actorMax;
    candidateFixture.roster[0].tokensMax = max;
    const tokenTransition = {
      cost, gain: 0, max, costPhase: 'before_action',
      gainPhase: 'after_action', gainOnlyIfActorAlive: true
    };
    tokenTransition[field] = value;
    assert.throws(() => makeProvider({
      ...candidateFixture,
      skillName,
      targetSpec: { targetId: candidateFixture.enemyId },
      coverage: coverageFor(candidateFixture.roster, [candidateFixture.enemyId]),
      envelopeOverrides: { tokenTransition }
    }), error => error instanceof TypeError
      && error.message === `Power Slash tokenTransition.${field} must be a nonnegative safe integer`,
    `${field}=${String(value)} must be rejected before Native candidate admission`);
  }

  assertUnsafeTokenField('cost', 0.5);
  assertUnsafeTokenField('cost', Number.MAX_SAFE_INTEGER + 1);
  assertUnsafeTokenField('gain', 0.5);
  assertUnsafeTokenField('gain', Number.MAX_SAFE_INTEGER + 1);
  // Keep the actor's own cap valid so these assertions isolate the
  // candidate envelope's tokenTransition.max safe-integer validator.
  assertUnsafeTokenField('max', 100.5);
  assertUnsafeTokenField('max', Number.MAX_SAFE_INTEGER + 1);

  // A caller tokenTransition descriptor trap runs before shared phase
  // validation and may poison page-realm String methods. The catalog's
  // compatibility error mapper must use its captured String operations.
  {
    const fixture = baseRoster();
    const skillName = 'Power Slash';
    const originalStartsWith = Object.getOwnPropertyDescriptor(String.prototype, 'startsWith');
    const originalEndsWith = Object.getOwnPropertyDescriptor(String.prototype, 'endsWith');
    const originalSlice = Object.getOwnPropertyDescriptor(String.prototype, 'slice');
    const originalTypeErrorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
    const originalTypeError = TypeError;
    const poisonedCalls = { startsWith: 0, endsWith: 0, slice: 0, typeError: 0 };
    let poisonInstalled = false;
    const tokenTransition = new Proxy({
      cost: skillBook().skills[skillName].cost,
      gain: 0,
      max: fixture.roster[0].tokensMax,
      costPhase: 'invalid_phase',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }, {
      getOwnPropertyDescriptor(target, key) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        if (key === 'costPhase' && !poisonInstalled) {
          poisonInstalled = true;
          globalThis.TypeError = function poisonedPageTypeError() {
            poisonedCalls.typeError += 1;
            throw new Error('catalog must not resolve the caller-mutated global TypeError constructor');
          };
          Object.defineProperty(String.prototype, 'startsWith', {
            value() {
              poisonedCalls.startsWith += 1;
              throw new Error('catalog must not dispatch through poisoned String.startsWith');
            },
            writable: originalStartsWith.writable,
            enumerable: originalStartsWith.enumerable,
            configurable: originalStartsWith.configurable
          });
          Object.defineProperty(String.prototype, 'endsWith', {
            value() {
              poisonedCalls.endsWith += 1;
              throw new Error('catalog must not dispatch through poisoned String.endsWith');
            },
            writable: originalEndsWith.writable,
            enumerable: originalEndsWith.enumerable,
            configurable: originalEndsWith.configurable
          });
          Object.defineProperty(String.prototype, 'slice', {
            value() {
              poisonedCalls.slice += 1;
              throw new Error('catalog must not dispatch through poisoned String.slice');
            },
            writable: originalSlice.writable,
            enumerable: originalSlice.enumerable,
            configurable: originalSlice.configurable
          });
        }
        return descriptor;
      }
    });

    let phaseFailure = null;
    try {
      makeProvider({
        ...fixture,
        skillName,
        targetSpec: { targetId: fixture.enemyId },
        coverage: coverageFor(fixture.roster, [fixture.enemyId]),
        envelopeOverrides: { tokenTransition }
      });
    } catch (error) {
      phaseFailure = error;
    } finally {
      Object.defineProperty(String.prototype, 'startsWith', originalStartsWith);
      Object.defineProperty(String.prototype, 'endsWith', originalEndsWith);
      Object.defineProperty(String.prototype, 'slice', originalSlice);
      Object.defineProperty(globalThis, 'TypeError', originalTypeErrorDescriptor);
    }
    assert.ok(phaseFailure instanceof originalTypeError,
      'catalog must construct the qualified failure with the module-captured TypeError intrinsic');
    assert.equal(phaseFailure.message,
      skillName + ' tokenTransition phases/cap/survival policy are invalid',
      'phase validation retains the skill-qualified TypeError after caller String/TypeError poisoning');
    assert.equal(poisonInstalled, true,
      'the shared token contract descriptor trap installed all three String-method poisons');
    assert.deepEqual(poisonedCalls, { startsWith: 0, endsWith: 0, slice: 0, typeError: 0 },
      'the catalog compatibility catch uses captured String and TypeError intrinsics after caller callbacks');
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'TypeError'), originalTypeErrorDescriptor,
      'the hostile page TypeError constructor is restored after the regression');
    assert.deepEqual(Object.getOwnPropertyDescriptor(String.prototype, 'startsWith'), originalStartsWith);
    assert.deepEqual(Object.getOwnPropertyDescriptor(String.prototype, 'endsWith'), originalEndsWith);
    assert.deepEqual(Object.getOwnPropertyDescriptor(String.prototype, 'slice'), originalSlice);
  }

  const fractionalActor = baseRoster();
  fractionalActor.roster[0].tokens = 0.5;
  // Slash costs zero tokens, ensuring malformed state is rejected by the
  // pre-callback affordability gate rather than only by envelope validation.
  const fractionalBalanceSkill = 'Slash';
  const fractionalCallbackCounts = { availability: 0, target: 0, envelope: 0 };
  assert.throws(() => makeProvider({
    ...fractionalActor,
    skillName: fractionalBalanceSkill,
    targetSpec: { targetId: fractionalActor.enemyId },
    coverage: coverageFor(fractionalActor.roster, [fractionalActor.enemyId]),
    callbackCounts: fractionalCallbackCounts
  }), error => error?.code === 'STRATEGY_TOKEN_STATE_INVALID',
  'a fractional own-data actor balance must fail the pre-callback Native gate');
  assert.deepEqual(fractionalCallbackCounts, { availability: 0, target: 0, envelope: 0 },
    'fractional token state must be rejected before any provider callback');

  const unsafeActor = baseRoster();
  unsafeActor.roster[0].tokens = Number.MAX_SAFE_INTEGER + 1;
  const unsafeCallbackCounts = { availability: 0, target: 0, envelope: 0 };
  assert.throws(() => makeProvider({
    ...unsafeActor,
    skillName: fractionalBalanceSkill,
    targetSpec: { targetId: unsafeActor.enemyId },
    coverage: coverageFor(unsafeActor.roster, [unsafeActor.enemyId]),
    callbackCounts: unsafeCallbackCounts
  }), error => error?.code === 'STRATEGY_TOKEN_STATE_INVALID',
  'an unsafe-integer actor balance must fail the pre-callback Native gate');
  assert.deepEqual(unsafeCallbackCounts, { availability: 0, target: 0, envelope: 0 },
    'unsafe-integer token state must be rejected before any provider callback');
}

// The canonical fixed-cost check runs after roster Proxy inspection.
// A page-replaced Number.isSafeInteger must not decide whether a skill has a
// source-backed fixed cost or whether an actor can afford it.
{
  const fixture = baseRoster();
  fixture.roster[0].tokens = 0;
  const callbackCounts = { availability: 0, target: 0, envelope: 0 };
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const nativeDefine = Object.defineProperty;
  const safeIntegerDescriptor = nativeGetOwn(Number, 'isSafeInteger');
  const nativeSafeInteger = safeIntegerDescriptor.value;
  let hostileCalls = 0;
  const proxiedActor = new Proxy(fixture.roster[0], {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'tokens') {
        nativeDefine(Number, 'isSafeInteger', {
          ...safeIntegerDescriptor,
          value(value) {
            hostileCalls += 1;
            return nativeSafeInteger(value);
          }
        });
      }
      return nativeGetOwn(target, field);
    }
  });
  fixture.roster[0] = proxiedActor;
  let actions;
  let failure = null;
  try {
    actions = makeProvider({
      ...fixture,
      skillName: 'Revive',
      targetSpec: { targetId: fixture.enemyId },
      coverage: coverageFor(fixture.roster, [fixture.enemyId]),
      callbackCounts
    });
  } catch (error) {
    failure = error;
  } finally {
    nativeDefine(Number, 'isSafeInteger', safeIntegerDescriptor);
  }
  assert.equal(failure, null,
    'captured token cost and balance validators must survive Number.isSafeInteger replacement');
  assert.equal(hostileCalls, 0,
    'canonical fixed-cost and actor-balance preflight must not call the replaced Number helper');
  assert.equal(actions.length, 0,
    'zero-token actor must be excluded by the canonical Revive fixed cost before providers');
  assert.deepEqual(callbackCounts, { availability: 0, target: 0, envelope: 0 },
    'unaffordable action must not invoke availability, target or envelope providers');
  assert.deepEqual(nativeGetOwn(Number, 'isSafeInteger'), safeIntegerDescriptor,
    'original Number.isSafeInteger descriptor must be restored exactly');
}

// The top-level tokenTransition slot must be captured as an own data
// descriptor before any normal property read can invoke a provider getter.
{
  const fixture = baseRoster();
  const before = structuredClone(fixture.roster);
  let getterCalls = 0;
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeTransform(envelope) {
      const ledger = envelope.tokenTransition;
      Object.defineProperty(envelope, 'tokenTransition', {
        configurable: true,
        enumerable: true,
        get() {
          getterCalls += 1;
          return ledger;
        }
      });
      return envelope;
    }
  }), 'STRATEGY_TOKEN_TRANSITION_INVALID',
  'an accessor-backed top-level tokenTransition must be rejected before candidate creation');
  assert.equal(getterCalls, 0, 'top-level tokenTransition getters must never execute');
  assert.deepEqual(fixture.roster, before,
    'an invalid top-level tokenTransition descriptor must not mutate the source roster');
}

// An inherited tokenTransition accessor is not a substitute for the
// required own-data slot. Candidate admission must reject the missing own
// descriptor without traversing the prototype getter.
{
  const fixture = baseRoster();
  const before = structuredClone(fixture.roster);
  let getterCalls = 0;
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeTransform(envelope) {
      const ledger = envelope.tokenTransition;
      delete envelope.tokenTransition;
      const inherited = Object.create(Object.getPrototypeOf(envelope));
      Object.defineProperty(inherited, 'tokenTransition', {
        configurable: true,
        enumerable: true,
        get() {
          getterCalls += 1;
          return ledger;
        }
      });
      Object.setPrototypeOf(envelope, inherited);
      return envelope;
    }
  }), 'STRATEGY_TOKEN_TRANSITION_INVALID',
  'an inherited tokenTransition getter must not satisfy the own-data contract');
  assert.equal(getterCalls, 0, 'inherited tokenTransition getters must never execute');
  assert.deepEqual(fixture.roster, before,
    'an inherited accessor must not mutate the source roster or admit a candidate');
}

// Nested ledger fields are copied from descriptors, not ordinary property
// reads. A nested accessor is rejected without invoking its getter.
{
  const fixture = baseRoster();
  const before = structuredClone(fixture.roster);
  let getterCalls = 0;
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeTransform(envelope) {
      Object.defineProperty(envelope.tokenTransition, 'cost', {
        configurable: true,
        enumerable: true,
        get() {
          getterCalls += 1;
          return 0;
        }
      });
      return envelope;
    }
  }), 'STRATEGY_TOKEN_TRANSITION_INVALID',
  'a nested token ledger accessor must be rejected before candidate creation');
  assert.equal(getterCalls, 0, 'nested token ledger getters must never execute');
  assert.deepEqual(fixture.roster, before,
    'an invalid nested token ledger descriptor must not mutate the source roster');
}

// A Proxy [[Get]] trap on the top-level envelope must also stay out of
// tokenTransition validation and downstream action construction. The
// descriptor-captured slot is the only value used after preflight.
{
  const fixture = baseRoster();
  let getTrapCalls = 0;
  const actions = makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeTransform(envelope) {
      return new Proxy(envelope, {
        get(target, key, receiver) {
          if (key === 'tokenTransition') {
            getTrapCalls += 1;
            throw new Error('envelope tokenTransition [[Get]] must not execute');
          }
          return Reflect.get(target, key, receiver);
        }
      });
    }
  });
  assert.equal(getTrapCalls, 0,
    'top-level tokenTransition validation and action construction must not invoke Proxy [[Get]]');
  assert.equal(actions.length, 1);
  assert.equal(actions[0].tokenTransition.cost, 0);
  assert.equal(actions[0].tokenTransition.max, 100);
}

// A Proxy reflection trap can run as part of descriptor inspection, but a
// thrown trap must normalize to a fixed invalid-token-ledger result before
// any candidate or roster mutation. Ordinary [[Get]] is still never used.
{
  const fixture = baseRoster();
  const before = structuredClone(fixture.roster);
  let ownKeysCalls = 0;
  let getTrapCalls = 0;
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeTransform(envelope) {
      envelope.tokenTransition = new Proxy(envelope.tokenTransition, {
        ownKeys() {
          ownKeysCalls += 1;
          throw new Error('tokenTransition ownKeys trap rejected');
        },
        get(target, key, receiver) {
          getTrapCalls += 1;
          return Reflect.get(target, key, receiver);
        }
      });
      return envelope;
    }
  }), 'STRATEGY_TOKEN_TRANSITION_INVALID',
  'a failing token ledger reflection trap must fail closed');
  assert.equal(ownKeysCalls, 1,
    'the failing own-key inventory is inspected only once');
  assert.equal(getTrapCalls, 0,
    'the invalid Proxy ledger must not fall back to ordinary property reads');
  assert.deepEqual(fixture.roster, before,
    'a failing ledger reflection trap must not mutate the source roster');
}

// A Proxy [[Get]] trap on the nested ledger is never needed. The native
// descriptor reader snapshots the data values once, then downstream action
// construction consumes only that detached plain-data snapshot.
{
  const fixture = baseRoster();
  let getTrapCalls = 0;
  const actions = makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeTransform(envelope) {
      const ledger = envelope.tokenTransition;
      envelope.tokenTransition = new Proxy(ledger, {
        get(target, key, receiver) {
          if (key === 'cost' || key === 'gain' || key === 'max'
              || key === 'costPhase' || key === 'gainPhase'
              || key === 'gainOnlyIfActorAlive') {
            getTrapCalls += 1;
            throw new Error('tokenTransition [[Get]] must not execute');
          }
          return Reflect.get(target, key, receiver);
        }
      });
      return envelope;
    }
  });
  assert.equal(getTrapCalls, 0,
    'nested token ledger snapshot and action construction must not invoke Proxy [[Get]]');
  assert.equal(actions.length, 1,
    'a stable own-data Proxy view may be normalized into a validated plain-data ledger');
  assert.equal(actions[0].tokenTransition.cost, 0,
    'downstream action construction must use the descriptor snapshot, not the original Proxy');
  assert.equal(actions[0].tokenTransition.max, 100);
}


// A Native catalog loaded in an isolated page-like realm without structuredClone
// must remain importable, but provider construction must fail closed when its
// catalogue snapshot needs the captured clone. This realm does not share the
// test host's globals or module cache.
{
  const repositoryRoot = path.resolve(__dirname, '..');
  const nativeSourcePath = path.join(repositoryRoot, 'src/actions/native_action_catalog.js');
  const pageRealm = vm.createContext({
    module: { exports: {} },
    __require(moduleId) {
      return require(path.resolve(repositoryRoot, moduleId));
    }
  });
  vm.runInContext('delete globalThis.structuredClone', pageRealm);
  assert.equal(vm.runInContext('typeof globalThis.structuredClone', pageRealm), 'undefined',
    'the isolated page-like realm must not expose structuredClone');

  assert.doesNotThrow(() => {
    vm.runInContext(fs.readFileSync(nativeSourcePath, 'utf8'), pageRealm, {
      filename: 'src/actions/native_action_catalog.js'
    });
  }, 'Native catalogue import must not require structuredClone at module initialization');

  const missingCloneCatalog = pageRealm.module.exports;
  assert.equal(typeof missingCloneCatalog.createNativeLegalActionProvider, 'function',
    'the Native provider factory remains available after import without structuredClone');

  const callbackCounts = { availability: 0, target: 0, envelope: 0 };
  assertCode(() => missingCloneCatalog.createNativeLegalActionProvider({
    // The resolver validator is host-module code: supply its table from the
    // host realm rather than allowing the VM realm's default Object prototype.
    actionResolvers: Object.create(null),
    catalog: skillBook(),
    availabilityProvider() {
      callbackCounts.availability += 1;
      return validAvailabilityResult();
    },
    targetProvider() {
      callbackCounts.target += 1;
      return { complete: true, evidence: 'synthetic missing-clone fixture', targets: [] };
    },
    actionEnvelopeProvider() {
      callbackCounts.envelope += 1;
      return {};
    }
  }), 'STRATEGY_NATIVE_ROSTER_CLONE_UNAVAILABLE',
  'Native provider setup must fail closed when its captured clone is unavailable');
  assert.deepEqual(callbackCounts, { availability: 0, target: 0, envelope: 0 },
    'missing captured structuredClone must fail before any Native provider callback');
}

// Candidate admission and Engine execution must agree that an own
// undefined maximum is malformed. A provider cannot hide it by supplying a
// separate numeric cap in its envelope. The nullable sentinel and true
// absence remain distinct supported cases in their own contracts.
{
  const fixture = baseRoster();
  Object.defineProperty(fixture.roster[0], 'tokensMax', {
    value: undefined,
    writable: true,
    enumerable: true,
    configurable: true
  });
  const before = structuredClone(fixture.roster);
  const skillName = 'Power Slash';
  const tokenTransition = {
    cost: skillBook().skills[skillName].cost,
    gain: 4,
    max: 100,
    costPhase: 'after_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  };
  const callbackCounts = { availability: 0, target: 0, envelope: 0 };
  assertCode(() => makeProvider({
    ...fixture,
    skillName,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeOverrides: { tokenTransition },
    callbackCounts
  }), 'STRATEGY_TOKEN_STATE_INVALID',
  'the Native catalog must reject an own undefined maximum even when the envelope supplies a cap');
  assert.deepEqual(callbackCounts, { availability: 0, target: 0, envelope: 0 },
    'an undefined maximum on the controlled actor must fail before any provider callback');
  assert.deepEqual(fixture.roster, before,
    'rejecting an undefined actor maximum must not mutate the candidate source roster');
}

// An unused non-actor token maximum must not suppress the controlled
// actor's valid decision. Roster-wide descriptor shape remains checked for
// safe cloning, but token values are decision-scoped to the current actor.
{
  const fixture = baseRoster();
  const nonActor = fixture.roster.find(unit => unit.id !== fixture.actorId);
  assert.ok(nonActor, 'fixture must contain a non-actor roster member');
  Object.defineProperty(nonActor, 'tokensMax', {
    value: undefined,
    writable: true,
    enumerable: true,
    configurable: true
  });
  const before = structuredClone(fixture.roster);
  const callbackCounts = { inventory: 0, availability: 0, target: 0, envelope: 0 };
  const actions = makeProvider({
    ...fixture,
    skillName: 'Power Slash',
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    callbackCounts,
    runtimeInventoryCallbackCounts: callbackCounts
  });
  assert.equal(actions.length, 1,
    'an unused opponent maximum must not block the controlled actor candidate');
  assert.deepEqual(callbackCounts, { inventory: 1, availability: 1, target: 1, envelope: 1 },
    'valid controlled-actor state still reaches runtime inventory and all candidate providers');
  assert.deepEqual(fixture.roster, before,
    'ignoring an unused non-actor value must not mutate the source roster');
}

// The controlled actor's token balance and any concrete maximum must
// be internally valid before any provider callback. Otherwise malformed state
// can trigger runtime inventory/availability/target/envelope work even though
// the candidate path cannot safely assess affordability.
{
  const cases = [
    { field: 'tokens', value: null, reason: 'not_nonnegative_safe_integer' },
    { field: 'tokens', value: undefined, reason: 'not_nonnegative_safe_integer' },
    { field: 'tokens', value: -1, reason: 'not_nonnegative_safe_integer' },
    { field: 'tokens', value: 12.5, reason: 'not_nonnegative_safe_integer' },
    { field: 'tokens', value: Number.MAX_SAFE_INTEGER + 1, reason: 'not_nonnegative_safe_integer' },
    { field: 'tokensMax', value: 0, reason: 'not_positive_safe_integer' },
    { field: 'tokensMax', value: -1, reason: 'not_positive_safe_integer' },
    { field: 'tokensMax', value: 12.5, reason: 'not_positive_safe_integer' },
    { field: 'tokensMax', value: Number.MAX_SAFE_INTEGER + 1, reason: 'not_positive_safe_integer' },
    { field: 'tokensMax', value: 99, tokens: 100, reason: 'balance_exceeds_max' }
  ];
  for (const item of cases) {
    const fixture = baseRoster();
    const actor = fixture.roster[0];
    if (item.field === 'tokens') {
      Object.defineProperty(actor, 'tokens', {
        value: item.value, writable: true, enumerable: true, configurable: true
      });
    } else {
      if (Object.prototype.hasOwnProperty.call(item, 'tokens')) actor.tokens = item.tokens;
      Object.defineProperty(actor, 'tokensMax', {
        value: item.value, writable: true, enumerable: true, configurable: true
      });
    }
    const before = structuredClone(fixture.roster);
    const callbackCounts = { inventory: 0, availability: 0, target: 0, envelope: 0 };
    let failure;
    try {
      makeProvider({
        ...fixture,
        targetSpec: { targetId: fixture.enemyId },
        coverage: coverageFor(fixture.roster, [fixture.enemyId]),
        callbackCounts,
        runtimeInventoryCallbackCounts: callbackCounts
      });
    } catch (error) {
      failure = error;
    }
    assert.equal(failure?.code, 'STRATEGY_TOKEN_STATE_INVALID',
      item.field + '=' + String(item.value) + ' must fail at actor token preflight');
    assert.equal(failure?.field, item.field);
    assert.equal(failure?.reason, item.reason);
    assert.deepEqual(callbackCounts, { inventory: 0, availability: 0, target: 0, envelope: 0 },
      item.field + '=' + String(item.value) + ' must fail before runtime inventory and every candidate provider');
    assert.deepEqual(fixture.roster, before,
      'actor token-ledger preflight must not mutate the caller roster');
  }

  // An explicit transition cap may still complete a genuinely absent or
  // nullable optional maximum. These two states are not malformed numeric caps.
  for (const maxState of ['absent', 'null']) {
    const fixture = baseRoster();
    if (maxState === 'absent') delete fixture.roster[0].tokensMax;
    else fixture.roster[0].tokensMax = null;
    const skillName = 'Power Slash';
    const canonicalCost = skillBook().skills[skillName].cost;
    const callbackCounts = { inventory: 0, availability: 0, target: 0, envelope: 0 };
    const actions = makeProvider({
      ...fixture,
      skillName,
      targetSpec: { targetId: fixture.enemyId },
      coverage: coverageFor(fixture.roster, [fixture.enemyId]),
      runtimeInventoryCallbackCounts: callbackCounts,
      envelopeOverrides: {
        tokenTransition: {
          cost: canonicalCost, gain: 0, max: 100,
          costPhase: 'before_action', gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        }
      },
      callbackCounts
    });
    assert.equal(actions.length, 1,
      maxState + ' optional maximum must be completed by the explicit validated transition cap');
    assert.deepEqual(callbackCounts, { inventory: 1, availability: 1, target: 1, envelope: 1 });
  }
}

// The maintained candidate provider and Native Engine consume one shared
// tokenTransition contract. This fixture is deliberately synthetic: it proves
// candidate-to-engine identity, canonical cost provenance and one settlement,
// not live server legality or unobserved gain/refund/proc semantics.
{
  const fixture = baseRoster();
  fixture.roster[0].chaosMarks = 0;
  const before = structuredClone(fixture.roster);
  const skillName = 'Power Slash';
  const canonicalCost = skillBook().skills[skillName].cost;
  const tokenTransition = {
    cost: canonicalCost,
    gain: 4,
    max: fixture.roster[0].tokensMax,
    costPhase: 'after_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  };
  const generated = makeProvider({
    ...fixture,
    skillName,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId]),
    envelopeOverrides: { tokenTransition }
  });

  assert.equal(generated.length, 1,
    'the maintained Native catalog must emit the evidence-bearing candidate');
  const candidate = generated[0];
  assert.equal(candidate.actorId, String(fixture.actorId));
  assert.equal(candidate.targetId, fixture.enemyId);
  assert.equal(candidate.skill.name, skillName);
  assert.deepEqual(candidate.tokenTransition, tokenTransition,
    'the emitted action must carry the exact validated envelope tokenTransition');
  assert.equal(candidate.legalityEvidence.tokenTransition, 'synthetic envelope fixture',
    'the candidate must retain the exact token-transition evidence');
  assert.equal(candidate.legalityEvidence.tokenCost.source, 'data/skill_book.json',
    'the candidate must retain the maintained canonical fixed-cost provenance');
  assert.equal(candidate.legalityEvidence.tokenCost.authority, 'canonical_fixed_game_rule');
  assert.equal(candidate.legalityEvidence.tokenCost.readiness.status, 'satisfied');
  assert.deepEqual(fixture.roster, before,
    'candidate generation must not mutate the source roster');

  // Candidate construction deliberately uses the lightweight R817 identity
  // fixture. The Engine consumes a separate Native-ready simulation snapshot
  // with its explicit own-data attack state; do not weaken the Engine contract
  // or alter the source roster used by the candidate provider.
  const engineRoster = fixture.roster.map(unit => effects.makeCombatant({
    ...unit,
    class: 'Warrior'
  }));
  const engineRosterBefore = structuredClone(engineRoster);
  const transition = NativeTransition.createNativeActionTransition();
  const result = transition(engineRoster, candidate, {
    rng: new RandomStream(8317),
    eventKey: 'native-candidate-engine-token-transition'
  });
  const actorAfter = result.afterState.find(unit => String(unit.id) === String(fixture.actorId));
  assert.ok(actorAfter, 'the Engine result must retain the same actor identity');
  assert.equal(actorAfter.tokens, 95,
    'the Native Engine must debit the canonical 9-token cost and grant 4 tokens exactly once');
  assert.equal(result.events[0].tokenCost, canonicalCost);
  assert.equal(result.events[0].tokenGain, 4);
  assert.equal(candidate.actorId, String(fixture.actorId));
  assert.equal(candidate.targetId, fixture.enemyId);
  assert.deepEqual(candidate.tokenTransition, tokenTransition,
    'Engine execution must not rewrite the candidate transition contract');
  assert.deepEqual(engineRoster, engineRosterBefore,
    'Engine settlement must remain detached from its Native-ready source roster');
  assert.deepEqual(fixture.roster, before,
    'Engine settlement must not mutate the candidate-generation roster either');
}

console.log('Native target identity contract passed: primitive-only provider IDs, bounded numeric compatibility, own-data spec/coverage arrays, actor-inventory mapping reconciliation and independent Aegis target/envelope recipient validation.');
