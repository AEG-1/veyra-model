'use strict';

const assert = require('node:assert/strict');
const CandidateWpr = require('../training/pipeline/engine_stage1_candidate_wpr_research274.js');

const VALID_BUDGET = Object.freeze({
  maxMatches: 24,
  maxPairs: 12,
  maxPlies: 160,
  maxRolloutRowsPerPolicy: 3840,
  maxRolloutRowsTotal: 7680,
  maxWprFits: 1,
  wprTrainerOptionsRef: 'wprFit'
});

function expectCode(code, operation, message) {
  assert.throws(operation, error => error?.code === code, message);
}

assert.equal(CandidateWpr.validateCandidateWprBudget(null, 12), null);
assert.equal(CandidateWpr.validateCandidateWprBudget(undefined, 12), null,
  'an absent optional budget must not authorize extra candidate-vs-baseline work');

const validated = CandidateWpr.validateCandidateWprBudget(VALID_BUDGET, 12);
assert.deepEqual(validated, {
  schema: 'veyra.plan07.stage1_candidate_wpr_budget.r274.v1',
  maxPairs: 12,
  maxPlies: 160,
  maxMatches: 24,
  maxRolloutRowsPerPolicy: 3840,
  maxRolloutRowsTotal: 7680,
  maxWprFits: 1,
  wprTrainerOptionsRef: 'wprFit'
});
assert.equal(Object.isFrozen(validated), true,
  'the normalized budget returned to the runner must be immutable');

expectCode('STAGE_D_CANDIDATE_WPR_BUDGET_INVALID',
  () => CandidateWpr.validateCandidateWprBudget({ ...VALID_BUDGET, extraPairs: 1 }, 12),
  'unknown budget fields must be rejected');
const missingField = { ...VALID_BUDGET };
delete missingField.maxMatches;
expectCode('STAGE_D_CANDIDATE_WPR_BUDGET_INVALID',
  () => CandidateWpr.validateCandidateWprBudget(missingField, 12),
  'missing ceiling fields must be rejected');

for (const [field, value, code] of [
  ['maxMatches', 23, 'STAGE_D_CANDIDATE_WPR_BUDGET_INCONSISTENT'],
  ['maxRolloutRowsPerPolicy', 3839, 'STAGE_D_CANDIDATE_WPR_BUDGET_INCONSISTENT'],
  ['maxRolloutRowsTotal', 7679, 'STAGE_D_CANDIDATE_WPR_BUDGET_INCONSISTENT'],
  ['maxWprFits', 2, 'STAGE_D_CANDIDATE_WPR_BUDGET_INCONSISTENT'],
  ['wprTrainerOptionsRef', 'otherFit', 'STAGE_D_CANDIDATE_WPR_BUDGET_INCONSISTENT'],
  ['maxPairs', 0, 'STAGE_D_CANDIDATE_WPR_BUDGET_INVALID'],
  ['maxPlies', 1.25, 'STAGE_D_CANDIDATE_WPR_BUDGET_INVALID']
]) {
  expectCode(code,
    () => CandidateWpr.validateCandidateWprBudget({ ...VALID_BUDGET, [field]: value }, 12),
    'invalid ' + field + ' must be rejected');
}

expectCode('STAGE_D_CANDIDATE_WPR_BUDGET_EXCEEDS_TRAINING_ROOTS',
  () => CandidateWpr.validateCandidateWprBudget({
    ...VALID_BUDGET,
    maxPairs: 13,
    maxMatches: 26,
    maxRolloutRowsPerPolicy: 4160,
    maxRolloutRowsTotal: 8320
  }, 12),
  'pair count cannot exceed distinct source-root clusters');
expectCode('STAGE_D_CANDIDATE_WPR_BUDGET_INCONSISTENT',
  () => CandidateWpr.validateCandidateWprBudget({
    ...VALID_BUDGET,
    maxPairs: Number.MAX_SAFE_INTEGER,
    maxMatches: Number.MAX_SAFE_INTEGER,
    maxRolloutRowsPerPolicy: Number.MAX_SAFE_INTEGER,
    maxRolloutRowsTotal: Number.MAX_SAFE_INTEGER
  }, Number.MAX_SAFE_INTEGER),
  'overflowed match/rollout ceiling arithmetic must fail closed');

let tournamentInvoked = false;
const notRun = CandidateWpr.runCandidateWprResearch274({
  candidateWprBudget: null,
  runTournament() {
    tournamentInvoked = true;
    throw new Error('the no-budget path must not schedule a tournament');
  }
});
assert.equal(notRun.disposition, 'NOT_RUN');
assert.equal(notRun.blocker.code, 'STAGE_D_CANDIDATE_WPR_BUDGET_NOT_LOCKED');
assert.equal(notRun.blocker.budgetPath, 'budgets.candidateWpr');
assert.equal(notRun.metrics.status, 'NOT_RUN_TRAINING_ONLY');
assert.equal(tournamentInvoked, false,
  'the absent-budget path must not run candidate-vs-baseline matches');

console.log('Candidate WPR R274 budget contract tests passed.');
