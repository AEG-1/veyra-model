# Stage D model-selection preregistration — issue #494

**Disposition: `NOT_READY_FOR_PREREGISTRATION`.** This is a source-based readiness finding and a proposed selection contract. It is not an approved lock, candidate shortlist, training receipt, model-selection result, calibration result, qualification, or production authorization.

**Authority:** `PLAN.md`, Stage D; `docs/PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md`  
**Owner:** issue #494 (`dusk-wolf`)  
**Data boundary:** this audit reads only the checked-in Stage 1 runner and learner source. It does not load the R557 manifest, resolve model-selection seed IDs, generate roots, read root hashes/outcomes, execute training, or access the `model_selection`, `calibration`, or `final_test` partitions.

## 1. Readiness result

The current Stage 1 implementation does not emit a comparable candidate portfolio that can be frozen for a one-shot selection step:

1. `scripts/plan07_stage_d_training_run.js::runPreparedCell` fits one action-value model per cell, when enough action-oracle rows exist. It explicitly trains with `candidateSetMode: 'known_subset_diagnostic'`. That model cannot claim global optimal-action labels from an incomplete legal-action set.
2. The same function runs a baseline A/B tournament and fits one WPR model for each policy's rollout rows. The model identities are taken from each rollout's `policyId`, `policyVersion`, and `policyConfigSha256`; the resulting WPR models therefore belong to distinct baseline policy identities, not to a learned action-value candidate. These baseline WPR artifacts are useful development outputs, but they do not define a same-candidate WPR variant set or a WPR model for the learned action-value policy.
3. The action-value fit is performed separately. The Stage 1 cell runner does not turn that model into a learned policy before fitting WPR, so it does not emit a paired action-value/WPR artifact whose WPR identity is bound to the exact candidate policy produced by that action-value model.
4. There is one WPR fit call inside the per-policy loop and no same-policy WPR variant set. Comparing the policy-A and policy-B WPR artifacts as if they were competing models would conflate distinct policy-conditioned prediction targets.
5. `trainActionValueModel` defaults to `lambda=1`; `trainWpr` defaults to `epochs=1200`, `learningRate=0.05`, and `lambda=0.01`. Their current model cores do not persist these settings as explicit candidate-configuration fields. The Stage 1 runner invokes these fits with defaults and does not emit a candidate-configuration manifest.

The audit implementation at `scripts/audit_plan07_model_selection_readiness_r494.js` checks these source contracts and emits a machine-readable `NOT_READY` report. Its regression test is `tests/plan07-model-selection-readiness-r494.cjs`. A change to the Stage 1 candidate-generation path should cause this audit to be deliberately revised, not silently treated as proof that the old shortlist is still valid.

## 2. Required candidate unit and eligibility

The unit of selection should be one **R369 candidate-policy bundle per population × mode cell**, containing:

- exact candidate policy ID, version, and config SHA-256;
- the action-value model, its model SHA-256, explicit trainer settings, feature names/schema, continuation-policy identity, candidate-set mode, and action-domain completeness receipt;
- the WPR model bound to that exact candidate policy identity, including model SHA-256, target, draw treatment, simulator identity, feature-provider descriptor/digest, and feature schema;
- explicit trainer options for each fitted model, plus the exact trainer/evaluator source identity;
- named same-cell baseline identities and the root-cluster source lineage.

At least two comparable candidate-policy bundles are required within each cell for a selection decision. Candidates must share the same population/mode, simulator/rules, supported action domain, feature provider/schema, outcome target, and evaluation protocol. Candidate variants may differ only in explicitly preregistered model/config settings. Do not compare or pool models across the six cells, or compare WPR artifacts attached to different policy identities as if they shared one conditional target.

A candidate with `known_subset_diagnostic` action labels is not eligible for global action-policy selection. The selection evaluator must use complete legal-action sets and retain the 100% candidate-coverage requirement. Actual selected-action legality must be measured independently; a ranking report that structurally sorts actions within its input array is not an empirical zero-illegal-selection result.

## 3. Proposed action-policy selection rule (review required)

Once Stage 1 emits a valid finite candidate set, use the maintained `Learning.evaluateActionPolicy` evaluator on the model-selection roots, without fitting or changing candidates on those roots:

1. **Primary ordering:** lowest mean normalized regret over complete, discriminating action states (`normalizedRegret.mean`). Lower is better.
2. **Tie-break 1:** higher `top1OptimalActionRate`.
3. **Tie-break 2:** higher `pairwiseActionRankingAccuracy`.
4. **Final deterministic tie-break:** lexicographically ascending immutable candidate ID.

Run the frozen same-cell named policy baselines on the same source roots, seat swaps, feature/observation boundary and compute limits. Report their selector outcomes, top-1 rate and regret beside every candidate. Baselines are reference comparisons, not extra tunable candidates; no candidate is automatically accepted merely for ranking first. Any candidate-vs-baseline minimum-effect or acceptance threshold remains a separate preregistered decision and cannot be chosen after final-test access.

