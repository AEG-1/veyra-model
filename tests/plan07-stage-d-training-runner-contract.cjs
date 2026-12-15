'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function main() {

const ROOT = path.resolve(__dirname, '..');
const apiPath = path.join(ROOT, 'dist', 'veyra-headless-runtime-r508.cjs');
assert.ok(fs.existsSync(apiPath), 'build:verify must produce the maintained headless runtime before this contract runs');

const api = require(apiPath);
const Runner = require('../scripts/run_stage_d_training.js');
const CandidateWpr = require('../training/pipeline/engine_stage1_candidate_wpr.js');
assert.equal(Runner.runPreparedCell, undefined,
  'the internal self-play/fit helper must not be exported as an alternate production entrypoint around Gate 0 and #489 validation');
assert.equal(Runner.runPreparedCellForIntegrationTest, undefined,
  'the test-only cell runner must not be a module export');
assert.equal(Runner.runTrainingRun instanceof Function, true,
  'the production execution entry remains the validated runTrainingRun path');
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
  user: { login: 'AEG-1' },
  body: evidenceBody,
  created_at: evidenceCreatedAt,
  updated_at: evidenceCreatedAt
};
const validApproval = {
  issueNumber: 488,
  decision: 'APPROVED',
  scope: 'training_only_development',
  reviewerLogin: 'AEG-1',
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
assert.equal(evidenceVerified.reviewerLogin, 'AEG-1');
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

// Every Stage D population cell must use R419 v2 and the canonical maintained
// R173 identity. The Stage D source lock must cover both the identity helper
// and its pinned manifest, not only the simulator version string.
const EngineSimulatorIdentity = global.__require('src/strategy/engine_simulator_identity.js');
const { sha256Hex } = require('../src/core/sha256.js');
const expectedSimulatorIdentity = EngineSimulatorIdentity.getSimulatorIdentity();
const expectedSimulatorIdentitySha256 = sha256Hex(expectedSimulatorIdentity);
assert.match(expectedSimulatorIdentitySha256, /^[a-f0-9]{64}$/);
assert.equal(proposedLock.sourceSha256['src/strategy/engine_simulator_identity.js']?.length, 64);
assert.equal(proposedLock.sourceSha256['data/r173_simulator_identity.json']?.length, 64);
assert.equal(proposedLock.sourceSha256['tests/candidate-continuation-model-selection-r419.cjs']?.length, 64,
  'the registered continuation-WPR model-selection regression must be part of the Gate 0 source identity');
assert.equal(proposedLock.sourceSha256['tests/strategic-multiworld-r824-consumer-r558.cjs']?.length, 64,
  'the registered R558/R419 receipt-to-training-row integration regression must be part of the Gate 0 source identity');
const r173SimulatorIdentityManifest = require('../data/r173_simulator_identity.json');
assert.equal(
  proposedLock.sourceSha256['src/strategy/strategic_counterfactual_runner.js'],
  r173SimulatorIdentityManifest.sourceSha256,
  'the locked R173 runner bytes must match the source SHA pinned by the simulator identity manifest'
);
for (const cell of proposedLock.cells) {
  assert.equal(cell.populationContract.schema, 'veyra.wpr.population_domain.r419.v2',
    cell.cellKey + ' must use the identity-bound R419 v2 domain');
  assert.equal(cell.populationContract.simulatorVersion, expectedSimulatorIdentity.version);
  assert.deepEqual(cell.populationContract.simulatorIdentity, expectedSimulatorIdentity);
  assert.equal(cell.populationContract.simulatorIdentitySha256, expectedSimulatorIdentitySha256);
  assert.equal(cell.populationContractSha256, sha256Hex(cell.populationContract));
}

assert.equal(proposedLock.dataAccess.training, true);
assert.equal(proposedLock.dataAccess.modelSelection, false);
assert.equal(proposedLock.dataAccess.calibration, false);
assert.equal(proposedLock.dataAccess.finalTest, false);
assert.equal(proposedLock.dataAccess.qualification, false);
assert.equal(proposedLock.dataAccess.productionSubmission, false);
assert.equal(proposedLock.dataAccess.productionActivation, false);
assert.match(proposedLock.identitySha256, /^[a-f0-9]{64}$/);
assert.match(proposedLock.lockSha256, /^[a-f0-9]{64}$/);

assert.equal(Runner.isTrainingLockDecisionAuthority('AEG-1'), true,
  'the repository owner can freeze the exact Gate 0 training-only lock');
assert.equal(Runner.isTrainingLockDecisionAuthority('aeg-1'), true,
  'the owner login check is case-insensitive');
for (const login of ['WerewuIf', 'replithater', 'dusk-wolf', 'independent-reviewer', ' aeg-1 ']) {
  assert.equal(Runner.isTrainingLockDecisionAuthority(login), false,
    login + ' cannot substitute for the repository owner Gate 0 decision');
}
for (const login of ['WerewuIf', 'replithater', 'dusk-wolf', 'AEG-1']) {
  assert.equal(Runner.isProjectReviewerLogin(login), true,
    login + ' is a member of the active project team and may peer-review an unassigned workstream');
}
for (const login of ['independent-reviewer', 'outsider', ' dusk-wolf ']) {
  assert.equal(Runner.isProjectReviewerLogin(login), false,
    login + ' must not bypass the internal project-contributor review boundary');
}
assert.equal(proposedLock.budgets.selfPlay.maxPairs, 12);
assert.equal(proposedLock.budgets.selfPlay.maxPlies, 160);
const expectedCandidateWprBudget = {
  maxPairs: 12,
  maxPlies: 160,
  maxMatches: 24,
  maxRolloutRowsPerPolicy: 3840,
  maxRolloutRowsTotal: 7680,
  maxWprFits: 1,
  wprTrainerOptionsRef: 'wprFit'
};
assert.deepEqual(proposedLock.budgets.candidateWpr, expectedCandidateWprBudget,
  'the Gate 0 lock must source-bind the bounded per-cell R274 candidate-WPR tournament ceiling');
assert.deepEqual(
  CandidateWpr.validateCandidateWprBudget(
    proposedLock.budgets.candidateWpr, proposedLock.r557.trainingRootCount
  ),
  {
    schema: 'veyra.plan07.stage1_candidate_wpr_budget.r274.v1',
    ...expectedCandidateWprBudget
  },
  'the exact lock budget must pass the maintained R274 ceiling reconciliation'
);
const identityCore = structuredClone(proposedLock);
for (const key of ['identitySha256', 'status', 'executionAuthorized', 'lockSha256']) {
  delete identityCore[key];
}
assert.equal(Runner.digest(identityCore), proposedLock.identitySha256,
  'the immutable Gate 0 identity must include the candidate-WPR budget');
const changedBudgetCore = structuredClone(identityCore);
changedBudgetCore.budgets.candidateWpr.maxPairs = 11;
assert.notEqual(Runner.digest(changedBudgetCore), proposedLock.identitySha256,
  'changing the candidate-WPR pair ceiling must change the Gate 0 identity');
for (const sourcePath of [
  'training/pipeline/engine_stage1_candidate_wpr.js',
  'tests/candidate-wpr-budget-contract-r274.cjs'
]) {
  const actualSha256 = crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(ROOT, sourcePath))).digest('hex');
  assert.equal(proposedLock.sourceSha256[sourcePath], actualSha256,
    'Gate 0 must bind the exact R274 implementation and budget regression source: ' + sourcePath);
}
assert.equal(proposedLock.budgets.actionValue.searchPlies, 4);
assert.equal(proposedLock.budgets.actionValue.nodeBudget, 1500);
assert.equal(proposedLock.budgets.actionValue.maxCandidates, 128);
assert.throws(() => Runner.parseArgs(['--max-pairs', '1']),
  error => error?.code === 'STAGE_D_ARGUMENT_INVALID',
  'runtime pair-budget overrides must not diverge from the frozen lock');
