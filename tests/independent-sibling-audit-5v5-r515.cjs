'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const rootFactory = provider.decisionRootReceiptFactory;
assert.equal(typeof provider.legalSiblingAuditFactory, 'function');

const scenario = {
  scenarioId: 'phase1-r515-r190-5v5-scenario',
  initialStateCluster: 'phase1-r515-r190-5v5-cluster',
  seed: 515001
};
const roster = [
  { id: 'ally-paladin', side: 'ally', class: 'Paladin', position: 1, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: 'Oath', resource: 25, resourceMax: 100, stunTurns: 0 },
  { id: 'ally-warrior', side: 'ally', class: 'Warrior', position: 2, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: null, resource: null, resourceMax: null, stunTurns: 0 },
  { id: 'ally-mage', side: 'ally', class: 'Mage', position: 3, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: null, resource: null, resourceMax: null, stunTurns: 0 },
  { id: 'ally-archer', side: 'ally', class: 'Archer', position: 4, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: null, resource: null, resourceMax: null, stunTurns: 0 },
  { id: 'ally-cleric', side: 'ally', class: 'Cleric', position: 5, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: null, resource: null, resourceMax: null, stunTurns: 0 },
  { id: 'enemy-warrior', side: 'enemy', class: 'Warrior', position: 1, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: null, resource: null, resourceMax: null, stunTurns: 0 },
  { id: 'enemy-mage', side: 'enemy', class: 'Mage', position: 2, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: null, resource: null, resourceMax: null, stunTurns: 0 },
  { id: 'enemy-archer', side: 'enemy', class: 'Archer', position: 3, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: null, resource: null, resourceMax: null, stunTurns: 0 },
  { id: 'enemy-cleric', side: 'enemy', class: 'Cleric', position: 4, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: null, resource: null, resourceMax: null, stunTurns: 0 },
  { id: 'enemy-paladin', side: 'enemy', class: 'Paladin', position: 5, alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, advancedResourceName: null, resource: null, resourceMax: null, stunTurns: 0 }
];
const loadoutByClass = {
  Paladin: ['Judgment Bash'],
  Warrior: ['Slash'],
  Mage: ['Slash'],
  Archer: ['Slash'],
  Cleric: ['Heal']
};
const manifests = roster.map(unit => manifestFactory({
  actorId: unit.id, className: unit.class, side: unit.side, mode: '5v5',
  ...scenario, skillNames: loadoutByClass[unit.class],
  assumption: 'Tier 1 synthetic 5v5 fixture: explicit per-actor skill subset for R190 sibling audit'
}));
const actorIds = roster.map(unit => unit.id);
const rootArgs = {
  roster, mode: '5v5', sideOrder: ['ally', 'enemy'], actorId: 'ally-paladin',
  phase: 'action_decision', ...scenario, offlineActorLoadoutManifests: manifests,
  initialCycleEligibleActorIds: actorIds
};
const receipt = rootFactory(rootArgs);
assert.equal(receipt.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(receipt.qualificationEligible, false);
assert.equal(receipt.rootAdmissionEnabled, false);
assert.equal(receipt.rootIdentity.mode, '5v5');
assert.equal(receipt.rootIdentity.actorId, 'ally-paladin');
assert.equal(receipt.scheduler.state.currentActorId, 'ally-paladin');
assert.equal(receipt.initiative.order.length, 10);
assert.equal(receipt.legalActions.length, 5);
assert.deepEqual(receipt.legalActions.map(action => action.targetId).sort(), [
  'enemy-archer', 'enemy-cleric', 'enemy-mage', 'enemy-paladin', 'enemy-warrior'
]);
assert.equal(receipt.legalActions.every(action => action.skill.name === 'Judgment Bash'), true);
assert.equal(receipt.legalActions.every(action => action.actorId === 'ally-paladin'), true);

const audit = provider.legalSiblingAuditFactory({
  receipt, roster, mode: '5v5', offlineActorLoadoutManifests: manifests
});
assert.equal(audit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.deepEqual(audit.independentlyCompleteSkills, ['Judgment Bash']);
assert.deepEqual(audit.quarantinedSkills, []);
assert.equal(audit.summary.independentlyCompleteSkillCount, 1);
assert.equal(audit.summary.quarantinedSkillCount, 0);
assert.equal(audit.summary.expectedCandidateCount, 5);
assert.equal(audit.summary.returnedCandidateCount, 5);
assert.equal(audit.summary.missingCandidateCount, 0);
assert.equal(audit.summary.extraCandidateCount, 0);
assert.equal(audit.summary.duplicateCandidateCount, 0);
assert.equal(audit.summary.unverifiedCandidateCount, 0);
assert.equal(audit.summary.allLegalSiblingsProven, false);
const judgment = audit.perSkill.find(row => row.skillName === 'Judgment Bash');
assert.equal(judgment.status, 'exact');
assert.equal(judgment.expected.length, 5);
assert.deepEqual(judgment.expected.map(row => row.targetId).sort(), [
  'enemy-archer', 'enemy-cleric', 'enemy-mage', 'enemy-paladin', 'enemy-warrior'
]);
assert.equal(judgment.envelopeReevaluatedIndependently, true);
assert.match(audit.auditSha256, /^[a-f0-9]{64}$/);

const missingReceipt = structuredClone(receipt);
missingReceipt.legalActions.pop();
const missingAudit = provider.legalSiblingAuditFactory({
  receipt: missingReceipt, roster, mode: '5v5', offlineActorLoadoutManifests: manifests
});
assert.equal(missingAudit.summary.missingCandidateCount, 1);
assert.equal(missingAudit.summary.extraCandidateCount, 0);
assert.equal(missingAudit.candidateComparison.status, 'mismatch');

console.log('R190 5v5 sibling audit passed; five living enemy targets independently reconstructed and all five envelopes echoed exact callback bindings; Tier 1 only');
