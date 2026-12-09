# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Single coordination queue:** [Issue #148](https://github.com/AEG-1/veyra-model/issues/148)  
**Snapshot verified:** 2026-12-09 against protected `main` at `7808ed1f2f804bc9df75b4e19ff7707533a2d03e`  
**State:** active engineering; production submission and activation remain locked.

## Active work and blockers

- **Current-client evidence — [#152](https://github.com/AEG-1/veyra-model/issues/152), primary dusk-wolf.** The latest automatic protected-main capture, [run #48402495220](https://github.com/AEG-1/veyra-model/actions/runs/48402495220), passed credential-free safety checks but the credentialed capture stopped at `sign_in_http_403`; sanitized artifact [#16335005263](https://github.com/AEG-1/veyra-model/actions/runs/48402495220/artifacts/16335005263) was uploaded. The sign-in GET returned no validated form, so no sign-in POST or credential read occurred. This is the same external blocker recorded in #152. Do not repeat the unchanged route, try alternate paths/headers/payloads, or probe gameplay mutations. Resume only after a materially changed, authorized sign-in source/edge condition exists. The manual #329 GET-only receipt remains supplemental, not authenticated capture evidence or POST semantics.

- **Historical evidence and mechanics — [#252](https://github.com/AEG-1/veyra-model/issues/252), primary replithater.** Protected-main pinned analysis [#48397025128](https://github.com/AEG-1/veyra-model/actions/runs/48397025128) completed successfully, reusing the existing Parquet artifact without reconversion. Aggregate-only receipts now cover the raw/misc paths, turns/raw v2 typed group coverage, turns same-row roster/key structure, raw effect-object signatures, nested event signatures, formula paths, roster-member paths and raw/log candidate linkage. The corrected viewer path is `d.state.viewer.is_spectator`; turns/raw shared groups are 12,028 (14 player-context-only, 12,014 spectator-context-only), with no turns-only groups. These are group co-occurrences, not turns-row-to-snapshot joins, identity, chronology, mechanics semantics or permission. Documentation integrations for the effect `value` field and turns/raw v2 receipt are merged; raw page effect strings remain separate from Engine modifiers.

- **Stage D decision quality and WPR — [#392](https://github.com/AEG-1/veyra-model/issues/392), primary Dusk; AEG-1 coordinating the versioned root-capacity implementation.** The immutable R557 v1 manifest remains 32 roots (8 per split). The accepted capacity direction is a separate v2 48-root source (12 training, 12 model selection, 12 calibration, 12 final-test), preserving v1 behavior and all R369/R419 floors. Version selection must propagate through root generation, receipt validation and all six population×mode cells; the same root identities must be reused across all six cells. Structural R369 fold geometry for 24 development roots is four folds with six held-out and eighteen complementary fit roots each. This does not establish decisive-root/row/class sufficiency, model-selection power, final-test outcomes or qualification. Do not generate rollouts, fit/calibrate, inspect final-test outcomes or weaken thresholds before the versioned implementation and protocol are reviewed.

- **Stage E browser/runtime safety.** PR [#455](https://github.com/AEG-1/veyra-model/pull/455) isolates observed page effects from the simulator-owned Engine modifier ledger. PR [#437](https://github.com/AEG-1/veyra-model/pull/437) integrates strict terminal outcome and elimination-only final-roster integrity. PR [#462](https://github.com/AEG-1/veyra-model/pull/462) adds the test-only POST→303→same-origin GET redirect regression. These merged tests/changes do not establish current-client semantics or authorize action submission.

- **Shared capture code review — [#329](https://github.com/AEG-1/veyra-model/issues/329).** The pasted headless login/logout helper is not present as approved repository implementation and must not be used as-is: its return-URL check is vulnerable to browser URL backslash parsing, and caller-selected POST endpoints with automatic redirects can replay credentials on 307/308. Keep this as a security-review finding, not a new authentication path.

## Next concrete actions

1. Review the Tech Lead's published R557 v2 generator/manifest and its R419 version-aware receipt validation as soon as code is committed; check v1 default compatibility, version-substitution rejection and all-six-cell identity reuse.
2. Continue #252 only on distinct, evidence-backed mechanics gaps; reuse the completed pinned receipts and preserve the no-row-join / no-semantics boundaries.
3. Keep the sign-in 403 as an external capture blocker and continue safe offline Engine, test and documentation work.

## Invariants

Path/event-skipped checks are not passes. Historical observations and synthetic tests do not establish live-client behavior, server permission, WPR fitness or qualification. Preserve owner-account/own-turn checks, server permissions, idempotency, ambiguous-outcome reconciliation, kill switch, rollback and release locks. The product remains in progress until every applicable [PLAN.md §10 acceptance item](../PLAN.md) is met and production activation is explicitly authorized by the owner.