assert.throws(() => Runner.parseArgs(['--max-plies', '80']),
  error => error?.code === 'STAGE_D_ARGUMENT_INVALID',
  'runtime ply-budget overrides must not diverge from the frozen lock');

const skillBook = require('../data/skill_book.json');
const candidateBinding = Runner.createCandidateCoverageBinding(api);
assert.equal(candidateBinding.classSkillDomains.length, 87,
  'R489 must bind all 87 canonical class::skill memberships');
assert.deepEqual(Runner.candidateCoverageFieldValues('- Decision: ACCEPTED\n- Scope: r557_v3_training_only_candidate_coverage', 'Decision'), ['ACCEPTED'],
  'receipt approval parsing must handle Markdown bullets without accepting duplicate fields');
assert.equal(candidateBinding.cellKeys.length, 6,
  'R489 must bind all six population/mode cells');
assert.equal(candidateBinding.classSkillDomainInventorySha256,
  Runner.digest(candidateBinding.classSkillDomains));

const R182_5V5_EXACT_SIBLING_AUDIT_TEST_PATHS = [
  'tests/independent-sibling-audit-5v5-r515.cjs',
  'tests/independent-sibling-audit-r182-pairs-r519.cjs',
  'tests/independent-sibling-audit-r182-classes-r520.cjs',
  'tests/independent-sibling-audit-r182-classes-r521.cjs',
  'tests/independent-sibling-audit-killer-instinct-r182-r543.cjs',
  'tests/independent-sibling-audit-venom-rend-r182-r544.cjs',
  'tests/independent-sibling-audit-judgment-seal-r182-r545.cjs',
  'tests/independent-sibling-audit-taunt-r182-r527.cjs',
  'tests/independent-sibling-audit-rampage-howl-r182-r528.cjs',
  'tests/independent-sibling-audit-elemental-dominion-r182-r529.cjs',
  'tests/independent-sibling-audit-mana-collapse-r182-r532.cjs',
  'tests/independent-sibling-audit-arcane-sacrifice-r182-r533.cjs',
  'tests/independent-sibling-audit-purifying-flame-r182-r534.cjs',
  'tests/independent-sibling-audit-meteor-sigil-r182-r535.cjs',
  'tests/independent-sibling-audit-black-sky-volley-r182-r536.cjs',
  'tests/independent-sibling-audit-poison-bloom-r182-r537.cjs',
  'tests/independent-sibling-audit-deadeye-release-r182-r538.cjs',
  'tests/independent-sibling-audit-skullsplitter-r182-r539.cjs',
  'tests/independent-sibling-audit-blessed-recovery-r182-r540.cjs',
  'tests/independent-sibling-audit-fireball-r182-r541.cjs',
  'tests/independent-sibling-audit-mirror-aegis-r182-r542.cjs'
];
const { TEST_GROUPS } = require('../scripts/test-groups.js');
for (const testPath of R182_5V5_EXACT_SIBLING_AUDIT_TEST_PATHS) {
  assert.match(candidateBinding.sourceFiles.independentTests[testPath] || '',
    /^[a-f0-9]{64}$/,
    testPath + ' must be bound by its exact current source digest');
  assert.equal(TEST_GROUPS.mechanics.includes(testPath), true,
    testPath + ' must execute in the maintained mechanics group');
}
assert.match(candidateBinding.sourceFiles.provider[
  'data/nonultimate_advanced_resource_readiness_rules_research182.json'
] || '', /^[a-f0-9]{64}$/,
'R182 readiness pairs must have an exact source identity');
assert.match(candidateBinding.sourceFiles.provider['data/skill_riders.json'] || '',
  /^[a-f0-9]{64}$/,
  'skill rider semantics must have an exact source identity');
assert.equal(candidateBinding.coverageTestIdentitySha256,
  Runner.digest(candidateBinding.sourceFiles.independentTests),
  'the coverage test digest must bind every enumerated candidate-coverage test');

const R514_1V1_BOUNDARY_TEST_PATH = 'tests/independent-sibling-audit-r514.cjs';
assert.match(candidateBinding.sourceFiles.independentTests[R514_1V1_BOUNDARY_TEST_PATH] || '',
  /^[a-f0-9]{64}$/,
  'the R514 1v1 Paladin boundary audit must have an exact test identity');
assert.equal(TEST_GROUPS.mechanics.includes(R514_1V1_BOUNDARY_TEST_PATH), true,
  'the R514 1v1 boundary audit must run in the maintained mechanics group');
const judgmentBashSoloReadiness = require('../data/nonultimate_advanced_resource_readiness_rules_research188.json');
assert.match(candidateBinding.sourceFiles.provider[
  'data/nonultimate_advanced_resource_readiness_rules_research188.json'
] || '', /^[a-f0-9]{64}$/,
'R188 Judgment Bash/Oath solo readiness must have an exact source identity');
assert.equal(judgmentBashSoloReadiness.scope.requiredRuntimeMode, 'solo');
assert.deepEqual(judgmentBashSoloReadiness.scope.requiredRosterShape,
  { combatantsPerSide: 1, distinctSides: 2 });
assert.equal(judgmentBashSoloReadiness.scope.soloActionPairs, 75);
assert.equal(judgmentBashSoloReadiness.scope.soloMatches, 74);
assert.equal(judgmentBashSoloReadiness.scope.fiveV5ActionPairs, 0,
  'the Paladin Judgment Bash/Oath exception must not generalize to 5v5');

assert.ok(candidateBinding.classSkillDomains.every(row =>
  row.domainId === row.className + '::' + row.skillName
    && row.skillId === row.domainId
    && /^[a-f0-9]{64}$/.test(row.skillDescriptorSha256)));

