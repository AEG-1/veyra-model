'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}

const Learning = {
  digest(value) {
    return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
  },
  validateWprModel() {},
  validateRollout() {},
  evaluateWpr() { return {}; },
  predictWpr(model, features) { return features.rawProbability; }
};
const Pipeline = { validateWprCalibrationArtifact() {} };
const source = fs.readFileSync(
  path.join(__dirname, '../training/wpr/engine_selfplay_wpr_population_r419.js'), 'utf8'
);
const moduleObject = { exports: {} };
new Function('__require', 'module', 'exports', source)(
  name => {
    if (name === 'training/pipeline/engine_selfplay_learning.js') return Learning;
    if (name === 'training/pipeline/engine_learning_pipeline.js') return Pipeline;
    throw new Error('Unexpected WPR fast-summary test dependency: ' + name);
  },
  moduleObject,
  moduleObject.exports
);
const gate = moduleObject.exports;

// Each exact prediction group has an observed prevalence equal to p. Logistic
// recalibration should therefore recover the identity transform (0 + 1*logit(p)).
const rows = [];
const groups = [
  { p: 0.2, positives: 200 },
  { p: 0.5, positives: 500 },
  { p: 0.8, positives: 800 }
];
let rowIndex = 0;
for (const group of groups) {
  for (let index = 0; index < 1000; index++) {
    rows.push({
      y: index < group.positives ? 1 : 0,
      p: group.p,
      cluster: 'calibration-root-' + String(Math.floor(rowIndex / 10)).padStart(5, '0')
    });
    rowIndex++;
  }
}

const summary = gate.summarizeWprMetricsV2(rows);
assert.equal(summary.count, 3000);
assert.equal(summary.positives, 1500);
assert.equal(summary.negatives, 1500);
assert.equal(summary.calibrationFitConverged, true);
assert.ok(Math.abs(summary.calibrationSlope - 1) < 1e-7,
  'calibration slope must recover the exact identity recalibration');
assert.ok(Math.abs(summary.calibrationIntercept) < 1e-7,
  'calibration intercept must recover the exact identity recalibration');

const expectedBrier = (0.2 * 0.8 + 0.5 * 0.5 + 0.8 * 0.2) / 3;
const entropy = p => -(p * Math.log(p) + (1 - p) * Math.log(1 - p));
const expectedLogLoss = (entropy(0.2) + entropy(0.5) + entropy(0.8)) / 3;
assert.ok(Math.abs(summary.brier - expectedBrier) < 1e-12);
assert.ok(Math.abs(summary.logLoss - expectedLogLoss) < 1e-12);
assert.ok(Math.abs(summary.eceFixed20) < 1e-12, 'eceFixed20 should be zero within floating-point tolerance');
assert.ok(Math.abs(summary.eceFixed50) < 1e-12, 'eceFixed50 should be zero within floating-point tolerance');
assert.ok(Math.abs(summary.eceAdaptive20) < 1e-12, 'eceAdaptive20 should be zero within floating-point tolerance');
assert.ok(Math.abs(summary.eceAdaptive50) < 1e-12, 'eceAdaptive50 should be zero within floating-point tolerance');
assert.ok(Math.abs(summary.maxAbsCalibrationGap50) < 1e-12, 'maxAbsCalibrationGap50 should be zero within floating-point tolerance');
assert.equal(summary.calibrationGapBinCount50, 3);
assert.equal(summary.probabilityAudit.unclippedPredictionCount, 3000);
assert.equal(summary.probabilityAudit.clippedPredictionCount, 0);
assert.equal(summary.fixed20Reliability.length, 20);
assert.equal(summary.fixed50Reliability.length, 50);
assert.equal(summary.adaptive20Binning.tiesPreserved, true);
assert.equal(summary.adaptive50Binning.tiesPreserved, true);
assert.equal(summary.adaptive20Binning.effectiveBinCount, 3);
assert.equal(summary.adaptive50Binning.effectiveBinCount, 3);

console.log('WPR v2 shared-summary calibration canary passed');
