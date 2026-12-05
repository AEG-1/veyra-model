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


// Strict R511 actor-HP knownness: only explicit finite positive JavaScript
// numbers qualify. Coercible strings and booleans must never become HP.
const invalidHpValues = [
  ['numeric string', '100'],
  ['hex numeric string', '0x64'],
  ['boolean true', true],
  ['boolean false', false],
  ['NaN', NaN],
  ['positive Infinity', Infinity],
  ['negative Infinity', -Infinity],
  ['null', null],
  ['zero', 0],
  ['negative', -1]
];
for (const [label, hp] of invalidHpValues) {
  const invalidRoster = structuredClone(roster);
  invalidRoster[0].hp = hp;
  assert.throws(() => receiptFactory({ ...rootArgs, roster: invalidRoster }),
    /explicit finite positive numeric HP/,
    'root HP must reject ' + label);
}
const missingHpRoster = structuredClone(roster);
delete missingHpRoster[0].hp;
assert.throws(() => receiptFactory({ ...rootArgs, roster: missingHpRoster }),
  /explicit finite positive numeric HP/,
  'root HP must reject a missing value');
const undefinedHpRoster = structuredClone(roster);
undefinedHpRoster[0].hp = undefined;
assert.throws(() => receiptFactory({ ...rootArgs, roster: undefinedHpRoster }),
  /explicit finite positive numeric HP/,
  'root HP must reject explicit undefined');
const fractionalHpRoster = structuredClone(roster);
fractionalHpRoster[0].hp = 0.125;
const fractionalHpReceipt = receiptFactory({ ...rootArgs, roster: fractionalHpRoster });
assert.equal(fractionalHpReceipt.rootIdentity.actorId, 'ally-1',
  'positive finite fractional HP remains a valid numeric living-state value');

// Bind Stun knownness into independent roots and verify its availability gate.
// 0 satisfies, positive integer blocks, and absent/null/malformed values remain
// unknown. No missing/null/false state is silently coerced to zero.
function makeStunReceipt({ label, stunPresent = true, stunValue, seed }) {
  const stunIdentity = {
    scenarioId: 'r550-stun-knownness-' + label,
    initialStateCluster: 'r550-stun-root-' + label,
    seed
  };
  const stunRoster = [
    {
      id: 'stun-ally', side: 'ally', class: 'Paladin', position: 1,
      alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
      resource: 0, resourceMax: 100, advancedResourceName: 'Oath'
    },
    {
      id: 'stun-enemy', side: 'enemy', class: 'Paladin', position: 1,
      alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
      resource: 0, resourceMax: 100, advancedResourceName: 'Oath', stunTurns: 0
    }
  ];
  if (stunPresent) stunRoster[0].stunTurns = stunValue;
  const stunManifests = [
    provider.actorLoadoutManifestFactory({
      actorId: 'stun-ally', className: 'Paladin', side: 'ally', mode: '1v1',
      ...stunIdentity, skillNames: ['Judgment Bash'],
      assumption: 'Tier 1 synthetic Stun-knownness regression inventory'
    }),
    provider.actorLoadoutManifestFactory({
      actorId: 'stun-enemy', className: 'Paladin', side: 'enemy', mode: '1v1',
      ...stunIdentity, skillNames: ['Slash'],
      assumption: 'Tier 1 synthetic Stun-knownness regression inventory'
    })
  ];
  return receiptFactory({
    roster: stunRoster, mode: '1v1', sideOrder: ['ally', 'enemy'],
    actorId: 'stun-ally', phase: 'action_decision', ...stunIdentity,
    offlineActorLoadoutManifests: stunManifests,
    initialCycleEligibleActorIds: ['stun-ally', 'stun-enemy']
  });
}
function judgmentDisposition(receipt) {
  const row = receipt.skillDispositionReport.find(item => item.skillName === 'Judgment Bash');
  assert.ok(row, 'Judgment Bash disposition must be recorded');
  return row;
}
const stunZero = makeStunReceipt({ label: 'zero', stunValue: 0, seed: 55001 });
const zeroDisposition = judgmentDisposition(stunZero);
assert.equal(zeroDisposition.status, 'legal_candidates');
assert.ok(zeroDisposition.legalActionCount > 0,
  'explicit zero Stun must allow the otherwise-qualified native Judgment Bash action');
