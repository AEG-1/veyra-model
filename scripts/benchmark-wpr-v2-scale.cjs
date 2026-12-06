'use strict';

// Non-qualifying, deterministic scale profile for the locked Annex A v2
// whole-root bootstrap. This deliberately uses synthetic rows only and never
// reads the pinned dataset, fits a model, or evaluates a final holdout.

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

function digest(value) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}

const Learning = {
  digest,
  validateWprModel() {},
  validateRollout() {},
  evaluateWpr() { return {}; },
  predictWpr(model, features) { return features.rawProbability; }
};
const Pipeline = { validateWprCalibrationArtifact() {} };

const modulePath = path.join(__dirname, '../training/wpr/engine_selfplay_wpr_population_r419.js');
const source = fs.readFileSync(modulePath, 'utf8');
const moduleObject = { exports: {} };
new Function('__require', 'module', 'exports', source)(
  name => {
    if (name === 'training/pipeline/engine_selfplay_learning.js') return Learning;
    if (name === 'training/pipeline/engine_learning_pipeline.js') return Pipeline;
    throw new Error('Unexpected WPR benchmark dependency: ' + name);
  },
  moduleObject,
  moduleObject.exports
);
const gate = moduleObject.exports;

function parseInteger(name, fallback) {
  const prefix = '--' + name + '=';
  const item = process.argv.slice(2).find(value => value.startsWith(prefix));
  const value = item ? Number(item.slice(prefix.length)) : fallback;
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(name + ' must be a positive safe integer');
  }
  return value;
}

const requestedRows = parseInteger('rows', 20000);
const requestedClusters = parseInteger('clusters', 2000);
const replicates = parseInteger('replicates', 10);
if (requestedRows % requestedClusters !== 0) {
  throw new Error('--rows must be divisible by --clusters');
}
const rowsPerCluster = requestedRows / requestedClusters;
if (rowsPerCluster < 2 || rowsPerCluster % 2 !== 0) {
  throw new Error('each synthetic root must contain an even number of outcomes (at least two)');
}
if (requestedRows < 2000 || requestedClusters < 100 || replicates < 3) {
  throw new Error('profile requires at least 2,000 rows, 100 clusters and 3 replicates');
}

function unitInterval(index, salt) {
  let value = (index + salt) >>> 0;
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b);
  value ^= value >>> 16;
  return (value >>> 0) / 4294967296;
}

function makeRows(rowCount, clusterCount) {
  const perCluster = rowCount / clusterCount;
  const rows = new Array(rowCount);
  for (let index = 0; index < rowCount; index++) {
    // Independent deterministic streams give non-degenerate, approximately
    // calibrated outcomes instead of the accidental near-perfect separation
    // produced by a shared alternating label/jitter sequence.
    const p = 0.10 + unitInterval(index, 0x9e3779b9) * 0.80;
    const outcomeDraw = unitInterval(index, 0x85ebca6b);
    const y = outcomeDraw < p ? 1 : 0;
    rows[index] = {
      y,
      p,
      cluster: 'synthetic-root-' + String(Math.floor(index / perCluster)).padStart(8, '0')
    };
  }
  return rows;
}

function elapsedMs(start) {
  return Number(process.hrtime.bigint() - start) / 1e6;
}

function profile(rowCount, clusterCount) {
  const rows = makeRows(rowCount, clusterCount);
  const summaryStart = process.hrtime.bigint();
  const summary = gate.summarizeWprMetricsV2(rows);
  const summaryMs = elapsedMs(summaryStart);

  const bootstrapStart = process.hrtime.bigint();
  const bootstrap = gate.clusterBootstrapWprV2(rows, {
    replicates,
    seed: 'veyra-annex-a-v2-scale-profile-' + rowCount + '-' + clusterCount
  });
  const bootstrapMs = elapsedMs(bootstrapStart);
  if (bootstrap.validReplicates !== replicates) {
    throw new Error('profile did not produce the requested number of bootstrap replicates');
  }
  return {
    rows: rowCount,
    independentRootClusters: clusterCount,
    outcomesPerRoot: rowCount / clusterCount,
    metricSummaryMs: Number(summaryMs.toFixed(3)),
    bootstrapReplicates: replicates,
    bootstrapTotalMs: Number(bootstrapMs.toFixed(3)),
    bootstrapMsPerReplicate: Number((bootstrapMs / replicates).toFixed(3)),
    metricSanity: {
      brier: summary.brier,
      logLoss: summary.logLoss,
      eceFixed20: summary.eceFixed20,
      eceFixed50: summary.eceFixed50,
      eceAdaptive20: summary.eceAdaptive20,
      eceAdaptive50: summary.eceAdaptive50,
      calibrationSlope: summary.calibrationSlope,
      calibrationFitConverged: summary.calibrationFitConverged
    }
  };
}

