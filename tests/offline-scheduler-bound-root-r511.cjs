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

// Plan 06: malformed and unknown HP must not be coerced into a living actor.
for (const malformedHp of ['100', '0x10', true, false, NaN, Infinity, -Infinity]) {
  const malformedRoster = structuredClone(roster);
  malformedRoster[0].hp = malformedHp;
  assert.throws(() => receiptFactory({
    ...rootArgs, roster: malformedRoster
  }), /root actor must be a living, non-vacant combatant/,
  'actor HP must be an explicit finite number; rejected: ' + String(malformedHp));
}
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

// R546 / Issue #5: actor Stun knownness must survive root hashing and the
// native seven-gate availability path. R188 is an exact solo Judgment
// Bash/Oath exception, so it isolates the Stun gate without inventing a
// class-resource mapping or widening the skill's 1v1 scope.
const knownnessProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const knownnessReceiptFactory = knownnessProvider.decisionRootReceiptFactory;
const knownnessManifestFactory = knownnessProvider.actorLoadoutManifestFactory;
const knownnessScenarioId = 'issue-5-stun-knownness-canaries';
const knownnessClusterId = 'issue-5-stun-knownness-root-state';
const knownnessSeed = 20261206;
const knownnessActorId = 'knownness-paladin';
const knownnessTargetId = 'knownness-target';

function makeKnownnessRoster(stunCase) {
  const actor = {
    id: knownnessActorId,
    side: 'ally',
    class: 'Paladin',
    position: 1,
    alive: true,
    hp: 100,
    maxHP: 100,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: 'Oath',
    resource: 0,
    resourceMax: 100
  };
  if (stunCase.present) actor.stunTurns = stunCase.value;
  const target = {
    id: knownnessTargetId,
    side: 'enemy',
    class: 'Warrior',
    position: 1,
    alive: true,
    hp: 100,
    maxHP: 100,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: 'Rage',
    resource: 25,
    resourceMax: 100,
    stunTurns: 0
  };
  return [actor, target];
}

function makeKnownnessReceipt(stunCase) {
  const roster = makeKnownnessRoster(stunCase);
  const manifests = roster.map(unit => knownnessManifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '1v1',
    scenarioId: knownnessScenarioId,
    initialStateCluster: knownnessClusterId,
    seed: knownnessSeed,
    skillNames: unit.id === knownnessActorId ? ['Judgment Bash'] : ['Slash'],
    assumption: 'Tier 1 synthetic Issue #5 knownness canary; actor identity and Oath value are explicit scenario inputs'
  }));
  const receipt = knownnessReceiptFactory({
    roster,
    mode: '1v1',
    sideOrder: ['ally', 'enemy'],
    actorId: knownnessActorId,
    phase: 'action_decision',
    scenarioId: knownnessScenarioId,
    initialStateCluster: knownnessClusterId,
    seed: knownnessSeed,
    offlineActorLoadoutManifests: manifests,
    initialCycleEligibleActorIds: roster.map(unit => unit.id)
  });
  return { roster, receipt };
}

const acceptedStunCases = [
  { label: 'absent', present: false, expectedGate: 'unknown', disposition: 'unresolved' },
  { label: 'explicit-undefined', present: true, value: undefined, expectedGate: 'unknown', disposition: 'unresolved' },
  { label: 'explicit-null', present: true, value: null, expectedGate: 'unknown', disposition: 'unresolved' },
  { label: 'explicit-zero', present: true, value: 0, expectedGate: 'satisfied', disposition: 'legal_candidates' }
];

