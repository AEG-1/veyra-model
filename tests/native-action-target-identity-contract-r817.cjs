'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const NativeActionCatalog = require('../src/actions/native_action_catalog.js');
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

function makeProvider({ roster, actorId, targetSpec, coverage, skillName = 'Slash', envelopeOverrides = {}, targetSetOverride = null, decisionContext = undefined }) {
  const catalog = structuredClone(skillBook());
  assert.ok(catalog.skills[skillName], 'fixture skill must exist in the maintained skill book: ' + skillName);
  catalog.kits.IdentityFixture = [skillName];

  const targetSet = targetSetOverride || {
    complete: true,
    evidence: 'synthetic Native target identity boundary fixture; not source legality evidence',
    targets: [targetSpec],
    coverage
  };
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog,
    availabilityProvider() {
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
      return targetSet;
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
        },
        ...envelopeOverrides
      };
    }
  });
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

// Primitive string IDs remain the canonical browser/R244 path; safe-integer
// numeric IDs remain accepted for existing offline Native Engine fixtures.
{
  const fixture = baseRoster({ numericIds: false });
  const actions = makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].targetId, fixture.enemyId);
}
{
  const fixture = baseRoster({ numericIds: true });
  const actions = makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].targetId, String(fixture.enemyId),
    'safe-integer IDs are deterministically normalized to the same map key');
}

// Roster and actor-selector IDs are normalized before provider callbacks.
{
  let coercions = 0;
  const fixture = baseRoster();
  const hostile = {
    [Symbol.toPrimitive]() { coercions += 1; return fixture.actorId; },
    toString() { coercions += 1; return fixture.actorId; }
  };
  const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
  const roster = structuredClone(fixture.roster);
  roster[0].id = hostile;
  assertCode(() => makeProvider({
    ...fixture,
    roster,
    targetSpec: { targetId: fixture.enemyId },
    coverage
  }), 'STRATEGY_ROSTER_ID_INVALID', 'roster IDs must be primitive identities');
  assert.equal(coercions, 0, 'roster identity coercion hooks must never run');
}
{
  let getterCalls = 0;
  const fixture = baseRoster();
  const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
  const roster = structuredClone(fixture.roster);
  delete roster[0].id;
  Object.defineProperty(roster[0], 'id', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return fixture.actorId; }
  });
  assertCode(() => makeProvider({
    ...fixture,
    roster,
    targetSpec: { targetId: fixture.enemyId },
    coverage
  }), 'STRATEGY_ROSTER_ID_INVALID', 'accessor-backed roster IDs must reject before clone');
  assert.equal(getterCalls, 0, 'roster ID getters must not execute');
}
{
  let coercions = 0;
  const fixture = baseRoster();
  const hostileActorId = {
    [Symbol.toPrimitive]() { coercions += 1; return fixture.actorId; },
    toString() { coercions += 1; return fixture.actorId; }
  };
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog: (() => {
      const catalog = structuredClone(skillBook());
      catalog.kits.IdentityFixture = ['Slash'];
      return catalog;
    })(),
    availabilityProvider() {
      return {
        status: 'available', evidence: 'fixture',
        gates: Object.fromEntries(AVAILABILITY_GATES.map(gate => [gate, {
          status: gate === 'ultimateReadiness' ? 'not_applicable' : 'satisfied',
          evidence: 'fixture'
        }]))
      };
    },
    targetProvider() {
      return {
        complete: true, evidence: 'fixture',
        targets: [{ targetId: fixture.enemyId }],
        coverage: coverageFor(fixture.roster, [fixture.enemyId])
      };
    },
    actionEnvelopeProvider({ actor, skill }) {
      return {
        turnBonus: 0,
        resourceTransition: null,
        tokenTransition: {
          cost: skill.cost, gain: 0, max: actor.tokensMax,
          costPhase: 'before_action', gainPhase: 'after_action', gainOnlyIfActorAlive: true
        },
        procConfig: [], procCatalogComplete: true,
        evidence: { turnBonus: 'fixture', resourceTransition: 'fixture', tokenTransition: 'fixture' }
      };
    }
  });
  assertCode(() => provider(fixture.roster, hostileActorId),
    'STRATEGY_ACTOR_ID_INVALID', 'actor selector must be a primitive identity');
  assert.equal(coercions, 0, 'actor selector coercion hooks must never run');
}

// A target ID is a primitive identity, never a string-coercion protocol.
{
  let coercions = 0;
  const hostile = {
    [Symbol.toPrimitive]() { coercions += 1; return 'identity-enemy'; },
    toString() { coercions += 1; return 'identity-enemy'; },
    valueOf() { coercions += 1; return 'identity-enemy'; }
  };
  const fixture = baseRoster();
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: hostile },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_SPEC_ID_INVALID', 'object targetId must fail with a typed identity error');
  assert.equal(coercions, 0, 'targetId coercion hooks must never run');
}
{
  let coercions = 0;
  const fixture = baseRoster();
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: new String(fixture.enemyId) },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_SPEC_ID_INVALID', 'boxed string targetId is not a primitive identity');
  assert.equal(coercions, 0);
}
{
  let coercions = 0;
  const fixture = baseRoster();
  const boxed = new String(fixture.enemyId);
  boxed.toString = () => { coercions += 1; return fixture.enemyId; };
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetIds: [boxed] },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_SPEC_ID_INVALID', 'targetIds entries must be primitive identities');
  assert.equal(coercions, 0, 'targetIds conversion hooks must never run');
}

