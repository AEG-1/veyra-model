'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {

const ROOT = path.resolve(__dirname, '..');
const apiPath = path.join(ROOT, 'dist', 'veyra-headless-runtime-r508.cjs');
assert.ok(fs.existsSync(apiPath), 'build:verify must produce the maintained headless runtime before this contract runs');

const api = require(apiPath);
const Runner = require('../scripts/plan07_stage_d_training_run.js');
const rootManifest = require('../data/plan07_simulator_root_seed_manifest_r557_v3.json');
const lockPath = path.join(ROOT, 'data', 'plan07_stage_d_training_run_lock_r557_v3.json');
const proposedLock = Runner.createTrainingRunLock(api);

// Gate 0 approval is the actual #488 comment, not metadata copied into the lock.
const evidenceCommentId = 488123456;
const evidenceUrl = 'https://github.com/AEG-1/veyra-model/issues/488#issuecomment-' + evidenceCommentId;
const evidenceCreatedAt = '2026-12-10T12:00:00Z';
const evidenceBody = [
  'Decision: APPROVED',
  'Scope: training_only_development',
  'Reviewed Identity SHA-256: ' + proposedLock.identitySha256,
  'Reviewed Stage D Protocol SHA-256: ' + proposedLock.protocolIdentity.stageDProtocolSha256
].join('\n');
const validEvidenceComment = {
  id: evidenceCommentId,
  issue_url: 'https://api.github.com/repos/AEG-1/veyra-model/issues/488',
  html_url: evidenceUrl,
  user: { login: 'independent-reviewer' },
  body: evidenceBody,
  created_at: evidenceCreatedAt,
  updated_at: evidenceCreatedAt
};
const validApproval = {
  issueNumber: 488,
  decision: 'APPROVED',
  scope: 'training_only_development',
  reviewerLogin: 'independent-reviewer',
  evidenceUrl,
  reviewedIdentitySha256: proposedLock.identitySha256,
  reviewedProtocolSha256: proposedLock.protocolIdentity.stageDProtocolSha256,
  approvedAt: evidenceCreatedAt
};
const makeEvidenceFetch = comment => async (url, options) => {
  assert.equal(url, 'https://api.github.com/repos/AEG-1/veyra-model/issues/comments/' + evidenceCommentId);
  assert.equal(options.method, 'GET');
  assert.equal(options.headers.Authorization, 'Bearer test-read-only-token');
  assert.equal(options.headers.Accept, 'application/vnd.github+json');
  return { ok: true, json: async () => structuredClone(comment) };
};
const evidenceVerified = await Runner.verifyTrainingRunApprovalEvidence(validApproval, proposedLock, {
  fetchImpl: makeEvidenceFetch(validEvidenceComment),
  githubToken: 'test-read-only-token'
});
assert.equal(evidenceVerified.commentId, evidenceCommentId);
assert.equal(evidenceVerified.reviewerLogin, 'independent-reviewer');
await assert.rejects(
  Runner.verifyTrainingRunApprovalEvidence({ ...validApproval, evidenceUrl: 'https://github.com/AEG-1/veyra-model/issues/488' }, proposedLock, {
    fetchImpl: makeEvidenceFetch(validEvidenceComment), githubToken: 'test-read-only-token'
  }),
  error => error?.code === 'STAGE_D_LOCK_APPROVAL_EVIDENCE_UNVERIFIED',
  'an approval without an issue-comment ID must not authorize the training run'
);
await assert.rejects(
  Runner.verifyTrainingRunApprovalEvidence(validApproval, proposedLock, {
    fetchImpl: async () => ({ ok: false, status: 404 }), githubToken: 'test-read-only-token'
  }),
  error => error?.code === 'STAGE_D_LOCK_APPROVAL_EVIDENCE_UNVERIFIED',
  'a missing GitHub comment must not authorize the training run'
);
await assert.rejects(
  Runner.verifyTrainingRunApprovalEvidence(validApproval, proposedLock, {
    fetchImpl: makeEvidenceFetch(validEvidenceComment), githubToken: ''
  }),
  error => error?.code === 'STAGE_D_LOCK_APPROVAL_EVIDENCE_UNVERIFIED',
  'approval verification requires a read-only GitHub token'
);
for (const [label, mutate] of [
  ['missing comment', comment => ({ ...comment, id: evidenceCommentId + 1 })],
  ['wrong issue', comment => ({ ...comment, issue_url: 'https://api.github.com/repos/AEG-1/veyra-model/issues/489' })],
  ['wrong comment URL', comment => ({ ...comment, html_url: 'https://github.com/AEG-1/veyra-model/issues/488#issuecomment-999' })],
  ['mismatched author', comment => ({ ...comment, user: { login: 'someone-else' } })],
  ['no explicit approval', comment => ({ ...comment, body: comment.body.replace('APPROVED', 'REVIEWED') })],
  ['contradictory duplicate decision', comment => ({ ...comment, body: comment.body + '\nDecision: REJECTED' })],
  ['unlabelled identity digest', comment => ({ ...comment, body: comment.body.replace('Reviewed Identity SHA-256: ', 'Context: ') })],
  ['wrong scope', comment => ({ ...comment, body: comment.body.replace('training_only_development', 'all_stages') })],
  ['missing identity digest', comment => ({ ...comment, body: comment.body.replace(proposedLock.identitySha256, '0'.repeat(64)) })],
  ['missing protocol digest', comment => ({ ...comment, body: comment.body.replace(proposedLock.protocolIdentity.stageDProtocolSha256, '0'.repeat(64)) })],
  ['timestamp mismatch', comment => ({ ...comment, created_at: '2026-12-10T12:00:01Z' })],
  ['edited approval comment', comment => ({ ...comment, updated_at: '2026-12-10T12:00:01Z' })],
  ['known contributor author', comment => ({ ...comment, user: { login: 'replithater' } })]
]) {
  await assert.rejects(
    Runner.verifyTrainingRunApprovalEvidence(validApproval, proposedLock, {
      fetchImpl: makeEvidenceFetch(mutate(validEvidenceComment)),
      githubToken: 'test-read-only-token'
    }),
    error => error?.code === 'STAGE_D_LOCK_APPROVAL_EVIDENCE_UNVERIFIED',
    label + ' must not authorize the training run'
  );
}
assert.equal(proposedLock.status, 'draft_pending_issue_488_approval');
assert.equal(proposedLock.executionAuthorized, false);
assert.equal(proposedLock.approval, undefined);
assert.equal(proposedLock.frozenScope, 'training_only_development');
assert.equal(proposedLock.r557.rootGeneratorVersion, rootManifest.rootGeneratorVersion);
assert.equal(proposedLock.r557.rootGeneratorId, rootManifest.rootGeneratorId,
  'the lock must bind the v3 manifest generator identity; its ID is stable across R557 versions');
