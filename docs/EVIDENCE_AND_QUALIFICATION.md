# Evidence and qualification contract

**Plan 06, including Annex A V2, is the sole authority** for acceptance criteria, numeric thresholds, sample floors and release sequence. This document explains how to interpret the Plan; it does not duplicate or weaken its thresholds.

## Evidence tiers

| Tier | Meaning | Permitted use | Qualification boundary |
|---|---|---|---|
| Tier 0 | Canonical/rule-derived evidence from fixed rules, complete known decision-time state, native reducers/schedulers or deterministic Engine derivations | Canonical roots, complete legal actions, rollouts and terminal outcomes | Counts only when the relevant gate's full independent acceptance criteria pass |
| Tier 1 | Explicit, named, typed, scoped and manifest-bound synthetic assumptions for unresolved runtime/mechanics values | Plumbing, sensitivity analysis, stress tests and research | Cannot qualify canonical source-backed or final-production gates |
| Tier 2 | Separate competing hypotheses for unresolved non-scalar mechanics | Alternative-scenario and worst-case research | Research only; never canonicalized by averaging |

**Current scheduling labels:** Tier 0 evidence generation/admission, Tier 1 sensitivity research and Tier 2 alternative-mechanics research are each **[SKIPPED — DEFERRED RESEARCH]** for this work cycle only. Definitions and qualification rules are unchanged. Existing Tier 1 diagnostics remain historical and non-qualifying; no Tier 0 admission or Tier 0-dependent qualification is claimed while the work is deferred. Gate B Stage 1 and Stage 2 remain defined and are not independently marked skipped.

A sweep grid is not an observed probability distribution. Preserve absent, explicit null, zero, false, malformed and parse failure as distinct. Do not promote an assumption because it is convenient or because a synthetic test passes.

## Gate interpretation

See the implementation-facing [Product Architecture and Gate Map](PRODUCT_ARCHITECTURE_AND_GATE_MAP.md) for component boundaries, artifact contracts, trust boundaries, gate dependencies and current implementation gaps. Plan 06 remains the sole requirements authority.

- **Gate A — Strategic Move:** complete canonical legal-action roots, counterfactual/rollout outcomes and independent decision-quality evaluation.
- **Gate B Stage 1 — synthetic tournament:** paired held-out Engine-generated roots; simulator-relative evidence only.
- **Gate B Stage 2 — source-backed Strategic Move Elo:** only source-admitted evidence after Gate D provenance, replay and reconciliation requirements are satisfied. Gate D cannot close before Stage 2 is completed.
- **Gate C — WPR:** final WPR qualification uses Annex A V2; weaker legacy results are not an alternate final route.
- **Gate Q — V2 final-engine quality:** all applicable WPR, Strategic Move, tournament, correctness, runtime and lifecycle requirements pass across all six canonical population cells for the same frozen artifact identities.
- **Gate P — production readiness:** deployable, tested and reversible package; it does not authorize live action submission.
- **Gate D — source verification:** read-only source admission, provenance, accepted-action evidence, replay and reconciliation; follows Gate P.
- **Gate E — activation:** explicit final release authorization after all required gates and exact-hash checks pass.
- **Gate X — external comparison:** separate evidence for a near-state-of-the-art claim; not a substitute for internal qualification.

## WPR architecture contracts and non-qualifying verification

Plan 06 §4 keeps WPR separate from Strategic Move: WPR estimates outcomes for one frozen population/policy/simulator identity and is calibrated and evaluated independently in each of the six population cells. Plan 06 §4 also requires training, model-selection, calibration and final-test root clusters to be disjoint. Section 5 assigns those responsibilities to Gate C and requires the full Annex A v2 standard; none of those requirements is relaxed here.

The WPR implementation surfaces in the architecture integration are retained only as offline contract plumbing for those §4 boundaries:

