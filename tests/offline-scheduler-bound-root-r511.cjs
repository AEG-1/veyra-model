'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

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

// Plan 06 requires malformed/unknown HP to remain distinct. Numeric
// coercion would incorrectly admit strings and booleans as living actor HP.
for (const malformedHp of ['100', '0x10', true, false, NaN, Infinity, -Infinity]) {
  const malformedRoster = structuredClone(roster);
  malformedRoster[0].hp = malformedHp;
  assert.throws(() => receiptFactory({
    ...rootArgs, roster: malformedRoster
  }), /root actor must be a living, non-vacant combatant/,
  'actor HP must be an explicit finite number; rejected: ' + String(malformedHp));
}
// Missing, null and zero are also not positive decision-time HP values.
for (const missingHp of [undefined, null, 0, -1]) {
  const malformedRoster = structuredClone(roster);
  malformedRoster[0].hp = missingHp;
  assert.throws(() => receiptFactory({
    ...rootArgs, roster: malformedRoster
  }), /root actor must be a living, non-vacant combatant/);
}
const fractionalHpRoster = structuredClone(roster);
fractionalHpRoster[0].hp = 0.5;
assert.doesNotThrow(() => receiptFactory({ ...rootArgs, roster: fractionalHpRoster }));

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
