'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Runner = require('../scripts/run_stage_d_model_selection.js');

function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}
function digest(value) {
  return crypto.createHash('sha256').update(stable(value), 'utf8').digest('hex');
}

assert.deepEqual(Runner.CANDIDATE_LAMBDAS, [0.003, 0.01, 0.03]);
assert.equal(Runner.MIN_DECISIVE_ROLLOUTS, 20);
assert.equal(Runner.MIN_DECISIVE_CLUSTERS, 5);

const policyAIdentity = {
  policyId: 'engine-first',
  policyVersion: 'v1',
  policyConfigSha256: 'a'.repeat(64)
};
const policyAKey = 'engine-first@v1:' + 'a'.repeat(64);
assert.equal(Runner.validateModelPolicyKey(policyAKey, policyAIdentity), true);
assert.throws(() => Runner.validateModelPolicyKey(
  'defense-ai@v1:' + 'b'.repeat(64), policyAIdentity
), error => error.code === 'R494_MODEL_SELECTION_POLICY_KEY_MISMATCH',
'WPR map keys must bind exactly to the model policy identity before shortlist grouping');

const outcomeRows = Array.from({ length: 24 }, (_, index) => ({
  outcome: index < 12 ? 'ally' : index < 20 ? 'enemy' : 'draw',
  initialStateCluster: 'selection-root-' + (index % 6)
}));
assert.deepEqual(Runner.countOutcomes(outcomeRows), {
  totalRollouts: 24,
  decisiveRollouts: 20,
  drawRollouts: 4,
  policySideWins: 12,
  opponentSideWins: 8
});

let evaluatorCalls = 0;
const Stack = {
  Learning: {
    evaluateWpr({ model, rollouts }) {
      evaluatorCalls += 1;
      assert.equal(rollouts, outcomeRows);
      const metrics = {
        0.003: { logLoss: 0.41, brier: 0.18 },
        0.01: { logLoss: 0.39, brier: 0.19 },
        0.03: { logLoss: 0.39, brier: 0.17 }
      }[String(model.lambda)];
      return {
        logLoss: metrics.logLoss,
        brier: metrics.brier,
        accuracy: 0.7,
        auc: 0.75,
        expectedCalibrationError: 0.08,
        rolloutStateCount: rollouts.length,
        decisiveOutcomeCount: 20,
        drawCount: 4,
        initialStateClusterCount: 6,
        decisiveInitialStateClusterCount: 6,
        evaluationOutcomeCounts: Runner.countOutcomes(rollouts)
      };
    },
    digest
  }
};
const group = {
  descriptor: {
    cellKey: 'engine_vs_defense_ai::5v5',
    policyKey: 'engine-first@v1:' + 'a'.repeat(64),
    policyIdentity: { id: 'engine-first', version: 'v1', configSha256: 'a'.repeat(64) }
  },
  candidates: [0.003, 0.01, 0.03].map((lambda, index) => ({
    descriptor: {
      candidateId: 'engine_vs_defense_ai::5v5::engine-first::lambda-' + lambda.toFixed(3),
      candidateSha256: String(index + 1).repeat(64),
      modelSha256: String(index + 4).repeat(64),
      trainerOptions: { epochs: 1200, learningRate: 0.05, lambda },
      baselineCandidate: lambda === 0.01
    },
    model: { lambda },
    boundModel: null
  }))
};
const selected = Runner.evaluateCandidateGroup(group, outcomeRows, Stack);
assert.equal(evaluatorCalls, 3);
assert.equal(selected.disposition, 'SELECTED_DEVELOPMENT_CANDIDATE');
assert.equal(selected.selectedCandidate.candidateId, group.candidates[2].descriptor.candidateId,
  'lower Brier breaks equal log-loss before candidateId lexical ordering');
assert.equal(selected.selectedCandidate.trainerOptions.lambda, 0.03);
assert.equal(selected.selectedCandidate.qualification, 'development_selection_only_not_qualified');

const shortRows = outcomeRows.filter((row, index) => index < 8);
const callsBeforeFloor = evaluatorCalls;
const underFloor = Runner.evaluateCandidateGroup(group, shortRows, Stack);
assert.equal(evaluatorCalls, callsBeforeFloor,
  'an under-floor policy group must not evaluate or rank any candidate');
