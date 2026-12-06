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
    throw new Error('Unexpected WPR reportable-gap test dependency: ' + name);
  },
  moduleObject,
  moduleObject.exports
);
const gate = moduleObject.exports;

function addGroup(rows, { probability, count, positives, clusterPrefix }) {
  for (let index = 0; index < count; index++) {
    rows.push({
      y: index < positives ? 1 : 0,
      p: probability,
      cluster: clusterPrefix + String(Math.floor(index / 10)).padStart(5, '0')
    });
  }
}

// The 50-bin reportable-gap diagnostic has an explicit n >= 1,000 rule.
// A highly miscalibrated 999-row bin must be excluded, while bins at exactly
// 1,000 rows must be included. Fixed ECE still uses every observation.
const rows = [];
addGroup(rows, { probability: 0.1, count: 1000, positives: 100, clusterPrefix: 'low-' });
addGroup(rows, { probability: 0.5, count: 999, positives: 800, clusterPrefix: 'small-' });
addGroup(rows, { probability: 0.8, count: 1000, positives: 850, clusterPrefix: 'high-' });

const summary = gate.summarizeWprMetricsV2(rows);
assert.equal(summary.count, 2999);
assert.equal(summary.calibrationFitConverged, true);
assert.equal(summary.calibrationGapBinCount50, 2,
  'only the two bins meeting the 1,000-outcome floor are reportable');
assert.ok(Math.abs(summary.maxAbsCalibrationGap50 - 0.05) < 1e-12,
  'the n=1,000 bin with a 0.05 gap must determine the maximum; the n=999 bin is excluded');

// With no 50-bin containing at least 1,000 rows, the diagnostic is undefined,
// not zero. The matrix evaluator can then fail closed rather than claim a pass.
const undersized = [];
addGroup(undersized, { probability: 0.2, count: 500, positives: 100, clusterPrefix: 'u-low-' });
addGroup(undersized, { probability: 0.8, count: 499, positives: 400, clusterPrefix: 'u-high-' });
const undersizedSummary = gate.summarizeWprMetricsV2(undersized);
assert.equal(undersizedSummary.calibrationGapBinCount50, 0);
assert.equal(undersizedSummary.maxAbsCalibrationGap50, null,
  'no reportable bin must remain null, never be coerced to a zero calibration gap');

console.log('WPR v2 reportable calibration-gap canary passed');
