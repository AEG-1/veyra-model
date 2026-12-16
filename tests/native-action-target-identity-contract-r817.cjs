'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const NativeActionCatalog = require('../src/actions/native_action_catalog.js');
const { skillBook } = require('../src/core/skill_rules.js');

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

function makeProvider({ roster, actorId, targetSpec, coverage, skillName = 'Slash', envelopeOverrides = {} }) {
  const catalog = structuredClone(skillBook());
  assert.ok(catalog.skills[skillName], 'fixture skill must exist in the maintained skill book: ' + skillName);
  catalog.kits.IdentityFixture = [skillName];

  const targetSet = {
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
  return provider(roster, actorId);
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
  }), 'STRATEGY_TARGET_SPEC_FIELDS_INVALID', 'target spec accessors are not source IDs');
  assert.equal(getterCalls, 0);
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
  'sparse attacker-controlled targetIds length must fail before allocation');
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


// Non-Aegis metadata is recursively snapshotted. A nested accessor must be
// rejected before any getter can execute, rather than being invoked later by
// structuredClone on the original provider-owned metadata object.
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
  }), 'STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID',
  'Proxy-backed Aegis recipient metadata must retain the Aegis-specific typed failure');
  assert.equal(ownKeysCalls, 1, 'the recipient own-key inventory must be captured once');
  assert.equal(lengthDescriptorReads, 1, 'the recipient length descriptor must be captured once');
  assert.equal(recipientDescriptorReads, 1, 'the recipient identity descriptor must be captured once');
  assert.equal(getCalls, 0, 'metadata snapshotting must never use ordinary property reads');
  assert.deepEqual(fixture.roster, before, 'untrusted Aegis metadata must fail before roster mutation');
}


// Oversized Proxy key inventories must be rejected before descriptor traversal.
// A plain-looking target-spec Proxy can report configurable phantom keys; the
// validator must cap the own-key snapshot before asking for any property values.
{
  const fixture = baseRoster();
  let ownKeysCalls = 0;
  let descriptorReads = 0;
  const target = { targetId: fixture.enemyId };
  const targetSpec = new Proxy(target, {
    ownKeys(inner) {
      ownKeysCalls += 1;
      return Reflect.ownKeys(inner).concat(
        Array.from({ length: 64 }, (_, index) => 'phantom-' + index));
    },
    getOwnPropertyDescriptor(inner, key) {
      descriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec,
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_SPEC_FIELDS_INVALID',
  'oversized target-spec own-key inventories must fail before descriptor traversal');
  assert.equal(ownKeysCalls, 1, 'the target-spec key inventory is captured once');
  assert.equal(descriptorReads, 0, 'oversized target specs are rejected before reading descriptors');
}

// Array length is bounded against the current roster before ownKeys, and an
// in-range length with a hostile phantom-key inventory is rejected before any
// element descriptor is read.
{
  const fixture = baseRoster();
  let lengthDescriptorReads = 0;
  let ownKeysCalls = 0;
  let elementDescriptorReads = 0;
  let getCalls = 0;
  const oversizedLength = new Proxy(new Array(fixture.roster.length + 1), {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') lengthDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    ownKeys(target) {
      ownKeysCalls += 1;
      return Reflect.ownKeys(target);
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetIds: oversizedLength },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_SPEC_ID_INVALID',
  'targetIds longer than the current roster must fail before own-key enumeration');
  assert.equal(lengthDescriptorReads, 1, 'array length is inspected exactly once');
  assert.equal(ownKeysCalls, 0, 'overlong targetIds are rejected before ownKeys');

  const targetIds = new Proxy([fixture.enemyId], {
    ownKeys(target) {
      ownKeysCalls += 1;
      return Reflect.ownKeys(target).concat(
        Array.from({ length: 128 }, (_, index) => 'phantom-' + index));
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') lengthDescriptorReads += 1;
      else if (key === '0') elementDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get() {
      getCalls += 1;
      throw new Error('targetIds [[Get]] must not execute');
    }
  });
  assertCode(() => makeProvider({
    ...fixture,
    targetSpec: { targetIds },
    coverage: coverageFor(fixture.roster, [fixture.enemyId])
  }), 'STRATEGY_TARGET_SPEC_ID_INVALID',
  'oversized array own-key inventories must fail before element descriptor traversal');
  assert.equal(ownKeysCalls, 1, 'the in-range targetIds key inventory is captured once');
  assert.equal(elementDescriptorReads, 0, 'oversized targetIds are rejected before element descriptors');
  assert.equal(getCalls, 0, 'targetIds are never read through ordinary property access');
}

console.log('Native target identity contract passed: primitive-only provider IDs, bounded numeric compatibility, own-data spec/coverage arrays and independent Aegis target/envelope recipient validation.');