function coverageEvidence(domain) {
  let sourcePath = 'scripts/candidate_coverage_bridge.js';
  let testPath = 'tests/offline-candidate-bridge-r550.cjs';
  if (domain.skillName === 'Aegis Intervention') {
    sourcePath = 'src/actions/current_viewer_target_provider.js';
    testPath = 'tests/independent-sibling-audit-aegis-intervention-r524.cjs';
  } else if (domain.descriptorKind === 'heal') {
    sourcePath = 'src/actions/current_viewer_action_envelope_provider.js';
    testPath = 'tests/game-client-action-transport-r250-contract.cjs';
  } else if (domain.descriptorKind === 'support') {
    sourcePath = 'src/actions/current_viewer_target_provider.js';
    testPath = 'tests/game-client-action-transport-r250-contract.cjs';
  } else if (domain.descriptorKind === 'revive') {
    sourcePath = 'runtime/adapters/game_client_state_adapter.js';
    testPath = 'tests/independent-sibling-audit-revive-r517.cjs';
  }
  return {
    sourceContract: {
      sourcePath,
      sha256: candidateBinding.sourceFiles.provider[sourcePath],
      domainId: domain.domainId,
      className: domain.className,
      skillName: domain.skillName,
      contractId: 'source-contract:' + domain.domainId,
      sourceRef: sourcePath + '#L1'
    },
    independentCoverageTest: {
      sourcePath: testPath,
      sha256: candidateBinding.sourceFiles.independentTests[testPath],
      domainId: domain.domainId,
      className: domain.className,
      skillName: domain.skillName,
      testId: 'coverage-test:' + domain.domainId,
      testRef: testPath + '#L1'
    }
  };
}

function makeCandidate(domain, cellKey, targetKey) {
  const candidate = {
    candidateId: cellKey + '::' + domain.domainId + '::candidate-0',
    domainId: domain.domainId,
    className: domain.className,
    skillName: domain.skillName,
    skillId: domain.skillId,
    skillDescriptorSha256: domain.skillDescriptorSha256,
    descriptorKind: domain.descriptorKind,
    targetKey,
    targetType: domain.targetSemantics,
    decisionStateSha256: 'a'.repeat(64),
    sourceActionId: 'source-action:' + cellKey + ':' + domain.domainId,
    sourceReceiptSha256: 'b'.repeat(64)
  };
  if (domain.descriptorKind === 'revive') {
    const recipientCoverage = makeReviveRecipientStateCoverage(domain, targetKey);
    const target = recipientCoverage.targets.find(row => row.targetKey === targetKey);
    candidate.descriptorBindingSha256 = domain.skillDescriptorSha256;
    candidate.responseIdentitySha256 = recipientCoverage.responseIdentitySha256;
    candidate.turnIdentitySha256 = recipientCoverage.turnIdentitySha256;
    candidate.actorIdentitySha256 = recipientCoverage.actorIdentitySha256;
    candidate.actorSide = recipientCoverage.actorSide;
    candidate.actorSideSourcePath = recipientCoverage.actorSideSourcePath;
    candidate.targetSide = target.targetSide;
    candidate.targetSideSourcePath = target.targetSideSourcePath;
    candidate.sameSideAsActor = target.sameSideAsActor;
    candidate.reviveShieldAmountSourceState = target.reviveShieldAmountSourceState;
    candidate.reviveShieldTurnsSourceState = target.reviveShieldTurnsSourceState;
    candidate.recipientSetSha256 = recipientCoverage.recipientSetSha256;
  }
  return candidate;
}

function makeReviveRecipientStateCoverage(domain, targetKey) {
  const responseIdentitySha256 = 'c'.repeat(64);
  const turnIdentitySha256 = 'd'.repeat(64);
  const actorIdentitySha256 = 'e'.repeat(64);
  const actorSide = 'ally';
  const actorSideSourcePath = 'turn.side';
  const makeTarget = (key, targetSide, hpSourceState, aliveSourceState) => ({
    targetKey: key,
    hpSourceState,
    aliveSourceState,
    maxHpSourceState: 'number_positive',
    shieldSourceState: 'number_zero',
    reviveShieldAmountSourceState: hpSourceState === 'number_zero' && aliveSourceState === 'boolean_false'
      ? 'number_zero' : 'absent',
    reviveShieldTurnsSourceState: hpSourceState === 'number_zero' && aliveSourceState === 'boolean_false'
      ? 'number_zero' : 'absent',
    descriptorBindingSha256: domain.skillDescriptorSha256,
    responseIdentitySha256,
    turnIdentitySha256,
    actorIdentitySha256,
    actorSide,
    actorSideSourcePath,
    targetSide,
    targetSideSourcePath: 'teams.' + targetSide + '.players_by_num',
    sameSideAsActor: targetSide === actorSide
  });
  const targetRows = [
    makeTarget(targetKey, 'ally', 'number_zero', 'boolean_false'),
    makeTarget(targetKey + ':live-control', 'ally', 'number_positive', 'boolean_true'),
    makeTarget(targetKey + ':opposing-dead-control', 'enemy', 'number_zero', 'boolean_false')
  ];
  const recipientSetSha256 = Runner.digest(targetRows);
  return {
    schema: 'veyra.r489.revive_recipient_state_coverage.v3',
    completeness: 'complete',
    descriptorBindingSha256: domain.skillDescriptorSha256,
    responseIdentitySha256,
    turnIdentitySha256,
    actorIdentitySha256,
    actorSide,
    actorSideSourcePath,
    targetCount: targetRows.length,
    recipientSetSha256,
    targets: targetRows.map(row => ({
      ...row,
      recipientBindingSha256: recipientSetSha256
    }))
  };
}

function mandatoryExclusion(domain) {
  if (domain.skillName === 'Aegis Intervention') {
    return { disposition: 'excluded_unsupported', reasonCode: 'R423_AEGIS_TARGET_SEMANTICS_UNRESOLVED' };
  }
  if (domain.descriptorKind === 'heal') {
    return { disposition: 'excluded_incomplete', reasonCode: 'R445_HEAL_EVENT_TIME_PRE_POISON_MULTIPLIER_UNVERIFIED' };
  }
  if (domain.descriptorKind === 'support') {
    return { disposition: 'excluded_unsupported', reasonCode: 'R423_SUPPORT_PARTY_TARGET_SET_UNVERIFIED' };
  }
  return null;
}

