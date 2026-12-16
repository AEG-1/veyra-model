'use strict';

// Exercise the maintained R557 -> R550/R173 -> R273 -> R369 path on one
// bounded 5v5 cell and training roots only. This is execution evidence, not
// qualification. Eleven roots provide a bounded sample capable of exceeding
// the R369 WPR minimum when paired matches complete; floor failures stay visible.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const api = require(path.join(ROOT, 'dist/veyra-headless-runtime-r508.cjs'));
const Runner = require('../scripts/run_stage_d_training.js');
const skillBook = require('../data/skill_book.json');
const trainingLockPath = path.join(ROOT, 'data', 'plan07_stage_d_training_run_lock_r557_v3.json');

// Unknown outcomes are excludable only after the final event is proven to be
// the terminal event for this exact branch and final-state digest. These
// negative controls must stay independent of any R557 partition access.
{
  const finalState = { matchId: 'terminal-contract-fixture', turnNo: 7, winnerSide: null };
  const finalStateHash = Runner.digest(finalState);
  const row = {
    branchId: 'branch-terminal-contract',
    terminalEventId: 'branch-terminal-contract:terminal',
    finalStateHash,
    winnerSide: null,
    draw: null,
    outcomeKnown: false
  };
  const terminalEvent = {
    eventId: row.terminalEventId,
    type: 'terminal',
    branchId: row.branchId,
    finalStateHash,
    winnerSide: null,
    draw: null,
    outcomeKnown: false
  };
  const trace = {
    branchId: row.branchId,
    finalState,
    events: [terminalEvent]
  };
  assert.strictEqual(
    Runner.validatePrimaryActionTerminalTrace(row, trace, 'fixture-action'),
    terminalEvent
  );
  assert.throws(() => Runner.projectPrimaryActionTerminalOutcome(row, terminalEvent),
    error => error?.code === 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN');

  // Unknownness is not a generic fallback: missing or non-null terminal
  // outcome fields remain malformed trace evidence, not candidate exclusions.
  for (const malformedUnknown of [
    { ...terminalEvent, winnerSide: undefined },
    { ...terminalEvent, draw: undefined },
    { ...terminalEvent, draw: false }
  ]) {
    assert.throws(() => Runner.projectPrimaryActionTerminalOutcome(row, malformedUnknown),
      error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH');
  }
  for (const malformedSummary of [
    { ...row, winnerSide: undefined },
    { ...row, draw: undefined },
    { ...row, winnerSide: 'ally' }
  ]) {
    assert.throws(() => Runner.projectPrimaryActionTerminalOutcome(malformedSummary, terminalEvent),
      error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH');
  }

  assert.throws(() => Runner.validatePrimaryActionTerminalTrace(row, {
    ...trace,
    events: [{ ...terminalEvent, type: 'status' }]
  }, 'fixture-action'), error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
  'an ordinary last event cannot be downgraded to an excluded unresolved terminal outcome');
  assert.throws(() => Runner.validatePrimaryActionTerminalTrace(row, {
    ...trace,
    events: [{ ...terminalEvent, eventId: 'foreign-branch:terminal' }]
  }, 'fixture-action'), error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
  'a terminal event from a foreign branch cannot pass on a coincidentally identical final-state digest');
  assert.throws(() => Runner.validatePrimaryActionTerminalTrace({
    ...row,
    terminalEventId: 'foreign-branch:terminal'
  }, trace, 'fixture-action'), error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
  'the branch row terminalEventId must agree with the terminal trace event identity');
  assert.throws(() => Runner.validatePrimaryActionTerminalTrace(row, {
    ...trace,
    events: []
  }, 'fixture-action'), error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
  'a missing terminal event is a root-level trace failure');
  assert.throws(() => Runner.validatePrimaryActionTerminalTrace(row, {
    ...trace,
    branchId: 'different-branch'
  }, 'fixture-action'), error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
  'the terminal event must remain bound to the candidate branch');
  assert.throws(() => Runner.validatePrimaryActionTerminalTrace(row, {
    ...trace,
    events: [{ ...terminalEvent, finalStateHash: Runner.digest({ mismatch: true }) }]
  }, 'fixture-action'), error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
  'the terminal event must remain bound to the actual final state');
}

async function main() {
let prepared = null;
if (!fs.existsSync(trainingLockPath)) {
  await assert.rejects(Runner.prepareTrainingRunInputs(api),
    error => error?.code === 'STAGE_D_LOCK_MISSING',
    'production root preparation must reject without the frozen run lock');
  if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_EVENT_NAME === 'pull_request') {
    // This is a bounded, non-persisted CI integration diagnostic, not a
    // training-run authorization. The production entry point remains locked.
    prepared = Runner.prepareTrainingRunInputsForIntegrationTest(api);
  } else {
    console.log('Stage D one-cell integration not run outside pull-request CI: no approved #488 training lock.');
  }
} else {
  const approvedLock = await Runner.validateTrainingRunLock(api);
  assert.equal(approvedLock.approval.issueNumber, 488);
  prepared = await Runner.prepareTrainingRunInputs(api);
}
if (prepared) {
assert.equal(prepared.runScope, 'training');
assert.equal(prepared.trainingSeeds.length, 12);
assert.equal(prepared.rootClusterManifest.splitManifest.trainingClusters.length, 12);
assert.equal(prepared.rootClusterManifest.splitManifest.modelSelectionClusters.length, 0);
assert.equal(prepared.rootClusterManifest.splitManifest.calibrationClusters.length, 0);
assert.equal(prepared.rootClusterManifest.splitManifest.finalTestClusters.length, 0);

const sourceCell = prepared.preparedCells.find(cell => cell.key === 'engine_vs_defense_ai::5v5');
assert.ok(sourceCell, 'the bounded integration cell must exist');
const selectedRoots = sourceCell.scenarios.slice(0, 11);
assert.equal(selectedRoots.length, 11);
assert.ok(selectedRoots.every(scenario => scenario.splitPartition === 'training'));
const selectedClusters = new Set(selectedRoots.map(scenario => scenario.initialStateCluster));
assert.equal(selectedClusters.size, 11);

const testCell = {
  ...sourceCell,
  scenarios: selectedRoots,
  rootDecisionReceipts: sourceCell.rootDecisionReceipts.filter(row =>
    selectedClusters.has(row.initialStateCluster)),
  actionOracleScenarios: sourceCell.actionOracleScenarios.filter(scenario =>
    selectedClusters.has(scenario.initialStateCluster))
};
assert.equal(testCell.rootDecisionReceipts.length, 11);
assert.equal(testCell.actionOracleScenarios.length, 22);

const candidateDomainDiagnostics = selectedRoots.map(scenario => {
  const actorId = String(scenario.initialActorId);
  const actor = scenario.initialState.find(unit => String(unit.id) === actorId);
  const manifests = testCell.actorLoadoutManifestsByScenarioId.get(scenario.scenarioId);
  const rootRecord = testCell.rootDecisionReceipts.find(row => row.scenarioId === scenario.scenarioId);
  const base = {
    scenarioId: scenario.scenarioId,
    initialStateCluster: scenario.initialStateCluster,
    seed: scenario.randomSeed,
    actorId,
    actorClass: actor?.class ?? null,
    actorResourceName: actor?.advancedResourceName ?? null,
    actorResource: actor?.resource ?? null,
    actorTokens: actor?.tokens ?? null,
    actorStunTurns: actor?.stunTurns ?? null,
    manifestSkillNames: manifests?.find(row => row.actorId === actorId)?.skillNames ?? []
  };
  try {
    const actionSet = testCell.legalActionsProvider(scenario.initialState, actorId, {
      scenarioId: scenario.scenarioId,
      phase: 'counterfactual_root_preflight'
    });
    assert.equal(actionSet.complete, true);
    assert.equal(actionSet.coverage.candidateAudit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
    assert.equal(actionSet.coverage.trainingEligible, false);
    for (const action of actionSet.actions) {
      const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
      if (skillName === 'Slash') {
        assert.equal(action.tokenTransition, undefined,
          'zero-cost Slash must not carry the R501 no-op token ledger into R173');
        assert.equal(action.tokenTransitionEvidence, undefined);
      }
    }
    return {
      ...base,
      disposition: 'supported_tier1_diagnostic',
      actionCount: actionSet.actions.length,
      actionSkills: [...new Set(actionSet.actions.map(action =>
        typeof action.skill === 'string' ? action.skill : action.skill?.name).filter(Boolean))].sort()
    };
  } catch (error) {
    let auditSummary = null;
    if (rootRecord?.receipt && Array.isArray(manifests)) {
      try {
        const audit = sourceCell.offlineProvider.legalSiblingAuditFactory({
          receipt: rootRecord.receipt,
          roster: scenario.initialState,
          mode: sourceCell.matchMode,
          offlineActorLoadoutManifests: manifests
        });
        auditSummary = {
          perSkill: audit.perSkill.map(row => ({
            skillName: row.skillName,
            status: row.status ?? row.disposition ?? null,
            matched: row.matched ?? null,
            reasonCode: row.reasonCode ?? null,
            reason: row.reason ?? null,
            targetDomain: row.targetDomain ?? null,
            expectedCandidateCount: Array.isArray(row.expected) ? row.expected.length : null,
            actualCandidateCount: Array.isArray(row.actual) ? row.actual.length : null,
            candidateActionCount: row.candidateActionCount ?? row.actionCount ?? null
          }))
        };
      } catch (auditError) {
        auditSummary = {
          errorCode: auditError.code || 'R514_AUDIT_ERROR',
          errorMessage: String(auditError.message || auditError).slice(0, 180)
        };
      }
    }
    return {
      ...base,
      disposition: 'blocked_no_exact_candidate',
      code: error.code || 'R550_CANDIDATE_ERROR',
      message: String(error.message || error).slice(0, 180),
      r511Dispositions: (rootRecord?.receipt?.skillDispositionReport || []).map(row => ({
        skillName: row.skillName,
        status: row.status,
        reasonCode: row.reasonCode ?? null,
        reason: row.reason ?? null,
        unresolvedGates: row.unresolvedGates ?? [],
        unresolvedInputs: row.unresolvedInputs ?? [],
        unresolvedGateDetails: Array.isArray(row.evidence?.unresolvedGateDetails)
          ? row.evidence.unresolvedGateDetails.map(gate => ({
            gateName: gate.gateName,
            reason: gate.reason
          })) : []
      })),
      r514: auditSummary
    };
  }
});
console.log('Stage D bounded root candidate audit:', JSON.stringify(candidateDomainDiagnostics));

// The root-010 Judgment Seal boundary is skill/resource scoped, not a global
// class-kit rule. Root 002 is a Cleric/Oath state: its Tier-1 manifest lists the
// skill, but R182's exact 5v5 Grace/Zeal pair scope does not admit it. Root 010
// is an Inquisitor/Grace state and therefore exposes the Judgment Seal action
// in the known-subset diagnostic that later hits the unresolved applier-death
// boundary. Keep both the exact candidate difference and the single-root
// disposition pinned; do not widen other roots or invent a clock here.
const root002 = candidateDomainDiagnostics.find(row =>
  row.scenarioId.includes('plan07-r557-v3-root-002:'));
const root010 = candidateDomainDiagnostics.find(row =>
  row.scenarioId.includes('plan07-r557-v3-root-010:'));
assert.ok(root002, 'R557.3 root 002 diagnostic must be present');
assert.ok(root010, 'R557.3 root 010 diagnostic must be present');
assert.equal(root002.actorClass, 'Cleric');
assert.equal(root002.actorResourceName, 'Oath');
assert.equal(root002.actorResource, 13);
assert.equal(root002.disposition, 'supported_tier1_diagnostic');
assert.equal(root002.actionSkills.includes('Judgment Seal'), false,
  'the Cleric/Oath root must not inherit the Grace/Zeal Judgment Seal scope');
assert.equal(root010.actorClass, 'Inquisitor');
assert.equal(root010.actorResourceName, 'Grace');
assert.equal(root010.actorResource, 40);
assert.equal(root010.disposition, 'supported_tier1_diagnostic');
assert.equal(root010.actionSkills.includes('Judgment Seal'), true,
  'the Inquisitor/Grace root is the only selected root with the supported Judgment Seal candidate');

const supportedScenarioIds = new Set(candidateDomainDiagnostics
  .filter(row => row.disposition === 'supported_tier1_diagnostic')
  .map(row => row.scenarioId));
assert.ok(supportedScenarioIds.size > 0,
  'at least one training root must expose a nonempty independently exact R550/R173 candidate set; see bounded audit above');

assert.equal(typeof prepared.runCellForIntegrationTest, 'function',
  'the exact guarded preparation object must provide its bounded one-cell runner');
assert.equal(Object.keys(prepared).includes('runCellForIntegrationTest'), false,
  'the test-only runner closure must remain non-enumerable and outside production serialization');
assert.throws(() => prepared.runCellForIntegrationTest(testCell),
  error => error?.code === 'STAGE_D_TEST_ONLY_CELL_NOT_FROM_PREPARATION',
  'a caller-created clone or substitute cell must not be accepted by the closure');
const originalEventName = process.env.GITHUB_EVENT_NAME;
try {
  process.env.GITHUB_EVENT_NAME = 'workflow_dispatch';
  assert.throws(() => prepared.runCellForIntegrationTest(sourceCell),
    error => error?.code === 'STAGE_D_TEST_ONLY_CELL_EXECUTION_NOT_AUTHORIZED',
    'the one-cell closure must recheck pull-request-only authorization on every invocation');
} finally {
  if (originalEventName === undefined) delete process.env.GITHUB_EVENT_NAME;
  else process.env.GITHUB_EVENT_NAME = originalEventName;
}
const result = prepared.runCellForIntegrationTest(sourceCell);

assert.equal(result.populationId, 'engine_vs_defense_ai');
assert.equal(result.matchMode, '5v5');
assert.equal(result.sourceRootCount, 11);
assert.equal(result.tournament.scheduledPairCount, 11);
assert.equal(
  result.tournament.completedPairCount + result.tournament.blockedPairCount,
  11,
  'every selected source root needs a completed or explicitly blocked pair'
);
assert.ok(
  result.tournament.completedPairCount > 0,
  'the integration test must complete at least one paired terminal match; blocked='
    + JSON.stringify(result.tournament.blockedMatches.slice(0, 3))
);
assert.ok(Array.isArray(result.tournament.pairResults));
assert.ok(Array.isArray(result.tournament.blockedMatches));

// R273 must return actual rollout rows. R369 is invoked per policy; a floor
// failure is acceptable only as an explicit blocker with real denominators.
const wprEntries = Object.entries(result.wpr);
assert.ok(wprEntries.length >= 1, 'WPR execution must produce per-policy results');
let totalRollouts = 0;
for (const [policyKey, row] of wprEntries) {
  const rolloutCount = row.denominators?.rolloutCount ?? row.rolloutCount ?? row.rollouts?.length ?? 0;
  totalRollouts += rolloutCount;
  assert.ok(rolloutCount > 0, policyKey + ' must have actual R273 rollout rows');
  if (row.disposition === 'trained_development_only_uncalibrated') {
    assert.ok(row.model && /^[a-f0-9]{64}$/.test(row.model.modelSha256));
    assert.equal(row.metrics.status, 'NOT_RUN_TRAINING_ONLY');
    assert.ok(row.denominators.trainingRootCount >= 5);
    assert.equal(row.denominators.outcomeCounts.policySideWins
      + row.denominators.outcomeCounts.opponentSideWins
      + row.denominators.outcomeCounts.draws, rolloutCount);
  } else {
    assert.equal(row.disposition, 'NOT_QUALIFIED');
    assert.ok(row.blocker?.code, policyKey + ' WPR floor failure needs an explicit code');
  }
}
assert.ok(totalRollouts > 0, 'at least one R273 rollout must be persisted');

// The R550/R173 counterfactual path must execute and invoke the R369 action
// trainer on generated rows. Output is known-subset diagnostic only.
assert.ok(result.actionOracle.eligibleRootCount >= 5);
assert.notEqual(result.actionOracle.disposition, 'NOT_RUN',
  'the R273 action-oracle generator itself must execute');
assert.equal(result.actionOracle.rowCount, result.actionOracle.rows.length);

// A single unresolved Judgment Seal candidate must not erase the other
// independently terminal-verified actions in the same root. The unknown action
// remains excluded and visible; only the complete paired outcomes are fitted.
assert.ok(result.actionOracle.generation);
assert.equal(result.actionOracle.generation.blocked.length, result.actionOracle.blockedRootCount);
assert.equal(result.actionOracle.blockedRootCount, 0,
  'an unresolved candidate outcome must not block scoreable siblings at root 010; blocked='
    + JSON.stringify(result.actionOracle.generation.blocked));
const root010Row = result.actionOracle.rows.find(row =>
  row.initialStateCluster === root010.initialStateCluster);
assert.ok(root010Row,
  'root 010 must emit a known-subset diagnostic row for its scoreable candidates');
assert.equal(root010Row.candidateOutcomesComplete, true,
  'every action included in the row must have a complete paired terminal outcome');
assert.equal(root010Row.candidateSetComplete, false);
assert.equal(root010Row.globalOptimalActionLabelEligible, false);
assert.equal(root010Row.candidateOutcomeCoverage.enumeratedCandidateCount,
  root010Row.candidateOutcomeCoverage.scoredCandidateCount
    + root010Row.candidateOutcomeCoverage.excludedUnresolvedCandidateCount);
assert.equal(root010Row.candidateOutcomeCoverage.allEnumeratedCandidateOutcomesComplete, false);
assert.equal(root010Row.candidateOutcomeCoverage.qualificationEligible, false);
const excludedSeal = root010Row.excludedCandidateOutcomes.find(row =>
  row.skillName === 'Judgment Seal');
assert.ok(excludedSeal,
  'the unresolved Judgment Seal action must remain explicitly excluded, not imputed');
assert.equal(excludedSeal.status, 'excluded_unresolved_terminal_outcome');
assert.equal(excludedSeal.reasonCode, 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN');
assert.equal(excludedSeal.unresolvedScenarioIds.length, root010Row.sourceScenarioProvenance.length);
assert.ok(root010Row.actions.length > 0,
  'other terminally scoreable candidate actions remain available');
assert.equal(root010Row.actions.some(action => action.actionId === excludedSeal.actionId), false,
  'the unresolved Judgment Seal candidate must never enter the fitted action subset');
assert.equal(root010Row.candidateOutcomeCoverage.globalOptimalActionLabelEligible, false);
assert.equal(root010Row.terminalUtilityEvaluatorAgreement.unresolvedCount,
  excludedSeal.unresolvedScenarioIds.length);
assert.equal(root010Row.terminalUtilityEvaluatorAgreement.allBranchesAgree, false);
assert.equal(root010Row.terminalUtilityEvaluatorAgreement.disposition,
  'scoreable_candidate_subset_only_unresolved_candidates_excluded');
for (const blocked of result.actionOracle.generation.blocked) {
  assert.ok(blocked.code);
  assert.ok(blocked.message);
  assert.ok(blocked.initialStateCluster || blocked.stateHash);
  assert.ok(blocked.terminalUtilityAudit);
  const audit = blocked.terminalUtilityAudit;
  assert.ok(Number.isSafeInteger(audit.expectedComparisonCount));
  assert.ok(Number.isSafeInteger(audit.comparisonsAttempted));
  assert.ok(Number.isSafeInteger(audit.matchedCount));
  assert.ok(Number.isSafeInteger(audit.rejectedCount));
  assert.ok(Number.isSafeInteger(audit.unresolvedCount));
  assert.equal(audit.comparisonsAttempted,
    audit.matchedCount + audit.rejectedCount + audit.unresolvedCount);
}
for (const row of result.actionOracle.rows) {
  assert.equal(row.candidateOutcomesComplete, true);
  assert.equal(row.candidateOutcomeCoverage.emittedCandidateOutcomesComplete, true);
  assert.equal(row.candidateOutcomeCoverage.scoredCandidateCount, row.actions.length);
  assert.equal(row.actions.every(action =>
    action.pairedScenarioCount === row.candidateOutcomeCoverage.pairedScenarioCount), true);
}

if (result.actionOracle.rowCount > 0) {
  assert.ok(['trained_known_subset_diagnostic_only', 'NOT_QUALIFIED']
    .includes(result.actionOracle.modelDisposition));
  if (result.actionOracle.modelDisposition === 'trained_known_subset_diagnostic_only') {
    assert.ok(result.actionOracle.model?.modelSha256);
    assert.equal(result.actionOracle.model.candidateSetQualificationEligible, false);
  } else {
    assert.ok(result.actionOracle.modelBlocker?.code);
  }
} else {
  // No fabricated comparisons: when every root is quarantined, no action model
  // is fit and the disposition must remain explicitly NOT_RUN.
  assert.equal(result.actionOracle.modelDisposition, 'NOT_RUN');
}

for (const row of Object.values(result.wpr).flatMap(entry => entry.rollouts || [])) {
  assert.ok(selectedClusters.has(row.initialStateCluster));
}
for (const row of result.actionOracle.rows) {
  assert.ok(selectedClusters.has(row.initialStateCluster));
}

console.log(JSON.stringify({
  integration: 'R557-R550-R173-R273-R369',
  populationId: result.populationId,
  matchMode: result.matchMode,
  trainingRoots: result.sourceRootCount,
  completedPairs: result.tournament.completedPairCount,
  blockedPairs: result.tournament.blockedPairCount,
  wprRollouts: totalRollouts,
  wprDispositions: Object.fromEntries(wprEntries.map(entry => [entry[0], entry[1].disposition])),
  actionOracleRows: result.actionOracle.rowCount,
  actionOracleDisposition: result.actionOracle.disposition,
  actionOracleBlockedRoots: result.actionOracle.blockedRootCount ?? 0,
  actionOracleBlockers: (result.actionOracle.generation?.blocked || []).map(row => ({
    code: row.code,
    initialStateCluster: row.initialStateCluster,
    message: row.message,
    terminalUtilityAudit: row.terminalUtilityAudit
  })),
  actionModelDisposition: result.actionOracle.modelDisposition,
  qualificationEligible: false
}));

}

}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
