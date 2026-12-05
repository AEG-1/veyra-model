'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
assert.equal(typeof provider.legalSiblingAuditFactory, 'function');
const identity = {
  scenarioId: 'r514-sibling-audit-scenario',
  initialStateCluster: 'r514-sibling-audit-cluster',
  seed: 51401
};
const roster = [
  {
    id: 'ally-paladin', side: 'ally', class: 'Paladin', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    advancedResourceName: 'Oath', resource: 0, resourceMax: 100, stunTurns: 0
  },
  {
    id: 'enemy-paladin', side: 'enemy', class: 'Paladin', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    advancedResourceName: 'Oath', resource: 0, resourceMax: 100, stunTurns: 0
  }
];
const manifests = [
  provider.actorLoadoutManifestFactory({
    actorId: 'ally-paladin', className: 'Paladin', side: 'ally', mode: '1v1', ...identity,
    skillNames: ['Judgment Bash', 'Slash'],
    assumption: 'Tier 1 synthetic assumption: declared Paladin action subset for R514 test'
  }),
  provider.actorLoadoutManifestFactory({
    actorId: 'enemy-paladin', className: 'Paladin', side: 'enemy', mode: '1v1', ...identity,
    skillNames: ['Judgment Bash'],
    assumption: 'Tier 1 synthetic assumption: declared opponent Paladin action subset for R514 test'
  })
];
const rootArgs = {
  roster, mode: '1v1', sideOrder: ['ally', 'enemy'],
  actorId: 'ally-paladin', phase: 'action_decision', ...identity,
  initialCycleEligibleActorIds: ['ally-paladin', 'enemy-paladin'],
  offlineActorLoadoutManifests: manifests
};
const receipt = provider.decisionRootReceiptFactory(rootArgs);
assert.equal(receipt.legalActions.filter(row => row.skill.name === 'Judgment Bash').length, 1);
assert.equal(receipt.legalActions.filter(row => row.skill.name === 'Slash').length, 0);

const audit = provider.legalSiblingAuditFactory({
  receipt, roster, mode: '1v1', offlineActorLoadoutManifests: manifests
});
assert.equal(audit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(audit.summary.independentlyCompleteSkillCount, 1);
assert.equal(audit.summary.quarantinedSkillCount, 1);
assert.deepEqual(audit.independentlyCompleteSkills, ['Judgment Bash']);
assert.deepEqual(audit.quarantinedSkills, [{
  skillName: 'Slash', reason: 'exact_skill_resource_mode_pair_not_established'
}]);
assert.equal(audit.summary.expectedCandidateCount, 1);
assert.equal(audit.summary.returnedCandidateCount, 1);
assert.equal(audit.summary.missingCandidateCount, 0);
assert.equal(audit.summary.extraCandidateCount, 0);
assert.equal(audit.summary.duplicateCandidateCount, 0);
assert.equal(audit.perSkill.find(row => row.skillName === 'Judgment Bash').status, 'exact');
assert.equal(audit.perSkill.find(row => row.skillName === 'Judgment Bash').envelopeReevaluatedIndependently, true);
assert.equal(audit.perSkill.find(row => row.skillName === 'Slash').matched, null);
assert.equal(audit.summary.unverifiedCandidateCount, 0);
assert.equal(audit.summary.allLegalSiblingsProven, false);
assert.match(audit.auditSha256, /^[a-f0-9]{64}$/);

const missingReceipt = structuredClone(receipt);
missingReceipt.legalActions = [];
const missingAudit = provider.legalSiblingAuditFactory({
  receipt: missingReceipt, roster, mode: '1v1', offlineActorLoadoutManifests: manifests
});
assert.equal(missingAudit.summary.missingCandidateCount, 1);
assert.equal(missingAudit.candidateComparison.status, 'mismatch');

const extraReceipt = structuredClone(receipt);
extraReceipt.legalActions.push({
  ...structuredClone(receipt.legalActions[0]),
  targetId: 'ghost-target'
});
const extraAudit = provider.legalSiblingAuditFactory({
  receipt: extraReceipt, roster, mode: '1v1', offlineActorLoadoutManifests: manifests
});
assert.equal(extraAudit.summary.extraCandidateCount, 1);
assert.equal(extraAudit.summary.missingCandidateCount, 0);
assert.equal(extraAudit.candidateComparison.status, 'mismatch');

const rawEnvelopeProvider = api.createVeyraCurrentViewerActionEnvelopeProviderR447();
const tamperedBindingAudit = api.auditVeyraOfflineSelfPlayLegalActionSiblingsR514({
  receipt, roster, mode: '1v1', offlineActorLoadoutManifests: manifests,
  actionEnvelopeProvider: args => {
    const result = rawEnvelopeProvider(args);
    return {
      ...result,
      decisionBinding: {
        ...result.decisionBinding,
        decisionStateSha256: 'f'.repeat(64)
      }
    };
  }
});
assert.equal(tamperedBindingAudit.summary.independentlyCompleteSkillCount, 0);
assert.equal(
  tamperedBindingAudit.perSkill.find(row => row.skillName === 'Judgment Bash').reason,
  'canonical_action_envelope_decision_binding_echo_mismatch'
);

const duplicateReceipt = structuredClone(receipt);
duplicateReceipt.legalActions.push(structuredClone(receipt.legalActions[0]));
const duplicateAudit = provider.legalSiblingAuditFactory({
  receipt: duplicateReceipt, roster, mode: '1v1', offlineActorLoadoutManifests: manifests
});
assert.equal(duplicateAudit.summary.extraCandidateCount, 1);
assert.equal(duplicateAudit.summary.duplicateCandidateCount, 1);

const quarantinedActionReceipt = structuredClone(receipt);
quarantinedActionReceipt.legalActions.push({
  actorId: 'ally-paladin', skill: { name: 'Slash' },
  targetId: 'enemy-paladin', targetIds: [], targetCount: null
});
const quarantinedActionAudit = provider.legalSiblingAuditFactory({
  receipt: quarantinedActionReceipt, roster, mode: '1v1',
  offlineActorLoadoutManifests: manifests
});
assert.equal(quarantinedActionAudit.summary.unverifiedCandidateCount, 1);
assert.equal(quarantinedActionAudit.summary.extraCandidateCount, 0);
assert.equal(quarantinedActionAudit.perSkill.find(row => row.skillName === 'Slash').matched, null);

assert.throws(() => provider.legalSiblingAuditFactory({
  receipt, roster: roster.map((unit, index) => index === 0 ? { ...unit, hp: 99 } : unit),
  mode: '1v1', offlineActorLoadoutManifests: manifests
}), /roster does not match/);
assert.throws(() => provider.legalSiblingAuditFactory({
  receipt, roster, mode: '1v1', offlineActorLoadoutManifests: [manifests[0]]
}), /exactly one manifest for every roster actor/);

console.log('independent sibling audit passed; Judgment Bash target sibling exactly reproduced, Slash quarantined, missing/extra canaries detected');