const stunPositive = makeStunReceipt({ label: 'positive', stunValue: 1, seed: 55002 });
const positiveDisposition = judgmentDisposition(stunPositive);
assert.equal(positiveDisposition.status, 'excluded');
assert.equal(positiveDisposition.reasonCode, 'availability_gate_blocked');
assert.equal(positiveDisposition.evidence.gates.statusRestrictions.status, 'blocked');

const stunMissing = makeStunReceipt({ label: 'missing', stunPresent: false, seed: 55003 });
const missingDisposition = judgmentDisposition(stunMissing);
assert.equal(missingDisposition.status, 'unresolved');
assert.equal(missingDisposition.reasonCode, 'unknown_availability_gate');
assert.equal(missingDisposition.evidence.gates.statusRestrictions.status, 'unknown');
assert.match(missingDisposition.evidence.gates.statusRestrictions.reason, /missing/);

const stunUndefined = makeStunReceipt({
  label: 'undefined', stunPresent: true, stunValue: undefined, seed: 55004
});
const undefinedDisposition = judgmentDisposition(stunUndefined);
assert.equal(undefinedDisposition.status, 'unresolved');
assert.equal(undefinedDisposition.evidence.gates.statusRestrictions.status, 'unknown');
assert.match(undefinedDisposition.evidence.gates.statusRestrictions.reason, /malformed/);

const stunNull = makeStunReceipt({ label: 'null', stunValue: null, seed: 55005 });
const nullDisposition = judgmentDisposition(stunNull);
assert.equal(nullDisposition.status, 'unresolved');
assert.equal(nullDisposition.evidence.gates.statusRestrictions.status, 'unknown');
assert.match(nullDisposition.evidence.gates.statusRestrictions.reason, /explicitly null/);

const stunFalse = makeStunReceipt({ label: 'false', stunValue: false, seed: 55006 });
const falseDisposition = judgmentDisposition(stunFalse);
assert.equal(falseDisposition.status, 'unresolved');
assert.equal(falseDisposition.evidence.gates.statusRestrictions.status, 'unknown');
assert.match(falseDisposition.evidence.gates.statusRestrictions.reason, /malformed/);

const stunNegative = makeStunReceipt({ label: 'negative', stunValue: -1, seed: 55007 });
const negativeDisposition = judgmentDisposition(stunNegative);
assert.equal(negativeDisposition.status, 'unresolved');
assert.equal(negativeDisposition.evidence.gates.statusRestrictions.status, 'unknown');

const stunNumericString = makeStunReceipt({ label: 'string', stunValue: '0', seed: 55008 });
const stringDisposition = judgmentDisposition(stunNumericString);
assert.equal(stringDisposition.status, 'unresolved');
assert.equal(stringDisposition.evidence.gates.statusRestrictions.status, 'unknown');

assert.notEqual(stunMissing.rootIdentity.decisionStateSha256,
  stunUndefined.rootIdentity.decisionStateSha256,
  'missing and explicit undefined Stun states must have distinct root identities');
assert.notEqual(stunUndefined.rootIdentity.decisionStateSha256,
  stunNull.rootIdentity.decisionStateSha256,
  'explicit undefined and null Stun states must have distinct root identities');
assert.notEqual(stunNull.rootIdentity.decisionStateSha256,
  stunZero.rootIdentity.decisionStateSha256,
  'explicit null and numeric zero Stun states must have distinct root identities');
assert.notEqual(stunFalse.rootIdentity.decisionStateSha256,
  stunZero.rootIdentity.decisionStateSha256,
  'boolean false and numeric zero Stun states must have distinct root identities');
assert.throws(() => makeStunReceipt({
  label: 'nan', stunValue: NaN, seed: 55009
}), error => error.code === 'STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
'non-finite Stun values must fail decision-state binding rather than collapse to null');
assert.throws(() => makeStunReceipt({
  label: 'infinity', stunValue: Infinity, seed: 55010
}), error => error.code === 'STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
'non-finite Stun values must fail decision-state binding rather than be coerced');

console.log('R550 Phase 1 root canaries passed: finite-positive numeric HP only; Stun zero/positive/missing/undefined/null/false/string/negative and non-finite handling remain explicit and root-bound; root admission remains disabled');

console.log('scheduler-bound root receipt tests passed; cycle snapshot, phase and full actor state are decision-bound; admission remains disabled');