const knownnessRows = acceptedStunCases.map(stunCase => {
  const { roster, receipt } = makeKnownnessReceipt(stunCase);
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === 'Judgment Bash');
  assert.ok(disposition, stunCase.label + ' must retain an explicit skill disposition');
  assert.equal(receipt.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(receipt.rootAdmissionEnabled, false);
  assert.equal(receipt.tier0Eligible, false);
  assert.equal(receipt.siblingEnumeration.allLegalSiblingsProven, false);
  assert.equal(receipt.rootIdentity.actorId, knownnessActorId);
  assert.equal(receipt.rootIdentity.actorSide, 'ally');
  assert.equal(receipt.rootIdentity.mode, '1v1');
  assert.equal(receipt.inventory.actorLoadoutAuthenticated, false);
  assert.equal(receipt.inventory.tier0Eligible, false);
  assert.equal(
    Object.prototype.hasOwnProperty.call(roster[0], 'stunTurns'),
    stunCase.present,
    stunCase.label + ' raw own-property presence'
  );
  assert.equal(disposition.status, stunCase.disposition, stunCase.label + ' disposition');

  if (stunCase.expectedGate === 'satisfied') {
    assert.equal(disposition.legalActionCount, 1);
    const action = receipt.legalActions.find(row => row.skill.name === 'Judgment Bash');
    assert.ok(action, 'explicit zero Stun should permit the exact R188 solo action');
    assert.equal(action.legalityEvidence.availabilityGates.statusRestrictions.status, 'satisfied');
    assert.equal(action.legalityEvidence.availabilityGates.resourceReadiness.status, 'not_applicable');
  } else {
    assert.equal(disposition.reasonCode, 'unknown_availability_gate');
    assert.ok(disposition.unresolvedGates.includes('statusRestrictions'));
    assert.equal(disposition.evidence.gates.statusRestrictions.status, 'unknown');
    assert.equal(receipt.legalActions.some(row => row.skill.name === 'Judgment Bash'), false);
  }

  return {
    label: stunCase.label,
    decisionStateSha256: receipt.rootIdentity.decisionStateSha256,
    rosterSha256: receipt.fullRosterStateSha256,
    status: disposition.status,
    gate: stunCase.expectedGate
  };
});
assert.equal(new Set(knownnessRows.map(row => row.decisionStateSha256)).size, acceptedStunCases.length,
  'absent, explicit undefined, null and zero Stun inputs must have distinct decision digests');
assert.equal(new Set(knownnessRows.map(row => row.rosterSha256)).size, acceptedStunCases.length,
  'each accepted raw Stun representation must remain distinct in the full roster digest');
assert.equal(knownnessRows.find(row => row.label === 'explicit-zero').status, 'legal_candidates');
assert.equal(knownnessRows.filter(row => row.gate === 'unknown').length, 3);

// Once stunTurns is explicitly supplied, malformed values fail at the native
// actor boundary. They are not silently converted to zero or projected as a
// callback "unknown" after the malformed actor state has entered the provider.
const malformedStunCases = [
  { label: 'boolean-false', value: false },
  { label: 'numeric-string-zero', value: '0' },
  { label: 'unparsable-string', value: 'not-an-integer' },
  { label: 'negative-integer', value: -1 },
  { label: 'fractional-number', value: 0.5 },
  { label: 'array', value: [] },
  { label: 'object', value: {} },
  { label: 'non-finite-number', value: Number.NaN },
  { label: 'positive-infinity', value: Number.POSITIVE_INFINITY }
];
for (const stunCase of malformedStunCases) {
  assert.throws(
    () => makeKnownnessReceipt({ label: stunCase.label, present: true, value: stunCase.value }),
    error => error.code === 'STRATEGY_STUN_STATE_INVALID',
    stunCase.label + ' must be rejected as malformed, not normalized'
  );
}

// A positive integer is a known active Stun charge, not an availability
// callback "blocked" disposition. Owner-start preparation must consume/skip
// it before a new action-decision root can be constructed.
assert.throws(
  () => makeKnownnessReceipt({ label: 'positive-integer', present: true, value: 1 }),
  error => error.code === 'STRATEGY_ACTOR_STUNNED_OWNER_START_REQUIRED',
  'positive Stun must fail closed until native owner-start preparation runs'
);
assert.throws(
  () => makeKnownnessReceipt({ label: 'multiple-positive-charges', present: true, value: 3 }),
  error => error.code === 'STRATEGY_ACTOR_STUNNED_OWNER_START_REQUIRED',
  'every positive Stun charge must be consumed/skipped at owner-start before action generation'
);

console.log('Issue #5 R546 knownness canaries passed: absent/undefined/null remain unknown and distinct; explicit zero satisfies; malformed supplied Stun is rejected; positive Stun requires owner-start preparation; Tier 1 only');


