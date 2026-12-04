# Evidence and qualification contract

This document explains how to read evidence and gates. **Plan 06, including Annex A V2, is the sole authority for acceptance criteria, numeric thresholds, sample floors and release sequence.** Do not maintain an independent or weaker threshold table here.

## Evidence tiers

| Tier | Meaning | Permitted use | Qualification boundary |
|---|---|---|---|
| Tier 0 | Canonical/rule-derived synthetic evidence from fixed rules, complete known decision-time state, native reducers/schedulers or deterministic Engine derivations | Canonical roots, complete legal actions, rollouts and terminal outcomes | May contribute only when the relevant gate's full independent acceptance criteria pass |
| Tier 1 | Explicit, named, typed, scoped and manifest-bound assumptions for unresolved runtime/mechanics values | Plumbing, sensitivity analysis, stress tests and research | Cannot qualify canonical source-backed or final-production gates |
| Tier 2 | Separate competing hypotheses for unresolved non-scalar mechanics | Alternative-scenario and worst-case research | Research only; never canonicalized by averaging or selected for production without source/rule evidence |

A sweep grid is not an observed probability distribution. Keep each Tier 2 hypothesis separate. Preserve missing, explicit null, zero, false, malformed and parse-failure as distinct states.

## Gate interpretation

- **Gate A — Strategic Move policy:** complete canonical legal-action roots, counterfactual/rollout outcomes and independent decision-quality evaluation.
- **Gate B Stage 1 — synthetic tournament:** paired held-out Engine-generated roots; simulator-relative evidence only.
- **Gate B Stage 2 — source-backed Strategic Move Elo:** only source-admitted evidence after Gate D provenance, replay and reconciliation requirements are satisfied.
- **Gate C — WPR:** the final WPR qualification bar is Annex A V2. A weaker legacy WPR result is not an alternate final qualification route.
- **Gate Q — V2 final-engine quality:** all applicable WPR, Strategic Move, tournament, correctness, runtime and lifecycle requirements pass across all six canonical population cells for the same frozen artifact identities.
- **Gate P — production readiness:** deployable, tested and reversible package; production action submission remains hard-locked.
- **Gate D — source verification:** read-only source admission, provenance, accepted-action evidence, replay and reconciliation; it follows Gate P.
- **Gate E — activation:** explicit final release authorization after all required gates and exact-hash checks pass.
- **Gate X — external comparison:** separate evidence required for a near-state-of-the-art claim; it is not a substitute for internal qualification.

Gate P is not permission to submit live actions. Only Gate E can lift the production hard lock.

## Evidence integrity

Every root, action set, rollout, match, model and receipt must bind to the exact Engine/rule data, simulator, policy, feature schema, configuration, seed and assumptions applicable to it. Holdout independence is based on root ancestry and clusters, not merely unique row IDs. A test proves only the behavior it actually exercises.

For game-client/API evidence and the boundary between canonical mechanics and UI presentation, use the [Game API and UI source contract](GAME_SOURCE_AND_UI_CONTRACT.md).

## Current qualification boundary

The current local cumulative handoff is R501, built on the exact R500 parent. Local R501 syntax, fast and slow suites pass, including the six offline self-play provider regressions in both modes. These tests validate only the exercised test fixtures: the R501 provider has admitted zero Tier 0 roots, and the Tier 0 source-intake record remains empty. No final WPR/Strategic Move qualification or Gate Q/P/D/E pass is established. The R501 source has not yet been imported into GitHub. Production submission and activation remain hard-locked.
