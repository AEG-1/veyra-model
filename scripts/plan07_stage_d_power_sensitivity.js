'use strict';

const SENSITIVITY_SCHEMA = 'veyra.plan07.stage_d_power_sensitivity.v1';
const SIX_CELL_COUNT = 6;
const DEFAULT_ALPHA = 0.05;
const DEFAULT_ITERATIONS = 20000;
const DEFAULT_SEED = 20261209;
const NORMAL_95_ONE_SIDED = 1.6448536269514722;

function fail(message) {
  throw new TypeError(message);
}

function finitePositive(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    fail(\`${label} must be a finite number greater than zero\`);
  }
  return value;
}

function integerInRange(value, label, minimum, maximum) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    fail(\`${label} must be an integer from ${minimum} through ${maximum}\`);
  }
  return value;
}

function probability(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    fail(\`${label} must be a finite probability from zero through one\`);
  }
  return value;
}

// Cornish-Fisher expansion for the one-sided Student-t critical value. The
// returned value is an approximation, which is adequate for a planning
// sensitivity analysis but is not a replacement for a reviewed evaluator.
function approximateOneSidedTCritical(alpha, degreesOfFreedom) {
  if (typeof alpha !== 'number' || !Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    fail('alpha must be greater than zero and less than 0.5');
  }
  integerInRange(degreesOfFreedom, 'degreesOfFreedom', 2, 1000000);
  if (alpha !== DEFAULT_ALPHA) {
    fail('the planning approximation currently supports only one-sided alpha = 0.05');
  }
  const z = NORMAL_95_ONE_SIDED;
  const df = degreesOfFreedom;
  const z2 = z * z;
  const z3 = z2 * z;
  const z5 = z3 * z2;
  const z7 = z5 * z2;
  return z
    + (z3 + z) / (4 * df)
    + (5 * z5 + 16 * z3 + 3 * z) / (96 * df ** 2)
    + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df ** 3);
}

function makeRandom(seed) {
  let state = seed >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return function random() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function makeNormalRandom(seed) {
  const random = makeRandom(seed);
  return function normal() {
    const u1 = Math.max(random(), Number.MIN_VALUE);
    const u2 = random();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
}

function deriveSeed(baseSeed, rootCount, rootSd, improvementAboveMargin) {
  const text = \`${baseSeed}|${rootCount}|${rootSd}|${improvementAboveMargin}\`;
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Estimate power for an illustrative one-sided root-cluster t test.
 *
 * Each independent root contributes one paired difference drawn from a
 * Normal(margin + improvementAboveMargin, rootSd^2) distribution. A replicate
 * succeeds only when its one-sided 95% t lower bound exceeds the declared
 * practical margin. This is a synthetic scenario, not an evaluator.
 */
function estimatePairedImprovementPower({
  rootCount,
  rootSd,
  improvementAboveMargin,
  alpha = DEFAULT_ALPHA,
  iterations = DEFAULT_ITERATIONS,
  seed = DEFAULT_SEED
} = {}) {
  integerInRange(rootCount, 'rootCount', 3, 5000);
  finitePositive(rootSd, 'rootSd');
  finitePositive(improvementAboveMargin, 'improvementAboveMargin');
  if (typeof alpha !== 'number' || !Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    fail('alpha must be greater than zero and less than 0.5');
  }
  if (alpha !== DEFAULT_ALPHA) {
    fail('only one-sided alpha = 0.05 is supported by this illustrative sensitivity model');
  }
  integerInRange(iterations, 'iterations', 100, 1000000);
  integerInRange(seed, 'seed', 0, 0xffffffff);

  const critical = approximateOneSidedTCritical(alpha, rootCount - 1);
  const normal = makeNormalRandom(seed);
  let successes = 0;
  const meanOffset = improvementAboveMargin;

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    let sum = 0;
    let sumSquares = 0;
    for (let root = 0; root < rootCount; root += 1) {
      const value = meanOffset + rootSd * normal();
      sum += value;
      sumSquares += value * value;
    }
    const mean = sum / rootCount;
    const centeredSquares = Math.max(0, sumSquares - (sum * sum) / rootCount);
    const sampleVariance = centeredSquares / (rootCount - 1);
    const standardError = Math.sqrt(sampleVariance / rootCount);
    // A zero sample variance is practically unreachable for this continuous
    // model; handle it deterministically rather than producing NaN.
    const statistic = standardError === 0
      ? (mean > 0 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY)
      : mean / standardError;
    if (statistic > critical) successes += 1;
  }

  const power = successes / iterations;
  return Object.freeze({
    method: 'normal_root_effects_one_sided_t_lower_bound',
    rootCount,
    degreesOfFreedom: rootCount - 1,
    rootSd,
    improvementAboveMargin,
    alpha,
    iterations,
    seed,
    approximateCriticalT: critical,
    successes,
    power,
    monteCarloStandardError: Math.sqrt(power * (1 - power) / iterations)
  });
}

/** Bounds a six-cell all-pass probability given only equal per-cell marginals. */
function globalConjunctionBounds(perCellPassProbability, cellCount = SIX_CELL_COUNT) {
  const p = probability(perCellPassProbability, 'perCellPassProbability');
  integerInRange(cellCount, 'cellCount', 1, 100);
  return Object.freeze({
    cellCount,
    perCellPassProbability: p,
    independentCells: p ** cellCount,
    lowerBound: Math.max(0, cellCount * p - (cellCount - 1)),
    upperBound: p
  });
}

function perCellProbabilityForIndependentGlobalTarget(globalTarget, cellCount = SIX_CELL_COUNT) {
  const target = probability(globalTarget, 'globalTarget');
  integerInRange(cellCount, 'cellCount', 1, 100);
  return target ** (1 / cellCount);
}

function buildSensitivityReport({ iterations = DEFAULT_ITERATIONS, seed = DEFAULT_SEED } = {}) {
  integerInRange(iterations, 'iterations', 100, 1000000);
  integerInRange(seed, 'seed', 0, 0xffffffff);

  const rootCounts = [12, 24, 48];
  const rootSds = [0.05, 0.10, 0.20];
  const improvementsAboveMargin = [0.05, 0.10];
  const pairedOutcomeScenarios = [];

  for (const rootCount of rootCounts) {
    for (const rootSd of rootSds) {
      for (const improvementAboveMargin of improvementsAboveMargin) {
        const scenarioSeed = deriveSeed(seed, rootCount, rootSd, improvementAboveMargin);
        pairedOutcomeScenarios.push(estimatePairedImprovementPower({
          rootCount,
          rootSd,
          improvementAboveMargin,
          iterations,
          seed: scenarioSeed
        }));
      }
    }
  }

  const conjunctionScenarios = [0.80, 0.90, 0.95, 0.96, 0.98, 0.99].map(perCell => ({
    ...globalConjunctionBounds(perCell, SIX_CELL_COUNT),
    perCellProbabilityRequiredFor80PercentIndependentGlobal: perCellProbabilityForIndependentGlobalTarget(0.80, SIX_CELL_COUNT)
  }));

  return Object.freeze({
    schema: SENSITIVITY_SCHEMA,
    evidenceClassification: 'synthetic_planning_sensitivity_only',
    notObservedOutcomes: true,
    notSimulatorRollouts: true,
    notPreregistered: true,
    assumptions: Object.freeze({
      pairedOutcomeModel: 'independent_normal_root_level_paired_differences',
      decisionRuleIllustrated: 'one_sided_student_t_lower_bound_above_practical_margin',
      alpha: DEFAULT_ALPHA,
      criticalValue: 'Cornish-Fisher approximation to Student-t; one-sided 95% lower bound',
      rootSdValues: Object.freeze(rootSds),
      improvementAboveMarginValues: Object.freeze(improvementsAboveMargin),
      rootCounts: Object.freeze(rootCounts),
      iterationsPerScenario: iterations,
      baseSeed: seed,
      sixCellDependence: 'unknown; equal-marginal Frechet bounds shown; independence is a separate scenario, not assumed'
    }),
    pairedOutcomeScenarios: Object.freeze(pairedOutcomeScenarios),
    sixCellConjunctionScenarios: Object.freeze(conjunctionScenarios)
  });
}

module.exports = Object.freeze({
  approximateOneSidedTCritical,
  estimatePairedImprovementPower,
  globalConjunctionBounds,
  perCellProbabilityForIndependentGlobalTarget,
  buildSensitivityReport
});

if (require.main === module) {
  process.stdout.write(\`${JSON.stringify(buildSensitivityReport(), null, 2)}\\n\`);
}