const smallRows = Math.floor(requestedRows / 2);
const smallClusters = Math.floor(requestedClusters / 2);
if (smallRows % smallClusters !== 0 || smallRows / smallClusters < 2
    || (smallRows / smallClusters) % 2 !== 0) {
  throw new Error('half-size profile must preserve an even number of outcomes per root');
}

const small = profile(smallRows, smallClusters);
const large = profile(requestedRows, requestedClusters);
const observedExponent = Math.log(large.bootstrapMsPerReplicate / small.bootstrapMsPerReplicate)
  / Math.log(large.rows / small.rows);
const targetRows = gate.v2Thresholds.minOutcomes;
const targetClusters = gate.v2Thresholds.minClusters;
const targetReplicates = gate.v2Thresholds.bootstrapReplicates;
const scaleFactor = Math.pow(targetRows / large.rows,
  Number.isFinite(observedExponent) && observedExponent > 0 ? observedExponent : 1);
const estimatedCellSeconds = large.bootstrapMsPerReplicate * scaleFactor * targetReplicates / 1000;
const linearScaleSeconds = large.bootstrapMsPerReplicate * (targetRows / large.rows)
  * targetReplicates / 1000;
const baselineReference = {
  smallRowsMsPerReplicate: 83.159,
  largeRowsMsPerReplicate: 164.041,
  largeFixtureRows: 40000,
  priorPowerLawHoursPerCell: 4.41
};
const measuredSpeedup = {
  smallFixture: Number((baselineReference.smallRowsMsPerReplicate / small.bootstrapMsPerReplicate).toFixed(2)),
  largeFixture: Number((baselineReference.largeRowsMsPerReplicate / large.bootstrapMsPerReplicate).toFixed(2))
};

const report = {
  schema: 'veyra.wpr.v2.scale_profile.v1',
  qualification: 'not_evaluated; synthetic_runtime_profile_only',
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch
  },
  fixture: {
    deterministic: true,
    source: 'generated_in_memory',
    finalHoldoutOrPinnedDataRead: false,
    modelTrainingOrCalibration: false,
    targetAnnexAOutcomeFloor: targetRows,
    targetAnnexAIndependentRootFloor: targetClusters,
    targetBootstrapReplicates: targetReplicates
  },
  profiles: [small, large],
  baselineComparison: {
    source: 'PR #85 baseline CI profile; same GitHub Actions runner family',
    baselineMsPerReplicate: {
      [small.rows]: baselineReference.smallRowsMsPerReplicate,
      [large.rows]: baselineReference.largeRowsMsPerReplicate
    },
    optimizedMsPerReplicate: {
      [small.rows]: small.bootstrapMsPerReplicate,
      [large.rows]: large.bootstrapMsPerReplicate
    },
    measuredSpeedup: {
      [small.rows]: measuredSpeedup.smallFixture,
      [large.rows]: measuredSpeedup.largeFixture
    },
    priorBaselineEstimatedHoursPerCell: baselineReference.priorPowerLawHoursPerCell
  },
  observedBootstrapScalingExponent: Number.isFinite(observedExponent)
    ? Number(observedExponent.toFixed(3)) : null,
  extrapolation: {
    targetOutcomesPerCell: targetRows,
    targetRootClustersPerCell: targetClusters,
    targetReplicatesPerCell: targetReplicates,
    empiricalPowerLaw: {
      method: 'two_point_empirical_power_law',
      estimatedBootstrapSecondsPerCell: Number(estimatedCellSeconds.toFixed(1)),
      estimatedBootstrapHoursPerCell: Number((estimatedCellSeconds / 3600).toFixed(2)),
      estimatedBootstrapHoursAcrossSixCells: Number((estimatedCellSeconds * 6 / 3600).toFixed(2))
    },
    linearFromLargestFixture: {
      method: 'linear_outcome_count_scaling_from_largest_fixture',
      estimatedBootstrapSecondsPerCell: Number(linearScaleSeconds.toFixed(1)),
      estimatedBootstrapHoursPerCell: Number((linearScaleSeconds / 3600).toFixed(2)),
      estimatedBootstrapHoursAcrossSixCells: Number((linearScaleSeconds * 6 / 3600).toFixed(2))
    },
    targetOutcomeRowVisitsPerCell: targetRows * targetReplicates,
    targetOutcomeRowVisitsAcrossSixCells: targetRows * targetReplicates * 6,
    caveat: 'Both projections are planning estimates from synthetic sizes, not qualification results or guaranteed runtimes. The linear estimate is a conservative planning reference when observed scaling is sublinear.'
  }
};

console.log(JSON.stringify(report, null, 2));
