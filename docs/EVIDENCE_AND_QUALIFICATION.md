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
