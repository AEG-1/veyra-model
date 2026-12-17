'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

// The modular source helper uses the repository root-relative module resolver.
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const { makeCombatant, applyAegisProtection } = require('../src/core/effects.js');
const { listAegisRecipientSets } = require('../src/actions/aegis_recipient_sets_shared.js');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const skillBook = require('../data/skill_book.json');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const clusterFactory = provider.rootClusterReceiptFactory;

const AEGIS = 'Aegis Intervention';
const identity = {
  scenarioId: 'r524-aegis-intervention-r448',
  initialStateCluster: 'r524-r448-recipient-set-cross-product'
};
const rosterIds = [
  ...Array.from({ length: 5 }, (_, i) => `ally-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `enemy-${i + 1}`)
];

assert.equal(skillBook.skills[AEGIS].kind, 'atk');
assert.equal(skillBook.skills[AEGIS].cost, 6);
assert.ok(skillBook.kits.Paladin.includes(AEGIS));
assert.deepEqual(R182.skills[AEGIS].resourceNames, ['Oath']);
assert.equal(R182.skills[AEGIS].fiveV5ActionPairs, 30);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});

const configurations = [
  {
    actorId: 'ally-1',
    side: 'ally',
    resourceName: 'Oath',
    resource: 0,
    protectionCase: 'none',
    expectedCandidateCount: 50,
    expectedRecipientCount: 4,
    exact: true
  },
  {
    actorId: 'ally-1',
    side: 'ally',
    resourceName: 'Oath',
    resource: 0,
    protectionCase: 'same_protector_active',
    expectedCandidateCount: 50,
    expectedRecipientCount: 4,
    exact: true
  },
  {
    actorId: 'ally-1',
    side: 'ally',
    resourceName: 'Oath',
    resource: 0,
    protectionCase: 'foreign_protector_active',
    expectedCandidateCount: 30,
    expectedRecipientCount: 3,
    exact: true
  },
  {
    actorId: 'enemy-1',
    side: 'enemy',
    resourceName: 'Oath',
    resource: 0,
    protectionCase: 'none',
    expectedCandidateCount: 50,
    expectedRecipientCount: 4,
    exact: true
  },
  {
    actorId: 'ally-1',
    side: 'ally',
    resourceName: 'Rage',
    resource: 0,
    protectionCase: 'none',
    expectedCandidateCount: 0,
    expectedTargetSetCandidateCount: 50,
    expectedRecipientCount: 4,
    exact: false
  }
];

function makeRoster(config, variant) {
  return rosterIds.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === config.actorId;
    const unit = {
      id,
      side,
      class: 'Paladin',
      position: Number(id.slice(-1)) + (variant % 2),
      alive: true,
      hp: 100 - variant * 2 - (side === 'enemy' ? index % 5 : 0),
      maxHP: 100,
      slotVacant: false,
      shield: (variant + index) % 3,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: actor ? config.resourceName : 'Oath',
      resource: actor ? config.resource : 25,
      resourceMax: 100,
      stunTurns: 0,
      aegisProtections: []
    };
    if (config.protectionCase === 'same_protector_active'
        && id === 'ally-2') {
      unit.aegisProtections = [{
        protectorId: 'ally-1',
        actionsRemaining: 1,
        sacredOathExtended: false,
        source: AEGIS
      }];
    }
    if (config.protectionCase === 'foreign_protector_active'
        && id === 'ally-2') {
      unit.aegisProtections = [{
        protectorId: 'ally-3',
        actionsRemaining: 1,
        sacredOathExtended: false,
        source: AEGIS
      }];
    }
    return unit;
  });
}

function assertAegisLedgerFailure(roster, actor, label) {
  assert.throws(
    () => listAegisRecipientSets(roster, actor),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID',
    label
  );
}

// R448 must distinguish a known empty protection ledger from unknown state.
// Validate every non-vacant roster record, not only the eventual recipient
// subset, so a partial roster cannot silently shrink the legal cross-product.
{
  const roster = makeRoster(configurations[0], 0);
  const actor = roster.find(unit => unit.id === 'ally-1');
  const expected = listAegisRecipientSets(roster, actor);
  assert.equal(expected.length, 10);
  assert.deepEqual(expected.slice(0, 4), [['ally-2'], ['ally-3'], ['ally-4'], ['ally-5']]);
  assert.ok(roster.every(unit => Object.prototype.hasOwnProperty.call(unit, 'aegisProtections')
    && Array.isArray(unit.aegisProtections)),
  'explicit-empty raw fixture ledgers are known empty state');

  const missing = makeRoster(configurations[0], 0);
  const missingActor = missing.find(unit => unit.id === 'ally-1');
  delete missing.find(unit => unit.id === 'ally-2').aegisProtections;
  assertAegisLedgerFailure(missing, missingActor, 'a missing Aegis ledger must not become an empty ledger');

  const nullLedger = makeRoster(configurations[0], 0);
  const nullActor = nullLedger.find(unit => unit.id === 'ally-1');
  nullLedger.find(unit => unit.id === 'ally-2').aegisProtections = null;
  assertAegisLedgerFailure(nullLedger, nullActor, 'a null Aegis ledger must not become an empty ledger');

  const inherited = makeRoster(configurations[0], 0);
  const inheritedActor = inherited.find(unit => unit.id === 'ally-1');
  const prior = inherited.find(unit => unit.id === 'ally-2');
  const inheritedUnit = Object.create({ aegisProtections: [] });
  for (const [key, value] of Object.entries(prior)) {
    if (key !== 'aegisProtections') inheritedUnit[key] = value;
  }
  inherited[inherited.indexOf(prior)] = inheritedUnit;
  assertAegisLedgerFailure(inherited, inheritedActor,
    'an inherited Aegis ledger must not be trusted as same-response state');

  const inheritedAccessor = makeRoster(configurations[0], 0);
  const inheritedAccessorActor = inheritedAccessor.find(unit => unit.id === 'ally-1');
  const inheritedPrior = inheritedAccessor.find(unit => unit.id === 'ally-2');
  let inheritedGetterCalls = 0;
  const inheritedAccessorUnit = Object.create(Object.defineProperty({}, 'aegisProtections', {
    get() { inheritedGetterCalls += 1; return []; }
  }));
  for (const [key, value] of Object.entries(inheritedPrior)) {
    if (key !== 'aegisProtections') inheritedAccessorUnit[key] = value;
  }
  inheritedAccessor[inheritedAccessor.indexOf(inheritedPrior)] = inheritedAccessorUnit;
  assertAegisLedgerFailure(inheritedAccessor, inheritedAccessorActor,
    'an inherited Aegis accessor must not be trusted as same-response state');
  assert.equal(inheritedGetterCalls, 0, 'inherited Aegis getters must never execute during candidate enumeration');

  const ownAccessor = makeRoster(configurations[0], 0);
  const ownAccessorActor = ownAccessor.find(unit => unit.id === 'ally-1');
  const ownAccessorUnit = ownAccessor.find(unit => unit.id === 'ally-2');
  let ownGetterCalls = 0;
  Object.defineProperty(ownAccessorUnit, 'aegisProtections', {
    configurable: true,
    enumerable: true,
    get() { ownGetterCalls += 1; return []; }
  });
  assertAegisLedgerFailure(ownAccessor, ownAccessorActor,
    'an own Aegis accessor must not masquerade as a data-property ledger');
  assert.equal(ownGetterCalls, 0, 'own Aegis getters must never execute during candidate enumeration');

  const missingActorLedger = makeRoster(configurations[0], 0);
  const actorWithMissingLedger = missingActorLedger.find(unit => unit.id === 'ally-1');
  delete actorWithMissingLedger.aegisProtections;
  assertAegisLedgerFailure(missingActorLedger, actorWithMissingLedger,
    'the actor ledger must also be explicit even though the actor is not a recipient');

  const missingDeadLedger = makeRoster(configurations[0], 0);
  const missingDeadActor = missingDeadLedger.find(unit => unit.id === 'ally-1');
  const deadUnit = missingDeadLedger.find(unit => unit.id === 'ally-5');
  deadUnit.alive = false;
  deadUnit.hp = 0;
  delete deadUnit.aegisProtections;
  assertAegisLedgerFailure(missingDeadLedger, missingDeadActor,
    'a dead but non-vacant roster entry still requires explicit ledger knownness');

  const vacantWithoutLedger = makeRoster(configurations[0], 0);
  const vacantActor = vacantWithoutLedger.find(unit => unit.id === 'ally-1');
  const vacantUnit = vacantWithoutLedger.find(unit => unit.id === 'ally-5');
  vacantUnit.slotVacant = true;
  delete vacantUnit.alive;
  delete vacantUnit.hp;
  delete vacantUnit.aegisProtections;
  assert.equal(listAegisRecipientSets(vacantWithoutLedger, vacantActor).length, 6,
    'a vacant initiative slot is not a combatant and does not require an Aegis ledger');

  const nonArray = makeRoster(configurations[0], 0);
  const nonArrayActor = nonArray.find(unit => unit.id === 'ally-1');
  nonArray.find(unit => unit.id === 'ally-2').aegisProtections = {};
  assertAegisLedgerFailure(nonArray, nonArrayActor,
    'a non-array Aegis ledger must not be interpreted as an empty ledger');

  const malformedLink = makeRoster(configurations[0], 0);
  const malformedActor = malformedLink.find(unit => unit.id === 'ally-1');
  malformedLink.find(unit => unit.id === 'ally-2').aegisProtections = [{
    protectorId: 'ally-3',
    actionsRemaining: 3,
    sacredOathExtended: false,
    source: AEGIS
  }];
  assertAegisLedgerFailure(malformedLink, malformedActor,
    'a malformed Aegis protection link must fail candidate enumeration');
}

// The trusted offline simulator constructor turns its default into an own,
// explicit [] ledger. Keep this path usable for Tier-1 R557/R501 synthetic roots.
{
  const simulatorRoster = [
    makeCombatant({ id: 'sim-actor', side: 'ally', maxHP: 100 }),
    makeCombatant({ id: 'sim-ally-2', side: 'ally', maxHP: 100 }),
    makeCombatant({ id: 'sim-ally-3', side: 'ally', maxHP: 100 }),
    makeCombatant({ id: 'sim-enemy', side: 'enemy', maxHP: 100 })
  ];
  assert.ok(simulatorRoster.every(unit =>
    Object.prototype.hasOwnProperty.call(unit, 'aegisProtections')
    && Array.isArray(unit.aegisProtections) && unit.aegisProtections.length === 0
    && Object.prototype.hasOwnProperty.call(unit, 'slotVacant')
    && unit.slotVacant === false),
  'Effects.makeCombatant must emit explicit own empty-Aegis and non-vacant slot state');
  assert.deepEqual(
    listAegisRecipientSets(simulatorRoster, simulatorRoster[0]),
    [['sim-ally-2'], ['sim-ally-3'], ['sim-ally-2', 'sim-ally-3']]
  );
}

// Existing lifecycle semantics remain exact: own-empty/same-protector links
// remain eligible, while an active foreign protector excludes that recipient.
{
  const sameProtectorRoster = makeRoster(configurations[1], 0);
  const sameProtectorActor = sameProtectorRoster.find(unit => unit.id === 'ally-1');
  const sameProtectorSets = listAegisRecipientSets(sameProtectorRoster, sameProtectorActor);
  assert.equal(sameProtectorSets.length, 10);
  assert.equal(sameProtectorSets.some(ids => ids.includes('ally-2')), true,
    'an active same-protector refresh remains a legal recipient');

  const foreignProtectorRoster = makeRoster(configurations[2], 0);
  const foreignProtectorActor = foreignProtectorRoster.find(unit => unit.id === 'ally-1');
  const foreignProtectorSets = listAegisRecipientSets(foreignProtectorRoster, foreignProtectorActor);
  assert.equal(foreignProtectorSets.length, 6);
  assert.equal(foreignProtectorSets.some(ids => ids.includes('ally-2')), false,
    'an active foreign protector remains excluded');
}

function makeManifests(roster, seed, actorId) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === actorId ? [AEGIS] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R524 Paladin actor-bound skill subset; class-kit membership is reference data and not an authenticated game loadout'
  }));
}

function living(unit) {
  return unit && unit.slotVacant !== true
    && unit.alive === true && typeof unit.hp === 'number'
    && Number.isFinite(unit.hp) && unit.hp > 0;
}

// Independent oracle: enumerate every living enemy target crossed with each
// one- or two-member same-side recipient subset that has no active foreign
// protector. Do not call R448's production helper here.
function independentlyExpectedAegisPairs(roster, actor) {
  const eligibleRecipients = roster.filter(unit =>
    living(unit)
    && unit.side === actor.side
    && String(unit.id) !== String(actor.id)
    && Array.isArray(unit.aegisProtections)
    && unit.aegisProtections.every(link =>
      Number.isInteger(link.actionsRemaining)
      && link.actionsRemaining >= 0
      && link.actionsRemaining <= 2
      && typeof link.sacredOathExtended === 'boolean'
      && link.actionsRemaining <= (link.sacredOathExtended ? 2 : 1)
      && String(link.protectorId) !== ''
      && (link.actionsRemaining === 0 || String(link.protectorId) === String(actor.id))
    )
  ).map(unit => String(unit.id)).sort();

  const recipientSets = eligibleRecipients.map(id => [id]);
  for (let i = 0; i < eligibleRecipients.length; i += 1) {
    for (let j = i + 1; j < eligibleRecipients.length; j += 1) {
      recipientSets.push([eligibleRecipients[i], eligibleRecipients[j]]);
    }
  }
  const enemies = roster.filter(unit => living(unit) && unit.side !== actor.side)
    .map(unit => String(unit.id)).sort();
  return {
    enemies,
    eligibleRecipients,
    recipientSets,
    signatures: new Set(enemies.flatMap(enemyId => recipientSets.map(ids =>
      `${enemyId}::${ids.slice().sort().join('|')}`)))
  };
}

function actionSignature(action) {
  const recipientIds = action?.riderOutcomes?.aegisProtection?.recipientIds;
  if (!Array.isArray(recipientIds)) return null;
  return `${String(action.targetId)}::${recipientIds.map(String).sort().join('|')}`;
}

function compareAegisCandidates(actions, expectedSignatures) {
  const counts = new Map();
  for (const action of actions) {
    const signature = actionSignature(action);
    if (signature == null) {
      counts.set('!invalid-aegis-recipient-envelope!', (counts.get('!invalid-aegis-recipient-envelope!') || 0) + 1);
    } else {
      counts.set(signature, (counts.get(signature) || 0) + 1);
    }
  }
  const missing = [...expectedSignatures].filter(key => !counts.has(key));
  const extra = [...counts.keys()].filter(key => !expectedSignatures.has(key));
  const duplicate = [...counts.entries()].filter(([, count]) => count > 1)
    .map(([key]) => key);
  return { missing, extra, duplicate, counts };
}

const rootSpecs = configurations.map((config, index) => {
  const seed = 52401 + index;
  const roster = makeRoster(config, index);
  return {
    seed,
    actorId: config.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: index % 2 === 0 ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: roster.filter(unit => unit.alive === true).map(unit => unit.id),
    offlineActorLoadoutManifests: makeManifests(roster, seed, config.actorId)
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
assert.equal(cluster.variationReport.positions.varied, true);
assert.equal(cluster.variationReport.hitPoints.varied, true);
assert.equal(cluster.variationReport.shields.varied, true);

let exactCandidateCount = 0;
let exactRecipientSetCount = 0;
let foreignProtectedRecipientExcluded = false;
const positiveRoots = [];

for (let index = 0; index < cluster.roots.length; index += 1) {
  const config = configurations[index];
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  const actor = spec.roster.find(unit => String(unit.id) === String(spec.actorId));
  const expected = independentlyExpectedAegisPairs(spec.roster, actor);
  const actions = receipt.legalActions.filter(row => row.skill.name === AEGIS);
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === AEGIS);

  if (!config.exact) {
    assert.equal(actions.length, 0);
    assert.ok(disposition);
    assert.notEqual(disposition.status, 'legal_candidates');
    assert.ok(['unknown_availability_gate', 'action_envelope_input_unknown'].includes(disposition.reasonCode));
    assert.equal(expected.signatures.size, config.expectedTargetSetCandidateCount);
    continue;
  }

  assert.ok(disposition);
  assert.equal(disposition.status, 'legal_candidates');
  assert.equal(disposition.legalActionCount, config.expectedCandidateCount);
  assert.equal(disposition.targetCandidateCount, config.expectedCandidateCount);
  assert.equal(actions.length, config.expectedCandidateCount);
  assert.equal(expected.eligibleRecipients.length, config.expectedRecipientCount);
  assert.equal(expected.signatures.size, config.expectedCandidateCount);

  const comparison = compareAegisCandidates(actions, expected.signatures);
  assert.deepEqual(comparison.missing, []);
  assert.deepEqual(comparison.extra, []);
  assert.deepEqual(comparison.duplicate, []);
  assert.equal(comparison.counts.size, config.expectedCandidateCount);

  for (const action of actions) {
    const signature = actionSignature(action);
    assert.ok(signature && expected.signatures.has(signature));
    assert.ok(expected.enemies.includes(String(action.targetId)));
    assert.deepEqual(action.targetIds, []);
    assert.ok(Array.isArray(action.riderOutcomes.aegisProtection.recipientIds));
    assert.equal(action.riderOutcomes.aegisProtection.recipientIds.length >= 1, true);
    assert.equal(action.riderOutcomes.aegisProtection.recipientIds.length <= 2, true);
    assert.deepEqual(action.riderOutcomes.aegisProtection.recipientIds,
      action.riderOutcomes.aegisProtection.recipientIds.slice().sort());
    assert.equal(action.turnBonus, 1);
    assert.equal(action.tokenTransition.cost, 6);
    assert.deepEqual(action.resourceTransition, {
      gain: 25,
      max: 100,
      consumeAtMax: false,
      gainOnlyIfAlive: true
    });
    assert.equal(action.procCatalogComplete, true);
    assert.deepEqual(action.procConfig, []);
    assert.equal(action.legalityEvidence.availabilityGates.resourceReadiness.status, 'not_applicable');
    assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(), expected.enemies);
    assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length, 10);
  }

  if (config.protectionCase === 'foreign_protector_active') {
    assert.equal(actions.every(action =>
      !action.riderOutcomes.aegisProtection.recipientIds.includes('ally-2')), true);
    foreignProtectedRecipientExcluded = true;
  }
  if (config.protectionCase === 'same_protector_active') {
    assert.equal(actions.some(action =>
      action.riderOutcomes.aegisProtection.recipientIds.includes('ally-2')), true);
  }
  exactCandidateCount += actions.length;
  exactRecipientSetCount += expected.recipientSets.length;
  positiveRoots.push({ receipt, roster: spec.roster, actor, expected, config });
}

assert.equal(exactCandidateCount, 180);
assert.equal(exactRecipientSetCount, 36);
assert.equal(foreignProtectedRecipientExcluded, true);
assert.equal(positiveRoots.length, 4);

// Fail-closed canaries against the independently reconstructed candidate set.
const base = positiveRoots[0];
const firstAction = base.receipt.legalActions.find(row => row.skill.name === AEGIS);
assert.ok(firstAction);

const missingCanary = structuredClone(base.receipt.legalActions).slice(1);
const missingResult = compareAegisCandidates(missingCanary.filter(row => row.skill.name === AEGIS),
  base.expected.signatures);
assert.equal(missingResult.missing.length, 1);
assert.equal(missingResult.extra.length, 0);
assert.equal(missingResult.duplicate.length, 0);

const duplicateCanary = structuredClone(base.receipt.legalActions);
duplicateCanary.push(structuredClone(firstAction));
const duplicateResult = compareAegisCandidates(duplicateCanary.filter(row => row.skill.name === AEGIS),
  base.expected.signatures);
assert.equal(duplicateResult.missing.length, 0);
assert.equal(duplicateResult.extra.length, 0);
assert.equal(duplicateResult.duplicate.length, 1);

const extraCanary = structuredClone(base.receipt.legalActions);
const extra = structuredClone(firstAction);
extra.riderOutcomes.aegisProtection.recipientIds = ['ally-2', 'ally-3', 'ally-4'];
extraCanary.push(extra);
const extraResult = compareAegisCandidates(extraCanary.filter(row => row.skill.name === AEGIS),
  base.expected.signatures);
assert.equal(extraResult.missing.length, 0);
assert.equal(extraResult.extra.length, 1);
assert.equal(extraResult.duplicate.length, 0);

// Malformed Aegis link state must fail before a candidate receipt is emitted.
const malformed = makeRoster(configurations[0], 9);
malformed.find(unit => unit.id === 'ally-2').aegisProtections = [{
  protectorId: 'ally-3',
  actionsRemaining: 3,
  sacredOathExtended: false,
  source: AEGIS
}];
const malformedManifests = makeManifests(malformed, 52409, 'ally-1');
assert.throws(
  () => provider.decisionRootReceiptFactory({
    roster: malformed,
    mode: '5v5',
    sideOrder: ['ally', 'enemy'],
    actorId: 'ally-1',
    phase: 'action_decision',
    ...identity,
    seed: 52409,
    offlineActorLoadoutManifests: malformedManifests,
    initialCycleEligibleActorIds: malformed.map(unit => unit.id)
  }),
  error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
);

function makeAegisParticipants() {
  return {
    recipient: {
      id: 'aegis-recipient',
      side: 'ally',
      alive: true,
      hp: 87,
      aegisProtections: [],
      metadata: { marker: 'recipient-unchanged' }
    },
    protector: {
      id: 'aegis-protector',
      side: 'ally',
      alive: true,
      hp: 93,
      aegisProtections: [],
      metadata: { marker: 'protector-unchanged' }
    }
  };
}

function assertInvalidAegisOptions(options, label) {
  const { recipient, protector } = makeAegisParticipants();
  const recipientBefore = structuredClone(recipient);
  const protectorBefore = structuredClone(protector);
  assert.throws(
    () => applyAegisProtection(recipient, protector, options),
    TypeError,
    label
  );
  assert.deepStrictEqual(recipient, recipientBefore, label + ' must not mutate the recipient');
  assert.deepStrictEqual(protector, protectorBefore, label + ' must not mutate the protector');
}

// The legacy absent-option default and explicit booleans preserve one/two-action duration.
{
  const { recipient, protector } = makeAegisParticipants();
  const result = applyAegisProtection(recipient, protector);
  assert.equal(result.sacredOathExtended, false);
  assert.equal(result.actionsRemaining, 1);
  assert.deepStrictEqual(recipient.aegisProtections, [{
    protectorId: 'aegis-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  }]);
}
for (const sacredOathExtended of [false, true]) {
  const { recipient, protector } = makeAegisParticipants();
  const result = applyAegisProtection(recipient, protector, { sacredOathExtended });
  assert.equal(result.sacredOathExtended, sacredOathExtended);
  assert.equal(result.actionsRemaining, sacredOathExtended ? 2 : 1);
  assert.equal(recipient.aegisProtections[0].actionsRemaining, sacredOathExtended ? 2 : 1);
}

// Inherited configuration is not treated as absence, regardless of its boolean value.
for (const inheritedValue of [false, true]) {
  const options = Object.create({ sacredOathExtended: inheritedValue });
  assertInvalidAegisOptions(options, 'inherited sacredOathExtended ' + inheritedValue);
}

// Own accessor and inherited accessor values are rejected without getter execution.
{
  let getterCalls = 0;
  const options = {};
  Object.defineProperty(options, 'sacredOathExtended', {
    enumerable: true,
    get() { getterCalls += 1; return true; }
  });
  assertInvalidAegisOptions(options, 'own accessor sacredOathExtended');
  assert.equal(getterCalls, 0);
}
{
  let getterCalls = 0;
  const options = Object.create(Object.defineProperty({}, 'sacredOathExtended', {
    get() { getterCalls += 1; return true; }
  }));
  assertInvalidAegisOptions(options, 'inherited accessor sacredOathExtended');
  assert.equal(getterCalls, 0);
}

// Explicit but malformed values do not activate the absent-option default.
for (const [label, value] of [
  ['own undefined', undefined],
  ['null', null],
  ['string true', 'true'],
  ['string false', 'false'],
  ['number one', 1],
  ['number zero', 0]
]) {
  assertInvalidAegisOptions({ sacredOathExtended: value }, 'sacredOathExtended ' + label);
}


console.log('R524 Aegis R448/R182 audit passed: four exact Oath/5v5 roots enumerate 180 enemy/recipient-set candidates; same-protector refresh remains eligible, foreign protection excludes its recipient, wrong resource and malformed links fail closed; independent missing/extra/duplicate canaries pass; Tier 1 candidate/envelope proof only, not effect activation');