assert.equal(underFloor.disposition, 'NOT_QUALIFIED_NO_WINNER');
assert.equal(underFloor.selectedCandidate, null);
assert.ok(underFloor.blocker.includes('MINIMUM_DECISIVE_ROLLOUTS_NOT_MET'));

const noOpponentWinRows = outcomeRows.map(row => ({ ...row, outcome: row.outcome === 'draw' ? 'draw' : 'ally' }));
const noOpponentWin = Runner.evaluateCandidateGroup(group, noOpponentWinRows, Stack);
assert.equal(noOpponentWin.disposition, 'NOT_QUALIFIED_NO_WINNER');
assert.ok(noOpponentWin.blocker.includes('OPPONENT_SIDE_OUTCOME_ABSENT'));

const rootRows = new Map([['selection-root-1', {
  splitPartition: 'model_selection',
  initialStateSha256: '1'.repeat(64),
  sourceRootIdentitySha256: '2'.repeat(64),
  sourceRootReceiptSha256: '3'.repeat(64),
  populationRootReceiptSha256: '4'.repeat(64)
}]]);
const cell = {
  populationId: 'engine_vs_defense_ai',
  matchMode: '5v5',
  populationContract: { sha256: '5'.repeat(64) }
};
const expectedPolicyIdentity = {
  id: 'engine-first',
  version: 'v1',
  configSha256: 'a'.repeat(64)
};
const validRollout = {
  policyId: expectedPolicyIdentity.id,
  policyVersion: expectedPolicyIdentity.version,
  policyConfigSha256: expectedPolicyIdentity.configSha256,
  initialStateCluster: 'selection-root-1',
  initialStateSha256: '1'.repeat(64),
  sourceRootIdentitySha256: '2'.repeat(64),
  sourceRootReceiptSha256: '3'.repeat(64),
  populationRootReceiptSha256: '4'.repeat(64),
  populationId: 'engine_vs_defense_ai',
  matchMode: '5v5',
  populationContractSha256: '5'.repeat(64)
};
const rolloutValidatorStack = { Learning: { validateRollout() {} } };
assert.equal(Runner.validateEvaluationRollouts([validRollout], rootRows, cell,
  new Set(['training-root']), rolloutValidatorStack, expectedPolicyIdentity), true);
assert.throws(() => Runner.validateEvaluationRollouts([{
  ...validRollout,
  initialStateCluster: 'training-root'
}], rootRows, cell, new Set(['training-root']), rolloutValidatorStack,
expectedPolicyIdentity), error => error.code === 'R494_MODEL_SELECTION_ROLLOUT_PROVENANCE_MISMATCH');

for (const [field, value] of [
  ['policyId', 'defense-ai'],
  ['policyVersion', 'v2'],
  ['policyConfigSha256', 'b'.repeat(64)]
]) {
  assert.throws(() => Runner.validateEvaluationRollouts([{
    ...validRollout,
    [field]: value
  }], rootRows, cell, new Set(['training-root']), rolloutValidatorStack,
  expectedPolicyIdentity), error => error.code === 'R494_MODEL_SELECTION_POLICY_PROVENANCE_MISMATCH',
  `rollout ${field} must match the exact policy identity before sample-floor handling`);
}
assert.throws(() => Runner.validateEvaluationRollouts([{
  ...validRollout,
  policyConfigSha256: undefined
}], rootRows, cell, new Set(['training-root']), rolloutValidatorStack,
expectedPolicyIdentity), error => error.code === 'R494_MODEL_SELECTION_POLICY_PROVENANCE_MISMATCH',
'rollout rows without a policy config digest cannot enter a selection group');

assert.throws(() => Runner.validateEvaluationRollouts([validRollout], rootRows, cell,
  new Set(['training-root']), rolloutValidatorStack, null),
error => error.code === 'R494_MODEL_SELECTION_POLICY_IDENTITY_INVALID',
'an expected policy identity is mandatory even when the group is under-sampled');

