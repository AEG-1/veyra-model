'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const {
  createR173LegalActionsProvider,
  adaptR501ActionForR173,
  createR173LegalActionSetFromR514,
  hashOfflineSelfPlayValueR500
} = require('../scripts/plan07_candidate_coverage_bridge_r550.js');

const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const runner = api.strategicCounterfactualRunnerResearch173;
assert.equal(typeof api.effects.makeCombatant, 'function');
const zeroCostCandidate = {
  skill: { name: 'Slash', kind: 'atk', cost: 0 },
  actorId: 'ally-paladin',
  tokenTransition: {
    cost: 0, gain: 0, max: 100,
    costPhase: 'before_action', gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  },
  tokenTransitionEvidence: 'must not cross the R173 boundary',
  legalityEvidence: { tokenTransition: 'R501 source receipt evidence' }
};
const adaptedZeroCost = adaptR501ActionForR173(zeroCostCandidate, {
  hashJson: runner.hashJson,
  decisionStateSha256: 'a'.repeat(64),
  scenarioId: 'r550-zero-cost-contract',
  initialStateCluster: 'r550-zero-cost-cluster',
  seed: 55000,
  mode: '5v5',
  actorId: 'ally-paladin'
});
assert.equal(adaptedZeroCost.skill.name, 'Slash');
assert.equal(adaptedZeroCost.tokenTransition, undefined,
  'R173 zero-cost actions must not carry an R501 zero-cost token ledger');
assert.equal(adaptedZeroCost.tokenTransitionEvidence, undefined,
  'R173 zero-cost actions must not carry token-transition evidence');
assert.equal(zeroCostCandidate.tokenTransition.cost, 0,
  'the adapter must not mutate the signed R501 source candidate');
assert.match(adaptedZeroCost.actionId, /^r550:[a-f0-9]{64}$/);

assert.equal(typeof offlineProvider.decisionRootReceiptFactory, 'function');
assert.equal(typeof offlineProvider.legalSiblingAuditFactory, 'function');
assert.equal(typeof runner.hashJson, 'function');

function makeRoot({ scenarioId, cluster, seed, allySkills }) {
  const roster = [
    api.effects.makeCombatant({
      id: 'ally-paladin', side: 'ally', class: 'Paladin', position: 1,
      hp: 100, maxHP: 100, shield: 0,
      tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
      resource: 0, resourceMax: 100, armorPenBuff: 0, chaosMarks: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0,
      attackCore: 80, attackEquipment: 0, petAttackContribution: 0,
      defenseCore: 80, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
    }),
    api.effects.makeCombatant({
      id: 'enemy-paladin', side: 'enemy', class: 'Paladin', position: 1,
      hp: 100, maxHP: 100, shield: 0,
      tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
      resource: 0, resourceMax: 100, armorPenBuff: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0,
      attackCore: 80, attackEquipment: 0, petAttackContribution: 0,
      defenseCore: 80, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
    })
  ];
  const identity = { scenarioId, initialStateCluster: cluster, seed };
  const manifests = [
    offlineProvider.actorLoadoutManifestFactory({
      actorId: 'ally-paladin', className: 'Paladin', side: 'ally', mode: '1v1',
      ...identity, skillNames: allySkills,
      assumption: 'Tier 1 synthetic R550 actor manifest; not an authenticated live loadout'
    }),
    offlineProvider.actorLoadoutManifestFactory({
      actorId: 'enemy-paladin', className: 'Paladin', side: 'enemy', mode: '1v1',
      ...identity, skillNames: ['Judgment Bash'],
      assumption: 'Tier 1 synthetic R550 opponent manifest; not an authenticated live loadout'
    })
  ];
  const binding = {
    scenarioId, initialStateCluster: cluster, seed, mode: '1v1',
    sideOrder: ['ally', 'enemy'],
    initialCycleEligibleActorIds: ['ally-paladin', 'enemy-paladin'],
    offlineActorLoadoutManifests: manifests
  };
  return { roster, manifests, binding };
}

