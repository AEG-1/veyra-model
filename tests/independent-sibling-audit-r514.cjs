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
    sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
    advancedResourceName: 'Oath', resource: 0, resourceMax: 100, stunTurns: 0
  },
  {
    id: 'enemy-paladin', side: 'enemy', class: 'Paladin', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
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


const healActorId = 'ally-cleric';
const healIdentity = {
  scenarioId: 'r518-heal-audit-boundary',
  initialStateCluster: 'r518-heal-multiplier-not-derived',
  seed: 51801
};
const healRoster = [
  {
    id: healActorId, side: 'ally', class: 'Cleric', position: 1,
    alive: true, hp: 100, maxHP: 100, shield: 0,
    tokens: 100, tokensMax: 100, stunTurns: 0,
    sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
    // These are caller-supplied fields, not an independently derived multiplier.
    healMultiplier: 1.30,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    healMultiplierEvidence: 'synthetic caller assertion; no multiplier component derivation supplied',
    poisonTurns: 0, poisoned: false, miracleThreadHealCut: 0
  },
  ...Array.from({ length: 4 }, (_, index) => ({
    id: `ally-paladin-${index + 2}`, side: 'ally', class: 'Paladin', position: index + 2,
    alive: true, hp: 100, maxHP: 100, shield: 0,
    tokens: 100, tokensMax: 100, stunTurns: 0,
    sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
    advancedResourceName: 'Oath', resource: 25, resourceMax: 100
  })),
  ...Array.from({ length: 5 }, (_, index) => ({
    id: `enemy-paladin-${index + 1}`, side: 'enemy', class: 'Paladin', position: index + 1,
    alive: true, hp: 100, maxHP: 100, shield: 0,
    tokens: 100, tokensMax: 100, stunTurns: 0,
    sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
    advancedResourceName: 'Oath', resource: 25, resourceMax: 100
  }))
];
const healManifests = healRoster.map(unit => provider.actorLoadoutManifestFactory({
  actorId: unit.id,
  className: unit.class,
  side: unit.side,
  mode: '5v5',
  ...healIdentity,
  skillNames: unit.id === healActorId ? ['Heal'] : ['Judgment Bash'],
  assumption: 'Tier 1 synthetic R518 actor inventory; not an authenticated current loadout'
}));
const healReceipt = provider.decisionRootReceiptFactory({
  roster: healRoster,
  mode: '5v5',
  sideOrder: ['ally', 'enemy'],
  actorId: healActorId,
  phase: 'action_decision',
  ...healIdentity,
  offlineActorLoadoutManifests: healManifests,
  initialCycleEligibleActorIds: healRoster.map(unit => unit.id)
});
// The normal target provider requires a separate target-type manifest for Heal,
// and the root receipt intentionally has no such rule-backed manifest. Inject
// one plausible-shaped candidate adversarially to prove the audit will not
// promote it merely because the envelope accepts a caller-supplied multiplier.
assert.equal(healReceipt.legalActions.filter(row => row.skill.name === 'Heal').length, 0);
healReceipt.legalActions.push({
  actorId: healActorId,
  skill: { name: 'Heal' },
  targetId: healActorId,
  targetIds: [],
  targetCount: null
});
const healAudit = provider.legalSiblingAuditFactory({
  receipt: healReceipt,
  roster: healRoster,
  mode: '5v5',
  offlineActorLoadoutManifests: healManifests
});
assert.equal(healRoster[0].healMultiplier, 1.30);
assert.equal(healRoster[0].healMultiplierComplete, true);
assert.equal(healRoster[0].healMultiplierStage, 'pre_poison');
assert.ok(healRoster[0].healMultiplierEvidence.length > 0);
assert.equal(healAudit.summary.independentlyCompleteSkillCount, 0);
assert.equal(healAudit.summary.quarantinedSkillCount, 1);
assert.deepEqual(healAudit.quarantinedSkills, [{
  skillName: 'Heal',
  reason: 'independent_target_or_rider_domain_not_yet_implemented'
}]);
assert.equal(healAudit.perSkill[0].status, 'quarantined');
assert.equal(healAudit.perSkill[0].matched, null);
assert.equal(healAudit.perSkill[0].expected.length, 0);
assert.equal(healAudit.perSkill[0].actual.length, 1);
assert.equal(healAudit.summary.unverifiedCandidateCount, 1);
assert.equal(healAudit.summary.missingCandidateCount, 0);
assert.equal(healAudit.summary.extraCandidateCount, 0);
assert.equal(healAudit.summary.allLegalSiblingsProven, false);

console.log('independent sibling audit passed; Judgment Bash target sibling exactly reproduced, Slash quarantined, missing/extra and Heal-multiplier quarantine canaries detected');