// Accessor-backed target spec fields and array slots reject before getter calls.
{
  let getterCalls = 0;
  const fixture = baseRoster();
  const targetSpec = {};
  Object.defineProperty(targetSpec, 'targetId', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return fixture.enemyId; }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec,
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_SPEC_ID_INVALID', 'accessor-backed targetId is an invalid source identity');
  assert.equal(getterCalls, 0);
}
// The plural identity field has the same typed rejection boundary.
{
  let getterCalls = 0;
  const fixture = baseRoster();
  const targetSpec = {};
  Object.defineProperty(targetSpec, 'targetIds', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return [fixture.enemyId]; }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec,
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_SPEC_ID_INVALID', 'accessor-backed targetIds is an invalid source identity');
  assert.equal(getterCalls, 0, 'targetIds accessor must not execute');
}
{
  let getterCalls = 0;
  const fixture = baseRoster();
  const evaluated = [fixture.actorId, fixture.enemyId];
  Object.defineProperty(evaluated, '1', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return fixture.enemyId; }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage: {
      evaluatedUnitIds: evaluated,
      eligibleUnitIds: [fixture.enemyId],
      excludedUnits: [{ unitId: fixture.actorId, reason: 'actor', evidence: 'fixture' }]
    }
  }), 'STRATEGY_TARGET_COVERAGE_ID_INVALID', 'coverage array accessors must be rejected');
  assert.equal(getterCalls, 0, 'coverage array getters must not execute');
}

// Accessor-backed identity-array containers are rejected before invoking the
// getter and preserve the same semantic error taxonomy as malformed elements.
for (const field of ['evaluatedUnitIds', 'eligibleUnitIds', 'excludedUnits']) {
  const fixture = baseRoster();
  const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
  let getterCalls = 0;
  Object.defineProperty(coverage, field, {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      return field === 'excludedUnits' ? [] : [fixture.enemyId];
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage
  }), 'STRATEGY_TARGET_COVERAGE_ID_INVALID',
  'accessor-backed coverage.' + field + ' must preserve the typed coverage identity error');
  assert.equal(getterCalls, 0, 'coverage.' + field + ' accessor must not execute');
}

// Aegis recipient-container accessors retain their candidate-specific contract
// rather than being flattened into a generic target-provider transport error.
{
  const fixture = baseRoster({ aegis: true });
  let getterCalls = 0;
  const metadata = {};
  Object.defineProperty(metadata, 'aegisRecipientIds', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      return [fixture.allyId];
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    skillName: 'Aegis Intervention',
    targetSpec: { targetId: fixture.enemyId, metadata },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID',
  'accessor-backed metadata.aegisRecipientIds must preserve the typed Aegis candidate error');
  assert.equal(getterCalls, 0, 'metadata.aegisRecipientIds accessor must not execute');
}


// Sparse huge-length arrays reject from descriptor count without constructing
// a length-sized expected-key array or iterating absent indexes.
{
  const fixture = baseRoster();
  const sparse = new Array(2_000_000_000);
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetIds: sparse },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_SPEC_ID_INVALID',
  'sparse attacker-controlled targetIds length must fail at the bounded graph snapshot without losing the typed identity error');
}
// Malformed coverage identity arrays retain their coverage-specific error
// when the outer snapshot, rather than the coverage validator, detects them.
{
  const fixture = baseRoster();
  const sparse = new Array(2);
  sparse[0] = fixture.actorId;
  const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
  coverage.evaluatedUnitIds = sparse;
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage
  }), 'STRATEGY_TARGET_COVERAGE_ID_INVALID',
  'sparse evaluatedUnitIds must retain the typed coverage error at the snapshot boundary');
}
// Aegis recipient arrays keep their candidate-specific error on structural
// failures detected before the native target-metadata validator runs.
{
  const fixture = baseRoster({ aegis: true });
  const sparse = new Array(2);
  sparse[0] = fixture.allyId;
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: {
      targetId: fixture.enemyId,
      metadata: { aegisRecipientIds: sparse }
    },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID',
  'sparse aegisRecipientIds must retain the typed candidate identity error');
}