function makeCoverageCells(binding, { includeRevive = true, allExcluded = false } = {}) {
  return binding.cellKeys.map(cellKey => {
    const domains = binding.classSkillDomains.map(expected => {
      const evidence = coverageEvidence(expected);
      const forced = mandatoryExclusion(expected);
      const supported = !allExcluded
        && !forced
        && (expected.skillName === 'Slash' || (includeRevive && expected.descriptorKind === 'revive'));
      if (supported) {
        const targetKey = 'recipient:' + cellKey + ':' + expected.domainId;
        const candidate = makeCandidate(expected, cellKey, targetKey);
        const candidateSet = [candidate];
        return {
          ...expected,
          disposition: 'supported_complete',
          candidateCompleteness: 'complete',
          candidateCount: candidateSet.length,
          candidateSet,
          candidateSetSha256: Runner.digest(candidateSet),
          evidence,
          ...(expected.descriptorKind === 'revive'
            ? { recipientStateCoverage: makeReviveRecipientStateCoverage(expected, targetKey) }
            : {})
        };
      }
      const exclusion = forced || {
        disposition: 'excluded_incomplete',
        reasonCode: 'R509_CANDIDATE_ENUMERATION_NOT_PROVEN'
      };
      return {
        ...expected,
        disposition: exclusion.disposition,
        candidateCompleteness: 'incomplete',
        candidateCount: null,
        candidateSet: null,
        candidateSetSha256: null,
        reasonCode: exclusion.reasonCode,
        reason: 'The current locked source/test evidence does not establish complete native legal-candidate coverage for this exact class-skill domain.',
        evidence
      };
    });
    const supportedDomainCount = domains.filter(domain => domain.disposition === 'supported_complete').length;
    const excludedDomainCount = domains.length - supportedDomainCount;
    return {
      cellKey,
      disposition: supportedDomainCount === domains.length
        ? 'all_declared_domains_supported_complete' : 'complete_with_explicit_exclusions',
      declaredDomainCount: domains.length,
      supportedDomainCount,
      excludedDomainCount,
      domainInventorySha256: Runner.digest(binding.classSkillDomains),
      classSkillDomainInventorySha256: binding.classSkillDomainInventorySha256,
      domains
    };
  });
}

const coverageCells = makeCoverageCells(candidateBinding);
const validatedCells = Runner.validateCandidateCoverageDomains(
  { cells: coverageCells }, candidateBinding, skillBook
);
assert.equal(validatedCells.length, 6);
assert.ok(validatedCells.every(cell => cell.supportedDomains.length > 0));
assert.ok(validatedCells.every(cell => cell.supportedSkillNamesByClass
  && Object.values(cell.supportedSkillNamesByClass).every(names => names.length > 0)));
assert.ok(validatedCells.every(cell => cell.supportedSkillNamesByClass.Paladin.includes('Slash')));
assert.ok(validatedCells.every(cell => cell.supportedSkillNamesByClass.Cleric.includes('Slash')));
assert.ok(validatedCells.every(cell => cell.supportedSkillNamesByClass.Cleric.includes('Revive')));

const clericLoadout = Runner.buildLoadoutManifests(api, {
  actorLoadoutManifestFactory: input => input
}, {
  matchMode: '1v1',
  scenarioId: 'r489-test-scenario',
  initialStateCluster: 'r489-test-cluster',
  randomSeed: 5570001,
  initialState: [
    { id: 'cleric-1', class: 'Cleric', side: 'ally' },
    { id: 'paladin-1', class: 'Paladin', side: 'ally' }
  ]
}, {
  ...validatedCells[0],
  receiptSha256: 'f'.repeat(64)
});
assert.deepEqual(clericLoadout[0].skillNames, ['Revive', 'Slash']);
assert.deepEqual(clericLoadout[1].skillNames, ['Slash']);
assert.equal(clericLoadout[0].skillNames.includes('Heal'), false,
  'Heal cannot leak through a broad kind/class allowlist');
assert.equal(clericLoadout[1].skillNames.includes('Aegis Intervention'), false,
  'Aegis cannot leak through its atk-kind alias');

// The production runtime guard must enforce the exact actor-class allowlist
// after R550 candidate construction, not merely rely on loadout preparation.
{
  const runtimeCoverageCell = {
    supportedSkillNamesByClass: {
      Cleric: ['Revive', 'Slash'],
      Paladin: ['Slash']
    }
  };
  const roster = [
    { id: 'cleric-1', class: 'Cleric' },
    { id: 'paladin-1', class: 'Paladin' }
  ];
  const acceptedResult = {
    complete: true,
    actions: [{ skill: { name: 'Revive' } }, { skill: 'Slash' }]
  };
  let providerCalls = 0;
  let providerContext = null;
  const guardedProvider = Runner.createCoverageBoundLegalActionsProvider(
    (inputRoster, actorId, context) => {
      providerCalls += 1;
      providerContext = { inputRoster, actorId, context };
      return acceptedResult;
    },
    runtimeCoverageCell
  );
  const context = { scenarioId: 'r489-runtime-allowlist' };
  assert.strictEqual(guardedProvider(roster, 'cleric-1', context), acceptedResult,
    'a complete candidate set wholly inside the exact Cleric allowlist is preserved');
  assert.equal(providerCalls, 1);
  assert.deepEqual(providerContext, { inputRoster: roster, actorId: 'cleric-1', context },
    'the guarded provider preserves the exact roster, actor and scenario context');
  assert.throws(() => guardedProvider(roster, 'paladin-1', context),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RUNTIME_SKILL_LEAK',
    'a Cleric-only supported skill must not enter the Paladin candidate set');

  let excludedProviderCalls = 0;
  const excludedSkillProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => {
      excludedProviderCalls += 1;
      return { complete: true, actions: [{ skill: 'Heal' }] };
    },
    runtimeCoverageCell
  );
  assert.throws(() => excludedSkillProvider(roster, 'cleric-1', context),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RUNTIME_SKILL_LEAK',
    'a skill still present in the global book but excluded from this accepted cell cannot reach run rows');
  assert.equal(excludedProviderCalls, 1);

  let missingClassProviderCalls = 0;
  const missingClassProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => {
      missingClassProviderCalls += 1;
      return { complete: true, actions: [] };
    },
    runtimeCoverageCell
  );
  assert.throws(() => missingClassProvider(roster, 'missing-actor', context),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST',
    'missing actor/class identity cannot fall back to a global skill set');
  assert.equal(missingClassProviderCalls, 0,
    'the raw R550 provider is not called when actor-class scope is unknown');

  const incompleteProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => ({ complete: false, actions: [] }),
    runtimeCoverageCell
  );
  assert.throws(() => incompleteProvider(roster, 'cleric-1', context),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RUNTIME_PROVIDER_INCOMPLETE',
    'an incomplete R550 action set cannot be represented as accepted coverage');

  let inheritedGetterCalls = 0;
  const inheritedScopes = Object.create({
    get Cleric() {
      inheritedGetterCalls += 1;
      return ['Slash'];
    }
  });
  const inheritedScopeProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => ({ complete: true, actions: [] }),
    { supportedSkillNamesByClass: inheritedScopes }
  );
  assert.throws(() => inheritedScopeProvider(roster, 'cleric-1', context),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST',
    'an inherited class allowlist must not be accepted');
  assert.equal(inheritedGetterCalls, 0,
    'class allowlist lookup must not invoke inherited accessors');

  let ownGetterCalls = 0;
  const accessorScopes = {};
  Object.defineProperty(accessorScopes, 'Cleric', {
    get() {
      ownGetterCalls += 1;
      return ['Slash'];
    }
  });
  const accessorScopeProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => ({ complete: true, actions: [] }),
    { supportedSkillNamesByClass: accessorScopes }
  );
  assert.throws(() => accessorScopeProvider(roster, 'cleric-1', context),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST',
    'an accessor-backed class allowlist must fail closed');
  assert.equal(ownGetterCalls, 0,
    'own class allowlist accessors must not execute');

  const sparseAllowlist = ['Slash'];
  sparseAllowlist.length = 2;
  const sparseScopeProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => ({ complete: true, actions: [] }),
    { supportedSkillNamesByClass: { Cleric: sparseAllowlist } }
  );
  assert.throws(() => sparseScopeProvider(roster, 'cleric-1', context),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST',
    'sparse allowlist entries cannot silently become skill names');
}