const selectionSeeds = [];
for (const splitPartition of ['training', 'model_selection', 'calibration', 'final_test']) {
  for (let index = 0; index < 12; index += 1) {
    selectionSeeds.push({
      seedId: splitPartition + '-' + String(index).padStart(2, '0'),
      seed: index + 1,
      splitPartition
    });
  }
}
const lock = {
  r557: {
    seedManifestSha256: 'f'.repeat(64),
    trainingSeedIds: selectionSeeds.filter(row => row.splitPartition === 'training')
      .map(row => row.seedId).sort()
  }
};
const inventory = Runner.validateSelectionSeedInventory({
  schema: 'veyra.plan07.simulator_root_seed_manifest.r557.v3',
  seeds: selectionSeeds
}, lock, {
  Learning: { digest },
  RootSource: { getSeedManifestSha256: () => 'f'.repeat(64) }
});
assert.equal(inventory.length, 12);
assert.ok(inventory.every(row => row.splitPartition === 'model_selection'));
assert.throws(() => Runner.validateSelectionSeedInventory({
  seeds: selectionSeeds.map(row => row.splitPartition === 'model_selection'
    ? { ...row, seedId: 'training-00' } : row)
}, lock, {
  Learning: { digest },
  RootSource: { getSeedManifestSha256: () => 'f'.repeat(64) }
}), error => error.code === 'R494_MODEL_SELECTION_PARTITION_OVERLAP');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'r494-selection-'));
try {
  const markerPath = path.join(temp, 'attempt.json');
  const plan = {
    planSha256: 'a'.repeat(64),
    trainingReceiptSha256: 'b'.repeat(64),
    trainingLockSha256: 'c'.repeat(64),
    sourceCommit: 'd'.repeat(40)
  };
  const marker = Runner.reserveSelectionAttempt(plan, markerPath, Stack);
  assert.equal(marker.selectionRootsGenerated, false);
  assert.equal(Runner.validateAttemptMarker(marker, plan, Stack), true);
  assert.throws(() => Runner.reserveSelectionAttempt(plan, markerPath, Stack),
    error => error.code === 'R494_MODEL_SELECTION_ALREADY_RESERVED');
  assert.throws(() => Runner.validateAttemptMarker({ ...marker, planSha256: 'e'.repeat(64) }, plan, Stack),
    error => error.code === 'R494_MODEL_SELECTION_ATTEMPT_MARKER_INVALID');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

assert.deepEqual(Runner.parseArgs([
  '--prepare-plan', '--training', 'training.json',
  '--preregistration', 'lock.json', '--plan-output', 'plan.json'
]), {
  preparePlan: true,
  reserve: false,
  execute: false,
  training: 'training.json',
  preregistration: 'lock.json',
  planOutput: 'plan.json'
});
assert.throws(() => Runner.parseArgs([
  '--execute', '--training', 'training.json', '--preregistration', 'lock.json',
  '--plan', 'plan.json', '--attempt-marker', 'marker.json'
]), error => error.code === 'R494_MODEL_SELECTION_ARGUMENT_INVALID');

const sourceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'r494-main-source-'));
try {
  const sourcePath = path.join(sourceRoot, 'src', 'locked-engine-module.js');
  fs.mkdirSync(path.dirname(sourcePath), { recursive: true });
  fs.writeFileSync(sourcePath, 'export const sourceVersion = 1;\n', 'utf8');
  const sourceLock = {
    sourceSha256: {
      'src/locked-engine-module.js': crypto.createHash('sha256')
        .update(fs.readFileSync(sourcePath)).digest('hex')
    }
  };
  assert.equal(Runner.validateCurrentMainSourceAgainstTrainingLock(sourceLock, sourceRoot), undefined);
  fs.writeFileSync(sourcePath, 'export const sourceVersion = 2;\n', 'utf8');
  assert.throws(
    () => Runner.validateCurrentMainSourceAgainstTrainingLock(sourceLock, sourceRoot),
    error => error.code === 'R494_MODEL_SELECTION_STALE_TRAINING_SOURCE',
    'a source edit after training must fail before an attempt marker or reservation tag can be created'
  );
} finally {
  fs.rmSync(sourceRoot, { recursive: true, force: true });
}


console.log('PASS R494 WPR model-selection contracts: exact policy grouping, deterministic λ shortlist, sample floors, root partition isolation and write-once reservation.');
