# Plan 07 Stage D — R557.4 training preregistration and execution

**Status:** versioned machine-enforced training-partition protocol. This document is the R557.4 training protocol identity; it is not a calibration, final-test, qualification or release authorization.

## Study identity and split inventory

R557.4 is a new, disjoint protocol version. It does not rewrite R557.3 manifests, receipts, run locks, consumed one-shot markers or historical results.

The checked-in R557.4 seed manifest contains 56 distinct source-root seed identities:

| Partition | Root seeds | Permitted use in this stage |
|---|---:|---|
| `training` | 20 | Initial R273 simulation/self-play and R369 development fits |
| `model_selection` | 12 | Inventory only; no access during training |
| `calibration` | 12 | Inventory only; no access during training |
| `final_test` | 12 | Inventory only; no access during training |
| **Total** | **56** | |

The runner projects the training roots into six independently reported population × match-mode cells. Cell projections, seat swaps, paired matches and deterministic branches remain descendants of their source root; they are not additional independent clusters. No outcomes may be pooled across cells to conceal a deficient cell.

## Automatic source-bound preregistration

The R557.4 lock binds the Plan and this protocol document, root generator/version, seed manifest, six population/mode cells, simulator and provider identities, feature schemas, source files, training budgets, and the training-only access scope. CI regenerates and verifies this lock against the exact current source tree. A missing, stale or modified source identity fails before roots are generated.

The dedicated v4 entry point is `scripts/run_stage_d_training_r557_v4.js`:

```sh
node scripts/run_stage_d_training_r557_v4.js --write-lock "$RUNNER_TEMP/plan07-r557-v4-training-lock.json"
node scripts/run_stage_d_training_r557_v4.js --verify-preregistration --lock-path "$RUNNER_TEMP/plan07-r557-v4-training-lock.json"
node scripts/run_stage_d_training_r557_v4.js --execute-training --lock-path "$RUNNER_TEMP/plan07-r557-v4-training-lock.json" --output training/generated-training-data/plan07-r557-v4-training-run.json
```

The default invocation does not execute training. Training requires the explicit `--execute-training` command plus exactly one source-bound lock path and one receipt output path. The runner revalidates the lock itself before generating any root; the execution command cannot be combined with lock-writing, lock-check or preregistration-only modes.

## Training boundary and candidate coverage

Training may use only the 20 R557.4 `training` roots. The training receipt records the exact lock identity, seed and root lineage, cell dispositions, blocked and invalid pairs, fit results, and data-access assertions. The execution path does not read, materialize, hash or score model-selection, calibration or final-test outcomes.

Candidate coverage is an independent evidence axis. Current R509 acceptance remains **0/174** (0 complete, 6 conditional, 96 simulator-assumption-only, 72 unresolved). When no accepted current source-bound R509 receipt exists, the training runner continues with the maintained known-subset diagnostic provider. Supported WPR and other development fits may proceed; action-value outputs remain known-subset diagnostics and are not complete legal-action coverage or qualified action selection. A present malformed or identity-mismatched coverage receipt fails closed rather than being treated as absent.

Training is not blocked by the missing source-authenticated exclusive owner-action cursor. That cursor remains necessary for authentic R419 source-backed receipt-to-row admission, but synthetic/simulator receipts do not become training rows and cannot be used to manufacture source chronology.

## Gate before model selection

The 20 training seeds are an inventory buffer, not evidence that a policy has enough valid independent data. After the v4 training artifact is complete, run the #1234 actual-row and source-lineage preflight against the produced training artifacts.

Every selected policy must retain at least **12 distinct valid training match clusters** after blocked, invalid and excluded pair dispositions. Count source match clusters, not seed labels, seat swaps, cell projections or candidate branches. If any policy fails the floor, stop before creating or reserving any model-selection attempt; diagnose only against the training partition. Do not duplicate, impute or relabel blocked rows.

Only after that preflight passes may the separately versioned R494 v4 model-selection command consume its own one-shot `model_selection` namespace. Calibration has a later independent prerequisite; the training command grants no calibration or final-test access. Keep all 12 final-test roots inventory-only until the entire evaluation dossier and qualification conditions are frozen.

## Qualification and operational boundary

This run is development evidence. It does not authorize model selection, calibration, confirmation, R509 acceptance, WPR/action-selection/integrated-match qualification, gameplay writes, unattended matchmaking, production activation or release. WPR prediction, action selection and integrated match quality remain separate evaluation axes. Draws, blocked pairs, unknown mechanics and incomplete candidate domains retain their explicit dispositions; do not fabricate observations or assign probabilities to scenario counts.

No owner or reviewer comment is an execution prerequisite. The machine-enforced lock, exact-source verification, one-way partition boundary and actual-row preflight are the controls. The sole owner decision remains the final ACCEPT / RETURN FOR MORE TRAINING decision against a qualified model/package dossier.
