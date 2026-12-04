# Evidence and qualification contract

This document summarizes the evidence model retained in the unlocked [Operating Plan 06](../PLAN.md). Annex A V2 remains the binding final-engine quality standard.

## Evidence tiers

| Tier | Definition | Permitted use | Qualification boundary |
|---|---|---|---|
| Tier 0 | Canonical/rule-derived synthetic evidence from fixed rules, complete known decision-time state, native reducers/schedulers or deterministic Engine derivations | Canonical synthetic roots, complete legal actions, rollouts and terminal outcomes | May contribute to Gate A, Gate B Stage 1 and Gate C when each gate's own independent acceptance criteria pass |
| Tier 1 | Explicitly supplied hypotheses for unresolved scalar/runtime values; named, typed, scoped, seeded where stochastic, and bound to an immutable manifest | Mechanics plumbing, sensitivity analysis, stress matches, robustness research and experimental training | Cannot by itself qualify canonical Gate A, Gate B Stage 2, Gate C canonical populations, Gate D or production behavior |
| Tier 2 | Competing hypotheses for unresolved non-scalar mechanics | Separate scenario research and worst-case comparison | Research only; cannot qualify a gate or alter production behavior |

A sweep grid is not an observed probability distribution. Never average competing Tier 2 hypotheses into a false canonical mechanic.

## Independent gates

- **Gate A — Strategic Move policy:** Engine-generated complete legal-action roots, counterfactual/rollout outcomes, canonical held-out roots, ranking and regret evidence.
- **Gate B Stage 1 — synthetic tournament:** paired held-out Engine-generated roots across all three operating configurations; simulator-relative diagnostic only.
- **Gate B Stage 2 — Strategic Move Elo:** source-backed, admitted evidence after Gate D admission/replay. Never relabel synthetic Elo as this result.
- **Gate C — legacy WPR:** six canonical population/mode cells, independent root-cluster holdouts and the plan's original sample/calibration criteria.
- **Gate Q — V2 absolute final-engine quality:** all six canonical cells independently pass Annex A, including WPR, Strategic Move decision quality, tournament, correctness, runtime and lifecycle criteria for the same frozen hashes.
- **Gate X — near-state-of-the-art claim:** separate common benchmark against at least five independent external systems.
- **Gate P — production readiness:** deployable package, adapter, configuration, kill switch, rollback, offline mock/dry-run and required lifecycle/fault tests; action submission remains locked.
- **Gate D — source verification:** read-only source admission, provenance, identity, accepted-action evidence, replay and reconciliation after Gate P.
- **Gate E — activation:** final explicit release decision after exact-hash and gate revalidation.

## V2 WPR implementation map

The R500 package reports code and test coverage for:

- Brier Score and Brier Skill Score.
- Log Loss and Log-Loss Skill Score.
- Fixed-width ECE at 20 and 50 bins.
- Adaptive ECE at 20 and 50 bins, with indivisible equal-probability tie groups.
- Maximum absolute 50-bin calibration gap.
- Calibration slope/intercept.
- ROC-AUC and Average Precision Skill.
- Root-cluster bootstrap and Holm-adjusted familywise testing across six cells.

This is an implementation inventory, not a performance result or qualification claim.

## V2 evidence floors

Each of the six canonical population/mode cells requires, among other Annex A requirements:

- At least 200,000 decisive outcomes and 20,000 independent root clusters.
- At least 10,000 outcomes of each binary class.
- Per each of 12 supported classes: at least 5,000 outcomes and 500 root clusters.
- Disjoint root clusters for training, model selection, calibration and final test.
- Exactly 20,000 cluster-bootstrap replicates, with at least 99.5% valid replicates.
- Natural-prevalence final holdout with no calibration touch, reweighting, post-hoc bin selection or duplicate-root inflation.

The V2 point thresholds include Brier ≤ 0.015, Brier Skill ≥ 0.94, Log Loss ≤ 0.075, Log-Loss Skill ≥ 0.90, ROC-AUC ≥ 0.990, Average Precision Skill ≥ 0.97, calibration slope 0.99–1.01, absolute intercept ≤ 0.010, fixed ECE20 ≤ 0.0030, fixed ECE50 ≤ 0.0040, adaptive ECE20 ≤ 0.0035, adaptive ECE50 ≤ 0.0050, and maximum absolute calibration gap 50 ≤ 0.010. Confidence-bound criteria and remaining subgroup/Strategic Move requirements are defined by Annex A.

## Current evidence boundary

R500's supplied receipts report passing evaluator/test fixtures. The packaged intake inventory reports zero HAR files, zero raw response JSON files, zero validated identity snapshots, zero linked cursor matches and zero admitted Tier 0 roots. Therefore no real final-holdout WPR score or six-cell qualification can be claimed from those receipts.