function makeProvider(root) {
  return createR173LegalActionsProvider({
    runtimeApi: api,
    offlineProvider,
    scenarioBindings: { [root.binding.scenarioId]: root.binding }
  });
}

const completeRoot = makeRoot({
  scenarioId: 'r550-complete-domain',
  cluster: 'r550-complete-domain-cluster',
  seed: 55001,
  allySkills: ['Judgment Bash']
});
const completeProvider = makeProvider(completeRoot);
const complete = completeProvider(completeRoot.roster, 'ally-paladin', {
  scenarioId: completeRoot.binding.scenarioId,
  phase: 'counterfactual_root_preflight'
});
assert.equal(complete.complete, true);
assert.ok(complete.evidence.includes('R511/R514'));
assert.deepEqual(complete.coverage.skillNames, ['Judgment Bash']);
assert.equal(complete.coverage.actionSetCompleteness, 'complete');
assert.equal(complete.coverage.unresolvedSkills.length, 0);
assert.equal(complete.coverage.unresolvedNativeActions.length, 0);
assert.equal(complete.actions.length, 1);
assert.equal(complete.actions[0].skill.name, 'Judgment Bash');
assert.match(complete.actions[0].actionId, /^r550:[a-f0-9]{64}$/);
assert.equal(new Set(complete.actions.map(action => action.actionId)).size, complete.actions.length);
assert.equal(
  complete.actions[0].tokenTransitionEvidence,
  complete.actions[0].legalityEvidence.tokenTransition,
  'R550 forwards the exact R501 envelope token-transition evidence required by R173'
);
for (const action of complete.actions) {
  if (action.resourceTransition != null) {
    assert.equal(
      action.resourceTransitionEvidence,
      action.legalityEvidence.resourceTransition,
      'R550 forwards the exact R501 envelope resource-transition evidence required by R173'
    );
  }
}
const repeatedComplete = completeProvider(completeRoot.roster, 'ally-paladin', {
  scenarioId: completeRoot.binding.scenarioId,
  phase: 'counterfactual_root_preflight'
});
assert.deepEqual(
  repeatedComplete.actions.map(action => action.actionId),
  complete.actions.map(action => action.actionId),
  'R550 action identities are stable for the same decision-state fingerprint and R514 signature'
);
assert.equal(
  runner.validateActionSet(completeRoot.roster, 'ally-paladin', complete).length,
  complete.actions.length,
  'the bridge result must pass the maintained R173 legal-action contract'
);
assert.deepEqual(complete.coverage.eligibleTargetIds, ['enemy-paladin']);
assert.deepEqual(complete.coverage.excludedUnits.map(row => row.unitId), ['ally-paladin']);
assert.equal(complete.coverage.trainingEligible, false);
assert.equal(complete.coverage.winProbabilityEligible, false);
assert.equal(complete.coverage.candidateAudit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(complete.coverage.candidateAudit.actorLoadoutAuthenticated, false);
assert.equal(complete.coverage.candidateAudit.backendLegalityAuthenticated, false);
assert.equal(complete.coverage.candidateAudit.allLegalSiblingsProven, false);
assert.equal(complete.coverage.candidateAudit.candidateActionCount, 1);
assert.match(complete.coverage.candidateAudit.rootReceiptSha256, /^[a-f0-9]{64}$/);
assert.match(complete.coverage.candidateAudit.independentAuditSha256, /^[a-f0-9]{64}$/);

// The reference-kit Slash entry is in the declared actor manifest, but its
// resource/mode pairing is not independently established. Keep the exact
// Judgment Bash sibling and expose Slash as unresolved, never as complete.
const partialRoot = makeRoot({
  scenarioId: 'r550-partial-domain',
  cluster: 'r550-partial-domain-cluster',
  seed: 55002,
  allySkills: ['Judgment Bash', 'Slash']
});
const partialProvider = makeProvider(partialRoot);
const partial = partialProvider(partialRoot.roster, 'ally-paladin', {
  scenarioId: partialRoot.binding.scenarioId,
  phase: 'counterfactual_root_preflight'
});
assert.equal(partial.complete, true);
assert.deepEqual(partial.coverage.skillNames, ['Judgment Bash']);
assert.equal(partial.coverage.actionSetCompleteness, 'known_candidates_with_unresolved_skill_exclusions');
assert.deepEqual(partial.coverage.unresolvedSkills.map(row => row.skillName), ['Slash']);
assert.equal(partial.coverage.unresolvedSkills[0].reasonCode, 'target_set_input_unknown');
assert.equal(partial.coverage.unresolvedSkills[0].targetSetProbe, true);
assert.equal(partial.coverage.unresolvedSkills[0].targetCandidateCountKnown, false);
assert.deepEqual(
  partial.coverage.excludedSkills.find(row => row.skillName === 'Slash').unresolvedInputs,
  ['independentSiblingAudit']
);
assert.equal(partial.coverage.excludedSkills.every(row =>
  typeof row.reason === 'string' && row.reason.length > 0
  && typeof row.evidence === 'string' && row.evidence.length > 0), true);
assert.equal(partial.actions.length, 1);
assert.equal(partial.actions.some(row => row.skill.name === 'Slash'), false);
assert.equal(
  runner.validateActionSet(partialRoot.roster, 'ally-paladin', partial).length,
  partial.actions.length,
  'the partial diagnostic receipt remains structurally valid under R173'
);
assert.equal(partial.coverage.trainingEligible, false);
assert.equal(partial.coverage.candidateAudit.allLegalSiblingsProven, false);

// Native-action contract regression: a 5v5 Cleric can retain an audited
// Judgment Seal attack candidate while Heal remains unresolved because no
// Tier-1 target-type assumption is supplied to the R511 decision root.
function makeClericTeamRoot() {
  const roster = [];
  for (const side of ['ally', 'enemy']) {
    for (let position = 1; position <= 5; position += 1) {
      roster.push({
        id: side + '-cleric-' + position,
        side,
        class: 'Cleric',
        position,
        alive: true,
        hp: 100,
        maxHP: 100,
        shield: 0,
        tokens: 100,
        tokensMax: 100,
        advancedResourceName: 'Grace',
        resource: 100,
        resourceMax: 100,
        stunTurns: 0,
        poisonTurns: 0,
        oathShieldCooldown: 0
      });
    }
  }
  const identity = {
    scenarioId: 'r550-native-heal-unresolved',
    initialStateCluster: 'r550-native-heal-unresolved-cluster',
    seed: 55003
  };
  const manifests = roster.map(unit => offlineProvider.actorLoadoutManifestFactory({
    actorId: unit.id,
    className: 'Cleric',
    side: unit.side,
    mode: '5v5',
    ...identity,
    skillNames: ['Heal', 'Judgment Seal'],
    assumption: 'Tier 1 synthetic Cleric loadout for R550 native-action contract regression; not an authenticated live loadout'
  }));
  const sideOrder = ['ally', 'enemy'];
  const initialCycleEligibleActorIds = [];
  for (let position = 1; position <= 5; position += 1) {
    initialCycleEligibleActorIds.push('ally-cleric-' + position, 'enemy-cleric-' + position);
  }
  return {
    roster,
    binding: {
      ...identity,
      mode: '5v5',
      sideOrder,
      initialCycleEligibleActorIds,
      positionField: 'position',
      offlineActorLoadoutManifests: manifests
    }
  };
}
const nativeRoot = makeClericTeamRoot();
const nativeProvider = makeProvider(nativeRoot);
const nativeResult = nativeProvider(nativeRoot.roster, 'ally-cleric-1', {
  scenarioId: nativeRoot.binding.scenarioId,
  phase: 'counterfactual_root_preflight'
});
assert.equal(nativeResult.complete, true);
assert.equal(nativeResult.coverage.actionSetCompleteness,
  'known_candidates_with_unresolved_native_action_exclusions');
assert.ok(nativeResult.actions.some(action => action.skill.name === 'Judgment Seal'),
  'the independently audited 5v5 attack sibling remains available');
assert.ok(nativeResult.coverage.unresolvedNativeActions.some(row =>
  row.skillName === 'Heal'
  && row.kind === 'heal'
  && row.reasonCode === 'target_set_input_unknown'
  && row.targetSetProbe === true
  && row.targetCandidateCount === 0
  && row.targetCandidateCountKnown === false),
  'Heal without a target-type manifest must be retained as an explicit native unresolved disposition');
const nativeExcludedHeal = nativeResult.coverage.excludedNativeActions.find(row => row.skillName === 'Heal');
assert.equal(nativeExcludedHeal?.status, 'unresolved');
assert.equal(nativeExcludedHeal?.reasonCode, 'target_set_input_unknown');
assert.equal(nativeResult.coverage.trainingEligible, false);
assert.equal(nativeResult.coverage.winProbabilityEligible, false);

// Missing-sibling canary: even after the receipt is re-addressed, R514 detects
// the omission and the bridge rejects the root rather than emitting a partial set.
assert.equal(runner.hashJson({ presentUndefined: undefined }), runner.hashJson({}),
  'R173 hash omits undefined object members');
assert.notEqual(hashOfflineSelfPlayValueR500({ presentUndefined: undefined }),
  hashOfflineSelfPlayValueR500({}),
  'R500 hash distinguishes explicit undefined from an absent member');
assert.notEqual(
  hashOfflineSelfPlayValueR500([undefined]),
  hashOfflineSelfPlayValueR500([null]),
  'R500 hash distinguishes undefined array slots from explicit null'
);

const rawReceipt = offlineProvider.decisionRootReceiptFactory({
  roster: completeRoot.roster,
  mode: '1v1',
  sideOrder: completeRoot.binding.sideOrder,
  actorId: 'ally-paladin',
  phase: 'counterfactual_root_preflight',
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  offlineActorLoadoutManifests: completeRoot.manifests,
  initialCycleEligibleActorIds: completeRoot.binding.initialCycleEligibleActorIds
});
const missingReceipt = structuredClone(rawReceipt);
missingReceipt.legalActions = [];
delete missingReceipt.receiptSha256;
missingReceipt.receiptSha256 = hashOfflineSelfPlayValueR500(missingReceipt);
const missingAudit = offlineProvider.legalSiblingAuditFactory({
  receipt: missingReceipt,
  roster: completeRoot.roster,
  mode: '1v1',
  offlineActorLoadoutManifests: completeRoot.manifests
});
assert.equal(missingAudit.summary.missingCandidateCount, 1);
assert.throws(() => createR173LegalActionSetFromR514({
  runtimeApi: api,
  roster: completeRoot.roster,
  actorId: 'ally-paladin',
  mode: '1v1',
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  receipt: missingReceipt,
  audit: missingAudit,
  offlineActorLoadoutManifests: completeRoot.manifests
}), error => error?.code === 'R550_NO_INDEPENDENTLY_VERIFIED_CANDIDATES');

const wrongDigest = structuredClone(rawReceipt);
wrongDigest.receiptSha256 = '0'.repeat(64);
const validAudit = offlineProvider.legalSiblingAuditFactory({
  receipt: rawReceipt,
  roster: completeRoot.roster,
  mode: '1v1',
  offlineActorLoadoutManifests: completeRoot.manifests
});
assert.throws(() => createR173LegalActionSetFromR514({
  runtimeApi: api,
  roster: completeRoot.roster,
  actorId: 'ally-paladin',
  mode: '1v1',
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  receipt: wrongDigest,
  audit: validAudit,
  offlineActorLoadoutManifests: completeRoot.manifests
}), error => error?.code === 'R550_RECEIPT_DIGEST_MISMATCH');

assert.throws(() => createR173LegalActionsProvider({
  runtimeApi: api, offlineProvider, scenarioBindings: {}
})(completeRoot.roster, 'ally-paladin', {
  scenarioId: completeRoot.binding.scenarioId,
  phase: 'counterfactual_root_preflight'
}), error => error?.code === 'R550_SCENARIO_BINDING_MISSING');

console.log('R550 candidate bridge passed: exact Judgment Bash promoted; unresolved Slash quarantined; missing sibling, tampered receipt and missing scenario binding fail closed; Tier-1 only');
