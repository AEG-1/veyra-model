# Evidence and qualification contract

**Plan 06, including Annex A V2, is the sole authority** for acceptance criteria, numeric thresholds, sample floors and release sequence. This document explains how to interpret the Plan; it does not duplicate or weaken its thresholds.

## Evidence tiers

| Tier | Meaning | Permitted use | Qualification boundary |
|---|---|---|---|
| Tier 0 | Canonical/rule-derived evidence from fixed rules, complete known decision-time state, native reducers/schedulers or deterministic Engine derivations | Canonical roots, complete legal actions, rollouts and terminal outcomes | Counts only when the relevant gate's full independent acceptance criteria pass |
| Tier 1 | Explicit, named, typed, scoped and manifest-bound synthetic assumptions for unresolved runtime/mechanics values | Plumbing, sensitivity analysis, stress tests and research | Cannot qualify canonical source-backed or final-production gates |
| Tier 2 | Separate competing hypotheses for unresolved non-scalar mechanics | Alternative-scenario and worst-case research | Research only; never canonicalized by averaging |

A sweep grid is not an observed probability distribution. Preserve absent, explicit null, zero, false, malformed and parse failure as distinct. Do not promote an assumption because it is convenient or because a synthetic test passes.

## Gate interpretation

- **Gate A — Strategic Move:** complete canonical legal-action roots, counterfactual/rollout outcomes and independent decision-quality evaluation.
- **Gate B Stage 1 — synthetic tournament:** paired held-out Engine-generated roots; simulator-relative evidence only.
- **Gate B Stage 2 — source-backed Strategic Move Elo:** only source-admitted evidence after Gate D provenance, replay and reconciliation requirements are satisfied.
- **Gate C — WPR:** final WPR qualification uses Annex A V2; weaker legacy results are not an alternate final route.
- **Gate Q — V2 final-engine quality:** all applicable WPR, Strategic Move, tournament, correctness, runtime and lifecycle requirements pass across all six canonical population cells for the same frozen artifact identities.
- **Gate P — production readiness:** deployable, tested and reversible package; it does not authorize live action submission.
- **Gate D — source verification:** read-only source admission, provenance, accepted-action evidence, replay and reconciliation; follows Gate P.
- **Gate E — activation:** explicit final release authorization after all required gates and exact-hash checks pass.
- **Gate X — external comparison:** separate evidence for a near-state-of-the-art claim; not a substitute for internal qualification.

## Evidence integrity

Every root, action set, rollout, match, model and receipt binds to the exact Engine/rule data, simulator, policy, feature schema, configuration, seed and assumptions applicable to it. Holdout independence is based on root ancestry and clusters, not merely unique row IDs. A test proves only the behavior it exercises. Historical player actions and winners are observations, not optimal labels.

Use the [Engine architecture and source contract](ENGINE_AND_SOURCE_CONTRACT.md) for game API authority, identity, inventory, cursor and HAR semantics.

## Current boundary

As recorded in [current work status](../work/STATUS.md), R508 is locally syntax/fast/slow verified and its 74-module source is being imported on a review branch; independent GitHub replay remains pending. The 960-profile resource matrix and scheduler/root experiments are Tier 1 diagnostics; complete candidate domains remain 0/960 and Tier 0 roots admitted remain zero. No terminal labels/splits or model fit from these diagnostics exist. Training, calibration, promotion and all qualification gates remain unclaimed. Production submission and activation remain hard-locked.

## Provenance

- Original LOCKED-05 source plan SHA-256: `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`.
- Locked Operating Plan 06 SHA-256: `611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96`.
- The original LOCKED-05 hash is lineage provenance only. Plan 06 remains the sole active authority.