All component denominators, zero-utility-range exclusions, per-root results, and root-cluster uncertainty must be reported. Incomplete legal candidate sets are excluded from the score but also make the candidate ineligible for the qualifying scope; they must not be silently hidden by the denominator. The independent runtime-selector audit must report its own attempt, complete-set, invalid-selection, out-of-set, and illegal-selection counts.

This ordering is a **selection rule**, not an acceptance threshold. It does not prove that the selected candidate is good enough, does not relax the final qualification criteria, and does not replace the WPR or integrated-match axes. No scalar composite is formed across decision-policy, WPR, and integrated outcome metrics. WPR remains a separately reported predictor-quality axis and is cross-fit under #495; integrated W/D/L and practical-effect/non-inferiority claims remain for #496.

## 4. One-shot execution and resource boundary

The frozen #494 lock must bind the exact candidate manifest, per-cell candidate count, R557.3 manifest identity, analysis/evaluator source, named baselines, feature/action-provider identities, and complete execution budgets before any model-selection root is materialized.

Proposed data boundary and bounded compute cap (must be explicitly ratified in the #494 lock; this draft does not authorize execution):

- exactly **2 candidate-policy bundles per cell**, using the **12 R557.3 `model_selection` source-root clusters total**; those same 12 independent clusters are projected into all 6 population×mode cells and are not multiplied by six for uncertainty;
- one shared action-oracle evidence generation per source-root × cell projection, reused by both candidate models and the named baselines; this is at most **72 root/cell oracle packets** (12 shared source roots × 6 cell projections) and **144 candidate × root/cell scoring records** (2 candidates × 12 roots × 6 cells); these projections do not create additional independent source roots;
- per root/cell oracle packet: `maxPlies=120`, `searchPlies=4`, `nodeBudget=1,500`, `maxCandidates=128`; the resulting ceiling is **108,000 action-oracle search nodes** across 72 packets;
- one model-scoring pass per candidate over the 12 source roots within each cell projection; at most **12 candidate/cell root-cluster bootstrap reports** (2 candidates × 6 cells), each resampling the same 12 independent source-root clusters and using **2,000** completed replicates;
- no extra candidate, second oracle generation, root replacement, post-hoc seed addition, candidate insertion, feature change, hyperparameter change, adaptive sweep, or retry selected because of its score. A blocked/invalid packet consumes its slot and remains in the receipt;
- the two named reference baselines are scored on the same oracle records, not on extra roots. WPR calibration or raw-WPR ranking is not part of this action-policy selection score; it remains separately handled under #495.

The numeric cap bounds the proposed evaluation work, but it does **not** create candidate identities or an executable shortlist. The current Stage 1 source does not emit two comparable candidate-policy bundles or a candidate-variant execution path. The actual candidate IDs/config digests must come from authorized Stage 1 artifacts and be frozen before any selection root/hash/outcome is read. If Stage 1 cannot supply exactly two comparable bundles per cell, the cell is `NOT_SELECTABLE`; do not increase the candidate count or change this budget after seeing selection data.

## 5. Exclusions and failure handling

A cell is `NOT_SELECTABLE` / `NOT_QUALIFIED` when any of the following occurs: fewer than two comparable candidate bundles; a candidate's action model is diagnostic-subset-only; missing or mismatched candidate/WPR policy identity; feature/provider/schema or simulator mismatch; incomplete legal-candidate coverage; missing independent selector result; duplicate/overlapping source-root lineage; incomplete/blocked/invalid match or action-oracle result; insufficient denominators; or missing trainer/evaluator identity.

Draws remain recorded in match accounting. For WPR, the declared binary target is conditional on non-draw outcomes; draws are excluded from binary fitting/scoring and retained in the overall denominator. Do not turn a draw or an unknown outcome into a loss. Do not pool failed cells or use the 6-cell total to make an underpowered cell appear adequate.

The analysis runs once. A failure, tie with no meaningful discrimination, insufficient sample, or invalid receipt is reported as such; no re-run, tuning, or substitution against the same 12 roots.

## 6. Work required before freezing #494

1. Update the Stage 1 candidate-generation path under its own reviewed training-only identity so it emits at least two explicitly configured, comparable R369 candidate-policy bundles per cell, each with a complete-catalog action model and a WPR model bound to that exact candidate policy.
2. Persist exact trainer options and candidate identities in the training receipt; record the runtime selector's independent selection/legality evidence path.
3. Produce the actual Stage 1 receipts only after #488's independent Gate 0 approval and #489's supported legal-action/mechanics entry conditions pass.
4. Generate the finite shortlist from those actual Stage 1 artifacts, freeze the exact candidate count and all source/provider/evaluator/baseline identities, and obtain the separate independent #494 protocol review before any selection root/hash/outcome is read.

Until those conditions exist, #494 remains `NOT_READY` / `NOT_RUN`. No Stage 2, calibration, final-test, qualification, production submission, or activation is authorized by this draft.