assert.equal(rootManifest.rootGeneratorVersion, 'r557.3');
assert.match(proposedLock.r557.rootGeneratorConfigSha256, /^[a-f0-9]{64}$/);
assert.match(proposedLock.r557.seedManifestSha256, /^[a-f0-9]{64}$/);
assert.equal(proposedLock.r557.trainingRootCount, 12);
assert.equal(proposedLock.r557.trainingSeedIds.length, 12);
assert.equal(proposedLock.cells.length, 6);
assert.equal(proposedLock.dataAccess.training, true);
assert.equal(proposedLock.dataAccess.modelSelection, false);
assert.equal(proposedLock.dataAccess.calibration, false);
assert.equal(proposedLock.dataAccess.finalTest, false);
assert.equal(proposedLock.dataAccess.qualification, false);
assert.equal(proposedLock.dataAccess.productionSubmission, false);
assert.equal(proposedLock.dataAccess.productionActivation, false);
assert.match(proposedLock.identitySha256, /^[a-f0-9]{64}$/);
assert.match(proposedLock.lockSha256, /^[a-f0-9]{64}$/);

for (const login of [
  'AEG-1', 'aeg-1', 'WerewuIf', 'WEREWUIF', 'replithater', 'REPLITHATER',
  'dusk-wolf', 'DUSK-WOLF', ' dusk-wolf '
]) {
  assert.equal(Runner.isIndependentTrainingLockReviewer(login), false,
    login + ' must not self-approve the training-only protocol/runner lock');
}
assert.equal(Runner.isIndependentTrainingLockReviewer('independent-reviewer'), true,
  'an unrelated reviewer remains eligible for the independent Gate 0 approval');