// The allowlist and R550 output boundary is descriptor-only: neither array
// length/index nor result/action skill metadata may execute caller getters.
{
  const proxyRoster = [
    { id: 'cleric-1', class: 'Cleric' },
    { id: 'paladin-1', class: 'Paladin' }
  ];
  const proxyContext = { scenarioId: 'r489-proxy-runtime-allowlist' };
  const proxyCoverageCell = {
    supportedSkillNamesByClass: { Cleric: ['Revive', 'Slash'], Paladin: ['Slash'] }
  };
  const getTrapCalls = { allowlist: 0, result: 0, actions: 0, action: 0 };
  const allowlistWithGetTrap = new Proxy(['Revive', 'Slash'], {
    get(target, key, receiver) {
      getTrapCalls.allowlist += 1;
      if (key === 'length') return 0;
      return Reflect.get(target, key, receiver);
    }
  });
  const actionWithGetTrap = new Proxy({ skill: 'Revive' }, {
    get(target, key, receiver) {
      getTrapCalls.action += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  const actionsWithGetTrap = new Proxy([actionWithGetTrap, { skill: 'Slash' }], {
    get(target, key, receiver) {
      getTrapCalls.actions += 1;
      if (key === 'length') return 0;
      return Reflect.get(target, key, receiver);
    }
  });
  const resultWithGetTrap = new Proxy({ complete: true, actions: actionsWithGetTrap }, {
    get(target, key, receiver) {
      getTrapCalls.result += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  const descriptorOnlyProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => resultWithGetTrap,
    { supportedSkillNamesByClass: { Cleric: allowlistWithGetTrap } }
  );
  assert.strictEqual(descriptorOnlyProvider(proxyRoster, 'cleric-1', proxyContext), resultWithGetTrap,
    'own descriptors preserve a valid proxied allowlist and provider result without ordinary reads');
  assert.deepEqual(getTrapCalls, { allowlist: 0, result: 0, actions: 0, action: 0 },
    'array length and provider fields are never read through Proxy get traps');

  let allowlistLengthDescriptorCalls = 0;
  const throwingAllowlistLength = new Proxy(['Slash'], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') {
        allowlistLengthDescriptorCalls += 1;
        throw new Error('synthetic allowlist length descriptor trap');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const throwingAllowlistProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => ({ complete: true, actions: [] }),
    { supportedSkillNamesByClass: { Cleric: throwingAllowlistLength } }
  );
  assert.throws(() => throwingAllowlistProvider(proxyRoster, 'cleric-1', proxyContext),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST',
    'a throwing allowlist length descriptor fails closed with the fixed coverage code');
  assert.equal(allowlistLengthDescriptorCalls, 1,
    'allowlist length descriptor reflection is attempted exactly once');

  let actionsLengthDescriptorCalls = 0;
  const throwingActionsLength = new Proxy([{ skill: 'Slash' }], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') {
        actionsLengthDescriptorCalls += 1;
        throw new Error('synthetic action length descriptor trap');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const throwingActionsLengthProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => ({ complete: true, actions: throwingActionsLength }),
    proxyCoverageCell
  );
  assert.throws(() => throwingActionsLengthProvider(proxyRoster, 'cleric-1', proxyContext),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RUNTIME_PROVIDER_INCOMPLETE',
    'a throwing R550 action length descriptor fails closed with the fixed provider code');
  assert.equal(actionsLengthDescriptorCalls, 1,
    'R550 action length descriptor reflection is attempted exactly once');

  let actionIndexDescriptorCalls = 0;
  const throwingActionIndex = new Proxy([{ skill: 'Slash' }], {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') {
        actionIndexDescriptorCalls += 1;
        throw new Error('synthetic action index descriptor trap');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const throwingActionIndexProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => ({ complete: true, actions: throwingActionIndex }),
    proxyCoverageCell
  );
  assert.throws(() => throwingActionIndexProvider(proxyRoster, 'cleric-1', proxyContext),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RUNTIME_PROVIDER_INCOMPLETE',
    'a throwing R550 action slot descriptor fails closed with the fixed provider code');
  assert.equal(actionIndexDescriptorCalls, 1,
    'R550 action slot descriptor reflection is attempted exactly once');

  const accessorFailures = [];
  const accessorSkill = {};
  Object.defineProperty(accessorSkill, 'name', {
    enumerable: true,
    get() { accessorFailures.push('skill.name'); return 'Slash'; }
  });
  const accessorActionSkill = {};
  Object.defineProperty(accessorActionSkill, 'skill', {
    enumerable: true,
    get() { accessorFailures.push('action.skill'); return 'Slash'; }
  });
  const accessorActionSkillName = {};
  Object.defineProperty(accessorActionSkillName, 'skillName', {
    enumerable: true,
    get() { accessorFailures.push('action.skillName'); return 'Slash'; }
  });
  for (const [label, action] of [
    ['skill name accessor', { skill: accessorSkill }],
    ['skill accessor', accessorActionSkill],
    ['skillName accessor', accessorActionSkillName]
  ]) {
    const accessorActionProvider = Runner.createCoverageBoundLegalActionsProvider(
      () => ({ complete: true, actions: [action] }),
      proxyCoverageCell
    );
    assert.throws(() => accessorActionProvider(proxyRoster, 'cleric-1', proxyContext),
      error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RUNTIME_PROVIDER_INCOMPLETE',
      label + ' is rejected before candidate membership can read it');
  }
  assert.deepEqual(accessorFailures, [],
    'action.skill, action.skill.name and action.skillName accessors are never invoked');

  const accessorResult = {};
  Object.defineProperties(accessorResult, {
    complete: {
      enumerable: true,
      get() { accessorFailures.push('result.complete'); return true; }
    },
    actions: {
      enumerable: true,
      get() { accessorFailures.push('result.actions'); return []; }
    }
  });
  const accessorResultProvider = Runner.createCoverageBoundLegalActionsProvider(
    () => accessorResult,
    proxyCoverageCell
  );
  assert.throws(() => accessorResultProvider(proxyRoster, 'cleric-1', proxyContext),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RUNTIME_PROVIDER_INCOMPLETE',
    'accessor-backed R550 completeness/action fields are rejected');
  assert.deepEqual(accessorFailures, [],
    'R550 result accessors are never invoked');
}
assert.throws(() => Runner.buildLoadoutManifests(api, {
  actorLoadoutManifestFactory: input => input
}, {
  matchMode: '1v1', scenarioId: 'r489-empty-class', initialStateCluster: 'cluster', randomSeed: 1,
  initialState: [{ id: 'paladin-1', class: 'Paladin', side: 'ally' }]
}, { ...validatedCells[0], supportedSkillNamesByClass: { Paladin: [] } }),
error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST',
'production loadout preparation must not silently fall back to a full canonical kit');

const missingDomainCells = structuredClone(coverageCells);
missingDomainCells[0].domains.pop();
missingDomainCells[0].declaredDomainCount -= 1;
assert.throws(() => Runner.validateCandidateCoverageDomains(
  { cells: missingDomainCells }, candidateBinding, skillBook),
error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_INCOMPLETE',
'one omitted canonical class-skill membership must invalidate the receipt');

const duplicateDomainCells = structuredClone(coverageCells);
duplicateDomainCells[0].domains[1] = structuredClone(duplicateDomainCells[0].domains[0]);
assert.throws(() => Runner.validateCandidateCoverageDomains(
  { cells: duplicateDomainCells }, candidateBinding, skillBook),
error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_IDENTITY_MISMATCH'
  || error?.code === 'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_DUPLICATE',
'duplicate class-skill identities must be rejected');

const wrongIdentityCells = structuredClone(coverageCells);
wrongIdentityCells[0].domains[0].skillDescriptorSha256 = '0'.repeat(64);
assert.throws(() => Runner.validateCandidateCoverageDomains(
  { cells: wrongIdentityCells }, candidateBinding, skillBook),
error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_DOMAIN_IDENTITY_MISMATCH',
'descriptor substitution must be rejected');

const noSupportCells = makeCoverageCells(candidateBinding, { allExcluded: true });
assert.throws(() => Runner.validateCandidateCoverageDomains(
  { cells: noSupportCells }, candidateBinding, skillBook),
error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_ALL_EXCLUDED',
'all-excluded cells cannot be labelled complete');

const reviveCell = structuredClone(coverageCells[0]);
const reviveDomain = reviveCell.domains.find(domain => domain.descriptorKind === 'revive');
assert.ok(reviveDomain, 'the canonical kit inventory must include Revive');
delete reviveDomain.recipientStateCoverage;
assert.throws(() => Runner.validateCandidateCoverageDomains(
  { cells: [reviveCell, ...structuredClone(coverageCells.slice(1))] }, candidateBinding, skillBook),
error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_REVIVE_TARGET_STATE_INCOMPLETE',
'Revive cannot be admitted without a complete typed same-response recipient-state set');

const opposingReviveCells = structuredClone(coverageCells);
const opposingReviveDomain = opposingReviveCells[0].domains.find(domain => domain.descriptorKind === 'revive');
const opposingTargetKey = opposingReviveDomain.recipientStateCoverage.targets
  .find(target => target.targetSide === 'enemy').targetKey;
const opposingCandidate = opposingReviveDomain.candidateSet[0];
opposingCandidate.targetKey = opposingTargetKey;
opposingCandidate.actorSide = 'ally';
opposingCandidate.actorSideSourcePath = 'turn.side';
opposingCandidate.targetSide = 'enemy';
opposingCandidate.targetSideSourcePath = 'teams.enemy.players_by_num';
opposingCandidate.sameSideAsActor = false;
opposingCandidate.recipientSetSha256 = opposingReviveDomain.recipientStateCoverage.recipientSetSha256;
opposingReviveDomain.candidateSetSha256 = Runner.digest(opposingReviveDomain.candidateSet);
assert.throws(() => Runner.validateCandidateCoverageDomains(
  { cells: opposingReviveCells }, candidateBinding, skillBook),
error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_REVIVE_TARGET_STATE_INCOMPLETE',
'an otherwise-dead opposing combatant must not satisfy the same-side Revive recipient contract');

const promotedAegis = structuredClone(coverageCells);
const aegis = promotedAegis[0].domains.find(domain => domain.skillName === 'Aegis Intervention');
if (aegis) {
  aegis.disposition = 'supported_complete';
  aegis.reasonCode = null;
  aegis.reason = null;
  aegis.candidateCompleteness = 'complete';
  aegis.candidateSet = [makeCandidate(aegis, promotedAegis[0].cellKey, 'enemy:1')];
  aegis.candidateCount = 1;
  aegis.candidateSetSha256 = Runner.digest(aegis.candidateSet);
  assert.throws(() => Runner.validateCandidateCoverageDomains(
    { cells: promotedAegis }, candidateBinding, skillBook),
  error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_SKILL_SEMANTICS_UNRESOLVED',
  'Aegis cannot be promoted because its descriptor kind happens to be atk');
}

for (const domainName of ['Heal', 'Sanctified Breach']) {
  const promoted = structuredClone(coverageCells);
  const domain = promoted[0].domains.find(row =>
    row.skillName === domainName || (domainName === 'Heal' && row.descriptorKind === 'heal')
      || (domainName === 'Sanctified Breach' && row.descriptorKind === 'support'));
  if (domain) {
    domain.disposition = 'supported_complete';
    domain.reasonCode = null;
    domain.reason = null;
    domain.candidateCompleteness = 'complete';
    domain.candidateSet = [makeCandidate(domain, promoted[0].cellKey, 'target:unsupported')];
    domain.candidateCount = 1;
    domain.candidateSetSha256 = Runner.digest(domain.candidateSet);
    assert.throws(() => Runner.validateCandidateCoverageDomains(
      { cells: promoted }, candidateBinding, skillBook),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_SKILL_SEMANTICS_UNRESOLVED',
    domainName + ' cannot be promoted by generic action-kind evidence');
  }
}

const tamperedCandidateCells = structuredClone(coverageCells);
const supportedDomain = tamperedCandidateCells[0].domains.find(domain => domain.skillName === 'Slash');
supportedDomain.candidateSetSha256 = '0'.repeat(64);
assert.throws(() => Runner.validateCandidateCoverageDomains(
  { cells: tamperedCandidateCells }, candidateBinding, skillBook),
error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_CANDIDATE_DIGEST_MISMATCH',
'candidate rows must match their deterministic complete-set digest');

const receiptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-r489-'));
try {
  const receiptPath = path.join(receiptDir, 'candidate-coverage.json');
  const commentId = 489123456;
  const evidenceUrl = 'https://github.com/AEG-1/veyra-model/issues/489#issuecomment-' + commentId;
  const evidenceCreatedAt = '2026-12-10T12:00:00Z';
  const payload = {
    schema: 'veyra.plan07.stage_d.candidate_coverage_receipt.r489.v1',
    version: 1,
    status: 'accepted',
    scope: 'r557_v3_training_only',
    coverageMode: 'complete_declared_domain_inventory_with_explicit_exclusions',
    candidateCompletenessMode: 'complete_declared_class_skill_domain_inventory',
    claim: 'complete_for_all_declared_training_domains',
    binding: candidateBinding,
    cells: coverageCells
  };
  const receiptSha256 = Runner.digest(payload);
  const evidenceFields = [
    'Decision: ACCEPTED',
    'Scope: r557_v3_training_only_candidate_coverage',
    'Receipt SHA-256: ' + receiptSha256,
    'Reviewed Stage D Identity SHA-256: ' + candidateBinding.stageDLockIdentitySha256,
    'Reviewed Stage D Protocol SHA-256: ' + candidateBinding.stageDProtocolSha256,
    'Reviewed Legal Action Provider ID: ' + candidateBinding.legalActionProvider.id,
    'Reviewed Legal Action Provider Config SHA-256: ' + candidateBinding.legalActionProvider.configSha256,
    'Reviewed Provider Source Identity SHA-256: ' + candidateBinding.legalActionProvider.sourceIdentitySha256,
    'Reviewed R557 Seed Manifest SHA-256: ' + candidateBinding.r557.seedManifestSha256,
    'Reviewed Class-skill Domain Inventory SHA-256: ' + candidateBinding.classSkillDomainInventorySha256,
    'Reviewed Coverage Test Identity SHA-256: ' + candidateBinding.coverageTestIdentitySha256,
    'Reviewed Cell Keys: ' + candidateBinding.cellKeys.join(','),
    'Reviewed Class-skill Domain Count: ' + candidateBinding.classSkillDomains.length
  ];
  const approval = {
    issueNumber: 489,
    decision: 'ACCEPTED',
    scope: 'r557_v3_training_only_candidate_coverage',
    reviewerLogin: 'dusk-wolf',
    evidenceUrl,
    reviewedReceiptSha256: receiptSha256,
    reviewedStageDIdentitySha256: candidateBinding.stageDLockIdentitySha256,
    reviewedStageDProtocolSha256: candidateBinding.stageDProtocolSha256,
    reviewedLegalActionProviderId: candidateBinding.legalActionProvider.id,
    reviewedLegalActionProviderConfigSha256: candidateBinding.legalActionProvider.configSha256,
    reviewedProviderSourceIdentitySha256: candidateBinding.legalActionProvider.sourceIdentitySha256,
    reviewedSeedManifestSha256: candidateBinding.r557.seedManifestSha256,
    reviewedClassSkillDomainInventorySha256: candidateBinding.classSkillDomainInventorySha256,
    reviewedCoverageTestIdentitySha256: candidateBinding.coverageTestIdentitySha256,
    reviewedCellKeys: candidateBinding.cellKeys,
    reviewedClassSkillDomainCount: candidateBinding.classSkillDomains.length,
    acceptedAt: evidenceCreatedAt
  };
  const evidenceComment = {
    id: commentId,
    issue_url: 'https://api.github.com/repos/AEG-1/veyra-model/issues/489',
    html_url: evidenceUrl,
    user: { login: 'dusk-wolf' },
    body: evidenceFields.map(field => '- ' + field).join('\n'),
    created_at: evidenceCreatedAt,
    updated_at: evidenceCreatedAt
  };
  const fetchEvidence = async (url, options) => {
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer test-read-only-token');
    if (url === 'https://api.github.com/repos/AEG-1/veyra-model/issues/489') {
      return {
        ok: true,
        json: async () => ({ number: 489, assignees: [{ login: 'replithater' }] })
      };
    }
    assert.equal(url, 'https://api.github.com/repos/AEG-1/veyra-model/issues/comments/' + commentId);
    return { ok: true, json: async () => structuredClone(evidenceComment) };
  };
  const receipt = {
    ...payload,
    receiptSha256,
    approval
  };
  fs.writeFileSync(receiptPath, JSON.stringify(receipt));
  const verifiedReceipt = await Runner.validateCandidateCoverageReceiptR489(api, receiptPath, {
    fetchImpl: fetchEvidence,
    githubToken: 'test-read-only-token'
  });
  assert.equal(verifiedReceipt.receiptSha256, receiptSha256);
  assert.equal(verifiedReceipt.cells.length, 6);
  assert.ok(verifiedReceipt.cells.every(cell => cell.receiptSha256 === receiptSha256));

  const diagnosticReceipt = { ...receipt, candidateCompletenessMode: 'known_subset_diagnostic' };
  fs.writeFileSync(receiptPath, JSON.stringify(diagnosticReceipt));
  await assert.rejects(Runner.validateCandidateCoverageReceiptR489(api, receiptPath, {
    fetchImpl: fetchEvidence,
    githubToken: 'test-read-only-token'
  }), error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_BINDING_MISMATCH',
  'the PR-only known-subset diagnostic must never satisfy R489');

  fs.writeFileSync(receiptPath, JSON.stringify(receipt));
  const duplicateDecisionComment = {
    ...evidenceComment,
    body: evidenceComment.body + '\nDecision: REJECTED'
  };
  await assert.rejects(Runner.verifyCandidateCoverageAcceptanceEvidence(
    approval, candidateBinding, receiptSha256, {
      fetchImpl: async (url, options) => {
        assert.equal(options.method, 'GET');
        if (url === 'https://api.github.com/repos/AEG-1/veyra-model/issues/489') {
          return {
            ok: true,
            json: async () => ({ number: 489, assignees: [{ login: 'replithater' }] })
          };
        }
        assert.equal(url, 'https://api.github.com/repos/AEG-1/veyra-model/issues/comments/' + commentId);
        return {
          ok: true,
          json: async () => structuredClone(duplicateDecisionComment)
        };
      },
      githubToken: 'test-read-only-token'
    }), error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED',
  'duplicate or contradictory #489 decisions must fail closed');

  await assert.rejects(Runner.verifyCandidateCoverageAcceptanceEvidence(
    { ...approval, reviewerLogin: 'replithater' }, candidateBinding, receiptSha256, {
      fetchImpl: async (url, options) => {
        assert.equal(options.method, 'GET');
        if (url === 'https://api.github.com/repos/AEG-1/veyra-model/issues/489') {
          return {
            ok: true,
            json: async () => ({ number: 489, assignees: [{ login: 'replithater' }] })
          };
        }
        return {
          ok: true,
          json: async () => structuredClone({
            ...evidenceComment,
            user: { login: 'replithater' }
          })
        };
      },
      githubToken: 'test-read-only-token'
    }), error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_APPROVAL_UNVERIFIED',
  'the assigned #489 workstream owner cannot self-accept their own candidate-coverage audit');
} finally {
  fs.rmSync(receiptDir, { recursive: true, force: true });
}

const missingReceiptPath = path.join(os.tmpdir(), 'veyra-missing-r489-' + process.pid + '.json');
await assert.rejects(Runner.validateCandidateCoverageReceiptR489(api, missingReceiptPath),
  error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RECEIPT_MISSING',
  'an absent peer-reviewed coverage receipt must not authorize Stage D');

// Exercise the second production gate even when protected main intentionally
// has no frozen lock file. The fixture is synthetic and only stubs the exact
// read-only #488 approval comment; the absent #489 receipt must stop both
// production entry points before prepareTrainingRunInputsInternal can build
// an R557 root bundle.
const dualGateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-r488-r489-dual-gate-'));
const dualGateLockPath = path.join(dualGateDir, 'approved-training-lock.json');
const syntheticApprovedLock = {
  ...structuredClone(proposedLock),
  status: 'frozen',
  executionAuthorized: true,
  approval: validApproval
};
delete syntheticApprovedLock.lockSha256;
const LearningForLockDigest = require('../training/pipeline/engine_selfplay_learning.js');
syntheticApprovedLock.lockSha256 = LearningForLockDigest.digest(syntheticApprovedLock);
fs.writeFileSync(dualGateLockPath, JSON.stringify(syntheticApprovedLock));

const originalGlobalFetch = globalThis.fetch;
const originalGithubToken = process.env.GITHUB_TOKEN;
let gate0ApprovalCommentReads = 0;
let rootProviderInitializations = 0;
// The maintained API is frozen and exports this function as a
// non-configurable, non-writable own property. Shadow it on an inheriting
// test wrapper instead of Proxy-wrapping the frozen property (which violates
// the Proxy get invariant).
const rootGuardApi = Object.create(api);
Object.defineProperty(rootGuardApi, 'createVeyraOfflineSelfPlayNativeLegalActionProviderR501', {
  configurable: true,
  value: (...args) => {
    rootProviderInitializations += 1;
    return Reflect.apply(api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501, api, args);
  }
});
const fetchGate0Approval = makeEvidenceFetch(validEvidenceComment);
globalThis.fetch = async (url, options) => {
  gate0ApprovalCommentReads += 1;
  return fetchGate0Approval(url, options);
};
process.env.GITHUB_TOKEN = 'test-read-only-token';
try {
  const verifiedSyntheticLock = await Runner.validateTrainingRunLock(rootGuardApi, dualGateLockPath);
  assert.equal(verifiedSyntheticLock.status, 'frozen');
  assert.equal(verifiedSyntheticLock.executionAuthorized, true);
  assert.equal(gate0ApprovalCommentReads, 1,
    'the synthetic frozen lock must verify its exact repository-owner #488 decision comment');
  const lockValidationProviderCount = rootProviderInitializations;
  assert.equal(lockValidationProviderCount, 1,
    'the approved-lock identity check constructs exactly one provider for its frozen identity');

  await assert.rejects(
    Runner.prepareTrainingRunInputs(rootGuardApi, dualGateLockPath, missingReceiptPath),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RECEIPT_MISSING',
    'an owner-approved #488 lock alone must not reach production root preparation without #489'
  );
  assert.equal(gate0ApprovalCommentReads, 2,
    'prepareTrainingRunInputs must verify Gate 0 before failing at the separate #489 receipt gate');
  assert.equal(rootProviderInitializations, lockValidationProviderCount + 1,
    'prepareTrainingRunInputs may reconstruct the lock identity but must not initialize any cell providers or build R557 roots before #489 passes');

  const providerCountBeforeDirectRun = rootProviderInitializations;
  await assert.rejects(
    Runner.runTrainingRun(rootGuardApi, {
      lockPath: dualGateLockPath,
      candidateCoverageReceiptPath: missingReceiptPath
    }),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RECEIPT_MISSING',
    'direct runTrainingRun must independently enforce #489 after a valid #488 approval'
  );
  assert.equal(gate0ApprovalCommentReads, 3,
    'runTrainingRun must also verify Gate 0 before failing at the separate #489 receipt gate');
  assert.equal(rootProviderInitializations, providerCountBeforeDirectRun + 1,
    'runTrainingRun must not invoke the internal R557 root preparer or initialize per-cell providers before #489 passes');
} finally {
  globalThis.fetch = originalGlobalFetch;
  if (originalGithubToken == null) delete process.env.GITHUB_TOKEN;
  else process.env.GITHUB_TOKEN = originalGithubToken;
  fs.rmSync(dualGateDir, { recursive: true, force: true });
}

if (!fs.existsSync(lockPath)) {
  await assert.rejects(Runner.validateTrainingRunLock(api),
    error => error?.code === 'STAGE_D_LOCK_MISSING',
    'the identity proposal must not authorize training by itself');
  await assert.rejects(Runner.prepareTrainingRunInputs(api),
    error => error?.code === 'STAGE_D_LOCK_MISSING',
    'root production must fail closed until the frozen identity lock is committed');
  await assert.rejects(Runner.runTrainingRun(api),
    error => error?.code === 'STAGE_D_LOCK_MISSING',
    'the execution entrypoint must fail at Gate 0 before any root preparation');
  console.log('VEYRA_TRAINING_LOCK_BEGIN');
  console.log(JSON.stringify(proposedLock));
  console.log('VEYRA_TRAINING_LOCK_END');
} else {
  const approvedLock = await Runner.validateTrainingRunLock(api);
  assert.equal(approvedLock.status, 'frozen');
  assert.equal(approvedLock.executionAuthorized, true);
  assert.equal(approvedLock.approval.issueNumber, 488);
  assert.equal(approvedLock.approval.reviewedIdentitySha256, proposedLock.identitySha256);
  await assert.rejects(
    Runner.prepareTrainingRunInputs(api, lockPath, missingReceiptPath),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RECEIPT_MISSING',
    'even an accepted Gate 0 lock is insufficient without a separately accepted R489 receipt'
  );
  await assert.rejects(
    Runner.runTrainingRun(api, { lockPath, candidateCoverageReceiptPath: missingReceiptPath }),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_RECEIPT_MISSING',
    'runTrainingRun must enforce R489 before invoking the R557 preparer'
  );
}

const originalActions = process.env.GITHUB_ACTIONS;
const originalEvent = process.env.GITHUB_EVENT_NAME;
try {
  process.env.GITHUB_ACTIONS = 'true';
  process.env.GITHUB_EVENT_NAME = 'push';
  assert.throws(() => Runner.prepareTrainingRunInputsForIntegrationTest(api),
    error => error?.code === 'STAGE_D_TEST_ONLY_ROOT_PREPARATION_NOT_AUTHORIZED',
    'the PR-only known-subset harness must not run on push/main');
} finally {
  if (originalActions == null) delete process.env.GITHUB_ACTIONS;
  else process.env.GITHUB_ACTIONS = originalActions;
  if (originalEvent == null) delete process.env.GITHUB_EVENT_NAME;
  else process.env.GITHUB_EVENT_NAME = originalEvent;
}

const featureSkillBook = require('../data/skill_book.json');
const skillNames = Object.keys(featureSkillBook.skills).sort();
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
assert.equal(Runner.parseArgs(['--check-entry-gates']).checkEntryGates, true);
assert.throws(() => Runner.parseArgs(['--final-test']), /unsupported command-line option/,
  'the training runner must not expose an option to inspect or materialize a later partition');

console.log('Stage D training-runner contract passed: R557 v3 training-only 12-root manifest, six R419 cells, 72 Tier-1 scheduler-bound root receipts, 144 paired branch scenarios, unknown-vs-zero feature semantics, and no later-split CLI option');

}

main().catch(error => {
  process.stderr.write(String(error?.stack || error) + '\n');
  process.exitCode = 1;
});
