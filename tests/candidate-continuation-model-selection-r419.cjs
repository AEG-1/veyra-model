'use strict';

const assert = require('node:assert/strict');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const ContinuationModel = require('../training/wpr/candidate_continuation_wpr_model.js');

const featureNames = ['signal'];
const rows = [];
const clusterIds = Array.from({ length: 6 }, (_, index) =>
  (index + 1).toString(16).repeat(64)
);
let rowIndex = 0;
function addRow(clusterIndex, terminalOutcome) {
  const identity = { clusterIndex, rowIndex, terminalOutcome };
  rows.push({
    receiptSha256: Learning.digest(identity),
    sourceMatchClusterId: clusterIds[clusterIndex],
    terminalOutcome,
    features: { signal: 0 }
  });
  rowIndex += 1;
}

// One high-volume match has 20 wins. Five independent, smaller matches each
// have one loss. A row-weighted metric would prefer the always-positive model;
// equal total weight per source match must prefer the model that wins on five
// of the six independent matches.
for (let index = 0; index < 20; index += 1) addRow(0, 'policy_side_win');
for (let clusterIndex = 1; clusterIndex < 6; clusterIndex += 1) {
  addRow(clusterIndex, 'opponent_side_win');
}
addRow(0, 'draw');

const candidateFits = [
  {
    candidateId: 'always-positive',
    trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.01 },
    coefficients: [Math.log(9), 0]
  },
  {
    candidateId: 'always-negative',
    trainerOptions: { epochs: 100, learningRate: 0.05, lambda: 0.02 },
    coefficients: [-Math.log(9), 0]
  }
];


const selectedCoefficients = [0.75, -0.25, 0.125];
const coefficientBinding = {
  selectedCoefficientsSha256: Learning.digest(selectedCoefficients)
};
assert.equal(ContinuationModel.validateSelectedCandidateCoefficients(
  coefficientBinding, selectedCoefficients), true);
assert.throws(() => ContinuationModel.validateSelectedCandidateCoefficients(
  coefficientBinding, [0.75, -0.25, 0.126]),
error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_COEFFICIENTS_MISMATCH',
'model coefficients must remain bound to the selected training fit');
assert.throws(() => ContinuationModel.validateSelectedCandidateCoefficients(
  { selectedCoefficientsSha256: 'not-a-digest' }, selectedCoefficients),
error => error.code === 'WPR_CONTINUATION_MODEL_INVALID');

const selected = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows,
  featureNames
});
assert.equal(selected.selectedCandidateId, 'always-negative',
  'selection uses equal total weight per independent source match, not pooled row count');
assert.equal(selected.rowCount, 26);
assert.equal(selected.decisiveRowCount, 25);
assert.equal(selected.drawExcludedRowCount, 1);
assert.equal(selected.sourceMatchClusterCount, 6);
assert.equal(selected.decisiveSourceMatchClusterCount, 6);
assert.equal(selected.outcomeCounts.policySideWins, 20);
assert.equal(selected.outcomeCounts.opponentSideWins, 5);
assert.ok(selected.candidateScores[0].weightedLogLoss < selected.candidateScores[1].weightedLogLoss);

const changedDrawFeatures = rows.map(row => row.terminalOutcome === 'draw'
  ? { ...row, features: { signal: 999999 } } : row);
const drawExcluded = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: changedDrawFeatures,
  featureNames
});
assert.deepEqual(drawExcluded.candidateScores, selected.candidateScores,
  'draw feature values are retained in row provenance but excluded from binary log-loss');

const fourClusterRows = rows.map((row, index) => ({
  ...row,
  sourceMatchClusterId: clusterIds[index % 4]
}));
assert.equal(fourClusterRows.filter(row => row.terminalOutcome !== 'draw').length, 25);
assert.equal(new Set(fourClusterRows.filter(row => row.terminalOutcome !== 'draw')
  .map(row => row.sourceMatchClusterId)).size, 4);
assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: fourClusterRows,
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'five independent decisive source matches are required even when the row floor is met');

const reversed = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: candidateFits.slice().reverse(),
  selectionRows: rows.slice().reverse(),
  featureNames
});
assert.equal(reversed.selectedCandidateId, selected.selectedCandidateId);
assert.deepEqual(reversed.candidateScores, selected.candidateScores);
assert.equal(reversed.rowsSha256, selected.rowsSha256,
  'selection digest is independent of input row order');

const tied = ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits: [
    { candidateId: 'z-candidate', trainerOptions: candidateFits[0].trainerOptions, coefficients: [0, 0] },
    { candidateId: 'a-candidate', trainerOptions: candidateFits[1].trainerOptions, coefficients: [0, 0] }
  ],
  selectionRows: rows,
  featureNames
});
assert.equal(tied.selectedCandidateId, 'a-candidate',
  'equal model-selection scores use the frozen lexical candidate-ID tie-break');

assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows.slice(6),
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_SUPPORT_INSUFFICIENT',
'model selection requires a minimum decisive-row count and independent match support');

assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows.map((row, index) => index === 0
    ? { ...row, features: { signal: NaN } } : row),
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_FEATURES_INVALID');

assert.throws(() => ContinuationModel.selectCandidateContinuationTrainer({
  candidateFits,
  selectionRows: rows.concat(rows[0]),
  featureNames
}), error => error.code === 'WPR_CONTINUATION_MODEL_SELECTION_RECEIPT_DUPLICATE');

process.stdout.write('R419 continuation model-selection partition and cluster-weighted scoring contract passed\n');
