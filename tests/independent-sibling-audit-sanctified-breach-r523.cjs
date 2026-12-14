'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const SourceEffects = api.effects;
const R187 = require('../data/nonultimate_advanced_resource_readiness_rules_research187.json');
const skillBook = require('../data/skill_book.json');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;

assert.equal(R187.researchId, 'SANCTIFIED-BREACH-POST-ACTION-ZERO-METER-READINESS-R187');
assert.deepEqual(R187.skills['Sanctified Breach'].resourceNames.slice().sort(), ['Grace', 'Zeal']);
assert.equal(R187.scope.pairRequirements.actionKind, 'support');
assert.equal(R187.scope.pairRequirements.effect, 'party_armor_penetration');
assert.equal(R187.scope.pairRequirements.buffRate, 0.10);
assert.equal(R187.scope.pairRequirements.durationFullTurns, 1);
assert.equal(R187.scope.pairRequirements.targetCount, 5);
assert.equal(R187.scope.pairRequirements.skillTokenCost, 3);
assert.equal(R187.scope.pairRequirements.before, 0);
assert.equal(R187.scope.pairRequirements.consumedBeforeGain, 0);
assert.equal(R187.scope.pairRequirements.after, 25);
assert.equal(R187.scope.pairRequirements.max, 100);

const identity = {
  scenarioId: 'r523-sanctified-breach-r187',
  initialStateCluster: 'r523-sanctified-breach-5v5-exact-party-support'
};
const rosterIds = [
  ...Array.from({ length: 5 }, (_, i) => `ally-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `enemy-${i + 1}`)
];

const configurations = [
  {
    actorId: 'ally-1',
    actorClass: 'Cleric',
    resourceName: 'Grace',
    resource: 0,
    exact: true,
    expectedRecipients: ['ally-1', 'ally-2', 'ally-3', 'ally-4', 'ally-5']
  },
  {
    actorId: 'enemy-1',
    actorClass: 'Saint',
    resourceName: 'Zeal',
    resource: 0,
    exact: true,
    expectedRecipients: ['enemy-1', 'enemy-2', 'enemy-3', 'enemy-4', 'enemy-5']
  },
  {
    actorId: 'ally-1',
    actorClass: 'Inquisitor',
    resourceName: 'Oath',
    resource: 0,
    exact: false,
    negative: 'wrong_resource'
  },
  {
    actorId: 'ally-1',
    actorClass: 'Cleric',
    resourceName: 'Grace',
    resource: 0,
    exact: false,
    negative: 'party_armor_pen_active'
  },
  {
    actorId: 'enemy-1',
    actorClass: 'Saint',
    resourceName: 'Grace',
    resource: 0,
    exact: false,
    negative: 'only_four_living_party_recipients'
  }
];

function makeRoster(config, variant) {
  return rosterIds.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === config.actorId;
    const isEnemy = side === 'enemy';
    const deadRecipient = config.negative === 'only_four_living_party_recipients'
      && side === 'enemy' && id === 'enemy-5';
    const activeBuffRecipient = config.negative === 'party_armor_pen_active'
      && side === 'ally' && id === 'ally-2';
    const unit = {
      id,
      side,
      class: actor ? config.actorClass : 'Paladin',
      position: Number(id.slice(-1)) + (variant % 2),
      alive: !deadRecipient,
      hp: deadRecipient ? 0 : 100 - (variant * 2) - (isEnemy ? index % 5 : 0),
      maxHP: 100,
      shield: 0,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: actor ? config.resourceName : 'Oath',
      resource: actor ? config.resource : 25,
      resourceMax: 100,
      stunTurns: 0,
      partyArmorPenBuff: activeBuffRecipient ? 0.10 : 0,
      partyArmorPenTurns: 0,
      partyArmorPenSkipNextOwnerEnd: false,
      partyArmorPenApplierId: activeBuffRecipient ? 'ally-1' : null,
      armorPenBuff: activeBuffRecipient ? 0.10 : 0
    };
    return unit;
  });
}

function makeManifests(roster, config, seed) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === config.actorId ? ['Sanctified Breach'] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R523 actor-bound inventory; class-kit membership is reference data and not an authenticated current loadout'
  }));
}

const rootSpecs = configurations.map((config, index) => {
  const seed = 52301 + index;
  const roster = makeRoster(config, index);
  return {
    seed,
    actorId: config.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: roster.filter(unit => unit.alive === true).map(unit => unit.id),
    offlineActorLoadoutManifests: makeManifests(roster, config, seed)
  };
});

const cluster = clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '5v5',
  rootSpecs
});
assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.summary.rootCount, 5);
assert.equal(cluster.summary.distinctSeedCount, 5);
assert.equal(cluster.summary.distinctDecisionStateCount, 5);
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.variationReport.actorIds.varied, true);
assert.equal(cluster.variationReport.actorSides.varied, true);
assert.equal(cluster.variationReport.advancedResources.varied, true);
assert.equal(cluster.variationReport.hitPoints.varied, true);

let exactSupportRoots = 0;
let exactRecipientChecks = 0;
let quarantinedRoots = 0;

for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configurations[index];
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  const support = receipt.legalActions.filter(row => row.skill.name === 'Sanctified Breach');
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === 'Sanctified Breach');

  if (config.exact) {
    assert.equal(support.length, 1);
    assert.ok(disposition);
    assert.equal(disposition.status, 'legal_candidates');
    assert.equal(disposition.legalActionCount, 1);
    assert.equal(disposition.targetCandidateCount, 1);

    const action = support[0];
    assert.equal(action.skill.kind, 'support');
    assert.equal(action.actorId, config.actorId);
    assert.equal(action.targetId, null);
    assert.deepEqual(action.targetIds, []);
    assert.equal(action.targetCount, 5);
    assert.equal(action.turnBonus, 1);
    assert.deepEqual(action.resourceTransition, {
      gain: 25,
      max: 100,
      consumeAtMax: false,
      gainOnlyIfAlive: true
    });
    assert.deepEqual(action.tokenTransition, {
      cost: 3,
      gain: 0,
      max: 100,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    });
    assert.equal(action.buffRate, 0.10);
    assert.equal(action.durationFullTurns, 1);
    assert.equal(action.expiryClock, 'recipient_owner_turn');
    assert.equal(action.legalityEvidence.availabilityGates.resourceReadiness.status, 'not_applicable');

    const coverage = action.legalityEvidence.targetCoverage;
    assert.deepEqual(coverage.evaluatedUnitIds.slice().sort(), rosterIds.slice().sort());
    assert.deepEqual(coverage.eligibleUnitIds.slice().sort(), config.expectedRecipients.slice().sort());
    assert.equal(coverage.excludedUnits.length, 5);
    assert.deepEqual(
      coverage.excludedUnits.map(row => row.unitId).sort(),
      (sideOf(config.expectedRecipients[0]) === 'ally'
        ? rosterIds.filter(id => id.startsWith('enemy-'))
        : rosterIds.filter(id => id.startsWith('ally-'))).sort()
    );
    assert.equal(action.legalityEvidence.targetCoverage.eligibleUnitIds.length, 5);
    exactSupportRoots += 1;
    exactRecipientChecks += coverage.eligibleUnitIds.length;
  } else {
    assert.equal(support.length, 0, 'negative R187 scope must not emit a support action');
    assert.ok(disposition, 'negative scope must retain an explicit skill disposition');
    assert.notEqual(disposition.status, 'legal_candidates');
    if (config.negative === 'wrong_resource') {
      assert.ok(['unknown_availability_gate', 'action_envelope_input_unknown'].includes(disposition.reasonCode));
      assert.ok(JSON.stringify(disposition).includes('Sanctified Breach') || disposition.skillName === 'Sanctified Breach');
    } else if (config.negative === 'party_armor_pen_active') {
      assert.equal(disposition.reasonCode, 'action_envelope_input_unknown');
      assert.ok(disposition.envelopeRejections.some(row =>
        row.unresolvedInputs.includes('partyArmorPenRefreshOrStackingState')));
    } else if (config.negative === 'only_four_living_party_recipients') {
      assert.equal(disposition.reasonCode, 'action_envelope_input_unknown');
      assert.ok(disposition.envelopeRejections.some(row =>
        row.unresolvedInputs.includes('completeLivingPartyRecipientSet')));
    }
    quarantinedRoots += 1;
  }
}

assert.equal(exactSupportRoots, 2);
assert.equal(exactRecipientChecks, 10);
assert.equal(quarantinedRoots, 3);

function sideOf(id) {
  return id.startsWith('ally-') ? 'ally' : 'enemy';
}

// The candidate audit above is a Tier-1 inventory check. Separately exercise
// the maintained native transition and recipient-owner-turn finalizer: a
// support grant is applied to all five living same-side members, each member
// owns its own expiry clock, and the applier's casting-action finalizer must
// not consume its newly granted full turn.
const breachClockRoster = [
  ...Array.from({ length: 5 }, (_, index) => {
    const unit = api.effects.makeCombatant({
      id: 'breach-ally-' + (index + 1),
      side: 'ally',
      maxHP: 100,
      hp: 100,
      class: index === 0 ? 'Cleric' : 'Paladin',
      tokens: 20,
      tokensMax: 100
    });
    unit.armorPenBuff = 0.03; // independent pre-existing contribution to preserve
    unit.dotOwnerStartTicksApplied = true;
    return unit;
  }),
  ...Array.from({ length: 5 }, (_, index) => {
    const unit = api.effects.makeCombatant({
      id: 'breach-enemy-' + (index + 1),
      side: 'enemy',
      maxHP: 100,
      hp: 100,
      class: 'Warrior',
      tokens: 20,
      tokensMax: 100
    });
    unit.dotOwnerStartTicksApplied = true;
    return unit;
  })
];
const breachTransition = api.nativeTransition.createNativeActionTransition();
const breachAction = {
  actorId: 'breach-ally-1',
  skill: { name: 'Sanctified Breach', kind: 'support', cost: 3, ultimate: false },
  targetId: null,
  targetIds: [],
  targetCount: 5,
  turnBonus: 1,
  resourceTransition: null,
  tokenTransition: {
    cost: 3,
    gain: 0,
    max: 100,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  },
  buffRate: 0.10,
  durationFullTurns: 1,
  expiryClock: 'recipient_owner_turn'
};
const breachTransitionResult = breachTransition(
  breachClockRoster,
  breachAction,
  { rng: new api.triggers.RandomStream(52323) }
);
const breachAfterState = breachTransitionResult.afterState;
const breachAfterById = new Map(breachAfterState.map(unit => [String(unit.id), unit]));
assert.equal(breachAfterById.get('breach-ally-1').tokens, 17,
  'the native support transition settles the canonical three-token cost');
for (let index = 1; index <= 5; index += 1) {
  const recipient = breachAfterById.get('breach-ally-' + index);
  assert.equal(recipient.partyArmorPenBuff, 0.10);
  assert.equal(recipient.partyArmorPenTurns, 1);
  assert.equal(recipient.partyArmorPenApplierId, 'breach-ally-1');
  assert.equal(recipient.armorPenBuff, 0.13,
    'party AP is additive to, and does not replace, a pre-existing armor-penetration contribution');
  assert.equal(recipient.partyArmorPenSkipNextOwnerEnd, index === 1,
    'only the caster skips the owner-end belonging to the casting action');
}
for (let index = 1; index <= 5; index += 1) {
  assert.equal(breachAfterById.get('breach-enemy-' + index).partyArmorPenBuff, 0,
    'the support transition does not cross the side partition');
}

const breachTurnLifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();
const applierCastingEnd = breachTurnLifecycle.finalizeActorTurn(breachAfterState, 'breach-ally-1');
const breachApplier = breachAfterById.get('breach-ally-1');
assert.equal(applierCastingEnd.finalized, true);
assert.equal(breachApplier.partyArmorPenTurns, 1);
assert.equal(breachApplier.partyArmorPenSkipNextOwnerEnd, false);
assert.equal(breachApplier.partyArmorPenBuff, 0.10);
assert.equal(breachApplier.armorPenBuff, 0.13,
  'the casting action owner-end consumes only the skip latch, not the newly applied full duration');

const unrelatedOwner = breachTurnLifecycle.finalizeActorTurn(breachAfterState, 'breach-enemy-1');
assert.equal(unrelatedOwner.finalized, true);
assert.equal(breachAfterById.get('breach-ally-2').partyArmorPenTurns, 1,
  'another combatant owner-end cannot consume a recipient-owned AP clock');

for (let index = 2; index <= 5; index += 1) {
  breachTurnLifecycle.finalizeActorTurn(breachAfterState, 'breach-ally-' + index);
  const recipient = breachAfterById.get('breach-ally-' + index);
  assert.equal(recipient.partyArmorPenTurns, 0,
    'each non-applier recipient expires its grant at the end of its own first full turn');
  assert.equal(recipient.partyArmorPenBuff, 0);
  assert.equal(recipient.partyArmorPenApplierId, null);
  assert.equal(recipient.partyArmorPenSkipNextOwnerEnd, false);
  assert.equal(recipient.armorPenBuff, 0.03,
    'expiry subtracts exactly the party contribution and preserves the pre-existing contribution');
}

breachApplier.dotOwnerStartTicksApplied = true; // its next owner-start phase has completed
breachTurnLifecycle.finalizeActorTurn(breachAfterState, 'breach-ally-1');
assert.equal(breachApplier.partyArmorPenTurns, 0);
assert.equal(breachApplier.partyArmorPenBuff, 0);
assert.equal(breachApplier.partyArmorPenApplierId, null);
assert.equal(breachApplier.armorPenBuff, 0.03,
  "the applier's full duration expires only at its next owner-turn end");

const preActiveBreachRoster = structuredClone(breachClockRoster);
preActiveBreachRoster[1].partyArmorPenBuff = 0.05;
preActiveBreachRoster[1].partyArmorPenTurns = 1;
preActiveBreachRoster[1].partyArmorPenApplierId = 'other-applier';
preActiveBreachRoster[1].armorPenBuff = 0.05;
const preActiveBreachSnapshot = structuredClone(preActiveBreachRoster);
assert.throws(
  () => breachTransition(preActiveBreachRoster, breachAction,
    { rng: new api.triggers.RandomStream(52324) }),
  error => error && error.code === 'STRATEGY_PARTY_AP_STACKING_UNRESOLVED',
  'the actual native support resolver refuses a second grant while any party recipient remains active'
);
assert.deepEqual(preActiveBreachRoster, preActiveBreachSnapshot,
  'the native transition isolates the caller roster when a refresh is rejected');

// Exercise the party-AP primitive directly as well: the first recipient is
// eligible, the second already has an active contribution. All recipients
// must be preflighted before any grant is applied.
const directAtomicBreachRoster = structuredClone(breachClockRoster);
directAtomicBreachRoster[1].partyArmorPenBuff = 0.05;
directAtomicBreachRoster[1].partyArmorPenTurns = 1;
directAtomicBreachRoster[1].partyArmorPenApplierId = 'other-applier';
directAtomicBreachRoster[1].armorPenBuff = 0.05;
const directAtomicBreachSnapshot = structuredClone(directAtomicBreachRoster);
assert.throws(
  () => api.effects.partyArmorPenetration(
    directAtomicBreachRoster.filter(unit => unit.side === 'ally'),
    0.10,
    1,
    { appliedById: 'breach-ally-1' }
  ),
  error => error && error.code === 'STRATEGY_PARTY_AP_STACKING_UNRESOLVED',
  'the shared party-AP primitive rejects a refresh before mutating any recipient'
);
assert.deepEqual(directAtomicBreachRoster, directAtomicBreachSnapshot,
  'partyArmorPenetration completes its validation pass before its mutation pass');


const readOnlyBreachRoster = structuredClone(breachClockRoster);
const readOnlyFirst = readOnlyBreachRoster[0];
const readOnlyLater = readOnlyBreachRoster[1];
Object.defineProperty(readOnlyLater, 'partyArmorPenTurns', {
  value: 0, enumerable: true, configurable: false, writable: false
});
const readOnlyBreachSnapshot = structuredClone(readOnlyBreachRoster);
assert.throws(
  () => api.effects.partyArmorPenetration(
    readOnlyBreachRoster.filter(unit => unit.side === 'ally'),
    0.10,
    1,
    { appliedById: 'breach-ally-1' }
  ),
  error => error && error.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
    && error.unitId === 'breach-ally-2' && error.field === 'partyArmorPenTurns'
);
assert.deepEqual(readOnlyBreachRoster, readOnlyBreachSnapshot);
assert.equal(readOnlyFirst.partyArmorPenBuff, 0);
assert.equal(readOnlyFirst.partyArmorPenTurns, 0);
assert.equal(readOnlyLater.partyArmorPenTurns, 0);
assert.equal(Object.getOwnPropertyDescriptor(readOnlyLater, 'partyArmorPenTurns').writable, false);

const getterBreachRoster = structuredClone(breachClockRoster);
let partyApGetterCalls = 0;
Object.defineProperty(getterBreachRoster[1], 'partyArmorPenBuff', {
  get() { partyApGetterCalls += 1; return 0; },
  configurable: true,
  enumerable: true
});
assert.throws(
  () => api.effects.partyArmorPenetration(
    getterBreachRoster.filter(unit => unit.side === 'ally'),
    0.10,
    1,
    { appliedById: 'breach-ally-1' }
  ),
  error => error && error.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
    && error.unitId === 'breach-ally-2' && error.field === 'partyArmorPenBuff'
);
assert.equal(partyApGetterCalls, 0);
assert.equal(getterBreachRoster[0].partyArmorPenBuff, 0);
assert.equal(getterBreachRoster[0].partyArmorPenTurns, 0);
assert.equal(getterBreachRoster[1].partyArmorPenTurns, 0);

const idAccessorBreachRoster = structuredClone(breachClockRoster);
const partyApState = unit => ({
  armorPenBuff: unit.armorPenBuff,
  partyArmorPenBuff: unit.partyArmorPenBuff,
  partyArmorPenTurns: unit.partyArmorPenTurns,
  partyArmorPenApplierId: unit.partyArmorPenApplierId,
  partyArmorPenSkipNextOwnerEnd: unit.partyArmorPenSkipNextOwnerEnd
});
const idAccessorFirstBefore = partyApState(idAccessorBreachRoster[0]);
const idAccessorLaterBefore = partyApState(idAccessorBreachRoster[1]);
let recipientIdGetterCalls = 0;
Object.defineProperty(idAccessorBreachRoster[1], 'id', {
  get() { recipientIdGetterCalls += 1; throw new Error('recipient id getter must not execute'); },
  configurable: true,
  enumerable: true
});
assert.throws(
  () => api.effects.partyArmorPenetration(
    idAccessorBreachRoster.filter(unit => unit.side === 'ally'),
    0.10,
    1,
    { appliedById: 'breach-ally-1' }
  ),
  error => error && error.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
    && error.unitId === 'unknown' && error.field === 'id' && error.reason === 'accessor'
);
assert.equal(recipientIdGetterCalls, 0,
  'party armor penetration inspects recipient identity descriptors without invoking accessors');
assert.deepEqual(partyApState(idAccessorBreachRoster[0]), idAccessorFirstBefore,
  'an accessor-backed later recipient ID rejects the complete batch before the first write');
assert.deepEqual(partyApState(idAccessorBreachRoster[1]), idAccessorLaterBefore);

const proxyIdTarget = structuredClone(breachClockRoster[0]);
let proxyIdGetCalls = 0;
const proxyIdRecipient = new Proxy(proxyIdTarget, {
  get(target, property, receiver) {
    if (property === 'id') proxyIdGetCalls += 1;
    return Reflect.get(target, property, receiver);
  }
});
const proxyIdResult = api.effects.partyArmorPenetration(
  [proxyIdRecipient],
  0.10,
  1,
  { appliedById: 'breach-ally-1' }
);
assert.deepEqual(proxyIdResult.targets, ['breach-ally-1'],
  'the committed result uses the normalized preflight identity snapshot');
assert.equal(proxyIdGetCalls, 0,
  'the write and result projection never re-read recipient IDs through Proxy get traps');
assert.equal(proxyIdTarget.partyArmorPenBuff, 0.10);
assert.equal(proxyIdTarget.partyArmorPenTurns, 1);

// Reflection of a later Party AP field can re-enter and change a field
// that was already read. The expiry plan must reject the stale source snapshot
// rather than capture the changed value as a new write baseline.
const reentrantApExpiry = api.effects.makeCombatant({
  id: 'breach-expiry-reentrant',
  side: 'ally',
  maxHP: 100,
  hp: 100,
  poisonTurns: 2,
  burnTurns: 2
});
reentrantApExpiry.dotOwnerStartTicksApplied = true;
reentrantApExpiry.burnDamagePenaltyActive = true;
reentrantApExpiry.burnActionPending = true;
reentrantApExpiry.oathShieldCooldown = 2;
reentrantApExpiry.armorPenBuff = 0.13;
reentrantApExpiry.partyArmorPenBuff = 0.10;
reentrantApExpiry.partyArmorPenTurns = 1;
reentrantApExpiry.partyArmorPenApplierId = 'breach-expiry-applier';
const reentrantApExpiryBefore = structuredClone(reentrantApExpiry);
let reentrantApExpiryMutation = false;
const reentrantApExpiryProxy = new Proxy(reentrantApExpiry, {
  getOwnPropertyDescriptor(target, property) {
    if (property === 'armorPenBuff' && !reentrantApExpiryMutation) {
      reentrantApExpiryMutation = true;
      target.partyArmorPenTurns = 2;
    }
    return Reflect.getOwnPropertyDescriptor(target, property);
  }
});
assert.throws(
  () => SourceEffects.advanceOwnerTurn(reentrantApExpiryProxy),
  error => error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
    && error.unitId === 'breach-expiry-reentrant'
    && error.field === 'partyArmorPenTurns'
    && error.reason === 'destination_changed_after_preflight',
  'a later field reflection trap must not replace an earlier Party AP source snapshot'
);
assert.equal(reentrantApExpiryMutation, true);
const reentrantApExpiryExpected = structuredClone(reentrantApExpiryBefore);
reentrantApExpiryExpected.partyArmorPenTurns = 2;
assert.deepEqual(reentrantApExpiry, reentrantApExpiryExpected,
  'a changed Party AP clock is preserved and no other owner-turn state is partially advanced');

// A destination-validation reflection trap can run after the complete
// source snapshot has already passed validation. The second staged destination
// is armorPenBuff: mutate the earlier Party AP clock from its descriptor trap.
// The final source recheck must reject before any staged write or owner-turn
// mutation overwrites that changed value.
const destinationReentrantApExpiry = api.effects.makeCombatant({
  id: 'breach-expiry-destination-reentrant',
  side: 'ally',
  maxHP: 100,
  hp: 100,
  poisonTurns: 2,
  burnTurns: 2
});
destinationReentrantApExpiry.dotOwnerStartTicksApplied = true;
destinationReentrantApExpiry.burnDamagePenaltyActive = true;
destinationReentrantApExpiry.burnActionPending = true;
destinationReentrantApExpiry.oathShieldCooldown = 2;
destinationReentrantApExpiry.armorPenBuff = 0.13;
destinationReentrantApExpiry.partyArmorPenBuff = 0.10;
destinationReentrantApExpiry.partyArmorPenTurns = 1;
destinationReentrantApExpiry.partyArmorPenApplierId = 'breach-expiry-applier';
const destinationReentrantApExpiryBefore = structuredClone(destinationReentrantApExpiry);
let armorPenBuffDescriptorReads = 0;
let destinationValidationMutation = false;
const destinationReentrantApExpiryProxy = new Proxy(destinationReentrantApExpiry, {
  getOwnPropertyDescriptor(target, property) {
    if (property === 'armorPenBuff') {
      armorPenBuffDescriptorReads += 1;
      if (armorPenBuffDescriptorReads === 5 && !destinationValidationMutation) {
        destinationValidationMutation = true;
        target.partyArmorPenTurns = 2;
      }
    }
    return Reflect.getOwnPropertyDescriptor(target, property);
  }
});
assert.throws(
  () => SourceEffects.advanceOwnerTurn(destinationReentrantApExpiryProxy),
  error => error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
    && error.unitId === 'breach-expiry-destination-reentrant'
    && error.field === 'partyArmorPenTurns'
    && error.reason === 'destination_changed_after_preflight',
  'a later destination-validation trap must not let a stale earlier Party AP write commit'
);
assert.equal(armorPenBuffDescriptorReads, 5,
  'the mutation must occur during the second staged destination validation');
assert.equal(destinationValidationMutation, true);
const destinationReentrantExpected = structuredClone(destinationReentrantApExpiryBefore);
destinationReentrantExpected.partyArmorPenTurns = 2;
assert.deepEqual(destinationReentrantApExpiry, destinationReentrantExpected,
  'the newer Party AP clock is preserved and no other owner-turn state is partially advanced');

// Party AP expiry also owns a coupled set of recipient fields. Reject a
// read-only later write before Poison, cooldown, DoT or any other owner-turn
// state has advanced.
const readOnlyApExpiry = api.effects.makeCombatant({
  id: 'breach-expiry-read-only',
  side: 'ally',
  maxHP: 100,
  hp: 100,
  poisonTurns: 2,
  burnTurns: 2
});
readOnlyApExpiry.dotOwnerStartTicksApplied = true;
readOnlyApExpiry.burnDamagePenaltyActive = true;
readOnlyApExpiry.burnActionPending = true;
readOnlyApExpiry.oathShieldCooldown = 2;
readOnlyApExpiry.armorPenBuff = 0.13;
readOnlyApExpiry.partyArmorPenBuff = 0.10;
readOnlyApExpiry.partyArmorPenTurns = 1;
readOnlyApExpiry.partyArmorPenApplierId = 'breach-expiry-applier';
Object.defineProperty(readOnlyApExpiry, 'partyArmorPenBuff', {
  value: 0.10, enumerable: true, configurable: false, writable: false
});
const readOnlyApExpiryBefore = structuredClone(readOnlyApExpiry);
assert.throws(
  () => api.effects.advanceOwnerTurn(readOnlyApExpiry),
  error => error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
    && error.unitId === 'breach-expiry-read-only'
    && error.field === 'partyArmorPenBuff',
  'owner-turn expiry must preflight all AP destinations before any owner-turn mutation'
);
assert.deepEqual(readOnlyApExpiry, readOnlyApExpiryBefore,
  'rejected AP expiry must leave DoT, cooldown and AP state unchanged');
assert.equal(Object.getOwnPropertyDescriptor(readOnlyApExpiry, 'partyArmorPenBuff').writable, false);

const accessorApExpiry = api.effects.makeCombatant({
  id: 'breach-expiry-accessor',
  side: 'ally',
  maxHP: 100,
  hp: 100,
  burnTurns: 2
});
accessorApExpiry.dotOwnerStartTicksApplied = true;
accessorApExpiry.burnDamagePenaltyActive = true;
accessorApExpiry.partyArmorPenBuff = 0.10;
accessorApExpiry.partyArmorPenTurns = 1;
accessorApExpiry.partyArmorPenApplierId = 'breach-expiry-applier';
const accessorApExpiryBefore = structuredClone(accessorApExpiry);
let expiryClockGetterCalls = 0;
const expiryClockGetter = () => { expiryClockGetterCalls += 1; return 1; };
Object.defineProperty(accessorApExpiry, 'partyArmorPenTurns', {
  enumerable: true,
  configurable: true,
  get: expiryClockGetter
});
assert.throws(
  () => api.effects.advanceOwnerTurn(accessorApExpiry),
  error => error?.code === 'STRATEGY_PARTY_AP_STATE_INVALID'
    && error.unitId === 'breach-expiry-accessor'
    && error.field === 'partyArmorPenTurns',
  'an accessor-backed expiry clock must reject before any owner-turn mutation'
);
assert.equal(expiryClockGetterCalls, 0);
const accessorApExpiryAfter = Object.fromEntries(Object.keys(accessorApExpiry)
  .filter(key => key !== 'partyArmorPenTurns')
  .map(key => [key, accessorApExpiry[key]]));
const accessorApExpiryBeforeComparable = Object.fromEntries(Object.entries(accessorApExpiryBefore)
  .filter(([key]) => key !== 'partyArmorPenTurns'));
assert.deepEqual(accessorApExpiryAfter, accessorApExpiryBeforeComparable,
  'an accessor-backed expiry clock must leave DoT and AP state unchanged');
assert.equal(Object.getOwnPropertyDescriptor(accessorApExpiry, 'partyArmorPenTurns').get,
  expiryClockGetter, 'the getter descriptor remains intact');
assert.equal(expiryClockGetterCalls, 0,
  'the zero-getter assertion must remain true after the state comparison');

console.log('R523 Sanctified Breach R187 audit and R443 recipient-owner-turn transition contract passed: two exact 5v5 Grace/Zeal roots reproduce one count-only support action each with five living same-side recipients; wrong resource, active party-AP stacking and partial party cases remain quarantined; Tier 1 only');