| Plan 06 contract | Implementation surface | Contract check |
|---|---|---|
| Frozen model and calibration identity; disjoint training/calibration roots | `fitWprPopulationCalibration` in `training/wpr/engine_selfplay_wpr_population_r419.js`, backed by `fitHeldOutWprCalibration` in `training/pipeline/engine_learning_pipeline.js` | The calibration helper accepts an already-frozen model and an explicit calibration partition, checks policy/simulator identity and rejects cluster or initial-state-hash overlap with model training before producing a bound calibration artifact |
| Per-cell WPR identity and six-cell separation | `validateWprCellEvidenceV2`, `evaluateWprCellV2` and `qualifyWprMatrixV2` in `training/wpr/engine_selfplay_wpr_population_r419.js` | Cell and matrix contracts bind the frozen population and artifact identities; six cell results remain separate rather than being pooled |
| Untouched final evaluation and reproducible uncertainty | `validateFinalSplitManifestV2`, `verifyWprBootstrapCellReplayV2` and `verifyWprMatrixCellEvidenceV2` | Split inventories, root ancestry, cell-scoped bootstrap settings and replayed evidence are checked at the evaluator boundary |
| Separate treatment of decisive and non-binary terminal outcomes | `summarizeNonBinaryOutcomeAuditV2` and the WPR cell validator | Draw/non-binary records remain in their separate audit and are not coerced into binary metric denominators |

The dedicated `test:wpr-contracts` suite runs the exact-calibration canary, reportable-gap canary and Annex A v2 hardening regressions using in-memory test fixtures. The positive matrix fixture deliberately supplies 200,000 synthetic outcome rows, 20,000 synthetic cluster labels per cell, and 20,000-element bootstrap sample arrays, then verifies that the validator accepts the constructed six-cell shape. Those counts are test inputs, not admitted Tier 0 roots: the harness stubs the learning/calibration dependencies, generates root and terminal digests from fixture values, supplies bootstrap samples/intervals directly, and does not obtain predictions or outcomes from a qualifying Engine run or untouched final holdout. A `qualified: true` value observed inside that unit test is therefore only a positive validator-contract assertion; it is not a Gate C result, a qualification receipt, or a `wpr_qualified` completion claim. No confirmatory model was trained or calibrated, no final holdout was opened or scored, and no Gate C result is claimed.

The 40,000-row scale benchmark has been removed from this architecture integration and its required CI path. It is not needed to establish a §4–5 interface or evidence contract. No benchmark or smoke result substitutes for Gate C, Gate Q or any other Plan 06 gate.

## Evidence integrity

Every root, action set, rollout, match, model and receipt binds to the exact Engine/rule data, simulator, policy, feature schema, configuration, seed and assumptions applicable to it. Holdout independence is based on root ancestry and clusters, not merely unique row IDs. A test proves only the behavior it exercises. Historical player actions and winners are observations, not optimal labels.

Use the [deferred Engine/Gate D source contract](ENGINE_AND_SOURCE_CONTRACT.md) only for later live-adapter and Gate D API, identity, cursor and HAR semantics. It is not a Phase 1 prerequisite.

## Current boundary

As recorded in [current work status](../work/STATUS.md), the 74-module R508 modular source is merged and the post-merge GitHub workflow passed source integrity, all three deterministic builds, generated-output hashes, the modular smoke/equivalence suite (including the inventory-provenance guard) and the fail-closed release check. The original monolith's 107/107 fast and 76/76 slow suites remain local-only because the monolith is not stored in the repository.

**Current work is Product Architecture and Gate Map (Plan 06 §§4–5).** The immediate deliverable is an implementation-facing architecture and a dependency-aware gate map derived from the locked plan. Tier 0 evidence generation/admission and Tier 1/2 research are **[SKIPPED — DEFERRED RESEARCH]** for this work cycle; the tier definitions, gate criteria and dependencies remain intact. Gate B Stage 1 and Stage 2 remain defined and are not independently marked skipped. Section 6 Phases 1 and 2 are unchanged.

The 960-profile matrix remains Tier 1 diagnostic-only (6,963 candidate rows, 4,810 unresolved, 752 excluded); complete candidate domains remain 0/960 and Tier 0 roots admitted remain zero. These are recorded implementation boundaries, not qualifications. No model fit, calibration, promotion or qualification gate is claimed. Production submission and activation remain hard-locked.

## Provenance

- Original LOCKED-05 source plan SHA-256: `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`.
- Locked Operating Plan 06 SHA-256: `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`.
- The original LOCKED-05 hash is lineage provenance only. Plan 06 remains the sole active authority.