assert.equal(proposedLock.budgets.selfPlay.maxPairs, 12);
assert.equal(proposedLock.budgets.selfPlay.maxPlies, 160);
assert.equal(proposedLock.budgets.actionValue.searchPlies, 4);
assert.equal(proposedLock.budgets.actionValue.nodeBudget, 1500);
assert.equal(proposedLock.budgets.actionValue.maxCandidates, 128);
assert.throws(() => Runner.parseArgs(['--max-pairs', '1']),
  error => error?.code === 'STAGE_D_ARGUMENT_INVALID',
  'runtime pair-budget overrides must not diverge from the frozen lock');
assert.throws(() => Runner.parseArgs(['--max-plies', '80']),
  error => error?.code === 'STAGE_D_ARGUMENT_INVALID',
  'runtime ply-budget overrides must not diverge from the frozen lock');

if (!fs.existsSync(lockPath)) {
  await assert.rejects(Runner.validateTrainingRunLock(api),
    error => error?.code === 'STAGE_D_LOCK_MISSING',
    'the identity proposal must not authorize training by itself');
  await assert.rejects(Runner.prepareTrainingRunInputs(api),
    error => error?.code === 'STAGE_D_LOCK_MISSING',
    'root production must fail closed until the frozen identity lock is committed');
  console.log('VEYRA_TRAINING_LOCK_BEGIN');
  console.log(JSON.stringify(proposedLock));
  console.log('VEYRA_TRAINING_LOCK_END');
} else {
  const approvedLock = await Runner.validateTrainingRunLock(api);
  assert.equal(approvedLock.status, 'frozen');
  assert.equal(approvedLock.executionAuthorized, true);
  assert.equal(approvedLock.approval.issueNumber, 488);
  assert.equal(approvedLock.approval.reviewedIdentitySha256, proposedLock.identitySha256);
  const prepared = await Runner.prepareTrainingRunInputs(api);

// R173 invokes opponentPolicy(actions, context), not opponentPolicy(selectorInput).
// Prove the maintained adapter selects only within that exact current action list
// and preserves mutable policy state across paired branches.
const fakePolicyState = { calls: 0 };
const fakeOpponent = {
  selectAction(input) {
    fakePolicyState.calls += 1;
    return input.candidates[1].handle;
  },
  snapshotState() { return structuredClone(fakePolicyState); },
  restoreState(snapshot) { fakePolicyState.calls = snapshot.calls; }
};
const opponentCallback = Runner.makeActionOracleOpponentPolicy(fakeOpponent);
const actionRows = [{ id: 'first' }, { id: 'second' }];
const selectorInput = {
  schema: 'r266_actor_observable_selector_input_v1',
  candidates: [{ handle: 'candidate:0' }, { handle: 'candidate:1' }]
};
assert.equal(opponentCallback(actionRows, { actorObservableInput: selectorInput }), actionRows[1]);
assert.deepEqual(opponentCallback.snapshotState(), { calls: 1 });
opponentCallback.restoreState({ calls: 0 });
assert.deepEqual(opponentCallback.snapshotState(), { calls: 0 });
assert.throws(() => opponentCallback(actionRows, { actorObservableInput: {
  ...selectorInput, candidates: [{ handle: 'candidate:0' }]
} }), /exact actor-observable candidate projection/);
assert.throws(() => opponentCallback(actionRows, { actorObservableInput: {
  ...selectorInput, candidates: [{ handle: 'candidate:0' }, { handle: 'candidate:9' }]
} }), /selected outside the current legal candidate list/);

const statelessActor = Runner.makeActorObservableSelectionCallback({
  selectAction(input) { return input.candidates[0].handle; }
});
assert.equal(statelessActor(selectorInput), 'candidate:0');


assert.equal(prepared.runScope, 'training');
assert.equal(prepared.summary.splitPartitionScope, 'training');
assert.equal(prepared.rootClusterManifest.source.rootGeneratorVersion, 'r557.3');
assert.equal(prepared.rootClusterManifest.splitManifest.trainingClusters.length, 12);
assert.equal(prepared.rootClusterManifest.splitManifest.modelSelectionClusters.length, 0);
assert.equal(prepared.rootClusterManifest.splitManifest.calibrationClusters.length, 0);
assert.equal(prepared.rootClusterManifest.splitManifest.finalTestClusters.length, 0);
assert.equal(prepared.trainingSeeds.length, 12);
assert.equal(prepared.preparedCells.length, 6);
assert.equal(prepared.rootClusterManifest.cells.length, 6);

const expectedCells = new Set([
  'engine_vs_defense_ai::1v1',
  'engine_vs_defense_ai::5v5',
  'engine_plus_game_ai_teammates_vs_defense_ai::1v1',
  'engine_plus_game_ai_teammates_vs_defense_ai::5v5',
  'engine_vs_engine::1v1',
  'engine_vs_engine::5v5'
]);
assert.deepEqual(new Set(prepared.preparedCells.map(cell => cell.key)), expectedCells);

for (const cell of prepared.preparedCells) {
  assert.equal(cell.scenarios.length, 12, cell.key + ' training roots');
  assert.equal(cell.actionOracleScenarios.length, 24, cell.key + ' two no-luck branches per training root');
  assert.equal(cell.rootDecisionReceipts.length, 12, cell.key + ' scheduler-bound root receipts');
  assert.equal(cell.scenarioBindingsByScenarioId.size, 36,
    cell.key + ' exact R550 decision bindings for 12 roots plus 24 no-luck branches');
  assert.equal(cell.legalActionsProvider.name, 'r550R173LegalActionsProvider',
    cell.key + ' must expose the R550 R511/R514-to-R173 provider');
  assert.equal(cell.offlineProvider.providerId, 'veyra-r504-offline-selfplay-native-inventory-provider-v1');
  assert.match(cell.offlineProvider.providerConfigSha256, /^[a-f0-9]{64}$/);
  assert.equal(cell.contract.contract.populationId, cell.populationId);
  assert.equal(cell.contract.contract.matchMode, cell.matchMode);
  assert.equal(cell.contract.contract.seedProtocol, 'deterministic_no_luck');

  const clusters = new Set(cell.scenarios.map(scenario => scenario.initialStateCluster));
  assert.equal(clusters.size, 12, cell.key + ' independent source-root clusters');
  for (const scenario of cell.scenarios) {
    assert.equal(scenario.splitPartition, 'training');
    assert.equal(scenario.rootGeneratorVersion, 'r557.3');
    assert.equal(scenario.rootClusterManifestSha256, prepared.rootClusterManifest.sha256);
    const baseBinding = cell.scenarioBindingsByScenarioId.get(scenario.scenarioId);
    assert.ok(baseBinding, 'base R557 scenario must have an exact R550 binding');
    assert.equal(baseBinding.scenarioId, scenario.scenarioId);
    assert.equal(baseBinding.seed, scenario.randomSeed);
    assert.equal(baseBinding.mode, cell.matchMode);
    assert.equal(baseBinding.offlineActorLoadoutManifests.length, scenario.initialState.length);
    assert.ok(baseBinding.initialCycleEligibleActorIds.includes(String(scenario.initialActorId)));
    assert.ok(scenario.sourceRootReceiptSha256);
    assert.ok(scenario.populationRootReceiptSha256);
    assert.equal(scenario.qualificationEligible, false);
  }

  for (const root of cell.rootDecisionReceipts) {
    const receipt = root.receipt;
    assert.equal(receipt.schema, 'veyra.r511.offline_scheduler_bound_decision_root_receipt.v1');
    assert.equal(receipt.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
    assert.equal(receipt.qualificationEligible, false);
    assert.equal(receipt.rootAdmissionEnabled, false);
    assert.equal(receipt.tier0Eligible, false);
    assert.equal(receipt.inventory.actorLoadoutAuthenticated, false);
    assert.equal(receipt.inventory.tier0Eligible, false);
    assert.equal(receipt.siblingEnumeration.allLegalSiblingsProven, false);
    assert.equal(receipt.siblingEnumeration.independentAuditRequired, true);
    assert.equal(receipt.rootIdentity.scenarioId, root.scenarioId);
    assert.equal(receipt.rootIdentity.initialStateCluster, root.initialStateCluster);
    assert.equal(receipt.rootIdentity.seed, root.seed);
    assert.match(receipt.receiptSha256, /^[a-f0-9]{64}$/);
  }

  for (const scenario of cell.scenarios) {
    const manifests = cell.actorLoadoutManifestsByScenarioId.get(scenario.scenarioId);
    assert.equal(manifests.length, scenario.initialState.length);
    for (const manifest of manifests) {
      assert.equal(manifest.scenarioId, scenario.scenarioId);
      assert.equal(manifest.initialStateCluster, scenario.initialStateCluster);
      assert.equal(manifest.seed, scenario.randomSeed);
      assert.equal(manifest.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
      assert.equal(manifest.actorLoadoutAuthenticated, false);
    }
  }
  for (const branchScenario of cell.actionOracleScenarios) {
    assert.equal(branchScenario.splitPartition, 'training');
    assert.equal(branchScenario.rootClusterManifestSha256, prepared.rootClusterManifest.sha256);
    assert.equal(branchScenario.scenarioBranch.branchCount, 2);
    assert.ok(clusters.has(branchScenario.initialStateCluster));
    const manifests = cell.actorLoadoutManifestsByScenarioId.get(branchScenario.scenarioId);
    const branchBinding = cell.scenarioBindingsByScenarioId.get(branchScenario.scenarioId);
    assert.ok(branchBinding, 'each no-luck branch must have its own exact R550 decision binding');
    assert.equal(branchBinding.scenarioId, branchScenario.scenarioId);
    assert.equal(branchBinding.seed, branchScenario.randomSeed);
    assert.equal(branchBinding.mode, cell.matchMode);
    assert.equal(branchBinding.offlineActorLoadoutManifests.length, branchScenario.initialState.length);
    assert.equal(manifests.length, branchScenario.initialState.length);
    for (const manifest of manifests) {
      assert.equal(manifest.scenarioId, branchScenario.scenarioId,
        'each no-luck branch needs a branch-identity-bound R510 manifest');
      assert.equal(manifest.initialStateCluster, branchScenario.initialStateCluster);
      assert.equal(manifest.seed, branchScenario.randomSeed);
      assert.equal(manifest.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
      assert.equal(manifest.actorLoadoutAuthenticated, false);
    }
  }
}

const skillBook = require('../data/skill_book.json');
const skillNames = Object.keys(skillBook.skills).sort();
const featureNames = Runner.createFeatureSchema(skillNames);
assert.equal(new Set(featureNames).size, featureNames.length);
const publicObservation = {
  perspective: { actorRef: 'self:1' },
  units: [
    { ref: 'self:1', side: 'self', public: {
      alive: true, hp: 0, maxHP: 100, shield: 0, tokens: 0, resource: 0, resourceMax: 100
    } },
    { ref: 'opponent:1', side: 'opponent', public: {
      alive: false, hp: 0, maxHP: 100, shield: 0
    } }
  ]
};
const zeroCandidate = {
  skill: 'Slash', kind: 'attack', target: 'opponent:1',
  tokenCost: 0, resourceCost: 0
};
const zeroFeatures = Runner.buildActionFeatures(
  publicObservation, zeroCandidate, '1v1', featureNames, skillNames
);
assert.equal(zeroFeatures.actor_hp_known, 1);
assert.equal(zeroFeatures.actor_hp_fraction, 0);
assert.equal(zeroFeatures.actor_shield_known, 1);
assert.equal(zeroFeatures.actor_shield, 0);
assert.equal(zeroFeatures.actor_tokens_known, 1);
assert.equal(zeroFeatures.actor_tokens, 0);
assert.equal(zeroFeatures.actor_resource_known, 1);
assert.equal(zeroFeatures.actor_resource_fraction, 0);
assert.equal(zeroFeatures.candidate_cost_known, 1);
assert.equal(zeroFeatures.candidate_cost, 0);
assert.equal(zeroFeatures.candidate_resource_cost_known, 1);
assert.equal(zeroFeatures.candidate_resource_cost, 0);
assert.equal(zeroFeatures.candidate_target_is_opponent, 1);
assert.equal(zeroFeatures.skill_slash, 1);

const unknownFeatures = Runner.buildActionFeatures({
  perspective: { actorRef: 'self:1' },
  units: [{ ref: 'self:1', side: 'self', public: { alive: true } }]
}, { skill: 'Slash' }, '1v1', featureNames, skillNames);
assert.equal(unknownFeatures.actor_hp_known, 0, 'missing HP must remain unknown, not a fabricated zero');
assert.equal(unknownFeatures.actor_shield_known, 0, 'missing shield must remain unknown');
assert.equal(unknownFeatures.actor_tokens_known, 0, 'missing tokens must remain unknown');
assert.equal(unknownFeatures.actor_resource_known, 0, 'missing resource must remain unknown');
assert.equal(unknownFeatures.candidate_cost_known, 0, 'missing cost must remain unknown');
assert.equal(unknownFeatures.candidate_resource_cost_known, 0, 'missing resource cost must remain unknown');
assert.equal(unknownFeatures.candidate_kind_known, 0, 'missing kind must remain unknown');
assert.equal(unknownFeatures.candidate_target_known, 0, 'missing target must remain unknown');
assert.equal(unknownFeatures.candidate_target_count_known, 0, 'missing target count must remain unknown');

assert.ok(fs.existsSync(path.join(ROOT, 'package-lock.json')),
  'npm ci needs the committed deterministic dependency lockfile');
assert.throws(() => Runner.parseArgs(['--max-plies', '12']), /unsupported command-line option/,
  'runtime compute budgets must not be overridden outside the frozen run lock');
assert.throws(() => Runner.parseArgs(['--max-pairs', '1']), /unsupported command-line option/,
  'runtime pair counts must not be overridden outside the frozen run lock');
assert.throws(() => Runner.parseArgs(['--final-test']), /unsupported command-line option/,
  'the training runner must not expose an option to inspect or materialize a later partition');

console.log('Stage D training-runner contract passed: R557 v3 training-only 12-root manifest, six R419 cells, 72 Tier-1 scheduler-bound root receipts, 144 paired branch scenarios, unknown-vs-zero feature semantics, and no later-split CLI option');

}

}

main().catch(error => {
  process.stderr.write(String(error?.stack || error) + '\n');
  process.exitCode = 1;
});
