# Stage D root-power and six-cell conjunction sensitivity

**Disposition: synthetic planning evidence only.** This report does not qualify a policy, set an acceptance threshold, preregister Stage D, generate simulator matches, fit a model, or read final-test outcomes.

**Coordination:** [dispatch #148](https://github.com/AEG-1/veyra-model/issues/148)  
**Technical workstream:** [Stage D issue #392](https://github.com/AEG-1/veyra-model/issues/392)  
**Related proposal:** [R557 preregistration draft](PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md)

## Why this exists

The current R557 v2 proposal allocates 12 source-root clusters to the untouched final-test partition and reuses those same root identities across six population/mode cells. The preregistration draft correctly says that 12 roots are only structural capacity: they do not guarantee enough decisive outcomes or adequate uncertainty in any cell.

The draft also makes the WPR result a conjunction: all six cells must pass their own primary gate. The roots are shared across cells, so the dependence between cell-level pass events is unknown. Multiplying six cell-level pass rates without showing the dependence assumption would overstate what the split itself establishes.

This analysis quantifies two sensitivities separately:

1. Illustrative power for a single paired-outcome cell as root count, root-level variation and effect beyond a hypothetical practical margin change.
2. The global probability bounds for an all-six-cells-pass rule when only the common marginal cell pass probability is known.

## 1. Paired-outcome power model

The executable sensitivity model assumes one independent paired utility difference per source-root cluster:

\[
X_i = \Delta_i - m \sim \mathcal{N}(\delta,\sigma^2)
\]

Here \(m\) is a hypothetical practical-improvement margin, \(\delta\) is the mean improvement *above* that margin, and \(\sigma\) is the root-level standard deviation. The script models \(X_i\) directly, so it does not choose a value for \(m\). All units are hypothetical, normalized paired-utility-difference units; these are not observed win/draw/loss frequencies.

For each Monte Carlo replicate, the illustrative decision rule is a one-sided Student-t lower confidence bound above zero (equivalently, the paired improvement estimate clears the hypothetical margin). The critical value is a Cornish-Fisher approximation at one-sided alpha = 0.05. This is an example power calculation, not a selected or approved confidence rule for Stage D.

The report uses 20,000 deterministic Monte Carlo replicates per scenario, base seed 20261209, root counts 12/24/48, root SD values 0.05/0.10/0.20 and mean improvements above the hypothetical margin of 0.05/0.10. Counts 24 and 48 are sensitivity comparisons, not proposed changes to the current 12-root final partition. The Monte Carlo standard error is shown for each estimated power.

### Results

| Independent roots | Root SD | Mean above margin | Estimated single-cell power | Monte Carlo SE |
|---:|---:|---:|---:|---:|
| 12 | 0.05 | 0.05 | 0.9450 | 0.0016 |
| 12 | 0.05 | 0.10 | 1.0000 | 0.0000 |
| 12 | 0.10 | 0.05 | 0.4973 | 0.0035 |
| 12 | 0.10 | 0.10 | 0.9471 | 0.0016 |
| 12 | 0.20 | 0.05 | 0.2011 | 0.0028 |
| 12 | 0.20 | 0.10 | 0.4881 | 0.0035 |
| 24 | 0.05 | 0.05 | 0.9990 | 0.0002 |
| 24 | 0.05 | 0.10 | 1.0000 | 0.0000 |
| 24 | 0.10 | 0.05 | 0.7738 | 0.0030 |
| 24 | 0.10 | 0.10 | 0.9992 | 0.0002 |
| 24 | 0.20 | 0.05 | 0.3235 | 0.0033 |
| 24 | 0.20 | 0.10 | 0.7712 | 0.0030 |
| 48 | 0.05 | 0.05 | 1.0000 | 0.0000 |
| 48 | 0.05 | 0.10 | 1.0000 | 0.0000 |
| 48 | 0.10 | 0.05 | 0.9617 | 0.0014 |
| 48 | 0.10 | 0.10 | 1.0000 | 0.0000 |
| 48 | 0.20 | 0.05 | 0.5195 | 0.0035 |
| 48 | 0.20 | 0.10 | 0.9598 | 0.0014 |

The 12-root cases show why the root-level variance and practically meaningful effect must be decided before confirmation: for a mean gain 0.05 above the hypothetical margin, the illustrative power spans 0.9450, 0.4973 and 0.2011 as root SD moves from 0.05 to 0.10 to 0.20. These are sensitivity outputs under the stated Normal/t-test assumptions, not estimates of VEYRA's actual power. They do not validate that the assumed distribution, utility scale, sample count or confidence rule is appropriate.

An estimated power of 1.0000 means every simulated replicate passed; the Monte Carlo estimate is not proof that true power is exactly one.

## 2. Six-cell all-pass conjunction

Let \(p\) be a common marginal probability that one cell passes its own gate. With six cells, the all-pass probability is exactly \(p^6\) only under an independence assumption. If cross-cell dependence is unknown, the equal-marginal Fréchet bounds are:

\[
\max(0, 6p - 5) \leq P(\text{all six pass}) \leq p
\]

| Marginal pass probability per cell | All-six probability if independent | Dependence-free lower bound | Dependence-free upper bound |
|---:|---:|---:|---:|
| 0.80 | 0.2621 | 0.0000 | 0.8000 |
| 0.90 | 0.5314 | 0.4000 | 0.9000 |
| 0.95 | 0.7351 | 0.7000 | 0.9500 |
| 0.96 | 0.7828 | 0.7600 | 0.9600 |
| 0.98 | 0.8858 | 0.8800 | 0.9800 |
| 0.99 | 0.9415 | 0.9400 | 0.9900 |

Under independence, a global all-six pass probability of 0.80 would require a marginal per-cell pass probability of approximately **0.9635**. That figure is an algebraic sensitivity, not a recommended Stage D target. Because R557 reuses the same source-root identities in each of the six cells, independence must not be assumed without evidence. The bounds show what can be said from equal marginals alone; they do not estimate the actual dependence.

This calculation is about the all-six WPR conjunction described in the preregistration draft. It does not model or collapse the distinct action-policy, integrated-outcome or Strategic Move Elo result axes.

## Interpretation limits and decisions left open

- The only real R557 input used here is the draft's proposed count of 12 final-test source-root clusters. No seed IDs, final-test outputs, match rows, WPR predictions or terminal labels are read.
- Normal root-level paired differences, root SD values, mean improvements, one-sided alpha = 0.05, and the t lower-bound rule are synthetic sensitivity assumptions. No empirical variance or effect estimate is inferred.
- The model abstracts one paired utility difference per root. It does not reproduce the Engine's paired scenarios, seat swaps, no-luck descendants, draw handling, root-bootstrap procedure, six population-specific data distributions, or any evaluator's implementation.
- The six-cell calculation leaves cross-cell dependence unspecified. The independence product is only one scenario; the Fréchet bounds are the result available without a dependence model.
- The tables do not set the numeric decision-policy ranking/regret limits, the integrated-outcome minimum improvement, non-inferiority margins or paired-confidence procedure that the preregistration draft still marks open.
- The WPR cell-level gates and all-six conjunction remain separate from this integrated paired-utility sensitivity. This script does not calculate WPR calibration, Brier score, ECE, AUC, AP or root-bootstrap intervals.
- This report does not approve the R557 v2 producer/split receipt, authorize match generation, fit/calibration, final-test access, qualification, or production action.

Reviewers must choose any practical margins, inference rules and decision thresholds from development/model-selection evidence, before final-test is generated or inspected. A sensitivity model is not a substitute for that approval.

## Reproduction

From the repository root, run:

    node scripts/plan07_stage_d_power_sensitivity.js
    node tests/plan07-stage-d-power-sensitivity.cjs

The script emits one JSON receipt with schema veyra.plan07.stage_d_power_sensitivity.v1. Its output binds every Monte Carlo scenario to its derived deterministic seed, assumptions, replicate count, point estimate and Monte Carlo standard error. The contract test checks the deterministic results, input boundaries, critical-value approximation, six-cell conjunction arithmetic and explicit synthetic-only flags.
