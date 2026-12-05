'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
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

console.log('R523 Sanctified Breach R187 audit passed: two exact 5v5 Grace/Zeal roots reproduce one count-only support action each with five living same-side recipients; wrong resource, active party-AP stacking and partial party cases remain quarantined; Tier 1 only');