// Every roster partition identity is validated before any String conversion:
// evaluated, eligible and excluded IDs all reject objects and boxed values.
for (const [field, value] of [
  ['evaluatedUnitIds', () => [new String('identity-actor'), 'identity-enemy']],
  ['eligibleUnitIds', () => [new String('identity-enemy')]],
  ['excludedUnits', () => [{ unitId: new String('identity-actor'), reason: 'actor', evidence: 'fixture' }]]
]) {
  let coercions = 0;
  const fixture = baseRoster();
  const hostile = new String(field === 'eligibleUnitIds' ? fixture.enemyId : fixture.actorId);
  hostile.toString = () => { coercions += 1; return field === 'eligibleUnitIds' ? fixture.enemyId : fixture.actorId; };
  const coverage = coverageFor(fixture.roster, [fixture.enemyId]);
  if (field === 'excludedUnits') {
    coverage.excludedUnits = value();
    coverage.excludedUnits[0].unitId = hostile;
  } else if (field === 'evaluatedUnitIds') {
    coverage.evaluatedUnitIds = value();
    coverage.evaluatedUnitIds[0] = hostile;
  } else {
    coverage.eligibleUnitIds = value();
    coverage.eligibleUnitIds[0] = hostile;
  }
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetId: fixture.enemyId },
    coverage
  }), 'STRATEGY_TARGET_COVERAGE_ID_INVALID', field + ' must reject boxed identities');
  assert.equal(coercions, 0, field + ' coercion hook must not execute');
}

// Aegis candidate metadata is a separate recipient identity boundary.
{
  let coercions = 0;
  const fixture = baseRoster({ aegis: true });
  const catalog = structuredClone(skillBook());
  assert.ok(catalog.skills['Aegis Intervention']);
  catalog.kits.IdentityFixture = ['Aegis Intervention'];
  const hostileRecipient = new String(fixture.allyId);
  hostileRecipient.toString = () => { coercions += 1; return fixture.allyId; };
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog,
    availabilityProvider() {
      return {
        status: 'available', evidence: 'fixture',
        gates: Object.fromEntries(AVAILABILITY_GATES.map(gate => [gate, {
          status: gate === 'ultimateReadiness' ? 'not_applicable' : 'satisfied',
          evidence: 'fixture'
        }]))
      };
    },
    targetProvider() {
      return {
        complete: true,
        evidence: 'fixture',
        targets: [{ targetId: fixture.enemyId, metadata: { aegisRecipientIds: [hostileRecipient] } }],
        coverage: coverageFor(fixture.roster, [fixture.enemyId])
      };
    },
    actionEnvelopeProvider() {
      return {
        turnBonus: 0,
        resourceTransition: null,
        tokenTransition: {
          cost: catalog.skills['Aegis Intervention'].cost,
          gain: 0, max: 100, costPhase: 'before_action', gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        },
        evidence: {
          turnBonus: 'fixture', resourceTransition: 'fixture', tokenTransition: 'fixture'
        },
        riderOutcomes: { aegisProtection: { recipientIds: [fixture.allyId] } }
      };
    }
  });
  assertCode(() => provider(fixture.roster, fixture.actorId),
    'STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID',
    'Aegis target metadata must reject boxed recipient IDs before expected-set matching');
  assert.equal(coercions, 0);
}

// Aegis envelope outcomes are independently validated; candidate metadata
// cannot launder a boxed outcome recipient through the action-envelope path.
{
  let coercions = 0;
  const fixture = baseRoster({ aegis: true });
  const catalog = structuredClone(skillBook());
  catalog.kits.IdentityFixture = ['Aegis Intervention'];
  const boxedOutcomeRecipient = new String(fixture.allyId);
  boxedOutcomeRecipient.toString = () => { coercions += 1; return fixture.allyId; };
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog,
    availabilityProvider() {
      return {
        status: 'available', evidence: 'fixture',
        gates: Object.fromEntries(AVAILABILITY_GATES.map(gate => [gate, {
          status: gate === 'ultimateReadiness' ? 'not_applicable' : 'satisfied',
          evidence: 'fixture'
        }]))
      };
    },
    targetProvider() {
      return {
        complete: true,
        evidence: 'fixture',
        targets: [{ targetId: fixture.enemyId, metadata: { aegisRecipientIds: [fixture.allyId] } }],
        coverage: coverageFor(fixture.roster, [fixture.enemyId])
      };
    },
    actionEnvelopeProvider() {
      return {
        turnBonus: 0,
        resourceTransition: null,
        tokenTransition: {
          cost: catalog.skills['Aegis Intervention'].cost,
          gain: 0, max: 100, costPhase: 'before_action', gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        },
        evidence: {
          turnBonus: 'fixture', resourceTransition: 'fixture', tokenTransition: 'fixture'
        },
        riderOutcomes: { aegisProtection: { recipientIds: [boxedOutcomeRecipient] } }
      };
    }
  });
  assertCode(() => provider(fixture.roster, fixture.actorId),
    'STRATEGY_AEGIS_RECIPIENT_SET_INVALID',
    'Aegis outcome recipient IDs must be primitive identities');
  assert.equal(coercions, 0);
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


console.log('Native target identity contract passed: primitive-only provider IDs, bounded numeric compatibility, own-data spec/coverage arrays, actor-inventory mapping reconciliation and independent Aegis target/envelope recipient validation.');
