'use strict';

const assert = require('node:assert/strict');
const {
  approximateOneSidedTCritical,
  estimatePairedImprovementPower,
  globalConjunctionBounds,
  perCellProbabilityForIndependentGlobalTarget,
  buildSensitivityReport
} = require('../scripts/plan07_stage_d_power_sensitivity.js');

// Cornish-Fisher values closely match the one-sided 95% t criticals at the
// root counts used by the current Stage D sensitivity grid.
assert.ok(Math.abs(approximateOneSidedTCritical(0.05, 11) - 1.7958848) < 0.0001);
assert.ok(Math.abs(approximateOneSidedTCritical(0.05, 23) - 1.7138715) < 0.0001);
assert.ok(Math.abs(approximateOneSidedTCritical(0.05, 47) - 1.6779267) < 0.0001);

const input = {
  rootCount: 12,
  rootSd: 0.1,
  improvementAboveMargin: 0.05,
  iterations: 1500,
  seed: 42
};
const first = estimatePairedImprovementPower(input);
const second = estimatePairedImprovementPower(input);
assert.deepStrictEqual(first, second, 'the same explicit sensitivity assumptions and seed must reproduce');
assert.ok(first.power >= 0 && first.power <= 1);
assert.ok(first.monteCarloStandardError >= 0);
assert.equal(first.successes, Math.round(first.power * input.iterations));
assert.equal(first.method, 'normal_root_effects_one_sided_t_lower_bound');

assert.throws(() => estimatePairedImprovementPower({ ...input, rootCount: 2 }), /rootCount/);
assert.throws(() => estimatePairedImprovementPower({ ...input, rootSd: 0 }), /rootSd/);
assert.throws(() => estimatePairedImprovementPower({ ...input, improvementAboveMargin: 0 }), /improvementAboveMargin/);
assert.throws(() => estimatePairedImprovementPower({ ...input, iterations: 99 }), /iterations/);
assert.throws(() => estimatePairedImprovementPower({ ...input, alpha: 0.1 }), /alpha/);
assert.throws(() => estimatePairedImprovementPower({ ...input, seed: -1 }), /seed/);
assert.throws(() => approximateOneSidedTCritical(0.1, 11), /alpha/);

const conjunction = globalConjunctionBounds(0.9, 6);
assert.ok(Math.abs(conjunction.independentCells - 0.531441) < 1e-12);
assert.ok(Math.abs(conjunction.lowerBound - 0.4) < 1e-12);
assert.equal(conjunction.upperBound, 0.9);
assert.ok(Math.abs(perCellProbabilityForIndependentGlobalTarget(0.8, 6) - 0.9634924839989961) < 1e-12);
assert.throws(() => globalConjunctionBounds(1.1, 6), /perCellPassProbability/);
assert.throws(() => globalConjunctionBounds(0.9, 0), /cellCount/);

const report = buildSensitivityReport({ iterations: 200, seed: 99 });
const repeated = buildSensitivityReport({ iterations: 200, seed: 99 });
assert.deepStrictEqual(report, repeated, 'the full sensitivity report must be deterministic');
assert.equal(report.schema, 'veyra.plan07.stage_d_power_sensitivity.v1');
assert.equal(report.evidenceClassification, 'synthetic_planning_sensitivity_only');
assert.equal(report.notObservedOutcomes, true);
assert.equal(report.notSimulatorRollouts, true);
assert.equal(report.notPreregistered, true);
assert.equal(report.pairedOutcomeScenarios.length, 18);
assert.equal(report.sixCellConjunctionScenarios.length, 6);
assert.ok(report.pairedOutcomeScenarios.every(row => row.iterations === 200));
assert.ok(report.pairedOutcomeScenarios.every(row => row.seed >= 0));
assert.ok(report.sixCellConjunctionScenarios.every(row => row.cellCount === 6));

console.log('Stage D power-sensitivity contract passed: deterministic root-cluster sensitivity, input validation, Monte Carlo uncertainty, and six-cell conjunction bounds');
