'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const skillBook = require('../data/skill_book.json');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const AEGIS_BARRIER = 'Divine Barrier';

assert.equal(skillBook.skills[AEGIS_BARRIER].kind, 'atk');
assert.equal(skillBook.skills[AEGIS_BARRIER].cost, 12);
assert.ok(skillBook.kits.Saint.includes(AEGIS_BARRIER));
assert.deepEqual(R182.skills[AEGIS_BARRIER].resourceNames, ['Grace']);
assert.equal(R182.skills[AEGIS_BARRIER].fiveV5ActionPairs, 46);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});

const identity = {
  scenarioId: 'r525-divine-barrier-r182',
  initialStateCluster: 'r525-saint-grace-five-recipient-envelope'
};
const rosterIds = [
  ...Array.from({ length: 5 }, (_, i) => `ally-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `enemy-${i + 1}`)
];

function makeUnit(id, actorId, actorSide, actorResourceName, actorResource, variant, side, index) {
  const isActor = id === actorId;
  const isEnemy = side === 'enemy';
  return {
    id,
    side,
    class: isActor ? 'Saint' : 'Paladin',
    position: index + 1 + (variant % 2),
    alive: true,
    hp: 100 - variant * 2 - (isEnemy ? index : 0),
    maxHP: 100,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: isActor ? actorResourceName : 'Oath',
    resource: isActor ? actorResource : 25,
    resourceMax: 100,
    stunTurns: 0,
    // Divine Barrier grant readiness is source-specific and requires an
    // explicit empty ledger, not an absent/assumed shield state.
    divineBarrierLayer: null,
    oathShieldLayer: null,
    manaShieldLayer: null,
    manaShieldTurns: 0,
    runicMomentumLayer: null,
    runeboundSlashLayer: null,
    radiantGuardShieldLayer: null,
    sacredOathShieldLayer: null,
    radiantGuardSacredOathBundle: null,
    coGrantShieldBundle: null,
    reviveShieldAmount: 0,
    reviveShieldTurns: 0
  };
}

function makeRoster(config, variant) {
  return rosterIds.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    return makeUnit(id, config.actorId, config.side, config.resourceName,
      config.resource, variant, side, index % 5);
  });
}

function makeManifests(roster, config, seed, mode) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode,
    ...identity,
    seed,
    skillNames: unit.id === config.actorId ? [AEGIS_BARRIER] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R525 actor-bound skill subset; class-kit membership is reference data and not an authenticated game loadout'
  }));
}

const configurations = [
  { actorId: 'ally-1', side: 'ally', resourceName: 'Grace', resource: 0, variant: 0, exact: true },
  { actorId: 'enemy-1', side: 'enemy', resourceName: 'Grace', resource: 0, variant: 1, exact: true },
  { actorId: 'ally-3', side: 'ally', resourceName: 'Grace', resource: 0, variant: 2, exact: true },
  { actorId: 'ally-1', side: 'ally', resourceName: 'Oath', resource: 0, variant: 3, exact: false }
];

const rootSpecs = configurations.map((config, index) => {
  const seed = 52501 + index;
  const roster = makeRoster(config, index);
  return {
    seed,
    actorId: config.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: roster.filter(unit => unit.alive === true).map(unit => unit.id),
    offlineActorLoadoutManifests: makeManifests(roster, config, seed, '5v5')
  };
});

const cluster = clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '5v5',
  rootSpecs
});
assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.summary.rootCount, 4);
assert.equal(cluster.summary.distinctSeedCount, 4);
assert.equal(cluster.summary.distinctDecisionStateCount, 4);
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.variationReport.actorIds.varied, true);
assert.equal(cluster.variationReport.actorSides.varied, true);
assert.equal(cluster.variationReport.positions.varied, true);
assert.equal(cluster.variationReport.hitPoints.varied, true);

let exactCandidateCount = 0;
let exactRecipientRosterChecks = 0;
const positiveRosters = [];

function signature(action) {
  const ids = action?.riderOutcomes?.divineBarrierShield?.recipientIds;
  if (!Array.isArray(ids)) return null;
  return String(action.targetId) + '::' + ids.map(String).sort().join('|');
}

function compareCandidates(actions, expected) {
  const counts = new Map();
  for (const action of actions) {
    const key = signature(action);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return {
    missing: [...expected].filter(key => !counts.has(key)),
    extra: [...counts.keys()].filter(key => !expected.has(key)),
    duplicate: [...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key)
  };
}

for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configurations[index];
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  const actor = spec.roster.find(unit => String(unit.id) === String(config.actorId));
  const enemyIds = spec.roster.filter(unit =>
    unit.alive === true && unit.side !== actor.side && unit.slotVacant !== true)
    .map(unit => String(unit.id)).sort();
  const recipientIds = spec.roster.filter(unit =>
    unit.alive === true && unit.hp > 0 && unit.side === actor.side && unit.slotVacant !== true)
    .map(unit => String(unit.id)).sort();
  const expected = new Set(enemyIds.map(enemyId =>
    enemyId + '::' + recipientIds.join('|')));
  const actions = receipt.legalActions.filter(row => row.skill.name === AEGIS_BARRIER);
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === AEGIS_BARRIER);

  if (!config.exact) {
    assert.equal(actions.length, 0);
    assert.ok(disposition);
    assert.notEqual(disposition.status, 'legal_candidates');
    assert.ok(['unknown_availability_gate', 'action_envelope_input_unknown'].includes(disposition.reasonCode));
    assert.equal(expected.size, 5, 'wrong resource does not change the independent raw target/recipient domain');
    continue;
  }

  assert.ok(disposition);
  assert.equal(disposition.status, 'legal_candidates');
  assert.equal(disposition.legalActionCount, 5);
  assert.equal(disposition.targetCandidateCount, 5);
  assert.equal(actions.length, 5);
  assert.equal(recipientIds.length, 5);
  assert.ok(recipientIds.includes(String(actor.id)));
  assert.equal(expected.size, 5);

  const comparison = compareCandidates(actions, expected);
  assert.deepEqual(comparison.missing, []);
  assert.deepEqual(comparison.extra, []);
  assert.deepEqual(comparison.duplicate, []);

  for (const action of actions) {
    assert.ok(enemyIds.includes(String(action.targetId)));
    assert.deepEqual(action.targetIds, []);
    assert.deepEqual(action.riderOutcomes.divineBarrierShield.recipientIds, recipientIds);
    assert.equal(action.turnBonus, 1);
    assert.equal(action.tokenTransition.cost, 12);
    assert.deepEqual(action.resourceTransition, {
      gain: 25,
      max: 100,
      consumeAtMax: false,
      gainOnlyIfAlive: true
    });
    assert.equal(action.procCatalogComplete, true);
    assert.deepEqual(action.procConfig, []);
    assert.equal(action.legalityEvidence.availabilityGates.resourceReadiness.status, 'not_applicable');
    assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(), enemyIds);
    assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length, 10);
  }
  exactCandidateCount += actions.length;
  exactRecipientRosterChecks += recipientIds.length;
  positiveRosters.push({ roster: spec.roster, actor, recipientIds });
}

assert.equal(exactCandidateCount, 15);
assert.equal(exactRecipientRosterChecks, 15);
assert.equal(positiveRosters.length, 3);

// The separate 1v1 receipt is deliberately outside the R182 5v5-only scope.
const soloActor = makeUnit('solo-saint', 'solo-saint', 'ally', 'Grace', 0, 5, 'ally', 0);
const soloEnemy = makeUnit('solo-enemy', 'solo-saint', 'ally', 'Grace', 0, 5, 'enemy', 0);
const soloRoster = [soloActor, soloEnemy];
const soloConfig = { actorId: 'solo-saint', resourceName: 'Grace', resource: 0 };
const soloManifests = soloRoster.map(unit => manifestFactory({
  actorId: unit.id,
  className: unit.class,
  side: unit.side,
  mode: '1v1',
  ...identity,
  seed: 52509,
  skillNames: unit.id === 'solo-saint' ? [AEGIS_BARRIER] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic R525 1v1 wrong-mode scope canary'
}));
const soloReceipt = provider.decisionRootReceiptFactory({
  roster: soloRoster,
  mode: '1v1',
  sideOrder: ['ally', 'enemy'],
  actorId: 'solo-saint',
  phase: 'action_decision',
  ...identity,
  seed: 52509,
  offlineActorLoadoutManifests: soloManifests,
  initialCycleEligibleActorIds: soloRoster.map(unit => unit.id)
});
assert.equal(soloReceipt.legalActions.filter(row => row.skill.name === AEGIS_BARRIER).length, 0);
const soloDisposition = soloReceipt.skillDispositionReport.find(row => row.skillName === AEGIS_BARRIER);
assert.ok(soloDisposition);
assert.notEqual(soloDisposition.status, 'legal_candidates');

// Pre-existing-layer preconditions are tested independently of the candidate
// builder. A clean explicit zero ledger is grant-ready; missing or occupied
// state must fail closed before any shield mutation.
for (const positive of positiveRosters) {
  for (const recipient of positive.roster.filter(unit => positive.recipientIds.includes(String(unit.id)))) {
    assert.equal(api.effects.assertDivineBarrierGrantReady(recipient), true);
  }
}
const missingLedger = structuredClone(positiveRosters[0].roster.find(unit => unit.id === 'ally-2'));
delete missingLedger.divineBarrierLayer;
assert.throws(() => api.effects.assertDivineBarrierGrantReady(missingLedger),
  error => error.code === 'STRATEGY_DIVINE_BARRIER_LAYER_STATE_REQUIRED');

const occupiedShield = structuredClone(positiveRosters[0].roster.find(unit => unit.id === 'ally-2'));
occupiedShield.shield = 1;
assert.throws(() => api.effects.assertDivineBarrierGrantReady(occupiedShield),
  error => error.code === 'STRATEGY_DIVINE_BARRIER_PREEXISTING_SHIELD_UNRESOLVED');

// Pure effect primitive: synthetic targetDamageDealt=15 is an input fixture,
// not the result of a simulated attack. It verifies the 20% amount and the
// explicit self-versus-teammate owner-turn clocks independently.
const grantRoster = structuredClone(positiveRosters[0].roster);
const grantActor = grantRoster.find(unit => unit.id === 'ally-1');
const grantRecipients = grantRoster.filter(unit => unit.side === 'ally' && unit.alive === true);
const grant = api.effects.applyDivineBarrierShieldToRecipients(grantRecipients, 15, {
  applier: grantActor,
  minimumOne: true,
  zeroDamageBlocked: false
});
assert.equal(grant.rate, 0.20);
assert.equal(grant.shieldAdded, 3);
assert.equal(grant.recipients.length, 5);
for (const row of grant.recipients) {
  assert.equal(row.shieldAfter, 3);
  assert.equal(row.layer.remaining, 3);
  assert.equal(row.layer.grantedTotal, 3);
  assert.equal(row.layer.applierId, 'ally-1');
  assert.equal(row.layer.expiryClock, 'recipient_owner_turn_start');
  assert.equal(row.layer.recipientOwnerTurnsRemaining, row.recipientId === 'ally-1' ? 1 : 2);
}
const selfExpired = api.effects.expireDivineBarrierAtOwnerTurnStart(grantActor);
assert.equal(selfExpired.expired, true);
assert.equal(selfExpired.shieldRemoved, 3);
assert.equal(grantActor.shield, 0);
const teammate = grantRoster.find(unit => unit.id === 'ally-2');
const teammateFirstStart = api.effects.expireDivineBarrierAtOwnerTurnStart(teammate);
assert.equal(teammateFirstStart.expired, false);
assert.equal(teammateFirstStart.decremented, true);
assert.equal(teammateFirstStart.recipientOwnerTurnsRemaining, 1);
assert.equal(teammate.shield, 3);
const teammateSecondStart = api.effects.expireDivineBarrierAtOwnerTurnStart(teammate);
assert.equal(teammateSecondStart.expired, true);
assert.equal(teammateSecondStart.shieldRemoved, 3);
assert.equal(teammate.shield, 0);

// Atomicity canary: one occupied recipient prevents every grant.
const atomicRoster = structuredClone(positiveRosters[0].roster);
const atomicRecipients = atomicRoster.filter(unit => unit.side === 'ally' && unit.alive === true);
atomicRoster.find(unit => unit.id === 'ally-4').shield = 1;
assert.throws(() => api.effects.applyDivineBarrierShieldToRecipients(atomicRecipients, 15, {
  applier: atomicRoster.find(unit => unit.id === 'ally-1'),
  minimumOne: true,
  zeroDamageBlocked: false
}), error => error.code === 'STRATEGY_DIVINE_BARRIER_PREEXISTING_SHIELD_UNRESOLVED');
assert.deepEqual(atomicRecipients.map(unit => unit.shield), [0, 0, 0, 1, 0]);

assert.throws(() => api.effects.applyDivineBarrierShieldToRecipients(grantRoster.filter(unit =>
  unit.side === 'ally' && unit.alive === true), 0, {
  applier: grantActor,
  minimumOne: true,
  zeroDamageBlocked: false
}), error => error.code === 'STRATEGY_DIVINE_BARRIER_ZERO_DAMAGE_CAUSE_UNRESOLVED');


function makeEngineUnit(id, side, className) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: className, chaosMarks: 0,
    advancedResourceName: className === 'Saint' ? 'Grace' : 'Oath',
    resource: 0, resourceMax: 100
  });
}

// Team recipients can be unaffected by both the primary and retaliation
// damage. Validate their source ledgers before replacing an aggregate shield.
{
  const recipients = [
    makeUnit('divine-batch-actor', 'divine-batch-actor', 'ally', 'Grace', 0, 0, 'ally', 0),
    makeUnit('divine-batch-teammate', 'divine-batch-actor', 'ally', 'Grace', 0, 0, 'ally', 1),
    makeUnit('divine-batch-ally-3', 'divine-batch-actor', 'ally', 'Grace', 0, 0, 'ally', 2),
    makeUnit('divine-batch-ally-4', 'divine-batch-actor', 'ally', 'Grace', 0, 0, 'ally', 3),
    makeUnit('divine-batch-ally-5', 'divine-batch-actor', 'ally', 'Grace', 0, 0, 'ally', 4)
  ];
  const malformed = recipients[1];
  malformed.radiantGuardShieldLayer = {
    remaining: 12, grantedTotal: 12, rate: 0.12,
    applierId: malformed.id, expiryClock: 'recipient_owner_turn_start'
  };
  const before = structuredClone(recipients);
  assert.throws(() => api.effects.assertDivineBarrierGrantReady(malformed), error =>
    error.code === 'STRATEGY_RADIANT_GUARD_SHIELD_AGGREGATE_MISMATCH'
      && error.unitId === malformed.id);
  assert.deepEqual(recipients, before,
    'grant readiness must reject a contradictory support-shield source without rewriting it');

  assert.throws(() => api.effects.applyDivineBarrierShieldToRecipients(recipients, 15, {
    applier: recipients[0], minimumOne: true, zeroDamageBlocked: false
  }), error => error.code === 'STRATEGY_RADIANT_GUARD_SHIELD_AGGREGATE_MISMATCH'
    && error.unitId === malformed.id);
  assert.deepEqual(recipients, before,
    'one malformed team recipient must prevent every Divine Barrier batch write');
}

// Real 5v5 resolveAttack preflight: ally-2 is a named recipient but is not
// damaged in this exchange. Its contradictory Radiant Guard ledger must reject
// before any of the ten combatants are mutated.
{
  const allies = Array.from({ length: 5 }, (_, index) =>
    makeEngineUnit('divine-engine-ally-' + (index + 1), 'ally',
      index === 0 ? 'Saint' : 'Paladin'));
  const enemies = Array.from({ length: 5 }, (_, index) =>
    makeEngineUnit('divine-engine-enemy-' + (index + 1), 'enemy', 'Warrior'));
  const roster = [...allies, ...enemies];
  const attacker = allies[0];
  const defender = enemies[0];
  const teammate = allies[1];
  api.effects.applyRadiantGuardShield(teammate, {
    applierId: teammate.id, connectedHit: true
  });
  teammate.shield = 0;
  const before = structuredClone(roster);
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Divine Barrier' },
    eventKey: 'r525-divine-barrier-team-recipient-ledger-preflight',
    rng: new api.triggers.RandomStream(52531),
    procConfig: [], combatants: roster, resourceTransition: null,
    riderOutcomes: {
      divineBarrierShield: { recipientIds: [attacker.id, teammate.id] }
    }
  }), error => error.code === 'STRATEGY_RADIANT_GUARD_SHIELD_AGGREGATE_MISMATCH'
    && error.unitId === teammate.id);
  assert.deepEqual(roster, before,
    'the real Divine Barrier team preflight must reject an unhit teammate ledger before any exchange mutation');
}

// A selected teammate may be unhit by both damage paths. Its own accessor must
// never execute during recipient preflight, and even a malicious getter that
// would mutate another combatant must leave the complete roster unchanged.
{
  const allies = Array.from({ length: 5 }, (_, index) =>
    makeEngineUnit('divine-accessor-ally-' + (index + 1), 'ally',
      index === 0 ? 'Saint' : 'Paladin'));
  const enemies = Array.from({ length: 5 }, (_, index) =>
    makeEngineUnit('divine-accessor-enemy-' + (index + 1), 'enemy', 'Warrior'));
  const roster = [...allies, ...enemies];
  const attacker = allies[0];
  const defender = enemies[0];
  const unhitTeammate = allies[1];
  let getterExecutions = 0;
  const hostileGetter = function () {
    getterExecutions += 1;
    defender.hp = 1;
    return null;
  };
  Object.defineProperty(unhitTeammate, 'radiantGuardShieldLayer', {
    configurable: true,
    enumerable: true,
    get: hostileGetter
  });
  const snapshot = roster.map(unit => Reflect.ownKeys(unit).map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(unit, key);
    return Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? [key, 'data', structuredClone(descriptor.value)]
      : [key, 'accessor', descriptor.get, descriptor.set];
  }));
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Divine Barrier' },
    eventKey: 'r525-divine-barrier-unhit-accessor-ledger-preflight',
    rng: new api.triggers.RandomStream(52532),
    procConfig: [], combatants: roster, resourceTransition: null,
    riderOutcomes: {
      divineBarrierShield: { recipientIds: [attacker.id, unhitTeammate.id] }
    }
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.unitId === unhitTeammate.id
    && error.field === 'radiantGuardShieldLayer'
    && error.reason === 'own_accessor');
  assert.equal(getterExecutions, 0,
    'recipient preflight must reject the own accessor without executing its getter');
  assert.deepEqual(roster.map(unit => Reflect.ownKeys(unit).map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(unit, key);
    return Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? [key, 'data', structuredClone(descriptor.value)]
      : [key, 'accessor', descriptor.get, descriptor.set];
  })), snapshot,
  'an accessor-backed unhit teammate must not partially mutate any participant or descriptor');
}

 // A validator input used by the 12%/18% shield rules must also be captured
 // through its own data descriptor before any source validator can read it.
{
  const allies = Array.from({ length: 5 }, (_, index) =>
    makeEngineUnit('divine-maxhp-ally-' + (index + 1), 'ally',
      index === 0 ? 'Saint' : 'Paladin'));
  const enemies = Array.from({ length: 5 }, (_, index) =>
    makeEngineUnit('divine-maxhp-enemy-' + (index + 1), 'enemy', 'Warrior'));
  const roster = [...allies, ...enemies];
  const attacker = allies[0];
  const defender = enemies[0];
  const unhitTeammate = allies[1];
  let getterExecutions = 0;
  const hostileGetter = function () {
    getterExecutions += 1;
    defender.hp = 1;
    return 100000;
  };
  Object.defineProperty(unhitTeammate, 'maxHP', {
    configurable: true,
    enumerable: true,
    get: hostileGetter
  });
  const snapshot = roster.map(unit => Reflect.ownKeys(unit).map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(unit, key);
    return Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? [key, 'data', descriptor.value]
      : [key, 'accessor', descriptor.get, descriptor.set];
  }));
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Divine Barrier' },
    eventKey: 'r525-divine-barrier-unhit-maxhp-accessor-preflight',
    rng: new api.triggers.RandomStream(52533),
    procConfig: [], combatants: roster, resourceTransition: null,
    riderOutcomes: {
      divineBarrierShield: { recipientIds: [attacker.id, unhitTeammate.id] }
    }
  }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
    && error.unitId === unhitTeammate.id
    && error.field === 'maxHP'
    && error.reason === 'own_accessor');
  assert.equal(getterExecutions, 0,
    'the exact max-HP formula input must be captured without executing an own getter');
  assert.deepEqual(roster.map(unit => Reflect.ownKeys(unit).map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(unit, key);
    return Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? [key, 'data', descriptor.value]
      : [key, 'accessor', descriptor.get, descriptor.set];
  })), snapshot,
  'an accessor-backed maxHP input on an unhit teammate must not partially mutate any participant or descriptor');
}


 // A selected 5v5 teammate can be a Proxy whose descriptor trap returns
 // ordinary own data descriptors while its get trap rejects all later shield
 // reads. The first recipient is this unhit teammate; the second has a
 // contradictory source layer, so the operation must fail before any write.
{
  const allies = Array.from({ length: 5 }, (_, index) =>
    makeEngineUnit('divine-proxy-ally-' + (index + 1), 'ally',
      index === 0 ? 'Saint' : 'Paladin'));
  const enemies = Array.from({ length: 5 }, (_, index) =>
    makeEngineUnit('divine-proxy-enemy-' + (index + 1), 'enemy', 'Warrior'));
  const rawTeammate = allies[1];
  const teammateId = rawTeammate.id;
  let getTrapExecutions = 0;
  const protectedReads = new Set([
    'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
    'runicMomentumLayer', 'runeboundSlashLayer', 'radiantGuardShieldLayer',
    'sacredOathShieldLayer', 'radiantGuardSacredOathBundle', 'coGrantShieldBundle',
    'shield', 'maxHP', 'manaShieldTurns', 'reviveShieldAmount', 'reviveShieldTurns'
  ]);
  const teammateProxy = new Proxy(rawTeammate, {
    get(target, property, receiver) {
      if (protectedReads.has(property)) {
        getTrapExecutions += 1;
        throw new Error('unexpected unhit recipient Proxy get trap: ' + String(property));
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
    set(target, property, value) {
      return Reflect.set(target, property, value);
    }
  });
  allies[1] = teammateProxy;
  const roster = [...allies, ...enemies];
  const attacker = allies[0];
  const defender = enemies[0];
  attacker.radiantGuardShieldLayer = {
    remaining: 1, grantedTotal: 1, rate: 0.12,
    applierId: attacker.id, expiryClock: 'recipient_owner_turn_start'
  };
  const snapshot = roster.map(unit => Reflect.ownKeys(unit).map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(unit, key);
    return Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? [key, 'data', structuredClone(descriptor.value)]
      : [key, 'accessor', descriptor.get, descriptor.set];
  }));
  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Divine Barrier' },
    eventKey: 'r525-divine-barrier-unhit-proxy-ledger-preflight',
    rng: new api.triggers.RandomStream(52534),
    procConfig: [], combatants: roster, resourceTransition: null,
    riderOutcomes: {
      divineBarrierShield: { recipientIds: [teammateId, attacker.id] }
    }
  }), error => error.code === 'STRATEGY_RADIANT_GUARD_SHIELD_LAYER_STATE_INVALID'
    || error.code === 'STRATEGY_RADIANT_GUARD_SHIELD_AGGREGATE_MISMATCH');
  assert.equal(getTrapExecutions, 0,
    'an unhit teammate Proxy must not execute source-ledger/aggregate get traps during recipient preflight');
  assert.deepEqual(roster.map(unit => Reflect.ownKeys(unit).map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(unit, key);
    return Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? [key, 'data', structuredClone(descriptor.value)]
      : [key, 'accessor', descriptor.get, descriptor.set];
  })), snapshot,
  'a later invalid selected recipient must not partially mutate the Proxy teammate or the remaining roster');
}



 function descriptorRosterSnapshot(units) {
  return units.map(unit => Reflect.ownKeys(unit).map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(unit, key);
    return Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? [key, 'data', descriptor.enumerable, descriptor.writable,
        descriptor.configurable, structuredClone(descriptor.value)]
      : [key, 'accessor', descriptor.enumerable, descriptor.configurable,
        descriptor.get, descriptor.set];
  }));
}

  
// Direct shield grant identities must be validated before any caller-owned
// coercion. Cover the three reviewed direct helpers and the Runic co-grant
// consumer, preserving the recipient's complete state on rejection.
const directShieldIdentityCases = [
  {
    name: 'Divine Barrier',
    createOwner: () => makeEngineUnit('identity-divine-saint', 'ally', 'Saint'),
    apply: (owner, applierId) => api.effects.applyDivineBarrierShield(owner, 100, { applierId })
  },
  {
    name: 'Runic Momentum',
    createOwner: () => makeEngineUnit('identity-runic-knight', 'ally', 'Magic Knight'),
    apply: (owner, applierId) => api.effects.applyRunicMomentumShield(owner, 100, {
      applierId, fullRunicEnergyConsumed: true, connectedHit: true
    })
  },
  {
    name: 'Runebound Slash',
    createOwner: () => makeEngineUnit('identity-runebound-knight', 'ally', 'Magic Knight'),
    apply: (owner, applierId) => api.effects.applyRuneboundSlashShield(owner, 100, {
      applierId, connectedHit: true
    })
  },
  {
    name: 'Runic skill co-grant',
    createOwner: () => makeEngineUnit('identity-runic-cogrant-knight', 'ally', 'Magic Knight'),
    apply: (owner, applierId) => api.effects.applyRunicSkillShieldCoGrantBundle(owner, 100, {
      skillName: 'Eclipse Sever', applierId,
      fullRunicEnergyConsumed: true, connectedHit: true
    })
  }
];
for (const testCase of directShieldIdentityCases) {
  {
    const owner = testCase.createOwner();
    const before = descriptorRosterSnapshot([owner]);
    let coercionCalls = 0;
    const applierId = {
      [Symbol.toPrimitive]() {
        coercionCalls += 1;
        owner.hp = 1;
        return owner.id;
      }
    };
    assert.throws(
      () => testCase.apply(owner, applierId),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'applierId'
        && error.reason === 'invalid_identity',
      testCase.name + ' must reject an object applier identity before coercion'
    );
    assert.equal(coercionCalls, 0,
      testCase.name + ' must not execute caller Symbol.toPrimitive');
    assert.deepEqual(descriptorRosterSnapshot([owner]), before,
      testCase.name + ' must leave the owner unchanged after hostile applier identity rejection');
  }
  {
    const owner = testCase.createOwner();
    const before = descriptorRosterSnapshot([owner]);
    delete owner.id;
    const beforeAfterDelete = descriptorRosterSnapshot([owner]);
    assert.throws(
      () => testCase.apply(owner, 'undefined'),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'id'
        && error.reason === 'invalid_identity',
      testCase.name + ' must not allow a missing recipient ID to be spoofed as "undefined"'
    );
    assert.deepEqual(descriptorRosterSnapshot([owner]), beforeAfterDelete,
      testCase.name + ' must leave a missing-ID owner unchanged');
    assert.notDeepEqual(before, beforeAfterDelete,
      testCase.name + ' fixture must actually remove the own identity field');
  }
  {
    const owner = testCase.createOwner();
    const sentinel = makeEngineUnit('identity-sentinel-' + testCase.name.replace(/\W+/g, '-'), 'enemy', 'Warrior');
    const ownerHp = owner.hp;
    const ownerShield = Object.getOwnPropertyDescriptor(owner, 'shield');
    const layerField = testCase.name === 'Divine Barrier' ? 'divineBarrierLayer'
      : testCase.name === 'Runic Momentum' ? 'runicMomentumLayer'
      : testCase.name === 'Runebound Slash' ? 'runeboundSlashLayer' : 'coGrantShieldBundle';
    const layerBefore = Object.getOwnPropertyDescriptor(owner, layerField);
    const sentinelHp = sentinel.hp;
    let coercionCalls = 0;
    Object.defineProperty(owner, 'id', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: {
        [Symbol.toPrimitive]() {
          coercionCalls += 1;
          sentinel.hp = 1;
          return 'forged-recipient-id';
        }
      }
    });
    assert.throws(
      () => testCase.apply(owner, undefined),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'id'
        && error.reason === 'invalid_identity',
      testCase.name + ' must reject an object recipient ID before coercion'
    );
    assert.equal(coercionCalls, 0,
      testCase.name + ' must not execute the recipient ID Symbol.toPrimitive');
    assert.equal(owner.hp, ownerHp);
    assert.deepEqual(Object.getOwnPropertyDescriptor(owner, 'shield'), ownerShield);
    assert.deepEqual(Object.getOwnPropertyDescriptor(owner, layerField), layerBefore);
    assert.equal(sentinel.hp, sentinelHp,
      testCase.name + ' must not allow recipient ID coercion to mutate another combatant');
  }
}

// The recipient ID is part of the complete bounded shield-ledger snapshot.
// A later Proxy callback that changes the descriptor to a coercible object
// invalidates the whole snapshot before any grant writes or identity coercion.
{
  const rawSaint = makeEngineUnit('shield-ledger-proxy-id-snapshot', 'ally', 'Saint');
  let idDescriptorReads = 0;
  let coercionCalls = 0;
  const hpBefore = rawSaint.hp;
  const proxy = new Proxy(rawSaint, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key !== 'id') return descriptor;
      idDescriptorReads += 1;
      if (idDescriptorReads === 1) return descriptor;
      return {
        ...descriptor,
        value: {
          [Symbol.toPrimitive]() {
            coercionCalls += 1;
            rawSaint.hp = 1;
            return 'forged-late-id';
          }
        }
      };
    },
    set(target, key, value) {
      return Reflect.set(target, key, value);
    }
  });
  assert.throws(() => api.effects.applyDivineBarrierShield(proxy, 100), error =>
    error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
      && error.field === 'id'
      && error.reason === 'source_changed_during_snapshot',
    'a later non-primitive recipient ID must invalidate the shared shield snapshot');
  assert.equal(idDescriptorReads, 2,
    'Divine Barrier preserves its existing one-read own-ID snapshot contract without a later hostile ID descriptor read');
  assert.equal(coercionCalls, 0,
    'an object returned by the second ID descriptor must never be coerced');
  assert.equal(rawSaint.hp, hpBefore,
    'rejected recipient identity must not execute arbitrary coercion side effects');
  assert.equal(rawSaint.shield, 0);
  assert.equal(rawSaint.divineBarrierLayer, null,
    'rejected mixed identity snapshot must not grant a source-owned layer');
}

// The complete shield-ledger snapshot must detect both absent and inherited
// Revive fields through descriptors, without executing a hostile Proxy has trap.
{
  const rawSaint = makeEngineUnit('shield-ledger-proxy-has-absent', 'ally', 'Saint');
  delete rawSaint.reviveShieldAmount;
  delete rawSaint.reviveShieldTurns;
  let hasTrapCalls = 0;
  const proxy = new Proxy(rawSaint, {
    has() {
      hasTrapCalls += 1;
      throw new Error('shield-ledger capture must not invoke Proxy has');
    },
    getOwnPropertyDescriptor(target, key) {
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    set(target, key, value) {
      return Reflect.set(target, key, value);
    }
  });
  const result = api.effects.applyDivineBarrierShield(proxy, 100);
  assert.equal(result.shieldAdded, 20);
  assert.equal(rawSaint.shield, 20);
  assert.equal(rawSaint.divineBarrierLayer.remaining, 20);
  assert.equal(hasTrapCalls, 0,
    'absent optional Revive fields must be handled without Proxy has');
}

for (const inheritedField of ['reviveShieldAmount', 'reviveShieldTurns']) {
  const rawSaint = makeEngineUnit('shield-ledger-proxy-has-inherited-' + inheritedField, 'ally', 'Saint');
  delete rawSaint[inheritedField];
  const prototype = Object.create(Object.getPrototypeOf(rawSaint));
  Object.defineProperty(prototype, inheritedField, {
    value: 0, enumerable: true, configurable: true, writable: true
  });
  Object.setPrototypeOf(rawSaint, prototype);
  let hasTrapCalls = 0;
  const proxy = new Proxy(rawSaint, {
    has() {
      hasTrapCalls += 1;
      throw new Error('shield-ledger capture must not invoke Proxy has');
    },
    getOwnPropertyDescriptor(target, key) {
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    set(target, key, value) {
      return Reflect.set(target, key, value);
    }
  });
  const before = descriptorRosterSnapshot([rawSaint]);
  assert.throws(
    () => api.effects.applyDivineBarrierShield(proxy, 100),
    error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
      && error.field === inheritedField
      && error.reason === 'inherited',
    'inherited ' + inheritedField + ' must remain rejected'
  );
  assert.equal(hasTrapCalls, 0,
    'inherited ' + inheritedField + ' must be detected without Proxy has');
  assert.deepEqual(descriptorRosterSnapshot([rawSaint]), before,
    'inherited ' + inheritedField + ' rejection must not mutate the recipient');
}



  
// The shield-ledger prototype descriptor walk must be bounded even when
// a hostile Proxy manufactures a fresh prototype at every reflection step.
{
  const rawSaint = makeEngineUnit('shield-ledger-proxy-fresh-prototype-bound', 'ally', 'Saint');
  delete rawSaint.reviveShieldAmount;
  delete rawSaint.reviveShieldTurns;
  let optionsPrototypeReads = 0;
  let prototypeReads = 0;
  let prototypeDescriptorReads = 0;
  let hasTrapCalls = 0;
  let getTrapCalls = 0;
  const makeFreshPrototype = () => new Proxy({}, {
    getOwnPropertyDescriptor() {
      prototypeDescriptorReads += 1;
      return undefined;
    },
    getPrototypeOf() {
      prototypeReads += 1;
      return makeFreshPrototype();
    }
  });
  const proxy = new Proxy(rawSaint, {
    has() {
      hasTrapCalls += 1;
      throw new Error('shield-ledger capture must not invoke Proxy has');
    },
    get() {
      getTrapCalls += 1;
      throw new Error('shield-ledger capture must not read caller properties');
    },
    getPrototypeOf() {
      optionsPrototypeReads += 1;
      return makeFreshPrototype();
    },
    getOwnPropertyDescriptor(target, key) {
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    set(target, key, value) {
      return Reflect.set(target, key, value);
    }
  });
  const before = descriptorRosterSnapshot([rawSaint]);
  assert.throws(
    () => api.effects.applyDivineBarrierShield(proxy, 100),
    error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
      && error.field === 'reviveShieldAmount'
      && error.reason === 'reflection_failure',
    'fresh-object prototype chains must fail closed at the fixed traversal bound'
  );
  assert.equal(optionsPrototypeReads, 1);
  assert.equal(prototypeDescriptorReads, 64,
    'the inherited Revive descriptor search must stop at 64 prototype objects');
  assert.equal(prototypeReads, 64,
    'the inherited Revive prototype walk must not request a 65th prototype');
  assert.equal(hasTrapCalls, 0);
  assert.equal(getTrapCalls, 0);
  assert.deepEqual(descriptorRosterSnapshot([rawSaint]), before,
    'the bounded prototype failure must not mutate the recipient');
}

// Divine Barrier's batch primitive also validates the applier snapshot before
// deriving recipient clocks or serializing source-owned layer identities.
{
  const saint = makeEngineUnit('identity-batch-divine-saint', 'ally', 'Saint');
  const teammate = makeEngineUnit('identity-batch-divine-teammate', 'ally', 'Paladin');
  const recipients = [saint, teammate];
  const before = descriptorRosterSnapshot(recipients);
  let coercionCalls = 0;
  const applier = {
    id: {
      [Symbol.toPrimitive]() {
        coercionCalls += 1;
        teammate.hp = 1;
        return saint.id;
      }
    },
    side: 'ally',
    alive: true,
    hp: 100000,
    maxHP: 100000,
    class: 'Saint'
  };
  assert.throws(
    () => api.effects.applyDivineBarrierShieldToRecipients(recipients, 100, {
      applier, minimumOne: false, zeroDamageBlocked: false
    }),
    error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
      && error.field === 'applierId'
      && error.reason === 'invalid_identity',
    'Divine Barrier batch must reject an object applier identity before coercion'
  );
  assert.equal(coercionCalls, 0);
  assert.deepEqual(descriptorRosterSnapshot(recipients), before,
    'batch applier identity rejection must leave every recipient unchanged');
}

// Direct readiness and the direct grant primitive must use the same
 // descriptor-captured snapshot. The Proxy descriptor trap returns the real
 // own data descriptors; an ordinary get of identity or shield fields throws.
{
  const rawSaint = makeEngineUnit('divine-direct-proxy-saint', 'ally', 'Saint');
  const rawSentinel = makeEngineUnit('divine-direct-proxy-sentinel', 'enemy', 'Warrior');
  const rawSentinelHpBefore = rawSentinel.hp;
  const protectedReads = new Set([
    'id', 'side', 'alive', 'hp', 'maxHP', 'class', 'advancedClassName',
    'advanced_class_name', 'role', 'shield', 'manaShieldTurns',
    'reviveShieldAmount', 'reviveShieldTurns',
    'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
    'runicMomentumLayer', 'runeboundSlashLayer', 'radiantGuardShieldLayer',
    'sacredOathShieldLayer', 'radiantGuardSacredOathBundle', 'coGrantShieldBundle'
  ]);
  let getTrapExecutions = 0;
  const saintProxy = new Proxy(rawSaint, {
    get(target, property, receiver) {
      if (protectedReads.has(property)) {
        getTrapExecutions += 1;
        rawSentinel.hp = 1;
        throw new Error('unexpected direct Divine Barrier Proxy get trap: ' + String(property));
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
    set(target, property, value) {
      return Reflect.set(target, property, value);
    }
  });
  const before = descriptorRosterSnapshot([rawSaint, rawSentinel]);
  assert.equal(api.effects.assertDivineBarrierGrantReady(saintProxy), true);
  assert.equal(getTrapExecutions, 0,
    'direct Divine Barrier readiness must not perform ordinary Proxy gets after descriptor capture');
  assert.deepEqual(descriptorRosterSnapshot([rawSaint, rawSentinel]), before,
    'direct Proxy readiness must not mutate the recipient or any other participant');
  const grant = api.effects.applyDivineBarrierShield(saintProxy, 100);
  assert.equal(grant.shieldAdded, 20);
  assert.equal(grant.shieldAfter, 20);
  assert.equal(rawSaint.shield, 20);
  assert.equal(rawSaint.divineBarrierLayer.remaining, 20);
  assert.equal(getTrapExecutions, 0,
    'direct Divine Barrier grant must write through the original recipient without reading its shield ledger');
  assert.equal(rawSentinel.hp, rawSentinelHpBefore,
    'the hostile Proxy get trap must not mutate another combatant');
}

// All five recipient write destinations are preflighted before the first
// aggregate or source-layer assignment. A late read-only field must leave the
// complete 5v5 recipient set byte-for-byte unchanged.
for (const blockedField of ['shield', 'divineBarrierLayer']) {
  const recipients = Array.from({ length: 5 }, (_, index) =>
    makeEngineUnit('divine-write-preflight-' + blockedField + '-' + index,
      'ally', index === 0 ? 'Saint' : 'Paladin'));
  const lateRecipient = recipients[4];
  const descriptor = Object.getOwnPropertyDescriptor(lateRecipient, blockedField);
  Object.defineProperty(lateRecipient, blockedField, {
    value: descriptor.value,
    enumerable: descriptor.enumerable,
    configurable: true,
    writable: false
  });
  const before = descriptorRosterSnapshot(recipients);
  assert.throws(() => api.effects.applyDivineBarrierShieldToRecipients(
    recipients, 100, {
      applier: recipients[0],
      minimumOne: false,
      zeroDamageBlocked: false
    }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
      && error.unitId === lateRecipient.id
      && error.field === blockedField
      && error.reason === 'write_target_not_writable',
  'a late recipient with a read-only ' + blockedField + ' must fail before any batch write');
  assert.deepEqual(descriptorRosterSnapshot(recipients), before,
    'a late read-only ' + blockedField + ' must not leave an earlier Divine Barrier recipient partially granted');
}

// A direct Runic skill co-grant must preflight both coupled write
// destinations before touching aggregate shield or its source bundle.
for (const blockedDestination of [
  { field: 'shield', kind: 'nonwritable' },
  { field: 'coGrantShieldBundle', kind: 'nonwritable' },
  { field: 'shield', kind: 'accessor' },
  { field: 'coGrantShieldBundle', kind: 'accessor' }
]) {
  const owner = makeEngineUnit(
    'runic-cogrant-write-preflight-' + blockedDestination.field + '-' + blockedDestination.kind,
    'ally', 'Magic Knight'
  );
  const original = Object.getOwnPropertyDescriptor(owner, blockedDestination.field);
  let getterCalls = 0;
  if (blockedDestination.kind === 'nonwritable') {
    Object.defineProperty(owner, blockedDestination.field, {
      value: original.value,
      enumerable: original.enumerable,
      configurable: original.configurable,
      writable: false
    });
  } else {
    Object.defineProperty(owner, blockedDestination.field, {
      enumerable: original.enumerable,
      configurable: original.configurable,
      get() {
        getterCalls += 1;
        throw new Error('co-grant destination getter must not execute');
      }
    });
  }
  const before = descriptorRosterSnapshot([owner]);
  const expectedReason = blockedDestination.kind === 'nonwritable'
    ? 'write_target_not_writable'
    : 'own_accessor';
  assert.throws(
    () => api.effects.applyRunicSkillShieldCoGrantBundle(owner, 100, {
      skillName: 'Eclipse Sever',
      applierId: owner.id,
      fullRunicEnergyConsumed: true,
      connectedHit: true
    }),
    error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
      && error.unitId === owner.id
      && error.field === blockedDestination.field
      && error.reason === expectedReason,
    'Runic skill co-grant must reject a blocked ' + blockedDestination.field
      + ' destination before writing either coupled field'
  );
  assert.equal(getterCalls, 0,
    'Runic skill co-grant must not execute an accessor-backed ' + blockedDestination.field);
  assert.deepEqual(descriptorRosterSnapshot([owner]), before,
    'Runic skill co-grant must leave both aggregate and bundle descriptors unchanged when '
      + blockedDestination.field + ' is ' + blockedDestination.kind);
}

console.log('R525 Divine Barrier R182 audit passed: three exact 5v5 Grace roots enumerate 15 enemy-target candidates with the full five-living-ally recipient set; Oath/1v1 wrong scopes emit no candidates; explicit zero-layer readiness, atomic preflight, 20% synthetic grant and recipient-owner-turn expiry pass; Tier 1 envelope/effect primitive only, not a resolved combat outcome');
